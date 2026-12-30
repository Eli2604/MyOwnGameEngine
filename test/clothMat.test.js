// FEAT-408 (WP-CLOTHMAT, round 367): the cloths beyond the weaves by quality tier and distance: the hair-like cloths (mohair,
// angora) in the cloths' table with their fabric, scan and pile; the glitter's share of sequins and its dust (uGlt2, uGlt3) on
// both paths; the pile's shells over a garment (operator/clothPile.js: the groom's own shell material) by the tier and the
// distance; the new cloths selectable wherever cloths are chosen (the Rig's picker, the assistant, a worn object's tag).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { CLOTH_MATERIALS, CLOTH_MATERIAL_KEYS } from '../src/sim/clothPattern.js';
import { clothMaterial, FABRICS, pileLook } from '../src/operator/clothFigure.js';
import { kindDetail, kindTier, pileOf, pileShells, pileGeometry, clothKindsFrame, clothKindsClear, CLOTH_KINDS } from '../src/operator/clothPile.js';
import { normalizeGarment, garmentTagFor } from '../src/objects/garmentTag.js';
import GARMENTS from '../src/files/rules/garments.json' with { type: 'json' };

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const TIERS = ['ultra', 'high', 'medium', 'low', 'lowest'];

test('the hair-like cloths: in the table, their fabric, scan and pile from clothKinds.json', () => {
  for (const k of ['mohair', 'angora']) {
    const C = CLOTH_KINDS.hairy.cloths[k];
    assert.ok(CLOTH_MATERIALS[k], `${k} is a cloth`);
    assert.ok(CLOTH_MATERIAL_KEYS.includes(k), `${k} in the keys the pickers list`);
    assert.equal(CLOTH_MATERIALS[k].label, C.label);
    assert.equal(CLOTH_MATERIALS[k].fabric, undefined, 'the fabric is the shader\'s, not the cloth\'s');
    assert.equal(CLOTH_MATERIALS[k].pile, undefined);
    for (const f of ['stretch', 'bend', 'weight', 'friction', 'rough', 'sheen', 'thick']) assert.ok(Number.isFinite(CLOTH_MATERIALS[k][f]), `${k}.${f}`);
    assert.deepEqual(FABRICS[k], C.fabric);
    assert.ok(GARMENTS.scans.set[k], `${k}: a scan set`);
    assert.deepEqual(pileLook(k), C.pile);
    assert.ok(pileOf(k), `${k}: shells`);
  }
  assert.equal(pileLook('fauxFur'), GARMENTS.fur);
  assert.equal(pileLook('cotton'), null);
  assert.equal(pileOf('cotton'), null);
  assert.equal(pileOf('glitter'), null);
});

