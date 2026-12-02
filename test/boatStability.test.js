import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBody, stability, waterAboard, updateMass, stepBody, placeAt, equilibrium, toWorld, RHO_SEA } from '../src/sim/buoyancy.js';
import { placeRowBoat } from '../src/models/rowBoat.js';
import { launchBoat, stepBoat, boardSeat } from '../src/sim/boats.js';
import { seaWaves } from '../src/sim/waveSpray.js';
import { hullSprayBoat } from '../src/sim/hullSpray.js';

/*
 * An open boat's stability with water in it (sim/buoyancy.js): the hull's righting arm from its
 * real shape at a few layers of cells, the water aboard's free surface (static: ρ·i_fs / Δ; and
 * sloshing after its place), buoyancy tanks where a launch has them, the water running out over a
 * low gunwale as well as in, the damping on the hull's motion through the water (not through still
 * space). A 6 m open launch (two aboard, wooden) in the weather's seas, lying ahull beam on unless
 * said, the wind on its topsides.
 */

const DT = 0.05;
const LAUNCH = { length: 6, beam: 2.1, depth: 1.0 };
const deg = (r) => (r * 180) / Math.PI;
const whitecap = (U) => {
  const x = Math.max(0, Math.min(1, (U - 9) / 13));
  return 0.7 * x * x * (3 - 2 * x);
};

/** The launch on the sea of `wind` m/s for s seconds from the waves' time t0: → { f, capsized (s, or null), rollMax (°), water }. */
function ride({ wind, windDir = 90, s = 60, t0 = 0, water = 0, feed = 0, spray = false, flotation = 0, head = false, seaman = false, goal = null }) {
  const f = launchBoat(placeRowBoat({ kind: 'row', moored: false, ...LAUNCH, flotation }, [0, 0, 0], 0.1).floats[0], { level: 0 });
  boardSeat(f, { name: 'a' });
  boardSeat(f, { name: 'b' });
  f.body.water = water;
  // (lying ahull as it lies unless said: its people's seamanship off, sim/boatSeaway.js)
  if (!seaman) f.seamanship = false;
  if (goal) f.row.goal = { p: goal, radius: 3 };
  const w = { time: 0, sea: { level: 0 }, floats: [f] };
  const spec = seaWaves(w, { windSpeed: wind, windDir });
  const wd = (windDir * Math.PI) / 180;
  let capsized = null, rollMax = 0, bailed = 0, rel = [];
  for (let t = t0; t < t0 + s; t += DT) {
    w.time = t;
    // (held head to the sea, as on a sea anchor: its bow into the waves)
    if (head) {
      f.body.yaw = 0;
      f.body.wy = 0;
    }
    // (water poured in by hand: 0.03 m³ every 3 s)
    if (feed && Math.floor((t - t0 + DT) / 3) > Math.floor((t - t0) / 3)) f.body.water = Math.min(f.body.Vcap, f.body.water + feed);
    stepBoat(f, DT, { level: 0, t, waves: spec, bottom: -30, wind: { speed: wind, dir: wd } });
    if (spray) hullSprayBoat(w, f, DT, { spec, t, whitecap: whitecap(wind), coarse: false });
    const r = Math.abs(f.body.roll);
    if (capsized === null) rollMax = Math.max(rollMax, deg(r));
    if (capsized === null && r > 1.3) capsized = t - t0;
    bailed = Math.max(bailed, f.seaway?.bailing ?? 0);
    if (t - t0 > 20) rel.push(f.seaway?.rel ?? 0);
  }
  return { f, capsized, rollMax, water: f.body.water, bailed, rel: rel.reduce((a, b) => a + b, 0) / Math.max(1, rel.length) };
}

