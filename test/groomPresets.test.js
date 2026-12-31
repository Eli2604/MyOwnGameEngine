// FEAT-180 (PLAN3 GS): animal species as presets of the groom, as data, opened and brushed in Groom, kept for a
// species and drawn on its animals by the renderer. FEAT-275: the presets are each creature's coats in its 📦 library
// entry (public/library/objects/creatures/**/entry.json), read through files/creatureCoats.js; the old grooms file's
// 41 presets (test/fixtures/speciesGrooms.before.json, taken before it was deleted) all found there, the same.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readFileSync, existsSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { SPECIES, COATS } from '../src/files/creatures.js';
import { normalizeEntry } from '../src/objects/modelLibrary.js';
import { CREATURE_REGIONS, normalizeGroom } from '../src/sim/groom.js';
import { loadSpeciesPresets, builtinGroomPresets, normalizePresetsFile, speciesPreset, keepGroomPreset, forgetGroomPreset, groomPresetOf, keptGroomPresets, coatOfSpecies, coatEntryId, setProjectPreset, reloadGroomPresets, GROOM_PRESETS_KEY } from '../src/sim/groomPresets.js';
import { coatsOfEntry, catalogOfEntries, entryWithCoat } from '../src/files/creatureCoats.js';
import { speciesGroomPreset } from '../src/rig/rigWorkbench.js';

const doc = installFakeDom();
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
const BEFORE = JSON.parse(readFileSync(new URL('./fixtures/speciesGrooms.before.json', import.meta.url), 'utf8'));
await loadSpeciesPresets();
/** The kinds WP-FUR gave a groom of their own (AAA-10): their entries' lengths, lie and tips their own now. */
const REGROOMED = new Set(['horse', 'cattle', 'sheep', 'deer', 'boar', 'fox']);
const BUILTIN = builtinGroomPresets();

