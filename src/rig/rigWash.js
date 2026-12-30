import WASH from '../files/rules/wingWash.json' with { type: 'json' };
import { washSource, washAtGround } from '../sim/wingWash.js';
import { washAirAt } from '../sim/shake.js';
import { liftShare, flightAir } from '../sim/flightEnv.js';

/**
 * The wing wash on the Rig's stage (FEAT-364, WP-WASH3): a flyer on the stage (the dragon, the phoenix, and a bird of
 * the library standing in, WP-WASH4: their rig/flyerEnv.js adapters, rig/birdFlyer.js a bird's, its lift by its act: Y.share, its speed
 * gliding: Y.vel) flying in the workbench's environment pushes the stage's ground as a flyer in the world
 * does, by the same source (sim/wingWash.js washSource: by momentum over its wing disc, its downstroke by its rig
 * file's lift clip, sim/flightEnv.js liftShare) and the same wall jet (sim/shake.js washAirAt): what lies there
 * (View › Ground's soil: dust and sand a cloud, powder snow, grass its leaves; mud and wet ground nothing; rain wets
 * it) puffed up and carried out along the ground, spray off the sea. Its weight by the environment's gravity, its air
 * by its density (none in space; none in the air, no ground under it). Only while it flies: nothing is done
 * otherwise. The numbers: src/files/rules/wingWash.json `rig`.
 *
 * Pure (no three.js): rig/rigBench.js draws the puffs (its Burst) at the stage's place of each.
 *
 *   rigWashOn(env)                           does this environment run the wash (rig/rigWorkbench.js normalizeEnvironment)
 *   newRigWash()                             its state
 *   stepRigWash(S, { flyer, env, soil, dt, rand })
 *                                            → { src (the source, sim/wingWash.js's shape, or null), U (m/s at the
 *                                              ground), what ('dust' | 'snow' | 'leaf' | 'spray' | null), puffs: [{ p,
 *                                              v, kind, k, color }] } in the flyer's own simulation's coordinates
 */
const R = WASH.rig;
const NONE = Object.freeze({ src: null, U: 0, what: null, puffs: Object.freeze([]) });

/** Does the environment run the wash: one with a ground or a sea under it (R.envs), weight (gravity) and air. */
export function rigWashOn(env) {
  if (!env || !R.envs.includes(env.environment ?? 'land')) return false;
  return (env.gravity ?? WASH.g) > 0 && flightAir(env).rho > 0;
}

export const newRigWash = () => ({ t: 0, acc: 0, last: null, src: null, U: 0, what: null });

/** What the wash lifts off the stage's ground here: the soil's (or the sea's spray), null for none. */
function lifted(env, soil) {
  if (env.environment === 'sea') return 'spray';
  const s = soil ?? R.soil;
  const what = s in R.soils ? R.soils[s] : R.soils[R.soil];
  // (rain wets the ground: its dust and leaves stay; snow is snow)
  if (what && what !== 'snow' && R.wetWeathers.includes(env.weather)) return null;
  return what;
}

/** One step of the stage's wash (see above). rand: () → 0..1 (Math.random on the stage, a seeded one in a test). */
export function stepRigWash(S, { flyer: Y, env, soil = null, dt = 0, rand = Math.random } = {}) {
  if (!S || !Y || !rigWashOn(env) || Y.off?.() || !Y.airborne?.()) {
    if (S) (S.src = null), (S.last = null), (S.t = 0);
    return NONE;
  }
  S.t += dt;
  if (S.t < R.every) return { src: S.src, U: S.U, what: S.what, puffs: [] };
  const span = Math.min(S.t, 0.5);
  S.t = 0;
  const F = Y.spec?.();
  const p = Y.pos?.();
  const wingSpan = Y.span?.() ?? WASH.kinds[Y.name]?.span;
  if (!F || !p || !(wingSpan > 0)) return NONE;
  // (its speed from its place; a bird gliding on the spot its own: rig/birdFlyer.js)
  const v = Y.vel?.() ?? (S.last ? [0, 1, 2].map((k) => (p[k] - S.last[k]) / span) : [0, 0, 0]);
  S.last = [p[0], p[1], p[2]];
  // (its lift by its rig file's clip, a bird's by what its wings do (Y.share); its weight by the environment's
  // gravity, the wash by its air's density: vi ~ √(W / ρ))
  const lift = Y.share ? Y.share() : liftShare(F, Y.phase?.() ?? 0, Y.beat?.() ?? 1);
  const share = (Math.max(0, lift) * (env.gravity ?? WASH.g)) / WASH.g / Math.max(0.05, flightAir(env).rho);
  const src = washSource({ ground: (x, z) => Y.ground(x, z), ref: Y, kind: Y.name ?? 'flyer', p, mass: F.mass, R: wingSpan / 2, share, v });
  S.src = src;
  S.U = src ? washAtGround(src) : 0;
  S.what = src ? lifted(env, soil) : null;
  if (!src || !S.what) return { src, U: S.U, what: S.what, puffs: [] };
  const U0 = S.what === 'spray' ? WASH.water.sprayU : S.what === 'leaf' ? R.leafU : WASH.dust.U;
  if (S.U <= U0) return { src, U: S.U, what: S.what, puffs: [] };
  const A = src.air;
  S.acc += R.rate * Math.PI * A.R * A.R * (S.U - U0) * span;
  const n = Math.min(R.maxPuffs, Math.floor(S.acc));
  S.acc = Math.min(S.acc - n, 1);
  const k = Math.max(0.5, Math.min(3, A.R / 2));
  const color = R.colors[S.what === 'dust' ? (soil === 'sand' ? 'sand' : 'dust') : S.what];
  const puffs = [];
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2;
    const r = A.R * (R.r0 + (R.r1 - R.r0) * rand());
    const P = [src.p[0] + r * Math.cos(a), src.p[1] + 0.15, src.p[2] + r * Math.sin(a)];
    const w = washAirAt(src, P, [0, 0, 0]);
    w[1] = Math.max(w[1], 0) + R.lift * S.U * (S.what === 'leaf' ? 2 : 1);
    puffs.push({ p: P, v: w, kind: S.what, k, color });
  }
  return { src, U: S.U, what: S.what, puffs };
}
