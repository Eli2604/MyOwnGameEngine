/**
 * Scans and point clouds into objects (the 📦 Objects module's Import): a point cloud's file read
 * (PLY with three.js's loader; XYZ / TXT / LAS: objects/pointCloud.js), meshed in a worker
 * (objects/pointCloud.worker.js: normals, a signed distance, marching cubes, decimated, coloured),
 * with progress; where there are no workers, on this thread. → an object mesh (objects/design.js).
 */
import { meshPoints, parseXYZ, parseLAS, CLOUD_EXT } from './pointCloud.js';
import { defaultRegion } from './design.js';

export { CLOUD_EXT };
export const SCAN_WORKER = { on: typeof Worker !== 'undefined', make: () => new Worker(new URL('./pointCloud.worker.js', import.meta.url), { type: 'module' }) };

let worker = null;
let seq = 0;
const jobs = new Map();

function viaWorker(msg, transfer, onProgress) {
  if (!worker) {
    worker = SCAN_WORKER.make();
    worker.onmessage = (e) => {
      const J = jobs.get(e.data.id);
      if (!J) return;
      if (e.data.progress != null) return J.onProgress?.(e.data.progress, e.data.what);
      jobs.delete(e.data.id);
      if (e.data.error) J.fail(new Error(e.data.error));
      else J.ok(e.data.mesh);
    };
    worker.onerror = (e) => {
      for (const J of jobs.values()) J.fail(new Error(e.message || 'the meshing worker failed'));
      jobs.clear();
      worker?.terminate();
      worker = null;
    };
  }
  const id = ++seq;
  return new Promise((ok, fail) => {
    jobs.set(id, { ok, fail, onProgress });
    worker.postMessage({ ...msg, id }, transfer);
  });
}

/** A cloud's points ({ pos, col?, nrm? }) or a file ({ name, data }) meshed. → { mesh (design.js), stats }. */
export async function meshCloud(src, { res = 96, maxTris = 120000, onProgress = () => {} } = {}) {
  const opts = { res, maxTris };
  let M;
  const kind = src.name ? (/\.las$/i.test(src.name) ? 'las' : 'xyz') : null;
  if (SCAN_WORKER.on) {
    try {
      if (kind) {
        const data = src.data instanceof ArrayBuffer ? src.data.slice(0) : new Uint8Array(src.data).slice().buffer;
        M = await viaWorker({ file: { kind, data }, opts }, [data], onProgress);
      } else M = await viaWorker({ cloud: src, opts }, [], onProgress);
    } catch (e) {
      if (!/worker/i.test(e.message)) throw e;
      M = null;
    }
  }
  if (!M) {
    const C = kind ? (kind === 'las' ? parseLAS(new Uint8Array(src.data)) : parseXYZ(new TextDecoder().decode(new Uint8Array(src.data)))) : src;
    M = meshPoints(C, { ...opts, onProgress });
  }
  return { mesh: cloudMesh(M), stats: M.stats };
}

/** A meshed cloud as an object's mesh (one region, its colours). */
export function cloudMesh(M) {
  return { pos: M.pos, idx: M.idx, reg: new Uint8Array(M.idx.length / 3), regions: [{ ...defaultRegion(0), name: 'Scan', material: 'stone' }], col: M.col ?? null, uv: null, texture: null };
}

/** Points from a three.js geometry without faces (a PLY of points). */
export function cloudFromGeometry(g) {
  const p = g.getAttribute('position');
  const c = g.getAttribute('color');
  const n = g.getAttribute('normal');
  const take = (a) => (a ? Float32Array.from({ length: a.count * 3 }, (_, i) => a.array[Math.floor(i / 3) * a.itemSize + (i % 3)]) : undefined);
  return { pos: take(p), ...(c ? { col: take(c) } : {}), ...(n ? { nrm: take(n) } : {}) };
}
