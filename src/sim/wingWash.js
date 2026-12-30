import RULES from '../files/rules/wingWash.json' with { type: 'json' };
import { flyerBeat } from './flyerLift.js';
import { birdWing } from './animals.js';
import { surfaceY } from './ground.js';
import { raiseDust } from './groundDust.js';
import { MATERIALS } from './materials.js';
import { F_LIQUID } from './world.js';

/**
 * Wing beats push the air (FEAT-364). A flyer holds its weight W up by throwing air down: by momentum, over its
 * wing disc A = π (span / 2)², the air goes down at vh = √(W / (2 ρ A)) when it hovers; flying on at V it meets
 * more air and needs less (vi² = (√(V⁴ + 4 vh⁴) − V²) / 2, Glauert's); on the downstroke it carries more than its
 * weight (vi with the square root of its lift's share now). Near the ground the wash turns outward along it (a
 * wall jet, as a rotor's: sim/shake.js airShakeAt), weaker the higher it flies (e^(−alt / 2R)); the wake shed
 * up there lands behind it (alt / vi later).
 *
 * One source a flyer, gathered every RULES.every s into w.wingSrc, which sim/shake.js gathers with the rotors
 * (its `air: { type: 'wing', R, vi, kH }`): so airAt (sim/airAt.js) has it, and with it the sand (sim/sand.js),
 * the dust (sim/groundDust.js), the rain and snow falling (render/rain.js), the grass and the trees (render/
 * shakeFx.js), and the water (sim/airOverWater.js). A flock's birds in the air are one source: their weights
 * over their discs' summed area, round their middle. Off dry loose ground (dust, sand, powder snow) a wash
 * strong enough raises a cloud (sim/groundDust.js raiseDust). The numbers: src/files/rules/wingWash.json.
 *
 *   inducedVelocity(m, span, V, share)   the wash's speed (m/s) of a flyer of m kg and span m at V m/s
 *   wingSources(sim)                     the sources now (gathered)
 *   stepWingWash(sim, dt)                each step (sim/simulation.js): w.wingSrc, every RULES.every s; the dust
 *   washDust(sim, s, span)               the cloud one source raises in span s (kg)
 *   washSource({ ground, p, mass, R, share, v })   one source off a flyer anywhere (the Rig's stage: rig/rigWash.js)
 *   birdLift(act, hz, t, seed)           a bird's lift over its weight now by what its wings do (and its beat's pulse)
 */
export const WING = RULES;
const TAU = Math.PI * 2;
const frac = (x) => x - Math.floor(x);

/** The wash (m/s): the induced velocity of a flyer of m kg, its wing disc span m across, at V m/s forward, its lift share × its weight. */
export function inducedVelocity(m, span, V = 0, share = 1) {
  const R = span / 2;
  if (!(m > 0) || !(R > 0)) return 0;
  const vh2 = (Math.max(0, share) * m * RULES.g) / (2 * RULES.rho * Math.PI * R * R);
  const V2 = V * V;
  return Math.sqrt(Math.max(0, (Math.sqrt(V2 * V2 + 4 * vh2 * vh2) - V2) / 2));
}

/** Ground effect (0..1): how much of the wash reaches the ground from alt m under a disc of radius R (as a rotor's: sim/shake.js). */
export const groundEffect = (alt, R) => Math.exp(-Math.max(0, alt) / (2 * R));

// each flyer's last place and time (its speed from them)
const LAST = new WeakMap();
function speedOf(ref, p, now) {
  const L = LAST.get(ref);
  LAST.set(ref, { p: p.slice(), t: now });
  if (!L || !(now > L.t)) return [0, 0, 0];
  const dt = now - L.t;
  if (dt > 1) return [0, 0, 0];
  return [(p[0] - L.p[0]) / dt, (p[1] - L.p[1]) / dt, (p[2] - L.p[2]) / dt];
}

