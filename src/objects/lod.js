/**
 * Object level of detail (LOD): simpler mesh levels stored with an object's entry and its files,
 * and the screen-size thresholds where the world renderer switches between them.
 *
 *   entry.lod = { thresholds: [px1, px2, …],       // below px1 level 1, below px2 level 2, …
 *                 levels: [{ file, triangles, vertices,         // simplified files (lod1.glb, …)
 *                            method, params, from, locked, stale, drop, materials }, …] }
 *
 * Each level says how it is made, so it is made again the same way (FEAT-199, PLAN3 GS): its `method`
 * (LOD_METHODS: decimate, quad remesh, voxel remesh — PLAN3 GQ —, a hand-made mesh, an imported file, a
 * billboard) and its `params` (decimate { ratio } of the level it is made from; quad { faces }; voxel { voxel m } (none: about 40 %
 * of the faces it is made from); billboard { planes }), `from` (the level it is made from: 0 the full mesh), `drop` (small pieces dropped:
 * a connected part smaller than this share of the object's size), `materials` (at most this many, the rest
 * merged into the nearest in colour; 0: all kept), `locked` (not made again when the full mesh changes: a
 * hand-made or imported level, or one fixed by hand) and `stale` (locked, and the full mesh changed since). A level
 * made with its detail baked from the full mesh (FEAT-464, objects/lodBake.js) keeps `bake` (normalizeBake: its maps' files
 * beside its .glb, their size, the uv's metres and the height's range), drawn by render/lodDetail.js.
 * An entry of before (no method) reads as decimate at the ratios it was made with.
 *
 * Level 0 is the object's full mesh (its main file). The thresholds follow render/lod.js pickLevel:
 * largest first, measured in pixels on the screen. Collision, hit zones, pieces and rig stay those
 * of the full object; LOD changes only the mesh that is drawn.
 *
 * simplifyMesh(mesh, ratio) reduces a designed mesh by quadric edge collapses (objects/decimate.js, PLAN3 GQ: its uv,
 * colours, regions and rims kept; plain arrays, no three.js); where that cannot get near the target (a mesh of
 * loose bits), by vertex clustering: each vertex moves to the average of its cell, degenerate triangles are
 * dropped, and every triangle keeps its region, colour and texture coordinate.
 */
import { decimate } from './decimate.js';

export const LOD_MAX_LEVELS = 4;
export const DEFAULT_LOD_THRESHOLDS = [90, 30, 10, 3];
export const LOD_RATIOS = [0.5, 0.2, 0.08, 0.03];

/** How a level is made (FEAT-199). made: made from another level by code (remade when the full mesh changes). */
export const LOD_METHODS = {
  decimate: { label: 'Decimate (fewer faces, uv kept)', made: true },
  quad: { label: 'Quad remesh', made: true },
  voxel: { label: 'Voxel remesh (closed)', made: true },
  billboard: { label: 'Billboard (crossed cards, the farthest)', made: true },
  hand: { label: 'Hand-made (edited here)', made: false },
  import: { label: 'An imported file', made: false },
};
export const LOD_METHOD_KEYS = Object.keys(LOD_METHODS);
const num = (v, d, lo, hi) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, +v)) : d);
/** A level's method parameters cleaned (k: its index, 0-based; its default ratio the old fixed ones'). */
export function lodParams(method, p = {}, k = 0) {
  const P = p && typeof p === 'object' ? p : {};
  if (method === 'decimate') return { ratio: Math.round(num(P.ratio, LOD_RATIOS[k] / (k ? LOD_RATIOS[k - 1] : 1), 0.01, 1) * 1000) / 1000 };
  // (none given: about 40 % of the faces of the level it is made from, lodMake.js; so it follows its size)
  if (method === 'quad') return { faces: P.faces == null || P.faces === '' ? null : Math.round(num(P.faces, 1000, 8, 200000)) };
  if (method === 'voxel') return { voxel: P.voxel == null || P.voxel === '' ? null : num(P.voxel, 0.05, 0.001, 10) };
  if (method === 'billboard') return { planes: Math.round(num(P.planes, 2, 1, 4)) };
  return {};
}
/** One level's recipe cleaned (what saveLod makes it from): { method, params, from, locked, drop, materials }. */
export function normalizeLodSpec(q = {}, k = 0) {
  const method = LOD_METHODS[q?.method] ? q.method : 'decimate';
  return {
    method,
    params: lodParams(method, q?.params, k),
    from: Math.round(num(q?.from, k, 0, k)),
    locked: LOD_METHODS[method].made ? !!q?.locked : true,
    drop: num(q?.drop, 0, 0, 0.5),
    materials: Math.round(num(q?.materials, 0, 0, 64)),
  };
}

