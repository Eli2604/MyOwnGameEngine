import { F_BURNING, F_SMOLDER, F_LIQUID, F_FALLING, O2_AIR } from './world.js';
import { MATERIALS } from './materials.js';
import { wingLive, wingMarkR } from './wingAir.js';

// materials that are drying (wet laundry): awake while they are still wet
const DRIES = Uint8Array.from(MATERIALS, (m) => (m.dries ? 1 : 0));

/**
 * Sleeping parts of the world.
 *
 * Most of a big scene does nothing most of the time: stone walls at the air
 * temperature, still air with no smoke in it, far from any fire. Computing them
 * every step changes nothing. The world is split into blocks (AB air cells =
 * 2·AB voxels a side); a block is *awake* when anything in it is not at rest:
 *
 *  - gas warmer or colder than ambient, smoke, steam, burning gas, suppressant,
 *    oxygen that is not fresh air, flames, or thermal radiation arriving;
 *  - a solid off the air temperature, burning, smouldering, molten, falling, wet
 *    with arriving water or under foam;
 *  - a heater (a torch, a burst pipe, the fire torch in your hand), debris, a
 *    projectile.
 *
 * Awake blocks also wake their neighbours (further downwind in a strong wind),
 * so heat, smoke and fire spread into sleeping parts the normal way: a block
 * wakes as soon as something reaches its edge. An extinguisher in use or a hull
 * breach in space keep everything awake (rain does not: Simulation.rainOn). Only awake blocks go through
 * the solid passes and the air model; sleeping ones keep their state.
 */
export const AB = 2; // air cells per block edge (0.8 m at 0.2 m voxels)

const REFRESH = 50; // steps in which every block is computed once, awake or not
const T_AIR = 0.5; // °C off ambient that counts as activity (gas)
const T_SOLID = 1.0; // ... (solids)
const RAD = 30; // W/m² of thermal radiation arriving
const SMOKE = 3e-7; // kg of smoke / steam per cell (less is not even a haze)
const FGAS = 1; // J of burning gas per cell (a flame of 1 % or less)

/**
 * A solid at rest by the measures above (nothing but the water arriving at it would wake its
 * block): rain on it only soaks in and runs off (Simulation.rainOn), it need not wake the block.
 */
export function solidAtRest(w, i) {
  return solidAtRestIn(solidFields(w, w.ambient), i);
}

/** solidAtRest with the fields at hand (solidFields): rain on every column of a big world. */
export function solidAtRestIn(S, i) {
  const Tamb = S.Tamb;
  const dT = S.temp[i] - Tamb;
  const dS = S.skin[i] - Tamb;
  return !(S.flags[i] & (F_BURNING | F_SMOLDER | F_LIQUID | F_FALLING)) && dT <= T_SOLID && dT >= -T_SOLID && dS <= T_SOLID && dS >= -T_SOLID && !(S.coat[i] > 0.001) && !(DRIES[S.mat[i]] && S.moist[i] > 0.1);
}

