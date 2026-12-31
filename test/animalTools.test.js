// WP-ANIMALTOOLS (round 393, FEAT-466; the user's rule "animals use the same tools and brushes as people", the triage of
// 2026-12-30): an animal's close-ups by region in the Rig (814), hooves on cattle, sheep, goats and boars (852), the nose
// leather on the cats, big cats and small animals (832), and human.html's dog's colours one for its two models (807).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import {
  CLOSE_UP, CLOSE_UP_IDS, CREATURE_CLOSE_UP, CREATURE_CLOSE_UP_REGIONS, closeUpOffered, closeUpRegion, closeUpRegions, closeUpLayoutOf,
  nameClass, regionShowsName, keyRegions, closeUpCss, filterNames, creatureCloseUpPoints, closeUpOpts, closeUpOutlines,
} from '../src/rig/closeUp.js';
import { rigLayoutOf, OWN_SECTIONS } from '../src/rig/rigWorkbench.js';
import CREATURE_DIGITS from '../src/files/rules/creatureDigits.json' with { type: 'json' };
import FUR from '../src/files/rules/fur.json' with { type: 'json' };

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const byAttr = (root, k, v) => root.querySelectorAll('*').find((n) => n.getAttribute(k) === v) ?? null;
const allAttr = (root, k) => root.querySelectorAll('*').filter((n) => n.getAttribute(k) != null);
const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};

/* ---------------- 814: an animal's close-ups ---------------- */

test('814 the rules: an animal has its own regions (head, body, front and hind paws), each framed at bones by name, × its size', () => {
  assert.ok(closeUpOffered(rigLayoutOf('dog').id) && closeUpOffered(rigLayoutOf('animal').id), 'a dog, an animal');
  for (const k of ['car', 'dragon', 'plant', 'parts']) assert.equal(closeUpOffered(rigLayoutOf(k).id), false, k);
  assert.equal(closeUpLayoutOf('animal'), 'animal');
  assert.equal(closeUpLayoutOf('person'), 'person');
  const ids = closeUpRegions('animal').map((r) => r.id);
  assert.deepEqual(ids, ['all', 'animalHead', 'animalBody', 'forePaws', 'hindPaws']);
  assert.deepEqual(closeUpRegions('person').map((r) => r.id), CLOSE_UP_IDS, 'the person’s unchanged');
  for (const R of CREATURE_CLOSE_UP_REGIONS) {
    assert.equal(R.layout, 'animal');
    if (R.id === 'all') continue;
    assert.ok(!CLOSE_UP_IDS.includes(R.id), `${R.id}: an id of its own (the CSS and the stage tell them apart)`);
    assert.ok(R.at?.length && R.half > 0 && R.halfW > 0 && R.perSize, `${R.id}: where and how much, × its size`);
    assert.ok(R.classes?.length, `${R.id}: its classes`);
    assert.ok(CLOSE_UP.outlines.hideIn.includes(R.id), `${R.id}: the outlines hidden in it`);
    assert.equal(closeUpOutlines(R.id), false);
  }
  // (a person's region asked for an animal: its alias; found by id with no layout too)
  assert.equal(closeUpRegion('head', 'animal').id, 'animalHead');
  assert.equal(closeUpRegion('feet', 'animal').id, 'hindPaws');
  assert.equal(closeUpRegion('hands', 'animal').id, 'forePaws');
  assert.equal(closeUpRegion('forePaws').id, 'forePaws');
  assert.equal(closeUpRegion('forePaws', 'person').id, 'all', 'not a person’s');
  assert.equal(closeUpRegion('face').id, 'face', 'the person’s first');
  for (const v of Object.values(CREATURE_CLOSE_UP.aliases)) assert.ok(CREATURE_CLOSE_UP_REGIONS.some((r) => r.id === v), v);
});

