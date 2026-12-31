import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { groupGraphOf, graphSceneGroups, needsGraph, primaryOf } from '../src/ai/groupGraphs.js';
import { validateFlow, normalizeFlow, newFlowRun, stepFlow, flowToGraph, graphToFlow } from '../src/ai/groupFlow.js';
import { playFlowOf } from '../src/ai/groupFlowPresets.js';
import { GROUP_PRESETS, normalizeGroup, groupParams } from '../src/ai/groups.js';
import { expandGroup } from '../src/models/groupExpand.js';
import { stepGroupFlows, groupFlowsOf } from '../src/sim/groupFlows.js';
import { readSceneFile, toSceneFile } from '../src/files/sceneFile.js';
import { ARENA_DOCKS, loadDock, saveDock, clampSize, swapDock, dragSize, arenaBox, applyDock } from '../src/editor/groups/arenaDock.js';
import RULES from '../src/files/rules/groupFlow.json' with { type: 'json' };

/**
 * WP-GROUPGRAPH2 (FEAT-448 stage 2 of 2): the scenes' groups run their graphs. A placed group with no graph (an old file's)
 * is read as the graph of its old fields (ai/groupGraphs.js groupGraphOf: its own behaviour as the first stage, its alarm a
 * second) when its scene is read and written (files/sceneFile.js); the example scenes are saved so; Play runs it
 * (sim/groupFlows.js) and the members move exactly as they did without it; the editor's arena docked below or beside the
 * graph (editor/groups/arenaDock.js).
 */
const C = RULES.convert;
const ROOT = new URL('../', import.meta.url);
const preset = (id) => JSON.parse(JSON.stringify(GROUP_PRESETS.find((g) => g.id === id)));
const src = (p) => readFileSync(new URL(p, ROOT), 'utf8');

/** Every placed group of a scene tree (raw JSON, any depth). */
function groupsOf(tree) {
  const out = [];
  const walk = (x) => {
    if (Array.isArray(x)) return void x.forEach(walk);
    if (!x || typeof x !== 'object') return;
    if (x.type === 'agentGroup' && x.params?.def) out.push(x);
    for (const k of Object.keys(x)) if (x[k] && typeof x[k] === 'object') walk(x[k]);
  };
  walk(tree);
  return out;
}

/* ---------------- the conversion ---------------- */

test('groupGraphOf: its own behaviour as the first stage (named by its mode, its route, its formation), its alarm the second; valid', () => {
  for (const g of GROUP_PRESETS) {
    const def = JSON.parse(JSON.stringify(g));
    const F = groupGraphOf(def);
    assert.deepEqual(validateFlow(F), [], `${g.id}: a valid graph`);
    assert.equal(F.stages.length, 2, g.id);
    const [own, alarmed] = F.stages;
    assert.equal(F.start, own.id);
    assert.notEqual(own.id, RULES.play.retreatStage, 'never the stage that gates a squad\'s retreat');
    assert.equal(alarmed.id, C.alarmed.id);
    assert.deepEqual(own.rules[0].on, { start: true });
    assert.deepEqual(own.rules[0].do, [{ behave: 'layers' }], 'its own behaviour: the same stack, route and formation');
    assert.deepEqual(own.rules[1].on, { cue: 'alarm' });
    assert.deepEqual(own.rules[1].do, [{ stage: C.alarmed.id }]);
    assert.deepEqual(alarmed.rules[0].do, [{ behave: 'layers' }], 'the reaction its AI\'s own');
    assert.deepEqual(alarmed.rules[1].do, [{ stage: own.id }]);
    // (the node graph and back: the same graph)
    assert.deepEqual(graphToFlow(flowToGraph(F)).flow.stages.map((s) => s.id), F.stages.map((s) => s.id));
  }
  const guards = preset('preset-guards');
  const P = groupGraphOf(guards);
  assert.equal(P.start, 'patrol');
  assert.match(P.stages[0].name, new RegExp(`${guards.behaviour.route.length} points, ${guards.behaviour.order}`));
  const sheep = groupGraphOf(preset('preset-sheep'));
  assert.equal(sheep.start, primaryOf(normalizeGroup(preset('preset-sheep')).behaviour));
  assert.match(sheep.stages[1].name, /^Flight/, 'the flee layer on: its flight');
  // (an old definition with only a mode, no layers: that mode)
  assert.equal(groupGraphOf({ name: 'x', behaviour: { mode: 'graze' } }).start, 'graze');
  assert.equal(groupGraphOf({}).start, 'hold');
});

