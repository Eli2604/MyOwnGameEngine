/**
 * Cloth by patterns, draped (the sculpting tool's phase 4; the patterns: sim/clothPattern.js).
 * Pure JS (no three.js): the panels are cut into triangles, placed round the bare body in its bind
 * pose (the held-rifle pose every figure is skinned from), sewn and settled by a position-based
 * cloth simulation, then skinned to the skeleton; a live simulation of the same cloth runs close up
 * where it matters (operator/clothFigure.js).
 *
 *  - **The body** it drapes on: the bare anatomical body's distance field (operator/sculpt.js
 *    `SC.skinDepth`, the same field the clothes' skin depths come from), sampled lazily into a 1.5 cm
 *    grid once; his head an ellipsoid (the field has none); grown by his muscle and fat where they
 *    differ from the average man's (sim/bodyLayers.js tissueOf by region), so a heavy man's belly
 *    stretches the same shirt. The skeleton's own lengths are the skinning's (phase 1's bone maps).
 *  - **The panels** (panelMesh): a square grid over the outline (`h`, 2.5 cm by default), the cells
 *    with a corner inside kept, the corners outside put on the outline, close ones welded; each
 *    border vertex knows its edge and how far along it it is (`t`), each corner is exact.
 *  - **Placed** (placePanel): wrapped round its part (FRAMES: the torso, the neck, the head, each arm
 *    along shoulder → elbow → wrist, each leg from the waist to the ankle) at its angle, its width
 *    over `span` (at least the part's own radius, the torso an ellipse), then pushed out of the body.
 *  - **Sewn and settled** (drapeGarment): the edges' lengths (as cut, × 1 + ease across; stretch
 *    hard, compression soft so it folds), bending across each inner edge (the material's bend), the
 *    seams' vertices drawn onto the other edge's at the same t (their direction the nearer pairing of
 *    the ends), pinned edges held where they were put on the body, gravity, the body (and the layers
 *    under it: each garment's off is its own half thickness + the thicknesses under it), friction.
 *  - **Skinned** (weightsAt): by where each vertex is on the body (the trunk by height, an arm by
 *    its place from the shoulder to the wrist, a leg from the hip to the ankle: operator/rig.js
 *    skinWeights' rules), whatever panel it is in, so a seam's two sides move together; a skirt's
 *    and a coat's tails half with the thighs.
 *  - **Live** (LiveCloth): the panels marked live (a skirt, a cape, a coat's tails, a scarf's end,
 *    an apron) move with his motion and the wind; the rest is held where the skin carries it, and
 *    what is live is tethered to there (it never runs away). Capsules of his posed limbs are the
 *    body; iterations by tier. A net of the one line simulation (sim/lines.js makeMeshCloth; PLAN3
 *    EX), so a blade's stroke cuts it (LiveCloth.cut). Held by a hand (LiveCloth.hold: the Rig's ✋ Pull
 *    the cloth) and let go (release); with { all: true } every vertex but the pinned ones is live (the
 *    Rig's close-up: any garment can be pulled at, tethered to his skin).
 *
 *   drapeGarment(g, opts) → D: { pos, nrm, idx, uv, panel, si, sw, live, depth, edges, rest, …, stats }
 *   drapeCloth(cloth, opts) → [D…] in layer order (each over the ones under it)
 *   panelMesh(panel, h, ease) / placePanel(panel, M, ease) / bodyDistance(p, grow)
 *   coverOfDrapes([{ g, D }], o) → what his garments cover of his skin all round (FEAT-257: cut away under them)
 *   clothStrain(D, o) → each vertex's squeeze and its way in the pattern (AAA-4: the wrinkles' normal)
 *   LiveCloth(D, { all }), clothLod(tier, dist, near), BONE_NAMES, bodyCapsules(L)
 */
import { SC } from '../operator/sculpt.js';
import { tissueOf, surfaceWeights, surfaceOffset, surfaceValues, armFrames, NCH } from './bodyLayers.js';
import { CLOTH_MATERIALS, CLOTH_TEMPLATES, outlineOf, layered, garmentKey, onLegs, heelPose, heelLift } from './clothPattern.js';
import { makeMeshCloth, stepNet, part, crossesSweep, CLOTHS } from './lines.js';
import GARMENT_RULES from '../files/rules/garments.json' with { type: 'json' };
import SOFT_RULES from '../files/rules/softSkin.json' with { type: 'json' };
const GOWN_LIVE = GARMENT_RULES.gown?.live ?? null;
const GOWN_CHORD = GARMENT_RULES.gown?.chord ?? null;
/**
 * (FEAT-495, WP-SCRIPTRUN3) A drape's still triangles held over the body between their vertices: each sampled at C.w (barycentric
 * weights); where the body (dist(p, nrm): m out of the skin and its tissue, nrm its way out) is within C.min of a sample, its
 * three vertices pushed out along nrm by the shortfall; C.passes passes. pos changed in place; → the samples pushed.
 */
export function chordOut(idx, pos, live, dist, nrm, C) {
  let pushed = 0;
  const p = [0, 0, 0];
  for (let pass = 0; pass < C.passes; pass++) {
    let moved = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      if (live?.[idx[t]] > 0 || live?.[idx[t + 1]] > 0 || live?.[idx[t + 2]] > 0) continue;
      for (const w of C.w) {
        for (let q = 0; q < 3; q++) p[q] = pos[a + q] * w[0] + pos[b + q] * w[1] + pos[c + q] * w[2];
        const d = dist(p, nrm) - C.min;
        if (!(d < 0)) continue;
        for (const v of [a, b, c]) for (let q = 0; q < 3; q++) pos[v + q] -= nrm[q] * d;
        moved++;
      }
    }
    pushed += moved;
    if (!moved) break;
  }
  return pushed;
}

const TAU = Math.PI * 2;
const sm01 = (t) => {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrmz = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/* ---------- the body ---------- */
/** The skeleton's bones a garment is skinned to (indices into this list; the figure maps them by name). */
export const BONE_NAMES = ['hips', 'spine', 'chest', 'neck', 'head', 'upperArmR', 'foreArmR', 'handR', 'upperArmL', 'foreArmL', 'handL', 'thighR', 'shinR', 'footR', 'thighL', 'shinL', 'footL'];
const BI = Object.fromEntries(BONE_NAMES.map((n, i) => [n, i]));
const ARM = [0, 1].map((i) => ({ S: SC.ARMS[i].S ?? (i ? SC.P.SL : SC.P.SR), E: SC.ARMS[i].E, W: i ? SC.P.WL : SC.P.WR, side: i ? 'L' : 'R' }));
const LEG = [-1, 1].map((sx) => ({ hip: [sx * 0.1, 0.95, 0], knee: [sx * 0.115, 0.52, 0.045], ank: [sx * 0.125, 0.12, 0.005], side: sx < 0 ? 'R' : 'L' }));
const HF = SC.P.H;
/** His head (the field has none): an ellipsoid in the head's frame. */
const HEAD = { c: [0, 0.028, -0.012], r: [0.083, 0.098, 0.106] };

// the field sampled lazily: 1.5 cm cells over the figure (NaN until asked for)
const G0 = [-0.6, -0.06, -0.5], GH = 0.015, GN = [81, 136, 68];
let GRID = null;
function node(i, j, k) {
  GRID ??= new Float32Array(GN[0] * GN[1] * GN[2]).fill(NaN);
  const o = (k * GN[1] + j) * GN[0] + i;
  let v = GRID[o];
  // (the value as the grid keeps it, a float32, the first time too: `GRID[o] = v = …` had given the first call the
  // double and every later one the float32, so a drape on a cold grid parted from the same drape on a warm one by
  // 1e-8 m; the cloth's settling grew that into millimetres, and the layers' order at the gentleman's armholes moved by
  // tens of rays with what had been draped before in the run, WP-FIT4)
  if (v !== v) v = GRID[o] = Math.fround(SC.skinDepth(G0[0] + i * GH, G0[1] + j * GH, G0[2] + k * GH));
  return v;
}
/** The grid's memory (bytes; 0 until first used). */
export const fieldBytes = () => (GRID ? GRID.byteLength : 0);
/** The grid let go (sampled again as asked for: a test of a drape on a cold grid). */
export function resetField() {
  GRID = null;
}
function headDist(p, out) {
  const x = p[0] - HF.o[0], y = p[1] - HF.o[1], z = p[2] - HF.o[2];
  const lx = (x * HF.x[0] + y * HF.x[1] + z * HF.x[2] - HEAD.c[0]) / HEAD.r[0];
  const ly = (x * HF.y[0] + y * HF.y[1] + z * HF.y[2] - HEAD.c[1]) / HEAD.r[1];
  const lz = (x * HF.z[0] + y * HF.z[1] + z * HF.z[2] - HEAD.c[2]) / HEAD.r[2];
  const k = Math.hypot(lx, ly, lz) || 1e-6;
  const d = (k - 1) * Math.min(HEAD.r[0], HEAD.r[1], HEAD.r[2]);
  if (out) {
    const gx = lx / HEAD.r[0], gy = ly / HEAD.r[1], gz = lz / HEAD.r[2];
    const n = nrmz([gx * HF.x[0] + gy * HF.y[0] + gz * HF.z[0], gx * HF.x[1] + gy * HF.y[1] + gz * HF.z[1], gx * HF.x[2] + gy * HF.y[2] + gz * HF.z[2]]);
    out[0] = n[0];
    out[1] = n[1];
    out[2] = n[2];
  }
  return d;
}
/**
 * The distance (m) from p (the bind pose, figure space) to the bare body's skin, less grow(p) (his
 * tissue over the average man's there); out: the way out (unit). Outside the grid: far.
 */
const _gn = [0, 0, 0];
export function bodyDistance(p, grow = null, out = null) {
  if (grow && !out) out = _gn;
  const fx = (p[0] - G0[0]) / GH, fy = (p[1] - G0[1]) / GH, fz = (p[2] - G0[2]) / GH;
  let d;
  if (fx < 0 || fy < 0 || fz < 0 || fx >= GN[0] - 1 || fy >= GN[1] - 1 || fz >= GN[2] - 1) {
    d = 1;
    if (out) (out[0] = 0), (out[1] = 1), (out[2] = 0);
  } else {
    const i = fx | 0, j = fy | 0, k = fz | 0, u = fx - i, v = fy - j, w = fz - k;
    const c000 = node(i, j, k), c100 = node(i + 1, j, k), c010 = node(i, j + 1, k), c110 = node(i + 1, j + 1, k);
    const c001 = node(i, j, k + 1), c101 = node(i + 1, j, k + 1), c011 = node(i, j + 1, k + 1), c111 = node(i + 1, j + 1, k + 1);
    const x00 = c000 + (c100 - c000) * u, x10 = c010 + (c110 - c010) * u, x01 = c001 + (c101 - c001) * u, x11 = c011 + (c111 - c011) * u;
    const y0 = x00 + (x10 - x00) * v, y1 = x01 + (x11 - x01) * v;
    d = y0 + (y1 - y0) * w;
    if (out) {
      const gx = ((c100 - c000) * (1 - v) + (c110 - c010) * v) * (1 - w) + ((c101 - c001) * (1 - v) + (c111 - c011) * v) * w;
      const gy = (x10 - x00) * (1 - w) + (x11 - x01) * w;
      const gz = y1 - y0;
      const l = Math.hypot(gx, gy, gz) || 1;
      out[0] = gx / l;
      out[1] = gy / l;
      out[2] = gz / l;
    }
  }
  // (his head: nearer than the body's field there, it is the head's)
  if (p[1] > 1.5) {
    const hn = out ? [0, 0, 0] : null;
    const dh = headDist(p, hn);
    if (dh < d) {
      d = dh;
      if (out) (out[0] = hn[0]), (out[1] = hn[1]), (out[2] = hn[2]);
    }
  }
  return d - (grow ? grow(p, d, out) : 0);
}
/** Where on the body p is, for his tissue (sim/anatomy.js segment kinds). */
function regionOf(p) {
  const ax = Math.abs(p[0]);
  for (const A of ARM) {
    const u = segParam(p, A.S, A.E), v = segParam(p, A.E, A.W);
    if (Math.min(u.d, v.d) < 0.075 && (v.d < u.d ? true : u.t > 0.1)) return v.d < u.d ? 'foreArm' : 'upperArm';
  }
  if (p[1] > 1.48) return ax < 0.09 ? 'neck' : 'chest';
  if (p[1] > 1.2) return 'chest';
  if (p[1] > 0.98) return 'abdomen';
  if (p[1] > 0.86) return 'pelvis';
  return p[1] > 0.52 ? 'thigh' : 'shin';
}
/** The arms' frames of the bind pose (sim/bodyLayers.js armFrames: the biceps' side), as the bake has them. */
const FRM = armFrames({ R: { S: ARM[0].S, E: ARM[0].E, W: ARM[0].W }, L: { S: ARM[1].S, E: ARM[1].E, W: ARM[1].W } });
/** Where a point of the skin is, as operator/rig.js skinWeights' aG has it: [region (0 trunk, 1 arm, 2 leg, 3 head), along]. */
function regionG(q) {
  if (q[1] > 1.56 && Math.abs(q[0]) < 0.12) return [3, q[1]];
  for (const A of ARM) {
    const u = segParam(q, A.S, A.E), v = segParam(q, A.E, A.W);
    const t = v.d < u.d ? 1 + v.t : u.t;
    if (Math.min(u.d, v.d) < 0.085 && t > -0.03) return [1, t];
  }
  if (q[1] < 0.93) {
    const L = LEG[q[0] < 0 ? 0 : 1];
    const u = segParam(q, L.hip, L.knee), v = segParam(q, L.knee, L.ank);
    return [2, v.d < u.d ? 1 + v.t : u.t];
  }
  return [0, q[1]];
}
/**
 * grow(p, d, n) for his layers: the bake's own displacement of his skin (sim/bodyLayers.js surfaceWeights and
 * surfaceOffset at the skin's point under p: his muscles' bellies, his fat where it sits), so the cloth sits
 * on the body he was sculpted as (a heavy man's belly, a bodybuilder's quads). Cached by place (6 mm).
 * null: the average man.
 */
export function growOf(L) {
  if (!L) return null;
  const V = surfaceValues(L);
  if (!V) return null;
  const w = new Float32Array(NCH);
  const C = new Map();
  return (p, d = 0, n = null) => {
    const k = Math.round(p[0] / 0.006) * 1e8 + Math.round(p[1] / 0.006) * 1e4 + Math.round(p[2] / 0.006);
    let g = C.get(k);
    if (g !== undefined) return g;
    const nn = n ?? [0, 0, 1];
    const q = [p[0] - nn[0] * d, p[1] - nn[1] * d, p[2] - nn[2] * d];
    surfaceWeights(q, nn, regionG(q), FRM, w);
    g = surfaceOffset(w, V);
    if (C.size > 400000) C.clear();
    C.set(k, g);
    return g;
  };
}
/** (the old estimate by region: tissueOf's mean change over each segment; kept for the live cloth's capsules) */
export function growByRegion(L) {
  if (!L) return null;
  const T = {};
  for (const k of ['neck', 'chest', 'abdomen', 'pelvis', 'upperArm', 'foreArm', 'thigh', 'shin']) {
    const t = tissueOf(L, k);
    T[k] = t.dFat + t.dMuscle;
  }
  // (continuous across the body: a step between regions would leave the cloth caught on it)
  const lin = (y, P) => {
    if (y >= P[0][0]) return P[0][1];
    for (let i = 1; i < P.length; i++) if (y >= P[i][0]) return P[i - 1][1] + ((P[i][1] - P[i - 1][1]) * (P[i - 1][0] - y)) / (P[i - 1][0] - P[i][0]);
    return P[P.length - 1][1];
  };
  return (p) => {
    const y = p[1];
    // the trunk by height (a belly's fat in front, the seat's behind), the legs below
    const belly = sm01((p[2] - 0.0) / 0.09) * (1 - sm01(Math.abs(y - 1.07) / 0.14));
    const seat = sm01(-p[2] / 0.08) * (1 - sm01(Math.abs(y - 0.92) / 0.1));
    let g = lin(y, [[1.55, T.neck], [1.45, T.chest], [1.25, T.chest], [1.08, T.abdomen * (1 + 0.9 * belly) * (1 - 0.3 * sm01(-p[2] / 0.06))], [0.92, T.pelvis * (1 + 0.3 * seat)], [0.78, T.thigh], [0.52, (T.thigh + T.shin) / 2], [0.3, T.shin], [0.1, T.shin * 0.5]]);
    // an arm's own, near it
    for (const A of ARM) {
      const u = segParam(p, A.S, A.E), v = segParam(p, A.E, A.W);
      const d = Math.min(u.d, v.d);
      if (d > 0.1) continue;
      const w = (1 - sm01((d - 0.055) / 0.04)) * sm01((v.d < u.d ? 1 : u.t + 0.1) / 0.25);
      g += ((v.d < u.d ? T.foreArm : T.upperArm) - g) * w;
    }
    return g;
  };
}
function segParam(p, a, b) {
  const ab = sub(b, a), ap = sub(p, a);
  const t = dot(ap, ab) / dot(ab, ab);
  const tc = clamp(t, 0, 1);
  return { t, d: Math.hypot(ap[0] - ab[0] * tc, ap[1] - ab[1] * tc, ap[2] - ab[2] * tc) };
}

/* ---------- where the panels go ---------- */
/**
 * The parts' axes in the bind pose (from their top down) and their faces: front the way at = 0
 * faces (an arm's: its top); X the way u > 0 goes at = 0. rmin: the body's radius along it (m, by
 * the arc length s), ell: the torso's ellipse (× across, × through).
 */
const FRAMES = {
  torso: { pts: [[0, 1.5, -0.005], [0, 0.55, -0.005]], front: [0, 0, 1], ell: [1.18, 0.78], rmin: [[0, 0.11], [0.08, 0.15], [0.3, 0.15], [0.4, 0.14], [0.55, 0.165], [0.95, 0.17]] },
  neck: { pts: [[0, 1.58, 0.0], [0, 1.44, 0.0]], front: [0, 0, 1], rmin: [[0, 0.06], [0.14, 0.075]] },
  head: { pts: [[0, 1.8, -0.01], [0, 1.48, 0.02]], front: [0, 0, 1], rmin: [[0, 0.07], [0.12, 0.12], [0.25, 0.09], [0.32, 0.08]] },
  armR: { arm: 0, rmin: [[0, 0.06], [0.25, 0.05], [0.33, 0.045], [0.6, 0.04]] },
  armL: { arm: 1, rmin: [[0, 0.06], [0.25, 0.05], [0.33, 0.045], [0.6, 0.04]] },
  legL: { pts: [[0.085, 1.08, 0], [0.1, 0.82, 0.005], LEG[1].knee, LEG[1].ank], front: [0, 0, 1], rmin: [[0, 0.11], [0.2, 0.1], [0.3, 0.085], [0.55, 0.066], [0.8, 0.058], [1.0, 0.05]] },
  legR: { pts: [[-0.085, 1.08, 0], [-0.1, 0.82, 0.005], LEG[0].knee, LEG[0].ank], front: [0, 0, 1], rmin: [[0, 0.11], [0.2, 0.1], [0.3, 0.085], [0.55, 0.066], [0.8, 0.058], [1.0, 0.05]] },
};
const lerpT = (T, s) => {
  if (s <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++) if (s <= T[i][0]) return T[i - 1][1] + ((T[i][1] - T[i - 1][1]) * (s - T[i - 1][0])) / (T[i][0] - T[i - 1][0]);
  return T[T.length - 1][1];
};
/** A part's polyline with its frames at each point (parallel-transported): { P, Z, X, S (arc length) }. */
const PF = {};
function partFrames(part) {
  if (PF[part]) return PF[part];
  const F = FRAMES[part];
  const P = F.arm != null ? [ARM[F.arm].S, ARM[F.arm].E, ARM[F.arm].W] : F.pts;
  const S = [0];
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(...sub(P[i], P[i - 1])));
  const T = P.map((_, i) => nrmz(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - (i === P.length - 1 ? 1 : 0))])));
  for (let i = 1; i < P.length - 1; i++) T[i] = nrmz([...sub(P[i + 1], P[i - 1])]);
  const Z = [], X = [];
  // (the first frame: at = 0 facing front, or an arm's top; then carried down the polyline)
  let z = F.arm != null ? [0, 1, 0] : F.front;
  z = nrmz(sub(z, T[0].map((c) => c * dot(z, T[0]))));
  let x = nrmz(cross(T[0], z));
  // (u > 0 toward +x on the torso and legs; an arm's u < 0 toward his front)
  if (F.arm == null ? x[0] < 0 : x[2] > 0) x = x.map((c) => -c);
  for (let i = 0; i < P.length; i++) {
    if (i) {
      // transport: the previous z with the tangent's change taken out
      z = nrmz(sub(z, T[i].map((c) => c * dot(z, T[i]))));
      const xs = cross(T[i], z);
      x = dot(xs, x) >= 0 ? nrmz(xs) : nrmz(xs.map((c) => -c));
    }
    Z.push(z);
    X.push(x);
  }
  return (PF[part] = { P, Z, X, S, T });
}
/** The frame at arc length s down a part: { o, X, Z }. */
function frameAt(part, s) {
  const { P, Z, X, S, T } = partFrames(part);
  let i = 0;
  while (i < S.length - 2 && s > S[i + 1]) i++;
  const f = (s - S[i]) / (S[i + 1] - S[i] || 1);
  const o = [0, 1, 2].map((k) => P[i][k] + (P[i + 1][k] - P[i][k]) * f);
  const fc = clamp(f, 0, 1);
  const z = nrmz([0, 1, 2].map((k) => Z[i][k] + (Z[i + 1][k] - Z[i][k]) * fc));
  const x = nrmz([0, 1, 2].map((k) => X[i][k] + (X[i + 1][k] - X[i][k]) * fc));
  return { o, X: x, Z: z, T: T[i] };
}

/* ---------- a panel cut into triangles ---------- */
/**
 * A panel's mesh: { uv (Float32, its pattern's metres), idx (Uint32), n, edgeOf (Int16: the edge a
 * border vertex is on, −1 inside), tOf (Float32), corner (the vertex at each outline corner),
 * onEdge: [[vertex, t]…] per edge sorted by t (its corners at 0 and 1) }.
 */
