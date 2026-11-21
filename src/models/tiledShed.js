/**
 * A shed with a tiled roof (PLAN3 phase BO, ?scenario=hailstorm): plank walls on three sides,
 * open at the front (people shelter in it), a pitched roof of clay tiles on boards. Large hail
 * breaks the tiles; the boards under them hold a while longer.
 */
export default {
  label: 'Shed with a tiled roof (open front)',
  params: {
    length: { value: 4, min: 2, max: 12, step: 0.5, label: 'Length (m)' },
    depth: { value: 3, min: 2, max: 8, step: 0.5, label: 'Depth (m)' },
    height: { value: 2.3, min: 2, max: 4, step: 0.1, label: 'Eaves height (m)' },
  },
  build(p, { h = 0.1 } = {}) {
    const L = p.length / 2, D = p.depth / 2, H = p.height, t = Math.max(h, 0.05);
    const wood = { material: 'pine', color: [0.48, 0.36, 0.24] };
    return {
      prims: [
        { shape: 'box', min: [-L, 0, -D], max: [L, H, -D + t], ...wood },
        { shape: 'box', min: [-L, 0, -D], max: [-L + t, H, D], ...wood },
        { shape: 'box', min: [L - t, 0, -D], max: [L, H, D], ...wood },
        // the boards and the tiles on them
        { shape: 'gable', x0: -L - 0.2, x1: L + 0.2, y0: H, half: D + 0.3, rise: 1, shell: t * 1.05, ...wood },
        { shape: 'gable', x0: -L - 0.2, x1: L + 0.2, y0: H + t, half: D + 0.3, rise: 1, shell: t * 1.05, material: 'tiles', color: [0.6, 0.27, 0.18] },
      ],
    };
  },
};
