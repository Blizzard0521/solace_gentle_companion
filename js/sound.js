// sound.js – soft background tone, end-of-step chime and master volume.
// STANDARD API: Web Audio API.
// Audio is a graph of nodes connected like pipes:
//
//   2 sine oscillators → toneGain  ─┐
//   chime oscillators  → chimeGain ─┼→ master GainNode (volume slider) → speakers
//
// Browsers block sound until the user interacts with the page ("autoplay policy"),
// so the AudioContext is created on the first tap, never on page load.

let ctx = null;      // the AudioContext (created on first tap)
let master = null;   // GainNode controlled by the volume slider
let tone = null;     // { oscs, gain } while the background tone is playing
let volume = 0.6;

// Call from a tap/keypress. Safe to call many times.
export function unlockAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();   // iOS suspends audio when the app is in the background
    return;
  }
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;                           // no Web Audio: the app still works, just silently
  ctx = new AudioCtx();
  master = ctx.createGain();
  master.gain.value = volume;
  master.connect(ctx.destination);
}

export function setVolume(v) {
  volume = v;
  // setTargetAtTime glides to the new value (time constant 0.05 s), so there is no click
  if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.05);
}

// Soft background tone while speaking: two quiet sine waves a fifth apart (G3 + D4)
export function startTone() {
  if (!ctx || tone) return;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(master);
  const oscs = [196.0, 293.66].map((freq) => {
    const osc = ctx.createOscillator();   // type defaults to 'sine'
    osc.frequency.value = freq;
    osc.connect(gain);
    osc.start();
    return osc;
  });
  gain.gain.setTargetAtTime(0.04, ctx.currentTime, 0.6);   // fade in over about 2 s; very quiet
  tone = { oscs, gain };
}

export function stopTone() {
  if (!tone) return;
  const { oscs, gain } = tone;
  tone = null;
  const now = ctx.currentTime;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setTargetAtTime(0, now, 0.4);    // fade out over about 1.5 s
  oscs.forEach((osc) => osc.stop(now + 2));  // then switch the oscillators off
}

// End-of-step chime: a short soft "ding" (E5 plus a quiet octave), never alarm-like
export function chime() {
  if (!ctx) return;
  const now = ctx.currentTime;
  const envelope = ctx.createGain();
  envelope.connect(master);
  // Envelope: almost silent → soft peak after 20 ms → slow fade over 1.5 s (no sharp edges = no click)
  envelope.gain.setValueAtTime(0.0001, now);
  envelope.gain.exponentialRampToValueAtTime(0.18, now + 0.02);
  envelope.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
  for (const [freq, level] of [[659.25, 1], [1318.5, 0.2]]) {
    const osc = ctx.createOscillator();
    const partial = ctx.createGain();
    partial.gain.value = level;
    osc.frequency.value = freq;
    osc.connect(partial).connect(envelope);  // connect() returns the next node, so calls chain
    osc.start(now);
    osc.stop(now + 1.6);
  }
}
