import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { mat, setMaterialQuality } from '../src/render/materials.js';
import { patchesOf } from '../src/render/shaderPatch.js';

// AAA-4 and AAA-2 (PLAN3 GJ): the garments' fabric (operator/clothFigure.js: the library's material with the fibres'
// sheen, the weave's relief, the yarn's streaks, the seams and their stitching) and the skin's light (operator/shader.js:
// the terminator wrapped per channel, the red through the unbumped normal; the close rung's pores and lines).

installFakeDom();
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
const { clothMaterial, seamNearness, fabricOf, FABRICS, FABRIC_WEAVES, SEAM_REACH } = await import('../src/operator/clothFigure.js');
const { makeOperatorMaterial, SKIN_ANCHOR } = await import('../src/operator/shader.js');

const compile = (m) => {
  const lib = m.isMeshPhysicalMaterial ? THREE.ShaderLib.physical : THREE.ShaderLib.standard;
  const shader = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
  m.onBeforeCompile(shader, null);
  return shader;
};

test('the library\'s sheen: a physical material, the fibres\' rim tinted by the albedo; part of the cache key', () => {
  setMaterialQuality({ materials: { maps: 2, detail: 1 } });
  const plain = mat('fabric', { maps: false, color: 0x335577 });
  const sheen = mat('fabric', { maps: false, color: 0x335577, sheen: 0.6, sheenRough: 0.5 });
  assert.notEqual(plain, sheen);
  assert.ok(!plain.isMeshPhysicalMaterial, 'no sheen: the standard material');
  assert.ok(sheen.isMeshPhysicalMaterial);
  assert.equal(sheen.sheen, 0.6);
  assert.equal(sheen.sheenRoughness, 0.5);
  assert.ok(Math.abs(sheen.sheenColor.b - Math.sqrt(sheen.color.b)) < 1e-6, 'the albedo\'s square root');
  assert.equal(mat('fabric', { maps: false, color: 0x335577, sheen: 0.6, sheenRough: 0.5 }), sheen, 'shared');
  // (textured from the PBR library: no sheen there)
  assert.ok(!mat('fabric', { color: 0x335577, sheen: 0.6 }).sheen);
});

test('a garment\'s material: the library\'s (its kind, untextured, sheen), the fabric in its shader', () => {
  setMaterialQuality({ materials: { maps: 2, detail: 1 } });
  const g = { t: 'trousers', mat: 'denim', col: '#34425a', col2: '#ffffff', print: 'plain' };
  const m = clothMaterial(g);
  assert.equal(m.userData.matKind, 'fabric');
  assert.ok(m.isMeshPhysicalMaterial && m.sheen > 0, 'the fibres\' sheen');
  assert.equal(m.side, THREE.DoubleSide);
  assert.ok(!m.map, 'its own weave, not the PBR library\'s texture');
  // (WP-SKINNING 55bb7605c: skinned as his body is, operator/dqSkin.js, between the library's and the fabric's)
  assert.deepEqual(patchesOf(m), ['mat', 'dqSkin', 'clothFigure:157']);
  assert.equal(clothMaterial({ ...g, mat: 'leather' }).userData.matKind, 'leather');
  const U = m.userData.cloth;
  assert.equal(U.uFab.value.x, FABRIC_WEAVES.indexOf('twill'));
  assert.equal(U.uFab2.value.w, FABRICS.denim.stitch);
  const sh = compile(m);
  for (const s of ['fabW(q,fabFw,fabSd,fabSg,uMatWx.y)', 'normal=normalize(abs(fdt)*normal-sgv)', 'vSeam = aSeam', 'fabR*(1.-clW.x)']) assert.ok((sh.vertexShader + sh.fragmentShader).includes(s), s);
  // (the fabric's code after the library's (uMatWx declared before it is read in main))
  assert.ok(sh.fragmentShader.indexOf('uniform vec4 uMatWx') < sh.fragmentShader.indexOf('fabW(q,fabFw'));
  assert.ok(sh.fragmentShader.indexOf('float fabW(') < sh.fragmentShader.indexOf('fabW(q,fabFw'));
  // a wool T-shirt knitted, a wool coat woven
  assert.equal(fabricOf({ t: 'tshirt', mat: 'wool' }).weave, 'knit');
  assert.equal(fabricOf({ t: 'coat', mat: 'wool' }).weave, 'twill');
  assert.equal(fabricOf({ t: 'shirt', mat: 'unknown' }), FABRICS.cotton);
});

test('the seams: each vertex\'s nearness to its own panel\'s edge (1 on it, 0 past the reach), linear in between', () => {
  // two panels of a 5 × 5 grid each (10 cm a side), side by side in the pattern
  const N = 5, s = 0.1 / (N - 1);
  const uv = [], idx = [], panel = [];
  for (let p = 0; p < 2; p++) {
    const b = uv.length / 2;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) uv.push(p * 0.2 + i * s, j * s), panel.push(p);
    for (let j = 0; j < N - 1; j++)
      for (let i = 0; i < N - 1; i++) {
        const a = b + j * N + i;
        idx.push(a, a + 1, a + N, a + 1, a + N + 1, a + N);
      }
  }
  const D = { n: uv.length / 2, uv: Float32Array.from(uv), idx: Uint32Array.from(idx), panel: Uint8Array.from(panel) };
  const near = seamNearness(D);
  for (let p = 0; p < 2; p++)
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const v = p * N * N + j * N + i;
        const d = Math.min(i, j, N - 1 - i, N - 1 - j) * s;
        assert.ok(Math.abs(near[v] - Math.max(0, 1 - d / SEAM_REACH)) < 1e-5, `vertex ${v}: ${near[v]}`);
      }
  assert.equal(near[2 * N + 2], 0, 'the middle: past the reach');
  assert.equal(near[0], 1, 'the corner: on the edge');
  // (no triangles: nothing near a seam)
  assert.deepEqual([...seamNearness({ n: 2, uv: new Float32Array(4), idx: null })], [0, 0]);
});

test('the skin\'s light: the operator program\'s direct diffuse wrapped where it is skin; the close rung\'s pores', () => {
  assert.ok(THREE.ShaderChunk.lights_physical_pars_fragment.includes(SKIN_ANCHOR), 'three\'s line is there to replace');
  const m = makeOperatorMaterial();
  const sh = compile(m);
  const f = sh.fragmentShader;
  assert.ok(f.includes('float sSSS,sOil;vec3 sN0;'), 'declared with the oil (WP-AGESKIN added sOil; the expectation updated in WP-FIXPEOPLE)');
  assert.ok(f.includes('sIrr=mix(irradiance,'), 'the wrapped diffuse');
  assert.ok(!f.includes('#include <lights_physical_pars_fragment>'), 'the chunk in its place, patched');
  assert.ok(f.includes('sN0=bumpN(-vViewPosition,normal,'), 'the normal the red light sees: a share of the relief (WP-BODYFIX)');
  assert.ok(f.includes('pow(vec3(aoD),vec3(.55,1.,1.2)),sSSS):vec3(aoD)'), 'the occlusion warmer on skin');
  assert.ok(f.indexOf('float sSSS,') < f.indexOf('sIrr=mix('), 'declared before the light reads it');
  assert.match(f, /sSSS=1\.;/);
  assert.match(f, /vn\(p\*1100\.\+3\.\)/, 'the pores');
});
