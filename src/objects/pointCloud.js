/**
 * Point clouds to meshes (the 📦 Objects module's scans: a phone's or a desktop tool's scan, a lidar
 * cut-out), in the browser, in a worker (objects/pointCloud.worker.js; objects/scan.js starts it):
 *
 *   read      PLY (models/meshTools.js reads it with three.js's loader), XYZ / TXT (x y z, then colours
 *             or normals), LAS (uncompressed, point formats 0–10; LAZ is not read); colours kept
 *   bounded   at most 2 M points (every k-th), then thinned to one point a half cell (their mean)
 *   normals   from each point's neighbours (the plane through them: the covariance's least
 *             direction), turned to agree with their neighbours outward from the top (Hoppe et al.
 *             1992), unless the file has them
 *   surface   a signed distance on a grid (each point's tangent plane, weighted by nearness), its
 *             zero by marching cubes (objects/mcTables.js); bits smaller than 2 % dropped
 *   decimated by vertex clustering when over maxTris; coloured from the nearest points
 *
 * Pure JS (no three.js, nothing imported bare): node tests it (a sphere's cloud → a closed sphere).
 */
import { EDGE_TABLE, TRI_TABLE } from './mcTables.js';

export const MAX_POINTS = 2_000_000;
export const CLOUD_EXT = ['xyz', 'txt', 'las', 'pts', 'csv'];

/* ---------------- reading ---------------- */

/** XYZ / TXT / PTS / CSV: a point a line (x y z, then r g b and / or nx ny nz). → { pos, col?, nrm? }. */
export function parseXYZ(text, { max = MAX_POINTS } = {}) {
  const P = [], C = [], N = [];
  let cols = 0;
  let mode = null;
  const lines = String(text).split(/\r?\n/);
  // (a PTS's first line: the count)
  for (const line of lines) {
    const s = line.trim();
    if (!s || s[0] === '#' || s[0] === '/' || /^[a-z]/i.test(s)) continue;
    const v = s.split(/[\s,;]+/).map(Number);
    if (v.length < 3 || v.slice(0, 3).some((x) => !Number.isFinite(x))) continue;
    if (!cols) cols = v.length;
    if (v.length !== cols) continue;
    P.push(v[0], v[1], v[2]);
    if (cols >= 6) {
      const a = v.slice(3, 6);
      if (!mode) mode = cols === 9 ? 'cn' : a.every((x) => Math.abs(x) <= 1.0001) && Math.abs(Math.hypot(...a) - 1) < 0.05 ? 'n' : 'c';
      if (mode === 'n') N.push(...a);
      else C.push(...a);
      if (cols >= 9) {
        const b = v.slice(6, 9);
        if (mode === 'cn') N.push(...b);
      }
    } else if (cols === 4 || cols === 7) C.push(v[3], v[3], v[3]); // (an intensity: grey)
    if (P.length / 3 >= max * 4) break;
  }
  const out = { pos: Float32Array.from(P) };
  if (C.length === P.length) {
    const hi = C.reduce((m, x) => Math.max(m, x), 0);
    const k = hi > 255 ? 1 / 65535 : hi > 1 ? 1 / 255 : 1;
    out.col = Float32Array.from(C, (x) => Math.min(1, Math.max(0, x * k)));
  }
  if (N.length === P.length) out.nrm = Float32Array.from(N);
  return out;
}

/**
 * LAS (1.0–1.4, uncompressed): its points (scaled and offset; z up in the file, y up here: x, z, −y),
 * colours in the formats that have them. Throws on LAZ (compressed) or what is not LAS.
 */
