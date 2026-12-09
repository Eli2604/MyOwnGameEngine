import { waterStirAt, waterSurfaceAt } from './stirrers.js';
import { emitSound } from '../ai/perception.js';
import { waveField, surgeAt } from './waveSpray.js';
import { bodySplash } from './hullSpray.js';
import { manInWater, waterDepthAt } from './waterWake.js';

/**
 * Wading (PLAN3 R): a man walking through shallow water (to the waist or so).
 *
 *  - The current pushes on his legs: drag F = ½ ρ C_d A v², A his legs' (then hips') width times
 *    the depth, v the water's speed past him. His footing holds with the bed's friction on what he
 *    still weighs in the water: μ (m g − ρ g V), V the part of him under water (the deeper, the
 *    lighter he stands). Past that hold he is swept off his feet and carried, until he finds his
 *    feet again in slower or shallower water; short of it he leans into it and is pushed only a
 *    little downstream.
 *  - The agents weigh it before they cross: water whose current takes more than a share of the
 *    hold (RISK) is not crossed: their path finding goes round, to a ford (ai/enemies.js,
 *    ai/squad.js). (The rule of thumb, depth × speed ≈ 0.5–1 m²/s, comes out of the same numbers.)
 *  - Ripples: what he puts into the water (the power of his legs pushing it aside, F·v, and each
 *    step) spreads as rings from where he is (w.wadeRings), bigger the harder he goes; drawn on the
 *    water (render/waterSurface.js) and heard (a slosh by his speed).
 */
const RHO = 1000, G = 9.81;
export const CD = 1.1;
export const MU = 0.45; // a streambed's grip (stones, gravel)
/** The share of his hold a current may take before an agent will not cross it. */
export const RISK = 0.6;
const BODY_V = 0.075; // m³ (a man and his kit)
const MAX_RINGS = 48;

/** His width at each height in the water: the legs (~0.35 m) up to the hips, the body above. */
function frontal(depth) {
  const d = Math.max(0, depth);
  return 0.35 * Math.min(d, 0.9) + 0.45 * Math.max(0, d - 0.9);
}

/**
 * The water on a man standing in `depth` m of it, the water flowing at `current` [vx, vz], he moving
 * at `walk` [vx, vz] (m/s), mass kg: { drag [Fx, Fz] (N), F, hold (N), ratio (F / hold), swept,
 * buoyancy (N) }.
 */
export function wadeForces({ depth = 0, current = [0, 0], walk = [0, 0], mass = 95 } = {}) {
  const rx = current[0] - walk[0], rz = current[1] - walk[1];
  const vr = Math.hypot(rx, rz);
  const A = frontal(depth);
  const F = 0.5 * RHO * CD * A * vr * vr;
  const sub = Math.min(1, Math.max(0, depth) / 1.75);
  const buoy = RHO * G * BODY_V * sub ** 1.5;
  const hold = MU * Math.max(0, mass * G - buoy);
  const ratio = hold > 0 ? F / hold : Infinity;
  return { drag: vr > 0 ? [(rx / vr) * F, (rz / vr) * F] : [0, 0], F, hold, ratio, swept: ratio > 1, buoyancy: buoy };
}

/**
 * The water at a man's feet (x, z, floor y): { depth, surface, current [vx, vz], speed } or null.
 * In the sea the waves are in it (sim/waveSpray.js): the surface rides them and their orbital
 * velocity is in the current (a big swell in the shallows pushes him to and fro, and over); on
 * low ground behind a face (a causeway, a quay) the water a wave throws over it runs as a surge.
 */
export function waterAtFeet(w, x, z, y) {
  let s = waterSurfaceAt(w, x, z, y + 2.5);
  let c = null, wave = null;
  // (only where his floor is under the still level: the sea's waves do not run on over the land)
  if (s != null && w.sea && !w.vacuum && w.waveSpec && Math.abs(s - w.sea.level) < 1e-6 && y < s) {
    const F = waveField(w.waveSpec, x, z, w.waveTime ? w.waveTime() : w.time ?? 0, Math.max(0.3, s - y));
    s += F.eta;
    wave = F;
    c = waterStirAt(w, x, z, [0, 0]);
    c[0] += F.u[0];
    c[1] += F.u[1];
  }
  if (s == null || s <= y + 0.05) {
    const S = w.waveSurges?.length ? surgeAt(w, x, z, y) : null;
    return S ? { depth: S.depth, surface: y + S.depth, current: S.current, speed: S.speed, surge: true } : null;
  }
  c ??= waterStirAt(w, x, z, [0, 0]);
  return { depth: s - y, surface: s, current: c, speed: Math.hypot(c[0], c[1]), wave };
}

/** Would an agent wade here (standing still, his kit on)? false: too fast and too deep for him. */
export function safeToWade(w, x, z, y, mass = 95) {
  const W = waterAtFeet(w, x, z, y);
  if (!W || W.speed < 0.05) return true;
  return wadeForces({ depth: W.depth, current: W.current, mass }).ratio < RISK;
}

/**
 * A man (b: { p feet, v [vx, vz] his own walking, mass, source, wade: his state }) in the water
 * this step: the current's push (a drift, or swept off), the rings he makes, the slosh. Returns
 * { depth, drift [dx, dz] (m this step: add to his position), swept, ratio, state }.
 */
