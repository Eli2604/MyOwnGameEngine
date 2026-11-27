import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { OperatorFigure, BONES } from '../src/operator/rig.js';
import { ARCHETYPES } from '../src/ai/archetypes.js';
import { DISCIPLINE_KEYS, DISCIPLINES, presetTree } from '../src/ai/skills.js';
import { animationGroups, clipAllowed, DOG_CLIPS, ANIMAL_CLIPS } from '../src/editor/animations.js';
import { normalizeAgent, squadFromAgents, KINDS, AGENT_PRESETS } from '../src/ai/agents.js';

// (the UI modules want a document when they load)
const doc = installFakeDom();
const { openSkillsOverlay, openAnimsOverlay, SKILL_TREE_SIZE } = await import('../src/rig/overlays.js');
const { mountAgentPanel, squadDesigner } = await import('../src/rig/agentPanel.js');

/** A human of the Rig's stage, without the WebGL: what the overlays use of him. */
function man(o = {}) {
  const played = [];
  const e = { name: 'Knight 1', archetype: 'knight', skills: presetTree('knight', 'regular'), kit: { primary: 'longsword' }, played, play: (a) => played.push(a), fig: { allows: () => true }, ...o };
  e.fig.skills = e.skills;
  return e;
}
const overlayBody = () => doc.body.querySelector('.ov-body');

test("the Rig's Skills: the full-size tree in an overlay beside the figure; a skill clicked is learnt and he shows its act", () => {
  const e = man();
  let changed = 0;
  const S = openSkillsOverlay(e, { setTree: () => changed++ });
  const back = doc.body.querySelector('.ov-back');
  assert.ok(back?.classList.contains('dock'), 'docked: the figure stays in sight beside it');
  assert.ok(doc.body.querySelector('.ov-panel').classList.contains('dock'));
  const svg = overlayBody().querySelector('svg');
  assert.equal(svg.getAttribute('viewBox'), `0 0 ${SKILL_TREE_SIZE} ${SKILL_TREE_SIZE}`, 'the large tree');
  assert.ok(SKILL_TREE_SIZE >= 600, 'not the side panel’s 360');
  assert.equal(svg.style.maxWidth, `${SKILL_TREE_SIZE}px`);
  // the tree in a few lines over it: one line per discipline
  assert.equal(overlayBody().querySelector('.ov-sum').querySelectorAll('b').length, DISCIPLINE_KEYS.length);
  // a discipline clicked opens; a skill he has not got clicked: learnt, and its act played on him
  const disc = svg.querySelectorAll('g').filter((g) => g.attrs['aria-expanded'] !== undefined);
  assert.equal(disc.length, DISCIPLINE_KEYS.length);
  const k = DISCIPLINE_KEYS.indexOf('parkour');
  disc[k].click();
  const nodes = S.overlay.body.querySelector('svg').querySelectorAll('g').filter((g) => g.attrs['aria-pressed'] === 'false' && g.attrs.style.includes('pointer'));
  assert.ok(nodes.length > 0, 'a skill within reach he has not got');
  const before = e.skills.length;
  nodes[0].click();
  assert.ok(e.skills.length > before, 'learnt');
  assert.equal(e.fig.skills, e.skills, 'on the figure too');
  assert.equal(changed, 1);
  assert.ok(e.played.length >= 1, 'he shows its act');
  assert.ok(Object.values(DISCIPLINES.parkour.nodes).some((N) => N.acts[0] === e.played.at(-1)));
  S.overlay.close();
  assert.equal(doc.body.querySelector('.ov-back'), null, 'closed');
});

test('the animations overlay: the groups and cards as animationGroups gives them; a card plays it on the figure', () => {
  const e = man({ archetype: 'soldier', skills: null, kit: { primary: 'rifle' } });
  const agent = { kind: 'human', skills: null, kit: { primary: 'rifle' } };
  const A = openAnimsOverlay(e, { agent: () => agent });
  const grids = overlayBody().querySelectorAll('.ov-grid');
  const G = animationGroups(agent);
  assert.deepEqual(grids.map((g) => g.dataset.group), G.map((g) => g.group));
  for (let i = 0; i < G.length; i++) assert.deepEqual(grids[i].querySelectorAll('.ov-card').map((b) => b.dataset.clip), G[i].clips.map((c) => c.id), G[i].group);
  for (const n of ['Moving', 'Weapons', 'Close combat', 'Blades and bows', 'Ropes', 'Water', 'Vehicles']) assert.ok(grids.some((g) => g.dataset.group === n), n);
  overlayBody().querySelector('[data-clip="reload"]').click();
  assert.deepEqual(e.played, ['reload']);
  assert.ok(overlayBody().querySelector('[data-clip="reload"]').classList.contains('on'), 'the one playing marked');
  A.overlay.close();
});

