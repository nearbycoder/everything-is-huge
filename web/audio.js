// Every sound in the game is made here, out of oscillators and noise. There are no audio files.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));

export function createAudio() {
  let ctx, master, fx, tune, air, hiss, room, ready = false;
  const vol = { master: 0.8, sfx: 0.9, music: 0.5, air: 0.7 };

  /** `film` is an OfflineAudioContext, for writing a soundtrack faster than anybody could hear it. */
  function start(film) {
    if (ready) { ctx.state === 'suspended' && ctx.resume(); return; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC && !film) return;
    ctx = film ?? new AC(); ready = true;
    const squash = ctx.createDynamicsCompressor(); squash.threshold.value = -16; squash.ratio.value = 5;
    master = ctx.createGain(); fx = ctx.createGain(); tune = ctx.createGain(); air = ctx.createGain();
    for (const g of [fx, tune, air]) g.connect(master); master.connect(squash).connect(ctx.destination);
    hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // A short, soft room so that dry synths sit in the world.
    const ir = ctx.createBuffer(2, ctx.sampleRate * 1.6, ctx.sampleRate); for (let c = 0; c < 2; c++) { const q = ir.getChannelData(c); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * (1 - i / q.length) ** 3.2; }
    room = ctx.createConvolver(); room.buffer = ir; const wet = ctx.createGain(); wet.gain.value = 0.22; room.connect(wet).connect(master);
    mix(); wind();
  }
  function mix(v = {}) { Object.assign(vol, v); if (!ready) return; const t = ctx.currentTime; master.gain.setTargetAtTime(vol.master, t, 0.05); fx.gain.setTargetAtTime(vol.sfx, t, 0.05); tune.gain.setTargetAtTime(vol.music * 0.55, t, 0.05); air.gain.setTargetAtTime(vol.air * 0.6, t, 0.05); }

  // -- two building blocks
  function env(g, t, peak, a, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  /** A pitch that slides from f0 to f1. */
  function tone(out, f0, f1, dur, peak, { type = 'sine', at = 0, a = 0.004, fm = 0, fr = 2, lp } = {}) {
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type;
    o.frequency.setValueAtTime(Math.max(20, f0), t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); env(g, t, peak, a, dur);
    if (fm) { const m = ctx.createOscillator(), mg = ctx.createGain(); m.frequency.value = f0 * fr; mg.gain.setValueAtTime(fm * f0, t); mg.gain.exponentialRampToValueAtTime(0.01, t + dur); m.connect(mg).connect(o.frequency); m.start(t); m.stop(t + dur + 0.1); }
    let n = o; if (lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; n = n.connect(f); }
    n.connect(g).connect(out); o.start(t); o.stop(t + a + dur + 0.05);
  }
  /** Filtered noise whose colour slides from f0 to f1. */
  function rush(out, f0, f1, dur, peak, { type = 'bandpass', q = 1, at = 0, a = 0.003 } = {}) {
    const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = hiss; s.loop = true;
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur); env(g, t, peak, a, dur);
    s.connect(f).connect(g).connect(out); s.start(t, rnd(1.5)); s.stop(t + a + dur + 0.05);
  }
  const chime = (o, notes, gap, len, peak, opt) => notes.forEach((n, i) => tone(o, n, n, len, peak, { at: i * gap, fm: 1.2, fr: 3, ...opt }));
  const voice = (o, base, n, wob = 0.25) => { let t = 0; for (let i = 0; i < n; i++) { const f = base * rnd(1 - wob, 1 + wob), d = rnd(0.05, 0.13); tone(o, f, f * rnd(0.8, 1.2), d, 0.16, { at: t, type: 'triangle', fm: 0.7, fr: 1, lp: 2200, a: 0.015 }); t += d + rnd(0.02, 0.06); } };
  const step = (o, f, k = 1) => { rush(o, f * rnd(0.9, 1.15), f * 0.5, 0.07, 0.16 * k, { q: 0.8 }); tone(o, 110, 60, 0.06, 0.10 * k); };

  // -- the sound of everything
  const S = {
    step_grass: (o) => { step(o, 1700); rush(o, 4200, 2600, 0.09, 0.05, { q: 2 }); }, step_soil: (o) => step(o, 700), step_sand: (o) => rush(o, 2600, 1400, 0.10, 0.10, { q: 0.6 }), step_hard: (o) => step(o, 2400, 0.8), step_wet: (o) => rush(o, 900, 2200, 0.13, 0.16, { q: 2 }), step_stone: (o) => step(o, 2400, 0.8), step_wood: (o) => { step(o, 900, 0.7); tone(o, 210, 150, 0.06, 0.10); }, step_soft: (o) => step(o, 420, 0.8), step_metal: (o) => { step(o, 2600, 0.5); tone(o, 620, 580, 0.12, 0.05, { fm: 1.3, fr: 2.7 }); }, step_water: (o) => rush(o, 900, 2200, 0.13, 0.16, { q: 2 }),
    jump: (o) => { rush(o, 900, 1700, 0.10, 0.10); tone(o, 230, 380, 0.09, 0.07, { type: 'triangle' }); }, hop: (o) => tone(o, 170, 330, 0.10, 0.10, { type: 'triangle' }), land: (o) => { tone(o, 130, 48, 0.14, 0.34); rush(o, 700, 240, 0.12, 0.18); }, roll: (o) => rush(o, 500, 1500, 0.26, 0.20, { q: 0.7, a: 0.05 }), slide: (o) => rush(o, 1500, 700, 0.45, 0.16, { q: 0.6, a: 0.05 }), flap: (o) => { rush(o, 420, 900, 0.16, 0.22, { a: 0.03 }); }, glide: (o) => rush(o, 380, 1300, 0.5, 0.18, { a: 0.12 }), splash: (o) => { rush(o, 700, 2600, 0.35, 0.36, { q: 0.7 }); for (let i = 0; i < 5; i++) tone(o, rnd(500, 900), rnd(1100, 1900), 0.06, 0.05, { at: rnd(0.3) }); },
    swing: (o) => rush(o, 700, 2300, 0.14, 0.16, { q: 1.4, a: 0.03 }), miss: (o) => tone(o, 190, 140, 0.09, 0.08, { type: 'triangle' }), hit: (o) => { rush(o, 1800, 380, 0.10, 0.36); tone(o, 210, 70, 0.13, 0.42, { type: 'triangle' }); }, clink: (o) => { tone(o, 2300, 2200, 0.18, 0.13, { fm: 1.6, fr: 1.41 }); rush(o, 5000, 3600, 0.04, 0.12); }, block: (o) => { tone(o, 330, 180, 0.13, 0.34, { fm: 1.4, fr: 1.7 }); rush(o, 1500, 500, 0.09, 0.2); }, parry: (o) => { tone(o, 1500, 1480, 0.5, 0.2, { fm: 1.8, fr: 2.76 }); tone(o, 2960, 2900, 0.35, 0.09, { fm: 1, fr: 1.4 }); rush(o, 6500, 3000, 0.06, 0.24); }, stun: (o) => { chime(o, [880, 660, 880, 660], 0.07, 0.1, 0.1); }, hurt: (o) => { tone(o, 330, 150, 0.2, 0.3, { type: 'sawtooth', lp: 1100 }); rush(o, 900, 300, 0.12, 0.26); },
    chop: (o) => { rush(o, 1300, 420, 0.09, 0.40, { q: 1.2 }); tone(o, 260, 120, 0.10, 0.30, { type: 'triangle' }); }, chop_grass: (o) => { rush(o, 3600, 1500, 0.13, 0.30, { q: 1.3 }); rush(o, 5200, 3000, 0.08, 0.14, { at: 0.05 }); }, mine: (o) => { tone(o, 900, 780, 0.12, 0.22, { fm: 2.2, fr: 1.6 }); rush(o, 3300, 900, 0.09, 0.32); }, dig: (o) => rush(o, 900, 320, 0.20, 0.38, { q: 0.7 }), break: (o) => { for (let i = 0; i < 5; i++) rush(o, rnd(700, 2400), 300, 0.10, 0.22, { at: i * 0.03 }); tone(o, 150, 60, 0.18, 0.3); }, pick: (o) => { tone(o, 480, 760, 0.07, 0.14, { type: 'triangle' }); rush(o, 2800, 4200, 0.05, 0.07); }, plant: (o) => { rush(o, 700, 400, 0.12, 0.2); tone(o, 330, 495, 0.14, 0.1, { at: 0.08 }); }, wear: (o) => { rush(o, 1400, 900, 0.14, 0.2, { a: 0.03 }); tone(o, 300, 260, 0.05, 0.14, { at: 0.1 }); },
    build: (o) => { for (let i = 0; i < 2; i++) { tone(o, 300, 170, 0.08, 0.34, { type: 'triangle', at: i * 0.11 }); rush(o, 1900, 700, 0.05, 0.24, { at: i * 0.11 }); } }, craft: (o) => { S.build(o); chime(o, [660, 990], 0.08, 0.25, 0.09, { at: 0.2 }); }, open: (o) => { rush(o, 500, 1300, 0.12, 0.15, { a: 0.03 }); tone(o, 260, 390, 0.10, 0.10, { type: 'triangle' }); }, door: (o) => { tone(o, 180, 240, 0.2, 0.09, { type: 'sawtooth', lp: 700 }); rush(o, 500, 300, 0.2, 0.12); }, tick: (o) => tone(o, 900, 700, 0.03, 0.10, { type: 'triangle' }), crank: (o) => { for (let i = 0; i < 4; i++) tone(o, 420, 300, 0.04, 0.14, { type: 'square', lp: 1300, at: i * 0.06 }); }, coin: (o) => chime(o, [1320, 1760], 0.06, 0.35, 0.10, { fr: 2.4 }), bell: (o) => tone(o, 880, 875, 1.4, 0.2, { fm: 1.6, fr: 2.4 }), boing: (o) => tone(o, 150, 620, 0.28, 0.26, { type: 'triangle', fm: 0.6, fr: 0.5 }), zip: (o) => rush(o, 1400, 3400, 0.5, 0.16, { q: 6, a: 0.08 }), hook: (o) => { rush(o, 1200, 3600, 0.12, 0.2); tone(o, 1500, 1450, 0.12, 0.10, { at: 0.1, fm: 1.5, fr: 1.4 }); }, grab: (o) => { rush(o, 800, 500, 0.08, 0.2); tone(o, 190, 150, 0.07, 0.16); }, pop: (o) => tone(o, 340, 900, 0.07, 0.24), mount: (o) => { rush(o, 600, 900, 0.14, 0.18); tone(o, 220, 330, 0.12, 0.12, { type: 'triangle' }); },
    shoot: (o) => { rush(o, 2400, 700, 0.10, 0.30); tone(o, 500, 180, 0.12, 0.20, { type: 'triangle' }); }, zap: (o) => { tone(o, 1800, 240, 0.18, 0.16, { type: 'sawtooth', fm: 2, fr: 7, lp: 5200 }); rush(o, 6200, 2000, 0.12, 0.18); }, boom: (o) => { tone(o, 110, 30, 0.6, 0.8); rush(o, 1100, 90, 0.7, 0.7, { type: 'lowpass' }); }, thud: (o) => { tone(o, 90, 34, 0.32, 0.7); rush(o, 380, 100, 0.25, 0.4, { type: 'lowpass' }); }, crash: (o) => { tone(o, 100, 36, 0.4, 0.6); for (let i = 0; i < 7; i++) rush(o, rnd(900, 4200), 500, 0.16, 0.26, { at: rnd(0.22) }); }, fire: (o) => rush(o, 900, 500, 0.5, 0.2, { a: 0.1 }),
    bite: (o) => { rush(o, 2300, 700, 0.06, 0.34, { q: 2 }); rush(o, 1700, 500, 0.06, 0.30, { q: 2, at: 0.06 }); }, spit: (o) => { rush(o, 1500, 500, 0.14, 0.26); tone(o, 480, 170, 0.12, 0.16); }, squish: (o) => { rush(o, 620, 210, 0.22, 0.4, { q: 2 }); tone(o, 250, 80, 0.18, 0.2); }, chitter: (o) => { for (let i = 0; i < 6; i++) tone(o, rnd(1300, 2100), rnd(1000, 1500), 0.025, 0.07, { type: 'square', lp: 3200, at: i * 0.035 }); }, growl: (o) => tone(o, 105, 72, 0.55, 0.36, { type: 'sawtooth', fm: 0.7, fr: 0.27, lp: 750, a: 0.06 }), roar: (o) => { tone(o, 160, 62, 1.1, 0.5, { type: 'sawtooth', fm: 1.1, fr: 0.31, lp: 950, a: 0.09 }); rush(o, 700, 200, 1, 0.34, { a: 0.1 }); }, hiss: (o) => rush(o, 5200, 3600, 0.5, 0.18, { a: 0.05 }), revv: (o) => tone(o, 70, 240, 0.8, 0.34, { type: 'sawtooth', fm: 0.5, fr: 0.5, lp: 900, a: 0.1 }), meow: (o) => { tone(o, 330, 540, 0.25, 0.4, { type: 'sawtooth', lp: 1300, a: 0.05 }); tone(o, 540, 270, 0.55, 0.4, { type: 'sawtooth', lp: 1100, at: 0.24, a: 0.02 }); }, purr: (o) => { for (let i = 0; i < 18; i++) tone(o, 52, 46, 0.035, 0.34, { type: 'triangle', at: i * 0.045 }); },
    munch: (o) => { for (let i = 0; i < 3; i++) rush(o, 1500, 700, 0.06, 0.26, { q: 2, at: i * 0.12 }); }, gulp: (o) => { for (let i = 0; i < 2; i++) tone(o, 220, 520, 0.09, 0.24, { at: i * 0.15 }); }, whistle: (o) => { tone(o, 1300, 1900, 0.16, 0.16); tone(o, 1900, 1500, 0.3, 0.16, { at: 0.18 }); }, warp: (o) => { tone(o, 220, 1760, 0.6, 0.16, { fm: 1, fr: 1.5 }); rush(o, 700, 5200, 0.6, 0.16, { a: 0.2 }); },
    tame: (o) => chime(o, [523, 659, 784, 1047], 0.09, 0.4, 0.13), quest: (o) => chime(o, [392, 523, 659, 784], 0.11, 0.5, 0.12), level: (o) => chime(o, [523, 659, 784, 1047, 1319], 0.08, 0.6, 0.13), found: (o) => chime(o, [587, 880], 0.14, 0.7, 0.13), chest: (o) => { S.open(o); chime(o, [659, 880, 1109], 0.08, 0.5, 0.11, { at: 0.12 }); }, fanfare: (o) => { [[392, 0], [523, 0.16], [659, 0.32], [784, 0.48], [659, 0.64], [1047, 0.8]].forEach(([f, t]) => { tone(o, f, f, 0.5, 0.14, { type: 'sawtooth', lp: 2400, at: t, a: 0.02 }); tone(o, f / 2, f / 2, 0.5, 0.12, { type: 'triangle', at: t }); }); },
    dottie: (o) => chime(o, [988, 784, 1175], 0.13, 0.4, 0.11, { fm: 0.4, fr: 2 }), dead: (o) => chime(o, [392, 330, 262, 196], 0.2, 0.7, 0.13), ui: (o) => tone(o, 620, 740, 0.04, 0.07, { type: 'triangle' }), back: (o) => tone(o, 520, 400, 0.05, 0.07, { type: 'triangle' }), thunder: (o) => { rush(o, 240, 50, 2.6, 0.9, { type: 'lowpass', a: 0.05 }); tone(o, 62, 26, 2, 0.5); },
    echo: (o) => { [262, 392, 523, 659, 988].forEach((n, i) => tone(o, n * 0.995, n, 1.9, 0.07, { at: i * 0.16, a: 0.8, fm: 0.15, fr: 2 })); rush(o, 500, 3200, 1.6, 0.05, { a: 0.9, q: 2 }); }, drum: (o) => { tone(o, 74, 46, 0.26, 0.5, { a: 0.01 }); rush(o, 420, 160, 0.2, 0.22, { q: 0.7 }); },
    vacuum: (o) => rush(o, 700, 900, 0.7, 0.3, { q: 0.5, a: 0.1 }), mower: (o) => { tone(o, 88, 92, 0.6, 0.3, { type: 'sawtooth', lp: 620, a: 0.08 }); rush(o, 900, 800, 0.6, 0.12, { a: 0.1 }); }, sprinkler: (o) => { for (let i = 0; i < 4; i++) rush(o, 3600, 2200, 0.07, 0.18, { at: i * 0.12 }); },
    call_ant: (o) => S.chitter(o), call_beetle: (o) => tone(o, 140, 120, 0.25, 0.14, { type: 'sawtooth', fm: 0.8, fr: 0.2, lp: 800, a: 0.04 }), call_grasshopper: (o) => { for (let i = 0; i < 5; i++) tone(o, 3100, 3000, 0.03, 0.07, { type: 'square', at: i * 0.055, lp: 5200 }); }, call_frog: (o) => { tone(o, 150, 190, 0.2, 0.34, { type: 'sawtooth', fm: 0.9, fr: 0.22, lp: 900 }); }, call_mouse: (o) => { tone(o, 1900, 2500, 0.08, 0.12); tone(o, 2300, 1800, 0.08, 0.12, { at: 0.11 }); }, call_wasp: (o) => tone(o, 190, 210, 0.6, 0.12, { type: 'sawtooth', lp: 1500, a: 0.1 }), call_bee: (o) => tone(o, 210, 190, 0.6, 0.10, { type: 'sawtooth', lp: 900, a: 0.1 }), call_dragonfly: (o) => tone(o, 260, 240, 0.4, 0.07, { type: 'sawtooth', lp: 1700, a: 0.1 }), call_spider: (o) => S.hiss(o), call_snail: (o) => S.squish(o),
  };
  for (let i = 0; i < 9; i++) S[`voice${i}`] = (o) => voice(o, [250, 150, 330, 170, 300, 230, 140, 270, 190][i], 5 + (i % 3));
  const last = new Map();
  function play(name, v = 100, pan = 0) {
    if (!ready || v < 2) return;
    const make = S[name] ?? (name.startsWith('step_') ? S.step_soil : null); if (!make) return;
    const t = ctx.currentTime; if (t - (last.get(name) ?? -1) < 0.035) return; last.set(name, t);
    const g = ctx.createGain(), p = ctx.createStereoPanner(); g.gain.value = clamp(v / 100, 0, 1.4); p.pan.value = clamp(pan / 100, -0.85, 0.85); g.connect(p); p.connect(fx); p.connect(room); make(g);
    setTimeout(() => p.disconnect(), 4000);
  }

  // -- weather and rooms: one long bed of noise, coloured by where you are
  let bed, bedF, rainG, humG;
  function wind() {
    const s = ctx.createBufferSource(); s.buffer = hiss; s.loop = true; s.playbackRate.value = 0.6; bedF = ctx.createBiquadFilter(); bedF.type = 'lowpass'; bedF.frequency.value = 400; bed = ctx.createGain(); bed.gain.value = 0; s.connect(bedF).connect(bed).connect(air); s.start();
    const r = ctx.createBufferSource(), rf = ctx.createBiquadFilter(); r.buffer = hiss; r.loop = true; rf.type = 'highpass'; rf.frequency.value = 1900; rainG = ctx.createGain(); rainG.gain.value = 0; r.connect(rf).connect(rainG).connect(air); r.start();
    const h = ctx.createOscillator(), h2 = ctx.createOscillator(); h.frequency.value = 60; h2.frequency.value = 120.6; humG = ctx.createGain(); humG.gain.value = 0; h.connect(humG); h2.connect(humG); humG.connect(air); h.start(); h2.start();
  }
  let bird = 0, clock = 0, bar = 0, seed = 7;
  const next = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  /** Called once a frame with where the player is and what is going on. */
  function mood({ zone, night, rain, windy, boss, dt, speed, menu }) {
    if (!ready || (ctx.state !== 'running' && !ctx.length)) return;
    const t = ctx.currentTime, inside = zone >= 9 && zone <= 16, deep = zone === 14 || zone === 18 || zone === 13;
    bed.gain.setTargetAtTime((inside ? 0.05 : 0.10 + 0.10 * windy) + Math.min(0.2, speed * 0.004), t, 0.4); bedF.frequency.setTargetAtTime((deep ? 160 : inside ? 260 : 420) + speed * 16, t, 0.3);
    rainG.gain.setTargetAtTime(rain * (inside ? 0.05 : 0.22), t, 0.6); humG.gain.setTargetAtTime(inside ? (zone === 12 || deep ? 0.05 : 0.02) : 0, t, 0.8);
    bird -= dt;
    if (bird <= 0) {
      bird = rnd(1.2, 6); const g = ctx.createGain(), p = ctx.createStereoPanner(); p.pan.value = rnd(-0.8, 0.8); g.gain.value = 0.35; g.connect(p).connect(air); p.connect(room);
      if (!inside && rain < 0.2) { if (night) { const f = rnd(3600, 4400), n = 3 + (rnd(4) | 0); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) tone(g, f, f, 0.025, 0.12, { at: i * 0.32 + k * 0.04 }); } else { const f = rnd(1900, 3400), n = 2 + (rnd(5) | 0); for (let i = 0; i < n; i++) tone(g, f * rnd(0.85, 1.2), f * rnd(0.8, 1.3), 0.07, 0.16, { at: i * rnd(0.1, 0.16) }); } }
      else if (inside && rnd() < 0.35) tone(g, rnd(70, 130), rnd(50, 80), 0.5, 0.2, { type: 'triangle', a: 0.1 });
      setTimeout(() => p.disconnect(), 5000);
    }
    music(t, { zone, night, boss, inside, deep, menu });
  }

  // -- the score: a thumb piano, a small bellows and a plucked bass, improvising over a few chords
  const HOME = [[0, 4, 7, 11], [9, 12, 16, 19], [5, 9, 12, 16], [7, 11, 14, 17]], DUSK = [[0, 3, 7, 10], [8, 12, 15, 19], [3, 7, 10, 14], [10, 14, 17, 20]], UNDER = [[0, 3, 7, 8], [0, 1, 7, 8], [5, 8, 12, 13], [0, 3, 6, 8]], WALTZ = [[0, 4, 7, 9], [2, 5, 9, 12], [7, 11, 14, 17], [0, 4, 7, 12]], WAR = [[0, 3, 7, 12], [0, 3, 8, 12], [1, 5, 8, 13], [0, 3, 7, 10]];
  const hz = (n) => 440 * 2 ** ((n - 69) / 12);
  const thumb = (n, at, v) => { const o = tune; tone(o, hz(n), hz(n), 0.9, v, { at, fm: 0.9, fr: 5.4 }); tone(room, hz(n), hz(n), 0.9, v * 0.5, { at }); };
  function music(now, m) {
    if (vol.music <= 0.01 || clock > now + 0.35) return;
    const [set, root, beat, busy] = m.boss ? [WAR, 45, 0.155, 0.95] : m.deep ? [UNDER, 41, 0.42, 0.28] : m.inside ? [WALTZ, 53, 0.27, 0.46] : m.night ? [DUSK, 50, 0.38, 0.34] : [HOME, 53, 0.26, 0.52];
    if (clock < now) clock = now + 0.05;
    const chord = set[(bar >> 1) % 4], beats = m.inside && !m.deep && !m.boss ? 6 : 8;
    // Every so often it stops for a while. Silence is part of it.
    const rest = !m.boss && !m.menu && (bar % 24) > 15;
    if (!rest) {
      for (const n of chord.slice(0, 3)) tone(tune, hz(root + n), hz(root + n), beat * beats * 1.05, m.boss ? 0.035 : 0.05, { at: clock - now, type: 'triangle', a: beat * 1.5, lp: 900 });
      tone(tune, hz(root - 12 + chord[0]), hz(root - 12 + chord[0]), beat * 3, 0.17, { at: clock - now, type: 'triangle', lp: 520 }); if (next() < 0.6) tone(tune, hz(root - 12 + chord[2]), hz(root - 12 + chord[2]), beat * 2, 0.12, { at: clock - now + beat * (beats / 2), type: 'triangle', lp: 520 });
      let at = 1 + ((next() * 3) | 0);
      for (let i = 0; i < beats; i++) { if (next() > busy * (i % 2 ? 0.7 : 1.15)) continue; at = clamp(at + ((next() * 3) | 0) - 1, 0, 7); thumb(root + 12 + chord[at % 4] + (at > 3 ? 12 : 0), clock - now + i * beat + next() * 0.012, 0.10 + next() * 0.05); }
      if (m.boss) for (let i = 0; i < beats; i++) { if (i % 2 === 0) tone(tune, 92, 42, 0.12, 0.34, { at: clock - now + i * beat }); if (i % 4 === 2) rush(tune, 1900, 900, 0.09, 0.16, { at: clock - now + i * beat }); }
    }
    clock += beat * beats; bar++;
  }
  return { start, play, mood, mix, vol, names: Object.keys(S), get on() { return ready; } };
}
