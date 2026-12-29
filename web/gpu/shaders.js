// Every shader in the game. World units are inches, depth is reversed (1 near, 0 far away).
export const FRAME = /* wgsl */ `
struct Frame {
  vp: mat4x4f,        // jittered
  vpClean: mat4x4f,
  vpPrev: mat4x4f,
  inv: mat4x4f,       // clean clip to world
  sun: array<mat4x4f, 3>,
  cam: vec4f,         // xyz, time
  right: vec4f,       // xyz, tan(fov/2) * aspect
  up: vec4f,          // xyz, tan(fov/2)
  fwd: vec4f,         // xyz, near
  sunDir: vec4f,      // towards the sun, wind strength
  sunCol: vec4f,      // rgb, cloud cover
  zenith: vec4f,      // rgb, star visibility
  horizon: vec4f,     // rgb, haze density
  bounce: vec4f,      // rgb from the ground, rain
  cascade: vec4f,     // three radii, shadow texel size
  size: vec4f,        // render width, height, 1/width, 1/height
  opts: vec4f,        // focus distance, blur strength, frame number, underwater depth
  look: vec4f,        // exposure, saturation, vignette, hurt
  extra: vec4f,       // wetness, light count, room count, shaft strength
  land: vec4f,        // height map origin x, z, step, unused
  movers: array<vec4f, 12>,
  rooms: array<vec4f, 36>,   // min, max, colour + shade
  lights: array<vec4f, 48>,  // position + radius, colour + flicker
  mats: array<vec4f, 64>,    // rough, metal, tile, bump, then glow, thin, sheen, 0
}
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var lin: sampler;
`;

const NOISE = /* wgsl */ `
fn h21(p: vec2f) -> f32 { let q = fract(p * vec2f(0.1031, 0.1030)); let d = dot(q, q.yx + 33.33); return fract((q.x + d) * (q.y + d + q.x)); }
fn h11(n: f32) -> f32 { return fract(sin(n * 91.345) * 47453.5453); }
fn vnoise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2f(1, 0)), u.x), mix(h21(i + vec2f(0, 1)), h21(i + vec2f(1, 1)), u.x), u.y);
}
fn fbm2(p0: vec2f) -> f32 { var p = p0; var s = 0.0; var a = 0.5; for (var i = 0; i < 5; i++) { s += a * vnoise(p); p = mat2x2f(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }
fn ign(p: vec2f, n: f32) -> f32 { let q = p + 5.588238 * (n % 64.0); return fract(52.9829189 * fract(dot(q, vec2f(0.06711056, 0.00583715)))); }
`;

const SKY = /* wgsl */ `
fn skyBase(d: vec3f) -> vec3f {
  let h = max(d.y, 0.0);
  var c = mix(F.horizon.rgb, F.zenith.rgb, 1.0 - exp(-h * 3.2));
  let s = max(dot(d, F.sunDir.xyz), 0.0);
  c += F.sunCol.rgb * (0.05 * pow(s, 6.0) + 0.09 * pow(s, 48.0));
  return mix(c, F.bounce.rgb * 0.6, smoothstep(0.0, -0.25, d.y));
}
// Air between the eye and a point, tinted towards the sun.
fn haze(col: vec3f, p: vec3f) -> vec3f {
  let v = p - F.cam.xyz; let dist = length(v); let d = v / max(dist, 0.001);
  let k = F.horizon.w;
  let low = exp(-max(min(p.y, F.cam.y), 0.0) * 0.012);
  let a = 1.0 - exp(-dist * k * (0.35 + 0.65 * low));
  let s = max(dot(d, F.sunDir.xyz), 0.0);
  let air = mix(F.horizon.rgb, F.zenith.rgb, 0.25) * 0.85 + F.sunCol.rgb * (0.10 * pow(s, 5.0));
  return mix(col, air * indoorSky(F.cam.xyz), a);
}
`;

