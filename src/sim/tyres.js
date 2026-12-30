import { carToWorld, carRot, G } from './carPhysics.js';
import { shardsNear } from './windows.js';
import { simRandom } from './rng.js';

/**
 * Tyres (PLAN3 EU): every wheel's tyre of a car, a truck, the SUV, a motorcycle or a bicycle as what
 * it is, a vessel of air on a carcass, the one model each vehicle's dynamics reads (sim/carPhysics.js
 * the axle model and physics/carCore.js its springs, sim/suvDynamics.js per wheel, sim/bikeDynamics.js).
 *
 *  - Its air: a gauge pressure P (by kind: a car's 2.3 bar, a truck's 6.5, a bicycle's 3.5) in a
 *    volume V. A hole lets it out through its area A as an orifice does (sonic, choked, while the
 *    pressure is over ~0.9 bar gauge: dP/dt = −198.6·A/V·P_abs; then the subsonic flow, sqrt(2ΔP·ρ)):
 *    a rifle round's two holes (in and out, ~5×10⁻⁵ m² with their discharge) empty a car's tyre in
 *    ~4 s, a spike strip's hollow spikes (3 mm bores, one to three of them) in 10–20 s, a glass cut by
 *    its size in a minute or so, a nail (its shank in the hole) in ten minutes; a blowout at once.
 *  - What the pressure does (f = P / P0): the tyre's vertical stiffness is mostly its air (the carcass
 *    ~12 %): it squashes more under the same load (the contact patch longer, the sidewall bulging), the
 *    corner sits lower; at the sidewall's height (`wall`) the rim is on the road (stiff, steel on the
 *    ground: sparks on a hard surface, little grip). Its cornering stiffness and grip fall with it, its
 *    rolling resistance climbs (~0.14 flat, ~0.25 on the rim): one corner dragging pulls the car to its
 *    side (a yaw moment through each model's own forces; a front one also turns the compliant steering
 *    on its scrub radius, sim/suvDynamics.js).
 *  - Heat: a tyre run soft at speed flexes and heats; past its limit it blows out (a bang, at once flat).
 *  - What holes it, all through the engine's shared paths: a round (sim/wounds.js shoot: `tyreShot`
 *    along its ray; sim/ordnance.js carHit, the SUV's corners and the cars' 'tyres' zone through
 *    vehicles/core/damage.js), a crash that breaks the wheel (sim/suvParts.js crashDamage), the lying glass
 *    (sim/windows.js w.shards, the crash glass, the mirrors' shards: a float shard or a piece edge-up
 *    under the patch, by its size; tempered cubes do not), a spike strip or a nail board on the road
 *    (its model file public/library/models/spikeStrip.json: w.tyreHazards; broken glass: glassPatch, w.shards).
 *
 * c.tyre[i] (FL, FR, RL, RR; a bike's front, rear): { kind, P0, P, V, wall, holes (m² of hole), f, kt
 * (× the tyre's vertical stiffness), mu (× its grip), ca (× its cornering stiffness), defl (m it is squashed under its load), drop (m lower than at full pressure), rim (the
 * rim on the ground), dcrr (its rolling resistance over a good tyre's), heat (0..1: blows at 1), flat, blown, shred (the tyre torn off the rim), causes }.
 * c.flats (the SUV's flags, kept for what reads them) follows `flat`; a flag set from outside (a crash,
 * a test) flattens it, cleared from outside mends it.
 *
 *   tyresOf(c)                       its tyres (made on first use)
 *   tyreOf(c, i)                     the one the dynamics read (none yet: by c.flats, else a good one)
 *   holeTyre(c, i, cause, o)         a hole: 'bullet' | 'spike' | 'shard' | 'nail' | 'blowout'; o: { n, size, p }
 *   mendTyre(c, i?)                  a new tyre (the pit: all of them)
 *   stepTyres(w, cars, dt)           each step: the air out, the heat, what lies under each wheel, the effects
 *   tyreShot(w, from, d, max)        a ray against every vehicle's tyres: { c, i, t, p } or null
 *   tyreDriver(c, dt)                an AI driver's reaction (limp or pull over); returns what he does
 *   glassPatch(H, rng)               a patch of broken glass's shards (a spike strip of kind glass: models/voxelizer.js)
 *   wheelSpots(c)                    each wheel's place in its frame [x forward, y up, z right] and its radius
 */