/**
 * A bird's lift over its weight now (its wash's share): by its act (RULES.birdShare: beating hard to climb off, flaring
 * to land), on a slow beat (hz up to RULES.pulseMaxHz) pulsing over it, the downstroke the most; faster the air takes
 * its mean. t: the time (s), seed: its beat's own offset (0..1). The world's birds and a bird standing in on the Rig's
 * stage (rig/flyerEnv.js birdFlyer) alike.
 */
export function birdLift(act, hz = 0, t = 0, seed = 0) {
  let share = RULES.birdShare[act] ?? 1;
  if (hz > 0 && hz <= RULES.pulseMaxHz) share *= Math.max(0.1, 1 + RULES.birdPulse * Math.cos(TAU * frac(t * hz + seed)));
  return share;
}

/** One source: a disc of radius R at p (its middle, m), its weight carried (kg × share), its velocity v. */
function source(w, ref, kind, p, m, R, share, v, n = 1) {
  return washSource({ ground: (x, z, near) => surfaceY(w, x, z, near), ref, kind, p, mass: m, R, share, v, n });
}

/**
 * One wash source off a flyer anywhere (the world's; the Rig's stage's, rig/rigWash.js): ground(x, z, near) the
 * ground's top there, p its disc's middle, mass (kg), R its disc's radius (m), share its lift over its weight now,
 * v its velocity (m/s). → the source as w.wingSrc holds them, or null (too weak at the ground).
 */
export function washSource({ ground, ref = null, kind = 'flyer', p, mass: m, R, share = 1, v = [0, 0, 0], n = 1 }) {
  const gy = ground(p[0], p[2], 0);
  const alt = Math.max(0, p[1] - gy);
  const V = Math.hypot(v[0], v[2]);
  const vi = inducedVelocity(m, 2 * R, V, share);
  const kH = groundEffect(alt, R);
  if (vi * kH < RULES.minWash) return null;
  // (the wake shed up there lands behind it: alt / vi later)
  const lag = Math.min(RULES.lagMax, alt / Math.max(vi, 0.5));
  const x = p[0] - v[0] * lag, z = p[2] - v[2] * lag;
  return { kind: 'wing', flyer: kind, p: [x, ground(x, z, gy), z], hub: p.slice(), alt, mass: m, share, n, air: { type: 'wing', R, vi, kH }, ref, moving: true };
}

/** The wing sources now: the dragons and phoenixes by their rig files' beats, the birds in the air (a flock as one). */
export function wingSources(sim) {
  const w = sim.world ?? sim;
  const now = w.time ?? 0;
  const out = [];
  const K = RULES.kinds;
  for (const [list, kind] of [[w.dragons, 'dragon'], [w.phoenixes, 'phoenix']]) {
    for (const o of list ?? []) {
      const b = flyerBeat(w, o, kind);
      if (!b?.airborne) continue;
      const span = (K[kind]?.span ?? 2) * (kind === 'dragon' ? o.k ?? 1 : 1);
      const s = source(w, o, kind, b.p, b.mass, span / 2, b.share, speedOf(o, b.p, now));
      if (s) out.push(s);
    }
  }
  // the birds in the air, by flock: their weights over their discs' summed area, round their middle
  const flocks = new Map();
  for (const a of w.animals ?? []) {
    const B = a.air ? birdWing(a) : null;
    if (!B || !a.p) continue;
    const share = birdLift(a.anim, B.hz, now, a.seed ?? 0);
    const v = a.vel ?? [0, 0, 0];
    let F = flocks.get(B.flock);
    if (!F) flocks.set(B.flock, (F = { ref: a, n: 0, m: 0, A: 0, W: 0, p: [0, 0, 0], v: [0, 0, 0] }));
    F.n++;
    F.m += B.kg;
    F.W += B.kg * share;
    F.A += (B.span / 2) ** 2;
    for (let k = 0; k < 3; k++) {
      F.p[k] += a.p[k];
      F.v[k] += v[k];
    }
  }
  for (const F of flocks.values()) {
    for (let k = 0; k < 3; k++) {
      F.p[k] /= F.n;
      F.v[k] /= F.n;
    }
    const s = source(w, F.ref, F.n > 1 ? 'flock' : 'bird', F.p, F.m, Math.sqrt(F.A), F.W / F.m, F.v, F.n);
    if (s) out.push(s);
  }
  // (the strongest at the ground first, a few at most)
  if (out.length > RULES.maxSources) {
    out.sort((a, b) => b.air.vi * b.air.kH * b.air.R - a.air.vi * a.air.kH * a.air.R);
    out.length = RULES.maxSources;
  }
  return out;
}

