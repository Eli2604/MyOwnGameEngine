import { workers } from '../ui/workers.js';
/**
 * Booleans on meshes (the 📦 Objects module's Shape: add, subtract, intersect another primitive): a
 * BSP tree of each mesh's polygons, clipped against the other's, after Evan Wallace's csg.js (MIT).
 * No library was in the project for it (three-bvh-csg is not in node_modules). The meshes should be
 * closed; each polygon keeps its region (a cut's walls are the cutter's region, its own material) and
 * its colour. The result is welded by position (objects/design.js), ready to sculpt.
 *
 *   booleanMesh(a, b, 'add' | 'subtract' | 'intersect') → a new mesh
 *
 * Its cost grows with the faces in the BSP. Only the faces where the two meet enter it: a face of one
 * wholly outside the other's box (a little grown) is outside the other's solid, so it is kept or
 * dropped by the operation at once (subtract keeps a's and drops b's; add keeps both; intersect drops
 * both); a 100 000-face mesh cut at a corner builds its tree of the few hundred faces there. The
 * module runs it in a worker (booleanAsync: objects/csg.worker.js) with its progress; the primitives a
 * cut is made with are made coarser (detail 0.5).
 *
 * Where one's surface comes nowhere near the other's box (one wholly inside the other, or apart), the
 * BSP of the other's few faces cannot tell inside from out (an empty tree is all outside: a box added
 * inside a sphere kept its walls inside it, PLAN3 FZ): a ray from one of its points, its crossings of
 * the other counted (insideMesh), decides it. The result's seams are closed: the BSP splits a face
 * where the other cut it, not its neighbour along the same edge (a T-junction: an open edge, a crack
 * the sculpt pulls open), so each open edge is split where a vertex lies on it (closeSeams), and the
 * vertices are welded within a tolerance (weldNear), not by rounding: watertight where the inputs were.
 *
 * Imports only ui/workers.js, which imports nothing (the worker loads it without an import map).
 */

/**
 * Vertices within eps of each other as one (a grid of eps cells, the 27 round each looked in; not a
 * rounding, which parts two points either side of a cell's edge): → Int32Array, each its first twin.
 */
// (a cell's key as a number: two cells may share one, the distances tell them apart)
const cellHash = (x, y, z) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) | 0;
export function weldNear(pos, eps = 1e-6) {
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
          if (L) for (const j of L) if ((pos[j * 3] - x) ** 2 + (pos[j * 3 + 1] - y) ** 2 + (pos[j * 3 + 2] - z) ** 2 <= e2) (hit = j);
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

/** Is point p inside the closed mesh m? (a ray from it, a little off every axis, its crossings counted) */
export function insideMesh(m, p) {
  const d = [0.8728, 0.3361, 0.3539]; // (no axis, no diagonal: through no edge of a primitive's grid)
  const P = m.pos, I = m.idx;
  let n = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2];
    const e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2];
    const hx = d[1] * e2z - d[2] * e2y, hy = d[2] * e2x - d[0] * e2z, hz = d[0] * e2y - d[1] * e2x;
    const det = e1x * hx + e1y * hy + e1z * hz;
    if (Math.abs(det) < 1e-14) continue;
    const sx = p[0] - P[a], sy = p[1] - P[a + 1], sz = p[2] - P[a + 2];
    const u = (sx * hx + sy * hy + sz * hz) / det;
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
    if (v < 0 || u + v > 1) continue;
    if ((e2x * qx + e2y * qy + e2z * qz) / det > 0) n++;
  }
  return n % 2 === 1;
}

/**
 * Its open edges closed where a vertex lies on one (the T-junctions a BSP leaves): the face along that
 * edge split there (a fan from its far corner; from its middle when more than one of its edges is
 * split). Vertices within eps are one place (welded meshes reuse them; a mesh with colours or uv gets
 * a vertex of its own, its colour and uv taken along the face's edge). → how many faces were split.
 */
