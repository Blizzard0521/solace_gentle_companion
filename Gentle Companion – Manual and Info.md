# Gentle Companion – Manual and Info

## Big picture

Gentle Companion is a small offline-capable web app that reads one estate step (Amanah Raya, Step 3 of 10) aloud with a calm animated orb, and answers spoken questions about that step from a fixed list. It is plain HTML, CSS and JavaScript ES modules: no framework, no build step, no server code, no AI calls.

| File | Job | Standard API |
| --- | --- | --- |
| index.html | Page structure, ARIA labels, the not-affiliated line | HTML |
| style.css | Gentle Mode colours, 48px buttons, focus outlines, fallback orb | CSS |
| js/main.js | Entry point: loads content.json, switches language, wires buttons to modules | DOM |
| js/orb.js | Animated orb drawn by a fragment shader; static CSS fallback | WebGL (OpenGL ES 2.0) |
| js/sound.js | Background tone, end-of-step chime, master volume | Web Audio API |
| js/speech.js | Read aloud with word highlighting; voice questions | Web Speech API |
| js/qa.js | Matches the heard question to a Q&A entry by keywords | Plain JS |
| data/content.json | All text in EN, BM, ZH, TA and the 6 Q&A pairs | JSON |
| manifest.webmanifest, sw.js | Install to home screen; open offline | Web App Manifest + Service Worker |

**How data flows.** main.js fetches content.json once. When the user taps Read, main.js asks speech.js to speak the step sentence by sentence. speech.js reports events back (start, each word, end). main.js reacts: it highlights the word, kicks the orb, fades the tone in, and plays the chime at the end.

**One rule to remember:** modules never call each other directly; only main.js knows about all of them. This keeps each file small enough to explain on its own, like separate Python modules imported by one main.py.

## The four standard APIs

The marking criterion asks for a standard API such as OpenGL. WebGL **is** OpenGL ES 2.0 exposed to JavaScript, so it is the direct answer; the other three are W3C/WHATWG browser standards.

| API | Standard behind it | What we use it for | Key calls to name |
| --- | --- | --- | --- |
| WebGL 1.0 | Khronos (OpenGL ES 2.0) | The orb: a fragment shader paints a soft radial gradient every frame | `getContext('webgl')`, `createShader`, `uniform1f`, `drawArrays`, `requestAnimationFrame` |
| Web Audio API | W3C | Background tone, end-of-step chime, master volume | `AudioContext`, `OscillatorNode`, `GainNode`, `setTargetAtTime`, `exponentialRampToValueAtTime` |
| Web Speech API | W3C Community Group | Read aloud (synthesis) and voice questions (recognition) | `speechSynthesis.speak`, `SpeechSynthesisUtterance`, `onboundary`, `voiceschanged`, `webkitSpeechRecognition` |
| Web App Manifest + Service Worker | W3C | Install to home screen; open offline | `manifest.webmanifest`, `navigator.serviceWorker.register`, `caches.addAll`, `caches.match` |

### WebGL in one breath

The GPU runs two tiny GLSL programs. The **vertex shader** only places two triangles that cover the canvas. The **fragment shader** runs once per pixel: it measures the pixel's distance from the centre and blends light green to #3F6F68 with `smoothstep`, then adds a halo and an optional ring. JavaScript sends only six numbers per frame (uniforms: time, size, glow, ring, shimmer, resolution).

### Web Audio in one breath

Sound is a graph of nodes joined like pipes: oscillators flow into gain nodes, which flow into one **master GainNode** (the volume slider), which flows to the speakers. The AudioContext is created only after the first tap because browsers block autoplay.

### Web Speech in one breath

**Synthesis** runs on the device with installed voices. We split text into sentences (Chrome can cut off long utterances) and listen for `boundary` events, which give the character index of each word. **Recognition** in Chrome sends microphone audio to Google's servers, so it needs internet; Firefox has none.

### Manifest and service worker in one breath

The manifest is a JSON "ID card" (name, icons, colours, `display: standalone`) that makes the app installable. The service worker is a background script between the page and the network. On install it caches the 12 app-shell files; on every request it answers from the cache first (cache-first), so the app opens in airplane mode.

## Module walkthrough

Each file has one job. Learn the one-sentence summary first, then the details.

### main.js – the conductor

Loads content.json, switches language, and connects every button to the right module. Nothing else imports the other modules.

