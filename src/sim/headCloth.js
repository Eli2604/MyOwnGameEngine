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
 *   setKeepOut(C, K, T)              the nodes near it (the lips', the cheeks') kept out of it: never deeper in than at rest;
 *                                    K { c, r, upper, lower } (WP-TEETHJAW): the upper row's and the lower's apart
 *   teethRowsKeepOut(pos, teeth, row, T) → teethKeepOut's with { upper, lower, rows } (WP-TEETHJAW): the rows apart
 *   jawFit(pos, rows, shapes, nodes) → { A, d } (WP-TEETHJAW) the jaw's shapes: the lower teeth's affine move, the nodes' moves
 *   setJaw(C, J, T) / jawPose(C, w)  the jaw on the cloth / its pose this frame (the shapes' weights): the lower row's keep-out
 *                                    carried by its matrix, at the collide rung only; jawDelta(C, i) a node's move by it
 *   lipSides(pos, n, L, line, keep)  → Int8Array (WP-HEADCLOTH4) each vertex's lip: 1 the upper, -1 the lower, 0 neither
 *                                    (L: a preset's lips rules; line: { y, corner, x } the mouth's line, L.line if none)
 *   mouthLineOf(pos, lm)             → { y, corner, x } the mouth's line from a mesh's landmarks (lipTop, lipBottom, cornerL, cornerR)
 *   setLips(C, L)                    (WP-HEADCLOTH4) the upper lip's nodes kept off the lower's (C from nodes with sides)
 *   nodeNormals(pos, tri, nodes)     → Float32Array (WP-SKINCOLLIDE) each node's skin normal at rest (its vertices' triangles')
 *   eyeKeepOut(pos, s, c, pad)       → { c, r } (WP-SKINCOLLIDE) an eyeball's sphere from its head-local points [s, s + c)
 *   setSelf(C, S, { normals, eyes }) (WP-SKINCOLLIDE) the skin kept off itself in the regions that can meet (S: a preset's
 *                                    self rules): a cheek over the nose, the lids over each other and the eyes, the chin and
 *                                    jaw over the neck, the ears against the head; a spatial hash of those nodes each substep
 *   setCollide(C, on)                the collisions (the lips, the skin's self, the eyes, the teeth) on or off: the closest rung's alone (rules collide)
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
 * upper-lip and lower-lip vertices gathered apart. → { n, rest, loose, cell, side (each node's lip, or null), cut, of (each
 * vertex's node, -1 none: jawFit's, WP-TEETHJAW) }.
 */
export function clothNodes(pos, n, P, keep = null, sides = null) {
  const cell = P.cell, cells = new Map(), of = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    if (keep && !keep(i)) continue;
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], sd = sides ? sides[i] : 0;
    // (WP-HEADCLOTH4: a cell of the upper lip and the lower gathered apart, a node each)
    const key = `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}${sd ? (sd > 0 ? 'u' : 'l') : ''}`;
    let c = cells.get(key);
    if (!c) cells.set(key, (c = [0, 0, 0, 0, sd, cells.size]));
    c[0] += x, c[1] += y, c[2] += z, c[3]++;
    of[i] = c[5];
  }
  const m = cells.size, rest = new Float32Array(m * 3), loose = new Float32Array(m), side = sides ? new Int8Array(m) : null;
  let j = 0;
  for (const c of cells.values()) {
    rest[j * 3] = c[0] / c[3], rest[j * 3 + 1] = c[1] / c[3], rest[j * 3 + 2] = c[2] / c[3];
    loose[j] = looseAt([rest[j * 3], rest[j * 3 + 1], rest[j * 3 + 2]], P);
    if (side) side[j] = c[4];
    j++;
  }
  return { n: m, rest, loose, cell, side, cut: !!(side && (P.lips?.cut ?? true)), of };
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
    n, rest, loose: nodes.loose, cell, sim, pullR: pull, side: nodes.side ?? null, collide: true, collided: 0, lips: null, keep: null, jaw: null, self: null,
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
  // (WP-HEADCLOTH4: the collisions, the lips' and the teeth's, at the closest rung only: C.collide; WP-SKINCOLLIDE: the skin's self and the eyes)
  const I = C.collide && (C.keep?.nodes.length || C.lips?.u.length || C.self?.nodes.length) ? inv3(M, C._IK ??= new Float64Array(9)) : null;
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
    // (WP-HEADCLOTH4: the upper lip kept off the lower; WP-SKINCOLLIDE: the skin off itself in its regions, then off the
    // eyeballs; WP-HEADCLOTH3: the lips and cheeks kept off the teeth, last)
    if (I) {
      if (C.lips?.u.length) for (let k = 0; k < C.lips.it; k++) lipsApart(C, M, I);
      if (C.self?.nodes.length) selfApart(C, M, I, sc);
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
  return keepOfRanges(pos, [[s, s + c]], T);
}
/** (teethKeepOut's) the keep-out round the points of ranges ([[s, e), ...]). */
function keepOfRanges(pos, ranges, T) {
  if (!pos || !ranges.some(([s, e]) => e > s)) return null;
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const [s, e] of ranges) for (let i = s; i < e; i++) for (let k = 0; k < 3; k++) {
    const v = pos[i * 3 + k];
    if (v < mn[k]) mn[k] = v;
    if (v > mx[k]) mx[k] = v;
  }
  const p = T?.pad ?? [0, 0, 0];
  return { c: [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, mn[2]], r: [(mx[0] - mn[0]) / 2 + p[0], (mx[1] - mn[1]) / 2 + p[1], mx[2] - mn[2] + p[2]] };
}

