import * as THREE from 'three';
import { BODY_FIELDS, normalizeBody, bf } from '../sim/body.js';

/**
 * His bones dragged on the stage (PLAN3 FH; the sculpt mode's ✥ Drag bones, rig/sculptPanel.js): a handle on each
 * joint that ends a bone of the design (sim/body.js BODY_FIELDS). Dragged along its bone, the bone's length follows
 * (the elbow: the upper arm; the wrist: the forearm; the knee, the ankle; the head's joint: the neck; the neck's: the
 * chest; the spine's: the waist; the crown: the head's size); a shoulder or a hip dragged out from his middle widens
 * him. Both sides move together (his left against his right is the design's own slider). The drag is read in the
 * plane facing the camera through the joint, along the bone as it lies in the world now, so it works in any pose he
 * holds; the factor stays in the field's range.
 *
 * Small spheres drawn over him (no depth test), each culled by its own bounds as any mesh (render/culling.js: nothing
 * to register). Nothing a frame while they are not shown.
 *
 * boneHandles({ scene, camera, canvas, fig, get: () => body | null, set(body, done) })
 *   → { show(on), down(ev) → took it?, move(ev), up(), dragging, list, at(id) → THREE.Vector3, drag(id, [dx, dy, dz]) → body, dispose() }
 */
export const BONE_HANDLES = [
  { id: 'head', at: 'head', from: 'head', field: 'head', crown: 0.2, label: 'Head size' },
  { id: 'neck', at: 'head', from: 'neck', field: 'neck', label: 'Neck length' },
  { id: 'chest', at: 'neck', from: 'spine', field: 'chest', label: 'Chest length' },
  { id: 'waist', at: 'spine', from: 'hips', field: 'waist', label: 'Waist length' },
  ...['L', 'R'].flatMap((s) => [
    { id: 'shoulders' + s, at: 'upperArm' + s, other: 'upperArm' + (s === 'L' ? 'R' : 'L'), field: 'shoulders', label: 'Shoulder width' },
    { id: 'upperArm' + s, at: 'foreArm' + s, from: 'upperArm' + s, field: 'upperArm', label: 'Upper arm length' },
    { id: 'foreArm' + s, at: 'hand' + s, from: 'foreArm' + s, field: 'foreArm', label: 'Forearm length' },
    { id: 'hips' + s, at: 'thigh' + s, other: 'thigh' + (s === 'L' ? 'R' : 'L'), field: 'hips', label: 'Hip width' },
    { id: 'thigh' + s, at: 'shin' + s, from: 'thigh' + s, field: 'thigh', label: 'Thigh length' },
    { id: 'shin' + s, at: 'foot' + s, from: 'shin' + s, field: 'shin', label: 'Shin length' },
  ]),
];

/**
 * A handle's drag as the field's new factor: f0 (the factor when it was taken), len (m: the bone's length, or half the
 * width, in the world when it was taken), along (m: the drag along the bone, away from where it starts). Clamped to
 * the field's range.
 */
export function dragFactor(field, f0, len, along) {
  const F = BODY_FIELDS[field];
  const f = f0 * Math.max(0.05, len + along) / Math.max(1e-4, len);
  return +Math.min(F.max, Math.max(F.min, f)).toFixed(3);
}

