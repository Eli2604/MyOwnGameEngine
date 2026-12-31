// WP-TACK (round 383): FEAT-461, tack on animals (the user: "animals: can have a leash on their neck, saddle on the back,
// … e.g. dog, horse"): a dog's collar, leash and harness, a horse's saddle, bridle, reins and saddlebags, worn by the
// people's kit tools (kit.json tables and kitObjects, an agent's kit.gear), library objects made from numbers
// (scripts/bakeAnimalTack.mjs), fitted to the breed or the horse (render/animalTack.js); the lead and the reins as lines
// of the one line simulation (sim/animalTack.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { ANIMAL_TACK, ANIMAL_LEADS, KIT_OBJECTS, normalizeGear } from '../src/ai/agentKit.js';
import { TACK, tackKind, tackOffer, tackGear, tackWorn, tackParam, tackKitParam, rides, anchorOf, leadMode, postOf, stepAnimalTack, tackLineOf } from '../src/sim/animalTack.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const json = (p) => JSON.parse(read(p));
const IDS = ['kit/tack/dog-collar', 'kit/tack/dog-harness', 'kit/tack/dog-leash', 'kit/tack/horse-saddle', 'kit/tack/horse-bridle', 'kit/tack/horse-reins', 'kit/tack/saddlebags'];

test('FEAT-461: the tack is library objects with two levels, in the index, every piece on a bone', () => {
  const index = json('public/library/objects/index.json');
  for (const id of IDS) {
    for (const f of ['entry.json', 'object.glb', 'lod1.glb']) assert.ok(existsSync(new URL(`public/library/objects/${id}/${f}`, ROOT)), `${id}: ${f}`);
    assert.ok(index.items.some((x) => x.id === id), `${id}: in the index`);
    const E = json(`public/library/objects/${id}/entry.json`);
    assert.ok(E.tags.includes('tack') && E.tags.includes('worn:animal'), `${id}: tagged`);
    const bones = id.includes('dog-') ? TACK.kinds.dog.bones : ['body', 'chest', 'neck', 'neck2', 'head', 'hips', 'jaw'];
    for (const p of E.parts) {
      const m = /@([\w~]+)/.exec(p.name);
      assert.ok(m, `${id}: ${p.name} on a bone`);
      for (const b of m[1].split('~')) assert.ok(bones.includes(b), `${id}: ${p.name}: ${b} a bone of its kind`);
    }
  }
});

test('FEAT-461: kit.json lists the tack, its leads and its objects; normalizeGear keeps them', () => {
  for (const k of ['collar', 'leash', 'saddle', 'bridle', 'reins']) assert.ok(ANIMAL_TACK[k]?.label, k);
  assert.ok(ANIMAL_TACK.saddle.rides);
  assert.deepEqual(ANIMAL_TACK.reins.needs, ['bridle']);
  assert.deepEqual(Object.keys(ANIMAL_LEADS), ['auto', 'hand', 'post', 'loose']);
  assert.equal(KIT_OBJECTS.tack.collar.object, 'kit/tack/dog-collar');
  assert.equal(KIT_OBJECTS.tack.saddle.object, 'kit/tack/horse-saddle');
  assert.equal(KIT_OBJECTS.animalCloth.harness.object, 'kit/tack/dog-harness');
  assert.equal(KIT_OBJECTS.animalBags.saddlebags.object, 'kit/tack/saddlebags');
  assert.deepEqual(normalizeGear({ tack: ['leash', 'collar', 'nonsense'], lead: 'post' }), { tack: ['collar', 'leash'], lead: 'post' });
  assert.equal(normalizeGear({ tack: [], lead: 'auto' }), null, 'nothing chosen: nothing kept');
});

