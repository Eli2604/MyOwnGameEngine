// WP-ANIMALHEADS (round 403, FEAT-470 stage 1; the lead's shots: the cat's head close up, the nose a shiny brown ball, the
// eyes flat green discs with black dots, the fur stippled; the horse's neck and shoulder a stippled, pixel-stepped hatching
// and hard white curved lines): the creatures' face close up by one code and species data (render/creatureFace.js, rules
// creatureFace.json), the close strands and short coat never a fraction of a pixel (render/furClose.js, render/tslFur.js),
// a short coat lying along its comb close up (render/furGroom.js), the hide's relief by its slope (render/beasts.js,
// render/tslBeastShell.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import FUR from '../src/files/rules/fur.json' with { type: 'json' };
import FACE from '../src/files/rules/creatureFace.json' with { type: 'json' };

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const finite = (F) => {
  let bad = 0;
  F.root.traverse((o) => {
    if (o.isMesh) for (const a of Object.values(o.geometry.attributes)) for (const x of a.array) if (!Number.isFinite(x)) bad++;
  });
  return bad === 0;
};

test('the rules: the cat named, its eye a slit, the close face at the close rungs; a species not named none', async () => {
  const { faceRules, faceAt } = await import('../src/render/creatureFace.js');
  assert.equal(faceRules('cat').eye.pupil, 'slit');
  assert.equal(faceRules('adder'), null, 'a species without data (WP-ANIMALHEADS2 and 3 gave the others theirs; a snake none)');
  assert.ok(faceAt(0) && faceAt(FACE.lodMax) && !faceAt(FACE.lodMax + 1));
  assert.ok(FUR.nose.species.cat.rough >= 0.6, 'the cat’s nose matte');
});

test('a cat: its head and muzzle finer, its pads; its nose a leather’s shape with nostrils; its eyes an iris under a cornea, the pupils on it', async () => {
  const { buildAnimal } = await import('../src/render/animals.js');
  const F = buildAnimal('cat', 'tabby', 1);
  assert.ok(F.face && finite(F));
  const R = FACE.species.cat;
  // (the muzzle remade finer, wider at its pads than its old ellipsoid)
  const mz = F.faceMuzzle.mesh.geometry;
  assert.equal(mz.attributes.position.count, (R.muzzle.segments[0] + 1) * (R.muzzle.segments[1] + 1));
  assert.ok(mz.attributes.aShell?.isInstancedBufferAttribute && mz.attributes.aFurK, 'its shells and its face fur kept');
  // (the nose: not the twin's ball any more; the twin keeps it)
  assert.notEqual(F.nose.geometry, F.noseFar.geometry);
  assert.equal(F.noseFar.geometry.attributes.position.count, 63);
  const names = F.face.extras.map((o) => o.name).sort();
  // (WP-ANIMALFACE2: its brow whiskers over each eye)
  assert.deepEqual(names, ['browWhiskers', 'browWhiskers', 'cornea', 'cornea', 'lips', 'nostril', 'nostril', 'whiskers']);
  // (two eyes: the iris's map, a cornea over each adding its reflection, the pupil a child of the eye, closer in close up)
  assert.equal(F.face.eyes.length, 2);
  for (const e of F.face.eyes) {
    assert.ok(e.closeMat.map, 'the iris’s texture');
    assert.ok(e.mesh.geometry.attributes.uv);
    assert.equal(e.cornea.material.blending, THREE.AdditiveBlending);
    assert.ok(e.pupil && e.pupil.parent === e.mesh, 'the pupil closes with the eye');
    assert.ok(e.pupilClose.z < e.pupilFar.z, 'on the iris, set back');
    e.mesh.geometry.computeBoundingBox();
    assert.ok(e.pupilClose.z < e.mesh.geometry.boundingBox.max.z);
  }
  // (the ears' fronts pale)
  const ear = F.catEars.map((e) => e.m).find((o) => o.geometry?.attributes?.aFurPart);
  assert.ok(ear && [...ear.geometry.attributes.aFurPart.array].includes(6));
});