export function boneHandles({ scene, camera, canvas, fig, get, set }) {
  const group = new THREE.Group();
  group.name = 'boneHandles';
  group.visible = false;
  const geo = new THREE.SphereGeometry(1, 12, 8);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffd36b, depthTest: false, transparent: true, opacity: 0.9 });
  const matOn = new THREE.MeshBasicMaterial({ color: 0xff7a3a, depthTest: false, transparent: true, opacity: 1 });
  const list = BONE_HANDLES.map((H) => {
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 30;
    m.userData.handle = H;
    m.name = 'handle:' + H.id;
    group.add(m);
    return m;
  });
  scene.add(group);
  const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  const jointAt = (n, out) => fig.bones[n].getWorldPosition(out);
  /** A handle's place and the axis its drag is read along (world), the length that axis measures (m). */
  const frame = (H) => {
    const p = jointAt(H.at, new THREE.Vector3());
    let ax, len;
    if (H.crown) {
      // (the crown: up the head from its joint, by the head's size)
      ax = new THREE.Vector3(0, 1, 0).transformDirection(fig.bones.head.matrixWorld);
      len = H.crown * bf(get(), 'head');
      p.addScaledVector(ax, len);
    } else if (H.other) {
      const q = jointAt(H.other, a);
      ax = p.clone().sub(q);
      len = ax.length() / 2;
      ax.normalize();
    } else {
      const q = jointAt(H.from, a);
      ax = p.clone().sub(q);
      len = ax.length();
      ax.normalize();
    }
    return { p, ax, len };
  };
  let raf = 0, shown = false, drag = null;
  const place = () => {
    fig.group.updateMatrixWorld(true);
    for (const m of list) {
      const F = frame(m.userData.handle);
      m.position.copy(F.p);
      // (a constant size on screen: about 7 px)
      const d = camera.position.distanceTo(F.p);
      m.scale.setScalar(Math.max(0.006, d * Math.tan(((camera.fov ?? 40) * Math.PI) / 360) * (14 / Math.max(200, canvas.clientHeight || 720))));
    }
  };
  const tick = () => {
    raf = 0;
    if (!shown) return;
    place();
    raf = requestAnimationFrame(tick);
  };
  const ndc = new THREE.Vector2(), ray = new THREE.Raycaster();
  const rayOf = (ev) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.ray;
  };
  /** The handle under the pointer (within 12 px of its middle on screen), the nearest to the camera. */
  const pick = (ev) => {
    const r = canvas.getBoundingClientRect();
    let best = null, bd = 12;
    for (const m of list) {
      v.copy(m.position).project(camera);
      if (v.z > 1) continue;
      const d = Math.hypot(((v.x + 1) / 2) * r.width + r.left - ev.clientX, ((1 - v.y) / 2) * r.height + r.top - ev.clientY);
      if (d < bd) (bd = d), (best = m);
    }
    return best;
  };
  const begin = (m) => {
    place();
    const H = m.userData.handle, F = frame(H);
    const B0 = get();
    return { m, H, F, B0, f0: bf(B0, H.field), plane: new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(b).clone().negate(), F.p), last: null };
  };
  /** The body with a handle dragged by d (world, m) from where it was taken. */
  const dragged = (D, d) => {
    const f = dragFactor(D.H.field, D.f0, D.F.len, d.dot(D.F.ax));
    return normalizeBody({ ...(D.B0 ?? {}), [D.H.field]: f });
  };
  const out = {
    list,
    get dragging() {
      return !!drag;
    },
    show(on) {
      shown = !!on;
      group.visible = shown;
      if (shown && !raf && typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(tick);
      if (shown) place();
    },
    down(ev) {
      if (!shown) return false;
      place();
      const m = pick(ev);
      if (!m) return false;
      drag = begin(m);
      m.material = matOn;
      return true;
    },
    move(ev) {
      if (!drag) return;
      const q = rayOf(ev).intersectPlane(drag.plane, new THREE.Vector3());
      if (!q) return;
      drag.last = dragged(drag, q.sub(drag.F.p));
      set(drag.last, false);
    },
    up() {
      if (!drag) return;
      drag.m.material = mat;
      const B = drag.last;
      drag = null;
      if (B !== null && B !== undefined) set(B, true);
    },
    /** A handle's place in the world now (the tests', the captures'). */
    at(id) {
      place();
      return list.find((m) => m.userData.handle.id === id)?.position.clone() ?? null;
    },
    /** A handle dragged by d ([x, y, z] m, world) in one go → the body set. */
    drag(id, d) {
      const m = list.find((x) => x.userData.handle.id === id);
      if (!m) return null;
      const B = dragged(begin(m), new THREE.Vector3(...d));
      set(B, true);
      return B;
    },
    dispose() {
      shown = false;
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
      scene.remove(group);
      geo.dispose();
      mat.dispose();
      matOn.dispose();
    },
  };
  return out;
}