const LIGHT = /* wgsl */ `
@group(1) @binding(0) var shadowMap: texture_depth_2d_array;
@group(1) @binding(1) var shadowCmp: sampler_comparison;
@group(1) @binding(2) var mats: texture_2d_array<f32>;

fn cloudShade(p: vec3f) -> f32 {
  let q = p.xz - F.sunDir.xz * (p.y / max(F.sunDir.y, 0.15));
  let n = fbm2(q * 0.0021 + F.cam.w * vec2f(0.006, 0.003));
  return 1.0 - 0.72 * smoothstep(0.62 - F.sunCol.w * 0.5, 0.80 - F.sunCol.w * 0.42, n);
}
fn shadowTap(uv: vec2f, z: f32, c: i32) -> f32 { return textureSampleCompareLevel(shadowMap, shadowCmp, uv, c, z); }
fn sunlight(p: vec3f, n: vec3f, px: vec2f, soft: bool) -> f32 {
  let ndl = saturate(dot(n, F.sunDir.xyz));
  for (var c = 0; c < 3; c++) {
    let texel = F.cascade[c] * 2.0 * F.cascade.w;
    let q = F.sun[c] * vec4f(p + n * texel * (1.2 + 2.2 * (1.0 - ndl)), 1.0);
    let e = max(abs(q.x), abs(q.y));
    if (e < 0.97) {
      let uv = q.xy * vec2f(0.5, -0.5) + 0.5; let z = q.z + 0.0006;
      if (!soft) { return shadowTap(uv, z, c); }
      let a = ign(px, F.opts.z) * 6.2831853; let r = F.cascade.w * (1.7 - 0.4 * f32(c));
      var s = 0.0;
      for (var i = 0; i < 7; i++) {
        let t = a + f32(i) * 2.399963; let d = sqrt((f32(i) + 0.5) / 7.0) * r * 1.5;
        s += shadowTap(uv + vec2f(cos(t), sin(t)) * d, z, c);
      }
      return s / 7.0;
    }
  }
  return 1.0;
}
// 1 outdoors, falling to 0 deep inside a room; also gives the room's own light.
struct Inside { sky: f32, glow: vec3f }
fn inside(p: vec3f) -> Inside {
  var o = Inside(1.0, vec3f(0.0));
  let n = i32(F.extra.z);
  for (var i = 0; i < n; i++) {
    let lo = F.rooms[i * 3]; let hi = F.rooms[i * 3 + 1]; let c = F.rooms[i * 3 + 2];
    let d = min(p - lo.xyz, hi.xyz - p); let e = min(d.x, min(d.y, d.z));
    let k = smoothstep(-2.0, max(lo.w, 0.5), e);
    o.sky *= 1.0 - k * c.w; o.glow = mix(o.glow, c.rgb, k);
  }
  return o;
}
fn indoorSky(p: vec3f) -> f32 { let i = inside(p); return clamp(i.sky + 0.10, 0.0, 1.0); }

struct Surf { p: vec3f, n: vec3f, alb: vec3f, rough: f32, metal: f32, thin: f32, sheen: f32, glow: f32, ao: f32 }
fn ggx(n: vec3f, v: vec3f, l: vec3f, rough: f32, f0: vec3f) -> vec3f {
  let h = normalize(v + l); let nh = saturate(dot(n, h)); let nv = max(dot(n, v), 0.02); let nl = saturate(dot(n, l)); let vh = saturate(dot(v, h));
  let a = max(rough * rough, 0.004); let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0;
  let k = (rough + 1.0) * (rough + 1.0) / 8.0;
  let g = 1.0 / ((nv * (1.0 - k) + k) * (nl * (1.0 - k) + k));
  return (f0 + (1.0 - f0) * pow(1.0 - vh, 5.0)) * min(a2 / (3.14159 * d * d) * g * 0.25 * nl, 40.0);
}
fn shade(s: Surf, px: vec2f) -> vec3f {
  let v = normalize(F.cam.xyz - s.p); let l = F.sunDir.xyz;
  let f0 = mix(vec3f(0.04), s.alb, s.metal); let dif = s.alb * (1.0 - s.metal);
  let room = inside(s.p);
  let sh = sunlight(s.p, s.n, px, true) * cloudShade(s.p);
  let nl = dot(s.n, l);
  // Leaves and petals glow when the sun is behind them.
  let through = s.thin * saturate(-nl * 0.7 + 0.35) * (0.55 + 0.9 * pow(saturate(dot(-v, l)), 3.0));
  var c = F.sunCol.rgb * sh * (dif * (saturate(nl) + through * vec3f(1.05, 1.15, 0.55)) + ggx(s.n, v, l, s.rough, f0));
  // Light from all around: sky above, ground below, both dimmer indoors.
  let up = s.n.y * 0.5 + 0.5;
  let sky = mix(F.horizon.rgb, F.zenith.rgb, 0.55) * 0.95;
  let around = mix(F.bounce.rgb, sky, up) * room.sky + room.glow * (0.55 + 0.45 * up);
  c += dif * around * s.ao;
  let r = reflect(-v, s.n); let fr = f0 + (max(vec3f(1.0 - s.rough), f0) - f0) * pow(1.0 - saturate(dot(s.n, v)), 5.0);
  let env = mix(skyBase(normalize(mix(r, s.n, s.rough * s.rough))), around, s.rough * 0.7) * mix(0.16, 1.0, room.sky) + room.glow * 0.5;
  c += env * fr * s.ao * (1.0 - 0.6 * s.rough);
  c += s.sheen * pow(1.0 - saturate(dot(s.n, v)), 3.0) * (around + F.sunCol.rgb * sh * 0.25) * (0.25 + s.alb) * 0.55;
  let n = i32(F.extra.y);
  for (var i = 0; i < n; i++) {
    let a = F.lights[i * 2]; let b = F.lights[i * 2 + 1]; let d = a.xyz - s.p; let d2 = dot(d, d);
    if (d2 > a.w * a.w) { continue; }
    let dl = d / sqrt(max(d2, 0.0001)); let w = 1.0 - d2 / (a.w * a.w);
    let k = w * w / (1.0 + d2 * 12.0 / (a.w * a.w));
    c += b.rgb * k * (dif * (saturate(dot(s.n, dl)) + s.thin * 0.3) + ggx(s.n, v, dl, max(s.rough, 0.15), f0));
  }
  return c + s.alb * s.glow * 5.0;
}
// One texel holds slope x, slope y, brightness and height. Sampled from three sides and blended.
struct Skin { n: vec3f, tone: f32, h: f32 }
fn wrapped(p: vec3f, n: vec3f, m: i32, bump: f32, tile: f32) -> Skin {
  var w = pow(abs(n), vec3f(6.0)); w /= w.x + w.y + w.z;
  let q = p / tile; let dx = dpdx(q); let dy = dpdy(q);
  var t = vec4f(0.0); var nn = vec3f(0.0);
  if (w.x > 0.02) { let s = textureSampleGrad(mats, samp, q.zy, m, dx.zy, dy.zy); t += s * w.x; let d = (s.xy - 0.5) * 2.0 * bump; nn += w.x * vec3f(n.x, n.y - d.y, n.z - d.x); }
  if (w.y > 0.02) { let s = textureSampleGrad(mats, samp, q.xz, m, dx.xz, dy.xz); t += s * w.y; let d = (s.xy - 0.5) * 2.0 * bump; nn += w.y * vec3f(n.x - d.x, n.y, n.z - d.y); }
  if (w.z > 0.02) { let s = textureSampleGrad(mats, samp, q.xy, m, dx.xy, dy.xy); t += s * w.z; let d = (s.xy - 0.5) * 2.0 * bump; nn += w.z * vec3f(n.x - d.x, n.y - d.y, n.z); }
  return Skin(normalize(nn), t.z, t.w);
}
struct Out { @location(0) col: vec4f, @location(1) vel: vec2f }
fn motion(now: vec4f, was: vec4f) -> vec2f { return (now.xy / now.w - was.xy / was.w) * vec2f(0.5, -0.5); }
`;

export const COMMON = FRAME + NOISE + LIGHT + SKY;