export function panelMesh(panel, h = 0.025, ease = 0, split = true) {
  const k = 1 + ease;
  // the outline, finely (its points about h/3 apart)
  const seg = Math.max(4, Math.ceil((Math.max(...panel.pts.map((q, i) => Math.hypot(panel.pts[(i + 1) % panel.pts.length][0] - q[0], panel.pts[(i + 1) % panel.pts.length][1] - q[1]))) * 3) / h));
  const O = outlineOf(panel, seg);
  const op = O.pts.map(([u, v]) => [u * k, v]);
  const no = op.length;
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  for (const [u, v] of op) (u0 = Math.min(u0, u)), (v0 = Math.min(v0, v)), (u1 = Math.max(u1, u)), (v1 = Math.max(v1, v));
  const inside = (u, v) => {
    let c = false;
    for (let i = 0, j = no - 1; i < no; j = i++) {
      const a = op[i], b = op[j];
      if (a[1] > v !== b[1] > v && u < ((b[0] - a[0]) * (v - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  };
  // the nearest point on the outline: its place, its edge and t
  const nearest = (u, v) => {
    let best = Infinity, bu = 0, bv = 0, be = 0, bt = 0;
    for (let i = 0; i < no; i++) {
      const a = op[i], b = op[(i + 1) % no];
      const du = b[0] - a[0], dv = b[1] - a[1];
      const s = clamp(((u - a[0]) * du + (v - a[1]) * dv) / (du * du + dv * dv || 1), 0, 1);
      const pu = a[0] + du * s, pv = a[1] + dv * s;
      const d = (pu - u) ** 2 + (pv - v) ** 2;
      if (d < best) {
        best = d;
        bu = pu;
        bv = pv;
        be = O.edge[i];
        const tn = O.edge[(i + 1) % no] === O.edge[i] ? O.t[(i + 1) % no] : 1;
        bt = O.t[i] + (tn - O.t[i]) * s;
      }
    }
    return [bu, bv, be, bt];
  };
  const nu = Math.max(2, Math.ceil((u1 - u0) / h) + 1), nv = Math.max(2, Math.ceil((v1 - v0) / h) + 1);
  const ins = new Uint8Array((nu + 1) * (nv + 1));
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) ins[j * (nu + 1) + i] = inside(u0 + i * h, v0 + j * h) ? 1 : 0;
  const keep = [];
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      if (ins[a] || ins[a + 1] || ins[a + nu + 1] || ins[a + nu + 2]) keep.push([i, j]);
    }
  // the nodes used: inside ones as they are, outside ones put on the outline
  const vid = new Int32Array((nu + 1) * (nv + 1)).fill(-1);
  const U = [], E = [], Tt = [];
  const add = (i, j) => {
    const a = j * (nu + 1) + i;
    if (vid[a] >= 0) return vid[a];
    const u = u0 + i * h, v = v0 + j * h;
    if (ins[a]) U.push(u, v), E.push(-1), Tt.push(0);
    else {
      const [pu, pv, e, t] = nearest(u, v);
      U.push(pu, pv), E.push(e), Tt.push(t);
    }
    return (vid[a] = U.length / 2 - 1);
  };
  const tris = [];
  for (const [i, j] of keep) {
    const a = add(i, j), b = add(i + 1, j), c = add(i, j + 1), d = add(i + 1, j + 1);
    if ((i + j) & 1) tris.push([a, b, d], [a, d, c]);
    else tris.push([a, b, c], [b, d, c]);
  }
  // welded: nodes nearer than 0.4 h one (the outline's crowded corners)
  const n0 = U.length / 2;
  const map = new Int32Array(n0);
  const cell = new Map();
  const key = (u, v) => Math.round(u / (h * 0.4)) + ',' + Math.round(v / (h * 0.4));
  let n = 0;
  const W = [], WE = [], WT = [];
  for (let i = 0; i < n0; i++) {
    const u = U[i * 2], v = U[i * 2 + 1];
    let hit = -1;
    const cu = Math.round(u / (h * 0.4)), cv = Math.round(v / (h * 0.4));
    for (let du = -1; du <= 1 && hit < 0; du++)
      for (let dv = -1; dv <= 1 && hit < 0; dv++) {
        const L = cell.get(cu + du + ',' + (cv + dv));
        if (L) for (const q of L) if ((W[q * 2] - u) ** 2 + (W[q * 2 + 1] - v) ** 2 < (h * 0.4) ** 2) hit = q;
      }
    if (hit >= 0) {
      map[i] = hit;
      if (WE[hit] < 0 && E[i] >= 0) (WE[hit] = E[i]), (WT[hit] = Tt[i]), (W[hit * 2] = u), (W[hit * 2 + 1] = v);
      continue;
    }
    map[i] = n;
    W.push(u, v);
    WE.push(E[i]);
    WT.push(Tt[i]);
    const kk = key(u, v);
    if (!cell.has(kk)) cell.set(kk, []);
    cell.get(kk).push(n);
    n++;
  }
  const idx = [];
  for (const t of tris) {
    const a = map[t[0]], b = map[t[1]], c = map[t[2]];
    if (a === b || b === c || a === c) continue;
    const ar = (W[b * 2] - W[a * 2]) * (W[c * 2 + 1] - W[a * 2 + 1]) - (W[c * 2] - W[a * 2]) * (W[b * 2 + 1] - W[a * 2 + 1]);
    if (Math.abs(ar) < 0.02 * h * h) continue;
    idx.push(a, b, c);
  }
  // only the vertices used, renumbered
  const used = new Int32Array(n).fill(-1);
  let m = 0;
  for (const i of idx) if (used[i] < 0) used[i] = m++;
  const uv = new Float32Array(m * 2), edgeOf = new Int16Array(m).fill(-1), tOf = new Float32Array(m);
  for (let i = 0; i < n; i++)
    if (used[i] >= 0) {
      const j = used[i];
      uv[j * 2] = W[i * 2];
      uv[j * 2 + 1] = W[i * 2 + 1];
      edgeOf[j] = WE[i];
      tOf[j] = WT[i];
    }
  const I = Uint32Array.from(idx, (i) => used[i]);
  // the border: every vertex on an edge used by one triangle is on the outline (its edge and t from the nearest point)
  const ec = new Map();
  for (let t = 0; t < I.length; t += 3)
    for (let q = 0; q < 3; q++) {
      const a = I[t + q], b = I[t + ((q + 1) % 3)];
      const kk = a < b ? a * m + b : b * m + a;
      ec.set(kk, (ec.get(kk) ?? 0) + 1);
    }
  const border = new Uint8Array(m);
  for (const [kk, c] of ec) if (c === 1) (border[Math.floor(kk / m)] = 1), (border[kk % m] = 1);
  for (let i = 0; i < m; i++) {
    if (!border[i]) {
      edgeOf[i] = -1;
      continue;
    }
    if (edgeOf[i] < 0) {
      const [pu, pv, e, t] = nearest(uv[i * 2], uv[i * 2 + 1]);
      void pu, void pv;
      edgeOf[i] = e;
      tOf[i] = t;
    }
  }
  // the corners exact: the nearest border vertex to each outline corner moved onto it
  const kc = panel.pts.length;
  const corner = new Int32Array(kc).fill(-1);
  for (let c = 0; c < kc; c++) {
    const cu = panel.pts[c][0] * k, cv = panel.pts[c][1];
    let best = Infinity;
    for (let i = 0; i < m; i++) {
      if (!border[i] || corner.includes(i)) continue;
      const d = (uv[i * 2] - cu) ** 2 + (uv[i * 2 + 1] - cv) ** 2;
      if (d < best) (best = d), (corner[c] = i);
    }
    if (corner[c] >= 0) {
      uv[corner[c] * 2] = cu;
      uv[corner[c] * 2 + 1] = cv;
      edgeOf[corner[c]] = c;
      tOf[corner[c]] = 0;
    }
  }
  // (FEAT-353) the border no coarser than the grid: an outline edge's two border vertices more than BORDER_MAX h apart
  // split on the outline (a front's neckline had 5.4 cm between two across his throat, its chord 5-10 mm into his neck,
  // and the collar sewn onto it went in with it)
  const R = split ? splitBorder({ uv, I, m, edgeOf, tOf, corner, kc, O, k, h }) : { uv, I, m, edgeOf, tOf };
  const onEdge = Array.from({ length: kc }, () => []);
  for (let i = 0; i < R.m; i++) if (R.edgeOf[i] >= 0 && !corner.includes(i)) onEdge[R.edgeOf[i]].push([i, R.tOf[i]]);
  for (let e = 0; e < kc; e++) {
    if (corner[e] >= 0) onEdge[e].push([corner[e], 0]);
    const nx = corner[(e + 1) % kc];
    if (nx >= 0) onEdge[e].push([nx, 1]);
    onEdge[e].sort((a, b) => a[1] - b[1]);
  }
  return { uv: R.uv, idx: R.I, n: R.m, edgeOf: R.edgeOf, tOf: R.tOf, corner, onEdge };
}
/** (panelMesh's) the most a border edge may be, × the grid's h, before it is split on the outline. */
const BORDER_MAX = GARMENT_RULES.weld.borderMax;
/**
 * A panel mesh's border edges longer than BORDER_MAX h split on the outline (a vertex at the middle of their t, the
 * triangle on it in two), until none is. → { uv, I, m, edgeOf, tOf } (new arrays where it split, else the same).
 */
function splitBorder({ uv, I, m, edgeOf, tOf, corner, kc, O, k, h }) {
  // (an outline edge's t of a vertex: its own, or 0 / 1 where it is that edge's corner; -1 not on it)
  const tOn = (i, e) => (corner[e] === i ? 0 : corner[(e + 1) % kc] === i ? 1 : E[i] === e ? T[i] : -1);
  // (the outline's point at (e, t), its u scaled by k)
  const at = (e, t) => {
    let pi = -1;
    const no = O.pts.length;
    for (let i = 0; i < no; i++) {
      if (O.edge[i] !== e) continue;
      const j = (i + 1) % no, tj = O.edge[j] === e ? O.t[j] : 1;
      if (t >= O.t[i] && t <= tj) {
        const f = (t - O.t[i]) / (tj - O.t[i] || 1);
        return [(O.pts[i][0] + (O.pts[j][0] - O.pts[i][0]) * f) * k, O.pts[i][1] + (O.pts[j][1] - O.pts[i][1]) * f];
      }
      pi = i;
    }
    return pi >= 0 ? [O.pts[pi][0] * k, O.pts[pi][1]] : null;
  };
  const U = Array.from(uv), E = Array.from(edgeOf), T = Array.from(tOf), X = Array.from(I);
  let n = m, split = 0;
  for (let pass = 0; pass < 6; pass++) {
    const ec = new Map();
    for (let t = 0; t < X.length; t += 3)
      for (let q = 0; q < 3; q++) {
        const a = X[t + q], b = X[t + ((q + 1) % 3)];
        const kk = a < b ? a * 1e6 + b : b * 1e6 + a;
        const L = ec.get(kk);
        if (L) L.push(t);
        else ec.set(kk, [t]);
      }
    let any = false;
    const tris = [];
    for (let t = 0; t < X.length; t += 3) tris.push([X[t], X[t + 1], X[t + 2]]);
    const cut = new Map();
    for (const [kk, L] of ec) {
      // (one edge of a triangle a pass)
      if (L.length !== 1 || cut.has(L[0] / 3)) continue;
      const a = Math.floor(kk / 1e6), b = kk % 1e6;
      if (Math.hypot(U[a * 2] - U[b * 2], U[a * 2 + 1] - U[b * 2 + 1]) <= BORDER_MAX * h) continue;
      let e = -1;
      for (const c of [E[a], E[b], ...[...Array(kc).keys()].filter((q) => corner[q] === a || corner[q] === b || corner[(q + 1) % kc] === a || corner[(q + 1) % kc] === b)])
        if (c >= 0 && tOn(a, c) >= 0 && tOn(b, c) >= 0) e = c;
      if (e < 0) continue;
      const tm = (tOn(a, e) + tOn(b, e)) / 2, p = at(e, tm);
      if (!p) continue;
      U.push(p[0], p[1]);
      E.push(e);
      T.push(tm);
      cut.set(L[0] / 3, [a, b, n++]);
      any = true;
      split++;
    }
    if (!any) break;
    X.length = 0;
    tris.forEach((tr, ti) => {
      const c = cut.get(ti);
      if (!c) return X.push(...tr);
      const [a, b, v] = c;
      // (the triangle's own winding kept: a→b in it becomes a→v→b)
      const q = tr.indexOf(a), r = tr.indexOf(b), o = tr[3 - q - r];
      if ((q + 1) % 3 === r) X.push(a, v, o, v, b, o);
      else X.push(b, v, o, v, a, o);
    });
  }
  if (!split) return { uv, I, m, edgeOf, tOf };
  return { uv: Float32Array.from(U), I: Uint32Array.from(X), m: n, edgeOf: Int16Array.from(E), tOf: Float32Array.from(T) };
}

/** A half panel's rows (FEAT-409: a front cut in two for its closure): twice its reach from the middle (u = 0) at v. */
function halfWidthAt(op, v) {
  let r = 0;
  for (let i = 0; i < op.length; i++) {
    const a = op[i], b = op[(i + 1) % op.length];
    if ((a[1] - v) * (b[1] - v) > 0) continue;
    const f = Math.abs(b[1] - a[1]) < 1e-9 ? 0 : (v - a[1]) / (b[1] - a[1]);
    r = Math.max(r, Math.abs(a[0] + (b[0] - a[0]) * f));
  }
  return 2 * r;
}
/** A panel's rows: its width (u, ×k) at v (for its radius when placed). */
function widthAt(op, v) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < op.length; i++) {
    const a = op[i], b = op[(i + 1) % op.length];
    if ((a[1] - v) * (b[1] - v) > 0) continue;
    const f = Math.abs(b[1] - a[1]) < 1e-9 ? 0 : (v - a[1]) / (b[1] - a[1]);
    const u = a[0] + (b[0] - a[0]) * f;
    lo = Math.min(lo, u);
    hi = Math.max(hi, u);
  }
  return hi > lo ? hi - lo : 0;
}
const SPAN = { torso: Math.PI, neck: Math.PI, head: Math.PI, armL: TAU, armR: TAU, legL: Math.PI, legR: Math.PI };
/**
 * A panel's vertices placed round its part (Float32 xyz, the bind pose): its u round the part from
 * its angle at, its v down from y; the radius its width over its span (at least the body's there).
 */
export function placePanel(panel, M, ease = 0, gap = 0.012, grow = null) {
  const F = FRAMES[panel.part] ?? FRAMES.torso;
  const k = 1 + ease;
  const op = outlineOf(panel, 6).pts.map(([u, v]) => [u * k, v]);
  const span = panel.span ?? SPAN[panel.part] ?? Math.PI;
  const ell = F.ell ?? [1, 1];
  const out = new Float32Array(M.n * 3);
  const rows = new Map();
  for (let i = 0; i < M.n; i++) {
    const u = M.uv[i * 2], v = M.uv[i * 2 + 1];
    const s = panel.y + v;
    const vk = Math.round(v * 200);
    let R = rows.get(vk);
    // (a half of a panel cut for its closure: as wide as the whole, so it is placed where the whole was)
    if (R == null) rows.set(vk, (R = Math.max((panel.half ? halfWidthAt(op, v) : widthAt(op, v)) / span, lerpT(F.rmin, s) + gap)));
    const f = frameAt(panel.part, s);
    const th = panel.at + u / R;
    const sx = Math.sin(th) * ell[0], cz = Math.cos(th) * ell[1];
    const dir = [0, 1, 2].map((q) => f.X[q] * sx + f.Z[q] * cz);
    // (a bodice's top: its rays tilted up over the shoulders, so the shoulder seam's two sides meet on top of them)
    if (panel.part === 'torso' && s < 0.08) dir[1] += (1 - s / 0.08) * 0.5 * Math.abs(Math.sin(th));
    const dl = Math.hypot(dir[0], dir[1], dir[2]);
    // out from the part's axis to where it first leaves the body (the shoulder's top, not the arm beyond it)
    let r = R * dl;
    const at = (rr) => [f.o[0] + (dir[0] / dl) * rr, f.o[1] + (dir[1] / dl) * rr, f.o[2] + (dir[2] / dl) * rr];
    let was = bodyDistance(at(0), grow) < 0;
    for (let rr = 0.004; rr < R * dl * 2.2; rr += 0.004) {
      const now = bodyDistance(at(rr), grow) < 0;
      if (was && !now) {
        r = rr + gap;
        break;
      }
      was = now;
    }
    const pp = at(r);
    for (let q = 0; q < 3; q++) out[i * 3 + q] = pp[q];
  }
  return out;
}

/* ---------- skinning by where a vertex is on him ---------- */
function trunk(y) {
  if (y < 0.98) return [['hips', 1]];
  if (y < 1.12) {
    const t = sm01((y - 0.98) / 0.14);
    return [['hips', 1 - t], ['spine', t]];
  }
  if (y < 1.28) {
    const t = sm01((y - 1.12) / 0.16);
    return [['spine', 1 - t], ['chest', t]];
  }
  return [['chest', 1]];
}
function armW(p, A) {
  const u = segParam(p, A.S, A.E), v = segParam(p, A.E, A.W);
  const t = v.d < u.d ? 1 + v.t : u.t;
  const wC = 1 - sm01((t + 0.05) / 0.3);
  const wF = sm01((t - 0.88) / 0.24);
  const wU = Math.max(0, 1 - wC - wF);
  const wH = sm01((t - 1.95) / 0.1);
  return [...trunk(p[1]).map(([b, x]) => [b, x * wC]), ['upperArm' + A.side, wU], ['foreArm' + A.side, wF * (1 - wH)], ['hand' + A.side, wF * wH]];
}
function legW(p, L, soft = 1) {
  const u = segParam(p, L.hip, L.knee), v = segParam(p, L.knee, L.ank);
  const a = v.d < u.d ? 1 + v.t : u.t;
  const wH = 1 - sm01((a + 0.04) / 0.26);
  const wS = sm01((a - 0.9) / 0.2);
  const wT = Math.max(0, 1 - wH - wS);
  const wF = sm01((0.16 - p[1]) / 0.07);
  const w = [['hips', wH * (1 - wF)], ['thigh' + L.side, wT * (1 - wF)], ['shin' + L.side, wS * (1 - wF)], ['foot' + L.side, wF]];
  if (soft >= 1) return w;
  // (a skirt's or a coat's tails: half with the thighs, half with his hips)
  return w.map(([b, x]) => [b, b === 'hips' ? x * soft + (1 - soft) : x * soft]);
}
/** The bones and weights of a vertex at p of a panel on part (live: a skirt's or a coat's tails). */
export function weightsAt(p, part, live = false) {
  let w;
  if (part === 'legL' || part === 'legR') w = legW(p, LEG[part === 'legL' ? 1 : 0]);
  else if (part === 'head' || part === 'neck') {
    const t = sm01((1.555 - p[1]) / 0.08);
    w = p[1] < 1.47 ? trunk(p[1]) : [['head', 1 - t], ['neck', t]];
  } else if (part === 'feet') w = legW(p, LEG[p[0] < 0 ? 0 : 1]);
  else {
    // the torso and the arms by where the vertex is, whatever its panel (a seam's two sides alike): the arm's
    // near its axis, the trunk's further off (a sleeveless armhole, a cap's seam blended between them)
    const isArm = part === 'armL' || part === 'armR';
    const A = ARM[isArm ? (part === 'armL' ? 1 : 0) : p[0] < 0 ? 0 : 1];
    const u = segParam(p, A.S, A.E), v = segParam(p, A.E, A.W);
    const t = v.d < u.d ? 1 + v.t : u.t;
    const d = Math.min(u.d, v.d);
    let b = (1 - sm01((d - 0.075) / 0.05)) * sm01((t + 0.15) / 0.12) * (p[1] > 1.12 || t > 0.6 ? 1 : 0);
    if (isArm) b = Math.max(b, sm01((t - 0.2) / 0.2));
    // (the trunk's cloth never the forearm's: the bind pose's forearm is bent forward over his belly, and a coat's
    // front by it was skinned a quarter to it; posed, it went off with the arm through the waistcoat, WP-FIT4)
    else if (t > 1) b = 0;
    let tw;
    if (p[1] < 0.95) {
      const L = LEG[p[0] < 0 ? 0 : 1];
      const k = sm01((0.95 - p[1]) / 0.35) * clamp(Math.abs(p[0]) / 0.08, 0, 1);
      tw = [['hips', 1 - k], ...legW(p, L, live ? 0.5 : 0.8).map(([bn, x]) => [bn, x * k])];
    } else tw = trunk(p[1]);
    w = b <= 0 ? tw : [...tw.map(([bn, x]) => [bn, x * (1 - b)]), ...armW(p, A).map(([bn, x]) => [bn, x * b])];
  }
  const acc = new Map();
  for (const [b, x] of w) if (x > 1e-4) acc.set(b, (acc.get(b) ?? 0) + x);
  const L = [...acc].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const s = L.reduce((a, x) => a + x[1], 0) || 1;
  return L.map(([b, x]) => [BI[b], x / s]);
}

/* ---------- the seams welded (FEAT-353) ---------- */
/**
 * A seam's two edges are separate vertices (each panel its own grid): the drape draws them together, but the shoulder
 * seams were held (pinned) before they had closed, the body pushed each side out along its own normal after, and each
 * side was skinned by where it was (the collar by the neck, the shirt's front by the chest; the seat's two halves by
 * their own thighs), so the seams stood 1-1.8 cm open at the shoulders and parted further as he moved: his skin showed
 * through the slit (the user's browser check, 2026-12-25). Welded: of each pair of sewn edges one side (seamTakes: the
 * greater of its panel and index) takes its place on the other side's edge and that edge's skin; the other side keeps its
 * place and takes half the first side's skin, so the two move as one whatever the pose.
 *   SM: the seams (v, j0, j1, f: v drawn onto j0..j1 at f), panel: each vertex's panel.
 */
const seamKey = (panel, i) => panel[i] * 16777216 + i;
/** Whether seam entry s's vertex takes its place and skin from the other edge (one side of each pair of edges). */
export function seamTakes(SM, panel, s) {
  const k = seamKey(panel, SM[s]);
  return k > seamKey(panel, SM[s + 1]) && k > seamKey(panel, SM[s + 2]);
}
/** (the entries of each side: the taking side's in the order of its key, so what it takes from is final first) */
function seamSides(SM, panel) {
  const take = [], keep = [];
  for (let s = 0; s < (SM?.length ?? 0); s += 4) (seamTakes(SM, panel, s) ? take : keep).push(s);
  take.sort((a, b) => seamKey(panel, SM[a]) - seamKey(panel, SM[b]));
  return { take, keep };
}
/** The seams drawn onto each other (passes, half the way each; a pinned vertex not moved). */
function closeSeams(pos, SM, pin, passes) {
  for (let pass = 0; pass < passes; pass++)
    for (let s = 0; s < SM.length; s += 4) {
      const v = SM[s] * 3, j0 = SM[s + 1] * 3, j1 = SM[s + 2] * 3, f = SM[s + 3];
      if (pin[v / 3]) continue;
      for (let q = 0; q < 3; q++) {
        const t = pos[j0 + q] * (1 - f) + pos[j1 + q] * f;
        const d = (t - pos[v + q]) * 0.5;
        pos[v + q] += d;
        if (!pin[j0 / 3]) pos[j0 + q] -= d * (1 - f);
        if (!pin[j1 / 3]) pos[j1 + q] -= d * f;
      }
    }
}
/** The taking side of every seam put exactly on the other side's edge (pos changed in place). → the widest gap closed (m). */
export function weldSeams(SM, panel, pos) {
  if (!SM?.length) return 0;
  const { take, keep } = seamSides(SM, panel);
  let worst = 0;
  const snap = (s, k = 1) => {
    const v = SM[s] * 3, j0 = SM[s + 1] * 3, j1 = SM[s + 2] * 3, f = SM[s + 3];
    let d2 = 0;
    for (let q = 0; q < 3; q++) {
      const t = pos[j0 + q] * (1 - f) + pos[j1 + q] * f;
      d2 += (t - pos[v + q]) ** 2;
      pos[v + q] += (t - pos[v + q]) * k;
    }
    return Math.sqrt(d2);
  };
  for (const s of take) worst = Math.max(worst, snap(s));
  // (the kept side's vertices between the taking side's drawn onto its edge too, half way, and the taking side put back
  // on it: the two edges one line, not a polyline and the chords across it)
  for (let pass = 0; pass < 4; pass++) {
    for (const s of keep) snap(s, 0.5);
    for (const s of take) snap(s);
  }
  return worst;
}
/** The skin of both sides of every seam made one (si, sw: 4 a vertex, changed in place): the kept side half the other's, the taking side the kept side's along its edge. */
export function weldSeamSkin(SM, panel, si, sw, passes = 6) {
  if (!SM?.length) return;
  const { take, keep } = seamSides(SM, panel);
  const W = new Map();
  const add = (i, k) => {
    for (let q = 0; q < 4; q++) if (sw[i * 4 + q] > 0) W.set(si[i * 4 + q], (W.get(si[i * 4 + q]) ?? 0) + sw[i * 4 + q] * k);
  };
  const put = (i) => {
    const top = [...W].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const s = top.reduce((a, x) => a + x[1], 0) || 1;
    for (let q = 0; q < 4; q++) (si[i * 4 + q] = top[q]?.[0] ?? 0), (sw[i * 4 + q] = top[q] ? top[q][1] / s : 0);
  };
  const si0 = si.slice(), sw0 = sw.slice();
  const add0 = (i, k) => {
    for (let q = 0; q < 4; q++) if (sw0[i * 4 + q] > 0) W.set(si0[i * 4 + q], (W.get(si0[i * 4 + q]) ?? 0) + sw0[i * 4 + q] * k);
  };
  for (const s of keep) {
    W.clear();
    const f = SM[s + 3];
    add0(SM[s], 0.5);
    add0(SM[s + 1], 0.5 * (1 - f));
    add0(SM[s + 2], 0.5 * f);
    put(SM[s]);
  }
  const takeAll = () => {
    for (const s of take) {
      W.clear();
      const f = SM[s + 3];
      add(SM[s + 1], 1 - f);
      add(SM[s + 2], f);
      put(SM[s]);
    }
  };
  takeAll();
  // (where the skin changes fast along a seam (an armhole from the chest to the upper arm) the kept side's vertices
  // between the taking side's drawn to its line too, half way a pass: the two sides move as one line)
  for (let pass = 0; pass < passes; pass++) {
    for (const s of keep) {
      W.clear();
      const f = SM[s + 3];
      add(SM[s], 0.5);
      add(SM[s + 1], 0.5 * (1 - f));
      add(SM[s + 2], 0.5 * f);
      put(SM[s]);
    }
    takeAll();
  }
}

/* ---------- tucked in (FEAT-353) ---------- */
/**
 * A shirt tucked into his breeches (src/files/rules/garments.json tuck): put on before them (clothPattern.js layered),
 * its tail cut short TUCK.below under their waist, inside them. Worn over them, its tail hung 28 cm over the seat and
 * the thighs, skinned with his hips while the breeches went with his thighs, and they came through it ("the pants
 * going through the white shirt"); tucked, the two lie on his skin together and are skinned alike.
 */
export const TUCK = GARMENT_RULES.tuck;
/** How far a sleeve's cloth may move in a step of the drape (FEAT-257: falling free it went through his bent forearm). */
export const FALL = GARMENT_RULES.fall;
/** The waist of what he wears on his legs (bind pose y, m: the highest top of its leg panels), null: nothing. */
export function legsWaist(gs) {
  let y = null;
  for (const g of gs)
    if (!g.tuck && !g.shell && onLegs(g))
      for (const p of g.panels) {
        if (p.part !== 'legL' && p.part !== 'legR') continue;
        const v0 = Math.min(...p.pts.map((q) => q[1]));
        const w = frameAt(p.part, p.y + v0).o[1];
        if (y == null || w > y) y = w;
      }
  return y;
}
/** A garment's torso panels cut off at height y (bind pose, m): their outline's points below it brought up to it. */
export function tuckedPanels(g, y) {
  const vAt = (p) => {
    // (the torso's frame runs down from his neck: the first place along it at or under y)
    for (let v = 0; v < 1.4; v += 0.005) if (frameAt('torso', p.y + v).o[1] <= y) return v;
    return 1.4;
  };
  return {
    ...g,
    panels: g.panels.map((p) => {
      if (p.part !== 'torso') return p;
      const vm = vAt(p);
      return p.pts.some((q) => q[1] > vm) ? { ...p, pts: p.pts.map((q) => (q[1] > vm ? [q[0], vm, q[2]] : q)) } : p;
    }),
  };
}

