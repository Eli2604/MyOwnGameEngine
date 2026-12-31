import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeFlow, flowToGraph, graphToFlow, newFlowRun, stepFlow, flowFromBehaviour } from '../src/ai/groupFlow.js';
import { FLOW_PRESETS, playFlowOf, drivesFlowOf, shapedLike, setSceneFlows, setCityFlow, cityFlow, cityFlowSource, machineRun } from '../src/ai/groupFlowPresets.js';
import { driveSquad } from '../src/ai/groupFlowPlay.js';
import { flowHost } from '../src/sim/flowHost.js';
import { stepGroupFlows, groupFlowsOf } from '../src/sim/groupFlows.js';
import { GROUP_PRESETS, groupParams, normalizeGroup } from '../src/ai/groups.js';
import { expandGroup } from '../src/models/groupExpand.js';
import RULES from '../src/files/rules/groupFlow.json' with { type: 'json' };

/**
 * WP-GROUPFLOW5 (FEAT-449 stage 5): the scenes' groups run the graph set on them in Play (sim/groupFlows.js), their
 * stages driving their squads', patrols' and herds' own AIs (ai/groupFlowPlay.js driveSquad, ai/enemies.js e.flowGo,
 * sim/animals.js scare and home); a group with no graph runs as before; a copy set to drive the city drives it while
 * its scene plays, editor or not (ai/groupFlowPresets.js setSceneFlows).
 */
const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const P = RULES.play;
const preset = (id) => JSON.parse(JSON.stringify(GROUP_PRESETS.find((g) => g.id === id)));
const withGraph = (G, graph) => ({ ...G, behaviour: { ...G.behaviour, graph } });

/** A graph: on entering 'calm' it holds; a threat seen within 25 m: flee it, call the 'Police', to 'run'. */
const SPOOK = {
  version: 1,
  start: 'calm',
  stages: [
    { id: 'calm', name: 'Calm', rules: [{ id: 'own', on: { start: true }, do: [{ behave: 'layers' }] }, { id: 'spot', on: { seen: 'threat', range: 25 }, do: [{ call: 'Police', msg: 'help' }, { stage: 'run' }] }] },
    { id: 'run', name: 'Run', rules: [{ id: 'away', on: { start: true }, do: [{ flee: 'threat', to: 40 }] }] },
  ],
  rules: [],
  edges: [],
};
/** A graph: on start the leader goes to the point (10, 0) round where the group was placed. */
const GO = { version: 1, start: 'go', stages: [{ id: 'go', name: 'Go', rules: [{ id: 'there', on: { start: true }, do: [{ move: 'point', at: [10, 0] }] }] }], rules: [], edges: [] };

/** A small world as the sim's step sees it (sim/groupFlows.js reads only these). */
function fakeSim(o = {}) {
  return {
    world: { time: 0, enemies: [], dogs: [], animals: [], props: [], events: [], noises: [], cars: [], heaters: [], ...o.world },
    ai: { player: o.player ?? null },
    squadMap: o.squadMap ?? new Map(),
  };
}
const run = (sim, secs, dt = 0.05) => {
  for (let t = 0; t < secs - 1e-9; t += dt) {
    sim.world.time += dt;
    stepGroupFlows(sim, dt);
  }
};

/* ---------------- the format ---------------- */

test('a graph keeps play: false and uses; the node graph carries play, an edit drops uses (the group\'s own copy then)', () => {
  const F = normalizeFlow({ ...GO, play: false, uses: 'herd' });
  assert.equal(F.play, false);
  assert.equal(F.uses, 'herd');
  assert.equal(normalizeFlow({ ...GO, play: true }).play, undefined, 'play true is the default: not written');
  const G = flowToGraph(F);
  assert.equal(G.play, false);
  const back = graphToFlow(G).flow;
  assert.equal(back.play, false);
  assert.equal(back.uses, undefined, 'a change made in the graph: no longer the preset by reference');
});

test('a point act is round ctx.origin (a scene\'s group); the arena\'s round 0, 0 as before', () => {
  const a = newFlowRun(GO);
  stepFlow(a, 0.1, {});
  assert.deepEqual(a.directive, { kind: 'move', to: [10, 0], run: false });
  const b = newFlowRun(GO);
  stepFlow(b, 0.1, { origin: [100, -50] });
  assert.deepEqual(b.directive, { kind: 'move', to: [110, -50], run: false });
});

/* ---------------- what a placed group runs ---------------- */

