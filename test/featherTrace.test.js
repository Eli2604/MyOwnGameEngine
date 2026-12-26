// WP-FEATHERS (FEAT-197): a bird's feather cards take their snow, mud, sand and stains from its coat's trace map per
// card, as its wet already did and as the animals' fur does (render/feathers.js cardTrace, packStain; the map
// render/coatTraceFx.js, sim/coatTrace.js; the numbers rules coats.json feathers.trace).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AnimalRenderer } from '../src/render/animals.js';
import { attachCoat, detachCoat, stepCoat } from '../src/render/coatTraceFx.js';
import { feedCoat } from '../src/sim/coatTrace.js';
import { cardTrace, packStain, unpackStain, FEATHER_GLSL } from '../src/render/feathers.js';
import { FEATHER_TRACE } from '../src/sim/featherCoat.js';

/** A crow standing close to the eye, its feathers drawn as cards, its coat's map on (N 32). */
function crow() {
  const parent = new THREE.Group();
  const R = new AnimalRenderer(parent);
  R.setTier('high');
  const animals = [{ species: 'crow', p: [0, 0, 2], yaw: 0, anim: 'stand', speed: 0, size: 1, seed: 0.1 }];
  const world = { animals, time: 0, ambient: 15 };
  const sim = { world, weather: { windSpeed: 0, windDir: 0, ambient: 15 } };
  const eye = new THREE.Vector3(0, 0.5, 0);
  for (let f = 0; f < 3; f++) R.update(world, f / 30, 1 / 30, eye, sim);
  const a = animals[0], F = R.figs.get(a);
  const T = attachCoat(F, { N: 32 });
  assert.ok(T, 'a bird\'s coat map');
  F.root.updateMatrixWorld(true);
  const inv = F.root.matrixWorld.clone().invert();
  const box = new THREE.Box3().setFromObject(F.root);
  const mid = box.getCenter(new THREE.Vector3());
  const t = { v: 0.2 };
  const draw = () => R.update(world, (t.v += 1 / 30), 1 / 30, eye, sim);
  /** Each card drawn: its root in the bird's own frame and its trace (aTrace: mud, sand, snow, stain packed) and wet. */
  const cards = () => {
    const m = R.feathers.mesh, n = R.featherStats.cards;
    const TR = m.geometry.attributes.aTrace.array, S = m.geometry.attributes.aState.array, M = m.instanceMatrix.array;
    const out = [], mm = new THREE.Matrix4(), p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      mm.fromArray(M, i * 16);
      if (Math.abs(mm.determinant()) < 1e-18) continue;
      p.setFromMatrixPosition(mm).applyMatrix4(inv);
      out.push({ p: p.toArray(), wet: S[i * 4], mud: TR[i * 4], sand: TR[i * 4 + 1], snow: TR[i * 4 + 2], stain: unpackStain(TR[i * 4 + 3]) });
    }
    return out;
  };
  const local = (v) => v.clone().applyMatrix4(inv).toArray();
  return { R, a, F, T, box, mid, draw, cards, local, inv };
}

test('a stain packed in one float: its colour (darker as it dries) and its amount back', () => {
  const v = packStain([0.42, 0.03, 0.12], 0.8, 0);
  const u = unpackStain(v);
  assert.ok(Math.abs(u.amount - 0.8) < 0.01, `amount ${u.amount}`);
  assert.ok(Math.abs(u.col[0] - 0.42 ** 2.2) < 0.03 && u.col[0] > u.col[2] && u.col[2] > u.col[1], `colour ${u.col}`);
  const dry = unpackStain(packStain([0.42, 0.03, 0.12], 0.8, 1));
  assert.ok(dry.col[0] < u.col[0] * (1 - FEATHER_TRACE.stainDry * 0.7), `dried darker ${dry.col[0]} < ${u.col[0]}`);
  assert.ok(Number.isInteger(packStain([1, 1, 1], 1, 0)) && packStain([1, 1, 1], 1, 0) < 2 ** 23, 'exact in a float32');
  assert.equal(packStain([1, 0, 0], 0), 0);
  // (off the map: the bird's one value, its wet and its own snow; no mud nor stain)
  assert.deepEqual(cardTrace(null, -1, { wet: 0.3, snow: 0.6 }), [0.3, 0, 0, 0.6, 0]);
  // (the shader reads them: the attribute, its unpacking, the snow from it)
  assert.ok(FEATHER_GLSL.VERT_DECL.includes('aTrace') && FEATHER_GLSL.VERT_BEGIN.includes('vStain'));
  assert.ok(FEATHER_GLSL.FRAG_COLOUR.includes('vec2(wet, clamp(vTrace.z'), 'the snow its card\'s');
});

