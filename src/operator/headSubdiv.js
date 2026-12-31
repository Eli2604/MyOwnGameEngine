/**
 * One level of smooth subdivision for the close rung's ICT head (WP-DISPLACE, FEAT-477 point 8): the silhouettes of the
 * ears, nostrils, lips, lids and jaw showed the mesh's edges close up (its vertices ~4 mm apart, no tessellation shaders
 * on WebGL2 nor on three r187's WebGPU path), so the mesh itself is refined once on the CPU.
 *
 * The scheme: the modified butterfly (Zorin, Schröder, Sweldens 1996, "Interpolating subdivision for meshes with arbitrary
 * topology"), written from the paper. It is interpolating: every original vertex stays where it is and keeps its index
 * (the first n of the refined mesh), and one new vertex is put on each edge of the refined region, each region triangle
 * split in four. So everything that reads the head by vertex index (the lashes' roots, the hair, the brows, the face
 * marks, the jewellery, the neck's correctives, the skin as cloth, MakeHuman's anchors) reads the same vertices as before.
 *
 * The rules, for a new vertex on edge (a, b):
 *   - interior edge, a and b both of valence 6: the 8-point butterfly (a, b 1/2; the two opposite vertices 1/8; the four
 *     wing vertices -1/16);
 *   - one end of another valence (K), the other regular or on the boundary: that end's ring rule (centre 3/4, the ring's
 *     s_j by K: K ≥ 5 (1/K)(1/4 + cos 2πj/K + 1/2 cos 4πj/K); K 4 3/8, 0, -1/8, 0; K 3 5/12, -1/12, -1/12; j from b);
 *     both ends other: the mean of their two;
 *   - a boundary edge (one triangle): the 4-point rule along the boundary (-1/16, 9/16, 9/16, -1/16), so a boundary (the
 *     neck's foot) stays sharp and its new vertices on its own curve; an interior edge between two boundary vertices: its
 *     midpoint.
 * Each new vertex is a fixed linear combination (a stencil) of the originals, so the refined positions of any shape of the
 * head (his identity, an expression, a corrective) are the stencils applied to that shape's originals: the expressions are
 * mixed on the originals as before and the new vertices follow by their stencils (refine: only the moved originals'
 * change, propagated through the reverse stencils).
 *
 *   butterflyStencils(idx, n, inRegion)  → S { n, m, a, b, off, ids, w, index, rOff, rJ, rW, regionEnd }
 *   refinedArray(S, src, item, mode)      → the attribute over n + m vertices ('stencil' | 'mid' | 'first' | 'normal')
 *   refinedSkin(S, SI, SW)                → { SI, SW } the new vertices' four strongest of both ends' (renormalised)
 *   refinedGeometry(S, g)                 → a BufferGeometry of g's attributes refined (position, aRest by the stencils)
 *   propagate(S, P, ref, lo, hi, normals)  → [lo, hi] of the new vertices moved (P's originals' change since ref)
 *   refinedDeltas(S, idx, d, mode)        → an expression's sparse deltas on the new vertices (mixed with the originals')
 */
import * as THREE from 'three';

/** The ring rule's weights s_j for valence K (j = 0 the edge's other end). */
function ringWeights(K) {
  if (K === 3) return [5 / 12, -1 / 12, -1 / 12];
  if (K === 4) return [3 / 8, 0, -1 / 8, 0];
  const s = [];
  for (let j = 0; j < K; j++) s.push((1 / K) * (0.25 + Math.cos((2 * Math.PI * j) / K) + 0.5 * Math.cos((4 * Math.PI * j) / K)));
  return s;
}

/**
 * The stencils of one butterfly step over the triangles of idx (vertex count n) that inRegion(t) keeps (t the triangle's
 * number); the others are kept as they are. The region must be manifold and consistently turned where it is refined (a
 * vertex whose ring cannot be walked is treated as on the boundary).
 */
