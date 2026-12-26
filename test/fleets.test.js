// FEAT-193 (WP-FLEETS): groups of groups and fleets: a member a sub-group or a vessel with her crew; orders down the
// chain (commodore → captains → officers → men); morale up and down; a vessel's strategies; two fleets in line, one
// breaks on morale, the other boards (on the sea battle's sim, in node).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, cloneScene } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { normalizeGroup, memberList, subUnits, groupVehicles, GROUP_EXAMPLE_FILES, GROUP_KINDS } from '../src/ai/groups.js';
import { commandTree, vesselsOf, nodesOf, bindCrew, giveOrder, stepVesselMorale, stepCommand, weightedLevel, FLEET_RULES } from '../src/ai/fleets.js';
import { chooseVesselStrategy, vesselAssess, VESSEL_STRATEGIES } from '../src/ai/strategy.js';
import { lineStations } from '../src/ai/tactics.js';
import { bindFleet, fleetOrder } from '../src/ai/commanders/fleet.js';
import { seedRandom } from '../src/sim/rng.js';

/** A fleet of one squadron of two frigates (their crews their own default fifty). */
const fleetDef = (name, faction, names) => ({
  kind: 'fleet',
  name,
  faction,
  members: [{ group: { kind: 'fleet', name: `${name}: the van`, faction, members: names.map((n, k) => ({ vessel: 'frigate', name: n, seed: k + 1 })) } }],
});
const fakeCrew = (n) => Array.from({ length: n }, (_, k) => ({ k, role: k < 4 ? 'boy' : 'seaman' }));

test('a group’s member may be a group or a vessel with her crew; old groups load as they were', () => {
  const crew = { kind: 'crew', name: 'Her people', members: [{ agent: 'Seaman', count: 3, agentDef: { name: 'Seaman', kind: 'human', role: 'seaman' } }] };
  const G = normalizeGroup({ kind: 'fleet', name: 'Blue', faction: 'britain', members: [{ vessel: 'frigate', name: 'Arethusa', crew }, { group: 'Red van', count: 2 }, { group: { kind: 'fleet', name: 'Inshore', members: [{ vessel: 'frigate' }] } }, { vessel: 'galleon' }] });
  assert.equal(G.kind, 'fleet');
  assert.ok(GROUP_KINDS.fleet);
  assert.equal(G.members.length, 3, 'an unknown vessel left out');
  assert.equal(G.members[0].vessel, 'frigate');
  assert.equal(G.members[0].crew.name, 'Her people');
  assert.equal(G.members[1].group, 'Red van');
  assert.equal(G.members[2].group.members[0].vessel, 'frigate');
  // (not men of the fleet: memberList leaves them out; subUnits lists them, a name resolved from the library)
  assert.equal(memberList(G).length, 0);
  const red = normalizeGroup({ id: 'red-van', kind: 'fleet', name: 'Red van', members: [{ vessel: 'frigate' }] });
  const U = subUnits(G, [red]);
  assert.deepEqual(U.map((u) => u.as), ['vessel', 'group', 'group', 'group']);
  assert.equal(U[0].crew.name, 'Her people');
  // (normalized twice: the same)
  assert.deepEqual(normalizeGroup(G), G);
  // (nested no deeper than the rules allow)
  let deep = { kind: 'fleet', name: 'leaf', members: [{ vessel: 'frigate' }] };
  for (let k = 0; k < FLEET_RULES.depth.max + 3; k++) deep = { kind: 'fleet', name: `l${k}`, members: [{ group: deep }] };
  let n = normalizeGroup(deep), depth = 0;
  while (n?.members?.[0]?.group && typeof n.members[0].group === 'object') (n = n.members[0].group), depth++;
  assert.ok(depth <= FLEET_RULES.depth.max, `${depth} levels kept`);
  // the library's example groups (old files) load as they did: their members, no sub-units
  const ex = GROUP_EXAMPLE_FILES.flatMap((e) => e.file?.groups ?? []);
  assert.ok(ex.length > 3);
  for (const g of ex) {
    const N = normalizeGroup(g);
    assert.equal(N.members.length, (g.members ?? []).length, `${g.name}: every member kept`);
    assert.equal(subUnits(N).length, 0);
  }
});

