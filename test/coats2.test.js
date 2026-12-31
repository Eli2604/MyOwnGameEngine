// WP-COATS2 (FEAT-275): (1) the coats' colours (library/models/animal.json COATS, what the coat shaders draw with) in the creatures'
// 📦 library entries beside their coats (coats.<coat>.colours), read through src/files/coatColours.js, the same colours as
// the code had (test/fixtures/animalCoats.before.json: COATS as it was before the move); a rules file's only where no
// entry has a coat's (the goats' breeds, the magpie, the mallard, the cock); kept by an entry's save. (2) The 📦 Objects
// stage's coat preview drawn with the groom's own fur by the world's renderers (objects/coatPreview.js), not a tint.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COATS, SPECIES } from '../src/files/creatures.js';
import { BREEDS } from '../src/files/creatures.js';
import { ENTRY_COAT_COLOURS, COAT_COLOUR_ENTRIES, coatColoursOf } from '../src/files/coatColours.js';
import { isCoatColours, entryWithCoat } from '../src/files/creatureCoats.js';
import { normalizeCoats } from '../src/objects/modelLibrary.js';
import { coatPreviewMember, coatPreview } from '../src/objects/coatPreview.js';
import GOAT from '../src/files/rules/goat.json' with { type: 'json' };
import BIRDS from '../src/files/rules/birds.json' with { type: 'json' };

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const BEFORE = JSON.parse(read('test/fixtures/animalCoats.before.json'));
const entry = (id) => JSON.parse(read(`public/library/objects/${id}/entry.json`));
const creatureEntries = () => {
  const out = [];
  (function walk(d) {
    for (const f of fs.readdirSync(path.join(ROOT, d))) {
      const p = `${d}/${f}`;
      if (fs.statSync(path.join(ROOT, p)).isDirectory()) walk(p);
      else if (f === 'entry.json') out.push(JSON.parse(read(p)));
    }
  })('public/library/objects/creatures');
  return out;
};

test('the coats\u2019 colours are the same as the code had: every coat, every colour (no look change)', () => {
  // (the coats added since: the Falklands' penguin and upland goose, WP-FALKLANDS2: creatures/birds/penguin, goose)
  const ADDED = ['gentoo', 'uplandGoose', 'uplandGander'];
  assert.deepEqual(Object.keys(COATS).filter((k) => !ADDED.includes(k)).sort(), Object.keys(BEFORE).sort(), 'the same coats');
  for (const k of ADDED) assert.ok(COATS[k], k);
  for (const [k, c] of Object.entries(BEFORE)) assert.deepEqual(COATS[k], c, k);
});

test('the colours read from the creatures\u2019 entries; a rules file\u2019s only where no entry has a coat\u2019s', () => {
  const fallback = new Set([...Object.keys(GOAT.coats).filter((k) => k !== 'about'), ...Object.keys(BIRDS.coats)]);
  for (const k of Object.keys(COATS)) {
    if (ENTRY_COAT_COLOURS[k]) assert.equal(COATS[k], ENTRY_COAT_COLOURS[k], `${k}: its entry's`);
    else assert.ok(fallback.has(k), `${k}: no entry has its colours, and no rules file either`);
  }
  for (const k of fallback) assert.equal(ENTRY_COAT_COLOURS[k], undefined, `${k}: in a rules file and an entry both (one place only)`);
  // (the cock's: the chickens' entry has the hen's coat only)
  assert.deepEqual(COATS.rooster, BEFORE.rooster);
  assert.ok(Object.keys(ENTRY_COAT_COLOURS).length >= 40, `the coats in the entries: ${Object.keys(ENTRY_COAT_COLOURS).length}`);
  // the tiger's entry holds the leopard's (a coat of another species on it)
  assert.deepEqual(entry('creatures/animals/tiger').coats.leopard.colours, BEFORE.leopard);
  assert.deepEqual(entry('creatures/animals/cat').coats.ginger.colours, BEFORE.ginger);
});

test('every creature entry whose coats carry colours is read (src/files/coatColours.js imports it)', () => {
  const all = creatureEntries();
  const withColours = all.filter((E) => Object.values(E.coats ?? {}).some((c) => isCoatColours(c?.colours))).map((E) => E.id).sort();
  assert.deepEqual([...COAT_COLOUR_ENTRIES].sort(), withColours);
  assert.deepEqual(coatColoursOf(all), ENTRY_COAT_COLOURS, 'the same read from the entries on disk');
  for (const E of all) for (const [k, c] of Object.entries(E.coats ?? {})) if (c.colours) assert.ok(isCoatColours(c.colours), `${E.id} ${k}: colours with a base`);
});

