/**
 * A stone (PLAN3 N): a boulder of rock, a few lumps run together, half sunk in the ground; size m
 * across. Scattered by the vegetation (models/vegetation.js) or put by hand.
 */
export default {
  label: 'Stone (boulder)',
  params: {
    size: { value: 0.6, min: 0.1, max: 4, step: 0.05, label: 'Size (m)' },
    rock: { value: 'hillRock', options: ['hillRock', 'basalt', 'sandstone', 'stone'], label: 'Rock' },
    seed: { value: 1, min: 1, max: 9999, step: 1, label: 'Seed' },
  },
  build(p) {
    let s = p.seed * 7919;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const R = p.size / 2;
    const col = p.rock === 'basalt' ? [0.25, 0.25, 0.27] : p.rock === 'sandstone' ? [0.72, 0.6, 0.45] : [0.5, 0.5, 0.48];
    const rock = { material: p.rock, color: col, variation: 0.12, anchored: true };
    const prims = [{ shape: 'sphere', c: [0, R * 0.35, 0], r: R, ...rock }];
    for (let k = 0; k < 2; k++) {
      const a = r() * Math.PI * 2;
      prims.push({ shape: 'sphere', c: [Math.cos(a) * R * 0.5, R * (0.1 + 0.3 * r()), Math.sin(a) * R * 0.5], r: R * (0.5 + 0.3 * r()), ...rock });
    }
    return { prims };
  },
};
