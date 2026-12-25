/**
 * The head's soft skin as cloth (FEAT-377, WP-HEADCLOTH; the numbers: src/files/rules/headCloth.json).
 *
 * The skin over the skull is a net of nodes: the head's vertices gathered on a grid (each node at the mean of its cell's,
 * clothNodes), each node held to its place on the skull by a spring whose stiffness is how loose the skin is there
 * (looseAt: tight over the skull, loose in the cheeks, jowls, lips and the neck's folds; held fast at the pins) and to
 * its neighbours by the skin's stretch (a cloth's springs). The nodes live in the world: the skull's place for each
 * (its anchor) is the head's matrix this frame, so a head that turns leaves the loose skin behind, it swings past and
 * settles (lag and overshoot: a damping ratio under one where it is loose). Gravity is felt as it turns from upright
 * (the head modelled upright hangs as modelled). A pull (the mouse) draws the nodes round a point to where it is
 * dragged; let go they spring back by their stiffness.
 *
 * A vertex moves by its nearest nodes (bindSkin: up to four, a gaussian of their distance, the weights summing to one:
 * the skin moved whole moves its vertices whole). The offsets are in the head's own frame (head-local m), for the
 * caller to put on its mesh (operator/headClothFig.js: the ICT head's own copy, a dog's head).
 *
 *   HEAD_CLOTH                       the rules
 *   looseAt(p, P)                    the looseness (0..1) at a head-local point for a preset P (rules presets.<id>)
 *   clothNodes(pos, n, P, keep)      → { rest (head-local), loose, n } from a mesh's head-local positions
 *   makeHeadCloth(nodes, o)          → the net C: { n, rest, loose, x, v, A (anchors), links, k, c, pull, stiffness }
 *   setStiffness(C, s)               × every spring
 *   stepHeadCloth(C, M, dt)          a frame: M the head-local → world matrix (16, column-major, as three.js's elements)
 *   nodeOffsets(C, out)              → each node's offset off the skull (head-local m)
 *   grabNode(C, p)                   the node nearest a world point (its index), or -1
 *   pullTo(C, i, p) / letGo(C)       the pull: the nodes round node i drawn to world point p / let go
 *   bindSkin(nodes, pos, n, P, keep) → { idx, nodes (4 a vertex), w (4) } the vertices' nodes
 *   skinOffsets(B, off, out)         → each bound vertex's offset (head-local m, 3 a vertex in B.idx's order)
 *   shakeAt(t, S)                    the shake's angle (rad) at t s into it (0 after it)
 *
 * Pure: no three.js.
 */
import RULES from '../files/rules/headCloth.json' with { type: 'json' };

export const HEAD_CLOTH = RULES;
const sm = (q) => (q >= 1 ? 0 : 1 - q * q);

/** The regions of a preset with their mirrors laid out (each { c, r, loose }). */
function expand(list = []) {
  const out = [];
  for (const g of list) {
    out.push(g);
    if (g.mirror && g.c[0] !== 0) out.push({ ...g, c: [-g.c[0], g.c[1], g.c[2]], mirror: false });
  }
  return out;
}
const regionsOf = (P) => (P._reg ??= { regions: expand(P.regions), pins: expand(P.pins) });
const qOf = (g, p) => ((p[0] - g.c[0]) / g.r[0]) ** 2 + ((p[1] - g.c[1]) / g.r[1]) ** 2 + ((p[2] - g.c[2]) / g.r[2]) ** 2;

/** The looseness (0 tight .. 1 loosest) at a head-local point p for preset P. */
export function looseAt(p, P) {
  const { regions, pins } = regionsOf(P);
  let l = P.base ?? 0;
  for (const g of regions) l = Math.max(l, (g.loose ?? 1) * sm(qOf(g, p)));
  for (const g of pins) l *= 1 - sm(qOf(g, p));
  return Math.min(1, Math.max(0, l));
}

