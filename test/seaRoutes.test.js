// FEAT-236 SR1: sea routes drawn in the terrain editor (Terrain › Polyline › ⛴ Sea route): the points kept in water
// deep enough for the vessel (world/transport/sea/drawnRoute.js), kept in the terrain layer's route list (kind 'sea'),
// and sailed by a voyage (world/transport/sea/voyages.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEA_VESSELS, needDepth, normalizeSeaRoute, snapToWater, checkSeaLine, seaRoutePath, drawnVoyageRoute, planDrawnRoute, withSeaRoutes } from '../src/world/transport/sea/drawnRoute.js';
import { MODELS, resolveParams } from '../src/models/index.js';
import { terrainField } from '../src/world/gen/terrain/terrain.js';
import { emptyLayer, encodeLayer, decodeLayer, layerFor, applyStroke, normalizeRoute } from '../src/world/gen/terrain/terrainLayer.js';
import { routeNet, terrainRoutes } from '../src/world/transport/routes/routeNet.js';
import { groundSampler, TOOLS, TOOL_GROUPS } from '../src/editor/terrainMode.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { makeVoyageService, attachVoyages, stepVoyages, voyageLog } from '../src/world/transport/sea/voyages.js';

/** An island at the origin: land within 20 m, a shelf 0.5 m deep out to 30 m, then 8 m of water. */
const depthAt = (x, z) => {
  const r = Math.hypot(x, z);
  return r < 20 ? -1 : r < 30 ? 0.5 : 8;
};
const landOrShallow = (p) => depthAt(p[0], p[1]) < needDepth(SEA_VESSELS.launch.draught);

test('a drawn sea route: points over land or shallows flagged; a click snapped off them; the way sailed clear of them', () => {
  const need = needDepth(SEA_VESSELS.launch.draught);
  const c = checkSeaLine([[-60, 0], [0, 0], [25, 0], [60, 5]], depthAt, { need });
  assert.equal(c.ok, false);
  assert.deepEqual(c.points.map((q) => q.why), [null, 'land', 'shallow', null]);
  assert.ok(c.pieces.some((q) => !q.ok && q.why === 'land') && c.pieces.some((q) => !q.ok && q.why === 'shallow'), 'red pieces over the land and the shelf');
  assert.ok(c.pieces.filter((q) => q.ok).length >= 2, 'green where it is deep');
  // a deep line is green all the way
  assert.equal(checkSeaLine([[-60, -40], [60, -40]], depthAt, { need }).ok, true);
  // a click on the shelf: moved out to deep water (and clear of it)
  const s = snapToWater([0, 25], depthAt, need);
  assert.ok(s.ok && s.moved > 0, 'snapped');
  assert.ok(Math.hypot(...s.p) >= 30 + 1.5, `off the shelf: ${s.p}`);
  // a click far inland: kept, not ok
  assert.equal(snapToWater([0, 0], depthAt, need, { reach: 5 }).ok, false);
  // a click on deep water: where it was
  assert.deepEqual(snapToWater([50, 0], depthAt, need).p, [50, 0]);
  // the way sailed: the planner round the island where the drawn leg crosses it, nowhere else
  const R = normalizeSeaRoute({ name: 'Round', points: [[-60, 0], [-50, -40], [60, 0]], vessel: 'launch' });
  const way = seaRoutePath(R, depthAt);
  assert.deepEqual(way.filled, [1], 'only the leg over the island planned');
  assert.equal(way.failed.length, 0);
  for (let i = 1; i < way.pts.length; i++) {
    const a = way.pts[i - 1], b = way.pts[i];
    for (let t = 0; t <= 1; t += 0.02) assert.ok(!landOrShallow([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]), `leg ${i} over land or shallows`);
  }
  assert.deepEqual(way.pts[1], [-50, -40], 'the drawn points kept');
});

