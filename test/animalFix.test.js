// WP-ANIMALFIX (round 396, FEAT-466; the lead's shot of WP-ANIMALTOOLS: /?mode=rig&pick=sp:cat&closeUp=animalHead framed the
// whole cat): an animal's close-ups framed at its region from the URL and the buttons (the stage's orbit held every close-up
// at least 1 m off; a stand-in built again left it on the whole of it), and the nose leather drawn at the close rungs only
// (the user's rule: detail by distance).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { CLOSE_UP, CREATURE_CLOSE_UP_REGIONS, closeUpFrame, closeUpOpts, creatureCloseUpPoints, creatureCloseUpFrame, closeUpOrbitMin } from '../src/rig/closeUp.js';
import FUR from '../src/files/rules/fur.json' with { type: 'json' };

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const region = (id) => CREATURE_CLOSE_UP_REGIONS.find((r) => r.id === id);
const REGIONS = ['animalHead', 'animalBody', 'forePaws', 'hindPaws'];
const mid = (P) => [0, 1, 2].map((k) => P.reduce((s, p) => s + p[k], 0) / P.length);
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const VIEW = { fov: 36, aspect: 16 / 9 };

// (its bones' places, world, facing +z, its root on the ground at y 0: a part-built cat's and dog's names, a skinned horse's)
const CAT = { body: [0, 0.2, 0], neck: [0, 0.25, 0.15], head: [0, 0.27, 0.22], jaw: [0, 0.24, 0.25], LFtop: [0.05, 0.17, 0.13], LFlow: [0.05, 0.08, 0.13], RFtop: [-0.05, 0.17, 0.13], RFlow: [-0.05, 0.08, 0.13], LHtop: [0.05, 0.18, -0.14], LHlow: [0.05, 0.08, -0.15], RHtop: [-0.05, 0.18, -0.14], RHlow: [-0.05, 0.08, -0.15] };
const DOG = { body: [0, 0.5, 0], neck: [0, 0.62, 0.3], head: [0, 0.72, 0.45], jaw: [0, 0.66, 0.52], LFlow: [0.09, 0.24, 0.27], RFlow: [-0.09, 0.24, 0.27], LHlow: [0.09, 0.25, -0.3], RHlow: [-0.09, 0.25, -0.3] };
const HORSE = { body: [0, 1.3, 0], chest: [0, 1.25, 0.55], hips: [0, 1.35, -0.6], head: [0, 1.75, 1.1], LF3: [0.15, 0.14, 0.69], RF3: [-0.15, 0.14, 0.69], LH3: [0.16, 0.14, -0.74], RH3: [-0.16, 0.14, -0.74] };
const ANIMALS = { cat: [CAT, 0.25], dog: [DOG, 0.6], horse: [HORSE, 1.6] };

