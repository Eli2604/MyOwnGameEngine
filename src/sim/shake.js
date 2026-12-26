/**
 * Vibration and pressure waves (PLAN3 CY): one shared field of what shakes the ground and pushes
 * the air, sampled by each system that shows it (foliage, grass and trees, water, loose things, the
 * camera, the AI, the sound). w.shake:
 *
 *  - src: the steady sources, gathered from the vehicles ten times a second: a tank or a heavy
 *    truck moving (its tracks, its weight), a helicopter low (its blades' beat through the air into
 *    the ground; its rotor wash), a jet low (its roar; the wake of its pass, a trail of the last few
 *    seconds); a flyer's wing beats (sim/wingWash.js w.wingSrc: their
 *    wash as a rotor's, no tremble). Each { kind, p, ppv0 (mm/s at r0 = 10 m), f (Hz), alpha (1/m: the
 *    ground's loss at it), feltR (m), air (its push: rotor | wing | jet) };
 *  - blasts: the passing ones (sim/explosions.js explode, sim/ordnance.js battleBlast, a sonic
 *    boom): { p, E, W (kg TNT), t0, cg (m/s: the ground wave's speed), life, water }: a ground wave
 *    and an air wave running out from it, the bend they leave behind springing back;
 *  - fx: what the renderer draws once (render/shakeFx.js): 'wash' (rotor wash or a jet's spray on
 *    water), 'plume' (the column of an underwater blast), 'dome' (the surface lifted before it).
 *
 * The ground: the peak particle velocity (PPV, mm/s) of surface (Rayleigh) waves,
 *   PPV(r) = PPV0 · √(r0 / r) · e^(−α (r − r0)),  α = π f η / c  (Bornitz)
 * with the wave speed c and loss factor η of the ground at both ends (rock carries a tremble far,
 * soil less, sand and mud least: GROUNDS). A blast: the USBM law PPV = 1140 (r / √W)^−1.6 mm/s,
 * its front at r / c. People feel ~0.1 mm/s standing (0.04 lying down, an ear to the ground);
 * loose things rattle past ~2 mm/s and hop past ~50.
 *
 * The air: rotor wash, the induced velocity vi = √(m g / 2ρA) turned outward along the ground in
 * ground effect (a wall jet, ~vi·R/r, a few metres thick, weaker the higher it hovers); a jet's
 * wake, down and out from its path, dying in a second or two; a blast's air wave (Sadovsky's
 * overpressure, the wind behind its front by Rankine–Hugoniot).
 *
 * Quiet costs nothing: with no source and no blast every sampler returns at its first line, and the
 * gathering is a walk over the vehicles ten times a second. Nothing here works per voxel per frame.
 */
import { MATERIALS } from './materials.js';
import { F_LIQUID } from './world.js';
import { scatterSchool } from './fishSchool.js';
import { breakPane } from './windows.js';
import { groundAt, surfaceY, seaLevelOf } from './ground.js';
import { tntOf, shockWind, blastAt } from './blastLaw.js';

const TAU = Math.PI * 2;
const G = 9.81;
const RHO = 1.225;
const P0 = 101325;
const C_AIR = 343;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export const SHAKE = {
  r0: 10, // m: the distance a source's PPV0 is given at
  feel: 0.1, // mm/s: felt standing
  feelProne: 0.04, // mm/s: felt lying down
  quiet: 0.01, // mm/s: under this nothing shows
  rattle: 2, // mm/s: loose things rattle and creep
  hop: 50, // mm/s: they jump
  dust: 1.5, // mm/s: dust shaken down
  every: 0.1, // s between gatherings of the vehicles
  noiseEvery: 1, // s between a source's rumbles (w.noises)
  trail: 3, // s of a jet's path kept
  heavyKg: 3500, // a car heavier than this shakes the ground
  rotorR: 8, // m (ai/helicopter.js HELI.rotorR)
  heliKg: 5200,
};

/** How the ground carries a tremble: Rayleigh speed c (m/s), loss factor η. */
export const GROUNDS = {
  rock: { c: 1500, eta: 0.02 },
  hard: { c: 600, eta: 0.04 },
  soil: { c: 250, eta: 0.06 },
  sand: { c: 180, eta: 0.1 },
  mud: { c: 100, eta: 0.15 },
};
const KIND_OF = {
  bedrock: 'rock', hillRock: 'rock', basalt: 'rock', stone: 'rock', ashlar: 'rock', sandstone: 'rock', concrete: 'rock', glacierIce: 'rock', ice: 'rock', sinter: 'rock',
  gravel: 'hard', pebbles: 'hard', brick: 'hard', tiles: 'hard', steel: 'hard', deckSteel: 'hard', tephra: 'hard', coral: 'hard',
  beachSand: 'sand', whiteSand: 'sand', blackSand: 'sand', desertSand: 'sand', quarrySand: 'sand', ash: 'sand', snow: 'sand',
  mud: 'mud', water: 'mud', seaweed: 'mud', kelp: 'mud', seagrass: 'mud',
};

/** The kind of ground (GROUNDS key) at (x, z): its top voxel's material. */
export function groundKindAt(w, x, z) {
  if (!w?.colTop || !w.mat) return w?.groundKind ?? 'soil';
  const h = w.h;
  const ix = Math.floor(x / h), iz = Math.floor(z / h);
  if (ix < 0 || iz < 0 || ix >= w.nx || iz >= w.nz) return w.groundKind ?? 'soil';
  const top = w.colTop[ix + w.nx * iz];
  if (top < 0) return 'soil';
  const name = MATERIALS[w.mat[ix + w.nx * (top + w.ny * iz)]]?.name;
  return KIND_OF[name] ?? 'soil';
}