export const MESH = COMMON + /* wgsl */ `
struct Inst { a: vec4f, b: vec4f, c: vec4f, tint: u32, bone: u32, sway: f32, flash: f32, vel: vec4f }
@group(2) @binding(0) var<storage, read> insts: array<Inst>;
@group(2) @binding(1) var<storage, read> bones: array<vec4f>;
struct VIn { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) c: vec4f, @location(3) m: vec4u }
struct VOut { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) c: vec4f, @location(3) o: vec3f, @location(4) on: vec3f, @location(5) @interpolate(flat) mat: u32, @location(6) now: vec4f, @location(7) was: vec4f, @location(8) @interpolate(flat) flash: vec2f }
struct Posed { w: vec3f, n: vec3f, scale: f32 }
fn pose(i: Inst, v: VIn) -> Posed {
  var p = vec4f(v.p, 1.0); var n = v.n.xyz;
  let base = i.bone & 0xffffffu;
  if (base != 0xffffffu) {
    let j = (base + v.m.y) * 3u; let k = (base + v.m.z) * 3u; let t = f32(v.m.w) / 255.0;
    let r0 = mix(bones[k], bones[j], t); let r1 = mix(bones[k + 1u], bones[j + 1u], t); let r2 = mix(bones[k + 2u], bones[j + 2u], t);
    p = vec4f(dot(r0, p), dot(r1, p), dot(r2, p), 1.0); n = vec3f(dot(r0.xyz, n), dot(r1.xyz, n), dot(r2.xyz, n));
  }
  var w = vec3f(dot(i.a, p), dot(i.b, p), dot(i.c, p));
  if (i.sway > 0.0) {
    let h = max(v.p.y, 0.0); let root = vec2f(i.a.w, i.c.w);
    let g = vnoise(root * 0.03 - F.cam.w * vec2f(0.9, 0.4)) - 0.35;
    let k = i.sway * h * h * 0.012 * F.sunDir.w;
    w.x += k * (g + 0.25 * sin(F.cam.w * 2.1 + root.x)); w.z += k * (g * 0.5 + 0.2 * sin(F.cam.w * 1.7 + root.y));
  }
  let s = length(vec3f(i.a.x, i.b.x, i.c.x));
  let sy = length(vec3f(i.a.y, i.b.y, i.c.y)); let sz = length(vec3f(i.a.z, i.b.z, i.c.z));
  let q = n / vec3f(s * s, sy * sy, sz * sz);
  return Posed(w, normalize(vec3f(dot(i.a.xyz, q), dot(i.b.xyz, q), dot(i.c.xyz, q))), s);
}
@vertex fn vs(v: VIn, @builtin(instance_index) k: u32) -> VOut {
  let i = insts[k]; let q = pose(i, v); var o: VOut;
  o.w = q.w; o.n = q.n; o.pos = F.vp * vec4f(q.w, 1.0); o.now = F.vpClean * vec4f(q.w, 1.0); o.was = F.vpPrev * vec4f(q.w - i.vel.xyz, 1.0);
  let t = unpack4x8unorm(i.tint);
  o.c = vec4f(v.c.rgb * v.c.rgb * t.rgb * t.rgb * 4.0, t.a); o.o = v.p * q.scale; o.on = v.n.xyz;
  let over = i.bone >> 24u; o.mat = select(v.m.x, over - 1u, over > 0u);
  o.flash = vec2f(i.flash, i.vel.w);
  return o;
}
fn surface(i: VOut, front: bool) -> Surf {
  let a = F.mats[i.mat * 2u]; let b = F.mats[i.mat * 2u + 1u];
  // Wood that is not the colour of wood has been painted, and paint fills the grain.
  let paint = select(0.0, 0.8 * smoothstep(1.75, 1.35, i.c.r / max(i.c.b, 0.001)), i.mat == 1u);
  var k = wrapped(i.o, normalize(i.on), i32(i.mat), a.w * (1.0 - paint * 0.8), a.z);
  k.tone = mix(k.tone, 0.5, paint); k.h = mix(k.h, 0.6, paint);
  // Carry the bent object-space normal into the world with the smallest rotation that lines up the smooth ones.
  let gn = normalize(i.n); let d = k.n - normalize(i.on);
  var t = normalize(cross(select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(i.on.y) > 0.9), normalize(i.on)));
  let bt = cross(normalize(i.on), t);
  var tw = normalize(cross(select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(gn.y) > 0.9), gn)); let bw = cross(gn, tw);
  var n = normalize(gn + tw * dot(d, t) + bw * dot(d, bt));
  if (!front) { n = -n; }
  let wet = F.extra.x * saturate(gn.y * 1.5) * inside(i.w).sky;
  let alb = i.c.rgb * k.tone * 2.0 * (1.0 - 0.35 * wet);
  let edge = pow(1.0 - saturate(dot(n, normalize(F.cam.xyz - i.w))), 2.0);
  let alb2 = mix(alb, vec3f(1.0, 0.25, 0.15), saturate(i.flash.x) * 0.65);
  return Surf(i.w, n, alb2, clamp(mix(a.x + (0.5 - k.h) * 0.25, 0.08, wet * 0.8), 0.04, 1.0), a.y, b.y, b.z, b.x + edge * i.flash.y, 0.55 + 0.45 * smoothstep(0.0, 0.5, k.h));
}
@fragment fn fs(i: VOut, @builtin(front_facing) front: bool) -> Out {
  // Things close to the lens dissolve instead of filling the view.
  if (i.c.a < 0.98 && ign(i.pos.xy, F.opts.z) > i.c.a) { discard; }
  let s = surface(i, front);
  return Out(vec4f(haze(shade(s, i.pos.xy), i.w), 1.0), motion(i.now, i.was));
}
@fragment fn fsGlass(i: VOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let s = surface(i, front); let f = pow(1.0 - saturate(dot(s.n, normalize(F.cam.xyz - s.p))), 3.0);
  let a = clamp(i.c.a + f * 0.5, 0.0, 1.0);
  return vec4f(haze(shade(s, i.pos.xy), i.w) * a, a);
}
@group(3) @binding(0) var<uniform> C: vec4u;
struct SOut { @builtin(position) pos: vec4f }
@vertex fn vsShadow(v: VIn, @builtin(instance_index) k: u32) -> SOut {
  var p = F.sun[C.x] * vec4f(pose(insts[k], v).w, 1.0); p.z = min(p.z, 1.0); return SOut(p);
}
`;

export const GRASS = COMMON + /* wgsl */ `
@group(2) @binding(0) var<storage, read> blades: array<vec4f>;
@group(2) @binding(1) var cutMap: texture_2d<f32>;
struct VOut { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) t: vec2f, @location(4) now: vec4f, @location(5) was: vec4f }
struct Blade { w: vec3f, n: vec3f, c: vec3f, t: vec2f }
fn grow(v: u32, k: u32, segs: u32) -> Blade {
  let b = blades[k]; let q = unpack4x8unorm(bitcast<u32>(b.w)); let r = unpack4x8unorm(bitcast<u32>(b.w)).w;
  let uv = (b.xz - F.land.xy) / F.land.z; let cut = textureLoad(cutMap, vec2i(uv * 0.5), 0).x;
  let dist = distance(b.xyz, F.cam.xyz);
  let h = (2.2 + q.y * 7.5) * cut; let wide = (0.17 + 0.16 * q.y) * (1.0 + dist * 0.006);
  let yaw = q.x * 6.2831853; let row = min((v + 0u) / 2u, segs); let side = select(1.0, -1.0, (v & 1u) == 0u);
  let t = f32(row) / f32(segs);
  let dir = vec2f(cos(yaw), sin(yaw)); let acr = vec2f(-dir.y, dir.x);
  let gust = vnoise(b.xz * 0.022 - F.cam.w * vec2f(0.8, 0.35)) ;
  let gust2 = vnoise(b.xz * 0.15 - F.cam.w * vec2f(1.6, 0.9));
  var lean = dir * (0.22 + 0.5 * r) * h * 0.42 + vec2f(0.8, 0.35) * (gust - 0.30) * h * 0.55 * F.sunDir.w + vec2f(0.5, -0.3) * (gust2 - 0.5) * h * 0.16 * F.sunDir.w;
  var press = 0.0;
  for (var i = 0; i < 12; i++) {
    let m = F.movers[i]; if (m.w <= 0.0) { continue; }
    let d = b.xz - m.xz; let l = length(d); let near = 1.0 - smoothstep(m.w * 0.35, m.w, l);
    if (near > 0.0 && m.y < b.y + h + 1.0 && m.y > b.y - 3.0) { lean += d / max(l, 0.05) * near * h * 0.75; press = max(press, near); }
  }
  let l2 = min(length(lean) / max(h, 0.01), 0.96); let ln = select(vec2f(0.0), normalize(lean), length(lean) > 0.0001);
  let bend = pow(t, 1.8) * l2;
  let y = h * t * sqrt(1.0 - bend * bend * 0.85) * (1.0 - 0.35 * press * t);
  let c = b.xyz + vec3f(ln.x * bend * h, y - 0.15, ln.y * bend * h);
  let w = c + vec3f(acr.x, 0.0, acr.y) * side * wide * (1.0 - pow(t, 2.2)) ;
  let face = normalize(vec3f(dir.x, 0.35 + bend, dir.y) + vec3f(acr.x, 0.0, acr.y) * side * 0.45);
  let patchy = vnoise(b.xz * 0.018 + 7.0);
  let dry = smoothstep(0.80, 1.0, q.z);
  var col = mix(vec3f(0.055, 0.165, 0.022), vec3f(0.135, 0.285, 0.035), q.z * 0.75 + patchy * 0.35);
  col = mix(col, vec3f(0.34, 0.29, 0.10), dry * 0.75);
  return Blade(w, face, col, vec2f(t, side));
}
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> VOut { return fill(grow(v, k, 5u)); }
@vertex fn vsMid(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> VOut { return fill(grow(v, k, 2u)); }
@vertex fn vsFar(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> VOut { return fill(grow(v, k, 1u)); }
fn fill(b: Blade) -> VOut {
  var o: VOut; o.w = b.w; o.n = b.n; o.c = b.c; o.t = b.t; o.pos = F.vp * vec4f(b.w, 1.0); o.now = F.vpClean * vec4f(b.w, 1.0); o.was = F.vpPrev * vec4f(b.w, 1.0); return o;
}
@fragment fn fs(i: VOut, @builtin(front_facing) front: bool) -> Out {
  var n = normalize(i.n); let v = normalize(F.cam.xyz - i.w); if (dot(n, v) < 0.0) { n = -n; }
  let far = saturate(distance(i.w, F.cam.xyz) / 160.0);
  n = normalize(mix(n, vec3f(0.0, 1.0, 0.0), 0.35 + 0.5 * far));
  let rib = 1.0 - 0.22 * smoothstep(0.35, 0.0, abs(i.t.y));
  let line = 0.93 + 0.07 * sin(i.t.y * 26.0);
  let base = mix(0.16, 1.0, smoothstep(0.0, 0.75, i.t.x));
  let col = i.c * rib * line * mix(0.75, 1.55, i.t.x);
  let s = Surf(i.w, n, col, 0.42, 0.0, 0.85, 0.12, 0.0, base);
  var c = shade(s, i.pos.xy) * mix(0.45, 1.0, base);
  return Out(vec4f(haze(c, i.w), 1.0), motion(i.now, i.was));
}
@group(3) @binding(0) var<uniform> C: vec4u;
struct SOut { @builtin(position) pos: vec4f }
@vertex fn vsShadow(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> SOut {
  var p = F.sun[C.x] * vec4f(grow(v, k, 2u).w, 1.0); p.z = min(p.z, 1.0); return SOut(p);
}
`;