export function wade(w, b, dt) {
  const st = (b.wade ??= { ringT: 0, swept: false });
  const out = { depth: 0, drift: [0, 0], swept: false, ratio: 0, state: st };
  const W = waterAtFeet(w, b.p[0], b.p[2], b.p[1]);
  if (!W || W.depth < 0.08) {
    st.swept = false;
    // running through a puddle, the run-off's sheet, the shallows' edge: its waves and splashes (sim/waterWake.js)
    const moving = Math.hypot(b.v?.[0] ?? 0, b.v?.[1] ?? 0) > 0.5;
    const P = !moving ? null : W && W.depth > 0.01 ? W : w.puddles ? waterDepthAt(w, b.p[0], b.p[2]) : null;
    if (P && P.depth > 0.01 && P.surface > b.p[1] - 0.05) manInWater(w, b, { depth: P.depth, surface: P.surface }, st, dt, false);
    return out;
  }
  out.depth = W.depth;
  // (a diver well under: no rings, no wake, no slosh up there; what gives him away is his breath's
  // bubbles boiling up, sim/waterBody.js breathOut, PLAN3 EO)
  if ((b.source?.submerged ?? 0) > 0.8) return out;
  const v = b.v ?? [0, 0];
  const f = wadeForces({ depth: W.depth, current: W.current, walk: [0, 0], mass: b.mass ?? 95 });
  out.ratio = f.ratio;
  // swept off his feet past the hold; his feet found again under ~0.8 of it (in slower or shallower water)
  st.swept = st.swept ? f.ratio > 0.8 : f.ratio > 1;
  out.swept = st.swept;
  if (st.swept) {
    // carried, near the water's speed (his legs drag a little)
    out.drift = [W.current[0] * 0.75 * dt, W.current[1] * 0.75 * dt];
  } else if (W.speed > 0.05) {
    // leaning into it: pushed downstream by how much of his hold it takes
    const k = 0.35 * f.ratio * f.ratio;
    out.drift = [W.current[0] * k * dt, W.current[1] * k * dt];
  }
  // a crest reaching him in the surf: it breaks round his body, a splash (sim/hullSpray.js bodySplash)
  if (W.wave) {
    const F = W.wave;
    if (st.deta > 0 && F.deta <= 0 && F.eta > 0.08 && W.depth - F.eta < 1.9) {
      const ux = W.current[0] - v[0], uz = W.current[1] - v[1];
      bodySplash(w, [b.p[0], W.surface, b.p[2]], { H: 2 * F.eta, u: Math.hypot(ux, uz), width: 0.45, T: F.T, L: F.L, h: W.depth });
    }
    st.deta = F.deta;
  }
  // his waves (a bow wave, a wake) on the water and his splashes: his feet running, his arms swimming (sim/waterWake.js)
  manInWater(w, b, W, st, dt, !!(b.source?.swimming || b.swim || W.depth > 1.3));
  // the ripples: the power he puts into the water (pushing it aside), and his steps
  const sp = Math.hypot(v[0], v[1]);
  const fw = wadeForces({ depth: W.depth, current: [0, 0], walk: v, mass: b.mass ?? 95 });
  const P = fw.F * sp + (st.swept ? f.F * W.speed * 0.3 : 0);
  st.ringT += dt;
  const every = sp > 0.1 ? Math.max(0.12, 0.45 / (1 + sp)) : 1.2;
  if (st.ringT >= every) {
    st.ringT = 0;
    ring(w, [b.p[0], W.surface, b.p[2]], ringAmp(P, W.depth), sp > 0.1 ? [v[0] / sp, v[1] / sp] : null);
    // the slosh (heard by the guards too)
    const dB = sloshDb(P);
    if (dB > 25) {
      emitSound(w, { pos: [b.p[0], W.surface, b.p[2]], loudness_dB: dB, kind: 'slosh', source: b.source ?? null });
      (w.plantEvents ??= []).push({ kind: 'slosh', pos: [b.p[0], W.surface, b.p[2]], time: w.time ?? 0, dB, gain: Math.min(1.2, 10 ** ((dB - 60) / 30)), speed: sp });
    }
  }
  return out;
}

/** A ring's height (m) from the power put in (W): a step in still water a few mm, pushing through fast a few cm. */
export function ringAmp(P, depth = 0.5) {
  return Math.min(0.06, 0.0025 + 0.0016 * Math.sqrt(Math.max(0, P)) * Math.min(1, depth / 0.4 + 0.3));
}
/** The slosh's loudness at 1 m (dB) from the power put into the water. */
export const sloshDb = (P) => (P > 0 ? 30 + 10 * Math.log10(1 + P) : 0);

/** A ring spreading from p (on the water) with amplitude amp; dir: the way he goes (a bow wave's lean). */
export function ring(w, p, amp, dir = null) {
  const R = (w.wadeRings ??= []);
  R.push({ p: [p[0], p[1], p[2]], amp, t: w.time ?? 0, dir });
  if (R.length > MAX_RINGS) R.shift();
}

/** The rings still spreading (the old ones gone: they last ~4 s). */
export function stepRings(w) {
  const R = w.wadeRings;
  if (!R?.length) return;
  const now = w.time ?? 0;
  if (now - R[0].t > 4) w.wadeRings = R.filter((r) => now - r.t <= 4);
}
