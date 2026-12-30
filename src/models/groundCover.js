/**
 * The ground cover of a vegetation setting (PLAN3 BP): mushrooms, grass tufts and wildflowers, and
 * the spider webs in its trees. Made by the vegetation (models/vegetation.js): params.points
 * [x, z, type (0 mushroom, 1 grass, 2 wildflower, 3 a corn stalk: its leaves' way a fifth, sim/crops.js), seed] are where each might grow, params.rings
 * [x, z, radius, seed] fairy rings, params.webCount how many webs to hang in the trees of
 * params.region [x0, z0, x1, z1]. Nothing of it is voxels: once the scene is built,
 * sim/groundCover.js keeps what suits its place (shade, dead wood, open ground) and puts each on
 * the ground; render/groundCover.js draws them, render/webs.js the webs.
 */
export default {
  label: 'Ground cover',
  hidden: true,
  params: {
    points: { value: [], label: 'Candidates' },
    rings: { value: [], label: 'Fairy rings' },
    mushroomKind: { value: 'mixed', label: 'Mushrooms' },
    ecology: { value: 1, label: 'Placed by ecology' },
    webCount: { value: 0, label: 'Webs' },
    region: { value: [0, 0, 0, 0], label: 'Region' },
    seed: { value: 1, label: 'Seed' },
  },
  build(p) {
    return { prims: [], groundCover: { points: p.points ?? [], rings: p.rings ?? [], mushroomKind: p.mushroomKind ?? 'mixed', ecology: p.ecology ?? 1, webCount: p.webCount ?? 0, region: p.region ?? [0, 0, 0, 0], seed: p.seed ?? 1 } };
  },
};