/**
 * A band round his waist (a template's atWaist: the place down his torso of its band's middle, FEAT-361: the sash, the
 * waistband over a tucked shirt) with its torso panels moved so that middle is at y, the waist of what he wears on his
 * legs (legsWaist); as it is when he wears nothing there.
 */
export function atWaist(g, y) {
  const s0 = CLOTH_TEMPLATES[g?.t]?.atWaist;
  if (s0 == null || y == null || g.shell) return g;
  let s = 0;
  while (s < 1.4 && frameAt('torso', s).o[1] > y) s += 0.0025;
  const dy = Math.round((s - s0) * 1000) / 1000;
  return dy ? { ...g, panels: g.panels.map((p) => (p.part === 'torso' ? { ...p, y: p.y + dy } : p)) } : g;
}
/**
 * The cloth held clear of the garments under it by their faces (FEAT-361; garments.json clear: a neckerchief over the
 * collar, a sash and a waistband over the shirt and the trousers): each vertex's nearest point on the triangles under it
 * (within reach), and where it lies nearer than gap in front of that face (or up to reach behind it) it is put gap out
 * along the face's normal; each garment under it by its own nearest face (a shirt bloused out over the trousers at his
 * back: the trousers' face the nearest, the shirt's further out), the most of their pushes; a few passes. The layers' push (layerPush) goes by the nearest vertex under it, whose plane
 * left a coarse collar's faces between its vertices through the scarf, which flickered as the two crossed.
 * unders: [{ pos, nrm, idx, n }]. o: { passes, cross (garments.json clear.cross: every face it lies behind, not only the
 * nearest), out (n × 3: each vertex's outward way, the body's normal under it: a face's front is the side it faces;
 * else its vertices' normals say, which a crumpled fold turns in) }. → how many vertices it moved.
 */
export function clearOver(unders, pos, n, gap, o = {}) {
  if (!unders?.length || !(gap > 0)) return 0;
  const passes = o.passes ?? CLEAR_RULE.passes, cross = o.cross ?? CLEAR_RULE.cross, out = o.out ?? null;
  const H = CLEAR_RULE.reach, reach = CLEAR_RULE.reach, cell = new Map();
  const C = (v) => Math.floor(v / H) + 512;
  // (each face in every cell its box touches)
  for (const [u, D] of unders.entries()) {
    if (!D?.idx) continue;
    const P = D.pos, I = D.idx;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const lo = [0, 1, 2].map((q) => C(Math.min(P[a + q], P[b + q], P[c + q]))), hi = [0, 1, 2].map((q) => C(Math.max(P[a + q], P[b + q], P[c + q])));
      for (let x = lo[0]; x <= hi[0]; x++)
        for (let y = lo[1]; y <= hi[1]; y++)
          for (let z = lo[2]; z <= hi[2]; z++) {
            const k = x * 1048576 + y * 1024 + z;
            let L = cell.get(k);
            if (!L) cell.set(k, (L = []));
            L.push(u, t);
          }
    }
  }
  if (!cell.size) return 0;
  const U = unders.length, bc = [0, 0, 0], moved = new Uint8Array(n);
  const best = new Float64Array(U), bt = new Int32Array(U), bb = new Float64Array(U * 3);
  for (let pass = 0; pass < passes; pass++)
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      const cx = Math.floor(x / H), cy = Math.floor(y / H), cz = Math.floor(z / H);
      best.fill(reach * reach);
      bt.fill(-1);
      let k = 0, kx = 0, ky = 0, kz = 0;
      // (the push out of one face: its normal turned the way its vertices' (outward) normals are, and how far in front
      // of it the vertex lies; the most of them kept)
      const push = (D, t, b0, b1, b2) => {
        const P = D.pos, N = D.nrm, I = D.idx, A = I[t] * 3, B = I[t + 1] * 3, C = I[t + 2] * 3;
        const ux = P[B] - P[A], uy = P[B + 1] - P[A + 1], uz = P[B + 2] - P[A + 2], vx = P[C] - P[A], vy = P[C + 1] - P[A + 1], vz = P[C + 2] - P[A + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz);
        if (!(l > 1e-12)) return;
        // (its front: the way out from his body where that is known (the loose trousers' crumpled seat had faces turned in,
        // whose fronts faced his body: the waistcoat over them was pushed in, not out), else its vertices' normals)
        // (unless its own way is across the face, within clear.facing of it: then the face's own vertices' normals say; the
        // neckerchief's lower edge, turned down over the shirt's shoulder, lay across its faces and was pushed 4 mm into
        // it, FEAT-291 WP-NECKFIT)
        const ox = out ? out[i * 3] : 0, oy = out ? out[i * 3 + 1] : 0, oz = out ? out[i * 3 + 2] : 0;
        const fo = nx * ox + ny * oy + nz * oz;
        const facing = (ox || oy || oz) && Math.abs(fo) > FACING * l * Math.hypot(ox, oy, oz) ? fo : nx * (N[A] + N[B] + N[C]) + ny * (N[A + 1] + N[B + 1] + N[C + 1]) + nz * (N[A + 2] + N[B + 2] + N[C + 2]);
        const sg = facing < 0 ? -1 / l : 1 / l;
        (nx *= sg), (ny *= sg), (nz *= sg);
        const qx = P[A] * b0 + P[B] * b1 + P[C] * b2, qy = P[A + 1] * b0 + P[B + 1] * b1 + P[C + 1] * b2, qz = P[A + 2] * b0 + P[B + 2] * b1 + P[C + 2] * b2;
        const sd = (x - qx) * nx + (y - qy) * ny + (z - qz) * nz;
        if (sd >= gap || sd < -reach || gap - sd <= k) return;
        (k = gap - sd), (kx = nx), (ky = ny), (kz = nz);
      };
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let c = -1; c <= 1; c++) {
            const L = cell.get((cx + a + 512) * 1048576 + (cy + b + 512) * 1024 + (cz + c + 512));
            if (L)
              for (let q = 0; q < L.length; q += 2) {
                const u = L[q], D = unders[u], t = L[q + 1], I = D.idx;
                const d = closestOnTri(x, y, z, D.pos, I[t] * 3, I[t + 1] * 3, I[t + 2] * 3, bc);
                if (d < best[u]) (best[u] = d), (bt[u] = t), (bb[u * 3] = bc[0]), (bb[u * 3 + 1] = bc[1]), (bb[u * 3 + 2] = bc[2]);
                // (a face it is behind, over it within reach and not only its nearest: where a garment's two panels cross
                // (the trousers' back panels at the seat's centre seam), the nearest face was the one under, and the
                // waistcoat stayed behind the one over it, which came through: FEAT-361, WP-KITFIX2)
                if (cross && d < reach * reach && bc[0] > 0 && bc[1] > 0 && bc[2] > 0) push(D, t, bc[0], bc[1], bc[2]);
              }
          }
      for (let u = 0; u < U; u++) if (bt[u] >= 0) push(unders[u], bt[u], bb[u * 3], bb[u * 3 + 1], bb[u * 3 + 2]);
      if (!(k > 0)) continue;
      pos[i * 3] += kx * k;
      pos[i * 3 + 1] += ky * k;
      pos[i * 3 + 2] += kz * k;
      moved[i] = 1;
    }
  let m = 0;
  for (let i = 0; i < n; i++) m += moved[i];
  return m;
}
/**
 * The other way round (FEAT-361, WP-KITFIX2): the garments under one held behind its faces. clearOver moves the cloth
 * over by the faces under it, but a vertex of what is under it can still stand out between the coarser cloth's
 * vertices (the shirt's sleeve cap and its front at the waistcoat's armholes came through it in patches, front and
 * back): each vertex of each garment under it whose nearest point on a face of it is inside that face (not at its
 * edge: a sleeve out through its armhole is not under it), and lies in front of it or less than gap behind it, is put
 * gap behind it along the face's normal (the most of its faces' pulls; a few passes). over: { pos, idx, n, nrm };
 * out: over's vertices' outward ways (the body's normals: a face's front the side it faces), else its nrm.
 * → how many vertices it moved.
 */
/**
 * A garment's border (its open edges: each used by one face): { edge (a set of a*n+b, a < b), vert (its vertices) }.
 */
function borderOf(idx, n) {
  const cnt = new Map();
  for (let t = 0; t < idx.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = Math.min(idx[t + k], idx[t + ((k + 1) % 3)]), b = Math.max(idx[t + k], idx[t + ((k + 1) % 3)]);
      cnt.set(a * n + b, (cnt.get(a * n + b) ?? 0) + 1);
    }
  const edge = new Set(), vert = new Uint8Array(n);
  for (const [k, c] of cnt) if (c === 1) edge.add(k), (vert[Math.floor(k / n)] = 1), (vert[k % n] = 1);
  return { edge, vert };
}
/**
 * Whether a point lies under a face of a garment (or over it): its nearest point inside the face, or on an edge or a
 * vertex the face shares with the next (no border there), or at the garment's border with the way to it near the face's
 * normal (garments.json clear.edge: the least cosine; the shirt at the waistcoat's armholes lay under its edge), not
 * beside it (a sleeve out through the armhole). bc: the nearest point's barycentrics on face t; sd: its height over it.
 */
function covers(Bd, I, n, t, bc, sd, d2) {
  if (bc[0] > 0 && bc[1] > 0 && bc[2] > 0) return true;
  const on = [0, 1, 2].filter((c) => bc[c] > 0).map((c) => I[t + c]);
  const inner = on.length === 2 ? !Bd.edge.has(Math.min(on[0], on[1]) * n + Math.max(on[0], on[1])) : on.length === 1 ? !Bd.vert[on[0]] : false;
  return inner || sd * sd >= CLEAR_RULE.edge * CLEAR_RULE.edge * d2;
}
/**
 * What is under a garment held gap (m) behind its faces (FEAT-361, WP-KITFIX2; garments.json clear.under): each vertex
 * of the garments under it (in their layer order, the outermost last) that its faces cover and that lies less than its
 * depth behind them is pulled back to it; each garment further under by clear.layer (m) more than the next over it, so
 * the shirt stays behind the breeches it is tucked into. over: { pos, idx, n, nrm }; o.out: its faces' way out by
 * vertex. → how many vertices it moved.
 */
export function clearUnder(over, unders, gap, o = {}) {
  if (!over?.idx || !unders?.length || !(gap > 0)) return 0;
  const passes = o.passes ?? 2, reach = CLEAR_RULE.reach, H = reach, P = over.pos, I = over.idx, N = o.out ?? over.nrm;
  const on = over.n ?? P.length / 3, Bd = borderOf(I, on);
  const cell = new Map(), key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512);
  // (each face's front normal and its cells)
  const FN = new Float64Array(I.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (!(l > 1e-12)) continue;
    const f = N ? nx * (N[a] + N[b] + N[c]) + ny * (N[a + 1] + N[b + 1] + N[c + 1]) + nz * (N[a + 2] + N[b + 2] + N[c + 2]) : 1;
    const sg = f < 0 ? -1 / l : 1 / l;
    (FN[t] = nx * sg), (FN[t + 1] = ny * sg), (FN[t + 2] = nz * sg);
    const lo = [0, 1, 2].map((q) => Math.floor(Math.min(P[a + q], P[b + q], P[c + q]) / H)), hi = [0, 1, 2].map((q) => Math.floor(Math.max(P[a + q], P[b + q], P[c + q]) / H));
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
      const k = key(x, y, z);
      let L = cell.get(k);
      if (!L) cell.set(k, (L = []));
      L.push(t);
    }
  }
  if (!cell.size) return 0;
  const bc = [0, 0, 0];
  let m = 0;
  for (let u = 0; u < unders.length; u++) {
    const U = unders[u];
    if (!U?.pos) continue;
    // (its depth: a layer step more for each garment between it and the one over them all, a shell (the boots) not one)
    let rank = 0;
    for (let v = u + 1; v < unders.length; v++) if (unders[v]?.pos && !unders[v].shell) rank++;
    const depth = gap + (CLEAR_RULE.layer ?? 0) * rank;
    const Q = U.pos, n = U.n ?? Q.length / 3, moved = new Uint8Array(n);
    // (not its parts that stand out of the garment over it: a collar above a waistcoat's neckline, garments.json clear.stands)
    const PP = U.panelParts, stands = PP && U.panel ? new Set(CLEAR_RULE.stands?.[over.t] ?? []) : null;
    const K = new Float32Array(n), KD = new Float32Array(n * 3), SM = U.seams ?? [], band = (CLEAR_RULE.pinned ?? []).includes(U.t);
    for (let pass = 0; pass < passes; pass++) {
      K.fill(0);
      for (let i = 0; i < n; i++) {
        // (nor a band pinned at his waist, garments.json clear.pinned: a waistband pulled in sank into the tucked shirt below it)
        if ((stands?.size && stands.has(PP[U.panel[i]])) || (band && U.pin?.[i])) continue;
        const x = Q[i * 3], y = Q[i * 3 + 1], z = Q[i * 3 + 2];
        const cx = Math.floor(x / H), cy = Math.floor(y / H), cz = Math.floor(z / H);
        let k = 0, kx = 0, ky = 0, kz = 0;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
          const L = cell.get(key(cx + a, cy + b, cz + c));
          if (L)
            for (const t of L) {
              const d = closestOnTri(x, y, z, P, I[t] * 3, I[t + 1] * 3, I[t + 2] * 3, bc);
              if (d >= reach * reach) continue;
              const A = I[t] * 3, B = I[t + 1] * 3, C = I[t + 2] * 3;
              const qx = P[A] * bc[0] + P[B] * bc[1] + P[C] * bc[2], qy = P[A + 1] * bc[0] + P[B + 1] * bc[1] + P[C + 1] * bc[2], qz = P[A + 2] * bc[0] + P[B + 2] * bc[1] + P[C + 2] * bc[2];
              const sd = (x - qx) * FN[t] + (y - qy) * FN[t + 1] + (z - qz) * FN[t + 2];
              if (!covers(Bd, I, on, t, bc, sd, d)) continue;
              if (sd <= -depth || sd > reach || sd + depth <= k) continue;
              (k = sd + depth), (kx = FN[t]), (ky = FN[t + 1]), (kz = FN[t + 2]);
            }
        }
        // (not into his body: in the fit, kept clear.floor (m) out of it; the shirt's neckline pulled in under the
        // waistcoat's had drawn its collar into the ICT neck)
        if (k > 0 && o.body) {
          const b = o.body(x - kx * k, y - ky * k, z - kz * k), fl = CLEAR_RULE.floor ?? 0;
          if (b != null && b < fl) k -= fl - b;
        }
        if (k > 0) (K[i] = k), (KD[i * 3] = kx), (KD[i * 3 + 1] = ky), (KD[i * 3 + 2] = kz);
      }
      // (a seam's two sides pulled as the one pulled less: the shirt's body pulled in at the armhole and not its sleeve
      // had parted their seam 3.3 cm)
      for (let r = 0; r < 2; r++)
        for (let q = 0; q < SM.length; q += 4) {
          const v = SM[q], j = SM[q + 3] < 0.5 ? SM[q + 1] : SM[q + 2], w = SM[q + 3] < 0.5 ? SM[q + 2] : SM[q + 1];
          const lo = Math.min(K[v], K[j], K[w]);
          for (const i of [v, j, w]) if (K[i] > lo) K[i] = lo;
        }
      for (let i = 0; i < n; i++) {
        if (!(K[i] > 0)) continue;
        for (let c = 0; c < 3; c++) Q[i * 3 + c] -= KD[i * 3 + c] * K[i];
        moved[i] = 1;
      }
    }
    for (let i = 0; i < n; i++) m += moved[i];
  }
  return m;
}
/**
 * What is under a garment skinned as it is there (FEAT-361, WP-KITFIX2): each vertex of the garments under it whose
 * nearest point on its faces is inside a face and within near (m) of it takes the skin at that point (its three
 * vertices' weights by the point's barycentrics, the four largest). The waistcoat over the shirt was skinned as the
 * shirt's nearest few vertices, blended, while the shirt there kept the body's own (the arm's share rising fast at the
 * armholes): posed, the shirt came 1-1.4 cm through the waistcoat's front at the armholes. Under it, the two now move
 * as one. over: { pos, idx, n, si, sw, part }; unders: [{ pos, n, si, sw, part }] (changed in place; part: partKinds). → how many vertices it skinned.
 */
export function skinUnder(over, unders, near) {
  if (!over?.idx || !over.si || !unders?.length || !(near > 0)) return 0;
  const P = over.pos, I = over.idx, H = Math.max(near, 0.01), cell = new Map(), key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512);
  const on = over.n ?? P.length / 3, Bd = borderOf(I, on);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const lo = [0, 1, 2].map((q) => Math.floor(Math.min(P[a + q], P[b + q], P[c + q]) / H)), hi = [0, 1, 2].map((q) => Math.floor(Math.max(P[a + q], P[b + q], P[c + q]) / H));
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
      const k = key(x, y, z);
      let L = cell.get(k);
      if (!L) cell.set(k, (L = []));
      L.push(t);
    }
  }
  const bc = [0, 0, 0], bb = [0, 0, 0], W = new Map();
  let m = 0;
  for (const U of unders) {
    if (!U?.si || !U.sw) continue;
    const Q = U.pos, n = U.n ?? Q.length / 3;
    for (let i = 0; i < n; i++) {
      const x = Q[i * 3], y = Q[i * 3 + 1], z = Q[i * 3 + 2];
      const cx = Math.floor(x / H), cy = Math.floor(y / H), cz = Math.floor(z / H);
      let best = near * near, bt = -1;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        const L = cell.get(key(cx + a, cy + b, cz + c));
        if (L)
          for (const t of L) {
            const d = closestOnTri(x, y, z, P, I[t] * 3, I[t + 1] * 3, I[t + 2] * 3, bc);
            if (d < best) (best = d), (bt = t), (bb[0] = bc[0]), (bb[1] = bc[1]), (bb[2] = bc[2]);
          }
      }
      // (under its face (or its edge): beside it (a sleeve out through the armhole) what is under it keeps its own; and of
      // the same part (the trunk, each arm): a sleeve in the armpit under the waistcoat's side keeps the arm's. The
      // trunk's cloth under a sleeve takes the sleeve's (clear.trunkUnderSleeve, WP-FIT4): in his armpit the coat's
      // sleeve went in with the arm as he lowered it and the shirt's side kept the chest's, out through it on 80 rays)
      if (bt < 0 || (over.part && U.part && over.part[I[bt]] !== U.part[i] && !(CLEAR_RULE.trunkUnderSleeve && U.part[i] === 0))) continue;
      {
        const A = I[bt] * 3, B = I[bt + 1] * 3, C = I[bt + 2] * 3;
        const ux = P[B] - P[A], uy = P[B + 1] - P[A + 1], uz = P[B + 2] - P[A + 2], vx = P[C] - P[A], vy = P[C + 1] - P[A + 1], vz = P[C + 2] - P[A + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
        const qx = P[A] * bb[0] + P[B] * bb[1] + P[C] * bb[2], qy = P[A + 1] * bb[0] + P[B + 1] * bb[1] + P[C + 1] * bb[2], qz = P[A + 2] * bb[0] + P[B + 2] * bb[1] + P[C + 2] * bb[2];
        if (!covers(Bd, I, on, bt, bb, ((x - qx) * nx + (y - qy) * ny + (z - qz) * nz) / l, best)) continue;
      }
      W.clear();
      for (let c = 0; c < 3; c++) {
        const j = I[bt + c] * 4;
        for (let q = 0; q < 4; q++) if (over.sw[j + q] > 0) W.set(over.si[j + q], (W.get(over.si[j + q]) ?? 0) + over.sw[j + q] * bb[c]);
      }
      const top = [...W].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const s = top.reduce((a, t) => a + t[1], 0) || 1;
      for (let q = 0; q < 4; q++) (U.si[i * 4 + q] = top[q]?.[0] ?? 0), (U.sw[i * 4 + q] = top[q] ? top[q][1] / s : 0);
      m++;
    }
  }
  return m;
}
/**
 * A garment's skin smoothed along its edges (passes of each vertex's weights averaged with its neighbours', half and
 * half; the four largest kept): its faces then span little of a bone's share, so they bend as what is under them does.
 * only (a Set of bone indices, or null: every bone): just those bones' share smoothed (the arms'), the rest of each
 * vertex's weight split among its other bones as its own was (WP-HUMANWORDS: the waistcoat's chest and spine split, smoothed
 * eight passes from its hem up, had taken the spine's share up under a woman's bust; posed, her bust (her skin's chest)
 * came through it below the breast, a dark tear in the vest).
 */
export function smoothSkin(E, n, si, sw, passes, only = null) {
  const nb = Array.from({ length: n }, () => []);
  for (let e = 0; e < E.length; e += 2) nb[E[e]].push(E[e + 1]), nb[E[e + 1]].push(E[e]);
  const W = new Map();
  for (let p = 0; p < passes; p++) {
    const si2 = si.slice(), sw2 = sw.slice();
    for (let i = 0; i < n; i++) {
      if (!nb[i].length) continue;
      W.clear();
      for (let q = 0; q < 4; q++) if (sw[i * 4 + q] > 0) W.set(si[i * 4 + q], (W.get(si[i * 4 + q]) ?? 0) + sw[i * 4 + q] * 0.5);
      const f = 0.5 / nb[i].length;
      for (const j of nb[i]) for (let q = 0; q < 4; q++) if (sw[j * 4 + q] > 0) W.set(si[j * 4 + q], (W.get(si[j * 4 + q]) ?? 0) + sw[j * 4 + q] * f);
      if (only) {
        // (the smoothed share of the bones given; what is left split as the vertex's own other bones split it)
        let S = 0, O = 0;
        for (const [b, w] of W) if (only.has(b)) S += w;
        for (let q = 0; q < 4; q++) if (sw[i * 4 + q] > 0 && !only.has(si[i * 4 + q])) O += sw[i * 4 + q];
        if (O > 0) {
          for (const b of [...W.keys()]) if (!only.has(b)) W.delete(b);
          const k = Math.max(0, 1 - Math.min(1, S)) / O;
          for (let q = 0; q < 4; q++) if (sw[i * 4 + q] > 0 && !only.has(si[i * 4 + q])) W.set(si[i * 4 + q], (W.get(si[i * 4 + q]) ?? 0) + sw[i * 4 + q] * k);
        }
      }
      const top = [...W].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const t = top.reduce((a, x) => a + x[1], 0) || 1;
      for (let q = 0; q < 4; q++) (si2[i * 4 + q] = top[q]?.[0] ?? 0), (sw2[i * 4 + q] = top[q] ? top[q][1] / t : 0);
    }
    si.set(si2);
    sw.set(sw2);
  }
}
/** (garments.json clear: each template's gap over the garments under it, by their faces; reach and passes) */
export const CLEAR_RULE = GARMENT_RULES.clear;
const FACING = CLEAR_RULE.facing ?? 0;
const CLEAR = CLEAR_RULE.gap;
/** (garments.json clear.under: the templates that also hold what is under them behind them and skin it as them) */
const HOLDS = { has: (t) => (CLEAR_RULE.under ?? []).includes(t) };
/** (garments.json clear.smoothBones: the bones whose share a garment's skin smoothing evens out; null: every bone's) */
export const SMOOTH_ONLY = CLEAR_RULE.smoothBones ? new Set(CLEAR_RULE.smoothBones.map((b) => BONE_NAMES.indexOf(b)).filter((i) => i >= 0)) : null;
/**
 * The seat's two back panels each kept on its own side of its centre seam (FEAT-361, WP-PIRATEKIT; garments.json seat): a
 * loose pair's back panels are placed round each leg wider than the leg is from his middle and settled crossing at the
 * seam, the one over the other (the pirate's trousers, ease 0.3: by up to 7 cm). The seam's line behind him (x by height,
 * from the vertices of the seam between the two panels); each other vertex of either panel behind him and past that line
 * at its height put back on it, seat.margin on its own side (a leg's panel on legL: +x; on legR: −x), and no nearer him than
 * the seam is there (the fold stands at the seam, not in the cleft of his seat); only where one is past it by more than
 * seat.least (a close pair, the breeches, left as it was). → how many moved.
 */
