import RULES from '../files/rules/wingWash.json' with { type: 'json' };
import { windAt, windProfile } from './wind.js';
import { airShakeAt, waterAt, shakeOf } from './shake.js';

/**
 * The air blowing over water (FEAT-364): where it moves fast over the surface (a rotor's wash, a dragon's, a fan's,
 * a strong gust) the water shows it: ripples and cat's paws, and spray lifted off it past a speed.
 *
 * Every RULES.water.every s the air's speed at the surface is sampled (sim/wind.js windAt: the air grid where there
 * is one, the weather's wind with its gusts, the field's push: sim/shake.js airShakeAt) on a small n × n grid round
 * each wash over water and round the eye, the weather's mean wind taken off (the water's own wind ripples are its
 * shaders' already, uWWind). Each sample's disturbance d(U) (waterDisturbance: none in still air, growing with the
 * speed) is summed into a patch: its middle, its reach, its peak, the way the air blows over it (or out every way
 * from its middle: a wash); round the eye, the air strong over all its water (a gust): the whole surface. At most RULES.water.maxPatches patches, the strongest, go to the water's shaders
 * (render/shakeFx.js → WATER_UNIFORMS uWAir, uWAirD; render/waterOptics.js wAirRipples on the sea, the ponds, the
 * rivers and the puddles); a patch blowing faster than sprayU lifts spray (w.shake.fx 'wash': render/shakeFx.js
 * spawnWash), but for a rotor's (sim/shake.js overWater has its own ring). Only where the air is strong: the rest of
 * the water costs nothing.
 *
 *   waterDisturbance(U)            0..1 for the air's speed U (m/s) over the water (over its mean wind)
 *   airWaterPatches(sim, eye)      the patches now: [{ x, z, R, amp, dx, dz, U, radial }]
 *   stepAirOverWater(sim, dt)      each step (sim/simulation.js): w.airWater { patches, version }, the spray
 */
const R = RULES.water;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** How much the air disturbs the water at U m/s (over its mean wind): 0 in still air, growing to 1 by U1. */
export function waterDisturbance(U) {
  if (!(U > R.U0)) return 0;
  return clamp((U - R.U0) / (R.U1 - R.U0), 0, 1) ** R.power;
}

const AIR = {};
const PUSH = [0, 0, 0];

/** One patch sampled round (cx, cz) over half-width reach (m): null where the air over its water is still. */
function patchAt(sim, cx, cz, reach, mean) {
  const w = sim.world;
  const n = R.n;
  let sumD = 0, sx = 0, sz = 0, sdx = 0, sdz = 0, cnt = 0, top = 0, wy = 0;
  const pts = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = cx + ((i + 0.5) / n - 0.5) * 2 * reach, z = cz + ((j + 0.5) / n - 0.5) * 2 * reach;
      const wa = waterAt(w, x, z);
      if (!wa) continue;
      const y = wa.y + R.above;
      windAt(sim, x, y, z, AIR, { gusts: true, sea: true, above: R.above });
      // (no air grid: the field's push is not in windAt's air; read it here)
      if (!w.vx && w.shake) {
        PUSH[0] = PUSH[1] = PUSH[2] = 0;
        airShakeAt(w, [x, y, z], PUSH);
        AIR.vx += PUSH[0];
        AIR.vz += PUSH[2];
      }
      const ex = AIR.vx - mean[0] * windProfile(R.above, true), ez = AIR.vz - mean[1] * windProfile(R.above, true);
      const U = Math.hypot(ex, ez);
      cnt++;
      wy += wa.y;
      const d = waterDisturbance(U);
      if (d <= 0) continue;
      sumD += d;
      sx += d * x;
      sz += d * z;
      sdx += (d * ex) / U;
      sdz += (d * ez) / U;
      if (U > top) top = U;
      pts.push(x, z, d);
    }
  if (!(sumD > 0)) return null;
  const x = sx / sumD, z = sz / sumD;
  let r2 = 0, peak = 0;
  for (let k = 0; k < pts.length; k += 3) {
    r2 += pts[k + 2] * ((pts[k] - x) ** 2 + (pts[k + 1] - z) ** 2);
    if (pts[k + 2] > peak) peak = pts[k + 2];
  }
  const cell = (2 * reach) / n;
  const dl = Math.hypot(sdx, sdz) / sumD;
  return {
    x, z, y: wy / cnt,
    R: Math.max(cell, Math.sqrt(r2 / sumD) * 1.6 + cell * 0.5),
    amp: peak, mean: sumD / cnt,
    dx: dl > 1e-6 ? sdx / (dl * sumD) : 0, dz: dl > 1e-6 ? sdz / (dl * sumD) : 0,
    U: top, radial: dl < R.radial, share: pts.length / 3 / cnt,
  };
}

