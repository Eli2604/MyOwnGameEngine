/**
 * The force tests drawn in the 📦 Objects view (FEAT-382; the numbers in files/rules/objectForces.json, the laws
 * in objects/forceElements.js):
 *
 *  - each force element (a wind, a fan, a blast, a gravity well) an emitter in the object's frame: its body and its
 *    arrow, in its colour while on and grey while off; a click on it turns it on or off; the gizmo (TransformControls)
 *    moves it, turns its arrow and sizes it (its size its strength);
 *  - a push's impact: an arrow ending where it pushed and a ring there, fading.
 *
 *   const F = forceStage({ scene, holder, camera, renderer, controls, set, objectId, objectSize, onEdit });
 *   F.sync()           drawn again from the set (the object's elements), in place
 *   F.show(on)         shown (in Physics) or hidden
 *   F.pick(ray)        → the element's id under a ray (THREE.Raycaster), or null
 *   F.select(id), F.mode('translate' | 'rotate' | 'scale'), F.selected()
 *   F.busy()           the gizmo held or just let go (a click then is not a toggle)
 *   F.impact(p, dir, N)   p and dir in the object's frame
 *   F.preview(p, dir, N)  a drag's arrow while dragging (null: gone)
 *   F.tick(dt)
 */
import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { FORCE_RULES, FORCE_TYPES, normalizeForceElement } from './forceElements.js';

const X = new THREE.Vector3(1, 0, 0);

