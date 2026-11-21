import { extractHolds, indexHolds } from './climbRock.js';

/**
 * A rock's holds (models/climbRock.js extractHolds: ~2.7 s for a 4 × 6 m face) found off the main
 * thread, in a worker (models/climbHolds.worker.js), as soon as the rock is drawn
 * (render/climbRock.js calls prefetchHolds): its frames do not stall while they are found.
 * Until they are there the rock is not offered to the AI's route planning (ai/climbAI.js
 * addClimbLinks skips it; the next rebuild of the squad's grid takes it) and its climbers wait at
 * its foot (sim/climbers.js); you are told to wait a moment (walk/rockClimb.js). Where there is
 * no Worker (node, the tests) they are found where they are asked for, as before.
 *
 *   prefetchHolds(rec)    start finding them (once); rec.holdsPending while they are being found
 *   holdsReady(rec)       found (rec.holds)
 *   holdsNow(rec)         rec.holds, found now if no worker is at it
 */
let worker = null, seq = 0;
const waiting = new Map();
export const HOLDS_WORKER = { on: typeof Worker !== 'undefined', make: () => new Worker(new URL('./climbHolds.worker.js', import.meta.url), { type: 'module' }) };

function theWorker() {
  if (worker) return worker;
  worker = HOLDS_WORKER.make();
  worker.onmessage = (e) => {
    const { id, holds, error } = e.data;
    const rec = waiting.get(id);
    waiting.delete(id);
    if (!rec) return;
    rec.holdsPending = false;
    if (error || !holds) return; // (found where they are asked for, then)
    rec.holds ??= indexHolds({ spec: rec.spec, holds });
    rec.holdsAt = Date.now();
  };
  worker.onerror = () => {
    for (const rec of waiting.values()) rec.holdsPending = false;
    waiting.clear();
    HOLDS_WORKER.on = false;
  };
  return worker;
}

export function prefetchHolds(rec) {
  if (!rec || rec.holds || rec.holdsPending || !HOLDS_WORKER.on) return false;
  try {
    const id = ++seq;
    waiting.set(id, rec);
    rec.holdsPending = true;
    theWorker().postMessage({ id, spec: rec.spec });
    return true;
  } catch {
    rec.holdsPending = false;
    HOLDS_WORKER.on = false;
    return false;
  }
}

export const holdsReady = (rec) => !!rec?.holds;

export function holdsNow(rec) {
  return (rec.holds ??= extractHolds(rec.spec));
}
