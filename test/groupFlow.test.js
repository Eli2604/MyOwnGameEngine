import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { AGENT_PRESETS, normalizeAgent } from '../src/ai/agents.js';
import { GROUP_PRESETS, normalizeGroup, saveGroups, loadGroups } from '../src/ai/groups.js';
import { previewWorld, stepGroup, stepGroupFlow } from '../src/ai/groupBehaviour.js';
import { normalizeFlow, flowFromBehaviour, flowOf, flowToGraph, graphToFlow, newFlowRun, stepFlow, checkFlow, nodeIdsOf, toFields, fromFields, FLOW_KINDS } from '../src/ai/groupFlow.js';
import { normalizeArena, addObstacle, boxOf, inBox, planPath, segmentBlocked, ARENA_KINDS } from '../src/ai/groupArena.js';
import { riotFlow, FLOW_PRESETS } from '../src/ai/groupFlowPresets.js';
import { RIOT, SHUTTER, RIOT_PHASES } from '../src/world/life/riot.js';
import RIOT_RULES from '../src/files/rules/riot.json' with { type: 'json' };
import { addNode, connect, linkNodes } from '../src/ui/nodeGraph.js';

/**
 * WP-GROUPFLOW stage 1 (FEAT-448, FEAT-449): a group's behaviour as a graph (ai/groupFlow.js), its test arena
 * (ai/groupArena.js), the preview stepping it (ai/groupBehaviour.js stepGroupFlow), the riot's read-only graph
 * (ai/groupFlowPresets.js from src/files/rules/riot.json), the Groups editor's graph and arena (editor/groups/flowEditor.js,
 * panel.js).
 */
const agents = AGENT_PRESETS.map(normalizeAgent);
const preset = (id) => GROUP_PRESETS.find((g) => g.id === id);
const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};

const FLOW = {
  version: 1,
  start: 'calm',
  stages: [
    {
      id: 'calm',
      name: 'Calm',
      rules: [
        { id: 'own', on: { start: true }, do: [{ behave: 'layers' }] },
        { id: 'spot', on: { seen: 'threat', range: 25 }, if: { all: [{ flag: 'awake' }, { chance: 1 }] }, do: [{ set: { flags: { spotted: true } } }, { call: 'Police', msg: 'help' }] },
      ],
    },
    { id: 'run', name: 'Run', rules: [{ id: 'away', on: { start: true }, do: [{ flee: 'target', to: 40 }, { formation: 'line', spacing: 3 }] }] },
  ],
  rules: [{ id: 'listen', on: { heard: 'shot' }, do: [{ set: { flags: { heard: true } } }], cooldown: 2 }],
  edges: [{ id: 'e1', from: 'calm', to: 'run', when: { flag: 'spotted' }, label: 'spotted' }],
};

