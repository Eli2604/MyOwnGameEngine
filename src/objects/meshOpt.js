/**
 * The model pipeline's mesh optimisation (FEAT-330, the AAA plan's A8: meshopt's ideas written in plain JS, nothing
 * installed): a .glb of the engine's own (objects/glb.js writeGlb: one mesh, a primitive a region, its points shared)
 * made smaller and faster to draw, looking the same. Three-free, so node (scripts/optimizeModels.mjs, the tests) runs it.
 *
 *   quantizeSnorm(v, bits) / dequantizeSnorm(q, bits)   a value in [-1, 1] as glTF's normalized signed integer, and back
 *   quantizeUnorm(v, bits) / dequantizeUnorm(q, bits)   a value in [0, 1] as a normalized unsigned integer, and back
 *   optimizeVertexCache(index, vertexCount, cache)      → the triangles reordered for the GPU's vertex cache (Tipsify,
 *                                                         Sander, Nehab and Barczak 2007): every triangle kept, each once
 *   acmr(index, cache)                                  → the average cache misses a triangle (FIFO cache of that size)
 *   glbEligible(bytes)                                  → null (it can be optimised) or why not
 *   isOptimizedGlb(bytes)                               → whether the file carries this pipeline's mark
 *   optimizeGlb(bytes, rules, { keepOrder })            → { bytes, before, after, quant } (before/after: { bytes,
 *                                                         triangles, vertices, acmr }) or { skipped: why }; keepOrder:
 *                                                         each primitive's triangles left in their order (a file whose
 *                                                         drawing cuts its regions into runs of triangles:
 *                                                         drawnInRuns, models/buildingFile.js buildingDrawing)
 *   glbStats(bytes)                                     → { bytes, triangles, vertices }
 *   verifyOptimized(orig, opt, map, rules, { keepOrder }) → [] or what differs: read back (glbRead.js readGlbMesh) the
 *                                                         same regions and triangles, its bounds and every point within
 *                                                         the quantisation's step, every normal within rules.check.normalDeg
 *
 * What optimizeGlb does, in order: reads the attributes as floats; quantises them (KHR_mesh_quantization: positions to
 * 16-bit normalized integers inside the mesh's bounding cube, the cube's centre and half side put on its node as a
 * translation and a uniform scale, so normals need no change; normals 8-bit, 16 where 8 would turn one by more than
 * rules.normal.maxDeg; uv in [0, 1] and colours 16-bit unsigned; a value out of range, or positions whose step would
 * move a point more than rules.position.maxError, or of a file with a thin sheet in it (rules.position.thinSheet), stay float); merges the vertices that are now the same in every
 * attribute; puts each primitive's triangles in vertex-cache order and the vertices in the order they are first used;
 * indices 16-bit where they fit. Materials, images and extras are kept as they were. Every triangle is kept (a
 * degenerate one too: the file's triangles are its author's). The file is marked (asset.extras.optimized) so a
 * second run leaves it, and objects/glbRead.js readGlbMesh reads it back to floats.
 */
import { readGlb, readGlbMesh } from './glbRead.js';

export const OPT_GENERATOR = 'fire-simulation objects';
export const QUANT_EXT = 'KHR_mesh_quantization';
// (TEXCOORD_1: a lighter rung's own atlas, its baked detail's: objects/lodBake.js, FEAT-464)
const KNOWN_ATTRS = new Set(['POSITION', 'NORMAL', 'TEXCOORD_0', 'TEXCOORD_1', 'COLOR_0', '_BASE']);

export function quantizeSnorm(v, bits) {
  v = Math.max(-1, Math.min(1, v));
  const scale = Math.pow(2, bits - 1) - 1;
  return Math.round(v * scale);
}
export function dequantizeSnorm(q, bits) {
  const scale = Math.pow(2, bits - 1) - 1;
  return Math.max(q / scale, -1);
}
export function quantizeUnorm(v, bits) {
  v = Math.max(0, Math.min(1, v));
  const scale = Math.pow(2, bits) - 1;
  return Math.round(v * scale);
}
export function dequantizeUnorm(q, bits) {
  const scale = Math.pow(2, bits) - 1;
  return q / scale;
}

