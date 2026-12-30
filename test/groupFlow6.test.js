import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newFlowRun, stepFlowSettled, flowTell, flowChoose, checkFlow } from '../src/ai/groupFlow.js';
import { FLOW_PRESETS, policeFlow, alarmFlow, riotFlow, setCityFlow, machineRun } from '../src/ai/groupFlowPresets.js';
import { flowHost } from '../src/sim/flowHost.js';
import { cityLife, stepCity, setCityTime, weekday, posNow, alarm, ALARM } from '../src/world/life/life.js';
import { cityLayout } from '../src/world/gen/city/layout.js';
import { launchUnit, dispatchTo, crimeChoice } from '../src/world/life/police.js';
import { startRiot, RIOT, RIOT_PHASES, riotDoing } from '../src/world/life/riot.js';
import { AMBULANCE, hurtResident } from '../src/world/life/ambulance.js';
import { carOnRoad, driveCar, removeCar } from '../src/world/transport/routes/traffic.js';
import { PURSUIT } from '../src/ai/commanders/pursuit.js';
import { stepCars } from '../src/sim/cars.js';
import { seedSim } from '../src/sim/rng.js';
import POLICE_RULES from '../src/files/rules/police.json' with { type: 'json' };
import ALARM_RULES from '../src/files/rules/cityAlarm.json' with { type: 'json' };
import RIOT_RULES from '../src/files/rules/riot.json' with { type: 'json' };

/**
 * WP-GROUPFLOW6 (FEAT-449, round 388): the police graph's choices gain the chase's roadblock and PIT (choices within
 * its pursuit stage: ai/groupFlow.js flowChoose, police.js crimeChoice); a car crash and a fall raise dangers
 * (onlookers, an ambulance; life.js crashDanger, fallDanger); the ambulance's crew carries the hurt to it and drives him
 * to the hospital (world/life/ambulance.js; the danger's graph's stage 'taken'); the riot's vandalism and fire-setting
 * stages of their own (riot.json rampage, fires: flags vandal, burn).
 */
const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const f6 = (v) => (Number.isFinite(v) ? +v.toFixed(6) : v);
const fakeSim = (player = null) => ({
  world: { enemies: [], cars: [], events: [], noises: [], doors: [], time: 0 },
  weather: { time: 15, day: 100, year: 2026, clock: 'fixed' },
  ai: player ? { player: { p: player } } : null,
});
function town(opts = {}, hour = 15, o = {}) {
  seedSim(1);
  const sim = fakeSim(o.player ?? null);
  const city = cityLife(sim, cityLayout({ seed: 7, size: [300, 300] }), { residents: o.residents ?? 300, cars: o.cars ?? 90, seed: 3, physics: false, speeders: false, riotDriver: 'code', alarmDriver: 'code', ...opts });
  let d = 120;
  while (weekday(city, d) !== 3) d++;
  setCityTime(city, hour, d);
  for (const r of city.police?.felons ?? []) r.nextCrime = Infinity;
  return { sim, city };
}
const step = (sim, dt = 0.1) => {
  stepCity(sim, dt);
  stepCars(sim, dt);
  sim.world.time += dt;
};
const run = (sim, n, until = () => false, dt = 0.1) => {
  for (let k = 0; k < n; k++) {
    step(sim, dt);
    if (until()) return true;
  }
  return false;
};
const evs = (sim, type) => sim.world.events.filter((e) => e.type === type);

/* ---------------- the chase's roadblock and PIT: the graph's choices ---------------- */

