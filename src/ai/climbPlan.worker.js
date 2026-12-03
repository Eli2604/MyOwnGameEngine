import { indexHolds } from '../models/climbRock.js';
import { planPlain, planToPlain } from './climbPlan.js';

/**
 * Reading a route off the main thread (ai/climbPlan.js requestPlan): the rock's holds and the
 * climber's stance in, his planned route out (its holds by their ids).
 */
self.onmessage = (e) => {
  const { id, spec, holds } = e.data;
  try {
    const H = indexHolds({ spec, holds: holds.map((h) => ({ ...h, broken: false })) });
    const J = planPlain(H, e.data);
    while (!J.step(1e9));
    self.postMessage({ id, result: planToPlain(J.result) });
  } catch (err) {
    self.postMessage({ id, error: String(err?.message ?? err) });
  }
};
