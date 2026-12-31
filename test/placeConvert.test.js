// FEAT-232 (round 56, WP-GHOME): one area kind for agents. An old scene's in-frame group home and drawn patrol
// area made places in the world (ai/placeConvert.js) on the same ground; a herd's and a flock's goals in the
// world place while the group moves; a patrol on a shared place; the terrain's area, the group's home and the
// patrol all read through ai/placeAreas.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seed } from './seed.js';
import { buildScene } from '../src/models/voxelizer.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { rotationMatrix } from '../src/models/composite.js';
import { defaultParams } from '../src/models/index.js';
import { newArea } from '../src/world/gen/terrain/terrain.js';
import { worldPlaces, findPlace, placeHome, linkPlaces, sceneAreaList } from '../src/ai/placeAreas.js';
import { toWorldAreas, inFrameArea, toFrame } from '../src/ai/placeConvert.js';
import { pointInPolygon } from '../src/ai/patrol.js';
import { normalizeGroup, groupParams, homePolygon, GROUP_PRESETS } from '../src/ai/groups.js';
import { previewWorld, stepGroup } from '../src/ai/groupBehaviour.js';

const SIZE = { size: [80, 6, 80], h: 0.5 };
const clone = (o) => JSON.parse(JSON.stringify(o));
const preset = (id) => GROUP_PRESETS.find((g) => g.id === id);
const YARD = newArea({ id: 'area-yard', name: 'Yard', shape: 'rectangle', x: 10, z: -6, width: 12, depth: 8, rotation: 30, height: 0, slope: 0, surface: 'keep' });
const terrain = (over = {}) => ({ type: 'terrain', params: { width: 70, depth: 70, base: 0.5, surface: 'soil', areas: [YARD] }, x: 40, z: 40, rotation: 90, ...over });
/** The object k's polygon (its own frame) where the built world put it: [[x, z]…]. */
const inWorld = (world, k, poly) => {
  const o = world.origins[k];
  const R = rotationMatrix(world.objectTree[k].rec.rotation);
  return poly.map(([x, z]) => [o[0] + R[0] * x + R[2] * z, o[2] + R[6] * x + R[8] * z]);
};
const near = (A, B, tol = 0.03) => A.length === B.length && A.every((p, i) => Math.hypot(p[0] - B[i][0], p[1] - B[i][1]) <= tol);
const centre = (P) => [P.reduce((s, q) => s + q[0], 0) / P.length, P.reduce((s, q) => s + q[1], 0) / P.length];

test('toFrame: the inverse of a turned frame', () => {
  const R = rotationMatrix(37);
  const [lx, lz] = [3.5, -2];
  const x = 10 + R[0] * lx + R[2] * lz, z = -4 + R[6] * lx + R[8] * lz;
  const [a, b] = toFrame(R, 10, -4, x, z);
  assert.ok(Math.abs(a - lx) < 1e-9 && Math.abs(b - lz) < 1e-9);
});