export function closeSeams(m, { eps = 1e-6, snap = eps * 2, passes = 4 } = {}) {
  let total = 0;
  for (let pass = 0; pass < passes; pass++) {
    const W = weldNear(m.pos, eps);
    const I = m.idx, P = m.pos;
    const E = new Map();
    for (let t = 0; t < I.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const a = W[I[t + k]], b = W[I[t + ((k + 1) % 3)]];
        if (a === b) continue;
        const key = a < b ? a * 4294967296 + b : b * 4294967296 + a;
        const r = E.get(key);
        if (r) r.n++;
        else E.set(key, { n: 1, t, k });
      }
    const open = [];
    for (const r of E.values()) if (r.n === 1) open.push(r);
    if (!open.length) break;
    // the vertices on open edges, in a grid of the open edges' mean length
    const V = new Set();
    let L = 0;
    for (const r of open) {
      const a = I[r.t + r.k], b = I[r.t + ((r.k + 1) % 3)];
      V.add(W[a]);
      V.add(W[b]);
      L += Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
    }
    const cell = Math.max(eps * 10, L / open.length);
    const G = new Map();
    const ck = (x, y, z) => `${x},${y},${z}`;
    for (const v of V) {
      const k = ck(Math.floor(P[v * 3] / cell), Math.floor(P[v * 3 + 1] / cell), Math.floor(P[v * 3 + 2] / cell));
      const q = G.get(k);
      q ? q.push(v) : G.set(k, [v]);
    }
    // each open edge's vertices on it, by triangle and edge
    const splits = new Map(); // t -> [[], [], []] (each edge's points: { v, s })
    for (const r of open) {
      const ia = I[r.t + r.k], ib = I[r.t + ((r.k + 1) % 3)];
      const a = W[ia], b = W[ib], c3 = W[I[r.t + ((r.k + 2) % 3)]];
      const ax = P[ia * 3], ay = P[ia * 3 + 1], az = P[ia * 3 + 2];
      const dx = P[ib * 3] - ax, dy = P[ib * 3 + 1] - ay, dz = P[ib * 3 + 2] - az;
      const l2 = dx * dx + dy * dy + dz * dz;
      if (l2 < eps * eps) continue;
      const lo = [Math.min(ax, ax + dx), Math.min(ay, ay + dy), Math.min(az, az + dz)].map((v) => Math.floor((v - eps) / cell));
      const hi = [Math.max(ax, ax + dx), Math.max(ay, ay + dy), Math.max(az, az + dz)].map((v) => Math.floor((v + eps) / cell));
      if ((hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) * (hi[2] - lo[2] + 1) > 4096) continue;
      const on = [];
      for (let x = lo[0]; x <= hi[0]; x++)
        for (let y = lo[1]; y <= hi[1]; y++)
          for (let z = lo[2]; z <= hi[2]; z++)
            for (const v of G.get(ck(x, y, z)) ?? []) {
              if (v === a || v === b || v === c3) continue;
              const px = P[v * 3] - ax, py = P[v * 3 + 1] - ay, pz = P[v * 3 + 2] - az;
              const s = (px * dx + py * dy + pz * dz) / l2;
              if (s <= 1e-9 || s >= 1 - 1e-9) continue;
              const ex = px - s * dx, ey = py - s * dy, ez = pz - s * dz;
              if (ex * ex + ey * ey + ez * ez <= snap * snap) on.push({ v, s });
            }
      if (!on.length) continue;
      on.sort((p, q) => p.s - q.s);
      if (!splits.has(r.t)) splits.set(r.t, [[], [], []]);
      splits.get(r.t)[r.k] = on;
    }
    if (!splits.size) {
      // nothing lies on them: the open edges' own ends within snap of each other made one (a rim cut from
      // either side, its points a hair apart), else it is as closed as it gets
      if (!snapOpen(m, W, V, snap)) break;
      continue;
    }
    total += splits.size;
    rebuildSplit(m, splits);
  }
  return total;
}
/** (closeSeams) The vertices of open edges (V, welded ids by W) within snap made one; → how many moved. */
function snapOpen(m, W, V, snap) {
  const ids = [...V];
  const sub = new Float32Array(ids.length * 3);
  ids.forEach((v, k) => sub.set(m.pos.subarray(v * 3, v * 3 + 3), k * 3));
  const S = weldNear(sub, snap);
  const to = new Map();
  ids.forEach((v, k) => S[k] !== k && to.set(v, ids[S[k]]));
  if (!to.size) return 0;
  const idx = [], reg = [];
  const I = m.idx;
  for (let t = 0; t < I.length; t += 3) {
    const q = [0, 1, 2].map((k) => {
      const w = W[I[t + k]];
      return to.has(w) ? to.get(w) : I[t + k];
    });
    if (W[q[0]] === W[q[1]] || W[q[1]] === W[q[2]] || W[q[0]] === W[q[2]]) continue;
    idx.push(q[0], q[1], q[2]);
    reg.push(m.reg[t / 3]);
  }
  m.idx = Uint32Array.from(idx);
  m.reg = Uint8Array.from(reg);
  return to.size;
}
/** (closeSeams) The triangles split at their edges' points. */
function rebuildSplit(m, splits) {
  const welded = !m.col && !m.uv;
  const pos = Array.from(m.pos), col = m.col ? Array.from(m.col) : null, uv = m.uv ? Array.from(m.uv) : null;
  const idx = [], reg = [];
  const I = m.idx;
  // a vertex at point v along a face's edge from i to j (at s): v itself where the mesh is welded
  const along = (i, j, v, s) => {
    if (welded) return v;
    const n = pos.length / 3;
    pos.push(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]);
    if (col) for (let k = 0; k < 3; k++) col.push(m.col[i * 3 + k] + (m.col[j * 3 + k] - m.col[i * 3 + k]) * s);
    if (uv) for (let k = 0; k < 2; k++) uv.push(m.uv[i * 2 + k] + (m.uv[j * 2 + k] - m.uv[i * 2 + k]) * s);
    return n;
  };
  for (let t = 0; t < I.length; t += 3) {
    const S = splits.get(t);
    const r = m.reg[t / 3];
    if (!S) {
      idx.push(I[t], I[t + 1], I[t + 2]);
      reg.push(r);
      continue;
    }
    const c = [I[t], I[t + 1], I[t + 2]];
    // the outline: each corner, then the points on the edge after it
    const ring = [];
    const cornerAt = [];
    for (let k = 0; k < 3; k++) {
      cornerAt.push(ring.length);
      ring.push(c[k]);
      for (const { v, s } of S[k]) ring.push(along(c[k], c[(k + 1) % 3], v, s));
    }
    const nSplit = S.filter((q) => q.length).length;
    const tri = (p, q, s) => p !== q && q !== s && p !== s && (idx.push(p, q, s), reg.push(r));
    if (nSplit === 1) {
      // a fan from the corner across from the split edge
      const k = S.findIndex((q) => q.length);
      const far = cornerAt[(k + 2) % 3];
      const n = ring.length;
      for (let j = 1; j < n - 1; j++) tri(ring[far], ring[(far + j) % n], ring[(far + j + 1) % n]);
    } else {
      // a fan from its middle (a new vertex there)
      const mid = pos.length / 3;
      for (let k = 0; k < 3; k++) pos.push((m.pos[c[0] * 3 + k] + m.pos[c[1] * 3 + k] + m.pos[c[2] * 3 + k]) / 3);
      if (col) for (let k = 0; k < 3; k++) col.push((m.col[c[0] * 3 + k] + m.col[c[1] * 3 + k] + m.col[c[2] * 3 + k]) / 3);
      if (uv) for (let k = 0; k < 2; k++) uv.push((m.uv[c[0] * 2 + k] + m.uv[c[1] * 2 + k] + m.uv[c[2] * 2 + k]) / 3);
      for (let j = 0; j < ring.length; j++) tri(mid, ring[j], ring[(j + 1) % ring.length]);
    }
  }
  m.pos = Float32Array.from(pos);
  if (col) m.col = Float32Array.from(col);
  if (uv) m.uv = Float32Array.from(uv);
  m.idx = Uint32Array.from(idx);
  m.reg = Uint8Array.from(reg);
}

