/**
 * What grows on the tree it stands by (TODO 33; PLAN3 FJ): a marker with no voxels of its own, put at
 * a tree's foot (within 1.5 m), that says what that tree carries close up in place of what its own
 * seed would give it (sim/treeDetail.js treeGrowth): ivy or a creeper up its trunk, bracket fungi,
 * moss, lichen, mistletoe, resin, a wasp nest, an ants' trail, beetles. -1 leaves a thing to the
 * tree's seed; 0 none; up to 1 as much as there can be.
 */
const share = (label) => ({ value: -1, min: -1, max: 1, step: 0.05, label: `${label} (-1: by the tree's own seed; 0 none .. 1)` });
export default {
  label: 'Tree growth (ivy, fungi, moss, ants on the tree it stands by)',
  about: 'Put it at a tree’s foot: it says what that tree carries close up (ivy or a creeper, bracket fungi, moss, lichen, mistletoe, resin, a wasp nest, an ants’ trail, beetles).',
  params: {
    ivy: share('Climber up the trunk'),
    climber: { value: 'auto', options: ['auto', 'ivy', 'creeper'], label: 'Climber (ivy: evergreen; creeper: crimson in autumn, bare in winter)' },
    fungi: share('Bracket fungi'),
    moss: share('Moss cushions'),
    lichen: share('Lichen'),
    mistletoe: share('Mistletoe in the crown'),
    resin: share('Resin (a conifer)'),
    nest: share('A wasp nest'),
    ants: share('An ants’ trail up the bark'),
    beetles: share('Beetles on the bark'),
    dead: { value: 0, min: 0, max: 1, step: 1, label: 'The tree is dying (0 | 1: fungi and beetles as on dead wood)' },
  },
  build(p) {
    return { prims: [], treeGrowth: { ...p } };
  },
};
