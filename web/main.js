// Puts the pieces together: loads the engine and the models, runs the clock, and carries messages between Blood and the page.
import { BTN, TABLES, loadEngine } from './engine.js';
import { createRenderer } from './gpu/renderer.js';
import { fetchPacked, parseGLB } from './gpu/glb.js';
import { createAudio } from './audio.js';
import { DEFAULT_KEYS, createInput } from './input.js';
import { ZONES, ZONE_IDS, createIcons, readTables } from './data.js';
import { Saves } from './saves.js';
import { MODES, createUI, h } from './ui.js';
import { createNet } from './net.js';
import { createShare } from './share.js';

const VERSION = '0.3.0', $ = (id) => document.getElementById(id), canvas = $('view'), query = new URLSearchParams(location.search);
const PRESETS = { Gentle: { hunger: 0.4, thirst: 0.4, cold: 0.3, hurt: 0.5, foe: 0.8, wear: 0.5, events: 0.7, peace: false, keep: true }, Standard: { hunger: 1, thirst: 1, cold: 1, hurt: 1, foe: 1, wear: 1, events: 1, peace: false, keep: true }, Harsh: { hunger: 1.5, thirst: 1.5, cold: 1.5, hurt: 1.5, foe: 1.3, wear: 1.3, events: 1.4, peace: false, keep: false }, 'Just looking': { hunger: 0, thirst: 0, cold: 0, hurt: 0, foe: 1, wear: 0, events: 0.6, peace: true, keep: true } };
const weak = navigator.maxTouchPoints > 1 || (navigator.hardwareConcurrency ?? 8) < 6;
const FRESH = { quality: weak ? 'medium' : 'high', scale: 1, blur: 0.5, grass: 1, auto: true, fps: false, master: 0.8, sfx: 0.9, music: 0.5, air: 0.7, speak: false, look: 1, invert: false, rumble: true, numbers: true, keys: { ...DEFAULT_KEYS }, rules: { ...PRESETS.Standard } };
const stored = (() => { try { return JSON.parse(localStorage.getItem('huge-settings')) ?? {}; } catch { return {}; } })();
const settings = { ...FRESH, ...stored, keys: { ...DEFAULT_KEYS, ...stored.keys }, rules: { ...FRESH.rules, ...stored.rules } };

const G = { settings, PRESETS, Saves, version: VERSION, running: false, H: new Float32Array(64), seen: new Set(), mode: 0, save: null };
const say = (t, k) => { $('loadsay').textContent = t; document.querySelector('.reel i').style.width = `${Math.round(k * 100)}%`; };
const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`Could not load ${u} (${r.status})`); return r; };
let R, E, U, audio, input, net;