test('a bird splatted with mud on one wing: the mud on that wing\'s cards only; washed off; the wet drying', () => {
  const B = crow();
  // (its right side, +x, at its middle height: the folded wing there)
  B.T.map.splatAt(B.local(new THREE.Vector3(B.box.max.x, B.mid.y, B.mid.z)), { fluid: 'mud', amount: 2, radius: 0.07 });
  B.draw();
  let C = B.cards();
  const muddy = C.filter((c) => c.mud > 0.15);
  assert.ok(muddy.length > 3, `muddy cards ${muddy.length}`);
  assert.ok(muddy.every((c) => c.p[0] > 0), `all on the splatted side (x ${muddy.map((c) => c.p[0].toFixed(3)).join(' ')})`);
  assert.ok(C.filter((c) => c.p[0] < -0.02).every((c) => c.mud < 0.02), 'none on the other wing');
  // (the mud clots the barbs as wet does)
  assert.ok(muddy.every((c) => c.wet >= FEATHER_TRACE.mudClot * c.mud - 1e-6));
  const before = muddy.reduce((s, c) => s + c.mud, 0);
  // washed (wading deep, a bucket of water): the mud off, the feathers soaked
  for (let i = 0; i < 4; i++) B.T.map.wash({ k: 0.8 });
  stepCoat(B.F, 0.05);
  B.draw();
  C = B.cards();
  const after = C.filter((c) => c.p[0] > 0).reduce((s, c) => s + c.mud, 0);
  assert.ok(after < before * 0.1, `washed: mud ${after.toFixed(3)} from ${before.toFixed(3)}`);
  const wet0 = C.reduce((s, c) => s + c.wet, 0) / C.length;
  assert.ok(wet0 > 0.5, `soaked ${wet0}`);
  // drying in the warm sun, dry air
  for (let i = 0; i < 300; i++) {
    feedCoat(B.T.map, { T: 28, RH: 0.25, sun: 1, wind: [3, 0] }, null, 2);
    stepCoat(B.F, 2);
  }
  B.draw();
  C = B.cards();
  const wet1 = C.reduce((s, c) => s + c.wet, 0) / C.length;
  assert.ok(wet1 < wet0 * 0.6, `dried: wet ${wet1.toFixed(3)} from ${wet0.toFixed(3)}`);
  detachCoat(B.F);
});

test('snow on a bird\'s back: on the cards facing up, not under it; off the map its own one value', () => {
  const B = crow();
  for (let i = 0; i < 120; i++) {
    feedCoat(B.T.map, { T: -4, RH: 0.9, snow: 10, wind: [0, 0] }, null, 0.5);
    stepCoat(B.F, 0.5);
  }
  B.draw();
  const C = B.cards();
  const y = B.local(B.mid)[1];
  const top = C.filter((c) => c.p[1] > y + 0.02), low = C.filter((c) => c.p[1] < y - 0.02);
  const mean = (L) => L.reduce((s, c) => s + c.snow, 0) / Math.max(1, L.length);
  assert.ok(top.length && low.length);
  assert.ok(mean(top) > 0.05 && mean(top) > 2 * mean(low), `snow on its back ${mean(top).toFixed(3)}, under ${mean(low).toFixed(3)}`);
  assert.ok(C.some((c) => c.snow > 0.2) && C.some((c) => c.snow < 0.01), 'where it lies, not all over');
  // freed (far off): its cards take its one value's snow, the same on each
  detachCoat(B.F);
  B.a.wx = { wet: 0, snow: 0.4 };
  B.draw();
  const D = B.cards();
  assert.ok(D.length && D.every((c) => Math.abs(c.snow - 0.4) < 1e-6 && c.mud === 0), 'its one value');
});

test('a wine splat: its stain on the cards it hit, in its colour, darker as it dries', () => {
  const B = crow();
  B.T.map.splatAt(B.local(new THREE.Vector3(B.box.min.x, B.mid.y, B.mid.z)), { fluid: 'wine', amount: 2, radius: 0.07 });
  B.draw();
  const hit = B.cards().filter((c) => c.stain.amount > 0.1);
  assert.ok(hit.length > 2, `stained cards ${hit.length}`);
  assert.ok(hit.every((c) => c.stain.col[0] > c.stain.col[1] * 2), 'red');
  const r0 = hit.reduce((s, c) => s + c.stain.col[0], 0) / hit.length;
  for (let i = 0; i < 200; i++) {
    feedCoat(B.T.map, { T: 25, RH: 0.3, sun: 1 }, null, 2);
    stepCoat(B.F, 2);
  }
  B.draw();
  const D = B.cards().filter((c) => c.stain.amount > 0.05);
  assert.ok(D.length, 'the stain stays');
  const r1 = D.reduce((s, c) => s + c.stain.col[0], 0) / D.length;
  assert.ok(r1 < r0, `darker dried ${r1.toFixed(3)} < ${r0.toFixed(3)}`);
  detachCoat(B.F);
});
