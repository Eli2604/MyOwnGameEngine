/**
 * The bow on the figure (FEAT-216; its numbers from the bow's rig file through ai/archery.js): carried on his back,
 * taken into the left hand by the bowTake clip, held on the aim through the bowDraw clip. Its limbs are one bent tube
 * (one draw), the string a cord from tip to tip through the nock (operator/drawnString.js, the crossbow's too, in the
 * library's rope), and the nocked arrow a shaft with its head:
 *
 *   on his back      flat across it, the upper tip over his left shoulder (the chest's bone)
 *   in the left hand from the moment the hand closes on it in bowTake (TAKE_GRAB) through bowDraw, and BOW.stowAfter s
 *                    after; then put back on his back by the bowStow clip (the take backwards: the hand over his left
 *                    shoulder, letting go of it there; WP-ARMS2), which this plays itself when the time is up and he is
 *                    not busy with another clip of his own (a moving or busy man keeps it in his hand until he is free
 *                    to play it, WP-BOW3: it never glides onto his back on the move; only a figure with no bowStow clip
 *                    has it eased back over a quarter second)
 *   in the fist      its grip where the left fist's grip point is, along the fist's way through it (the knife's,
 *                    mirrored): the handle in the fist always; on the aim the hand (not the bow) turned so the bow is
 *                    upright with its back to the target, within the wrist's limits (operator/heldItems.js clampWrist),
 *                    the fingers closed round its grip (its rig file's grip.radius: operator/figureDetail.js handPoseOf)
 *   on the aim       raised (bowPhase raise): its limbs upright, its back towards the target (his figure's +z)
 *   the string       on the draw hand's fingers (the right hand's grip point) from the arrow on the string to the loose:
 *                    the nock where the hand is, to the millimetre; the limbs bent by how far it is drawn past the
 *                    brace (BOW.bend at the full draw, BOW.length); at the loose it snaps back and quivers out. The
 *                    draw hand a fist hooked on it (drawHandPose: the human rig's pose bowString at the bow's
 *                    draw.handRung or closer, a plain fist further; WP-BOW3)
 *   the arrow        from the quiver in the string hand, then on the string along the aim (from the nock to the bow's
 *                    grip); gone at the loose (the act's arrow flies from the nock: sim/acts.js shootBow)
 *
 *   makeBow(o)       the bow's group (o: { wood, leather, steel, string: materials (the string's: mat('rope')), grip: { p, q } its frame in the left hand,
 *                    back: { p, q } on the chest bone, handR: the right hand's grip point from its wrist, where the
 *                    fingers hook the string }); userData.bow its state
 *   bowStep(fig, dt) each frame after the clip and the kit (OperatorFigure.update): where it is, the string, the limbs
 *   bowNock(fig)     the string's nock in the world (a Vector3) or null
 *   fistAxis(fig)    the left fist's way through its grip in the world (a unit Vector3): the handle's way when it is in it
 *   wearQuiver(fig)  the quiver (the 📦 library's kit/tools/quiver) at his right hip, on the hips' bone, its mouth where
 *                    the string hand takes an arrow from it (the bow's rig file's carry.quiver, quiverUp); loaded when
 *                    it is not yet: → the quiver's group (filled when its file is in)
 */
import * as THREE from 'three';
import { BOW, CARRY, bowTimes, bowPhase, TAKE_GRAB } from '../ai/archery.js';
import { mat } from '../render/materials.js';
import { makeCords, setCords, quiver } from './drawnString.js';
import { clampWrist } from './heldItems.js';
import { objectModel, objectFileReady, loadObjectFiles } from '../render/objectFiles.js';

const SEG = 16, SIDES = 6, HALF = 0.74;

