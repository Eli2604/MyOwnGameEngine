import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { newCar, stepCarList, boardCar } from '../src/sim/cars.js';
import { startEngine, pedals, splitShare } from '../src/sim/carPhysics.js';
import { surfaceProps, surfaceGrip, onTyres } from '../src/sim/groundContact.js';
import { roadIceAt } from '../src/sim/roadIce.js';
import { driveTo } from '../src/ai/carDriver.js';
import { roadCondition } from '../src/world/transport/routes/traffic.js';
import { MAT } from '../src/sim/materials.js';

/**
 * Cars and the ground, the weather and the slope (PLAN: "terrain impact on the wheels, snow and
 * ice making it slippery, uphill is tougher, the weather's impact on steering: high side winds"):
 * sim/groundContact.js (the surfaces, tyres), sim/roadIce.js (frost, black ice, glaze),
 * sim/carPhysics.js (split μ, the air on the body), sim/carWind.js, ai/carDriver.js roadSense,
 * world/transport/routes/traffic.js roadCondition.
 */

const DT = 1 / 30;
const VAN = { length: 5.4, width: 2.0, height: 2.4 };
/** An empty high-sided box van (a Luton). */
const BOX_VAN = { length: 6, width: 2.1, height: 3.0, mass: 2200 };
const TRUCK = { length: 7, width: 2.5, height: 3.4 };

/** A car on an open range (no world: ctx.ground), you at the wheel, held on the brake 1.5 s. */
function rangeCar(params, ctx) {
  const c = newCar(params, { x: 0, y: 0, z: 0 });
  c.player = true;
  startEngine(c);
  ctx.world ??= { time: 0 };
  run(c, ctx, 1.5, () => ({ throttle: 0, brake: 1, steer: 0 }));
  return c;
}
function run(c, ctx, T, fn, each = null) {
  for (let t = 0; t < T; t += DT) {
    if (ctx.world) ctx.world.time += DT;
    if (fn) c.input = fn(c, t);
    stepCarList([c], DT, ctx);
    each?.(c, t);
  }
}
/** Cruise at v (m/s) straight ahead: the throttle to hold it, the wheel straight. */
const cruise = (v) => (c) => ({ ...pedals(c, Math.max(0, Math.min(1, (v - c.u) * 0.5)), 0), steer: 0 });

/**
 * A road up a hill (concrete, voxels of 0.25 m: a terrace every ~2 m at 12 %, less than a car's
 * wheelbase, the cars' ground smoothing its steps into ramps): flat to x0, up at `grade` to x1, flat on top.
 */
function hill(grade, weather = {}, { x0 = 20, x1 = 150, len = 170 } = {}) {
  const top = grade * (x1 - x0);
  const sim = createSimulation({ world: { size: [len, Math.ceil(top + 6), 4], h: 0.25, ground: 'concrete' }, weather: { ambient: 10, windSpeed: 0, ...weather }, objects: [], noFire: true });
  const w = sim.world;
  for (let cx = 0; cx < w.nx; cx++) {
    const x = (cx + 0.5) * w.h;
    const k = Math.round((grade * Math.min(Math.max(0, x - x0), x1 - x0)) / w.h);
    for (let cz = 0; cz < w.nz; cz++) for (let y = 1; y <= k; y++) w.setVoxel(w.idx(cx, y, cz), MAT.concrete);
  }
  w.rebuildLists();
  w.updateDerived();
  return sim;
}
/** A car of the world at (x, z) heading +x on the brake, you at the wheel. */
function worldCar(sim, params = {}, x = 6, z = 2) {
  sim.step(0.25); // (the weather's first step: the road's ice, sim/roadIce.js)
  const c = newCar(params, { x, y: 0.5, z });
  c.player = true;
  startEngine(c);
  const ctx = { world: sim.world, sim };
  run(c, ctx, 1.5, () => ({ throttle: 0, brake: 1, steer: 0 }));
  return { c, ctx };
}

