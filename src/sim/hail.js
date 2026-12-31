import { MATERIALS } from './materials.js';
import { F_FALLING, F_ANCHOR } from './world.js';
import { ballisticClass, hailstone, hailStrike } from './ballistics.js';
import { addDecal } from './wounds.js';
import { hurtAnimal } from './fear.js';
import { SPECIES } from '../files/creatures.js';
import { zoneWeight } from './weatherZones.js';
import { hailOnWindscreen, hailOnTempered, sideWindowOf } from './crashGlass.js';
import { carShapeOf } from './carShape.js';
import { weatherWind } from './wind.js';
import { emitSound } from '../ai/perception.js';
import { initCars } from './cars.js';

/**
 * Hail (PLAN3 phase BQ): ice falling from a thunderstorm's cell, by the weather's `hail` (mm/h of
 * water) and `hailSize` (the stones' diameter, mm), and the weather zones' own.
 *
 *  - Every stone falls at its terminal velocity and strikes with its energy (sim/ballistics.js
 *    hailstone: a 5 mm pellet 9 m/s and 0.002 J, a 45 mm golf ball 27 m/s and 16 J, a 10 cm one
 *    40 m/s and 385 J). What it does is the stuff's (hailStrike): a pellet only bounces and
 *    strips a few leaves; a golf ball breaks windows and roof tiles, dents a car, shreds the
 *    crowns and the crops, kills a crow; a tennis ball splits planks and hurts a man badly.
 *  - Statistical, not a body per stone: each tick (HAIL.tick s) the number of stones on the
 *    place is drawn (the flux × the area: stones/m²/s = rate / the stone's mass), and as many as
 *    matter are thrown at random columns (at most HAIL.samples; above that each sample stands for
 *    that many stones: its chances raised to the power, its cracks multiplied). Each falls down
 *    its column to the first thing in its way: a tree's crown (shredded, and half the stones go
 *    on through), a pane, a tile, a plank, a car's roof, the ground. Pellets too small to hurt
 *    anything (under 0.3 J) are not thrown at all: they only lie.
 *  - It lies: the hail's mass goes into the snow field (sim/snow.js) as a layer of ice pellets
 *    (650 kg/m³), white, on the ground and the roofs (not under the crowns' share it held), and
 *    melts by the snow's own heat balance (the air, the sun, the ground under it): on a summer
 *    afternoon a few centimetres are gone within the hour.
 *  - Cars (w.cars, by their footprint): dents (c.hailDents, c.dents in the car's frame), a
 *    windscreen crazed by a golf ball, shattered by a bigger one (sim/crashGlass.js).
 *  - People (w.enemies, you) under the open sky: struck (a stone's energy: a golf ball bruises, a
 *    tennis ball knocks a man down); over 20 mm they run for the nearest roof (e.hailShelter: the
 *    AI takes it as a place to flee to, ai/enemies.js) and stay under it while it lasts.
 *  - Animals: struck by their size (a bird in the air knocked down, a rabbit killed by large
 *    hail, a tiger only annoyed).
 *  - For the drawing and the sound: w.hailNow (the rate, size, stone), 'hailImpact' events (a few
 *    strikes a tick that did something, or a sample of the bounces: render/impactFx.js, audio/sound.js).
 *
 *   stepHail(sim, dt, D)    each step (sim/simulation.js)
 *   shelterAt(w, p)         whether p (a man's feet) is under a roof
 */
export const HAIL = {
  tick: 0.25, // s between the statistical draws
  samples: 400, // stones thrown at most a tick
  lying: 650, // kg/m³ of a layer of hail (packed spheres)
  minHurt: 0.3, // J: a stone below this does nothing but lie
  cover: 0.02, // m: hailstones this big (and over) send people under a roof
  events: 24, // 'hailImpact' events a tick at most
};

/** A Poisson draw (mean λ): exact for small λ, normal for large. */
function poisson(l, rand) {
  if (l <= 0) return 0;
  if (l > 30) return Math.max(0, Math.round(l + Math.sqrt(l) * gauss(rand)));
  const L = Math.exp(-l);
  let k = 0, p = 1;
  do {
    k++;
    p *= rand();
  } while (p > L);
  return k - 1;
}
const gauss = (rand) => Math.sqrt(-2 * Math.log(Math.max(1e-12, rand()))) * Math.cos(2 * Math.PI * rand());

