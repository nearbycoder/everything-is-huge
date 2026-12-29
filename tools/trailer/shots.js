// The trailer's shot list. Each shot is a small play: set the scene, then roll. A robot player does the acting and the
// camera is a function of time. `roll(seconds, controls, camera)` draws thirty frames a second and hands each one over.
import { BTN, hands } from '../../tests/hands.mjs'; import { TABLES } from '../../web/engine.js'; import { readTables } from '../../web/data.js';
const N = 0, S = Math.PI, mix = (a, b, t) => a + (b - a) * t, ease = (t) => t * t * (3 - 2 * t), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export async function rig({ E, R, canvas, take, wanted = () => true }) {
  const D = readTables(Object.fromEntries(await Promise.all([...TABLES, 'folk'].map(async (t) => [t, await (await fetch(`content/${t}.txt`)).text()]))));
  const W = hands(E, D), out = { sounds: [], mood: [], t: 0 }; let cam = null, eye = null;
  W.before = (i) => { i[1] = canvas.width / canvas.height; i[18] = 0.6; if (cam) { i[10] = 1; i.set(cam, 11); } };
  const aim = (e, at, tan) => { const d = at.map((v, k) => v - e[k]), l = Math.hypot(...d); return [...e, Math.atan2(-d[0], -d[2]), Math.asin(d[1] / l), tan]; };
  /** `see(t, k)` returns [eye, target, lens]; k runs 0 to 1. No camera means the game's own. */
  const roll = async (secs, o = {}, see) => {
    const n = Math.round(secs * 30); R.cut();
    for (let f = 0; f < n; f++) {
      if (see) { const [e, at, tan = 0.5] = see(f / 30, f / Math.max(1, n - 1)); cam = aim(e, at, tan); } else cam = null;
      const from = W.log.length, c = typeof o === 'function' ? o(f) : o; W.play(2, c);
      for (const l of W.log.slice(from)) if (l.startsWith('sfx|')) { const s = l.split('|'); out.sounds.push([+out.t.toFixed(3), s[1], +s[2] * 1.25, +s[3]]); }
      if (f % 5 === 0) { const H = W.H; out.mood.push([+out.t.toFixed(3), H[14], H[45], H[26], H[46], H[24] >= 0 ? 1 : 0, H[33]]); }
      out.t += 1 / 30; const cut = E.turf(); if (cut) R.setCut(cut); if (![0, 1, 2, 3].some((k) => wanted(f + k, n))) continue; R.draw({ ...E.view, aspect: canvas.width / canvas.height }, E.lists); await R.dev.queue.onSubmittedWorkDone(); await take(f, n);
    }
    cam = null;
  };
  const hour = (h) => E.cmd(23, 0, Math.round(h * 100), 77), start = (mode = 1, hero = 0) => { E.cmd(16, mode, hero, 5); if (mode !== 5) for (let r = 1; r < 6; r++) E.cmd(15, r, r === 3 ? 30 : 0); E.cmd(15, 6, 0); W.play(20); };
  const from = (a, b) => a.map((v, i) => v + b[i]);
  /** Steers at a point while the free camera watches. */
  const steer = (x, z) => { const q = W.pos, d = wrap(W.H[13] - Math.atan2(-(x - q[0]), -(z - q[2]))); return Math.max(-0.12, Math.min(0.12, d)); };
  const nearest = (kind) => { const q = W.pos; return W.bugs().filter((b) => b.kind === kind).sort((a, b) => Math.hypot(a.x - q[0], a.z - q[2]) - Math.hypot(b.x - q[0], b.z - q[2]))[0]; };

  const shots = {
    // Out of the grass at a run, the lens ahead at boot height.
    async run() { start(); hour(8.4); W.go(-44, 5, 252, 60); W.face(-S / 2); W.play(20, { my: 1 }); let h = null; await roll(4.2, () => ({ my: 1, buttons: BTN.sprint }), (t, k) => { const p = W.pos; h = h ? h.map((v, i) => v + (p[i] - v) * 0.3) : p; return [from(h, [mix(5.6, 4.4, k), mix(1.5, 2.0, k), mix(2.4, -2.2, k)]), from(h, [0, 1.3, 0]), 0.45]; }); },
    // Up out of the lawn until the house fills the sky.
    async house() { start(); hour(9.2); W.go(-20, 6, 210, 40); await roll(4.6, {}, (t, k) => { const e = ease(k); return [[mix(-26, -40, e), mix(2.2, 46, e), mix(246, 268, e)], [mix(-20, -10, e), mix(9, 52, e), mix(150, -60, e)], 0.62]; }); },
    async climb() { start(); hour(10); W.go(-70, 16, -196, 60); W.face(N); W.play(150, { my: 1 }); eye = W.pos; await roll(4.4, { my: 1 }, (t, k) => { const p = W.pos; eye = eye ? eye.map((v, i) => v + (p[i] - v) * 0.12) : p; return [from(eye, [mix(4.5, 8.5, k), mix(-1.6, -7.0, k), mix(5.5, 13, k)]), from(eye, [0, mix(1.5, 7, k), 0]), 0.6]; }); },
    async glide() { start(); hour(16.4); W.wear('glider'); W.go(-90, 74, 60, 2); W.face(S - 0.3); W.go(-90, 74, 60, 8); W.play(24, { my: 1, buttons: BTN.jump }); let h = W.pos; await roll(5, (f) => ({ my: 1, buttons: BTN.jump, lx: f < 60 ? 0.004 : -0.006 }), (t, k) => { h = h.map((v, i) => v + (W.pos[i] - v) * 0.5); return [from(h, [mix(5.5, -4.5, ease(k)), mix(2.8, 1.6, k), mix(-6.5, -5.0, k)]), from(h, [0, 0.8, 2]), 0.55]; }); },
    async chop() { start(); hour(9); W.give('axe2'); W.hold('axe2'); W.go(-168, 5, 176, 40); W.face(0.9, -0.12); await roll(3.2, (f) => ({ my: f < 50 ? 0.5 : 0, buttons: f % 14 < 7 ? BTN.hit : 0, lx: Math.sin(f * 0.12) * 0.012 })); },
    // A camp goes up in six seconds.
    async build() {
      start(2); hour(16.2); W.go(60, 4, -690, 30); await sceneCamp(true);
    },
    async ride() { start(); hour(16.4); W.go(84, 4, -690, 40); for (let i = 0; i < 3; i++) W.spawn('ant_black', 1); W.spawn('beetle_ground', 1); W.play(20); const b = W.bugs().filter((b) => b.kind === 'beetle_ground' && b.tame).at(-1); W.chase(b.id, 'ride'); W.use(); W.face(-S / 2); W.play(20, { my: 1 }); let h = W.pos; await roll(3.6, { my: 1, buttons: BTN.sprint }, (t, k) => { h = h.map((v, i) => v + (W.pos[i] - v) * 0.35); return [from(h, [mix(7, 5.4, k), mix(1.3, 2.2, k), mix(5.6, 3.4, k)]), from(h, [0, 0.9, 0]), 0.45]; }); },
    async fly() { start(); hour(8.2); W.go(60, 4, -690, 60); W.raise('plane'); W.play(10); const m = W.marks().find((m) => m[0] === 'ride'); for (let k = 0; k < 8 && !E.text(2).startsWith('ride'); k++) { W.toward(m[1], m[2], -0.4 + 0.1 * k); W.play(10, { my: Math.hypot(m[1] - W.pos[0], m[2] - W.pos[2]) > 3.5 ? 1 : 0 }); } W.use(); W.play(260, { my: 1, buttons: BTN.jump }); let h = W.pos; await roll(3.6, (f) => ({ my: 1, lx: f > 40 ? 0.010 : 0, buttons: f < 30 ? BTN.jump : 0 }), (t, k) => { h = h.map((v, i) => v + (W.pos[i] - v) * 0.6); const y = W.H[34]; return [from(h, [Math.sin(y) * 7 + mix(-5, 5, k), mix(1.2, 2.6, k), Math.cos(y) * 7]), from(h, [-Math.sin(y) * 4, 0.6, -Math.cos(y) * 4]), 0.6]; }); },
    async widow() { await boss('arena_widow', 2.6, 21, [0, 0]); }, async marshal() { await boss('arena_marshal', 2.6, 11); }, async digger() { await boss('arena_digger', 2.6, 12); }, async toad() { await boss('arena_toad', 2.6, 18); }, async oak() { await boss('arena_oak', 2.6, 8); }, async lint() { await boss('arena_lint', 3.4, 22); }, async queen() { await boss('arena_hill', 2.6, 17.5); },
    async mower() { start(); E.cmd(15, 6, 100); W.play(30); if (W.H[9] % 2 === 0) { hour(23.98); W.play(240); } hour(8.98); W.play(240); let m = null; for (let k = 0; k < 40 && !m; k++) { m = W.marks().find((m) => m[0] === 'mower'); W.play(10); } W.play(60); const a = W.marks().find((m) => m[0] === 'mower'); W.play(120); const b = W.marks().find((m) => m[0] === 'mower'), d = [b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, u = d.map((v) => v / l); W.go(b[1], 16, b[2], 40); await roll(3.4, {}, (t, k) => { const p = W.pos; return [from(p, [u[0] * mix(15, 10, k) + u[1] * mix(9, 3, k), mix(0.5, 3.4, k), u[1] * mix(15, 10, k) - u[0] * mix(9, 3, k)]), from(p, [0, -0.6, 0]), 0.62]; }); },
    async storm() { start(); hour(13); W.go(60, 4, -694, 60); W.face(S * 0.8); E.cmd(15, 6, 100); E.cmd(29, 3, 1); W.play(60 * 12); await roll(3.4, { my: 1, buttons: BTN.sprint }, (t, k) => { const p = W.pos, y = S * 0.8; return [from(p, [-Math.sin(y) * mix(6.5, 4.6, k) + 1.6, mix(0.7, 1.1, k), -Math.cos(y) * mix(6.5, 4.6, k)]), from(p, [0, 2.1, 0]), 0.6]; }); },
    async swim() { start(); hour(12); W.go(-40, 0, 300, 120); W.play(90, { buttons: BTN.crouch, my: 1 }); let h = W.pos; await roll(3.2, { my: 1 }, (t, k) => { h = h.map((v, i) => v + (W.pos[i] - v) * 0.4); return [from(h, [mix(3.6, 2.4, k), mix(-0.4, 0.8, k), mix(-3.4, -4.4, k)]), from(h, [0, 0.4, 0]), 0.5]; }); },
    async night() { start(2); hour(21.6); W.go(60, 4, -690, 30); await sceneCamp(false); },
    async attic() { start(); hour(15); W.go(-60, 118, -260, 50); W.face(1.2); await roll(3, { my: 1 }, (t, k) => { const p = W.pos; return [from(p, [mix(4, 5, k), 1.6, mix(4.4, 6.5, k)]), from(p, [-1, 1.8, -1]), 0.6]; }); },
    async kitchen() { start(); hour(9.5); W.go(-60, 16, -110, 50); W.face(0.5); await roll(3.6, { my: 1, buttons: BTN.sprint }, (t, k) => { const p = W.pos; return [from(p, [mix(3.4, 1.6, k), mix(0.6, 1.2, k), mix(5, 7.5, k)]), from(p, [-1.5, mix(2.5, 5.5, k), -5]), 0.68]; }); },
  };
  async function boss(place, secs, h, off = [0, 0]) {
    start(1); E.cmd(15, 3, 10); hour(h); W.arm(4); const p = D.places.by[place], at = { arena_lint: [-186, 1, -310], arena_hill: [-250, 6, 436] }[place] ?? [p.x + 12, p.y === 0 ? 14 : p.y + 3, p.z + 9]; W.go(...at, 40);
    for (let k = 0; k < 160 && !W.boss(); k++) { W.toward(p.x, p.z); W.play(6, { my: 1 }); } let b = null; const chase = () => { b = W.boss() ?? b; if (!b) return {}; const far = Math.hypot(b[1] - W.pos[0], b[2] - W.pos[2]); return { my: far > 5 ? 1 : 0, mx: 0.35, lx: steer(b[1], b[2]) * 1.6 }; };
    for (let k = 0; k < 130; k++) W.play(1, chase()); let e = null, look = null;
    await roll(secs, (f) => ({ ...chase(), buttons: (f % 14 < 5 ? BTN.hit : 0) | (f % 44 === 30 ? BTN.dodge : 0) }), (t, k) => { const q = W.pos, d = b ? [b[1] - q[0], b[2] - q[2]] : [0, -1], l = Math.hypot(...d) || 1, u = d.map((v) => v / l), want = from(q, [-u[0] * 6.4 - u[1] * mix(2.4, 3.4, k), 1.2, -u[1] * 6.4 + u[0] * mix(2.4, 3.4, k)]), at = b ? [mix(q[0], b[1], 0.55), Math.max(q[1], b[3] ?? q[1]) + 2.6, mix(q[2], b[2], 0.55)] : q; e = e ? e.map((v, i) => v + (want[i] - v) * 0.14) : want; look = look ? look.map((v, i) => v + (at[i] - v) * 0.2) : at; return [e, look, 0.62]; });
  }
  async function sceneCamp(watch) {
    const c = [60, W.pos[1], -704], part = (id) => D.parts.by[id]; E.cmd(15, 6, 0);
    // Pieces go down by blueprint, so that each one lands exactly where it should.
    const list = camp(); let made = 0; const put = (n) => { while (made < Math.min(list.length, n)) { const [id, x, y, z, yaw] = list[made++]; E.load(`b|${id}|${c[0] + x}|${c[1] + y}|${c[2] + z}|${yaw}`, 3); } };
    if (!watch) put(list.length); W.go(66, 5, -692, 20); W.toward(c[0], c[2]); W.play(20);
    await roll(watch ? 5.4 : 4.4, (f) => { if (watch) put(Math.ceil((f / 130) * list.length)); return {}; }, (t, k) => { const a = watch ? mix(-0.5, 0.75, ease(k)) : mix(0.75, 0.3, k), r = watch ? mix(17, 21, k) : mix(19, 13, k); return [[c[0] + Math.sin(a) * r, c[1] + (watch ? mix(3, 7.5, k) : mix(5.5, 2.6, k)), c[2] + Math.cos(a) * r], [c[0], c[1] + 2.6, c[2]], 0.5]; });
  }
  return { shots, out, W, E };
}
/** A small two-storey camp: part, offset, heading in radians. In the order somebody would build it. */
function camp() {
  const q = Math.PI / 2, a = [], put = (id, x, y, z, yaw = 0) => a.push([id, x, y, z, yaw]);
  for (const x of [-2, 2]) for (const z of [-2, 2]) put('stone_foundation', x, 0, z);
  put('toy_doorway', 2, 1, 4); put('toy_window', -2, 1, 4); put('toy_wall', 4, 1, 2, q); put('toy_window', 4, 1, -2, q); put('toy_wall', 2, 1, -4); put('toy_window', -2, 1, -4); put('toy_wall', -4, 1, -2, q); put('toy_window', -4, 1, 2, q);
  for (const x of [-2, 2]) for (const z of [-2, 2]) put('acorn_floor', x, 4, z);
  put('lolly_window', -2, 4, 4); put('lolly_wall', -4, 4, 2, q); put('lolly_window', -4, 4, -2, q); put('lolly_wall', -2, 4, -4); put('lolly_doorway', 0, 4, 2, q); put('lolly_wall', 0, 4, -2, q);
  put('toy_roof', -2, 7, 2); put('toy_roof', -2, 7, -2, 2 * q);
  put('wood_fence', 2, 4.3, 4); put('wood_fence', 4, 4.3, 2, q); put('wood_fence', 4, 4.3, -2, q); put('wood_fence', 2, 4.3, -4);
  put('fire', 7.2, 0, 7.4); put('bench', -7.4, 0, 3.5, q); put('chest', -7.2, 0, 0.6, q); put('banner', 6, 0, 3); put('windmill', -7.5, 0, -4.5); put('lantern_post', 9.6, 0, 3.2); put('lantern_post', -9.5, 0, 6.8); put('table', 2.6, 4.2, -1.6); put('chair', 2.6, 4.2, 0.4); put('marblelamp', 1.2, 4.2, 3.2);
  for (let i = 0; i < 3; i++) put('planter', 7.5, 0, -1.2 - i * 2.5); put('tent', 11, 0, -2.5, -q); put('dew', -10, 0, 0.6); put('chair', 9.6, 0, 8.8, 2.4); put('chair', 5.0, 0, 9.4, -2.6);
  return a;
}
