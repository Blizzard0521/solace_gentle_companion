// main.js – the entry point. It loads the content and wires the UI together.
// Later steps import orb.js, speech.js, sound.js and qa.js here.

// ---- App state (like a small Python dict holding "global" values) ----
const state = {
  content: null,      // the parsed data/content.json
  lang: 'en',         // 'en' | 'ms' | 'zh' | 'ta'
  statusKey: 'statusReady', // which status message is showing (so we can re-translate it)
};

// ---- Shortcuts to page elements (like caching lookups in variables) ----
const $ = (id) => document.getElementById(id);
const els = {
  status: $('status'),
  stepText: $('step-text'),
  answerText: $('answer-text'),
  langButtons: document.querySelectorAll('.lang-switch button'),
};

// Look up a UI string in the current language: t('read') -> "Read this step"
function t(key) {
  return state.content.languages[state.lang].ui[key];
}

// Show a status message by key, e.g. setStatus('statusSpeaking')
function setStatus(key) {
  state.statusKey = key;
  els.status.textContent = t(key);
}

// ---- Load content.json ----
// fetch() is asynchronous, like an asyncio coroutine in Python:
// `await` pauses this function until the file arrives, without freezing the page.
async function loadContent() {
  const response = await fetch('data/content.json');   // relative path
  if (!response.ok) throw new Error(`content.json: HTTP ${response.status}`);
  return response.json();                              // like json.load(f)
}

// ---- Switch language: re-fill every translatable piece of text ----
function applyLanguage(lang) {
  state.lang = lang;
  const L = state.content.languages[lang];

  // Tell the browser (and screen readers) which language the page is in
  document.documentElement.lang = L.htmlLang;

  // Every element with data-i18n="key" gets the translated string for that key
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = L.ui[el.dataset.i18n];
  });

  els.stepText.textContent = L.stepText;
  els.answerText.textContent = L.ui.answerPlaceholder;
  setStatus(state.statusKey);

  // Mark the selected language button as pressed
  els.langButtons.forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.lang === lang));
  });

  localStorage.setItem('gc-lang', lang);   // remember the choice between visits
}

// ---- Start-up ----
async function init() {
  try {
    state.content = await loadContent();
  } catch (err) {
    // Never fail silently: tell the user and log the details for debugging
    console.error(err);
    els.status.textContent = 'Could not load content. Please reload the page.';
    return;
  }

  // Language buttons: one click handler each (like binding a callback in Tkinter)
  els.langButtons.forEach((btn) => {
    btn.addEventListener('click', () => applyLanguage(btn.dataset.lang));
  });

  const saved = localStorage.getItem('gc-lang');
  applyLanguage(saved in state.content.languages ? saved : 'en');
  console.log('Gentle Companion ready');
}

init();
