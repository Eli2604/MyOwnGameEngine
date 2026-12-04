import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ParticleSystem, PARTICLE_KINDS, PARTICLE_TIERS, flameColor } from '../src/render/particles.js';
import { FlameRenderer } from '../src/render/flames.js';
import { TIER_SECTIONS, QUALITY_LEVELS } from '../src/render/quality.js';

test('particles: every kind emits, lives its life and dies', () => {
  const scene = new THREE.Scene();
  const fx = new ParticleSystem(scene, { level: 'high' });
  for (const k of Object.keys(PARTICLE_KINDS)) assert.ok(fx.emit(k, { pos: [1, 2, 3], count: 3, lod: false }) >= 3, k);
  fx.update(0.016, {});
  const s = fx.stats();
  assert.ok(s.lit > 0 && s.glow > 0, 'both pools have live particles');
  assert.equal(s.draws, 2, 'one draw a pool');
  for (let i = 0; i < 200; i++) fx.update(0.05, {});
  const e = fx.stats();
  assert.equal(e.lit + e.glow, 0, 'all dead after 10 s');
  assert.equal(fx.pools.lit.n, 0, 'the lit pool compacted');
  assert.equal(fx.pools.glow.n, 0, 'the ring starts over');
  fx.dispose();
});

test('particles: one material, one program for both pools; tiers in the one quality table', () => {
  const fx = new ParticleSystem(new THREE.Scene());
  assert.equal(fx.pools.lit.mesh.material, fx.pools.glow.mesh.material);
  for (const L of QUALITY_LEVELS) assert.deepEqual(PARTICLE_TIERS[L], TIER_SECTIONS.particles[L]);
  assert.ok(PARTICLE_TIERS.lowest.glow < PARTICLE_TIERS.ultra.glow && PARTICLE_TIERS.lowest.lit < PARTICLE_TIERS.ultra.lit);
});

test('particles: the lit pool sorted back to front, full pools drop or overwrite', () => {
  const fx = new ParticleSystem(new THREE.Scene(), { level: 'lowest' });
  fx.setTier({ ...PARTICLE_TIERS.high, lit: 5, glow: 4 });
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(0, 0, 0);
  cam.updateMatrixWorld();
  for (const z of [3, 9, 1, 6]) fx.emit('smoke', { pos: [0, 0, -z], jitter: 0, lod: false, life: 5 });
  fx.update(0.01, { camera: cam });
  const D = fx.pools.lit.data[0];
  const zs = [0, 1, 2, 3].map((i) => D[i * 4 + 2]);
  assert.deepEqual(zs, [-9, -6, -3, -1], 'far first');
  assert.equal(fx.emit('dust', { count: 4, lod: false }), 1, 'only one more fits the lit pool');
  assert.ok(fx.dropped >= 1);
  assert.equal(fx.emit('spark', { count: 9, lod: false }), 9, 'the glow ring overwrites its oldest');
  assert.equal(fx.pools.glow.n, 4);
});

test('particles: thinned with distance (count × size² kept), a big flame puff split', () => {
  const fx = new ParticleSystem(new THREE.Scene());
  let a = 0;
  for (let i = 0; i < 400; i++) a += fx.emit('fireball', { pos: [0, 0, 0], size: 2, lod: false });
  const per = a / 400;
  assert.ok(per >= 15 && per <= 16, 'a 2 m flame puff is ~16 of ≤ 0.5 m: ' + per);
  const sz = fx.pools.glow.data[2][0];
  assert.ok(sz <= 0.6, 'split flame particle size ' + sz);
});

test('particles: emissive colour is the blackbody by temperature (hotter yellower)', () => {
  const c1 = flameColor(800), c2 = flameColor(1200), c3 = flameColor(1600);
  assert.equal(c1[0], 1);
  assert.ok(c1[1] < c2[1] && c2[1] < c3[1], 'green rises with T');
  assert.ok(c1[2] < c2[2] && c2[2] < c3[2], 'blue rises with T');
});

test('flames: the air grid fire and the API spawns go into the one system', () => {
  const scene = new THREE.Scene();
  const f = new FlameRenderer(scene, 2000);
  assert.ok(f.own, 'a system of its own off the view');
  f.setWorld(null);
  for (let i = 0; i < 50; i++) f.spawn(1, 1, 1, 0, 1, 0, 0.4, 0.2, 0, 1);
  for (let i = 0; i < 10; i++) f.spawn(1, 1, 1, 0, 1, 0, 2, 0.02, 1, 1);
  f.update(0.016, 800);
  assert.equal(f.alive, 60);
  assert.ok(f.material.isShaderMaterial);
  const shared = new ParticleSystem(scene);
  const g = new FlameRenderer(scene, 2000, { particles: shared });
  assert.ok(!g.own);
  g.spawn(0, 0, 0, 0, 1, 0, 0.4, 0.2, 0, 1);
  shared.update(0.016, {});
  assert.equal(shared.stats().glow, 1);
});

test('streams: an owner moves them, the system draws them with its shader (one draw call)', () => {
  const fx = new ParticleSystem(new THREE.Scene());
  const S = fx.stream('exhaust', 'steam', 100);
  S.begin();
  for (let i = 0; i < 10; i++) S.add(i, 1, 0, 0.5, 0.9, 0.9, 0.9, 0.3);
  S.end();
  fx.update(0.016, {});
  assert.equal(fx.stats().streamed, 10);
  assert.equal(S.pool.mesh.material, fx.material, 'the one material');
  assert.ok(S.pool.mesh.visible);
  fx.clear();
  assert.equal(S.n, 0);
});

