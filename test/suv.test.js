import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suvSpec, makeSuv, stepSuv } from '../src/sim/suvDynamics.js';
import { setMode, G } from '../src/sim/carPhysics.js';
import { dustStats } from '../src/sim/groundDust.js';
import { stepTyres, mendTyre } from '../src/sim/tyres.js';

const FLAT = { ground: () => ({ y: 0, mu: 1, road: true }) };
/** An SUV, its engine running, in drive. */
function ready(spec = suvSpec(), at = {}) {
  const c = makeSuv(spec, at);
  c.running = true;
  c.md.we = 750 / 9.549;
  setMode(c, 'D');
  return c;
}
const run = (c, t, env = FLAT, inp = null) => {
  for (let i = 0; i < Math.round(t * 120); i++) {
    if (inp) c.input = typeof inp === 'function' ? inp(c) : inp;
    stepSuv(c, 1 / 120, env);
  }
};
/** At speed v in the gear for it. */
function atSpeed(v, gear = 6, spec) {
  const c = ready(spec);
  run(c, 1);
  c.gear = gear;
  c.vx = v;
  for (let i = 0; i < 4; i++) c.md.w[i] = v / c.spec.wheelR;
  return c;
}

test('at rest: the corners carry what the weight distribution puts on them; the body level', () => {
  const S = suvSpec();
  const c = makeSuv(S, {});
  run(c, 3, FLAT, { throttle: 0, brake: 1, steer: 0 });
  const front = (S.mass * G * S.b) / S.wheelbase / 2, rear = (S.mass * G * S.a) / S.wheelbase / 2;
  for (const i of [0, 1]) assert.ok(Math.abs(c.md.Fz[i] - front) / front < 0.02, `front ${c.md.Fz[i].toFixed(0)} vs ${front.toFixed(0)}`);
  for (const i of [2, 3]) assert.ok(Math.abs(c.md.Fz[i] - rear) / rear < 0.02, `rear ${c.md.Fz[i].toFixed(0)} vs ${rear.toFixed(0)}`);
  assert.ok(Math.abs(c.pitch) < 0.002 && Math.abs(c.roll) < 0.001);
  assert.ok(Math.abs(c.y) < 0.03, 'its origin on the ground');
});

test('the air springs: the body bounces at ~1.2–1.5 Hz (comfort)', () => {
  const c = makeSuv(suvSpec(), {});
  run(c, 3);
  const rest = c.md.zs;
  c.md.zs -= 0.04;
  const t0 = c.t, ups = [];
  let prev = -1;
  for (let i = 0; i < 600; i++) {
    stepSuv(c, 1 / 240, FLAT);
    const d = c.md.zs - rest;
    if (prev < 0 && d >= 0) ups.push(c.t - t0);
    prev = d;
  }
  const f = 1 / (ups[1] - ups[0]);
  assert.ok(f > 1.2 && f < 1.5, `${f.toFixed(2)} Hz`);
});

test('0–100 km/h in ~5–6 s (its class); 100–0 km/h with ABS in ~35–38 m on dry asphalt', () => {
  const c = ready();
  run(c, 1);
  let t = 0;
  while (c.u < 100 / 3.6 && t < 12) {
    run(c, 1 / 120, FLAT, { throttle: 1, brake: 0, steer: 0 });
    t += 1 / 120;
  }
  assert.ok(t > 5 * 0.9 && t < 6 * 1.1, `0–100 in ${t.toFixed(2)} s`);
  assert.ok(c.gear >= 2, 'it shifted');
  const d = atSpeed(100 / 3.6);
  const x0 = d.x;
  let k = 0;
  while (d.u > 0.05 && k++ < 120 * 8) run(d, 1 / 120, FLAT, { throttle: 0, brake: 1, steer: 0 });
  const dist = d.x - x0;
  assert.ok(dist > 34 && dist < 38.5, `100–0 in ${dist.toFixed(1)} m`);
  // without ABS the wheels lock: longer
  const n = atSpeed(100 / 3.6, 6, suvSpec({ abs: false }));
  const n0 = n.x;
  k = 0;
  while (n.u > 0.05 && k++ < 120 * 10) run(n, 1 / 120, FLAT, { throttle: 0, brake: 1, steer: 0 });
  assert.ok(n.x - n0 > dist + 3, `locked: ${(n.x - n0).toFixed(1)} m`);
});

