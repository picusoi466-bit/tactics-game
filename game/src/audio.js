// Generated WebAudio effects — no audio files. The context is created lazily
// on the first user gesture, so headless screenshot runs stay silent and
// error-free. Every call is guarded: sound must never break the game.

let ctx = null;
let muted = false;

export function setMuted(value) {
  muted = value;
}

function ensureCtx() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  } catch {
    return null;
  }
  return ctx;
}

function tone(freq, dur, { type = 'sine', gain = 0.12, slide = 0, delay = 0 } = {}) {
  if (muted) return;
  const ac = ensureCtx();
  if (!ac) return;
  try {
    const t0 = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const amp = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp).connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  } catch {
    // Audio is decoration; ignore failures.
  }
}

function noise(dur, { gain = 0.1, delay = 0, freq = 900 } = {}) {
  if (muted) return;
  const ac = ensureCtx();
  if (!ac) return;
  try {
    const t0 = ac.currentTime + delay;
    const len = Math.max(1, Math.floor(ac.sampleRate * dur));
    const buffer = ac.createBuffer(1, len, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource();
    src.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const amp = ac.createGain();
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(amp).connect(ac.destination);
    src.start(t0);
  } catch {
    // ignore
  }
}

export const sfx = {
  select() { tone(660, 0.07, { type: 'triangle', gain: 0.06 }); },
  cursor() { tone(440, 0.04, { type: 'triangle', gain: 0.03 }); },
  step() { noise(0.06, { gain: 0.05, freq: 500 }); },
  confirm() { tone(523, 0.09, { type: 'triangle', gain: 0.08 }); tone(784, 0.12, { type: 'triangle', gain: 0.08, delay: 0.07 }); },
  cancel() { tone(392, 0.09, { type: 'triangle', gain: 0.06, slide: -120 }); },
  hit() { noise(0.14, { gain: 0.16, freq: 1400 }); tone(160, 0.14, { type: 'square', gain: 0.06, slide: -70 }); },
  crit() { noise(0.2, { gain: 0.2, freq: 2000 }); tone(880, 0.22, { type: 'sawtooth', gain: 0.07, slide: -420 }); },
  miss() { noise(0.12, { gain: 0.06, freq: 2600 }); },
  heal() { [523, 659, 784].forEach((f, i) => tone(f, 0.16, { type: 'sine', gain: 0.07, delay: i * 0.09 })); },
  fire() { noise(0.4, { gain: 0.18, freq: 700 }); tone(110, 0.4, { type: 'sawtooth', gain: 0.05, slide: 60 }); },
  death() { tone(220, 0.4, { type: 'triangle', gain: 0.1, slide: -140 }); },
  phase() { tone(392, 0.14, { type: 'triangle', gain: 0.08 }); tone(587, 0.2, { type: 'triangle', gain: 0.08, delay: 0.12 }); },
  victory() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.28, { type: 'triangle', gain: 0.1, delay: i * 0.14 })); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.32, { type: 'triangle', gain: 0.09, delay: i * 0.16 })); },
};

// Called from the first pointer/key gesture so the browser allows audio.
export function unlockAudio() {
  if (!muted) ensureCtx();
}