/** α (1/m) of a ground kind at f Hz. */
export const lossOf = (kind, f) => (Math.PI * f * GROUNDS[kind].eta) / GROUNDS[kind].c;

/** PPV (mm/s) at r m from a steady source of PPV0 at r0, through ground of loss α. */
export function ppvAt(ppv0, r, alpha) {
  const rr = Math.max(1, r);
  return ppv0 * Math.sqrt(SHAKE.r0 / rr) * Math.exp(-alpha * Math.max(0, rr - SHAKE.r0));
}

/** How far (m) a source is felt (PPV down to `at` mm/s). */
export function feltRange(ppv0, alpha, at = SHAKE.feel) {
  if (ppvAt(ppv0, 1, alpha) < at) return 0;
  let lo = 1, hi = 20000;
  for (let i = 0; i < 40; i++) {
    const m = Math.sqrt(lo * hi);
    if (ppvAt(ppv0, m, alpha) > at) lo = m;
    else hi = m;
  }
  return lo;
}

/** The kg of TNT of E J (sim/blastLaw.js). */
export { tntOf, shockWind };
/** A blast's PPV (mm/s) at r m (USBM, square-root scaling). */
export const blastPpv = (W, r) => 1140 * Math.pow(Math.max(0.5, r) / Math.sqrt(W), -1.6);
/** A blast's overpressure (Pa) at r m in the open (sim/blastLaw.js: Kingery–Bulmash). */
export const overpressure = (W, r) => blastAt(W, r).dP;
/** A sonic boom's overpressure (Pa) under a jet flying at alt m (~2 kPa at 100 m, ~70 Pa at 10 km). */
export const boomPressure = (alt) => 2000 * Math.pow(100 / Math.max(30, alt), 0.75);

export const shakeOf = (w) => (w.shake ??= { src: [], blasts: [], fx: [], surges: [], quakes: [], gatherT: 1e9, seq: 0, ms: 0, steps: 0 });

/**
 * Earthquakes (PLAN3 CZ; sim/quake.js starts and steps them): the ground motion of a quake of
 * magnitude M at a hypocentral distance R km, its peak ground velocity (cm/s) on rock,
 *   log10 PGV = 0.73·M − 1.6·log10 R − 1.4   (R = √(epicentral² + depth²), at least 3 km)
 * (the form of the strong-motion relations, Joyner and Boore 1981: ~14 cm/s at 14 km from an M 6,
 * ~70 from an M 7), amplified by the ground under the point (soft ground more: QUAKE.site), at
 * most QUAKE.maxPgv. The intensity felt (Modified Mercalli) by Wald et al. 1999: MMI = 3.47·log10
 * PGV + 2.35 (V and over). The waves arrive by distance: the P waves at R / 6 km/s (a quarter of
 * the shaking), the S waves at R / 3.5 (the strong phase, its duration by M, then dying away).
 */
export const QUAKE = {
  site: { rock: 0.8, hard: 1.0, soil: 1.4, sand: 1.7, mud: 2.0 },
  maxPgv: 300, // cm/s
  vp: 6, // km/s
  vs: 3.5,
  f: 1.5, // Hz: the shaking a building sways at
};
/** The peak ground velocity (cm/s) on rock of an M quake R km (hypocentral) off. */
export const quakePgv = (M, R) => Math.min(QUAKE.maxPgv, 10 ** (0.73 * M - 1.6 * Math.log10(Math.max(3, R)) - 1.4));
/** The Modified Mercalli intensity of a peak ground velocity (cm/s) (Wald et al. 1999). */
export const mmiOf = (pgv) => (pgv <= 0 ? 1 : Math.max(1, Math.min(12, pgv >= 1.5 ? 3.47 * Math.log10(pgv) + 2.35 : 2.9 + 2.1 * Math.log10(pgv))));
/** The strong phase's duration (s) of an M quake. */
export const quakeDuration = (M) => 2.5 * 10 ** (0.33 * (M - 4));
/** A quake's envelope (0..1) at s since its origin, R km off: its waves' arrival, the strong phase, the coda. */
export function quakeEnvelope(q, s, R) {
  const tp = R / QUAKE.vp, ts = R / QUAKE.vs;
  if (s < tp) return 0;
  if (s < ts) return 0.25 * Math.min(1, (s - tp) / 0.5);
  const u = s - ts, D = q.dur;
  if (u < 0.3 * D) return Math.min(1, 0.25 + u / 1.2);
  return Math.exp(-(u - 0.3 * D) / (0.35 * D));
}
/** When (s since its origin) a quake has died away R km off. */
export const quakeEnd = (q, R) => R / QUAKE.vs + 1.6 * q.dur;
/** A quake's hypocentral distance (km) from p (m). */
export const quakeDist = (q, p) => Math.hypot((p[0] - q.p[0]) / 1000, (p[2] - q.p[2]) / 1000, q.depth);
/** A quake's peak ground velocity (cm/s) at p now (by the ground kind there, its envelope). */
export function quakePgvAt(q, p, now, kind = 'soil') {
  const R = quakeDist(q, p);
  const e = quakeEnvelope(q, now - q.t0, R);
  return e <= 0 ? 0 : quakePgv(q.M, R) * (QUAKE.site[kind] ?? 1) * e;
}

/**
 * The water at (x, z): { y (its surface), depth, sea } or null (dry). under: a Set of owners whose
 * voxels are looked under (a vehicle's own hull over the water it wades: the column's top is its
 * deck, and the water was read as none: the tank's first pass through the pond read 0 m).
 */
