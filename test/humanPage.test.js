import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as THREE from 'three';
import { HUMAN_HEADS, HUMAN_HEAD_MENU, humanHeadId, humanHead, humanHeadOf, headLooks } from '../src/ui/humanHeads.js';
import { headPreset } from '../src/objects/headPreset.js';
import { sexBody } from '../src/sim/bodyDesign.js';
import { HEAD_CLOTH } from '../src/sim/headCloth.js';
import { ANIMAL_HEAD_IDS, animalHeadId, animalHead, registerAnimalHead } from '../src/objects/animalHead.js';
import { DOG_HEAD, dogHeadSpec, dogHeadPrims, buildDogHead } from '../src/models/dogHead.js';

// WP-HUMANPAGE (FEAT-354; the user, 2026-12-30): "Rename faces.html to human.html and allow choosing a male or female head,
// besides dogs head and current one size fits all head so we can see and test it", and "use a dog head object, library we
// can use. Even when low poly this allows us later to update it".

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const OBJ = new URL('public/library/objects/', ROOT);
const DOG_ID = 'anatomy/animal-heads/dog';

test('human.html: the lab under its new name, its Head select in the top bar and the query documented', () => {
  const html = read('human.html');
  assert.match(html, /<title>Human lab<\/title>/);
  assert.match(html, /import \{ humanHeadOf, humanHead, headLooks, HUMAN_HEAD_MENU \} from '\.\/src\/ui\/humanHeads\.js'/);
  assert.match(html, /headSel\.dataset\.id = 'humanHead'/);
  assert.match(html, /bar\.prepend\(labelled\('head', \[headSel, headOut\]\)\)/); // (WP-HUMANLABUX: labelled "Head:")
  assert.match(html, /lab\.humanHead = async/);
  assert.match(html, /&head=generic\|male\|female\|dog/);
  // (the cloth's own human/dog select no longer shown: the Head select chooses)
  assert.match(html, /headCloth\.headSelect\?\.remove\(\)/);
  assert.ok(!/faces\.html[?'"]/.test(html), 'no link to the old name left in the page');
});

test('faces.html forwards to human.html with its query and hash (old links, bookmarks, notes)', () => {
  const html = read('faces.html');
  assert.match(html, /location\.replace\('\.\/human\.html' \+ location\.search \+ location\.hash\)/);
  assert.ok(!/type="module"/.test(html), 'no lab of its own');
  assert.ok(html.length < 2000, 'tiny');
});

test('the choices: generic (the default), male, female, dog in the menu; the old &head=ict, &head=sculpted and &clothHead=dog', () => {
  assert.deepEqual(HUMAN_HEAD_MENU.map((o) => o.id), ['generic', 'male', 'female', 'dog']);
  for (const o of HUMAN_HEAD_MENU) assert.ok(o.label, o.id);
  const of = (s) => humanHeadOf(new URLSearchParams(s));
  assert.equal(of('').id, 'generic');
  assert.equal(HUMAN_HEADS.default, 'generic');
  assert.equal(of('head=ict').id, 'generic', 'the ICT head: the one size fits all one');
  // (WP-NOSCULPTHEAD: the old sculpted head removed; an old link's &head=sculpted gets the default, the ICT head)
  assert.equal(of('head=sculpted').id, 'generic');
  assert.equal(of('head=sculpted').model, 'ict');
  assert.ok(Object.values(HUMAN_HEADS.heads).every((H) => H.model === 'ict'), 'every choice the ICT head');
  assert.equal(of('clothHead=dog').id, 'dog');
  assert.equal(of('head=Female').id, 'female');
  assert.equal(of('head=nonsense').id, 'generic');
  assert.equal(humanHeadId('nonsense'), null);
  for (const id of ['generic', 'male', 'female', 'dog']) assert.equal(of(`head=${id}`).id, id);
});

test('each choice builds: generic his own looks, male and female their body and head preset, the dog its object\'s head', () => {
  const base = { person: false, hair: 'short', skin: 'light', face: { iris: '#5a3a1e' } };
  // generic: nothing of his changed, no body given
  const G = humanHead('generic');
  assert.deepEqual(headLooks(base, G), base);
  assert.equal(G.body, undefined);
  assert.equal(G.model, 'ict');
  // male, female: the sex's body (a woman's preset for her), the head preset read (32 identity numbers), the sex, her hair
  for (const [id, woman] of [['male', false], ['female', true]]) {
    const H = humanHead(id);
    const B = sexBody(H.body);
    assert.equal(B.preset === 'woman', woman, `${id}: the body's preset`);
    const P = headPreset(H.face);
    assert.ok(P && P.c.length === 32 && P.c.every(Number.isFinite), `${id}: its head preset ${H.face}`);
    assert.equal(P.woman, woman);
    const L = headLooks(base, H);
    assert.equal(L.face.head, H.face);
    assert.equal(L.face.iris, base.face.iris, 'his other face looks kept');
    assert.equal(L.sex, woman ? 'woman' : 'man');
    assert.equal(headLooks(base, H, { keepHair: true }).hair, 'short', 'the query\'s hair kept');
  }
  assert.equal(headLooks(base, humanHead('female')).hair, HUMAN_HEADS.heads.female.hair);
  // dog: the cloth's dog preset, built from its library object
  const Dc = humanHead('dog');
  assert.equal(Dc.cloth, 'dog');
  assert.ok(HEAD_CLOTH.presets[Dc.cloth]);
  const D = buildDogHead(dogHeadSpec());
  assert.ok(D.sculpt.vertices > 1000, `${D.sculpt.vertices} vertices`);
  assert.equal(D.id, DOG_ID);
  assert.equal(D.group.userData.object, DOG_ID);
});

test('the dog\'s head comes from its library object (anatomy/animal-heads/dog); the rules keep the cloth\'s behaviour', () => {
  // the object: its entry, listed in the index, its folder named in the layout
  assert.deepEqual(ANIMAL_HEAD_IDS, [DOG_ID]);
  assert.equal(animalHeadId('dog'), DOG_ID);
  const E = JSON.parse(readFileSync(new URL(`${DOG_ID}/entry.json`, OBJ), 'utf8'));
  assert.equal(E.id, DOG_ID);
  assert.equal(E.design?.from, 'animalHead');
  assert.equal(E.animalHead.cloth, 'dog');
  assert.ok(E.animalHead.sculpt.prims.length >= 10, 'its masses');
  const I = JSON.parse(readFileSync(new URL('index.json', OBJ), 'utf8'));
  assert.ok(I.items.some((it) => it.id === DOG_ID), 'in the index');
  const LAY = JSON.parse(read('public/library/layout.json'));
  assert.ok(LAY.folders['anatomy/animal-heads'], 'its folder named');
  // the rules: the cloth's numbers, the object named, no mesh of their own
  assert.equal(DOG_HEAD.object, DOG_ID);
  for (const k of ['prims', 'colours', 'sculptCell', 'shells', 'size']) assert.equal(DOG_HEAD[k], undefined, `rules presets.dog.${k}: the object's now`);
  for (const k of ['cell', 'radius', 'sigma', 'base', 'regions', 'pins', 'shake', 'pivot', 'at']) assert.ok(DOG_HEAD[k] != null, `rules presets.dog.${k} kept`);
  // the spec: the object's mesh over the rules' cloth
  const H = animalHead(DOG_ID);
  assert.equal(H.model, null, 'shipped as masses');
  const S = dogHeadSpec(H);
  assert.deepEqual(S.prims, E.animalHead.sculpt.prims);
  assert.deepEqual(S.regions, DOG_HEAD.regions);
  assert.ok(dogHeadPrims(S).length > S.prims.length, 'mirrors laid out');
});

test('a better model replaces it without code: another entry\'s masses, or its model file\'s mesh, and its own cloth regions', () => {
  const E = JSON.parse(readFileSync(new URL(`${DOG_ID}/entry.json`, OBJ), 'utf8'));
  // (bigger masses: the head built from the entry, not from code)
  const big = { ...E, id: 'anatomy/animal-heads/test-big-dog', animalHead: { ...E.animalHead, sculpt: { ...E.animalHead.sculpt, size: 1.25 } } };
  registerAnimalHead(big);
  const A = buildDogHead(dogHeadSpec()), B = buildDogHead(dogHeadSpec(animalHead(big.id)));
  const span = (M) => {
    let lo = Infinity, hi = -Infinity;
    for (let v = 0; v < M.vertices; v++) (lo = Math.min(lo, M.position[v * 3 + 2])), (hi = Math.max(hi, M.position[v * 3 + 2]));
    return hi - lo;
  };
  assert.ok(span(B.sculpt) > 1.15 * span(A.sculpt), 'the entry\'s size used');
  // (a model file named: its url in the object's folder; its mesh (here a ball standing in for the read .glb) drawn and
  // its skin cloth, the fur where it has no _FUR the entry's; clothOver its own regions)
  const regions = [{ name: 'all', c: [0, 0, 0], r: [0.2, 0.2, 0.2], loose: 0.9 }];
  const glb = { ...E, id: 'anatomy/animal-heads/test-glb-dog', files: [{ name: 'head.glb' }], animalHead: { v: 1, cloth: 'dog', model: 'head.glb', fur: 0.004, bare: 0, clothOver: { regions } } };
  registerAnimalHead(glb);
  const H = animalHead(glb.id);
  assert.match(H.model, /anatomy\/animal-heads\/test-glb-dog\/head\.glb$/);
  assert.equal(H.sculpt, null);
  const spec = { ...dogHeadSpec(H), geometry: new THREE.SphereGeometry(0.1, 24, 16) };
  assert.deepEqual(spec.regions, regions);
  const D = buildDogHead(spec);
  assert.equal(D.sculpt.vertices, spec.geometry.getAttribute('position').count);
  assert.ok(D.sculpt.fur.every((f) => Math.abs(f - 0.004) < 1e-6), 'the entry\'s fur');
  assert.ok(D.skin.C.n > 20, `the skin's nodes: ${D.skin.C.n}`);
  D.shake();
  let m = 0;
  for (let f = 0; f < 40; f++) m = Math.max(m, D.update(1 / 60));
  assert.ok(m > 0, 'its loose skin thrown by a shake');
  assert.ok(!existsSync(new URL('anatomy/animal-heads/test-glb-dog/', OBJ)));
});
