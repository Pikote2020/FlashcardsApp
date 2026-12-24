// Registrar Service Worker para permitir instalación y modo offline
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

const views = {
    folders: document.getElementById('view-folders'),
    decks: document.getElementById('view-decks'),
    quiz: document.getElementById('view-quiz'),
    results: document.getElementById('view-results')
};
const headerTitle = document.getElementById('header-title');
const btnHome = document.getElementById('btn-home');

async function init() {
    const saved = localStorage.getItem('custom_decks');
    const customDecks = saved ? JSON.parse(saved).map((d, idx) => ({ ...d, isCustom: true, customIndex: idx })) : [];

    try {
        const res = await fetch('mazos.json');
        const baseDecks = await res.json();
        allDecks = [...baseDecks, ...customDecks];
    } catch (e) {
        allDecks = customDecks;
    }
    showFolders();
}

function switchView(viewName, title) {
    Object.values(views).forEach(v => v.classList.add('hidden'));
    views[viewName].classList.remove('hidden');
    headerTitle.textContent = title;
    btnHome.classList.toggle('hidden', viewName === 'folders');
}

function showFolders() {
    switchView('folders', 'FlashQuiz');
    const list = document.getElementById('folders-list');
    list.innerHTML = '';

    const categories = [...new Set(allDecks.map(d => d.categoria || 'General'))];
    categories.forEach(cat => {
        const count = allDecks.filter(d => (d.categoria || 'General') === cat).length;
        const btn = document.createElement('button');
        btn.className = 'card-btn';
        btn.innerHTML = `<span>📁 ${cat}</span><span class="subtitle">${count} mazos</span>`;
        btn.onclick = () => showDecks(cat);
        list.appendChild(btn);
    });
}

function showDecks(category) {
    switchView('decks', category);
    const list = document.getElementById('decks-list');
    list.innerHTML = '';

    const filtered = allDecks.filter(d => (d.categoria || 'General') === category);
    filtered.forEach(deck => {
        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.gap = '8px';

        const btn = document.createElement('button');
        btn.className = 'card-btn';
        btn.style.flex = '1';
        btn.innerHTML = `<span>📝 ${deck.titulo}</span><span class="subtitle">${deck.preguntas.length} preg.</span>`;
        btn.onclick = () => startQuiz(deck, deck.preguntas);
        row.appendChild(btn);

        if (deck.isCustom) {
            const delBtn = document.createElement('button');
            delBtn.className = 'card-btn';
            delBtn.style.padding = '18px 14px';
            delBtn.innerHTML = '🗑️';
            delBtn.onclick = () => deleteCustomDeck(deck.customIndex, category);
            row.appendChild(delBtn);
        }

        list.appendChild(row);
    });
}

function deleteCustomDeck(customIndex, category) {
    if (!confirm('¿Querés borrar este mazo importado?')) return;
    const saved = JSON.parse(localStorage.getItem('custom_decks') || '[]');
    saved.splice(customIndex, 1);
    localStorage.setItem('custom_decks', JSON.stringify(saved));
    init().then(() => {
        const stillHasCategory = allDecks.some(d => (d.categoria || 'General') === category);
        if (stillHasCategory) showDecks(category);
        else showFolders();
    });
}

// Modo Mix: junta todas las preguntas y elige hasta 15 al azar
document.getElementById('btn-mix-all').onclick = () => {
    let pool = [];
    allDecks.forEach(d => pool.push(...d.preguntas));
    if (pool.length === 0) return alert('No hay preguntas cargadas todavía.');
    
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const mixDeck = { titulo: '⚡ Repaso Mix', preguntas: pool.slice(0, 15) };
    startQuiz(mixDeck, mixDeck.preguntas);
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
    if (currentIndex < activeQuestions.length) {
        renderQuestion();
    } else {
        showResults();
    }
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

// Copia al portapapeles de forma instantánea mientras el enlace <a> abre la IA sin bloqueos
function copyPromptForAI() {
    const qText = activeQuestions[currentIndex].pregunta;
    const prompt = `Estoy estudiando y me salió esta pregunta:\n"${qText}"\n\nYo elegí: "${lastUserChoice}".\nLa respuesta correcta es: "${lastCorrectAnswer}".\n\nExplicame de forma clara, corta y con un ejemplo sencillo por qué esa es la correcta.`;
    
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(prompt).catch(() => {});
    }
    document.getElementById('copy-toast').classList.remove('hidden');
}

document.getElementById('btn-ia-chatgpt').addEventListener('click', copyPromptForAI);
document.getElementById('btn-ia-gemini').addEventListener('click', copyPromptForAI);

// Importar JSON
document.getElementById('file-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
        try {
            const newDeck = JSON.parse(event.target.result);
            const saved = JSON.parse(localStorage.getItem('custom_decks') || '[]');
            if (Array.isArray(newDeck)) saved.push(...newDeck);
            else saved.push(newDeck);
            localStorage.setItem('custom_decks', JSON.stringify(saved));
            init();
            alert('¡Mazo importado correctamente!');
        } catch (err) {
            alert('Error: El archivo JSON no tiene el formato válido.');
        }
    };
    reader.readAsText(file);
});

// Exportar respaldo de todos los mazos importados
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
