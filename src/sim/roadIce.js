import { MATERIALS } from './materials.js';

/**
 * What lies on the ground's top in the cold, thinner than the snow (sim/snow.js) and not on the
 * water (sim/ice.js): a film of water, a glaze of ice on it, hoar frost. Per voxel column whose top
 * is open to the sky (the roads, a bridge's deck, the fields; not under a roof), from its surface's
 * own temperature, which is not the air's:
 *
 *  - The surface temperature T: a heat balance per m² of the top layer (its heat capacity: a road
 *    on the ground ~1.2·10⁵ J/(m²·K), a bridge's deck ~4·10⁴):
 *      the air over it h(Ta − T), h = 6 + 4·wind (W/(m²·K));
 *      the sky: −(5 + 55·clear) (a clear night: it cools below the air; under cloud hardly);
 *      the sun: (1 − 0.12)·solar (dark tarmac takes nearly all of it);
 *      the ground under it: 6·(T_ground − T), the ground a few degrees warmer than the air in the
 *      winter (it keeps the summer's heat) — a bridge has none: air under its deck as well (4 + 2·wind),
 *      so it cools faster and further on a clear night and freezes first.
 *    It starts in balance with the weather the scene opens in (the night before: a clear, still,
 *    freezing morning has the frost on it already).
 *  - Water on it (mm): the rain falling, snow's melt water in the ground under it (wet), a scene's
 *    weather.roadWet (mm on the roads when it starts: what fell before); it runs off beyond a few
 *    tenths of a mm and dries (wind, dry air, warmth).
 *  - Ice (mm): the water freezes where T < 0 (its latent heat, 334 kJ/kg, holding T at 0 till it
 *    has): black ice, clear and unseen on the dark road; rain falling on a surface below freezing
 *    (freezing rain: weather.freezingRain, or warm rain on a road still frozen from the night)
 *    freezes as it lands: a glaze over everything. It melts where T > 0, back to water.
 *  - Hoar frost (mm): the air's vapour deposited on a surface below freezing and below the air's
 *    dew point (a clear humid night); it melts at 0, sublimes in dry air.
 *
 * sim/groundContact.js surfaceAt reads it under a wheel: a glaze → ice (μ ~0.1, wet ~0.05), frost
 * → μ ~0.3, the water film → wet (and aquaplaning). Weather `iceSpeed` runs it faster (as the
 * lake's ice).
 *
 *   initRoadIce(world, weather, D)   (sim/simulation.js: outdoors, when it is cold enough to matter)
 *   stepRoadIce(sim, dt, D)          each thermal step (every ~0.5 s of scene time; the columns in
 *                                    slices of ≤ 40 000 a step on a big world)
 *   roadIceAt(w, x, z)               { T, water, ice, frost, bridge } at a point (or null)
 */
export const ROAD_ICE = {
  cRoad: 1.2e5, // J/(m²·K) of a road's top over the ground
  cDeck: 4e4, // ... of a bridge's deck
  kGround: 6, // W/(m²·K) from the ground under it
  groundWarm: 5, // K the ground is warmer than the air in the cold season
  latent: 334e3, // J/kg
  runoff: 0.3, // mm of water a surface holds before it runs off
  slice: 40000, // columns a step at most
};

const NO_TOP = new Set(['leaves', 'needles', 'twigs', 'water', 'gasoline']);
// (a tree's crown, its limbs and trunk: what lies under it is the ground)
const FOLIAGE = new Set(['leaves', 'needles', 'twigs', 'bark', 'oak', 'pine', 'willow', 'deadWood']);
const VEHICLES = new Set(['car', 'suv', 'tank', 'rocketTruck', 'motorcycle']);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** Dew point (°C) of air at Ta with relative humidity rh (Magnus). */
export function dewPoint(Ta, rh) {
  const a = 17.62, b = 243.12;
  const g = Math.log(Math.max(0.05, rh)) + (a * Ta) / (b + Ta);
  return (b * g) / (a - g);
}