test('grip per surface: asphalt > cobbles > gravel > dirt > grass > sand > mud > slush > snow > frost? > ice; wet stone polishes; winter tyres and chains bite', () => {
  const mu = (k, s) => surfaceProps(k, s).muPeak;
  const order = [['asphalt'], ['cobbles'], ['soil'], ['gravel'], ['grass'], ['sand'], ['grass', { wet: 1 }], ['slush'], ['mud'], ['snow'], ['ice']];
  for (let i = 1; i < order.length; i++) assert.ok(mu(...order[i]) <= mu(...order[i - 1]), `${order[i - 1][0]} ${mu(...order[i - 1]).toFixed(2)} ≥ ${order[i][0]} ${mu(...order[i]).toFixed(2)}`);
  // wet: tarmac keeps 3/4, cobbles and tiles lose more
  assert.ok(mu('asphalt', { wet: 1 }) > 0.7 && mu('cobbles', { wet: 1 }) < 0.55 && mu('tiles', { wet: 1 }) < 0.4, 'wet stone and tiles are slick');
  // snow: fresh < packed; thawing it turns to slush, which planes at speed
  assert.ok(mu('snow', { rho: 120 }) < mu('snow', { rho: 450 }), 'packed snow grips a little better than powder');
  assert.equal(surfaceProps('snow', { rho: 300, wet: 0.8 }).label, 'slush');
  assert.ok(mu('slush', { speed: 25 }) < mu('slush', { speed: 5 }) * 0.6, 'slush planes at speed');
  assert.ok(mu('frost') < 0.35 && mu('frost') > mu('ice'), 'frost: between snow and ice');
  // tyres: winter tyres and chains on snow and ice, chains worse on a dry road
  const ice = surfaceProps('ice'), snow = surfaceProps('snow'), dry = surfaceProps('asphalt');
  assert.ok(onTyres(ice, 'winter').muPeak > ice.muPeak * 1.2 && onTyres(ice, 'chains').muPeak > 0.24, 'winter tyres / chains on ice');
  assert.ok(onTyres(snow, 'chains').muPeak > 0.35 && onTyres(snow, 'summer').muPeak < snow.muPeak, 'chains / summer tyres on snow');
  assert.ok(onTyres(dry, 'chains').muPeak < 0.85, 'chains on a dry road');
  // in the world: stone setts, brick, tiles, gravel, mud by their voxels
  for (const [m, k] of [['stone', 'cobbles'], ['brick', 'cobbles'], ['tiles', 'tiles'], ['concrete', 'asphalt'], ['quarrySand', 'gravel'], ['beachSand', 'sand'], ['mud', 'mud']]) {
    const sim = createSimulation({ world: { size: [10, 3, 6], h: 0.25, ground: m }, weather: { ambient: 15 }, objects: [], noFire: true });
    assert.equal(surfaceGrip(sim.world, 5, 3).surface, k, m);
  }
});

test('mixed surfaces: braking with the left wheels on ice and the right on tarmac it yaws to the right (and the other way round); one wheel on ice cannot drive the axle', () => {
  assert.equal(splitShare(-5000, 6000, 1, 1), 0, 'the same grip both sides: no yaw');
  assert.ok(splitShare(-5000, 6000, 0.1, 1) < -2000, 'left on ice: the right brakes harder');
  const brake = (left, right) => {
    const ctx = { ground: (x, z) => ({ y: 0, mu: z < 0 ? left : right, road: true }) };
    const c = rangeCar({}, ctx);
    c.mode = 'N';
    c.gear = 0;
    Object.assign(c, { vx: 20, u: 20 });
    run(c, ctx, 6, () => ({ throttle: 0, brake: 1, steer: 0 }));
    return c;
  };
  const even = brake(1, 1), leftIce = brake(0.1, 1), rightIce = brake(1, 0.1);
  assert.ok(Math.abs(even.yaw) < 0.02, `even: ${even.yaw.toFixed(3)}`);
  assert.ok(leftIce.yaw < -0.3, `left side on ice: it yawed right (${leftIce.yaw.toFixed(2)} rad)`);
  assert.ok(rightIce.yaw > 0.3, `right side on ice: it yawed left (${rightIce.yaw.toFixed(2)} rad)`);
  // pulling away with the rear (driven) wheels split: the slippery one holds it back
  const pull = (left, right) => {
    const ctx = { ground: (x, z) => ({ y: 0, mu: z < 0 ? left : right, road: true }) };
    const c = rangeCar({ esp: false }, ctx);
    run(c, ctx, 4, (c) => ({ ...pedals(c, 1, 0), steer: 0 }));
    return c.x;
  };
  const both = pull(1, 1), split = pull(0.1, 1);
  assert.ok(split < both * 0.5, `pulling away: ${split.toFixed(1)} m split, ${both.toFixed(1)} m on tarmac`);
});

