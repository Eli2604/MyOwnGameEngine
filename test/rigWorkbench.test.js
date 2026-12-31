// FEAT-170 … FEAT-181 workbench: one section order for every rig kind, hit zone CRUD and hits,
// view switches, pivot skeletons and IK clips, environment step, species groom presets and the panel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import {
  RIG_SECTIONS, RIG_SECTION_IDS, sectionApplies, normalizeZone, normalizeZones, listZones, addZone,
  updateZone, removeZone, hitZone, FORCE_KEYS, VIEW_PARTS, normalizeView, toggleView,
  pivotSkeleton, pivotClips, sampleIK, ENVIRONMENTS, normalizeEnvironment, stepEnvironment,
  SPECIES_KEYS, speciesGroomPreset, rigNavIds, rigLayoutOf, loadWorkbench, saveWorkbench, normalizeWorkbenchItem,
  OWN_SECTION_IDS, ownSections, agentPaneOf, sectionOfAgentPane, mocapWhyNot, keysWhyNot,
} from '../src/rig/rigWorkbench.js';
import { sectionsFor } from '../src/rig/agentPanel.js';
import { mountRigWorkbenchPanel } from '../src/rig/rigWorkbenchPanel.js';
import { rigDoorExample, loadRigEvents } from '../src/rig/rigEvents.js';
import { loadSpeciesPresets } from '../src/sim/groomPresets.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m };
};

test('FEAT-170: one section order for every kind; a section says when it does not apply', () => {
  // (FEAT-381: and 📁 Import/Export, the rig file's, in the sub navigation)
  assert.deepEqual(RIG_SECTION_IDS, ['animations', 'events', 'hitZones', 'view', 'hit', 'skeleton', 'physics', 'tuning', 'munitions', 'layout', 'io']);
  for (const k of ['human', 'dog', 'animal', 'dragon', 'car', 'tank', 'jet', 'boat', 'ship', 'plant']) {
    for (const s of RIG_SECTION_IDS) assert.equal(typeof sectionApplies(s, k), 'boolean', `${s} ${k}`);
    assert.equal(sectionApplies('view', k), true);
    assert.equal(sectionApplies('physics', k), true);
  }
  assert.equal(sectionApplies('hitZones', 'plant'), false);
  assert.equal(sectionApplies('skeleton', 'plant'), false);
});

test('FEAT-172: hit zones on any item: create, name, move, resize, link, damage criteria, remove', () => {
  let E = { hitZones: [] };
  E = addZone(E, { name: 'Engine', center: [0.5, 0.3, 0], size: [0.3, 0.2, 0.2], multiplier: 2, hp: 120, effect: 'fire', amount: 2, linkedPart: 'Engine' });
  E = addZone(E, { name: 'Wing', center: [0, 1, 0.8], size: [1.5, 0.1, 0.6], multiplier: 1.5, hp: 40, effect: 'break', amount: 1, linkedPart: 'Wing' });
  assert.equal(listZones(E).length, 2);
  assert.equal(listZones(E)[0].linkedPart, 'Engine');
  assert.throws(() => addZone(E, { name: 'Engine' }), /already there/);
  E = updateZone(E, 'Engine', { center: [0.6, 0.4, 0], size: [0.4, 0.3, 0.3], hp: 150, amount: 3 });
  const eng = listZones(E).find((z) => z.name === 'Engine');
  assert.deepEqual(eng.center, [0.6, 0.4, 0]);
  assert.deepEqual(eng.size, [0.4, 0.3, 0.3]);
  assert.equal(eng.hp, 150);
  assert.equal(eng.amount, 3);
  E = removeZone(E, 'Wing');
  assert.deepEqual(listZones(E).map((z) => z.name), ['Engine']);
  // kept on an entry's hitZones with an id, made on any entry by the assistant / panel
  const Z = normalizeZone({ name: 'Head', effect: 'kill', hp: 10, multiplier: 3 }, 0);
  assert.equal(Z.id, 'zone-head');
  assert.equal(normalizeZones([Z, Z]).length, 2);
  assert.equal(normalizeZones([Z, Z])[1].id, 'zone-head-1');
});

