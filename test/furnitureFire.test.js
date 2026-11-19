import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { defaultWeather } from '../src/sim/weather.js';
import { igniteFurniture, pointSourceFlux, flameHeight } from '../src/sim/furniture.js';

/**
 * The furniture's fire spreading from piece to piece (sim/furniture.js): by the flames'
 * radiation onto each piece, the hot layer under the ceiling and the hot gas round it; piloted
 * ignition at the material's ignition temperature; the furniture's heat release in sim.stats.hrr.
 */

const house = () =>
  createSimulation({ world: { size: [14, 7, 12], h: 0.1, ground: 'concrete' }, weather: { ...defaultWeather(), windSpeed: 0, ambient: 18 }, noFire: true, objects: [{ type: 'furnishedHouse', params: {}, x: 7, z: 6 }] });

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
