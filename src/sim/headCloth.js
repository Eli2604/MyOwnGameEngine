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
 *   clothNodes(pos, n, P, keep, sides) → { rest (head-local), loose, n, side } from a mesh's head-local positions
 *   makeHeadCloth(nodes, o)          → the net C: { n, rest, loose, x, v, A (anchors), links, k, c, pull, stiffness }
 *   setStiffness(C, s)               × every spring
 *   stepHeadCloth(C, M, dt)          a frame: M the head-local → world matrix (16, column-major, as three.js's elements)
 *   nodeOffsets(C, out)              → each node's offset off the skull (head-local m)
 *   grabNode(C, p)                   the node nearest a world point (its index), or -1
 *   pullTo(C, i, p) / letGo(C)       the pull: the nodes round node i drawn to world point p / let go
 *   bindSkin(nodes, pos, n, P, keep, sides) → { idx, nodes (4 a vertex), w (4) } the vertices' nodes (a lip's its own lip's)
 *   skinOffsets(B, off, out)         → each bound vertex's offset (head-local m, 3 a vertex in B.idx's order)
 *   shakeAt(t, S)                    the shake's angle (rad) at t s into it (0 after it)
 *   teethKeepOut(pos, s, c, T)       → { c, r } the teeth's keep-out (WP-HEADCLOTH3): an upright elliptic cylinder round the
 *                                    dental arch from the teeth's head-local points [s, s + c) (T: a preset's teeth rules)
 *   setKeepOut(C, K, T)              the nodes near it (the lips', the cheeks') kept out of it: never deeper in than at rest
 *   lipSides(pos, n, L, line, keep)  → Int8Array (WP-HEADCLOTH4) each vertex's lip: 1 the upper, -1 the lower, 0 neither
 *                                    (L: a preset's lips rules; line: { y, corner, x } the mouth's line, L.line if none)
 *   mouthLineOf(pos, lm)             → { y, corner, x } the mouth's line from a mesh's landmarks (lipTop, lipBottom, cornerL, cornerR)
 *   setLips(C, L)                    (WP-HEADCLOTH4) the upper lip's nodes kept off the lower's (C from nodes with sides)
 *   setCollide(C, on)                the collisions (the lips, the teeth) on or off: the closest rung's alone (rules collide)
 *   collideAt(rung)                  whether a figure at that rung collides (rules collide.rung)
 *   normalizeHeadSkin(s)             → { stiffness } or null: the body's head skin (body.headSkin, WP-HEADCLOTH4)
 *   skinStiffOf(body)                → the stiffness × a body's head skin has (the rules' default without)
 *
 * Pure: no three.js.
 */
import RULES from '../files/rules/headCloth.json' with { type: 'json' };

export const HEAD_CLOTH = RULES;
const sm = (q) => (q >= 1 ? 0 : 1 - q * q);

/**
 * The body's head skin (WP-HEADCLOTH4, the user's answer 488: the skin's stiffness is the body's, not the looks'): its stiffness
 * (× every spring) within the rules' min .. max, 3 decimals; null when it says nothing (the default value, none, not a number).
 */
