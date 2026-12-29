// Reads the tables in content/ the way the engine does, so that pages and menus can talk about the same things by name.
export const KINDS = ['mat', 'food', 'drink', 'potion', 'tool', 'weapon', 'ranged', 'ammo', 'bomb', 'shield', 'armor', 'light', 'glider', 'grapple', 'charm', 'use', 'relic', 'net'];
export const ZONES = { lawn: 'The Lawn', puddle: 'Lake Puddle', garden: 'The Allotments', oak: 'The Oak', sand: 'The Beach', compost: 'The Heap', hill: 'The Hill', pool: 'The Pool', deck: 'The Deck', kitchen: 'The Kitchen', living: 'The Living Room', play: 'The Playroom', bath: 'The Bathroom', walls: 'Inside the Walls', crawl: 'The Crawlspace', attic: 'The Attic', garage: 'The Garage', front: 'The Front Lawn', drain: 'The Storm Drain', jungle: 'Next Door' };
export const ZONE_IDS = Object.keys(ZONES);
export const FOLK_AT = ['potshard', 'underdeck', 'vicetown', 'skirting', 'perch', 'cistern', 'duckport', 'humus', 'rafters'];
export const ARENAS = { b_marshal: 'arena_marshal', b_widow: 'arena_widow', b_bulldozer: 'arena_oak', b_vesper: 'arena_vesper', b_lint: 'arena_lint', b_digger: 'arena_digger', b_antqueen: 'arena_hill', b_mantis: 'arena_vicar', b_toad: 'arena_toad', b_cent: 'arena_drain', b_crab: 'arena_sand', b_diver: 'arena_pool', b_moth: 'arena_attic', b_roach: 'arena_fridge', b_worm: 'arena_root' };
export const STATIONS = { hand: 'By hand', bench: 'Workbench', fire: 'Campfire', stove: 'Stove', loom: 'Loom', rack: 'Drying rack', smelter: 'Smelter', anvil: 'Anvil', mill: 'Mill', lab: 'Chemistry set', tinker: 'Tinker table', press: 'Press' };
export const GROUPS = { walls: 'Walls and roofs', craft: 'Workshops', home: 'Home', farm: 'Farm', works: 'Machines', power: 'Power', guard: 'Defence', travel: 'Getting about', decor: 'Decoration', ride: 'Vehicles' };

export const rows = (t) => t.split('\n').filter((l) => l.trim() && l[0] !== '#').map((l) => l.split('|').map((x) => x.trim()));
const props = (s) => Object.fromEntries(s.split(/\s+/).filter(Boolean).map((p) => { const [k, v] = p.split('='); return [k, isNaN(+v) ? v : +v]; }));
const heaps = (s) => s.split(/\s+/).filter((x) => x && x !== '-').map((x) => { const [, id, k, n] = x.match(/^([^*:]+)(?:([*:])([\d.]+))?$/); return { id, n: k === '*' ? +n : 1, odds: k === ':' ? +n : 1 }; });

