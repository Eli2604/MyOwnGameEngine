// WP-ANIMALHEADS2 (round 404, FEAT-470 stage 2): every other species' face close up by the creatures' one code
// (render/creatureFace.js) and its own data (src/files/rules/creatureFace.json): the dogs by breed (round pupils), the big
// cats (their own entries, ROUND pupils: question 905), the squirrel, the rabbit and the mouse (their eyes found, round
// pupils made), the hoofed animals and the fox (one skinned hide: their eyes and nostrils found on its plain parts, bar
// pupils, a fox's slit, soft flared nostrils, muzzle hair), whiskers off-white for every coat (question 906).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import FACE from '../src/files/rules/creatureFace.json' with { type: 'json' };
import FUR from '../src/files/rules/fur.json' with { type: 'json' };

const finite = (F) => {
  let bad = 0;
  F.root.traverse((o) => {
    if (o.isMesh) for (const a of Object.values(o.geometry.attributes)) for (const x of a.array) if (!Number.isFinite(x)) bad++;
  });
  return bad === 0;
};
const BEASTS = ['horse', 'deer', 'cattle', 'goat', 'sheep', 'fox'];
const PARTED = ['tiger', 'lion', 'leopard', 'squirrel', 'rabbit', 'mouse'];
const BREEDS = ['shepherd', 'malinois', 'labrador', 'husky', 'wolf'];

test('the rules: each family its pupil (round for the dogs, the big cats and the small ones; a bar for the hoofed; a fox’s slit); whiskers off-white', async () => {
  const { faceRules } = await import('../src/render/creatureFace.js');
  for (const sp of ['dog', 'lion', 'tiger', 'leopard', 'squirrel', 'rabbit', 'mouse']) assert.equal(faceRules(sp).eye.pupil, 'round', sp);
  for (const sp of ['horse', 'deer', 'cattle', 'goat', 'sheep']) assert.equal(faceRules(sp).eye.pupil, 'bar', sp);
  assert.equal(faceRules('fox').eye.pupil, 'slit');
  assert.equal(faceRules('cat').eye.pupil, 'slit', 'the house cat as it was');
  // (the big cats their own entries, not an alias of the cat's)
  for (const sp of ['lion', 'tiger', 'leopard']) assert.equal(FACE.species[sp].as, undefined, sp);
  // (a breed over the dog's, object by object; one without an entry the dog's)
  assert.deepEqual(faceRules('dog:husky').eye.colour, FACE.species['dog:husky'].eye.colour);
  assert.equal(faceRules('dog:husky').eye.pupil, 'round');
  assert.deepEqual(faceRules('dog:nobody'), faceRules('dog'));
  assert.equal(faceRules('goat').eye.colour, null, 'the goat’s its figure’s amber');
  // (whiskers off-white for every coat)
  for (const k of Object.keys(FACE.species)) {
    const W = faceRules(k).whiskers;
    if (W) assert.ok(W.colour.every((c) => c > 0.7 && c < 0.9), k);
  }
  for (const sp of ['lion', 'tiger', 'leopard']) assert.ok(FUR.nose.species[sp].rough >= 0.6, `${sp}: its nose matte`);
});

test('an ellipsoid fitted where its box falls short of it (a coarse sphere: a dog’s nose, a squirrel’s muzzle)', async () => {
  const { ellipsoidOf } = await import('../src/render/creatureFace.js');
  const g = new THREE.SphereGeometry(1, 7, 5).scale(0.02, 0.015, 0.03).translate(0.1, 0.2, 0.3);
  const E = ellipsoidOf(g);
  assert.ok(E, 'fitted');
  assert.ok(Math.abs(E.h.x - 0.02) < 1e-4 && Math.abs(E.h.y - 0.015) < 1e-4 && Math.abs(E.h.z - 0.03) < 1e-4, JSON.stringify(E.h));
  assert.ok(E.c.distanceTo(new THREE.Vector3(0.1, 0.2, 0.3)) < 1e-4);
  assert.equal(ellipsoidOf(new THREE.BoxGeometry(1, 1, 1, 3, 3, 3)), null, 'a box is none');
});

