import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ARCHETYPES, ARCHETYPE_KEYS, archetypeOf, archetypeKit } from '../src/ai/archetypes.js';
import { squadMen } from '../src/models/squad.js';
import { fullKit, KIT_FIELDS, PRIMARY } from '../src/ai/loadout.js';
import { OperatorFigure, BONES } from '../src/operator/rig.js';
import { buildScene } from '../src/models/voxelizer.js';
import fs from 'node:fs';
import UPDATES from '../src/files/rules/presetUpdates.json' with { type: 'json' };

test('archetypes: soldier, knight, king, magician, kung-fu fighter, samurai, legionary, pikeman, horse archer, climber, civilian; each a valid kit, an outfit and skills', () => {
  assert.deepEqual(ARCHETYPE_KEYS, ['soldier', 'knight', 'king', 'magician', 'kungfu', 'samurai', 'ninja', 'legionary', 'phalangite', 'horseArcher', 'climber', 'civilian', 'rescue', 'pirate', 'jetPilot', 'reveller']);
  for (const k of ARCHETYPE_KEYS) {
    const A = ARCHETYPES[k];
    assert.ok(A.label && A.outfit?.id === k && A.skills.length, k);
    for (const key of Object.keys(A.kit)) assert.ok(key in KIT_FIELDS, `${k}: kit field ${key}`);
    const kit = fullKit('rifleman', archetypeKit(k));
    assert.ok(PRIMARY[kit.primary], `${k}: primary ${kit.primary}`);
  }
  assert.equal(archetypeOf({}).label, 'Soldier', 'none: a soldier');
  assert.equal(archetypeOf({ archetype: 'nonsense' }).label, 'Soldier');
  assert.equal(archetypeOf('samurai').label, 'Samurai');
  // the non-soldiers carry no firearm, no helmet, no pack: a knight his longsword, a samurai his katana
  const blade = { knight: 'longsword', samurai: 'katana', magician: 'none', kungfu: 'none' };
  for (const k of ['knight', 'magician', 'kungfu', 'samurai']) {
    const kit = fullKit('rifleman', archetypeKit(k));
    assert.equal(kit.primary, blade[k], k);
    assert.equal(kit.helmet, false, k);
    assert.equal(kit.pack, 'none', k);
  }
});

test('a squad deployed as knights, with one man a magician: the kit and the archetype reach the world', () => {
  const p = { archetype: 'knight', men: [{}, { archetype: 'magician' }] };
  const men = squadMen(p);
  assert.equal(men[0].archetype, 'knight');
  assert.equal(men[1].archetype, 'magician');
  assert.equal(men[2].archetype, 'knight');
  assert.equal(men[0].kit.primary, 'longsword');
  assert.equal(men[1].kit.knife, false, 'a magician carries no knife');
  const { world } = buildScene({ world: { size: [10, 4, 10], h: 0.2 }, objects: [{ type: 'squad', params: p, x: 5, z: 5 }] });
  assert.deepEqual(world.enemies.slice(0, 3).map((e) => e.archetype), ['knight', 'magician', 'knight']);
  // the default team: soldiers, as before
  assert.ok(squadMen({}).every((m) => m.archetype === 'soldier' && m.kit.primary !== 'none' || m.role === 'drone'));
});

/** A figure's skeleton without the sculpt: the bones and the head frame, a material with the cloth uniform. */
function standIn() {
  const bones = {};
  for (const [name] of BONES) bones[name] = new THREE.Object3D();
  const parts = { helmet: new THREE.Object3D(), pack: new THREE.Object3D() };
  return Object.assign(Object.create(OperatorFigure.prototype), {
    bones,
    headFrame: new THREE.Object3D(),
    parts,
    mat: { userData: { uCloth: { value: [0.5, 0.5, 0.5, 0] } } },
    armourOn: true,
    setArmour(on) {
      this.armourOn = on;
    },
  });
}

