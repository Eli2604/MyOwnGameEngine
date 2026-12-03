import { bodies } from './sky.js';

/**
 * The sea by its floor, the wind and the moon (PLAN3 CX): pure functions, and the sea's state
 * per world (stepSeaState) that the boats, the frigate, the spray and the drawn ocean share.
 *
 *  - The wind's fetch (fetchLimited): over a fetch F (the open water the wind blows across) a sea
 *    grows only so far (JONSWAP, Hasselmann et al. 1973): g·Hs/U² = 0.0016·(g·F/U²)^½,
 *    g·Tp/U = 0.286·(g·F/U²)^⅓, at most the fully developed sea (sim/buoyancy.js waveSpectrum). A
 *    10 m/s wind over 10 km of water: Hs ≈ 0.5 m at Tp ≈ 2.9 s; over the ocean: 2.2 m at ~7 s.
 *  - Shoaling (shoal): in water h deep a wave of period T keeps its energy flux, so its height
 *    goes as Ks = √(c_g0 / c_g) (c_g its group speed, by ω² = g·k·tanh(k·h)): a little lower at
 *    middle depths (Ks ≈ 0.91 at k·h ≈ 1.3), then higher, shorter and slower towards the shore.
 *  - Breaking: past H ≈ γ·h it breaks (γ by the beach's slope m and the wave's steepness: Weggel
 *    1972, γ = b − a·H/(g·T²), ~0.78 on a gentle beach, more on a steep one); in the surf zone it
 *    stays at γ·h. How (Battjes 1974, the Iribarren number ξ = m / √(H0/L0)): ξ < 0.5 spilling
 *    (foam tumbling down the front of a long crest: a gentle beach, a steep sea), up to 3.3
 *    plunging (the crest thrown forward in a curl: a steeper beach, a long swell), surging past
 *    that (it runs up the beach without breaking).
 *  - Refraction (refract): the part of a crest in shallower water goes slower, so the crests
 *    turn to lie along the depth contours, facing the shore (Snell: sin θ / c the same along a
 *    ray), and spread or bunch (Kr = √(cos θ0 / cos θ)). The sea's floor field (seaFloor) holds,
 *    per column, the time a wave of the sea's period takes from there to the shore (the eikonal
 *    over the depths, its own speed in each): the crests near the shore are its lines of equal
 *    time, and they run along its slope.
 *  - The tide (tideAt): the moon's and the sun's pull (the equilibrium tide: the potential's
 *    semi-diurnal part, (3/4)·K·cos²φ·cos²δ·cos 2H, K = (M/M_E)·(R_E/d)³·R_E: 0.36 m for the moon
 *    at its mean distance, 0.16 m for the sun; a share of the diurnal part, sin 2φ·sin 2δ·cos H),
 *    by their places now (sim/sky.js) and the clock: two highs and two lows a lunar day (24 h
 *    50 min), the range largest at full and new moon (springs: the two pulls together) and least
 *    at the quarters (neaps: ~0.37 of springs), more with the moon near (perigee). The scene's
 *    tidal range (`tideRange`, m) is its spring range; the coast's own lag (`tideLag`, h).
 */
export const G = 9.81;
const TAU = Math.PI * 2;

/** The wave number k (rad/m) of a wave of period T (s) in water h (m) deep: ω² = g·k·tanh(k·h). */
export function waveNumber(T, h) {
  const om = TAU / T;
  const k0 = (om * om) / G;
  if (!(h > 0)) return Infinity;
  const kh0 = k0 * h;
  if (kh0 > 10) return k0;
  // (Fenton and McKee's start, then Newton)
  let k = k0 / Math.pow(Math.tanh(Math.pow(kh0, 0.75)), 2 / 3);
  for (let n = 0; n < 3; n++) {
    const t = Math.tanh(k * h);
    const f = G * k * t - om * om;
    const df = G * t + G * k * h * (1 - t * t);
    k -= f / df;
  }
  return k;
}

/** Phase and group speed (m/s) of a wave of period T in h m of water. */
export function speeds(T, h) {
  const k = waveNumber(T, h);
  const om = TAU / T;
  const c = om / k;
  const kh = k * h;
  const n = kh > 20 ? 0.5 : 0.5 * (1 + (2 * kh) / Math.sinh(2 * kh));
  return { k, c, cg: n * c, kh, L: TAU / k };
}

/**
 * The wind's sea over a fetch (km; ∞ or not given: the open ocean): { Hs (m), Tp (s), Lp (m) } at
 * most the fully developed sea (Hs: sim/buoyancy.js waveSpectrum's).
 */
