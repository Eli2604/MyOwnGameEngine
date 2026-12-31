import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newFlowRun, stepFlowSettled, flowGate, flowTell, checkFlow } from '../src/ai/groupFlow.js';
import { FLOW_PRESETS, CITY_MACHINES, policeFlow, apesFlow, alarmFlow, cityFlow, setCityFlow, adoptCityFlows, machineRun } from '../src/ai/groupFlowPresets.js';
import { flowInstances, stageOfCrime } from '../src/ai/groupFlowWatch.js';
import { flowHost, flowDriver } from '../src/sim/flowHost.js';
import { cityLife, stepCity, setCityTime, weekday, posNow, alarm, ALARM } from '../src/world/life/life.js';
import { cityLayout } from '../src/world/gen/city/layout.js';
import { commitCrime, policeCall, startSpeeding, speederSeen, SPEEDER } from '../src/world/life/police.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { spawnApeTroop, stepApes } from '../src/sim/apes.js';
import { emitSound } from '../src/ai/perception.js';
import { stepCars } from '../src/sim/cars.js';
import { seedSim } from '../src/sim/rng.js';
import POLICE_RULES from '../src/files/rules/police.json' with { type: 'json' };
import APE_RULES from '../src/files/rules/apes.json' with { type: 'json' };
import WOLF_RULES from '../src/files/rules/wolfPack.json' with { type: 'json' };
import HERD_RULES from '../src/files/rules/herds.json' with { type: 'json' };
import ALARM_RULES from '../src/files/rules/cityAlarm.json' with { type: 'json' };

/**
 * WP-GROUPFLOW3 (FEAT-449 stage 3): the police (and its car chase) and the apes' troops run from their graphs
 * (police.json, apes.json driver 'graph'): the choices the graph's (ai/groupFlow.js flowGate), the outcomes told
 * (flowTell); the same crimes, chases and troops as their code (driver 'code'), step by step, with a code-against-code
 * control. The wolves, the herds and the gangs stay their code's (FLOW_PRESETS[id].why). New in the city: onlookers who
 * stop and watch a danger, an ambulance called to the hurt, a speeder seen by a patrol and chased.
 */
const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const f6 = (v) => (Number.isFinite(v) ? +v.toFixed(6) : v);
const STAGE_OF = new Map(POLICE_RULES.stages.flatMap((s) => s.states.map((q) => [q, s.id])));

/* ---------------- the presets and the switches ---------------- */

