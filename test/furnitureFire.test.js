import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { defaultWeather } from '../src/sim/weather.js';
import { igniteFurniture, pointSourceFlux, flameHeight } from '../src/sim/furniture.js';
import { MAT } from '../src/sim/materials.js';

/**
 * The furniture's fire spreading from piece to piece (sim/furniture.js): by the flames'
 * radiation onto each piece, the hot layer under the ceiling and the hot gas round it; piloted
 * ignition at the material's ignition temperature; the furniture's heat release in sim.stats.hrr.
 */


test('the radiation of a flame as a point source: χr·Q / (4π r²)', () => {
  // 1 MW, 30 % radiated, at 1.5 m: 0.3 MW over a sphere of 1.5 m, 10.6 kW/m²
  const q = pointSourceFlux(1e6, 1.5);
  assert.ok(Math.abs(q - (0.3e6 / (4 * Math.PI * 2.25))) < 1, `${(q / 1e3).toFixed(1)} kW/m²`);
  assert.ok(q > 9e3 && q < 30e3, `1 MW at 1.5 m: ${(q / 1e3).toFixed(1)} kW/m² (wood and fabric catch from ~10–20)`);
  // at 1 m 24 kW/m², at 3 m 2.7 (it falls off with the square)
  assert.ok(Math.abs(pointSourceFlux(1e6, 1) / pointSourceFlux(1e6, 2) - 4) < 1e-9);
  // nearer than its own size a flame is not a point: no more than at 0.6 m
  assert.equal(pointSourceFlux(1e6, 0.1), pointSourceFlux(1e6, 0.6));
  // a 1.2 MW sofa's flame (Heskestad) reaches a living room's ceiling
  const L = flameHeight(1.2e6, 1.6);
  assert.ok(L > 2 && L < 3.5, `its flame ${L.toFixed(1)} m tall`);
});

/**
 * A living room (4.7 × 4 m, 2.5 m high, concrete; a door out of it) with a sofa, a coffee table
 * in front of it, an armchair at its front corner (1.5 m centre to centre), and through a door in
 * its side wall a second room with a wooden chair 4.2 m from the sofa.
 */
function livingRoom() {
  const piece = (kind, x, z, rotation = 0, params = {}) => ({ type: 'furniturePiece', params: { kind, ...params }, x, z, y: 'auto', rotation });
  const sim = createSimulation({
    world: { size: [8.4, 3.2, 4.8], h: 0.1, ground: 'concrete' },
    weather: { ...defaultWeather(), windSpeed: 0, ambient: 18 },
    noFire: true,
    objects: [piece('sofa', 2.2, 1.0, 0, { width: 2.0 }), piece('coffeeTable', 1.5, 2.0), piece('armchair', 3.3, 2.1, (-3 * Math.PI) / 4), piece('chair', 6.4, 1.0)],
  });
  const w = sim.world;
  let fy = 0;
  while (w.mat[w.idx(5, fy, 5)]) fy++;
  const top = fy + 25;
  for (let z = 0; z < w.nz; z++)
    for (let y = fy; y <= top; y++)
      for (let x = 0; x < w.nx; x++) {
        const X = x * w.h, Z = z * w.h;
        const out = z >= w.nz - 3 && X > 0.6 && X < 1.5 && y < fy + 21; // (the door out)
        const shell = (x <= 2 || x >= w.nx - 3 || z <= 2 || z >= w.nz - 3 || y === top) && !out;
        const wall = x >= 50 && x <= 51 && !(Z > 3.3 && Z < 4.2 && y < fy + 21); // (and its door through to the next room)
        if (shell || wall) w.setVoxel(w.idx(x, y, z), MAT.concrete, { anchored: true });
      }
  w.listDirty = true;
  w.derivedDirty = true;
  return { sim, floor: fy * w.h };
}