test('snow and ice from the weather: snow falls and lies on the road (grip ~0.2), thaws to slush; a clear freezing night: frost, black ice on the bridge first; freezing rain glazes everything', () => {
  // snow falling on a road
  const S = createSimulation({ world: { size: [12, 4, 8], h: 0.25, ground: 'concrete' }, weather: { ambient: -3, rain: 6, windSpeed: 0, sunshine: 0.2, snowSpeed: 30 }, objects: [], noFire: true });
  assert.ok(surfaceGrip(S.world, 6, 4).surface === 'asphalt', 'a bare road at first');
  for (let t = 0; t < 30; t += 0.25) S.step(0.25);
  const g = surfaceGrip(S.world, 6, 4);
  assert.ok(g.surface === 'snow' && g.snow > 0.01 && g.mu < 0.26, `snow lying: ${g.surface}, ${(g.snow * 100).toFixed(1)} cm, μ ${g.mu.toFixed(2)}`);
  // a thaw: the air warms, it rains on it: slush
  Object.assign(S.weather, { ambient: 4, rain: 2, snowSpeed: 1 });
  for (let t = 0; t < 6; t += 0.25) S.step(0.25);
  const sl = surfaceGrip(S.world, 6, 4);
  assert.ok(sl.label === 'slush' && sl.mu > g.mu, `thawing: ${sl.label} μ ${sl.mu.toFixed(2)}`);

  // a clear, still night at +2.5 °C after a wet day: the road (the ground's warmth under it) stays
  // wet, the bridge's deck (air under it) freezes: black ice
  const night = (ambient, more = {}) => {
    const sim = createSimulation({ world: { size: [30, 6, 10], h: 0.2, ground: 'concrete' }, weather: { ambient, humidity: 0.92, windSpeed: 1, sunshine: 1, rain: 0, time: 5, season: 'winter', roadWet: 0.2, ...more }, objects: [], noFire: true });
    const w = sim.world;
    for (let x = 100; x < 150; x++) for (let z = 0; z < w.nz; z++) for (let y = 1; y <= 10; y++) w.setVoxel(w.idx(x, y, z), y === 10 || ((x === 100 || x === 149) && z % 10 < 2) ? MAT.concrete : 0); // (the deck on piers)
    w.rebuildLists();
    w.updateDerived();
    for (let t = 0; t < 3; t += 0.1) sim.step(0.1);
    return sim;
  };
  const N = night(2.5);
  const road = roadIceAt(N.world, 5, 5), deck = roadIceAt(N.world, 25, 5);
  assert.ok(deck.bridge && !road.bridge, 'the deck is a bridge');
  assert.ok(deck.T < road.T - 1, `the deck colder: ${deck.T.toFixed(1)} °C, the road ${road.T.toFixed(1)} °C`);
  const gr = surfaceGrip(N.world, 5, 5), gb = surfaceGrip(N.world, 25, 5, { y: 5 });
  assert.ok(gr.surface === 'asphalt' && gr.wet > 0.5 && gr.mu > 0.6, `the road wet: ${gr.surface} μ ${gr.mu.toFixed(2)}`);
  assert.ok(gb.surface === 'ice' && gb.mu <= 0.12, `the bridge iced: ${gb.label} μ ${gb.mu.toFixed(2)}`);
  // colder: both frozen (frost on them too: the night's)
  const C = night(0);
  const gc = surfaceGrip(C.world, 5, 5);
  assert.ok(gc.surface === 'ice' && gc.mu <= 0.12, `at 0 °C the road too: ${gc.label}`);
  assert.ok(roadIceAt(C.world, 5, 5).frost > 0.02, 'hoar frost');
  // a dry clear night, no water: frost only (μ ~0.3)
  const F = night(0, { roadWet: 0 });
  const gf = surfaceGrip(F.world, 5, 5);
  assert.ok(gf.surface === 'frost' && gf.mu > 0.2 && gf.mu < 0.4, `frost: ${gf.surface} μ ${gf.mu.toFixed(2)}`);

  // freezing rain: rain falling at −2 °C freezes on the road and the grass alike
  const R = createSimulation({ world: { size: [20, 4, 8], h: 0.25, ground: 'concrete' }, weather: { ambient: -2, rain: 4, freezingRain: true, windSpeed: 0, sunshine: 0, iceSpeed: 20 }, objects: [], noFire: true });
  for (let x = 40; x < 80; x++) for (let z = 0; z < R.world.nz; z++) R.world.setVoxel(R.world.idx(x, 1, z), MAT.grass);
  R.world.rebuildLists();
  R.world.updateDerived();
  assert.ok(!R.world.snow || surfaceGrip(R.world, 5, 4).surface !== 'snow', 'it falls as rain, not snow');
  for (let t = 0; t < 10; t += 0.25) R.step(0.25);
  const ga = surfaceGrip(R.world, 5, 4), gg = surfaceGrip(R.world, 15, 4);
  assert.ok(ga.surface === 'ice' && ga.label === 'glaze ice' && ga.mu < 0.12, `the road glazed: ${ga.label} μ ${ga.mu.toFixed(2)}`);
  assert.ok(gg.surface === 'ice' && gg.mu < 0.12, `the grass glazed: ${gg.label} μ ${gg.mu.toFixed(2)} (${gg.material})`);
});

