import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diskScene } from '../src/files/sceneKeys.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MATERIALS } from '../src/sim/materials.js';
import { cityLayout } from '../src/world/gen/city/layout.js';
import { GENERATOR_RUNS } from '../src/world/gen/city/plan.js';
import { bakeCity, bakePlacedCity } from '../src/world/gen/city/cityMake.js';
import { streetLines, unbakeCityZone, bakeCityZone, isBakedCity, BAKE } from '../src/world/gen/city/cityBake.js';
import { worldTransitRoutes } from '../src/world/transport/routes/transitRoutes.js';
import RAIL from '../public/examples/scenes/portCity/railway.json' with { type: 'json' };

/**
 * The Port city baked into its scene (FEAT-269, WP-CITY: src/world/gen/city/cityBake.js): its ground a terrain with its
 * streets and railway modelled on it as routes, its blocks as areas, its buildings placed objects; what the file holds
 * what the generator makes (the streets, blocks, buildings, rails and stations: their counts and where they are); the
 * scene opened runs no generator.
 */
const scene = diskScene('portCity');
const copy = (o) => JSON.parse(JSON.stringify(o));
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.011, `${what}: ${a} ≠ ${b}`);

for (const key of ['city', 'city2']) {
  test(`${key}: the baked scene holds what the generator makes`, () => {
    const zd = scene.zones[key];
    assert.ok(isBakedCity(zd), 'baked');
    assert.ok(!zd.objects.some((o) => o.type === 'cityStreets'), 'no streets object left to lay out');
    const S = zd.city.baked;
    // the generator, run afresh from the seed and the streets' params kept with the city
    const L = cityLayout({ seed: S.seed, size: [S.width, S.depth], ...(S.rail ? { rail: { from: S.rail, name: S.station } } : {}), ...(S.centreX || S.centreZ ? { centre: [S.centreX, S.centreZ] } : {}) });
    const T = zd.objects.find((o) => o.type === 'terrain' && o.baked === 'city');
    const cx = S.width / 2, cz = S.depth / 2;
    near(T.x, cx, 'the terrain on the place');
    assert.equal(T.params.width, S.width);
    const routes = T.params.layer.routes;
    // streets: every edge of the road graph on one road route, its junctions its points, its width and lanes
    const roads = routes.filter((r) => r.kind === 'road');
    const lines = streetLines(L);
    assert.equal(roads.length, lines.length, 'one road route per street line');
    const N = L.roads.nodes;
    for (const [n, l] of lines.entries()) {
      const r = roads[n];
      assert.equal(r.points.length, l.nodes.length, r.name);
      l.nodes.forEach((id, k) => (near(r.points[k][0], N[id].p[0] - cx, `${r.name} x`), near(r.points[k][1], N[id].p[1] - cz, `${r.name} z`)));
      assert.equal(r.width, L.roads.edges.find((e) => e.id === l.edges[0]).width);
      assert.equal(r.lanes, L.roads.edges.find((e) => e.id === l.edges[0]).lanes);
      assert.equal(r.surface, BAKE.surfaces.road);
      assert.ok(r.traffic && r.traffic.limit > 0, `${r.name}: its traffic setting and limit`);
    }
    assert.deepEqual(lines.flatMap((l) => l.edges).sort((a, b) => a - b), L.roads.edges.map((e) => e.id).sort((a, b) => a - b), 'every edge once');
    // blocks: the terrain's areas, each its rect and its buildings
    const areas = T.params.areas.filter((a) => a.block);
    assert.equal(areas.length, L.blocks.length);
    for (const b of L.blocks) {
      const a = areas.find((q) => q.block.id === b.id);
      near(a.x, (b.rect[0] + b.rect[2]) / 2 - cx, `block ${b.id}`);
      near(a.width, b.rect[2] - b.rect[0], `block ${b.id} width`);
      assert.deepEqual(a.block.buildings, L.buildings.filter((q) => q.block === b.id).map((q) => q.id));
    }
    assert.equal(zd.city.blocks.length, L.blocks.length);
    assert.equal(T.params.areas.filter((a) => a.park).length, L.parks.length, 'parks');
    // buildings: placed where the generator put them
    const B = zd.objects.filter((o) => o.type === 'cityBuilding');
    assert.equal(B.length, L.buildings.length);
    for (const b of L.buildings) {
      const o = B.find((q) => q.name.endsWith(` ${b.id}`));
      assert.ok(o, b.id);
      near(o.x, b.x, `${b.id} x`), near(o.z, b.z, `${b.id} z`);
      assert.ok(o.params.file?.startsWith('buildings/city/'), `${b.id}: its library file`);
    }
    // the railway: its two tracks as rail routes through the trough, the station a stop on each
    const rails = routes.filter((r) => r.kind === 'railway');
    assert.equal(L.stations.length, 1);
    assert.equal(rails.length, 2);
    for (const r of rails) {
      const track = r.id.endsWith('-A') ? 'A' : 'B';
      for (const p of r.points) near(p[1], RAIL.station[track === 'A' ? 'zA' : 'zB'] - cz, `track ${track}`);
      assert.equal(r.stops.length, 1);
      assert.equal(r.stops[0].name, L.stations[0].name);
      assert.equal(r.stops[0].kind, 'railStation');
    }
    // seen by the route network (the routing pane, the services): its roads and the station's stops
    const net = worldTransitRoutes({ objectTree: [T] });
    assert.equal(net.length, routes.length);
    assert.equal(net.flatMap((r) => r.stops ?? []).filter((q) => !q.legacy && q.name === L.stations[0].name).length, 2);
  });
}

