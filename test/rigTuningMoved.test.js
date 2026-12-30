// PLAN3 HH (FEAT-206 WP-2 … WP-5): the domains' constant tables moved into their rig files' `tuning` (grouped as
// '<group>.<key>' when a kind has several: the frigate's gun, sail, hull …; the submarine's sim, dyn, captain,
// torpedo), the torpedo's size, run and warhead its rig's `munitions` (R5). Each table read from its file is what the
// code had before the move, to the bit (test/fixtures/rigTuningMoved.json, recorded from the code as it was): the
// sims step as they did. And a grouped table is kept live (the Rig workbench's edit) without touching the others.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { rigOf, RIG_FILE_NAMES, rigFile } from '../src/rig/rigFiles.js';
import { tuningOf, tuned, retune, tuningTable, checkTuning, groupKey, tuningGroups, setTuningValue } from '../src/rig/rigTuning.js';
import { munition, checkMunition } from '../src/rig/munitions.js';

const FIXTURE = JSON.parse(fs.readFileSync(new URL('./fixtures/rigTuningMoved.json', import.meta.url), 'utf8'));

test('each moved table, read from its rig file, is what the code had (to the bit)', async () => {
  for (const [at, want] of Object.entries(FIXTURE)) {
    const [file, name] = at.split('#');
    const mod = await import(new URL(`../${file}`, import.meta.url).href);
    assert.ok(mod[name], `${at}: exported`);
    assert.deepEqual(JSON.parse(JSON.stringify(mod[name])), want, at);
  }
});

test('groups: a key of a group read by its group only; the groups listed', () => {
  assert.equal(groupKey('gun.gasV', 'gun'), 'gasV');
  assert.equal(groupKey('gun.gasV', 'sail'), null);
  assert.equal(groupKey('gun.gasV'), null, 'a grouped key is no plain key');
  assert.equal(groupKey('gasV'), 'gasV');
  assert.equal(groupKey('gasV', 'gun'), null);
  const rig = { tuning: { a: 1, 'g.a': 2, 'g.b': { value: 9, max: 5 }, 'h.a': 3 } };
  assert.deepEqual(tuningOf(rig), { a: 1 });
  assert.deepEqual(tuningOf(rig, {}, { group: 'g' }), { a: 2, b: 5 }, 'within its range');
  assert.deepEqual(tuningGroups(rig.tuning), ['', 'g', 'h']);
  assert.deepEqual(tuningGroups(tuningTable('frigate#frigate')), ['gun', 'sail', 'hull', 'damage', 'fire', 'battle', 'tactics', 'anchor', 'crew', 'rigging', 'yard']); // (flag.*, nation.*: src/files/rules/factions.json, FEAT-243)
  assert.deepEqual(tuningGroups(tuningTable('submarine#submarine')), ['sim', 'dyn', 'captain', 'torpedo']);
});

test('a grouped table kept live: the workbench\'s edit reaches its group, not the others', () => {
  const gun = tuned('frigate#frigate', {}, { group: 'gun' });
  const sail = tuned('frigate#frigate', {}, { group: 'sail' });
  const T0 = tuningTable('frigate#frigate');
  const sail0 = { ...sail };
  try {
    assert.equal(retune('frigate#frigate', setTuningValue(T0, 'gun.gasV', 1200)) >= 2, true);
    assert.equal(gun.gasV, 1200);
    assert.deepEqual(sail, sail0, 'the sails as they were');
    assert.equal('gun.gasV' in sail || 'gasV' in sail, false);
  } finally {
    retune('frigate#frigate', T0);
  }
  assert.equal(gun.gasV, 1100);
});

test('the moved sections check clean; every rig file\'s tuning too', () => {
  for (const name of RIG_FILE_NAMES) for (const [id, r] of Object.entries(rigFile(name)?.rigs ?? {})) assert.deepEqual(checkTuning(r.tuning), [], `${name}#${id}`);
  for (const [f, r] of [['frigate', 'frigate'], ['submarine', 'submarine'], ['kraken', 'kraken'], ['train', 'emu']]) assert.ok(Object.keys(rigOf(f, r).tuning).length > 5, `${f}#${r} has its numbers`);
});