export function waterAt(w, x, z, under = null) {
  // (sim/ground.js: the water over the first thing down the column, only the owners asked for seen
  // through; past the world's edge the open sea)
  const g = groundAt(w, x, z, under?.size ? { through: 'none', owners: under, bodies: false, ice: false } : UNDER_NONE);
  if (!g) {
    const sea = seaLevelOf(w, x, z);
    return sea != null && !(x >= 0 && z >= 0 && x < w.nx * w.h && z < w.nz * w.h) ? { y: sea, depth: 30, sea: true } : null;
  }
  if (!(g.water > 0.02)) return null;
  const top = g.y + g.water;
  const sea = seaLevelOf(w, x, z);
  return { y: top, depth: g.water, sea: sea != null && Math.abs(top - sea) < 1e-6 };
}
const UNDER_NONE = { through: 'none', bodies: false, ice: false };

/** The ground's height at (x, z): the top of whatever is there, the water, the sea (sim/ground.js surfaceY; 0 off the world). */
const groundY = (w, x, z) => surfaceY(w, x, z, 0);

const helisOf = (w) => (w.helis ?? []).map((s) => s.ai ?? (s.axes ? s : null)).filter(Boolean);

/** The steady sources now: the vehicles that shake the ground or push the air (gathered). */
function gather(w) {
  const S = shakeOf(w);
  const src = [];
  const now = w.time ?? 0;
  for (const c of w.cars ?? []) {
    if (c.dead || c.wreck) continue;
    const m = c.spec?.mass ?? c.mass ?? 1500;
    const tracked = !!c.spec?.tracked;
    if (!tracked && m < SHAKE.heavyKg) continue;
    const v = Math.hypot(c.vx ?? 0, c.vz ?? 0);
    // a tank: its tracks slapping, its weight rolling (~3 mm/s at 10 m at 10 m/s; its engine idling 0.3);
    // a truck: its axles over the bumps, by its weight
    const ppv0 = tracked ? 0.3 + 0.28 * v * (m / 62000) ** 0.5 : (0.03 + 0.05 * v) * (m / 10000);
    if (ppv0 < SHAKE.quiet * 3) continue;
    const p = [c.x ?? 0, c.y ?? 0, c.z ?? 0];
    // (what carries far is the low part of it: a few Hz to a dozen)
    const f = tracked ? 6 + 0.4 * v : 8 + 0.5 * v;
    src.push({ kind: tracked ? 'tank' : 'truck', p, ppv0, f, ground: groundKindAt(w, p[0], p[2]), ref: c, moving: v > 0.5 });
  }
  for (const hh of helisOf(w)) {
    const om = hh.omega ?? 0;
    if (!(om > 0.2) || !hh.p || hh.crashed) continue;
    const gy = typeof hh.ground === 'function' ? hh.ground(hh.p[0], hh.p[2]) : groundY(w, hh.p[0], hh.p[2]);
    const alt = Math.max(0, hh.p[1] - gy);
    const R = hh.rotorR ?? SHAKE.rotorR;
    const m = hh.mass ?? SHAKE.heliKg;
    const vi = Math.sqrt((m * G) / (2 * RHO * Math.PI * R * R)) * om;
    // (the blades' beat through the air into the ground: felt under a low one)
    const ppv0 = 0.5 * om * om * Math.exp(-alt / 40);
    const p = [hh.p[0], gy, hh.p[2]];
    src.push({ kind: 'heli', p, hub: hh.p.slice(), alt, ppv0, f: 17, ground: groundKindAt(w, p[0], p[2]), air: { type: 'rotor', R, vi, kH: Math.exp(-alt / (2 * R)) }, ref: hh, moving: true });
  }
  for (const F of w.flights ?? []) {
    for (const m of F.ai?.members ?? []) {
      if (!m.alive || !m.p) continue;
      const gy = groundY(w, m.p[0], m.p[2]);
      const alt = Math.max(0, m.p[1] - gy);
      const v = m.v ?? 0;
      // its trail: where it has been (the wake left behind it, the spray under it)
      const T = (m._shakeTrail ??= []);
      T.push({ p: m.p.slice(), t: now, alt, gy, v });
      while (T.length && now - T[0].t > SHAKE.trail) T.shift();
      if (alt > 400 && !(v > 330)) continue;
      const ppv0 = 1.2 * (v / 250) ** 2 * Math.exp(-alt / 80);
      const p = [m.p[0], gy, m.p[2]];
      src.push({ kind: 'jet', p, alt, ppv0, f: 30, ground: groundKindAt(w, p[0], p[2]), air: { type: 'jet', U0: 40 * clamp(v / 200, 0.3, 1.6) * Math.exp(-alt / 60), trail: T }, ref: m, moving: true, v, supersonic: v > 0.98 * C_AIR, h: m.h ?? 0 });
    }
  }
  // the flyers' wing beats (sim/wingWash.js, FEAT-364, gathered there): their wash as a rotor's, no tremble
  for (const s of w.wingSrc ?? []) src.push({ ...s, ppv0: 0, f: 0, ground: groundKindAt(w, s.p[0], s.p[2]) });
  for (const s of src) {
    s.alpha = lossOf(s.ground, s.f);
    s.feltR = feltRange(s.ppv0, s.alpha);
    s.slant = s.alt ?? 0;
  }
  S.src = src;
  return src;
}

/** Is anything shaking at all? */
export const shaking = (w) => !!w?.shake && (w.shake.src.length > 0 || w.shake.blasts.length > 0 || w.shake.quakes?.length > 0);

/**
 * The ground's tremble at p: into out { ppv (mm/s), f (Hz), dir [x, z] (from the strongest),
 * kind (its source's), from (its place) }. The steady sources and the blasts' waves passing.
 */