const EPS = 1e-5;
const COPLANAR = 0, FRONT = 1, BACK = 2, SPANNING = 3;

class Plane {
  constructor(n, w) {
    this.n = n;
    this.w = w;
  }
  static from(a, b, c) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-14) return null;
    n[0] /= l;
    n[1] /= l;
    n[2] /= l;
    return new Plane(n, n[0] * a[0] + n[1] * a[1] + n[2] * a[2]);
  }
  flip() {
    this.n = [-this.n[0], -this.n[1], -this.n[2]];
    this.w = -this.w;
  }
  clone() {
    return new Plane(this.n.slice(), this.w);
  }
  dist(p) {
    return this.n[0] * p[0] + this.n[1] * p[1] + this.n[2] * p[2] - this.w;
  }
  /** A polygon into the lists by which side of this plane it is on (split if across). */
  split(poly, cf, cb, front, back) {
    let type = 0;
    const types = [];
    for (const v of poly.v) {
      const t = this.dist(v.p);
      const ty = t < -EPS ? BACK : t > EPS ? FRONT : COPLANAR;
      type |= ty;
      types.push(ty);
    }
    if (type === COPLANAR) (this.n[0] * poly.plane.n[0] + this.n[1] * poly.plane.n[1] + this.n[2] * poly.plane.n[2] > 0 ? cf : cb).push(poly);
    else if (type === FRONT) front.push(poly);
    else if (type === BACK) back.push(poly);
    else {
      const f = [], b = [];
      const n = poly.v.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ti = types[i], tj = types[j], vi = poly.v[i], vj = poly.v[j];
        if (ti !== BACK) f.push(vi);
        if (ti !== FRONT) b.push(ti !== BACK ? vi.clone() : vi);
        if ((ti | tj) === SPANNING) {
          const t = (this.w - (this.n[0] * vi.p[0] + this.n[1] * vi.p[1] + this.n[2] * vi.p[2])) / (this.n[0] * (vj.p[0] - vi.p[0]) + this.n[1] * (vj.p[1] - vi.p[1]) + this.n[2] * (vj.p[2] - vi.p[2]));
          const v = vi.lerp(vj, t);
          f.push(v);
          b.push(v.clone());
        }
      }
      if (f.length >= 3) front.push(new Poly(f, poly.reg, poly.plane));
      if (b.length >= 3) back.push(new Poly(b, poly.reg, poly.plane));
    }
  }
}

