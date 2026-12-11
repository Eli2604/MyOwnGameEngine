/**
 * The 📦 Objects module's Edit mode (PLAN3 FZ): a designed mesh's vertices, edges and faces picked and
 * changed, as plain data (objects/design.js meshes), in a browser and in node. Every operation takes the
 * mesh and a selection and gives a new mesh (the panel makes it one step of the undo: MeshSculpt.replace);
 * its uv, colours and regions are carried (a new face takes its neighbour's region, a new vertex its
 * source's uv).
 *
 * A selection: { mode: 'vert' | 'edge' | 'face', verts: Set (places: weldMap's first vertex of each
 * place), edges: Set ('a,b' of two places, a < b), faces: Set (triangle numbers) }. A place is where
 * twins (a uv or colour seam's vertices) stand together: picked and moved as one.
 *
 *   selVerts(m, S)                 the places a selection moves
 *   moveVerts(m, places, M4)       those places through a 4×4 matrix (column-major)
 *   extrude(m, faces, d)           the faces pulled out d along their normal, walls round their rim
 *   inset(m, faces, k)             each face shrunk to k of itself inside its own outline
 *   bevelFaces(m, faces, k, d)     an inset whose middle is pushed out d (a chamfered panel)
 *   loopCut(m, p, n)               every face across the plane through p (normal n) cut along it
 *   mergeVerts(m, places)          the places made one at their middle (faces that fold away dropped)
 *   deleteSel(m, S)                the faces (of the vertices, edges) picked taken out
 *   fillHoles(m, places?)          each open rim (touching the places, or all) closed with a fan
 *   mirror(m, axis, keep)          mirrored across the axis's plane through 0 (keep: both halves)
 *   setOrigin(m, where)            its origin moved: 'base' (the middle of its bottom), 'center', [x, y, z]
 *   edgeLoop(m, a, b)              the places along a loop from the edge a–b, by the straightest way on
 *   linked(m, faces)               every face joined to these
 *   openRims(m)                    its open edges' loops (each a list of places)
 */
import { weldMap, cloneMesh, meshBounds, transformMesh } from './design.js';

export const EDIT_MODES = { vert: 'Vertices', edge: 'Edges', face: 'Faces' };
export const emptySel = (mode = 'face') => ({ mode, verts: new Set(), edges: new Set(), faces: new Set() });
export const edgeKey = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
export const selCount = (S) => (S.mode === 'vert' ? S.verts.size : S.mode === 'edge' ? S.edges.size : S.faces.size);

