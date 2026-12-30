// WP-HUMANLABFIX (round 357, FEAT-454; the lead's shots of human.html's dog): the coat blocky and square close up and over
// its eyes; the dog framed far too close. render/furClose.js (the close strands, the face's short fur), the shells that use
// it (render/dogs.js, render/animals.js, render/beasts.js and their WebGPU ports), ui/humanLabCreature.js frameBounds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import FUR from '../src/files/rules/fur.json' with { type: 'json' };
import LAB from '../src/files/rules/humanLabUx.json' with { type: 'json' };
import { FUR_CLOSE, FUR_FACE, FUR_CLOSE_GLSL, furCloseGlsl, shortFaceFur } from '../src/render/furClose.js';
import { buildDog } from '../src/render/dogs.js';
import { buildAnimal, mergeCreature } from '../src/render/animals.js';
import { frameBounds } from '../src/ui/humanLabCreature.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('the rules: the close rung within far, its cells finer, its strands inside their cells; the face\'s short fur', () => {
  const C = FUR.close;
  assert.equal(FUR_CLOSE, C);
  assert.ok(C.near > 0 && C.far > C.near, 'near before far');
  assert.ok(C.px[1] > C.px[0] && C.px[0] > 0);
  assert.ok(C.fine > 1 && Number.isInteger(C.fine), 'finer than the far cells, nesting in them (WP-FURCLOSE2)');
  // (the ball about its jittered point stays inside its cell: no straight cut edge)
  assert.ok(C.r + C.jitter / 2 <= 0.5, `r ${C.r} + jitter/2 ${C.jitter / 2}`);
  assert.ok(C.taper > 0.5 && C.taper < 1, 'a point at its tip, not nothing');
  assert.ok(C.soft > 0 && C.soft < 1);
  const F = FUR.face;
  assert.equal(FUR_FACE, F);
  assert.ok(F.eye[1] > F.eye[0] && F.nose[1] > F.nose[0]);
  assert.ok(F.min > 0 && F.min < F.card && F.card <= 1);
});

test('the GLSL: the close cut wraps the old one, which stays as it was far off', () => {
  const far = 'if (vShell > 0.01 && len < vShell * 0.92 + 0.06) discard;';
  const s = furCloseGlsl('gP', '220.0', 'vShell', 'q', 'len', far);
  assert.ok(s.includes(far), 'the far cut kept');
  // (WP-FURCLOSE2: the rung by the old cell's hash, not a pixel's dither; the strand's coverage)
  assert.match(s, /smoothstep\(1\.6, 2\.6, length\(vViewPosition\)\) > fcH\(fcQ0 \+ 7\.7\)/);
  assert.match(s, /fcStrand\(gP, fcS, fcFine \? fcPf : fcPf \/ 2\.0, vShell, q, len\)/);
  assert.match(FUR_CLOSE_GLSL, /float fcStrand\(vec3 gP, float S, float w, float s, out vec3 q, out float len\)/);
  // (fur.json's numbers in the text: the rung's near in the cut (WP-FURCLOSE2), the taper in the strand)
  assert.ok(s.includes(String(FUR_CLOSE.near)) && FUR_CLOSE_GLSL.includes(String(FUR_CLOSE.taper)));
  // (each shell coat uses it and keeps its old cut text: the far goldens unchanged)
  const dogs = read('src/render/dogs.js'), animals = read('src/render/animals.js'), beasts = read('src/render/beasts.js');
  for (const [name, src] of [['dogs', dogs], ['animals', animals], ['beasts', beasts]]) {
    assert.ok(src.includes('${FUR_CLOSE_GLSL}'), `${name}: the functions`);
    assert.ok(src.includes('furCloseGlsl('), `${name}: the cut`);
  }
  assert.ok(dogs.includes("'if (vShell > 0.01 && len < vShell * 0.92 + 0.06) discard;'"));
  assert.ok(animals.includes("'if (vShell > 0.01 && (len < vShell * 0.92 + 0.06 || vShell > 1.05 - fineS)) discard;'"));
  // (the WebGPU ports too)
  // (WP-FURCLOSE3: with the fur's length there, for the short coat)
  assert.match(read('src/render/tslFur.js'), /const FC = furCloseTsl\(gP, D, vShell, q, len, L\);/);
  assert.match(read('src/render/tslBeastShell.js'), /const FC = furCloseTsl\(cp, float\(1\), vShell, q, len, vHair\.x\);/);
  assert.match(read('src/render/tslFur.js'), /FN\('uFur', 'float'\)\.mul\(attribute\('aFurK', 'float'\)\)/);
});

