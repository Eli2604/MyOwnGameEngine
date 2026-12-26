// FEAT-243 (5): the ship's round shot, the launchers' rockets and missiles, the artillery's shells as munitions, the
// helicopter's armaments and their weights in heli.rig.json: the numbers the code had, to the bit, and edited live.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHOT, shotOf } from '../src/vehicles/ship/cannon.js';
import { ROCKET, MISSILE } from '../src/sim/launchers.js';
import { ARTILLERY, shellOf } from '../src/ai/artillery.js';
import { ROUND_MASS } from '../src/sim/reaction.js';
import { ARMAMENTS, armsMass } from '../src/ai/heliArms.js';
import { remunition, setMunitionValue, checkMunition, munitionsOf } from '../src/rig/munitions.js';
import { rigRef } from '../src/rig/rigFiles.js';

test('the frigate fires her round shot from her munitions', () => {
  assert.equal(shotOf({ deck: 'gun' }), SHOT.ball18);
  assert.equal(shotOf({ deck: 'upper' }), SHOT.ball8);
  assert.equal(shotOf({ munition: 'ball8', deck: 'gun' }), SHOT.ball8);
  assert.deepEqual([SHOT.ball18.mass, SHOT.ball18.v0, SHOT.ball18.charge, SHOT.ball18.calibre], [8.2, 480, 2.7, 0.1371 * 0.965]);
  assert.deepEqual([SHOT.ball8.mass, SHOT.ball8.v0, SHOT.ball8.charge, SHOT.ball8.calibre], [3.7, 450, 1.2, 0.1046 * 0.965]);
  for (const m of Object.values(SHOT)) assert.deepEqual(checkMunition(m), []);
});

test('the launchers fly the rocket and the missile of their rig files', () => {
  assert.deepEqual([ROCKET.v0, ROCKET.accel, ROCKET.burn, ROCKET.he], [30, 60, 3, 1.2e6]);
  assert.deepEqual([MISSILE.v0, MISSILE.accel, MISSILE.burn, MISSILE.he], [45, 60, 6, 2.2e6]);
});

test('the artillery: its batteries as tuning, its shells as munitions, the recoil of them', () => {
  assert.deepEqual({ ...ARTILLERY.mortars }, { label: 'mortars', callsign: 'Thunder', shell: 'mortar', eta: 22, danger: 50, rounds: 4, gap: 2.2, spread: 10, range: 6000, fall: 7 });
  assert.deepEqual({ ...ARTILLERY.howitzers }, { label: 'howitzers', callsign: 'Anvil', shell: 'howitzer', eta: 40, danger: 90, rounds: 6, gap: 3, spread: 16, range: 20000, fall: 9 });
  assert.equal(shellOf(ARTILLERY.mortars).he, 1.2e6);
  assert.equal(shellOf(ARTILLERY.howitzers).he, 4e6);
  assert.deepEqual(ROUND_MASS.mortars, { m: 13.6, charge: 0.9, v: 320 });
  assert.deepEqual(ROUND_MASS.howitzers, { m: 43.5, charge: 12, v: 820 });
});

test('the helicopter armaments and what they weigh from heli.rig.json', () => {
  assert.equal(ARMAMENTS.none, null);
  assert.deepEqual(ARMAMENTS.gunship, { gun: 'm230', gunAmmo: 1200, rockets: 38, atgm: 0, aam: 0, flares: 60 });
  assert.deepEqual(ARMAMENTS.attack, { gun: 'm230', gunAmmo: 1200, rockets: 19, atgm: 8, aam: 2, flares: 60 });
  assert.deepEqual(ARMAMENTS.escort, { gun: 'm197', gunAmmo: 750, rockets: 14, atgm: 0, aam: 2, flares: 30 });
  // (the old sums: 120 + rounds × 0.35, rockets × 11 + 40 a pod, atgm × 48, aam × 15, flares × 0.4, 90 the pylons)
  assert.equal(armsMass(ARMAMENTS.gunship), 1112);
  assert.equal(armsMass(ARMAMENTS.attack), 1317);
  assert.equal(armsMass(ARMAMENTS.escort), 708.5);
  assert.equal(armsMass(null), 0);
});

test('a munition edited (the Rig workbench) is live in its readers, and back', () => {
  const T = rigRef('rocket-truck#rocketTruck').rig.munitions;
  const T2 = setMunitionValue(T, 'rocket', 'motor.burn', 4);
  assert.equal(T.rocket.motor.burn, 3, 'the file table is not touched');
  assert.ok(remunition('rocket-truck#rocketTruck', T2) >= 1);
  assert.equal(ROCKET.burn, 4);
  remunition('rocket-truck#rocketTruck', T);
  assert.equal(ROCKET.burn, 3);
  const F = rigRef('frigate#frigate').rig.munitions;
  const ball = SHOT.ball18;
  remunition('frigate#frigate', setMunitionValue(F, 'ball18', 'v0', 500));
  assert.equal(SHOT.ball18, ball, 'the same object, set again');
  assert.equal(SHOT.ball18.v0, 500);
  remunition('frigate#frigate', F);
  assert.equal(SHOT.ball18.v0, 480);
  assert.throws(() => setMunitionValue(F, 'nope', 'v0', 1));
  assert.equal(munitionsOf({ munitions: setMunitionValue(F, 'ball8', 'charge', '') }).ball8.charge, undefined);
});
