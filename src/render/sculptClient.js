import { SCULPT_KINDS, sculptData } from './creatureSculpt.js';
import { workers } from '../ui/workers.js';

/**
 * The creatures' sculpts asked of a worker (render/creatureSculpt.worker.js), so a level of
 * detail is never made on the main thread while the frames run (a fine ape's took 0.4–1.2 s
 * there): render/apes.js and render/monkeys.js ask for all of a scene's builds as soon as its
 * creatures are there (baked while the scene loads) and use each level once it has come. Where
 * there is no Worker (Node, the tests) or it fails, a sculpt is made where it is asked for.
 *
 *   SCULPT_WORKER                 { on, make } (the tests stand a fake one in)
 *   requestSculpt(kind, build, k, done)   asked of the worker (sent its figure's variant: the prims): done(M) when it comes; false: no worker
 *   sculptNow(kind, build, k)     made here and now
 *   sculptStats                   { asked, done, ms (the worker's time), failed }
 */
export const SCULPT_WORKER = { on: typeof Worker !== 'undefined', make: () => new Worker(new URL('./creatureSculpt.worker.js', import.meta.url), { type: 'module' }) };
export const sculptStats = { asked: 0, done: 0, ms: 0, failed: 0 };
// (one of the page's workers, ui/workers.js; a scene's creatures: cancelled when it changes)
workers.kind('sculpt', { make: () => SCULPT_WORKER.make(), on: () => SCULPT_WORKER.on, max: 1, perWorker: Infinity });

export function requestSculpt(kind, build, k, done) {
  if (!SCULPT_WORKER.on) return false;
  const data = sculptData(kind, build);
  if (!data) return false; // (its figure not read yet: render/apes.js and monkeys.js wait for it)
  sculptStats.asked++;
  const id = workers.send('sculpt', { kind, build, k, data }, [], {
    done: ({ M, ms }) => {
      if (!M) {
        sculptStats.failed++;
        done(sculptNow(kind, build, k)); // (made where it is asked for, then)
        return;
      }
      sculptStats.done++;
      sculptStats.ms += ms ?? 0;
      done(M);
    },
    fail: (e) => {
      if (e.cancelled) return; // (the scene changed: nobody waits for it)
      sculptStats.failed++;
      if (!e.task) SCULPT_WORKER.on = false;
      done(sculptNow(kind, build, k));
    },
  });
  if (!id) {
    sculptStats.asked--;
    SCULPT_WORKER.on = false;
  }
  return id > 0;
}

export const sculptNow = (kind, build, k) => SCULPT_KINDS[kind](build, k, sculptData(kind, build));
