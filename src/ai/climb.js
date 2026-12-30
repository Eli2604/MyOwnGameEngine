import { HOLD_KIND, faceFrame, holdsNear } from '../models/climbRock.js';
import { bodyStats, bf, isAverage, legK, AVG } from '../sim/body.js';
import { GRIPS, gripFor, flagOptions, footEdges, supportOf, footFrame } from './climbTech.js';
import { rigFile } from '../rig/rigFiles.js';
import { tuningOf } from '../rig/rigTuning.js';
import STEEP from '../files/rules/climbSteep.json' with { type: 'json' };

/**
 * The climber on a rock face (docs/plans/history/PLAN1.md 5), pure: in the rock's own frame (models/climbRock.js:
 * x across, y up, the face looking along +z, leaning by `lean`).
 *
 * State: four limbs, each on a hold (models/climbRock.js extractHolds) or smearing on the face
 * (a foot), or free; the centre of mass (CoM: his hips); the pump in each forearm.
 *
 * Statics: the contact forces f_i must hold up his weight and turn him neither way:
 *   Σ f_i = (0, m g, 0)   and   Σ (p_i - c) × f_i = 0,
 * each force inside its hold's friction cone (along its normal n, μ to the side: a pyramid of
 * four edges) and no more than the hold takes (a hand: the kind's share of his weight, less as
 * he pumps out; a foot much more). Solved as a non-negative least squares over the cone edges,
 * the hands weighted so the feet take what they can (`solveForces`).
 *
 * Where his body goes (`bodyPosition`): the CoM across the face and its distance out from it
 * (the hips), chosen to make the arms' work least with equilibrium and the limbs' reach kept:
 * on a slab the hips come out over the feet, on a vertical face in close, on an overhang the
 * arms straight. The torque about the vertical (the "barn door") is one of the six equations:
 * a stance that opens like a door has no solution.
 *
 * The pump (`stepPump`): each forearm tires with the share of its hold's strength it is using,
 * faster on crimps and slopers, and recovers when shaken out; a pumped hand lets go.
 *
 * How a climber keeps his body off the rock (overhang technique, as climbers teach it):
 *  - Straight arms: he hangs from his skeleton, not his biceps; his shoulders are an arm's length
 *    out from the holds, never pulled in to them. His chest and head are never on the rock: the
 *    line of his spine stays CLEAR.chest / CLEAR.head off the face (`torsoDir`).
 *  - Feet on, body tension (the core): on an overhang his feet push on holds below him and nearer
 *    the wall, and his core holds his hips in close to the face (CLEAR.overhang: 0.25 – 0.45 m),
 *    the line from his hips to his shoulders roughly parallel to the face: the rock leans out over
 *    him, so his body leans back with it; never upright into it.
 *  - The drop knee (pelvis correction): a foothold out to the side at about knee height; that
 *    knee turned in and down, that hip rotated in to the wall (`twist`): the hips come closer
 *    (CLEAR.drop) and the hand on the other side reaches further. His chest turns back to the wall.
 *  - Heel and toe hooks: a hold out to the side at his hip's height or above it; the heel (or the
 *    top of the foot, under a hold above) pulls, holding his hips in and stopping the barn door.
 *  - Flagging: a foot with no hold put out to the side on the face as a counterweight (drawn).
 *  - Hips before hands: he moves his hips over to the side of the next hold first, then reaches
 *    (ai/climbAI.js poseOf, player/climb.js: the body eased over before the hand goes).
 *  - Feet off (cutting loose, campusing): when no stance holds him with his feet on, they come off
 *    and he hangs straight below his hands, swinging under them; an overhang slopes away below,
 *    so the rock does not touch him. All his weight is on his arms then: the pump runs fast, so
 *    he gets his feet back on as soon as he can (nextMove: a foot first).
 */
export const BODY = { mass: 75, arm: 0.74, leg: 0.95, shoulderUp: 0.46, head: 0.8, shoulderW: 0.19, hipW: 0.1, footBelow: 0.25 };
/** A climber's measures for his own body (sim/body.js: his arms' reach, his legs, his trunk, shoulders and hips); none: BODY. */
export function climbDims(B) {
  if (isAverage(B)) return BODY;
  const S = bodyStats(B);
  return {
    mass: (BODY.mass * S.mass) / 80, arm: (BODY.arm * S.reach) / 0.75, leg: BODY.leg * legK(B), shoulderUp: BODY.shoulderUp * (0.4 * bf(B, 'waist') + 0.6 * bf(B, 'chest')),
    head: (BODY.head * S.stature) / AVG.stature, shoulderW: BODY.shoulderW * bf(B, 'shoulders'), hipW: BODY.hipW * bf(B, 'hips'), footBelow: BODY.footBelow * legK(B),
  };
}
/**
 * How far the line of his body (hips, spine, neck: the bones) stays out from the face, m: his
 * pelvis, chest and face are ~0.12 – 0.14 m in front of it. On an overhang with his feet on, his
 * hips CLEAR.overhang (body tension: no closer, and no further than the top of it); turned in on
 * a drop knee, CLEAR.drop.
 */
export const CLEAR = { hips: 0.15, chest: 0.2, head: 0.2, overhang: [0.25, 0.45], drop: 0.2 };
/** Steeper than this (tan of the lean) is an overhang. */
const OVERHANG = 0.05;
/** What one hand can take, × his weight, by his climbing (ai/skills.js): a beginner … an elite climber. */
export const STRENGTH = { novice: 0.75, regular: 1, veteran: 1.2, elite: 1.45 };
/** A foot on a hold, or smearing (rubber on the rock): the most it takes (× weight) and its friction. */
export const FOOT = { cap: 2.0, smearMu: 1.1 };
const HANDS = new Set(['handL', 'handR']);
export const LIMBS = ['handL', 'handR', 'footL', 'footR'];
/**
 * A limb's own side across the face, in the rock's frame (x across): he faces the rock (along −z),
 * so his left is −x, as the figure draws him (render/enemies.js climbIK) and as startHolds picks
 * his first holds. (It was +x here: his left hip and shoulder on his right, so each move put his
 * left foot and hand on holds across his body, his legs crossed as he pushed up.)
 */
export const sideX = (limb) => (limb.endsWith('L') ? -1 : 1);

/* ------------------------------------------------------------------ NNLS */
/**
 * Non-negative least squares: min |A x - b| with x ≥ 0 (Lawson–Hanson). A is m × n (rows).
 */
