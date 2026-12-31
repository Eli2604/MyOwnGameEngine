// The Rig's stand-ins (rig/standIn.js): a dog's, an animal's or a vehicle's agent on its own figure,
// its clips as poses, its kind's skills; and the world's dogs, animals and vehicles opening on them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { standsIn, standInKey, clipMotion, skillRows, heelSpot, heelStep, companionAgent } from '../src/rig/standIn.js';
import { normalizeAgent, normalizeCompanion } from '../src/ai/agents.js';
import { rigTargetFor, rigTargetForEntry, rigCreatures, rigTargetForCreature, rigKind, RIG_TYPES, RIG_BUTTON } from '../src/rig/objects.js';
import { SPECIES } from '../src/files/creatures.js';
import { BREEDS } from '../src/files/creatures.js';
import { sectionsFor } from '../src/rig/agentPanel.js';
import { animationGroups } from '../src/editor/animations.js';
import { boxKey } from '../src/ui/overlay.js';

test('a dog, an animal, a vehicle: stood in for; a human: not', () => {
  assert.equal(standsIn({ kind: 'human' }), false);
  for (const k of ['dog', 'animal', 'vehicle']) assert.equal(standsIn({ kind: k }), true, k);
  assert.equal(standInKey({ kind: 'human' }), null);
  // (built again when what it is built from changes; not when its name does)
  const a = standInKey({ kind: 'dog', name: 'Rex', dog: { breed: 'shepherd', size: 1 } });
  assert.equal(a, standInKey({ kind: 'dog', name: 'Max', dog: { breed: 'shepherd', size: 1 } }));
  assert.notEqual(a, standInKey({ kind: 'dog', dog: { breed: 'malinois', size: 1 } }));
});

test('its clips as poses: the gaits at their speed (on the spot), the rest still', () => {
  assert.deepEqual(clipMotion({ kind: 'dog' }, 'sit'), { anim: 'sit', speed: 0 });
  assert.ok(clipMotion({ kind: 'dog' }, 'walk').speed < 2.2, 'a walk under the trot');
  assert.ok(clipMotion({ kind: 'dog' }, 'gallop').speed > 5.5, 'a gallop over it');
  const horse = { kind: 'animal', animal: { species: 'horse' } };
  assert.equal(clipMotion(horse, 'trot').speed, 3.6, "the horse's own trot");
  assert.equal(clipMotion(horse, 'stand').speed, 0);
  assert.ok(clipMotion({ kind: 'vehicle', vehicle: { type: 'car' } }, 'drive').speed > 0);
  assert.equal(clipMotion({ kind: 'vehicle', vehicle: { type: 'car' } }, 'doors').speed, 0);
  // every clip an agent of these kinds lists has a pose
  for (const A of [{ kind: 'dog' }, horse, { kind: 'animal', animal: { species: 'cat' } }, { kind: 'vehicle', vehicle: { type: 'tank' } }])
    for (const g of animationGroups(A)) for (const c of g.clips) assert.equal(clipMotion(A, c.id).anim, c.id);
});

test('its own skills: an animal its species’ instincts, a vehicle its crew’s seats; every kind a Skills section', () => {
  const rows = skillRows({ kind: 'animal', animal: { species: 'horse' } });
  assert.ok(rows.some((r) => r.label === 'Sight' && r.value === '60 m'));
  const tank = skillRows({ kind: 'vehicle', vehicle: { type: 'tank' } });
  assert.deepEqual(tank.filter((r) => r.label.startsWith('Seat')).map((r) => r.value), ['Driver', 'Gunner', 'Commander', 'Loader']);
  assert.equal(skillRows({ kind: 'vehicle', vehicle: { type: 'motorcycle' } }).filter((r) => r.label.startsWith('Seat')).length, 1);
  for (const k of ['dog', 'animal', 'vehicle', 'rigged', 'creature']) {
    assert.deepEqual(sectionsFor(k), ['agent', 'looks', 'skills', 'gear', 'anim', 'hit'], k);
    assert.ok(!sectionsFor(k).includes('body'), k);
  }
});

test('the world’s dogs, animals and other vehicles open the Rig on their stand-in (not the human)', () => {
  const d = rigTargetFor({ type: 'dog', params: { breed: 'malinois', size: 0.9, name: 'Rex' } });
  assert.equal(d.kind, 'human');
  assert.deepEqual(d.standIn.dog.breed, 'malinois');
  assert.equal(d.standIn.kind, 'dog');
  const an = rigTargetFor({ type: 'animal', params: { species: 'camel', body: 'imported/camel' } });
  assert.equal(an.standIn.animal.species, 'camel');
  assert.equal(an.standIn.animal.body, 'imported/camel');
  assert.equal(rigTargetFor({ type: 'tank', params: { bodyColor: '#556b2f' } }).standIn.vehicle.type, 'tank');
  for (const t of ['dog', 'animal', 'suv', 'tank', 'motorcycle']) assert.ok(RIG_BUTTON[RIG_TYPES[t]], t);
  assert.equal(rigKind(d), 'human');
  // (the car keeps its own rig object)
  assert.equal(rigTargetFor({ type: 'car', params: {} }).kind, 'car');
});