export const TYRE = {
  // by kind: gauge pressure (Pa), the air's volume (m³), the sidewall's height (m: rim to tread)
  kinds: {
    car: { P0: 2.3e5, V: 0.03, wall: 0.1 },
    suv: { P0: 2.5e5, V: 0.04, wall: 0.114 },
    truck: { P0: 6.5e5, V: 0.09, wall: 0.17 },
    motorcycle: { P0: 2.4e5, V: 0.012, wall: 0.075 },
    bicycle: { P0: 3.5e5, V: 0.0025, wall: 0.035 },
  },
  // a hole's effective area (m², the orifice's discharge in it) by its cause
  hole: { bullet: 5.4e-5, spike: 5e-6, nail: 2.5e-7, shardMin: 8e-7, shardMax: 2.4e-5 },
  carcass: 0.12, // (the share of a tyre's vertical stiffness that is not its air)
  flatAt: 0.2, // f below which it is flat (the flag, the driver's alarm)
  feelAt: 0.55, // f below which a driver feels it
  rimMu: 0.32, // (steel on the road)
  shredM: 400, // m run on the rim before the tyre is torn off it
  heatAt: 1.35, // its flex (its deflection over its own at full pressure) past which it heats
  heatK: 0.09, // heat a second per unit of flex over that, at 30 m/s
  cool: 0.04, // its heat lost a second
  shardCut: 0.015, // the chance a lying float shard (8 cm) under the patch cuts it
  limpV: 6, // m/s an AI driver limps on at, on a lap, to the pit
  react: 0.8, // s before a driver reacts
};
const ATM = 101325;
const RT = 287 * 293; // (air at 20 °C: P = ρ·RT)
const CHOKE = 198.6; // (√(γ/RT)·(2/(γ+1))^((γ+1)/(2(γ−1)))·RT: the choked flow's rate)
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** A good tyre's factors (none on the car yet), and a flat one's (c.flats set, none yet). */
export const TYRE_OK = Object.freeze({ f: 1, kt: 1, mu: 1, ca: 1, dcrr: 0, defl: 0, drop: 0, rim: false, flat: false, wall: 0.1, holes: 0 });
export const TYRE_FLAT = Object.freeze({ f: 0, kt: TYRE.carcass, mu: 0.55, ca: 0.35, dcrr: 0.13, defl: 0.1, drop: 0.08, rim: false, flat: true, wall: 0.1, holes: 1 });

/** Its kind of tyre. */
export function tyreKind(c) {
  const S = c.spec ?? {};
  if (S.dyn === 'bike') return S.bicycle ? 'bicycle' : 'motorcycle';
  if (S.dyn === 'multibody') return 'suv';
  if ((S.mass ?? 0) > 3500 || (S.cargo ?? c.params?.cargo ?? 0) > 1000 || (S.L ?? 0) >= 5.4) return 'truck';
  return 'car';
}

/** Has tyres (not a tank). */
export const hasTyres = (c) => !!c?.spec && !c.spec.tracked && c.spec.dyn !== 'tracked';

/** Each wheel's place in its frame (x forward, y up at the hub, z right) and its radius. */
export function wheelSpots(c) {
  const S = c.spec ?? {};
  const R = S.wheelR ?? 0.33;
  if (S.dyn === 'bike') return [[S.wb / 2, R, 0, R], [-S.wb / 2, R, 0, R]];
  if (S.dyn === 'multibody') return S.corners.map((q) => [q.x, R, q.y, R]);
  const hw = (S.track ?? 1.6) / 2, x = S.wheelX ?? 1.3;
  return [[x, R, -hw, R], [x, R, hw, R], [-x, R, -hw, R], [-x, R, hw, R]];
}

