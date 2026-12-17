import * as THREE from 'three';

/**
 * An urchin's test (render/seabed, PLAN3 HG): the spines gone, its skeleton left, a flattened ball
 * in five bands of bumps, pale. Calcium carbonate: the sim's limestone (`stone`).
 */
export default {
  id: 'urchinTest',
  label: 'Sea urchin test',
  material: 'stone',
  size: [0.04, 0.09],
  colours: [[0.9, 0.86, 0.78], [0.78, 0.66, 0.72], [0.86, 0.8, 0.62]],
  zones: { crest: 1, flat: 0.6, meadow: 0.3, slope: 0.3 },
  geometry() {
    const g = new THREE.SphereGeometry(0.5, 15, 8);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const a = Math.atan2(z, x);
      const k = 1 + 0.06 * Math.max(0, Math.cos(a * 5));
      p.setXYZ(i, x * k, y * (y < 0 ? 0.35 : 0.62), z * k);
    }
    g.translate(0, 0.18, 0);
    g.computeVertexNormals();
    return g;
  },
};
