import { SCULPT_KINDS } from './creatureSculpt.js';

/**
 * The creatures' sculpts asked of a worker (render/creatureSculpt.worker.js), so a level of
 * detail is never made on the main thread while the frames run (a fine ape's took 0.4–1.2 s
 * there): render/apes.js and render/monkeys.js ask for all of a scene's builds as soon as its
 * creatures are there (baked while the scene loads) and use each level once it has come. Where
 * there is no Worker (Node, the tests) or it fails, a sculpt is made where it is asked for.
 *
 *   SCULPT_WORKER                 { on, make } (the tests stand a fake one in)
 *   requestSculpt(kind, build, k, done)   asked of the worker: done(M) when it comes; false: no worker
 *   sculptNow(kind, build, k)     made here and now
 *   sculptStats                   { asked, done, ms (the worker's time), failed }
 */
export const SCULPT_WORKER = { on: typeof Worker !== 'undefined', make: () => new Worker(new URL('./creatureSculpt.worker.js', import.meta.url), { type: 'module' }) };
export const sculptStats = { asked: 0, done: 0, ms: 0, failed: 0 };
let worker = null, seq = 0;
const waiting = new Map();

function theWorker() {
  if (worker) return worker;
  worker = SCULPT_WORKER.make();
  worker.onmessage = (e) => {
    const { id, M, error, ms } = e.data;
    const job = waiting.get(id);
    waiting.delete(id);
    if (!job) return;
    if (error || !M) {
      sculptStats.failed++;
      // (made where it is asked for, then)
      job.done(sculptNow(job.kind, job.build, job.k));
      return;
    }
    sculptStats.done++;
    sculptStats.ms += ms ?? 0;
    job.done(M);
  };
  worker.onerror = () => {
    SCULPT_WORKER.on = false;
    const jobs = [...waiting.values()];
    waiting.clear();
    for (const j of jobs) j.done(sculptNow(j.kind, j.build, j.k));
  };
  return worker;
}

export function requestSculpt(kind, build, k, done) {
  if (!SCULPT_WORKER.on) return false;
  try {
    const id = ++seq;
    waiting.set(id, { kind, build, k, done });
    sculptStats.asked++;
    theWorker().postMessage({ id, kind, build, k });
    return true;
  } catch {
    SCULPT_WORKER.on = false;
    waiting.clear();
    return false;
  }
}

export const sculptNow = (kind, build, k) => SCULPT_KINDS[kind](build, k);
