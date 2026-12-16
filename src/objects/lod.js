/**
 * Object level of detail (LOD): simpler mesh levels stored with an object's entry and its files,
 * and the screen-size thresholds where the world renderer switches between them.
 *
 *   entry.lod = { thresholds: [px1, px2, …],       // below px1 level 1, below px2 level 2, …
 *                 levels: [{ file, triangles, vertices }, …] }  // simplified files (lod1.glb, …)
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

/** A clean LOD description ({ thresholds, levels }) or null. */
export function normalizeLod(l) {
  if (!l || typeof l !== 'object' || !Array.isArray(l.levels)) return null;
  const levels = [];
  for (const q of l.levels.slice(0, LOD_MAX_LEVELS)) {
    const file = String(q?.file ?? '').replace(/[\\/]/g, '').trim().slice(0, 120);
    if (!file) continue;
    const triangles = Number.isFinite(+q.triangles) ? Math.max(0, Math.round(+q.triangles)) : 0;
    const vertices = Number.isFinite(+q.vertices) ? Math.max(0, Math.round(+q.vertices)) : 0;
    levels.push({ file, triangles, vertices });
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
