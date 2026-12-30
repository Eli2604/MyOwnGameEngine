/**
 * The head turned on the neck (FEAT-351, WP-NECKTURN): one rules file, src/files/rules/neckTurn.json. Pure (no three.js):
 * operator/rig.js turns his neck and head bones by it (a look at a point, the Rig's sliders, setHeadPose), and
 * operator/neckBend.js moves the close head's neck by the turn it reads back from the bones.
 *
 * Angles [yaw, pitch, roll], radians: yaw + to his left, pitch + up (the chin raised), roll + his left ear to his left
 * shoulder.
 *
 *   NECK_TURN                       the rules
 *   clampTurn(t)                    → t within the anatomical limits (the head and neck together)
 *   splitTurn(t)                    → { neck, head }: the share of each bone (headShare), the neck the rest
 *   lookTurn(yaw, pitch, R, M)      → [yaw, pitch] of a look the head and neck take (share, within look.max or his M); the eyes the rest
 *   normalizeLookMax(t), lookMaxOf(face, kind)  (FEAT-355) a person's own look limits (face.turn { yaw, up, down }), over his kind's
 *   kindLookMax(ref, species)       (FEAT-360) a kind's look limits { yaw, up, down, twist } from its rig file's tuning (group
 *                                   look: 'human#human', 'animals#dog', 'animals#bird' with its species' own …); look.max the human's
 *   lookSplit(yaw, pitch, M)        → { head, body, eyes, step }: a small twist of the chest and spine, the eyes the rest; step:
 *                                   past it all (he steps round)
 *   stepRound(e, at, dt, M)         (FEAT-360) a standing agent stepped round to face what he looks at when it is past his reach
 *   LookFollow                      .step(dt, yaw, pitch, M): the eyes at once, the head eased, the body slower
 *   dragTurn(t0, dx, dy), dragNeck(neck0, dy, range)   the Rig's head dragged: its turn, the Body tab's neck length
 *   turnEuler(t)                    → [x, y, z] Euler angles (order YXZ) of a turn, in the bone's parent frame
 *   turnOf(x, y, z, w)              → the turn [yaw, pitch, roll] of a quaternion (order YXZ, as turnEuler)
 *   neckDrives(t)                   → { yaw, roll (signed, -1..1 of the limit), pitchUp, pitchDown (0..1) }
 *   neckPulls(t, vals)              → the correctives' pulls at a turn ([{ c, sg, r, mv, k }], headShape.js's terms);
 *                                     vals: sim/headShape.js shapeValues (neckMuscles, adamsApple scale theirs)
 *   neckDelta(x, y, z, Q, d)        → d += the pulls' move at a head-local point
 *   (WP-NECK2, the neck in the figure's own program: operator/neckShade.js's GLSL, these its maths, rules shade)
 *   neckShadeOf(t)                  → [z, w]: the material's uFE.z, uFE.w for a turn (yaw; pitch and roll in one number)
 *   neckUnpack(z, w)                → { yaw, pitch, roll } (-1..1 of the limits; pitch + up, - down) as the shader reads them
 *   sculptNeckMove(x, y, z, N)      → the sculpted head's neck moved along its normal (m) at head-local (x, y, z)
 *   neckCrease(x, y, z, N)          → { dark, depth }: the creases the neck's skin folds into, at head-local (x, y, z)
 *   neckCreaseAmps(x, y, z, N)      → [fold, phase, chin (+) or nape (-), y]: the creases' share smooth across a triangle
 *                                     (WP-GPUNECKHAIR: worked out in the vertex stage on both paths)
 *   neckCreaseAt(a)                 → { dark, depth } from those four, per pixel (neckCrease at the same point)
 *   trapMove(x, y, z, N)            → the body's top (trapezius) moved along its normal (m) at a bind-space point
 */
import NECK_TURN from '../files/rules/neckTurn.json' with { type: 'json' };
import { segPoint } from './headShape.js';
import { tuned } from '../rig/rigTuning.js';

export { NECK_TURN };

