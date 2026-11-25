import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { beamScatter, BEAM_AIR, makeLightBeam, beamGeometry, setBeamTier, BEAM_TIER } from '../src/render/lightBeams.js';
import { QUALITY_PRESETS, QUALITY_LEVELS } from '../src/render/quality.js';
import { LampRenderer } from '../src/render/lamps.js';

/**
 * The night's light (docs/TODO.md, the night pass): the beams of torches, lamps and headlights in
 * the air; the night's exposure; the stars behind the clouds and the fog; the power cut's lights
 * and monitors; the lightning's flash.
 */

test('a beam is seen by what the air scatters: thin in clear air, more in fog, rain, smoke; nothing by day', () => {
  const clear = beamScatter({});
  assert.ok(clear > 0 && clear <= 0.05, `clear air: ${clear}`);
  const fogs = [0, 0.2, 0.5, 1].map((fog) => beamScatter({ fog }));
  for (let k = 1; k < fogs.length; k++) assert.ok(fogs[k] > fogs[k - 1], `more fog, a brighter beam: ${fogs}`);
  assert.ok(beamScatter({ fog: 1 }) > 20 * clear, 'in a thick fog it is many times what it is in clear air');
  assert.ok(beamScatter({ rain: 15 }) > 5 * clear, 'rain shows it');
  assert.ok(beamScatter({ smoke: 1 }) > beamScatter({ rain: 15 }), 'smoke shows it most');
  assert.ok(beamScatter({ fog: 1, day: 1 }) < 0.1 * beamScatter({ fog: 1 }), 'by day it is all but gone');
  assert.ok(beamScatter({ fog: 1, rain: 50, smoke: 1, dust: 1, snow: 1 }) <= BEAM_AIR.max, 'capped');
});

test('a beam fades to its rim and along its length: an open cone, its tip at the lamp', () => {
  const g = beamGeometry(0.3, 16);
  const t = g.attributes.aT.array;
  assert.equal(Math.min(...t), 0);
  assert.ok(Math.abs(Math.max(...t) - 1) < 1e-6);
  const m = makeLightBeam({ len: 9 });
  assert.ok(m.material.isShaderMaterial && m.material.blending === THREE.AdditiveBlending && !m.material.depthWrite, 'additive, no depth');
  assert.ok(/across/.test(m.material.fragmentShader) && /along/.test(m.material.fragmentShader));
});

test('the beams are tiered with the hardware: more on the higher presets', () => {
  for (const L of QUALITY_LEVELS) assert.ok(Number.isInteger(QUALITY_PRESETS[L].beam), L);
  assert.ok(QUALITY_PRESETS.ultra.beam >= QUALITY_PRESETS.medium.beam && QUALITY_PRESETS.medium.beam > QUALITY_PRESETS.lowest.beam);
  setBeamTier(QUALITY_PRESETS.high.beam);
  assert.equal(BEAM_TIER.level, 2);
  setBeamTier(1);
});

test("a car's headlights by night are lamps: a beam each and the spot pool", () => {
  const scene = new THREE.Group();
  const R = new LampRenderer(scene);
  const world = { lamps: [], alarms: [], carBeams: [{ from: [5, 0.7, 5], dir: [1, -0.1, 0], range: 45, cone: 0.38 }] };
  R.setWorld(world);
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(0, 2, 0);
  R.update(0, cam);
  assert.equal(R.carItems.filter((it) => it.g.visible).length, 1, 'a beam for the car');
  assert.ok(R.lights.some((l) => l.intensity > 0), 'a spot light given to it');
  world.carBeams = [];
  R.update(0.1, cam);
  assert.equal(R.carItems.filter((it) => it.g.visible).length, 0, 'gone with the engine');
});

test("a torch beyond the pool's lights still throws its spot where its beam falls (on the ground, on a wall)", async () => {
  const { beamFall } = await import('../src/render/lamps.js');
  const { FlashlightPool } = await import('../src/render/flashlights.js');
  // a world of one wall at x 5..5.25 (voxels of 0.25 m)
  const h = 0.25;
  const world = { h, mat: [0, 1], voxelAt: (x, y, z) => (x >= 5 && x < 5.25 && y >= 0 && y < 3 ? 1 : 0) };
  const wall = beamFall(world, { p: [0, 1.5, 0], dir: [1, 0, 0], range: 20 });
  assert.ok(wall.hit && wall.n[0] === -1 && Math.abs(wall.p[0] - 5) < 1e-6, `on the wall's face: ${JSON.stringify(wall)}`);
  const ground = beamFall(world, { p: [0, 1.5, 0], dir: [0.6, -0.8, 0], range: 20 });
  assert.ok(ground.hit && ground.n[1] === 1, 'on the ground');
  const scene = new THREE.Group();
  const P = new FlashlightPool(scene, 1);
  const src = (k) => ({ pos: [k, 1.5, 0], dir: [0, -0.8, 0.6], key: `t${k}` });
  // (every source large on the screen: the pool's one light to the first, spots for the others)
  const { lod } = await import('../src/render/lod.js');
  const was = lod.level;
  lod.level = (st) => ((st.size = 40), 0);
  try {
    P.update([src(0), src(1), src(2)], world);
  } finally {
    lod.level = was;
  }
  assert.equal(P.used, 1);
  assert.equal(P.fakes.count, 2, 'the two without a light: their spots');
});
