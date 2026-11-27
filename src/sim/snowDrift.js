import { windShelter } from './windShelter.js';
import { carWinter } from './carWinter.js';

/**
 * Snow blown by the wind (as sim/sand.js blows sand). Over the snow field (sim/snow.js: its cells,
 * ~0.12–0.2 m), once a second:
 *
 *  - what can move: loose, dry, cold snow. The threshold friction speed (Li & Pomeroy 1997) is
 *    ~0.15 m/s for fresh powder (~4 m/s at 2 m), rising as it settles and bonds (~0.5 m/s, settled
 *    at 350 kg/m³); a crust, wind slab or trodden snow (≥ 400 kg/m³) does not move; nor does wet
 *    snow (its surface at 0 °C in air over +1.5 °C). The surface is colder than the air after a
 *    clear night (it radiates to the sky: ~3 K under a clear one), so on a frosty dawn with the
 *    air just above freezing the powder still blows;
 *  - the wind at the surface: the weather's at 2 m, with its gusts (sim/weather.js), slowed in the
 *    lee of what stands upwind (sim/windShelter.js: a wall, a car, a fence, a tree, the crest of a
 *    drift) and sped up over what rises into it (a ridge, a windward slope: scoured);
 *    u* = κ U / ln(2 / z0), z0 ≈ 0.2 mm over snow;
 *  - the saltation flux (Pomeroy & Gray 1990) q = 0.68 (ρ / (u* g)) u*t (u*² − u*t²) (kg per metre
 *    across the wind per second), carried downwind cell to cell (upwind scheme, mass kept): where the
 *    wind slackens (a lee) it drops more than it lifts, a drift; where it speeds up it scours;
 *  - against what stands higher than the snow by more than ~0.35 m (a wall, a car's side) it stops
 *    and piles up in front till it reaches over; off an edge (a drop of more than half a metre) part
 *    of it stays on the lip: a cornice;
 *  - a parked car catches some of what is blown at it (sim/carWinter.js: its roof, bonnet, boot);
 *    a car driving packs the snow under its wheels (tracks that no longer blow).
 *
 * S.drift: { q (kg/m/s per cell), ux, uz (the wind's way), U (m/s at 2 m), moving (cells moving),
 * active (Int32Array of the cells moving: render/snowDrift.js draws the blowing snow over them),
 * expo (per cell: 1 in the open, > 1 on a crest), version }.
 *
 *   stepSnowDrift(sim, dt, D)   (sim/simulation.js, after sim/snow.js)
 *   snowThreshold(rho, Ts)      the threshold friction speed (m/s; Infinity: it does not move)
 *   snowFlux(uStar, ut)         the saltation flux (kg/m/s)
 */