export function parseLAS(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (String.fromCharCode(b[0], b[1], b[2], b[3]) !== 'LASF') throw new Error('Not a LAS file');
  const minor = b[25];
  const start = dv.getUint32(96, true);
  const fmtByte = b[104];
  if (fmtByte & 0xc0) throw new Error('A compressed LAS (LAZ): decompress it to .las first');
  const fmt = fmtByte & 0x3f;
  const rec = dv.getUint16(105, true);
  let count = dv.getUint32(107, true);
  if (!count && minor >= 4 && b.length >= 255) count = Number(dv.getBigUint64(247, true));
  const sc = [dv.getFloat64(131, true), dv.getFloat64(139, true), dv.getFloat64(147, true)];
  const of = [dv.getFloat64(155, true), dv.getFloat64(163, true), dv.getFloat64(171, true)];
  count = Math.min(count, Math.floor((b.length - start) / rec));
  const step = Math.max(1, Math.ceil(count / MAX_POINTS));
  const n = Math.ceil(count / step);
  const rgbAt = { 2: 20, 3: 28, 5: 28, 7: 30, 8: 30, 10: 30 }[fmt];
  const pos = new Float32Array(n * 3);
  const col = rgbAt != null ? new Float32Array(n * 3) : null;
  // (relative to the first point: a survey's coordinates are millions of metres, past a float's precision)
  const x0 = dv.getInt32(start, true) * sc[0] + of[0], y0 = dv.getInt32(start + 4, true) * sc[1] + of[1], z0 = dv.getInt32(start + 8, true) * sc[2] + of[2];
  let hi = 0;
  for (let i = 0, j = 0; i < count && j < n; i += step, j++) {
    const o = start + i * rec;
    const x = dv.getInt32(o, true) * sc[0] + of[0] - x0, y = dv.getInt32(o + 4, true) * sc[1] + of[1] - y0, z = dv.getInt32(o + 8, true) * sc[2] + of[2] - z0;
    pos[j * 3] = x;
    pos[j * 3 + 1] = z;
    pos[j * 3 + 2] = -y;
    if (col) for (let k = 0; k < 3; k++) hi = Math.max(hi, (col[j * 3 + k] = dv.getUint16(o + rgbAt + k * 2, true)));
  }
  if (col) {
    const k = hi > 255 ? 1 / 65535 : 1 / 255;
    for (let i = 0; i < col.length; i++) col[i] *= k;
  }
  return col ? { pos, col } : { pos };
}

/* ---------------- a grid of points ---------------- */

function boundsOf(pos) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = pos[i + k];
      if (v < mn[k]) mn[k] = v;
      if (v > mx[k]) mx[k] = v;
    }
  return { mn, mx };
}

/** Points thinned to one a cell (their mean position, colour, normal). */
function thin(cloud, mn, cell, every = 1) {
  const map = new Map();
  const { pos, col, nrm } = cloud;
  const n = pos.length / 3;
  const acc = [];
  for (let i = 0; i < n; i += every) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const key = `${Math.floor((x - mn[0]) / cell)},${Math.floor((y - mn[1]) / cell)},${Math.floor((z - mn[2]) / cell)}`;
    let a = map.get(key);
    if (a === undefined) {
      map.set(key, (a = acc.length));
      acc.push([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    }
    const q = acc[a];
    q[0] += x;
    q[1] += y;
    q[2] += z;
    if (col) (q[3] += col[i * 3]), (q[4] += col[i * 3 + 1]), (q[5] += col[i * 3 + 2]);
    if (nrm) (q[6] += nrm[i * 3]), (q[7] += nrm[i * 3 + 1]), (q[8] += nrm[i * 3 + 2]);
    q[9]++;
  }
  const m = acc.length;
  const P = new Float32Array(m * 3), C = col ? new Float32Array(m * 3) : null, N = nrm ? new Float32Array(m * 3) : null;
  acc.forEach((q, j) => {
    for (let k = 0; k < 3; k++) P[j * 3 + k] = q[k] / q[9];
    if (C) for (let k = 0; k < 3; k++) C[j * 3 + k] = q[3 + k] / q[9];
    if (N) {
      const l = Math.hypot(q[6], q[7], q[8]) || 1;
      for (let k = 0; k < 3; k++) N[j * 3 + k] = q[6 + k] / l;
    }
  });
  return { pos: P, col: C, nrm: N };
}

class Hash {
  constructor(pos, cell) {
    this.cell = cell;
    this.pos = pos;
    this.map = new Map();
    for (let i = 0; i < pos.length / 3; i++) {
      const k = this.key(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      let a = this.map.get(k);
      if (!a) this.map.set(k, (a = []));
      a.push(i);
    }
  }
  key(x, y, z) {
    const c = this.cell;
    return `${Math.floor(x / c)},${Math.floor(y / c)},${Math.floor(z / c)}`;
  }
  /** The points within r (r ≤ 1.5 cells). */
  near(x, y, z, r, out = []) {
    out.length = 0;
    const c = this.cell;
    const ix = Math.floor(x / c), iy = Math.floor(y / c), iz = Math.floor(z / c);
    const span = Math.ceil(r / c);
    const P = this.pos;
    for (let a = -span; a <= span; a++)
      for (let b = -span; b <= span; b++)
        for (let d = -span; d <= span; d++) {
          const L = this.map.get(`${ix + a},${iy + b},${iz + d}`);
          if (!L) continue;
          for (const i of L) {
            const dx = P[i * 3] - x, dy = P[i * 3 + 1] - y, dz = P[i * 3 + 2] - z;
            if (dx * dx + dy * dy + dz * dz <= r * r) out.push(i);
          }
        }
    return out;
  }
}

/** The least eigenvector of a symmetric 3×3 (Jacobi): the normal of the plane through the points. */
function leastAxis(c) {
  const a = [[c[0], c[1], c[2]], [c[1], c[3], c[4]], [c[2], c[4], c[5]]];
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 12; sweep++) {
    let off = Math.abs(a[0][1]) + Math.abs(a[0][2]) + Math.abs(a[1][2]);
    if (off < 1e-14) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(a[p][q]) < 1e-18) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const cs = 1 / Math.sqrt(t * t + 1), sn = t * cs;
      for (let k = 0; k < 3; k++) {
        const akp = a[k][p], akq = a[k][q];
        a[k][p] = cs * akp - sn * akq;
        a[k][q] = sn * akp + cs * akq;
      }
      for (let k = 0; k < 3; k++) {
        const apk = a[p][k], aqk = a[q][k];
        a[p][k] = cs * apk - sn * aqk;
        a[q][k] = sn * apk + cs * aqk;
      }
      for (let k = 0; k < 3; k++) {
        const vkp = v[k][p], vkq = v[k][q];
        v[k][p] = cs * vkp - sn * vkq;
        v[k][q] = sn * vkp + cs * vkq;
      }
    }
  }
  let m = 0;
  for (let k = 1; k < 3; k++) if (a[k][k] < a[m][m]) m = k;
  return [v[0][m], v[1][m], v[2][m]];
}