async function boot() {
  if (!navigator.gpu) throw Object.assign(new Error('no webgpu'), { code: 'no-webgpu' });
  say('Measuring the lawn', 0.04);
  const [man, wasm, ...text] = await Promise.all([get('assets/manifest.json').then((r) => r.json()), get('huge.wasm').then((r) => r.arrayBuffer()), ...[...TABLES, 'folk'].map((t) => get(`content/${t}.txt`).then((r) => r.text()))]);
  const tables = Object.fromEntries([...TABLES, 'folk'].map((t, i) => [t, text[i]]));
  fitCanvas(); R = await createRenderer(canvas, { quality: settings.quality }); R.setMaterials(man.materials);
  R.dev.addEventListener('uncapturederror', (e) => console.error(`GPU: ${e.error.message.slice(0, 600)}`)); R.dev.lost.then((i) => { if (i.reason !== 'destroyed') U?.fatal('The graphics stopped', h('p', 'The browser took the graphics card away. Your last save is safe. Reload to carry on.'), h('p', h('a', { href: location.href }, 'Reload'))); });
  E = await loadEngine(wasm, man, tables); say('Growing the grass', 0.12);

  // The yard and everything carried come first. The house and the building pieces arrive while you play.
  const ready = Object.fromEntries(E.packs.map((p) => { let yes; const q = new Promise((r) => (yes = r)); q.yes = yes; return [p, q]; })); let got = 0;
  const pack = async (p) => { for (const m of parseGLB(await fetchPacked(`assets/${p}.glb.gz`))) R.addMesh(m); ready[p].yes(); };
  const step = (n) => (x) => { got += n; say(['Growing the grass', 'Waking the ants', 'Filling the paddling pool', 'Hiding the pencils', 'Warming up DOTTIE'][Math.min(4, got * 5 | 0)], 0.12 + got * 0.8); return x; };
  const mats = man.materials.map((m, i) => get(`assets/tex-${m.name}.webp`).then((r) => r.blob()).then(createImageBitmap).then((b) => R.addMaterial(i, b)).then(step(0.4 / man.materials.length)));
  await new Promise((r) => setTimeout(r)); E.build(); step(0.1)(); const land = E.land(); R.setLand(land); G.land = land; step(0.1)();
  const first = ['yard', 'core'].map((p) => pack(p).then(step(0.2))); await Promise.all([...mats, ...first]);
  const later = (async () => { for (const p of E.packs) if (p !== 'yard' && p !== 'core') await pack(p); })();

  G.E = E; G.R = R; G.D = readTables(tables); G.icons = createIcons(R, man, G.D, (p) => ready[p]); audio = G.audio = createAudio();
  input = G.input = createInput(canvas, settings, action); input.playing = () => G.running && !U.open; net = G.net = createNet(NET); U = G.ui = createUI(G);
  if ('ontouchstart' in globalThis) input.touchUI($('touch'));
  for (const k of ['pointerdown', 'keydown', 'touchend']) addEventListener(k, () => audio.start(), { passive: true });
  addEventListener('resize', fitCanvas); addEventListener('visibilitychange', () => { if (document.hidden && G.running) { G.save(); if (!U.open && !net.role) U.show('pause'); } backstage(); }); addEventListener('pagehide', () => G.running && G.save());
  const bad = E.text(8); if (bad) console.warn(`Problems in the tables:\n${bad}`);
  applySettings(); say('Mind the step', 1); requestAnimationFrame(frame);
  await U.title(); if (query.has('mode')) G.newGame({ mode: +query.get('mode'), hero: +(query.get('hero') ?? 0), preset: 'Standard', name: 'Quick start' }); setTimeout(() => $('load').classList.add('gone'), 250); await later; document.documentElement.dataset.ready = 'all';
}
function fitCanvas() { const s = Math.min(devicePixelRatio || 1, settings.quality === 'ultra' ? 2 : 1.25); canvas.width = Math.max(64, Math.round(innerWidth * s)); canvas.height = Math.max(64, Math.round(innerHeight * s)); }

// ------------------------------------------------------------------ settings
function applySettings() {
  const s = settings; R.setQuality(s.quality, { scale: Math.min(1, s.scale) * ({ low: 0.6, medium: 0.8 }[s.quality] ?? 1), grass: ({ low: 0.4, medium: 0.7, high: 1, ultra: 1.3 }[s.quality]) * s.grass }); fitCanvas(); audio.mix({ master: s.master, sfx: s.sfx, music: s.music, air: s.air });
  sendRules(); try { localStorage.setItem('huge-settings', JSON.stringify(s)); } catch { /* private windows may refuse */ }
}
function sendRules() { const r = settings.rules; if (!E || !G.running || G.mode === 2 || G.mode === 6) return; ['hunger', 'thirst', 'hurt', 'foe', 'cold', 'events', 'wear'].forEach((k, i) => { if (G.mode === 3 && ['hurt', 'foe'].includes(k)) return; E.cmd(15, i + 1, Math.round(r[k] * 100)); }); E.cmd(15, 8, r.peace ? 1 : 0); if (G.mode !== 3) E.cmd(15, 9, r.keep ? 1 : 0); }
G.applySettings = applySettings; G.resetKeys = () => { settings.keys = { ...DEFAULT_KEYS }; applySettings(); };

