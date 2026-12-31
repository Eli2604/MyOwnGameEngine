// FEAT-334 (AAA roadmap A14): the furred creatures' coats on the card system, by rung. Every furred species has a
// coat in its creature's library entry (FEAT-275) whose length, density, colour and pattern vary by region, the bare
// ones (the elephant: FEAT-322) none to draw; near, guard-hair cards skinned to the body (render/coatCards.js), within
// the tier's budget; the far rung none (the coat baked into the body's colour).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { COAT_RULES, COAT_TIERS, coatTier, coatRung, cardsFor, pickCoatCards, regionOfBone, vertexRegion, furCardLayout, leanDir, regionFurred, hexLinear } from '../src/sim/coatCards.js';
import { groomBare, CREATURE_REGIONS, resolveGroom } from '../src/sim/groom.js';
import { loadSpeciesPresets, builtinGroomPresets, coatEntryId } from '../src/sim/groomPresets.js';
import { coatCardGeometry, coatCardMaterial, regionsByBone, buildBeastCards, buildMergedCards, setCoatCards, creatureRegions, CoatCardRung, MAX_COAT_CARDS, coatsRead } from '../src/render/coatCards.js';
import { buildAnimal, mergeCreature, AnimalRenderer } from '../src/render/animals.js';
import { buildDog } from '../src/render/dogs.js';
import { SPECIES, COATS } from '../src/files/creatures.js';
import { BREEDS } from '../src/files/creatures.js';
import { QUALITY_LEVELS } from '../src/render/quality.js';

await loadSpeciesPresets();
const P = builtinGroomPresets();
const entryOf = (sp) => JSON.parse(readFileSync(new URL(`../public/library/objects/${coatEntryId(sp)}/entry.json`, import.meta.url), 'utf8'));
// the furred species (library/models/animal.json, the dogs, the apes and monkeys) and the bare one
const FURRED = ['dog', 'deer', 'cattle', 'sheep', 'boar', 'fox', 'horse', 'cat', 'tiger', 'lion', 'leopard', 'squirrel', 'rabbit', 'mouse', 'gorilla', 'chimpanzee', 'macaque', 'capuchin', 'langur'];
const BARE = ['elephant'];
const bareBelow = COAT_RULES.card.minLen;

test('every furred species has a coat in its entry, varied by region; the bare ones none to draw', () => {
  assert.ok(coatsRead());
  for (const sp of FURRED) {
    const coats = Object.values(P).filter((p) => p.species === sp);
    assert.ok(coats.length > 0, `${sp}: a coat in its entry`);
    const E = entryOf(sp);
    assert.ok(E.coats && Object.keys(E.coats).length, `${sp}: entry ${coatEntryId(sp)} has its coats`);
    for (const c of coats) {
      const R = c.groom.regions;
      assert.deepEqual(Object.keys(R).sort(), [...CREATURE_REGIONS].sort(), `${sp}/${c.coat}: every region`);
      assert.equal(groomBare(c.groom, bareBelow), false, `${sp}/${c.coat}: furred`);
      // (its length and its colour not one over the whole body)
      assert.ok(new Set(Object.values(R).map((r) => r.len)).size > 1, `${sp}/${c.coat}: lengths by region`);
      assert.ok(new Set(Object.values(R).map((r) => r.root)).size > 1 || new Set(Object.values(R).map((r) => r.tip)).size > 1, `${sp}/${c.coat}: colours by region`);
    }
  }
  // the dogs: every breed a coat (library/models/dog.json BREEDS); the markings by region (a shepherd's saddle, a wolf's tips)
  for (const b of Object.keys(BREEDS)) assert.ok(P[`dog/${b}`], `dog/${b}`);
  assert.equal(P['dog/shepherd'].groom.regions.trunk.pattern, 'saddle');
  assert.equal(P['dog/wolf'].groom.regions.trunk.pattern, 'tipped');
  assert.equal(P['gorilla/gorilla'].groom.regions.muzzle.dens, 0, 'an ape\u2019s face bare');
  for (const sp of BARE) {
    const coats = Object.values(P).filter((p) => p.species === sp);
    assert.ok(coats.length, sp);
    for (const c of coats) {
      assert.equal(groomBare(c.groom, bareBelow), true, `${sp}: bare`);
      const R = resolveGroom('animal', { species: sp, coat: c.coat }, c.groom, { SPECIES }).regions;
      assert.equal(furCardLayout(Array(50).fill('trunk'), R, 500).length, 0, `${sp}: no cards`);
    }
  }
});