test('FEAT-174: hit it: force × multiplier, hp falls, the effect plays when broken or on fire', () => {
  let E = { hitZones: [] };
  E = addZone(E, { name: 'Head', multiplier: 3, hp: 50, effect: 'kill', amount: 1 });
  E = addZone(E, { name: 'Tank', multiplier: 0.5, hp: 200, effect: 'leak', amount: 5 });
  const r1 = hitZone(E, 'Head', 'bullet'); // 60 × 3 = 180 > 50
  assert.equal(r1.damage, 180);
  assert.equal(r1.hpAfter, 0);
  assert.equal(r1.broken, true);
  assert.equal(r1.effect, 'kill');
  assert.equal(r1.killed, true);
  assert.match(r1.text, /dies/);
  const r2 = hitZone(E, 'Tank', 'fist'); // 8 × 0.5 = 4
  assert.equal(r2.damage, 4);
  assert.equal(r2.hpAfter, 196);
  assert.equal(r2.effect, 'none');
  assert.match(r2.text, /still works/);
  const r3 = hitZone(E, 'Tank', 'fire');
  assert.equal(r3.effect, 'fire');
  assert.equal(r3.amount, 5);
  assert.throws(() => hitZone(E, 'Nope', 'bullet'), /No hit zone/);
  assert.ok(FORCE_KEYS.includes('bullet') && FORCE_KEYS.includes('shell'));
});

test('FEAT-173: view: five switches, any mix, never all off', () => {
  assert.deepEqual(VIEW_PARTS, ['object', 'skeleton', 'zones', 'ik', 'physics', 'forces', 'lod', 'ground']);
  let v = normalizeView({});
  assert.ok(VIEW_PARTS.every((k) => v[k] === !['zones', 'forces', 'lod', 'ground'].includes(k)), 'the object, skeleton, IK and physics on; zones, forces, LOD and the ground off until asked for');
  assert.ok(normalizeView({ forces: true, lod: true }).lod);
  v = toggleView(v, 'object');
  assert.equal(v.object, false);
  v = normalizeView({ object: false, skeleton: false, zones: false, ik: false, physics: false });
  assert.equal(v.object, true, 'nothing picked: the object alone');
  assert.throws(() => toggleView(v, 'shadow'), /Unknown view part/);
});

test('FEAT-176: a parts rig gets bones with IK limits and clips (wheels, turret, gun, rudder, hinge)', () => {
  const rig = {
    kind: 'pivots', like: 'tank', body: [0, 1, 0], pivots: [
      { name: 'wheels', role: 'wheel', parent: 'body', at: [0, 0.4, 0], axis: [0, 0, 1], min: -4, max: 4 },
      { name: 'turret', role: 'turret', parent: 'body', at: [0, 2, 0], axis: [0, 1, 0], min: -3.14, max: 3.14 },
      { name: 'gun', role: 'gun', parent: 'turret', at: [1, 2, 0], axis: [0, 0, 1], min: -0.14, max: 0.35 },
      { name: 'rudder', role: 'rudder', parent: 'body', at: [-4, 1, 0], axis: [0, 1, 0], min: -0.6, max: 0.6 },
      { name: 'door', role: 'hinge', parent: 'body', at: [1, 1, 0.8], axis: [0, 1, 0], min: 0, max: 1.6 },
    ],
  };
  const sk = pivotSkeleton(rig);
  assert.equal(sk.bones.length, 6);
  assert.equal(sk.bones.find((b) => b.name === 'gun').parent, 'turret');
  assert.equal(sk.ik.length, 5);
  const wheel = sk.ik.find((q) => q.bone === 'wheels');
  assert.equal(wheel.drive, 'spin');
  assert.equal(wheel.min, -4);
  assert.equal(sk.ik.find((q) => q.bone === 'turret').drive, 'traverse');
  assert.equal(sk.ik.find((q) => q.bone === 'gun').drive, 'elevation');
  assert.equal(sk.ik.find((q) => q.bone === 'door').drive, 'open');
  const clips = pivotClips(rig);
  assert.ok(clips.some((c) => c.drive === 'spin'));
  assert.ok(clips.some((c) => c.drive === 'traverse' && c.loop === false));
  assert.ok(clips.some((c) => c.drive === 'elevation'));
  assert.ok(clips.some((c) => c.drive === 'open'));
  const spin = clips.find((c) => c.drive === 'spin').keys[0].keys;
  assert.equal(sampleIK(spin, 0), 0);
  assert.ok(sampleIK(spin, 1) > 0);
  assert.equal(sampleIK([{ t: 0, value: 0 }, { t: 1, value: 10 }], 0.5), 5);
  assert.equal(pivotSkeleton({ kind: 'quadruped' }), null);
  assert.deepEqual(pivotClips({ kind: 'octopus' }), []);
});

