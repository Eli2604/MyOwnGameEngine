import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * The still parts of a built figure drawn as one mesh each (WP-ISLEFRAMES, ENG-122): the meshes under one parent with
 * one material that nothing moves on their own (a dragon's 52 upper and 46 lower teeth, its brows, its palate: a draw
 * each, in the main pass, the shadow pass and the velocity's, two dragons on the Fantasy isle 230 of them) put into one
 * geometry in that parent's frame, in their place. Left alone: what the caller keeps (its handles: the jaw, the
 * tongue, the gills that its poses turn), a mesh with children, a hidden one, a skinned or instanced one, one of
 * several materials, one whose attributes do not match its fellows'.
 *
 *   mergeStillParts(root, { keep: Set of objects, min }) → { before, after } (the meshes merged and the meshes made)
 */
export function mergeStillParts(root, { keep = new Set(), min = 2 } = {}) {
  const byParent = new Map(); // parent → material → [mesh]
  root.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || o.isLine || o.isPoints) return;
    if (keep.has(o) || o.children.length || !o.visible || !o.parent || Array.isArray(o.material)) return;
    if (o.geometry.morphAttributes && Object.keys(o.geometry.morphAttributes).length) return;
    let m = byParent.get(o.parent);
    if (!m) byParent.set(o.parent, (m = new Map()));
    let l = m.get(o.material);
    if (!l) m.set(o.material, (l = []));
    l.push(o);
  });
  let before = 0, after = 0;
  for (const [parent, mats] of byParent)
    for (const [mat, list] of mats) {
      if (list.length < min) continue;
      const geos = list.map((o) => {
        o.updateMatrix();
        const g = o.geometry.clone();
        g.clearGroups();
        return g.applyMatrix4(o.matrix);
      });
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = `${list[0].name || 'parts'} ×${list.length}`;
      mesh.castShadow = list.some((o) => o.castShadow);
      mesh.receiveShadow = list.some((o) => o.receiveShadow);
      mesh.renderOrder = list[0].renderOrder;
      parent.add(mesh);
      for (const o of list) parent.remove(o);
      before += list.length;
      after++;
    }
  return { before, after };
}