/** The hail (mm/h) and the stones' size (m) at a column's middle: the world's with the zones over it. */
function hailHere(w, weather, x, z) {
  let r = weather.hail ?? 0, s = (weather.hailSize ?? 15) / 1000;
  for (const Z of w.weatherZones ?? []) {
    if (!(Z.params.hail >= 0) && !(Z.params.hailSize >= 0)) continue;
    const f = zoneWeight(Z, x, z);
    if (f <= 0) continue;
    if (Z.params.hail >= 0) r += (Z.params.hail - r) * f;
    if (Z.params.hailSize >= 0) s += (Z.params.hailSize / 1000 - s) * f;
  }
  return [Math.max(0, r), Math.max(0.002, s)];
}

/** Under a roof: something solid (not foliage) over a man's head at p (his feet), within 12 m. */
export function shelterAt(w, p) {
  const h = w.h;
  const cx = Math.floor(p[0] / h), cz = Math.floor(p[2] / h);
  if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return false;
  const y0 = Math.floor((p[1] + 1.9) / h);
  const y1 = Math.min(w.ny - 1, Math.floor((p[1] + 12) / h));
  for (let y = Math.max(0, y0); y <= y1; y++) {
    const m = w.mat[w.idx(cx, y, cz)];
    if (!m) continue;
    const n = MATERIALS[m].name;
    if (n === 'leaves' || n === 'needles' || n === 'twigs' || MATERIALS[m].fluidity >= 0.95) continue;
    return true;
  }
  return false;
}

/** The nearest place under a roof a man at p can stand (within r m), or null. */
function findShelter(w, p, r = 25) {
  const h = w.h;
  const step = Math.max(h, 0.5);
  let best = null, bd = Infinity;
  for (let dz = -r; dz <= r; dz += step)
    for (let dx = -r; dx <= r; dx += step) {
      const d = Math.hypot(dx, dz);
      if (d > r || d >= bd) continue;
      const x = p[0] + dx, z = p[2] + dz;
      const cx = Math.floor(x / h), cz = Math.floor(z / h);
      if (cx < 1 || cz < 1 || cx >= w.nx - 1 || cz >= w.nz - 1) continue;
      // his feet on a floor near his own level, room to stand, a roof over him
      const yf = Math.floor((p[1] + 0.05) / h);
      let floor = -1;
      for (let y = Math.min(w.ny - 1, yf + Math.ceil(0.6 / h)); y >= Math.max(0, yf - Math.ceil(1 / h)); y--) {
        if (w.mat[w.idx(cx, y, cz)]) {
          floor = y;
          break;
        }
      }
      if (floor < 0) continue;
      let room = true;
      for (let y = floor + 1; y <= Math.min(w.ny - 1, floor + Math.ceil(1.8 / h)); y++) if (w.mat[w.idx(cx, y, cz)]) room = false;
      if (!room) continue;
      const q = [x, (floor + 1) * h, z];
      if (!shelterAt(w, q)) continue;
      // (well under it, not at the eaves' edge: the roof all round him a metre out; else farther in counts more)
      const deep = [[0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]].filter(([ox, oz]) => shelterAt(w, [x + ox, q[1], z + oz])).length;
      if (deep < 4 && d + (4 - deep) * 2 >= bd) continue;
      best = q;
      bd = d + (4 - deep) * 2;
    }
  return best;
}