test('a fleet placed from its file: her vessels in line ahead, tagged with the fleet and their places, her crew and flag with each', () => {
  const crew = { kind: 'crew', name: 'Her people', members: [] };
  const V = groupVehicles({ kind: 'fleet', name: 'Spanish squadron', faction: 'spain', members: [{ vessel: 'frigate', name: 'San Felipe', crew }, { vessel: 'frigate', name: 'Santa Rosa' }] });
  assert.equal(V.length, 2);
  assert.deepEqual(V.map((v) => v.type), ['frigate', 'frigate']);
  assert.deepEqual(V.map((v) => v.params.fleetSlot), [0, 1]);
  assert.ok(V[0].params.fleetDef && !V[1].params.fleetDef, 'the fleet’s group on its leader');
  assert.equal(V[0].params.nation, 'spain');
  assert.equal(V[0].params.crewGroup.name, 'Her people');
  assert.equal(Math.hypot(V[1].x - V[0].x, V[1].z - V[0].z), FLEET_RULES.line.spacing);
});

test('a line of vessels: line ahead each astern of the last, abreast out on the beam by turns', () => {
  assert.deepEqual(lineStations(3, 200), [[0, 0], [0, -200], [0, -400]]);
  assert.deepEqual(lineStations(5, 100, true), [[0, 0], [100, 0], [-100, 0], [200, 0], [-200, 0]]);
  assert.deepEqual(lineStations(0, 100), []);
});

test('a vessel’s strategy under her fleet’s order: by her morale, her men against his, the wind', () => {
  assert.deepEqual(Object.keys(VESSEL_STRATEGIES), ['lineAhead', 'weatherGauge', 'rake', 'board', 'breakOff']);
  const a = (o) => vesselAssess({ men: 50, enemyMen: 50, range: 400, upwind: 0, ...o });
  assert.equal(chooseVesselStrategy('lineAhead', a()), 'lineAhead');
  assert.equal(chooseVesselStrategy('board', a()), 'board');
  assert.equal(chooseVesselStrategy('board', a({ men: 20 })), 'rake', 'too few men to board: she rakes him');
  assert.equal(chooseVesselStrategy('rake', a({ range: 2000, upwind: 300 })), 'weatherGauge', 'far, and he has the gauge');
  assert.equal(chooseVesselStrategy('rake', a()), 'rake');
  assert.equal(chooseVesselStrategy('weatherGauge', a({ range: Infinity })), 'lineAhead', 'nobody to fight');
  assert.equal(chooseVesselStrategy('board', a({ broken: true })), 'breakOff', 'broken: she breaks off whatever the order');
  assert.equal(chooseVesselStrategy('board', a({ struck: true })), null);
  assert.deepEqual(weightedLevel([{ level: 1, weight: 1, broken: false }, { level: 0, weight: 3, broken: true }]), { level: 0.25, brokenShare: 0.75, weight: 4 });
});

