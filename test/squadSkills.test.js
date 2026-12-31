import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SQUAD_NODES, squadPreset, squadLevel, squadKnows, closeSquadTree } from '../src/ai/squadSkills.js';
import { choose, STRATEGIES } from '../src/ai/strategy.js';
import { squadMen } from '../src/ai/squadMen.js';
const squadModel = (await import('../src/models/fileModel.js')).fileModel('squad');

test('squad tree: what each node needs exists; presets grow with the level; the tree says how drilled', () => {
  for (const N of Object.values(SQUAD_NODES)) for (const r of N.requires) assert.ok(SQUAD_NODES[r], `${N.id} needs ${r}`);
  let prev = 0;
  for (const L of ['recruit', 'regular', 'veteran', 'elite']) {
    const t = squadPreset(L);
    assert.ok(t.length >= prev, L);
    prev = t.length;
    assert.equal(squadLevel(t), L);
  }
  for (const k of Object.keys(STRATEGIES)) if (k !== 'bound') assert.ok(SQUAD_NODES[k], `strategy ${k} is a node`);
  assert.deepEqual(closeSquadTree(['tripwire']), []);
});

/** A minimal team for the chooser: its leader, its tree. */
const team = (squadSkills) => {
  const men = ['CMD', 'MG', 'R1', 'R2'].map((squad) => ({ squad, p: [0, 0, 0], skill: 'regular' }));
  return { host: { squadSkills, unit: 'Alpha', seed: 1 }, members: () => men, unit: 'Alpha' };
};
const weakEnemy = () => ({ enemies: 1, fit: 4, men: 4, down: 0, ammo: 1, friends: 0, flanks: { 1: { ok: true, expo: 0.1, L: 10, pts: [] }, [-1]: { ok: true, expo: 0.1, L: 10, pts: [] } } });

test('the chooser picks only what the team has drilled: a recruit team goes straight in instead of enveloping', () => {
  const all = choose(team(null), weakEnemy());
  assert.equal(all.kind, 'envelop', 'a team that has drilled everything envelops a weak enemy');
  const rec = choose(team(squadPreset('recruit')), weakEnemy());
  assert.ok(!['envelop', 'suppressFlank'].includes(rec.kind), `recruits: ${rec.kind}`);
  assert.equal(squadKnows(team(squadPreset('recruit')), 'bound'), true, 'the bounding assault: any team');
  assert.equal(squadKnows(team(squadPreset('recruit')), 'breach'), false);
});

test("the squad model's Training: each man carries the team's tree; 'all' none (everything)", () => {
  assert.ok(squadModel.params.training);
  const p = { training: 'regular' };
  const en = squadModel.build(p).enemies;
  assert.ok(en.every((e) => Array.isArray(e.squadSkills) && e.squadSkills.includes('breach')));
  assert.ok(squadModel.build({}).enemies.every((e) => !e.squadSkills));
  void squadMen;
});