/** One step: the stones of this tick drawn and thrown; what lies is the snow step's (sim/snow.js). */
export function stepHail(sim, dt, D) {
  const w = sim.world;
  const weather = sim.weather ?? {};
  const zoned = (w.weatherZones ?? []).some((Z) => Z.params.hail >= 0);
  if (!(D.hailRate > 0) && !zoned) {
    if (w.hailNow || w.hailField) {
      w.hailField = null;
      w.hailNow = null;
      for (const e of w.enemies) e.hailShelter = null;
    }
    return;
  }
  const H = (w.hailState ??= { acc: 0, seen: 0, struck: 0, broke: 0, dents: 0, shred: 0, hurt: 0, ms: 0 });
  H.acc += dt;
  if (H.acc < HAIL.tick) return;
  const T = H.acc;
  H.acc = 0;
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const rand = () => sim.rand();
  const { nx, nz, h } = w;
  // the stones (the world's; a zone's stand in by sampling: the column's own rate decides)
  const [r0, s0] = [weather.hail ?? 0, (weather.hailSize ?? 15) / 1000];
  let rMax = r0, sMax = s0;
  if (zoned) for (const Z of w.weatherZones) if (Z.params.hail >= 0) (rMax = Math.max(rMax, Z.params.hail)), (sMax = Math.max(sMax, Z.params.hailSize >= 0 ? Z.params.hailSize / 1000 : s0));
  // (where the zones have their own: the hail per column, for what lies: sim/snow.js)
  if (zoned) {
    const F = w.hailField?.length === nx * nz ? w.hailField : new Float32Array(nx * nz);
    for (let cz = 0; cz < nz; cz++) for (let cx = 0; cx < nx; cx++) F[cx + nx * cz] = hailHere(w, weather, (cx + 0.5) * h, (cz + 0.5) * h)[0];
    w.hailField = F;
  } else w.hailField = null;
  const S = hailstone(sMax);
  w.hailNow = { rate: r0, size: s0, stone: hailstone(s0), max: rMax, time: w.time };
  if (!(rMax > 0)) return;
  const area = nx * nz * h * h;
  // stones a second on the whole place (at the most-hail rate: a column's own takes its share)
  const flux = rMax / 3600 / S.m; // stones /m²/s
  const thrown = S.E >= HAIL.minHurt ? poisson(flux * area * T, rand) : 0;
  const n = Math.min(thrown, HAIL.samples);
  const weight = n ? thrown / n : 0;
  let events = 0;
  const event = (p, M, R, E) => {
    if (events >= HAIL.events) return;
    events++;
    w.events.push({ type: 'hailImpact', pos: p, n: [0, 1, 0], dir: [0, -1, 0], material: M.name, cls: ballisticClass(M), outcome: R.outcome, energy: E, speed: S.v, size: S.D, fx: R.fx, time: w.time });
  };
  if (w.listDirty) w.rebuildLists();
  if (!w.cars) initCars(w);
  // (the stones' slant in the wind: m sideways a metre down, at their terminal speed)
  const wv = weatherWind(weather);
  const slant = [wv[0] / S.v, wv[2] / S.v];
  let changed = false;
  for (let k = 0; k < n; k++) {
    const x = rand() * nx * h, z = rand() * nz * h;
    const cx = Math.floor(x / h), cz = Math.floor(z / h);
    const c = cx + nx * cz;
    // this column's own hail (a zone's), and its stones' size
    let E = S.E, ok = true;
    if (zoned || rMax !== r0) {
      const [r, s] = hailHere(w, weather, x, z);
      ok = rand() < r / rMax;
      E = hailstone(s).E;
    }
    if (!ok || E < HAIL.minHurt) continue;
    // a car's roof in the way (cars are not the voxels: their own bodies)
    const car = carAt(w, x, z, null, slant);
    let y = w.colTop[c];
    if (car && (y < 0 || car.top > (y + 1) * h)) {
      hailOnCar(sim, car, x, z, E, weight, rand, event);
      continue;
    }
    while (y >= 0) {
      const i = w.idx(cx, y, cz);
      const m = w.mat[i];
      if (!m) {
        y--;
        continue;
      }
      const M = MATERIALS[m];
      if (M.fluidity >= 0.95) {
        if (rand() < 0.15) event([x, (y + 1) * h, z], M, hailStrike('water', 'water', E, rand), E);
        break;
      }
      // (a parked car is its voxels: the stone on its roof, its bonnet, its windscreen is the car's)
      if (w.carOwners?.has(w.owner[i])) {
        const cc = w.cars.find((q) => q.owner === w.owner[i]);
        const P = cc && carAt(w, x, z, cc, slant);
        if (P) {
          P.top = (y + 1) * h;
          hailOnCar(sim, P, x, z, E, weight, rand, event);
          break;
        }
      }
      const cls = ballisticClass(M);
      const R = hailStrike(cls, M.name, E, rand);
      const p = [x, (y + 1) * h, z];
      H.struck += weight;
      // (one sample for `weight` stones: the chance it does it at least once)
      const pw = weight > 1 && R.p < 1 ? 1 - (1 - R.p) ** weight : R.p;
      if (R.outcome === 'shred' || (R.outcome === 'bounce' && (M.name === 'leaves' || M.name === 'needles' || M.name === 'twigs' || M.name === 'grass') && rand() < pw)) {
        // the crown, the crop: a leaf voxel stripped; the stone goes on half the time
        if (!(w.flags[i] & F_ANCHOR)) {
          w.clearVoxel(i);
          H.shred++;
          changed = true;
          event(p, M, { ...R, outcome: 'shred' }, E);
        }
        if (rand() < 0.5) {
          y--;
          continue;
        }
        break;
      }
      if (M.name === 'grass' && y > 0 && w.mat[i - nx] === m) {
        // (a blade of tall grass it went past)
        y--;
        continue;
      }
      if (R.outcome === 'break' || (R.outcome === 'bounce' && HAIL_BREAKS.has(M.name) && weight > 1 && rand() < pw)) {
        if (!(w.flags[i] & F_ANCHOR)) {
          w.flags[i] |= F_FALLING;
          w.structureDirty = true;
          if (M.name === 'glass') sim.glassNoise?.(i);
          H.broke++;
          changed = true;
          event(p, M, { ...R, outcome: 'break' }, E);
          emitSound(w, { pos: p, loudness_dB: 85, kind: 'impact' });
        }
      } else if (R.outcome === 'crack') {
        if (!(w.flags[i] & F_ANCHOR)) {
          w.crack[i] += R.crack * weight;
          // (the crack drawn on the tile: a dark star where it struck, on the roof's slope)
          if (w.crack[i] < 1 && rand() < 0.6) addDecal(w, p, faceUp(w, cx, y, cz), 0.03 + 0.5 * S.D, 'crack', [0.12, 0.08, 0.07]);
          if (w.crack[i] >= 1) {
            w.flags[i] |= F_FALLING;
            w.structureDirty = true;
            H.broke++;
            changed = true;
          }
          event(p, M, R, E);
        }
      } else if (R.outcome === 'dent') {
        H.dents += weight;
        if (rand() < 0.3) addDecal(w, p, [0, 1, 0], 0.01 + 0.15 * S.D, 'chip', [0.62, 0.62, 0.64]);
        event(p, M, R, E);
      } else {
        // (a pane it did not break: a starred chip in the glass, its rays catching the light)
        if (M.name === 'glass' && E > 1.5 && rand() < Math.min(0.5, E / 20)) addDecal(w, p, faceUp(w, cx, y, cz), 0.006 + 0.25 * S.D, 'crack', [0.86, 0.9, 0.93]);
        if (rand() < 0.08) event(p, M, R, E);
      }
      break;
    }
  }
  if (changed) w.listDirty = true;
  // cars, people and animals: by their own exposed areas (not the columns)
  if (S.E >= HAIL.minHurt) {
    hailOnPeople(sim, w, weather, T, rand);
    hailOnAnimals(sim, w, weather, T, rand);
  } else for (const e of w.enemies) e.hailShelter = null;
  H.ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
  H.thrown = thrown;
  H.samples = n;
}