test('playFlowOf: no graph, play false or a copy driving the city: none (it runs as before); its own; a preset by reference', () => {
  const deer = normalizeGroup(preset('preset-deer'));
  assert.equal(playFlowOf(deer), null, 'no graph: as before');
  assert.equal(playFlowOf(normalizeGroup(withGraph(deer, { ...SPOOK, play: false }))), null);
  const own = playFlowOf(normalizeGroup(withGraph(deer, SPOOK)));
  assert.deepEqual(own.stages.map((s) => s.id), ['calm', 'run']);
  const riotCopy = { ...FLOW_PRESETS.riot.make(), drives: 'riot' };
  delete riotCopy.readOnly;
  const gang = normalizeGroup(withGraph(deer, riotCopy));
  assert.equal(playFlowOf(gang), null, 'a copy driving the city drives it, not the group');
  assert.equal(drivesFlowOf(gang).machine, 'riot');
  // (a preset by reference: made again from its rules file)
  const used = playFlowOf(normalizeGroup(withGraph(deer, { ...SPOOK, uses: 'herd' })));
  assert.equal(used.uses, 'herd');
  assert.deepEqual(used.stages.map((s) => s.id), FLOW_PRESETS.herd.make().stages.map((s) => s.id));
  assert.equal(used.readOnly, undefined);
  assert.ok(shapedLike(FLOW_PRESETS.apes.make(), 'apes'));
  assert.ok(!shapedLike(SPOOK, 'apes'));
});

test('a placed group: a groupFlow prop where it stands carries its graph; none without one (its build as before)', () => {
  const deer = preset('preset-deer');
  const plain = expandGroup(groupParams(deer, []));
  assert.ok(!plain.props.some((q) => q.type === 'groupFlow'), 'no graph: no prop');
  const B = expandGroup(groupParams(withGraph(deer, SPOOK), []));
  const pr = B.props.find((q) => q.type === 'groupFlow');
  assert.ok(pr, 'a prop for the sim');
  assert.equal(pr.params.group, B.animals[0].group);
  assert.deepEqual(pr.params.flow.stages.map((s) => s.id), ['calm', 'run']);
  assert.equal(B.animals.length, plain.animals.length, 'its members as before');
  // (an ape group's copy of the apes graph: its troop's own, not the group host's)
  const apes = preset('preset-apes');
  const copy = FLOW_PRESETS.apes.make();
  delete copy.readOnly;
  delete copy.preset;
  const A = expandGroup(groupParams(withGraph(apes, copy), []));
  const troop = A.props.find((q) => q.type === 'apes');
  assert.ok(troop.params.flow, 'the troop runs the group\'s copy');
  assert.ok(!A.props.some((q) => q.type === 'groupFlow'));
  // (a copy set to drive the city: saved with the scene, handed to the city while it plays)
  const riotCopy = { ...FLOW_PRESETS.riot.make(), drives: 'riot' };
  delete riotCopy.readOnly;
  const D = expandGroup(groupParams(withGraph(deer, riotCopy), []));
  const dp = D.props.find((q) => q.type === 'groupFlow');
  assert.equal(dp.params.drives, 'riot');
  assert.ok(dp.params.drivesFlow);
  assert.equal(dp.params.flow, undefined);
});

/* ---------------- the host ---------------- */

test('the host: the presets\' run, gate and tell, and the scenes\' groups\' run, step, scene flows, squad driver and sides', () => {
  const H = flowHost();
  for (const k of ['run', 'gate', 'tell', 'newRun', 'step', 'sceneFlows', 'squad', 'sideOf', 'hostile']) assert.equal(typeof H[k], 'function', k);
  assert.equal(H.playerSide, 'blue');
  // (an ape group's own graph for its troop's run)
  const own = FLOW_PRESETS.apes.make();
  own.name = 'my apes';
  assert.equal(machineRun('apes', 1, 0, own).flow.name, 'my apes');
  assert.notEqual(machineRun('apes', 1, 0).flow.name, 'my apes');
});

test('the scene\'s copy drives the city while it plays (no editor); the editor\'s goes first; a scene without one: the preset', () => {
  const copy = { ...FLOW_PRESETS.riot.make(), name: 'the scene\'s riot', drives: 'riot' };
  delete copy.readOnly;
  setCityFlow('riot', null);
  const sim = fakeSim({ world: { props: [{ type: 'groupFlow', p: [0, 0, 0], params: { group: 'Mob', kind: 'squad', drives: 'riot', drivesFlow: copy } }] } });
  stepGroupFlows(sim, 0.05);
  assert.equal(cityFlowSource('riot'), 'scene');
  assert.equal(cityFlow('riot').name, 'the scene\'s riot');
  setCityFlow('riot', { ...copy, name: 'the editor\'s' });
  assert.equal(cityFlow('riot').name, 'the editor\'s');
  setCityFlow('riot', null);
  stepGroupFlows(fakeSim(), 0.05);
  assert.equal(cityFlowSource('riot'), 'preset', 'the next world, without one');
  setSceneFlows({});
});

