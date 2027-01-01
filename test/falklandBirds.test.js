// FEAT-475, WP-FALKLANDS2: the penguin and the goose in the library (creatures/birds/penguin, creatures/birds/goose: their
// coats and feather tracts; species of src/files/rules/birds.json, WP-SEABIRDS: each drawn on its own figure, test/seabirds.test.js),
// their gaits and behaviour from the birds' systems, cast on the Falklands' shore and pasture by the movie scene's rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SPECIES, COATS } from '../src/files/creatures.js';
import { GROUP_SPECIES } from '../src/ai/groups.js';
import { catalogOfEntries } from '../src/files/creatureCoats.js';
import { COAT_COLOUR_ENTRIES } from '../src/files/coatColours.js';
import { checkObjectFiles } from '../src/objects/fileCheck.js';

const ROOT = new URL('../', import.meta.url);
const json = (p) => JSON.parse(fs.readFileSync(new URL(p, ROOT), 'utf8'));
const IDS = ['creatures/birds/penguin', 'creatures/birds/goose'];

test('the species: sizes, gaits, senses; the penguin grounded and upright, the goose in pairs that fly', () => {
  const P = SPECIES.penguin, G = SPECIES.goose;
  assert.equal(P.kind, 'bird');
  assert.ok(P.grounded && P.noPerch && P.swims && P.flee === 'away', 'the penguin cannot fly: it runs, it swims, no perch');
  assert.ok(P.gaits.walk < SPECIES.gull.gaits.walk, 'a waddle');
  // (WP-SEABIRDS: no longer on the gull's figure nor wearing its face: each its own entry's figure and its own face rules)
  assert.ok(!P.figure && !P.face && !G.figure && !G.face, 'their own figures and faces');
  assert.equal(P.entry, 'creatures/birds/penguin');
  assert.equal(G.entry, 'creatures/birds/goose');
  assert.ok(!G.grounded && G.flee === 'fly' && G.fly > 10 && G.maleShare === 0.5 && G.maleCoat === 'uplandGander');
  assert.ok(G.span > SPECIES.mallard.span && G.kg > SPECIES.mallard.kg, 'bigger than a mallard');
  // (in the groups: a penguin flock stays on the ground; the geese go up)
  assert.equal(GROUP_SPECIES.penguin.flies, false);
  assert.equal(GROUP_SPECIES.goose.flies, true);
  assert.equal(GROUP_SPECIES.chicken.flies, false, 'grounded poultry too');
});

test('their entries: whole (WP-SEABIRDS: their figure, mesh and levels); their coats\' colours and feather tracts read from them', async () => {
  const read = (id, name) => {
    try {
      return new Uint8Array(fs.readFileSync(new URL(`public/library/objects/${id}/${name}`, ROOT)));
    } catch {
      return null;
    }
  };
  const index = json('public/library/objects/index.json');
  const entries = [];
  for (const id of IDS) {
    assert.ok(index.items.some((it) => it.id === id), `${id} in the index`);
    assert.deepEqual(await checkObjectFiles(read, id, index), [], id);
    const E = json(`public/library/objects/${id}/entry.json`);
    assert.equal(E.main, 'object.glb');
    assert.ok(E.files.some((f) => f.name === 'figure.glb'), `${id}: its figure beside it`);
    assert.equal(E.kind, 'creature');
    assert.ok(COAT_COLOUR_ENTRIES.includes(id), `${id}: its colours read (coatColours.js)`);
    entries.push(E);
  }
  const C = catalogOfEntries(entries);
  assert.deepEqual(C.species.penguin.coats, ['gentoo']);
  assert.deepEqual(C.species.goose.coats, ['uplandGoose', 'uplandGander']);
  assert.ok(C.tracts.penguin.back.count > 0 && C.tracts.goose.byCoat.uplandGander.back.colour);
  assert.ok(COATS.gentoo.belly[0] > 0.7 && COATS.gentoo.base[0] < 0.05, 'black above, white below');
  assert.ok(COATS.uplandGander.mane[0] > 0.8, 'the gander white-headed');
  for (const sp of ['penguin', 'goose']) for (const c of [...SPECIES[sp].coats, SPECIES[sp].maleCoat].filter(Boolean)) assert.ok(COATS[c], `${sp}: its coat ${c}`);
});

test('cast in the movie scene: penguins on the shore, geese by the pasture (subpolar)', () => {
  const R = json('src/files/rules/movieScene.json');
  const G = json('src/files/rules/movieScene.groups.json');
  const sub = R.groups.animals.subpolar;
  assert.ok(sub.some((c) => c.group === 'movie-penguins' && c.at === 'shore'));
  assert.ok(sub.some((c) => c.group === 'movie-geese' && c.at === 'pasture'));
  assert.equal(G.groups.find((g) => g.id === 'movie-penguins').members[0].species, 'penguin');
  assert.equal(G.groups.find((g) => g.id === 'movie-geese').members[0].species, 'goose');
});
