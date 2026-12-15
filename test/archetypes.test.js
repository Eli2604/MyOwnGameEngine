import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ARCHETYPES, ARCHETYPE_KEYS, archetypeOf, archetypeKit } from '../src/ai/archetypes.js';
import { squadMen } from '../src/models/squad.js';
import { fullKit, KIT_FIELDS, PRIMARY } from '../src/ai/loadout.js';
import { OperatorFigure, BONES } from '../src/operator/rig.js';
import { buildScene } from '../src/models/voxelizer.js';

test('archetypes: soldier, knight, king, magician, kung-fu fighter, samurai, legionary, pikeman, horse archer; each a valid kit, an outfit and skills', () => {
  assert.deepEqual(ARCHETYPE_KEYS, ['soldier', 'knight', 'king', 'magician', 'kungfu', 'samurai', 'ninja', 'legionary', 'phalangite', 'horseArcher']);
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

test('the figure wears its archetype: pieces on its bones, the uniform recoloured, the soldier\'s kit off; and back', () => {
  const f = standIn();
  for (const k of ['knight', 'samurai', 'magician', 'kungfu']) {
    f.parts.helmet.visible = f.parts.pack.visible = true;
    f.setOutfit(ARCHETYPES[k].outfit);
    const shown = f.outfitParts[k];
    assert.ok(shown.length >= 4, `${k}: ${shown.length} pieces`);
    assert.ok(shown.every((m) => m.visible && m.parent), `${k}: on the figure`);
    assert.ok(Object.entries(f.outfitParts).every(([id, list]) => id === k || list.every((m) => !m.visible)), `${k}: only its own pieces`);
    assert.equal(f.mat.userData.uCloth.value[3], 1, `${k}: the cloth over the camouflage`);
    assert.equal(f.parts.helmet.visible, false);
    assert.equal(f.parts.pack.visible, false);
    assert.equal(f.armourOn, false);
  }
  // the knight's helm is on the head, his greaves on his shins
  assert.ok(f.outfitParts.knight.some((m) => m.parent === f.headFrame));
  assert.ok(f.outfitParts.knight.some((m) => m.parent === f.bones.shinL));
  // the magician's staff in his right hand
  assert.ok(f.outfitParts.magician.some((m) => m.parent === f.bones.handR && m.geometry.parameters.height > 1.5));
  f.setOutfit(ARCHETYPES.soldier.outfit);
  assert.ok(Object.values(f.outfitParts).every((list) => list.every((m) => !m.visible)), 'a soldier again: nothing over him');
  assert.equal(f.mat.userData.uCloth.value[3], 0, 'his own camouflage');
});
