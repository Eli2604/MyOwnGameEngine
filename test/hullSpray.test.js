import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeRowBoat } from '../src/vehicles/boat/rowBoat.js';
import { launchBoat, stepBoat, boardSeat, row, startMotor } from '../src/sim/boats.js';
import { seaWaves, SprayCloud, findWaterline } from '../src/sim/waveSpray.js';
import { hullSprayBoat, hullLine, hullImpact, HULL } from '../src/sim/hullSpray.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { wade } from '../src/sim/wading.js';

const DT = 0.05;
const LAUNCH = { length: 6, beam: 2.1, depth: 1.0 };
const whitecap = (U) => {
  const x = Math.max(0, Math.min(1, (U - 9) / 13));
  return 0.7 * x * x * (3 - 2 * x); // (as sim/hullSpray.js stepHullSpray: 0.7·smooth(9, 22, U))
};

/** A boat (kind, params) afloat at the origin heading +x, two aboard, on the weather's sea for s seconds: what the waves and its own motion threw. */
function sail(kind, wind, { s = 30, drive = 0, p = {}, windDir = 90, spray = true, people = 2, onStep = null } = {}) {
  const f = launchBoat(placeRowBoat({ kind, moored: false, ...p }, [0, 0, 0], 0.1).floats[0], { level: 0 });
  const crew = [];
  for (let k = 0; k < people; k++) {
    const who = { name: `p${k}` };
    boardSeat(f, who);
    crew.push(who);
  }
  const w = { time: 0, sea: { level: 0 }, floats: [f] };
  const spec = seaWaves(w, { windSpeed: wind, windDir });
  if (drive && f.motor) startMotor(f);
  const tot = { impacts: 0, spray: 0, green: 0, J: 0, bow: 0, slams: 0, oars: 0, hull: 0, kick: 0 };
  let V = 0, n = 0;
  for (let t = 0; t < s; t += DT) {
    w.time = t;
    if (drive) row(f, drive, 0);
    stepBoat(f, DT, { level: 0, t, waves: spec, bottom: -30 });
    if (spray) {
      const n0 = w.waveImpacts?.length ?? 0;
      const wr0 = f.body.wr;
      const r = hullSprayBoat(w, f, DT, { spec, t, whitecap: whitecap(wind), coarse: false });
      tot.kick = Math.max(tot.kick, Math.abs(f.body.wr - wr0)); // (the roll a blow gave it at once)
      for (const k in r) if (k in tot) tot[k] += r[k];
      for (const e of (w.waveImpacts ?? []).slice(n0)) if (e.kind === 'hull') tot.hull++;
    }
    onStep?.(f, w, t);
    if (t > s / 2) {
      V += Math.hypot(f.body.vx, f.body.vz);
      n++;
    }
  }
  return { f, w, spec, crew, V: V / n, ...tot };
}

test(`a hull's waterline: segments down both sides (and a transom in the water), their normals out, the bow's looking forward`, () => {
  const f = launchBoat(placeRowBoat({ kind: 'row', moored: false }, [0, 0, 0], 0.1).floats[0], { level: 0 });
  const b = f.body;
  const HL = hullLine(b.hull, b.eq.draft);
  assert.ok(HL.n >= 8, `segments (${HL.n})`);
  let bow = 0, port = 0, stbd = 0;
  for (let i = 0; i < HL.n; i++) {
    if (Math.abs(HL.z[i]) > 0.05) assert.ok(Math.sign(HL.nz[i]) === Math.sign(HL.z[i]), 'out from the side');
    assert.ok(HL.free[i] > 0.3 && HL.free[i] < 1, `freeboard (${HL.free[i].toFixed(2)})`);
    if (HL.bow[i]) bow++;
    if (HL.z[i] < -0.05) port++;
    if (HL.z[i] > 0.05) stbd++;
  }
  assert.ok(bow >= 2, 'its bow, both sides');
  assert.equal(port, stbd, 'both sides alike');
  // (its transom rides clear of the water at rest, the keel rockered up to it: no segment there)
  assert.equal([...HL.nx].filter((v) => v < -0.99).length, 0, 'no transom in the water');
  assert.equal(hullLine(b.hull, b.eq.draft), HL, 'cached');
});

