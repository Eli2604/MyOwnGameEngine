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
 *   lookTurn(yaw, pitch)            → [yaw, pitch] of a look the head and neck take (share, within look.max); the eyes the rest
 *   turnEuler(t)                    → [x, y, z] Euler angles (order YXZ) of a turn, in the bone's parent frame
 *   turnOf(x, y, z, w)              → the turn [yaw, pitch, roll] of a quaternion (order YXZ, as turnEuler)
 *   neckDrives(t)                   → { yaw, roll (signed, -1..1 of the limit), pitchUp, pitchDown (0..1) }
 *   neckPulls(t, vals)              → the correctives' pulls at a turn ([{ c, sg, r, mv, k }], headShape.js's terms);
 *                                     vals: sim/headShape.js shapeValues (neckMuscles, adamsApple scale theirs)
 *   neckDelta(x, y, z, Q, d)        → d += the pulls' move at a head-local point
 */
import NECK_TURN from '../files/rules/neckTurn.json' with { type: 'json' };
import { segPoint } from './headShape.js';

export { NECK_TURN };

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
/** The head's and neck's share of a look at yaw, pitch (from his un-turned head), within look.max; the eyes take the rest. */
export function lookTurn(yaw, pitch, R = NECK_TURN) {
  const L = R.look;
  return [clamp(L.share.yaw * yaw, -L.max.yaw, L.max.yaw), clamp(L.share.pitch * pitch, -L.max.down, L.max.up)];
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
