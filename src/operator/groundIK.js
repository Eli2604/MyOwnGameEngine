import * as THREE from 'three';
import RULES from '../files/rules/groundIK.json' with { type: 'json' };
import { LIVE } from '../render/quality.js';
import { groundAt } from '../sim/ground.js';
import { rigOf } from '../rig/rigFiles.js';
import { hingeIK, limitEnd, jointLimits } from './jointLimits.js';
import { solveLimb } from './animAdjust.js';

/**
 * Full-body IK on uneven ground (AAA-23 stage 1, WP-ANIM1; docs/engine/editor/animation-editor.md#feet-on-uneven-ground).
 * The clips are made on a level floor through his root; where the ground under a foot is higher or lower than that,
 * or sloped, this puts the foot on it:
 *
 *   - a probe per foot (groundProbeOf: sim/ground.js groundAt with its normal; the terrain's columns smoothed into the
 *     plane through their tops, a structure's floor (a step, a kerb, a stair's tread) level);
 *   - the sole (the human rig's ground.contacts sole point, public/examples/rigs/human.rig.json) kept as far over the
 *     ground along its normal as the clip has it over the level floor, the foot turned to the ground while it is down
 *     (fully within alignFull m of its rest height, not at all past alignNone: a stride's swing keeps the clip's) and
 *     back within the ankle's range (operator/jointLimits.js limitEnd: the rig's joint.ankle, joint.ankleRoll);
 *   - the hips lowered by as much as the lower foot needs (up to maxDrop; raised at most maxRise), a lifted foot's
 *     need left out as it lifts (hipLiftFrom … hipLiftTo), each leg bent onto its target by two-bone IK (animAdjust.js
 *     solveLimb: the least turn from the clip's leg, so nothing pops as it eases in), the knee towards where the clip
 *     bends it leant forward; bent past the knee's range (the rig's ragdoll hinge), about its own hinge within it
 *     (jointLimits.js hingeIK);
 *   - the upper body balanced: the pelvis rolled towards the lower foot (rollShare of the feet's difference across
 *     the hips, both feet down) with the spine turned back upright, the back leant into a slope ahead (leanShare).
 *
 * It runs after the mixer, the matching and A10's foot locking (operator/motionMatch.js FootLock: a locked foot is
 * held where it came down in x and z; this sets its height and turn on the ground there, so the two agree), eased on
 * and off over `blend` s and following the ground with a time constant of `follow` s. Only at the close rungs of
 * detail (WP-ANIM3, round 295: fig.lodRung, his owner's level of detail, 0 the nearest: render/enemies.js, the player's
 * 0; one with none, near if his owner marks him fig.motionNear; fitted at the rules' lod.people and nearer, feetFitAt:
 * not a Graphics switch; how far by the tier: WP-HANDLOD, render/quality.js figureLadder.close, the rules' lod.close), with a ground probe
 * (fig.groundProbe), while he plays one of the rules' clips and no other IK has his legs
 * (an IK pose: a rider, a climber, the crew on a heeling deck; a vault; a wall move). The numbers:
 * src/files/rules/groundIK.json.
 *
 *   groundFit(fig, dt)          operator/rig.js OperatorFigure.update's hook (after motion.feet)
 *   groundProbeOf(world)        (x, z, from, depth) → { y, n: [x, y, z], kind } | null, one per world
 *   feetFitAt(rung, family)     whether feet are fitted at a level of detail (family: people, beasts, parted; rung 0 the
 *                               nearest, true 0, false or null none; WP-ANIM3): people up to the tier's last rung, the
 *                               animals up to the rules' lod (their rung, where no distance is known)
 *   feetFitWithin(dist, family) whether an animal's feet are fitted at a distance (m; beasts, parted): within the tier's
 *                               close range (WP-HANDLOD)
 *   closeRanges(rules, live)    the tier's close ranges: { people (the last rung), beasts, parted (m) } (WP-HANDLOD: the
 *                               tier's figureLadder.close step, render/quality.js; the rules' lod.close[step])
 *
 * No Graphics switch (WP-HANDLOD, the user's answer 701: the Feet and hands setting removed; an old save's is dropped):
 * the feet and the hands (operator/handReach.js handsOnRung) go by the rung alone, as the head does; how far the close
 * rungs reach is the tier's (the user's answer 702: ultra and high farther, low and lowest nearer; medium today's).
 */

