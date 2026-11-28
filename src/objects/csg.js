/**
 * Booleans on meshes (the 📦 Objects module's Shape: add, subtract, intersect another primitive): a
 * BSP tree of each mesh's polygons, clipped against the other's, after Evan Wallace's csg.js (MIT).
 * No library was in the project for it (three-bvh-csg is not in node_modules). The meshes should be
 * closed; each polygon keeps its region (a cut's walls are the cutter's region, its own material) and
 * its colour. The result is welded by position (objects/design.js), ready to sculpt.
 *
 *   booleanMesh(a, b, 'add' | 'subtract' | 'intersect') → a new mesh
 *
 * Its cost grows with the faces of both (a BSP of thousands of polygons): the primitives a cut is made
 * with are made coarser (detail 0.5) by the module.
 */
import { weldMap } from './design.js';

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
    if (!this.plane) return polys.slice();
    let f = [], b = [];
    for (const p of polys) this.plane.split(p, f, b, f, b);
    if (this.front) f = this.front.clipPolygons(f);
    b = this.back ? this.back.clipPolygons(b) : [];
    return f.concat(b);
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

/** A mesh's triangles as polygons (each with its region; its colours, its uv). */
function polygons(m, regOffset = 0) {
  const out = [];
  const P = m.pos, I = m.idx;
  for (let t = 0; t < I.length; t += 3) {
    const v = [0, 1, 2].map((k) => {
      const i = I[t + k];
      return new Vert([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], m.col ? [m.col[i * 3], m.col[i * 3 + 1], m.col[i * 3 + 2]] : null, m.uv ? [m.uv[i * 2], m.uv[i * 2 + 1]] : null);
    });
    const pl = Plane.from(v[0].p, v[1].p, v[2].p);
    if (pl) out.push(new Poly(v, m.reg[t / 3] + regOffset, pl));
  }
  return out;
}

/** Polygons back to a mesh (fans), welded by position. */
function toMesh(polys, regions, withCol, withUv) {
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
    const W = weldMap(P, 1e-6);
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
    return { pos: Float32Array.from(np), idx: Uint32Array.from(I), reg: Uint8Array.from(R), regions, col: null, uv: null, texture: null };
  }
  return { pos: P, idx: Uint32Array.from(idx), reg: Uint8Array.from(reg), regions, col: withCol ? Float32Array.from(col) : null, uv: withUv ? Float32Array.from(uv) : null, texture: null };
}

/**
 * a op b, both closed meshes in one frame: 'add' (a ∪ b), 'subtract' (a − b), 'intersect' (a ∩ b).
 * The regions: a's, then those of b not in a by name (a cut's walls are b's region).
 */
export function booleanMesh(a, b, op = 'subtract') {
  const regions = a.regions.map((r) => ({ ...r }));
  const map = b.regions.map((r) => {
    const k = regions.findIndex((q) => q.name === r.name);
    if (k >= 0) return k;
    regions.push({ ...r });
    return regions.length - 1;
  });
  const pa = polygons(a);
  const pb = polygons({ ...b, reg: Uint8Array.from(b.reg, (r) => map[r] ?? 0) });
  const A = new Node(pa), B = new Node(pb);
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
  // (uv where either has them: an imported model's textures kept through a cut; the cutter's walls at 0, 0)
  return toMesh(A.all(), regions, !!(a.col || b.col), !!(a.uv || b.uv));
}

export const BOOLEAN_OPS = { add: 'Add (join)', subtract: 'Subtract (cut away)', intersect: 'Intersect (keep the overlap)' };