test('a sea route kept clean: vessel, draught, loop, name; normalizeRoute keeps it a sea route', () => {
  const r = normalizeSeaRoute({ points: [[0, 0], [10, 'x'], [5, 5]], vessel: 'frigate', loop: 'yes' }, 2);
  assert.equal(r.kind, 'sea');
  assert.equal(r.name, 'Sea route 3');
  assert.deepEqual(r.points, [[0, 0], [5, 5]]);
  assert.equal(r.draught, SEA_VESSELS.frigate.draught);
  assert.equal(r.loop, true);
  assert.equal(normalizeSeaRoute({ vessel: 'nope', draught: 99 }).vessel, 'motor');
  assert.equal(normalizeSeaRoute({ draught: 99 }).draught, 12);
  const n = normalizeRoute({ kind: 'sea', name: 'Ferry', points: [[0, 0], [9, 9]], vessel: 'ferry' }, 0);
  assert.equal(n.kind, 'sea');
  assert.equal(n.vessel, 'ferry');
});

test('the terrain layer: a sea route round-trips through save and load, the ground untouched, not a road for the cars', () => {
  const p = resolveParams(MODELS.terrain, { width: 40, depth: 40, base: 1, surface: 'sand', sea: true, areas: [] });
  const ground = groundSampler(terrainField(p, 0.2));
  const D = layerFor(p);
  applyStroke(D, { tool: 'route', kind: 'road', points: [[-15, 5], [15, 5]], width: 4, base: 1 }, ground);
  const dh = D.dh.slice();
  const cells = applyStroke(D, { tool: 'route', kind: 'sea', name: 'Ferry', points: [[-18, -18], [18, -18], [18, -10.123]], loop: true, vessel: 'ferry' }, ground);
  assert.equal(cells.size, 0, 'no cell changed');
  assert.deepEqual([...D.dh], [...dh]);
  const L = JSON.parse(JSON.stringify(encodeLayer(D)));
  const back = decodeLayer(L);
  assert.equal(back.routes.length, 2);
  const sea = back.routes.find((r) => r.kind === 'sea');
  assert.equal(sea.name, 'Ferry');
  assert.equal(sea.loop, true);
  assert.equal(sea.vessel, 'ferry');
  assert.equal(sea.draught, SEA_VESSELS.ferry.draught);
  assert.deepEqual(sea.points.at(-1), [18, -10.12]);
  // laid again by its name: replaced, not doubled
  applyStroke(back, { tool: 'route', kind: 'sea', name: 'Ferry', points: [[-18, -18], [18, -18]], vessel: 'row' }, ground);
  assert.equal(back.routes.filter((r) => r.kind === 'sea').length, 1);
  // the road network (the cars, the mini map) leaves it out
  const net = routeNet(terrainRoutes({ params: { layer: L } }));
  assert.equal(net.routes.length, 1);
  assert.equal(net.routes[0].kind, 'road');
  // an old layer with no sea routes (or no routes at all) still loads
  const old = encodeLayer(emptyLayer(p));
  assert.equal(old.routes, undefined);
  assert.deepEqual(decodeLayer(JSON.parse(JSON.stringify(old))).routes, []);
  const oldRoad = { ...L, routes: L.routes.filter((r) => r.kind !== 'sea') };
  assert.equal(decodeLayer(oldRoad).routes[0].kind, 'road');
});

test('the tool: ⛴ Sea route in the Polyline menu', () => {
  assert.ok(TOOLS.some(([k]) => k === 'seaRoute'));
  assert.ok(TOOL_GROUPS.find(([g]) => g === 'polyline')[2].includes('seaRoute'));
});

