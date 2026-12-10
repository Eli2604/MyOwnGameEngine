/**
 * A phoenix on its perch (PLAN3 FK): a tame bird of fire (ai/phoenix.js, drawn by render/phoenix.js)
 * on a polished marble pillar (sim/materials.js marble: white, grey-veined), as in an aviary or a temple court. Tame: it stays on its perch (no gate to
 * wait behind), turns its head after you, now and then spreads its wings and calls; a shot or a blast
 * burns it to ash and it is born again on the pillar. Its burning feathers take the shared fire look,
 * the wind and the rain (render/phoenix.js).
 */
export default {
  label: 'Phoenix on its perch (a tame bird of fire)',
  params: {
    height: { value: 1.3, min: 0.4, max: 3, step: 0.05, label: 'Perch height (m)' },
    size: { value: 1, min: 0.6, max: 1.6, step: 0.05, label: 'Size (× the bird’s)' },
    facing: { value: 180, min: 0, max: 359, step: 1, label: 'Facing (degrees)' },
  },
  build(p) {
    const H = p.height ?? 1.3;
    const stone = { material: 'marble', anchored: true, color: [0.86, 0.85, 0.82], variation: 0.03 };
    const prims = [
      // a plinth, the shaft, a broad capital for its feet
      { shape: 'box', min: [-0.4, 0, -0.4], max: [0.4, 0.2, 0.4], ...stone },
      { shape: 'cylinder', a: [0, 0.2, 0], b: [0, H - 0.12, 0], r: 0.22, ...stone },
      { shape: 'box', min: [-0.36, H - 0.12, -0.3], max: [0.36, H, 0.3], ...stone },
    ];
    const yaw = (((p.facing ?? 180) * Math.PI) / 180) % (Math.PI * 2);
    return { prims, phoenixes: [{ p: [0, H + 0.32 * (p.size ?? 1), 0], yaw, tame: true, size: p.size ?? 1, exit: [0, 0, 0], flight: [] }] };
  },
};
