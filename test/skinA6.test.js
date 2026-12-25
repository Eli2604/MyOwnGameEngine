// FEAT-341 (AAA A6): skin and eyes. The curvature bake, the pre-integrated table, the SSS kernel, the tier switches, the
// wrinkles' weights from the ICT shapes, and the chunks spliced into the operator's program and MakeHuman's eye material.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { preIntegratedTable, vertexCurvature, bakeCurvature, wrinkleFromShapes, skinTier, A6_UNIFORM, SSS_STATE, SKIN_RULES, splice, A6_SPLICES, mhEyeShader } from '../src/operator/skinA6.js';
import { sssKernel, SkinSSSPass, installSkinSSS, stageSkinSSS } from '../src/render/skinSSS.js';
import { makeOperatorMaterial, makeOperatorHeadMaterial } from '../src/operator/shader.js';
import { QUALITY_PRESETS, QUALITY_LEVELS, LIVE } from '../src/render/quality.js';
import { patchShader } from '../src/render/shaderPatch.js';
import { matUnique } from '../src/render/materials.js';

const sphere = (r, w = 48, h = 32) => {
  const g = new THREE.SphereGeometry(r, w, h);
  return { pos: g.getAttribute('position').array, nrm: g.getAttribute('normal').array, idx: g.index.array };
};

test('the curvature from the mesh: a sphere of radius r has 1/r everywhere; smaller spheres curve more', () => {
  for (const r of [0.01, 0.05, 0.2]) {
    const S = sphere(r), k = vertexCurvature(S.pos, S.nrm, S.idx);
    // (the poles' fans aside: the bulk within a few per cent)
    const mid = Array.from(k).sort((a, b) => a - b)[k.length >> 1];
    assert.ok(Math.abs(mid - 1 / r) / (1 / r) < 0.05, `r ${r}: ${mid} against ${1 / r}`);
  }
  const b = bakeCurvature(sphere(0.002).pos, sphere(0.002).nrm, sphere(0.002).idx);
  assert.ok(Math.max(...b) <= SKIN_RULES.preIntegrated.cMax + 1e-6, 'clamped to the table');
  const plane = new THREE.PlaneGeometry(1, 1, 4, 4);
  const p = bakeCurvature(plane.getAttribute('position').array, plane.getAttribute('normal').array, plane.index.array);
  assert.ok(p.every((v) => v === 0.5), 'flat: the least, never 0 (0 is "not baked")');
});

test('the pre-integrated table: flat is N.L; curved, the light reaches past the terminator, red the furthest', () => {
  const R = { ...SKIN_RULES.preIntegrated, width: 33, height: 9, steps: 120 };
  const T = preIntegratedTable(R);
  const at = (x, y, c) => T[(y * R.width + x) * 3 + c];
  const nlX = (nl) => Math.round(((nl + 1) / 2) * (R.width - 1));
  for (const nl of [-0.5, 0, 0.5, 1]) for (let c = 0; c < 3; c++) assert.ok(Math.abs(at(nlX(nl), 0, c) - Math.max(nl, 0)) < 1e-6);
  const top = R.height - 1, x0 = nlX(0), xn = nlX(-0.125);
  assert.ok(at(x0, top, 0) > 0.02, `red lit at the terminator on a curved patch (${at(x0, top, 0)})`);
  assert.ok(at(xn, top, 0) > at(xn, top, 1) && at(xn, top, 1) >= at(xn, top, 2), 'past it, red over green over blue');
  assert.ok(at(xn, top, 0) > at(xn, 2, 0), 'more on a tighter curve');
  for (let i = 0; i < T.length; i++) assert.ok(T[i] >= 0 && T[i] <= 1.0001, 'within 0..1');
  // (lit full on, nearly all of it)
  assert.ok(at(R.width - 1, top, 0) > 0.9 && at(R.width - 1, top, 2) > 0.95);
});

