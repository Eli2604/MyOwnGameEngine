/**
 * The creatures as objects (objects/creatures.js; 📦 Objects › Open… › yours: the "Creatures" headings): every
 * breed, species and a human listed read-only; opened, a dog or an animal is made an object of the library
 * once (its figure's mesh baked into a .glb, its parts regions, rigged when four-legged), opened again that
 * one; a human, and every card's "Open in Rig", go to the Rig.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';

installFakeDom();
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.alert = (m) => {
  throw new Error(`alert: ${m}`);
};

const C = await import('../src/objects/creatures.js');
const { BREEDS } = await import('../src/files/creatures.js');
const { SPECIES } = await import('../src/files/creatures.js');
const { ModelStore } = await import('../src/objects/modelStore.js');
const { getEntry } = await import('../src/objects/modelLibrary.js');
const { loadDesign, objectMenu } = await import('../src/objects/library.js');
const { meshBounds } = await import('../src/objects/design.js');
const { LibraryFileMenu } = await import('../src/editor/libraryFileMenu.js');

test('the list: every dog breed, every species and a human; which are rigged as what', () => {
  const L = C.creatureList();
  for (const b of Object.keys(BREEDS)) assert.ok(L.some((c) => c.pick === `dog:${b}` && c.makes), b);
  for (const s of Object.keys(SPECIES)) assert.ok(L.some((c) => c.pick === `sp:${s}` && c.makes), s);
  const H = L.find((c) => c.pick === C.HUMAN_PICK);
  assert.equal(H.makes, false, 'a human opens the Rig');
  assert.deepEqual(['sp:horse', 'sp:cattle', 'sp:sheep', 'sp:deer', 'dog:husky', 'sp:cat', 'sp:crow', 'sp:adder', 'sp:mouse'].map(C.creatureLike), ['horse', 'cattle', 'sheep', 'deer', 'deer', 'deer', null, null, null]);
  assert.equal(C.creatureRigTarget('dog:husky').standIn.dog.breed, 'husky');
  assert.deepEqual(C.creatureRigTarget(C.HUMAN_PICK), { kind: 'human' });
});

test('a creature’s mesh: its figure at rest, its feet at 0, centred, its head towards +z, its parts regions (skin, bone)', async () => {
  const m = await C.creatureMesh('dog:shepherd');
  const B = meshBounds(m);
  assert.ok(Math.abs(B.min[1]) < 1e-4, `feet at 0 (${B.min[1]})`);
  assert.ok(Math.abs(B.min[0] + B.max[0]) < 1e-4 && Math.abs(B.min[2] + B.max[2]) < 1e-4, 'centred on x and z');
  assert.ok(B.size[1] > 0.6 && B.size[1] < 1.2 && B.size[2] > 1 && B.size[2] < 2, `a shepherd's size (${B.size.map((v) => v.toFixed(2))})`);
  const names = m.regions.map((r) => r.name);
  for (const p of ['Body', 'Head', 'Tail']) assert.ok(names.includes(p), `${p} in ${names}`);
  assert.ok(m.regions.some((r) => r.material === 'bone') && m.regions.some((r) => r.material === 'skin'));
  assert.ok(!names.some((n) => n.startsWith('_')));
  // the head's vertices ahead of the middle (+z)
  const head = names.indexOf('Head');
  let z = 0, n = 0;
  for (let t = 0; t < m.reg.length; t++) if (m.reg[t] === head) for (let k = 0; k < 3; k++) (z += m.pos[m.idx[t * 3 + k] * 3 + 2]), n++;
  assert.ok(z / n > 0.2, `its head towards +z (${(z / n).toFixed(2)})`);
  await assert.rejects(() => C.creatureMesh('human:soldier'));
});

test('made an object: a designed .glb under Creatures, a horse rigged as one, its mesh read back to sculpt; a bird unrigged', async () => {
  const S = new ModelStore();
  const { entry: E, rigged } = await C.saveCreatureObject(S, 'sp:horse');
  assert.equal(E.name, 'Horse');
  assert.equal(E.source, 'designed');
  assert.equal(E.category, C.CREATURE_HEADING);
  assert.equal(E.design.creature, 'sp:horse');
  assert.ok(rigged && E.rig?.kind === 'quadruped' && E.rig.like === 'horse', 'rigged: moves as a horse');
  assert.equal(E.rig.forward, '+z');
  assert.ok(E.rig.height > 1.8 && E.rig.height < 2.6, `its height (${E.rig.height})`);
  assert.ok(getEntry(E.id), 'known to the world');
  assert.ok((await S.files(E.id)).some((f) => f.name === 'object.glb'));
  assert.ok(objectMenu(await S.list()).some((g) => g.heading === 'Creatures' && g.entries.some((e) => e.id === E.id)), 'under Creatures in the picker');
  const back = await loadDesign(S, E.id);
  assert.ok(back?.mesh?.idx.length > 3000 || back?.idx?.length > 3000, 'its mesh read back to sculpt');
  const { entry: crow, rigged: r2 } = await C.saveCreatureObject(S, 'sp:crow');
  assert.equal(r2, false);
  assert.equal(crow.rig, undefined);
  const { entry: h2 } = await C.saveCreatureObject(S, 'sp:horse');
  assert.equal(h2.name, 'Horse 2', 'a name not taken');
  await assert.rejects(() => C.saveCreatureObject(S, C.HUMAN_PICK));
});

test('📦 Objects › Open…: the creatures among yours; Open makes it an object once (then opens that one), New copy another; Open in Rig', async () => {
  const did = [];
  const ed = { mode: 'objects', stages: {}, selectObject: (id) => did.push(['object', id]), setMode: async (m, t) => void did.push(['mode', m, t]), topBar: { setSelection: (m, l) => did.push(['bar', m, l]) } };
  const store = new ModelStore();
  const LF = new LibraryFileMenu(ed, { store });
  const src = LF.sourceOf('object').dialog;
  const Y = await src.yours();
  const cat = Y.projects.find((p) => p.creature === 'sp:cat');
  assert.ok(cat && cat.category === C.CREATURE_CATEGORIES.sp && /Read-only/.test(cat.summary));
  assert.ok(Y.categories.includes(C.CREATURE_CATEGORIES.dog) && Y.categories.includes(C.CREATURE_CATEGORIES.human));
  const go = (f) => f;
  const card = src.yourCard(cat, go);
  assert.deepEqual(card.acts.map((b) => b.getAttribute('data-act')), ['copy', 'rig']);
  await card.open();
  const made = (await store.list()).filter((e) => e.design?.creature === 'sp:cat');
  assert.equal(made.length, 1, 'made an object');
  assert.deepEqual(did.at(-1), ['object', made[0].id], 'opened in Objects');
  await card.open();
  assert.equal((await store.list()).filter((e) => e.design?.creature === 'sp:cat').length, 1, 'opened again: the same one');
  assert.deepEqual(did.at(-1), ['object', made[0].id]);
  // its card says so now
  const Y2 = await src.yours();
  assert.match(Y2.projects.find((p) => p.creature === 'sp:cat').summary, /Made an object: House cat/);
  // (its buttons: New copy, Open in Rig)
  await LF.openCreature('sp:cat', { fresh: true });
  assert.equal((await store.list()).filter((e) => e.design?.creature === 'sp:cat').length, 2, 'a new copy');
  // the Rig: its stand-in; a human's card opens the Rig's man
  await LF.openCreatureRig('sp:cat', 'House cat');
  assert.deepEqual(did.slice(-2), [['mode', 'rig', C.creatureRigTarget('sp:cat')], ['bar', 'rig', 'House cat']]);
  const human = src.yourCard(Y.projects.find((p) => p.creature === C.HUMAN_PICK), go);
  assert.deepEqual(human.acts.map((b) => b.getAttribute('data-act')), ['rig']);
  await human.open();
  assert.deepEqual(did.at(-1), ['mode', 'rig', { kind: 'human' }]);
});
