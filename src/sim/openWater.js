import { MAT } from './materials.js';

/**
 * Open water and the weather (PLAN3 CX): ponds, rivers and puddles lose water to the sun, the
 * warmth, the wind and dry air, and gain it from the rain and what runs in (sim/runoff.js).
 *
 *  - Evaporation (Penman 1948, open water): E = (Δ·Rn/λ + γ·Ea) / (Δ + γ), Rn the sunlight the
 *    water takes in (6 % reflected) less what it radiates to the sky, Δ the slope of the vapour
 *    pressure curve at the air's temperature, γ the psychrometric constant (0.066 kPa/K),
 *    λ = 2.45 MJ/kg, and the drying power of the air Ea = f(u)·(e_s − e_a), Penman's wind
 *    function f(u) = 0.26·(1 + 0.54·u) mm/day/hPa (u the wind at 2 m). Water warmer than the air
 *    (a sun-warmed puddle, a hot pool) evaporates at least as Dalton has it from its own
 *    temperature, f(u)·(e_s(T_w) − e_a). A summer noon, sun, 25 °C, 45 % and 3 m/s: ~0.9 mm/h;
 *    a grey still autumn day, 10 °C, 80 %: ~0.03 mm/h; at night the sun's part is gone. While it
 *    rains, none (the air over the water is saturated).
 *  - The ponds' and rivers' water is voxels (sim/water.js): each column's top water voxel loses
 *    what evaporates off its surface (its fill, sim/world.js fuel), emptied: the voxel is gone
 *    and the rest is in the one under it. Water at 50 °C or more is a hot spring's: its steam is
 *    sim/geothermal.js's.
 *  - A river running out of the world (water at the world's edge): it runs on past the edge at
 *    the level it had at the start (a weir there): what rises over that level at the edge runs
 *    out (`edgeWeir`), so a river swollen by the rain falls back to its level after.
 *  - w.waterLedger: kg in and out (the rain on the ground and the water, evaporated, run out over
 *    the edge, into the sea): the water is conserved apart from these.
 */
export const OPEN_WATER = {
  every: 2, // s between looks
  hot: 50, // °C: a hot spring's water (sim/geothermal.js has its steam)
};

/** Saturation vapour pressure (hPa) at T °C (Magnus). */
export const esat = (T) => 6.112 * Math.exp((17.67 * T) / (T + 243.5));

/**
 * kg/(m²·s) of water evaporating off open water: W the weather (ambient °C, humidity 0..1,
 * windSpeed m/s, rain mm/h), D its derived values (rh, solar W/m², clear), Tw the water's
 * temperature (°C; the air's if not given).
 */
export function evaporationRate(W = {}, D = {}, Tw = null) {
  if ((W.rain ?? 0) > 0 && W.ambient > -1) return 0;
  const Ta = W.ambient ?? 15;
  const rh = Math.max(0, Math.min(1, Number.isFinite(D.rh) ? D.rh : W.humidity ?? 0.6));
  const u = Math.max(0, W.windSpeed ?? 0);
  const es = esat(Ta) / 10; // kPa
  const ea = rh * es;
  const delta = (4098 * es) / (Ta + 237.3) ** 2; // kPa/K
  const gamma = 0.066;
  const lambda = 2.45e6;
  const solar = Number.isFinite(D.solar) ? D.solar : 600 * (W.sunshine ?? 0.5);
  const Rn = Math.max(0, 0.94 * solar - 70 * (Number.isFinite(D.clear) ? D.clear : W.sunshine ?? 0.5));
  const fu = (0.26 * (1 + 0.54 * u)) / 86400; // kg/(m²·s·hPa)
  const Ea = fu * Math.max(0, (es - ea) * 10);
  let E = (delta * (Rn / lambda) + gamma * Ea) / (delta + gamma);
  if (Tw != null && Tw > Ta) E = Math.max(E, fu * Math.max(0, esat(Tw) - ea * 10));
  return Math.max(0, E);
}

/** The ledger of water in and out of the world (kg), made on first use. */
export const ledgerOf = (w) => (w.waterLedger ??= { rain: 0, evaporated: 0, offEdge: 0, toSea: 0, boiled: 0, soaked: 0, toPond: 0, eroded: 0, laid: 0 });

/** The columns whose top is water (the ponds', rivers' surfaces): again when the voxels change. */
function surfaces(w) {
  const S = w.openWater;
  if (S && S.geom === w.geomVersion) return S;
  if (S && (w.time ?? 0) - S.at < 4) return S; // (at most every 4 s: a moving boat changes the voxels all the time)
  const { nx, ny, nz, mat, colTop } = w;
  const cols = [];
  for (let c = 0; c < nx * nz; c++) {
    const y = colTop?.[c] ?? -1;
    if (y < 0) continue;
    const cx = c % nx, cz = (c - cx) / nx;
    const i = cx + nx * (y + ny * cz);
    if (mat[i] === MAT.water) cols.push(c);
  }
  const out = (w.openWater = { cols: Int32Array.from(cols), geom: w.geomVersion, at: w.time ?? 0, acc: S?.acc ?? 0, weir: S?.weir ?? null });
  if (!out.weir) out.weir = edgeLevels(w);
  return out;
}

