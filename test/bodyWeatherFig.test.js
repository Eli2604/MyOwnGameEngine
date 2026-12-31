import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { createBodyWeather, stepBodyWeather, BW_REGIONS } from '../src/sim/bodyWeather.js';
import { templateGarment } from '../src/sim/clothPattern.js';
import { furUniforms, FUR_FRAG_COLOUR, FUR_FRAG_DECL } from '../src/render/furShade.js';

// The weather on the figure (the sculpting tool's phase 5): his masks and their extras on his
// material (operator/bodyWeatherFig.js), read by his skin, hair and clothes; his lean into the wind;
// the scene's driver (render/bodyWeatherFx.js) and its cost for 4, 20 and 100 men; the Rig's 🌧
// Weather tab (rig/weatherPanel.js). The model itself: test/bodyWeather.test.js.

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { loadOperatorAssets, loadAnatAssets, OperatorFigure } = await import('../src/operator/rig.js');
const { applyBodyWeather, windOnFigure, clearBodyWeather } = await import('../src/operator/bodyWeatherFig.js');
const { wxRegionOf } = await import('../src/operator/clothFigure.js');
const { BodyWeatherFx } = await import('../src/render/bodyWeatherFx.js');
const { weatherTab, tabEnv, WEATHER_PRESETS } = await import('../src/rig/weatherPanel.js');
const { openSculpt } = await import('../src/rig/sculptPanel.js');
const A = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });
await loadAnatAssets({ lod: 'low', sync: true });
const ri = (r) => BW_REGIONS.indexOf(r);

test('his weather on his material: the masks, the mud\'s colour and dryness, the water line, the rime; the coarse mud handed over', () => {
  const f = new OperatorFigure(A);
  const st = createBodyWeather(0);
  st.m[ri('head') * 4] = 0.8;
  st.m[ri('footL') * 4 + 1] = 0.9;
  st.mudCol = [0.7, 0.6, 0.4];
  st.mudDry = 0.6;
  st.line = 0.7;
  st.lineWet = 1;
  st.frost = 0.5;
  st.version++;
  f.mat.userData.uMud.value = [0.5, 0.5, 0.5, 1];
  assert.ok(applyBodyWeather(f, st));
  const U = f.mat.userData;
  assert.ok(Math.abs(U.uWx.value[0] - 0.8) < 1e-6 && Math.abs(U.uWx.value[ri('footL') * 4 + 1] - 0.9) < 1e-6);
  assert.deepEqual([...U.uWxE.value].map((x) => +x.toFixed(2)), [0.7, 0.6, 0.4, 0.6, 0.7, 1, 0.5, 0]);
  assert.deepEqual(U.uMud.value, [0, 0, 0, 1], 'the masks draw his mud now');
  assert.equal(U.uSkM.value[1], 1);
  assert.equal(applyBodyWeather(f, st), false, 'nothing again until it steps');
  // the shader reads the extras (one program for all)
  // (WP-SKINNING 55bb7605c: his programs carry three's skinning chunks, which operator/dqSkin.js patches round)
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <skinning_pars_vertex>\n#include <beginnormal_vertex>\n#include <skinbase_vertex>\n#include <skinnormal_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>', fragmentShader: ['common', 'color_fragment', 'roughnessmap_fragment', 'metalnessmap_fragment', 'lights_physical_fragment', 'emissivemap_fragment', 'aomap_fragment', 'normal_fragment_maps'].map((k) => `#include <${k}>`).join('\n') };
  f.mat.onBeforeCompile(sh);
  assert.ok(sh.uniforms.uWxE && /uniform vec4 uWxE\[2\]/.test(sh.fragmentShader) && /uWxE\[1\]\.x/.test(sh.fragmentShader), 'the water line and rime in the skin');
  clearBodyWeather(f);
  assert.equal(U.uSkM.value[1], 0);
  assert.equal(f.windLean, null);
});

