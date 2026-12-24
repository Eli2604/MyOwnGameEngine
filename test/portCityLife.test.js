import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diskScene } from '../src/editor/sceneKeys.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { parkBenches } from '../src/world/life/life.js';
import { namedPlace } from '../src/world/namedPlace.js';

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

test('the Port city\'s clock runs: in a minute its people set off and its cars drive', () => {
  assert.equal(scene.weather.clock, 'running');
  const sim = createSimulation({ ...copy(scene), zone: 'city', noFire: true });
  const C = sim.world.city;
  const t0 = C.t;
  const xz0 = new Map(C.cars.map((c) => [c, [c.x, c.z]]));
  const plan0 = new Map(C.residents.map((r) => [r, r.cur]));
  let trips = 0;
  for (let k = 0; k < 6; k++) {
    run(sim, 10);
    trips = Math.max(trips, C.residents.filter((r) => r.trip).length);
  }
  assert.ok(C.t - t0 > 1800, `the city's clock: ${((C.t - t0) / 60).toFixed(1)} min in a minute`);
  const moved = C.cars.filter((c) => xz0.has(c) && Math.hypot(c.x - xz0.get(c)[0], c.z - xz0.get(c)[1]) > 5).length;
  assert.ok(moved >= 10, `cars that drove: ${moved}`);
  assert.ok(trips >= 8, `people on their way at once: ${trips}`);
  assert.ok(C.residents.filter((r) => r.cur !== plan0.get(r)).length >= 20, 'people onto their next activity');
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
