import { newFlightState, stepFlightEnv, liftShare } from './flightEnv.js';
import { G } from './rigForces.js';
import { windAt } from './wind.js';
import { groundAt } from '../ai/dragon.js';
import { dragonFlyer, phoenixFlyer, heliFlyer } from '../rig/flyerEnv.js';

/**
 * The flyers' lift in the world's own flight (FEAT-201, FEAT-179): the dragons, the phoenixes and the helicopters
 * of the world (w.dragons, w.phoenixes, w.helis) each step in the same physics as on the Rig's stage
 * (sim/flightEnv.js stepFlightEnv): their lift from their rig file's clip at their own beat's phase against the
 * world's gravity, the world's wind where each is (sim/wind.js windAt: the weather's, with its gusts, the air's
 * own: a rotor's wash, a blast), their own flight answering within its authority; on the ground their feet's or
 * skids' friction. Each is moved by the step's drift in its own simulation (rig/flyerEnv.js: the same adapters as
 * the stage's), so its own code (ai/dragon.js, ai/phoenix.js, ai/helicopter.js) flies on from where it was put.
 * One dead, falling, in ashes or crashed is its own physics' (the adapter's off()).
 *
 *   stepFlyerLift(sim, dt)    each flyer of the world one step (none while w.flyerLift === false)
 *   flyerState(o)             its flight's state (sim/flightEnv.js S: v its drift, out { state, need, most, lift }), or null
 */
const STATE = new WeakMap();
const WIND = {};
const E = { gravity: G, rho: 1, lift: 1, wind: [0, 0, 0], force: [0, 0, 0], drag: 0 };

function flyerOf(o, kind, w) {
  let s = STATE.get(o);
  if (!s) {
    const Y = kind === 'dragon' ? dragonFlyer({ dragon: o, world: w }) : kind === 'phoenix' ? phoenixFlyer({ bird: o }) : heliFlyer({ h: o });
    // (the world's ground under it: the stage's is flat)
    Y.ground = (x, z) => groundAt(w, x, z).y;
    STATE.set(o, (s = { Y, S: newFlightState() }));
  }
  return s;
}

function stepOne(sim, o, kind, dt) {
  const { Y, S } = flyerOf(o, kind, sim.world);
  if (Y.off()) return;
  const F = Y.spec();
  const p = Y.pos();
  if (!F || !p) return;
  S.p = p;
  S.ground = Y.ground(p[0], p[2]);
  S.airborne = Y.airborne();
  S.phase = Y.phase();
  S.beat = Y.beat();
  S.power = Y.power();
  windAt(sim, p[0], p[1], p[2], WIND, { gusts: true });
  E.wind[0] = WIND.vx;
  E.wind[1] = WIND.vy;
  E.wind[2] = WIND.vz;
  stepFlightEnv(F, S, E, dt);
  Y.move(S.dp);
}

/** Each flyer of the world one step in its flight's physics (FEAT-201). */
export function stepFlyerLift(sim, dt) {
  const w = sim.world;
  if (!w || w.flyerLift === false || !(dt > 0)) return;
  for (const d of w.dragons ?? []) stepOne(sim, d, 'dragon', dt);
  for (const f of w.phoenixes ?? []) stepOne(sim, f, 'phoenix', dt);
  for (const h of w.helis ?? []) if (h?.ai?.p ?? h?.p) stepOne(sim, h.ai ?? h, 'heli', dt); // (a world's helicopter: its machine, ai/helicopter.js)
}

/**
 * A world flyer's wing beat now, for the air it pushes (sim/wingWash.js, FEAT-364): { mass (kg), share (its lift
 * now over its weight: its rig file's clip at its beat's phase, the downstroke the most), airborne, p } or null
 * (its own physics has it, or no flight block). kind: 'dragon' | 'phoenix'.
 */
export function flyerBeat(w, o, kind) {
  const { Y } = flyerOf(o, kind, w);
  if (Y.off()) return null;
  const F = Y.spec();
  const p = Y.pos();
  if (!F || !p) return null;
  return { mass: F.mass, share: Math.max(0, liftShare(F, Y.phase(), Y.beat())), airborne: Y.airborne(), p };
}

/** A flyer's flight state now (its drift v, out: holds, blown, sinks, down, stands, slides), or null. */
export const flyerState = (o) => STATE.get(o)?.S ?? null;
