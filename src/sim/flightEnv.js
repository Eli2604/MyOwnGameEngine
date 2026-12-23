import { compileRigForces, keyValue, sampleRigForces, G } from './rigForces.js';

/**
 * A flyer in the Rig's physics and environment (FEAT-179, PLAN3 GP; its lift from its rig file, FEAT-201): the
 * dragon, the phoenix, the helicopter fly by their own code (their path, their height, their turns); this is what
 * the environment does to them on top, as a drift its own flight answers:
 *
 *   - its lift: the rig file's clip (`flight` block: `clip`, a `lift` track on each wing or the rotor, keyed over one
 *     beat), played by its own beat's phase, scaled to the weight it holds; the most it gives `liftMax` × its weight
 *     × the air (none in space; in the air × the environment's lift). More gravity than that, or thinner air, and it
 *     sinks; the beat's pulse bobs it.
 *   - the wind (with its gusts): ½ ρ Cd A |u − v| (u − v) on `area` over its mass; its own flight turns it back to
 *     its line at up to `authority` m/s² (else the wind `holdsWind` m/s it still holds against: kq × holdsWind²).
 *   - the custom forces (m/s² a steady force; a push or a hit: a change of speed; a tow: a line to a point), the
 *     environment's drag.
 *   - on the ground (it stands, sits or is parked: or comes down on it): its feet's friction (μ g) holds it till what
 *     pushes it is more; a fall stops there.
 *
 * Pure: no world, no three.js. Its caller moves the flyer by the step's displacement (dp) in its own simulation, so
 * its own code flies on from where it was put.
 *
 *   flightSpec(rig, { k, mass })        its file's `flight` block made ready (null without one)
 *   liftShare(F, phase, beat)           its lift now over the beat's mean (1 gliding or still)
 *   flightAir(env)                      { rho (the air's share: space 0), lift (its lift's share: the air's) }
 *   newFlightState()                    { v, dp, anchor, out }
 *   stepFlightEnv(F, S, E, dt)          one step: S { v, p, ground, airborne, phase, beat, power, anchor } (S.dp, S.out)
 *   flightText(out)                     the readout
 *   bringHome(drift, v, move)           a reset: the environment's drift undone (move(-drift)), its speed 0 → how far it was
 *   jumpedHome(S, p, dp)                its own code put it back (a revive: a jump): the drift's speed 0 → true
 */

export const AIR_RHO = 1.225;

/** The rig file's `flight` block (and its lift clip) at its scale k: null if it has none. mass: its own (kg), else the file's × k³. */
export function flightSpec(rig, { k = 1, mass = null } = {}) {
  const f = rig?.flight;
  if (!f) return null;
  const R = compileRigForces(rig, { k });
  const clip = R.clips[f.clip ?? 'flight'] ?? null;
  const tracks = clip ? clip.tracks.filter((t) => t.kind === 'lift') : [];
  const length = clip?.length || 1;
  // (the beat's mean lift: the sum of its tracks, averaged over the beat)
  let mean = 0;
  const N = 64;
  for (let i = 0; i < N; i++) for (const T of tracks) mean += keyValue(T.kt, T.kv, ((i + 0.5) / N) * length) / N;
  const m = mass ?? (f.mass ?? 100) * k ** 3;
  const area = (f.area ?? 1) * k * k;
  const kq = (0.5 * AIR_RHO * (f.cd ?? 1) * area) / m;
  const holdsWind = f.holdsWind ?? 10;
  return {
    R, clip, tracks, length, mean: mean || 1, mass: m, area, kq,
    liftMax: f.liftMax ?? 1.3, holdsWind, authority: f.authority ?? kq * holdsWind * holdsWind,
    stand: (f.stand ?? 0) * k, mu: f.mu ?? 0.6, recover: f.recover ?? 1.5,
  };
}

const frac = (x) => x - Math.floor(x);

