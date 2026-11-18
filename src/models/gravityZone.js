/**
 * Gravity of its own over an area (PLAN2 F): a box or a sphere where gravity is another strength or
 * points another way: 0 outside a space station (everything floats, keeps its drift), a moon's
 * 1.6 m/s², a sideways field. Its edge blends over `edge` m. What falls and flies feels it: loose
 * pieces and debris, rigid bodies, shards, leaves, people (sim/gravity.js).
 */
export default {
  label: 'Gravity zone',
  params: {
    shape: { value: 'box', options: ['box', 'sphere'], label: 'Shape' },
    width: { value: 20, min: 1, max: 1000, step: 0.5, label: 'Width (m) / diameter' },
    height: { value: 10, min: 1, max: 500, step: 0.5, label: 'Height (m)' },
    depth: { value: 20, min: 1, max: 1000, step: 0.5, label: 'Depth (m)' },
    strength: { value: 0, min: 0, max: 30, step: 0.1, label: 'Strength (m/s²; Earth 9.81)' },
    dirX: { value: 0, min: -1, max: 1, step: 0.05, label: 'Pull towards x' },
    dirY: { value: -1, min: -1, max: 1, step: 0.05, label: 'Pull towards y (down -1)' },
    dirZ: { value: 0, min: -1, max: 1, step: 0.05, label: 'Pull towards z' },
    edge: { value: 1, min: 0, max: 50, step: 0.5, label: 'Blend at the edge (m)' },
  },
  build(p) {
    return { prims: [], gravityZone: { ...p } };
  },
};