export function groundShakeAt(w, p, out = {}) {
  out.ppv = 0;
  out.f = 0;
  out.kind = null;
  out.from = null;
  const S = w?.shake;
  if (!S || (!S.src.length && !S.blasts.length && !S.quakes?.length)) return out;
  const rk = groundKindAt(w, p[0], p[2]);
  let sum = 0, best = 0;
  // an earthquake's waves (PLAN3 CZ): cm/s, here in mm/s
  if (S.quakes?.length)
    for (const q of S.quakes) {
      const v = 10 * quakePgvAt(q, p, w.time ?? 0, rk);
      sum += v * v;
      if (v > best) {
        best = v;
        out.f = QUAKE.f;
        out.kind = 'quake';
        out.from = q.p;
      }
    }
  for (const s of S.src) {
    const r = Math.hypot(p[0] - s.p[0], p[2] - s.p[2], s.slant ?? 0);
    const a = 0.5 * (s.alpha + lossOf(rk, s.f));
    const v = ppvAt(s.ppv0, r, a);
    sum += v * v;
    if (v > best) {
      best = v;
      out.f = s.f;
      out.kind = s.kind;
      out.from = s.p;
    }
  }
  const now = w.time ?? 0;
  for (const b of S.blasts) {
    const r = Math.hypot(p[0] - b.p[0], p[1] - b.p[1], p[2] - b.p[2]);
    const tau = now - b.t0 - r / b.cg;
    if (tau < 0 || tau > 2) continue;
    const env = Math.min(1, tau / 0.04) * Math.exp(-tau / 0.35);
    const a = lossOf(rk, 10) - lossOf('soil', 10) + b.extraLoss;
    const v = b.ppvK * blastPpv(b.W, r) * Math.exp(-Math.max(0, a) * r) * env;
    sum += v * v;
    if (v > best) {
      best = v;
      out.f = 10;
      out.kind = b.kind;
      out.from = b.p;
    }
  }
  out.ppv = Math.sqrt(sum);
  return out;
}

const _o = {};
/** Does someone at p feel the ground shake? null, or { p (towards it), ppv, kind }. prone: lying down. */
export function feels(w, p, { prone = false } = {}) {
  const g = groundShakeAt(w, p, _o);
  if (g.ppv < (prone ? SHAKE.feelProne : SHAKE.feel)) return null;
  return { p: g.from?.slice() ?? null, ppv: g.ppv, kind: g.kind };
}

/** How hard the camera shakes (0..0.6, as sim/impact.js shakeAt) for a viewer at p. */
export function cameraShake(w, p) {
  if (!shaking(w)) return 0;
  const g = groundShakeAt(w, p, _o);
  if (g.ppv < 0.3) return 0;
  return clamp(Math.log10(g.ppv / 0.3) * 0.16, 0, 0.6);
}

/** A wash's wall jet's thickness (m) r m out from under it (its push e^(−y / δ) up from the ground). */
export const washDepth = (r) => 0.25 * r + 2;

/**
 * A rotor's or a flyer's wash (s: a source with air { type: 'rotor' | 'wing', R, vi, kH }, s.p the ground under
 * it, s.alt its height) at p added into out [x, y, z] (m/s), × k: under the disc down, out along the ground
 * beyond it (a wall jet, ~vi R / r, thicker further out). Also what sim/wingAir.js writes into the air grid.
 */
export function washAirAt(s, p, out, k = 1) {
  const A = s.air;
  const dx = p[0] - s.p[0], dz = p[2] - s.p[2];
  const r = Math.hypot(dx, dz);
  const R = A.R;
  if (r > 7 * R) return out;
  const y = p[1] - s.p[1]; // over the ground under it
  if (y > s.alt + 1) return out;
  // under the disc: down; out along the ground beyond it (a wall jet, thicker further out)
  if (r < 1.2 * R) {
    const kd = 1 - clamp((r - 0.8 * R) / (0.4 * R), 0, 1);
    out[1] -= k * A.vi * (1.3 - 0.4 * A.kH) * kd * Math.exp(-Math.max(0, s.alt - y) / (3 * R)) * (y < 0.5 ? 0.3 : 1);
  }
  const U = 1.4 * A.vi * A.kH * (r < R ? r / R : R / r) * (1 - clamp((r - 5 * R) / (2 * R), 0, 1));
  const delta = washDepth(r);
  const u = k * U * Math.exp(-Math.max(0, y) / delta);
  if (r > 1e-3) {
    out[0] += (dx / r) * u;
    out[2] += (dz / r) * u;
  }
  return out;
}

/**
 * The push of the air at p from the field (rotor wash, a jet's wake, a blast's wind) added into
 * out [x, y, z] (m/s). Nothing (and at once) when it is quiet. skip: an air type left out (airAt: 'wing'
 * in an air cell the wings' push is written into already, sim/wingAir.js: not counted twice).
 */