export const SEAT_RULE = GARMENT_RULES.seat;
/** (garments.json headCloth.snug: the garments laid at their own thickness off his skin, layerOffsets) */
const SNUG = new Set(GARMENT_RULES.headCloth?.snug ?? []);
/** (garments.json headCloth.hug: the head cloths fitted down onto his head, hugHead) */
export const HUG_RULE = GARMENT_RULES.headCloth?.hug ?? null;
/**
 * A head cloth fitted down onto the head he is drawn with (FEAT-361, WP-PIRATEKIT2; garments.json headCloth.hug; in
 * fitDrapes, after the push out of him, in the space he is fitted in): the bandana is draped on the drape's ellipsoid and
 * stood up to 3 cm off his ICT head's crown, its knot 4 cm behind his head (fitDrapes only pushed out). Each vertex of a
 * panel on his head (part head) that does not hang live, further off him than its offset and hug.gap, brought in along
 * his skin's way out at its nearest point to that (at most hug.most); the knot's panel (hug.knot) moved whole, by its top's
 * mean, so its top stands headCloth.bandana.knot.lift over the cloth, and any of it then in him pushed out to its offset.
 * F: the fit's arrays for the drape (has, sd, tri, bar, nn: each vertex's nearest point of the body, refreshed for those
 * moved). → { moved, pull (m in, by vertex: its depth less that) } or null (not a hugged template).
 */
export function hugHead(D, pos, B, F, R = HUG_RULE) {
  if (!R || !D?.panelParts || !R.templates?.includes(D.t) || !B?.n) return null;
  const n = D.n, off = D.off ?? 0.006, { has, sd, tri, bar, nn } = F, Q = { a: 0, b: 0, c: 0, u: 0, v: 0, w: 0, n: [0, 0, 0], sd: 0 };
  const parts = D.panelParts, names = D.panelNames ?? [], knot = names.indexOf(R.knot);
  const lift = GARMENT_RULES.headCloth?.bandana?.knot?.lift ?? 0;
  const pull = new Float32Array(n);
  const again = (i) => {
    if (!nearestBody(B, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], Q)) return false;
    has[i] = 1;
    sd[i] = Q.sd;
    (tri[i * 3] = Q.a), (tri[i * 3 + 1] = Q.b), (tri[i * 3 + 2] = Q.c);
    (bar[i * 3] = Q.u), (bar[i * 3 + 1] = Q.v), (bar[i * 3 + 2] = Q.w);
    (nn[i * 3] = Q.n[0]), (nn[i * 3 + 1] = Q.n[1]), (nn[i * 3 + 2] = Q.n[2]);
    return true;
  };
  let moved = 0;
  // (the crown: each vertex on his head, not hanging live, in to its offset)
  for (let i = 0; i < n; i++) {
    const p = D.panel[i];
    if (p === knot || parts[p] !== 'head' || (D.live?.[i] ?? 0) > 0 || !has[i]) continue;
    const k = Math.min(R.most, sd[i] - off - R.gap);
    if (!(k > 0)) continue;
    for (let q = 0; q < 3; q++) pos[i * 3 + q] -= nn[i * 3 + q] * k;
    pull[i] = k;
    again(i);
    moved++;
  }
  // (the knot and its tails moved whole, by its top's way in: its top lift over the cloth)
  if (knot >= 0) {
    const way = [0, 0, 0];
    let k = 0, c = 0;
    for (let i = 0; i < n; i++) {
      if (D.panel[i] !== knot || !D.pin?.[i] || !has[i]) continue;
      k += sd[i] - off - lift - R.gap;
      for (let q = 0; q < 3; q++) way[q] += nn[i * 3 + q];
      c++;
    }
    const l = Math.hypot(way[0], way[1], way[2]);
    k = c ? Math.min(R.most, k / c) : 0;
    if (k > 0 && l > 0) {
      for (let i = 0; i < n; i++) {
        if (D.panel[i] !== knot) continue;
        for (let q = 0; q < 3; q++) pos[i * 3 + q] -= (way[q] / l) * k;
        moved++;
        // (none of it in him: its tails hang by his neck)
        if (!again(i)) continue;
        const o = sd[i] < off ? off - sd[i] : 0;
        if (o > 0) {
          for (let q = 0; q < 3; q++) pos[i * 3 + q] += nn[i * 3 + q] * o;
          sd[i] += o;
        }
        pull[i] = k - o;
      }
    }
  }
  return { moved, pull };
}
/** (seatSides on a drape, by its panels' names and parts: after what is over it moved it) */
const seatAgain = (D) => !!D?.panelNames && D.seams?.length && D.panel && seatSides({ panels: D.panelNames.map((n, i) => ({ n, part: D.panelParts?.[i] })) }, D.pos, D.panel, D.n, D.seams);
export function seatSides(g, pos, panel, n, SM) {
  const R = SEAT_RULE;
  if (!R || !SM?.length || !g?.panels) return 0;
  const ids = R.panels.map((nm) => g.panels.findIndex((p) => p.n === nm));
  if (ids.some((i) => i < 0)) return 0;
  const side = ids.map((i) => (g.panels[i].part === 'legR' ? -1 : 1));
  if (side[0] === side[1]) return 0;
  const on = new Uint8Array(n), line = [];
  for (let s = 0; s < SM.length; s += 4) {
    const v = SM[s], j0 = SM[s + 1], j1 = SM[s + 2];
    const a = ids.indexOf(panel[v]), b = ids.indexOf(panel[j0]);
    if (a < 0 || b < 0 || a === b) continue;
    on[v] = on[j0] = on[j1] = 1;
    if (pos[v * 3 + 2] < R.back) line.push([pos[v * 3 + 1], pos[v * 3], pos[v * 3 + 2]]);
  }
  if (line.length < 2) return 0;
  line.sort((p, q) => p[0] - q[0]);
  const lo = line[0][0], hi = line[line.length - 1][0];
  // (the seam's x and z at a height)
  const at = (y, c) => {
    if (y <= lo) return line[0][c];
    for (let k = 1; k < line.length; k++) if (y <= line[k][0]) return line[k - 1][c] + ((line[k][c] - line[k - 1][c]) * (y - line[k - 1][0])) / (line[k][0] - line[k - 1][0] || 1);
    return line[line.length - 1][c];
  };
  // (the vertices past it; none moved unless one is past by more than seat.least: a close pair's seam as it was)
  const past = [];
  let worst = 0;
  for (let i = 0; i < n; i++) {
    const k = ids.indexOf(panel[i]);
    if (k < 0 || on[i] || pos[i * 3 + 2] >= R.back) continue;
    const y = pos[i * 3 + 1];
    if (y < lo - R.margin * 10 || y > hi + R.margin * 10) continue;
    const d = (at(y, 1) - pos[i * 3]) * side[k];
    if (d + R.margin <= 0) continue;
    past.push(i);
    worst = Math.max(worst, d);
  }
  if (worst <= R.least) return 0;
  let moved = 0;
  for (const i of past) {
    const k = ids.indexOf(panel[i]), y = pos[i * 3 + 1];
    const lim = at(y, 1) + side[k] * R.margin;
    // (put on its side of the seam, and no nearer him than the seam is there: the fold stands at the seam, not in the
    // cleft of his seat)
    pos[i * 3] = lim;
    pos[i * 3 + 2] = Math.min(pos[i * 3 + 2], at(y, 2));
    moved++;
  }
  return moved;
}
/* ---------- the drape ---------- */
const DEF = { h: 0.025, steps: 70, iters: 12, gravity: -9.8, dt: 1 / 60 };
/** The layers' offsets: each garment's off (m) out from the skin (half its thickness + those under it + a gap each). */
export function layerOffsets(gs) {
  let under = 0;
  return gs.map((g) => {
    const t = (g.thick ?? 1) / 1000;
    // (a snug garment, the bandana, the baldric: at its own thickness off his skin, not over every layer of his trunk (the
    // bandana had stood 3 cm off his crown over the pirate's shirt, waistcoat, sash and baldric), nor under the next one;
    // what is under it it is held over by their faces, garments.json clear.gap; headCloth.snug, FEAT-361 WP-PIRATEKIT)
    if (SNUG.has(g.t)) return t / 2 + 0.004;
    const o = under + t / 2 + 0.004;
    under += t + 0.003;
    return o;
  });
}

/**
 * A garment draped on the body (opts: L his layers (sim/bodyLayers.js), off (m: its offset from the
 * skin), h (the mesh's spacing), steps, iters, kit ({ y0, y1, cap }: what is under a plate carrier
 * held within cap of the skin there), extra (a function p → distance of what else it drapes over:
 * a breastplate), grow (overrides L)). → the drape (see the head of the file); null for a shell
 * with no panels (shellDrape).
 */
export function drapeGarment(g, opts = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (g.shell) return shellDrape(g, opts);
  const g0 = g;
  if (g.tuck && opts.tuckTo != null) g = tuckedPanels(g, opts.tuckTo);
  const O = { ...DEF, ...opts };
  const mat = CLOTH_MATERIALS[g.mat] ?? CLOTH_MATERIALS.cotton;
  const grow = opts.grow !== undefined ? opts.grow : growOf(opts.L ?? null);
  const off = O.off ?? (g.thick ?? mat.thick) / 2000 + 0.004;
  const ease = g.ease ?? 0;
  // every panel cut and placed
  // (O.weld false: as it was draped before FEAT-353, its seams neither held closed nor welded, its border as the grid
  // gave it: what the library's kit garments were baked from, test/kitWornGarments.test.js)
  const weld = O.weld !== false;
  const meshes = g.panels.map((p) => panelMesh(p, O.h, ease, weld));
  const base = [];
  let n = 0, nt = 0;
  for (const M of meshes) (base.push(n), (n += M.n), (nt += M.idx.length));
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), panel = new Uint8Array(n), live = new Float32Array(n), pin = new Uint8Array(n);
  const idx = new Uint32Array(nt);
  const hold = [];
  let ti = 0;
  meshes.forEach((M, pi) => {
    const P = placePanel(g.panels[pi], M, ease, off + 0.004, grow);
    pos.set(P, base[pi] * 3);
    uv.set(M.uv, base[pi] * 2);
    panel.fill(pi, base[pi], base[pi] + M.n);
    for (let t = 0; t < M.idx.length; t++) idx[ti++] = M.idx[t] + base[pi];
    const pp = g.panels[pi];
    for (const e of pp.pin) for (const [v] of M.onEdge[e] ?? []) pin[base[pi] + v] = 1;
    // (a bodice hangs from its shoulders: their seams held where they have closed, a third of the way in)
    if (pp.part === 'torso') pp.e.forEach((l, e) => /^sh[LR]$/.test(l) && (M.onEdge[e] ?? []).forEach(([v]) => hold.push(base[pi] + v)));
  });
  // (each vertex's offset: a pocket's or a flap's lifted over the cloth under it, FEAT-409; the garment's own elsewhere)
  const offs = new Float64Array(n).fill(off);
  g.panels.forEach((p, pi) => p.lift > 0 && offs.fill(off + p.lift, base[pi], base[pi] + meshes[pi].n));
  // the body's distance, his tissue and the offset: pushed out of it
  const nrm = [0, 0, 0];
  const dist = (p, out) => {
    let d = bodyDistance(p, grow, out);
    if (O.extra) {
      const e = O.extra(p);
      if (e < d) {
        d = e;
        if (out) {
          const q = [p[0], p[1], p[2]];
          const ee = 1e-3;
          const gx = (O.extra([q[0] + ee, q[1], q[2]]) - O.extra([q[0] - ee, q[1], q[2]])) / (2 * ee);
          const gy = (O.extra([q[0], q[1] + ee, q[2]]) - O.extra([q[0], q[1] - ee, q[2]])) / (2 * ee);
          const gz = (O.extra([q[0], q[1], q[2] + ee]) - O.extra([q[0], q[1], q[2] - ee])) / (2 * ee);
          const l = Math.hypot(gx, gy, gz) || 1;
          (out[0] = gx / l), (out[1] = gy / l), (out[2] = gz / l);
        }
      }
    }
    return d;
  };
  const p3 = [0, 0, 0];
  const getP = (i) => ((p3[0] = pos[i * 3]), (p3[1] = pos[i * 3 + 1]), (p3[2] = pos[i * 3 + 2]), p3);
  for (let i = 0; i < n; i++) {
    const d = dist(getP(i), nrm) - offs[i];
    if (d < 0) for (let q = 0; q < 3; q++) pos[i * 3 + q] -= nrm[q] * d;
  }
  // a pinned edge held on the body where it was put (a waistband, a collar: snug)
  const pinAt = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    if (!pin[i]) continue;
    const p = getP(i);
    const d = dist(p, nrm) - offs[i];
    for (let q = 0; q < 3; q++) pinAt[i * 3 + q] = pos[i * 3 + q] - nrm[q] * d;
  }
  // (over what is tucked into it: a waistband held over the shirt's tail, FEAT-353)
  if (O.under?.length && pin.some((x) => x)) {
    const P = pinAt.slice(), push = layerPush(O.under, P, new Uint8Array(n), (g.thick ?? mat.thick) / 2000 + 0.003);
    for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) if (pin[i]) push(i);
    for (let i = 0; i < n; i++) if (pin[i]) for (let q = 0; q < 3; q++) pos[i * 3 + q] = pinAt[i * 3 + q] = P[i * 3 + q];
  }
  // live: the panels marked live, from where they hang (a pinned top) or from the waist down
  meshes.forEach((M, pi) => {
    const pp = g.panels[pi];
    if (!pp.live) return;
    const pinned = pp.pin.length > 0;
    for (let v = 0; v < M.n; v++) {
      const i = base[pi] + v;
      live[i] = pinned ? sm01((M.uv[v * 2 + 1] - 0.05) / 0.3) : sm01((1.0 - pos[i * 3 + 1]) / 0.25);
      // (a gown or a dress: its bodice worn on her (a strapless top held up by it), its skirt live below her knees, where it hangs off her;
      // FEAT-495, WP-GOWN3: from the top the whole gown sagged its tether, the bodice down to her hips: garments.json gown.live)
      if (GOWN_LIVE && (g.t === 'gown' || g.t === 'dress')) live[i] = Math.min(live[i], sm01((GOWN_LIVE.from - pos[i * 3 + 1]) / GOWN_LIVE.ramp));
    }
  });
  // the constraints: the mesh's edges (their rest lengths as cut), bending across inner edges
  const ek = new Map();
  const edges = [], bends = [];
  const opp = new Map();
  for (let t = 0; t < idx.length; t += 3)
    for (let q = 0; q < 3; q++) {
      const a = idx[t + q], b = idx[t + ((q + 1) % 3)], c = idx[t + ((q + 2) % 3)];
      const kk = a < b ? a * n + b : b * n + a;
      if (!ek.has(kk)) (ek.set(kk, edges.length / 2), edges.push(a, b), opp.set(kk, [c]));
      else opp.get(kk).push(c);
    }
  const rl = (a, b) => Math.hypot(uv[a * 2] - uv[b * 2], uv[a * 2 + 1] - uv[b * 2 + 1]);
  const E = Uint32Array.from(edges), ER = new Float32Array(E.length / 2);
  for (let e = 0; e < ER.length; e++) ER[e] = rl(E[e * 2], E[e * 2 + 1]);
  for (const [, o] of opp) if (o.length === 2) bends.push(o[0], o[1]);
  const Bn = Uint32Array.from(bends), BR = new Float32Array(Bn.length / 2);
  for (let e = 0; e < BR.length; e++) BR[e] = rl(Bn[e * 2], Bn[e * 2 + 1]);
  // the seams: each vertex of one edge drawn onto the other edge at the same t (and back)
  const seams = [];
  const chain = (pi, e) => (meshes[pi].onEdge[e] ?? []).map(([v, t]) => [base[pi] + v, t]);
  const P3 = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  const D3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  for (const [pa, ea, pb, eb] of g.seams) {
    const A = chain(pa, ea), B = chain(pb, eb);
    if (A.length < 2 || B.length < 2) continue;
    const flip = D3(P3(A[0][0]), P3(B[0][0])) + D3(P3(A[A.length - 1][0]), P3(B[B.length - 1][0])) > D3(P3(A[0][0]), P3(B[B.length - 1][0])) + D3(P3(A[A.length - 1][0]), P3(B[0][0]));
    const Bt = flip ? B.map(([v, t]) => [v, 1 - t]).reverse() : B;
    const at = (C, t) => {
      let j = 0;
      while (j < C.length - 2 && C[j + 1][1] < t) j++;
      const f = clamp((t - C[j][1]) / (C[j + 1][1] - C[j][1] || 1), 0, 1);
      return [C[j][0], C[j + 1][0], f];
    };
    for (const [v, t] of A) seams.push(v, ...at(Bt, t));
    for (const [v, t] of Bt) seams.push(v, ...at(A, t));
  }
  const SM = new Float64Array(seams);
  // long-range: a vertex of a pinned panel never further from its nearest pin than the cloth between them (a cape does not run like rubber)
  const LRA = [];
  meshes.forEach((M, pi) => {
    const pins = [];
    const hs = new Set(hold);
    for (let v = 0; v < M.n; v++) if (pin[base[pi] + v] || hs.has(base[pi] + v)) pins.push(v);
    if (!pins.length) return;
    for (let v = 0; v < M.n; v++) {
      if (pin[base[pi] + v] || hs.has(base[pi] + v)) continue;
      let best = Infinity, bj = -1;
      for (const j of pins) {
        const d = Math.hypot(M.uv[v * 2] - M.uv[j * 2], M.uv[v * 2 + 1] - M.uv[j * 2 + 1]);
        if (d < best) (best = d), (bj = j);
      }
      LRA.push(base[pi] + v, base[pi] + bj, best * 1.03);
    }
  });
  const LR = Float64Array.from(LRA);
  // the settling: position-based, gravity, the constraints, the body
  const prev = pos.slice();
  const ks = clamp(mat.stretch, 0, 1);
  const kb = clamp(mat.bend, 0, 1);
  const fr = mat.friction;
  const gdt = O.gravity * O.dt * O.dt * (0.8 + 0.4 * Math.min(1, mat.weight));
  const kit = O.kit;
  // (the carrier holds in what is on his trunk: not a sleeve hanging against his side, FEAT-257: it pulled the smock's
  // sleeves into his chest and left his arms bare)
  const onTrunk = g.panels.map((P) => P.part === 'torso' || P.part === 'neck');
  // (the cloth whose step is held short: a sleeve past the elbow and its cuff, not in the old drape the baked kit
  // garments match; its upper half as it was, so what lies over it at the armhole (a waistcoat) is not disturbed)
  const slowP = g.panels.map((P) => weld && FALL.maxStep > 0 && FALL.parts.includes(P.part));
  const slow = new Uint8Array(n);
  for (let i = 0; i < n; i++) slow[i] = slowP[panel[i]] && (/^cuff/.test(g.panels[panel[i]].n ?? '') || uv[i * 2 + 1] > FALL.from) ? 1 : 0;
  const anySlow = slow.some((x) => x);
  // (a tucked garment held in to his skin under the waist of what he wears on his legs, FEAT-361: a loose shirt hung
  // straight from his shoulder blades stood 3.7 cm off the small of his back there, out through the trousers at his
  // seat; within tuck.hold of its offset from ramp under the waist, free over it)
  const tuckY = g !== g0 ? opts.tuckTo + TUCK.below : null;
  const tuckCap = (p, d) => {
    const f = (tuckY - p[1]) / TUCK.ramp;
    return f > 0 ? Math.max(0, d - TUCK.hold - (1 - Math.min(1, f)) * TUCK.free) : 0;
  };
  const touch = new Uint8Array(n);
  // the garments under it (simple): out over their nearest vertex's face, by its own thickness
  const under = layerPush(O.under, pos, pin, (g.thick ?? mat.thick) / 2000 + 0.003);
  const lockStep = Math.floor(O.steps * 0.4);
  for (let step = 0; step < O.steps; step++) {
    const ramp = Math.min(1, (step + 1) / (O.steps * 0.35));
    if (step === lockStep) {
      // (the shoulder seams closed before they are held: held open, they stayed 1-1.8 cm apart, FEAT-353)
      if (hold.length && weld) closeSeams(pos, SM, pin, 8);
      for (const i of hold) (pin[i] = 1), pinAt.set(pos.subarray(i * 3, i * 3 + 3), i * 3);
    }
    for (let i = 0; i < n; i++) {
      if (pin[i]) {
        for (let q = 0; q < 3; q++) pos[i * 3 + q] = prev[i * 3 + q] = pinAt[i * 3 + q];
        continue;
      }
      const o = i * 3;
      const damp = touch[i] ? 0.9 - fr * 0.4 : 0.92;
      for (let q = 0; q < 3; q++) {
        const v = (pos[o + q] - prev[o + q]) * damp;
        prev[o + q] = pos[o + q];
        pos[o + q] += v;
      }
      pos[o + 1] += gdt;
      // (a sleeve's step held short: falling free it went through his bent forearm, FEAT-257)
      if (slow[i]) {
        const dx = pos[o] - prev[o], dy = pos[o + 1] - prev[o + 1], dz = pos[o + 2] - prev[o + 2];
        const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (l > FALL.maxStep) {
          const k = FALL.maxStep / l;
          (pos[o] = prev[o] + dx * k), (pos[o + 1] = prev[o + 1] + dy * k), (pos[o + 2] = prev[o + 2] + dz * k);
        }
      }
    }
    for (let it = 0; it < O.iters; it++) {
      // stretch (hard) and compression (soft: it folds)
      for (let e = 0; e < ER.length; e++) {
        const a = E[e * 2] * 3, b = E[e * 2 + 1] * 3;
        const dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1], dz = pos[b + 2] - pos[a + 2];
        const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (l < 1e-9) continue;
        let df = (l - ER[e]) / l;
        df *= df < 0 ? ks * 0.3 : ks;
        const wa = pin[a / 3] ? 0 : 1, wb = pin[b / 3] ? 0 : 1;
        if (wa + wb === 0) continue;
        const k = df / (wa + wb);
        pos[a] += dx * k * wa;
        pos[a + 1] += dy * k * wa;
        pos[a + 2] += dz * k * wa;
        pos[b] -= dx * k * wb;
        pos[b + 1] -= dy * k * wb;
        pos[b + 2] -= dz * k * wb;
      }
      for (let e = 0; e < BR.length; e++) {
          const a = Bn[e * 2] * 3, b = Bn[e * 2 + 1] * 3;
          const dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1], dz = pos[b + 2] - pos[a + 2];
          const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (l < 1e-9 || l > BR[e]) continue;
          const wa = pin[a / 3] ? 0 : 1, wb = pin[b / 3] ? 0 : 1;
          if (wa + wb === 0) continue;
          // (a sleeve bends round his elbow more easily: held flat as cut it straightened off his bent forearm)
          const k = (((l - BR[e]) / l) * (slow[a / 3] ? kb * FALL.bend : kb)) / (wa + wb);
          pos[a] += dx * k * wa;
          pos[a + 1] += dy * k * wa;
          pos[a + 2] += dz * k * wa;
          pos[b] -= dx * k * wb;
          pos[b + 1] -= dy * k * wb;
          pos[b + 2] -= dz * k * wb;
        }
      // the seams: drawn together (eased in over the first third)
      for (let s = 0; s < SM.length; s += 4) {
        const v = SM[s] * 3, j0 = SM[s + 1] * 3, j1 = SM[s + 2] * 3, f = SM[s + 3];
        const w0 = 1 - f, w1 = f;
        const tx = pos[j0] * w0 + pos[j1] * w1, ty = pos[j0 + 1] * w0 + pos[j1 + 1] * w1, tz = pos[j0 + 2] * w0 + pos[j1 + 2] * w1;
        const dx = tx - pos[v], dy = ty - pos[v + 1], dz = tz - pos[v + 2];
        const iv = pin[v / 3] ? 0 : 1, i0 = pin[j0 / 3] ? 0 : w0, i1 = pin[j1 / 3] ? 0 : w1;
        const W = iv + i0 * w0 + i1 * w1;
        if (W < 1e-9) continue;
        // (a sleeve's own seams closed from the first step: open, the sheet slid off his bent forearm before it shut)
        const k = (slow[SM[s]] && slow[SM[s + 1]] ? 1 : ramp) / W;
        pos[v] += dx * k * iv;
        pos[v + 1] += dy * k * iv;
        pos[v + 2] += dz * k * iv;
        pos[j0] -= dx * k * i0;
        pos[j0 + 1] -= dy * k * i0;
        pos[j0 + 2] -= dz * k * i0;
        pos[j1] -= dx * k * i1;
        pos[j1 + 1] -= dy * k * i1;
        pos[j1 + 2] -= dz * k * i1;
      }
      // the body (and what is under it), every other pass and the last
      // (a sleeve's every pass: its bending and seams had pulled it through his bent forearm between them, FEAT-257)
      const every = it % 2 === 1 || it === O.iters - 1;
      if (every || anySlow) {
        for (let i = 0; i < n; i++) {
          if (pin[i] || (!every && !slow[i])) continue;
          if (under) under(i);
          const p = getP(i);
          const d = dist(p, nrm) - offs[i];
          touch[i] = d < 0.002 ? 1 : 0;
          if (d < 0) {
            const o = i * 3;
            for (let q = 0; q < 3; q++) pos[o + q] -= nrm[q] * d;
            // friction: the move along the skin since the last step held back
            const vx = pos[o] - prev[o], vy = pos[o + 1] - prev[o + 1], vz = pos[o + 2] - prev[o + 2];
            const vn = vx * nrm[0] + vy * nrm[1] + vz * nrm[2];
            const k = fr * 0.5;
            pos[o] -= (vx - vn * nrm[0]) * k;
            pos[o + 1] -= (vy - vn * nrm[1]) * k;
            pos[o + 2] -= (vz - vn * nrm[2]) * k;
          } else if (kit && onTrunk[panel[i]] && p[1] > kit.y0 && p[1] < kit.y1 && d + off > kit.cap && regionG([p[0] - nrm[0] * (d + off), p[1] - nrm[1] * (d + off), p[2] - nrm[2] * (d + off)])[0] === 0) {
            // (only where the skin under it is his trunk's: not a forearm held across his belly)
            // under the plate carrier: held within its cap of the skin
            const o = i * 3;
            const dd = d + off - kit.cap;
            for (let q = 0; q < 3; q++) pos[o + q] -= nrm[q] * dd;
          } else if (tuckY != null && onTrunk[panel[i]] && p[1] < tuckY) {
            const dd = tuckCap(p, d);
            if (dd > 0) for (let q = 0; q < 3; q++) pos[i * 3 + q] -= nrm[q] * dd;
          }
        }
      }
    }
    limitStrain(pos, E, ER, pin, 1.12, 2);
    for (let l = 0; l < LR.length; l += 3) {
      if (!pin[LR[l + 1]]) continue;
      const v = LR[l] * 3, j = LR[l + 1] * 3, mx = LR[l + 2];
      const dx = pos[v] - pos[j], dy = pos[v + 1] - pos[j + 1], dz = pos[v + 2] - pos[j + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > mx) {
        const k = mx / d;
        pos[v] = pos[j] + dx * k;
        pos[v + 1] = pos[j + 1] + dy * k;
        pos[v + 2] = pos[j + 2] + dz * k;
      }
    }
    // (the ground)
    for (let i = 0; i < n; i++) if (pos[i * 3 + 1] < 0.01) pos[i * 3 + 1] = 0.01;
  }
  // (strain limited: no edge left over 8 % longer than cut)
  limitStrain(pos, E, ER, pin, 1.08, 6);
  // the seams closed: drawn fully onto each other a few times more (no slit left at a shoulder), then each pair's ends put together
  closeSeams(pos, SM, pin, 8);
  for (let s = 0; s < SM.length; s += 4) {
    const v = SM[s] * 3, j0 = SM[s + 1] * 3, j1 = SM[s + 2] * 3, f = SM[s + 3];
    if (f > 0.02 && f < 0.98) continue;
    const j = f <= 0.02 ? j0 : j1;
    for (let q = 0; q < 3; q++) {
      const m = (pos[v + q] + pos[j + q]) / 2;
      pos[v + q] = pos[j + q] = m;
    }
  }
  // a last pass out of the body (a few: his tissue grows outward in places, the belly) and over what is under it
  for (let pass = 0; pass < 24; pass++)
    for (let i = 0; i < n; i++) {
      if (under && pass < 3) under(i);
      const p = getP(i);
      const d = dist(p, nrm) - offs[i];
      if (d < 0) for (let q = 0; q < 3; q++) pos[i * 3 + q] -= nrm[q] * (d - 0.001);
      else if (tuckY != null && onTrunk[panel[i]] && p[1] < tuckY) {
        const dd = tuckCap(p, d);
        if (dd > 0) for (let q = 0; q < 3; q++) pos[i * 3 + q] -= nrm[q] * dd;
      } else if (kit && pass < 3 && onTrunk[panel[i]] && p[1] > kit.y0 && p[1] < kit.y1 && d + off > kit.cap && regionG([p[0] - nrm[0] * (d + off), p[1] - nrm[1] * (d + off), p[2] - nrm[2] * (d + off)])[0] === 0) for (let q = 0; q < 3; q++) pos[i * 3 + q] -= nrm[q] * (d + off - kit.cap);
    }
  // (the seams welded: each pair's one side on the other's edge, FEAT-353; out of the body again where that took it in)
  // (the last a push: a seam welded across his throat's curve went a few mm into it; closed to a mm or two)
  for (let pass = 0; pass < (weld ? 4 : 0); pass++) {
    weldSeams(SM, panel, pos);
    for (let i = 0; i < n; i++) {
      const d = dist(getP(i), nrm) - offs[i];
      if (d < 0) for (let q = 0; q < 3; q++) pos[i * 3 + q] -= nrm[q] * (d - 0.001);
    }
  }
  // (FEAT-495, WP-SCRIPTRUN3, the lead: skin through a halter's bodice at its top over the bust: a styled garment's still
  // triangles held over the body between their vertices too: sampled across each (chordOut's weights), where the body comes
  // within chord.min of a sample its three vertices pushed out by the shortfall along the body's normal there, passes times.
  // A tight bodice's flat triangles had cut across her curved bust by several mm, and above the band covered all round (an open
  // back) her skin is not cut away under it: garments.json gown.chord)
  if (GOWN_CHORD && CLOTH_TEMPLATES[g.t]?.styled) chordOut(idx, pos, live, dist, nrm, GOWN_CHORD);
  // (held clear of the faces under it: a neckerchief over the collar, a sash over the shirt, FEAT-361)
  let out = null;
  if (O.clear > 0 && O.under?.length) {
    // (its way out: the body's normal under each vertex, so a fold of what is under it turned in still has its front out)
    out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      dist(getP(i), nrm);
      (out[i * 3] = nrm[0]), (out[i * 3 + 1] = nrm[1]), (out[i * 3 + 2] = nrm[2]);
    }
    clearOver(O.under, pos, n, O.clear, { out });
    // (its seams shut again: one side of a seam moved and not the other had held them apart, FEAT-361)
    if (weld) weldSeams(SM, panel, pos);
  }
  const D = finish(g, O, { pos, uv, idx, panel, live, pin, E, ER, Bn, BR, SM, n, off, grow, dist, t0 });
  // (and that way out kept for holding what is under it behind it, drapeCloth: its own normals turned in at its fronts)
  if (out) D.out = out;
  // (a tucked garment's drape is its own garment's: cut short for the breeches it went into)
  if (g !== g0) D.key = garmentKey(g0);
  return D;
}