export function updateActivity(sim, D) {
  const w = sim.world;
  const { anx, any, anz } = w;
  const bx = Math.ceil(anx / AB);
  const by = Math.ceil(any / AB);
  const bz = Math.ceil(anz / AB);
  const NB = bx * by * bz;
  if (!w.blockAct || w.blockAct.length !== NB) {
    w.blockAct = new Uint8Array(NB);
    w.blockRaw = new Uint8Array(NB);
    w.blockDim = [bx, by, bz];
  }
  if (!w.airAwake || w.airAwake.length !== w.NA) w.airAwake = new Uint8Array(w.NA);
  const act = w.blockAct;
  const raw = w.blockRaw;
  // the first step runs fully awake, and every block once in REFRESH steps (below): exposed
  // faces, the faces that touch the air and the like are kept up to date for everything. (Rain no longer: on what is at rest
  // it soaks in and runs off where it falls, Simulation.rainOn; the air it falls through is at
  // ambient, what it washes out of smoke is awake anyway.)
  const all =
    sim.noSleep || (sim.thermoSteps ?? sim.stats.steps ?? 0) === 1 || sim.spray || (w.vacuum && w.decompressing) || w.sprinklers.some((s) => s.active);
  // (w.blockStir: per block the activity stamp, w.actStamp, of the last step it was awake for what
  // it holds, not the sweep: what draws the voxels' state, render/villageDrawing.js, looks again
  // only at what was)
  const stamp = (w.actStamp = (w.actStamp ?? 0) + 1);
  if (!w.blockStir || w.blockStir.length !== NB) w.blockStir = new Uint32Array(NB).fill(stamp);
  if (all) {
    act.fill(1);
    w.blockStir.fill(stamp);
    w.airAwake.fill(1);
    w.activeSolids = w.solids;
    w.activeCount = w.solidCount;
    w.asleep = 0;
    return;
  }
  raw.fill(0);
  const Tamb = w.ambient;
  const o2Rest = w.vacuum ? -1 : O2_AIR;
  // Where to look. What sleeps keeps its state: it is found still at rest unless something put heat,
  // smoke, water or fire into it from outside the steps (a click, a blast...). With heat steps of
  // 0.2 s or longer every cell and solid is looked at each step; with shorter ones (real time: 20 a
  // second) what was awake last step each step, and the rest in turns, every one within 0.2 s
  // (a whole big world's air and solids each step cost more than the air step itself).
  const K = Math.max(1, Math.min(8, Math.floor(0.2 / Math.max(sim.thermoDt ?? 0.2, 1e-3) + 1e-6)));
  const turn = (sim.thermoSteps ?? 0) % K;
  const spans = K > 1 ? w.spansNow : null; // (the air step's awake cells, last step: sim/air.js)
  // gas
  const G = gasFields(w, Tamb, o2Rest);
  if (!spans && K > 1 && stamp > 2) {
    // (the air on the GPU, sim/gpu/gpuAir.js: no spans of its own. The cells it stepped are the
    // blocks awake last step, still in act: those each step, the rest in turns, as with the spans;
    // it was every cell of the air every step)
    gasBlocks(G, raw, act, anx, any, anz, bx, by);
    const zb = Math.ceil(bz / K);
    gasRows(G, raw, Math.min(anz, turn * zb * AB), Math.min(anz, (turn + 1) * zb * AB), anx, any, bx, by);
  } else if (!spans) gasRows(G, raw, 0, anz, anx, any, bx, by);
  else {
    const L = spans.list;
    for (let q = 0; q < spans.n; q++) {
      const a0 = L[2 * q];
      const ax0 = a0 % anx;
      const ayz = (a0 - ax0) / anx;
      const ay = ayz % any;
      const byo = ((((ayz - ay) / any) / AB) | 0) * bx * by + ((ay / AB) | 0) * bx;
      for (let a = a0, ax = ax0, e = a0 + L[2 * q + 1]; a < e; a++, ax++) {
        const b = byo + ((ax / AB) | 0);
        if (!raw[b] && stirred(G, a)) raw[b] = 1;
      }
    }
    // (in turns: whole blocks' rows of z)
    const zb = Math.ceil(bz / K);
    gasRows(G, raw, Math.min(anz, turn * zb * AB), Math.min(anz, (turn + 1) * zb * AB), anx, any, bx, by);
  }
  // solids
  const { solids, mat } = w;
  const n = w.solidCount;
  const V = 2 * AB; // voxels per block edge
  const blockOf = voxelBlocks(w, V, bx, by);
  const S = solidFields(w, Tamb);
  const prev = K > 1 && w.activeSolids && w.activeSolids !== solids ? w.activeSolids : null;
  if (K === 1 || !prev) solidsAt(S, raw, blockOf, solids, 0, n, false);
  else {
    // (last step's active solids: still there and solid)
    solidsAt(S, raw, blockOf, prev, 0, w.activeCount, true);
    const per = Math.ceil(n / K);
    solidsAt(S, raw, blockOf, solids, turn * per, Math.min(n, (turn + 1) * per), false);
  }
  // sources and moving things
  const mark = (p, rad) => {
    const ah = w.ah * AB;
    const x0 = Math.max(0, Math.floor((p[0] - rad) / ah));
    const x1 = Math.min(bx - 1, Math.floor((p[0] + rad) / ah));
    const y0 = Math.max(0, Math.floor((p[1] - rad) / ah));
    const y1 = Math.min(by - 1, Math.floor((p[1] + rad) / ah));
    const z0 = Math.max(0, Math.floor((p[2] - rad) / ah));
    const z1 = Math.min(bz - 1, Math.floor((p[2] + rad) / ah));
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) raw[x + bx * (y + by * z)] = 1;
  };
  for (const ht of w.heaters) if (ht.on && !(ht.start !== undefined && w.time < ht.start - 1)) mark(ht.pos, Math.max(ht.radius, ht.height ?? 0) + w.ah);
  for (const g of w.geothermal ?? []) if (g.kind === 'vent' || g.kind === 'spring') mark(g.p, g.r + w.ah); // (sim/geothermal.js)
  for (const d of w.debris) mark(d.p, w.ah);
  for (const p of w.projectiles) mark(p.p, w.ah * 2);
  for (const q of w.furnitureHot ?? []) mark(q.p, q.r); // (burning furniture: sim/furniture.js)
  for (const l of w.leaks) mark(l.p, 1);
  for (const s of w.stirrers ?? []) if (s.kind !== 'vortex') mark(s.p, s.kind === 'hose' ? Math.max(s.radius * 6, s.height) : s.range); // (wind hoses, jets: sim/stirrers.js)
  // (the flyers' wing beats, their push written into the air: sim/wingAir.js; those gathered now and those fading)
  for (const s of w.wingSrc ?? []) mark(s.p, wingMarkR(s));
  for (const { s } of wingLive(w)) mark(s.p, wingMarkR(s));
  // wake the neighbours (further downwind: the air moves ~wind·dt a step)
  // (one block every way; downwind, as far as the wind carries the air in a step: not upwind,
  // up or across, which woke 5³ blocks round every wisp of a campfire's smoke drifting over a
  // big forest, half its air)
  const wind = Math.hypot(D.windX, D.windZ);
  const reach = 1 + Math.ceil((wind * sim.dt) / (w.ah * AB));
  const down = (c) => (c > 0.1 * wind ? 1 : c < -0.1 * wind ? -1 : 0);
  dilate(raw, act, bx, by, bz, reach, down(D.windX), down(D.windZ));
  {
    const stir = w.blockStir;
    for (let b = 0; b < NB; b++) if (act[b]) stir[b] = stamp;
  }
  // every block once in REFRESH steps, a share of them each step (it was all of them every 50th:
  // a step of the whole world's cost, 0.5 s in the great forest, every 10 s)
  {
    const per = Math.ceil(NB / REFRESH);
    const b0 = ((sim.thermoSteps ?? sim.stats.steps ?? 0) % REFRESH) * per;
    act.fill(1, Math.min(NB, b0), Math.min(NB, b0 + per)); // (a slab of them: long runs of air, not scattered blocks)
  }
  let sleeping = 0;
  for (let b = 0; b < NB; b++) if (!act[b]) sleeping++;
  w.asleep = sleeping / NB;
  // per air cell, for the air model
  const awake = w.airAwake;
  if (sleeping === NB) awake.fill(0);
  else airAwake(awake, act, anx, any, anz, bx, by);
  // the solids to compute this step
  // (its own buffer: never the world's list of solids itself)
  if (!w.activeBuf || w.activeBuf.length < n) w.activeBuf = new Int32Array(Math.ceil(n * 1.2) + 64);
  const list = w.activeBuf;
  w.activeSolids = list;
  let c = 0;
  if (sleeping < NB) c = activeOf(list, solids, n, act, blockOf, blockOf.tab ?? null);
  w.activeCount = c;
}