export function airShakeAt(w, p, out, skip = null) {
  const S = w?.shake;
  if (!S || (!S.src.length && !S.blasts.length)) return out;
  const now = w.time ?? 0;
  for (const s of S.src) {
    const A = s.air;
    if (!A || A.type === skip) continue;
    if (A.type === 'rotor' || A.type === 'wing') {
      // (a flyer's wing beats push the air down and out as a rotor does: sim/wingWash.js)
      washAirAt(s, p, out);
    } else if (A.type === 'jet') {
      const T = A.trail;
      let bd = 1e9, bq = null;
      for (let i = T.length - 1; i >= 0; i -= 1) {
        const q = T[i];
        const d = Math.hypot(p[0] - q.p[0], p[1] - q.p[1], p[2] - q.p[2]);
        if (d < bd) {
          bd = d;
          bq = q;
        }
      }
      if (!bq || bd > 120) continue;
      const tau = now - bq.t;
      const u = A.U0 * Math.exp(-tau / 1.2) * Math.exp(-bd / 25);
      if (u < 0.05) continue;
      const hx = p[0] - bq.p[0], hz = p[2] - bq.p[2], hl = Math.hypot(hx, hz) || 1;
      out[0] += (hx / hl) * u * 0.7;
      out[1] -= u * 0.5;
      out[2] += (hz / hl) * u * 0.7;
    }
  }
  for (const b of S.blasts) {
    if (!b.air) continue;
    const dx = p[0] - b.p[0], dy = p[1] - b.p[1], dz = p[2] - b.p[2];
    const r = Math.hypot(dx, dy, dz);
    const tau = now - b.t0 - r / C_AIR;
    if (tau < 0 || tau > 1.5) continue;
    // the wind behind the front (a few ms in truth: drawn over a few tenths so the bend reads), then the suck back
    const u = shockWind(overpressure(b.W, r)) * (tau < 0.25 ? 1 - tau / 0.25 : -0.15 * Math.exp(-(tau - 0.25) / 0.4));
    if (Math.abs(u) < 0.05 || r < 1e-3) continue;
    out[0] += (dx / r) * u;
    out[1] += (dy / r) * u * 0.5;
    out[2] += (dz / r) * u;
  }
  return out;
}

const _air = [0, 0, 0];
/** airAt's hook (sim/airAt.js): the field's push into its { vx, vy, vz, speed } (skip: as airShakeAt's). */
export function addShakeAir(w, p, o, skip = null) {
  _air[0] = _air[1] = _air[2] = 0;
  airShakeAt(w, p, _air, skip);
  if (_air[0] === 0 && _air[1] === 0 && _air[2] === 0) return o;
  o.vx += _air[0];
  o.vy += _air[1];
  o.vz += _air[2];
  o.speed = Math.hypot(o.vx, o.vy, o.vz);
  return o;
}

/**
 * A blast (energy E J) at p into the field: its waves through the ground and the air, and in or by
 * the water the dome, the plume, the rings, the foam, the fish stunned, the waves sent at the
 * shore. o: { kind ('blast' | 'boom'), water (true: known to be in the water), air (false: none) }.
 * Returns the blast record.
 */
export function shakeBlast(sim, p, E, o = {}) {
  const w = sim.world ?? sim;
  const S = shakeOf(w);
  const now = w.time ?? 0;
  const W = tntOf(E);
  const gk = groundKindAt(w, p[0], p[2]);
  const wa = waterAt(w, p[0], p[2]);
  const reach = Math.max(0.6, 0.35 * Math.cbrt(W)); // (how near the surface still throws a column)
  const inWater = !!wa && (o.water || p[1] <= wa.y + reach);
  const b = {
    kind: o.kind ?? 'blast', p: p.slice(), E, W, t0: now, cg: GROUNDS[gk].c, life: 2.5, air: o.air !== false,
    // (a charge under water couples into the ground less, and a boom from the sky lightly)
    ppvK: o.ppvK ?? (inWater ? 0.4 : 1), extraLoss: 0, water: inWater,
    pushR: Math.max(2, 4 * Math.cbrt(W) * 3), bend: clamp(0.35 + 0.25 * Math.log10(1 + W * 10), 0.3, 1.2),
  };
  S.blasts.push(b);
  if (S.blasts.length > 16) S.blasts.shift();
  if (inWater) waterBlast(sim, w, b, wa);
  return b;
}

function waterBlast(sim, w, b, wa) {
  const S = shakeOf(w);
  const now = b.t0;
  const W = b.W;
  const c3 = Math.cbrt(W);
  const depth = Math.max(0, wa.y - b.p[1]);
  const x = b.p[0], z = b.p[2], y = wa.y;
  // the dome (the spall lifted by the shock), then the plume; deeper, a lower, wider dome and a later plume
  const shallow = Math.exp(-depth / (6 * c3 + 1));
  const H = clamp(9 * Math.pow(W, 0.25) * (0.35 + 0.65 * Math.min(1, depth / (1.5 * c3 + 0.3)) ** 0.5) * (0.4 + 0.6 * shallow), 0.8, 120);
  const Rd = clamp(1.6 * c3 + 0.6 * depth, 0.6, 60);
  // (the dome held long enough to be seen, a large charge's longer; the plume breaking through it
  // as it tops out: the white dome first, then the spray, then the rings running out)
  const domeLife = clamp(0.45 + 0.05 * depth + 0.08 * c3, 0.45, 2.5);
  S.fx.push({ kind: 'dome', p: [x, y, z], R: Rd, H: clamp(0.8 * Math.pow(W, 0.25), 0.2, 12), t: now, life: domeLife, id: ++S.seq });
  S.fx.push({ kind: 'plume', p: [x, y, z], H, R: clamp(0.5 * c3 + 0.2 * depth, 0.3, 30), t: now, delay: 0.55 * domeLife, id: ++S.seq });
  // the rings: a short steep one and a long one that runs to the shore
  const R = (w.splashRings ??= []);
  const lam = clamp(4 * Math.pow(W, 0.25), 1.2, 25);
  R.push({ p: [x, y, z], amp: clamp(0.25 * c3, 0.03, 2), lam, c: Math.sqrt((G * lam) / TAU), t: now, life: 30 });
  R.push({ p: [x, y, z], amp: clamp(0.1 * c3, 0.02, 1), lam: lam * 0.35, c: Math.sqrt((G * lam * 0.35) / TAU), t: now, life: 10 });
  while (R.length > 32) R.shift();
  (w.splashFoam ??= []).push({ x, z, r0: Rd * 0.6, grow: 1 + 0.6 * c3, s: 1, t0: now, dur: 10 + 2 * c3 });
  (w.plantEvents ??= []).push({ kind: 'whump', pos: [x, y, z], time: now, gain: clamp(0.4 + 0.3 * c3, 0.4, 2), S: 60 + 40 * c3, size: Rd, range: 200 + 200 * c3 });
  (w.events ??= []).push({ type: 'waterBlast', pos: [x, y, z], time: now, plume: H, dome: Rd, energy: b.E });
  // the fish: stunned within the shock's reach (more in deeper water: the surface cuts it off above a shallow one)
  const Rs = clamp(6 * c3 * (0.6 + 0.4 * Math.min(1, depth / 3)), 2, 200);
  b.stunned = stunFish(w, b.p, Rs, now, b.p);
  b.stunR = Rs;
  // the waves sent at the shore: where the long ring meets it (16 ways out), its foam and spray there in time
  if (wa.sea || wa.depth < 50) {
    const amp0 = clamp(0.25 * c3, 0.03, 2);
    const cR = Math.sqrt((G * lam) / TAU) * 0.5; // (its group runs at half the waves' speed)
    const surges = [];
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * TAU;
      const ux = Math.cos(a), uz = Math.sin(a);
      for (let d = 2; d < 400; d += Math.max(1, w.h ?? 1)) {
        if (waterAt(w, x + ux * d, z + uz * d)) continue;
        const amp = amp0 * Math.sqrt(lam / Math.max(lam, d));
        if (amp > 0.015) surges.push({ p: [x + ux * d, y, z + uz * d], at: now + d / cR, amp, dir: [ux, uz] });
        break;
      }
    }
    if (surges.length) S.surges.push(...surges);
  }
}