/** The places of each vertex (weldMap) and the vertices of each place. */
export function places(m) {
  const W = weldMap(m.pos);
  const of = new Map();
  for (let i = 0; i < W.length; i++) {
    const L = of.get(W[i]);
    L ? L.push(i) : of.set(W[i], [i]);
  }
  return { W, of };
}
const V3 = (m, i) => [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** A triangle's normal (unit). */
export function faceNormal(m, t) {
  const I = m.idx;
  const a = V3(m, I[t * 3]), b = V3(m, I[t * 3 + 1]), c = V3(m, I[t * 3 + 2]);
  return norm(cross(sub(b, a), sub(c, a)));
}

/** The places a selection moves. */
export function selVerts(m, S, W = weldMap(m.pos)) {
  const out = new Set();
  if (S.mode === 'vert') for (const v of S.verts) out.add(v);
  else if (S.mode === 'edge')
    for (const e of S.edges) {
      const [a, b] = e.split(',').map(Number);
      out.add(a);
      out.add(b);
    }
  else for (const t of S.faces) for (let k = 0; k < 3; k++) out.add(W[m.idx[t * 3 + k]]);
  return out;
}
/** The faces a selection takes in: a face's own; an edge's, a vertex's, those all of whose corners are picked. */
export function selFaces(m, S, W = weldMap(m.pos)) {
  if (S.mode === 'face') return new Set(S.faces);
  const V = selVerts(m, S, W);
  const out = new Set();
  for (let t = 0; t < m.idx.length / 3; t++) if ([0, 1, 2].every((k) => V.has(W[m.idx[t * 3 + k]]))) out.add(t);
  return out;
}
/** The middle of a selection's places (null: none). */
export function selCenter(m, S) {
  const V = selVerts(m, S);
  if (!V.size) return null;
  const c = [0, 0, 0];
  for (const v of V) for (let k = 0; k < 3; k++) c[k] += m.pos[v * 3 + k];
  return c.map((x) => x / V.size);
}

/** Those places (and their twins) through a 4×4 matrix (column-major, three.js's elements). → a new mesh. */
export function moveVerts(m, placeSet, e) {
  const R = cloneMesh(m);
  const W = weldMap(m.pos);
  const P = R.pos;
  for (let i = 0; i < W.length; i++) {
    if (!placeSet.has(W[i])) continue;
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    P[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
    P[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    P[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
  return R;
}

/* ---------------- building a new mesh ---------------- */
/** A builder over a mesh: vertices copied (their uv, colour), triangles added with a region. */
function builder(m) {
  const pos = Array.from(m.pos), uv = m.uv ? Array.from(m.uv) : null, col = m.col ? Array.from(m.col) : null;
  const idx = [], reg = [];
  return {
    pos,
    /** a new vertex at p, its uv and colour from vertex `from` (or mixed: [[i, w], …]) */
    vert(p, from) {
      const n = pos.length / 3;
      pos.push(p[0], p[1], p[2]);
      const mix = Array.isArray(from) ? from : [[from, 1]];
      if (uv) for (let k = 0; k < 2; k++) uv.push(mix.reduce((s, [i, w]) => s + m.uv[i * 2 + k] * w, 0));
      if (col) for (let k = 0; k < 3; k++) col.push(mix.reduce((s, [i, w]) => s + m.col[i * 3 + k] * w, 0));
      return n;
    },
    tri(a, b, c, r) {
      if (a === b || b === c || a === c) return -1;
      idx.push(a, b, c);
      reg.push(r);
      return reg.length - 1;
    },
    done() {
      return { ...m, pos: Float32Array.from(pos), idx: Uint32Array.from(idx), reg: Uint8Array.from(reg), uv: uv ? Float32Array.from(uv) : null, col: col ? Float32Array.from(col) : null, regions: m.regions.map((r) => ({ ...r })) };
    },
  };
}
/** Vertices no face uses dropped (the indices renumbered). */
export function compact(m) {
  const n = m.pos.length / 3;
  const used = new Int32Array(n).fill(-1);
  let k = 0;
  for (const i of m.idx) if (used[i] < 0) used[i] = k++;
  const pos = new Float32Array(k * 3), uv = m.uv ? new Float32Array(k * 2) : null, col = m.col ? new Float32Array(k * 3) : null;
  for (let i = 0; i < n; i++) {
    const j = used[i];
    if (j < 0) continue;
    pos.set(m.pos.subarray(i * 3, i * 3 + 3), j * 3);
    if (uv) uv.set(m.uv.subarray(i * 2, i * 2 + 2), j * 2);
    if (col) col.set(m.col.subarray(i * 3, i * 3 + 3), j * 3);
  }
  const R = { ...m, pos, uv, col, idx: Uint32Array.from(m.idx, (i) => used[i]) };
  delete R.base;
  return R;
}

/* ---------------- the operations ---------------- */
/**
 * The faces pulled out d (m) along their mean normal: their vertices made anew (twins kept twins), a
 * wall of two triangles along each edge of their rim (an edge only one of them has), facing out.
 */
export function extrude(m, faces, d = 0.1) {
  const F = [...faces];
  if (!F.length) return cloneMesh(m);
  const W = weldMap(m.pos);
  const B = builder(m);
  const I = m.idx;
  const nrm = [0, 0, 0];
  for (const t of F) {
    const n = faceNormal(m, t);
    for (let k = 0; k < 3; k++) nrm[k] += n[k];
  }
  const N = norm(nrm);
  // the new vertex of each old one (a twin's twin)
  const twin = new Map();
  const up = (i) => {
    if (!twin.has(i)) twin.set(i, B.vert(V3(m, i).map((x, k) => x + N[k] * d), i));
    return twin.get(i);
  };
  const inF = new Set(F);
  const top = [];
  // the rim: an edge (by places) in one of the faces only
  const count = new Map();
  for (const t of F) for (let k = 0; k < 3; k++) {
    const key = edgeKey(W[I[t * 3 + k]], W[I[t * 3 + ((k + 1) % 3)]]);
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  for (let t = 0; t < I.length / 3; t++) {
    const r = m.reg[t];
    if (!inF.has(t)) {
      B.tri(I[t * 3], I[t * 3 + 1], I[t * 3 + 2], r);
      continue;
    }
    top.push(B.tri(up(I[t * 3]), up(I[t * 3 + 1]), up(I[t * 3 + 2]), r));
    for (let k = 0; k < 3; k++) {
      const a = I[t * 3 + k], b = I[t * 3 + ((k + 1) % 3)];
      if (count.get(edgeKey(W[a], W[b])) !== 1) continue;
      // (a → b as the face runs: the wall a, b, b', a' faces out)
      B.tri(a, b, up(b), r);
      B.tri(a, up(b), up(a), r);
    }
  }
  const R = compactIfClosedRegion(B.done(), F.length === I.length / 3);
  // (the faces pulled out picked after: G moves them on)
  R.sel = top.filter((t) => t >= 0);
  return R;
}
// (every face extruded: the old ones are gone, nothing uses their vertices)
const compactIfClosedRegion = (R, all) => (all ? compact(R) : R);

/** Each face shrunk to k (0..1) of itself about its middle, joined to its old outline by three quads; pushed out d. */
export function inset(m, faces, k = 0.7, d = 0) {
  const B = builder(m);
  const I = m.idx;
  const inF = new Set(faces);
  const inner = [];
  for (let t = 0; t < I.length / 3; t++) {
    const r = m.reg[t];
    const c = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]];
    if (!inF.has(t)) {
      B.tri(c[0], c[1], c[2], r);
      continue;
    }
    const P = c.map((i) => V3(m, i));
    const mid = [0, 1, 2].map((q) => (P[0][q] + P[1][q] + P[2][q]) / 3);
    const n = faceNormal(m, t);
    const q = c.map((i, j) => B.vert(P[j].map((x, a) => mid[a] + (x - mid[a]) * k + n[a] * d), [[i, k + (1 - k) / 3], ...c.filter((_, z) => z !== j).map((o) => [o, (1 - k) / 3])]));
    inner.push(B.tri(q[0], q[1], q[2], r));
    for (let j = 0; j < 3; j++) {
      const a = c[j], b = c[(j + 1) % 3], qa = q[j], qb = q[(j + 1) % 3];
      B.tri(a, b, qb, r);
      B.tri(a, qb, qa, r);
    }
  }
  const R = B.done();
  R.sel = inner.filter((t) => t >= 0);
  return R;
}
/** A chamfered panel: each face inset to k, its middle pushed out d. */
export const bevelFaces = (m, faces, k = 0.8, d = 0.03) => inset(m, faces, k, d);

/**
 * Every face across the plane through p (normal n) cut along it: a loop of new vertices where it
 * crosses each edge (one a place: the neighbours share it), each face cut in a triangle and a quad.
 */
export function loopCut(m, p, n, keep = null) {
  const N = norm(n);
  const B = builder(m);
  const I = m.idx;
  const W = weldMap(m.pos);
  const side = (i) => (m.pos[i * 3] - p[0]) * N[0] + (m.pos[i * 3 + 1] - p[1]) * N[1] + (m.pos[i * 3 + 2] - p[2]) * N[2];
  const eps = 1e-7;
  // the point on edge i–j (the same for both faces of it: by its places, its twins each their own uv)
  const made = new Map();
  const cut = (i, j) => {
    const key = `${edgeKey(W[i], W[j])}|${Math.min(i, j)},${Math.max(i, j)}`;
    if (made.has(key)) return made.get(key);
    const si = side(i), sj = side(j);
    const s = si / (si - sj);
    const v = B.vert(V3(m, i).map((x, k) => x + (m.pos[j * 3 + k] - x) * s), [[i, 1 - s], [j, s]]);
    made.set(key, v);
    return v;
  };
  let cuts = 0;
  for (let t = 0; t < I.length / 3; t++) {
    const c = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]];
    const s = c.map(side);
    const r = m.reg[t];
    // (only the faces keep(t) takes: a knife's, a bevel's strip; the T-junctions left are closed after)
    if (keep && !keep(t)) {
      B.tri(c[0], c[1], c[2], r);
      continue;
    }
    // the corner alone on its side (the others on the other, or on the plane: no cut)
    let lone = -1;
    for (let k = 0; k < 3; k++) {
      const a = s[k], b = s[(k + 1) % 3], q = s[(k + 2) % 3];
      if ((a > eps && b < -eps && q < -eps) || (a < -eps && b > eps && q > eps)) lone = k;
    }
    if (lone < 0) {
      B.tri(c[0], c[1], c[2], r);
      continue;
    }
    cuts++;
    const a = c[lone], b = c[(lone + 1) % 3], q = c[(lone + 2) % 3];
    const ab = cut(a, b), aq = cut(a, q);
    B.tri(a, ab, aq, r);
    B.tri(ab, b, q, r);
    B.tri(ab, q, aq, r);
  }
  const R = B.done();
  R.cuts = cuts;
  return R;
}

/** The places made one at their middle (their twins with them); faces folded to nothing dropped. */
export function mergeVerts(m, placeSet) {
  if (placeSet.size < 2) return cloneMesh(m);
  const W = weldMap(m.pos);
  const c = [0, 0, 0];
  for (const v of placeSet) for (let k = 0; k < 3; k++) c[k] += m.pos[v * 3 + k] / placeSet.size;
  const R = cloneMesh(m);
  for (let i = 0; i < W.length; i++) if (placeSet.has(W[i])) R.pos.set(c, i * 3);
  return dropDegenerate(R);
}
/** Faces whose corners stand at one place dropped, and those whose corners are the same places as another's. */
export function dropDegenerate(m) {
  const W = weldMap(m.pos);
  const idx = [], reg = [];
  const seen = new Set();
  for (let t = 0; t < m.idx.length; t += 3) {
    const a = W[m.idx[t]], b = W[m.idx[t + 1]], c = W[m.idx[t + 2]];
    if (a === b || b === c || a === c) continue;
    const key = [a, b, c].sort((x, y) => x - y).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    idx.push(m.idx[t], m.idx[t + 1], m.idx[t + 2]);
    reg.push(m.reg[t / 3]);
  }
  return compact({ ...m, idx: Uint32Array.from(idx), reg: Uint8Array.from(reg) });
}

/** The faces picked (a vertex's, an edge's: every face touching it) taken out. */
export function deleteSel(m, S) {
  const W = weldMap(m.pos);
  let F;
  if (S.mode === 'face') F = S.faces;
  else {
    const V = selVerts(m, S, W);
    F = new Set();
    for (let t = 0; t < m.idx.length / 3; t++) {
      const corners = [0, 1, 2].map((k) => W[m.idx[t * 3 + k]]);
      if (S.mode === 'vert' ? corners.some((v) => V.has(v)) : [0, 1, 2].some((k) => S.edges.has(edgeKey(corners[k], corners[(k + 1) % 3])))) F.add(t);
    }
  }
  const idx = [], reg = [];
  for (let t = 0; t < m.idx.length / 3; t++) if (!F.has(t)) idx.push(m.idx[t * 3], m.idx[t * 3 + 1], m.idx[t * 3 + 2]), reg.push(m.reg[t]);
  return compact({ ...m, idx: Uint32Array.from(idx), reg: Uint8Array.from(reg) });
}

/** Its open edges (in one face only) as loops: [{ verts: [vertex numbers in order], places, region }]. */
export function openRims(m) {
  const W = weldMap(m.pos);
  const I = m.idx;
  const count = new Map();
  for (let t = 0; t < I.length / 3; t++)
    for (let k = 0; k < 3; k++) {
      const key = edgeKey(W[I[t * 3 + k]], W[I[t * 3 + ((k + 1) % 3)]]);
      count.set(key, (count.get(key) ?? 0) + 1);
    }
  // each open edge as its face runs it, a → b; the rim runs the other way (b → a), as the fill's face will
  const next = new Map();
  for (let t = 0; t < I.length / 3; t++)
    for (let k = 0; k < 3; k++) {
      const a = I[t * 3 + k], b = I[t * 3 + ((k + 1) % 3)];
      if (count.get(edgeKey(W[a], W[b])) === 1 && !next.has(W[b])) next.set(W[b], { to: W[a], v: b, r: m.reg[t] });
    }
  const loops = [];
  const used = new Set();
  for (const start of next.keys()) {
    if (used.has(start)) continue;
    const verts = [], P = [];
    let cur = start, r = 0;
    for (let guard = 0; guard < 100000; guard++) {
      const e = next.get(cur);
      if (!e || used.has(cur)) break;
      used.add(cur);
      verts.push(e.v);
      P.push(cur);
      r = e.r;
      cur = e.to;
      if (cur === start) break;
    }
    if (verts.length >= 3 && cur === start) loops.push({ verts, places: P, region: r });
  }
  return loops;
}
/** Each open rim (touching the places given, or every one) closed by a fan from a new vertex at its middle. → a new mesh. */
export function fillHoles(m, placeSet = null) {
  const loops = openRims(m).filter((L) => !placeSet || !placeSet.size || L.places.some((p) => placeSet.has(p)));
  if (!loops.length) return cloneMesh(m);
  const B = builder(m);
  for (let t = 0; t < m.idx.length / 3; t++) B.tri(m.idx[t * 3], m.idx[t * 3 + 1], m.idx[t * 3 + 2], m.reg[t]);
  for (const L of loops) {
    const n = L.verts.length;
    const c = [0, 1, 2].map((k) => L.verts.reduce((s, v) => s + m.pos[v * 3 + k], 0) / n);
    const mid = B.vert(c, L.verts.map((v) => [v, 1 / n]));
    for (let j = 0; j < n; j++) B.tri(mid, L.verts[j], L.verts[(j + 1) % n], L.region);
  }
  return B.done();
}

/** Mirrored across the plane of an axis (x, y or z) through 0; keep: both halves (a symmetric object). */
export function mirror(m, axis = 'x', keep = false) {
  const k = { x: 0, y: 1, z: 2 }[axis] ?? 0;
  const e = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  e[k * 5] = -1;
  const M = transformMesh(cloneMesh(m), e);
  if (!keep) return M;
  const n = m.pos.length / 3;
  const join = (a, b, size) => (a && b ? Float32Array.from([...a, ...b]) : null);
  return {
    ...m,
    pos: join(m.pos, M.pos),
    uv: join(m.uv, M.uv),
    col: join(m.col, M.col),
    idx: Uint32Array.from([...m.idx, ...Array.from(M.idx, (i) => i + n)]),
    reg: Uint8Array.from([...m.reg, ...m.reg]),
    regions: m.regions.map((r) => ({ ...r })),
  };
}

/** Its origin moved: 'base' (the middle of its bottom: how it stands in the world), 'center', or a point [x, y, z] (it then is at 0). */
export function setOrigin(m, where = 'base') {
  const B = meshBounds(m);
  const o = Array.isArray(where) ? where : where === 'center' ? B.center : [B.center[0], B.min[1], B.center[2]];
  return transformMesh(cloneMesh(m), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -o[0], -o[1], -o[2], 1]);
}
/** The whole of it through a 4×4 matrix (a move, a turn, a scale). */
export const transformAll = (m, e) => transformMesh(cloneMesh(m), e);

/* ---------------- picking ---------------- */
/** Each place's neighbours (by edges). */
function neighbours(m, W) {
  const nb = new Map();
  const add = (a, b) => (nb.get(a) ?? nb.set(a, new Set()).get(a)).add(b);
  for (let t = 0; t < m.idx.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = W[m.idx[t + k]], b = W[m.idx[t + ((k + 1) % 3)]];
      if (a !== b) add(a, b), add(b, a);
    }
  return nb;
}
/**
 * The loop through edge a–b (two places): on from b by the neighbour straightest ahead (within 40°),
 * both ways, until it closes or turns too much. → the edges' keys (and the places, `places`).
 */
export function edgeLoop(m, a, b, { maxTurn = 40, across = true } = {}) {
  const W = weldMap(m.pos);
  const nb = neighbours(m, W);
  const cosMax = Math.cos((maxTurn * Math.PI) / 180);
  const P = (v) => V3(m, v);
  // (across a sharp corner, PLAN3 GE: the faces' normals by edge, to find the crease and step over it square to it)
  const fN = new Map();
  if (across)
    for (let t = 0; t < m.idx.length / 3; t++) {
      const v = [0, 1, 2].map((k) => m.idx[t * 3 + k]);
      const n = norm(cross(sub(P(v[1]), P(v[0])), sub(P(v[2]), P(v[0]))));
      for (let k = 0; k < 3; k++) {
        const key = edgeKey(W[v[k]], W[v[(k + 1) % 3]]);
        (fN.get(key) ?? fN.set(key, []).get(key)).push(n);
      }
    }
  const sharpEdge = (x, y) => {
    const L = fN.get(edgeKey(x, y));
    return L?.length === 2 && L[0][0] * L[1][0] + L[0][1] * L[1][1] + L[0][2] * L[1][2] < cosMax;
  };
  /** Stuck at q (a corner sharper than maxTurn): the way on over the crease, square to it; -1: none. */
  const over = (p, q, dir, seen) => {
    const crease = [...(nb.get(q) ?? [])].filter((r) => sharpEdge(q, r));
    if (!crease.length || sharpEdge(p, q)) return -1;
    const c = norm(sub(P(crease[0]), P(q)));
    let best = -1, bs = 0.35;
    for (const r of nb.get(q) ?? []) {
      if (r === p || seen.has(r) || crease.includes(r)) continue;
      const d = norm(sub(P(r), P(q)));
      if (d[0] * dir[0] + d[1] * dir[1] + d[2] * dir[2] < -0.2) continue;
      const s = Math.abs(d[0] * c[0] + d[1] * c[1] + d[2] * c[2]);
      if (s < bs) (bs = s), (best = r);
    }
    return best;
  };
  const walk = (from, to) => {
    const out = [];
    let p = from, q = to;
    const seen = new Set([from, to]);
    for (let guard = 0; guard < 10000; guard++) {
      const dir = norm(sub(P(q), P(p)));
      let best = -1, bd = cosMax;
      for (const r of nb.get(q) ?? []) {
        if (r === p) continue;
        const d = norm(sub(P(r), P(q)));
        const c = d[0] * dir[0] + d[1] * dir[1] + d[2] * dir[2];
        if (c > bd) (bd = c), (best = r);
      }
      if (best < 0 && across) best = over(p, q, dir, seen);
      if (best < 0) break;
      out.push(edgeKey(q, best));
      if (seen.has(best)) break;
      seen.add(best);
      p = q;
      q = best;
    }
    return out;
  };
  const edges = new Set([edgeKey(a, b), ...walk(a, b), ...walk(b, a)]);
  const placesOn = new Set();
  for (const e of edges) for (const v of e.split(',').map(Number)) placesOn.add(v);
  return { edges, places: placesOn };
}
/* ---------------- PLAN3 GE: edge bevels, the knife, a bridge ---------------- */
/** The sharp edges (turning more than sharp degrees) among some faces: [{ a, b (places), n1, n2, u1, u2 }]. */
function sharpEdges(m, faces, sharp, W) {
  const byEdge = new Map();
  const I = m.idx;
  for (let t = 0; t < I.length / 3; t++) {
    for (let k = 0; k < 3; k++) {
      const a = W[I[t * 3 + k]], b = W[I[t * 3 + ((k + 1) % 3)]];
      if (a === b) continue;
      const key = edgeKey(a, b);
      (byEdge.get(key) ?? byEdge.set(key, []).get(key)).push(t);
    }
  }
  const cs = Math.cos((sharp * Math.PI) / 180);
  const out = [];
  for (const [key, F] of byEdge) {
    if (F.length !== 2 || (faces && faces.size && !(faces.has(F[0]) && faces.has(F[1])))) continue;
    const n1 = faceNormal(m, F[0]), n2 = faceNormal(m, F[1]);
    if (n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2] > cs) continue;
    const [a, b] = key.split(',').map(Number);
    const e = norm(sub(V3(m, b), V3(m, a)));
    // (into each face from the edge, square to it, in its plane)
    const into = (n, t) => {
      let u = norm(cross(n, e));
      const c = centroid(m, t);
      const A = V3(m, a);
      if ((c[0] - A[0]) * u[0] + (c[1] - A[1]) * u[1] + (c[2] - A[2]) * u[2] < 0) u = u.map((x) => -x);
      return u;
    };
    out.push({ a, b, n1, n2, u1: into(n1, F[0]), u2: into(n2, F[1]) });
  }
  return out;
}
const segDist = (p, A, B) => {
  const d = sub(B, A);
  const l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1e-12;
  const t = Math.max(0, Math.min(1, ((p[0] - A[0]) * d[0] + (p[1] - A[1]) * d[1] + (p[2] - A[2]) * d[2]) / l));
  return Math.hypot(p[0] - A[0] - d[0] * t, p[1] - A[1] - d[1] * t, p[2] - A[2] - d[2] * t);
};
const centroid = (m, t) => [0, 1, 2].map((k) => (m.pos[m.idx[t * 3] * 3 + k] + m.pos[m.idx[t * 3 + 1] * 3 + k] + m.pos[m.idx[t * 3 + 2] * 3 + k]) / 3);
const longest = (m, t) => Math.max(...[0, 1, 2].map((k) => Math.hypot(...sub(V3(m, m.idx[t * 3 + k]), V3(m, m.idx[t * 3 + ((k + 1) % 3)])))));
/** Open edges closed where a vertex of the other side lies on them (a local cut's T-junctions). */
function closeT(m) {
  for (let pass = 0; pass < 6; pass++) {
    const W = weldMap(m.pos);
    const I = m.idx;
    const cnt = new Map();
    for (let t = 0; t < I.length / 3; t++)
      for (let k = 0; k < 3; k++) {
        const key = edgeKey(W[I[t * 3 + k]], W[I[t * 3 + ((k + 1) % 3)]]);
        cnt.set(key, (cnt.get(key) ?? 0) + 1);
      }
    const openV = new Set();
    for (const [key, c] of cnt) if (c === 1) key.split(',').forEach((v) => openV.add(+v));
    if (!openV.size) return m;
    const B = builder(m);
    let split = 0;
    for (let t = 0; t < I.length / 3; t++) {
      const c = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]];
      let done = false;
      for (let k = 0; k < 3 && !done; k++) {
        const a = c[k], b = c[(k + 1) % 3], q = c[(k + 2) % 3];
        if (cnt.get(edgeKey(W[a], W[b])) !== 1) continue;
        const A = V3(m, a), Bp = V3(m, b);
        const L = Math.hypot(...sub(Bp, A));
        // (the nearest to a's end first: a run of them split one per pass)
        let best = -1, bs = 2;
        for (const v of openV) {
          if (v === W[a] || v === W[b]) continue;
          const P = V3(m, v);
          const s = ((P[0] - A[0]) * (Bp[0] - A[0]) + (P[1] - A[1]) * (Bp[1] - A[1]) + (P[2] - A[2]) * (Bp[2] - A[2])) / (L * L);
          if (s <= 1e-4 || s >= 1 - 1e-4 || segDist(P, A, Bp) > L * 1e-4 + 1e-7) continue;
          if (s < bs) (bs = s), (best = v);
        }
        if (best < 0) continue;
        const nv = B.vert(V3(m, best), [[a, 1 - bs], [b, bs]]);
        B.tri(a, nv, q, m.reg[t]);
        B.tri(nv, b, q, m.reg[t]);
        split++;
        done = true;
      }
      if (!done) B.tri(c[0], c[1], c[2], m.reg[t]);
    }
    m = B.done();
    if (!split) return m;
  }
  return m;
}
/**
 * The sharp edges (turning more than `sharp` degrees) among the faces given (or all) bevelled: a flat chamfer d
 * wide each side (each face cut d from the edge, the edge's vertices moved onto the chamfer's plane; where three
 * meet, a small corner). → a new mesh (bevelled: how many edges).
 */