/** Normals from neighbours, turned to agree (from the top point, pointing up), the rest outward from the middle. */
export function estimateNormals(pos, radius) {
  const n = pos.length / 3;
  const H = new Hash(pos, radius);
  const N = new Float32Array(n * 3);
  const nbs = new Array(n);
  const tmp = [];
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const L = H.near(x, y, z, radius, tmp);
    let mx = 0, my = 0, mz = 0;
    for (const j of L) (mx += pos[j * 3]), (my += pos[j * 3 + 1]), (mz += pos[j * 3 + 2]);
    mx /= L.length;
    my /= L.length;
    mz /= L.length;
    const c = [0, 0, 0, 0, 0, 0];
    for (const j of L) {
      const dx = pos[j * 3] - mx, dy = pos[j * 3 + 1] - my, dz = pos[j * 3 + 2] - mz;
      c[0] += dx * dx;
      c[1] += dx * dy;
      c[2] += dx * dz;
      c[3] += dy * dy;
      c[4] += dy * dz;
      c[5] += dz * dz;
    }
    const v = L.length >= 3 ? leastAxis(c) : [0, 1, 0];
    N.set(v, i * 3);
    // (its nearest few, for turning them to agree)
    nbs[i] = L.length > 12 ? L.map((j) => [j, (pos[j * 3] - x) ** 2 + (pos[j * 3 + 1] - y) ** 2 + (pos[j * 3 + 2] - z) ** 2]).sort((a, b) => a[1] - b[1]).slice(1, 13).map((q) => q[0]) : L.filter((j) => j !== i);
  }
  orientNormals(pos, N, nbs);
  return N;
}

function orientNormals(pos, N, nbs) {
  const n = pos.length / 3;
  const done = new Uint8Array(n);
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < n; i++) (cx += pos[i * 3]), (cy += pos[i * 3 + 1]), (cz += pos[i * 3 + 2]);
  cx /= n;
  cy /= n;
  cz /= n;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => pos[b * 3 + 1] - pos[a * 3 + 1]);
  const queue = new Int32Array(n);
  for (const seed of order) {
    if (done[seed]) continue;
    // a seed: its normal outward from the middle (the top one: up)
    const out = (pos[seed * 3] - cx) * N[seed * 3] + (pos[seed * 3 + 1] - cy) * N[seed * 3 + 1] + (pos[seed * 3 + 2] - cz) * N[seed * 3 + 2];
    if (out < 0) for (let k = 0; k < 3; k++) N[seed * 3 + k] *= -1;
    done[seed] = 1;
    let h = 0, t = 0;
    queue[t++] = seed;
    while (h < t) {
      const i = queue[h++];
      for (const j of nbs[i]) {
        if (done[j]) continue;
        const d = N[i * 3] * N[j * 3] + N[i * 3 + 1] * N[j * 3 + 1] + N[i * 3 + 2] * N[j * 3 + 2];
        if (d < 0) for (let k = 0; k < 3; k++) N[j * 3 + k] *= -1;
        done[j] = 1;
        queue[t++] = j;
      }
    }
  }
}

