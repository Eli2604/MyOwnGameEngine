import { MATERIALS, MAT } from './materials.js';
import { F_LIQUID, F_HIDDEN } from './world.js';
import { flowSheet, layoutGround, stepEarth, handOff } from './runoff.js';
import SHEET from '../files/rules/waterSheet.json' with { type: 'json' };
import { evaporationRate, ledgerOf } from './openWater.js';

/**
 * Rain water on the ground (PLAN2 C): a depth of water per voxel column, on the top surface the
 * rain reaches (through the tree crowns, not through a roof).
 *
 *  - It rains into it (less under a crown: the leaves hold some), it soaks away into what it
 *    lies on (sand and gravel fast, soil and turf slower, mud hardly, paving and rock almost not),
 *    and dries off after (the sun, the wind, the warmth; not while it rains).
 *  - It runs downhill (sim/runoff.js: a shallow-water flow on the column grid, PLAN3 CX), so what
 *    falls on a slope runs off, gathers in the hollows (puddles) and in the valleys (rills and
 *    streams), and runs into the ponds, rivers and the sea (their water: the voxels'); on loose
 *    ground a heavy flow carries earth down (a mudflow). The ground has a little relief of its own
 *    (turf bumps, uneven paving) so that on the flat too the water stands in patches. An open
 *    field (the world's ground goes on past its edge: stepPuddles) lets it run out over the edge.
 *  - What has rained before the scene starts (weather.rainFallen, mm) is there at the start,
 *    already run together.
 * The water: field.depth (m) per column; the surface it lies on: field.base (m).
 */
export const PUDDLE = {
  min: 0.0015, // m of water before it shows as a puddle (a film under that: wet, not standing)
  relief: { natural: 0.02, paved: 0.006 }, // m of the ground's own bumps
  flow: 1.6, // 1/s: how fast a difference of level evens out between neighbours (shallow sheet flow)
  drain: 30, // mm/h paving sheds to its gutters, over the water its unevenness holds
  hold: 0.002, // m: what the unevenness of paving holds before it runs off
  hz: 4, // steps a second at most
};

/**
 * mm/h it soaks away into once the ground is soaked (saturated), by the material it lies on;
 * before that, while the ground still has room (STORE), three times as fast.
 */
export const INFILTRATION = {
  beachSand: 30, quarrySand: 25, tephra: 15, gravel: 30, grass: 5, soil: 4, mud: 0.5,
  leaves: 20, needles: 25, twigs: 25, ash: 6, charcoal: 10,
  concrete: 0.3, brick: 0.5, stone: 0.3, ashlar: 0.3, tiles: 0.1, basalt: 0.2, hillRock: 0.4, bedrock: 0.1, sandstone: 1,
};
/** mm of water the top of the ground still takes in before it is soaked (an autumn ground: wet already). */
export const STORE = { beachSand: 40, quarrySand: 30, gravel: 30, tephra: 30, grass: 10, soil: 8, mud: 2, leaves: 10, needles: 15, twigs: 15, ash: 10, charcoal: 10 };
const PAVED = new Set(['concrete', 'brick', 'stone', 'ashlar', 'tiles', 'basalt', 'bedrock', 'sandstone', 'steel', 'deckSteel', 'aluminium']);

