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
