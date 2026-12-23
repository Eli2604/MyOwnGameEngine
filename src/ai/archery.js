/**
 * Shooting a bow (FEAT-216): the shot's timing and its points, from the bow's rig file (public/examples/rigs/
 * bows.rig.json, the bow's `draw.*` tuning; live: the Rig's edit plays). The clips (operator/rig.js bowTake, bowDraw),
 * the bow on the figure (operator/bowRig.js: its grip in the bow hand, the string on the draw hand, the limbs bending)
 * and the act (sim/acts.js shootBow: the arrow off the string's nock along the aim) all read them here.
 *
 * The sequence: take (the bow off his back into the left hand: only when it is not in his hand already), then the shot:
 * nock (the right hand to the quiver at his hip and the arrow onto the string; he turns side-on), draw (the string
 * hand back to the anchor under the jaw, the string with it, the limbs bending), hold (aimed), loose (the arrow away
 * from the nock, the string snapping back), recover (the bow lowered).
 *
 *   BOW                    { length, brace, bend, take, nock, draw, hold, loose, recover, stowAfter, arrow } (live)
 *   bowTimes()             { take, shot (the bowDraw clip's length), release (s into it), stowAfter }
 *   bowPhase(t)            the shot at t s into bowDraw: { turn, fetch, nocked, draw, loosed, since, raise } (0..1 each)
 *   ANCHOR, bowGrip()      figure-space points at full draw (+x his left, +z ahead at the target): the nock under his
 *                          jaw, the bow's grip `length` ahead of it on the aim
 *   nockWorld(m)           the nock at full draw in the world (the man's p and yaw): where the arrow leaves from
 *
 * Pure: no three.js, no DOM.
 */
import { gearRigs } from './gearRigs.js';
import { tuned } from '../rig/rigTuning.js';

const DEF = { length: 0.71, brace: 0.17, bend: 0.1, take: 0.7, nock: 0.55, draw: 0.7, hold: 0.45, loose: 0.08, recover: 0.55, stowAfter: 3, arrow: 0.78 };
const REF = gearRigs('weapon').find((r) => r.id === 'bow');
/** The bow's draw, from its rig file (defaults where it says nothing). */
export const BOW = REF ? tuned(`${REF.file}#bow`, DEF, { group: 'draw' }) : { ...DEF };

/** The clips' times (s). */
export function bowTimes() {
  const shot = BOW.nock + BOW.draw + BOW.hold + BOW.loose + BOW.recover;
  return { take: BOW.take, shot, release: BOW.nock + BOW.draw + BOW.hold, stowAfter: BOW.stowAfter };
}
/** When in the take the left hand closes on the bow at his back (a share of it). */
export const TAKE_GRAB = 0.45;

const sm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/**
 * The shot at t s into the bowDraw clip:
 *   turn    side-on to the target (0 square, 1 side-on)
 *   raise   the bow up on the aim (0 lowered in the hand, 1 on the aim)
 *   fetch   the string hand's way: 0 at his side, 1 at the quiver, 2 on the string (the nock at brace)
 *   nocked  the arrow on the string (0/1); draw: 0 at brace .. 1 at the anchor; loosed: after the release (0/1);
 *   since   s since the release
 */
export function bowPhase(t) {
  const B = BOW;
  const t1 = B.nock, t2 = t1 + B.draw, t3 = t2 + B.hold, t4 = t3 + B.loose, t5 = t4 + B.recover;
  const out = { turn: 0, raise: 0, fetch: 0, nocked: 0, draw: 0, loosed: 0, since: 0 };
  if (t < t1) {
    const u = t / t1;
    out.turn = sm(u / 0.8);
    out.raise = sm((u - 0.15) / 0.7);
    out.fetch = u < 0.4 ? sm(u / 0.4) : 1 + sm((u - 0.4) / 0.6);
    out.nocked = u >= 0.4 ? 1 : 0;
    return out;
  }
  out.fetch = 2;
  out.turn = 1;
  out.raise = 1;
  if (t < t3) {
    out.nocked = 1;
    out.draw = sm((t - t1) / B.draw);
    return out;
  }
  out.loosed = 1;
  out.since = t - t3;
  // (after the loose: the hand follows through, then the bow comes down and he turns back a little)
  const r = t <= t4 ? 0 : sm((t - t4) / Math.max(1e-3, t5 - t4));
  out.raise = 1 - r;
  out.turn = 1 - 0.7 * r;
  return out;
}

/** The anchor: the nock at full draw (figure space: under the right of his jaw, on the aim). */
export const ANCHOR = [-0.04, 1.6, 0.08];
/** The bow's grip at full draw: the draw's length ahead of the anchor along the aim (+z). */
export const bowGrip = () => [ANCHOR[0], ANCHOR[1], ANCHOR[2] + BOW.length];

/** A figure-space point of the man in the world (his p, his yaw: +z ahead). */
export function toWorld(m, q) {
  const y = m.yaw ?? 0, c = Math.cos(y), s = Math.sin(y);
  return [m.p[0] + q[0] * c + q[2] * s, m.p[1] + q[1], m.p[2] - q[0] * s + q[2] * c];
}
/** The nock at full draw in the world: where the arrow leaves the string. */
export const nockWorld = (m) => toWorld(m, ANCHOR);
