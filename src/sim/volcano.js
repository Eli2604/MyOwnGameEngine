import { MAT } from './materials.js';
import { explode } from './explosions.js';
import { tuned } from '../rig/rigTuning.js';
import { rigOf } from '../rig/rigFiles.js';
import { rigRoutine, stepRoutine } from '../rig/rigRoutines.js';

/**
 * Volcanoes (library/models/volcano.json): asleep until a dragon comes within its trigger
 * distance of the crater (world.dragons, whatever moves them). Then it erupts:
 *
 *  - a blast in the crater (heard far off; it clears the crust, rocks fly);
 *  - lava wells up in the vent at `lavaRate` m³/s: molten basalt at ~1200 °C,
 *    which fills the crater, runs over the rim and down the slopes as a liquid,
 *    sets grass, trees and houses alight, and sets into dark rock as it cools;
 *  - lava bombs: glowing lumps thrown out of the crater that land around it;
 *  - an ash and gas column over the crater (heat and dark smoke).
 *
 * After `duration` seconds it dies down: no more lava, the column fades.
 *
 * Lava that runs into the sea is quenched: it sets into rock in seconds and the sea
 * boils off it in clouds of steam ("laze"). Lava that runs into a river, a canal or a pond
 * (water voxels) boils it where they touch: the water heats to boiling and goes up as steam,
 * the lava sets into rock against it; a small pond can boil dry, a big one stops the flow.
 *
 * What wakes it and its numbers are its rig file's (public/examples/rigs/volcano.rig.json; PLAN3 HH, FEAT-206 WP-4):
 * its routine a near event (a dragon on the move within "$trigger", the placed one's trigger distance) that starts
 * its 'erupt' act; its lava's heat, its blast, column, bombs and roar its tuning (live).
 */
export const VOLCANO = tuned('volcano#volcano');
/** Its routine: its rig file's events. */
const KIND_EVENTS = rigOf('volcano', 'volcano').events ?? [];
/** (each volcano's routine: kept off the world's data, which is saved and sent as it is) */
const ROUTINES = new WeakMap();
/** What a near event's kind is in the world ('dragon': w.dragons). */
const KIND_LIST = { dragon: 'dragons' };

/**
 * Is something of a kind within r m of the crater (across)? With `moving`: only one on the move (it has to pass
 * by, not lie asleep next to it): each one's place kept from the step before.
 */
function nearCrater(w, v, kind, r, dt, moving) {
  let any = false;
  for (const d of w[KIND_LIST[kind] ?? `${kind}s`] ?? []) {
    if (!d?.p || d.dead) continue;
    const last = (v.seen ??= new Map()).get(d);
    v.seen.set(d, d.p.slice());
    if (moving && !(last && Math.hypot(d.p[0] - last[0], d.p[2] - last[2]) > 0.2 * dt)) continue;
    if (Math.hypot(d.p[0] - v.crater[0], d.p[2] - v.crater[2]) < r) any = true;
  }
  return any;
}