export function forceStage({ scene, holder, camera, renderer, controls, set, objectId, objectSize = () => 1, onEdit = null }) {
  const R = FORCE_RULES;
  const root = new THREE.Group();
  root.name = 'force elements';
  holder.add(root);
  const drawn = new Map();
  let sel = null, shown = false, heldUntil = 0, held = false;

  const gizmo = new TransformControls(camera, renderer.domElement);
  gizmo.setSize(0.75);
  gizmo.setSpace('local');
  gizmo.setMode('rotate');
  gizmo.enabled = false;
  gizmo.getHelper().visible = false;
  scene.add(gizmo.getHelper());
  gizmo.addEventListener('dragging-changed', (ev) => {
    held = ev.value;
    controls.enabled = !ev.value;
    if (!ev.value) (heldUntil = performance.now() + 250), commit(true);
  });
  gizmo.addEventListener('objectChange', () => {
    const g = gizmo.object;
    if (!g) return;
    // (sized as one: the largest change of its three)
    const s = [g.scale.x, g.scale.y, g.scale.z];
    const k = s.reduce((a, b) => (Math.abs(b - g.userData.size) > Math.abs(a - g.userData.size) ? b : a), s[0]);
    const size = Math.max(R.field.minSize, Math.min(R.field.maxSize, k));
    g.scale.setScalar(size);
    g.userData.size = size;
    commit(false);
  });
  /** The gizmo's element written back to the set (end: the drag let go). */
  function commit(end) {
    const g = gizmo.object;
    if (!g) return;
    const d = X.clone().applyQuaternion(g.quaternion);
    set.set(objectId(), g.userData.id, { p: g.position.toArray(), dir: d.toArray(), size: g.userData.size });
    onEdit?.(g.userData.id, end);
  }

  function bodyOf(type, r) {
    const T = FORCE_TYPES[type];
    const geo = T.law === 'jet'
      ? new THREE.ConeGeometry(type === 'fan' ? r * 0.55 : r * 0.8, r, 20, 1, true).rotateZ(Math.PI / 2)
      : T.law === 'blast' ? new THREE.IcosahedronGeometry(r * 0.5, 0) : new THREE.SphereGeometry(r * 0.4, 18, 12);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: T.colour, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
    m.renderOrder = 22;
    const parts = [m];
    if (type === 'fan' || T.law === 'well') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(T.law === 'well' ? r * 0.75 : r * 0.55, r * 0.05, 8, 32).rotateY(Math.PI / 2), m.material);
      if (T.law === 'well') ring.rotation.set(Math.PI / 2, 0, 0);
      parts.push(ring);
    }
    return parts;
  }
  function make(E) {
    const size = objectSize();
    const r = Math.max(0.05, size * R.field.bodyShare);
    const g = new THREE.Group();
    g.name = `force ${E.id}`;
    const parts = bodyOf(E.type, r);
    const arrow = new THREE.ArrowHelper(X.clone(), new THREE.Vector3(r * 0.5, 0, 0), Math.max(r * 2, size * R.field.arrowShare), FORCE_TYPES[E.type].colour, r * 0.6, r * 0.35);
    for (const c of [arrow.line, arrow.cone]) (c.material.depthTest = false), (c.renderOrder = 23);
    // (what a click finds: a ball round its body, drawn see-through)
    const proxy = new THREE.Mesh(new THREE.SphereGeometry(r * 0.9, 10, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    proxy.userData.forceId = E.id;
    g.add(...parts, arrow, proxy);
    g.userData = { id: E.id, parts, arrow, proxy, size: E.size, type: E.type };
    root.add(g);
    drawn.set(E.id, g);
    return g;
  }
  function paint(g, E) {
    const c = new THREE.Color(E.on ? FORCE_TYPES[E.type].colour : R.field.offColour);
    for (const p of g.userData.parts) p.material.color.copy(c), (p.material.opacity = E.on ? 0.9 : 0.45);
    g.userData.arrow.setColor(c);
    g.userData.arrow.line.material.opacity = E.on ? 1 : 0.5;
    g.userData.arrow.line.material.transparent = !E.on;
  }
  /** Drawn again from the set, in place (the one the gizmo holds is left to it while held). */
  function sync() {
    const L = set.of(objectId()).map((e) => normalizeForceElement(e));
    const ids = new Set(L.map((e) => e.id));
    for (const [id, g] of drawn) if (!ids.has(id)) {
      if (gizmo.object === g) gizmo.detach(), (sel = null);
      root.remove(g);
      g.traverse((o) => o.geometry?.dispose?.());
      drawn.delete(id);
    }
    for (const E of L) {
      const g = drawn.get(E.id) ?? make(E);
      if (!(held && gizmo.object === g)) {
        g.position.fromArray(E.p);
        g.quaternion.setFromUnitVectors(X, new THREE.Vector3(...E.dir));
        g.scale.setScalar(E.size);
        g.userData.size = E.size;
      }
      paint(g, E);
    }
    if (sel && !drawn.has(sel)) sel = null;
    attach();
  }
  function attach() {
    const g = sel ? drawn.get(sel) : null;
    if (g && shown) {
      if (gizmo.object !== g) gizmo.attach(g);
      gizmo.enabled = true;
      gizmo.getHelper().visible = true;
    } else {
      gizmo.detach();
      gizmo.enabled = false;
      gizmo.getHelper().visible = false;
    }
  }

  // the impact: an arrow ending at the point, a ring there; and a drag's arrow
  const impactArrow = new THREE.ArrowHelper(X.clone(), new THREE.Vector3(), 0.3, R.impact.colour);
  const previewArrow = new THREE.ArrowHelper(X.clone(), new THREE.Vector3(), 0.3, R.impact.colour);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.7, 1, 32), new THREE.MeshBasicMaterial({ color: R.impact.colour, transparent: true, side: THREE.DoubleSide, depthTest: false }));
  for (const o of [impactArrow.line, impactArrow.cone, previewArrow.line, previewArrow.cone, ring]) (o.material.depthTest = false), (o.material.transparent = true), (o.renderOrder = 26);
  impactArrow.visible = previewArrow.visible = ring.visible = false;
  holder.add(impactArrow, previewArrow, ring);
  let impactLeft = 0;
  const lengthOf = (N) => Math.max(R.impact.arrowMin, Math.min(R.impact.arrowMax, N * R.impact.arrowPerN)) * Math.max(0.3, Math.min(3, objectSize()));
  function place(A, p, dir, N) {
    const d = new THREE.Vector3(...dir).normalize();
    const L = lengthOf(N);
    A.position.copy(new THREE.Vector3(...p).addScaledVector(d, -L));
    A.setDirection(d);
    A.setLength(L, L * 0.25, L * 0.14);
  }

  return {
    sync,
    show(on) {
      shown = !!on;
      root.visible = shown;
      attach();
    },
    pick(ray) {
      if (!shown) return null;
      const proxies = [...drawn.values()].map((g) => g.userData.proxy);
      const h = ray.intersectObjects(proxies, false)[0];
      return h?.object.userData.forceId ?? null;
    },
    select(id) {
      sel = id && drawn.has(id) ? id : null;
      attach();
      return sel;
    },
    selected: () => sel,
    mode(m) {
      gizmo.setMode(m === 'translate' || m === 'scale' ? m : 'rotate');
      return gizmo.mode;
    },
    // (its handle under the pointer counts too: a press there is the gizmo's, not a push or a toggle)
    busy: () => held || performance.now() < heldUntil || (gizmo.enabled && gizmo.axis != null),
    impact(p, dir, N) {
      place(impactArrow, p, dir, N);
      ring.position.fromArray(p);
      ring.scale.setScalar(R.impact.ring * Math.max(0.3, Math.min(3, objectSize())));
      ring.lookAt(holder.localToWorld(new THREE.Vector3(...p).sub(new THREE.Vector3(...dir)))); // (facing back along the push)
      impactLeft = R.impact.seconds;
      impactArrow.visible = ring.visible = true;
    },
    preview(p, dir, N) {
      previewArrow.visible = !!p;
      if (p) place(previewArrow, p, dir, N);
    },
    tick(dt) {
      if (impactLeft <= 0) return;
      impactLeft -= dt;
      const a = Math.max(0, impactLeft / R.impact.seconds);
      impactArrow.line.material.opacity = impactArrow.cone.material.opacity = a;
      ring.material.opacity = a;
      ring.scale.multiplyScalar(1 + dt * R.impact.grow);
      if (impactLeft <= 0) impactArrow.visible = ring.visible = false;
    },
    gizmo,
    root,
  };
}