export class RoadIce {
  constructor(w) {
    const n = w.nx * w.nz;
    this.n = n;
    this.T = new Float32Array(n);
    this.water = new Float32Array(n);
    this.ice = new Float32Array(n);
    this.frost = new Float32Array(n);
    this.glaze = new Uint8Array(n); // the ice came as freezing rain (seen as a glaze), not frozen water on a dark road
    this.top = new Int32Array(n).fill(-1); // the voxel at its top (open to the sky), or -1
    this.bridge = new Uint8Array(n); // air under its deck
    this.version = 0;
    this.acc = 0;
    this.k = 0; // the next slice
    this.layout(w);
  }

  /** The top of each column open to the sky (not foliage, not water), and whether it is a deck with air under it. */
  layout(w) {
    const { nx, nz, ny, colTop, mat } = w;
    const h = w.h;
    this.top.fill(-1);
    this.bridge.fill(0);
    // (the vehicles are not the ground: the road under them)
    const car = new Set((w.objectTree ?? []).map((e, k) => (VEHICLES.has(e?.rec?.type) ? k : -2)).filter((k) => k >= 0));
    for (const k of w.carOwners ?? []) car.add(k);
    for (let cz = 0; cz < nz; cz++)
      for (let cx = 0; cx < nx; cx++) {
        const c = cx + nx * cz;
        let y = colTop[c];
        while (y >= 0) {
          const m = mat[w.idx(cx, y, cz)];
          if (m && !FOLIAGE.has(MATERIALS[m].name) && !car.has(w.owner[w.idx(cx, y, cz)])) break;
          y--;
        }
        if (y < 0) continue;
        const i = w.idx(cx, y, cz);
        if (NO_TOP.has(MATERIALS[mat[i]].name)) continue;
        this.top[c] = i;
        // a deck: within ~1 m under its top, air (or water) open to the outside air sideways; not the
        // ground of a terrain (a hill is a shell of voxels, hollow inside: world/gen/terrain/terrain.js)
        const own = w.owner?.[i] ?? -1;
        if (own >= 0 && w.objectTree?.[own]?.rec?.type === 'terrain') continue;
        const span = Math.max(2, Math.round(1.2 / h));
        for (let k = 1; k <= span && y - k > 0; k++) {
          const m = mat[w.idx(cx, y - k, cz)];
          if (!m || MATERIALS[m].name === 'water') {
            if (openSideways(w, cx, y - k, cz)) this.bridge[c] = 1;
            break;
          }
        }
        void ny;
      }
    this.seenGeom = w.geomVersion;
  }
}

/** From the air at voxel (cx, y, cz), along x or z (≤ 30 m) to a column open to the sky at that height, through no solid? */
function openSideways(w, cx, y, cz) {
  const { nx, nz, colTop, mat } = w;
  const far = Math.min(200, Math.ceil(30 / w.h));
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
    for (let k = 1; k <= far; k++) {
      const x = cx + dx * k, z = cz + dz * k;
      if (x < 0 || z < 0 || x >= nx || z >= nz) break;
      if (colTop[x + nx * z] < y) return true;
      const m = mat[w.idx(x, y, z)];
      if (m && MATERIALS[m].name !== 'water') break;
    }
  return false;
}

/** The air's temperature over column c (its air cell; the weather's where there is no grid). */
function airOver(w, c, i, fallback) {
  if (!w.airT || !w.ah) return fallback;
  const nx = w.nx;
  const cx = c % nx, cz = (c - cx) / nx;
  const y = Math.floor(i / nx) % w.ny;
  const ax = Math.floor(((cx + 0.5) * w.h) / w.ah), ay = Math.floor(((y + 1.5) * w.h) / w.ah), az = Math.floor(((cz + 0.5) * w.h) / w.ah);
  if (ax < 0 || ay < 0 || az < 0 || ax >= w.anx || ay >= w.any || az >= w.anz) return fallback;
  return w.airT[w.airIdx(ax, ay, az)];
}

