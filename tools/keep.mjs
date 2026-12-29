// Copies what the forge made into assets/built/, which is what everybody else builds from.
import { mkdirSync, readFileSync, readdirSync, copyFileSync, writeFileSync } from 'node:fs'; import { gzipSync } from 'node:zlib';
process.chdir(new URL('..', import.meta.url).pathname); const from = '.work/forge', to = 'assets/built'; mkdirSync(to, { recursive: true }); let n = 0;
for (const f of readdirSync(from)) {
  if (f.endsWith('.webp') || f === 'manifest.json') copyFileSync(`${from}/${f}`, `${to}/${f}`);
  else if (f.endsWith('.glb')) writeFileSync(`${to}/${f}.gz`, gzipSync(readFileSync(`${from}/${f}`), { level: 9 })); else continue;
  n++;
}
console.log(`kept ${n} files in ${to}`);
