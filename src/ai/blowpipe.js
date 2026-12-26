/**
 * The ninja's blowpipe (FEAT-239): the shot's timing, its points and when he uses it, from the blowpipe's rig file
 * (public/examples/rigs/blowpipe.rig.json, its `blow.*` tuning; live: the Rig's edit plays). The clips (operator/rig.js
 * blowTake, blowShot), the pipe on the figure (operator/blowpipeRig.js), the act (sim/acts.js blowDart: the dart off the
 * muzzle along the aim) and the dart's flight and its tip (sim/darts.js) all read them here.
 *
 * The sequence: take (the pipe off his back into both hands: only when it is not in his hands already), then the shot:
 * raise (the mouthpiece to the lips, the tube level on the aim, the head along it), aim, breath (in through the nose,
 * the chest filling), blow (the puff: the dart leaves the muzzle halfway through), recover (the pipe lowered).
 *
 *   PIPE                 { take, raise, aim, breath, blow, recover, stowAfter, length, mouth, gripR, gripL, range,
 *                          puffDb } (live)
 *   pipeTimes()          { take, shot (the blowShot clip's length), release (s into it), stowAfter }
 *   pipePhase(t)         the shot at t s into blowShot: { raise, breath, puff, blown, since } (0..1 each)
 *   mouthPoint()         the mouthpiece at the lips (figure space: +x his left, +z ahead at the target)
 *   pipeGrips()          { R, L } the hands' grip points on the tube at the lips (figure space)
 *   muzzleFrom(m, dir)   the muzzle in the world along the aim dir (a unit [x, y, z]) from his lips
 *   dartMunition()       the dart (ai/gearRigs.js: its mass, v0, drag, tip)
 *   prefersBlowpipe(m, h, d, now)   the AI's choice: the pipe against a man unaware of him, from 6 m to its range
 *   HOLD                 { lowAt, lowDir, backAt, backDir, backGrip, backReach, wristR, wristL } (live, FEAT-240): the
 *                        pipe held low and carried on his back, and the hands' IK targets on it (its rig file's hold.*)
 *   lowFrame()           the pipe held low: { at (the mouthpiece), dir (unit) } (figure space)
 *   lowGrips()           { R, L } the hands' grip points on the tube held low (PIPE.gripR, gripL along it)
 *   backFrame()          the pipe on his back at rest: { at, dir } (figure space); backHand() the right wrist taking it
 *   TIP                  { stumbleRate, stumbleFor, stumblePace, fadeFrom } (live): a darted man's stumbles, the
 *                        player's fade to black (sim/darts.js, player/darted.js)
 *
 * Pure: no three.js, no DOM.
 */
import { gearRigs, gearMunition } from './gearRigs.js';
import { tuned } from '../rig/rigTuning.js';
import { toWorld } from './archery.js';

const DEF = { take: 0.6, raise: 0.35, aim: 0.4, breath: 0.45, blow: 0.08, recover: 0.4, stowAfter: 4, length: 1.35, mouth: 0.11, gripR: 0.1, gripL: 0.38, range: 18, puffDb: 32 };
const REF = gearRigs('launcher').find((r) => r.id === 'blowpipe');
/** The blowpipe's numbers, from its rig file (defaults where it says nothing). */
export const PIPE = REF ? tuned(`${REF.file}#blowpipe`, DEF, { group: 'blow' }) : { ...DEF };
export const PIPE_REF = REF ? `${REF.file}#blowpipe` : null;
/** How it is held low and carried on his back, and the wrists from their grips (FEAT-240: its rig file's hold.*). */
const HOLD_DEF = { lowAt: [-0.2, 1.0, 0.18], lowDir: [0.35, 0.25, 0.9], backAt: [0.22, 0.72, -0.17], backDir: [-0.5, 0.86, 0], backGrip: 0.92, backReach: [0.03, 0.04, 0.07], wristR: [-0.03, -0.035, -0.06], wristL: [0.03, -0.035, -0.06] };
export const HOLD = REF ? tuned(PIPE_REF, HOLD_DEF, { group: 'hold' }) : { ...HOLD_DEF };
/** A darted man's stumbles and the player's fade (FEAT-240: its rig file's tip.*). */
const TIP_DEF = { stumbleRate: 0.6, stumbleFor: 0.6, stumblePace: 0.3, fadeFrom: 0.5 };
export const TIP = REF ? tuned(PIPE_REF, TIP_DEF, { group: 'tip' }) : { ...TIP_DEF };