/* ---------------- the surface ---------------- */

/**
 * A point cloud ({ pos, col?, nrm? }) as a mesh: { pos, idx, col (or null), stats }. opts: res (the
 * grid's cells along its longest side, 32–192), maxTris (decimated past it), onProgress(fraction, what).
 */
export function meshPoints(cloud, { res = 96, maxTris = 120000, onProgress = () => {} } = {}) {
  const n0 = cloud.pos.length / 3;
  if (n0 < 16) throw new Error('Too few points to make a surface of');
  res = Math.max(8, Math.min(192, Math.round(res)));
  const every = Math.max(1, Math.ceil(n0 / MAX_POINTS));
  onProgress(0.02, 'bounds');
  const { mn: b0, mx: b1 } = boundsOf(cloud.pos);
  const longest = Math.max(b1[0] - b0[0], b1[1] - b0[1], b1[2] - b0[2], 1e-6);
  const h = longest / res;
  onProgress(0.08, 'thinning');
  const T = thin(cloud, b0, h * 0.5, every);
  const np = T.pos.length / 3;
  // how far apart the points are (a sparse scan: its planes reach further, so the surface closes)
  const gap = spacing(T.pos, h);
  const R = Math.max(h * 2, gap * 1.8);
  // the grid: a band round the points as wide as their reach
  const margin = Math.ceil(R / h) + 1;
  const mn = b0.map((v) => v - margin * h);
  const dims = [0, 1, 2].map((k) => Math.ceil((b1[k] - b0[k]) / h) + 2 * margin + 1);
  onProgress(0.2, 'normals');
  const nrm = T.nrm ?? estimateNormals(T.pos, Math.max(h * 2.2, gap * 1.6));
  onProgress(0.5, 'distance');
  // the signed distance at the grid's nodes near the points: their tangent planes, weighted
  const [nx, ny, nz] = dims;
  const N = nx * ny * nz;
  const sum = new Float32Array(N), wsum = new Float32Array(N);
  const R2 = R * R;
  const span = Math.ceil(R / h);
  for (let i = 0; i < np; i++) {
    const px = T.pos[i * 3], py = T.pos[i * 3 + 1], pz = T.pos[i * 3 + 2];
    const qx = nrm[i * 3], qy = nrm[i * 3 + 1], qz = nrm[i * 3 + 2];
    const gx = Math.round((px - mn[0]) / h), gy = Math.round((py - mn[1]) / h), gz = Math.round((pz - mn[2]) / h);
    for (let c = Math.max(0, gz - span); c <= Math.min(nz - 1, gz + span); c++)
      for (let b = Math.max(0, gy - span); b <= Math.min(ny - 1, gy + span); b++)
        for (let a = Math.max(0, gx - span); a <= Math.min(nx - 1, gx + span); a++) {
          const dx = mn[0] + a * h - px, dy = mn[1] + b * h - py, dz = mn[2] + c * h - pz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > R2) continue;
          const w = Math.exp((-d2 / R2) * 4);
          const o = a + nx * (b + ny * c);
          sum[o] += w * (dx * qx + dy * qy + dz * qz);
          wsum[o] += w;
        }
  }
  const F = new Float32Array(N);
  const ok = new Uint8Array(N);
  for (let o = 0; o < N; o++)
    if (wsum[o] > 1e-3) {
      F[o] = sum[o] / wsum[o];
      ok[o] = 1;
    }
  onProgress(0.7, 'marching cubes');
  let M = marchingCubes(F, ok, dims, mn, h);
  M = dropSmall(M, 0.02);
  if (M.idx.length / 3 > maxTris) {
    onProgress(0.85, 'decimating');
    M = clusterDecimate(M, maxTris);
  }
  onProgress(0.93, 'colours');
  let col = null;
  if (T.col) {
    const H = new Hash(T.pos, h);
    const nv = M.pos.length / 3;
    col = new Float32Array(nv * 3).fill(0.7);
    const tmp = [];
    for (let v = 0; v < nv; v++) {
      const x = M.pos[v * 3], y = M.pos[v * 3 + 1], z = M.pos[v * 3 + 2];
      let L = H.near(x, y, z, h * 1.5, tmp);
      if (!L.length) L = H.near(x, y, z, h * 3, tmp);
      let best = -1, bd = Infinity;
      for (const j of L) {
        const d = (T.pos[j * 3] - x) ** 2 + (T.pos[j * 3 + 1] - y) ** 2 + (T.pos[j * 3 + 2] - z) ** 2;
        if (d < bd) (bd = d), (best = j);
      }
      if (best >= 0) col.set(T.col.subarray(best * 3, best * 3 + 3), v * 3);
    }
  }
  onProgress(1, 'done');
  return { pos: M.pos, idx: M.idx, col, stats: { points: n0, used: np, cell: h, grid: dims, tris: M.idx.length / 3 } };
}