test('a skid pad (R 40 m): ~0.9 g at the limit, and it understeers (more steering the harder it corners)', () => {
  const S = suvSpec();
  const steady = (v, s) => {
    const c = atSpeed(v, 3);
    let I = 0;
    run(c, 6, FLAT, (c2) => {
      const e = v - c2.u;
      I += e / 120;
      return { throttle: Math.max(0, Math.min(1, 0.2 + 0.6 * e + 0.3 * I)), brake: 0, steer: s };
    });
    return { R: c.u / c.wz, ay: (c.u * c.wz) / G, delta: c.steer };
  };
  const lock = (v) => S.maxSteer / (1 + (v / 20) ** 2);
  const find = (v) => {
    let s0 = Math.atan(S.wheelbase / 40) / lock(v), s1 = s0 * 1.3;
    let f0 = 1 / steady(v, s0).R - 1 / 40, f1 = 1 / steady(v, s1).R - 1 / 40;
    let r = null;
    for (let it = 0; it < 6; it++) {
      const s2 = Math.min(1, Math.max(0, s1 - (f1 * (s1 - s0)) / (f1 - f0 || 1e-9)));
      r = steady(v, s2);
      [s0, f0, s1, f1] = [s1, f1, s2, 1 / r.R - 1 / 40];
      if (Math.abs(r.R - 40) < 0.4) break;
    }
    return r;
  };
  const lo = find(9), hi = find(18.8);
  assert.ok(Math.abs(hi.R - 40) < 1 && Math.abs(lo.R - 40) < 1);
  assert.ok(hi.ay > 0.85, `at the limit: ${hi.ay.toFixed(2)} g`);
  const K = (((hi.delta - lo.delta) * 180) / Math.PI) / (hi.ay - lo.ay);
  assert.ok(K > 0.5, `understeer gradient ${K.toFixed(2)} °/g`);
});

test('a front wheel up on a block: the diagonal wheels unload; with power the open differentials spin them', () => {
  const block = { ground: (x, z) => ({ y: z < 0 ? 0.25 * Math.max(0, Math.min(1, (x - 3) / 0.3)) : 0, mu: 1, road: true }) };
  const c = ready(suvSpec({ esp: false }));
  run(c, 2, block);
  let k = 0;
  while (c.x < 2.2 && k++ < 120 * 20) run(c, 1 / 120, block, { throttle: 0.12, brake: 0, steer: 0 });
  run(c, 2, block, { throttle: 0, brake: 1, steer: 0 });
  const [FL, FR, RL, RR] = c.md.Fz;
  assert.ok(FL > 1.5 * FR && RR > 1.5 * RL, `cross-loaded: ${c.md.Fz.map((f) => f.toFixed(0)).join('/')}`);
  run(c, 0.25, block, { throttle: 0.5, brake: 0, steer: 0 });
  const w = c.md.w;
  assert.ok(w[1] > 2 * Math.abs(w[0]) && w[2] > 2 * Math.abs(w[3]), `the light wheels spin: ${w.map((x) => x.toFixed(1)).join('/')}`);
});

test('a flat tyre (shot): it runs lower and pulls the car to its side', () => {
  const go = (flat) => {
    const c = atSpeed(15, 3);
    if (flat != null) c.flats[flat] = true;
    run(c, 5, FLAT, { throttle: 0.3, brake: 0, steer: 0 });
    return c;
  };
  const ok = go(null), fl = go(0), fr = go(1);
  assert.ok(Math.abs(ok.z) < 0.05, 'straight with four good tyres');
  assert.ok(fl.z < -1, `a flat on the left: to the left (z ${fl.z.toFixed(2)})`);
  assert.ok(fr.z > 1, `on the right: to the right (z ${fr.z.toFixed(2)})`);
});