export const GROUND_IK_RULES = RULES;
/**
 * The tier's close ranges (WP-HANDLOD, the user's answer 702): the step of render/quality.js figureLadder.close (LIVE: the
 * tier's; none: the rules' lod.close.default) read in the rules' lod.close: { people: the last rung of the people's ladder
 * fitted (0 close .. 3 crowd), beasts, parted: m within which an animal's feet and paws are }. null: no table (the rules'
 * lod alone).
 */
export function closeRanges(rules = RULES, live = LIVE) {
  const C = rules.lod?.close;
  if (!C) return null;
  const s = Math.max(0, Math.min(4, Math.round(live?.figureLadder?.close ?? C.default ?? 2)));
  return C[String(s)] ?? null;
}
/**
 * Whether the feet are fitted at a level of detail (WP-ANIM3, round 295; the user: on at the close rungs, where it is
 * seen and the machine has the budget, off at the far ones, where nobody notices): rung (0 the nearest; true 0; false,
 * null or undefined: none) at or nearer than the last rung: people the tier's (closeRanges, WP-HANDLOD), else the rules'
 * lod[family] (people, beasts, parted; none there: never).
 */
export function feetFitAt(rung, family, rules = RULES, live = LIVE) {
  if (!rules.enabled || rung == null || rung === false) return false;
  const last = (family === 'people' ? closeRanges(rules, live)?.people : null) ?? rules.lod?.[family];
  return last != null && (rung === true ? 0 : rung) <= last;
}
/**
 * Whether an animal's feet or paws are fitted at dist m from the eye (WP-HANDLOD: beasts, parted; within the tier's close
 * range, closeRanges; no table: never, its rung then decides).
 */
export function feetFitWithin(dist, family, rules = RULES, live = LIVE) {
  if (!rules.enabled || !Number.isFinite(dist)) return false;
  const m = closeRanges(rules, live)?.[family];
  return Number.isFinite(m) && dist < m;
}

/* ---------------------------------------------------------------- the ground under a foot */
const UPA = Object.freeze([0, 1, 0]);
const PROBES = new WeakMap();
/**
 * The ground probe of a world: (x, z, from, depth) → { y, n, kind } (n: the ground's normal, [x, y, z]) or null.
 * The terrain ('ground' kind) is read as the plane through its column's top at the column's middle, along the normal
 * of its neighbours (probe.smoothTerrain: so a foot on a slope of voxels stands on the slope, not on a column's
 * corner); a floor of a structure (a step, a kerb, a stair, a deck) is level (probe.structureFlat).
 */
export function groundProbeOf(w, rules = RULES) {
  if (!w?.mat) return null;
  let p = PROBES.get(w);
  if (p) return p;
  const P = rules.probe ?? {};
  p = (x, z, from, depth) => {
    const g = groundAt(w, x, z, { from, depth, normal: true });
    if (!g) return null;
    let y = g.y, n = g.normal ?? UPA;
    if (g.kind === 'ground' && P.smoothTerrain !== false && n[1] > 0.2) {
      const h = w.h, cx = (Math.floor(x / h) + 0.5) * h, cz = (Math.floor(z / h) + 0.5) * h;
      y -= (n[0] * (x - cx) + n[2] * (z - cz)) / n[1];
    } else if (g.kind !== 'ground' && P.structureFlat !== false) n = UPA;
    return { y, n, kind: g.kind };
  };
  PROBES.set(w, p);
  return p;
}

