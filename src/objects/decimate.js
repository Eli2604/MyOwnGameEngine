/**
 * Decimation to a target (FEAT-144, PLAN3 GQ): edge collapses by quadric error (Garland and Heckbert 1997), the
 * mesh's uv, colours, regions and open rims kept. Plain JS, nothing imported bare (the remesh worker loads it);
 * objects/lod.js makes its levels with it.
 *
 *   decimate(mesh, { faces, ratio, onProgress }) → a new mesh (its other fields kept) with about `faces` triangles
 *
 * How: the vertices are welded by position (a uv seam's twins are one place, each twin a "wedge" of it). Each place
 * gathers the planes of its faces (their quadrics, area-weighted), and planes standing on its constrained edges
 * (an open rim, a region's border, a uv seam: weighted heavily, so they keep their line). A half-edge collapse u → v
 * (u's faces taken over by v where v is; no new positions, so the wedges' uv and colours stay as they were) costs
 * the summed quadric at v; the cheapest first (a heap, stale entries skipped by a version a place). A collapse is
 * refused where it would fold a face over (its normal turned more than ~80°), pinch the surface (u and v share
 * neighbours other than the faces' third corners), move a rim or a border off its line (u on one: the edge must run
 * along it), or tear the uv (each of u's wedges needs a face on the edge with it, whose v-corner it then takes).
 */
import { weldNearby, boundsOf } from './meshQuery.js';

class Heap {
  constructor() {
    this.c = [];
    this.u = [];
    this.v = [];
    this.s = [];
  }
  get size() {
    return this.c.length;
  }
  push(cost, u, v, stamp) {
    const { c, u: U, v: V, s } = this;
    let i = c.length;
    c.push(cost);
    U.push(u);
    V.push(v);
    s.push(stamp);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (c[p] <= cost) break;
      c[i] = c[p];
      U[i] = U[p];
      V[i] = V[p];
      s[i] = s[p];
      i = p;
    }
    c[i] = cost;
    U[i] = u;
    V[i] = v;
    s[i] = stamp;
  }
  pop(out) {
    const { c, u: U, v: V, s } = this;
    out[0] = c[0];
    out[1] = U[0];
    out[2] = V[0];
    out[3] = s[0];
    const lc = c.pop(), lu = U.pop(), lv = V.pop(), ls = s.pop();
    const n = c.length;
    if (!n) return out;
    let i = 0;
    for (;;) {
      let k = 2 * i + 1;
      if (k >= n) break;
      if (k + 1 < n && c[k + 1] < c[k]) k++;
      if (c[k] >= lc) break;
      c[i] = c[k];
      U[i] = U[k];
      V[i] = V[k];
      s[i] = s[k];
      i = k;
    }
    c[i] = lc;
    U[i] = lu;
    V[i] = lv;
    s[i] = ls;
    return out;
  }
}

/** A plane's quadric (a, b, c, d: a x + b y + c z + d = 0), weighted, added into Q at o (10 numbers). */
function addPlane(Q, o, a, b, c, d, w) {
  Q[o] += w * a * a;
  Q[o + 1] += w * a * b;
  Q[o + 2] += w * a * c;
  Q[o + 3] += w * a * d;
  Q[o + 4] += w * b * b;
  Q[o + 5] += w * b * c;
  Q[o + 6] += w * b * d;
  Q[o + 7] += w * c * c;
  Q[o + 8] += w * c * d;
  Q[o + 9] += w * d * d;
}
/** (Qu + Qv) at point p. */
function qerr(Q, u, v, x, y, z) {
  const a = u * 10, b = v * 10;
  const q = (k) => Q[a + k] + Q[b + k];
  return q(0) * x * x + 2 * q(1) * x * y + 2 * q(2) * x * z + 2 * q(3) * x + q(4) * y * y + 2 * q(5) * y * z + 2 * q(6) * y + q(7) * z * z + 2 * q(8) * z + q(9);
}

