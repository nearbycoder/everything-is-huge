// A tiny file server for dist/, and the one place that knows how to start a browser with WebGPU.
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(new URL('../dist/', import.meta.url).pathname), type = { html: 'text/html', js: 'text/javascript', json: 'application/json', wasm: 'application/wasm', webp: 'image/webp', txt: 'text/plain', css: 'text/css', svg: 'image/svg+xml', jpg: 'image/jpeg', woff2: 'font/woff2', mp4: 'video/mp4', webm: 'video/webm', xml: 'text/xml', webmanifest: 'application/manifest+json', png: 'image/png' };
/** `under` serves everything below a path, the way GitHub Pages does. */
export const serve = (port = 0, under = '') => new Promise((yes) => { const s = http.createServer((q, w) => {
  let u = decodeURIComponent(q.url.split('?')[0]); if (!u.startsWith(under)) { w.statusCode = 404; return w.end(); } let f = path.join(root, u.slice(under.length)); if (!f.startsWith(root)) { w.statusCode = 403; return w.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) { if (!u.endsWith('/')) { w.writeHead(301, { location: `${u}/` }); return w.end(); } f = path.join(f, 'index.html'); } if (!fs.existsSync(f)) { w.statusCode = 404; f = path.join(root, '404.html'); if (!fs.existsSync(f)) return w.end(); }
  const size = fs.statSync(f).size, r = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range ?? ''), head = { 'content-type': type[f.split('.').pop()] ?? 'application/octet-stream', 'accept-ranges': 'bytes' };
  if (r) { const a = +r[1], b = r[2] ? +r[2] : size - 1; w.writeHead(206, { ...head, 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': b - a + 1 }); fs.createReadStream(f, { start: a, end: b }).pipe(w); } else { w.writeHead(w.statusCode, { ...head, 'content-length': size }); fs.createReadStream(f).pipe(w); }
}).listen(port, '127.0.0.1', () => { s.url = `http://localhost:${s.address().port}${under}/`; yes(s); }); });
const soft = !!process.env.SOFT;
// SOFT=1 uses the software renderer inside Chrome. SOFT=mesa uses the system's, which is steadier on a build server.
export const ARGS = ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', ...(soft ? ['--disable-gpu-watchdog'] : []), ...(process.env.SOFT === '1' ? ['--use-webgpu-adapter=swiftshader', '--use-vulkan=swiftshader', '--enable-unsafe-swiftshader'] : [])];
export const chrome = (o = {}) => chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), headless: true, args: ARGS, ...o });
if (process.argv[1] === new URL(import.meta.url).pathname) { const s = await serve(+(process.argv[2] ?? 8080)); console.log(s.url); }
