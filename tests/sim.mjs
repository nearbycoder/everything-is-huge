// The whole game without a screen: the same engine, the same tables, stepped as fast as the processor allows.
import { existsSync, readFileSync } from 'node:fs';
import { TABLES, loadEngine } from '../web/engine.js';
import { readTables } from '../web/data.js'; import { BTN, hands } from './hands.mjs';
const at = (p) => new URL(`../${p}`, import.meta.url), wasm = readFileSync(at(existsSync(at('.work/huge.wasm')) ? '.work/huge.wasm' : 'dist/play/huge.wasm'));
export const manifest = JSON.parse(readFileSync(at(existsSync(at('.work/forge/manifest.json')) ? '.work/forge/manifest.json' : 'assets/built/manifest.json'), 'utf8'));
export const tables = Object.fromEntries([...TABLES, 'folk'].map((t) => [t, readFileSync(at(`content/${t}.txt`), 'utf8')])); export const D = readTables(tables); export { BTN };

/** A fresh world. mode: 0 story, 1 survival, 2 creative, 3 hardcore, 4 expedition, 5 trial, 6 settlement */
export async function world(mode = 1, seed = 1) {
  const E = await loadEngine(wasm, manifest, tables); E.build(); E.cmd(16, mode, 0, seed); return hands(E, D);
}

/** A world where the story has got as far as the quest `id`. */
export async function upTo(id, seed = 1) {
  const W = await world(0, seed); W.play(5); const story = D.quests.filter((q) => q.who === 99), k = story.findIndex((q) => q.id === id);
  const save = W.E.text(3).split('\n').filter((l) => !/^(open|done)\|/.test(l)).join('\n'); W.E.load(`${save}\n${story.slice(0, k).map((q) => `done|${q.id}`).join('\n')}\nopen|${id}|0\n`); W.play(5); return W;
}