test('the police graph: the roadblock and the PIT are rules of its pursuit stage, an order each; flowChoose takes them only where a rule fires', () => {
  const F = policeFlow();
  assert.deepEqual(checkFlow(F), []);
  const pursuit = F.stages.find((s) => s.id === 'pursuit');
  const rule = (id) => pursuit.rules.find((r) => r.id === id);
  assert.deepEqual(rule('block').on, { event: 'roadblock' });
  assert.deepEqual(rule('block').do, [{ order: 'roadblock', n: 1 }]);
  assert.deepEqual(rule('pit').on, { event: 'pit' });
  assert.deepEqual(rule('pit').do, [{ order: 'pit', n: 1 }]);
  // (its numbers police.json's: the PIT's push under the car dynamics)
  assert.deepEqual(PURSUIT.pitKick, POLICE_RULES.pursuit.pitKick);
  assert.equal(PURSUIT.spinTurn, POLICE_RULES.pursuit.spinTurn);
  assert.ok(!/Q\.wz = \(Q\.wz \?\? 0\) \+ dir \* 2\.4/.test(src('ai/commanders/pursuit.js')), 'the PIT\'s numbers out of the code');
  // a run in the pursuit stage: both chosen, the stage kept
  const R = newFlowRun(F, { seed: 1, strict: true });
  R.clock = 0;
  stepFlowSettled(R, 0, {});
  flowTell(R, 1, 'callPolice');
  flowTell(R, 2, 'pursuit');
  assert.equal(R.stage, 'pursuit');
  assert.equal(flowChoose(R, 3, 'roadblock', 'roadblock'), true);
  assert.equal(flowChoose(R, 4, 'pit', 'pit'), true);
  assert.equal(R.stage, 'pursuit', 'still the chase');
  assert.equal(flowChoose(R, 5, 'pit', 'roadblock'), false, 'the PIT\'s rule orders no roadblock');
  // (in another stage: no such rule, not chosen)
  const R2 = newFlowRun(F, { seed: 1, strict: true });
  R2.clock = 0;
  stepFlowSettled(R2, 0, {});
  assert.equal(flowChoose(R2, 1, 'pit', 'pit'), false, 'not in the chase: no PIT');
  // (the sim's hook has it too)
  assert.equal(typeof flowHost().choose, 'function');
  // (the code's own, no graph: always)
  assert.equal(crimeChoice({ t: 0 }, { kind: 'carTheft' }, 'pit'), true);
  assert.match(FLOW_PRESETS.police.stage3, /WP-GROUPFLOW6/);
});

/** The PIT test of cityPursuit.test.js, the crime run by its graph (the preset's, or a copy without its pit rule). */
function pitRun(copy = null) {
  const { sim, city } = town({ policeDriver: 'graph', patrols: false }, 11, { residents: 0, cars: 0 });
  const S = city.S;
  const E = [...S.edges].sort((a, b) => b.laneLen - a.laneLen)[0];
  const T = carOnRoad(city, { e: E.i, dir: 1, s: 10 }, { kind: 'car' });
  T.v = 11;
  driveCar(city, T, { e: E.i, dir: 1, s: E.laneLen - 4 });
  T.thief = { name: 'a thief' };
  const u = launchUnit(city);
  const old = u.car;
  const c = carOnRoad(city, { e: E.i, dir: 1, s: 0.5 }, { kind: 'police' });
  c.v = 11;
  Object.assign(c, { patrol: u, police: true });
  u.car = c;
  removeCar(city, old);
  if (copy) setCityFlow('police', copy);
  const C = { id: 999, kind: 'carTheft', at: [T.x, S.y, T.z], t: city.t, state: 'reported', suspect: null, drivingCar: T, car: T, closed: false, log: [] };
  try {
    C.flow = machineRun('police', 999, city.t);
    flowTell(C.flow, city.t, 'callPolice');
  } finally {
    if (copy) setCityFlow('police', null);
  }
  city.police.crimes.push(C);
  const was = PURSUIT.pitAfter;
  PURSUIT.pitAfter = 0; // (at once: the straight is short)
  try {
    dispatchTo(city, u, C);
    assert.ok(C.pursuit && C.pursuit.state === 'chase', 'the chase, by the graph\'s link');
    for (let k = 0; k < 600 && C.pursuit.state === 'chase'; k++) step(sim, 0.05);
  } finally {
    PURSUIT.pitAfter = was;
  }
  return { how: C.pursuit.how, state: C.pursuit.state, spun: !!T.spun, pits: evs(sim, 'pit').length, stage: C.flow.stage };
}

test('the PIT by the graph: the preset\'s spins him out as the code does; a copy without its pit rule does not', { timeout: 300000 }, () => {
  const a = pitRun();
  assert.equal(a.how, 'pit', `${a.state} ${a.how}`);
  assert.ok(a.spun && a.pits === 1);
  assert.equal(a.stage, 'onScene', 'stopped: the graph told, on the scene');
  const copy = policeFlow();
  delete copy.readOnly;
  delete copy.preset;
  copy.drives = 'police';
  for (const s of copy.stages) s.rules = s.rules.filter((r) => r.id !== 'pit');
  const b = pitRun(copy);
  assert.notEqual(b.how, 'pit', 'no PIT');
  assert.equal(b.pits, 0);
  assert.equal(b.spun, false);
});