test('an old scene: a group\'s home round it made a place in the world, on the same ground', () => {
  // a herd placed turned 30°, its home a polygon of its own frame (the old kind), and one round it (radius)
  const poly = [[-20, -10], [25, -12], [18, 15], [-15, 20]];
  const deer = normalizeGroup({ ...preset('preset-deer'), home: { shape: 'polygon', r: 30, points: poly } });
  const sheep = normalizeGroup(preset('preset-sheep'));
  const old = { world: SIZE, objects: [terrain(), { type: 'agentGroup', params: groupParams(deer, []), x: 30, z: 50, rotation: 30 }, { type: 'agentGroup', params: groupParams(sheep, []), x: 55, z: 25 }, { type: 'agentGroup', params: groupParams(normalizeGroup(preset('preset-fireteam')), []), x: 20, z: 20 }] };
  assert.deepEqual(inFrameArea(old.objects[1]), { kind: 'home', poly });
  assert.equal(inFrameArea(old.objects[3]), null, 'men: no home to convert (they would walk it as a patrol)');
  const before = buildScene(clone(old)).world;
  const want1 = inWorld(before, 1, poly);
  const want2 = inWorld(before, 2, homePolygon(sheep.home));
  const scene = clone(old);
  const R = toWorldAreas(scene);
  assert.deepEqual(R.converted.map((c) => [c.k, c.kind]), [[1, 'home'], [2, 'home']]);
  assert.equal(scene.objects[1].params.homeArea, R.converted[0].id);
  assert.equal(scene.objects[3].params.homeArea, undefined);
  // saved with the scene (a JSON round trip) and read as places of the terrain
  const back = JSON.parse(JSON.stringify(scene));
  const { world } = buildScene(back);
  const P = worldPlaces(world);
  const p1 = findPlace(P, back.objects[1].params.homeArea);
  const p2 = findPlace(P, back.objects[2].params.homeArea);
  assert.ok(near(p1.poly, want1), `the herd's home where it was: ${JSON.stringify(p1.poly)} vs ${JSON.stringify(want1)}`);
  assert.ok(near(p2.poly, want2), 'the flock of sheep\'s circle where it was');
  assert.equal(back.objects[0].params.areas.length, 3, 'two places on the terrain beside its own area');
  assert.ok(back.objects[0].params.areas.slice(1).every((a) => a.height === 0 && a.surface === 'keep' && a.shape === 'polygon'), 'places: they change nothing of the ground');
  // the herd's animals keep to it
  const herd = world.animals.filter((a) => a.group === deer.name);
  assert.ok(herd.length >= 8 && herd.every((a) => near(a.homeArea, p1.poly, 1e-9)));
  // the same scene, the same ids; once made, nothing more to make
  assert.deepEqual(toWorldAreas(clone(old)).converted.map((c) => c.id), R.converted.map((c) => c.id));
  assert.deepEqual(toWorldAreas(scene).converted, [], 'idempotent');
  // the group moved: its home stays where it was (a place in the world)
  back.objects[1].x = 10;
  back.objects[1].rotation = 0;
  const moved = findPlace(worldPlaces(buildScene(back).world), back.objects[1].params.homeArea);
  assert.deepEqual(moved.poly, p1.poly);
  // a scene without a terrain: kept as it is (the in-frame home works as before)
  const bare = { world: SIZE, objects: [{ type: 'agentGroup', params: groupParams(deer, []), x: 30, z: 30 }] };
  assert.deepEqual(toWorldAreas(bare), { converted: [], kept: [0] });
  assert.equal(bare.objects[0].params.homeArea, undefined);
});

test('a herd\'s goals and a flock\'s wander targets stay in the world place while the group moves', () => {
  seed(7);
  const deer = normalizeGroup({ ...preset('preset-deer'), home: { r: 12 } });
  const scene = { world: SIZE, weather: { windSpeed: 0 }, noFire: true, objects: [terrain(), { type: 'agentGroup', params: groupParams(deer, []), x: 40, z: 40 }] };
  toWorldAreas(scene);
  const ref = scene.objects[1].params.homeArea;
  // the herd put down 30 m off its home after the home was made: it goes back to it, its goals in the place
  scene.objects[1].x = 65;
  scene.objects[1].z = 62;
  const sim = createSimulation(scene);
  const P = findPlace(worldPlaces(sim.world), ref);
  let goals = 0, inside = 0;
  let c0 = null;
  for (let k = 0; k < 400; k++) {
    sim.step(0.25);
    c0 ??= Object.values(sim.world.herds ?? {})[0]?.centre.slice() ?? null;
    for (const H of Object.values(sim.world.herds ?? {})) if (H.goal) goals++, (inside += pointInPolygon(P.poly, H.goal[0], H.goal[2]) ? 1 : 0);
  }
  assert.ok(goals > 0);
  assert.equal(inside, goals, `every goal in the place (${inside}/${goals})`);
  const C = Object.values(sim.world.herds)[0].centre;
  assert.ok(c0 && Math.hypot(C[0] - c0[0], C[2] - c0[2]) > 3, 'the herd moved, back towards its home');
  // a flock (the Groups editor's preview, ai/groupBehaviour.js): its home the place, 30 m off where it starts
  const birds = normalizeGroup(preset('preset-starlings'));
  const [pcx, pcz] = centre(P.poly);
  const off = P.poly.map(([x, z]) => [x - pcx + 30, z - pcz]);
  const W = previewWorld(birds, [], { seed: 3, home: placeHome({ ...P, poly: off }) });
  const mid = () => centre(W.members.map((m) => [m.p[0], m.p[2]]));
  const m0 = mid();
  let wander = 0;
  for (let k = 0; k < 900; k++) {
    stepGroup(W, 1 / 15);
    if (W.goal) assert.ok(pointInPolygon(off, W.goal[0], W.goal[1]), `the flock's target ${W.goal} in the place`), wander++;
  }
  assert.ok(wander > 0);
  const m1 = mid();
  assert.ok(Math.hypot(m1[0] - m0[0], m1[1] - m0[1]) > 8, 'the flock moved, its targets in the place all the while');
});

