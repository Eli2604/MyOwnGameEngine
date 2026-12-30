import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {
  ssrConfig, ssrMarch, ssrMarchHiZ, ssrHiZBuild, hizLevelCount, ssrBlendWeight, ssrDetail, ssrDetailEncode, reflect3, dot3,
  SSR_TIERS, SSR_RULES, SSR_TRACE, SSR_HIZ_BUILD, SSR_BLEND_GLSL, SSR_BLEND_UNIFORMS, SSR_BLEND_SEA_GLSL, SSR_BLEND_TRACE_UNIFORMS, SSR_MAX_HIZ, SSR_BLEND_MAX_STEPS, SSRPass, ssrBlendPatch,
  ssrHitOK, SSR_COMPOSITE, SSR_GUARD_GLSL,
} from '../src/render/ssr.js';
import { velocityFragment, ssrOwn, MAT_AT } from '../src/render/velocity.js';
import { QUALITY_LEVELS, QUALITY_PRESETS } from '../src/render/quality.js';

// WP-SSR2 (AAA-14, round 259): the min-depth chain and the hierarchical march (against the linear one on the same
// synthetic depth buffer as test/ssr.test.js), the tiers' choice of march, the normal map's detail in the material
// output and the trace, the blended surfaces' own trace (the window glass, the sea) and the copy it reads.

const src = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

/* ---------------------------------------------------------- a synthetic depth buffer ---------------------------------------------------------- */

// (test/ssr.test.js's: the eye at the origin looking down -z, 60° square, a 256² depth buffer; the floor at y = -1.5
// and, unless left out, a wall across at z = -12; the chain's first level at half of it, 128²)
const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 500);
cam.updateMatrixWorld();
cam.updateProjectionMatrix();
const RES = 256;
const HALF = RES / 2;
const project = (Q) => {
  const v = new THREE.Vector3(...Q).applyMatrix4(cam.projectionMatrix);
  if (Q[2] >= 0) return null;
  return [v.x * 0.5 + 0.5, v.y * 0.5 + 0.5];
};
function depthBuffer({ wall = true, pole = null } = {}) {
  return (uv) => {
    const u = (Math.min(RES - 1, Math.floor(uv[0] * RES)) + 0.5) / RES;
    const v = (Math.min(RES - 1, Math.floor(uv[1] * RES)) + 0.5) / RES;
    const d = new THREE.Vector3(u * 2 - 1, v * 2 - 1, 0.5).applyMatrix4(cam.projectionMatrixInverse).normalize();
    let best = Infinity;
    if (d.y < 0) best = Math.min(best, -1.5 / d.y);
    if (wall && d.z < 0) best = Math.min(best, -12 / d.z);
    if (pole && d.z < 0) {
      const t = pole.z / d.z;
      const x = d.x * t;
      if (Math.abs(x - pole.x) < pole.w) best = Math.min(best, t);
    }
    return Number.isFinite(best) ? d.z * best : null;
  };
}
/** The chain of a depth buffer: its first level the nearest distance of the 2 × 2 full-resolution texels under each texel (SSR_HIZ_BUILD's uMode 0). */
function chainOf(sceneZ) {
  return ssrHiZBuild({
    W: HALF,
    H: HALF,
    depth: (x, y) => {
      let m = Infinity;
      for (let j = 0; j < 2; j++)
        for (let i = 0; i < 2; i++) {
          const z = sceneZ([(2 * x + i + 0.5) / RES, (2 * y + j + 0.5) / RES]);
          if (z != null) m = Math.min(m, -z);
        }
      return m;
    },
  });
}
const unit = (a) => {
  const l = Math.hypot(...a);
  return a.map((x) => x / l);
};
const T = SSR_TIERS.high;
const near = cam.near;

/* ---------------------------------------------------------------- the tiers ---------------------------------------------------------------- */