test('clips his skills or gear rule out: disabled, the reason on the card; the figure’s own reasons too', () => {
  const e = man();
  const agent = { kind: 'human', skills: ['kendo1'], kit: { primary: 'longsword' } };
  const A = openAnimsOverlay(e, { agent: () => agent, check: (id) => (id === 'walk' ? { allowed: false, why: 'not with the sword in his hands' } : null) });
  const aim = overlayBody().querySelector('[data-clip="aim"]');
  assert.equal(aim.disabled, true);
  assert.ok(aim.classList.contains('off'));
  assert.match(aim.textContent, /needs a firearm/);
  assert.match(aim.title, /needs a firearm/);
  aim.click();
  assert.deepEqual(e.played, [], 'a disabled card plays nothing');
  const vault = overlayBody().querySelector('[data-clip="vaultSpeed"]');
  assert.equal(vault.disabled, true);
  assert.match(vault.textContent, /needs/, 'a skill he has not got');
  const jab = overlayBody().querySelector('[data-clip="walk"]');
  assert.equal(jab.disabled, true);
  assert.match(jab.textContent, /not with the sword/);
  // the group's head says how many he can do
  assert.match(overlayBody().querySelectorAll('.ov-group')[0].textContent, /\(\d+ of \d+\)/);
  A.overlay.close();
});

test("an agent's kind, skills and gear decide its clips", () => {
  // the kind
  assert.deepEqual(animationGroups({ kind: 'dog' })[0].clips.map((c) => c.id), Object.keys(DOG_CLIPS));
  const tiger = normalizeAgent({ kind: 'animal', animal: { species: 'tiger', hunts: true } });
  const ids = (a) => animationGroups(a).flatMap((g) => g.clips.filter((c) => c.allowed).map((c) => c.id));
  assert.ok(ids(tiger).includes('pounce'), 'a tiger set to hunt pounces');
  assert.ok(!ids(normalizeAgent({ kind: 'animal', animal: { species: 'cat' } })).includes('pounce'), 'a house cat does not');
  assert.deepEqual(animationGroups(normalizeAgent({ kind: 'animal', animal: { species: 'crow' } }))[0].clips.map((c) => c.id), Object.keys(ANIMAL_CLIPS.bird));
  assert.ok(ids(normalizeAgent({ kind: 'animal', animal: { species: 'buzzard' } })).includes('soar'));
  assert.ok(!ids(normalizeAgent({ kind: 'animal', animal: { species: 'pigeon' } })).includes('soar'));
  assert.ok(ids(normalizeAgent({ kind: 'animal', animal: { species: 'adder' } })).includes('strike'));
  assert.ok(ids(normalizeAgent({ kind: 'vehicle', vehicle: { type: 'tank' } })).includes('turret'));
  assert.ok(!ids({ kind: 'human' }).includes('turret'));
  // the skills
  assert.ok(ids({ kind: 'human', skills: null }).includes('vaultSpeed'));
  assert.ok(!ids({ kind: 'human', skills: ['firearms'] }).includes('vaultSpeed'));
  // the gear
  assert.ok(ids({ kind: 'human', kit: { primary: 'bow' } }).includes('bowDraw'));
  assert.ok(!ids({ kind: 'human', kit: { primary: 'rifle' } }).includes('bowDraw'));
  assert.ok(!ids({ kind: 'human', kit: { primary: 'katana' } }).includes('aim'), 'a samurai: no firearm clips');
  assert.equal(clipAllowed('drawPistol', { kit: { primary: 'rifle', sidearm: 'pistol' } }).allowed, true, 'the sidearm');
  assert.equal(clipAllowed('drawPistol', { kit: { primary: 'rifle', sidearm: 'none' } }).allowed, false);
});