export function normalizeHeadSkin(s) {
  if (s == null) return null;
  const v = typeof s === 'number' ? s : typeof s === 'object' ? +s.stiffness : NaN;
  if (!Number.isFinite(v) || v <= 0) return null;
  const S = RULES.stiffness, k = +Math.min(S.max, Math.max(S.min, v)).toFixed(3);
  return k === S.value ? null : { stiffness: k };
}
/** The stiffness × of a body's head skin (body.headSkin; the rules' default without one). */
export const skinStiffOf = (B) => normalizeHeadSkin(B?.headSkin)?.stiffness ?? RULES.stiffness.value;
/** Whether a figure at this rung of the ladder keeps his skin off itself and his teeth (rules collide.rung; none: the closest). */
export const collideAt = (rung) => (rung ?? 0) <= (RULES.collide?.rung ?? 0);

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
 * vertices gathered on preset P's grid (cell m), a node at the mean of each cell's; sides (lipSides', WP-HEADCLOTH4): a cell's
 * upper-lip and lower-lip vertices gathered apart. → { n, rest, loose, cell, side (each node's lip, or null), cut }.
 */
export function clothNodes(pos, n, P, keep = null, sides = null) {
  const cell = P.cell, cells = new Map();
  for (let i = 0; i < n; i++) {
    if (keep && !keep(i)) continue;
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], sd = sides ? sides[i] : 0;
    // (WP-HEADCLOTH4: a cell of the upper lip and the lower gathered apart, a node each)
    const key = `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}${sd ? (sd > 0 ? 'u' : 'l') : ''}`;
    let c = cells.get(key);
    if (!c) cells.set(key, (c = [0, 0, 0, 0, sd]));
    c[0] += x, c[1] += y, c[2] += z, c[3]++;
  }
  const m = cells.size, rest = new Float32Array(m * 3), loose = new Float32Array(m), side = sides ? new Int8Array(m) : null;
  let j = 0;
  for (const c of cells.values()) {
    rest[j * 3] = c[0] / c[3], rest[j * 3 + 1] = c[1] / c[3], rest[j * 3 + 2] = c[2] / c[3];
    loose[j] = looseAt([rest[j * 3], rest[j * 3 + 1], rest[j * 3 + 2]], P);
    if (side) side[j] = c[4];
    j++;
  }
  return { n: m, rest, loose, cell, side, cut: !!(side && (P.lips?.cut ?? true)) };
}

/**
 * Each vertex's lip (WP-HEADCLOTH4): inside the lips' box (L.box, an ellipsoid, head-local m) 1 above the mouth's line (the
 * upper lip), -1 below it (the lower), 0 outside it (keep(i) false: 0). line: { y (its middle's height), corner (its corners'),
 * x (the corners' half width) }: a parabola between them, flat past the corners; none: L.line.
 */
export function lipSides(pos, n, L, line = null, keep = null) {
  const out = new Int8Array(n);
  if (!L?.box) return out;
  const B = L.box, Ln = line ?? L.line, xc = Math.max(1e-4, Math.abs(Ln.x));
  for (let i = 0; i < n; i++) {
    if (keep && !keep(i)) continue;
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    if (((x - B.c[0]) / B.r[0]) ** 2 + ((y - B.c[1]) / B.r[1]) ** 2 + ((z - B.c[2]) / B.r[2]) ** 2 >= 1) continue;
    const my = Ln.y + (Ln.corner - Ln.y) * Math.min(1, (x / xc) ** 2);
    out[i] = y >= my ? 1 : -1;
  }
  return out;
}
/** The mouth's line from a mesh's head-local positions and its landmarks' indices (lipTop, lipBottom, cornerL, cornerR); null without them. */
export function mouthLineOf(pos, lm) {
  if (!pos || !lm) return null;
  const at = (i, k) => pos[i * 3 + k];
  const ok = ['lipTop', 'lipBottom', 'cornerL', 'cornerR'].every((k) => Number.isInteger(lm[k]) && lm[k] >= 0 && lm[k] * 3 + 2 < pos.length);
  if (!ok) return null;
  return {
    y: (at(lm.lipTop, 1) + at(lm.lipBottom, 1)) / 2,
    corner: (at(lm.cornerL, 1) + at(lm.cornerR, 1)) / 2,
    x: Math.max(1e-3, Math.abs(at(lm.cornerL, 0) - at(lm.cornerR, 0)) / 2),
  };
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
      // (WP-HEADCLOTH4: no stretch from the upper lip to the lower)
      if (nodes.cut && nodes.side[i] && nodes.side[j] && nodes.side[i] !== nodes.side[j]) return;
      const L = Math.hypot(rest[j * 3] - rest[i * 3], rest[j * 3 + 1] - rest[i * 3 + 1], rest[j * 3 + 2] - rest[i * 3 + 2]);
      if (L <= reach && L > 1e-6) links.push(i, j, L);
    });
  const C = {
    n, rest, loose: nodes.loose, cell, sim, pullR: pull, side: nodes.side ?? null, collide: true, collided: 0, lips: null,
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
  // (WP-HEADCLOTH4: the collisions, the lips' and the teeth's, at the closest rung only: C.collide)
  const I = C.collide && (C.keep?.nodes.length || C.lips?.u.length) ? inv3(M, C._IK ??= new Float64Array(9)) : null;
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
    // (WP-HEADCLOTH4: the upper lip kept off the lower; WP-HEADCLOTH3: the lips and cheeks kept off the teeth, last)
    if (I) {
      if (C.lips?.u.length) for (let k = 0; k < C.lips.it; k++) lipsApart(C, M, I);
      if (C.keep?.nodes.length) keepOut(C, M, I);
      C.collided++;
    }
  }
  C.M.set(M);
  C.t += dt;
  return C;
}

