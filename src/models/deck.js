import { buildingPrims, buildingPoints } from './buildingFile.js';

/**
 * A raised deck (a lookout), read from its file (FEAT-200, PLAN3 HI: public/library/objects/buildings/deck, written by
 * tools/authoring/makeBuildingFiles.mjs): a concrete slab on pillars, a straight staircase up from the ground at one end of its
 * +z side, and glass rails round the deck and along the flight (they stop you, and at ~1 m high you look out over
 * them), open at the head of the stairs. Made for voxels of 0.2 m (the squad range's): its faces between voxels'
 * middles, the steps a solid flight (a column of voxels a step), each one voxel layer up: the guards' and soldiers' 3D
 * paths (ai/enemies.js path, 0.45 m step-up limit) and the walk-through climb them.
 *
 * Local frame: the deck's footprint is centred on the origin; the flight runs out from the deck's +z edge at its +x
 * end.
 *
 * It gives the world its lookouts (world.lookouts): its file's points `lookout`, on the deck inside the rails, at the
 * corners and the middles of the open sides, at deck height. A fire team (ai/squad.js) sends a rifleman up to look
 * round before contact, and its gunner up as overwatch on contact. `stairs`: its points `stairsFoot` and `stairsHead`.
 */
const FILE = 'buildings/deck';

export default {
  label: 'Raised deck with stairs (a lookout)',
  params: {},
  build(_p, { h = 0.2 } = {}) {
    const prims = buildingPrims(FILE, h);
    if (!prims) {
      console.warn(`deck: ${FILE} is not read (models/buildingFile.js loadBuildingFiles)`);
      return { prims: [] };
    }
    const S = Object.fromEntries(buildingPoints(FILE, 'stairs').map((P) => [P.name, P.position]));
    return {
      prims,
      lookouts: buildingPoints(FILE, 'lookout').map((P) => P.position),
      // where the stairs start and end (local): for whoever wants to know
      stairs: { foot: S.stairsFoot, head: S.stairsHead },
    };
  },
};
