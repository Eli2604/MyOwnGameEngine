/**
 * A .glb made small for what is only voxelized and drawn flat (FEAT-220: the city's building files, models/
 * cityBuildingDesign.js, tools/authoring/makeCity.mjs): its normals left out (a reader without them works them out flat:
 * three.js' GLTFLoader, objects/design.js toGeometry; the world voxelizes its triangles and render/cityDrawing.js draws
 * them flat), its points that are the same welded into one, its triangles' indices 16-bit when there are fewer than
 * 65 535 points. Its triangles read back the same point for point (objects/glbRead.js readGlbMesh: each region's
 * triangles' corners the same floats), its materials, names and extras as they were. Three-free, as glbRead.js.
 *
 *   compactGlb(bytes)   → the smaller .glb's bytes (Uint8Array), or null when it is not one this reads (a skinned,
 *                         coloured, textured or more than one mesh's file: left as it is)
 *   weldPositions(pos, lists)  → { pos, lists }: the points bit for bit the same made one, in the order first met
 */
import { readGlb } from './glbRead.js';

const pad4 = (n) => (n + 3) & ~3;

/** Points bit for bit the same made one (-0 and 0 kept apart): their new numbers in the order first met. */
export function weldPositions(pos, lists) {
  const bits = new Uint32Array(pos.buffer, pos.byteOffset, pos.length);
  const n = pos.length / 3;
  const ids = new Map(), remap = new Uint32Array(n);
  const out = [];
  for (let v = 0; v < n; v++) {
    const k = `${bits[v * 3]},${bits[v * 3 + 1]},${bits[v * 3 + 2]}`;
    let id = ids.get(k);
    if (id === undefined) {
      ids.set(k, (id = ids.size));
      out.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
    }
    remap[v] = id;
  }
  return { pos: Float32Array.from(out), lists: lists.map((L) => Uint32Array.from(L, (i) => remap[i])) };
}

const ARRAY = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array };

export function compactGlb(bytes) {
  const G = readGlb(bytes);
  if (!G?.bin) return null;
  const J = JSON.parse(JSON.stringify(G.json));
  const bin = G.bin;
  if ((J.meshes?.length ?? 0) !== 1 || J.skins?.length || J.animations?.length || J.images?.length || J.textures?.length) return null;
  const prims = J.meshes[0].primitives ?? [];
  if (!prims.length) return null;
  const A = prims[0].attributes ?? {};
  // (only a mesh of points and normals, every primitive of the same points, triangles by indices)
  if (Object.keys(A).some((k) => k !== 'POSITION' && k !== 'NORMAL')) return null;
  if (prims.some((p) => p.attributes?.POSITION !== A.POSITION || (p.attributes?.NORMAL ?? null) !== (A.NORMAL ?? null) || p.indices == null || (p.mode ?? 4) !== 4 || p.targets)) return null;
  const acc = (i) => {
    const a = J.accessors[i];
    const v = J.bufferViews[a.bufferView];
    const T = ARRAY[a.componentType];
    if (!T || v.byteStride) return null;
    const n = a.count * (a.type === 'VEC3' ? 3 : 1);
    const off = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return new T(bin.buffer.slice(off, off + n * T.BYTES_PER_ELEMENT));
  };
  const pos0 = acc(A.POSITION);
  const lists0 = prims.map((p) => acc(p.indices));
  if (!pos0 || lists0.some((L) => !L)) return null;
  const { pos, lists } = weldPositions(pos0, lists0);
  const n = pos.length / 3;
  const small = n < 65535;
  // (the binary again: the points, then each primitive's indices)
  const views = [], accessors = [], chunks = [];
  let off = 0;
  const addView = (u8, target) => {
    views.push({ buffer: 0, byteOffset: off, byteLength: u8.byteLength, target });
    chunks.push([off, u8]);
    off = pad4(off + u8.byteLength);
    return views.length - 1;
  };
  const u8 = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  const P0 = J.accessors[A.POSITION];
  accessors.push({ bufferView: addView(u8(pos), 34962), componentType: 5126, count: n, type: 'VEC3', ...(P0.min ? { min: P0.min, max: P0.max } : {}) });
  for (const [k, p] of prims.entries()) {
    const I = small ? Uint16Array.from(lists[k]) : lists[k];
    accessors.push({ bufferView: addView(u8(I), 34963), componentType: small ? 5123 : 5125, count: I.length, type: 'SCALAR' });
    p.attributes = { POSITION: 0 };
    p.indices = accessors.length - 1;
  }
  J.accessors = accessors;
  J.bufferViews = views;
  J.buffers = [{ byteLength: off }];
  const out8 = new Uint8Array(off);
  for (const [o, b] of chunks) out8.set(b, o);
  const js = new TextEncoder().encode(JSON.stringify(J));
  const jl = pad4(js.length);
  const total = 12 + 8 + jl + 8 + off;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jl, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(js, 20);
  for (let i = 20 + js.length; i < 20 + jl; i++) out[i] = 0x20;
  dv.setUint32(20 + jl, off, true);
  dv.setUint32(24 + jl, 0x004e4942, true);
  out.set(out8, 28 + jl);
  return out;
}
