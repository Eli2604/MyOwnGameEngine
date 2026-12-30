import * as THREE from 'three';
import RULES from '../files/rules/handReach.json' with { type: 'json' };
import { hingeIK, limitEnd, jointLimits, jointAngle } from './jointLimits.js';
import { solveLimb } from './animAdjust.js';
import { closeRanges } from './groundIK.js';

/**
 * Hands that reach what they touch (AAA-23 stage 2, WP-ANIM2; docs/engine/editor/animation-editor.md#hands-on-what-they-touch).
 * The contact hook: an action puts a contact on the one doing it, per hand (e.handTouch { L, R }: p, a world point of
 * the surface; n, its normal; kind, a kind of the rules'; until, set by sim/handContacts.js: a bar top as he leans on
 * it, a door's face at its handle as he pushes it open, a rail's top, a wall, a ladder's rung), his owner hands it to
 * his figure (fig.handTouch, render/enemies.js) and this puts that hand's palm on the point:
 *
 *   - the hand turned with its palm against the surface (palm to −n) and its fingers the kind's way (in his frame,
 *     laid on the surface), the wrist kept within its range (operator/jointLimits.js limitEnd: the rig's
 *     joint.wristSwing, joint.wristTwist);
 *   - the wrist put where that palm lands on the point (the palm's middle palm.along from the wrist along the fingers,
 *     palm.off off the hand's bone), the arm bent onto it by two-bone IK from the clip's arm (animAdjust.js solveLimb:
 *     the least turn, the elbow where the clip bends it, leant back, down and out a little: elbowBias), bent past the
 *     elbow's range (the rig's ragdoll hinge): about its own hinge within it (jointLimits.js hingeIK); passes times,
 *     the palm's point again from where the wrist's range left the hand;
 *   - the chest turned a little towards it (shoulderShare of the way the hand goes, more where the arm does not reach:
 *     reachFrac of its length; at most shoulderMax rad);
 *   - eased on over the kind's `in` s and off over its `out` (smoothstep: no jump either way), following a moving
 *     contact with a time constant of `follow` s; the fingers closed round a rail (the kind's hand: fig.ikHand).
 *
 * Only for a figure his owner marks near (fig.motionNear; fig.handNear: only his hands, a ship's crew near the eye,
 * render/frigateCrew.js), on a close rung of the people's ladder (handsOnRung: fig.rung up to the rules' lod.maxRung,
 * not a Graphics setting or the tier: far off the clip plays as it is, WP-REACH), with no other IK on his arms (an IK pose but one marked handsFree: feet only, a ladder's
 * rungs; a wall move, a vault), not in the rules'
 * skipClips. The numbers: src/files/rules/handReach.json.
 *
 *   handReach(fig, dt)           OperatorFigure.update's hook (after an IK pose's turn: rig.js); → whether it bent him.
 *                                Its state on fig.handReach: { L, R: { w, kind, p, n, reach (m the palm is off) } }
 *   palmPoint(fig, s, out)       the palm's middle of hand s now (world)
 *   handsOnRung(fig, R?)         whether his rung lets his hands reach (lod.maxRung)
 */

export const HAND_REACH_RULES = RULES;
const SIDES = ['L', 'R'];
const BASE_OF = (n) => (n ? n.replace(/_[uks]$/, '') : n);
const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _S = new THREE.Vector3(), _E = new THREE.Vector3(), _H = new THREE.Vector3();
const _T = new THREE.Vector3(), _pole = new THREE.Vector3(), _fw = new THREE.Vector3(), _out = new THREE.Vector3(), _f = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _qt = new THREE.Quaternion(), _qg = new THREE.Quaternion();
const _m = new THREE.Matrix4();

const smooth = (w) => w * w * (3 - 2 * w);

/**
 * Whether his rung of the people's ladder lets his hands reach (render/people.js RUNG: 0 close, 1 near, 2 figure,
 * 3 crowd; operator/rig.js ladderStep keeps it on him as fig.rung): up to the tier's last close rung (WP-HANDLOD, the
 * user's answer 702: groundIK.json lod.close people by render/quality.js figureLadder.close, the feet's own), else the
 * rules' lod.maxRung (lod.byTier false: that alone). None yet: on his low meshes (fig.detail false) the figure rung, else
 * close. (WP-REACH, WP-HANDLOD: by the rung, never a Graphics setting.)
 */
export function handsOnRung(f, R = RULES) {
  if (!R.enabled) return false;
  if (!R.lod) return true;
  const rung = f.rung ?? (f.detail === false ? 2 : 0);
  const last = (R.lod.byTier === false ? null : closeRanges()?.people) ?? R.lod.maxRung;
  return rung <= last;
}