class Vert {
  constructor(p, c = null, uv = null) {
    this.p = p;
    this.c = c;
    this.uv = uv;
  }
  clone() {
    return new Vert(this.p.slice(), this.c?.slice() ?? null, this.uv?.slice() ?? null);
  }
  lerp(o, t) {
    const L = (a, b) => a.map((x, k) => x + (b[k] - x) * t);
    return new Vert(L(this.p, o.p), this.c && o.c ? L(this.c, o.c) : this.c, this.uv && o.uv ? L(this.uv, o.uv) : this.uv);
  }
}

class Poly {
  constructor(v, reg, plane = null) {
    this.v = v;
    this.reg = reg;
    this.plane = plane ?? Plane.from(v[0].p, v[1].p, v[2].p);
  }
  clone() {
    return new Poly(this.v.map((q) => q.clone()), this.reg, this.plane.clone());
  }
  flip() {
    this.v.reverse();
    this.plane.flip();
  }
}

class Node {
  constructor(polys = null) {
    this.plane = null;
    this.front = null;
    this.back = null;
    this.polys = [];
    if (polys) this.build(polys);
  }
  invert() {
    // (iteratively: deep trees)
    const st = [this];
    while (st.length) {
      const n = st.pop();
      for (const p of n.polys) p.flip();
      n.plane?.flip();
      [n.front, n.back] = [n.back, n.front];
      if (n.front) st.push(n.front);
      if (n.back) st.push(n.back);
    }
  }
  clipPolygons(polys) {
    // (iteratively: a convex mesh's tree is a chain as deep as its faces)
    const out = [];
    const st = [[this, polys]];
    while (st.length) {
      const [n, list] = st.pop();
      if (!n.plane) {
        for (const p of list) out.push(p);
        continue;
      }
      const f = [], b = [];
      for (const p of list) n.plane.split(p, f, b, f, b);
      if (n.front) f.length && st.push([n.front, f]);
      else for (const p of f) out.push(p);
      if (n.back && b.length) st.push([n.back, b]);
    }
    return out;
  }
  clipTo(bsp) {
    const st = [this];
    while (st.length) {
      const n = st.pop();
      n.polys = bsp.clipPolygons(n.polys);
      if (n.front) st.push(n.front);
      if (n.back) st.push(n.back);
    }
  }
  all() {
    const out = [];
    const st = [this];
    while (st.length) {
      const n = st.pop();
      for (const p of n.polys) out.push(p);
      if (n.front) st.push(n.front);
      if (n.back) st.push(n.back);
    }
    return out;
  }
  build(polys) {
    const st = [[this, polys]];
    while (st.length) {
      const [n, list] = st.pop();
      if (!list.length) continue;
      if (!n.plane) n.plane = list[0].plane.clone();
      const f = [], b = [];
      for (const p of list) n.plane.split(p, n.polys, n.polys, f, b);
      if (f.length) st.push([(n.front ??= new Node()), f]);
      if (b.length) st.push([(n.back ??= new Node()), b]);
    }
  }
}