/** Its tyres (made on first use). */
export function tyresOf(c) {
  if (c.tyre) return c.tyre;
  const kind = tyreKind(c);
  const K = TYRE.kinds[kind];
  const n = c.spec?.dyn === 'bike' ? 2 : 4;
  c.tyre = [];
  for (let i = 0; i < n; i++) c.tyre.push({ kind, i, P0: K.P0, P: K.P0, V: K.V, wall: K.wall, holes: 0, f: 1, kt: 1, mu: 1, ca: 1, dcrr: 0, defl: 0, defl0: 0, drop: 0, rim: false, heat: 0, flat: false, blown: false, shred: false, rimRun: 0, causes: [], seen: null, on: null, wrote: false });
  return c.tyre;
}

/** The tyre the dynamics read: its own, or (none made yet) by the flag, else a good one. */
export function tyreOf(c, i) {
  return c.tyre?.[i] ?? (c.flats?.[i] === true ? TYRE_FLAT : TYRE_OK);
}

/** A hole in tyre i of c: cause 'bullet' | 'spike' | 'shard' | 'nail' | 'blowout' | 'crash'; o: { n (spikes), size (m: a shard's), p (where) }. */
export function holeTyre(c, i, cause, o = {}) {
  if (!hasTyres(c)) return null;
  const T = tyresOf(c)[i];
  if (!T) return null;
  const H = TYRE.hole;
  let A = 0;
  if (cause === 'bullet') A = H.bullet * (o.n ?? 1);
  else if (cause === 'spike') A = H.spike * (o.n ?? 1);
  else if (cause === 'nail') A = H.nail * (o.n ?? 1);
  else if (cause === 'shard') A = H.shardMin + (H.shardMax - H.shardMin) * clamp((o.size ?? 0.05) / 0.2, 0, 1) ** 2;
  if (cause === 'blowout' || cause === 'crash') {
    T.P = 0;
    T.blown = true;
    T.holes = Math.max(T.holes, 1e-3);
  } else T.holes += A;
  T.causes.push(cause);
  if (T.causes.length > 8) T.causes.shift();
  const w = c.world;
  w?.events?.push({ type: cause === 'blowout' ? 'tyreBlowout' : 'tyreHoled', pos: o.p ?? tyrePoint(c, i), time: w.time ?? 0, name: `${c.label ?? 'vehicle'}: ${cause === 'blowout' ? 'a tyre blew out' : `a tyre holed (${cause})`}`, corner: i, cause, area: A });
  updateTyre(c, T, 0);
  return T;
}

/** A new tyre on wheel i (none: all of them): the pit's. */
export function mendTyre(c, i = null) {
  if (!c.tyre) {
    if (Array.isArray(c.flats)) c.flats.fill(false);
    return;
  }
  for (const T of i == null ? c.tyre : [c.tyre[i]]) {
    if (!T) continue;
    Object.assign(T, { P: T.P0, holes: 0, heat: 0, flat: false, blown: false, shred: false, rimRun: 0, causes: [], alarm: 0 });
    if (Array.isArray(c.flats)) c.flats[T.i] = false;
    T.wrote = false;
    updateTyre(c, T, 0);
  }
  c.tyreAlarm = null;
}

/** Where its tyre i meets the ground (world). */
export function tyrePoint(c, i) {
  const q = wheelSpots(c)[i];
  if (!q) return [c.x, c.y, c.z];
  return carToWorld(c, [q[0], 0, q[2]]);
}

/** A wheel's load at rest (N): its share of the weight, a bike's rider on it. */
function nominalLoad(c, n) {
  const S = c.spec ?? {};
  const m = (S.mass ?? 1400) + (c.load ?? 0) + (S.dyn === 'bike' ? 80 : 0);
  return (m * G) / n;
}

/** The load on wheel i (N): the model's own where it has one. */
function loadOf(c, i, n) {
  const S = c.spec ?? {};
  if (S.dyn === 'multibody') return c.md?.Fz?.[i] ?? (S.corners[i].W + S.unsprung * G);
  const W = c.core?.wheels?.[i];
  if (W) return W.contact ? W.load : 0;
  if (c.air) return 0;
  return nominalLoad(c, n);
}