test('graph ⇄ JSON: a flow made sound, then its node graph and back give the same JSON; edits in the graph make the flow', () => {
  const F = normalizeFlow(FLOW);
  assert.deepEqual(checkFlow(F), []);
  assert.ok(F.stages[0].rules[0].at && F.stages[0].at, 'every node placed');
  const G = flowToGraph(F);
  assert.deepEqual(G.nodes.filter((n) => n.kind === 'stage').map((n) => n.id), ['s:calm', 's:run']);
  assert.deepEqual(G.edges.map((e) => [e.from, e.to]), [['s:calm', 's:run']]);
  assert.deepEqual(nodeIdsOf(F.stages[0].rules[1]), { on: 'r:spot', if: ['r:spot:if0', 'r:spot:if1'], do: ['r:spot:do0', 'r:spot:do1'] });
  const { flow, problems } = graphToFlow(G);
  assert.deepEqual(problems, []);
  assert.equal(JSON.stringify(flow), JSON.stringify(F), 'round trip, key order too');
  // (a node added and wired in the graph: in the flow; one left loose: kept, not run)
  const G2 = flowToGraph(F);
  const d = addNode(G2, FLOW_KINDS, { kind: 'act', fields: { act: { hold: true } } });
  assert.ok(connect(G2, FLOW_KINDS, 'r:away:do1', d.id));
  addNode(G2, FLOW_KINDS, { kind: 'cond', fields: { cond: { flag: 'x' } } });
  const s3 = addNode(G2, FLOW_KINDS, { kind: 'stage', fields: { name: 'Third' } });
  assert.ok(linkNodes(G2, FLOW_KINDS, 's:run', s3.id, { when: { inStage: 3 } }));
  assert.equal(linkNodes(G2, FLOW_KINDS, 'r:own', s3.id), null, 'only stages link');
  const r2 = graphToFlow(G2);
  assert.deepEqual(r2.flow.stages[1].rules[0].do.map((a) => Object.keys(a)[0]), ['flee', 'formation', 'hold']);
  assert.equal(r2.flow.loose.length, 1);
  assert.match(r2.problems.join(' '), /wired to no rule/);
  assert.equal(r2.flow.stages.length, 3);
  assert.deepEqual(r2.flow.edges.at(-1), { id: 'e2', from: 'run', to: s3.id, when: { inStage: 3 } });
  // (and again: stable)
  assert.equal(JSON.stringify(graphToFlow(flowToGraph(r2.flow)).flow), JSON.stringify(r2.flow));
  // (the forms' values and back)
  for (const [kind, v] of [['trigger', { every: 4 }], ['trigger', { seen: 'fire', range: 12 }], ['cond', { inStage: 3 }], ['act', { move: 'point', at: [3, -4], run: true }], ['act', { set: { flags: { go: true } } }], ['act', { emit: 'x', n: 2 }]])
    assert.deepEqual(fromFields(kind, toFields(kind, v)), v, JSON.stringify(v));
});

test('a group saved keeps its graph and its arena; an old group gets a graph made from its behaviour', () => {
  const g = normalizeGroup({ ...preset('preset-guards'), behaviour: { ...preset('preset-guards').behaviour, graph: FLOW }, arena: { obstacles: [{ kind: 'wall', x: 0, z: -6 }, { kind: 'nope', x: 1, z: 1 }, { kind: 'fire', x: 4, z: 2, yaw: 370 }] } });
  assert.deepEqual(g.arena.obstacles.map((o) => [o.id, o.kind, o.yaw]), [['o1', 'wall', 0], ['o2', 'fire', 10]]);
  const S = memory();
  saveGroups([g], S);
  const back = loadGroups(S)[0];
  assert.deepEqual(back.arena, g.arena, 'its arena with it (not a scene)');
  assert.deepEqual(back.behaviour.graph, normalizeFlow(FLOW), 'its graph with it');
  const old = normalizeGroup(preset('preset-deer'));
  assert.equal(old.behaviour.graph, undefined, 'none written into an old group');
  assert.equal(old.arena, undefined);
  const F = flowOf(old);
  assert.equal(F.stages.length, 1);
  assert.deepEqual(F.stages[0].rules[0].do, [{ behave: 'layers' }]);
  assert.deepEqual(flowFromBehaviour(old.behaviour), F);
  assert.equal(normalizeArena({ obstacles: [] }), null);
});

test('an old group run by its graph made from its behaviour moves exactly as it did (stepGroup)', () => {
  for (const id of ['preset-deer', 'preset-guards', 'preset-fireteam', 'preset-starlings', 'preset-wolves']) {
    const a = previewWorld(preset(id), agents, { seed: 3 });
    const b = previewWorld(preset(id), agents, { seed: 3 });
    const F = newFlowRun(flowOf(b.group));
    for (let k = 0; k < 240; k++) {
      if (k === 60) a.threat = b.threat = [6, 8];
      stepGroup(a, 1 / 30);
      stepGroupFlow(b, 1 / 30, F);
    }
    assert.deepEqual(b.members.map((m) => m.p.map((v) => +v.toFixed(9))), a.members.map((m) => m.p.map((v) => +v.toFixed(9))), id);
    assert.equal(F.directive.kind, 'behave');
    assert.ok(F.lit['r:own'] != null, 'its node lit when it fired');
  }
});

