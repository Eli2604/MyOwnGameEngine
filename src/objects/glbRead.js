/**
 * A .glb read without three.js (no bare import: the prebuild worker, sim/prebuild.worker.js, reads the building files
 * with it and a module worker has no import map, scripts/serve.mjs). objects/glb.js and render/fileModels.js re-export these.
 *
 *   readGlb(bytes)       → { json, bin } or null
 *   readGlbMesh(bytes)   → { pos, nrm, col, uv, regions } (a .glb objects/glb.js wrote) or null
 */

/** A linear colour's sRGB hex, as three.js' Color.setRGB(…, LinearSRGBColorSpace).getHexString() gives it. */
const toSRGB = (c) => (c < 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 0.41666) - 0.055);
const byte = (c) => Math.round(Math.min(255, Math.max(0, toSRGB(c) * 255)));
const linearHex = (f) => `#${('000000' + (byte(f[0]) * 65536 + byte(f[1]) * 256 + byte(f[2])).toString(16)).slice(-6)}`;

/** A .glb's parts: { json (its glTF), bin (its binary chunk, or null) }, or null (not a .glb). */
export function readGlb(bytes) {
  try {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (dv.getUint32(0, true) !== 0x46546c67) return null;
    const jl = dv.getUint32(12, true);
    const json = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + jl)));
    const o = 20 + jl;
    const bin = o + 8 <= b.length ? b.subarray(o + 8, o + 8 + dv.getUint32(o, true)) : null;
    return { json, bin };
  } catch {
    return null;
  }
}

const ARRAY = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

/**
 * A .glb written by objects/glb.js read as plain arrays: { pos, nrm, col (or null), uv (or null), regions: [{ name,
 * color (hex), material (its sim material), look, image (its own map's bytes, or null), index }] }. null: not such a file.
 */
export function readGlbMesh(bytes) {
  const G = readGlb(bytes);
  if (!G?.bin) return null;
  const { json: J, bin } = G;
  const acc = (i) => {
    const a = J.accessors?.[i];
    if (!a) return null;
    const v = J.bufferViews[a.bufferView];
    const T = ARRAY[a.componentType];
    const n = a.count * SIZE[a.type];
    const off = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    // (copied out: the file's bytes are not kept, and a view needs its type's alignment)
    return new T(bin.buffer.slice(off, off + n * T.BYTES_PER_ELEMENT));
  };
  const prims = J.meshes?.[0]?.primitives ?? [];
  if (!prims.length) return null;
  const A = prims[0].attributes;
  const pos = acc(A.POSITION), nrm = A.NORMAL != null ? acc(A.NORMAL) : null, col = A.COLOR_0 != null ? acc(A.COLOR_0) : null;
  const uv = A.TEXCOORD_0 != null ? acc(A.TEXCOORD_0) : null;
  // (a region's own map: its image's bytes, one record per image, shared by the regions that use it)
  const images = new Map();
  const imageOf = (ti) => {
    const im = J.images?.[J.textures?.[ti]?.source];
    if (im?.bufferView == null) return null;
    if (!images.has(im)) {
      const v = J.bufferViews[im.bufferView], off = bin.byteOffset + (v.byteOffset ?? 0);
      images.set(im, { data: new Uint8Array(bin.buffer.slice(off, off + v.byteLength)), mime: im.mimeType ?? 'image/png', name: im.name ?? 'texture' });
    }
    return images.get(im);
  };
  const regions = prims.map((p) => {
    const M = J.materials?.[p.material] ?? {};
    const f = M.pbrMetallicRoughness?.baseColorFactor;
    const color = M.extras?.color ?? (f ? linearHex(f) : '#999999');
    const ix = acc(p.indices);
    const ti = M.extras?.regionMap ? M.pbrMetallicRoughness?.baseColorTexture?.index : null;
    return { name: M.name ?? `region ${p.material}`, color, material: M.extras?.simMaterial ?? null, look: M.extras?.look ?? null, image: uv && ti != null ? imageOf(ti) : null, index: ix instanceof Uint32Array ? ix : Uint32Array.from(ix ?? []) };
  });
  return { pos, nrm, col, uv, regions };
}