// ------------------------------------------------------------------ starting, saving, stopping
let game = null, played = 0, dirty = false;
/** Each game gets a clean engine. Building the world takes under half a second. */
async function restart() { if (dirty) { location.hash = ''; const man = await (await get('assets/manifest.json')).json(), wasm = await (await get('huge.wasm')).arrayBuffer(), text = Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await (await get(`content/${t}.txt`)).text()]))); E = G.E = await loadEngine(wasm, man, text); E.build(); const land = E.land(); R.setCut(land.cut); } dirty = true; const now = new Date(); E.cmd(35, now.getMonth() + 1); }
function begin(meta) { game = meta; played = meta.played ?? 0; G.mode = meta.mode; G.free = meta.mode === 2; G.running = true; G.seen = new Set(JSON.parse(localStorage.getItem('huge-seen') ?? '[]')); U.close(true); U.untitle(); R.cut(); sendRules(); U.quests(); input.lock(); canvas.focus({ preventScroll: true }); }
G.newGame = async ({ mode, hero, preset, name }) => {
  await restart(); if (preset) Object.assign(settings.rules, PRESETS[preset]); E.cmd(16, mode, hero, (Math.random() * 1e6) | 0);
  begin({ id: crypto.randomUUID(), name: name?.trim() || `${MODES[mode][0]} ${new Date().toLocaleDateString()}`, mode, hero, played: 0 });
  if (mode === 0 || mode === 3) { U.big('House-sitter wanted', 'Quiet house. Weekly pay.', 'Do NOT use the dryer.', 'var(--red)', 4.5); setTimeout(() => U.say('Hello? Is somebody there? I heard the dryer, and then I did not hear anybody.'), 6500); }
};
G.loadSave = async (s) => { await restart(); E.cmd(16, s.mode, s.hero, 0); if (!E.load(s.text)) { U.toast('That save could not be read.'); return; } const r = s.text.split('\n').find((l) => l.startsWith('rules|')); if (r && s.mode !== 2 && s.mode !== 6) { const v = r.split('|').map(Number); Object.assign(settings.rules, { hunger: v[2], thirst: v[3], hurt: v[4], foe: v[5], cold: v[6], events: v[7], wear: v[8], peace: !!v[9], keep: !!v[12] }); } begin(s); const t = E.turf(); if (t) R.setCut(t); };
G.save = async () => { if (!G.running || !game || G.H[0] <= 0) return; game = { ...game, when: Date.now(), day: G.H[9] | 0, played: Math.round(played), zone: ZONE_IDS[G.H[14]] ?? 'lawn', text: E.text(3) }; localStorage.setItem('huge-seen', JSON.stringify([...G.seen])); await Saves.put(game).catch((e) => U.toast(`Could not save: ${e.message}`)); };
G.toTitle = async () => { await G.save(); net.leave(); G.running = false; U.close(true); await U.title(); };
G.gameOver = async () => { if (game) await Saves.remove(game.id); G.running = false; U.close(true); await U.title(); };
G.blueprint = async (what) => { if (what === 'save') { const t = E.text(6); if (!t) { U.toast('Nothing built close by'); return; } await Saves.keep('blueprint', t); U.toast(`Copied ${t.trim().split('\n').length} pieces`); audio.play('found'); } else { const t = await Saves.misc('blueprint'); if (!t) { U.toast('No blueprint yet. Copy something first.'); return; } U.close(); const n = E.load(t, 2); U.toast(`${n} pieces put up`); } };
G.paused = () => {};

