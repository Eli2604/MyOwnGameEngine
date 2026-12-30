import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { AGENT_PRESETS, normalizeAgent } from '../src/ai/agents.js';
import {
  GROUP_PRESETS, GROUP_KINDS, GROUP_CATS, FORMATIONS, normalizeGroup, ensureGroups, loadGroups, saveGroups, groupMenu, newGroup, duplicateGroup, renameGroup, deleteGroup,
  groupTemplatesFor, exportGroups, importGroups, groupObject, groupParams, formationSlots, memberList, groupByName, inHome,
} from '../src/ai/groups.js';
import { previewWorld, stepGroup, flockStats } from '../src/ai/groupBehaviour.js';
import { MODELS } from '../src/models/index.js';
import { buildScene } from '../src/models/voxelizer.js';
import { rigBoxes, overlaps, RIG_LAYOUT } from '../src/rig/layout.js';
import { holds, groupState } from '../src/story/story.js';

const doc = installFakeDom();
const { TopBar, MODULES, moduleOf } = await import('../src/editor/topBar.js');
const { mountGroupsPanel, openNewGroup, GROUP_SECTIONS } = await import('../src/editor/groups/panel.js');
const { openOverlay, setOverlaySection, closeOverlays } = await import('../src/ui/overlay.js');

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
}
const agents = AGENT_PRESETS.map(normalizeAgent);
const preset = (id) => GROUP_PRESETS.find((g) => g.id === id);
const resolved = (type, given) => ({ ...Object.fromEntries(Object.entries(MODELS[type].params).map(([k, s]) => [k, s.value])), ...given });

test('the library: seeded once with the presets, listed under its three headings; new, duplicate, rename, delete; saved and loaded', () => {
  const S = memory();
  const lib = ensureGroups(S);
  assert.equal(lib.length, GROUP_PRESETS.length);
  assert.deepEqual(loadGroups(S).map((g) => g.name), lib.map((g) => g.name), 'kept in fireSim.groups');
  assert.ok(S.m.has('fireSim.groups'));
  const menu = groupMenu(lib);
  assert.deepEqual(menu.map((c) => c.label), Object.values(GROUP_CATS), 'squads, patrols and crews; flocks, herds and packs; schools and troops; rigged objects');
  assert.deepEqual(menu[0].groups.map((g) => g.kind).sort(), ['cohort', 'cohort', 'crew', 'horse', 'patrol', 'squad', 'squad']);
  // new: blank, from a preset of its kind, a copy of one in the library; names unique
  assert.deepEqual(groupTemplatesFor(lib, 'herd').map((t) => t[0]).slice(0, 3), ['', 'p:preset-deer', 'p:preset-sheep']);
  const a = newGroup(lib, { name: 'Gate guards', kind: 'patrol', from: 'p:preset-guards' });
  assert.equal(a.kind, 'patrol');
  assert.equal(a.members[0].agent, 'Foot soldier');
  assert.ok(a.behaviour.route.length >= 3, 'the preset’s route');
  assert.notEqual(a.id, 'preset-guards', 'an id of its own');
  const b = newGroup(lib, { name: 'Gate guards', kind: 'flock' });
  assert.equal(b.name, 'Gate guards 2');
  assert.equal(b.formation.shape, 'cloud', 'a blank flock: a cloud, flocking');
  assert.equal(b.behaviour.mode, 'flock');
  const c = duplicateGroup(lib, a.id);
  assert.equal(c.name, 'Gate guards (copy)' /* WP-DUPLICATE: files/duplicate.js copyName */);
  assert.equal(lib.indexOf(c), lib.indexOf(a) + 1, 'beside it');
  assert.deepEqual(c.behaviour.route, a.behaviour.route);
  assert.equal(renameGroup(lib, c.id, 'Gate guards'), false, 'a name taken');
  assert.equal(renameGroup(lib, c.id, '  '), false, 'an empty name');
  assert.ok(renameGroup(lib, c.id, 'Night guards'));
  assert.equal(groupByName(lib, 'night GUARDS').id, c.id, 'by name, case aside');
  assert.ok(deleteGroup(lib, preset('preset-wolves').id));
  saveGroups(lib, S);
  const again = ensureGroups(S);
  assert.ok(!again.some((g) => g.name === 'Wolf pack'), 'one deleted is not put back');
  assert.ok(again.some((g) => g.name === 'Night guards'));
  // exported with its agents' definitions; imported under a new id where its id is taken
  const json = exportGroups([a], agents);
  assert.ok(JSON.parse(json).groups[0].members[0].agentDef, 'its agents with it');
  const added = importGroups(again, json);
  assert.equal(added.length, 1);
  assert.notEqual(added[0].id, a.id);
  assert.equal(added[0].name, 'Gate guards 3');
  assert.deepEqual(importGroups(again, 'not json'), []);
});