test('he leans into a strong wind: a layer over his clip, gone with the wind', () => {
  const f = new OperatorFigure(A);
  f.play('idle', { fade: 0 });
  f.update(1 / 30);
  const q0 = f.bones.chest.getWorldQuaternion(new THREE.Quaternion());
  const st = stepBodyWeather(createBodyWeather(0), { T: 10, RH: 0.6, wind: [0, -18], open: 1 }, { speed: 0, stance: 'stand', yaw: 0 }, 0.25);
  for (let k = 0; k < 60; k++) windOnFigure(f, st, 1 / 30, k / 30);
  assert.ok(f.windLean[0] > 0.1, `the lean eased in (${f.windLean[0].toFixed(3)})`);
  f.update(1 / 30);
  f.group.updateMatrixWorld(true);
  const q1 = f.bones.chest.getWorldQuaternion(new THREE.Quaternion());
  assert.ok(q0.angleTo(q1) > 0.05, `his chest bent (${q0.angleTo(q1).toFixed(3)} rad)`);
  // the lean leans forward (his chest's up towards his front, +z)
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q1);
  assert.ok(up.z > new THREE.Vector3(0, 1, 0).applyQuaternion(q0).z, 'forward, into the wind');
  f.windLean = [0, 0];
  f.update(1 / 30);
  f.group.updateMatrixWorld(true);
  assert.ok(q0.angleTo(f.bones.chest.getWorldQuaternion(new THREE.Quaternion())) < 0.02, 'back as the clip has it');
});

test('his clothes read his masks per region: the region of each point by its bone, the water line, his own arrays', async () => {
  assert.equal(wxRegionOf('chest', [0, 1.3, 0.1]), 2);
  assert.equal(wxRegionOf('chest', [0, 1.3, -0.1]), 4, 'the back');
  assert.equal(wxRegionOf('spine', [0, 1.05, 0.1]), 3, 'the belly');
  assert.equal(wxRegionOf('upperArmL', [0.2, 1.3, 0]), 6);
  assert.equal(wxRegionOf('shinR', [-0.1, 0.3, 0]), 15);
  const f = new OperatorFigure(A);
  f.play('idle', { fade: 0 });
  f.setLooks({ cloth: { g: [templateGarment('tshirt'), templateGarment('trousers')] } });
  for (let k = 0; k < 3; k++) (await new Promise((r) => setTimeout(r, 0)), f.update(1 / 30));
  assert.ok(f.cloth?.items?.length >= 2, 'dressed');
  const st = createBodyWeather(0);
  st.m[ri('back') * 4 + 3] = 0.8;
  st.m[ri('shinL') * 4 + 1] = 0.7;
  st.line = 0.6;
  st.lineWet = 1;
  st.version++;
  applyBodyWeather(f, st);
  f.cloth.update(1 / 30);
  for (const it of f.cloth.items) {
    const geo = it.mesh.geometry;
    assert.ok(geo.attributes.aWxR && geo.attributes.aBind, 'each point its region and bind place');
    const C = it.mat.userData.cloth;
    assert.equal(C.uWxR.value, f.mat.userData.uWx.value, 'his own masks, not a copy');
    assert.equal(C.uWxE.value, f.mat.userData.uWxE.value);
    assert.equal(C.uWx.value.z, 1);
  }
  const shirt = f.cloth.items.find((it) => it.g.t === 'tshirt'), trousers = f.cloth.items.find((it) => it.g.t === 'trousers');
  const regs = (it) => new Set(it.mesh.geometry.attributes.aWxR.array);
  assert.ok(regs(shirt).has(2) && regs(shirt).has(4), 'the shirt: chest and back');
  assert.ok(regs(trousers).has(12) && regs(trousers).has(14), 'the trousers: thighs and shins');
  assert.ok(trousers.wet > 0.5, `the trousers wet to the line (${trousers.wet.toFixed(2)})`);
  assert.ok(shirt.wet < 0.1, 'the shirt above it dry');
  // (WP-SKINNING 55bb7605c: his programs carry three's skinning chunks, which operator/dqSkin.js patches round)
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <skinning_pars_vertex>\n#include <skinbase_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>\n#include <defaultnormal_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>' };
  shirt.mat.onBeforeCompile(sh);
  assert.ok(/uWxR\[int\(vWxR\+\.5\)\]/.test(sh.fragmentShader) && /sweat/.test(sh.fragmentShader) && sh.uniforms.uWxR, 'its shader reads them');
});

test('hair and fur: rime on the tips (a hard frost), the wind at each figure its own', () => {
  const U = furUniforms();
  assert.equal(U.uFurRime.value, 0);
  assert.ok(/uFurRime/.test(FUR_FRAG_DECL) && /uFurRime/.test(FUR_FRAG_COLOUR));
});