export function nnls(A, b, maxIter = 120) {
  const m = A.length, n = A[0].length;
  const x = new Float64Array(n);
  const P = new Array(n).fill(false);
  const resid = () => {
    const r = new Float64Array(m);
    for (let i = 0; i < m; i++) {
      let s = b[i];
      for (let j = 0; j < n; j++) s -= A[i][j] * x[j];
      r[i] = s;
    }
    return r;
  };
  const grad = (r) => {
    const w = new Float64Array(n);
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let i = 0; i < m; i++) s += A[i][j] * r[i];
      w[j] = s;
    }
    return w;
  };
  // least squares on the passive set (normal equations, Cholesky with a tiny ridge)
  const solveP = () => {
    const idx = [];
    for (let j = 0; j < n; j++) if (P[j]) idx.push(j);
    const k = idx.length;
    const M = Array.from({ length: k }, () => new Float64Array(k));
    const v = new Float64Array(k);
    for (let a = 0; a < k; a++) {
      for (let c = 0; c <= a; c++) {
        let s = 0;
        for (let i = 0; i < m; i++) s += A[i][idx[a]] * A[i][idx[c]];
        M[a][c] = M[c][a] = s;
      }
      M[a][a] += 1e-12;
      let s = 0;
      for (let i = 0; i < m; i++) s += A[i][idx[a]] * b[i];
      v[a] = s;
    }
    // Cholesky
    const L = Array.from({ length: k }, () => new Float64Array(k));
    for (let a = 0; a < k; a++)
      for (let c = 0; c <= a; c++) {
        let s = M[a][c];
        for (let t = 0; t < c; t++) s -= L[a][t] * L[c][t];
        L[a][c] = a === c ? Math.sqrt(Math.max(s, 1e-18)) : s / L[c][c];
      }
    const y = new Float64Array(k);
    for (let a = 0; a < k; a++) {
      let s = v[a];
      for (let t = 0; t < a; t++) s -= L[a][t] * y[t];
      y[a] = s / L[a][a];
    }
    const z = new Float64Array(n);
    for (let a = k - 1; a >= 0; a--) {
      let s = y[a];
      for (let t = a + 1; t < k; t++) s -= L[t][a] * z[idx[t]];
      z[idx[a]] = s / L[a][a];
    }
    return z;
  };
  for (let it = 0; it < maxIter; it++) {
    const w = grad(resid());
    let jMax = -1, wMax = 1e-10;
    for (let j = 0; j < n; j++) if (!P[j] && w[j] > wMax) (wMax = w[j]), (jMax = j);
    if (jMax < 0) break;
    P[jMax] = true;
    for (let inner = 0; inner < 3 * n; inner++) {
      const z = solveP();
      let ok = true;
      for (let j = 0; j < n; j++) if (P[j] && z[j] <= 0) ok = false;
      if (ok) {
        for (let j = 0; j < n; j++) x[j] = P[j] ? z[j] : 0;
        break;
      }
      let alpha = 1;
      for (let j = 0; j < n; j++) if (P[j] && z[j] <= 0) alpha = Math.min(alpha, x[j] / (x[j] - z[j] || 1e-18));
      for (let j = 0; j < n; j++) {
        x[j] += alpha * ((P[j] ? z[j] : 0) - x[j]);
        if (P[j] && x[j] <= 1e-12) (P[j] = false), (x[j] = 0);
      }
    }
  }
  return x;
}

/* ------------------------------------------------------------------ contacts */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => mul(a, 1 / (len(a) || 1));

/**
 * A limb's contact: on a hold (its normal, friction, strength), or a foot smearing on the face at
 * p (the face's normal, rubber's friction). Strength in × his weight.
 */
export function contactOf(limb, at, F, cl = {}) {
  const hand = HANDS.has(limb);
  if (at.hold) {
    const h = at.hold;
    const K = HOLD_KIND[h.kind] ?? HOLD_KIND.jug;
    const str = STRENGTH[cl.level ?? 'regular'] ?? 1;
    const pump = hand ? (cl.pump?.[limb] ?? 0) : 0;
    // (the grip shaped by the hold, ai/climbTech.js gripFor: a full crimp holds more than an open hand)
    const grip = hand ? (at.grip ?? gripFor(h, limb, cl.com ?? null, cl)) : null;
    const gk = grip ? (GRIPS[grip]?.k ?? 1) : 1;
    const cap = hand ? K.cap * str * gk * (1 - 0.65 * pump) : h.foot ? FOOT.cap : 0.3;
    return { limb, p: h.p, n: h.n, mu: hand ? K.mu : Math.max(K.mu, 1.0), cap, kind: h.kind, hold: h, grip };
  }
  // smearing: a foot only, on the face where it is
  return { limb, p: at.p, n: F.N, mu: FOOT.smearMu, cap: hand ? 0 : FOOT.cap, kind: 'smear' };
}

/** The four edges of a contact's friction pyramid (each has n·e = 1). */
function edges(c) {
  const n = unit(c.n);
  const a = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const t1 = unit(cross(n, a));
  const t2 = cross(n, t1);
  return [add(n, mul(t1, c.mu)), add(n, mul(t1, -c.mu)), add(n, mul(t2, c.mu)), add(n, mul(t2, -c.mu))];
}

/**
 * The contact forces (× his weight) that hold him at CoM c: { ok, f: [...], load: [f·n / cap],
 * resid, armForce }. Weights: the hands dearer, so the feet take what they can.
 */
export function solveForces(contacts, c, { handW = 1, footW = 0.08 } = {}) {
  const live = contacts.filter((k) => k.cap > 0);
  if (!live.length) return { ok: false, resid: 1, f: [], load: [], armForce: Infinity, slip: null };
  const E = live.map(edges);
  const n = E.length * 4;
  const W = 60; // (the equations: much dearer than the forces)
  const A = [];
  const b = [];
  // Σ f = (0, 1, 0)
  for (let k = 0; k < 3; k++) {
    A.push(new Array(n).fill(0));
    b.push(k === 1 ? W : 0);
  }
  // Σ (p - c) × f = 0
  for (let k = 0; k < 3; k++) {
    A.push(new Array(n).fill(0));
    b.push(0);
  }
  live.forEach((K, i) => {
    const r = sub(K.p, c);
    E[i].forEach((e, j) => {
      const col = i * 4 + j;
      const tq = cross(r, e);
      for (let k = 0; k < 3; k++) {
        A[k][col] = e[k] * W;
        A[3 + k][col] = tq[k] * W;
      }
    });
  });
  // the cost of each force: the hands dearer than the feet; more so the weaker the hold
  const tryWith = (scale) => {
    const AA = A.map((r) => r.slice());
    const bb = b.slice();
    live.forEach((K, i) => {
      const w = (HANDS.has(K.limb) ? handW / Math.max(0.1, K.cap) : footW) * scale[i];
      for (let j = 0; j < 4; j++) {
        const row = new Array(n).fill(0);
        row[i * 4 + j] = Math.sqrt(w);
        AA.push(row);
        bb.push(0);
      }
    });
    const x = nnls(AA, bb);
    const f = live.map((_, i) => {
      let v = [0, 0, 0];
      for (let j = 0; j < 4; j++) v = add(v, mul(E[i][j], x[i * 4 + j]));
      return v;
    });
    let resid = 0;
    for (let k = 0; k < 6; k++) {
      let s = -b[k];
      for (let j = 0; j < n; j++) s += A[k][j] * x[j];
      resid += (s / W) ** 2;
    }
    return { f, resid: Math.sqrt(resid) };
  };
  // too much on a hold: make it dearer and solve again (a few times)
  const scale = live.map(() => 1);
  let best = null;
  for (let it = 0; it < 6; it++) {
    const r = tryWith(scale);
    const load = live.map((K, i) => dot(r.f[i], unit(K.n)) / K.cap);
    const worst = load.reduce((m, l, i) => (l > load[m] ? i : m), 0);
    best = { ...r, load };
    if (r.resid > 0.03 || load[worst] <= 1) break;
    scale[worst] *= 8;
  }
  const over = best.load.reduce((m, l, i) => (l > (m < 0 ? 0 : best.load[m]) ? i : m), -1);
  const ok = best.resid <= 0.03 && best.load.every((l) => l <= 1.0001);
  const armForce = live.reduce((s, K, i) => s + (HANDS.has(K.limb) ? len(best.f[i]) : 0), 0);
  return {
    ok,
    resid: best.resid,
    contacts: live,
    f: best.f,
    load: best.load,
    armForce,
    // what gives first: the most overloaded (or, with no solution at all, the weakest hand)
    slip: ok ? null : best.load[over] > 1 ? live[over].limb : (live.filter((K) => HANDS.has(K.limb)).sort((a, b2) => a.cap - b2.cap)[0]?.limb ?? live[0].limb),
  };
}

