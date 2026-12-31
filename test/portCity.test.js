import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, resolveScenario, openScenario, placeBoxes, cloneScene } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MAT } from '../src/sim/materials.js';
import { initCars, boardCar } from '../src/sim/cars.js';
import { driveTo, navGrid, planPath } from '../src/ai/carDriver.js';
import { makeArchipelago } from '../src/world/gen/terrain/archipelago.js';
import { MODELS } from '../src/models/index.js';
import { GROUPS } from '../src/editor/editor.js';
import { SEA_Y, LAND, HARBOUR, HIGHWAY, CITY, QUAY_Z, CITY_ENTRY, ROAD_Z, HW, CROSS, SLIP } from '../src/files/coastFile.js';
// (the coast's surface function: the authoring tool's since round 460, FEAT-488; the land drawn round the places its heightmap)
import { portSurface } from '../tools/authoring/lands/portCoast.js';
// (the port's kinds: model files, public/library/models/<kind>.json, WP-MODELFILES6A)
const PORT_MODELS = Object.fromEntries(['containerBlock', 'containerShip', 'railWagons', 'terminalGate', 'lightMast', 'crashBarrier', 'roadBridge', 'signGantry', 'terminalBuilding'].map((k) => [k, true]));
import { readFileSync } from 'node:fs';
import { registerEntries, normalizeEntry } from '../src/objects/modelLibrary.js';

