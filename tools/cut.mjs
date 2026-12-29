// Cuts the recorded shots into the trailer, and into the clips and pictures the website uses.
//   node tools/cut.mjs clips     site/media/*.mp4 and *.jpg
//   node tools/cut.mjs trailer   site/media/trailer.mp4, with its captions and a soundtrack played by the game's own audio code
import { build } from 'esbuild'; import { spawn } from 'node:child_process'; import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import { chrome } from './serve.mjs';
const S = '.work/film/shots', OUT = 'site/media', TMP = '.work/film/cut', FPS = 30; for (const d of [OUT, TMP]) mkdirSync(d, { recursive: true });
const ff = (...a) => new Promise((ok, no) => { const p = spawn('ffmpeg', ['-v', 'error', '-y', '-threads', '4', ...a.map(String)], { stdio: ['ignore', 'inherit', 'inherit'] }); p.on('close', (c) => (c ? no(new Error(`ffmpeg ${a.join(' ')}`)) : ok())); });
/** Three at a time, so that the computer stays usable. */
const pool = async (jobs) => { const q = [...jobs]; await Promise.all([1, 2, 3].map(async () => { for (let j; (j = q.shift());) await j(); })); };
const x264 = (crf, ...more) => ['-c:v', 'libx264', '-preset', 'slow', '-crf', crf, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', ...more];

// name: [where it starts, how long, width, crf]. Loops fade into their own beginning.
const LOOPS = { climb: [1.0, 3.2], ride: [0.3, 3.1], fly: [0.2, 3.2], widow: [0, 2.6] };
const STILLS = { s_house: ['house', 4.4], s_widow: ['widow', 0.26], s_kitchen: ['kitchen', 1.1], s_glide: ['glide', 2.6], s_ride: ['ride', 3.2], s_queen: ['queen', 0.75], s_camp: ['night', 1.9], s_oak: ['oak', 2.5], s_attic: ['attic', 0.9], s_digger: ['digger', 1.7], s_storm: ['storm', 2.4], s_mower: ['mower', 1.7] };
async function clips() {
  const jobs = [];
  for (const [n, [at, len]] of Object.entries(LOOPS)) {
    const x = 0.4, src = `${S}/${n}.mp4`;
    jobs.push(() => ff('-ss', at, '-t', len, '-i', src, '-filter_complex', `[0]scale=1280:-2,split[a][b];[a]trim=0:${x},setpts=PTS-STARTPTS[h];[b]trim=${x},setpts=PTS-STARTPTS[t];[t][h]xfade=duration=${x}:offset=${(len - 2 * x).toFixed(3)}`, '-an', ...x264(27), `${OUT}/${n}.mp4`));
    jobs.push(() => ff('-ss', at + x, '-i', src, '-frames:v', 1, '-vf', 'scale=1280:-2', '-q:v', 4, `${OUT}/${n}.jpg`));
  }
  // The slider pulls this one about, so it needs plenty of places to land.
  jobs.push(() => ff('-i', `${S}/build.mp4`, '-vf', 'scale=1280:-2', '-an', ...x264(27, '-g', 4, '-bf', 0), `${OUT}/build.mp4`), () => ff('-ss', 5.3, '-i', `${S}/build.mp4`, '-frames:v', 1, '-vf', 'scale=1280:-2', '-q:v', 4, `${OUT}/build.jpg`));
  for (const [n, [s, t]] of Object.entries(STILLS)) jobs.push(() => ff('-ss', t, '-i', `${S}/${s}.mp4`, '-frames:v', 1, '-vf', 'scale=1600:-2', '-q:v', 3, `${OUT}/${n}.jpg`));
  jobs.push(() => ff('-i', '.work/film/key/f395.png', '-q:v', 3, `${OUT}/keyart.jpg`));
  if (existsSync('.work/film/opening.mp4')) jobs.push(() => ff('-i', '.work/film/opening.mp4', '-an', ...x264(24), `${OUT}/opening.mp4`), () => ff('-sseof', '-0.1', '-i', '.work/film/opening.mp4', '-frames:v', 1, '-q:v', 3, `${OUT}/opening.jpg`));
  await pool(jobs);
  const { p, done } = await studio(1200, 630); await p.setContent(`${style()}<style>body{background:url(${img(`${OUT}/keyart.jpg`)}) 50% 60%/cover}h1{position:absolute;left:52px;top:46px;font-size:112px;color:#fbf5e4;text-shadow:0 5px 0 #221c14,0 0 60px #0006}</style><h1>Everything<br>is huge</h1><div class="lab red" style="left:56px;bottom:48px;font-size:34px">Play free in your browser</div>`); await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: `${OUT}/card.jpg`, type: 'jpeg', quality: 88 }); await done();
}