test('a voyage sails a drawn sea route: its legs the drawn line (round the island where it was drawn over it), there and back', () => {
  // drawn west to east past the island's north (z −), its middle leg across the island's corner
  const drawn = normalizeSeaRoute({ name: 'North passage', points: [[-80, 0], [-40, -45], [40, -15], [80, 0]], vessel: 'motor' });
  const route = drawnVoyageRoute(drawn, {});
  assert.deepEqual(route.stops.map((s) => s.name), ['North passage start', 'North passage end']);
  planDrawnRoute(route, depthAt, { depth: 0.6 });
  assert.equal(route.legs.length, 2, 'out and back');
  const out = route.legs[0], back = route.legs[1];
  assert.deepEqual(out.pts[0], [-80, 0]);
  assert.deepEqual(out.pts.at(-1), [80, 0]);
  assert.ok(out.pts.some((q) => q[0] === -40 && q[1] === -45), 'by the drawn point');
  assert.deepEqual(back.pts[0], [80, 0]);
  assert.ok(Math.abs(out.length - back.length) < 1e-6, 'back the same way');
  for (const leg of route.legs)
    for (let i = 1; i < leg.pts.length; i++) {
      const a = leg.pts[i - 1], b = leg.pts[i];
      for (let t = 0; t <= 1; t += 0.02) assert.ok(depthAt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) > 0.5, 'over deep water');
    }
  // with stops of its own, on a loop: the legs the line's sections from stop to stop, on round
  const loop = drawnVoyageRoute({ ...drawn, points: [[-50, -50], [50, -50], [50, 50], [-50, 50]], loop: true }, { stops: [{ name: 'A', p: [0, -52] }, { name: 'B', p: [52, 0] }] });
  planDrawnRoute(loop, depthAt, { depth: 0.6 });
  assert.equal(loop.legs.length, 2);
  assert.ok(Math.abs(loop.legs[0].length - (2 + 50 + 50 + 2)) < 1.5, `A to B by the corner: ${loop.legs[0].length}`);
  assert.ok(Math.abs(loop.legs[1].length - (2 + 50 + 100 + 100 + 50 + 2)) < 1.5, `B on round to A: ${loop.legs[1].length}`);
});

test('a boat follows a drawn route stop to stop (the voyage service, off stage); a voyage names a world\'s drawn route', () => {
  const sim = createSimulation({ world: { size: [8, 3, 8], h: 0.5, ground: 'soil' }, weather: { windSpeed: 0 } });
  const drawn = normalizeSeaRoute({ name: 'North passage', points: [[-80, 0], [-40, -45], [40, -45], [80, 0]], vessel: 'motor' });
  const svc = makeVoyageService([{ name: 'Gull', seaRoute: drawn, boat: { kind: 'motor' }, wait: 0 }], { depthAt });
  attachVoyages(sim, svc, 'elsewhere', [5000, 0, 5000]);
  const V = svc.voyages[0];
  let maxNorth = 0;
  for (let k = 0; k < 600 && !voyageLog(V).some((q) => q.what === 'arrive'); k++) {
    stepVoyages(sim, 0.5);
    if (V.phase === 'underway') {
      assert.ok(depthAt(V.pos[0], V.pos[1]) > 0.5, `afloat: ${V.pos}`);
      maxNorth = Math.min(maxNorth, V.pos[1]);
    }
  }
  assert.ok(voyageLog(V).some((q) => q.what === 'arrive' && q.stop === 'North passage end'), JSON.stringify(voyageLog(V).slice(0, 6)));
  assert.ok(maxNorth < -40, `by the drawn line (out to z ${maxNorth.toFixed(1)})`);
  // a world's drawn route by its name (a Voyage object's `route` field): taken from its terrain's layer, in the world's frame
  const w = { objectTree: [{ rec: { type: 'terrain', x: 100, z: 50, params: { layer: { routes: [{ ...drawn }] } } } }] };
  const [spec] = withSeaRoutes([{ name: 'Gull', seaRoute: 'North passage' }], w);
  assert.deepEqual(spec.seaRoute.points[0], [20, 50]);
  assert.equal(withSeaRoutes([{ name: 'x', seaRoute: 'none such' }], w)[0].seaRoute, null);
});