/** The pressure's effects on the tyre (its factors for the dynamics, its deflection). */
function updateTyre(c, T, Fz) {
  const f = clamp(T.P / T.P0, 0, 1);
  T.f = f;
  const C = TYRE.carcass;
  T.kt = C + (1 - C) * f;
  const K = TYRE.kinds[T.kind];
  // (its vertical stiffness at full pressure: the SUV's own; else the load at rest squashes it a fifth of its sidewall)
  const k0 = (T.k0 ??= c.spec?.dyn === 'multibody' ? c.spec.tyreK : nominalLoad(c, c.tyre.length) / (0.2 * K.wall));
  const d = Fz > 0 ? Fz / (k0 * T.kt) : 0;
  const d0 = Fz > 0 ? Fz / k0 : 0;
  T.defl = Math.min(K.wall + 0.012, d);
  T.defl0 = d0;
  T.drop = Math.max(0, T.defl - d0);
  T.rim = T.shred || d >= K.wall;
  T.wall = T.shred ? 0 : K.wall;
  // grip, cornering stiffness, rolling resistance: by the pressure; on its rim, the rim's
  const soft = 1 - f;
  T.mu = T.rim ? TYRE.rimMu / 1.0 : 1 - 0.45 * soft * soft;
  T.ca = T.rim ? 0.25 : 0.35 + 0.65 * Math.sqrt(f);
  T.dcrr = 0.13 * soft * soft + (T.rim ? 0.1 : 0);
  T.flat = f < TYRE.flatAt;
}

/** The air out through its holes over dt (an orifice's flow, choked then subsonic). */
function leak(T, dt) {
  if (T.holes <= 0 || T.P <= 0) return;
  let left = dt;
  // (sub-stepped: a big hole empties a bicycle's tube in a fraction of a second)
  while (left > 1e-6 && T.P > 1) {
    const Pa = T.P + ATM;
    const choked = (CHOKE * T.holes * Pa) / T.V;
    const sub = (T.holes / T.V) * Math.sqrt(2 * RT * Pa * T.P);
    const rate = Math.min(choked, sub);
    const h = Math.min(left, (0.25 * T.P) / rate + 1e-4);
    T.P = Math.max(0, T.P - rate * h);
    left -= h;
  }
  if (T.P < 50) T.P = 0;
}

/** Each step: the air out, the heat, what lies under each wheel, the effects, the flags. */
export function stepTyres(w, cars, dt) {
  if (!cars?.length) return;
  for (const c of cars) {
    if (!hasTyres(c)) continue;
    // (made on the first hazard, hole or flag: a car never touched costs nothing more)
    if (!c.tyre && !(Array.isArray(c.flats) && c.flats.some(Boolean)) && !w?.tyreHazards?.length && !w?.shards?.length) continue;
    const Ts = tyresOf(c);
    const spots = wheelSpots(c);
    const v = Math.hypot(c.vx ?? 0, c.vz ?? 0);
    const R = carRot(c.yaw, c.pitch ?? 0, c.roll ?? 0);
    for (const T of Ts) {
      // a flag set or cleared from outside (a crash, a test, the editor)
      const fl = Array.isArray(c.flats) ? c.flats[T.i] : undefined;
      if (fl === true && !T.flat && T.wrote === false) holeTyre(c, T.i, 'crash');
      else if (fl === false && T.wrote === true) mendTyre(c, T.i);
      leak(T, dt);
      // what lies under it (rolling: a strip's spikes, the lying glass)
      if (v > 0.3 && !c.air) {
        const q = spots[T.i];
        const p = carToWorld(c, [q[0], 0, q[2]], R);
        underWheel(w, c, T, p, v, dt);
      }
      const Fz = loadOf(c, T.i, Ts.length);
      // heat: run soft at speed it flexes; past its limit it blows out
      const flex = T.defl0 > 0 ? T.defl / T.defl0 : 1;
      T.heat = clamp(T.heat + dt * (TYRE.heatK * Math.max(0, flex - TYRE.heatAt) * (v / 30) ** 2 - TYRE.cool * T.heat), 0, 1);
      if (T.heat >= 1 && !T.blown && T.P > 0) holeTyre(c, T.i, 'blowout');
      // on its rim: the rubber ground off and torn away in the end
      if (T.rim && !T.shred) {
        T.rimRun += v * dt;
        if (T.rimRun > TYRE.shredM) {
          T.shred = true;
          w?.events?.push({ type: 'tyreShred', pos: tyrePoint(c, T.i), time: w.time ?? 0, name: `${c.label ?? 'vehicle'}: the tyre torn off its rim`, corner: T.i });
        }
      }
      const was = T.flat;
      updateTyre(c, T, Fz);
      // sparks: the rim on a hard road at speed (render/tyres.js throws them)
      T.sparks = T.rim && v > 1.5 && (c.groundInfo?.road || /asphalt|concrete|paving|stone|tarmac|steel|cobble/.test(c.groundInfo?.material ?? '')) ? clamp(v / 15, 0, 1.5) : 0;
      if (T.flat && !was) w?.events?.push({ type: 'tyreFlat', pos: tyrePoint(c, T.i), time: w.time ?? 0, name: `${c.label ?? 'vehicle'}: a tyre flat`, corner: T.i });
      if (Array.isArray(c.flats)) {
        c.flats[T.i] = T.flat;
        T.wrote = T.flat;
      }
    }
  }
}

