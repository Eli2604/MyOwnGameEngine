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
import RULES from '../files/rules/treeKinds.json' with { type: 'json' };
export const TREE_KINDS = RULES.kinds;

/**
 * How a kind grows with its age (PLAN3 N): its height towards its greatest, H = max (1 - e^(-age/tau));
 * crown and trunk with it (a young tree a slim small copy, an old one broad and thick).
 */
export const GROWTH = RULES.growth;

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