/* ---------- FEAT-360 (WP-FACELAB): the look's limits by the kind, from its rig file ---------- */
const KIND_LOOKS = new Map();
/** A kind's look (its rig file's tuning, group look; kept live: the Rig workbench's edit reaches it). ref 'file#rig'. */
export function kindLook(ref = 'human#human') {
  if (!KIND_LOOKS.has(ref)) {
    let T = null;
    try {
      T = tuned(ref, {}, { group: 'look' });
    } catch {
      T = null;
    }
    KIND_LOOKS.set(ref, T && Number.isFinite(T.yaw) ? T : null);
  }
  return KIND_LOOKS.get(ref) ?? (ref === 'human#human' ? null : kindLook('human#human'));
}
/** A kind's look limits (rad): { yaw, up, down, twist } and its species' own over them (an owl's yaw); none set: the human's. */
export function kindLookMax(ref = 'human#human', species = null) {
  const K = kindLook(ref) ?? {};
  const S = species ? K.species?.[species] ?? null : null;
  const o = { yaw: K.yaw, up: K.up, down: K.down, twist: K.twist ?? 0 };
  for (const k of ['yaw', 'up', 'down', 'twist', 'glance']) if (Number.isFinite(S?.[k])) o[k] = S[k];
  else if (k === 'glance' && Number.isFinite(K.glance)) o.glance = K.glance;
  return o;
}
// (the human's look limits, read from public/examples/rigs/human.rig.json: what neckTurn.json's look.max was)
{
  const H = kindLookMax('human#human');
  NECK_TURN.look.max = { yaw: H.yaw, up: H.up, down: H.down };
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** t within the limits (a copy). */
export function clampTurn(t, R = NECK_TURN) {
  const L = R.limits;
  return [clamp(+t?.[0] || 0, -L.yaw, L.yaw), clamp(+t?.[1] || 0, -L.pitchDown, L.pitchUp), clamp(+t?.[2] || 0, -L.roll, L.roll)];
}
/** The turn split between the neck bone and the head (the neck's + the head's = t). */
export function splitTurn(t, R = NECK_TURN) {
  const S = R.headShare, k = [S.yaw, S.pitch, S.roll];
  const head = t.map((v, i) => v * k[i]);
  return { neck: t.map((v, i) => v - head[i]), head };
}
/** The head's and neck's share of a look at yaw, pitch (from his un-turned head), within look.max (or his own, M); the eyes take the rest. */
export function lookTurn(yaw, pitch, R = NECK_TURN, M = R.look.max) {
  const L = R.look;
  return [clamp(L.share.yaw * yaw, -M.yaw, M.yaw), clamp(L.share.pitch * pitch, -M.down, M.up)];
}

/* ---------- FEAT-355 (WP-HEADEDIT): a person's own reach, the body turning past it, the head dragged in the Rig ---------- */

/** A person's own look limits as set (face.turn: { yaw, up, down } radians, each within look.person's range, 2 decimals; only what is set). → object or null. */
export function normalizeLookMax(t, R = NECK_TURN) {
  if (!t || typeof t !== 'object') return null;
  const P = R.look.person, o = {};
  for (const k of ['yaw', 'up', 'down']) if (Number.isFinite(t[k])) o[k] = +clamp(t[k], P[k][0], P[k][1]).toFixed(2);
  return Object.keys(o).length ? o : null;
}
/** His look limits: his face's own (face.turn) over his kind's (FEAT-360: its rig file; none: the human's). → { yaw, up, down, twist }. */
export function lookMaxOf(face, R = NECK_TURN, kind = 'human#human', species = null) {
  const own = normalizeLookMax(face?.turn, R);
  const K = kindLookMax(kind, species);
  return { yaw: K.yaw, up: K.up, down: K.down, twist: K.twist, ...(own ?? {}) };
}
/** How far he can look without moving his feet (rad, sideways): his head's reach, his small twist and his eyes' comfortable turn. */
export const lookReach = (M = NECK_TURN.look.max, R = NECK_TURN) => M.yaw + (M.twist ?? kindLookMax().twist) + (R.look.body.eyes ?? 0);
/**
 * A look at yaw, pitch (from his un-turned body) split: the head and neck their share within his reach (M), a small twist of
 * the chest and spine (FEAT-360: look.body share of the angle past from, at most his kind's twist, M.twist), the eyes the rest;
 * step: it lies past all of it together (lookReach), he must step round to face it (stepRound).
 * → { head: [yaw, pitch], body (yaw), eyes: [yaw, pitch], step }.
 */
export function lookSplit(yaw, pitch, M = NECK_TURN.look.max, R = NECK_TURN) {
  const L = R.look, B = L.body;
  const head = lookTurn(yaw, pitch, R, M);
  const twist = M.twist ?? kindLookMax().twist;
  const body = Math.sign(yaw) * Math.min(twist, B.share * Math.max(0, Math.abs(yaw) - (B.from ?? 0)));
  return { head, body, eyes: [yaw - head[0] - body, pitch - head[1]], step: Math.abs(yaw) > lookReach(M, R) };
}
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/**
 * (FEAT-360, the user: "there is a small turn he can make this way, but after that he has to move") a standing agent stepped
 * round to face what he looks at (at: a world point [x, y, z]) when it lies past his reach (lookReach) for look.step.hold s:
 * his heading (e.yaw, 0 facing +z) turned at look.step.rate rad/s until within settle of it; e.stepTurn the way he steps (±1;
 * 0 standing: the view plays the walk's steps on the spot while it is set). Walking (e.moving) his path's heading wins: nothing.
 * → whether he is stepping round.
 */
export function stepRound(e, at, dt, M = NECK_TURN.look.max, R = NECK_TURN) {
  const S = R.look.step;
  if (!e || e.moving || !Array.isArray(at) || !Array.isArray(e.p) || !(dt > 0)) {
    if (e) (e.stepTurn = 0), (e.pastT = 0);
    return false;
  }
  const d = wrapPi(Math.atan2(at[0] - e.p[0], at[2] - e.p[2]) - (e.yaw ?? 0));
  if (!e.stepTurn) {
    e.pastT = Math.abs(d) > lookReach(M, R) ? (e.pastT ?? 0) + dt : 0;
    if (e.pastT < S.hold) return false;
  }
  if (Math.abs(d) <= S.settle) {
    e.stepTurn = 0;
    e.pastT = 0;
    return false;
  }
  e.stepTurn = Math.sign(d);
  e.yaw = wrapPi((e.yaw ?? 0) + Math.sign(d) * Math.min(Math.abs(d), S.rate * dt));
  return true;
}
/**
 * The look followed from frame to frame: the eyes at once (they lead), the head eased at look.ease, the body slower
 * (look.body.ease). step(dt, yaw, pitch, M) → { eyes, head, body } (the eyes what the head and body have not turned yet).
 */
export class LookFollow {
  constructor(R = NECK_TURN) {
    this.R = R;
    this.head = [0, 0];
    this.body = 0;
  }
  step(dt, yaw, pitch, M = this.R.look.max) {
    const L = this.R.look, S = lookSplit(yaw, pitch, M, this.R);
    const kh = Math.min(1, Math.max(0, dt) * L.ease), kb = Math.min(1, Math.max(0, dt) * L.body.ease);
    this.head[0] += (S.head[0] - this.head[0]) * kh;
    this.head[1] += (S.head[1] - this.head[1]) * kh;
    this.body += (S.body - this.body) * kb;
    return { head: this.head.slice(), body: this.body, eyes: [yaw - this.head[0] - this.body, pitch - this.head[1]] };
  }
}
/** The Rig's head dragged round (the Face tab, the face test): t0 the turn when it took hold, dx, dy the drag (px, right and down). → the turn (within the limits; the roll kept). */
export function dragTurn(t0, dx, dy, R = NECK_TURN) {
  const k = R.drag.radPerPx;
  return clampTurn([(+t0?.[0] || 0) + dx * k, (+t0?.[1] || 0) - dy * k, +t0?.[2] || 0], R);
}
/** The Rig's head dragged up or down by dy metres (world, + up): the Body tab's neck length (a factor, its range [min, max]) from neck0. */
export function dragNeck(neck0, dy, range = { min: 0.7, max: 1.35 }, R = NECK_TURN) {
  const n0 = Number.isFinite(neck0) ? neck0 : 1;
  return +clamp(n0 + dy / R.drag.neckMetres, range.min, range.max).toFixed(3);
}
/** A turn's Euler angles (order YXZ: yaw about y, then the nod about x, then the tilt about z). */
export const turnEuler = (t) => [-t[1], t[0], -t[2]];

/** The turn of a unit quaternion (as turnEuler's: order YXZ). */
export function turnOf(x, y, z, w) {
  const m13 = 2 * (x * z + y * w), m23 = 2 * (y * z - x * w), m33 = 1 - 2 * (x * x + y * y);
  const m21 = 2 * (x * y + z * w), m22 = 1 - 2 * (x * x + z * z), m11 = 1 - 2 * (y * y + z * z), m31 = 2 * (x * z - y * w);
  const b = Math.asin(clamp(-m23, -1, 1));
  let a, c;
  if (Math.abs(m23) < 0.9999999) (a = Math.atan2(m13, m33)), (c = Math.atan2(m21, m22));
  else (a = Math.atan2(-m31, m11)), (c = 0);
  return [a, -b, -c];
}

/** What drives the correctives at a turn. */
export function neckDrives(t, R = NECK_TURN) {
  const L = R.limits;
  return {
    yaw: clamp(t[0] / L.yaw, -1, 1),
    roll: clamp(t[2] / L.roll, -1, 1),
    pitchUp: clamp(t[1] / L.pitchUp, 0, 1),
    pitchDown: clamp(-t[1] / L.pitchDown, 0, 1),
  };
}

/** A pull of the rules (his left side's) made concrete for side s (+1 his left, -1 his right; x mirrored) by k. */
function concrete(P, s, k) {
  const at = P.at ?? [0, 0, 0], mv = P.move ?? [0, 0, 0];
  return { c: [at[0] * s, at[1], at[2]], sg: P.seg ? [P.seg[0] * s, P.seg[1], P.seg[2]] : null, r: P.r ?? [0.01, 0.01, 0.01], mv: [mv[0] * s, mv[1], mv[2]], k };
}

/** The correctives' pulls at turn t (the shape values vals: neckMuscles, adamsApple scale those by them). */
export function neckPulls(t, vals = {}, R = NECK_TURN) {
  const D = neckDrives(t, R), out = [];
  for (const C of R.correct.list) {
    const v = D[C.drive];
    if (!v) continue;
    const a = Math.pow(Math.abs(v), C.curve ?? 1) * (C.by ? C.by.base + C.by.k * (+vals?.[C.by.field] || 0) : 1);
    if (a < 1e-4) continue;
    // (the side turned to: the drive's sign, his left +; turned from: the other; both, or the midline: as given)
    const dir = Math.sign(v);
    const sides = C.side === 'toward' ? [dir] : C.side === 'away' ? [-dir] : C.side === 'both' ? [1, -1] : [1];
    for (const s of sides) for (const P of C.pulls) out.push(concrete(P, s, a));
  }
  return out;
}

/** d += the pulls' move at head-local (x, y, z) (tmp: a scratch [3]). */
export function neckDelta(x, y, z, Q, d, tmp = [0, 0, 0]) {
  for (const q of Q) {
    let g;
    if (q.sg) {
      const n = segPoint(x, y, z, q.c, q.sg, tmp), r = q.r[0];
      g = Math.exp(-((x - n[0]) ** 2 + (y - n[1]) ** 2 + (z - n[2]) ** 2) / (r * r));
    } else g = Math.exp(-(((x - q.c[0]) / q.r[0]) ** 2 + ((y - q.c[1]) / q.r[1]) ** 2 + ((z - q.c[2]) / q.r[2]) ** 2));
    if (g < 1e-4) continue;
    const w = g * q.k;
    d[0] += w * q.mv[0];
    d[1] += w * q.mv[1];
    d[2] += w * q.mv[2];
  }
  return d;
}

/* ---------- WP-NECK2: the neck answering in the figure's own program (operator/neckShade.js: the same in GLSL) ---------- */
// (pitch and roll in one float: the pitch in thousandths, the roll × PACK beside it, so the rest is exactly 0)
export const NECK_PACK = 0.49;
const sm = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const g1 = (v, c, h) => Math.exp(-(((v - c) / h) ** 2));
/** The material's uFE.z, uFE.w for a turn t: the yaw's drive; the pitch's (+ up, - down) in thousandths and the roll's beside it. */
export function neckShadeOf(t, R = NECK_TURN, out = [0, 0]) {
  const D = neckDrives(t, R);
  out[0] = D.yaw;
  out[1] = Math.round((D.pitchUp - D.pitchDown) * 1000) + NECK_PACK * D.roll;
  return out;
}
/** The drives as the shader reads them back from uFE.z, uFE.w. */
export function neckUnpack(z, w) {
  const q = Math.floor(w + 0.5);
  return { yaw: z, pitch: q / 1000, roll: (w - q) / NECK_PACK };
}
/** The sculpted head's neck moved along its normal (m) at head-local (x, y, z) by the drives N (neckUnpack's). */
export function sculptNeckMove(x, y, z, N, R = NECK_TURN) {
  const S = R.shade.sculpted, sx = x < 0 ? -1 : 1, ax = Math.abs(x);
  const band = sm((S.top - y) / S.fade) * sm((y - S.foot) / S.fade);
  if (band <= 0) return 0;
  const up = Math.max(N.pitch, 0), dn = Math.max(-N.pitch, 0), front = sm(z / S.front);
  const C = S.scm, a = Math.max(-N.yaw * sx, 0) ** C.curve + C.roll * Math.max(-N.roll * sx, 0) ** C.curve + C.up * up ** C.curve;
  let m = 0;
  if (a > 0) {
    const t = Math.min(1, Math.max(0, (y - C.y[0]) / (C.y[1] - C.y[0])));
    const cx = C.top[0] + (C.foot[0] - C.top[0]) * t, cz = C.top[1] + (C.foot[1] - C.top[1]) * t, cl = Math.hypot(cx, cz), l = Math.hypot(ax, z) || 1;
    m += C.out * a * Math.exp(-((ax / l - cx / cl) ** 2 + (z / l - cz / cl) ** 2) / (C.w * C.w));
  }
  const H = S.chin, T = S.throat;
  if (dn > 0) m += dn ** H.curve * (H.bunch[2] * g1(y, H.bunch[0], H.bunch[1]) - H.in * g1(y, H.y, H.h)) * g1(x, 0, H.x) * front;
  if (up > 0) m -= up ** T.curve * T.in * g1(y, T.y, T.h) * g1(x, 0, T.x) * front;
  return m * band;
}
/** The creases the neck's skin folds into at head-local (x, y, z) by the drives N: { dark (× the colour's 1 - it), depth (m, the relief let in) }. */
export function neckCrease(x, y, z, N, R = NECK_TURN) {
  const C = R.shade.crease, sx = x < 0 ? -1 : 1, ax = Math.abs(x);
  const band = sm((C.top - y) / C.fade) * sm((y - C.foot) / C.fade);
  if (band <= 0) return { dark: 0, depth: 0 };
  const F = C.fold, H = C.chin, P = C.nape, ty = Math.max(N.yaw * sx, 0), tr = Math.max(N.roll * sx, 0);
  const a = Math.min(1, ty ** F.curve + tr ** F.curve), o = (F.obl * ty) / (ty + tr + 1e-3);
  const xs = sm((ax - F.in) / F.xFade) * (1 - sm((ax - F.out + F.xFade) / F.xFade));
  const lf = a * xs * (0.5 + 0.5 * Math.cos((y + o * z) * F.freq * 2 * Math.PI)) ** F.sharp;
  const dn = Math.max(-N.pitch, 0) ** H.curve, up = Math.max(N.pitch, 0);
  const lc = dn * (g1(y, H.y, H.h) + H.second[1] * g1(y, H.second[0], H.h)) * g1(x, 0, H.x) * sm((z - H.z0) / C.zFade);
  const ln = up * g1(y, P.y, P.h) * g1(x, 0, P.x) * (1 - sm((z - P.z1 + C.zFade) / C.zFade));
  return { dark: band * (F.dark * lf + H.dark * lc + P.dark * ln), depth: band * (F.depth * lf + H.depth * lc + P.depth * ln) };
}
/**
 * (WP-GPUNECKHAIR) neckCrease split as both programs now work it (operator/neckShade.js NECK_CREASE_VERT, NECK_CREASE_GLSL;
 * render/tslBody.js neckCreaseAmps, neckCreaseNode): at each vertex what is smooth across a triangle → [the fold's amount (the
 * band, the side's drive, the |x| window), its lines' phase (y + the slant × z: affine on a side), the chin's (+) or the nape's
 * (-) amount (the band, the pitch's drive, the x and z windows), y]; per pixel the lines themselves (neckCreaseAt).
 * neckCreaseAt(neckCreaseAmps(x, y, z, N)) is neckCrease(x, y, z, N).
 */
export function neckCreaseAmps(x, y, z, N, R = NECK_TURN) {
  const C = R.shade.crease, sx = x < 0 ? -1 : 1, ax = Math.abs(x);
  const band = sm((C.top - y) / C.fade) * sm((y - C.foot) / C.fade);
  const F = C.fold, H = C.chin, P = C.nape, ty = Math.max(N.yaw * sx, 0), tr = Math.max(N.roll * sx, 0);
  const xs = sm((ax - F.in) / F.xFade) * (1 - sm((ax - F.out + F.xFade) / F.xFade));
  const chin = Math.max(-N.pitch, 0) ** H.curve * g1(x, 0, H.x) * sm((z - H.z0) / C.zFade);
  const nape = Math.max(N.pitch, 0) * g1(x, 0, P.x) * (1 - sm((z - P.z1 + C.zFade) / C.zFade));
  return [band * Math.min(1, ty ** F.curve + tr ** F.curve) * xs, y + ((F.obl * ty) / (ty + tr + 1e-3)) * z, band * (chin - nape), y];
}
/** (WP-GPUNECKHAIR) The creases per pixel from neckCreaseAmps' four (interpolated): { dark, depth } as neckCrease's. */
export function neckCreaseAt(a, R = NECK_TURN) {
  const C = R.shade.crease, F = C.fold, H = C.chin, P = C.nape;
  const lf = a[0] * (0.5 + 0.5 * Math.cos(a[1] * F.freq * 2 * Math.PI)) ** F.sharp;
  const lc = Math.max(a[2], 0) * (g1(a[3], H.y, H.h) + H.second[1] * g1(a[3], H.second[0], H.h));
  const ln = Math.max(-a[2], 0) * g1(a[3], P.y, P.h);
  return { dark: F.dark * lf + H.dark * lc + P.dark * ln, depth: F.depth * lf + H.depth * lc + P.depth * ln };
}
/** The body's top between the neck and the shoulder (trapezius) moved along its normal (m) at bind-space (x, y, z) by the drives N. */
export function trapMove(x, y, z, N, R = NECK_TURN) {
  const T = R.shade.trapezius, sx = x < 0 ? -1 : 1;
  const A = T.roll * Math.max(N.roll * sx, 0) + T.stretch * Math.max(-N.roll * sx, 0) + T.yaw * Math.max(-N.yaw * sx, 0) + T.up * Math.max(N.pitch, 0);
  return A * Math.exp(-(((Math.abs(x) - T.c[0]) / T.r[0]) ** 2 + ((y - T.c[1]) / T.r[1]) ** 2 + ((z - T.c[2]) / T.r[2]) ** 2));
}