test('the righting arm from the hull as it is: the launch\'s GM at its few layers of cells as at a fine sampling (KB + BM − KG)', () => {
  const opts = { hull: { kind: 'rowBoat', ...LAUNCH }, material: 'wood' };
  const coarse = makeBody(opts);
  const fine = makeBody({ ...opts, cells: { n: 48, m: 32, l: 40 } });
  const a = stability(coarse, { deg: 2 }).GM, b = stability(fine, { deg: 2 }).GM;
  // (its waterplane from the hull's lines at its draft: BM = I / V)
  const eq = equilibrium(fine);
  const h = fine.hull;
  let I = 0;
  for (let i = 0; i < 400; i++) I += ((2 * h.half(h.x0 + (i + 0.5) * (h.L / 400), eq.draft)) ** 3 / 12) * (h.L / 400);
  const BM = I / eq.V;
  assert.ok(Math.abs(a - b) < 0.1 * b, `GM ${a.toFixed(2)} m at 7 layers, ${b.toFixed(2)} m at 40 (it floats in less than one layer: ${eq.draft.toFixed(2)} m)`);
  assert.ok(b > BM - fine.G[1] && b < BM - fine.G[1] + 0.3, `GM ${b.toFixed(2)} m against BM − KG ${(BM - fine.G[1]).toFixed(2)} m (+ KB)`);
});

test('the free-surface effect: water loose in a box takes ρ_w·i_fs / Δ off its metacentric height (i_fs: the surface\'s second moment about its own centre line)', () => {
  const L = 4, B = 2, D = 1, shell = 0.02;
  const box = () => makeBody({ hull: { kind: 'box', length: L, beam: B, depth: D }, mass: 1200, cg: [0, 0.05, 0], cells: { n: 16, m: 16, l: 12 } });
  // (deep enough that 2° of heel does not bare the floor: shallower, the water runs into a wedge at
  // the low side and shifts less than the small-angle formula has it)
  for (const V of [0.4, 0.8]) {
    const loose = box();
    loose.water = V;
    const wa = waterAboard(loose, { Y: 0, roll: 0, pitch: 0 });
    const free = stability(loose, { deg: 2 }).GM;
    // the same water frozen where it lies upright: a weight at its centre
    const solid = box();
    solid.loads.push({ m: RHO_SEA * V, p: [solid.G[0] + wa.local[0], solid.G[1] + wa.local[1], 0] });
    updateMass(solid);
    const fixed = stability(solid, { deg: 2 }).GM;
    const ifs = ((L - 2 * shell) * (B - 2 * shell) ** 3) / 12;
    const want = (RHO_SEA * ifs) / (1200 + RHO_SEA * V);
    const got = fixed - free;
    assert.ok(free > 0, `still stable with ${V} m³ loose (GM ${free.toFixed(2)} m)`);
    assert.ok(Math.abs(got - want) < 0.12 * want, `${V} m³: GM ${fixed.toFixed(3)} → ${free.toFixed(3)} m, less ${got.toFixed(3)} m; ρ·i_fs/Δ = ${want.toFixed(3)} m`);
  }
});

test('the water aboard sloshes: rolled quickly it lags where it would lie, and runs there after', () => {
  const f = launchBoat(placeRowBoat({ kind: 'row', moored: false, ...LAUNCH }, [0, 0, 0], 0.1).floats[0], { level: 0 });
  const b = f.body;
  b.water = 0.3;
  stepBody(b, DT, { level: 0 });
  b.roll += 0.25; // (a crest rolls it 14° at once)
  stepBody(b, DT, { level: 0 });
  const at = b.slosh.target[2], s0 = b.slosh.s[2];
  assert.ok(Math.abs(at) > 0.1 && Math.abs(s0) < 0.5 * Math.abs(at), `lags: ${s0.toFixed(2)} m across of ${at.toFixed(2)} m`);
  for (let k = 0; k < 20; k++) stepBody(b, DT, { level: 0 });
  assert.ok(Math.abs(b.slosh.s[2]) > Math.abs(s0) + 0.05, `runs after it (${b.slosh.s[2].toFixed(2)} m in a second)`);
});

