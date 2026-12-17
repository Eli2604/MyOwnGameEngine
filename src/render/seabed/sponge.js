import * as THREE from 'three';

/**
 * A sponge (render/seabed, PLAN3 HG): a barrel or a vase, open at the top, its wall thick and
 * porous; on rock and coral. Soft, porous and wet: the sim's `foam` is the nearest (it does not
 * burn wet: the sea keeps it so).
 */
export default {
  id: 'sponge',
  label: 'Sponge',
  material: 'foam',
  size: [0.12, 0.45],
  colours: [[0.86, 0.5, 0.2], [0.62, 0.32, 0.55], [0.85, 0.72, 0.25], [0.55, 0.42, 0.3]],
  zones: { crest: 1, flat: 0.15, meadow: 0.05, slope: 1 },
  geometry() {
    // (its outside up to the rim, and in again down its hollow: 1 m tall, scaled per instance)
    const pts = [[0.3, 0], [0.38, 0.2], [0.42, 0.55], [0.4, 0.9], [0.44, 1.0], [0.3, 0.98], [0.28, 0.6], [0.22, 0.3]].map(([r, y]) => new THREE.Vector2(r, y));
    const g = new THREE.LatheGeometry(pts, 10);
    const p = g.attributes.position;
    // (lumpy: its wall bulging here and there)
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + 0.08 * Math.sin(y * 13 + Math.atan2(z, x) * 3);
      p.setX(i, x * k), p.setZ(i, z * k);
    }
    g.computeVertexNormals();
    return g;
  },
};