/** A mesh's box: [min x, y, z, max x, y, z]. */
export function meshBox(m) {
  const B = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  const P = m.pos;
  for (let i = 0; i < P.length; i += 3)
    for (let k = 0; k < 3; k++) {
      if (P[i + k] < B[k]) B[k] = P[i + k];
      if (P[i + k] > B[k + 3]) B[k + 3] = P[i + k];
    }
  return B;
}
/** Does triangle t of m touch the box B (grown by g)? */
function triTouches(m, t, B, g) {
  const P = m.pos, I = m.idx;
  for (let k = 0; k < 3; k++) {
    const a = P[I[t] * 3 + k], b = P[I[t + 1] * 3 + k], c = P[I[t + 2] * 3 + k];
    if (Math.max(a, b, c) < B[k] - g || Math.min(a, b, c) > B[k + 3] + g) return false;
  }
  return true;
}
/**
 * The faces of m that touch box B (grown by g): { near (a mask a face), count }. The rest are wholly
 * outside the solid in that box.
 */
export function facesNear(m, B, g) {
  const nt = m.idx.length / 3;
  const near = new Uint8Array(nt);
  let count = 0;
  for (let t = 0; t < nt; t++) if (triTouches(m, t * 3, B, g)) (near[t] = 1), count++;
  return { near, count };
}

/** A mesh's triangles as polygons (each with its region; its colours, its uv); only those `keep` says (a mask), or all. */
function polygons(m, regOffset = 0, keep = null) {
  const out = [];
  const P = m.pos, I = m.idx;
  for (let t = 0; t < I.length; t += 3) {
    if (keep && !keep[t / 3]) continue;
    const v = [0, 1, 2].map((k) => {
      const i = I[t + k];
      return new Vert([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], m.col ? [m.col[i * 3], m.col[i * 3 + 1], m.col[i * 3 + 2]] : null, m.uv ? [m.uv[i * 2], m.uv[i * 2 + 1]] : null);
    });
    const pl = Plane.from(v[0].p, v[1].p, v[2].p);
    if (pl) out.push(new Poly(v, m.reg[t / 3] + regOffset, pl));
  }
  return out;
}

