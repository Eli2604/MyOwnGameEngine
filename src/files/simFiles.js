/**
 * The files the simulation reads while it builds a world (FEAT-226): it cannot wait for a file then, so they are read
 * before anything that imports this module runs (it waits for them at its end, top-level await, so its importers do:
 * the pattern of rig/rigFiles.js and people/kit/outfits.js, through files/publicFiles.js readPublicJson). In node from
 * the disk, in the page and a module worker fetched next to it. A new table the simulation reads is a line in
 * SIM_FILES and a file in public/library/tables/.
 *
 *   SIM_FILES          { <name>: its path under public/ }
 *   simFile(name)      → its JSON, read at start (throws with the reason when it was not read)
 *   loadSimFiles(names?)  read them again (in place: a module holding simFile(name)'s object sees the new one only if
 *                      it asks again)
 *
 * Pure: no three.js, no DOM.
 */
import { readPublicJson } from './publicFiles.js';

export const SIM_FILES = {
  // the furniture and the things of a house as rigid bodies (files/furniturePieces.js)
  furniturePieces: 'library/tables/furniture-pieces.json',
  // the kit's tables a figure's gear reads (ai/agentKit.js)
  kit: 'library/tables/kit.json',
  // the pieces the city's rooms are furnished with (files/roomPieces.js; FEAT-489 stage 1, WP-CITYFILES1)
  roomPieces: 'library/tables/room-pieces.json',
  // what a city building's room holds by its kind (files/roomLayouts.js; FEAT-489 stage 2, WP-CITYFILES2)
  roomLayouts: 'library/tables/room-layouts.json',
};

const READ = {};
const FAILED = {};

/** Read the files (all, or the names given) again. → { <name>: its JSON } of those read. */
export async function loadSimFiles(names = Object.keys(SIM_FILES)) {
  await Promise.all(names.map(async (n) => {
    try {
      READ[n] = await readPublicJson(SIM_FILES[n]);
      delete FAILED[n];
    } catch (e) {
      FAILED[n] = e.message;
      console.warn(`simFiles: ${SIM_FILES[n]} not read: ${e.message}`);
    }
  }));
  return READ;
}

/** A file read at start, by its name in SIM_FILES. */
export function simFile(name) {
  if (READ[name]) return READ[name];
  throw new Error(SIM_FILES[name] ? `simFiles: ${SIM_FILES[name]} not read${FAILED[name] ? ` (${FAILED[name]})` : ''}` : `simFiles: no file '${name}'`);
}

await loadSimFiles();
