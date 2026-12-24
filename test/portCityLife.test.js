import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diskScene } from '../src/editor/sceneKeys.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { parkBenches, posNow } from '../src/world/life/life.js';
import { namedPlace } from '../src/world/namedPlace.js';
import { lifeClock, setClockSpeed } from '../src/sim/clockControl.js';
import { SEATS } from '../src/files/seats.js';
import fs from 'node:fs';

/**
 * FEAT-292: Port City alive after its bake. The user in its park: "You'll see the agents in sitting pose but there is no
 * bench. Zooming in and out gives a popping issue, and they don't move, nor any car". Its clock stood (the scene's
 * `clock: fixed`): the city's day at real time, an hour in the park an hour of the user's, the cars parked till their
 * owners' next trip. Its clock runs now (main.js steps the sky's clock as here), and the park has its benches, those
 * resting there sitting on them.
 */
const copy = (o) => JSON.parse(JSON.stringify(o));
const scene = diskScene('portCity');

/** The city's place stepped for `secs` s as main.js does: the sky's clock on by its speed, then the simulation. */
function run(sim, secs, dt = 0.1) {
  const W = sim.weather;
  for (let t = 0; t < secs; t += dt) {
    if (W.clock === 'running') W.time += (dt * W.timeSpeed) / 3600;
    sim.step(dt);
  }
}

test('the Port city at real time (FEAT-319): its clock a second a second, its cars at their roads\' speeds, its people at a walk', () => {
  // (the scene's clock had run at 60×, its people and cars with it: "cars fly at very high speed by")
  assert.equal(scene.weather.clock, 'running');
  assert.equal(scene.weather.timeSpeed, 1, 'the scene\'s clock at real time');
  const sc = copy(scene);
  sc.weather.time = 8.5; // (the morning: people on their way to work; those on their way at the clock on their way: life.js warmCity)
  const sim = createSimulation({ ...sc, zone: 'city', noFire: true });
  const C = sim.world.city;
  C.focus = namedPlace(scene, 'park').target;
  run(sim, 0.1); // (a city kept from an earlier test (its opts.persist) put at this clock first)
  const t0 = C.t, dt = 1 / 30;
  const car = [], walk = [];
  const was = new Map();
  for (let t = 0; t < 20; t += dt) {
    run(sim, dt, dt);
    for (const c of C.cars) {
      const p = was.get(c);
      if (p && !c.phys) car.push(Math.hypot(c.x - p[0], c.z - p[1]) / dt);
      was.set(c, [c.x, c.z]);
    }
    // (where each is drawn: render/cityLife.js puts the far ones by posNow each frame; those indoors not drawn)
    for (const r of C.residents) {
      if (!r.near) posNow(C, r, C.t);
      const p = was.get(r), L = r.trip?.legs[r.trip.li];
      if (p && L?.kind === 'walk' && !r.inside && Number.isFinite(r.p[0])) walk.push(Math.hypot(r.p[0] - p[0], r.p[2] - p[1]) / dt);
      if (r.p) was.set(r, [r.p[0], r.p[2]]);
    }
  }
  assert.ok(Math.abs(C.t - t0 - 20) < 3, `the city's clock: ${(C.t - t0).toFixed(1)} s in 20 s`);
  assert.equal(C.rate, 1);
  const q95 = (a) => a.sort((x, y) => x - y)[Math.floor(0.95 * (a.length - 1))];
  assert.ok(car.filter((v) => v > 0.5).length > 100, `cars on the move: ${car.filter((v) => v > 0.5).length} samples`);
  assert.ok(q95(car) < 17, `the cars: 95 % under ${q95(car).toFixed(1)} m/s (a city's 50 km/h is 13.9)`);
  assert.ok(walk.length > 100, `people walking: ${walk.length} samples`);
  assert.ok(q95(walk) < 2.5, `the walkers: 95 % under ${q95(walk).toFixed(2)} m/s`);
});