test('a burning sofa sets the armchair and the coffee table by it alight, a hot layer forms under the ceiling, the next room\'s chair does not catch; its heat release is the scene\'s', () => {
  const { sim, floor } = livingRoom();
  const w = sim.world;
  const [sofa, table, arm, chair] = w.furniture;
  assert.ok(Math.hypot(arm.body.pos[0] - sofa.body.pos[0], arm.body.pos[2] - sofa.body.pos[2]) < 1.6);
  assert.ok(Math.hypot(chair.body.pos[0] - sofa.body.pos[0], chair.body.pos[2] - sofa.body.pos[2]) > 4);
  assert.ok(igniteFurniture(sim, sofa.seats[1].p, 0.25) > 0);
  // the hot layer: the room's air from 1.9 m over its floor to its ceiling
  const layer = () => {
    let s = 0, n = 0;
    for (let a = 0; a < w.NA; a++) {
      const x = ((a % w.anx) + 0.5) * w.ah, y = ((Math.floor(a / w.anx) % w.any) + 0.5) * w.ah, z = (Math.floor(a / (w.anx * w.any)) + 0.5) * w.ah;
      if (x < 0.4 || x > 4.9 || z < 0.4 || z > 4.4 || y < floor + 1.9 || y > floor + 2.45 || w.occ[a] > 0.5) continue;
      s += w.airT[a];
      n++;
    }
    return s / n;
  };
  let peak = 0, hot = 0, flux = 0, hrrSeen = 0, regions = 0, burningSteps = 0, rT = w.regionT, last = 0;
  while (w.time < 120) {
    sim.step(sim.dt);
    peak = Math.max(peak, w.furnitureStats.hrr);
    if (!arm.burning) flux = Math.max(flux, arm.qr ?? 0);
    // (what the HUD shows: the scene's heat release, the furniture's in it: as it was when the air
    // last stepped, at the start of this step)
    if (w.time > 10 && w.time < 25) hrrSeen = Math.max(hrrSeen, Math.abs(sim.stats.hrr - last) / Math.max(1, last));
    last = w.furnitureStats.hrr;
    if (w.furnitureStats.burning > 0) {
      burningSteps++;
      if (w.regionT !== rT) regions++;
    }
    rT = w.regionT;
    if (w.time > 60) hot = Math.max(hot, layer());
  }
  const t = (P) => (P.ignitedAt == null ? 'not' : `${P.ignitedAt.toFixed(0)} s`);
  console.log(`  sofa lit: peak ${(peak / 1e6).toFixed(2)} MW; the armchair caught at ${t(arm)} (up to ${(flux / 1e3).toFixed(1)} kW/m² on it before), the coffee table at ${t(table)}, the next room's chair ${t(chair)} (${chair.maxT.toFixed(0)} °C); the layer under the ceiling up to ${hot.toFixed(0)} °C`);
  assert.ok(arm.ignitedAt != null && arm.ignitedAt < 120, `the armchair caught: ${t(arm)}`);
  assert.ok(table.ignitedAt != null && table.ignitedAt < 120, `the coffee table caught: ${t(table)}`);
  assert.ok(flux > 8e3 && flux < 60e3, `${(flux / 1e3).toFixed(1)} kW/m² on the armchair before it caught`);
  assert.ok(hot > 300, `the hot layer ${hot.toFixed(0)} °C`);
  assert.equal(chair.ignitedAt, undefined, 'the chair in the next room did not catch');
  assert.ok(chair.maxT < 80, `the next room's chair ${chair.maxT.toFixed(0)} °C`);
  assert.ok(peak > 1e6 && peak < 8e6, `peak ${(peak / 1e6).toFixed(2)} MW`);
  assert.ok(hrrSeen < 0.05, `sim.stats.hrr is the furniture's (off by ${(hrrSeen * 100).toFixed(1)} %)`);
  assert.ok(sim.stats.hrr > 0);
  assert.ok(regions >= burningSteps - 2, `the oxygen regions updated ${regions} of ${burningSteps} steps while it burned`);
});
