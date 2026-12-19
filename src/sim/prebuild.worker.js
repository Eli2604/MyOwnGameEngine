/**
 * Builds the world of a place in the background (sim/prebuild.js): as createSimulation builds it,
 * off the main thread. Its typed arrays go back transferred (not copied); the rest is plain data.
 */
import { buildWorld } from './createSimulation.js';
import { packBuilt } from './prebuild.js';
import { loadCityFiles } from '../models/cityBuilding.js';

self.onmessage = async (e) => {
  const { id, desc } = e.data;
  try {
    // (its city buildings' files read here first: a worker has none of the page's, models/cityBuilding.js)
    await loadCityFiles(desc);
    const t0 = performance.now();
    const { msg, transfer } = packBuilt(buildWorld(desc));
    msg.id = id;
    msg.ms = performance.now() - t0;
    self.postMessage(msg, transfer);
  } catch (err) {
    self.postMessage({ id, error: String(err?.stack ?? err) });
  }
};
