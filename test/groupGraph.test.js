import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { AGENT_PRESETS, normalizeAgent } from '../src/ai/agents.js';
import { GROUP_PRESETS, normalizeGroup, saveGroups, loadGroups } from '../src/ai/groups.js';
import { runGroupArena, previewWorld, stepGroupFlow } from '../src/ai/groupBehaviour.js';
import { normalizeFlow, validateFlow, checkFlow, flowToGraph, graphToFlow, newFlowRun, stepFlow, typeOf, toFields, fromFields, ACT_TYPES } from '../src/ai/groupFlow.js';
import { normalizeArena, boxOf, inBox, passOf, coverSpots, shutDoor, stackSpots, doorWay, openDoor, arenaThings, ARENA_KINDS, DRILL } from '../src/ai/groupArena.js';
import { FLOW_PRESETS, FLOW_CATS, drillFlow, drillArena } from '../src/ai/groupFlowPresets.js';
import DRILLS from '../src/files/rules/groupDrills.json' with { type: 'json' };

/**
 * WP-GROUPGRAPH1 (FEAT-448 stage 1 of 2): a group's behaviour graph as a file (validateFlow, its round trips), the drills'
 * acts (cover, breach) and the arena's shut door and enemy (ai/groupArena.js), the interpreter (ai/groupFlow.js) running a
 * sample drill on the fire team in its arena (ai/groupBehaviour.js runGroupArena): advance in a wedge, vault the low wall,
 * cover on contact, breach the door, the group ending inside; the same seed the same run; the layering of these modules;
 * the editor's drill preset, its arena copied with it, and a link's section and graph.
 */
const agents = AGENT_PRESETS.map(normalizeAgent);
const fireteam = () => GROUP_PRESETS.find((g) => g.id === 'preset-fireteam');
const RAW = DRILLS.drills.assault;

test('the format: the drill as written is valid, made sound and back again unchanged; a group saves its graph and arena', () => {
  assert.deepEqual(validateFlow(RAW.flow), [], 'the file as written');
  const F = normalizeFlow(RAW.flow);
  assert.deepEqual(checkFlow(F), []);
  assert.deepEqual(validateFlow(F), [], 'made sound: still valid');
  assert.deepEqual(normalizeFlow(F), F, 'normal');
  assert.deepEqual(F.stages.map((s) => s.id), ['advance', 'cover', 'breach', 'secure']);
  // (JSON and the node graph: the same flow)
  assert.deepEqual(JSON.parse(JSON.stringify(F)), F);
  const { flow, problems } = graphToFlow(flowToGraph(F));
  assert.deepEqual(problems, []);
  assert.equal(JSON.stringify(flow), JSON.stringify(F), 'graph round trip, key order too');
  // (saved with the group: its graph and its arena, a breach's open door not kept)
  const m = new Map();
  const S = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  const A = drillArena('assault');
  const g = normalizeGroup({ ...fireteam(), behaviour: { ...fireteam().behaviour, graph: F }, arena: openDoor(A, 'door') });
  saveGroups([g], S);
  const back = loadGroups(S)[0];
  assert.deepEqual(back.behaviour.graph, F);
  assert.deepEqual(back.arena, A, 'the arena as drawn, the door shut again');
  assert.deepEqual(back.arena.obstacles.map((o) => o.kind), ['lowWall', 'cover', 'cover', 'enemy', 'wall', 'doorShut', 'wall']);
  // (every preset, the city's and the drills: valid)
  for (const [id, P] of Object.entries(FLOW_PRESETS)) assert.deepEqual(validateFlow(P.make()), [], id);
});