/**
 * The teeth's keep-out with the rows apart (WP-TEETHJAW): teeth a mesh's teeth ([{ s, c, row }]: the ICT head's D.teeth), row
 * the lower row's number (rules teeth.jaw.row). → { c, r (the whole set's: the nodes are chosen by it, as teethKeepOut's), upper,
 * lower (teethKeepOut's of each row), rows (the lower row's ranges: jawFit's) }, or the whole set's alone when a row is missing.
 */
export function teethRowsKeepOut(pos, teeth, row, T) {
  const all = (teeth ?? []).filter((t) => t.c > 0), lo = all.filter((t) => t.row === row), up = all.filter((t) => t.row !== row);
  const R = (L) => L.map((t) => [t.s, t.s + t.c]);
  const K = keepOfRanges(pos, R(all), T);
  if (!K || !lo.length || !up.length) return K;
  return { ...K, upper: keepOfRanges(pos, R(up), T), lower: keepOfRanges(pos, R(lo), T), rows: R(lo) };
}

/**
 * The nodes kept off the teeth (WP-HEADCLOTH3): K the keep-out (teethKeepOut's, head-local; null: none), T a preset's teeth
 * rules: the nodes at least T.minLoose loose (the lips', the cheeks': the skull's tight skin is never pulled in) whose rest
 * is within the cylinder's height and within (1 + T.reach) of its radius, each never deeper in than at rest (q, its squared
 * elliptic radius in x and z, at least min(1, its rest's)). stepHeadCloth puts them back out each substep: a few dozen
 * nodes, nothing else.
 *
 * WP-TEETHJAW (the user's answer 575: the keep-out follows the jaw): K with upper and lower (each teethKeepOut's, of the
 * upper row and the lower) keeps the nodes (still those near K's own cylinder, both rows') off the two apart: the upper
 * row's with the skull, the lower row's carried by the jaw (setJaw, jawPose: its matrix each frame, the keep-out not built
 * again). → C.keep { c, r, q (the upper's or the whole's), nodes, low ({ c, r, q } the lower's, or null), D (the nodes'
 * moves by the jaw's shapes now), pushed }.
 */
export function setKeepOut(C, K, T = {}) {
  C.keep = null;
  if (!K) return C;
  const r = C.rest, nodes = [], reach = (1 + (T.reach ?? 0.5)) ** 2, minL = T.minLoose ?? 0;
  const qOf = (G, i) => Math.min(1, ((r[i * 3] - G.c[0]) / G.r[0]) ** 2 + ((r[i * 3 + 2] - G.c[2]) / G.r[2]) ** 2);
  for (let i = 0; i < C.n; i++) {
    if (C.loose[i] < minL) continue;
    const x = r[i * 3], y = r[i * 3 + 1], z = r[i * 3 + 2];
    if (Math.abs(y - K.c[1]) > K.r[1] || z < K.c[2]) continue;
    const qq = ((x - K.c[0]) / K.r[0]) ** 2 + ((z - K.c[2]) / K.r[2]) ** 2;
    if (qq > reach) continue;
    nodes.push(i);
  }
  const split = !!(K.upper && K.lower), U = split ? K.upper : K, m = nodes.length;
  const q = Float32Array.from(nodes, (i) => qOf(U, i));
  const low = split ? { c: K.lower.c.slice(), r: K.lower.r.slice(), q: Float32Array.from(nodes, (i) => qOf(K.lower, i)), pushed: 0 } : null;
  // (qn: the floors now, at the jaw's pose: the rest's until jawPose)
  if (low) low.qn = low.q.slice();
  C.keep = { c: U.c.slice(), r: U.r.slice(), nodes: Int32Array.from(nodes), q, qn: q.slice(), low, D: new Float32Array(m * 3), pushed: 0 };
  return C;
}