export function fetchLimited(U, fetchKm, full = null) {
  const Hf = full?.Hs ?? 0.0246 * U * U;
  const Lf = full?.Lp ?? Math.max(7, 0.83 * U * U);
  const Tf = Math.sqrt((TAU * Lf) / G);
  if (!(fetchKm > 0) || !Number.isFinite(fetchKm) || U < 0.5) return { Hs: Hf, Tp: Tf, Lp: Lf };
  const F = fetchKm * 1000;
  const X = (G * F) / (U * U);
  const Hs = Math.min(Hf, ((0.0016 * U * U) / G) * Math.sqrt(X));
  const Tp = Math.min(Tf, ((0.286 * U) / G) * Math.cbrt(X));
  return { Hs, Tp, Lp: Math.min(Lf, (G * Tp * Tp) / TAU) };
}

/** The breaker index γ = H_b / h_b on a beach of slope m (tan β) for a wave of period T (Weggel 1972). */
export function breakerIndex(m, H, T) {
  const s = Math.max(0, Math.min(0.1, m));
  const a = 43.8 * (1 - Math.exp(-19 * s));
  const b = 1.56 / (1 + Math.exp(-19.5 * s));
  return Math.max(0.6, Math.min(1.2, b - (a * H) / (G * T * T)));
}

/** How a wave breaks on a beach of slope m: by the Iribarren number ξ = m / √(H0 / L0). */
export function breakerType(m, H0, T) {
  const L0 = (G * T * T) / TAU;
  const xi = Math.max(0, m) / Math.sqrt(Math.max(1e-4, H0) / L0);
  return { xi, type: xi < 0.5 ? 'spilling' : xi < 3.3 ? 'plunging' : 'surging' };
}

/**
 * A wave of deep-water height H0 and period T in water h deep on a floor of slope m: { H (m), Ks,
 * k, c (m/s), L (m), broken (it has broken: in the surf zone), breaking (0..1: how near), gamma,
 * xi, type, steep (H/L) }.
 */
export function shoal(H0, T, h, m = 0.02) {
  const deep = speeds(T, 1e4);
  const S = speeds(T, Math.max(0.02, h));
  const Ks = Math.sqrt(deep.cg / S.cg);
  let H = H0 * Ks;
  const gamma = breakerIndex(m, H0, T);
  const Hb = gamma * Math.max(0, h);
  const broken = H >= Hb;
  if (broken) H = Hb;
  const B = breakerType(m, H0, T);
  return { H, Ks, k: S.k, c: S.c, L: S.L, kh: S.kh, broken, breaking: Math.min(1, (H0 * Ks) / Math.max(1e-3, Hb)), gamma, xi: B.xi, type: B.type, steep: H / S.L };
}

/**
 * The waves' height in water `depth` deep as a share of the open sea's (Hs at period Tp): shoaling
 * and, in the surf zone, breaking (at most 0.78 of the depth: none on the sand at the waterline,
 * where the swash takes over: render/oceanShore.js). The one rule the drawn sea (render/ocean.js
 * oDamp, heightAt) and the boats (sim/buoyancy.js stepFloats) go by.
 */
export function shoalFactor(depth, Hs, Tp) {
  if (!(Hs > 0)) return 1;
  if (!(depth < 0.6 * Tp * Tp)) return 1; // (deep water: k·h > ~4)
  const S = speeds(Tp, Math.max(0.02, depth));
  // (the dip at middle depths, ≤ 9 %, left out: the open sea's waves as they were until they rise)
  const Ks = Math.max(1, Math.sqrt((G * Tp) / (4 * Math.PI) / S.cg));
  // (broken: at most 0.78 of the depth, the shader's rule too; the beach's own index is shoal's,
  // for the surf's look and the spray)
  // (a floor of 12 % once lifted the open sea a fifth of a metre over the sand itself in a fresh breeze:
  // it ran in over the beach in a sheet and dropped back under it, the water vanishing, not drawing
  // back; at the side of a beach's field, where the shore's own wave fades out, that was all there was)
  return Math.max(0.12 * smooth(0, 0.5 * Hs, depth), Math.min(1.6, Ks, (0.78 * Math.max(0, depth)) / Hs));
}

/**
 * Refraction: a crest at θ0 (rad, from the shore's normal) in deep water, in h m of water: { theta
 * (rad), Kr (the height's change by the rays spreading) } by Snell's law over straight parallel
 * depth contours.
 */