/**
 * The layers' collision (simple): the drapes under a garment hashed by place (3 cm cells); a vertex of
 * it nearer than gap in front of the nearest vertex under it (along that one's normal) is pushed out to
 * gap. → push(i) or null.
 */
function layerPush(unders, pos, pin, gap) {
  if (!unders?.length) return null;
  const H = 0.03, cell = new Map();
  const key = (x, y, z) => (Math.floor(x / H) + 512) * 1048576 + (Math.floor(y / H) + 512) * 1024 + (Math.floor(z / H) + 512);
  const P = [], N = [];
  for (const D of unders) {
    if (!D) continue;
    for (let i = 0; i < D.n; i++) {
      const k = key(D.pos[i * 3], D.pos[i * 3 + 1], D.pos[i * 3 + 2]);
      let L = cell.get(k);
      if (!L) cell.set(k, (L = []));
      L.push(P.length / 3);
      P.push(D.pos[i * 3], D.pos[i * 3 + 1], D.pos[i * 3 + 2]);
      N.push(D.nrm[i * 3], D.nrm[i * 3 + 1], D.nrm[i * 3 + 2]);
    }
  }
  return (i) => {
    if (pin[i]) return;
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const cx = Math.floor(x / H), cy = Math.floor(y / H), cz = Math.floor(z / H);
    let best = 0.0016, bj = -1;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) {
          const L = cell.get((cx + a + 512) * 1048576 + (cy + b + 512) * 1024 + (cz + c + 512));
          if (L) for (const j of L) {
            const d = (P[j * 3] - x) ** 2 + (P[j * 3 + 1] - y) ** 2 + (P[j * 3 + 2] - z) ** 2;
            if (d < best) (best = d), (bj = j);
          }
        }
    if (bj < 0) return;
    const nx = N[bj * 3], ny = N[bj * 3 + 1], nz = N[bj * 3 + 2];
    const s = (x - P[bj * 3]) * nx + (y - P[bj * 3 + 1]) * ny + (z - P[bj * 3 + 2]) * nz;
    // (well behind that face: not over it, another part of him; a step at most)
    if (s >= gap || s < -0.02) return;
    const k = Math.min(0.01, gap - s);
    pos[i * 3] += nx * k;
    pos[i * 3 + 1] += ny * k;
    pos[i * 3 + 2] += nz * k;
  };
}

/** Edges longer than k × their rest put back to it (a few passes: the cloth does not run like rubber). */
function limitStrain(pos, E, ER, pin, k, passes) {
  for (let p = 0; p < passes; p++)
    for (let e = 0; e < ER.length; e++) {
      const a = E[e * 2] * 3, b = E[e * 2 + 1] * 3;
      const dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1], dz = pos[b + 2] - pos[a + 2];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const mx = ER[e] * k;
      if (l <= mx) continue;
      const wa = pin[a / 3] ? 0 : 1, wb = pin[b / 3] ? 0 : 1;
      if (wa + wb === 0) continue;
      const f = (l - mx) / l / (wa + wb);
      pos[a] += dx * f * wa;
      pos[a + 1] += dy * f * wa;
      pos[a + 2] += dz * f * wa;
      pos[b] -= dx * f * wb;
      pos[b + 1] -= dy * f * wb;
      pos[b + 2] -= dz * f * wb;
    }
}

/** The drape's normals (outward), skin weights, depths and its measures. */
function finish(g, O, D) {
  const { pos, idx, n } = D;
  const nrm = new Float32Array(n * 3);
  const face = (flip) => {
    nrm.fill(0);
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (flip) (nx = -nx), (ny = -ny), (nz = -nz);
      for (const o of [a, b, c]) (nrm[o] += nx), (nrm[o + 1] += ny), (nrm[o + 2] += nz);
    }
    for (let i = 0; i < n; i++) {
      const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1;
      nrm[i * 3] /= l;
      nrm[i * 3 + 1] /= l;
      nrm[i * 3 + 2] /= l;
    }
  };
  face(false);
  // outward: each panel's triangles turned so their normals agree with the way out of the body
  const out = [0, 0, 0];
  const depth = new Float32Array(n);
  const votes = new Float64Array(256);
  for (let i = 0; i < n; i++) {
    const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    depth[i] = D.dist ? D.dist(p, out) : bodyDistance(p, D.grow, out);
    votes[D.panel[i]] += out[0] * nrm[i * 3] + out[1] * nrm[i * 3 + 1] + out[2] * nrm[i * 3 + 2];
  }
  let flipped = false;
  for (let t = 0; t < idx.length; t += 3) {
    if (votes[D.panel[idx[t]]] < 0) {
      const b = idx[t + 1];
      idx[t + 1] = idx[t + 2];
      idx[t + 2] = b;
      flipped = true;
    }
  }
  if (flipped) face(false);
  // skinned by where each vertex is
  const si = new Uint8Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    const part = g.shell ? g.shell : g.panels[D.panel[i]].part;
    const W = weightsAt(p, part === 'hands' ? (p[0] < 0 ? 'armR' : 'armL') : part, D.live[i] > 0);
    W.forEach(([b, w], k) => ((si[i * 4 + k] = b), (sw[i * 4 + k] = w)));
  }
  // (a seam's two sides skinned as one along its whole length: they never part as he moves; FEAT-353, its ends only
  // before: the collar's and the shirt's, the seat's two halves, came apart)
  weldSeamSkin(D.SM, D.panel, si, sw);
  // the measures: stretch (the mean of the edges' length over their rest), the worst into the body, the seams' worst gap
  let st = 0, stMax = 0;
  for (let e = 0; e < D.ER.length; e++) {
    const a = D.E[e * 2] * 3, b = D.E[e * 2 + 1] * 3;
    const r = Math.hypot(pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]) / (D.ER[e] || 1);
    st += r;
    stMax = Math.max(stMax, r);
  }
  let gap = 0;
  for (let s = 0; s < (D.SM?.length ?? 0); s += 4) {
    const v = D.SM[s] * 3, j0 = D.SM[s + 1] * 3, j1 = D.SM[s + 2] * 3, f = D.SM[s + 3];
    const tx = pos[j0] * (1 - f) + pos[j1] * f, ty = pos[j0 + 1] * (1 - f) + pos[j1 + 1] * f, tz = pos[j0 + 2] * (1 - f) + pos[j1 + 2] * f;
    gap = Math.max(gap, Math.hypot(tx - pos[v], ty - pos[v + 1], tz - pos[v + 2]));
  }
  let pen = Infinity, rad = 0;
  for (let i = 0; i < n; i++) {
    pen = Math.min(pen, depth[i] - D.off * 0.5);
    rad += depth[i];
  }
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    key: garmentKey(g),
    pos,
    nrm,
    idx,
    uv: D.uv,
    panel: D.panel,
    // (each panel's part: what a cloth over it may be skinned as, FEAT-353)
    panelParts: g.shell ? null : g.panels.map((p) => p.part),
    // (and names: the seat's two back panels kept apart again after what is over them moved them, seatSides)
    panelNames: g.shell ? null : g.panels.map((p) => p.n),
    // (FEAT-495, WP-SCRIPTRUN5: the panels drawn as round cords, not as cloth (a halter's cord): 1 each such; operator/clothFigure.js
    // drapeGeometry leaves their triangles out, operator/clothFasten.js draws the cords on them)
    tubes: g.shell || !g.panels.some((p) => p.tube?.length) ? null : g.panels.map((p) => (p.tube?.length ? 1 : 0)),
    si,
    sw,
    live: D.live,
    pin: D.pin,
    depth,
    edges: D.E,
    rest: D.ER,
    bends: D.Bn,
    bendRest: D.BR,
    seams: D.SM,
    n,
    off: D.off,
    // (its gap over the faces under it, FEAT-361: kept by the fit, fitDrapes)
    clear: O.clear ?? 0,
    // (its template: the fit's own rules by it, garments.json clear.smooth)
    t: g.t ?? null,
    shell: g.shell ?? null,
    stats: { verts: n, tris: idx.length / 3, stretch: D.ER.length ? st / D.ER.length : 1, stretchMax: stMax, seamGap: gap, minDepth: pen, meanDepth: rad / Math.max(1, n), ms: Math.round(t1 - D.t0) },
  };
}

/* ---------- shells: boots ---------- */
/**
 * Boots as shells: a tube swept down each leg from the shaft's top (h over the ankle) to the toe,
 * its rings drawn in onto the bare foot (the field, grown by his build: opts.L or opts.grow) and stood off it by the
 * leather; a sole under it. Its place (uv) in metres round the ring and down the sweep, as a pattern's (the leather's
 * grain at its real size); its edges kept, so the fit to the body as drawn (fitDrapes) takes it as well (AAA-4: the
 * boots in the Rig, on his sculpted feet).
 */
function shellDrape(g, opts = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (g.shell !== 'feet') return null;
  // (FEAT-495, WP-SCRIPTRUN2: a strappy sandal: its rings close enough for a thin strap, cut to its bands and sole below)
  const ST = g.straps ? GARMENT_RULES.gown.heels.straps : null;
  // (WP-SCRIPTRUN3: a sandal's thin straps lie on her skin, ST.off over it, not a boot's leather's depth out; its sole thin, soleOff
  // under her foot)
  const off = ST?.off ?? (g.thick ?? 2.5) / 1000 + 0.003, under = ST?.soleOff ?? 0.012;
  const grow = opts.grow !== undefined ? opts.grow : growOf(opts.L ?? null);
  const NA = 20, pos = [], idx = [], uv = [], dirs = [];
  const rings = [];
  const keep = [];
  for (const sx of [-1, 1]) {
    const x = sx * 0.125;
    // (a low shoe's top under the ankle's ring: a sandal's (h 0.05) at 0.15 went up to 0.16 and back, its shell folded
    // over at its top and his calf drawn through the fold, FEAT-257)
    const top = 0.1 + (g.h ?? 0.24);
    const path = [[x, top, 0.0], [x, Math.min(0.16, top - 0.02), 0.0], [x, 0.09, 0.0], [x, 0.055, 0.05], [x, 0.045, 0.12], [x, 0.04, 0.165]];
    const R = [0.075, 0.065, 0.075, 0.07, 0.07, 0.05];
    const r0 = pos.length / 3;
    let total = 0;
    for (let i = 1; i < path.length; i++) total += Math.hypot(...sub(path[i], path[i - 1]));
    const NS = ST ? Math.max(14, Math.ceil(total / ST.ring)) : 14;
    let down = 0, prev = null;
    for (let s = 0; s <= NS; s++) {
      const f = (s / NS) * (path.length - 1);
      const i = Math.min(path.length - 2, Math.floor(f)), u = f - i;
      const c = [0, 1, 2].map((k) => path[i][k] + (path[i + 1][k] - path[i][k]) * u);
      const T = nrmz(sub(path[i + 1], path[i]));
      const rr = R[i] + (R[i + 1] - R[i]) * u;
      if (prev) down += Math.hypot(c[0] - prev[0], c[1] - prev[1], c[2] - prev[2]);
      prev = c;
      let Z = Math.abs(T[1]) > 0.7 ? [0, 0, 1] : [0, 1, 0];
      Z = nrmz(sub(Z, T.map((q) => q * dot(Z, T))));
      const X = nrmz(cross(T, Z));
      for (let a = 0; a < NA; a++) {
        const th = (a / NA) * TAU;
        const dir = [0, 1, 2].map((k) => X[k] * Math.sin(th) + Z[k] * Math.cos(th));
        // in from outside along the ring's ray, to where the field is off (a sole under the foot)
        let lo = 0, hi = rr;
        const at = (r) => [c[0] + dir[0] * r, c[1] + dir[1] * r, c[2] + dir[2] * r];
        const extra = (p) => (p[1] < 0.06 && dir[1] < -0.3 ? under : 0);
        if (bodyDistance(at(hi), grow) - off - extra(at(hi)) < 0) hi = rr * 1.6;
        for (let k = 0; k < 18; k++) {
          const m = (lo + hi) / 2;
          if (bodyDistance(at(m), grow) - off - extra(at(m)) < 0) lo = m;
          else hi = m;
        }
        const p = at(Math.max(hi, 0.01));
        if (p[1] < 0.004) p[1] = 0.004;
        pos.push(...p);
        dirs.push(dir[1], dir[2]);
        uv.push((a / NA) * TAU * rr, down);
      }
      rings.push(s);
    }
    // (round each ring by its own length as it lies on him: the leather neither squeezed nor pulled, no wrinkles of its making)
    for (let s = 0; s <= NS; s++) {
      let u = 0;
      for (let a = 1; a < NA; a++) {
        const i = r0 + s * NA + a, j = i - 1;
        u += Math.hypot(pos[i * 3] - pos[j * 3], pos[i * 3 + 1] - pos[j * 3 + 1], pos[i * 3 + 2] - pos[j * 3 + 2]);
        uv[i * 2] = u;
      }
    }
    // (a strap's band: a ring's middle within one of the bands' shares of the path; the sole: a face below the sole's height,
    // WP-SCRIPTRUN3: facing down (its ring's way down at least soleDown: under her foot, not a shoe's sides up to it); the back
    // stay: a face at the back of her heel (its way back at least back[2]) from back[0] to back[1] of the path, the ankle strap
    // held down to the sole by it)
    const band = (s) => !ST || ST.bands.some(([a, b]) => (s + 0.5) / NS >= a && (s + 0.5) / NS <= b);
    const mean = (vs, k) => vs.reduce((m, i) => m + dirs[i * 2 + k], 0) / vs.length;
    const low = (...vs) => !!ST && vs.reduce((m, i) => m + pos[i * 3 + 1], 0) / vs.length < ST.sole && (ST.soleDown == null || -mean(vs, 0) >= ST.soleDown);
    const stay = (s, vs) => !!ST?.back && (s + 0.5) / NS >= ST.back[0] && (s + 0.5) / NS <= ST.back[1] && -mean(vs, 1) >= ST.back[2];
    for (let s = 0; s < NS; s++)
      for (let a = 0; a < NA; a++) {
        const i0 = r0 + s * NA + a, i1 = r0 + s * NA + ((a + 1) % NA), i2 = i0 + NA, i3 = i1 + NA, back = stay(s, [i0, i1, i2, i3]);
        if (band(s) || back || low(i0, i2, i1)) idx.push(i0, i2, i1);
        if (band(s) || back || low(i1, i2, i3)) idx.push(i1, i2, i3);
      }
    // the toe closed (a sandal's: its sole's end only)
    const tc = pos.length / 3;
    const last = path[path.length - 1];
    pos.push(last[0], last[1], last[2] + 0.012);
    dirs.push(-1, 0);
    uv.push(0.5 * TAU * R[R.length - 1], down + 0.012);
    for (let a = 0; a < NA; a++) if (!ST || low(r0 + NS * NA + a, tc, r0 + NS * NA + ((a + 1) % NA))) idx.push(r0 + NS * NA + a, tc, r0 + NS * NA + ((a + 1) % NA));
    // (its heel: a slim post under the heel, as tall as the heel, for the foot pitched over it: operator/rig.js heelStep)
    if (ST && g.heel > 0) {
      // (made so that, her foot turned down by the heel's pitch about her ankle and her body lifted so her toes stay down (heelLift), it stands straight
      // from under her heel to the floor: its foot's point in the bind pose taken back from where it is to be)
      const [px0, pz, hw] = ST.post, p0 = pos.length / 3, cx = x + sx * px0;
      const A = LEG[sx < 0 ? 0 : 1].ank, H = heelPose(g.heel), c = Math.cos(H.pitch), sn = Math.sin(H.pitch);
      const rot = (y, z, k) => [A[1] + (y - A[1]) * c - k * (z - A[2]) * sn, A[2] + k * (y - A[1]) * sn + (z - A[2]) * c];
      const wz = rot(0.004, pz, 1)[1];
      const [by, bz] = rot(-heelLift(g.heel), wz, -1);
      for (const [y, z] of [[0.004, pz], [by, bz]]) for (const [dx, dz] of [[-hw, -hw], [hw, -hw], [hw, hw], [-hw, hw]]) pos.push(cx + dx, y, z + dz), dirs.push(0, 0), uv.push(0, down + 0.02);
      for (let k = 0; k < 4; k++) {
        const a = p0 + k, b = p0 + ((k + 1) % 4), c = a + 4, d = b + 4;
        idx.push(a, c, b, b, c, d);
      }
      idx.push(p0 + 4, p0 + 6, p0 + 5, p0 + 4, p0 + 7, p0 + 6);
    }
  }
  const n = pos.length / 3;
  const P = Float32Array.from(pos), I = Uint32Array.from(idx);
  // (its edges at their own lengths: the fit's push spreads along them)
  const ek = new Set(), edges = [];
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = Math.min(I[t + k], I[t + ((k + 1) % 3)]), b = Math.max(I[t + k], I[t + ((k + 1) % 3)]);
      if (!ek.has(a * n + b)) ek.add(a * n + b), edges.push(a, b);
    }
  const E = Uint32Array.from(edges), ER = new Float32Array(E.length / 2);
  for (let e = 0; e < ER.length; e++) ER[e] = Math.hypot(P[E[e * 2] * 3] - P[E[e * 2 + 1] * 3], P[E[e * 2] * 3 + 1] - P[E[e * 2 + 1] * 3 + 1], P[E[e * 2] * 3 + 2] - P[E[e * 2 + 1] * 3 + 2]);
  return finish(g, { ...DEF, ...opts }, { pos: P, uv: Float32Array.from(uv), idx: I, panel: new Uint8Array(n), live: new Float32Array(n), pin: new Uint8Array(n), E, ER, Bn: new Uint32Array(0), BR: new Float32Array(0), SM: new Float64Array(0), n, off, grow: null, dist: null, t0 });
}

/**
 * A man's clothes draped, each garment over the ones under it (by layer): [drape…] (a glove shell
 * is null: drawn as his gloved hands). opts: drapeGarment's (L: his layers), kit (true: a plate
 * carrier over the torso; what is under it held to the layers' own thickness).
 */
export function drapeCloth(cloth, opts = {}) {
  const gs = layered(cloth);
  // (each garment's offset by its layer, a tucked one's too: put on first, it is not pressed to his skin, FEAT-353)
  const plain = layered({ g: (cloth?.g ?? []).map((g) => (g.tuck ? { ...g, tuck: 0, of: g } : g)) });
  const po = layerOffsets(plain), offOf = new Map(plain.map((g, i) => [g.of ?? g, po[i]]));
  const offs = gs.map((g) => offOf.get(g));
  const cap = kitCap(gs);
  const waist = legsWaist(gs);
  const tucked = gs.some((g) => g.tuck);
  const done = [];
  const out = gs.map((g, i) => {
    const kit = opts.kit && !g.shell && g.layer <= 3 ? { y0: 1.0, y1: 1.46, cap } : null;
    const tuckTo = g.tuck && waist != null ? waist - TUCK.below : null;
    // (a band round his waist, a sash or a waistband: put where what he wears on his legs has its waist, FEAT-361)
    const gw = atWaist(g, waist);
    // (what a shirt is tucked into held over it by its faces too: the trousers' centre seams dipped under it, FEAT-361)
    const clear = CLEAR[g.t] ?? (tucked && !g.tuck && !g.shell && onLegs(g) ? CLEAR_RULE.tucked : 0);
    const D = drapeGarment(gw, { ...opts, off: offs[i], kit, tuckTo, clear, under: g.shell ? null : done.slice() });
    if (D && gw !== g) D.key = garmentKey(g);
    // (and what is under it held behind its faces: the shirt had come through the waistcoat between its vertices)
    if (D && clear > 0 && !g.shell && HOLDS.has(g.t)) clearUnder(D, done, clear, { out: D.out });
    if (D && !g.shell) done.push(D);
    return D;
  });
  // (the seat's two back panels each on its own side of its centre seam, the last move once every garment is draped (what
  // is over them laid as they settled, and holding them behind it had crossed them again): the pirate's loose trousers
  // had settled with the one over the other there, FEAT-361 WP-PIRATEKIT)
  for (const D of out) if (D && seatAgain(D)) D.nrm = faceNormals(D.pos, D.idx, D.n);
  return out;
}