/** Polygons back to a mesh (fans), welded by position (within eps), its seams closed. */
function toMesh(polys, regions, withCol, withUv, eps = 1e-6, snap = eps * 2) {
  const pos = [], col = [], uv = [], idx = [], reg = [];
  for (const p of polys) {
    const base = pos.length / 3;
    for (const v of p.v) {
      pos.push(v.p[0], v.p[1], v.p[2]);
      if (withCol) col.push(...(v.c ?? [1, 1, 1]));
      if (withUv) uv.push(...(v.uv ?? [0, 0]));
    }
    for (let k = 2; k < p.v.length; k++) idx.push(base, base + k - 1, base + k), reg.push(Math.min(255, p.reg));
  }
  const P = Float32Array.from(pos);
  // (welded: one vertex a place, unless colours or uv differ there; then twins the sculpt moves as one)
  let map;
  if (!withCol && !withUv) {
    const W = weldNear(P, eps);
    const keep = new Int32Array(W.length).fill(-1);
    const np = [];
    map = new Int32Array(W.length);
    for (let i = 0; i < W.length; i++) {
      const r = W[i];
      if (keep[r] < 0) {
        keep[r] = np.length / 3;
        np.push(P[r * 3], P[r * 3 + 1], P[r * 3 + 2]);
      }
      map[i] = keep[r];
    }
    const I = [];
    const R = [];
    for (let t = 0; t < idx.length; t += 3) {
      const a = map[idx[t]], b = map[idx[t + 1]], c = map[idx[t + 2]];
      if (a === b || b === c || a === c) continue;
      I.push(a, b, c);
      R.push(reg[t / 3]);
    }
    const M = { pos: Float32Array.from(np), idx: Uint32Array.from(I), reg: Uint8Array.from(R), regions, col: null, uv: null, texture: null };
    closeSeams(M, { eps, snap });
    return M;
  }
  const M = { pos: P, idx: Uint32Array.from(idx), reg: Uint8Array.from(reg), regions, col: withCol ? Float32Array.from(col) : null, uv: withUv ? Float32Array.from(uv) : null, texture: null };
  closeSeams(M, { eps, snap });
  return M;
}

/**
 * a op b, both closed meshes in one frame: 'add' (a ∪ b), 'subtract' (a − b), 'intersect' (a ∩ b).
 * The regions: a's, then those of b not in a by name (a cut's walls are b's region).
 */
