import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { material } from './pbr.js';

/**
 * The sea colossus's figure (library/models/seaColossus.json: its robe, body, hood, arms, torch and sword,
 * the 'colossusFigure' prop's shapes) as one smooth mesh in the material library's stone: its
 * voxels (half a metre) are simulated but hidden under it; drawn as cubes it was a blocky statue.
 *
 *   colossusFigureGeometry(shapes)  the merged geometry (its prop's frame)
 *   colossusFigure(pr)              a group with the mesh
 */
const Y = new THREE.Vector3(0, 1, 0);

function along(g, a, b) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const d = B.clone().sub(A);
  const q = new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize());
  g.applyQuaternion(q);
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return g;
}

export function colossusFigureGeometry(shapes) {
  const geos = [];
  for (const s of shapes ?? []) {
    let g = null;
    if (s.shape === 'cylinder') {
      const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]);
      g = along(new THREE.CylinderGeometry(s.r, s.r, L, 28, 1), s.a, s.b);
    } else if (s.shape === 'capsule') {
      const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]);
      g = along(new THREE.CapsuleGeometry(s.r, Math.max(1e-3, L), 6, 16), s.a, s.b);
    } else if (s.shape === 'ellipsoid') {
      g = new THREE.SphereGeometry(1, 28, 18).scale(s.r[0], s.r[1], s.r[2]).translate(...s.c);
    } else if (s.shape === 'sphere') {
      g = new THREE.SphereGeometry(s.r, 20, 14).translate(...s.c);
    } else if (s.shape === 'box') {
      g = new THREE.BoxGeometry(s.max[0] - s.min[0], s.max[1] - s.min[1], s.max[2] - s.min[2]).translate((s.min[0] + s.max[0]) / 2, (s.min[1] + s.max[1]) / 2, (s.min[2] + s.max[2]) / 2);
    }
    if (!g) continue;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    geos.push(g.index ? g.toNonIndexed() : g);
  }
  return geos.length ? mergeGeometries(geos) : new THREE.BufferGeometry();
}

export function colossusFigure(pr) {
  const g = new THREE.Group();
  g.name = 'colossus:figure';
  const c = pr.params?.color ?? [0.56, 0.57, 0.5];
  // (the stone's own colour scaled to the sandstone's: weathered grey-green)
  const mat = material('stoneAshlar', { color: [Math.min(1.2, c[0] * 1.6), Math.min(1.2, c[1] * 1.6), Math.min(1.2, c[2] * 1.6)], scale: 0.8, moss: 0.6 });
  const m = new THREE.Mesh(colossusFigureGeometry(pr.params?.shapes), mat);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return g;
}