export function refract(theta0, T, h) {
  const c0 = speeds(T, 1e4).c;
  const c = speeds(T, Math.max(0.02, h)).c;
  const s = Math.max(-1, Math.min(1, (Math.sin(theta0) * c) / c0));
  const theta = Math.asin(s);
  const Kr = Math.sqrt(Math.max(1e-3, Math.cos(theta0)) / Math.max(1e-3, Math.cos(theta)));
  return { theta, Kr };
}

/* ------------------------------------------------------------------ the tide */

const RAD = Math.PI / 180;
const K_MOON = 0.3577; // m: (M_moon/M_earth)·(R_E/d̄)³·R_E
const K_SUN = 0.1646;
const D_MOON = 385000.56; // km, mean
const D_SUN = 149597870.7;

/**
 * The tide now: { eta (m over the mean level), spring (0 neap .. 1 spring: the moon and the sun
 * together), range (m: the range of today's tides) }. W the weather (its sky clock: day, time,
 * latitude...; tideRange the spring range, m; tideLag h; tideDiurnal the diurnal part's share,
 * default 0.1), time the hour of the day (W.time).
 */
export function tideAt(W = {}, time = W.time, B = bodies(W, time)) {
  const range = Math.max(0, W.tideRange ?? 0);
  const lat = B.lat * RAD;
  const lag = (W.tideLag ?? 0) * 15; // ° of the earth's turn
  const mix = W.tideDiurnal ?? 0.1;
  const c2 = Math.cos(lat) ** 2;
  const s2 = Math.sin(2 * lat);
  const part = (K, ra, dec, dist, d0) => {
    const H = (B.lst - lag - ra) * RAD;
    const d = dec * RAD;
    const f = K * (d0 / dist) ** 3 * 0.75;
    return f * (c2 * Math.cos(d) ** 2 * Math.cos(2 * H) + mix * s2 * Math.sin(2 * d) * Math.cos(H));
  };
  const pm = part(K_MOON, B.moonG.ra, B.moonG.dec, B.moonG.dist, D_MOON);
  const ps = part(K_SUN, B.sunG.ra, B.sunG.dec, B.sunG.dist ?? D_SUN, D_SUN);
  const ref = (K_MOON + K_SUN) * 0.75 * Math.max(0.05, c2);
  // springs and neaps: the two semi-diurnal pulls in step or a quarter turn apart
  const dl = 2 * (B.moonG.lam - B.sunG.lam) * RAD;
  const km = K_MOON * (D_MOON / B.moonG.dist) ** 3, ks = K_SUN * (D_SUN / (B.sunG.dist ?? D_SUN)) ** 3;
  const amp = Math.sqrt(km * km + ks * ks + 2 * km * ks * Math.cos(dl));
  return { eta: range > 0 ? ((range / 2) * (pm + ps)) / ref : 0, spring: Math.max(0, Math.min(1, (amp - (K_MOON - K_SUN)) / (2 * K_SUN))), range: (range * amp) / (K_MOON + K_SUN) };
}

/* ------------------------------------------------------------------ the sea's floor */

export const SEA_FLOOR = { deep: 40, every: 4, tMax: 120 };

/**
 * Per column of the world, under the sea's level now: the depth (m; 0 on land, SEA_FLOOR.deep
 * where nothing is under it), the time a wave of period Tp takes from there to the shore (s), and
 * the floor's slope (tan β). → { nx, nz, h, level, Tp, depth, time, slope }.
 */