test('FEAT-179: physics and environment presets, the user sets them, one preview step moves a body', () => {
  assert.ok(ENVIRONMENTS.land && ENVIRONMENTS.sea && ENVIRONMENTS.air && ENVIRONMENTS.space);
  assert.equal(ENVIRONMENTS.land.gravity, 9.81);
  assert.equal(ENVIRONMENTS.sea.buoyancy, 1);
  assert.equal(ENVIRONMENTS.space.gravity, 0);
  const land = normalizeEnvironment({ environment: 'land' });
  let b = { mass: 10, p: [0, 3, 0], v: [0, 0, 0] };
  const r1 = stepEnvironment(land, b, 0.1);
  assert.ok(r1.v[1] < 0, 'it falls on land');
  assert.ok(r1.p[1] < 3);
  const sea = normalizeEnvironment({ environment: 'sea', buoyancy: 1 });
  const r2 = stepEnvironment(sea, b, 0.1);
  assert.ok(r2.v[1] > 0, 'it floats up on the sea');
  const space = normalizeEnvironment({ environment: 'space' });
  const r3 = stepEnvironment(space, b, 0.1);
  assert.equal(r3.v[1], 0, 'no gravity in space');
  const pushed = stepEnvironment(normalizeEnvironment({ ...land, wind: 0, force: [100, 0, 0] }), b, 0.1);
  assert.ok(pushed.v[0] > 0, 'a custom force moves it (100 N on 10 kg)');
  const custom = normalizeEnvironment({ environment: 'custom', gravity: 3, wind: 2 });
  assert.equal(custom.gravity, 3);
  assert.equal(custom.wind, 2);
  const floor = stepEnvironment(land, { mass: 10, p: [0, 0.01, 0], v: [0, -5, 0] }, 0.1);
  assert.ok(floor.p[1] >= 0, 'the ground holds it at 0');
});

test('FEAT-180: each animal species is a grooms preset with its coat\'s colours and markings', async () => {
  await loadSpeciesPresets(); // (the creatures' entries' coats, FEAT-275)
  assert.ok(SPECIES_KEYS.includes('horse') && SPECIES_KEYS.includes('fox') && SPECIES_KEYS.includes('lion') && SPECIES_KEYS.includes('crow'));
  const fox = speciesGroomPreset('fox');
  assert.equal(fox.species, 'fox');
  assert.equal(fox.coat, 'fox');
  assert.ok(fox.groom.regions.trunk.root.startsWith('#'));
  assert.ok(fox.groom.regions.trunk.len > 0);
  const tiger = speciesGroomPreset('tiger');
  assert.equal(tiger.groom.regions.trunk.pattern, 'stripes');
  assert.ok(tiger.groom.regions.trunk.patCol);
  const horse = speciesGroomPreset('horse', 'dappleGrey');
  assert.equal(horse.coat, 'dappleGrey');
  assert.notEqual(horse.groom.regions.trunk.root, speciesGroomPreset('horse', 'bay').groom.regions.trunk.root);
  assert.throws(() => speciesGroomPreset('dragon'), /No species/);
});

