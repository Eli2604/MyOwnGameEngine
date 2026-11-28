import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloudLayer, cloudCover, cloudKind, cloudDensity, sunThroughClouds, cloudMap, MAP_N } from '../src/sim/clouds.js';
import { QUALITY_LEVELS, QUALITY_PRESETS } from '../src/render/quality.js';
import { cloudBlend, cloudTier, cloudNoise, NOISE_N, CLOUD_UNIFORMS, CLOUD_SKY_UNIFORMS, updateClouds, setCloudLight, SKY_CLOUDS_GLSL } from '../src/render/clouds.js';
import { FLASH, flashEnvelope, flashLight } from '../src/render/lightningFlash.js';
import { skyColors } from '../src/render/sky.js';
import { deepNight, WEATHER_SPELLS, TIMES } from '../src/ai/weatherMagic.js';
import { sunPosition } from '../src/sim/sky.js';

test('the cloud cover and kind come from the weather', () => {
  assert.ok(cloudCover({ sunshine: 1 }) < 0.2, 'a fair day: a few clouds');
  assert.ok(cloudCover({ sunshine: 0.2 }) > cloudCover({ sunshine: 0.8 }));
  assert.equal(cloudCover({ clouds: 0.4, sunshine: 0 }), 0.4, 'as set');
  assert.ok(cloudCover({ rain: 3 }) >= 0.75, 'rain falls from a covered sky');
  assert.ok(cloudCover({ hail: 10 }) >= 0.9);
  assert.ok(cloudCover({ fog: 0.85 }) >= 0.75, 'fog under a low sheet');
  assert.equal(cloudKind({}), 'cumulus');
  assert.equal(cloudKind({ rain: 3 }), 'stratus');
  assert.equal(cloudKind({ rain: 20 }), 'storm');
  assert.equal(cloudKind({ lightning: 2 }), 'storm');
  assert.equal(cloudKind({ fog: 0.8 }), 'stratus');
  assert.equal(cloudKind({ rain: 20, cloudKind: 'cumulus' }), 'cumulus', 'its own kind when set');
  // the rain's nimbus darker than a dry sheet; a storm towers and stands lower
  const dry = cloudLayer({ cloudKind: 'stratus' }), wet = cloudLayer({ rain: 6 }), storm = cloudLayer({ rain: 30, lightning: 3 });
  assert.ok(wet.dark > dry.dark);
  assert.ok(storm.thick > 4 * cloudLayer({}).thick && storm.dark > wet.dark && storm.base < cloudLayer({}).base);
  // the magicians' weather: the rain called is a storm sky all over, the sky cleared is nearly bare
  const rain = cloudLayer({ ...WEATHER_SPELLS.rainCall.set({}) });
  assert.equal(rain.kind, 'storm');
  assert.equal(rain.cover, 1);
  assert.ok(cloudLayer({ ...WEATHER_SPELLS.clearSky.set({}) }).cover <= 0.1);
  assert.ok(cloudLayer({ ...WEATHER_SPELLS.fogCall.set({}) }).cover > 0.7);
});

test('the map: tiled, its values spread evenly (the cover set is the share covered)', () => {
  const M = cloudMap();
  assert.equal(M.length, MAP_N * MAP_N * 4);
  for (const c of [0, 1]) {
    let below = 0;
    for (let i = 0; i < MAP_N * MAP_N; i++) if (M[i * 4 + c] < 64) below++;
    assert.ok(Math.abs(below / (MAP_N * MAP_N) - 0.25) < 0.01, `channel ${c}: a quarter under a quarter`);
  }
  // the field repeats with the map (scale × 16 m), less the slow change laid over it
  const L = { ...cloudLayer({ clouds: 0.5 }), drift: [0, 0] };
  let covered = 0, n = 0;
  for (let x = 0; x < 20000; x += 97) for (let z = 0; z < 20000; z += 89) (covered += cloudDensity(L, x, z) > 0.5 ? 1 : 0), n++;
  assert.ok(Math.abs(covered / n - 0.5) < 0.12, `half the sky covered at cover 0.5 (${(covered / n).toFixed(2)})`);
});