export function bevelEdges(m, faces = null, d = 0.03, { sharp = 30, moveIt = true } = {}) {
  let W = weldMap(m.pos);
  const E = sharpEdges(m, faces, sharp, W);
  if (!E.length) return Object.assign(cloneMesh(m), { bevelled: 0 });
  const ends = E.map((e) => [V3(m, e.a), V3(m, e.b)]);
  // each side's cut: grouped by plane (one cut for a straight run of edges), only near the run
  const cuts = new Map();
  E.forEach((e, i) => {
    for (const [n, u] of [[e.n1, e.u1], [e.n2, e.u2]]) {
      const p = ends[i][0].map((x, k) => x + u[k] * d);
      const key = [...u, ...n].map((x) => x.toFixed(3)).join(',') + '|' + (p[0] * u[0] + p[1] * u[1] + p[2] * u[2]).toFixed(4);
      (cuts.get(key) ?? cuts.set(key, { p, u, n, segs: [] }).get(key)).segs.push(ends[i]);
    }
  });
  let R = m;
  for (const C of cuts.values()) {
    const M = R;
    R = loopCut(M, C.p, C.u, (t) => {
      const fn = faceNormal(M, t);
      if (fn[0] * C.n[0] + fn[1] * C.n[1] + fn[2] * C.n[2] < 0.95) return false;
      // (the whole of its plane: a cut that stops makes T-junctions where the next face is not cut)
      return true;
    });
  }
  delete R.cuts;
  R = closeT(R);
  if (!moveIt) return R;
  // each vertex near an edge clamped to the edge's chamfer plane (convex: not beyond it; concave: not short of it),
  // a few passes (where three edges meet, the corner where their planes cross); the cuts at d are where the
  // planes meet the faces, so the faces between are the chamfer, flat
  W = weldMap(R.pos);
  const planes = E.map((e, i) => {
    const nc = norm([e.n1[0] + e.n2[0], e.n1[1] + e.n2[1], e.n1[2] + e.n2[2]]);
    const A = ends[i][0];
    const q = [A[0] + e.u1[0] * d, A[1] + e.u1[1] * d, A[2] + e.u1[2] * d];
    // (convex: the edge stands out of the plane, on the side its normal faces)
    const convex = (A[0] - q[0]) * nc[0] + (A[1] - q[1]) * nc[1] + (A[2] - q[2]) * nc[2] > 0;
    return { nc, q, convex, A, B: ends[i][1] };
  });
  for (let v = 0; v < W.length; v++) {
    if (W[v] !== v) continue;
    const p = V3(R, v);
    const near = planes.filter((P) => segDist(p, P.A, P.B) < d * 1.5);
    if (!near.length) continue;
    for (let pass = 0; pass < 8; pass++) {
      let moved = false;
      for (const P of near) {
        const h = (p[0] - P.q[0]) * P.nc[0] + (p[1] - P.q[1]) * P.nc[1] + (p[2] - P.q[2]) * P.nc[2];
        if (P.convex ? h <= 1e-9 : h >= -1e-9) continue;
        for (let k = 0; k < 3; k++) p[k] -= P.nc[k] * h;
        moved = true;
      }
      if (!moved) break;
    }
    for (let i = 0; i < W.length; i++) if (W[i] === v) R.pos.set(p, i * 3);
  }
  return Object.assign(R, { bevelled: E.length });
}
/**
 * The knife: the faces seen along `view` between `from` and `to` (points on its surface) cut along the line
 * between them (the plane through it and the view). → a new mesh (cuts: faces cut).
 */