const _u = [0, 0];
/** (keepOut's) a point (in the cylinder's frame) inside cylinder c, R deeper than floor f: → its push out (x, z) in _u, or false. */
function outOf(c, R, f, px, py, pz) {
  if (Math.abs(py - c[1]) > R[1] || pz < c[2]) return false;
  const ex = (px - c[0]) / R[0], ez = (pz - c[2]) / R[2], qq = ex * ex + ez * ez;
  if (qq >= f || qq < 1e-8) return false;
  const k = Math.sqrt(f / qq) - 1;
  _u[0] = (px - c[0]) * k, _u[1] = (pz - c[2]) * k;
  return true;
}
/** (keepOut's) node o pushed by head-local (hx, hy, hz) (in the world by M's columns), its speed into the teeth taken off. */
function pushNode(C, M, o, hx, hy, hz) {
  const x = C.x, v = C.v;
  const wx = M[0] * hx + M[4] * hy + M[8] * hz, wy = M[1] * hx + M[5] * hy + M[9] * hz, wz = M[2] * hx + M[6] * hy + M[10] * hz;
  x[o] += wx, x[o + 1] += wy, x[o + 2] += wz;
  const l = Math.hypot(wx, wy, wz) || 1, nx = wx / l, ny = wy / l, nz = wz / l, vn = v[o] * nx + v[o + 1] * ny + v[o + 2] * nz;
  if (vn < 0) (v[o] -= vn * nx), (v[o + 1] -= vn * ny), (v[o + 2] -= vn * nz);
}

/**
 * (stepHeadCloth's) the keep-out's nodes put back out of the teeth (head-local, through M's inverse I and back by M): the
 * skull's (the upper row's, or the whole set's), then (WP-TEETHJAW) the lower row's where the jaw has it now: the node taken
 * into the jaw's own frame (the jaw's matrix's inverse), pushed out there, the push brought back by the matrix.
 */
function keepOut(C, M, I) {
  const K = C.keep, x = C.x, A = C.A, r = C.rest, L = K.low, J = C.jaw?.on ? C.jaw : null, D = K.D;
  for (let q = 0; q < K.nodes.length; q++) {
    const i = K.nodes[q], o = i * 3;
    const dx = x[o] - A[o], dy = x[o + 1] - A[o + 1], dz = x[o + 2] - A[o + 2];
    // (where it is now in the head's frame: its rest + its move by the jaw's shapes (WP-TEETHJAW) + its offset)
    let px = r[o] + I[0] * dx + I[3] * dy + I[6] * dz, py = r[o + 1] + I[1] * dx + I[4] * dy + I[7] * dz, pz = r[o + 2] + I[2] * dx + I[5] * dy + I[8] * dz;
    if (J) (px += D[q * 3]), (py += D[q * 3 + 1]), (pz += D[q * 3 + 2]);
    if (outOf(K.c, K.r, K.qn[q], px, py, pz)) {
      pushNode(C, M, o, _u[0], 0, _u[1]);
      px += _u[0], pz += _u[1];
      K.pushed++;
    }
    if (!L) continue;
    // (WP-TEETHJAW: the lower row's, in the jaw's frame: Li (p − t))
    let jx = px, jy = py, jz = pz;
    if (J) {
      const Li = J.Li, ax = px - J.t[0], ay = py - J.t[1], az = pz - J.t[2];
      jx = Li[0] * ax + Li[3] * ay + Li[6] * az, jy = Li[1] * ax + Li[4] * ay + Li[7] * az, jz = Li[2] * ax + Li[5] * ay + Li[8] * az;
    }
    if (!outOf(L.c, L.r, L.qn[q], jx, jy, jz)) continue;
    const ux = _u[0], uz = _u[1], Lm = J?.Lm;
    if (Lm) pushNode(C, M, o, Lm[0] * ux + Lm[6] * uz, Lm[1] * ux + Lm[7] * uz, Lm[2] * ux + Lm[8] * uz);
    else pushNode(C, M, o, ux, 0, uz);
    L.pushed++, K.pushed++;
  }
}