test('a 6 m open launch with a few hundred litres in it lies out a 14 m/s sea beam on; poured in steadily it still does; near its gunwale it swamps and goes over', () => {
  for (const t0 of [0, 37]) {
    const r = ride({ wind: 14, water: 0.3, t0 });
    assert.equal(r.capsized, null, `300 l aboard, waves from ${t0} s: upright (rolled to ${r.rollMax.toFixed(0)}°)`);
    assert.ok(!r.f.body.swamped && r.water < 0.5, `not swamped (${(r.water * 1000).toFixed(0)} l)`);
  }
  // (the hull-spray agent's case: 0.03 m³ poured in every 3 s capsized it in seconds)
  const fed = ride({ wind: 14, feed: 0.03, s: 90 });
  assert.equal(fed.capsized, null, `fed 0.9 m³ over 90 s: upright (rolled to ${fed.rollMax.toFixed(0)}°)`);
  // flooded to ~15 cm under its gunwale: the next roll puts the gunwale under, it swamps, over it goes
  const full = ride({ wind: 14, water: 5.0, s: 30 });
  assert.ok(full.f.body.swamped && full.capsized !== null, `5 m³ aboard: swamped, capsized at ${full.capsized?.toFixed(1)} s`);
});

test('buoyancy tanks: swamped it floats level on them, the water inside at the sea\'s; capsized it floats and comes back up', () => {
  const swamped = (flotation) => {
    const f = launchBoat(placeRowBoat({ kind: 'row', moored: false, ...LAUNCH, flotation }, [0, 0, 0], 0.1).floats[0], { level: 0 });
    boardSeat(f, { name: 'a' });
    boardSeat(f, { name: 'b' });
    const b = f.body;
    b.water = b.Vcap;
    let roll = 0;
    for (let t = 0; t < 60; t += DT) {
      stepBoat(f, DT, { level: 0, t, bottom: -30 });
      if (t > 20) roll = Math.max(roll, Math.abs(deg(b.roll)));
    }
    return { b, roll };
  };
  const bare = swamped(0), tanks = swamped(0.5);
  assert.ok(tanks.roll < 8, `with 0.5 m³ of tanks: level (${tanks.roll.toFixed(1)}°)`);
  assert.ok(!tanks.b.sunk && Math.abs(tanks.b.freeboard) < 0.2, `awash, its gunwale at the sea (${tanks.b.freeboard.toFixed(2)} m)`);
  assert.ok(tanks.b.water > 0.6 * tanks.b.Vcap, `full of water to the sea's level (${tanks.b.water.toFixed(1)} of ${tanks.b.Vcap.toFixed(1)} m³)`);
  assert.ok(bare.roll > tanks.roll + 20, `without them it rolls over onto its side (${bare.roll.toFixed(0)}°)`);
  assert.ok(stability(tanks.b, { deg: 10 }).GZ > stability(bare.b, { deg: 10 }).GZ, 'more stable swamped with them, not less');
  // capsized, full of water: on its tanks it floats, and comes back up
  const f = launchBoat(placeRowBoat({ kind: 'row', moored: false, ...LAUNCH, flotation: 0.6 }, [0, 0, 0], 0.1).floats[0], { level: 0 });
  const b = f.body;
  b.roll = Math.PI * 0.95;
  b.water = b.Vcap;
  for (let t = 0; t < 90; t += DT) stepBoat(f, DT, { level: 0, t, bottom: -30 });
  const deck = toWorld(b, [0, b.hull.sheer(0), 0])[1];
  assert.ok(!b.sunk && deck > -0.1, `afloat (its gunwale amidships ${deck.toFixed(2)} m over the sea)`);
  assert.ok(Math.abs(deg(b.roll)) < 20, `upright again (${deg(b.roll).toFixed(0)}°)`);
});

test('a 20 m/s breaking gale: head to the sea it rides it out; beam on the breakers roll it over, but not in seconds', () => {
  const head = ride({ wind: 20, windDir: 180, head: true, spray: true });
  assert.equal(head.capsized, null, `head to sea: upright (rolled to ${head.rollMax.toFixed(0)}°)`);
  assert.ok(head.water < 0.5, `and nearly dry (${(head.water * 1000).toFixed(0)} l)`);
  const beam = [0, 37, 81].map((t0) => ride({ wind: 20, spray: true, t0 }));
  const times = beam.map((r) => r.capsized ?? 60);
  const say = times.map((t) => t.toFixed(1)).join(', ');
  assert.ok(beam.some((r) => r.capsized !== null), `beam on it goes over (at ${say} s)`);
  assert.ok(times.every((t) => t > 5), `none in the first seconds (${say} s)`);
  assert.ok(times.reduce((a, t) => a + t, 0) / times.length > 15, `on average it lasts a while (${say} s)`);
});

