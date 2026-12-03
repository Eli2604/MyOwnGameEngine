import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shadowFit, SHADOW_WHOLE_TEXEL } from '../src/render/view.js';
import { meshChunk, snapToGround } from '../src/render/mesher.js';
import { QUALITY_PRESETS } from '../src/render/quality.js';

// skyValley (PLAN3 DK): a steady image under a moving camera. The sun's shadow map no longer shrinks
// and grows with the camera's distance (shadowFit), the far chunks' coarse ground lies where the fine
// ground is (snapToGround), the leaves cast their shadow within the tier's reach, not 45 m.

test('the sun\'s shadow: the whole world where it fits at a fine texel, else in steps with room either way', () => {
  // skyValley: 160 × 24 × 120 at 1 m, the map 2048: the whole world, whatever the camera does
  const world = 0.75 * Math.hypot(160, 24, 120);
  const st = {};
  for (const fit of [12, 40, 90, 150, 300]) {
    const f = shadowFit(st, fit, world, 2048, 1);
    assert.ok(f.whole && f.R === world, `whole at fit ${fit}`);
  }
  assert.ok((2 * world) / 2048 <= SHADOW_WHOLE_TEXEL);
  // a fine world (0.2 m voxels, 200 m across): fitted, in steps of √2
  const big = 0.75 * Math.hypot(200, 30, 200);
  const s2 = {};
  const R = [];
  // dolly in from 200 m to 20 m and back out, a metre at a time
  const path = [];
  for (let d = 200; d >= 20; d -= 1) path.push(d);
  for (let d = 20; d <= 200; d += 1) path.push(d);
  let changes = 0;
  let last = null;
  for (const d of path) {
    const fit = Math.max(12, d * 1.3 + 10);
    const f = shadowFit(s2, fit, big, 2048, 0.2);
    assert.ok(!f.whole);
    assert.ok(f.R >= Math.min(fit, big) - 1e-6, `covers what the view asks (${f.R.toFixed(1)} ≥ ${fit.toFixed(1)})`);
    assert.ok(f.R <= Math.max(12, fit * Math.SQRT2 * 1.15 * Math.SQRT2) + 1e-6, 'not far too big');
    if (last !== null && f.R !== last) changes++;
    last = f.R;
    R.push(f.R);
  }
  // a few steps each way (the old fit changed every frame of the move: 360 times)
  assert.ok(changes <= 16, `${changes} changes`);
  // standing still a metre either side of a step: no flicker
  const s3 = {};
  const flips = [];
  for (let k = 0; k < 40; k++) flips.push(shadowFit(s3, 60 + (k % 2 ? 1 : -1), big, 2048, 0.2).R);
  assert.equal(new Set(flips.slice(1)).size, 1);
});

test('a coarse chunk\'s ground laid on the fine ground: no metre-high step where the detail changes', () => {
  // a ground of soil (1) 5 voxels deep at h 1 (top at 5 m): one sample in 2³ solid makes the coarse
  // ground stand at 6 m (2 × 3), a metre over the fine
  const h = 1;
  const top = 5; // voxels 0..4 solid
  const fine = (x, y, z) => (y < top ? 1 : 0);
  const coarse = (X, Y, Z) => (fine(2 * X, 2 * Y + 1, 2 * Z) || fine(2 * X, 2 * Y, 2 * Z) ? 1 : 0);
  const m = meshChunk(coarse, [0, 0, 0, 8, 6, 8], { h, step: 2, groundOf: () => true });
  const ups = [];
  for (let v = 0; v < m.pos.length / 3; v++) if (m.nrm[v * 3 + 1] > 0.9 && m.pos[v * 3] > 3 && m.pos[v * 3] < 13 && m.pos[v * 3 + 2] > 3 && m.pos[v * 3 + 2] < 13) ups.push(v);
  assert.ok(ups.length > 4);
  const before = ups.reduce((s, v) => s + m.pos[v * 3 + 1], 0) / ups.length;
  assert.ok(before > top * h + 0.5, `the coarse ground stood over the fine (${before.toFixed(2)} m)`);
  const moved = snapToGround(m, () => top * h, h, () => true);
  assert.ok(moved >= ups.length);
  for (const v of ups) assert.ok(Math.abs(m.pos[v * 3 + 1] - (top * h - 0.04 * h)) < 1e-6, `on the fine ground, a hair under it (${m.pos[v * 3 + 1]})`);
  // a wall's side (not facing up) and what is not the ground are left
  const m2 = meshChunk(coarse, [0, 0, 0, 8, 6, 8], { h, step: 2, groundOf: () => true });
  assert.equal(snapToGround(m2, () => top * h, h, () => false), 0);
  // too far from the fine ground (a roof over it): left
  const m3 = meshChunk(coarse, [0, 0, 0, 8, 6, 8], { h, step: 2, groundOf: () => true });
  assert.equal(snapToGround(m3, () => top * h - 5, h, () => true), 0);
});

test('the leaves\' shadow reaches by the tier, the far one more than the laptop\'s', () => {
  const P = QUALITY_PRESETS;
  assert.ok(P.ultra.leafShadow >= P.high.leafShadow && P.high.leafShadow > P.medium.leafShadow && P.medium.leafShadow >= P.low.leafShadow);
  assert.ok(P.medium.leafShadow >= 45, 'never less than it was');
});
