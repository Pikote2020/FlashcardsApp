if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
}

let allDecks = [];
let currentDeck = null;
let activeQuestions = [];
let wrongQuestions = [];
let currentIndex = 0;
let score = 0;
let streak = 0;
let maxStreak = 0;
let lastUserChoice = "";
let lastCorrectAnswer = "";
let editFoldersMode = false;

const NOTEBOOKLM_PROMPT = `Actuá como un profesor experto. A partir de los apuntes proporcionados, generá un cuestionario multiple choice en formato JSON estricto (sin texto adicional antes ni después del bloque de código).

Reglas obligatorias:
1. La respuesta correcta debe ubicarse SIEMPRE en la primera posición (índice 0) del array "opciones".
2. Debe haber exactamente 4 opciones por pregunta.
3. Usá exactamente esta estructura:

{
  "categoria": "NOMBRE DE LA MATERIA",
  "titulo": "TEMA DEL APUNTE",
  "preguntas": [
    {
      "pregunta": "¿Texto de la pregunta?",
      "opciones": [
        "Respuesta correcta aquí",
        "Distractor 1",
        "Distractor 2",
        "Distractor 3"
      ],
      "explicacion": "Explicación breve y clara de por qué es la correcta."
    }
  ]
}`;

const views = {
    folders: document.getElementById('view-folders'),
    decks: document.getElementById('view-decks'),
    quiz: document.getElementById('view-quiz'),
    results: document.getElementById('view-results')
};
const headerTitle = document.getElementById('header-title');
const btnHome = document.getElementById('btn-home');

async function init() {
    if (!localStorage.getItem('initialized')) {
        try {
            const res = await fetch('mazos.json');
            const baseDecks = await res.json();
            localStorage.setItem('custom_decks', JSON.stringify(baseDecks));
            localStorage.setItem('initialized', 'true');
        } catch (e) {}
    }
    const saved = JSON.parse(localStorage.getItem('custom_decks') || '[]');
    allDecks = saved.map((d, idx) => ({ ...d, isCustom: true, customIndex: idx }));
    showFolders();
}


function switchView(viewName, title) {
    Object.values(views).forEach(v => v.classList.add('hidden'));
    views[viewName].classList.remove('hidden');
    headerTitle.textContent = title;
    btnHome.classList.toggle('hidden', viewName === 'folders');
}

function getOrderedCategories() {
    const rawCats = [...new Set(allDecks.map(d => d.categoria || 'General'))];
    const savedOrder = JSON.parse(localStorage.getItem('folder_order') || '[]');
    const ordered = savedOrder.filter(c => rawCats.includes(c));
    const remaining = rawCats.filter(c => !ordered.includes(c));
    return [...ordered, ...remaining];
}

function showFolders() {
    switchView('folders', 'FlashQuiz');
    const list = document.getElementById('folders-list');
    list.innerHTML = '';

    const categories = getOrderedCategories();
    localStorage.setItem('folder_order', JSON.stringify(categories));

    categories.forEach((cat, idx) => {
        const decksInCat = allDecks.filter(d => (d.categoria || 'General') === cat);
        const hasCustom = decksInCat.some(d => d.isCustom);

        const row = document.createElement('div');
        row.className = 'folder-row';

        const btn = document.createElement('button');
        btn.className = 'card-btn';
        btn.innerHTML = `<span>📁 ${cat}</span><span class="subtitle">${decksInCat.length} mazos</span>`;
        btn.onclick = () => showDecks(cat);
        row.appendChild(btn);

        if (editFoldersMode) {
            const editBar = document.createElement('div');
            editBar.className = 'edit-bar';

            if (idx > 0) {
                const upBtn = document.createElement('button');
                upBtn.className = 'icon-btn';
                upBtn.textContent = '⬆️ Subir';
                upBtn.onclick = () => moveCategory(idx, -1);
                editBar.appendChild(upBtn);
            }
            if (idx < categories.length - 1) {
                const downBtn = document.createElement('button');
                downBtn.className = 'icon-btn';
                downBtn.textContent = '⬇️ Bajar';
                downBtn.onclick = () => moveCategory(idx, 1);
                editBar.appendChild(downBtn);
            }
            const renBtn = document.createElement('button');
            renBtn.className = 'icon-btn';
            renBtn.textContent = '✏️ Nombre';
            renBtn.onclick = () => renameCategory(cat);
            editBar.appendChild(renBtn);

            const delBtn = document.createElement('button');
            delBtn.className = 'icon-btn';
            delBtn.textContent = '🗑️';
            delBtn.onclick = () => deleteCategory(cat);
            editBar.appendChild(delBtn);

            row.appendChild(editBar);
        }
        list.appendChild(row);
    });
}