test('workbench storage: one item per kind keeps zones, view, environment and its species groom', () => {
  const S = memStorage();
  assert.deepEqual(loadWorkbench(S), {});
  const wb = { car: normalizeWorkbenchItem({ kind: 'car', entry: { hitZones: [{ name: 'Engine', effect: 'fire', hp: 80 }] }, view: { skeleton: false }, environment: { environment: 'land', wind: 2 } }) };
  saveWorkbench(wb, S);
  const back = loadWorkbench(S);
  assert.equal(back.car.kind, 'car');
  assert.equal(back.car.entry.hitZones[0].name, 'Engine');
  assert.equal(back.car.view.skeleton, false);
  assert.equal(back.car.environment.wind, 2);
  const an = normalizeWorkbenchItem({ kind: 'animal', species: 'lion', coat: 'lion' }, 'lion');
  assert.equal(an.species, 'lion');
  assert.equal(an.coat, 'lion');
});

test('the workbench panel: the same sections, hit zones made and hit, view and environment set, saved', async () => {
  installFakeDom();
  const S = memStorage();
  let views = 0;
  const host = document.createElement('div');
  document.body.append(host);
  const P = mountRigWorkbenchPanel({ host, storage: S, itemId: 'tank', onView: () => views++ });
  assert.ok(P.button);
  assert.equal(P.panel.hidden, true);
  P.show('hitZones');
  assert.equal(P.panel.hidden, false);
  // (FEAT-381: Hit zones is the left pane's: its fold opened and in focus; the right pane keeps its section)
  assert.equal(P.leftFocus, 'hitZones');
  assert.ok(P.leftOpen.has('hitZones'));
  // hit zones
  P.addZone({ name: 'Turret', center: [0, 2, 0], size: [1, 0.6, 1], multiplier: 1.5, hp: 100, effect: 'break', amount: 1, linkedPart: 'Turret' });
  assert.equal(listZones(P.curItem().entry).length, 1);
  P.updateZone('Turret', { multiplier: 2, hp: 64 });
  assert.equal(listZones(P.curItem().entry)[0].multiplier, 2);
  P.openSection('hit');
  P.hit('Turret', 'bullet'); // 60 × 2 = 120 > 64
  assert.match(P.status, /Turret/);
  assert.match(P.status, /Breaks a part off/);
  assert.equal(P.glow.broken, true);
  // view
  P.openSection('view');
  P.toggleView('skeleton');
  assert.equal(P.curItem().view.skeleton, false);
  assert.equal(views, 1);
  // environment
  P.openSection('physics');
  P.setEnvironment({ environment: 'sea', buoyancy: 1, gravity: 9.81, drag: 0.08 });
  assert.equal(P.curItem().environment.buoyancy, 1);
  const before = P.body?.p?.[1] ?? 3;
  const r = P.stepEnv(1 / 60);
  assert.ok(r.p.length === 3);
  assert.notEqual(before, undefined);
  // species groom preset (on an animal item)
  P.setId('animal');
  await P.applySpecies('horse', 'bay');
  assert.equal(P.curItem().species, 'horse');
  assert.equal(P.curItem().coat, 'bay');
  assert.ok(Object.keys(P.curItem().groom.regions).length > 0);
  // animations and events (rigEvents.js) through the same pane
  P.setId('door');
  P.openSection('animations');
  P.addAnimation({ name: 'Knock', target: 'Leaf', clip: 'knock', length: 0.5 });
  assert.equal(P.curRig().animations.length, 1);
  P.openSection('events');
  P.addEvent({ name: 'Knock event', trigger: 'press', when: { key: 'K' }, action: { animation: 'Knock' } });
  assert.equal(P.curRig().events.length, 1);
  P.testEvent('Knock event');
  assert.match(P.status, /plays Knock/);
  P.removeEvent('Knock event');
  assert.equal(P.curRig().events.length, 0);
  // saved in storage
  assert.ok(loadWorkbench(S).tank.entry.hitZones.length === 1);
  assert.equal(loadRigEvents(S).door.animations[0].name, 'Knock');
  // a preset door example still loads into the rig store independently
  assert.equal(rigDoorExample().events.length, 2);
});