export function butterflyStencils(idx, n, inRegion = () => true) {
  const T = idx.length / 3;
  const inR = new Uint8Array(T);
  let regionEnd = 0;
  for (let t = 0; t < T; t++)
    if (inRegion(t)) {
      inR[t] = 1;
      for (let k = 0; k < 3; k++) regionEnd = Math.max(regionEnd, idx[t * 3 + k] + 1);
    }
  // each vertex's corners in the region: (from, to) round it, as a CSR list
  const deg = new Uint32Array(n + 1);
  for (let t = 0; t < T; t++) if (inR[t]) for (let k = 0; k < 3; k++) deg[idx[t * 3 + k] + 1]++;
  for (let i = 0; i < n; i++) deg[i + 1] += deg[i];
  const cf = new Uint32Array(deg[n]), ct = new Uint32Array(deg[n]), fill = deg.slice(0, n);
  for (let t = 0; t < T; t++)
    if (inR[t])
      for (let k = 0; k < 3; k++) {
        const v = idx[t * 3 + k], j = fill[v]++;
        cf[j] = idx[t * 3 + ((k + 1) % 3)];
        ct[j] = idx[t * 3 + ((k + 2) % 3)];
      }
  // each vertex's one-ring walked in order (closed: interior; open: on the boundary, from its first to its last)
  const rings = new Array(n), bnd = new Uint8Array(n);
  for (let v = 0; v < n; v++) {
    const s = deg[v], e = deg[v + 1];
    if (s === e) continue;
    let start = cf[s];
    for (let j = s; j < e; j++) {
      let isTo = false;
      for (let q = s; q < e; q++) if (ct[q] === cf[j]) (isTo = true);
      if (!isTo) {
        start = cf[j];
        bnd[v] = 1;
        break;
      }
    }
    const ring = [start];
    let cur = start, ok = true;
    for (let step = 0; step < e - s; step++) {
      let next = -1;
      for (let q = s; q < e; q++) if (cf[q] === cur) (next = ct[q]);
      if (next < 0) break;
      if (next === start) break;
      if (ring.includes(next)) {
        ok = false;
        break;
      }
      ring.push(next);
      cur = next;
    }
    if (!ok || (!bnd[v] && ring.length !== e - s) || (bnd[v] && ring.length !== e - s + 1)) bnd[v] = 2; // (not walkable: the boundary's rules)
    rings[v] = ring;
  }
  // the edges in the triangles' order, each its new vertex
  const key = (a, b) => (a < b ? a * n + b : b * n + a);
  const E = new Map(), ea = [], eb = [], faces = [];
  const newIdx = [];
  for (let t = 0; t < T; t++) {
    const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
    if (!inR[t]) {
      newIdx.push(a, b, c);
      continue;
    }
    const m = [];
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const k = key(p, q);
      let j = E.get(k);
      if (j === undefined) {
        j = ea.length;
        E.set(k, j);
        ea.push(p);
        eb.push(q);
        faces.push(1);
      } else faces[j]++;
      m.push(n + j);
    }
    const [ab, bc, ca] = m;
    newIdx.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  const M = ea.length;
  const off = new Uint32Array(M + 1), ids = [], w = [];
  const acc = new Map();
  const add = (v, x) => acc.set(v, (acc.get(v) ?? 0) + x);
  const ringRule = (a, b, k) => {
    const R = rings[a], K = R.length, ib = R.indexOf(b), s = ringWeights(K);
    add(a, 0.75 * k);
    for (let j = 0; j < K; j++) add(R[(ib + j) % K], s[j] * k);
  };
  const other = (v, u) => {
    // (a boundary vertex's other boundary neighbour than u: its open ring's other end)
    const R = rings[v];
    if (!R || bnd[v] !== 1) return -1;
    return R[0] === u ? R[R.length - 1] : R[R.length - 1] === u ? R[0] : -1;
  };
  for (let j = 0; j < M; j++) {
    const a = ea[j], b = eb[j];
    acc.clear();
    if (faces[j] === 1) {
      const pa = other(a, b), pb = other(b, a);
      if (pa >= 0 && pb >= 0) add(a, 9 / 16), add(b, 9 / 16), add(pa, -1 / 16), add(pb, -1 / 16);
      else add(a, 0.5), add(b, 0.5);
    } else {
      const ia = !bnd[a], ib = !bnd[b], ka = rings[a].length, kb = rings[b].length;
      if (ia && ib && ka === 6 && kb === 6) {
        const Ra = rings[a], Rb = rings[b], pb = Ra.indexOf(b), pa = Rb.indexOf(a);
        add(a, 0.5), add(b, 0.5);
        add(Ra[(pb + 1) % 6], 1 / 8), add(Ra[(pb + 5) % 6], 1 / 8);
        add(Ra[(pb + 2) % 6], -1 / 16), add(Ra[(pb + 4) % 6], -1 / 16);
        add(Rb[(pa + 2) % 6], -1 / 16), add(Rb[(pa + 4) % 6], -1 / 16);
      } else if (ia && ib && ka !== 6 && kb !== 6) ringRule(a, b, 0.5), ringRule(b, a, 0.5);
      else if (ia && (ka !== 6 || !ib)) ringRule(a, b, 1);
      else if (ib) ringRule(b, a, 1);
      else add(a, 0.5), add(b, 0.5);
    }
    for (const [v, x] of acc) if (x !== 0) ids.push(v), w.push(x);
    off[j + 1] = ids.length;
  }
  const S = { n, m: M, a: Uint32Array.from(ea), b: Uint32Array.from(eb), off, ids: Uint32Array.from(ids), w: Float32Array.from(w), index: Uint32Array.from(newIdx), regionEnd };
  // the reverse stencils: each original's new vertices and its weight in them (propagate)
  const rd = new Uint32Array(n + 1);
  for (const v of S.ids) rd[v + 1]++;
  for (let i = 0; i < n; i++) rd[i + 1] += rd[i];
  const rJ = new Uint32Array(rd[n]), rW = new Float32Array(rd[n]), rf = rd.slice(0, n);
  for (let j = 0; j < M; j++)
    for (let k = off[j]; k < off[j + 1]; k++) {
      const q = rf[S.ids[k]]++;
      rJ[q] = j;
      rW[q] = S.w[k];
    }
  // each original's edges (the new vertices it is an end of: the normals', the 'mid' attributes')
  const ed = new Uint32Array(n + 1);
  for (let j = 0; j < M; j++) ed[ea[j] + 1]++, ed[eb[j] + 1]++;
  for (let i = 0; i < n; i++) ed[i + 1] += ed[i];
  const eJ = new Uint32Array(ed[n]), ef = ed.slice(0, n);
  for (let j = 0; j < M; j++) (eJ[ef[ea[j]]++] = j), (eJ[ef[eb[j]]++] = j);
  Object.assign(S, { rOff: rd, rJ, rW, eOff: ed, eJ });
  return S;
}

