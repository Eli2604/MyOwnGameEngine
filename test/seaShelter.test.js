// FEAT-46 (WP-HARBOUR): a harbour's water is not the open sea's: the waves by how open the water is to them
// (sim/seaShelter.js), read by sim/waveSpray.js (the impacts, the overtopping surge, the spray) and the floats.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { waveSpectrum, waveHeight } from '../src/sim/buoyancy.js';
import { buildShelter, shelterAt, rayFetch, seaLayer, SHELTER } from '../src/sim/seaShelter.js';
import { seaWaves, waveField, stepWaveSpray, surgeAt } from '../src/sim/waveSpray.js';
import { createSimulation, spawnFloor } from '../src/sim/createSimulation.js';
import { SCENARIOS, cloneScene, zoneScene } from './scenes.js';

/** A flat sea w × d m (1 m voxels, the still level at 2.5 m), land where land(x, z) says (standing to 4 m). */
function seaWorld(wd, dp, land) {
  const nx = wd, nz = dp, ny = 5, h = 1;
  const mat = new Uint8Array(nx * ny * nz);
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      const top = land(x + 0.5, z + 0.5) ? 4 : 2;
      for (let y = 0; y < top; y++) mat[x + nx * (y + ny * z)] = 1;
    }
  return { nx, ny, nz, h, mat, sea: { level: 2.5, box: [0, 0, 0, 0] }, geomVersion: 1, time: 0 };
}
// (a fresh breeze, the waves running +z: windDir 90; the sea open to the south edge, z 0)
const SPEC = waveSpectrum({ windSpeed: 12, windDir: 90 });

test('the rules are in their file', () => {
  for (const k of ['cell', 'maxCells', 'landShare', 'rays', 'spread', 'maxFetch', 'diffract', 'diffractMin', 'floor', 'rebuild', 'turn', 'windStep']) assert.ok(k in SHELTER, k);
});

test('the fetch ray: to the first land, Infinity out of the grid over water', () => {
  const water = new Uint8Array(10 * 10).fill(1);
  water[5 + 10 * 2] = 0;
  assert.equal(rayFetch(water, 10, 10, 2, 11, 15, 0, -1, 1000), 10);
  assert.equal(rayFetch(water, 10, 10, 2, 3, 15, 0, -1, 1000), Infinity);
  assert.equal(rayFetch(water, 10, 10, 2, 3, 15, 0, -1, 4), Infinity, 'past maxDist: the open sea');
});

test('an open coast has the open sea at full height', () => {
  const w = seaWorld(160, 120, (x, z) => z > 100);
  const G = buildShelter(w, SPEC);
  for (const x of [20, 80, 140]) assert.ok(shelterAt(G, x, 96) > 0.95, `at the shore (${x}, 96): ${shelterAt(G, x, 96).toFixed(2)}`);
  assert.ok(shelterAt(G, 80, 40) > 0.95, 'out at sea');
});

test('behind a breakwater the waves are much lower; round its head they come back', () => {
  // (a breakwater along z 60–62 from x 20 to 180, the shore at z 100)
  const w = seaWorld(200, 120, (x, z) => z > 100 || (z >= 60 && z < 62 && x >= 20 && x < 180));
  const G = buildShelter(w, SPEC);
  const open = shelterAt(G, 100, 50), lee = shelterAt(G, 100, 72);
  assert.ok(open > 0.95, `in front of it (${open.toFixed(2)})`);
  assert.ok(lee < 0.3 * open, `in its lee (${lee.toFixed(2)})`);
  // the diffraction: past its head more of the waves than in the middle of its lee
  const head = shelterAt(G, 24, 72);
  assert.ok(head > lee + 0.1, `by its head (${head.toFixed(2)}) vs mid-lee (${lee.toFixed(2)})`);
  // without the breakwater the same point is the open sea's
  assert.ok(shelterAt(buildShelter(seaWorld(200, 120, (x, z) => z > 100), SPEC), 100, 72) > 0.95);
});

test('a closed harbour basin is small; its mouth away from the wind', () => {
  // (a basin x 60–140, z 40–90 walled on the south, west and east by moles 3 m thick, its mouth 6 m wide on
  // the east mole's north end; the shore at z 90)
  const mole = (x, z) => (z >= 37 && z < 40 && x >= 57 && x < 143) || (x >= 57 && x < 60 && z >= 37 && z < 90) || (x >= 140 && x < 143 && z >= 37 && z < 84);
  const w = seaWorld(200, 120, (x, z) => z >= 90 || mole(x, z));
  const G = buildShelter(w, SPEC);
  assert.ok(shelterAt(G, 100, 30) > 0.95, 'outside, the open sea');
  const inside = [shelterAt(G, 100, 60), shelterAt(G, 80, 75), shelterAt(G, 120, 50)];
  for (const f of inside) assert.ok(f < 0.2, `inside the basin (${inside.map((v) => v.toFixed(2))})`);
  assert.ok(Math.min(...inside) >= SHELTER.floor - 1e-6, 'never below its floor');
});

test('a void under the land is not water the rays run through (the sea is the layer joined to open sky)', () => {
  const w = seaWorld(60, 60, (x, z) => z > 40);
  // a void at the level under the land (x 0..10, z 42..58): covered
  for (let z = 42; z < 58; z++) for (let x = 0; x < 10; x++) w.mat[x + w.nx * (2 + w.ny * z)] = 0;
  const S = seaLayer(w);
  assert.equal(S.sea[5 + w.nx * 50], 0, 'not sea');
  assert.equal(S.sea[5 + w.nx * 20], 1, 'the open water is');
});

