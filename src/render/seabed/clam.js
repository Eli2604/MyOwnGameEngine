import * as THREE from 'three';

/**
 * A clam's shell (render/seabed, PLAN3 HG): two cupped valves hinged at the back, a little open, or
 * one alone; ribbed with growth lines. Calcium carbonate: the sim's limestone (`stone`).
 */
export default {
  id: 'clam',
  label: 'Clam shell',
  material: 'stone',
  size: [0.05, 0.15],
  colours: [[0.8, 0.76, 0.68], [0.62, 0.56, 0.5], [0.74, 0.66, 0.6]],
  zones: { crest: 0.3, flat: 1, meadow: 0.5, slope: 0.2 },
  geometry() {
    const valve = (up) => {
      const g = new THREE.SphereGeometry(0.5, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2.4).scale(1, 0.35, 0.82);
      const p = g.attributes.position;
      // (growth lines: rings out from the hinge)
      for (let i = 0; i < p.count; i++) {
        const r = Math.hypot(p.getX(i), p.getZ(i) + 0.4);
        p.setY(i, p.getY(i) * (1 + 0.08 * Math.sin(r * 40)));
      }
      if (!up) g.rotateX(Math.PI);
      return g;
    };
    const lower = valve(false).translate(0, 0.18, 0);
    const upper = valve(true).translate(0, 0.18, 0).rotateX(-0.35).translate(0, 0.02, -0.13);
    const g = mergeTwo(lower, upper);
    g.computeVertexNormals();
    return g;
  },
};

function mergeTwo(a, b) {
  const A = a.toNonIndexed(), B = b.toNonIndexed();
  const pos = new Float32Array(A.attributes.position.count * 3 + B.attributes.position.count * 3);
  pos.set(A.attributes.position.array, 0);
  pos.set(B.attributes.position.array, A.attributes.position.count * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return g;
}