/** A 3×3's inverse (column-major 9). */
function inv9(m, out = new Float64Array(9)) {
  const a = m[0], b = m[3], c = m[6], d = m[1], e = m[4], f = m[7], g = m[2], h = m[5], i = m[8];
  const A = e * i - f * h, B = -(d * i - f * g), Cc = d * h - e * g, det = a * A + b * B + c * Cc || 1e-12;
  out[0] = A / det, out[3] = -(b * i - c * h) / det, out[6] = (b * f - c * e) / det;
  out[1] = B / det, out[4] = (a * i - c * g) / det, out[7] = -(a * f - c * d) / det;
  out[2] = Cc / det, out[5] = -(a * h - b * g) / det, out[8] = (a * e - b * d) / det;
  return out;
}

/**
 * The jaw (WP-TEETHJAW) from a mesh's head-local positions pos, the lower teeth's vertex ranges rows ([[s, e), ...]), the jaw's
 * expression shapes (each { idx, d }: sparse head-local moves at weight 1, as the ICT head's D.exprs) and the cloth's nodes
 * (clothNodes', with of). For each shape: A, the lower teeth's move as an affine map (Float64Array 12: the 3×3 column-major,
 * then the shift; fitted to its moves by least squares: a jaw's move is rigid, the fit within a tenth of a mm), and d, each
 * node's move (Float32Array 3 a node: the mean of its vertices'). Built once with the cloth. → { A: [...], d: [...] }.
 */
export function jawFit(pos, rows, shapes, nodes) {
  const inRow = (i) => rows.some(([s, e]) => i >= s && i < e);
  let n = 0;
  const pm = [0, 0, 0], S = new Float64Array(9);
  for (const [s, e] of rows) for (let i = s; i < e; i++) {
    n++;
    for (let a = 0; a < 3; a++) pm[a] += pos[i * 3 + a];
  }
  for (let a = 0; a < 3; a++) pm[a] /= n || 1;
  for (const [s, e] of rows) for (let i = s; i < e; i++) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) S[b * 3 + a] += (pos[i * 3 + a] - pm[a]) * (pos[i * 3 + b] - pm[b]);
  const Si = inv9(S), of = nodes.of, cnt = new Float32Array(nodes.n);
  for (let i = 0; i < of.length; i++) if (of[i] >= 0) cnt[of[i]]++;
  const out = { A: [], d: [] };
  for (const sh of shapes) {
    // (the moves' mean and their cross with the points over the lower teeth; a tooth's vertex not in the shape moves 0)
    const dm = [0, 0, 0], X = new Float64Array(9), I = sh.idx, d = sh.d;
    for (let j = 0; j < I.length; j++) {
      if (!inRow(I[j])) continue;
      for (let a = 0; a < 3; a++) dm[a] += d[j * 3 + a];
    }
    for (let a = 0; a < 3; a++) dm[a] /= n || 1;
    for (let j = 0; j < I.length; j++) {
      const i = I[j];
      if (!inRow(i)) continue;
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) X[b * 3 + a] += d[j * 3 + a] * (pos[i * 3 + b] - pm[b]);
    }
    // (L = X S⁻¹, t = the mean move − L the mean point)
    const Aff = new Float64Array(12);
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
      let v = 0;
      for (let k = 0; k < 3; k++) v += X[k * 3 + a] * Si[b * 3 + k];
      Aff[b * 3 + a] = v;
    }
    for (let a = 0; a < 3; a++) Aff[9 + a] = dm[a] - (Aff[a] * pm[0] + Aff[3 + a] * pm[1] + Aff[6 + a] * pm[2]);
    const nd = new Float32Array(nodes.n * 3);
    for (let j = 0; j < I.length; j++) {
      const i = I[j], k = i < of.length ? of[i] : -1;
      if (k < 0) continue;
      for (let a = 0; a < 3; a++) nd[k * 3 + a] += d[j * 3 + a] / cnt[k];
    }
    out.A.push(Aff), out.d.push(nd);
  }
  return out;
}

/** The jaw on the cloth (WP-TEETHJAW: jawFit's, null none; T a preset's teeth.jaw rules: still, the least change of a weight that counts). */
export function setJaw(C, J, T = {}) {
  C.jaw = null;
  if (!J?.A?.length) return C;
  const id = () => Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1);
  C.jaw = { A: J.A, d: J.d, w: new Float32Array(J.A.length), Lm: id(), Li: id(), t: new Float64Array(3), on: false, still: T.still ?? 1e-3, posed: 0 };
  return C;
}

/**
 * The jaw's pose this frame (WP-TEETHJAW): w its shapes' weights (setJaw's order). At the collide rung only (C.collide; further
 * out no work at all); nothing when no weight has moved by the rules' still. The lower teeth's matrix (x → x + Σ w A(x)) and its
 * inverse, the keep-out's nodes' moves by the shapes (D), and their floors at this pose: never pushed out of where the pose
 * itself puts them (the least of the rest's and the pose's). → whether it did any work.
 */
