/**
 * The editor's generators of a model's files (a model file's `generator`: models/entryModel.js gives it as the model's
 * `generator`, the editor's panel that writes a new file from its parameters and names it in the scene,
 * src/editor/editor.js). Code for a reason: a generator writes files (its parts, meshes, layout), the authoring side;
 * nothing builds from it at runtime.
 *
 *   house          the parametric house (models/houseGenerator.js: walls, storeys, roof, windows, doors, chimney,
 *                  furnished rooms; its 18 parameters models/houseParams.js), loaded only when a file is made (it
 *                  imports three: the prebuild worker's graph stays three-free)
 *
 *   MODEL_GENERATORS  { name: { params, make, keep, generate } }
 */
import { HOUSE_PARAMS } from './houseParams.js';

const houseGen = () => import('./houseGenerator.js');

export const MODEL_GENERATORS = {
  house: {
    params: HOUSE_PARAMS,
    make: async (...a) => (await houseGen()).makeHouseFile(...a),
    keep: async (...a) => (await houseGen()).houseFileFor(...a),
    generate: async (...a) => (await houseGen()).generateHouse(...a),
  },
};
