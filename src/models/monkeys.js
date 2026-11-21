/**
 * A troop of monkeys in the trees (src/sim/monkeys.js: through the canopy round where it stands,
 * climbing, leaping, swinging, grooming, eating, calling; down to the ground now and then; up the
 * trees from danger; drawn by render/monkeys.js). No voxels: a 'monkeys' prop where the troop
 * lives, which the simulation makes the troop of (stepMonkeys).
 */
export default {
  label: 'Monkeys (a troop in the trees)',
  params: {
    species: { value: 'macaque', options: ['macaque', 'capuchin', 'langur'], label: 'Kind (a macaque: short-tailed, a pink face; a capuchin: long-tailed, swings; a langur: grey, swings)' },
    count: { value: 6, min: 1, max: 14, step: 1, label: 'How many' },
    range: { value: 14, min: 4, max: 30, step: 1, label: 'Range (m: the trees round here they keep to)' },
    seed: { value: 1, min: 1, max: 99, step: 1, label: 'Seed' },
  },
  build(p) {
    return { prims: [], props: [{ type: 'monkeys', params: { ...p }, p: [0, 0, 0] }] };
  },
};
