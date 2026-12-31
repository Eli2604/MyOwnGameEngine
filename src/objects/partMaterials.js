/**
 * The sim materials an object's part may be made of (the 📦 Objects editor's choice, the bakes', the seen labels'):
 * one list for objects/modelLibrary.js PART_MATERIALS, objects/primsObject.js partMaterial and objects/pieces.js.
 * Pure (no sim import): objects/modelLibrary.js keeps those sim/materials.js knows.
 *
 * Beside the solids, the sim's vegetation and fine fuels (sim/materials.js): a tree's bark, its living wood (oak,
 * pine, willow), dead wood, twigs, leaves, needles, grass; the sea's weed; beeswax, pages and books; and the
 * buildings' roof shingles and tiles and ashlar. A part made of leaves burns as a fast fine fuel, not as timber.
 *
 *   PART_MATERIAL_NAMES     the list
 *   partMaterial(m)         a prim's sim material as a part's (one of the list; a liquid or a gas its vessel's)
 *   materialMismatch(name, material) → why a part's material does not fit its name, or null
 */
export const PART_MATERIAL_NAMES = [
  'wood', 'oak', 'pine', 'plastic', 'rubber', 'foam', 'fabric', 'cotton', 'polyester', 'paper', 'wax', 'steel', 'aluminium', 'copper', 'brass', 'glass', 'ceramic', 'stone', 'sandstone', 'concrete', 'brick', 'plaster', 'skin', 'bone',
  // (vegetation and fine fuels)
  'bark', 'willow', 'deadWood', 'twigs', 'leaves', 'needles', 'grass', 'seaweed', 'kelp', 'seagrass', 'beeswax', 'pages', 'books',
  // (buildings: roof coverings, dressed stone)
  'shingles', 'tiles', 'ashlar', 'marble',
];
const SET = new Set(PART_MATERIAL_NAMES);

/** A sim material no part is made of, as the nearest one that is. */
const AS_PART = {
  straw: 'grass', hillRock: 'stone', basalt: 'stone', bedrock: 'stone', soil: 'stone', quarrySand: 'stone', forgeCoal: 'stone', charcoal: 'stone', granite: 'stone',
  water: 'glass', gasoline: 'steel', propane: 'steel', butane: 'steel', cable: 'rubber', ceilingTile: 'plaster', iron: 'steel', gunmetal: 'steel', lead: 'steel',
  deckSteel: 'steel', steelProfile: 'steel', wick: 'cotton', pitch: 'wax',
};
export const partMaterial = (m) => (SET.has(m) ? m : AS_PART[m] ?? 'wood');

/** Part names that say they are plants or hair, and the materials such a part must not be. */
const FINE = /\b(leaf|leaves|needles?|grass|grasses|foliage|flowers?|moss|fur)\b|tussock|sedge|fescue/i;
const SOLID = new Set(['wood', 'oak', 'pine', 'skin', 'plastic', 'stone', 'ashlar', 'marble', 'brick', 'concrete', 'ceramic', 'tiles']);
// (what holds plants is not one: a flower box, a pot; a door's or a gate's leaf is its wing)
const HOLDER = /\b(box|pot|planter|vase|tub|stand|press)\b/i;
const WING = /\b(door|gate|doors|gates|window|shutter)\b/i;

/**
 * Why a part named so cannot be of that material (leaves of wood burn as timber), or null. tags: its object's (a door's
 * or a gate's 'Leaf' is its wing).
 */
export function materialMismatch(name, material, tags = []) {
  const n = String(name ?? '').replace(/([a-z])([A-Z])/g, '$1 $2');
  if (!FINE.test(n) || !SOLID.has(material) || HOLDER.test(n)) return null;
  if (/\bleaf\b/i.test(n) && !/leaves|needle|grass|foliage|flower|moss|fur/i.test(n) && tags.some((t) => WING.test(t))) return null;
  return `its part ${name} is ${material} (a plant's or hair's part: leaves, needles, grass, twigs, fabric …)`;
}