export function jawPose(C, w) {
  const J = C.jaw, K = C.keep;
  if (!J || !C.collide || !w) return false;
  let dw = 0, on = false;
  for (let k = 0; k < J.w.length; k++) {
    const v = +w[k] || 0;
    dw = Math.max(dw, Math.abs(v - J.w[k]));
    if (v > J.still) on = true;
  }
  if (dw < J.still) return false;
  for (let k = 0; k < J.w.length; k++) J.w[k] = +w[k] || 0;
  const Lm = J.Lm, t = J.t;
  Lm.set([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  t.fill(0);
  for (let k = 0; k < J.w.length; k++) {
    const a = J.w[k], A = J.A[k];
    if (!a) continue;
    for (let e = 0; e < 9; e++) Lm[e] += a * A[e];
    for (let e = 0; e < 3; e++) t[e] += a * A[9 + e];
  }
  inv9(Lm, J.Li);
  J.on = on;
  J.posed++;
  if (!K) return true;
  const r = C.rest, D = K.D, L = K.low, Li = J.Li;
  const qOf = (G, x, z) => ((x - G.c[0]) / G.r[0]) ** 2 + ((z - G.c[2]) / G.r[2]) ** 2;
  for (let q = 0; q < K.nodes.length; q++) {
    const i = K.nodes[q];
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < J.w.length; k++) {
      const a = J.w[k], d = J.d[k];
      if (a) (x += a * d[i * 3]), (y += a * d[i * 3 + 1]), (z += a * d[i * 3 + 2]);
    }
    D[q * 3] = x, D[q * 3 + 1] = y, D[q * 3 + 2] = z;
    const px = r[i * 3] + x, py = r[i * 3 + 1] + y, pz = r[i * 3 + 2] + z;
    K.qn[q] = on ? Math.min(K.q[q], qOf(K, px, pz)) : K.q[q];
    if (!L) continue;
    const ax = px - t[0], ay = py - t[1], az = pz - t[2];
    L.qn[q] = on ? Math.min(L.q[q], qOf(L, Li[0] * ax + Li[3] * ay + Li[6] * az, Li[2] * ax + Li[5] * ay + Li[8] * az)) : L.q[q];
  }
  return true;
}

/** Node i's move by the jaw's shapes now (WP-TEETHJAW; head-local m: where the mesh shows it, off its rest; 0 without a jaw open). */
export function jawDelta(C, i, out = [0, 0, 0]) {
  out[0] = out[1] = out[2] = 0;
  const J = C.jaw;
  if (!J?.on) return out;
  for (let k = 0; k < J.w.length; k++) {
    const a = J.w[k], d = J.d[k];
    if (a) (out[0] += a * d[i * 3]), (out[1] += a * d[i * 3 + 1]), (out[2] += a * d[i * 3 + 2]);
  }
  return out;
}
/** (grabNode's, pullTo's) node i's jaw move in the world (by C.M's columns) into out. */
function jawWorld(C, i, out) {
  const d = jawDelta(C, i, out), M = C.M, x = d[0], y = d[1], z = d[2];
  out[0] = M[0] * x + M[4] * y + M[8] * z, out[1] = M[1] * x + M[5] * y + M[9] * z, out[2] = M[2] * x + M[6] * y + M[10] * z;
  return out;
}

/** The collisions (the lips', the skin's self and the eyes' (WP-SKINCOLLIDE), the teeth's) on or off (WP-HEADCLOTH4: the closest rung's alone, rules collide; off: no work at all). */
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

/**
 * Each node's skin normal at rest (WP-SKINCOLLIDE): the area-weighted normals of the triangles (tri, an index array) round
 * its vertices (nodes.of: clothNodes'), normalized; the sign the mesh's winding (setSelf reads it unsigned). Null without
 * triangles. → Float32Array (3 a node).
 */
export function nodeNormals(pos, tri, nodes) {
  if (!tri?.length || !nodes?.of) return null;
  const of = nodes.of, n = of.length, N = new Float32Array(nodes.n * 3);
  for (let t = 0; t + 2 < tri.length; t += 3) {
    const a = tri[t], b = tri[t + 1], c = tri[t + 2];
    if (a >= n || b >= n || c >= n || (of[a] < 0 && of[b] < 0 && of[c] < 0)) continue;
    const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const vx = pos[c * 3] - pos[a * 3], vy = pos[c * 3 + 1] - pos[a * 3 + 1], vz = pos[c * 3 + 2] - pos[a * 3 + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const i of [a, b, c]) {
      const k = of[i];
      if (k >= 0) (N[k * 3] += nx), (N[k * 3 + 1] += ny), (N[k * 3 + 2] += nz);
    }
  }
  for (let k = 0; k < nodes.n; k++) {
    const l = Math.hypot(N[k * 3], N[k * 3 + 1], N[k * 3 + 2]);
    if (l > 1e-12) (N[k * 3] /= l), (N[k * 3 + 1] /= l), (N[k * 3 + 2] /= l);
  }
  return N;
}

/** An eyeball's keep-out (WP-SKINCOLLIDE): the sphere round its head-local points [s, s + c) of pos (its box's middle, its largest half-extent + pad m). Null without points. */
export function eyeKeepOut(pos, s, c, pad = 0) {
  if (!pos || !(c > 0)) return null;
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = s; i < s + c; i++) for (let k = 0; k < 3; k++) {
    const v = pos[i * 3 + k];
    if (v < mn[k]) mn[k] = v;
    if (v > mx[k]) mx[k] = v;
  }
  return { c: [0, 1, 2].map((k) => (mn[k] + mx[k]) / 2), r: Math.max(...[0, 1, 2].map((k) => (mx[k] - mn[k]) / 2)) + pad };
}

