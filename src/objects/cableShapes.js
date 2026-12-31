/**
 * The cable tools' shared shapes (WP-CABLES3): what the Scene editor's 🔌 Cable tool (editor/cableTool.js,
 * a `cable` scene object) and the Objects editor's 🔌 Lines tool (objects/objCableTool.js, an object's own
 * lines) both lay, so a cable is made one way wherever it is drawn. Pure: no three.js, no DOM. Numbers:
 * src/files/rules/cableShapes.json.
 *
 *   Edges (FEAT-397)
 *     meshEdges(pos, idx, { near, radius, featureAngle, weld, maxTris, toWorld })   a mesh's edges (welded)
 *     nearestMeshEdge(E, p)                         the edge nearest a point: { index, a, b, t, distance }
 *     edgeChain(E, index, mode)                     'edge' | 'chain' | 'loop': its vertices in order, { points, closed }
 *   Hanging (FEAT-398)
 *     hangLayout(points, pinned, hang)              a strand hanging between its pinned nodes: its laid points,
 *                                                   its length and each node's distance along it
 *     hangDropEnd(anchor, drop)                     one anchor: the free end's guide point below it
 *     normalizeHang(h)                              { slack?, length?, coil? } made whole, or null
 *   Hooks along a cable (FEAT-407)
 *     nearestAlong(points, p)                       { index (insert before), t, s, point, distance, segment }
 *     insertAt(path, p, pointOf, make)              a node put in a path at the point nearest p
 *   Segments (FEAT-404)
 *     segmentPins(points, from, to, every)          the pins holding a stretch along an object
 */
import RULES from '../files/rules/cableShapes.json' with { type: 'json' };
import { catenaryPoints } from '../sim/lines.js';
import { normalizeHang } from '../files/cableData.js';

export { normalizeHang };

export const SHAPE_RULES = RULES;
export const EDGE_MODES = RULES.edges.modes;

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const finite = (v) => Number.isFinite(+v);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/* ---------------- edges (FEAT-397) ---------------- */

/**
 * A mesh's edges a cable can lie along: its vertices welded (within `weld` m), each edge once, an edge kept
 * where its two faces bend more than `featureAngle` degrees or where it has one face (a border); 0: every
 * edge (a terrain's grid). `near` + `radius`: only the triangles with a corner within radius m of near (the
 * click). `toWorld(p)`: the vertices in the frame wanted (the scene's; identity by default).
 * pos: flat [x, y, z, …]; idx: flat triangle indices (none: every three vertices a triangle).
 * → { verts: [[x, y, z]], edges: [[i, j]], adj: [[edge indices of vertex i]] }.
 */
export function meshEdges(pos, idx = null, o = {}) {
  const R = RULES.edges;
  const featureAngle = o.featureAngle ?? R.featureAngle;
  const weld = o.weld ?? R.weld;
  const radius = o.radius ?? R.radius;
  const maxTris = o.maxTris ?? R.maxTris;
  const toWorld = o.toWorld ?? ((p) => p);
  const nTri = idx ? Math.floor(idx.length / 3) : Math.floor(pos.length / 9);
  const vi = (t, q) => (idx ? idx[t * 3 + q] : t * 3 + q);
  const vp = (i) => toWorld([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]);
  const verts = [];
  const key = new Map();
  const weldOf = (p) => {
    const k = `${Math.round(p[0] / weld)},${Math.round(p[1] / weld)},${Math.round(p[2] / weld)}`;
    let i = key.get(k);
    if (i === undefined) {
      i = verts.length;
      verts.push(p.map(r4));
      key.set(k, i);
    }
    return i;
  };
  const faces = new Map(); // edge key -> { i, j, normals: [] }
  let taken = 0;
  const r2 = radius * radius;
  for (let t = 0; t < nTri && taken < maxTris; t++) {
    const P = [vp(vi(t, 0)), vp(vi(t, 1)), vp(vi(t, 2))];
    if (o.near && !P.some((q) => dot(sub(q, o.near), sub(q, o.near)) <= r2)) continue;
    taken++;
    const n = cross(sub(P[1], P[0]), sub(P[2], P[0]));
    if (len(n) < 1e-12) continue;
    const N = unit(n);
    const I = P.map(weldOf);
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const i = Math.min(I[a], I[b]), j = Math.max(I[a], I[b]);
      if (i === j) continue;
      const k = `${i}:${j}`;
      let e = faces.get(k);
      if (!e) faces.set(k, (e = { i, j, normals: [] }));
      e.normals.push(N);
    }
  }
  const cosMax = Math.cos((featureAngle * Math.PI) / 180);
  const edges = [];
  for (const e of faces.values()) {
    let keep = featureAngle <= 0 || e.normals.length === 1;
    if (!keep) for (let a = 0; a < e.normals.length && !keep; a++) for (let b = a + 1; b < e.normals.length; b++) if (dot(e.normals[a], e.normals[b]) < cosMax) keep = true;
    if (keep) edges.push([e.i, e.j]);
  }
  const adj = verts.map(() => []);
  edges.forEach(([i, j], k) => (adj[i].push(k), adj[j].push(k)));
  return { verts, edges, adj };
}