export const DRIFT = {
  hz: 1, // updates a second
  kappa: 0.4,
  z0: 2e-4, // m: the snow's roughness length
  rhoAir: 1.29,
  g: 9.81,
  crust: 400, // kg/m³ from which it does not move
  laid: 300, // kg/m³ of what the wind lays down (wind-packed)
  block: 0.35, // m a thing stands over the snow to stop it
  lip: 0.5, // m a drop off an edge for a cornice
  cornice: 0.35, // share of what goes over an edge that stays on its lip
  catchCar: 0.3, // share of what is blown at a parked car that lies on it
  over: 0.5, // share of what is blown at a wall that goes over it (in the air) into its lee
  relax: 1.5, // m over which what is carried comes to what the wind there can carry
  bare: 0.6, // what the wind carries over bare ground (a road) for what it carries over snow
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** The threshold friction speed (m/s) of snow of density rho (kg/m³) whose surface is at Ts °C. */
export function snowThreshold(rho, Ts) {
  if (rho >= DRIFT.crust || Ts >= 0.5) return Infinity;
  const bond = 0.15 + 0.35 * clamp((rho - 100) / 250, 0, 1);
  // (near 0 °C the grains stick: damp)
  return bond + 0.6 * smooth((Ts + 2) / 2.5);
}

/** The friction speed (m/s) of a wind U (m/s) z m up over snow. */
export const snowFriction = (U, z = 2) => (DRIFT.kappa * Math.max(0, U)) / Math.log(z / DRIFT.z0);

/**
 * The snow carried (kg/m/s) at a friction speed uStar over a threshold ut: the saltation (Pomeroy &
 * Gray) and, in a strong wind, what is lifted into suspension, which grows with about the fourth
 * power of the wind (Tabler 1991: Q = U10^3.8 / 233 847 for the whole of it, U10 the wind 10 m up):
 * the larger of the two.
 */
export function snowFlux(uStar, ut) {
  if (!(uStar > ut)) return 0;
  const salt = ((0.68 * DRIFT.rhoAir) / (uStar * DRIFT.g)) * ut * (uStar * uStar - ut * ut);
  const L10 = Math.log(10 / DRIFT.z0) / DRIFT.kappa;
  const tab = ((uStar * L10) ** 3.8 - (ut * L10) ** 3.8) / 233847;
  return Math.max(salt, tab);
}

/** The snow's surface temperature (°C): the air's, colder by what it radiates to a clear sky. */
export const snowSurfaceT = (Ta, clear = 0.5) => Math.min(Ta, Ta - 3 * clamp(clear, 0, 1));

function driftOf(S) {
  if (S.drift && S.drift.q.length === S.depth.length) return S.drift;
  return (S.drift = { q: new Float32Array(S.depth.length), expo: new Float32Array(S.depth.length).fill(1), active: new Int32Array(0), moving: 0, ux: 1, uz: 0, U: 0, acc: 0, version: 0 });
}

/** One step (dt s): every second, the snow lifted, carried and laid down. */
export function stepSnowDrift(sim, dt, D = {}) {
  const w = sim.world;
  const S = w.snow;
  if (!S || w.indoor || w.dark || w.vacuum) return;
  const F = driftOf(S);
  F.acc += dt;
  if (F.acc < 1 / DRIFT.hz) return;
  const t = Math.min(F.acc, 3) * Math.max(1, sim.weather?.snowSpeed ?? 1);
  F.acc = 0;
  const W = sim.weather ?? {};
  const U = Math.max(0, W.windSpeed ?? 0);
  const rad = ((W.windDir ?? 0) * Math.PI) / 180;
  const ux = Math.cos(rad), uz = Math.sin(rad);
  F.U = U;
  F.ux = ux;
  F.uz = uz;
  const Ts = snowSurfaceT(W.ambient ?? 0, D.clear ?? 0.5);
  // (nothing can lift even fresh powder: the field left as it is)
  const uMax = snowFriction(U * 1.6);
  if (uMax <= snowThreshold(100, Ts)) {
    if (F.moving) {
      F.q.fill(0);
      F.moving = 0;
      F.active = new Int32Array(0);
      F.version++;
    }
    packUnderCars(w, S);
    return;
  }
  const { depth, rho, base, cover, sx, sz, sh, k } = S;
  const { nx } = w;
  const shelter = windShelter(w, ux, uz);
  const Y = w._shelter.Y; // (the columns' tops: what stands, cars too)
  const q = F.q, expo = F.expo;
  const surf = (j) => base[j] + depth[j];
  const A = sh * sh;
  const addMass = (j, m) => {
    const r = rho[j];
    const m0 = depth[j] * r * A;
    const nm = m0 + m;
    if (nm <= 1e-9) {
      depth[j] = 0;
      return;
    }
    // (what is laid down is wind-packed snow: the layer's density towards it)
    const r2 = m > 0 ? (m0 * r + m * DRIFT.laid) / nm : r;
    rho[j] = r2;
    depth[j] = nm / (r2 * A);
  };
  // the speed-up over what rises into the wind: the snow's surface here over that 2 m upwind
  const up = Math.max(1, Math.round(2 / sh));
  const ox = -Math.round(ux * up), oz = -Math.round(uz * up);
  // carried downwind in one sweep from the upwind edge: the snow in the air over a cell (kg a
  // step through its face, sh wide) relaxes towards what the wind there can carry over a few
  // metres (it does not stop dead behind a wall: it settles out over its lee); what it takes up
  // comes from the cell's own loose snow, what it lets go of lies there. Into the next cell along
  // x and along z by the wind's share each way
  const ax = Math.abs(ux), az = Math.abs(uz);
  const fx = ax / (ax + az);
  const sxg = ux >= 0 ? 1 : -1, szg = uz >= 0 ? 1 : -1;
  const relax = Math.exp(-sh / DRIFT.relax);
  const inX = (F.inX ??= new Float32Array(sx * sz)), inZ = (F.inZ ??= new Float32Array(sx * sz));
  if (inX.length !== sx * sz) (F.inX = new Float32Array(sx * sz)), (F.inZ = new Float32Array(sx * sz));
  const IX = F.inX, IZ = F.inZ;
  IX.fill(0);
  IZ.fill(0);
  const carHits = new Map();
  const hopMax = Math.ceil(4 / sh);
  const active = [];
  const utBare = snowThreshold(DRIFT.laid, Ts);
  // (the next cell along (dx, dz) from j: what m reaching it does; into in-arrays, or laid, or gone)
  const pass = (j, x, z, dx, dz, m, toX) => {
    if (m <= 1e-12) return;
    const X = x + dx, Z = z + dz;
    if (X < 0 || Z < 0 || X >= sx || Z >= sz) return; // (off the world's edge: gone)
    const i = X + sx * Z;
    const ci = Math.floor(X / k) + nx * Math.floor(Z / k);
    const sTop = surf(j);
    if (Y[ci] - sTop > DRIFT.block && (!cover[i] || Y[ci] - surf(i) > DRIFT.block)) {
      // what stands over the snow (a wall, a car's side): a share in the air goes over it and comes
      // down in its lee (the first cell past it it can lie on, within a few metres); a parked car
      // catches some on its roof; the rest piles up in front of it
      const car = carOver(w, ci);
      let left = m;
      if (car) {
        const caught = m * DRIFT.catchCar;
        carHits.set(car, (carHits.get(car) ?? 0) + caught);
        left -= caught;
      }
      let over = m * DRIFT.over;
      for (let s = 2; s <= hopMax; s++) {
        const X2 = x + dx * s, Z2 = z + dz * s;
        if (X2 < 0 || Z2 < 0 || X2 >= sx || Z2 >= sz) {
          left -= over;
          over = 0;
          break;
        }
        const o = X2 + sx * Z2;
        const co = Math.floor(X2 / k) + nx * Math.floor(Z2 / k);
        if (cover[o] && Y[co] - surf(o) <= DRIFT.block) {
          (toX ? IX : IZ)[o] += over;
          left -= over;
          over = 0;
          break;
        }
      }
      if (left > 0) addMass(j, left);
      return;
    }
    if (!cover[i]) return; // (into water, onto what holds none: gone)
    // off an edge: a share stays on its lip (a cornice)
    if (sTop - surf(i) > DRIFT.lip) {
      addMass(j, m * DRIFT.cornice);
      m *= 1 - DRIFT.cornice;
    }
    (toX ? IX : IZ)[i] += m;
  };
  for (let zz = 0; zz < sz; zz++) {
    const z = szg > 0 ? zz : sz - 1 - zz;
    for (let xx = 0; xx < sx; xx++) {
      const x = sxg > 0 ? xx : sx - 1 - xx;
      const j = x + sx * z;
      const mIn = IX[j] + IZ[j];
      q[j] = 0;
      if (!cover[j]) continue; // (what reached it went: water, the void)
      // what the wind here can carry (kg a step through the cell): over its own snow, or over bare
      // ground (a road: the grains lose their bed, less)
      const bare = depth[j] < 0.003;
      const ut = bare ? utBare : snowThreshold(rho[j], Ts);
      let cap = 0;
      if (ut !== Infinity) {
        const X = x + ox, Z = z + oz;
        let e = 1;
        if (X >= 0 && Z >= 0 && X < sx && Z < sz && cover[X + sx * Z]) e = 1 + clamp((0.75 * (surf(j) - surf(X + sx * Z))) / 2, -0.3, 0.6);
        expo[j] = e;
        const c = Math.floor(x / k) + nx * Math.floor(z / k);
        cap = snowFlux(snowFriction(U * shelter[c] * e), ut) * t * sh * (bare ? DRIFT.bare : 1);
      }
      if (mIn <= 1e-12 && cap <= 0) continue;
      let mOut = cap + (mIn - cap) * relax;
      if (mOut > mIn) {
        // (taken up: from its own loose snow, no more than half of it a step)
        const own = bare || ut === Infinity ? 0 : depth[j] * rho[j] * A * 0.5;
        mOut = mIn + Math.min(mOut - mIn, own);
      }
      if (mOut !== mIn) addMass(j, mIn - mOut);
      if (mOut <= 1e-9) continue;
      q[j] = mOut / (t * sh);
      if (q[j] > 1e-4) active.push(j);
      pass(j, x, z, sxg, 0, mOut * fx, true);
      pass(j, x, z, 0, szg, mOut * (1 - fx), false);
    }
  }
  F.moving = active.length;
  F.active = Int32Array.from(active);
  // a parked car: what was blown at it lies on its roof, bonnet and boot (spread over ~6 m²)
  for (const [c, m] of carHits) {
    const Wn = carWinter(c, { Tamb: W.ambient ?? 0 });
    const area = (c.spec?.L ?? 4.2) * (c.spec?.W ?? 1.8) * 0.75;
    const dd = m / (DRIFT.laid * area);
    for (const id of ['roof', 'bonnet', 'boot']) Wn.surf[id].d = Math.min(0.4, Wn.surf[id].d + dd * (id === 'roof' ? 0.9 : 1.1));
  }
  packUnderCars(w, S);
  S.version++;
  F.version++;
}

/** The car standing in voxel column ci (its footprint), parked (not driving), or null. */
function carOver(w, ci) {
  const cars = w.cars;
  if (!cars?.length) return null;
  const x = ((ci % w.nx) + 0.5) * w.h, z = (Math.floor(ci / w.nx) + 0.5) * w.h;
  for (const c of cars) {
    if (c.bk || c.td || Math.hypot(c.vx ?? 0, c.vz ?? 0) > 1) continue;
    const L = (c.spec?.L ?? 4.2) / 2 + 0.2, Wd = (c.spec?.W ?? 1.8) / 2 + 0.2;
    const dx = x - c.x, dz = z - c.z;
    const cs = Math.cos(c.yaw ?? 0), sn = Math.sin(c.yaw ?? 0);
    // (the car's frame: x forward along its yaw, z across)
    const fx = dx * cs - dz * sn, fz = dx * sn + dz * cs;
    if (Math.abs(fx) <= L && Math.abs(fz) <= Wd) return c;
  }
  return null;
}

/** The cars driving: the snow under their wheels packed (tracks: it no longer blows). */
function packUnderCars(w, S) {
  for (const c of w.cars ?? []) {
    if (Math.hypot(c.vx ?? 0, c.vz ?? 0) < 0.5) continue;
    const half = (c.spec?.W ?? 1.8) / 2 - 0.15;
    const cs = Math.cos(c.yaw ?? 0), sn = Math.sin(c.yaw ?? 0);
    for (const s of [-1, 1]) S.press(c.x + s * half * sn, c.y ?? 0, c.z + s * half * cs, 0.25, 2e5);
  }
}