/**
 * The skin kept off itself (WP-SKINCOLLIDE; S a preset's self rules, headCloth.json presets.<id>.self): the nodes inside the
 * regions that can meet (S.regions: ellipsoids, head-local, mirrored as the looseness's: the cheeks, the nose, the lids, the
 * lips, the chin and jaw, the neck, the ears and the head beside them) take part. Each substep (at the collide rung only)
 * they go into a spatial hash of S.thickness × (1 + S.margin) cells, and each pair found within it is kept at least
 * min(S.thickness, its rest distance × S.squash) apart, S.stiffness of the overlap a pass, S.iterations passes, each node
 * moved by its share of the two's looseness (at least S.minShare: a pinned nose stays, the cheek goes over it), their speed
 * toward each other taken off. Not paired: the upper lip with the lower (setLips' own), and nodes within S.skip × cell of each
 * other at rest (the skin's neighbours: its stretch holds them) unless they face each other across a fold (normals: the rest
 * line between them within S.across of both normals: the ear's back and the head, the lids). o.eyes: the eyeballs' spheres
 * ([{ c, r }], head-local; eyeKeepOut's): the taking-part nodes never deeper in than at rest (a lid, or a cheek pulled up,
 * stays over the eye). The broad phase: only the moving nodes (off their place on the skull by more than S.wake m) ask the
 * hash for their neighbours (still ones are in it to be met): a still skin does no pair work at all (at rest no pair is within
 * its floor). → C.self { nodes, ..., pushed, pairs (found), awake (moving node-substeps), eyePushed }.
 */
export function setSelf(C, S, { normals = null, eyes = null } = {}) {
  C.self = null;
  if (!S?.regions?.length) return C;
  const reg = (S._reg ??= expand(S.regions)), r = C.rest, ids = [];
  for (let i = 0; i < C.n; i++) {
    const p = [r[i * 3], r[i * 3 + 1], r[i * 3 + 2]];
    if (reg.some((g) => qOf(g, p) < 1)) ids.push(i);
  }
  const m = ids.length;
  let T = 16;
  while (T < 2 * m) T *= 2;
  const share = new Float32Array(C.n), ms = S.minShare ?? 0.05;
  for (let i = 0; i < C.n; i++) share[i] = Math.max(ms, C.loose[i]);
  // (the eyes: each taking-part node's floor, its rest's squared radius in the sphere's units, at most 1)
  const E = (eyes ?? []).filter((e) => e && e.r > 0).map((e) => ({
    c: e.c.slice(), r: e.r,
    q: Float32Array.from(ids, (i) => Math.min(1, ((r[i * 3] - e.c[0]) ** 2 + (r[i * 3 + 1] - e.c[1]) ** 2 + (r[i * 3 + 2] - e.c[2]) ** 2) / (e.r * e.r))),
  }));
  C.self = {
    nodes: Int32Array.from(ids), share, N: normals, eyes: E,
    thick: S.thickness ?? 0.0105, margin: S.margin ?? 0.25, squash: S.squash ?? 0.8, skip: (S.skip ?? 1.5) * C.cell, across: S.across ?? 0.75,
    stiff: Math.min(1, Math.max(0.05, S.stiffness ?? 0.8)), it: Math.max(1, Math.min(8, S.iterations ?? 2)),
    wake: S.wake ?? 0.001, moving: new Int32Array(m), isMoving: new Uint8Array(m), nm: 0, awake: 0, eyeSlack: S.eyes?.slack ?? 0.001,
    T, start: new Int32Array(T + 1), sorted: new Int32Array(m), key: new Int32Array(m),
    pa: new Int32Array(64), pb: new Int32Array(64), pf: new Float32Array(64), np: 0,
    pushed: 0, pairs: 0, eyePushed: 0,
  };
  return C;
}