test('the format\'s check: what is wrong said, where', () => {
  const ok = { version: 1, start: 'a', stages: [{ id: 'a', rules: [{ id: 'r', on: { start: true }, do: [{ hold: true }] }] }], edges: [] };
  assert.deepEqual(validateFlow(ok), []);
  const bad = (patch) => validateFlow({ ...JSON.parse(JSON.stringify(ok)), ...patch }).join(' | ');
  assert.equal(validateFlow(null)[0], 'not an object');
  assert.match(bad({ version: 2 }), /version 2/);
  assert.match(bad({ start: 'b' }), /start: no stage "b"/);
  assert.match(bad({ stages: [] }), /stages: a list of one or more/);
  assert.match(bad({ stages: [{ id: 'a' }, { id: 'a' }] }), /id "a" twice/);
  assert.match(bad({ stages: [{ id: 'a b' }] }), /id "a b"/);
  assert.match(bad({ extra: 1 }), /unknown key "extra"/);
  assert.match(bad({ edges: [{ id: 'e', from: 'a', to: 'z', when: {} }] }), /to no stage "z"/);
  assert.match(bad({ edges: [{ from: 'a', to: 'a' }] }), /to itself/);
  assert.match(bad({ edges: [{ from: 'a', to: 'a', when: 3 }] }), /when is a condition/);
  const rule = (r) => bad({ stages: [{ id: 'a', rules: [r] }] });
  assert.match(rule({ id: 'r', on: { nothing: 1 }, do: [{ hold: true }] }), /no trigger/);
  assert.match(rule({ id: 'r', on: { start: true }, do: [] }), /does nothing/);
  assert.match(rule({ id: 'r', on: { start: true }, do: [{ dance: true }] }), /unknown act/);
  assert.match(rule({ id: 'r', on: { start: true }, do: [{ stage: 'z' }] }), /no stage "z"/);
  assert.match(rule({ id: 'r', on: { start: true }, if: { weather: 'rain' }, do: [{ hold: true }] }), /unknown condition "weather"/);
  assert.match(rule({ id: 'r', on: { start: true }, do: [{ breach: 'nearest', at: [1] }] }), /at is \[x, z\]/);
  // (the drills' acts: known, their forms round trip)
  for (const a of [{ cover: 'threat' }, { cover: 'target' }, { breach: 'nearest' }, { breach: 'door', at: [0, -32] }]) {
    assert.equal(typeOf('act', a), Object.keys(a)[0]);
    assert.deepEqual(fromFields('act', toFields('act', a)), a);
  }
  assert.ok(ACT_TYPES.cover && ACT_TYPES.breach);
  assert.deepEqual(fromFields('act', { type: 'breach' }), { breach: 'nearest' }, 'the rules file\'s default');
});

test('the interpreter: cover and breach as directives; no threat, they hold', () => {
  const F = newFlowRun({ stages: [{ id: 's', rules: [{ id: 'c', on: { start: true }, do: [{ cover: 'threat' }] }] }] });
  stepFlow(F, 0.1, {});
  assert.deepEqual(F.directive, { kind: 'hold' }, 'nothing to take cover from');
  const G = newFlowRun({ stages: [{ id: 's', rules: [{ id: 'c', on: { start: true }, do: [{ cover: 'threat' }] }] }] });
  stepFlow(G, 0.1, { threat: [4, -27] });
  assert.deepEqual(G.directive, { kind: 'cover', from: [4, -27] });
  const B = newFlowRun({ stages: [{ id: 's', rules: [{ id: 'b', on: { start: true }, do: [{ breach: 'door', at: [0, -32] }] }] }] });
  stepFlow(B, 0.1, { origin: [10, 0] });
  assert.deepEqual(B.directive, { kind: 'breach', door: 'door', at: [10, -32] }, 'its point round where the group was placed');
});

test('the arena: a shut door solid till breached; the enemy a threat seen; the drills\' places', () => {
  const A = drillArena('assault');
  const door = A.obstacles.find((o) => o.id === 'door');
  assert.equal(passOf(door, 'man'), 'solid');
  assert.equal(passOf({ ...door, open: true }, 'man'), 'open');
  assert.equal(passOf({ ...door, open: true }, 'dog'), 'solid', 'a doorway: men only');
  assert.equal(normalizeArena({ obstacles: [{ ...door, open: true }] }).obstacles[0].open, undefined, 'never saved open');
  assert.deepEqual(arenaThings(A).find((q) => q.id === 'enemy'), { kind: 'threat', p: [4, 0, -27], id: 'enemy' });
  assert.equal(shutDoor(A, 'nearest', [0, 0]).id, 'door');
  assert.equal(shutDoor(openDoor(A, 'door'), 'nearest', [0, 0]), null, 'none shut left');
  assert.equal(A.obstacles.find((o) => o.id === 'door').open, undefined, 'the arena itself unchanged');
  // (cover: behind the crates and the low wall, on their sides away from the enemy)
  const C = coverSpots(A, [4, -27], [0, -14]);
  assert.ok(C.length >= 4);
  for (const q of C.filter((q) => q.o.startsWith('crate'))) assert.ok(q.p[1] > -19, `behind a crate from the enemy (${q.p})`);
  for (const q of C.filter((q) => q.o === 'low')) assert.ok(q.p[1] > -8, 'behind the low wall');
  // (the stack on the group's side, either side of the doorway; the way through it)
  const St = stackSpots(door, [0, -20], 4);
  assert.ok(St.every((p) => p[1] > -32), 'on its side');
  assert.ok(St[0][0] > 0 && St[1][0] < 0, 'either side');
  const Wy = doorWay(door, [0, -20], 0);
  assert.ok(Wy.near[1] > -32 && Wy.far[1] < -32 && Wy.inside[1] < Wy.far[1]);
  assert.deepEqual(Object.keys(ARENA_KINDS), ['wall', 'lowWall', 'door', 'cover', 'fire', 'car', 'doorShut', 'enemy']);
});

