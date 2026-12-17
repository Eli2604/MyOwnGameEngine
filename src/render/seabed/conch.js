import * as THREE from 'three';

/**
 * A conch (render/seabed, PLAN3 HG): a spire of whorls narrowing to its point, its body whorl
 * flaring to a lip; a hand long. Calcium carbonate: the sim's limestone (`stone`).
 */
export default {
  id: 'conch',
  label: 'Conch shell',
  material: 'stone',
  size: [0.1, 0.24],
  colours: [[0.93, 0.78, 0.66], [0.85, 0.62, 0.5], [0.9, 0.84, 0.72]],
  zones: { crest: 0.2, flat: 0.6, meadow: 1, slope: 0.1 },
  geometry() {
    // (a lathe of whorls along z, lying on its side: 1 m long, scaled per instance)
    const pts = [];
    for (let k = 0; k <= 14; k++) {
      const t = k / 14;
      const r = 0.34 * Math.pow(1 - t, 1.3) * (0.82 + 0.18 * Math.abs(Math.sin(t * 22)));
      pts.push(new THREE.Vector2(Math.max(0.004, r), t - 0.4));
    }
    const g = new THREE.LatheGeometry(pts, 9);
    g.rotateX(Math.PI / 2);
    // (the lip: the body whorl flared out to one side, and down onto the bed)
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i), x = p.getX(i);
      if (z < 0.05 && x > 0) p.setX(i, x * (1.45 - z * 2));
    }
    g.translate(0, 0.24, 0);
    g.computeVertexNormals();
    return g;
  },
};