/** Tipsify: the triangles of index (a flat list) in an order that reuses a FIFO vertex cache of `cache` entries. */
export function optimizeVertexCache(index, vertexCount, cache = 16) {
  const nt = Math.floor(index.length / 3);
  const deg = new Uint32Array(vertexCount);
  for (let i = 0; i < nt * 3; i++) deg[index[i]]++;
  const start = new Uint32Array(vertexCount + 1);
  for (let v = 0; v < vertexCount; v++) start[v + 1] = start[v] + deg[v];
  const fill = start.slice(0, vertexCount);
  const adj = new Uint32Array(nt * 3);
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) adj[fill[index[t * 3 + k]]++] = t;
  const live = deg.slice();
  const stamp = new Float64Array(vertexCount).fill(-1e9);
  const emitted = new Uint8Array(nt);
  const out = new (index instanceof Uint16Array ? Uint16Array : Uint32Array)(nt * 3);
  let o = 0, time = cache + 1, cursor = 0;
  const dead = [];
  const nextLive = () => {
    while (dead.length) {
      const d = dead.pop();
      if (live[d] > 0) return d;
    }
    while (cursor < vertexCount) if (live[cursor++] > 0) return cursor - 1;
    return -1;
  };
  let f = nextLive();
  while (f >= 0) {
    const cand = [];
    for (let a = start[f]; a < start[f + 1]; a++) {
      const t = adj[a];
      if (emitted[t]) continue;
      emitted[t] = 1;
      for (let k = 0; k < 3; k++) {
        const v = index[t * 3 + k];
        out[o++] = v;
        dead.push(v);
        cand.push(v);
        live[v]--;
        if (time - stamp[v] > cache) stamp[v] = time++;
      }
    }
    let best = -1, bestP = -1;
    for (const v of cand) {
      if (live[v] <= 0) continue;
      const p = time - stamp[v] + 2 * live[v] <= cache ? time - stamp[v] : 0;
      if (p > bestP) (bestP = p), (best = v);
    }
    f = best >= 0 ? best : nextLive();
  }
  return out;
}

/** The average cache misses a triangle of index, through a FIFO cache of `cache` vertices (lower is better; 0.5 the ideal). */
export function acmr(index, cache = 16) {
  const nt = Math.floor(index.length / 3);
  if (!nt) return 0;
  const fifo = new Array(cache).fill(-1);
  const inCache = new Map();
  let head = 0, miss = 0;
  for (let i = 0; i < nt * 3; i++) {
    const v = index[i];
    if (inCache.has(v)) continue;
    miss++;
    const old = fifo[head];
    if (old >= 0) inCache.delete(old);
    fifo[head] = v;
    inCache.set(v, true);
    head = (head + 1) % cache;
  }
  return miss / nt;
}

const ARRAY = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array, 5122: Int16Array, 5120: Int8Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

/** Was it optimised with its triangles kept in their order (optimizeGlb's keepOrder)? */
export function keptOrderGlb(bytes) {
  return !!readGlb(bytes)?.json?.asset?.extras?.optimized?.keepOrder;
}

/** The file's mark, or null. */
export function isOptimizedGlb(bytes) {
  const G = readGlb(bytes);
  return !!G?.json?.asset?.extras?.optimized;
}

/** Does an entry's layout draw its regions as runs of triangles (a drawing point's pieces, each the next n of its group)? */
export function drawnInRuns(entry) {
  const P = entry?.layout?.points;
  return !!P && Object.values(P).some((q) => Array.isArray(q?.pieces) && q.pieces.some((x) => Number.isFinite(x?.n)));
}

