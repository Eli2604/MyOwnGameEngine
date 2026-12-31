/**
 * Builds the world of a place in the background (sim/prebuild.js): as createSimulation builds it,
 * off the main thread. Its typed arrays go back transferred (not copied); the rest is plain data.
 *
 * Its listener is set before anything else runs, its modules imported after (WP-PARKS3, as WP-DESIGNTHUMBS5's drape, hair
 * and climb workers): the place builder's modules wait at their top for files (files/landFiles.js, landMaps, modelFiles,
 * outfits, agents, groups: top-level await), and a module worker hands the messages that came while its modules still
 * wait to whatever listener is set by then; set at the end of this module (after its static imports), a place's first
 * prebuild job, sent as the worker was made, went to none and was never answered. test/workerPool.test.js.
 */
const MODS = Promise.all([import('./createSimulation.js'), import('./prebuild.js'), import('../world/gen/city/cityFiles.js'), import('../files/landFiles.js'), import('../models/buildingFile.js'), import('../objects/modelLibrary.js')]);
// (a module that fails is said by the job that waits for it, not as an unhandled rejection before one comes)
MODS.catch(() => {});

// (the buildings' and props' files the models read (the drone camp's bastions and tents, the braziers …): a worker has
// none of the page's; read once, before the first world)
let buildingFiles = null;

self.onmessage = async (e) => {
  const { id, desc, entries } = e.data;
  try {
    const [{ buildWorld }, { packBuilt }, { loadCityFiles }, { loadSceneLands }, { loadBuildingFiles, BUILDING_FILES }, { registerEntries }] = await MODS;
    buildingFiles ??= loadBuildingFiles(BUILDING_FILES).catch((err) => console.warn('prebuild: building files', err?.message ?? err));
    await buildingFiles;
    // (its city buildings' files read here first: a worker has none of the page's, world/gen/city/cityFiles.js)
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
