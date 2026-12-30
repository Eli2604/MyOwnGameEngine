/**
 * The head under the mouse (FEAT-355, WP-HEADEDIT): the Rig's 😀 Face tab clicks on his head as the sculpt brush does on his
 * body. A ray onto his ICT head as it is drawn now (posed, skinned, its expression's shapes on it: three's raycast on the
 * skinned mesh), then the place on the same triangle of his head at rest (head-local metres: x his left, y up from the eyes'
 * line, z forward), the frame the make-up's regions and the marks are kept in (sim/faceMakeup.js brushFace). The head
 * dragged round or up and down: sim/neckTurn.js dragTurn, dragNeck (rig/sculptPanel.js drives them).
 *
 *   restPointOf(H, a, b, c, w)   → [x, y, z] the rest head's point at barycentric w on triangle a, b, c (null: not a number)
 *   headPointOf(fig, ray)        → { p (head-local, at rest), world (THREE.Vector3), dist } on his ICT head, or null
 *   headPointAt(fig, ray, o)     (FEAT-368 WP-SCARBRUSH) headPointOf, else (no ICT head shown) the sculpted head: o.pick(origin,
 *                                dir) (the sculpt's pick: a bind-space point) taken into the head's frame o.frame (operator/sculpt.js
 *                                P.H), kept inside the head's box (sim/faceScars.js inHeadBox) → { p, world, dist, sculpted } or null
 *   onHead(fig, ray, reach)      → is the ray on his head (the ICT head, else within reach m of his head bone)?
 *   toothPickOf(fig, ray, D)     → { slot, world, dist } the tooth under the ray (FEAT-376: the Face tab's and human.html's
 *                                  tooth picked by a click in his open mouth), or null
 */
import * as THREE from 'three';
import { toothOfTriangle } from '../sim/teethVary.js';
import { headLocal, inHeadBox } from '../sim/faceScars.js';

/** The rest head's point at barycentric weights w on triangle a, b, c (H: xyz). */
export function restPointOf(H, a, b, c, w) {
  if (!H || !w || !w.every(Number.isFinite)) return null;
  const out = [0, 0, 0];
  for (let k = 0; k < 3; k++) out[k] = w[0] * H[a * 3 + k] + w[1] * H[b * 3 + k] + w[2] * H[c * 3 + k];
  return out.every(Number.isFinite) ? out : null;
}

const _rc = new THREE.Raycaster(), _A = new THREE.Vector3(), _B = new THREE.Vector3(), _C = new THREE.Vector3(), _w = new THREE.Vector3();
const _tri = new THREE.Triangle();
/** His ICT head's rest (his own moving copy's, or the near rung's shared one): { H, mesh } or null. */
function ictOf(fig) {
  const m = fig?.ictMesh, R = fig?.ictHead ?? fig?.ictNear;
  // (the far rung, WP-NOSCULPTHEAD: its own vertices, not the rest head's: no pick on it)
  if (!m?.visible || !fig.ictOn || !R?.H || m.geometry?.userData?.ictFar) return null;
  return { m, H: R.H };
}
/** The ray onto his ICT head as drawn now: { hit, I } or null. */
function hitOf(fig, ray) {
  const I = ictOf(fig);
  if (!I || !ray) return null;
  const { m } = I;
  m.updateMatrixWorld(true);
  // (his head as it is now: the bounds skinned again, a turn or a clip moves it)
  m.computeBoundingSphere?.();
  _rc.ray.copy(ray);
  _rc.near = 0;
  _rc.far = Infinity;
  const hit = _rc.intersectObject(m, false)[0];
  return hit?.face ? { hit, I } : null;
}
/**
 * (FEAT-376, WP-TEETH3) The tooth under the ray: his ICT head hit on a tooth (in the open mouth; the lips in front of it hide
 * it) → { slot (the teeth set's 0..31, each row from his right), world } or null. D: the head's data (its teeth's ranges).
 */
export function toothPickOf(fig, ray, D = fig?.ictHead?.D) {
  const R = D ? hitOf(fig, ray) : null;
  if (!R) return null;
  const { a, b, c } = R.hit.face;
  const slot = toothOfTriangle(D, a, b, c);
  return slot >= 0 ? { slot, world: R.hit.point.clone(), dist: R.hit.distance } : null;
}
/** The ray (THREE.Ray, world) onto his ICT head: its place at rest. */
export function headPointOf(fig, ray) {
  const R = hitOf(fig, ray);
  if (!R) return null;
  const { hit } = R, { m, H } = R.I;
  const { a, b, c } = hit.face;
  for (const [i, v] of [[a, _A], [b, _B], [c, _C]]) m.localToWorld(m.getVertexPosition(i, v));
  _tri.set(_A, _B, _C).getBarycoord(hit.point, _w);
  const p = restPointOf(H, a, b, c, [_w.x, _w.y, _w.z]);
  return p ? { p, world: hit.point.clone(), dist: hit.distance } : null;
}
/**
 * (FEAT-368 WP-SCARBRUSH) The ray onto his head, either: his ICT head (headPointOf) when it is shown; else the sculpted head (the
 * sculpt mode's own meshes: o.pick(origin, dir) → { p (bind space), world, dist }) in the head's frame o.frame ({ o, x, y, z }),
 * the same head-local frame the ICT head's rest is kept in (sim/faceScars.js bodyScarsOnFace takes the body's scars so).
 */
export function headPointAt(fig, ray, o = {}) {
  if (ictOf(fig)) return headPointOf(fig, ray);
  if (!ray || !o.pick || !o.frame) return null;
  const h = o.pick(ray.origin.toArray(), ray.direction.toArray());
  if (!h?.p) return null;
  const p = headLocal(h.p, o.frame);
  return inHeadBox(p) ? { p, world: new THREE.Vector3(...h.world), dist: h.dist, sculpted: true } : null;
}
/** Is the ray on his head: his ICT head hit, or (the sculpted head) its nearest pass within reach (m) of his head bone? */
export function onHead(fig, ray, reach = 0.16) {
  if (ictOf(fig)) return !!headPointOf(fig, ray);
  const hb = fig?.bones?.head;
  if (!hb || !ray) return false;
  return ray.distanceToPoint(hb.getWorldPosition(_A)) <= reach;
}
