/**
 * A level of detail made by its recipe (FEAT-199, PLAN3 GS; the recipe: objects/lod.js normalizeLodSpec):
 *
 *   makeLevelMesh(src, spec)   the level from the mesh it is made from (the full mesh or another level):
 *                              decimate (objects/decimate.js, by lod.js simplifyMesh), quad remesh, voxel
 *                              remesh (objects/remesh.js, PLAN3 GQ; no maps baked: a far level), a billboard
 *                              (crossed cards); then its small pieces dropped and its materials merged
 *   dropSmallParts(mesh, share)      connected parts smaller than share × the object's size taken out (buttons,
 *                                    straps, rivets: not seen at that distance)
 *   mergeMaterials(mesh, n)          at most n regions: the largest kept, the others to the nearest in colour
 *   billboardMesh(mesh, planes)      crossed upright cards the object's size, each in its main region's colour
 *
 * Plain arrays, no three.js. A hand-made or imported level is not made here: its file is kept as it is.
 */
import { simplifyMesh } from './lod.js';
import { remeshMesh } from './remesh.js';
import { voxelForFaces } from './voxelRemesh.js';

const hex = (h) => {
  const v = parseInt(String(h ?? '#888888').replace('#', ''), 16) || 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};
function bounds(pos) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) (mn[k] = Math.min(mn[k], pos[i + k])), (mx[k] = Math.max(mx[k], pos[i + k]));
  return { mn, mx, diag: Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1 };
}
/** A mesh of only the triangles kept (keep[t]), its vertices compacted. */
function keepTris(mesh, keep) {
  const nv = mesh.pos.length / 3;
  const map = new Int32Array(nv).fill(-1);
  const idx = [], reg = [];
  let n = 0;
  for (let t = 0; t < mesh.idx.length / 3; t++) {
    if (!keep[t]) continue;
    for (let q = 0; q < 3; q++) {
      const v = mesh.idx[t * 3 + q];
      if (map[v] < 0) map[v] = n++;
      idx.push(map[v]);
    }
    reg.push(mesh.reg[t] ?? 0);
  }
  const pos = new Float32Array(n * 3), uv = mesh.uv ? new Float32Array(n * 2) : null, col = mesh.col ? new Float32Array(n * 3) : null;
  for (let v = 0; v < nv; v++) {
    const j = map[v];
    if (j < 0) continue;
    pos.set(mesh.pos.subarray(v * 3, v * 3 + 3), j * 3);
    if (uv) uv.set(mesh.uv.subarray(v * 2, v * 2 + 2), j * 2);
    if (col) col.set(mesh.col.subarray(v * 3, v * 3 + 3), j * 3);
  }
  return { ...mesh, pos, idx: Uint32Array.from(idx), reg: Uint8Array.from(reg), uv, col };
}

/** Connected parts (by welded vertices) smaller than share × the object's diagonal dropped (never the last). */
export function dropSmallParts(mesh, share = 0) {
  if (!(share > 0) || !mesh?.idx?.length) return mesh;
  const nv = mesh.pos.length / 3, nt = mesh.idx.length / 3;
  const key = new Map(), vid = new Int32Array(nv);
  for (let i = 0; i < nv; i++) {
    const k = `${Math.round(mesh.pos[i * 3] * 1e4)},${Math.round(mesh.pos[i * 3 + 1] * 1e4)},${Math.round(mesh.pos[i * 3 + 2] * 1e4)}`;
    let v = key.get(k);
    if (v === undefined) key.set(k, (v = key.size));
    vid[i] = v;
  }
  const par = Int32Array.from({ length: key.size }, (_, i) => i);
  const f = (x) => {
    while (par[x] !== x) x = par[x] = par[par[x]];
    return x;
  };
  for (let t = 0; t < nt; t++) {
    const a = f(vid[mesh.idx[t * 3]]);
    par[f(vid[mesh.idx[t * 3 + 1]])] = a;
    par[f(vid[mesh.idx[t * 3 + 2]])] = a;
  }
  const box = new Map();
  for (let i = 0; i < nv; i++) {
    const r = f(vid[i]);
    let B = box.get(r);
    if (!B) box.set(r, (B = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]));
    for (let k = 0; k < 3; k++) (B[k] = Math.min(B[k], mesh.pos[i * 3 + k])), (B[k + 3] = Math.max(B[k + 3], mesh.pos[i * 3 + k]));
  }
  const lim = share * bounds(mesh.pos).diag;
  const small = new Set([...box].filter(([, B]) => Math.hypot(B[3] - B[0], B[4] - B[1], B[5] - B[2]) < lim).map(([r]) => r));
  if (small.size === box.size) return mesh;
  const keep = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) keep[t] = small.has(f(vid[mesh.idx[t * 3]])) ? 0 : 1;
  return keepTris(mesh, keep);
}