test('a scene with life opens at real time, the time pane\'s speeds mean what they say', () => {
  // (no speed of its own: not the sky's default 60× (sim/sky.js); one it names kept)
  const W = lifeClock({ clock: 'running' }, { zones: { a: {}, b: { city: {} } } });
  assert.equal(W.timeSpeed, 1);
  assert.equal(lifeClock({ clock: 'running', timeSpeed: 120 }, { city: {} }).timeSpeed, 120);
  assert.equal(lifeClock({ clock: 'running' }, { zones: { a: {} } }).timeSpeed, undefined, 'no life: the sky\'s own');
  assert.equal(lifeClock({ clock: 'fixed' }, { city: {} }).timeSpeed, undefined);
  // the pane's 60×: the city's people and cars at 60× (its life follows the clock)
  const sc = copy(scene);
  const sim = createSimulation({ ...sc, zone: 'city', noFire: true });
  setClockSpeed(sim.weather, 0, 60, 1);
  run(sim, 0.1); // (a city kept from an earlier test (its opts.persist) put at this clock first)
  const t0 = sim.world.city.t;
  run(sim, 2);
  assert.equal(sim.world.city.rate, 60);
  assert.ok(Math.abs(sim.world.city.t - t0 - 120) < 15, `${(sim.world.city.t - t0).toFixed(0)} s of the clock in 2 s at 60×`);
});

test('each one sitting in the park sits on a bench', () => {
  const sim = createSimulation({ ...copy(scene), zone: 'city', noFire: true });
  const C = sim.world.city;
  assert.ok(C.benches.length >= 12, `benches: ${C.benches.length}`);
  const seats = C.benches.flatMap((b) => b.seats);
  let sitters = 0;
  for (const r of C.residents)
    for (const a of r.plan ?? []) {
      const pl = a.place;
      if (pl?.kind !== 'out' || pl.anim !== 'sitChair') continue;
      sitters++;
      const d = Math.min(...seats.map((s) => Math.hypot(s[0] - pl.p[0], s[2] - pl.p[2])));
      assert.ok(d < 0.05, `${r.name} sits ${d.toFixed(2)} m from a bench's seat`);
    }
  assert.ok(sitters > 0, 'some sit in the park');
});

test('the benches: along both sides of the park\'s two paths, facing them, none where they cross', () => {
  const B = parkBenches([[0, 0], [50, 0], [50, 40], [0, 40]]);
  assert.ok(B.length >= 12);
  for (const b of B) {
    // (facing the path: the path's line ahead of it)
    const onX = Math.abs(b.facing[0]) < 1e-9;
    const toPath = onX ? 20 - b.z : 25 - b.x;
    assert.ok(Math.sign(toPath) === Math.sign(onX ? b.facing[1] : b.facing[0]), 'faces its path');
    assert.ok(Math.hypot(b.x - 25, b.z - 20) > 5, 'not at the crossing');
    assert.ok(b.x > 0 && b.x < 50 && b.z > 0 && b.z < 40, 'in the park');
  }
});

test('&place=park: the city\'s park, the camera looking at it', () => {
  const P = namedPlace(scene, 'park');
  assert.equal(P.zone, 'city');
  const park = scene.zones.city.city.layout.parks[0].poly;
  const cx = (park[0][0] + park[2][0]) / 2, cz = (park[0][1] + park[2][1]) / 2;
  assert.ok(Math.hypot(P.target[0] - cx, P.target[2] - cz) < 1);
  assert.ok(P.camera[1] > P.target[1] + 10);
  assert.equal(namedPlace(scene, 'harbour').zone, 'harbour');
  assert.equal(namedPlace(scene, 'nowhere'), null);
});

/** The bench object's vertices (its glb): [x, y, z] each. */
function benchVerts() {
  const b = fs.readFileSync(new URL('../public/library/objects/props/city/bench/object.glb', import.meta.url));
  const jl = b.readUInt32LE(12), J = JSON.parse(b.subarray(20, 20 + jl).toString()), bin = 20 + jl + 8;
  const out = [];
  for (const m of J.meshes)
    for (const p of m.primitives) {
      const a = J.accessors[p.attributes.POSITION], v = J.bufferViews[a.bufferView];
      const off = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), st = v.byteStride ?? 12;
      for (let i = 0; i < a.count; i++) out.push([0, 4, 8].map((k) => b.readFloatLE(off + i * st + k)));
    }
  return out;
}

