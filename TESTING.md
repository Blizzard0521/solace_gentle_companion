# Gentle Companion – Phone Testing

Test the **deployed** URL (GitHub Pages, HTTPS), not localhost. Phones can't reach your PC's localhost, and speech, the mic and offline mode all need HTTPS.

## Results table

Fill in one row per phone. Use ✅ (works), ❌ (doesn't work) or ⚠️ (partly works; explain in notes).

| Phone model | OS | Browser | Installs | Works offline | EN voice | BM voice | ZH voice | TA voice | Mic works | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| e.g. Samsung A54 | Android 14 | Chrome 131 | ✅ | ✅ | ✅ | ⚠️ after installing voice | ✅ | ❌ | ✅ | No word highlight, sentence only |
| | | | | | | | | | | |
| | | | | | | | | | | |
| | | | | | | | | | | |

## What to test on each phone

1. **Open** the URL. Check the layout fits with no sideways scrolling and the orb breathes slowly.
2. **Read this step** (EN). Check that:
   - you hear the voice
   - the soft tone fades in
   - the sentence (and, on some phones, each word) is highlighted
   - the orb pulses
   - a soft chime plays at the end.
3. **Pause → Resume → Replay.** Resume restarts the current sentence, which is expected.
4. **Volume slider.** It should change the tone and chime straight away, and the voice from the next sentence.
5. **Each language (BM, 中文, தமிழ்).** Tap Read. Record whether you hear a voice or see "Voice not available for this language on this device". Either result is a pass, as long as the app doesn't stay silent with no message.
6. **Ask a question.** Allow the mic when asked, then say "How long does it take?". Check the grey live text appears, then the answer is shown and read aloud. Try one question in BM, e.g. "Berapa lama?".
7. **Unknown question.** Say "What's the weather?". You should get "I can only answer questions about this step…".
8. **Tap a question** from the list. It should answer without the mic.
9. **Install:**
   - Android Chrome: ⋮ menu › *Add to Home screen* / *Install app*.
   - iPhone Safari: Share › *Add to Home Screen*.
   - Open it from the icon. It should open full screen with no browser bar.
10. **Offline:** after the first visit, turn on airplane mode and open the app from the icon. Check that:
    - it still opens
    - the "You are offline…" note shows
    - the mic is disabled
    - Read still works if the phone has an on-device voice.
11. **Reduced motion (optional):**
    - Android: Settings › Accessibility › *Remove animations*.
    - iPhone: Settings › Accessibility › Motion › *Reduce Motion*.
    - The orb should become a still circle.

## Known issues to expect

**All phones**
- Speech recognition needs internet. Chrome sends the audio to Google's servers, and Safari uses Apple's.
- The orb pulse is driven by word events, not the actual sound (see README). If a voice sends no word events, the orb just pulses gently.

**Android (Chrome)**
- **Malay and Tamil voices are often not installed.** Install them in Settings › *Text-to-speech output* › Google › *Install voice data* › Malay / Tamil, then reload the app.
- Word highlighting may not move word by word, because many Android voices only report sentences. The sentence highlight still works.

**iPhone (Safari)**
- **Sound needs a tap first.** iOS blocks audio until the user taps, so nothing plays before the first button press. This is expected and the app is designed around it.
- The **silent switch** can mute the tone and chime. The voice may still play.
- The Tamil voice is often missing. Malay may need downloading in Settings › Accessibility › Spoken Content › Voices.
- Speech recognition needs Siri/Dictation enabled. It may not work inside the installed home-screen app; if so, record it in Notes and test in Safari instead.
- If the app was installed before an update, close it fully and reopen it twice to get the new version.

**Desktop**
- Firefox has no speech recognition, so the mic is hidden and a note is shown (expected). Tapped questions still work.
- Chrome on Windows usually only has English (and sometimes Chinese) voices. BM and Tamil will show "Voice not available" unless you add those voices.