export function decimate(mesh, { faces = null, ratio = 0.5, onProgress = () => {} } = {}) {
  const nt0 = mesh.idx.length / 3;
  const target = Math.max(4, Math.round(faces ?? nt0 * ratio));
  if (nt0 <= target) return { ...mesh, pos: mesh.pos.slice(), idx: mesh.idx.slice(), reg: mesh.reg.slice() };
  const nw = mesh.pos.length / 3;
  const { mn, mx } = boundsOf(mesh.pos);
  const diag = Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1;
  const W = weldNearby(mesh.pos, diag * 1e-6);
  // places: first twins renumbered
  const placeOf = new Int32Array(nw);
  let np = 0;
  const firstOf = [];
  for (let i = 0; i < nw; i++) {
    if (W[i] === i) (placeOf[i] = np++), firstOf.push(i);
    else placeOf[i] = placeOf[W[i]];
  }
  const P = new Float64Array(np * 3);
  for (let p = 0; p < np; p++) for (let k = 0; k < 3; k++) P[p * 3 + k] = mesh.pos[firstOf[p] * 3 + k];
  // faces: their places (T) and wedges (Wd), alive
  const T = new Int32Array(nt0 * 3), Wd = new Int32Array(nt0 * 3);
  const alive = new Uint8Array(nt0);
  const reg = mesh.reg;
  let live = 0;
  for (let t = 0; t < nt0; t++) {
    for (let k = 0; k < 3; k++) (Wd[t * 3 + k] = mesh.idx[t * 3 + k]), (T[t * 3 + k] = placeOf[mesh.idx[t * 3 + k]]);
    if (T[t * 3] !== T[t * 3 + 1] && T[t * 3 + 1] !== T[t * 3 + 2] && T[t * 3] !== T[t * 3 + 2]) (alive[t] = 1), live++;
  }
  // faces round each place (arrays, grown and shrunk)
  const ring = Array.from({ length: np }, () => []);
  for (let t = 0; t < nt0; t++) if (alive[t]) for (let k = 0; k < 3; k++) ring[T[t * 3 + k]].push(t);
  // the quadrics
  const Q = new Float64Array(np * 10);
  const fn = (t, o) => {
    const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    o[0] = uy * vz - uz * vy;
    o[1] = uz * vx - ux * vz;
    o[2] = ux * vy - uy * vx;
    return o;
  };
  const n3 = [0, 0, 0];
  for (let t = 0; t < nt0; t++) {
    if (!alive[t]) continue;
    fn(t, n3);
    const l = Math.hypot(n3[0], n3[1], n3[2]);
    if (l < 1e-20) continue;
    const a = n3[0] / l, b = n3[1] / l, c = n3[2] / l;
    const d = -(a * P[T[t * 3] * 3] + b * P[T[t * 3] * 3 + 1] + c * P[T[t * 3] * 3 + 2]);
    for (let k = 0; k < 3; k++) addPlane(Q, T[t * 3 + k] * 10, a, b, c, d, l / 2);
  }
  // constrained edges: open (one face), a region's border, a uv seam (the two faces' wedges differ at an end)
  const ekey = (a, b) => (a < b ? a * np + b : b * np + a);
  const edgeFaces = new Map();
  for (let t = 0; t < nt0; t++) {
    if (!alive[t]) continue;
    for (let k = 0; k < 3; k++) {
      const key = ekey(T[t * 3 + k], T[t * 3 + ((k + 1) % 3)]);
      const L = edgeFaces.get(key);
      L ? L.push(t) : edgeFaces.set(key, [t]);
    }
  }
  // (kinds: 1 an open rim, 2 a region's border, 3 a uv seam; a place's own: the strongest on it)
  const kindOf = new Uint8Array(np);
  const wedgeAt = (t, p) => (T[t * 3] === p ? Wd[t * 3] : T[t * 3 + 1] === p ? Wd[t * 3 + 1] : Wd[t * 3 + 2]);
  const hard = new Map();
  const cut = (key) => {
    const a = Math.floor(key / np), b = key - a * np;
    return [a, b];
  };
  for (const [key, L] of edgeFaces) {
    const [a, b] = cut(key);
    let kind = 0;
    if (L.length !== 2) kind = 1;
    else if (reg[L[0]] !== reg[L[1]]) kind = 2;
    else if (wedgeAt(L[0], a) !== wedgeAt(L[1], a) || wedgeAt(L[0], b) !== wedgeAt(L[1], b)) kind = 3;
    if (!kind) continue;
    hard.set(key, kind);
    for (const p of [a, b]) if (!kindOf[p] || kind < kindOf[p]) kindOf[p] = kind;
    // a plane through the edge, upright to its face, weighted as the faces are (by the edge's length squared)
    fn(L[0], n3);
    const ex = P[b * 3] - P[a * 3], ey = P[b * 3 + 1] - P[a * 3 + 1], ez = P[b * 3 + 2] - P[a * 3 + 2];
    let px = ey * n3[2] - ez * n3[1], py = ez * n3[0] - ex * n3[2], pz = ex * n3[1] - ey * n3[0];
    const l = Math.hypot(px, py, pz);
    if (l < 1e-20) continue;
    (px /= l), (py /= l), (pz /= l);
    const d = -(px * P[a * 3] + py * P[a * 3 + 1] + pz * P[a * 3 + 2]);
    const w = (kind === 3 ? 10 : 100) * (ex * ex + ey * ey + ez * ez);
    addPlane(Q, a * 10, px, py, pz, d, w);
    addPlane(Q, b * 10, px, py, pz, d, w);
  }
  const ver = new Int32Array(np);
  const heap = new Heap();
  const cost = (u, v) => qerr(Q, u, v, P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
  const neighbours = (p, out) => {
    out.clear();
    for (const t of ring[p]) for (let k = 0; k < 3; k++) if (T[t * 3 + k] !== p) out.add(T[t * 3 + k]);
    return out;
  };
  const stampOf = (u, v) => ver[u] * 0x100000 + (ver[v] & 0xfffff);
  const NB = new Set();
  const pushAround = (p) => {
    neighbours(p, NB);
    for (const q of NB) {
      heap.push(cost(p, q), p, q, stampOf(p, q));
      heap.push(cost(q, p), q, p, stampOf(q, p));
    }
  };
  const NU = new Set(), NV = new Set();
  const top = [0, 0, 0, 0];
  const before = [0, 0, 0], after = [0, 0, 0];
  const wedgeMap = new Map();
  let done = 0;
  const total = live - target;
  // pass 0: the uv kept whole; pass 1 (the target not reached: a uv cut in charts stops it): its seams let go,
  // a corner of u's off the edge keeps its own uv where it moves to v (a little stretched there)
  for (let pass = 0; pass < (mesh.uv ? 2 : 1) && live > target; pass++) {
    const strong = (k) => k && (pass === 0 || k < 3);
    for (let p = 0; p < np; p++) ver[p]++;
    for (const key of edgeFaces.keys()) {
      const [a, b] = cut(key);
      if (!ring[a].length || !ring[b].length) continue;
      heap.push(cost(a, b), a, b, stampOf(a, b));
      heap.push(cost(b, a), b, a, stampOf(b, a));
    }
    while (live > target && heap.size) {
      heap.pop(top);
      const u = top[1], v = top[2];
      if (top[3] !== stampOf(u, v)) continue;
      if (!ring[u].length || !ring[v].length) continue;
      const shared = ring[u].filter((t) => T[t * 3] === v || T[t * 3 + 1] === v || T[t * 3 + 2] === v);
      if (!shared.length) continue;
      const key = ekey(u, v);
      const ek = hard.get(key) ?? 0;
      // u on a rim, a border (or a seam, pass 0): only along it, and not at a corner of them
      if (strong(kindOf[u])) {
        if (!strong(ek)) continue;
        neighbours(u, NU);
        let n = 0;
        for (const q of NU) if (strong(hard.get(ekey(u, q)) ?? 0)) n++;
        if (n !== 2) continue;
      }
      // the link: their common neighbours only the third corners of the shared faces
      neighbours(u, NU);
      neighbours(v, NV);
      let common = 0;
      for (const q of NU) if (NV.has(q)) common++;
      if (common !== shared.length) continue;
      if (shared.length !== 2 && ek !== 1) continue;
      // uv: each of u's wedges finds a face on the edge with it (its v-corner's wedge taken)
      wedgeMap.clear();
      for (const t of shared) wedgeMap.set(wedgeAt(t, u), wedgeAt(t, v));
      let ok = true;
      if (pass === 0) for (const t of ring[u]) if (!wedgeMap.has(wedgeAt(t, u))) ok = false;
      if (!ok) continue;
      // no face folded over or made a sliver
      for (const t of ring[u]) {
        if (shared.includes(t)) continue;
        fn(t, before);
        const k = T[t * 3] === u ? 0 : T[t * 3 + 1] === u ? 1 : 2;
        T[t * 3 + k] = v;
        fn(t, after);
        T[t * 3 + k] = u;
        const lb = Math.hypot(before[0], before[1], before[2]), la = Math.hypot(after[0], after[1], after[2]);
        if (la < lb * 1e-3 || before[0] * after[0] + before[1] * after[1] + before[2] * after[2] < 0.2 * lb * la) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      // done: the shared faces gone, u's others taken over by v
      for (const t of shared) {
        alive[t] = 0;
        live--;
        for (let k = 0; k < 3; k++) {
          const q = T[t * 3 + k];
          if (q !== u) {
            const R = ring[q];
            const i = R.indexOf(t);
            if (i >= 0) (R[i] = R[R.length - 1]), R.pop();
          }
        }
      }
      for (const t of ring[u]) {
        if (!alive[t]) continue;
        const k = T[t * 3] === u ? 0 : T[t * 3 + 1] === u ? 1 : 2;
        const w = wedgeMap.get(Wd[t * 3 + k]);
        if (w !== undefined) Wd[t * 3 + k] = w;
        T[t * 3 + k] = v;
        ring[v].push(t);
      }
      ring[u] = [];
      for (let k = 0; k < 10; k++) Q[v * 10 + k] += Q[u * 10 + k];
      if (kindOf[u] && (!kindOf[v] || kindOf[u] < kindOf[v])) kindOf[v] = kindOf[u];
      // u's hard edges now v's
      for (const q of NU) {
        const k0 = ekey(u, q);
        const kk = hard.get(k0);
        if (kk) {
          hard.delete(k0);
          if (q !== v) {
            const k1 = ekey(v, q);
            const was = hard.get(k1);
            hard.set(k1, was ? Math.min(was, kk) : kk);
          }
        }
      }
      ver[u]++;
      ver[v]++;
      pushAround(v);
      if (++done % 5000 === 0) onProgress(Math.min(0.99, done / Math.max(1, total)), 'decimating');
    }
  }
  // the result: a vertex a (wedge, place) its faces use: the place's position, the wedge's uv and colour
  const used = new Map();
  const idx = [];
  const outReg = [];
  const pairs = [];
  for (let t = 0; t < nt0; t++) {
    if (!alive[t]) continue;
    for (let c = 0; c < 3; c++) {
      const w = Wd[t * 3 + c], p = T[t * 3 + c];
      const key = w * np + p;
      let j = used.get(key);
      if (j === undefined) used.set(key, (j = pairs.length / 2)), pairs.push(w, p);
      idx.push(j);
    }
    outReg.push(reg[t]);
  }
  const k = pairs.length / 2;
  const pos = new Float32Array(k * 3);
  const uv = mesh.uv ? new Float32Array(k * 2) : null;
  const col = mesh.col ? new Float32Array(k * 3) : null;
  for (let j = 0; j < k; j++) {
    const w = pairs[j * 2], p = pairs[j * 2 + 1];
    for (let q = 0; q < 3; q++) pos[j * 3 + q] = P[p * 3 + q];
    if (uv) uv.set(mesh.uv.subarray(w * 2, w * 2 + 2), j * 2);
    if (col) col.set(mesh.col.subarray(w * 3, w * 3 + 3), j * 3);
  }
  const out = { ...mesh, pos, idx: Uint32Array.from(idx), reg: Uint8Array.from(outReg), uv, col };
  delete out.base;
  return out;
}
