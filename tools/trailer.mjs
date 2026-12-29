// Films the trailer's shots in the real renderer, one frame at a time, so a slow machine makes the same film as a fast one.
//   node tools/trailer.mjs look run house ...   three stills from each shot, as one sheet per shot in .work/shots/
//   node tools/trailer.mjs film run house ...   records .work/film/shots/<name>.mp4 at 1080p30, with a list of its sounds
import { build } from 'esbuild'; import { spawn } from 'node:child_process'; import { mkdirSync, writeFileSync } from 'node:fs'; import { chrome, serve } from './serve.mjs';
const [mode, ...names] = process.argv.slice(2), film = mode === 'film', dir = '.work/film/shots'; mkdirSync(dir, { recursive: true }); mkdirSync('.work/shots', { recursive: true });
const js = (await build({ entryPoints: ['tools/trailer/shots.js'], bundle: true, format: 'iife', globalName: 'Film', write: false })).outputFiles[0].text;
const s = await serve(), b = await chrome(), size = film ? { width: 1920, height: 1080 } : { width: 960, height: 540 };
const work = [...names], one = async () => { for (let n; (n = work.shift());) {
  const p = await b.newPage({ viewport: size }), bits = []; p.on('pageerror', (e) => console.log(n, 'ERR', e.message)); p.on('console', (m) => m.type() === 'error' && console.log(n, m.text().slice(0, 300)));
  await p.goto(`${s.url}play/look.html`); await p.waitForFunction("document.title==='ready'||document.title==='failed'", null, { timeout: 90000 });
  let ff; if (film) ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-pix_fmt', 'yuv420p', `${dir}/${n}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
  await p.exposeFunction('take', async (f, of) => { if (!film && ![Math.floor(of * 0.08), of >> 1, Math.floor(of * 0.94)].includes(f)) return; const im = await p.screenshot({ type: 'jpeg', quality: film ? 96 : 88 }); if (!film) { bits.push(im); return; } if (!ff.stdin.write(im)) await new Promise((r) => ff.stdin.once('drain', r)); });
  await p.addScriptTag({ content: js }); const t = Date.now();
  try { const out = await p.evaluate(async ([n, film]) => { const show = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); const F = await Film.rig({ E, R, canvas: document.getElementById('c'), wanted: (f, of) => film || [Math.floor(of * 0.08), of >> 1, Math.floor(of * 0.94)].includes(f), take: async (f, of) => { await show(); await window.take(f, of); } }); await F.shots[n](); return F.out; }, [n, film]);
    if (film) { ff.stdin.end(); await new Promise((r) => ff.on('close', r)); writeFileSync(`${dir}/${n}.json`, JSON.stringify(out)); }
    else { await p.setViewportSize({ width: 1920, height: 360 }); await p.setContent(`<body style="margin:0;display:flex">${bits.map((x) => `<img width=640 src="data:image/jpeg;base64,${x.toString('base64')}">`).join('')}`); await p.screenshot({ path: `.work/shots/t_${n}.png` }); }
    console.log(n, `${out.t.toFixed(1)} s of film in ${((Date.now() - t) / 1000).toFixed(0)} s, ${out.sounds.length} sounds`); } catch (e) { console.log(n, 'FAILED', e.message.slice(0, 600)); }
  await p.close();
} };
await Promise.all([one(), one(), one()]); await b.close(); s.close();