test('the torpedo as data (R5): the submarine rig\'s munition, what the run reads of it', async () => {
  const m = munition('submarine#submarine/torpedo');
  assert.deepEqual(checkMunition(m), []);
  assert.equal(m.kind, 'torpedo');
  assert.equal(m.seeker.type, 'acoustic');
  const { TORPEDO, torpedoOfMunition } = await import('../src/vehicles/sub/torpedo.js');
  assert.deepEqual(torpedoOfMunition(m), { length: 7.2, radius: 0.27, speed: 20, range: 4500, homeRange: 450, homeCone: (70 * Math.PI) / 360, E: 280 * 4.184e6 });
  for (const k of ['length', 'radius', 'speed', 'range', 'homeRange', 'homeCone', 'E']) assert.equal(TORPEDO[k], torpedoOfMunition(m)[k], k);
  assert.equal(tuningTable('submarine#submarine')['torpedo.speed'], undefined, 'its speed is its munition\'s, not twice');
  // (WP-A: its seeker's cone is its munition's fov, 70° ahead: ±35°, not a tuned homeCone beside it)
  assert.equal(tuningTable('submarine#submarine')['torpedo.homeCone'], undefined, 'its seeker\'s cone is its munition\'s fov, not twice');
  assert.ok(Math.abs(TORPEDO.homeCone - 0.6109) < 1e-3, 'half of 70°');
});

test('the volcano\'s wake is its rig file\'s routine (WP-4): a near event on a dragon on the move, its trigger the placed one\'s', async () => {
  const { rigRoutine, stepRoutine } = await import('../src/rig/rigRoutines.js');
  const ev = rigOf('volcano', 'volcano').events;
  assert.deepEqual(ev.map((e) => [e.trigger, e.when.kind, e.when.r, e.when.moving]), [['near', 'dragon', '$trigger', true]]);
  const acts = [];
  const asked = [];
  const R = rigRoutine(ev, { ctx: { trigger: 9 }, host: { act: (a) => acts.push(a.id) } });
  const env = (inside) => ({ near: (kind, r, e) => (asked.push([kind, r, !!e.when.moving]), inside) });
  stepRoutine(R, 0.2, env(false));
  assert.deepEqual(acts, []);
  stepRoutine(R, 0.2, env(true));
  assert.deepEqual(acts, ['erupt']);
  stepRoutine(R, 0.2, env(false));
  stepRoutine(R, 0.2, env(true));
  assert.deepEqual(acts, ['erupt'], 'once');
  assert.deepEqual(asked[0], ['dragon', 9, true]);
  const { VOLCANO } = await import('../src/sim/volcano.js');
  assert.deepEqual({ ...VOLCANO }, { lavaT: 1200, blast: 4e6, blastLoud: 400, column: 2.5e6, bombs: 3, roarEvery: 2, roarLoud: 250 }, 'the numbers that were code');
});

test('the places (WP-5): the drawbridge\'s numbers on its rig (doors#drawbridge), the feast\'s hours, show and breath in its file', async () => {
  const { DRAWBRIDGE } = await import('../src/sim/castleCourt.js');
  assert.deepEqual([DRAWBRIDGE.raiseT, DRAWBRIDGE.alarmR, DRAWBRIDGE.guardR, DRAWBRIDGE.alarmDelay, DRAWBRIDGE.shoutHold, DRAWBRIDGE.alarmHold], [9, 60, 45, 3, 60, 5], 'the numbers that were code');
  const { FEAST, feastTime, showT, showAt } = await import('../src/sim/feast.js');
  assert.equal(showT(), 34);
  assert.equal(feastTime(19), true);
  assert.equal(feastTime(12), false);
  // live: the workbench's edit of its hours and its show
  const T0 = tuningTable('feast#feast');
  try {
    retune('feast#feast', setTuningValue(T0, 'from', 12));
    assert.equal(feastTime(12.5), true, 'the feast at noon');
    retune('feast#feast', setTuningValue(tuningTable('feast#feast'), 'jesterActs', [{ act: 'bow', clip: 'jesterBow', dur: 2 }]));
    assert.equal(showT(), 2);
    assert.equal(showAt(3, { p: [0, 0, 0], yaw: 0 })?.act ?? FEAST.jesterActs[0].act, 'bow');
  } finally {
    retune('feast#feast', T0);
  }
  assert.equal(FEAST.from, 18.5);
  assert.equal(showT(), 34);
});