/** The weather's terms for the balance: { Ta, wind, clear, solar, rh, rain (mm/s), freezing (rain freezing as it falls) }. */
function terms(sim, D) {
  const W = sim.weather ?? {};
  const dark = sim.world.dark || sim.world.indoor;
  return {
    Ta: W.ambient ?? 10,
    wind: Math.hypot(D.windX ?? 0, D.windZ ?? 0),
    clear: dark ? 0 : D.clear ?? 0.5,
    solar: dark ? 0 : D.solar ?? 0,
    rh: D.rh ?? W.humidity ?? 0.7,
    rain: D.rainRate ?? 0,
    freezing: !!W.freezingRain,
  };
}

/** The surface temperature a column settles at in weather E (bridge: a deck). */
function balanceT(E, Ta, bridge) {
  const h = 6 + 4 * E.wind;
  const sky = -(5 + 55 * E.clear) + 0.88 * E.solar;
  if (bridge) {
    const hb = 4 + 2 * E.wind;
    return ((h + hb) * Ta + sky) / (h + hb);
  }
  const k = ROAD_ICE.kGround;
  return (h * Ta + k * (Ta + ROAD_ICE.groundWarm) + sky) / (h + k);
}

/**
 * The field for a world (outdoors), in balance with the weather it starts in: its surfaces at
 * their temperature, the frost of the night on them (a clear humid night below freezing), the
 * water of weather.roadWet frozen where they are below freezing (black ice).
 */
export function initRoadIce(w, sim, D) {
  if (w.dark || w.vacuum || w.indoor) return null;
  const R = (w.roadIce = new RoadIce(w));
  const E = terms(sim, D);
  const wet = Math.max(0, sim.weather?.roadWet ?? 0);
  const Td = dewPoint(E.Ta, E.rh);
  for (let c = 0; c < R.n; c++) {
    const i = R.top[c];
    if (i < 0) continue;
    const T = balanceT(E, E.Ta, R.bridge[c]);
    R.T[c] = T;
    if (T < 0) {
      if (Td > T) R.frost[c] = Math.min(0.3, 0.06 * (Td - T));
      R.ice[c] = wet;
    } else R.water[c] = wet;
  }
  R.version++;
  return R;
}

