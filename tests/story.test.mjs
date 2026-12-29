// The whole campaign, start to finish, doing each job the way a player would: gather, make, build, talk, fight.
import test from 'node:test'; import assert from 'node:assert/strict';
import { world, D, BTN } from './sim.mjs';
import { ARENAS, FOLK_AT } from '../web/data.js';

export function finish(W, q) {
  const what = q.what;
  if (q.goal === 'have') { for (const id of what) W.give(id, q.n); W.play(60); }
  if (q.goal === 'craft') for (const id of what.slice(0, q.n)) { const r = D.recipes.find((r) => r.id === id); if (r.station !== 'hand') { W.go(-160, 5, 124, 40); W.raise(D.parts.find((p) => p.props.station === r.station).id); } for (const c of r.needs) W.give(c.id, c.n * q.n); for (let k = 0; k < (what.length === 1 ? q.n : 1); k++) assert.ok(W.craft(id), `cannot craft ${id}`); W.play(20); }
  if (q.goal === 'build') { W.go(-185, 5, 122, 40); const ids = what[0] === 'walls' ? ['grass_foundation'] : [what[0]]; const part = D.parts.by[ids[0]] ?? D.parts.find((p) => p.group === what[0]); for (let k = 0; k < q.n; k++) { W.go(-185 + (k % 4) * 6, 6, 122 + Math.floor(k / 4) * 8, 20); assert.ok(W.raise(part.id), `cannot build ${part.id}`); } }
  if (q.goal === 'use') {
    if (what[0] === 'sleep') { W.E.cmd(23, 0, 2100, 77); W.play(5); const b = W.marks().find((m) => m[0] === 'bed'); W.go(b[1] + 1.8, b[3] + 2, b[2] + 1.8, 30); assert.ok(W.useAt(b[1], b[2], 'use'), `no bed under the crosshair: ${W.E.text(2)}`); W.play(20); }
    else { W.give(what[0], q.n); for (let k = 0; k < q.n; k++) { W.eat(what[0]); W.play(10); } }
  }
  if (q.goal === 'tame') { W.go(-190, 5, 130, 30); W.tame('lady_red'); assert.ok(W.friends.length, 'nothing was tamed'); }
  if (q.goal === 'talk') { const who = +what[0].slice(1), p = D.places.by[FOLK_AT[who]]; W.place(p.id, 3, 3, 60); let ok = false; for (let k = 0; k < 12 && !ok; k++) { for (let a = 0; a < 6 && !ok; a++) { W.face(a * 1.05, -0.2); W.play(4); ok = W.E.text(2).startsWith('talk'); } if (!ok) W.play(60); } assert.ok(ok, `cannot find ${what[0]} at ${p.id}, standing at ${W.pos.map(Math.round)}`); W.use(); }
  if (q.goal === 'visit') { const p = D.places.by[what[0]]; if (p) W.place(p.id, 0, 0, 60); else W.go(-150, -1, -250, 60); }
  if (q.goal === 'kill') { const boss = what[0], p = D.places.by[ARENAS[boss]], [dx, dz] = boss === 'b_lint' ? [10, 10] : [14, 10]; W.log.length = 0; W.arm(4); W.place(p.id, dx, dz, 30); for (let k = 0; k < 10 && !W.boss(); k++) { W.toward(p.x, p.z); W.play(40, { my: 1 }); } assert.ok(W.boss(), `${boss} did not wake; standing at ${W.pos.map(Math.round)}`); const f = W.fight(); assert.ok(f, `${boss} was not beaten: boss at ${W.boss()} with ${W.H[24]}, me at ${W.pos.map(Math.round)}, health ${W.hp}, holding ${JSON.stringify(W.bag.bag[W.H[16]])}, bag ${W.bag.bag.filter(Boolean).length}, tonic ${W.has("tonic")}`); }
}

test('the story can be finished', { timeout: 120000 }, async () => {
  const W = await world(0); W.play(60); const seen = [];
  for (let k = 0; k < 40; k++) {
    const open = W.tale.open.map(([q]) => D.quests[q]).find((q) => q.who === 99); if (!open) break;
    assert.ok(!seen.includes(open.id), `${open.id} did not finish`); seen.push(open.id);
    finish(W, open); W.play(40); assert.ok(W.done(open.id), `${open.id} (${open.goal} ${open.what}) did not finish: ${JSON.stringify(W.tale.open)} at ${W.pos.map(Math.round)}`);
  }
  assert.equal(seen.length, D.quests.filter((q) => q.who === 99).length);
  assert.ok(W.flag('ready_end')); W.E.cmd(20, 1); W.play(5); assert.ok(W.saw('ending|big'));
});