test('uphill: a car slows on the climb and its automatic changes down; a loaded truck crawls up in a low gear; on an icy hill the wheels spin, it does not get up and slides back; with chains it climbs', () => {
  // full throttle at the hill (its foot at x 20; the grade to x 150): its speed and gear as it passes x 100
  const climb = (grade, params, load = 0, T = 22, weather = {}, v0 = 0) => {
    const sim = hill(grade, weather);
    const { c, ctx } = worldCar(sim, params);
    c.load = load;
    if (v0) Object.assign(c, { vx: v0, u: v0 }); // (a run at it)
    let downs = 0, xMax = 0, spin = 0, back = 0, v100 = null, g100 = null, grade100 = null, gs = 0, gn = 0;
    let gPrev = c.gear;
    run(c, ctx, T, (c) => (c.x > 140 ? { throttle: 0, brake: 1, steer: 0 } : { ...pedals(c, 1, 0), steer: 0 }), (c, t) => {
      if (c.gear < gPrev && c.x > 25 && c.x < 100) downs++;
      gPrev = c.gear;
      xMax = Math.max(xMax, c.x);
      // (the grade it feels, over the voxels' terraces: the mean of x 60..100)
      if (c.x > 60 && c.x < 100) (gs += c.ground?.grade ?? 0), gn++;
      if (v100 == null && c.x > 100) [v100, g100, grade100] = [c.u, c.gear, gs / Math.max(1, gn)];
      spin = Math.max(spin, c.ground?.spin ?? 0);
      back = Math.min(back, c.u);
    });
    return { c, downs, xMax, spin, back, v100, g100, grade100 };
  };
  const flat = climb(0, {}, 0, 14), up = climb(0.12, {}, 0, 14);
  assert.ok(up.v100 < flat.v100 - 2.5, `a car at x 100: ${up.v100.toFixed(1)} m/s up a 12 % grade, ${flat.v100.toFixed(1)} on the flat`);
  assert.ok(up.grade100 > 0.08, `it feels the grade (${up.grade100.toFixed(2)})`);
  // a truck with 20 t on, at the hill at 54 km/h: on the flat it keeps going; up the grade it slows to a crawl, down the gears
  const tf = climb(0, TRUCK, 20000, 14, {}, 15), tu = climb(0.12, TRUCK, 20000, 22, {}, 15);
  assert.ok(tu.v100 < 12 && tu.v100 < tf.v100 * 0.7, `a loaded truck at x 100: ${tu.v100.toFixed(1)} m/s up the grade, ${tf.v100.toFixed(1)} on the flat`);
  assert.ok(tu.g100 <= 3 && tu.downs >= 1, `down the gears: in ${tu.g100} (changed down ${tu.downs}×)`);
  // the hill under black ice (a wet road frozen at −5 °C): μ 0.1 < the 12 % grade: not even a 4×4 gets up it
  const icy = { ambient: -5, roadWet: 0.5, sunshine: 0.2, time: 3 };
  const ice = climb(0.12, { drivetrain: 'awd' }, 0, 16, icy, 7);
  assert.ok(ice.c.ground.surface === 'ice', `on ${ice.c.ground.label}`);
  assert.ok(ice.xMax < 70, `on the icy hill its run at it took it no further than x ${ice.xMax.toFixed(0)} (the foot at 20, the top at 150)`);
  assert.ok(ice.spin > 3, `the wheels spun (${ice.spin.toFixed(1)} m/s)`);
  assert.ok(ice.back < -0.5 && ice.c.x < ice.xMax - 2, `it slid back: ${ice.back.toFixed(1)} m/s, to x ${ice.c.x.toFixed(0)} from ${ice.xMax.toFixed(0)}`);
  const chains = climb(0.12, { drivetrain: 'awd', tyres: 'chains' }, 0, 16, icy, 7);
  assert.ok(chains.xMax > 140, `the same 4×4 on snow chains climbs it: to x ${chains.xMax.toFixed(0)} (the top at 150; without: ${ice.xMax.toFixed(0)})`);
});