/** The upward face's normal at the column's top voxel (y): from its neighbours' tops (a roof's slope). */
function faceUp(w, cx, y, cz) {
  const top = (x, z) => (x < 0 || z < 0 || x >= w.nx || z >= w.nz ? y : Math.abs(w.colTop[x + w.nx * z] - y) <= 2 ? w.colTop[x + w.nx * z] : y);
  const gx = (top(cx + 1, cz) - top(cx - 1, cz)) / 2, gz = (top(cx, cz + 1) - top(cx, cz - 1)) / 2;
  const L = Math.hypot(gx, 1, gz);
  return [-gx / L, 1 / L, -gz / L];
}

const HAIL_BREAKS = new Set(['glass', 'tiles', 'ceramic', 'ceilingTile']);

/** The car whose footprint (x, z) is in, its roof's height: { c, top } or null. */
function carAt(w, x, z, only = null, slant = null) {
  for (const c of w.cars ?? []) {
    if (c.dead || c.removed || (only && c !== only)) continue;
    // (parked: its voxels are where it is; on the move its body is: by its footprint)
    if (!only && !c.body) continue;
    const S = c.spec ?? {};
    const L = S.L ?? 4.5, W = S.W ?? 1.9;
    const dx = x - c.x, dz = z - c.z;
    const yaw = c.yaw ?? 0;
    // (the car's frame as sim/carPhysics.js carRot has it: x along it, z across; it had the yaw's
    // sine the other way, the footprint mirrored for a car turned)
    const u = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    const v = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    if (Math.abs(u) > L / 2 || Math.abs(v) > W / 2) continue;
    // (the wind's slant in its frame: u along it, v across)
    const drift = slant ? [slant[0] * Math.cos(yaw) - slant[1] * Math.sin(yaw), slant[0] * Math.sin(yaw) + slant[1] * Math.cos(yaw)] : null;
    return { c, top: (c.y ?? 0) + (S.H ?? 1.45), u, v, drift };
  }
  return null;
}