/** Whether his hands may reach now (the rules; his owner's near mark; his rung; no other IK on his arms; not a skipped clip). */
function wants(f, R) {
  if (!(f.motionNear || f.handNear) || !handsOnRung(f, R)) return false;
  // (an IK pose that leaves his hands free (his feet on a ladder's rungs, AAA-23 stage 4) does not stop them)
  if ((f.ikPose && !f.ikPose.handsFree) || f.pkFit || f.wallFit || f.sampling || f.gone) return false;
  return !R.skipClips?.includes(BASE_OF(f.shown));
}

/** The palm's middle in the hand's frame (his left hand's palm is its bone's −x, the right's +x; the fingers down its −y). */
function palmLocal(s, R, out = new THREE.Vector3()) {
  return out.set((s === 'L' ? -1 : 1) * R.palm.off, -R.palm.along, 0);
}
/** The palm's middle of hand s now (world). */
export function palmPoint(f, s, out = new THREE.Vector3(), R = RULES) {
  return f.bones['hand' + s].localToWorld(palmLocal(s, R, out));
}

/** A bone's world turn set (its parent's as it is). */
function setWorldQ(b, q) {
  b.parent.getWorldQuaternion(_q2).invert();
  b.quaternion.copy(_q2.multiply(q));
  b.updateMatrixWorld(true);
}
/** A bone turned by a world rotation q, undone at his next update with the figure's other bends (fig.bent). */
function turnBy(f, b, q) {
  b.parent.getWorldQuaternion(_q2);
  const ql = _q2.clone().invert().multiply(q).multiply(_q2);
  b.quaternion.premultiply(ql);
  (f.bent ??= []).push([b, ql.invert()]);
  b.updateMatrixWorld(true);
}
/** Is his elbow bent out of its range (the rig's ragdoll hinge)? */
function elbowOut(B, s) {
  const H = jointLimits().elbow[s];
  if (!H) return false;
  const j = jointAngle(B['upperArm' + s].getWorldQuaternion(_q), B['foreArm' + s].getWorldQuaternion(_q2), H.axis);
  return j.twist > H.upper + 1e-3 || j.twist < H.lower - 1e-3;
}

/**
 * The hand's world turn for a contact: its palm to −n, its fingers the kind's way (in his frame), laid on the surface.
 * (his left hand: bone +x = −palm, +y = −fingers; the right: +x = palm)
 */
function handTurn(f, s, n, K, out) {
  f.group.getWorldQuaternion(_qg);
  const fx = K.fingers?.[0] ?? 0;
  _f.set(s === 'L' ? fx : -fx, K.fingers?.[1] ?? 0, K.fingers?.[2] ?? 1).applyQuaternion(_qg);
  _f.addScaledVector(n, -_f.dot(n));
  if (_f.lengthSq() < 1e-6) _f.set(0, 0, 1).applyQuaternion(_qg).addScaledVector(n, -n.z);
  _f.normalize();
  const k = s === 'L' ? -1 : 1;
  const X = _v.copy(n).multiplyScalar(-k).normalize(); // (+x: the palm's way × k; the palm to −n)
  const Y = _v2.copy(_f).negate();
  const Z = _out.crossVectors(X, Y);
  _m.makeBasis(X, Y, Z);
  return out.setFromRotationMatrix(_m);
}

function newSide() {
  return { w: 0, kind: null, weight: 1, p: new THREE.Vector3(), n: new THREE.Vector3(0, 1, 0), reach: 0, fresh: true };
}

/**
 * His hands on what they touch (OperatorFigure.update, after his pose is laid over the clip). Returns whether his pose
 * was changed.
 */
