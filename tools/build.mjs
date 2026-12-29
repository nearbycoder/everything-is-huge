// Builds everything into dist/: the Blood engine, the game at /play/ and the website at /.
// --quick skips compressing assets that have not changed.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { gzipSync } from 'node:zlib';
process.chdir(new URL('..', import.meta.url).pathname);
const env = { ...process.env, PATH: `${homedir()}/.blood/bin:${process.env.PATH}` };
for (const d of ['.work', 'dist/play/assets']) mkdirSync(d, { recursive: true });
execFileSync('blood', ['build', 'game', '--target', 'wasm32-unknown-unknown', '--emit', 'cdylib', '-o', '.work/huge.wasm'], { stdio: ['ignore', 'ignore', 'inherit'], env });
cpSync('.work/huge.wasm', 'dist/play/huge.wasm');
const src = existsSync('.work/forge/manifest.json') ? '.work/forge' : 'assets/built';
for (const f of readdirSync(src)) {
  const from = `${src}/${f}`;
  if (f.endsWith('.webp') || f.endsWith('.json') || f.endsWith('.gz')) { cpSync(from, `dist/play/assets/${f}`); continue; }
  if (!f.endsWith('.glb')) continue;
  const to = `dist/play/assets/${f}.gz`;
  if (!existsSync(to) || statSync(to).mtimeMs < statSync(from).mtimeMs) writeFileSync(to, gzipSync(readFileSync(from), { level: 9 }));
}
cpSync('web', 'dist/play', { recursive: true });
cpSync('content', 'dist/play/content', { recursive: true });
const kb = (f) => `${(statSync(f).size / 1024).toFixed(0)} KB`;
console.log(`engine ${kb('dist/play/huge.wasm')} (${(gzipSync(readFileSync('dist/play/huge.wasm')).length / 1024).toFixed(0)} KB gzipped)`);