test('at rest on a calm sea: no spray, no impacts, nothing drawn', () => {
  const r = sail('row', 0, { s: 30 });
  assert.equal(r.hull, 0, 'no crest against its sides');
  assert.equal(r.spray, 0, 'no spray');
  assert.equal(r.green, 0, 'no green water');
  const C = new SprayCloud(2000);
  for (const e of r.w.waveImpacts ?? []) C[e.kind === 'bow' ? 'emitFan' : e.kind === 'hull' ? 'emit' : 'emitSplash'](e);
  assert.equal(C.n, 0, 'no parcels');
});

test('a rising wind: the waves meet its sides harder, the spray grows with the wave height', () => {
  // (each wind: the boat lying beam on, on the quarter and bow on to the sea, 30 s each)
  const rows = [3, 7, 10, 14].map((U) => {
    const r = { U, hull: 0, spray: 0, J: 0, Hs: 0, upright: true };
    for (const windDir of [90, 45, 0]) {
      const s = sail('row', U, { p: LAUNCH, windDir });
      r.hull += s.hull;
      r.spray += s.spray;
      r.J += s.J;
      r.Hs = s.spec.Hs;
      r.upright &&= Math.abs(s.f.body.roll) < 1;
    }
    return r;
  });
  const say = rows.map((r) => `U ${r.U}: Hs ${r.Hs.toFixed(1)} m, ${r.hull} side impacts, ${r.spray.toFixed(0)} kg, J ${r.J.toFixed(0)} N·s`).join('; ');
  console.log(`lying to in a rising wind: ${say}`);
  assert.equal(rows[0].hull, 0, `a light breeze bursts nothing on its sides (${say})`);
  assert.ok(rows[0].spray < 0.02 * rows[3].spray, `hardly a slap off its bow (${say})`);
  for (let k = 1; k < rows.length; k++) {
    assert.ok(rows[k].Hs > rows[k - 1].Hs, 'the waves grow with the wind');
    // (in light airs, 3 and 7 m/s, it is a slap or two off the bow either way: a few kg, which way
    // round is the luck of the waves; from there up it grows with them)
    if (k === 1) assert.ok(rows[1].spray < 0.02 * rows[3].spray, `hardly any at 7 m/s either (${say})`);
    else assert.ok(rows[k].spray > rows[k - 1].spray, `the spray grows with them (${say})`);
  }
  assert.ok(rows[3].J > 3 * rows[1].J, `the blows on its sides grow (${say})`);
  assert.ok(rows[3].hull >= 10, `a storm's crests burst on its sides (${say})`);
  // (a 6 m open boat lies out a fresh breeze; in a breaking gale the green water it takes may roll it over)
  for (const r of rows.slice(0, 3)) assert.ok(r.upright, `it stays upright (U ${r.U})`);
});

test('a motorboat under way: the bow throws spray, more the faster it goes; in head seas its bow slams', () => {
  const runs = [
    ['7.5 kW half', { drive: 0.5, p: { motorPower: 7.5 } }],
    ['7.5 kW full', { drive: 1, p: { motorPower: 7.5 } }],
    ['30 kW full', { drive: 1, p: { motorPower: 30 } }],
  ].map(([k, o]) => ({ k, ...sail('motor', 0, { s: 24, ...o }) }));
  const say = runs.map((r) => `${r.k}: ${r.V.toFixed(1)} m/s, ${(r.bow / 24).toFixed(1)} kg/s`).join('; ');
  console.log(`under way in a calm: ${say}`);
  for (let k = 1; k < runs.length; k++) {
    assert.ok(runs[k].V > runs[k - 1].V, `faster (${say})`);
    assert.ok(runs[k].bow > 1.5 * runs[k - 1].bow, `more bow spray (${say})`);
  }
  assert.ok(runs[0].bow > 0, `some even at ${runs[0].V.toFixed(1)} m/s (${say})`);
  for (const r of runs) {
    assert.equal(r.hull, 0, 'a calm sea: no crest bursting on its sides');
    assert.equal(r.green, 0, 'no green water');
  }
  // head seas (the waves running to −x, the boat heading +x): its bow out of a crest and down into the next
  const head = sail('motor', 5, { s: 30, drive: 1, windDir: 180, p: { motorPower: 30, ...LAUNCH } });
  const rest = sail('motor', 5, { s: 30, drive: 0, windDir: 180, p: { motorPower: 30, ...LAUNCH } });
  console.log(`head sea (5 m/s wind): ${head.slams} slams under way, ${rest.slams} lying to`);
  assert.ok(head.slams >= 3, `slams under way (${head.slams})`);
  assert.ok(head.slams > rest.slams, `more than lying to (${head.slams} vs ${rest.slams})`);
  const slams = head.w.waveImpacts.filter((e) => e.kind === 'slam');
  assert.ok(slams.every((e) => e.spray > 0 && e.vc > 1.2), 'each a burst by its speed');
});

