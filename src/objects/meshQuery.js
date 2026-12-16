/**
 * Nearest-surface queries on a designed mesh (objects/design.js's arrays), for the remesher and its bakes
 * (objects/remesh.js, objects/bake.js): plain JS, nothing imported, so the remesh worker loads it as it is.
 *
 *   new TriGrid(pos, idx, { cell })      the triangles binned in a uniform grid (each in the cells its box
 *                                        touches; the grid at most ~2 M cells)
 *     .closest(x, y, z, maxR, out)       the nearest point on any triangle within maxR (Infinity: anywhere):
 *                                        out = { t, d2, x, y, z, b0, b1, b2 (barycentric) } → true, or false
 *   new SegGrid(pos, segs, { cell })     the same for segments (a mesh's sharp edges): .closest → { s, d2, x, y, z, f }
 *   closestOnTriangle(p, a, b, c, out)   Ericson's (Real-Time Collision Detection 5.1.5): out[0..2] the point,
 *                                        out[3..5] its barycentric weights
 *   vertexNormals(pos, idx, W)           angle-weighted normals of each welded place (W: weldMap-like, each
 *                                        vertex's first twin), → Float32Array a vertex
 *   cornerNormals(pos, idx, W, crease)   each triangle corner's normal over the faces round its place that turn
 *                                        less than `crease` degrees from its own (as objects/design.js
 *                                        creasedMesh draws them), → Float32Array (9 a triangle)
 */

const cellHash = (x, y, z) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) | 0;

/** The nearest point of triangle abc to p: out = [x, y, z, wa, wb, wc]. */
export function closestOnTriangle(px, py, pz, P, a, b, c, out) {
  const ax = P[a], ay = P[a + 1], az = P[a + 2];
  const abx = P[b] - ax, aby = P[b + 1] - ay, abz = P[b + 2] - az;
  const acx = P[c] - ax, acy = P[c + 1] - ay, acz = P[c + 2] - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return set(out, ax, ay, az, 1, 0, 0);
  const bpx = px - P[b], bpy = py - P[b + 1], bpz = pz - P[b + 2];
  const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return set(out, P[b], P[b + 1], P[b + 2], 0, 1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3 || 1e-30);
    return set(out, ax + v * abx, ay + v * aby, az + v * abz, 1 - v, v, 0);
  }
  const cpx = px - P[c], cpy = py - P[c + 1], cpz = pz - P[c + 2];
  const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return set(out, P[c], P[c + 1], P[c + 2], 0, 0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6 || 1e-30);
    return set(out, ax + w * acx, ay + w * acy, az + w * acz, 1 - w, 0, w);
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6) || 1e-30);
    return set(out, P[b] + w * (P[c] - P[b]), P[b + 1] + w * (P[c + 1] - P[b + 1]), P[b + 2] + w * (P[c + 2] - P[b + 2]), 0, 1 - w, w);
  }
  const den = 1 / (va + vb + vc || 1e-30);
  const v = vb * den, w = vc * den;
  return set(out, ax + abx * v + acx * w, ay + aby * v + acy * w, az + abz * v + acz * w, 1 - v - w, v, w);
}
function set(o, x, y, z, u, v, w) {
  o[0] = x;
  o[1] = y;
  o[2] = z;
  o[3] = u;
  o[4] = v;
  o[5] = w;
  return o;
}

