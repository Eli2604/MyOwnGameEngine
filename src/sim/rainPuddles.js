import { MATERIALS, MAT } from './materials.js';
import { F_LIQUID } from './world.js';

/**
 * Rain water on the ground (PLAN2 C): a depth of water per voxel column, on the top surface the
 * rain reaches (through the tree crowns, not through a roof).
 *
 *  - It rains into it (less under a crown: the leaves hold some), it soaks away into what it
 *    lies on (sand and gravel fast, soil and turf slower, mud hardly, paving and rock almost not),
 *    and dries off after (the sun, the wind, the warmth; not while it rains).
 *  - It runs downhill: each cell gives to its lower neighbours by the difference of the water
 *    surfaces (ground + depth), so what falls on a slope gathers in the hollows: puddles. The
 *    ground has a little relief of its own (turf bumps, uneven paving) so that on the flat too
 *    the water stands in patches. Into the sea, a pond, a river: gone; over the world's edge: gone.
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

export class PuddleField {
  constructor(world, fallenMm = 0) {
    this.nx = world.nx;
    this.nz = world.nz;
    this.h = world.h;
    const n = this.nx * this.nz;
    this.depth = new Float32Array(n);
    this.base = new Float32Array(n); // the surface it lies on (with the relief), m
    this.soak = new Float32Array(n); // m/s it soaks away
    this.catchRain = new Float32Array(n); // share of the rain that reaches it (0 under a roof)
    this.sink = new Uint8Array(n); // water there (a pond, the sea): what runs in is gone
    this.drain = new Float32Array(n); // m/s it runs off (paving to its gutters; not out of a hollow)
    this.store = new Float32Array(n); // m of water the ground under it can still take in
    this.top = new Int32Array(n).fill(-1); // the voxel it lies on
    this.next = new Float32Array(n);
    this.version = 0;
    this.total = 0; // m³ standing
    this.acc = 0;
    this.layout(world);
    this.seenGeom = world.geomVersion;
    if (fallenMm > 0) this.prefill(world, fallenMm);
  }

  /** Where it can lie and on what: after the scene's shape changed. */
  layout(w) {
    const { nx, nz, ny, mat, flags, owner } = w;
    const trees = new Set((w.trees ?? []).map((t) => t.owner).filter((o) => o != null));
    const cars = w.carOwners;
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
          // (a car: under it stays dry; on it the rain runs off)
          if (cars?.has(owner[i])) {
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
        this.sink[c] = liquid ? 1 : 0;
        // (on a roof it runs down the steps and off the edge onto the ground below; a flat one holds it)
        this.catchRain[c] = share;
        const relief = PAVED.has(name) ? PUDDLE.relief.paved : PUDDLE.relief.natural;
        this.base[c] = (y + 1) * w.h + (hash(c) - 0.5) * relief + (hash(c * 7 + 3) - 0.5) * relief * 0.5;
        this.soak[c] = (INFILTRATION[name] ?? 0.05) / 3.6e6;
        this.drain[c] = PAVED.has(name) ? PUDDLE.drain / 3.6e6 : 0;
        if (!this.laid) this.store[c] = (STORE[name] ?? 0.5) / 1000;
      }
    // a hollow: lower than the ground round it (a few cm): what runs into it stays; elsewhere
    // the paving's fall takes the water to its gutters (the voxel ground is flat; paving is not)
    this.laid = true;
    const { base, top, drain } = this;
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
    this.version++;
  }

  /** The water evening out between neighbours, downhill; into a sink or over the edge: gone. */
  flow(dt) {
    const { nx, nz, depth, base, sink, next } = this;
    next.set(depth);
    const k = Math.min(0.24, PUDDLE.flow * dt);
    for (let cz = 0; cz < nz; cz++)
      for (let cx = 0; cx < nx; cx++) {
        const c = cx + nx * cz;
        const d = depth[c];
        if (d <= 1e-6 || sink[c]) continue;
        const H = base[c] + d;
        let out = 0;
        const give = [0, 0, 0, 0];
        const to = [cx + 1 < nx ? c + 1 : -1, cx > 0 ? c - 1 : -1, cz + 1 < nz ? c + nx : -1, cz > 0 ? c - nx : -1];
        for (let e = 0; e < 4; e++) {
          const j = to[e];
          if (j < 0) {
            // (over the world's edge: it runs off if the edge is lower than the water)
            give[e] = 0;
            continue;
          }
          const Hj = sink[j] ? -Infinity : base[j] + depth[j];
          if (Hj >= H) continue;
          const g = Math.min(d, H - Hj) * k;
          give[e] = g;
          out += g;
        }
        if (out <= 0) continue;
        const s = out > d ? d / out : 1;
        next[c] -= out * s;
        for (let e = 0; e < 4; e++) if (give[e] > 0 && !sink[to[e]]) next[to[e]] += give[e] * s;
      }
    depth.set(next);
  }

  /** A step of the weather on it: rain in, soak and dry away, run together. */
  step(w, dt, weather = {}, rainRate = 0, field = null) {
    // (the scene's shape changed: again, at most every 2 s: a moving car changes it all the time)
    if (w.geomVersion !== this.seenGeom && (w.time ?? 0) - (this.laidT ?? -9) >= 2) {
      this.laidT = w.time ?? 0;
      this.seenGeom = w.geomVersion;
      this.layout(w);
    }
    this.acc += dt;
    if (this.acc < 1 / PUDDLE.hz) return;
    const t = this.acc;
    this.acc = 0;
    if (rainRate <= 0 && !field && this.total <= 0) return;
    const { depth, soak, catchRain, sink } = this;
    const rain = (rainRate / 3.6e6) * t; // m of water (rainRate: mm/h)
    // drying: ~0.1 mm/h on a grey still day, ~0.6 in sun and wind and warmth; not while it rains
    const T = weather.ambient ?? 15;
    const dry = rainRate > 0 || field ? 0 : ((0.1 + 0.4 * (weather.sunshine ?? 0.5) + 0.04 * (weather.windSpeed ?? 0)) * Math.max(0.2, (T + 5) / 25) * t) / 3.6e6;
    for (let c = 0; c < depth.length; c++) {
      if (sink[c]) {
        depth[c] = 0;
        continue;
      }
      let d = depth[c] + (field ? (field[c] / 3.6e6) * t : rain) * catchRain[c];
      // (soaking in: fast while the ground has room, then at its saturated rate; the room comes back slowly when dry)
      const room = this.store[c];
      let take = soak[c] * t * (room > 0 ? 3 : 1);
      if (take > d) take = d;
      this.store[c] = room > 0 ? Math.max(0, room - take) : d <= 0 && !rain ? Math.min(0.002, room + soak[c] * t * 0.05) : room;
      d -= take + dry;
      if (d > PUDDLE.hold && this.drain[c]) d = Math.max(PUDDLE.hold, d - this.drain[c] * t);
      depth[c] = d > 0 ? d : 0;
    }
    this.flow(t);
    let tot = 0;
    for (let c = 0; c < depth.length; c++) tot += depth[c];
    this.total = tot * this.h * this.h;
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
    w.puddles = new PuddleField(w, W.rainFallen ?? 0);
  }
  // (a zone's shower: the rain per column, sim/weatherZones.js)
  w.puddles.step(w, dt, W, rate * 3600, w.rainField && w.weatherZones?.length ? w.rainField : null);
}