export function seaFloor(w, Tp, level = w.sea.level, own = null) {
  const { nx, ny, nz, h, mat } = w;
  const n = nx * nz;
  const depth = new Float32Array(n);
  const yTop = Math.min(ny - 1, Math.floor((level + 0.25) / h));
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      let d = SEA_FLOOR.deep;
      for (let y = yTop; y >= 0; y--) {
        const i = x + nx * (y + ny * z);
        if (mat[i] && !own?.has(i)) {
          d = Math.max(0, level - (y + 1) * h);
          break;
        }
      }
      depth[x + nx * z] = Math.min(SEA_FLOOR.deep, d);
    }
  // the travel time to the shore: from the waterline out, each cell crossed at the wave's own speed there
  const time = new Float32Array(n).fill(Infinity);
  const cost = new Float32Array(n);
  let any = false;
  for (let c = 0; c < n; c++) {
    if (depth[c] <= 0.02) {
      time[c] = 0;
      any = true;
    }
    cost[c] = h / speeds(Tp, Math.max(0.05, depth[c])).c;
  }
  if (!any) time.fill(SEA_FLOOR.tMax);
  else
    for (let it = 0; it < 3; it++) {
      for (let z = 0; z < nz; z++)
        for (let x = 0; x < nx; x++) {
          const c = x + nx * z;
          let t = time[c];
          const k = cost[c];
          if (x > 0) t = Math.min(t, time[c - 1] + k);
          if (z > 0) t = Math.min(t, time[c - nx] + k);
          if (x > 0 && z > 0) t = Math.min(t, time[c - nx - 1] + k * Math.SQRT2);
          if (x < nx - 1 && z > 0) t = Math.min(t, time[c - nx + 1] + k * Math.SQRT2);
          time[c] = t;
        }
      for (let z = nz - 1; z >= 0; z--)
        for (let x = nx - 1; x >= 0; x--) {
          const c = x + nx * z;
          let t = time[c];
          const k = cost[c];
          if (x < nx - 1) t = Math.min(t, time[c + 1] + k);
          if (z < nz - 1) t = Math.min(t, time[c + nx] + k);
          if (x < nx - 1 && z < nz - 1) t = Math.min(t, time[c + nx + 1] + k * Math.SQRT2);
          if (x > 0 && z < nz - 1) t = Math.min(t, time[c + nx - 1] + k * Math.SQRT2);
          time[c] = t;
        }
    }
  for (let c = 0; c < n; c++) if (!(time[c] <= SEA_FLOOR.tMax)) time[c] = SEA_FLOOR.tMax;
  // the floor's slope over a few metres (the beach's, for breaking)
  const slope = new Float32Array(n);
  const r = Math.max(1, Math.round(2 / h));
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      const a = depth[Math.max(0, x - r) + nx * z], b = depth[Math.min(nx - 1, x + r) + nx * z];
      const e = depth[x + nx * Math.max(0, z - r)], f = depth[x + nx * Math.min(nz - 1, z + r)];
      slope[x + nx * z] = Math.min(0.5, Math.hypot(b - a, f - e) / (2 * r * h));
    }
  return { nx, nz, h, level, Tp, depth, time, slope };
}

/** Bilinear look-up of a seaFloor field at (x, z) (m). */
export function floorAt(SF, arr, x, z) {
  const fx = x / SF.h - 0.5, fz = z / SF.h - 0.5;
  const ix = Math.max(0, Math.min(SF.nx - 2, Math.floor(fx))), iz = Math.max(0, Math.min(SF.nz - 2, Math.floor(fz)));
  const tx = Math.max(0, Math.min(1, fx - ix)), tz = Math.max(0, Math.min(1, fz - iz));
  const c = ix + SF.nx * iz;
  return (arr[c] * (1 - tx) + arr[c + 1] * tx) * (1 - tz) + (arr[c + SF.nx] * (1 - tx) + arr[c + SF.nx + 1] * tx) * tz;
}

/**
 * The shore's waves: in water shallow for the sea's waves (under ~0.4 of their deep-water length)
 * the crests turn to lie along the depth contours (the travel time's lines) and run in to the
 * shore, shoaling, steepening and breaking. → { m (their share against the open sea's waves,
 * 0..1), H (m), phase (rad), dir [x, z] (towards the shore), broken, type } at (x, z), or null
 * outside the field. spec: { Hs, Tp }.
 */
export function shoreWave(SF, spec, x, z, t) {
  if (!SF || !(spec?.Hs > 0)) return null;
  if (x < 0 || z < 0 || x >= SF.nx * SF.h || z >= SF.nz * SF.h) return null;
  const d = floorAt(SF, SF.depth, x, z);
  const L0 = (G * spec.Tp * spec.Tp) / TAU;
  const m = 1 - smooth(0.15 * L0, 0.4 * L0, d);
  if (m <= 0 || d <= 0) return { m: 0, H: 0, phase: 0, dir: [0, 0], broken: false };
  const T = floorAt(SF, SF.time, x, z);
  const e = SF.h;
  const gx = floorAt(SF, SF.time, x + e, z) - floorAt(SF, SF.time, x - e, z);
  const gz = floorAt(SF, SF.time, x, z + e) - floorAt(SF, SF.time, x, z - e);
  const gl = Math.hypot(gx, gz) || 1;
  // (the wave count here: its crests at n + 0.75, the same one the swash runs up the sand on; each
  // wave its own height, the groups: swashGroupAt, still breaking at 0.78 of the depth)
  const u = (T + t) / spec.Tp + swashJit(x, z);
  const S = shoal(spec.Hs * swashGroupAt(u), spec.Tp, d, floorAt(SF, SF.slope, x, z));
  return { m, H: S.H, phase: TAU * u, dir: [-gx / gl, -gz / gl], broken: S.broken, breaking: S.breaking, type: S.type, k: S.k };
}

