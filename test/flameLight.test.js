import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flameSize, flameAdapt, sceneWhite, SMOKE_LIT, FLAME_MAX_SIZE, FLAME_SAT } from '../src/render/flames.js';

test('a flame against the scene\'s light: orange by day, as bright as ever at night; smoke and mist lit as a matt thing', () => {
  // (the spell hall's afternoon: sun 1.8, sky 1.2, exposure 1; a night: the moon's 0.15, the sky's 0.35, the eye open 2.5)
  const day = sceneWhite(1.8, 1.2), night = sceneWhite(0.15, 0.35);
  assert.equal(flameAdapt(night, 2.5), 1, 'at night the flames as they were');
  const k = flameAdapt(day, 1);
  assert.ok(k < 0.5 && k > 0.3, `by day ~0.4 of it (${k.toFixed(2)})`);
  // a deep fire's flames converge on FLAME_SAT x their colour: by day under ~2 (yellow-orange through the tone mapping), not 4 (white)
  assert.ok(FLAME_SAT * k < 2);
  // a sunlit mist: a light grey, under the bloom's knee (0.5 of its threshold 1), not a white mass
  assert.ok(SMOKE_LIT * day * 0.92 < 0.55 && SMOKE_LIT * day > 0.4, `mist ${(SMOKE_LIT * day).toFixed(2)}`);
  assert.ok(SMOKE_LIT * night < 0.15, 'and as dark as the night, at night');
});

test('a flame particle no wider than FLAME_MAX_SIZE: more of them on a coarse air grid, as much flame', () => {
  assert.deepEqual(flameSize(0.1, 1), [0.1 * 2.1, 1], 'a fine grid as it was');
  const [s, k] = flameSize(0.5, 1);
  assert.equal(s, FLAME_MAX_SIZE);
  assert.ok(Math.abs(s * s * k - (0.5 * 2.1) ** 2) < 1e-9, 'count x size² kept');
});
