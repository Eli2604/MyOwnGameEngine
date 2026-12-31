// FEAT-475, WP-FALKLANDS2: story conditions across zones (src/story/zoneMemory.js, story/runner.js): a group seen down in
// one zone counts as down in another; a condition's zone reads that zone only; an action for another zone done in its
// world when you walk into it (or at once in a running neighbour's), its message where you are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ZoneMemory, mergeStates, splitAction, isSeen } from '../src/story/zoneMemory.js';
import { StoryRunner } from '../src/story/runner.js';
import { groupState } from '../src/story/story.js';

const raider = (dead) => ({ name: 'Raider', group: 'Raiders', p: [0, 0, 0], dead, hp: dead ? 0 : 100 });
const civ = (name) => ({ name, unit: 'Civilian', group: 'Islanders', p: [0, 0, 0], hp: 100 });

test('the states of several zones as one; what a zone shows now counts for it', () => {
  assert.deepEqual(mergeStates('group', [{ members: 3, down: 1 }, { members: 2, down: 2 }]).down, 3);
  assert.equal(mergeStates('object', [{ placed: 1, left: 0.4 }, { placed: 2, left: 0.9 }, { placed: 0, left: 0 }]).left, 0.4);
  assert.equal(isSeen('agent', { found: 0 }), false);
  const M = new ZoneMemory();
  const coast = { enemies: [raider(true), raider(true)] }, town = { enemies: [civ('Ewan')] };
  // (at the coast: the raiders down there)
  assert.equal(M.read('group', 'Raiders', { zone: 'coast', world: coast }, [], (W) => groupState(W, 'Raiders')).down, 2);
  // (in the town: none of them here, the coast as last seen)
  const g = M.read('group', 'Raiders', { zone: 'town', world: town }, [], (W) => groupState(W, 'Raiders'));
  assert.equal(g.members, 2);
  assert.equal(g.down, 2);
  assert.equal(M.read('group', 'Raiders', { zone: 'town', world: town }, [], (W) => groupState(W, 'Raiders'), 'town').members, 0, 'the town\'s only');
  // (gone from the coast when seen there again without them: carried over a border, say)
  M.read('group', 'Raiders', { zone: 'coast', world: { enemies: [] } }, [], (W) => groupState(W, 'Raiders'));
  assert.equal(M.read('group', 'Raiders', { zone: 'town', world: town }, [], (W) => groupState(W, 'Raiders')).members, 0);
});

test('an action for another zone: its message now, the rest for that zone', () => {
  assert.deepEqual(splitAction({ zone: 'town', message: 'Hi', agent: 'Civilian', feel: 'joy' }, 'coast'), { now: { message: 'Hi' }, later: { zone: 'town', action: { agent: 'Civilian', feel: 'joy' } } });
  const here = { zone: 'town', agent: 'x', attitude: 'join' };
  assert.equal(splitAction(here, 'town').now, here);
  assert.equal(splitAction({ zone: 'town', message: 'm' }, 'coast').later, null);
  const M = new ZoneMemory();
  M.defer('town', { a: 1 });
  M.defer('town', { a: 2 });
  assert.deepEqual(M.pendingZones(), ['town']);
  assert.deepEqual(M.take('town'), [{ a: 1 }, { a: 2 }]);
  assert.deepEqual(M.take('town'), []);
});

test('the runner: the raiders down at the coast carry the beat in the town; the town\'s action waits till you are there', () => {
  const coast = { time: 0, enemies: [raider(false), raider(false)], events: [] };
  const town = { time: 0, enemies: [civ('Ewan'), civ('Mairi')], events: [] };
  let sim = { world: coast };
  let place = 'coast';
  const said = [];
  const R = new StoryRunner({ getSim: () => sim, place: () => place, say: (t) => said.push(t), load() {} });
  const S = {
    id: 's', name: 's',
    nodes: [{ id: 'a', kind: 'start', label: 'Start' }, { id: 'b', kind: 'moment', label: 'Word' }, { id: 'c', kind: 'ending', label: 'End' }],
    edges: [
      { id: 'e1', from: 'a', to: 'b', when: { group: 'Raiders', state: 'down', zone: 'coast' }, action: { zone: 'town', agent: 'Civilian', attitude: 'join', message: 'The raiders are down.' } },
      { id: 'e2', from: 'b', to: 'c', when: { all: [{ reach: 'town' }, { group: 'Raiders', state: 'down' }] } },
    ],
    conversations: [],
  };
  R.start(S);
  assert.equal(R.run.at, 'a');
  // (they fall at the coast while you are there)
  for (const m of coast.enemies) (m.dead = true), (m.hp = 0);
  R.frame(0.1);
  assert.equal(R.run.at, 'b', 'the beat taken');
  assert.deepEqual(said, ['The raiders are down.'], 'its message at once, where you are');
  assert.ok(town.enemies.every((m) => m.side !== 'blue'), 'the town\'s men not yet: you are not there');
  // (you walk into the town: its world now; the action done there; the raiders, not here, as seen at the coast)
  sim = { world: town };
  place = 'town';
  R.frame(0.1);
  assert.ok(town.enemies.every((m) => m.side === 'blue'), 'the islanders take the attitude in their own zone');
  assert.equal(R.run.at, 'c', 'the ending in the town');
});