test('graphSceneGroups: a placed group without a graph given one, in place, any depth; one with its own left as it is', () => {
  const own = { version: 1, start: 'a', stages: [{ id: 'a', name: 'A', rules: [{ id: 'r', on: { start: true }, do: [{ hold: true }] }] }] };
  const scene = {
    world: {},
    objects: [
      { type: 'agentGroup', params: { def: preset('preset-deer') } },
      { type: 'composite', children: [{ type: 'agentGroup', params: { def: { ...preset('preset-guards'), behaviour: { ...preset('preset-guards').behaviour, graph: own } } } }] },
    ],
    zones: { yard: { objects: [{ type: 'agentGroup', params: { def: preset('preset-wolves') } }] } },
  };
  assert.equal(graphSceneGroups(scene), 2);
  const [deer, guards, wolves] = groupsOf(scene).map((o) => o.params.def);
  assert.ok(!needsGraph(deer) && !needsGraph(wolves));
  assert.equal(guards.behaviour.graph, own, 'its own graph kept');
  assert.equal(graphSceneGroups(scene), 0, 'once');
  // (the group as placed: its graph run in Play, a groupFlow prop where it stands)
  const B = expandGroup(groupParams(deer, []));
  assert.ok(B.props.some((q) => q.type === 'groupFlow'));
  assert.equal(playFlowOf(normalizeGroup(deer)).start, deer.behaviour.graph.start);
});

test('an old scene file read: its groups\' graphs from their old fields; written: with them; a graph of its own kept', () => {
  const old = { format: 'fireSim.scene', version: 1, name: 'Old', scene: { world: {}, objects: [{ type: 'agentGroup', params: { def: preset('preset-sheep') }, x: 1, z: 2 }] } };
  const text = JSON.stringify(old);
  const r = readSceneFile(text);
  const def = groupsOf(r.scene)[0].params.def;
  assert.ok(def.behaviour.graph, 'read with its graph');
  assert.deepEqual(validateFlow(def.behaviour.graph), []);
  assert.deepEqual(def.behaviour.layers, preset('preset-sheep').behaviour.layers, 'its old fields kept, readable');
  // (written: the graph; a scene that never went through the reader (placed in the editor) too)
  const bare = { world: {}, objects: [{ type: 'agentGroup', params: { def: preset('preset-deer') } }] };
  const f = toSceneFile(bare, {});
  assert.ok(groupsOf(f.scene)[0].params.def.behaviour.graph, 'written with its graph');
  assert.equal(groupsOf(bare)[0].params.def.behaviour.graph, undefined, 'the scene given left as it was (a copy written)');
  // (read again: the same)
  const again = readSceneFile(JSON.stringify(r.file));
  assert.deepEqual(groupsOf(again.scene)[0].params.def.behaviour.graph, def.behaviour.graph);
});

/* ---------------- the example scenes ---------------- */

test('every example scene\'s groups are saved with a valid graph (as the files have them, before the reader)', () => {
  const dir = new URL('public/examples/scenes/', ROOT);
  let n = 0;
  for (const id of readdirSync(dir)) {
    const p = new URL(`${id}/${id}.scene.json`, dir);
    if (!existsSync(p)) continue;
    const raw = JSON.parse(readFileSync(p, 'utf8'));
    for (const o of groupsOf(raw)) {
      const G = o.params.def.behaviour?.graph;
      assert.ok(G, `${id}: ${o.params.def.name} has its graph`);
      assert.deepEqual(validateFlow(G), [], `${id}: ${o.params.def.name}`);
      assert.ok(playFlowOf(normalizeGroup(o.params.def)), `${id}: ${o.params.def.name} runs it in Play`);
      n++;
    }
  }
  assert.ok(n >= 4, `the scenes' groups: ${n} (campHome's flock, pasture's elephant ride, the rescue team and its casualty)`);
  // (and the rescue team's groups as library examples, made from its scene)
  for (const name of ['rescue-team', 'casualty']) {
    const g = JSON.parse(src(`public/examples/groups/${name}.group.json`));
    const G = g.groups?.[0]?.behaviour?.graph;
    assert.ok(G, `${name}: its graph`);
    assert.deepEqual(validateFlow(G), []);
  }
});