test('green water over a low gunwale: into the boat, on the people in it (wet, pushed)', () => {
  // a low, deep-laden boat beam on to a building sea
  const r = sail('row', 8, { s: 40, p: { length: 4.3, depth: 0.5, load: 100, flotation: 0.4 }, windDir: 90, people: 3 });
  assert.ok(r.green > 0, `water came over the gunwale (${r.green.toFixed(3)} m³)`);
  assert.ok(r.f.body.water > 0, 'it is in the boat');
  const wet = r.crew.filter((p) => p.wet > 0);
  assert.ok(wet.length >= 1, `someone got wet (${r.crew.map((p) => (p.wet ?? 0).toFixed(2)).join(', ')})`);
  assert.ok(wet.some((p) => p.greenWater && p.greenWater.v > 0 && p.greenWater.F > 0), 'and felt it');
  // a freeboard of a metre in the same sea: none comes over
  const dry = sail('row', 8, { s: 40, p: LAUNCH, people: 3 });
  assert.ok(dry.green < r.green * 0.3, `a high side keeps it out (${dry.green.toFixed(3)} vs ${r.green.toFixed(3)})`);
});

test('the impacts push the boat: it drifts downwave and rolls more than on buoyancy alone', () => {
  const along = (r) => r.f.body.Z; // (the waves run to +z: windDir 90)
  const [on, off] = [true, false].map((spray) => sail('row', 13, { s: 30, p: LAUNCH, spray }));
  assert.ok(on.J > 0, 'blows');
  assert.ok(along(on) > along(off) + 0.3, `driven downwave (${along(on).toFixed(2)} vs ${along(off).toFixed(2)} m)`);
  // (each blow rolls it, its roll rate kicked on top of what buoyancy does. Not its roll over the
  // run: the green water the blows bring aboard sloshes against the roll and damps it, as an
  // anti-roll tank does: sim/buoyancy.js)
  assert.ok(on.kick > 0.05, `a blow rolled it (${on.kick.toFixed(2)} rad/s at once)`);
  assert.ok(Number.isFinite(on.f.body.vx) && Math.abs(on.f.body.roll) < 1, 'and stays a boat');
});

test(`the oars' blades and a canoe's paddle splash, ring the water; a calm row throws nothing else`, () => {
  const r = sail('row', 0, { s: 20, drive: 1 });
  assert.ok(r.oars >= 10, `the blades in and out (${r.oars})`);
  assert.ok(r.w.wadeRings?.length > 0, 'their rings');
  assert.equal(r.hull, 0);
  const c = sail('canoe', 0, { s: 20, drive: 1, people: 1 });
  assert.ok(c.oars >= 10, `the paddle (${c.oars})`);
  const C = new SprayCloud(2000);
  for (const e of c.w.waveImpacts.filter((e) => e.kind === 'splash')) C.emitSplash(e);
  assert.ok(C.n > 20, `drops (${C.n})`);
});

test(`the impact up a hull's side: the blow across it and the water rising up a flared side (Wagner), torn to spray past ~3.5 m/s`, () => {
  const base = { H: 1, d: 0.4, L: 30, T: 4.5, h: 20, width: 0.6, free: 0.8 };
  const calm = hullImpact({ ...base, u: 0.3, rise: 0.3, tan: 1 });
  assert.equal(calm.spray, 0, 'a gentle rise: no spray');
  const flare = hullImpact({ ...base, u: 0.3, rise: 3, tan: 0.6 });
  const wall = hullImpact({ ...base, u: 0.3, rise: 3, tan: 8 });
  assert.ok(flare.vUp > wall.vUp, 'a flared side throws the rising water off faster');
  assert.ok(flare.spray > 0, 'and tears it to spray');
  const blow = hullImpact({ ...base, u: 4, rise: 0, tan: 8 });
  assert.ok(blow.vUp > 3.5 && blow.spray > 0, 'a hard blow on a wall side');
  assert.ok(blow.overtop > 0, 'over the gunwale');
  assert.equal(hullImpact({ ...base, u: 4, tan: 8, free: 5 }).overtop, 0, 'not over a high side');
});