// (the port's library objects known to the world, as the page's library makes them: FEAT-269, tools/authoring/makePortFiles.mjs)
registerEntries(['ships/ships/container-ship', 'vehicles/rail/container-wagon', 'vehicles/rail/shunting-loco', 'props/lights/yard-light-mast', 'props/lights/road-light-mast', 'props/containers/container-40', 'props/containers/container-20'].map((id) => normalizeEntry(JSON.parse(readFileSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8')))));

const pc = SCENARIOS.portCity;
const boxes = placeBoxes(pc);
const box = (n) => boxes.find((b) => b.name === n);
const overlap = (a, b) => [0, 1, 2].every((k) => a.min[k] < b.max[k] && b.min[k] < a.max[k]);
// the world's own places (a city building's inside is a zone too, to go to by its door, but no place of the world's)
const tops = Object.keys(pc.zones).filter((k) => !pc.zones[k].interior);
const of = (zone, type) => pc.zones[zone].objects.filter((o) => o.type === type);

// each place built once (its build time and its steps measured: the numbers are logged)
const built = {};
function place(zone) {
  if (!built[zone]) {
    const t0 = performance.now();
    const sim = createSimulation({ ...cloneScene(pc), zone });
    built[zone] = { sim, buildMs: performance.now() - t0 };
  }
  return built[zone];
}

test('the Port city world: places along a coast (harbour, highway, city; the railway on to Eastgate), neighbours, their boxes in the overview', () => {
  assert.equal(pc.name, 'Port city');
  assert.ok(pc.places && pc.zones);
  assert.deepEqual(tops.sort(), ['city', 'city2', 'harbour', 'highway', 'railway']);
  // the city's buildings' insides: zones in the city, flagged (left out of the places' lists and boxes)
  const ins = Object.entries(pc.zones).filter(([, z]) => z.interior);
  assert.ok(ins.length > 50, `${ins.length} insides`);
  for (const [k, z] of ins) assert.ok(['city', 'city2'].includes(z.within), k);
  assert.ok(Object.keys(pc.zones).filter((k) => !tops.includes(k)).every((k) => pc.zones[k].interior), 'every other zone an inside');
  assert.equal(pc.startZone, 'harbour');
  for (const n of ['harbour', 'highway', 'city', 'railway', 'city2']) {
    assert.equal(pc.zones[n].group, 'port', `${n}: one group`);
    assert.deepEqual(resolveScenario(n), { scenario: 'portCity', zone: n });
    assert.equal(openScenario(n).startZone, n);
  }
  assert.deepEqual(resolveScenario('portCity'), { scenario: 'portCity', zone: null });
  // the boxes: none overlap; side by side, the highway from the harbour's east edge to the city's west edge
  assert.deepEqual(boxes.map((b) => b.name).sort(), ['city', 'city2', 'harbour', 'highway', 'railway']);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) assert.ok(!overlap(boxes[i], boxes[j]), `${boxes[i].name} / ${boxes[j].name} overlap`);
  assert.equal(box('highway').min[0], box('harbour').max[0]);
  assert.equal(box('highway').max[0], box('city').min[0]);
  assert.ok(box('highway').max[0] - box('highway').min[0] >= 300, 'a long highway');
  // the city: ~300 × 300 m, the highway's axis at its west edge halfway down (the city builder's entry)
  assert.deepEqual([CITY.size[0], CITY.size[2]], [300, 300]);
  assert.deepEqual(CITY_ENTRY, [0, 150]);
  assert.equal(CITY.origin[2] + CITY_ENTRY[1], ROAD_Z);
  assert.ok(ROAD_Z > HIGHWAY.origin[2] && ROAD_Z < HIGHWAY.origin[2] + HIGHWAY.size[2]);
  // the deploy point: on the quay, a walk-in start
  const hz = pc.zones.harbour;
  assert.ok(hz.deploy && hz.walkStart);
  assert.ok(hz.walkStart.p[2] < QUAY_Z && hz.walkStart.p[2] > QUAY_Z - 30, 'on the quay');
  // its models, in the editor's palette
  for (const k of Object.keys(PORT_MODELS)) {
    assert.ok(MODELS[k], k);
    assert.ok(GROUPS.some(([, ks]) => ks.includes(k)), `${k} in the palette`);
  }
});

test('one ground: the land drawn round the places is the land their voxels are made of; the sea south of the coast', () => {
  const A = makeArchipelago(pc.archipelago);
  // (the land drawn: the heightmap made from the surface function, public/library/lands/portCoast.land.json: on its whole
  // metres the function's height to its centimetre step)
  for (const [x, z] of [[100, 50], [239, 40], [241, 40], [400, 5], [639, 40], [700, 100], [-50, 50], [400, 140]]) assert.ok(Math.abs(A.heightAt(x, z) - portSurface(x, z).y) < 0.0051, `drawn at ${x}, ${z}`);
  assert.equal(portSurface(120, 50).y, LAND);
  assert.ok(portSurface(120, QUAY_Z + 5).y < -5, 'deep water off the quay');
  assert.ok(A.heightAt(800, CITY.origin[2] + CITY.size[2] + 20) < -5, 'the sea off the city');
  assert.ok(A.heightAt(450, 200) < -5 && A.heightAt(450, -200) === LAND, 'the coast between them');
});

test('the harbour: a quay along deep water, gantry cranes over a moored container ship, stacks in blocks, straddle carriers, reefers, a rail spur, the gate', () => {
  // (the cranes, the straddle carriers and the boxes they move: the terminal's, drawn moving: test/portTerminal.test.js)
  const term = pc.zones.harbour.terminal;
  assert.equal(term.cranes.length, 3);
  assert.ok(term.carriers >= 4);
  assert.equal(of('harbour', 'stsCrane').length, 0);
  // (the ship, the train and the masts: library objects, FEAT-269: tools/authoring/makePortFiles.mjs, test/portObjects.test.js)
  const lib = (id) => of('harbour', 'imported').filter((o) => o.params.id.split('#')[0] === id);
  assert.equal(lib('ships/ships/container-ship').length, 1);
  const blocks = of('harbour', 'containerBlock');
  assert.ok(blocks.length + term.blocks.length >= 6 && blocks.some((b) => b.params.reefer), 'blocks of stacks, a reefer block');
  assert.ok(lib('vehicles/rail/container-wagon').length >= 1 && of('harbour', 'terminalGate').length === 1);
  const { sim, buildMs } = place('harbour');
  const w = sim.world;
  const H = w.h;
  const land = SEA_Y + LAND - HARBOUR.origin[1]; // (its frame)
  // the quay: a concrete wall from the land down to the place's floor at its edge, open water beyond
  const top = (x, z) => {
    for (let y = w.ny - 1; y >= 0; y--) if (w.mat[w.idx(Math.floor(x / H), y, Math.floor(z / H))]) return { y: (y + 1) * H, m: w.mat[w.idx(Math.floor(x / H), y, Math.floor(z / H))] };
    return null;
  };
  for (const x of [5, 120, 230]) {
    const q = top(x, QUAY_Z - 0.5);
    assert.ok(q && q.y === land && q.m === MAT.concrete, `the quay's edge at x ${x}`);
    for (let y = 1; y < land; y += H) assert.ok(w.mat[w.idx(Math.floor(x / H), Math.floor(y / H), Math.floor((QUAY_Z - 0.5) / H))], `its wall at y ${y}`);
  }
  for (const x of [5, 230]) assert.equal(top(x, QUAY_Z + 3), null, `open water at x ${x}`);
  // the ship alongside: its hull above the water, boxes on its deck, under the cranes' booms
  assert.ok(top(110, QUAY_Z + 14).y > SEA_Y - HARBOUR.origin[1] + 4, 'the ship stands out of the water');
  // the terminal at work in it
  assert.ok(w.terminal && w.terminal.cranes.length === 3 && w.terminal.boxes.length > 150, 'the terminal');
  // steel: the yard's other blocks, the ship
  let steel = 0;
  for (let k = 0; k < w.solidCount; k++) if (w.mat[w.solids[k]] === MAT.steel) steel++;
  assert.ok(steel > 10000, `${steel} steel voxels`);
  assert.ok(w.sea && Math.abs(w.sea.level - (SEA_Y - HARBOUR.origin[1])) < 1e-9, 'the sea at its level');
  assert.ok(w.portals.some((p) => p.to === 'highway'), 'the road out');
  console.log(`harbour: ${w.nx}×${w.ny}×${w.nz} cells, ${w.solidCount} solids, built in ${buildMs.toFixed(0)} ms`);
});

test('the highway: a car driven by the AI from the harbour end to the city end, on the road all the way; a route off it onto the crossroad by a slip road', { timeout: 10 * 60 * 1000 }, () => {
  const axis = ROAD_Z - HIGHWAY.origin[2];
  const sc = cloneScene(pc);
  // (a car on the eastbound carriageway at the harbour end, nose east)
  sc.zones.highway.objects.push({ type: 'car', params: {}, x: 6, z: axis + 5.5, y: 'auto', rotation: 0 });
  const sim = createSimulation({ ...sc, zone: 'highway', noFire: true });
  const w = sim.world;
  const c = initCars(w)[0];
  const G = navGrid(w);
  const cellAt = (x, z) => Math.floor(x / G.cs) + G.nx * Math.floor(z / G.cs);
  // its route planned along the carriageway: road all the way
  const end = [HIGHWAY.size[0] - 6, 0, axis + 5.5];
  const path = planPath(G, [c.x, 0, c.z], end);
  assert.ok(path, 'a route');
  for (let k = 1; k < path.length; k++)
    for (let t = 0; t <= 1; t += 0.01) {
      const x = path[k - 1][0] + (path[k][0] - path[k - 1][0]) * t;
      const z = path[k - 1][2] + (path[k][2] - path[k - 1][2]) * t;
      assert.equal(G.road[cellAt(x, z)], 1, `road at ${x.toFixed(0)}, ${z.toFixed(0)}`);
    }
  // off at the exit: onto the crossroad north of the bridge, by the slip road (road cells, off the carriageway)
  const cross = [(CROSS.u0 + CROSS.u1) / 2, 0, axis + SLIP.out + 1];
  const exit = planPath(G, [c.x, 0, c.z], cross);
  assert.ok(exit, 'a route to the crossroad');
  let onSlip = 0;
  for (const p of exit) {
    assert.equal(G.road[cellAt(p[0], p[2])], 1, `road at ${p[0]}, ${p[2]}`);
    if (Math.abs(p[2] - axis) > HW.half + 0.5) onSlip++;
  }
  assert.ok(onSlip > 0, 'by the slip road');
  // driven there
  const driver = { mass: 80, p: [0, 0, 0] };
  boardCar(c, driver, 0);
  driveTo(c, end, { speed: 20 });
  let onRoad = 0;
  let n = 0;
  let vmax = 0;
  for (let t = 0; t < 60 && !(c.drive.done && Math.abs(c.u) < 0.2); t += 1 / 30) {
    sim.step(1 / 30);
    n++;
    if (c.groundInfo?.road) onRoad++;
    vmax = Math.max(vmax, c.u);
  }
  assert.ok(c.drive.done, `got there (${c.x.toFixed(1)}, ${c.z.toFixed(1)}): ${c.drive.log}`);
  assert.ok(Math.hypot(c.x - end[0], c.z - end[2]) < 5, `at the city end (${c.x.toFixed(1)}, ${c.z.toFixed(1)})`);
  assert.ok(onRoad / n > 0.95, `on the road ${((100 * onRoad) / n).toFixed(0)} % of the way`);
  assert.ok(vmax > 15, `at speed (${vmax.toFixed(1)} m/s)`);
  assert.ok(Math.abs(c.z - end[2]) < 2, 'in its lane');
  assert.ok(c.damage < 0.01, 'without a scrape');
});

test('the city: its place (its ground at the land’s level, its waterfront), what the city builder makes in it or nothing yet; the way back to the highway', () => {
  const zd = pc.zones.city;
  assert.equal(zd.world.ground, 'soil');
  assert.equal(zd.origin[1] + zd.world.h, SEA_Y + LAND, 'its ground layer’s top at the land’s level');
  const { sim } = place('city');
  const w = sim.world;
  assert.ok(w.sea && w.sea.level < 0, 'the sea below its ground (its waterfront)');
  assert.ok(w.portals.some((p) => p.to === 'highway'));
  // coming in from the highway you arrive on the city's level (its streets: one voxel over the
  // ground layer, library/models/cityStreets.json), not in the ground under it
  const back = w.portals.find((p) => p.to === 'highway');
  const level = 2 * w.h;
  assert.ok(Math.abs(back.arrive.p[1] - level) < 1e-6, `arrive at ${back.arrive.p[1]}`);
  assert.ok(w.mat[w.voxelAt(back.arrive.p[0], level - w.h / 2, back.arrive.p[2])], 'on the street layer');
  assert.equal(w.mat[w.voxelAt(back.arrive.p[0], level + w.h / 2, back.arrive.p[2])], 0, 'nothing over it');
  const sign = zd.objects.find((o) => o.type === 'signpost');
  assert.ok(sign.x < 6 && Math.abs(sign.z - CITY_ENTRY[1]) < 20, 'at the entry');
});

test('the places are joined both ways: signposts at the roads’ ends', () => {
  const ports = {};
  for (const n of tops) ports[n] = place(n).sim.world.portals;
  for (const [n, list] of Object.entries(ports))
    for (const p of list) {
      assert.ok(pc.zones[p.to], `${n} → ${p.to}`);
      if (pc.zones[p.to].interior) continue; // (a building's door: its inside and back, test/cityBuildings.test.js)
      assert.ok(ports[p.to].some((q) => q.to === n), `the road ${n} → ${p.to} has its way back`);
    }
  assert.ok(ports.harbour.some((p) => p.to === 'highway') && ports.highway.some((p) => p.to === 'city'));
});

test('cheap enough: each place builds in seconds and steps in tens of milliseconds (dt 0.2)', { timeout: 10 * 60 * 1000 }, () => {
  const rows = [];
  for (const n of tops) {
    const { sim, buildMs } = place(n);
    for (let k = 0; k < 6; k++) sim.step(0.2); // (settling: the first steps wake everything)
    const ts = [];
    for (let k = 0; k < 15; k++) {
      const t0 = performance.now();
      sim.step(0.2);
      ts.push(performance.now() - t0);
    }
    ts.sort((a, b) => a - b);
    const med = ts[ts.length >> 1];
    rows.push(`${n}: built ${buildMs.toFixed(0)} ms, step ${med.toFixed(1)} ms (median)`);
    // (loose bounds: a loaded machine runs slower; the targets are < 8 s and < 60 ms)
    assert.ok(buildMs < 15000, `${n}: built in ${buildMs.toFixed(0)} ms`);
    assert.ok(med < 200, `${n}: ${med.toFixed(1)} ms a step`);
  }
  console.log(rows.join('\n'));
});