/**
 * An attribute (src: n × item) over the refined mesh's n + m vertices: 'stencil' the butterfly's (positions), 'mid' the
 * mean of the edge's ends (what the coarse triangle interpolated there: uvs, occlusion, curvature, the lips' loops),
 * 'normal' that mean normalised, 'first' the lower-numbered end's (an id: never a mean of two ids).
 */
export function refinedArray(S, src, item, mode = 'mid') {
  const n = S.n, out = new src.constructor((n + S.m) * item);
  out.set(src.subarray(0, n * item));
  for (let j = 0; j < S.m; j++) {
    const o = (n + j) * item, a = S.a[j], b = S.b[j];
    if (mode === 'stencil') {
      for (let k = S.off[j]; k < S.off[j + 1]; k++) {
        const v = S.ids[k] * item, x = S.w[k];
        for (let c = 0; c < item; c++) out[o + c] += x * src[v + c];
      }
    } else if (mode === 'first') {
      const v = Math.min(a, b) * item;
      for (let c = 0; c < item; c++) out[o + c] = src[v + c];
    } else {
      for (let c = 0; c < item; c++) out[o + c] = 0.5 * (src[a * item + c] + src[b * item + c]);
      if (mode === 'normal') {
        const l = Math.hypot(out[o], out[o + 1], out[o + 2]) || 1;
        for (let c = 0; c < 3; c++) out[o + c] /= l;
      }
    }
  }
  return out;
}

/** The skin weights of the refined mesh: a new vertex half each end's influences, its four strongest kept, summing to 1. */
export function refinedSkin(S, SI, SW) {
  const n = S.n, I = new SI.constructor((n + S.m) * 4), W = new SW.constructor((n + S.m) * 4);
  I.set(SI.subarray(0, n * 4));
  W.set(SW.subarray(0, n * 4));
  const bones = new Map();
  for (let j = 0; j < S.m; j++) {
    bones.clear();
    for (const v of [S.a[j], S.b[j]])
      for (let c = 0; c < 4; c++) {
        const x = SW[v * 4 + c];
        if (x > 0) bones.set(SI[v * 4 + c], (bones.get(SI[v * 4 + c]) ?? 0) + 0.5 * x);
      }
    const top = [...bones].sort((p, q) => q[1] - p[1] || p[0] - q[0]).slice(0, 4);
    const sum = top.reduce((s, [, x]) => s + x, 0) || 1, o = (n + j) * 4;
    top.forEach(([bi, x], c) => ((I[o + c] = bi), (W[o + c] = x / sum)));
  }
  return { SI: I, SW: W };
}

/** How each of the head's attributes is refined (refinedArray's mode; the skin weights by refinedSkin). */
export const REFINE_MODE = { position: 'stencil', aRest: 'stencil', normal: 'normal', aId: 'first' };

