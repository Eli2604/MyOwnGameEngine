/**
 * The Rig stage's solid objects as obstacles to its figures (WP-RIGFIX5, FEAT-445: the user's "the box isn't an obstacle
 * with it"): the force test's object (Hit it › Forces: rig/rigBench.js forceObstacle) and the objects on the bench
 * (Animations › Objects with it: rig/benchPropsStage.js), each a box { c: its middle [x, y, z] (world, m), h: its half
 * sizes [x, y, z], yaw: its turn about up (rad) }. The numbers: src/files/rules/rigObstacles.json.
 *
 *   localOf(o, p)                       → p in the box's frame [x, y, z] (from its middle, unturned)
 *   inside(o, p, grow = 0)              → whether p is in it, grown by grow m on every side
 *   probeOf(obstacles)                  → (x, z, from, depth) → { y, n, kind } | null: the flat stage's ground (y 0) or
 *                                         the top of a box under (x, z), the highest not above from (where the feet's
 *                                         IK looks down from); fig.groundProbe for the feet's IK (operator/groundIK.js)
 *   standOn(obstacles, x, z, footY, R?) → the height his root stands at: the top of a box no higher than R.stepUp over
 *                                         footY under (x, z), else footY
 *   pushOut(obstacles, x, z, footY, R?) → [x, z] his root out of every box he cannot step onto (taller than R.stepUp over
 *                                         his feet), its footprint grown by R.bodyR
 *   handContact(obstacles, p, R?)       → { p, n, kind } the nearest face of a box his palm p is in or within R.handReach
 *                                         of (kind: R.kinds.top on its top, R.kinds.side on a side: operator/handReach.js's
 *                                         kinds), or null
 *
 * Pure: no three.js, no DOM (the stage uses it; test/rigFix5.test.js too).
 */
import RULES from '../files/rules/rigObstacles.json' with { type: 'json' };

export const OBSTACLE_RULES = RULES;

/** p in the box's own frame (its middle the origin, its turn undone). */
export function localOf(o, p) {
  const dx = p[0] - o.c[0], dy = p[1] - o.c[1], dz = p[2] - o.c[2];
  const c = Math.cos(o.yaw ?? 0), s = Math.sin(o.yaw ?? 0);
  // (three's turn about y: x' = x c + z s, z' = −x s + z c; undone)
  return [dx * c - dz * s, dy, dx * s + dz * c];
}
/** A point of the box's frame back in the world. */
function worldOf(o, l) {
  const c = Math.cos(o.yaw ?? 0), s = Math.sin(o.yaw ?? 0);
  return [o.c[0] + l[0] * c + l[2] * s, o.c[1] + l[1], o.c[2] - l[0] * s + l[2] * c];
}
/** A direction of the box's frame in the world. */
function dirOf(o, l) {
  const c = Math.cos(o.yaw ?? 0), s = Math.sin(o.yaw ?? 0);
  return [l[0] * c + l[2] * s, l[1], -l[0] * s + l[2] * c];
}
export function inside(o, p, grow = 0) {
  const l = localOf(o, p);
  return Math.abs(l[0]) <= o.h[0] + grow && Math.abs(l[1]) <= o.h[1] + grow && Math.abs(l[2]) <= o.h[2] + grow;
}
/** Whether (x, z) is over its footprint (grown by grow). */
function over(o, x, z, grow = 0) {
  const l = localOf(o, [x, o.c[1], z]);
  return Math.abs(l[0]) <= o.h[0] + grow && Math.abs(l[2]) <= o.h[2] + grow;
}
const topOf = (o) => o.c[1] + o.h[1];
const UP = Object.freeze([0, 1, 0]);

export function probeOf(list) {
  const L = (list ?? []).filter(Boolean);
  return (x, z, from = 1, depth = 2) => {
    let y = 0, kind = 'ground';
    for (const o of L) {
      const t = topOf(o);
      if (t > y && t <= from + 1e-6 && over(o, x, z)) (y = t), (kind = 'structure');
    }
    if (y < from - depth) return null;
    return { y, n: UP, kind };
  };
}

export function standOn(list, x, z, footY = 0, R = RULES) {
  let y = footY;
  for (const o of list ?? []) {
    if (!o) continue;
    const t = topOf(o);
    if (t > y && t - footY <= R.stepUp && over(o, x, z)) y = t;
  }
  return y;
}

export function pushOut(list, x, z, footY = 0, R = RULES) {
  let px = x, pz = z;
  for (const o of list ?? []) {
    if (!o) continue;
    if (topOf(o) - footY <= R.stepUp) continue; // (he steps onto it)
    if (o.c[1] - o.h[1] > footY + R.overHead) continue; // (well over his head: not in his way)
    const l = localOf(o, [px, o.c[1], pz]);
    const ex = o.h[0] + R.bodyR, ez = o.h[2] + R.bodyR;
    if (Math.abs(l[0]) >= ex || Math.abs(l[2]) >= ez) continue;
    // out by the nearer side
    const ox = ex - Math.abs(l[0]), oz = ez - Math.abs(l[2]);
    if (ox < oz) l[0] = Math.sign(l[0] || 1) * ex;
    else l[2] = Math.sign(l[2] || 1) * ez;
    const w = worldOf(o, l);
    px = w[0];
    pz = w[2];
  }
  return [px, pz];
}

export function handContact(list, p, R = RULES) {
  let best = null;
  for (const o of list ?? []) {
    if (!o || !inside(o, p, R.handReach)) continue;
    const l = localOf(o, p);
    // the face it is nearest (how far inside each face: the least is the one it came through)
    const faces = [
      [o.h[1] - l[1], [0, 1, 0]],
      [o.h[0] - l[0], [1, 0, 0]],
      [o.h[0] + l[0], [-1, 0, 0]],
      [o.h[2] - l[2], [0, 0, 1]],
      [o.h[2] + l[2], [0, 0, -1]],
    ];
    let f = faces[0];
    for (const g of faces) if (g[0] < f[0]) f = g;
    const n = f[1];
    const q = [Math.max(-o.h[0], Math.min(o.h[0], l[0])), Math.max(-o.h[1], Math.min(o.h[1], l[1])), Math.max(-o.h[2], Math.min(o.h[2], l[2]))];
    // (on the face itself)
    if (n[1]) q[1] = o.h[1];
    else if (n[0]) q[0] = n[0] * o.h[0];
    else q[2] = n[2] * o.h[2];
    const d = Math.abs(f[0]);
    if (!best || d < best.d) best = { p: worldOf(o, q), n: dirOf(o, n), kind: n[1] ? R.kinds.top : R.kinds.side, d, id: o.id ?? null };
  }
  if (!best) return null;
  const { d, ...out } = best;
  return out;
}