const hash = (i) => {
  let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

/**
 * The voxel ground's terraces (steps one voxel high) laid as a ramp: each column's height eased
 * towards its neighbours' that are at most a voxel off (two passes of a 5 × 5 mean), never more
 * than half a voxel from its own top; higher steps (a wall, a kerb, a cliff) are left as they are.
 */
export function rampTerraces(base, nx, nz, h, top) {
  const raw = Float32Array.from(base);
  const tmp = new Float32Array(base.length);
  let src = raw;
  for (let pass = 0; pass < 2; pass++) {
    for (let cz = 0; cz < nz; cz++)
      for (let cx = 0; cx < nx; cx++) {
        const c = cx + nx * cz;
        if (top[c] < 0) {
          tmp[c] = src[c];
          continue;
        }
        const b = raw[c];
        let s = 0, n = 0;
        for (let dz = -2; dz <= 2; dz++) {
          const z = cz + dz;
          if (z < 0 || z >= nz) continue;
          for (let dx = -2; dx <= 2; dx++) {
            const x = cx + dx;
            if (x < 0 || x >= nx) continue;
            const j = x + nx * z;
            if (top[j] < 0 || Math.abs(raw[j] - b) > h * 1.01) continue;
            s += src[j];
            n++;
          }
        }
        const v = s / n;
        tmp[c] = Math.max(b - h * 0.5, Math.min(b + h * 0.5, v));
      }
    src = Float32Array.from(tmp);
  }
  base.set(src);
}

/** The object types that are vehicles (sim/cars.js VEHICLE_TYPES). */
const VEHICLES = new Set(['car', 'suv', 'tank', 'rocketTruck', 'motorcycle']);

export class PuddleField {
  constructor(world, fallenMm = 0, { open = false } = {}) {
    this.open = open;
    this.ledger = ledgerOf(world);
    this.nx = world.nx;
    this.nz = world.nz;
    this.h = world.h;
    const n = this.nx * this.nz;
    this.depth = new Float32Array(n);
    this.base = new Float32Array(n); // the surface it lies on (with the relief), m
    this.soak = new Float32Array(n); // m/s it soaks away
    this.catchRain = new Float32Array(n); // share of the rain that reaches it (0 under a roof)
    this.sink = new Uint8Array(n); // water there (a pond, the sea): what runs in goes into it (sim/runoff.js handOff)
    this.liquid = new Uint8Array(n); // its top is a liquid (a pond's water, lava)
    this.seaSink = new Uint8Array(n); // under the sea's level (the tide moves it: seaLevel)
    this.drain = new Float32Array(n); // m/s it runs off (paving to its gutters; not out of a hollow)
    this.store = new Float32Array(n); // m of water the ground under it can still take in
    this.top = new Int32Array(n).fill(-1); // the voxel it lies on
    this.version = 0;
    this.total = 0; // m³ standing
    this.acc = 0;
    this.layout(world);
    this.seenGeom = world.geomVersion;
    this.pond0 = Uint8Array.from(this.liquid); // (the ponds and rivers as they were: sim/openWater.js strandedToSheet)
    if (fallenMm > 0) this.prefill(world, fallenMm);
  }

  /** Where it can lie and on what: after the scene's shape changed. */
  layout(w) {
    const { nx, nz, ny, mat, flags, owner } = w;
    const trees = new Set((w.trees ?? []).map((t) => t.owner).filter((o) => o != null));
    // (the vehicles: their own cars' set once made, sim/cars.js initCars; before that by their objects' types)
    const cars = w.carOwners ?? new Set((w.objectTree ?? []).map((e, k) => (VEHICLES.has(e?.rec?.type) ? k : -1)).filter((k) => k >= 0));
    const rel = new Float32Array(nx * nz); // (the ground's own relief, over the ramped voxels)
    for (let cz = 0; cz < nz; cz++)
      for (let cx = 0; cx < nx; cx++) {
        const c = cx + nx * cz;
        let share = 1;
        let found = -1;
        for (let y = ny - 1; y >= 0; y--) {
          const i = cx + nx * (y + ny * cz);
          const m = mat[i];
          if (!m) continue;
          // (a tree's crown and branches: some of the rain held, the rest drips through)
          if (m === MAT.leaves || m === MAT.needles || trees.has(owner[i])) {
            share = Math.min(share, 0.6);
            continue;
          }
          // (a car: under it stays dry; on it the rain runs off. So with whatever is drawn by its own mesh,
          // its voxels hidden under it (a car, a boat): water stood in sheets on a parked car's voxels'
          // roof, bonnet and boot, out round its shaped body: the hailstorm's blue-grey sheets, PLAN3 DS)
          if (cars?.has(owner[i]) || flags[i] & F_HIDDEN) {
            share = 0;
            continue;
          }
          found = i;
          break;
        }
        this.top[c] = found;
        if (found < 0) {
          this.base[c] = 0;
          this.catchRain[c] = share;
          this.soak[c] = INFILTRATION.soil / 3.6e6;
          this.sink[c] = 0;
          continue;
        }
        const y = Math.floor(found / nx) % ny;
        const name = MATERIALS[mat[found]].name;
        const liquid = flags[found] & F_LIQUID || name === 'water';
        this.liquid[c] = liquid ? 1 : 0;
        // (on a roof it runs down the steps and off the edge onto the ground below; a flat one holds it)
        this.catchRain[c] = share;
        const relief = PAVED.has(name) ? PUDDLE.relief.paved : PUDDLE.relief.natural;
        this.base[c] = (y + 1) * w.h;
        rel[c] = (hash(c) - 0.5) * relief + (hash(c * 7 + 3) - 0.5) * relief * 0.5;
        this.soak[c] = (INFILTRATION[name] ?? 0.05) / 3.6e6;
        this.drain[c] = PAVED.has(name) ? PUDDLE.drain / 3.6e6 : 0;
        if (!this.laid) this.store[c] = (STORE[name] ?? 0.5) / 1000;
      }
    // a slope of the voxel ground is terraces a voxel high: the ground the water runs on is laid
    // over them as a ramp (as the ground is drawn: render/mesher.js GROUND_RAMP), so it runs down a
    // slope rather than standing on each terrace; a wall, a kerb two voxels high stays a step
    rampTerraces(this.base, nx, nz, w.h, this.top);
    for (let c = 0; c < nx * nz; c++) if (this.top[c] >= 0) this.base[c] += rel[c];
    // a hollow: lower than the ground round it (a few cm): what runs into it stays; elsewhere
    // the paving's fall takes the water to its gutters (the voxel ground is flat; paving is not)
    this.laid = true;
    const { base, top, drain } = this;
    layoutGround(this, w);
    this.seaLevel(w, true);
    for (let cz = 0; cz < nz; cz++)
      for (let cx = 0; cx < nx; cx++) {
        const c = cx + nx * cz;
        if (!drain[c] || top[c] < 0) continue;
        let sum = 0, cnt = 0;
        for (let dz = -3; dz <= 3; dz += 3)
          for (let dx = -3; dx <= 3; dx += 3) {
            const x = cx + dx, z = cz + dz;
            if ((!dx && !dz) || x < 0 || z < 0 || x >= nx || z >= nz) continue;
            sum += base[x + nx * z];
            cnt++;
          }
        if (cnt && base[c] < sum / cnt - 0.04) drain[c] = 0;
      }
    this.version++;
  }

  /** Rain that fell before the start: spread over the ground and run together into the hollows. */
  prefill(w, mm) {
    const add = mm / 1000;
    for (let c = 0; c < this.depth.length; c++) if (this.top[c] >= 0 && !this.sink[c]) this.depth[c] = add * this.catchRain[c];
    // (what soaked in and ran away while it fell, over ~3 hours of rain: the ground's room, then its slow take)
    for (let c = 0; c < this.depth.length; c++) {
      let d = this.depth[c];
      const take = Math.min(d, this.store[c]);
      this.store[c] -= take;
      d -= take;
      d = Math.max(0, d - this.soak[c] * 3 * 3600);
      if (d > PUDDLE.hold) d -= Math.min(d - PUDDLE.hold, this.drain[c] * 3 * 3600);
      this.depth[c] = d;
    }
    for (let k = 0; k < 400; k++) this.flow(0.25);
    let tot = 0;
    for (const d of this.depth) tot += d;
    this.total = tot * this.h * this.h; // (so that it steps on: it dries, soaks, runs into the ponds)
    this.version++;
  }

  /**
   * The sea's level (the tide moves it, sim/seaState.js): the columns under it are the sea's.
   * Again when it has moved a centimetre.
   */
  seaLevel(w, force = false) {
    const lv = w.sea && !w.sea.ship && !w.vacuum ? w.sea.level : -Infinity;
    if (!force && Math.abs(lv - (this.seaLv ?? -Infinity)) < 0.01) return;
    this.seaLv = lv;
    const { base, top, liquid, sink, seaSink } = this;
    for (let c = 0; c < base.length; c++) {
      seaSink[c] = top[c] < 0 || base[c] > lv ? 0 : 1;
      sink[c] = liquid[c] || seaSink[c] ? 1 : 0;
    }
  }

  /** The water running downhill (sim/runoff.js): into a pond, the sea, over an open edge. */
  flow(dt) {
    flowSheet(this, dt);
  }

  /** A step of the weather on it: rain in, soak and dry away, run together. */
  step(w, dt, weather = {}, rainRate = 0, field = null, D = {}) {
    // (the scene's shape changed: again, at most every 2 s: a moving car changes it all the time)
    if (w.geomVersion !== this.seenGeom && (w.time ?? 0) - (this.laidT ?? -9) >= 2) {
      this.laidT = w.time ?? 0;
      this.seenGeom = w.geomVersion;
      this.layout(w);
    }
    this.acc += dt;
    // (running: a flood, a surge; stepped more often, files/rules/waterSheet.json: FEAT-298)
    if (this.acc < 1 / (this.running ? SHEET.hzRunning : PUDDLE.hz)) return;
    const t = this.acc;
    this.acc = 0;
    if (rainRate <= 0 && !field && this.total <= 0 && !this.sedAny) return;
    this.seaLevel(w);
    const { depth, soak, catchRain, sink } = this;
    const L = this.ledger;
    const area = this.h * this.h * 1000; // kg per m of depth
    const rain = (rainRate / 3.6e6) * t; // m of water (rainRate: mm/h)
    // drying: evaporation off the water (sim/openWater.js: the sun, the warmth, the wind, the dry
    // air; ~0.03 mm/h on a grey still day, ~0.9 at a summer noon); not while it rains
    const dry = rainRate > 0 || field ? 0 : (evaporationRate(weather, D) * t) / 1000;
    let rained = 0, soaked = 0, dried = 0;
    for (let c = 0; c < depth.length; c++) {
      const r = (field ? (field[c] / 3.6e6) * t : rain) * catchRain[c];
      rained += r;
      if (sink[c]) {
        // (on the sea: into it, sim/runoff.js handOff; on a pond, a river: the rain on their
        // voxels raises them, sim/water.js run-off)
        if (!this.liquid[c]) depth[c] += r;
        continue;
      }
      let d = depth[c] + r;
      // (soaking in: fast while the ground has room, then at its saturated rate; the room comes back slowly when dry)
      const room = this.store[c];
      let take = soak[c] * t * (room > 0 ? 3 : 1);
      if (take > d) take = d;
      this.store[c] = room > 0 ? Math.max(0, room - take) : d <= 0 && !rain ? Math.min(0.002, room + soak[c] * t * 0.05) : room;
      soaked += take;
      if (d - take > 0) dried += Math.min(dry, d - take);
      d -= take + dry;
      if (d > PUDDLE.hold && this.drain[c]) {
        const dd = Math.max(PUDDLE.hold, d - this.drain[c] * t);
        soaked += d - dd; // (paving's gutters: into the drains, out of the world's water)
        d = dd;
      }
      depth[c] = d > 0 ? d : 0;
    }
    L.rain += rained * area;
    L.soaked += soaked * area;
    L.evaporated += dried * area;
    this.flow(t);
    stepEarth(this, w, t);
    handOff(this, w);
    let tot = 0, v2 = 0;
    const vx = this.vx, vz = this.vz;
    for (let c = 0; c < depth.length; c++) {
      tot += depth[c];
      if (vx && depth[c] > 0.01) {
        const s = vx[c] * vx[c] + vz[c] * vz[c];
        if (s > v2) v2 = s;
      }
    }
    this.total = tot * this.h * this.h;
    this.running = v2 > SHEET.runningSpeed ** 2;
    this.version++;
  }

  /** The water standing at (x, z) (m). */
  depthAt(x, z) {
    const cx = Math.floor(x / this.h), cz = Math.floor(z / this.h);
    if (cx < 0 || cz < 0 || cx >= this.nx || cz >= this.nz) return 0;
    return this.depth[cx + this.nx * cz];
  }
}

/** Every step: the puddles (made when it first rains, or when it rained before the start). */
export function stepPuddles(sim, dt, D) {
  const w = sim.world;
  const W = sim.weather ?? {};
  const rate = D?.rainRate ?? 0; // kg/(m²·s) = mm/s
  if (!w.puddles) {
    if (w.noPuddles || (rate <= 0 && !w.rainField && !(W.rainFallen > 0))) return;
    if (W.ambient != null && W.ambient < -1 && rate <= 0) return;
    // (an open field: the ground goes on past the world's edge, the water runs on out over it)
    w.puddles = new PuddleField(w, W.rainFallen ?? 0, { open: !w.closedEdges });
  }
  // (a zone's shower: the rain per column, sim/weatherZones.js)
  w.puddles.step(w, dt, W, rate * 3600, w.rainField && w.weatherZones?.length ? w.rainField : null, D);
}
