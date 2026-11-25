import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gerstnerAt, riseOver, OCEAN_RISE_GLSL } from '../src/render/ocean.js';
import { waveSpectrum } from '../src/sim/buoyancy.js';

// the open sea's waves as the Ocean sets them (render/ocean.js setWeather: uWaves, uSteep)
function sea(windSpeed) {
  const sp = waveSpectrum({ windSpeed, windDir: 30 });
  const waves = sp.waves.slice(0, 8).map((w) => ({ x: w.dx, y: w.dz, z: w.k, w: w.amp }));
  const steep = 0.35 + 0.45 * Math.min(1, windSpeed / 12);
  return { waves, steep };
}

test("what is drawn on the sea (the ships' wet band, a torpedo's track) sits on the drawn surface: the waves' sideways shift taken in", () => {
  for (const U of [8, 14, 22]) {
    const { waves, steep } = sea(U);
    let worst = 0, flat = 0, n = 0;
    const d = [0, 0, 0];
    for (let i = 0; i < 400; i++) {
      // a point of the sea, where the waves carry it, and the height found over that place
      const px = (i * 37.3) % 300, pz = (i * 91.7) % 300, t = i * 0.41;
      gerstnerAt(waves, steep, t, px, pz, d);
      const X = px + d[0], Z = pz + d[2];
      const y = riseOver(waves, steep, t, X, Z);
      worst = Math.max(worst, Math.abs(y - d[1]));
      // (without the shift: the rise straight over the place, as before)
      let y0 = 0;
      waves.forEach((w, k) => (y0 += w.w * Math.sin(w.z * (w.x * X + w.y * Z) - Math.sqrt(9.81 * w.z) * t + k * 1.7)));
      flat += Math.abs(y0 - d[1]);
      n++;
    }
    const Hs = waveSpectrum({ windSpeed: U }).Hs;
    assert.ok(worst < 0.03 * Hs + 0.02, `wind ${U}: within a few cm of the drawn sea (worst ${worst.toFixed(3)} m, Hs ${Hs.toFixed(2)})`);
    assert.ok(flat / n > 5 * (worst + 0.005), `wind ${U}: the old height was off further (mean ${(flat / n).toFixed(3)} m)`);
  }
});

test('the GLSL search is the same as the JS one (its steps, its shift)', () => {
  assert.match(OCEAN_RISE_GLSL, /vec3 oceanDisp\(vec2 xz\)/);
  assert.match(OCEAN_RISE_GLSL, /for \(int i = 0; i < 4; i\+\+\) d = oceanDisp\(xz - d\.xz\);/);
  // (a calm: no waves, flat)
  assert.equal(riseOver([], 0.5, 3, 10, 10), 0);
});