test('FEAT-170/172/174/179: the panel follows the stage’s item, saves its zones with it (its rig definition), hits through the stage, pushes and tows', () => {
  installFakeDom();
  const S = memStorage();
  const calls = { zones: [], hits: [], resets: 0, push: [], tow: [], env: [] };
  const host = document.createElement('div');
  document.body.append(host);
  const seed = [{ id: 'engine', name: 'Engine', center: [1.4, 0.6, 0], size: [1.2, 0.6, 1.2], multiplier: 1.5, hp: 120, effect: 'fire', amount: 1 }];
  const P = mountRigWorkbenchPanel({
    host, storage: S, itemId: 'human',
    zones: (id) => (id === 'car' ? seed : []),
    kindOf: (id) => id,
    onZones: (id, zones) => calls.zones.push([id, zones.length]),
    onHit: (r, it, force) => (calls.hits.push([r.zone.id, force]), 'The car: engine 100% damaged.'),
    onReset: () => calls.resets++,
    onPush: (dv) => calls.push.push(dv),
    onTow: (on) => calls.tow.push(on),
    onEnvironment: (e) => calls.env.push(e.environment),
    envState: () => ({ p: [0, 0.1, 0], v: [0, 0, 0], roll: 0, pitch: 0, wind: 3, floats: true, draft: 0.3, sunk: false }),
    ownPane: (sec) => (sec === 'hit' ? Object.assign(document.createElement('div'), { textContent: 'Damage on click' }) : null),
  });
  P.setItem('car', 'car');
  assert.equal(P.id, 'car');
  assert.equal(listZones(P.curItem().entry)[0].id, 'engine', 'seeded from its table');
  P.show('hitZones');
  P.updateZone('engine', { multiplier: 3, hp: 50 });
  assert.deepEqual(calls.zones.at(-1), ['car', 1]);
  assert.equal(loadRigEvents(S).car.hitZones[0].multiplier, 3, 'saved with the item: its rig definition');
  assert.equal(loadRigEvents(S).car.hitZones[0].hpMax, 50);
  P.openSection('hit');
  P.force = 'shell';
  P.hit('engine', P.force); // 600 × 3 > 50: broken, fire
  assert.deepEqual(calls.hits[0], ['engine', 'shell']);
  assert.equal(P.last.effect, 'fire');
  assert.match(P.status, /engine 100% damaged/);
  assert.ok(P.panel.textContent.includes('Damage on click'), 'the kind’s own controls in the section');
  P.resetZones();
  assert.equal(calls.resets, 1);
  assert.equal(listZones(P.curItem().entry)[0].hp, 50, 'whole again');
  P.openSection('physics');
  P.setEnvironment({ environment: 'sea' });
  P.push([2, 0, 0]);
  P.tow(true);
  assert.deepEqual(calls.push[0], [2, 0, 0]);
  assert.deepEqual(calls.tow, [true]);
  assert.ok(calls.env.includes('sea'));
  assert.match(P.panel.textContent, /floats by Archimedes/);
  // another item: its own zones (none saved: seeded again from what the stage gives)
  P.setItem('human', 'human');
  assert.equal(P.id, 'human');
  assert.equal(listZones(P.curItem().entry).length, 0);
});