test('the rungs: near cards, mid shells, far none; the tiers shrinking down; numbers from the rules file', () => {
  assert.deepEqual(Object.keys(COAT_TIERS).sort(), [...QUALITY_LEVELS].sort());
  for (let i = 1; i < QUALITY_LEVELS.length; i++) {
    const a = COAT_TIERS[QUALITY_LEVELS[i - 1]], b = COAT_TIERS[QUALITY_LEVELS[i]];
    for (const k of ['near', 'mid', 'creatures', 'cards', 'budget']) assert.ok(b[k] <= a[k], `${QUALITY_LEVELS[i]} ${k}`);
  }
  const H = coatTier('high');
  assert.equal(coatRung(H, 2), 'near');
  assert.equal(coatRung(H, H.near + 1), 'mid');
  assert.equal(coatRung(H, H.mid + 1), 'far');
  // (× √ its size: a horse's cards farther than a mouse's)
  assert.equal(coatRung(H, H.near * 1.2, 2), 'near');
  assert.equal(coatRung(H, H.near * 0.5, 0.1), 'mid');
  for (const t of ['low', 'lowest']) assert.notEqual(coatRung(coatTier(t), 0.5), 'near', t);
  assert.ok(cardsFor(H, 0.3) < cardsFor(H, 2) && cardsFor(H, 0.01) === Math.round(H.cards * COAT_RULES.minShare));
});

test('the cards per tier stay under the budget, however many are near; the far rung has none', () => {
  for (const name of QUALITY_LEVELS) {
    const T = coatTier(name);
    const crowd = Array.from({ length: 60 }, (_, i) => ({ d: 0.5 + i * 0.4, size: 1, length: 1.6, i }));
    let total = 0;
    for (const [k, share] of Object.entries(COAT_RULES.share)) {
      const pick = pickCoatCards(crowd, T, share);
      const n = pick.reduce((a, p) => a + p.cards, 0);
      assert.ok(n <= T.budget * share + 1e-9, `${name} ${k}: ${n} > ${T.budget * share}`);
      assert.ok(pick.length <= T.creatures, name);
      for (const p of pick) assert.equal(coatRung(T, p.e.d), 'near');
      // (the nearest first)
      for (let i = 1; i < pick.length; i++) assert.ok(pick[i].e.d >= pick[i - 1].e.d);
      total += n;
    }
    assert.ok(total <= T.budget, `${name}: ${total} of ${T.budget}`);
    // the far rung: none
    const far = crowd.map((e) => ({ ...e, d: T.mid + 5 + e.d }));
    assert.equal(pickCoatCards(far, T, 1).length, 0, `${name}: none far`);
    for (const e of far) assert.equal(coatRung(T, e.d), 'far');
  }
  const sum = Object.values(COAT_RULES.share).reduce((a, x) => a + x, 0);
  assert.ok(sum <= 1 + 1e-9, `the renderers' shares ${sum}`);
  assert.equal(MAX_COAT_CARDS, Math.max(...Object.values(COAT_TIERS).map((T) => T.cards)));
});

test('the layout: cards by region, each its region\u2019s length and colours, none on a bare region', () => {
  const R = creatureRegions('dog', { species: 'dog', breed: 'shepherd', coat: 'shepherd', size: 1 }, null, { BREEDS });
  const samples = Array.from({ length: 700 }, (_, i) => CREATURE_REGIONS[i % CREATURE_REGIONS.length]);
  const cards = furCardLayout(samples, R, 600, { seed: 3 });
  assert.equal(cards.length, 600);
  const by = {};
  for (const c of cards) {
    (by[c.region] ??= []).push(c);
    assert.equal(samples[c.i], c.region);
    const r = R[c.region];
    assert.ok(c.len > r.len * 0.9 && c.len < r.len * COAT_RULES.card.len * 1.5, c.region);
    assert.ok(c.root.every((x) => x >= 0 && x <= 1));
  }
  // (more where the hair is longer; the muzzle\u2019s short hair fewest)
  assert.ok(by.trunk.length > by.muzzle.length);
  // the dark saddle on the back: some of the trunk's cards its colour; the muzzle the mask's
  const mask = hexLinear(R.muzzle.root);
  assert.ok(by.muzzle.every((c) => c.root.every((x, j) => Math.abs(x - mask[j]) < 1e-6)));
  // a bare region: none on it
  const R2 = { ...R, leg: { ...R.leg, dens: 0 } };
  assert.equal(furCardLayout(samples, R2, 400).filter((c) => c.region === 'leg').length, 0);
  assert.equal(regionFurred(R2.leg), false);
  // the regions by bone, the belly pale and the neck's top a mane
  assert.equal(regionOfBone('LF2'), 'leg');
  assert.equal(regionOfBone('upperArmL'), 'leg');
  assert.equal(regionOfBone('tail1'), 'tail');
  assert.equal(regionOfBone('head'), 'head');
  assert.equal(regionOfBone('chest'), null);
  assert.equal(vertexRegion(null, -0.9, R), 'pale');
  assert.equal(vertexRegion('mane', 0.9, R), 'mane');
  assert.equal(vertexRegion('mane', -0.2, R), 'trunk');
  // the strand's way: out along the normal, laid back along the body
  const w = leanDir([0, 1, 0], [0, -0.35, -1], 0.6);
  assert.ok(Math.abs(Math.hypot(...w) - 1) < 1e-9 && w[1] > 0 && w[2] < 0);
});