export function knifeCut(m, from, to, view = [0, 0, -1]) {
  const dir = sub(to, from);
  const len = Math.hypot(...dir) || 1;
  const e = dir.map((x) => x / len);
  const n = norm(cross(dir, view));
  const V = norm(view);
  const R = loopCut(m, from, n, (t) => {
    const fn = faceNormal(m, t);
    if (fn[0] * V[0] + fn[1] * V[1] + fn[2] * V[2] > -0.2) return false;
    const c = centroid(m, t);
    const s = (c[0] - from[0]) * e[0] + (c[1] - from[1]) * e[1] + (c[2] - from[2]) * e[2];
    const size = longest(m, t);
    return s > -size * 0.5 && s < len + size * 0.5;
  });
  const cuts = R.cuts;
  delete R.cuts;
  return Object.assign(closeT(R), { cuts });
}
/** Two open rims (the ones with these places, or the first two) joined by a band of faces. → a new mesh. */
export function bridgeLoops(m, placeA = null, placeB = null) {
  const L = openRims(m);
  if (L.length < 2) throw new Error(`Bridge: two open rims are needed (it has ${L.length}; Delete faces to open them).`);
  const pick = (p, not) => (p != null ? L.find((l) => l !== not && l.places.includes(p)) : null) ?? L.find((l) => l !== not);
  const A = pick(placeA, null), B0 = pick(placeB, A);
  const P = (v) => V3(m, v);
  // (openRims runs each rim as a fill's face would; the band runs one rim that way and the other against it)
  const B = [...B0.verts].reverse();
  const nA = A.verts.length, nB = B.length;
  let j0 = 0, bd = Infinity;
  for (let j = 0; j < nB; j++) {
    const dd = Math.hypot(...sub(P(A.verts[0]), P(B[j])));
    if (dd < bd) (bd = dd), (j0 = j);
  }
  const Bv = B.slice(j0).concat(B.slice(0, j0));
  const R = builder(m);
  for (let t = 0; t < m.idx.length / 3; t++) R.tri(m.idx[t * 3], m.idx[t * 3 + 1], m.idx[t * 3 + 2], m.reg[t]);
  let i = 0, j = 0;
  const r = A.region;
  while (i < nA || j < nB) {
    const a = A.verts[i % nA], a1 = A.verts[(i + 1) % nA], b = Bv[j % nB], b1 = Bv[(j + 1) % nB];
    const stepA = i < nA && (j >= nB || Math.hypot(...sub(P(a1), P(b))) <= Math.hypot(...sub(P(a), P(b1))));
    if (stepA) {
      R.tri(a, a1, b, r);
      i++;
    } else {
      R.tri(a, b1, b, r);
      j++;
    }
  }
  return R.done();
}
/** Every face joined (by an edge) to these. */
export function linked(m, faces) {
  const W = weldMap(m.pos);
  const byEdge = new Map();
  const I = m.idx;
  for (let t = 0; t < I.length / 3; t++)
    for (let k = 0; k < 3; k++) {
      const key = edgeKey(W[I[t * 3 + k]], W[I[t * 3 + ((k + 1) % 3)]]);
      (byEdge.get(key) ?? byEdge.set(key, []).get(key)).push(t);
    }
  const out = new Set(faces);
  const st = [...faces];
  while (st.length) {
    const t = st.pop();
    for (let k = 0; k < 3; k++)
      for (const u of byEdge.get(edgeKey(W[I[t * 3 + k]], W[I[t * 3 + ((k + 1) % 3)]])) ?? [])
        if (!out.has(u)) (out.add(u), st.push(u));
  }
  return out;
}
/** Every edge (by places): their keys. */
export function allEdges(m) {
  const W = weldMap(m.pos);
  const out = new Set();
  for (let t = 0; t < m.idx.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = W[m.idx[t + k]], b = W[m.idx[t + ((k + 1) % 3)]];
      if (a !== b) out.add(edgeKey(a, b));
    }
  return out;
}
