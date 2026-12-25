// FEAT-243 (6): the nations and the armies' sides in one factions file (src/files/rules/factions.json), their
// relations, and a story's action setting one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FACTIONS, FACTION_IDS, relationOf, setRelation, resetRelations, relationAction, setFaction } from '../src/ai/factions.js';
import { NATIONS, NATION_IDS, friends, piratical } from '../src/ai/nations.js';
import { hostile } from '../src/ai/sides.js';
import { doAction } from '../src/story/runner.js';
import { WORLD_ACTIONS } from '../src/logic/rules.js';

test('one file: the nations with their flags, the armies\' sides', () => {
  for (const id of ['spain', 'britain', 'france', 'pirates', 'netherlands', 'blue', 'red', 'green']) assert.ok(FACTION_IDS.includes(id), id);
  assert.deepEqual(NATION_IDS, ['spain', 'britain', 'france', 'pirates', 'netherlands']);
  assert.equal(NATIONS.britain.name, 'Great Britain');
  assert.equal(NATIONS.spain.adjective, 'Spanish');
  // (the flags as they were painted: Spain red over gold, the British red ensign's union, the Dutch blue foot)
  assert.deepEqual(NATIONS.spain.ensign(0.5, 0.1), [0.72, 0.09, 0.08]);
  assert.deepEqual(NATIONS.spain.ensign(0.5, 0.5), [0.95, 0.76, 0.15]);
  assert.deepEqual(NATIONS.britain.ensign(0.8, 0.8), [0.72, 0.09, 0.08]);
  assert.deepEqual(NATIONS.netherlands.ensign(0.5, 0.9), [0.1, 0.16, 0.42]);
  assert.deepEqual(NATIONS.pirates.pennant(0.5, 0.5), [0.04, 0.04, 0.04]);
  assert.equal(FACTIONS.blue.kind, 'side');
});

test('by default every two are at war; the pirates with all but pirates', () => {
  resetRelations();
  assert.equal(relationOf('spain', 'spain'), 'self');
  assert.equal(relationOf('spain', 'britain'), 'hostile');
  assert.ok(!friends({ nation: 'spain' }, { nation: 'britain' }));
  assert.ok(friends({ nation: 'pirates' }, { nation: 'pirates' }));
  assert.ok(piratical({ nation: 'pirates' }));
  assert.ok(hostile('blue', 'red'));
  assert.ok(hostile('red', 'green'));
  assert.ok(!hostile('blue', 'blue'));
  assert.ok(!hostile('blue', 'neutral'));
  assert.ok(hostile('red', 'beast'), 'a dragon: everybody\'s enemy');
});

test('a relation set: ships and armies read it; the pirates stay hostile', () => {
  resetRelations();
  const w = { time: 12, events: [] };
  assert.equal(setRelation('spain', 'france', 'allied', w), 'allied');
  assert.ok(friends({ nation: 'france' }, { nation: 'spain' }));
  assert.equal(w.events.at(-1).type, 'relation');
  assert.equal(w.relations['france|spain'], 'allied');
  setRelation('pirates', 'spain', 'allied');
  assert.equal(relationOf('spain', 'pirates'), 'hostile');
  assert.equal(setRelation('blue', 'green', 'friends'), null, 'not a relation');
  setRelation('blue', 'green', 'neutral');
  assert.ok(!hostile('green', 'blue'));
  assert.ok(hostile('green', 'red'));
  resetRelations();
  assert.ok(hostile('green', 'blue'));
});

test('a story\'s (or a rule\'s) action sets one', () => {
  resetRelations();
  assert.ok(WORLD_ACTIONS.includes('relation'));
  const w = { time: 0, events: [] };
  doAction({ relation: [{ a: 'britain', b: 'netherlands', is: 'allied' }, { a: 'red', b: 'green', is: 'neutral' }] }, w, {});
  assert.ok(friends({ nation: 'britain' }, { nation: 'netherlands' }));
  assert.ok(!hostile('red', 'green'));
  assert.equal(relationAction(w, { a: 'x', b: 'x', is: 'allied' }), 0);
  resetRelations();
});

test('a faction edited is live in its readers', () => {
  const was = FACTIONS.france.name;
  setFaction('france', { name: 'the Kingdom of France' });
  assert.equal(NATIONS.france.name, 'the Kingdom of France');
  setFaction('france', { name: was });
});