// ------------------------------------------------------------------ what the engine has to say
const PAIR = { chop: 60, mine: 80 };
function news(text) {
  let jobs = false;
  for (const line of text.split('\n')) {
    if (!line) continue; const f = line.split('|'), D = G.D;
    switch (f[0]) {
      case 'sfx': audio.play(f[1], +f[2] * 1.25, +f[3]); break;
      case 'got': U.got(D.items.by[f[1]], +f[2]); if (f[1].startsWith('note')) { const t = D.items.by[f[1]]; U.big('A note', t.name, t.text, 'var(--blue)', 6); } break;
      case 'num': U.num(+f[1], +f[2] / 10, +f[3] / 10, +f[4] / 10); input.shake(0.3, 60); break;
      case 'toast': U.toast(f[1]); break; case 'hint': U.toast(f[1]); break; case 'dottie': U.say(f[1]); break;
      case 'quest': jobs = true; { const q = D.quests.by[f[1]]; if (q.who === 99 && q.id !== 's_fiber') U.big('Next', q.name, q.text, 'var(--red)', 3.6); } break;
      case 'done': jobs = true; { const q = D.quests.by[f[1]]; if (q.who < 99) { U.big(`For ${D.folk[q.who].name}`, q.name, q.end, 'var(--blue)', 5); } else U.toast(q.end); audio.play('quest'); if (q.id === 's_end') setTimeout(() => U.show('ending', 'choose'), 1600); G.save(); } break;
      case 'step': jobs = true; break;
      case 'found': { const p = D.places.by[f[1]]; if (p.kind !== 'chest' && p.kind !== 'fit' && p.id !== 'start') U.big(p.kind === 'guard' ? 'Danger' : p.kind === 'talk' ? 'Settlement' : p.kind === 'echo' ? 'A memory' : 'Found', p.name, p.text, p.kind === 'guard' ? 'var(--red)' : 'var(--green)', 3.4); jobs = true; } break;
      case 'cache': { const p = D.places.by[f[1]]; U.big('Hidden cache', p.name, p.text, '#b07a10', 3.4); } break;
      case 'zone': if (f[2] === '1' && f[1] !== 'lawn') U.big('New place', ZONES[f[1]], '', 'var(--green)', 2.6); break;
      case 'kill': case 'tame': G.seen.add(f[1]); break;
      case 'boss': U.bossName = f[2]; G.seen.add(f[1]); U.big('Look out', f[2], D.species.by[f[1]].text, 'var(--red)', 3.4); break;
      case 'beat': U.big('Beaten', D.species.by[f[1]].name, 'It will not be back.', 'var(--green)', 4); jobs = true; G.save(); break;
      case 'level': U.big(null, `Level ${f[1]}`, 'A little tougher, a little quicker.', '', 2.2); break;
      case 'met': U.first = true; break; case 'talk': U.line = null; U.talkN = (Math.random() * 99) | 0; U.show('talk', +f[1]); break;
      case 'joined': U.big('Moved in', D.folk[+f[1]].name, 'There is a new light on in camp.', 'var(--green)', 4); break;
      case 'open': if (f[1] === 'craft') U.show('craft', f[2]); else if (f[1] === 'chest') U.show('chest'); else if (f[1] === 'map') U.show('map', true); else if (f[1] === 'trade') U.show('trade', 99); break;
      case 'slept': U.big(null, `Day ${f[1]}`, 'You slept in a leaf and it was fine.', '', 3); G.save(); break;
      case 'dead': setTimeout(() => U.show('dead', f[1]), 1500); audio.play('dead'); break;
      case 'ending': setTimeout(() => U.show('ending', f[1]), 900); audio.play('fanfare'); break;
      case 'trek': { const p = D.places.by[f[1]]; U.big('Expedition', `Reach ${p.name}`, p.text, 'var(--blue)', 5); } break;
      case 'gameover': U.show('dead', 'gone'); break;
      case 'share': if (net.role) net.send({ k: 'line', t: f.slice(1).join('|') }); break;
      default:
    }
  }
  if (jobs) U.quests();
}

