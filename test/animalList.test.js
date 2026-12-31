import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';

// FEAT-294 (the user, 2026-12-24, ?project=pasture): Edit world's objects list names an animal by its species and
// its own name with its icon (not 'animal'), a filter by kind; a creature's gaits and clips played from its
// properties, in place, without a change to the scene (src/editor/objectNames.js, src/editor/creatureGaits.js).

installFakeDom();
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
const { objectNames, creatureName, objectKind, OBJECT_KINDS, plainName } = await import('../src/editor/objectNames.js');
const { gaitsOf, rigGaits, startPreview, creaturesOf } = await import('../src/editor/creatureGaits.js');
const { rigOf } = await import('../src/rig/rigFiles.js');
const { SPECIES } = await import('../src/files/creatures.js');

const animal = (species, more = {}) => ({ type: 'animal', params: { species, ...more }, x: 1, z: 1 });

test('the list’s labels: an animal by its species (numbered when there are more), its own name, its icon', () => {
  const N = objectNames([animal('horse'), animal('deer', { count: 7 }), animal('horse'), { ...animal('horse'), label: 'Bella' }, { type: 'wall', params: {} }, animal('fox')]);
  assert.equal(N[0].label, 'Horse 1');
  assert.equal(N[2].label, 'Horse 2', 'the second horse of the scene');
  assert.equal(N[0].icon, '🐎');
  assert.equal(N[1].label, 'Red deer', 'its species plainly, not "Animal", not "Red deer (a herd: a stag and hinds)"');
  assert.equal(N[1].icon, '🦌');
  assert.equal(N[1].tag, '×7');
  assert.equal(N[3].label, 'Bella', 'its own name');
  assert.equal(N[3].tag, 'Horse', 'its species beside it');
  assert.equal(N[4], null, 'a wall keeps its own label');
  assert.equal(N[5].label, 'Red fox', 'one of its kind: no number');
  for (const sp of Object.keys(SPECIES)) {
    const c = creatureName(animal(sp));
    assert.ok(c.name && !/animal/i.test(c.name) && !/\(/.test(c.name), `${sp}: ${c.name}`);
    assert.ok(c.icon, sp);
  }
  assert.equal(plainName('Lion (male, maned)'), 'Lion');
});

test('the list’s labels: a dog by its name and breed, people by theirs', () => {
  const N = objectNames([{ type: 'dog', params: { name: 'Rex', breed: 'malinois' } }, { type: 'enemy', params: { count: 3 } }, { type: 'enemy', params: { count: 1, agent: 'Sergeant Hale' } }, { type: 'squad', params: { unit: 'Alpha' } }, { type: 'enemy', label: 'Gate guard', params: {} }, { type: 'enemy', params: {} }]);
  assert.equal(N[0].label, 'Rex');
  assert.equal(N[0].tag, 'Belgian Malinois');
  assert.equal(N[0].icon, '🐕');
  assert.equal(N[1].label, 'Enemies 1');
  assert.equal(N[1].tag, '×3');
  assert.equal(N[2].label, 'Sergeant Hale', 'the Rig’s agent he is');
  assert.equal(N[3].label, 'Squad Alpha');
  assert.equal(N[4].label, 'Gate guard', 'renamed');
  assert.equal(N[5].label, 'Enemies 2');
});

test('the kind filter: every object has one of the filter’s kinds; animals, people, vehicles, buildings apart', async () => {
  const { outlinerCategory, OUTLINER_CATS } = await import('../src/editor/editor.js');
  const kinds = new Set(OBJECT_KINDS.map(([k]) => k));
  const of = (ob) => objectKind(ob, outlinerCategory(ob));
  assert.equal(outlinerCategory(animal('horse')), 'Animals', 'animals a branch of their own, not Other');
  assert.ok(OUTLINER_CATS.some(([c]) => c === 'Animals'));
  assert.equal(of(animal('horse')), 'animals');
  assert.equal(of({ type: 'dog', params: {} }), 'animals');
  assert.equal(of({ type: 'agentGroup', params: { kind: 'herd' } }), 'animals', 'a herd');
  assert.equal(of({ type: 'agentGroup', params: { kind: 'squad' } }), 'people');
  assert.equal(of({ type: 'enemy', params: {} }), 'people');
  assert.equal(of({ type: 'cavalry', params: {} }), 'people');
  assert.equal(of({ type: 'car', params: {} }), 'vehicles');
  assert.equal(of({ type: 'house', params: {} }), 'buildings');
  assert.equal(of({ type: 'tree', params: {} }), 'nature');
  assert.equal(of({ type: 'light', params: {} }), 'lights');
  const { MODELS } = await import('../src/models/index.js');
  for (const type of Object.keys(MODELS)) assert.ok(kinds.has(of({ type, params: {} })), type);
  // the pasture's: its animals and its riders apart
  const fs = await import('node:fs');
  const S = JSON.parse(fs.readFileSync(new URL('../public/examples/scenes/pasture/pasture.scene.json', import.meta.url), 'utf8')).scene;
  const by = {};
  for (const ob of S.objects) (by[of(ob)] ??= []).push(ob.type);
  assert.equal(by.animals.length, S.objects.filter((o) => o.type === 'animal').length);
  // (and its travellers' group on their elephant, FEAT-480)
  assert.ok(by.people.every((t) => t === 'cavalry' || t === 'agentGroup'));
});

test('the gaits of a horse, a deer and a dog, read from their rigs (animals.rig.json), at their speeds', () => {
  const hoofed = rigGaits('hoofed');
  assert.deepEqual(hoofed.slice(0, 4), ['walk', 'trot', 'canter', 'gallop'], 'the hoofed rig’s phases');
  const horse = gaitsOf(animal('horse'));
  const gaits = (G) => G.items.filter((i) => i.gait).map((i) => i.label);
  assert.equal(horse.group, 'Horse');
  assert.deepEqual(gaits(horse), ['Walk', 'Trot', 'Canter', 'Gallop']);
  assert.equal(horse.items.find((i) => i.id === 'walk').speed, SPECIES.horse.gaits.walk);
  assert.equal(horse.items.find((i) => i.id === 'gallop').speed, SPECIES.horse.gaits.run);
  assert.ok(horse.items.some((i) => i.label === 'Idle (standing)' && i.anim === 'stand' && i.speed === 0));
  assert.ok(horse.items.some((i) => i.label === 'Graze'), 'its acts plainly named');
  assert.ok(!horse.items.some((i) => /\(/.test(i.label) && i.id !== 'stand'), 'no brackets');
  const deer = gaitsOf(animal('deer'));
  assert.equal(deer.group, 'Red deer');
  assert.deepEqual(gaits(deer), ['Walk', 'Trot', 'Canter', 'Gallop']);
  const dog = gaitsOf({ type: 'dog', params: { breed: 'shepherd' } });
  const D = rigOf('animals', 'dog').tuning;
  assert.deepEqual(gaits(dog), ['Walk', 'Trot', 'Gallop']);
  assert.deepEqual(dog.items.filter((i) => i.gait).map((i) => i.speed), [D['speed.walk'].value, D['speed.trot'].value, D['speed.gallop'].value], 'its rig’s speeds');
  assert.ok(dog.items.some((i) => i.id === 'sit') && dog.items.some((i) => i.id === 'bark'));
  // (an elephant ambles, no canter; a rabbit hops; a saved clip of its own after them)
  assert.deepEqual(gaits(gaitsOf(animal('elephant'))), ['Walk', 'Amble']);
  assert.deepEqual(gaits(gaitsOf(animal('rabbit'))), ['Hop', 'Run']);
  const own = gaitsOf(animal('horse'), { piaffe: { id: 'piaffe', label: 'Piaffe' }, walk: { id: 'walk' } });
  assert.equal(own.items.at(-1).label, 'Piaffe (its own)');
  assert.equal(own.items.filter((i) => i.id === 'walk').length, 1);
});

test('preview: play and stop leave the scene unchanged (no undo step, no saved change), each creature back to its pose', async () => {
  const { Editor } = await import('../src/editor/editor.js');
  const scene = { name: 'Pasture test', world: { size: [40, 6, 40], h: 0.25, ground: 'soil' }, objects: [animal('horse', { count: 2 }), { type: 'dog', params: { breed: 'shepherd' }, x: 4, z: 4 }] };
  const world = {
    animals: [
      { owner: 0, species: 'horse', p: [1, 0, 1], anim: 'stand', speed: 0 },
      { owner: 0, species: 'horse', p: [2, 0, 1] },
      { owner: 0, species: 'horse', p: [3, 0, 1], dead: true, anim: 'lie', speed: 0 },
    ],
    dogs: [{ owner: 1, p: [4, 0, 4], anim: 'sit', speed: 0 }],
  };
  const before = JSON.stringify(scene), worldBefore = JSON.parse(JSON.stringify(world));
  let changed = 0;
  const ed = Object.create(Editor.prototype);
  Object.assign(ed, { ctx: { scene, sim: { world }, state: { running: false } }, sel: 0, undo: [], redo: [], mode: 'edit', files: { changed: () => changed++ }, setHint() {} });
  assert.equal(creaturesOf(world, 0).length, 2, 'the living ones the object placed');
  const gallop = gaitsOf(scene.objects[0]).items.find((i) => i.id === 'gallop');
  const P = ed.playGait(gallop);
  assert.equal(P.count, 2);
  assert.equal(world.animals[0].anim, 'gallop');
  assert.equal(world.animals[0].speed, SPECIES.horse.gaits.run, 'at its gallop: in place, the world does not run');
  assert.deepEqual(world.animals[0].p, [1, 0, 1]);
  assert.equal(world.animals[2].anim, 'lie', 'a dead one left as it is');
  assert.equal(world.dogs[0].anim, 'sit', 'another object’s creatures left as they are');
  P.setRate(2);
  assert.equal(world.animals[1].preview.rate, 2, 'the speed slider');
  // (another gait: the first stopped, this one played)
  ed.playGait(gaitsOf(scene.objects[0]).items.find((i) => i.id === 'graze'));
  assert.equal(world.animals[1].anim, 'graze');
  assert.equal(world.animals[1].speed, 0);
  assert.ok(ed.stopGait());
  assert.deepEqual(world, worldBefore, 'Stop: each one back to what it had');
  assert.equal(JSON.stringify(scene), before, 'the scene unchanged');
  assert.equal(ed.undo.length, 0, 'no undo step');
  assert.equal(ed.redo.length, 0);
  assert.equal(changed, 0, 'nothing to save');
  // (selecting another object, a rebuild, a mode change stop it too)
  ed.playGait(gallop);
  ed.terrain = { selectObject() {}, drawOutlines() {} };
  ed.patrol = { selectObject() {}, draw() {} };
  ed.cinema = { draw() {} };
  ed.gizmo = {};
  ed.gizmoHelper = {};
  ed.box = {};
  ed.mode = 'play';
  ed.select(1);
  assert.deepEqual(world, worldBefore, 'stopped when another is selected');
  assert.equal(ed.undo.length, 0);
});