test('the dogs by breed: the iris its breed’s colour, a round pupil made (none on the figure), whiskers and lips on its tapered muzzle', async () => {
  const { buildDog, dogFigureReady } = await import('../src/render/dogs.js');
  await dogFigureReady();
  for (const b of BREEDS) {
    const F = buildDog(b, 1);
    assert.ok(F.face && finite(F), b);
    assert.equal(F.face.eyes.length, 2, b);
    const names = F.face.extras.map((o) => o.name).sort();
    assert.deepEqual(names, ['browWhiskers', 'browWhiskers', 'cornea', 'cornea', 'lips', 'nostril', 'nostril', 'pupil', 'pupil', 'whiskers'], b);
    for (const e of F.face.eyes) {
      assert.ok(e.made && e.pupil.parent === e.mesh, `${b}: its pupil made, a child of the eye`);
      assert.equal(F.face.pupilOf.get(e.pupil).kind, 'round');
      assert.ok(e.closeMat.map, `${b}: the iris’s texture`);
    }
    assert.ok(F.faceMuzzle?.at, `${b}: its muzzle’s surface`);
  }
  // (the husky’s eyes blue, the wolf’s amber: not the figure’s dark balls)
  const c = (b) => buildDog(b, 1).face.eyes[0].closeMat.map.image.data;
  const mid = (d) => {
    const n = Math.sqrt(d.length / 4), i = (Math.floor(n * 0.5) * n + Math.floor(n * 0.78)) * 4;
    return [d[i], d[i + 1], d[i + 2]];
  };
  const husky = mid(c('husky')), wolf = mid(c('wolf'));
  assert.ok(husky[2] > husky[0], `the husky’s iris blue (${husky})`);
  assert.ok(wolf[0] > wolf[2], `the wolf’s iris amber (${wolf})`);
});

test('the big cats, the squirrel, the rabbit and the mouse: faces of their own; the small ones’ eyes found and their pupils made', async () => {
  const { buildAnimal, animalFiguresReady } = await import('../src/render/animals.js');
  await animalFiguresReady(PARTED);
  for (const sp of PARTED) {
    const F = buildAnimal(sp, undefined, 1, {});
    assert.ok(F.face && finite(F), sp);
    assert.equal(F.face.eyes.length, 2, sp);
    const names = F.face.extras.map((o) => o.name);
    assert.ok(names.includes('whiskers') && names.filter((n) => n === 'cornea').length === 2, `${sp}: ${names}`);
    for (const e of F.face.eyes) assert.equal(F.face.pupilOf.get(e.pupil)?.kind, 'round', sp);
  }
  // (the big cats keep the figure's pupils, now round; the small ones' made)
  const lion = buildAnimal('lion', undefined, 1, {});
  assert.ok(lion.face.eyes.every((e) => !e.made && lion.pupils.includes(e.pupil)));
  const rabbit = buildAnimal('rabbit', undefined, 1, {});
  assert.ok(rabbit.face.eyes.every((e) => e.made));
  // (the rabbit's eyes on the sides of its head: the iris turned out by the species' aim)
  for (const e of rabbit.face.eyes) assert.ok(Math.abs(e.axis.x) > 0.8, `turned out (${e.axis.x})`);
  // (the mouse's whiskers on its head's front: it has no muzzle of its own)
  const mouse = buildAnimal('mouse', undefined, 1, {});
  assert.equal(mouse.faceMuzzle.mesh.material.userData.fur.part, 2);
});

test('a round pupil grows all round, a bar taller, a slit wider; never past the iris', async () => {
  const { buildAnimal } = await import('../src/render/animals.js');
  const { pupilScale } = await import('../src/render/creatureFace.js');
  const lion = buildAnimal('lion', undefined, 1, {});
  const p = lion.face.eyes[0].pupil;
  pupilScale(lion, p, 2);
  assert.ok(p.scale.x === 2 && p.scale.y === 2);
  pupilScale(lion, p, 100);
  const P = lion.face.pupilOf.get(p);
  const r = lion.face.eyes[0].closeGeo.boundingSphere.radius;
  assert.ok(p.scale.x === P.max && P.hw * P.max < r, 'never past the iris');
  pupilScale(lion, p, 1, true);
  assert.equal(p.scale.y, 0.01, 'shut asleep');
  const horse = buildAnimal('horse', undefined, 1, {});
  const hp = horse.face.eyes[0].pupil;
  pupilScale(horse, hp, 2);
  assert.ok(hp.scale.y === 2 && hp.scale.x > 1 && hp.scale.x < 1.5, `a bar taller (${hp.scale.toArray()})`);
  // (the cat's mood pose by the same scale: render/animals.js poseCatMood)
  const cat = buildAnimal('cat', 'tabby', 1, {});
  const cp = cat.face.eyes[0].pupil;
  pupilScale(cat, cp, 2);
  assert.ok(cp.scale.x === 2 && cp.scale.y === 1, 'a slit wider');
});

