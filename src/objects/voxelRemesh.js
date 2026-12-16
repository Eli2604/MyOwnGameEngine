/**
 * Voxel remesh (FEAT-144, PLAN3 GQ): any mesh (sculpted, scanned, made by TRELLIS from a photo, joined by
 * booleans: open, self-crossing, inside out in places) rebuilt as one closed surface at a chosen voxel size.
 * Plain JS, nothing imported bare (the remesh worker, objects/remesh.worker.js, loads it as it is).
 *
 *   voxelRemesh(mesh, { voxel, symmetry, maxCells, onProgress }) → { pos, idx, voxel (the size used), grid }
 *
 * How (a signed distance on a grid, its zero by marching cubes):
 *   1. distance   each grid point within r = √3·h of the surface (h the voxel) gets its exact distance to the
 *                 nearest triangle (each triangle visits the points of its box grown by r) and a side: + where
 *                 the point is on the side the surface's normal (angle-weighted, interpolated at the nearest
 *                 point) faces, − behind it
 *   2. outside    a flood from the grid's border through the points further than r from the surface, and on
 *                 through the points within r on a surface's front, from one to the next only where their ways
 *                 to their nearest surface agree (not opposite: the two sides of a wall thinner than a voxel,
 *                 a generated model's hollow skin, never meet; the two halves of a groove are each reached from
 *                 its mouth): what it reaches is outside (+), what it cannot is enclosed (−); so a hole smaller
 *                 than 2r closes, and a crossing, a flipped patch, a buried part or a hollow inside does not
 *                 matter: only the outer skin is kept, filled
 *   3. the field  reached: +d; not reached: −d. A closed surface comes out
 *                 where it was; a single sheet (a leaf, a plane) comes out as a slab r thick behind it (r = √3·h:
 *                 a slab that thick holds a 6-connected layer of points, so it has no holes)
 *   4. surface    marching cubes (objects/mcTables.js, Lorensen and Cline's tables); shared edge vertices, so
 *                 the result is welded and closed; specks of fewer than 32 triangles (a voxel or two: noise at that size) dropped
 * symmetry ('x'): the grid made symmetric about x = 0 and the +x half's field mirrored onto the −x half.
 * The grid is capped at maxCells points (8 M): a voxel too small for it is made larger (the size used returned).
 */
import { EDGE_TABLE, TRI_TABLE } from './mcTables.js';
import { weldNearby, vertexNormals, closestOnTriangle, boundsOf } from './meshQuery.js';

/** The area of a mesh's surface. */
export function surfaceArea(pos, idx) {
  let A = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    A += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return A;
}

/** About how many triangles a voxel remesh at size h makes (the surface's area over h², twice; a guess). */
export function voxelFaces(mesh, h) {
  return Math.round((surfaceArea(mesh.pos, mesh.idx) / (h * h)) * 2.1);
}
/** The voxel size for about `faces` triangles. */
export function voxelForFaces(mesh, faces) {
  return Math.sqrt((surfaceArea(mesh.pos, mesh.idx) * 2.1) / Math.max(8, faces));
}

/** Positions welded (within a millionth of its size): → { pos, idx } with no twins. */
export function welded(mesh) {
  const { mn, mx } = boundsOf(mesh.pos);
  const diag = Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1;
  const W = weldNearby(mesh.pos, diag * 1e-6);
  const n = mesh.pos.length / 3;
  const map = new Int32Array(n).fill(-1);
  let k = 0;
  for (let i = 0; i < n; i++) if (W[i] === i) map[i] = k++;
  const pos = new Float32Array(k * 3);
  for (let i = 0; i < n; i++) if (W[i] === i) pos.set(mesh.pos.subarray(i * 3, i * 3 + 3), map[i] * 3);
  const I = [];
  for (let t = 0; t < mesh.idx.length; t += 3) {
    const a = map[W[mesh.idx[t]]], b = map[W[mesh.idx[t + 1]]], c = map[W[mesh.idx[t + 2]]];
    if (a !== b && b !== c && a !== c) I.push(a, b, c);
  }
  return { pos, idx: Uint32Array.from(I), of: Int32Array.from(W, (w) => map[w]) };
}

