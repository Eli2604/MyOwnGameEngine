import { shapeHandArrays, handBuffers } from './handShapeBuild.js';

/**
 * A hand design's mesh made off the main thread (FEAT-378, WP-HANDS3; operator/handSculpt.js shapedHands: ~130 ms on the
 * page's thread the first time a design was met): the bare hands' (or gloves') arrays, the rig's chains and the rules in
 * (handShapeBuild.js shapeHandArrays), the moved positions and the long nails' plates out (transferred).
 */
self.onmessage = (e) => {
  const { id } = e.data;
  try {
    const t0 = performance.now();
    const r = shapeHandArrays(e.data);
    self.postMessage({ id, r, ms: performance.now() - t0 }, handBuffers(r));
  } catch (err) {
    self.postMessage({ id, error: String(err?.message ?? err) });
  }
};
