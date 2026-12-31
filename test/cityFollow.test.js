import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diskScene } from '../src/files/sceneKeys.js';
import { followCity } from '../src/world/gen/city/cityFollow.js';
import { bakePlacedCity } from '../src/world/gen/city/cityMake.js';
import { layerFor, encodeLayer } from '../src/world/gen/terrain/terrainLayer.js';
import { bakePlacedCities } from '../src/editor/cityBakeTools.js';
import { isPlace } from '../src/models/composite.js';

/**
 * A baked city following the edits of its terrain (FEAT-269, WP-PORTCITY2: src/world/gen/city/cityFollow.js, run as the
 * editor builds the scene again): a block's area moved, its buildings with it; a street's points moved, the junctions
 * its people and cars go by. And a city placed and baked in the editor with its buildings' insides
 * (src/world/gen/city/cityMake.js bakePlacedCity, editor/cityBakeTools.js).
 */
const copy = (o) => JSON.parse(JSON.stringify(o));
const city = () => copy(diskScene('portCity').zones.city);
const near = (a, b, what) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) < 0.02), `${what}: ${a} not ${b}`);
// (nothing followed: WP-PORTROUTES's counts too)
const NONE = { blocks: 0, buildings: 0, nodes: 0, turned: 0, pavements: 0, trees: 0, tracks: 0 };
const terrainOf = (zd) => zd.objects.find((o) => o.type === 'terrain' && o.baked === 'city');

test('as baked, nothing moves; the streets\' junctions kept with the city', () => {
  const zd = city();
  const before = copy(zd.objects.filter((o) => o.type === 'cityBuilding').map((o) => [o.x, o.z]));
  assert.deepEqual(followCity(zd), NONE);
  assert.ok(Object.keys(zd.city.streets).length > 4, 'each street its junctions');
  assert.deepEqual(zd.objects.filter((o) => o.type === 'cityBuilding').map((o) => [o.x, o.z]), before);
  assert.equal(followCity({ objects: [], city: {} }), null, 'not a baked city');
});

test('a block\'s area moved: its buildings, their layout and the block follow', () => {
  const zd = city();
  const T = terrainOf(zd);
  const A = T.params.areas.find((a) => a.block && a.block.buildings.length >= 3);
  const ids = new Set(A.block.buildings);
  const L = zd.city.layout;
  const was = L.buildings.filter((b) => ids.has(b.id)).map((b) => ({ id: b.id, x: b.x, z: b.z, e: b.entrances[0].p.slice(), o: zd.objects.find((q) => q.type === 'cityBuilding' && q.x === b.x && q.z === b.z) }));
  assert.ok(was.every((q) => q.o), 'each its placed building');
  const others = zd.objects.filter((q) => q.type === 'cityBuilding' && !was.some((w) => w.o === q)).map((q) => [q.x, q.z]);
  A.x += 3;
  A.z -= 2;
  const r = followCity(zd);
  assert.deepEqual([r.blocks, r.buildings, r.nodes], [1, ids.size, 0]);
  for (const q of was) {
    const b = L.buildings.find((x) => x.id === q.id);
    // (moved as far as its area, to the centimetre the areas are kept to)
    near([b.x, b.z], [q.x + 3, q.z - 2], `${q.id} in the layout`);
    near(b.entrances[0].p, [q.e[0] + 3, q.e[1] - 2], `${q.id}'s entrance`);
    near([q.o.x, q.o.z], [q.x + 3, q.z - 2], `${q.id} placed`);
  }
  // (its children, the insides, go with it; the other blocks' buildings stay)
  assert.ok(was[0].o.children?.length, 'its inside with it');
  assert.deepEqual(zd.objects.filter((q) => q.type === 'cityBuilding' && !was.some((w) => w.o === q)).map((q) => [q.x, q.z]), others);
  const B = L.blocks.find((b) => b.id === A.block.id);
  assert.ok(Math.abs((B.rect[0] + B.rect[2]) / 2 - (A.x + T.params.width / 2)) < 0.02, 'the block where its area is');
  assert.deepEqual(followCity(zd), NONE, 'followed: nothing more');
});

test('a street\'s points moved: the layout\'s junctions follow (the other street through them too)', () => {
  const zd = city();
  followCity(zd);
  const T = terrainOf(zd);
  const D = layerFor(T.params);
  const name = Object.keys(zd.city.streets).find((k) => k.startsWith('street-') && zd.city.streets[k].nodes.length >= 3);
  const R = D.routes.find((r) => r.id.endsWith(`-${name}`));
  const node = zd.city.streets[name].nodes[1];
  const p0 = zd.city.layout.roads.nodes[node].p.slice();
  R.points[1] = [R.points[1][0] + 4, R.points[1][1]];
  T.params.layer = encodeLayer(D);
  const r = followCity(zd);
  assert.equal(r.nodes, 1);
  near(zd.city.layout.roads.nodes[node].p, [p0[0] + 4, p0[1]], 'the junction');
  // (an avenue through that junction: its line goes with it, its route as it was)
  const through = Object.entries(zd.city.streets).filter(([k, q]) => k !== name && q.nodes.includes(node));
  assert.ok(through.length >= 1, 'another street through the junction');
  assert.deepEqual(followCity(zd), NONE);
});

test('a city placed and baked in the editor gets its buildings\' insides', async () => {
  const node = { type: 'cityStreets', params: { seed: 5, width: 160, depth: 160 }, x: 100, z: 90 };
  const { objects, city: C } = bakePlacedCity(node, { h: 1, key: 'town' });
  const B = objects.filter((o) => o.type === 'cityBuilding');
  assert.ok(B.length > 5);
  for (const o of B) {
    assert.ok(o.children?.length >= 1 && o.children.every(isPlace), `${o.name}: its inside`);
    assert.equal(o.params.doorTo, o.children[0].key, 'its door into it');
    assert.match(o.children[0].key, /^town-b\d+$/);
    const inner = o.children[0].objects[0];
    assert.equal(inner.type, 'cityBuilding');
    assert.equal(inner.params.detail, 'full');
    assert.ok(inner.params.file, 'its file named');
  }
  assert.equal(C.at.join(), '20,10', 'moved to where it was placed');
  assert.deepEqual(bakePlacedCity(node, { h: 1, key: 'town', interiors: false }).objects.filter((o) => o.children?.length).length, 0, 'none asked');
  // the editor's 🏙 Bake: in a world of places, the insides named apart and lifted as zones (their doors lead in)
  const S = { zones: { main: { world: { size: [300, 40, 300], h: 1 }, objects: [node], origin: [0, 0, 0] }, 'town-b0': { world: { size: [4, 4, 4], h: 0.2 }, objects: [] } }, zone: 'main' };
  S.objects = S.zones.main.objects;
  const ed = { ctx: { scene: S, sim: null }, snapshot() {}, rebuild() {} };
  assert.equal(await bakePlacedCities(ed), 1);
  const doors = S.zones.main.objects.filter((o) => o.type === 'cityBuilding').map((o) => o.params.doorTo);
  assert.ok(doors.length > 5);
  for (const k of doors) assert.ok(S.zones[k]?.interior, `${k}: a zone of the world`);
  assert.ok(!doors.includes('town-b0') || S.zones['town-b0'].objects.length, 'a name taken: the inside named apart');
  assert.equal(new Set(doors).size, doors.length);
});
