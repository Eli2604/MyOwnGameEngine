// FEAT-201 (PLAN3 GX): the vehicles' rams from their rig files' contacts and force clips (sim/vehicleForces.js),
// giving what the hand-coded rams did in the same scenes (test/fixtures/vehicleForcesGolden.json, recorded from the
// old code by test/vehicleForcesGolden.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { vehicleRam, TANK_CRUSH, ramFace } from '../src/sim/vehicleForces.js';
import { TANK_PUSH } from '../src/sim/tankCrush.js';
import { RAM_SHARE } from '../src/sim/crush.js';

test('the rams are the rig files’: the car’s bumper, the tank’s hull and glacis, their shares and push', () => {
  const car = vehicleRam(false), tank = vehicleRam(true);
  assert.equal(car.contact.id, 'bumper');
  assert.equal(car.track.share, RAM_SHARE.car);
  assert.equal(tank.contact.id, 'hull');
  assert.equal(tank.track.share, RAM_SHARE.tank);
  assert.equal(TANK_PUSH, 4.5e5);
  assert.equal(TANK_CRUSH.contact.id, 'glacis');
  // (the face: a car's front its width × 0.85, from its bumper to its bonnet; against a sheet its whole front, bumper
  // to roof, its full width: FEAT-363 stage 2, the rig file's sheetHiOfH; the tank's hull is its front already)
  const cf = ramFace(car.contact, { W: 1.8, L: 4.2, H: 1.45 }, true);
  assert.deepEqual({ lo: cf.lo, hi: cf.hi, width: cf.width }, { lo: 0.2, hi: 1.015, width: 1.8 * 0.85 });
  assert.equal(cf.outline.width, 1.8);
  assert.ok(Math.abs(cf.outline.height - 1.25) < 1e-9 && Math.abs(cf.outline.up - (1.45 - 1.015) / 2) < 1e-9, 'bumper to roof, its middle over the face\'s');
  assert.deepEqual(ramFace(tank.contact, { W: 3.7, L: 7.7, H: 2.6 }, true), { lo: 0.4, hi: 2.2, width: 3.5 * 0.85, outline: null });
});

test('the same results as the hand-coded rams: a car into a garden wall, a tank through a house, stopped by another, over a car and through a wall', { timeout: 15 * 60 * 1000 }, async () => {
  const { capture } = await import('./vehicleForcesGolden.mjs');
  const G = JSON.parse(readFileSync(new URL('./fixtures/vehicleForcesGolden.json', import.meta.url), 'utf8'));
  const now = capture();
  for (const k of Object.keys(G)) assert.deepEqual(now[k], G[k], k);
});