test('the roadblock by the graph: a copy without its block rule sends no second car ahead', { timeout: 300000 }, () => {
  const t = src('ai/commanders/pursuit.js');
  assert.match(t, /H\.choose\(city, C, 'roadblock', 'roadblock'\)/, 'the roadblock put to the graph before a car is sent');
  assert.match(t, /H\.choose\(city, C, 'pit', 'pit'\)/, 'the PIT put to the graph');
  const F = policeFlow();
  delete F.readOnly;
  delete F.preset;
  for (const s of F.stages) s.rules = s.rules.filter((r) => r.id !== 'block');
  setCityFlow('police', F);
  try {
    const R = machineRun('police', 3, 0);
    flowTell(R, 1, 'callPolice');
    flowTell(R, 2, 'pursuit');
    assert.equal(R.stage, 'pursuit');
    assert.equal(flowChoose(R, 3, 'roadblock', 'roadblock'), false, 'not chosen');
    assert.equal(crimeChoice({ t: 3 }, { kind: 'carTheft', flow: R }, 'roadblock'), false);
  } finally {
    setCityFlow('police', null);
  }
});

/* ---------------- a crash and a fall: dangers; the ambulance takes the hurt away ---------------- */

test('cityAlarm.json: a crash and a fall dangers of their own (nobody runs, onlookers, an ambulance; a crash the police too); the graph\'s stage taken', () => {
  for (const k of ['crash', 'fall']) {
    assert.ok(ALARM.reach[k] > 0, k);
    assert.ok(ALARM.stay.includes(k), `nobody runs from a ${k}`);
    assert.ok(ALARM.onlookers.kinds.includes(k), `onlookers at a ${k}`);
    assert.ok(ALARM.services[k].includes('ambulance'), `an ambulance for a ${k}`);
  }
  assert.ok(ALARM.services.crash.includes('police'));
  assert.deepEqual(ALARM_RULES.stages.map((s) => s.id), ['danger', 'called', 'taken', 'over']);
  const F = alarmFlow();
  assert.deepEqual(checkFlow(F), []);
  assert.ok(F.edges.some((e) => e.from === 'called' && e.to === 'taken' && e.when.event === 'loaded'));
  assert.ok(F.edges.some((e) => e.from === 'taken' && e.to === 'over'));
  // (its stage 'taken' asks the residents nothing: no move, no flee)
  const taken = F.stages.find((s) => s.id === 'taken');
  assert.ok(taken.rules.every((r) => r.do.every((a) => a.move === undefined && a.flee === undefined)));
  // (a crash and a fall as flags: the run rule does not fire for them)
  const R = newFlowRun(F, { seed: 1 });
  R.flags.crash = true;
  const { did } = stepFlowSettled(R, 0, { events: () => [{ type: 'danger', kind: 'crash' }], members: () => [], share: () => 0 });
  assert.ok(!did.some((a) => a.flee !== undefined), 'nobody runs');
  assert.ok(did.some((a) => a.order === 'watch'), 'onlookers');
  assert.ok(did.some((a) => a.call === 'ambulance') && did.some((a) => a.call === 'police'));
  // (its numbers in the rules file)
  assert.deepEqual(AMBULANCE, ALARM_RULES.alarm.ambulance);
  assert.ok(!/\b(120|180)\b/.test(src('world/life/ambulance.js').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')), 'no bare times in the code');
});

/** A car crash where a resident drives (a 'crash' world event at his car): the danger, its calls, him hurt beside it. */
function crashRun(driver) {
  const { sim, city } = town({ alarmDriver: driver, policeDriver: driver }, 15);
  run(sim, 300);
  // (a resident at the wheel of a car on the road: in this 300 m town the residents seldom drive (only trips over ~170 m,
  // life.js tripLegs), so one is seated in a moving car as life.js startDrive seats him: r.inCar)
  let r = city.residents.find((q) => q.inCar && !q.ctl && !q.dead && q.inCar.state === 'drive');
  if (!r) {
    // (where someone out of doors on foot is within its reach: he sees it and calls)
    const afoot = city.residents.filter((x) => !x.dead && !x.ctl && !x.inside && !x.inBus && !x.inCar && x.trip?.legs?.[x.trip.li]?.kind !== 'drive');
    const seen = (q) => afoot.some((x) => { const w = posNow(city, x); return Math.hypot(w[0] - q.x, w[2] - q.z) < ALARM.reach.crash * 0.8; });
    const c = city.cars.find((q) => q.state === 'drive' && (q.kind === 'car' || q.kind === 'suv') && !q.police && !q.patrol && !q.emergency && !city.residents.some((x) => x.inCar === q) && seen(q));
    r = city.residents.find((q) => q.age === 'adult' && !q.ctl && !q.dead && !q.inCar && !q.felon);
    if (!c || !r) return { none: true };
    r.inCar = c;
  }
  const car = r.inCar;
  sim.world.events.push({ type: 'crash', pos: [car.x, city.S.y, car.z], time: sim.world.time, dv: 12, u0: 14, name: 'a car' });
  step(sim);
  const I = city.incidents.find((q) => q.kind === 'crash');
  return {
    I: I ? [I.kind, [...I.called].sort().join(','), I.hurt === r] : null,
    r: [r.ctl, r.inCar == null, r.cur?.place?.anim ?? null],
    car: [car.state, car.towAt != null],
    calls: city.events.filter((e) => e.type === 'call' || e.type === 'dispatch').map((e) => [e.type, e.service ?? null]),
    fled: city.residents.filter((q) => q.trip?.flee === I?.id).length,
  };
}

test('a car crash: a danger, nobody runs, onlookers, an ambulance and the police called; its driver hurt beside it, the wreck stopped; the graph the same as the code', { timeout: 600000 }, () => {
  const a = crashRun('code');
  assert.ok(!a.none, 'a resident at the wheel');
  assert.ok(a.I, 'a danger: crash');
  assert.ok(a.I[1].includes('ambulance') && a.I[1].includes('police'), `called: ${a.I[1]}`);
  assert.equal(a.I[2], true, `the hurt is its driver: ${JSON.stringify(a)}`);
  assert.deepEqual(a.r, ['hurt', true, 'downed'], 'out of his car, down');
  assert.deepEqual(a.car, ['stop', true], 'the wreck stopped, to be towed');
  assert.equal(a.fled, 0, 'nobody runs from a crash');
  assert.deepEqual(crashRun('code'), a, 'control: the code twice');
  assert.deepEqual(crashRun('graph'), a, 'the graph the same');
  // (a light knock: no danger)
  const { sim, city } = town({}, 15);
  step(sim); // (the city's reading of the world's events starts at its first step)
  sim.world.events.push({ type: 'crash', pos: [100, city.S.y, 100], time: 0, dv: ALARM.crash.dv * 0.5, name: 'a car' });
  step(sim);
  assert.ok(!city.incidents.some((q) => q.kind === 'crash'), 'under crash.dv: nothing');
});

test('a fall from height: a danger (onlookers, an ambulance); a light landing is none; your own landing hurts nobody else', { timeout: 300000 }, () => {
  const { sim, city } = town({}, 15, { player: [150, 0, 150] });
  step(sim); // (the city's reading of the world's events starts at its first step)
  sim.world.events.push({ type: 'impact', kind: 'landing', pos: [120, city.S.y, 140], speed: ALARM.fall.speed * 0.6, time: 0, name: 'a landing' });
  step(sim);
  assert.ok(!city.incidents.some((q) => q.kind === 'fall'), 'a light landing: nothing');
  sim.world.events.push({ type: 'impact', kind: 'landing', pos: [120, city.S.y, 140], speed: ALARM.fall.speed + 2, time: 0, name: 'a fall from the roof' });
  step(sim);
  const I = city.incidents.find((q) => q.kind === 'fall');
  assert.ok(I, 'a fall: a danger');
  assert.ok(I.called.has('ambulance'), 'an ambulance called');
  assert.equal(city.residents.filter((q) => q.trip?.flee === I.id).length, 0, 'nobody runs');
  sim.world.events.push({ type: 'ropeFall', pos: [60, city.S.y, 60], time: 0, name: 'fell from the rope' });
  step(sim);
  assert.ok(city.incidents.filter((q) => q.kind === 'fall').length === 2, 'a fall from a rope too');
  // (your landing: nobody else hurt)
  const hurt0 = city.residents.filter((q) => q.ctl === 'hurt').length;
  sim.world.events.push({ type: 'impact', kind: 'landing', pos: [150, city.S.y, 150], speed: ALARM.fall.speed + 2, time: 0, name: 'your landing' });
  step(sim);
  assert.equal(city.residents.filter((q) => q.ctl === 'hurt').length, hurt0, 'your own fall: nobody else down');
  assert.match(src('world/life/life.js'), /else if \(ev\.type === 'crash'\) crashDanger/);
});

/** Someone hurt out of doors, an ambulance called: its crew carry him to it, it drives him to the hospital. */
function ambulanceRun(driver) {
  const { sim, city } = town({ alarmDriver: driver, policeDriver: driver }, 15);
  city.opts.timeSpeed = 4;
  run(sim, 200);
  const r = city.residents.find((q) => !q.dead && !q.ctl && !q.inside && !q.inBus && !q.trip?.flee && q.trip?.legs?.[q.trip.li]?.kind !== 'drive' && q.age === 'adult');
  if (!r) return { none: true };
  const p = posNow(city, r).slice();
  // (the danger first: he, or someone near, calls; then he is down)
  const I = alarm(city, 'hurt', p, { why: `${r.name} hurt`, hurt: r });
  hurtResident(city, r, { why: 'hurt' });
  const seen = [];
  const stages = [];
  const J = () => city.ambulances?.find((q) => q.I === I);
  let job = null;
  for (let k = 0; k < 30000; k++) {
    step(sim);
    job ??= J();
    if (job && seen.at(-1) !== job.state) seen.push(job.state);
    if (I.flow && stages.at(-1) !== I.flow.stage) stages.push(I.flow.stage);
    if (r.ctl === 'hospital' || job?.state === 'done') break;
  }
  const hospital = city.layout.buildings.some((b) => b.kind === 'hospital');
  const events = sim.world.events.filter((e) => ['ambulanceThere', 'ambulanceLoaded', 'hospital'].includes(e.type)).map((e) => [e.type, f6(e.clock)]);
  return { seen, stages, ctl: r.ctl, hospital, events, ambulances: (city.ambulances ?? []).length, crew: city.agents?.filter((a) => a.role === 'paramedic').length ?? 0, taken: I.taken === r };
}

test('the ambulance loads the hurt: its crew out, first aid, the carry, into it, to the hospital; the graph told (taken); the same by the graph and the code', { timeout: 900000 }, () => {
  const a = ambulanceRun('code');
  assert.ok(!a.none, 'someone out of doors');
  // (far from the focus the crew are there at once: a stage of a step's moment may not be seen between two steps)
  // (WP-RESCUEGEAR, FEAT-467: the stretcher out of its back, put down by him, he lifted onto it)
  const ORDER = ['drive', 'fetch', 'toPatient', 'lower', 'toTreat', 'treat', 'transfer', 'lift', 'carry', 'load', 'toHospital', 'done'];
  for (const s of ['drive', 'fetch', 'lower', 'treat', 'transfer', 'lift', 'load', 'toHospital']) assert.ok(a.seen.includes(s), `${s}: ${a.seen.join(' → ')}`);
  assert.ok(a.seen.every((s, i) => i === 0 || ORDER.indexOf(s) > ORDER.indexOf(a.seen[i - 1])), `in order: ${a.seen.join(' → ')}`);
  assert.ok(!a.seen.includes('back'), 'he was carried');
  assert.ok(a.taken, 'he is the one taken');
  assert.deepEqual(a.events.map((e) => e[0]).slice(0, 2), ['ambulanceThere', 'ambulanceLoaded']);
  if (a.hospital) {
    assert.equal(a.ctl, 'hospital', 'in the hospital');
    assert.ok(a.events.some((e) => e[0] === 'hospital'));
  }
  assert.equal(a.crew, 0, 'the crew off the road with it');
  const b = ambulanceRun('code');
  assert.deepEqual(b, a, 'control: the code twice');
  const g = ambulanceRun('graph');
  assert.ok(g.stages.includes('taken'), `the danger's graph: ${g.stages.join(' → ')}`);
  delete g.stages;
  delete a.stages;
  assert.deepEqual(g, a, 'the graph the same as the code');
});

test('nobody to carry (the hurt gone, or the player): the crew treat on the spot and go back', { timeout: 600000 }, () => {
  const { sim, city } = town({}, 15);
  city.opts.timeSpeed = 4;
  run(sim, 200);
  // (where someone is out of doors: he calls)
  const r = city.residents.find((q) => !q.dead && !q.ctl && !q.inside && !q.inBus && q.trip?.legs?.[q.trip.li]?.kind !== 'drive');
  const I = alarm(city, 'fall', posNow(city, r).slice(), { why: 'a fall' });
  assert.ok(I.called.has('ambulance'), 'an ambulance called');
  let J = null;
  const seen = [];
  for (let k = 0; k < 30000; k++) {
    step(sim);
    J ??= city.ambulances?.find((q) => q.I === I);
    if (J && seen.at(-1) !== J.state) seen.push(J.state);
    if (J?.state === 'done') break;
  }
  assert.ok(J, 'an ambulance');
  assert.ok(seen.includes('treat') && seen.includes('back') && !seen.includes('carry'), seen.join(' → '));
});

/* ---------------- the riot's vandalism and fire-setting stages ---------------- */

test('the riot\'s graph: the rampage (windows, looting) and the fire-setting stages of their own; their flags', () => {
  assert.deepEqual(RIOT_PHASES, ['gathering', 'marching', 'rampage', 'fires', 'confront', 'dispersed']);
  const flags = Object.fromEntries(RIOT_RULES.phases.map((p) => [p.id, p.flags]));
  assert.ok(!flags.marching.includes('vandal') && !flags.marching.includes('burn'), 'marching: chants only');
  assert.ok(flags.rampage.includes('vandal') && !flags.rampage.includes('burn'), 'the rampage: smashing and looting');
  assert.ok(flags.fires.includes('burn') && flags.fires.includes('vandal'), 'the fires: and the rest');
  assert.ok(flags.confront.includes('burn') && flags.confront.includes('vandal'), 'at the line: as before');
  const F = riotFlow();
  assert.deepEqual(checkFlow(F), []);
  const edge = (id) => F.edges.find((e) => e.id === id);
  assert.deepEqual(edge('rampage').when, { inStage: RIOT.rampageAfter });
  assert.deepEqual(edge('fires').when, { inStage: RIOT.firesAfter });
  for (const id of ['line3', 'line4']) assert.deepEqual(edge(id).when, { event: 'policeLine' });
  // (it runs: gathering → marching → rampage → fires)
  const R = newFlowRun(F, { strict: true });
  const ctx = { members: () => [], events: () => [], share: () => 1 };
  const go = (s) => {
    for (let t = 0; t < s; t += 0.5) stepFlowSettled(R, 0.5, ctx);
  };
  go(RIOT.gather + 1);
  assert.equal(R.stage, 'marching');
  go(RIOT.rampageAfter + 1);
  assert.equal(R.stage, 'rampage');
  assert.equal(R.flags.vandal, true);
  assert.equal(R.flags.burn, false);
  go(RIOT.firesAfter + 1);
  assert.equal(R.stage, 'fires');
  assert.equal(R.flags.burn, true);
});

/** A riot played out: the phase each vandalism and fire event came in. */
function riotVandalRun(driver) {
  const { sim, city } = town({ riotDriver: driver, alarmDriver: driver }, 15, { player: [150, 0, 150] });
  const riot = startRiot(sim, { at: [150, 0, 150], size: 30 });
  const phases = [];
  const by = [];
  let n = sim.world.events.length;
  for (let k = 0; k < 14000 && !riot.over; k++) {
    step(sim);
    if (phases.at(-1) !== riot.phase) phases.push(riot.phase);
    for (; n < sim.world.events.length; n++) {
      const e = sim.world.events[n];
      if (['shopSmashed', 'shopLooted', 'carBurning', 'binBurning'].includes(e.type)) by.push([e.type, riot.phase, f6(e.clock - riot.t0)]);
    }
  }
  return { phases, by };
}

test('a riot: nothing smashed while it only marches; windows and looting from the rampage; fires from the fire-setting on; the graph the same as the code', { timeout: 900000 }, () => {
  const a = riotVandalRun('code');
  assert.deepEqual(a.phases.slice(0, 2), ['gathering', 'marching']);
  for (const [type, phase] of a.by) {
    assert.ok(phase !== 'gathering' && phase !== 'marching', `${type} in ${phase}`);
    if (type === 'carBurning' || type === 'binBurning') assert.ok(['fires', 'confront'].includes(phase), `${type} in ${phase}`);
    if (phase === 'rampage') assert.ok(type === 'shopSmashed' || type === 'shopLooted', `${type} in the rampage`);
  }
  const g = riotVandalRun('graph');
  assert.deepEqual(g, a, 'the graph the same');
  // (riotDoing reads the stage's flags)
  assert.equal(riotDoing({ phase: 'rampage' }, 'vandal'), true);
  assert.equal(riotDoing({ phase: 'rampage' }, 'burn'), false);
  assert.equal(riotDoing({ phase: 'fires' }, 'burn'), true);
});