/** A stone (standing for `weight`) on a car: its windscreen or its skin. */
function hailOnCar(sim, car, x, z, E, weight, rand, event) {
  const { c, u, v } = car;
  const w = sim.world;
  const S = c.spec ?? {};
  const L = S.L ?? 4.5;
  const p = [x, car.top, z];
  const M = MATERIALS.find((q) => q.name === 'steel');
  // the windscreen: the band of the roof's plan from its foot forward (~1/5 of its length)
  const ws = u > 0.08 * L && u < 0.3 * L;
  // driven by the wind, a stone that came down outside the roof's edge strikes the side on its way
  // (its fall leans by the wind over its terminal speed): a side window where it meets it there
  const SH = carShapeOf(c);
  const dr = car.drift;
  if (dr && Math.abs(dr[1]) > 1e-3) {
    const H = car.top - (c.y ?? 0);
    const vTop = v - dr[1] * H;
    if (Math.abs(vTop) > (S.W ?? 1.9) / 2 && Math.sign(vTop) !== Math.sign(dr[1])) {
      // (the height it meets the side at)
      const y = (v - Math.sign(vTop) * ((S.W ?? 1.9) / 2)) / dr[1];
      const side = Math.sign(vTop) < 0 ? 'L' : 'R';
      for (const row of ['F', 'R']) {
        const P = sideWindowOf(c, row + side);
        if (u > P.x0 && u < P.x1 && y > P.y0 && y < P.y1) {
          const R = hailOnTempered(sim, c, row + side, E * Math.max(1, Math.min(4, weight ** 0.25)), rand);
          if (R) event(p, MATERIALS.find((q) => q.name === 'glass'), { outcome: 'break', fx: { shards: 14 } }, E);
          return;
        }
      }
    }
  }
  // the rear window: the band of the roof's plan from its top back to its foot
  const rw = SH.rear && u < SH.rear.top[0] && u > SH.rear.foot[0];
  if (rw && E >= 5) {
    const R = hailOnTempered(sim, c, 'rear', E * Math.max(1, Math.min(4, weight ** 0.25)), rand);
    if (R) {
      event(p, MATERIALS.find((q) => q.name === 'glass'), { outcome: 'break', fx: { shards: 14 } }, E);
      return;
    }
  }
  if (ws && E >= 5) {
    const R = hailOnWindscreen(sim, c, E * Math.max(1, Math.min(4, weight ** 0.25)), v, rand);
    if (R) event(p, MATERIALS.find((q) => q.name === 'glass'), { outcome: R, fx: { shards: R === 'shattered' ? 14 : 6 } }, E);
    return;
  }
  const R = hailStrike('steel', 'steel', E, rand);
  if (R.outcome === 'dent') {
    c.hailDents = (c.hailDents ?? 0) + weight;
    const list = Array.isArray(c.dents) ? c.dents : (c.dents = []);
    // (where it struck: the roof, the bonnet or the boot lid, its height over the car's foot; drawn: render/hailDents.js)
    if (list.length < 300) list.push({ at: [u, car.top - (c.y ?? 0), v], r: 0.01 + 0.2 * Math.cbrt(E / 1000), depth: Math.min(0.02, 0.0015 * Math.sqrt(E)), t: w.time });
    c.dentVer = (c.dentVer ?? 0) + 1;
    w.hailState.dents += weight;
    event(p, M, R, E);
  } else if (rand() < 0.1) event(p, M, R, E);
}