/* ---------------- in the world ---------------- */

test('a herd placed with a graph: the player seen, the call made, the stage told, the herd frightened of him', () => {
  const deer = Array.from({ length: 4 }, (_, k) => ({ species: 'deer', p: [k, 0, 0], yaw: 0, health: 60, group: 'Deer', home: [0, 0, 0] }));
  const sim = fakeSim({ world: { animals: deer, props: [{ type: 'groupFlow', p: [0, 0, 0], params: { group: 'Deer', kind: 'herd', flow: SPOOK } }] }, player: { p: [1, 0, 60] } });
  run(sim, 1);
  const g = groupFlowsOf(sim.world)[0];
  assert.equal(g.run.stage, 'calm');
  assert.ok(deer.every((a) => !a.fear), 'nothing seen yet');
  sim.ai.player.p = [1, 0, 12];
  run(sim, 1);
  assert.equal(g.run.stage, 'run');
  assert.ok(sim.world.events.some((e) => e.type === 'groupTold' && e.to === 'Police' && e.from === 'Deer'), 'the call');
  assert.ok(sim.world.events.some((e) => e.type === 'groupStage' && e.group === 'Deer' && e.to === 'run'), 'the stage told');
  assert.ok(deer.every((a) => a.fear && a.fear.until > sim.world.time), 'frightened: their own flight (sim/animals.js scare)');
});

test('a group with no graph: no run, nothing of theirs touched', () => {
  const deer = Array.from({ length: 3 }, (_, k) => ({ species: 'deer', p: [k, 0, 0], yaw: 0, health: 60, group: 'Deer', home: [0, 0, 0] }));
  const before = JSON.stringify(deer);
  const sim = fakeSim({ world: { animals: deer }, player: { p: [1, 0, 5] } });
  run(sim, 2);
  assert.equal(groupFlowsOf(sim.world).length, 0);
  assert.equal(JSON.stringify(deer), before);
});

test('a patrol placed with a graph: its leader sent to the point round where it stands (e.flowGo); behave lets go', () => {
  const men = Array.from({ length: 3 }, (_, k) => ({ p: [50 + k, 0, 20], yaw: 0, health: 100, group: 'Guards', guard: true, squad: 'R1', side: 'red', state: 'patrol' }));
  const sim = fakeSim({ world: { enemies: men, props: [{ type: 'groupFlow', p: [50, 0, 20], params: { group: 'Guards', kind: 'patrol', flow: GO } }] } });
  run(sim, 0.5);
  assert.deepEqual(men[0].flowGo, { kind: 'move', to: [60, 0, 20], run: false });
  const g = groupFlowsOf(sim.world)[0];
  g.run.directive = { kind: 'behave' };
  run(sim, 0.5);
  assert.equal(men[0].flowGo, null);
});

test('the squad driver: the squad AI\'s own orders (goal, hold, engage, the retreat), let go on behave', () => {
  const orders = [];
  const sq = { goal: null, holdOff: false, phase: 'hold', assigned: true, applyOrder: (o) => orders.push(o) };
  driveSquad(sq, { kind: 'move', to: [5, 0, 6] });
  assert.deepEqual(sq.goal, [5, 0, 6]);
  assert.equal(sq.phase, 'bound');
  driveSquad(sq, { kind: 'hold' });
  assert.equal(sq.goal, null, 'the goal it set let go');
  assert.equal(sq.holdOff, true);
  driveSquad(sq, { kind: 'attack', at: [9, 0, 9] });
  assert.equal(sq.holdOff, false);
  assert.deepEqual(orders, [{ kind: 'engage', to: [9, 0, 9] }]);
  driveSquad(sq, { kind: 'flee', from: [0, 0, 0], rally: [0, 0, -30] });
  assert.equal(sq.retreatOrder.order, true);
  assert.deepEqual(sq.retreatOrder.rally, [0, 0, -30]);
  driveSquad(sq, { kind: 'behave' });
  assert.equal(sq.flowSet, null);
});

