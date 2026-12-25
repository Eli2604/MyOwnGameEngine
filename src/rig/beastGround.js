import * as THREE from 'three';
import { GROUND_IK_RULES, groundIKNow } from '../operator/groundIK.js';
import { ikHandles, ikChain } from './beastClips.js';

/**
 * A four-legged beast's feet on uneven ground (AAA-23 stage 1, WP-ANIM1; docs/engine/editor/animation-editor.md#feet-on-uneven-ground):
 * the skinned beasts whose rig has the legs as chains (render/beasts.js: a horse, a deer, cattle, a fox …; each leg
 * <id>0..2 to its hoof <id>3, rig/beastClips.js ikHandles). Their gaits and clips are made on a level floor through
 * the root; on a slope, a bank or a step each hoof's ground is probed (operator/groundIK.js groundProbeOf), the body
 * (its pelvis and chest together: render/beasts.js's `body` bone, the hips and chest under it) pitched by the
 * difference between the fore and hind feet's ground (up to beasts.maxPitch), lowered or raised by their mean, the
 * head kept up by part of the pitch (headKeep), and each leg reaching its hoof's place over the ground (ikChain, CCD),
 * the hoof turned to the ground where it is down. Over A10-style foot locking (rig/beastClips.js footLock: a hoof held
 * where it came down in x and z, this sets its height there). Eased on and off over beasts.blend s; only near (F.footLock:
 * render/animals.js's nearest level), on a tier whose rules say so, upright (no pitch of its own: a leap, the air).
 *
 *   groundBeast(F, a, probe, dt)   after poseAnimal (render/animals.js); → whether it changed the pose. Its state F._gik:
 *                                  w, pitch, dy, o { leg: m over its level floor }, stats { probes, frames }
 */

const LEGS = ['LF', 'RF', 'LH', 'RH'];
const _E = new THREE.Vector3(), _R = new THREE.Vector3(), _fwd = new THREE.Vector3(), _n = new THREE.Vector3();
const _q = new THREE.Quaternion(), _qr = new THREE.Quaternion(), _qp = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);

function legsOf(F) {
  if (F._gikLegs) return F._gikLegs;
  const H = ikHandles(F).filter((h) => h.chain?.length && LEGS.includes(h.id));
  return (F._gikLegs = H.length === 4 ? H : null);
}

export function groundBeast(F, a, probe, dt, rules = GROUND_IK_RULES) {
  const R = rules.beasts;
  if (!R?.enabled || !F?.beast || !F.b?.body) return false;
  const S = (F._gik ??= { w: 0, fresh: true, pitch: 0, dy: 0, o: {}, n: {}, E: {}, stats: { probes: 0, frames: 0 } });
  const on = !!probe && F.footLock !== false && groundIKNow(rules) && !a?.dead && !a?.air && !a?.swim && !R.skipAnims?.includes(a?.anim) && Math.abs(a?.pitch ?? 0) < 0.02;
  const legs = on ? legsOf(F) : F._gikLegs;
  if ((!on || !legs) && S.w <= 0) {
    S.fresh = true;
    return false;
  }
  if (!legs) return false;
  S.w = on ? Math.min(1, S.w + dt / Math.max(1e-3, R.blend)) : Math.max(0, S.w - dt / Math.max(1e-3, R.blend));
  const W = S.w * S.w * (3 - 2 * S.w);
  const kf = S.fresh ? 1 : 1 - Math.exp(-dt / Math.max(1e-3, R.follow));
  S.fresh = false;
  S.stats.frames++;
  const root = F.root;
  root.updateMatrixWorld(true);
  const k = root.scale.x || 1;
  root.getWorldPosition(_R);
  const rootY = _R.y;
  // each hoof's ground: its height over the level floor through the root
  for (const h of legs) {
    const E = (S.E[h.id] ??= new THREE.Vector3());
    h.end.getWorldPosition(E);
    let o = 0;
    _n.set(0, 1, 0);
    if (on) {
      const hit = probe(E.x, E.z, Math.max(rootY, E.y) + R.probeUp * k, (R.probeUp + R.maxStep) * k + 0.2);
      S.stats.probes++;
      if (hit && Math.abs(hit.y - rootY) <= R.maxStep * k) {
        o = hit.y - rootY;
        _n.fromArray(hit.n);
      }
    }
    S.o[h.id] = S.o[h.id] == null ? o : S.o[h.id] + (o - S.o[h.id]) * kf;
    (S.n[h.id] ??= new THREE.Vector3(0, 1, 0)).lerp(_n, kf).normalize();
  }
  const E = S.E, O = S.o;
  const oF = (O.LF + O.RF) / 2, oH = (O.LH + O.RH) / 2;
  _fwd.set(0, 0, 1).transformDirection(root.matrixWorld);
  _fwd.y = 0;
  _fwd.normalize();
  const span = Math.max(0.2 * k, ((E.LF.x + E.RF.x - E.LH.x - E.RH.x) * _fwd.x + (E.LF.z + E.RF.z - E.LH.z - E.RH.z) * _fwd.z) / 2);
  S.pitch = Math.max(-R.maxPitch, Math.min(R.maxPitch, Math.atan2(oF - oH, span))) * W;
  // the body (pelvis and chest) pitched about its middle; its head kept up by part of it
  const b = F.b;
  if (Math.abs(S.pitch) > 1e-5) {
    b.body.quaternion.premultiply(_q.setFromAxisAngle(X, -S.pitch));
    if (b.neck && R.headKeep) b.neck.quaternion.premultiply(_q.setFromAxisAngle(X, S.pitch * R.headKeep));
    root.updateMatrixWorld(true);
  }
  // (then lowered or raised by what the hooves, carried with it, are still off their places on the whole: the legs
  // left to take up only the difference, as long as the clip has them)
  let off = 0;
  for (const h of legs) off += E[h.id].y + O[h.id] * W - h.end.getWorldPosition(_E).y;
  S.dy = Math.max(-R.maxDrop * k, Math.min(R.maxRise * k, off / legs.length));
  if (Math.abs(S.dy) > 1e-6) {
    b.body.position.y += S.dy / k;
    root.updateMatrixWorld(true);
  }
  // each leg onto its hoof's place over the ground, the hoof turned to it where it is down
  root.getWorldQuaternion(_qr);
  const standing = !(F.downOn && F.down);
  for (const h of legs) {
    _E.copy(E[h.id]);
    _E.y += O[h.id] * W;
    ikChain(h.chain, h.end, _E, R.iters);
    if ((standing || F.down[h.id]) && h.end.isBone && h.end.parent) {
      _q.setFromUnitVectors(UP, S.n[h.id]);
      _q.slerp(_qp.identity(), 1 - W).multiply(_qr);
      h.end.quaternion.copy(h.end.parent.getWorldQuaternion(_qp).invert().multiply(_q));
      h.end.updateMatrixWorld(true);
    }
  }
  return true;
}