test('the tiers: the hierarchical march on high and ultra (the linear one kept as the fallback), the blended surfaces\' trace with it', () => {
  for (const L of QUALITY_LEVELS) {
    const c = ssrConfig(QUALITY_PRESETS[L].ssr, { taa: true });
    if (!c.on) {
      assert.equal(c.hiz, false, `${L}: off, no chain`);
      assert.equal(c.blend, false, `${L}: off, no blended trace`);
      continue;
    }
    assert.ok(['hiz', 'linear'].includes(QUALITY_PRESETS[L].ssr.march), `${L}: a march named`);
    assert.equal(c.hiz, QUALITY_PRESETS[L].ssr.march === 'hiz', L);
    assert.ok(c.hizIters > 0 && c.hizIters <= SSR_MAX_HIZ, `${L}: cells to visit`);
    assert.ok(c.steps > 0, `${L}: the linear march's numbers kept (the fallback)`);
    assert.equal(c.blend, true, `${L}: the glass and the sea traced`);
    assert.ok(c.blendSteps > 0 && c.blendSteps <= SSR_BLEND_MAX_STEPS && c.blendDist > 0, L);
  }
  assert.ok(SSR_TIERS.ultra.hizIters >= SSR_TIERS.high.hizIters && SSR_TIERS.ultra.blendSteps >= SSR_TIERS.high.blendSteps);
  // (fewer cells than the linear march's samples and halvings: the reason to have it)
  assert.ok(SSR_TIERS.high.hizIters < SSR_TIERS.high.steps + SSR_TIERS.high.refine);
  assert.ok(SSR_TIERS.ultra.hizIters < SSR_TIERS.ultra.steps + SSR_TIERS.ultra.refine);
  // the fallback: a tier marching linearly, or without the TAA (off altogether)
  assert.equal(ssrConfig({ ...SSR_TIERS.high, march: 'linear' }).hiz, false);
  assert.equal(ssrConfig(SSR_TIERS.high, { taa: false }).hiz, false);
  assert.equal(ssrConfig(SSR_TIERS.high, { taa: false }).blend, false);
  assert.equal(ssrConfig({ ...SSR_TIERS.high, hizIters: 999 }).hizIters, SSR_MAX_HIZ);
});

/* ---------------------------------------------------------------- the chain ---------------------------------------------------------------- */

test('the chain: each level the nearest of what is under it, odd sizes included (no texel left out), the sky stored as far', () => {
  for (const [W, H] of [[16, 8], [13, 7], [5, 9], [1, 1]]) {
    const z = Array.from({ length: W * H }, (_, k) => (k * 7919) % 97 + 1 + (k % 5 === 0 ? Infinity : 0));
    const chain = ssrHiZBuild({ W, H, depth: (x, y) => z[y * W + x], levels: 7 });
    assert.equal(chain.length, hizLevelCount(W, H, 7), `${W}×${H}: its levels`);
    chain.forEach((lv, L) => {
      assert.deepEqual([lv.w, lv.h], [Math.max(1, W >> L), Math.max(1, H >> L)], `${W}×${H} level ${L}: three's sizes`);
      // (a level's texel covers 2^L first-level texels a side, the last ones the rest of the row or column)
      for (let y = 0; y < lv.h; y++)
        for (let x = 0; x < lv.w; x++) {
          const x0 = x << L, y0 = y << L;
          const x1 = x === lv.w - 1 ? W : (x + 1) << L, y1 = y === lv.h - 1 ? H : (y + 1) << L;
          let m = SSR_RULES.hiz.sky;
          for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) m = Math.min(m, Number.isFinite(z[j * W + i]) ? z[j * W + i] : SSR_RULES.hiz.sky);
          assert.equal(lv.z[y * lv.w + x], m, `${W}×${H} level ${L} texel ${x}, ${y}`);
        }
    });
  }
  assert.equal(hizLevelCount(960, 540), Math.min(SSR_RULES.hiz.levels, 10));
  assert.ok(SSR_RULES.hiz.sky <= 65504, 'the sky fits a half float');
});

/* ---------------------------------------------------------------- the march ---------------------------------------------------------------- */

test('the hierarchical march finds the wall where the linear one does, in fewer fetches; the short ray and no wall miss', () => {
  const sceneZ = depthBuffer();
  const hiz = chainOf(sceneZ);
  for (const P of [[0, -1.5, -6], [-2, -1.5, -5], [1.2, -1.5, -8]]) {
    const R = reflect3(unit(P), [0, 1, 0]);
    const O = [P[0], P[1] + SSR_RULES.march.bias, P[2]];
    const lin = ssrMarch({ O, R, project, sceneZ, steps: T.steps, refine: T.refine, maxDist: T.maxDist });
    const h = ssrMarchHiZ({ O, R, project, near, hiz, sceneZ, maxDist: T.maxDist, iters: T.hizIters });
    assert.equal(lin.hit, true, `${P}: the linear march's hit`);
    assert.equal(h.hit, true, `${P}: the hierarchical march's hit (${h.iters} cells)`);
    assert.ok(Math.hypot(h.uv[0] - lin.uv[0], h.uv[1] - lin.uv[1]) < 4 / HALF, `${P}: the same point (${h.uv} vs ${lin.uv})`);
    assert.ok(Math.abs(h.t - lin.t) < 0.6, `${P}: the same distance (${h.t} vs ${lin.t})`);
    assert.ok(h.err >= 0 && h.err < h.th, `${P}: within the thickness`);
    assert.ok(h.iters <= T.hizIters && h.iters < T.steps + T.refine, `${P}: ${h.iters} cells against ${T.steps + T.refine} samples`);
  }
  const P = [0, -1.5, -6];
  const R = reflect3(unit(P), [0, 1, 0]);
  const O = [0, -1.47, -6];
  const noWall = depthBuffer({ wall: false });
  assert.equal(ssrMarchHiZ({ O, R, project, near, hiz: chainOf(noWall), sceneZ: noWall, maxDist: T.maxDist, iters: T.hizIters }).hit, false, 'no wall: the probe\'s reflection stays');
  assert.equal(ssrMarchHiZ({ O, R, project, near, hiz, sceneZ, maxDist: 3, iters: T.hizIters }).hit, false, 'a short ray falls short of the wall');
});

