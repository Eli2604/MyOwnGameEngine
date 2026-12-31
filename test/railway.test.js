import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, cloneScene, placeBoxes } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MATERIALS } from '../src/sim/materials.js';
import { railLine, pointAt, STATIONS, TRACK_Z } from '../src/world/transport/rail/line.js';
import { STATION, stationPlan } from '../src/world/transport/rail/plan.js';
import { TRAIN, trainColliders, carOf, carSeats, carPose } from '../src/vehicles/train/trainData.js';
import { bodySolidAt, bodyFloorAt } from '../src/sim/walkBodies.js';
import { buildStreets, footOf, pedRoute } from '../src/world/gen/city/streets.js';
import { CITY, CITY2, RAILWAY } from '../src/models/portCoast.js';
// (Eastgate's seed, as the Port city's builder gave it: its file has it, PLAN3 HE (d))
const CITY2_SEED = 31;
import { stepRail } from '../src/world/transport/rail/trains.js';
import { schedulePos, routeOf } from '../src/world/transport/rail/timetable.js';

/**
 * The railway of the Port city world (src/world/transport/rail/line.js, plan.js, trainData.js; library/models/rail*.json):
 * the line between the two cities through the railway place, the stations' platforms at the
 * train's floor, the stations on the cities' streets, a walk from the street over the footbridge
 * and into a standing train's car and through it to its cab, the car's colliders, Eastgate.
 */
const pc = SCENARIOS.portCity;
const L = railLine();
const byId = Object.fromEntries(L.tracks.map((t) => [t.id, t]));
const PLACES = { city: CITY, city2: CITY2, railway: RAILWAY };
const inBox = (P, p, m = 1e-6) => p[0] >= P.origin[0] - m && p[0] <= P.origin[0] + P.size[0] + m && p[2] >= P.origin[2] - m && p[2] <= P.origin[2] + P.size[2] + m && p[1] >= P.origin[1] && p[1] <= P.origin[1] + P.size[1];

const built = {};
function place(zone) {
  if (!built[zone]) {
    const t0 = performance.now();
    const sim = createSimulation({ ...cloneScene(pc), zone });
    built[zone] = { sim, buildMs: performance.now() - t0 };
  }
  return built[zone];
}

test('the line: double track from the Port city through the railway to Eastgate, continuous, in its places, chained', () => {
  for (const order of [L.order.east, L.order.west]) {
    assert.equal(order.length, 3);
    for (let i = 0; i < order.length; i++) {
      const t = byId[order[i]];
      assert.ok(t, order[i]);
      assert.equal(t.next, order[i + 1] ?? null, `${t.id} next`);
      assert.equal(t.prev, order[i - 1] ?? null, `${t.id} prev`);
      for (const p of t.points) assert.ok(inBox(PLACES[t.place], p), `${t.id}: ${p} in ${t.place}`);
      // (no gaps along it: points every ≤ 5 m)
      for (let k = 1; k < t.points.length; k++) assert.ok(Math.hypot(...[0, 1, 2].map((c) => t.points[k][c] - t.points[k - 1][c])) <= 5.01, `${t.id} step ${k}`);
      if (i > 0) {
        const a = byId[order[i - 1]].points.at(-1), b = t.points[0];
        assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-6, `${order[i - 1]} → ${t.id} joined`);
        // (and the way it runs: no kink at the joint)
        const da = pointAt(byId[order[i - 1]], 1e9).dir, db = pointAt(t, 0).dir;
        assert.ok(da[0] * db[0] + da[1] * db[1] + da[2] * db[2] > 0.999, `${t.id}: straight on`);
      }
    }
    // through the railway place, from one city to the other
    assert.deepEqual(order.map((id) => byId[id].place), order === L.order.east ? ['city', 'railway', 'city2'] : ['city2', 'railway', 'city']);
  }
  // the two tracks: 5 m apart all the way; A north of B
  assert.equal(TRACK_Z.B - TRACK_Z.A, 5);
  const total = L.order.east.reduce((s, id) => s + byId[id].length, 0);
  assert.ok(total > 800, `${total.toFixed(0)} m from buffers to buffers`);
  // gentle: no grade over 3 %
  for (const t of L.tracks) for (let s = 0; s < t.length; s += 2) assert.ok(Math.abs(pointAt(t, s).grade) < 0.03, `${t.id} at ${s}: ${pointAt(t, s).grade}`);
  // up on the embankment over the river, level at the stations and the level crossing
  const r = byId['A@railway'];
  assert.ok(pointAt(r, 230).p[1] - pointAt(r, 10).p[1] > 1.9, 'up over the river');
  for (const c of L.crossings) assert.ok(Math.abs(pointAt(byId[c.track], c.at).p[1] - pointAt(r, 0).p[1]) < 1e-6, `${c.id}: at the land's level`);
  // the crossovers: from one track to the other, where they say
  for (const X of L.crossovers) {
    const t = byId[X.track];
    const a = pointAt(byId[X.from.track], X.from.at).p, b = pointAt(byId[X.to.track], X.to.at).p;
    assert.ok(Math.hypot(t.points[0][0] - a[0], t.points[0][2] - a[2]) < 1e-6 && Math.hypot(t.points.at(-1)[0] - b[0], t.points.at(-1)[2] - b[2]) < 1e-6, X.id);
  }
  // stations: both cities, two platforms each, on their tracks within them; signals and crossings on real tracks
  assert.deepEqual([...new Set(L.stations.map((s) => s.place))].sort(), ['city', 'city2']);
  for (const st of L.stations) {
    const t = byId[st.track];
    assert.equal(t.place, st.place);
    assert.ok(st.from >= 0 && st.to <= t.length && st.to - st.from === st.platformLength, st.id);
    assert.ok(st.stop <= st.to && st.stop - st.trainLength >= st.from, `${st.id}: the train within the platform`);
  }
  for (const sg of L.signals) assert.ok(byId[sg.track] && sg.at >= 0 && sg.at <= byId[sg.track].length, sg.id);
  assert.ok(L.crossings.length && L.crossings.every((c) => c.place === 'railway'));
});