/** One step (dt s of scene time): the columns' heat balance, their water, ice and frost. */
export function stepRoadIce(sim, dt, D) {
  const w = sim.world;
  const R = w.roadIce;
  if (!R) return;
  R.acc += dt;
  if (R.acc < 0.5) return;
  if (w.geomVersion !== R.seenGeom) R.layout(w);
  const E = terms(sim, D);
  const speed = Math.max(1, sim.weather?.iceSpeed ?? 1);
  // a big world in slices: each column's step the time since its last
  const slices = Math.max(1, Math.ceil(R.n / ROAD_ICE.slice));
  R.sliceAcc ??= new Float32Array(slices);
  for (let s = 0; s < slices; s++) R.sliceAcc[s] += R.acc * speed;
  R.acc = 0;
  const s = R.k % slices;
  R.k++;
  const T = Math.min(900, R.sliceAcc[s]);
  R.sliceAcc[s] = 0;
  const c0 = Math.floor((s * R.n) / slices), c1 = Math.floor(((s + 1) * R.n) / slices);
  const { Ta: Tamb, wind, clear, solar, rh, rain, freezing } = E;
  const L = ROAD_ICE.latent;
  const S = w.snow;
  const evap0 = 1.7e-5 * (0.5 + 0.5 * wind) * (1 - rh);
  let changed = false;
  for (let c = c0; c < c1; c++) {
    const i = R.top[c];
    if (i < 0) continue;
    const bridge = R.bridge[c];
    // snow lying on it: the road under it at the snow's foot (no film, no frost of its own)
    if (S && snowOver(S, w, c)) {
      if (R.ice[c] || R.frost[c] || R.water[c]) changed = true;
      R.T[c] = Math.min(0, R.T[c]);
      R.frost[c] = 0;
      continue;
    }
    const Ta = airOver(w, c, i, Tamb);
    const C = bridge ? ROAD_ICE.cDeck : ROAD_ICE.cRoad;
    const h = 6 + 4 * wind;
    let q = h * (Ta - R.T[c]) - (5 + 55 * clear) + 0.88 * solar;
    if (bridge) q += (4 + 2 * wind) * (Ta - R.T[c]);
    else q += ROAD_ICE.kGround * (Tamb + ROAD_ICE.groundWarm - R.T[c]);
    let t = R.T[c] + (q * T) / C;
    let water = R.water[c], ice = R.ice[c], frost = R.frost[c];
    const w0 = water, i0 = ice, f0 = frost;
    // rain: on a surface below freezing (or falling supercooled) it freezes as it lands (its heat to the surface)
    if (rain > 0) {
      const mm = rain * T;
      if (t < 0 || (freezing && t < 0.5)) {
        ice += mm;
        t = Math.min(0, t + (mm * L) / C);
        R.glaze[c] = 1;
      } else water += mm;
    }
    // the melt water of the snow in the ground under it, the voxel's moisture: wet
    const M = MATERIALS[w.mat[i]];
    if (M?.maxMoisture && w.moist[i] > 0.5 * M.maxMoisture) water = Math.max(water, 0.1);
    // freezing and thawing (latent heat holds it at 0 till done)
    if (t < 0 && water > 0) {
      const can = (-t * C) / L; // mm (kg/m²) the cold freezes
      const f = Math.min(water, can);
      water -= f;
      ice += f;
      t += (f * L) / C;
    } else if (t > 0 && (ice > 0 || frost > 0)) {
      const can = (t * C) / L;
      const mf = Math.min(frost, can);
      frost -= mf;
      const mi = Math.min(ice, can - mf);
      ice -= mi;
      water += mf + mi;
      t -= ((mf + mi) * L) / C;
      if (ice <= 1e-4) R.glaze[c] = 0;
    }
    // hoar frost (below freezing) or dew below the air's dew point; it sublimes in drier air
    const Td = dewPoint(Ta, rh);
    const dep = 2e-6 * (Td - t) * (1 + 0.3 * wind) * T;
    if (dep > 0) {
      if (t < 0) frost = Math.min(1, frost + dep);
      else water += dep;
    } else if (frost > 0) frost = Math.max(0, frost + dep);
    // run-off and drying
    if (water > ROAD_ICE.runoff) water -= (water - ROAD_ICE.runoff) * Math.min(1, T / 300);
    if (water > 0) water = Math.max(0, water - evap0 * (t > 0 ? 1 + t / 10 : 0.3) * T * (rain > 0 ? 0 : 1));
    R.T[c] = t;
    R.water[c] = water;
    R.ice[c] = ice;
    R.frost[c] = frost;
    if (Math.abs(water - w0) > 0.01 || Math.abs(ice - i0) > 0.005 || Math.abs(frost - f0) > 0.005) changed = true;
  }
  if (changed) R.version++;
}

/** Snow lying on column c (sim/snow.js: any of its cells over that column deeper than ~1 cm). */
function snowOver(S, w, c) {
  const cx = c % w.nx, cz = (c - cx) / w.nx;
  const j = cx * S.k + Math.floor(S.k / 2) + S.sx * (cz * S.k + Math.floor(S.k / 2));
  return S.depth[j] > 0.01;
}

/** The state at (x, z): { T, water (mm), ice (mm), frost (mm), bridge, glaze } or null. */
export function roadIceAt(w, x, z) {
  const R = w.roadIce;
  if (!R) return null;
  const cx = Math.floor(x / w.h), cz = Math.floor(z / w.h);
  if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return null;
  const c = cx + w.nx * cz;
  if (R.top[c] < 0) return null;
  return { T: R.T[c], water: R.water[c], ice: R.ice[c], frost: R.frost[c], bridge: !!R.bridge[c], glaze: !!R.glaze[c], top: R.top[c] };
}