/**
 * A level's baked maps (FEAT-464, objects/lodBake.js bakeRung) cleaned: { size, normal, orh, color (file names beside
 * its .glb), uvScale (m a uv unit of its atlas), height (m: the height map's 0..1 is -height..+height), cutout (a
 * billboard's: the colour's alpha cuts the card out) }, or null.
 */
export function normalizeBake(b) {
  if (!b || typeof b !== 'object') return null;
  const name = (v) => (typeof v === 'string' && /^[\w.-]+\.png$/i.test(v) ? v : null);
  const files = { normal: name(b.normal), orh: name(b.orh), color: name(b.color) };
  if (!files.normal || !files.orh || !files.color) return null;
  const pos = (v, d) => (Number.isFinite(+v) && +v > 0 ? +v : d);
  return { size: Math.round(pos(b.size, 256)), ...files, uvScale: pos(b.uvScale, 1), height: pos(b.height, 0.01), ...(b.cutout ? { cutout: true } : {}) };
}

/** A clean LOD description ({ thresholds, levels }) or null. */
export function normalizeLod(l) {
  if (!l || typeof l !== 'object' || !Array.isArray(l.levels)) return null;
  const levels = [];
  for (const q of l.levels.slice(0, LOD_MAX_LEVELS)) {
    const file = String(q?.file ?? '').replace(/[\\/]/g, '').trim().slice(0, 120);
    if (!file) continue;
    const triangles = Number.isFinite(+q.triangles) ? Math.max(0, Math.round(+q.triangles)) : 0;
    const vertices = Number.isFinite(+q.vertices) ? Math.max(0, Math.round(+q.vertices)) : 0;
    const S = normalizeLodSpec(q, levels.length);
    const bake = normalizeBake(q.bake);
    levels.push({ file, triangles, vertices, ...S, ...(S.locked && q.stale ? { stale: true } : {}), ...(bake ? { bake } : {}) });
  }
  if (!levels.length) return null;
  const src = Array.isArray(l.thresholds) ? l.thresholds : [];
  let prev = Infinity;
  const thresholds = levels.map((_, k) => {
    const raw = Number(src[k]);
    const v = Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_LOD_THRESHOLDS[k] ?? 3;
    prev = Math.min(prev, Math.max(0.5, Math.round(v * 10) / 10));
    return prev;
  });
  return { thresholds, levels };
}