export const LAND = COMMON + /* wgsl */ `
@group(2) @binding(0) var heights: texture_2d<f32>;
@group(2) @binding(1) var splat: texture_2d<f32>;
@group(2) @binding(2) var<storage, read> tiles: array<vec4f>;
@group(2) @binding(3) var cutMap: texture_2d<f32>;
struct VOut { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) now: vec4f, @location(2) was: vec4f }
fn hAt(g: vec2f) -> f32 { let s = vec2i(textureDimensions(heights)) - 1; return textureLoad(heights, clamp(vec2i(g), vec2i(0), s), 0).x; }
fn place(v: u32, k: u32) -> vec3f {
  // A grid of 32 quads with a skirt one quad wide hanging round the edge, so levels of detail never show a crack.
  let t = tiles[k]; let n = u32(t.w); let side = n + 3u;
  let c = vec2f(f32(v % side), f32(v / side)) - 1.0; let q = clamp(c, vec2f(0.0), vec2f(f32(n)));
  let g = t.xy + q * t.z; let skirt = select(0.0, -t.z * 1.5, any(c != q));
  return vec3f(F.land.x + g.x * F.land.z, hAt(g) + skirt, F.land.y + g.y * F.land.z);
}
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> VOut {
  var o: VOut; o.w = place(v, k); o.pos = F.vp * vec4f(o.w, 1.0); o.now = F.vpClean * vec4f(o.w, 1.0); o.was = F.vpPrev * vec4f(o.w, 1.0); return o;
}
fn layer(p: vec2f, m: i32, dx: vec2f, dy: vec2f) -> vec4f { let t = F.mats[m * 2].z; return textureSampleGrad(mats, samp, p / t, m, dx / t, dy / t); }
@fragment fn fs(i: VOut) -> Out {
  let g = (i.w.xz - F.land.xy) / F.land.z; let uv = (g + 0.5) / vec2f(textureDimensions(heights));
  let e = 1.0 / vec2f(textureDimensions(heights));
  let hx = textureSampleLevel(heights, lin, uv + vec2f(e.x, 0), 0).x - textureSampleLevel(heights, lin, uv - vec2f(e.x, 0), 0).x;
  let hz = textureSampleLevel(heights, lin, uv + vec2f(0, e.y), 0).x - textureSampleLevel(heights, lin, uv - vec2f(0, e.y), 0).x;
  var n = normalize(vec3f(-hx, 4.0, -hz));
  var w = textureSampleLevel(splat, lin, uv, 0); let cut = textureSampleLevel(cutMap, lin, uv, 0).x;
  let dx = dpdx(i.w.xz); let dy = dpdy(i.w.xz); let p = i.w.xz;
  // x lawn, y sand, z stone, w planting mix; what is left is bare soil. Heights decide who wins at the edges.
  let soil0 = max(0.0, 1.0 - w.x - w.y - w.z - w.w); let lawn = w.x;
  // Between the blades it is mostly crumbly earth, with mats of dead grass here and there.
  let mat = lawn * smoothstep(0.50, 0.78, fbm2(p * 0.085 + 3.0)); let soil = soil0 + (lawn - mat); w.x = mat;
  let a = layer(p, 3, dx, dy); let rp = mat2x2f(0.83, 0.56, -0.56, 0.83); let b = layer(rp * p, 20, rp * dx, rp * dy); let c = layer(p, 19, dx, dy); let d = layer(p, 4, dx, dy); let f = layer(p * 0.7, 3, dx, dy);
  var k = array<f32, 5>(soil + a.w * 0.4 * step(0.01, soil), w.x + b.w * 0.4 * step(0.01, w.x), w.y + c.w * 0.4 * step(0.01, w.y), w.z + d.w * 0.4 * step(0.01, w.z), w.w + f.w * 0.4 * step(0.01, w.w));
  let top = max(max(k[0], k[1]), max(k[2], max(k[3], k[4]))) - 0.22; var sum = 0.0;
  for (var j = 0; j < 5; j++) { k[j] = max(k[j] - top, 0.0); sum += k[j]; }
  let big = fbm2(p * 0.02);
  let tx = (a * k[0] + b * k[1] + c * k[2] + d * k[3] + f * k[4]) / sum;
  let ca = mix(vec3f(0.155, 0.085, 0.045), vec3f(0.135, 0.095, 0.045), lawn); let cb = mix(vec3f(0.13, 0.105, 0.035), vec3f(0.085, 0.13, 0.03), big); let cc = vec3f(0.62, 0.47, 0.28); let cd = vec3f(0.36, 0.35, 0.33); let cf = vec3f(0.085, 0.048, 0.03);
  var alb = (ca * k[0] + cb * k[1] + cc * k[2] + cd * k[3] + cf * k[4]) / sum * tx.z * 2.0 * (0.8 + 0.4 * big);
  let bump = 1.7; n = normalize(n + vec3f(-(tx.x - 0.5) * 2.0 * bump, 0.0, -(tx.y - 0.5) * 2.0 * bump));
  // Far lawn: the ground takes on the colour of the blades that are no longer drawn.
  let far = smoothstep(110.0, 230.0, distance(i.w, F.cam.xyz)) * lawn;
  alb = mix(alb, mix(vec3f(0.075, 0.17, 0.025), vec3f(0.13, 0.24, 0.035), big) * (0.7 + 0.6 * tx.w), far);
  let wet = F.extra.x * (1.0 - 0.4 * tx.w) * inside(i.w).sky; let pud = wet * smoothstep(0.55, 0.35, tx.w) * smoothstep(0.35, 0.7, big);
  let shadeUnder = mix(1.0, 0.66, lawn * (1.0 - far) * cut);
  n = normalize(mix(n, vec3f(0, 1, 0), pud * 0.9));
  let s = Surf(i.w, n, alb * (1.0 - 0.45 * wet), mix(0.93, 0.06, max(pud, wet * 0.35)), 0.0, 0.0, 0.06, 0.0, (0.45 + 0.55 * tx.w) * shadeUnder);
  return Out(vec4f(haze(shade(s, i.pos.xy), i.w), 1.0), motion(i.now, i.was));
}
@group(3) @binding(0) var<uniform> C: vec4u;
struct SOut { @builtin(position) pos: vec4f }
@vertex fn vsShadow(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> SOut { var p = F.sun[C.x] * vec4f(place(v, k), 1.0); p.z = min(p.z, 1.0); return SOut(p); }
`;