test('the presets: fourteen (the palm grove, FEAT-181, of rigged objects), each its own (kind, members, formation, behaviour), every kind there, their members found', () => {
  assert.equal(GROUP_PRESETS.length, 14);
  const names = GROUP_PRESETS.map((g) => g.name);
  assert.equal(new Set(names).size, 14);
  // (a fleet, FEAT-193, is a group of groups and vessels, no men of its own: test/fleets.test.js)
  assert.deepEqual([...new Set(GROUP_PRESETS.map((g) => g.kind))].sort(), Object.keys(GROUP_KINDS).filter((k) => GROUP_KINDS[k].members !== 'groups').sort(), 'squads, patrols, crews, flocks, herds, packs, schools, troops, cohorts, horse');
  const sig = GROUP_PRESETS.map((g) => JSON.stringify({ ...normalizeGroup(g), id: 0, name: 0, notes: 0 }));
  assert.equal(new Set(sig).size, 14, 'no two alike');
  for (const g of GROUP_PRESETS) assert.ok(memberList(g, agents).length >= 2, `${g.name}: its members`);
  assert.equal(memberList(preset('preset-starlings'), agents)[0].species, 'starling');
  assert.equal(memberList(preset('preset-wolves'), agents)[0].ref, 'wolf');
  assert.equal(normalizeGroup(preset('preset-sniper')).members.reduce((n, m) => n + m.count, 0), 2, 'a two-man sniper team');
  assert.equal(normalizeGroup(preset('preset-guards')).members[0].count, 3, 'a guard patrol of 3');
  assert.equal(normalizeGroup(preset('preset-jeep')).behaviour.vehicle, 'jeep');
  assert.ok(memberList(preset('preset-sheep'), agents).some((m) => m.as === 'dog'), 'a sheep flock with a dog');
});

test('formations: a line, a wedge, a column, a circle, a loose herd, a flock cloud; the leader in front, no two on one spot', () => {
  for (const shape of Object.keys(FORMATIONS)) {
    const S = formationSlots(shape, 9, 2, { seed: 3 });
    assert.equal(S.length, 9);
    assert.deepEqual(S[0].slice(0, 1), [0], `${shape}: the leader at the origin`);
    for (let i = 0; i < 9; i++) for (let j = i + 1; j < 9; j++) assert.ok(Math.hypot(S[i][0] - S[j][0], S[i][1] - S[j][1], S[i][2] - S[j][2]) > 0.5, `${shape}: ${i} and ${j} apart`);
  }
  const line = formationSlots('line', 5, 2);
  assert.ok(line.every((p) => p[2] === 0), 'a line abreast');
  const col = formationSlots('column', 5, 2);
  assert.ok(col.every((p, k) => p[0] === 0 && p[2] === k * 2), 'a column, one behind the other');
  const w = formationSlots('wedge', 5, 2);
  assert.ok(w.slice(1).every((p) => p[2] > 0), 'a wedge: the others behind the leader');
  assert.ok(Math.abs(w[1][0] + w[2][0]) < 1e-9, 'and on both sides of him');
  const aloft = formationSlots('cloud', 12, 1, { aloft: true });
  assert.ok(aloft.every((p) => p[1] >= 4), 'a flock of birds in the air');
});