// ------------------------------------------------------------------ what the player has to say
function action(a, v) {
  if (a === 'padA' && (U.open || !G.running)) { document.activeElement?.click?.(); return; } if (a === 'padB' && U.open) { if (U.open !== 'dead') U.close(); return; }
  if (input.device === 'pad' && (U.open || !G.running)) { const d = { map: [0, -1], jobs: [0, 1] }[a] ?? (a === 'hotstep' ? [v, 0] : null); if (d) { U.nudge(...d); return; } }
  if (a === 'escape') { if (photo) { endPhoto(); return; } if (U.open) { if (!['dead'].includes(U.open)) U.close(); } else if (G.running) { if (E.hud()[21]) E.cmd(5, -1); else U.show('pause'); } return; }
  if (a === 'unlock') { if (G.running && !U.open && !photo && input.device === 'keys' && document.hasFocus()) U.show('pause'); return; }
  if (!G.running) return;
  if (['bag', 'craft', 'build', 'map', 'jobs', 'friends', 'guide'].includes(a)) { if (photo || G.H[15] === 10 || U.open === 'dead') return; if (U.open === a || (U.open && a === 'bag')) U.close(); else { if (a === 'craft') U.stationWas = null; if (E.hud()[21]) E.cmd(5, -1); U.show(a); } return; }
  if (U.open) return;
  if (photo) { if (a === 'click' || a === 'enter') snap = true; if (a === 'photo') endPhoto(); return; }
  const H = G.H, plan = H[21];
  if (a === 'hot') E.cmd(1, v); else if (a === 'hotstep') E.cmd(1, (H[16] + v + 8) % 8); else if (a === 'click' && plan) { if (E.cmd(7)) input.shake(0.4); } else if (a === 'click2' && plan) E.cmd(5, -1);
  else if (a === 'rotate' && plan) E.cmd(6, G.D.parts[U.part]?.props.shape ? 90 : 30); else if (a === 'remove') { if (H[39]) E.cmd(5, -1); else E.cmd(8, 1); } else if (a === 'drop') E.cmd(3, H[16], 1); else if (a === 'zoom' && G.free) E.cmd(24);
  else if (a === 'photo') startPhoto(); else if (a === 'chat' && net.role) { input.unlock(); const t = prompt('Say something'); if (t) { net.send({ k: 'say', t }); U.chat(`You: ${t}`); } input.lock(); }
}

// ------------------------------------------------------------------ photo mode
let photo = null, snap = false;
function startPhoto() { const c = E.view.cam; photo = { p: [...c.pos], yaw: G.H[13], pitch: G.H[41], tan: 0.5 }; $('hud').classList.add('off'); U.toast('Move and look about. Click to take the picture, P to finish.'); }
function endPhoto() { photo = null; $('hud').classList.remove('off'); R.cut(); }

// ------------------------------------------------------------------ other players
const mates = new Map(); G.mates = () => [...mates.values()];
const NET = {
  guest(id, d, n) { if (!mates.has(id)) U.toast(`${n || 'A friend'} is here`); mates.set(id, { x: d[0], y: d[1], z: d[2], n: n || 'Friend', t: performance.now() }); E.guest(id + 1, d); },
  line: (t) => E.load(t, 3), say: (t) => { U.chat(t); audio.play('ui'); }, gift(i, c, n) { if (!G.D.items[i]) return; E.cmd(22, i, c, 77); U.toast(`${n} gave you ${c} ${G.D.items[i].name}`); },
  join(id) { U.toast('Connected'); audio.play('found'); if (net.role === 'host') net.to(id, { k: 'world', t: E.text(9), from: 0 }); if (U.open === 'together') U.close(); }, gone(id) { const m = mates.get(id); if (m) U.toast(`${m.n} left`); mates.delete(id); E.cmd(37, id + 1); }, role(n) { E.cmd(38, n); setTimeout(backstage); share = n < 0 ? null : createShare(E, { lines: (t) => net.send({ k: 'do', t }), packet: net.packet, players: net.players }); }, lines: (id, t) => share?.lines(id, t), packet: (id, d) => share?.packet(id, d), clock(hr, rain) { if (Math.abs(((hr - G.H[8] + 36) % 24) - 12) > 0.15) E.cmd(23, 0, Math.round(hr * 100), 77); if (rain > 0.3 && G.H[26] < 0.1) E.cmd(29, 60, 0); },
};
let netT = 0, netSlow = 0, share = null;
function network(dt) { if (!net.role || !G.running) return; const H = G.H; netT -= dt; netSlow -= dt; if (netT <= 0) { netT = 1 / 15; const b = G.bagHot; net.name = settings.name ?? 'Friend'; net.send({ k: 'at', d: [H[10], H[11], H[12], ...velocity, H[34], H[15], game.hero, b ?? 0, H[42] >= 0 ? 1 : 0, (H[40] ? 1 : 0) + (E.input[7] & BTN.crouch ? 2 : 0) + (H[48] ? 4 : 0)].map((v) => Math.round(v * 100) / 100) }); } if (netSlow <= 0) { netSlow = 5; if (net.role === 'host') net.send({ k: 'clock', h: H[8], r: H[26] }); } share?.tick(dt); }
const velocity = [0, 0, 0]; let wasAt = null;

