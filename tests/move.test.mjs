// Getting about: on foot, up walls, on ropes, under water, through the air, on beetles and in cars.
import test from 'node:test'; import assert from 'node:assert/strict';
import { world, D, BTN } from './sim.mjs';
const N = 0, S = Math.PI;

test('running, sprinting and jumping', async () => {
  const W = await world(1); W.go(60, 4, -690, 60); const a = W.pos; W.play(60, { my: 1 }); const run = Math.hypot(W.pos[0] - a[0], W.pos[2] - a[2]); assert.ok(run > 6 && run < 14, `ran ${run}`);
  const b = W.pos; W.play(60, { my: 1, buttons: BTN.sprint }); assert.ok(Math.hypot(W.pos[0] - b[0], W.pos[2] - b[2]) > run * 1.2); W.play(60); const y = W.pos[1]; let top = y; W.play(40, { buttons: (k) => { top = Math.max(top, W.pos[1]); return k < 14 ? BTN.jump : 0; } }); assert.ok(top - y > 1.6, `jumped ${top - y}`);
});
test('climbing: a fridge, a kitchen counter, a tree and a fence, overhangs and all', async () => {
  const W = await world(1); for (const [what, x, y, z, yaw, rise] of [['fridge', -70, 16, -196, N, 20], ['counter', -212, 16, -205, N, 20], ['oak', -60, 12, 523, S, 9], ['fence', 494, 4, 200, -S / 2, 20]]) { W.go(x, y, z, 60); W.face(yaw); const y0 = W.pos[1]; let top = y0; for (let k = 0; k < 18; k++) { W.play(30, { my: 1 }); top = Math.max(top, W.pos[1]); } assert.ok(top - y0 > rise, `${what}: climbed ${top - y0}`); }
});
test('swimming, and running out of air', async () => { const W = await world(1); W.go(-40, 0, 300, 120); assert.equal(W.state, 4); W.play(200, { buttons: BTN.crouch }); assert.ok(W.H[6] < 95, `air ${W.H[6]}`); });
test('gliding from the gutter', async () => { const W = await world(1); W.wear('glider'); W.go(-90, 60, 90, 2); W.face(S); W.play(4); W.play(6, { buttons: 0 }); W.go(-90, 60, 90, 8); W.play(20, { my: 1, buttons: BTN.jump }); assert.equal(W.state, 5); const a = W.pos; W.play(90, { my: 1, buttons: BTN.jump }); assert.ok(Math.hypot(W.pos[0] - a[0], W.pos[2] - a[2]) > 12); assert.ok(a[1] - W.pos[1] < 12); });
test('a paperclip grapple pulls you up', async () => { const W = await world(1); W.wear('grapple'); W.go(486, 4, 200, 60); W.face(-S / 2, 0.6); const y = W.pos[1]; let top = y; for (let k = 0; k < 14; k++) { W.play(20, { buttons: BTN.hook }); top = Math.max(top, W.pos[1]); } assert.ok(top - y > 3, `rose ${top - y}`); });
test('taming a ladybug, riding a beetle', async () => {
  const W = await world(1); W.go(-190, 5, 130, 30); assert.ok(W.tame('lady_red')); W.go(60, 4, -690, 40); W.spawn('beetle_ground', 1); W.play(20); const b = W.bugs().filter((b) => b.kind === 'beetle_ground' && b.tame).at(-1); assert.ok(W.chase(b.id, 'ride')); W.use(); assert.equal(W.state, 8); const a = W.pos; W.play(90, { my: 1, buttons: BTN.sprint }); assert.ok(Math.hypot(W.pos[0] - a[0], W.pos[2] - a[2]) > 14); W.use(); W.play(20); assert.equal(W.state, 0);
});
const drive = async (id) => {
  const W = await world(1), p = D.parts.by[id].props; if (p.float) W.go(-14, 0, 322, 60); else W.go(60, 4, -690, 60);
  if (p.float) W.toward(-40, 300); assert.ok(W.raise(id), `${id} cannot be put down`); W.play(10); const m = W.marks().find((m) => m[0] === 'ride'); for (let k = 0; k < 8 && !W.E.text(2).startsWith('ride'); k++) { W.toward(m[1], m[2], -0.4 + 0.1 * k); W.play(10, { my: Math.hypot(m[1] - W.pos[0], m[2] - W.pos[2]) > 3.5 ? 1 : 0 }); }
  assert.ok(W.E.text(2).startsWith('ride'), `${id}: ${W.E.text(2)}`); W.use(); assert.equal(W.state, 8, `${id}: not aboard`); const a = W.pos; W.play(200, { my: 1, buttons: p.fly ? BTN.jump : 0 }); const far = Math.hypot(W.pos[0] - a[0], W.pos[2] - a[2]); assert.ok(far > 9, `${id} went ${far}`); if (p.fly) assert.ok(W.pos[1] - a[1] > 2, `${id} rose ${W.pos[1] - a[1]}`); W.use(); W.play(30); assert.notEqual(W.state, 8);
};
for (const p of D.parts.filter((p) => p.props.role === 'ride')) test(`driving: ${p.name}`, () => drive(p.id));