test('placing a group: one object that builds its members in formation, with its behaviour; the scene keeps a copy of it', () => {
  const ft = groupObject(preset('preset-fireteam'), agents);
  assert.equal(ft.type, 'agentGroup');
  assert.equal(ft.params.groupId, 'preset-fireteam');
  assert.ok(ft.params.def.members.every((m) => m.agentDef), 'its agents’ definitions copied in');
  // (no library needed to build it: the copy is enough)
  const built = MODELS.agentGroup.build(resolved('agentGroup', JSON.parse(JSON.stringify(ft.params))));
  assert.equal(built.enemies.length, 4);
  const slots = formationSlots('wedge', 4, 3, { seed: 1 });
  assert.deepEqual(built.enemies.map((e) => [e.p[0], e.p[2]]), slots.map((p) => [p[0], p[2]]), 'in the wedge');
  assert.deepEqual(built.enemies[0].p, [0, 0, 0], 'the leader in front');
  assert.ok(built.enemies.slice(1).every((e) => e.p[2] > 0), 'the others behind him, in the wedge');
  assert.equal(slots.length, 4);
  assert.deepEqual(built.enemies.map((e) => e.name), ['Officer', 'Foot soldier', 'Foot soldier', 'Medic'], 'as designed');
  assert.ok(built.enemies.every((e) => e.group === 'Fire team' && e.side === 'red' && e.unit === 'Alpha' && e.squad), 'a squad of their own, of the group');
  assert.ok(built.enemies[0].squadSkills.includes('suppressFlank'), 'its tactics');
  // into a world: the members there, carrying the group's name
  const { world } = buildScene({ world: { size: [30, 6, 30], h: 0.25 }, objects: [{ ...JSON.parse(JSON.stringify(ft)), x: 15, z: 15 }] });
  assert.equal(world.enemies.length, 4);
  assert.ok(world.enemies.every((e) => e.group === 'Fire team'));
  assert.ok(Math.abs(world.enemies[0].p[0] - 15) < 0.3 && Math.abs(world.enemies[0].p[2] - 15) < 0.3, 'where it was put');
  // a patrol: its route as the object's drawn patrol path (Edit world's ◇ Patrols edit it), walked by its men
  const gp = groupObject(preset('preset-guards'), agents);
  assert.match(gp.params.patrolPath, /^0,0 6s look; 16,0; 16,-16 6s look; 0,-16$/);
  const gw = buildScene({ world: { size: [40, 6, 40], h: 0.25 }, objects: [{ ...gp, x: 12, z: 28 }] }).world;
  assert.equal(gw.enemies.length, 3);
  assert.ok(gw.enemies.every((e) => e.area?.mode === 'route' && e.area.corners.length === 4), 'on its route');
  // a crew: its vehicle beside it
  const jc = groupObject(preset('preset-jeep'), agents);
  assert.equal(jc.children?.[0]?.type, 'car');
  assert.equal(jc.children[0].params.crewBoard, 'walk in');
  // a herd: one herd of its species, in a loose herd; a sheep flock's dog; a flock in the air
  const deer = MODELS.agentGroup.build(resolved('agentGroup', groupParams(preset('preset-deer'), agents)));
  assert.equal(deer.animals.length, 8);
  assert.ok(deer.animals.every((a) => a.species === 'deer' && a.group === 'Red deer herd' && a.p[1] === 0));
  assert.equal(deer.animals.filter((a) => a.male).length, 1, 'a stag and his hinds');
  const sheep = MODELS.agentGroup.build(resolved('agentGroup', groupParams(preset('preset-sheep'), agents)));
  assert.equal(sheep.animals.length, 14);
  assert.equal(sheep.dogs.length, 1);
  assert.equal(sheep.dogs[0].mode, 'guard');
  const birds = MODELS.agentGroup.build(resolved('agentGroup', groupParams(preset('preset-starlings'), agents)));
  assert.ok(birds.animals.every((a) => a.species === 'starling' && a.aloft && a.p[1] >= 4), 'starlings in the air');
  const wolves = MODELS.agentGroup.build(resolved('agentGroup', groupParams(preset('preset-wolves'), agents)));
  assert.ok(wolves.dogs.length === 6 && wolves.dogs.every((d) => d.breed === 'wolf' && d.mode === 'search' && !d.unit));
  const fish = MODELS.agentGroup.build(resolved('agentGroup', groupParams(preset('preset-sardines'), agents)));
  assert.deepEqual(fish.seaLife[0].schoolKinds, ['sardine']);
  assert.equal(fish.seaLife[0].fishPerSchool, 60);
  const apes = MODELS.agentGroup.build(resolved('agentGroup', groupParams(preset('preset-apes'), agents)));
  assert.equal(apes.props[0].type, 'apes');
  assert.equal(apes.props[0].params.count, 7);
});

