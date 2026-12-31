import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { normalizeRoute } from '../src/world/gen/terrain/terrainLayer.js';
import { encodeLayer, emptyLayer } from '../src/world/gen/terrain/terrainLayer.js';
import { addStop, polyline, stationsOf } from '../src/world/transport/routes/routes.js';
import { makeService, stepService, serviceVehicles } from '../src/world/transport/routes/service.js';
import { worldTransitRoutes, placedAirportRoutes, stampAirportStation } from '../src/world/transport/routes/transitRoutes.js';
import { importedParams } from '../src/models/importedObject.js';
import { normalizeEntry } from '../src/objects/modelLibrary.js';
import { airportLayout } from '../src/world/transport/air/layout.js';
import { aircraftOf, AIR_RULES } from '../src/world/transport/air/aircraft.js';
import { tuningOf } from '../src/rig/rigTuning.js';
import { AirportsRenderer } from '../src/render/airports.js';

/**
 * WP-AIR2's library objects (tools/authoring/makeAirportFiles.mjs): the airliner the plane kind flies, its numbers its
 * rig file's (airliner.rig.json); the regional airport as a 📦 object placed in a scene, an airport station there
 * (world/transport/routes/transitRoutes.js placedAirportRoutes) that a flight can name; its ground drawn in layers, rounded where its
 * taxiways join (render/airports.js).
 */
