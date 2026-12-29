// Drives the real game without a page around it: node tools/play.mjs <script.js>. The script gets { p, snap, play, cmd, text }.
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = new URL('../dist/', import.meta.url).pathname, type = { html: 'text/html', js: 'text/javascript', json: 'application/json', wasm: 'application/wasm', webp: 'image/webp', txt: 'text/plain', css: 'text/css', svg: 'image/svg+xml' };
export const serve = () => http.createServer((q, w) => { let f = root + decodeURIComponent(q.url.split('?')[0]); if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f += '/index.html'; if (!fs.existsSync(f)) { w.statusCode = 404; return w.end(); } w.setHeader('content-type', type[f.split('.').pop()] || 'application/octet-stream'); w.end(fs.readFileSync(f)); }).listen(0);
export const ARGS = ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
const s = serve(), page = process.argv[3] ?? 'play/look.html';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: true, args: ARGS });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('console', (m) => console.log(m.text().slice(0, 1500))); p.on('pageerror', (e) => console.log('ERR', e.stack?.slice(0, 1500)));
await p.goto(`http://localhost:${s.address().port}/${page}`); if (page.includes('look')) await p.waitForFunction("document.title==='ready'||document.title==='failed'", null, { timeout: 60000 });
fs.mkdirSync('.work/shots', { recursive: true });
const snap = (n) => p.screenshot({ path: `.work/shots/${n}.png` });
const play = (o, n = 60, d = false) => p.evaluate(([o, n, d]) => window.play({ ...o, buttons: o.tap ? (k) => (k % (o.every ?? 30) < 6 ? o.tap : 0) | (o.buttons ?? 0) : o.buttons }, n, d), [o, n, d]);
const cmd = (...a) => p.evaluate((a) => E.cmd(...a), a), text = (w) => p.evaluate((w) => E.text(w), w);
try { await (await import(path.resolve(process.argv[2]))).default({ p, snap, play, cmd, text, b }); } catch (e) { console.log('SCRIPT', e.message.slice(0, 1200)); }
await b.close(); s.close();