const hashOf = (a, b, c, mask) => (Math.imul(a, 92837111) ^ Math.imul(b, 689287499) ^ Math.imul(c, 283923481)) & mask;
const _seen = new Int32Array(27);

/** (selfApart's) the pairs of the taking-part nodes within the hash's cell of each other now, each with its floor (world m). */
function selfPairs(C, sc) {
  const S = C.self, x = C.x, r = C.rest, ids = S.nodes, m = ids.length, T = S.T, mask = T - 1, start = S.start, sorted = S.sorted, key = S.key;
  const h = S.thick * (1 + S.margin) * sc, ih = 1 / h, h2 = h * h, sk2 = S.skip * S.skip, side = C.side, N = S.N;
  // (the hash: counted, summed, filled back to front: bucket b is sorted[start[b] .. start[b + 1]))
  // (the moving ones: off their place on the skull by more than wake; none moving, no pairs: at rest no pair is within its floor)
  const A = C.A, wk = S.wake * sc, wk2 = wk * wk, mv = S.moving;
  let nm = 0;
  for (let q = 0; q < m; q++) {
    const o = ids[q] * 3;
    if ((x[o] - A[o]) ** 2 + (x[o + 1] - A[o + 1]) ** 2 + (x[o + 2] - A[o + 2]) ** 2 > wk2) mv[nm++] = q;
  }
  S.np = 0;
  S.nm = nm;
  if (!nm) return 0;
  start.fill(0);
  for (let q = 0; q < m; q++) {
    const o = ids[q] * 3;
    start[(key[q] = hashOf(Math.floor(x[o] * ih), Math.floor(x[o + 1] * ih), Math.floor(x[o + 2] * ih), mask))]++;
  }
  for (let b = 1; b <= T; b++) start[b] += start[b - 1];
  for (let q = 0; q < m; q++) sorted[--start[key[q]]] = q;
  const isMv = S.isMoving;
  for (let e = 0; e < nm; e++) isMv[mv[e]] = 1;
  // (each moving node asks its 27 cells: a pair of two moving ones once, a moving one with a still one always)
  for (let e = 0; e < nm; e++) {
    const q = mv[e], i = ids[q], o = i * 3, cx = Math.floor(x[o] * ih), cy = Math.floor(x[o + 1] * ih), cz = Math.floor(x[o + 2] * ih);
    let ns = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const bk = hashOf(cx + a, cy + b, cz + c, mask);
      // (two cells in one bucket: gone over once)
      let dup = false;
      for (let s = 0; s < ns; s++) if (_seen[s] === bk) { dup = true; break; }
      if (dup) continue;
      _seen[ns++] = bk;
      for (let e = start[bk], end = start[bk + 1]; e < end; e++) {
        const q2 = sorted[e];
        if (q2 === q || (isMv[q2] && q2 < q)) continue;
        const j = ids[q2], p = j * 3;
        if ((x[p] - x[o]) ** 2 + (x[p + 1] - x[o + 1]) ** 2 + (x[p + 2] - x[o + 2]) ** 2 > h2) continue;
        // (the upper lip and the lower: setLips' own)
        if (side && side[i] && side[j] && side[i] !== side[j]) continue;
        const rx = r[p] - r[o], ry = r[p + 1] - r[o + 1], rz = r[p + 2] - r[o + 2], r2 = rx * rx + ry * ry + rz * rz;
        if (r2 < sk2) {
          // (neighbours on the skin: not paired, unless across a fold, facing each other)
          if (!N || r2 < 1e-12) continue;
          const l = Math.sqrt(r2);
          if (Math.abs(rx * N[o] + ry * N[o + 1] + rz * N[o + 2]) / l < S.across || Math.abs(rx * N[p] + ry * N[p + 1] + rz * N[p + 2]) / l < S.across) continue;
        }
        if (S.np === S.pa.length) {
          const grow = (A) => { const B = new A.constructor(A.length * 2); B.set(A); return B; };
          S.pa = grow(S.pa), S.pb = grow(S.pb), S.pf = grow(S.pf);
        }
        S.pa[S.np] = i, S.pb[S.np] = j, S.pf[S.np] = Math.min(S.thick, Math.sqrt(r2) * S.squash) * sc;
        S.np++;
      }
    }
  }
  for (let e = 0; e < nm; e++) isMv[mv[e]] = 0;
  S.awake += nm;
  S.pairs += S.np;
  return S.np;
}