const H = 3600;
const read = (id) => JSON.parse(readFileSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8'));
const AIRPORT = read('buildings/airport/regional-airport');
const placed = (extra = {}) => ({ type: 'imported', params: importedParams(AIRPORT), x: 3000, z: 2000, rotation: 0, ...extra });

test('the airliner: the plane kind’s object and numbers, its rig file’s; its file own geometry; both rolls fit a 1000 m runway', () => {
  const E = read('vehicles/air/airliner');
  assert.equal(E.source, 'designed', 'own geometry');
  assert.equal(E.physics.environment, 'air');
  const T = tuningOf('airliner#airliner', {});
  assert.ok(Math.abs(E.shape.size[0] - T.length) < 0.3, `as long as its rig says: ${E.shape.size[0]}`);
  assert.ok(Math.abs(E.shape.size[2] - T.span) < 0.3, `as wide: ${E.shape.size[2]}`);
  assert.ok(Math.abs(E.shape.size[1] - T.height) < 0.3, `as high: ${E.shape.size[1]}`);
  assert.deepEqual(E.parts.map((p) => p.name.replace('object / ', '')), ['Paint', 'Livery', 'Wings', 'Engines', 'Glass', 'Gear']);
  const A = aircraftOf('plane');
  assert.equal(A.object, 'vehicles/air/airliner');
  assert.equal(AIR_RULES.aircraft.plane.rig, 'airliner#airliner');
  const F = tuningOf('airliner#airliner', {}, { group: 'flight' });
  for (const k of ['pushback', 'taxi', 'rotate', 'takeoffAccel', 'climbRate', 'climbSpeed', 'cruise', 'descentRate', 'approach', 'landingDecel']) assert.equal(A[k], F[k], k);
  assert.ok(A.rotate ** 2 / (2 * A.takeoffAccel) < 950, 'its take-off roll');
  assert.ok((A.approach ** 2 - A.taxi ** 2) / (2 * A.landingDecel) < 950, 'its landing roll');
});

test('the regional airport placed: an airport station of its own, its layout turned and moved with it, kept in its params', () => {
  assert.ok(AIRPORT.airport?.custom, 'its entry has its layout');
  assert.deepEqual(normalizeEntry(AIRPORT).airport, AIRPORT.airport, 'kept by the library');
  const p = importedParams(AIRPORT);
  assert.deepEqual(p.airport, AIRPORT.airport, 'carried with it into the scene');
  // placed turned 90° (its +x to −z)
  const R = worldTransitRoutes({ objectTree: [placed({ rotation: 90 })] });
  assert.equal(R.length, 1);
  const r = R[0];
  assert.equal(r.placed, true);
  assert.equal(r.mode, 'air');
  assert.equal(r.stops[0].kind, 'airport');
  assert.equal(r.stops[0].platforms, 5, 'its stands its gates');
  const AP = airportLayout(r.stops[0], r);
  assert.equal(AP.layout.object, 'buildings/airport/regional-airport');
  assert.equal(AP.runways.length, 1);
  assert.ok(Math.abs(AP.runways[0].length - 2200) < 0.01);
  assert.ok(Math.abs(AP.runways[0].dir[0]) < 1e-9 && Math.abs(AP.runways[0].dir[1] + 1) < 1e-9, 'the runway along its turned +x (−z)');
  // each stand where the object's frame says, turned with it: (u, v) → x = 3000 + v·… (rotation 90°: +x → −z, left (−z) → −x)
  const g = AIRPORT.airport.custom.gates[0];
  const G = AP.gates.find((q) => q.id === g.id);
  assert.ok(Math.hypot(G.at[0] - (3000 - g.at[1]), G.at[1] - (2000 - g.at[0])) < 0.05, `${G.at} / ${g.at}`);
  // the apron and terminal from its own footprints
  assert.equal(AP.apron.length, 4);
  // two placed: two stations, their ids apart
  const two = worldTransitRoutes({ objectTree: [placed(), placed({ x: 9000 })] });
  assert.equal(new Set(two.map((q) => q.stops[0].id)).size, 2);
  // the station id stamped when placed, unique in the scene
  const objs = [placed()];
  stampAirportStation(objs[0], []);
  const second = stampAirportStation(placed({ x: 9000 }), objs);
  assert.equal(objs[0].params.airport.station, 'stop-regional-airport');
  assert.equal(second.params.airport.station, 'stop-regional-airport-2');
  assert.deepEqual(placedAirportRoutes([objs[0], second]).map((q) => q.stops[0].id), ['stop-regional-airport', 'stop-regional-airport-2']);
});

test('a flight from a placed airport to an airport on a drawn air route: on time, both runways’ ends into the wind, in at a stand', () => {
  // (Eastholm on its airway 40 km east; the airport placed at 0, 0 with its runway along x)
  let r = normalizeRoute({ kind: 'air', name: 'Airway', points: [[20000, 0], [40000, 0]], altitude: 2500 });
  r = addStop(r, { id: 'east', name: 'Eastholm', kind: 'airport', s: polyline(r).length, platforms: 4, layout: { heading: 0 } });
  const D = emptyLayer({ width: 100, depth: 100 });
  D.routes = [r];
  const terrain = { type: 'terrain', x: 0, z: 0, params: { layer: encodeLayer(D) } };
  const air = placed({ x: 0, z: 0 });
  stampAirportStation(air, [terrain]);
  const routes = worldTransitRoutes({ objectTree: [terrain, air] });
  const st = stationsOf(routes);
  assert.ok(st.has('east') && st.has('stop-regional-airport'));
  const line = { id: 'ra-1', name: 'RA 1', mode: 'air', vehicle: { kind: 'plane' }, stops: ['stop-regional-airport', 'east'], pattern: 'one-way', schedules: [{ times: ['08:00'] }], demand: 20 };
  const svc = makeService({ routes, transport: { lines: [line] }, t: 7.9 * H, wind: { speed: 5, dir: Math.PI } });
  assert.deepEqual(svc.errors, []);
  const phases = [];
  for (let k = 0; k < 1.5 * H; k++) {
    stepService(svc, 1);
    const v = serviceVehicles(svc)[0];
    if (v && v.flight !== phases.at(-1)) phases.push(v.flight);
  }
  assert.equal(svc.log.find((e) => e.what === 'depart')?.t, 8 * H, 'off its stand at 08:00');
  assert.ok(phases.includes('takeoff') && phases.includes('landing'), phases.join(' '));
  const arr = svc.log.find((e) => e.what === 'arrive');
  assert.equal(arr?.station, 'east');
  assert.deepEqual(svc.log.filter((e) => e.what === 'runwayEnd').map((e) => e.way), [1, 1], 'into a wind from the east at both');
  assert.equal(svc.log.find((e) => e.what === 'takeoff').runway, 'stop-regional-airport/R1');
});

test('the airports’ ground in layers, one over the other by its polygon offset; the taxiways rounded where they join; a placed airport’s buildings its own', () => {
  const R = new AirportsRenderer(new THREE.Group());
  R.build({ objectTree: [placed()] });
  const names = R.statics.map((o) => o.name);
  assert.deepEqual(names, ['airport apron', 'airport stand', 'airport taxiway', 'airport runway', 'airport mark'], 'no dashed route, no terminal (FEAT-302: the taxiways\' yellow edge band now their centre line, in the paint)');
  const offs = R.statics.map((o) => o.material.polygonOffsetUnits);
  assert.deepEqual(offs, offs.slice().sort((a, b) => b - a), 'each layer over the one below');
  assert.ok(new Set(R.statics.map((o) => o.material)).size === 5, 'a material each (their offsets)');
  assert.deepEqual(R.statics.map((o) => o.renderOrder), [0, 1, 2, 3, 4]);
  // a round join at every taxi node: the taxiway layer has a disc (16 triangles) at each, over its strips' ends
  const AP = airportLayout(worldTransitRoutes({ objectTree: [placed()] })[0].stops[0], worldTransitRoutes({ objectTree: [placed()] })[0]);
  const tw = R.statics.find((o) => o.name === 'airport taxiway').geometry.attributes.position;
  const nodes = Object.values(AP.taxi.nodes);
  const covered = (p, r) => {
    // (a point r m from a node in each of 8 ways under the taxiway: inside one of its triangles)
    let ok = 0;
    for (let k = 0; k < 8; k++) {
      const q = [p[0] + Math.cos((k * Math.PI) / 4) * r, p[1] + Math.sin((k * Math.PI) / 4) * r];
      for (let i = 0; i < tw.count; i += 3) {
        const a = [tw.getX(i), tw.getZ(i)], b = [tw.getX(i + 1), tw.getZ(i + 1)], c = [tw.getX(i + 2), tw.getZ(i + 2)];
        const s = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
        const d1 = s(a, b, q), d2 = s(b, c, q), d3 = s(c, a, q);
        if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) {
          ok++;
          break;
        }
      }
    }
    return ok === 8;
  };
  assert.ok(nodes.every((p) => covered(p, 8.5)), 'no notch at any join');
  // the airfield's kind (a drawn route's airport): its route dashed and its terminal the library's (FEAT-302: not a box)
  let r = normalizeRoute({ kind: 'air', name: 'Airway', points: [[0, 0], [20000, 0]], altitude: 1500 });
  r = addStop(r, { id: 'w', name: 'W', kind: 'airport', s: 0, platforms: 2 });
  const D = emptyLayer({ width: 100, depth: 100 });
  D.routes = [r];
  const R2 = new AirportsRenderer(new THREE.Group());
  R2.build({ objectTree: [{ type: 'terrain', x: 0, z: 0, params: { layer: encodeLayer(D) } }] });
  assert.ok(R2.statics.some((o) => o.type === 'Line') && R2.statics.some((o) => o.name === 'object:buildings/airport/terminal'));
});
