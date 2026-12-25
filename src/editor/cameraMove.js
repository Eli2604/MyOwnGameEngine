/**
 * The editor camera moved by the assistant (FEAT-7, WP-ASSISTRIG; its moveCamera tool, editor/assistantRigTools.js):
 * where a move ends, the camera's pose on the way, and the move played over N seconds.
 *
 *   planCameraMove(from, a, o)   the pose it ends at ({ position, target }, metres): op
 *                                  to      position and / or target given (the other kept)
 *                                  orbit   round the target: yaw and pitch (degrees, added), distance (m) if given
 *                                  dolly   towards the target by m (− backs away), or to distance m from it
 *                                  frame   the whole of a box (o.box: { min, max }) in view, from where it looks now
 *                                          (editor/focusFrame.js frameSphere: o.fov, o.aspect)
 *   cameraAt(from, to, s)        the pose at share s (0 … 1) of the way: the target along a line, the camera round
 *                                the target (its yaw the short way, its pitch and its distance between), so an orbit
 *                                swings round and a dolly goes straight in
 *   ease(s, how)                 linear | easeIn | easeOut | easeInOut
 *   playCameraMove(apply, from, to, seconds, o)  apply(pose) each frame (o.frame: the frame clock; o.now: ms) until
 *                                its time is up, or o.cancelled() → { steps, done (false: cancelled) }
 *
 * The numbers: src/files/rules/assistRig.json (camera). No DOM, no three.js: test/assistRig.test.js.
 */
import RULES from '../files/rules/assistRig.json' with { type: 'json' };
import { frameSphere } from './focusFrame.js';

export const CAMERA_RULES = RULES.camera;
export const CAMERA_OPS = ['to', 'orbit', 'dolly', 'frame'];
export const EASES = ['linear', 'easeIn', 'easeOut', 'easeInOut'];

const D2R = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const r3 = (v) => Math.round(v * 1000) / 1000;
const okV3 = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

/** An offset from the target as { yaw, pitch (rad), dist }: yaw about y from +z towards +x. */
function spherical(o) {
  const dist = Math.hypot(o[0], o[1], o[2]);
  return { dist, yaw: Math.atan2(o[0], o[2]), pitch: dist > 1e-9 ? Math.asin(Math.max(-1, Math.min(1, o[1] / dist))) : 0 };
}
function offset({ yaw, pitch, dist }) {
  return [dist * Math.cos(pitch) * Math.sin(yaw), dist * Math.sin(pitch), dist * Math.cos(pitch) * Math.cos(yaw)];
}

/** Where a move ends. from: { position, target }; a: the tool's arguments; o: { box, fov, aspect } for frame. */
export function planCameraMove(from, a = {}, o = {}, rules = CAMERA_RULES) {
  if (!okV3(from?.position) || !okV3(from?.target)) throw new Error('No camera to move.');
  const op = a.op ?? (a.position || a.target ? 'to' : null);
  const T = [...from.target];
  const S = spherical(sub(from.position, T));
  const maxP = rules.maxPitchDeg * D2R;
  const minD = rules.minDistance;
  let position, target;
  switch (op) {
    case 'to': {
      if (!a.position && !a.target) throw new Error('to: position and / or target [x, y, z] (m).');
      target = a.target ? [...a.target] : T;
      position = a.position ? [...a.position] : [target[0] + from.position[0] - T[0], target[1] + from.position[1] - T[1], target[2] + from.position[2] - T[2]];
      break;
    }
    case 'orbit': {
      if (a.yaw == null && a.pitch == null && a.distance == null) throw new Error('orbit: yaw and / or pitch (°), distance (m).');
      target = a.target ? [...a.target] : T;
      const pitch = Math.max(-maxP, Math.min(maxP, S.pitch + (a.pitch ?? 0) * D2R));
      const dist = Math.max(minD, a.distance ?? S.dist);
      const q = offset({ yaw: S.yaw + (a.yaw ?? 0) * D2R, pitch, dist });
      position = [target[0] + q[0], target[1] + q[1], target[2] + q[2]];
      break;
    }
    case 'dolly': {
      if (a.by == null && a.distance == null) throw new Error('dolly: by (m towards the target; − away) or distance (m from it).');
      target = T;
      const dist = Math.max(minD, a.distance ?? S.dist - a.by);
      const q = offset({ ...S, dist });
      position = [T[0] + q[0], T[1] + q[1], T[2] + q[2]];
      break;
    }
    case 'frame': {
      const B = o.box;
      if (!B || !okV3(B.min) || !okV3(B.max)) throw new Error('frame: an object (id) or the selection with bounds to frame.');
      const f = frameSphere(B, sub(from.position, T), o.fov ?? 50, o.aspect ?? 1);
      ({ position, target } = f);
      break;
    }
    default:
      throw new Error(`op: one of ${CAMERA_OPS.join(', ')}.`);
  }
  return { position: position.map(r3), target: target.map(r3) };
}

/** Eased share of the way. */
export function ease(s, how = 'easeInOut') {
  const t = Math.max(0, Math.min(1, s));
  if (how === 'linear') return t;
  if (how === 'easeIn') return t * t;
  if (how === 'easeOut') return 1 - (1 - t) * (1 - t);
  return t * t * (3 - 2 * t);
}

/** The pose at share s of the way from one to the other: the target on a line, the camera round it. */
export function cameraAt(from, to, s) {
  const target = from.target.map((v, k) => v + (to.target[k] - v) * s);
  const A = spherical(sub(from.position, from.target)), B = spherical(sub(to.position, to.target));
  let dy = B.yaw - A.yaw;
  while (dy > Math.PI) dy -= 2 * Math.PI;
  while (dy < -Math.PI) dy += 2 * Math.PI;
  const q = offset({ yaw: A.yaw + dy * s, pitch: A.pitch + (B.pitch - A.pitch) * s, dist: A.dist + (B.dist - A.dist) * s });
  return { position: [target[0] + q[0], target[1] + q[1], target[2] + q[2]], target };
}

/**
 * A move played: apply(pose) each frame until `seconds` are up (0: at once), the last pose exactly `to`.
 * o: { ease, frame (cb → the next frame; default requestAnimationFrame, else a timer at stepHz), now (ms clock),
 * cancelled () → true stops it where it is }. → Promise { steps, done }.
 */
export function playCameraMove(apply, from, to, seconds = 0, o = {}, rules = CAMERA_RULES) {
  const secs = Math.max(0, Math.min(rules.maxSeconds, +seconds || 0));
  if (!secs) {
    apply(to);
    return Promise.resolve({ steps: 1, done: true });
  }
  const now = o.now ?? (() => (globalThis.performance ?? Date).now());
  const frame = o.frame ?? (globalThis.requestAnimationFrame ? (cb) => globalThis.requestAnimationFrame(cb) : (cb) => setTimeout(cb, 1000 / rules.stepHz));
  const t0 = now();
  let steps = 0;
  return new Promise((resolve) => {
    const tick = () => {
      if (o.cancelled?.()) return resolve({ steps, done: false });
      const s = Math.min(1, (now() - t0) / (secs * 1000));
      apply(s >= 1 ? to : cameraAt(from, to, ease(s, o.ease)));
      steps++;
      if (s >= 1) return resolve({ steps, done: true });
      frame(tick);
    };
    tick();
  });
}