/* ------------------------------------------------------------------ slopers on steep ground */
/**
 * How much of a sloper's grip a hand keeps on a face leaning out past STEEP.sloper.from° (FEAT-306, the user's 379b: round
 * slopers back on the steep walls, held only in a good body position). A sloper has no edge: the open hand holds it by
 * friction, so it holds where three things are right:
 *  - the hand's contact angle: the pull along his arm (from his shoulder to the hold) within atan μ + wrap of the way the
 *    hold faces (its normal, n): his arm straight up the face below it, his shoulder in close, not pulling in from out
 *    under it; past that the hand rolls off over `fade`°;
 *  - body tension: his feet on, his hips no further out than hipsIn (his core holding him in); at hipsOut only tensionOut
 *    of it; his feet off (hanging from it), feetOff;
 *  - his arm straight (hanging from his skeleton, the palm pressed flat): the shoulder to the hold armStraight × his arm
 *    or more; bent to its least, armBent.
 * The product, at least `least` (a hand on it that holds nothing: the statics overload it and it slips first). On faces
 * up to `from`° 1 (unchanged). contact: its hold (p, n) and its kind; sh: his shoulder; d: his hips out from the face.
 */
export function sloperHold(contact, sh, d, feetOn, F, D = BODY) {
  const G = STEEP.sloper;
  if (contact.kind !== 'sloper' || Math.atan(F.t) <= (G.from * Math.PI) / 180) return 1;
  const a = unit(sub(contact.p, sh));
  const n = unit(contact.n);
  const ang = (Math.acos(Math.max(-1, Math.min(1, dot(a, n)))) * 180) / Math.PI;
  const full = (Math.atan(HOLD_KIND.sloper.mu) * 180) / Math.PI + G.wrap;
  const kAng = Math.max(0, Math.min(1, 1 - (ang - full) / G.fade));
  const kTen = !feetOn ? G.feetOff : d <= G.hipsIn ? 1 : 1 - (1 - G.tensionOut) * Math.min(1, (d - G.hipsIn) / (G.hipsOut - G.hipsIn));
  const reach = len(sub(contact.p, sh)) / D.arm;
  const lo = climbJoints()?.armMin ?? 0.3;
  const kArm = reach >= G.armStraight ? 1 : G.armBent + (1 - G.armBent) * Math.max(0, Math.min(1, (reach - lo) / (G.armStraight - lo)));
  return Math.max(G.least, kAng * kTen * kArm);
}

/* ------------------------------------------------------------------ the body */
/**
 * The line of his torso (a unit vector from his hips up his spine) for hips at com, d out from the
 * face: towards his hands across and up the face, and out from it as far as it must be: on an
 * overhang with his feet on, no closer to the face than his hips (body tension: the line parallel
 * to it, leaning back as the rock leans out); everywhere, his shoulders and his head CLEAR.chest /
 * CLEAR.head off it (straight arms: his chest is never pulled in to the rock). Hanging with no feet
 * it is the line to his hands (plumb below them) unless his head would touch.
 */
export function torsoDir(com, d, hm, F, feetOn = true) {
  if (!hm) return [0, 1, 0];
  const v = unit(sub(hm, com));
  const k0 = dot(v, F.N);
  const inPlane = sub(v, mul(F.N, k0));
  let a = len(inPlane) > 1e-6 ? unit(inPlane) : F.U;
  // (his trunk stays up the face: with his hands low or out to the side (pressing on a slab, at the
  // end of a traverse) it does not lie over towards them, nor point down at them, his shoulders
  // on the rock; at most ~50° off the line up the face)
  const upK = dot(a, F.U);
  if (upK < 0.65) {
    const side = sub(a, mul(F.U, upK));
    const s = len(side) > 1e-6 ? unit(side) : [1, 0, 0];
    a = add(mul(F.U, 0.65), mul(s, Math.sqrt(1 - 0.65 * 0.65)));
  }
  let k = k0;
  if (feetOn && F.t > OVERHANG) k = Math.max(k, 0);
  k = Math.max(k, (CLEAR.chest - d) / BODY.shoulderUp, (CLEAR.head - d) / BODY.head);
  k = Math.min(0.95, k);
  return add(mul(a, Math.sqrt(1 - k * k)), mul(F.N, k));
}

/**
 * How each foot is used, for hips at com (overhang technique, above): 'toe' on a hold below him,
 * 'smear' on the bare face, 'drop' (a drop knee: a hold out to the side at about knee height),
 * 'heel' (a heel hook: out to the side at his hip's height) or 'toeHook' (out to the side above
 * his hips). And the pelvis turned for it (`twist`, radians about his torso: + his right hip in to
 * the wall).
 */
export function footTech(contacts, com, F) {
  const tech = {};
  let twist = 0;
  for (const k of contacts) {
    if (HANDS.has(k.limb) || k.limb === 'body') continue;
    const side = sideX(k.limb);
    if (!k.hold) {
      tech[k.limb] = 'smear';
      continue;
    }
    const dx = (k.p[0] - com[0]) * side; // (out to his own side: +)
    const dy = k.p[1] - com[1];
    let t = 'toe';
    if (F.t > -OVERHANG && dx > 0.28) {
      if (dy > 0.12 && dy < 0.5 && dx > 0.45) t = 'toeHook';
      else if (dy > -BODY.footBelow && dy <= 0.12 && dx > 0.4) t = 'heel';
      else if (dy > -0.75 && dy <= -BODY.footBelow && dx > 0.4 && F.t > OVERHANG) t = 'drop';
    }
    tech[k.limb] = t;
    // (the hip of that leg turned in: + for the right, - for the left)
    if (t === 'drop') twist += side * 0.6;
    else if (t === 'heel' || t === 'toeHook') twist += side * 0.25;
  }
  return { tech, twist: Math.max(-0.7, Math.min(0.7, twist)) };
}

