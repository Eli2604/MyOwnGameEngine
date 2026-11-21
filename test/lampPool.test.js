import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { LampRenderer, LAMPS, beamFall } from '../src/render/lamps.js';

// the flood lights' pool of real spot lights (render/lamps.js) and the stand-in light of the rest
test('more lit flood lights than the pool: the nearest get real spot lights, the rest a pool of light where their beams fall', () => {
  const lamps = [];
  for (let k = 0; k < 14; k++) lamps.push({ type: 'floodLight', params: { height: 6, tilt: 45, pan: 0, cone: 30, range: 30, when: 'always' }, x: 4 + k * 4, z: 6, y: 'auto' });
  const sim = createSimulation({ world: { size: [64, 10, 30], h: 0.25, ground: 'concrete' }, weather: { time: 23, day: 180, windSpeed: 0 }, objects: lamps, noFire: true });
  sim.step(sim.dt);
  const w = sim.world;
  assert.equal(w.lamps.filter((L) => L.on).length, 14);
  const R = new LampRenderer(new THREE.Group());
  R.setWorld(w);
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(2, 2, 8);
  R.update(1, cam, 0);
  assert.equal(R.lights.filter((l) => l.intensity > 0).length, LAMPS.pool, 'the pool all used');
  assert.equal(R.fakes.count, 14 - LAMPS.pool, 'the rest stand-ins');
  // each where its beam meets the ground: down 45° from 6 m, ~6 m out along +z, on the concrete
  const near = new Set(R.lights.filter((l) => l.intensity > 0).map((l) => Math.round(l.position.x)));
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  for (let i = 0; i < R.fakes.count; i++) {
    R.fakes.getMatrixAt(i, m);
    m.decompose(p, q, s);
    assert.ok(!near.has(Math.round(p.x)), 'not one of the real ones');
    assert.ok(p.z > 9.5 && p.z < 14, `on the ground ahead of it (z ${p.z.toFixed(2)})`);
    assert.ok(p.y < 0.6, `on the ground (y ${p.y.toFixed(2)})`);
    assert.ok(s.x > 2 && s.x < 12, `its cone's size there (${s.x.toFixed(1)} m)`);
  }
  const F = beamFall(w, w.lamps[0]);
  assert.ok(F.hit && F.s > 6 && F.s < 10, `${F.s}`);
  // switched off: neither
  for (const L of w.lamps) L.on = false;
  R.update(2, cam, 0);
  assert.equal(R.fakes.count, 0);
});
