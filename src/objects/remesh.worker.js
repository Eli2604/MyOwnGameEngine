import { remeshMesh } from './remesh.js';

/**
 * Remeshing off the main thread (objects/remesh.js remeshAsync starts it): the mesh and the options in; progress
 * messages, then { result: { mesh, srcFace, wire, stats } } out (its arrays transferred). Imports nothing bare
 * (scripts/serve.mjs serves workers without an import map).
 */
self.onmessage = async (e) => {
  const { id, mesh, opts } = e.data;
  try {
    const R = await remeshMesh(mesh, { ...opts, onProgress: (f, what) => self.postMessage({ id, progress: f, what }) });
    const out = [R.mesh.pos.buffer, R.mesh.idx.buffer, R.mesh.reg.buffer, R.srcFace.buffer];
    if (R.mesh.col) out.push(R.mesh.col.buffer);
    if (R.mesh.uv) out.push(R.mesh.uv.buffer);
    if (R.wire) out.push(R.wire.buffer);
    self.postMessage({ id, result: R }, out);
  } catch (err) {
    self.postMessage({ id, error: String(err?.message ?? err) });
  }
};