/* ---------- fitted to the sculpted body (AAA-9) ---------- */
/**
 * The sculpted body a man's drapes are fitted to (fitDrapes): his body mesh in the bind pose as it is drawn (his
 * bake: muscle, fat, brush sculpt), its vertices' normals, triangles and skin (bone indices into BONE_NAMES), its
 * vertices hashed by place (H m cells), each vertex's triangles listed. The drape's own body is a field (SC.skinDepth
 * less his tissue by region), close to the mesh but not the mesh: an obese chest and belly, a woman's bust stood up
 * to 1.5 cm through the shirt; and the cloth's skin by region parted from the body's by group under a build's bone
 * maps (4.6 cm into a woman's trousers and jacket, posed).
 */
export function bodyIndex(pos, nrm, idx, si = null, sw = null, H = 0.03, maps = null) {
  // (mapped by a build: its normals made again from its faces, each turned the way its own was)
  if (maps && si && sw) {
    const n0 = nrm;
    pos = mapPoints(pos, si, sw, maps);
    nrm = faceNormals(pos, idx, pos.length / 3);
    for (let i = 0; i < nrm.length; i += 3) if (nrm[i] * n0[i] + nrm[i + 1] * n0[i + 1] + nrm[i + 2] * n0[i + 2] < 0) (nrm[i] = -nrm[i]), (nrm[i + 1] = -nrm[i + 1]), (nrm[i + 2] = -nrm[i + 2]);
  }
  const n = pos.length / 3;
  const N = new Float32Array(n * 3);
  const sc = nrm instanceof Int8Array ? 1 / 127 : 1;
  for (let i = 0; i < n; i++) {
    const x = nrm[i * 3] * sc, y = nrm[i * 3 + 1] * sc, z = nrm[i * 3 + 2] * sc;
    const l = Math.hypot(x, y, z) || 1;
    (N[i * 3] = x / l), (N[i * 3 + 1] = y / l), (N[i * 3 + 2] = z / l);
  }
  // each vertex's triangles (offsets into one list)
  const ro = new Uint32Array(n + 1);
  for (let t = 0; t < idx.length; t++) ro[idx[t] + 1]++;
  for (let i = 0; i < n; i++) ro[i + 1] += ro[i];
  const ring = new Uint32Array(idx.length), fill = ro.slice(0, n);
  for (let t = 0; t < idx.length; t++) ring[fill[idx[t]]++] = (t / 3) | 0;
  // (a vertex on no triangle is not in the surface: the body's own neck under the ICT head's, its faces left out by
  // operator/clothFigure.js bodyWithNeck, was the nearest to the collar inside the ICT neck and read it outside, unpushed,
  // 1-2 cm in it: FEAT-291 WP-NECKFIT)
  const cell = new Map();
  for (let i = 0; i < n; i++) {
    if (ro[i + 1] === ro[i]) continue;
    const k = cellKey(Math.floor(pos[i * 3] / H), Math.floor(pos[i * 3 + 1] / H), Math.floor(pos[i * 3 + 2] / H));
    const L = cell.get(k);
    if (L) L.push(i);
    else cell.set(k, [i]);
  }
  return { pos, nrm: N, idx, si, sw, n, H, cell, ro, ring };
}
const cellKey = (x, y, z) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
/**
 * The body's surface nearest p (x, y, z): the vertex nearest it within a cell round its own, then the nearest point
 * on that vertex's triangles. → false (none near) or true with Q: { a, b, c (the triangle's vertices), u, v, w (its
 * barycentrics), n (the normal there: the vertices' blended), sd (p's distance out along it) }.
 */
/** How far a point is out from the indexed body's surface (m, < 0 inside; null: no body within a cell or two of it). */
export function bodyDepth(B, x, y, z) {
  const Q = { a: 0, b: 0, c: 0, u: 0, v: 0, w: 0, n: [0, 0, 0], sd: 0 };
  return nearestBody(B, x, y, z, Q) ? Q.sd : null;
}
function nearestBody(B, x, y, z, Q) {
  const H = B.H, cx = Math.floor(x / H), cy = Math.floor(y / H), cz = Math.floor(z / H), P = B.pos;
  let best = Infinity, bj = -1;
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++)
      for (let c = -1; c <= 1; c++) {
        const L = B.cell.get(cellKey(cx + a, cy + b, cz + c));
        if (!L) continue;
        for (let q = 0; q < L.length; q++) {
          const j = L[q] * 3;
          const d = (P[j] - x) ** 2 + (P[j + 1] - y) ** 2 + (P[j + 2] - z) ** 2;
          if (d < best) (best = d), (bj = L[q]);
        }
      }
  if (bj < 0) return false;
  // (the vertex itself, unless one of its triangles has a nearer point)
  Q.a = Q.b = Q.c = bj;
  Q.u = 1;
  Q.v = Q.w = 0;
  let bd = best;
  const I = B.idx, bc = _bc;
  for (let r = B.ro[bj]; r < B.ro[bj + 1]; r++) {
    const t = B.ring[r] * 3;
    const ia = I[t], ib = I[t + 1], ic = I[t + 2];
    const d = closestOnTri(x, y, z, P, ia * 3, ib * 3, ic * 3, bc);
    if (d < bd) (bd = d), (Q.a = ia), (Q.b = ib), (Q.c = ic), (Q.u = bc[0]), (Q.v = bc[1]), (Q.w = bc[2]);
  }
  const N = B.nrm, A = Q.a * 3, Bb = Q.b * 3, C = Q.c * 3;
  let nx = N[A] * Q.u + N[Bb] * Q.v + N[C] * Q.w, ny = N[A + 1] * Q.u + N[Bb + 1] * Q.v + N[C + 1] * Q.w, nz = N[A + 2] * Q.u + N[Bb + 2] * Q.v + N[C + 2] * Q.w;
  const l = Math.hypot(nx, ny, nz) || 1;
  Q.n[0] = nx /= l;
  Q.n[1] = ny /= l;
  Q.n[2] = nz /= l;
  const px = P[A] * Q.u + P[Bb] * Q.v + P[C] * Q.w, py = P[A + 1] * Q.u + P[Bb + 1] * Q.v + P[C + 1] * Q.w, pz = P[A + 2] * Q.u + P[Bb + 2] * Q.v + P[C + 2] * Q.w;
  Q.sd = (x - px) * nx + (y - py) * ny + (z - pz) * nz;
  return true;
}
const _bc = [0, 0, 0];
/** The squared distance from p to a triangle (its corners at offsets a, b, c of P), its nearest point's barycentrics into bc (Ericson's). */
function closestOnTri(x, y, z, P, a, b, c, bc) {
  const abx = P[b] - P[a], aby = P[b + 1] - P[a + 1], abz = P[b + 2] - P[a + 2];
  const acx = P[c] - P[a], acy = P[c + 1] - P[a + 1], acz = P[c + 2] - P[a + 2];
  const apx = x - P[a], apy = y - P[a + 1], apz = z - P[a + 2];
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  let u, v, w;
  if (d1 <= 0 && d2 <= 0) (u = 1), (v = 0), (w = 0);
  else {
    const bpx = x - P[b], bpy = y - P[b + 1], bpz = z - P[b + 2];
    const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    const cpx = x - P[c], cpy = y - P[c + 1], cpz = z - P[c + 2];
    const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
    const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
    if (d3 >= 0 && d4 <= d3) (u = 0), (v = 1), (w = 0);
    else if (d6 >= 0 && d5 <= d6) (u = 0), (v = 0), (w = 1);
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) (v = d1 / (d1 - d3)), (u = 1 - v), (w = 0);
    else if (vb <= 0 && d2 >= 0 && d6 <= 0) (w = d2 / (d2 - d6)), (u = 1 - w), (v = 0);
    else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) (w = (d4 - d3) / (d4 - d3 + (d5 - d6))), (v = 1 - w), (u = 0);
    else {
      const den = 1 / (va + vb + vc);
      v = vb * den;
      w = vc * den;
      u = 1 - v - w;
    }
  }
  bc[0] = u;
  bc[1] = v;
  bc[2] = w;
  const qx = P[a] * u + P[b] * v + P[c] * w - x, qy = P[a + 1] * u + P[b + 1] * v + P[c + 1] * w - y, qz = P[a + 2] * u + P[b + 2] * v + P[c + 2] * w - z;
  return qx * qx + qy * qy + qz * qz;
}
/** (how the fit spreads a push to the cloth round it: a share per edge, a few edges out, to what is within `near` of its offset; how near its own offset over the skin (a jacket's further out than a shirt's, so the layers move together) the body's skin is taken whole, and by where it is let go) */
export const FIT = { spread: 0.55, passes: 4, near: 0.015, skinIn: 0.006, skinOut: 0.024 };
/**
 * A cloth over a cloth (FEAT-353; src/files/rules/garments.json over): where a garment lies off his skin over a garment
 * under it (a shirt's tail over the trousers' seat and thighs, a waistcoat's skirt over the shirt), it is skinned as that
 * garment is there, eased from full within over.near of its nearest vertex to none at over.reach: skinned by where it was
 * (the trunk), the shirt's tail stayed with his hips while the trousers went with his thighs, and they came through it up
 * to 4.7 cm as he stood (the user's browser check, 2026-12-25: "the pants going through the white shirt").
 */
export const OVER = GARMENT_RULES.over;
/** Each vertex's kind of part, for what it may be skinned as: 0 the trunk, the neck and the legs (together); 1 the left arm, 2 the right. */
function partKinds(D) {
  const out = new Uint8Array(D.n);
  const P = D.panelParts;
  if (!P || !D.panel) return out;
  for (let i = 0; i < D.n; i++) {
    const p = P[D.panel[i]];
    out[i] = p === 'armL' ? 1 : p === 'armR' ? 2 : 0;
  }
  return out;
}
/**
 * For each vertex of pos (n, its part kinds) the skin of the garments under it there (of the same kind): their nearest
 * few vertices' (OVER.k), blended by nearness (one vertex's alone jumped from the thigh's to the hips' across a cell).
 * → { w (its share: 1 within OVER.near of the nearest, none at OVER.reach), si, sw (4 a vertex) } or null.
 */
function underSkin(unders, pos, n, kind, OV = OVER) {
  if (!unders?.length) return null;
  const H = OV.reach, K = OV.k ?? 4, cell = new Map();
  const key = (x, y, z) => (Math.floor(x / H) + 512) * 1048576 + (Math.floor(y / H) + 512) * 1024 + (Math.floor(z / H) + 512);
  for (const L of unders) {
    if (!L?.si || !L.part) continue;
    for (let i = 0; i < L.n; i++) {
      const k = key(L.pos[i * 3], L.pos[i * 3 + 1], L.pos[i * 3 + 2]);
      let C = cell.get(k);
      if (!C) cell.set(k, (C = []));
      C.push(L, i);
    }
  }
  if (!cell.size) return null;
  const w = new Float32Array(n), si = new Uint8Array(n * 4), sw = new Float32Array(n * 4);
  const bd = new Float64Array(K), bL = new Array(K), bv = new Int32Array(K);
  const W = new Map();
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const cx = Math.floor(x / H), cy = Math.floor(y / H), cz = Math.floor(z / H);
    bd.fill(H * H);
    bv.fill(-1);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) {
          const C = cell.get((cx + a + 512) * 1048576 + (cy + b + 512) * 1024 + (cz + c + 512));
          if (!C) continue;
          for (let q = 0; q < C.length; q += 2) {
            const L = C[q], v = C[q + 1];
            if (L.part[v] !== kind[i]) continue;
            const d = (L.pos[v * 3] - x) ** 2 + (L.pos[v * 3 + 1] - y) ** 2 + (L.pos[v * 3 + 2] - z) ** 2;
            if (d >= bd[K - 1]) continue;
            let m = K - 1;
            while (m > 0 && bd[m - 1] > d) (bd[m] = bd[m - 1]), (bL[m] = bL[m - 1]), (bv[m] = bv[m - 1]), m--;
            (bd[m] = d), (bL[m] = L), (bv[m] = v);
          }
        }
    if (bv[0] < 0) continue;
    W.clear();
    for (let m = 0; m < K; m++) {
      if (bv[m] < 0) break;
      const L = bL[m], v = bv[m], f = 1 / (Math.sqrt(bd[m]) + 0.004);
      for (let q = 0; q < 4; q++) if (L.sw[v * 4 + q] > 0) W.set(L.si[v * 4 + q], (W.get(L.si[v * 4 + q]) ?? 0) + L.sw[v * 4 + q] * f);
    }
    const top = [...W].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const s = top.reduce((a, t) => a + t[1], 0) || 1;
    for (let q = 0; q < 4; q++) (si[i * 4 + q] = top[q]?.[0] ?? 0), (sw[i * 4 + q] = top[q] ? top[q][1] / s : 0);
    w[i] = 1 - sm01((Math.sqrt(bd[0]) - OV.near) / Math.max(1e-6, OV.reach - OV.near));
  }
  return { w, si, sw };
}
/**
 * The collar and the neckerchief's wrap fitted round the neck they sit on (FEAT-291, WP-NECKFIT; garments.json ring):
 * the drape wraps them round the average man's neck, and the fit had only pushed out what lay in his own (the ICT head's
 * neck, his build's): a collar stood 1-3 cm off it in places, the kerchief's wrap lay where the collar's faces turned
 * (a woman's collar folded over at her throat) and in it. Each vertex of a panel on ring.parts measured along the
 * level ray from the ring's own axis (its vertices' centre by height, fitted as a line) through it: the furthest face
 * of what it goes round within ring.reach past it (a collar: his body; a garment held clear of what is under it, D.clear:
 * the garments under it and his body). A collar's vertex put ring.collar (m) off his neck there, by its height in its
 * panel (its top all the way, its foot sewn to the neckline not moved; ring.foot: the share of its height from the foot
 * not moved), by his skin's normal there; a clear garment's put at least its gap over them, over a window of heights round it
 * (ring.window, ring.rays a side), and skinned as the faces it lies over (within ring.blend of the nearest; posed, the
 * two move as one), all of it. → null (no ring) or { moved, took (which
 * took the skin of the face under it), n (how many moved), si, sw (the clear garment's new skins, 4 a vertex; null for a
 * collar), worst (the furthest moved, m), on (the ring's vertices), way (n × 3: each one's way out from the axis, level) }.
 */
export const RING_RULE = GARMENT_RULES.ring;
const QR = { a: 0, b: 0, c: 0, u: 0, v: 0, w: 0, n: [0, 0, 0], sd: 0 };
export function ringFit(D, pos, n, B, done = []) {
  const R = RING_RULE, PP = D.panelParts, PN = D.panel, uv = D.uv;
  if (!R || !PP || !PN || D.shell) return null;
  const on = [];
  for (let i = 0; i < n; i++) if (R.parts.includes(PP[PN[i]])) on.push(i);
  if (on.length < R.least) return null;
  const over = D.clear > 0;
  // (the ring's axis: its vertices' centre against height, a line)
  let sy = 0, syy = 0, sx = 0, sz = 0, sxy = 0, szy = 0, ylo = Infinity, yhi = -Infinity;
  for (const i of on) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    (sy += y), (syy += y * y), (sx += x), (sz += z), (sxy += x * y), (szy += z * y);
    (ylo = Math.min(ylo, y)), (yhi = Math.max(yhi, y));
  }
  const m = on.length, vy = syy - (sy * sy) / m;
  const ax = vy > 1e-9 ? (sxy - (sx * sy) / m) / vy : 0, az = vy > 1e-9 ? (szy - (sz * sy) / m) / vy : 0;
  const cx = (y) => sx / m + ax * (y - sy / m), cz = (y) => sz / m + az * (y - sy / m);
  // (what it goes round: faces near its band of height, in cells of ring.cell)
  // (a clear garment's other vertices skinned as the face they lie over too: the band its whole height)
  if (over) for (let i = 0; i < n; i++) (ylo = Math.min(ylo, pos[i * 3 + 1])), (yhi = Math.max(yhi, pos[i * 3 + 1]));
  const H = R.cell, y0 = ylo - R.reach, y1 = yhi + R.reach;
  const meshes = (over ? [...done, B] : [B]).filter((M) => M?.idx && M.pos);
  const cell = new Map(), C = (v) => Math.floor(v / H) + 512, key = (x, y, z) => x * 1048576 + y * 1024 + z;
  meshes.forEach((M, u) => {
    const P = M.pos, I = M.idx;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      if (Math.max(P[a + 1], P[b + 1], P[c + 1]) < y0 || Math.min(P[a + 1], P[b + 1], P[c + 1]) > y1) continue;
      const lo = [0, 1, 2].map((q) => C(Math.min(P[a + q], P[b + q], P[c + q]))), hi = [0, 1, 2].map((q) => C(Math.max(P[a + q], P[b + q], P[c + q])));
      for (let x = lo[0]; x <= hi[0]; x++)
        for (let y = lo[1]; y <= hi[1]; y++)
          for (let z = lo[2]; z <= hi[2]; z++) {
            const k = key(x, y, z);
            let L = cell.get(k);
            if (!L) cell.set(k, (L = []));
            L.push(u, t);
          }
    }
  });
  if (!cell.size) return null;
  // (each panel's height: its top v the least)
  const vlo = new Map(), vhi = new Map();
  for (const i of on) {
    const p = PN[i], v = uv[i * 2 + 1];
    vlo.set(p, Math.min(vlo.get(p) ?? Infinity, v));
    vhi.set(p, Math.max(vhi.get(p) ?? -Infinity, v));
  }
  const moved = new Uint8Array(n), way = new Float32Array(n * 3), took = over ? new Uint8Array(n) : null, si = over ? D.si.slice() : null, sw = over ? D.sw.slice() : null;
  const seen = new Set(), W = new Map();
  // (the furthest face a level ray from (ox, y, oz) along (dx, dz) crosses within tMax and past tMin: Möller-Trumbore)
  const cast = (ox, y, oz, dx, dz, tMax, tMin = 0) => {
    let best = -1;
    seen.clear();
    for (let s = 0; s <= tMax + H; s += H / 2) {
      const L = cell.get(key(C(ox + dx * s), C(y), C(oz + dz * s)));
      if (!L) continue;
      for (let q = 0; q < L.length; q += 2) {
        const u = L[q], t = L[q + 1], sk = u * 1e8 + t;
        if (seen.has(sk)) continue;
        seen.add(sk);
        const P = meshes[u].pos, I = meshes[u].idx, A = I[t] * 3, Bb = I[t + 1] * 3, Cc = I[t + 2] * 3;
        const e1x = P[Bb] - P[A], e1y = P[Bb + 1] - P[A + 1], e1z = P[Bb + 2] - P[A + 2];
        const e2x = P[Cc] - P[A], e2y = P[Cc + 1] - P[A + 1], e2z = P[Cc + 2] - P[A + 2];
        // p = d × e2 (d = (dx, 0, dz))
        const px = -dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y;
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-12) continue;
        const f = 1 / det, tx = ox - P[A], ty = y - P[A + 1], tz = oz - P[A + 2];
        const w1 = (tx * px + ty * py + tz * pz) * f;
        if (w1 < 0 || w1 > 1) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
        const w2 = (dx * qx + dz * qz) * f;
        if (w2 < 0 || w1 + w2 > 1) continue;
        const h = (e2x * qx + e2y * qy + e2z * qz) * f;
        if (h > 0 && h >= tMin && h <= tMax && h > best) best = h;
      }
    }
    return best;
  };
  // (the skin of the faces under it within ring.blend (m) of its nearest, each by its nearness and its point's skin)
  const hitsAt = [];
  const skinAt = (i, px, y, pz) => {
    const gx = C(px), gy = C(y), gz = C(pz);
    let nd = Infinity;
    hitsAt.length = 0;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) {
          const L = cell.get(key(gx + a, gy + b, gz + c));
          if (L)
            for (let q = 0; q < L.length; q += 2) {
              const u = L[q], t = L[q + 1], M = meshes[u], I = M.idx;
              if (!M.si || !M.sw) continue;
              const d = Math.sqrt(closestOnTri(px, y, pz, M.pos, I[t] * 3, I[t + 1] * 3, I[t + 2] * 3, _bc));
              if (d > R.reach) continue;
              nd = Math.min(nd, d);
              hitsAt.push(d, u, t, _bc[0], _bc[1], _bc[2]);
            }
        }
    if (!(nd < Infinity)) return;
    W.clear();
    const seenT = new Set();
    for (let h = 0; h < hitsAt.length; h += 6) {
      const d = hitsAt[h], u = hitsAt[h + 1], t = hitsAt[h + 2], f = R.blend > 0 ? 1 - (d - nd) / R.blend : d <= nd ? 1 : 0;
      if (!(f > 0) || seenT.has(u * 1e8 + t)) continue;
      seenT.add(u * 1e8 + t);
      const M = meshes[u], I = M.idx;
      for (let c = 0; c < 3; c++)
        for (let k = 0; k < 4; k++) {
          const j = I[t + c] * 4 + k, w = M.sw[j] * hitsAt[h + 3 + c] * f;
          if (w > 0) W.set(M.si[j], (W.get(M.si[j]) ?? 0) + w);
        }
    }
    const top = [...W].sort((a, b) => b[1] - a[1]).slice(0, 4), s = top.reduce((a, e) => a + e[1], 0) || 1;
    for (let k = 0; k < 4; k++) (si[i * 4 + k] = top[k]?.[0] ?? 0), (sw[i * 4 + k] = top[k] ? top[k][1] / s : 0);
    took[i] = 1;
  };
  let count = 0, worst = 0;
  // (a vertex placed on its level ray: → { ox, oz, dx, dz, r, to } (its radius from the axis now and where it goes) or null
  // (no face crossed))
  const place = (i, x, y, z) => {
    const ox = cx(y), oz = cz(y);
    let dx = x - ox, dz = z - oz;
    const r = Math.hypot(dx, dz);
    if (!(r > 1e-4)) return null;
    (dx /= r), (dz /= r);
    // (the furthest face it crosses out to reach past the vertex; a clear garment's over a window of heights round it too:
    // a collar turned down at his throat lies in two layers, the lower one's faces turned down under the kerchief's knot)
    // (within ring.reach of it inward too, WP-FIXPEOPLE: where the ring's axis is not inside the neck (an old heavy man's
    // thinner neck under a person's head: the collar's centre 1.5 cm off his neck's) the ray crossed only the neck's near
    // side by the axis, and the collar's vertex went 4 cm in, to 8 mm off the axis; none found within reach: left as it is)
    const tMin = Math.max(0, r - R.reach);
    let best = cast(ox, y, oz, dx, dz, r + R.reach, tMin);
    if (over)
      for (let k = 1; k <= R.rays; k++)
        for (const sg of [-1, 1]) {
          const yk = y + (sg * k * R.window) / R.rays;
          best = Math.max(best, cast(cx(yk), yk, cz(yk), dx, dz, r + R.reach, tMin));
        }
    if (best < 0) return null;
    if (over) return { ox, oz, dx, dz, r, to: Math.max(r, best + D.clear) };
    const p = PN[i], span = vhi.get(p) - vlo.get(p);
    const h = span > 1e-6 ? Math.min(1, Math.max(0, ((vhi.get(p) - uv[i * 2 + 1]) / span - R.foot) / (1 - R.foot))) : 1;
    // (ring.collar off his skin by its normal: out along the level ray until his nearest skin is that far, a few steps;
    // under the jaw the neck leans in and the level distance is the longer)
    let t = best + R.collar, ok = false;
    for (let it = 0; it < 6; it++) {
      if (!nearestBody(B, ox + dx * t, y, oz + dz * t, QR)) break;
      const e = R.collar - QR.sd;
      if (Math.abs(e) < 5e-4) {
        ok = true;
        break;
      }
      t += e;
    }
    ok = ok && Math.abs(t - best) <= R.reach;
    let to = r + h * h * (3 - 2 * h) * ((ok ? t : best + R.collar) - r);
    // (where it is put: not in him, nor nearer than half ring.collar: out to it there)
    if (ok && to < t && nearestBody(B, ox + dx * to, y, oz + dz * to, QR) && QR.sd < R.collar / 2) to = t;
    return { ox, oz, dx, dz, r, to };
  };
  for (const i of on) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], P = place(i, x, y, z);
    {
      const wx = x - cx(y), wz = z - cz(y), wl = Math.hypot(wx, wz) || 1;
      (way[i * 3] = wx / wl), (way[i * 3 + 2] = wz / wl);
    }
    if (!P) continue;
    const { ox, oz, dx, dz, r, to } = P;
    // (skinned as the face it lies over: the nearest to it, where it is put, of the garments under it; the level ray's
    // could be the collar's under the wrap's lower edge, which lies on the shirt's front: a woman's chest maps apart)
    if (over) skinAt(i, ox + dx * to, y, oz + dz * to);
    if (Math.abs(to - r) < 1e-5) continue;
    pos[i * 3] = ox + dx * to;
    pos[i * 3 + 2] = oz + dz * to;
    moved[i] = 1;
    count++;
    worst = Math.max(worst, Math.abs(to - r));
  }
  if (over) {
    const ring = new Uint8Array(n);
    for (const i of on) ring[i] = 1;
    for (let i = 0; i < n; i++) if (!ring[i]) skinAt(i, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  }
  return { moved, took, way, n: count, si, sw, worst, on };
}
/**
 * A collar's triangles each turned so its normal agrees with the ring's way out from the neck where it lies (finish turns
 * each panel's by their vote; a collar turned down at his throat lies in two layers, and the lower one's faces faced in,
 * at the kerchief's knot over it: drawn two-sided, a face's way only says which side is its front). → D.idx, or a copy
 * with those triangles turned.
 */