/** (stepHeadCloth's) the skin kept off itself (setSelf's pairs, in the world), then the taking-part nodes off the eyeballs (head-local through I). */
function selfApart(C, M, I, sc) {
  const S = C.self, x = C.x, v = C.v, W = S.share;
  if (selfPairs(C, sc)) for (let k = 0; k < S.it; k++) for (let e = 0; e < S.np; e++) {
    const a = S.pa[e] * 3, b = S.pb[e] * 3, f = S.pf[e];
    let dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2];
    const d = Math.hypot(dx, dy, dz);
    if (d >= f) continue;
    if (d < 1e-9) {
      // (on one point: apart along the first's normal, or the head's up)
      const N = S.N, i = S.pa[e] * 3;
      (dx = N ? N[i] : M[4]), (dy = N ? N[i + 1] : M[5]), (dz = N ? N[i + 2] : M[6]);
      const l = Math.hypot(dx, dy, dz) || 1;
      (dx /= l), (dy /= l), (dz /= l);
    } else (dx /= d), (dy /= d), (dz /= d);
    const wa = W[S.pa[e]], wb = W[S.pb[e]], sa = wa / (wa + wb), sb = 1 - sa, c = (f - d) * S.stiff;
    x[a] -= dx * c * sa, x[a + 1] -= dy * c * sa, x[a + 2] -= dz * c * sa;
    x[b] += dx * c * sb, x[b + 1] += dy * c * sb, x[b + 2] += dz * c * sb;
    // (their speed toward each other taken off, by the same shares)
    const vr = (v[b] - v[a]) * dx + (v[b + 1] - v[a + 1]) * dy + (v[b + 2] - v[a + 2]) * dz;
    if (vr < 0) {
      v[a] += dx * vr * sa, v[a + 1] += dy * vr * sa, v[a + 2] += dz * vr * sa;
      v[b] -= dx * vr * sb, v[b + 1] -= dy * vr * sb, v[b + 2] -= dz * vr * sb;
    }
    S.pushed++;
  }
  // (the eyes: the moving nodes only, as the pairs': one within wake of its place is within wake of its floor)
  if (!S.eyes.length || !S.nm) return;
  const A = C.A, r = C.rest, ids = S.nodes, mv = S.moving, sl = 1 - S.eyeSlack;
  for (const E of S.eyes) {
    const r2 = E.r * E.r;
    for (let e = 0; e < S.nm; e++) {
      const q = mv[e], o = ids[q] * 3, dx = x[o] - A[o], dy = x[o + 1] - A[o + 1], dz = x[o + 2] - A[o + 2];
      const px = r[o] + I[0] * dx + I[3] * dy + I[6] * dz - E.c[0], py = r[o + 1] + I[1] * dx + I[4] * dy + I[7] * dz - E.c[1], pz = r[o + 2] + I[2] * dx + I[5] * dy + I[8] * dz - E.c[2];
      const qq = (px * px + py * py + pz * pz) / r2;
      if (qq >= E.q[q] * sl || qq < 1e-8) continue;
      const k = Math.sqrt(E.q[q] / qq) - 1;
      pushNode(C, M, o, px * k, py * k, pz * k);
      S.eyePushed++;
    }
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

/** The node nearest world point p (where the skin is now; WP-TEETHJAW: with the jaw open, where the mesh shows it), or -1. */
export function grabNode(C, p) {
  let best = -1, bd = Infinity;
  const x = C.has ? C.x : C.rest, jw = C.has && C.jaw?.on, e = [0, 0, 0];
  for (let i = 0; i < C.n; i++) {
    if (jw) jawWorld(C, i, e);
    const d = (x[i * 3] + e[0] - p[0]) ** 2 + (x[i * 3 + 1] + e[1] - p[1]) ** 2 + (x[i * 3 + 2] + e[2] - p[2]) ** 2;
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
  // (WP-TEETHJAW: p is where the mesh shows it, the jaw's shapes' move on it: the net's own place is without)
  if (C.has && C.jaw?.on) {
    const e = jawWorld(C, i, [0, 0, 0]);
    C.pull.to[0] -= e[0], C.pull.to[1] -= e[1], C.pull.to[2] -= e[2];
  }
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
