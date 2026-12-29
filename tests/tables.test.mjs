// The tables in content/: do they hang together, and can everything in them be reached by playing?
import test from 'node:test'; import assert from 'node:assert/strict';
import { D, world } from './sim.mjs';
import { ARENAS, ZONES } from '../web/data.js';

test('the game is as big as it says it is', () => {
  const many = { species: 100, recipes: 300, parts: 200, places: 100 }; for (const [k, n] of Object.entries(many)) assert.ok(D[k].length >= n, `${k}: ${D[k].length}, wanted ${n}`);
  assert.ok(Object.keys(ZONES).length >= 12); assert.ok(Object.keys(ARENAS).length >= 14); assert.ok(D.species.filter((s) => s.temper === 'boss').length >= 15);
  const mounts = D.species.filter((s) => ['mount', 'fly'].includes(s.role) && s.scale >= 1.5).length, cars = D.parts.filter((p) => p.props.role === 'ride').length; assert.ok(mounts + cars + 6 >= 20, `${mounts} mounts, ${cars} vehicles`);
});
test('the engine finds nothing wrong with the tables', async () => { const W = await world(1); assert.equal(W.E.text(8), ''); });
test('every item can be got, made or found', () => {
  const have = new Set(['dew', 'coin']); const take = (l) => l.forEach((h) => have.add(h.id ?? h));
  D.nodes.forEach((n) => take(n.drops)); D.species.forEach((s) => take(s.drops)); D.places.forEach((p) => take(p.gift)); D.quests.forEach((q) => take(q.gift)); D.folk.filter(Boolean).forEach((f) => take(f.sells));
  take(['fiber', 'berry', 'tomato', 'carrot', 'greens', 'pumpkin_c', 'fungus', 'petal', 'twig', 'moss', 'honey', 'wax', 'sap', 'sand', 'grit', 'pebble', 'flint', 'clay']);
  const built = new Set(['hand']);
  for (let more = true; more;) { more = false; for (const p of D.parts) if (p.props.station && !built.has(p.props.station) && p.cost.every((c) => have.has(c.id))) { built.add(p.props.station); more = true; } for (const r of D.recipes) if (!have.has(r.id) && built.has(r.station) && r.needs.every((c) => have.has(c.id))) { have.add(r.id); more = true; } }
  assert.deepEqual(D.items.filter((i) => i && !have.has(i.id)).map((i) => i.id), []); assert.deepEqual(D.recipes.filter((r) => !built.has(r.station)).map((r) => r.id), []);
  assert.deepEqual(D.parts.filter((p) => !p.cost.every((c) => have.has(c.id))).map((p) => p.id), []);
});
test('no recipe turns a profit from nothing', () => { for (const r of D.recipes) for (const s of D.recipes) if (r !== s && r.needs.length === 1 && s.needs.length === 1 && r.needs[0].id === s.id && s.needs[0].id === r.id) assert.ok((r.n / r.needs[0].n) * (s.n / s.needs[0].n) <= 1, `${r.id} and ${s.id} make each other`); });