export function voxelRemesh(mesh, { voxel = null, symmetry = null, maxCells = 8e6, onProgress = () => {} } = {}) {
  const src = welded(mesh);
  const P = src.pos, I = src.idx;
  const nt = I.length / 3;
  if (!nt) throw new Error('Nothing to remesh: the mesh has no faces');
  const { mn: b0, mx: b1 } = boundsOf(P);
  const ext = [b1[0] - b0[0], b1[1] - b0[1], b1[2] - b0[2]];
  let h = voxel > 0 ? voxel : Math.max(...ext) / 96;
  const sym = symmetry === 'x' || symmetry === true;
  const R = () => Math.sqrt(3) * h;
  const dimsFor = (h) => {
    const pad = Math.ceil(R() / h) + 2;
    if (sym) {
      const half = Math.ceil(Math.max(Math.abs(b0[0]), Math.abs(b1[0])) / h) + pad;
      return { mn: [-half * h, b0[1] - pad * h, b0[2] - pad * h], dims: [2 * half + 1, Math.ceil(ext[1] / h) + 2 * pad + 1, Math.ceil(ext[2] / h) + 2 * pad + 1] };
    }
    return { mn: b0.map((v) => v - pad * h), dims: ext.map((e) => Math.ceil(e / h) + 2 * pad + 1) };
  };
  let G = dimsFor(h);
  while (G.dims[0] * G.dims[1] * G.dims[2] > maxCells) {
    h *= 1.1;
    G = dimsFor(h);
  }
  const r = R();
  const { mn, dims } = G;
  const [nx, ny, nz] = dims;
  const N = nx * ny * nz;
  onProgress(0.05, 'distance');
  // 1. the distance (squared) and side of the points near the surface
  const D = new Float32Array(N).fill(r * r * 1.0001);
  const S = new Int8Array(N);
  // (the way from the nearest surface point to the point, in 127ths)
  const W = new Int8Array(N * 3);
  const VN = vertexNormals(P, I);
  const tmp = new Float64Array(6);
  const r2 = r * r;
  for (let t = 0; t < nt; t++) {
    if (t % 20000 === 0) onProgress(0.05 + (0.55 * t) / nt, 'distance');
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const lo = [0, 1, 2].map((k) => Math.max(0, Math.ceil((Math.min(P[a + k], P[b + k], P[c + k]) - r - mn[k]) / h)));
    const hi = [0, 1, 2].map((k) => Math.min(dims[k] - 1, Math.floor((Math.max(P[a + k], P[b + k], P[c + k]) + r - mn[k]) / h)));
    for (let z = lo[2]; z <= hi[2]; z++) {
      const pz = mn[2] + z * h;
      for (let y = lo[1]; y <= hi[1]; y++) {
        const py = mn[1] + y * h;
        for (let x = lo[0]; x <= hi[0]; x++) {
          const px = mn[0] + x * h;
          closestOnTriangle(px, py, pz, P, a, b, c, tmp);
          const dx = px - tmp[0], dy = py - tmp[1], dz = pz - tmp[2];
          const d2 = dx * dx + dy * dy + dz * dz;
          const o = x + nx * (y + ny * z);
          if (d2 >= D[o] || d2 > r2) continue;
          D[o] = d2;
          const ux = VN[a] * tmp[3] + VN[b] * tmp[4] + VN[c] * tmp[5];
          const uy = VN[a + 1] * tmp[3] + VN[b + 1] * tmp[4] + VN[c + 1] * tmp[5];
          const uz = VN[a + 2] * tmp[3] + VN[b + 2] * tmp[4] + VN[c + 2] * tmp[5];
          S[o] = dx * ux + dy * uy + dz * uz >= 0 ? 1 : -1;
          const k = d2 > 0 ? 127 / Math.sqrt(d2) : 0;
          W[o * 3] = Math.round(dx * k);
          W[o * 3 + 1] = Math.round(dy * k);
          W[o * 3 + 2] = Math.round(dz * k);
        }
      }
    }
  }
  if (sym) {
    const mid = (nx - 1) / 2;
    for (let z = 0; z < nz; z++)
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < mid; x++) {
          const o = x + nx * (y + ny * z), q = nx - 1 - x + nx * (y + ny * z);
          D[o] = D[q];
          S[o] = S[q];
          W[o * 3] = -W[q * 3];
          W[o * 3 + 1] = W[q * 3 + 1];
          W[o * 3 + 2] = W[q * 3 + 2];
        }
  }
  // 2. outside: flooded from the border through the points further than r, and the near ones in front whose way agrees
  onProgress(0.62, 'outside');
  const out = new Uint8Array(N);
  const Q = new Int32Array(N);
  let qh = 0, qt = 0;
  const far = r2;
  const agree = -0.3 * 127 * 127;
  const onIt = (h * 0.25) ** 2;
  // (and only a few steps from a point further than r: a hole smaller than 2r still closes)
  const steps = new Uint8Array(N);
  const K = Math.ceil(r / h) + 2;
  const push = (o, from = -1) => {
    if (out[o]) return;
    if (D[o] < far) {
      if (S[o] <= 0 || D[o] < onIt) return;
      const k = from >= 0 ? steps[from] + 1 : 1;
      if (k > K) return;
      if (from >= 0 && D[from] < far && W[o * 3] * W[from * 3] + W[o * 3 + 1] * W[from * 3 + 1] + W[o * 3 + 2] * W[from * 3 + 2] < agree) return;
      steps[o] = k;
    }
    out[o] = 1;
    Q[qt++] = o;
  };
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++)
        if (x === 0 || y === 0 || z === 0 || x === nx - 1 || y === ny - 1 || z === nz - 1) push(x + nx * (y + ny * z));
  const sxy = nx * ny;
  while (qh < qt) {
    const o = Q[qh++];
    const x = o % nx, y = ((o / nx) | 0) % ny, z = (o / sxy) | 0;
    if (x > 0) push(o - 1, o);
    if (x < nx - 1) push(o + 1, o);
    if (y > 0) push(o - nx, o);
    if (y < ny - 1) push(o + nx, o);
    if (z > 0) push(o - sxy, o);
    if (z < nz - 1) push(o + sxy, o);
  }
  // 3. the field (negative inside, as the tables' "below the iso level"; never exactly 0)
  const F = new Float32Array(N);
  const eps = h * 1e-4;
  for (let o = 0; o < N; o++) {
    const d = Math.sqrt(D[o]);
    let f = out[o] ? d : -d;
    if (Math.abs(f) < eps) f = f < 0 ? -eps : eps;
    F[o] = f;
  }
  onProgress(0.7, 'marching cubes');
  let M = marchingCubesGrid(F, dims, mn, h);
  M = dropSpecks(M, 32);
  onProgress(1, 'done');
  return { pos: M.pos, idx: M.idx, voxel: h, grid: dims };
}

