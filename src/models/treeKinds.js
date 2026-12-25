/**
 * Kinds of tree. A kind is a set of parameters for the procedural tree generator
 * (models/tree.js): how the trunk tapers and where the crown starts, whether a leader runs to
 * the top (excurrent: conifers, birch, poplar) or the trunk breaks up into limbs (decurrent:
 * oak, maple, fruit trees), how many branches each order carries and at what angle, the
 * divergence between successive branches round the axis (phyllotaxis, 137.5° the golden
 * angle), whorls (conifers), gravitropism (+ branches turn up, - they droop: willow whips,
 * birch twigs), the crown's shape, the foliage (leaves or needles, how dense, how wet), the
 * wood (which decides how the tree burns: see sim/materials.js, `charFail` how charred a
 * branch is when it snaps) and dead branches low on the trunk (age; fuel ladder).
 *
 * The branch structure itself is generated per seed. oak, willow and pine have their own
 * hand-shaped forms (`form`), as they always had; the other kinds use the general one
 * ('branching' or 'palm').
 *
 * Woods: the kinds share the four tree woods by how they burn and break.
 *  oak     dense hardwood, limbs mostly burn where they are      (oak, maple, plane, apple)
 *  willow  soft, brittle: charred branches snap and fall burning (willow, birch, poplar)
 *  pine    resinous softwood, hot and sooty; needles carry a crown fire (pine, spruce, fir)
 *  bark    a palm's fibrous stem (its dead fronds hang as a skirt: deadWood)
 *
 * `render`: which of the drawn tree families (render/trees.js: bark, leaf cards, season)
 * it is drawn as. `defaults`: the kind's object's starting parameters (models/treeObjects.js).
 */
