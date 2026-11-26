import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shadowUpdate } from '../src/render/view.js';
import { crewEvery, CREW_ANIM } from '../src/render/frigateCrew.js';
import { QUALITY_PRESETS, QUALITY_LEVELS } from '../src/render/quality.js';

// The frame's cuts for the laptop at medium (docs/TODO.md Performance, PLAN3 phase CF): the sun's
// shadow drawn every other frame below high, the crew's full figures posed less often further off.

test('the sun\'s shadow: every frame on high and ultra, every other below, at once on a refit', () => {
  for (const k of QUALITY_LEVELS) assert.ok(QUALITY_PRESETS[k].shadowEvery >= 1, k);
  assert.equal(QUALITY_PRESETS.ultra.shadowEvery, 1);
  assert.equal(QUALITY_PRESETS.high.shadowEvery, 1);
  assert.equal(QUALITY_PRESETS.medium.shadowEvery, 2);
  const c = { x: 0, y: 0, z: 0 };
  // every frame
  let st = {};
  assert.deepEqual([1, 2, 3, 4].map(() => shadowUpdate(st, true, 1, c, 20)), [true, true, true, true]);
  // every other frame, the camera still
  st = {};
  assert.deepEqual([1, 2, 3, 4, 5].map(() => shadowUpdate(st, true, 2, c, 20)), [true, false, true, false, true]);
  // a small move (under a tenth of the fit) waits; a cut draws it at once
  st = {};
  shadowUpdate(st, true, 2, c, 20);
  assert.equal(shadowUpdate(st, true, 2, { x: 1, y: 0, z: 0 }, 20), false);
  st = {};
  shadowUpdate(st, true, 2, c, 20);
  assert.equal(shadowUpdate(st, true, 2, { x: 30, y: 0, z: 0 }, 20), true);
  assert.equal(shadowUpdate(st, true, 2, { x: 30, y: 0, z: 0 }, 40), true, 'the fit grew');
  // off: never
  assert.equal(shadowUpdate({}, false, 1, c, 20), false);
});

test('the crew\'s figures: posed every frame near, by the tier\'s rates further off', () => {
  assert.equal(crewEvery(2, [1, 2, 4, 8]), 1);
  assert.equal(crewEvery(CREW_ANIM.bands[0] + 1, [1, 2, 4, 8]), 2);
  assert.equal(crewEvery(CREW_ANIM.bands[1] + 1, [1, 2, 4, 8]), 4);
  assert.equal(crewEvery(100, [1, 2, 4, 8]), 8);
  // ultra's rates: more often at every distance
  for (const d of [2, 12, 22, 35]) assert.ok(crewEvery(d, QUALITY_PRESETS.ultra.animRates) <= crewEvery(d, QUALITY_PRESETS.medium.animRates));
});