/** The quiver's library object. */
export const QUIVER_ID = 'kit/tools/quiver';
/** Other clips that shoot it (its string not drawn by them): the horse archer's. */
const HELD_CLIPS = /^horseBow/;
const sm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** The limbs' curve at bend k (0 braced .. 1 at full draw): the tips back towards him and a little closer together. */
function limbCurve(k) {
  return { c: BOW.brace + BOW.bend * k, tip: HALF * (1 - 0.05 * k) };
}
function setLimbs(S, k) {
  const { c, tip } = limbCurve(k);
  const P = S.limbs.geometry.attributes.position;
  let n = 0;
  for (let i = 0; i <= SEG; i++) {
    const t = -1 + (2 * i) / SEG;
    const x = -c * t * t, y = tip * t;
    // (the ring across the curve: its normal in the bow's plane, and z)
    const tx = -2 * c * t, ty = tip, l = Math.hypot(tx, ty);
    const nx = ty / l, ny = -tx / l;
    const r = 0.011 - 0.005 * Math.abs(t);
    for (let j = 0; j < SIDES; j++) {
      const a = (j / SIDES) * Math.PI * 2, ca = Math.cos(a) * r, sa = Math.sin(a) * r;
      P.setXYZ(n++, x + nx * ca, y + ny * ca, sa);
    }
  }
  P.needsUpdate = true;
  S.limbs.geometry.computeVertexNormals();
  S.limbs.geometry.computeBoundingSphere();
  S.k = k;
  S.c = c;
  S.tip = tip;
}

/** The bow's group: limbs, grip, string, the arrow (hidden). */
export function makeBow(o) {
  const g = new THREE.Group();
  g.userData.kind = 'bow';
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEG + 1) * SIDES * 3), 3));
  const idx = [];
  for (let i = 0; i < SEG; i++)
    for (let j = 0; j < SIDES; j++) {
      const a = i * SIDES + j, b = i * SIDES + ((j + 1) % SIDES), c = a + SIDES, d = b + SIDES;
      idx.push(a, c, b, b, c, d);
    }
  geo.setIndex(idx);
  const limbs = new THREE.Mesh(geo, o.wood);
  limbs.castShadow = true;
  g.add(limbs);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.12, 8), o.leather);
  grip.castShadow = true;
  g.add(grip);
  const string = makeCords(o.string ?? mat('rope', { color: '#e8e2d0' }), 0.0015);
  g.add(string);
  // the arrow: along its +x from the nock (the shaft, the head at its end)
  const arrow = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1, 5), o.wood);
  shaft.rotation.z = -Math.PI / 2;
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.045, 4), o.steel);
  head.rotation.z = -Math.PI / 2;
  arrow.add(shaft, head);
  arrow.visible = false;
  g.add(arrow);
  const S = { limbs, string, arrow, shaft, head, k: -1, c: 0, tip: HALF, at: 'hand', blend: 1, fromP: new THREE.Vector3(), fromQ: new THREE.Quaternion(), grip: o.grip, back: o.back, handR: o.handR.clone(), nock: new THREE.Vector3(), drawn: 0, fist: o.fist ?? null };
  g.userData.bow = S;
  setLimbs(S, 0);
  setArrowLength(S);
  setString(S, null);
  g.position.copy(o.grip.p);
  g.quaternion.copy(o.grip.q);
  return g;
}
function setArrowLength(S) {
  const L = BOW.arrow;
  if (S.arrowL === L) return;
  S.arrowL = L;
  S.shaft.scale.set(1, L, 1);
  S.shaft.position.set(L / 2, 0, 0);
  S.head.position.set(L + 0.0225, 0, 0);
}
/** The string from tip to tip through the nock (the bow's frame; null: straight, at rest). */
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
function setString(S, N) {
  if (N) S.nock.copy(N);
  else S.nock.set(-S.c, 0, 0);
  setCords(S.string, _a.set(-S.c, S.tip, 0), S.nock, _b.set(-S.c, -S.tip, 0));
}

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _v = new THREE.Vector3(), _m = new THREE.Matrix4();
/** Whether he may put it back with its clip now: not moving, not in a clip of his own (a draw, a reload, a fall), not dead. */
const hasStow = (fig) => !!(fig.play && fig.actions?.[fig.clipName?.('bowStow') ?? 'bowStow']);
function stowFree(fig) {
  if (!hasStow(fig)) return false;
  const n = fig.shown ?? '';
  if (n === 'die' || n === 'bowStow' || n === 'bowTake' || n === 'bowDraw' || HELD_CLIPS.test(n)) return false;
  if (/^(walk|run|sprint|jog|crawl|swim|climb|rope|rappel|stairs|horse|bike|car|sit|slide|jump)/.test(n)) return false;
  // (another one-off clip of his running: let it finish)
  return !(fig.current && fig.current.loop === THREE.LoopOnce && fig.current.isRunning());
}
const AX = new THREE.Vector3(0, 0, 1), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(-1, 0, 0);
/** The bow on the aim (his figure's frame): its back (+x) to the target ahead (+z), its limbs upright. */
const AIM_Q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(AX, AY, AZ));