test('the hierarchical march: a pole off the ray\'s line is passed; behind a pole that hides the wall\'s point is no hit on it; a ray to the eye cut at the near plane', () => {
  const P = [0, -1.5, -6];
  const R = reflect3(unit(P), [0, 1, 0]);
  const O = [0, -1.47, -6];
  const pole = depthBuffer({ pole: { x: 0.6, z: -9, w: 0.1 } });
  const h = ssrMarchHiZ({ O, R, project, near, hiz: chainOf(pole), sceneZ: pole, maxDist: T.maxDist, iters: T.hizIters });
  assert.equal(h.hit, true);
  assert.ok(h.t > 5.5, 'the wall, not the pole');
  const hide = depthBuffer({ pole: { x: 0, z: -3, w: 0.1 } });
  const hidden = ssrMarchHiZ({ O, R, project, near, hiz: chainOf(hide), sceneZ: hide, maxDist: T.maxDist, iters: SSR_MAX_HIZ });
  assert.equal(hidden.hit, false, 'behind the pole is not the pole');
  // a ray back toward the eye: cut short of the near plane, never projected from behind it
  const back = ssrMarchHiZ({ O: [0, 0, -2], R: [0, 0, 1], project, near, hiz: chainOf(depthBuffer()), maxDist: T.maxDist, iters: T.hizIters });
  assert.equal(back.hit, false);
});

/* ---------------------------------------------------------------- the detail ---------------------------------------------------------------- */

test('the normal map\'s detail: none leaves the depth\'s normal as it is; a bend comes back in the trace, square to it; too much is refused', () => {
  const N = unit([0.2, 0.9, 0.3]);
  assert.deepEqual(ssrDetailEncode([0, 0]), [128, 128], 'none: 128');
  assert.deepEqual(ssrDetail(N, [128, 128]), N, 'none: the depth\'s normal');
  const d = [0.12, -0.08];
  const Nd = ssrDetail(N, ssrDetailEncode(d));
  assert.ok(Math.abs(Math.hypot(...Nd) - 1) < 1e-9);
  assert.ok(Math.sign(Nd[0] - N[0]) === 1 && Math.sign(Nd[1] - N[1]) === -1, 'bent the way the map bent it');
  assert.ok(dot3(Nd, N) > 0.95 && dot3(Nd, N) < 0.9999, 'a small bend');
  assert.equal(ssrDetail(N, [128, 128], 0).join(), N.join(), 'strength 0: as WP-SSR');
  // a normal seen nearly edge-on: the bend's z (from x and y, to stay square to it) would turn it past ~78°: as it is
  const edge = unit([1, 0, 0.06]);
  assert.deepEqual(ssrDetail(edge, [0, 128]), edge);
  assert.ok(SSR_RULES.detail.range > 0 && SSR_RULES.detail.range <= 1);
});

