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
 *   BOW                    { length, brace, bend, take, nock, draw, hold, loose, recover, stowAfter, every, handRung, arrow, anchor, jaw,
 *                          turnHips, turnChest, turnNeck, turnHead, nod, wristL, wristR } (live; WP-ARMS2: the anchor under
 *                          the jaw and the side-on turn by the numbers: test/archery.test.js measures the draw hand at it;
 *                          WP-BOW3: every, the least s between a soldier's arrows (ai/soldier.js); handRung, the furthest
 *                          rung (render/people.js RUNG) his draw hand is the draw grip on the string at, a plain fist past it)
 *   CARRY                  where it is carried and the hands' points about it (the file's carry.*, live): back (the bow's
 *                          grip on his back, figure space), backUp (its limbs' way there), backHand, lowHand, quiverHand,
 *                          set (the wrists' and the grip's points of the take, the nock and the stow), quiver (the quiver
 *                          at his right hip: its mouth, its way up, on the hips' bone)
 *   bowTimes()             { take, shot (the bowDraw clip's length), release (s into it), stowAfter, stow (the bowStow
 *                          clip's: the take played back, the bow over his shoulder onto his back) }
 *   bowPhase(t)            the shot at t s into bowDraw: { turn, fetch, nocked, draw, loosed, since, raise } (0..1 each)
 *   ANCHOR, bowGrip()      figure-space points at full draw (+x his left, +z ahead at the target): the nock under his
 *                          jaw (the file's draw.anchor: anchor() keeps ANCHOR in step with an edit), the bow's grip
 *                          `length` ahead of it on the aim
 *   nockWorld(m)           the nock at full draw in the world (the man's p and yaw): where the arrow leaves from
 *
 * Pure: no three.js, no DOM.
 */
import { gearRigs } from './gearRigs.js';
import { tuned } from '../rig/rigTuning.js';

const DEF = { length: 0.71, brace: 0.17, bend: 0.1, take: 0.7, nock: 0.55, draw: 0.7, hold: 0.45, loose: 0.08, recover: 0.55, stowAfter: 3, every: 2.5, handRung: 0, arrow: 0.78, anchor: [-0.018, 1.495, 0.066], jaw: [-0.012, -0.105, 0.06], turnHips: -1.1, turnChest: -0.1, turnNeck: 0.35, turnHead: 0.43, nod: 0.06, wristL: [0.034, 0.012, -0.0954], wristR: [-0.0265, -0.068, -0.0694] };
const CARRY_DEF = { back: [0.02, 1.24, -0.21], backUp: [0.55, 0.83, 0], backHand: [0.17, 1.56, -0.1], lowHand: [0.2, 1.02, 0.24], quiverHand: [-0.24, 1.0, -0.06], set: [-0.04, 1.45, 0.47], quiver: [-0.275, 0.83, -0.03], quiverUp: [0.1, 1, 0.25] };
const REF = gearRigs('weapon').find((r) => r.id === 'bow');
/** The bow's draw, from its rig file (defaults where it says nothing). */
export const BOW = REF ? tuned(`${REF.file}#bow`, DEF, { group: 'draw' }) : { ...DEF };
/** Where it is carried, the hands' points about it (live). */
export const CARRY = REF ? tuned(`${REF.file}#bow`, CARRY_DEF, { group: 'carry' }) : { ...CARRY_DEF };

/** The clips' times (s). */
export function bowTimes() {
  const shot = BOW.nock + BOW.draw + BOW.hold + BOW.loose + BOW.recover;
  return { take: BOW.take, shot, release: BOW.nock + BOW.draw + BOW.hold, stowAfter: BOW.stowAfter, stow: BOW.take };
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

/** The anchor: the nock at full draw (figure space: under the right of his jaw, on the aim; the file's draw.anchor). */
export const ANCHOR = BOW.anchor.slice();
/** ANCHOR in step with the file (an edit in the Rig): → ANCHOR. */
export function anchor() {
  const a = BOW.anchor;
  if (a[0] !== ANCHOR[0] || a[1] !== ANCHOR[1] || a[2] !== ANCHOR[2]) ANCHOR.splice(0, 3, a[0], a[1], a[2]);
  return ANCHOR;
}
/** The bow's grip at full draw: the draw's length ahead of the anchor along the aim (+z). */
export const bowGrip = () => {
  const A = anchor();
  return [A[0], A[1], A[2] + BOW.length];
};

/** A figure-space point of the man in the world (his p, his yaw: +z ahead). */
export function toWorld(m, q) {
  const y = m.yaw ?? 0, c = Math.cos(y), s = Math.sin(y);
  return [m.p[0] + q[0] * c + q[2] * s, m.p[1] + q[1], m.p[2] - q[0] * s + q[2] * c];
}
/** The nock at full draw in the world: where the arrow leaves the string. */
export const nockWorld = (m) => toWorld(m, anchor());