/**
 * The zero of F (negative inside) on the whole grid: a vertex an edge crossed, shared by the cubes round it (by
 * the edge's number: its lower point × 3 + its axis), so the surface is welded; the normals out, where F grows.
 */
export function marchingCubesGrid(F, [nx, ny, nz], mn, h) {
  const C = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
  const E = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
  const off = C.map(([a, b, c]) => a + nx * (b + ny * c));
  // (each cube edge: its lower corner's offset and its axis)
  const edgeLow = E.map(([i, j]) => Math.min(off[i], off[j]));
  const edgeAxis = E.map(([i, j]) => (Math.abs(off[j] - off[i]) === 1 ? 0 : Math.abs(off[j] - off[i]) === nx ? 1 : 2));
  const edgeVert = new Map();
  let P = new Float32Array(1 << 16), np = 0;
  let I = new Uint32Array(1 << 16), ni = 0;
  const vid = new Int32Array(12);
  const sxy = nx * ny;
  for (let c = 0; c < nz - 1; c++)
    for (let b = 0; b < ny - 1; b++) {
      const row = nx * (b + ny * c);
      for (let a = 0; a < nx - 1; a++) {
        const o = row + a;
        let cube = 0;
        for (let k = 0; k < 8; k++) if (F[o + off[k]] < 0) cube |= 1 << k;
        if (cube === 0 || cube === 255) continue;
        const bits = EDGE_TABLE[cube];
        for (let e = 0; e < 12; e++) {
          if (!(bits & (1 << e))) continue;
          const key = (o + edgeLow[e]) * 3 + edgeAxis[e];
          let v = edgeVert.get(key);
          if (v === undefined) {
            const [i, j] = E[e];
            const fi = F[o + off[i]], fj = F[o + off[j]];
            const t = fi / (fi - fj);
            const ci = C[i], cj = C[j];
            if (np + 3 > P.length) {
              const Q = new Float32Array(P.length * 2);
              Q.set(P);
              P = Q;
            }
            P[np] = mn[0] + (a + ci[0] + (cj[0] - ci[0]) * t) * h;
            P[np + 1] = mn[1] + (b + ci[1] + (cj[1] - ci[1]) * t) * h;
            P[np + 2] = mn[2] + (c + ci[2] + (cj[2] - ci[2]) * t) * h;
            v = np / 3;
            np += 3;
            edgeVert.set(key, v);
          }
          vid[e] = v;
        }
        for (let k = cube * 16; TRI_TABLE[k] !== -1; k += 3) {
          const p = vid[TRI_TABLE[k]], q = vid[TRI_TABLE[k + 1]], r = vid[TRI_TABLE[k + 2]];
          if (p === q || q === r || p === r) continue;
          if (ni + 3 > I.length) {
            const J = new Uint32Array(I.length * 2);
            J.set(I);
            I = J;
          }
          I[ni++] = p;
          I[ni++] = q;
          I[ni++] = r;
        }
      }
    }
  void sxy;
  const out = { pos: P.slice(0, np), idx: I.slice(0, ni) };
  // (the tables' winding turned so the normals point out)
  if (signedVolume(out) < 0) for (let t = 0; t < out.idx.length; t += 3) [out.idx[t + 1], out.idx[t + 2]] = [out.idx[t + 2], out.idx[t + 1]];
  return out;
}

