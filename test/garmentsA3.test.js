import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { templateGarment, normalizeCloth, layered, CLOTH_MATERIALS, clothOpen } from '../src/sim/clothPattern.js';
import { drapeCloth, drapeGarment, coverOfDrapes, joinCover, clothStrain, eigSym2, bodyDistance, growOf } from '../src/sim/clothDrape.js';
import { layersPreset } from '../src/sim/bodyLayers.js';
import GARMENTS from '../src/files/rules/garments.json' with { type: 'json' };

/**
 * AAA A3 (WP-GARMENTS; AAA-4, AAA-9): the skin under a closed garment cut at the joins of his body (the hip, the
 * armpit, the inside of the elbow), the fabrics' CC0 scans in the material library, the wrinkles from the cloth's
 * strain, the sheer cloths, the boots' shell fitted to his build. Numbers: src/files/rules/garments.json.
 */
installFakeDom();
const { clothMaterial, drapeGeometry, FABRICS, fabricKeyOf, fabricScan, liveStrain } = await import('../src/operator/clothFigure.js');

const url = (p) => new URL('../' + p, import.meta.url);
const coverOf = (keys, join = GARMENTS.skinMask) => {
  const C = normalizeCloth({ g: keys.map((k) => (typeof k === 'string' ? templateGarment(k) : k)) });
  const D = drapeCloth(C);
  return coverOfDrapes(layered(C).map((g, i) => ({ g, D: D[i] })), { margin: 0.03, bearings: 12, band: 0.02, armBand: 0.05, gap: 8, join });
};

test('the skin at the joins under one cloth is cut: the hip, the armpit, the inside of the elbow; nothing under sheer cloth', () => {
  const before = coverOf(['tshirt', 'trousers'], null);
  const after = coverOf(['tshirt', 'trousers']);
  // (the trousers' legs fail all round at the crotch: before, the skin from there to the hip was drawn)
  assert.ok(before.legs[1] < 0.9, `the legs' run stopped at the crotch: ${before.legs[1].toFixed(2)}`);
  assert.ok(after.legs[1] >= after.trunk[1] - 1e-9, `the leg's skin cut up to the trunk's top: ${after.legs[1].toFixed(2)}`);
  // (the sleeve fails all round under the armhole: before, the arm's first quarter was drawn)
  assert.ok(before.arms[0] > 0.2, `the sleeve's run started past the shoulder: ${before.arms[0].toFixed(2)}`);
  assert.equal(after.arms[0], -1, 'the arm cut from the shoulder');
  assert.ok(Math.abs(after.arms[1] - before.arms[1]) < 1e-9, 'the sleeve still ends where it did');
  // (a shirt over trousers: its sleeve stood off the inside of the elbow over ten bands; the upper arm was drawn)
  const shirt = coverOf(['shirt', 'trousers']);
  assert.ok(shirt.arms[0] < 0 && shirt.arms[1] > 1.8, `the long sleeve covers the whole arm: ${shirt.arms.map((v) => v.toFixed(2))}`);
  // a skirt cuts no legs; a top with no sleeves no arms
  const skirt = coverOf(['skirt', 'tshirt']);
  assert.deepEqual(skirt.legs, [0, 0]);
  const dress = coverOf(['dress']);
  assert.deepEqual(dress.arms, [0, 0]);
  // nothing covered by a sheer cloth (his skin is seen through it)
  const sheer = coverOf([templateGarment('shirt', { mat: 'chiffon' })]);
  assert.deepEqual([sheer.legs, sheer.arms, sheer.trunk], [[0, 0], [0, 0], [0, 0]]);
  // joinCover itself: no trunk, nothing joined; a gap too wide at the hip, not joined
  const C = { legs: [0.1, 0.6], arms: [0.3, 0.5], trunk: [0, 0], feet: 0 };
  assert.deepEqual(joinCover(C, GARMENTS.skinMask), C);
  assert.deepEqual(joinCover({ ...C, trunk: [0.9, 1.4] }, GARMENTS.skinMask).legs, [0.1, 0.6]);
});

test('the sheer cloths: voile, organza, chiffon and gauze, each with its openness and fabric; drawn see-through', () => {
  for (const k of ['voile', 'organza', 'chiffon', 'gauze']) {
    assert.ok(CLOTH_MATERIALS[k], k);
    assert.ok(clothOpen(k) > 0.3 && clothOpen(k) < 0.9, `${k}: open ${clothOpen(k)}`);
    assert.ok(FABRICS[k]?.weave, `${k}: its fabric`);
    assert.equal(normalizeCloth({ g: [templateGarment('shirt', { mat: k })] }).g[0].mat, k, `${k}: kept by a garment`);
    const m = clothMaterial({ ...templateGarment('dress'), mat: k });
    assert.ok(m.transparent, `${k}: blended`);
    assert.equal(m.userData.cloth.uOpen.value.x, clothOpen(k));
  }
  for (const k of ['cotton', 'denim', 'wool', 'leather']) {
    assert.equal(clothOpen(k), 0, k);
    assert.ok(!clothMaterial({ ...templateGarment('shirt'), mat: k }).transparent, `${k}: opaque`);
  }
});