test('creatureCloseUpFrame: each region of a cat, a dog and a horse framed at its bones, from its side, as far as its size needs', () => {
  for (const [who, [named, size]] of Object.entries(ANIMALS))
    for (const id of REGIONS) {
      const R = region(id);
      const F = creatureCloseUpFrame(named, R, { ground: 0, front: [0, 0, 1], size, ...VIEW });
      assert.ok(F, `${who} ${id}: framed`);
      // (the same maths as closeUpFrame over its points and its sizes × its shoulder height)
      const want = closeUpFrame(creatureCloseUpPoints(named, R, 0), [0, 0, 1], { ...VIEW, ...closeUpOpts(R, size), near: CLOSE_UP.near });
      assert.deepEqual(F, want, `${who} ${id}`);
      // (the target the region's middle, raised by its lift × its size)
      const m = mid(creatureCloseUpPoints(named, R, 0));
      assert.ok(Math.abs(F.target[0] - m[0]) < 1e-9 && Math.abs(F.target[2] - m[2]) < 1e-9, `${who} ${id}: at its bones`);
      assert.ok(Math.abs(F.target[1] - (m[1] + (R.lift ?? 0) * size)) < 1e-9, `${who} ${id}: raised by its lift`);
      // (the camera dist off its target, the region's half shown at the view's field of view)
      assert.ok(Math.abs(dist3(F.position, F.target) - F.dist) < 1e-9, `${who} ${id}: dist off`);
      const tanH = Math.tan((VIEW.fov * Math.PI) / 360);
      assert.ok(F.dist >= (R.half * size) / tanH - 1e-9, `${who} ${id}: its half in view`);
      // (a close-up, not the whole of it: nearer than the stand-in's own framing, r = max(0.6, tall × 1.6) × |(2, 0.7, 1.4)|)
      const whole = Math.max(0.6, size * 1.6) * Math.hypot(2, 0.7, 1.4);
      assert.ok(F.dist < whole, `${who} ${id}: ${F.dist.toFixed(2)} m, nearer than the whole one's ${whole.toFixed(2)} m`);
      assert.ok(F.near > 0 && F.near <= (CLOSE_UP.nearDefault ?? 0.05), `${who} ${id}: its near plane`);
    }
});

test('creatureCloseUpFrame: the head and front paws seen from its front, the hind paws from behind; the paws let down to the ground', () => {
  for (const [who, [named, size]] of Object.entries(ANIMALS)) {
    const head = creatureCloseUpFrame(named, region('animalHead'), { size, ...VIEW });
    assert.ok(head.position[2] > head.target[2], `${who}: the head from its front side`);
    const fore = creatureCloseUpFrame(named, region('forePaws'), { size, ...VIEW });
    assert.ok(fore.position[2] > fore.target[2], `${who}: the front paws from the front`);
    assert.ok(fore.position[1] > fore.target[1], `${who}: from above (its pitch)`);
    const hind = creatureCloseUpFrame(named, region('hindPaws'), { size, ...VIEW });
    assert.ok(hind.position[2] < hind.target[2], `${who}: the hind paws from behind (yaw 155)`);
    const low = creatureCloseUpPoints(named, region('forePaws'), 0);
    assert.ok(low.every((p) => p[1] < size * 0.5), `${who}: the paws, not the knees`);
  }
  // (its front turned: the camera turned with it)
  const F0 = creatureCloseUpFrame(CAT, region('animalHead'), { size: 0.25, front: [1, 0, 0], ...VIEW });
  assert.ok(F0.position[0] > F0.target[0], 'facing +x: seen from +x');
  // (none of its names: nothing to frame)
  assert.equal(creatureCloseUpFrame({}, region('animalHead'), { size: 0.25 }), null);
});

test('the cause: a cat’s and a dog’s head close-ups are nearer than the stage orbit’s 1 m; closeUpOrbitMin lets the camera in', () => {
  const cat = creatureCloseUpFrame(CAT, region('animalHead'), { size: 0.25, ...VIEW });
  const dog = creatureCloseUpFrame(DOG, region('animalHead'), { size: 0.6, ...VIEW });
  assert.ok(cat.dist < 0.5, `a cat's head ${cat.dist.toFixed(2)} m off`);
  assert.ok(dog.dist < 1, `a dog's head ${dog.dist.toFixed(2)} m off`);
  for (const F of [cat, dog]) {
    const m = closeUpOrbitMin(F.dist, 1);
    assert.ok(m < F.dist, 'the orbit holds it no farther than framed');
    assert.ok(Math.abs(m - F.dist * CLOSE_UP.orbitIn) < 1e-12, 'orbitIn × its distance');
  }
  assert.equal(closeUpOrbitMin(5, 1), 1, 'never more than the stage’s own');
  assert.equal(closeUpOrbitMin(NaN, 1), 1);
  assert.equal(closeUpOrbitMin(0, 0.7), 0.7);
  assert.ok(CLOSE_UP.orbitIn > 0 && CLOSE_UP.orbitIn < 1 && CLOSE_UP.urlWaitS >= 30, 'the rules’ numbers');
});