const FULL = /* wgsl */ `
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return VO(vec4f(p * 2.0 - 1.0, 0.0, 1.0), vec2f(p.x, 1.0 - p.y)); }
fn worldAt(uv: vec2f, z: f32) -> vec3f { let q = F.inv * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, max(z, 0.0000001), 1.0); return q.xyz / q.w; }
fn rayAt(uv: vec2f) -> vec3f { return normalize(F.fwd.xyz + F.right.xyz * (uv.x * 2.0 - 1.0) * F.right.w + F.up.xyz * (1.0 - uv.y * 2.0) * F.up.w); }
`;

export const SKYBOX = COMMON + FULL + /* wgsl */ `
@fragment fn fs(i: VO) -> Out {
  let d = rayAt(i.uv); var c = skyBase(d);
  let s = dot(d, F.sunDir.xyz);
  c += F.sunCol.rgb * (smoothstep(0.99955, 0.99985, s) * 30.0) * (1.0 - F.sunCol.w * 0.85);
  if (d.y > 0.01) {
    let p = d.xz / (d.y + 0.12);
    if (F.zenith.w > 0.01) { let q = floor(p * 190.0); let r = h21(q); c += vec3f(0.8, 0.9, 1.0) * step(0.9965, r) * F.zenith.w * smoothstep(0.02, 0.3, d.y) * (0.6 + 0.4 * sin(F.cam.w * 2.0 + r * 900.0)); }
    let q = p * 1.15 + F.cam.w * vec2f(0.006, 0.003);
    let n = fbm2(q + 0.35 * fbm2(q * 2.3)); let cover = 0.60 - F.sunCol.w * 0.42;
    let a = smoothstep(cover, cover + 0.24, n) * smoothstep(0.01, 0.16, d.y);
    let lit = fbm2(q + F.sunDir.xz * 0.09); let thick = saturate((n - lit) * 3.0 + 0.55);
    let cl = mix(F.horizon.rgb * 0.75 + F.zenith.rgb * 0.25, F.sunCol.rgb * 0.42 + F.horizon.rgb * 0.55, thick) * (1.0 - 0.45 * F.sunCol.w * smoothstep(0.4, 0.9, n));
    c = mix(c, cl + F.sunCol.rgb * 0.25 * pow(max(s, 0.0), 12.0) * (1.0 - a * 0.6), a * 0.92);
  }
  let q = F.vpPrev * vec4f(F.cam.xyz + d * 5000.0, 1.0);
  return Out(vec4f(c, 1.0), i.uv - (q.xy / q.w * vec2f(0.5, -0.5) + 0.5));
}`;

export const WATER = COMMON + /* wgsl */ `
@group(2) @binding(0) var<storage, read> pools: array<vec4f>;  // centre + half width, half depth + kind + clarity + phase
@group(2) @binding(1) var scene: texture_2d<f32>;
@group(2) @binding(2) var depth: texture_depth_2d;
struct VOut { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) @interpolate(flat) k: vec4f, @location(2) q: vec2f }
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> VOut {
  let a = pools[k * 2u]; let b = pools[k * 2u + 1u];
  let quad = v / 6u; let c = array<vec2f, 6>(vec2f(0, 0), vec2f(0, 1), vec2f(1, 0), vec2f(1, 0), vec2f(0, 1), vec2f(1, 1))[v % 6u];
  let g = (vec2f(f32(quad % 48u), f32(quad / 48u)) + c) / 48.0 * 2.0 - 1.0;
  var p = vec3f(a.x + g.x * a.w, a.y, a.z + g.y * b.x);
  p.y += b.y * (sin(p.x * 0.35 + F.cam.w * 1.7) * 0.5 + sin(p.z * 0.29 - F.cam.w * 1.3) * 0.5 + sin((p.x + p.z) * 0.8 + F.cam.w * 2.6) * 0.2);
  return VOut(F.vp * vec4f(p, 1.0), p, b, g);
}
fn worldAt(uv: vec2f, z: f32) -> vec3f { let q = F.inv * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, max(z, 0.0000001), 1.0); return q.xyz / q.w; }
fn rip(p: vec2f) -> f32 { let t = F.cam.w; return vnoise(p * 0.5 + t * vec2f(0.5, 0.3)) + 0.5 * vnoise(p * 1.3 - t * vec2f(0.6, 0.8)) + 0.22 * vnoise(p * 3.4 + t * vec2f(1.1, -0.9)); }
@fragment fn fs(i: VOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  if (i.k.w > 0.5 && dot(i.q, i.q) > 0.92 + 0.12 * vnoise(i.w.xz * 0.35)) { discard; }
  let e = 0.18; let h = rip(i.w.xz); var amp = 0.5 + i.k.y * 0.8;
  var g = vec2f(rip(i.w.xz + vec2f(e, 0)) - h, rip(i.w.xz + vec2f(0, e)) - h) / e * amp * 0.35;
  if (F.bounce.w > 0.02) {
    for (var j = 0; j < 3; j++) { let c = i.w.xz * 0.28 + f32(j) * 17.3; let id = floor(c); let r = h21(id); let q = fract(c) - 0.5 - (vec2f(h21(id + 3.0), h21(id + 5.0)) - 0.5) * 0.5; let t = fract(F.cam.w * 1.1 + r); let d = length(q); g += normalize(q + 0.0001) * sin((d - t * 0.5) * 60.0) * smoothstep(0.08, 0.0, abs(d - t * 0.5)) * (1.0 - t) * F.bounce.w * 0.6; }
  }
  var n = normalize(vec3f(-g.x, 1.0, -g.y)); let v = normalize(F.cam.xyz - i.w); let below = v.y < 0.0; if (below) { n = -n; }
  let uv = i.pos.xy * F.size.zw;
  let own = distance(F.cam.xyz, i.w); var ruv = uv + n.xz * 0.05 / (1.0 + own * 0.05);
  var back = worldAt(ruv, textureLoad(depth, vec2i(ruv * F.size.xy), 0));
  if (distance(F.cam.xyz, back) < own) { ruv = uv; back = worldAt(uv, textureLoad(depth, vec2i(i.pos.xy), 0)); }
  let thick = distance(back, i.w); let seen = textureSampleLevel(scene, lin, ruv, 0.0).rgb;
  let clear = i.k.z; let absorb = exp(-thick * vec3f(0.085, 0.022, 0.014) * clear);
  let deep = vec3f(0.01, 0.10, 0.13) * (F.zenith.rgb * 0.7 + F.sunCol.rgb * 0.18) * inside(i.w).sky + vec3f(0.01, 0.03, 0.035) * inside(i.w).glow;
  var c = seen * absorb + deep * (1.0 - absorb);
  let caust = pow(saturate(1.0 - abs(rip(back.xz * 0.9 + 3.0) - 0.85) * 2.4), 6.0) * smoothstep(0.0, 3.0, thick) * exp(-thick * 0.05);
  let sh = sunlight(i.w, vec3f(0, 1, 0), i.pos.xy, false) * cloudShade(i.w);
  c += caust * F.sunCol.rgb * sh * 0.16 * absorb;
  let fr = 0.02 + 0.98 * pow(1.0 - saturate(abs(dot(n, v))), 5.0); let r = reflect(-v, n);
  let room = inside(i.w); let sky = skyBase(vec3f(r.x, abs(r.y), r.z)) * mix(0.1, 1.0, room.sky) + room.glow * 0.4;
  if (!below) { c = mix(c, sky, fr); c += F.sunCol.rgb * sh * pow(saturate(dot(n, normalize(v + F.sunDir.xyz))), 420.0) * 14.0; }
  else { c = mix(c, deep * 1.6, saturate(fr * 1.5)); }
  let foam = smoothstep(1.1, 0.0, thick) * smoothstep(0.35, 0.8, vnoise(i.w.xz * 1.6 + F.cam.w * 0.4) + 0.35);
  c = mix(c, (F.sunCol.rgb * sh * 0.5 + F.zenith.rgb * 0.5) * 0.8 * room.sky + room.glow, foam * 0.55);
  return vec4f(haze(c, i.w), 1.0);
}`;