/** A uniform grid of items, each in the cells its box (grown by pad) touches. */
class Grid {
  constructor(boxOf, n, cell, mn, mx) {
    const ext = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
    // (at most ~2 M cells: a larger cell where the box is large for it)
    const vol = Math.max(1e-12, (ext[0] + cell) * (ext[1] + cell) * (ext[2] + cell));
    this.c = Math.max(cell, Math.cbrt(vol / 2e6), 1e-6);
    this.mn = mn;
    this.dims = ext.map((e) => Math.max(1, Math.floor(e / this.c) + 1));
    const [nx, ny, nz] = this.dims;
    const count = new Int32Array(nx * ny * nz + 1);
    const box = new Int32Array(6);
    const lo = (v, k) => Math.max(0, Math.min(this.dims[k] - 1, Math.floor((v - mn[k]) / this.c)));
    const range = (i) => {
      const b = boxOf(i);
      for (let k = 0; k < 3; k++) (box[k] = lo(b[k], k)), (box[k + 3] = lo(b[k + 3], k));
    };
    for (let i = 0; i < n; i++) {
      range(i);
      for (let z = box[2]; z <= box[5]; z++) for (let y = box[1]; y <= box[4]; y++) for (let x = box[0]; x <= box[3]; x++) count[x + nx * (y + ny * z) + 1]++;
    }
    for (let i = 0; i < nx * ny * nz; i++) count[i + 1] += count[i];
    const items = new Int32Array(count[nx * ny * nz]);
    const fill = count.slice(0, nx * ny * nz);
    for (let i = 0; i < n; i++) {
      range(i);
      for (let z = box[2]; z <= box[5]; z++) for (let y = box[1]; y <= box[4]; y++) for (let x = box[0]; x <= box[3]; x++) items[fill[x + nx * (y + ny * z)]++] = i;
    }
    this.off = count;
    this.items = items;
    this.stamp = new Int32Array(n);
    this.q = 0;
  }
  /** Visit the items of the cells round (x, y, z), ring by ring, until test(item) says the best is nearer than the next ring. */
  search(x, y, z, maxR, test, best) {
    const { c, mn, dims, off, items, stamp } = this;
    const [nx, ny, nz] = dims;
    const q = ++this.q;
    const cx = Math.floor((x - mn[0]) / c), cy = Math.floor((y - mn[1]) / c), cz = Math.floor((z - mn[2]) / c);
    // (how far the point is outside the grid: its rings start there)
    const out = Math.max(0, -cx, -cy, -cz, cx - nx + 1, cy - ny + 1, cz - nz + 1);
    const maxRing = Math.max(nx, ny, nz) + out + 1;
    for (let r = Math.max(0, out - 1); r <= maxRing; r++) {
      const reach = (r - 1) * c;
      if (reach > maxR) break;
      if (best() <= reach * reach && r > 0) break;
      const x0 = Math.max(0, cx - r), x1 = Math.min(nx - 1, cx + r), y0 = Math.max(0, cy - r), y1 = Math.min(ny - 1, cy + r), z0 = Math.max(0, cz - r), z1 = Math.min(nz - 1, cz + r);
      for (let k = z0; k <= z1; k++)
        for (let j = y0; j <= y1; j++) {
          const onShell = k === cz - r || k === cz + r || j === cy - r || j === cy + r;
          for (let i = x0; i <= x1; i += onShell ? 1 : Math.max(1, x1 - x0)) {
            if (!onShell && i !== cx - r && i !== cx + r) continue;
            const o = i + nx * (j + ny * k);
            for (let e = off[o]; e < off[o + 1]; e++) {
              const it = items[e];
              if (stamp[it] === q) continue;
              stamp[it] = q;
              test(it);
            }
          }
        }
    }
  }
}

function boundsOf(pos) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = pos[i + k];
      if (v < mn[k]) mn[k] = v;
      if (v > mx[k]) mx[k] = v;
    }
  if (!(mn[0] <= mx[0])) return { mn: [0, 0, 0], mx: [0, 0, 0] };
  return { mn, mx };
}

/** Its mean edge (a sample). */
export function meanEdgeOf(pos, idx) {
  let s = 0, n = 0;
  const step = Math.max(3, Math.floor(idx.length / 3 / 4000) * 3);
  for (let t = 0; t < idx.length; t += step) {
    const a = idx[t] * 3, b = idx[t + 1] * 3;
    s += Math.hypot(pos[a] - pos[b], pos[a + 1] - pos[b + 1], pos[a + 2] - pos[b + 2]);
    n++;
  }
  return n ? s / n : 0.05;
}

export class TriGrid {
  constructor(pos, idx, { cell = null } = {}) {
    this.pos = pos;
    this.idx = idx;
    const nt = idx.length / 3;
    const { mn, mx } = boundsOf(pos);
    const c = cell ?? Math.max(1e-6, meanEdgeOf(pos, idx) * 1.5);
    const B = new Float64Array(6);
    this.grid = new Grid(
      (t) => {
        const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, d = idx[t * 3 + 2] * 3;
        for (let k = 0; k < 3; k++) {
          B[k] = Math.min(pos[a + k], pos[b + k], pos[d + k]);
          B[k + 3] = Math.max(pos[a + k], pos[b + k], pos[d + k]);
        }
        return B;
      },
      nt,
      c,
      mn,
      mx,
    );
    this.tmp = new Float64Array(6);
  }
  /** The nearest point within maxR (of the triangles accept(t) passes, when given): out { t, d2, x, y, z, b0, b1, b2 } → found. */
  closest(x, y, z, maxR = Infinity, out = {}, accept = null) {
    const P = this.pos, I = this.idx, tmp = this.tmp;
    let bd = maxR === Infinity ? Infinity : maxR * maxR, bt = -1;
    let bx = 0, by = 0, bz = 0, b0 = 0, b1 = 0, b2 = 0;
    this.grid.search(
      x,
      y,
      z,
      maxR,
      (t) => {
        if (accept && !accept(t)) return;
        closestOnTriangle(x, y, z, P, I[t * 3] * 3, I[t * 3 + 1] * 3, I[t * 3 + 2] * 3, tmp);
        const d = (tmp[0] - x) ** 2 + (tmp[1] - y) ** 2 + (tmp[2] - z) ** 2;
        if (d < bd) (bd = d), (bt = t), (bx = tmp[0]), (by = tmp[1]), (bz = tmp[2]), (b0 = tmp[3]), (b1 = tmp[4]), (b2 = tmp[5]);
      },
      () => bd,
    );
    if (bt < 0) return false;
    out.t = bt;
    out.d2 = bd;
    out.x = bx;
    out.y = by;
    out.z = bz;
    out.b0 = b0;
    out.b1 = b1;
    out.b2 = b2;
    return true;
  }
}