/** The assault drill on the fire team: what it went through, and where. */
function assault(seed = 1) {
  const A = drillArena('assault');
  const solid = A.obstacles.filter((o) => o.kind === 'wall' || o.kind === 'cover').map(boxOf);
  const door = boxOf(A.obstacles.find((o) => o.id === 'door'));
  const seen = { vaulted: 0, through: 0, inDoor: 0, cover: null };
  const r = runGroupArena(fireteam(), agents, {
    seed,
    maxT: 90,
    flow: drillFlow('assault'),
    arena: A,
    until: (w, F) => {
      seen.vaulted += w.members.filter((m) => m.vaulting).length;
      for (const m of w.members) {
        if (solid.some((B) => inBox(B, m.p[0], m.p[2]))) seen.through++;
        if (!w.opened?.has('door') && inBox(door, m.p[0], m.p[2])) seen.inDoor++;
      }
      // (a second after all are in cover: settled there)
      const told = (w.events ?? []).find((e) => e.type === 'inCover');
      if (!seen.cover && told && w.time > told.time + 1) seen.cover = w.members.map((m) => [m.p[0], m.p[2], m.anim]);
      return F.stage === 'secure' && (seen.end ??= w.time) + 4 < w.time;
    },
  });
  return { ...r, seen };
}

test('the drill runs: advance in a wedge over the low wall, cover on contact, the door breached, the group inside', () => {
  const { w, F, stages, seen } = assault(1);
  assert.deepEqual(stages, ['advance', 'cover', 'breach', 'secure']);
  assert.equal(F.stage, 'secure');
  assert.ok(seen.vaulted > 0, 'over the low wall (vaulting)');
  assert.equal(w.group.formation.shape, 'line', 'inside: in a line');
  // (in cover: each crouched behind the crates or the low wall, not out past them towards the enemy)
  assert.ok(seen.cover, 'all in cover (inCover told)');
  for (const [x, z, anim] of seen.cover) {
    assert.ok(z > -19, `not past the crates (${x.toFixed(1)}, ${z.toFixed(1)})`);
    assert.equal(anim, DRILL.cover.anim, 'crouched');
  }
  // (the door: kicked in, then gone through; nobody through a wall or the shut door)
  const types = w.events.map((e) => e.type);
  assert.ok(types.indexOf('inCover') < types.indexOf('doorBreached') && types.indexOf('doorBreached') < types.indexOf('groupArrived'));
  assert.deepEqual(w.events.find((e) => e.type === 'doorBreached').door, 'door');
  assert.ok(w.opened.has('door'));
  assert.equal(seen.through, 0, 'nobody through a wall or the crates');
  assert.equal(seen.inDoor, 0, 'nobody through the shut door');
  for (const m of w.members) assert.ok(m.p[2] < -32.5, `${m.name} inside, past the door (z ${m.p[2].toFixed(1)})`);
  const L = w.members[0];
  assert.ok(Math.hypot(L.p[0], L.p[2] + 32 + 0.15 + DRILL.breach.into) < 1.5, `the leader where the drill puts him (${L.p[0].toFixed(1)}, ${L.p[2].toFixed(1)})`);
  // (a noise the world hears: the door kicked in)
  assert.ok(w.noises?.some((n) => n.kind === DRILL.breach.noise), 'the breach heard');
});

test('deterministic: the same seed, the same run', () => {
  const a = assault(3), b = assault(3);
  assert.deepEqual(a.stages, b.stages);
  assert.equal(a.t, b.t);
  assert.deepEqual(a.w.members.map((m) => m.p), b.w.members.map((m) => m.p));
  assert.deepEqual(a.w.events.map((e) => [e.type, e.time]), b.w.events.map((e) => [e.type, e.time]));
});

