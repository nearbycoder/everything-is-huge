// Saving, the ways of playing, and playing together.
import test from 'node:test'; import assert from 'node:assert/strict';
import { world, D, tables, manifest } from './sim.mjs';

test('a save brings everything back', async () => {
  const W = await world(0); W.go(60, 4, -690, 60); W.give('gear', 7); assert.ok(W.raise('chest')); assert.ok(W.raise('bed')); W.spawn('lady_red', 1); W.wear('acorn_helm'); W.play(30); const s = W.E.text(3); assert.ok(s.length > 200);
  const V = await world(0); V.E.load(s); V.play(5); assert.ok(Math.hypot(V.pos[0] - W.pos[0], V.pos[2] - W.pos[2]) < 3); assert.equal(V.has('gear'), 7); assert.equal(V.friends.length, 1); assert.equal(V.E.text(9).split('\n').filter((l) => l[0] === 'b').length, 2); assert.deepEqual(V.bag.worn, W.bag.worn); assert.deepEqual(V.tale.open, W.tale.open);
  V.play(300); assert.ok(V.hp > 0);
});
test('a damaged save is refused or survived, never fatal', async () => { const W = await world(1), s = W.E.text(3); for (const bad of ['', 'nonsense', s.slice(0, s.length >> 1), s.replace(/[0-9]/g, 'x')]) { const V = await world(1); V.E.load(bad); V.play(60); assert.ok(Number.isFinite(V.pos[0]), 'the player is somewhere'); } });
test('creative: nothing costs anything, and you can fly', async () => { const W = await world(2); W.go(60, 4, -690, 60); assert.ok(W.raise('beacon', false)); assert.equal(W.E.cmd(24), 1); const y = W.pos[1]; W.play(90, { buttons: 1 }); assert.ok(W.pos[1] > y + 4); });
test('hardcore: once is once', async () => { const W = await world(3); W.go(0, 300, 200, 1); for (let k = 0; k < 8 && W.hp > 0; k++) { W.go(60, 260, -690, 700); } assert.ok(W.hp <= 0, `still ${W.hp}`); W.E.cmd(10); W.play(5); assert.ok(W.saw('gameover')); });
test('ordinary death: wake up in bed', async () => { const W = await world(1); for (let k = 0; k < 8 && W.hp > 0; k++) W.go(60, 260, -690, 700); assert.ok(W.hp <= 0); W.E.cmd(10); W.play(30); assert.ok(W.hp > 40); });
test('expeditions differ by seed and name somewhere to go', async () => { const A = await world(4, 5), B = await world(4, 6); A.play(5); B.play(5); assert.ok(A.saw('trek|')); assert.notDeepEqual(A.pos.map(Math.round), B.pos.map(Math.round)); const id = A.log.find((l) => l.startsWith('trek|')).slice(5); assert.ok(D.places.by[id]); });
test('boss trial: they come one after another', async () => { const W = await world(5); W.play(60 * 9); assert.ok(W.boss()); W.give('tonic', 20); W.hold('sword4'); assert.ok(W.fight(120)); W.log.length = 0; W.play(60 * 14); assert.ok(W.log.some((l) => l.startsWith('boss|')), 'nobody came next'); });
test('settlement: everybody already trusts you', async () => { const W = await world(6); W.play(10); assert.ok(W.tale.folk.every((f) => f[4] === 1)); });
test('a guest sees what the host built', async () => { const A = await world(1); A.go(60, 4, -690, 60); A.raise('chest'); A.raise('wood_foundation'); const list = A.E.text(9); const B = await world(1); for (const l of list.split('\n')) B.E.load(l, 3); B.play(5); assert.equal(B.E.text(9).split('\n').filter((l) => l[0] === 'b').length, 2); });