test('the park\'s sitters (FEAT-319): on the seat, facing away from the bench\'s back, the bench\'s front read from its object', () => {
  const V = benchVerts();
  const mean = (a) => a.reduce((s, q) => s + q[0], 0) / a.length;
  const back = mean(V.filter((q) => q[1] > 0.6)); // (its leaning back: the slats up high)
  const seatX = mean(V.filter((q) => q[1] > 0.35 && q[1] < 0.5));
  const S = SEATS['props/city/bench'];
  assert.ok(S, 'the bench\'s entry says where one sits');
  assert.ok(Math.sign(back - seatX) === -Math.sign(S.front[0]) && S.front[2] === 0, `its front ${S.front} away from its back (at x ${back.toFixed(2)})`);
  const sim = createSimulation({ ...copy(scene), zone: 'city', noFire: true });
  const C = sim.world.city;
  // (the object's frame turned by the bench's yaw, as three.js turns it: render/cityProps.js)
  const toWorld = (B, [x, z]) => [B.x + x * Math.cos(B.yaw) + z * Math.sin(B.yaw), B.z - x * Math.sin(B.yaw) + z * Math.cos(B.yaw)];
  const xs = V.map((q) => q[0]), zs = V.map((q) => q[2]);
  let n = 0;
  for (const r of C.residents)
    for (const a of r.plan ?? []) {
      const pl = a.place;
      if (!pl?.bench) continue;
      const B = C.benches.find((b) => b.seats.some((s) => Math.hypot(s[0] - pl.p[0], s[2] - pl.p[2]) < 1e-6));
      assert.ok(B, 'on one of the benches');
      const fwd = [Math.sin(pl.yaw), Math.cos(pl.yaw)]; // (a figure faces its +z turned by its yaw)
      const bk = toWorld(B, [back, 0]);
      assert.ok((bk[0] - pl.p[0]) * fwd[0] + (bk[1] - pl.p[2]) * fwd[1] < -0.05, `${r.name}: the bench's back behind him`);
      // (his point on its seat: inside the bench's footprint, in its frame)
      const dx = pl.p[0] - B.x, dz = pl.p[2] - B.z;
      const lx = dx * Math.cos(B.yaw) - dz * Math.sin(B.yaw), lz = dx * Math.sin(B.yaw) + dz * Math.cos(B.yaw);
      assert.ok(lx > Math.min(...xs) && lx < back && lz > Math.min(...zs) && lz < Math.max(...zs), `${r.name} on the seat (${lx.toFixed(2)}, ${lz.toFixed(2)})`);
      n++;
    }
  assert.ok(n > 10, `sitters checked: ${n}`);
});

test('every sitter gets up (FEAT-319): those on the park\'s benches at 11:00 are all on their way by the end of their hour there', () => {
  const sc = copy(scene);
  sc.weather.time = 11;
  const sim = createSimulation({ ...sc, zone: 'city', noFire: true });
  const C = sim.world.city, w = sim.world;
  C.focus = namedPlace(scene, 'park').target; // (the camera over the park: those near people of the world)
  setClockSpeed(sim.weather, 0, 600, 1); // (the time pane's 600×: two hours in twelve seconds)
  const sat = new Map(); // resident → the clock when his sitting ends
  let near = 0;
  for (let k = 0; k < 120; k++) {
    run(sim, 0.1, 0.1);
    for (const r of C.residents) if (!r.trip && r.cur?.place?.bench) sat.set(r, r.cur.to);
    near = Math.max(near, w.enemies.filter((e) => e.anim === 'sitChair').length);
    // (a person of the world sitting is one of the city's sitting: none left behind on the bench)
    for (const e of w.enemies.filter((q) => q.anim === 'sitChair' && q.resident != null)) {
      const r = C.residents.find((q) => q.rec === e);
      assert.ok(r && !r.trip, `${e.name}: sitting only while he sits`);
    }
  }
  assert.ok(sat.size >= 5 && near >= 3, `sat: ${sat.size}, near at once: ${near}`);
  const still = [...sat].filter(([r]) => !r.trip && r.cur?.place?.bench && r.cur.to < C.t - 60);
  assert.ok([...sat.values()].some((to) => to < C.t - 600), 'some sitting ended long ago');
  assert.deepEqual(still.map(([r]) => r.name), [], 'none sits on past his time');
});