/* ---------------- Play ---------------- */

/** A small world as the sim's step sees it (sim/groupFlows.js reads only these). */
function fakeSim(o = {}) {
  return { world: { time: 0, enemies: [], dogs: [], animals: [], props: [], events: [], noises: [], cars: [], heaters: [], herds: {}, ...o.world }, ai: { player: null }, squadMap: new Map() };
}
const run = (sim, secs, dt = 0.05) => {
  for (let t = 0; t < secs - 1e-9; t += dt) (sim.world.time += dt), stepGroupFlows(sim, dt);
};

test('Play: a converted herd: its alarm and its calm move the graph\'s stage; its homes, its herd\'s goal and its beasts untouched', () => {
  const def = preset('preset-sheep');
  const flow = groupGraphOf(def);
  const sheep = Array.from({ length: 4 }, (_, k) => ({ species: 'sheep', p: [k, 0, 0], yaw: 0, health: 30, group: 'Sheep', home: [0, 0, 0], herdKey: 'h1' }));
  const herd = { goalT: 7 };
  const sim = fakeSim({ world: { animals: sheep, herds: { h1: herd }, props: [{ type: 'groupFlow', p: [0, 0, 0], params: { group: 'Sheep', kind: 'herd', flow } }] } });
  const before = JSON.stringify(sheep);
  run(sim, 1);
  const g = groupFlowsOf(sim.world)[0];
  assert.equal(g.run.stage, flow.start);
  assert.equal(g.run.directive.kind, 'behave');
  assert.equal(herd.goalT, 7, 'its herd\'s next spot not picked again');
  assert.equal(JSON.stringify(sheep), before, 'nothing of theirs touched');
  sheep[1].fear = { until: 99 };
  run(sim, 0.5);
  assert.equal(g.run.stage, C.alarmed.id, 'alarmed: its flight stage');
  assert.ok(sim.world.events.some((e) => e.type === 'groupStage' && e.to === C.alarmed.id));
  delete sheep[1].fear;
  run(sim, 0.5);
  assert.equal(g.run.stage, flow.start, 'calm again');
  assert.equal(g.run.directive.kind, 'behave');
  assert.equal(herd.goalT, 7);
});

/** The scene played headless (seeded), its groups' members' places every sample s; strip: their graphs taken out (the old way). */
async function playScene(id, strip) {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { diskScene } = await import('../src/files/sceneKeys.js');
  const { seedRandom } = await import('../src/sim/rng.js');
  const S = C.same;
  const r = seedRandom(S.seed);
  try {
    const scene = JSON.parse(JSON.stringify(diskScene(id)));
    const G = groupsOf(scene);
    assert.ok(G.length, `${id} has groups`);
    for (const o of G) {
      assert.ok(o.params.def.behaviour.graph, `${id}: ${o.params.def.name} read with its graph`);
      if (strip) delete o.params.def.behaviour.graph;
    }
    const sim = createSimulation({ ...scene, noFire: true });
    const dt = 0.05, every = Math.round(S.sample / dt), out = [];
    for (let k = 1; k <= Math.round(S.secs / dt); k++) {
      sim.step(dt);
      if (k % every) continue;
      const w = sim.world;
      out.push([...(w.enemies ?? []), ...(w.dogs ?? []), ...(w.animals ?? [])].filter((m) => m.group).map((m) => [`${m.group}/${m.name ?? m.species}`, m.p.slice()]));
    }
    return { out, flows: groupFlowsOf(sim.world).map((g) => g.name) };
  } finally {
    r.restore();
  }
}

