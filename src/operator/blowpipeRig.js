/**
 * The blowpipe on the figure (FEAT-239; its numbers from the blowpipe's rig file through ai/blowpipe.js): carried on his
 * back (from the start when his kit carries it: kit.gear.pipe, the ninja's), taken into both hands by the blowTake clip,
 * raised to his lips through the blowShot clip. Drawn from its library file (FEAT-240: kit/weapons/blowpipe, a bamboo
 * tube along +y from the mouthpiece at its origin; render/objectFiles.js, read at once in node, in the background on a
 * page: the group now, the tube in it when the file comes), no mesh built here. Where it is held: its rig file's hold.*
 * (ai/blowpipe.js HOLD, lowFrame, backFrame). His cheeks puffed with the shot (fig.face.puff: faceAnim.js, the ICT
 * head's cheekPuff):
 *
 *   on his back      across it, the muzzle over his right shoulder (the chest's bone)
 *   in his hands     from the moment the right hand closes on it in blowTake (PIPE_GRAB) through blowShot, and
 *                    PIPE.stowAfter s after (fig.pipeHeldUntil); then back on his back (eased over a quarter second)
 *                    held low before him in both hands (the tube from the right hand out through the left), or at
 *                    the lips (pipePhase raise): the mouthpiece at mouthPoint(), the tube level along the aim (+z),
 *                    the right hand PIPE.gripR and the left PIPE.gripL along it (the clip's IK targets: operator/rig.js
 *                    blowShotPose); between his clips, held low, his hands kept on its grips (operator/kitGear.js
 *                    reachTo, undone before the next clip as the kit's pose is)
 *
 *   PIPE_OBJECT          its library id
 *   makePipe()           the pipe's group (its file's model in it); userData.pipe its state
 *   pipeStep(fig, dt)    each frame after the clip (OperatorFigure.update): where it is; the cheeks' puff
 *   pipeMuzzle(fig)      the muzzle in the world (a Vector3) or null
 *   PIPE_BACK, PIPE_LOW  its frames on his back (chest bone's) and held low (figure space)
 */
import * as THREE from 'three';
import { PIPE, pipeTimes, pipePhase, mouthPoint, PIPE_GRAB, lowFrame, backFrame, lowGrips, HOLD } from '../ai/blowpipe.js';
import { objectModel, wantObjectFile } from '../render/objectFiles.js';
import { reachTo } from './kitGear.js';

/** The pipe's library object (its file: public/library/objects/kit/weapons/blowpipe/). */
export const PIPE_OBJECT = 'kit/weapons/blowpipe';

const sm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const UP = new THREE.Vector3(0, 1, 0);

/** The pipe held low before him (figure space; its rig file's hold.lowAt, lowDir): the mouthpiece by his right hip, the tube up and out to the left. */
export const PIPE_LOW = { p: new THREE.Vector3(), q: new THREE.Quaternion(), dir: new THREE.Vector3() };
function lowNow() {
  const F = lowFrame();
  PIPE_LOW.p.fromArray(F.at);
  PIPE_LOW.dir.fromArray(F.dir);
  PIPE_LOW.q.setFromUnitVectors(UP, PIPE_LOW.dir);
  return PIPE_LOW;
}
lowNow();
/** The pipe at his lips (figure space): the mouthpiece there, the tube level along +z. */
export function pipeAtLips() {
  const m = mouthPoint();
  return { p: new THREE.Vector3(m[0], m[1], m[2]), q: new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(0, 0, 1)) };
}

/** The pipe's group: its library file's model (the tube along +y from the mouthpiece), in it now or when the file comes. */
export function makePipe() {
  const g = new THREE.Group();
  g.userData.kind = 'blowpipe';
  const S = { model: null, at: 'back', blend: 1, fromP: new THREE.Vector3(), fromQ: new THREE.Quaternion(), muzzle: new THREE.Vector3(0, PIPE.length, 0), raise: 0 };
  g.userData.pipe = S;
  const put = (M) => {
    if (!M || S.model) return;
    M.group.traverse((m) => {
      if (m.isMesh) (m.castShadow = true), (m.receiveShadow = false);
    });
    S.model = M.group;
    g.add(M.group);
  };
  const M = objectModel(PIPE_OBJECT);
  if (M) put(M);
  else {
    g.userData.kitLoading = true;
    wantObjectFile(PIPE_OBJECT)
      .then(() => put(objectModel(PIPE_OBJECT)))
      .catch((e) => console.warn('blowpipe file', e?.message ?? e))
      .finally(() => (g.userData.kitLoading = false));
  }
  return g;
}

/** On his back (the chest bone's frame; its rig file's hold.backAt, backDir): across it, the mouthpiece low at his left hip, the muzzle over his right shoulder. */
export function pipeBack(chestRest) {
  const F = backFrame();
  return { p: new THREE.Vector3().fromArray(F.at).sub(chestRest), q: new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3().fromArray(F.dir)) };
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
  if (fig.shown === 'blowTake') {
    held = !!a && t >= PIPE_GRAB * T.take;
    // (taken and no shot after it: held low PIPE.stowAfter s all the same)
    if (held) fig.pipeHeldUntil = fig.clock + T.stowAfter;
  }
  else if (fig.shown === 'blowShot' && a) {
    held = true;
    raise = pipePhase(t).raise;
    fig.pipeHeldUntil = fig.clock + T.stowAfter;
  } else held = (fig.pipeHeldUntil ?? -Infinity) > fig.clock;
  if (fig.shown === 'die') held = S.at === 'hand';
  // (his cheeks blown out with the puff, eased off after: faceAnim.js puff, the ICT head's cheekPuff)
  if (fig.face) fig.face.puff = fig.shown === 'blowShot' && a ? pipePhase(t).puff : 0;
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
    const A = pipeAtLips(), Lo = lowNow();
    P = _p.lerpVectors(Lo.p, A.p, raise);
    Q = _q.slerpQuaternions(Lo.q, A.q, raise);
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
  // (held low between his clips: his hands on it, the right PIPE.gripR and the left PIPE.gripL along it)
  if (held && fig.shown !== 'blowTake' && fig.shown !== 'blowShot' && fig.shown !== 'die' && fig.detail !== false && !fig.ikPose && B.handR && B.handL) {
    fig.group.updateMatrixWorld(true);
    const G = lowGrips();
    for (const s of ['R', 'L']) {
      const w = HOLD['wrist' + s];
      reachTo(fig, s, fig.group.localToWorld(_w.set(G[s][0] + w[0], G[s][1] + w[1], G[s][2] + w[2])), 1);
    }
  }
}
const _w = new THREE.Vector3();

/** The muzzle in the world, or null (no pipe). */
export function pipeMuzzle(fig) {
  const g = fig.pipe;
  if (!g?.userData.pipe) return null;
  g.updateWorldMatrix(true, false);
  return g.localToWorld(g.userData.pipe.muzzle.clone());
}