/** A figure's skeleton without the sculpt (as test/archetypes.test.js): the bones, the head frame, the shader's uniforms. */
function standIn() {
  const bones = {};
  for (const [name] of BONES) bones[name] = new THREE.Object3D();
  return Object.assign(Object.create(OperatorFigure.prototype), {
    bones,
    headFrame: new THREE.Object3D(),
    parts: { helmet: new THREE.Object3D(), pack: new THREE.Object3D() },
    mat: { userData: { uCloth: { value: [0.5, 0.5, 0.5, 0] }, uSkin: { value: [0, 0, 0, 0] }, uTattoo: { value: 0 } } },
    setArmour() {},
  });
}

test('looks on the figure: hair, chains, a rope coil on its bones; skin, tattoos, clothing colour in the shader; an outfit kept', () => {
  const f = standIn();
  const L = normalizeAgent({ looks: { hair: 'ponytail', chains: true, ropes: true, tattoos: true, skin: 'dark', outfit: '#ff0000', outfitAmount: 0.5 } }).looks;
  f.setLooks(L);
  const on = (bone) => f.looksParts.filter((m) => m.parent === f.bones[bone]).length;
  assert.ok(on('head') >= 1, 'the ponytail on his head (the hair itself is the sculpt’s, coloured: no cap)');
  assert.ok(on('chest') > 20, 'the chain’s links and the rope across his chest');
  assert.equal(f.mat.userData.uTattoo.value, 1);
  assert.equal(f.mat.userData.uSkin.value[3], 1, 'his skin’s tone');
  assert.deepEqual(f.mat.userData.uCloth.value, [1, 0, 0, 0.5], 'his clothing colour');
  // deployed as a knight after: his looks' colour stays over the tabard (asked for)
  f.setOutfit(ARCHETYPES.knight.outfit);
  assert.deepEqual(f.mat.userData.uCloth.value, [1, 0, 0, 0.5]);
  // no colour of his own (0): the knight's tabard shows
  f.setLooks({ ...L, outfitAmount: 0 });
  assert.equal(f.mat.userData.uCloth.value[3], ARCHETYPES.knight.outfit.mix ?? 1);
  assert.notDeepEqual(f.mat.userData.uCloth.value.slice(0, 3), [1, 0, 0]);
  // none: all of it off again
  const parts = f.looksParts.slice();
  f.setLooks(null);
  assert.ok(parts.every((m) => !m.parent));
  assert.equal(f.mat.userData.uTattoo.value, 0);
});

