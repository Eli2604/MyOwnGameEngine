import { PATCH } from './patches.js';
import { TICK } from './simulation.js';

/**
 * The look bench's warm-up, with the page's loop holding the world (ui/lookBench.js sets state.running false; main.js
 * hands these to it). One call a frame; each does at most `ms` of work, so how far it gets in a frame does not depend on
 * how fast the frames are.
 *
 *   warmWorld(sim, sec, { ms, cam })  -> true once the world has run `sec` of its own time since the first call
 *   warmPatches(patches, cam, { ms }) -> true once no detail patch round `cam` is still warming (sim/patches.js warming)
 *
 * Why (WP-FIREFIX2, round 200): the feast-fire shot was taken with the world as the loading left it. A wood pile lit at
 * the start has no flames in the air until the world has run for a while. The fire's light (render/view.js
 * updateFireLight) is made from the coarse flame field, so with the world at its start it is 0 and the firebox is grey. The
 * fire's detail patch was warmed one update a frame for at most 20 s; on the shooting script's software renderer, with the
 * machine busy, that is fewer than the 9 updates it needs, so the coarse pile (the hood) was drawn.
 */
const clock = () => globalThis.performance?.now?.() ?? Date.now();

/**
 * Run the world on, a fixed step at a time, for at most `ms` this call, until `sec` of its time have passed since the first
 * call (kept on the sim: sim.benchWarm). The detail patches round `cam` follow it, as the page's loop has them do.
 */
export function warmWorld(sim, sec, { ms = Infinity, cam = null } = {}) {
  if (!sim?.world || !(sec > 0)) return true;
  const w = sim.world;
  const W = (sim.benchWarm ??= { from: w.time });
  const until = W.from + sec - 1e-6;
  const t0 = clock();
  while (w.time < until && clock() - t0 < ms) {
    const t = w.time;
    sim.tick(TICK.dt, { rate: 1, maxSteps: 1 });
    if (!(w.time > t)) break; // (the GPU's air step not back yet: the rest on the next frame)
  }
  if (cam && sim.patches?.enabled) sim.patches.update(cam, PATCH.work);
  return w.time >= until;
}

/** Wake and advance the detail patches round `cam` (one update at least, more within `ms`) until none is warming. */
export function warmPatches(patches, cam, { ms = 0, work = PATCH.work } = {}) {
  if (!patches) return true;
  const t0 = clock();
  do patches.update(cam, work);
  while (patches.warming().length && clock() - t0 < ms);
  return patches.warming().length === 0;
}
