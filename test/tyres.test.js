import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCar, stepCarList } from '../src/sim/cars.js';
import { startEngine, pedals, setMode } from '../src/sim/carPhysics.js';
import { suvSpec, makeSuv, stepSuv } from '../src/sim/suvDynamics.js';
import { TYRE, tyresOf, tyreOf, holeTyre, mendTyre, stepTyres, tyreShot, tyreDriver, tyreReport, tyreDraw, wheelSpots, TYRE_OK } from '../src/sim/tyres.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { SCENARIOS, cloneScene } from '../src/scenarios.js';
import { TIER_SECTIONS, QUALITY_LEVELS } from '../src/render/quality.js';
import { deriveWeather } from '../src/sim/weather.js';

/*
 * Tyres (PLAN3 EU, sim/tyres.js): a tyre's air out through a hole by its size (a round, a spike, a
 * shard, a nail, a blowout), what its pressure does to the vehicle through each one's dynamics (the
 * pull to the flat side, the drag, the rim, the grip), the hits through the shared paths (a round's
 * ray, the cars' hit zones, a spike strip, the lying glass), the heat's blowout, an AI driver's
 * reaction, and the showcase (suvTrack's tyre test road).
 */
const DT = 1 / 30;
const FLAT = { ground: () => ({ y: 0, mu: 1, road: true }) };

/** Seconds for tyre i of c to go flat (none in T s: Infinity), stepping only its tyres. */
function timeToFlat(c, i, T = 3600, dt = 0.05) {
  const w = c.world ?? { time: 0, events: [] };
  for (let t = 0; t < T; t += dt) {
    stepTyres(w, [c], dt);
    if (c.tyre[i].flat) return t;
  }
  return Infinity;
}
const car = (params = {}) => {
  const c = newCar(params, { x: 0, y: 0, z: 0 });
  c.world = { time: 0, events: [] };
  return c;
};

test('the air out by the hole: a round in seconds, a spike strip in 10-30 s, glass by its size, a nail in minutes; a blowout at once; a bicycle sooner', () => {
  const t = (cause, o = {}, params = {}) => {
    const c = car(params);
    holeTyre(c, 1, cause, o);
    return timeToFlat(c, 1);
  };
  const bullet = t('bullet'), spike = t('spike'), spike2 = t('spike', { n: 2 }), nail = t('nail');
  const shardS = t('shard', { size: 0.03 }), shardL = t('shard', { size: 0.2 });
  assert.ok(bullet > 1.5 && bullet < 8, `a round: ${bullet.toFixed(1)} s`);
  assert.ok(spike > 10 && spike < 40 && spike2 < spike * 0.65, `a spike: ${spike.toFixed(1)} s, two ${spike2.toFixed(1)} s`);
  assert.ok(nail > 300, `a nail: ${nail.toFixed(0)} s`);
  assert.ok(shardL < shardS / 5 && shardL > 3, `glass: a big cut ${shardL.toFixed(1)} s, a small one ${shardS.toFixed(0)} s`);
  const c = car();
  holeTyre(c, 0, 'blowout');
  assert.equal(c.tyre[0].P, 0);
  assert.ok(c.world.events.some((e) => e.type === 'tyreBlowout'));
  // a bicycle's thin tube: a spike has it down in a few seconds
  const bike = { spec: { dyn: 'bike', bicycle: true, wb: 1.05, wheelR: 0.34, mass: 13 }, world: { time: 0, events: [] } };
  holeTyre(bike, 0, 'spike');
  const tb = timeToFlat(bike, 0);
  assert.ok(tb < spike / 3, `a bicycle's: ${tb.toFixed(1)} s`);
  // mended at the pit
  mendTyre(c);
  assert.ok(c.tyre.every((T) => T.f === 1 && !T.flat && T.holes === 0));
});