export function booleanMesh(a, b, op = 'subtract', { onProgress = null, prefilter = true } = {}) {
  const regions = a.regions.map((r) => ({ ...r }));
  const map = b.regions.map((r) => {
    const k = regions.findIndex((q) => q.name === r.name);
    if (k >= 0) return k;
    regions.push({ ...r });
    return regions.length - 1;
  });
  const b2 = { ...b, reg: Uint8Array.from(b.reg, (r) => map[r] ?? 0) };
  onProgress?.(0.05, 'the faces where they meet');
  // (only the faces near the other's box into the BSP; the others kept or dropped by the operation)
  let na = null, nb = null;
  const out = [];
  const Ba = meshBox(a), Bb = meshBox(b);
  const ext = Math.max(Ba[3] - Ba[0], Ba[4] - Ba[1], Ba[5] - Ba[2], Bb[3] - Bb[0], Bb[4] - Bb[1], Bb[5] - Bb[2], 1e-3);
  // (vertices this near are one: the BSP takes a point within EPS of a plane as on it, so a cut's rim made
  // from either side can differ by that much)
  const eps = 1e-7 + ext * 1e-6;
  const snap = 2 * EPS + ext * 2e-6;
  const withCol = !!(a.col || b.col), withUv = !!(a.uv || b.uv);
  if (prefilter) {
    const g = 1e-4 + 1e-3 * ext;
    const A0 = facesNear(a, Bb, g), B0 = facesNear(b2, Ba, g);
    na = A0.near;
    nb = B0.near;
    // one's surface nowhere near the other's box: wholly inside the other or wholly outside it (a ray says)
    if (!A0.count || !B0.count) {
      const all = (m, flip = false) => {
        const P = polygons(m);
        if (flip) for (const p of P) p.flip();
        return P;
      };
      const bInA = !A0.count && b.pos.length > 0 && insideMesh(a, [b.pos[0], b.pos[1], b.pos[2]]);
      const aInB = !B0.count && a.pos.length > 0 && insideMesh(b, [a.pos[0], a.pos[1], a.pos[2]]);
      let polys;
      if (op === 'add') polys = bInA ? all(a) : aInB ? all(b2) : all(a).concat(all(b2));
      else if (op === 'subtract') polys = bInA ? all(a).concat(all(b2, true)) : aInB ? [] : all(a);
      else polys = bInA ? all(b2) : aInB ? all(a) : [];
      onProgress?.(1, 'done');
      return toMesh(polys, regions, withCol, withUv, eps, snap);
    }
    const keepA = op !== 'intersect', keepB = op === 'add';
    if (keepA) out.push(...polygons(a, 0, na.map((v) => 1 - v)));
    if (keepB) out.push(...polygons(b2, 0, nb.map((v) => 1 - v)));
  }
  const pa = polygons(a, 0, na);
  const pb = polygons(b2, 0, nb);
  onProgress?.(0.15, `trees of ${pa.length.toLocaleString()} and ${pb.length.toLocaleString()} faces`);
  const A = new Node(pa), B = new Node(pb);
  onProgress?.(0.45, 'clipping');
  if (op === 'add') {
    A.clipTo(B);
    B.clipTo(A);
    B.invert();
    B.clipTo(A);
    B.invert();
    A.build(B.all());
  } else if (op === 'subtract') {
    A.invert();
    A.clipTo(B);
    B.clipTo(A);
    B.invert();
    B.clipTo(A);
    B.invert();
    A.build(B.all());
    A.invert();
  } else {
    A.invert();
    B.clipTo(A);
    B.invert();
    A.clipTo(B);
    B.clipTo(A);
    A.build(B.all());
    A.invert();
  }
  onProgress?.(0.85, 'welding');
  // (uv where either has them: an imported model's textures kept through a cut; the cutter's walls at 0, 0)
  const R = toMesh(out.concat(A.all()), regions, withCol, withUv, eps, snap);
  onProgress?.(1, 'done');
  return R;
}

export const BOOLEAN_OPS = { add: 'Add (join)', subtract: 'Subtract (cut away)', intersect: 'Intersect (keep the overlap)' };

/* ---------------- off the main thread ---------------- */
/** The worker (objects/csg.worker.js), where there are workers; off: on this thread. */
export const CSG_WORKER = { on: typeof Worker !== 'undefined', make: () => new Worker(new URL('./csg.worker.js', import.meta.url), { type: 'module' }) };
const plain = (m) => ({ pos: m.pos, idx: m.idx, reg: m.reg, regions: m.regions.map(({ map, ...r }) => r), col: m.col ?? null, uv: m.uv ?? null });
// (one of the page's workers, ui/workers.js; the editor's, not the scene's: not cancelled when it changes)
workers.kind('csg', { make: () => CSG_WORKER.make(), on: () => CSG_WORKER.on, max: 1, perWorker: Infinity, scene: false });
/**
 * booleanMesh in the worker, its progress by onProgress(fraction, what); on this thread where there
 * are no workers (or it fails to start). The regions' maps (an imported model's textures) are put
 * back on the result. → a promise of the new mesh.
 */
export async function booleanAsync(a, b, op = 'subtract', { onProgress = null } = {}) {
  const back = (R) => {
    // (the textures kept by region name: not sent to the worker)
    const maps = new Map([...a.regions, ...b.regions].filter((r) => r.map).map((r) => [r.name, r.map]));
    R.regions = R.regions.map((r) => (maps.has(r.name) ? { ...r, map: maps.get(r.name) } : r));
    return R;
  };
  if (CSG_WORKER.on) {
    try {
      const { mesh: R } = await workers.run('csg', { a: plain(a), b: plain(b), op }, [], { onProgress });
      return back(R);
    } catch (e) {
      if (!/worker/i.test(e.message)) throw e;
    }
  }
  return back(booleanMesh(a, b, op, { onProgress }));
}