/** One vertex-clustering pass at cell size `cell` (m): → a mesh or null when it has no triangles. */
function clusterMesh(mesh, min, cell, dims) {
  const pos = mesh.pos, idx = mesh.idx, reg = mesh.reg;
  const n = pos.length / 3;
  const keys = new Map();
  const owner = new Int32Array(n);
  const cx = [], cy = [], cz = [];
  const uv = mesh.uv ? [] : null;
  const col = mesh.col ? [] : null;
  const count = [];
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const ix = Math.floor((x - min[0]) / cell), iy = Math.floor((y - min[1]) / cell), iz = Math.floor((z - min[2]) / cell);
    const key = ix + ',' + iy + ',' + iz;
    let c = keys.get(key);
    if (c === undefined) {
      c = count.length;
      keys.set(key, c);
      cx.push(0); cy.push(0); cz.push(0); count.push(0);
      if (uv) uv.push(0, 0);
      if (col) col.push(0, 0, 0);
    }
    owner[i] = c;
    cx[c] += x; cy[c] += y; cz[c] += z; count[c]++;
    if (uv) {
      let s = (mesh.uv[i * 2] + 1) % 1, t = (mesh.uv[i * 2 + 1] + 1) % 1;
      // (the first value of a cluster: keep uv seams simple and stable)
      if (count[c] === 1) (uv[c * 2] = s), (uv[c * 2 + 1] = t);
    }
    if (col) {
      if (count[c] === 1) (col[c * 3] = mesh.col[i * 3]), (col[c * 3 + 1] = mesh.col[i * 3 + 1]), (col[c * 3 + 2] = mesh.col[i * 3 + 2]);
    }
  }
  const used = new Int32Array(count.length).fill(-1);
  const outPos = [], outUV = mesh.uv ? [] : null, outCol = mesh.col ? [] : null;
  const outIdx = [], outReg = [];
  const emit = (c) => {
    let k = used[c];
    if (k < 0) {
      k = outPos.length / 3;
      used[c] = k;
      outPos.push(cx[c] / count[c], cy[c] / count[c], cz[c] / count[c]);
      if (outUV) outUV.push(uv[c * 2], uv[c * 2 + 1]);
      if (outCol) outCol.push(col[c * 3], col[c * 3 + 1], col[c * 3 + 2]);
    }
    return k;
  };
  for (let t = 0; t < idx.length; t += 3) {
    const a = owner[idx[t]], b = owner[idx[t + 1]], c = owner[idx[t + 2]];
    if (a === b || b === c || a === c) continue;
    outIdx.push(emit(a), emit(b), emit(c));
    outReg.push(reg[t / 3] ?? 0);
  }
  if (!outIdx.length) return null;
  return {
    ...mesh,
    pos: Float32Array.from(outPos),
    idx: Uint32Array.from(outIdx),
    reg: Uint8Array.from(outReg),
    col: outCol ? Float32Array.from(outCol) : null,
    uv: outUV ? Float32Array.from(outUV) : null,
  };
}

/** A simplified copy of mesh at about `ratio` of its triangles (at least 4, at most its own). */
export function simplifyMesh(mesh, ratio = 0.5) {
  if (!mesh?.pos?.length || !mesh?.idx?.length) return { ...mesh };
  const tris = mesh.idx.length / 3;
  const target = Math.max(4, Math.min(tris, Math.round(tris * Math.max(0.01, Math.min(1, ratio)))));
  if (tris <= target) return { ...mesh };
  try {
    const D = decimate(mesh, { faces: target });
    if (D.idx.length / 3 <= target * 1.25) return D;
  } catch (e) {
    console.warn('lod: decimation failed, clustering', e);
  }
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.pos.length; i += 3)
    for (let k = 0; k < 3; k++) (mn[k] = Math.min(mn[k], mesh.pos[i + k])), (mx[k] = Math.max(mx[k], mesh.pos[i + k]));
  const diag = Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1;
  let lo = diag * 1e-5, hi = diag * 1.4;
  let best = null, bestTris = Infinity, smallest = null, smallestTris = Infinity;
  for (let it = 0; it < 18; it++) {
    const cell = (lo + hi) / 2;
    const m = clusterMesh(mesh, mn, cell, [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]]);
    if (!m) {
      hi = cell;
      continue;
    }
    const nt = m.idx.length / 3;
    if (nt < smallestTris) (smallestTris = nt), (smallest = m);
    if (nt <= target) {
      if (nt > bestTris || !best) (best = m), (bestTris = nt);
      hi = cell;
    } else lo = cell;
  }
  if (!best) best = smallest ?? { ...mesh };
  return best;
}