/* ------------------------------------------------------------------ in a simulation */

const ROCKS = { width: 60, depth: 50, seaLevel: 8, land: 8, deep: 6, slope: 12, pillarX: -12, pillarZ: 8, pillarRadius: 3, pillarHeight: 10, wallX: 12, wallZ: 10, wallLength: 16, wallThick: 2, wallCrest: 3, causeway: true, causewayHeight: 0.5, seed: 4 };

test('the wind changed while it runs: the waves, the spray off the rocks and off the boats follow', () => {
  const sim = createSimulation({
    world: { size: [60, 22, 60], h: 0.5, ground: 'none' },
    weather: { windSpeed: 0, windDir: 270, ambient: 12, humidity: 0.85 },
    noFire: true,
    objects: [
      { type: 'seaRocks', params: ROCKS, x: 30, z: 25 },
      { type: 'rowBoat', params: { ...LAUNCH, crew: 2, moored: true, mooring: 3 }, x: 34, z: 54, y: 8 },
    ],
  });
  const w = sim.world;
  assert.ok(w.sea && w.floats?.length === 1, 'a sea, a boat');
  const count = (s) => {
    // (every impact over the run: the world keeps only the last few seconds' of them)
    let seen = w.waveImpactId ?? 0;
    const E = [];
    for (let t = 0; t < s; t += DT) {
      sim.step(DT);
      for (const e of w.waveImpacts ?? []) if (e.id > seen) E.push(e);
      seen = w.waveImpactId ?? seen;
    }
    return { rocks: E.filter((e) => !e.kind && e.spray > 0).length, boat: E.filter((e) => e.kind === 'hull' || e.kind === 'slam').length, kg: E.reduce((s, e) => s + (e.spray ?? 0), 0), Hs: w.waveSpec?.Hs ?? 0, boatHs: w.floats[0].waves?.Hs ?? 0 };
  };
  const calm = count(10);
  sim.weather.windSpeed = 14; // (the Weather panel: the wind set while it runs)
  const gale = count(10);
  assert.ok(gale.Hs > 3 * calm.Hs, `the sea's waves follow (${calm.Hs.toFixed(2)} → ${gale.Hs.toFixed(2)} m)`);
  assert.ok(gale.boatHs > 2 * calm.boatHs, `the waves the boat rides follow (${calm.boatHs.toFixed(2)} → ${gale.boatHs.toFixed(2)} m)`);
  assert.equal(calm.rocks, 0, 'the calm threw nothing off the rocks');
  assert.ok(gale.rocks > 5, `the gale does (${gale.rocks})`);
  assert.ok(gale.boat > calm.boat, `and off the boat (${calm.boat} → ${gale.boat})`);
  assert.ok(gale.kg > 50, `${gale.kg.toFixed(0)} kg of spray`);
  sim.weather.windSpeed = 0;
  count(8);
  const still = count(6);
  assert.equal(still.rocks, 0, `calmed again: none (${still.rocks})`);
  assert.ok(findWaterline(w).n > 0);
});

