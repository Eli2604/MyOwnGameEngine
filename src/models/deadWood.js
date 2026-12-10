/**
 * Dead wood on a forest floor (PLAN3 BP): a fallen log, half sunk in the litter, or a broken-off
 * stump, of dry, rotting wood (it catches easily and burns), mossy the more it has decayed.
 * Scattered under the trees by the vegetation (models/vegetation.js `deadWood`) or put by hand;
 * the ground cover (sim/groundCover.js) grows mushrooms on it and by it: honey fungus in clusters
 * on its top, brackets on its sides.
 */
export default {
  label: 'Dead wood (fallen log, stump)',
  params: {
    kind: { value: 'log', options: ['log', 'stump'], label: 'Kind' },
    length: { value: 2.5, min: 0.2, max: 8, step: 0.05, label: 'Length (a stump: its height) (m)' },
    radius: { value: 0.18, min: 0.05, max: 0.8, step: 0.01, label: 'Radius (m)' },
    decay: { value: 0.6, min: 0, max: 1, step: 0.05, label: 'Decay (0 fresh .. 1 soft, mossy)' },
    seed: { value: 1, min: 1, max: 9999, step: 1, label: 'Seed' },
  },
  build(p) {
    let s = p.seed * 7919 + 3;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const R = p.radius;
    const d = p.decay;
    // grey-brown dry wood, greener the mossier
    const col = [0.36 - 0.12 * d, 0.3 - 0.02 * d, 0.22 - 0.06 * d];
    const wood = { material: 'deadWood', color: col, variation: 0.2, moisture: 0.12 + 0.45 * d };
    const prims = [];
    if (p.kind === 'stump') {
      const H = p.length;
      prims.push({ shape: 'cylinder', a: [0, -0.05, 0], b: [0, H, 0], r: R, ...wood });
      // its broken top: a jagged splinter or two
      for (let k = 0; k < 2; k++) {
        const a = r() * Math.PI * 2;
        const o = [Math.cos(a) * R * 0.5, H, Math.sin(a) * R * 0.5];
        prims.push({ shape: 'capsule', a: o, b: [o[0] * 0.8, H + R * (0.6 + r()), o[2] * 0.8], r: R * 0.25, ...wood });
      }
      // a root flare
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + r();
        prims.push({ shape: 'capsule', a: [0, 0.05, 0], b: [Math.cos(a) * R * 2, -0.02, Math.sin(a) * R * 2], r: R * 0.35, ...wood });
      }
    } else {
      const L = p.length;
      // lying along x, sunk a third of its radius; a little bent, thinner towards its top
      const bend = (r() - 0.5) * 0.3;
      prims.push({ shape: 'capsule', a: [-L / 2, R * 0.65, 0], b: [0, R * 0.62, bend], r: R, ...wood });
      prims.push({ shape: 'capsule', a: [0, R * 0.62, bend], b: [L / 2, R * 0.5, 0], r: R * 0.8, ...wood });
      // a broken branch stub or two
      for (let k = 0; k < 2; k++) {
        const x = (r() - 0.5) * L * 0.7;
        const a = r() * Math.PI;
        prims.push({ shape: 'capsule', a: [x, R * 0.9, 0], b: [x + 0.1, R * 0.9 + Math.sin(a) * 0.35, Math.cos(a) * 0.35], r: Math.max(0.03, R * 0.22), ...wood });
      }
    }
    return { prims, deadWood: { kind: p.kind, length: p.length, radius: p.radius, decay: p.decay, seed: p.seed } };
  },
};