/**
 * The fish within R of p stunned (sim/fishSchool.js: they drift up, still, for a while); the ones
 * beyond it scattered. Returns how many were stunned.
 */
export function stunFish(w, p, R, now = w.time ?? 0, from = p) {
  let n = 0;
  for (const s of w.marine?.schools ?? []) {
    const d0 = Math.hypot(s.c[0] - p[0], s.c[1] - p[1], s.c[2] - p[2]);
    if (d0 > R * 2.5 + (s.R0 ?? 5)) continue;
    s.stun ??= new Float64Array(s.n);
    for (let i = 0; i < s.n; i++) {
      const k = i * 3;
      const d = Math.hypot(s.pos[k] - p[0], s.pos[k + 1] - p[1], s.pos[k + 2] - p[2]);
      if (d < R) {
        // (the nearer, the longer: a minute close in, a few seconds at the edge)
        s.stun[i] = Math.max(s.stun[i], now + 4 + 56 * (1 - d / R) ** 2);
        s.stunUntil = Math.max(s.stunUntil ?? 0, s.stun[i]);
        n++;
      }
    }
    if (d0 < R * 2.5) scatterSchool(s, from, now);
  }
  return n;
}

/** Things in w.loose shaken: small ones rattle and creep, past SHAKE.hop they jump. */
function rattleLoose(w, dt, rand) {
  if (!w.loose?.length) return;
  const g = {};
  for (const o of w.loose) {
    if (o.held || o.flying || o.gone || !o.p) continue;
    groundShakeAt(w, o.p, g);
    if (g.ppv < SHAKE.rattle) {
      if (o.rattle) o.rattle = 0;
      continue;
    }
    const m = o.mass ?? 1;
    // the light ones more: a cup more than a crate (its rattle: m of jitter, render/loose.js may draw it)
    const k = clamp(g.ppv / 20, 0, 1) / Math.max(0.5, Math.cbrt(m));
    o.rattle = 0.002 + 0.01 * k;
    // creeping: a few mm a second, a random walk, away from the source a little
    const ax = g.from ? o.p[0] - g.from[0] : 0, az = g.from ? o.p[2] - g.from[2] : 0, al = Math.hypot(ax, az) || 1;
    const step = 0.004 * k * dt * 10;
    o.p[0] += (rand() - 0.5) * step + (ax / al) * step * 0.3;
    o.p[2] += (rand() - 0.5) * step + (az / al) * step * 0.3;
    o.shaken = (o.shaken ?? 0) + step;
    if (g.ppv > SHAKE.hop && !o.flying) {
      const up = Math.min(4, g.ppv / 60);
      w.thrown ??= [];
      o.flying = true;
      o.v = [(ax / al) * up * 0.3, 1 + up, (az / al) * up * 0.3];
      w.thrown.push({ kind: 'object', ref: o, p: o.p.slice(), v: o.v.slice(), t: 0, spin: [o.v[2] * 0.8, 0.5, -o.v[0] * 0.8], hop: true, since: w.time ?? 0 });
    }
  }
}

/** Dust: shaken off the ground round a heavy one, and whipped up from dry ground under a rotor. */
function dust(w, s, rand) {
  if (!Array.isArray(w.debris) || !w.mat || w.debris.length > 2500) return;
  const isRotor = s.air?.type === 'rotor' || s.air?.type === 'wing';
  const k = isRotor ? s.air.kH * s.air.vi / 10 : s.ppv0 / 4;
  if (k < 0.15 || (s.ground === 'mud' && !isRotor)) return;
  if (isRotor && waterAt(w, s.p[0], s.p[2])) return;
  const n = Math.min(10, Math.round(k * (isRotor ? 8 : 3)));
  const R = isRotor ? s.air.R : 3;
  const h = w.h;
  for (let j = 0; j < n; j++) {
    const a = rand() * TAU, r = R * (isRotor ? 0.8 + 0.8 * rand() : 0.4 + 0.8 * rand());
    const x = s.p[0] + Math.cos(a) * r, z = s.p[2] + Math.sin(a) * r;
    const ix = Math.floor(x / h), iz = Math.floor(z / h);
    if (ix < 0 || iz < 0 || ix >= w.nx || iz >= w.nz) continue;
    const top = w.colTop?.[ix + w.nx * iz] ?? -1;
    if (top < 0) continue;
    const gi = ix + w.nx * (top + w.ny * iz);
    if (w.flags[gi] & F_LIQUID) continue;
    const out = isRotor ? 0.5 * s.air.vi * s.air.kH : 0.3;
    const tint = w.tint ? [w.tint[gi * 3], w.tint[gi * 3 + 1], w.tint[gi * 3 + 2]] : [120, 100, 80];
    w.debris.push({ p: [x, (top + 1) * h + 0.05, z], v: [Math.cos(a) * out, 0.4 + rand() * (isRotor ? 1.5 : 0.6), Math.sin(a) * out], mat: w.mat[gi], temp: 15, skin: 15, fuel: 0, moist: 0, melt: 0, char: 0, flags: 0, dens: 1, owner: 0, tint, age: 0, flake: true, dust: true, silent: true });
  }
}