/* ---------------------------------------------------------------- a person's feet */
const SIDES = ['L', 'R'];
const BASE_OF = (n) => (n ? n.replace(/_[uks]$/, '') : n);
const smooth01 = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a || 1e-6)));
  return t * t * (3 - 2 * t);
};
let SOLE = null;
/** The sole's point in the foot's frame (the human rig's ground.contacts soleL.at). */
function soleAt() {
  if (SOLE) return SOLE;
  let at = [0, -0.07, 0.04];
  try {
    at = rigOf('human')?.ground?.contacts?.soleL?.at ?? at;
  } catch {
    // (no rig files: the defaults)
  }
  return (SOLE = new THREE.Vector3(...at));
}

/** Whether his feet are put on the ground now. */
function wants(f, R) {
  if (!f.groundProbe || !feetFitAt(f.lodRung ?? (f.motionNear ? 0 : null), 'people')) return false;
  if (f.ikPose || f.pkFit || f.wallFit || f.sampling || f.gone) return false;
  if (!R.clips.includes(BASE_OF(f.shown))) return false;
  // (upright only: aboard a pitching helicopter, afloat in a gravity zone, his group turned: none)
  const e = f.group.matrixWorld.elements, k = Math.hypot(e[4], e[5], e[6]) || 1;
  return e[5] / k > 0.995;
}

function newState() {
  const side = () => ({ o: 0, n: new THREE.Vector3(0, 1, 0), last: null, t: 0, A: new THREE.Vector3(), Q: new THREE.Quaternion(), sole: new THREE.Vector3(), c: 0, P0: new THREE.Vector3(), qn: new THREE.Quaternion(), pole: new THREE.Vector3(), lift: 0 });
  return { w: 0, on: false, fresh: true, dh: 0, roll: 0, lean: 0, L: side(), R: side(), stats: { probes: 0, frames: 0 } };
}

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _S = new THREE.Vector3(), _K = new THREE.Vector3(), _T = new THREE.Vector3();
const _fwd = new THREE.Vector3(), _side = new THREE.Vector3(), _n = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _ID = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

/** The probe under a foot, kept while the foot stays within reprobe m of where it was asked (a planted foot). */
function probeFoot(S, f, F, x, z, from, depth, near) {
  const L = F.last;
  if (L && Math.abs(L.x - x) < near && Math.abs(L.z - z) < near && Math.abs(L.from - from) < 0.25) return L.hit;
  const hit = f.groundProbe(x, z, from, depth);
  S.stats.probes++;
  F.last = { x, z, from, hit };
  return hit;
}

/** A bone turned by a world rotation q (undone next update with the figure's other bends: fig.bent). */
function turnBy(f, b, q) {
  b.parent.getWorldQuaternion(_q2);
  const ql = _q2.clone().invert().multiply(q).multiply(_q2);
  b.quaternion.premultiply(ql);
  (f.bent ??= []).push([b, ql.invert()]);
  b.updateMatrixWorld(true);
}
/** Is his knee bent past its range (the rig's ragdoll hinge: operator/jointLimits.js)? */
function kneeOver(B, s) {
  const H = jointLimits().knee[s];
  if (!H) return false;
  const th = B['thigh' + s], sh = B['shin' + s], ft = B['foot' + s];
  const rest = sh.position.angleTo(ft.position);
  th.getWorldPosition(_v);
  sh.getWorldPosition(_v2);
  ft.getWorldPosition(_K);
  return _v2.clone().sub(_v).angleTo(_K.sub(_v2)) > rest + H.upper;
}
/** A bone's world turn set (its parent's as it is). */
function setWorldQ(b, q) {
  b.parent.getWorldQuaternion(_q2).invert();
  b.quaternion.copy(_q2.multiply(q));
  b.updateMatrixWorld(true);
}

/**
 * His feet on the ground under them (OperatorFigure.update, after the foot locking). Returns whether his pose was
 * changed. Its state and readings on fig.groundIK: w (how far on), dh (the hips' drop, m), roll, lean (rad), and per
 * side L, R: o (the ground's height over his level floor there), t (the ankle's move up), lift; stats { probes, frames }.
 */
