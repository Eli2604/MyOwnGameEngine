import { buildingPrims, buildingFurniture, buildingIgnite } from './buildingFile.js';
/** Its file's id (models/furnishedHouseDesign.js writes it). */
export const FURNISHED_HOUSE_FILE = 'buildings/furnished-house';

/**
 * A furnished two-storey house (PLAN2 K): brick walls, a concrete slab, a wooden first floor, a
 * flat roof; downstairs the living room (a sofa against the back wall, an armchair, a coffee
 * table with a vase and a bowl on it, the TV on its stand, two bookshelves of books, a floor lamp,
 * a side table with a table lamp, plants, a rug) and through an arch the kitchen (counters with a
 * stone worktop, a stove, a fridge as voxels; on them pots, a kettle, plates, glasses, a mug; a
 * dining table with four chairs, plates and glasses on it), the hall with the front door and a
 * straight stair of sixteen steps up; upstairs the bedroom (a double bed, nightstands with lamps,
 * a wardrobe, an armchair, a plant, a rug) and the landing's study (a desk, an office chair, a
 * bookshelf, a floor lamp). Windows in every outer wall.
 *
 * Its file is its source (FEAT-200, PLAN3 HI group 5: buildings/furnished-house, made by
 * models/furnishedHouseDesign.js): the house its parts at their real thickness, voxelized part by
 * part (models/buildingFile.js buildingPrims: it burns and falls as voxels do); its furniture its
 * layout's pieces, each a rigid body (models/furniturePieces.js, sim/furniture.js: ~150 of them,
 * the books one by one; buildingFurniture), placed when furnished, its lamps lit and its shelves
 * full as the scene says (the layout's ctx); its fire's start its `ignite` point (the sofa).
 * Its frame: the middle of the house on the ground, the front (the door) at +z, x along it.
 */
export default {
  label: 'Furnished house (two floors; the furniture as bodies)',
  params: {
    furnished: { value: true, label: 'Furnished' },
    books: { value: true, label: 'Books on the shelves' },
    lamps: { value: true, label: 'Lamps on' },
    seed: { value: 1, min: 1, max: 999, step: 1, label: 'Seed (the books)' },
  },
  build(p, { h }) {
    const prims = buildingPrims(FURNISHED_HOUSE_FILE, h);
    if (!prims) {
      console.warn(`furnishedHouse: ${FURNISHED_HOUSE_FILE} is not read (models/buildingFile.js loadBuildingFiles)`);
      return { prims: [] };
    }
    const ctx = { furnished: p.furnished !== false, books: p.books !== false, lamps: p.lamps !== false, seed: p.seed ?? 1 };
    return { prims, furniture: buildingFurniture(FURNISHED_HOUSE_FILE, ctx), seats: [], ignite: buildingIgnite(FURNISHED_HOUSE_FILE) };
  },
};