test('triggers: seen (the view cone, a wall in the way), heard (a noise of world.noises), told (another group calls); their acts', () => {
  const flow = {
    stages: [
      {
        id: 'watch',
        rules: [
          { id: 'see', on: { seen: 'threat', range: 30 }, do: [{ set: { flags: { saw: true } } }, { flee: 'target', to: 50 }] },
          { id: 'hear', on: { heard: 'shot' }, do: [{ set: { flags: { heard: true } } }] },
          { id: 'tell', on: { told: 'riot' }, do: [{ set: { flags: { told: true } } }, { formation: 'line', spacing: 4 }] },
        ],
      },
    ],
  };
  // (a fire team: it goes towards its threat point, −z, so it looks that way)
  const w = previewWorld(preset('preset-fireteam'), agents, { seed: 1 });
  const F = newFlowRun(flow);
  for (let k = 0; k < 10; k++) stepGroupFlow(w, 1 / 30, F);
  assert.deepEqual(F.flags, {}, 'nothing yet');
  // (in front of them: facing −z)
  w.threat = [0, -12];
  for (let k = 0; k < 3; k++) stepGroupFlow(w, 1 / 30, F);
  assert.equal(F.flags.saw, true, 'seen');
  assert.equal(F.directive.kind, 'flee');
  assert.deepEqual(F.directive.from, [0, -12]);
  assert.ok(F.lit['r:see'] != null && F.lit['r:see:do1'] != null, 'its nodes lit');
  // heard: a shot 40 m off
  (w.noises ??= []).push({ p: [40, 1, 0], loud: 300, dB: 120, time: w.time, kind: 'shot', source: null });
  stepGroupFlow(w, 1 / 30, F);
  assert.equal(F.flags.heard, true, 'heard');
  // told: a call to it by name
  w.events.push({ type: 'groupTold', to: w.group.name, from: 'Watch', msg: 'a riot on the avenue', time: w.time });
  stepGroupFlow(w, 1 / 30, F);
  assert.equal(F.flags.told, true, 'told');
  assert.equal(w.group.formation.shape, 'line', 'its formation act');
  // (a call of its own: a groupTold event into the world)
  const R = newFlowRun({ stages: [{ id: 'a', rules: [{ id: 'c', on: { start: true }, do: [{ call: 'Police', msg: 'help' }] }] }] });
  const out = stepFlow(R, 0.1, { name: 'Witnesses', members: () => [] });
  assert.deepEqual(out.map((e) => e.kind === 'emit' && [e.event.type, e.event.to, e.event.msg]), [['groupTold', 'Police', 'help']]);
  // seen not through a wall: a group behind one does not see the threat beyond it
  const v = previewWorld({ ...preset('preset-fireteam'), arena: { obstacles: [{ kind: 'wall', x: 0, z: -6, size: [20, 0.3] }] } }, agents, { seed: 1 });
  const V = newFlowRun(flow);
  v.threat = [0, -14];
  for (let k = 0; k < 5; k++) stepGroupFlow(v, 1 / 30, V);
  assert.equal(V.flags.saw, undefined, 'the wall between');
});

