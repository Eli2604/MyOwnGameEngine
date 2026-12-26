import { flightSpec } from '../sim/flightEnv.js';
import { groundAt } from '../ai/dragon.js';
import { rigOf } from './rigFiles.js';
import WASH from '../files/rules/wingWash.json' with { type: 'json' };

/**
 * The flyers on the Rig's stage in its physics and environment (FEAT-179): the dragon, the phoenix and the
 * helicopter each fly by their own code (rig/dragonStage.js, phoenixStage.js, heliStage.js over ai/); what the
 * workbench's environment does to them (rig/rigBench.js through sim/flightEnv.js) needs of each only this:
 *
 *   { spec(),        its rig file's `flight` block at its size and mass (sim/flightEnv.js flightSpec)
 *     airborne(),    in the air (else it stands, sits or is parked: its feet's friction)
 *     pos(),         where it is (its simulation's own [x, y, z], metres)
 *     ground(x, z),  the ground's top under it
 *     phase(),       its beat's phase (0..1: the wings up at 0; a rotor's turn)
 *     beat(),        how hard it beats (0 gliding, 1 flying, more climbing)
 *     power(),       its engine's or rotor's share (1; a rotor spun down less)
 *     move(dp),      moved by the environment's drift: its own code flies on from there
 *     off(),         its own physics has it (dead and falling, ashes, a wreck): the environment leaves it be
 *     span() }       its wings' span (m: src/files/rules/wingWash.json kinds, at its size), for the air it pushes
 *                    (rig/rigWash.js, WP-WASH3); none for the helicopter (its rotor's wash is its own)
 *
 * The Rig's stage calls these (rig/rigBench.js stepFlight), and the world for its own flyers (sim/flyerLift.js,
 * FEAT-201: the same adapters on a world's dragon, phoenix or helicopter, the world's ground under it).
 */
const frac = (x) => x - Math.floor(x);

/** A flyer's spec, kept while its size and mass stay. */
function specOf(name, key) {
  let at = null, F = null;
  return (k = 1, mass = null) => {
    const id = `${k}|${mass}`;
    if (id !== at) (F = flightSpec(rigOf(name, key), { k, mass })), (at = id);
    return F;
  };
}

/** The dragon (rig/dragonStage.js): its chest's point, its flapPhase and flapAmp; on the ground, its feet. */
export function dragonFlyer(st) {
  const spec = specOf('dragon');
  const D = () => st.dragon;
  return {
    name: 'dragon',
    spec: () => spec(D()?.k ?? 1),
    span: () => WASH.kinds.dragon.span * (D()?.k ?? 1),
    airborne: () => D()?.mode === 'air',
    pos: () => D()?.p,
    ground: (x, z) => groundAt(st.world, x, z).y,
    phase: () => frac(D()?.flapPhase ?? 0),
    beat: () => Math.min(1.3, D()?.flapAmp ?? 0),
    power: () => 1,
    off: () => !D() || D().mode === 'dead' || D().mode === 'falling' || D().limp,
    move: (dp) => {
      const d = D();
      if (!d) return;
      for (let i = 0; i < 3; i++) d.p[i] += dp[i];
    },
  };
}

/** The phoenix (rig/phoenixStage.js): its body's point; sitting (on its perch or the ground) its talons hold it. */
export function phoenixFlyer(st) {
  const spec = specOf('phoenix');
  const B = () => st.bird;
  const sitting = () => {
    const b = B();
    return !b || b.state === 'caged';
  };
  return {
    name: 'phoenix',
    spec: () => spec(1),
    span: () => WASH.kinds.phoenix.span,
    airborne: () => !sitting(),
    pos: () => B()?.pos,
    ground: () => st.ground,
    phase: () => frac((B()?.flap ?? 0) / (2 * Math.PI)),
    beat: () => ((B()?.flapRate ?? 0) > 0 ? 1 : 0),
    power: () => 1,
    off: () => !B() || B().state === 'ashes' || B().state === 'reborn' || B().state === 'dead',
    move: (dp) => {
      const b = B();
      if (!b) return;
      b.pos = [b.pos[0] + dp[0], b.pos[1] + dp[1], b.pos[2] + dp[2]];
    },
  };
}

/** The helicopter (rig/heliStage.js): its point (the skids' level), its own mass, its rotor's angle and speed. */
export function heliFlyer(st) {
  const spec = specOf('heli', 'heli');
  const H = () => st.h;
  return {
    name: 'helicopter',
    spec: () => spec(1, H()?.mass ?? null),
    airborne: () => !!H() && !H().landed && H().mode !== 'parked',
    pos: () => H()?.p,
    ground: () => 0,
    phase: () => frac((H()?.rotorAngle ?? 0) / (2 * Math.PI)),
    beat: () => 1,
    power: () => Math.min(1, (H()?.omega ?? 0) ** 2),
    off: () => !H() || H().crashed,
    move: (dp) => {
      const h = H();
      if (!h) return;
      for (let i = 0; i < 3; i++) h.p[i] += dp[i];
    },
  };
}

/**
 * The stage's camera on a flyer the environment moves (FEAT-178): no stage edge holds a flyer back any more, so the
 * camera goes with one that is blown, pushed or towed off (rig/stage.js viewFit), as View › Follow does.
 * chasing: whether it follows now; out: its flight's state (sim/flightEnv.js S.out); v: its drift (m/s, S.v).
 * It starts when the flyer is blown off its line, or drifts faster than 1.5 m/s (a push, a hit, a tow, a fall);
 * it stops once it is all but still again (under 0.3 m/s), the camera left where it went. → whether to follow it.
 */
export function chaseFlyer(chasing, out, v) {
  const s = Math.hypot(v?.[0] ?? 0, v?.[1] ?? 0, v?.[2] ?? 0);
  if (out?.state === 'blown' || s > 1.5) return true;
  return !!chasing && s >= 0.3;
}
