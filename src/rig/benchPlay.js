/**
 * A Rig bench clip played in the world (FEAT-316, WP-BENCHOBJ): a man picks up a crate placed there, carries it and
 * puts it down, as the workbench keyed it (rig/benchProps.js). Where the clip's start has the object in his frame
 * the placed one is: he is stood so that they meet, and the object follows the clip (its keys, held by his hands
 * between the grab and the release) in his frame from there.
 *
 *   benchPlaysFor(objectId, rigs) → [{ rig, def, anim, prop, clip, length, speed }]   the clips that move such an object
 *   benchAnchor(def, anim, prop, { at, yaw }) → { p: [x, y, z], yaw }   where he stands (the placed object at at, turned
 *                                                                      yaw rad about up)
 *   startBenchPlay({ def, anim, prop, at, yaw, k }) → play { def, anim, prop, k, t, length, speed, clip, man, done }
 *   stepBenchPlay(play, dt) → true once it is through
 *   benchPlayPose(play, carrier) → { at, q, held } in the world (carrier: his carriers in his frame, as on the bench)
 *   putDownPlace(play, carrier, last?) → { at: [x, y, z], rot: deg about up }   where it is left (last: the drawn
 *                                                                              pose's world { at, q }, when there is one)
 *
 * Pure (three.js's math only; no DOM, no world).
 */
import * as THREE from 'three';
import { propPose, propTrack } from './benchProps.js';

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const UP = new THREE.Vector3(0, 1, 0);
const yawOfQ = (q) => {
  const f = new THREE.Vector3(0, 0, 1).applyQuaternion(q instanceof THREE.Quaternion ? q : new THREE.Quaternion(...q));
  return Math.atan2(f.x, f.z);
};

/** The workbench clips that move a library object (its benchProps naming it, its track in the clip keyed or grabbed). */
export function benchPlaysFor(objectId, rigs = []) {
  const out = [];
  for (const def of rigs) {
    for (const P of def?.benchProps ?? []) {
      if (P.object !== objectId) continue;
      for (const a of def.animations ?? []) {
        const T = propTrack(def, a.id, P.id);
        if (!T.keys.length && !T.events.length) continue;
        out.push({ rig: def.id, def, anim: a.id, prop: P.id, clip: a.target === 'agent' || a.clip ? a.clip || null : null, length: a.length ?? 1, speed: a.speed ?? 1 });
      }
    }
  }
  return out;
}

/** Where he stands for the clip's start to have the object where it is placed (on its floor: his feet as low as its base). */
export function benchAnchor(def, anim, prop, { at = [0, 0, 0], yaw = 0 } = {}) {
  const L = propPose(def, anim, prop, 0, null);
  if (!L) throw new Error(`No object “${prop}” on the bench.`);
  const manYaw = yaw - yawOfQ(L.q);
  const off = new THREE.Vector3(...L.at).applyAxisAngle(UP, manYaw);
  return { p: [r4(at[0] - off.x), r4(at[1] - L.at[1]), r4(at[2] - off.z)], yaw: r4(manYaw) };
}

export function startBenchPlay({ def, anim, prop, at, yaw = 0, k = -1 } = {}) {
  const a = (def?.animations ?? []).find((x) => x.id === anim);
  if (!a) throw new Error(`No clip “${anim}” in the rig.`);
  return { def, anim, prop, k, t: 0, length: a.length ?? 1, speed: a.speed ?? 1, clip: a.clip || null, man: benchAnchor(def, anim, prop, { at, yaw }), done: false, last: null };
}

export function stepBenchPlay(play, dt) {
  if (!play || play.done) return true;
  play.t = Math.min(play.length, play.t + dt * (play.speed || 1));
  if (play.t >= play.length - 1e-9) play.done = true;
  return play.done;
}

const manM = (man) => new THREE.Matrix4().compose(new THREE.Vector3(...man.p), new THREE.Quaternion().setFromAxisAngle(UP, man.yaw), new THREE.Vector3(1, 1, 1));
/** Its pose now in the world: the bench's (in his frame) carried into the world by where he stands. */
export function benchPlayPose(play, carrier = null) {
  const L = propPose(play.def, play.anim, play.prop, play.t, carrier);
  if (!L) return null;
  const m = manM(play.man).multiply(new THREE.Matrix4().compose(new THREE.Vector3(...L.at), new THREE.Quaternion(...L.q), new THREE.Vector3(1, 1, 1)));
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  m.decompose(p, q, s);
  return { at: p.toArray().map(r4), q: q.toArray().map(r4), held: L.held };
}

/** Where it is left at the end: as drawn last (his hands), else as the clip has it; turned only about up. */
export function putDownPlace(play, carrier = null, last = null) {
  const W = last ?? benchPlayPose({ ...play, t: play.length }, carrier);
  return { at: W.at.map(r4), rot: r4((yawOfQ(W.q) * 180) / Math.PI) };
}