test('merged: the close face its own draws, hidden past the close rungs, the eyes’ plain twins shown there', async () => {
  const { buildAnimal, mergeCreature } = await import('../src/render/animals.js');
  const { creatureFaceLod } = await import('../src/render/creatureFace.js');
  const F = buildAnimal('cat', 'tabby', 1);
  mergeCreature(F);
  assert.equal(F.faceDraws.length, 5, 'the eyes, the corneas, the whiskers, the lips and nostrils, the brow whiskers (WP-ANIMALFACE2: their own, closest rung only)');
  assert.ok(F.faceDraws.every((m) => m.visible) && F.face.twins.every((t) => t.scale.x === 0));
  const eyes = F.faceDraws.find((m) => m.material.map);
  assert.ok(eyes.geometry.attributes.uv, 'the iris’s uv merged');
  assert.equal(creatureFaceLod(F, 2), false);
  assert.ok(F.faceDraws.every((m) => !m.visible) && F.face.twins.every((t) => t.scale.x === 1));
  for (const e of F.face.eyes) assert.ok(e.pupil.position.equals(e.pupilFar));
  assert.equal(creatureFaceLod(F, 0), true);
  assert.ok(F.faceDraws.every((m) => m.visible));
  // (the ears' pale part merged)
  const parts = new Set();
  for (const m of F.shells) for (let i = 0; i < m.geometry.attributes.aFurA.count; i++) parts.add(m.geometry.attributes.aFurA.getY(i));
  assert.ok(parts.has(6));
});

test('not merged: the eyes’ ball and material swapped by the rung', async () => {
  const { buildAnimal } = await import('../src/render/animals.js');
  const { creatureFaceLod } = await import('../src/render/creatureFace.js');
  const F = buildAnimal('cat', 'black', 1);
  const e = F.face.eyes[0];
  creatureFaceLod(F, 2);
  assert.ok(e.mesh.geometry === e.farGeo && e.mesh.material === e.farMat && !e.cornea.visible);
  creatureFaceLod(F, 0);
  assert.ok(e.mesh.geometry === e.closeGeo && e.mesh.material === e.closeMat && e.cornea.visible);
});

test('the pupils by the light at the eyes: narrow in the sun, wide in the dark (the people’s pupil diameter)', async () => {
  const { buildAnimal } = await import('../src/render/animals.js');
  const { creatureFaceLight } = await import('../src/render/creatureFace.js');
  const width = (intensity) => {
    const scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight(0xffffff, intensity);
    sun.position.set(0, 2, 5);
    scene.add(sun, sun.target);
    const F = buildAnimal('cat', 'tabby', 1);
    scene.add(F.root);
    F.root.updateMatrixWorld(true);
    for (let k = 0; k < 40; k++) creatureFaceLight(F, 0.25);
    return F.pupilWide;
  };
  const bright = width(8), dark = width(0.0005);
  const W = FACE.species.cat.eye.light.wide;
  assert.ok(bright < dark, `${bright} < ${dark}`);
  assert.ok(bright >= W[0] - 1e-6 && dark <= W[1] + 1e-6);
});

test('a dog and the other species: their faces by their own data now (WP-ANIMALHEADS2, test/animalHeads2.test.js)', async () => {
  const { buildDog } = await import('../src/render/dogs.js');
  const { buildAnimal } = await import('../src/render/animals.js');
  assert.ok(buildDog('shepherd', 1).face);
  for (const sp of ['tiger', 'squirrel', 'rabbit', 'mouse']) assert.ok(buildAnimal(sp, undefined, 1).face, sp);
});

