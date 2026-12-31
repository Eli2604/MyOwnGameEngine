import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { AGENT_PRESETS, normalizeAgent } from '../src/ai/agents.js';
import { GROUP_PRESETS, normalizeGroup, saveGroups, loadGroups } from '../src/ai/groups.js';
import { normalizeFlow, newFlowRun, stepFlow, stepFlowSettled, checkFlow, flowToGraph, graphToFlow } from '../src/ai/groupFlow.js';
import { FLOW_PRESETS, FLOW_CATS, CITY_MACHINES, riotFlow, alarmFlow, policeFlow, apesFlow, wolvesFlow, herdFlow, cityFlow, setCityFlow, adoptCityFlows, cityFlowSource } from '../src/ai/groupFlowPresets.js';
import { flowInstances, stageOfCrime } from '../src/ai/groupFlowWatch.js';
import { cityLife, stepCity, setCityTime, weekday, posNow, alarm, ALARM } from '../src/world/life/life.js';
import { cityLayout } from '../src/world/gen/city/layout.js';
import { startRiot, RIOT, riotDoing } from '../src/world/life/riot.js';
import { POLICE } from '../src/world/life/police.js';
import { PURSUIT } from '../src/ai/commanders/pursuit.js';
import { APE } from '../src/sim/apes.js';
import { WOLF } from '../src/sim/animalLife.js';
import { HERD } from '../src/sim/herds.js';
import { stepCars } from '../src/sim/cars.js';
import { seedSim } from '../src/sim/rng.js';
import RIOT_RULES from '../src/files/rules/riot.json' with { type: 'json' };
import ALARM_RULES from '../src/files/rules/cityAlarm.json' with { type: 'json' };
import POLICE_RULES from '../src/files/rules/police.json' with { type: 'json' };
import APE_RULES from '../src/files/rules/apes.json' with { type: 'json' };
import WOLF_RULES from '../src/files/rules/wolfPack.json' with { type: 'json' };
import HERD_RULES from '../src/files/rules/herds.json' with { type: 'json' };

/**
 * WP-GROUPFLOW2 (FEAT-449, stage 2 of the group behaviour graph): the city's and the animals' machines as read-only
 * preset graphs (ai/groupFlowPresets.js) from their rules files (the numbers moved out of the code unchanged), the
 * live view (ai/groupFlowWatch.js; the editor's 👁 Watch), and the riot and the danger-and-call run by their graphs
 * (riot.json, cityAlarm.json driver 'graph'): the same riot, the same residents' flight and calls as the code's own
 * (driver 'code'), step by step; a group's copy driving them.
 */
const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

test('the presets: each made from its rules file, read-only and sound, under City or Animals', () => {
  // (WP-GROUPGRAPH1: and the squad drills, test/groupGraph.test.js)
  assert.deepEqual(Object.keys(FLOW_CATS), ['city', 'animals', 'squad']);
  for (const [id, P] of Object.entries(FLOW_PRESETS)) {
    const F = P.make();
    assert.equal(F.readOnly, true, id);
    assert.equal(F.preset, id, id);
    assert.ok(FLOW_CATS[P.cat], `${id}: a heading`);
    assert.deepEqual(checkFlow(F), [], `${id}: sound`);
    assert.deepEqual(normalizeFlow(F), F, `${id}: normal`);
    // (its node graph and back: the same flow)
    assert.deepEqual(graphToFlow(flowToGraph(F)).flow, F, `${id}: graph round trip`);
    assert.ok(readFileSync(new URL(`../${P.rules}`, import.meta.url), 'utf8').length > 0, `${id}: its rules file`);
  }
  assert.deepEqual(Object.entries(FLOW_PRESETS).filter(([, P]) => P.cat === 'city').map(([k]) => k), ['riot', 'alarm', 'police', 'gangs']);
  assert.deepEqual(Object.entries(FLOW_PRESETS).filter(([, P]) => P.cat === 'animals').map(([k]) => k), ['apes', 'wolves', 'herd']);
  assert.deepEqual(CITY_MACHINES, ['riot', 'alarm', 'police', 'apes'], 'the city runs these by their graphs (the police and the apes since WP-GROUPFLOW3)');
  // (the stages: the rules files' lists)
  assert.deepEqual(alarmFlow().stages.map((s) => s.id), ALARM_RULES.stages.map((s) => s.id));
  assert.deepEqual(policeFlow().stages.map((s) => s.id), POLICE_RULES.stages.map((s) => s.id));
  assert.deepEqual(apesFlow().stages.map((s) => s.id), APE_RULES.modes.map((s) => s.id));
  assert.deepEqual(wolvesFlow().stages.map((s) => s.id), WOLF_RULES.stages.map((s) => s.id));
  assert.deepEqual(herdFlow().stages.map((s) => s.id), HERD_RULES.stages.map((s) => s.id));
  // (a number changed in its file shows in the graph)
  const R2 = JSON.parse(JSON.stringify(RIOT_RULES));
  R2.riot.gather = 33;
  assert.deepEqual(riotFlow(R2).edges.find((e) => e.id === 'marches').when, { inStage: 33 });
  const A2 = JSON.parse(JSON.stringify(APE_RULES));
  A2.ape.alertAt = 40;
  assert.match(apesFlow(A2).edges.find((e) => e.id === 'man1').label, /40 m/); // (its link the troop's moment since WP-GROUPFLOW3: { event: 'man' })
});