/**
 * What his joints let a stance ask of his limbs (FEAT-267), from the human rig file (the ragdoll's legs and arms: their
 * lengths, the knee's and the elbow's hinge, operator/jointLimits.js the same; its tuning's joint.footCone, hookCone,
 * kneeEase): a foot no nearer his hip than his knee bent to kneeEase short of its most (legMin, m: the hip to the ankle,
 * as a share of the leg: × BODY.leg), a hand no nearer his shoulder than his elbow bent as far as it goes (armMin, ×
 * BODY.arm); a foot within footCone (rad) of the line down his body from his hip (a high step: the knee up, the foot
 * under it), a heel or toe hook within hookCone; and the drawn leg's reach to the ankle (legReach, × BODY.leg; the ankle
 * drawn footLand m inside it: WP-CLIMB3); the drawn arm's to the grip (armReach, × BODY.arm: the rig's arm to the wrist
 * and joint.gripReach past it; the grip drawn handLand m inside it; the planner's reachSlack m further, the drawn
 * shoulder drawn out) from the drawn shoulder (shoulderAt: shoulderW, × BODY.shoulderW, across his leaning torso:
 * WP-CLIMB4). Read once (none: the plan's worker is given it, climbJoints(set)).
 */
let JOINTS = null;
/** The furthest a foot's ankle is from the point of its toes on the hold (ai/climbTech.js footFrame: 0.13 m back, 0.065 up), m. */
const ANKLE_OFF = 0.15;
const KNEE_ROOM = false;
export function climbJoints(set = null) {
  if (set) return (JOINTS = set);
  if (JOINTS) return JOINTS;
  const rig = Object.values(rigFile('human')?.rigs ?? {})[0];
  const R = rig?.ragdoll;
  if (!R?.limbs?.legL || !R.parts?.shinL?.joint) return null;
  const T = tuningOf(rig, {}, { group: 'joint' });
  const D = Math.PI / 180;
  // (a limb's root to its end with the hinge bent as far as it goes less ease, as a share of its length)
  const least = (L, J, ease) => {
    const u = sub(L.knee, L.root), l = sub(L.end, L.knee);
    const a = len(u), b = len(l);
    const ax = J.axis;
    const phi0 = Math.atan2(dot(cross(u, l), ax) / (len(ax) || 1), dot(u, l));
    const bend = Math.min(Math.PI, phi0 + J.upper - ease);
    return Math.sqrt(Math.max(0, a * a + b * b + 2 * a * b * Math.cos(bend))) / (a + b);
  };
  return (JOINTS = {
    legMin: least(R.limbs.legL, R.parts.shinL.joint, (T.kneeEase ?? 10) * D),
    armMin: least(R.limbs.armL, R.parts.foreArmL.joint, 0),
    footCone: (T.footCone ?? 100) * D,
    hookCone: (T.hookCone ?? 120) * D,
    // (the thigh's share of the leg; how far the hip turns about the thigh (the wider of the ragdoll's and a person's:
    // operator/jointLimits.js); a knee's thickness off the wall)
    thigh: len(sub(R.limbs.legL.knee, R.limbs.legL.root)) / (len(sub(R.limbs.legL.knee, R.limbs.legL.root)) + len(sub(R.limbs.legL.end, R.limbs.legL.knee))),
    hipTwist: Math.max(R.parts.thighL.joint.twist ?? 0, (T.hip?.[1] ?? 0) * D),
    wallClear: T.wallClear ?? 0.07,
    // (his drawn leg's reach, the hip to the ankle straight, as a share of his hip's height over his soles (BODY.leg: the
    // planner's leg reaches the hold, the drawn one its ankle); a foot's ankle drawn this far inside it, m: WP-CLIMB3)
    legReach: (len(sub(R.limbs.legL.knee, R.limbs.legL.root)) + len(sub(R.limbs.legL.end, R.limbs.legL.knee))) / (R.limbs.legL.root[1] || 1),
    footLand: T.footLand ?? 0.01,
    // (his drawn arm's reach, the shoulder to the grip (the rig's arm to the wrist straight, and the grip past it), as a
    // share of BODY.arm (the planner's arm reaches the hold: the drawn one, to the wrist, is shorter); a hand's grip drawn
    // this far inside it, m: WP-CLIMB4)
    armReach: (len(sub(R.limbs.armL.knee, R.limbs.armL.root)) + len(sub(R.limbs.armL.end, R.limbs.armL.knee)) + (T.gripReach ?? 0.09)) / BODY.arm,
    handLand: T.handLand ?? 0.01,
    // (the planner's arm this much further than the drawn arm's grip, m: the drawn shoulder drawn out towards the hold
    // lands it, operator/rig.js gripOn, joint.shoulderReach)
    reachSlack: T.reachSlack ?? 0.06,
    // (his drawn shoulders' width, the rig's, as a share of BODY.shoulderW)
    shoulderW: Math.abs(R.limbs.armL.root[0]) / BODY.shoulderW,
  });
}

/** How much of his pelvis's turn (twist) his chest keeps: operator/rig.js applyIKPose turns the spine and chest back 0.45 and 0.35 of it. */
const CHEST_TWIST = 0.2;
/**
 * His drawn shoulder (local) on side limb for his hips at com, his torso along up, his pelvis turned by twist: across his
 * leaning torso (not across the face, as the planner's stance search has it), the rig's width (climbJoints shoulderW):
 * where the drawn arm starts (WP-CLIMB4).
 */
export function shoulderAt(com, up, limb, D = BODY, twist = 0) {
  const J = climbJoints();
  const x = unit(sub([1, 0, 0], mul(up, up[0])));
  const y = cross(up, x);
  const k = sideX(limb) * D.shoulderW * (J?.shoulderW ?? 1), t = twist * CHEST_TWIST;
  return add(add(com, mul(up, D.shoulderUp)), add(mul(x, k * Math.cos(t)), mul(y, k * Math.sin(t))));
}

/**
 * Where his body goes for these contacts: the CoM across the face, up and out from it (the hips),
 * the one with the least work for the arms that is in equilibrium and keeps every limb in reach
 * (his torso: torsoDir). Two regimes on an overhang (overhang technique, above):
 *  - feet on: his hips held CLEAR.overhang off the face by his core, his body along it; a drop
 *    knee or a hook where a foothold's place calls for it (footTech);
 *  - feet off (no stance holds him with them on, or none placed): he hangs straight below his
 *    hands, all his weight on his arms ({ hang: true, cut: the feet that came off }).
 * Hips close to a face that is not overhanging rest on it (a knee, a hip against the rock: a
 * contact that pushes out, with little friction). A coarse search, then a finer one round the best.
 * { ok, com, d (hips out from the face), up (his torso), tech, twist, hang, cut, sol, why }.
 */