document.getElementById('btn-edit-mode').onclick = (e) => {
    editFoldersMode = !editFoldersMode;
    e.target.textContent = editFoldersMode ? '✅ Listo' : '⚙️ Editar carpetas';
    showFolders();
};

function moveCategory(index, direction) {
    const order = getOrderedCategories();
    const target = index + direction;
    [order[index], order[target]] = [order[target], order[index]];
    localStorage.setItem('folder_order', JSON.stringify(order));
    showFolders();
}

function renameCategory(oldName) {
    const newName = prompt(`Nuevo nombre para la carpeta "${oldName}":`, oldName);
    if (!newName || newName.trim() === '' || newName === oldName) return;
    
    const saved = JSON.parse(localStorage.getItem('custom_decks') || '[]');
    saved.forEach(d => {
        if ((d.categoria || 'General') === oldName) d.categoria = newName.trim();
    });
    localStorage.setItem('custom_decks', JSON.stringify(saved));
    
    const order = getOrderedCategories().map(c => c === oldName ? newName.trim() : c);
    localStorage.setItem('folder_order', JSON.stringify(order));
    init();
}

function deleteCategory(catName) {
    if (!confirm(`¿Borrar todos tus mazos importados de la carpeta "${catName}"?`)) return;
    const saved = JSON.parse(localStorage.getItem('custom_decks') || '[]');
    const filtered = saved.filter(d => (d.categoria || 'General') !== catName);
    localStorage.setItem('custom_decks', JSON.stringify(filtered));
    init();
}

function showDecks(category) {
    switchView('decks', category);
    const list = document.getElementById('decks-list');
    list.innerHTML = '';

    const filtered = allDecks.filter(d => (d.categoria || 'General') === category);
    filtered.forEach(deck => {
        const row = document.createElement('div');
        row.className = 'folder-row';

        const btn = document.createElement('button');
        btn.className = 'card-btn';
        btn.innerHTML = `<span>📝 ${deck.titulo}</span><span class="subtitle">${deck.preguntas.length} preg.</span>`;
        btn.onclick = () => startQuiz(deck, deck.preguntas);
        row.appendChild(btn);

        if (deck.isCustom) {
            const delBtn = document.createElement('button');
            delBtn.className = 'icon-btn';
            delBtn.textContent = '🗑️';
            delBtn.onclick = () => deleteCustomDeck(deck.customIndex, category);
            row.appendChild(delBtn);
        }

        list.appendChild(row);
    });
}

function deleteCustomDeck(customIndex, category) {
    if (!confirm('¿Querés borrar este mazo?')) return;
    const saved = JSON.parse(localStorage.getItem('custom_decks') || '[]');
    saved.splice(customIndex, 1);
    localStorage.setItem('custom_decks', JSON.stringify(saved));
    init().then(() => {
        const stillHasCategory = allDecks.some(d => (d.categoria || 'General') === category);
        if (stillHasCategory) showDecks(category);
        else showFolders();
    });
}

document.getElementById('btn-mix-all').onclick = () => {
    let pool = [];
    allDecks.forEach(d => pool.push(...d.preguntas));
    if (pool.length === 0) return alert('No hay preguntas cargadas todavía.');
    
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    startQuiz({ titulo: '⚡ Repaso Mix', preguntas: pool.slice(0, 15) }, pool.slice(0, 15));
};

function startQuiz(deck, questionsList) {
    currentDeck = deck;
    activeQuestions = [...questionsList];
    wrongQuestions = [];
    currentIndex = 0;
    score = 0;
    streak = 0;
    maxStreak = 0;
    switchView('quiz', deck.titulo);
    renderQuestion();
}

function renderQuestion() {
    const q = activeQuestions[currentIndex];
    document.getElementById('feedback-box').classList.add('hidden');
    document.getElementById('copy-toast').classList.add('hidden');
    document.getElementById('question-counter').textContent = `Pregunta ${currentIndex + 1} de ${activeQuestions.length}`;
    document.getElementById('streak-badge').textContent = `🔥 ${streak}`;
    document.getElementById('progress-fill').style.width = `${(currentIndex / activeQuestions.length) * 100}%`;
    document.getElementById('question-text').textContent = q.pregunta;

    lastCorrectAnswer = q.opciones[0];
    let mixedOptions = q.opciones.map((texto, idx) => ({
        texto: texto,
        esCorrecta: idx === 0
    }));

    for (let i = mixedOptions.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [mixedOptions[i], mixedOptions[j]] = [mixedOptions[j], mixedOptions[i]];
    }

    const container = document.getElementById('options-container');
    container.innerHTML = '';

    mixedOptions.forEach(opt => {
        const btn = document.createElement('button');
        btn.className = 'option-btn';
        btn.textContent = opt.texto;
        btn.onclick = () => handleAnswer(btn, opt.esCorrecta, mixedOptions, q);
        container.appendChild(btn);
    });
}