test('the shadow factor at a ground point: full sun in a gap, cut under a cloud, moving with the wind', () => {
  const W = { clouds: 0.5, windSpeed: 10, windDir: 0, cloudKind: 'cumulus' };
  const L = cloudLayer(W, 0);
  const sun = [0.36, 0.86, 0.36];
  // a point in a gap and one under a cloud (searched)
  let lit = null, shaded = null;
  for (let x = 0; x < 8000 && !(lit && shaded); x += 40) {
    const s = sunThroughClouds(L, x, 0, 500, sun);
    if (s === 1 && !lit) lit = x;
    if (s < 0.3 && !shaded) shaded = x;
  }
  assert.ok(lit != null && shaded != null, 'both found');
  const deep = sunThroughClouds(L, shaded, 0, 500, sun);
  assert.ok(deep >= 1 - (0.75 + 0.2 * L.dark) - 1e-9 && deep < 0.3, `never black under a cloud (${deep.toFixed(2)})`);
  // the shadow lies where the line to the sun meets the layer: higher up the slope it is displaced
  const k = L.base / sun[1];
  assert.equal(sunThroughClouds(L, shaded, 0, 500, sun), 1 - cloudDensity(L, shaded + sun[0] * k, 500 + sun[2] * k) * (0.75 + 0.2 * L.dark));
  // a minute on the same shadow has gone downwind with the layer
  const L2 = cloudLayer(W, 60);
  const dx = L2.drift[0] - L.drift[0];
  assert.ok(dx > 600);
  assert.ok(Math.abs(sunThroughClouds(L2, shaded - dx, 0, 500, sun) - deep) < 1e-6);
  // a storm's shadow is darker than a fair cloud's; the sun down: no shadow
  const S = cloudLayer({ rain: 30 }, 0);
  let min = 1;
  for (let x = 0; x < 4000; x += 50) min = Math.min(min, sunThroughClouds(S, x, 0, 0, sun));
  assert.ok(min < deep + 1e-9 && min < 0.15, `under the storm ${min.toFixed(2)}`);
  assert.equal(sunThroughClouds(L, shaded, 0, 500, [0.7, -0.1, 0.7]), 1);
});