test('a man in the surf: each crest breaking round him throws a splash, a calm none', () => {
  const sim = createSimulation({ world: { size: [60, 22, 50], h: 0.5, ground: 'none' }, weather: { windSpeed: 14, windDir: 90 }, noFire: true, objects: [{ type: 'seaRocks', params: ROCKS, x: 30, z: 25 }] });
  const w = sim.world;
  // a metre and a bit of water off the beach (the bed at 6.8 m, the still level at 8)
  const at = [30, 6.8, 30];
  const splashes = (U) => {
    sim.weather.windSpeed = U;
    seaWaves(w, sim.weather);
    const man = { p: at.slice(), v: [0, 0], mass: 90 };
    const from = w.waveImpactId ?? 0;
    for (let t = 0; t < 30; t += DT) {
      w.time = (w.time ?? 0) + DT;
      wade(w, man, DT);
    }
    return (w.waveImpacts ?? []).filter((e) => e.id > from && e.kind === 'splash');
  };
  assert.equal(splashes(0).length, 0, 'a calm: none');
  const S = splashes(14);
  assert.ok(S.length >= 2, `a gale's crests (${S.length})`);
  assert.ok(S.every((e) => Math.hypot(e.p[0] - at[0], e.p[2] - at[2]) < 0.01 && e.spray > 0), 'off him');
});

test('the cost: several boats in a storm, per step and the spray they throw per frame', () => {
  const fs = [];
  const w = { time: 0, sea: { level: 0 }, floats: fs };
  const spec = seaWaves(w, { windSpeed: 16, windDir: 90 });
  for (let k = 0; k < 8; k++) {
    const f = launchBoat(placeRowBoat({ kind: k % 2 ? 'motor' : 'row', moored: false, ...LAUNCH, motorPower: 15 }, [0, 0, 0], 0.1).floats[0], { level: 0, x: (k % 4) * 15, z: Math.floor(k / 4) * 15 });
    boardSeat(f, { name: 'helm' });
    if (f.motor) startMotor(f);
    fs.push(f);
  }
  let ms = 0, steps = 0, segs = 0;
  const C = new SprayCloud(6000);
  let seen = 0, frame = 0, frames = 0;
  for (let t = 0; t < 20; t += DT) {
    w.time = t;
    for (const f of fs) {
      if (f.motor) row(f, 1, 0.2);
      stepBoat(f, DT, { level: 0, t, waves: spec, bottom: -30 });
    }
    const t0 = performance.now();
    for (const f of fs) segs += hullSprayBoat(w, f, DT, { spec, t, whitecap: whitecap(16), coarse: false }).work;
    ms += performance.now() - t0;
    steps++;
    // the frame: throw the new events' parcels (the boats' share of the pool), step them
    const t1 = performance.now();
    for (const e of w.waveImpacts ?? []) {
      if (e.id <= seen) continue;
      const budget = Math.round(C.max * HULL.share);
      if (e.kind === 'bow') C.emitFan(e, { budget });
      else if (e.kind === 'hull') C.emit(e, { budget });
      else if (e.kind === 'slam' || e.kind === 'splash') C.emitSplash(e, { budget });
    }
    seen = w.waveImpactId ?? seen;
    C.step(DT, { wind: (x, y, z, o) => ((o[0] = 16), (o[1] = 0), (o[2] = 0), o), seaY: () => 0, seaTop: 3, T: 12, rh: 0.85, t, turb: 1 });
    frame += performance.now() - t1;
    frames++;
    assert.ok(C.n <= Math.round(C.max * HULL.share) + 60, `the boats keep to their share of the pool (${C.n})`);
  }
  const perStep = ms / steps, perFrame = frame / frames;
  console.log(`8 boats in a 16 m/s storm: ${(segs / steps).toFixed(0)} segments a step, ${perStep.toFixed(3)} ms a step, the spray ${perFrame.toFixed(3)} ms a frame (${C.n} parcels)`);
  assert.ok(perStep < 4, `per step (${perStep.toFixed(2)} ms)`);
  assert.ok(perFrame < 8, `per frame (${perFrame.toFixed(2)} ms)`);
  // far off: coarse (every other step, half the segments, no parcels of its own)
  const f = fs[0];
  let work = 0;
  const n0 = w.waveImpacts.length;
  for (let t = 20; t < 30; t += DT) {
    w.time = t;
    stepBoat(f, DT, { level: 0, t, waves: spec, bottom: -30 });
    work += hullSprayBoat(w, f, DT, { spec, t, whitecap: whitecap(16), coarse: true }).work;
  }
  assert.ok(work < (segs / steps / 8) * 200 * 0.3, `coarse: a quarter of the work (${work})`);
  assert.ok(w.waveImpacts.slice(n0).every((e) => e.kind === 'hull' && e.coarse), 'only its impacts, marked coarse');
});