test('a flock flocks: over the steps it keeps together (cohesion) and no two touch (separation)', () => {
  const g = normalizeGroup({ ...preset('preset-starlings'), formation: { shape: 'cloud', spacing: 0.9 } });
  const w = previewWorld(g, agents, { seed: 2 });
  assert.equal(w.animals.length, 40);
  // scattered at first, wider than a flock keeps
  for (const m of w.members) (m.p[0] *= 3), (m.p[2] *= 3);
  const before = flockStats(w.members);
  for (let k = 0; k < 300; k++) stepGroup(w, 1 / 30);
  const after = flockStats(w.members);
  assert.ok(after.spread < before.spread, `drawn together (${before.spread.toFixed(1)} → ${after.spread.toFixed(1)} m)`);
  assert.ok(after.meanNearest > 0.35, `apart (${after.meanNearest.toFixed(2)} m to the nearest, on the mean)`);
  // aligned: they fly one way, more or less
  const C = after.centre;
  const v = Math.hypot(C.vx, C.vz), mean = w.members.reduce((s, m) => s + Math.hypot(m.vel[0], m.vel[2]), 0) / w.members.length;
  assert.ok(v / mean > 0.5, `aligned (${(v / mean).toFixed(2)})`);
  assert.ok(w.members.every((m) => m.air && m.p[1] > 2), 'in the air');
  // without separation they crowd closer
  const crowd = previewWorld({ ...g, behaviour: { ...g.behaviour, flock: { ...g.behaviour.flock, separation: 0 } } }, agents, { seed: 2 });
  for (let k = 0; k < 300; k++) stepGroup(crowd, 1 / 30);
  assert.ok(flockStats(crowd.members).meanNearest < after.meanNearest, 'separation keeps them apart');
});

test('a herd grazes and moves on, and flees together from a threat', () => {
  const w = previewWorld(preset('preset-deer'), agents, { seed: 5 });
  const start = flockStats(w.members).centre;
  let grazing = 0;
  for (let k = 0; k < 900; k++) {
    stepGroup(w, 1 / 15);
    grazing += w.members.filter((m) => m.anim === 'graze').length;
  }
  assert.ok(grazing > 0, 'heads down, grazing');
  assert.ok(w.members.every((m) => m.speed < 1), 'at a grazing pace');
  const mid = flockStats(w.members);
  assert.ok(Math.hypot(mid.centre.x - start.x, mid.centre.z - start.z) > 1, 'moved on');
  assert.ok(w.members.every((m) => inHome(w.group.home, m.p[0], m.p[2])), 'within its home area');
  assert.ok(mid.spread < 20, 'together');
  // a threat close by: they all run, away from it
  const C = mid.centre;
  w.threat = [C.x + 10, C.z];
  const d0 = w.members.map((m) => Math.hypot(m.p[0] - w.threat[0], m.p[2] - w.threat[1]));
  for (let k = 0; k < 30; k++) stepGroup(w, 1 / 15);
  assert.ok(w.alarm, 'alarmed');
  assert.ok(w.members.every((m) => m.anim === 'run'), 'running');
  const d1 = w.members.map((m) => Math.hypot(m.p[0] - w.threat[0], m.p[2] - w.threat[1]));
  assert.ok(d1.every((d, k) => d > d0[k]), 'all away from it');
  assert.ok(flockStats(w.members).spread < mid.spread + 8, 'together');
  for (let k = 0; k < 600 && w.alarm; k++) stepGroup(w, 1 / 15);
  assert.ok(!w.alarm, 'calm again far enough off');
});

test('a patrol walks its route: point by point in order, waiting at its posts, the others in file behind', () => {
  const w = previewWorld(preset('preset-guards'), agents);
  const R = w.group.behaviour.route;
  let waited = 0;
  for (let k = 0; k < 30 * 120 && w.visited.length < R.length + 1; k++) {
    stepGroup(w, 1 / 30);
    if (w.wait > 0 && R[w.leg].post) waited++;
  }
  assert.deepEqual(w.visited.slice(0, R.length + 1), [0, 1, 2, 3, 0], 'in order, round again');
  assert.ok(waited / 30 > 6, `waited at the posts (${(waited / 30).toFixed(1)} s)`);
  // the others behind the leader as he walks
  for (let k = 0; k < 60; k++) stepGroup(w, 1 / 30);
  const [L, ...rest] = w.members;
  for (const m of rest) assert.ok(Math.hypot(m.p[0] - L.p[0], m.p[2] - L.p[2]) < 9, 'in file near him');
});

