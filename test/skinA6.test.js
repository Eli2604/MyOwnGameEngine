// FEAT-341 (AAA A6): skin and eyes. The curvature bake, the pre-integrated table, the SSS kernel, the tier switches, the
// wrinkles' action units from the ICT shapes (WP-FACEFOLDS: faceWrinkles.js foldAUs), and the chunks spliced into the operator's program and MakeHuman's eye material.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { preIntegratedTable, vertexCurvature, bakeCurvature, bakeThin, bakeSkin, A6_MASK, skinTier, A6_UNIFORM, SSS_STATE, SKIN_RULES, splice, A6_SPLICES, mhEyeShader } from '../src/operator/skinA6.js';
import { sssKernel, SkinSSSPass, installSkinSSS, stageSkinSSS } from '../src/render/skinSSS.js';
import { makeOperatorMaterial, makeOperatorHeadMaterial } from '../src/operator/shader.js';
import { QUALITY_PRESETS, QUALITY_LEVELS, LIVE } from '../src/render/quality.js';
import { patchShader } from '../src/render/shaderPatch.js';
import { foldAUs, FOLD_AUS, WRINKLES } from '../src/operator/faceWrinkles.js';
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

test('the thinness (WP-SKIN7): two sheets back to back a few mm apart thin, far apart or alone not, another part\'s behind it not', () => {
  const T = SKIN_RULES.transmission;
  // (two 4 × 4 cm sheets, the front facing +z, the back -z, d apart)
  const sheets = (d, idB = 1) => {
    const pos = [], nrm = [], ids = [];
    for (const [z, nz, id] of [[0, 1, 1], [-d, -1, idB]])
      for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) pos.push(i * 0.005 - 0.02, j * 0.005 - 0.02, z), nrm.push(0, 0, nz), ids.push(id);
    return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), ids: new Float32Array(ids) };
  };
  const mid = 4 * 9 + 4; // (the front sheet's middle vertex)
  const thin = sheets(T.thin[0] * 0.8), mids = sheets((T.thin[0] + T.thin[1]) / 2), thick = sheets(T.thin[1] * 1.5);
  assert.equal(bakeThin(thin.pos, thin.nrm, thin.ids)[mid], 1, 'thinner than thin[0]: 1');
  const m = bakeThin(mids.pos, mids.nrm, mids.ids)[mid];
  assert.ok(m > 0.3 && m < 0.7, `half way: about a half (${m})`);
  assert.equal(bakeThin(thick.pos, thick.nrm, thick.ids)[mid], 0, 'thicker than thin[1]: 0');
  const other = sheets(T.thin[0] * 0.8, 22);
  assert.equal(bakeThin(other.pos, other.nrm, other.ids)[mid], 0, 'another part behind (an eye, a tooth): not counted');
  assert.equal(bakeThin(other.pos, other.nrm)[mid], 1, 'without ids: any');
  // (a sphere: nothing behind within reach on a head-sized one)
  const S = sphere(0.09);
  assert.ok(bakeThin(S.pos, S.nrm).every((v) => v === 0));
  // (interleaved with the curvature: aCurv's two numbers)
  const k = bakeSkin(S.pos, S.nrm, S.idx);
  assert.equal(k.length, (S.pos.length / 3) * 2);
  assert.ok(Math.abs(k[2 * 100] - bakeCurvature(S.pos, S.nrm, S.idx)[100]) < 1e-6 && k[2 * 100 + 1] === 0);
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

test('the wrinkles\' action units from the ICT expression shapes: each side its own, times its factor (WP-FACEFOLDS)', () => {
  const names = ['browInnerUp_L', 'browInnerUp_R', 'mouthSmile_L', 'mouthSmile_R', 'noseSneer_L', 'noseSneer_R', 'browDown_L', 'browDown_R', 'jawOpen'];
  const w = new Float32Array(names.length), A = (k, s) => FOLD_AUS.indexOf(k) * 2 + s;
  assert.deepEqual(Array.from(foldAUs(w, names)), new Array(14).fill(0));
  w[1] = 1; // (browInnerUp_R)
  w[2] = 0.5; // (mouthSmile_L)
  w[5] = 0.4; // (noseSneer_R)
  w[8] = 1; // (jawOpen: none)
  const o = foldAUs(w, names), S = WRINKLES.folds.shapes;
  assert.ok(Math.abs(o[A('inner', 1)] - S.inner.browInnerUp) < 1e-6 && o[A('inner', 0)] === 0, 'the inner brow his right only');
  assert.ok(Math.abs(o[A('smile', 0)] - 0.5 * S.smile.mouthSmile) < 1e-6 && o[A('smile', 1)] === 0, 'the smile his left only');
  assert.ok(Math.abs(o[A('nose', 1)] - 0.4 * S.nose.noseSneer) < 1e-6 && o[A('nose', 0)] === 0, 'the nose wrinkler his right only');
  assert.equal(o[A('down', 0)] + o[A('down', 1)], 0);
  assert.equal(SKIN_RULES.wrinkleShapes, undefined, 'the old table gone (face.json wrinkles.folds.shapes)');
});

