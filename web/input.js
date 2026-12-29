// Keyboard, mouse, gamepad and touch, all turned into the same handful of numbers.
import { BTN } from './engine.js';
export const DEFAULT_KEYS = { forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', sprint: 'ShiftLeft', crouch: 'KeyC', use: 'KeyE', hook: 'KeyQ', dodge: 'KeyF', zoom: 'KeyZ', bag: 'Tab', craft: 'KeyV', build: 'KeyB', map: 'KeyM', jobs: 'KeyJ', friends: 'KeyK', guide: 'KeyL', drop: 'KeyG', rotate: 'KeyR', remove: 'KeyX', chat: 'KeyT', photo: 'KeyP' };
export const KEY_NAMES = { forward: 'Forward', back: 'Back', left: 'Left', right: 'Right', jump: 'Jump, glide', sprint: 'Sprint', crouch: 'Crouch, slide', use: 'Use, take, ride', hook: 'Grapple', dodge: 'Dodge', zoom: 'Spyglass', bag: 'Bag', craft: 'Craft', build: 'Build', map: 'Map', jobs: 'Jobs', friends: 'Friends', guide: 'Field guide', drop: 'Drop', rotate: 'Turn piece', remove: 'Take apart', chat: 'Say something', photo: 'Photo mode' };
export const keyLabel = (c) => c.replace(/^Key|^Digit/, '').replace('ShiftLeft', 'Shift').replace('ControlLeft', 'Ctrl').replace('AltLeft', 'Alt').replace('Arrow', '');
const PAD = { 0: 'jump', 1: 'dodge', 2: 'use', 3: 'build', 10: 'sprint', 11: 'crouch' };

export function createInput(canvas, settings, on) {
  const down = new Set(), mouse = new Set(); let lx = 0, ly = 0, scroll = 0, padWas = [], touch = null, sprintLock = false;
  const I = { locked: false, device: 'keys', enabled: true };
  const name = (code) => Object.keys(settings.keys).find((k) => settings.keys[k] === code);
  const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName ?? '');
  addEventListener('keydown', (e) => {
    if (typing(e)) return;
    if (I.rebind) { e.preventDefault(); const f = I.rebind; I.rebind = null; f(e.code === 'Escape' ? null : e.code); return; }
    I.device = 'keys'; const k = name(e.code);
    if (e.code === 'Tab' || (k && I.playing()) || e.code === 'AltLeft') e.preventDefault();
    if (e.repeat) return; down.add(e.code);
    if (e.code === 'Escape') on('escape'); else if (e.code === 'Enter') on('enter'); else if (/^Digit[1-8]$/.test(e.code)) on('hot', +e.code[5] - 1); else if (k) on(k);
  });
  addEventListener('keyup', (e) => down.delete(e.code)); addEventListener('blur', () => { down.clear(); mouse.clear(); on('blur'); });
  canvas.addEventListener('mousedown', (e) => { I.device = 'keys'; if (!I.playing()) return; if (!I.locked) { I.lock(); return; } mouse.add(e.button); on(e.button === 0 ? 'click' : e.button === 2 ? 'click2' : 'click3'); });
  addEventListener('mouseup', (e) => mouse.delete(e.button)); canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('mousemove', (e) => { if (I.locked) { lx += e.movementX * 0.0022 * settings.look; ly += e.movementY * 0.0022 * settings.look * (settings.invert ? -1 : 1); } });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); scroll += Math.sign(e.deltaY); }, { passive: false });
  document.addEventListener('pointerlockchange', () => { const was = I.locked; I.locked = document.pointerLockElement === canvas; if (was && !I.locked) { mouse.clear(); on('unlock'); } });
  I.lock = () => { if (I.device === 'touch' || I.locked || !canvas.requestPointerLock) return; try { const p = canvas.requestPointerLock({ unadjustedMovement: true }); p?.catch?.(() => canvas.requestPointerLock()?.catch?.(() => {})); } catch { /* the browser said not now */ } };
  I.unlock = () => document.exitPointerLock?.(); I.playing = () => true;

  // -- touch: left half walks, right half looks, buttons do the rest
  I.touchUI = (root) => {
    root.innerHTML = `<div class="stick"><i></i></div><div class="tbtns">${[['hit', '⚔\uFE0E'], ['jump', '⤒'], ['use', '✋\uFE0E'], ['dodge', '↻'], ['aim', '◎'], ['hook', '⤴']].map(([k, s]) => `<button data-b="${k}" aria-label="${k}">${s}</button>`).join('')}</div><div class="tmenu"><button data-a="bag">Bag</button><button data-a="build">Build</button><button data-a="map">Map</button><button data-a="escape">Menu</button></div>`;
    const stick = root.querySelector('.stick'), nub = stick.firstChild; touch = { mx: 0, my: 0, held: new Set() }; const ids = new Map();
    canvas.addEventListener('touchstart', (e) => { I.device = 'touch'; document.body.classList.add('touch'); e.preventDefault(); for (const t of e.changedTouches) { const left = t.clientX < innerWidth * 0.42; ids.set(t.identifier, { left, x: t.clientX, y: t.clientY }); if (left) { stick.style.left = `${t.clientX - 60}px`; stick.style.top = `${t.clientY - 60}px`; stick.classList.add('on'); } } }, { passive: false });
    canvas.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) { const q = ids.get(t.identifier); if (!q) continue; if (q.left) { const dx = (t.clientX - q.x) / 52, dy = (t.clientY - q.y) / 52, l = Math.max(1, Math.hypot(dx, dy)); touch.mx = dx / l; touch.my = -dy / l; nub.style.transform = `translate(${dx / l * 40}px,${dy / l * 40}px)`; sprintLock = Math.hypot(dx, dy) > 1.5; } else { lx += (t.clientX - q.x) * 0.006 * settings.look; ly += (t.clientY - q.y) * 0.006 * settings.look; q.x = t.clientX; q.y = t.clientY; } } }, { passive: false });
    const end = (e) => { for (const t of e.changedTouches) { if (ids.get(t.identifier)?.left) { touch.mx = touch.my = 0; sprintLock = false; stick.classList.remove('on'); } ids.delete(t.identifier); } }; canvas.addEventListener('touchend', end); canvas.addEventListener('touchcancel', end);
    for (const b of root.querySelectorAll('[data-b]')) { b.addEventListener('touchstart', (e) => { e.preventDefault(); touch.held.add(b.dataset.b); on(b.dataset.b === 'hit' ? 'click' : b.dataset.b); }, { passive: false }); b.addEventListener('touchend', () => touch.held.delete(b.dataset.b)); }
    for (const b of root.querySelectorAll('[data-a]')) b.addEventListener('click', () => on(b.dataset.a));
  };

  const dead = (v) => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84);
  /** Everything held right now. Looking and scrolling are used up by asking. */
  I.read = (dt) => {
    const K = settings.keys, has = (k) => down.has(K[k]); let mx = has('right') - has('left'), my = has('forward') - has('back'), b = 0;
    for (const k of ['jump', 'sprint', 'crouch', 'use', 'hook', 'dodge', 'zoom']) if (has(k)) b |= BTN[k];
    if (mouse.has(0)) b |= BTN.hit; if (mouse.has(2)) b |= BTN.aim; if (down.has('ShiftRight')) b |= BTN.sprint;
    const g = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected);
    if (g) {
      const x = dead(g.axes[0]), y = dead(g.axes[1]), rx = dead(g.axes[2] ?? 0), ry = dead(g.axes[3] ?? 0), at = g.buttons.map((q) => q.pressed || q.value > 0.4);
      if (x || y || rx || ry || at.some(Boolean)) I.device = 'pad';
      mx += x; my -= y; const sp = 3.1 * settings.look * dt; lx += rx * Math.abs(rx) * sp * 1.2; ly += ry * Math.abs(ry) * sp * 0.8 * (settings.invert ? -1 : 1);
      for (const [i, k] of Object.entries(PAD)) if (at[i] && BTN[k]) b |= BTN[k];
      if (at[7]) b |= BTN.hit; if (at[6]) b |= BTN.aim; if (at[4]) b |= BTN.hook;
      const press = (i) => at[i] && !padWas[i];
      if (press(7)) on('click'); if (press(6)) on('click2'); if (press(3)) on('build'); if (press(9)) on('escape'); if (press(8)) on('bag'); if (press(12)) on('map'); if (press(13)) on('jobs'); if (press(14)) on('hotstep', -1); if (press(15)) on('hotstep', 1); if (press(5)) on('rotate'); if (press(0)) on('padA'); if (press(1)) on('padB');
      padWas = at;
    }
    if (touch) { mx += touch.mx; my += touch.my; for (const k of touch.held) b |= BTN[k]; if (sprintLock) b |= BTN.sprint; }
    const l = Math.max(1, Math.hypot(mx, my)), out = { mx: mx / l, my: my / l, lx, ly, buttons: b, scroll }; lx = ly = scroll = 0; return out;
  };
  /** Rumble, where there is something to rumble. */
  I.shake = (k, ms = 90) => { if (I.device === 'pad' && settings.rumble) for (const p of navigator.getGamepads?.() ?? []) p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: k, weakMagnitude: k * 0.7 }).catch?.(() => {}); };
  return I;
}