/** null: the file can go through optimizeGlb; else why not (the engine's own files only, unskinned, one mesh). */
export function glbEligible(bytes) {
  const G = readGlb(bytes);
  if (!G?.bin) return 'not a .glb with a binary chunk';
  const J = G.json;
  if (J.asset?.generator !== OPT_GENERATOR) return `written by ${J.asset?.generator ?? 'something else'} (only the engine's own files)`;
  if (J.skins?.length || J.animations?.length) return 'skinned or animated';
  if ((J.meshes?.length ?? 0) !== 1) return 'not one mesh';
  const prims = J.meshes[0].primitives ?? [];
  if (!prims.length) return 'no primitives';
  const a0 = JSON.stringify(prims[0].attributes);
  if (prims.some((p) => JSON.stringify(p.attributes) !== a0 || (p.mode ?? 4) !== 4 || p.targets || p.indices == null)) return 'primitives not sharing their points, or not indexed triangles';
  if (Object.keys(prims[0].attributes).some((k) => !KNOWN_ATTRS.has(k))) return 'attributes of its own';
  const node = J.nodes?.findIndex((n) => n.mesh === 0);
  const N = J.nodes?.[node];
  if (!N || N.matrix || N.translation || N.rotation || N.scale) return 'its mesh node moved';
  const used = new Set([...Object.values(prims[0].attributes), ...prims.map((p) => p.indices)]);
  if ((J.accessors ?? []).some((_, i) => !used.has(i))) return 'accessors besides its mesh';
  if ((J.bufferViews ?? []).some((v) => v.byteStride)) return 'interleaved';
  return null;
}

/** Its size, triangles and vertices (the primitives' shared points counted once). */
export function glbStats(bytes) {
  const G = readGlb(bytes);
  const J = G?.json ?? {};
  let triangles = 0;
  const vs = new Set();
  let vertices = 0;
  for (const m of J.meshes ?? [])
    for (const p of m.primitives ?? []) {
      triangles += p.indices != null ? J.accessors[p.indices].count / 3 : (J.accessors[p.attributes.POSITION]?.count ?? 0) / 3;
      const k = p.attributes.POSITION;
      if (!vs.has(k)) vs.add(k), (vertices += J.accessors[k]?.count ?? 0);
    }
  return { bytes: bytes.length, triangles: Math.round(triangles), vertices };
}

/** A float attribute read from the file (it is float, unstrided: glbEligible). */
function readFloat(J, bin, i) {
  const a = J.accessors[i], v = J.bufferViews[a.bufferView];
  const T = ARRAY[a.componentType];
  const n = a.count * SIZE[a.type];
  const off = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const raw = new T(bin.buffer.slice(off, off + n * T.BYTES_PER_ELEMENT));
  return raw instanceof Float32Array ? raw : Float32Array.from(raw);
}

/**
 * An attribute's encoding: { componentType, normalized, comps, stride (bytes a vertex, a multiple of 4), write(dv, at, v)
 * (vertex v's element into a DataView at a byte offset), kind }.
 */