test('beam on in a 20 m/s gale: lying ahull it goes over past its limit (noted and heard); its crew bringing its bow to the seas, bracing and bailing, it rides it out', () => {
  const t0s = [0, 37, 81];
  const ahull = t0s.map((t0) => ride({ wind: 20, spray: true, t0 }));
  const over = ahull.filter((r) => r.capsized !== null);
  assert.ok(over.length >= 1, `ahull it goes over (${ahull.map((r) => r.capsized?.toFixed(1) ?? '-').join(', ')} s)`);
  for (const r of over) {
    assert.ok(r.f.seaway.capsizes >= 1, 'its capsize noted (f.seaway)');
    assert.ok(r.f.sfx.some((e) => e.kind === 'capsize'), 'and heard');
  }
  const crew = t0s.map((t0) => ride({ wind: 20, spray: true, t0, seaman: true }));
  for (const r of crew) {
    assert.equal(r.capsized, null, `its crew at it: upright (rolled to ${r.rollMax.toFixed(0)}°, ${(r.water * 1000).toFixed(0)} l aboard)`);
    assert.ok(r.rel < 0.75, `its bow to the seas (${((r.rel * 180) / Math.PI).toFixed(0)}° off them on average)`);
    assert.ok(r.bailed >= 1, 'bailing');
  }
  // with somewhere to go straight across the seas: on the edge of the safe way, not beam on (a rowed launch makes no way
  // against a 20 m/s gale: it is blown down to leeward, but upright)
  const across = ride({ wind: 20, spray: true, seaman: true, goal: [300, 0], s: 90 });
  assert.equal(across.capsized, null, `across the seas: upright (rolled to ${across.rollMax.toFixed(0)}°)`);
  assert.ok(across.rel < 1.1, `never beam on (${((across.rel * 180) / Math.PI).toFixed(0)}° off the seas)`);
});

test('seaSpray: the launch cast off and lying ahull in the gale is not thrown out of the water; the surf rolls it over in tens of seconds, not seconds (browser check round 5)', async () => {
  const { openScenario } = await import('../src/scenarios.js');
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { shoreWave } = await import('../src/sim/seaState.js');
  const sim = createSimulation(openScenario('seaSpray'));
  const w = sim.world;
  sim.step(0.1);
  const f = w.floats.find((q) => q.mooring);
  f.mooring = null;
  f.seamanship = false;
  const b = f.body;
  // (its own voxels are not the sea floor under it: read as the floor they switched its shore wave
  // off and on from one rebuild to the next, the sea under it jumping metres: it flew 9 m up)
  let vyMax = 0, capsized = null, m0 = null, flips = 0;
  for (let t = 0; t < 40; t += 0.1) {
    sim.step(0.1);
    vyMax = Math.max(vyMax, Math.abs(b.vy));
    const S = shoreWave(w.seaFloor, f.waves.open, b.X, b.Z, w.time);
    const m = S ? Math.round(S.m) : null;
    if (m0 !== null && m !== m0) flips++;
    m0 = m;
    if (capsized === null && f.seaway?.capsized) capsized = t;
  }
  assert.ok(vyMax < 5, `heaving with the sea, not thrown (|vy| up to ${vyMax.toFixed(1)} m/s)`);
  assert.ok(flips <= 1, `its shore wave steady (${flips} flips)`);
  assert.ok(capsized === null || capsized > 12, `over at ${capsized?.toFixed(1)} s`);
  assert.ok(Math.abs(f.seaway.rel - Math.PI / 2) < 1.2, 'where the seas come from kept when it lies ahull');
});