export class SegGrid {
  /** segs: [a, b, a, b, …] vertex numbers of pos. */
  constructor(pos, segs, { cell = null } = {}) {
    this.pos = pos;
    this.segs = segs;
    const ns = segs.length / 2;
    const { mn, mx } = boundsOf(pos);
    let c = cell;
    if (!c) {
      let s = 0;
      for (let i = 0; i < Math.min(ns, 2000); i++) s += Math.hypot(...[0, 1, 2].map((k) => pos[segs[i * 2] * 3 + k] - pos[segs[i * 2 + 1] * 3 + k]));
      c = Math.max(1e-6, (s / Math.max(1, Math.min(ns, 2000))) * 1.5);
    }
    const B = new Float64Array(6);
    this.grid = new Grid(
      (i) => {
        const a = segs[i * 2] * 3, b = segs[i * 2 + 1] * 3;
        for (let k = 0; k < 3; k++) (B[k] = Math.min(pos[a + k], pos[b + k])), (B[k + 3] = Math.max(pos[a + k], pos[b + k]));
        return B;
      },
      ns,
      c,
      mn,
      mx,
    );
  }
  closest(x, y, z, maxR = Infinity, out = {}) {
    const P = this.pos, S = this.segs;
    let bd = maxR === Infinity ? Infinity : maxR * maxR, bs = -1, bx = 0, by = 0, bz = 0, bf = 0;
    this.grid.search(
      x,
      y,
      z,
      maxR,
      (s) => {
        const a = S[s * 2] * 3, b = S[s * 2 + 1] * 3;
        const ex = P[b] - P[a], ey = P[b + 1] - P[a + 1], ez = P[b + 2] - P[a + 2];
        const L = ex * ex + ey * ey + ez * ez;
        let f = L > 0 ? ((x - P[a]) * ex + (y - P[a + 1]) * ey + (z - P[a + 2]) * ez) / L : 0;
        f = f < 0 ? 0 : f > 1 ? 1 : f;
        const qx = P[a] + ex * f, qy = P[a + 1] + ey * f, qz = P[a + 2] + ez * f;
        const d = (qx - x) ** 2 + (qy - y) ** 2 + (qz - z) ** 2;
        if (d < bd) (bd = d), (bs = s), (bx = qx), (by = qy), (bz = qz), (bf = f);
      },
      () => bd,
    );
    if (bs < 0) return false;
    Object.assign(out, { s: bs, d2: bd, x: bx, y: by, z: bz, f: bf });
    return true;
  }
}

/** Vertices within eps as one, by a hash of eps cells (the 27 round each looked in): → Int32Array, each its first twin. */
export function weldNearby(pos, eps = 1e-6) {
  const n = pos.length / 3;
  const out = new Int32Array(n);
  const grid = new Map();
  const e2 = eps * eps;
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const cx = Math.floor(x / eps), cy = Math.floor(y / eps), cz = Math.floor(z / eps);
    let hit = -1;
    for (let dx = -1; dx <= 1 && hit < 0; dx++)
      for (let dy = -1; dy <= 1 && hit < 0; dy++)
        for (let dz = -1; dz <= 1 && hit < 0; dz++) {
          const L = grid.get(cellHash(cx + dx, cy + dy, cz + dz));
          if (L) for (const j of L) if ((pos[j * 3] - x) ** 2 + (pos[j * 3 + 1] - y) ** 2 + (pos[j * 3 + 2] - z) ** 2 <= e2) hit = j;
        }
    if (hit >= 0) out[i] = hit;
    else {
      out[i] = i;
      const k = cellHash(cx, cy, cz);
      const L = grid.get(k);
      L ? L.push(i) : grid.set(k, [i]);
    }
  }
  return out;
}