/**
 * The teeth's keep-out (WP-HEADCLOTH3) from their head-local points [s, s + c) of pos: an upright elliptic cylinder whose
 * front half wraps the dental arch: its middle at the teeth's back (the last molars' z) and their mid-height, its half-axes
 * the arch's half width (x), half height (y) and depth (z), each padded by T.pad (m: the enamel's thickness under the lip's
 * inner skin). None (null) without points. → { c: [x, y, z], r: [x, y, z] }.
 */
export function teethKeepOut(pos, s, c, T) {
  if (!pos || !(c > 0)) return null;
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = s; i < s + c; i++) for (let k = 0; k < 3; k++) {
    const v = pos[i * 3 + k];
    if (v < mn[k]) mn[k] = v;
    if (v > mx[k]) mx[k] = v;
  }
  const p = T?.pad ?? [0, 0, 0];
  return { c: [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, mn[2]], r: [(mx[0] - mn[0]) / 2 + p[0], (mx[1] - mn[1]) / 2 + p[1], mx[2] - mn[2] + p[2]] };
}

/**
 * The nodes kept off the teeth (WP-HEADCLOTH3): K the keep-out (teethKeepOut's, head-local; null: none), T a preset's teeth
 * rules: the nodes at least T.minLoose loose (the lips', the cheeks': the skull's tight skin is never pulled in) whose rest
 * is within the cylinder's height and within (1 + T.reach) of its radius, each never deeper in than at rest (q, its squared
 * elliptic radius in x and z, at least min(1, its rest's)). stepHeadCloth puts them back out each substep: a few dozen
 * nodes, nothing else.
 */
export function setKeepOut(C, K, T = {}) {
  C.keep = null;
  if (!K) return C;
  const r = C.rest, nodes = [], q = [], reach = (1 + (T.reach ?? 0.5)) ** 2, minL = T.minLoose ?? 0;
  for (let i = 0; i < C.n; i++) {
    if (C.loose[i] < minL) continue;
    const x = r[i * 3], y = r[i * 3 + 1], z = r[i * 3 + 2];
    if (Math.abs(y - K.c[1]) > K.r[1] || z < K.c[2]) continue;
    const qq = ((x - K.c[0]) / K.r[0]) ** 2 + ((z - K.c[2]) / K.r[2]) ** 2;
    if (qq > reach) continue;
    nodes.push(i), q.push(Math.min(1, qq));
  }
  C.keep = { c: K.c.slice(), r: K.r.slice(), nodes: Int32Array.from(nodes), q: Float32Array.from(q), pushed: 0 };
  return C;
}

/** (stepHeadCloth's) the keep-out's nodes put back out of the teeth (head-local, through M's inverse I and back by M). */
function keepOut(C, M, I) {
  const K = C.keep, x = C.x, v = C.v, A = C.A, r = C.rest, c = K.c, R = K.r;
  for (let q = 0; q < K.nodes.length; q++) {
    const i = K.nodes[q], o = i * 3;
    const dx = x[o] - A[o], dy = x[o + 1] - A[o + 1], dz = x[o + 2] - A[o + 2];
    // (where it is now in the head's frame: its rest + its offset)
    const px = r[o] + I[0] * dx + I[3] * dy + I[6] * dz, py = r[o + 1] + I[1] * dx + I[4] * dy + I[7] * dz, pz = r[o + 2] + I[2] * dx + I[5] * dy + I[8] * dz;
    if (Math.abs(py - c[1]) > R[1] || pz < c[2]) continue;
    const ex = (px - c[0]) / R[0], ez = (pz - c[2]) / R[2], qq = ex * ex + ez * ez;
    if (qq >= K.q[q] || qq < 1e-8) continue;
    const f = Math.sqrt(K.q[q] / qq) - 1, ux = (px - c[0]) * f, uz = (pz - c[2]) * f;
    // (the push in the world: M's columns)
    const wx = M[0] * ux + M[8] * uz, wy = M[1] * ux + M[9] * uz, wz = M[2] * ux + M[10] * uz;
    x[o] += wx, x[o + 1] += wy, x[o + 2] += wz;
    // (its speed into the teeth taken off)
    const l = Math.hypot(wx, wy, wz) || 1, nx = wx / l, ny = wy / l, nz = wz / l, vn = v[o] * nx + v[o + 1] * ny + v[o + 2] * nz;
    if (vn < 0) (v[o] -= vn * nx), (v[o + 1] -= vn * ny), (v[o + 2] -= vn * nz);
    K.pushed++;
  }
}