export const PARTS = COMMON + /* wgsl */ `
struct Part { p: vec4f, v: vec4f, c: u32, kind: f32, spin: f32, lit: f32 }
@group(2) @binding(0) var<storage, read> parts: array<Part>;
struct VOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) c: vec4f, @location(2) @interpolate(flat) k: vec2f, @location(3) w: vec3f }
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> VOut {
  let q = parts[k]; let c = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1))[v];
  let cs = cos(q.spin); let sn = sin(q.spin); var r = vec2f(c.x * cs - c.y * sn, c.x * sn + c.y * cs) * q.p.w;
  var w = q.p.xyz + F.right.xyz * r.x + F.up.xyz * r.y;
  if (q.v.w > 0.0) { let d = normalize(q.v.xyz); let side = normalize(cross(d, F.cam.xyz - q.p.xyz)); w = q.p.xyz + side * c.x * q.p.w + d * c.y * q.v.w; }
  // A ring with no light of its own is a ripple or a shock, and lies on the ground.
  if (q.kind == 4.0 && q.lit == 0.0) { w = q.p.xyz + vec3f(c.x, 0.0, c.y) * q.p.w; }
  let t = unpack4x8unorm(q.c); var o: VOut; o.pos = F.vp * vec4f(w, 1.0); o.uv = c; o.c = vec4f(t.rgb * t.rgb, t.a); o.k = vec2f(q.kind, q.lit); o.w = w;
  // A puff right against the lens would be all anybody could see.
  o.c.a *= smoothstep(0.8, 3.2, distance(q.p.xyz, F.cam.xyz) / max(q.p.w, 0.05)) * smoothstep(0.3, 1.2, distance(q.p.xyz, F.cam.xyz)); return o;
}
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let d = length(i.uv); var a = 0.0; var add = 0.0; var col = i.c.rgb;
  let k = i32(i.k.x);
  if (k == 0) { a = smoothstep(1.0, 0.0, d); a *= a; }                         // soft puff
  else if (k == 1) { a = smoothstep(1.0, 0.85, d); col *= 0.75 + 0.5 * saturate(i.uv.y); } // solid crumb
  else if (k == 2) { a = pow(smoothstep(1.0, 0.0, d), 3.0); add = 1.0; }          // glow
  else if (k == 3) { a = smoothstep(1.0, 0.6, abs(i.uv.x)) * smoothstep(1.0, 0.2, abs(i.uv.y)) * 0.5; add = 0.3; } // streak
  else if (k == 4) { let r = abs(d - 0.8); a = smoothstep(0.2, 0.0, r); add = 0.6; } // ring
  else if (k == 6) { // a falling drop: fat at the bottom, clear in the middle, bright at the rim
    let u = i.uv.y * 0.5 + 0.5; let wide = sqrt(saturate(u * (1.0 - u) * 4.0)) * mix(0.35, 1.0, u); let x = abs(i.uv.x) / max(wide, 0.02);
    // It shows the sky upside down: dark at the top and sides, bright below.
    a = smoothstep(1.0, 0.8, x) * 0.85; col *= mix(0.18, 2.6, smoothstep(0.25, 0.9, u) * smoothstep(1.0, 0.35, x)); col += smoothstep(0.3, 0.0, length((i.uv - vec2f(-0.3, 0.2)) * vec2f(1.0, 2.0))) * 4.0; }
  else { let s = abs(i.uv.x) * abs(i.uv.y); a = smoothstep(0.09, 0.0, s) * smoothstep(1.0, 0.1, d); add = 1.0; } // glint
  a *= i.c.a; if (a < 0.003) { discard; }
  let room = inside(i.w);
  let light = mix((F.sunCol.rgb * 0.30 * cloudShade(i.w) + F.zenith.rgb * 0.6) * room.sky + room.glow, vec3f(1.0), i.k.y);
  return vec4f(col * light * a * (1.0 + add * 2.0), a * (1.0 - add));
}`;