test('the squad\'s retreat is put to its graph: taken only where the graph has the retreat stage and goes there', () => {
  assert.match(src('ai/retreat.js'), /sq\.flowGroup\?\.gate && !sq\.flowGroup\.gate\('retreat'\)/);
  const flow = { version: 1, start: 'fight', stages: [{ id: 'fight', rules: [] }, { id: 'retreat', rules: [] }], rules: [], edges: [] };
  const men = [{ p: [0, 0, 0], yaw: 0, health: 100, group: 'Team', squad: 'CMD', unit: 'Bravo', side: 'red', state: 'patrol' }];
  const sq = { applyOrder() {}, retreating: false };
  const sim = fakeSim({ world: { enemies: men, props: [{ type: 'groupFlow', p: [0, 0, 0], params: { group: 'Team', flow } }] }, squadMap: new Map([['Bravo', sq]]) });
  run(sim, 0.5);
  assert.equal(sq.flowGroup?.name, 'Team');
  assert.equal(sq.flowGroup.gate('retreat'), false, 'no link to retreat: the squad holds on');
  flow.edges.push({ id: 'back', from: 'fight', to: 'retreat', when: { event: 'retreat' } });
  const sim2 = fakeSim({ world: { enemies: men, props: [{ type: 'groupFlow', p: [0, 0, 0], params: { group: 'Team', flow } }] }, squadMap: new Map([['Bravo', sq]]) });
  run(sim2, 0.5);
  assert.equal(sq.flowGroup.gate('retreat'), true, 'its link taken: the retreat goes ahead');
  assert.equal(groupFlowsOf(sim2.world)[0].run.stage, 'retreat');
});

/* ---------------- the layering, the numbers ---------------- */

test('sim/groupFlows.js imports only from files/ and sim/; models/groupExpand.js loads the squad driver; the numbers in groupFlow.json', () => {
  const imp = [...src('sim/groupFlows.js').matchAll(/from '([^']+)'/g)].map((m) => m[1]);
  assert.ok(imp.length);
  for (const p of imp) assert.ok(p.startsWith('./') || p.startsWith('../files/'), p);
  assert.match(src('models/groupExpand.js'), /import '\.\.\/ai\/groupFlowPlay\.js'/);
  assert.match(src('sim/simulation.js'), /stepGroupFlows\(this, dt\)/);
  for (const k of ['every', 'thingRange', 'maxThings', 'fireRange', 'eye', 'noiseLoud', 'fleeCalm', 'searchFor', 'retreatStage', 'arrive']) assert.ok(P[k] !== undefined, k);
  assert.ok(flowFromBehaviour({}).stages.length === 1);
});

test('the editor: a preset run in this group by reference; its graph in Play or the arena only; 👁 Watch its placings', async () => {
  const { installFakeDom } = await import('./fakeDom.js');
  installFakeDom();
  const { AGENT_PRESETS, normalizeAgent } = await import('../src/ai/agents.js');
  const { saveGroups, loadGroups } = await import('../src/ai/groups.js');
  const { mountGroupsPanel } = await import('../src/editor/groups/panel.js');
  const m = new Map();
  const S = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  const agents = AGENT_PRESETS.map(normalizeAgent);
  saveGroups([normalizeGroup(preset('preset-deer'))], S);
  const deer = [{ species: 'deer', p: [0, 0, 0], yaw: 0, health: 60, group: 'Deer herd', home: [0, 0, 0] }];
  const world = { time: 0, enemies: [], dogs: [], animals: deer, events: [], noises: [], props: [] };
  const box = document.createElement('div');
  document.body.append(box);
  const P = mountGroupsPanel(box, { groups: () => loadGroups(S), agents: () => agents, save: (L) => saveGroups(L, S), groupId: 'preset-deer', world: () => world });
  P.section('behaviour');
  P.flow.preset('herd');
  P.el.flow.querySelector('[data-id="grpFlowUse"]').click();
  assert.equal(P.group().behaviour.graph.uses, 'herd', 'the preset by reference');
  assert.equal(P.flow.presetShown(), null, 'shown as the group\'s graph');
  const pl = P.el.flow.querySelector('[data-id="grpFlowPlay"]');
  assert.ok(pl, 'the In Play switch');
  P.flow.play(false);
  assert.equal(P.group().behaviour.graph.play, false);
  assert.equal(playFlowOf(P.group()), null, 'arena only: the placed group runs as before');
  P.undo();
  assert.equal(P.group().behaviour.graph.play, undefined, 'one undo step');
  // (its placing running in the world: watched)
  world.groupFlows = [{ name: 'Deer herd', groupId: 'preset-deer', men: [], dogs: [], animals: deer, run: newFlowRun(FLOW_PRESETS.herd.make()) }];
  assert.ok(P.el.flow.querySelector('[data-id="grpFlowWatch"]'), 'a watch button for its own graph');
  assert.equal(P.flow.watch(true), true);
  assert.deepEqual(P.flow.watched().map((q) => q.stage), ['graze']);
  P.flow.watch(false);
  P.dispose();
});