test('the chunks: spliced into the operator program at their anchors (a missing anchor throws)', () => {
  assert.throws(() => splice('nothing here', A6_SPLICES.fn), /anchor not found/);
  const m = makeOperatorMaterial();
  const L = THREE.ShaderLib.physical;
  const sh = { uniforms: THREE.UniformsUtils.clone(L.uniforms), vertexShader: L.vertexShader, fragmentShader: L.fragmentShader };
  m.onBeforeCompile(sh, {});
  const fs = sh.fragmentShader, full = fs.replace(/#include <(\w+)>/g, (_, k) => THREE.ShaderChunk[k] ?? '');
  for (const k of ['uniform vec4 uA6;', 'a6Pores(h,ax,lip)', 'a6EyeUV(vUV)', 'a6EyeAfter(er)', 'uniform vec4 uWrk[3];', 'vec4 wS=h.x>0.?uWrk[0]:uWrk[1],wC=uWrk[2];', 'sSpO=mix', 'indirectSpecular*=aoD*sSpO', 'gl_FragColor.a=', 'a6N=normalize(vNormal)', 'float wl=exp('])
    assert.ok(fs.includes(k), k);
  assert.ok(full.includes('a6PreInt(sl0,sl)'), 'the pre-integrated diffuse in the light');
  assert.ok(full.includes('PhysicalMaterial a6m=material'), 'the two lobes');
  assert.ok(!full.includes('vec3 specularBRDF = BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );\n\t#ifdef'), 'the single lobe replaced');
  assert.ok(fs.indexOf('a6N=normalize(vNormal)') < fs.indexOf('surf();if('), 'the view normal before the surface');
  assert.ok(sh.vertexShader.includes('attribute vec2 aCurv;') && sh.vertexShader.includes('vCurv=vec4(clamp(max(aCurv.x>0.?aCurv.x:'), 'curvature and thinness (WP-SKIN7; its table row at the vertex: WP-GPUNECKHAIR; WP-SKINTONE: the light through tinted in yzw, the floor without the SSS)');
  assert.ok(sh.vertexShader.includes('vPig=mix(textureLod(uPig,') && sh.vertexShader.includes('uniform vec4 uHb[5];'), 'WP-SKINTONE: his pigments\' colour at the vertex');
  assert.ok(fs.includes('vec3 t=vPig;') && !fs.includes('lin(uSkin.a>0.?uSkin.rgb:vec3(.80,.58,.45))'), 'WP-SKINTONE: the skin\'s tone his pigments\', not an RGB');
  assert.ok(fs.includes('return vCurv.yzw*pow('), 'WP-SKINTONE: the light through tinted by his pigments (vertex stage)');
  assert.ok(full.includes('a6PreInt(sl0,sl)+a6Tr(directLight.direction,geometryNormal,geometryViewDir)'), 'the light through the thin parts, per direct light');
  assert.ok(fs.includes(',vCurv.x),0.)'), 'the curvature its x (the table\'s row, from the vertex stage)');
  assert.equal(sh.uniforms.uA6, A6_UNIFORM);
  assert.equal(sh.uniforms.uPreInt.value.image.width, SKIN_RULES.preIntegrated.width);
  // (every variable initialised: the globals A6 adds)
  assert.match(fs, /vec3 a6N=vec3\(0\.,0\.,1\.\);float sSpO=1\.;/);
  const h = makeOperatorHeadMaterial(m);
  assert.notEqual(h.userData.U.uWrk, m.userData.U.uWrk, 'the head its own wrinkle weights');
  assert.equal(h.userData.U.uWrk.value.length, 12, 'three vec4s: his left, his right, the middle (WP-FACEFOLDS)');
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
  // (WP-SKIN7: the highlight kept out of the blur: the skin's alpha minus its specular share, the blurs take the colour
  // less it, the down blur blended so the share comes back sharp from the frame; one program both ways)
  assert.ok(A6_MASK.includes('totalSpecular') && A6_MASK.includes('gl_FragColor.a=a6F>=0.?-clamp('), 'the share in the alpha, negative');
  for (const k of ['vec3 dif(vec4 s)', 'if(uV==1)discard;', 'sssOk(dif(c))']) assert.ok(S.hMat.fragmentShader.includes(k), k);
  assert.equal(S.hMat.blending, THREE.CustomBlending);
  S.setBlend(true);
  assert.ok(S.hMat.blendEquation === THREE.SubtractEquation && S.hMat.blendSrc === THREE.OneFactor && S.hMat.blendDst === THREE.DstAlphaFactor, 'down: blurred - frame × its alpha');
  assert.ok(S.hMat.blendSrcAlpha === THREE.OneFactor && S.hMat.blendDstAlpha === THREE.ZeroFactor, 'its alpha the pass\'s (1)');
  S.setBlend(false);
  assert.ok(S.hMat.blendEquation === THREE.AddEquation && S.hMat.blendDst === THREE.ZeroFactor, 'across: as if not blended');
  assert.equal(S.hMat.blending, THREE.CustomBlending, 'the same blending both ways (no second program)');
  P.dispose();
  S.dispose();
});