test('the close strands and the short coat never a fraction of a pixel; a short coat lies along its comb close up', async () => {
  const { furCloseGlsl } = await import('../src/render/furClose.js');
  const g = furCloseGlsl('gP', 'D', 's', 'q', 'len', 'FAR', 'L');
  assert.ok(g.includes(`smoothstep(${FUR.close.minPx[0]}, ${FUR.close.minPx[1]}, fcPx)`), 'the old cell under a pixel: the far cut');
  assert.ok(g.includes(`else if (s > ${FUR.short.solid}) discard;`), 'the grain under a pixel: solid shells');
  const tsl = read('src/render/tslFur.js');
  assert.ok(tsl.includes('smoothstep(FC0.minPx[0], FC0.minPx[1], pxCell)') && tsl.includes('s.greaterThan(SC.solid)'));
  const groom = read('src/render/furGroom.js');
  assert.ok(groom.includes('gDir += aComb.xyz * ${CLOSE_LIE.lie.toFixed(3)}') && tsl.includes('aComb.xyz.mul(lieK.add(1.2))'));
});

test('the hide’s relief by its slope: no screen derivative of the fine terms, the slope capped; the noise’s derivative right', async () => {
  const beasts = read('src/render/beasts.js');
  assert.ok(!beasts.includes('vn(vFP * vec3(40.0, 140.0, 40.0))'), 'the old lie by dFdx gone');
  assert.ok(beasts.includes('vec2(dot(rlG, dFdx(vFP)), dot(rlG, dFdy(vFP)))'));
  assert.ok(read('src/render/tslBeastShell.js').includes('vec2(dot(rlG, dFdx(vFP)), dot(rlG, dFdy(vFP)))'));
  // (vnD's derivative: the value noise's own (vn, trilinear on smoothstep), checked by differences in JS)
  const fh = (x, y, z) => {
    const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const vn = (p) => {
    const i = p.map(Math.floor), f = p.map((v, k) => v - i[k]), u = f.map((t) => t * t * (3 - 2 * t));
    const h = (a, b, c) => fh(i[0] + a, i[1] + b, i[2] + c);
    const mx = (a, b, t) => a + (b - a) * t;
    return mx(mx(mx(h(0, 0, 0), h(1, 0, 0), u[0]), mx(h(0, 1, 0), h(1, 1, 0), u[0]), u[1]), mx(mx(h(0, 0, 1), h(1, 0, 1), u[0]), mx(h(0, 1, 1), h(1, 1, 1), u[0]), u[1]), u[2]);
  };
  const vnD = (p) => {
    const i = p.map(Math.floor), f = p.map((v, k) => v - i[k]), u = f.map((t) => t * t * (3 - 2 * t)), du = f.map((t) => 6 * t * (1 - t));
    const h = (a, b, c) => fh(i[0] + a, i[1] + b, i[2] + c);
    const a = h(0, 0, 0), b = h(1, 0, 0), c = h(0, 1, 0), d = h(1, 1, 0), e = h(0, 0, 1), f1 = h(1, 0, 1), g = h(0, 1, 1), h1 = h(1, 1, 1);
    const k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + g, k6 = a - b - e + f1, k7 = -a + b + c - d + e - f1 - g + h1;
    const [x, y, z] = u;
    return [a + k1 * x + k2 * y + k3 * z + k4 * x * y + k5 * y * z + k6 * z * x + k7 * x * y * z, du[0] * (k1 + k4 * y + k6 * z + k7 * y * z), du[1] * (k2 + k5 * z + k4 * x + k7 * z * x), du[2] * (k3 + k6 * x + k5 * y + k7 * x * y)];
  };
  for (const p of [[0.3, 1.7, 2.2], [5.9, -3.1, 0.45], [12.25, 7.5, -8.8]]) {
    const D = vnD(p), e = 1e-5;
    assert.ok(Math.abs(D[0] - vn(p)) < 1e-9, 'the value vn’s');
    for (let k = 0; k < 3; k++) {
      const q = p.slice(), r = p.slice();
      q[k] += e;
      r[k] -= e;
      assert.ok(Math.abs(D[k + 1] - (vn(q) - vn(r)) / (2 * e)) < 1e-4, `d/d${'xyz'[k]} at ${p}`);
    }
  }
  assert.ok(beasts.includes('float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + g, k6 = a - b - e + f1, k7 = -a + b + c - d + e - f1 - g + h1;'));
});