- `fetch` + `await` loads JSON without freezing the page, like `asyncio` in Python; `response.json()` is `json.load()`.
- Every translatable element has `data-i18n="key"`; `applyLanguage()` loops over them and swaps the text. It also sets `<html lang>` so screen readers pronounce BM, Chinese and Tamil correctly.
- `renderStepText()` wraps every word in a `<span data-start=…>` using `Intl.Segmenter` (which also splits Chinese). A boundary event's character index finds the matching span.
- Voice-not-available, recognition-unsupported and offline all show a visible note: the app never fails silently.
- `voiceForLang()` re-runs voice selection on every tap and on `voiceschanged`, because Android loads voices late. Only English may fall back to the device's default voice.
- `setupDebug()` shows a debug panel only when the URL has `?debug=1`: voice count, chosen voice, AudioContext state, `speaking`/`paused`/`pending`, the last speech error, and a **Sound test** button (chime + "Test").

### orb.js – WebGL

Builds the shader program once, then redraws every frame with `requestAnimationFrame` (a browser-scheduled `while True:` loop that pauses in hidden tabs).

- **Idle:** size follows `sin(2πt/5)`, one breath every 5 seconds.
- **Speaking:** a 1.5 Hz sine plus a "kick" set to 1 on every spoken word, decaying with `kick *= exp(-dt*6)` (gone in about 0.3 s).
- **Listening:** still, with a ring fading in. **Static:** dim and still, used for "Voice not available".
- `approach()` moves each value a fraction toward its target every frame, so states glide rather than jump.
- If `getContext('webgl')` returns null, or `prefers-reduced-motion` is on, or the GPU context is lost, a plain CSS circle is shown instead.

### speech.js – Web Speech

- `loadVoices()` returns a Promise that resolves on `voiceschanged` or after 2.5 s, because voices often load late and Safari may never fire the event.
- `findVoice()` order: on-device voice for each exact code, then network voices (only when online), then any voice whose lang starts with the same prefix (`en`), then, for English only, the device's default voice. `u.lang` is always set to the chosen voice's own lang, never a locale without a voice.
- **Android fix:** Chrome Android can silently drop a `speak()` that comes straight after `cancel()`. `cancelSpeech()` records the time, and `afterCancelDelay()` waits until 150 ms have passed. With no recent cancel it speaks immediately, which keeps the first `speak()` of a tap synchronous for iOS.
- `prepareToSpeak()` calls `resume()` first if `speechSynthesis.paused` is stuck on (another Chrome Android bug), then cancels anything still queued.
- `createSpeaker()` speaks one sentence at a time at rate 0.9. A `run` counter ignores events from a stopped run, like a cancellation token.
- **Pause** cancels and remembers the sentence; **Resume** restarts that sentence. We avoid `speechSynthesis.pause()` because it is unreliable on Android.
- `createListener()` sets `lang`, `interimResults = true` and `continuous = false`, and reports interim text, final text and errors (`not-allowed`, `no-speech`, `network`).

### sound.js – Web Audio

- `unlockAudio()` creates the `AudioContext` inside a `click`/`keydown` handler and resumes it if it is not `running`. A finger's `pointerdown` does not count as a user gesture on Android, which was a cause of silence. It also plays a 1-sample silent sound, which fully unlocks audio on iOS, and logs the state as `[audio] …`.
- `whenRunning()` makes the tone and chime wait until the context is really `running`, because `resume()` finishes asynchronously.
- `startTone()`: two sine oscillators at 196 Hz and 293.66 Hz (G3 and D4, a calm fifth), faded in to a gain of 0.04.
- `chime()`: E5 (659.25 Hz) plus a quieter octave, with an envelope that rises in 20 ms and fades over 1.5 s. Smooth edges mean no click.
- `setVolume()` glides the master gain with `setTargetAtTime`. The same slider also sets the speech utterance volume.

### qa.js – keyword matching

- `normalise()` lower-cases, applies Unicode NFKC and removes punctuation with `\p{L}\p{M}\p{N}` so it works for Tamil marks too.
- English and BM keywords must start at a word boundary ("ic" must not match "certificate"); Chinese and Tamil keywords match anywhere because Chinese has no spaces and Tamil adds suffixes.
- Score = number of matching keywords (a two-word keyword counts 2). The chosen language is tried first, then the other languages, to handle code-switching like "how long ke?".
- No match returns null, and the app says "I can only answer questions about this step…". 26 test questions across 4 languages all match correctly.

### sw.js – offline

- `install`: cache the 12 app-shell files under a versioned name (currently `gentle-companion-v3`).
- `activate`: delete older caches.
- `fetch`: `caches.match(request) || fetch(request)` – cache first, network as fallback. `ignoreSearch` means `?static` still works offline.

## Lecturer Q&A: eleven likely questions

