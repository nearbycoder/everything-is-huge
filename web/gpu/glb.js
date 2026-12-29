// Reads the forge's GLB packs into tight vertex buffers. Plain glTF 2.0 with quantised attributes.
const COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const ARRAY = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
export const VERTEX = 24;

export function parseGLB(buffer) {
  const v = new DataView(buffer);
  if (v.getUint32(0, true) !== 0x46546c67) throw new Error('not a GLB file');
  const n = v.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, n))), base = 28 + n;
  const read = (i) => {
    const a = json.accessors[i], w = json.bufferViews[a.bufferView], T = ARRAY[a.componentType], c = COUNT[a.type], step = (w.byteStride || T.BYTES_PER_ELEMENT * c) / T.BYTES_PER_ELEMENT;
    return { d: new T(buffer, base + (w.byteOffset || 0), step * (a.count - 1) + c), step, count: a.count };
  };
  // Mesh number to where the quantised box really sits. Skinned meshes keep that in their bind matrices instead.
  const place = new Map();
  for (const node of json.nodes) {
    if (node.mesh === undefined) continue;
    if (node.skin === undefined) place.set(node.mesh, { t: node.translation || [0, 0, 0], s: node.scale?.[0] ?? 1 });
    else {
      const m = read(json.skins[node.skin].inverseBindMatrices).d, j = json.nodes[json.skins[node.skin].joints[0]].translation || [0, 0, 0];
      place.set(node.mesh, { t: [m[12] + j[0], m[13] + j[1], m[14] + j[2]], s: m[0] });
    }
  }
  return json.meshes.map((mesh, id) => {
    const p = mesh.primitives[0], A = p.attributes, pos = read(A.POSITION), nor = read(A.NORMAL), col = read(A.COLOR_0), mat = read(A._MATERIAL), idx = read(p.indices);
    const jo = A.JOINTS_0 !== undefined && read(A.JOINTS_0), we = jo && read(A.WEIGHTS_0), { t, s } = place.get(id), count = pos.count, out = new ArrayBuffer(count * VERTEX);
    const f = new Float32Array(out), b = new Uint8Array(out), i8 = new Int8Array(out), k = s / 32767;
    for (let i = 0; i < count; i++) {
      const o = i * 6, q = i * VERTEX, a = i * pos.step, c = i * col.step, m = i * nor.step;
      f[o] = pos.d[a] * k + t[0]; f[o + 1] = pos.d[a + 1] * k + t[1]; f[o + 2] = pos.d[a + 2] * k + t[2];
      i8[q + 12] = nor.d[m]; i8[q + 13] = nor.d[m + 1]; i8[q + 14] = nor.d[m + 2];
      for (let j = 0; j < 3; j++) b[q + 16 + j] = Math.round(Math.sqrt(col.d[c + j] / 65535) * 255);
      b[q + 19] = 255; b[q + 20] = mat.d[i * mat.step];
      if (jo) { b[q + 21] = jo.d[i * jo.step]; b[q + 22] = jo.d[i * jo.step + 1]; b[q + 23] = we.d[i * we.step]; } else b[q + 23] = 255;
    }
    return { name: mesh.name, verts: new Uint8Array(out), index: Uint32Array.from(idx.d), count: idx.count };
  });
}

/** Files are stored gzipped, because static hosts do not compress GLB themselves. */
export async function fetchPacked(url, onBytes) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  let body = r.body;
  if (onBytes) body = body.pipeThrough(new TransformStream({ transform(c, k) { onBytes(c.byteLength); k.enqueue(c); } }));
  const [peek, rest] = body.tee(), first = (await peek.getReader().read()).value;
  // Some servers unpack .gz on the way; look at the bytes rather than trusting headers.
  return new Response(first?.[0] === 0x1f && first?.[1] === 0x8b ? rest.pipeThrough(new DecompressionStream('gzip')) : rest).arrayBuffer();
}