/** Its lift now over the beat's mean: the clip at its beat's phase (0..1), by how hard it beats (0 gliding: 1). */
export function liftShare(F, phase, beat = 1) {
  if (!F?.tracks.length) return 1;
  const t = frac(phase) * F.length;
  let L = 0;
  for (const T of F.tracks) L += keyValue(T.kt, T.kv, t);
  const b = Math.max(0, Math.min(1.5, beat));
  return 1 + b * (L / F.mean - 1);
}

/**
 * The air of an environment (rig/rigWorkbench.js normalizeEnvironment): its share of the sea-level air's, and its
 * lift's share. A flyer's lift is its flight model's (its wings', its rotor's), not the environment's buoyancy: a
 * buoyancy typed in (0 in the air, say) does not drop it; only no air (space) takes its lift away.
 */
export function flightAir(env) {
  const space = env?.environment === 'space';
  return { rho: space ? 0 : 1, lift: space ? 0 : 1 };
}

export const newFlightState = () => ({ v: [0, 0, 0], dp: [0, 0, 0], anchor: null, out: { state: 'holds', need: 1, most: 1, lift: 0, a: [0, 0, 0], wind: 0 } });

/**
 * One step of the environment on a flyer. S: { v (its drift, m/s), p (where it is), ground (y under it),
 * airborne, phase (its beat's, 0..1), beat (how hard: 0..1.5), power (its engine's or rotor's share: 0..1),
 * anchor (a tow's point, or null) }; E: { gravity, rho, lift, wind: [x, y, z] m/s, force: [x, y, z] m/s², drag }.
 * → S, with S.dp (where to move it this step) and S.out { state: 'holds' | 'blown' | 'sinks' | 'down' | 'stands'
 * | 'slides', need (the lift it needs over its weight's), most (the most it gives, the same), lift (N now), a }.
 */
export function stepFlightEnv(F, S, E, dt) {
  const v = S.v, dp = S.dp, out = S.out;
  dp[0] = dp[1] = dp[2] = 0;
  if (!F || !(dt > 0)) return S;
  const g = E.gravity ?? G, rho = E.rho ?? 1, liftK = E.lift ?? 1, power = S.power ?? 1;
  const w = E.wind ?? [0, 0, 0], f = E.force ?? [0, 0, 0], drag = E.drag ?? 0;
  // the wind on it (relative to its drift: blown along, it feels less), the steady force, the tow, the drag
  const rx = w[0] - v[0], ry = w[1] - v[1], rz = w[2] - v[2];
  const rl = Math.hypot(rx, ry, rz);
  const kw = rho * F.kq * rl;
  const d = [kw * rx + f[0] - drag * v[0], kw * ry + f[1] - drag * v[1], kw * rz + f[2] - drag * v[2]];
  if (S.anchor) for (let i = 0; i < 3; i++) d[i] += (S.anchor[i] - S.p[i]) * 1.5 - v[i] * 1.2;
  out.wind = Math.hypot(w[0], w[2]);
  if (S.airborne) {
    // its lift: what holds its weight (no more than it has), its beat's pulse round it
    const most = rho * liftK * F.liftMax * G * power;
    const hold = Math.min(g, most);
    const s = liftShare(F, S.phase ?? 0, S.beat ?? 1);
    d[1] += hold - g;
    // its flight answers: back to its line within its authority (× the air, × its power), up within the lift it has to spare
    const auth = F.authority * rho * liftK * power;
    let cx = -(d[0] - 0) - F.recover * v[0], cz = -d[2] - F.recover * v[2];
    const cl = Math.hypot(cx, cz);
    if (cl > auth) (cx *= auth / cl), (cz *= auth / cl);
    const cy = Math.max(-hold, Math.min(most - hold, -d[1] - F.recover * v[1]));
    const a = out.a;
    a[0] = d[0] + cx;
    a[1] = d[1] + cy + hold * (s - 1);
    a[2] = d[2] + cz;
    for (let i = 0; i < 3; i++) v[i] += a[i] * dt;
    for (let i = 0; i < 3; i++) dp[i] = v[i] * dt;
    out.need = g / G;
    out.most = most / G;
    out.lift = hold * s * F.mass;
    out.state = rho <= 0 ? 'floats' : most < g - 1e-9 ? 'sinks' : Math.hypot(d[0], d[2]) > auth + 1e-9 ? 'blown' : 'holds';
    // the ground under it: a fall stops there (its chest or its skids at its standing height)
    const floor = S.ground + F.stand;
    if (S.p[1] + dp[1] < floor && dp[1] < 0) {
      dp[1] = Math.min(0, floor - S.p[1]);
      v[1] = 0;
      out.state = 'down';
    }
    return S;
  }
  // on the ground: its feet's friction holds it till what pushes it is more; it does not sink into it
  const mu = F.mu * g;
  const a = out.a;
  a[1] = 0;
  v[1] = 0;
  let sliding = false;
  for (const i of [0, 2]) {
    let ai = d[i];
    if (Math.abs(v[i]) < 0.05 && Math.abs(ai) <= mu) {
      v[i] = 0;
      a[i] = 0;
      continue;
    }
    ai -= Math.sign(v[i] || ai) * mu;
    const was = v[i];
    v[i] += ai * dt;
    if (was && Math.sign(v[i]) !== Math.sign(was) && Math.abs(d[i]) <= mu) v[i] = 0; // (friction stops it, not turns it)
    a[i] = ai;
    dp[i] = v[i] * dt;
    sliding ||= v[i] !== 0;
  }
  for (const i of [0, 2]) dp[i] = v[i] * dt;
  out.need = 0;
  out.most = (rho * liftK * F.liftMax * G * power) / G;
  out.lift = 0;
  out.state = sliding ? 'slides' : 'stands';
  return S;
}

