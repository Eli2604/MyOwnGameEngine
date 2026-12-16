import { surfaceBasis, meshNormals, anchorsOf, smoothDirs } from '../sim/bodySculpt.js';

/**
 * A base mesh's shares of the body's layers worked out off the main thread (operator/sculptLayers.js
 * basisOf, the first figure with a build of his own; PLAN3 GK, ENG-81: 0.7–1.9 s on the main thread
 * after a group was placed): its positions, normals, index, regions and skin depths in; its anchors,
 * smoothed directions, shares and mesh normals out (transferred).
 */
self.onmessage = (e) => {
  const { id, base, nrm, index, aG, depth, inward, F } = e.data;
  try {
    const at = depth || inward ? anchorsOf(base, nrm, depth, inward) : null;
    const dn = smoothDirs(nrm, index);
    const W = surfaceBasis(at ?? base, nrm, aG, F, index);
    const meshN = meshNormals(base, index);
    const out = { id, at, dn, W, meshN };
    self.postMessage(out, [dn.buffer, W.buffer, meshN.buffer, ...(at ? [at.buffer] : [])]);
  } catch (err) {
    self.postMessage({ id, error: String(err?.message ?? err) });
  }
};