test('the platforms: level with the train’s floor along their whole length (the city’s level, a metre over the trough)', { timeout: 10 * 60 * 1000 }, () => {
  for (const key of ['city', 'city2']) {
    const { sim } = place(key);
    const w = sim.world;
    const P = PLACES[key];
    const plan = STATIONS[key].plan;
    for (const st of L.stations.filter((s) => s.place === key)) {
      const t = byId[st.track];
      const edge = st.platform === 1 ? STATION.platS[0] + 0.5 : STATION.platN[1] - 0.5;
      for (let s = st.from + 0.5; s < st.to; s += 1) {
        const at = pointAt(t, s);
        const door = at.p[1] + TRAIN.floor; // (the train's floor, world)
        const x = at.p[0] - P.origin[0];
        // the platform's top there: the voxels' (the city's level), the edge's cell
        let top = 0;
        for (let y = w.ny - 1; y >= 0; y--) {
          const i = w.idx(Math.floor(x / w.h), y, Math.floor(edge / w.h));
          if (w.mat[i] && !(MATERIALS[w.mat[i]].fluidity >= 0.95)) {
            top = (y + 1) * w.h;
            break;
          }
        }
        assert.ok(Math.abs(P.origin[1] + top - door) < 0.02, `${st.id} at ${s}: platform ${P.origin[1] + top}, floor ${door.toFixed(3)}`);
        // and the trough by it open down to the ground (the train's way)
        const zt = (st.platform === 1 ? TRACK_Z.B : TRACK_Z.A) - P.origin[2];
        assert.equal(w.mat[w.idx(Math.floor(x / w.h), 1, Math.floor(zt / w.h))], 0, `${st.id} at ${s}: the trough`);
      }
      // the gap between the platform's edge and a car's side: a few centimetres
      const zc = st.platform === 1 ? STATION.zB : STATION.zA;
      const gap = Math.abs(zc - (st.platform === 1 ? STATION.platS[0] : STATION.platN[1])) - TRAIN.width / 2;
      assert.ok(gap > 0 && gap < 0.1, `${st.id}: gap ${gap.toFixed(3)} m`);
      assert.ok(gap < TRAIN.gap, 'bridged by the doors’ gap fillers');
    }
    assert.equal(L.floor, P.origin[1] + 2 * w.h, 'the line’s floor: the city’s level');
    assert.ok(plan.plat[1] - plan.plat[0] === STATION.platformLength);
  }
});