export const TREE_KINDS = {
  oak: {
    label: 'Oak',
    about: 'Thick trunk forking into heavy limbs, a broad crown of leaf clusters. Dense hardwood: its limbs mostly burn where they are.',
    form: 'oak', wood: 'oak', leaves: 'leaves', leafColor: [0.22, 0.4, 0.13], render: 'oak',
    crownBase: 0.35, shape: 'round', taper: 0.85, // (its crown of clumps: models/tree.js clumped, AAA-8)
    defaults: { height: 8, crownRadius: 3, trunkRadius: 0.22, branches: 6, deadBranches: 0, seed: 1 },
  },
  willow: {
    label: 'Weeping willow',
    about: 'Short trunk, limbs arching out, long whips hanging almost to the ground. Soft brittle wood: charred branches snap and drop, burning.',
    form: 'willow', wood: 'willow', leaves: 'leaves', leafColor: [0.45, 0.58, 0.22], render: 'willow',
    defaults: { height: 7, crownRadius: 2.6, trunkRadius: 0.22, branches: 6, deadBranches: 0, seed: 2 },
  },
  pine: {
    label: 'Pine',
    about: 'Straight trunk, whorls of branches, dead dry branches low on the trunk (a ladder for a grass fire) and resinous needles that carry a crown fire.',
    form: 'pine', wood: 'pine', leaves: 'needles', leafColor: [0.12, 0.3, 0.13], render: 'pine',
    defaults: { height: 9, crownRadius: 2.2, trunkRadius: 0.22, branches: 6, deadBranches: 4, seed: 3 },
  },
  birch: {
    label: 'Birch',
    about: 'A slender leader with a narrow, airy crown of fine drooping twigs and small light leaves. Soft wood: burnt branches fall.',
    form: 'branching', excurrent: true, crownBase: 0.3, taper: 0.3, laterals: 2.4, divergence: 137.5, branchAngle: 50,
    kids: 2, orders: 2, lengthRatio: 0.55, radiusRatio: 0.55, gravitropism: -0.35, shape: 'ovoid', leafSize: 0.32,
    wood: 'willow', leaves: 'leaves', leafColor: [0.4, 0.58, 0.2], render: 'willow',
    defaults: { height: 10, crownRadius: 2.2, trunkRadius: 0.14, branches: 7, deadBranches: 0, foliageDensity: 0.45, seed: 1 },
  },
  maple: {
    label: 'Maple',
    about: 'A short bole breaking up into upswept limbs, a dense round crown. Hardwood: its limbs hold while they burn.',
    form: 'branching', excurrent: false, crownBase: 0.3, taper: 0.8, divergence: 137.5, branchAngle: 38,
    kids: 2, orders: 3, lengthRatio: 0.66, radiusRatio: 0.62, gravitropism: 0.12, shape: 'round', leafSize: 0.5,
    wood: 'oak', leaves: 'leaves', leafColor: [0.2, 0.43, 0.13], render: 'oak',
    defaults: { height: 10, crownRadius: 3.4, trunkRadius: 0.24, branches: 5, deadBranches: 0, foliageDensity: 0.65, seed: 1 },
  },
  plane: {
    label: 'Plane tree',
    about: 'A tall, broad street and park tree: a stout trunk, wide spreading limbs, a high domed crown. Hardwood.',
    form: 'branching', excurrent: false, crownBase: 0.35, taper: 0.8, divergence: 137.5, branchAngle: 42,
    kids: 2, orders: 3, lengthRatio: 0.68, radiusRatio: 0.62, gravitropism: 0.05, shape: 'round', leafSize: 0.55,
    wood: 'oak', leaves: 'leaves', leafColor: [0.25, 0.44, 0.15], render: 'oak',
    defaults: { height: 13, crownRadius: 4.2, trunkRadius: 0.32, branches: 5, deadBranches: 0, foliageDensity: 0.6, seed: 1 },
  },
  poplar: {
    label: 'Lombardy poplar',
    about: 'A tall narrow column: a leader with short steep branches all the way up. Soft wood: burnt branches fall.',
    form: 'branching', excurrent: true, crownBase: 0.08, taper: 0.3, laterals: 3, divergence: 137.5, branchAngle: 22,
    kids: 2, orders: 2, lengthRatio: 0.5, radiusRatio: 0.55, gravitropism: 0.5, shape: 'column', leafSize: 0.42,
    wood: 'willow', leaves: 'leaves', leafColor: [0.26, 0.47, 0.16], render: 'willow',
    defaults: { height: 13, crownRadius: 1.3, trunkRadius: 0.2, branches: 8, deadBranches: 0, foliageDensity: 0.6, seed: 1 },
  },
  spruce: {
    label: 'Spruce',
    about: 'A narrow cone of drooping whorled branches down nearly to the ground, dense needles: a fuel ladder from the grass to the crown.',
    form: 'branching', excurrent: true, whorl: 5, whorlGap: 0.5, crownBase: 0.06, taper: 0.25, divergence: 72, branchAngle: 95,
    kids: 2, orders: 2, lengthRatio: 0.4, radiusRatio: 0.5, gravitropism: -0.25, shape: 'cone', leafSize: 0.3, needlesAlong: true,
    wood: 'pine', leaves: 'needles', leafColor: [0.1, 0.27, 0.15], render: 'pine',
    defaults: { height: 11, crownRadius: 2.1, trunkRadius: 0.2, branches: 6, deadBranches: 3, foliageMoisture: 0.9, seed: 1 },
  },
  fir: {
    label: 'Fir',
    about: 'A symmetric cone of level whorled branches with flat sprays of needles. Resinous: it burns as a torch.',
    form: 'branching', excurrent: true, whorl: 4, whorlGap: 0.55, crownBase: 0.12, taper: 0.28, divergence: 90, branchAngle: 85,
    kids: 2, orders: 2, lengthRatio: 0.45, radiusRatio: 0.5, gravitropism: 0, shape: 'cone', leafSize: 0.32, needlesAlong: true,
    wood: 'pine', leaves: 'needles', leafColor: [0.09, 0.25, 0.12], render: 'pine',
    defaults: { height: 10, crownRadius: 2, trunkRadius: 0.2, branches: 6, deadBranches: 2, foliageMoisture: 0.9, seed: 1 },
  },
  apple: {
    label: 'Apple (fruit tree)',
    about: 'A small orchard tree: a low trunk, a few wide limbs, a round open crown. Dense hardwood.',
    form: 'branching', excurrent: false, crownBase: 0.28, taper: 0.8, divergence: 137.5, branchAngle: 55,
    kids: 2, orders: 3, lengthRatio: 0.65, radiusRatio: 0.6, gravitropism: -0.05, shape: 'round', leafSize: 0.42,
    wood: 'oak', leaves: 'leaves', leafColor: [0.24, 0.45, 0.14], render: 'oak',
    defaults: { height: 4.5, crownRadius: 2.2, trunkRadius: 0.13, branches: 4, deadBranches: 0, foliageDensity: 0.6, seed: 1 },
  },
  palm: {
    label: 'Palm',
    about: 'A slender, slightly leaning stem with a crown of arching fronds and a skirt of dead dry fronds under it, which catch easily.',
    form: 'palm', wood: 'bark', leaves: 'leaves', leafColor: [0.3, 0.5, 0.16], render: 'willow',
    defaults: { height: 8, crownRadius: 3, trunkRadius: 0.17, branches: 12, deadBranches: 6, foliageDensity: 0.7, seed: 1 },
  },
  // ---- the rainforest (PLAN3 M): the giants over the canopy, the stranglers, the ferns
  kapok: {
    label: 'Kapok (rainforest giant)',
    about: 'An emergent of the rainforest: a tall straight bole, the crown a flat umbrella of near-level limbs high over the canopy. Wet, dense leaves.',
    form: 'branching', excurrent: false, crownBase: 0.68, taper: 0.5, divergence: 137.5, branchAngle: 72,
    kids: 2, orders: 3, lengthRatio: 0.6, radiusRatio: 0.55, gravitropism: -0.04, shape: 'umbrella', leafSize: 0.55,
    wood: 'oak', leaves: 'leaves', leafColor: [0.17, 0.4, 0.12], render: 'oak',
    defaults: { height: 24, crownRadius: 6.5, trunkRadius: 0.55, branches: 6, deadBranches: 0, foliageDensity: 0.55, foliageMoisture: 1.6, seed: 1 },
  },
  fig: {
    label: 'Fig (strangler, broad crown)',
    about: 'A rainforest fig: a short thick bole of fused roots, a broad dense dome of glossy leaves.',
    form: 'branching', excurrent: false, crownBase: 0.32, taper: 0.7, divergence: 137.5, branchAngle: 52,
    kids: 2, orders: 3, lengthRatio: 0.66, radiusRatio: 0.6, gravitropism: 0.02, shape: 'round', leafSize: 0.5,
    wood: 'oak', leaves: 'leaves', leafColor: [0.14, 0.36, 0.11], render: 'oak',
    defaults: { height: 15, crownRadius: 5.5, trunkRadius: 0.45, branches: 6, deadBranches: 0, foliageDensity: 0.7, foliageMoisture: 1.5, seed: 1 },
  },
  treeFern: {
    label: 'Tree fern',
    about: 'The understorey: a fibrous trunk with a rosette of long arching fronds, in the wet shade under the canopy.',
    form: 'palm', wood: 'bark', leaves: 'leaves', leafColor: [0.22, 0.47, 0.13], render: 'willow',
    defaults: { height: 4, crownRadius: 2, trunkRadius: 0.12, branches: 10, deadBranches: 3, foliageDensity: 0.75, foliageMoisture: 1.6, seed: 1 },
  },
  // ---- the cold: up to the tree line and over it
  larch: {
    label: 'Larch',
    about: 'A conifer of the high slopes that sheds its needles in the autumn (gold first): a light cone of level whorls.',
    form: 'branching', excurrent: true, whorl: 4, whorlGap: 0.6, crownBase: 0.15, taper: 0.28, divergence: 90, branchAngle: 80,
    kids: 2, orders: 2, lengthRatio: 0.45, radiusRatio: 0.5, gravitropism: -0.05, shape: 'cone', leafSize: 0.3, needlesAlong: true,
    wood: 'pine', leaves: 'needles', leafColor: [0.33, 0.52, 0.2], render: 'pine',
    defaults: { height: 14, crownRadius: 2.4, trunkRadius: 0.22, branches: 6, deadBranches: 2, foliageDensity: 0.45, seed: 1 },
  },
  dwarfPine: {
    label: 'Dwarf mountain pine',
    about: 'Krummholz at the tree line: low, wide, many upswept stems, dense dark needles; it carries a fire along the ground.',
    form: 'branching', excurrent: false, crownBase: 0.04, taper: 0.9, divergence: 137.5, branchAngle: 62,
    kids: 3, orders: 2, lengthRatio: 0.7, radiusRatio: 0.6, gravitropism: 0.25, shape: 'round', leafSize: 0.3, needlesAlong: true,
    wood: 'pine', leaves: 'needles', leafColor: [0.1, 0.26, 0.13], render: 'pine',
    defaults: { height: 2.2, crownRadius: 1.8, trunkRadius: 0.08, branches: 6, deadBranches: 1, foliageDensity: 0.75, seed: 1 },
  },
  juniper: {
    label: 'Juniper (shrub)',
    about: 'A low bushy conifer of dry and high ground, prickly needles.',
    form: 'branching', excurrent: false, crownBase: 0.03, taper: 0.9, divergence: 137.5, branchAngle: 40,
    kids: 3, orders: 2, lengthRatio: 0.6, radiusRatio: 0.6, gravitropism: 0.3, shape: 'ovoid', leafSize: 0.25, needlesAlong: true,
    wood: 'pine', leaves: 'needles', leafColor: [0.16, 0.3, 0.2], render: 'pine',
    defaults: { height: 1.8, crownRadius: 0.9, trunkRadius: 0.05, branches: 5, deadBranches: 0, foliageDensity: 0.75, seed: 1 },
  },
  shrub: {
    label: 'Shrub (broadleaf bush)',
    about: 'A bush of many thin stems from the ground and small leaves: the undergrowth.',
    form: 'branching', excurrent: false, crownBase: 0.02, taper: 0.9, divergence: 137.5, branchAngle: 42,
    kids: 3, orders: 2, lengthRatio: 0.62, radiusRatio: 0.6, gravitropism: 0.15, shape: 'round', leafSize: 0.35,
    wood: 'willow', leaves: 'leaves', leafColor: [0.25, 0.45, 0.15], render: 'oak',
    defaults: { height: 1.6, crownRadius: 1.0, trunkRadius: 0.04, branches: 5, deadBranches: 0, foliageDensity: 0.7, seed: 1 },
  },
  // ---- the castle (PLAN3 BR): its ancient oak in the courtyard, the cherry avenue up to the gate
  ancientOak: {
    label: 'Ancient oak (a hero tree, centuries old)',
    about: 'A great oak many centuries old: a massive short bole, hollow, on a flare of exposed roots; huge twisting limbs reaching out low and wide, a broad crown; moss and lichen on its bark. Dense hardwood: it burns where it stands, for a long time.',
    form: 'ancientOak', wood: 'oak', leaves: 'leaves', leafColor: [0.2, 0.37, 0.12], render: 'oak',
    defaults: { height: 13, crownRadius: 7, trunkRadius: 0.95, branches: 7, deadBranches: 2, foliageDensity: 0.6, seed: 1 },
  },
  // ---- the Terrain editor's forests (PLAN3 CW): the beech of the mixed broadleaf wood, the jungle's
  // giant (buttress roots, lianas hanging from its limbs), its broad-leaved plants and ferns
  beech: {
    label: 'Beech',
    about: 'The broadleaf wood\'s shade tree: a smooth grey bole, a tall dense dome of glossy leaves, so dark under it that little grows there. Hardwood.',
    form: 'branching', excurrent: false, crownBase: 0.3, taper: 0.6, divergence: 137.5, branchAngle: 48,
    kids: 2, orders: 3, lengthRatio: 0.66, radiusRatio: 0.58, gravitropism: 0.04, shape: 'ovoid', leafSize: 0.42,
    wood: 'oak', leaves: 'leaves', leafColor: [0.22, 0.42, 0.13], render: 'oak',
    defaults: { height: 18, crownRadius: 5, trunkRadius: 0.32, branches: 6, deadBranches: 0, foliageDensity: 0.75, seed: 1 },
  },
  jungleGiant: {
    label: 'Jungle giant (buttress roots, lianas)',
    about: 'An emergent of the jungle on great plank buttresses running out over the ground; lianas hang from its limbs to the undergrowth. Wet, dense leaves.',
    form: 'branching', excurrent: false, crownBase: 0.62, taper: 0.55, divergence: 137.5, branchAngle: 66,
    kids: 2, orders: 3, lengthRatio: 0.62, radiusRatio: 0.55, gravitropism: -0.02, shape: 'umbrella', leafSize: 0.6,
    wood: 'oak', leaves: 'leaves', leafColor: [0.13, 0.36, 0.1], render: 'oak', buttress: 6, lianas: 5,
    defaults: { height: 26, crownRadius: 7, trunkRadius: 0.6, branches: 6, deadBranches: 0, foliageDensity: 0.6, foliageMoisture: 1.7, seed: 1 },
  },
  banana: {
    label: 'Banana (large broad-leaved plant)',
    about: 'The jungle\'s undergrowth giant herb: a soft stem of leaf sheaths and a crown of huge paddle leaves, torn by the wind into ribbons. Too wet to burn.',
    form: 'palm', frondWidth: 0.55, frondSegs: 2, wood: 'bark', leaves: 'leaves', leafColor: [0.28, 0.5, 0.15], render: 'willow',
    defaults: { height: 3.5, crownRadius: 2, trunkRadius: 0.1, branches: 8, deadBranches: 2, foliageDensity: 0.85, foliageMoisture: 1.8, seed: 1 },
  },
  fern: {
    label: 'Fern (ground fern)',
    about: 'A clump of fronds from the forest floor, knee to waist high: the undergrowth of the damp woods and the jungle.',
    form: 'palm', frondWidth: 0.2, stemless: true, wood: 'bark', leaves: 'leaves', leafColor: [0.2, 0.44, 0.12], render: 'willow',
    defaults: { height: 0.9, crownRadius: 0.8, trunkRadius: 0.03, branches: 10, deadBranches: 0, foliageDensity: 0.75, foliageMoisture: 1.6, seed: 1 },
  },
  // ---- the bamboo grove (PLAN3 DE): a forest of its own in the Terrain editor
  bamboo: {
    label: 'Bamboo (a clump of culms)',
    about: 'A clump of tall, hollow, jointed culms (a giant grass: moso, Phyllostachys), green and waxy, their nodes ringed; thin branches from the upper nodes carrying sprays of narrow leaves; the tops bowing and the whole clump swaying far in the wind. Light, dry and quick to burn once it catches: charred culms snap.',
    form: 'bamboo', wood: 'willow', leaves: 'leaves', leafColor: [0.33, 0.5, 0.16], render: 'bamboo',
    defaults: { height: 12, crownRadius: 1.8, trunkRadius: 0.05, branches: 9, deadBranches: 1, foliageDensity: 0.7, foliageMoisture: 1.3, seed: 1 },
  },
  sakura: {
    label: 'Japanese cherry (sakura)',
    about: 'A flowering cherry: a short dark trunk with banded bark, limbs spreading wide into a flat-topped vase; in spring a cloud of pale pink blossom before the leaves, its petals drifting down in the wind and lying on the ground. Hardwood.',
    form: 'branching', excurrent: false, crownBase: 0.26, taper: 0.75, divergence: 137.5, branchAngle: 58,
    kids: 2, orders: 3, lengthRatio: 0.66, radiusRatio: 0.6, gravitropism: -0.05, shape: 'umbrella', leafSize: 0.45,
    wood: 'oak', leaves: 'leaves', leafColor: [0.3, 0.46, 0.17], render: 'sakura',
    defaults: { height: 5.5, crownRadius: 3.2, trunkRadius: 0.16, branches: 5, deadBranches: 0, foliageDensity: 0.8, seed: 1 },
  },
};