test('the Agent tab: name, kind, skills, gear, clothing and looks, body, animations — in that order; every kind; looks and body on the figure', () => {
  const el = doc.createElement('div');
  doc.body.append(el);
  const e = man({ archetype: 'soldier', skills: null });
  const calls = { looks: [], skills: 0, anims: 0, primary: [], body: [], anatomy: [] };
  const ui = mountAgentPanel(el, {
    selected: () => e,
    openSkills: () => calls.skills++,
    openAnims: () => calls.anims++,
    treeSummary: (x) => (x.textContent = 'summary'),
    archetypes: [['soldier', 'Soldier'], ['knight', 'Knight']],
    deployAs: (k) => (e.archetype = k),
    primaries: [['rifle', 'Rifle'], ['longsword', 'Longsword']],
    primary: () => 'rifle',
    setPrimary: (k) => calls.primary.push(k),
    sidearms: [['none', 'None'], ['pistol', 'Pistol']],
    sidearm: () => 'none',
    setSidearm: () => {},
    setLooks: (L) => calls.looks.push(L),
    body: () => e.body ?? null,
    setBody: (B) => calls.body.push((e.body = B)),
    anatomy: (m) => calls.anatomy.push(m),
    anatomyMode: () => calls.anatomy.at(-1) ?? 'off',
  });
  const steps = () => el.querySelectorAll('.lab').map((h) => h.textContent).filter((t) => /^\d\./.test(t));
  assert.deepEqual(steps().map((t) => t.split(' ')[1]), ['Name', 'Kind', 'Skills', 'Gear', 'Clothing', 'Body', 'Animations']);
  // the body (rig/bodyPanel.js): a preset, then a bone on its own; the height read out; the x-ray and echo
  const preset = el.querySelector('[data-id="bodyPreset"]');
  preset.value = 'tallLean';
  preset.dispatch('change');
  assert.equal(calls.body.at(-1).preset, 'tallLean');
  assert.match(el.querySelector('[data-id="bodyStats"]').textContent, /Height 1.98 m/);
  const thigh = el.querySelector('[data-body="thigh"]');
  thigh.value = '1.2';
  thigh.dispatch('input');
  assert.equal(calls.body.at(-1).thigh, 1.2);
  assert.match(el.querySelector('[data-id="bodyStats"]').textContent, /Height 2.01 m/, 'the height from the bones');
  el.querySelector('[data-anatomy="xray"]').click();
  el.querySelector('[data-anatomy="echo"]').click();
  assert.deepEqual(calls.anatomy, ['xray', 'echo']);
  // the kinds offered
  const kindSel = el.querySelectorAll('select')[0];
  assert.deepEqual(kindSel.children.map((o) => o.value), KINDS);
  assert.ok(KINDS.includes('animal') && KINDS.includes('vehicle'));
  // the buttons
  el.querySelectorAll('button').find((b) => /Open skill tree/.test(b.textContent)).click();
  el.querySelectorAll('button').find((b) => /Open animations/.test(b.textContent)).click();
  assert.equal(calls.skills, 1);
  assert.equal(calls.anims, 1);
  // gear: the weapon
  const weapon = el.querySelectorAll('label').find((l) => l.textContent.startsWith('Weapon')).querySelector('select');
  weapon.value = 'longsword';
  weapon.dispatch('change');
  assert.deepEqual(calls.primary, ['longsword']);
  // a look changed: on the figure at once
  const chains = el.querySelectorAll('label').find((l) => l.textContent.startsWith('Chains')).querySelector('input');
  chains.checked = true;
  chains.dispatch('change');
  assert.equal(calls.looks.at(-1).chains, true);
  // another kind: its own steps
  for (const k of ['dog', 'animal', 'vehicle']) {
    kindSel.value = k;
    el.querySelectorAll('select')[0].value = k;
    el.querySelectorAll('select')[0].dispatch('change');
    assert.equal(ui.agent().kind, k);
    assert.ok(steps().length >= 4, `${k}: ${steps().join(' | ')}`);
    assert.ok(el.querySelectorAll('button').some((b) => /Open animations/.test(b.textContent)), `${k}: its animations`);
  }
  el.querySelectorAll('select')[0].value = 'animal';
  el.querySelectorAll('select')[0].dispatch('change');
  assert.ok(el.querySelectorAll('label').some((l) => l.textContent.startsWith('Species')));
  assert.ok(el.querySelectorAll('label').some((l) => l.textContent.startsWith('Coat')));
  el.remove();
});

test('the squad designer: name, members from the library (humans, dogs, vehicles), the tactics; placed as one object', () => {
  const lib = [];
  let placed = null;
  const ov = squadDesigner(lib, { placeSquad: (n) => (placed = n) });
  // empty: start from the presets
  ov.body.querySelector('[data-id="presets"]').click();
  assert.equal(lib.length, AGENT_PRESETS.length);
  const count = (name, n) => {
    const i = ov.body.querySelector(`[data-member="${name}"]`).querySelector('input');
    i.value = n;
    i.dispatch('input');
  };
  count('Knight', 2);
  count('Rex', 1);
  count('Jeep', 1);
  // a tactic toggled (with what it needs)
  const amb = ov.body.querySelector('[data-tactic="ambush"]');
  const was = amb.classList.contains('on');
  amb.click();
  assert.equal(ov.body.querySelector('[data-tactic="ambush"]').classList.contains('on'), !was);
  ov.body.querySelectorAll('button').find((b) => b.textContent === 'Place in the world').click();
  assert.ok(placed, 'placed');
  assert.equal(placed.params.men.length, 2);
  assert.equal(placed.params.men[0].kit.primary, 'longsword');
  assert.ok(placed.children.some((c) => c.type === 'dog'));
  assert.ok(placed.children.some((c) => c.type === 'car' && c.params.bodyColor === '#4a5a3a'), 'the jeep, in its paint');
  assert.equal(Array.isArray(placed.params.squadSkills), true);
});

