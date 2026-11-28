import { booleanMesh } from './csg.js';

/**
 * Booleans off the main thread (objects/csg.js booleanAsync starts it): two meshes and the operation
 * in; progress messages, then the mesh out (its arrays transferred). Imports nothing bare
 * (scripts/serve.mjs serves workers without an import map).
 */
self.onmessage = (e) => {
  const { id, a, b, op } = e.data;
  try {
    const M = booleanMesh(a, b, op, { onProgress: (f, what) => self.postMessage({ id, progress: f, what }) });
    const out = [M.pos.buffer, M.idx.buffer, M.reg.buffer];
    if (M.col) out.push(M.col.buffer);
    if (M.uv) out.push(M.uv.buffer);
    self.postMessage({ id, mesh: M }, out);
  } catch (err) {
    self.postMessage({ id, error: String(err?.message ?? err) });
  }
};
