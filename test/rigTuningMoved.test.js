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
  assert.deepEqual(tuningGroups(tuningTable('frigate#frigate')), ['gun', 'sail', 'hull', 'damage', 'fire', 'battle', 'tactics', 'anchor', 'crew', 'rigging', 'yard']);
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
  const { TORPEDO, torpedoOfMunition } = await import('../src/sub/torpedo.js');
  assert.deepEqual(torpedoOfMunition(m), { length: 7.2, radius: 0.27, speed: 20, range: 4500, homeRange: 450, E: 280 * 4.184e6 });
  for (const k of ['length', 'radius', 'speed', 'range', 'homeRange', 'E']) assert.equal(TORPEDO[k], torpedoOfMunition(m)[k], k);
  assert.equal(tuningTable('submarine#submarine')['torpedo.speed'], undefined, 'its speed is its munition\'s, not twice');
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