/** The water's level at the start in the world's edge columns (the weirs the rivers run out over). */
function edgeLevels(w) {
  const { nx, ny, nz, mat } = w;
  const weir = new Map();
  const look = (cx, cz) => {
    const c = cx + nx * cz;
    for (let y = ny - 1; y >= 0; y--) {
      const i = cx + nx * (y + ny * cz);
      if (!mat[i]) continue;
      if (mat[i] === MAT.water) weir.set(c, y);
      return;
    }
  };
  for (let cx = 0; cx < nx; cx++) (look(cx, 0), look(cx, nz - 1));
  for (let cz = 1; cz < nz - 1; cz++) (look(0, cz), look(nx - 1, cz));
  return weir;
}

/** Every step: the open water's evaporation, the rivers out over the world's edge (every OPEN_WATER.every s). */
export function stepOpenWater(sim, dt, D = {}) {
  const w = sim.world;
  if (w.noOpenWater || w.sea?.ship || !w.colTop) return;
  const S0 = w.openWater;
  if (S0) S0.acc += dt;
  if (S0 && S0.acc < OPEN_WATER.every) return;
  const S = surfaces(w);
  const t = S0 ? S.acc : dt;
  S.acc = 0;
  if (!S.cols.length && !S.weir.size) return;
  const W = sim.weather ?? {};
  const L = ledgerOf(w);
  const { nx, ny, mat, fuel, temp } = w;
  const voxelMass = 1000 * w.h ** 3;
  const area = w.h * w.h;
  const E0 = evaporationRate(W, D);
  if (E0 > 0 || W.ambient > 0)
    for (const c of S.cols) {
      const cx = c % nx, cz = (c - cx) / nx;
      const y = w.colTop[c];
      if (y < 0) continue;
      const i = cx + nx * (y + ny * cz);
      if (mat[i] !== MAT.water) continue;
      const Tw = temp[i];
      if (Tw >= OPEN_WATER.hot || Tw <= 0) continue;
      const E = Tw > (W.ambient ?? 15) + 1 ? evaporationRate(W, D, Tw) : E0;
      if (E <= 0) continue;
      L.evaporated += takeWater(w, i, E * area * t, voxelMass);
    }
  // the water a flood left on the land: a sheet the rain water's field runs back down
  if (w.puddles) strandedToSheet(w, w.puddles, voxelMass);
  // the rivers out over the edge: what stands over their level at the start runs out
  for (const [c, y0] of S.weir) {
    const cx = c % nx, cz = (c - cx) / nx;
    for (let y = ny - 1; y > y0; y--) {
      const i = cx + nx * (y + ny * cz);
      if (mat[i] !== MAT.water) continue;
      L.offEdge += fuel[i] * voxelMass;
      w.clearVoxel(i);
    }
  }
}

/**
 * Water over the banks: a river or a pond that rose over them leaves water on the land beside
 * it, a voxel deep or a film (sim/water.js run-off) on ground that was dry at the start. That is
 * a sheet on the ground, not a pond: it goes into the rain water's field (sim/rainPuddles.js),
 * which runs it back down into the river as it falls, soaks it in, dries it off.
 */
export function strandedToSheet(w, P, voxelMass = 1000 * w.h ** 3) {
  const { nx, ny, mat, fuel, colTop, runoff } = w;
  const pond0 = (P.pond0 ??= Uint8Array.from(P.liquid));
  const m2 = 1000 * P.h * P.h; // kg per m of depth
  let n = 0;
  for (let c = 0; c < pond0.length; c++) {
    if (pond0[c]) continue;
    // a film of run-off on the land
    const ry = w.runoffY?.[c];
    if (runoff[c] > 0 && ry != null) {
      const cx = c % nx, cz = (c - cx) / nx;
      const f = cx + nx * (ry + ny * cz);
      if (mat[f] && mat[f] !== MAT.water) {
        P.depth[c] += runoff[c] / m2;
        runoff[c] = 0;
      }
    }
    // a voxel of water lying on the land (nothing over it, ground under it; not a river's: sim/river.js riverCols)
    const y = colTop?.[c] ?? -1;
    if (y < 1 || w.riverCols?.[c]) continue;
    const cx = c % nx, cz = (c - cx) / nx;
    const i = cx + nx * (y + ny * cz);
    if (mat[i] !== MAT.water || !mat[i - nx] || mat[i - nx] === MAT.water) continue;
    if (y + 1 < ny && mat[i + nx]) continue;
    P.depth[c] += (fuel[i] * voxelMass) / m2;
    w.clearVoxel(i);
    n++;
  }
  if (n) P.version++;
  return n;
}

/**
 * kg of water taken off water voxel i (and the one under it if it empties): the kg it lost (all
 * of a last film with no water under it).
 */
export function takeWater(w, i, kg, voxelMass = 1000 * w.h ** 3) {
  const { fuel, mat, nx } = w;
  const f0 = fuel[i];
  const f = f0 - kg / voxelMass;
  if (f >= 0.05) {
    fuel[i] = f;
    return kg;
  }
  // emptied: gone, the rest of it (or what it lacked) into / out of the one under it
  w.clearVoxel(i);
  const below = i - nx;
  if (below >= 0 && mat[below] === MAT.water && fuel[below] + f > 0) {
    fuel[below] += f;
    return kg;
  }
  return f0 * voxelMass;
}