test('the Story names a group: its members down, alerted, fled (story.js groupState, the group condition)', () => {
  const w = { enemies: [{ group: 'Guard patrol', p: [0, 0, 0], state: 'patrol' }, { group: 'Guard patrol', p: [0, 0, 0], dead: true }, { group: 'Other', p: [0, 0, 0] }], animals: [{ group: 'Red deer herd', p: [80, 0, 0], home: [0, 0, 0], range: 30, fear: 1 }] };
  assert.deepEqual(groupState(w, 'guard patrol'), { members: 2, dead: 1, down: 1, asleep: 0, alerted: 0, seen: 0, fled: 0, joined: 0, alive: 1 });
  const ctx = { group: (n) => groupState(w, n) };
  assert.equal(holds({ group: 'Guard patrol', state: 'down' }, {}, ctx), false, 'all of them: not yet');
  assert.equal(holds({ group: 'Guard patrol', state: 'down', count: 1 }, {}, ctx), true);
  w.enemies[0].dead = true;
  assert.equal(holds({ group: 'Guard patrol', state: 'down' }, {}, ctx), true);
  assert.equal(holds({ group: 'Red deer herd', state: 'fled' }, {}, ctx), true);
  assert.equal(holds({ group: 'Red deer herd', state: 'seen' }, {}, ctx), true);
  assert.equal(holds({ group: 'Red deer herd', state: 'alerted', count: 1 }, {}, ctx), true, 'seen, under its new name: alerted');
  assert.equal(holds({ group: 'Nobody', state: 'down' }, {}, ctx), false);
});

test('the top bar: 👥 Groups after the Rig; its sections in the second row; Groups → Rig → Groups brings its panels back as they were', () => {
  assert.deepEqual(MODULES.map((m) => m.key), ['scene', 'rig', 'groups', 'objects', 'vehicles', 'story']);
  assert.equal(moduleOf('groups'), 'groups');
  const T = new TopBar({});
  doc.body.append(T.el);
  assert.equal(T.mods.groups.name.textContent, '👥 Groups:');
  const S = memory();
  let lib = ensureGroups(S);
  const box = doc.createElement('div');
  doc.body.append(box);
  T.setActive('groups');
  const P = mountGroupsPanel(box, { toolbar: T.tools('groups'), groups: () => (lib = loadGroups(S)), agents: () => agents, save: (L) => saveGroups(L, S), groupId: 'preset-deer' });
  T.own('groups', P.el.list, P.el.props, P.el.strip);
  assert.deepEqual(T.tools('groups').querySelectorAll('[data-section]').map((b) => b.textContent), ['Members', 'Behaviour', 'Place'], 'WP-GROUPSUX: Formation and Home area are foldable groups of the right pane');
  assert.deepEqual(GROUP_SECTIONS.map((s) => s[0]), ['members', 'behaviour', 'place']);
  assert.equal(P.group().name, 'Red deer herd');
  assert.equal(P.el.list.querySelectorAll('[data-member]').length, 8, 'its members in the left dock');
  // the section's panel only, in the right dock; the strip in Behaviour only
  T.tools('groups').querySelector('[data-section="behaviour"]').click();
  assert.equal(P.active(), 'behaviour');
  assert.equal(P.el.props.querySelectorAll('.panel').length, 1);
  assert.equal(P.el.strip.hidden, false);
  // an overlay of the Groups' (the new group dialog) and its panels: hidden in the Rig, back on return
  setOverlaySection('groups', 'behaviour');
  const ov = openOverlay({ title: 'Something of the Groups’', dock: 'left' });
  const visible = () => doc.body.querySelectorAll('.ov-back').filter((b) => !b.hidden);
  for (const k of ['rig', 'story', 'scene']) {
    T.setActive(k);
    assert.equal(T.rows.groups.hidden, true, `${k}: not the Groups' sections`);
    assert.equal(P.el.list.hidden, true, `${k}: not its members`);
    assert.equal(P.el.props.hidden, true);
    assert.equal(P.el.strip.hidden, true);
    assert.equal(visible().length, 0, `${k}: none of its overlays`);
  }
  T.setActive('groups');
  assert.equal(T.rows.groups.hidden, false);
  assert.equal(P.el.list.hidden, false, 'back as it was');
  assert.equal(P.el.strip.hidden, false, 'the strip as it was (Behaviour)');
  assert.equal(visible()[0], ov.back);
  closeOverlays();
  // edits: autosaved to the library (at once on flush)
  T.tools('groups').querySelector('[data-section="members"]').click();
  P.fold('formation', false);
  P.el.props.querySelector('[data-id="grpShape-line"]').click();
  assert.equal(P.group().formation.shape, 'line');
  P.flush();
  assert.equal(loadGroups(S).find((g) => g.id === 'preset-deer').formation.shape, 'line');
  // ＋ Add members (the left pane, WP-GROUPSUX): the library's agents with counts (the squad designer's), species with counts
  P.el.list.querySelector('[data-id="grpAddMembers"]').click();
  assert.ok(P.el.list.querySelector('[data-agent="Rex"]'), 'the library’s agents');
  assert.ok(P.el.list.querySelector('[data-species="deer"]'), 'its species');
  P.el.list.querySelector('[data-id="grpAddSpecies"]').click();
  assert.equal(P.group().members.length, 2);
  // the Place section: one object into the scene
  let placed = null;
  const P2 = mountGroupsPanel(doc.createElement('div'), { groups: () => loadGroups(S), agents: () => agents, groupId: 'preset-fireteam', place: (G) => (placed = groupObject(G, agents)) });
  P2.section('place');
  P2.el.props.querySelector('[data-id="grpPlace"]').click();
  assert.equal(placed.type, 'agentGroup');
  assert.equal(placed.params.name, 'Fire team');
  T.el.remove();
  box.remove();
});