test('FEAT-461: who wears what (its kind, the needs, the old saddled horse)', () => {
  assert.equal(tackKind({ breed: 'husky' }), 'dog');
  assert.equal(tackKind({ species: 'horse' }), 'horse');
  assert.equal(tackKind({ species: 'cat' }), null);
  assert.deepEqual(tackOffer('dog').map((t) => t.key).sort(), ['collar', 'harness', 'leash']);
  assert.ok(tackOffer('horse').some((t) => t.key === 'saddlebags'));
  // (a lead without a collar or harness, reins without a bridle: not drawn)
  assert.deepEqual(tackWorn({ breed: 'shepherd', gear: { tack: ['leash'] } }).map((t) => t.key), []);
  assert.deepEqual(tackWorn({ breed: 'shepherd', gear: { tack: ['leash'], cloth: 'harness' } }).map((t) => t.key).sort(), ['harness', 'leash']);
  assert.deepEqual(tackWorn({ species: 'horse', gear: { tack: ['reins'] } }), []);
  // (an old scene's saddled horse: the default, and rideable)
  const old = { species: 'horse', tack: true };
  assert.deepEqual(tackGear(old).tack, ['saddle', 'bridle', 'reins']);
  assert.ok(rides(old));
  assert.ok(!rides({ species: 'horse', gear: { tack: ['bridle'] } }));
  // (a dog's things not on a horse)
  assert.deepEqual(tackWorn({ species: 'horse', gear: { tack: ['collar'] } }), []);
});

test('FEAT-461: a placed creature\'s kit words to gear and back', () => {
  assert.deepEqual(tackParam('collar, leash harness', 'post'), { cloth: 'harness', tack: ['collar', 'leash'], lead: 'post' });
  assert.equal(tackParam('', 'auto'), null);
  assert.equal(tackKitParam({ tack: ['saddle', 'bridle'], bags: 'saddlebags' }), 'saddle, bridle, saddlebags');
});

test('FEAT-461: placed dogs and horses carry their tack; a tied one its post', async () => {
  const dog = (await import('../src/models/fileModel.js')).fileModel('dog');
  const animal = (await import('../src/models/fileModel.js')).fileModel('animal');
  const d = dog.build({ breed: 'husky', size: 1, kit: 'collar, leash', lead: 'post' });
  assert.deepEqual(d.dogs[0].gear.tack, ['collar', 'leash']);
  assert.ok(Math.abs(d.dogs[0].tackS - 0.56 / 0.62) < 1e-9, 'its scale: its withers over the figure\'s');
  assert.equal(d.prims.length, 1, 'its post');
  const h = animal.build({ species: 'horse', kit: 'saddle bridle reins' });
  assert.equal(h.animals[0].tack, true, 'saddled: rideable');
  const h2 = animal.build({ species: 'horse', kit: 'bridle reins' });
  assert.ok(!h2.animals[0].tack, 'no saddle: not rideable');
  assert.deepEqual(dog.build({}).dogs[0].gear, undefined, 'nothing chosen: nothing on it');
  // (the post's ring put in the world where it stands, by its yaw)
  const e = { p: [10, 0, 5], yaw: Math.PI / 2, tieAt: [0, 1, 2] };
  const P = postOf(e);
  assert.ok(Math.abs(P[0] - 12) < 1e-9 && Math.abs(P[2] - 5) < 1e-9 && P[1] === 1);
});

test('FEAT-461: the lead in its handler\'s hand and the reins resting, as lines; a dog run off slips its lead', () => {
  const man = { p: [0, 0, 0], yaw: 0, name: 'Hans' };
  const dog = { breed: 'shepherd', size: 1, p: [0.6, 0, 0.3], yaw: 0, handler: man, gear: { tack: ['collar', 'leash'] } };
  const horse = { species: 'horse', size: 1, p: [5, 0, 0], yaw: 0, tack: true };
  const w = { dogs: [dog], animals: [horse], eye: [0, 1.7, -3], time: 0 };
  const sim = { world: w };
  assert.equal(leadMode(dog), 'hand');
  assert.equal(leadMode(horse), 'rest');
  const ring = anchorOf(dog, 'ring');
  assert.deepEqual(ring.map((v) => +v.toFixed(3)), [0.6, 0.785, 0.723], 'its ring at rest: the rules\', where it stands');
  stepAnimalTack(sim, 1 / 60);
  assert.equal(dog.tackLine, 'hand');
  assert.ok(tackLineOf(dog) && w.lines.includes(tackLineOf(dog).N), 'its lead a line of the world');
  assert.ok(!tackLineOf(horse), 'resting reins drawn on the neck, no line');
  // (ridden: the reins a line to the rider's hands)
  horse.rider = { p: [5, 1.5, 0] };
  stepAnimalTack(sim, 1 / 60);
  assert.equal(horse.tackLine, 'rider');
  // (far from the eye: the lines dropped)
  w.eye = [500, 0, 500];
  stepAnimalTack(sim, 1 / 60);
  assert.ok(!tackLineOf(dog) && !tackLineOf(horse));
  assert.equal(dog.tackLine ?? null, null);
  // (the dog run off past letGo: it slips its handler's hand)
  w.eye = [0, 1.7, -3];
  stepAnimalTack(sim, 1 / 60);
  dog.p = [TACK.lines.leash.letGo + 1, 0, 0];
  for (let i = 0; i < 3; i++) stepAnimalTack(sim, 1 / 60);
  assert.ok((w.events ?? []).some((v) => v.type === 'leadSlipped'), 'slipped');
});

