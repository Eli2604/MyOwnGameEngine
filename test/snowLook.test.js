import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { QUALITY_LEVELS, QUALITY_PRESETS } from '../src/render/quality.js';
import {
  SNOW_LOOK, snowTier, detailWeight, luminance, snowAlbedo, highSunK, coverShare, coverShows, cellExtras, roadNear, edgeCells,
} from '../src/render/snowLook.js';
import { SnowRenderer } from '../src/render/snow.js';
import { MATERIALS } from '../src/sim/materials.js';
import { newCar } from '../src/sim/cars.js';
import { carWinter, stepOneCar, brushSnow } from '../src/sim/carWinter.js';
import { CarWinterRenderer, nookCushions, nookDepth } from '../src/render/carWinter.js';
import { mat } from '../src/render/materials.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { stepSnow } from '../src/sim/snow.js';
import { SCENARIOS } from './scenes.js';

/**
 * Snow that holds up close (FEAT-362, AAA-16; render/snowLook.js, render/snow.js, src/files/rules/snow.json): the close
 * layer by tier and distance, its albedo and light, thin cover, grey by traffic and roads, its own edge, the car's nooks.
 */

/** The snow's fragment and vertex shader as compiled (three's physical, the chunks as the view patches them). */
function compiled(m) {
  const sh = { vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader, uniforms: {} };
  m.onBeforeCompile(sh, null);
  return sh;
}

test('the close layer: a level per tier (finer up the tiers), a define of the snow\'s programs, fading from near to far', () => {
  let prev = Infinity;
  for (const L of QUALITY_LEVELS) {
    const T = snowTier(L);
    assert.equal(QUALITY_PRESETS[L].snowLook, T, `${L}: the tier's section`);
    assert.ok(T.detail <= prev, `${L}: no finer than the tier above`);
    prev = T.detail;
    if (T.detail > 0) {
      assert.ok(T.far > T.near, `${L}: fades out past its near`);
      assert.equal(detailWeight(0, T), 1, 'whole at the feet');
      assert.ok(detailWeight((T.near + T.far) / 2, T) > 0 && detailWeight((T.near + T.far) / 2, T) < 1, 'fading between');
      assert.equal(detailWeight(T.far + 1, T), 0, 'gone past far: the macro only');
      for (let d = 0; d < T.far; d += 5) assert.ok(detailWeight(d + 5, T) <= detailWeight(d, T), 'never growing with distance');
    } else assert.equal(detailWeight(1, T), 0, `${L}: none`);
  }
  assert.ok(snowTier('ultra').detail === 3 && snowTier('lowest').detail === 0);
  const R = new SnowRenderer(new THREE.Group());
  const keys = new Set();
  for (const L of QUALITY_LEVELS) {
    R.setTier(QUALITY_PRESETS[L].snowLook);
    assert.equal(R.material.defines.SNOW_DETAIL, snowTier(L).detail);
    assert.equal(R.steepMaterial.defines.SNOW_DETAIL, snowTier(L).detail);
    assert.deepEqual([R.uniforms.uSnowFade.value.x, R.uniforms.uSnowFade.value.y], [snowTier(L).near, snowTier(L).far]);
    keys.add(R.material.customProgramCacheKey());
  }
  assert.equal(keys.size, new Set(QUALITY_LEVELS.map((L) => snowTier(L).detail)).size, 'a program per detail level');
  const f = compiled(R.material).fragmentShader;
  for (const k of ['float snowDetail(', '#if SNOW_DETAIL >= 2', '#if SNOW_DETAIL >= 3', 'uSnowFade', 'length(vViewPosition)']) assert.ok(f.includes(k), k);
  // the macro (far) is there on every tier
  assert.ok(/alb \*= 1\.0 - [\d.]+ \* mac;/.test(f), 'the calm macro variation far off');
});