test('idling in drive at a standstill it creeps, steadily (no blow-up); the brake holds it', () => {
  const c = ready();
  run(c, 4, FLAT, { throttle: 0, brake: 0, steer: 0 });
  assert.ok(c.u > 0.3 && c.u < 3, `creeping at ${c.u.toFixed(2)} m/s`);
  assert.ok(c.md.w.every(Number.isFinite) && Number.isFinite(c.rpm));
  run(c, 3, FLAT, { throttle: 0, brake: 1, steer: 0 });
  assert.ok(Math.abs(c.u) < 0.05, 'held');
});

test('in a world: the SUV model is a car of the world on its own dynamics; driven, it goes', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const sim = createSimulation({ world: { size: [60, 6, 16], h: 0.2, ground: 'concrete' }, objects: [{ type: 'suv', params: {}, x: 8, z: 8 }], noFire: true });
  sim.step(sim.dt);
  const c = sim.world.cars[0];
  assert.equal(c.label, 'Luxury SUV');
  assert.equal(c.spec.dyn, 'multibody');
  c.running = true;
  c.md.we = 800 / 9.549;
  setMode(c, 'D');
  c.player = true;
  for (let i = 0; i < 240; i++) {
    c.input = { throttle: 0.4, brake: 0, steer: 0, handbrake: false };
    sim.step(sim.dt);
  }
  assert.ok(c.x > 20, `it went: x ${c.x.toFixed(1)}`);
  assert.ok(Math.abs(c.y - sim.world.h) < 0.3 && c.md.Fz.every((f) => f > 1000), 'on its wheels on the ground');
});

test('rounds into its parts: a tyre goes flat (and pulls), the radiator leaks (it runs hot, then seizes), a bumper only dents', async () => {
  const { carRayHit, carHit } = await import('../src/sim/ordnance.js');
  const c = atSpeed(0.01, 1);
  c.x = 0;
  c.z = 0;
  c.y = 0;
  c.yaw = 0;
  c.label = 'Luxury SUV';
  c.seats = [];
  const ctx = { world: { time: 0, events: [] }, rand: () => 0.5 };
  // from the left side, at the front left wheel (x 1.45 forward, z -0.835 left): along +z
  const hTyre = carRayHit(c, [1.45, 0.3, -5], [0, 0, 1], 20);
  assert.equal(hTyre.part, 'cornerFL');
  assert.equal(hTyre.k, 'tyres');
  carHit(ctx, c, hTyre.k, 18, hTyre.p, [0, 0, 1], { part: hTyre.part });
  // (holed: its air out in a few seconds, sim/tyres.js)
  assert.ok(c.tyre[0].holes > 0, 'holed');
  for (let t = 0; t < 8; t += 0.05) stepTyres(ctx.world, [c], 0.05);
  assert.equal(c.flats[0], true, 'flat');
  assert.ok(ctx.world.events.some((e) => e.type === 'tyreFlat' && e.corner === 0));
  // the radiator, from in front (along -x)
  const hRad = carRayHit(c, [8, 0.6, 0], [-1, 0, 0], 20);
  assert.ok(hRad.part === 'bumperF' || hRad.part === 'radiator');
  const hRad2 = carRayHit(c, [8, 0.7, 0.3], [-1, 0, 0], 20);
  const rad = hRad2.part === 'radiator' ? hRad2 : { part: 'radiator', k: 'engine', p: [2.25, 0.6, 0] };
  carHit(ctx, c, null, 10, rad.p, [-1, 0, 0], { part: 'radiator' });
  assert.ok(c.coolantLeak > 0, 'leaking');
  // run it hard until it overheats and seizes
  mendTyre(c, 0);
  run(c, 400, FLAT, { throttle: 0.4, brake: 0, steer: 0 });
  assert.equal(c.dead, true, `seized: coolant ${c.coolant?.toFixed(2)}`);
  // a bumper: its own damage, nothing more
  const d = atSpeed(0.01, 1);
  Object.assign(d, { x: 0, z: 0, y: 0, yaw: 0, label: 'Luxury SUV', seats: [] });
  const hB = carRayHit(d, [-8, 0.4, 0.5], [1, 0, 0], 20);
  assert.equal(hB.part, 'bumperR');
  assert.equal(hB.k, null);
  carHit(ctx, d, hB.k, 30, hB.p, [1, 0, 0], { part: hB.part });
  assert.ok(d.partDmg.bumperR > 0 && !d.zdmg, 'the bumper only');
});