function turnOut(D, pos, ring) {
  const idx = D.idx, W = ring.way, on = new Uint8Array(D.n);
  for (const i of ring.on) on[i] = 1;
  let out = idx;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    if (!on[a] || !on[b] || !on[c]) continue;
    const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const vx = pos[c * 3] - pos[a * 3], vy = pos[c * 3 + 1] - pos[a * 3 + 1], vz = pos[c * 3 + 2] - pos[a * 3 + 2];
    const nx = uy * vz - uz * vy, nz = ux * vy - uy * vx;
    // (not a face that lies level, whose way out the ring cannot tell: within ring.turn of across it; nor a sliver
    // under ring.sliver (m²), whose way a millimetre of his pose turns)
    const ny = uz * vx - ux * vz, wx = W[a * 3] + W[b * 3] + W[c * 3], wz = W[a * 3 + 2] + W[b * 3 + 2] + W[c * 3 + 2];
    const dn = nx * wx + nz * wz;
    const area = Math.hypot(nx, ny, nz);
    if (dn >= 0 || area < 2 * RING_RULE.sliver || -dn < RING_RULE.turn * area * Math.hypot(wx, wz)) continue;
    if (out === idx) out = idx.slice();
    (out[t + 1] = c), (out[t + 2] = b);
  }
  return out;
}
/** (softSkin.json follow: the fade of the soft skin's follow off his skin, and how near the cloth under a vertex is looked for) */
const FOLLOW = SOFT_RULES.follow;
/**
 * Each vertex's follow of the soft skin under it (before the live fade; operator/jiggleShader.js clothSoftAttrs near.fol):
 * 1 at its offset off his skin (sd ≤ off), fading to 0 over FOLLOW.reach past it; at least the follow of the nearest
 * vertex of the garments fitted under it (unders: fitDrapes' done, each with its fol) within FOLLOW.over (m), so a
 * garment never follows the lumps and the band less than what it lies on (WP-PIRATEKIT3: the snug baldric over the
 * waistcoat). → Float32Array n.
 */
export function followOver(unders, pos, n, sd, off, R = FOLLOW) {
  const fol = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = Math.max(0, Math.min(1, (sd[i] - off) / R.reach));
    fol[i] = 1 - t * t * (3 - 2 * t);
  }
  const H = R.over ?? 0;
  if (!(H > 0) || !unders?.length) return fol;
  const cell = new Map(), key = (x, y, z) => (Math.floor(x / H) + 512) * 1048576 + (Math.floor(y / H) + 512) * 1024 + (Math.floor(z / H) + 512);
  for (const L of unders) {
    if (!L?.fol) continue;
    for (let v = 0; v < L.n; v++) {
      const k = key(L.pos[v * 3], L.pos[v * 3 + 1], L.pos[v * 3 + 2]);
      let C = cell.get(k);
      if (!C) cell.set(k, (C = []));
      C.push(L, v);
    }
  }
  if (!cell.size) return fol;
  for (let i = 0; i < n; i++) {
    if (fol[i] >= 1) continue;
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const cx = Math.floor(x / H), cy = Math.floor(y / H), cz = Math.floor(z / H);
    let best = H * H, f = -1;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) {
          const C = cell.get((cx + a + 512) * 1048576 + (cy + b + 512) * 1024 + (cz + c + 512));
          if (!C) continue;
          for (let q = 0; q < C.length; q += 2) {
            const L = C[q], v = C[q + 1];
            const d = (L.pos[v * 3] - x) ** 2 + (L.pos[v * 3 + 1] - y) ** 2 + (L.pos[v * 3 + 2] - z) ** 2;
            if (d < best) (best = d), (f = L.fol[v]);
          }
        }
    if (f > fol[i]) fol[i] = f;
  }
  return fol;
}
/**
 * A man's drapes (drapeCloth's, in layer order) fitted to his sculpted body (bodyIndex): each garment's cloth pushed
 * out to its offset from the body's actual surface where it was nearer (the push spread smoothly to the cloth round
 * it; each garment fitted after the ones under it and kept over them), and the cloth near the skin skinned as the
 * skin under it is (its weights the body's at the nearest point, blended to the drape's own by distance and by how
 * live it is), so the two move alike in every pose and under any build's bone maps. → new drapes (the inputs
 * untouched; shells and gloves as they were), each with fit: { pushed, maxPush (m), skinned (vertices) } and near: {
 * n, has, tri, bar (each vertex's nearest point of the body: its triangle and barycentrics), sd (m out from it), off }.
 */
export function fitDrapes(Ds, B, maps = null) {
  if (!B?.n) return Ds;
  const done = [], fitted = [];
  const Q = { a: 0, b: 0, c: 0, u: 0, v: 0, w: 0, n: [0, 0, 0], sd: 0 };
  const R = Ds.map((D) => {
    if (!D || !D.edges?.length) return D;
    const n = D.n, pos = maps ? mapPoints(D.pos, D.si, D.sw, maps) : D.pos.slice(), off = D.off ?? 0.006;
    const has = new Uint8Array(n), sd = new Float32Array(n), r = new Float32Array(n);
    const tri = new Int32Array(n * 3), bar = new Float32Array(n * 3), nn = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      if (!nearestBody(B, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], Q)) {
        sd[i] = 1;
        continue;
      }
      has[i] = 1;
      sd[i] = Q.sd;
      r[i] = Math.max(0, off - Q.sd);
      (tri[i * 3] = Q.a), (tri[i * 3 + 1] = Q.b), (tri[i * 3 + 2] = Q.c);
      (bar[i * 3] = Q.u), (bar[i * 3 + 1] = Q.v), (bar[i * 3 + 2] = Q.w);
      (nn[i * 3] = Q.n[0]), (nn[i * 3 + 1] = Q.n[1]), (nn[i * 3 + 2] = Q.n[2]);
    }
    // the push spread along the cloth (only to what lies near the skin: a loose tail is not lifted)
    const E = D.edges;
    for (let p = 0; p < FIT.passes; p++)
      for (let e = 0; e < E.length; e += 2) {
        const a = E[e], b = E[e + 1];
        if (r[b] * FIT.spread > r[a] && has[a] && sd[a] < off + FIT.near) r[a] = r[b] * FIT.spread;
        else if (r[a] * FIT.spread > r[b] && has[b] && sd[b] < off + FIT.near) r[b] = r[a] * FIT.spread;
      }
    let pushed = 0, maxPush = 0;
    for (let i = 0; i < n; i++) {
      const k = r[i];
      if (!(k > 0)) continue;
      pos[i * 3] += nn[i * 3] * k;
      pos[i * 3 + 1] += nn[i * 3 + 1] * k;
      pos[i * 3 + 2] += nn[i * 3 + 2] * k;
      sd[i] += k;
      pushed++;
      if (k > maxPush) maxPush = k;
    }
    // (a head cloth fitted down onto his head, not only pushed out of it: the bandana on his ICT head, FEAT-361
    // WP-PIRATEKIT2; garments.json headCloth.hug)
    const hug = hugHead(D, pos, B, { has, sd, tri, bar, nn });
    // (its seams one line again after the hug moved each vertex on its own: the two crown panels' seam down the middle of
    // his forehead and over his crown had parted into a crack the skin showed through, WP-PIRATEKIT3); what the weld drew
    // into him put back out to its offset, and each head vertex's nearest point of him taken again
    if (hug?.moved && D.seams?.length && D.panel) {
      weldSeams(D.seams, D.panel, pos);
      for (let i = 0; i < n; i++) {
        if (D.panelParts?.[D.panel[i]] !== 'head' || !nearestBody(B, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], Q)) continue;
        const o = Math.max(0, off - Q.sd);
        for (let q = 0; q < 3; q++) pos[i * 3 + q] += Q.n[q] * o;
        has[i] = 1;
        sd[i] = Q.sd + o;
        (tri[i * 3] = Q.a), (tri[i * 3 + 1] = Q.b), (tri[i * 3 + 2] = Q.c);
        (bar[i * 3] = Q.u), (bar[i * 3 + 1] = Q.v), (bar[i * 3 + 2] = Q.w);
        (nn[i * 3] = Q.n[0]), (nn[i * 3 + 1] = Q.n[1]), (nn[i * 3 + 2] = Q.n[2]);
      }
    }
    // over the garments under it (fitted already): out over their nearest vertex's face by the layers' spacing
    const prev = done.length ? done[done.length - 1].off ?? 0 : 0;
    // (a shell (the boots) against his body only: not over the garments, not under the next; as drapeCloth lays it)
    // (a pinned waistband too, over a shirt tucked into it: FEAT-353)
    const push = D.shell ? null : layerPush(done, pos, new Uint8Array(n), Math.max(0.003, off - prev));
    if (push) for (let p = 0; p < 2; p++) for (let i = 0; i < n; i++) push(i);
    // (the collar and the neckerchief's wrap round the neck they sit on, FEAT-291: a collar's moved vertices measured
    // against his body again, for their skin)
    const ring = ringFit(D, pos, n, B, done);
    // (a collar's faces each turned out from the neck, as it now lies: its front turned down at his throat faced in)
    const I = ring?.n && !(D.clear > 0) ? turnOut(D, pos, ring) : D.idx;
    if (ring?.n && !(D.clear > 0))
      for (const i of ring.on) {
        if (!ring.moved[i] || !nearestBody(B, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], Q)) continue;
        has[i] = 1;
        sd[i] = Q.sd;
        (tri[i * 3] = Q.a), (tri[i * 3 + 1] = Q.b), (tri[i * 3 + 2] = Q.c);
        (bar[i * 3] = Q.u), (bar[i * 3 + 1] = Q.v), (bar[i * 3 + 2] = Q.w);
        (nn[i * 3] = Q.n[0]), (nn[i * 3 + 1] = Q.n[1]), (nn[i * 3 + 2] = Q.n[2]);
      }
    // (held clear of the faces of what is under it as fitted, FEAT-361: the neckerchief over the collar round the ICT neck)
    // (its way out its own faces' (finish turned each panel's faces out), not the body's nearest point's: under the arm
    // that was the arm's, turned in towards his side)
    const own = D.clear > 0 ? faceNormals(pos, I, n) : null;
    // (a ring's way out its way from the neck: the kerchief's wrap curled under at its lower edge, its faces turned in, and
    // read a woman's collar folded at her throat from behind, FEAT-291)
    if (own && ring) for (const i of ring.on) if (ring.way[i * 3] || ring.way[i * 3 + 2]) for (let q = 0; q < 3; q++) own[i * 3 + q] = ring.way[i * 3 + q];
    const cleared = D.clear > 0 ? clearOver(done, pos, n, D.clear, { out: own }) : 0;
    if (cleared && D.seams?.length && D.panel) weldSeams(D.seams, D.panel, pos);
    // (and what is under it held behind its faces, as fitted: the shirt through the waistcoat round the ICT neck's fit)
    const holds = D.clear > 0 && HOLDS.has(D.t);
    const behind = holds ? clearUnder({ pos, idx: I, n, t: D.t, nrm: faceNormals(pos, I, n) }, done, D.clear, { body: (x, y, z, full) => (nearestBody(B, x, y, z, Q) ? (full ? Q : Q.sd) : null) }) : 0;
    // skinned as the skin under it where it lies on him (at its offset: the shirt and the jacket over it alike); where
    // it lies off him over a garment under it (a shirt's tail over the trousers, FEAT-353), as that garment there
    const si = D.si.slice(), sw = D.sw.slice();
    const part = D.shell ? null : partKinds(D);
    // (a garment held clear of what is under it (the waistcoat, the sash) skinned as it further out: its own clear.over;
    // the waistcoat's hem had followed his hips and the trousers under it his thighs, and came through it, FEAT-361)
    const U = part ? underSkin(done, pos, n, part, D.clear > 0 && CLEAR_RULE.over ? { ...OVER, ...CLEAR_RULE.over } : OVER) : null;
    let skinned = 0, overUnder = 0;
    if (B.si && B.sw) {
      const W = new Map();
      const add = (b, w) => w > 0 && W.set(b, (W.get(b) ?? 0) + w);
      for (let i = 0; i < n; i++) {
        const t = Math.max(0, Math.min(1, (sd[i] - off - FIT.skinIn) / (FIT.skinOut - FIT.skinIn)));
        const still = 1 - (D.live?.[i] ?? 0);
        // (over a garment under it, as that garment first: the skin's weights change fast where the seat meets the thigh,
        // and the two cloths' nearest points of it were the hips' and the thigh's)
        const wu = U ? U.w[i] * still : 0;
        const wb = has[i] ? (1 - t * t * (3 - 2 * t)) * still * (1 - wu) : 0;
        if (wb <= 0.001 && wu <= 0.001) continue;
        W.clear();
        for (let k = 0; k < 4; k++) add(D.si[i * 4 + k], D.sw[i * 4 + k] * (1 - wb - wu));
        if (wb > 0.001)
          for (let c = 0; c < 3; c++) {
            const j = tri[i * 3 + c] * 4, f = bar[i * 3 + c] * wb;
            if (f > 0) for (let k = 0; k < 4; k++) add(B.si[j + k], B.sw[j + k] * f);
          }
        if (wu > 0.001) {
          for (let k = 0; k < 4; k++) add(U.si[i * 4 + k], U.sw[i * 4 + k] * wu);
          overUnder++;
        }
        const top = [...W].sort((a, b) => b[1] - a[1]).slice(0, 4);
        const s = top.reduce((a, x) => a + x[1], 0) || 1;
        for (let k = 0; k < 4; k++) (si[i * 4 + k] = top[k]?.[0] ?? 0), (sw[i * 4 + k] = top[k] ? top[k][1] / s : 0);
        if (wb > 0.001) skinned++;
      }
    }
    // (a clear garment's ring skinned as the face it lies over, FEAT-291)
    if (ring?.took) for (let i = 0; i < n; i++) if (ring.took[i]) for (let k = 0; k < 4; k++) (si[i * 4 + k] = ring.si[i * 4 + k]), (sw[i * 4 + k] = ring.sw[i * 4 + k]);
    // (a seam's two sides skinned as one along its whole length, as finish has them; FEAT-353)
    if (D.seams?.length && D.panel) weldSeamSkin(D.seams, D.panel, si, sw);
    // (its skin smoothed along its own edges where the garment says: the waistcoat's faces had spanned the arm's share
    // from a quarter to nine tenths at the armholes, and posed a face so skinned bends away from what lies under it)
    const smooth = CLEAR_RULE.smooth?.[D.t] ?? 0;
    if (smooth > 0 && D.edges?.length) {
      // (only the arms' share smoothed, garments.json clear.smoothBones: the trunk's split kept as fitted, WP-HUMANWORDS)
      smoothSkin(D.edges, n, si, sw, smooth, SMOOTH_ONLY);
      if (D.seams?.length && D.panel) weldSeamSkin(D.seams, D.panel, si, sw);
    }
    // (what is under it, where it covers it, skinned as it is: posed, the two move as one; FEAT-361)
    const under = holds && CLEAR_RULE.skin > 0 ? skinUnder({ pos, idx: I, n, si, sw, part }, done, CLEAR_RULE.skin) : 0;
    // (and their seams welded again: a seam's two sides under it and beside it had parted as he stood, the shirt's)
    if (under) for (const W of done) if (W.seams?.length && W.panel) weldSeamSkin(W.seams, W.panel, W.si, W.sw);
    // (the garments under the next one as fitted, in the space it is fitted in: their skin and parts for the one over them)
    // (how much of the soft skin under it each vertex follows (operator/jiggleShader.js clothSoftAttrs): faded out past its
    // offset, but at least as much as the cloth under it there: WP-PIRATEKIT3, the snug baldric (its offset its own
    // thickness) had followed half as much as the waistcoat under it, which then came through it on his chest)
    const fol = D.shell ? null : followOver(done, pos, n, sd, off);
    if (!D.shell) done.push({ n, pos: maps ? pos.slice() : pos, fol, nrm: faceNormals(pos, I, n), idx: I, off, si, sw, part, seams: D.seams, panel: D.panel, panelParts: D.panelParts, edges: D.edges });
    const mine = D.shell ? null : done[done.length - 1];
    // back to the bind pose: where its new skin carries it to the place it was fitted to
    const bind = maps ? unmapPoints(pos, si, sw, maps) : pos;
    const depth = D.depth.slice();
    for (let i = 0; i < n; i++) if (r[i] > 0) depth[i] += r[i];
    if (hug) for (let i = 0; i < n; i++) if (hug.pull[i] > 0) depth[i] = Math.max(off * 0.5, depth[i] - hug.pull[i]);
    // (where each vertex lies over his body: the soft skin under it, FEAT-24: operator/jiggleShader.js clothSoftAttrs)
    const near = { n, has, tri, bar, sd, off, ...(fol ? { fol } : {}) };
    const F = { ...D, idx: I, pos: bind, nrm: faceNormals(bind, I, n), si, sw, depth, near, fit: { pushed, maxPush, skinned, overUnder, cleared, behind, under, ring: ring?.n ?? 0, ringWorst: ring?.worst ?? 0, hugged: hug?.moved ?? 0 } };
    if (mine) fitted.push([F, mine]);
    return F;
  });
  // (a garment held behind the ones fitted over it (clearUnder) moved after it was fitted: its bind pose from where it is)
  // (the seat's two back panels each on its own side of its seam, as fitted: FEAT-361 WP-PIRATEKIT)
  for (const [F, M] of fitted) seatAgain({ ...F, pos: M.pos });
  for (const [F, M] of fitted) {
    F.pos = maps ? unmapPoints(M.pos, F.si, F.sw, maps) : M.pos;
    F.nrm = faceNormals(F.pos, F.idx, F.n);
  }
  return R;
}
/**
 * The bind pose's points as a build's bone maps place them at rest (maps: per bone of BONE_NAMES a linear map M (9,
 * row by row) and a shift t (3): a vertex of that bone goes to M v + t (operator/rig.js setBody: J' + M (v − J)),
 * blended by the points' skin (si, sw).
 */
export function mapPoints(P, si, sw, maps) {
  const n = P.length / 3, out = new Float32Array(n * 3), M = maps.M, T = maps.t;
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    let ox = 0, oy = 0, oz = 0;
    for (let k = 0; k < 4; k++) {
      const w = sw[i * 4 + k];
      if (!(w > 0)) continue;
      const b = si[i * 4 + k], m = b * 9, t = b * 3;
      ox += w * (M[m] * x + M[m + 1] * y + M[m + 2] * z + T[t]);
      oy += w * (M[m + 3] * x + M[m + 4] * y + M[m + 5] * z + T[t + 1]);
      oz += w * (M[m + 6] * x + M[m + 7] * y + M[m + 8] * z + T[t + 2]);
    }
    (out[i * 3] = ox), (out[i * 3 + 1] = oy), (out[i * 3 + 2] = oz);
  }
  return out;
}
/** mapPoints undone: the bind pose's points that these skins (si, sw) carry to Q (the blend of the maps inverted). */
export function unmapPoints(Q, si, sw, maps) {
  const n = Q.length / 3, out = new Float32Array(n * 3), M = maps.M, T = maps.t;
  const A = new Float64Array(9), b = new Float64Array(3);
  for (let i = 0; i < n; i++) {
    A.fill(0);
    b.fill(0);
    for (let k = 0; k < 4; k++) {
      const w = sw[i * 4 + k];
      if (!(w > 0)) continue;
      const B = si[i * 4 + k];
      for (let q = 0; q < 9; q++) A[q] += w * M[B * 9 + q];
      for (let q = 0; q < 3; q++) b[q] += w * T[B * 3 + q];
    }
    const x = Q[i * 3] - b[0], y = Q[i * 3 + 1] - b[1], z = Q[i * 3 + 2] - b[2];
    const c0 = A[4] * A[8] - A[5] * A[7], c1 = A[5] * A[6] - A[3] * A[8], c2 = A[3] * A[7] - A[4] * A[6];
    const det = A[0] * c0 + A[1] * c1 + A[2] * c2;
    if (Math.abs(det) < 1e-9) {
      (out[i * 3] = Q[i * 3]), (out[i * 3 + 1] = Q[i * 3 + 1]), (out[i * 3 + 2] = Q[i * 3 + 2]);
      continue;
    }
    const d = 1 / det;
    out[i * 3] = (c0 * x + (A[2] * A[7] - A[1] * A[8]) * y + (A[1] * A[5] - A[2] * A[4]) * z) * d;
    out[i * 3 + 1] = (c1 * x + (A[0] * A[8] - A[2] * A[6]) * y + (A[2] * A[3] - A[0] * A[5]) * z) * d;
    out[i * 3 + 2] = (c2 * x + (A[1] * A[6] - A[0] * A[7]) * y + (A[0] * A[4] - A[1] * A[3]) * z) * d;
  }
  return out;
}
/** A mesh's vertex normals (the faces' area-weighted sum). */
function faceNormals(pos, idx, n) {
  const nrm = new Float32Array(n * 3);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const o of [a, b, c]) (nrm[o] += nx), (nrm[o + 1] += ny), (nrm[o + 2] += nz);
  }
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1;
    (nrm[i * 3] /= l), (nrm[i * 3 + 1] /= l), (nrm[i * 3 + 2] /= l);
  }
  return nrm;
}
/** How far out from his skin a plate carrier must sit over these clothes (m): their thicknesses and gaps, a little slack. */
export function kitCap(gs) {
  let t = 0;
  for (const g of gs) if (!g.shell && g.layer <= 3 && g.panels?.some((p) => p.part === 'torso')) t += (g.thick ?? 1) / 1000 + 0.003;
  return t + 0.006;
}

/* ---------- live: close up, where it matters ---------- */
/**
 * The level of detail of a clothed figure: 'live' (a simulation of his live panels: iters, sub),
 * 'baked' (the drape skinned), by the tier (quality.js cloth: 0 none live .. 3 ultra) and the
 * distance (m) against near (quality.js clothNear). (Past his near meshes the figure draws his old
 * painted clothes: operator/clothFigure.js.)
 */
export function clothLod(tier = 1, dist = 0, near = 4) {
  if (!(tier > 0) || dist > near) return { mode: 'baked', iters: 0, sub: 0 };
  return { mode: 'live', iters: [0, 3, 5, 8][Math.min(3, tier)], sub: tier >= 3 ? 2 : 1 };
}

/** His limbs as capsules in the bind pose: [{ bone, a, b, r }] (the average man's radii, his layers added). */
export function bodyCapsules(L = null) {
  const g = (k) => (L ? (() => {
    const t = tissueOf(L, k);
    return t.dFat + t.dMuscle;
  })() : 0);
  const C = [
    { bone: 'hips', a: [0, 0.88, -0.01], b: [0, 1.05, -0.005], r: 0.15 + g('pelvis') },
    { bone: 'spine', a: [0, 1.05, 0], b: [0, 1.2, 0], r: 0.13 + g('abdomen') },
    { bone: 'chest', a: [0, 1.2, -0.005], b: [0, 1.4, -0.01], r: 0.135 + g('chest') },
    { bone: 'neck', a: [0, 1.44, 0], b: [0, 1.56, 0.01], r: 0.055 + g('neck') },
  ];
  for (const A of ARM) {
    C.push({ bone: 'upperArm' + A.side, a: A.S, b: A.E, r: 0.05 + g('upperArm') });
    C.push({ bone: 'foreArm' + A.side, a: A.E, b: A.W, r: 0.042 + g('foreArm') });
  }
  for (const L2 of LEG) {
    C.push({ bone: 'thigh' + L2.side, a: L2.hip, b: L2.knee, r: 0.075 + g('thigh') });
    C.push({ bone: 'shin' + L2.side, a: L2.knee, b: L2.ank, r: 0.052 + g('shin') });
  }
  return C;
}

/**
 * The live cloth of a drape: its live vertices simulated (world space), the rest where the skin
 * carries them (set each step), the live ones tethered to there (live × 0.35 m at most). A net of
 * the one line simulation (sim/lines.js makeMeshCloth, stepNet; PLAN3 EX: no solver of its own):
 * its live vertices and the held ones their edges reach, the drape's edges and bends its
 * constraints, his posed limbs its capsules, its cloth the shared table's (CLOTHS by the garment's
 * material), so a blade cuts it as it cuts a curtain (cut: the triangles the stroke passes through
 * gone from what is drawn, the edges it crosses parted in the net: the cloth either side hangs free).
 * step(dt, skinned (Float32 xyz of every vertex, posed), capsules ([{ a, b, r }] posed), wind
 * ([x, y, z, gust] m/s), opts { iters, sub, mat, wet (0..1: heavier), g }) → its positions (pos).
 */