/** A triangle's normal (not normalised: twice its area long) into o at k. */
export function faceNormal(P, I, t, o, k = 0) {
  const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
  const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  o[k] = uy * vz - uz * vy;
  o[k + 1] = uz * vx - ux * vz;
  o[k + 2] = ux * vy - uy * vx;
  return o;
}

/** Each triangle's unit normal (Float32Array, 3 a triangle). */
export function faceNormals(P, I) {
  const nt = I.length / 3;
  const N = new Float32Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    faceNormal(P, I, t, N, t * 3);
    const l = Math.hypot(N[t * 3], N[t * 3 + 1], N[t * 3 + 2]) || 1;
    N[t * 3] /= l;
    N[t * 3 + 1] /= l;
    N[t * 3 + 2] /= l;
  }
  return N;
}

/** The corner angle at corner k of triangle t. */
function cornerAngle(P, I, t, k) {
  const a = I[t * 3 + k] * 3, b = I[t * 3 + ((k + 1) % 3)] * 3, c = I[t * 3 + ((k + 2) % 3)] * 3;
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
  const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  const l = Math.hypot(ux, uy, uz) * Math.hypot(vx, vy, vz);
  return l > 0 ? Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy + uz * vz) / l))) : 0;
}

/** Angle-weighted normals of the welded places (W: each vertex's first twin; null: none welded). → a normal a vertex. */
export function vertexNormals(P, I, W = null) {
  const nv = P.length / 3, nt = I.length / 3;
  const N = new Float32Array(nv * 3);
  const F = faceNormals(P, I);
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const v = W ? W[I[t * 3 + k]] : I[t * 3 + k];
      const w = cornerAngle(P, I, t, k);
      N[v * 3] += F[t * 3] * w;
      N[v * 3 + 1] += F[t * 3 + 1] * w;
      N[v * 3 + 2] += F[t * 3 + 2] * w;
    }
  for (let v = 0; v < nv; v++) {
    const s = W ? W[v] : v;
    if (s !== v) {
      N[v * 3] = N[s * 3];
      N[v * 3 + 1] = N[s * 3 + 1];
      N[v * 3 + 2] = N[s * 3 + 2];
      continue;
    }
  }
  for (let v = 0; v < nv; v++) {
    const l = Math.hypot(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]) || 1;
    N[v * 3] /= l;
    N[v * 3 + 1] /= l;
    N[v * 3 + 2] /= l;
  }
  return N;
}

/**
 * Each triangle corner's normal: the area-weighted normals of the faces round its welded place that turn less
 * than `crease` degrees from its own face (≥ 180: smooth). → Float32Array, 9 a triangle.
 */
export function cornerNormals(P, I, W = null, crease = 180) {
  const nt = I.length / 3, nv = P.length / 3;
  const A = new Float32Array(nt * 3);
  for (let t = 0; t < nt; t++) faceNormal(P, I, t, A, t * 3);
  const F = new Float32Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const l = Math.hypot(A[t * 3], A[t * 3 + 1], A[t * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) F[t * 3 + k] = A[t * 3 + k] / l;
  }
  // the faces round each place
  const place = (i) => (W ? W[i] : i);
  const cnt = new Int32Array(nv + 1);
  for (let i = 0; i < I.length; i++) cnt[place(I[i]) + 1]++;
  for (let v = 0; v < nv; v++) cnt[v + 1] += cnt[v];
  const ring = new Int32Array(I.length);
  const fill = cnt.slice(0, nv);
  for (let i = 0; i < I.length; i++) ring[fill[place(I[i])]++] = (i / 3) | 0;
  const out = new Float32Array(nt * 9);
  const smooth = crease >= 180;
  const cos = Math.cos((Math.min(180, crease) * Math.PI) / 180);
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const v = place(I[t * 3 + k]);
      let x = 0, y = 0, z = 0;
      for (let e = cnt[v]; e < cnt[v + 1]; e++) {
        const s = ring[e];
        if (!smooth && s !== t && F[s * 3] * F[t * 3] + F[s * 3 + 1] * F[t * 3 + 1] + F[s * 3 + 2] * F[t * 3 + 2] < cos) continue;
        x += A[s * 3];
        y += A[s * 3 + 1];
        z += A[s * 3 + 2];
      }
      const l = Math.hypot(x, y, z) || 1;
      out[t * 9 + k * 3] = x / l;
      out[t * 9 + k * 3 + 1] = y / l;
      out[t * 9 + k * 3 + 2] = z / l;
    }
  return out;
}

export { boundsOf };