export function signedVolume({ pos: p, idx: I }) {
  let v = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

/** Connected pieces of fewer than minTris triangles dropped (unused vertices with them). */
export function dropSpecks(M, minTris = 8) {
  const nv = M.pos.length / 3, I = M.idx;
  const parent = new Int32Array(nv).map((_, i) => i);
  const find = (x) => {
    while (parent[x] !== x) x = parent[x] = parent[parent[x]];
    return x;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = find(I[t]), b = find(I[t + 1]);
    if (a !== b) parent[b] = a;
    const c = find(I[t + 2]), a2 = find(a);
    if (a2 !== c) parent[c] = a2;
  }
  const size = new Map();
  for (let t = 0; t < I.length; t += 3) {
    const r = find(I[t]);
    size.set(r, (size.get(r) ?? 0) + 1);
  }
  if ([...size.values()].every((s) => s >= minTris)) return M;
  const keep = [];
  for (let t = 0; t < I.length; t += 3) if (size.get(find(I[t])) >= minTris) keep.push(I[t], I[t + 1], I[t + 2]);
  return compactMesh({ pos: M.pos, idx: Uint32Array.from(keep) });
}

/** Only the vertices its triangles use, renumbered. */
export function compactMesh(M) {
  const nv = M.pos.length / 3;
  const map = new Int32Array(nv).fill(-1);
  let k = 0;
  const I = new Uint32Array(M.idx.length);
  for (let i = 0; i < M.idx.length; i++) {
    const v = M.idx[i];
    if (map[v] < 0) map[v] = k++;
    I[i] = map[v];
  }
  const pos = new Float32Array(k * 3);
  for (let v = 0; v < nv; v++) if (map[v] >= 0) pos.set(M.pos.subarray(v * 3, v * 3 + 3), map[v] * 3);
  return { ...M, pos, idx: I };
}
