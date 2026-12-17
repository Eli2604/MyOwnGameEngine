import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SCENARIOS, SCENARIO_ALIASES, cloneScene, zoneScene } from '../src/scenarios.js';
import { buildWorld, createSimulation } from '../src/sim/createSimulation.js';
import { CHERRY_AVENUE } from '../src/fantasyWorld.js';
import { CASTLE } from '../src/models/fantasyIsland.js';
import { smoothWaterColumns } from '../src/render/waterSurface.js';
import { familyBody } from '../src/render/cityLife.js';
import { buildCarMesh, CAR_OBJECT } from '../src/rig/vehicleMeshes.js';
import { loadObjectFiles } from '../src/render/objectFiles.js';
import { carFamilies } from '../src/render/carBodies.js';
import { coarseSurface } from '../src/render/scenery.js';
import { colossusFigureGeometry } from '../src/render/colossusFigure.js';
import { MATERIALS } from '../src/sim/materials.js';
import { F_HIDDEN } from '../src/sim/world.js';
import { ANIMAL_CALLS } from '../src/sim/animals.js';
import { edgeAway } from '../src/sim/herds.js';

const solidAt = (w) => (p) => {
  const ix = Math.floor(p[0] / w.h), iy = Math.floor(p[1] / w.h), iz = Math.floor(p[2] / w.h);
  if (ix < 0 || iy < 0 || iz < 0 || ix >= w.nx || iy >= w.ny || iz >= w.nz) return 0;
  return w.mat[w.idx(ix, iy, iz)];
};

test("castleAvenue's camera: on the road below the cherries, outside their crowns, a clear view up the avenue", () => {
  const { camera, target } = SCENARIO_ALIASES.castleAvenue.view;
  for (const t of CHERRY_AVENUE) {
    const d = Math.hypot(t.x - CASTLE.origin[0] - camera[0], t.z - CASTLE.origin[2] - camera[2]);
    assert.ok(d > 3.5, `outside the crown of the cherry at ${t.x}, ${t.z} (${d.toFixed(1)} m)`);
  }
  const { world: w } = buildWorld(zoneScene(cloneScene(SCENARIOS.fantasy), 'castle'));
  const at = solidAt(w);
  assert.equal(at(camera), 0, 'in air');
  for (let t = 0; t <= 1; t += 0.01) assert.equal(at(camera.map((c, i) => c + (target[i] - c) * t)), 0, `clear at ${t.toFixed(2)}`);
});

test("spiderForest's camera: in front of the web, the spider at its hub in the middle of the view, nothing in the way", () => {
  const sc = cloneScene(SCENARIOS.spiderForest);
  const sim = createSimulation(sc);
  sim.step(0.2);
  const S = sim.world.giantSpiders[0];
  const { camera, target } = SCENARIOS.spiderForest.view;
  const d = Math.hypot(S.p[0] - camera[0], S.p[1] - camera[1], S.p[2] - camera[2]);
  assert.ok(d > 3 && d < 7, `close (${d.toFixed(1)} m)`);
  const v = [target[0] - camera[0], target[1] - camera[1], target[2] - camera[2]];
  const s = [S.p[0] - camera[0], S.p[1] - camera[1], S.p[2] - camera[2]];
  const cos = (v[0] * s[0] + v[1] * s[1] + v[2] * s[2]) / (Math.hypot(...v) * Math.hypot(...s));
  assert.ok(cos > Math.cos((8 * Math.PI) / 180), 'the spider in the middle');
  const at = solidAt(sim.world);
  // (clear but for the last half metre, where the pines' needles reach in round its web)
  for (let t = 0; t <= 0.85; t += 0.01) assert.equal(at(camera.map((c, i) => c + (S.p[i] - c) * t)), 0, `clear to it at ${t.toFixed(2)}`);
});

test("a pond's surface: its depth and its bed's colour smoothed across the columns (no stepped edge between the shallow and the deep)", () => {
  const nx = 30, cols = new Map();
  for (let cx = 0; cx < nx; cx++) for (let cz = 0; cz < 12; cz++) cols.set(cx + nx * cz, { cx, cz, y: 4, depth: cx < 15 ? 0.3 : 1.8, floor: [0.7, 0.7, 0.65] });
  const S = smoothWaterColumns(cols, nx, 3);
  const row = Array.from({ length: nx }, (_, x) => S.get(x + nx * 6).depth);
  for (let x = 1; x < nx; x++) assert.ok(row[x] - row[x - 1] < 0.45, `no step at ${x} (${row[x - 1].toFixed(2)} → ${row[x].toFixed(2)})`);
  assert.ok(row[2] < 0.35 && row[nx - 3] > 1.75, 'shallow stays shallow, deep deep, away from the edge');
  // (another level, a basin above it: not mixed in)
  cols.set(5 + nx * 6, { cx: 5, cz: 6, y: 9, depth: 3, floor: [0, 0, 0] });
  assert.ok(Math.abs(smoothWaterColumns(cols, nx, 3).get(4 + nx * 6).depth - 0.3) < 1e-9);
});

test('a car under the dynamics drawn with the traffic\'s shaped body (not the boxes), its paint its colour', async () => {
  await loadObjectFiles([CAR_OBJECT]);
  await carFamilies();
  const m = buildCarMesh({});
  const mats = { paint: new THREE.MeshPhysicalMaterial(), glass: new THREE.MeshStandardMaterial(), detail: new THREE.MeshStandardMaterial() };
  const fb = familyBody(m, { kind: 'car', color: '#336699' }, mats);
  assert.ok(m.body.children.filter((o) => o !== fb).every((o) => !o.visible), 'the boxes hidden');
  assert.ok(fb.visible && fb.children.length === 3);
  assert.equal(fb.children[0].material.color.getHexString(), '336699');
  const b = new THREE.Box3().setFromObject(fb);
  assert.ok(Math.abs(b.max.x - b.min.x - 4.4) < 0.3 && b.min.y > -0.05, 'a car\'s length, on its wheels');
});