test('the stations are on the cities’ streets: their entrances on a road of the layout, a way on foot to them from a building', { timeout: 10 * 60 * 1000 }, () => {
  for (const key of ['city', 'city2']) {
    const zone = pc.zones[key];
    const layout = zone.city.layout;
    assert.equal(layout.stations.length, 1, `${key}: a station in its layout`);
    const st = layout.stations[0];
    assert.equal(st.name, STATIONS[key].name);
    const e = st.entrances[0];
    const edge = layout.roads.edges.find((q) => q.id === e.road);
    assert.ok(edge, `${key}: its road`);
    // the entrance on that road's pavement (the street along the station's front)
    const N = layout.roads.nodes;
    const [a, b] = [N[edge.a].p, N[edge.b].p];
    assert.ok(Math.abs(a[1] - STATION.street) < 1e-6 && Math.abs(b[1] - STATION.street) < 1e-6, 'the north street');
    assert.ok(e.p[0] >= Math.min(a[0], b[0]) && e.p[0] <= Math.max(a[0], b[0]));
    const off = Math.abs(e.p[1] - STATION.street);
    assert.ok(off > edge.width / 2 && off < edge.width / 2 + 4, `on the pavement (${off.toFixed(1)} m off the axis)`);
    // no road in the station's strip (the tracks' trough, the platforms, the building)
    for (const n of N) assert.ok(n.p[1] >= STATION.street - 1e-6, `${key}: no road north of the station street (${n.p})`);
    // a way on foot from a building's door to the station's entrance, along the pavements
    const S = buildStreets(layout);
    const fb = footOf(S, e.p[0], e.p[1], e.road);
    assert.ok(Math.hypot(fb.x - e.p[0], fb.z - e.p[1]) < 4, 'its foot on the pavement by it');
    const far = layout.buildings.reduce((m, q) => (q.z > m.z ? q : m), layout.buildings[0]);
    const fa = footOf(S, far.entrances[0].p[0], far.entrances[0].p[1], far.entrances[0].road);
    const R = pedRoute(S, fa, fb);
    assert.ok(R && R.pts.length > 2, `${key}: a way from ${far.id}`);
    const end = R.pts.at(-1);
    assert.ok(Math.hypot(end[0] - fb.x, end[1] - fb.z) < 1, 'to the station');
    // its spots (the hall, the platforms) inside its strip
    for (const [k, p] of Object.entries(st.spots)) assert.ok(p[1] > 0 && p[1] < STATION.forecourt[1] && p[0] >= st.rect[0] && p[0] <= st.rect[2], `${key} ${k}`);
  }
});

/* a walker as the walk-through walks (player/walk.js floorAt, blocked): the voxels and the walk bodies */
const RADIUS = 0.25;
function voxelSolid(w, x, y, z) {
  const i = w.voxelAt(x, y, z);
  return i >= 0 && !!w.mat[i] && !(MATERIALS[w.mat[i]].fluidity >= 0.95);
}
const solid = (w, x, y, z) => voxelSolid(w, x, y, z) || bodySolidAt(w, x, y, z);
function floorAt(w, x, z, from) {
  const h = w.h;
  const fb = bodyFloorAt(w, x, z, from);
  for (let y = from; y > 0; y -= h * 0.5) if (voxelSolid(w, x, y - h * 0.25, z)) return Math.max(fb, Math.floor((y - h * 0.25) / h) * h + h);
  return Math.max(fb, h);
}
function blocked(w, x, z, y, eye = 1.65) {
  const top = y + eye + 0.12;
  for (let hy = y + 0.45; hy <= top; hy += w.h * 0.5) for (const [dx, dz] of [[0, 0], [RADIUS, 0], [-RADIUS, 0], [0, RADIUS], [0, -RADIUS]]) if (solid(w, x + dx, hy, z + dz)) return true;
  return false;
}
/** Walk from pos straight to each waypoint ([x, z]) in steps of 5 cm: throws where it cannot go on. */
function walk(w, pos, way, log = []) {
  for (const [tx, tz] of way) {
    for (let guard = 0; guard < 20000; guard++) {
      const dx = tx - pos[0], dz = tz - pos[2];
      const d = Math.hypot(dx, dz);
      if (d < 0.03) break;
      const st = Math.min(0.05, d);
      const nx = pos[0] + (dx / d) * st, nz = pos[2] + (dz / d) * st;
      const fl = floorAt(w, nx, nz, pos[1] + 0.45);
      if (fl - pos[1] > 0.42) throw new Error(`a step too high at (${nx.toFixed(2)}, ${nz.toFixed(2)}): ${pos[1].toFixed(2)} → ${fl.toFixed(2)} (${log.join(' > ')})`);
      if (pos[1] - fl > 0.42) throw new Error(`a drop at (${nx.toFixed(2)}, ${nz.toFixed(2)}): ${pos[1].toFixed(2)} → ${fl.toFixed(2)} (${log.join(' > ')})`);
      if (blocked(w, nx, nz, fl)) throw new Error(`blocked at (${nx.toFixed(2)}, ${fl.toFixed(2)}, ${nz.toFixed(2)}) (${log.join(' > ')})`);
      pos[0] = nx;
      pos[2] = nz;
      pos[1] = fl;
    }
    log.push(`(${tx}, ${tz}) at ${pos[1].toFixed(2)}`);
  }
  return pos;
}

