// PLAN3 GY part 5 (FEAT-200): the creatures posed by code each frame read their numbers from their rig files' tuning
// (public/examples/rigs/animals.rig.json: the cats and small ones, the birds' wingbeat, the hoofed ones, the dogs;
// primates.rig.json: the apes and monkeys; phoenix.rig.json: its head; giant-spider.rig.json: the spider's gait). With
// the files' values their poses are the code's with its numbers inline (test/fixtures/poseGolden.json, recorded by
// scripts/creatureFigures/poseGolden.mjs and checked against that code to the bit); an edit in the workbench plays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaturePoses, poseModules, poseSummary, morePoses, spiderPoses } from '../scripts/creatureFigures/poseGolden.mjs';
import { wingbeat } from '../src/sim/animals.js';
import { rigFile } from '../src/rig/rigFiles.js';
import { retune, tuningTable, setTuningValue, checkTuning } from '../src/rig/rigTuning.js';

const GOLD = JSON.parse(readFileSync(new URL('./fixtures/poseGolden.json', import.meta.url), 'utf8')).poses;

test('the creatures posed with their rig files’ tuning: the same as the code with its numbers inline (to 1e-9)', async () => {
  const now = poseSummary({ ...creaturePoses(await poseModules()), ...(await morePoses()), ...(await spiderPoses()) });
  assert.deepEqual(Object.keys(now), Object.keys(GOLD));
  for (const [k, frs] of Object.entries(now)) {
    assert.equal(frs.length, GOLD[k].length, k);
    frs.forEach((a, i) => a.forEach((v, j) => assert.ok(Math.abs(v - GOLD[k][i][j]) <= 1e-9 * Math.max(1, Math.abs(v)), `${k} frame ${i} #${j}: ${v} vs ${GOLD[k][i][j]}`)));
  }
});

test('their numbers are the file’s, checked, and live: an edit plays at once', () => {
  const R = rigFile('animals').rigs;
  for (const id of ['parted', 'bird', 'hoofed', 'dog']) assert.deepEqual(checkTuning(R[id].tuning), [], id);
  for (const [f, id] of [['primates', 'ape'], ['primates', 'monkey'], ['phoenix', 'phoenix'], ['giant-spider', 'giantSpider'], ['fish', 'fish']]) assert.deepEqual(checkTuning(rigFile(f).rigs[id].tuning), [], `${f}#${id}`);
  const T = tuningTable(R.bird);
  assert.equal(wingbeat('crow', 'takeoff').amp, T.takeoffSweep.value);
  retune('animals#bird', setTuningValue(T, 'takeoffSweep', 1.5));
  assert.equal(wingbeat('crow', 'takeoff').amp, 1.5);
  retune('animals#bird', T);
  assert.equal(wingbeat('crow', 'takeoff').amp, 1.25);
});
