/**
 * Flowers (PLAN3 N): a bed of them over an area, each one a stem and a head of its colour,
 * drawn (render/flowers.js), not voxels: they are too small for them. Made by the vegetation
 * (models/vegetation.js): params.points [x, z, colour index, height] in its frame, params.colors.
 */
export default {
  label: 'Flowers',
  hidden: true,
  params: {
    colors: { value: [[0.82, 0.12, 0.1]], label: 'Colours' },
    points: { value: [], label: 'Flowers' },
  },
  build(p) {
    return { prims: [], flowers: { points: p.points ?? [], colors: p.colors ?? [[0.8, 0.2, 0.2]] } };
  },
};