export function bodyPosition(contacts, F, opts = {}) {
  const BD = opts.dims ?? BODY; // (his own measures: climbDims)
  const hands = contacts.filter((k) => HANDS.has(k.limb));
  const feet = contacts.filter((k) => !HANDS.has(k.limb));
  if (!contacts.length) return { ok: false, why: 'no contact' };
  const mean = (ks, k) => ks.reduce((s, q) => s + q.p[k], 0) / ks.length;
  const cx = mean(contacts, 0);
  const hy = hands.length ? mean(hands, 1) : null;
  const fy = feet.length ? mean(feet, 1) : null;
  const hm = hands.length ? [mean(hands, 0), hy, mean(hands, 2)] : null;
  const overhang = F.t > OVERHANG;
  // (a face leaning out past STEEP.steep°: his body along it, his feet below his hips up the face, not in height; in height
  // a foot had to be 0.6 m below his hips up the 45° cave, and he cut loose to reach on: FEAT-306)
  const steepF = F.t > Math.tan((STEEP.steep * Math.PI) / 180);
  // (a face leaning out past STEEP.sloper.from° with a hand on a sloper: its grip by his body, sloperHold)
  const sloperFace = F.t > Math.tan((STEEP.sloper.from * Math.PI) / 180) && hands.some((k) => k.kind === 'sloper');
  const feetOn = feet.length > 0;
  let cy;
  if (hy != null && fy != null) cy = fy + Math.max(0.45, Math.min(0.95, (hy - fy) * 0.55));
  else if (hy != null) cy = hy - 1.05;
  else cy = fy + 0.95;
  const faceZ = (y) => y * F.t;
  // (a natural face's relief: the face out from its plane by F.off, models/climbRock.js reliefOff)
  const offAt = F.off ?? (() => 0);
  const outOf = (com) => (com[2] - faceZ(com[1])) * Math.cos(Math.atan(F.t)) - offAt(com[0], com[1]);
  const onFace = (x, y, d) => add([x, y, faceZ(y)], mul(F.N, d + offAt(x, y)));
  const JL = climbJoints();
  // (how far a knee bent between hip and foot would be in the face, turned out as far as the hip lets it: m)
  const kneeIn = (hip, foot, dl) => {
    const a = JL.thigh * BD.leg, b = BD.leg - a;
    const c = Math.max(-1, Math.min(1, (a * a + dl * dl - b * b) / (2 * a * (dl || 1))));
    const r = a * Math.sqrt(1 - c * c);
    const mid = outOf(hip) + (outOf(foot) - outOf(hip)) * (a * c / (dl || 1));
    return JL.wallClear - (mid - r * Math.cos(JL.hipTwist));
  };
  const reachOk = (com, up, tech, twist = 0) => {
    for (const k of contacts) {
      const side = sideX(k.limb);
      if (HANDS.has(k.limb)) {
        const sh = add(add(com, mul(up, BD.shoulderUp)), [side * BD.shoulderW, 0, 0]);
        const dh = len(sub(k.p, sh));
        if (dh > BD.arm + 0.04 || (JL && dh < JL.armMin * BD.arm)) return false;
        // (and his drawn arm reaches the hold with its grip (the rig's arm and the grip past the wrist, his shoulder drawn
        // out towards it): else the hand is drawn short of its hold: WP-CLIMB4)
        if (JL?.armReach && len(sub(k.p, shoulderAt(com, up, k.limb, BD, twist))) > JL.armReach * BD.arm + JL.reachSlack) return false;
      } else {
        const hip = add(com, [side * BD.hipW, 0, 0]);
        const v = sub(k.p, hip), dl = len(v);
        if (dl > BD.leg + 0.04) return false;
        // (his feet below his hips: a high step, no higher; a hook out to the side, up to above them)
        const hook = tech[k.limb] === 'heel' || tech[k.limb] === 'toeHook';
        if (!hook && (steepF ? (k.p[1] - com[1]) * F.U[1] + (k.p[2] - com[2]) * F.U[2] : k.p[1] - com[1]) > -BD.footBelow) return false;
        // (and as his hip and knee let him: not so near that the knee would fold past its range, nor out past the hip's
        // range from the line down his body, which leans with him: FEAT-267)
        if (JL && (dl < JL.legMin * BD.leg || Math.acos(Math.max(-1, Math.min(1, -dot(v, up) / (dl || 1)))) > (hook ? JL.hookCone : JL.footCone))) return false;
        // (and room for the knee: bent forward towards the face, turned out no further than the hip turns, it stays out
        // of the face; else his hips must come out further, or the foot go elsewhere)
        if (JL && KNEE_ROOM && !hook && kneeIn(hip, k.p, dl) > 0) return false;
        // (and his drawn leg reaches its ankle, back and up from the toes on the hold (ai/climbTech.js footFrame): the leg
        // reaches the hold, the drawn one, straight, only its ankle; else the foot is drawn short of its hold: WP-CLIMB3)
        // (the ankle is at most ANKLE_OFF from the hold: none nearer than that is worked out)
        if (JL?.legReach && dl + ANKLE_OFF > JL.legReach * BD.leg && len(sub(footFrame(tech[k.limb] ?? (k.hold ? 'toe' : 'smear'), 'inside', k.p, F, k.limb, k.hold ?? null).ankle, hip)) > JL.legReach * BD.leg) return false;
      }
    }
    return true;
  };
  const tryAt = (com, flag = null) => {
    const d = outOf(com);
    // (his hips held this far out from the face (m): a test's or a forced stance's)
    if (opts.dRange && (d < opts.dRange[0] - 1e-9 || d > opts.dRange[1] + 1e-9)) return null;
    const { tech, twist } = footTech(feet, com, F);
    const drop = Object.values(tech).includes('drop');
    // (inside the rock; on an overhang with his feet on, his core holds his hips in, no further)
    if (d < CLEAR.hips - 1e-9) return null;
    if (overhang && feetOn && (d < (drop ? CLEAR.drop : CLEAR.overhang[0]) - 1e-9 || d > CLEAR.overhang[1] + 1e-9)) return null;
    const up = torsoDir(com, d, hm, F, feetOn);
    // (his chest and head: clear of the rock; under an overhang it is further out the higher it goes)
    for (const s of [0.3, BD.shoulderUp, BD.head]) if (outOf(add(com, mul(up, s))) < Math.min(CLEAR.chest, CLEAR.head) - 0.01) return null;
    if (!reachOk(com, up, tech, twist)) return { reach: false };
    // (a flagged leg: its foot within his leg's reach of its hip)
    if (flag && len(sub(flag.foot, add(com, [sideX(flag.limb) * BD.hipW, 0, 0]))) > BD.leg + 0.02) return { reach: false };
    // a hook pulls: the force on him towards the hold across the face and in to the wall
    let cs = contacts.map((k) => {
      if (tech[k.limb] !== 'heel' && tech[k.limb] !== 'toeHook') return k;
      const across = [Math.sign(k.p[0] - com[0]), 0, 0];
      return { ...k, n: unit(add(add(mul(across, 0.8), mul(F.U, 0.5)), mul(F.N, -0.35))), mu: 0.7, cap: 0.6, kind: tech[k.limb] };
    });
    // (a hand on a sloper on steep ground: its grip by his body here, sloperHold; the search finds the hips that make it hold)
    let slopers = null;
    if (sloperFace)
      cs = cs.map((k) => {
        if (!HANDS.has(k.limb) || k.kind !== 'sloper') return k;
        const g = sloperHold(k, add(add(com, mul(up, BD.shoulderUp)), [sideX(k.limb) * BD.shoulderW, 0, 0]), d, feetOn, F, BD);
        (slopers ??= {})[k.limb] = +g.toFixed(3);
        return { ...k, cap: k.cap * g };
      });
    // close to a face that is not overhanging: his body rests on it (a little below his hips)
    if (d < 0.22 && !overhang) cs = [...cs, { limb: 'body', p: onFace(com[0], com[1] - 0.25, 0), n: F.N, mu: 0.4, cap: 1.2, kind: 'body' }];
    // (his weight acts at his centre of mass: his hips, moved by a flagged leg's weight, ai/climbTech.js)
    const sol = solveForces(cs, flag ? add(com, flag.shift) : com, opts);
    if (!sol.ok) return { reach: true, sol, slopers };
    // (a turned pelvis is work too: a drop knee only where it pays; a flag a little, an inside flag more)
    // (and his weight over his support: his centre of mass's line inside the span of his holds, over
    // his feet where he can: the support model of ai/climbTech.js supportOf)
    const sup = supportOf(contacts, flag ? add(com, flag.shift) : com);
    const cost = sol.armForce + 0.02 * (d - 0.3) ** 2 + 0.04 * Math.abs(twist) + (flag ? (flag.kind === 'flagIn' ? 0.06 : 0.02) : 0) + 0.8 * sup.offAll + 0.1 * Math.min(0.5, sup.offFeet);
    return { reach: true, ok: true, com, d, up, tech, twist, hang: !feetOn, sol, cost, slopers, flag: flag ? { limb: flag.limb, kind: flag.kind, p: flag.foot } : null };
  };
  let best = null;
  let anyReach = false;
  const consider = (com, flag = null) => {
    const r = tryAt(com, flag);
    if (!r) return;
    if (r.reach) anyReach = true;
    if (r.ok && (!best || r.cost < best.cost)) best = r;
  };
  // hanging: under his hands (as far out as the rock lets him), and a little either way
  if (hm && !feetOn)
    for (const dy of [-0.1, 0, 0.1]) {
      const y = hm[1] - 1.05 + dy;
      consider([hm[0], y, Math.max(hm[2], faceZ(y) + (CLEAR.hips + 0.05 + offAt(hm[0], y)) / Math.cos(Math.atan(F.t)))]);
    }
  // the search: across, up, out from the face; then finer round the best
  const grid = (c0, sx, sy, dset, flag = null) => {
    for (let ix = -1; ix <= 1; ix++)
      for (let iy = -1; iy <= 1; iy++)
        for (const d of dset) {
          const x = c0[0] + ix * sx, y = c0[1] + iy * sy;
          consider(onFace(x, y, d), flag);
        }
  };
  grid([cx, cy], 0.2, 0.18, overhang && feetOn ? [0.2, 0.25, 0.3, 0.35, 0.4, 0.45] : [0.15, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8]);
  if (best) {
    const c = best.com;
    const y = c[1];
    grid([c[0], y], 0.08, 0.07, [best.d - 0.05, best.d, best.d + 0.05].filter((d) => d >= CLEAR.hips));
  }
  // one foot on, the other free (and a hand on): a flag, if it balances him better (ai/climbTech.js
  // flagOptions: outside, rear, inside): tried round the best stance, or anywhere if there was none
  if (feet.length === 1 && hands.length && opts.flags !== false) {
    const freeL = feet[0].limb === 'footL' ? 'footR' : 'footL';
    const c0 = best?.com ?? onFace(cx, cy, 0.3);
    for (const f of flagOptions(freeL, feet[0], c0, F)) {
      const flag = { ...f, limb: freeL };
      if (best) grid([best.com[0], best.com[1]], 0.08, 0.07, [best.d], flag);
      else grid([cx, cy], 0.2, 0.18, overhang ? [0.25, 0.35, 0.45] : [0.2, 0.3, 0.45, 0.6], flag);
    }
  }
  if (best) {
    // how each foot stands (its edge, a backstep, stemming: ai/climbTech.js footEdges), for drawing
    const E = footEdges(feet, best.com, F, best);
    best.tech = E.tech;
    best.edge = E.edge;
    best.twist = E.twist;
    return best;
  }
  // feet on, no stance: they come off (cut loose) and he hangs from his hands, if he can
  if (feetOn && hands.length && opts.cut !== false) {
    const h = bodyPosition(hands, F, opts);
    if (h.ok) return { ...h, cut: feet.map((k) => k.limb) };
  }
  // no stance holds him: what gives first, from where he would hang
  const com = onFace(cx, cy, 0.3);
  const sol = solveForces(contacts, com, opts);
  return { ok: false, com, d: 0.3, up: torsoDir(com, 0.3, hm, F, feetOn), sol, why: anyReach ? 'no equilibrium' : 'out of reach', slip: sol.slip };
}