test('stages advance on their when edges (time in the stage, an event, a flag), their rules from the start again', () => {
  const flow = {
    start: 'a',
    stages: [
      { id: 'a', rules: [{ id: 'ta', on: { every: 0.5 }, do: [{ set: { add: { ticks: 1 } } }] }] },
      { id: 'b', rules: [{ id: 'tb', on: { start: true }, do: [{ hold: true }, { set: { flags: { inB: true } } }] }] },
      { id: 'c', rules: [{ id: 'tc', on: { after: 1 }, do: [{ stage: 'a' }] }] },
    ],
    edges: [
      { id: 'ab', from: 'a', to: 'b', when: { inStage: 2 } },
      { id: 'bc', from: 'b', to: 'c', when: { event: 'policeLine' } },
    ],
  };
  const F = newFlowRun(flow);
  const ctx = (evs = []) => ({ members: () => [], events: () => evs });
  let t = 0;
  for (; t < 1.9; t += 0.1) stepFlow(F, 0.1, ctx());
  assert.equal(F.stage, 'a');
  assert.equal(F.counters.ticks, 3);
  for (; t < 2.4; t += 0.1) stepFlow(F, 0.1, ctx());
  assert.equal(F.stage, 'b', 'after 2 s in a');
  stepFlow(F, 0.1, ctx());
  assert.equal(F.flags.inB, true, 'its start rule');
  assert.equal(F.directive.kind, 'hold');
  stepFlow(F, 0.1, ctx([{ type: 'somethingElse' }]));
  assert.equal(F.stage, 'b');
  stepFlow(F, 0.1, ctx([{ type: 'policeLine' }]));
  assert.equal(F.stage, 'c', 'on the event');
  for (let k = 0; k < 15; k++) stepFlow(F, 0.1, ctx());
  assert.equal(F.stage, 'a', 'its act moved it on');
  assert.ok(F.trace.some((q) => q.edge === 'ab') && F.trace.some((q) => q.edge === 'bc'));
});

test('the arena: saved with the group; the preview goes round a wall, vaults a low wall, flees a fire', () => {
  // a wall across the way to a point behind it
  const wall = { kind: 'wall', x: 0, z: -10, size: [10, 0.4] };
  const A = normalizeArena({ obstacles: [wall] });
  assert.ok(segmentBlocked(A, [0, 0], [0, -20], 'man'));
  const P = planPath(A, [0, 0], [0, -20], 'man');
  assert.ok(P && P.length >= 3, 'a way round');
  for (let k = 1; k < P.length; k++) assert.ok(!segmentBlocked(A, P[k - 1], P[k], 'man', { pad: 0 }), 'each leg clear');
  const flow = { stages: [{ id: 'go', rules: [{ id: 'm', on: { start: true }, do: [{ move: 'point', at: [0, -20] }] }] }] };
  const g = { ...preset('preset-fireteam'), behaviour: { ...preset('preset-fireteam').behaviour, graph: flow }, arena: { obstacles: [wall] } };
  const w = previewWorld(g, agents, { seed: 2 });
  const B = boxOf(w.arena.obstacles[0]);
  let inside = 0;
  for (let k = 0; k < 30 * 40; k++) {
    stepGroupFlow(w, 1 / 30);
    for (const m of w.members) if (inBox(B, m.p[0], m.p[2])) inside++;
  }
  assert.equal(inside, 0, 'nobody walked through the wall');
  const L = w.members[0];
  assert.ok(Math.hypot(L.p[0], L.p[2] + 20) < 3, `the leader got there round it (${L.p[0].toFixed(1)}, ${L.p[2].toFixed(1)})`);
  // a low wall: the men go over it (vaulting), not round
  const low = { ...g, arena: { obstacles: [{ kind: 'lowWall', x: 0, z: -10, size: [30, 0.4] }] } };
  const v = previewWorld(low, agents, { seed: 2 });
  let vaulted = 0;
  for (let k = 0; k < 30 * 30; k++) {
    stepGroupFlow(v, 1 / 30);
    vaulted += v.members.filter((m) => m.vaulting).length;
  }
  assert.ok(vaulted > 0, 'over the low wall');
  assert.ok(v.members[0].p[2] < -12, 'and on beyond it');
  // a fire put down by them: they get away from it
  const fire = { ...preset('preset-deer'), arena: { obstacles: [{ kind: 'fire', x: 1, z: 1 }] } };
  const f = previewWorld(fire, agents, { seed: 4 });
  for (let k = 0; k < 30 * 8; k++) stepGroupFlow(f, 1 / 30);
  const near = Math.min(...f.members.map((m) => Math.hypot(m.p[0] - 1, m.p[2] - 1)));
  assert.ok(near > ARENA_KINDS.fire.fear * 0.8, `away from the fire (${near.toFixed(1)} m)`);
  // (the palette's kinds; one added where clicked)
  const Ar = { obstacles: [] };
  assert.deepEqual(addObstacle(Ar, 'car', 3, 4, 90), { id: 'o1', kind: 'car', x: 3, z: 4, yaw: 90 });
  assert.equal(addObstacle(Ar, 'tank', 0, 0), null);
  // (WP-GROUPGRAPH1: a shut door to breach, an enemy for the contact)
  assert.deepEqual(Object.keys(ARENA_KINDS), ['wall', 'lowWall', 'door', 'cover', 'fire', 'car', 'doorShut', 'enemy']);
});

