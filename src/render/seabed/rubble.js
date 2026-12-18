import * as THREE from 'three';

/**
 * Coral rubble (render/seabed, PLAN3 HG): broken branches of dead coral, bleached and lying in a
 * heap of three. Dead coral is calcium carbonate: the sim's limestone (`stone`).
 */
export default {
  id: 'rubble',
  label: 'Coral rubble',
  material: 'stone',
  size: [0.05, 0.2],
  colours: [[0.78, 0.74, 0.66], [0.66, 0.62, 0.55], [0.74, 0.66, 0.58]],
  zones: { crest: 1, flat: 0.8, meadow: 0.2, slope: 0.6 },
  geometry() {
    const parts = [
      [0, 0, 0.6, 0.0, 0.0],
      [0.18, 0.12, 0.45, 1.2, 0.1],
      [-0.15, -0.2, 0.4, -0.8, 0.12],
    ].map(([x, z, len, yaw, y]) => new THREE.CylinderGeometry(0.06, 0.09, len, 5).rotateZ(Math.PI / 2 - 0.12).rotateY(yaw).translate(x, 0.07 + y, z).toNonIndexed());
    let n = 0;
    for (const g of parts) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3);
    let o = 0;
    for (const g of parts) pos.set(g.attributes.position.array, o), (o += g.attributes.position.array.length);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  },
};
