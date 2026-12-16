/**
 * Automatic quad remesh (FEAT-144, PLAN3 GQ): a clean, evenly spaced, mostly-quad surface at a target face count,
 * its edges following a smooth cross field (the surface's curvature and its sharp edges), symmetric about x = 0 if
 * asked. Plain JS, nothing imported bare (the remesh worker, objects/remesh.worker.js, runs it).
 *
 *   quadRemesh(mesh, { faces, symmetry, sharp, iterations, pure, onProgress })
 *     → { pos, idx, quads, tris, wire (edge pairs, a quad's diagonal left out), edge (its target length L), base }
 *
 * The algorithm (written here: no library; after Botsch and Kobbelt's isotropic remeshing (2004), with the cross
 * field and the lattice relaxation of Jakob et al.'s Instant Field-Aligned Meshes (2015) done on its triangles,
 * then the triangles paired into quads):
 *   0. the base   the input itself when it is closed and manifold and not far denser than asked (its sharp edges,
 *                 turning more than `sharp` degrees, kept as feature lines, their ends and meeting points as fixed
 *                 corners); otherwise a voxel remesh of it at half the target edge (objects/voxelRemesh.js:
 *                 closed, manifold, whatever the input was). symmetry: the voxel base made symmetric, only its
 *                 x ≥ 0 half remeshed (its rim on x = 0 kept on the plane) and mirrored at the end, welded there.
 *   1. the edge   L = √(area / quads): a square lattice of side L, cut by its diagonals into right triangles, has
 *                 that many quads; edges longer than 1.55 L are split, shorter than 0.75 L collapsed (a diagonal,
 *                 1.41 L, lives), flips bring each vertex to six neighbours (four on a rim). After the first and
 *                 third rounds L is corrected by the faces made against those asked.
 *   2. the field  a unit direction a vertex in its tangent plane, meant up to quarter turns (a 4-RoSy field):
 *                 along the feature lines and the rim there, elsewhere smoothed (Gauss-Seidel: each vertex the sum
 *                 of its neighbours' directions, each turned by the quarter turn that best matches its own),
 *                 pulled towards the principal curvature direction where the surface bends more one way than the
 *                 other (from each edge's normal curvature 2 n·e / |e|², as a 2 × 2 tensor)
 *   3. relax      each free vertex moved in its tangent plane to where its neighbours say it should be on the
 *                 lattice of the field: for neighbour j at offset d, (a, b) = d in the field's frame / L rounded to
 *                 a lattice step (−1, 0, 1, not both 0); j's vote: x_j − (a o + b o⊥) L. The first rounds plain
 *                 (the mean of the neighbours: even spacing first), then mostly the lattice. Then projected onto the
 *                 base (the nearest point; a feature vertex onto the feature lines, moved only along its line; a
 *                 rim vertex kept on x = 0).
 *   4. quads      triangle pairs across an edge become a quad where the four corners are near right angles (the
 *                 lattice's diagonals): greedily by how square, then improved by swaps (an unpaired triangle takes
 *                 a neighbour whose partner finds another unpaired one). Feature edges are never a quad's diagonal.
 *   pure          every polygon split once more (a quad into four, a triangle into three quads: all quads), the
 *                 lattice made at twice the size so the count is still about what was asked.
 */
import { TriGrid, SegGrid, boundsOf, faceNormals } from './meshQuery.js';
import { voxelRemesh, welded, surfaceArea } from './voxelRemesh.js';

const KEY = 67108864; // (2^26: an edge's key a·KEY + b)
const ek = (a, b) => (a < b ? a * KEY + b : b * KEY + a);
const FREE = 0, LINE = 1, CORNER = 2, RIM = 3;

/** Is it closed and manifold (each edge in two triangles, each turned the other way)? */
function closedManifold(idx) {
  const E = new Map();
  for (let t = 0; t < idx.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = idx[t + k], b = idx[t + ((k + 1) % 3)];
      const key = ek(a, b);
      E.set(key, (E.get(key) ?? 0) + (a < b ? 1 : 16));
    }
  for (const v of E.values()) if (v !== 17) return false;
  return E.size > 0;
}

/** Its connected parts of less area than minArea dropped (the largest always kept). */
function dropSmallParts(M, minArea) {
  const nv = M.pos.length / 3, I = M.idx;
  const parent = new Int32Array(nv).map((_, i) => i);
  const find = (x) => {
    while (parent[x] !== x) x = parent[x] = parent[parent[x]];
    return x;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = find(I[t]);
    for (let k = 1; k < 3; k++) {
      const b = find(I[t + k]);
      if (b !== a) parent[b] = a;
    }
  }
  const area = new Map();
  for (let t = 0; t < I.length; t += 3) {
    const r = find(I[t]);
    area.set(r, (area.get(r) ?? 0) + surfaceArea(M.pos, I.subarray(t, t + 3)));
  }
  const big = Math.max(...area.values());
  if ([...area.values()].every((a) => a >= minArea)) return M;
  const keep = [];
  for (let t = 0; t < I.length; t += 3) {
    const a = area.get(find(I[t]));
    if (a >= minArea || a === big) keep.push(I[t], I[t + 1], I[t + 2]);
  }
  return { pos: M.pos, idx: Uint32Array.from(keep) };
}