function encodingOf(name, data, comps, R, extra) {
  const float = { componentType: 5126, normalized: false, comps, stride: comps * 4, kind: 'float', write: (dv, at, v) => { for (let k = 0; k < comps; k++) dv.setFloat32(at + k * 4, data[v * comps + k], true); } };
  const n = data.length / comps;
  const inUnit = () => { for (let i = 0; i < data.length; i++) if (!(data[i] >= 0 && data[i] <= 1)) return false; return true; };
  if (name === 'POSITION') {
    const { c, h, thin } = extra;
    const bits = R.position?.bits ?? 16;
    const s = Math.pow(2, bits - 1) - 1;
    if (!(h > 0) || thin || h / s / 2 > (R.position?.maxError ?? 0.0005)) return float;
    return { componentType: 5122, normalized: true, comps: 3, stride: 8, kind: 'snorm16', step: h / s,
      write: (dv, at, v) => { for (let k = 0; k < 3; k++) dv.setInt16(at + k * 2, quantizeSnorm((data[v * 3 + k] - c[k]) / h, 16), true); } };
  }
  if (name === 'NORMAL') {
    const maxDeg = R.normal?.maxDeg ?? 1.5;
    const tryBits = (bits) => {
      const cos = Math.cos((maxDeg * Math.PI) / 180);
      for (let v = 0; v < n; v++) {
        const x = data[v * 3], y = data[v * 3 + 1], z = data[v * 3 + 2];
        const L = Math.hypot(x, y, z);
        if (!(L > 0)) continue;
        const q = [x, y, z].map((u) => dequantizeSnorm(quantizeSnorm(u / L, bits), bits));
        const Lq = Math.hypot(...q);
        if (!(Lq > 0) || (q[0] * x + q[1] * y + q[2] * z) / (L * Lq) < cos) return false;
      }
      return true;
    };
    const unit = (v, k) => { const x = data[v * 3], y = data[v * 3 + 1], z = data[v * 3 + 2]; const L = Math.hypot(x, y, z) || 1; return data[v * 3 + k] / L; };
    if ((R.normal?.bits ?? 8) <= 8 && tryBits(8))
      return { componentType: 5120, normalized: true, comps: 3, stride: 4, kind: 'snorm8', write: (dv, at, v) => { for (let k = 0; k < 3; k++) dv.setInt8(at + k, quantizeSnorm(unit(v, k), 8)); } };
    if (tryBits(16))
      return { componentType: 5122, normalized: true, comps: 3, stride: 8, kind: 'snorm16', write: (dv, at, v) => { for (let k = 0; k < 3; k++) dv.setInt16(at + k * 2, quantizeSnorm(unit(v, k), 16), true); } };
    return float;
  }
  if ((name === 'TEXCOORD_0' || name === 'TEXCOORD_1' || name === 'COLOR_0') && inUnit()) {
    const st = comps === 2 ? 4 : 8;
    return { componentType: 5123, normalized: true, comps, stride: st, kind: 'unorm16', write: (dv, at, v) => { for (let k = 0; k < comps; k++) dv.setUint16(at + k * 2, quantizeUnorm(data[v * comps + k], 16), true); } };
  }
  return float;
}

const pad4 = (n) => (n + 3) & ~3;

/**
 * The file optimised (see the top of this file). rules: src/files/rules/modelPipeline.json. → { bytes, before, after,
 * quant: { POSITION: 'snorm16', … } } or { skipped: why } (not the engine's own unskinned file, or optimised already).
 */