test('no coat colours left in src/files/creatures.js (were models/animal.js\'s)', () => {
  const src = read('src/files/creatures.js');
  assert.doesNotMatch(src, /\bbase:\s*\[/, 'no coat literal');
  assert.doesNotMatch(src, /Object\.assign\(COATS/);
  assert.match(src, /ENTRY_COAT_COLOURS/);
  assert.match(read('src/files/coatColours.js'), /public\/library\/objects\/creatures/);
});

test('saving keeps the colours: an entry\u2019s coats normalized, a coat\u2019s groom saved into it', () => {
  const cat = entry('creatures/animals/cat');
  const N = normalizeCoats(cat.coats);
  assert.deepEqual(N.ginger.colours, BEFORE.ginger, 'normalizeEntry keeps them');
  assert.equal(normalizeCoats({ x: { label: 'x', colours: { base: 'red' }, groom: { regions: {} } } }).x.colours, undefined, 'not colours: dropped');
  const W = entryWithCoat(cat, 'cat', 'ginger', { v: 1, regions: { trunk: { len: 0.02 } } });
  assert.deepEqual(W.coats.ginger.colours, BEFORE.ginger, 'the Rig\u2019s Save as species preset keeps them');
  assert.equal(W.coats.ginger.groom.regions.trunk.len, 0.02);
  const crow = entry('creatures/birds/crow');
  const M = entryWithCoat(crow, 'magpie', 'magpie', { v: 1, regions: {} });
  assert.deepEqual(M.coats.magpie.featherTracts, crow.coats.magpie.featherTracts, 'a bird\u2019s own tracts kept too');
});

test('the coat preview: the member of the world\u2019s renderers wearing the coat', () => {
  const models = { SPECIES, BREEDS, APES: ['gorilla', 'chimpanzee'] };
  const tiger = entry('creatures/animals/tiger');
  assert.deepEqual(coatPreviewMember(tiger, 'leopard', models).member.species, 'leopard', 'a coat of another species: that species');
  const C = coatPreviewMember(entry('creatures/animals/cat'), 'ginger', models);
  assert.equal(C.kind, 'animals');
  assert.equal(C.member.coat, 'ginger');
  assert.equal(C.member.groom, undefined, 'its groom its species\u2019 coat\u2019s, as the world\u2019s animal without its own');
  assert.equal(coatPreviewMember(entry('creatures/animals/horse'), 'dappleGrey', models).kind, 'animals');
  assert.equal(coatPreviewMember(entry('creatures/birds/crow'), 'magpie', models).member.species, 'magpie');
  const D = coatPreviewMember(entry('creatures/animals/dog-shepherd'), 'husky', models);
  assert.deepEqual([D.kind, D.member.breed], ['dogs', 'husky']);
  assert.equal(coatPreviewMember(entry('creatures/animals/gorilla-silverback'), 'gorilla', models).kind, 'apes');
  assert.equal(coatPreviewMember(entry('creatures/animals/monkey-capuchin'), 'capuchin', models), null, 'no renderer: the tint stays');
  assert.equal(coatPreviewMember(entry('creatures/animals/cat'), 'nope', models), null);
});

test('the coat preview draws the animal in its coat with its fur (the world\u2019s renderer), and clears', async () => {
  const scene = new THREE.Scene();
  const P = coatPreview(scene);
  assert.equal(await P.show(entry('creatures/animals/cat'), 'ginger'), true);
  assert.equal(P.kind, 'animals');
  for (let k = 0; k < 3; k++) P.update(0.05, new THREE.Vector3(0.8, 0.4, 0.8));
  let shells = 0;
  P.group.traverse((o) => o.isMesh && (o.isInstancedMesh || o.geometry?.isInstancedBufferGeometry) && shells++);
  assert.ok(shells > 0, 'its fur\u2019s shells');
  assert.ok(P.box(), 'drawn: its bounds');
  assert.equal(await P.show(entry('creatures/animals/monkey-capuchin'), 'capuchin'), false, 'a coat no renderer draws');
  assert.equal(P.shown, false);
  assert.equal(P.box(), null, 'the animal taken off');
});

test('the 📦 Objects stage shows a coat with its fur, the mesh hidden; the tint only where no renderer draws it', () => {
  const st = read('src/objects/stage.js');
  assert.match(st, /coatPreview\(scene\)/);
  assert.match(st, /coatFur\.update\(dt, camera\.position\)/, 'its rung by the camera\u2019s distance');
  assert.match(st, /coatColors: key && !fur \? coatColors\(E, key\) : \{\}/, 'the tint a fallback');
  assert.match(st, /coatShown:/);
  const pn = read('src/objects/panel.js');
  assert.match(pn, /o\.onLook\?\.\(E, null\);\r?\n\s*o\.onCoat\?\.\(E, null\);/, 'another object opened: no coat shown');
});