Each answer is short enough to say out loud in about 20 seconds.

1. **Why WebGL?** WebGL is OpenGL ES 2.0 in the browser, so it is exactly the kind of standard graphics API the criterion names. It runs on the GPU, so a smooth 60 fps animation costs almost no battery, and it needs no plugin or install.
2. **How does the orb know when it is speaking?** It can't hear the audio, because speechSynthesis plays straight to the speakers and never passes through Web Audio. So we use the utterance's `boundary` event, which fires at the start of each word: each one gives the orb a small kick that fades in 0.3 s, on top of a gentle 1.5 Hz sine wave.
3. **What is a shader?** A small program in GLSL that runs on the GPU. Our fragment shader runs once for every pixel, every frame: it measures the pixel's distance from the centre and picks a colour from a soft green gradient. JavaScript only sends it a few numbers like time and size.
4. **Why create the AudioContext only after a tap?** Browsers block sound until the user interacts with the page, to stop websites playing audio by surprise. iOS is strictest. So `unlockAudio()` runs on the first tap and resumes the context if iOS suspends it later.
5. **Why split the text into sentences?** Chrome can silently cut off utterances longer than about 15 seconds. Short sentences avoid that, make Pause/Resume simple (we restart the current sentence), and let us highlight the sentence being read.
6. **What happens offline?** The service worker serves all 12 app files from the cache, so the app opens in airplane mode. Reading aloud still works with on-device voices. Voice questions need internet because Chrome sends audio to Google for recognition, so the mic is disabled and a note explains why. Tapped questions still work.
7. **What if there is no Malay or Tamil voice?** The text stays on screen, the status says "Voice not available", a note explains it in that language, and the orb goes still. We never fail silently. TESTING.md tells testers how to install the missing voices.
8. **Why is it accessible?** All text pairs pass WCAG AA contrast (lowest 4.76:1); body text is 16px and step text 20px; buttons are at least 48px; keyboard focus is always visible; the status line is `aria-live` so screen readers announce changes; the `lang` attribute changes with the language; reduced-motion users get a still orb; and every question can be tapped instead of spoken.
9. **Is this AI? How does it answer questions?** No AI and no network calls. qa.js normalises the text and counts matching keywords from our own reviewed glossary, then picks the best entry. That makes every answer predictable and safe for a sensitive legal topic, and unknown questions get a polite redirect to Amanah Raya.
10. **Why Amanah Raya, and why the disclaimer?** ARB is the government-owned trustee company that handles summary administration for estates of RM600,000 or less with only movable property, so it is the real local organisation families deal with at this step. We show "not affiliated" because this is a student concept and must not look like an official ARB service.
11. **It had no sound on Android at first. What was wrong, and how did you fix it?** Three Chrome Android quirks. A `speak()` straight after `cancel()` is silently dropped, so we wait 150 ms after a cancel (but speak immediately otherwise, which iOS needs). The speech engine can get stuck "paused", so we call `resume()` first. And a finger's `pointerdown` is not a user gesture on Android, so the AudioContext is now unlocked on `click`. A `?debug=1` panel with a Sound test let us check each part on a real phone.

## Report section 9.5: three code excerpts

One excerpt per standard API family: visual (WebGL), audio (Web Audio) and speech (Web Speech). Line numbers match the committed code.

### Excerpt 1 – the orb's states (js/orb.js, lines 147–156)

```javascript
let scale;
if (stateName === 'idle') {
  scale = 0.92 + 0.04 * Math.sin((2 * Math.PI * t) / 5);   // one breath every 5 s
} else if (stateName === 'speaking') {
  // We can't analyse the speech audio, so: gentle sine + a kick on each word
  scale = 0.95 + 0.025 * Math.sin(2 * Math.PI * 1.5 * t) + 0.06 * kick;
} else {
  scale = 0.94;                                            // listening/static: still
}
kick *= Math.exp(-dt * 6);                                 // kick fades in ~0.3 s
```

Each frame, the orb's size is computed from its state: a slow 5-second breath when idle, and when speaking a gentle sine plus a decaying "kick" triggered by each spoken word, which is then sent to the WebGL fragment shader as a uniform.

### Excerpt 2 – the end-of-step chime (js/sound.js, lines 95–109)

```javascript
const envelope = ctx.createGain();
envelope.connect(master);
envelope.gain.setValueAtTime(0.0001, now);
envelope.gain.exponentialRampToValueAtTime(0.18, now + 0.02);
envelope.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
for (const [freq, level] of [[659.25, 1], [1318.5, 0.2]]) {
  const osc = ctx.createOscillator();
  const partial = ctx.createGain();
  partial.gain.value = level;
  osc.frequency.value = freq;
  osc.connect(partial).connect(envelope);
  osc.start(now);
  osc.stop(now + 1.6);
}
```

