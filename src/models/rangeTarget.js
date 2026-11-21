/**
 * A target on a shooting range (PLAN3 phase BN, ?scenario=ricochet): a plate, a slab or a board
 * of one stuff, set up on its foot, turned (the object's rotation) and leaned back. What a round
 * does to it is the stuff's (sim/ballistics.js): steel rings and throws sparks and glances off at
 * a graze, concrete and brick are pitted and dusty, wood takes the round or lets it through,
 * sandbags stop it, glass breaks.
 */
const LOOK = {
  steel: [0.42, 0.44, 0.46],
  concrete: [0.66, 0.65, 0.62],
  brick: [0.72, 0.4, 0.3],
  pine: [0.78, 0.62, 0.42],
  oak: [0.55, 0.4, 0.26],
  quarrySand: [0.7, 0.62, 0.45],
  glass: [0.8, 0.88, 0.9],
  stone: [0.6, 0.58, 0.55],
  water: [0.3, 0.45, 0.5],
};
export default {
  label: 'Range target (plate, slab, board, sandbags, glass)',
  params: {
    material: { value: 'steel', options: Object.keys(LOOK), label: 'Material' },
    width: { value: 1, min: 0.2, max: 6, step: 0.05, label: 'Width (m)' },
    height: { value: 1.2, min: 0.2, max: 3, step: 0.05, label: 'Height (m)' },
    thickness: { value: 0.1, min: 0.05, max: 1, step: 0.05, label: 'Thickness (m)' },
    raise: { value: 0, min: 0, max: 2, step: 0.05, label: 'Raised on a post (m)' },
  },
  build(p, { h = 0.1 } = {}) {
    const t = Math.max(p.thickness, h);
    const prims = [];
    if (p.raise > 0) prims.push({ shape: 'box', min: [-0.05, 0, -0.05], max: [0.05, p.raise, 0.05], material: 'steel', color: [0.3, 0.3, 0.3], anchored: true });
    if (p.material === 'water') {
      // a steel trough, open at the top, full of water (its width along x, its height the water's depth)
      const s = { material: 'steel', color: LOOK.steel, anchored: true };
      const W = p.width / 2, D = Math.max(0.4, t * 4) / 2, H = p.height;
      prims.push({ shape: 'box', min: [-W - h, 0, -D - h], max: [W + h, h, D + h], ...s });
      prims.push({ shape: 'box', min: [-W - h, 0, -D - h], max: [-W, H + h, D + h], ...s }, { shape: 'box', min: [W, 0, -D - h], max: [W + h, H + h, D + h], ...s });
      prims.push({ shape: 'box', min: [-W, 0, -D - h], max: [W, H + h, -D], ...s }, { shape: 'box', min: [-W, 0, D], max: [W, H + h, D + h], ...s });
      prims.push({ shape: 'box', min: [-W, h, -D], max: [W, H, D], material: 'water' });
      return { prims };
    }
    const sandbags = p.material === 'quarrySand';
    if (sandbags) {
      // courses of bags, each a little lumpy (a capsule), set back as they go up
      const rows = Math.max(1, Math.round(p.height / 0.15));
      for (let r = 0; r < rows; r++) {
        const y = p.raise + r * 0.15 + 0.075;
        const n = Math.max(1, Math.round(p.width / 0.5));
        for (let k = 0; k < n; k++) {
          const x = -p.width / 2 + (k + (r % 2 ? 0.5 : 0.25)) * (p.width / n);
          prims.push({ shape: 'capsule', a: [x - 0.18, y, -r * 0.02], b: [x + 0.18, y, -r * 0.02], r: Math.max(t / 2, 0.12), material: 'quarrySand', color: LOOK.quarrySand, anchored: false });
        }
      }
    } else prims.push({ shape: 'box', min: [-p.width / 2, p.raise, -t / 2], max: [p.width / 2, p.raise + p.height, t / 2], material: p.material, color: LOOK[p.material] ?? [0.6, 0.6, 0.6] });
    return { prims };
  },
};