test('seaWaves carries the grid; waveField and waveHeight read it: lower and shorter in the lee', () => {
  const w = seaWorld(200, 120, (x, z) => z > 100 || (z >= 60 && z < 62 && x >= 20 && x < 180));
  const spec = seaWaves(w, { windSpeed: 12, windDir: 90 });
  assert.ok(spec.shelterGrid, 'the grid');
  assert.equal(seaWaves(w, { windSpeed: 12, windDir: 90 }).shelterGrid, spec.shelterGrid, 'cached');
  let open = 0, lee = 0, To = 0, Tl = 0;
  for (let t = 0; t < 20; t += 0.25) {
    const a = waveField(spec, 100, 50, t, 20), b = waveField(spec, 100, 75, t, 20);
    open = Math.max(open, Math.abs(a.eta));
    lee = Math.max(lee, Math.abs(b.eta));
    To = a.T;
    Tl = b.T;
  }
  assert.ok(lee < 0.35 * open, `η: open ${open.toFixed(2)} m, lee ${lee.toFixed(2)} m`);
  assert.ok(Tl < To, `the period shorter in the lee (${Tl.toFixed(2)} < ${To.toFixed(2)} s)`);
  assert.ok(Math.abs(waveHeight(spec, 100, 75, 3)) <= Math.abs(waveHeight({ ...spec, shelterGrid: null }, 100, 75, 3)) * 0.35 + 1e-9);
  // (a turned wind works it out again)
  const g0 = spec.shelterGrid;
  assert.notEqual(seaWaves(w, { windSpeed: 12, windDir: 180 }).shelterGrid, g0);
});

test('the harbour village: small waves at the walk start, and the surge does not reach the street in the default weather', () => {
  const sim = createSimulation(zoneScene(cloneScene(SCENARIOS.fantasy), 'village'));
  const w = sim.world;
  const sp = sim.spawn;
  const floor = spawnFloor(w, sp.p);
  assert.ok(Math.abs(floor - w.sea.level - 0.6) < 0.3, `the start on the quay, 0.6 m over the water (${(floor - w.sea.level).toFixed(2)})`);
  const spec = seaWaves(w, sim.weather);
  // (the water off the quay's edge at the start: the basin, open only to the south)
  const f = shelterAt(spec.shelterGrid, sp.p[0], sp.p[2] + 2);
  assert.ok(f < 0.5, `the harbour's waves under half the open sea's (${f.toFixed(2)})`);
  let wet = 0;
  for (let t = 0; t < 120; t += 0.1) {
    w.time += 0.1;
    stepWaveSpray(sim, 0.1);
    for (const dx of [-1, 0, 1]) if (surgeAt(w, sp.p[0] + dx, sp.p[2], floor)) wet++;
  }
  assert.equal(wet, 0, 'no surge at the walk start in two minutes');
});

test('the harbour village in a southerly gale: its quay open to it, the surge still over the walk start', () => {
  const sc = zoneScene(cloneScene(SCENARIOS.fantasy), 'village');
  sc.weather = { ...sc.weather, windSpeed: 20, windDir: 270 };
  const sim = createSimulation(sc);
  const w = sim.world;
  const sp = sim.spawn;
  const floor = spawnFloor(w, sp.p);
  assert.ok(shelterAt(seaWaves(w, sim.weather).shelterGrid, sp.p[0], sp.p[2] + 2) > 0.8, 'open to the south');
  let wet = 0;
  for (let t = 0; t < 30; t += 0.1) {
    w.time += 0.1;
    stepWaveSpray(sim, 0.1);
    if (surgeAt(w, sp.p[0], sp.p[2], floor)) wet++;
  }
  assert.ok(wet > 0, 'a wave breaks over you');
});

test('a storm still overtops an open quay', () => {
  // (a quay 0.6 m over the sea, open to a 20 m/s gale's waves across 80 m of water to the world's edge)
  const ROCKS = { width: 60, depth: 50, seaLevel: 8, land: 8, deep: 6, slope: 12, pillarX: -12, pillarZ: 8, pillarRadius: 3, pillarHeight: 10, wallX: 12, wallZ: 10, wallLength: 16, wallThick: 2, wallCrest: 3, causeway: true, causewayHeight: 0.5, seed: 4 };
  const sim = createSimulation({ world: { size: [60, 22, 50], h: 0.5, ground: 'none' }, weather: { windSpeed: 20, windDir: 270 }, noFire: true, objects: [{ type: 'seaRocks', params: ROCKS, x: 30, z: 25 }] });
  const w = sim.world;
  const G = seaWaves(w, sim.weather).shelterGrid;
  assert.ok(shelterAt(G, 42, 45) > 0.9, `the breakwater's seaward side open (${shelterAt(G, 42, 45).toFixed(2)})`);
  let surges = 0;
  for (let t = 0; t < 40; t += 0.1) {
    w.time += 0.1;
    stepWaveSpray(sim, 0.1);
    surges = Math.max(surges, w.waveSurges?.length ?? 0);
  }
  assert.ok(surges > 0, 'green water over the top');
});