/** The lift's samples now (the rig's clip at its phase, scaled to the weight it holds): R.samples, for the arrows and the readout. */
export function sampleLift(F, phase, scale = 1) {
  if (!F?.clip) return 0;
  const n = sampleRigForces(F.R, F.clip.id, 0, frac(phase) * F.length);
  for (let i = 0; i < n; i++) {
    const S = F.R.samples[i];
    S.F *= scale;
    S.value *= scale;
    S.pressure = S.F / S.area;
  }
  return n;
}

/** The readout: "holds: lift 29.4 kN (needs 1.00 × its weight, gives up to 1.40 ×), wind 6.0 m/s". */
export function flightText(out) {
  const kN = (x) => (Math.abs(x) >= 1000 ? `${(x / 1000).toFixed(1)} kN` : `${x.toFixed(0)} N`);
  const what = { holds: 'holds its line', blown: 'blown off its line', sinks: 'sinks: not lift enough', down: 'down on the ground', stands: 'stands', slides: 'slides', floats: 'no air: no lift, no wind; what pushes it, it keeps' }[out.state] ?? out.state;
  return `${what}: lift ${kN(out.lift)} (needs ${out.need.toFixed(2)} × its weight, gives up to ${out.most.toFixed(2)} ×), wind ${out.wind.toFixed(1)} m/s`;
}

/**
 * Reset / revive (WP-B): a flyer blown, pushed or towed away goes home. drift: how far the environment moved it in
 * all ([x, y, z], the sum of its steps' dp); v: its drift's speed; move(dp): moves it in its own simulation. Its place
 * is moved back by the drift and the drift and its speed are zeroed (its own reset may put it at its start as well).
 * → how far it had drifted (m).
 */
export function bringHome(drift, v, move) {
  const d = Math.hypot(drift[0], drift[1], drift[2]);
  if (d > 0) move?.([-drift[0], -drift[1], -drift[2]]);
  drift[0] = drift[1] = drift[2] = 0;
  if (v) v[0] = v[1] = v[2] = 0;
  return d;
}

/**
 * Its own code put it somewhere else since the last step (a revive at its start, a new act: a jump of more than
 * `far` m from where the last step left it, S.last): the environment's drift speed is zeroed then. Notes p in S.last.
 * → true when it jumped.
 */
export function jumpedHome(S, p, far = 8) {
  const L = S.last;
  const jumped = !!L && Math.hypot(p[0] - L[0], p[1] - L[1], p[2] - L[2]) > far;
  if (jumped) S.v[0] = S.v[1] = S.v[2] = 0;
  return jumped;
}
