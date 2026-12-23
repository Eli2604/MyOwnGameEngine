import { buildingPrims, buildingPoints } from './buildingFile.js';

/**
 * A gothic church under construction, read from its file (FEAT-200, PLAN3 HI: public/library/objects/buildings/church,
 * written by tools/authoring/makeBuildingFiles.mjs, made for the dragon isle's voxels of 0.4 m): a single-aisle nave of three
 * rib-vaulted bays with transept arms on the middle bay (the crossing), a polygonal apse, and a west tower.
 *
 * Finished: the nave, the north (left) transept arm and the apse, with stained-glass windows in bar tracery (two
 * lancets and an oculus, a rose in the north gable, tall lancets round the apse), a slate roof, buttresses with
 * pinnacles, a carved west portal, pews, an altar and an inlaid marble rosette in the floor of the crossing.
 *
 * Under construction: the tower and the south (right) transept arm. Their masonry stops at ragged, stepped tops; their
 * inner structure is complete and in plain view: the timber frame of the tower (posts, floors, braces, the bell frame
 * and the skeleton of the spire), the roof trusses of the south arm, the wooden centering for its vault ribs, iron tie
 * rods and the iron armatures of windows still waiting for their glass. Pole scaffolding with plank decks, putlogs and
 * ladders stands round both, with a treadwheel crane. The south arm is boarded off from the crossing.
 *
 * Simulated as voxels: stone walls (ashlar), slate roof, floor, the timber and scaffolding (hidden voxels, drawn as
 * beams and boards), the glass (hidden voxels, drawn as stained glass: it cracks with heat and breaks to arrows and
 * blasts), pews and the west door. Drawn only (render/church.js, from its file's point `drawing`): tracery, vaults,
 * ribs, pinnacles, the light of the sun through the glass. The stairwell down to the crypt in the north arm and its
 * two torches (its points `heater`) are in its file; `crypt` names the zone its portal leads to (empty: none).
 *
 * Local frame: x east (altar), z south, y up, origin on the floor at the crossing centre.
 */
const FILE = 'buildings/church';

export default {
  label: 'Gothic church (under construction)',
  params: {
    crypt: { value: '', label: 'Zone the crypt stairs (north arm) lead down to (empty: none)' },
  },
  build(p, { h = 0.4 } = {}) {
    const prims = buildingPrims(FILE, h);
    if (!prims) {
      console.warn(`church: ${FILE} is not read (models/buildingFile.js loadBuildingFiles)`);
      return { prims: [] };
    }
    const spec = buildingPoints(FILE, 'drawing')[0]?.spec;
    const portals = p.crypt ? buildingPoints(FILE, 'portal').map((P) => ({ p: P.position, r: P.r, to: p.crypt, label: P.label, arrive: P.arrive })) : [];
    const heaters = buildingPoints(FILE, 'heater').map((P) => ({ pos: P.position, power: P.power, radius: P.radius, height: P.height, light: P.light, label: P.label }));
    return { prims, props: spec ? [{ type: 'church', p: [0, 0, 0], spec }] : [], portals, heaters };
  },
};