/** Edges given as world segments ([{ a, b }]: an object's own edges, its box's) in the same form as meshEdges'. */
export function edgesFromSegments(segs, weld = RULES.edges.weld) {
  const verts = [];
  const key = new Map();
  const id = (p) => {
    const k = `${Math.round(p[0] / weld)},${Math.round(p[1] / weld)},${Math.round(p[2] / weld)}`;
    let i = key.get(k);
    if (i === undefined) key.set(k, (i = verts.push(p.map(r4)) - 1));
    return i;
  };
  const edges = [];
  for (const { a, b } of segs ?? []) {
    const i = id(a), j = id(b);
    if (i !== j) edges.push([Math.min(i, j), Math.max(i, j)]);
  }
  const adj = verts.map(() => []);
  edges.forEach(([i, j], k) => (adj[i].push(k), adj[j].push(k)));
  return { verts, edges, adj };
}

/** The edge nearest world point p: { index, a, b, point, t, distance }, or null. */
export function nearestMeshEdge(E, p) {
  let best = null;
  E.edges.forEach(([i, j], k) => {
    const a = E.verts[i], b = E.verts[j];
    const ab = sub(b, a);
    const L2 = dot(ab, ab);
    const t = L2 > 1e-12 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / L2)) : 0;
    const q = add(a, mul(ab, t));
    const d = len(sub(p, q));
    if (!best || d < best.distance) best = { index: k, a, b, point: q, t, distance: d };
  });
  return best;
}

/**
 * The edges from edge `index` on: 'edge' that edge alone; 'chain' on through each vertex along the
 * straightest next edge turning less than the rules' maxTurn (both ways), to an end or a branch too sharp;
 * 'loop' the same, closed when it comes round to where it began. → { points: [[x, y, z]], vertices, closed }.
 */
