import { F_BURNING, F_SMOLDER, F_LIQUID, F_FALLING, O2_AIR } from './world.js';
import { MATERIALS } from './materials.js';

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
  const Tamb = w.ambient;
  const dT = w.temp[i] - Tamb;
  const dS = w.skin[i] - Tamb;
  return !(w.flags[i] & (F_BURNING | F_SMOLDER | F_LIQUID | F_FALLING)) && dT <= T_SOLID && dT >= -T_SOLID && dS <= T_SOLID && dS >= -T_SOLID && !(w.coat[i] > 0.001) && !(DRIES[w.mat[i]] && w.moist[i] > 0.1);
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
  if (all) {
    act.fill(1);
    w.airAwake.fill(1);
    w.activeSolids = w.solids;
    w.activeCount = w.solidCount;
    w.asleep = 0;
    return;
  }
  raw.fill(0);
  const Tamb = w.ambient;
  const { airT, smoke, steam, fgas, supp, o2, flame, radField } = w;
  const gas = w.gas; // (tear gas, where a canister has gone off: sim/gas.js)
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
  const gasAt = (a, b) => {
    const T = airT[a] - Tamb;
    if (
      T > T_AIR || T < -T_AIR ||
      smoke[a] > SMOKE || steam[a] > SMOKE || fgas[a] > FGAS || supp[a] > 1e-6 || flame[a] > 0.01 ||
      radField[a] > RAD ||
      (gas && gas[a] > 1e-9) ||
      (o2Rest > 0 && (o2[a] < o2Rest - 0.002 || o2[a] > o2Rest + 0.002) && o2[a] > 1e-4)
    )
      raw[b] = 1;
  };
  const gasRows = (az0, az1) => {
    for (let az = az0; az < az1; az++) {
      const bzo = ((az / AB) | 0) * bx * by;
      for (let ay = 0; ay < any; ay++) {
        const byo = bzo + ((ay / AB) | 0) * bx;
        let a = anx * (ay + any * az);
        for (let ax = 0; ax < anx; ax++, a++) {
          const b = byo + ((ax / AB) | 0);
          if (!raw[b]) gasAt(a, b); // (its block already awake: not again)
        }
      }
    }
  };
  if (!spans) gasRows(0, anz);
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
        if (!raw[b]) gasAt(a, b);
      }
    }
    // (in turns: whole blocks' rows of z)
    const zb = Math.ceil(bz / K);
    gasRows(Math.min(anz, turn * zb * AB), Math.min(anz, (turn + 1) * zb * AB));
  }
  // solids
  const { solids, temp, skin, flags, waterIn, coat, nx, ny, mat, moist } = w;
  const n = w.solidCount;
  const V = 2 * AB; // voxels per block edge
  const solidAt = (i) => {
    const f = flags[i];
    const dT = temp[i] - Tamb;
    const dS = skin[i] - Tamb;
    if (
      f & (F_BURNING | F_SMOLDER | F_LIQUID | F_FALLING) ||
      dT > T_SOLID || dT < -T_SOLID || dS > T_SOLID || dS < -T_SOLID ||
      waterIn[i] > 0 || coat[i] > 0.001 ||
      (DRIES[mat[i]] && moist[i] > 0.1)
    ) {
      const x = i % nx;
      const r = (i - x) / nx;
      const y = r % ny;
      const z = (r - y) / ny;
      raw[((x / V) | 0) + bx * (((y / V) | 0) + by * ((z / V) | 0))] = 1;
    }
  };
  const prev = K > 1 && w.activeSolids && w.activeSolids !== solids ? w.activeSolids : null;
  if (K === 1 || !prev) for (let k = 0; k < n; k++) solidAt(solids[k]);
  else {
    // (last step's active solids: still there and solid)
    for (let k = 0, m = w.activeCount; k < m; k++) if (mat[prev[k]]) solidAt(prev[k]);
    const per = Math.ceil(n / K);
    for (let k = turn * per, e = Math.min(n, (turn + 1) * per); k < e; k++) solidAt(solids[k]);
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
  for (const d of w.debris) mark(d.p, w.ah);
  for (const p of w.projectiles) mark(p.p, w.ah * 2);
  for (const q of w.furnitureHot ?? []) mark(q.p, q.r); // (burning furniture: sim/furniture.js)
  for (const l of w.leaks) mark(l.p, 1);
  for (const s of w.stirrers ?? []) if (s.kind !== 'vortex') mark(s.p, s.kind === 'hose' ? Math.max(s.radius * 6, s.height) : s.range); // (wind hoses, jets: sim/stirrers.js)
  // wake the neighbours (further downwind: the air moves ~wind·dt a step)
  // (one block every way; downwind, as far as the wind carries the air in a step: not upwind,
  // up or across, which woke 5³ blocks round every wisp of a campfire's smoke drifting over a
  // big forest, half its air)
  const wind = Math.hypot(D.windX, D.windZ);
  const reach = 1 + Math.ceil((wind * sim.dt) / (w.ah * AB));
  const down = (c) => (c > 0.1 * wind ? 1 : c < -0.1 * wind ? -1 : 0);
  dilate(raw, act, bx, by, bz, reach, down(D.windX), down(D.windZ));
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
  else for (let az = 0; az < anz; az++) {
    const bzo = ((az / AB) | 0) * bx * by;
    for (let ay = 0; ay < any; ay++) {
      const byo = bzo + ((ay / AB) | 0) * bx;
      let a = anx * (ay + any * az);
      for (let ax = 0; ax < anx; ax++, a++) awake[a] = act[byo + ((ax / AB) | 0)];
    }
  }
  // the solids to compute this step
  // (its own buffer: never the world's list of solids itself)
  if (!w.activeBuf || w.activeBuf.length < n) w.activeBuf = new Int32Array(Math.ceil(n * 1.2) + 64);
  const list = w.activeBuf;
  w.activeSolids = list;
  let c = 0;
  for (let k = 0; sleeping < NB && k < n; k++) {
    const i = solids[k];
    const x = i % nx;
    const r = (i - x) / nx;
    const y = r % ny;
    const z = (r - y) / ny;
    if (act[((x / V) | 0) + bx * (((y / V) | 0) + by * ((z / V) | 0))]) list[c++] = i;
  }
  w.activeCount = c;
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