test('the material: a hair-like cloth\'s pile in uFur; the glitter\'s share and dust uniforms; the look before where nothing sets them', () => {
  const mo = clothMaterial({ mat: 'mohair', col: '#b89a80' }).userData.cloth;
  const P = CLOTH_KINDS.hairy.cloths.mohair.pile;
  assert.deepEqual(mo.uFur.value.toArray(), [P.hair, P.clump, P.rim, P.wet]);
  assert.deepEqual(mo.uFur2.value.toArray(), [P.dark, P.tip]);
  assert.equal(mo.uGlt.value.x, 0, 'no glitter on mohair');
  const co = clothMaterial({ mat: 'cotton', col: '#884422' }).userData.cloth;
  assert.equal(co.uFur.value.x, 0, 'no pile on cotton');
  assert.equal(co.uFur.value.w, 0, 'cotton\'s wet as before');
  const ff = clothMaterial({ mat: 'fauxFur', col: '#ddccbb' }).userData.cloth;
  assert.deepEqual(ff.uFur.value.toArray(), [GARMENTS.fur.hair, GARMENTS.fur.clump, GARMENTS.fur.rim, GARMENTS.fur.wet], 'faux fur as before');
  const gl = clothMaterial({ mat: 'glitter', col: '#c8a040' });
  const U = gl.userData.cloth, G = CLOTH_KINDS.glitter;
  assert.ok(U.uGlt.value.x > 0);
  assert.deepEqual(U.uGlt2.value.toArray(), [1, 0, G.dustSize, G.dustShare], 'every sequin, no dust, till the rig sets them');
  assert.deepEqual(U.uGlt3.value.toArray(), [GARMENTS.glitter.tilt * G.dustTilt, GARMENTS.glitter.sharp * G.dustSharp]);
  assert.ok(gl.customProgramCacheKey().startsWith('cloth-v9'));
  // the GLSL: the share by a hash of the sequin's cell, the dust's own cells; its port the same
  const lib = gl.isMeshPhysicalMaterial ? THREE.ShaderLib.physical : THREE.ShaderLib.standard;
  const sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
  gl.onBeforeCompile(sh, null);
  assert.ok(sh.fragmentShader.includes('step(clH(cell+87.3),uGlt2.x)'), 'the share of the sequins');
  assert.ok(sh.fragmentShader.includes('float fd=uGlt.y*uGlt2.z;') && sh.fragmentShader.includes('step(d1,uGlt2.w)'), 'the dust');
  for (const k of ['uGlt2', 'uGlt3']) assert.ok(sh.uniforms[k], `${k} bound`);
  const TSL = read('src/render/tslCloth.js');
  assert.match(TSL, /ref\('uGlt2', 'vec4'\)/);
  assert.match(TSL, /ref\('uGlt3', 'vec2'\)/);
  assert.match(TSL, /step\(clH\(cell\.add\(87\.3\)\), Glt2\.x\)/);
  assert.match(TSL, /step\(d1, Glt2\.w\)/);
});

test('by tier: each tier draws less than the one above it, and every tier differs from its neighbours', () => {
  const at = TIERS.map((t) => kindDetail(t, 0.5, true));
  for (let i = 1; i < at.length; i++) {
    for (const k of ['glitter', 'dust', 'shells', 'near']) assert.ok(at[i][k] <= at[i - 1][k], `${TIERS[i]}.${k} <= ${TIERS[i - 1]}.${k}`);
    assert.ok(['glitter', 'dust', 'shells'].some((k) => at[i][k] !== at[i - 1][k]), `${TIERS[i]} differs from ${TIERS[i - 1]}`);
  }
  assert.ok(at[0].shells > 0 && at[0].dust > 0 && at[0].glitter === 1, 'ultra: all of it');
  assert.equal(at[4].glitter, 0, 'lowest: the satin\'s sheen only');
  assert.equal(kindTier('nonsense'), CLOTH_KINDS.tiers.medium, 'medium where none is set');
  assert.deepEqual(kindDetail(undefined, 0.5), kindDetail('medium', 0.5));
});

test('by distance: the shells and the dust only within the tier\'s near and on his close meshes, the sequins fading far off', () => {
  const R = CLOTH_KINDS.rungs, T = CLOTH_KINDS.tiers.ultra;
  assert.equal(kindDetail('ultra', T.near + 0.01).shells, 0);
  assert.equal(kindDetail('ultra', T.near + 0.01).dust, 0);
  assert.equal(kindDetail('ultra', 0.5, false).shells, 0, 'not on his far meshes');
  assert.equal(kindDetail('ultra', 0.5).shells, T.shells);
  const mid = kindDetail('ultra', T.near * (1 - R.fade / 2));
  assert.ok(mid.shells >= 2 && mid.shells < T.shells, `fewer shells as he goes: ${mid.shells}`);
  assert.equal(kindDetail('ultra', R.glitterNear).glitter, 1);
  assert.equal(kindDetail('ultra', R.glitterFar).glitter, 0);
  const g = kindDetail('ultra', (R.glitterNear + R.glitterFar) / 2).glitter;
  assert.ok(g > 0 && g < 1);
  for (const k of ['fauxFur', 'mohair', 'angora']) {
    assert.equal(pileShells(pileOf(k), 0), 0);
    assert.ok(pileShells(pileOf(k), 3) >= 2);
  }
  assert.ok(pileShells(pileOf('fauxFur'), 8) > pileShells(pileOf('mohair'), 8), 'the fur\'s pile deeper than mohair\'s halo');
});