export function stepVolcanoes(sim, dt) {
  const w = sim.world;
  for (const v of w.volcanoes ?? []) {
    if (v.state === 'dormant') {
      let R = ROUTINES.get(v);
      if (!R) {
        R = rigRoutine(KIND_EVENTS, { self: v, ctx: { trigger: v.trigger }, host: { sim: () => sim, act: (a) => a.id === 'erupt' && erupt(sim, v) } });
        ROUTINES.set(v, R);
      }
      stepRoutine(R, dt, { near: (kind, r, e) => nearCrater(w, v, kind, r, dt, !!e?.when?.moving) });
      continue;
    }
    if (v.state === 'erupting' || v.state === 'spent') quench(sim, v, dt);
    if (v.state !== 'erupting') continue;
    v.t += dt;
    if (v.t > v.duration) {
      v.state = 'spent';
      v.column.on = false;
      w.events.push({ type: 'eruptionEnd', pos: v.crater.slice(), time: w.time, name: 'the volcano' });
      continue;
    }
    // lava: welling up in the vent, as many voxels as the rate gives
    const vox = w.h ** 3;
    v.acc += (v.lavaRate * dt * (v.t < 8 ? 0.4 + v.t / 13 : 1)) / vox; // it builds up in the first seconds
    while (v.acc >= 1) {
      v.acc -= 1;
      if (!placeLava(sim, v)) {
        v.acc = 0;
        break;
      }
    }
    // lava bombs: a few glowing lumps a second
    v.bombAcc += dt * VOLCANO.bombs;
    while (v.bombAcc >= 1) {
      v.bombAcc -= 1;
      const a = sim.rand() * Math.PI * 2;
      const up = 8 + sim.rand() * 9;
      const out = 2 + sim.rand() * 5;
      w.debris.push({
        p: [v.crater[0], v.rim + 0.3, v.crater[2]],
        v: [Math.cos(a) * out, up, Math.sin(a) * out],
        mat: MAT.basalt, temp: VOLCANO.lavaT, skin: VOLCANO.lavaT, fuel: 1, moist: 0, melt: 1, char: 0, flags: 0, dens: 1, owner: -1,
        tint: [60, 30, 20], age: 0,
        silent: true, // heard as part of the eruption's roar (below), not one by one
      });
    }
    // its roar: one loud noise from the crater every two seconds (guards far off hear it)
    v.roarAcc = (v.roarAcc ?? 0) + dt;
    if (v.roarAcc >= VOLCANO.roarEvery) {
      v.roarAcc = 0;
      w.noises.push({ p: v.crater.slice(), loud: VOLCANO.roarLoud, time: w.time, kind: 'eruption' });
    }
    // the column: strongest in the first minute
    v.column.power = VOLCANO.column * (v.t < 60 ? 1 : Math.max(0.2, 1 - (v.t - 60) / (v.duration - 60)));
  }
}

/** It erupts: a blast in the crater, the lava starts, the ash column rises. */
export function erupt(sim, v) {
  const w = sim.world;
  if (v.state !== 'dormant') return;
  v.state = 'erupting';
  v.t = 0;
  v.acc = 0;
  v.bombAcc = 0;
  explode(sim, [v.crater[0], v.crater[1] + 0.5, v.crater[2]], VOLCANO.blast, { name: 'eruption', flash: false });
  w.noises.push({ p: v.crater.slice(), loud: VOLCANO.blastLoud, time: w.time, kind: 'explosion' });
  w.events.push({ type: 'eruption', pos: v.crater.slice(), time: w.time, name: 'the volcano' });
  // the ash and gas column over the crater
  v.column = { pos: [v.crater[0], v.rim, v.crater[2]], power: VOLCANO.column, radius: v.craterRadius * 0.8, height: 6, on: true, label: 'eruption', smokeYield: 0.08, owner: -1 };
  w.heaters.push(v.column);
}

/** One voxel of lava, in the lowest free cell of the vent / crater (it rises as it fills). */
function placeLava(sim, v) {
  const w = sim.world;
  const { h, nx, ny, nz, mat } = w;
  const cx = Math.floor(v.crater[0] / h);
  const cz = Math.floor(v.crater[2] / h);
  const r = Math.max(1, Math.round(v.craterRadius / h));
  const y0 = Math.max(0, Math.floor(v.crater[1] / h) - 2);
  for (let y = y0; y < ny; y++)
    for (let k = 0; k < 12; k++) {
      // a random cell of this layer of the vent, nearer the middle first
      const rr = Math.min(r, 1 + Math.floor(k / 3));
      const x = cx + Math.round((sim.rand() - 0.5) * 2 * rr);
      const z = cz + Math.round((sim.rand() - 0.5) * 2 * rr);
      if (x < 0 || z < 0 || x >= nx || z >= nz) continue;
      const i = x + nx * (y + ny * z);
      if (mat[i]) continue;
      w.setVoxel(i, MAT.basalt, { temp: VOLCANO.lavaT, color: [0.25, 0.12, 0.08], variation: 0.05 });
      return true;
    }
  return false;
}

/**
 * Lava in the sea: below the sea surface the water takes its heat far faster than
 * air (boiling on it), so it sets within seconds; the heat goes into steam that
 * rises from the sea surface over it. Checked twice a second, for hot basalt only.
 */