test('downhill braking on ice takes far longer than on the flat (and on a dry road it hardly matters)', () => {
  // the hill driven down: on it (x 140, heading −x) at 10 m/s, brake hard on the 6 % grade
  const stop = (grade, weather) => {
    const sim = hill(grade, weather);
    const top = grade * 120;
    sim.step(0.25);
    const c = newCar({}, { x: 140, y: top + 0.5, z: 2, yaw: Math.PI });
    c.player = true;
    startEngine(c);
    const ctx = { world: sim.world, sim };
    run(c, ctx, 1.5, () => ({ throttle: 0, brake: 1, steer: 0 }));
    c.mode = 'N';
    c.gear = 0;
    Object.assign(c, { vx: -10, vz: 0 });
    const x0 = c.x;
    let t1 = 0;
    run(c, ctx, 25, () => ({ throttle: 0, brake: 1, steer: 0 }), (c, t) => {
      if (!t1 && Math.hypot(c.vx, c.vz) < 0.2) t1 = t;
    });
    return { d: x0 - c.x, t1, c };
  };
  const icy = { ambient: -5, roadWet: 0.5, sunshine: 0.2, time: 3 };
  const flatIce = stop(0, icy), downIce = stop(0.06, icy);
  assert.equal(downIce.c.ground.surface, 'ice');
  assert.ok(downIce.d > flatIce.d * 1.8, `on ice: ${downIce.d.toFixed(1)} m down the 6 % grade, ${flatIce.d.toFixed(1)} m on the flat`);
  const flatDry = stop(0, {}), downDry = stop(0.06, {});
  assert.ok(downDry.d < flatDry.d * 1.3 && downDry.d < 12, `dry: ${downDry.d.toFixed(1)} m down, ${flatDry.d.toFixed(1)} flat`);
});