test('its albedo physical: fresh snow ~0.8-0.9 (never 1), packed, wet and dirty snow darker; in the shader as in the rules', () => {
  const [lo, hi] = SNOW_LOOK.albedo.freshLum;
  const fresh = luminance(SNOW_LOOK.albedo.fresh);
  assert.ok(lo >= 0.75 && hi <= 0.92 && fresh >= lo && fresh <= hi, `fresh ${fresh.toFixed(3)}`);
  assert.ok(SNOW_LOOK.albedo.fresh[2] >= SNOW_LOOK.albedo.fresh[0], 'a little more of the blue');
  for (const [p, w, d] of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1]]) assert.ok(luminance(snowAlbedo(p, w, d)) < fresh, `${p} ${w} ${d}: darker`);
  assert.deepEqual(snowAlbedo(0, 0, 0), SNOW_LOOK.albedo.fresh);
  const f = compiled(new SnowRenderer(new THREE.Group()).material).fragmentShader;
  assert.ok(f.includes(`const vec3 SNOW_FRESH = vec3(${SNOW_LOOK.albedo.fresh.join(', ')});`), 'the shader\'s fresh the rules\'');
  // (and its direct light eased under a high sun: AAA-16 (1))
  assert.equal(highSunK(Math.sin((20 * Math.PI) / 180)), 1, 'a low sun: as it is');
  const k = highSunK(1);
  assert.ok(k < 1 && k >= 0.85, `a noon sun: × ${k}`);
});

test('its light: the shade blue (the sky\'s light tinted), a glow through it, glints clamped, after each sun light', () => {
  const T = SNOW_LOOK.light.shadowTint;
  assert.ok(T[2] > T[1] && T[1] > T[0] && T[0] < 1, 'blue');
  const R = new SnowRenderer(new THREE.Group());
  const f = compiled(R.material).fragmentShader;
  const end = f.indexOf('#include <lights_fragment_end>'), tint = f.indexOf('reflectedLight.indirectDiffuse *= SNOW_SKY_TINT;');
  assert.ok(end > 0 && tint > end, 'the sky\'s light tinted after the lights');
  // (the lights' chunk spelt out: the sun's block was looked for in the unexpanded #include and never drawn)
  const suns = f.split('vec3 snowUp = ').length - 1;
  assert.ok(suns >= 1, `the sun's block in its loops (${suns})`);
  assert.ok(f.includes('min(gs, SNOW_GLINT_MAX)'), 'a glint clamped (no firefly for the temporal AA)');
  assert.ok(f.includes('floor(sp * '), 'the facets fixed in the world (no swim)');
});

test('thin snow: the ground shows through in specks, the cover whole by a few centimetres', () => {
  assert.equal(coverShare(0), 0);
  let prev = 0;
  for (let d = 0.002; d <= 0.04; d += 0.002) {
    const s = coverShare(d);
    assert.ok(s >= prev, `${d.toFixed(3)} m: ${s}`);
    prev = s;
  }
  assert.equal(coverShare(SNOW_LOOK.cover.thin + 0.012), 1, 'whole past cover.thin');
  assert.ok(coverShare(0.012, 1) < coverShare(0.012, 0), 'the close layer\'s specks (the old patches only, without)');
  assert.ok(!coverShows(0.012, 0.2, 0.2, 1, 1) && coverShows(0.012, 0.2, 0.2, 0, 0), 'a rise shows the ground first, a hollow keeps it');
});

/** A flat field (cells of 0.1 m), the given depth, its density by a function of (x, z). */
function field(sx, sz, depth, rho = () => 150) {
  const n = sx * sz;
  const S = { sx, sz, sh: 0.1, k: 2, depth: new Float32Array(n).fill(depth), rho: new Float32Array(n), base: new Float32Array(n).fill(1), cover: new Float32Array(n).fill(1), top: new Int32Array(n).fill(0), wet: new Float32Array(n) };
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) S.rho[x + sx * z] = rho(x, z);
  return S;
}

