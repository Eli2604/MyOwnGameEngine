/**
 * A man's hair's shells or cards made off the main thread (operator/hairGroom.js, the first time a face and a
 * groom meet; PLAN3 GL, ENG-81: ~0.2 s each on the page's thread after a group was placed): the face's arrays,
 * his looks and the job in (hairBuild.js hairArrays), the arrays out (transferred).
 *
 * Its listener set first, hairBuild.js imported after (WP-DESIGNTHUMBS5): its modules wait at their top for the rig files
 * (rig/rigFiles.js, top-level await), and a job that came meanwhile went to no listener, never answered (as the drape
 * worker's: sim/clothDrape.worker.js).
 */
const MOD = import('./hairBuild.js');

self.onmessage = async (e) => {
  const { id } = e.data;
  try {
    const { hairArrays, hairBuffers } = await MOD;
    const t0 = performance.now();
    const r = hairArrays(e.data);
    self.postMessage({ id, r, ms: performance.now() - t0 }, hairBuffers(r));
  } catch (err) {
    self.postMessage({ id, error: String(err?.message ?? err) });
  }
};