test('FEAT-170: an agent’s own sections after the shared ones (a dog has no Body); its stage panes for each section and back', () => {
  assert.deepEqual(OWN_SECTION_IDS, ['agent', 'looks', 'body', 'skills', 'gear']);
  assert.deepEqual(ownSections(sectionsFor('human')).map((s) => s.id), ['agent', 'looks', 'body', 'skills', 'gear']);
  assert.deepEqual(ownSections(sectionsFor('dog')).map((s) => s.id), ['agent', 'looks', 'skills', 'gear']);
  for (const s of OWN_SECTION_IDS) assert.ok(!RIG_SECTION_IDS.includes(s), `${s}: never one of the shared sections`);
  // (his Clips are Animations, his hit zones Hit zones (and Hit it), his own sections theirs; the others show his clips' pane)
  assert.deepEqual(['animations', 'hitZones', 'hit', 'looks', 'gear', 'view', 'skeleton', 'physics'].map(agentPaneOf), ['anim', 'hit', 'hit', 'looks', 'gear', 'anim', 'anim', 'anim']);
  assert.equal(sectionOfAgentPane('anim', 'view'), 'animations');
  assert.equal(sectionOfAgentPane('hit', 'view'), 'hitZones');
  assert.equal(sectionOfAgentPane('hit', 'hit'), 'hit');
  assert.equal(sectionOfAgentPane('skills', 'animations'), 'skills');
  assert.equal(sectionOfAgentPane('dragon', 'animations'), null);
});

test('FEAT-171: motion capture onto a person’s skeleton only (the others say why); keys and IK on a timeline for the creatures', () => {
  assert.equal(mocapWhyNot('human'), null);
  assert.equal(mocapWhyNot('squad'), null);
  for (const k of ['dog', 'animal', 'dragon', 'phoenix', 'car', 'tank', 'helicopter', 'parts']) assert.match(mocapWhyNot(k), /person/, k);
  assert.match(mocapWhyNot('dragon'), /Keys & IK/);
  for (const k of ['human', 'dragon', 'phoenix', 'dog', 'animal']) assert.equal(keysWhyNot(k), null, k);
  for (const k of ['car', 'tank', 'jet', 'parts']) assert.match(keysWhyNot(k), /Skeleton & IK/, k);
});