test('a side wind: a van at 72 km/h is pushed sideways by a 25 m/s crosswind (on ice off the road); an empty box van is blown over by a gale’s gust; head and tail winds change the drag', () => {
  const drift = (params, wind, mu = 1, T = 5) => {
    const ctx = { ground: () => ({ y: 0, mu, road: true }), wind: (c, t) => (t > 1.6 ? wind : [0, 0]) };
    const c = rangeCar(params, ctx);
    Object.assign(c, { vx: 20, u: 20 });
    let roll = 0;
    run(c, ctx, T, cruise(20), (c) => (roll = Math.max(roll, Math.abs(c.roll))));
    return { c, z: c.z, roll };
  };
  const calm = drift(VAN, [0, 0]), gust = drift(VAN, [0, 25]), icy = drift(VAN, [0, 25], 0.1), carIcy = drift({}, [0, 25], 0.1);
  assert.ok(Math.abs(calm.z) < 0.05, 'calm: straight on');
  assert.ok(gust.z > 1, `the van pushed ${gust.z.toFixed(2)} m sideways (downwind) in 5 s on a dry road, the wheel held straight`);
  assert.ok(gust.c.wind.side > 3000 && gust.c.wind.cross > 20, `side force ${gust.c.wind.side.toFixed(0)} N, crosswind ${gust.c.wind.cross.toFixed(0)} m/s`);
  assert.ok(icy.z > 6, `on ice: ${icy.z.toFixed(1)} m: off a 7 m road`);
  assert.ok(carIcy.c.wind.side < icy.c.wind.side * 0.5, 'a car has less side for it than a van');
  // an empty box van: a 30 m/s gust tips it; a 20 m/s one does not
  const g20 = drift(BOX_VAN, [0, 20], 1, 4), g30 = drift(BOX_VAN, [0, 30], 1, 4);
  assert.ok(!g20.c.upturned && g20.roll < 0.3, `20 m/s: it leans (${g20.roll.toFixed(2)} rad) but stays up`);
  assert.ok(g30.c.upturned || g30.roll > 1.2, `30 m/s: blown over (roll ${g30.roll.toFixed(2)} rad)`);
  // head wind vs tail wind: the same throttle, a different speed
  const coast = (wind) => {
    const ctx = { ground: () => ({ y: 0, mu: 1, road: true }), wind };
    const c = rangeCar({}, ctx);
    run(c, ctx, 25, (c) => ({ ...pedals(c, 0.5, 0), steer: 0 }));
    return c.u;
  };
  const head = coast([-15, 0]), tail = coast([15, 0]), still = coast([0, 0]);
  assert.ok(head < still - 1 && tail > still + 1, `half throttle: ${head.toFixed(1)} m/s into a head wind, ${still.toFixed(1)} still, ${tail.toFixed(1)} with a tail wind`);
});

test('the driver holds his line in a gust (the wheel into it); the weather’s wind with its gusts reaches the car', () => {
  const lane = (wind, player) => {
    const ctx = { ground: () => ({ y: 0, mu: 1, road: true }), wind: (c, t) => (t > 5 ? wind : [0, 0]), world: { time: 0 } };
    const c = newCar(VAN, { x: 0, y: 0, z: 0 });
    boardCar(c, { id: 'driver', mass: 80 }, 0);
    startEngine(c);
    driveTo(c, [800, 0, 0], { speed: 20 });
    if (player) c.player = true;
    let zMax = 0, ff = 0;
    run(c, ctx, 14, player ? cruise(20) : null, (c, t) => {
      if (t > 5) zMax = Math.max(zMax, Math.abs(c.z));
      ff = Math.max(ff, c.drive?.ff ?? 0);
    });
    return { zMax, ff, c };
  };
  const held = lane([0, 22], false), loose = lane([0, 22], true);
  assert.ok(held.zMax < 0.8, `the AI kept to its line within ${held.zMax.toFixed(2)} m`);
  assert.ok(loose.zMax > held.zMax * 3, `the wheel left straight: ${loose.zMax.toFixed(2)} m off`);
  assert.ok(held.ff > 0, 'it held the wheel into the wind (left: the wind from the left)');
  // the weather's wind: a car in the open feels it at its side's height, with gusts of its own
  const sim = createSimulation({ world: { size: [40, 6, 10], h: 0.25, ground: 'concrete' }, weather: { ambient: 10, windSpeed: 18, windDir: 90 }, objects: [], noFire: true });
  const { c, ctx } = worldCar(sim, {}, 5, 5);
  const seen = [];
  run(c, ctx, 8, cruise(10), (c) => seen.push(c.wind.cross));
  const lo = Math.min(...seen.slice(30)), hi = Math.max(...seen.slice(30));
  assert.ok(lo > 8 && hi < 26 && hi - lo > 1.5, `the crosswind it met: ${lo.toFixed(1)}..${hi.toFixed(1)} m/s (gusting)`);
});

