// Loads the Blood engine and wraps its buffers. The same file runs in the browser and in Node, for tests.
export const MAX = { inst: 14000, batch: 3000, bones: 8192, motes: 2600, tiles: 2048, turf: 2400, pools: 24 };

/** The text tables in `content/`, in the order the engine numbers them. */
export const TABLES = ['items', 'recipes', 'parts', 'species', 'nodes', 'places', 'quests', 'echoes'];
/** Buttons, as bits. */
export const BTN = { jump: 1, sprint: 2, crouch: 4, hit: 8, aim: 16, use: 32, hook: 64, dodge: 128, zoom: 256 };

export async function loadEngine(bytes, manifest, tables = {}) {
  const { instance } = await WebAssembly.instantiate(bytes, {}), e = instance.exports;
  e.__wasm_call_ctors?.();
  const buf = (n, T) => {
    const p = e.blood_alloc(n * T.BYTES_PER_ELEMENT, 16) >>> 0;
    if (!p) throw new Error('out of memory');
    let v = new T(e.memory.buffer, p, n);
    // Views die whenever wasm memory grows, so hand out a fresh one when that happens.
    return { p, n, get v() { return v.buffer === e.memory.buffer ? v : (v = new T(e.memory.buffer, p, n)); }, free() { e.blood_free(p, n * T.BYTES_PER_ELEMENT); } };
  };
  const h = e.eih_new();
  const names = new TextEncoder().encode(manifest.meshes.map((m) => m.name).join('\n')), packs = [...new Set(manifest.meshes.map((m) => m.pack))], flat = [];
  for (const m of manifest.meshes) flat.push(packs.indexOf(m.pack), m.lods.length, ...m.center, ...m.half, m.solids.length, m.bones.length, ...m.solids.flat(), ...m.bones.flat());
  const nb = buf(names.length, Uint8Array), db = buf(flat.length, Float32Array);
  nb.v.set(names); db.v.set(flat); e.eih_meshes(h, nb.p, nb.n, db.p, db.n); nb.free(); db.free();
  const enc = new TextEncoder(), dec = new TextDecoder();
  const send = (s, f) => { const u = enc.encode(s), b = buf(Math.max(1, u.length), Uint8Array); b.v.set(u); const r = f(b.p, u.length); b.free(); return r; };
  TABLES.forEach((t, i) => { if (tables[t]) send(tables[t], (p, n) => e.eih_table(h, i, p, n)); });
  const input = buf(64, Float32Array), view = buf(640, Float32Array), inst = buf(MAX.inst * 20, Float32Array), batch = buf(MAX.batch * 4, Uint32Array), bones = buf(MAX.bones * 12, Float32Array), motes = buf(MAX.motes * 12, Float32Array), tiles = buf(MAX.tiles * 4, Float32Array), turf = buf(MAX.turf * 3, Uint32Array), counts = buf(32, Uint32Array), hud = buf(64, Float32Array), text = buf(1 << 21, Uint8Array), guest = buf(16, Float32Array), packet = buf(4000, Float32Array);
  let cutBuf;
  // Batch numbers count three levels of detail per mesh.
  const meshNames = manifest.meshes.flatMap((m) => [0, 1, 2].map((l) => (l ? `${m.name}@${Math.min(l, m.lods.length - 1)}` : m.name).replace(/@0$/, '')));
  const E = {
    e, h, packs, meshNames, buf,
    build() { E.bladeCount = e.eih_build(h); return E.bladeCount; },
    land() {
      const step = 2, x = -620, z = -960, w = (1100 + 620) / step + 1, d = (700 + 960) / step + 1;
      const a = buf(w * d, Float32Array), b = buf(w * d * 4, Uint8Array), c = buf((w >> 1) * (d >> 1), Uint8Array), g = buf(E.bladeCount * 4, Float32Array);
      e.eih_land(h, a.p, a.n, b.p, b.n, c.p, c.n, g.p, g.n);
      const out = { w, h: d, x, z, step, heights: a.v.slice(), splat: b.v.slice(), cut: c.v.slice(), blades: g.v.slice() };
      for (const q of [a, b, c, g]) q.free();
      return out;
    },
    get input() { return input.v; },
    frame() {
      e.eih_frame(h, input.p, input.n, view.p, view.n, inst.p, inst.n, batch.p, batch.n, bones.p, bones.n, motes.p, motes.n, tiles.p, tiles.n, turf.p, turf.n, counts.p, counts.n);
      const v = view.v, c = counts.v, s = (o) => v.subarray(o, o + 3);
      E.view = { cam: { pos: s(0), right: s(3), up: s(6), fwd: s(9) }, tan: v[12], near: v[13], time: v[14], wind: v[15], sunDir: s(16), sunCol: s(19), cloud: v[22], zenith: s(23), stars: v[26], horizon: s(27), fog: v[30], bounce: s(31), rain: v[34], wet: v[35], cascades: v.subarray(36, 48), focus: v[48], blur: v[49], under: v[50], vignette: v[51], saturation: v[52], shafts: v[53], hurt: v[54], exposure: v[55], lightCount: v[56], roomCount: v[57], sunUp: true, movers: v.subarray(64, 112), rooms: v.subarray(112, 256), lights: v.subarray(256, 448) };
      E.lists = { inst: inst.v, instCount: c[0], batches: batch.v, batchCount: c[1], bones: bones.v, boneCount: c[2], parts: motes.v, partCount: c[3], tiles: tiles.v, tileCount: c[4], tileLods: c.subarray(8, 11), turf: turf.v, turfCount: c[5], pools: v.subarray(448, 448 + MAX.pools * 8), poolCount: c[6], names: meshNames };
      return E;
    },
    /** The grass heights if they changed since last asked, otherwise null. */
    turf() { cutBuf ??= buf((((1100 + 620) / 2 + 1) >> 1) * (((700 + 960) / 2 + 1) >> 1), Uint8Array); return e.eih_turf(h, cutBuf.p, cutBuf.n) ? cutBuf.v : null; },
    hud() { e.eih_hud(h, hud.p, hud.n); return hud.v; },
    text(which) { const n = e.eih_text(h, which, text.p, text.n); return n ? dec.decode(text.v.slice(0, n)) : ''; },
    cmd: (op, a = 0, b = 0, c = 0) => e.eih_cmd(h, op, a, b, c),
    load: (s, which = 1) => send(s, (p, n) => e.eih_load(h, which, p, n)),
    guest(id, d) { guest.v.set(d); e.eih_guest(h, id, guest.p, guest.n); },
    /** Everything this engine runs that player `to` could see, as small whole numbers, or null. */
    share(to) { const n = e.eih_share(h, to, packet.p, packet.n); return n ? Int16Array.from(packet.v.subarray(0, n)) : null; },
    heed(from, d) { packet.v.set(d); e.eih_heed(h, from, packet.p, d.length); }, hear: (from, line) => send(line, (p, n) => e.eih_hear(h, from, p, n)),
    trap() { const f = e.__blood_last_trap_ptr; return typeof f === 'function' ? [...new Uint32Array(e.memory.buffer, f() >>> 0, 6)] : null; },
  };
  return E;
}
