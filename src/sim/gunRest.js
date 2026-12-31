import { shoot } from './wounds.js';
import { tuned } from '../rig/rigTuning.js';
import { rigOf } from '../rig/rigFiles.js';
import { rigRoutine, stepRoutine } from '../rig/rigRoutines.js';

/** The kind's numbers (its rig file's tuning: public/examples/rigs/gun-rest.rig.json); a placed one's own as it was built (G.tune). */
export const GUN_REST = tuned('gun-rest#gunRest');
/** Its routine (PLAN3 HH, R4): its rig file's events, a timer that throws a round; a placed one's own as it was built (G.events). */
const KIND_EVENTS = rigOf('gun-rest', 'gunRest').events ?? [];
/** (each placed one's routine: kept off the world's data, which is saved and sent as it is) */
const ROUTINES = new WeakMap();

/**
 * The firing points on a range (library/models/gunRest.json; w.gunRests): each fires a round at its next aim point by its
 * routine (its rig file's timer: every `every` s after its first-shot delay; a little scatter: `spread` rad), from its
 * muzzle over the bench. What the round does is sim/ballistics.js's. The shot's events (the report, the strike, a
 * ricochet's whine) are the ordinary ones: the sound and the impact effects follow.
 */
export function stepGunRests(sim, dt) {
  const w = sim.world;
  for (const G of w.gunRests ?? []) {
    if (!(G.every > 0) || !G.aims?.length) continue;
    let R = ROUTINES.get(G);
    if (!R) {
      const T = G.tune ?? GUN_REST;
      R = rigRoutine(G.events ?? KIND_EVENTS, { self: G, ctx: { every: G.every, firstShot: T.firstShot }, host: { sim: () => sim, throw: () => fire(sim, G) } });
      ROUTINES.set(G, R);
    }
    stepRoutine(R, dt);
  }
}

/** A round at its next aim point. */
function fire(sim, G) {
  const T = G.tune ?? GUN_REST;
  const k = (G.next = ((G.next ?? -1) + 1) % G.aims.length);
  const a = G.aims[k];
  const d = [a[0] - G.p[0], a[1] - G.p[1], a[2] - G.p[2]];
  const l = Math.hypot(d[0], d[1], d[2]) || 1;
  const s = G.spread ?? 0;
  const dir = [d[0] / l + (sim.rand() - 0.5) * 2 * s, d[1] / l + (sim.rand() - 0.5) * 2 * s, d[2] / l + (sim.rand() - 0.5) * 2 * s];
  // (out of the muzzle, past the bench's own voxels)
  const from = [G.p[0] + dir[0] * T.muzzleOut, G.p[1] + dir[1] * T.muzzleOut, G.p[2] + dir[2] * T.muzzleOut];
  G.last = shoot(sim, from, dir, { weapon: G.weapon ?? 'rifle', range: T.range });
  G.shots = (G.shots ?? 0) + 1;
}