export function optimizeGlb(bytes, R = {}, { keepOrder = false } = {}) {
  if (isOptimizedGlb(bytes)) return { skipped: 'optimised already' };
  const why = glbEligible(bytes);
  if (why) return { skipped: why };
  const { json: J0, bin } = readGlb(bytes);
  const J = JSON.parse(JSON.stringify(J0));
  const prims = J.meshes[0].primitives;
  const names = Object.keys(prims[0].attributes);
  const cache = R.cacheSize ?? 16;
  // the attributes as floats
  const src = {};
  for (const k of names) {
    const a = J.accessors[prims[0].attributes[k]];
    src[k] = { data: readFloat(J, bin, prims[0].attributes[k]), comps: SIZE[a.type] };
  }
  const n = src.POSITION.data.length / 3;
  const P = src.POSITION.data;
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) (mn[k] = Math.min(mn[k], P[i + k])), (mx[k] = Math.max(mx[k], P[i + k]));
  const c = [0, 1, 2].map((k) => (n ? (mn[k] + mx[k]) / 2 : 0));
  const h = n ? Math.max(...[0, 1, 2].map((k) => (mx[k] - mn[k]) / 2)) : 0;
  // (a region that is a thin sheet, thinner than rules.position.thinSheet: the voxel world fills it by its thickness, a
  // share of a voxel, and a step of the grid can move its faces across a voxel's middle: its points stay float)
  const thinSheet = R.position?.thinSheet ?? 0.005;
  const thin = prims.some((p) => {
    const a = J.accessors[p.indices], view = J.bufferViews[a.bufferView];
    const T = ARRAY[a.componentType];
    const off = bin.byteOffset + (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const ix = new T(bin.buffer.slice(off, off + a.count * T.BYTES_PER_ELEMENT));
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const i of ix) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], P[i * 3 + k])), (hi[k] = Math.max(hi[k], P[i * 3 + k]));
    return [0, 1, 2].some((k) => hi[k] - lo[k] > 1e-5 && hi[k] - lo[k] < thinSheet);
  });
  const enc = {};
  for (const k of names) enc[k] = encodingOf(k, src[k].data, src[k].comps, R, { c, h, thin });
  // each vertex encoded (its attributes' bytes side by side), merged where the encodings are the same
  const vbytes = names.reduce((s, k) => s + enc[k].stride, 0);
  const all = new Uint8Array(n * vbytes);
  const dv = new DataView(all.buffer);
  let at = 0;
  for (let v = 0; v < n; v++) for (const k of names) (enc[k].write(dv, at, v), (at += enc[k].stride));
  const words = new Uint16Array(all.buffer);
  const wpv = vbytes / 2;
  const seen = new Map();
  const merged = new Int32Array(n);
  const keep = [];
  for (let v = 0; v < n; v++) {
    const key = String.fromCharCode.apply(null, words.subarray(v * wpv, v * wpv + wpv));
    let u = seen.get(key);
    if (u === undefined) seen.set(key, (u = keep.length)), keep.push(v);
    merged[v] = u;
  }
  // each primitive's triangles in cache order, the vertices then in the order first used
  const nu = keep.length;
  const order = new Int32Array(nu).fill(-1);
  let next = 0;
  const lists = prims.map((p) => {
    const a = J.accessors[p.indices], view = J.bufferViews[a.bufferView];
    const T = ARRAY[a.componentType];
    const off = bin.byteOffset + (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const raw = new T(bin.buffer.slice(off, off + a.count * T.BYTES_PER_ELEMENT));
    const ix = Uint32Array.from(raw, (v) => merged[v]);
    // (kept in order where the file's drawing takes its triangles in runs: a piece is the next n of its region)
    const opt = keepOrder ? ix : optimizeVertexCache(ix, nu, cache);
    for (let i = 0; i < opt.length; i++) if (order[opt[i]] < 0) order[opt[i]] = next++;
    return opt;
  });
  // (a vertex no triangle uses: dropped)
  const nv = next;
  const vertexOf = new Int32Array(nv);
  for (let u = 0; u < nu; u++) if (order[u] >= 0) vertexOf[order[u]] = keep[u];
  const small = nv <= 65535;
  // the new binary: the images' bytes as they were, then the attributes, then the indices
  const views = [], chunks = [], accessors = [];
  let off = 0;
  const addView = (u8, extra = {}) => {
    views.push({ buffer: 0, byteOffset: off, byteLength: u8.byteLength, ...extra });
    chunks.push([off, u8]);
    off = pad4(off + u8.byteLength);
    return views.length - 1;
  };
  const imageView = new Map();
  for (const im of J.images ?? []) {
    if (im.bufferView == null) continue;
    if (!imageView.has(im.bufferView)) {
      const v = J0.bufferViews[im.bufferView];
      imageView.set(im.bufferView, addView(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)));
    }
    im.bufferView = imageView.get(im.bufferView);
  }
  const attrs = {};
  const quant = {};
  for (const k of names) {
    const E = enc[k];
    const u8 = new Uint8Array(nv * E.stride);
    const d = new DataView(u8.buffer);
    for (let i = 0; i < nv; i++) E.write(d, i * E.stride, vertexOf[i]);
    const bvExtra = { target: 34962, ...(E.stride !== E.comps * (ARRAY[E.componentType].BYTES_PER_ELEMENT) ? { byteStride: E.stride } : {}) };
    const A = { bufferView: addView(u8, bvExtra), componentType: E.componentType, count: nv, type: E.comps === 2 ? 'VEC2' : 'VEC3' };
    if (E.normalized) A.normalized = true;
    if (k === 'POSITION') {
      // (min and max in the accessor's own values: the quantised ones)
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < nv; i++)
        for (let q = 0; q < 3; q++) {
          const x = E.kind === 'float' ? d.getFloat32(i * E.stride + q * 4, true) : d.getInt16(i * E.stride + q * 2, true);
          lo[q] = Math.min(lo[q], x);
          hi[q] = Math.max(hi[q], x);
        }
      A.min = nv ? lo : [0, 0, 0];
      A.max = nv ? hi : [0, 0, 0];
    }
    accessors.push(A);
    attrs[k] = accessors.length - 1;
    quant[k] = E.kind;
  }
  prims.forEach((p, i) => {
    const ix = lists[i];
    const out = small ? new Uint16Array(ix.length) : new Uint32Array(ix.length);
    for (let j = 0; j < ix.length; j++) out[j] = order[ix[j]];
    accessors.push({ bufferView: addView(new Uint8Array(out.buffer), { target: 34963 }), componentType: small ? 5123 : 5125, count: out.length, type: 'SCALAR' });
    p.attributes = attrs;
    p.indices = accessors.length - 1;
  });
  J.accessors = accessors;
  J.bufferViews = views;
  J.buffers = [{ byteLength: off }];
  const quantised = Object.values(quant).some((q) => q !== 'float');
  if (quantised) {
    J.extensionsUsed = [...new Set([...(J.extensionsUsed ?? []), QUANT_EXT])];
    J.extensionsRequired = [...new Set([...(J.extensionsRequired ?? []), QUANT_EXT])];
  }
  if (quant.POSITION !== 'float') {
    const N = J.nodes.find((q) => q.mesh === 0);
    N.translation = c;
    N.scale = [h, h, h];
  }
  J.asset.extras = { ...(J.asset.extras ?? {}), optimized: { by: 'scripts/optimizeModels.mjs', v: R.version ?? 1, quant, ...(keepOrder ? { keepOrder: true } : {}) } };
  const out = packGlb(J, chunks, off);
  const statsBefore = glbStats(bytes), statsAfter = glbStats(out);
  const before = { ...statsBefore, acmr: round3(prims.length ? weightedAcmr(J0, bin, cache) : 0) };
  const after = { ...statsAfter, acmr: round3(lists.reduce((s, l) => s + acmr(l, cache) * (l.length / 3), 0) / Math.max(1, statsAfter.triangles)) };
  // (each vertex of the file it was made from → its vertex in this one, -1: unused)
  const map = new Int32Array(n);
  for (let v = 0; v < n; v++) map[v] = order[merged[v]];
  return { bytes: out, before, after, quant, map };
}
const round3 = (x) => Math.round(x * 1000) / 1000;
function weightedAcmr(J, bin, cache) {
  let s = 0, t = 0;
  for (const p of J.meshes[0].primitives) {
    const a = J.accessors[p.indices], v = J.bufferViews[a.bufferView];
    const T = ARRAY[a.componentType];
    const off = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const ix = new T(bin.buffer.slice(off, off + a.count * T.BYTES_PER_ELEMENT));
    s += acmr(ix, cache) * (ix.length / 3);
    t += ix.length / 3;
  }
  return t ? s / t : 0;
}