function handleAnswer(selectedBtn, isCorrect, mixedOptions, questionObj) {
    const buttons = document.querySelectorAll('.option-btn');
    buttons.forEach((b, i) => {
        b.disabled = true;
        if (mixedOptions[i].esCorrecta) b.classList.add('correct');
    });

    lastUserChoice = selectedBtn.textContent;
    if (isCorrect) {
        score++;
        streak++;
        if (streak > maxStreak) maxStreak = streak;
    } else {
        streak = 0;
        selectedBtn.classList.add('wrong');
        wrongQuestions.push(questionObj);
    }

    document.getElementById('streak-badge').textContent = `🔥 ${streak}`;
    document.getElementById('explanation-text').textContent = questionObj.explicacion || "Sin explicación adicional.";
    document.getElementById('feedback-box').classList.remove('hidden');
}

document.getElementById('btn-next').onclick = () => {
    currentIndex++;
    if (currentIndex < activeQuestions.length) renderQuestion();
    else showResults();
};

function showResults() {
    switchView('results', 'Resultados');
    document.getElementById('score-text').textContent = `${score} / ${activeQuestions.length}`;
    document.getElementById('max-streak-text').textContent = `Mejor racha seguidas: 🔥 ${maxStreak}`;
    
    const btnRetryWrong = document.getElementById('btn-retry-wrong');
    if (wrongQuestions.length > 0) {
        btnRetryWrong.classList.remove('hidden');
        btnRetryWrong.textContent = `🔁 Repasar las ${wrongQuestions.length} falladas`;
        btnRetryWrong.onclick = () => startQuiz(currentDeck, wrongQuestions);
    } else {
        btnRetryWrong.classList.add('hidden');
    }
}

function copyPromptForAI() {
    const qText = activeQuestions[currentIndex].pregunta;
    const prompt = `Estoy estudiando y me salió esta pregunta:\n"${qText}"\n\nYo elegí: "${lastUserChoice}".\nLa respuesta correcta es: "${lastCorrectAnswer}".\n\nExplicame de forma clara, corta y con un ejemplo sencillo por qué esa es la correcta.`;
    if (navigator.clipboard) navigator.clipboard.writeText(prompt).catch(() => {});
    document.getElementById('copy-toast').classList.remove('hidden');
}

document.getElementById('btn-ia-chatgpt').addEventListener('click', copyPromptForAI);
document.getElementById('btn-ia-gemini').addEventListener('click', copyPromptForAI);

function saveParsedDeck(rawText) {
    const clean = rawText.replace(/```json/gi, '').replace(/```/g, '').trim();
    const newDeck = JSON.parse(clean);
    const saved = JSON.parse(localStorage.getItem('custom_decks') || '[]');
    if (Array.isArray(newDeck)) saved.push(...newDeck);
    else saved.push(newDeck);
    localStorage.setItem('custom_decks', JSON.stringify(saved));
    init();
    alert('¡Mazo guardado correctamente!');
}

document.getElementById('file-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
        try { saveParsedDeck(ev.target.result); }
        catch (err) { alert('Error: El archivo JSON no es válido.'); }
    };
    reader.readAsText(file);
});

document.getElementById('btn-open-paste').onclick = () => document.getElementById('paste-box').classList.remove('hidden');
document.getElementById('btn-cancel-paste').onclick = () => document.getElementById('paste-box').classList.add('hidden');
document.getElementById('btn-save-paste').onclick = () => {
    try {
        saveParsedDeck(document.getElementById('paste-area').value);
        document.getElementById('paste-area').value = '';
        document.getElementById('paste-box').classList.add('hidden');
    } catch (err) {
        alert('El texto pegado no tiene el formato JSON válido.');
    }
};

document.getElementById('btn-copy-prompt').onclick = () => {
    if (navigator.clipboard) {
        navigator.clipboard.writeText(NOTEBOOKLM_PROMPT).then(() => {
            alert('¡Prompt copiado! Pegalo en NotebookLM o ChatGPT junto con tus apuntes y después usá "📝 Pegar JSON".');
        });
    }
};

document.getElementById('btn-export').onclick = () => {
    const saved = localStorage.getItem('custom_decks');
    if (!saved || saved === '[]') return alert('Todavía no importaste ningún mazo propio para exportar.');
    const blob = new Blob([saved], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mis_mazos_respaldo.json';
    a.click();
    URL.revokeObjectURL(url);
};

btnHome.onclick = showFolders;
document.getElementById('btn-back-folders').onclick = showFolders;
document.getElementById('btn-restart').onclick = () => startQuiz(currentDeck, currentDeck.preguntas);

init();