// (the scans below are module functions, not closures made each step: those V8 kept calling
// cell by cell, three times as slow over a big world's 300 000 air cells and 200 000 solids)

/** Int32 view of a Float32Array: every bit of a field at 0 means 0 (not -0, NaN or anything else). */
const bits = (f) => new Int32Array(f.buffer, f.byteOffset, f.length);

/** The air's fields as the gas test reads them. */
function gasFields(w, Tamb, o2Rest) {
  const { airT, smoke, steam, fgas, supp, o2, flame, radField } = w;
  const gas = w.gas ?? null; // (tear gas, where a canister has gone off: sim/gas.js)
  return {
    airT, smoke, steam, fgas, supp, o2, flame, radField, gas, Tamb, o2Rest,
    o2Lo: o2Rest - 0.002,
    o2Hi: o2Rest + 0.002,
    // (the fields' bits: a cell with no smoke, steam, burning gas, suppressant, flame, radiation
    // or tear gas has all of them 0, and one OR of them says so: nearly every cell of a big world)
    smokeB: bits(smoke), steamB: bits(steam), fgasB: bits(fgas), suppB: bits(supp), flameB: bits(flame), radB: bits(radField),
    gasB: gas ? bits(gas) : null,
  };
}

/** Air cell a not at rest by the measures above (updateActivity). */
function stirred(G, a) {
  const T = G.airT[a] - G.Tamb;
  if (T > T_AIR || T < -T_AIR) return true;
  if (G.o2Rest > 0) {
    const o = G.o2[a];
    if ((o < G.o2Lo || o > G.o2Hi) && o > 1e-4) return true;
  }
  const gB = G.gasB;
  if ((G.smokeB[a] | G.steamB[a] | G.fgasB[a] | G.suppB[a] | G.flameB[a] | G.radB[a] | (gB !== null ? gB[a] : 0)) === 0) return false;
  return G.smoke[a] > SMOKE || G.steam[a] > SMOKE || G.fgas[a] > FGAS || G.supp[a] > 1e-6 || G.flame[a] > 0.01 || G.radField[a] > RAD || (G.gas !== null && G.gas[a] > 1e-9);
}