test('what its pressure does: softer (lower, more squashed), less grip and cornering stiffness, more drag; flat on its rim', () => {
  const c = car();
  const T = tyresOf(c)[0];
  stepTyres(c.world, [c], 0.01);
  const good = { ...T };
  T.P = 0.5 * T.P0;
  stepTyres(c.world, [c], 0.01);
  const soft = { ...T };
  T.P = 0;
  stepTyres(c.world, [c], 0.01);
  const flat = { ...T };
  assert.ok(good.f === 1 && good.mu === 1 && good.ca === 1 && good.dcrr === 0 && !good.rim);
  assert.ok(soft.defl > good.defl * 1.5 && soft.drop > 0.005 && soft.ca < 1 && soft.mu < 1 && soft.dcrr > 0, JSON.stringify({ d: soft.defl, drop: soft.drop, ca: soft.ca, mu: soft.mu }));
  assert.ok(flat.rim && flat.flat && flat.mu < 0.4 && flat.dcrr > 0.2 && flat.drop > 0.06, JSON.stringify({ mu: flat.mu, dcrr: flat.dcrr, drop: flat.drop }));
  assert.equal(tyreOf({ flats: [true] }, 0).flat, true, 'the old flag read as flat');
  assert.equal(tyreOf({}, 0), TYRE_OK);
});

/** A car rolling straight at v, nobody steering (you, hands off), its tyre i let down to f; its drift across after T s. */
function rollOn(i, f, { v = 14, T = 5, params = {} } = {}) {
  const c = newCar(params, { x: 0, y: 0, z: 0 });
  c.player = true;
  startEngine(c);
  const ctx = { ...FLAT, world: { time: 0, events: [] } };
  c.world = ctx.world;
  if (i != null) {
    tyresOf(c)[i].P = f * c.tyre[i].P0;
  }
  // up to speed on good tyres' straight line, then hands off
  c.vx = v;
  c.u = v;
  c.omega = c.omegaF = c.omegaR = v / c.spec.wheelR;
  for (let t = 0; t < T; t += DT) {
    ctx.world.time += DT;
    if (c.tyre) stepTyres(ctx.world, [c], DT);
    c.input = { ...pedals(c, Math.max(0, Math.min(1, (v - c.u) * 0.5)), 0), steer: 0 };
    stepCarList([c], DT, ctx);
  }
  return c;
}

test('a car on a flat tyre pulls to that side and drags; the rim on the road throws sparks', () => {
  const ok = rollOn(null, 1), fr = rollOn(1, 0), fl = rollOn(0, 0), rr = rollOn(3, 0);
  assert.ok(Math.abs(ok.z) < 0.3, `straight on four good tyres (z ${ok.z.toFixed(2)})`);
  assert.ok(fr.z > 0.8, `front right flat: to the right (z ${fr.z.toFixed(2)})`);
  assert.ok(fl.z < -0.8, `front left flat: to the left (z ${fl.z.toFixed(2)})`);
  assert.ok(rr.z > 0.2, `rear right: to the right, less (z ${rr.z.toFixed(2)})`);
  assert.ok(fr.tyre[1].rim && fr.tyre[1].sparks > 0, 'on its rim, sparks on the road');
  // the drag: coasting from 14 m/s, the flat one slows sooner
  const coast = (i) => {
    const c = newCar({}, { x: 0, y: 0, z: 0 });
    c.player = true;
    startEngine(c);
    const ctx = { ...FLAT, world: { time: 0, events: [] } };
    c.world = ctx.world;
    if (i != null) tyresOf(c)[i].P = 0;
    c.vx = c.u = 14;
    c.omega = c.omegaF = c.omegaR = 14 / c.spec.wheelR;
    for (let t = 0; t < 4; t += DT) {
      if (c.tyre) stepTyres(ctx.world, [c], DT);
      c.input = { throttle: 0, brake: 0, steer: 0 };
      stepCarList([c], DT, ctx);
    }
    return Math.hypot(c.vx, c.vz);
  };
  const vOk = coast(null), vFlat = coast(1);
  assert.ok(vFlat < vOk - 1.5, `coasting 4 s: ${vOk.toFixed(1)} on good tyres, ${vFlat.toFixed(1)} on a flat`);
});