/** The points' typical reach: the median distance to the sixth nearest, of a sample of them (up to 8 cells): a scan's planes must reach that far to meet. */
function spacing(pos, h) {
  const n = pos.length / 3;
  const H = new Hash(pos, h);
  const step = Math.max(1, Math.floor(n / 400));
  const d = [];
  const tmp = [];
  for (let i = 0; i < n; i += step) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    for (let r = h; r <= h * 8; r *= 2) {
      const L = H.near(x, y, z, r, tmp);
      if (L.length < 7 && r < h * 8) continue;
      const ds = L.filter((j) => j !== i).map((j) => Math.hypot(pos[j * 3] - x, pos[j * 3 + 1] - y, pos[j * 3 + 2] - z)).sort((a, b) => a - b);
      if (ds.length) d.push(ds[Math.min(5, ds.length - 1)]);
      break;
    }
  }
  d.sort((a, b) => a - b);
  return d.length ? d[d.length >> 1] : h;
}

/** The zero of F (positive outside) over the grid nodes marked ok: triangles, a vertex an edge crossed. */
export function marchingCubes(F, ok, [nx, ny, nz], mn, h) {
  const P = [], I = [];
  const edgeVert = new Map();
  // the cube's corners and edges (as three.js's tables number them)
  const C = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
  const E = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
  const at = (a, b, c) => a + nx * (b + ny * c);
  const vid = new Int32Array(12);
  for (let c = 0; c < nz - 1; c++)
    for (let b = 0; b < ny - 1; b++)
      for (let a = 0; a < nx - 1; a++) {
        let cube = 0, good = true;
        const o = [];
        for (let k = 0; k < 8; k++) {
          const q = at(a + C[k][0], b + C[k][1], c + C[k][2]);
          if (!ok[q]) {
            good = false;
            break;
          }
          o.push(q);
          // (inside: negative, as the tables' "below the iso level")
          if (F[q] < 0) cube |= 1 << k;
        }
        if (!good) continue;
        const bits = EDGE_TABLE[cube];
        if (!bits) continue;
        for (let e = 0; e < 12; e++) {
          if (!(bits & (1 << e))) continue;
          const [i, j] = E[e];
          const qi = o[i], qj = o[j];
          const key = qi < qj ? qi * 3 + (Math.abs(qj - qi) === 1 ? 0 : Math.abs(qj - qi) === nx ? 1 : 2) : qj * 3 + (Math.abs(qj - qi) === 1 ? 0 : Math.abs(qj - qi) === nx ? 1 : 2);
          let v = edgeVert.get(key);
          if (v === undefined) {
            const fi = F[qi], fj = F[qj];
            const t = Math.abs(fi - fj) > 1e-12 ? fi / (fi - fj) : 0.5;
            const ci = C[i], cj = C[j];
            v = P.length / 3;
            for (let k = 0; k < 3; k++) P.push(mn[k] + ([a, b, c][k] + ci[k] + (cj[k] - ci[k]) * t) * h);
            edgeVert.set(key, v);
          }
          vid[e] = v;
        }
        for (let k = cube * 16; TRI_TABLE[k] !== -1; k += 3) {
          const p = vid[TRI_TABLE[k]], q = vid[TRI_TABLE[k + 1]], r = vid[TRI_TABLE[k + 2]];
          if (p !== q && q !== r && p !== r) I.push(p, q, r);
        }
      }
  const out = { pos: Float32Array.from(P), idx: Uint32Array.from(I) };
  // (the tables' winding: turned so the normals point out, where F grows)
  if (signedVolume(out) < 0) for (let t = 0; t < out.idx.length; t += 3) [out.idx[t + 1], out.idx[t + 2]] = [out.idx[t + 2], out.idx[t + 1]];
  return out;
}