/* ------------------------------------------------------------------ the pump */
/** Forearm pump: up with the share of the hold's strength used (faster on poor holds), down when shaken out. */
export const PUMP = { rate: 0.06, rest: 0.035, free: 0.08, start: 0.2 };
export function stepPump(cl, sol, dt) {
  cl.pump ??= { handL: 0, handR: 0 };
  const used = new Map();
  if (sol?.contacts) sol.contacts.forEach((K, i) => used.set(K.limb, { load: sol.load[i], kind: K.kind, grip: K.grip }));
  const lev = { novice: 1.35, regular: 1, veteran: 0.8, elite: 0.65 }[cl.level ?? 'regular'] ?? 1;
  for (const hnd of ['handL', 'handR']) {
    const u = used.get(hnd);
    let p = cl.pump[hnd];
    if (!u) p -= PUMP.free * dt; // (shaking it out)
    else {
      const k = (HOLD_KIND[u.kind]?.pump ?? 1) * (GRIPS[u.grip]?.pump ?? 1);
      const x = Math.max(0, u.load - PUMP.start);
      p += x > 0 ? PUMP.rate * k * lev * Math.pow(x, 1.2) * 2.2 * dt : -PUMP.rest * dt;
    }
    cl.pump[hnd] = Math.max(0, Math.min(1, p));
  }
  return cl.pump;
}

/* ------------------------------------------------------------------ the climber */
/** A climber on rock H (extractHolds), starting at the holds given (limb → hold, or { p } to smear). */
export function newClimber(H, start, opts = {}) {
  const F = faceFrame(H.spec.lean, H.spec);
  // (opts.body: his body, sim/body.js: his reach, legs and trunk: climbDims)
  const cl = { H, F, limbs: {}, pump: { handL: 0, handR: 0 }, level: opts.level ?? 'regular', falling: false, t: 0, dims: climbDims(opts.body), body0: opts.body ?? null };
  for (const l of LIMBS) cl.limbs[l] = start[l] ? (start[l].kind ? { hold: start[l] } : { p: start[l].p }) : null;
  settle(cl);
  return cl;
}
/** His contacts now. */
export function contactsOf(cl) {
  const out = [];
  for (const l of LIMBS) if (cl.limbs[l]) out.push(contactOf(l, cl.limbs[l], cl.F, cl));
  return out;
}
/** Find his body for his contacts: { ok, … }; sets cl.com, cl.d, cl.sol. */
export function settle(cl) {
  const b = bodyPosition(contactsOf(cl), cl.F, { dims: cl.dims });
  // (no stance with his feet on: they come off, he hangs from his hands)
  if (b.ok && b.cut) for (const l of b.cut) cl.limbs[l] = null;
  cl.body = b;
  if (b.com) cl.com = b.com;
  cl.d = b.d;
  cl.sol = b.sol;
  return b;
}
/**
 * A step of hanging there: the pump, and what gives if he cannot hold on (the weakest hand off;
 * no stance at all: he falls).
 */
