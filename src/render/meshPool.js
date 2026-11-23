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
const PER_WORKER = 2;

export class MeshPool {
  constructor(n, make) {
    this.workers = [];
    this.pending = new Map();
    this.seq = 0;
    this.failed = null;
    this.load = [];
    this.loaded = 0;
    for (let k = 0; k < n; k++) {
      const wk = make();
      wk.onmessage = (ev) => this.back(k, ev.data);
      wk.onerror = (ev) => this.fail(String(ev?.message ?? ev));
      this.workers.push(wk);
      this.load.push(0);
    }
  }

  get ready() {
    return !this.failed && this.loaded === this.workers.length;
  }

  get free() {
    if (this.failed) return 0;
    let f = 0;
    for (const l of this.load) f += Math.max(0, PER_WORKER - l);
    return f;
  }

  run(job) {
    if (this.failed) return Promise.reject(new Error(this.failed));
    // (to the least busy worker; the samples go transferred)
    let k = 0;
    for (let i = 1; i < this.load.length; i++) if (this.load[i] < this.load[k]) k = i;
    const id = ++this.seq;
    this.load[k]++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, k });
      this.workers[k].postMessage({ id, job }, [job.sub.data.buffer]);
    });
  }

  back(k, msg) {
    if (msg.ready) {
      this.loaded++;
      return;
    }
    const p = this.pending.get(msg.id);
    if (!p) return;
    this.pending.delete(msg.id);
    this.load[p.k]--;
    if (msg.error) {
      this.fail(msg.error);
      p.reject(new Error(msg.error));
    } else p.resolve(msg.res);
  }

  fail(why) {
    if (this.failed) return;
    this.failed = why;
    console.warn('world surface meshing back on the main thread:', why);
    for (const [, p] of this.pending) p.reject(new Error(why));
    this.pending.clear();
    for (const wk of this.workers) wk.terminate?.();
  }
}

let shared;
/** The shared pool (two workers: the machine has other work), or null where there are no workers. */
export function meshPool() {
  if (shared !== undefined) return shared;
  shared = null;
  if (typeof Worker === 'undefined' || typeof window === 'undefined') return shared;
  if (new URLSearchParams(window.location?.search ?? '').get('meshWorkers') === '0') return shared;
  try {
    shared = new MeshPool(2, () => new Worker(new URL('./mesher.worker.js', import.meta.url), { type: 'module' }));
  } catch (e) {
    console.warn('no mesh workers:', e);
    shared = null;
  }
  return shared;
}

// (started now: their scripts fetched before the scene's assets queue up)
if (typeof window !== 'undefined') meshPool();