test('814 its names sorted by its own classes: the head’s, the paws’, the rest the body’s; a person’s as before', () => {
  const want = { head: 'head', ear0: 'head', earL: 'head', neck2: 'head', jaw: 'face', tongue: 'face', 'look.yaw': 'face', LFlow: 'paws', RH3: 'paws', LFpaw: 'paws', toe2LF: 'paws', dewclawRF: 'paws', LF3pastern: 'paws', strideWalk: 'paws', body: 'body', hips: 'body', tail0: 'body' };
  for (const [n, c] of Object.entries(want)) assert.equal(nameClass(n, 'animal'), c, n);
  assert.equal(nameClass('handR'), 'hands', 'the person’s classes unchanged');
  assert.ok(regionShowsName('forePaws', 'LHlow') && regionShowsName('hindPaws', 'toe3RH'));
  assert.ok(!regionShowsName('animalHead', 'LF2'));
  assert.ok(regionShowsName('animalHead', 'jaw') && regionShowsName('animalHead', 'ear1'));
  assert.ok(regionShowsName('animalBody', 'tail2'));
  installFakeDom();
  const root = document.createElement('div');
  const row = (a, v) => {
    const d = document.createElement('div');
    d.setAttribute(a, v);
    root.append(d);
    return d;
  };
  const leg = row('data-bone', 'LFlow'), head = row('data-bone', 'head'), toe = row('data-detail', 'toe:toe2LF');
  assert.equal(filterNames(root, 'forePaws'), 1);
  assert.equal(leg.style.display, undefined);
  assert.equal(toe.style.display, undefined);
  assert.equal(head.style.display, 'none');
});

test('814 its Looks’ and Gear’s parts by its own keys; the CSS hides by them in its regions only', () => {
  assert.deepEqual(keyRegions('kit:animalTack', 'animal'), ['animalHead', 'animalBody']);
  assert.equal(keyRegions('kit:animalTack'), null, 'not a person’s key');
  assert.deepEqual(keyRegions('kit:feet'), ['feet'], 'the person’s unchanged');
  for (const [k, rs] of Object.entries(CREATURE_CLOSE_UP.keys)) for (const r of rs) assert.ok(CREATURE_CLOSE_UP_REGIONS.some((R) => R.id === r && r !== 'all'), `${k}: ${r}`);
  const css = closeUpCss('.X');
  assert.match(css, /\.X\[data-closeup-region="forePaws"\] \[data-kit-group="animalBags"\]/, 'its bags hidden at its paws');
  assert.doesNotMatch(css, /\.X\[data-closeup-region="animalBody"\] \[data-kit-group="animalBags"\]/, 'not in its body');
  assert.doesNotMatch(css, /\.X\[data-closeup-region="animalHead"\] \[data-kit-group="feet"\]/, 'a person’s keys not in its regions');
  assert.match(css, /\.X\[data-closeup-region="face"\] \[data-kit-group="feet"\]/, 'the person’s CSS as before');
});

test('814 creatureCloseUpPoints: its bones by name, the paws let down toward the ground; closeUpOpts × its size', () => {
  const R = CREATURE_CLOSE_UP_REGIONS.find((r) => r.id === 'forePaws');
  // (a part-built dog: LFlow, RFlow at the knee; a skinned horse: LF3, RF3 at the fetlock)
  const dog = { LFlow: [0.09, 0.24, 0.27], RFlow: [-0.09, 0.24, 0.27], head: [0, 0.75, 0.52], LHlow: [0.09, 0.25, -0.3] };
  const P = creatureCloseUpPoints(dog, R, 0);
  assert.equal(P.length, 2, 'the front legs only');
  for (const p of P) assert.ok(Math.abs(p[1] - 0.24 * (1 - R.drop)) < 1e-9, 'let down toward the ground');
  const horse = { LF3: [0.15, 0.14, 0.69], RF3: [-0.15, 0.14, 0.69], LH3: [0.16, 0.14, -0.74] };
  assert.equal(creatureCloseUpPoints(horse, R, 0).length, 2);
  assert.deepEqual(creatureCloseUpPoints({}, R, 0), [], 'none of its names: nothing to frame');
  const H = CREATURE_CLOSE_UP_REGIONS.find((r) => r.id === 'animalHead');
  assert.deepEqual(creatureCloseUpPoints(dog, H, 0), [[0, 0.75, 0.52]], 'the head not let down');
  const small = closeUpOpts(H, 0.25), big = closeUpOpts(H, 1.6);
  assert.ok(Math.abs(big.half / small.half - 1.6 / 0.25) < 1e-9, 'a horse’s head framed as a cat’s, × its size');
  assert.equal(closeUpOpts(CLOSE_UP.regions.find((r) => r.id === 'face'), 5).half, CLOSE_UP.regions.find((r) => r.id === 'face').half, 'a person’s not scaled');
});