test('FEAT-275: every preset of the old grooms file is a coat of its creature’s entry, found by species and coat, the same groom', () => {
  assert.equal(BEFORE.format, 'fireSim.groomPresets');
  const old = Object.values(BEFORE.presets);
  assert.equal(old.length, 41);
  // (and FEAT-334's ten: the dogs' five breeds, the apes' and the monkeys' five species; WP-GOAT's four: the goat's breeds;
  // WP-BIRDS3's three: the magpie's on the crow's entry, the mallard's duck and drake on the gull's; WP-FALKLANDS2's
  // three: the gentoo penguin's, the upland goose's and gander's)
  assert.equal(Object.keys(BUILTIN).length, 41 + 10 + 4 + 3 + 3, 'every coat of the entries read');
  for (const p of old) {
    const P = speciesPreset(p.species, p.coat, memory());
    assert.ok(P, `${p.species}/${p.coat}`);
    assert.equal(P.coat, p.coat);
    assert.equal(P.label, p.label);
    const id = coatEntryId(p.species);
    const E = JSON.parse(readFileSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8'));
    if (REGROOMED.has(p.species)) {
      // (WP-FUR gave the hoofed beasts and the fox a groom of their own: the same regions and root colours, its own lengths, lie, tips)
      assert.deepEqual(Object.keys(P.groom.regions).sort(), Object.keys(normalizeGroom(p.groom, 'animal').regions).sort(), `${p.species}/${p.coat}: its regions`);
      for (const [r, g] of Object.entries(p.groom.regions)) assert.equal(E.coats[p.coat].groom.regions[r].root, g.root, `${p.species}/${p.coat}.${r}: its root`);
      assert.deepEqual(P.groom, normalizeGroom(E.coats[p.coat].groom, 'animal'), `${p.species}/${p.coat}: its entry's groom`);
    } else {
      assert.deepEqual(P.groom, normalizeGroom(p.groom, 'animal'), `${p.species}/${p.coat}: the same groom`);
      // (in the entry as it was in the file: the raw groom)
      assert.deepEqual(E.coats[p.coat].groom, p.groom, `${id} has ${p.coat} as the file had it`);
    }
    assert.equal(E.coats[p.coat].species ?? E.species, p.species);
    // (an object save keeps them: normalizeEntry)
    assert.deepEqual(normalizeEntry(E).coats[p.coat], E.coats[p.coat]);
  }
  // the species' order of coats (its first the default) as library/models/animal.json has them
  for (const sp of Object.keys(SPECIES)) for (const c of (SPECIES[sp].coats ?? []).filter((k) => COATS[k])) assert.ok(BUILTIN[`${sp}/${c}`], `${sp}/${c}`);
  for (const sp of Object.keys(SPECIES)) assert.equal(coatOfSpecies(sp, null), SPECIES[sp].coats[0], sp);
  // the grass snake's entry is grass-snake/; the leopard a coat of the tiger's
  assert.equal(coatEntryId('grassSnake'), 'creatures/animals/grass-snake');
  assert.equal(coatEntryId('leopard'), 'creatures/animals/tiger');
  assert.equal(existsSync(new URL('../public/library/grooms/', import.meta.url)), false, 'no grooms folder');
});

test('the species presets: its coat and markings as region fields; the workbench reads them', () => {
  const fox = speciesPreset('fox', 'fox', memory());
  assert.equal(fox.kept, false);
  assert.deepEqual(Object.keys(fox.groom.regions).sort(), [...CREATURE_REGIONS].sort());
  assert.match(fox.groom.regions.trunk.root, /^#[0-9a-f]{6}$/);
  const tiger = Object.values(BUILTIN).find((p) => p.groom.regions.trunk.pattern && p.groom.regions.trunk.pattern !== 'none');
  assert.ok(tiger?.groom.regions.trunk.patCol, 'a coat with markings has them as a pattern and its colour');
  // the workbench reads them (no look in code)
  assert.deepEqual(speciesGroomPreset('fox', 'fox').groom, BUILTIN['fox/fox'].groom);
  // unknown species dropped; a coat it has not: its first
  const n = normalizePresetsFile({ presets: { 'unicorn/x': { groom: { regions: { trunk: { len: 0.1 } } } }, 'fox/nope': { groom: { regions: { trunk: { len: 0.1 } } } } } });
  assert.deepEqual(Object.keys(n.presets), [`fox/${coatOfSpecies('fox', null)}`]);
});

test('files/creatureCoats: an entry’s coats, the catalog, a coat written into an entry', () => {
  const E = { id: 'creatures/animals/tiger', name: 'Tiger', species: 'tiger', coats: { tiger: { label: 'Tiger', groom: { v: 1 } }, leopard: { species: 'leopard', label: 'Leopard', groom: { v: 1 } } } };
  assert.deepEqual(coatsOfEntry(E).map((c) => `${c.species}/${c.coat}`), ['tiger/tiger', 'leopard/leopard']);
  assert.deepEqual(coatsOfEntry({ id: 'x', coats: E.coats }), [], 'no species: none');
  const C = catalogOfEntries([E]);
  assert.deepEqual(C.species.leopard, { id: E.id, name: 'Leopard', coats: ['leopard'] });
  assert.equal(C.presets['tiger/tiger'].id, E.id);
  const W = entryWithCoat(E, 'leopard', 'leopard', { v: 1, regions: { trunk: { len: 0.02 } } });
  assert.equal(W.coats.leopard.species, 'leopard');
  assert.equal(W.coats.leopard.label, 'Leopard');
  assert.equal(W.coats.leopard.groom.regions.trunk.len, 0.02);
  assert.equal(E.coats.leopard.groom.regions, undefined, 'the entry given is not changed');
});

test('Save as species preset writes the coat into its creature’s entry: this browser’s library, then an object save', async () => {
  const { ModelStore } = await import('../src/objects/modelStore.js');
  const { saveCoatToEntry } = await import('../src/rig/groomPanel.js');
  const store = new ModelStore();
  const E = JSON.parse(readFileSync(new URL('../public/library/objects/creatures/animals/tiger/entry.json', import.meta.url), 'utf8'));
  await store.save(E, { register: false });
  const was = BUILTIN['leopard/leopard'].groom;
  const g = normalizeGroom({ regions: { trunk: { pattern: 'spots', patCol: '#111111', root: '#d0a050' } } }, 'animal');
  const saved = [];
  const id = await saveCoatToEntry('leopard', 'leopard', g, { store, save: async (S, i) => saved.push([i, await S.get(i)]) });
  assert.equal(id, 'creatures/animals/tiger');
  assert.equal(saved.length, 1, 'one object save');
  const W = saved[0][1];
  assert.equal(W.coats.leopard.species, 'leopard');
  assert.equal(W.coats.leopard.groom.regions.trunk.root, '#d0a050');
  assert.deepEqual(W.coats.tiger, E.coats.tiger, 'its other coats as they were');
  assert.equal(speciesPreset('leopard', 'leopard', memory()).groom.regions.trunk.root, '#d0a050', 'the project’s preset as saved');
  await assert.rejects(() => saveCoatToEntry('leopard', 'leopard', g, {}), /library/);
  assert.equal(await saveCoatToEntry('dragon', 'x', g, { store }), null, 'no creature entry has its coats');
  // (put back for the tests after)
  setProjectPreset('leopard', 'leopard', was);
});

test('kept for a species and coat: drawn for its animals; forgotten', () => {
  const S = memory();
  reloadGroomPresets();
  assert.equal(groomPresetOf('cat', 'ginger', S), null, 'none kept: the coat of code');
  const g = normalizeGroom({ regions: { trunk: { pattern: 'stripes', patCol: '#202020', root: '#c08040' } } }, 'animal');
  keepGroomPreset('cat', 'ginger', g, S);
  assert.deepEqual(groomPresetOf('cat', 'ginger', S), g);
  assert.equal(groomPresetOf('cat', 'auto', S), SPECIES.cat.coats[0] === 'ginger' ? g : null, 'auto: the species first coat');
  assert.equal(speciesPreset('cat', 'ginger', S).kept, true);
  // read again from storage (another page)
  reloadGroomPresets();
  assert.deepEqual(groomPresetOf('cat', 'ginger', S), g, 'kept in storage');
  assert.ok(JSON.parse(S.getItem(GROOM_PRESETS_KEY)).presets['cat/ginger']);
  assert.equal(keptGroomPresets(S).length, 1);
  assert.ok(forgetGroomPreset('cat', 'ginger', S));
  assert.equal(groomPresetOf('cat', 'ginger', S), null);
  assert.throws(() => keepGroomPreset('unicorn', 'x', g, S));
  reloadGroomPresets();
});

test('the renderer draws a kept preset on every animal of that species without a groom of its own', async () => {
  const S = memory();
  globalThis.localStorage = S;
  reloadGroomPresets();
  const { AnimalRenderer } = await import('../src/render/animals.js');
  const root = new THREE.Scene();
  const AR = new AnimalRenderer(root);
  const own = normalizeGroom({ regions: { trunk: { pattern: 'spots', patCol: '#101010' } } }, 'animal');
  const animals = [
    { p: [0, 0, 0], species: 'cat', coat: 'ginger', size: 1 },
    { p: [2, 0, 0], species: 'cat', coat: 'ginger', size: 1, groom: own },
  ];
  const eye = new THREE.Vector3(1, 1, 3);
  AR.update({ animals }, 0, 0.016, eye);
  const fur = (a) => AR.figs.get(a).shells[0].material.userData.furU.uMarkKind.value;
  const before = fur(animals[0]);
  // kept: stripes for the ginger cats; the one with its own groom keeps its spots
  keepGroomPreset('cat', 'ginger', normalizeGroom({ regions: { trunk: { pattern: 'stripes', patCol: '#202020' } } }, 'animal'), S);
  const t0 = performance.now();
  AR.update({ animals }, 0.1, 0.016, eye);
  const ms = performance.now() - t0;
  assert.equal(fur(animals[0]), 1, 'stripes from the kept preset');
  assert.notEqual(fur(animals[1]), 1, 'its own groom first');
  // forgotten: back to the coat of code
  forgetGroomPreset('cat', 'ginger', S);
  AR.update({ animals }, 0.2, 0.016, eye);
  assert.equal(fur(animals[0]), before);
  // each frame after: no re-groom (the same object compared)
  const F = AR.figs.get(animals[0]);
  const g0 = F.groomed;
  AR.update({ animals }, 0.3, 0.016, eye);
  assert.equal(F.groomed, g0);
  assert.ok(ms < 2000, `re-groomed in ${ms.toFixed(0)} ms`);
  delete globalThis.localStorage;
  reloadGroomPresets();
});

test('Groom on an animal: Use the preset, brush, Save as species preset, Forget', async () => {
  const S = memory();
  globalThis.localStorage = S;
  reloadGroomPresets();
  const { openCreatureGroom } = await import('../src/rig/groomPanel.js');
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 100);
  const controls = { target: new THREE.Vector3(0, 0, 0), enabled: true, update() {} };
  const canvas = doc.createElement('canvas');
  const A = { name: 'Tom', kind: 'animal', animal: { species: 'cat', coat: 'ginger', size: 1, groom: null } };
  const saved = [], toEntry = [];
  const saveCoat = async (sp, coat, g) => (toEntry.push([sp, coat, g]), 'creatures/animals/cat');
  const G = await openCreatureGroom({ renderer: { domElement: canvas }, camera, controls, scene, A, setGroom: (g) => saved.push(g), saveCoat });
  const box = doc.createElement('div');
  G.draw(box);
  const q = (id) => box.querySelector(`[data-id="${id}"]`);
  assert.ok(q('groomPresetUse') && q('groomPresetKeep'), 'the preset’s buttons');
  assert.equal(q('groomPresetForget'), null, 'nothing kept yet');
  q('groomPresetUse').click();
  const P = BUILTIN['cat/ginger'];
  assert.equal(saved.at(-1).regions.trunk.root, P.groom.regions.trunk.root, 'its coat in the regions, saved with the agent');
  q('groomPresetKeep').click();
  assert.equal(groomPresetOf('cat', 'ginger', S).regions.trunk.root, P.groom.regions.trunk.root, 'kept for the species');
  assert.deepEqual(toEntry.map(([sp, c]) => `${sp}/${c}`), ['cat/ginger'], 'and written into the cat’s entry (an object save)');
  assert.equal(toEntry[0][2].regions.trunk.root, P.groom.regions.trunk.root);
  assert.ok(q('groomPresetForget'));
  q('groomPresetForget').click();
  assert.equal(groomPresetOf('cat', 'ginger', S), null);
  G.close();
  delete globalThis.localStorage;
  reloadGroomPresets();
});