export function stepClimber(cl, dt) {
  if (cl.falling) return cl;
  cl.t += dt;
  const b = cl.body ?? settle(cl);
  stepPump(cl, b.ok ? b.sol : null, dt);
  // a pumped-out hand lets go
  for (const hnd of ['handL', 'handR']) if (cl.limbs[hnd] && cl.pump[hnd] >= 1) cl.limbs[hnd] = null;
  const now = settle(cl);
  if (!now.ok) {
    if (now.slip && cl.limbs[now.slip]) cl.limbs[now.slip] = null;
    const again = settle(cl);
    if (!again.ok) cl.falling = true;
  }
  return cl;
}

/**
 * The best hold for one limb to move to, towards dir (a unit vector in the face plane, or null:
 * up): the holds in its reach from his body as it is, each tried (his body found anew for it),
 * scored by how far it gets him that way, how good a hold it is, and how much his arms must do.
 */
export function bestMove(cl, limb, dir = [0, 1, 0], opts = {}) {
  const hand = HANDS.has(limb);
  const side = sideX(limb);
  const com = cl.com ?? [0, 1, 0.3];
  const D = cl.dims ?? BODY;
  const root = hand ? add(add(com, mul(cl.body?.up ?? cl.F.U, D.shoulderUp)), [side * D.shoulderW, 0, 0]) : add(com, [side * D.hipW, 0, 0]);
  const reach = (hand ? D.arm : D.leg) + 0.25 + (opts.extra ?? 0); // (his body moves with the limb; a dyno: further)
  // (a foot off the rock put back on: any foothold that holds him, the gain not asked)
  const place = !hand && !cl.limbs[limb] && opts.place;
  const from = cl.limbs[limb]?.hold?.p ?? cl.limbs[limb]?.p ?? root;
  const taken = new Set(LIMBS.filter((l) => l !== limb && cl.limbs[l]?.hold).map((l) => cl.limbs[l].hold));
  // (each limb on its own side of its pair: the left foot not across the right, the hands not crossed
  // over: a hand may come to the other's side by a little, matching on a hold beside it)
  const pair = (hand ? (limb === 'handL' ? 'handR' : 'handL') : limb === 'footL' ? 'footR' : 'footL');
  const px = (cl.limbs[pair]?.hold?.p ?? cl.limbs[pair]?.p)?.[0] ?? (hand ? null : com[0] - side * 0.1);
  const ownSide = (h) => px == null || (h.p[0] - px) * side >= (hand ? -0.06 : 0.04);
  const cand = holdsNear(cl.H, root, reach, (h) => !taken.has(h) && (hand ? h.kind !== 'smear' : h.foot) && ownSide(h) && (!opts.allow || opts.allow(h, limb)));
  let best = null;
  for (const h of cand) {
    const gain = place ? 0 : dot(sub(h.p, from), dir);
    if (!place && gain < (opts.minGain ?? 0.05)) continue;
    const limbs = { ...cl.limbs, [limb]: { hold: h } };
    const contacts = LIMBS.filter((l) => limbs[l]).map((l) => contactOf(l, limbs[l], cl.F, cl));
    const b = bodyPosition(contacts, cl.F, { dims: cl.dims });
    if (!b.ok) continue;
    // (a foot that cannot stay there is no move; a reach that cuts his feet loose: all on his arms)
    if (!hand && b.cut) continue;
    const score = Math.min(gain, hand ? 0.6 : 0.5) * 2 + h.quality - b.sol.armForce * 0.6 - (b.cut ? 0.8 : 0);
    if (!best || score > best.score) best = { hold: h, score, body: b, gain };
  }
  return best;
}
/**
 * A dyno (ai/skills.js parkour dyno): a jump for a hold out of reach, up to DYNO.reach further
 * than a move, with one hand. Caught surely on a jug or a ledge, less so the smaller and rounder
 * it is and the more pumped he is: { hold, chance } or null (nothing to jump for).
 */
export const DYNO = { reach: 0.55, minGain: 0.45 };
export function dynoTarget(cl, dir = [0, 1, 0], opts = {}) {
  const com = cl.com ?? [0, 1, 0.3];
  const H = cl.H;
  const D = cl.dims ?? BODY;
  let best = null;
  for (const limb of ['handL', 'handR']) {
    const other = limb === 'handL' ? 'handR' : 'handL';
    const side = sideX(limb);
    const root = add(add(com, mul(cl.F.U, D.shoulderUp)), [side * D.shoulderW, 0, 0]);
    const from = cl.limbs[limb]?.hold?.p ?? root;
    const cand = holdsNear(H, root, D.arm + 0.25 + DYNO.reach, (h) => h.kind !== 'smear' && h.kind !== 'undercling' && (!opts.allow || opts.allow(h, limb)));
    for (const h of cand) {
      const gain = dot(sub(h.p, from), dir);
      if (gain < DYNO.minGain) continue;
      // where he lands: that hand on it, the other kept if it still reaches, the feet on what is below
      const feetAt = (s2) => holdsNear(H, [h.p[0] + s2 * 0.15, h.p[1] - 1.6, (h.p[1] - 1.6) * cl.F.t], 0.45, (q) => q.foot && q !== h)[0] ?? null;
      const fL = feetAt(1), fR0 = feetAt(-1);
      const fR = fR0 === fL ? null : fR0;
      for (const keep of [true, false]) {
        const limbs = { [limb]: { hold: h }, [other]: keep ? cl.limbs[other] : null, footL: fL ? { hold: fL } : null, footR: fR ? { hold: fR } : null };
        const contacts = LIMBS.filter((l) => limbs[l]).map((l) => contactOf(l, limbs[l], cl.F, cl));
        const bp = bodyPosition(contacts, cl.F, { dims: cl.dims });
        if (!bp.ok) continue;
        const score = gain + h.quality - bp.sol.armForce * 0.3;
        if (!best || score > best.score) best = { limb, hold: h, limbs, body: bp, gain, score };
        break;
      }
    }
  }
  if (!best) return null;
  const K = HOLD_KIND[best.hold.kind] ?? HOLD_KIND.jug;
  const pump = Math.max(cl.pump?.handL ?? 0, cl.pump?.handR ?? 0);
  const chance = Math.max(0.05, Math.min(0.97, (K.cap / 0.85) * (0.7 + 0.3 * (best.hold.quality ?? 0.5)) * (1 - 0.6 * pump)));
  return { ...best, chance };
}
/** Move a limb to a hold (or off: null) and find his body anew. */
export function moveLimb(cl, limb, hold) {
  cl.limbs[limb] = hold ? (hold.kind ? { hold } : { p: hold.p }) : null;
  return settle(cl);
}

