// Procedural WebAudio SFX Engine for Sky Dive: Pool Drop — zero external assets

let ctx = null;
let masterGain = null;
let noiseBuf = null;
let muted = false;

// Continuous wind synth nodes
let windGain = null;
let windFilter = null;
let windToneGain = null;
let windToneOsc = null;
let windReady = false;

function ensureContext() {
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : 0.82;
    masterGain.connect(ctx.destination);
    noiseBuf = createNoiseBuffer(ctx, 2.5);
    setupWindLoop();
  }
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

function createNoiseBuffer(audioCtx, seconds) {
  const len = Math.floor(audioCtx.sampleRate * seconds);
  const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const data = buf.getChannelData(0);
  // Subtle pink-ish noise for richer rushing air & water
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + white * 0.029;
    b1 = 0.985 * b1 + white * 0.032;
    b2 = 0.950 * b2 + white * 0.048;
    data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.25) * 1.4));
  }
  return buf;
}

function setupWindLoop() {
  if (windReady || !ctx || !noiseBuf) return;
  windReady = true;

  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;

  windFilter = ctx.createBiquadFilter();
  windFilter.type = 'bandpass';
  windFilter.frequency.value = 340;
  windFilter.Q.value = 1.1;

  windGain = ctx.createGain();
  windGain.gain.value = 0.0001;

  src.connect(windFilter);
  windFilter.connect(windGain);
  windGain.connect(masterGain);
  src.start();

  // Subtle high-altitude whistling harmonic
  windToneOsc = ctx.createOscillator();
  windToneOsc.type = 'sine';
  windToneOsc.frequency.value = 320;
  windToneGain = ctx.createGain();
  windToneGain.gain.value = 0.0001;
  windToneOsc.connect(windToneGain);
  windToneGain.connect(masterGain);
  windToneOsc.start();
}

export function unlock() {
  ensureContext();
}

export function setMuted(m) {
  muted = !!m;
  if (masterGain && ctx) {
    masterGain.gain.setTargetAtTime(muted ? 0 : 0.82, ctx.currentTime, 0.03);
  }
}

export function isMuted() {
  return muted;
}