test('the real figures: a part-built cat, a dog and a skinned horse framed at their own bones (rig/beastClips.js bonesOf)', async () => {
  const { bonesOf } = await import('../src/rig/beastClips.js');
  const { buildAnimal, animalFiguresReady, mergeCreature } = await import('../src/render/animals.js');
  const dogs = await import('../src/render/dogs.js');
  const { SPECIES } = await import('../src/files/creatures.js');
  const { BREEDS } = await import('../src/files/creatures.js');
  await animalFiguresReady(['cat', 'horse']);
  await dogs.dogFigureReady();
  const cat = buildAnimal('cat', undefined, 1, {});
  mergeCreature(cat);
  const dog = dogs.buildDog('shepherd', 1);
  mergeCreature(dog);
  const horse = buildAnimal('horse', undefined, 1, {});
  const figs = { cat: [cat, SPECIES.cat.shoulder], dog: [dog, BREEDS.shepherd.withers], horse: [horse, SPECIES.horse.shoulder] };
  for (const [who, [F, size]] of Object.entries(figs)) {
    assert.ok(F?.root, `${who}: built`);
    F.root.updateMatrixWorld(true);
    const named = {};
    for (const [n, o] of Object.entries(bonesOf(F))) if (o?.isObject3D) named[n] = o.getWorldPosition(new THREE.Vector3()).toArray();
    const box = new THREE.Box3().setFromObject(F.root);
    for (const id of REGIONS) {
      const Fr = creatureCloseUpFrame(named, region(id), { ground: 0, front: [0, 0, 1], size, ...VIEW });
      assert.ok(Fr, `${who} ${id}: its bones found (${Object.keys(named).slice(0, 12).join(', ')})`);
      assert.ok(box.clone().expandByScalar(size * 0.2).containsPoint(new THREE.Vector3(...Fr.target)), `${who} ${id}: the target on it`);
    }
    const H = creatureCloseUpFrame(named, region('animalHead'), { size, ...VIEW });
    assert.ok(H.target[2] > (box.min.z + box.max.z) / 2, `${who}: the head's close-up at its front half`);
  }
});

