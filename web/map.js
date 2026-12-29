// The tape measure across the top of the screen, and the map.
import { ZONES } from './data.js';
const TAU = Math.PI * 2, WORLD = { x: -620, z: -960, w: 1720, d: 1660 };
const feet = (d) => (d < 24 ? `${Math.round(d)} in` : `${Math.round(d / 12)} ft`);

/** A steel tape that slides as you turn, with the way to the current job marked on it. */
export function drawTape(c, H, goal, mates) {
  const s = Math.min(2, devicePixelRatio), w = c.clientWidth, h = c.clientHeight; if (!w) return; if (c.width !== (w * s | 0)) { c.width = w * s; c.height = h * s; }
  const g = c.getContext('2d'); g.setTransform(s, 0, 0, s, 0, 0); g.fillStyle = '#ffc91c'; g.fillRect(0, 0, w, h);
  const head = -H[13] / TAU * 360, per = w / 150, mid = w / 2; g.fillStyle = g.strokeStyle = '#221c14'; g.textAlign = 'center'; g.lineWidth = 1;
  g.beginPath(); for (let d = Math.ceil((head - 76) / 3) * 3; d < head + 76; d += 3) { const x = mid + (d - head) * per, k = ((d % 45) + 45) % 45 === 0 ? 0.46 : ((d % 15) + 15) % 15 === 0 ? 0.34 : 0.2; g.moveTo(x, 0); g.lineTo(x, h * k); } g.stroke();
  g.font = `400 ${h * 0.4}px Bowlby`; for (const [n, d] of [['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315]]) { const q = ((d - head + 540) % 360 + 360) % 360 - 180; if (Math.abs(q) < 74) { g.fillStyle = n === 'N' ? '#d3382b' : '#221c14'; g.fillText(n, mid + q * per, h * 0.9); } }
  const mark = (x, z, colour, text) => { const dx = x - H[10], dz = z - H[12], far = Math.hypot(dx, dz), b = Math.atan2(dx, -dz) / TAU * 360, q = Math.max(-68, Math.min(68, ((b - head + 540) % 360 + 360) % 360 - 180)), px = mid + q * per; g.fillStyle = colour; g.beginPath(); g.moveTo(px - 8, 0); g.lineTo(px + 8, 0); g.lineTo(px, 13); g.fill(); if (text) { g.font = `700 ${h * 0.31}px Atkinson`; const t = feet(far), tw = g.measureText(t).width + 8; g.fillRect(px - tw / 2, h * 0.52, tw, h * 0.42); g.fillStyle = '#fff'; g.fillText(t, px, h * 0.84); } };
  for (const m of mates) mark(m.x, m.z, '#1c5fae'); if (goal) mark(goal.x, goal.z, '#d3382b', true);
  g.strokeStyle = '#d3382b'; g.lineWidth = 2; g.beginPath(); g.moveTo(mid, h * 0.48); g.lineTo(mid, h); g.globalAlpha = 0.4; g.stroke(); g.globalAlpha = 1;
}

let paper;
/** The ground as a printed plan: colour from what covers it, shading from its slope, and the house as an architect would draw it. */
export function plan(land) {
  const c = new OffscreenCanvas(land.w, land.h), g = c.getContext('2d'), im = g.createImageData(land.w, land.h), d = im.data, H = land.heights, S = land.splat;
  for (let i = 0, n = land.w * land.h; i < n; i++) {
    const x = i % land.w, a = S[i * 4] / 255, b = S[i * 4 + 1] / 255, st = S[i * 4 + 2] / 255, m = S[i * 4 + 3] / 255, soil = Math.max(0, 1 - a - b - st - m);
    const sl = x > 0 && i >= land.w ? (H[i] - H[i - 1]) + (H[i] - H[i - land.w]) : 0, k = Math.max(0.62, Math.min(1.25, 1 + sl * 0.12)), step = Math.floor((H[i] + 60) / 6) !== Math.floor(((H[i - 1] ?? H[i]) + 60) / 6) ? 0.9 : 1;
    const f = (l, s, t, u, v) => (l * a + s * b + t * st + u * m + v * soil) * k * step; d[i * 4] = f(172, 236, 206, 132, 176); d[i * 4 + 1] = f(204, 214, 202, 104, 142); d[i * 4 + 2] = f(118, 158, 190, 80, 104); d[i * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0); const X = (x) => (x - land.x) / land.step, Z = (z) => (z - land.z) / land.step, box = (x0, z0, x1, z1, fill, line) => { g.fillStyle = fill; g.fillRect(X(x0), Z(z0), X(x1) - X(x0), Z(z1) - Z(z0)); if (line) { g.strokeStyle = line; g.lineWidth = 2; g.strokeRect(X(x0), Z(z0), X(x1) - X(x0), Z(z1) - Z(z0)); } };
  g.fillStyle = '#7db4d8'; g.beginPath(); g.ellipse(X(-40), Z(300), 46, 38, 0, 0, TAU); g.fill(); box(170, 110, 430, 270, '#5fb3dc', '#e8e2d2');
  box(-150, -60, 150, 60, '#c89a68', '#7a5836'); for (let x = -140; x < 150; x += 12) { g.strokeStyle = 'rgb(90 60 30 / .35)'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(X(x), Z(-60)); g.lineTo(X(x), Z(60)); g.stroke(); }
  box(-260, -420, 240, -60, '#f6efdc', '#221c14'); for (const r of [[-254, -240, -3, -66], [3, -300, 234, -66], [-107, -414, 0, -258], [-254, -414, -110, -258], [3, -414, 234, -306]]) box(...r, '#fffaf0', '#221c14'); box(240, -420, 480, -80, '#dcd8cc', '#221c14');
  g.fillStyle = 'rgb(70 110 50 / .55)'; g.beginPath(); g.arc(X(-60), Z(555), 72, 0, TAU); g.fill(); g.fillStyle = '#6b4a2c'; g.beginPath(); g.arc(X(-60), Z(555), 12, 0, TAU); g.fill();
  return c;
}
const NAMES = [['Kitchen', -128, -150], ['Living room', 118, -190], ['Hall', -53, -336], ['Bathroom', -182, -336], ['Playroom', 118, -360], ['Garage', 360, -250], ['Deck', 0, 6], ['Pool', 300, 190], ['Lake Puddle', -40, 300], ['Allotments', -380, 200], ['The Oak', -60, 520], ['The Beach', 210, 510], ['The Heap', -470, 600], ['The Hill', -250, 470], ['The Lawn', -160, 170], ['Next door', 800, 280], ['Front lawn', -200, -540], ['Storm drain', 0, -725]];
const LOOK = { place: '#221c14', beacon: '#7a3fb0', bed: '#2d7a45', ride: '#1c5fae', boss: '#d3382b', mower: '#e08a24' };

/** Draws the map into a card and lets it be dragged about. `picked` hears about marks that are clicked. */
export function drawMap(c, G, marks, goal, picked) {
  paper ??= plan(G.land); const V = (G.mapView ??= { x: G.H[10], z: G.H[12], k: 0.9 }); let drag = null;
  const draw = () => {
    if (!c.isConnected) return; const s = Math.min(2, devicePixelRatio), w = c.clientWidth, h = c.clientHeight; c.width = w * s; c.height = h * s; const g = c.getContext('2d'); g.setTransform(s, 0, 0, s, 0, 0); const X = (x) => w / 2 + (x - V.x) * V.k, Z = (z) => h / 2 + (z - V.z) * V.k;
    g.fillStyle = '#9db47c'; g.fillRect(0, 0, w, h); g.imageSmoothingQuality = 'high'; g.drawImage(paper, X(WORLD.x), Z(WORLD.z), WORLD.w * V.k, WORLD.d * V.k);
    g.textAlign = 'center'; g.font = `400 ${Math.max(11, 13 * Math.sqrt(V.k))}px Bowlby`; g.fillStyle = 'rgb(34 28 20 / .62)'; for (const [n, x, z] of NAMES) g.fillText(n, X(x), Z(z));
    c.hits = []; for (const m of marks) { const x = X(m[1]), z = Z(m[2]); if (x < 0 || z < 0 || x > w || z > h) continue; const p = m[0] === 'place' ? G.D.places[m[4]] : null, r = m[0] === 'place' ? (p.kind === 'visit' ? 4 : 6) : 8; g.fillStyle = p?.kind === 'chest' ? '#e0a010' : p?.kind === 'talk' ? '#2d7a45' : p?.kind === 'guard' ? '#d3382b' : LOOK[m[0]]; g.strokeStyle = '#fbf5e4'; g.lineWidth = 2; g.beginPath(); if (m[0] === 'place') g.arc(x, z, r, 0, TAU); else g.rect(x - r, z - r, r * 2, r * 2); g.fill(); g.stroke(); c.hits.push([x, z, m]); if (V.k > 1.5 && p) { g.font = '600 12px Atkinson'; g.fillStyle = '#221c14'; g.fillText(p.name, x, z - 9); } }
    if (goal) { const x = X(goal.x), z = Z(goal.z); g.strokeStyle = '#d3382b'; g.lineWidth = 3; g.beginPath(); g.arc(x, z, 15, 0, TAU); g.stroke(); }
    for (const m of G.mates?.() ?? []) { g.fillStyle = '#1c5fae'; g.beginPath(); g.arc(X(m.x), Z(m.z), 7, 0, TAU); g.fill(); }
    g.save(); g.translate(X(G.H[10]), Z(G.H[12])); g.rotate(-G.H[13]); g.fillStyle = '#d3382b'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 9); g.lineTo(0, 4); g.lineTo(-9, 9); g.closePath(); g.fill(); g.stroke(); g.restore();
  };
  c.onpointerdown = (e) => { drag = { x: e.offsetX, y: e.offsetY, d: 0 }; c.setPointerCapture(e.pointerId); }; c.onpointermove = (e) => { if (!drag) return; V.x -= (e.offsetX - drag.x) / V.k; V.z -= (e.offsetY - drag.y) / V.k; drag.d += Math.abs(e.offsetX - drag.x) + Math.abs(e.offsetY - drag.y); drag.x = e.offsetX; drag.y = e.offsetY; draw(); };
  c.onpointerup = (e) => { if (drag?.d < 6) { let best = null, far = 22; for (const [x, z, m] of c.hits) { const d = Math.hypot(x - e.offsetX, z - e.offsetY); if (d < far) { far = d; best = m; } } picked(best); } drag = null; };
  c.onwheel = (e) => { e.preventDefault(); const k = Math.max(0.35, Math.min(5, V.k * (e.deltaY < 0 ? 1.18 : 0.85))), x = V.x + (e.offsetX - c.clientWidth / 2) / V.k, z = V.z + (e.offsetY - c.clientHeight / 2) / V.k; V.x = x - (e.offsetX - c.clientWidth / 2) / k; V.z = z - (e.offsetY - c.clientHeight / 2) / k; V.k = k; draw(); };
  draw();
}
