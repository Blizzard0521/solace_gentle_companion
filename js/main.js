// main.js – the entry point. It loads the content and wires the UI to the modules.
// Modules never talk to each other directly: only this file knows about all of them.

import { createOrb } from './orb.js';   // like: from orb import create_orb
import {
  speechSupported, loadVoices, onVoicesChanged, getVoices, findVoice, createSpeaker,
  recognitionSupported, createListener, sayOnce, speechDebug,
} from './speech.js';
import * as sound from './sound.js';   // like: import sound
import { findAnswer } from './qa.js';

// ---- App state (like a small Python dict holding "global" values) ----
const state = {
  content: null,              // the parsed data/content.json
  lang: 'en',                 // 'en' | 'ms' | 'zh' | 'ta'
  statusKey: 'statusReady',   // which status message is showing (so we can re-translate it)
  orb: null,                  // the WebGL orb (or its static fallback)
  voices: [],                 // speech voices installed on this device
  lastSpoken: null,           // { text, isStep } – what Replay repeats
  speakingStep: false,        // true while the step (not an answer) is being read
  answer: null,               // null | a Q&A entry | 'none' (no match)
};

// ---- Shortcuts to page elements ----
const $ = (id) => document.getElementById(id);
const els = {
  status: $('status'),
  stepText: $('step-text'),
  voiceNote: $('voice-note'),
  answerText: $('answer-text'),
  read: $('btn-read'),
  pause: $('btn-pause'),
  replay: $('btn-replay'),
  volume: $('volume'),
  mic: $('btn-mic'),
  micLabel: $('mic-label'),
  micNote: $('mic-note'),
  transcript: $('transcript'),
  questions: $('questions'),
  listen: $('btn-listen'),
  langButtons: document.querySelectorAll('.lang-switch button'),
};

const lang = () => state.content.languages[state.lang];   // current language block
const t = (key) => lang().ui[key];                         // t('read') -> "Read this step"

function setStatus(key) {
  state.statusKey = key;
  els.status.textContent = t(key);
}

// ================= Step text with word highlighting =================
// Wrap every word in a <span> that remembers where it starts in the string.
// A speech 'boundary' event gives a character index, so we can find the word.
function renderStepText() {
  const text = lang().stepText;
  const segments = 'Segmenter' in Intl
    ? [...new Intl.Segmenter(lang().htmlLang, { granularity: 'word' }).segment(text)]  // also splits Chinese
    : [...text.matchAll(/\S+|\s+/g)].map((m) => ({ segment: m[0], index: m.index }));
  els.stepText.textContent = '';
  for (const seg of segments) {
    const span = document.createElement('span');
    span.textContent = seg.segment;
    span.dataset.start = seg.index;
    els.stepText.append(span);
  }
}

function clearHighlight() {
  els.stepText.classList.remove('reading');
  for (const span of els.stepText.children) span.classList.remove('sentence', 'word-now');
}

function highlightSentence(start, end) {
  els.stepText.classList.add('reading');
  for (const span of els.stepText.children) {
    const i = Number(span.dataset.start);
    span.classList.toggle('sentence', i >= start && i < end);
    span.classList.remove('word-now');
  }
}

function highlightWord(charIndex) {
  let word = null;   // the last span that starts at or before charIndex
  for (const span of els.stepText.children) {
    if (Number(span.dataset.start) <= charIndex) word = span; else break;
  }
  els.stepText.querySelector('.word-now')?.classList.remove('word-now');
  word?.classList.add('word-now');
}

// ================= Read aloud (speechSynthesis) =================
// Re-run on every use, so late-loading Android voices are picked up.
// English may fall back to the device's default voice; other languages may not.
function voiceForLang() {
  if (!state.voices.length) state.voices = getVoices();   // Android: list may fill in without an event
  return findVoice(state.voices, lang().voiceLangs, navigator.onLine, state.lang === 'en');
}

const speaker = createSpeaker({
  onStart() {
    sound.startTone();                            // soft tone fades in
    state.orb.setState('speaking');
    setStatus('statusSpeaking');
    updateButtons();
  },
  onSentence(start, end) { if (state.speakingStep) highlightSentence(start, end); },
  onWord(charIndex) {
    state.orb.pulse();                            // the orb "kicks" on every word
    if (state.speakingStep) highlightWord(charIndex);
  },
  onEnd() {
    if (state.speakingStep) sound.chime();        // gentle "ding" when the whole step is done
    finishSpeaking();
  },
  onError(code) {
    console.warn('Speech error:', code);     // e.g. 'network' if a cloud voice goes offline
    finishSpeaking();
    showNoVoice();                           // never fail silently
  },
});