function signedVolume({ pos: p, idx: I }) {
  let v = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

/** Connected pieces with fewer than frac of the triangles dropped (specks of noise). */
export function dropSmall(M, frac = 0.02) {
  const nv = M.pos.length / 3, I = M.idx;
  const parent = new Int32Array(nv).map((_, i) => i);
  const find = (x) => {
    while (parent[x] !== x) x = parent[x] = parent[parent[x]];
    return x;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = find(I[t]), b = find(I[t + 1]), c = find(I[t + 2]);
    parent[b] = a;
    parent[find(c)] = a;
  }
  const size = new Map();
  for (let t = 0; t < I.length; t += 3) {
    const r = find(I[t]);
    size.set(r, (size.get(r) ?? 0) + 1);
  }
  const min = (I.length / 3) * frac;
  if ([...size.values()].every((s) => s >= min)) return M;
  const keep = [];
  for (let t = 0; t < I.length; t += 3) if (size.get(find(I[t])) >= min) keep.push(I[t], I[t + 1], I[t + 2]);
  return compact({ pos: M.pos, idx: Uint32Array.from(keep) });
}

function compact(M) {
  const nv = M.pos.length / 3;
  const map = new Int32Array(nv).fill(-1);
  const P = [];
  const I = new Uint32Array(M.idx.length);
  for (let i = 0; i < M.idx.length; i++) {
    const v = M.idx[i];
    if (map[v] < 0) {
      map[v] = P.length / 3;
      P.push(M.pos[v * 3], M.pos[v * 3 + 1], M.pos[v * 3 + 2]);
    }
    I[i] = map[v];
  }
  return { pos: Float32Array.from(P), idx: I };
}

/** Fewer triangles by vertex clustering (a grid; its cells grow until under maxTris): the mean of each cell's vertices. */
export function clusterDecimate(M, maxTris) {
  const { mn, mx } = boundsOf(M.pos);
  const longest = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2], 1e-6);
  let cells = Math.round(Math.sqrt(maxTris / 2) * 1.2);
  for (let tries = 0; tries < 8; tries++) {
    const c = longest / cells;
    const map = new Map();
    const acc = [];
    const nv = M.pos.length / 3;
    const of = new Int32Array(nv);
    for (let v = 0; v < nv; v++) {
      const key = `${Math.floor((M.pos[v * 3] - mn[0]) / c)},${Math.floor((M.pos[v * 3 + 1] - mn[1]) / c)},${Math.floor((M.pos[v * 3 + 2] - mn[2]) / c)}`;
      let a = map.get(key);
      if (a === undefined) map.set(key, (a = acc.length)), acc.push([0, 0, 0, 0]);
      const q = acc[a];
      q[0] += M.pos[v * 3];
      q[1] += M.pos[v * 3 + 1];
      q[2] += M.pos[v * 3 + 2];
      q[3]++;
      of[v] = a;
    }
    const I = [];
    const seen = new Set();
    for (let t = 0; t < M.idx.length; t += 3) {
      const a = of[M.idx[t]], b = of[M.idx[t + 1]], d = of[M.idx[t + 2]];
      if (a === b || b === d || a === d) continue;
      const k = [a, b, d].sort((x, y) => x - y).join(',');
      if (seen.has(k)) continue;
      seen.add(k);
      I.push(a, b, d);
    }
    if (I.length / 3 <= maxTris || tries === 7) {
      const pos = new Float32Array(acc.length * 3);
      acc.forEach((q, j) => {
        for (let k = 0; k < 3; k++) pos[j * 3 + k] = q[k] / q[3];
      });
      return compact({ pos, idx: Uint32Array.from(I) });
    }
    cells = Math.round(cells * 0.8);
  }
  return M;
}

/** A sphere's points (the tests'; a demo): n on a sphere of radius r round c, noise (m) off it. */
export function sphereCloud(n = 20000, r = 1, c = [0, 0, 0], noise = 0, seed = 7) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2;
    const q = Math.sqrt(1 - u * u);
    const rr = r + (rnd() - 0.5) * 2 * noise;
    pos.set([c[0] + rr * q * Math.cos(th), c[1] + rr * u, c[2] + rr * q * Math.sin(th)], i * 3);
    col.set([0.5 + 0.5 * u, 0.4, 0.5 - 0.5 * u], i * 3);
  }
  return { pos, col };
}