test('FEAT-461: the tack drawn on a dog fitted to its breed and on a horse, skinned to their bones', async () => {
  const { buildDog } = await import('../src/render/dogs.js');
  const { mergeCreature } = await import('../src/render/animals.js');
  const { buildBeast, beastFigure } = await import('../src/render/beasts.js');
  const T = await import('../src/render/animalTack.js');
  const wait = () => new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(T.tackPiece('Reins @head~neck2 (small)'), { label: 'Reins', bones: ['head', 'neck2'], small: true });
  const F = buildDog('husky', 1);
  if (!F) return; // (its figure not read in this run)
  mergeCreature(F);
  const e = { breed: 'husky', size: 1, p: [0, 0, 0], yaw: 0, gear: { tack: ['collar', 'leash'] } };
  assert.ok(T.wearTack(F, e));
  T.updateTack(F, e, { rung: 0, dist: 2 });
  for (let i = 0; i < 100 && F.tack.pending; i++) await wait(), T.updateTack(F, e, { rung: 0, dist: 2 });
  assert.ok(F.tack.meshes.some((m) => m.item === 'collar') && F.tack.meshes.some((m) => m.item === 'leash'));
  for (const m of F.tack.meshes) assert.ok(m.mesh.isSkinnedMesh && m.mesh.geometry.attributes.skinIndex, 'skinned');
  assert.ok(e.tackPose?.ring, 'its ring published for the lead');
  // (past its far: not drawn; its strap not drawn while its line is)
  T.updateTack(F, e, { rung: 2, dist: 80 });
  assert.ok(F.tack.meshes.every((m) => !m.mesh.visible));
  e.tackLine = 'hand';
  T.updateTack(F, e, { rung: 0, dist: 2 });
  assert.ok(F.tack.meshes.some((m) => m.strap && !m.mesh.visible) && F.tack.meshes.some((m) => m.item === 'collar' && m.mesh.visible));
  T.dropTack(F);
  assert.equal(F.tack, null);
  // (a larger breed's collar wider: fitted by its neck and fur)
  const a = T.dogFit('neck', 'wolf', 1).elements[0], b = T.dogFit('neck', 'malinois', 1).elements[0];
  assert.ok(a > b);
  beastFigure('horse');
  let H = null;
  for (let i = 0; i < 100 && !(H = buildBeast('horse', 'bay', 1, { tack: true })); i++) await wait();
  if (!H) return;
  const h = { species: 'horse', size: 1, p: [0, 0, 0], yaw: 0, tack: true };
  T.wearTack(H, h);
  T.updateTack(H, h, { rung: 0, dist: 3 });
  for (let i = 0; i < 100 && H.tack.pending; i++) await wait(), T.updateTack(H, h, { rung: 0, dist: 3 });
  assert.deepEqual([...new Set(H.tack.meshes.map((m) => m.item))].sort(), ['bridle', 'reins', 'saddle']);
  assert.deepEqual(h.tackPose.bitL.map((v) => +v.toFixed(3)), TACK.anchors.horse.bitL.at, 'at its bind pose: the rules\' bit');
});

test('FEAT-461: the Rig offers the tack; the assistant knows it', () => {
  const src = read('src/rig/agentKitPanel.js');
  assert.ok(src.includes("group('animalTack'"));
  assert.ok(read('src/rig/agentPanel.js').includes('creature: () =>'));
  assert.ok(read('src/editor/assistantTools.js').includes('kit.gear { tack'));
  assert.ok(read('src/objects/panel.js').includes('objectTack(E)'));
});