/** At most n regions (n ≥ 1): the n with the most triangles kept, each other's triangles given to the nearest in colour. */
export function mergeMaterials(mesh, n = 0) {
  const R = mesh?.regions ?? [];
  if (!(n >= 1) || R.length <= n) return mesh;
  const count = new Array(R.length).fill(0);
  for (const r of mesh.reg) count[r] = (count[r] ?? 0) + 1;
  const keep = R.map((_, k) => k).sort((a, b) => count[b] - count[a] || a - b).slice(0, n).sort((a, b) => a - b);
  const to = R.map((r, k) => {
    const at = keep.indexOf(k);
    if (at >= 0) return at;
    const c = hex(r.color);
    let best = 0, bd = Infinity;
    keep.forEach((j, i) => {
      const d = hex(R[j].color).reduce((s, x, q) => s + (x - c[q]) ** 2, 0);
      if (d < bd) (bd = d), (best = i);
    });
    return best;
  });
  return { ...mesh, reg: Uint8Array.from(mesh.reg, (r) => to[r] ?? 0), regions: keep.map((k) => ({ ...R[k] })) };
}

/** Crossed upright cards through the object's middle, its size, both faces; each card in the region most of the object is. */
export function billboardMesh(mesh, planes = 2) {
  const { mn, mx } = bounds(mesh.pos);
  const cx = (mn[0] + mx[0]) / 2, cz = (mn[2] + mx[2]) / 2;
  const count = new Array(mesh.regions?.length ?? 1).fill(0);
  for (const r of mesh.reg ?? []) count[r]++;
  const main = count.indexOf(Math.max(...count));
  const pos = [], idx = [];
  const n = Math.max(1, Math.min(4, planes | 0));
  for (let p = 0; p < n; p++) {
    const a = (p / n) * Math.PI;
    const hw = (Math.abs(Math.cos(a)) * (mx[0] - mn[0]) + Math.abs(Math.sin(a)) * (mx[2] - mn[2])) / 2;
    const dx = Math.cos(a) * hw, dz = Math.sin(a) * hw;
    const b = pos.length / 3;
    pos.push(cx - dx, mn[1], cz - dz, cx + dx, mn[1], cz + dz, cx + dx, mx[1], cz + dz, cx - dx, mx[1], cz - dz);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 2, b + 1, b, b + 3, b + 2);
  }
  const regions = [{ ...(mesh.regions?.[main] ?? { name: 'Body', color: '#888888', material: 'wood' }) }];
  delete regions[0].map;
  delete regions[0].maps;
  return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx), reg: new Uint8Array(idx.length / 3), regions, col: null, uv: null, texture: null };
}

/**
 * A level made by its recipe from the mesh it comes from (src). spec: objects/lod.js normalizeLodSpec's. A
 * level that is not made (hand-made, imported) → null. → the mesh.
 */
export async function makeLevelMesh(src, spec) {
  let m;
  if (spec.method === 'decimate') m = simplifyMesh(src, spec.params.ratio);
  else if (spec.method === 'quad' || spec.method === 'voxel') {
    // (no count or size given: about 40 % of the faces it is made from)
    const want = Math.max(8, Math.round((src.idx.length / 3) * 0.4));
    const faces = spec.params.faces ?? want;
    const voxel = spec.params.voxel ?? voxelForFaces(src, want);
    const R = await remeshMesh(src, { method: spec.method, faces, voxel, normalMap: false, images: [] });
    m = { ...R.mesh, texture: null };
  } else if (spec.method === 'billboard') m = billboardMesh(src, spec.params.planes);
  else return null;
  m = dropSmallParts(m, spec.drop);
  m = mergeMaterials(m, spec.materials);
  return m;
}
