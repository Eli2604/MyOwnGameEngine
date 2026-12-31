/**
 * Builds the world of a place in the background (sim/prebuild.js): as createSimulation builds it,
 * off the main thread. Its typed arrays go back transferred (not copied); the rest is plain data.
 */
import { buildWorld } from './createSimulation.js';
import { packBuilt } from './prebuild.js';
import { loadCityFiles } from '../models/cityBuilding.js';
import { loadSceneLands } from '../files/landFiles.js';
import { loadBuildingFiles, BUILDING_FILES } from '../models/buildingFile.js';
import { registerEntries } from '../objects/modelLibrary.js';

// (the buildings' and props' files the models read (the drone camp's bastions and tents, the braziers …): a worker has
// none of the page's; read once, before the first world)
let buildingFiles = null;

self.onmessage = async (e) => {
  const { id, desc, entries } = e.data;
  try {
    buildingFiles ??= loadBuildingFiles(BUILDING_FILES).catch((err) => console.warn('prebuild: building files', err?.message ?? err));
    await buildingFiles;
    // (its city buildings' files read here first: a worker has none of the page's, models/cityBuilding.js)
    await loadCityFiles(desc);
    // (and its lands' files: files/landFiles.js)
    await loadSceneLands(desc);
    // (the library objects it places, the page's entries of them: none here else, and each stood as the missing sign,
    // objects/sceneEntries.js; WP-PARKS2)
    registerEntries(entries ?? [], { quiet: true });
    const t0 = performance.now();
    const { msg, transfer } = packBuilt(buildWorld(desc));
    msg.id = id;
    msg.ms = performance.now() - t0;
    self.postMessage(msg, transfer);
  } catch (err) {
    self.postMessage({ id, error: String(err?.stack ?? err) });
  }
};
