// FEAT-206 WP-MUN2: the helicopter's and the tank's munitions, the rounds' masses (sim/reaction.js ROUND_MASS), the
// helicopter's armament presets and the pintle mounts' bursts read live: the Rig workbench's Munitions (remunition)
// and Tuning (retune) edits reach the next shot without a reload, and the file's values come back after.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROUNDS as TANK_ROUNDS } from '../src/sim/tankGun.js';
import { ROUNDS, ROCKETS, MISSILES, ARMAMENTS, armsMass, initArms } from '../src/ai/heliArms.js';
import { MOUNTS, mountOf } from '../src/ai/mountedGuns.js';
import { ROUND_MASS } from '../src/sim/reaction.js';
import { remunition, setMunitionValue, onRemunition } from '../src/rig/munitions.js';
import { retune, tuningTable, setTuningValue, checkTuning } from '../src/rig/rigTuning.js';
import { rigRef } from '../src/rig/rigFiles.js';

test('the helicopter’s rounds, rockets and missiles: a munitions edit is live in the same objects', () => {
  const T = rigRef('heli#heli').rig.munitions;
  const m230 = ROUNDS.m230, hydra = ROCKETS.hydra, aam = MISSILES.aam;
  try {
    const T2 = setMunitionValue(setMunitionValue(setMunitionValue(T, 'm230', 'v0', 900), 'hydra', 'motor.burn', 1.5), 'aam', 'game.turnG', 30);
    assert.ok(remunition('heli#heli', T2) >= 3);
    assert.equal(ROUNDS.m230, m230, 'the same object, set again');
    assert.equal(ROUNDS.m230.v0, 900);
    assert.equal(ROCKETS.hydra, hydra);
    assert.equal(ROCKETS.hydra.burn, 1.5);
    assert.equal(MISSILES.aam, aam);
    assert.equal(MISSILES.aam.turnG, 30);
    assert.equal(initArms({}, { armament: 'gunship' }).gun.spec.v0, 900, 'a gun armed after the edit fires by it');
  } finally {
    remunition('heli#heli', T);
  }
  assert.deepEqual([ROUNDS.m230.v0, ROCKETS.hydra.burn, MISSILES.aam.turnG], [805, 1.05, 24]);
});

test('the tank’s rounds live; the rounds’ masses and charges follow their munitions', () => {
  const T = rigRef('tank#tank').rig.munitions;
  const he = TANK_ROUNDS.he, mass = ROUND_MASS.he;
  try {
    remunition('tank#tank', setMunitionValue(setMunitionValue(T, 'he', 'v0', 1000), 'he', 'mass', 24));
    assert.equal(TANK_ROUNDS.he, he);
    assert.equal(TANK_ROUNDS.he.v0, 1000);
    assert.equal(ROUND_MASS.he, mass, 'the same entry, set again');
    assert.deepEqual({ ...ROUND_MASS.he }, { m: 24, charge: 7.5 });
  } finally {
    remunition('tank#tank', T);
  }
  assert.equal(TANK_ROUNDS.he.v0, 1050);
  assert.deepEqual({ ...ROUND_MASS.he }, { m: 23, charge: 7.5 });
  const H = rigRef('heli#heli').rig.munitions;
  try {
    remunition('heli#heli', setMunitionValue(H, 'hmg', 'charge', 0.02));
    assert.equal(ROUND_MASS.hmg.charge, 0.02, 'a door gun’s recoil from its munition');
  } finally {
    remunition('heli#heli', H);
  }
  assert.equal(ROUND_MASS.hmg.charge, 0.015);
  const A = rigRef('artillery#artillery').rig.munitions;
  try {
    remunition('artillery#artillery', setMunitionValue(A, 'howitzer', 'v0', 700));
    assert.equal(ROUND_MASS.howitzers.v, 700);
  } finally {
    remunition('artillery#artillery', A);
  }
  assert.deepEqual(ROUND_MASS.howitzers, { m: 43.5, charge: 12, v: 820 });
  let seen = null;
  onRemunition('rocket-truck#rocketTruck', (all) => (seen = all));
  remunition('rocket-truck#rocketTruck', rigRef('rocket-truck#rocketTruck').rig.munitions);
  assert.ok(seen?.rocket, 'a watcher is given the munitions set again');
});

test('the armament presets and the pintle mounts: heli.rig.json tuning, live', () => {
  const T0 = tuningTable('heli#heli');
  assert.deepEqual(checkTuning(T0), []);
  assert.equal(rigRef('heli#heli').rig.layout?.armaments, undefined, 'the presets moved from its layout to its tuning');
  assert.deepEqual(Object.keys(ARMAMENTS), ['none', 'gunship', 'attack', 'escort']);
  assert.deepEqual(MOUNTS.mg, { round: 'mg', burst: 10, pause: 0.8, ammo: 800, range: 900, label: '7.62 mm on a pintle' });
  assert.deepEqual(MOUNTS.hmg, { round: 'hmg', burst: 7, pause: 0.9, ammo: 400, range: 1500, label: '12.7 mm on a pintle' });
  assert.equal(mountOf({ mountedGun: 'hmg' }).round, ROUNDS.hmg, 'a mount fires its round, the helicopter’s munition');
  try {
    let T = setTuningValue(T0, 'armament.escort', { ...ARMAMENTS.escort, rockets: 0 });
    T = setTuningValue(T, 'pintle.mg', { ...MOUNTS.mg, burst: 4, pause: 1.5 });
    assert.ok(retune('heli#heli', T) >= 2);
    assert.equal(ARMAMENTS.escort.rockets, 0);
    assert.equal(ARMAMENTS.none, null, 'none kept under the edit');
    assert.ok(Math.abs(armsMass(ARMAMENTS.escort) - 514.5) < 1e-9, 'no rockets, no pods (120 + 750 × 0.35 + 2 × 15 + 30 × 0.4 + 90)');
    assert.equal(initArms({}, { armament: 'escort' }).rockets, 0);
    assert.deepEqual([mountOf({ mountedGun: 'mg' }).spec.burst, mountOf({ mountedGun: 'mg' }).spec.pause], [4, 1.5]);
  } finally {
    retune('heli#heli', T0);
  }
  assert.equal(armsMass(ARMAMENTS.escort), 708.5);
  assert.equal(MOUNTS.mg.burst, 10);
});
