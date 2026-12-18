import * as THREE from 'three';

/**
 * A cowrie (render/seabed: what lies on a reef's bed, PLAN3 HG): a glossy egg of a shell, flat
 * underneath, a few centimetres long. Calcium carbonate: the sim's limestone (`stone`).
 */
export default {
  id: 'cowrie',
  label: 'Cowrie shell',
  material: 'stone',
  size: [0.02, 0.08],
  colours: [[0.78, 0.6, 0.38], [0.62, 0.4, 0.24], [0.88, 0.78, 0.6]],
  zones: { crest: 0.5, flat: 1, meadow: 0.8, slope: 0.1 },
  geometry() {
    // (its length along z, 1 m long: scaled per instance)
    const g = new THREE.SphereGeometry(0.5, 10, 6).scale(0.62, 0.42, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setY(i, p.getY(i) * 0.25);
    g.translate(0, 0.05, 0);
    g.computeVertexNormals();
    return g;
  },
};
