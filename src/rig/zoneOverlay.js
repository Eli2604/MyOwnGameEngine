/**
 * The hit zones of an item drawn on the Rig's stage as one see-through mesh per zone (FEAT-317): the zones of the
 * workbench (models/hitZones.js format: { id, name, shape: box | sphere | capsule, center, size }) that the kind's own
 * drawing does not know (a tank's, a rigged object's, a zone the user added), in the item's frame, over its body.
 * A person's zones are the figure's own (operator/rig.js figureZoneMeshes, on his bones), a dog's or an animal's
 * rig/creatureHitZones.js (on its bones); this draws the rest, the same way for every kind.
 *
 *   const O = zoneOverlay(zones)        → { group, meshes, set(zones), place(frame, scale), light(id), dispose() }
 *   zoneMeshesOf(group)                 → the meshes, one per zone (their userData.zone)
 *
 * The meshes are drawn over the body (no depth test: a zone sits mostly inside it), the one lit brighter.
 */
import * as THREE from 'three';

const BOX = new THREE.BoxGeometry(1, 1, 1);
const BALL = new THREE.SphereGeometry(0.5, 16, 10);
const BOX_EDGES = new THREE.EdgesGeometry(BOX);
const BALL_EDGES = new THREE.WireframeGeometry(new THREE.SphereGeometry(0.5, 8, 5));
const COLOUR = { kill: '#e0604a', bleed: '#e7c35a', fire: '#ff8a3d', leak: '#9b7bd6', break: '#5aa9e6', slow: '#7cc46a', none: '#ff66cc' };

/** The colour of a zone: by what a hit there does. */
export const zoneColour = (z) => COLOUR[z?.effect] ?? COLOUR.none;

function zoneMesh(z) {
  const round = z.shape === 'sphere' || z.shape === 'capsule';
  const fill = new THREE.MeshBasicMaterial({ color: zoneColour(z), transparent: true, opacity: 0.18, depthTest: false, depthWrite: false });
  const m = new THREE.Mesh(round ? BALL : BOX, fill);
  m.name = 'rigBench.zone.' + z.id;
  m.renderOrder = 32;
  m.frustumCulled = false;
  m.userData = { zone: z, overlay: true };
  const e = new THREE.LineSegments(round ? BALL_EDGES : BOX_EDGES, new THREE.LineBasicMaterial({ color: zoneColour(z), transparent: true, opacity: 0.85, depthTest: false }));
  e.renderOrder = 33;
  e.frustumCulled = false;
  m.add(e);
  const c = z.center ?? [0, 0, 0], s = z.size ?? [0.2, 0.2, 0.2];
  m.position.set(+c[0] || 0, +c[1] || 0, +c[2] || 0);
  m.scale.set(Math.max(1e-3, +s[0] || 0), Math.max(1e-3, +s[1] || 0), Math.max(1e-3, +s[2] || 0));
  return m;
}

export const zoneMeshesOf = (group) => group.children.filter((m) => m.userData?.zone);

export function zoneOverlay(zones = []) {
  const group = new THREE.Group();
  group.name = 'rigBench.zones';
  group.matrixAutoUpdate = false;
  group.renderOrder = 32;
  const api = {
    group,
    get meshes() {
      return zoneMeshesOf(group);
    },
    set(list = []) {
      for (const m of zoneMeshesOf(group)) {
        group.remove(m);
        m.material.dispose();
        m.children[0]?.material.dispose();
      }
      for (const z of Array.isArray(list) ? list : []) if (z && z.id != null) group.add(zoneMesh(z));
      return api;
    },
    /** In the item's frame (its root's world matrix), at its scale (a dragon's k). */
    place(frame, scale = 1) {
      if (frame?.isObject3D) {
        frame.updateMatrixWorld(true);
        group.matrix.copy(frame.matrixWorld);
      } else group.matrix.identity();
      if (scale !== 1) group.matrix.multiply(new THREE.Matrix4().makeScale(scale, scale, scale));
      group.matrixWorldNeedsUpdate = true;
      return api;
    },
    light(id = null) {
      for (const m of zoneMeshesOf(group)) {
        const on = id != null && m.userData.zone.id === id;
        m.material.opacity = id == null ? 0.18 : on ? 0.5 : 0.1;
      }
    },
    dispose() {
      api.set([]);
      group.parent?.remove(group);
    },
  };
  return api.set(zones);
}