test('the stage: the orbit brought in with a close-up, put back for Whole; a stand-in built again framed on its region; ?closeUp= waits urlWaitS', () => {
  const st = read('src/rig/stage.js');
  assert.match(st, /closeUpWas \?\?= \{ p: camera\.position\.clone\(\), t: controls\.target\.clone\(\), near: camera\.near, min: controls\.minDistance \}/);
  assert.match(st, /controls\.minDistance = closeUpOrbitMin\(F\.dist, closeUpWas\.min\)/);
  assert.match(st, /controls\.minDistance = w\.min \?\? controls\.minDistance/, 'put back');
  assert.match(st, /const wasClose = dropCloseUp\(\);/, 'a stand-in built again: the close-up of the one before left');
  assert.match(st, /const cu = globalThis\.__rigWorkbenchPanel\?\.closeUp;/);
  assert.match(st, /frameCloseUp\(closeUpRegion\(cu, 'animal'\)\.id\)/, 'and framed on its region again');
  assert.match(st, /const most = Math\.max\(1, \(CLOSE_UP\.urlWaitS \?\? 60\) \* 10\);/);
  assert.match(st, /if \(\+\+tries < most\) setTimeout\(go, 100\);/);
  // (the person's close-ups by the same putCloseUp: their face no longer held at 1 m either)
  assert.match(st, /const F = closeUpFrame\(pts, front\.toArray\(\)[^\n]*\n\s*return putCloseUp\(F\);/);
});

/* ---------------- the nose leather by the rung ---------------- */

test('the nose leather at the close rungs only (fur.json nose.lodMax): merged, its own draw hidden far off, the plain twin shown', async () => {
  const { noseLeatherAt, noseLeatherLod } = await import('../src/render/noseLeather.js');
  const { buildAnimal, animalFiguresReady, mergeCreature, animalLod } = await import('../src/render/animals.js');
  const dogs = await import('../src/render/dogs.js');
  assert.equal(FUR.nose.lodMax, 1, 'close and near');
  assert.ok(noseLeatherAt(0) && noseLeatherAt(1) && !noseLeatherAt(2));
  assert.equal(animalLod(1e9), 2, 'the far rung is 2');
  await animalFiguresReady(['cat', 'mouse']);
  await dogs.dogFigureReady();
  for (const [who, make] of [['cat', () => buildAnimal('cat', undefined, 1, {})], ['mouse', () => buildAnimal('mouse', undefined, 1, {})], ['dog', () => dogs.buildDog('shepherd', 1)]]) {
    const F = make();
    assert.ok(F.nose && F.noseFar, `${who}: its nose and its plain twin`);
    assert.equal(F.noseFar.parent, F.nose, `${who}: the twin on the nose`);
    assert.equal(F.noseFar.visible, false, `${who}: not drawn unmerged`);
    assert.equal(F.noseFar.material, F.noseMats.plain);
    assert.equal(F.nose.material.userData.matSrc?.kind, 'leather', `${who}: leather as built`);
    mergeCreature(F);
    assert.ok(F.noseMesh?.isSkinnedMesh, `${who}: the leather's own draw`);
    assert.equal(F.noseMesh.userData.parts, 1, `${who}: the nose alone in it`);
    const plain = F.merged.find((m) => m !== F.noseMesh && m.geometry.attributes.color && m.geometry.attributes.aPlain);
    assert.ok(plain, `${who}: its plain parts' draw`);
    // (up close: the leather drawn, the twin's bone at nothing)
    assert.equal(F.noseMesh.visible, true);
    assert.equal(F.noseFar.scale.x, 0, `${who}: the twin not seen up close`);
    const drawn = () => F.merged.filter((m) => m.visible).length;
    const near = drawn();
    assert.equal(noseLeatherLod(F, 1), true);
    assert.equal(drawn(), near, `${who}: near as close`);
    assert.equal(noseLeatherLod(F, 2), false);
    assert.equal(F.noseMesh.visible, false, `${who}: far: its draw hidden`);
    assert.equal(F.noseFar.scale.x, 1, `${who}: far: the plain nose shown`);
    assert.equal(drawn(), near - 1, `${who}: one draw fewer far off`);
    noseLeatherLod(F, 0);
    assert.equal(F.noseMesh.visible, true);
    assert.equal(F.noseFar.scale.x, 0);
  }
});

test('the nose leather unmerged: its material swapped by the rung; the renderers set it by the rung', async () => {
  const { noseLeatherLod } = await import('../src/render/noseLeather.js');
  const { buildAnimal, animalFiguresReady } = await import('../src/render/animals.js');
  await animalFiguresReady(['cat']);
  const F = buildAnimal('cat', undefined, 1, {});
  const { leather, plain } = F.noseMats;
  noseLeatherLod(F, 2);
  assert.equal(F.nose.material, plain);
  assert.equal(F.noseFar.visible, false, 'the twin never drawn unmerged');
  noseLeatherLod(F, 0);
  assert.equal(F.nose.material, leather);
  assert.equal(noseLeatherLod({}, 2), false, 'none: nothing');
  const an = read('src/render/animals.js');
  assert.match(an, /for \(const m of F\.details \?\? \[\]\) m\.visible = lod < 2;\r?\n\s*\/\/[^\n]*\r?\n\s*noseLeatherLod\(F, lod\);/);
  assert.match(an, /if \(F\.noseFar\) F\.noseFar\.visible = true;/);
  assert.match(read('src/render/dogs.js'), /noseLeatherLod\(F, eye \? animalLod\(dist\) : 0\);/);
});