/* ------------------------------------------------------------------ the swash */

/**
 * The swash: the sheet of water each wave sends up the sand when it reaches the waterline, and
 * that drains back down it before the next (render/oceanShore.js draws it as the sea's own surface,
 * render/waterSurface.js the sand it wets; these are the shaders' rules, the same numbers).
 *
 *  - One wave, one swash: the wave count u = (time to the shore + t) / Tp + swashJit (the crests
 *    a little skew to the shore, wandering along it); a crest at u = n + 0.75 reaches the waterline
 *    at the time the swash n starts: the bore collapses into the uprush.
 *  - Its front (Shen and Meyer's ballistic swash, slowed by friction and the water soaking in):
 *    up fast, slowing to its reach (SWASH.up of the period), then back slower, down a quarter of
 *    its reach under the still sea (the run-down: the backwash draws the water off the sand the sea
 *    stands on between waves) as the next one arrives.
 *  - Its reach R by the waves' height (swashReach), by the wave (the groups: 0.7..1.3 of the mean,
 *    swashGroup) and along the shore in lobes that change from wave to wave (swashLobe).
 *  - Its sheet: thin at the front, thicker behind it (k · the height under the front, at most
 *    thick), thinning as it drains.
 */
export const SWASH_RUN = { up: 0.35, down: 0.25, k: 0.6, kBack: 0.25 };
/** The phase (cycles) the crests' line wanders by along the shore (sums of sines: the shader's own, to the digit). */
export const swashJit = (x, z) => 0.12 * Math.sin(0.21 * x + 0.07 * z + 1.3) + 0.08 * Math.sin(0.13 * z - 0.29 * x + 4.1) + 0.05 * Math.sin(0.47 * x + 0.31 * z);
const fract = (v) => v - Math.floor(v);
/** Wave n's height against the mean (0.7..1.3). */
export const swashGroup = (n) => 0.7 + 0.6 * fract(3.1 * Math.sin(1.7 * n) + 0.618 * n);
/** The height at wave count u: each crest its wave's, eased from one to the next. */
export function swashGroupAt(u) {
  const c = u - 0.75, n = Math.floor(c);
  return swashGroup(n) + (swashGroup(n + 1) - swashGroup(n)) * smooth(0, 1, c - n);
}
/** Wave n's reach along the shore at (x, z) against its mean, 0..1 (lobes some 8 m apart). */
export const swashLobe = (x, z, n) => 0.5 + 0.3 * Math.sin(0.8 * x + 1.9 * n) * Math.sin(0.8 * z + 1.3 * n) + 0.2 * Math.sin(2.1 * x - 1.7 * z + 3.1 * n);
/** The front (0 .. 1 of the reach, under 0 the run-down) at phase ph of its wave. */
export function swashFrontAt(ph) {
  const U = SWASH_RUN.up;
  const run = ph < U ? 1 - (1 - ph / U) ** 2 : (1 - (ph - U) / (1 - U)) ** 1.6;
  return (1 + SWASH_RUN.down) * run - SWASH_RUN.down;
}
/**
 * The swash at (x, z), time t, for a mean reach R (m over the still sea) and waves of period Tp:
 * { front (m over the still sea), ph (0 at the bore's arrival .. 1), reach (this wave's, here), n }.
 */
