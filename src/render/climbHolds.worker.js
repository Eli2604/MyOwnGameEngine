import { extractHolds } from '../models/climbRock.js';

/**
 * Finding a rock's holds off the main thread (render/climbHolds.js prefetchHolds): its spec in,
 * its holds out (plain: the spatial hash is built again where they arrive, indexHolds).
 */
self.onmessage = (e) => {
  const { id, spec } = e.data;
  try {
    const H = extractHolds(spec);
    self.postMessage({ id, holds: H.holds });
  } catch (err) {
    self.postMessage({ id, error: String(err?.message ?? err) });
  }
};