/**
 * Rows az0..az1 of air cells: a block at a time (once one of its cells is stirred, the others not
 * looked at). The quick part of `stirred` is written out here over the fields held in locals (a
 * cell at ambient with every field's bits 0, as nearly all of a big world's are, is three loads of
 * its temperature and oxygen and one OR of the rest: the call and its ten field loads a cell cost
 * four times that over a place's 200 000 cells); a cell that is not plainly at rest goes to `stirred`.
 */
function gasRows(G, raw, az0, az1, anx, any, bx, by) {
  const { airT, o2, smokeB, steamB, fgasB, suppB, flameB, radB, gasB, Tamb, o2Lo, o2Hi } = G;
  const tLo = Tamb - T_AIR, tHi = Tamb + T_AIR;
  const o2On = G.o2Rest > 0;
  for (let az = az0; az < az1; az++) {
    const bzo = ((az / AB) | 0) * bx * by;
    for (let ay = 0; ay < any; ay++) {
      const byo = bzo + ((ay / AB) | 0) * bx;
      const row = anx * (ay + any * az);
      for (let ax = 0, b = byo; ax < anx; ax += AB, b++) {
        if (raw[b]) continue; // (its block already awake: not again)
        for (let a = row + ax, e = row + Math.min(anx, ax + AB); a < e; a++) {
          const T = airT[a];
          // (plainly at rest: its temperature within the band, its oxygen the air's, nothing in it)
          if (T <= tHi && T >= tLo && (smokeB[a] | steamB[a] | fgasB[a] | suppB[a] | flameB[a] | radB[a] | (gasB !== null ? gasB[a] : 0)) === 0) {
            if (!o2On) continue;
            const o = o2[a];
            if (o >= o2Lo && o <= o2Hi) continue;
          }
          if (stirred(G, a)) {
            raw[b] = 1;
            break;
          }
        }
      }
    }
  }
}

/** The cells of the blocks awake last step (act, as it was left): their blocks woken where one is stirred. */
function gasBlocks(G, raw, act, anx, any, anz, bx, by) {
  const NB = act.length;
  for (let b = 0; b < NB; b++) {
    if (!act[b] || raw[b]) continue;
    const X = b % bx, Y = ((b - X) / bx) % by, Z = (b - X - Y * bx) / (bx * by);
    let hit = false;
    for (let az = Z * AB, z1 = Math.min(anz, Z * AB + AB); az < z1 && !hit; az++)
      for (let ay = Y * AB, y1 = Math.min(any, Y * AB + AB); ay < y1 && !hit; ay++)
        for (let ax = X * AB, x1 = Math.min(anx, X * AB + AB), a = ax + anx * (ay + any * az); ax < x1; ax++, a++)
          if (stirred(G, a)) {
            hit = true;
            break;
          }
    if (hit) raw[b] = 1;
  }
}

/** The solids' fields as the solid test reads them. */
export function solidFields(w, Tamb) {
  const { temp, skin, flags, waterIn, coat, mat, moist } = w;
  return { temp, skin, flags, waterIn, coat, mat, moist, Tamb, waterB: bits(waterIn), coatB: bits(coat) };
}

/** The solids list[k0..k1] (only those still solid if `check`): their blocks woken where one is not at rest. */
function solidsAt(S, raw, blockOf, list, k0, k1, check) {
  const { temp, skin, flags, waterIn, coat, mat, moist, Tamb, waterB, coatB } = S;
  for (let k = k0; k < k1; k++) {
    const i = list[k];
    if (check && !mat[i]) continue;
    const dT = temp[i] - Tamb;
    const dS = skin[i] - Tamb;
    if (
      flags[i] & (F_BURNING | F_SMOLDER | F_LIQUID | F_FALLING) ||
      dT > T_SOLID || dT < -T_SOLID || dS > T_SOLID || dS < -T_SOLID ||
      ((waterB[i] | coatB[i]) !== 0 && (waterIn[i] > 0 || coat[i] > 0.001)) ||
      (DRIES[mat[i]] && moist[i] > 0.1)
    )
      raw[blockOf(i)] = 1;
  }
}

