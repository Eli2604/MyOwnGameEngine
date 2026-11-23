import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodMan, periodWords, radioOf, hasRadio } from '../src/ai/comms.js';
import { SquadAI } from '../src/ai/squad.js';
import { SCENARIOS } from '../src/scenarios.js';
import { DOCK_PLACE, SEA_PLACE } from '../src/intro/introScene.js';

test('men of the 1780s carry no radio, whatever their kit says', () => {
  assert.equal(radioOf({ outfit: { id: 'sailor' }, kit: { radio: 'handheld' } }), 'none');
  assert.equal(radioOf({ outfit: { id: 'period' } }), 'none');
  assert.equal(radioOf({ voyageCrew: 2 }), 'none');
  assert.ok(!hasRadio({ outfit: { id: 'gentleman' } }));
  // a soldier keeps his set
  assert.equal(radioOf({ kit: { radio: 'manpack' } }), 'manpack');
  assert.equal(radioOf({}), 'handheld');
  // a place of that age: everyone in it
  assert.ok(periodMan({}, 1781) && !periodMan({}, 2024) && !periodMan({}, null));
});

test('their calls in their own words: no unit, no metres, no grid; a "copy" not shouted', () => {
  const w = periodWords('Alpha, noise 13 metres north, Rifleman and Gunner investigate', 'order');
  assert.ok(w && !/alpha|metres|grid|radio/i.test(w), w);
  assert.equal(periodWords('Bravo, copy Alpha, we have it, out', 'reply'), null);
  assert.match(periodWords('Alpha, man down, Smith is down, continuing', 'manDown'), /surgeon/);
  assert.ok(periodWords('Alpha, contact, 40 metres east, moving to engage', 'contact'));
});

test("a period squad's call is shouted, not keyed on the radio", () => {
  const radio = [], shout = [];
  const sq = { time: 0, silentUntil: 99, deferred: [], host: { radio: (m, t) => radio.push(t), shout: (m, t) => shout.push(t), era: () => null }, busy: () => false, setAnim() {} };
  SquadAI.prototype.say.call(sq, { squad: 'CMD', outfit: { id: 'sailor' } }, 'Alpha, noise 13 metres north, Rifleman investigate', 'order');
  assert.deepEqual(radio, []);
  assert.equal(shout.length, 1);
  assert.ok(!/metres/.test(shout[0]));
  // a modern soldier in a place of 1781 (host.era): the same
  sq.host.era = () => 1781;
  SquadAI.prototype.say.call(sq, { squad: 'CMD' }, 'Alpha, contact, 20 metres east, moving to engage', 'contact');
  assert.deepEqual(radio, []);
  assert.equal(shout.length, 2);
});

test('the docks and Wreck Point are places of the 1780s', () => {
  const Z = SCENARIOS.intro.zones;
  assert.equal(Z[DOCK_PLACE].world.era, 1781);
  assert.equal(Z[SEA_PLACE].world.era, 1781);
});

test("the dragon isle's places are of that age too (no modern radio calls over the village's archers); the great forest's patrols keep theirs", () => {
  const Z = SCENARIOS.fantasy.zones;
  for (const name of ['village', 'smithy', 'island', 'catacombs', 'castle', 'forest', 'temple', 'siege', 'colossus', 'frigate']) assert.ok(Z[name].world.era < 1900, name);
  assert.equal(Z.greatForest.world.era, undefined);
  // the pasture's knights, king and archers
  assert.ok(SCENARIOS.pasture.world.era < 1900);
});