test('grey by traffic and roads: packed tracks and their surroundings dirtier, berms at their edges, the wet carried', () => {
  // a tyre's track along z at x 20..22: packed and pressed lower
  const S = field(60, 20, 0.1, (x) => (x >= 20 && x <= 22 ? 520 : 150));
  for (let z = 0; z < 20; z++) for (let x = 20; x <= 22; x++) S.depth[x + 60 * z] = 0.04;
  S.wet[5] = 0.7;
  const out = cellExtras(S, null, new Float32Array(60 * 20 * 4));
  const dirt = (x) => out[(x + 60 * 10) * 4 + 1];
  assert.ok(dirt(21) > 0.3, `in the track ${dirt(21).toFixed(2)}`);
  assert.ok(dirt(24) > 0 && dirt(24) < dirt(21), 'beside it greyer than the open snow');
  assert.equal(dirt(50), 0, 'the open snow clean');
  const rim = (x) => out[(x + 60 * 10) * 4 + 2];
  assert.ok(rim(19) > 0 && rim(23) > 0 && rim(19) <= SNOW_LOOK.marks.rimMax, `berms either side (${rim(19).toFixed(3)} m)`);
  assert.equal(rim(21), 0, 'none in the track');
  assert.equal(rim(40), 0);
  assert.ok(Math.abs(out[5 * 4] - 0.7) < 1e-6, 'the wet as the field has it');
  // a road: grey on it and fading off it over marks.reach
  const R = field(60, 4, 0.1);
  const mask = new Uint8Array(240);
  for (let z = 0; z < 4; z++) for (let x = 0; x < 10; x++) mask[x + 60 * z] = 1;
  const near = roadNear(R, mask);
  assert.equal(near[5], 1);
  assert.ok(near[12] > near[20] && near[20] > 0, 'fading off it');
  assert.equal(near[10 + Math.ceil(SNOW_LOOK.marks.reach / 0.1) + 2], 0, 'none past its reach');
  const o2 = cellExtras(R, { road: near }, new Float32Array(240 * 4));
  assert.ok(o2[5 * 4 + 1] >= SNOW_LOOK.marks.road - 1e-6 && o2[50 * 4 + 1] === 0, 'grey on the road, clean far off it');
});

test('the sim wets melting snow and dries it frozen (sim/snow.js S.wet)', () => {
  const sc = SCENARIOS.winterMorning;
  const sim = createSimulation({ world: sc.world, weather: { ...sc.weather, ambient: 9 }, noFire: true, objects: [] });
  const S = sim.world.snow;
  assert.ok(S?.wet, 'a wet field');
  sim.world.airT.fill(9);
  for (let i = 0; i < 20; i++) stepSnow(sim, 0.6, { solar: 700, clear: 1 });
  let wet = 0;
  for (let j = 0; j < S.wet.length; j++) if (S.depth[j] > 0) wet = Math.max(wet, S.wet[j]);
  assert.ok(wet > 0.01, `melting: wet ${wet.toFixed(3)}`);
  sim.world.airT.fill(-12);
  const before = wet;
  for (let i = 0; i < 40; i++) stepSnow(sim, 0.6, { solar: 0, clear: 1 });
  let after = 0;
  for (let j = 0; j < S.wet.length; j++) if (S.depth[j] > 0) after = Math.max(after, S.wet[j]);
  assert.ok(after < before, `frozen again: drier (${after.toFixed(3)})`);
});

const id = (name) => MATERIALS.findIndex((m) => m?.name === name);

