import * as THREE from 'three';
import { loadImportedModel } from './importedModels.js';

/**
 * Props drawn in the pose of what the simulation moves (FEAT-269, WP-PORTCITY2; sim/shipAfloat.js):
 *  - `follow: 'float'`: a library ship afloat (library/models/imported.json: her drawing, render/statue.js) goes where her float
 *    is (the world's float of her object, by its owner: heave, roll and pitch on the harbour's water), her voxels
 *    staying as she was built;
 *  - `follow: 'gangway'`: her gangway (its own library object, ships/parts/gangway) drawn in the pose of its walk body,
 *    hinged at its head on her deck, its foot on the quay.
 *
 *   followPose(o, pr, R)       → a drawing ({ group, update }) that puts the prop's group o in that pose each frame
 *                                (R: the props renderer, its world now)
 *   gangwayGroup(pr)           → the gangway's group: its model loaded into it, its frame the walk body's (x from its
 *                                head, y up from its deck)
 */
const M = new THREE.Matrix4();
export function followPose(o, pr, R) {
  let f = null, b = null, seen = -1, world = null;
  return {
    group: o,
    update() {
      const w = R.world;
      if (!w) return;
      if (pr.follow === 'float') {
        if (w !== world || seen !== (w.floatsVersion ?? 0) || !f) {
          world = w;
          seen = w.floatsVersion ?? 0;
          f = (w.floats ?? []).find((q) => q.owner === pr.owner && q.drawnBy === 'prop') ?? null;
        }
        const P = f?.body?.pose;
        if (!P) return;
        o.rotation.order = 'YXZ'; // (R = Ry(yaw) · Rx(roll) · Rz(pitch): sim/buoyancy.js rot)
        o.position.set(P.p[0], P.p[1], P.p[2]);
        o.rotation.set(P.roll, P.yaw, P.pitch);
      } else if (pr.follow === 'gangway') {
        if (w !== world || !b) {
          world = w;
          b = (w.walkBodies ?? []).find((q) => q.owner === pr.owner && q.id === 'gangway') ?? null;
        }
        if (!b) return;
        const r = b.R;
        if (r) M.set(r[0], r[1], r[2], b.origin[0], r[3], r[4], r[5], b.origin[1], r[6], r[7], r[8], b.origin[2], 0, 0, 0, 1);
        else M.makeRotationY(b.yaw ?? 0).setPosition(b.origin[0], b.origin[1], b.origin[2]);
        M.decompose(o.position, o.quaternion, o.scale);
      }
    },
  };
}

export function gangwayGroup(pr) {
  const g = new THREE.Group();
  if (typeof document === 'undefined') return g;
  const G = pr.gangway ?? {};
  loadImportedModel(pr.imported, 0)
    .then((scene) => {
      const m = scene.clone(true);
      // (its model base-centred: its head at −length/2, its deck's top at `deck` up; the walk body's frame from its head on its deck)
      m.position.set((G.length ?? 0) / 2, -(G.deck ?? 0), 0);
      m.traverse((c) => {
        if (c.isMesh) c.castShadow = c.receiveShadow = true;
      });
      g.add(m);
    })
    .catch((e) => console.warn('gangway', pr.imported, e));
  return g;
}