test('a patrol on a shared place: two posts name one area; an old drawn patrol area made a place on the same ground', () => {
  seed(4);
  const objects = [terrain(), { type: 'enemy', params: { count: 2, spread: 1, homeArea: 'area-yard' }, x: 20, z: 60, y: 'auto' }, { type: 'squad', params: { ...defaultParams('squad'), homeArea: 'Yard' }, x: 60, z: 20 }];
  const { world } = buildScene({ world: SIZE, objects: clone(objects) });
  const yard = findPlace(worldPlaces(world), 'area-yard');
  const posts = new Set(world.enemies.map((e) => e.objIndex));
  assert.ok(posts.size >= 2, 'both objects\' men');
  for (const e of world.enemies) assert.deepEqual(e.area.corners.map((c) => [c[0], c[2]]), yard.poly, 'the one place');
  // an old guard post with its patrol drawn in its own frame, turned 45°: a place now, its men on the same ground
  const old = { world: SIZE, objects: [terrain(), { type: 'enemy', params: { count: 1, spread: 0, patrolArea: '-6,-4; 6,-4; 6,4; -6,4' }, x: 25, z: 30, rotation: 45 }] };
  const was = buildScene(clone(old)).world.enemies[0].area.corners.map((c) => [c[0], c[2]]);
  const scene = clone(old);
  const R = toWorldAreas(scene);
  assert.deepEqual(R.converted.map((c) => c.kind), ['patrol']);
  assert.equal(scene.objects[1].params.patrolArea, '', 'the drawn area cleared');
  assert.equal(scene.objects[1].params.homeArea, R.converted[0].id);
  const e = buildScene(scene).world.enemies[0];
  assert.equal(e.area.mode, 'area');
  assert.ok(near(e.area.corners.map((c) => [c[0], c[2]]), was), `the same corners: ${JSON.stringify(e.area.corners)} vs ${JSON.stringify(was)}`);
  // a drawn path with its area as the zone: the place its zone
  const pathOld = { world: SIZE, objects: [terrain(), { type: 'squad', params: { ...defaultParams('squad'), patrolPath: '0,0; 4,0; 4,4', patrolArea: '-8,-8; 8,-8; 8,8; -8,8' }, x: 30, z: 30 }] };
  const z0 = buildScene(clone(pathOld)).world.enemies[0].area.zone.map((c) => [c[0], c[2]]);
  toWorldAreas(pathOld);
  const s = buildScene(pathOld).world.enemies[0];
  assert.equal(s.area.mode, 'route');
  assert.ok(near(s.area.zone.map((c) => [c[0], c[2]]), z0));
});

test('the terrain\'s area, a group\'s home and a patrol all read through the one module (ai/placeAreas.js)', () => {
  const deer = normalizeGroup({ ...preset('preset-deer'), home: { r: 45, area: 'area-yard' } });
  const objects = [terrain(), { type: 'agentGroup', params: groupParams(deer, []), x: 60, z: 60 }, { type: 'enemy', params: { count: 1, homeArea: 'area-yard' }, x: 15, z: 15 }];
  assert.deepEqual(sceneAreaList(objects).map((a) => a.ref), ['area-yard'], 'the terrain\'s area listed');
  const { world } = buildScene({ world: SIZE, objects });
  const yard = findPlace(worldPlaces(world), 'area-yard');
  assert.ok(world.animals.length && world.animals.every((a) => near(a.homeArea, yard.poly, 0)), 'the group\'s home: the place');
  assert.deepEqual(world.enemies[0].area.corners.map((c) => [c[0], c[2]]), yard.poly, 'the patrol: the place');
  // linked again: the same (one resolver)
  const r = linkPlaces(world);
  assert.equal(r.missing.length, 0);
  assert.equal(r.linked, world.animals.length + world.enemies.length);
  // the sim side reads it without the editor: the modules import nothing of editor/, ui/ or render/
  for (const f of ['src/ai/placeAreas.js', 'src/ai/placeConvert.js']) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.ok(!/from '\.\.\/(editor|ui|render)\//.test(src), `${f}: no editor, UI or render import`);
  }
});