export function readTables(t) {
  const D = { items: [null], recipes: [], parts: [], species: [], nodes: [], places: [], quests: [], folk: [] };
  for (const f of rows(t.items)) D.items.push({ i: D.items.length, id: f[0], name: f[1], kind: f[2], mesh: f[3], tint: f[4], mat: f[5], stack: +f[6], tier: +f[7], props: props(f[8]), text: f[9] });
  for (const f of rows(t.recipes)) { const [o] = heaps(f[0]); D.recipes.push({ i: D.recipes.length, id: o.id, n: o.n, station: f[1], needs: heaps(f[2]) }); }
  for (const f of rows(t.parts)) D.parts.push({ i: D.parts.length, id: f[0], name: f[1], group: f[2], mesh: f[3], tint: f[4], cost: heaps(f[5]), props: props(f[6]), text: f[7] });
  for (const f of rows(t.species)) D.species.push({ i: D.species.length, id: f[0], name: f[1], rig: f[2].split('/')[0], mesh: f[2].split('/').pop(), scale: +f[3], tint: f[4], hp: +f[5], damage: +f[6], speed: +f[7], temper: f[8], zones: f[9].split(/\s+/), drops: heaps(f[10]), food: f[11], role: f[12], group: +f[13], props: props(f[14]), text: f[15] });
  for (const f of rows(t.nodes ?? '')) D.nodes.push({ mesh: f[0], name: f[1], tool: f[2], tier: +f[3], drops: heaps(f[5]) });
  for (const f of rows(t.places)) D.places.push({ i: D.places.length, id: f[0], name: f[1], kind: f[2], zone: f[3], x: +f[4], y: +f[5], z: +f[6], gift: heaps(f[7]), text: f[8] });
  for (const f of rows(t.quests)) D.quests.push({ i: D.quests.length, id: f[0], name: f[1], who: +f[2], after: f[3], goal: f[4], what: f[5].split(','), n: +f[6], gift: heaps(f[7]), flag: f[8], text: f[9], end: f[10] });
  for (const f of rows(t.folk ?? '')) { const p = (D.folk[+f[0]] ??= { who: +f[0], hi: [], talk: [], echo: [], trust: [], camp: [], sells: [] }); if (f[1] === 'sells') p.sells = heaps(f[2]); else if (Array.isArray(p[f[1]])) p[f[1]] = f.slice(2); else p[f[1]] = f[2]; }
  for (const k of ['items', 'parts', 'species', 'places', 'quests']) D[k].by = Object.fromEntries(D[k].filter(Boolean).map((x) => [x.id, x]));
  return D;
}
/** Pennies, as the engine counts them. */
export const worth = (t) => { const b = [1, 1, 2, 5, 12, 24, 60][t.tier] ?? 60; return ['mat', 'food', 'drink', 'ammo'].includes(t.kind) ? b : b * 5; };
/** Where a job wants you to be, as the id of a place, if it wants you anywhere. */
export function whereTo(q, seen = () => false) {
  if (q.goal === 'visit') return q.what.find((w) => !seen(w)) ?? q.what[0];
  if (q.goal === 'talk' && q.what[0][0] === 'f') return FOLK_AT[+q.what[0][1]];
  if (q.goal === 'kill') return ARENAS[q.what[0]];
  if (q.goal === 'use' && /^(echo|fit_)/.test(q.what[0])) return q.what[0];
  return null;
}

/** Pictures of things, taken once each by the game's own renderer. */
export function createIcons(R, man, D, packReady) {
  const cache = new Map(), queue = [], by = Object.fromEntries(man.meshes.map((m) => [m.name, m])), mats = Object.fromEntries(man.materials.map((m, i) => [m.name, i + 1])); let busy = 0;
  const abgr = (hex) => (0xff000000 | parseInt(hex.slice(4, 6), 16) << 16 | parseInt(hex.slice(2, 4), 16) << 8 | parseInt(hex.slice(0, 2), 16)) >>> 0;
  const pump = () => { while (busy < 3 && queue.length) { const f = queue.pop(); busy++; f().finally(() => { busy--; pump(); }); } };
  const shoot = (mesh, o = {}) => {
    const key = `${mesh}|${o.tint}|${o.mat}|${o.size}|${o.yaw}`; if (cache.has(key)) return cache.get(key);
    const p = new Promise((yes) => queue.push(async () => {
      const m = by[mesh]; if (!m) return yes(null); await packReady(m.pack);
      const img = await R.photo(mesh, { center: m.center, half: m.half, tint: abgr(o.tint ?? '808080'), mat: mats[o.mat] ?? 0, size: o.size ?? 112, yaw: (o.yaw ?? 0.6) + (m.yaw ?? 0), pitch: o.pitch ?? 0.4 });
      if (!img) return yes(null); const c = document.createElement('canvas'); c.width = c.height = img.width; c.getContext('2d').putImageData(img, 0, 0); yes(c.toDataURL('image/webp', 0.9));
    })); cache.set(key, p); pump(); return p;
  };
  const el = (p, alt = '') => { const i = document.createElement('img'); i.alt = alt; i.draggable = false; i.style.visibility = 'hidden'; p.then((u) => { if (u) { i.src = u; i.style.visibility = ''; } }); return i; };
  return {
    shoot, item: (t) => el(shoot(t.mesh, { tint: t.tint, mat: t.mat }), t.name), part: (t) => el(shoot(t.mesh, { tint: t.tint, size: 144, yaw: 3.7 }), t.name), beast: (t, size = 168) => el(shoot(t.mesh, { tint: t.tint, size, yaw: 3.7, pitch: 0.35 }), t.name), mesh: (m, size = 168, yaw = 3.5) => el(shoot(m, { size, yaw, pitch: 0.12 })),
  };
}