test("the sea colossus: its figure a smooth mesh (its voxels simulated, hidden under it), not half-metre cubes; from afar its rock in cells and the figure over it", () => {
  const { world: w } = buildWorld(zoneScene(cloneScene(SCENARIOS.fantasy), 'colossus'));
  const sea = w.sea?.level ?? 9.25;
  const pr = w.props.find((q) => q.type === 'colossusFigure');
  assert.ok(pr && pr.params.shapes.length > 20, 'the figure a prop');
  const g = colossusFigureGeometry(pr.params.shapes);
  g.computeBoundingBox();
  assert.ok(g.boundingBox.max.y - g.boundingBox.min.y > 20 && g.attributes.position.count > 5000, 'tall, smooth (many vertices)');
  // its voxels there (sandstone, simulated) but hidden
  let hid = 0, shown = 0;
  for (let i = 0; i < w.mat.length; i++) if (w.mat[i] && MATERIALS[w.mat[i]].name === 'sandstone') (w.flags[i] & F_HIDDEN ? hid++ : shown++);
  assert.ok(hid > 1000 && shown < hid * 0.05, `its voxels hidden (${hid} hidden, ${shown} shown)`);
  const run = () => {
    let mesh = null;
    const gen = coarseSurface(w, sea, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), (m) => (mesh = m), () => true);
    while (!gen.next().done);
    let top = -Infinity;
    const M = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, M);
      M.decompose(p, q, s);
      top = Math.max(top, p.y);
    }
    return top;
  };
  const top = run();
  assert.ok(top < sea + 5, `the far-off cells only its rock and pedestal (${top.toFixed(1)})`);
});

test("the herds: an animal's call does not stampede the pasture (only a shot, a blast, a roar does); fleeing, they turn off the place's edge", () => {
  for (const k of ['bark', 'birds', 'snort', 'trumpet', 'bellow']) assert.ok(ANIMAL_CALLS.has(k), k);
  const w = { size: [100, 10, 80] };
  assert.deepEqual(edgeAway(w, [50, 0, 40]), [0, 0]);
  const [, z] = edgeAway(w, [50, 0, 2]);
  assert.ok(z > 0.8, 'off the north edge');
  const [x] = edgeAway(w, [99, 0, 40]);
  assert.ok(x < -0.9, 'off the east edge');
});

test('the pasture: the herds keep to their ground for minutes (no stampede at every bark), none piled at its edge', () => {
  const sim = createSimulation(cloneScene(SCENARIOS.pasture));
  const w = sim.world;
  let fears = 0, edge = 0;
  const far = {};
  for (let k = 0; k < 900; k++) {
    sim.step(0.2);
    for (const a of w.animals) if (a.fear && a.fear.since !== a._fs) (a._fs = a.fear.since), fears++;
    if (k % 30 === 0)
      for (const H of Object.values(w.herds ?? {})) {
        const m = H.members.filter((b) => !b.dead);
        // (the saddled horse by the gate: ridden off by whoever takes it, not a herd's)
        if (!m.length || (m[0].range ?? 12) < 4 || !['deer', 'boar', 'horse', 'cattle', 'sheep'].includes(m[0].species)) continue;
        far[H.key] = Math.max(far[H.key] ?? 0, Math.hypot(H.centre[0] - m[0].home[0], H.centre[2] - m[0].home[2]) / (m[0].range ?? 12));
        edge = Math.max(edge, m.filter((b) => b.p[2] < 4 || b.p[0] < 4 || b.p[0] > w.size[0] - 4 || b.p[2] > w.size[2] - 4).length);
      }
  }
  assert.ok(fears < 40, `a few frights, not a stampede a minute (${fears})`);
  for (const [k, v] of Object.entries(far)) assert.ok(v < 1.6, `${k} near its ground (${v.toFixed(2)} of its range)`);
  assert.ok(edge <= 2, `none piled at the edge (${edge})`);
});

test("the city's road edges: a straight band each side of the carriageway's edge (asphalt in, pavement out, a kerb on it) over the ground's sawtooth", async () => {
  const { CityMarks, EDGE_BAND } = await import('../src/render/cityMarks.js');
  const parent = new THREE.Group();
  const M = new CityMarks(parent);
  const S = { y: 1, nodes: [{ x: 10, z: 50, deg: 1 }, { x: 70, z: 50, deg: 1 }], edges: [{ a: 0, b: 1, i: 0, len: 60, ux: 1, uz: 0, halfW: 4, pave: 3, kind: 'street', perDir: 1, laneW: 4 }] };
  const world = { nx: 100, nz: 100, h: 1, colTop: new Int16Array(100 * 100).fill(0), city: { S } };
  M.update(world);
  assert.equal(M.bands.length, 3);
  const road = M.bands.find((m) => /road/.test(m.name));
  road.geometry.computeBoundingBox();
  const zs = [];
  const P = road.geometry.attributes.position;
  for (let i = 0; i < P.count; i++) zs.push(+P.getZ(i).toFixed(3));
  const set = [...new Set(zs)].sort((a, b) => a - b);
  assert.deepEqual(set, [50 - 4, 50 - 4 + EDGE_BAND, 50 + 4 - EDGE_BAND, 50 + 4].map((v) => +v.toFixed(3)), 'straight, along the true edge');
  M.dispose();
  assert.equal(parent.children.length, 0);
});