export class LiveCloth {
  constructor(D, o = {}) {
    this.D = D;
    this.n = D.n;
    this.pos = null;
    this.t = 0;
    // (only the constraints with a live end: the rest is the skin's; all: the whole garment but what is pinned on him)
    const L = (this.live = o.all ? D.live.map((v, i) => (D.pin?.[i] ? 0 : Math.max(v, 0.75))) : D.live);
    this.all = !!o.all;
    this.holds = new Map(); // drape vertex → [x, y, z] (world): held by a hand
    const id = new Int32Array(D.n).fill(-1);
    const pts = [];
    const idOf = (v) => (id[v] >= 0 ? id[v] : ((id[v] = pts.length), pts.push(v), id[v]));
    const E = [], R = [];
    for (let e = 0; e < D.rest.length; e++) {
      const a = D.edges[e * 2], b = D.edges[e * 2 + 1];
      if (L[a] > 0 || L[b] > 0) E.push(idOf(a), idOf(b)), R.push(D.rest[e]);
    }
    const B = [], BR = [];
    for (let e = 0; e < D.bendRest.length; e++) {
      const a = D.bends[e * 2], b = D.bends[e * 2 + 1];
      if (L[a] > 0 || L[b] > 0) B.push(idOf(a), idOf(b)), BR.push(D.bendRest[e]);
    }
    const T = [];
    for (let t = 0; t + 2 < (D.idx?.length ?? 0); t += 3) if (id[D.idx[t]] >= 0 && id[D.idx[t + 1]] >= 0 && id[D.idx[t + 2]] >= 0) T.push(id[D.idx[t]], id[D.idx[t + 1]], id[D.idx[t + 2]]);
    this.pts = Uint32Array.from(pts); // (the net's points: the drape's vertices)
    this.id = id;
    this.E = Uint32Array.from(E);
    this.R = Float32Array.from(R);
    this.B = Uint32Array.from(B);
    this.BR = Float32Array.from(BR);
    this.T = Uint32Array.from(T);
    this.act = Uint32Array.from([...Array(D.n).keys()].filter((i) => L[i] > 0));
    this.mat = null;
    this.off = D.off + 0.004;
    this.net = null;
    this.gone = null; // (per triangle of the drape: cut away)
    this.cuts = 0;
  }
  get active() {
    return this.act.length;
  }
  /** Its net for a cloth (CLOTH_MATERIALS entry), made on first use; again when its cloth changes. */
  netFor(mat = CLOTH_MATERIALS.cotton) {
    if (this.net && this.mat === mat) return this.net;
    const D = this.D, pts = this.pts, P = this.pos ?? D.pos, LV = this.live;
    const key = Object.keys(CLOTH_MATERIALS).find((k) => CLOTH_MATERIALS[k] === mat) ?? 'cotton';
    const C = CLOTHS[key] ?? CLOTHS.cotton;
    const pos = new Float64Array(pts.length * 3), free = new Uint8Array(pts.length), tether = new Float32Array(pts.length);
    for (let q = 0; q < pts.length; q++) {
      const v = pts[q];
      pos[q * 3] = P[v * 3];
      pos[q * 3 + 1] = P[v * 3 + 1];
      pos[q * 3 + 2] = P[v * 3 + 2];
      free[q] = LV[v] > 0 ? 1 : 0;
      tether[q] = LV[v] * 0.35;
    }
    // (its own weight and fold from the garment's table, its strength and stretch from the shared one)
    // (the wind's share he lets through to his clothes is LIVE_WIND's: not the weave's again)
    const M = { ...C, porous: 0, gsm: mat.weight ?? C.gsm, bend: C.bend * (0.5 + 2 * (mat.bend ?? 0.1)) };
    const old = this.net;
    const N = makeMeshCloth({ pos, edges: this.E, rest: this.R, bends: this.B, bendRest: this.BR, tris: this.T, material: key, M, free, tears: false, damp: 0.9, r: 0, name: 'his clothes' });
    N.off = this.off;
    N.tether = tether;
    N.home = new Float64Array(pos);
    // (what was cut stays cut)
    if (old && old.nc === N.nc) for (let c = 0; c < N.nc; c++) if (old.broken[c]) (N.broken[c] = 1), (N.why[c] = old.why[c]);
    this.net = N;
    this.mat = mat;
    return N;
  }
  reset(skinned) {
    this.pos = Float32Array.from(skinned);
    const N = this.net;
    if (N) for (let q = 0; q < this.pts.length; q++) for (let k = 0; k < 3; k++) N.x[q * 3 + k] = N.px[q * 3 + k] = N.home[q * 3 + k] = skinned[this.pts[q] * 3 + k];
  }
  step(dt, skinned, caps, wind = [0, 0, 0, 0], o = {}) {
    if (!this.pos || this.pos.length !== skinned.length) this.reset(skinned);
    const { pos, pts, D } = this;
    const L = this.live;
    const iters = o.iters ?? 4, sub = o.sub ?? 1;
    const N = this.netFor(o.mat ?? CLOTH_MATERIALS.cotton);
    this.t += dt;
    // the fixed ones where the skin is; every point's place on the skin (its tether's middle)
    pos.set(skinned);
    if (!pts.length) return pos;
    const x = N.x, px = N.px, home = N.home;
    const press = o.press ?? -Infinity;
    for (let q = 0; q < pts.length; q++) {
      const v3 = pts[q] * 3, q3 = q * 3;
      home[q3] = skinned[v3];
      home[q3 + 1] = skinned[v3 + 1];
      home[q3 + 2] = skinned[v3 + 2];
      // (and, lying, what is under him: pressed to the ground by his weight, held where his skin carries it; o.press: the height)
      if (!(L[pts[q]] > 0) || home[q3 + 1] < press) for (let k = 0; k < 3; k++) x[q3 + k] = px[q3 + k] = home[q3 + k];
    }
    // the wind where he is (sheltered by him: a share of it), its gusts, a flutter across the cloth
    const t = this.t;
    const gust = 1 + (wind[3] ?? 0) * 0.6 * Math.sin(t * 2.3) * Math.sin(t * 0.7 + 1.3);
    const env = (this.env ??= { bodies: [], capsules: null, windOn: false, g: 9.8, windAt: null });
    // (its pull grows with the wind's speed, not its square: a breeze already lifts a cape)
    const K = LIVE_WIND * gust * Math.sqrt(12 / Math.max(1, Math.hypot(wind[0], wind[1], wind[2])));
    env.capsules = caps;
    env.windOn = Math.abs(wind[0]) + Math.abs(wind[1]) + Math.abs(wind[2]) > 1e-4;
    env.windAt = (p, out) => {
      const f = K * (1 + 0.25 * Math.sin(t * 7 + p[0] * 9 + p[1] * 7 + p[2] * 5));
      out[0] = wind[0] * f;
      out[1] = wind[1] * f;
      out[2] = wind[2] * f;
      return out;
    };
    env.g = -(o.g ?? -9.8);
    // (the ground under him where he lies (a ragdoll on it: ClothRig.late): his cloak spreads on it, not through it)
    env.floor = o.floor ?? -Infinity;
    N.wetNow = (o.wet ?? 0) * 0.6;
    N.sub = Math.max(2, Math.min(6, Math.round(iters * sub * 0.6)));
    N.asleep = false;
    // (held by a hand: put where the hand is, weightless while held; its neighbours follow by the cloth)
    for (const [v, p] of this.holds) {
      const q = this.id[v];
      if (q < 0) continue;
      if (N.w0[q] > 0) (N.held ??= new Map()).set(q, N.w0[q]), (N.w0[q] = 0);
      // (no further from where his skin carries it than the cloth reaches: it is sewn on him)
      const q3 = q * 3, ex = p[0] - home[q3], ey = p[1] - home[q3 + 1], ez = p[2] - home[q3 + 2];
      const dd = Math.hypot(ex, ey, ez), mx = (N.tether?.[q] ?? 0.3) * 1.3, f = dd > mx ? mx / dd : 1;
      x[q3] = px[q3] = home[q3] + ex * f;
      x[q3 + 1] = px[q3 + 1] = home[q3 + 1] + ey * f;
      x[q3 + 2] = px[q3 + 2] = home[q3 + 2] + ez * f;
    }
    stepNet(N, Math.min(1 / 30, dt), env);
    // (all: what is not live as worn (a fitted shirt) eases back onto where his skin carries it once let go)
    if (this.all) {
      // (a damped spring: it does not sag under its own weight as worn, and comes back without ringing)
      const k = 1 - Math.exp(-14 * Math.min(1 / 30, dt));
      for (let q = 0; q < pts.length; q++) {
        if (D.live[pts[q]] > 0 || !(L[pts[q]] > 0) || this.holds.has(pts[q])) continue;
        const q3 = q * 3;
        for (let c = 0; c < 3; c++) {
          const v = x[q3 + c] - px[q3 + c];
          x[q3 + c] += (home[q3 + c] - x[q3 + c]) * k;
          px[q3 + c] = x[q3 + c] - v * 0.5;
        }
      }
    }
    for (let q = 0; q < pts.length; q++) {
      if (!(L[pts[q]] > 0)) continue;
      const v3 = pts[q] * 3, q3 = q * 3;
      pos[v3] = x[q3];
      pos[v3 + 1] = x[q3 + 1];
      pos[v3 + 2] = x[q3 + 2];
    }
    return pos;
  }
  /**
   * A blade's stroke through the garment: its edge from a0 (by the hilt) to b0 (the tip) swept to
   * a1 → b1, in the space of P (its live positions: the world's; or the drape's own, D.pos: the bind
   * pose). The triangles it passes through are gone from what is drawn (gone, index()), the net's
   * edges it crosses parted: the cloth either side of the cut hangs and moves free. → triangles cut.
   */
  cut(a0, b0, a1, b1, P = this.pos ?? this.D.pos) {
    const D = this.D, I = D.idx;
    const nt = (I.length / 3) | 0;
    const p = [0, 0, 0], q = [0, 0, 0];
    const cross = (a, b) => {
      p[0] = P[a * 3]; p[1] = P[a * 3 + 1]; p[2] = P[a * 3 + 2];
      q[0] = P[b * 3]; q[1] = P[b * 3 + 1]; q[2] = P[b * 3 + 2];
      return crossesSweep(p, q, a0, b0, a1, b1);
    };
    let n = 0;
    for (let t = 0; t < nt; t++) {
      if (this.gone?.[t]) continue;
      const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
      if (!cross(a, b) && !cross(b, c) && !cross(c, a)) continue;
      (this.gone ??= new Uint8Array(nt))[t] = 1;
      n++;
    }
    if (!n) return 0;
    const N = this.netFor(this.mat ?? CLOTH_MATERIALS.cotton);
    for (let c = 0; c < N.structEnd; c++) if (!N.broken[c] && cross(this.pts[N.a[c * 2]], this.pts[N.a[c * 2 + 1]])) part(N, c, 'cut');
    N.events.length = 0;
    this.cuts++;
    return n;
  }
  /**
   * The live vertex nearest a ray (o, d: world; d unit) within r of it, in its live positions
   * (this.pos: the last step's) → { v, t (along the ray), dist } or null.
   */
  nearest(o, d, r = 0.06) {
    const P = this.pos;
    if (!P) return null;
    let best = null;
    for (let i = 0; i < this.n; i++) {
      if (!(this.live[i] > 0)) continue;
      const ex = P[i * 3] - o[0], ey = P[i * 3 + 1] - o[1], ez = P[i * 3 + 2] - o[2];
      const t = ex * d[0] + ey * d[1] + ez * d[2];
      if (t <= 0) continue;
      const dist = Math.hypot(ex - t * d[0], ey - t * d[1], ez - t * d[2]);
      if (dist < r && (!best || t + dist * 4 < best.t + best.dist * 4)) best = { v: i, t, dist };
    }
    return best;
  }
  /** Held by a hand at p (world): the vertex goes there each step and drags the cloth round it (live vertices only). */
  hold(v, p) {
    if (!(this.live[v] > 0)) return false;
    this.holds.set(v, [p[0], p[1], p[2]]);
    return true;
  }
  /** Let go: it falls back by the cloth and its tether to where his skin carries it. */
  release(v = null) {
    const N = this.net;
    for (const k of v == null ? [...this.holds.keys()] : [v]) {
      this.holds.delete(k);
      const q = this.id[k];
      if (N?.held?.has(q)) (N.w0[q] = N.held.get(q)), N.held.delete(q);
    }
  }
  /** The drape's triangles that are left (its index without the ones cut away), or null: all of them. */
  index() {
    if (!this.gone) return null;
    const I = this.D.idx, out = [];
    for (let t = 0; t * 3 < I.length; t++) if (!this.gone[t]) out.push(I[t * 3], I[t * 3 + 1], I[t * 3 + 2]);
    return out;
  }
}
/** The share of the wind a man's clothes feel on their faces (he shelters them; the old solver's gentle pull kept). */
const LIVE_WIND = 0.3;

/* ---------- what his garments cover all round (FEAT-257) ---------- */
/**
 * What his garments cover of his bare skin all round, in his bind pose: the shader cuts his skin away there
 * (operator/shader.js coverCut, uSkC), so no foot comes through a boot nor a knee through his trousers however the
 * coarser cloth's flat triangles lie over the finer body. From each drape's still vertices only (the live ones move;
 * the caller leaves out a garment a blade has cut): each 2 cm band of his legs and trunk (by height) and of his arms
 * (by their place, shoulder 0, elbow 1, wrist 2, as the body's own aG) is covered where cloth lies at every bearing
 * round it (all but one of o.bearings); the longest such run, less o.margin inside its ends; his feet below his
 * boots' tops less the margin. Both sides must be covered (the lesser of the two).
 *   list: [{ g (normalized garment), D (its drape) }]; o: { margin (m), bearings, band (m), armBand (of the arm's place) }
 *   → { legs: [y0, y1], arms: [t0, t1], trunk: [y0, y1], feet: y } (a span with y0 ≥ y1, or feet 0: nothing there)
 */
const SAMPLE = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [1 / 3, 1 / 3, 1 / 3]];
export function coverOfDrapes(list, o = {}) {
  const margin = o.margin ?? 0.03, NB = o.bearings ?? 12, band = o.band ?? 0.02, armBand = o.armBand ?? 0.05;
  const NY = Math.ceil(1.6 / band), NA = Math.ceil(2.2 / armBand);
  const bins = { legL: new Uint16Array(NY), legR: new Uint16Array(NY), trunk: new Uint16Array(NY), armL: new Uint16Array(NA), armR: new Uint16Array(NA) };
  let feet = 0;
  const mark = (B, k, a) => {
    if (k < 0 || k >= B.length) return;
    const b = ((Math.floor(((a + Math.PI) / TAU) * NB) % NB) + NB) % NB;
    B[k] |= 1 << b;
  };
  for (const { g, D } of list) {
    if (!D) continue;
    if (g.shell === 'feet') {
      // (WP-SCRIPTRUN3: a strappy sandal's straps leave her foot's skin seen between them: nothing cut under it)
      if (!g.straps) feet = Math.max(feet, 0.1 + (g.h ?? 0.24) - margin);
      continue;
    }
    if (g.shell) continue;
    // (a sheer cloth hides nothing: his skin is seen through it; AAA-4)
    if ((CLOTH_MATERIALS[g.mat]?.open ?? 0) >= (o.join?.sheer ?? 0.15)) continue;
    // (each still triangle sampled at its corners, its edges' middles and its middle: the cloth's 2.5 cm grid is
    // coarser than the bands)
    const I = D.idx, Pp = D.pos;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2];
      if (D.live?.[a] > 0 || D.live?.[b] > 0 || D.live?.[c] > 0) continue;
      const part = g.panels[D.panel[a]]?.part;
      for (const w of SAMPLE) {
        const p = [0, 1, 2].map((k) => Pp[a * 3 + k] * w[0] + Pp[b * 3 + k] * w[1] + Pp[c * 3 + k] * w[2]);
      const ky = Math.floor(p[1] / band);
      if (part === 'torso' || part === 'legL' || part === 'legR') mark(bins.trunk, ky, Math.atan2(p[2], p[0]));
      if (part === 'legL' || part === 'legR') {
        const L = LEG[part === 'legL' ? 1 : 0];
        const s = p[1] >= L.knee[1] ? clamp((L.hip[1] - p[1]) / (L.hip[1] - L.knee[1]), 0, 1) : clamp((L.knee[1] - p[1]) / (L.knee[1] - L.ank[1]), 0, 1);
        const a = p[1] >= L.knee[1] ? L.hip : L.knee, b = p[1] >= L.knee[1] ? L.knee : L.ank;
        mark(bins[part], ky, Math.atan2(p[2] - (a[2] + (b[2] - a[2]) * s), p[0] - (a[0] + (b[0] - a[0]) * s)));
      } else if (part === 'armL' || part === 'armR') {
        const A = ARM[part === 'armL' ? 1 : 0], C = SC.ARMS[part === 'armL' ? 1 : 0].C ?? A.W;
        const u = segParam(p, A.S, A.E), v = segParam(p, A.E, C);
        const fore = v.d < u.d, a0 = fore ? A.E : A.S, a1 = fore ? C : A.E, tt = fore ? 1 + v.t : u.t;
        const ax = nrmz(sub(a1, a0)), tc = clamp(fore ? v.t : u.t, 0, 1);
        const r = sub(p, [a0[0] + (a1[0] - a0[0]) * tc, a0[1] + (a1[1] - a0[1]) * tc, a0[2] + (a1[2] - a0[2]) * tc]);
        const X = nrmz(cross(ax, Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), Y = cross(ax, X);
        mark(bins[part], Math.floor(tt / armBand), Math.atan2(dot(r, Y), dot(r, X)));
      }
      }
    }
  }
  const count = (m) => {
    let c = 0;
    for (let b = 0; b < NB; b++) if (m & (1 << b)) c++;
    return c;
  };
  // (a short stretch between two covered ones, still half round, counts: the inside of his bent elbow in the bind
  // pose, where the cloth's bearings round the arm's two bones cross; o.gap bands at most)
  const gap = o.gap ?? 8;
  // (an arm's bend is longer in its bands: a sleeve over a lower layer stands off the inside of the elbow further; the
  // joins' armGap, src/files/rules/garments.json skinMask)
  const armGap = o.join?.armGap ?? gap;
  const filled = (B, gap) => {
    const F = Array.from(B, (m) => count(m) >= NB - 1);
    for (let k = 0; k < F.length; k++) {
      if (F[k] || !k || !F[k - 1]) continue;
      let e = k;
      while (e < F.length && !F[e] && e - k < gap) e++;
      if (e < F.length && F[e] && [...B.slice(k, e)].every((m) => count(m) >= NB / 2)) for (let j = k; j < e; j++) F[j] = true;
    }
    return F;
  };
  // the longest run of bands covered all round, in the units of its band, less the margin (in those units: mU)
  const run = (B0, unit, mU, g = gap) => {
    const B = filled(B0, g);
    let best = [0, 0], s = -1;
    for (let k = 0; k <= B.length; k++) {
      if (k < B.length && B[k]) {
        if (s < 0) s = k;
      } else if (s >= 0) {
        if (k - s > best[1] - best[0]) best = [s, k];
        s = -1;
      }
    }
    return best[1] > best[0] ? [best[0] * unit + mU, best[1] * unit - mU] : [0, 0];
  };
  const both = (a, b) => [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
  const legs = both(run(bins.legL, band, margin), run(bins.legR, band, margin));
  // (an arm's place: its upper arm ~0.29 m to one, its forearm ~0.27)
  const arms = both(run(bins.armL, armBand, margin / 0.28, armGap), run(bins.armR, armBand, margin / 0.28, armGap));
  const trunk = run(bins.trunk, band, margin);
  const ok = (s) => (s[1] > s[0] ? s : [0, 0]);
  return joinCover({ legs: ok(legs), arms: ok(arms), trunk: ok(trunk), feet }, o.join);
}
/**
 * The joins of his body under one cloth (AAA-9, A3; src/files/rules/garments.json skinMask): a covered run stops short
 * where two limbs meet (the trousers' legs fail all round at the crotch, a sleeve under the armhole) and the margin takes
 * a little more, so the skin of the join was left: in a deep posed crease (a buttock on the thigh in a crouch, the
 * armpit in an aim) it came through the cloth. Where the trunk is covered over the join: the leg's skin cut up to the
 * trunk's top (its run stopping at most J.hip under the trunk's start), the arm's from the shoulder (its run starting
 * by J.arm of the arm's place, the trunk covered to J.armpit under the shoulder's joint). Nothing per frame: the spans
 * the shader already reads (operator/shader.js coverCut, uSkC).
 *   C: coverOfDrapes' { legs, arms, trunk, feet }; J: { hip (m), arm (the arm's place), armpit (m) } or null → C
 */
export function joinCover(C, J) {
  if (!J) return C;
  const has = (s) => s[1] > s[0];
  if (!has(C.trunk)) return C;
  const out = { ...C };
  if (has(C.legs) && C.trunk[0] <= C.legs[1] + J.hip) out.legs = [C.legs[0], Math.max(C.legs[1], C.trunk[1])];
  const pit = Math.min(ARM[0].S[1], ARM[1].S[1]) - J.armpit;
  if (has(C.arms) && C.arms[0] <= J.arm && C.trunk[1] >= pit) out.arms = [-1, C.arms[1]];
  return out;
}

/* ---------- the cloth's own strain (AAA-4, A3) ---------- */
/** The eigenvalues of the symmetric [[a, b], [b, c]] (lmin ≤ lmax) and lmin's unit eigenvector (x, y). */
export function eigSym2(a, b, c) {
  const h = (a + c) / 2, r = Math.hypot((a - c) / 2, b);
  const lmin = h - r, lmax = h + r;
  if (Math.abs(b) < 1e-12) return a <= c ? { lmin, lmax, x: 1, y: 0 } : { lmin, lmax, x: 0, y: 1 };
  const l = Math.hypot(b, lmin - a);
  return { lmin, lmax, x: b / l, y: (lmin - a) / l };
}
/**
 * How the drape squeezes or pulls its cloth at each vertex (the wrinkles' normal: operator/clothFigure.js aStr): each
 * triangle's map from the pattern (D.uv, m) to the drape (D.pos) as its metric C = FᵀF, summed by area at its corners;
 * at each vertex the least stretch (√ of C's least eigenvalue) and its way in the pattern. The ridges run across that
 * way: their depth 0..1 from the squeeze (1 − the least stretch, from o.squeeze to o.full) or the pull the other way
 * (the most stretch past 1, × o.pull: a pulled cloth narrows across into ridges along the pull).
 *   D: a drape; o: { squeeze, full, pull } (src/files/rules/garments.json wrinkle) → Float32Array n × 3: depth, cos 2θ, sin 2θ
 *   (θ the squeeze's way from the pattern's x: doubled, so it blends over a triangle whichever way it points)
 */
export function clothStrain(D, o = {}) {
  const n = D.n ?? D.pos.length / 3, out = new Float32Array(n * 3);
  const uv = D.uv, P = D.pos, I = D.idx;
  if (!uv || !I) return out;
  const M = new Float64Array(n * 4);
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const u1 = uv[b * 2] - uv[a * 2], v1 = uv[b * 2 + 1] - uv[a * 2 + 1], u2 = uv[c * 2] - uv[a * 2], v2 = uv[c * 2 + 1] - uv[a * 2 + 1];
    const det = u1 * v2 - u2 * v1;
    if (Math.abs(det) < 1e-12) continue;
    // F = [e1 e2] · inverse([u1 u2; v1 v2]): its columns the drape's way along the pattern's x and y
    const Fx = [0, 0, 0], Fy = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const e1 = P[b * 3 + k] - P[a * 3 + k], e2 = P[c * 3 + k] - P[a * 3 + k];
      Fx[k] = (e1 * v2 - e2 * v1) / det;
      Fy[k] = (-e1 * u2 + e2 * u1) / det;
    }
    const w = Math.abs(det) / 2;
    const cxx = dot(Fx, Fx) * w, cxy = dot(Fx, Fy) * w, cyy = dot(Fy, Fy) * w;
    for (const v of [a, b, c]) (M[v * 4] += cxx), (M[v * 4 + 1] += cxy), (M[v * 4 + 2] += cyy), (M[v * 4 + 3] += w);
  }
  const s0 = o.squeeze ?? 0.02, s1 = o.full ?? 0.18, pull = o.pull ?? 0.5;
  for (let v = 0; v < n; v++) {
    const w = M[v * 4 + 3];
    if (!(w > 0)) continue;
    const E = eigSym2(M[v * 4] / w, M[v * 4 + 1] / w, M[v * 4 + 2] / w);
    const sq = Math.max(1 - Math.sqrt(Math.max(0, E.lmin)), (Math.sqrt(Math.max(0, E.lmax)) - 1) * pull);
    out[v * 3] = sm01((sq - s0) / Math.max(1e-6, s1 - s0));
    out[v * 3 + 1] = E.x * E.x - E.y * E.y;
    out[v * 3 + 2] = 2 * E.x * E.y;
  }
  return out;
}