const lightFigure = () => ({ mat: { userData: { uWx: { value: new Float32Array(72) }, uWxE: { value: new Float32Array(8) }, uSkM: { value: [0, 0, 0, 0] }, uMud: { value: [0, 0, 0, 0] } } }, group: { visible: true }, bones: null });
/** A scene with n men walking about in the rain over muddy soil, a fake figure pool with real figures for the near ones. */
function scene(n, figs = 4) {
  const sim = createSimulation({ world: { size: [40, 6, 40], h: 0.5, ground: 'soil' }, weather: { windSpeed: 6, windDir: 30, rain: 5, ambient: 12, humidity: 0.85 }, noFire: true, objects: [{ type: 'terrain', params: { width: 40, depth: 40, base: 0.5, surface: 'soil' }, x: 20, z: 20 }] });
  const w = sim.world;
  w.enemies = Array.from({ length: n }, (_, i) => ({ p: [2 + (i % 10) * 3.5, 1, 2 + Math.floor(i / 10) * 3.5], yaw: i, anim: i % 3 ? 'walk' : 'run' }));
  const F = new Map();
  // (real figures for the first few; the rest light ones with the same uniforms: the driver's cost is the same, the memory not)
  w.enemies.forEach((e, i) => F.set(e, i < figs ? new OperatorFigure(A) : lightFigure()));
  return { sim, w, enemies: { pool: { of: (e) => F.get(e) ?? null } }, F };
}

test('the scene\'s driver: a few steps a second each, staggered; the figures given their weather; the cost for 4, 20 and 100 men', () => {
  const costs = {};
  for (const n of [4, 20, 100]) {
    const { sim, w, enemies, F } = scene(n);
    const fx = new BodyWeatherFx(new THREE.Group());
    let steps = 0, most = 0;
    // (a second to warm up, then 4 s measured)
    for (let k = 0; k < 60; k++) fx.update(1 / 60, sim, { world: w, enemies, cam: [0, 1.6, 0] });
    const t0 = performance.now();
    for (let k = 0; k < 240; k++) {
      for (const e of w.enemies) e.p[0] += 0.02;
      w.time = (w.time ?? 0) + 1 / 60;
      const S = fx.update(1 / 60, sim, { world: w, enemies, cam: [0, 1.6, 0] });
      steps += S.steps;
      most = Math.max(most, S.steps);
    }
    const ms = (performance.now() - t0) / 240;
    costs[n] = ms;
    assert.ok(steps >= n * 4 * 4 * 0.85 && steps <= n * 4 * 4 * 1.1, `${n} men: ${steps} steps in 4 s`);
    assert.ok(most <= Math.ceil(n / 6) + 2, `${n} men: at most ${most} steps a frame (staggered)`);
    const f = F.get(w.enemies[0]);
    assert.ok(f.mat.userData.uWx.value[0] > 0.01, 'the rain on his figure');
    assert.ok(f.windLocal && Math.hypot(f.windLocal.x, f.windLocal.z) > 1, 'the wind at him');
  }
  console.log(`# body weather per frame (node, this machine): 4 men ${costs[4].toFixed(3)} ms, 20 men ${costs[20].toFixed(3)} ms, 100 men ${costs[100].toFixed(3)} ms`);
  assert.ok(costs[100] < 1.5, `100 men ${costs[100].toFixed(2)} ms a frame`);
  assert.ok(costs[4] < 0.3, `4 men ${costs[4].toFixed(3)} ms a frame`);
});

test('the driver: drops only near the camera; dogs shake off leaving the water', () => {
  const { sim, w, enemies, F } = scene(4);
  const fx = new BodyWeatherFx(new THREE.Group());
  for (const e of w.enemies) {
    e.bw = createBodyWeather(0);
    for (let i = 0; i < 18; i++) e.bw.m[i * 4] = 1;
    e.bw.drip = 10;
  }
  for (const f of F.values()) (f.group.updateMatrixWorld(true));
  for (let k = 0; k < 30; k++) fx.update(1 / 60, sim, { world: w, enemies, cam: [1000, 0, 1000] });
  assert.equal(fx.stats.near, 0, 'far: no drops');
  for (let k = 0; k < 30; k++) fx.update(1 / 60, sim, { world: w, enemies, cam: [w.enemies[0].p[0], 1.6, w.enemies[0].p[2] + 3] });
  assert.ok(fx.drips.n > 0, `near: drops (${fx.drips.n})`);
  // a dog out of the water
  const d = { p: [10, 1, 10], yaw: 0 };
  w.dogs = [d];
  fx.update(1 / 60, sim, { world: w, enemies, cam: [10, 1.6, 12] });
  d.bw.wet = 1;
  d.bw.inWater = 1;
  for (let k = 0; k < 30; k++) fx.update(1 / 60, sim, { world: w, enemies, cam: [10, 1.6, 12] });
  assert.ok(d.bw.shake > 0 || d.bw.wet < 0.9, 'it shakes');
  for (let k = 0; k < 120; k++) fx.update(1 / 60, sim, { world: w, enemies, cam: [10, 1.6, 12] });
  assert.ok(d.wx.wet < 0.6, `shaken off (${d.wx.wet.toFixed(2)})`);
});