The Web Audio API builds a soft bell from two sine oscillators shaped by a gain envelope that rises in 20 ms and fades over 1.5 s, so the chime is gentle rather than alarm-like and routes through the master volume.

### Excerpt 3 – speaking with word events (js/speech.js, lines 143–151)

```javascript
const u = new SpeechSynthesisUtterance(s.text);
u.voice = voice;
u.lang = voice.lang;                       // always the voice's own lang (Android goes silent otherwise)
u.rate = 0.9;                              // a little slower than normal: calmer
u.volume = volume;
u.onstart = () => { if (myRun === run) handlers.onSentence?.(s.start, s.start + s.text.length); };
// 'boundary' fires at each word: charIndex is relative to THIS sentence
u.onboundary = (e) => { if (myRun === run && e.name !== 'sentence') handlers.onWord?.(s.start + e.charIndex); };
u.onend = () => { if (myRun === run) { index++; sayNext(myRun); } };
```

Each sentence becomes a Web Speech utterance at a calm 0.9 rate, and its boundary events report each word's position so the app can highlight that word and pulse the orb in time with the voice.

## Accessibility and HCI decisions

Every colour pair in the Gentle Mode palette passes WCAG 2.1 AA (4.5:1 or more for normal text). Ratios were calculated with the WCAG relative-luminance formula.

| Text on background | Where it appears | Contrast |
| --- | --- | --- |
| #23302E on #FFFFFF | Body text on cards | 13.69:1 |
| #23302E on #F7F4EF | Body text on page | 12.48:1 |
| #5A6765 on #FFFFFF | Muted text, footer | 5.89:1 |
| #FFFFFF on #3F6F68 | Primary button, selected language | 5.70:1 |
| #5A6765 on #FBF9F5 | Ask card hint text | 5.61:1 |
| #5B53A6 on #ECEAF7 | Ask a question button | 5.47:1 |
| #5A6765 on #F7F4EF | Status line | 5.37:1 |
| #8A5A12 on #FBF0DC | Not legal advice badge, notes | 5.24:1 |
| #3F6F68 on #E2EDE9 | Header chip | 4.76:1 |

### Decisions to cite