export const POST = FRAME + NOISE + `
fn indoorSky(p: vec3f) -> f32 { return 1.0; }
` + FULL + /* wgsl */ `
@group(1) @binding(0) var tA: texture_2d<f32>;
@group(1) @binding(1) var tB: texture_2d<f32>;
@group(1) @binding(2) var tC: texture_2d<f32>;
@group(1) @binding(3) var tD: texture_2d<f32>;
@group(1) @binding(4) var tE: texture_2d<f32>;
@group(1) @binding(5) var depth: texture_depth_2d;
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn dist(uv: vec2f) -> f32 { let z = textureLoad(depth, vec2i(uv * vec2f(textureDimensions(depth))), 0); return F.fwd.w / max(z, 0.0000001); }

// Ambient occlusion from depth, half size.
@fragment fn fsAO(i: VO) -> @location(0) vec4f {
  let d = dist(i.uv); if (d > 700.0) { return vec4f(1.0, d, 0, 0); }
  let px = 2.0 * F.size.zw; let p = worldAt(i.uv, F.fwd.w / d);
  let l = worldAt(i.uv - vec2f(px.x, 0), F.fwd.w / dist(i.uv - vec2f(px.x, 0))); let r = worldAt(i.uv + vec2f(px.x, 0), F.fwd.w / dist(i.uv + vec2f(px.x, 0)));
  let u = worldAt(i.uv - vec2f(0, px.y), F.fwd.w / dist(i.uv - vec2f(0, px.y))); let b = worldAt(i.uv + vec2f(0, px.y), F.fwd.w / dist(i.uv + vec2f(0, px.y)));
  let dx = select(r - p, p - l, distance(l, p) < distance(r, p)); let dy = select(b - p, p - u, distance(u, p) < distance(b, p));
  let n = normalize(cross(dy, dx));
  let reach = clamp(d * 0.11, 0.7, 14.0); let a0 = ign(i.pos.xy, F.opts.z) * 6.2831853; let j = ign(i.pos.yx + 31.0, F.opts.z + 7.0); var occ = 0.0;
  let sr = reach / (d * F.up.w) * 0.5;
  for (var k = 0; k < 10; k++) {
    let t = (f32(k) + j) / 10.0; let a = a0 + f32(k) * 2.399963; let o = vec2f(cos(a) * F.size.y / F.size.x, sin(a)) * sr * t;
    let q = worldAt(i.uv + o, F.fwd.w / dist(i.uv + o)); let e = q - p; let m = length(e);
    occ += saturate(dot(n, e / max(m, 0.001)) - 0.12) * smoothstep(reach * 1.3, reach * 0.3, m);
  }
  return vec4f(pow(saturate(1.0 - occ * 0.19), 1.6), d, 0, 0);
}
@fragment fn fsAOBlur(i: VO) -> @location(0) vec4f {
  let s = vec2i(textureDimensions(tA)); let c = vec2i(i.pos.xy); let m = textureLoad(tA, c, 0); var t = 0.0; var w = 0.0;
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) { let q = textureLoad(tA, clamp(c + vec2i(x, y), vec2i(0), s - 1), 0); let k = exp(-abs(q.y - m.y) / (0.04 * m.y + 0.02)); t += q.x * k; w += k; } }
  return vec4f(t / w, m.y, 0, 0);
}
// Temporal smoothing: this frame's pixel blended into where it was last frame.
@fragment fn fsTAA(i: VO) -> @location(0) vec4f {
  let s = vec2i(textureDimensions(tA)); let c = vec2i(i.pos.xy);
  var m1 = vec3f(0.0); var m2 = vec3f(0.0); var here = vec3f(0.0); var near = 0.0; var at = c;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let q = clamp(c + vec2i(x, y), vec2i(0), s - 1); let r = textureLoad(tA, q, 0).rgb; let k = r / (1.0 + lum(r)); m1 += k; m2 += k * k; if (x == 0 && y == 0) { here = k; }
    let z = textureLoad(depth, q, 0); if (z > near) { near = z; at = q; }
  } }
  m1 /= 9.0; let sd = sqrt(max(m2 / 9.0 - m1 * m1, vec3f(0.0)));
  let v = textureLoad(tC, at, 0).xy; let uv = i.uv - v;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || F.opts.z < 2.0) { return vec4f(here / max(1.0 - lum(here), 0.001), 1.0); }
  var h = textureSampleLevel(tB, lin, uv, 0.0).rgb; h = h / (1.0 + lum(h)); h = clamp(h, m1 - sd * 1.25, m1 + sd * 1.25);
  let fast = saturate(length(v * F.size.xy) * 0.04); 
  // Spray and splinters leave their mark in alpha: they have no history worth keeping, so the new picture wins.
  let live = 1.0 - textureLoad(tA, c, 0).a; let o = mix(h, here, max(mix(0.09, 0.28, fast), saturate(live * 1.5)));
  return vec4f(max(o / max(1.0 - lum(o), 0.001), vec3f(0.0)), 1.0);
}
// Bloom: a soft threshold on the way in, then a chain down and back up.
@fragment fn fsBright(i: VO) -> @location(0) vec4f {
  let p = 1.0 / vec2f(textureDimensions(tA)); var c = vec3f(0.0); var w = 0.0;
  for (var k = 0; k < 4; k++) { let o = vec2f(f32(k & 1) * 2.0 - 1.0, f32(k >> 1) * 2.0 - 1.0) * p; let q = textureSampleLevel(tA, lin, i.uv + o, 0.0).rgb; let g = 1.0 / (1.0 + lum(q)); c += q * g; w += g; }
  c /= w; let l = lum(c) * F.look.x; return vec4f(min(c, vec3f(40.0)) * smoothstep(0.7, 2.4, l), 1.0);
}
@fragment fn fsDown(i: VO) -> @location(0) vec4f {
  let p = 1.0 / vec2f(textureDimensions(tA));
  return (textureSampleLevel(tA, lin, i.uv, 0.0) * 4.0 + textureSampleLevel(tA, lin, i.uv + p, 0.0) + textureSampleLevel(tA, lin, i.uv - p, 0.0) + textureSampleLevel(tA, lin, i.uv + vec2f(p.x, -p.y), 0.0) + textureSampleLevel(tA, lin, i.uv + vec2f(-p.x, p.y), 0.0)) / 8.0;
}
@fragment fn fsUp(i: VO) -> @location(0) vec4f {
  let p = 1.0 / vec2f(textureDimensions(tA)); var c = vec4f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { c += textureSampleLevel(tA, lin, i.uv + vec2f(f32(x), f32(y)) * p, 0.0) * f32((2 - abs(x)) * (2 - abs(y))); } }
  return vec4f(c.rgb / 16.0, 1.0);
}
// Lens blur, half size. Alpha carries how blurred the pixel is.
fn coc(d: f32) -> f32 {
  let f = F.opts.x; let far = smoothstep(0.0, 1.0, (d - f * 2.0 - 14.0) / (f * 14.0 + 170.0)); let near = smoothstep(f * 0.55, f * 0.12, d);
  return max(far, near * 0.8) * F.opts.y;
}
@fragment fn fsBlur(i: VO) -> @location(0) vec4f {
  let me = coc(dist(i.uv)); let asp = F.size.y / F.size.x; let a0 = ign(i.pos.xy, F.opts.z) * 6.2831853; var c = vec3f(0.0); var w = 0.0; var spread = 0.0;
  for (var k = 0; k < 22; k++) {
    let r = sqrt((f32(k) + 0.5) / 22.0); let a = a0 + f32(k) * 2.399963; let o = vec2f(cos(a) * asp, sin(a)) * r * 0.017 * F.opts.y;
    let uv = i.uv + o; let b = coc(dist(uv)); let reach = smoothstep(r - 0.25, r + 0.1, max(b, me * 0.6) / max(F.opts.y, 0.01) + 0.05);
    let q = min(textureSampleLevel(tA, lin, uv, 0.0).rgb, vec3f(30.0)); let g = reach * (1.0 + 0.6 * smoothstep(1.0, 5.0, lum(q))); c += q * g; w += g; spread += b * reach;
  }
  return vec4f(c / max(w, 0.001), max(me, spread / 22.0));
}
fn film(x0: vec3f) -> vec3f { // AgX-like curve: gentle highlights, saturated greens stay green
  let m = mat3x3f(0.842479, 0.0423283, 0.0423757, 0.0784336, 0.878469, 0.0784336, 0.0792238, 0.0791661, 0.879142);
  var x = m * x0; x = clamp((log2(max(x, vec3f(1e-10))) + 12.47393) / 16.5, vec3f(0.0), vec3f(1.0));
  let x2 = x * x; let x4 = x2 * x2; var c = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
  let l = lum(c); c = pow(max(c, vec3f(0.0)), vec3f(1.16)); c = l + (c - l) * 1.34;
  let k = mat3x3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  return clamp(k * c, vec3f(0.0), vec3f(1.0));
}
@fragment fn fsFinal(i: VO) -> @location(0) vec4f {
  let p = F.size.zw; let mid = textureSampleLevel(tA, lin, i.uv, 0.0).rgb;
  let blur = textureSampleLevel(tB, lin, i.uv, 0.0); let bl = select(0.0, smoothstep(0.02, 0.35, blur.a), F.opts.y > 0.01);
  let ring = textureSampleLevel(tA, lin, i.uv + vec2f(p.x, 0), 0.0).rgb + textureSampleLevel(tA, lin, i.uv - vec2f(p.x, 0), 0.0).rgb + textureSampleLevel(tA, lin, i.uv + vec2f(0, p.y), 0.0).rgb + textureSampleLevel(tA, lin, i.uv - vec2f(0, p.y), 0.0).rgb;
  var c = max(mid + (mid - ring * 0.25) * 0.30, mid * 0.6);
  c = mix(c, blur.rgb, bl);
  if (F.opts.w > 0.0) { // under water
    let d = dist(i.uv); let k = exp(-d * vec3f(0.075, 0.020, 0.013)); c = c * k + vec3f(0.012, 0.13, 0.16) * (F.zenith.rgb + F.sunCol.rgb * 0.15) * exp(-F.opts.w * 0.02) * (1.0 - k);
  }
  c += textureSampleLevel(tC, lin, i.uv, 0.0).rgb * 0.16;
  c *= F.look.x; let q = i.uv - 0.5; let vig = 1.0 - F.look.z * smoothstep(0.25, 0.95, length(q * vec2f(1.0, 0.8)) * 1.35);
  c *= vig; c = film(c); let l = lum(c); c = mix(vec3f(l), c, F.look.y);
  c = mix(c, vec3f(0.55, 0.03, 0.02), F.look.w * smoothstep(0.25, 0.75, length(q)) * 0.75);
  c += (ign(i.pos.xy, F.opts.z) - 0.5) / 180.0;
  return vec4f(c, 1.0);
}
`;