/** The weather's mean wind (m/s at 2 m, along x and z). */
function meanWind(sim) {
  const W = sim.weather;
  const U = W?.windSpeed ?? 0;
  if (!(U > 0)) return [0, 0];
  const a = ((W.windDir ?? 0) * Math.PI) / 180;
  return [Math.cos(a) * U, Math.sin(a) * U];
}

/** The patches of strong air over water now: round each wash over water (sim/shake.js's rotors and wings) and round the eye. */
export function airWaterPatches(sim, eye = null) {
  const w = sim.world;
  const mean = meanWind(sim);
  const out = [];
  for (const s of w.shake?.src ?? []) {
    const A = s.air;
    if (!A || (A.type !== 'rotor' && A.type !== 'wing')) continue;
    const reach = Math.min(R.maxReach, A.R * (2 + 2 * A.kH));
    const P = patchAt(sim, s.p[0], s.p[2], reach, mean);
    if (P) out.push(Object.assign(P, { src: s }));
  }
  if (eye) {
    const P = patchAt(sim, eye[0], eye[2], R.eyeReach, mean);
    // (the air blowing hard all round the eye, a gust over the open water: the whole surface, not a disc round the eye)
    if (P && P.share >= 0.8) P.R = 1e5;
    // (the eye's patch over a wash's: the wash's own)
    if (P && !out.some((q) => Math.hypot(q.x - P.x, q.z - P.z) < q.R)) out.push(P);
  }
  out.sort((a, b) => b.amp * b.R - a.amp * a.R);
  if (out.length > R.maxPatches) out.length = R.maxPatches;
  return out;
}

/** Each step: the patches every RULES.water.every s (w.airWater), the spray off the strongest. */
export function stepAirOverWater(sim, dt) {
  const w = sim.world;
  if (!w || !(dt > 0)) return;
  const A = (w.airWater ??= { patches: [], version: 0, t: 0, sprayT: -1e9 });
  A.t += dt;
  if (A.t < R.every) return;
  A.t = 0;
  const now = w.time ?? 0;
  const eye = w.eye ?? null;
  const had = A.patches.length;
  // (nothing strong anywhere and no eye: nothing sampled)
  const strong = (w.shake?.src ?? []).some((s) => s.air?.type === 'rotor' || s.air?.type === 'wing');
  A.patches = strong || eye ? airWaterPatches(sim, eye) : [];
  if (A.patches.length || had) A.version++;
  for (const P of A.patches) {
    if (!(P.U > R.sprayU) || P.src?.air?.type === 'rotor') continue;
    const ref = P.src?.ref ?? A;
    if (now - (ref._airSprayT ?? -1e9) < R.sprayEvery) continue;
    ref._airSprayT = now;
    const S = shakeOf(w);
    const k = clamp((P.U - R.sprayU) / R.sprayU, 0.05, 1);
    S.fx.push({ kind: 'wash', p: [P.x, P.y, P.z], R: P.R * 0.6, U: 0.5 * P.U, S: k, t: now, id: ++S.seq, air: true });
  }
}