// ------------------------------------------------------------------ carrying on behind another tab
// A hidden page is given no frames. Alone, that is a pause. With company it would freeze the wildlife for everybody, and
// swapping codes means looking at another tab, so a worker keeps time instead and nothing is drawn.
let ticker = null, unseen = 0;
function backstage() {
  const on = document.hidden && G.running && !!net?.role; if (!on) { ticker?.terminate(); ticker = null; return; } if (ticker) return;
  const u = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 33)'], { type: 'text/javascript' })); ticker = new Worker(u); URL.revokeObjectURL(u); unseen = performance.now();
  ticker.onmessage = () => { if (!document.hidden || !G.running || !net.role) { backstage(); return; } const now = performance.now(), dt = Math.min(0.1, (now - unseen) / 1000); unseen = now; const i = E.input; i.fill(0); i[0] = dt; i[1] = canvas.width / canvas.height; i[2] = 1; i[17] = -1; E.frame(); G.H = E.hud(); velocity.fill(0); wasAt = null; news(E.text(0)); network(dt); };
}

// ------------------------------------------------------------------ the clock
let last = 0, times = [], cpu = 0, saveT = 60, orbit = 0, dyn = 1, dynT = 0, dullT = 0;
const seenNear = () => { const t = E.text(2).split('|'); if (G.H[19] === 2) { const s = G.D.species.find((q) => q.name === t[1] || t[1]?.endsWith(`the ${q.name}`)); if (s) G.seen.add(s.id); } };
G.perf = () => `${Math.round(1000 / (times.reduce((a, b) => a + b, 0) / Math.max(1, times.length)))} fps  cpu ${cpu.toFixed(1)} ms  gpu ${R.stats.gpu.toFixed(1)} ms\n${(R.stats.tris / 1000) | 0}k triangles  ${R.stats.draws} draws  ${Math.round(dyn * 100)}%`;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000 || 0.016); last = now; times.push(dt * 1000); if (times.length > 60) times.shift();
  const t0 = performance.now(), i = E.input, q = input.read(dt), aspect = canvas.width / canvas.height, hold = G.running && U.open && !net.role && !['dead', 'talk'].includes(U.open);
  if (hold) { dullT += dt; if (dullT > 0.12) { return; } } else dullT = 0;
  i.fill(0); i[0] = dt; i[1] = aspect; i[2] = R.Q.reach ?? 1; i[17] = -1; i[18] = settings.blur;
  if (!G.running) { orbit += dt * 0.022; const a = Math.sin(orbit) * 0.35 + 2.55; i[10] = 1; i[11] = -183 + Math.sin(orbit * 0.8) * 3; i[12] = 0.4 + Math.sin(orbit * 1.3) * 0.5; i[13] = 127; i[14] = a; i[15] = 0.16; i[16] = 0.5; i[17] = 8.4; }
  else if (photo) { const s = dt * (q.buttons & BTN.sprint ? 26 : 8), y = photo.yaw, sx = q.mx * s, sz = q.my * s; photo.yaw -= q.lx * 0.7; photo.pitch = Math.max(-1.5, Math.min(1.5, photo.pitch - q.ly * 0.7)); photo.p[0] += Math.cos(y) * sx - Math.sin(y) * sz * Math.cos(photo.pitch); photo.p[2] += -Math.sin(y) * sx - Math.cos(y) * sz * Math.cos(photo.pitch); photo.p[1] += sz * Math.sin(photo.pitch) + ((q.buttons & BTN.jump ? 1 : 0) - (q.buttons & BTN.crouch ? 1 : 0)) * s; photo.tan = Math.max(0.1, Math.min(0.9, photo.tan + q.scroll * 0.04)); i[9] = 1; i[10] = 1; i.set([...photo.p, photo.yaw, photo.pitch, photo.tan], 11); }
  else if (!U.open) { i[3] = q.mx; i[4] = q.my; i[5] = q.lx; i[6] = q.ly; i[7] = q.buttons; if (q.scroll) { if (G.H[21] && !G.H[39]) E.cmd(6, (G.D.parts[U.part]?.props.shape ? 90 : 15) * q.scroll); else E.cmd(1, (G.H[16] + q.scroll + 80) % 8); } }
  E.frame(); const cut = E.turf(); if (cut) R.setCut(cut); G.H = E.hud(); cpu += (performance.now() - t0 - cpu) * 0.05;
  if (G.running) {
    played += dt; const H = G.H; if (wasAt) for (let k = 0; k < 3; k++) velocity[k] += ((H[10 + k] - wasAt[k]) / Math.max(0.001, dt) - velocity[k]) * 0.4; wasAt = [H[10], H[11], H[12]];
    news(E.text(0)); if (!photo) U.frame(H, dt); network(dt); if ((saveT -= dt) <= 0) { saveT = 60; seenNear(); G.save(); } if (H[19] === 2 && Math.random() < 0.05) seenNear();
    audio.mood({ zone: H[14], night: H[45], rain: H[26], windy: H[46], boss: H[24] >= 0, dt, speed: H[33] });
  } else { E.text(0); audio.mood({ zone: 0, night: 0, rain: 0, windy: 0.6, boss: false, dt, speed: 0, menu: true }); }
  R.draw({ ...E.view, aspect }, E.lists);
  if (snap) { snap = false; canvas.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `everything-is-huge-${Date.now()}.png`; a.click(); audio.play('ui'); U.toast('Picture taken'); }); }
  // Give up a little sharpness before giving up smoothness, and take it back when there is room.
  if (settings.auto && (dynT -= dt) <= 0) { dynT = 1.2; const g = R.stats.gpu, was = dyn; if (g > 14.5) dyn = Math.max(0.55, dyn - 0.08); else if (g > 0 && g < 9.5) dyn = Math.min(1, dyn + 0.04); if (was !== dyn) R.dynamic = dyn; } else if (!settings.auto && dyn !== 1) R.dynamic = dyn = 1;
}
globalThis.huge = G;
boot().catch((e) => {
  console.error(e); const U0 = { fatal: (t, ...k) => { const l = $('load'); l.replaceChildren(h('h1.logo', { style: 'font-size:3.4rem' }, t), h('div.err', k)); } };
  if (e.code === 'no-webgpu') U0.fatal('This browser is too small', h('p', 'The game draws with WebGPU, and this browser or graphics card does not offer it.'), h('p', 'It works in current Chrome, Edge, Opera and Brave on Windows, Mac, Linux and most Android phones, in Safari 26 and later, and in Firefox 141 and later on Windows. On Linux, Chrome may need Vulkan turned on at chrome://flags.'), h('p', h('a', { href: '../' }, 'Look around the website instead')));
  else U0.fatal('It would not start', h('p', String(e.message ?? e)), h('p', h('a', { href: location.href }, 'Try again')));
});