for (const id of ['campHome', 'pasture']) {
  test(`${id} played headless: its groups run their graphs, their members where they were without them (${C.same.secs} s, within ${C.same.tol} m)`, async () => {
    const old = await playScene(id, true);
    const now = await playScene(id, false);
    assert.equal(old.flows.length, 0, 'without graphs: none run');
    assert.ok(now.flows.length >= 1, 'with: run by sim/groupFlows.js');
    assert.equal(now.out.length, old.out.length);
    let n = 0;
    now.out.forEach((sample, i) => {
      assert.deepEqual(sample.map((q) => q[0]), old.out[i].map((q) => q[0]), `the same members at ${i + 1} s`);
      sample.forEach(([who, p], j) => {
        const q = old.out[i][j][1];
        const d = Math.hypot(p[0] - q[0], p[2] - q[2]);
        assert.ok(d <= C.same.tol, `${who} at ${i + 1} s: ${d.toFixed(3)} m from where he was`);
        n++;
      });
    });
    assert.ok(n > 0);
  });
}

/* ---------------- the editor: the arena docked ---------------- */

test('the arena docked below or beside the graph, never over it: its size kept within the rules, dragged at the seam, swapped', () => {
  const V = RULES.flow.view;
  assert.deepEqual(ARENA_DOCKS, ['below', 'beside']);
  const mem = new Map();
  const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.deepEqual(loadDock(store), { dock: V.dock, size: V.dock === 'beside' ? V.w : V.h });
  saveDock({ dock: 'beside', size: 9999 }, store);
  assert.deepEqual(loadDock(store), { dock: 'beside', size: V.max }, 'kept, within its bounds');
  assert.equal(clampSize(1), V.min);
  assert.deepEqual(swapDock({ dock: 'below', size: 300 }), { dock: 'beside', size: V.w });
  assert.equal(dragSize({ dock: 'below' }, 300, 0, -50), 350, 'below: the seam up, taller');
  assert.equal(dragSize({ dock: 'beside' }, 300, -40, 0), 340, 'beside: the seam left, wider');
  assert.deepEqual(arenaBox({ dock: 'below', size: 250 }, { w: 900, h: 600 }), { w: 900, h: 250 }, 'below: the graph\'s width');
  assert.deepEqual(arenaBox({ dock: 'beside', size: 400 }, { w: 900, h: 600 }), { w: 400, h: 600 }, 'beside: the graph\'s height');
  const props = {};
  const root = { dataset: {}, style: { setProperty: (k, v) => (props[k] = v) } };
  applyDock(root, { dock: 'beside', size: 333 });
  assert.equal(root.dataset.arenaDock, 'beside');
  assert.equal(props['--arenaSize'], '333px');
  // (the stage's CSS: the graph's box gives the arena its room, by the dock; the canvas no longer in its corner over it)
  const css = src('src/editor/groups/stage.js');
  assert.match(css, /\[data-arena-dock="below"\] \.grp-flow\{bottom:calc\([^}]*var\(--arenaSize/);
  assert.match(css, /\[data-arena-dock="beside"\] \.grp-flow\{right:calc\([^}]*var\(--arenaSize/);
  assert.doesNotMatch(css, /right:calc\(var\(--dockR\) \+ 12px\);bottom:calc\(var\(--dockB,8px\) \+ 56px\)/, 'the old corner over the graph gone');
  assert.match(css, /mountArenaSplit\(root/);
});

test('layering: ai/groupGraphs.js imports only files/ and ai/; files/sceneFile.js reads the groups through it', () => {
  for (const m of src('src/ai/groupGraphs.js').matchAll(/from '([^']+)'/g)) assert.ok(m[1].startsWith('../files/') || m[1].startsWith('./'), m[1]);
  assert.match(src('src/files/sceneFile.js'), /graphSceneGroups\(d\.scene\)/);
  assert.match(src('src/files/sceneFile.js'), /graphSceneGroups\(s\)/);
  for (const m of src('src/editor/groups/arenaDock.js').matchAll(/from '([^']+)'/g)) assert.ok(m[1].startsWith('../../files/'), m[1]);
  assert.ok(normalizeFlow(groupGraphOf({})));
  const F = newFlowRun(groupGraphOf({}));
  stepFlow(F, 0.1, {});
  assert.equal(F.directive.kind, 'behave');
});