export const SHAFT = COMMON + FULL + /* wgsl */ `
@group(2) @binding(0) var ao: texture_2d<f32>;
@group(2) @binding(1) var scene: texture_2d<f32>;
@group(2) @binding(2) var depth: texture_depth_2d;
@group(2) @binding(3) var shaft: texture_2d<f32>;
// Light caught by the air on the way to each pixel, half size.
@fragment fn fsMarch(i: VO) -> @location(0) vec4f {
  let d = rayAt(i.uv); let z = textureLoad(depth, vec2i(i.uv * F.size.xy), 0); let far = min(distance(worldAt(i.uv, z), F.cam.xyz), 130.0);
  let j = ign(i.pos.xy, F.opts.z); var s = 0.0; let n = 14;
  for (var k = 0; k < n; k++) {
    let t = pow((f32(k) + j) / f32(n), 1.5) * far; let p = F.cam.xyz + d * t; let w = far * 1.5 * sqrt((f32(k) + j) / f32(n)) / f32(n);
    let dust = 0.35 + 1.1 * vnoise(p.xz * 0.12 + vec2f(p.y * 0.1, F.cam.w * 0.12)); s += sunlight(p, F.sunDir.xyz, i.pos.xy, false) * w * dust;
  }
  let c = dot(d, F.sunDir.xyz); let phase = 0.025 + 0.62 * pow(max(c, 0.0), 6.0) + 0.12 * pow(max(c, 0.0), 2.0);
  return vec4f(s * phase * F.extra.w * 0.012, 0.0, 0.0, 1.0);
}
@fragment fn fsMix(i: VO) -> @location(0) vec4f {
  let a = textureSampleLevel(ao, lin, i.uv, 0.0); let c = textureLoad(scene, vec2i(i.pos.xy), 0).rgb;
  let l = dot(c, vec3f(0.33)); let k = mix(a.x, 1.0, saturate(l * 0.12)); let far = textureLoad(depth, vec2i(i.pos.xy), 0);
  return vec4f(c * select(k, 1.0, far <= 0.0) + F.sunCol.rgb * textureSampleLevel(shaft, lin, i.uv, 0.0).x * cloudShade(F.cam.xyz + F.fwd.xyz * 20.0), 1.0);
}`;

// Turns a grey picture (height over brightness) into slope x, slope y, brightness, height, then makes the smaller sizes.
export const BAKE = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return VO(vec4f(p * 2.0 - 1.0, 0.0, 1.0), vec2f(p.x, 1.0 - p.y)); }
fn h(p: vec2i) -> f32 { let n = i32(textureDimensions(src).x); return textureLoad(src, vec2i((p.x + n) % n, (p.y + n) % n), 0).x; }
@fragment fn fsFirst(i: VO) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy); let n = i32(textureDimensions(src).x);
  let x = (h(p + vec2i(1, -1)) + 2.0 * h(p + vec2i(1, 0)) + h(p + vec2i(1, 1)) - h(p + vec2i(-1, -1)) - 2.0 * h(p + vec2i(-1, 0)) - h(p + vec2i(-1, 1)));
  let y = (h(p + vec2i(-1, 1)) + 2.0 * h(p + vec2i(0, 1)) + h(p + vec2i(1, 1)) - h(p + vec2i(-1, -1)) - 2.0 * h(p + vec2i(0, -1)) - h(p + vec2i(1, -1)));
  return vec4f(clamp(vec2f(x, y) * 0.45, vec2f(-0.5), vec2f(0.5)) + 0.5, textureLoad(src, p + vec2i(0, n), 0).x, h(p));
}
@fragment fn fsHalf(i: VO) -> @location(0) vec4f { let p = vec2i(i.pos.xy) * 2; return (textureLoad(src, p, 0) + textureLoad(src, p + vec2i(1, 0), 0) + textureLoad(src, p + vec2i(0, 1), 0) + textureLoad(src, p + vec2i(1, 1), 0)) * 0.25; }
`;