/* ------------------------------------------------------------------ on a rock (player/climb.js, ai/climbAI.js) */
/** The rock's frame: local ↔ world (models/voxelizer.js climbRocks: origin, R). */
export function rockFrame(rec) {
  const R = rec.R ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const o = rec.origin;
  return {
    toWorld: (q) => [o[0] + R[0] * q[0] + R[1] * q[1] + R[2] * q[2], o[1] + R[3] * q[0] + R[4] * q[1] + R[5] * q[2], o[2] + R[6] * q[0] + R[7] * q[1] + R[8] * q[2]],
    dirToWorld: (d) => [R[0] * d[0] + R[1] * d[1] + R[2] * d[2], R[3] * d[0] + R[4] * d[1] + R[5] * d[2], R[6] * d[0] + R[7] * d[1] + R[8] * d[2]],
    toLocal: (p) => {
      const d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
      return [R[0] * d[0] + R[3] * d[1] + R[6] * d[2], R[1] * d[0] + R[4] * d[1] + R[7] * d[2], R[2] * d[0] + R[5] * d[1] + R[8] * d[2]];
    },
  };
}

/** Your climbing level from your skills: none … elite (ai/climb.js STRENGTH, PUMP). */
export function climbLevel(knows) {
  if (!knows('rockClimb')) return null;
  if (knows('overhangClimb') && knows('dyno')) return 'elite';
  if (knows('crimp') || knows('overhangClimb')) return 'veteran';
  return 'regular';
}
/** Which holds your hands may use (crimps and pockets: crimping). */
export const handAllows = (knows) => (h, limb) => !limb.startsWith('hand') || !['crimp', 'pocket'].includes(h.kind) || knows('crimp');

/** Holds to start on from where you stand (local p, your feet): hands up, feet low. */
export function startHolds(H, p, allow = () => true, stance = null) {
  // (a gym's route: the hands on its taped start holds where they are in reach, not a foot chip above them:
  // models/climbRock.js gymRoutes `start`, FEAT-306)
  const pick = (q, foot, not) => {
    const near = holdsNear(H, q, 0.55, (h) => (foot ? h.foot : h.kind !== 'undercling') && !not.includes(h) && allow(h, foot ? 'foot' : 'hand'));
    return (!foot && near.find((h) => h.start)) || near[0];
  };
  const y = p[1];
  // (on the face: an overhang's face is further out the higher it is)
  const t = Math.tan(H.spec.lean);
  // (his hands at head height over his feet on a vertical face; up a face that leans (out or back) as far along it as
  // that, lower: a steep gym wall's taped start holds are, models/climbRock.js gymRoutes SIT_START; WP-CLIMB4)
  const hy = y + START_FEET[0] + START_REACH * Math.cos(H.spec.lean ?? 0);
  const hL = pick([p[0] - 0.25, hy, hy * t], false, []);
  const hR = pick([p[0] + 0.25, hy, hy * t], false, [hL]);
  const feet = (fy) => {
    const fL = pick([p[0] - 0.15, y + fy, (y + fy) * t], true, [hL, hR]);
    // (the right foot to the right of the left: his left is −x, sideX; not across it)
    const fR = holdsNear(H, [p[0] + 0.15, y + fy, (y + fy) * t], 0.55, (h) => h.foot && ![hL, hR, fL].includes(h) && (!fL || h.p[0] > fL.p[0] + 0.04) && allow(h, 'foot'))[0];
    return { handL: hL, handR: hR, footL: fL, footR: fR };
  };
  // (stance: his level and body, newClimber's; none of his drawn body's stances on these feet (a steep overhang's start,
  // his hands far up it): his feet higher, the first row that gives one (WP-CLIMB4))
  const st = feet(START_FEET[0]);
  if (stance && hL && hR)
    for (const fy of START_FEET) {
      const s2 = fy === START_FEET[0] ? st : feet(fy);
      if (s2.footL && s2.footR && newClimber(H, s2, stance).body.ok) return s2;
    }
  return st;
}
/** startHolds: the heights tried for his feet over the foot of the wall (m), the first that gives a stance; his hands this far up the face from the first (m). */
const START_FEET = [0.4, 0.65, 0.9], START_REACH = 1.45;

/** Which limb goes next for a move along dir (local, in the face plane), and the hold. */
export function nextMove(cl, dir, allow, turn = 0) {
  const at = (l) => cl.limbs[l]?.hold?.p ?? cl.limbs[l]?.p;
  const y = (l) => at(l)?.[1] ?? (l.startsWith('hand') ? -Infinity : Infinity);
  const hands = ['handL', 'handR'], feet = ['footL', 'footR'];
  const gap = Math.max(...hands.map(y)) - Math.min(...feet.map(y));
  const lowest = (ls) => [...ls].sort((a, b) => y(a) - y(b));
  const highest = (ls) => [...ls].sort((a, b) => y(b) - y(a));
  let order;
  if (dir[1] > 0.5) {
    // up: hand and foot by turns, as a climber goes (three on the rock, one moving): after a hand
    // a foot, after a foot a hand, and of those the one across from the limb that last moved (the
    // right hand, then the left foot) unless the other is well lower. Stretched out (the hands far
    // over the feet) a foot first whatever came before; bunched up, a hand. (Before, the hands
    // went up while they could and then the feet, two and two.)
    const last = cl.last ?? null;
    const across = (ls) => [...ls].sort((a, b) => y(a) + (last && a.slice(-1) === last.slice(-1) ? 0.25 : 0) - (y(b) + (last && b.slice(-1) === last.slice(-1) ? 0.25 : 0)));
    const handsFirst = gap < 0.95 || (gap < 1.55 && !last?.startsWith('hand'));
    order = handsFirst ? [...across(hands), ...across(feet)] : [...across(feet), ...across(hands)];
  }
  else if (dir[1] < -0.5) order = gap > 1.0 ? [...highest(feet), ...highest(hands)] : [...highest(hands), ...highest(feet)];
  else {
    // sideways: the leading hand, the leading foot, the trailing hand, the trailing foot
    const lead = dir[0] < 0 ? 'L' : 'R';
    const trail = lead === 'L' ? 'R' : 'L';
    const cyc = ['hand' + lead, 'foot' + lead, 'hand' + trail, 'foot' + trail];
    order = [...cyc.slice(turn % 4), ...cyc.slice(0, turn % 4)];
  }
  // (his feet off the rock, hanging: a foot back on first, if any foothold holds him)
  for (const f of feet)
    if (!cl.limbs[f]) {
      const m = bestMove(cl, f, dir, { allow, place: true });
      if (m) return { limb: f, ...m };
    }
  for (const limb of order) {
    const m = bestMove(cl, limb, dir, { allow });
    if (m) return { limb, ...m };
  }
  return null;
}