test('the SUV per wheel: a round into a tyre (its own parts), flat in seconds: lower, pulling to that side', async () => {
  const { carRayHit, carHit } = await import('../src/sim/ordnance.js');
  const c = makeSuv(suvSpec(), {});
  Object.assign(c, { label: 'Luxury SUV', seats: [], world: { time: 0, events: [] } });
  const h = carRayHit(c, [1.45, 0.3, -5], [0, 0, 1], 20);
  carHit({ world: c.world, rand: () => 0.5 }, c, h.k, 18, h.p, [0, 0, 1], { part: h.part });
  assert.ok(c.tyre[0].holes > 0 && c.world.events.some((e) => e.type === 'tyreHoled' && e.corner === 0), 'holed');
  const t = timeToFlat(c, 0);
  assert.ok(t > 1 && t < 10, `flat in ${t.toFixed(1)} s`);
  assert.equal(c.flats[0], true, 'its flag follows');
  assert.ok(c.world.events.some((e) => e.type === 'tyreFlat' && e.corner === 0));
  // the old flag cleared from outside: mended
  c.flats[0] = false;
  stepTyres(c.world, [c], 0.05);
  assert.equal(c.tyre[0].f, 1);
});

test('the cars\' hit zones: a round in the tyres zone holes the tyre (no more an input pull); a heavy one bursts it', async () => {
  const { vehiclePartHit } = await import('../src/sim/vehicleParts.js');
  const c = { spec: { L: 4.2, W: 1.8 }, input: { steer: 0, throttle: 1 }, u: 12 };
  vehiclePartHit(c, 'wheel1', 0.6);
  assert.ok(c.tyre[1].holes > 0 && c.wreck.pull === 0, 'holed, the pull left to the dynamics');
  vehiclePartHit(c, 'wheel2', 0.3, { heavy: true });
  assert.ok(c.tyre[2].blown && c.tyre[2].P === 0, 'burst');
});

test('a round along its ray: the tyre it meets (the shared shot, sim/wounds.js shoot)', async () => {
  const sim = createSimulation({ world: { size: [24, 4, 12], h: 0.25, ground: 'concrete' }, weather: { windSpeed: 0 }, objects: [{ type: 'car', params: {}, x: 10, z: 6 }], noFire: true });
  sim.step(sim.dt);
  const w = sim.world;
  const c = w.cars[0];
  // its front right wheel (x forward = +x at yaw 0, right = +z), from the side at its hub's height
  const q = wheelSpots(c)[1];
  const at = [c.x + q[0], c.y + q[1], c.z + q[2]];
  const hit = tyreShot(w, [at[0], at[1], at[2] + 6], [0, 0, -1], 20);
  assert.ok(hit && hit.c === c && hit.i === 1, `the front right tyre (${hit?.i})`);
  const { shoot } = await import('../src/sim/wounds.js');
  const r = shoot(sim, [at[0], at[1] + 0.05, at[2] + 6], [0, 0, -1], { weapon: 'rifle', range: 20 });
  assert.equal(r.tyre, 1, 'the round stops in the tyre');
  assert.ok(c.tyre[1].holes > 0 && c.tyre[1].causes.includes('bullet'));
});

test('a spike strip under the right wheels (the showcase road): holed as it rolls over, flat within half a minute; the glass cuts by chance; the AI limps to the pit, new tyres there', () => {
  const sim = createSimulation(cloneScene(SCENARIOS.suvTrack));
  const w = sim.world;
  const D = deriveWeather(sim.weather);
  sim.motionStep(1 / 60, D);
  assert.equal(w.tyreHazards?.length, 1, 'the spike strip');
  assert.ok(w.shards?.filter((q) => q.rest).length > 100, 'the broken glass lying');
  const c = w.cars.find((q) => q.lap && q.spec.dyn !== 'multibody');
  let holed = null, flat = null, limp = false;
  for (let k = 0; k < 60 * 30 && !(flat && limp); k++) {
    sim.motionStep(1 / 60, D);
    w.time += 1 / 60;
    for (const e of w.events.splice(0)) {
      if (e.type === 'tyreHoled' && e.name.startsWith('car') && !holed) holed = e;
      if (e.type === 'tyreFlat' && e.name.startsWith('car') && !flat) flat = { ...e, t: w.time };
    }
    if (c.tyreAlarm?.mode === 'limp' && Math.abs(c.u) <= TYRE.limpV + 0.5) limp = true;
  }
  assert.ok(holed && holed.cause === 'spike' && holed.corner % 2 === 1, `a right tyre holed by a spike (${JSON.stringify(holed)})`);
  assert.ok(flat && flat.t < 30, `flat at ${flat?.t?.toFixed(1)} s`);
  assert.ok(c.tyre[0].f === 1 && c.tyre[2].f === 1, 'the left ones good');
  assert.ok(limp, 'he limps on');
  mendTyre(c);
  assert.ok(c.tyre.every((T) => T.f === 1));
});