- **Size and touch:** body 16px, step text 20px, every button at least 48px tall (larger than WCAG's 44px target).
- **Keyboard:** `:focus-visible` gives a 3px purple outline on every control.
- **Screen readers:** status line is `role="status"` with `aria-live="polite"`; language buttons use `aria-pressed` and labels that contain the visible text ("BM – Bahasa Melayu"); the mic button uses `aria-pressed`; decorative SVG and canvas are `aria-hidden`; `<html lang>` follows the chosen language.
- **Motion:** `prefers-reduced-motion` replaces the animated orb with a still circle whose look still shows each state.
- **Calm design for grief:** speech rate 0.9, 5-second breathing, tone at gain 0.04, fades of 1–2 seconds, no red for routine states, "You can go when you feel ready" in the step text.
- **Alternatives to voice:** every question can be tapped; speech highlights words for people who read along; text never disappears when a voice is missing.
- **Error visibility:** missing voice, no recognition support, mic blocked, no speech heard and offline each show a specific message in the chosen language.
- **Trust:** "Source: Solace glossary", "Not legal advice" and the not-affiliated footer make clear what the answers are and are not.

## Limitations, testing and deployment

The biggest limitations come from devices, not code: missing voices, recognition needing internet, and iOS audio rules.

### Known limitations

- The orb follows word events, not real loudness: speechSynthesis audio cannot be analysed.
- Some voices (often Google network voices and many Android voices) send no word events, so only the sentence is highlighted and the orb uses the sine wave alone.
- Malay and Tamil voices are missing on many devices; on this Windows PC Chrome has English (Microsoft David, on-device) and Chinese (Google, network only).
- Recognition needs internet; Firefox has none, so the mic is hidden there.
- Resume restarts the current sentence rather than the exact word.
- Chrome Android needs workarounds for speech (150 ms wait after `cancel()`, resume if stuck paused) and for audio (unlock on `click`, not `pointerdown`). Open the app with `?debug=1` on any phone that stays silent.
- Answers come from 6 fixed Q&A pairs; Chinese and Tamil text still needs a native-speaker check.

### What was verified during the build

- Headless Chrome at 390px: layout, orb, Read, Pause/Resume, sentence and word highlighting, no-voice note in Tamil and BM, listening state, tapped questions, answer re-translation.
- 26 keyword tests in 4 languages, all correct.
- Chrome reported zero installability errors and a valid manifest; 12 files cached; an offline reload opened the app with the offline note and mic disabled.
- After the Android fix: the first tap on Read still speaks immediately (the iOS path), Replay while speaking waits 150 ms after the cancel and then speaks, the AudioContext reports `running` after a tap, and Tamil still shows "Voice not available" rather than an English voice.
- Not verified by machine: what the tone, chime and voices actually sound like, real microphone recognition, and the fix on a real Android phone. Test these by ear.

### Phone testing

Use the deployed HTTPS link, fill the table in TESTING.md for each phone, and expect: missing BM/TA voices on Android until installed through Google text-to-speech settings; no sound on iPhone before the first tap; the silent switch muting the tone; recognition failing offline.

### Deploying to GitHub Pages

1. Create a public repo named `solace-gentle-companion` on github.com (no README).
2. `git remote add origin https://github.com/<username>/solace-gentle-companion.git` then `git push -u origin main`.
3. Settings → Pages → Deploy from a branch → `main` / `(root)` → Save.
4. After about a minute: `https://<username>.github.io/solace-gentle-companion/`. Relative paths everywhere mean it works under this sub-folder.
5. After any change, bump `CACHE` in sw.js (now v3, so next v4) so phones fetch the new files.

## Glossary and self-quiz

| Term | Plain meaning | Python analogy |
| --- | --- | --- |
| ES module (`import`/`export`) | A JS file that shares functions with other files | `from orb import create_orb` |
| Promise / `async`–`await` | A value that arrives later; `await` waits without freezing the page | `asyncio` Future / `await` |
| Event listener | A function the browser calls when something happens (click, word spoken) | Tkinter `command=` callback |
| DOM | The page as a tree of objects JS can change | A nested dict you can edit |
| `requestAnimationFrame` | Run this function before the next screen refresh (about 60 times a second) | A game loop scheduled for you |
| Uniform | A value JS sends to the shader each frame | A function argument |
| Fragment shader | GPU program that colours each pixel | A NumPy function applied to every pixel |
| GainNode | A volume knob in the audio graph | Multiplying a signal array |
| Envelope | How loudness changes over time (rise, fade) | A curve multiplied over time |
| `boundary` event | Speech engine says "starting word at character N" | A callback with an index |
| Service worker | Background script between page and network | A caching proxy |
| Cache-first | Use the stored copy; download only if missing | `functools.lru_cache` |
| `aria-live` | Tells screen readers to announce text changes | – |
| `localStorage` | Small key–value store that survives reloads | `shelve` |

### Self-quiz

Try to answer aloud before opening each answer.

- Why does the page not work when opened by double-clicking index.html?

  `file://` pages block ES modules, service workers and speech recognition; they need localhost or HTTPS, so we run `python -m http.server 8000`.
- What two things does the speaking pulse combine, and why?

  A 1.5 Hz sine wave and a decaying kick on each word boundary event, because speechSynthesis audio cannot be measured.
- Name the three fallbacks that show the static orb.

  WebGL unavailable, `prefers-reduced-motion: reduce`, and WebGL context lost (plus `?static` for testing).
- Why does findVoice prefer on-device voices?

  They work offline and usually send word boundary events, so highlighting works; network voices fail offline.
- Why are Chinese keywords matched anywhere but English ones only at word starts?

  Chinese has no spaces between words; English keywords like "ic" would otherwise match inside "certificate".
- What must you change after editing any file, and why?

  The `CACHE` version in sw.js, because cache-first would otherwise keep serving the old files.
- What frequencies make the tone and chime?

  Tone: 196 Hz and 293.66 Hz sines (G3 + D4). Chime: 659.25 Hz (E5) plus 1318.5 Hz at 20% level.
- Why doesn't Pause use speechSynthesis.pause()?

  It is unreliable on Android, so Pause cancels and remembers the sentence, and Resume restarts it.
- Why does the app wait 150 ms before speaking, but only sometimes?

  Chrome Android drops a `speak()` that comes straight after `cancel()`. We only wait after a cancel, so the first `speak()` of a tap stays synchronous, which iOS requires.
- Why is audio unlocked on `click` and not `pointerdown`?

  On Android a finger's `pointerdown` does not count as a user gesture, so an AudioContext made then stays `suspended`. `click` does count.
- What does `?debug=1` show?

  Voice count, the chosen voice and its lang, the AudioContext state, speechSynthesis `speaking`/`paused`/`pending`, the last speech error, and a Sound test button.
