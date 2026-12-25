/**
 * The head under the mouse (FEAT-355, WP-HEADEDIT): the Rig's 😀 Face tab clicks on his head as the sculpt brush does on his
 * body. A ray onto his ICT head as it is drawn now (posed, skinned, its expression's shapes on it: three's raycast on the
 * skinned mesh), then the place on the same triangle of his head at rest (head-local metres: x his left, y up from the eyes'
 * line, z forward), the frame the make-up's regions and the marks are kept in (sim/faceMakeup.js brushFace). The head
 * dragged round or up and down: sim/neckTurn.js dragTurn, dragNeck (rig/sculptPanel.js drives them).
 *
 *   restPointOf(H, a, b, c, w)   → [x, y, z] the rest head's point at barycentric w on triangle a, b, c (null: not a number)
 *   headPointOf(fig, ray)        → { p (head-local, at rest), world (THREE.Vector3), dist } on his ICT head, or null
 *   onHead(fig, ray, reach)      → is the ray on his head (the ICT head, else within reach m of his head bone)?
 */
import * as THREE from 'three';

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
  if (!m?.visible || !fig.ictOn || !R?.H) return null;
  return { m, H: R.H };
}
/** The ray (THREE.Ray, world) onto his ICT head: its place at rest. */
export function headPointOf(fig, ray) {
  const I = ictOf(fig);
  if (!I || !ray) return null;
  const { m, H } = I;
  m.updateMatrixWorld(true);
  // (his head as it is now: the bounds skinned again, a turn or a clip moves it)
  m.computeBoundingSphere?.();
  _rc.ray.copy(ray);
  _rc.near = 0;
  _rc.far = Infinity;
  const hit = _rc.intersectObject(m, false)[0];
  if (!hit?.face) return null;
  const { a, b, c } = hit.face;
  for (const [i, v] of [[a, _A], [b, _B], [c, _C]]) m.localToWorld(m.getVertexPosition(i, v));
  _tri.set(_A, _B, _C).getBarycoord(hit.point, _w);
  const p = restPointOf(H, a, b, c, [_w.x, _w.y, _w.z]);
  return p ? { p, world: hit.point.clone(), dist: hit.distance } : null;
}
/** Is the ray on his head: his ICT head hit, or (the sculpted head) its nearest pass within reach (m) of his head bone? */
export function onHead(fig, ray, reach = 0.16) {
  if (ictOf(fig)) return !!headPointOf(fig, ray);
  const hb = fig?.bones?.head;
  if (!hb || !ray) return false;
  return ray.distanceToPoint(hb.getWorldPosition(_A)) <= reach;
}
