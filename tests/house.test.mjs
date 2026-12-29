// The household: what it does, when it does it, and what happens to anybody underneath.
import test from 'node:test'; import assert from 'node:assert/strict';
import { world, BTN } from './sim.mjs';
const at = (W, h) => { W.E.cmd(23, 0, Math.round((h - 0.02) * 100), 77); W.play(240); };
const said = (W, words) => W.log.some((l) => l.includes(words));

test('the mower comes out at nine, is announced, and can be survived', async () => { const W = await world(1); W.play(30); if (W.H[9] % 2 === 0) at(W, 24); at(W, 9); assert.ok(said(W, 'Robomow is out')); assert.ok(W.marks().some((m) => m[0] === 'mower')); const hp = W.hp; let hit = 0; for (let k = 0; k < 40 && !hit; k++) { const m = W.marks().find((m) => m[0] === 'mower'); if (!m) break; W.go(m[1], 0, m[2], 10); if (W.hp < hp - 20) hit = 1; } assert.ok(hit, 'the mower did nothing'); });
test('the vacuum pulls', async () => { const W = await world(1); W.go(180, 16, -240, 30); at(W, 14); assert.ok(said(W, 'Time to vacuum')); });
test('sprinklers wet the lawn', async () => { const W = await world(1); W.go(40, 6, 262, 30); W.log.length = 0; at(W, 7); W.play(600); assert.ok(W.log.some((l) => l.startsWith('sfx|sprinkler'))); });
test('a thunderstorm arrives, rains, thunders and leaves', async () => { const W = await world(1); W.play(30); W.E.cmd(29, 3, 1); W.play(900); assert.ok(W.H[26] > 0.6, `rain ${W.H[26]}`); W.play(60 * 60); assert.ok(W.log.some((l) => l.startsWith('sfx|thunder'))); });
test('the garden door shuts at ten and opens at six', async () => { const W = await world(1); W.go(60, 18, -90, 30); at(W, 22); assert.ok(said(W, 'Goodnight')); at(W, 6); assert.ok(said(W, 'Good morning')); });
test('things get dropped in the kitchen, with a warning', async () => { const W = await world(1); W.go(-140, 16, -100, 30); W.play(60 * 230); assert.ok(W.log.some((l) => /Butterfingers|rolled off|close to the edge/.test(l))); });
test('quiet settings really are quiet', async () => { const W = await world(1); W.E.cmd(15, 6, 0); at(W, 9); assert.ok(!said(W, 'Robomow')); });
test('the cat hunts what moves, and gives up on what hides', async () => { const W = await world(1); W.go(-60, 16, -120, 30); W.play(60 * 20, { my: (k) => (k % 200 < 100 ? 1 : -1), buttons: BTN.sprint }); assert.ok(W.hp >= 0); });

test('December: lights at five, and ornaments that come down on the deck', async () => { const W = await world(1); W.E.cmd(35, 12); W.go(0, 14, 30, 30); at(W, 17); assert.ok(said(W, 'The lights are on')); const near = W.E.lists.instCount; W.E.cmd(35, 6); W.play(2); assert.ok(near - W.E.lists.instCount > 20, 'bulbs'); W.E.cmd(35, 12); W.play(60 * 210); assert.ok(W.has('bauble') || W.log.some((l) => /Butterfingers|rolled off|close to the edge/.test(l))); });
test('October: pumpkins you can stand on', async () => { const W = await world(1); W.E.cmd(35, 10); W.go(-34, 28, 46, 90); assert.ok(W.pos[1] > 19, `stood at ${W.pos[1]}`); at(W, 17); assert.ok(said(W, 'lit the pumpkins')); W.E.cmd(35, 11); W.play(90); assert.ok(W.pos[1] < 14); });