/** The collisions (the lips', the teeth's) on or off (WP-HEADCLOTH4: the closest rung's alone, rules collide; off: no work at all). */
export function setCollide(C, on) {
  C.collide = !!on;
  return C;
}

/**
 * The upper lip kept off the lower (WP-HEADCLOTH4; C from nodes with sides: clothNodes' with lipSides'): each upper node paired
 * with the lower nodes within L.reach × cell of it across (x, z) at rest, kept at least L.squash × its height over each at rest
 * above it. stepHeadCloth puts them apart each substep at the collide rung: a few dozen pairs, nothing else.
 */
export function setLips(C, L = {}) {
  C.lips = null;
  if (!C.side || !L) return C;
  const r = C.rest, reach = (L.reach ?? 1.2) * C.cell, sq = L.squash ?? 0.8, u = [], l = [], g = [];
  for (let i = 0; i < C.n; i++) {
    if (C.side[i] <= 0) continue;
    for (let j = 0; j < C.n; j++) {
      if (C.side[j] >= 0) continue;
      const dy = r[i * 3 + 1] - r[j * 3 + 1];
      if (dy <= 0 || Math.hypot(r[i * 3] - r[j * 3], r[i * 3 + 2] - r[j * 3 + 2]) > reach) continue;
      u.push(i), l.push(j), g.push(dy * sq);
    }
  }
  C.lips = { u: Int32Array.from(u), l: Int32Array.from(l), g: Float32Array.from(g), reach, it: Math.max(1, Math.min(8, L.iterations ?? 2)), pushed: 0 };
  return C;
}

/** (stepHeadCloth's) the lips' pairs put apart (head-local through M's inverse I, the push back by M's y column). */
function lipsApart(C, M, I) {
  const P = C.lips, x = C.x, v = C.v, A = C.A, r = C.rest, R2 = P.reach * P.reach;
  const sc = Math.hypot(M[4], M[5], M[6]) || 1, ux = M[4] / sc, uy = M[5] / sc, uz = M[6] / sc;
  const loc = (o, k) => r[o + k] + I[k] * (x[o] - A[o]) + I[3 + k] * (x[o + 1] - A[o + 1]) + I[6 + k] * (x[o + 2] - A[o + 2]);
  for (let q = 0; q < P.u.length; q++) {
    const a = P.u[q] * 3, b = P.l[q] * 3;
    const ax = loc(a, 0), ay = loc(a, 1), az = loc(a, 2), bx = loc(b, 0), by = loc(b, 1), bz = loc(b, 2);
    if ((ax - bx) ** 2 + (az - bz) ** 2 > R2) continue;
    const short = P.g[q] - (ay - by);
    if (!(short > 0)) continue;
    // (half each, along the head's up in the world: the upper up, the lower down)
    const h = 0.5 * short * sc, wx = ux * h, wy = uy * h, wz = uz * h;
    x[a] += wx, x[a + 1] += wy, x[a + 2] += wz;
    x[b] -= wx, x[b + 1] -= wy, x[b + 2] -= wz;
    // (their speed toward each other taken off)
    const vr = (v[a] - v[b]) * ux + (v[a + 1] - v[b + 1]) * uy + (v[a + 2] - v[b + 2]) * uz;
    if (vr < 0) {
      const d = 0.5 * vr;
      v[a] -= d * ux, v[a + 1] -= d * uy, v[a + 2] -= d * uz;
      v[b] += d * ux, v[b + 1] += d * uy, v[b + 2] += d * uz;
    }
    P.pushed++;
  }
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
      // (WP-HEADCLOTH4: one lip taken, not the other)
      if (C.side && C.side[i] && C.side[j] && C.side[i] !== C.side[j]) continue;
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
export function bindSkin(nodes, pos, n, P, keep = null, sides = null) {
  const h = nodes.cell, G = gridOf(nodes.rest, nodes.n, h), R = P.radius * h, sg = P.sigma * h, r = nodes.rest;
  const idx = [], nd = [], wt = [], best = [];
  for (let i = 0; i < n; i++) {
    if (keep && !keep(i)) continue;
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    best.length = 0;
    const sd = sides && nodes.side ? sides[i] : 0;
    near(G, h, x, y, z, R, (j) => {
      // (WP-HEADCLOTH4: a lip's vertex moved by its own lip's nodes, never the other's)
      if (sd && nodes.side[j] && nodes.side[j] !== sd) return;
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
