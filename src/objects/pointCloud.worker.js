import { meshPoints, parseXYZ, parseLAS } from './pointCloud.js';

/**
 * Point clouds meshed off the main thread (objects/scan.js starts it): a cloud (or its file's bytes
 * and kind: 'xyz' text, 'las' bytes) and the options in; progress messages, then the mesh out (its
 * arrays transferred). Imports nothing bare (scripts/serve.mjs serves workers without an import map).
 */
self.onmessage = (e) => {
  const { id, cloud, file, opts } = e.data;
  try {
    const C = cloud ?? (file.kind === 'las' ? parseLAS(new Uint8Array(file.data)) : parseXYZ(new TextDecoder().decode(new Uint8Array(file.data))));
    const M = meshPoints(C, { ...opts, onProgress: (f, what) => self.postMessage({ id, progress: f, what }) });
    const out = [M.pos.buffer, M.idx.buffer];
    if (M.col) out.push(M.col.buffer);
    self.postMessage({ id, mesh: M }, out);
  } catch (err) {
    self.postMessage({ id, error: String(err?.message ?? err) });
  }
};