/** A glTF json and its binary chunks ([offset, bytes]) as a .glb. */
export function packGlb(json, chunks, binLength) {
  const bin = new Uint8Array(binLength);
  for (const [o, b] of chunks) bin.set(b, o);
  const js = new TextEncoder().encode(JSON.stringify(json));
  const jl = pad4(js.length);
  const total = 12 + 8 + jl + 8 + binLength;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jl, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(js, 20);
  for (let i = 20 + js.length; i < 20 + jl; i++) out[i] = 0x20;
  dv.setUint32(20 + jl, binLength, true);
  dv.setUint32(24 + jl, 0x004e4942, true);
  out.set(bin, 28 + jl);
  return out;
}

/**
 * The optimised file read back as the original (both by objects/glbRead.js readGlbMesh): the same regions with as
 * many triangles, the bounds and each used vertex within the position step (or rules.check.boundsTolerance), its
 * normal within rules.check.normalDeg, uv and colour within 1e-4. map: optimizeGlb's. → [] or the differences.
 */
export function verifyOptimized(orig, opt, map, R = {}, { keepOrder = false } = {}) {
  const A = readGlbMesh(orig), B = readGlbMesh(opt);
  const bad = [];
  if (!A || !B) return ['not readable'];
  if (A.regions.length !== B.regions.length) bad.push('regions differ');
  A.regions.forEach((r, k) => {
    if (B.regions[k]?.index.length !== r.index.length) bad.push(`region ${r.name}: ${r.index.length / 3} → ${(B.regions[k]?.index.length ?? 0) / 3} triangles`);
    if (B.regions[k]?.name !== r.name || B.regions[k]?.color !== r.color) bad.push(`region ${r.name}: its material differs`);
  });
  const J = readGlb(opt).json;
  const N = J.nodes?.find((q) => q.mesh === 0);
  const step = N?.scale ? N.scale[0] / 32767 : 0;
  const tol = Math.max(R.check?.boundsTolerance ?? 0.001, step);
  const cos = Math.cos(((R.check?.normalDeg ?? 2) * Math.PI) / 180);
  let worstPos = 0, worstDeg = 0, worstUv = 0;
  for (let v = 0; v < map.length; v++) {
    const w = map[v];
    if (w < 0) continue;
    for (let k = 0; k < 3; k++) worstPos = Math.max(worstPos, Math.abs(A.pos[v * 3 + k] - B.pos[w * 3 + k]));
    if (A.nrm && B.nrm) {
      const a = [A.nrm[v * 3], A.nrm[v * 3 + 1], A.nrm[v * 3 + 2]], b = [B.nrm[w * 3], B.nrm[w * 3 + 1], B.nrm[w * 3 + 2]];
      const la = Math.hypot(...a), lb = Math.hypot(...b);
      if (la > 0 && lb > 0) {
        const c = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb);
        if (c < cos) worstDeg = Math.max(worstDeg, (Math.acos(Math.min(1, c)) * 180) / Math.PI);
      }
    }
    if (A.uv && B.uv) for (let k = 0; k < 2; k++) worstUv = Math.max(worstUv, Math.abs(A.uv[v * 2 + k] - B.uv[w * 2 + k]));
    if (A.uv1 && B.uv1) for (let k = 0; k < 2; k++) worstUv = Math.max(worstUv, Math.abs(A.uv1[v * 2 + k] - B.uv1[w * 2 + k]));
    if (A.col && B.col) for (let k = 0; k < 3; k++) worstUv = Math.max(worstUv, Math.abs(A.col[v * 3 + k] - B.col[w * 3 + k]));
  }
  if (worstPos > tol) bad.push(`a point moved ${worstPos.toExponential(2)} m (tolerance ${tol.toExponential(2)})`);
  if (worstDeg) bad.push(`a normal turned ${worstDeg.toFixed(2)}°`);
  if (worstUv > 1e-4) bad.push(`uv or colour off by ${worstUv.toExponential(2)}`);
  // (the triangles themselves: each one's corners the original's, mapped; as a set, their order changed)
  const key = (a, b, c) => { const m = Math.min(a, b, c); return m === a ? `${a},${b},${c}` : m === b ? `${b},${c},${a}` : `${c},${a},${b}`; };
  A.regions.forEach((r, k) => {
    if (keepOrder) {
      // (in their order, each corner the original's mapped)
      const ix = B.regions[k]?.index ?? [];
      for (let i = 0; i < r.index.length; i++) if (map[r.index[i]] !== ix[i]) return void bad.push(`region ${r.name}: its triangles out of their order`);
      return;
    }
    const want = new Map();
    for (let i = 0; i < r.index.length; i += 3) { const s = key(map[r.index[i]], map[r.index[i + 1]], map[r.index[i + 2]]); want.set(s, (want.get(s) ?? 0) + 1); }
    const ix = B.regions[k]?.index ?? [];
    for (let i = 0; i < ix.length; i += 3) { const s = key(ix[i], ix[i + 1], ix[i + 2]); const c = want.get(s); if (!c) { bad.push(`region ${r.name}: a triangle not in the original`); return; } want.set(s, c - 1); }
  });
  return bad;
}