test('the quality tiers: flat on the lowest two, a volume above, more of it with each level', () => {
  const T = Object.fromEntries(QUALITY_LEVELS.map((k) => [k, cloudTier(QUALITY_PRESETS[k])]));
  assert.equal(T.lowest.volume, false);
  assert.equal(T.low.volume, false);
  assert.equal(T.low.steps, 0, 'no march on the flat levels');
  for (const k of ['medium', 'high', 'ultra']) assert.equal(T[k].volume, true, k);
  for (const [a, b] of [['medium', 'high'], ['high', 'ultra']]) {
    assert.ok(T[b].steps > T[a].steps && T[b].light > T[a].light && T[b].res > T[a].res && T[b].range > T[a].range, `${b} over ${a}`);
  }
  assert.equal(T.medium.shafts, 0);
  assert.ok(T.high.shafts > 0 && T.ultra.shafts > T.high.shafts, 'the sun’s beams on high and ultra');
  assert.ok(T.medium.res <= 0.25 && T.medium.steps <= 16, 'the laptop’s volume is a small one');
  // the blend over the frames goes by the time, not the frame: the same lag at any frame rate
  assert.ok(Math.abs(cloudBlend(1 / 30) - 0.9) < 1e-9);
  assert.ok(Math.abs(cloudBlend(1 / 60) ** 2 - cloudBlend(1 / 30)) < 1e-9);
  assert.ok(cloudBlend(0.5) < 0.25, 'at 2 frames a second little of the last frame is kept');
  assert.ok(cloudBlend(1 / 30, true) < cloudBlend(1 / 30), 'lightning shows at once');
  // a preset without the fields: flat
  assert.equal(cloudTier({}).volume, false);
  // the noise the volume is worn away by: small, in bytes, not flat
  const N = cloudNoise();
  assert.equal(N.length, NOISE_N ** 3);
  let lo = 255, hi = 0;
  for (const v of N) (lo = Math.min(lo, v)), (hi = Math.max(hi, v));
  assert.ok(lo < 40 && hi > 200);
  // the shaders: no loop with a constant bound over the noise (the map is a texture)
  assert.ok(!/for \(int o = 0; o < \d/.test(SKY_CLOUDS_GLSL));
});

test('the uniforms follow the weather: the layer, its light by day and by night', () => {
  updateClouds({ time: 12, rain: 30, lightning: 2, windSpeed: 14 }, 10, { x: 0, y: 1, z: 0, copy() {} });
  assert.equal(CLOUD_UNIFORMS.uCloudCover.value, cloudLayer({ rain: 30, lightning: 2 }).cover);
  assert.ok(CLOUD_SKY_UNIFORMS.uCloudThick.value > 2000, 'a storm towers');
  updateClouds({ rain: 30 }, 10, null);
  assert.equal(CLOUD_UNIFORMS.uCloudCover.value, 0, 'no clock, no sky: none');
  setCloudLight([0, -0.4, 1], CLOUD_SKY_UNIFORMS.uCloudLight.value, CLOUD_SKY_UNIFORMS.uCloudAmbTop.value.clone(), CLOUD_SKY_UNIFORMS.uCloudHaze.value.clone());
  assert.ok(CLOUD_SKY_UNIFORMS.uCloudLightDir.value.y > 0, 'lit from above the horizon, whatever is given');
});

test('a lightning flash is capped: no brighter than a clear noon and a quarter, whatever the exposure', () => {
  for (const exposure of [1, 1.35, 1.7]) {
    for (const sun of [0, 0.12, 0.6, 2.4]) {
      for (const k of [0.1, 0.5, 1, 3]) {
        const F = flashLight(k, { exposure, sun, hemi: 0.4 });
        assert.ok(F.sun * exposure <= Math.max(FLASH.cap, sun * exposure) + 1e-9, `direct ${F.sun} × ${exposure}`);
        assert.ok(F.sun >= sun, 'never less than there is');
        assert.ok((F.hemi - 0.4) * exposure <= FLASH.fill + 1e-9, 'a little from all round');
        assert.ok(F.sky * exposure <= FLASH.sky + 1e-9 && F.sky <= 0.3);
      }
    }
  }
  // (what it was: the hemisphere + 5 at the night's exposure 1.7, a point light of 56000 over the strike)
  const night = flashLight(1, { exposure: 1.7, sun: 0.12, hemi: 0.42 });
  assert.ok(night.sun < 2 && night.hemi < 1);
  assert.equal(flashLight(0, { exposure: 1.7, sun: 0.12, hemi: 0.42 }).sun, 0.12);
  // short, two strokes, over when its time is
  assert.equal(flashEnvelope(0, 0.3), 1);
  assert.ok(flashEnvelope(0.15, 0.3) < 0.2, 'the gap between the strokes');
  assert.ok(flashEnvelope(0.2, 0.3) > 0.5);
  assert.equal(flashEnvelope(0.3, 0.3), 0);
  assert.equal(flashEnvelope(-1, 0.3), 0);
});

test('the conjured night is the clock’s night: the deep of it, navy not mauve', () => {
  for (const season of ['summer', 'winter', 'spring']) {
    const W = { season, time: 15 };
    const t = deepNight(W);
    const low = sunPosition(W, t).elevation;
    for (let h = 0; h < 24; h += 0.5) assert.ok(sunPosition(W, h).elevation >= low - 0.2, `${season}: ${t} is the lowest`);
    assert.equal(WEATHER_SPELLS.timeShift.set(W, [0, 0, 1], { to: 'night' }).time, t);
    // the sky there: blue over red in zenith, horizon and glow (the mauve of dusk is gone)
    const C = skyColors(low);
    for (const k of ['zenith', 'horizon', 'glow']) assert.ok(C[k].b >= C[k].r * 1.8 || C[k].b < 1e-4, `${season} ${k}: ${C[k].getHexString()}`);
  }
  assert.equal(WEATHER_SPELLS.timeShift.set({}, [0, 0, 1], { to: 'dusk' }).time, TIMES.dusk);
  // and all through the night's twilight (the sun 10° under and lower) no red over the blue
  for (let el = -18; el <= -10; el += 1) {
    const C = skyColors(el);
    assert.ok(C.glow.b >= C.glow.r * 1.8 || C.glow.b < 1e-4, `${el}°: ${C.glow.getHexString()}`);
  }
});

test('the volume’s jitter is blue noise, held over slow frames while the light is steady (the office film’s dither)', async () => {
  const { blueNoise, BLUE_N, cloudHold, CLOUD_HOLD, CloudRenderer } = await import('../src/render/clouds.js');
  const b = blueNoise();
  assert.equal(b.length, BLUE_N * BLUE_N);
  // every value as often as the others (a flat histogram)...
  const h = new Array(8).fill(0);
  for (const v of b) h[v >> 5]++;
  for (const n of h) assert.ok(Math.abs(n - b.length / 8) <= 2, h.join(' '));
  // ...and neighbours far apart (blue: no clumps, no lattice; white noise ~85 of 256)
  let d = 0;
  for (let y = 0; y < BLUE_N; y++) for (let x = 0; x < BLUE_N; x++) d += Math.abs(b[y * BLUE_N + x] - b[y * BLUE_N + ((x + 1) % BLUE_N)]);
  assert.ok(d / b.length > 92, `mean neighbour difference ${(d / b.length).toFixed(1)}`);
  // at 2 frames a second the frames before are held while the light stays; when it changes, it follows
  assert.ok(cloudHold(0.5) >= CLOUD_HOLD && cloudHold(1 / 30) === cloudBlend(1 / 30));
  assert.ok(cloudHold(0.5, false, true) < 0.25 && cloudHold(0.5, true) < 0.25);
  // the shader: the blue noise turned per frame (no interleaved gradient noise), the edge's history kept
  const fs = new CloudRenderer({}).material.fragmentShader;
  assert.match(fs, /texture2D\(uBlue/);
  assert.doesNotMatch(fs, /52\.9829189/);
  assert.match(fs, /uBlend \* uEdgeKeep/);
  // the dome reads the picture through a tent of four taps
  assert.match(SKY_CLOUDS_GLSL, /uCloudTexel \* 0\.75/);
});

test('the night sky by tier: the laptop’s medium draws fewer stars, fewer meteors and curtains', async () => {
  const { SKY_TIERS } = await import('../src/render/nightSky.js');
  assert.deepEqual(Object.keys(SKY_TIERS), QUALITY_LEVELS);
  for (let i = 1; i < QUALITY_LEVELS.length; i++) {
    const a = SKY_TIERS[QUALITY_LEVELS[i - 1]], b = SKY_TIERS[QUALITY_LEVELS[i]];
    for (const k of Object.keys(b)) assert.ok(a[k] >= b[k], `${QUALITY_LEVELS[i - 1]}.${k} below ${QUALITY_LEVELS[i]}`);
  }
  assert.ok(SKY_TIERS.medium.aurora <= 2 && SKY_TIERS.medium.meteors <= 4 && SKY_TIERS.medium.starMag <= 5.5);
});
