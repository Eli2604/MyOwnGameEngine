/**
 * A troop of great apes (src/sim/apes.js: gorillas, or chimpanzees: a silverback the troop
 * follows, females, the young; knuckle-walking, sitting and feeding, carrying, climbing; the
 * silverback's threat display at a man who comes near: he rises, beats his chest, throws a
 * branch, charges and stops short; afraid of water: a river or a pool bounds their range; drawn
 * by render/apes.js). No voxels: an 'apes' prop where the troop lives, which the simulation makes
 * the troop of (stepApes).
 */
export default {
  label: 'Apes (a troop: a silverback, females, young)',
  params: {
    species: { value: 'gorilla', options: ['gorilla', 'chimpanzee'], label: 'Kind (a gorilla: on the ground, its silverback; a chimpanzee: smaller, more in the trees)' },
    count: { value: 7, min: 1, max: 12, step: 1, label: 'How many' },
    range: { value: 18, min: 6, max: 50, step: 1, label: 'Range (m: the ground round here they keep to; water bounds it)' },
    seed: { value: 1, min: 1, max: 99, step: 1, label: 'Seed' },
  },
  build(p) {
    return { prims: [], props: [{ type: 'apes', params: { ...p }, p: [0, 0, 0] }] };
  },
};
