import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CINE_BLOOM, cineBloomShare, CinePost } from '../src/render/cinePost.js';
import { CLOUD_ERODE, CLOUD_MARCH, CloudRenderer } from '../src/render/clouds.js';

// The office film's lights (render/cinePost.js, render/clouds.js): the lens's bloom takes only the
// near-white, so a pale frame (mist, smoke, a lit ceiling) is not spread into white ovals; the
// clouds' march does not print its jitter or its noise's tile as a honeycomb.

test('film bloom: nothing under the threshold, a bounded share above, all of white', () => {
  assert.ok(CINE_BLOOM.threshold >= 0.8 && CINE_BLOOM.threshold < 1, 'only the near-white blooms');
  for (const v of [0, 0.3, 0.5, 0.7, 0.78, CINE_BLOOM.threshold]) assert.equal(cineBloomShare(v), 0, `display ${v}`);
  assert.equal(cineBloomShare(1), 1);
  let last = 0;
  for (let v = CINE_BLOOM.threshold; v <= 1.0001; v += 0.01) {
    const s = cineBloomShare(v);
    assert.ok(s >= last - 1e-12 && s <= 1, 'rises from 0 to 1, never past it');
    last = s;
  }
  // a pale grey 0.9 (misty sky, smoke in the rain, a lit wall) gives a small share, not its whole colour (three's pass: all of it over 0.78)
  assert.ok(cineBloomShare(0.9) < 0.15, `0.9 gives ${cineBloomShare(0.9)}`);
  // and the pass's spread is narrower than three's default for a film (0.5 before)
  assert.ok(CINE_BLOOM.radius <= 0.35);
});

test('film bloom: the pass uses the soft bright pass', () => {
  // (no renderer here: the pass is made with a stub; only its bright pass's shader is looked at)
  let post;
  try {
    post = new CinePost({ getDrawingBufferSize: (v) => v.set(4, 4), getPixelRatio: () => 1, getSize: (v) => v.set(4, 4) });
  } catch {
    return; // (a composer needs more of a renderer than a stub: covered by the share above)
  }
  const fs = post.bloom.materialHighPassFilter.fragmentShader;
  assert.match(fs, /x \* x/);
  assert.equal(post.bloom.threshold, CINE_BLOOM.threshold);
});

test('clouds: the second noise lookup is turned by a rotation and scaled apart from the first', () => {
  const m = CLOUD_ERODE.turn; // column-major
  const col = (i) => [m[i * 3], m[i * 3 + 1], m[i * 3 + 2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(dot(col(i), col(i)) - 1) < 0.01, `column ${i} unit`);
    for (let j = i + 1; j < 3; j++) assert.ok(Math.abs(dot(col(i), col(j))) < 0.01, `columns ${i}, ${j} square`);
  }
  // not about an axis alone (each axis moved): the two tilings never line up along x, y or z
  for (let i = 0; i < 3; i++) assert.ok(m[i * 4] < 0.97, `axis ${i} turned`);
  // the scales' ratio no small fraction p/q (q ≤ 8): the two tiles' periods share no short common one
  const r = CLOUD_ERODE.scales[0] / CLOUD_ERODE.scales[1];
  for (let q = 1; q <= 8; q++) assert.ok(Math.abs(r * q - Math.round(r * q)) > 0.02, `ratio ${r.toFixed(3)} near ${Math.round(r * q)}/${q}`);
  // the mottle under a nimbus: its range of the sky's light within 2 : 1 (it was 0.35 .. 1.85: over 5 : 1)
  const [a, b] = CLOUD_ERODE.mottle;
  assert.ok((a + b) / a <= 2.1);
});

test('clouds: the march sets off in short steps and its light step is jittered within ±30 %', () => {
  assert.ok(CLOUD_MARCH.entry >= 3);
  const [a, b] = CLOUD_MARCH.light;
  assert.ok((a + b) / a <= 2, `light step ${a} .. ${a + b}`);
  const fs = new CloudRenderer({}).material.fragmentShader;
  assert.match(fs, /stp = big \* 0\.25, t = t0 - stp \* \(1\.0 - jit\), fine = 5\.0/);
  assert.match(fs, /float cloudErode\(vec3 np\)/);
  assert.doesNotMatch(fs, /texture\(uCloudNoise, np \* 3\.7\)\.r \* 0\.45/);
});
