// PLAN3 GY part 5 (FEAT-200): the sea life's poses with their numbers in their rig files' tuning (fish.rig.json …) are
// the same as before (test/fixtures/seaPoseGolden.json, recorded by scripts/creatureFigures/seaGolden.mjs from the code
// with its numbers inline, then checked against that code to the bit); the numbers are the files', and an edit plays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seaPoses, summary } from '../scripts/creatureFigures/seaGolden.mjs';
import { SeaLifeRenderer, FISH_SWIM } from '../src/render/seaLife.js';
import { rigFile } from '../src/rig/rigFiles.js';
import { retune, tuningTable, setTuningValue } from '../src/rig/rigTuning.js';

const GOLD = JSON.parse(readFileSync(new URL('./fixtures/seaPoseGolden.json', import.meta.url), 'utf8')).frames;

test('the sea life posed with its rig files’ tuning: the same as the code with its numbers inline (to 1e-9)', async () => {
  const now = summary(await seaPoses(SeaLifeRenderer));
  assert.equal(now.length, GOLD.length);
  now.forEach((fr, i) => {
    assert.equal(fr.length, GOLD[i].length, `frame ${i}: its meshes`);
    fr.forEach((a, j) => a.forEach((v, k) => assert.ok(Math.abs(v - GOLD[i][j][k]) <= 1e-9 * Math.max(1, Math.abs(v)) + 1e-11 * Math.abs(v), `frame ${i} mesh ${j} #${k}: ${v} vs ${GOLD[i][j][k]}`)));
  });
});

test('the fish swim by their file’s numbers, live: an edit in the workbench plays at once', () => {
  const T = tuningTable(rigFile('fish').rigs.fish);
  assert.equal(FISH_SWIM.beatMax, T.beatMax.value);
  assert.equal(FISH_SWIM.wave, 5.5);
  assert.ok(retune('fish#fish', setTuningValue(T, 'beatMax', 6)) >= 1);
  assert.equal(FISH_SWIM.beatMax, 6);
  retune('fish#fish', T);
  assert.equal(FISH_SWIM.beatMax, 11);
});