test('814 the panel: a dog’s close-up row has its own regions; a person’s region asked for is its alias; the stage frames it', async () => {
  installFakeDom();
  const dock = document.createElement('div'), left = document.createElement('div'), subnav = document.createElement('div');
  document.body.append(dock, left, subnav);
  const close = [];
  const { mountRigWorkbenchPanel } = await import('../src/rig/rigWorkbenchPanel.js');
  const P = mountRigWorkbenchPanel({
    dock, left, subnav, storage: memStorage(), itemId: 'dog', kindOf: () => 'dog',
    extraSections: () => OWN_SECTIONS.filter((s) => ['agent', 'looks', 'gear'].includes(s.id)),
    ownPane: () => null,
    onCloseUp: (r) => (close.push(r), ''),
  });
  P.setItem('dog', 'dog');
  const row = byAttr(P.panel, 'data-id', 'wbCloseUp');
  assert.ok(row, 'the close-up row on a dog');
  assert.equal(row.getAttribute('data-closeup-layout'), 'animal');
  assert.deepEqual(allAttr(row, 'data-closeup-pick').map((n) => n.getAttribute('data-closeup-pick')), ['all', 'animalHead', 'animalBody', 'forePaws', 'hindPaws']);
  assert.equal(P.setCloseUp('head'), 'animalHead', 'the alias');
  assert.equal(close.at(-1), 'animalHead', 'the stage frames it');
  const body = byAttr(P.panel, 'data-id', 'wbCloseUpBody');
  assert.equal(body?.getAttribute('data-closeup-region'), 'animalHead');
  byAttr(P.panel, 'data-closeup-pick', 'hindPaws').click();
  assert.equal(P.closeUp, 'hindPaws');
  // (a person then: the animal's region left for Whole, the camera put back)
  P.setItem('human', 'human');
  assert.equal(P.closeUp, 'all');
  assert.equal(close.at(-1), 'all');
  // (the stage: an animal's region framed on its stand-in at its bones; ?closeUp= waits for it)
  const st = read('src/rig/stage.js');
  assert.match(st, /if \(R\.layout === 'animal'\) return frameCreatureCloseUp\(R\)/);
  // (WP-ANIMALFIX: the maths in rig/closeUp.js creatureCloseUpFrame: its points and its sizes × its shoulder height)
  assert.match(st, /creatureCloseUpFrame\(named, R, \{ ground, front: front\.toArray\(\), size: S\.tall \?\? 1/);
  // (WP-RIGCLOSEUP: the way by the pick, rig/rigItems.js closeUpRouteOf: dog: and sp: the workbench's)
  assert.match(st, /const beast = route === 'beast';/);
});

/* ---------------- 852: hooves on cattle, sheep, goats, boars ---------------- */

test('852 the hooves’ bones and skin on cattle, sheep, goats and boars as on the horse and deer', async () => {
  for (const sp of ['horse', 'deer', 'cattle', 'sheep', 'goat', 'boar']) assert.ok(CREATURE_DIGITS.hoof.species.includes(sp), sp);
  const { buildAnimal, animalFiguresReady, poseAnimal, poseAnimalDigits } = await import('../src/render/animals.js');
  await animalFiguresReady(['cattle', 'sheep', 'goat', 'boar']);
  for (const sp of ['cattle', 'sheep', 'goat', 'boar']) {
    const F = buildAnimal(sp, undefined, 1, {});
    assert.ok(F?.T?.hoof, `${sp}: its hooves’ bones`);
    assert.deepEqual(F.T.hoof.bones.map((b) => b.name).sort(), ['LF3coffin', 'LF3pastern', 'LH3coffin', 'LH3pastern', 'RF3coffin', 'RF3pastern', 'RH3coffin', 'RH3pastern']);
    assert.ok(F.T.hoof.skin.hide.moved > 50 && F.T.hoof.skin.plain.moved > 50, `${sp}: hide and hooves on them`);
    const W = F.T.hoof.skin.hide.skinWeight;
    for (let i = 0; i < W.length; i += 4) assert.ok(Math.abs(W[i] + W[i + 1] + W[i + 2] + W[i + 3] - 1) < 1e-4);
    // (up close the pastern folds back as the hoof lifts; far off as made)
    const pastern = F.skeleton.bones.find((b) => b.name === 'LF3pastern');
    let lifted = 0;
    for (let i = 0; i < 20; i++) {
      const a = { species: sp, anim: 'move', speed: 2, p: [0, 0, 0], gaitPh: i / 20 };
      poseAnimal(F, a, 0, 0);
      poseAnimalDigits(F, a, 3, 0);
      if (F.legF.LF > 0.5) lifted = Math.max(lifted, pastern.rotation.x);
    }
    assert.ok(lifted > 0.05, `${sp}: the pastern folds as the hoof lifts (${lifted})`);
  }
});

/* ---------------- 832: the nose leather on cats, big cats and small animals ---------------- */

test('832 the nose leather: cats, big cats and small animals by the dog’s code, each species’ numbers; the eyes, tongue untouched', async () => {
  const { noseLeather, noseRules, noseLeatherOn, findNose } = await import('../src/render/noseLeather.js');
  const { buildAnimal, animalFiguresReady } = await import('../src/render/animals.js');
  const dogs = await import('../src/render/dogs.js');
  assert.equal(dogs.noseLeather, noseLeather, 'the dog’s is the same code');
  assert.deepEqual(noseRules(), { scale: FUR.nose.scale, rough: FUR.nose.rough }, 'the dog’s numbers');
  assert.equal(noseLeatherOn('horse'), false, 'one not named keeps its plain nose');
  assert.equal(noseLeather({ eyes: [], root: new THREE.Group() }, 'cat'), null);
  const sps = ['cat', 'tiger', 'leopard', 'lion', 'squirrel', 'rabbit', 'mouse'];
  await animalFiguresReady(sps);
  for (const sp of sps) {
    assert.ok(FUR.nose.species[sp], `${sp}: its numbers in the rules`);
    const F = buildAnimal(sp, undefined, 1, {});
    assert.ok(F.nose?.isMesh, `${sp}: its nose found`);
    const src = F.nose.material.userData.matSrc;
    assert.equal(src?.kind, 'leather', sp);
    assert.equal(src.opts.scale, FUR.nose.species[sp].scale, sp);
    assert.equal(src.opts.rough, FUR.nose.species[sp].rough, sp);
    for (const e of [...(F.eyes ?? []), ...(F.pupils ?? [])]) assert.notEqual(e, F.nose, `${sp}: not an eye`);
    assert.notEqual(F.nose, F.tongue, `${sp}: not its tongue`);
    assert.ok(F.nose.material.userData.matSrc.opts.color != null, `${sp}: in its own colour`);
  }
  // (the front-most plain part of the head: not a glowing eye)
  const root = new THREE.Group(), head = new THREE.Group();
  root.add(head);
  const eye = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ emissive: 0x111111, emissiveIntensity: 0.2 }));
  eye.position.z = 0.5;
  const nose = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ color: 0x220000 }));
  nose.position.z = 0.3;
  const ear = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  ear.position.z = -0.1;
  head.add(eye, nose, ear);
  assert.equal(findNose({ root, head }), nose);
});