/**
 * How a kind grows with its age (PLAN3 N): its height towards its greatest, H = max (1 - e^(-age/tau));
 * crown and trunk with it (a young tree a slim small copy, an old one broad and thick).
 */
export const GROWTH = {
  oak: { max: 25, tau: 60 }, willow: { max: 15, tau: 20 }, pine: { max: 30, tau: 45 }, birch: { max: 20, tau: 25 },
  maple: { max: 20, tau: 35 }, plane: { max: 30, tau: 50 }, poplar: { max: 25, tau: 15 }, spruce: { max: 35, tau: 50 },
  fir: { max: 30, tau: 50 }, apple: { max: 7, tau: 15 }, palm: { max: 15, tau: 20 }, kapok: { max: 45, tau: 60 },
  fig: { max: 25, tau: 40 }, treeFern: { max: 8, tau: 30 }, larch: { max: 30, tau: 50 }, dwarfPine: { max: 3.5, tau: 40 },
  juniper: { max: 4, tau: 30 }, shrub: { max: 3, tau: 8 }, ancientOak: { max: 16, tau: 160 }, sakura: { max: 8, tau: 18 },
  beech: { max: 35, tau: 60 }, jungleGiant: { max: 50, tau: 70 }, banana: { max: 6, tau: 3 }, fern: { max: 1.4, tau: 4 },
  bamboo: { max: 16, tau: 3 }, // (a culm is full grown in one season; the clump's tallest with its years)
};

/** A tree of kind k at age (years): { height, crownRadius, trunkRadius } (its kind's defaults scaled). */
export function grownSize(k, age) {
  const K = TREE_KINDS[k] ?? TREE_KINDS.oak, G = GROWTH[k] ?? { max: K.defaults.height * 1.4, tau: 25 };
  const H = Math.max(0.4, G.max * (1 - Math.exp(-Math.max(0, age) / G.tau)));
  const s = H / K.defaults.height;
  return { height: H, crownRadius: Math.max(0.25, K.defaults.crownRadius * s ** 0.85), trunkRadius: Math.max(0.02, K.defaults.trunkRadius * s ** 1.2) };
}

/** A species / kind name as a kind (older scenes said 'deciduous' / 'conifer'; unknown: oak). */
export function treeKind(name) {
  if (name === 'conifer') return 'pine';
  if (name === 'deciduous') return 'oak';
  return TREE_KINDS[name] ? name : 'oak';
}