/** Each frame, after the clip and his kit: where the bow is, the string on the draw hand, the limbs, the arrow. */
export function bowStep(fig, dt) {
  const g = fig.sword;
  const S = g?.userData.bow;
  const B = fig.bones;
  if (!S || !B?.handL) return;
  const a = fig.current, t = a?.time ?? 0;
  const T = bowTimes();
  let held, phase = null;
  // (taken while it is still in his hand: he went on with it in hand past draw.stowAfter (walking, WP-BOW3): it stays there)
  if (fig.shown === 'bowTake') held = S.at === 'hand' || (!!a && t >= TAKE_GRAB * T.take);
  // (put back: in the hand until it is over his shoulder, where it lets go: the take's grab, backwards)
  else if (fig.shown === 'bowStow') held = !!a && t < (1 - TAKE_GRAB) * T.stow;
  else if (fig.shown === 'bowDraw' && a) {
    held = true;
    phase = bowPhase(t);
    fig.bowHeldUntil = fig.clock + T.stowAfter;
  } else if (HELD_CLIPS.test(fig.shown ?? '')) {
    // (the horse archer's shots from the saddle: the bow in his hand, as the clip draws it)
    held = true;
    fig.bowHeldUntil = fig.clock + T.stowAfter;
  } else {
    held = (fig.bowHeldUntil ?? -Infinity) > fig.clock;
    // (the time is up with it in his hand: put back on his back by the stow clip, when he is free to play it; walking,
    // running, busy: it stays in his hand until he is (WP-BOW3: it no longer glides onto his back on the move). A figure
    // with no stow clip (none made for him) lets it go as before.)
    if (!held && S.at === 'hand') {
      if (stowFree(fig)) {
        fig.play('bowStow', { fade: 0.15 });
        held = fig.shown === 'bowStow';
      } else held = hasStow(fig);
    }
  }
  // (a dead figure lets it lie where it is: in his hand)
  if (fig.shown === 'die') held = S.at === 'hand';
  const where = held ? 'hand' : 'back';
  B.handL.updateWorldMatrix(true, false);
  if (S.at !== where) {
    const par = held ? B.handL : B.chest;
    g.updateWorldMatrix(true, false);
    par.updateWorldMatrix(true, false);
    par.attach(g);
    S.at = where;
    S.blend = 0;
    S.fromP.copy(g.position);
    S.fromQ.copy(g.quaternion);
  }
  const F = held ? S.grip : S.back;
  _q.copy(F.q);
  const raise = held && phase ? phase.raise : 0;
  if (raise > 0 && S.at === 'hand') {
    // (on the aim: the hand turned so the bow in its fist is upright, its back to the target; within the wrist's limits)
    fig.group.getWorldQuaternion(_q2).multiply(AIM_Q);
    const want = _q2.multiply(_qi.copy(S.grip.q).invert());
    const hw = B.handL.getWorldQuaternion(new THREE.Quaternion());
    hw.slerp(want, raise);
    (fig.kitBent ??= []).push([B.handL, B.handL.quaternion.clone()]);
    B.handL.quaternion.copy(B.handL.parent.getWorldQuaternion(_q3).invert().multiply(hw));
    B.handL.updateMatrixWorld(true);
    clampWrist(fig, 'L');
  }
  S.blend = Math.min(1, S.blend + dt / 0.25);
  if (S.blend < 1) {
    const k = sm(S.blend);
    g.position.lerpVectors(S.fromP, F.p, k);
    g.quaternion.slerpQuaternions(S.fromQ, _q, k);
  } else {
    g.position.copy(F.p);
    g.quaternion.copy(_q);
  }
  g.updateWorldMatrix(false, false);
  // the string: on the draw hand's fingers while an arrow is on it and drawn, else at rest (quivering after the loose)
  let N = null, k = 0;
  const onString = phase && phase.fetch >= 2 && phase.nocked && !phase.loosed;
  if (onString || (phase && phase.nocked && !phase.loosed)) {
    B.handR.updateWorldMatrix(true, false);
    _v.copy(S.handR);
    B.handR.localToWorld(_v);
    _m.copy(g.matrixWorld).invert();
    _v.applyMatrix4(_m);
  }
  if (onString) {
    N = _v.clone();
    const d = -N.x;
    k = Math.max(0, Math.min(1.15, (d - BOW.brace) / Math.max(0.05, BOW.length - BOW.brace)));
  }
  if (Math.abs(k - S.k) > 0.003) setLimbs(S, k);
  if (!N && phase?.loosed) {
    const s = phase.since;
    const q = quiver(s, 0.03);
    if (Math.abs(q) > 1e-4) N = _v.set(-S.c - q, 0, 0).clone();
  }
  setString(S, N);
  S.drawn = onString ? Math.max(0, -S.nock.x) : 0;
  // (the draw hand's fingers: a fist hooked on the string from the arrow's nocking to the loose: drawHandPose)
  S.onString = !!(phase && phase.nocked && !phase.loosed && phase.fetch > 1.5);
  // the arrow: in the string hand from the quiver, then on the string along the aim (from the nock to the grip)
  const showArrow = !!(phase && phase.nocked && !phase.loosed);
  S.arrow.visible = showArrow;
  if (showArrow) {
    setArrowLength(S);
    const from = onString ? S.nock : _v;
    S.arrow.position.copy(from);
    const dir = new THREE.Vector3(-from.x, 0.012 - from.y, -from.z);
    if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
    S.arrow.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir.normalize());
  }
}