test("the snow's own edge (AAA-16 (2)): past its cover's end by half a cell, its depth crossing 0 there; on a slope no column steps", () => {
  // a slope rising a voxel every four cells (the ground's terraces), its cover ending along a diagonal (a lake's shore)
  const h = 0.2, sx = 24, sz = 24, n = sx * sz;
  const S = { sx, sz, sh: 0.1, k: 2, depth: new Float32Array(n), rho: new Float32Array(n).fill(150), base: new Float32Array(n), cover: new Float32Array(n), top: new Int32Array(n).fill(0) };
  for (let z = 0; z < sz; z++)
    for (let x = 0; x < sx; x++) {
      const j = x + sx * z;
      S.base[j] = 1 + Math.floor(x / 4) * h;
      if (x + z < 30) (S.cover[j] = 1), (S.depth[j] = 0.08);
    }
  const w = { h, mat: new Uint8Array([id('grass')]), size: [sx * 0.1, 4, sz * 0.1] };
  const R = new SnowRenderer(new THREE.Group());
  R.build(S, w);
  const E = R.look.edges;
  assert.ok(E.cells.length > 10, 'the cells along its edge');
  const ix = R.mesh.geometry.index.array;
  let mixed = 0;
  for (let t = 0; t < ix.length; t += 6) {
    const c = [ix[t], ix[t + 1], ix[t + 2], ix[t + 5]].filter((j) => S.cover[j]).length;
    if (c > 0 && c < 4) mixed++;
  }
  assert.ok(mixed >= E.cells.length / 2, `quads across the edge (${mixed}): the edge runs through them, not along the cells' squares`);
  const out = cellExtras(S, R.look, new Float32Array(n * 4), R.look.bed);
  const k = 5, j = E.cells[k];
  assert.ok(out[j * 4 + 3] < 0, 'its depth under 0 there: the edge half way');
  assert.ok(Math.abs(R.look.bed[j] - E.base[k]) < 1e-6 && E.base[k] >= 1, 'stood on its neighbours\' bed');
  // where the snow's depth crosses 0 between a covered cell and an edge cell: half way (by edgeSink 1)
  const d0 = 0.08, d1 = out[j * 4 + 3];
  assert.ok(Math.abs(d0 / (d0 - d1) - 0.5) < 0.05 + 1e-9 || SNOW_LOOK.edge.edgeSink !== 1, 'half way');
  // no slits along the terraces: every quad of four covered cells joined (a step of one voxel)
  let full = 0, all = 0;
  for (let z = 0; z + 1 < sz; z++)
    for (let x = 0; x + 1 < sx; x++) {
      const a = x + sx * z;
      if (S.cover[a] && S.cover[a + 1] && S.cover[a + sx] && S.cover[a + sx + 1]) all++;
    }
  for (let t = 0; t < ix.length; t += 6) if ([ix[t], ix[t + 1], ix[t + 2], ix[t + 5]].every((q) => S.cover[q])) full++;
  assert.equal(full, all, 'joined over every step of the slope');
});

test('higher steps of the land joined in a second group, cut where steeper than snow lies; never down a wall', () => {
  const h = 0.25, sx = 8, sz = 4, n = sx * sz;
  const quads = (top, step) => {
    const S = { sx, sz, sh: h / 2, k: 2, depth: new Float32Array(n), rho: new Float32Array(n), base: new Float32Array(n), cover: new Uint8Array(n).fill(1), top: new Int32Array(n).fill(0) };
    for (let j = 0; j < n; j++) S.base[j] = j % sx < sx / 2 ? 1 : 1 + step * h;
    const w = { h, mat: new Uint8Array(4).fill(top), size: [sx * h, 4, sz * h] };
    const R = new SnowRenderer(new THREE.Group());
    R.build(S, w);
    return R.mesh?.geometry.groups ?? [];
  };
  const g = quads(id('hillRock'), 6);
  assert.equal(g.length, 2, 'a second group');
  assert.equal(g[1].materialIndex, 1);
  assert.ok(g[1].count > 0);
  assert.equal(quads(id('hillRock'), 12).length, 1, 'past edge.joinVoxels: left');
  assert.equal(quads(id('concrete'), 6).length, 1, "a wall's edge: no second group");
  const R = new SnowRenderer(new THREE.Group());
  const f = compiled(R.steepMaterial).fragmentShader;
  assert.ok(f.includes('#define SNOW_STEEP') || R.steepMaterial.defines.SNOW_STEEP === 1);
  assert.ok(compiled(R.steepMaterial).fragmentShader.includes('cross(dFdx(vSnowPos), dFdy(vSnowPos))'), 'cut by its slope');
});

