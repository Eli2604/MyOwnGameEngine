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

test('the octopus, shark, jellyfish, crab and ray: their shapes their file’s, their motion its rig file’s', async () => {
  const { partFigure } = await import('../src/render/partFigures.js');
  const { SEA_CREATURES_FIGURE, SEA_TUNING } = await import('../src/render/seaLife.js');
  const fig = partFigure(SEA_CREATURES_FIGURE);
  assert.ok(fig, 'its figure read');
  let r = null;
  await seaPoses(SeaLifeRenderer, 1, (x) => (r = { sharkGeo: x.sharkGeo, small: x.small, rays: x.rays, oct: [...x.octopi.values()][0] }));
  // (the renderer's arrays are the figure's, shared)
  assert.equal(r.sharkGeo.attributes.position.array, fig.geometries.shark.attributes.position.array);
  // (the rays one skinned mesh, FEAT-208: a copy of the file's ray for each, on its own bones)
  const RA = fig.geometries.ray.attributes.position.array;
  assert.deepEqual([...r.rays.mesh.geometry.attributes.position.array.subarray(0, RA.length)], [...RA]);
  assert.equal(r.small.tent.geometry.attributes.position.array, fig.geometries.jellyTentacles.attributes.position.array);
  // (the octopus skinned on its bones, FEAT-208: its arms' last segments the file's, on their bones)
  const body = r.oct.meshes[0].geometry, A5 = fig.geometries.octopusArm5.attributes.position.array, SI = body.attributes.skinIndex;
  let at = -1;
  for (let v = 0; v < SI.count && at < 0; v++) if (SI.getX(v) === 4 + 8 * 5) at = v;
  assert.deepEqual([...body.attributes.position.array.subarray(at * 3, at * 3 + 9)], [...A5.subarray(0, 9)]);
  assert.equal(r.oct.skeleton.bones.length, 52);
  const T = tuningTable(rigFile('sea-creatures').rigs.octopus);
  assert.equal(SEA_TUNING.octopus.crawlRate, T.crawlRate.value);
  assert.ok(retune('sea-creatures#octopus', setTuningValue(T, 'crawlRate', 5)) >= 1);
  assert.equal(SEA_TUNING.octopus.crawlRate, 5);
  retune('sea-creatures#octopus', T);
  assert.equal(SEA_TUNING.octopus.crawlRate, 3);
});