test('a walk from the street through the station, over the footbridge, into a standing train, along it into the cab and through the gangway', { timeout: 10 * 60 * 1000 }, () => {
  const { sim } = place('city');
  const w = sim.world;
  const plan = STATIONS.city.plan;
  const lvl = 2 * w.h;
  assert.ok(w.walkBodies?.length >= 4, 'the station and the train’s cars as walk bodies');
  // the train standing at platform 2 (A@city): the service's unit there (src/world/transport/rail/trains.js), the
  // clock put at a time it stands there with its doors open on the platform's side; its leading
  // car's middle (the cab at its east end, the way it leaves)
  const svc = w.rail.svc;
  let at = null;
  for (let t = svc.t + 60; !at && t < svc.t + 3600; t += 30)
    for (const u of svc.units) {
      const S = schedulePos(u.k, t);
      const R = svc.routes[S.phase === 'in' ? routeOf(u.k, S.g + 1) : S.route];
      if (R.depStation === 'central-2' && (S.phase === 'in' || (S.phase === 'dwell' && t < S.dep - 60)) && (S.phase !== 'in' || t > S.arrived + 30)) at = t;
    }
  assert.ok(at, 'a unit standing at platform 2');
  for (const u of svc.units) (u.mode = 'timetable'), (u.force = 'timetable'), (u.delay = 0);
  // (the world's clock moved with it: Port City's runs (its scene file, since round 33), and stepRail puts the service back on the
  // world's time when the two are more than 10 minutes apart)
  if (sim.weather?.clock === 'running' && Number.isFinite(sim.weather.time)) sim.weather.time += (at - svc.t) / 3600;
  svc.t = at;
  stepRail(sim, 0.01);
  const unit = svc.units.find((u) => svc.routes[u.route].depStation === 'central-2' && u.phase === 'dwell');
  assert.ok(unit && unit.doors.state === 'open', 'standing there, its doors open');
  const lead = unit.cars[unit.flip ? TRAIN.cars - 1 : 0];
  const cx = lead.origin[0];
  const door = cx + TRAIN.doors[0]; // (its rear doorway, the left side: platform 2's)
  const fb = plan.footbridge, d = plan.stairDir;
  const zS = STATION.platS[1] - 2, zN = STATION.platN[0] + 2;
  const run = 38 * 0.3 + 1.2;
  const mid = Math.round(plan.mid);
  const log = [];
  const pos = [plan.entrance[0], lvl, plan.entrance[1]];
  walk(w, pos, [
    [mid + 3, 42], [mid + 3, 34], // (in at the front doors, into the hall)
    [mid - 0.5, 34], [mid - 0.5, 23], // (out to platform 1 by the middle doors)
    [fb + d * (run + 1), 23], [fb + d * (run + 1), zS], // (to the foot of the stairs)
  ], log);
  assert.equal(pos[1], lvl, 'on platform 1, level with the street');
  walk(w, pos, [[fb - d * 1.2, zS]], log);
  assert.ok(Math.abs(pos[1] - STATION.footbridge.deck) < 1e-6, `up on the footbridge (${pos[1]})`);
  walk(w, pos, [[fb - d * 1.2, zN], [fb + d * (run + 1), zN]], log);
  assert.equal(pos[1], lvl, 'down on platform 2');
  walk(w, pos, [[fb + d * (run + 1), 9.4], [door, 9.4]], log);
  // in through the open door: level, no step
  const before = pos[1];
  walk(w, pos, [[door, STATION.zA]], log);
  assert.ok(Math.abs(pos[1] - before) < 1e-6 && Math.abs(pos[1] - lvl) < 1e-6, `in the car at ${pos[1]}`);
  // along the aisle to the front doorway, on into the cab (by the partition's door)
  walk(w, pos, [[cx + TRAIN.doors[1], STATION.zA], [cx + TRAIN.length / 2 - TRAIN.cab + 0.6, STATION.zA], [cx + TRAIN.length / 2 - 1.35, STATION.zA + 0.6]], log);
  assert.ok(pos[0] > cx + TRAIN.length / 2 - TRAIN.cab, 'in the cab');
  // back and through the gangway into the next car, to its middle
  walk(w, pos, [[cx + TRAIN.length / 2 - TRAIN.cab + 0.6, STATION.zA], [cx + TRAIN.length / 2 - TRAIN.cab - 0.6, STATION.zA], [cx - TRAIN.length / 2 - 3, STATION.zA], [cx - TRAIN.pitch, STATION.zA]], log);
  assert.ok(Math.abs(pos[1] - lvl) < 1e-6, 'level through the gangway');
  // the closed doors on the right (the trough's side) hold: no way out there
  assert.throws(() => walk(w, pos.slice(), [[cx - TRAIN.pitch + TRAIN.doors[0], STATION.zA], [cx - TRAIN.pitch + TRAIN.doors[0], STATION.zA + 2.5]]), /blocked/);
  // a seat: sat on (the model's seats are the world's), not walked through
  const seat = w.seats.find((s) => Math.abs(s.p[0] - (cx - TRAIN.pitch)) < 10 && Math.abs(s.p[2] - STATION.zA) < 1.5);
  assert.ok(seat, 'its seats are the world’s seats');
  assert.ok(Math.abs(seat.p[1] - (lvl + TRAIN.seat.h)) < 1e-6, 'the cushion’s height');
  assert.ok(blocked(w, seat.p[0], seat.p[2], lvl), 'a seat is in the way');
});