test('the riot as a read-only graph: its stages riot.js\'s phases, its numbers riot.json\'s', () => {
  const F = riotFlow();
  assert.equal(F.readOnly, true);
  assert.deepEqual(F.stages.map((s) => s.id), RIOT_PHASES, 'the rules file\'s phases');
  // (and riot.js's own: every riot.phase it sets)
  const src = readFileSync(new URL('../src/world/life/riot.js', import.meta.url), 'utf8');
  const set = new Set([...src.matchAll(/phase(?:\s*=|:)\s*'(\w+)'/g)].map((m) => m[1]));
  assert.deepEqual([...set].sort(), [...RIOT_PHASES].sort());
  assert.deepEqual(F.stages.map((s) => s.name), RIOT_RULES.phases.map((p) => p.label));
  const edge = (id) => F.edges.find((e) => e.id === id);
  assert.deepEqual(edge('marches').when, { inStage: RIOT.gather });
  assert.deepEqual(edge('line2').when, { event: 'policeLine' });
  assert.deepEqual(edge('over3').when, { all: [{ time: RIOT.endAfter }, { share: 'active', atMost: RIOT.dispersed }] });
  // (WP-GROUPFLOW2: the call a rule of every stage, as riot.js's; each stage's start sets what the crowd does there,
  // riot.json phases' flags: the graph drives the riot by them)
  const call = F.rules.find((q) => q.id === 'call');
  assert.deepEqual(call.on, { after: RIOT.call });
  assert.deepEqual(call.do, [{ call: 'police', msg: 'riot' }]);
  for (const P of RIOT_RULES.phases) {
    const st = F.stages.find((q) => q.id === P.id);
    const set = st.rules[0].do.find((a) => a.set)?.set.flags;
    assert.deepEqual(Object.keys(set).filter((k) => set[k]).sort(), [...P.flags].sort(), P.id);
  }
  assert.deepEqual(checkFlow(F), []);
  // (WP-GROUPFLOW6: the rampage and the fire-setting stages of their own)
  assert.ok(FLOW_PRESETS.riot.make().stages.length === 6);
  // (it runs: gathering, then marching after RIOT.gather s, then the line on its event)
  const R = newFlowRun(F);
  const ctx = (evs = []) => ({ members: () => [], events: () => evs, share: () => 1 });
  for (let t = 0; t < RIOT.gather + 1; t += 0.5) stepFlow(R, 0.5, ctx());
  assert.equal(R.stage, 'marching');
  stepFlow(R, 0.5, ctx([{ type: 'policeLine' }]));
  assert.equal(R.stage, 'confront');
  // (the step it entered the line is its own; the next looks at its links)
  for (let k = 0; k < 2; k++) stepFlow(R, 0.5, { ...ctx(), share: () => RIOT.dispersed * 0.5 });
  assert.equal(R.stage, 'dispersed');
});

