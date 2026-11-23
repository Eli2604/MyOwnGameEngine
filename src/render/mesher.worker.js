/**
 * Meshes the world surface's chunks off the main thread (render/meshPool.js): render/mesher.js
 * meshFromSamples on the samples it is sent; the mesh's arrays go back transferred.
 */
import { meshFromSamples } from './mesher.js';

self.postMessage({ ready: true }); // (loaded: render/meshPool.js sends work from now on)

self.onmessage = (ev) => {
  const { id, job } = ev.data;
  try {
    const r = meshFromSamples(job);
    if (!r) return self.postMessage({ id, res: null });
    const { m, e } = r;
    const transfer = [...Object.values(m), e.vert, e.position, e.normal, e.mats, e.corner].map((a) => a.buffer);
    self.postMessage({ id, res: r }, transfer);
  } catch (err) {
    self.postMessage({ id, error: String(err?.stack ?? err) });
  }
};
