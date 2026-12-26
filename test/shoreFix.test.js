// FEAT-344 (WP-SHOREFIX): the look bench's shore shot on high and medium. The beach drawn as a flat, smeared
// orange slab with a dithered band along its near edge (the sand's haze marched by the media pass at its layers'
// density along a grazing look), and vertical streaks up the water's bottom edge (the refraction's look-up of the
// scene behind clamped axis by axis off the screen's edge).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HAZE, sandHazeOf } from '../src/render/sand.js';
import { refrUv, WATER_SURFACE_GLSL } from '../src/render/waterOptics.js';

// the media pass's haze (render/media.js hazeAt) and the layers' (render/sand.js HAZE_FRAG) over flat sand, its
// streaks and gusts at 1, a fresh wind (8 m/s: the shore shot's): their optical depth seen from `eye` m over the
// sand at a point `dist` m off. slant: the media's factor on the extinction (1: as it was; |rd.y|: FEAT-344).
const d = sandHazeOf(1, 8), Hs = HAZE.hs[0], top = HAZE.top[0], K = 18;
const sigma = (hab) => (hab < 0 || hab > top ? 0 : d * Math.exp(-hab / Hs) * K);
function mediaDepth(eye, dist, slant) {
  const L = Math.hypot(eye, dist), sinA = eye / L, n = 4000;
  let tau = 0;
  // (only the last top / sinA m of the ray are in the sheet: marched finely there)
  const s0 = L - top / sinA, ds = (L - s0) / n;
  for (let i = 0; i < n; i++) tau += sigma(eye - (s0 + (i + 0.5) * ds) * sinA) * ds;
  return tau * (slant ? sinA : 1);
}
function layersDepth(layers) {
  let tau = 0;
  for (let k = 0; k < layers; k++) {
    const hh = top * Math.pow((k + 0.5) / layers, 1.6);
    const slab = (top / layers) * (1 + (0.6 * hh) / top);
    tau += d * Math.exp(-hh / Hs) * slab * K;
  }
  return tau;
}
const opacity = (tau) => 1 - Math.exp(-tau);

test('the sand haze marched along a grazing look: a slab without the slant, the layers\' veil with it', () => {
  // the shore shot: the eye ~2.4 m over the beach, the sand 10..40 m off
  for (const dist of [10, 20, 30, 40]) {
    const before = opacity(mediaDepth(2.4, dist, false)), after = opacity(mediaDepth(2.4, dist, true));
    if (dist >= 20) assert.ok(before > 0.75, `${dist} m: as it was, near opaque (${before.toFixed(2)})`);
    assert.ok(after < 0.35, `${dist} m: a veil the sand shows through (${after.toFixed(2)})`);
    // the same as the layers had it (high's 8, medium's 5), within their coarse spacing
    for (const n of [5, 8]) assert.ok(Math.abs(mediaDepth(2.4, dist, true) - layersDepth(n)) < 0.5 * layersDepth(n), `${dist} m, ${n} layers`);
  }
});

test('the media pass takes the ray\'s slant through the sheet (render/media.js hazeAt × |rd.y|)', async () => {
  const { MediaPass } = await import('../src/render/media.js');
  const fs = new MediaPass().quad.material.fragmentShader;
  const body = fs.slice(fs.indexOf('float hazeAt('), fs.indexOf('void stepAt('));
  assert.match(body, /return [^;]*\* gHazeSlant;/, 'hazeAt scaled by the slant');
  const main = fs.slice(fs.indexOf('void main()'));
  assert.match(main, /gHazeSlant = abs\(rd\.y\);/, 'the slant set from the ray before the march');
  assert.ok(main.indexOf('gHazeSlant = abs(rd.y);') < main.indexOf('stepAt('), 'before the steps');
});

test('the refraction off the screen\'s edge: mirrored back in, not clamped per axis (no streaks)', () => {
  const lo = 0.5 / 720, hi = 1 - lo;
  const clamp = (v) => Math.max(lo, Math.min(hi, v));
  // a column of pixels at the bottom edge, each bent to a point under the screen (the bed below it)
  const rows = [0.004, 0.008, 0.012, 0.016].map((y) => refrUv([0.4, y - 0.03], lo, hi));
  for (const p of rows) for (const v of p) assert.ok(v >= lo && v <= hi, 'on the copy');
  assert.equal(new Set(rows.map((p) => p[1])).size, rows.length, 'each row reads its own row');
  assert.equal(new Set([0.004, 0.008].map((y) => clamp(y - 0.03))).size, 1, 'as it was: one row for all (a streak)');
  // continuous across the edge, the same inside
  assert.ok(Math.abs(refrUv([0.4, lo - 1e-6], lo, hi)[1] - lo) < 1e-5);
  assert.deepEqual(refrUv([0.52, 0.47], lo, hi), [0.52, 0.47]);
  assert.ok(Math.abs(refrUv([1.01, 0.5], lo, hi)[0] - (2 * hi - 1.01)) < 1e-12, 'the right edge too');
  for (const v of refrUv([-5, 7], lo, hi)) assert.ok(v >= lo && v <= hi, 'past the whole copy: on it still');
  // the shader: the same look-up, no per-axis clamp of the bent point
  assert.ok(WATER_SURFACE_GLSL.includes('vec2 wRefrUv(vec2 uv, vec2 lo, vec2 hi) { return clamp(hi - abs(hi - (lo + abs(uv - lo))), lo, hi); }'));
  assert.match(WATER_SURFACE_GLSL, /uv = wRefrUv\(uv, lo, vec2\(1\.0\) - lo\);/);
  assert.doesNotMatch(WATER_SURFACE_GLSL, /uv = clamp\(uv, vec2\(0\.5\) \/ uWBehindRes/);
});