export function handReach(f, dt, rules = RULES) {
  const R = rules;
  if (!f?.bones?.handL || !R?.kinds) return false;
  const T = f.handTouch;
  if (!T && !f.handReach) return false;
  const S = (f.handReach ??= { L: newSide(), R: newSide() });
  const on = wants(f, R);
  let any = false;
  for (const s of SIDES) {
    const F = S[s];
    const c = on ? T?.[s] : null;
    const K = c ? R.kinds[c.kind] : null;
    const live = !!(c?.p && K);
    if (live) {
      _v.set(c.p[0], c.p[1], c.p[2]);
      _v2.set(c.n?.[0] ?? 0, c.n?.[1] ?? 1, c.n?.[2] ?? 0).normalize();
      // (from where it was: a contact newly taken is where it is said; a moving one followed)
      const kf = F.w <= 0 || F.fresh || F.kind !== c.kind ? 1 : 1 - Math.exp(-dt / Math.max(1e-3, R.follow));
      F.p.lerp(_v, kf);
      F.n.lerp(_v2, kf).normalize();
      F.kind = c.kind;
      F.weight = Math.max(0, Math.min(1, c.w ?? K.w ?? 1));
      F.fresh = false;
    }
    const KK = R.kinds[F.kind] ?? {};
    F.w = live ? Math.min(1, F.w + dt / Math.max(1e-3, KK.in ?? 0.3)) : Math.max(0, F.w - dt / Math.max(1e-3, KK.out ?? 0.3));
    if (F.w <= 0) {
      F.fresh = true;
      F.reach = 0;
    } else any = true;
  }
  if (!any) return false;
  const B = f.bones;
  f.group.updateMatrixWorld(true);
  const scale = f.group.getWorldScale(_v).x || 1;
  f.group.getWorldQuaternion(_qg);
  _fw.set(0, 0, 1).applyQuaternion(_qg);
  // the chest turned a little towards the hands' points (more where an arm does not reach)
  if (B.chest) {
    for (const s of SIDES) {
      const F = S[s];
      if (F.w <= 0) continue;
      const W = smooth(F.w) * F.weight;
      const up = B['upperArm' + s], lo = B['foreArm' + s], hand = B['hand' + s];
      up.getWorldPosition(_S);
      hand.getWorldPosition(_H);
      const arm = _S.distanceTo(lo.getWorldPosition(_E)) + _E.distanceTo(_H);
      const d = _T.subVectors(F.p, _S);
      const excess = Math.max(0, d.length() - arm * R.reachFrac);
      const move = _v.subVectors(F.p, _H).multiplyScalar(R.shoulderShare).addScaledVector(d.normalize(), excess).multiplyScalar(W);
      if (move.lengthSq() < 1e-10) continue;
      const C = B.chest.getWorldPosition(_v2);
      const a = _E.subVectors(_S, C);
      const r = a.length();
      if (r < 1e-4) continue;
      _out.copy(a).add(move);
      _q.setFromUnitVectors(a.normalize(), _out.normalize());
      const ang = 2 * Math.acos(Math.min(1, Math.abs(_q.w)));
      if (ang > R.shoulderMax) _q.slerpQuaternions(_qt.identity(), _q.clone(), R.shoulderMax / ang);
      turnBy(f, B.chest, _q);
    }
  }
  // each arm onto its point, the palm on it
  const pl = new THREE.Vector3();
  for (const s of SIDES) {
    const F = S[s];
    if (F.w <= 0) continue;
    const K = R.kinds[F.kind] ?? {};
    const W = smooth(F.w) * F.weight;
    const up = B['upperArm' + s], lo = B['foreArm' + s], hand = B['hand' + s];
    f.keepBone?.(up);
    f.keepBone?.(lo);
    f.keepBone?.(hand);
    hand.getWorldPosition(_H);
    hand.getWorldQuaternion(_qc);
    up.getWorldPosition(_S);
    lo.getWorldPosition(_E);
    // (the elbow's way: the clip's, leant back, down and out a little (a straight arm's: that way))
    _T.subVectors(_H, _S).normalize();
    _out.set(s === 'L' ? 1 : -1, 0, 0).applyQuaternion(_qg);
    _pole.subVectors(_E, _S).addScaledVector(_T, -_E.clone().sub(_S).dot(_T));
    _pole.addScaledVector(_fw, -R.elbowBias.back * 0.05 * scale).addScaledVector(UP, -R.elbowBias.down * 0.05 * scale).addScaledVector(_out, R.elbowBias.out * 0.05 * scale);
    // (the hand's turn: from the clip's towards the palm on the surface)
    handTurn(f, s, F.n, K, _qt);
    const q = _qc.clone().slerp(_qt, W);
    palmLocal(s, R, pl);
    for (let pass = 0; pass < Math.max(1, R.passes); pass++) {
      // (the wrist where the palm, so turned, lands on the point; weighed in from the clip's)
      _v.copy(pl).multiplyScalar(scale).applyQuaternion(q);
      _T.subVectors(F.p, _v).sub(_H).multiplyScalar(W).add(_H);
      solveLimb(up, lo, hand, _T, _pole);
      if (elbowOut(B, s)) hingeIK(B, s, 'arm', _T, _pole);
      setWorldQ(hand, q);
      limitEnd(B, s, 'arm');
      hand.getWorldQuaternion(q);
      F.reach = palmPoint(f, s, _v, R).distanceTo(F.p);
      // (again from where the wrist's range left the hand: every frame alike, on or easing, so nothing steps as it gets there)
      if (F.reach < 5e-4 * scale) break;
    }
    if (K.hand && W > 0.5) (f.ikHand ??= {})[s] = K.hand;
  }
  return true;
}