test('the separable kernel: each channel sums to 1, symmetric, red the widest', () => {
  for (const n of [17, 25]) {
    const K = sssKernel(n);
    for (let c = 0; c < 3; c++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += K[i * 4 + c];
      assert.ok(Math.abs(s - 1) < 1e-5, `channel ${c} sums to ${s}`);
    }
    for (let i = 0; i < n; i++) {
      assert.ok(Math.abs(K[i * 4 + 3] + K[(n - 1 - i) * 4 + 3]) < 1e-6, 'offsets mirrored');
      assert.ok(Math.abs(K[i * 4] - K[(n - 1 - i) * 4]) < 1e-6, 'weights mirrored');
    }
    const m = (n - 1) / 2;
    assert.equal(K[m * 4 + 3], 0, 'the middle at 0');
    assert.ok(K[m * 4] < K[m * 4 + 1] && K[m * 4 + 1] < K[m * 4 + 2], 'red keeps the least in the middle (spreads the furthest)');
    // (offsets closer together near the middle)
    assert.ok(K[(m + 1) * 4 + 3] - K[m * 4 + 3] < K[(n - 1) * 4 + 3] - K[(n - 2) * 4 + 3]);
  }
});

test('the tier switches: SSS on high and ultra only, pre-integration everywhere; the uniform follows the tier and the pass', () => {
  const T = Object.fromEntries(QUALITY_LEVELS.map((L) => [L, QUALITY_PRESETS[L].figureLadder]));
  assert.ok(T.ultra.sss > 0 && T.high.sss > 0 && T.ultra.sss >= T.high.sss);
  for (const L of ['medium', 'low', 'lowest']) assert.equal(T[L].sss, 0, L);
  for (const L of QUALITY_LEVELS) assert.ok(T[L].skinShade >= 1, `${L}: pre-integrated`);
  assert.equal(T.high.skinShade, 3);
  assert.ok(T.high.eyeShade === 2 && T.lowest.eyeShade < 2);
  assert.deepEqual(skinTier(T.high, true).toArray(), [3, 2, 1, 0]);
  assert.deepEqual(skinTier(T.medium, true).toArray().slice(2, 3), [0], 'no mask without the pass on its tier');
  const was = LIVE.figureLadder;
  try {
    LIVE.figureLadder = T.ultra;
    SSS_STATE.active = true;
    assert.equal(A6_UNIFORM.value.z, 1);
    SSS_STATE.active = false;
    assert.equal(A6_UNIFORM.value.z, 0);
    LIVE.figureLadder = T.lowest;
    assert.equal(A6_UNIFORM.value.x, T.lowest.skinShade);
  } finally {
    LIVE.figureLadder = was;
    SSS_STATE.active = false;
  }
});

test('the wrinkles from the ICT expression shapes: the larger side, times its factor', () => {
  const names = ['browInnerUp_L', 'browInnerUp_R', 'mouthSmile_L', 'mouthSmile_R', 'noseSneer_L', 'noseSneer_R', 'browDown_L', 'browDown_R', 'jawOpen'];
  const w = new Float32Array(names.length);
  assert.deepEqual(Array.from(wrinkleFromShapes(w, names)), [0, 0, 0, 0]);
  w[1] = 1; // (browInnerUp_R)
  w[2] = 0.5; // (mouthSmile_L)
  w[5] = 0.4; // (noseSneer_R)
  w[8] = 1; // (jawOpen: none)
  const o = wrinkleFromShapes(w, names), W = SKIN_RULES.wrinkleShapes;
  assert.ok(Math.abs(o[0] - W.browUp.browInnerUp) < 1e-6);
  assert.ok(Math.abs(o[1] - 0.5 * W.smile.mouthSmile) < 1e-6);
  assert.ok(Math.abs(o[2] - 0.4 * W.lipUp.noseSneer) < 1e-6);
  assert.equal(o[3], 0);
});