/** A geometry of g's attributes refined by S (one array for position and aRest where g shares one), its refined index. */
export function refinedGeometry(S, g) {
  const out = new THREE.BufferGeometry(), done = new Map();
  for (const [k, A] of Object.entries(g.attributes)) {
    if (k === 'skinIndex' || k === 'skinWeight') continue;
    let arr = done.get(A.array);
    if (!arr) done.set(A.array, (arr = refinedArray(S, A.array, A.itemSize, REFINE_MODE[k] ?? 'mid')));
    out.setAttribute(k, new THREE.BufferAttribute(arr, A.itemSize, A.normalized));
  }
  const SI = g.getAttribute('skinIndex'), SW = g.getAttribute('skinWeight');
  if (SI && SW) {
    const s = refinedSkin(S, SI.array, SW.array);
    out.setAttribute('skinIndex', new THREE.BufferAttribute(s.SI, 4));
    out.setAttribute('skinWeight', new THREE.BufferAttribute(s.SW, 4));
  }
  out.setIndex(new THREE.BufferAttribute(S.index, 1));
  out.computeBoundingSphere();
  return out;
}

/**
 * The new vertices made to follow their originals (item 3): P's originals in [lo, hi] (and below S.regionEnd) that differ
 * from ref are propagated by their reverse stencils (normals: by the edges, half each end) and ref set to them.
 * → [lo, hi] of the new vertices moved, or null.
 */
export function propagate(S, P, ref, lo = 0, hi = S.n - 1, normals = false) {
  const n = S.n, end = Math.min(hi + 1, S.regionEnd);
  let jl = Infinity, jh = -1;
  for (let i = Math.max(0, lo); i < end; i++) {
    const o = i * 3, dx = P[o] - ref[o], dy = P[o + 1] - ref[o + 1], dz = P[o + 2] - ref[o + 2];
    if (dx === 0 && dy === 0 && dz === 0) continue;
    ref[o] = P[o];
    ref[o + 1] = P[o + 1];
    ref[o + 2] = P[o + 2];
    if (normals) {
      for (let q = S.eOff[i]; q < S.eOff[i + 1]; q++) {
        const j = S.eJ[q], t = (n + j) * 3;
        P[t] += 0.5 * dx;
        P[t + 1] += 0.5 * dy;
        P[t + 2] += 0.5 * dz;
        if (j < jl) jl = j;
        if (j > jh) jh = j;
      }
    } else {
      for (let q = S.rOff[i]; q < S.rOff[i + 1]; q++) {
        const j = S.rJ[q], x = S.rW[q], t = (n + j) * 3;
        P[t] += x * dx;
        P[t + 1] += x * dy;
        P[t + 2] += x * dz;
        if (j < jl) jl = j;
        if (j > jh) jh = j;
      }
    }
  }
  return jh >= 0 ? [n + jl, n + jh] : null;
}

/**
 * A sparse shape (its vertices idx, their deltas d, item 3: an expression's) on the refined mesh's new vertices: 'stencil'
 * by the butterfly (positions), 'mid' half each end's (normals). → { idx (the new vertices' indices, n + j, ascending), d }.
 */
export function refinedDeltas(S, idx, d, mode = 'stencil') {
  const n = S.n, end = S.regionEnd;
  // (scratch kept on S: each original's place in idx (stamped by call), each new vertex's mark)
  const W = (S.scratch ??= { at: new Int32Array(end), atS: new Int32Array(end), mark: new Int32Array(S.m), stamp: 0, J: new Uint32Array(S.m) });
  const st = ++W.stamp, at = W.at, atS = W.atS, mark = W.mark, Jb = W.J;
  let c = 0;
  const RO = mode === 'stencil' ? S.rOff : S.eOff, RJ = mode === 'stencil' ? S.rJ : S.eJ;
  for (let k = 0; k < idx.length; k++) {
    const i = idx[k];
    if (i >= end) continue;
    at[i] = k;
    atS[i] = st;
    for (let q = RO[i]; q < RO[i + 1]; q++) {
      const j = RJ[q];
      if (mark[j] !== st) (mark[j] = st), (Jb[c++] = j);
    }
  }
  const J = Jb.slice(0, c).sort(), out = new Float32Array(c * 3);
  for (let t = 0; t < c; t++) {
    const j = J[t], o = t * 3;
    if (mode === 'stencil') {
      for (let k = S.off[j]; k < S.off[j + 1]; k++) {
        const v = S.ids[k];
        if (v >= end || atS[v] !== st) continue;
        const q = at[v] * 3, x = S.w[k];
        out[o] += x * d[q];
        out[o + 1] += x * d[q + 1];
        out[o + 2] += x * d[q + 2];
      }
    } else
      for (let e = 0; e < 2; e++) {
        const v = e ? S.b[j] : S.a[j];
        if (atS[v] !== st) continue;
        const q = at[v] * 3;
        out[o] += 0.5 * d[q];
        out[o + 1] += 0.5 * d[q + 1];
        out[o + 2] += 0.5 * d[q + 2];
      }
  }
  for (let t = 0; t < c; t++) J[t] += n;
  return { idx: J, d: out };
}