/** What lies under the wheel at p (world, on the ground): a strip's spikes, nails, the lying glass. */
function underWheel(w, c, T, p, v, dt) {
  // a spike strip, a nail board (library/models/spikeStrip.json): once each time it rolls over one
  let on = null;
  for (const H of w?.tyreHazards ?? []) {
    const dx = p[0] - H.c[0], dz = p[2] - H.c[2];
    const a = dx * H.u[0] + dz * H.u[1], b = -dx * H.u[1] + dz * H.u[0];
    if (Math.abs(a) > H.len / 2 + 0.05 || Math.abs(b) > H.width / 2 + 0.05 || Math.abs(p[1] - H.c[1]) > 0.5) continue;
    on = H;
    if (T.on === H) break;
    // (one or two of the spikes under its patch go in and break off in it, hollow: the air out through
    // their bores; the rest fold flat; a nail board's nails stay in)
    const n = Math.max(1, Math.min(3, Math.floor((1 + simRandom() * 1.6) * (H.density ?? 1))));
    if (H.kind === 'glass') {
      // (bottles broken on the road: a cut by a shard's size, not every time)
      if (simRandom() < 0.6 * (H.density ?? 1) * (T.kind === 'bicycle' ? 1.6 : 1)) holeTyre(c, T.i, 'shard', { size: 0.05 + 0.1 * simRandom(), p });
    } else holeTyre(c, T.i, H.kind === 'nails' ? 'nail' : 'spike', { n, p });
    break;
  }
  T.on = on;
  // the lying glass (sim/windows.js shards: a crash's, a window's, the mirrors'): a float shard or a
  // piece edge-up under the patch cuts it by its size; tempered cubes do not; each shard once
  if (!w?.shards?.length) return;
  const under = shardsNear(w, p, 0.12);
  if (!under.length) return;
  T.seen ??= new WeakSet();
  for (const q of under) {
    if (T.seen.has(q) || q.kind === 'cube' || q.size < 0.025) continue;
    T.seen.add(q);
    const sharp = q.kind === 'shard' ? 1 : 0.6;
    // (most lie flat or are pressed flat: a pass over a strewn patch, ~20 shards under a tyre's track, holes it
    // about one time in four; a bicycle's thin tyre more, a truck's less)
    const pCut = TYRE.shardCut * sharp * clamp(q.size / 0.08, 0.3, 1.5) * (T.kind === 'bicycle' ? 2.5 : T.kind === 'truck' ? 0.5 : 1);
    if (simRandom() < pCut) holeTyre(c, T.i, 'shard', { size: q.size, p });
    // (the shard ground smaller under the wheel)
    q.size = Math.max(0.01, q.size * 0.7);
  }
}

/**
 * A ray (from, unit d, out to max) against every vehicle's tyres in w (each a cylinder about its axle):
 * the nearest { c, i, t, p } or null.
 */
