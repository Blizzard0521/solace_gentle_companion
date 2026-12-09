// speech.js – reading aloud and listening.
// STANDARD API: Web Speech API
//   - speechSynthesis + SpeechSynthesisUtterance: text-to-speech using the
//     voices installed on the device.
//   - SpeechRecognition (webkitSpeechRecognition in Chrome/Safari): speech-to-text.
//     In Chrome the microphone audio is sent to Google's servers to be recognised,
//     so it needs an internet connection. Firefox does not support it at all.

const synth = window.speechSynthesis || null;
export const speechSupported = Boolean(synth);

// ---------- Voices ----------
// Voices often arrive a moment AFTER the page loads (Chrome fires 'voiceschanged').
// This returns a Promise (like an asyncio Future) that resolves with the voice list.
export function loadVoices(timeoutMs = 2500) {
  return new Promise((resolve) => {
    if (!synth) return resolve([]);
    if (synth.getVoices().length) return resolve(synth.getVoices());
    const done = () => resolve(synth.getVoices());
    synth.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, timeoutMs);   // Safari may never fire the event
  });
}

// Run a callback if the voice list changes later (e.g. a voice finishes installing)
export function onVoicesChanged(callback) {
  synth?.addEventListener('voiceschanged', callback);
}

// Pick the best voice for a list of language codes, e.g. ['en-MY', 'en-GB', 'en-US'].
// Order of preference:
//   1. on-device voices for each code in turn (work offline, usually send word 'boundary' events)
//   2. network voices (e.g. "Google UK English") – only when online
//   3. any voice with the same base language ("en-AU" for "en")
// Android reports codes like "en_US", so we normalise to "en-us" before comparing.
const norm = (code) => code.replace('_', '-').toLowerCase();
export function findVoice(voices, codes, allowRemote = navigator.onLine) {
  const usable = voices.filter((v) => v.localService || allowRemote);
  for (const localOnly of [true, false]) {
    for (const code of codes) {
      const v = usable.find((v) => (v.localService || !localOnly) && norm(v.lang) === norm(code));
      if (v) return v;
    }
  }
  const base = norm(codes[0]).split('-')[0];
  return usable.find((v) => norm(v.lang).split('-')[0] === base) || null;
}

// ---------- Sentences ----------
// Chrome can cut off long utterances (~15 s), so we speak one sentence at a time.
// Each piece remembers where it starts in the full text, for word highlighting.
export function splitSentences(text, lang) {
  if ('Segmenter' in Intl) {
    return [...new Intl.Segmenter(lang, { granularity: 'sentence' }).segment(text)]
      .map((s) => ({ text: s.segment, start: s.index }));
  }
  // Fallback: like re.finditer in Python – a run of text up to . ! ? or 。！？
  return [...text.matchAll(/[^.!?。！？]+[.!?。！？]*\s*/g)]
    .map((m) => ({ text: m[0], start: m.index }));
}

// ---------- The speaker ----------
// handlers = { onStart, onSentence(start, end), onWord(charIndex), onEnd, onError(code) }
export function createSpeaker(handlers) {
  let sentences = [];
  let index = 0;          // which sentence we are on
  let voice = null;
  let volume = 1;
  let status = 'idle';    // 'idle' | 'speaking' | 'paused'
  let run = 0;            // bumped on every start/stop, so events from an old run are ignored
  let current = null;     // keep a reference: Chrome can drop 'end' events of garbage-collected utterances

  function speakFrom(i) {
    const myRun = ++run;
    if (synth.speaking || synth.pending) synth.cancel();
    index = i;
    status = 'speaking';
    handlers.onStart?.();
    sayNext(myRun);
  }

  function sayNext(myRun) {
    if (myRun !== run) return;                 // stopped or restarted meanwhile
    if (index >= sentences.length) {           // all sentences done
      status = 'idle';
      handlers.onEnd?.();
      return;
    }
    const s = sentences[index];
    const u = new SpeechSynthesisUtterance(s.text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 0.9;                              // a little slower than normal: calmer
    u.volume = volume;
    u.onstart = () => { if (myRun === run) handlers.onSentence?.(s.start, s.start + s.text.length); };
    // 'boundary' fires at each word: charIndex is relative to THIS sentence
    u.onboundary = (e) => { if (myRun === run && e.name !== 'sentence') handlers.onWord?.(s.start + e.charIndex); };
    u.onend = () => { if (myRun === run) { index++; sayNext(myRun); } };
    u.onerror = (e) => {
      if (myRun !== run || e.error === 'interrupted' || e.error === 'canceled') return;
      status = 'idle';
      handlers.onError?.(e.error);
    };
    current = u;
    synth.speak(u);
  }

  return {
    get status() { return status; },
    speak(text, chosenVoice) {
      voice = chosenVoice;
      sentences = splitSentences(text, voice.lang);
      speakFrom(0);
    },
    // Pause = stop now and remember the sentence. Resume = start that sentence again.
    // (speechSynthesis.pause() is unreliable on Android, so we don't rely on it.)
    pause() {
      if (status !== 'speaking') return;
      run++;
      synth.cancel();
      status = 'paused';
    },
    resume() { if (status === 'paused') speakFrom(index); },
    stop() {
      run++;
      if (synth) synth.cancel();
      status = 'idle';
    },
    setVolume(v) { volume = v; },              // applies from the next sentence
  };
}

// ---------- Listening (speech recognition) ----------
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
export const recognitionSupported = Boolean(Recognition);

// handlers = { onInterim(text), onFinal(text), onError(code), onEnd }
export function createListener(handlers) {
  let rec = null;   // the active recognition session, or null
  return {
    get active() { return rec !== null; },
    start(lang) {
      const r = new Recognition();
      rec = r;
      rec.lang = lang;              // e.g. 'ms-MY' – must match the chosen language
      rec.interimResults = true;    // give us partial text while the user is still talking
      rec.continuous = false;       // stop after one question
      rec.maxAlternatives = 1;
      rec.onresult = (e) => {
        // e.results is a list of phrases; each has a best guess [0] and an isFinal flag
        let text = '';
        let isFinal = false;
        for (const result of e.results) {
          text += result[0].transcript;
          isFinal = isFinal || result.isFinal;
        }
        (isFinal ? handlers.onFinal : handlers.onInterim)?.(text);
      };
      // Error codes: 'not-allowed' (mic blocked), 'no-speech', 'network' (offline), 'audio-capture'
      rec.onerror = (e) => handlers.onError?.(e.error);
      rec.onend = () => {
        if (rec !== r && rec !== null) return;   // a newer session has started: ignore
        rec = null;
        handlers.onEnd?.();
      };
      rec.start();
    },
    // Forget the session straight away, so the UI doesn't wait for a late 'end' event
    stop() {
      const r = rec;
      rec = null;
      r?.stop();
    },
  };
}