function quench(sim, v, dt) {
  const w = sim.world;
  v.qAcc = (v.qAcc ?? 0) + dt;
  if (v.qAcc < 0.5) return;
  const step = v.qAcc;
  v.qAcc = 0;
  quenchInWater(sim, v, step);
  if (!w.sea) return;
  const { h, nx, ny, mat, temp } = w;
  const level = w.sea.level;
  const yTop = Math.floor(level / h);
  const C = MATERIAL_C * h ** 3; // J/K of a voxel of basalt
  let hot = 0;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (mat[i] !== MAT.basalt || temp[i] < 150) continue;
    const x = i % nx;
    const y = Math.floor(i / nx) % ny;
    if (y > yTop) continue;
    const z = Math.floor(i / (nx * ny));
    hot++;
    // film boiling: ~150 K/s at first, slowing as it cools
    const dT = Math.min(temp[i] - 100, (40 + 0.1 * temp[i]) * step);
    temp[i] -= dT;
    w.skin[i] = Math.min(w.skin[i], temp[i]);
    // the steam: about a third of that heat boils water off (the rest warms the sea)
    const a = w.airIndexOfVoxel(x, Math.min(ny - 1, yTop + 1), z);
    if (a >= 0) w.steam[a] += (dT * C * 0.33) / 2.6e6;
  }
  if (hot && !v.lazeSaid) {
    v.lazeSaid = true;
    w.events.push({ type: 'laze', pos: v.crater.slice(), time: w.time, name: 'the lava' });
  }
}
const MATERIAL_C = 2900 * 840; // basalt: density · specific heat

/**
 * Lava against water voxels (a river, a canal, a pond): boiling on contact takes its heat
 * far faster than the water could conduct it (~1 MW/m² of contact while it is red hot, three
 * times that while it is molten and shatters, less as it cools): the lava sets into rock, the water heats to boiling and boils off as
 * steam over it (a water voxel boiled away is gone).
 */
export function quenchInWater(sim, v, step) {
  const w = sim.world;
  const { h, nx, ny, nz, mat, temp, fuel, solids } = w;
  const water = MAT.water;
  const C = MATERIAL_C * h ** 3; // J/K of a voxel of basalt
  const Mw = 1000 * h ** 3; // kg of a water voxel
  const A = h * h;
  const nxy = nx * ny;
  const gone = [];
  let hit = 0;
  for (let k = 0; k < w.solidCount; k++) {
    const i = solids[k];
    if (mat[i] !== MAT.basalt || temp[i] < 150) continue;
    const x = i % nx;
    const y = Math.floor(i / nx) % ny;
    const z = Math.floor(i / nxy);
    const nb = [x > 0 ? i - 1 : -1, x + 1 < nx ? i + 1 : -1, y > 0 ? i - nx : -1, y + 1 < ny ? i + nx : -1, z > 0 ? i - nxy : -1, z + 1 < nz ? i + nxy : -1];
    for (const j of nb) {
      if (j < 0 || mat[j] !== water || fuel[j] <= 0) continue;
      hit++;
      // boiling on contact, ~1 MW/m² while red hot (weaker below ~400 °C); molten lava
      // shatters as it is quenched (fresh hot surface): three times that while it is liquid
      const q = 1e6 * Math.min(1, (temp[i] - 100) / 400) * (temp[i] > 1000 ? 3 : 1) * A; // W
      let E = Math.min(q * step, (temp[i] - 100) * C);
      if (E <= 0) break;
      temp[i] -= E / C;
      // its face to the water sets at once: a dark crust (the glow goes out), red hot inside
      w.skin[i] = Math.min(w.skin[i], 100 + (temp[i] - 100) * 0.25);
      // the water: up to boiling, then boiled off
      const m = fuel[j] * Mw;
      const warm = Math.min(E, Math.max(0, 100 - temp[j]) * m * 4186);
      temp[j] += warm / (m * 4186);
      E -= warm;
      if (E > 0) {
        const ev = Math.min(m, E / 2.26e6);
        fuel[j] -= ev / Mw;
        w.steam[w.faceAir[j] >= 0 ? w.faceAir[j] : w.airIndexOfVoxel(j % nx, Math.min(ny - 1, (Math.floor(j / nx) % ny) + 1), Math.floor(j / nxy))] += ev;
        if (fuel[j] < 0.05) gone.push(j);
      }
    }
  }
  for (const j of gone) if (mat[j] === water) w.clearVoxel(j);
  if (hit && !v.boilSaid) {
    v.boilSaid = true;
    w.events.push({ type: 'laze', pos: v.crater.slice(), time: w.time, name: 'the lava in the water' });
  }
}