test('the figure wears its archetype by its outfit file: its garments and the kit\'s objects, the uniform recoloured, the soldier\'s kit off; and back', () => {
  const f = standIn();
  for (const k of ['knight', 'samurai', 'magician', 'kungfu']) {
    f.parts.helmet.visible = f.parts.pack.visible = true;
    f.setOutfit(ARCHETYPES[k].outfit);
    // (WP-KITS: nothing built on his bones any more; the file's garments by patterns and the kit's objects)
    const D = f.outfitDressed;
    assert.ok(D.cloth?.g.length >= 3, `${k}: ${D.cloth?.g.length} garments`);
    assert.equal(f.mat.userData.uCloth.value[3], 1, `${k}: the cloth over the camouflage`);
    assert.equal(f.parts.helmet.visible, false);
    assert.equal(f.parts.pack.visible, false);
    assert.equal(f.armourOn, false);
  }
  // the knight's helm and plate the kit's; the magician's staff his wand
  f.setOutfit(ARCHETYPES.knight.outfit);
  assert.equal(f.outfitDressed.gear.head, 'greatHelm');
  assert.deepEqual(f.outfitDressed.gear.armour, ['breastplate', 'plateArms', 'plateLegs']);
  f.setOutfit(ARCHETYPES.magician.outfit);
  assert.equal(f.outfitDressed.gear.wand, 'staff');
  f.setOutfit(ARCHETYPES.soldier.outfit);
  assert.ok(!f.outfitDressed.cloth && !f.outfitDressed.gear, 'a soldier again: nothing over him');
  assert.equal(f.mat.userData.uCloth.value[3], 0, 'his own camouflage');
});

// FEAT-468 (WP-PEOPLEREAL, the user's 822 and 826): the rescue team civilians of their own archetype, not soldiers with their
// weapons taken off; the pirate, the jet pilot and the carnival reveller their own archetypes; old browsers' copies updated
test('the rescuer, the pirate, the jet pilot, the reveller: archetypes of their own; the rescue team rescuers, no soldiers', () => {
  const R = ARCHETYPES.rescue;
  assert.equal(R.kit.primary, 'none');
  assert.equal(R.kit.sidearm, 'none');
  assert.equal(R.kit.armour, 'none');
  assert.equal(R.kit.base, 'person');
  assert.ok(R.skills.includes('rescue') && !R.skills.some((s) => ['infantry', 'firearms', 'kendo'].includes(s)), 'no fighting');
  assert.equal(R.style.range, 'none');
  assert.equal(ARCHETYPES.reveller.style.range, 'none', 'a costume\'s rapier: no fighting');
  for (const k of ['pirate', 'jetPilot', 'reveller']) assert.deepEqual([ARCHETYPES[k].kit.medkit, ARCHETYPES[k].kit.water], ['none', 0], `${k}: no IFAK or canteen of the everyday kit`);
  const agentOf = (n) => JSON.parse(fs.readFileSync(new URL(`../public/examples/agents/${n}.agent.json`, import.meta.url), 'utf8')).agents[0];
  for (const n of ['lena', 'tom', 'ines', 'ravi']) assert.equal(agentOf(n).archetype, 'rescue', n);
  assert.equal(agentOf('jonas').archetype, 'civilian', 'Jonas, the farmer they dig out');
  assert.equal(agentOf('pirate').archetype, 'pirate');
  assert.equal(agentOf('jet-pilot').archetype, 'jetPilot');
  assert.equal(agentOf('carnival-reveller').archetype, 'reveller');
  // (the scene's and the group's copies the same)
  for (const p of ['../public/examples/scenes/rescueTeam/rescueTeam.scene.json', '../public/examples/groups/rescue-team.group.json']) {
    const t = fs.readFileSync(new URL(p, import.meta.url), 'utf8');
    for (const n of ['Lena', 'Tom', 'Ines', 'Ravi']) assert.match(t, new RegExp(`"name": "${n}",[\\s\\S]*?"archetype": "rescue"`), `${p}: ${n}`);
  }
  // (a browser's library copies: the three by presetUpdates.json, once, a version up)
  assert.ok(UPDATES.version >= 2);
  for (const n of ['Pirate', 'Jet pilot', 'Carnival reveller']) assert.deepEqual(UPDATES.agents[n]?.was, { archetype: 'soldier' }, n);
});