test('baked again it is the same; taken back it is what the generator reads', () => {
  for (const key of ['city', 'city2']) {
    const zd = scene.zones[key];
    assert.deepEqual(copy(bakeCity(copy(zd), key).zone), zd, `${key}: baked again`);
    const raw = unbakeCityZone(copy(zd));
    assert.ok(raw.objects.some((o) => o.type === 'cityStreets') && !raw.city.baked);
    assert.deepEqual(copy(bakeCityZone({ ...raw, objects: raw.objects.map((o) => (o.type === 'cityStreets' ? { ...o, params: { ...o.params } } : o)) }, key)), zd);
  }
});

test('the Port city opened: no generator runs, its ground the baked terrain at the city level', () => {
  const runs0 = { ...GENERATOR_RUNS };
  const sim = createSimulation({ ...copy(scene), zone: 'city', noFire: true });
  assert.deepEqual(GENERATOR_RUNS, runs0, 'nothing generated');
  const w = sim.world;
  const top = (x, z) => {
    for (let y = w.ny - 1; y >= 0; y--) if (w.mat[w.idx(x, y, z)]) return y;
    return -1;
  };
  const L = scene.zones.city.city.layout;
  const e = L.roads.edges.find((q) => q.kind === 'avenue');
  const [ax, az] = L.roads.nodes[e.a].p, [bx, bz] = L.roads.nodes[e.b].p;
  const rx = Math.round((ax + bx) / 2), rz = Math.round((az + bz) / 2);
  assert.equal(top(rx, rz), 1, 'the road at the city level (its layer over the world ground)');
  assert.equal(MATERIALS[w.mat[w.idx(rx, 1, rz)]].name, 'concrete', 'paved');
  const tz = Math.round((RAIL.station.trough[0] + RAIL.station.trough[1]) / 2);
  const tx = Math.round((L.stations[0].plan.trough[0] + L.stations[0].plan.trough[1]) / 2);
  assert.equal(top(tx, tz), 0, 'the trough a metre under it');
});

test('a city placed in the editor baked: its terrain, routes and buildings where its streets object stood', () => {
  const node = { type: 'cityStreets', params: { seed: 3, width: 200, depth: 200 }, x: 150, z: 120 };
  const { objects, city } = bakePlacedCity(node);
  const T = objects.find((o) => o.type === 'terrain');
  assert.equal(T.baked, 'city');
  assert.deepEqual([T.x, T.z], [150, 120]);
  assert.deepEqual(city.at, [50, 20]);
  const L = city.layout;
  assert.equal(T.params.layer.routes.filter((r) => r.kind === 'road').length, streetLines(L).length);
  assert.equal(T.params.layer.routes.filter((r) => r.kind === 'railway').length, 0, 'no station asked for');
  const B = objects.filter((o) => o.type === 'cityBuilding');
  assert.equal(B.length, L.buildings.length);
  near(B[0].x, L.buildings[0].x + 50, 'moved with it');
});
