/**
 * A .glb read without three.js (no bare import: the prebuild worker, sim/prebuild.worker.js, reads the building files
 * with it and a module worker has no import map, scripts/serve.mjs). objects/glb.js and render/fileModels.js re-export these.
 *
 *   readGlb(bytes)       → { json, bin } or null
 *   readGlbMesh(bytes)   → { pos, nrm, col, uv, regions } (a .glb objects/glb.js wrote) or null; the model
 *                          pipeline's optimised files (FEAT-330, objects/meshOpt.js: quantised, KHR_mesh_quantization)
 *                          read back to the same floats, within its tolerances
 *   glbAccessor(json, bin, i) → an accessor's values (strided or quantised attributes as floats)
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

const ARRAY = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array, 5122: Int16Array, 5120: Int8Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

/**
 * An accessor's values as a typed array: float and index data as they are (copied out); a strided view gathered; a
 * quantised attribute (normalized or integer, FEAT-330) as floats. null: no such accessor.
 */
export function glbAccessor(J, bin, i) {
  const a = J.accessors?.[i];
  if (!a) return null;
  const v = J.bufferViews[a.bufferView];
  const T = ARRAY[a.componentType];
  const comps = SIZE[a.type];
  const n = a.count * comps;
  const off = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const elem = comps * T.BYTES_PER_ELEMENT;
  const stride = v.byteStride && v.byteStride !== elem ? v.byteStride : 0;
  // (an attribute stored as integers: read as floats, as three.js's loader gives them)
  const quant = v.target !== 34963 && T !== Float32Array && (a.normalized || a.componentType === 5120 || a.componentType === 5122);
  if (!stride && !quant) return new T(bin.buffer.slice(off, off + n * T.BYTES_PER_ELEMENT));
  // (strided or quantised: the view's bytes copied once, each element gathered from them)
  const len = stride ? (a.count - 1) * stride + elem : n * T.BYTES_PER_ELEMENT;
  const src = new T(bin.buffer.slice(off, off + len + ((T.BYTES_PER_ELEMENT - (len % T.BYTES_PER_ELEMENT)) % T.BYTES_PER_ELEMENT)));
  const step = stride ? stride / T.BYTES_PER_ELEMENT : comps;
  const out = quant ? new Float32Array(n) : new T(n);
  const sc = !quant || !a.normalized ? 1 : { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[a.componentType];
  // (a normalized signed integer's most negative value reads as -1, as glTF says)
  const signed = a.normalized && (a.componentType === 5120 || a.componentType === 5122);
  const inv = 1 / sc;
  for (let k = 0, o = 0, w = 0; k < a.count; k++, o += step)
    for (let c = 0; c < comps; c++, w++) {
      const q = src[o + c] * inv;
      out[w] = signed && q < -1 ? -1 : q;
    }
  return out;
}

/** The node that draws mesh 0's dequantising move ({ t, s }) where the file is quantised (KHR_mesh_quantization), else null. */
function dequantMove(J) {
  if (!J.extensionsUsed?.includes('KHR_mesh_quantization')) return null;
  const N = J.nodes?.find((q) => q.mesh === 0);
  if (!N || (!N.translation && !N.scale)) return null;
  return { t: N.translation ?? [0, 0, 0], s: N.scale ?? [1, 1, 1] };
}

/**
 * A .glb written by objects/glb.js read as plain arrays: { pos, nrm, col (or null), uv (or null), regions: [{ name,
 * color (hex), material (its sim material), look, image (its own map's bytes, or null), index }] }. null: not such a file.
 */
export function readGlbMesh(bytes) {
  const G = readGlb(bytes);
  if (!G?.bin) return null;
  const { json: J, bin } = G;
  // (copied out: the file's bytes are not kept, and a view needs its type's alignment)
  const acc = (i) => glbAccessor(J, bin, i);
  const prims = J.meshes?.[0]?.primitives ?? [];
  if (!prims.length) return null;
  const A = prims[0].attributes;
  const pos = acc(A.POSITION), nrm = A.NORMAL != null ? acc(A.NORMAL) : null, col = A.COLOR_0 != null ? acc(A.COLOR_0) : null;
  // (a quantised file, the model pipeline's: its points back in metres, its normals of unit length again)
  const D = dequantMove(J);
  if (D && pos) {
    const [tx, ty, tz] = D.t, [sx, sy, sz] = D.s;
    for (let i = 0; i < pos.length; i += 3) (pos[i] = tx + sx * pos[i]), (pos[i + 1] = ty + sy * pos[i + 1]), (pos[i + 2] = tz + sz * pos[i + 2]);
    // (a point the file's maker put on the millimetre, as the engine's own files mostly are, read back exactly: within
    // half a step of a millimetre it is taken as on it. Else a face on a voxel's middle, a wall's at 2.25 m, could move
    // across it and the voxel world fill a wall a voxel thicker. A point off the millimetre moves at most a step.)
    const pa = J.accessors[A.POSITION];
    if (pa?.normalized && pa.componentType === 5122) {
      const half = Math.max(sx, sy, sz) / 32767 / 2 + 1e-6;
      for (let i = 0; i < pos.length; i++) {
        const r = Math.round(pos[i] * 1000) / 1000;
        if (Math.abs(pos[i] - r) <= half) pos[i] = r;
      }
    }
  }
  if (nrm && J.accessors[A.NORMAL]?.normalized)
    for (let i = 0; i < nrm.length; i += 3) {
      const L = Math.sqrt(nrm[i] * nrm[i] + nrm[i + 1] * nrm[i + 1] + nrm[i + 2] * nrm[i + 2]);
      if (L > 0) (nrm[i] /= L), (nrm[i + 1] /= L), (nrm[i + 2] /= L);
    }
  const uv = A.TEXCOORD_0 != null ? acc(A.TEXCOORD_0) : null;
  // (a lighter rung's own atlas, its baked detail's: objects/lodBake.js, FEAT-464; v down as uv's)
  const uv1 = A.TEXCOORD_1 != null ? acc(A.TEXCOORD_1) : null;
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
  return { pos, nrm, col, uv, ...(uv1 ? { uv1 } : {}), regions };
}
