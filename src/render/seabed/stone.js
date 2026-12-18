import * as THREE from 'three';

/**
 * A stone on the bed (render/seabed, PLAN3 HG): a rounded lump of rock, worn by the sea, half
 * sunk in the sand. The sim's limestone (`stone`).
 */
export default {
  id: 'stone',
  label: 'Stone',
  material: 'stone',
  size: [0.08, 0.35],
  colours: [[0.5, 0.48, 0.44], [0.62, 0.58, 0.5], [0.4, 0.38, 0.35]],
  zones: { crest: 0.3, flat: 0.5, meadow: 0.2, slope: 1 },
  geometry() {
    const g = new THREE.IcosahedronGeometry(0.5, 1).scale(1, 0.55, 0.8);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + 0.12 * Math.sin(x * 9 + z * 5) * Math.cos(y * 7);
      p.setXYZ(i, x * k, y * k, z * k);
    }
    g.translate(0, 0.12, 0);
    g.computeVertexNormals();
    return g;
  },
};