// The edit: shot, in point, length, then what is written on it and any sounds that were not in the shot.
const lab = (t, a = 0.25, b = 99, c = 'red') => ({ k: 'lab', t, a, b, c }), said = (t, a = 0.2) => ({ k: 'said', t, a, b: 99 });
const EDIT = [
  { shot: 'opening', in: 0, len: 7.0, text: [{ k: 'ad', t: ['House-sitter wanted', 'Quiet home, large garden, weekly pay.'], a: 0.8, b: 3.7 }, { k: 'ad', t: ['Do NOT use the dryer.', ''], a: 4.2, b: 6.7 }], fx: [[0.8, 'open', 60], [4.2, 'open', 60]] },
  { black: true, len: 1.7, text: [{ k: 'mid', t: 'You used the dryer.', a: 0.1, b: 1.6 }], fx: [[0.0, 'thud', 90]] },
  { shot: 'run', in: 1.5, len: 2.6 }, { shot: 'house', in: 0.5, len: 4.1, text: [lab('Everything is huge')] },
  { shot: 'kitchen', in: 0, len: 2.9, text: [lab('One whole house and garden')] }, { shot: 'climb', in: 1.0, len: 2.8, text: [lab('Climb anything')] }, { shot: 'glide', in: 1.2, len: 3.4 },
  { shot: 'chop', in: 0.1, len: 2.2, text: [lab('Make things out of things')] }, { shot: 'build', in: 0, len: 5.2, text: [lab('Build somewhere to live')] },
  { shot: 'ride', in: 0.2, len: 3.0, text: [lab('Make friends')] }, { shot: 'fly', in: 0.2, len: 2.8 },
  { shot: 'storm', in: 0.2, len: 2.9, text: [said('Light rain expected shortly.')], fx: [[0.1, 'dottie', 80], [1.1, 'thunder', 90]] }, { shot: 'mower', in: 0, len: 3.2, text: [said('Robomow is out on the lawn. Please pick up any small objects.')], fx: [[0.1, 'dottie', 80]] },
  { shot: 'oak', in: 1.2, len: 1.4, war: 1, fx: [[0, 'roar', 90]] }, { shot: 'widow', in: 0, len: 2.2, war: 1, text: [lab('Meet the neighbours', 0.2, 99, 'ink')] }, { shot: 'marshal', in: 0.35, len: 1.4, war: 1 }, { shot: 'digger', in: 1.0, len: 1.6, war: 1 }, { shot: 'queen', in: 0, len: 2.2, war: 1 }, { shot: 'lint', in: 0.7, len: 2.4, war: 1 },
  { shot: 'attic', in: 0, len: 2.4 }, { shot: 'night', in: 0, len: 4.2, text: [lab('Go home. Or stay.', 0.5)] },
  { still: '.work/film/key/f395.png', len: 5.2, text: [{ k: 'end', a: 0.25, b: 99 }], fx: [[0.25, 'fanfare', 90]] },
];
const img = (f) => `data:image/${f.endsWith('png') ? 'png' : 'jpeg'};base64,${readFileSync(f).toString('base64')}`, font = (n) => `url(data:font/woff2;base64,${readFileSync(`web/fonts/${n}.woff2`).toString('base64')})`;
const style = () => `<style>@font-face{font-family:B;src:${font('bowlby')}}@font-face{font-family:A;src:${font('atkinson')};font-weight:200 800}@font-face{font-family:D;src:${font('dotgothic')}}*{margin:0;box-sizing:border-box}body{width:100vw;height:100vh;overflow:hidden;font-family:A;color:#221c14}h1{font:400 220px/.88 B}
.lab{position:absolute;font:400 54px/1 B;color:#fff;padding:.42em .7em .38em;letter-spacing:.05em;text-transform:uppercase;text-shadow:0 2px 0 #0005,0 -2px 0 #fff4;box-shadow:inset 0 .12em 0 #ffffff38,inset 0 -.12em 0 #0003,0 8px 26px #0005}.red{background:#d3382b}.ink{background:#221c14}</style>`;
const draw = (c) => style() + ({
  lab: () => `<div class="lab ${c.c}" style="left:96px;bottom:96px">${c.t}</div>`,
  said: () => `<div style="position:absolute;left:50%;top:84px;transform:translateX(-50%);background:#c9d6b4;color:#26301c;font:46px/1.25 D;padding:22px 40px;border:14px solid #fbf5e4;border-radius:22px;box-shadow:inset 0 5px 14px #0004,0 10px 34px #0006;text-align:center;max-width:1500px"><span style="opacity:.6;font-size:30px;display:block">DOTTIE</span>${c.t}</div>`,
  ad: () => `<div style="position:absolute;left:104px;bottom:110px;width:760px;background:#fbf5e4;padding:38px 44px 40px;transform:rotate(-1.6deg);box-shadow:0 14px 44px #0007;border-top:4px solid #221c14;border-bottom:4px solid #221c14"><div style="font:400 66px/1.02 B">${c.t[0]}</div>${c.t[1] ? `<div style="font:500 37px/1.3 A;margin-top:14px">${c.t[1]}</div>` : ''}</div>`,
  mid: () => `<div style="display:grid;place-items:center;height:100vh;font:400 92px/1 B;color:#fbf5e4">${c.t}</div>`,
  end: () => `<h1 style="position:absolute;left:92px;top:84px;color:#fbf5e4;text-shadow:0 9px 0 #221c14,0 0 110px #0007">Everything<br>is huge</h1><div class="lab red" style="left:100px;bottom:170px">Play free in your browser</div><div style="position:absolute;left:102px;bottom:98px;font:700 36px/1 A;color:#fff;text-shadow:0 2px 12px #000">nearbycoder.github.io/everything-is-huge</div>`,
})[c.k]();
async function studio(width, height) { const b = await chrome(), p = await b.newPage({ viewport: { width, height } }); p.on('pageerror', (e) => console.log('ERR', e.message)); return { p, done: () => b.close() }; }

