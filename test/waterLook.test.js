import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FIREFLY, FIREFLY_CAP, FIREFLY_FLOOR, FIREFLY_SPECKLE, fireflyGuard, fireflySafe } from '../src/render/post.js';
import { QUALITY_PRESETS, QUALITY_LEVELS } from '../src/render/quality.js';
import { SPLASH_R, splashCover } from '../src/render/castleCourt.js';

// The water's look (the fourth pass): the frame's firefly guard, the castle pond's splashes,
// the ships' waterline, the beach's sand and strand, the submarine's lines.

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

test('the firefly guard: NaN is black, +Inf and the hottest capped (hue kept), what is in range untouched', () => {
  assert.deepEqual(fireflySafe([NaN, 1, 1]), [0, 0, 0]);
  const inf = fireflySafe([Infinity, Infinity, Infinity]);
  assert.ok(Math.abs(lum(inf) - FIREFLY_CAP) < 1e-6, `${lum(inf)}`);
  const hot = fireflySafe([500, 250, 100]);
  assert.ok(Math.abs(lum(hot) - FIREFLY_CAP) < 1e-6);
  assert.ok(Math.abs(hot[0] / hot[1] - 2) < 1e-9 && Math.abs(hot[1] / hot[2] - 2.5) < 1e-9, 'its hue kept');
  assert.deepEqual(fireflySafe([0.4, 2.5, 7]), [0.4, 2.5, 7]);
  assert.deepEqual(fireflySafe([-1, 0.5, 0.2]), [0, 0.5, 0.2]);
});

test('the firefly guard: a lone hot pixel is pulled down to its neighbours; a patch of light and a glint keep theirs', () => {
  const dark = [[0.05, 0.06, 0.1], [0.04, 0.05, 0.08], [0.06, 0.07, 0.1], [0.05, 0.05, 0.09]];
  // one stray sample, 40 × white among a night's sea
  const lone = fireflyGuard([40, 40, 40], dark);
  assert.ok(lum(lone) <= FIREFLY_FLOOR + 1e-9, `${lum(lone)}`);
  // (still a white point: a glint on the water stays one)
  assert.ok(lum(lone) >= FIREFLY_FLOOR - 1e-9);
  // in a patch as hot as it (a fire, the sun on metal): kept whole
  const patch = [[30, 28, 20], [35, 30, 22], [28, 26, 20], [32, 30, 21]];
  assert.deepEqual(fireflyGuard([34, 30, 22], patch), [34, 30, 22]);
  // a value not a number among its neighbours: black, it does not spread
  assert.deepEqual(fireflyGuard([NaN, NaN, NaN], patch), [0, 0, 0]);
  // a neighbour that is NaN or +Inf does not let a pixel through: made safe first
  const withBad = fireflyGuard([1e5, 1e5, 1e5], [[NaN, 0, 0], [0.1, 0.1, 0.1], [0.1, 0.1, 0.1], [0.1, 0.1, 0.1]]);
  assert.ok(lum(withBad) <= FIREFLY_FLOOR + 1e-9);
  // the speckle test off (the low tiers): the cap alone
  assert.ok(Math.abs(lum(fireflyGuard([40, 40, 40], dark, { speckle: 0 })) - 40) < 1e-9);
  assert.ok(FIREFLY_SPECKLE >= 2 && FIREFLY_CAP >= 16);
});

