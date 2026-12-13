// Bannerfall: The Ashen Ford — all sound is synthesised with WebAudio.
// No samples, no files: little oscillator/noise recipes for each event and
// a slow modal music loop that changes colour with the phase.

let ctx = null;
let master = null;
let muted = false;
let musicTimer = null;
let musicStep = 0;
let musicMode = 'calm'; // 'calm' | 'battle' | 'off'

function ensure() {
  if (ctx) return true;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  return true;
}

export function unlockAudio() {
  if (!ensure()) return;
  if (ctx.state === 'suspended') ctx.resume();
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
}
export function isMuted() { return muted; }

function tone(freq, dur, { type = 'sine', gain = 0.2, slideTo = null, delay = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise(dur, { gain = 0.2, freq = 1200, q = 0.8, delay = 0, type = 'bandpass' } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(g).connect(master);
  src.start(t0);
}

// One entry per game event; main.js calls sfx('sword') and friends.
const RECIPES = {
  cursor() { tone(660, 0.05, { type: 'triangle', gain: 0.05 }); },
  select() { tone(523, 0.09, { type: 'triangle', gain: 0.12 }); tone(784, 0.12, { type: 'triangle', gain: 0.1, delay: 0.05 }); },
  cancel() { tone(392, 0.1, { type: 'triangle', gain: 0.1, slideTo: 262 }); },
  step() { noise(0.07, { gain: 0.06, freq: 500, type: 'lowpass' }); },
  sword() { noise(0.16, { gain: 0.22, freq: 2600, q: 2 }); tone(180, 0.14, { type: 'square', gain: 0.06, slideTo: 90 }); },
  bow() { noise(0.2, { gain: 0.14, freq: 1800, q: 1.4 }); tone(880, 0.18, { type: 'sine', gain: 0.05, slideTo: 440 }); },
  magic() { tone(320, 0.35, { type: 'sawtooth', gain: 0.07, slideTo: 960 }); noise(0.3, { gain: 0.1, freq: 900, delay: 0.05 }); },
  fire() { noise(0.55, { gain: 0.28, freq: 420, type: 'lowpass' }); tone(110, 0.5, { type: 'triangle', gain: 0.16, slideTo: 55 }); },
  heal() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, { type: 'sine', gain: 0.1, delay: i * 0.07 })); },
  hit() { noise(0.12, { gain: 0.24, freq: 700, type: 'lowpass' }); tone(140, 0.16, { type: 'square', gain: 0.1, slideTo: 70 }); },
  crit() { noise(0.25, { gain: 0.3, freq: 3200, q: 1.5 }); tone(1180, 0.3, { type: 'triangle', gain: 0.16, slideTo: 590 }); tone(90, 0.35, { gain: 0.2, slideTo: 45, delay: 0.03 }); },
  miss() { noise(0.18, { gain: 0.1, freq: 2400, q: 3 }); },
  poison() { tone(440, 0.3, { type: 'sine', gain: 0.1, slideTo: 220 }); tone(466, 0.3, { type: 'sine', gain: 0.07, slideTo: 233, delay: 0.04 }); },
  death() { tone(220, 0.6, { type: 'triangle', gain: 0.16, slideTo: 55 }); noise(0.4, { gain: 0.12, freq: 300, type: 'lowpass', delay: 0.05 }); },
  levelup() { [392, 523, 659, 784].forEach((f, i) => tone(f, 0.28, { type: 'triangle', gain: 0.13, delay: i * 0.09 })); },
  phase() { tone(196, 0.35, { type: 'triangle', gain: 0.16 }); tone(294, 0.4, { type: 'triangle', gain: 0.13, delay: 0.12 }); },
  enemyPhase() { tone(147, 0.4, { type: 'sawtooth', gain: 0.07 }); tone(139, 0.45, { type: 'sawtooth', gain: 0.07, delay: 0.14 }); },
  victory() { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, 0.4, { type: 'triangle', gain: 0.15, delay: i * 0.16 })); },
  defeat() { [392, 370, 349, 311].forEach((f, i) => tone(f, 0.55, { type: 'triangle', gain: 0.14, delay: i * 0.24 })); },
  guard() { tone(330, 0.2, { type: 'square', gain: 0.06 }); tone(495, 0.25, { type: 'square', gain: 0.05, delay: 0.06 }); },
};

export function sfx(name) {
  if (!ensure() || muted) return;
  if (ctx.state === 'suspended') ctx.resume();
  const recipe = RECIPES[name];
  if (recipe) recipe();
}

// --- music -----------------------------------------------------------------
// A slow D-dorian pluck pattern over a soft drone. 'battle' adds a low drum
// pulse and a minor second colour; 'calm' is title / player phase.
const SCALE = [293.66, 329.63, 349.23, 392.0, 440.0, 493.88, 523.25, 587.33];
const MELODY = [0, -1, 2, 4, -1, 3, 2, -1, 0, -1, 2, 5, 4, 2, 1, -1,
                0, -1, 2, 4, -1, 3, 4, -1, 7, -1, 5, 4, 2, 1, 0, -1];

function musicTick() {
  if (!ctx || muted || musicMode === 'off' || ctx.state !== 'running') return;
  const step = musicStep % MELODY.length;
  const note = MELODY[step];
  if (note >= 0) {
    tone(SCALE[note], 0.9, { type: 'triangle', gain: musicMode === 'battle' ? 0.055 : 0.045 });
    tone(SCALE[note] * 2, 0.5, { type: 'sine', gain: 0.012 });
  }
  if (step % 8 === 0) tone(73.42, 3.4, { type: 'sine', gain: 0.05 });       // D2 drone
  if (step % 16 === 8) tone(110, 3.4, { type: 'sine', gain: 0.035 });      // A2 answer
  if (musicMode === 'battle' && step % 4 === 2) {
    noise(0.12, { gain: 0.07, freq: 160, type: 'lowpass' });               // war drum
    tone(65.4, 0.22, { type: 'sine', gain: 0.1, slideTo: 49 });
  }
  musicStep++;
}

export function setMusic(mode) {
  musicMode = mode;
  if (mode !== 'off' && ensure() && !musicTimer) {
    musicTimer = setInterval(musicTick, 340);
  }
  if (mode === 'off' && musicTimer) {
    clearInterval(musicTimer);
    musicTimer = null;
  }
}