/** A garment-like skinned geometry: a box with an index, skin and a drape's look. */
function garmentGeo() {
  const g = new THREE.BoxGeometry(0.3, 0.5, 0.2, 2, 2, 2);
  const n = g.attributes.position.count;
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(n * 4), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 4 ? 0 : 1)), 4));
  return g;
}

test('the pile\'s geometry: the garment\'s attributes shared, the groom shells\' fields made, the strands out and combed down', () => {
  const geo = garmentGeo(), P = pileOf('fauxFur');
  const g = pileGeometry(geo, P, '#806040', 3);
  assert.ok(g.isInstancedBufferGeometry);
  for (const k of ['position', 'normal', 'skinIndex', 'skinWeight']) assert.equal(g.attributes[k], geo.attributes[k], `${k} shared`);
  assert.equal(g.index, geo.index);
  const n = geo.attributes.position.count, A = g.attributes.aHairA.array, D = g.attributes.aHairDir.array, N = geo.attributes.normal.array;
  assert.equal(A.length, n * 4);
  for (let i = 0; i < n; i++) {
    assert.ok(A[i * 4] > P.len * 0.8 && A[i * 4] < P.len * 1.2, 'its length');
    assert.ok(Math.abs(A[i * 4 + 1] - P.dens) < 1e-6, 'its density (a Float32)');
    const d = [D[i * 4], D[i * 4 + 1], D[i * 4 + 2]];
    assert.ok(Math.abs(Math.hypot(...d) - 1) < 1e-5, 'a unit way');
    assert.ok(d[0] * N[i * 3] + d[1] * N[i * 3 + 1] + d[2] * N[i * 3 + 2] > 0.2, 'out of the cloth');
    // (on a side that stands up, the comb leans the strand down)
    if (Math.abs(N[i * 3 + 1]) < 0.1) assert.ok(d[1] < 0, 'combed down');
  }
  const C0 = g.attributes.aRoot.array, C1 = g.attributes.aTip.array;
  assert.ok(C0[0] < C1[0], 'the root darker than the tip');
  assert.equal(pileGeometry(new THREE.BufferGeometry(), P, '#fff'), null);
});