test('an overlay’s place is kept per kind of overlay', () => {
  assert.equal(boxKey('Animations: Soldier 1'), 'Animations');
  assert.equal(boxKey('Skill tree'), 'Skill tree');
  assert.equal(boxKey(''), 'overlay');
});

test('a rigged object of the library (the camel) opens in the Rig on its own body, with a hoofed beast’s clips', () => {
  const E = { id: 'imported/camel', name: 'Camel', rig: { kind: 'quadruped', like: 'horse' } };
  const T = rigTargetForEntry(E);
  assert.equal(T.kind, 'human');
  assert.equal(T.standIn.entry, 'imported/camel');
  assert.deepEqual(T.standIn.animal, { species: 'horse', coat: 'auto', size: 1, hunts: false, body: 'imported/camel' });
  assert.equal(rigTargetForEntry({ id: 'palm', name: 'Palm' }), null, 'not rigged: not listed');
  const ids = animationGroups(T.standIn).flatMap((g) => g.clips.map((c) => c.id));
  for (const id of ['stand', 'walk', 'trot', 'canter', 'run', 'graze', 'lie']) assert.ok(ids.includes(id), id);
  assert.ok(!ids.includes('groom'), 'not the cat’s');
  assert.equal(clipMotion(T.standIn, 'canter').speed, 6.5);
  assert.notEqual(standInKey(T.standIn), standInKey({ ...T.standIn, animal: { ...T.standIn.animal, body: undefined } }), 'its own body: another figure than a horse');
});

test('every breed, species and stand-in vehicle a squad member can be is in the Rig’s lists, each opening on its stand-in', () => {
  const G = rigCreatures();
  const all = G.flatMap((g) => g.items.map((i) => i.value));
  for (const k of Object.keys(SPECIES)) assert.ok(all.includes('sp:' + k), k);
  for (const k of Object.keys(BREEDS)) assert.ok(all.includes('dog:' + k), k);
  for (const v of all) {
    const T = rigTargetForCreature(v);
    assert.equal(T.kind, 'human', v);
    assert.ok(standsIn(T.standIn), v);
    assert.equal(T.standIn.pick, v);
  }
  assert.equal(rigTargetForCreature('sp:nope'), null);
});

test('groomed again: its stand-in built again', () => {
  const A = { kind: 'dog', dog: { breed: 'shepherd', size: 1, groom: null } };
  const B = { kind: 'dog', dog: { breed: 'shepherd', size: 1, groom: { regions: { back: { length: 1.4 } } } } };
  assert.notEqual(standInKey(A), standInKey(B));
});

test('a human’s companion: kept with him, at his heel as the world’s dog is, sitting when he stops', () => {
  assert.equal(normalizeCompanion({ pick: 'nonsense' }), null);
  assert.deepEqual(normalizeAgent({ kind: 'human', companion: { pick: 'dog:shepherd' } }).companion, { pick: 'dog:shepherd', side: 'left' });
  assert.equal('companion' in normalizeAgent({ kind: 'dog', companion: { pick: 'dog:shepherd' } }), false, 'a dog has none');
  assert.equal(companionAgent({ pick: 'dog:shepherd' }).kind, 'dog');
  assert.equal(companionAgent({ pick: 'agent:Rex' }, [{ name: 'Rex', kind: 'dog', dog: { breed: 'malinois' } }]).dog.breed, 'malinois');
  assert.equal(companionAgent({ pick: 'agent:Bob' }, [{ name: 'Bob', kind: 'human' }]), null, 'not a man at heel');
  // (the left and the right mirror each other about him)
  const L = heelSpot([0, 0, 0], 0, 'left'), R = heelSpot([0, 0, 0], 0, 'right');
  assert.ok(Math.abs(L[0] + R[0]) < 1e-9 && Math.abs(L[2] - R[2]) < 1e-9);
  assert.equal(heelStep({ p: [8, 0, 8], yaw: 0, side: 'left' }, { p: [0, 0, 0], yaw: 0 }, 1 / 30).anim, 'gallop', 'far off: it gallops to him');
  const C = { p: [3, 0, 2], yaw: 0, side: 'left' };
  const first = heelStep(C, { p: [0, 0, 0], yaw: 0 }, 1 / 30);
  assert.ok(first.speed > 2.2 && first.anim === 'trot', 'a way off: it trots to him');
  let r;
  for (let i = 0; i < 300; i++) r = heelStep(C, { p: [0, 0, 0], yaw: 0 }, 1 / 30);
  assert.ok(Math.hypot(C.p[0] - L[0], C.p[2] - L[2]) < 0.3, 'at heel');
  assert.equal(r.anim, 'sit', 'he stands: it sits');
  assert.equal(heelStep({ p: [0, 0, 0], yaw: 0, side: 'left', still: 3 }, { p: [0, 0, 0], yaw: 0 }, 1 / 30, 'animal').anim, 'walk', 'an animal walks over (not sits)');
});