test('orders down the chain: the commodore’s to each captain, each captain’s to his officers, theirs to their men; morale up and down', () => {
  const T = commandTree(fleetDef('Blue', 'britain', ['Arethusa', 'Minerva']));
  assert.equal(T.level, 'fleet');
  assert.equal(T.children[0].level, 'fleet');
  const [A, B] = vesselsOf(T);
  assert.deepEqual([A.name, B.name], ['Arethusa', 'Minerva']);
  for (const v of [A, B]) bindCrew(v, fakeCrew(40));
  assert.equal(A.children.reduce((s, d) => s + d.men.length, 0), 40, 'every man in a division');
  giveOrder(T, 'board', { t: 1 });
  assert.equal(A.order, 'board');
  assert.equal(A.pending.captain, 'board');
  const levels = T.log.map((e) => e.level);
  assert.deepEqual([...new Set(levels)], ['fleet', 'vessel', 'officer', 'men']);
  const first = T.log.findIndex((e) => e.level === 'men');
  assert.ok(levels.indexOf('fleet') < levels.indexOf('vessel') && levels.indexOf('vessel') < levels.indexOf('officer') && levels.indexOf('officer') < first, 'in that order');
  const boarders = A.children.find((d) => d.officer === 'boarders');
  assert.ok(boarders.men.every((m) => m.fleetOrder === 'standBy'));
  // up: one ship of two broken (her men down): the squadron, then the fleet, break
  stepVesselMorale(A, { lost: 30, size: 40 }, 1);
  assert.equal(A.morale.state, 'fleeing');
  const before = B.morale.level;
  const ev = stepCommand(T, 2);
  assert.deepEqual(ev.map((e) => [e.node.name, e.what]), [['Blue', 'broke'], ['Blue: the van', 'broke']]);
  // down: her consort shaken by it and ordered off; the standing order kept for a rally
  assert.ok(B.morale.level < before);
  assert.equal(B.order, 'breakOff');
  assert.equal(B.pending.captain, 'flee');
  assert.equal(T.standing, 'board');
  // rallied: their standing order again
  for (const v of [A, B]) Object.assign(v.morale, { level: 0.75, state: 'steady' });
  const ev2 = stepCommand(T, 3);
  assert.ok(ev2.some((e) => e.what === 'rallied'));
  assert.equal(B.order, 'board');
  assert.ok(nodesOf(T).length >= 2 + 2 * 4);
});

/** The sea battle's sim with two frigates a side, the camera far off; its random stream seeded (sim/rng.js: deterministic). */
function fleets() {
  const seeded = seedRandom(193);
  try {
    return fleetsRun();
  } finally {
    seeded.restore();
  }
}
function fleetsRun() {
  const sc = cloneScene(SCENARIOS.seaBattle);
  const [sea, f] = sc.objects;
  const ship = (nation, x, z, seed) => ({ ...JSON.parse(JSON.stringify(f)), params: { ...f.params, nation, seed, cruise: 90 }, x, z });
  sc.objects = [sea, ship('spain', 0, 0, 1), ship('spain', -220, 0, 3), ship('britain', 0, 30, 2), ship('britain', -220, 30, 4)];
  const sim = createSimulation(sc);
  const w = sim.world;
  w.eye = [-5000, 0, -5000];
  for (let k = 0; k < 6; k++) sim.step(sim.dt);
  const [A1, A2, B1, B2] = w.frigates;
  // two lines ahead, east, 30 m apart
  const place = (F, x, z) => Object.assign(F.ship.body, { X: x, Z: z, yaw: 0, vx: 1.5, vz: 0 });
  place(A1, 0, 0), place(A2, -220, 0), place(B1, 0, 30), place(B2, -220, 30);
  const FA = bindFleet(sim, fleetDef('Spanish squadron', 'spain', ['San Felipe', 'Santa Rosa']), [A1, A2]);
  const FB = bindFleet(sim, fleetDef('British squadron', 'britain', ['Arethusa', 'Minerva']), [B1, B2]);
  fleetOrder(sim, FA, 'lineAhead', { enemy: FB });
  fleetOrder(sim, FB, 'lineAhead', { enemy: FA });
  for (let k = 0; k < 10; k++) sim.step(sim.dt);
  fleetOrder(sim, FA, 'engage');
  fleetOrder(sim, FB, 'board');
  // (a raking broadside's work: the Spanish flagship's men cut down)
  for (const m of A1.crew.men.slice(0, 22)) m.hurt = { t: 0, lasting: true };
  const seen = { broke: null, fled: new Set() };
  for (let k = 0; k < 600 && (w.boardings ?? []).length + (w.prizes ?? []).length < 2; k++) {
    sim.step(sim.dt);
    if (!seen.broke && FA.root.morale.state === 'fleeing') seen.broke = w.time;
    for (const F of [A1, A2]) if (F.fleeing || F.battle?.state === 'flight') seen.fled.add(F);
  }
  return { sim, w, FA, FB, A1, A2, B1, B2, seen, boardings: [...(w.boardings ?? []), ...(w.prizes ?? [])] };
}

