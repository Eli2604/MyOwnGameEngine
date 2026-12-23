// FEAT-205: the library's group and story examples are their files (public/examples/groups/, stories/), read by
// files/exampleItems.js: ai/groups.js GROUP_PRESETS, ai/crews/crewGroups.js SHIP_CREW_GROUPS and SHIP_AGENTS,
// story/examples.js's storylines. What the code gives from the files is what it gave when they were code
// (test/fixtures/libraryExamplesMoved.json, recorded before the move by test/fixtures/makeLibraryExamplesMoved.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { snapshot } from './fixtures/makeLibraryExamplesMoved.mjs';
import { exampleStories, gateStory } from '../src/story/examples.js';

const FIXTURE = JSON.parse(fs.readFileSync(new URL('./fixtures/libraryExamplesMoved.json', import.meta.url), 'utf8'));

test('the group presets, the ships\' crews and their seamen, the example stories: from their files, as they were', async () => {
  const now = await snapshot({ stories: exampleStories() });
  for (const k of Object.keys(FIXTURE)) assert.deepEqual(now[k], FIXTURE[k], k);
});

test('the examples are copies; the code makes none of them', () => {
  const a = gateStory();
  a.name = 'changed';
  assert.equal(gateStory().name, 'The castle gate');
  for (const [f, re] of [['../src/ai/groups.js', /id: 'preset-/], ['../src/ai/crews/crewGroups.js', /name: 'Gunner'|id: 'ship-/], ['../src/story/examples.js', /newStory|addNode/]])
    assert.doesNotMatch(fs.readFileSync(new URL(f, import.meta.url), 'utf8'), re, f);
});