test('the drivers: police and apes run from their graphs; wolves, herds and gangs their code\'s, each saying why', () => {
  assert.deepEqual(CITY_MACHINES, ['riot', 'alarm', 'police', 'apes']);
  assert.equal(POLICE_RULES.driver, 'graph');
  assert.equal(APE_RULES.driver, 'graph');
  assert.equal(WOLF_RULES.driver, 'code');
  assert.equal(HERD_RULES.driver, 'code');
  for (const id of ['gangs', 'wolves', 'herd']) {
    assert.ok(!FLOW_PRESETS[id].machine, `${id}: not run from its graph`);
    assert.ok(FLOW_PRESETS[id].why?.length > 40, `${id}: why not`);
  }
  for (const id of CITY_MACHINES) assert.ok(FLOW_PRESETS[id].runs, `${id}: what it runs, in words`);
  assert.equal(setCityFlow('wolves', FLOW_PRESETS.wolves.make()), false, 'the wolves: no copy drives them');
  // (the sim reaches the graphs through its hook, set when the presets load)
  const H = flowHost();
  assert.ok(H && typeof H.run === 'function' && typeof H.gate === 'function' && typeof H.tell === 'function');
  assert.equal(flowDriver({}, 'apes', APE_RULES), 'graph');
  assert.equal(flowDriver({ flowDrivers: { apes: 'code' } }, 'apes', APE_RULES), 'code');
  assert.equal(flowDriver({}, 'wolves', WOLF_RULES), 'code');
  // (sound, and their links the code's moments)
  for (const F of [policeFlow(), apesFlow(), alarmFlow()]) assert.deepEqual(checkFlow(F), [], F.preset);
  const P = policeFlow();
  for (const e of P.edges) assert.ok(e.when.event, `police ${e.id}: on a moment of the code`);
  const has = (from, ev, to) => P.edges.some((e) => e.from === from && e.to === to && e.when.event === ev);
  // (every move of the code's crime from stage to stage has its link)
  for (const [from, ev, to] of [
    ['crime', 'callPolice', 'reported'], ['crime', 'speeder', 'pursuit'], ['reported', 'dispatch', 'dispatched'], ['reported', 'pursuit', 'pursuit'],
    ['dispatched', 'policeOnScene', 'onScene'], ['pursuit', 'policeOnScene', 'onScene'], ['pursuit', 'pursuitLost', 'lost'],
    ['onScene', 'policeChase', 'footChase'], ['lost', 'policeChase', 'footChase'], ['closed', 'policeChase', 'footChase'], ['footChase', 'lostOnFoot', 'lost'],
    ['footChase', 'arrest', 'arrested'], ['lost', 'arrest', 'arrested'], ['onScene', 'arrest', 'arrested'], ['closed', 'arrest', 'arrested'],
    ['onScene', 'report', 'closed'], ['footChase', 'report', 'closed'], ['lost', 'report', 'closed'],
  ]) assert.ok(has(from, ev, to), `police: ${from} → ${to} on ${ev}`);
  const A = apesFlow();
  assert.deepEqual(A.stages.map((s) => s.id), APE_RULES.modes.map((m) => m.id));
  assert.ok(A.rules.some((r) => r.on.event === 'fright' && r.do[0].stage === 'flee'), 'a fright: flight from any stage');
  const A2 = JSON.parse(JSON.stringify(APE_RULES));
  A2.ape.alertAt = 40;
  assert.match(apesFlow(A2).edges.find((e) => e.id === 'man1').label, /40 m/, 'a number changed in apes.json shows in the graph');
  // (the code's crime states: each police.json's; the troop's modes: each apes.json's)
  const states = new Set([...src('world/life/police.js').matchAll(/crimeTo\(city, C, '(\w+)'/g), ...src('world/life/police.js').matchAll(/C\.state = '(\w+)'/g)].map((m) => m[1]));
  for (const s of states) assert.ok(STAGE_OF.has(s), `police.json names ${s}`);
  const modes = new Set([...src('sim/apes.js').matchAll(/troopTo\(sim, T, '(\w+)'/g)].map((m) => m[1]));
  assert.ok(modes.size >= 4);
  for (const m of modes) assert.ok(APE_RULES.modes.some((q) => q.id === m), `apes.json names ${m}`);
});

test('flowGate and flowTell: a choice taken only where the graph has its link; an outcome told; the run on its own clock', () => {
  const G = {
    version: 1,
    start: 'a',
    stages: [{ id: 'a', rules: [] }, { id: 'b', rules: [{ id: 'in', on: { start: true }, do: [{ set: { flags: { inB: true } } }] }] }, { id: 'c', rules: [] }],
    rules: [],
    edges: [{ id: 'ab', from: 'a', to: 'b', when: { event: 'go' } }, { id: 'bc', from: 'b', to: 'c', when: { event: 'done' } }],
  };
  const F = newFlowRun(G, { strict: true });
  F.clock = 10;
  stepFlowSettled(F, 0, {});
  assert.equal(flowGate(F, 12, 'other', 'b'), false, 'no link for it: not taken');
  assert.equal(F.stage, 'a');
  assert.equal(flowGate(F, 13, 'go', 'b'), true);
  assert.equal(F.flags.inB, true, 'its start rules run (settled)');
  assert.equal(F.clock, 13);
  assert.equal(F.t, 3, 'on its own clock');
  assert.equal(flowGate(F, 14, 'go', 'b'), true, 'there already');
  flowTell(F, 15, 'done');
  assert.equal(F.stage, 'c');
  // (a machine's run: started at its time, stepped once: a link can be taken at once)
  const R = machineRun('police', 3, 100);
  assert.equal(R.stage, 'crime');
  assert.equal(R.clock, 100);
  assert.equal(flowGate(R, 100, 'callPolice', 'reported'), true);
});

/* ---------------- the police run by its graph: the same as the code ---------------- */

const fakeSim = (player = null) => ({
  world: { enemies: [], cars: [], events: [], noises: [], doors: [], time: 0 },
  weather: { time: 15, day: 100, year: 2026, clock: 'fixed' },
  ai: player ? { player: { p: player } } : null,
});
function town(opts, hour = 23) {
  seedSim(1);
  const sim = fakeSim();
  const city = cityLife(sim, cityLayout({ seed: 7, size: [300, 300] }), { residents: 300, cars: 90, seed: 3, physics: false, riotDriver: 'code', alarmDriver: 'code', ...opts });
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

/** A car stolen and a call about an assault with its suspect about, played out: the crimes, the units, the events. */
function policeRun(driver, steps = 9000) {
  const { sim, city } = town({ policeDriver: driver, speeders: false }, 19);
  const P = city.police;
  const felon = P.felons[0];
  const C1 = commitCrime(city, felon, 'carTheft');
  const adult = (r) => r.age === 'adult' && !r.felon && !r.dead;
  const sus = city.residents.find((r) => adult(r) && !r.inside) ?? city.residents.find(adult);
  const by = city.residents.find((r) => r.age === 'adult' && r !== sus && !r.felon && !r.dead);
  if (sus) policeCall(city, { crime: 'assault', at: posNow(city, sus).slice(), by, suspect: sus });
  city.opts.timeSpeed = 4;
  const marks = [];
  const seen = new Set();
  const off = [];
  // (the states the calls left them in: a call is answered, a car sent, within the next step)
  for (const C of P.crimes) seen.add(C.state);
  for (let k = 0; k < steps; k++) {
    step(sim);
    for (const C of P.crimes) {
      seen.add(C.state);
      if (C.flow && C.flow.stage !== STAGE_OF.get(C.state)) off.push(`${k}: crime ${C.id} ${C.state} but its graph in ${C.flow.stage}`);
    }
    if (k % 50 === 0) {
      marks.push([
        k,
        P.crimes.map((C) => [C.id, C.kind, C.state, C.closed, !!C.caught, C.unit?.id ?? null, C.pursuit?.state ?? null, C.pursuit?.how ?? null]),
        P.units.map((u) => [u.id, u.state, f6(u.car.x), f6(u.car.z)]),
      ]);
    }
  }
  const events = sim.world.events.filter((e) => e.clock != null).map((e) => [e.type, f6(e.clock)]);
  return { marks, events, seen: [...seen].sort(), off: off.slice(0, 5), flows: P.crimes.filter((C) => C.flow).length, C1: !!C1, sus: !!sus };
}

test('the police run by its graph (police.json driver graph, the preset): the same calls, cars, chases and arrests as the code, step by step', { timeout: 1800000 }, () => {
  const a = policeRun('code');
  const b = policeRun('code');
  assert.deepEqual(b, a, 'control: the code twice, the same (else the city is not repeatable here: the comparison means nothing)');
  assert.ok(a.C1 && a.sus, 'a car to steal, a suspect about');
  assert.equal(a.flows, 0, 'the code: no graphs');
  // (onScene may last less than a step: a suspect out in sight as the car arrives is chased on foot in the same step
  // (police.js onScene, then stepUnit); its moment, policeOnScene, is in the events all the same)
  assert.ok(a.seen.includes('reported'), `the code's crimes went reported (${a.seen.join(', ')})`);
  assert.ok(a.seen.includes('onScene') || a.events.some(([type]) => type === 'policeOnScene'), `the code's crimes went onScene (${a.seen.join(', ')})`);
  assert.ok(a.seen.includes('assigned') || a.seen.includes('pursuit'), 'a patrol car sent');
  const g = policeRun('graph');
  assert.ok(g.flows >= 2, 'each crime its graph');
  assert.deepEqual(g.off, [], 'each crime\'s graph in the stage of its state, every step');
  assert.deepEqual(g.seen, a.seen, 'the same states');
  assert.deepEqual(g.events, a.events, 'the same events, at the same clock');
  for (let k = 0; k < a.marks.length; k++) assert.deepEqual(g.marks[k], a.marks[k], `the same at step ${a.marks[k][0]}`);
});

test('a group\'s copy of the police graph drives the police: without the chase on foot nobody is run down', { timeout: 900000 }, () => {
  const copy = policeFlow();
  delete copy.readOnly;
  delete copy.preset;
  copy.edges = copy.edges.filter((e) => !e.id.startsWith('seen'));
  copy.drives = 'police';
  adoptCityFlows([{ behaviour: { graph: copy } }]);
  try {
    const g = policeRun('graph', 6000);
    assert.ok(!g.seen.includes('chase'), `no chase on foot (${g.seen.join(', ')})`);
    assert.ok(!g.events.some((e) => e[0] === 'policeChase'));
    assert.ok(g.seen.includes('reported'), 'still called in');
  } finally {
    adoptCityFlows([]);
  }
});

/* ---------------- a speeder ---------------- */

/** A car made a speeder and seen by a patrol car: the chase, the stop, the ticket, his way on. */
function speederRun(driver) {
  const { sim, city } = town({ policeDriver: driver, speeders: false }, 11);
  for (let k = 0; k < 400; k++) step(sim);
  const P = city.police;
  const u = P.units.find((q) => q.kind === 'patrol' && q.state === 'patrol');
  const c = city.cars.find((q) => q.state === 'drive' && (q.kind === 'car' || q.kind === 'suv') && q.dest && !q.police && !q.patrol && !q.emergency);
  if (!u || !c) return { none: true };
  startSpeeding(city, c);
  const vf = c.vf;
  const C = speederSeen(city, u, c);
  const trace = [];
  let k = 0;
  for (; k < 20000 && C && !((C.closed || C.state === 'lost') && u.state === 'patrol'); k++) {
    step(sim);
    if (k % 25 === 0) trace.push([k, C.state, C.pursuit?.state ?? null, C.pursuit?.how ?? null, c.state, f6(c.x), f6(c.z), u.state]);
  }
  for (let j = 0; j < 600; j++) step(sim);
  const events = sim.world.events.filter((e) => e.clock != null && ['speeder', 'pursuit', 'pursuitEnd', 'pursuitLost', 'policeOnScene', 'report'].includes(e.type)).map((e) => [e.type, f6(e.clock)]);
  return { vf, C: !!C, state: C?.state ?? null, how: C?.pursuit?.how ?? null, stopped: C?.pursuit?.state ?? null, towAt: c.towAt ?? null, carState: c.state, speeding: !!c.speeding, trace, events, flow: C?.flow?.stage ?? null };
}

test('a speeder seen by a patrol car and chased: stopped, the ticket written, he drives on; the graph the same as the code', { timeout: 900000 }, () => {
  const a = speederRun('code');
  assert.ok(!a.none, 'a patrol car and a car on the road');
  assert.equal(a.vf, SPEEDER.vf, 'too fast: SPEEDER.vf × the limit');
  assert.ok(a.C, 'a crime: speeding');
  assert.ok(a.events.some((e) => e[0] === 'speeder') && a.events.some((e) => e[0] === 'pursuit'), 'seen, and chased');
  if (a.stopped === 'stopped') {
    assert.ok(['pulledOver', 'boxed', 'roadblock', 'pit', 'parked'].includes(a.how), a.how);
    assert.equal(a.state, 'report', 'the ticket written');
    assert.ok(a.events.some((e) => e[0] === 'report'));
    assert.equal(a.towAt, null, 'his car not towed');
    assert.equal(a.speeding, false, 'at his normal pace again');
    assert.notEqual(a.carState, 'stop', `on his way again (${a.carState})`);
  } else assert.equal(a.stopped, 'lost', 'or he got away');
  const b = speederRun('code');
  assert.deepEqual(b, a, 'control: the code twice, the same');
  const g = speederRun('graph');
  assert.equal(g.flow, STAGE_OF.get(a.state), 'its graph in the stage of its state');
  delete g.flow;
  delete a.flow;
  assert.deepEqual(g, a, 'the graph: the same chase, stop and ticket');
});

test('speeders come now and then (SPEEDER.every); a copy of the graph without the link to the chase lets them go', { timeout: 600000 }, () => {
  const was = SPEEDER.every;
  SPEEDER.every = 20;
  try {
    const { sim, city } = town({ policeDriver: 'graph' }, 11);
    let sped = 0;
    for (let k = 0; k < 1200; k++) {
      step(sim);
      sped = Math.max(sped, city.cars.filter((c) => c.speeding).length);
    }
    assert.ok(sped >= 1, 'a car drove too fast');
    assert.ok(city.cars.every((c) => !c.speeding || c.vf === SPEEDER.vf));
  } finally {
    SPEEDER.every = was;
  }
  const copy = policeFlow();
  delete copy.readOnly;
  delete copy.preset;
  copy.edges = copy.edges.filter((e) => e.id !== 'speeder');
  setCityFlow('police', copy);
  try {
    const { sim, city } = town({ policeDriver: 'graph', speeders: false }, 11);
    for (let k = 0; k < 400; k++) step(sim);
    const u = city.police.units.find((q) => q.kind === 'patrol');
    const c = city.cars.find((q) => q.state === 'drive' && q.kind === 'car' && q.dest && !q.police);
    assert.ok(u && c);
    startSpeeding(city, c);
    assert.equal(speederSeen(city, u, c), null, 'no chase: the copy has no link for it');
    assert.ok(!c.chased && u.state === 'patrol');
    assert.ok(!sim.world.events.some((e) => e.type === 'speeder'));
  } finally {
    setCityFlow('police', null);
  }
});

/* ---------------- onlookers and the ambulance ---------------- */

/** Dangers raised: who runs, who stops and watches, whom they call; the same by the graph and the code. */
function watchRun(driver) {
  const { sim, city } = town({ alarmDriver: driver, policeDriver: driver, speeders: false }, 15);
  const out = [];
  const snap = (tag, I) =>
    out.push([
      tag,
      city.residents.filter((r) => r.trip?.to?.kind === 'watching' || r.cur?.kind === 'watching').map((r) => [r.id, r.watching, f6(r.trip?.to?.place?.yaw ?? r.cur?.place?.yaw)]),
      city.residents.filter((r) => r.trip?.flee === I.id).length,
      city.events.filter((e) => e.type === 'call' || e.type === 'dispatch').map((e) => [e.type, e.service ?? null]),
      city.cars.filter((c) => c.kind === 'ambulance').length,
    ]);
  const I1 = alarm(city, 'fire', [120, city.S.y, 140], { why: 'fire' });
  snap('fire', I1);
  for (let k = 0; k < 100; k++) step(sim);
  // (someone hurt where a resident is out of doors, on foot: he is near enough to call)
  const afoot = (r) => !r.dead && !r.ctl && !r.inside && !r.inBus && !r.trip?.flee && r.trip?.legs?.[r.trip.li]?.kind !== 'drive';
  const r0 = city.residents.find((r) => afoot(r) && r.watching == null) ?? city.residents.find(afoot);
  const I2 = alarm(city, 'hurt', posNow(city, r0).slice(), { why: 'someone hurt' });
  snap('hurt', I2);
  for (let k = 0; k < 100; k++) step(sim);
  const I3 = alarm(city, 'explosion', [100, city.S.y, 200], { why: 'a blast' });
  snap('blast', I3);
  for (let k = 0; k < 300; k++) step(sim);
  snap('after', I3);
  return { out, I: [I1, I2, I3].map((I) => [I.kind, [...I.called].sort().join(','), I.flow?.stage ?? null]) };
}

test('onlookers stop and watch a danger from a distance; the hurt: nobody runs, an ambulance comes; the graph the same as the code', { timeout: 900000 }, () => {
  const a = watchRun('code');
  const [fire, hurt, blast] = a.out;
  assert.ok(fire[1].length >= 1, `someone stopped to watch the fire (${fire[1].length})`);
  assert.ok(fire[2] >= 1, 'those near it ran');
  assert.equal(hurt[2], 0, 'nobody runs from someone hurt');
  assert.ok(hurt[3].some(([t, s]) => t === 'call' && s === 'ambulance'), 'an ambulance called');
  assert.ok(hurt[3].some(([t, s]) => t === 'dispatch' && s === 'ambulance'), 'and sent');
  assert.ok(hurt[4] >= 1, 'on the road');
  assert.ok(blast[3].filter(([t, s]) => t === 'call' && s === 'ambulance').length >= 2, 'a blast: an ambulance too');
  assert.deepEqual(a.I.map((q) => q[0]), ['fire', 'hurt', 'explosion']);
  assert.ok(a.I[1][1].includes('ambulance'));
  const b = watchRun('code');
  assert.deepEqual(b.out, a.out, 'control: the code twice');
  const g = watchRun('graph');
  for (let k = 0; k < a.out.length; k++) assert.deepEqual(g.out[k], a.out[k], `the same: ${a.out[k][0]}`);
  assert.deepEqual(g.I.map((q) => q.slice(0, 2)), a.I.map((q) => q.slice(0, 2)));
  // (a copy without the onlookers' rule: nobody stops to watch)
  const A = alarmFlow();
  A.rules = A.rules.filter((r) => r.id !== 'watch');
  setCityFlow('alarm', A);
  try {
    const { city } = town({ alarmDriver: 'graph', speeders: false }, 15);
    alarm(city, 'fire', [120, city.S.y, 140], { why: 'fire' });
    assert.ok(!city.residents.some((r) => r.watching), 'no onlookers');
  } finally {
    setCityFlow('alarm', null);
  }
  assert.ok(ALARM.onlookers.kinds.includes('hurt') && ALARM.stay.includes('hurt'));
  assert.deepEqual(ALARM_RULES.alarm.services.hurt, ['ambulance']);
  assert.match(src('world/life/police.js'), /alarm\(city, 'hurt'/, 'an assault\'s victim: someone hurt');
});

/* ---------------- the apes run by their graph: the same as the code ---------------- */

const TREES = [[14, 12], [20, 26], [28, 14], [33, 28], [24, 20], [38, 18], [12, 30], [56, 20]];
function glade() {
  return createSimulation({
    world: { size: [64, 12, 40], h: 0.25, ground: 'grass' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: TREES.map(([x, z], k) => ({ type: 'tree', params: { species: 'oak', height: 8, crownRadius: 2.6, seed: k + 1 }, x, z, y: 'auto' })),
  });
}
/** A troop's day: foraging and moving on, a man near (the alert, the display), gone; a shot (flight); calm again. */
function apesRun(driver) {
  seedSim(1);
  const sim = glade();
  const w = sim.world;
  w.flowDrivers = { apes: driver };
  const T = spawnApeTroop(sim, { at: [22, 2, 20], species: 'gorilla', count: 7, range: 16, seed: 3 });
  const DT = 0.05;
  const marks = [];
  const stages = new Set();
  const off = [];
  let n = 0;
  const run = (secs, each) => {
    for (let t = 0; t < secs; t += DT) {
      w.time = (w.time ?? 0) + DT;
      w.noises = (w.noises ?? []).filter((q) => w.time - q.time < 2);
      each?.(t);
      stepApes(sim, DT);
      const L = T.leader;
      const want = T.mode === 'alarm' && L?.act?.kind === 'display' ? 'display' : T.mode;
      stages.add(want);
      if (T.flow && T.flow.stage !== want) off.push(`${f6(w.time)}: ${want} but its graph in ${T.flow.stage}`);
      if (n++ % 10 === 0) marks.push([f6(w.time), T.mode, L?.act?.kind ?? null, T.displays, T.charges, T.travels ?? 0, T.members.map((m) => [f6(m.p[0]), f6(m.p[2]), m.anim])]);
    }
  };
  run(80);
  const L = T.leader;
  sim.ai.player = { p: [L.p[0] + 20, L.p[1], L.p[2] + 1], isPlayer: true, speed: 0 };
  run(6);
  sim.ai.player.p = [L.p[0] + 11, L.p[1], L.p[2] + 1];
  run(25);
  sim.ai.player = null;
  run(15);
  run(12, (t) => {
    if (Math.round(t / DT) % 30 === 0 && t < 4) emitSound(w, { pos: [T.leader.p[0] - 15, 2, T.leader.p[2]], loudness_dB: 150, kind: 'gunshot' });
  });
  run(30);
  return { marks, stages: [...stages].sort(), off: off.slice(0, 5), flow: !!T.flow };
}

test('the apes run by their graph (apes.json driver graph, the preset): the same troop, alert, display, flight as the code, step by step', { timeout: 900000 }, () => {
  const a = apesRun('code');
  const b = apesRun('code');
  assert.deepEqual(b, a, 'control: the code twice, the same');
  assert.equal(a.flow, false);
  for (const s of ['forage', 'alarm', 'display', 'flee']) assert.ok(a.stages.includes(s), `the code's troop went ${s} (${a.stages.join(', ')})`);
  const g = apesRun('graph');
  assert.equal(g.flow, true, 'run by its graph');
  assert.deepEqual(g.off, [], 'its graph in the troop\'s stage, every step');
  assert.deepEqual(g.stages, a.stages);
  for (let k = 0; k < a.marks.length; k++) assert.deepEqual(g.marks[k], a.marks[k], `the same at ${a.marks[k][0]} s`);
  assert.equal(g.marks.length, a.marks.length);
});

test('a group\'s copy drives the apes: without the display the silverback only watches; 👁 Watch shows the troops\' and the crimes\' runs', { timeout: 600000 }, () => {
  const copy = apesFlow();
  delete copy.readOnly;
  delete copy.preset;
  copy.edges = copy.edges.filter((e) => e.id !== 'near');
  copy.drives = 'apes';
  adoptCityFlows([{ behaviour: { graph: copy } }]);
  try {
    assert.ok(!cityFlow('apes').edges.some((e) => e.id === 'near'));
    const g = apesRun('graph');
    assert.ok(!g.stages.includes('display'), `no display (${g.stages.join(', ')})`);
    assert.ok(g.stages.includes('alarm') && g.stages.includes('flee'), 'the alert and the flight still');
    assert.ok(g.marks.every((m) => m[3] === 0), 'no chest beat');
  } finally {
    adoptCityFlows([]);
  }
  // the watch: a troop and a crime driven by their graphs, their runs (the nodes that fire lit)
  const sim = glade();
  sim.world.flowDrivers = { apes: 'graph' };
  const T = spawnApeTroop(sim, { at: [22, 2, 20], species: 'gorilla', count: 4, range: 12, seed: 2 });
  const q = flowInstances(sim, 'apes');
  assert.equal(q.length, 1);
  assert.equal(q[0].flow, T.flow);
  assert.equal(q[0].stage, 'forage');
  const C = { id: 1, kind: 'burglary', state: 'reported', flow: machineRun('police', 1, 0) };
  flowGate(C.flow, 0, 'callPolice', 'reported');
  assert.equal(stageOfCrime(C), 'reported');
  const w = { time: 0, city: { t: 0, police: { crimes: [C] } } };
  assert.equal(flowInstances(w, 'police')[0].flow, C.flow);
});