export function tyreShot(w, from, d, max) {
  let best = null;
  for (const c of w?.cars ?? []) {
    if (!hasTyres(c) || c.burning === 'out') continue;
    const S = c.spec;
    const rB = Math.hypot(S.L ?? 4.5, S.W ?? 1.9) / 2 + 0.5;
    const ox = c.x - from[0], oy = c.y + 0.4 - from[1], oz = c.z - from[2];
    const tc = ox * d[0] + oy * d[1] + oz * d[2];
    if (tc < -rB || tc > max + rB || ox * ox + oy * oy + oz * oz - tc * tc > rB * rB) continue;
    const R = carRot(c.yaw, c.pitch ?? 0, c.roll ?? 0);
    // the axle across the car (its right), a bike's too
    const ax = [R[2], R[5], R[8]];
    const spots = wheelSpots(c);
    const width = S.dyn === 'bike' ? (S.bicycle ? 0.05 : 0.1) : S.dyn === 'multibody' ? 0.285 : 0.22;
    spots.forEach((q, i) => {
      const T = c.tyre?.[i];
      const ctr = carToWorld(c, [q[0], q[1] - (T?.drop ?? 0), q[2]], R);
      const t = rayCylinder(from, d, ctr, ax, q[3], width / 2, best ? best.t : max);
      if (t != null) best = { c, i, t, p: [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t] };
    });
  }
  return best;
}

/** Where a ray first enters a cylinder (centre ctr, unit axis a, radius r, half length h) before max, or null. */
function rayCylinder(o, d, ctr, a, r, h, max) {
  const w = [o[0] - ctr[0], o[1] - ctr[1], o[2] - ctr[2]];
  const da = d[0] * a[0] + d[1] * a[1] + d[2] * a[2], wa = w[0] * a[0] + w[1] * a[1] + w[2] * a[2];
  const dp = [d[0] - a[0] * da, d[1] - a[1] * da, d[2] - a[2] * da];
  const wp = [w[0] - a[0] * wa, w[1] - a[1] * wa, w[2] - a[2] * wa];
  const A = dp[0] * dp[0] + dp[1] * dp[1] + dp[2] * dp[2];
  const B = 2 * (dp[0] * wp[0] + dp[1] * wp[1] + dp[2] * wp[2]);
  const C = wp[0] * wp[0] + wp[1] * wp[1] + wp[2] * wp[2] - r * r;
  let best = null;
  // the curved face (the tread)
  if (A > 1e-9) {
    const disc = B * B - 4 * A * C;
    if (disc >= 0) {
      const t = (-B - Math.sqrt(disc)) / (2 * A);
      if (t >= 0 && t <= max && Math.abs(wa + da * t) <= h) best = t;
    }
  }
  // the flat faces (the sidewalls)
  if (Math.abs(da) > 1e-9)
    for (const s of [-h, h]) {
      const t = (s - wa) / da;
      if (t < 0 || t > max || (best != null && t >= best)) continue;
      const q = [wp[0] + dp[0] * t, wp[1] + dp[1] * t, wp[2] + dp[2] * t];
      if (q[0] * q[0] + q[1] * q[1] + q[2] * q[2] <= r * r) best = t;
    }
  return best;
}

/**
 * An AI driver's reaction to a tyre gone (felt a moment after: the pull, the noise): on a lap he limps on
 * to the pit at TYRE.limpV; on a drive he slows and pulls over, and stops (his drive given up). Over the
 * input stepDriver gave; returns 'limp' | 'pullOver' | 'stopped' | null.
 */
