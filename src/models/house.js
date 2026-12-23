import { buildingPrims, buildingIgnite } from './buildingFile.js';
import { HOUSE_PARAMS } from './houseParams.js';
// (the generator imports three: loaded when a file is to be made, so the prebuild worker's graph stays three-free)
const generator = () => import('./houseGenerator.js');
const makeHouseFile = async (...a) => (await generator()).makeHouseFile(...a);
const houseFileFor = async (...a) => (await generator()).houseFileFor(...a);
const generateHouse = async (...a) => (await generator()).generateHouse(...a);

/**
 * A house, read from its file (FEAT-200, PLAN3 HI): nothing builds a house at runtime. Its file
 * (public/library/objects/buildings/houses/<name>/) was written by the house generator
 * (models/houseGenerator.js) from its parameters: walls of brick, wood or concrete on a slab, one to
 * three storeys (floors of boards on joists between them, a stair through each), a gabled roof on
 * rafters with tiles, wood shingles or metal sheets, windows of glass in wooden, uPVC or aluminium
 * frames, fascia boards and soffits closing the eaves with a gutter along them, a wooden front door
 * (and a back door), a chimney, and furnished rooms: a living room (sofa, coffee table, bookshelf,
 * carpet, curtains) downstairs, bedrooms upstairs. Each part is voxelized by its own material
 * (models/buildingFile.js), its windows, doors, joists and rafters pieces stored once and placed by
 * its layout; where its fire starts is its layout's `ignite` point (the sofa).
 *
 * What burns from outside: a fire next to a house (a car, a hedge, a woodpile) radiates onto the
 * wall facing it (sim/farRadiation.js). Brick and concrete do not burn, but the window panes crack
 * and fall out (sim: shatterTemp) and the curtains and furniture behind them catch from the flames
 * and the heat coming in; the wooden frames, the door, the fascia, the soffits and the plastic gutter
 * catch from the flames and the plume rising along the wall, and from the eaves the fire gets into
 * the roof. A wooden wall catches itself.
 *
 * The long walls face ±z, the front door is at +z, the back door at -z; the ridge runs along x.
 *
 * The scene names its file (`params.file`). The editor's House panel shows the generator's 18
 * parameters (`generator.params`, read from the file's entry); changing one writes a new file
 * (`generator.make`, saved by /__dev/objects) and the scene names it (editor/editor.js).
 */
export default {
  label: 'House',
  params: {
    file: { value: 'buildings/houses/house', label: 'Its file (the house generator’s)' },
  },
  /** The editor's House parameters: they write a file (models/houseGenerator.js). */
  generator: { params: HOUSE_PARAMS, make: makeHouseFile, keep: houseFileFor, generate: generateHouse },
  build(p, { h = 0.1 } = {}) {
    const id = p.file ?? 'buildings/houses/house';
    const prims = buildingPrims(id, h);
    if (!prims) {
      console.warn(`house: ${id} is not read (models/buildingFile.js loadBuildingFiles)`);
      return { prims: [] };
    }
    return { prims, ignite: buildingIgnite(id) ?? { p: [0, 1, 0], radius: 0.4, power: 8000 } };
  },
};