test('the preview: a man\'s clip for the renderer (on the move, the vault, crouched in cover)', () => {
  const g = { ...fireteam(), behaviour: { ...fireteam().behaviour, graph: { stages: [{ id: 's', rules: [{ id: 'c', on: { start: true }, do: [{ cover: 'threat' }] }] }] } }, arena: drillArena('assault') };
  const w = previewWorld(g, agents, { seed: 1 });
  stepGroupFlow(w, 1 / 30);
  const L = w.members[0];
  assert.equal(w.directive.kind, 'cover', 'the arena\'s enemy is the threat');
  assert.equal(L.moving, true, 'off to cover');
  for (let k = 0; k < 30 * 15; k++) stepGroupFlow(w, 1 / 30);
  assert.equal(L.moving, false);
  assert.equal(L.previewAnim, DRILL.cover.anim, 'crouched, aiming (render/enemies.js plays e.previewAnim)');
});

test('layering: the graph\'s modules import nothing of render/, models/, editor/, ui/; sim/groupFlows.js nothing of ai/', () => {
  const importsOf = (p) => [...readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8').matchAll(/(?:^|\n)\s*(?:import|export)\s[^'"]*?['"]([^'"]+)['"]/g)].map((m) => m[1]);
  for (const p of ['ai/groupFlow.js', 'ai/groupArena.js', 'ai/groupBehaviour.js', 'ai/groupFlowPresets.js', 'sim/groupFlows.js', 'sim/flowHost.js']) {
    const bad = importsOf(p).filter((to) => /(^|\/)(render|models|editor|ui)\//.test(to));
    assert.deepEqual(bad, [], p);
  }
  assert.deepEqual(importsOf('sim/groupFlows.js').filter((to) => to.includes('/ai/')), [], 'the sim reaches the graphs through sim/flowHost.js');
});

test('the editor: the drill under Squad drills, played in its own arena, copied with it; a link\'s section and graph', async () => {
  installFakeDom();
  assert.equal(FLOW_CATS.squad, 'Squad drills');
  assert.equal(FLOW_PRESETS.assault.cat, 'squad');
  const { mountGroupsPanel } = await import('../src/editor/groups/panel.js');
  const m = new Map();
  const S = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  saveGroups([normalizeGroup(fireteam())], S);
  const box = document.createElement('div');
  document.body.append(box);
  const shown = [];
  const P = mountGroupsPanel(box, { groups: () => loadGroups(S), agents: () => agents, save: (L) => saveGroups(L, S), groupId: 'preset-fireteam', onFlowPreset: (id) => shown.push(id) });
  P.section('behaviour');
  P.flow.preset('assault');
  assert.deepEqual(shown, ['assault'], 'the stage told: it plays the drill in its arena');
  assert.match(P.el.flow.querySelector('[data-id="grpFlowNote"]').textContent, /squad drill/i);
  assert.equal(P.el.strip.querySelector('[data-id="grpArena-wall"]').disabled, true, 'the palette off while the drill\'s arena is shown');
  assert.equal(P.group().arena, undefined, 'the fire team has no arena');
  P.el.flow.querySelector('[data-id="grpFlowAdopt"]').click();
  assert.deepEqual(P.group().behaviour.graph.stages.map((s) => s.id), ['advance', 'cover', 'breach', 'secure']);
  assert.equal(P.group().arena.obstacles.length, 7, 'its arena with it');
  assert.equal(P.el.strip.querySelector('[data-id="grpArena-wall"]').disabled, false);
  P.undo();
  assert.ok(!P.group().arena, 'one undo step: graph and arena');
  P.dispose?.();
  // (a link: ?mode=groups&group=preset-fireteam&section=behaviour&flow=assault)
  const was = globalThis.location;
  globalThis.location = { search: '?mode=groups&group=preset-fireteam&section=behaviour&flow=assault' };
  try {
    const box2 = document.createElement('div');
    document.body.append(box2);
    const Q = mountGroupsPanel(box2, { link: 'preset-fireteam', groups: () => loadGroups(S), agents: () => agents, save: (L) => saveGroups(L, S) });
    assert.equal(Q.flow.presetShown(), 'assault');
    assert.equal(Q.active(), 'behaviour');
    Q.dispose?.();
  } finally {
    globalThis.location = was;
  }
});