export function updateWind(speed, inAir, chuteOpen = false) {
  if (!ctx || !windReady || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  const clamped = Math.max(0, Math.min(34, speed || 0));
  const norm = clamped / 28;

  if (!inAir) {
    // Gentle rooftop breeze
    windGain.gain.setTargetAtTime(0.018 + norm * 0.03, now, 0.14);
    windFilter.frequency.setTargetAtTime(260 + norm * 240, now, 0.14);
    windFilter.Q.setTargetAtTime(1.4, now, 0.14);
    windToneGain.gain.setTargetAtTime(0.0001, now, 0.12);
    return;
  }

  if (chuteOpen) {
    // Soft canopy air-glide swoosh
    windGain.gain.setTargetAtTime(0.055 + norm * 0.11, now, 0.1);
    windFilter.frequency.setTargetAtTime(340 + norm * 520, now, 0.1);
    windFilter.Q.setTargetAtTime(0.85, now, 0.1);
    windToneGain.gain.setTargetAtTime(0.004 + norm * 0.008, now, 0.1);
    windToneOsc.frequency.setTargetAtTime(240 + norm * 160, now, 0.12);
  } else {
    // Thrilling freefall wind rush
    windGain.gain.setTargetAtTime(0.05 + norm * 0.28, now, 0.08);
    windFilter.frequency.setTargetAtTime(420 + norm * 1250, now, 0.08);
    windFilter.Q.setTargetAtTime(0.75 + norm * 0.45, now, 0.08);
    windToneGain.gain.setTargetAtTime(Math.max(0.0001, (norm - 0.35) * 0.022), now, 0.1);
    windToneOsc.frequency.setTargetAtTime(380 + norm * 420, now, 0.1);
  }
}

export function uiClick() {
  const c = ensureContext();
  if (!c) return;
  const now = c.currentTime;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(680, now);
  osc.frequency.exponentialRampToValueAtTime(1120, now + 0.045);
  gain.gain.setValueAtTime(0.11, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
  osc.connect(gain);
  gain.connect(masterGain);
  osc.start(now);
  osc.stop(now + 0.065);
}

export function jump() {
  const c = ensureContext();
  if (!c) return;
  const now = c.currentTime;

  // Athletic spring tone
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(160, now);
  osc.frequency.exponentialRampToValueAtTime(420, now + 0.15);
  g.gain.setValueAtTime(0.22, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
  osc.connect(g);
  g.connect(masterGain);
  osc.start(now);
  osc.stop(now + 0.2);

  // Air whoosh burst
  const n = c.createBufferSource();
  n.buffer = noiseBuf;
  const filt = c.createBiquadFilter();
  filt.type = 'bandpass';
  filt.frequency.setValueAtTime(550, now);
  filt.frequency.exponentialRampToValueAtTime(1400, now + 0.18);
  const ng = c.createGain();
  ng.gain.setValueAtTime(0.16, now);
  ng.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
  n.connect(filt);
  filt.connect(ng);
  ng.connect(masterGain);
  n.start(now);
  n.stop(now + 0.22);
}

export function chuteOpen() {
  const c = ensureContext();
  if (!c) return;
  const now = c.currentTime;

  // 1. Crisp deployment snap / cord rip
  const snap = c.createBufferSource();
  snap.buffer = noiseBuf;
  const snapFilt = c.createBiquadFilter();
  snapFilt.type = 'highpass';
  snapFilt.frequency.setValueAtTime(900, now);
  const snapG = c.createGain();
  snapG.gain.setValueAtTime(0.32, now);
  snapG.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
  snap.connect(snapFilt);
  snapFilt.connect(snapG);
  snapG.connect(masterGain);
  snap.start(now);
  snap.stop(now + 0.14);

  // 2. Deep canopy inflation POP!
  const pop = c.createOscillator();
  const popG = c.createGain();
  pop.type = 'triangle';
  pop.frequency.setValueAtTime(155, now + 0.04);
  pop.frequency.exponentialRampToValueAtTime(48, now + 0.28);
  popG.gain.setValueAtTime(0.001, now);
  popG.gain.linearRampToValueAtTime(0.45, now + 0.06);
  popG.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
  pop.connect(popG);
  popG.connect(masterGain);
  pop.start(now);
  pop.stop(now + 0.36);

  // 3. Billowing fabric canopy whoosh
  const billow = c.createBufferSource();
  billow.buffer = noiseBuf;
  const bFilt = c.createBiquadFilter();
  bFilt.type = 'bandpass';
  bFilt.frequency.setValueAtTime(280, now + 0.03);
  bFilt.frequency.exponentialRampToValueAtTime(920, now + 0.22);
  bFilt.frequency.exponentialRampToValueAtTime(340, now + 0.55);
  bFilt.Q.value = 1.2;
  const bG = c.createGain();
  bG.gain.setValueAtTime(0.001, now);
  bG.gain.linearRampToValueAtTime(0.36, now + 0.12);
  bG.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
  billow.connect(bFilt);
  bFilt.connect(bG);
  bG.connect(masterGain);
  billow.start(now);
  billow.stop(now + 0.6);
}

export function splash() {
  const c = ensureContext();
  if (!c) return;
  const now = c.currentTime;

  // 1. Sub plunge thump
  const sub = c.createOscillator();
  const subG = c.createGain();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(170, now);
  sub.frequency.exponentialRampToValueAtTime(42, now + 0.25);
  subG.gain.setValueAtTime(0.42, now);
  subG.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
  sub.connect(subG);
  subG.connect(masterGain);
  sub.start(now);
  sub.stop(now + 0.34);

  // 2. Main water eruption burst
  const burst = c.createBufferSource();
  burst.buffer = noiseBuf;
  const bf = c.createBiquadFilter();
  bf.type = 'bandpass';
  bf.frequency.setValueAtTime(780, now);
  bf.frequency.exponentialRampToValueAtTime(2400, now + 0.14);
  bf.frequency.exponentialRampToValueAtTime(520, now + 0.78);
  bf.Q.value = 0.7;
  const bg = c.createGain();
  bg.gain.setValueAtTime(0.48, now);
  bg.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
  burst.connect(bf);
  bf.connect(bg);
  bg.connect(masterGain);
  burst.start(now);
  burst.stop(now + 0.9);

  // 3. Bubbly droplet shimmer
  const freqs = [520, 740, 980, 1280, 860];
  freqs.forEach((f, idx) => {
    const t0 = now + 0.06 + idx * 0.055;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f, t0);
    o.frequency.exponentialRampToValueAtTime(f * 1.45, t0 + 0.09);
    g.gain.setValueAtTime(0.08, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.11);
    o.connect(g);
    g.connect(masterGain);
    o.start(t0);
    o.stop(t0 + 0.12);
  });
}

export function cheer() {
  const c = ensureContext();
  if (!c) return;
  const now = c.currentTime;

  // Bright victory fanfare arpeggio (C5 - E5 - G5 - B5 - C6)
  const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
  notes.forEach((freq, i) => {
    const t0 = now + i * 0.075;
    const osc = c.createOscillator();
    const osc2 = c.createOscillator();
    const g = c.createGain();
    osc.type = 'triangle';
    osc2.type = 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    osc2.frequency.setValueAtTime(freq * 1.004, t0);
    g.gain.setValueAtTime(0.001, t0);
    g.gain.linearRampToValueAtTime(0.16, t0 + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.55);
    osc.connect(g);
    osc2.connect(g);
    g.connect(masterGain);
    osc.start(t0);
    osc2.start(t0);
    osc.stop(t0 + 0.58);
    osc2.stop(t0 + 0.58);
  });

  // Synthesized sunlit crowd applause swell
  const crowd = c.createBufferSource();
  crowd.buffer = noiseBuf;
  const cf = c.createBiquadFilter();
  cf.type = 'bandpass';
  cf.frequency.setValueAtTime(1350, now + 0.08);
  cf.Q.value = 1.6;
  const cg = c.createGain();
  cg.gain.setValueAtTime(0.001, now + 0.08);
  cg.gain.linearRampToValueAtTime(0.16, now + 0.25);
  cg.gain.exponentialRampToValueAtTime(0.001, now + 1.35);
  crowd.connect(cf);
  cf.connect(cg);
  cg.connect(masterGain);
  crowd.start(now + 0.08);
  crowd.stop(now + 1.4);
}

export function bullseye() {
  const c = ensureContext();
  if (!c) return;
  const now = c.currentTime + 0.22;
  const chime = [1046.5, 1318.5, 1568.0, 2093.0];
  chime.forEach((freq, i) => {
    const t0 = now + i * 0.06;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.14, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45);
    o.connect(g);
    g.connect(masterGain);
    o.start(t0);
    o.stop(t0 + 0.48);
  });
}

export function splat() {
  const c = ensureContext();
  if (!c) return;
  const now = c.currentTime;

  // Heavy cartoon thud
  const thud = c.createOscillator();
  const thudG = c.createGain();
  thud.type = 'sawtooth';
  thud.frequency.setValueAtTime(140, now);
  thud.frequency.exponentialRampToValueAtTime(34, now + 0.22);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(360, now);
  thudG.gain.setValueAtTime(0.42, now);
  thudG.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
  thud.connect(lp);
  lp.connect(thudG);
  thudG.connect(masterGain);
  thud.start(now);
  thud.stop(now + 0.3);

  // Dusty impact crunch
  const crunch = c.createBufferSource();
  crunch.buffer = noiseBuf;
  const cf = c.createBiquadFilter();
  cf.type = 'lowpass';
  cf.frequency.setValueAtTime(950, now);
  cf.frequency.exponentialRampToValueAtTime(180, now + 0.26);
  const cg = c.createGain();
  cg.gain.setValueAtTime(0.35, now);
  cg.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
  crunch.connect(cf);
  cf.connect(cg);
  cg.connect(masterGain);
  crunch.start(now);
  crunch.stop(now + 0.32);

  // Comedic sad trombone-ish wah drop
  const wah = c.createOscillator();
  const wahG = c.createGain();
  wah.type = 'triangle';
  wah.frequency.setValueAtTime(310, now + 0.14);
  wah.frequency.exponentialRampToValueAtTime(135, now + 0.56);
  wahG.gain.setValueAtTime(0.001, now + 0.12);
  wahG.gain.linearRampToValueAtTime(0.14, now + 0.17);
  wahG.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
  wah.connect(wahG);
  wahG.connect(masterGain);
  wah.start(now + 0.12);
  wah.stop(now + 0.62);
}