/** People under the open sky: struck; over HAIL.cover, sent under the nearest roof. */
function hailOnPeople(sim, w, weather, T, rand) {
  const H = w.hailState;
  const list = w.enemies.filter((e) => !e.dead);
  const pl = sim.ai?.player;
  for (const e of list) {
    const [r, s] = hailHere(w, weather, e.p[0], e.p[2]);
    const st = hailstone(s);
    const under = shelterAt(w, e.p);
    if (r <= 0 || st.E < HAIL.minHurt) {
      e.hailShelter = null;
      continue;
    }
    if (s >= HAIL.cover) {
      // to a roof (kept while it lasts; standing still there once under it)
      if (under) e.hailShelter = e.p.slice();
      else if (!e.hailShelter || (e.hailShelterT ?? -1e9) < w.time - 4) {
        e.hailShelter = findShelter(w, e.p) ?? e.hailShelter ?? null;
        e.hailShelterT = w.time;
      }
    }
    if (under) continue;
    // his head and shoulders from above (~0.15 m²); a helmet takes the head's share
    const hits = poisson((r / 3600 / st.m) * 0.15 * T, rand);
    for (let k = 0; k < hits; k++) {
      const dmg = 0.25 * st.E * (e.helmet && !e.helmetOff ? 0.4 : 1);
      sim.ai?.damage?.(e, dmg);
      e.lastHitT = w.time;
      H.hurt++;
      if (st.E > 8) w.events.push({ type: 'hailHurt', pos: [e.p[0], e.p[1] + 1.7, e.p[2]], time: w.time, energy: st.E });
    }
  }
  // you
  if (pl?.p && !shelterAt(w, pl.p)) {
    const [r, s] = hailHere(w, weather, pl.p[0], pl.p[2]);
    const st = hailstone(s);
    if (r > 0 && st.E >= 2) {
      const hits = poisson((r / 3600 / st.m) * 0.15 * T, rand);
      for (let k = 0; k < hits; k++) w.playerHits?.push({ zone: rand() < 0.6 ? 'head' : 'torso', time: w.time, from: [pl.p[0], pl.p[1] + 10, pl.p[2]], weapon: 'hail', dmgK: st.E });
    }
  }
}

/** Animals: their back's area from above by their size; a bird in the air knocked down. */
function hailOnAnimals(sim, w, weather, T, rand) {
  for (const a of w.animals ?? []) {
    if (a.dead) continue;
    const [r, s] = hailHere(w, weather, a.p[0], a.p[2]);
    const st = hailstone(s);
    if (r <= 0 || st.E < HAIL.minHurt) continue;
    if (shelterAt(w, [a.p[0], a.p[1] - 1.5, a.p[2]])) continue;
    const kg = a.kg ?? SPECIES[a.species]?.kg ?? 5;
    const A = 0.01 + 0.04 * Math.cbrt(kg) ** 2;
    const hits = poisson((r / 3600 / st.m) * A * T, rand);
    for (let k = 0; k < hits; k++) hurtAnimal(w, a, 0.6 * st.E, [a.p[0], a.p[1] + 10, a.p[2]]);
    if (a.dead) {
      // (a bird struck in the air falls)
      const h = w.h;
      const cx = Math.floor(a.p[0] / h), cz = Math.floor(a.p[2] / h);
      const top = cx >= 0 && cz >= 0 && cx < w.nx && cz < w.nz ? w.colTop[cx + w.nx * cz] : -1;
      if (top >= 0 && a.p[1] > (top + 1) * h) a.p[1] = (top + 1) * h;
      w.events.push({ type: 'hailHurt', pos: a.p.slice(), time: w.time, energy: st.E, name: a.species });
    }
  }
}