test('the wheels are cast against the ground: it rolls up a kerb (pushed back and up as it meets it); a wall it does not climb', () => {
  const step = (hgt) => ({ ground: (x) => ({ y: x > 6 ? hgt : 0, mu: 1, road: true }) });
  const go = (hgt) => {
    const env = step(hgt);
    const c = ready();
    run(c, 1, env);
    let maxDec = 0, prevU = 0;
    for (let i = 0; i < 120 * 12 && c.x < 14; i++) {
      run(c, 1 / 120, env, { throttle: 0.35, brake: 0, steer: 0 });
      if (c.x > 3) maxDec = Math.max(maxDec, (prevU - c.u) * 120);
      prevU = c.u;
    }
    return { c, maxDec };
  };
  const kerb = go(0.15);
  assert.ok(kerb.c.x > 12, `over the kerb: x ${kerb.c.x.toFixed(1)}`);
  assert.ok(Math.abs(kerb.c.y - 0.15) < 0.05, `up on it: y ${kerb.c.y.toFixed(2)}`);
  assert.ok(kerb.maxDec > 1.5, `it felt it: a jolt of ${kerb.maxDec.toFixed(1)} m/s²`);
  const wall = go(0.6);
  assert.ok(wall.c.x < 6.2, `a 0.6 m step stops it: x ${wall.c.x.toFixed(2)}`);
  assert.ok(wall.c.md.w.every(Number.isFinite) && wall.c.md.zu.every((z) => z < 0.6), 'not through it, not on it');
});

test('its cost: a simulated second of the SUV (960 substeps, four corners, wheel casts) within its budget', () => {
  const env = { ground: (x, z) => ({ y: 0.02 * Math.sin(x * 0.7) * Math.cos(z * 0.5), mu: 1, road: true }) };
  const c = ready();
  run(c, 2, env, { throttle: 0.5, brake: 0, steer: 0.3 });
  // (the best of three: a loaded machine, the full suite in parallel, only ever slows it)
  let perS = Infinity;
  for (let k = 0; k < 3; k++) {
    const t0 = performance.now();
    run(c, 2, env, { throttle: 0.5, brake: 0, steer: 0.3 });
    perS = Math.min(perS, (performance.now() - t0) / 2);
  }
  // (~35 ms on a laptop; the budget leaves room for a loaded machine)
  assert.ok(perS < 150, `${perS.toFixed(1)} ms per simulated second`);
});

test('a showcase lap: a crew man at the wheel drives its waypoints round and round (no helicopter needed); on dry dirt it raises dust', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const sim = createSimulation({
    world: { size: [44, 4, 20], h: 0.25, ground: 'soil' },
    objects: [{ type: 'suv', params: { side: 'blue', crewMen: 1, lap: [[18, 0, 9], [18, 6, 7], [0, 6, 8], [0, 0, 8]] }, x: 10, z: 7 }],
    noFire: true,
  });
  const w = sim.world;
  let maxDust = 0;
  while (w.time < 40) {
    sim.step(sim.dt);
    // (the dust in the air over the lap: sim/groundDust.js, its cells holding any)
    maxDust = Math.max(maxDust, dustStats(w).cells);
  }
  const c = w.cars[0];
  assert.ok(c.seats[0].who, 'a driver in its seat');
  assert.ok(c.lap.i >= 5, `round the lap: waypoint ${c.lap.i}`);
  assert.ok(maxDust > 5, `dust: ${maxDust} cells of it aloft`);
});
