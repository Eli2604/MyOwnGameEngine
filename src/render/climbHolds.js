import { extractHolds, indexHolds } from '../models/climbRock.js';
import { workers } from '../ui/workers.js';

/**
 * A rock's holds (models/climbRock.js extractHolds: ~2.7 s for a 4 × 6 m face) found off the main
 * thread, in a worker (render/climbHolds.worker.js), as soon as the rock is drawn
 * (render/climbRock.js calls prefetchHolds): its frames do not stall while they are found.
 * Until they are there the rock is not offered to the AI's route planning (ai/climbAI.js
 * addClimbLinks skips it; the next rebuild of the squad's grid takes it) and its climbers wait at
 * its foot (sim/climbers.js); you are told to wait a moment (player/climb.js). Where there is
 * no Worker (node, the tests) they are found where they are asked for, as before.
 *
 *   prefetchHolds(rec)    start finding them (once); rec.holdsPending while they are being found
 *   holdsReady(rec)       found (rec.holds)
 *   holdsNow(rec)         rec.holds, found now if no worker is at it
 */
export const HOLDS_WORKER = { on: typeof Worker !== 'undefined', make: () => new Worker(new URL('./climbHolds.worker.js', import.meta.url), { type: 'module' }) };
// (one of the page's workers: ui/workers.js)
workers.kind('holds', { make: () => HOLDS_WORKER.make(), on: () => HOLDS_WORKER.on, max: 1, perWorker: Infinity });

export function prefetchHolds(rec) {
  if (!rec || rec.holds || rec.holdsPending || !HOLDS_WORKER.on) return false;
  rec.holdsPending = true;
  const id = workers.send('holds', { spec: rec.spec }, [], {
    done: ({ holds }) => {
      rec.holdsPending = false;
      if (!holds) return; // (found where they are asked for, then)
      rec.holds ??= indexHolds({ spec: rec.spec, holds });
      rec.holdsAt = Date.now();
    },
    fail: (e) => {
      rec.holdsPending = false;
      if (!e.cancelled && !e.task) HOLDS_WORKER.on = false;
    },
  });
  if (!id) rec.holdsPending = false;
  return id > 0;
}

export const holdsReady = (rec) => !!rec?.holds;

export function holdsNow(rec) {
  return (rec.holds ??= extractHolds(rec.spec));
}