/**
 * The nodes from a mesh's head-local positions (pos, n vertices; keep(i): which of them are skin, all if none): the
 * vertices gathered on preset P's grid (cell m), a node at the mean of each cell's. → { n, rest, loose, cell }.
 */
export function clothNodes(pos, n, P, keep = null) {
  const cell = P.cell, cells = new Map();
  for (let i = 0; i < n; i++) {
    if (keep && !keep(i)) continue;
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const key = `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
    let c = cells.get(key);
    if (!c) cells.set(key, (c = [0, 0, 0, 0]));
    c[0] += x, c[1] += y, c[2] += z, c[3]++;
  }
  const m = cells.size, rest = new Float32Array(m * 3), loose = new Float32Array(m);
  let j = 0;
  for (const c of cells.values()) {
    rest[j * 3] = c[0] / c[3], rest[j * 3 + 1] = c[1] / c[3], rest[j * 3 + 2] = c[2] / c[3];
    loose[j] = looseAt([rest[j * 3], rest[j * 3 + 1], rest[j * 3 + 2]], P);
    j++;
  }
  return { n: m, rest, loose, cell };
}

/** Points on a grid of cell h: the cell's key → the indices in it (for the nearest-neighbour look-ups). */
function gridOf(P, n, h) {
  const G = new Map();
  for (let i = 0; i < n; i++) {
    const k = `${Math.floor(P[i * 3] / h)},${Math.floor(P[i * 3 + 1] / h)},${Math.floor(P[i * 3 + 2] / h)}`;
    let a = G.get(k);
    if (!a) G.set(k, (a = []));
    a.push(i);
  }
  return G;
}
function near(G, h, x, y, z, r, fn) {
  const R = Math.ceil(r / h), cx = Math.floor(x / h), cy = Math.floor(y / h), cz = Math.floor(z / h);
  for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) for (let c = -R; c <= R; c++) {
    const L = G.get(`${cx + a},${cy + b},${cz + c}`);
    if (L) for (const i of L) fn(i);
  }
}

/**
 * The net from clothNodes' nodes. o: { sim (rules sim), pull (rules pull), stiffness (× the springs; rules stiffness.value) }.
 */
export function makeHeadCloth(nodes, { sim = RULES.sim, pull = RULES.pull, stiffness = RULES.stiffness.value } = {}) {
  const n = nodes.n, rest = nodes.rest, cell = nodes.cell;
  const G = gridOf(rest, n, cell), reach = sim.reach * cell, links = [];
  for (let i = 0; i < n; i++)
    near(G, cell, rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2], reach, (j) => {
      if (j <= i) return;
      const L = Math.hypot(rest[j * 3] - rest[i * 3], rest[j * 3 + 1] - rest[i * 3 + 1], rest[j * 3 + 2] - rest[i * 3 + 2]);
      if (L <= reach && L > 1e-6) links.push(i, j, L);
    });
  const C = {
    n, rest, loose: nodes.loose, cell, sim, pullR: pull,
    links: Float32Array.from(links), x: new Float32Array(n * 3), v: new Float32Array(n * 3), A: new Float32Array(n * 3), A0: new Float32Array(n * 3),
    k: new Float32Array(n), c: new Float32Array(n), M: new Float64Array(16), has: false, pull: null, stiffness: 1, t: 0,
  };
  setStiffness(C, stiffness);
  return C;
}

/** × every spring (the skull's and the stretch's): s from the rules' stiffness min .. max. */
export function setStiffness(C, s = 1) {
  C.stiffness = Math.max(1e-3, +s || 1);
  const S = C.sim;
  for (let i = 0; i < C.n; i++) {
    const l = C.loose[i];
    // (between tight and loose on a log scale: the frequency halves evenly as the skin loosens)
    const k = Math.exp(Math.log(S.tight) + (Math.log(S.loose) - Math.log(S.tight)) * l) * C.stiffness;
    const z = S.zetaTight + (S.zetaLoose - S.zetaTight) * l;
    C.k[i] = k;
    C.c[i] = 2 * z * Math.sqrt(k);
  }
  return C;
}

/** The anchors (the skull's places) for matrix M into A. */
function anchors(C, M, A) {
  const r = C.rest;
  for (let i = 0; i < C.n; i++) {
    const x = r[i * 3], y = r[i * 3 + 1], z = r[i * 3 + 2];
    A[i * 3] = M[0] * x + M[4] * y + M[8] * z + M[12];
    A[i * 3 + 1] = M[1] * x + M[5] * y + M[9] * z + M[13];
    A[i * 3 + 2] = M[2] * x + M[6] * y + M[10] * z + M[14];
  }
}

/** The net put back on the skull (at rest) for matrix M. */
export function resetHeadCloth(C, M) {
  C.M.set(M);
  anchors(C, M, C.A);
  C.x.set(C.A);
  C.A0.set(C.A);
  C.v.fill(0);
  C.has = true;
  return C;
}

/**
 * A frame of dt s: M the head-local → world matrix now (16 numbers, column-major). The anchors go from last frame's to
 * this one's over the substeps (the head's own motion smooth within the frame); each node pulled to its anchor (its
 * damping against the anchor's own velocity: a head turning steadily drags nothing), along its links, by the pull,
 * and by gravity's turn from upright.
 */
export function stepHeadCloth(C, M, dt) {
  if (!C.has) return resetHeadCloth(C, M), C;
  if (!(dt > 0)) return C;
  const S = C.sim, n = C.n, x = C.x, v = C.v, A0 = C.A0, A1 = C.A, k = C.k, c = C.c, L = C.links;
  A0.set(A1);
  anchors(C, M, A1);
  // (a teleport: no swing of it)
  for (let i = 0; i < n; i += 7) if (Math.abs(A1[i * 3] - A0[i * 3]) + Math.abs(A1[i * 3 + 1] - A0[i * 3 + 1]) + Math.abs(A1[i * 3 + 2] - A0[i * 3 + 2]) > S.jump) return resetHeadCloth(C, M), C;
  // the head's scale (its matrix's columns) and gravity's turn: g × (the head's up now − the world's up), the share felt, × each node's looseness
  const sc = Math.hypot(M[4], M[5], M[6]) || 1;
  const gx = 9.81 * S.gravity * (M[4] / sc), gy = 9.81 * S.gravity * (M[5] / sc - 1), gz = 9.81 * S.gravity * (M[6] / sc);
  const steps = Math.max(1, Math.min(40, Math.ceil(Math.min(dt, 0.1) / S.substep)));
  const h = Math.min(dt, 0.1) / steps, inv = 1 / Math.min(dt, 0.1);
  const ks = S.stretch * C.stiffness, P = C.pull, F = (C._F ??= new Float32Array(n * 3));
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    F.fill(0);
    // the skin's stretch between neighbours
    for (let e = 0; e < L.length; e += 3) {
      const i = L[e], j = L[e + 1], l0 = L[e + 2] * sc;
      const dx = x[j * 3] - x[i * 3], dy = x[j * 3 + 1] - x[i * 3 + 1], dz = x[j * 3 + 2] - x[i * 3 + 2];
      const d = Math.hypot(dx, dy, dz);
      if (d < 1e-9) continue;
      const f = (ks * (d - l0)) / d;
      F[i * 3] += f * dx, F[i * 3 + 1] += f * dy, F[i * 3 + 2] += f * dz;
      F[j * 3] -= f * dx, F[j * 3 + 1] -= f * dy, F[j * 3 + 2] -= f * dz;
    }
    // the pull: each node of the patch to the point moved by its own place's difference from the grabbed node's
    if (P) for (let q = 0; q < P.nodes.length; q++) {
      const j = P.nodes[q], w = P.w[q] * P.k;
      for (let a = 0; a < 3; a++) {
        const aj = A0[j * 3 + a] + (A1[j * 3 + a] - A0[j * 3 + a]) * t, ai = A0[P.i * 3 + a] + (A1[P.i * 3 + a] - A0[P.i * 3 + a]) * t;
        F[j * 3 + a] += w * (P.to[a] + (aj - ai) - x[j * 3 + a]);
      }
    }
    // (the skull's spring and its damping implicit, a node's own: stable however stiff the skin is held; the stretch explicit)
    for (let i = 0; i < n; i++) {
      const den = 1 / (1 + h * c[i] + h * h * k[i]);
      for (let a = 0; a < 3; a++) {
        const o = i * 3 + a, an = A0[o] + (A1[o] - A0[o]) * t, va = (A1[o] - A0[o]) * inv;
        const g = a === 0 ? gx : a === 1 ? gy : gz;
        v[o] = (v[o] + h * (k[i] * (an - x[o]) + c[i] * va + F[o] + g * C.loose[i])) * den;
        x[o] += v[o] * h;
      }
    }
    // (never further from the skull than the pull's max: skin, not a rubber sheet)
    const mx = C.pullR.max * sc;
    for (let i = 0; i < n; i++) {
      const o = i * 3, an0 = A1[o], an1 = A1[o + 1], an2 = A1[o + 2];
      const dx = x[o] - an0, dy = x[o + 1] - an1, dz = x[o + 2] - an2, d = Math.hypot(dx, dy, dz);
      if (d > mx) {
        const f = mx / d;
        x[o] = an0 + dx * f, x[o + 1] = an1 + dy * f, x[o + 2] = an2 + dz * f;
      }
    }
  }
  C.M.set(M);
  C.t += dt;
  return C;
}

/** M's 3×3 inverse (column-major 9) for the offsets back into the head's frame. */
function inv3(M, out = new Float64Array(9)) {
  const a = M[0], b = M[4], c = M[8], d = M[1], e = M[5], f = M[9], g = M[2], h = M[6], i = M[10];
  const A = e * i - f * h, B = -(d * i - f * g), Cc = d * h - e * g, det = a * A + b * B + c * Cc || 1e-12;
  out[0] = A / det, out[3] = -(b * i - c * h) / det, out[6] = (b * f - c * e) / det;
  out[1] = B / det, out[4] = (a * i - c * g) / det, out[7] = -(a * f - c * d) / det;
  out[2] = Cc / det, out[5] = -(a * h - b * g) / det, out[8] = (a * e - b * d) / det;
  return out;
}

/** Each node's offset off its place on the skull, in the head's frame (head-local m; 3 a node). */
export function nodeOffsets(C, out = new Float32Array(C.n * 3)) {
  if (!C.has) return out.fill(0);
  const I = inv3(C.M, C._I ??= new Float64Array(9)), x = C.x, A = C.A;
  for (let i = 0; i < C.n; i++) {
    const dx = x[i * 3] - A[i * 3], dy = x[i * 3 + 1] - A[i * 3 + 1], dz = x[i * 3 + 2] - A[i * 3 + 2];
    // (I column-major: out = I · d)
    out[i * 3] = I[0] * dx + I[3] * dy + I[6] * dz;
    out[i * 3 + 1] = I[1] * dx + I[4] * dy + I[7] * dz;
    out[i * 3 + 2] = I[2] * dx + I[5] * dy + I[8] * dz;
  }
  return out;
}

/** The node nearest world point p (where the skin is now), or -1. */
export function grabNode(C, p) {
  let best = -1, bd = Infinity;
  const x = C.has ? C.x : C.rest;
  for (let i = 0; i < C.n; i++) {
    const d = (x[i * 3] - p[0]) ** 2 + (x[i * 3 + 1] - p[1]) ** 2 + (x[i * 3 + 2] - p[2]) ** 2;
    if (d < bd) (bd = d), (best = i);
  }
  return best;
}

/** The pull: node i and those round it (the rules' radius, at rest) drawn to world point p (kept; call again as it moves). */
export function pullTo(C, i, p) {
  if (i < 0 || i >= C.n) return letGo(C);
  if (!C.pull || C.pull.i !== i) {
    const R = C.pullR, r = C.rest, nodes = [], w = [];
    for (let j = 0; j < C.n; j++) {
      const d = Math.hypot(r[j * 3] - r[i * 3], r[j * 3 + 1] - r[i * 3 + 1], r[j * 3 + 2] - r[i * 3 + 2]);
      if (d <= R.radius * 2) nodes.push(j), w.push(Math.exp(-((d / R.radius) ** 2)));
    }
    C.pull = { i, nodes: Int32Array.from(nodes), w: Float32Array.from(w), k: R.k, to: [0, 0, 0] };
  }
  C.pull.to[0] = p[0], C.pull.to[1] = p[1], C.pull.to[2] = p[2];
  return C.pull;
}
export function letGo(C) {
  C.pull = null;
  return null;
}

/**
 * Each vertex's nodes (pos: head-local, n vertices; keep(i) which move): up to four within P.radius × cell, weighted by
 * a gaussian of P.sigma × cell and summing to one. → { idx (the vertices bound), nodes (4 each, -1 none), w (4 each), count }.
 */
export function bindSkin(nodes, pos, n, P, keep = null) {
  const h = nodes.cell, G = gridOf(nodes.rest, nodes.n, h), R = P.radius * h, sg = P.sigma * h, r = nodes.rest;
  const idx = [], nd = [], wt = [], best = [];
  for (let i = 0; i < n; i++) {
    if (keep && !keep(i)) continue;
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    best.length = 0;
    near(G, h, x, y, z, R, (j) => {
      const d2 = (r[j * 3] - x) ** 2 + (r[j * 3 + 1] - y) ** 2 + (r[j * 3 + 2] - z) ** 2;
      if (d2 <= R * R) best.push([d2, j]);
    });
    if (!best.length) continue;
    best.sort((a, b) => a[0] - b[0]);
    const m = Math.min(4, best.length);
    let s = 0;
    const w4 = [0, 0, 0, 0], n4 = [-1, -1, -1, -1];
    for (let q = 0; q < m; q++) (w4[q] = Math.exp(-best[q][0] / (sg * sg))), (n4[q] = best[q][1]), (s += w4[q]);
    if (!(s > 1e-12)) continue;
    idx.push(i);
    for (let q = 0; q < 4; q++) nd.push(n4[q]), wt.push(w4[q] / s);
  }
  return { idx: Uint32Array.from(idx), nodes: Int32Array.from(nd), w: Float32Array.from(wt), count: idx.length };
}

/** Each bound vertex's offset (head-local m) from the nodes' (nodeOffsets'). → out (3 a bound vertex, B.idx's order). */
export function skinOffsets(B, off, out = new Float32Array(B.count * 3)) {
  const N = B.nodes, W = B.w;
  for (let v = 0; v < B.count; v++) {
    let x = 0, y = 0, z = 0;
    for (let q = 0; q < 4; q++) {
      const j = N[v * 4 + q];
      if (j < 0) break;
      const w = W[v * 4 + q];
      x += w * off[j * 3], y += w * off[j * 3 + 1], z += w * off[j * 3 + 2];
    }
    out[v * 3] = x, out[v * 3 + 1] = y, out[v * 3 + 2] = z;
  }
  return out;
}

/** The shake's angle (rad) t s into it (S: a preset's shake { amp, freq, time }): eased in and out over its time, 0 after. */
export function shakeAt(t, S) {
  if (!(t >= 0) || t > S.time) return 0;
  return S.amp * Math.sin(Math.PI * (t / S.time)) * Math.sin(2 * Math.PI * S.freq * t);
}