test('drawn: a horse\u2019s, a dog\u2019s and a cat\u2019s cards skinned to their bodies; an elephant none; the far rung none', () => {
  // the horse: over its hide, its bones' regions, the hide's own colours
  const horse = buildAnimal('horse', 'bay', 1, { seed: 0.3 });
  assert.ok(horse?.beast, 'the horse\u2019s figure read');
  const Rh = creatureRegions('animal', { species: 'horse', coat: 'bay' }, null, { SPECIES });
  assert.equal(buildBeastCards(horse, Rh), true);
  const m = horse.coatCards;
  assert.ok(m.isSkinnedMesh && m.skeleton === horse.skeleton, 'skinned to its bones');
  const g = m.geometry;
  assert.equal(g.userData.cards, MAX_COAT_CARDS);
  assert.ok(g.userData.regions.leg > 0 && g.userData.regions.trunk > 0 && g.userData.regions.head > 0, JSON.stringify(g.userData.regions));
  for (const a of ['position', 'normal', 'color', 'skinIndex', 'skinWeight', 'aCu']) assert.ok(g.attributes[a], a);
  assert.ok([...g.attributes.position.array].every(Number.isFinite));
  // the near rung: some drawn; the far: none, hidden
  assert.equal(setCoatCards(horse, 300), 300);
  assert.ok(m.visible && g.drawRange.count === 300 * 6);
  assert.equal(setCoatCards(horse, 0), 0);
  assert.equal(m.visible, false);
  // its material the library's (render/materials.js), patched once a pattern
  assert.equal(m.material, coatCardMaterial());
  assert.equal(m.material.userData.matSrc.kind, 'organic');
  // the elephant: a bare hide, no cards
  const el = buildAnimal('elephant', 'elephant', 1, { seed: 0.2 });
  assert.equal(buildBeastCards(el, creatureRegions('animal', { species: 'elephant', coat: 'elephant' }, null, { SPECIES })), false);
  assert.ok(!el.coatCards && el.noCoatCards);
  // the dog: over its merged fur
  const dog = buildDog('shepherd', 1);
  assert.ok(dog, 'the dog\u2019s figure read');
  mergeCreature(dog);
  assert.equal(buildMergedCards(dog, creatureRegions('dog', { species: 'dog', breed: 'shepherd', coat: 'shepherd' }, null, { BREEDS })), true);
  assert.ok(dog.coatCards.geometry.userData.cards > 0 && dog.coatCards.isSkinnedMesh);
  assert.ok(dog.coatCards.geometry.userData.regions.tail > 0, 'its tail\u2019s');
  // a cat (merged too)
  const cat = buildAnimal('cat', 'tabby', 1, { seed: 0.5 });
  mergeCreature(cat);
  assert.equal(buildMergedCards(cat, creatureRegions('animal', { species: 'cat', coat: 'tabby' }, null, { SPECIES })), true);
});

test('the renderer: the near animals get cards within the tier\u2019s share, the far ones none', () => {
  const R = new AnimalRenderer(new THREE.Group());
  R.setTier('high');
  const T = coatTier('high');
  const animals = [];
  for (let i = 0; i < 6; i++) animals.push({ species: 'horse', coat: 'bay', p: [i * 1.5, 0, 3], yaw: 0, anim: 'graze', speed: 0, seed: i / 7 });
  animals.push({ species: 'horse', coat: 'bay', p: [0, 0, T.mid + 20], yaw: 0, anim: 'graze', speed: 0, seed: 0.9 });
  const world = { animals };
  for (let k = 0; k < 3; k++) R.update(world, k * 0.05, 0.05, new THREE.Vector3(0, 1.6, 0));
  const S = R.coatStats;
  assert.ok(S.creatures > 0 && S.creatures <= T.creatures, JSON.stringify(S));
  assert.ok(S.cards <= T.budget * COAT_RULES.share.animals, JSON.stringify(S));
  const far = R.figs.get(animals.at(-1));
  assert.ok(!far?.coatCards?.visible, 'the far one none');
});
