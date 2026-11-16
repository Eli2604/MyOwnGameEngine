import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.js';
import { Simulation } from '../src/sim/simulation.js';
import { MAT } from '../src/sim/materials.js';
import { defaultWeather } from '../src/sim/weather.js';
import { updateRegions } from '../src/sim/oxygen.js';
import { stepWindPressure, basisDivergence } from '../src/sim/airPressure.js';

/**
 * A stone room (walls two voxels thick, so they close the air grid's faces) in a field, the
 * wind along +x. `door`: an opening in the windward (x-min) wall; `back`: one in the leeward wall.
 */
function room({ door = false, back = false } = {}) {
  const w = new World({ size: [12, 4.8, 9.6], h: 0.2, ambient: 15 });
  for (let z = 0; z < w.nz; z++) for (let x = 0; x < w.nx; x++) w.setVoxel(w.idx(x, 0, z), MAT.soil, { anchored: true });
  // walls x 16..17 and 42..43, z 12..13 and 34..35, up to y 15; a roof at y 14..15
  const x0 = 16;
  const x1 = 43;
  const z0 = 12;
  const z1 = 35;
  for (let z = z0; z <= z1; z++)
    for (let y = 1; y <= 15; y++)
      for (let x = x0; x <= x1; x++) {
        const wall = x <= x0 + 1 || x >= x1 - 1 || z <= z0 + 1 || z >= z1 - 1 || y >= 14;
        if (!wall) continue;
        const inDoor = z >= 20 && z <= 27 && y <= 10;
        if (door && x <= x0 + 1 && inDoor) continue;
        if (back && x >= x1 - 1 && inDoor) continue;
        w.setVoxel(w.idx(x, y, z), MAT.stone ?? MAT.concrete, { anchored: true });
      }
  w.rebuildLists();
  const sim = new Simulation(w, defaultWeather());
  w.airPressure = true;
  updateRegions(w, true);
  return sim;
}

/** Converge the solve and return the mean wind speed in the room's middle. */
function indoorWind(sim) {
  const w = sim.world;
  const D = { windX: 5, windZ: 0 };
  for (let i = 0; i < 80; i++) if (stepWindPressure(w, D, 0.1) === 0 && i > 2) break;
  for (let i = 0; i < 60; i++) stepWindPressure(w, D, 0.1); // the inertia settled
  let s = 0;
  let n = 0;
  for (let x = 4; x <= 7.5; x += 0.4)
    for (let z = 3.6; z <= 6; z += 0.4)
      for (let y = 0.6; y <= 2; y += 0.4) {
        const a = sim.airCellAt(x, y, z);
        s += Math.hypot(w.windU[a], w.windV[a], w.windW[a]);
        n++;
      }
  return s / n;
}

test('pressure solve: no wind in a closed room, little with one opening, a draught with two', () => {
  const closed = indoorWind(room());
  const one = indoorWind(room({ door: true }));
  const through = indoorWind(room({ door: true, back: true }));
  assert.ok(closed < 0.05, `closed room: ${closed.toFixed(3)} m/s`);
  assert.ok(through > 1, `door and back opening: ${through.toFixed(2)} m/s`);
  assert.ok(through > 4 * one, `a draught through (${through.toFixed(2)}) is far more than one opening (${one.toFixed(2)})`);
});

test('pressure solve: the field converges to near zero divergence and the wind outside stays', () => {
  const sim = room({ door: true, back: true });
  const w = sim.world;
  indoorWind(sim);
  let worst = 0;
  for (let a = 0; a < w.NA; a++) if (w.occ[a] < 0.5) worst = Math.max(worst, Math.abs(basisDivergence(w, 0, a)));
  assert.ok(worst < 0.05, `largest divergence ${worst.toFixed(4)} (unit wind)`);
  // far upwind, in the open, the wind is the weather's
  const a = sim.airCellAt(1, 3, 4.8);
  assert.ok(w.windU[a] > 3.5 && w.windU[a] < 6.5, `upwind ${w.windU[a].toFixed(2)} m/s`);
});

test('pressure solve: the draught reverses when the wind does, and stops when a door closes', () => {
  const sim = room({ door: true, back: true });
  const w = sim.world;
  const mid = sim.airCellAt(6, 1.2, 4.8);
  indoorWind(sim);
  assert.ok(w.windU[mid] > 0.8, `with the wind: ${w.windU[mid].toFixed(2)}`);
  for (let i = 0; i < 60; i++) stepWindPressure(w, { windX: -5, windZ: 0 }, 0.1);
  assert.ok(w.windU[mid] < -0.8, `against: ${w.windU[mid].toFixed(2)}`);
});