test('the firefly guard sits before the bloom, tests NaN by its bits, and is on at every tier (its speckle test above low)', () => {
  const src = readFileSync(new URL('../src/render/post.js', import.meta.url), 'utf8');
  const at = (s) => src.indexOf(s);
  assert.ok(at('composer.addPass(this.groundFog)') < at('composer.addPass(this.firefly)'));
  assert.ok(at('composer.addPass(this.firefly)') < at('composer.addPass(this.bloom)'));
  assert.match(FIREFLY.fragmentShader, /floatBitsToUint/);
  assert.doesNotMatch(FIREFLY.fragmentShader, /isnan\s*\(/, "(D3D folds isnan away: 'value cannot be NaN')");
  for (const k of ['tDiffuse', 'uTexel', 'uCap', 'uSpeckle', 'uFloor']) assert.ok(FIREFLY.uniforms[k], k);
  for (const L of QUALITY_LEVELS) assert.ok(QUALITY_PRESETS[L].firefly >= 1, L);
  for (const L of ['ultra', 'high', 'medium']) assert.equal(QUALITY_PRESETS[L].firefly, 2, L);
});

test("the castle pond's jets land in a splash: broken white water, rings running out, no disc", () => {
  const seed = 0.11;
  const N = 64;
  // its rim: nothing (no disc's edge)
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    assert.equal(splashCover(Math.cos(a) * SPLASH_R * 0.999, Math.sin(a) * SPLASH_R * 0.999, 1.3, seed) < 0.02, true);
    assert.equal(splashCover(Math.cos(a) * SPLASH_R * 1.1, Math.sin(a) * SPLASH_R * 1.1, 1.3, seed), 0);
  }
  for (const t of [0.4, 1.7, 3.2]) {
    // the foot: churned, broken: some of it white, some open water, not one solid white
    const core = [];
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++) {
        const x = ((i + 0.5) / N - 0.5) * SPLASH_R * 0.5, z = ((j + 0.5) / N - 0.5) * SPLASH_R * 0.5;
        if (Math.hypot(x, z) < SPLASH_R * 0.2) core.push(splashCover(x, z, t, seed));
      }
    const white = core.filter((v) => v > 0.6).length / core.length;
    const open = core.filter((v) => v < 0.15).length / core.length;
    assert.ok(white > 0.15 && white < 0.9, `t ${t}: white ${white.toFixed(2)}`);
    assert.ok(open > 0.05, `t ${t}: open ${open.toFixed(2)}`);
    // out from it, along a line: rings (more than one rise and fall of white)
    const prof = [];
    for (let i = 0; i <= 200; i++) {
      const r = SPLASH_R * (0.3 + 0.65 * (i / 200));
      let m = 0;
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        m = Math.max(m, splashCover(Math.cos(a) * r, Math.sin(a) * r, t, seed));
      }
      prof.push(m);
    }
    let peaks = 0;
    for (let i = 2; i < prof.length - 2; i++) if (prof[i] > 0.25 && prof[i] >= prof[i - 1] && prof[i] > prof[i + 1] && prof[i] >= prof[i - 2] && prof[i] > prof[i + 2]) peaks++;
    assert.ok(peaks >= 2, `t ${t}: ${peaks} rings`);
    // a ring is broken along its round: its whiteness varies round it
    // (the youngest of its three rings: the whitest)
    const ph = Math.min(...[0, 1, 2].map((k) => (t * 0.9 + k / 3 + seed) % 1));
    const ringR = SPLASH_R * (0.16 + 0.78 * ph);
    const round = [];
    for (let k = 0; k < 90; k++) {
      const a = (k / 90) * Math.PI * 2;
      round.push(splashCover(Math.cos(a) * ringR, Math.sin(a) * ringR, t, seed));
    }
    assert.ok(Math.max(...round) - Math.min(...round) > 0.3, `t ${t}: the ring unbroken`);
  }
  // it moves: the rings run out
  assert.notEqual(splashCover(0.2, 0.05, 0.5, seed), splashCover(0.2, 0.05, 0.8, seed));
  const src = readFileSync(new URL('../src/render/castleCourt.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /CircleGeometry\(0\.22/, 'no flat disc where a jet lands');
});

test("a lightning flash through a world camera is capped by the camera's exposure too (the kraken's white blobs at night)", async () => {
  const { flashLight, flashExposure, FLASH } = await import('../src/render/lightningFlash.js');
  assert.equal(flashExposure(1.7, 1), 1.7);
  assert.ok(Math.abs(flashExposure(1.7, 2.46) - 1.7 * 2.46) < 1e-12);
  // (a camera that darkens the frame does not let the flash brighten)
  assert.equal(flashExposure(1.7, 0.5), 1.7);
  assert.equal(flashExposure(1.7, NaN), 1.7);
  // the night's intro shot: tone mapping 1.7, the camera ×2.46: what a lit face gets, as it is
  // seen (× the exposure the frame goes through), is no more than the cap
  const e = flashExposure(1.7, 2.46);
  const F = flashLight(1, { exposure: e, sun: 0.02, hemi: 0.6 });
  assert.ok(F.sun * 1.7 * 2.46 <= FLASH.cap + 1e-9, `${F.sun * 1.7 * 2.46}`);
  const old = flashLight(1, { exposure: 1.7, sun: 0.02, hemi: 0.6 });
  assert.ok(old.sun * 1.7 * 2.46 > FLASH.cap * 2, 'the camera\'s gain left out, it was over twice the cap');
  const src = readFileSync(new URL('../src/render/view.js', import.meta.url), 'utf8');
  assert.match(src, /flashExposure\(this\.renderer\.toneMappingExposure, cineGain\)/);
});
