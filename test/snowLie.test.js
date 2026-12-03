import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { SNOW_EDGE } from '../src/sim/snow.js';
import { MATERIALS } from '../src/sim/materials.js';
import { SCENARIOS } from '../src/scenarios.js';

// The snow lying over the land and the trees (PLAN3 DK): skyValley's eternal snow on the west hill was
// a map of metre squares with a hard outline, a sheet of it lay on a tree's top bough in the air, and
// under the crowns it was a mosaic.

const sc = SCENARIOS.skyValley;
const sim = createSimulation({ ...sc });
const w = sim.world;
const S = w.snow;

test('skyValley: snow on the west hill\'s top, none in the summer valley', () => {
  assert.ok(S, 'a snow field');
  // the west hill's top: world (34, 68); the valley floor (80, 60); the east hill (122, 46)
  assert.ok(S.depthAt(34, 68) > 0.25, `the top: ${S.depthAt(34, 68).toFixed(2)} m`);
  assert.equal(S.depthAt(80, 60), 0);
  assert.equal(S.depthAt(122, 46), 0);
});

test('it lies on the ground under the trees, not on their boughs', () => {
  let onWood = 0;
  for (let j = 0; j < S.depth.length; j++) {
    if (!(S.depth[j] > 0) || S.top[j] < 0) continue;
    const n = MATERIALS[w.mat[S.top[j]]].name;
    if (n === 'bark' || n === 'oak' || n === 'willow' || n === 'pine' || n === 'deadWood') onWood++;
  }
  assert.equal(onWood, 0, 'no snow on a tree\'s wood');
  // under the oak on the hill (28, 70): snow on the ground there, thinner than in the open
  const under = S.depthAt(28, 70), open = S.depthAt(36, 66);
  assert.ok(under > 0.03 && under < open, `under the crown ${under.toFixed(2)} m, in the open ${open.toFixed(2)} m`);
});

test('its edge: soft and patchy over metres, not the outline of squares', () => {
  // along a line from the top outwards: from full to none over a few metres, with patches between
  const steps = [];
  for (let x = 34; x >= 0; x -= S.sh) steps.push(S.depthAt(x, 68));
  const full = steps[0];
  const first = steps.findIndex((d) => d < full * 0.95);
  const none = steps.findIndex((d, k) => k > first && steps.slice(k).every((v) => v === 0));
  assert.ok(first > 0 && none > first, 'it thins out and ends');
  const band = (none - first) * S.sh;
  assert.ok(band > 2 && band < 4 * SNOW_EDGE, `its edge ${band.toFixed(1)} m wide`);
  // the edge in cells of 0.2 m, not metres: within one voxel column the depth varies
  let varied = 0;
  for (let x = 0; x < S.sx; x += 5)
    for (let z = 0; z < S.sz; z += 5) {
      const a = S.depth[x + S.sx * z];
      if (!(a > 0.02 && a < 0.3)) continue;
      const b = S.depth[x + 2 + S.sx * z];
      if (Math.abs(a - b) > 1e-4) varied++;
    }
  assert.ok(varied > 50, `${varied} columns of thin snow vary across them`);
  // under the crowns: no metre squares (the shelter blurred over the columns)
  const cells = new Set();
  for (let x = 26; x < 31; x += S.sh) cells.add(S.cover[S.cell(x, 70)].toFixed(3));
  assert.ok(cells.size > 3, `the crown's shelter varies across it: ${[...cells].join(' ')}`);
});

test('less on steep faces, more in the lee', () => {
  let flat = 0, steep = 0, lee = 0, wind = 0;
  const wd = [Math.cos((S.windDir * Math.PI) / 180), Math.sin((S.windDir * Math.PI) / 180)];
  for (let z = S.k; z < S.sz - S.k; z += 3)
    for (let x = S.k; x < S.sx - S.k; x += 3) {
      const j = x + S.sx * z;
      if (!S.cover[j]) continue;
      // (a slope, not a wall's edge: lieOf leaves those)
      if ([j + S.k, j - S.k, j + S.k * S.sx, j - S.k * S.sx].some((q) => !S.cover[q] || Math.abs(S.base[q] - S.base[j]) > 1.5 * w.h)) continue;
      const gx = (S.base[j + S.k] - S.base[j - S.k]) / (2 * S.k * S.sh), gz = (S.base[j + S.k * S.sx] - S.base[j - S.k * S.sx]) / (2 * S.k * S.sh);
      const s = Math.hypot(gx, gz);
      if (s < 0.01) flat = Math.max(flat, Math.abs(S.lie[j] - 1));
      if (s > 1.6) steep = Math.max(steep, S.lie[j]);
      const g = gx * wd[0] + gz * wd[1];
      if (g < -0.3 && s < 0.6) lee = Math.max(lee, S.lie[j]);
      if (g > 0.3 && s < 0.6) wind = Math.max(wind, S.lie[j]);
    }
  assert.ok(Number.isFinite(S.windDir), 'it knows the wind');
  assert.ok(flat < 0.01, `flat ground: as it falls (${flat.toFixed(3)})`);
  assert.ok(steep < 0.5, `steep: ${steep.toFixed(2)}`);
  assert.ok(lee > 1.15 && wind < 1, `lee ${lee.toFixed(2)}, to the wind ${wind.toFixed(2)}`);
});

test('a winter yard still lies whole (flat ground: as it was)', () => {
  const W = SCENARIOS.winterMorning;
  const s2 = createSimulation({ world: W.world, weather: W.weather, noFire: true, objects: [] });
  const F = s2.world.snow;
  let n = 0, sum = 0;
  for (let j = 0; j < F.depth.length; j++) if (F.cover[j] >= 1) (n++, (sum += F.depth[j]));
  assert.ok(Math.abs(sum / n - W.weather.snowCover) < 0.01, `mean ${(sum / n).toFixed(3)} m, lying ${W.weather.snowCover}`);
});