test('the hoofed animals and the fox: eyes and nostrils found on the hide’s plain parts, their close face on the head bone', async () => {
  const { buildAnimal, animalFiguresReady } = await import('../src/render/animals.js');
  const { faceRules } = await import('../src/render/creatureFace.js');
  await animalFiguresReady(BEASTS);
  for (const sp of BEASTS) {
    const F = buildAnimal(sp, undefined, 1, {});
    assert.ok(F.beast && F.face && finite(F), sp);
    assert.equal(F.face.eyes.length, 2, sp);
    const names = F.face.extras.map((o) => o.name);
    for (const n of ['eye', 'cornea', 'pupil', 'nostril', 'nostrilRim']) assert.equal(names.filter((x) => x === n).length, 2, `${sp}: ${n}`);
    assert.ok(names.includes('whiskers'), `${sp}: its muzzle's hair`);
    for (const o of F.face.extras) assert.equal(o.parent, F.b.head, `${sp}: on its head bone`);
    for (const e of F.face.eyes) assert.equal(F.face.pupilOf.get(e.pupil).kind, faceRules(sp).eye.pupil, sp);
    // (its face's bones not its pose's: not in F.b)
    assert.ok(!Object.keys(F.b).some((k) => k.startsWith('face:')), sp);
    assert.ok(F.face.hide.length >= 2 && F.face.hide.every((b) => b.isBone), sp);
  }
  // (the horse's and the cow's nostrils their own pair, hidden close up; the deer's on its nose, its nose kept)
  assert.equal(buildAnimal('horse', undefined, 1, {}).face.hide.length, 4);
  assert.equal(buildAnimal('deer', undefined, 1, {}).face.hide.length, 2);
  // (the goat's and the fox's eyes look the way their figure's pupil does: out to the side and forward)
  for (const sp of ['goat', 'fox']) {
    const F = buildAnimal(sp, undefined, 1, {});
    for (const e of F.face.eyes) assert.ok(Math.abs(e.axis.x) > 0.5 && e.axis.z > 0.4, `${sp}: ${e.axis.toArray()}`);
  }
});

test('by the rung: a beast’s close face drawn at the close rungs only, its plain eyes and nostrils at nothing there', async () => {
  const { buildAnimal } = await import('../src/render/animals.js');
  const F = buildAnimal('horse', 'bay', 1, {});
  F.setLod(2);
  assert.equal(F.face.on, false);
  assert.ok(F.face.extras.every((o) => !o.visible) && F.face.hide.every((b) => b.scale.x === 1));
  F.setLod(FACE.lodMax);
  assert.equal(F.face.on, true);
  assert.ok(F.face.extras.every((o) => o.visible) && F.face.hide.every((b) => b.scale.x === 0));
  // (its plain eyes' points on its face bones: every coat's template the same)
  const plain = F.merged[1].geometry, si = plain.attributes.skinIndex.array;
  const k = F.skeleton.bones.indexOf(F.face.hide[0]);
  assert.ok(k > 0 && si.includes(k));
});

test('the pupils by the light at the eyes: a horse’s bar narrow in the sun, open in the dark', async () => {
  const { buildAnimal } = await import('../src/render/animals.js');
  const { creatureFaceLight } = await import('../src/render/creatureFace.js');
  const open = (intensity) => {
    const scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight(0xffffff, intensity);
    sun.position.set(5, 4, 5);
    scene.add(sun, sun.target);
    const F = buildAnimal('horse', 'bay', 1, {});
    scene.add(F.root);
    F.root.updateMatrixWorld(true);
    for (let k = 0; k < 60; k++) creatureFaceLight(F, 0.25);
    return F.face.eyes[0].pupil.scale.y;
  };
  const bright = open(8), dark = open(0.0005);
  assert.ok(bright < dark, `${bright} < ${dark}`);
});

test('merged: a dog’s and a squirrel’s close face four draws (the eyes, the corneas, the whiskers, one dark for the nostrils, lips and pupils)', async () => {
  const { buildAnimal, mergeCreature } = await import('../src/render/animals.js');
  const { buildDog } = await import('../src/render/dogs.js');
  const { creatureFaceLod } = await import('../src/render/creatureFace.js');
  for (const F of [buildDog('husky', 1), buildAnimal('squirrel', undefined, 1, {})]) {
    mergeCreature(F);
    // (WP-ANIMALFACE2: and the brow whiskers' own, shown at the closest rung only)
    assert.equal(F.faceDraws.length, 5);
    assert.equal(creatureFaceLod(F, 2), false);
    assert.ok(F.faceDraws.every((m) => !m.visible) && F.face.twins.every((t) => t.scale.x === 1));
  }
});