/** The x ≥ 0 half of a mesh symmetric about x = 0 (triangles whose middle is on that side): { pos, idx }. */
function halfOf(M) {
  const keep = [];
  for (let t = 0; t < M.idx.length; t += 3) {
    const a = M.idx[t] * 3, b = M.idx[t + 1] * 3, c = M.idx[t + 2] * 3;
    if (M.pos[a] + M.pos[b] + M.pos[c] > 1e-9) keep.push(M.idx[t], M.idx[t + 1], M.idx[t + 2]);
  }
  const pos = Float32Array.from(M.pos);
  // (its rim exactly on the plane)
  const E = new Map();
  for (let t = 0; t < keep.length; t += 3) for (let k = 0; k < 3; k++) E.set(ek(keep[t + k], keep[t + ((k + 1) % 3)]), (E.get(ek(keep[t + k], keep[t + ((k + 1) % 3)])) ?? 0) + 1);
  for (const [key, n] of E)
    if (n === 1) {
      const a = Math.floor(key / KEY), b = key - a * KEY;
      pos[a * 3] = 0;
      pos[b * 3] = 0;
    }
  return { pos, idx: Uint32Array.from(keep) };
}

export function quadRemesh(mesh, { faces = 2000, symmetry = null, sharp = 40, iterations = 8, pure = false, onProgress = () => {} } = {}) {
  const sym = symmetry === 'x' || symmetry === true;
  const src = welded(mesh);
  if (!src.idx.length) throw new Error('Nothing to remesh: the mesh has no faces');
  const A = surfaceArea(src.pos, src.idx);
  const want = Math.max(6, Math.round(faces));
  const quadsWanted = pure ? want / 3.6 : want;
  let L = Math.sqrt(A / quadsWanted);
  // 0. the base
  onProgress(0.02, 'base');
  let base, baseKind;
  if (!sym && closedManifold(src.idx) && src.idx.length / 3 <= quadsWanted * 60) (base = { pos: src.pos, idx: src.idx }), (baseKind = 'input');
  else {
    const V = voxelRemesh({ pos: src.pos, idx: src.idx }, { voxel: L / 2, symmetry: sym ? 'x' : null, maxCells: 6e6 });
    base = { pos: V.pos, idx: V.idx };
    baseKind = 'voxel';
    if (sym) base = halfOf(base);
  }
  // (bits too small for the lattice, under four of its squares: a scan's or a generated model's floating crumbs)
  base = dropSmallParts(base, 4 * L * L);
  // (the edge again from what is kept: the base's own area, half of it for a half)
  L = Math.sqrt(surfaceArea(base.pos, base.idx) / (sym ? quadsWanted / 2 : quadsWanted));
  const target = new TriGrid(base.pos, base.idx);
  const baseN = faceNormals(base.pos, base.idx);
  // (a vertex goes onto the base where it faces as the vertex does: not through a thin part to its other side)
  let facing = [0, 0, 1];
  const sameSide = (t) => baseN[t * 3] * facing[0] + baseN[t * 3 + 1] * facing[1] + baseN[t * 3 + 2] * facing[2] > 0.2;
  const { mn, mx } = boundsOf(base.pos);
  const diag = Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1;

  // the working mesh
  const X = Array.from(base.pos);
  const F = Array.from(base.idx);
  const nv0 = X.length / 3;
  const flag = new Array(nv0).fill(FREE);
  const alive = new Array(F.length / 3).fill(1);
  let vt = Array.from({ length: nv0 }, () => []);
  for (let t = 0; t < F.length / 3; t++) for (let k = 0; k < 3; k++) vt[F[t * 3 + k]].push(t);
  const feat = new Set();
  // the sharp edges (an input base) and the rim (the symmetric half): lines a vertex keeps to
  {
    const E = new Map();
    for (let t = 0; t < F.length / 3; t++)
      for (let k = 0; k < 3; k++) {
        const key = ek(F[t * 3 + k], F[t * 3 + ((k + 1) % 3)]);
        const L2 = E.get(key);
        L2 ? L2.push(t) : E.set(key, [t]);
      }
    const cos = Math.cos((sharp * Math.PI) / 180);
    const fnrm = (t) => {
      const n = triNormal(X, F, t);
      const l = Math.hypot(n[0], n[1], n[2]) || 1;
      return [n[0] / l, n[1] / l, n[2] / l];
    };
    for (const [key, T] of E) {
      if (T.length === 1) feat.add(key);
      else if (baseKind === 'input' && T.length === 2) {
        const a = fnrm(T[0]), b = fnrm(T[1]);
        if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < cos) feat.add(key);
      }
    }
    const deg = new Array(nv0).fill(0);
    for (const key of feat) {
      const a = Math.floor(key / KEY), b = key - a * KEY;
      deg[a]++;
      deg[b]++;
    }
    for (let v = 0; v < nv0; v++) if (deg[v]) flag[v] = sym && Math.abs(X[v * 3]) < 1e-9 && E ? RIM : deg[v] === 2 ? LINE : CORNER;
  }
  // a rim vertex: on the plane, its two rim edges; (a rim vertex at a sharp corner stays: CORNER)
  const segs = [];
  for (const key of feat) segs.push(Math.floor(key / KEY), key % KEY);
  const lines = segs.length ? new SegGrid(base.pos, Uint32Array.from(segs)) : null;
  const O = new Array(X.length).fill(0); // the field
  const Nv = new Array(X.length).fill(0); // normals
  initField();

  const isFeat = (a, b) => feat.has(ek(a, b));
  const rank = (v) => (flag[v] === CORNER ? 2 : flag[v] === FREE ? 0 : 1);

  function triNormal(X, F, t) {
    const a = F[t * 3] * 3, b = F[t * 3 + 1] * 3, c = F[t * 3 + 2] * 3;
    const ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2];
    const vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2];
    return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  }
  function normals() {
    for (let i = 0; i < Nv.length; i++) Nv[i] = 0;
    for (let t = 0; t < F.length / 3; t++) {
      if (!alive[t]) continue;
      const n = triNormal(X, F, t);
      for (let k = 0; k < 3; k++) {
        const v = F[t * 3 + k] * 3;
        Nv[v] += n[0];
        Nv[v + 1] += n[1];
        Nv[v + 2] += n[2];
      }
    }
    for (let v = 0; v < Nv.length; v += 3) {
      const l = Math.hypot(Nv[v], Nv[v + 1], Nv[v + 2]) || 1;
      Nv[v] /= l;
      Nv[v + 1] /= l;
      Nv[v + 2] /= l;
    }
  }
  function neighbours(v) {
    const s = new Set();
    for (const t of vt[v]) for (let k = 0; k < 3; k++) if (F[t * 3 + k] !== v) s.add(F[t * 3 + k]);
    return s;
  }
  const dist = (a, b) => Math.hypot(X[a * 3] - X[b * 3], X[a * 3 + 1] - X[b * 3 + 1], X[a * 3 + 2] - X[b * 3 + 2]);
  /** The field at a new vertex: a's, with b's turned to it, averaged. */
  function fieldMix(a, b, m) {
    const oa = [O[a * 3], O[a * 3 + 1], O[a * 3 + 2]];
    const ob = bestTurn([O[b * 3], O[b * 3 + 1], O[b * 3 + 2]], oa, [Nv[a * 3], Nv[a * 3 + 1], Nv[a * 3 + 2]]);
    let x = oa[0] + ob[0], y = oa[1] + ob[1], z = oa[2] + ob[2];
    const l = Math.hypot(x, y, z) || 1;
    O[m * 3] = x / l;
    O[m * 3 + 1] = y / l;
    O[m * 3 + 2] = z / l;
  }
  function initField() {
    normals();
    const nv = X.length / 3;
    for (let v = 0; v < nv; v++) {
      const n = [Nv[v * 3], Nv[v * 3 + 1], Nv[v * 3 + 2]];
      // (upright: the world's up laid in the tangent plane; where it faces up, x)
      const up = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const d = up[0] * n[0] + up[1] * n[1] + up[2] * n[2];
      let o = [up[0] - d * n[0], up[1] - d * n[1], up[2] - d * n[2]];
      const l = Math.hypot(...o) || 1;
      O[v * 3] = o[0] / l;
      O[v * 3 + 1] = o[1] / l;
      O[v * 3 + 2] = o[2] / l;
    }
  }

  /** o turned by the quarter turn (about n) that best matches r. */
  function bestTurn(o, r, n) {
    // o into r's tangent plane first
    const d = o[0] * n[0] + o[1] * n[1] + o[2] * n[2];
    let p = [o[0] - d * n[0], o[1] - d * n[1], o[2] - d * n[2]];
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    p = [p[0] / l, p[1] / l, p[2] / l];
    const q = [n[1] * p[2] - n[2] * p[1], n[2] * p[0] - n[0] * p[2], n[0] * p[1] - n[1] * p[0]];
    const dp = p[0] * r[0] + p[1] * r[1] + p[2] * r[2], dq = q[0] * r[0] + q[1] * r[1] + q[2] * r[2];
    if (Math.abs(dp) >= Math.abs(dq)) return dp >= 0 ? p : [-p[0], -p[1], -p[2]];
    return dq >= 0 ? q : [-q[0], -q[1], -q[2]];
  }

  /** 2. the field: smoothed sweeps, held along the lines, pulled to the curvature. */
  function smoothField(sweeps) {
    normals();
    const nv = X.length / 3;
    const prior = new Float64Array(nv * 4); // (direction, weight)
    for (let v = 0; v < nv; v++) {
      if (!vt[v].length) continue;
      const n = [Nv[v * 3], Nv[v * 3 + 1], Nv[v * 3 + 2]];
      // a tangent basis
      const up = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      let e1 = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]];
      const l1 = Math.hypot(...e1) || 1;
      e1 = e1.map((x) => x / l1);
      const e2 = [n[1] * e1[2] - n[2] * e1[1], n[2] * e1[0] - n[0] * e1[2], n[0] * e1[1] - n[1] * e1[0]];
      if (flag[v] !== FREE) {
        // along one of its lines
        for (const q of neighbours(v)) {
          if (!isFeat(v, q)) continue;
          const d = [X[q * 3] - X[v * 3], X[q * 3 + 1] - X[v * 3 + 1], X[q * 3 + 2] - X[v * 3 + 2]];
          const dn = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
          let o = [d[0] - dn * n[0], d[1] - dn * n[1], d[2] - dn * n[2]];
          const l = Math.hypot(...o) || 1;
          prior.set([o[0] / l, o[1] / l, o[2] / l, Infinity], v * 4);
          break;
        }
        continue;
      }
      let a = 0, b = 0, c = 0, wsum = 0;
      for (const q of neighbours(v)) {
        const d = [X[q * 3] - X[v * 3], X[q * 3 + 1] - X[v * 3 + 1], X[q * 3 + 2] - X[v * 3 + 2]];
        const len2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
        if (len2 < 1e-30) continue;
        const k = (2 * (d[0] * n[0] + d[1] * n[1] + d[2] * n[2])) / len2;
        const x = d[0] * e1[0] + d[1] * e1[1] + d[2] * e1[2], y = d[0] * e2[0] + d[1] * e2[1] + d[2] * e2[2];
        const l = Math.hypot(x, y) || 1;
        const ux = x / l, uy = y / l;
        a += k * ux * ux;
        b += k * ux * uy;
        c += k * uy * uy;
        wsum++;
      }
      if (!wsum) continue;
      (a /= wsum), (b /= wsum), (c /= wsum);
      const ang = 0.5 * Math.atan2(2 * b, a - c);
      const aniso = Math.hypot(a - c, 2 * b) * L; // (|k1 − k2| · L: how much more one way)
      const w = 0.5 * Math.min(1, aniso) ** 2;
      if (w < 0.02) continue;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      prior.set([e1[0] * ca + e2[0] * sa, e1[1] * ca + e2[1] * sa, e1[2] * ca + e2[2] * sa, w], v * 4);
    }
    for (let v = 0; v < nv; v++) if (prior[v * 4 + 3] === Infinity) O.splice(v * 3, 3, prior[v * 4], prior[v * 4 + 1], prior[v * 4 + 2]);
    const nb = Array.from({ length: nv }, (_, v) => (vt[v].length ? [...neighbours(v)] : []));
    for (let s = 0; s < sweeps; s++)
      for (let v = 0; v < nv; v++) {
        if (!nb[v].length || prior[v * 4 + 3] === Infinity) continue;
        const n = [Nv[v * 3], Nv[v * 3 + 1], Nv[v * 3 + 2]];
        const r = [O[v * 3], O[v * 3 + 1], O[v * 3 + 2]];
        let sx = 0, sy = 0, sz = 0;
        for (const q of nb[v]) {
          const o = bestTurn([O[q * 3], O[q * 3 + 1], O[q * 3 + 2]], r, n);
          // (a line's direction counts more: the field follows the sharp edges)
          const w = prior[q * 4 + 3] === Infinity ? 3 : 1;
          (sx += o[0] * w), (sy += o[1] * w), (sz += o[2] * w);
        }
        const w = prior[v * 4 + 3];
        if (w > 0) {
          const o = bestTurn([prior[v * 4], prior[v * 4 + 1], prior[v * 4 + 2]], [sx, sy, sz], n);
          const k = w * nb[v].length;
          (sx += o[0] * k), (sy += o[1] * k), (sz += o[2] * k);
        }
        const d = sx * n[0] + sy * n[1] + sz * n[2];
        (sx -= d * n[0]), (sy -= d * n[1]), (sz -= d * n[2]);
        const l = Math.hypot(sx, sy, sz);
        if (l < 1e-12) continue;
        O[v * 3] = sx / l;
        O[v * 3 + 1] = sy / l;
        O[v * 3 + 2] = sz / l;
      }
  }

  /** The edges and their triangles (alive). */
  function edgeMap() {
    const E = new Map();
    for (let t = 0; t < F.length / 3; t++) {
      if (!alive[t]) continue;
      for (let k = 0; k < 3; k++) {
        const key = ek(F[t * 3 + k], F[t * 3 + ((k + 1) % 3)]);
        const T = E.get(key);
        T ? T.push(t) : E.set(key, [t]);
      }
    }
    return E;
  }
  const other = (t, a, b) => {
    for (let k = 0; k < 3; k++) {
      const v = F[t * 3 + k];
      if (v !== a && v !== b) return v;
    }
    return -1;
  };
  /** Is a → b the order in t? */
  const forward = (t, a, b) => {
    for (let k = 0; k < 3; k++) if (F[t * 3 + k] === a) return F[t * 3 + ((k + 1) % 3)] === b;
    return false;
  };
  const dropT = (v, t) => {
    const R = vt[v];
    const i = R.indexOf(t);
    if (i >= 0) (R[i] = R[R.length - 1]), R.pop();
  };
  const newVert = (x, y, z, f) => {
    const v = X.length / 3;
    X.push(x, y, z);
    O.push(0, 0, 0);
    Nv.push(0, 0, 0);
    flag.push(f);
    vt.push([]);
    return v;
  };
  const newTri = (a, b, c) => {
    const t = F.length / 3;
    F.push(a, b, c);
    alive.push(1);
    vt[a].push(t);
    vt[b].push(t);
    vt[c].push(t);
    return t;
  };
  const setTri = (t, a, b, c) => {
    for (let k = 0; k < 3; k++) dropT(F[t * 3 + k], t);
    F[t * 3] = a;
    F[t * 3 + 1] = b;
    F[t * 3 + 2] = c;
    vt[a].push(t);
    vt[b].push(t);
    vt[c].push(t);
  };

  /** 1a. long edges split at their middle. */
  function splitPass(hi) {
    const E = edgeMap();
    const touched = new Set();
    let n = 0;
    for (const [key, T] of E) {
      const a = Math.floor(key / KEY), b = key - a * KEY;
      if (dist(a, b) <= hi || T.some((t) => touched.has(t)) || T.length > 2) continue;
      const f = isFeat(a, b) ? (flag[a] === RIM || flag[b] === RIM ? RIM : LINE) : FREE;
      const m = newVert((X[a * 3] + X[b * 3]) / 2, (X[a * 3 + 1] + X[b * 3 + 1]) / 2, (X[a * 3 + 2] + X[b * 3 + 2]) / 2, f);
      Nv[m * 3] = (Nv[a * 3] + Nv[b * 3]) / 2;
      Nv[m * 3 + 1] = (Nv[a * 3 + 1] + Nv[b * 3 + 1]) / 2;
      Nv[m * 3 + 2] = (Nv[a * 3 + 2] + Nv[b * 3 + 2]) / 2;
      fieldMix(a, b, m);
      for (const t of T) {
        const [p, q] = forward(t, a, b) ? [a, b] : [b, a];
        const c = other(t, a, b);
        setTri(t, p, m, c);
        const u = newTri(m, q, c);
        touched.add(t).add(u);
      }
      if (f) {
        feat.delete(key);
        feat.add(ek(a, m));
        feat.add(ek(m, b));
      }
      n++;
    }
    return n;
  }

  /** 1b. short edges collapsed (the more held end kept). */
  function collapsePass(lo, hi) {
    const E = edgeMap();
    const touched = new Set();
    const cand = [];
    for (const [key, T] of E) {
      const a = Math.floor(key / KEY), b = key - a * KEY;
      const d = dist(a, b);
      if (d < lo) cand.push([d, a, b, T]);
    }
    cand.sort((p, q) => p[0] - q[0]);
    let n = 0;
    for (const [, a0, b0, T] of cand) {
      if (T.some((t) => touched.has(t) || !alive[t])) continue;
      let u = a0, v = b0;
      if (rank(u) > rank(v)) [u, v] = [v, u];
      if (rank(u) === 2) continue;
      const onLine = isFeat(u, v);
      if (rank(u) === 1 && (!onLine || flag[u] !== flag[v] && flag[v] !== CORNER)) continue;
      if (rank(u) === 0 && rank(v) === 0 && onLine) continue;
      // (both free: to their middle; else to the held end)
      const mid = rank(u) === rank(v) && rank(u) === 0;
      const px = mid ? (X[u * 3] + X[v * 3]) / 2 : X[v * 3], py = mid ? (X[u * 3 + 1] + X[v * 3 + 1]) / 2 : X[v * 3 + 1], pz = mid ? (X[u * 3 + 2] + X[v * 3 + 2]) / 2 : X[v * 3 + 2];
      const NU = neighbours(u), NV = neighbours(v);
      let common = 0;
      for (const q of NU) if (NV.has(q)) common++;
      if (common !== T.length) continue;
      // the third corners keep three neighbours at least; no edge made too long
      let ok = true;
      for (const t of T) if (neighbours(other(t, u, v)).size <= 3) ok = false;
      for (const q of NU) if (q !== v && Math.hypot(X[q * 3] - px, X[q * 3 + 1] - py, X[q * 3 + 2] - pz) > hi) ok = false;
      if (!ok) continue;
      // no face turned over
      const save = [X[v * 3], X[v * 3 + 1], X[v * 3 + 2]];
      const ring = [...vt[u], ...vt[v]].filter((t) => !T.includes(t));
      const before = ring.map((t) => triNormal(X, F, t));
      const su = [X[u * 3], X[u * 3 + 1], X[u * 3 + 2]];
      X[u * 3] = X[v * 3] = px;
      X[u * 3 + 1] = X[v * 3 + 1] = py;
      X[u * 3 + 2] = X[v * 3 + 2] = pz;
      for (let i = 0; i < ring.length && ok; i++) {
        const nb = triNormal(X, F, ring[i]), na = before[i];
        const la = Math.hypot(...nb), lb = Math.hypot(...na);
        if (la < 1e-14 || nb[0] * na[0] + nb[1] * na[1] + nb[2] * na[2] < 0.3 * la * lb) ok = false;
      }
      if (!ok) {
        X.splice(u * 3, 3, ...su);
        X.splice(v * 3, 3, ...save);
        continue;
      }
      for (const t of T) {
        alive[t] = 0;
        for (let k = 0; k < 3; k++) dropT(F[t * 3 + k], t);
        touched.add(t);
      }
      for (const t of vt[u]) {
        for (let k = 0; k < 3; k++) if (F[t * 3 + k] === u) F[t * 3 + k] = v;
        vt[v].push(t);
        touched.add(t);
      }
      for (const t of vt[v]) touched.add(t);
      vt[u] = [];
      for (const q of NU) {
        const k0 = ek(u, q);
        if (feat.has(k0)) {
          feat.delete(k0);
          if (q !== v) feat.add(ek(v, q));
        }
      }
      n++;
    }
    return n;
  }

  /** 1d. a free vertex with only three faces round it taken out (its three made one): it blocks the collapses round it. */
  function dropThrees() {
    let n = 0;
    const nv = X.length / 3;
    for (let v = 0; v < nv; v++) {
      if (flag[v] !== FREE || vt[v].length !== 3) continue;
      const T = vt[v].slice();
      // the outer edges, each in its face's order
      const out = T.map((t) => {
        const k = F[t * 3] === v ? 0 : F[t * 3 + 1] === v ? 1 : 2;
        return [F[t * 3 + ((k + 1) % 3)], F[t * 3 + ((k + 2) % 3)]];
      });
      const [a, b] = out[0];
      const c = out.find((e) => e[0] === b)?.[1];
      if (c === undefined || c === a || !out.some((e) => e[0] === c && e[1] === a)) continue;
      if (vt[a].some((t) => !T.includes(t) && [0, 1, 2].every((k) => [a, b, c].includes(F[t * 3 + k])))) continue;
      for (const t of T.slice(1)) {
        alive[t] = 0;
        for (let k = 0; k < 3; k++) dropT(F[t * 3 + k], t);
      }
      setTri(T[0], a, b, c);
      n++;
    }
    return n;
  }

  /** 1c. flips towards six neighbours (four on a rim). */
  function flipPass() {
    const E = edgeMap();
    const nv = X.length / 3;
    const val = new Array(nv).fill(0);
    for (const key of E.keys()) {
      const a = Math.floor(key / KEY), b = key - a * KEY;
      val[a]++;
      val[b]++;
    }
    const aim = (v) => (flag[v] === RIM ? 4 : 6);
    const touched = new Set();
    let n = 0;
    for (const [key, T] of E) {
      if (T.length !== 2 || feat.has(key) || touched.has(T[0]) || touched.has(T[1])) continue;
      const a = Math.floor(key / KEY), b = key - a * KEY;
      const [t1, t2] = forward(T[0], a, b) ? T : [T[1], T[0]];
      const c = other(t1, a, b), d = other(t2, a, b);
      if (c === d || E.has(ek(c, d))) continue;
      const dev = (v, k) => Math.abs(val[v] + k - aim(v));
      const before = dev(a, 0) + dev(b, 0) + dev(c, 0) + dev(d, 0);
      const after = dev(a, -1) + dev(b, -1) + dev(c, 1) + dev(d, 1);
      if (after >= before) continue;
      if (val[a] <= 3 || val[b] <= 3) continue;
      // the new pair must lie as the old (no fold)
      const n1 = triNormal(X, F, t1), n2 = triNormal(X, F, t2);
      const sum = [n1[0] + n2[0], n1[1] + n2[1], n1[2] + n2[2]];
      const l1 = Math.hypot(...n1), l2 = Math.hypot(...n2);
      if (n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2] < 0.5 * l1 * l2) continue;
      const m1 = triNormal(X, [c, a, d], 0), m2 = triNormal(X, [d, b, c], 0);
      const lm1 = Math.hypot(...m1), lm2 = Math.hypot(...m2), ls = Math.hypot(...sum) || 1;
      if (lm1 < 1e-14 || lm2 < 1e-14) continue;
      if ((m1[0] * sum[0] + m1[1] * sum[1] + m1[2] * sum[2]) / (lm1 * ls) < 0.5 || (m2[0] * sum[0] + m2[1] * sum[1] + m2[2] * sum[2]) / (lm2 * ls) < 0.5) continue;
      setTri(t1, c, a, d);
      setTri(t2, d, b, c);
      val[a]--;
      val[b]--;
      val[c]++;
      val[d]++;
      touched.add(t1).add(t2);
      E.set(ek(c, d), [t1, t2]);
      n++;
    }
    return n;
  }

  /** 3. relax: free vertices to their lattice place (or the plain mean), lines along themselves; then projected. */
  function relax(lattice) {
    normals();
    const nv = X.length / 3;
    const nx = new Float64Array(nv * 3);
    const hit = {};
    for (let v = 0; v < nv; v++) {
      if (!vt[v].length) continue;
      const x = [X[v * 3], X[v * 3 + 1], X[v * 3 + 2]];
      let p = x.slice();
      if (flag[v] === CORNER) {
        nx.set(p, v * 3);
        continue;
      }
      const nb = [...neighbours(v)];
      if (flag[v] === LINE || flag[v] === RIM) {
        const along = nb.filter((q) => isFeat(v, q));
        if (along.length === 2) for (let k = 0; k < 3; k++) p[k] = x[k] * 0.4 + 0.3 * (X[along[0] * 3 + k] + X[along[1] * 3 + k]);
        if (flag[v] === RIM) p[0] = 0;
        if (lines && lines.closest(p[0], p[1], p[2], L * 2, hit)) p = [hit.x, hit.y, hit.z];
        if (flag[v] === RIM) p[0] = 0;
        nx.set(p, v * 3);
        continue;
      }
      const n = [Nv[v * 3], Nv[v * 3 + 1], Nv[v * 3 + 2]];
      const o = [O[v * 3], O[v * 3 + 1], O[v * 3 + 2]];
      const o2 = [n[1] * o[2] - n[2] * o[1], n[2] * o[0] - n[0] * o[2], n[0] * o[1] - n[1] * o[0]];
      const c = [0, 0, 0], q = [0, 0, 0];
      for (const j of nb) {
        const d = [X[j * 3] - x[0], X[j * 3 + 1] - x[1], X[j * 3 + 2] - x[2]];
        for (let k = 0; k < 3; k++) c[k] += X[j * 3 + k] / nb.length;
        if (!lattice) continue;
        let a = Math.round((d[0] * o[0] + d[1] * o[1] + d[2] * o[2]) / L), b = Math.round((d[0] * o2[0] + d[1] * o2[1] + d[2] * o2[2]) / L);
        a = Math.max(-1, Math.min(1, a));
        b = Math.max(-1, Math.min(1, b));
        if (!a && !b) {
          const fa = (d[0] * o[0] + d[1] * o[1] + d[2] * o[2]) / L, fb = (d[0] * o2[0] + d[1] * o2[1] + d[2] * o2[2]) / L;
          if (Math.abs(fa) > Math.abs(fb)) a = Math.sign(fa) || 1;
          else b = Math.sign(fb) || 1;
        }
        for (let k = 0; k < 3; k++) q[k] += (X[j * 3 + k] - (a * o[k] + b * o2[k]) * L) / nb.length;
      }
      const beta = lattice ? 0.75 : 0;
      const t = [0, 1, 2].map((k) => (1 - beta) * c[k] + beta * q[k] - x[k]);
      const tn = t[0] * n[0] + t[1] * n[1] + t[2] * n[2];
      for (let k = 0; k < 3; k++) p[k] = x[k] + 0.85 * (t[k] - tn * n[k]);
      facing = n;
      // (moved along its normal only, by how far the base is: not slid into a crease with its neighbours)
      if (target.closest(p[0], p[1], p[2], L, hit, sameSide)) {
        const dn = (hit.x - p[0]) * n[0] + (hit.y - p[1]) * n[1] + (hit.z - p[2]) * n[2];
        p = [p[0] + n[0] * dn, p[1] + n[1] * dn, p[2] + n[2] * dn];
      }
      nx.set(p, v * 3);
    }
    for (let v = 0; v < nv; v++) if (vt[v].length) for (let k = 0; k < 3; k++) X[v * 3 + k] = nx[v * 3 + k];
  }

  const liveTris = () => alive.reduce((s, a) => s + a, 0);
  const wantTris = (sym ? 1 : 2) * quadsWanted;
  const K = Math.max(3, Math.round(iterations));
  for (let it = 0; it < K; it++) {
    onProgress(0.08 + (0.75 * it) / K, `remeshing (round ${it + 1} of ${K})`);
    const hi = 1.55 * L, lo = 0.75 * L;
    for (let s = 0; s < 6 && splitPass(hi); s++);
    for (let s = 0; s < 6; s++) {
      dropThrees();
      if (!collapsePass(lo, hi)) break;
    }
    dropThrees();
    for (let s = 0; s < 4 && flipPass(); s++);
    smoothField(it === 0 ? 30 : 8);
    const lattice = it >= Math.floor(K / 3);
    relax(lattice);
    relax(lattice);
    if (it === 2 || it === 4) {
      // (the edge corrected by what was made against what was asked)
      const k = Math.sqrt(liveTris() / wantTris);
      if (Math.abs(k - 1) > 0.04) L *= Math.max(0.8, Math.min(1.25, k));
    }
  }
  for (let s = 0; s < 4 && flipPass(); s++);
  relax(true);

  // 4. the quads
  onProgress(0.86, 'pairing into quads');
  const E = edgeMap();
  const tris = [];
  const slot = new Map();
  for (let t = 0; t < F.length / 3; t++) if (alive[t]) slot.set(t, tris.length), tris.push(t);
  const nt = tris.length;
  const mate = new Int32Array(nt).fill(-1);
  const across = Array.from({ length: nt }, () => []);
  const angle = (p, a, b) => {
    const u = [X[a * 3] - X[p * 3], X[a * 3 + 1] - X[p * 3 + 1], X[a * 3 + 2] - X[p * 3 + 2]];
    const w = [X[b * 3] - X[p * 3], X[b * 3 + 1] - X[p * 3 + 1], X[b * 3 + 2] - X[p * 3 + 2]];
    const l = Math.hypot(...u) * Math.hypot(...w);
    return l > 0 ? (Math.acos(Math.max(-1, Math.min(1, (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / l))) * 180) / Math.PI : 0;
  };
  const quality = new Map();
  const pairOf = (i, j) => quality.get(i < j ? i * nt + j : j * nt + i);
  for (const [key, T] of E) {
    if (T.length !== 2 || feat.has(key)) continue;
    const a = Math.floor(key / KEY), b = key - a * KEY;
    const [t1, t2] = forward(T[0], a, b) ? T : [T[1], T[0]];
    const x = other(t1, a, b), y = other(t2, a, b);
    // the quad a → y → b → x
    const ang = [angle(a, y, x), angle(y, b, a), angle(b, x, y), angle(x, a, b)];
    const dev = Math.max(...ang.map((g) => Math.abs(g - 90)));
    if (dev > 55 || ang.reduce((s, g) => s + g, 0) < 340) continue;
    const i = slot.get(t1), j = slot.get(t2);
    quality.set(i < j ? i * nt + j : j * nt + i, { dev, a, b, x, y, t1: i, t2: j });
    across[i].push(j);
    across[j].push(i);
  }
  [...quality.values()].sort((p, q) => p.dev - q.dev).forEach((Q) => {
    if (mate[Q.t1] < 0 && mate[Q.t2] < 0) (mate[Q.t1] = Q.t2), (mate[Q.t2] = Q.t1);
  });
  // (swaps: an unpaired triangle takes a neighbour whose partner pairs with another unpaired one)
  for (let pass = 0; pass < 4; pass++) {
    let gained = 0;
    for (let i = 0; i < nt; i++) {
      if (mate[i] >= 0) continue;
      for (const j of across[i]) {
        const k = mate[j];
        if (k < 0) {
          mate[i] = j;
          mate[j] = i;
          gained++;
          break;
        }
        const l = across[k].find((m) => m !== j && m !== i && mate[m] < 0);
        if (l === undefined) continue;
        mate[i] = j;
        mate[j] = i;
        mate[k] = l;
        mate[l] = k;
        gained++;
        break;
      }
    }
    if (!gained) break;
  }
  // the polygons
  let polys = [];
  for (let i = 0; i < nt; i++) {
    const t = tris[i];
    if (mate[i] < 0) polys.push([F[t * 3], F[t * 3 + 1], F[t * 3 + 2]]);
    else if (i < mate[i]) {
      const Q = pairOf(i, mate[i]);
      polys.push([Q.a, Q.y, Q.b, Q.x]);
    }
  }
  // the vertices used, renumbered
  const used = new Map();
  let pos = [];
  const vid = (v) => {
    let j = used.get(v);
    if (j === undefined) used.set(v, (j = pos.length / 3)), pos.push(X[v * 3], X[v * 3 + 1], X[v * 3 + 2]);
    return j;
  };
  polys = polys.map((P) => P.map(vid));
  // pure: each polygon split once more (all quads), the new points onto the base
  if (pure) {
    const mids = new Map();
    const hit = {};
    const onto = (x, y, z, rim) => {
      if (rim) return [0, y, z];
      return target.closest(x, y, z, L * 2, hit) ? [hit.x, hit.y, hit.z] : [x, y, z];
    };
    const mid = (a, b) => {
      const key = ek(a, b);
      let m = mids.get(key);
      if (m === undefined) {
        const rim = sym && Math.abs(pos[a * 3]) < 1e-9 && Math.abs(pos[b * 3]) < 1e-9;
        const p = onto((pos[a * 3] + pos[b * 3]) / 2, (pos[a * 3 + 1] + pos[b * 3 + 1]) / 2, (pos[a * 3 + 2] + pos[b * 3 + 2]) / 2, rim);
        m = pos.length / 3;
        pos.push(...p);
        mids.set(key, m);
      }
      return m;
    };
    const out = [];
    for (const P of polys) {
      const n = P.length;
      const c = [0, 0, 0];
      for (const v of P) for (let k = 0; k < 3; k++) c[k] += pos[v * 3 + k] / n;
      const cp = onto(c[0], c[1], c[2], false);
      const ci = pos.length / 3;
      pos.push(...cp);
      for (let k = 0; k < n; k++) out.push([P[k], mid(P[k], P[(k + 1) % n]), ci, mid(P[(k + n - 1) % n], P[k])]);
    }
    polys = out;
  }
  // symmetry: mirrored, welded on the plane
  if (sym) {
    const n0 = pos.length / 3;
    const twin = new Int32Array(n0);
    for (let v = 0; v < n0; v++) {
      if (Math.abs(pos[v * 3]) < 1e-7) {
        pos[v * 3] = 0;
        twin[v] = v;
      } else {
        twin[v] = pos.length / 3;
        pos.push(-pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
      }
    }
    // (a polygon lying wholly on the plane, where a part crosses it, is inside the whole: it and its mirror go)
    polys = polys.filter((P) => P.some((v) => twin[v] !== v));
    const m = polys.map((P) => P.map((v) => twin[v]).reverse());
    polys = polys.concat(m);
  }
  // as triangles (a quad cut along its first diagonal: a → c), the quads first; the wire without the diagonals
  const idx = [], wire = [];
  let quads = 0, tri = 0;
  const wireSeen = new Set();
  const addWire = (a, b) => {
    const key = ek(a, b);
    if (!wireSeen.has(key)) wireSeen.add(key), wire.push(a, b);
  };
  for (const P of polys) {
    if (P.length === 4) {
      idx.push(P[0], P[1], P[2], P[0], P[2], P[3]);
      quads++;
    } else {
      idx.push(P[0], P[1], P[2]);
      tri++;
    }
    for (let k = 0; k < P.length; k++) addWire(P[k], P[(k + 1) % P.length]);
  }
  onProgress(1, 'done');
  void diag;
  return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx), quads, tris: tri, wire: Uint32Array.from(wire), edge: L, base: baseKind };
}