test('FEAT-170/171/178: the panel docked for every kind: open, the shared sections then an agent’s own, its own controls in them; motion capture, keys, follow', async () => {
  installFakeDom();
  const S = memStorage();
  const dock = document.createElement('div');
  document.body.append(dock);
  const calls = { sections: [], follow: [], rec: null, keys: [] };
  let kind = 'human';
  const P = mountRigWorkbenchPanel({
    dock, storage: S, itemId: 'human',
    kindOf: () => kind,
    extraSections: () => (kind === 'human' ? ownSections(sectionsFor('human')) : []),
    ownPane: (sec) => (sec === 'looks' ? Object.assign(document.createElement('div'), { textContent: 'His clothing and hair' }) : sec === 'animations' && kind === 'human' ? Object.assign(document.createElement('div'), { textContent: 'Open clips' }) : null),
    onSection: (s) => calls.sections.push(s),
    mocap: { why: () => mocapWhyNot(kind), record: async (spec) => ((calls.rec = spec), { id: 'walkCap', length: 2.4, msg: 'Made from 70 of 72 frames' }) },
    keys: () => (keysWhyNot(kind) ? { why: keysWhyNot(kind) } : { why: null, clips: [{ id: 'fly', label: 'Fly' }], open: (id) => (calls.keys.push(id), '') }),
    onFollow: (on) => calls.follow.push(on),
  });
  assert.equal(P.docked, true);
  assert.equal(P.open, true, 'open all the time');
  assert.equal(P.panel.hidden, false);
  assert.ok(dock.children.includes(P.panel), 'in the properties, not a pane of its own');
  // (the fake DOM's selectors read dataset; the panel's attributes are set: found by them)
  const byAttr = (k, v) => P.panel.querySelectorAll('*').find((n) => n.getAttribute(k) === v) ?? null;
  const tabs = () => P.panel.querySelectorAll('*').map((b) => b.getAttribute('data-section')).filter(Boolean);
  // (FEAT-273, FEAT-381: by what rigging is, grouped: the item, skeleton & IK, wears & looks in the right pane; Animations,
  // Events, Hit zones the left pane's; Import/Export, Test physics, Environment the sub navigation's; View the top bar's menu)
  assert.deepEqual(tabs(), ['agent', 'skills', 'tuning', 'skeleton', 'body', 'gear', 'looks'], 'his sections in the navigation’s order (a person: no layout, no munitions)');
  assert.deepEqual(tabs(), rigNavIds('human', [...RIG_SECTIONS, ...ownSections(sectionsFor('human'))]));
  const groups = P.panel.querySelectorAll('*').map((n) => n.getAttribute('data-group')).filter(Boolean);
  assert.deepEqual(groups, ['item', 'skeleton', 'made']);
  assert.deepEqual(P.panel.querySelectorAll('*').map((n) => n.getAttribute('data-left')).filter(Boolean), ['animations', 'hitZones'], 'the left pane (at the panel’s foot when no outliner is given)');
  assert.deepEqual(P.subnav.querySelectorAll('button').map((b) => b.getAttribute('data-subnav')).filter(Boolean), ['io', 'hit', 'physics'], 'the sub navigation');
  // (WP-RIGLAYOUT: then its panes)
  assert.deepEqual(P.subnav.querySelectorAll('button').map((b) => b.getAttribute('data-subpane')).filter(Boolean), ['objects', 'clip', 'flow', 'events'], 'its panes');
  assert.match(P.panel.textContent, /Wears & looks/);
  assert.match(P.panel.textContent, /Open clips/, 'his clips’ controls under Animations');
  P.openSection('looks');
  assert.deepEqual(calls.sections, ['looks'], 'the stage told');
  assert.match(P.panel.textContent, /His clothing and hair/);
  P.openSection('view', { quiet: true });
  assert.deepEqual(calls.sections, ['looks'], 'not told back what it asked for');
  // View › Follow
  assert.match(P.panel.textContent, /Follow/);
  P.follow(true);
  assert.deepEqual(calls.follow, [true]);
  assert.equal(P.following, true);
  // Animations: recorded from motion capture, into its animations
  P.openSection('animations');
  // (FEAT-314: recording is one way to start a new clip: Clips › ＋ New clip › recorded from motion capture)
  assert.ok(!byAttr('data-id', 'wbMocapGo'), 'not a row of its own');
  P.openNewClip(true, { from: 'record' });
  assert.ok(byAttr('data-id', 'wbMocapGo'), 'a person: ⏺ Record');
  await P.recordMocap({ file: { name: 'walk.mp4' }, name: 'Walk (captured)', model: 'lite' });
  assert.equal(calls.rec.name, 'Walk (captured)');
  assert.equal(calls.rec.model, 'lite');
  assert.ok(P.curRig().animations.some((a) => a.clip === 'walkCap' && a.name === 'Walk (captured)'), 'in its animations');
  assert.match(P.status, /Made from 70/);
  // the dragon: the same sections, none of its own; motion capture says why; its keys on the timeline
  kind = 'dragon';
  P.setItem('dragon', 'dragon');
  assert.deepEqual(tabs(), ['tuning', 'munitions', 'skeleton'], 'a creature’s layout: no agent’s own, no layout');
  assert.deepEqual(tabs(), rigNavIds('dragon'));
  P.openNewClip(true, { from: 'record' });
  assert.ok(!byAttr('data-id', 'wbMocapGo'));
  assert.match(byAttr('data-id', 'wbMocap').textContent, /wings/);
  P.openNewClip(false);
  P.openKeys('fly');
  byAttr('data-key-clip', 'fly').click();
  assert.deepEqual(calls.keys, ['fly', 'fly']);
  // a person's own section left open, then a dragon: back to its first section (FEAT-381: Tuning, Animations is the left pane's)
  kind = 'human';
  P.setItem('human', 'human');
  P.openSection('gear');
  kind = 'dragon';
  P.setItem('dragon', 'dragon');
  assert.equal(P.section, 'tuning');
  // a car: its keys are its joints
  kind = 'car';
  P.setItem('car', 'car');
  assert.match(byAttr('data-id', 'wbKeys').textContent, /Skeleton & IK/);
});