export function edgeChain(E, index, mode = 'chain', o = {}) {
  const R = RULES.edges;
  const e0 = E.edges[index];
  if (!e0) return null;
  if (mode === 'edge') return { vertices: [e0[0], e0[1]], points: [E.verts[e0[0]], E.verts[e0[1]]], closed: false };
  const maxTurn = ((o.maxTurn ?? R.maxTurn) * Math.PI) / 180;
  const maxChain = o.maxChain ?? R.maxChain;
  const used = new Set([index]);
  const other = (k, v) => (E.edges[k][0] === v ? E.edges[k][1] : E.edges[k][0]);
  // walk from vertex v having come along edge k: the next straightest edge
  const walk = (from, v, stop) => {
    const out = [];
    let prev = from, cur = v;
    for (let n = 0; n < maxChain; n++) {
      const dir = unit(sub(E.verts[cur], E.verts[prev]));
      let best = null, bestTurn = Infinity;
      for (const k of E.adj[cur]) {
        if (used.has(k)) continue;
        const nx = other(k, cur);
        const turn = Math.acos(Math.max(-1, Math.min(1, dot(dir, unit(sub(E.verts[nx], E.verts[cur]))))));
        if (turn < bestTurn) (bestTurn = turn), (best = k);
      }
      if (best === null || bestTurn > maxTurn) break;
      used.add(best);
      const nx = other(best, cur);
      out.push(nx);
      prev = cur;
      cur = nx;
      if (nx === stop) break;
    }
    return out;
  };
  const [a, b] = e0;
  const fwd = walk(a, b, a);
  // (come round to its start: a loop)
  if (fwd.length && fwd[fwd.length - 1] === a) {
    const vertices = [a, b, ...fwd.slice(0, -1)];
    return { vertices, points: [...vertices, a].map((i) => E.verts[i]), closed: true };
  }
  const back = walk(b, a, b);
  const vertices = [...back.reverse(), a, b, ...fwd];
  return { vertices, points: vertices.map((i) => E.verts[i]), closed: false };
}

/* ---------------- hanging (FEAT-398) ---------------- */

/** One anchor: the free end's guide point `drop` m below it (the rules' by default). */
export function hangDropEnd(anchor, drop = RULES.hang.drop) {
  return [anchor[0], r4(anchor[1] - Math.max(0.05, +drop || RULES.hang.drop)), anchor[2]];
}

/** Points of a coil lying round `at` (its foot), `length` m of rope in turns of the rules' radius, rising a little a turn. */
function coilPoints(at, length, start = 0) {
  const H = RULES.hang;
  const r = H.coilRadius;
  const per = 2 * Math.PI * r;
  const n = Math.max(4, Math.ceil((length / per) * 12));
  const out = [];
  for (let k = 1; k <= n; k++) {
    const s = (length * k) / n;
    const a = start + s / r;
    const rise = (s / per) * H.coilRise;
    out.push([at[0] + r * Math.cos(a) - r, at[1] + rise, at[2] + r * Math.sin(a)]);
  }
  return out;
}

/**
 * A strand hanging between its pinned nodes (WP-CABLES3, FEAT-398): each span between two pinned nodes laid
 * in its catenary with the hang's slack (a share of its span; the rules' by default) or, one end pinned, the
 * rest hanging straight down from it to its free end's guide point (coiled at its foot with coil, when the
 * hang's length is longer than the drop). Nodes not pinned (a load, a free point) are placed along their span.
 * points: the nodes' points (the strand's frame); pinned: a flag each.
 * → { points (laid, many), length (m), s: [each node's distance along it] }.
 */
export function hangLayout(points, pinned, hang = {}) {
  const H = RULES.hang;
  const hg = normalizeHang(hang) ?? {};
  const slack = hg.slack ?? H.slack;
  const n = points.length;
  const pins = [];
  for (let i = 0; i < n; i++) if (pinned[i]) pins.push(i);
  const out = [points[0].slice()];
  const s = new Array(n).fill(0);
  let total = 0;
  const chordTo = (i0, i1) => {
    let c = 0;
    for (let i = i0 + 1; i <= i1; i++) c += len(sub(points[i], points[i - 1]));
    return c;
  };
  // (before the first pin and after the last: the free ends, hanging straight on along their nodes)
  const straight = (i0, i1) => {
    for (let i = i0 + 1; i <= i1; i++) {
      total += len(sub(points[i], points[i - 1]));
      s[i] = total;
      out.push(points[i].slice());
    }
  };
  if (!pins.length) {
    straight(0, n - 1);
    return { points: out, length: total, s };
  }
  // a free start: its nodes up to the first pin, in the order laid
  if (pins[0] > 0) straight(0, pins[0]);
  for (let k = 0; k + 1 < pins.length; k++) {
    const i0 = pins[k], i1 = pins[k + 1];
    const chord = chordTo(i0, i1);
    const span = len(sub(points[i1], points[i0]));
    const L = Math.max(span, chord) * (1 + slack);
    const cat = catenaryPoints(points[i0], points[i1], L, Math.max(4, H.points));
    for (let q = 1; q < cat.length; q++) out.push(cat[q].map(r4));
    // (the unpinned nodes between: at their share of the chord along the span)
    let acc = 0;
    for (let i = i0 + 1; i < i1; i++) {
      acc += len(sub(points[i], points[i - 1]));
      s[i] = total + (chord > 0 ? (acc / chord) * L : 0);
    }
    total += L;
    s[i1] = total;
  }
  const last = pins[pins.length - 1];
  if (last < n - 1) {
    // one end free: straight down to its guide; the length beyond it (hang.length) coiled at its foot or left on
    const before = total;
    straight(last, n - 1);
    const want = hg.length ? Math.max(0, hg.length - before) : 0;
    const extra = Math.max(0, want - (total - before));
    if (extra > 0) {
      if (hg.coil) {
        for (const q of coilPoints(points[n - 1], extra)) out.push(q.map(r4));
      }
      total += extra;
    }
  } else if (hg.length && hg.length > total) {
    // (both ends pinned and a length given: the extra spread over the spans is the solver's to take up)
    total = hg.length;
  }
  return { points: out, length: r4(total), s: s.map(r4) };
}