test('each frame: the glitter\'s uniforms and the pile\'s shells by the tier and his distance; taken off with his clothes', () => {
  const bone = new THREE.Bone(), skel = new THREE.Skeleton([bone]);
  const person = new THREE.Group();
  const item = (mat, i) => {
    const g = { t: 'coat', mat, col: '#8a6a4a' };
    const m = new THREE.SkinnedMesh(garmentGeo(), clothMaterial(g));
    person.add(m);
    m.bind(skel, new THREE.Matrix4());
    return { g, i, mesh: m, mat: m.material, wet: 0.3 };
  };
  const rig = { fig: { detail: true, skel }, on: true, items: [item('fauxFur', 0), item('glitter', 1), item('cotton', 2)] };
  clothKindsFrame(rig, 0.5, 'ultra');
  const [fur, glt, cot] = rig.items;
  assert.ok(fur.pile?.visible, 'the fur\'s pile drawn close up on ultra');
  assert.equal(fur.pile.parent, person);
  assert.equal(fur.pile.geometry.instanceCount, pileShells(pileOf('fauxFur'), CLOTH_KINDS.tiers.ultra.shells) - 1);
  assert.equal(fur.pile.material.userData.hair.uShells.value, fur.pile.geometry.instanceCount);
  assert.equal(fur.pile.material.userData.hair.uFurWx.value.x, 0.3, 'wet as its garment');
  assert.equal(fur.pile.castShadow, false);
  assert.equal(cot.pile, undefined, 'no pile on cotton');
  assert.equal(glt.pile, undefined);
  const U = glt.mat.userData.cloth.uGlt2.value;
  assert.equal(U.x, 1);
  assert.equal(U.y, CLOTH_KINDS.tiers.ultra.dust);
  assert.equal(cot.mat.userData.cloth.uGlt2.value.y, 0, 'not glitter: untouched');
  // the same pile again next frame (not made again)
  const p0 = fur.pile, n0 = p0.geometry.instanceCount;
  clothKindsFrame(rig, 0.5, 'ultra');
  assert.equal(fur.pile, p0);
  // a lower tier: fewer shells, less glitter
  clothKindsFrame(rig, 0.5, 'medium');
  assert.equal(fur.pile, p0, 'the same pile, its count changed');
  assert.ok(fur.pile.geometry.instanceCount < n0, 'fewer shells on medium');
  assert.equal(glt.mat.userData.cloth.uGlt2.value.y, 0, 'no dust on medium');
  assert.equal(glt.mat.userData.cloth.uGlt2.value.x, CLOTH_KINDS.tiers.medium.glitter);
  // low, far, his far meshes, his garment hidden: none
  clothKindsFrame(rig, 0.5, 'low');
  assert.equal(fur.pile.visible, false, 'low: no shells');
  clothKindsFrame(rig, 10, 'ultra');
  assert.equal(fur.pile.visible, false, 'far: no shells');
  rig.fig.detail = false;
  clothKindsFrame(rig, 0.5, 'ultra');
  assert.equal(fur.pile.visible, false, 'his far meshes: no shells');
  rig.fig.detail = true;
  fur.mesh.visible = false;
  clothKindsFrame(rig, 0.5, 'ultra');
  assert.equal(fur.pile.visible, false, 'its garment not drawn (simulated, painted): no shells');
  fur.mesh.visible = true;
  clothKindsFrame(rig, 0.5, 'ultra');
  assert.ok(fur.pile.visible);
  // a blade's cut: the pile's index follows the garment's
  const idx = new THREE.BufferAttribute(new Uint32Array([0, 1, 2]), 1);
  fur.mesh.geometry.setIndex(idx);
  clothKindsFrame(rig, 0.5, 'ultra');
  assert.equal(fur.pile.geometry.index, idx);
  clothKindsClear(rig);
  assert.equal(fur.pile, null);
  assert.ok(!person.children.some((m) => m.userData.pile), 'taken off');
  assert.ok(fur.mesh.geometry.attributes.position, 'the garment keeps its own attributes');
});

test('selectable wherever cloths are chosen: the Rig\'s picker, the assistant, a worn object\'s tag', () => {
  // the Rig's 👕 Cloth picker lists the table
  assert.match(read('src/rig/clothPanel.js'), /for \(const k of CLOTH_MATERIAL_KEYS\) mat\.add\(new Option\(CLOTH_MATERIALS\[k\]\.label/);
  // the assistant's dressAgent names every cloth
  assert.match(read('src/editor/assistantTools.js'), /material: str\(`Cloth \(\$\{CLOTH_MATERIAL_KEYS\.join\(', '\)\}\)\.`\)/);
  // a worn object's tag keeps them and reads them from a piece's name
  for (const k of ['glitter', 'fauxFur', 'mohair', 'angora', 'voile']) assert.equal(normalizeGarment({ kind: 'top', cloth: k }).cloth, k);
  assert.equal(normalizeGarment({ kind: 'top', cloth: 'nonsense' }).cloth, 'wool');
  assert.equal(garmentTagFor('Sequin dress').cloth, 'glitter');
  assert.equal(garmentTagFor('Lamé gown').cloth, 'glitter');
  assert.equal(garmentTagFor('Faux fur coat').cloth, 'fauxFur');
  assert.equal(garmentTagFor('Mohair scarf').cloth, 'mohair');
  assert.equal(garmentTagFor('Angora shirt').cloth, 'angora');
  assert.equal(garmentTagFor('Silk shirt').cloth, 'silk');
});