export function swashAt(x, z, t, R, Tp) {
  const u = t / Tp + swashJit(x, z);
  const n = Math.floor(u - 0.75);
  const ph = u - 0.75 - n;
  const reach = R * swashGroup(n) * (0.75 + 0.5 * swashLobe(x, z, n));
  return { front: reach * swashFrontAt(ph), ph, reach, n };
}
/** The sheet's depth (m) s m under its front (s < 0: over it, under the sand), in phase ph, at most thick. */
export function swashThick(s, ph, thick) {
  if (s <= 0) return Math.max(s - 0.02, -0.3);
  const b = smooth(SWASH_RUN.up, 1, ph);
  return Math.min(thick * (1 - 0.55 * b), (SWASH_RUN.k + (SWASH_RUN.kBack - SWASH_RUN.k) * b) * s + 0.006);
}
/** The phase at which the backwash's front passes r (share of its reach) on the way down. */
export function swashDownAt(r) {
  const U = SWASH_RUN.up;
  const run = Math.max(0, Math.min(1, (r + SWASH_RUN.down) / (1 + SWASH_RUN.down)));
  return U + (1 - U) * (1 - run ** (1 / 1.6));
}
/** Seconds since the water left sand e m over the still sea at (x, z) (0: under it now; Infinity: no wave of the last two reached it). */
export function swashLeft(x, z, e, t, R, Tp) {
  const S = swashAt(x, z, t, R, Tp);
  if (e <= S.front) return 0;
  if (S.ph > SWASH_RUN.up && e < S.reach) return (S.ph - swashDownAt(e / S.reach)) * Tp;
  const Rl = R * swashGroup(S.n - 1) * (0.75 + 0.5 * swashLobe(x, z, S.n - 1));
  return e < Rl ? (S.ph + 1 - swashDownAt(e / Rl)) * Tp : Infinity;
}

const smooth = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/* ------------------------------------------------------------------ in the simulation */

/** The cells the floating things (world.floats: the boats) have stamped into the grid, or null (as render/ocean.js). */
export function floatCells(w) {
  let s = null;
  for (const f of w.floats ?? []) {
    const B = f.mb;
    if (B) for (let j = 0; j < B.nCells; j++) (s ??= new Set()).add(B.cellList[j]);
    else for (const i of f.own ?? f.voxels ?? []) (s ??= new Set()).add(i);
  }
  return s;
}

/**
 * Every step: the tide on the world's sea (its level moves; the boats', the frigates' with it),
 * the sea's floor field again when the level or the ground has changed. The sea's mean level is
 * sea.level0 (the scene's); the tide only with a range (W.tideRange, else sea.tideRange).
 */
export function stepSeaState(sim, dt) {
  const w = sim.world;
  const sea = w.sea;
  if (!sea || sea.ship || w.vacuum) return;
  const W = sim.weather ?? {};
  // (the scene's sea: its tidal range and the wind's fetch, unless the weather has its own)
  if (sea.fetch > 0 && W.fetch == null && sim.weather) sim.weather.fetch = sea.fetch;
  const range = W.tideRange ?? sea.tideRange ?? 0;
  const S = (w.seaState ??= { acc: Infinity, eta: 0, key: '' });
  S.acc += dt;
  if (S.acc < 1) return;
  S.acc = 0;
  sea.level0 ??= sea.level;
  if (range > 0) {
    const key = `${W.day}|${W.season}|${W.year}|${(W.time ?? 0).toFixed(3)}|${W.latitude}|${W.longitude}|${range}|${W.tideLag}`;
    if (key !== S.key) {
      S.key = key;
      const T = tideAt({ ...W, tideRange: range });
      S.eta = T.eta;
      S.spring = T.spring;
      S.range = T.range;
    }
  } else S.eta = 0;
  // (and a tsunami's draw-back and surge: sim/tsunami.js w.seaSurge)
  const level = sea.level0 + S.eta + (w.seaSurge ?? 0);
  if (Math.abs(level - sea.level) > 1e-4) {
    sea.level = level;
    // what floats on the sea rises and falls with it
    for (const f of w.floats ?? []) if (f.water?.sea && !f.tsuInland) f.water.level = level;
    for (const F of w.frigates ?? []) F.level = level;
  }
  // the sea's floor under it (refraction, breaking): again when the level moved half a voxel, the ground changed
  const sp = w.waveSpec ?? null;
  const Tp = sp?.Tp ?? (sp?.Lp ? Math.sqrt((TAU * sp.Lp) / G) : 4);
  const F = w.seaFloor;
  if (!F || Math.abs(F.level - level) > w.h * 0.5 || Math.abs(F.Tp - Tp) > 0.15 * Tp || (F.geom !== w.geomVersion && (w.time ?? 0) - F.at >= SEA_FLOOR.every)) {
    // (what floats on it is not its bottom: a launch's own voxels read as the floor under it flipped its
    // shore wave on and off from one rebuild to the next, the sea under it jumping metres, and threw it
    // out of the water: browser check round 5, seaSpray's launch over in seconds)
    w.seaFloor = seaFloor(w, Tp, level, floatCells(w));
    w.seaFloor.geom = w.geomVersion;
    w.seaFloor.at = w.time ?? 0;
    w.seaFloor.version = (F?.version ?? 0) + 1;
  }
}