/* ---------------- along a cable (FEAT-407) ---------------- */

/**
 * The point of a polyline nearest p: { index (where a node would go in: before it), t (0..1 along the
 * whole), s (m along), point, distance, segment }, or null.
 */
export function nearestAlong(points, p) {
  if (!points?.length || points.length < 2) return null;
  let best = null;
  let acc = 0;
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push((acc += len(sub(points[i], points[i - 1]))));
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i], ab = sub(points[i + 1], a);
    const L2 = dot(ab, ab);
    const u = L2 > 1e-12 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / L2)) : 0;
    const q = add(a, mul(ab, u));
    const d = len(sub(p, q));
    if (!best || d < best.distance) best = { index: i + 1, u, s: cum[i] + Math.sqrt(L2) * u, point: q.map(r4), distance: d, segment: i };
  }
  best.t = acc > 0 ? best.s / acc : 0;
  return best;
}

/**
 * A node put into a path at the point nearest p (FEAT-407: a hook anywhere along a cable): on a node
 * already there (within eps m) that node is given back; else make(point) is put in between. pointOf(node)
 * reads a node's point. → { path (a new array), index, added (true when a node was put in) }.
 */
export function insertAt(path, p, pointOf, make, eps = 1e-3) {
  const pts = path.map(pointOf);
  const near = nearestAlong(pts, p);
  if (!near) return null;
  for (const i of [near.index - 1, near.index]) if (pts[i] && len(sub(pts[i], near.point)) <= eps) return { path: path.slice(), index: i, added: false };
  const out = path.slice();
  out.splice(near.index, 0, make(near.point));
  return { path: out, index: near.index, added: true };
}

/* ---------------- segments along an object (FEAT-404) ---------------- */

/** The pins holding the stretch from s0 to s1 m along a line (every `every` m between, the ends left to their nodes). */
export function segmentPins(points, s0, s1, every = RULES.segment.pinEvery) {
  const out = [];
  if (!(s1 > s0)) return out;
  const n = Math.max(1, Math.round((s1 - s0) / Math.max(0.02, every)));
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + len(sub(points[i], points[i - 1])));
  const at = (s) => {
    for (let i = 1; i < points.length; i++)
      if (s <= cum[i] + 1e-9) {
        const L = cum[i] - cum[i - 1];
        const u = L > 0 ? (s - cum[i - 1]) / L : 0;
        return points[i - 1].map((v, k) => r4(v + (points[i][k] - v) * u));
      }
    return points[points.length - 1].slice();
  };
  for (let k = 1; k < n; k++) {
    const s = s0 + ((s1 - s0) * k) / n;
    out.push({ s: r4(s), at: at(s) });
  }
  return out;
}