function finishSpeaking() {
  sound.stopTone();                               // tone fades out
  clearHighlight();
  state.orb.setState('idle');
  setStatus('statusReady');
  updateButtons();
  if (state.voices.length || !speechSupported) checkVoice();   // back to "no voice" if needed
}

function speak(text, isStep) {
  const voice = voiceForLang();
  if (!voice) { showNoVoice(); return; }          // never fail silently
  state.lastSpoken = { text, isStep };
  state.speakingStep = isStep;
  sound.unlockAudio();                            // we are inside a tap, so audio is allowed
  speaker.setVolume(Number(els.volume.value));
  speaker.speak(text, voice);
}

// No voice for this language: keep the text, explain, and make the orb still
function showNoVoice() {
  els.voiceNote.textContent = t('noVoiceLong');
  els.voiceNote.hidden = false;
  state.orb.setState('static');
  setStatus('statusNoVoice');
}

// Check the current language whenever the language or the voice list changes
function checkVoice() {
  if (!speechSupported || !voiceForLang()) {
    showNoVoice();
  } else {
    els.voiceNote.hidden = true;
    if (state.statusKey === 'statusNoVoice') { state.orb.setState('idle'); setStatus('statusReady'); }
  }
}

function updateButtons() {
  const status = speaker.status;
  els.pause.disabled = status === 'idle';
  // Swapping data-i18n means a language switch re-translates the right word
  els.pause.dataset.i18n = status === 'paused' ? 'resume' : 'pause';
  els.pause.textContent = t(els.pause.dataset.i18n);
  els.replay.disabled = !state.lastSpoken;
}

// ================= Answers (qa.js) =================
function answerText() {
  if (!state.answer) return t('answerPlaceholder');
  if (state.answer === 'none') return t('noMatch');
  return (state.answer[state.lang] || state.answer.en).a;   // fall back to English
}

function showAnswer(entry) {
  state.answer = entry || 'none';
  els.answerText.textContent = answerText();
  els.listen.disabled = false;
  speak(answerText(), false);          // read the answer aloud straight away
}

// One button per question, for people who can't or don't want to speak
function renderQuestions() {
  els.questions.textContent = '';
  for (const entry of state.content.qa) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn';
    btn.textContent = (entry[state.lang] || entry.en).q;
    btn.addEventListener('click', () => {
      els.transcript.textContent = btn.textContent;
      showAnswer(entry);
    });
    els.questions.append(btn);
  }
}

// ================= Voice questions (SpeechRecognition) =================
const listener = createListener({
  onInterim(text) { els.transcript.textContent = `“${text}”`; },      // grey, still changing
  onFinal(text) {
    els.transcript.textContent = `“${text}”`;
    setMicUI(false);
    showAnswer(findAnswer(text, state.content.qa, state.lang));
  },
  onError(code) {
    console.warn('Recognition error:', code);
    const key = code === 'not-allowed' || code === 'service-not-allowed' ? 'micDenied'
      : code === 'network' ? 'offline' : 'micError';
    els.transcript.textContent = t(key);
  },
  onEnd() { setMicUI(false); },
});

function startListening() {
  speaker.stop();                      // stop talking so the app doesn't hear itself
  finishSpeaking();
  sound.unlockAudio();
  els.transcript.textContent = '…';
  listener.start(lang().recognitionLang);
  setMicUI(true);
}

// Mic button + orb + status while listening (on = true) or not
function setMicUI(on) {
  els.mic.setAttribute('aria-pressed', String(on));
  els.micLabel.dataset.i18n = on ? 'stopListening' : 'ask';
  els.micLabel.textContent = t(els.micLabel.dataset.i18n);
  if (on) {
    state.orb.setState('listening');
    setStatus('statusListening');
  } else if (state.statusKey === 'statusListening') {
    finishSpeaking();                  // back to Ready (or "Voice not available")
  }
}

// Hide the mic where recognition isn't supported; disable it while offline
function updateMic() {
  const offline = !navigator.onLine;
  els.mic.hidden = !recognitionSupported;
  els.transcript.hidden = !recognitionSupported;
  els.mic.disabled = offline;
  const note = !recognitionSupported ? 'micUnsupported' : offline ? 'offline' : null;
  els.micNote.hidden = !note;
  if (note) els.micNote.textContent = t(note);
}