test('the chunks: spliced into the operator program at their anchors (a missing anchor throws)', () => {
  assert.throws(() => splice('nothing here', A6_SPLICES.fn), /anchor not found/);
  const m = makeOperatorMaterial();
  const L = THREE.ShaderLib.physical;
  const sh = { uniforms: THREE.UniformsUtils.clone(L.uniforms), vertexShader: L.vertexShader, fragmentShader: L.fragmentShader };
  m.onBeforeCompile(sh, {});
  const fs = sh.fragmentShader, full = fs.replace(/#include <(\w+)>/g, (_, k) => THREE.ShaderChunk[k] ?? '');
  for (const k of ['uniform vec4 uA6;', 'a6Pores(h,ax,lip)', 'a6EyeUV(vUV)', 'a6EyeAfter(er)', 'bUp=max(bUp,uWrk.x)', 'sSpO=mix', 'indirectSpecular*=aoD*sSpO', 'gl_FragColor.a=', 'a6N=normalize(vNormal)', 'float wl=exp('])
    assert.ok(fs.includes(k), k);
  assert.ok(full.includes('a6PreInt(sl0,sl)'), 'the pre-integrated diffuse in the light');
  assert.ok(full.includes('PhysicalMaterial a6m=material'), 'the two lobes');
  assert.ok(!full.includes('vec3 specularBRDF = BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );\n\t#ifdef'), 'the single lobe replaced');
  assert.ok(fs.indexOf('a6N=normalize(vNormal)') < fs.indexOf('surf();if('), 'the view normal before the surface');
  assert.ok(sh.vertexShader.includes('attribute float aCurv;') && sh.vertexShader.includes('vCurv=aCurv;'));
  assert.equal(sh.uniforms.uA6, A6_UNIFORM);
  assert.equal(sh.uniforms.uPreInt.value.image.width, SKIN_RULES.preIntegrated.width);
  // (every variable initialised: the globals A6 adds)
  assert.match(fs, /vec3 a6N=vec3\(0\.,0\.,1\.\);float sSpO=1\.;/);
  const h = makeOperatorHeadMaterial(m);
  assert.notEqual(h.userData.U.uWrk, m.userData.U.uWrk, 'the head its own wrinkle weights');
  assert.equal(h.userData.U.uA6, m.userData.U.uA6, 'the tier shared');
});

test('MakeHuman\'s eye: its own material patched (the cornea shell out, the iris refracted, the cornea\'s roughness)', () => {
  const map = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  const mat = matUnique('organic', { map, color: '#ffffff', rough: 0.15, metal: 0, vary: 0, settle: 0 });
  patchShader(mat, 'mhEye:a6', mhEyeShader);
  const L = THREE.ShaderLib[mat.type === 'MeshPhysicalMaterial' ? 'physical' : 'standard'];
  const sh = { uniforms: THREE.UniformsUtils.clone(L.uniforms), vertexShader: L.vertexShader, fragmentShader: L.fragmentShader };
  mat.onBeforeCompile(sh, {});
  assert.ok(sh.fragmentShader.includes('discard;') && sh.fragmentShader.includes('refract(-V,a6Nv'));
  assert.ok(sh.fragmentShader.includes('roughnessFactor=mix('));
  assert.equal(sh.uniforms.uA6, A6_UNIFORM);
});

test('the SSS pass: two blurs, its kernel by the tier, outside the post chain\'s file (inserted after the scene)', () => {
  const P = new SkinSSSPass();
  assert.equal(P.needsSwap, false, 'writes back into the frame (the depth the next passes read stays the scene\'s)');
  const was = LIVE.figureLadder;
  try {
    LIVE.figureLadder = QUALITY_PRESETS.high.figureLadder;
    assert.equal(P.enabled, true);
    assert.equal(P.kernelN(), QUALITY_PRESETS.high.figureLadder.sss);
    LIVE.figureLadder = QUALITY_PRESETS.medium.figureLadder;
    assert.equal(P.enabled, false, 'off below high');
    P.enabled = false;
    LIVE.figureLadder = QUALITY_PRESETS.ultra.figureLadder;
    assert.equal(P.enabled, false, 'switched off by hand stays off');
  } finally {
    LIVE.figureLadder = was;
  }
  // (the editor stage: off below high, the stage draws as before; made once a stage)
  const stage = {};
  const SS = stageSkinSSS(stage);
  assert.equal(stageSkinSSS(stage), SS);
  LIVE.figureLadder = QUALITY_PRESETS.medium.figureLadder;
  assert.equal(SS.draw(null, null, new THREE.PerspectiveCamera(), 4, 4), false);
  LIVE.figureLadder = was;
  SS.dispose();
  let drawn = 0;
  const passes = [{ name: 'render', render: () => drawn++ }, { name: 'overlay' }];
  const post = { renderPass: passes[0], composer: { passes, insertPass(p, i) { passes.splice(i, 0, p); } } };
  const S = installSkinSSS(post);
  assert.equal(passes[1], S);
  assert.equal(installSkinSSS(post), S, 'once');
  passes[0].render();
  assert.equal(drawn, 1, 'the scene still drawn, the switch taken first');
  for (const k of ['perspectiveDepthToViewZ', 'uK[', 'uFollow']) assert.ok(S.hMat.fragmentShader.includes(k), k);
  P.dispose();
  S.dispose();
});
