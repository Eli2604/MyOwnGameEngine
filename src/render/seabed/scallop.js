import * as THREE from 'three';

/**
 * A scallop's valve (render/seabed, PLAN3 HG): a fan of radial ribs, cupped, the ears at its
 * hinge; lying on the sand. Calcium carbonate: the sim's limestone (`stone`).
 */
export default {
  id: 'scallop',
  label: 'Scallop shell',
  material: 'stone',
  size: [0.05, 0.12],
  colours: [[0.9, 0.62, 0.5], [0.94, 0.86, 0.72], [0.78, 0.42, 0.38], [0.92, 0.75, 0.45]],
  zones: { crest: 0.2, flat: 1, meadow: 0.7, slope: 0.1 },
  geometry() {
    // (a fan of 100°, its hinge at z −0.45; ribs as a ripple across it, cupped up towards its rim)
    const g = new THREE.CircleGeometry(0.62, 18, Math.PI / 2 - 0.95, 1.9).rotateX(-Math.PI / 2).translate(0, 0, -0.42);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i) + 0.42;
      const r = Math.hypot(x, z), a = Math.atan2(x, z);
      p.setY(i, 0.04 + 0.16 * r * r + 0.025 * Math.abs(Math.sin(a * 11)) * r);
    }
    g.computeVertexNormals();
    return g;
  },
};
