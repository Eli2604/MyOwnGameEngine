// FEAT-205: the library's group and story examples are their files (public/examples/groups/, stories/), read by
// files/exampleItems.js: ai/groups.js GROUP_PRESETS, ai/crews/crewGroups.js SHIP_CREW_GROUPS and SHIP_AGENTS,
// story/examples.js's storylines. What the code gives from the files is what it gave when they were code
// (test/fixtures/libraryExamplesMoved.json, recorded before the move by test/fixtures/makeLibraryExamplesMoved.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { snapshot } from './fixtures/makeLibraryExamplesMoved.mjs';
import { exampleStories, gateStory } from '../src/story/examples.js';

const FIXTURE = JSON.parse(fs.readFileSync(new URL('./fixtures/libraryExamplesMoved.json', import.meta.url), 'utf8'));

test('the group presets, the ships\' crews and their seamen, the example stories: from their files, as they were', async () => {
  const now = await snapshot({ stories: exampleStories() });
  // (changed on purpose since the move: WP-FILM1, FEAT-241 (3), docs/engine/vehicles/ship-crew-and-voyages.md — the
  // frigate crew's brace order takes its hands off the guns at once, its `preempt` rule; without it the crew is as it was)
  const { SHIP_CREW_GROUPS } = await import('../src/ai/crews/crewGroups.js');
  const { normalizeGroup } = await import('../src/ai/groups.js');
  const frigate = JSON.parse(JSON.stringify(normalizeGroup(SHIP_CREW_GROUPS.find((g) => g.id === 'ship-frigate-crew'))));
  const brace = frigate.behaviour.orders.find((o) => o.id === 'brace');
  assert.deepEqual(brace.preempt, [{ after: 0, below: 61 }], 'the brace first (WP-FILM1)');
  delete brace.preempt;
  now.crews['ship-frigate-crew'] = createHash('sha256').update(JSON.stringify(frigate)).digest('hex').slice(0, 16);
  for (const k of Object.keys(FIXTURE)) assert.deepEqual(now[k], FIXTURE[k], k);
});

test('the examples are copies; the code makes none of them', () => {
  const a = gateStory();
  a.name = 'changed';
  assert.equal(gateStory().name, 'The castle gate');
  for (const [f, re] of [['../src/ai/groups.js', /id: 'preset-/], ['../src/ai/crews/crewGroups.js', /name: 'Gunner'|id: 'ship-/], ['../src/story/examples.js', /newStory|addNode/]])
    assert.doesNotMatch(fs.readFileSync(new URL(f, import.meta.url), 'utf8'), re, f);
});