test('the program keys: only the snow\'s change with the tier (a ground material\'s the same)', () => {
  const stone = mat('stone');
  const k0 = stone.customProgramCacheKey();
  const R = new SnowRenderer(new THREE.Group());
  const a = R.material.customProgramCacheKey();
  R.setTier('ultra');
  const b = R.material.customProgramCacheKey();
  R.setTier('lowest');
  assert.ok(a.startsWith('snow-v4|') && b.startsWith('snow-v4|') && a !== b, `${a} / ${b}`);
  assert.notEqual(R.steepMaterial.customProgramCacheKey(), R.material.customProgramCacheKey(), 'the steep group its own');
  assert.equal(mat('stone').customProgramCacheKey(), k0, 'the ground\'s unchanged');
});

test("a car's nooks (AAA-16 (5)): snow caught in its cowl and the wipers' pile there, packed in its wheel arches; drawn as cushions", () => {
  const c = newCar({ frost: 'none' });
  const env = { Tamb: -4, RH: 0.85, wind: 1, clear: 0.3, sunEl: 10, solar: 0, snowRate: 0.0006 };
  const W = carWinter(c, env);
  assert.deepEqual(W.nooks, { cowl: 0, arch: [0, 0, 0, 0] });
  for (let t = 0; t < 1800; t += 10) stepOneCar(c, 10, env);
  assert.ok(W.nooks.cowl > W.surf.bonnet.d, `the cowl catches more than the bonnet (${W.nooks.cowl.toFixed(3)} / ${W.surf.bonnet.d.toFixed(3)} m)`);
  // the wipers' pile at park on the screen's foot: in the cowl's cushion
  const base = nookDepth(W, 'cowl');
  for (let q = 0; q < W.panes.ws.nu; q++) W.panes.ws.snow[q] = 0.03;
  assert.ok(nookDepth(W, 'cowl') > base, 'the pile at park drawn there');
  // driving through snow packs the arches; a thaw melts them
  c.vx = 10;
  for (let t = 0; t < 60; t += 1) stepOneCar(c, 1, { ...env, snowRate: 0, snowUnder: 0.15 });
  assert.ok(W.nooks.arch.every((a) => a > 0.005), `arches ${W.nooks.arch.map((a) => a.toFixed(3))}`);
  assert.ok(W.nooks.arch[0] <= SNOW_LOOK.car.arch.max);
  const a0 = W.nooks.arch[0];
  c.vx = 0;
  for (let t = 0; t < 600; t += 5) stepOneCar(c, 5, { ...env, Tamb: 4, snowRate: 0 });
  assert.ok(W.nooks.arch[0] < a0, 'a thaw melts them');
  brushSnow(c, 'cowl');
  assert.equal(W.nooks.cowl, 0, 'brushed out');
  // the cushions: the cowl, an arch at each wheel of a shaped car
  const N = nookCushions(c, W.geo, 12);
  assert.deepEqual(N.map((x) => x.id), ['cowl', 'arch0', 'arch1', 'arch2', 'arch3']);
  W.nooks.cowl = 0.05;
  W.nooks.arch = [0.03, 0.03, 0.03, 0.03];
  const R = new CarWinterRenderer(new THREE.Group());
  R.update(0.1, { cars: [c] }, 800, () => ({ T: -4, RH: 0.85, wind: [0, 0, 0] }), [0.5, 0.2, 0.3]);
  const it = R.items.get(c);
  assert.equal(it.nooks.length, 5);
  assert.ok(it.nooks.every((x) => x.mesh.visible), 'all drawn');
  const arch = it.nooks[1].mesh.geometry.attributes.position.array, b0 = it.nooks[1].base;
  let moved = 0;
  for (let i = 0; i < arch.length; i++) moved = Math.max(moved, Math.abs(arch[i] - b0[i]));
  assert.ok(moved > 0.02, 'the arch\'s cushion pressed in towards the wheel by its depth');
});