/** Over water: a rotor's wash blows a ring of spray and ripples out; a jet low over it leaves a trail of spray. */
function overWater(w, s, now) {
  const S = shakeOf(w);
  if (s.air?.type === 'rotor') {
    if (s.alt > 4 * s.air.R) return;
    const wa = waterAt(w, s.p[0], s.p[2]);
    if (!wa) return;
    const A = s.air;
    const U = 1.4 * A.vi * A.kH;
    const ringR = A.R * (1.1 + 0.25 * Math.min(3, s.alt / A.R));
    S.fx.push({ kind: 'wash', p: [s.p[0], wa.y, s.p[2]], R: ringR, U, S: A.kH * A.vi / 10, t: now, id: ++S.seq });
    if (!s.ref._washRing || now - s.ref._washRing > 0.45) {
      s.ref._washRing = now;
      const R = (w.splashRings ??= []);
      R.push({ p: [s.p[0], wa.y, s.p[2]], amp: clamp(0.006 * U * A.kH, 0.003, 0.08), lam: 0.9, c: clamp(0.25 * U, 1, 4), t: now, life: 5 });
      while (R.length > 32) R.shift();
      (w.splashFoam ??= []).push({ x: s.p[0], z: s.p[2], r0: A.R * 0.7, grow: 0.6, s: clamp(0.35 * A.kH, 0.05, 0.5), t0: now, dur: 1.2 });
    }
  } else if (s.air?.type === 'jet') {
    if (s.alt > 30 || !(s.v > 60)) return;
    const wa = waterAt(w, s.p[0], s.p[2]);
    if (!wa) return;
    const k = (1 - s.alt / 30) * clamp(s.v / 200, 0.3, 1.5);
    S.fx.push({ kind: 'wash', trail: true, p: [s.p[0], wa.y, s.p[2]], R: 2 + s.alt * 0.2, U: 0.1 * s.v * k, S: k, h: s.h, t: now, id: ++S.seq });
  }
}

/** A supersonic jet: its boom along the ground, every two seconds, the windows rattled (or a weak pane broken). */
function sonicBoom(sim, w, s, now) {
  if (now - (s.ref._boomT ?? -1e9) < 2 || s.alt > 15000) return;
  s.ref._boomT = now;
  const dP = boomPressure(s.alt);
  // (the carpet: the boom reaches the ground behind it, at about its height to the side)
  const b = shakeBlast(sim, [s.p[0], s.p[1], s.p[2]], 0, { kind: 'boom', air: false, ppvK: 0 });
  b.boom = dP;
  b.ppvK = 0;
  (w.events ??= []).push({ type: 'sonicBoom', pos: s.p.slice(), time: now, dP });
  (w.plantEvents ??= []).push({ kind: 'boom', pos: s.p.slice(), time: now, gain: clamp(dP / 800, 0.3, 2), range: 3 * s.alt + 2000 });
  for (const [wi, W] of (w.windows ?? []).entries()) {
    const o = W.origin ?? W.p;
    if (!o) continue;
    const d = Math.hypot(o[0] - s.p[0], o[2] - s.p[2]);
    const at = dP * Math.pow(Math.max(1, s.alt) / Math.max(s.alt, Math.hypot(d, s.alt)), 0.75);
    if (at < 50) continue;
    W.rattle = { t: now, amp: clamp(at / 500, 0.1, 1) };
    if (at > 1500 && sim.world && W.panes?.length) {
      const k = W.panes.findIndex((q) => !q.broken);
      if (k >= 0) breakPane(sim, wi, k, { speed: 2 });
    }
  }
}

/**
 * Every step: the sources gathered (ten times a second), the blasts past their time gone, and what
 * the field does in the simulation: rumbles the AI hears and feels, loose things rattled, dust
 * shaken up, spray and ripples over the water, a sonic boom's carpet.
 */