const unit3 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const along = (a, d, s) => [a[0] + d[0] * s, a[1] + d[1] * s, a[2] + d[2] * s];
/** The pipe held low before him (figure space): the mouthpiece and the tube's direction. */
export const lowFrame = () => ({ at: HOLD.lowAt.slice(), dir: unit3(HOLD.lowDir) });
/** The hands' grip points on the tube held low (figure space): the right PIPE.gripR, the left PIPE.gripL from the mouthpiece. */
export function lowGrips() {
  const F = lowFrame();
  return { R: along(F.at, F.dir, PIPE.gripR), L: along(F.at, F.dir, PIPE.gripL) };
}
/** The pipe on his back (figure space, at rest): the mouthpiece and the tube's direction. */
export const backFrame = () => ({ at: HOLD.backAt.slice(), dir: unit3(HOLD.backDir) });
/** The right wrist as it closes on the pipe on his back (figure space): HOLD.backGrip along the tube, then backReach. */
export function backHand() {
  const F = backFrame(), g = along(F.at, F.dir, HOLD.backGrip), r = HOLD.backReach;
  return [g[0] + r[0], g[1] + r[1], g[2] + r[2]];
}

/** The clips' times (s). */
export function pipeTimes() {
  const P = PIPE;
  const shot = P.raise + P.aim + P.breath + P.blow + P.recover;
  return { take: P.take, shot, release: P.raise + P.aim + P.breath + P.blow / 2, stowAfter: P.stowAfter };
}
/** When in the take his right hand closes on the pipe at his back (a share of it). */
export const PIPE_GRAB = 0.4;

const sm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/**
 * The shot at t s into blowShot:
 *   raise   the pipe at the lips on the aim (0 low in his hands, 1 at the lips)
 *   breath  the chest filled (0 .. 1 at the end of the breath; back to 0 in the puff)
 *   puff    the cheeks blown out (0/1 through the puff, easing off after)
 *   blown   after the release (0/1); since: s since the release
 */
export function pipePhase(t) {
  const P = PIPE;
  const t1 = P.raise, t2 = t1 + P.aim, t3 = t2 + P.breath, t4 = t3 + P.blow, t5 = t4 + P.recover;
  const rel = t3 + P.blow / 2;
  const out = { raise: 0, breath: 0, puff: 0, blown: 0, since: 0 };
  if (t < t1) return (out.raise = sm(t / Math.max(1e-3, t1))), out;
  out.raise = 1;
  if (t < t2) return out;
  if (t < t3) return (out.breath = sm((t - t2) / Math.max(1e-3, P.breath))), out;
  if (t < t4) {
    const u = (t - t3) / Math.max(1e-3, P.blow);
    out.breath = 1 - u;
    out.puff = 1;
  } else {
    out.puff = 1 - sm((t - t4) / 0.15);
    out.raise = 1 - sm((t - t4) / Math.max(1e-3, t5 - t4));
  }
  if (t >= rel) (out.blown = 1), (out.since = t - rel);
  return out;
}

/** The lips (figure space): the mouthpiece there, PIPE.mouth ahead of his face line. */
export const LIPS_Y = 1.585;
export const mouthPoint = () => [0, LIPS_Y, PIPE.mouth];
/** The hands' grip points on the tube at the lips (figure space; the tube along +z, level). */
export function pipeGrips() {
  const m = mouthPoint();
  return { R: [m[0], m[1] - 0.012, m[2] + PIPE.gripR], L: [m[0], m[1] - 0.012, m[2] + PIPE.gripL] };
}
/** The muzzle in the world: his lips (his p and yaw) and the tube's length along the aim dir (a unit vector). */
export function muzzleFrom(m, dir) {
  const a = toWorld(m, mouthPoint());
  const L = PIPE.length;
  return [a[0] + dir[0] * L, a[1] + dir[1] * L, a[2] + dir[2] * L];
}
/** The dart its rig file gives (or a plain one). */
export const dartMunition = () => gearMunition('dart') ?? { id: 'dart', kind: 'arrow', calibre: 0.011, mass: 0.0015, v0: 50, drag: { cd: 0.9, area: 0.000095 }, tip: { effect: 'none' } };

/** Has h seen m or is he on his guard (ai/perception.js awareness, the alarm, a fight)? */
export function aware(h, m, now = 0) {
  if (!h || h.dead) return true;
  if (h.alerted || h.alarm || h.alert || h.fear || h.panic) return true;
  if (['investigate', 'attack', 'lure', 'stalk', 'flee', 'fight', 'combat'].includes(h.state)) return true;
  if (h.target && h.target === m) return true;
  const a = h.aware?.get?.(m);
  if (a && (a.level ?? a) >= 1) return true;
  return false;
}
/**
 * The ninja's choice at a man d m off: 'blowpipe' when he has learnt it and has darts, the man does not know he is
 * there (or is asleep already: no second dart) and he is from 6 m to the pipe's range; else null (the shuriken,
 * the blade).
 */
export function prefersBlowpipe(m, h, d, now = 0) {
  if (!m || !h || h.dead || h.asleep) return false;
  if (!(m.dartsLeft > 0)) return false;
  if (!(d >= 6 && d <= PIPE.range)) return false;
  if ((h.darted ?? -Infinity) > now - 6) return false; // (one dart on its way into him already: let it take)
  return !aware(h, m, now);
}