test('run soft at speed it heats and blows out; at a gentle speed it does not', () => {
  const run = (v) => {
    const c = car();
    const T = tyresOf(c)[0];
    T.P = 0.35 * T.P0;
    c.vx = v;
    c.u = v;
    for (let t = 0; t < 90; t += 0.1) {
      T.P = 0.35 * T.P0; // (held there: a slow leak's)
      stepTyres(c.world, [c], 0.1);
      if (T.blown) return t;
    }
    return Infinity;
  };
  const fast = run(36), slow = run(12);
  assert.ok(fast < 60, `at 130 km/h it blows in ${fast.toFixed(0)} s`);
  assert.equal(slow, Infinity, 'at 43 km/h it holds');
});

test('an AI driver on a drive (not a lap) pulls over and stops on a flat, his drive given up', () => {
  const c = car();
  c.drive = { done: false, log: [] };
  tyresOf(c)[1].P = 0;
  stepTyres(c.world, [c], 0.05);
  c.u = 10;
  c.input = { throttle: 1, brake: 0, steer: 0 };
  let r = null;
  for (let t = 0; t < 1; t += 0.1) r = tyreDriver(c, 0.1);
  assert.equal(r, 'pullOver');
  assert.ok(c.input.throttle === 0 && c.input.brake > 0.2);
  c.u = 0.1;
  r = tyreDriver(c, 0.1);
  assert.equal(r, 'stopped');
  assert.ok(c.drive.done && c.drive.failed);
});

test('a bike on a flat: less grip in the turn, more drag; the frame lower at that end', async () => {
  const { bikeSpec, makeBike, stepBike } = await import('../src/sim/bikeDynamics.js');
  const go = (flat) => {
    const c = makeBike(bikeSpec('motorcycle'), {});
    c.world = { time: 0, events: [] };
    c.seats = [{ role: 'driver', at: [0, 0.9, 0], drive: true, who: { name: 'rider', player: false } }];
    c.running = true;
    c.u = 12;
    c.bk.stand = false;
    if (flat) tyresOf(c)[1].P = 0;
    for (let t = 0; t < 3; t += 1 / 60) {
      if (c.tyre) stepTyres(c.world, [c], 1 / 60);
      c.input = { throttle: 0, brake: 0, steer: 0 };
      stepBike(c, 1 / 60, FLAT);
    }
    return c;
  };
  const ok = go(false), fl = go(true);
  assert.ok(fl.u < ok.u - 1, `coasting 3 s: ${ok.u.toFixed(1)} and on a flat rear ${fl.u.toFixed(1)}`);
  assert.ok(fl.tyre[1].drop > 0.03 && fl.tyre[1].rim, 'its rim down on the road');
});

test('drawn: squashed by its load close up (more as it goes soft); the tiers\' table', () => {
  const c = car();
  const good = tyreDraw(c, 0);
  assert.ok(good.defl > 0.005 && good.defl < 0.04 && good.lowerBy > 0, JSON.stringify(good));
  tyresOf(c)[0].P = 0;
  stepTyres(c.world, [c], 0.01);
  const flat = tyreDraw(c, 0);
  assert.ok(flat.sink > 0.08 && flat.rim, JSON.stringify(flat));
  const S = makeSuv(suvSpec(), {});
  assert.ok(tyreDraw(S, 0).sink > 0.005, 'the SUV sunk by all it is squashed (its hub drawn at its height)');
  for (const L of QUALITY_LEVELS) assert.ok(TIER_SECTIONS.tyres[L] && 'near' in TIER_SECTIONS.tyres[L] && 'sparks' in TIER_SECTIONS.tyres[L], L);
  assert.ok(TIER_SECTIONS.tyres.ultra.near > TIER_SECTIONS.tyres.low.near);
  void tyreReport;
  void stepSuv;
  void setMode;
});
