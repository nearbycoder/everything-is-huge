// Hands for a robot player: everything a person can do, as functions. Shared by the tests and by the trailer.
import { BTN } from '../web/engine.js';
export { BTN };

/** Wraps a running engine `E` and the tables `D`. */
export function hands(E, D) {
  const W = { E, log: [], D };
  /** Plays n frames at sixty a second. Any control may be a function of the frame number. */
  W.play = (n, o = {}) => { const v = (x, k, d = 0) => (typeof x === 'function' ? x(k) : x ?? d); for (let k = 0; k < n; k++) { const i = E.input; i.fill(0); i[0] = 1 / 60; i[1] = 1.7; i[2] = 1; i[3] = v(o.mx, k); i[4] = v(o.my, k); i[5] = v(o.lx, k); i[6] = v(o.ly, k); i[7] = v(o.buttons, k); i[17] = v(o.hour, k, -1); W.before?.(i); E.frame(); const t = E.text(0); if (t) W.log.push(...t.split('\n').filter(Boolean)); if (o.until?.(W)) return k; } return n; };
  const H = () => E.hud(); Object.defineProperties(W, { hp: { get: () => H()[0] }, pos: { get: () => [...H().slice(10, 13)] }, zone: { get: () => H()[14] }, state: { get: () => H()[15] }, H: { get: H }, bag: { get: () => JSON.parse(E.text(1)) }, tale: { get: () => JSON.parse(E.text(5)) }, friends: { get: () => JSON.parse(E.text(4)) } });
  W.give = (id, n = 1) => E.cmd(22, D.items.by[id].i, n, 77); W.spawn = (id, tame = 0) => E.cmd(21, D.species.by[id].i, tame, 77); W.go = (x, y, z, wait = 40) => { E.cmd(26, Math.round(x), Math.round(y), Math.round(z)); W.play(wait); };
  /** Stands somewhere near a place. A height of nought in the table means whatever the floor is there. */
  W.place = (id, dx = 0, dz = 0, wait) => { const p = D.places.by[id]; W.go(p.x + dx, p.y ? p.y + 2 : p.zone === 'crawl' ? 0 : p.zone === 'drain' ? -36 : id === 'underdeck' ? 0 : 14, p.z + dz, wait); }; W.has = (id) => { let n = 0; for (const s of W.bag.bag) if (s && s[0] === D.items.by[id].i) n += s[1]; return n; };
  W.hold = (id) => { const k = W.bag.bag.findIndex((s) => s && s[0] === D.items.by[id].i); if (k < 0) throw new Error(`not carrying ${id}`); if (k > 7) { E.cmd(2, k, 0); E.cmd(1, 0); } else E.cmd(1, k); }; W.saw = (start) => W.log.some((l) => l.startsWith(start)); W.tap = (b, every = 30) => (k) => (k % every < 5 ? b : 0);
  W.craft = (id, n = 1) => { for (const r of D.recipes.filter((r) => r.id === id)) if (E.cmd(4, r.i, n)) return true; return false; }; W.build = (id) => { E.cmd(5, D.parts.by[id].i); W.play(2); const ok = E.cmd(7); E.cmd(5, -1); return ok; };
  /** Turns the camera to a heading (0 is north, and it runs anticlockwise). */
  W.face = (yaw, tilt = null) => { for (let i = 0; i < 90; i++) { const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), d = wrap(H()[13] - yaw), e = tilt === null ? 0 : H()[41] - tilt; if (Math.abs(d) < 0.01 && Math.abs(e) < 0.02) break; const c = (x) => Math.max(-0.3, Math.min(0.3, x)); W.play(1, { lx: c(d), ly: c(e) }); } };
  W.toward = (x, z, tilt) => W.face(Math.atan2(W.pos[0] - x, W.pos[2] - z), tilt);
  W.use = () => { W.play(6, { buttons: BTN.use }); W.play(4); };
  /** Looks about until the prompt starts with `verb`, then presses E. */
  W.useAt = (x, z, verb = '') => { for (const tilt of [-0.25, -0.5, 0, -0.8]) { W.toward(x, z, tilt); W.play(3); if (E.text(2).startsWith(verb) && E.text(2)) { W.use(); return true; } } return false; };
  /** Pays for a part and puts it up in front of the player, trying a few spots. */
  W.raise = (id, pay = true) => { if (pay) for (const c of D.parts.by[id].cost) W.give(c.id, c.n); for (const tilt of [-0.45, -0.3, -0.6, -0.8, -0.2]) for (const turn of [0, 0.5, -0.5, 1.2, -1.2, 2.2, 3.1]) { W.face(H()[13] + turn, tilt); if (W.build(id)) { W.play(2); return true; } } return false; };
  W.bugs = () => E.text(10).split('\n').filter(Boolean).map((l) => { const [id, kind, x, y, z, hp, tame, state, whose, name] = l.split('|'); return { id: +id, kind, x: +x, y: +y, z: +z, hp: +hp, tame: +tame, state: +state, whose: +whose, name }; });
  /** Walks after a creature until the crosshair is on it. */
  W.chase = (id, verb = '', limit = 900) => { for (let t = 0; t < limit; t++) { const b = W.bugs().find((b) => b.id === id); if (!b) return false; const q = W.pos, dx = b.x - q[0], dz = b.z - q[2], far = Math.hypot(dx, dz), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), d = wrap(H()[13] - Math.atan2(-dx, -dz)); if (far < 4.5 && E.text(2).startsWith(verb) && /^(feed|look|ride|order)/.test(E.text(2))) return true; const tilt = Math.atan2(b.y - q[1] - 1.6, far + 4); W.play(1, { lx: Math.max(-0.2, Math.min(0.2, d)), ly: Math.max(-0.1, Math.min(0.1, H()[41] - tilt)), my: far > 3 ? 0.8 : 0 }); } return false; };
  W.tame = (kind) => { const food = D.species.by[kind].food; W.spawn(kind); W.give(food, 40); W.hold(food); W.play(5); const mine = W.bugs().filter((b) => b.kind === kind && !b.tame).at(-1)?.id; for (let k = 0; k < 24; k++) { const b = W.bugs().find((b) => b.id === mine); if (!b) return false; if (b.tame) return true; if (W.chase(mine, 'feed', 300)) W.use(); W.play(10); } return false; };
  W.marks = () => JSON.parse(E.text(7)); W.boss = () => { const q = W.pos, far = (m) => Math.hypot(m[1] - q[0], m[2] - q[2]); return W.marks().filter((m) => m[0] === 'boss' && far(m) < 90 && D.species[m[4]].id !== 'b_cat').sort((a, b) => far(a) - far(b))[0]; }; W.done = (id) => W.tale.done.includes(id); W.flag = (id) => W.tale.flags.includes(id);
  W.wear = (id) => { W.give(id); const k = W.bag.bag.findIndex((s) => s && s[0] === D.items.by[id].i); E.cmd(9, k); }; W.eat = (id) => { const k = W.bag.bag.findIndex((s) => s && s[0] === D.items.by[id].i); if (k >= 0) E.cmd(9, k); return k >= 0; };
  /** Fights whatever boss is here, the way somebody in a hurry would. Returns seconds taken, or null. */
  W.fight = (limit = 200) => { let deaths = 0; const start = W.pos; for (let t = 0; t < 60 * limit; t++) { const b = W.boss(), q = W.pos; if (!b) { W.play(1, { my: 0 }); if (W.log.some((l) => l.startsWith('beat|'))) return { took: t / 60, deaths }; continue; }
    const dx = b[1] - q[0], dz = b[2] - q[2], wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), d = wrap(H()[13] - Math.atan2(-dx, -dz)), far = Math.hypot(dx, dz);
    W.play(1, { lx: Math.max(-0.2, Math.min(0.2, d)), my: far > 4.5 ? 1 : 0.1, mx: far < 12 ? 0.5 : 0, buttons: (t % 3 ? 0 : BTN.hit) | (far > 14 ? BTN.sprint : 0) | (t % 100 === 50 ? BTN.dodge : 0) });
    if (W.hp < 55 && t % 40 === 0) W.eat('tonic'); if (W.hp <= 0) { deaths++; E.cmd(10); W.play(20); W.go(...start.map((v, i) => v + (i === 1 ? 2 : 0)), 30); } if (W.log.some((l) => l.startsWith('beat|'))) return { took: t / 60, deaths }; } return null; };
  /** Stands its ground near a spot and swings at whatever is closest, until `over()` or the time runs out. */
  W.defend = (x, z, over, secs = 80) => { const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)); for (let t = 0; t < 60 * secs && !over(); t++) { const q = W.pos, near = t % 6 && W.foe ? W.foe : W.bugs().filter((b) => !b.tame && b.hp > 0 && Math.abs(b.y - q[1]) < 8).sort((a, b) => Math.hypot(a.x - q[0], a.z - q[2]) - Math.hypot(b.x - q[0], b.z - q[2]))[0]; W.foe = near; const home = Math.hypot(x - q[0], z - q[2]), far = near ? Math.hypot(near.x - q[0], near.z - q[2]) : 99, to = far < 16 ? near : { x, z }, d = wrap(H()[13] - Math.atan2(q[0] - to.x, q[2] - to.z));
    W.play(1, { lx: Math.max(-0.2, Math.min(0.2, d)), my: far < 16 ? (far > 2.5 && home < 20 ? 1 : 0) : home > 6 ? 1 : 0, buttons: far < 5 && t % 3 === 0 ? BTN.hit : 0 }); if (W.hp < 55 && t % 40 === 0) W.eat('tonic'); if (W.hp <= 0) return false; } return true; };
  W.arm = (tier = 4) => { for (const a of ['beetle_helm', 'beetle_chest', 'beetle_pads', 'shield3']) W.wear(a); W.give(`sword${tier}`); W.hold(`sword${tier}`); W.give('tonic', 12); };
  return W;
}