const furOf = (F) => {
  const out = [];
  F.root.traverse((o) => o.isInstancedMesh && o.geometry.attributes.aFurK && out.push(o));
  return out;
};

test('a dog\'s fur short round its eyes and its nose, as long as before elsewhere; carried into the merged coat and its cards', () => {
  const F = buildDog('shepherd');
  assert.ok(F.faceFur, 'shortened as built');
  assert.equal(F.faceFur.eyes.length, 2);
  const eyeZ = F.faceFur.eyes[0].c[2];
  assert.ok(F.faceFur.nose && F.faceFur.nose[2] > eyeZ, 'the nose ahead of the eyes');
  let short = 0, full = 0, least = 1;
  const v = new THREE.Vector3(), inv = new THREE.Matrix4().copy(F.root.matrixWorld).invert(), m = new THREE.Matrix4();
  for (const o of furOf(F)) {
    const K = o.geometry.attributes.aFurK, P = o.geometry.attributes.position;
    m.multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < K.count; i++) {
      const k = K.getX(i);
      least = Math.min(least, k);
      v.fromBufferAttribute(P, i).applyMatrix4(m);
      if (k < 0.6) short++;
      // (the body behind the head: as long as it was)
      if (v.z < eyeZ - 0.3) assert.equal(k, 1, 'the body\'s fur untouched');
      else full++;
    }
  }
  assert.ok(short > 10, `${short} vertices short`);
  assert.ok(least >= FUR_FACE.min - 1e-6, 'never under face.min');
  assert.ok(full > 0);
  // (the merged coat: its length × the share, kept for the cards)
  const lens = [];
  for (const o of furOf(F)) lens.push(o.material.userData.fur.furLen);
  mergeCreature(F);
  const g = F.shells[0].geometry, GR = g.userData.groomRest, A = g.attributes.aFurA;
  assert.ok(GR.face && GR.face.length === A.count);
  let fewer = 0;
  for (let i = 0; i < A.count; i++) if (GR.face[i] < 1) (fewer++, assert.ok(A.getX(i) < Math.max(...lens)));
  assert.equal(fewer, [...GR.face].filter((x) => x < 1).length);
  assert.ok([...GR.face].some((x) => x < FUR_FACE.card), 'some vertices with no card');
  assert.match(read('src/render/coatCards.js'), /face\[i\] < FUR_FACE\.card \? null : byPart\(i\)/);
});

test('a cat and a tiger too (the parted animals); a creature with no eyes left as it was', () => {
  for (const sp of ['cat', 'tiger']) {
    const F = buildAnimal(sp);
    assert.ok(F?.faceFur, `${sp}: shortened`);
    assert.ok(furOf(F).some((o) => [...o.geometry.attributes.aFurK.array].some((k) => k < 1)), sp);
  }
  const root = new THREE.Group();
  assert.equal(shortFaceFur({ root, eyes: [] }), false);
});

test('the lab\'s dog framed by its own bounds: its head further than the man\'s head distance, its whole body further still', () => {
  const cam = new THREE.PerspectiveCamera(24, 1280 / 800, 0.05, 50);
  const F = buildDog('shepherd');
  F.root.updateMatrixWorld(true);
  const head = frameBounds(new THREE.Box3().setFromObject(F.head), cam, LAB.creature.frame.head);
  const body = frameBounds(new THREE.Box3().setFromObject(F.root), cam, LAB.creature.frame.body);
  assert.ok(head.dist > 0.62 * 1.4, `head ${head.dist.toFixed(2)} m (the man's head 0.62 m)`);
  assert.ok(body.dist > head.dist * 2, `body ${body.dist.toFixed(2)} m`);
  // (the head's box within the view's height at that distance: its fill)
  const box = new THREE.Box3().setFromObject(F.head), h = box.getSize(new THREE.Vector3()).y;
  const viewH = 2 * Math.tan((cam.fov * Math.PI) / 360) * (head.dist - 0.5 * Math.min(box.getSize(new THREE.Vector3()).x, box.getSize(new THREE.Vector3()).z));
  assert.ok(h / viewH <= LAB.creature.frame.head.fill + 1e-6, `${(h / viewH).toFixed(2)} of the view's height`);
  // (human.html: the bar one column, Focus on in it)
  const html = read('human.html');
  assert.match(html, /#bar \{ position: fixed; left: 8px; top: 8px; z-index: 1000; display: flex; flex-direction: column;/);
  assert.match(html, /max-width: min\(520px, calc\(100vw - 330px\)\)/);
  assert.match(html, /if \(headBox\) headBox\.after\(focusBox\);/);
});
