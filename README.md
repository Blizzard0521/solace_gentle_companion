# Solace – Gentle Companion

> **Student concept prototype – not affiliated with Amanah Raya Berhad.**

Gentle Companion is one coded component of **Solace**, our HCI concept app that guides bereaved Malaysian families through settling a deceased person's estate. It reads one estate step aloud in a calm way. While it reads, a calm animated orb moves and the words are highlighted. It also answers spoken or tapped questions about that step.

The step is about **Amanah Raya Berhad (ARB)** and *summary administration*. This route covers estates worth RM600,000 or less that have only movable property (bank accounts, EPF, ASNB units, takaful, cars). ARB issues a *surat kuasa mentadbir* (letter of administration authority), which heirs show to each institution to make a claim.

**Marking criterion:** *Design and develop a user interface that uses visual and audio techniques for a local organisation using a standard Application Programming Interface (e.g. OpenGL).*

## Standard APIs used

| Standard API | What it does here | Where in the code |
| --- | --- | --- |
| **WebGL 1.0** (the browser version of OpenGL ES 2.0) | Draws the animated orb with a GLSL fragment shader: a soft radial gradient that breathes when idle, pulses when speaking and shows a ring when listening | `js/orb.js` – `FRAGMENT_SHADER`, `createOrb()`, `frame()` |
| **Web Audio API** | Soft background tone (two sine `OscillatorNode`s), end-of-step chime (a sine "ding" with a gain envelope), and a master `GainNode` for the volume slider | `js/sound.js` – `unlockAudio()`, `startTone()`, `stopTone()`, `chime()`, `setVolume()` |
| **Web Speech API – speechSynthesis** | Reads the step and the answers aloud, one sentence at a time, at rate 0.9. Word `boundary` events drive the word highlight and the orb pulse | `js/speech.js` – `loadVoices()`, `findVoice()`, `createSpeaker()` |
| **Web Speech API – SpeechRecognition** | Hears a spoken question in the chosen language, with interim and final text | `js/speech.js` – `createListener()` |
| **Web App Manifest** | Lets the app be installed to the home screen with its own name, icon and colours | `manifest.webmanifest`, linked in `index.html` |
| **Service Worker + Cache Storage** | Caches the app shell (cache-first) so the app opens offline | `sw.js`, registered at the bottom of `js/main.js` |

Supporting standards: `Intl.Segmenter` splits sentences and words, including Chinese, which has no spaces. `fetch` loads `data/content.json`. `localStorage` remembers the chosen language.

## Files

```
index.html             page structure, ARIA labels, disclaimer
style.css              Gentle Mode design tokens, 48px buttons, focus outlines, fallback orb
js/main.js             entry point: loads content, language switch, wires everything together
js/orb.js              WebGL orb + static CSS fallback
js/sound.js            Web Audio tone, chime, volume
js/speech.js           speech synthesis (read aloud) + speech recognition (listen)
js/qa.js               keyword matching of questions to answers (no AI)
data/content.json      all text in EN / BM / 中文 / தமிழ், and 6 Q&A pairs
manifest.webmanifest   PWA manifest
sw.js                  service worker (offline)
icons/                 192 and 512 px icons + make_icons.py (Pillow) that generated them
TESTING.md             phone test plan and results table
```

JavaScript size: about 1,000 lines including comments, about 750 lines of code (the Android fixes and debug panel added about 85).

## Run it locally

Speech, the microphone and service workers only work on `localhost` or HTTPS, not on `file://` pages.

```
python -m http.server 8000
```

Then open <http://localhost:8000> in Chrome.

Testing tips:
- Add `?static` to the URL to force the static (non-WebGL) orb.
- During development, tick **DevTools › Application › Service workers › Update on reload** so you always get fresh files. Otherwise, change `CACHE` in `sw.js` (currently `v3`, so next `v4`) whenever you change a file.
- Add `?debug=1` to the URL to show a debug panel (voices, chosen voice, AudioContext state, speechSynthesis state, last speech error) with a **Sound test** button.

## Design notes (HCI)

- **Calm by default.** The orb breathes about every 5 seconds, speech runs at rate 0.9, and the tone fades in and out over 1–2 seconds. Red is never used for routine states.
- **Accessible (WCAG 2.1 AA).**
  - Every text colour pair is at least 4.5:1 (lowest: 4.76:1).
  - Body text is 16px and step text is 20px.
  - Buttons are at least 48px tall, with visible `:focus-visible` outlines and `aria-pressed` on toggles.
  - The status line uses `role="status"` / `aria-live="polite"`.
  - `lang` attributes are set per language.
  - Users with `prefers-reduced-motion` get a static orb.
- **Never fails silently.**
  - If a language has no voice, the app shows "Voice not available…" and the orb goes still.
  - If recognition isn't supported, the mic is hidden and a note explains why.
  - When offline, the mic is disabled and a note explains why.
- **Speaking is optional.** Every question can also be tapped.
- **Multilingual.** EN, BM, 中文 and தமிழ். Keyword matching also accepts mixed-language questions ("how long ke?").
- All Chinese and Tamil strings are marked `"needs_native_check": true` for review by a native speaker.

## Android audio fixes

Chrome on Android needed extra care. Each fix is commented in the code.

- **speak() after cancel():** Chrome Android can silently drop an utterance that is spoken straight after `speechSynthesis.cancel()`. After a cancel we wait 150 ms before speaking. If nothing was cancelled, the first `speak()` of a tap still runs immediately, because iOS needs that (`speech.js`: `prepareToSpeak()`, `afterCancelDelay()`).
- **Stuck "paused":** if `speechSynthesis.paused` is true when speaking starts, we call `resume()` first.
- **Voice selection:** the order is exact language code, then a voice whose language starts with the same prefix (`en`), then (for English only) the device's default voice. `u.lang` is always the chosen voice's own lang. Selection re-runs on `voiceschanged` and on every tap, because Android loads voices late.
- **AudioContext:** it is unlocked from `click`/`keydown` (a finger's `pointerdown` is not a user gesture on Android). It plays a silent 1-sample sound for iOS, and the tone and chime wait until the state is `running`. The state is logged to the console as `[audio] …`.

## Known limitations

- The orb can't react to the real speech volume, because `speechSynthesis` audio doesn't pass through Web Audio. It pulses on word `boundary` events plus a gentle sine wave instead.
- Malay and Tamil voices are missing on many devices.
- Chrome's speech recognition sends audio to Google's servers, so it needs internet.
- Answers are keyword-matched from a fixed glossary. This is not legal advice.