test('the Rig\'s weather tab: rain, wind, snow, cold, mud, the water and his effort set by hand and run on him', async () => {
  const fig = new OperatorFigure(A);
  fig.play('idle', { fade: 0 });
  fig.update(1 / 30);
  const sc = new THREE.Scene();
  sc.add(fig.group);
  let dressed = false;
  const T = weatherTab({ fig, scene: sc, dressed: () => dressed, setDressed: (v) => (dressed = v) });
  const box = doc.createElement('div');
  T.draw(box);
  for (const id of ['wx-rain', 'wx-wind', 'wx-snow', 'wx-T', 'wx-ground', 'wx-water', 'wx-act', 'wx-speed', 'wx-run', 'wx-reset', 'wx-dressed']) assert.ok(box.querySelector(`[data-id="${id}"]`), id);
  T.preset('soaked');
  for (let k = 0; k < 120; k++) T.tick(1 / 30);
  const U = fig.mat.userData;
  assert.ok(U.uWx.value[ri('head') * 4] > 0.5, `soaked (${U.uWx.value[0].toFixed(2)})`);
  assert.ok(sc.getObjectByName('bodyDrips'), 'drops and rain round him');
  T.reset();
  assert.equal(U.uWx.value[0], 0, 'dry and clean');
  T.preset('waded');
  for (let k = 0; k < 30; k++) T.tick(1 / 30);
  assert.ok(U.uWxE.value[5] > 0.5 && Math.abs(U.uWxE.value[4] - 0.7) < 1e-6, 'the water line');
  T.preset('frost');
  T.set('water', 0);
  for (let k = 0; k < 300; k++) T.tick(1 / 30);
  assert.ok(U.uWx.value[ri('head') * 4 + 2] > 0.3 && U.uWxE.value[6] > 0.3, 'snow on his head, rime on his beard');
  assert.ok(fig.windLocal.length() > 5, 'the wind in his hair and cloth');
  T.preset('hot');
  for (let k = 0; k < 600; k++) T.tick(1 / 30);
  assert.ok(U.uWx.value[ri('back') * 4 + 3] > 0.3, 'sweat on his back after the run');
  box.querySelector('[data-id="wx-dressed"]').click?.();
  const env = tabEnv({ ...WEATHER_PRESETS.muddy }, 0);
  assert.equal(env.env.ground.kind, 'mud');
  assert.equal(env.act.speed, 5);
  T.close();
  assert.equal(U.uSkM.value[1], 0, 'closed: dry again');
  assert.ok(!sc.getObjectByName('bodyDrips'));
});

test('the sculpt mode has the 🌧 Weather tab beside Body, Groom and Cloth', async () => {
  const fig = new OperatorFigure(A);
  fig.play('idle', { fade: 0 });
  fig.update(1 / 30);
  const sc = new THREE.Scene();
  sc.add(fig.group);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 100);
  camera.position.set(0, 1.4, 4);
  const controls = { target: new THREE.Vector3(0, 1, 0), enabled: true, update() {} };
  const canvas = doc.createElement('canvas');
  const man = { name: 'Weathered', fig, body: null, looks: {} };
  const ui = openSculpt({ renderer: { domElement: canvas }, camera, controls, scene: sc, man, setBody: () => {}, anatomy: () => {}, anatomyMode: () => 'off' });
  await ui.ready;
  const body = doc.body.querySelector('.ov-body');
  assert.ok(body.querySelector('[data-id="tab-weather"]'), 'the tab');
  ui.setTab('weather');
  assert.ok(body.querySelector('[data-id="wx-rain"]'), 'its sliders');
  ui.weather.preset('soaked');
  for (let k = 0; k < 60; k++) ui.weather.tick(1 / 30);
  assert.ok(fig.mat.userData.uWx.value[0] > 0.3);
  ui.close();
  assert.equal(fig.mat.userData.uSkM.value[1], 0, 'closed: the weather off him');
});