/** The draw hand's pose on the string (the human rig's hand poses): the draw grip close up, a plain fist further. */
export const DRAW_POSE = 'bowString', DRAW_POSE_FAR = 'fist';
/**
 * The string hand's pose now (operator/figureDetail.js handPoseOf, the right hand): null when it is not on the string;
 * on it, by his rung (WP-BOW3, level of detail): at the bow's draw.handRung or closer the draw grip (DRAW_POSE: a fist
 * hooked on the string, each finger posed), past it a plain fist (its baked whole hand shared with every fist).
 */
export function drawHandPose(fig, rung = fig?.rung ?? 1) {
  const S = fig?.sword?.userData?.bow;
  if (!S?.onString) return null;
  return rung <= BOW.handRung ? DRAW_POSE : DRAW_POSE_FAR;
}

/** The left fist's way through its grip in the world (the bow's grip frame's y in the hand: the handle's way in the fist). */
export function fistAxis(fig) {
  const S = fig.sword?.userData.bow;
  const q = fig.bones.handL.getWorldQuaternion(new THREE.Quaternion());
  if (S) q.multiply(S.grip.q);
  return new THREE.Vector3(0, 1, 0).applyQuaternion(q).normalize();
}

/** The quiver at his right hip (the library's object, on the hips' bone; see the top). */
export function wearQuiver(fig, REST_HIPS) {
  if (fig.quiver) return fig.quiver;
  const C = CARRY;
  const g = new THREE.Group();
  g.name = 'quiver';
  g.userData.kind = 'quiver';
  // (its mouth at carry.quiver, figure space; its way up carry.quiverUp: the arrows' nocks back by his hip, to his hand)
  g.position.set(C.quiver[0] - REST_HIPS.x, C.quiver[1] - REST_HIPS.y, C.quiver[2] - REST_HIPS.z);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...C.quiverUp).normalize());
  fig.bones.hips.add(g);
  fig.quiver = g;
  const fill = () => {
    if (g.children.length) return;
    const M = objectModel(QUIVER_ID, { shadows: true });
    if (M?.group) g.add(M.group);
  };
  if (objectFileReady(QUIVER_ID)) fill();
  else loadObjectFiles([QUIVER_ID]).then(fill, () => {});
  return g;
}

/** The string's nock in the world (the arrow's place on it), or null (no bow). */
export function bowNock(fig) {
  const S = fig.sword?.userData.bow;
  if (!S) return null;
  fig.sword.updateWorldMatrix(true, false);
  return fig.sword.localToWorld(S.nock.clone());
}
