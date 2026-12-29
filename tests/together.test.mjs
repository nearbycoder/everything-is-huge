// Two and three players sharing one garden: real engines, joined by a pretend network that is late and loses things.
import test from 'node:test'; import assert from 'node:assert/strict';
import { createShare } from '../web/share.js'; import { world, upTo, D, BTN } from './sim.mjs';

/** Joins worlds the way `web/net.js` joins browsers: everybody talks to the first, who passes things on. */
function party(all, { late = 5, lose = 0.1 } = {}) {
  let now = 0, dice = 7, post = []; const luck = () => ((dice = (dice * 16807) % 2147483647) / 2147483647), there = new Set(all.keys());
  const send = (to, f, sure) => { if (sure || luck() > lose) post.push([now + (sure ? late : late + (luck() * 4 | 0)), to, f]); };
  const shares = all.map((W, me) => createShare(W.E, {
    players: () => (me ? [0] : [...there].filter((k) => k)),
    lines: (t) => { const to = me ? [0] : [...there].filter((k) => k); for (const k of to) send(k, () => { shares[k].lines(me, t); if (me) for (const o of there) if (o && o !== me) send(o, () => shares[o].lines(me, t), true); }, true); },
    packet: (k, d) => send(k, () => { shares[k].packet(me, d); if (me) for (const o of there) if (o && o !== me) send(o, () => shares[o].packet(me, d)); }),
  }));
  all.forEach((W, me) => W.E.cmd(38, me));
  const P = { all, leave(k) { there.delete(k); all[k].E.cmd(38, -1); for (const o of there) all[o].E.cmd(37, k + 1); } };
  /** One frame for everybody. `o` maps a player's number to their controls. */
  P.step = (o = {}) => { now++; const due = post.filter((p) => p[0] <= now); post = post.filter((p) => p[0] > now); for (const [, to, f] of due) if (there.has(to)) f();
    all.forEach((W, me) => { W.real(1, o[me] ?? {}); if (!there.has(me)) return; shares[me].tick(1 / 60); if (now % 4) return; const h = W.H, d = [h[10], h[11], h[12], 0, 0, 0, h[34], h[15], 1, h[16] >= 0 ? W.inHand ?? 0 : 0, h[42] >= 0 ? 1 : 0, (h[40] ? 1 : 0) + (h[48] ? 4 : 0)]; for (const k of there) if (k !== me) send(k, () => all[k].E.guest(me + 1, d)); }); };
  P.play = (n, o) => { for (let k = 0; k < n; k++) P.step(o); };
  // Whatever a robot does alone now takes everybody along.
  all.forEach((W, me) => { W.real = W.play; W.play = (n, c = {}) => { for (let k = 0; k < n; k++) { const at = Object.fromEntries(Object.entries(c).filter(([x]) => x !== 'until').map(([x, f]) => [x, typeof f === 'function' ? f(k) : f])); P.step({ [me]: at }); if (c.until?.(W)) return k; } return n; }; });
  return P;
}
const lot = [60, 4, -690], at = (W, x, z) => W.E.cmd(26, x, 4, z);
async function meet(modes = [1, 1], o) { const all = await Promise.all(modes.map((m, k) => world(m, k + 1))); all.forEach((W, k) => { W.go(lot[0] + k * 6, lot[1], lot[2], 60); W.E.cmd(15, 1, 0); W.E.cmd(15, 2, 0); W.E.cmd(15, 5, 0); }); const P = party(all, o); P.play(90); return P; }
const find = (W, id) => W.bugs().find((b) => b.id === id), gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), wild = (W) => W.bugs().filter((b) => !b.tame);
/** Puts something in the host's garden and waits for the visitor to see it. */
const loose = (P, kind) => { P.all[0].spawn(kind); const id = P.all[0].bugs().at(-1).id; P.play(30); assert.ok(find(P.all[1], id), `${kind} never arrived`); return id; };
const strike = (P, who, id, n = 40) => { for (let k = 0; k < n && find(P.all[who], id)?.hp > 0; k++) { P.all[who].chase(id, '', 120); P.all[who].play(20, { buttons: (f) => (f < 5 ? BTN.hit : 0) }); } };

