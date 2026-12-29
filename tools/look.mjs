// Takes pictures of the world from given places: node tools/look.mjs name x y z yaw pitch hour [more...]
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs';
const root = new URL('../dist/', import.meta.url).pathname, type = { html: 'text/html', js: 'text/javascript', json: 'application/json', wasm: 'application/wasm', webp: 'image/webp' };
const s = http.createServer((q, w) => { const f = root + decodeURIComponent(q.url.split('?')[0]); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { w.statusCode = 404; return w.end(); } w.setHeader('content-type', type[f.split('.').pop()] || 'application/octet-stream'); w.end(fs.readFileSync(f)); }).listen(0);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: true, args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('console', (m) => console.log(m.text())); p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto(`http://localhost:${s.address().port}/play/look.html`); await p.waitForFunction("document.title==='ready'||document.title==='failed'", null, { timeout: 45000 });
const a = process.argv.slice(2);
// Or a contact sheet of models: node tools/look.mjs sheet out size yaw cols name...
if (a[0] === 'sheet') { const u = await p.evaluate((v) => sheet(v.slice(5), +v[2], +v[3], +v[4]), a); fs.writeFileSync(`.work/shots/${a[1]}.webp`, Buffer.from(u.split(',')[1], 'base64')); a.length = 0; }
for (let i = 0; i + 6 < a.length && (await p.title()) === 'ready'; i += 7) { console.log(a[i], JSON.stringify(await p.evaluate((v) => shot(...v), a.slice(i + 1, i + 7).map(Number)))); await p.screenshot({ path: `.work/shots/${a[i]}.png` }); }
await b.close(); s.close();