export function stepShake(sim, dt) {
  const w = sim.world;
  const t0 = performance.now();
  const S = shakeOf(w);
  const now = w.time ?? 0;
  if (S.blasts.length && now - S.blasts[0].t0 > S.blasts[0].life) S.blasts = S.blasts.filter((b) => now - b.t0 <= b.life);
  if (S.fx.length && now - S.fx[0].t > 3) S.fx = S.fx.filter((f) => now - f.t <= 3);
  S.gatherT += dt;
  const busy = !!(w.cars?.length || w.helis?.length || w.flights?.length || w.wingSrc?.length || S.src.length || S.blasts.length || S.quakes?.length);
  if (busy && S.gatherT >= SHAKE.every) {
    const span = Math.min(S.gatherT, 0.5);
    S.gatherT = 0;
    // (its own stream: the simulation's random numbers left as they were, the battles' outcomes with them)
    const rand = () => ((S.seed = ((S.seed ?? 12345) * 16807) % 2147483647) / 2147483647);
    for (const s of gather(w)) {
      // the rumble: heard and felt by the AI (ai/perception.js hears: a noise that carries its felt range)
      if (s.feltR > 5 && s.moving) {
        if (now - (s.ref._rumbleT ?? -1e9) >= SHAKE.noiseEvery) {
          s.ref._rumbleT = now;
          (w.noises ??= []).push({ p: s.p.slice(), loud: s.feltR, dB: 0, time: now, kind: 'rumble', source: s.ref, felt: s.kind });
        }
      }
      overWater(w, s, now);
      if (s.supersonic) sonicBoom(sim, w, s, now);
      if (rand() < span * 4) dust(w, s, rand);
    }
    if (S.src.length || S.blasts.length || S.quakes?.length) rattleLoose(w, span, rand);
  } else if (!busy && S.src.length) S.src = [];
  // the waves a water blast sent reaching the shore: spray and foam up the beach
  if (S.surges?.length) {
    const left = [];
    for (const q of S.surges) {
      if (now < q.at) {
        left.push(q);
        continue;
      }
      (w.splashFoam ??= []).push({ x: q.p[0], z: q.p[2], r0: 1 + 6 * q.amp, grow: 0.8, s: clamp(q.amp * 3, 0.2, 1), t0: now, dur: 4 });
      S.fx.push({ kind: 'wash', surge: true, p: q.p.slice(), R: 0.5, U: 2 + 6 * q.amp, S: clamp(q.amp * 4, 0.1, 1.5), dir: q.dir, t: now, id: ++S.seq });
      (w.events ??= []).push({ type: 'blastSurge', pos: q.p.slice(), time: now, amp: q.amp });
    }
    S.surges = left;
  }
  if (S.src.length || S.blasts.length || S.quakes?.length) {
    S.ms += performance.now() - t0;
    S.steps++;
  }
}

/**
 * The renderer's view of the field (render/shakeFx.js): up to n bends for the grass and the trees
 * (`push`: x, z, lean (0..~1.2), reach m; `trem`: tremble amplitude m, Hz, reach m), the strongest
 * near the eye first, and up to n ripple sources for the water. Into out { push: [], trem: [], ripple: [] }.
 */
export function shakeView(w, eye, n = 4, out = { push: [], trem: [], ripple: [] }) {
  out.push.length = out.trem.length = out.ripple.length = 0;
  const S = w?.shake;
  if (!S || (!S.src.length && !S.blasts.length && !S.quakes?.length)) return out;
  const now = w.time ?? 0;
  const L = [];
  // an earthquake: the whole ground trembles (its displacement ~ PGV / 2πf), everywhere at once
  for (const q of S.quakes ?? []) {
    const c = eye ?? q.p;
    const v = quakePgvAt(q, c, now, 'soil') / 100;
    if (v < 0.005) continue;
    L.push({ x: c[0], z: c[2], y: c[1] ?? 0, lean: 0, reach: 0, tremA: clamp(v / (TAU * QUAKE.f), 0, 0.15), f: QUAKE.f, tremR: 1e5, key: 1e6, ripA: 10 * v, alpha: 1e-5 });
  }
  for (const s of S.src) {
    const d = eye ? Math.hypot(s.p[0] - eye[0], s.p[2] - eye[2]) : 0;
    let lean = 0, reach = 0;
    if (s.air?.type === 'rotor' || s.air?.type === 'wing') {
      lean = clamp(s.air.kH * s.air.vi / 12, 0, 1.2);
      reach = s.air.R * (3 + 3 * s.air.kH);
    } else if (s.air?.type === 'jet') {
      const T = s.air.trail;
      const q = T[T.length - 1];
      lean = clamp(s.air.U0 / 30, 0, 1.2);
      reach = 30 + 0.5 * (q?.alt ?? 0);
    }
    const tremR = Math.max(5, s.feltR * 0.6);
    const tremA = clamp(0.004 * Math.sqrt(s.ppv0), 0, 0.05);
    if (lean < 0.02 && tremA < 0.0005) continue;
    L.push({ x: s.p[0], z: s.p[2], y: s.p[1], lean, reach, tremA, f: s.f, tremR, key: (lean + tremA * 20) / (1 + d / 100), ripA: s.ppv0, alpha: s.alpha });
  }
  for (const b of S.blasts) {
    const tau = now - b.t0;
    if (b.kind === 'boom' || tau > b.life) continue;
    const front = C_AIR * tau;
    const R = Math.min(b.pushR, front + 0.5);
    // out with the front, then back past the rest and settling (a damped spring)
    const lean = b.bend * (tau < 0.3 ? 1 : Math.exp(-(tau - 0.3) / 0.5) * Math.cos((tau - 0.3) * 5));
    const d = eye ? Math.hypot(b.p[0] - eye[0], b.p[2] - eye[2]) : 0;
    L.push({ x: b.p[0], z: b.p[2], y: b.p[1], lean, reach: R, tremA: 0.03 * Math.exp(-tau / 0.4), f: 10, tremR: b.pushR * 2, key: (Math.abs(lean) + 1) * 10 / (1 + d / 100), ripA: blastPpv(b.W, 10) * Math.exp(-tau / 0.5) * 0.05, alpha: 0.01 });
  }
  L.sort((a, b) => b.key - a.key);
  for (let k = 0; k < Math.min(n, L.length); k++) {
    const e = L[k];
    out.push.push([e.x, e.z, e.lean, e.reach]);
    out.trem.push([e.tremA, e.f, e.tremR, e.y]);
    out.ripple.push([e.x, e.z, e.ripA, e.alpha]);
  }
  return out;
}
