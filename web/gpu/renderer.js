// The real-time renderer. Blood decides what exists and what is visible; this turns those lists into pictures.
import { BAKE, GRASS, LAND, MESH, PARTS, POST, SHAFT, SKYBOX, WATER } from './shaders.js';
import { VERTEX } from './glb.js';
import { cross, dot, invert, lens, mul, unit, view } from './math.js';

const HDR = 'rgba16float', VEL = 'rg16float', DEPTH = 'depth32float', INST = 80, GRID = 48;
export const QUALITY = {
  low: { shadow: 1024, scale: 0.6, grass: 0.4, shafts: false, ao: false, dof: false, reach: 0.6 },
  medium: { shadow: 1536, scale: 0.75, grass: 0.7, shafts: true, ao: true, dof: false, reach: 0.85 },
  high: { shadow: 2048, scale: 1, grass: 1, shafts: true, ao: true, dof: true, reach: 1 },
  ultra: { shadow: 3072, scale: 1, grass: 1.3, shafts: true, ao: true, dof: true, reach: 1.35 },
};

export async function createRenderer(canvas, { quality = 'high' } = {}) {
  if (!navigator.gpu) throw Object.assign(new Error('This browser has no WebGPU.'), { code: 'no-webgpu' });
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw Object.assign(new Error('No graphics adapter is available.'), { code: 'no-webgpu' });
  const timing = adapter.features.has('timestamp-query');
  const dev = await adapter.requestDevice({ requiredFeatures: timing ? ['timestamp-query'] : [], requiredLimits: { maxStorageBufferBindingSize: Math.min(adapter.limits.maxStorageBufferBindingSize, 256 << 20), maxBufferSize: Math.min(adapter.limits.maxBufferSize, 256 << 20) } });
  const ctx = canvas.getContext('webgpu'), screen = navigator.gpu.getPreferredCanvasFormat(), q = dev.queue;
  ctx.configure({ device: dev, format: screen, alphaMode: 'opaque' });
  const G = globalThis.GPUBufferUsage, T = globalThis.GPUTextureUsage, S = globalThis.GPUShaderStage, both = S.VERTEX | S.FRAGMENT;
  const buffer = (size, usage) => dev.createBuffer({ size: Math.ceil(size / 4) * 4, usage: usage | G.COPY_DST });
  const mod = (code, label) => dev.createShaderModule({ code, label });
  const M = { mesh: mod(MESH, 'mesh'), grass: mod(GRASS, 'grass'), land: mod(LAND, 'land'), sky: mod(SKYBOX, 'sky'), water: mod(WATER, 'water'), parts: mod(PARTS, 'particles'), post: mod(POST, 'post'), shaft: mod(SHAFT, 'shafts'), bake: mod(BAKE, 'bake') };
  const icon = mod(MESH + `
fn film(x: vec3f) -> vec3f { let a = x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14); return pow(saturate(a), vec3f(1.0 / 2.2)); }
@fragment fn fsIcon(i: VOut, @builtin(front_facing) f: bool) -> @location(0) vec4f { return vec4f(film(shade(surface(i, f), i.pos.xy) * F.look.x), 1.0); }`, 'icon');

  const tex = (kind, extra = {}) => ({ texture: { sampleType: kind, ...extra } });
  const layout = (...e) => dev.createBindGroupLayout({ entries: e.map(([visibility, r], binding) => ({ binding, visibility, ...r })) });
  const uni = { buffer: { type: 'uniform' } }, sto = { buffer: { type: 'read-only-storage' } }, filt = { sampler: { type: 'filtering' } };
  const L = {
    frame: layout([both, uni], [both, filt], [both, filt]),
    light: layout([S.FRAGMENT, tex('depth', { viewDimension: '2d-array' })], [S.FRAGMENT, { sampler: { type: 'comparison' } }], [S.FRAGMENT, tex('float', { viewDimension: '2d-array' })]),
    mesh: layout([S.VERTEX, sto], [S.VERTEX, sto]),
    grass: layout([S.VERTEX, sto], [S.VERTEX, tex('unfilterable-float')]),
    land: layout([both, tex('float')], [S.FRAGMENT, tex('float')], [S.VERTEX, sto], [S.FRAGMENT, tex('float')]),
    water: layout([S.VERTEX, sto], [S.FRAGMENT, tex('float')], [S.FRAGMENT, tex('depth')]),
    parts: layout([S.VERTEX, sto]),
    post: layout(...Array.from({ length: 5 }, () => [S.FRAGMENT, tex('float')]), [S.FRAGMENT, tex('depth')]),
    shaft: layout([S.FRAGMENT, tex('float')], [S.FRAGMENT, tex('float')], [S.FRAGMENT, tex('depth')], [S.FRAGMENT, tex('float')]),
    slot: layout([S.VERTEX, { buffer: { type: 'uniform', hasDynamicOffset: true } }]),
    none: layout(), bake: layout([S.FRAGMENT, tex('unfilterable-float')]),
  };
  const lay = (...g) => dev.createPipelineLayout({ bindGroupLayouts: g });
  // Heights are 32-bit floats, which only some devices can filter. Fall back to 16-bit there.
  const heightFormat = 'r16float';
  const VB = [{ arrayStride: VERTEX, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'snorm8x4' }, { shaderLocation: 2, offset: 16, format: 'unorm8x4' }, { shaderLocation: 3, offset: 20, format: 'uint8x4' }] }];
  const pipe = (module, vs, fs, g, { targets, blend, buffers, topology = 'triangle-list', cull = 'none', depth = 'greater', write = true, format = DEPTH, bias }) => dev.createRenderPipelineAsync({
    label: `${module.label}:${vs}:${fs}`, layout: lay(...g), vertex: { module, entryPoint: vs, buffers }, primitive: { topology, cullMode: cull },
    ...(fs && { fragment: { module, entryPoint: fs, targets: targets.map((f) => ({ format: f, ...(blend && { blend }) })) } }),
    ...(depth && { depthStencil: { format, depthCompare: depth, depthWriteEnabled: write, ...bias } }),
  });
  const main = { targets: [HDR, VEL] }, over_ = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, over = { color: over_, alpha: { srcFactor: 'zero', dstFactor: 'one' } }, spray = { color: over_, alpha: { srcFactor: 'zero', dstFactor: 'one-minus-src-alpha' } }, plus = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } };
  const base = [L.frame, L.light], post = (fs, format, blend) => pipe(M.post, 'vs', fs, [L.frame, L.post], { targets: [format], depth: null, blend }), shad = { cull: 'none' };
  const names = {
    mesh: pipe(M.mesh, 'vs', 'fs', [...base, L.mesh], { ...main, buffers: VB, cull: 'none' }),
    glass: pipe(M.mesh, 'vs', 'fsGlass', [...base, L.mesh], { targets: [HDR], blend: over, buffers: VB, write: false }),
    icon: pipe(icon, 'vs', 'fsIcon', [...base, L.mesh], { targets: ['rgba8unorm'], buffers: VB }),
    meshShadow: pipe(M.mesh, 'vsShadow', null, [L.frame, L.none, L.mesh, L.slot], { ...shad, buffers: VB }),
    grass: pipe(M.grass, 'vs', 'fs', [...base, L.grass], { ...main, topology: 'triangle-strip' }),
    grassMid: pipe(M.grass, 'vsMid', 'fs', [...base, L.grass], { ...main, topology: 'triangle-strip' }),
    grassFar: pipe(M.grass, 'vsFar', 'fs', [...base, L.grass], { ...main, topology: 'triangle-strip' }),
    grassShadow: pipe(M.grass, 'vsShadow', null, [L.frame, L.none, L.grass, L.slot], { ...shad, topology: 'triangle-strip' }),
    land: pipe(M.land, 'vs', 'fs', [...base, L.land], main),
    landShadow: pipe(M.land, 'vsShadow', null, [L.frame, L.none, L.land, L.slot], shad),
    sky: pipe(M.sky, 'vs', 'fs', base, { ...main, depth: 'greater-equal', write: false }),
    water: pipe(M.water, 'vs', 'fs', [...base, L.water], { targets: [HDR], write: false }),
    parts: pipe(M.parts, 'vs', 'fs', [...base, L.parts], { targets: [HDR], write: false, blend: spray }),
    ao: post('fsAO', HDR), aoBlur: post('fsAOBlur', HDR), taa: post('fsTAA', HDR), bright: post('fsBright', HDR), down: post('fsDown', HDR), up: post('fsUp', HDR, plus), blur: post('fsBlur', HDR), final: post('fsFinal', screen),
    march: pipe(M.shaft, 'vs', 'fsMarch', [...base, L.shaft], { targets: [HDR], depth: null }), mix: pipe(M.shaft, 'vs', 'fsMix', [...base, L.shaft], { targets: [HDR], depth: null }),
    bakeFirst: pipe(M.bake, 'vs', 'fsFirst', [L.bake], { targets: ['rgba8unorm'], depth: null }), bakeHalf: pipe(M.bake, 'vs', 'fsHalf', [L.bake], { targets: ['rgba8unorm'], depth: null }),
  };
  const P = Object.fromEntries(await Promise.all(Object.entries(names).map(async ([k, p]) => [k, await p])));

  const samp = dev.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 4 });
  const lin = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
  const cmp = dev.createSampler({ compare: 'greater-equal', magFilter: 'linear', minFilter: 'linear' });
  const FW = 16 * 7 + 4 * 15 + 4 * (12 + 36 + 48 + 64), frame = new Float32Array(FW), frameBuf = buffer(FW * 4, G.UNIFORM), iconBuf = buffer(FW * 4, G.UNIFORM);
  const slotBuf = buffer(1024, G.UNIFORM); for (let i = 0; i < 3; i++) q.writeBuffer(slotBuf, i * 256, new Uint32Array([i, 0, 0, 0]));
  const bind = (l, ...r) => dev.createBindGroup({ layout: l, entries: r.map((resource, binding) => ({ binding, resource: resource instanceof GPUBuffer ? { buffer: resource } : resource })) });
  const gFrame = bind(L.frame, frameBuf, samp, lin), gIcon = bind(L.frame, iconBuf, samp, lin), gSlot = dev.createBindGroup({ layout: L.slot, entries: [{ binding: 0, resource: { buffer: slotBuf, size: 16 } }] }), gNone = bind(L.none);

  const LAYERS = 30, SIDE = 512, LEVELS = 9;
  const matTex = dev.createTexture({ size: [SIDE, SIDE, LAYERS], mipLevelCount: LEVELS, format: 'rgba8unorm', usage: T.TEXTURE_BINDING | T.RENDER_ATTACHMENT | T.COPY_DST });
  { // Until a picture arrives every surface is flat and plain.
    const e = dev.createCommandEncoder();
    for (let l = 0; l < LAYERS; l++) for (let m = 0; m < LEVELS; m++) e.beginRenderPass({ colorAttachments: [{ view: matTex.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, baseMipLevel: m, mipLevelCount: 1 }), clearValue: [0.5, 0.5, 0.5, 0.5], loadOp: 'clear', storeOp: 'store' }] }).end();
    q.submit([e.finish()]);
  }
  const black = dev.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: T.TEXTURE_BINDING }).createView(), noDepth = dev.createTexture({ size: [1, 1], format: DEPTH, usage: T.TEXTURE_BINDING | T.RENDER_ATTACHMENT }).createView();

  const R = { quality, Q: { ...QUALITY[quality] }, stats: { draws: 0, tris: 0, gpu: 0 }, dev, meshes: new Map(), timing };
  let shadowTex, shadowViews, gLight, W = 0, H = 0, tx = {}, gp = {}, flip = 0, count = 0, prev = null;
  const instBuf = buffer(INST * 14000, G.STORAGE), boneBuf = buffer(48 * 8192, G.STORAGE), partBuf = buffer(48 * 3000, G.STORAGE), tileBuf = buffer(16 * 2048, G.STORAGE), poolBuf = buffer(32 * 32, G.STORAGE);
  const gMesh = bind(L.mesh, instBuf, boneBuf), gParts = bind(L.parts, partBuf);
  let gLand, gGrass, landIndex = {}, cutTex, landSize;

  function makeShadows() {
    shadowTex?.destroy();
    shadowTex = dev.createTexture({ size: [R.Q.shadow, R.Q.shadow, 3], format: DEPTH, usage: T.TEXTURE_BINDING | T.RENDER_ATTACHMENT });
    shadowViews = [0, 1, 2].map((i) => shadowTex.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }));
    gLight = bind(L.light, shadowTex.createView({ dimension: '2d-array' }), cmp, matTex.createView({ dimension: '2d-array' }));
  }
  makeShadows();
  function resize() {
    const s = R.Q.scale * (R.dynamic ?? 1), w = Math.max(64, Math.round(canvas.width * s)) & ~1, h = Math.max(64, Math.round(canvas.height * s)) & ~1;
    if (w === W && h === H) return;
    W = w; H = h; count = 0; prev = null;
    for (const t of Object.values(tx)) t.t.destroy();
    const mk = (d, format = HDR, more = 0) => { const t = dev.createTexture({ size: [Math.max(1, W / d | 0), Math.max(1, H / d | 0)], format, usage: T.TEXTURE_BINDING | T.RENDER_ATTACHMENT | more }); return { t, v: t.createView() }; };
    tx = { scene: mk(1), vel: mk(1, VEL), depth: mk(1, DEPTH), lit: mk(1), h0: mk(1), h1: mk(1), ao: mk(2), ao2: mk(2), shaft: mk(2), blur: mk(2), b0: mk(2), b1: mk(4), b2: mk(8), b3: mk(16), b4: mk(32), b5: mk(64) };
    const pg = (a, b = black, c = black, d = black, e = black) => bind(L.post, a, b, c, d, e, tx.depth.v);
    gp = {
      ao: pg(black), aoBlur: pg(tx.ao.v), shaft: bind(L.shaft, black, black, tx.depth.v, black), mix: bind(L.shaft, tx.ao2.v, tx.scene.v, tx.depth.v, tx.shaft.v), water: bind(L.water, poolBuf, tx.scene.v, tx.depth.v),
      taa: [pg(tx.lit.v, tx.h1.v, tx.vel.v), pg(tx.lit.v, tx.h0.v, tx.vel.v)], bright: [pg(tx.h0.v), pg(tx.h1.v)], blur: [pg(tx.h0.v), pg(tx.h1.v)], final: [pg(tx.h0.v, tx.blur.v, tx.b0.v), pg(tx.h1.v, tx.blur.v, tx.b0.v)],
      down: [0, 1, 2, 3, 4].map((i) => pg(tx[`b${i}`].v)), up: [1, 2, 3, 4, 5].map((i) => pg(tx[`b${i}`].v)),
    };
  }

  R.setQuality = (name, extra = {}) => { const was = R.Q.shadow; R.quality = name; R.Q = { ...QUALITY[name], ...extra }; if (was !== R.Q.shadow) makeShadows(); resize(); };
  R.setMaterials = (list) => list.forEach((m, i) => { frame.set([m.rough, m.metal, m.tile, m.bump, m.glow, m.thin, m.sheen, 0], FW - 256 + i * 8); });
  R.addMesh = (m) => {
    if (R.meshes.has(m.name)) return;
    const vb = buffer(m.verts.byteLength, G.VERTEX), ib = buffer(m.index.byteLength, G.INDEX);
    q.writeBuffer(vb, 0, m.verts); q.writeBuffer(ib, 0, m.index); R.meshes.set(m.name, { vb, ib, count: m.count });
  };
  R.addMaterial = (layer, image) => {
    const src = dev.createTexture({ size: [image.width, image.height], format: 'rgba8unorm', usage: T.TEXTURE_BINDING | T.COPY_DST | T.RENDER_ATTACHMENT });
    q.copyExternalImageToTexture({ source: image }, { texture: src }, [image.width, image.height]);
    const e = dev.createCommandEncoder(), at = (m) => matTex.createView({ dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1, baseMipLevel: m, mipLevelCount: 1 });
    for (let m = 0; m < LEVELS; m++) {
      const p = e.beginRenderPass({ colorAttachments: [{ view: at(m), loadOp: 'clear', storeOp: 'store' }] });
      p.setPipeline(m ? P.bakeHalf : P.bakeFirst); p.setBindGroup(0, bind(L.bake, m ? at(m - 1) : src.createView())); p.draw(3); p.end();
    }
    q.submit([e.finish()]); q.onSubmittedWorkDone().then(() => src.destroy());
  };
  const half = new Float32Array(1), bits = new Uint32Array(half.buffer);
  const toHalf = (x) => { half[0] = x; const b = bits[0], s = (b >>> 16) & 0x8000, e = ((b >>> 23) & 255) - 112; if (e <= 0) return s; if (e >= 31) return s | 0x7bff; return s | (e << 10) | ((b >>> 13) & 0x3ff); };
  /** The ground: heights and what covers it, plus every blade of grass in the world. */
  R.setLand = ({ w, h, x, z, step, heights, splat, blades, cut }) => {
    landSize = { w, h, x, z, step };
    const ht = dev.createTexture({ size: [w, h], format: heightFormat, usage: T.TEXTURE_BINDING | T.COPY_DST }), st = dev.createTexture({ size: [w, h], format: 'rgba8unorm', usage: T.TEXTURE_BINDING | T.COPY_DST });
    // Half floats lose precision far from zero, so rows are uploaded as the nearest representable height.
    q.writeTexture({ texture: ht }, Uint16Array.from(heights, toHalf), { bytesPerRow: w * 2 }, [w, h]);
    q.writeTexture({ texture: st }, splat, { bytesPerRow: w * 4 }, [w, h]);
    cutTex = dev.createTexture({ size: [w >> 1, h >> 1], format: 'r8unorm', usage: T.TEXTURE_BINDING | T.COPY_DST });
    R.setCut(cut);
    const bb = buffer(blades.byteLength, G.STORAGE); q.writeBuffer(bb, 0, blades);
    gLand = bind(L.land, ht.createView(), st.createView(), tileBuf, cutTex.createView()); gGrass = bind(L.grass, bb, cutTex.createView());
    for (const n of [32, 16, 8]) {
      const s = n + 3, ix = []; for (let y = 0; y < s - 1; y++) for (let k = 0; k < s - 1; k++) { const a = y * s + k; ix.push(a, a + s, a + 1, a + 1, a + s, a + s + 1); }
      const ib = buffer(ix.length * 4, G.INDEX); q.writeBuffer(ib, 0, new Uint32Array(ix)); landIndex[n] = { ib, count: ix.length };
    }
  };
  R.setCut = (cut) => q.writeTexture({ texture: cutTex }, cut, { bytesPerRow: landSize.w >> 1 }, [landSize.w >> 1, landSize.h >> 1]);

  function writeFrame(f, out) {
    const { cam, aspect, tan, near } = f, r = cam.right, u = cam.up, d = cam.fwd, p = cam.pos;
    const v = view(p, r, u, d), k = count % 16 + 1, hal = (i, b) => { let s = 0, m = 1; while (i) { m /= b; s += m * (i % b); i = Math.floor(i / b); } return s - 0.5; };
    const clean = mul(lens(tan, aspect, near), v), jit = mul(lens(tan, aspect, near, hal(k, 2) * 2 / W, hal(k, 3) * 2 / H), v);
    out.set(jit, 0); out.set(clean, 16); out.set(prev ?? clean, 32); out.set(invert(clean), 48);
    const L3 = unit(f.sunDir), sx = unit(cross(Math.abs(L3[1]) > 0.97 ? [1, 0, 0] : [0, 1, 0], L3)), sy = cross(L3, sx);
    for (let c = 0; c < 3; c++) {
      const rad = f.cascades[c * 4 + 3], tx0 = rad * 2 / R.Q.shadow, o = [f.cascades[c * 4], f.cascades[c * 4 + 1], f.cascades[c * 4 + 2]];
      const cx = Math.round(dot(o, sx) / tx0) * tx0, cy = Math.round(dot(o, sy) / tx0) * tx0, cz = dot(o, L3), z = 1 / (rad * 5);
      out.set([sx[0] / rad, sy[0] / rad, L3[0] * z, 0, sx[1] / rad, sy[1] / rad, L3[1] * z, 0, sx[2] / rad, sy[2] / rad, L3[2] * z, 0, -cx / rad, -cy / rad, 0.5 - cz * z, 1], 64 + c * 16);
    }
    let o = 112; const put = (...x) => { for (const y of x) out[o++] = y; };
    put(...p, f.time, ...r, tan * aspect, ...u, tan, ...d, near, ...L3, f.wind, ...f.sunCol, f.cloud, ...f.zenith, f.stars, ...f.horizon, f.fog, ...f.bounce, f.rain);
    put(f.cascades[3], f.cascades[7], f.cascades[11], 1 / R.Q.shadow, W, H, 1 / W, 1 / H, f.focus, R.Q.dof ? f.blur : 0, count, f.under, f.exposure, f.saturation, f.vignette, f.hurt, f.wet, f.lightCount, f.roomCount, R.Q.shafts ? f.shafts : 0);
    put(landSize?.x ?? 0, landSize?.z ?? 0, landSize?.step ?? 2, 0);
    out.set(f.movers, o); o += 48; out.set(f.rooms, o); o += 144; out.set(f.lights, o);
    prev = clean;
  }

  const queries = timing && dev.createQuerySet({ type: 'timestamp', count: 2 }), qBuf = timing && dev.createBuffer({ size: 16, usage: G.QUERY_RESOLVE | G.COPY_SRC }), qRead = timing && dev.createBuffer({ size: 16, usage: G.COPY_DST | G.MAP_READ });
  let reading = false;
  /** Draws one frame. `f` is the view, `d` the lists Blood filled in this frame. */
  R.draw = (f, d) => {
    resize(); count++; flip ^= 1;
    writeFrame(f, frame); q.writeBuffer(frameBuf, 0, frame);
    if (d.instCount) q.writeBuffer(instBuf, 0, d.inst.buffer, d.inst.byteOffset, d.instCount * INST);
    if (d.boneCount) q.writeBuffer(boneBuf, 0, d.bones.buffer, d.bones.byteOffset, d.boneCount * 48);
    if (d.partCount) q.writeBuffer(partBuf, 0, d.parts.buffer, d.parts.byteOffset, d.partCount * 48);
    if (d.poolCount) q.writeBuffer(poolBuf, 0, d.pools.buffer, d.pools.byteOffset, d.poolCount * 32);
    if (d.tileCount) q.writeBuffer(tileBuf, 0, d.tiles.buffer, d.tiles.byteOffset, d.tileCount * 16);
    const e = dev.createCommandEncoder(), stats = { draws: 0, tris: 0, gpu: R.stats.gpu };
    const meshes = (p, which, pipeline) => {
      p.setPipeline(pipeline); p.setBindGroup(2, gMesh); let last = null;
      for (let i = 0; i < d.batchCount; i++) {
        const o = i * 4; if (d.batches[o + 3] !== which) continue;
        const m = R.meshes.get(d.names[d.batches[o]]); if (!m) continue;
        if (m !== last) { p.setVertexBuffer(0, m.vb); p.setIndexBuffer(m.ib, 'uint32'); last = m; }
        p.drawIndexed(m.count, d.batches[o + 2], 0, 0, d.batches[o + 1]); stats.draws++; stats.tris += m.count / 3 * d.batches[o + 2];
      }
    };
    const land = (p) => { p.setBindGroup(2, gLand); let first = 0; for (const [k, n] of [[0, 32], [1, 16], [2, 8]]) { const c = d.tileLods[k]; if (c) { p.setIndexBuffer(landIndex[n].ib, 'uint32'); p.drawIndexed(landIndex[n].count, c, 0, 0, first); stats.draws++; stats.tris += landIndex[n].count / 3 * c; } first += c; } };
    const grass = (p, lods, shadow) => { p.setBindGroup(2, gGrass); for (const l of lods) { let set = false; const verts = shadow ? 6 : [12, 6, 4][l]; for (let i = 0; i < d.turfCount; i++) { const o = i * 3; if (d.turf[o + 2] !== l) continue; const n = Math.min(d.turf[o + 1], d.turf[o + 1] * R.Q.grass | 0); if (!n) continue; if (!set) { p.setPipeline(shadow ? P.grassShadow : [P.grass, P.grassMid, P.grassFar][l]); set = true; } p.draw(verts, n, 0, d.turf[o]); stats.draws++; stats.tris += (verts - 2) * n; } } };
    for (let c = 0; c < 3; c++) {
      const p = e.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: shadowViews[c], depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' }, ...(timing && c === 0 && { timestampWrites: { querySet: queries, beginningOfPassWriteIndex: 0 } }) });
      p.setBindGroup(0, gFrame); p.setBindGroup(1, gNone); p.setBindGroup(3, gSlot, [c * 256]);
      if (f.sunUp) { meshes(p, 2 + c, P.meshShadow); if (landSize && c > 0) { p.setPipeline(P.landShadow); land(p); } if (landSize && c === 0) grass(p, [0], true); }
      p.end();
    }
    const color = (v, op = 'clear') => ({ view: v, loadOp: op, storeOp: 'store', clearValue: [0, 0, 0, 0] });
    {
      const p = e.beginRenderPass({ colorAttachments: [color(tx.scene.v), color(tx.vel.v)], depthStencilAttachment: { view: tx.depth.v, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } });
      p.setBindGroup(0, gFrame); p.setBindGroup(1, gLight);
      meshes(p, 0, P.mesh);
      if (landSize) { grass(p, [0, 1, 2]); p.setPipeline(P.land); land(p); }
      p.setPipeline(P.sky); p.draw(3); p.end();
    }
    const full = (pl, g, out, op, light) => { const p = e.beginRenderPass({ colorAttachments: [color(out, op)] }); p.setPipeline(pl); p.setBindGroup(0, gFrame); if (light) { p.setBindGroup(1, gLight); p.setBindGroup(2, g); } else p.setBindGroup(1, g); p.draw(3); p.end(); };
    if (R.Q.ao) { full(P.ao, gp.ao, tx.ao.v); full(P.aoBlur, gp.aoBlur, tx.ao2.v); } else e.beginRenderPass({ colorAttachments: [{ view: tx.ao2.v, loadOp: 'clear', storeOp: 'store', clearValue: [1, 1, 1, 1] }] }).end();
    if (R.Q.shafts && f.sunUp && f.shafts > 0) full(P.march, gp.shaft, tx.shaft.v, 'clear', true); else e.beginRenderPass({ colorAttachments: [color(tx.shaft.v)] }).end();
    full(P.mix, gp.mix, tx.lit.v, 'clear', true);
    {
      const p = e.beginRenderPass({ colorAttachments: [color(tx.lit.v, 'load')], depthStencilAttachment: { view: tx.depth.v, depthReadOnly: true } });
      p.setBindGroup(0, gFrame); p.setBindGroup(1, gLight);
      if (d.poolCount) { p.setPipeline(P.water); p.setBindGroup(2, gp.water); p.draw(GRID * GRID * 6, d.poolCount); }
      meshes(p, 1, P.glass);
      if (d.partCount) { p.setPipeline(P.parts); p.setBindGroup(2, gParts); p.draw(6, d.partCount); }
      p.end();
    }
    const out = flip ? tx.h1.v : tx.h0.v, side = flip;
    full(P.taa, gp.taa[side ? 1 : 0], out);
    full(P.bright, gp.bright[side], tx.b0.v);
    for (let i = 0; i < 5; i++) full(P.down, gp.down[i], tx[`b${i + 1}`].v);
    for (let i = 4; i >= 0; i--) full(P.up, gp.up[i], tx[`b${i}`].v, 'load');
    if (R.Q.dof && f.blur > 0.01) full(P.blur, gp.blur[side], tx.blur.v);
    {
      const p = e.beginRenderPass({ colorAttachments: [color(ctx.getCurrentTexture().createView())], ...(timing && { timestampWrites: { querySet: queries, endOfPassWriteIndex: 1 } }) });
      p.setPipeline(P.final); p.setBindGroup(0, gFrame); p.setBindGroup(1, gp.final[side]); p.draw(3); p.end();
    }
    const ask = timing && !reading; if (ask) { e.resolveQuerySet(queries, 0, 2, qBuf, 0); e.copyBufferToBuffer(qBuf, 0, qRead, 0, 16); }
    q.submit([e.finish()]);
    if (ask) { reading = true; qRead.mapAsync(GPUMapMode.READ).then(() => { const t = new BigUint64Array(qRead.getMappedRange()); const ms = Number(t[1] - t[0]) / 1e6; if (ms > 0 && ms < 500) R.stats.gpu += (ms - R.stats.gpu) * 0.1; qRead.unmap(); reading = false; }, () => {}); }
    R.stats = stats;
  };

  /** Photographs one mesh on its own, for inventory pictures. */
  R.photo = async (name, { center, half: hs, tint = 0xff808080, mat = 0, yaw = 0.7, pitch = 0.45, size = 128, roll = 0 }) => {
    const m = R.meshes.get(name); if (!m) return null;
    const c = dev.createTexture({ size: [size, size], format: 'rgba8unorm', usage: T.RENDER_ATTACHMENT | T.COPY_SRC }), z = dev.createTexture({ size: [size, size], format: DEPTH, usage: T.RENDER_ATTACHMENT });
    const rad = Math.hypot(...hs) || 1, fr = new Float32Array(frame), d = [-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)], r = unit(cross(d, [0, 1, 0])), u = cross(r, d), tan = 0.2, dist = rad / tan * 0.98, p = [center[0] - d[0] * dist, center[1] - d[1] * dist, center[2] - d[2] * dist];
    const vp = mul(lens(tan, 1, 0.05), view(p, r, u, d)); for (const o of [0, 16, 32]) fr.set(vp, o);
    for (let i = 0; i < 3; i++) fr.set([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 5, 0, 1], 64 + i * 16);
    const L3 = unit([p[0] - center[0] + r[0] * -dist * 0.8 + u[0] * dist, p[1] - center[1] + r[1] * -dist * 0.8 + u[1] * dist, p[2] - center[2] + r[2] * -dist * 0.8 + u[2] * dist]);
    fr.set([...p, 0, ...r, tan, ...u, tan, ...d, 0.05, ...L3, 0, 3.4, 3.2, 2.9, -1, 0.55, 0.65, 0.8, 0, 0.7, 0.72, 0.75, 0, 0.5, 0.42, 0.36, 0], 112);
    fr.set([0, 0, 0, 0.001, size, size, 1 / size, 1 / size, 1, 0, 1, 0, 0.62, 1, 0, 0, 0, 0, 0, 0], 112 + 36);
    q.writeBuffer(iconBuf, 0, fr);
    const ib = buffer(INST, G.STORAGE), f32 = new Float32Array(20), u32 = new Uint32Array(f32.buffer); const cr = Math.cos(roll), sr = Math.sin(roll);
    f32.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]); if (roll) f32.set([cr, -sr, 0, center[0] - cr * center[0] + sr * center[1], sr, cr, 0, center[1] - sr * center[0] - cr * center[1], 0, 0, 1, 0]);
    u32[12] = tint; u32[13] = (mat << 24 | 0xffffff) >>> 0; q.writeBuffer(ib, 0, f32);
    const e = dev.createCommandEncoder(), ps = e.beginRenderPass({ colorAttachments: [{ view: c.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }], depthStencilAttachment: { view: z.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' } });
    ps.setPipeline(P.icon); ps.setBindGroup(0, gIcon); ps.setBindGroup(1, gLight); ps.setBindGroup(2, bind(L.mesh, ib, boneBuf)); ps.setVertexBuffer(0, m.vb); ps.setIndexBuffer(m.ib, 'uint32'); ps.drawIndexed(m.count); ps.end();
    const row = Math.ceil(size * 4 / 256) * 256, rb = dev.createBuffer({ size: row * size, usage: G.COPY_DST | G.MAP_READ });
    e.copyTextureToBuffer({ texture: c }, { buffer: rb, bytesPerRow: row }, [size, size]); q.submit([e.finish()]);
    await rb.mapAsync(GPUMapMode.READ); const px = new Uint8Array(rb.getMappedRange()), img = new ImageData(size, size); for (let y = 0; y < size; y++) img.data.set(px.subarray(y * row, y * row + size * 4), y * size * 4);
    rb.destroy(); c.destroy(); z.destroy(); ib.destroy(); return img;
  };
  R.cut = () => { count = 0; prev = null; };
  return R;
}
