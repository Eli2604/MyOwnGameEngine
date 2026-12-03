// Blown sand as a haze (docs/TODO.md, dunes 2026-12-02): a sheet streaming over the ground by the
// wind's strength, streamers off the crests, a sand fog in a storm; not separate splashes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hazeField, sandHazeOf, hazeStorm, HAZE } from '../src/render/sand.js';
import { LIVE } from '../src/render/quality.js';

/** A strip of sand nx × 3 columns, the wind along +x; q per column, ground per column. */
function strip(nx, q, ground, u = 14) {
  const nz = 3, h = 0.25;
  const cols = [];
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) cols.push(x + nx * z);
  const Q = new Float32Array(nx * nz), G = new Float32Array(nx * nz);
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) (Q[x + nx * z] = q(x)), (G[x + nx * z] = ground(x));
  return { w: { nx, nz, h }, F: { cols, q: Q, u, dir: [1, 0] }, G };
}

test('the haze by the wind: none in a calm, a thin sheet in a fresh wind, dense in a gale; a storm by 22 m/s', () => {
  assert.equal(sandHazeOf(0, 20), 0);
  assert.ok(sandHazeOf(0.008, 8) < 0.2 && sandHazeOf(0.25, 14) > 0.8 && sandHazeOf(0.25, 24) > sandHazeOf(0.25, 14));
  assert.equal(hazeStorm(8), 0);
  assert.equal(hazeStorm(25), 1);
  assert.ok(HAZE.top[1] > 1 && HAZE.top[0] < 0.3, 'a hand high, a metre and more in a storm');
});

test('it streams on downwind of where it is lifted, thinning out over metres', () => {
  const { w, F, G } = strip(80, (x) => (x < 20 ? 0.2 : 0), () => 1);
  const R = hazeField(w, F, G, 1);
  const at = (x) => R.d[x + 80];
  assert.ok(at(10) > 0.8);
  assert.ok(at(24) > 0.2 && at(24) < at(19), `carried on: ${at(24).toFixed(2)}`);
  assert.ok(at(60) < 0.05, 'and gone further on');
  for (let x = 21; x < 79; x++) assert.ok(at(x + 1) <= at(x) + 1e-6, 'thinning');
  // nothing upwind
  const B = hazeField(w, { ...F, dir: [-1, 0] }, G, 1);
  assert.ok(B.d[30 + 80] < 0.05, 'the wind turned: none downwind of nothing');
});

test('off a crest it goes on at its height: a streamer over the slip face, coming down further on', () => {
  // a dune: up to a crest at x = 30, a steep slip face down 1.5 m behind it
  const { w, F, G } = strip(80, (x) => (x <= 30 ? 0.2 : 0), (x) => (x <= 30 ? 1 + x * 0.05 : 1));
  const R = hazeField(w, F, G, 1);
  assert.ok(R.lift[32 + 80] > 1, `lifted over the lee: ${R.lift[32 + 80].toFixed(2)} m`);
  assert.ok(R.lift[45 + 80] < R.lift[32 + 80], 'coming down');
  assert.equal(R.lift[10 + 80], 0, 'on the sand where it lifts');
});

test('its layers by the quality tier; none on the lowest', async () => {
  const { QUALITY_PRESETS: PRESETS } = await import('../src/render/quality.js');
  if (PRESETS) {
    assert.ok(PRESETS.ultra.sandHaze >= PRESETS.high.sandHaze && PRESETS.high.sandHaze > PRESETS.low.sandHaze);
    assert.equal(PRESETS.lowest.sandHaze, 0);
  }
  assert.ok('sandHaze' in LIVE);
});
