/**
 * A land made from its model file and its land files (FEAT-200 stage 7, WP-MODELFILES7): a model file of shape
 * `{ kind: 'land' }` (public/library/models/<model>.json: its label and parameters, the editor's knobs) whose ground and
 * features are a land file per set of parameters and voxel size (src/files/landFiles.js; laid by
 * src/world/gen/terrain/landFile.js), baked by tools/authoring/landFiles.mjs from its generator
 * (tools/authoring/lands/<model>.js: authoring code). A set of parameters with no file lays nothing and says so: the
 * editor shows what to run (`fileStatus`).
 *
 *   landFileId, landFileNear, sceneLandIds, landsReady, loadSceneLands: src/files/landFiles.js's (a file's id, the
 *                                     nearest made, the files a scene's lands read and reading them)
 *   landModel(name, D, params)        the model (models/fileModel.js makes a land's this way)
 */
import { landFile, LAND_FILES, landFileId, landFileNear } from '../files/landFiles.js';
import { layLand } from '../world/gen/terrain/landFile.js';

export { landFileId, landFileNear, sceneLandIds, landsReady, loadSceneLands } from '../files/landFiles.js';

/** A land model from its model file D (its params made the editor's: models/fileModel.js). */
export function landModel(name, D, params) {
  return {
    label: D.label,
    about: D.about,
    params,
    fromFile: true,
    land: true,
    build(p, { h = 0.25, rng = Math.random } = {}) {
      const id = landFileId(name, p, h);
      const near = landFileNear(id);
      const file = near && landFile(near);
      if (!file) {
        console.warn(`${name}: no land file for these parameters (${id}: node tools/authoring/landFiles.mjs ${name} makes one)`);
        return { prims: [] };
      }
      return layLand(file, { h, rng });
    },
    /** Which file a placement's parameters read, for the editor: its id, or what to run. */
    fileStatus(p, h = 0.25) {
      const id = landFileId(name, p, h);
      if (LAND_FILES.includes(id)) return `lands/${id}`;
      const near = landFileNear(id);
      if (near) return `lands/${near} (made for another voxel size: its cells that size)`;
      return `needs a bake: these settings have no land file yet. Save the scene, then run: node tools/authoring/landFiles.mjs ${name}`;
    },
  };
}