test('a visitor sees the host\'s creatures, in the same places, and none of its own', async () => {
  const P = await meet(), [A, B] = P.all; P.play(600); const seen = wild(B); assert.ok(seen.length > 5, `only ${seen.length}`); let near = 0;
  for (const b of seen) { assert.equal(b.whose, 0); const a = find(A, b.id); if (!a) continue; assert.equal(a.kind, b.kind); if (gap(a, b) < 3) near++; } assert.ok(near > seen.length * 0.85, `${near} of ${seen.length} were in step`);
});
test('creatures live around a visitor who is far from the host', async () => {
  const P = await meet(), [A, B] = P.all; at(B, -190, 130); P.play(900); const p = B.pos, round = wild(A).filter((b) => Math.hypot(b.x - p[0], b.z - p[2]) < 130); assert.ok(round.length > 8, `${round.length} near the visitor`); assert.ok(wild(B).length > 6);
  assert.ok(wild(A).filter((b) => Math.hypot(b.x - A.pos[0], b.z - A.pos[2]) < 130).length > 4, 'and the host still has some');
});
test('both who fought it are paid, and somebody who only watched is not', async () => {
  const P = await meet([1, 1, 1]), [A, B, C] = P.all; for (const W of [A, B]) { W.give('sword'); W.hold('sword'); W.E.cmd(15, 3, 0); } const id = loose(P, 'bee_stag' in D.species.by ? 'bee_stag' : D.species.filter((s) => s.temper !== 4 && s.hp > 150 && s.hp < 260 && !s.fly)[0].id), kind = find(A, id).kind;
  strike(P, 1, id, 2); const hurt = find(A, id); assert.ok(hurt.hp < D.species.by[kind].hp * 1.1, 'the host never heard about the blow'); strike(P, 0, id, 3); strike(P, 1, id); P.play(120);
  assert.ok(!find(A, id) && !find(B, id) && !find(C, id), 'it is gone for everybody'); for (const W of [A, B]) assert.ok(W.saw(`kill|${kind}`), 'credit'); assert.ok(!C.saw(`kill|${kind}`), 'no credit for watching');
});
test('a wild thing hunts the visitor, and the visitor is the one hurt', async () => {
  const P = await meet(), [A, B] = P.all; at(B, 60, -600); P.play(60); const a = A.hp, b = B.hp; B.spawn('ant_red'); P.play(30); const it = wild(A).filter((x) => x.kind === 'ant_red' && x.id > 1e6)[0]; assert.ok(it, 'the host took it on'); assert.equal(it.whose, 0); let low = b; for (let k = 0; k < 900 && low >= b - 1; k++) { P.play(1); low = Math.min(low, B.hp); } assert.ok(low < b - 1, `still ${low}`); assert.equal(A.hp, a);
});
test('a friend made by a visitor is the visitor\'s to keep', async () => {
  const P = await meet([1, 1, 1]), [A, B, C] = P.all; const id = loose(P, 'lady_red'), food = D.species.by.lady_red.food; B.give(food, 40); B.hold(food); B.inHand = D.items.by[food].i;
  for (let k = 0; k < 24 && !find(B, id)?.tame; k++) { if (B.chase(id, 'feed', 300)) B.use(); P.play(20); } P.play(300);
  const [a, b, c] = P.all.map((W) => find(W, id)); assert.ok(b?.tame, 'never tamed'); for (const x of [a, b, c]) { assert.equal(x.whose, 1); assert.equal(x.name, b.name); assert.ok(x.tame); } assert.ok(gap(a, b) < 4); assert.equal(B.friends.length, 1); assert.equal(A.friends.length, 0); assert.ok(B.saw('tame|lady_red')); assert.ok(!A.saw('tame|')); assert.ok(B.E.text(3).includes('pet|lady_red')); assert.ok(!A.E.text(3).includes('pet|'));
  P.leave(1); P.play(200); assert.ok(!find(A, id) && !find(C, id), 'it went home too'); assert.equal(B.friends.length, 1); P.play(600); assert.ok(wild(B).length > 3 && wild(B).every((x) => x.whose === 0), 'the visitor\'s own garden fills up again');
});
test('letting a friend go gives it to the garden', async () => {
  const P = await meet(), [A, B] = P.all; B.spawn('lady_red', 1); P.play(60); const id = B.friends[0][0]; assert.equal(find(A, id).whose, 1); B.E.cmd(28, id, 9); P.play(60); for (const W of [A, B]) { assert.equal(find(W, id).whose, 0); assert.equal(find(W, id).tame, 0); } assert.equal(B.friends.length, 0);
});
test('riding: the others see the rider in the saddle', async () => {
  const P = await meet(), [A, B] = P.all, kind = D.species.find((s) => s.role === 'mount' && s.scale > 2 && s.scale < 6).id; B.spawn(kind, 1); P.play(60); const id = B.friends[0][0]; assert.ok(B.chase(id, 'ride')); B.use(); assert.equal(B.state, 8); B.play(200, { my: 1 }); const a = find(A, id), b = find(B, id); assert.ok(Math.hypot(b.x - 66, b.z + 690) > 8, 'it went nowhere'); assert.equal(a.state, 10); assert.ok(gap(a, b) < 6, `${gap(a, b)} apart`);
});
test('a visitor wakes a boss, the two of them beat it, and both have it to their name', async () => {
  const P = await meet(), [A, B] = P.all; for (const W of P.all) { W.arm(); W.E.cmd(15, 3, 20); } B.E.cmd(26, -386, 4, 128); B.play(240, { until: () => B.H[24] >= 0 }); assert.ok(B.H[24] >= 0, 'nothing woke'); P.play(5); assert.ok(B.saw('boss|b_widow'), B.log.slice(-8).join(' ')); assert.ok(!A.saw('boss|'), 'the host is a long way off');
  A.E.cmd(26, -380, 4, 132); P.play(60); assert.ok(A.H[24] >= 0); const full = B.H[24]; B.fight(4); assert.ok(A.H[24] < full, 'the host sees it weaken'); B.log.length = 0; const r = B.fight(150); assert.ok(r, 'it was not beaten'); P.play(60); for (const W of P.all) { assert.ok(W.flag('beat_b_widow')); assert.ok(W.saw('beat|b_widow') || W.flag('beat_b_widow')); } assert.equal(wild(A).filter((b) => b.kind === 'b_widow').length, 0);
});
test('a visitor winds up the dryer in the host\'s house, and the lint comes for the visitor', async () => {
  const A = await world(1, 1), B = await upTo('s_spin', 2), p = D.places.by.fit_heart; A.go(60, 4, -690, 60); const P = party([A, B]); P.play(30); B.arm(4); B.place('fit_heart', 2.5, 0, 60); assert.ok(B.useAt(p.x, p.z, 'fit'), B.E.text(2));
  B.play(420); const lint = (W) => W.bugs().filter((b) => b.kind === 'lintling' && Math.hypot(b.x + 208, b.z + 330) < 60).length; assert.ok(lint(A) > 0, 'the host sent nothing'); assert.ok(lint(B) > 0, 'the visitor sees nothing'); assert.ok(A.hp > 90);
  assert.ok(B.defend(p.x, p.z, () => B.flag('fit_heart')), 'the visitor did not live'); assert.ok(B.flag('fit_heart')); P.play(120); assert.ok(lint(A) < 2, 'the lint did not give up');
});
test('nonsense from another player is ignored', async () => {
  const P = await meet(), [A] = P.all, n = A.bugs().length, s = createShare(A.E, { lines() {}, packet() {}, players: () => [] });
  for (const l of ['0|hit', '0|hit|1', '0|hit|999999999999|5', '0|wild|-4|ant_red', '0|wild|77|nobody|1|1|1', '0|yours|1|ant_red|0|0|0|1|Bob', '0|hurt|900|0|0|0|bite', '0|shot|1|1', '0|wake|ant_red|0|0|0', '0|fell|1|511', '9|name|1|<b>x</b>', '0|push|9|9|9', '|||', '0|fed|1|99999', '0|brood|ant_red|1|1|1|900', '0|brood|lintling', '0|zzz|1|1']) s.lines(1, l);
  for (const d of [[], new Int16Array(14), new Int16Array(400).fill(32767), new Int16Array(400).fill(-32768), new Int16Array(400).fill(1)]) s.packet(1, d); P.play(30); assert.ok(A.hp > 90); assert.ok(A.bugs().length < n + 12);
});
