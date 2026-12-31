// WP-RIGCLOSEUP (round 432, FEAT-470; the lead's shots after WP-ANIMALEYES): ?mode=rig&pick=sp:horse&closeUp=animalHead had
// opened the whole horse on its rig file's workbench item (a machine's kind: no close-up row), and ?pick=cr:gorilla's close-up
// had the hit-zone boxes, the joints and the bounds box over its face. The URL logic, read without a page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rigAskedByUrl, closeUpRouteOf, rigItemStandInKind, rigPickTarget } from '../src/rig/rigItems.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('?pick= is what the page asks for (the editor puts nothing over it); none: null', () => {
  assert.equal(rigAskedByUrl('?mode=rig&pick=sp:horse&closeUp=animalHead'), 'sp:horse');
  assert.equal(rigAskedByUrl('?mode=rig&pick=dog:shepherd&closeUp=animalHead'), 'dog:shepherd');
  assert.equal(rigAskedByUrl('?mode=rig&pick=cr:gorilla&closeUp=animalHead'), 'cr:gorilla');
  assert.equal(rigAskedByUrl('?mode=rig&obj=helicopter'), 'helicopter');
  assert.equal(rigAskedByUrl('?mode=rig&tab=heli'), 'helicopter');
  assert.equal(rigAskedByUrl('?mode=rig&dragon=1'), 'dragon');
  assert.equal(rigAskedByUrl('?mode=rig&closeUp=face'), null);
  assert.equal(rigAskedByUrl(''), null);
});

test('the close-up route by the pick: a breed and a species the workbench\'s, a creature the stage\'s, else a person\'s', () => {
  for (const p of ['sp:horse', 'sp:tiger', 'sp:deer', 'sp:cattle', 'sp:goat', 'sp:sheep', 'sp:fox', 'sp:boar', 'sp:elephant', 'sp:eagle', 'dog:shepherd']) assert.equal(closeUpRouteOf(p), 'beast', p);
  assert.equal(closeUpRouteOf('cr:gorilla'), 'creature');
  assert.equal(closeUpRouteOf(null), 'person');
  assert.equal(closeUpRouteOf('rig:volcano'), 'person');
});

test('a breed\'s or a species\' own rig item: its workbench an animal\'s kind (its close-up row), a creature\'s not', () => {
  // (sp:horse and dog:shepherd pin the workbench on their rig file's item; the other species have none: the animal item)
  assert.equal(rigPickTarget('sp:horse').bench, 'horse');
  assert.equal(rigPickTarget('dog:shepherd').bench, 'dog');
  assert.equal(rigPickTarget('cr:gorilla').bench, 'ape');
  assert.equal(rigPickTarget('sp:tiger').bench, undefined);
  assert.equal(rigItemStandInKind('horse'), 'animal');
  assert.equal(rigItemStandInKind('dog'), 'dog');
  assert.equal(rigItemStandInKind('ape'), null, 'a creature: framed by the stage');
  assert.equal(rigItemStandInKind('volcano'), null);
});

test('the stage and the editor use them; a close-up hides the outlines and the strip; Damage on click brings them back', () => {
  const st = read('src/rig/stage.js');
  assert.match(st, /const kindOfItem = \(id\) => rigItemStandInKind\(id\) \?\? /, 'the horse\'s item an animal\'s');
  assert.match(st, /const route = closeUpRouteOf\(qs\.get\('pick'\)\);/);
  assert.match(st, /\(creatureClose = standIn\.figure\), closeQuietNow\(\);/, 'a creature\'s close-up: its outlines hidden');
  assert.match(st, /return !fireMode && !P\?\.outlinesOn && !outlinesBackFor\(P\?\.section\)/);
  assert.match(st, /root\.classList\.add\('closeUpOn'\)/);
  assert.match(st, /root\.classList\.remove\('closeUpOn'\)/);
  assert.match(st, /\.rigst\.ed\.standin\.closeUpOn \.rig-strip\{display:none\}/);
  assert.match(read('src/editor/editor.js'), /return rigAskedByUrl\(location\.search\);/);
});