test('riot.js reads riot.json: its numbers unchanged', () => {
  assert.deepEqual(RIOT, {
    size: 60, gather: 60, call: 45, march: 0.7, chant: 4, vandal: 15, vans: [2, 4], perVan: 4, gap: 1.3,
    advance: 0.45, hold: 9, gasEvery: 25, gasR: 9, gasT: 45, snatch: 15, throwEvery: [3, 9], dispersed: 0.2, fewest: 3, gone: 85,
    tire: 2400, endAfter: 20, chantLoud: 120, chantDb: 90, rampageAfter: 20, firesAfter: 45,
  });
  assert.deepEqual(SHUTTER, { width: 7, height: 3.2, down: 8, reopen: 1800 });
  assert.deepEqual(RIOT_PHASES, ['gathering', 'marching', 'rampage', 'fires', 'confront', 'dispersed']);
  assert.notEqual(RIOT.vans, RIOT_RULES.riot.vans, 'a copy: the file\'s own not changed through it');
});

test('the editor: the graph in the Behaviour section; a change is one undo step; the preset read-only, copied in; the arena\'s obstacles', async () => {
  installFakeDom();
  const { mountGroupsPanel } = await import('../src/editor/groups/panel.js');
  const S = memory();
  saveGroups([normalizeGroup(preset('preset-guards'))], S);
  const box = document.createElement('div');
  document.body.append(box);
  const P = mountGroupsPanel(box, { groups: () => loadGroups(S), agents: () => agents, save: (L) => saveGroups(L, S), groupId: 'preset-guards' });
  P.section('members');
  assert.equal(P.el.flow.hidden, true, 'not in Members');
  P.section('behaviour');
  assert.equal(P.el.flow.hidden, false, 'the graph in Behaviour');
  const G0 = P.flow.graph();
  assert.deepEqual(G0.nodes.map((n) => n.kind), ['stage', 'trigger', 'act'], 'made from its behaviour');
  // a stage added from the palette: the group's graph, one undo step
  P.el.flow.querySelector('[data-ng-add="Stage"]').click();
  assert.equal(P.group().behaviour.graph.stages.length, 2);
  P.undo();
  assert.equal(P.group().behaviour.graph, undefined, 'undone: as it was');
  P.redo();
  assert.equal(P.group().behaviour.graph.stages.length, 2);
  // copy and paste: the stage and its rule as new ones
  P.flow.select(['s:default', 'r:own', 'r:own:do0']);
  assert.equal(P.flow.copy().nodes.length, 3);
  P.flow.paste();
  assert.equal(P.group().behaviour.graph.stages.length, 3);
  assert.equal(P.group().behaviour.graph.stages[2].rules.length, 1, 'its rule with it');
  assert.ok(P.flow.fit() > 0);
  // the riot shown read-only; copied into the group
  P.flow.preset('riot');
  assert.equal(P.flow.presetShown(), 'riot');
  assert.equal(P.el.flow.querySelector('[data-ng-add="Stage"]'), null, 'read-only: no palette');
  P.el.flow.querySelector('[data-id="grpFlowAdopt"]').click();
  assert.equal(P.flow.presetShown(), null);
  assert.deepEqual(P.group().behaviour.graph.stages.map((s) => s.id), RIOT_PHASES);
  assert.equal(P.group().behaviour.graph.readOnly, undefined);
  // the arena: a palette kind picked; obstacles added, moved, taken out (each one undo step)
  assert.ok(P.el.strip.querySelector('[data-id="grpArena-wall"]'));
  P.setArenaTool('wall');
  assert.equal(P.arenaTool(), 'wall');
  const o = P.addObstacle('wall', 2, -5);
  assert.equal(P.group().arena.obstacles.length, 1);
  P.moveObstacle(o.id, 4, -6, 45);
  assert.deepEqual([P.group().arena.obstacles[0].x, P.group().arena.obstacles[0].yaw], [4, 45]);
  P.undo();
  assert.equal(P.group().arena.obstacles[0].x, 2);
  P.removeObstacle(o.id);
  assert.equal(P.group().arena, undefined, 'none left: no arena');
  P.flush();
  assert.equal(loadGroups(S)[0].behaviour.graph.stages.length, RIOT_PHASES.length, 'saved with the group');
  P.dispose();
});