test('the code\'s states are the graphs\' stages: every C.state of the police, every T.mode of the apes, every riot phase', () => {
  const states = new Set([...src('world/life/police.js').matchAll(/C\.state = '(\w+)'/g), ...src('world/life/police.js').matchAll(/crimeTo\(city, C, '(\w+)'/g), ...src('ai/commanders/pursuit.js').matchAll(/C\.state = '(\w+)'/g)].map((m) => m[1]));
  for (const m of src('ai/commanders/pursuit.js').matchAll(/end\(city, C, P, '(\w+)'/g)) states.add(m[1]);
  const known = new Set(POLICE_RULES.stages.flatMap((s) => s.states));
  for (const s of states) assert.ok(known.has(s), `police.json names the crime state ${s}`);
  assert.equal(stageOfCrime({ state: 'reported' }), 'reported');
  assert.equal(stageOfCrime({ state: 'assigned' }), 'dispatched');
  assert.equal(stageOfCrime({ state: 'pursuit', pursuit: { state: 'chase' } }), 'pursuit');
  assert.equal(stageOfCrime({ state: 'chase' }), 'footChase');
  const modes = new Set([...src('sim/apes.js').matchAll(/T\.mode = '(\w+)'/g), ...src('sim/apes.js').matchAll(/troopTo\(sim, T, '(\w+)'/g)].map((m) => m[1]));
  const apeStages = new Set(APE_RULES.modes.map((m) => m.id));
  for (const m of modes) assert.ok(apeStages.has(m), `apes.json names the troop's mode ${m}`);
});

test('the numbers moved into the rules files unchanged', () => {
  assert.deepEqual(POLICE, { patrols: { day: 2, night: 4 }, shifts: [6, 14, 22], felons: 0.03, crimeOdds: 0.02, walk: 1.5, run: 4.4, sight: 28, catchD: 1.2, surrender: 0.65, question: 40, search: 150, report: 60, custody: 12 * 3600, lose: 25 });
  assert.deepEqual(PURSUIT, { replan: 1.5, ahead: 40, box: 12, block: 16, pitGap: 5.5, pitV: [4, 24], pitHold: 2, pitAfter: 12, lose: 90, loseD: 350, maxT: 900, margin: 4, tow: 900, spin: 1.4, spinTurn: 2.6, pitKick: { yaw: 2.4, keep: 0.6, slide: 2 } });
  assert.equal(APE.alertAt, 24);
  assert.equal(APE.displayAt, 14);
  assert.equal(APE.stopShort, 2.6);
  assert.equal(APE.calm, 18);
  assert.equal(APE.fireAt, 12);
  assert.equal(APE.follow, 5);
  assert.equal(APE.dt, 1 / 20);
  assert.deepEqual(APE.species.gorilla, { label: 'Gorilla (western lowland)', shoulder: 1.05, kg: 160, walk: 1.1, run: 6.5, climb: 0.7, waterShy: 0.3, bough: 0.05 });
  assert.deepEqual([APE.frightDb, APE.frightReach, APE.alarmHold, APE.travelFor], [110, 90, 6, 60]);
  assert.deepEqual([WOLF.range, WOLF.shy, WOLF.bite, WOLF.pullDown, WOLF.preyFor, WOLF.preyFlees], [70, 28, 1.4, 5, 30, 1.3]);
  assert.deepEqual([HERD.alertHold, HERD.herdLook, HERD.spread, HERD.beat, HERD.reach], [5, 4, 30, 0.15, 90]);
  // (WP-GROUPFLOW6: a crash and a fall dangers of their own)
  assert.deepEqual(ALARM.reach, { explosion: 90, gunfire: 110, riot: 70, fire: 35, crash: 40, fall: 30, other: 35 });
  assert.deepEqual([ALARM.same, ALARM.sameFor, ALARM.refleeAfter, ALARM.riotRun, ALARM.dangerFor], [25, 600, 120, 25, 2700]);
  assert.equal(RIOT.fewest, 3);
  // (none of them left in the code)
  assert.ok(!/PACK_RANGE = 70/.test(src('sim/animalLife.js')));
  assert.ok(!/alertAt: 24/.test(src('sim/apes.js')));
  assert.ok(!/kind === 'gunfire' \? 110/.test(src('world/life/life.js')));
});

test('the graph run strictly: a time crossed, not reached (the city\'s own tests)', () => {
  const F = { version: 1, start: 'a', stages: [{ id: 'a', rules: [] }, { id: 'b', rules: [] }], rules: [], edges: [{ id: 'e', from: 'a', to: 'b', when: { inStage: 1 } }] };
  const loose = newFlowRun(F), strict = newFlowRun(F, { strict: true });
  for (const R of [loose, strict]) stepFlow(R, 0, {});
  for (const R of [loose, strict]) stepFlow(R, 1, {});
  assert.equal(loose.stage, 'b', 'reached');
  assert.equal(strict.stage, 'a', 'not yet crossed');
  stepFlow(strict, 0.25, {});
  assert.equal(strict.stage, 'b');
  // (settled: the new stage's start rules run in the same step; the acts that fired in F.did)
  const G = { version: 1, start: 'a', stages: [{ id: 'a', rules: [] }, { id: 'b', rules: [{ id: 'go', on: { start: true }, do: [{ hold: true }, { set: { flags: { b: true } } }] }] }], rules: [], edges: [{ id: 'e', from: 'a', to: 'b', when: { event: 'go' } }] };
  const R = newFlowRun(G);
  stepFlow(R, 0, {});
  const { did } = stepFlowSettled(R, 0.1, { events: () => [{ type: 'go' }] });
  assert.equal(R.stage, 'b');
  assert.equal(R.flags.b, true);
  assert.deepEqual(did, [{ hold: true }]);
});

/* ---------------- the city run by its graphs: the same as the code's ---------------- */

const fakeSim = (player = null) => ({
  world: { enemies: [], cars: [], events: [], noises: [], doors: [], time: 0 },
  weather: { time: 15, day: 100, year: 2026, clock: 'fixed' },
  ai: player ? { player: { p: player } } : null,
});
function town(drivers) {
  seedSim(1);
  const sim = fakeSim([150, 0, 150]);
  const city = cityLife(sim, cityLayout({ seed: 7, size: [300, 300] }), { residents: 300, cars: 90, seed: 3, physics: false, ...drivers });
  let d = 120;
  while (weekday(city, d) !== 6) d++;
  setCityTime(city, 15, d);
  for (const r of city.police?.felons ?? []) r.nextCrime = Infinity;
  return { sim, city };
}
const step = (sim, dt = 0.1) => {
  stepCity(sim, dt);
  stepCars(sim, dt);
  sim.world.time += dt;
};
const f6 = (v) => (Number.isFinite(v) ? +v.toFixed(6) : v);
/** A riot played out, its state every 20 steps: what the comparison compares. */
function riotRun(driver) {
  const { sim, city } = town({ riotDriver: driver, alarmDriver: driver });
  const riot = startRiot(sim, { at: [150, 0, 150], size: 30 });
  const marks = [];
  const phases = [];
  for (let k = 0; k < 14000 && !riot.over; k++) {
    step(sim);
    if (phases.at(-1) !== riot.phase) phases.push(riot.phase);
    if (k % 20 === 0) marks.push([k, riot.phase, riot.centre.map(f6), riot.crowd.length, riot.crowd.map((a) => [a.state, f6(a.p[0]), f6(a.p[2])]), riot.arrests, riot.police.length, f6(riot.line?.s ?? null), f6(riot.morale), riot.called, ['march', 'chant', 'vandal', 'disperse'].map((q) => riotDoing(riot, q))]);
  }
  const events = sim.world.events.filter((e) => e.clock != null).map((e) => [e.type, f6(e.clock - riot.t0)]);
  return { marks, phases, events, over: riot.over, flow: !!riot.flow, end: f6(riot.endT - riot.t0) };
}

test('a riot run by its graph (riot.json driver graph, the preset) is the riot the code runs: the same phases, crowd, police, events, step by step', { timeout: 900000 }, () => {
  const a = riotRun('code');
  const b = riotRun('code');
  assert.deepEqual(b, a, 'control: the code twice, the same (else the city is not repeatable here: the comparison means nothing)');
  const g = riotRun('graph');
  assert.equal(g.flow, true, 'run by the graph');
  assert.equal(a.flow, false);
  assert.ok(a.over, 'the riot played out');
  // (WP-GROUPFLOW6: the police line may form before the fires, or the rampage: the phases the riot went through, in order)
  const order = RIOT_RULES.phases.map((p) => p.id);
  assert.deepEqual([a.phases[0], a.phases[1], a.phases.at(-1)], ['gathering', 'marching', 'dispersed'], a.phases.join(' → '));
  assert.ok(a.phases.includes('confront'), 'the police line');
  assert.ok(a.phases.every((p, i) => i === 0 || order.indexOf(p) > order.indexOf(a.phases[i - 1])), `in order: ${a.phases.join(' → ')}`);
  assert.deepEqual(g.phases, a.phases, 'the same phases');
  assert.deepEqual(g.events, a.events, 'the same events, at the same clock');
  assert.equal(g.end, a.end, 'over at the same time');
  for (let k = 0; k < a.marks.length; k++) assert.deepEqual(g.marks[k], a.marks[k], `the same at step ${a.marks[k][0]}`);
  assert.equal(g.marks.length, a.marks.length);
});

/** Dangers raised in the town and played a minute: who ran, who went in, the calls. */
function alarmRun(driver) {
  const { sim, city } = town({ riotDriver: driver, alarmDriver: driver });
  const out = [];
  const snap = (tag) =>
    out.push([
      tag,
      city.residents.map((r) => [r.trip?.flee ?? null, r.trip?.to?.kind ?? null, r.shelterFrom ?? null, ...posNow(city, r).map(f6)]),
      city.events.filter((e) => e.type === 'call' || e.type === 'callPolice' || e.type === 'dispatch' || e.type === 'incident').map((e) => [e.type, e.service ?? e.crime ?? e.kind ?? null]),
      city.incidents.map((I) => [I.kind, [...I.called].sort().join(','), I.callN ?? 0]),
    ]);
  alarm(city, 'fire', [120, city.S.y, 140], { r: 80, why: 'fire' });
  snap('fire');
  for (let k = 0; k < 100; k++) step(sim);
  alarm(city, 'explosion', [180, city.S.y, 160], { why: 'a blast' });
  alarm(city, 'gunfire', [100, city.S.y, 200], { why: 'gunfire' });
  snap('blast, gunfire');
  for (let k = 0; k < 100; k++) step(sim);
  alarm(city, 'fire', [121, city.S.y, 141], { why: 'fire' }); // (the same fire again)
  alarm(city, 'riot', [150, city.S.y, 150], { r: 70, noCall: true, why: 'riot' });
  snap('again, riot');
  for (let k = 0; k < 400; k++) step(sim);
  snap('after');
  return { out, flows: city.incidents.map((I) => I.flow?.stage ?? null) };
}

test('the dangers run by their graph (cityAlarm.json driver graph, the preset): the same residents run or go in, the same calls, as the code', { timeout: 600000 }, () => {
  const a = alarmRun('code');
  const b = alarmRun('code');
  assert.deepEqual(b.out, a.out, 'control: the code twice, the same');
  const g = alarmRun('graph');
  assert.ok(a.out[0][1].some((q) => q[0] != null), 'someone ran from the fire');
  assert.ok(a.out[0][2].some((q) => q[0] === 'call' && q[1] === 'fire'), 'the fire brigade called');
  for (let k = 0; k < a.out.length; k++) assert.deepEqual(g.out[k], a.out[k], `the same: ${a.out[k][0]}`);
  assert.ok(a.flows.every((s) => s === null), 'the code: no graphs');
  assert.ok(g.flows.every((s) => s === 'called' || s === 'danger'), `the graphs' stages: ${g.flows.join(', ')}`);
  assert.ok(g.flows.includes('called'), 'a call made: help on the way');
});

test('a group\'s copy drives the city: the riot marches when the copy says; a danger nobody runs from', { timeout: 300000 }, () => {
  const copy = riotFlow();
  delete copy.readOnly;
  delete copy.preset;
  copy.edges.find((e) => e.id === 'marches').when = { inStage: 10 };
  copy.drives = 'riot';
  adoptCityFlows([{ behaviour: { graph: copy } }]);
  assert.equal(cityFlowSource('riot'), 'copy');
  assert.equal(cityFlowSource('alarm'), 'preset');
  assert.deepEqual(cityFlow('riot').edges.find((e) => e.id === 'marches').when, { inStage: 10 });
  try {
    const { sim, city } = town({ riotDriver: 'graph', alarmDriver: 'graph' });
    const riot = startRiot(sim, { at: [150, 0, 150], size: 20 });
    for (let k = 0; k < 120; k++) step(sim);
    assert.equal(riot.phase, 'marching', 'after 10 s, as the copy says (the preset: 60 s)');
    assert.equal(riotDoing(riot, 'march'), true);
    // a danger whose graph has no run rule: nobody runs, the call still made
    const A = alarmFlow();
    A.rules = A.rules.filter((r) => r.id !== 'run');
    setCityFlow('alarm', A);
    const I = alarm(city, 'fire', [120, city.S.y, 140], { r: 80, why: 'fire' });
    assert.ok(!city.residents.some((r) => r.trip?.flee === I.id), 'nobody ran');
    assert.ok(I.called.has('fire'), 'the fire brigade called all the same');
  } finally {
    adoptCityFlows([]);
  }
  assert.equal(cityFlowSource('riot'), 'preset');
  assert.equal(setCityFlow('wolves', wolvesFlow()), false, 'the wolves not run by a graph (WP-GROUPFLOW3: FLOW_PRESETS.wolves.why)');
});

/* ---------------- the live view ---------------- */

test('watch: the world\'s machines in their graphs\' stages (the riot and the dangers by their runs; the rest by their code\'s state)', { timeout: 300000 }, () => {
  const { sim, city } = town({ riotDriver: 'graph', alarmDriver: 'graph' });
  const riot = startRiot(sim, { at: [150, 0, 150], size: 20 });
  for (let k = 0; k < 20; k++) step(sim);
  const R = flowInstances(sim, 'riot');
  assert.equal(R.length, 1);
  assert.equal(R[0].stage, riot.phase);
  assert.equal(R[0].flow, riot.flow, 'its run: the nodes that fire marked');
  const D = flowInstances(sim.world, 'alarm');
  assert.ok(D.length >= 1 && D.every((q) => ['danger', 'called', 'over'].includes(q.stage)), 'the riot\'s danger');
  const C = flowInstances(sim, 'police');
  assert.ok(C.some((q) => q.label.startsWith('riot')) || !city.police?.crimes.length, 'the riot called in, once called');
  // (the animals: their code's state as the graph's stage)
  const now = 100;
  const w = {
    time: now,
    apeTroops: [{ id: 1, species: 'gorilla', mode: 'alarm', leader: { act: { kind: 'display' } }, members: [{}, { dead: true }] }, { id: 2, mode: 'flee', members: [{}] }],
    packs: { grey: { key: 'grey', members: [{ hunting: true }, { anim: 'trot' }] }, den: { key: 'den', members: [{ asleep: true }] } },
    herds: { 'o1:deer': { key: 'o1:deer', members: [{ fear: { until: now + 5 }, anim: 'move' }, {}] }, 'o2:deer': { key: 'o2:deer', alert: { until: now + 2 }, members: [{}] } },
    enemies: [{ group: 'Reds', state: 'engage' }, { group: 'Blues', state: 'patrol' }, { group: 'Blues', state: 'flee' }],
  };
  assert.deepEqual(flowInstances(w, 'apes').map((q) => q.stage), ['display', 'flee']);
  assert.equal(flowInstances(w, 'apes')[0].label, 'A gorilla troop 1 (1)');
  assert.deepEqual(flowInstances(w, 'wolves').map((q) => q.stage), ['hunt', 'den']);
  assert.deepEqual(flowInstances(w, 'herd').map((q) => q.stage), ['flight', 'alert']);
  assert.deepEqual(flowInstances(w, 'gangs').map((q) => [q.id, q.stage]), [['group:Reds', 'fight'], ['group:Blues', 'flight']]);
  assert.deepEqual(flowInstances(null, 'riot'), []);
  // (every stage it names is one of its graph's)
  for (const id of ['apes', 'wolves', 'herd', 'gangs']) {
    const ids = new Set(FLOW_PRESETS[id].make().stages.map((s) => s.id));
    for (const q of flowInstances(w, id)) assert.ok(ids.has(q.stage), `${id}: ${q.stage}`);
  }
});

test('the editor: the presets under City and Animals; 👁 Watch marks the stage; a copy set to drive the city', async () => {
  installFakeDom();
  const { mountGroupsPanel } = await import('../src/editor/groups/panel.js');
  const m = new Map();
  const S = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  const agents = AGENT_PRESETS.map(normalizeAgent);
  saveGroups([normalizeGroup(GROUP_PRESETS.find((g) => g.id === 'preset-guards'))], S);
  const world = { time: 5, city: { t: 1000, riots: [{ id: 1, phase: 'marching', size: 10, crowd: [], arrests: 0 }], incidents: [], police: { crimes: [] } } };
  const box = document.createElement('div');
  document.body.append(box);
  const P = mountGroupsPanel(box, { groups: () => loadGroups(S), agents: () => agents, save: (L) => saveGroups(L, S), groupId: 'preset-guards', world: () => world });
  P.section('behaviour');
  const pick = P.el.flow.querySelector('[data-id="grpFlowPreset"]');
  assert.deepEqual(pick.children.filter((c) => c.tagName?.toLowerCase?.() === 'optgroup' || c.label).map((c) => c.label), ['City', 'Animals', 'Squad drills']);
  // the riot shown: 👁 Watch lists the riot running, its stage
  P.flow.preset('riot');
  assert.ok(P.el.flow.querySelector('[data-id="grpFlowWatch"]'), 'a watch button');
  assert.equal(P.flow.watch(true), true);
  assert.deepEqual(P.flow.watched().map((q) => [q.id, q.stage]), [['riot1', 'marching']]);
  assert.ok(P.el.flow.querySelector('[data-id="grpFlowWatchPick"]'), 'which of them');
  assert.match(P.el.flow.querySelector('[data-id="grpFlowNote"]').textContent, /Watching Riot 1/);
  P.flow.watch(false);
  assert.equal(P.flow.watching(), false);
  // copied in, then set to drive the city's riots: the city runs the copy
  P.el.flow.querySelector('[data-id="grpFlowAdopt"]').click();
  assert.ok(P.el.flow.querySelector('[data-id="grpFlowDrives"]'), 'the switch');
  P.flow.drives('riot');
  assert.equal(P.group().behaviour.graph.drives, 'riot');
  assert.equal(cityFlowSource('riot'), 'copy');
  P.undo();
  assert.equal(P.group().behaviour.graph.drives, undefined, 'one undo step');
  assert.equal(cityFlowSource('riot'), 'preset', 'undone: the preset drives again');
  P.redo();
  assert.equal(cityFlowSource('riot'), 'copy', 'redone');
  P.flow.drives('');
  assert.equal(cityFlowSource('riot'), 'preset');
  P.dispose();
  adoptCityFlows([]);
});