test('dust laid along a trail: a wheel spinning on dry ground leaves a plume behind it, not a puff', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { raiseDust, setDustFocus, stepDust } = await import('../src/sim/groundDust.js');
  const mk = () => {
    const sim = createSimulation({ world: { size: [40, 4, 20], h: 0.2, ground: 'beachSand' }, weather: { ambient: 15, windSpeed: 0 }, objects: [], noFire: true });
    const w = sim.world;
    for (let i = 0; i < w.N; i++) if (w.mat[i]) w.moist[i] = 0;
    setDustFocus(w, [20, 1, 10]);
    stepDust(w, 0.05);
    return w;
  };
  const span = (w) => {
    const D = w.groundDust;
    return (D.bounds[1] - D.bounds[0] + 1) * D.cell;
  };
  const a = mk(), b = mk();
  raiseDust(a, [20, 1, 10], 0.05, { r: 0.5 });
  raiseDust(b, [20, 1, 10], 0.05, { r: 0.5, trail: [-4, 0] });
  assert.ok(span(b) > span(a) + 2.5, `trailing ${span(b).toFixed(1)} m against a puff's ${span(a).toFixed(1)} m`);
});

test('media: one pass for the banks, the dust, the haze, the smoke; on while any is there; the rig spots in it', async () => {
  const { MediaPass, MEDIA_STEPS_MAX } = await import('../src/render/media.js');
  const { QUALITY_PRESETS } = await import('../src/render/quality.js');
  const M = new MediaPass();
  M.setDust(null);
  M.setHaze(null);
  M.setSmoke(null);
  assert.equal(M.refresh(), false, 'nothing: off');
  M.fogOn = true;
  assert.equal(M.refresh(), true);
  M.fogOn = false;
  // a dust volume (as render/groundDust.js holds it)
  const tex = new THREE.Data3DTexture(new Uint8Array(8), 1, 1, 2);
  const R = { world: { groundDust: { rho: [1], empty: false } }, den: tex, uniforms: { uDen: { value: tex }, uSunT: { value: tex }, uNoise: { value: tex }, uBoxMin: { value: new THREE.Vector3(1, 2, 3) }, uBoxSize: { value: new THREE.Vector3(4, 5, 6) }, uRhoMax: { value: 0.004 }, uK: { value: 500 }, uWind: { value: new THREE.Vector2(1, 0) } } };
  M.setDust(R);
  assert.equal(M.refresh(), true);
  assert.deepEqual(M.uniforms.uDustMin.value.toArray(), [1, 2, 3]);
  // the steps by tier, the most a march takes
  for (const L of ['ultra', 'high', 'medium', 'low', 'lowest']) assert.ok(QUALITY_PRESETS[L].mediaSteps <= MEDIA_STEPS_MAX);
  assert.ok(QUALITY_PRESETS.lowest.mediaSteps < QUALITY_PRESETS.ultra.mediaSteps);
  M.setSteps(500);
  assert.equal(M.uniforms.uSteps.value, MEDIA_STEPS_MAX);
  // the light rig's spot lights: the brightest four lit, in the world's frame
  const scene = new THREE.Scene();
  const spots = [5, 0, 9, 1, 7, 3].map((I, k) => {
    const l = new THREE.SpotLight(0xffffff, I, 20, 0.5, 0.3);
    l.position.set(k, 3, 0);
    l.target.position.set(k, 0, 0);
    scene.add(l, l.target);
    return { l };
  });
  scene.updateMatrixWorld(true);
  const cam = new THREE.PerspectiveCamera();
  cam.updateMatrixWorld();
  M.setLight({ camera: cam, root: new THREE.Group(), rig: { spot: spots } });
  assert.equal(M.uniforms.uSpotN.value, 4);
  assert.equal(M.uniforms.uSpotC.value[0].x, 9, 'the brightest first');
  assert.ok(Math.abs(M.uniforms.uSpotD.value[0].y + 1) < 1e-6, 'pointing down');
  // the shader: one march, every medium in it
  const src = M.quad.material.fragmentShader;
  for (const k of ['fogAt', 'hazeAt', 'uDen', 'tMedium', 'sunShadow', 'spots(']) assert.ok(src.includes(k), k);
  assert.equal((src.match(/void main\(\)/g) ?? []).length, 1);
});

test('the post chain marches the media where the fog banks were (one pass), before the firefly guard and the bloom', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/render/post.js', import.meta.url), 'utf8');
  assert.match(src, /this\.groundFog = new MediaPass\(\)/);
  assert.doesNotMatch(src, /new GroundFogPass\(/);
  const view = readFileSync(new URL('../src/render/view.js', import.meta.url), 'utf8');
  assert.match(view, /viaMedia = .*!!this\.preset\.post/);
  assert.match(view, /useVolume = volumetric && this\.smoke\.enabled && !this\.preset\.post/);
});

test('one fire look: the hand-made flames follow the flames gain', async () => {
  const { adaptFlame, setFlameGain, FLAME_GAIN } = await import('../src/render/flameLook.js');
  const m = adaptFlame(new THREE.SpriteMaterial({ color: 0xffffff }));
  setFlameGain(0.4);
  assert.ok(Math.abs(m.color.r - 0.4) < 1e-6);
  setFlameGain(1);
  assert.ok(Math.abs(m.color.r - 1) < 1e-6);
  assert.equal(FLAME_GAIN.k, 1);
  m.dispose();
  // no Points or Sprites left in the movers of fire and dust onto the one system
  const { readFileSync } = await import('node:fs');
  for (const f of ['flames', 'flights', 'tankFx']) {
    const s = readFileSync(new URL(`../src/render/${f}.js`, import.meta.url), 'utf8');
    assert.doesNotMatch(s, /new THREE\.(Points|Sprite)\(/, f);
  }
});
