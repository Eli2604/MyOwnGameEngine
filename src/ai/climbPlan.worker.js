/**
 * Reading a route off the main thread (ai/climbPlan.js requestPlan): the rock's holds and the
 * climber's stance in, his planned route out (its holds by their ids).
 *
 * Its listener set first, its modules imported after (WP-DESIGNTHUMBS5): they wait at their top for the rig files
 * (rig/rigFiles.js, top-level await), and a job that came meanwhile went to no listener, never answered (as the drape
 * worker's: sim/clothDrape.worker.js).
 */
const MOD = Promise.all([import('../models/climbRock.js'), import('./climbPlan.js')]);

self.onmessage = async (e) => {
  const { id, spec, holds } = e.data;
  try {
    const [{ indexHolds }, { planPlain, planToPlain }] = await MOD;
    const H = indexHolds({ spec, holds: holds.map((h) => ({ ...h, broken: false })) });
    const J = planPlain(H, e.data);
    while (!J.step(1e9));
    self.postMessage({ id, result: planToPlain(J.result) });
  } catch (err) {
    self.postMessage({ id, error: String(err?.message ?? err) });
  }
};
