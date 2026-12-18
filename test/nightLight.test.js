import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { beamScatter, BEAM_AIR, makeLightBeam, beamGeometry, setBeamTier, BEAM_TIER } from '../src/render/lightBeams.js';
import { QUALITY_PRESETS, QUALITY_LEVELS } from '../src/render/quality.js';
import { LampRenderer } from '../src/render/lamps.js';

/**
 * The night's light (PLAN3 CI, the night pass): the beams of torches, lamps and headlights in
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

test('the stars are hidden by the clouds in front of them and by the fog, not dimmed all over', async () => {
  const { starThroughClouds, starFogOf, starThrough, starOpacity } = await import('../src/render/sky.js');
  const { cloudLayer } = await import('../src/sim/clouds.js');
  const eye = [0, 2, 0];
  const dirs = [];
  for (let k = 0; k < 400; k++) {
    const a = k * 2.399, h = 0.25 + 0.7 * ((k * 0.618) % 1);
    const r = Math.sqrt(1 - h * h);
    dirs.push([Math.cos(a) * r, h, Math.sin(a) * r]);
  }
  const through = (weather) => dirs.map((d) => starThroughClouds(cloudLayer({ time: 23, ...weather }), eye, d));
  const clear = through({ clouds: 0 });
  assert.ok(clear.every((x) => x === 1), 'a clear sky: every star');
  const storm = through({ clouds: 1, cloudKind: 'storm', rain: 16 });
  assert.ok(storm.filter((x) => x > 0.5).length < dirs.length * 0.1, `an overcast storm: next to none (${storm.filter((x) => x > 0.5).length})`);
  const broken = through({ clouds: 0.5, cloudKind: 'cumulus' });
  const shown = broken.filter((x) => x > 0.8).length, hidden = broken.filter((x) => x < 0.2).length;
  assert.ok(shown > 40 && hidden > 40, `a broken sky: stars in the gaps (${shown}), none behind the clouds (${hidden})`);
  // the fog: thick fog hides them; the clear night's haze only near the horizon
  assert.ok(starThrough(starFogOf(0.0011, 0), 1) > 0.9, 'clear: overhead');
  assert.ok(starThrough(starFogOf(0.0011, 0), 0.06) < 0.2, 'clear: not down at the horizon');
  assert.ok(starThrough(starFogOf(0.0011, 0.5), 1) < 0.01, 'in a fog: none');
  assert.ok(starOpacity(-20) > 0.8 && starOpacity(5) === 0, 'by night, not by day');
});

test('the night: lit as the agents see it, never black, the exposure within bounds', async () => {
  const { nightLook, exposureAt, NIGHT } = await import('../src/render/nightLight.js');
  const up = [0.3, 0.8, 0.5];
  const full = nightLook({ moonIllumination: 1, moonDir: up, cover: 0 });
  const moonless = nightLook({ moonIllumination: 0, cover: 0 });
  const overcast = nightLook({ moonIllumination: 0, cover: 1 });
  const cloudyMoon = nightLook({ moonIllumination: 1, moonDir: up, cover: 0.9 });
  assert.ok(full.sky > moonless.sky && moonless.sky > overcast.sky, 'the same order as the agents (perception skyLightOf)');
  const look = (n) => n.hemi * n.exposure; // (what the sky's light comes to on the screen)
  assert.ok(look(full) > look(moonless) && look(moonless) > look(overcast), `${look(full)} > ${look(moonless)} > ${look(overcast)}`);
  assert.ok(look(cloudyMoon) < look(full), 'a moon behind the cloud lights less');
  // never black: the darkest night still a good share of the brightest's
  assert.ok(look(overcast) > 0.4 * look(full), 'the eye adapts');
  for (const n of [full, moonless, overcast, cloudyMoon]) assert.ok(n.exposure >= NIGHT.expoMin && n.exposure <= NIGHT.expoMax, `exposure ${n.exposure}`);
  assert.equal(exposureAt(1, overcast), 1, 'by day: 1');
  assert.ok(exposureAt(0, overcast) <= NIGHT.expoMax && exposureAt(0, full) >= NIGHT.expoMin);
  // a town's glow comes back off the clouds: more under cloud
  const town = nightLook({ cover: 1, city: 1 }), townClear = nightLook({ cover: 0, city: 1 });
  assert.ok(town.glow > townClear.glow && town.hemi > overcast.hemi);
});

test('the power cut: the lamps out, the monitor wall dark, the cameras dead; on again, all back', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { switchCabinet, screenState, monitorPowered } = await import('../src/sim/surveil.js');
  const { diskScene } = await import('../src/editor/sceneKeys.js');
  const sc = diskScene('surveilPost');
  // (the office without its people: the power is the test's to cut)
  const sim = createSimulation({ ...sc, objects: sc.objects.filter((o) => !['enemy', 'squad', 'car'].includes(o.type)), noFire: true });
  for (let k = 0; k < 10; k++) sim.step(sim.dt);
  const w = sim.world;
  const M = w.monitors[0];
  const office = () => w.lamps.filter((L) => L.group === 'office');
  const screens = () => Array.from({ length: M.cols * M.rows }, (_, k) => screenState(M, w.cctvs.filter((c) => c.srv === M.srv)[k]));
  assert.ok(monitorPowered(M) && M.cab, 'the wall on the cabinet');
  assert.ok(office().every((L) => L.on), 'the lights on');
  const before = screens();
  assert.equal(before.filter((s) => s === 'live').length, 5, `five feeds live: ${before}`);
  assert.equal(before[5], 'status', 'the sixth: the recorder\'s list, not a black screen');
  switchCabinet(sim, w.cabinets[0], false);
  for (let k = 0; k < 10; k++) sim.step(sim.dt);
  assert.ok(office().every((L) => !L.on), 'the lights out');
  assert.ok(w.cctvs.every((c) => !c.state.up), 'the cameras dead (their red lights out)');
  assert.ok(screens().every((s) => s === 'off'), 'the monitors dark');
  switchCabinet(sim, w.cabinets[0], true);
  for (let k = 0; k < 10; k++) sim.step(sim.dt);
  assert.equal(screens().filter((s) => s === 'live').length, 5, 'back');
});

test("lightning's strokes are seen and light the scene however slow the frames (the intro's storm on the laptop)", async () => {
  const { View, BOLT_STEP } = await import('../src/render/view.js');
  const fake = { bolts: [{ line: { visible: false, traverse() {} }, t: 0, top: [0, 900, 0] }], root: { remove() {} } };
  let lit = 0, drawn = 0, frames = 0;
  // (frames of half a second each: the bolt's quarter second of flicker would fall between two of them)
  while (fake.bolts.length && frames < 100) {
    View.prototype.updateBolts.call(fake, 0.5);
    frames++;
    if (fake.boltLit > 0) lit++;
    if (fake.bolts[0]?.line.visible) drawn++;
  }
  assert.ok(lit >= 3 && drawn >= 3, `strokes drawn ${drawn}, frames lit ${lit} (of ${frames})`);
  assert.ok(frames <= Math.ceil(0.45 / BOLT_STEP) + 1, 'and gone after its flicker');
});
