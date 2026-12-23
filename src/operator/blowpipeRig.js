/**
 * The blowpipe on the figure (FEAT-239; its numbers from the blowpipe's rig file through ai/blowpipe.js): carried on his
 * back, taken into both hands by the blowTake clip, raised to his lips through the blowShot clip. The tube as the
 * library's object is (kit/weapons/blowpipe: a bamboo tube along +y from the mouthpiece at its origin, nodes bound, a
 * dark mouthpiece), and a dart in its bore until the puff:
 *
 *   on his back      across it, the muzzle over his right shoulder (the chest's bone)
 *   in his hands     from the moment the right hand closes on it in blowTake (PIPE_GRAB) through blowShot, and
 *                    PIPE.stowAfter s after (fig.pipeHeldUntil); then back on his back (eased over a quarter second)
 *                    held low before him in both hands (the tube from the right hand out through the left), or at
 *                    the lips (pipePhase raise): the mouthpiece at mouthPoint(), the tube level along the aim (+z),
 *                    the right hand PIPE.gripR and the left PIPE.gripL along it (the clip's IK targets: operator/rig.js
 *                    blowShotPose)
 *
 *   makePipe(o)          the pipe's group (o: { wood, dark: materials }); userData.pipe its state
 *   pipeStep(fig, dt)    each frame after the clip (OperatorFigure.update): where it is
 *   pipeMuzzle(fig)      the muzzle in the world (a Vector3) or null
 *   PIPE_BACK, PIPE_LOW  its frames on his back (chest bone's) and held low (figure space)
 */
import * as THREE from 'three';
import { PIPE, pipeTimes, pipePhase, mouthPoint, PIPE_GRAB } from '../ai/blowpipe.js';

const sm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const UP = new THREE.Vector3(0, 1, 0);

/** The pipe held low before him (figure space): the mouthpiece by his right hip, the tube up and out to the left. */
export const PIPE_LOW = (() => {
  const d = new THREE.Vector3(0.35, 0.25, 0.9).normalize();
  return { p: new THREE.Vector3(-0.2, 1.0, 0.18), q: new THREE.Quaternion().setFromUnitVectors(UP, d), dir: d };
})();
/** The pipe at his lips (figure space): the mouthpiece there, the tube level along +z. */
export function pipeAtLips() {
  const m = mouthPoint();
  return { p: new THREE.Vector3(m[0], m[1], m[2]), q: new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(0, 0, 1)) };
}

/** The pipe's group: the tube, its nodes, the mouthpiece; a dart in the bore. */
export function makePipe(o) {
  const g = new THREE.Group();
  g.userData.kind = 'blowpipe';
  const L = PIPE.length;
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0125, L, 10, 1, true), o.wood);
  tube.position.y = L / 2;
  tube.castShadow = true;
  g.add(tube);
  for (let k = 1; k <= 3; k++) {
    const n = new THREE.Mesh(new THREE.TorusGeometry(0.0125, 0.0025, 4, 10), o.wood);
    n.rotation.x = Math.PI / 2;
    n.position.y = (k * L) / 4;
    g.add(n);
  }
  const mouth = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.06, 10), o.dark);
  mouth.position.y = 0.03;
  g.add(mouth);
  const S = { tube, at: 'back', blend: 1, fromP: new THREE.Vector3(), fromQ: new THREE.Quaternion(), muzzle: new THREE.Vector3(0, L, 0), raise: 0 };
  g.userData.pipe = S;
  return g;
}

/** On his back (the chest bone's frame): across it, the mouthpiece low at his left hip, the muzzle over his right shoulder. */
export function pipeBack(chestRest) {
  const d = new THREE.Vector3(-0.5, 0.86, 0).normalize();
  return { p: new THREE.Vector3(0.22, 0.72, -0.17).sub(chestRest), q: new THREE.Quaternion().setFromUnitVectors(UP, d) };
}

const _p = new THREE.Vector3(), _q = new THREE.Quaternion();
/** Each frame, after the clip: on his back, or in his hands (low, or at the lips by the shot's raise). */
export function pipeStep(fig, dt, back) {
  const g = fig.pipe;
  const S = g?.userData.pipe;
  const B = fig.bones;
  if (!S || !B?.chest) return;
  const a = fig.current, t = a?.time ?? 0;
  const T = pipeTimes();
  let held, raise = 0;
  if (fig.shown === 'blowTake') held = !!a && t >= PIPE_GRAB * T.take;
  else if (fig.shown === 'blowShot' && a) {
    held = true;
    raise = pipePhase(t).raise;
    fig.pipeHeldUntil = fig.clock + T.stowAfter;
  } else held = (fig.pipeHeldUntil ?? -Infinity) > fig.clock;
  if (fig.shown === 'die') held = S.at === 'hand';
  const where = held ? 'hand' : 'back';
  if (S.at !== where) {
    const par = held ? fig.group : B.chest;
    g.updateWorldMatrix(true, false);
    par.updateWorldMatrix(true, false);
    par.attach(g);
    S.at = where;
    S.blend = 0;
    S.fromP.copy(g.position);
    S.fromQ.copy(g.quaternion);
  }
  let P, Q;
  if (held) {
    const A = pipeAtLips();
    P = _p.lerpVectors(PIPE_LOW.p, A.p, raise);
    Q = _q.slerpQuaternions(PIPE_LOW.q, A.q, raise);
  } else {
    P = _p.copy(back.p);
    Q = _q.copy(back.q);
  }
  S.raise = raise;
  S.blend = Math.min(1, S.blend + dt / 0.25);
  if (S.blend < 1) {
    const k = sm(S.blend);
    g.position.lerpVectors(S.fromP, P, k);
    g.quaternion.slerpQuaternions(S.fromQ, Q, k);
  } else {
    g.position.copy(P);
    g.quaternion.copy(Q);
  }
  g.updateWorldMatrix(false, false);
}

/** The muzzle in the world, or null (no pipe). */
export function pipeMuzzle(fig) {
  const g = fig.pipe;
  if (!g?.userData.pipe) return null;
  g.updateWorldMatrix(true, false);
  return g.localToWorld(g.userData.pipe.muzzle.clone());
}
