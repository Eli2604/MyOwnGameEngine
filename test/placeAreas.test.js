// FEAT-232: a group's home and a patrol's area as a place in the world (a terrain ◩ area, ai/placeAreas.js):
// the resolver, a group keeping to a world area, a patrol linked to an area, the scene's save/load round trip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seed } from './seed.js';
import { buildScene } from '../src/models/voxelizer.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { defaultParams } from '../src/models/index.js';
import { worldPlaces, sceneAreaList, findPlace, placeHome, inPlace, areaCorners, linkPlaces } from '../src/ai/placeAreas.js';
import { pointInPolygon, drawnPatrol } from '../src/ai/patrol.js';
import { normalizeGroup, groupParams, inHome, GROUP_PRESETS } from '../src/ai/groups.js';
import { previewWorld, stepGroup } from '../src/ai/groupBehaviour.js';
import { newArea } from '../src/world/gen/terrain/terrain.js';

/** A flat terrain with a Place area ("Yard", id area-yard): a 12 × 8 rectangle at (10, -6) of the terrain, turned 30°. */
const YARD = newArea({ id: 'area-yard', name: 'Yard', shape: 'rectangle', x: 10, z: -6, width: 12, depth: 8, rotation: 30, height: 0, slope: 0, surface: 'keep' });
const POND = newArea({ name: 'Pond', shape: 'ellipse', x: -10, z: 8, width: 8, depth: 6, height: 0, slope: 0, surface: 'keep' });
const terrain = (over = {}) => ({ type: 'terrain', params: { width: 50, depth: 50, base: 0.5, surface: 'soil', areas: [YARD, POND] }, x: 30, z: 30, rotation: 90, ...over });
const SIZE = { size: [60, 6, 60], h: 0.5 };
const clone = (o) => JSON.parse(JSON.stringify(o));

test('the resolver: a terrain area in world coordinates (moved and turned with its terrain), found by id or name', () => {
  const { world } = buildScene({ world: SIZE, objects: [terrain()] });
  const P = worldPlaces(world);
  assert.equal(P.length, 2);
  const yard = findPlace(P, 'area-yard');
  assert.ok(yard, 'by its id');
  assert.equal(findPlace(P, 'Yard'), yard, 'by its name');
  assert.equal(findPlace(P, 'yard'), yard, 'any case');
  assert.equal(findPlace(P, 'Pond').ref, 'Pond', 'an area without an id: named by its name');
  assert.equal(findPlace(P, 'nowhere'), null);
  assert.equal(yard.poly.length, 4);
  // the terrain turned 90° about y at its origin: the area's centre (10, -6) of the terrain goes to (o + (-6), o - 10)
  const [ox, , oz] = world.origins[0];
  assert.ok(Math.hypot(yard.centre[0] - (ox - 6), yard.centre[1] - (oz - 10)) < 0.05, `centre ${yard.centre} vs ${[ox - 6, oz - 10]}`);
  assert.ok(inPlace(yard, yard.centre[0], yard.centre[1]));
  assert.ok(!inPlace(yard, ox, oz), 'the terrain\'s middle is not in the yard');
  // its corners are the area's outline (12 × 8: its diagonal from the middle 7.2 m)
  assert.ok(Math.abs(yard.radius - Math.hypot(6, 4)) < 0.05);
  assert.equal(areaCorners(POND).length, 24, 'an ellipse: 24 corners');
  // the scene's list (no world): the editor's and the assistant's
  const L = sceneAreaList([{ type: 'group', children: [terrain()] }]);
  assert.deepEqual(L.map((q) => [q.ref, q.name, q.own]), [['area-yard', 'Yard', true], ['Pond', 'Pond', true]]);
  // as a group's home (ai/groups.js homePolygon / inHome take it)
  const H = placeHome(yard);
  assert.ok(inHome(H, yard.centre[0], yard.centre[1]) && !inHome(H, ox, oz));
});

test('a patrol linked to an area: random spots in it, a drawn path keeps it as its zone; old patrols unchanged', () => {
  seed(3);
  assert.equal(drawnPatrol(defaultParams('squad')), null, 'not linked, nothing drawn: none (today\'s)');
  assert.equal(drawnPatrol({ ...defaultParams('squad'), homeArea: 'Yard' }).place, 'Yard');
  // a guard post far from the yard, its home the yard
  const sim = createSimulation({ world: SIZE, weather: { windSpeed: 0 }, noFire: true, objects: [terrain(), { type: 'enemy', params: { count: 2, spread: 1, homeArea: 'Yard' }, x: 45, z: 45, y: 'auto' }] });
  const yard = findPlace(worldPlaces(sim.world), 'Yard');
  const E = sim.world.enemies;
  assert.equal(E.length, 2);
  for (const e of E) {
    assert.equal(e.area.mode, 'area');
    assert.deepEqual(e.area.corners.map((c) => [c[0], c[2]]), yard.poly, 'the yard\'s outline, in the world');
    for (let k = 0; k < 20; k++) {
      const g = sim.ai.patrolGoal(e);
      assert.ok(pointInPolygon(yard.poly, g[0], g[2]), 'a goal in the yard');
    }
    assert.ok(sim.ai.inArea(e, [yard.centre[0], 0, yard.centre[1]]) && !sim.ai.inArea(e, [45, 0, 45]));
  }
  // a squad with a drawn path: walks it, the yard its zone (the leash)
  const { world } = buildScene({ world: SIZE, objects: [terrain(), { type: 'squad', params: { ...defaultParams('squad'), patrolPath: '0,0; 4,0; 4,4', homeArea: 'area-yard' }, x: 20, z: 20 }] });
  const s = world.enemies[0];
  assert.equal(s.area.mode, 'route');
  assert.equal(s.area.corners.length, 3);
  assert.deepEqual(s.area.zone.map((c) => [c[0], c[2]]), yard.poly);
  assert.ok(s.guard && !s.threat, 'on patrol: guards of their own team until contact');
  // an area that is not there: a circle round where they stand, one per object (one team)
  const { world: w2 } = buildScene({ world: SIZE, objects: [terrain(), { type: 'enemy', params: { count: 3, spread: 2, homeArea: 'Orchard' }, x: 20, z: 20 }] });
  const keys = new Set(w2.enemies.map((e) => JSON.stringify(e.area.corners)));
  assert.equal(keys.size, 1);
  assert.ok(pointInPolygon(w2.enemies[0].area.corners.map((c) => [c[0], c[2]]), 20, 20));
  assert.deepEqual(linkPlaces({ enemies: [], animals: [] }), { linked: 0, missing: [] });
});