test('two fleets in line: one breaks on morale, the other boards', () => {
  const R = fleets();
  const { FA, FB, A1, A2, B1, B2, seen } = R;
  // the Spanish: their flagship broken by her losses, the squadron and the fleet with her, both ships ordered off
  assert.ok(seen.broke != null, 'the Spanish fleet broke');
  assert.equal(FA.vessels[0].morale.state, 'fleeing');
  assert.match(FA.root.morale.why, /broken|morale/);
  assert.deepEqual(FA.vessels.map((v) => v.order), ['breakOff', 'breakOff']);
  assert.ok(seen.fled.has(A1) && seen.fled.has(A2), 'both Spanish captains ran (flee: away from him, every sail)');
  // the British: steady, each ship laid alongside hers in the line and boarding her
  assert.notEqual(FB.root.morale.state, 'fleeing');
  assert.deepEqual(FB.vessels.map((v) => v.order), ['board', 'board']);
  const pairs = R.boardings.map((b) => [b.att, b.def]);
  assert.ok(pairs.some(([a, d]) => a === B1 && d === A1), 'Arethusa boards San Felipe');
  assert.ok(pairs.some(([a, d]) => a === B2 && d === A2), 'Minerva boards Santa Rosa');
  // the chain's log: the commodore's order, the captains', the officers', the men's; the break
  const L = FB.root.log;
  assert.ok(L.some((e) => e.level === 'vessel' && e.order === 'board' && /Arethusa/.test(e.to)));
  assert.ok(L.some((e) => e.level === 'officer' && e.order === 'beatToQuarters'));
  assert.ok(L.some((e) => e.level === 'men' && e.order === 'standBy' && e.n > 0));
  assert.ok(FA.root.log.some((e) => e.level === 'morale' && /broken/.test(e.order)));
  // deterministic: the same again
  const S = fleets();
  assert.equal(S.seen.broke, seen.broke);
  assert.deepEqual(S.FA.root.log.map((e) => `${e.t}:${e.to}:${e.order}`), FA.root.log.map((e) => `${e.t}:${e.to}:${e.order}`));
  assert.equal(S.w.time, R.w.time);
});

test('a fleet from a scene file: the frigates tagged with it bound to it, the second steering for her station astern of the first', () => {
  const sc = cloneScene(SCENARIOS.seaBattle);
  const [sea] = sc.objects;
  const V = groupVehicles({ kind: 'fleet', name: 'Spanish squadron', faction: 'spain', members: [{ vessel: 'frigate', name: 'San Felipe', seed: 1 }, { vessel: 'frigate', name: 'Santa Rosa', seed: 3 }] });
  // (the second well off her station: beside the leader, 370 m out)
  sc.objects = [sea, ...V.map((v, k) => ({ type: 'frigate', params: { ...v.params, cruise: 90, way: -1 }, x: 30 + (k ? 370 : 0), z: 30, y: 7 }))];
  const sim = createSimulation(sc);
  const w = sim.world;
  w.eye = [-5000, 0, -5000];
  sim.step(sim.dt);
  sim.step(sim.dt);
  assert.equal(w.fleets?.length, 1, 'bound');
  const [lead, v] = w.fleets[0].vessels;
  assert.deepEqual([lead.name, v.name], ['San Felipe', 'Santa Rosa']);
  assert.deepEqual([lead.order, v.order], ['lineAhead', 'lineAhead']);
  const off0 = v.offStation;
  for (let k = 0; k < 800; k++) sim.step(sim.dt);
  // her station: spacing m astern of the leader, on his heading
  const L = lead.F.ship, yaw = L.body.yaw, p = L.toWorld([0, 0, 0]);
  const along = (v.station[0] - p[0]) * Math.cos(yaw) - (v.station[1] - p[2]) * Math.sin(yaw);
  assert.ok(Math.abs(along + FLEET_RULES.line.spacing) < 20, `astern of him (${along.toFixed(0)} m along his heading)`);
  assert.ok(v.offStation < off0 - 100, `closing her station (${off0.toFixed(0)} → ${v.offStation.toFixed(0)} m)`);
});
