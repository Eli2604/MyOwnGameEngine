// FEAT-201 for the beasts (PLAN3 GY): the boar's gore is the beasts' rig file's (public/examples/rigs/beasts.rig.json:
// the tusks' contact, the gore clip), not numbers in sim/herds.js; and it gives the same results the code did
// (test/fixtures/beastForcesGolden.json, recorded from the old code by test/beastForcesGolden.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scenes } from './beastForcesGolden.mjs';
import { GORE } from '../src/sim/herds.js';
import { BUILTIN_RIG_FILES } from '../src/rig/rigFiles.js';

test('the gore comes from the beasts rig file', () => {
  const r = BUILTIN_RIG_FILES.beasts.rigs.beasts;
  assert.ok(r.contacts?.tusks, 'the tusks contact');
  assert.ok(r.forces?.gore, 'the gore clip');
  assert.equal(GORE.contact.id, 'tusks');
  assert.equal(GORE.reach, 0.9);
  assert.equal(GORE.margin, 0.4);
  assert.equal(GORE.harm, 28);
  assert.equal(GORE.stun, 1.2);
  assert.equal(GORE.zone, 'legs');
  const src = readFileSync(new URL('../src/sim/herds.js', import.meta.url), 'utf8');
  assert.ok(!/\b0\.9 \* \(a\.size/.test(src), 'no hand-coded reach left');
});

test('the boar charges and gores as it did before the move', () => {
  const want = JSON.parse(readFileSync(new URL('./fixtures/beastForcesGolden.json', import.meta.url), 'utf8'));
  assert.deepEqual(scenes(), want);
});