test('the fabrics’ CC0 scans: in the material library’s sets, credited, under 15 MB; the procedural weave in node', async () => {
  const M = JSON.parse(readFileSync(url('assets/textures/manifest.json'), 'utf8'));
  let bytes = 0;
  const sets = new Set(Object.values(GARMENTS.scans.set));
  for (const s of sets) {
    const e = M[s];
    assert.ok(e, `${s}: in the manifest`);
    assert.equal(e.license, 'CC0 1.0', s);
    assert.match(e.src, /^(ph|acg):/, `${s}: Poly Haven or ambientCG`);
    assert.ok(e.tile > 0.1 && e.tile < 1, `${s}: a fabric's tile (m) ${e.tile}`);
    for (const f of ['albedo.jpg', 'nh.jpg', 'arm.jpg']) {
      assert.ok(existsSync(url(`assets/textures/${s}/${f}`)), `${s}/${f}`);
      if (s.startsWith('fabric')) bytes += statSync(url(`assets/textures/${s}/${f}`)).size;
    }
  }
  assert.ok(bytes < 15 * 1048576, `the fabric scans ${(bytes / 1048576).toFixed(1)} MB`);
  const credits = readFileSync(url('assets/CREDITS.md'), 'utf8');
  for (const s of sets) assert.ok(credits.includes(M[s].src.split(':')[1]), `${s}: credited`);
  // every fabric (FABRICS' keys) has a set; the garment asks for its own
  for (const k of Object.keys(FABRICS)) assert.ok(GARMENTS.scans.set[k], `${k}: a scan named`);
  assert.equal(fabricKeyOf(templateGarment('tshirt', { mat: 'wool' })), 'woolKnit');
  assert.equal(fabricKeyOf(templateGarment('jacket', { mat: 'denim' })), 'denim');
  // (node: no manifest fetched, the procedural fabric stands in)
  assert.equal(await fabricScan('denim'), null);
  const m = clothMaterial(templateGarment('jacket', { mat: 'denim' }));
  assert.equal(m.userData.cloth.uScan.value.x, 0, 'no scan in node: the procedural weave');
});

test('the wrinkles from the cloth’s strain: across the way it is squeezed, none where it lies as cut', () => {
  const E = eigSym2(2, 1, 2);
  assert.ok(Math.abs(E.lmin - 1) < 1e-9 && Math.abs(E.lmax - 3) < 1e-9);
  assert.ok(Math.abs(E.x + E.y) < 1e-9 && Math.abs(Math.hypot(E.x, E.y) - 1) < 1e-9, 'its least eigenvector (1, −1)/√2');
  assert.deepEqual([eigSym2(3, 0, 1).x, eigSym2(3, 0, 1).y], [0, 1]);
  // a square of cloth (two triangles), as cut, squeezed to 70 % along x, pulled to 130 % along y
  const quad = (sx, sy) => ({ n: 4, uv: Float32Array.from([0, 0, 0.1, 0, 0.1, 0.1, 0, 0.1]), pos: Float32Array.from([0, 0, 0, 0.1 * sx, 0, 0, 0.1 * sx, 0.1 * sy, 0, 0, 0.1 * sy, 0]), idx: Uint32Array.from([0, 1, 2, 0, 2, 3]) });
  const flat = clothStrain(quad(1, 1), GARMENTS.wrinkle);
  assert.ok(flat.every((v, i) => i % 3 !== 0 || v === 0), 'as cut: no wrinkles');
  const sq = clothStrain(quad(0.7, 1), GARMENTS.wrinkle);
  assert.ok(sq[0] > 0.99, `squeezed 30 %: full (${sq[0]})`);
  assert.ok(sq[1] > 0.99, 'its way the pattern’s x (cos 2θ 1)');
  const pulled = clothStrain(quad(1, 1.3), GARMENTS.wrinkle);
  assert.ok(pulled[0] > 0.5 && pulled[1] > 0.99, `pulled along y: ridges along it, across x (${pulled[0].toFixed(2)})`);
  // on a real drape: some of a shirt wrinkles, not all of it full
  const [D] = drapeCloth(normalizeCloth({ g: [templateGarment('shirt')] }));
  const S = clothStrain(D, GARMENTS.wrinkle);
  let some = 0, full = 0;
  for (let i = 0; i < D.n; i++) (some += S[i * 3] > 0.01 ? 1 : 0), (full += S[i * 3] > 0.9 ? 1 : 0);
  assert.ok(some > D.n * 0.2 && full < D.n * 0.3, `a shirt: ${some} wrinkled, ${full} full of ${D.n}`);
  // its geometry carries it (aStr); live, it is taken again from where the cloth lies
  const g = drapeGeometry(D, { bones: [] });
  assert.equal(g.attributes.aStr.itemSize, 3);
  const live = { D, liveMesh: { geometry: { attributes: { aStr: { array: new Float32Array(D.n * 3), needsUpdate: false } }, index: null } } };
  const squeezed = D.pos.map((v, i) => (i % 3 === 0 ? v * 0.8 : v));
  assert.ok(liveStrain(live, squeezed, 1 / 30), 'the first step takes it');
  assert.ok(!liveStrain(live, squeezed, 1 / 30), 'then not again within liveEvery');
  assert.ok(live.liveMesh.geometry.attributes.aStr.needsUpdate);
});

test('the boots’ shell: on his build’s feet and calves, its leather in metres, fitted to the body as drawn', () => {
  for (const k of ['bodybuilder', 'heavy']) {
    const L = layersPreset(k), grow = growOf(L);
    const D = drapeGarment(templateGarment('boots'), { L });
    let inside = 0;
    for (let i = 0; i < D.n; i++) if (bodyDistance([D.pos[i * 3], D.pos[i * 3 + 1], D.pos[i * 3 + 2]], grow) < 0.001) inside++;
    // (the toe's cap and sole points only; before, the average man's boots: 50–60 inside these calves)
    assert.ok(inside <= 14, `${k}: ${inside} of the boots' vertices in him`);
    assert.equal(D.shell, 'feet');
    assert.ok(D.edges.length > 0, 'its edges: the fit spreads its push along them');
    assert.ok(Math.max(...D.uv) > 0.3 && Math.max(...D.uv) < 0.7, 'round and down in metres');
  }
});