/* ---------------- 807: human.html's dog, one colour for its two models ---------------- */

test('807 dogLooks: one store; the whole dog’s coat() and eyes() set it, each follower told', async () => {
  const { dogLooks, labCreature, coatOf } = await import('../src/ui/humanLabCreature.js');
  const L = dogLooks();
  const seen = [];
  const off = L.on((x) => seen.push(x));
  assert.deepEqual(seen[0], { coat: null, eyes: null }, 'told at once');
  const C = labCreature({ scene: new THREE.Scene(), looks: L });
  assert.deepEqual(C.coat('#aa5500'), coatOf('#aa5500'));
  assert.equal(L.get().coat, '#aa5500', 'kept in the store');
  C.eyes('#336699');
  assert.deepEqual(seen.at(-1), { coat: '#aa5500', eyes: '#336699' });
  L.set({ coat: null });
  assert.equal(L.get().coat, null, 'as built again');
  off();
  L.set({ coat: '#000000' });
  assert.equal(seen.at(-1).coat, null, 'off: not told');
});

test('807 tintDogHead: its coat by 1 − bare and its eyes by the sculpt’s eye colour, under its groom; null as built', async () => {
  const { tintDogHead } = await import('../src/render/dogHead.js');
  const K = { coat: [0.5, 0.32, 0.16], mask: [0.07, 0.055, 0.045], nose: [0.012, 0.011, 0.011], eye: [0.11, 0.05, 0.02] };
  // (four vertices: the coat, the dark mask (coat too), the nose's leather (bare), an eye (bare))
  const built = [...K.coat, ...K.mask, ...K.nose, ...K.eye];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(built), 3));
  g.setAttribute('aHair', new THREE.BufferAttribute(Float32Array.from([0.01, 0, 0.01, 0, 0, 1, 0, 1]), 2));
  g.setAttribute('aKindG', new THREE.BufferAttribute(new Float32Array(16).fill(1), 4));
  const D = { mesh: new THREE.Mesh(g), sculpt: { vertices: 4, position: new Float32Array(12) }, rest: new Float32Array(12), colours: K, groom: null };
  const red = [1, 0, 0], blue = [0, 0, 1];
  const n = tintDogHead(D, { coat: red, eyes: blue });
  assert.equal(n, 3, 'the coat, the mask and the eye');
  const c = g.attributes.color.array;
  assert.ok(c[0] > 0.9 && c[1] < 1e-6 && c[2] < 1e-6, 'the coat red');
  assert.ok(c[3] > 0 && c[3] < c[0] * 0.5 && c[4] < 1e-6, 'the mask a darker red');
  assert.deepEqual([...c.slice(6, 9)].map((x) => +x.toFixed(4)), K.nose, 'the nose’s leather as built');
  assert.ok(c[11] > 0.9 && c[9] < 1e-6, 'the eye blue');
  tintDogHead(D, { coat: null, eyes: null });
  assert.deepEqual([...g.attributes.color.array].map((x) => +x.toFixed(4)), built.map((x) => +x.toFixed(4)), 'as built');
});

test('807 human.html and the head follow the one store', () => {
  const html = read('human.html');
  assert.match(html, /lab\.dogLooks = dogLooks\(\);[\s\S]*mountHeadCloth\(/, 'made before the head');
  assert.match(html, /labCreature\(\{ scene, looks: lab\.dogLooks \}\)/);
  const hc = read('src/ui/headClothLab.js');
  assert.match(hc, /lab\.dogLooks\?\.on\?\.\(\(L\) => \{\s*tintDogHead\(dog,/);
  const lim = read('docs/engine/known-limitations.md');
  assert.doesNotMatch(lim, /A colour set on one is not carried to the other/);
  assert.doesNotMatch(lim, /Close-ups are a\s+person's only/);
  assert.doesNotMatch(lim, /the cats', the big cats' and the small\s+animals' noses keep their plain material/);
});