// ================= Debug panel (only with ?debug=1 in the URL) =================
function setupDebug() {
  if (new URLSearchParams(location.search).get('debug') !== '1') return;
  $('debug').hidden = false;
  const refresh = () => {
    const v = voiceForLang();
    const sp = speechDebug();
    $('debug-info').textContent = [
      `voices: ${sp.voiceCount}`,
      `selected voice: ${v ? `${v.name} (${v.lang})${v.localService ? '' : ' [network]'}` : 'none'}`,
      `language: ${state.lang} (online: ${navigator.onLine})`,
      `AudioContext: ${sound.audioState()}`,
      `speechSynthesis: speaking=${sp.speaking} paused=${sp.paused} pending=${sp.pending}`,
      `last speech error: ${sp.lastError || 'none'}`,
    ].join('\n');
  };
  setInterval(refresh, 500);
  refresh();
  // Sound test: chime (Web Audio) + "Test" in English (speechSynthesis)
  $('btn-sound-test').addEventListener('click', () => {
    speaker.stop();                       // stop any reading first, so the UI stays in sync
    finishSpeaking();
    sound.unlockAudio();
    sound.chime();
    const en = state.content.languages.en.voiceLangs;
    sayOnce('Test', findVoice(getVoices(), en, navigator.onLine, true));
  });
}

// ================= Language switch =================
function applyLanguage(code) {
  speaker.stop();                       // don't keep talking in the old language
  state.lang = code;
  state.lastSpoken = null;
  document.documentElement.lang = lang().htmlLang;   // screen readers + correct fonts

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  els.stepText.lang = lang().htmlLang;
  renderStepText();
  els.answerText.textContent = answerText();      // same answer, new language
  els.transcript.textContent = t('transcriptHint');
  renderQuestions();
  updateMic();

  els.langButtons.forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.lang === code));
  });
  localStorage.setItem('gc-lang', code);   // remember the choice between visits

  finishSpeaking();
}

// ================= Start-up =================
async function loadContent() {
  const response = await fetch('data/content.json');   // relative path
  if (!response.ok) throw new Error(`content.json: HTTP ${response.status}`);
  return response.json();                              // like json.load(f)
}

async function init() {
  // Orb first, so it shows while content loads. Add ?static to the URL to test the fallback.
  state.orb = createOrb($('orb'), $('orb-fallback'), {
    forceStatic: new URLSearchParams(location.search).has('static'),
  });

  try {
    state.content = await loadContent();
  } catch (err) {
    console.error(err);                                // never fail silently
    els.status.textContent = 'Could not load content. Please reload the page.';
    return;
  }

  // Buttons → callbacks (like command=... in Tkinter)
  els.langButtons.forEach((btn) => btn.addEventListener('click', () => applyLanguage(btn.dataset.lang)));
  els.read.addEventListener('click', () => speak(lang().stepText, true));
  els.replay.addEventListener('click', () => state.lastSpoken && speak(state.lastSpoken.text, state.lastSpoken.isStep));
  els.listen.addEventListener('click', () => speak(answerText(), false));
  els.mic.addEventListener('click', () => {
    if (listener.active) { listener.stop(); setMicUI(false); } else { startListening(); }
  });
  els.pause.addEventListener('click', () => {
    if (speaker.status === 'speaking') {
      speaker.pause();
      sound.stopTone();
      clearHighlight();
      state.orb.setState('idle');
      setStatus('statusReady');
      updateButtons();
    } else if (speaker.status === 'paused') {
      speaker.resume();
    }
  });
  // One slider controls both: the Web Audio master gain and the speech volume
  els.volume.addEventListener('input', () => {
    const v = Number(els.volume.value);
    sound.setVolume(v);
    speaker.setVolume(v);
  });
  sound.setVolume(Number(els.volume.value));
  // Autoplay rules: audio may only start inside a user gesture. 'click' counts as a
  // gesture on Android; 'pointerdown' from a finger does not.
  document.addEventListener('click', sound.unlockAudio);
  document.addEventListener('keydown', sound.unlockAudio);

  const saved = localStorage.getItem('gc-lang');
  applyLanguage(saved in state.content.languages ? saved : 'en');

  // Voices can load late: wait for them, then re-check if the list changes again
  state.voices = await loadVoices();
  console.log('Voices:', state.voices.map((v) => `${v.name} (${v.lang})`));
  checkVoice();
  onVoicesChanged(() => { state.voices = getVoices(); checkVoice(); });
  setupDebug();

  // Online/offline: recognition and cloud voices need internet, so re-check both
  const onNetworkChange = () => { updateMic(); checkVoice(); };
  window.addEventListener('online', onNetworkChange);
  window.addEventListener('offline', onNetworkChange);
}

// PWA: register the service worker so the app can open offline.
// './sw.js' is relative, so its scope is this folder (works on GitHub Pages too).
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js')
    .catch((err) => console.warn('Service worker registration failed:', err));
}

init();