test('a car’s colliders: a floor to walk the length of it at the train’s floor, walls with doorways, seats, the cab', () => {
  const cars = trainColliders(3);
  assert.equal(cars.length, 3);
  for (const c of cars) {
    const body = { walkBodies: [{ boxes: c.colliders, origin: [0, 0, 0], yaw: 0, open: { left0: true, left1: true } }] };
    const car = carOf(c.car, 3);
    // the aisle: floor at TRAIN.floor all along (the gangway plates beyond the non-cab ends), nothing in the way
    for (let x = -TRAIN.length / 2 + 0.3; x < TRAIN.length / 2 - 0.3; x += 0.25) {
      assert.equal(bodyFloorAt(body, x, 0, TRAIN.floor + 0.3), TRAIN.floor, `car ${c.car} floor at ${x}`);
      const inCab = (car.cab === 'front' && x > TRAIN.length / 2 - 0.95) || (car.cab === 'back' && x < -TRAIN.length / 2 + 0.95);
      if (!inCab) for (const y of [0.9, 1.5, 2.4]) assert.equal(bodySolidAt(body, x, y, 0), false, `car ${c.car} aisle at ${x}, ${y}`);
    }
    // the walls: the sides closed but at the doorways (the left ones open here), the right's leaves shut
    assert.ok(bodySolidAt(body, 0, 1.5, TRAIN.width / 2 - 0.04), 'the side wall');
    for (const dx of TRAIN.doors) {
      assert.equal(bodySolidAt(body, dx, 1.5, -TRAIN.width / 2 + 0.04), false, 'an open doorway');
      assert.ok(bodySolidAt(body, dx, 1.5, TRAIN.width / 2 - 0.04), 'a shut door');
      // the gap filler: the floor out over the platform's edge
      assert.equal(bodyFloorAt(body, dx, -TRAIN.width / 2 - 0.1, 2), TRAIN.floor);
    }
    // the seats: a cushion under each, its top the seat's height
    const seats = carSeats(car);
    assert.ok(seats.length >= 30, `car ${c.car}: ${seats.length} seats`);
    for (const s of seats) {
      assert.ok(bodySolidAt(body, s.p[0], s.p[1] - 0.05, s.p[2]), `a cushion under the seat at ${s.p}`);
      assert.ok(Math.abs(bodyFloorAt(body, s.p[0], s.p[2], s.p[1] + 0.01) - s.p[1]) < 0.06, 'its top');
    }
    // the cabs: a desk, a driver's seat, the partition with its door in line with the aisle
    if (car.cab) {
      const e = car.cab === 'front' ? 1 : -1;
      assert.ok(c.colliders.some((q) => q.kind === 'desk'));
      assert.ok(seats.some((s) => s.driver));
      const xp = e * (TRAIN.length / 2 - TRAIN.cab + 0.03);
      assert.ok(bodySolidAt(body, xp, 1.5, 0.9) && bodySolidAt(body, xp, 1.5, -0.9), 'the partition');
      assert.equal(bodySolidAt(body, xp, 1.5, 0), false, 'its doorway');
    }
  }
  // posed on a track: a car's middle on it, turned along it
  const at = pointAt(byId['B@city'], 100);
  const pose = carPose(at);
  assert.ok(Math.abs(Math.cos(pose.yaw) + 1) < 1e-9, 'westbound: turned round');
});

