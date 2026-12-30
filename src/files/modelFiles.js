/**
 * The models whose definition is a file (FEAT-200, WP-MODELFILES): a place or thing the scenes place by type (the
 * catacombs, the catapult, the church) is its baked shape (a library object: generated/<model>/<hash>, or one entry such
 * as buildings/church) and a model file, public/library/models/<model>.json, holding what the editor and the world need
 * besides the shape: its label, its parameter list (labels, ranges, defaults, options: the editor's knobs), which
 * parameters do not shape it (`free`, `flags`, `bake`) and its behaviour hooks as data (portals, crews, heaters, a
 * record for the simulation; models/fileModel.js applies them, sim/ reads what they make). The list is
 * public/library/models/index.json; a model added there is a file, no code.
 *
 * Read before anything that imports this module runs (top-level await, the pattern of files/simFiles.js): in node from
 * the disk, in the page and a module worker fetched next to it.
 *
 *   MODEL_DEFS           { <model>: its file's JSON } (those read)
 *   modelDef(name)       → its JSON, or null
 *   loadModelFiles()     read them again
 *
 * Pure: no three.js, no DOM.
 */
import { readPublicJson } from './publicFiles.js';

export const MODEL_DIR = 'library/models';
export const MODEL_DEFS = {};

/** Read the index and every model file it lists (again: in place). → MODEL_DEFS */
export async function loadModelFiles() {
  let names = [];
  try {
    names = (await readPublicJson(`${MODEL_DIR}/index.json`)).models ?? [];
  } catch (e) {
    console.warn(`modelFiles: ${MODEL_DIR}/index.json not read: ${e.message}`);
  }
  await Promise.all(names.map(async (n) => {
    try {
      MODEL_DEFS[n] = await readPublicJson(`${MODEL_DIR}/${n}.json`);
    } catch (e) {
      console.warn(`modelFiles: ${MODEL_DIR}/${n}.json not read: ${e.message}`);
    }
  }));
  return MODEL_DEFS;
}

/** A model's file (its JSON), or null when it is not listed or not read. */
export const modelDef = (name) => MODEL_DEFS[name] ?? null;

await loadModelFiles();