/** How much of a mesh is quads: triangle pairs that make a near-square quad (corners within 30° of right), greedily. → 0..1 of its faces. */
export function quadShare(mesh, { tol = 30 } = {}) {
  const P = mesh.pos, I = mesh.idx;
  const nt = I.length / 3;
  const E = new Map();
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const key = ek(I[t * 3 + k], I[t * 3 + ((k + 1) % 3)]);
      const T = E.get(key);
      T ? T.push(t) : E.set(key, [t]);
    }
  const ang = (p, a, b) => {
    const u = [P[a * 3] - P[p * 3], P[a * 3 + 1] - P[p * 3 + 1], P[a * 3 + 2] - P[p * 3 + 2]];
    const w = [P[b * 3] - P[p * 3], P[b * 3 + 1] - P[p * 3 + 1], P[b * 3 + 2] - P[p * 3 + 2]];
    const l = Math.hypot(...u) * Math.hypot(...w);
    return l > 0 ? (Math.acos(Math.max(-1, Math.min(1, (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / l))) * 180) / Math.PI : 0;
  };
  const other = (t, a, b) => [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]].find((v) => v !== a && v !== b);
  const cand = [];
  for (const [key, T] of E) {
    if (T.length !== 2) continue;
    const a = Math.floor(key / KEY), b = key - a * KEY;
    const x = other(T[0], a, b), y = other(T[1], a, b);
    const g = [ang(a, x, y), ang(b, x, y), ang(x, a, b), ang(y, a, b)];
    const dev = Math.max(...g.map((q) => Math.abs(q - 90)));
    if (dev <= tol) cand.push([dev, T[0], T[1]]);
  }
  cand.sort((p, q) => p[0] - q[0]);
  const used = new Uint8Array(nt);
  let q = 0;
  for (const [, s, t] of cand) if (!used[s] && !used[t]) (used[s] = used[t] = 1), q++;
  const polys = q + (nt - 2 * q);
  return { quads: q, polys, share: polys ? q / polys : 0 };
}