test('a group keeping to a world area: placed far off, its herd\'s home is the place; the preview keeps to it too', () => {
  seed(5);
  const deer = GROUP_PRESETS.find((g) => g.id === 'preset-deer');
  const G = normalizeGroup({ ...deer, home: { r: 45, area: 'Yard' } });
  assert.equal(G.home.area, 'Yard', 'kept by the group');
  assert.equal(normalizeGroup(deer).home.area, undefined, 'none: round it');
  const p = groupParams(G, []);
  assert.equal(p.homeArea, 'Yard', 'copied into the placed group');
  const { world } = buildScene({ world: SIZE, objects: [terrain(), { type: 'agentGroup', params: p, x: 50, z: 50 }] });
  const yard = findPlace(worldPlaces(world), 'Yard');
  assert.ok(world.animals.length >= 8);
  for (const a of world.animals) {
    assert.deepEqual(a.homeArea, yard.poly);
    assert.ok(Math.hypot(a.home[0] - yard.centre[0], a.home[2] - yard.centre[1]) < 0.01, 'its home the place\'s middle');
  }
  // not linked: as before (its home where it stands, its range the radius)
  const { world: w0 } = buildScene({ world: SIZE, objects: [terrain(), { type: 'agentGroup', params: groupParams(normalizeGroup(deer), []), x: 50, z: 50 }] });
  assert.ok(w0.animals.every((a) => !a.homeArea && a.range === 45));
  // in the sim: the herd's goals in the yard, and it goes there
  const sim = createSimulation({ world: SIZE, weather: { windSpeed: 0 }, noFire: true, objects: [terrain(), { type: 'agentGroup', params: p, x: 50, z: 50 }] });
  let goals = 0, inside = 0;
  for (let k = 0; k < 400; k++) {
    sim.step(0.25);
    for (const H of Object.values(sim.world.herds ?? {})) if (H.goal) goals++, (inside += pointInPolygon(yard.poly, H.goal[0], H.goal[2]) ? 1 : 0);
  }
  assert.ok(goals > 0, 'the herd has a goal');
  assert.equal(inside, goals, `every goal in the yard (${inside}/${goals})`);
  const C = Object.values(sim.world.herds)[0].centre;
  const d0 = Math.hypot(50 - yard.centre[0], 50 - yard.centre[1]);
  assert.ok(Math.hypot(C[0] - yard.centre[0], C[2] - yard.centre[1]) < d0 - 3, `on its way there (${Math.hypot(C[0] - yard.centre[0], C[2] - yard.centre[1]).toFixed(1)} of ${d0.toFixed(1)} m)`);
  // the preview (ai/groupBehaviour.js) with the place as its home, 20 m off the group: its goals in it, it goes there
  const off = yard.poly.map(([x, z]) => [x - yard.centre[0] + 20, z - yard.centre[1]]);
  const W = previewWorld(G, [], { seed: 4, home: placeHome({ ...yard, poly: off }) });
  let pg = 0;
  for (let k = 0; k < 1800; k++) {
    stepGroup(W, 1 / 15);
    if (W.goalT > 0) assert.ok(pointInPolygon(off, W.goal[0], W.goal[1]), `the preview's goal ${W.goal} in the place`), pg++;
  }
  assert.ok(pg > 0);
  const mx = W.members.reduce((s, m) => s + m.p[0], 0) / W.members.length;
  assert.ok(mx > 8, `the herd went over to it (${mx.toFixed(1)} m)`);
});

test('saved with the scene: a JSON round trip keeps the link and the area ids; old scenes load unchanged', () => {
  const scene = { world: SIZE, objects: [terrain(), { type: 'enemy', params: { count: 1, homeArea: 'area-yard' }, x: 20, z: 20 }] };
  const back = JSON.parse(JSON.stringify(scene));
  assert.equal(back.objects[1].params.homeArea, 'area-yard');
  assert.equal(back.objects[0].params.areas[0].id, 'area-yard');
  const a = buildScene(clone(scene)).world.enemies[0].area.corners;
  const b = buildScene(back).world.enemies[0].area.corners;
  assert.deepEqual(a, b);
  // an old scene (no homeArea, areas without ids): the guard's own patrol as before
  const old = { world: SIZE, objects: [{ type: 'terrain', params: { width: 50, depth: 50, areas: [{ name: 'Hill', x: 0, z: 0 }] }, x: 30, z: 30 }, { type: 'enemy', params: { count: 1, spread: 0, patrol: 'route', patrolWidth: 6, patrolDepth: 6 }, x: 20, z: 20 }] };
  const e = buildScene(old).world.enemies[0];
  assert.equal(e.area.mode, 'route');
  assert.equal(e.area.place, undefined);
  assert.equal(e.area.corners.length, 4);
});