async function trailer() {
  let t = 0; for (const e of EDIT) { e.at = t; e.frames = Math.round(e.len * FPS); t += e.frames / FPS; } const total = t; console.log(`${total.toFixed(1)} s`);
  if (!existsSync('.work/film/opening.mp4')) { console.log('no opening film yet: using the key art'); EDIT[0].still = EDIT.at(-1).still; }
  const { p, done } = await studio(1920, 1080);
  let n = 0; for (const e of EDIT) for (const c of e.text ?? []) { c.png = `${TMP}/card${n++}.png`; await p.setContent(draw(c)); await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: c.png, omitBackground: true }); }
  const parts = EDIT.map((e, i) => async () => {
    const len = e.frames / FPS, src = e.black ? ['-f', 'lavfi', '-i', `color=0x100c08:s=1920x1080:r=${FPS}:d=${len}`] : e.still ? ['-loop', 1, '-framerate', FPS, '-t', len, '-i', e.still] : ['-ss', e.in, '-t', len + 0.1, '-i', e.shot === 'opening' ? '.work/film/opening.mp4' : `${S}/${e.shot}.mp4`];
    let g = `[0]${e.still ? `scale=3840:-1,zoompan=z='1.06-0.0004*on':x='iw/2-iw/zoom/2':y='ih*0.55-ih/zoom*0.55':d=1:s=1920x1080:fps=${FPS}` : `fps=${FPS},scale=1920:1080:flags=lanczos`},setsar=1${i === 0 ? ',fade=in:d=0.8' : ''}${e.still ? `,fade=in:d=0.4,fade=out:st=${len - 0.7}:d=0.7` : ''}[v0]`; const cards = e.text ?? [];
    cards.forEach((c, k) => { const b = Math.min(c.b, len + 1), soft = c.k === 'end' ? 0.5 : 0.14; g += `;[${k + 1}]format=rgba,fade=in:st=${c.a}:d=${soft}:alpha=1${b < len ? `,fade=out:st=${b - 0.2}:d=0.2:alpha=1` : ''}${c.k === 'end' ? `,fade=out:st=${len - 0.7}:d=0.7:alpha=1` : ''}[c${k}];[v${k}][c${k}]overlay=0:'${c.k === 'mid' ? 0 : `26*pow(max(0,1-(t-${c.a})/0.22),2)`}'[v${k + 1}]`; });
    await ff(...src, ...cards.flatMap((c) => ['-loop', 1, '-framerate', FPS, '-t', len, '-i', c.png]), '-filter_complex', g, '-map', `[v${cards.length}]`, '-frames:v', e.frames, '-c:v', 'libx264', '-preset', 'fast', '-crf', 12, '-pix_fmt', 'yuv420p', `${TMP}/p${i}.mp4`);
  });
  const sound = async () => {
    const js = (await build({ entryPoints: ['web/audio.js'], bundle: true, format: 'iife', globalName: 'Sound', write: false })).outputFiles[0].text, sounds = [], mood = [];
    for (const e of EDIT) {
      const f = `${S}/${e.shot}.json`, d = e.shot && existsSync(f) ? JSON.parse(readFileSync(f)) : { sounds: [], mood: [[0, 0, 0, 0, 0.5, 0, 0]] }, a = e.in ?? 0;
      for (const [w, name, v, pan] of d.sounds) if (w >= a && w < a + e.len) sounds.push([e.at + w - a, name, v, pan]);
      for (const [w, name, v] of e.fx ?? []) sounds.push([e.at + w, name, v, 0]);
      const m = d.mood.filter((q) => q[0] >= a - 0.17 && q[0] < a + e.len); for (const q of m.length ? m : [d.mood[0]]) mood.push([e.at + Math.max(0, q[0] - a), ...q.slice(1, 5), e.war ? 1 : 0, q[6]]);
    }
    sounds.sort((a, b) => a[0] - b[0]);
    await p.setContent('<p>'); await p.addScriptTag({ content: js });
    const wav = await p.evaluate(async ([sounds, mood, total]) => {
      const rate = 48000, c = new OfflineAudioContext(2, Math.ceil(total * rate), rate), A = Sound.createAudio(); A.vol.music = 0.95; A.vol.air = 0.6; A.start(c); let s = 0, m = 0, was = 0; const dt = 1 / 30;
      const beat = (t) => { while (m + 1 < mood.length && mood[m + 1][0] <= t) m++; const [, zone, night, rain, windy, boss, speed] = mood[m]; A.mood({ zone, night, rain, windy, boss, speed, dt: t - was, menu: true }); was = t; while (s < sounds.length && sounds[s][0] <= t) { const q = sounds[s++]; A.play(q[1], q[2], q[3]); } };
      const next = (t) => { if (t < total) c.suspend(t).then(() => { beat(t); next(t + dt); c.resume(); }); }; beat(0); next(dt); const out = await c.startRendering();
      const L = out.getChannelData(0), R = out.getChannelData(1), pcm = new Int16Array(L.length * 2); let top = 0; for (let i = 0; i < L.length; i++) top = Math.max(top, Math.abs(L[i]), Math.abs(R[i])); const k = 0.9 / top; for (let i = 0; i < L.length; i++) { const end = Math.min(1, (L.length - i) / rate / 0.9); pcm[i * 2] = L[i] * k * end * 32767; pcm[i * 2 + 1] = R[i] * k * end * 32767; }
      const u = new Uint8Array(pcm.buffer), bits = []; for (let i = 0; i < u.length; i += 32766) bits.push(btoa(String.fromCharCode(...u.subarray(i, i + 32766)))); return bits.join('');
    }, [sounds, mood, total]);
    writeFileSync(`${TMP}/sound.pcm`, Buffer.from(wav, 'base64'));
  };
  await Promise.all([pool(parts), sound()]); await done();
  writeFileSync(`${TMP}/list.txt`, EDIT.map((_, i) => `file 'p${i}.mp4'`).join('\n'));
  await ff('-f', 'concat', '-i', `${TMP}/list.txt`, '-f', 's16le', '-ar', 48000, '-ac', 2, '-i', `${TMP}/sound.pcm`, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', 48000, '-c:a', 'aac', '-b:a', '160k', ...x264(27, '-preset', 'medium', '-maxrate', '3M', '-bufsize', '6M'), '-shortest', `${OUT}/trailer.mp4`);
  await ff('-ss', EDIT.at(-1).at + 2, '-i', `${OUT}/trailer.mp4`, '-frames:v', 1, '-q:v', 3, `${OUT}/trailer.jpg`);
}
await ({ clips, trailer })[process.argv[2]]();
