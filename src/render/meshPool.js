/**
 * Workers that mesh the world surface's chunks (render/worldSurface.js remeshAsync; the work
 * itself render/mesher.js meshFromSamples in render/mesher.worker.js). The meshing was the main
 * thread's: a few to 15 ms of most frames where anything changed or the camera moved, and a near
 * place's surface (render/scenery.js) meshed in the background for minutes.
 *
 *   meshPool()      the shared pool, or null where there are no workers (node: the tests mesh in place)
 *   pool.run(job)   a promise of the job's { m, e } (null: nothing there); rejected if the worker failed
 *   pool.free       how many more jobs it takes now (a few per worker: the nearest chunks go first)
 *   pool.ready      every worker has loaded (till then the surfaces mesh on the main thread: the
 *                   workers' scripts wait behind a scene's assets, minutes on a slow link)
 *   pool.failed     a worker failed: the surfaces mesh on the main thread from then on
 *
 * The pool is started as this module loads (in the browser), ahead of the assets.
 */
import { WorkerPool, workers } from '../ui/workers.js';

const PER_WORKER = 2;

/**
 * The mesher's workers as a kind of the page's pool (ui/workers.js; a pool of its own for a test):
 * at most n of them, PER_WORKER jobs on each; the scene's (cancelled when it changes).
 */
export class MeshPool {
  constructor(n, make, pool = null) {
    this.P = pool ?? new WorkerPool({ size: n, on: true });
    this.n = n;
    this.failed = null;
    this.P.kind('mesher', { make, max: n, perWorker: PER_WORKER, on: () => true });
    this.P.warm('mesher', n);
  }

  /** The mesher's workers (their raw Worker objects). */
  get workers() {
    return this.P.live.filter((L) => L.kind.name === 'mesher' && !L.open).map((L) => L.w);
  }

  get ready() {
    if (this.failed) return false;
    this.P.warm('mesher', this.n); // (kept warm: an idle one may have made room for another kind's)
    return this.P.ready('mesher');
  }

  get free() {
    return this.failed ? 0 : Math.max(0, this.P.free('mesher'));
  }

  run(job) {
    if (this.failed) return Promise.reject(new Error(this.failed));
    // (to the least busy worker; the samples go transferred)
    return this.P.run('mesher', { job }, job.sub.thin ? [job.sub.data.buffer, job.sub.thin.buffer] : [job.sub.data.buffer]).then(
      (d) => d.res,
      (e) => {
        if (!e.cancelled) this.fail(e.message);
        throw e;
      },
    );
  }

  fail(why) {
    if (this.failed) return;
    this.failed = why;
    console.warn('world surface meshing back on the main thread:', why);
    this.P.end('mesher', why);
  }
}

let shared;
/** The shared pool (two workers of the page's pool: the machine has other work), or null where there are no workers. */
export function meshPool() {
  if (shared !== undefined) return shared;
  shared = null;
  if (typeof Worker === 'undefined' || typeof window === 'undefined') return shared;
  if (new URLSearchParams(window.location?.search ?? '').get('meshWorkers') === '0') return shared;
  try {
    shared = new MeshPool(2, () => new Worker(new URL('./mesher.worker.js', import.meta.url), { type: 'module' }), workers);
  } catch (e) {
    console.warn('no mesh workers:', e);
    shared = null;
  }
  return shared;
}

// (started now: their scripts fetched before the scene's assets queue up)
if (typeof window !== 'undefined') meshPool();
