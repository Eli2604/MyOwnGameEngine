import { bakeRegion } from './materialLayers.js';

/**
 * Material layers baked off the main thread (objects/materialLayers.js bakeRegionAsync starts it): a mesh, the
 * region and the bake's options in; its maps out (their arrays transferred). Imports nothing bare
 * (scripts/serve.mjs serves workers without an import map).
 */
self.onmessage = (e) => {
  const { id, mesh, k, opts } = e.data;
  try {
    const R = bakeRegion(mesh, k, opts);
    self.postMessage({ id, bake: R }, [R.color.buffer, R.packed.buffer, R.normal.buffer, R.cover.buffer]);
  } catch (err) {
    self.postMessage({ id, error: String(err?.message ?? err) });
  }
};
