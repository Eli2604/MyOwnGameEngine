/**
 * Two ferries under way see each other (FEAT-250, WP-FERRY2; no three.js, no DOM): the collision regulations' give way,
 * as a master keeps a look-out (src/files/rules/ferryAboard.json `avoid`). For each other ferry under way within its
 * look-out, its closest point of approach (from where both are and how both go): a danger when it is coming (the range
 * closing) within `horizon` s and nearer than `clear` m. Then by her bearing and their headings:
 *  - head on (her bearing and their headings within `headOn` degrees of meeting): both turn to starboard;
 *  - crossing with her on our starboard side (bearing 0 .. `crossing` degrees to starboard): we give way, turning to
 *    starboard (passing astern of her) and slowing; with her on our port side we stand on, our course and speed kept,
 *    unless she is within `close` m (then we turn to starboard as well: the last moment's action);
 *  - overtaking her (she ahead, going our way, we faster): we keep out of her way, turning away from her side;
 *    being overtaken, we stand on.
 * Kept up till they are past and opening, or the danger has gone by `keep` of `clear` (no sawing back and forth).
 * Its master's helm law (helmFor) is the one the ferry steers by (ferryAfloat.js steer), the turn added to his mark's
 * bearing and the speed he wants cut.
 *
 *   keepClear(me, others, A, state?)  → { turn (rad, > 0 to starboard), slow (× speed), with (the other's id) | null }
 *       me / others: { id, x, z, vx, vz, yaw } (sim/buoyancy.js: heading (cos yaw, −sin yaw), starboard (sin yaw, cos yaw))
 *   helmFor(f, a, vt, A, still)      → its engines and helm (sim/boats.js row) for a mark `a` rad to starboard at vt m/s
 */
import { row } from '../../../sim/boats.js';
import { ABOARD } from './ferryPlan.js';

const RAD = Math.PI / 180;
const clamp = (v, a = -1, b = 1) => (v < a ? a : v > b ? b : v);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** The closest point of approach of `o` to `me`: { t (s from now), d (m), r (m now), closing } */
export function cpa(me, o) {
  const rx = o.x - me.x, rz = o.z - me.z;
  const vx = (o.vx ?? 0) - (me.vx ?? 0), vz = (o.vz ?? 0) - (me.vz ?? 0);
  const v2 = vx * vx + vz * vz;
  const t = v2 > 1e-9 ? -(rx * vx + rz * vz) / v2 : 0;
  const d = Math.hypot(rx + vx * Math.max(0, t), rz + vz * Math.max(0, t));
  return { t, d, r: Math.hypot(rx, rz), closing: rx * vx + rz * vz < 0 };
}

/** keepClear: see the head of the file. state: what it was doing (kept on `me`'s side by the caller). */
export function keepClear(me, others, A = ABOARD.avoid, state = null) {
  const c = Math.cos(me.yaw), s = Math.sin(me.yaw);
  let turn = 0, slow = 1, with_ = null, worst = Infinity;
  for (const o of others) {
    if (o.id === me.id) continue;
    const P = cpa(me, o);
    const held = state?.with === o.id;
    const danger = P.closing && P.t >= 0 && P.t < A.horizon && P.d < A.clear * (held ? A.keep : 1);
    if (!danger) continue;
    // (her bearing from our bow: > 0 to starboard; their headings' difference)
    const rx = o.x - me.x, rz = o.z - me.z;
    const bearing = Math.atan2(rx * s + rz * c, rx * c - rz * s);
    const rel = wrap(o.yaw - me.yaw);
    const sp = Math.hypot(me.vx ?? 0, me.vz ?? 0), so = Math.hypot(o.vx ?? 0, o.vz ?? 0);
    let act = 0, cut = 1;
    if (Math.abs(bearing) < A.headOn * RAD && Math.abs(Math.abs(rel) - Math.PI) < A.headOn * RAD) {
      // (head on: both to starboard)
      act = 1;
    } else if (Math.abs(rel) < (180 - A.crossing) * RAD && Math.abs(bearing) < (180 - A.crossing) * RAD && sp > so + 0.2) {
      // (overtaking her: away from her side)
      act = bearing >= 0 ? -1 : 1;
    } else if (bearing > 0 && bearing < A.crossing * RAD) {
      // (crossing, she on our starboard side: we give way, astern of her)
      act = 1;
      cut = A.slow;
    } else if (P.r < A.close) {
      // (we stand on; she is too near now: our turn to starboard too)
      act = 1;
    }
    if (!act || P.d >= worst) continue;
    worst = P.d;
    turn = act * A.turn * RAD;
    slow = cut;
    with_ = o.id;
  }
  return { turn, slow, with: with_ };
}

/** helmFor: see the head of the file (the ferry's master: ferryAfloat.js steer). */
export function helmFor(f, a, vt, A, still) {
  const b = f.body;
  const c = Math.cos(b.yaw), sn = Math.sin(b.yaw);
  const us = b.vx * c - b.vz * sn;
  let pull = clamp(A.throttle * (vt - us));
  // (turning hard: its engines at least at `turnPull`, their wash on the rudder, unless it goes too fast)
  if (!still && Math.abs(a) > Math.PI / 4 && us < vt + A.slow) pull = Math.max(pull, A.turnPull);
  // (its rate of turn to port, b.wy > 0, eases a helm to starboard: it does not swing past its mark)
  const turn = clamp(A.helm * (a + A.damp * (b.wy ?? 0)));
  row(f, pull, turn);
  return { pull, turn };
}
