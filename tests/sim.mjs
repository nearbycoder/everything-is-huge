// The whole game without a screen: the same engine, the same tables, stepped as fast as the processor allows.
import { existsSync, readFileSync } from 'node:fs';
import { BTN, TABLES, loadEngine } from '../web/engine.js';
import { readTables } from '../web/data.js';
const at = (p) => new URL(`../${p}`, import.meta.url), wasm = readFileSync(at(existsSync(at('.work/huge.wasm')) ? '.work/huge.wasm' : 'dist/play/huge.wasm'));
export const manifest = JSON.parse(readFileSync(at(existsSync(at('.work/forge/manifest.json')) ? '.work/forge/manifest.json' : 'assets/built/manifest.json'), 'utf8'));
export const tables = Object.fromEntries([...TABLES, 'folk'].map((t) => [t, readFileSync(at(`content/${t}.txt`), 'utf8')])); export const D = readTables(tables); export { BTN };

/** A fresh world. mode: 0 story, 1 survival, 2 creative, 3 hardcore, 4 expedition, 5 trial, 6 settlement */
export async function world(mode = 1, seed = 1) {
  const E = await loadEngine(wasm, manifest, tables); E.build(); E.cmd(16, mode, 0, seed); const W = { E, log: [], D };
  /** Plays n frames at sixty a second. Any control may be a function of the frame number. */
  W.play = (n, o = {}) => { const v = (x, k, d = 0) => (typeof x === 'function' ? x(k) : x ?? d); for (let k = 0; k < n; k++) { const i = E.input; i.fill(0); i[0] = 1 / 60; i[1] = 1.7; i[2] = 1; i[3] = v(o.mx, k); i[4] = v(o.my, k); i[5] = v(o.lx, k); i[6] = v(o.ly, k); i[7] = v(o.buttons, k); i[17] = v(o.hour, k, -1); E.frame(); const t = E.text(0); if (t) W.log.push(...t.split('\n').filter(Boolean)); if (o.until?.(W)) return k; } return n; };
  const H = () => E.hud(); Object.defineProperties(W, { hp: { get: () => H()[0] }, pos: { get: () => [...H().slice(10, 13)] }, zone: { get: () => H()[14] }, state: { get: () => H()[15] }, H: { get: H }, bag: { get: () => JSON.parse(E.text(1)) }, tale: { get: () => JSON.parse(E.text(5)) }, friends: { get: () => JSON.parse(E.text(4)) } });
  W.give = (id, n = 1) => E.cmd(22, D.items.by[id].i, n, 77); W.spawn = (id, tame = 0) => E.cmd(21, D.species.by[id].i, tame, 77); W.go = (x, y, z, wait = 40) => { E.cmd(26, Math.round(x), Math.round(y), Math.round(z)); W.play(wait); };
  W.place = (id, wait) => { const p = D.places.by[id]; W.go(p.x, p.y === 0 ? 12 : p.y + 3, p.z, wait); }; W.has = (id) => { let n = 0; for (const s of W.bag.bag) if (s && s[0] === D.items.by[id].i) n += s[1]; return n; };
  W.hold = (id) => { const k = W.bag.bag.findIndex((s) => s && s[0] === D.items.by[id].i); if (k < 0) throw new Error(`not carrying ${id}`); if (k > 7) { E.cmd(2, k, 0); E.cmd(1, 0); } else E.cmd(1, k); }; W.saw = (start) => W.log.some((l) => l.startsWith(start)); W.tap = (b, every = 30) => (k) => (k % every < 5 ? b : 0);
  W.craft = (id, n = 1) => { for (const r of D.recipes.filter((r) => r.id === id)) if (E.cmd(4, r.i, n)) return true; return false; }; W.build = (id) => { E.cmd(5, D.parts.by[id].i); W.play(2); const ok = E.cmd(7); E.cmd(5, -1); return ok; };
  return W;
}