test('the AI slows for ice and snow (it sees them), not for black ice until it slides; in a strong side wind a high-sided van slows', () => {
  const top = (mu, params = {}, wind = null) => {
    const ctx = { ground: () => ({ y: 0, mu, road: true }), wind, world: { time: 0 } };
    const c = newCar(params, { x: 0, y: 0, z: 0 });
    boardCar(c, { id: 'driver', mass: 80 }, 0);
    startEngine(c);
    driveTo(c, [800, 0, 0], { speed: 22 });
    let v = 0;
    run(c, ctx, 25, null, (c) => (v = Math.max(v, c.u)));
    return { v, c };
  };
  const dry = top(1), ice = top(0.1), snow = top(0.22);
  assert.ok(ice.v < 10 && ice.v < dry.v * 0.5, `top speed on ice ${ice.v.toFixed(1)} m/s, dry ${dry.v.toFixed(1)}`);
  assert.ok(snow.v < 14 && snow.v > ice.v, `on snow ${snow.v.toFixed(1)} m/s`);
  const gale = top(1, BOX_VAN, [0, 24]);
  assert.ok(gale.v < dry.v - 4, `an empty box van in a 24 m/s side wind: ${gale.v.toFixed(1)} m/s`);
  // black ice on a stretch of road (x 80..190): the driver does not see it; he comes onto it at his
  // speed and brakes for his stop (x 140) as on a road: the wheels lock, it slides on past it
  const stopAt = (iced) => {
    const sim = createSimulation({ world: { size: [200, 4, 10], h: 0.5, ground: 'concrete' }, weather: { ambient: -3, humidity: 0.6, windSpeed: 0, sunshine: 1, time: 6.5 }, objects: [], noFire: true });
    sim.step(0.25);
    const R = sim.world.roadIce;
    if (iced) for (let cx = 160; cx < 380; cx++) for (let cz = 0; cz < sim.world.nz; cz++) R.ice[cx + sim.world.nx * cz] = 0.4;
    const c = newCar({}, { x: 5, y: 0.5, z: 5 });
    boardCar(c, { id: 'driver', mass: 80 }, 0);
    startEngine(c);
    driveTo(c, [140, 0, 5], { speed: 18 });
    const ctx = { world: sim.world, sim };
    let vIn = 0, saw = null, felt = false;
    run(c, ctx, 30, null, (c) => {
      if (c.x > 78 && c.x < 82) vIn = Math.max(vIn, c.u);
      if (c.ground?.blackIce && saw == null) saw = c.drive.road?.mu;
      if (c.drive.road?.felt) felt = true;
    });
    return { c, vIn, saw, felt };
  };
  const road = stopAt(false), bi = stopAt(true);
  assert.ok(Math.abs(road.c.x - 140) < 4, `on the dry road he stops at his stop (x ${road.c.x.toFixed(1)})`);
  assert.ok(bi.vIn > 14, `onto the black ice at ${bi.vIn.toFixed(1)} m/s (unseen)`);
  assert.ok(bi.saw >= 0.7, `he took it for a road (μ ${bi.saw})`);
  assert.ok(bi.felt, 'he felt it go');
  assert.ok(bi.c.x > 150, `it slid on past his stop: to x ${bi.c.x.toFixed(1)}`);
});

test('the city traffic in snow and ice: slower, longer gaps, gentler (roadCondition)', () => {
  const mk = (weather) => {
    const sim = createSimulation({ world: { size: [30, 4, 30], h: 0.25, ground: 'concrete' }, weather: { windSpeed: 0, sunshine: 0.3, ...weather }, objects: [], noFire: true });
    // a street of the city's graph (src/world/gen/city/streets.js): one edge along x at z 15, a lane each way
    sim.step(0.25);
    const S = { y: 0.25, nodes: [{ x: 0, z: 15 }, { x: 30, z: 15 }], edges: [{ a: 0, b: 1, ux: 1, uz: 0, trimA: 2, trimB: 2, perDir: 1, laneW: 3.5, laneLen: 26 }] };
    return roadCondition({ sim, S }, 0);
  };
  const dry = mk({ ambient: 12 }), snowy = mk({ ambient: -4, snowCover: 0.12 }), icy = mk({ ambient: -5, roadWet: 0.5, time: 3 });
  assert.ok(dry.vf === 1 && dry.T === 1.3, `dry: the road's speed, 1.3 s gaps (${JSON.stringify(dry)})`);
  assert.ok(snowy.mu < 0.3 && snowy.vf < 0.7 && snowy.T > 2 && snowy.b < 1.2, `snow: μ ${snowy.mu.toFixed(2)}, × ${snowy.vf.toFixed(2)} the speed, ${snowy.T.toFixed(1)} s gaps`);
  assert.ok(icy.vf <= snowy.vf + 0.05 && icy.T >= 2, `black ice: × ${icy.vf.toFixed(2)}, ${icy.T.toFixed(1)} s`);
});