test('a squad of every kind: its animals and vehicles its children', () => {
  const node = squadFromAgents({ members: [{ name: 'A', kind: 'human' }, { name: 'T', kind: 'animal', animal: { species: 'tiger', hunts: true } }, { name: 'M', kind: 'vehicle', vehicle: { type: 'motorcycle', paint: '#123456' } }], vehicle: 'tank' });
  assert.ok(node.children.some((c) => c.type === 'animal' && c.params.species === 'tiger' && c.params.hunts));
  assert.ok(node.children.some((c) => c.type === 'motorcycle' && c.params.bodyColor === '#123456'));
  assert.ok(node.children.some((c) => c.type === 'tank'));
});

test('a sword in both hands: on guard, a cut, a thrust; moving with it at the ready (not boxing with it)', async () => {
  const { weaponPose, operatorClips, LABELS: L, ONCE } = await import('../src/operator/rig.js');
  const f = Object.assign(Object.create(OperatorFigure.prototype), { weapon: 'fists', sword: { userData: { kind: 'longsword' } } });
  assert.equal(f.clipName('idle'), 'swordGuard');
  assert.equal(f.clipName('stab'), 'swordCut', 'the AI’s strike');
  assert.equal(f.clipName('swordThrust'), 'swordThrust');
  assert.equal(f.clipName('walk'), 'walk_s');
  assert.equal(f.clipName('run'), 'run_s');
  f.sword = null;
  assert.equal(f.clipName('idle'), 'guard', 'bare-handed: the boxing guard, as before');
  const C = operatorClips();
  for (const k of ['swordGuard', 'swordCut', 'swordThrust', 'walk_s', 'run_s', 'crouch_s']) assert.ok(C[k], k);
  assert.ok(L.swordCut && ONCE.swordCut && ONCE.swordThrust && !ONCE.swordGuard);
  // both hands on the hilt, the left behind the right along the blade
  const g = weaponPose('sword', 'swordGuard', 0);
  assert.equal(g.kW, 1);
  const hilt = Math.hypot(...g.rT.map((v, i) => v - g.lT[i]));
  assert.ok(hilt > 0.1 && hilt < 0.2, `hands a hilt apart (${hilt.toFixed(2)} m)`);
  assert.ok(g.kDir[2] > 0.5 && g.kDir[1] > 0.3, 'the point forward and up');
  // the cut: raised over the head, then down in front (the blade past level)
  const up = weaponPose('sword', 'swordCut', 0.24), hit = weaponPose('sword', 'swordCut', 0.45);
  assert.ok(up.rT[1] > 1.55 && up.kDir[2] < 0, 'raised: the blade back over his head');
  assert.ok(hit.rT[2] > 0.45 && hit.kDir[1] < 0, 'down and through in front of him');
  const th = weaponPose('sword', 'swordThrust', 0.38);
  assert.ok(th.rT[2] > 0.65 && Math.abs(th.kDir[1]) < 0.35, 'the thrust: out level');
  // the animations: a sword's clips need one
  assert.equal(clipAllowed('swordCut', { kit: { primary: 'katana' } }).allowed, true);
  assert.equal(clipAllowed('swordCut', { kit: { primary: 'rifle' } }).why, 'needs a sword');
});

test('stand-ins before the figures load: sitting and climbing poses, not a standing man hovering', async () => {
  const { CrowdFigures, FIG_FLAG } = await import('../src/render/crowdFigures.js');
  const C = new CrowdFigures(4);
  const look = { cloth: [0.3, 0.3, 0.3], legs: [0.2, 0.2, 0.2], skin: [0.6, 0.4, 0.3], head: [0.1, 0.1, 0.1], flags: 0 };
  C.begin();
  C.add(0, 0, 0, 0, look, { pose: 'sit', speed: 1.4 });
  C.add(0, 0, 0, 0, look, { pose: 'climb' });
  C.add(0, 0, 0, 0, look, { speed: 1.4 });
  C.end(0);
  const W = (k) => Array.from(C.walk.array.slice(k * 4, k * 4 + 4));
  assert.equal(W(0)[3] & FIG_FLAG.sit, FIG_FLAG.sit);
  assert.equal(W(0)[1], 0, 'seated: no stride');
  assert.equal(W(1)[3] & FIG_FLAG.climb, FIG_FLAG.climb);
  assert.ok(W(1)[1] > 0, 'reaching in turn');
  assert.equal(W(2)[3] & (FIG_FLAG.sit | FIG_FLAG.climb), 0, 'walking: neither');
});