test('+ New group…: name, kind (by heading), what it starts from; created and saved', () => {
  const S = memory();
  const lib = ensureGroups(S);
  let made = null;
  const ov = openNewGroup(lib, { save: (L) => saveGroups(L, S), onCreate: (g) => (made = g) });
  const q = (id) => ov.panel.querySelector(`[data-id="${id}"]`);
  q('ngName').value = 'North herd';
  q('ngName').dispatch('input');
  q('ngKind').value = 'herd';
  q('ngKind').dispatch('change');
  assert.equal(q('ngFrom').value, 'p:preset-deer');
  q('ngCreate').click();
  assert.equal(made.name, 'North herd');
  assert.equal(made.kind, 'herd');
  assert.equal(made.members[0].species, 'deer');
  assert.ok(loadGroups(S).some((g) => g.name === 'North herd'));
  closeOverlays();
});

test('the layout rule in the Groups: at 1280×720 and 1920×1080, in every section, no two panels overlap', () => {
  for (const [w, h] of [[1280, 720], [1920, 1080]])
    for (const [section] of GROUP_SECTIONS)
      for (const fold of [false, true]) {
        // (its strip in Behaviour only, as a Rig section with the transport)
        const B = rigBoxes(w, h, { section: section === 'behaviour' ? 'anim' : 'agent', fold });
        const list = Object.entries(B).filter(([k, b]) => b && k !== 'view');
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) assert.ok(!overlaps(list[i][1], list[j][1]), `${w}×${h} ${section}: ${list[i][0]} over ${list[j][0]}`);
        assert.ok(B.view.w >= 300, 'the group has room');
        assert.equal(!!B.strip, section === 'behaviour');
      }
  assert.equal(RIG_LAYOUT.bar, 70);
});

test("a ship's crew as a group (PLAN3 GO): its stations as its formation, its vessel and its orders kept through the library (saved, loaded, exported, imported)", async () => {
  const { SHIP_CREW_GROUPS } = await import('../src/ai/crews/crewGroups.js');
  const store = memory();
  const lib = SHIP_CREW_GROUPS.map((g) => normalizeGroup(g));
  saveGroups(lib, store);
  const back = loadGroups(store);
  assert.deepEqual(back, lib, 'saved and loaded the same');
  const F = back.find((g) => g.name === 'Frigate crew');
  assert.equal(F.formation.shape, 'stations');
  assert.equal(F.formation.slots.length, 50);
  assert.equal(F.behaviour.vessel, 'frigate');
  assert.deepEqual(F.behaviour.orders.map((o) => o.id), ['setSail', 'furl', 'brace', 'letGo', 'weigh', 'beatToQuarters', 'fireParty', 'carpenter']);
  assert.ok(F.behaviour.orders.find((o) => o.id === 'fireParty').preempt.length === 2);
  const added = importGroups([], exportGroups(back, []));
  assert.deepEqual(added.map((g) => ({ ...g, id: 0 })), back.map((g) => ({ ...g, id: 0 })), 'exported and imported whole');
  assert.equal(F.kind, 'crew');
  assert.ok(groupMenu(back).some((c) => c.groups.includes(F)), 'listed under the crews');
});
