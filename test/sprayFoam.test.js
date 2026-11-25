import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sprayFoamAt, SPRAY_FOAM_GLSL } from '../src/render/ocean.js';
import { krakenFoam } from '../src/render/kraken.js';

// the shader's value noise (render/ocean.js oNoise), in JS
const fr = (v) => v - Math.floor(v);
const hash = (x, y) => fr(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

test('a spot of white water on the sea is broken white water, not a solid disc: holes through it, a ragged edge', () => {
  // (the biggest: round the kraken's mantle awash, 13.5 m; an arm's, 4 m; a wave's on a face, 1.5 m)
  for (const r of [13.5, 4, 1.5]) {
    const spot = [[100, 200, r, 0.9]];
    let inside = 0, holes = 0, solid = 0;
    const reach = new Array(24).fill(0);
    for (let iy = -40; iy <= 40; iy++)
      for (let ix = -40; ix <= 40; ix++) {
        const x = (ix / 40) * 1.3 * r, z = (iy / 40) * 1.3 * r;
        const f = sprayFoamAt(spot, 100 + x, 200 + z, 12, noise);
        const d = Math.hypot(x, z);
        if (f > 0.15) {
          const a = Math.floor(((Math.atan2(z, x) + Math.PI) / (2 * Math.PI)) * 24) % 24;
          reach[a] = Math.max(reach[a], d / r);
        }
        if (d < 0.7 * r) {
          inside++;
          if (f < 0.3 * 0.9) holes++;
          if (f > 0.8 * 0.9) solid++;
        }
      }
    assert.ok(holes / inside > 0.15, `r ${r}: holes and streaks through it (${((100 * holes) / inside).toFixed(0)} % of its middle)`);
    assert.ok(solid / inside < 0.6, `r ${r}: not one white sheet (${((100 * solid) / inside).toFixed(0)} % full white)`);
    const lo = Math.min(...reach), hi = Math.max(...reach);
    assert.ok(hi - lo > 0.2, `r ${r}: its edge ragged (reach ${lo.toFixed(2)}–${hi.toFixed(2)} of its radius)`);
    const mid = reach.slice().sort((a, b) => a - b)[12];
    assert.ok(hi < 1.45 && mid > 0.5 && mid < 1.15, `r ${r}: about its radius (${lo.toFixed(2)}–${mid.toFixed(2)}–${hi.toFixed(2)})`);
  }
  // (the shader the same: the spot's own frame, two scales of noise, the ring, the holes)
  for (const s of ['float n = oNoise(q + uTime * 0.05) * 0.6 + oNoise(q * 3.1 - uTime * 0.11) * 0.4;', 'float holes = smoothstep(', 'float ring = mix(']) assert.ok(SPRAY_FOAM_GLSL.includes(s), s);
});

test("the kraken's white water: spots where its arms break the surface, the strongest few", () => {
  // an arm coming up through the sea at 10 (a point under, the next over), its mantle under
  const arm = { n: 3, x: [0, -2, 0, 0, 1, 0, 0, 3, 0], v: [0, 0, 0, 0, 6, 0, 0, 6, 0], rad: [1.2, 1, 0.8] };
  const K = { arms: [arm], p: [0, -40, 0], A: [1, 0, 0], size: 30 };
  const W = [new Float32Array(3)];
  const F = krakenFoam(K, W, 0);
  assert.equal(F.length, 1);
  const [x, z, r, s] = F[0];
  assert.ok(Math.abs(x) < 1e-9 && Math.abs(z) < 1e-9 && r > 2 && r < 6 && s > 0.5 && s <= 0.95, JSON.stringify(F[0]));
});