test('Eastgate builds: another city (its own seed and centre by its station), its station, its life', { timeout: 10 * 60 * 1000 }, () => {
  const z2 = pc.zones.city2, z1 = pc.zones.city;
  assert.equal(z2.label, 'Eastgate');
  assert.equal(z2.city.seed, CITY2_SEED);
  assert.notEqual(z2.city.seed, z1.city.seed);
  const L2 = z2.city.layout;
  assert.ok(L2.buildings.length > 30, `${L2.buildings.length} buildings`);
  // its centre district by its station (the north-west), not in its middle
  const cb = L2.blocks.filter((b) => b.district === 'centre');
  assert.ok(cb.length >= 1 && cb.every((b) => (b.rect[1] + b.rect[3]) / 2 < 150), 'the centre in the north, by the station');
  assert.notDeepEqual(L2.roads.xs, z1.city.layout.roads.xs, 'its own streets');
  const plan = stationPlan(CITY2.size[0], 'w');
  assert.deepEqual(L2.stations[0].plan, plan);
  const ins = Object.values(pc.zones).filter((q) => q.interior && q.within === 'city2');
  assert.ok(ins.length > 20, `${ins.length} insides`);
  const { sim, buildMs } = place('city2');
  const w = sim.world;
  assert.ok(w.solidCount > 50000);
  assert.ok(w.walkBodies.some((b) => b.id === 'station-city2'), 'its footbridge');
  console.log(`Eastgate: ${w.nx}×${w.ny}×${w.nz} cells, ${w.solidCount} solids, built in ${buildMs.toFixed(0)} ms`);
});

test('the places along the line are joined both ways (city ↔ railway ↔ Eastgate), their boxes side by side', { timeout: 10 * 60 * 1000 }, () => {
  const boxes = Object.fromEntries(placeBoxes(pc).map((b) => [b.name, b]));
  assert.equal(boxes.railway.min[0], boxes.city.max[0]);
  assert.equal(boxes.railway.max[0], boxes.city2.min[0]);
  const ports = {};
  for (const n of ['city', 'railway', 'city2']) ports[n] = place(n).sim.world.portals.filter((p) => !pc.zones[p.to]?.interior);
  assert.ok(ports.city.some((p) => p.to === 'railway'));
  assert.ok(ports.railway.some((p) => p.to === 'city') && ports.railway.some((p) => p.to === 'city2'));
  assert.ok(ports.city2.some((p) => p.to === 'railway'));
  for (const [n, list] of Object.entries(ports)) for (const p of list) assert.ok(ports[p.to] ? ports[p.to].some((q) => q.to === n) : true, `${n} → ${p.to} and back`);
  // arriving by the railway's signposts: on the ground beside the line, not in it
  const w = place('railway').sim.world;
  for (const p of w.portals) {
    const a = p.arrive.p;
    const i = w.voxelAt(a[0], a[1] - 0.5, a[2]);
    assert.ok(i >= 0 && w.mat[i], `arrive on the ground (${a})`);
    assert.ok(Math.abs(a[2] - ((TRACK_Z.A + TRACK_Z.B) / 2 - RAILWAY.origin[2])) > 5, 'beside the tracks');
  }
});

test('cheap: the railway, the stations’ cities build in seconds and step in tens of milliseconds', { timeout: 10 * 60 * 1000 }, () => {
  const rows = [];
  for (const n of ['railway', 'city2']) {
    const { sim, buildMs } = place(n);
    for (let k = 0; k < 6; k++) sim.step(0.2);
    const ts = [];
    for (let k = 0; k < 12; k++) {
      const t0 = performance.now();
      sim.step(0.2);
      ts.push(performance.now() - t0);
    }
    ts.sort((a, b) => a - b);
    const med = ts[ts.length >> 1];
    rows.push(`${n}: built ${buildMs.toFixed(0)} ms, ${sim.world.solidCount} solids, step ${med.toFixed(1)} ms (median)`);
    assert.ok(buildMs < 20000 && med < 250, rows.at(-1));
  }
  console.log(rows.join('\n'));
});