/** The ground under (x, z): its top voxel's material and colour (0..1), and whether it is wet (liquid on it), or null. */
function groundTop(w, x, z) {
  const h = w.h;
  if (!(h > 0) || !w.colTop) return null;
  const ix = Math.floor(x / h), iz = Math.floor(z / h);
  if (ix < 0 || iz < 0 || ix >= w.nx || iz >= w.nz) return null;
  const top = w.colTop[ix + w.nx * iz];
  if (top < 0) return null;
  const gi = ix + w.nx * (top + w.ny * iz);
  const tint = w.tint ? [w.tint[gi * 3] / 255, w.tint[gi * 3 + 1] / 255, w.tint[gi * 3 + 2] / 255].map((c) => c * c) : null;
  return { mat: MATERIALS[w.mat?.[gi]]?.name ?? '', wet: !!(w.flags?.[gi] & F_LIQUID), y: (top + 1) * h, color: tint };
}

/** The snow lying at (x, z) (m: sim/snow.js's field), 0 where none. */
function snowAt(w, x, z) {
  const S = w.snow;
  if (!S?.depth || !(S.sh > 0)) return 0;
  const X = Math.floor(x / S.sh), Z = Math.floor(z / S.sh);
  if (X < 0 || Z < 0 || X >= S.sx || Z >= S.sz) return 0;
  return S.depth[X + S.sx * Z] || 0;
}

const WETS = new Set(['mud', 'water', 'seaWater']);

/** The cloud (kg) a wash raises off dry loose ground (dust, sand, powder snow) in span s. */
export function washDust(sim, s, span) {
  const w = sim.world ?? sim;
  const A = s.air;
  const D = RULES.dust;
  const U = 1.4 * A.vi * A.kH;
  if (U <= D.U) return 0;
  const W = sim.weather ?? {};
  const snow = snowAt(w, s.p[0], s.p[2]);
  const cold = (W.ambient ?? 10) < 1.5;
  const g = groundTop(w, s.p[0], s.p[2]);
  if (!snow && (!g || g.wet || WETS.has(g.mat))) return 0;
  // (wet ground holds its dust; powder snow blows while it is cold)
  if (snow > 0.01 ? !cold : (W.rain ?? 0) > 0.05) return 0;
  const kg = Math.min(D.maxKg, D.rate * Math.PI * A.R * A.R * (U - D.U) * span);
  if (!(kg > 0)) return 0;
  const color = snow > 0.01 ? D.snowColor : g?.color ?? undefined;
  const y = g?.y ?? s.p[1];
  return raiseDust(w, [s.p[0], y + 0.1 + snow, s.p[2]], kg, { color, v: [0, Math.min(3, 0.3 * U), 0], r: Math.max(0.5, A.R * 1.2) });
}

/** Each step: the wing sources gathered every RULES.every s (w.wingSrc, read by sim/shake.js), their dust raised. */
export function stepWingWash(sim, dt) {
  const w = sim.world;
  if (!w || !(dt > 0)) return;
  if (!w.dragons?.length && !w.phoenixes?.length && !w.animals?.length && !w.wingSrc?.length) return;
  w.wingT = (w.wingT ?? 0) + dt;
  if (w.wingT < RULES.every) return;
  const span = Math.min(w.wingT, 0.5);
  w.wingT = 0;
  const src = wingSources(sim);
  w.wingSrc = src;
  let kg = 0;
  for (const s of src) kg += washDust(sim, s, span);
  w.wingDust = (w.wingDust ?? 0) + kg;
}

/** For a test or the HUD: the wash's speed at the ground (m/s: the wall jet's peak, 1.4 vi kH) of a source. */
export const washAtGround = (s) => 1.4 * s.air.vi * s.air.kH;