/** Each air cell awake as its block is. */
function airAwake(awake, act, anx, any, anz, bx, by) {
  const col = new Int32Array(anx); // (the block of each column along x)
  for (let ax = 0; ax < anx; ax++) col[ax] = (ax / AB) | 0;
  for (let az = 0; az < anz; az++) {
    const bzo = ((az / AB) | 0) * bx * by;
    for (let ay = 0; ay < any; ay++) {
      const byo = bzo + ((ay / AB) | 0) * bx;
      for (let ax = 0, a = anx * (ay + any * az); ax < anx; ax++, a++) awake[a] = act[byo + col[ax]];
    }
  }
}

/** Into list: the solids in awake blocks; how many. tab: every voxel's block (voxelBlocks), when the world has the table. */
function activeOf(list, solids, n, act, blockOf, tab = null) {
  let c = 0;
  if (tab)
    for (let k = 0; k < n; k++) {
      const i = solids[k];
      if (act[tab[i]]) list[c++] = i;
    }
  else
    for (let k = 0; k < n; k++) {
      const i = solids[k];
      if (act[blockOf(i)]) list[c++] = i;
    }
  return c;
}

/**
 * The block of voxel i, ((x / V) | 0) + bx * (((y / V) | 0) + by * ((z / V) | 0)) with x, y, z
 * its coordinates, by lookup tables and a multiply instead of integer divisions (for every solid,
 * every step). (i + 0.5) / nx is never within rounding of a whole number: the floors are exact.
 */
function voxelBlocks(w, V, bx, by) {
  const { nx, ny, nz } = w;
  let t = w.voxelBlockTabs;
  if (!t || t.nx !== nx || t.ny !== ny || t.nz !== nz || t.V !== V || t.bx !== bx || t.by !== by) {
    const X = new Int32Array(nx);
    const Y = new Int32Array(ny);
    const Z = new Int32Array(nz);
    for (let x = 0; x < nx; x++) X[x] = (x / V) | 0;
    for (let y = 0; y < ny; y++) Y[y] = bx * ((y / V) | 0);
    for (let z = 0; z < nz; z++) Z[z] = bx * by * ((z / V) | 0);
    const inx = 1 / nx;
    const iny = 1 / ny;
    const f = (i) => {
      const r = Math.floor((i + 0.5) * inx);
      const z = Math.floor((r + 0.5) * iny);
      return X[i - r * nx] + Y[r - z * ny] + Z[z];
    };
    // (the block of every voxel as a table, for the pass over every solid each step (activeOf): one
    // load instead of two floors and three lookups, a third of that pass's time. Worlds up to 6 M
    // cells: 2 bytes a cell while the blocks number under 65 536, else 4.)
    if (nx * ny * nz <= 6e6) {
      const NB = bx * by * Math.ceil(nz / V);
      const tab = NB < 65536 ? new Uint16Array(nx * ny * nz) : new Int32Array(nx * ny * nz);
      for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) tab[i] = X[x] + Y[y] + Z[z];
      f.tab = tab;
    }
    t = w.voxelBlockTabs = { nx, ny, nz, V, bx, by, f };
  }
  return t.f;
}

/**
 * act = raw grown by one block in every direction, and by `r` downwind (sx, sz: the wind's way
 * along x and z, -1, 0 or 1) (a separable max filter).
 */
function dilate(raw, act, bx, by, bz, r, sx = 0, sz = 0) {
  const tmp = (dilate.tmp && dilate.tmp.length === raw.length ? dilate.tmp : (dilate.tmp = new Uint8Array(raw.length)));
  // (rF: the blocks after an active one along the axis, rB: before it)
  const pass = (src, dst, stride, len, n1, s1, n2, s2, rF, rB) => {
    for (let b = 0; b < n2; b++)
      for (let a = 0; a < n1; a++) {
        const base = a * s1 + b * s2;
        let last = -1e9;
        // forward: distance since the last active cell
        for (let k = 0; k < len; k++) {
          if (src[base + k * stride]) last = k;
          dst[base + k * stride] = k - last <= rF ? 1 : 0;
        }
        last = 1e9;
        for (let k = len - 1; k >= 0; k--) {
          if (src[base + k * stride]) last = k;
          if (last - k <= rB) dst[base + k * stride] = 1;
        }
      }
  };
  pass(raw, tmp, 1, bx, by, bx, bz, bx * by, sx > 0 ? r : 1, sx < 0 ? r : 1); // along x
  pass(tmp, act, bx, by, bx, 1, bz, bx * by, 1, 1); // along y
  tmp.set(act);
  pass(tmp, act, bx * by, bz, bx, 1, by, bx, sz > 0 ? r : 1, sz < 0 ? r : 1); // along z
}