test('the scene\'s draw writes the detail in the material output\'s B and A; a blended surface with its own trace writes \'not traced\' under it', () => {
  const FS = (body, pre = '') => `#version 300 es\n${pre}\nlayout(location = 0) out highp vec4 pc_fragColor;\n#define gl_FragColor pc_fragColor\nvoid main() {\n${body}\n}`;
  const lit = velocityFragment(FS(`vec3 normal = vec3(0.0, 0.0, 1.0); vec3 nonPerturbedNormal = normal;\nPhysicalMaterial material;\n${MAT_AT}\ngl_FragColor = vec4(1.0);`, '#define OPAQUE'), true);
  assert.ok(lit.includes('highp vec2 velDet = vec2(0.0);'), 'declared, none by default');
  assert.ok(lit.indexOf('velDet = ( normal - velNp ).xy /') > lit.indexOf(MAT_AT), 'after the normal is final');
  assert.match(lit, /velNp = dot\( normal, nonPerturbedNormal \) < 0\.0 \? -nonPerturbedNormal : nonPerturbedNormal/, 'a flipped normal (the rooms\' light) is no detail');
  assert.match(lit, /\(128\.0 \+ 127\.0 \* clamp\(velDet, -1\.0, 1\.0\)\) \/ 255\.0/);
  assert.match(lit, /#elif defined\( SSR_OWN \)\n\tvelMat = vec4\(0\.0, 0\.0, 128\.0 \/ 255\.0, 1\.0\);/);
  const m = ssrOwn(new THREE.MeshStandardMaterial({ transparent: true }));
  assert.ok('SSR_OWN' in m.defines);
  for (const [f, k] of [['render/windows.js', 'ssrOwn(m)'], ['render/ocean.js', 'ssrOwn(m)']]) assert.ok(src(f).includes(k), `${f}: ${k}`);
  // (the voxel windows' glass, opaque quads of the rooms' patch: traced as glass, not as the room's plaster)
  assert.match(src('render/buildingTrim.js'), /#ifdef VEL_MAT\s*\n\s*\/\/[^\n]*\n\s*velRough = uRoomL\.w; velMetal = 0\.0; velDet = vec2\( 0\.0 \);/);
});

/* ---------------------------------------------------------------- the shaders ---------------------------------------------------------------- */

test('the shaders: the trace walks the chain where the tier has it, bends its normal by the detail; the chain\'s build; the numbers from the rules', () => {
  for (const k of ['bool hizTrace(', 'texelFetch(tHiZ, cell, L)', 'if (uHiZ.x > 0.5) hizTrace(O, R, hs, hitT);', 'else for (int i = 1; i <= MAX_STEPS; i++)', 'ssrDetail(Ng, mm.ba)', 'uDetail', `#define MAX_HIZ ${SSR_MAX_HIZ}`, `#define DET_RANGE ${SSR_RULES.detail.range}`]) assert.ok(SSR_TRACE.includes(k), k);
  // (a candidate confirmed by the full-resolution depth, as the linear march samples it)
  assert.ok(/float d = ssrDepth\(huv\);/.test(SSR_TRACE));
  for (const k of ['uMode < 0.5', 'texelFetch(tDepth', 'texelFetch(tPrev', '(sz.x & 1) == 1', `#define SKY ${SSR_RULES.hiz.sky}`]) assert.ok(SSR_HIZ_BUILD.includes(k), k);
  for (const k of ['vec4 ssrBlendV(vec3 P, vec3 N)', 'vec3 ssrOverV(', 'vec3 ssrOverW(', 'uSsrB.x < 0.5', 'textureLod(tSsrBDepth', 'textureLod(tSsrBColor', `#define SSRB_MAX ${SSR_BLEND_MAX_STEPS}`, `#define SSRB_BIAS ${SSR_RULES.blended.bias}`]) assert.ok(SSR_BLEND_GLSL.includes(k), k);
  // (its names its own: nothing of the trace's that a material's program might have too)
  assert.ok(!/\bssrAt\b|\bssrView\b|#define F_SCREEN/.test(SSR_BLEND_GLSL));
  const sh = { uniforms: {}, fragmentShader: 'uniform mat4 viewMatrix;\nvoid main() {\n}' };
  ssrBlendPatch(sh);
  assert.ok(sh.fragmentShader.indexOf('vec4 ssrBlendV') < sh.fragmentShader.indexOf('void main() {'));
  for (const k of Object.keys(SSR_BLEND_UNIFORMS)) assert.equal(sh.uniforms[k], SSR_BLEND_UNIFORMS[k], `${k}: the shared uniform`);
});

test('(WP-DARKWALLS) the sea\'s trace reads its refraction\'s copy (uWBehind, uWBehindDepth): no samplers of its own; the glass keeps its two', () => {
  assert.ok(SSR_BLEND_SEA_GLSL.includes('textureLod(uWBehindDepth, q, 0.0).r') && SSR_BLEND_SEA_GLSL.includes('textureLod(uWBehind, h, 0.0).rgb'));
  assert.ok(!/tSsrB|sampler/.test(SSR_BLEND_SEA_GLSL), 'no sampler declared or read but the copy the sea has');
  assert.ok(SSR_BLEND_GLSL.includes('uniform sampler2D tSsrBColor;') && SSR_BLEND_GLSL.includes('uniform highp sampler2D tSsrBDepth;'));
  // (the same trace but for the names)
  assert.equal(SSR_BLEND_SEA_GLSL.replace(/\/\/ \(the copy: [^\n]*\n/, '').replaceAll('uWBehindDepth', 'tSsrBDepth').replaceAll('uWBehind', 'tSsrBColor'), SSR_BLEND_GLSL.replace('uniform sampler2D tSsrBColor;\nuniform highp sampler2D tSsrBDepth;\n', ''));
  for (const k of Object.keys(SSR_BLEND_TRACE_UNIFORMS)) assert.equal(SSR_BLEND_TRACE_UNIFORMS[k], SSR_BLEND_UNIFORMS[k], `${k}: shared with the glass\'s`);
  assert.ok(!('tSsrBColor' in SSR_BLEND_TRACE_UNIFORMS) && !('tSsrBDepth' in SSR_BLEND_TRACE_UNIFORMS));
});

test('the blended surfaces\' confidence: the pass\'s fades, no Fresnel (theirs is applied after)', () => {
  const base = { uv: [0.5, 0.5], t: 5, maxDist: 35, Rz: -0.5 };
  assert.equal(ssrBlendWeight(base), 1, 'in the middle, near, away from the eye');
  assert.equal(ssrBlendWeight({ ...base, uv: [1, 0.5] }), 0, 'at the screen\'s edge');
  assert.equal(ssrBlendWeight({ ...base, t: 35 }), 0, 'at the far end');
  assert.equal(ssrBlendWeight({ ...base, Rz: 0.6 }), 0, 'back to the eye');
  assert.ok(ssrBlendWeight({ ...base, err: 1, th: 1 }) < 1);
});

/* ---------------------------------------------------------------- the pass ---------------------------------------------------------------- */

test('the pass: the chain built level by level into its own mip levels before the trace, the viewport each level\'s; quads only', () => {
  const drawn = [];
  const R = {
    autoClear: true,
    rt: null,
    level: 0,
    setRenderTarget(t, face = 0, level = 0) { this.rt = t; this.level = level; },
    getRenderTarget() { return this.rt; },
    render(obj) { drawn.push({ obj, target: this.rt, level: this.level, vp: this.rt?.viewport?.clone?.() }); },
  };
  const mk = () => {
    const t = new THREE.WebGLRenderTarget(16, 8, { type: THREE.HalfFloatType, count: 3 });
    t.depthTexture = new THREE.DepthTexture(16, 8);
    return t;
  };
  const S = mk(), O = mk();
  const pass = new SSRPass({ sceneTarget: S, camera: cam, scene: new THREE.Scene() });
  pass.configure(ssrConfig(SSR_TIERS.high));
  pass.setSize(16, 8);
  const n = hizLevelCount(8, 4);
  assert.equal(pass.hizLevels, n);
  assert.equal(pass.hiz.texture.mipmaps.length, n, 'its levels\' storage (three\'s mip framebuffers)');
  assert.equal(pass.hiz.texture.format, THREE.RedFormat);
  assert.equal(pass.hiz.texture.type, THREE.HalfFloatType);
  assert.equal(pass.hiz.texture.generateMipmaps, false, 'never averaged by three');
  pass.render(R, S, O);
  assert.equal(drawn.length, n + 2, 'the levels, the trace, the composite');
  for (let L = 0; L < n; L++) {
    assert.equal(drawn[L].target, pass.hiz);
    assert.equal(drawn[L].level, L);
    assert.deepEqual([drawn[L].vp.z, drawn[L].vp.w], [Math.max(1, 8 >> L), Math.max(1, 4 >> L)], `level ${L}'s viewport`);
  }
  assert.equal(drawn[n].target, pass.target);
  assert.equal(drawn[n + 1].target, O);
  assert.deepEqual(pass.hiz.viewport.toArray(), [0, 0, 8, 4], 'put back');
  const U = pass.traceMat.uniforms;
  assert.equal(U.uHiZ.value.x, 1);
  assert.equal(U.uHiZ.value.y, SSR_TIERS.high.hizIters);
  assert.equal(U.uHiZ.value.z, n - 1);
  assert.equal(U.tHiZ.value, pass.hiz.texture);
  assert.equal(pass.hizMat.uniforms.tDepth.value, S.depthTexture);
  assert.equal(pass.hizMat.uniforms.tPrev.value, null, 'not left bound');
  assert.ok(drawn.every((d) => d.obj.isMesh));
  // the linear march: no chain built
  drawn.length = 0;
  pass.configure(ssrConfig({ ...SSR_TIERS.high, march: 'linear' }));
  pass.render(R, S, O);
  assert.equal(drawn.length, 2);
  assert.equal(U.uHiZ.value.x, 0);
  pass.dispose();
});

test('the blended trace\'s numbers by the tier, its projection before the scene is drawn; off with the pass', async () => {
  const B = SSR_BLEND_UNIFORMS;
  const pass = new SSRPass({ camera: cam });
  pass.configure(ssrConfig(SSR_TIERS.ultra));
  assert.deepEqual([B.uSsrB.value.y, B.uSsrB.value.z, B.uSsrB.value.w], [SSR_TIERS.ultra.blendSteps, SSR_TIERS.ultra.blendRefine, SSR_TIERS.ultra.blendDist]);
  assert.equal(B.uSsrBF.value.y, 1);
  assert.equal(B.uSsrB.value.x, 0, 'on only for a draw that has the copy (render/waterMirror.js)');
  const c2 = cam.clone();
  c2.setViewOffset(100, 100, 0.3, -0.2, 100, 100);
  c2.updateProjectionMatrix();
  pass.beforeScene(c2);
  assert.ok(B.uSsrBProj.value.equals(c2.projectionMatrix), 'the jittered projection the scene is drawn with');
  assert.ok(B.uSsrBProjInv.value.equals(c2.projectionMatrixInverse));
  pass.setBlend(null);
  assert.equal(B.uSsrBF.value.y, 0);
  assert.equal(B.uSsrB.value.y, 0);
  // the chain: post.js gives it the projection before the scene, and turns it off with the pass
  const post = src('render/post.js');
  assert.match(post, /if \(this\.ssrOn\) this\.ssr\?\.beforeScene\?\.\(this\.camera\);\s*\n\s*this\.composer\.render\(\);/);
  assert.match(post, /else this\.ssr\.setBlend\?\.\(null\);/);
  assert.match(post, /this\.ssrBlendOn = S\.on && !!S\.blend;/);
  assert.match(src('render/view.js'), /this\.waterMirror\.ssrBlend = !this\.webgpu && !!this\.preset\.post && !!this\.post\?\.ssrBlendOn;\s*\n\s*this\.waterMirror\.prepare\(/);
  pass.dispose();
});

test('the copy for the blended surfaces: taken at the first one\'s draw by the eye, read only by the eye\'s draws, water in view or not; the water\'s refraction by its own setting', async () => {
  const { WaterMirror, ssrCopyHook } = await import('../src/render/waterMirror.js');
  const { WATER_UNIFORMS } = await import('../src/render/waterSurface.js');
  const B = SSR_BLEND_UNIFORMS;
  const r = { getDrawingBufferSize: (v) => v.set(64, 32), initRenderTarget() {} };
  const wm = new WaterMirror(r);
  assert.equal(B.tSsrBColor.value, wm.behind.texture);
  assert.equal(B.tSsrBDepth.value, wm.behind.depthTexture);
  let copies = 0;
  wm.capture = () => (copies++, true);
  const view = { camera: cam, world: {} };
  B.uSsrBF.value.y = 1;
  wm.ssrBlend = true;
  wm.setMode('off');
  // no blended surface seen yet: nothing armed (no copy, no memory for it)
  wm.prepare(view);
  assert.equal(wm.armed, false);
  // the glass drawn by the eye: asked for; the next frame the copy is armed, taken once, read
  ssrCopyHook(null, null, cam);
  assert.equal(wm.copyAsked, true);
  wm.prepare(view);
  assert.equal(wm.armed, true, 'armed for the glass, no water in view');
  assert.deepEqual([wm.behind.width, wm.behind.height], [64, 32]);
  ssrCopyHook(null, null, cam);
  assert.equal(copies, 1);
  assert.equal(B.uSsrB.value.x, 1, 'the eye\'s draw reads it');
  ssrCopyHook(null, null, new THREE.PerspectiveCamera());
  assert.equal(B.uSsrB.value.x, 0, 'a planar reflection\'s or a probe\'s draw does not');
  assert.equal(copies, 1, 'taken once');
  // the water's surfaces with the copy taken for the glass: no refraction while its setting is off
  wm.hook(null, null, cam);
  assert.equal(WATER_UNIFORMS.uWRefr.value, 0, 'Water reflections off: none seen through');
  // no depth copied (another depth format): the trace does not read the colour alone
  wm.noDepth = true;
  ssrCopyHook(null, null, cam);
  assert.equal(B.uSsrB.value.x, 0);
  wm.noDepth = false;
  // the tier without it: never armed for the glass
  wm.ssrBlend = false;
  ssrCopyHook(null, null, cam);
  wm.prepare(view);
  assert.equal(wm.armed, false);
  B.uSsrBF.value.y = 0;
  assert.equal(src('render/windows.js').includes('m.onBeforeRender = ssrCopyHook;'), true, 'the glass takes and reads it');
});

test('the glass and the sea: their own trace over their own reflection, along their own normal (the sea\'s waves, the rain on the glass), before their Fresnel', () => {
  const w = src('render/windows.js');
  assert.ok(w.includes('ssrBlendPatch(sh);'));
  assert.ok(w.indexOf('gEnv = ssrOverV( gEnv, -vViewPosition, normal );') > w.indexOf('vec3 gEnv = trimEnv('));
  assert.ok(w.indexOf('gEnv = ssrOverV( gEnv, -vViewPosition, normal );') < w.indexOf('outgoingLight = mix(outgoingLight, gEnv,'), 'under the glass\'s Fresnel');
  const o = src('render/ocean.js');
  // (WP-DARKWALLS: the sea's trace reads its refraction's copy, uWBehind and uWBehindDepth: no samplers of its own)
  assert.ok(o.includes('Object.assign(shader.uniforms, U, WATER_UNIFORMS, SSR_BLEND_TRACE_UNIFORMS);'));
  assert.ok(o.includes('WATER_SURFACE_GLSL + DRY_GLSL + SSR_BLEND_SEA_GLSL'));
  const at = o.indexOf('if (gl_FrontFacing) oRefl = ssrOverW(oRefl, vOWorld, vONw);');
  assert.ok(at > o.indexOf('vec3 oRefl = wReflection(vOWorld, vONw, uSky * 0.95);') && at < o.indexOf('outgoingLight = mix(outgoingLight, oRefl, vOFres'), 'the wave\'s normal, over the mirror, under the sea\'s Fresnel');
  // (WebGPU: no MRT output added there, its colour targets near their limit; the trace is the WebGL path's)
  assert.ok(!/ssr2|SSR_BLEND|hizTrace/.test(src('render/nodePost.js')));
});

/* ------------------------------------------------- the second pass (2026-12-30): a miss is never black ------------------------------------------------- */

// (the harbour on high: the voxel terminal's facade nearly black, white streaks along its window rows. A found
// reflection now counts only in front of the plane of the surface the ray left, with a finite weight and colour; any
// other is a miss, and a miss leaves the pixel as it was drawn: its probe's or the sky's reflection)

test('the second pass: a found surface on or behind the start\'s own plane is a miss (a flat wall, a pane\'s wall), in front of it a hit; not a number is a miss', () => {
  const G = SSR_RULES.guard;
  assert.ok(G.plane > 0 && G.plane < 0.5 && G.planeGrow >= 0 && G.planeGrow < 0.02, 'a few cm, growing with the distance');
  // a wall facing the eye at z = -12, the start on it
  const P = [0.5, 0.2, -12], Ng = [0, 0, 1];
  assert.equal(ssrHitOK({ P, Ng, Hp: [0.5, -1.2, -12] }), false, 'the same wall further down: the hierarchical march\'s false candidate');
  assert.equal(ssrHitOK({ P, Ng, Hp: [0.5, -1.2, -12.02] }), false, 'the wall round a proud pane, behind its plane');
  assert.equal(ssrHitOK({ P, Ng, Hp: [0.5, -1.2, -11] }), true, 'a sill or a lamp post a metre in front of it');
  // the floor (y = -1.5) and the wall standing on it
  const F = [0, -1.5, -6], up = [0, 1, 0];
  assert.equal(ssrHitOK({ P: F, Ng: up, Hp: [0.3, -1.5, -9] }), false, 'the floor itself further on');
  assert.equal(ssrHitOK({ P: F, Ng: up, Hp: [0, 0.5, -12] }), true, 'the wall two metres up');
  // far off the depth is coarser: the margin grows
  const far = [0, 0, -150];
  assert.equal(ssrHitOK({ P: far, Ng, Hp: [0, -1, -150 + G.plane + 0.5 * G.planeGrow * 150] }), false);
  assert.equal(ssrHitOK({ P: far, Ng, Hp: [0, -1, -150 + G.plane + 2 * G.planeGrow * 150 + 0.01] }), true);
  // not a number: a miss, never a black reflection
  const ok = { P: F, Ng: up, Hp: [0, 0.5, -12] };
  assert.equal(ssrHitOK({ ...ok, w: NaN }), false);
  assert.equal(ssrHitOK({ ...ok, w: Infinity }), false);
  assert.equal(ssrHitOK({ ...ok, col: [0.2, NaN, 0.1] }), false);
  assert.equal(ssrHitOK({ ...ok, Hp: [0, NaN, -12] }), false);
  assert.equal(ssrHitOK({ ...ok, Hp: null }), false);
});

test('the second pass: every miss of the trace blends nothing (the probe or the sky stays); the guard in the trace and the composite; the blended surfaces\' misses their own reflection', () => {
  for (const k of [`#define SSRG_PLANE ${SSR_RULES.guard.plane}`, `#define SSRG_PLANE_GROW ${SSR_RULES.guard.planeGrow}`, 'bool ssrHitOK(vec3 P, vec3 Ng, vec3 Hp, float w, vec3 col)', 'isnan(w)', 'isinf(w)']) assert.ok(SSR_GUARD_GLSL.includes(k), k);
  assert.ok(SSR_TRACE.includes(SSR_GUARD_GLSL));
  // (not in the blended surfaces' trace yet: the sea's program text stays as test/pond.test.js pins it)
  assert.ok(!SSR_BLEND_GLSL.includes('ssrHitOK'));
  const main = SSR_TRACE.slice(SSR_TRACE.indexOf('void main() {'));
  // the misses: the sky, no mask or too rough, no hit, a refused hit; each writes nothing to blend
  assert.equal((main.match(/gl_FragColor = vec4\(0\.0\); return;/g) || []).length, 3);
  assert.ok(main.includes('if (dh >= 1.0 || !ssrHitOK(P, Ng, ssrView(h, dh), w, col) || !(w > 0.0)) { gl_FragColor = vec4(0.0); return; }'));
  assert.ok(main.indexOf('ssrHitOK(') < main.indexOf('gl_FragColor = vec4(col * w, w);'), 'checked before it is written');
  // the depth's normal for the plane, the Fresnel, the lift and the start; the detail bends the ray alone
  assert.ok(main.includes('pow(1.0 - clamp(dot(Ng, -V), 0.0, 1.0), 5.0)'));
  assert.ok(main.includes('smoothstep(UP_FROM, UP_TO, dot(Ng, uUp))'));
  assert.ok(main.includes('vec3 O = P + Ng * BIAS;'));
  assert.ok(main.includes('if (dot(R, Ng) <= 0.0) R = reflect(V, Ng);'), 'never under the surface\'s own plane');
  // a metal drawn black has no hue to give: its reflection not put out by it
  assert.ok(main.includes('vec3 tint = bl > 1e-3 ? clamp(base / bl, 0.0, 2.0) : vec3(1.0);'));
  // the composite: not a number blends nothing (both ways)
  assert.equal((SSR_COMPOSITE.match(/any\(isnan\((r|b)\)\) \|\| any\(isinf\((r|b)\)\) \? vec4\(0\.0\)/g) || []).length, 2);
  // the blended surfaces (the glass, the sea): a miss is their own reflection as it was
  assert.ok(SSR_BLEND_GLSL.includes('if (hitT < 0.0) return vec4(0.0);'));
  assert.ok(SSR_BLEND_GLSL.includes('if (uSsrB.x < 0.5) return vec4(0.0);'), 'no copy: none');
  assert.ok(SSR_BLEND_GLSL.includes('return mix(refl, hb.rgb, hb.a);'), 'confidence 0: the reflection it had');
});

test('the second pass: the voxel walls keep their own roughness; only a voxel window\'s quad writes the glass\'s, inside its glass branch', () => {
  const b = src('render/buildingTrim.js');
  const at = b.indexOf('velRough = uRoomL.w;');
  const branch = b.indexOf('if ( vGlass.w > 0.5 ) {');
  assert.ok(branch > 0 && at > branch, 'inside the voxel window\'s glass branch');
  assert.ok(at < b.indexOf('#include <opaque_fragment>`', branch), 'before the branch ends');
  assert.equal((b.match(/velRough|velSsr|velMat\b/g) || []).length, 1, 'no other write: the rest of the rooms (a placed window\'s) keep the plaster\'s');
  for (const f of ['render/voxels.js', 'render/voxelShell.js', 'render/thinVoxels.js']) assert.ok(!/velRough|velSsr|velMat\b|ssrOwn/.test(src(f)), `${f}: the walls' mask and roughness from their own lighting (velocity.js MAT_SET)`);
  // (the voxels' own roughness: rough enough that dry walls are not traced; wet ones are, as before)
  assert.ok(/new THREE\.MeshStandardMaterial\(\{ roughness: 0\.(\d+)/.exec(src('render/voxels.js'))[1] / 100 >= SSR_TIERS.ultra.maxRough);
});

test('the second pass: where the chain\'s levels cannot be set, the trace marches linearly that frame (an incomplete chain reads zeros)', () => {
  const gl = { TEXTURE_2D: 0x0de1, TEXTURE_BASE_LEVEL: 0x813c, TEXTURE_MAX_LEVEL: 0x813d, texParameteri() {} };
  const R = {
    autoClear: true,
    rt: null,
    getContext: () => gl,
    properties: { get: () => ({}) },
    state: { bindTexture() {} },
    setRenderTarget(t) { this.rt = t; },
    getRenderTarget() { return this.rt; },
    render() {},
  };
  const mk = () => {
    const t = new THREE.WebGLRenderTarget(16, 8, { type: THREE.HalfFloatType, count: 3 });
    t.depthTexture = new THREE.DepthTexture(16, 8);
    return t;
  };
  const S = mk(), O = mk();
  const pass = new SSRPass({ sceneTarget: S, camera: cam, scene: new THREE.Scene() });
  pass.configure(ssrConfig(SSR_TIERS.high));
  pass.setSize(16, 8);
  pass.render(R, S, O);
  assert.equal(pass.traceMat.uniforms.uHiZ.value.x, 0, 'no texture to set: linear');
  assert.ok(pass.traceMat.uniforms.uSteps.value >= 1, 'with the tier\'s linear steps');
  R.properties.get = () => ({ __webglTexture: {} });
  pass.render(R, S, O);
  assert.equal(pass.traceMat.uniforms.uHiZ.value.x, 1, 'set: the chain');
  pass.dispose();
});