export function groundFit(f, dt, rules = RULES) {
  const R = rules.human;
  if (!f?.bones || !R) return false;
  const S = (f.groundIK ??= newState());
  f.group.updateMatrixWorld(true);
  const on = wants(f, R);
  S.on = on;
  if (!on && S.w <= 0) {
    S.fresh = true;
    return false;
  }
  S.w = on ? Math.min(1, S.w + dt / Math.max(1e-3, R.blend)) : Math.max(0, S.w - dt / Math.max(1e-3, R.blend));
  const W = S.w * S.w * (3 - 2 * S.w);
  const kf = S.fresh ? 1 : 1 - Math.exp(-dt / Math.max(1e-3, R.follow));
  S.fresh = false;
  S.stats.frames++;
  const B = f.bones, g = f.group;
  const e = g.matrixWorld.elements;
  const k = Math.hypot(e[0], e[1], e[2]) || 1;
  const rootY = e[13];
  _fwd.set(e[8], 0, e[10]).normalize();
  if (_fwd.lengthSq() < 0.5) _fwd.set(0, 0, 1);
  const at = soleAt();
  const c0 = (R.ankleHeight + at.y) * k;
  // the clip's feet, the ground under each, the move each ankle needs
  for (const s of SIDES) {
    const F = S[s];
    const thigh = B['thigh' + s], shin = B['shin' + s], foot = B['foot' + s];
    foot.getWorldPosition(F.A);
    foot.getWorldQuaternion(F.Q);
    foot.localToWorld(F.sole.copy(at));
    F.c = F.sole.y - rootY;
    // (a foot A10's lock holds (operator/motionMatch.js FootLock) is where it came down, at the height his level floor
    // had then: it is down, its sole at its rest height over the ground here, as its lock is weighed in)
    const lw0 = f.motion?.lock?.feet?.[s]?.w ?? 0, lw = lw0 * lw0 * (3 - 2 * lw0);
    if (lw > 0) F.c += (c0 - F.c) * lw;
    let o = 0;
    _n.set(0, 1, 0);
    if (on) {
      const hit = probeFoot(S, f, F, F.sole.x, F.sole.z, Math.max(rootY, F.sole.y) + R.probeUp * k, (R.probeUp + R.maxStep) * k + 0.2, R.reprobe * k);
      if (hit && Math.abs(hit.y - rootY) <= R.maxStep * k) {
        o = hit.y - rootY;
        _n.fromArray(hit.n);
      }
    }
    // (off: the ground kept as it was last seen, its weight eased out)
    if (on) {
      F.o += (o - F.o) * kf;
      F.n.lerp(_n, kf).normalize();
    }
    F.lift = (F.c - c0) / k;
    // (the foot turned to the ground as it is down, weighed in: its turn over the level floor kept; a locked one's sole
    // flat on the ground, whatever turn its leg gives it as the body goes on over it)
    const aw = (1 - smooth01(R.alignFull, R.alignNone, F.lift)) * W;
    F.qn.setFromUnitVectors(UP, F.n);
    if (lw > 0) F.qn.slerp(_q.setFromUnitVectors(_v.set(0, 1, 0).applyQuaternion(F.Q), F.n), lw);
    F.qn.slerpQuaternions(_ID, F.qn.clone(), aw);
    // (the sole kept as far over the ground, along its normal, as the clip has it over the level floor)
    F.P0.set(F.sole.x, rootY + F.o, F.sole.z);
    _v.subVectors(F.sole, F.A).applyQuaternion(F.qn).add(F.A).sub(F.P0);
    F.t = ((F.c - _v.dot(F.n)) / Math.max(0.2, F.n.y)) * W;
    // (the knee's way: the clip's, leant forward (a straight leg's: forward; no flip as it straightens))
    thigh.getWorldPosition(_S);
    shin.getWorldPosition(_K);
    _v2.subVectors(F.A, _S).normalize();
    F.pole.subVectors(_K, _S);
    F.pole.addScaledVector(_v2, -F.pole.dot(_v2)).addScaledVector(_fwd, 0.03 * k).normalize();
  }
  // the hips: down by as much as the lower foot needs (a lifted foot's need left out as it lifts)
  const L = S.L, Rr = S.R;
  const tmax = Math.max(L.t, Rr.t);
  let dh = Infinity;
  for (const F of [L, Rr]) {
    const wt = 1 - smooth01(R.hipLiftFrom, R.hipLiftTo, F.lift);
    dh = Math.min(dh, tmax + (F.t - tmax) * wt);
  }
  dh = Math.max(-R.maxDrop * k, Math.min(R.maxRise * k, dh));
  S.dh = dh;
  if (Math.abs(dh) > 1e-5) {
    f.ikHips ??= B.hips.position.clone();
    B.hips.getWorldPosition(_v);
    _v.y += dh;
    B.hips.position.copy(B.hips.parent.worldToLocal(_v));
    B.hips.updateMatrixWorld(true);
  }
  // the upper body over the feet: the pelvis rolled to the lower foot (both down), the spine back upright; leant into a slope ahead
  const both = (1 - smooth01(R.hipLiftFrom, R.hipLiftTo, L.lift)) * (1 - smooth01(R.hipLiftFrom, R.hipLiftTo, Rr.lift));
  const width = B.thighL.getWorldPosition(_v).distanceTo(B.thighR.getWorldPosition(_v2)) || 0.2 * k;
  const roll = Math.max(-R.rollMax, Math.min(R.rollMax, Math.atan2(L.t - Rr.t, width) * R.rollShare)) * both;
  S.roll = roll;
  if (Math.abs(roll) > 1e-4) {
    turnBy(f, B.hips, _q.setFromAxisAngle(_fwd, roll));
    if (B.spine) turnBy(f, B.spine, _q.setFromAxisAngle(_fwd, -roll));
  }
  _n.copy(L.n).add(Rr.n).normalize();
  const ahead = -_n.dot(_fwd) / Math.max(0.2, _n.y);
  const lean = Math.max(-R.leanMax, Math.min(R.leanMax, Math.atan(ahead) * R.leanShare)) * W;
  S.lean = lean;
  if (Math.abs(lean) > 1e-4 && B.spine && B.chest) {
    _side.crossVectors(UP, _fwd).normalize(); // (his left: a turn about it by + takes his chest forward)
    turnBy(f, B.spine, _q.setFromAxisAngle(_side, lean * 0.45));
    turnBy(f, B.chest, _q.setFromAxisAngle(_side, lean * 0.55));
  }
  // each leg onto its target (the hinge's range the rig's), the foot turned to the ground within the ankle's
  for (const s of SIDES) {
    const F = S[s];
    const thigh = B['thigh' + s], shin = B['shin' + s], foot = B['foot' + s];
    f.keepBone?.(thigh);
    f.keepBone?.(shin);
    f.keepBone?.(foot);
    _T.copy(F.A);
    _T.y += F.t;
    _q.multiplyQuaternions(F.qn, F.Q);
    for (let pass = 0; pass < Math.max(1, R.passes); pass++) {
      // (the least turn from the clip's leg, its knee where the clip bends it: nothing pops as it eases in; bent past
      // the knee's range (a foot drawn up close): about its own hinge within it, jointLimits.js)
      solveLimb(thigh, shin, foot, _T, F.pole);
      if (kneeOver(B, s)) hingeIK(B, s, 'leg', _T, F.pole);
      setWorldQ(foot, _q);
      limitEnd(B, s, 'leg');
      // (the sole where it should be over the ground: what the ankle's range left over, again; on fully only)
      if (W < 1) break;
      foot.localToWorld(_v.copy(at));
      const err = F.c - _v.sub(F.P0).dot(F.n);
      if (Math.abs(err) < 5e-4 * k) break;
      _T.y += err / Math.max(0.2, F.n.y);
    }
  }
  return true;
}