export function tyreDriver(c, dt) {
  if (!c.tyre || c.player) return null;
  const bad = c.tyre.some((T) => T.f < TYRE.feelAt || T.blown);
  if (!bad) {
    c.tyreAlarm = null;
    return null;
  }
  const A = (c.tyreAlarm ??= { t: 0, mode: c.lap ? 'limp' : 'pullOver' });
  A.t += dt;
  if (A.t < TYRE.react) return null;
  const inp = (c.input ??= {});
  const u = c.u ?? 0;
  if (A.mode === 'limp') {
    const vmax = TYRE.limpV;
    if (u > vmax) {
      inp.throttle = 0;
      inp.brake = Math.max(inp.brake ?? 0, clamp((u - vmax) * 0.08, 0.1, 0.45));
    } else inp.throttle = Math.min(inp.throttle ?? 0, 0.7);
    return 'limp';
  }
  // pull over: off the throttle, braking steadily, eased to the right; stopped: the drive given up
  inp.throttle = 0;
  inp.brake = Math.max(inp.brake ?? 0, u > 1 ? 0.35 : 1);
  if (u > 2) inp.steer = clamp((inp.steer ?? 0) - 0.08, -1, 1);
  if (Math.abs(u) < 0.3) {
    inp.handbrake = true;
    if (c.drive && !c.drive.done) {
      c.drive.done = true;
      c.drive.failed = true;
      c.drive.log?.push('flat tyre: pulled over');
    }
    A.mode = 'stopped';
    return 'stopped';
  }
  return 'pullOver';
}

/** What its tyres are, for a test, the inspector, the HUD. */
export function tyreReport(c) {
  return (c.tyre ?? []).map((T) => ({ i: T.i, bar: +(T.P / 1e5).toFixed(2), f: +T.f.toFixed(2), flat: T.flat, rim: T.rim, blown: T.blown, shred: T.shred, heat: +T.heat.toFixed(2), causes: T.causes.slice(), defl: +T.defl.toFixed(3) }));
}

/**
 * How tyre i is drawn (render/tyres.js): { defl (m it is squashed), sink (m the round tyre as drawn goes
 * into the ground: what is flattened), wall, rim, f, sparks, shred }. The SUV's wheels are drawn at their
 * hub's height (sunk by all it is squashed); a car's and a bike's sit at full pressure's height, lower by
 * what it lost (sim/tyres.js drop): a car's drawn down by its load's share too, close up (lowerBy).
 */
export function tyreDraw(c, i) {
  const T = c.tyre?.[i];
  const K = TYRE.kinds[T?.kind ?? tyreKind(c)];
  const S = c.spec ?? {};
  let defl, drop;
  if (T) {
    defl = T.defl;
    drop = T.drop;
  } else {
    // (no tyre state yet: a good one under its load)
    const n = S.dyn === 'bike' ? 2 : 4;
    const Fz = S.dyn === 'multibody' ? c.md?.Fz?.[i] ?? 0 : c.core?.wheels?.[i] ? (c.core.wheels[i].contact ? c.core.wheels[i].load : 0) : c.air ? 0 : nominalLoad(c, n);
    const k0 = S.dyn === 'multibody' ? S.tyreK : nominalLoad(c, n) / (0.2 * K.wall);
    defl = Math.min(K.wall, Fz / k0);
    drop = 0;
  }
  const own = S.dyn === 'multibody';
  const lowerBy = !own && S.dyn !== 'bike' ? Math.max(0, defl - drop) : 0;
  return { defl, sink: own ? defl : drop + lowerBy, lowerBy, wall: T?.shred ? 0.005 : K.wall, rim: !!T?.rim, f: T?.f ?? 1, sparks: T?.sparks ?? 0, shred: !!T?.shred };
}

/** Broken glass over a patch (a spike strip of kind glass: its frame x along it, z across), lying: the shards for w.shards (float glass, by a seeded rng; models/voxelizer.js lays them). Moved from library/models/spikeStrip.json (WP-MODELFILES4: its model file emits the hazard). */
export function glassPatch(H, rng = Math.random) {
  const n = Math.round(Math.min(600, 40 * H.len * H.width * (H.density ?? 1)));
  const out = [];
  for (let k = 0; k < n; k++) {
    const x = (rng() - 0.5) * H.len, z = (rng() - 0.5) * H.width;
    out.push({ x, z, size: 0.025 + 0.11 * rng() ** 1.8, rot: [rng() * 0.3, rng() * 6.28, rng() * 0.3], shape: Math.floor(rng() * 4), colour: rng() < 0.5 ? [0.3, 0.45, 0.25] : rng() < 0.5 ? [0.45, 0.3, 0.15] : null });
  }
  return out;
}