test('the land (WP-3): the tank\'s, the bikes\', the helicopter\'s, the launchers\' and the catapult\'s tables in their rig files, kept live', async () => {
  assert.deepEqual(tuningGroups(tuningTable('tank#tank')), ['drive', 'crush', 'armour', 'crew', 'targets', 'watch', 'range']);
  assert.deepEqual(tuningGroups(tuningTable('heli#heli')), ['heli', 'combat', 'targets', 'flare', 'armsKg', 'armament', 'pintle']); // (flare.*: WP-MUN; armsKg.*: FEAT-243; armament.*, pintle.*: WP-MUN2)
  // (and each one's road manners, FEAT-238 RT3: world/transport/routes/flowSpec.js)
  assert.deepEqual(tuningGroups(tuningTable('motorcycle#motorcycle')), ['motorcycle', 'motorcycleTraffic', 'bicycle', 'bicycleTraffic', 'ride']);
  assert.deepEqual(tuningGroups(tuningTable('rocket-truck#rocketTruck')), ['pod']);
  for (const f of ['catapult', 'naval-launcher']) assert.ok(RIG_FILE_NAMES.includes(f), `${f} in the index`);
  const { TANK } = await import('../src/sim/tankDynamics.js');
  const { CREW } = await import('../src/ai/tankCrew.js');
  const { CRUSH, CLIMB } = await import('../src/sim/tankCrush.js');
  const { BIKES, RIDE, FOOT_V } = await import('../src/sim/bikeDynamics.js');
  const { HELI, heliMass } = await import('../src/ai/helicopter.js');
  const { CATAPULT } = await import('../src/sim/catapult.js');
  assert.equal(BIKES.bicycle.engine, null, 'a bicycle has no engine (the code\'s default; the file has none)');
  assert.equal(heliMass({}), HELI.mass, 'the loaded mass its file\'s');
  const T0 = tuningTable('tank#tank');
  const M0 = tuningTable('motorcycle#motorcycle');
  try {
    retune('tank#tank', setTuningValue(setTuningValue(T0, 'drive.vmax', 20), 'crush.climb', 1.3));
    assert.equal(TANK.vmax, 20);
    assert.equal(CRUSH.climb, 1.3, 'its own uses read the live table');
    assert.equal(CLIMB, 1.1, 'the old name: the value at load');
    assert.equal(CREW.range, 1500, 'its crew\'s as they were');
    retune('motorcycle#motorcycle', setTuningValue(setTuningValue(M0, 'bicycle.vmax', 16), 'ride.footV', 1));
    assert.equal(BIKES.bicycle.vmax, 16);
    assert.equal(BIKES.bicycle.engine, null, 'kept under the edit');
    assert.equal(BIKES.motorcycle.vmax, 46);
    assert.equal(RIDE.footV, 1);
    assert.equal(FOOT_V, 1.2);
  } finally {
    retune('tank#tank', T0);
    retune('motorcycle#motorcycle', M0);
  }
  assert.equal(TANK.vmax, 19.4);
  assert.equal(CRUSH.climb, 1.1);
  assert.equal(RIDE.footV, 1.2);
  assert.equal(CATAPULT.cocked, -110);
});

test('the places (WP-5): the smithy\'s, the cenote\'s and the climbing gym\'s numbers in their own rig files, kept live', async () => {
  for (const f of ['smithy', 'cenote', 'climb-gym']) assert.ok(RIG_FILE_NAMES.includes(f), `${f} in the index`);
  assert.deepEqual(tuningGroups(tuningTable('smithy#smithy')), ['forge', 'heats', 'contact', 'work', 'danger', 'make']);
  assert.deepEqual(tuningGroups(tuningTable('climb-gym#climbGym')), ['gym', 'drinks', 'day']);
  assert.deepEqual(tuningGroups(tuningTable('cenote#cenote')), ['']);
  const { busyAt, GYM } = await import('../src/sim/climbGym.js');
  const { SMITH_WORK } = await import('../src/sim/smithy.js');
  assert.equal(busyAt(18.5), 1);
  assert.equal(busyAt(8), 0.2, 'between 7 (0.15) and 9 (0.25)');
  const T0 = tuningTable('climb-gym#climbGym');
  try {
    retune('climb-gym#climbGym', setTuningValue(setTuningValue(T0, 'day.busy', [[0, 0.5], [24, 0.5]]), 'gym.cap', 30));
    assert.equal(busyAt(3), 0.5, 'its day from the file, edited');
    assert.equal(GYM.cap, 30);
  } finally {
    retune('climb-gym#climbGym', T0);
  }
  assert.equal(busyAt(3), 0);
  assert.equal(GYM.cap, 22);
  assert.equal(SMITH_WORK.heatBlows, 9.5);
});
