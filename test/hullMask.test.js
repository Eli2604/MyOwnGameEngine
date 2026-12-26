// FEAT-320 (WP-SPLASH): no sea inside an open hull when the boat dips. The mask is the hull's own shape (src/sim/hullMask.js),
// the same path for every boat and ship; the water's shaders cut the sea where it says (src/render/waterOptics.js DRY_GLSL).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hullMask, maskHalf, inDry, wetLevel, MASK } from '../src/sim/hullMask.js';
import { rowBoatHull, boxHull, makeBody, placeAt, framePose, waterAboard } from '../src/sim/buoyancy.js';
import { DRY_GLSL, DRY_MAX, DRY_NX } from '../src/render/waterOptics.js';
import { WATER_UNIFORMS } from '../src/render/waterSurface.js';

test('the mask from a rowing boat’s hull: inside it dry, outside it, under its keel and over its gunwale not', () => {
  const hull = rowBoatHull({ length: 4.3, beam: 1.45, depth: 0.62 });
  const M = hullMask(hull);
  assert.equal(M.half.length, MASK.nx * MASK.ny);
  // (amidships, at its waterline and at its bottom boards: inside its half-breadth dry, out past it not)
  for (const y of [0.12, 0.25, 0.4, 0.55]) {
    const h = hull.half(0, y);
    assert.ok(inDry(M, 0, y, 0), `its middle at ${y} m`);
    assert.ok(inDry(M, 0, y, 0.85 * h), `near its side at ${y} m`);
    assert.ok(!inDry(M, 0, y, h + 0.05), `out past its side at ${y} m`);
    // (the table read as the shader reads it: within a few centimetres of the hull's own breadth)
    assert.ok(Math.abs(maskHalf(M, 0, y) - h) < 0.06, `${maskHalf(M, 0, y).toFixed(3)} m against ${h.toFixed(3)} m at ${y} m`);
  }
  assert.ok(!inDry(M, 0, -0.05, 0), 'under its keel: the sea');
  assert.ok(!inDry(M, 0, hull.sheer(0) + 0.3, 0), 'over its gunwale: the sea');
  assert.ok(!inDry(M, hull.x1 + 0.1, 0.3, 0) && !inDry(M, hull.x0 - 0.1, 0.3, 0), 'past its stem and its transom');
  // (fore and aft too: its transom wide, its stem fine)
  assert.ok(inDry(M, hull.x0 + 0.3, 0.4, 0.3), 'by its transom');
  assert.ok(!inDry(M, hull.x1 - 0.1, 0.4, 0.3), 'its fine stem: not 0.3 m out');
  // (water let in: the sea shows up to its level inside it, dry over that)
  assert.ok(!inDry(M, 0, 0.2, 0, 0.3) && inDry(M, 0, 0.4, 0, 0.3), 'the water aboard at 0.3 m');
});

test('a box hull’s mask is its box', () => {
  const M = hullMask(boxHull({ length: 6, beam: 2, depth: 1 }), { pad: 0 });
  for (const [x, y] of [[0, 0.2], [2.5, 0.8], [-2.5, 0.5]]) assert.ok(Math.abs(maskHalf(M, x, y) - 1) < 1e-6, `${x}, ${y}`);
  assert.equal(maskHalf(M, 3.1, 0.5), 0);
});

test('where the water is let in: dry, holed with water aboard (its level), swamped (no mask)', () => {
  const b = makeBody({ hull: { length: 4.3, beam: 1.45, depth: 0.62 }, material: 'wood' });
  placeAt(b, 0, 0, 0, 0);
  const P = framePose(b);
  assert.equal(wetLevel(b, P, waterAboard), -Infinity, 'dry: all of its inside hidden');
  b.water = 0.08;
  const y = wetLevel(b, P, waterAboard);
  assert.ok(y > 0 && y < 0.5, `water aboard: the sea shows up to ${y.toFixed(3)} m in it`);
  b.swamped = true;
  assert.equal(wetLevel(b, P, waterAboard), Infinity, 'swamped: the sea is in it');
});

test('the shaders’ part: the nearest hulls’ frames, boxes and tables as uniforms, a station a vec4', () => {
  assert.equal(MASK.ny, 4);
  assert.match(DRY_GLSL, /bool wDry\(vec3 p\)/);
  assert.match(DRY_GLSL, new RegExp(`uniform vec4 uWDryHalf\\[${DRY_MAX * DRY_NX}\\]`));
  assert.equal(WATER_UNIFORMS.uWDry.value.length, DRY_MAX);
  assert.equal(WATER_UNIFORMS.uWDryHalf.value.length, DRY_MAX * DRY_NX * 4);
});
