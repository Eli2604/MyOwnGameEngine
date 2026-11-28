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
 * Imports nothing (the worker loads it without an import map).
 */
/** (design.js weldMap, here so the worker needs nothing else) */
function weldMap(pos, q = 1e-5) {
  const n = pos.length / 3;
  const out = new Int32Array(n);
  const seen = new Map();
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(pos[i * 3] / q)},${Math.round(pos[i * 3 + 1] / q)},${Math.round(pos[i * 3 + 2] / q)}`;
    const j = seen.get(key);
    if (j === undefined) seen.set(key, (out[i] = i));
    else out[i] = j;
  }
  return out;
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
  if (prefilter) {
    const Ba = meshBox(a), Bb = meshBox(b);
    const g = 1e-4 + 1e-3 * Math.max(Ba[3] - Ba[0], Ba[4] - Ba[1], Ba[5] - Ba[2], Bb[3] - Bb[0], Bb[4] - Bb[1], Bb[5] - Bb[2]);
    na = facesNear(a, Bb, g).near;
    nb = facesNear(b2, Ba, g).near;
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
  const R = toMesh(out.concat(A.all()), regions, !!(a.col || b.col), !!(a.uv || b.uv));
  onProgress?.(1, 'done');
  return R;
}

export const BOOLEAN_OPS = { add: 'Add (join)', subtract: 'Subtract (cut away)', intersect: 'Intersect (keep the overlap)' };

/* ---------------- off the main thread ---------------- */
/** The worker (objects/csg.worker.js), where there are workers; off: on this thread. */
export const CSG_WORKER = { on: typeof Worker !== 'undefined', make: () => new Worker(new URL('./csg.worker.js', import.meta.url), { type: 'module' }) };
const plain = (m) => ({ pos: m.pos, idx: m.idx, reg: m.reg, regions: m.regions.map(({ map, ...r }) => r), col: m.col ?? null, uv: m.uv ?? null });
let worker = null, seq = 0;
const jobs = new Map();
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
      if (!worker) {
        worker = CSG_WORKER.make();
        worker.onmessage = (e) => {
          const J = jobs.get(e.data.id);
          if (!J) return;
          if (e.data.progress != null) return J.onProgress?.(e.data.progress, e.data.what);
          jobs.delete(e.data.id);
          if (e.data.error) J.fail(new Error(e.data.error));
          else J.ok(e.data.mesh);
        };
        worker.onerror = (e) => {
          for (const J of jobs.values()) J.fail(new Error(e.message || 'the boolean worker failed'));
          jobs.clear();
          worker?.terminate();
          worker = null;
        };
      }
      const id = ++seq;
      const R = await new Promise((ok, fail) => {
        jobs.set(id, { ok, fail, onProgress });
        worker.postMessage({ id, a: plain(a), b: plain(b), op });
      });
      return back(R);
    } catch (e) {
      if (!/worker/i.test(e.message)) throw e;
    }
  }
  return back(booleanMesh(a, b, op, { onProgress }));
}
