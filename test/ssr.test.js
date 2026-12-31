import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { ssrMarch, ssrWeight, ssrConfig, reflect3, SSR_TIERS, SSR_RULES, SSR_TRACE, SSR_COMPOSITE, SSRPass, SSR_MAX_STEPS } from '../src/render/ssr.js';
import { velocityFragment, installVelocity, velocityWrites, materialWrites, materialWriting, clearVelocity, ssrSkip, MAT_AT } from '../src/render/velocity.js';
import { QUALITY_LEVELS, QUALITY_PRESETS } from '../src/render/quality.js';

// Screen-space reflections (AAA-14, WP-SSR): the march on a synthetic depth buffer, the weights, the tier gating, the
// pass's place in render/post.js's chain, the material output of the scene's draw, and no second draw of the scene.

const src = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

/* ---------------------------------------------------------- a synthetic depth buffer ---------------------------------------------------------- */

// the eye at the origin looking down -z (view space = world space), 60° up and down, square, a 256² depth buffer;
// the floor at y = -1.5 and, unless left out, a wall across at z = -12
const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 500);
cam.updateMatrixWorld();
cam.updateProjectionMatrix();
const RES = 256;
const project = (Q) => {
  const v = new THREE.Vector3(...Q).applyMatrix4(cam.projectionMatrix);
  if (Q[2] >= 0) return null;
  return [v.x * 0.5 + 0.5, v.y * 0.5 + 0.5];
};
function depthBuffer({ wall = true, pole = null } = {}) {
  return (uv) => {
    // (a depth buffer: the texel's centre)
    const u = (Math.min(RES - 1, Math.floor(uv[0] * RES)) + 0.5) / RES;
    const v = (Math.min(RES - 1, Math.floor(uv[1] * RES)) + 0.5) / RES;
    const d = new THREE.Vector3(u * 2 - 1, v * 2 - 1, 0.5).applyMatrix4(cam.projectionMatrixInverse).normalize();
    let best = Infinity;
    if (d.y < 0) best = Math.min(best, -1.5 / d.y);
    if (wall && d.z < 0) best = Math.min(best, -12 / d.z);
    // a thin pole (a box 0.2 m deep) standing in front of the wall
    if (pole && d.z < 0) {
      const t = pole.z / d.z;
      const x = d.x * t;
      if (Math.abs(x - pole.x) < pole.w) best = Math.min(best, t);
    }
    return Number.isFinite(best) ? d.z * best : null;
  };
}
const unit = (a) => {
  const l = Math.hypot(...a);
  return a.map((x) => x / l);
};
const T = SSR_TIERS.high;

test('the march: a ray off the floor meets the wall where it should (a plane and a wall)', () => {
  const P = [0, -1.5, -6];
  const R = reflect3(unit(P), [0, 1, 0]);
  const O = [P[0], P[1] + SSR_RULES.march.bias, P[2]];
  const h = ssrMarch({ O, R, project, sceneZ: depthBuffer(), steps: T.steps, refine: T.refine, maxDist: T.maxDist });
  assert.equal(h.hit, true);
  // straight up the middle: the mirror image of the floor point is on the wall at y ≈ 0 (the eye's height), x 0
  const want = project([0, 0, -12]);
  assert.ok(Math.abs(h.uv[0] - want[0]) < 2 / RES, `u ${h.uv[0]} vs ${want[0]}`);
  assert.ok(Math.abs(h.uv[1] - want[1]) < 3 / RES, `v ${h.uv[1]} vs ${want[1]}`);
  assert.ok(Math.abs(h.t - Math.hypot(0, 1.5, 6)) < 0.25, `t ${h.t}`);
  assert.ok(h.err >= 0 && h.err < h.th);
  // off to the side: the image on the wall to that side
  const P2 = [-2, -1.5, -5];
  const R2 = reflect3(unit(P2), [0, 1, 0]);
  const h2 = ssrMarch({ O: [P2[0], P2[1] + 0.03, P2[2]], R: R2, project, sceneZ: depthBuffer(), steps: T.steps, refine: T.refine, maxDist: T.maxDist });
  assert.equal(h2.hit, true);
  const s = (-12 - P2[2]) / R2[2];
  const W = project([P2[0] + R2[0] * s, P2[1] + R2[1] * s, -12]);
  assert.ok(Math.hypot(h2.uv[0] - W[0], h2.uv[1] - W[1]) < 3 / RES, 'the wall\'s point along the reflected ray');
});

test('the march: no wall, the ray leaves the screen (the probe\'s reflection stays); behind a thin pole it is not a hit', () => {
  const P = [0, -1.5, -6];
  const R = reflect3(unit(P), [0, 1, 0]);
  const miss = ssrMarch({ O: [0, -1.47, -6], R, project, sceneZ: depthBuffer({ wall: false }), steps: T.steps, refine: T.refine, maxDist: T.maxDist });
  assert.equal(miss.hit, false);
  // a pole 0.2 m wide in front of the wall, off the ray's line: the ray passes it and still finds the wall
  const pole = depthBuffer({ pole: { x: 0.6, z: -9, w: 0.1 } });
  const h = ssrMarch({ O: [0, -1.47, -6], R, project, sceneZ: pole, steps: T.steps, refine: T.refine, maxDist: T.maxDist });
  assert.equal(h.hit, true);
  assert.ok(h.t > 5.5, 'the wall, not the pole');
  // a pole between the eye and the whole ray (it hides the wall's point): the ray runs metres behind it, never a hit on it
  const hidden = ssrMarch({ O: [0, -1.47, -6], R, project, sceneZ: depthBuffer({ pole: { x: 0, z: -3, w: 0.1 } }), steps: T.steps, refine: T.refine, maxDist: T.maxDist });
  assert.equal(hidden.hit, false, 'behind the pole is not the pole');
  // a ray pointing back at the eye leaves the screen or misses; a short ray falls short of the wall
  const short = ssrMarch({ O: [0, -1.47, -6], R, project, sceneZ: depthBuffer(), steps: 16, refine: 2, maxDist: 3 });
  assert.equal(short.hit, false);
});

/* ---------------------------------------------------------------- the weights ---------------------------------------------------------------- */

test('the weight: the screen\'s edge, the far end, the roughness fade, the Fresnel, the wet ground\'s lift, the cap', () => {
  const base = { uv: [0.5, 0.5], t: 5, maxDist: 40, Rz: -0.5, rough: 0.1, maxRough: 0.6, NdotV: 0.2, up: 1, wet: 0 };
  const w = ssrWeight(base);
  assert.ok(w > 0.2 && w <= SSR_RULES.mix.max, `grazing on a smooth floor: ${w}`);
  assert.equal(ssrWeight({ ...base, uv: [0, 0.5] }), 0, 'at the screen\'s edge');
  assert.equal(ssrWeight({ ...base, t: 40 }), 0, 'at the ray\'s far end');
  assert.equal(ssrWeight({ ...base, rough: 0.6 }), 0, 'as rough as the tier allows: the probe alone');
  assert.ok(ssrWeight({ ...base, rough: 0.45 }) < w, 'fading with the roughness');
  assert.equal(ssrWeight({ ...base, Rz: 0.6 }), 0, 'a ray back to the eye');
  assert.ok(ssrWeight({ ...base, NdotV: 1 }) < 0.06, 'head-on: a dielectric\'s 4 %');
  assert.ok(ssrWeight({ ...base, NdotV: 1, metal: 1 }) > 0.8, 'a metal head-on');
  const wet = ssrWeight({ ...base, NdotV: 0.6, wet: 1 });
  const dry = ssrWeight({ ...base, NdotV: 0.6, wet: 0 });
  assert.ok(wet > dry * 1.4, `wet ground mirrors more: ${wet} vs ${dry}`);
  assert.equal(ssrWeight({ ...base, NdotV: 0.6, wet: 1, up: 0 }), ssrWeight({ ...base, NdotV: 0.6, up: 0 }), 'a wall is not lifted');
  assert.ok(ssrWeight({ ...base, NdotV: 0, metal: 1, wet: 1 }) <= SSR_RULES.mix.max);
});

/* ---------------------------------------------------------------- the tiers ---------------------------------------------------------------- */

test('the tiers: on high and ultra only, at half resolution, and only with the TAA on', () => {
  for (const L of QUALITY_LEVELS) {
    const t = QUALITY_PRESETS[L].ssr;
    assert.ok(t, L);
    const c = ssrConfig(t, { taa: true });
    assert.equal(c.on, L === 'ultra' || L === 'high', L);
    if (c.on) {
      assert.equal(t.res, 0.5, `${L}: half resolution`);
      assert.ok(c.steps > 0 && c.steps <= SSR_MAX_STEPS && c.maxDist > 0 && c.maxRough > 0 && c.maxRough <= 1, L);
      assert.equal(QUALITY_PRESETS[L].taa.on, true, `${L} has the TAA the SSR needs`);
    }
  }
  assert.ok(SSR_TIERS.ultra.steps >= SSR_TIERS.high.steps && SSR_TIERS.ultra.maxDist >= SSR_TIERS.high.maxDist);
  assert.equal(ssrConfig(SSR_TIERS.high, { taa: false }).on, false);
  assert.match(ssrConfig(SSR_TIERS.high, { taa: false }).why, /TAA/);
  assert.equal(ssrConfig(SSR_TIERS.ultra, { off: true }).on, false);
  assert.equal(ssrConfig(undefined).on, false, 'no section: off');
});

test('the chain switches it by the tier and the TAA, the material output with it', async () => {
  const { PostFX } = await import('../src/render/post.js');
  const { TemporalAA, TAA_TIERS } = await import('../src/render/taa.js');
  const on = () => ({ enabled: false });
  const ssr = { enabled: false, cfg: null, configure(c) { this.cfg = c; } };
  const P = Object.assign(Object.create(PostFX.prototype), {
    ao: { enabled: false, updateGtaoMaterial() {} }, overlayEarly: on(), overlayLate: on(), bloom: on(), firefly: { uniforms: { uSpeckle: {} } }, grade: on(),
    temporal: new TemporalAA(), motion: on(), taaPass: on(), smaa: on(), fxaa: on(), taaWhyNot: '', taaBroken: '', ssr,
  });
  P.configure({ ...QUALITY_PRESETS.high });
  assert.ok(P.taaOn && ssr.enabled && P.ssrOn && materialWriting(), 'high: on');
  assert.equal(ssr.cfg.steps, SSR_TIERS.high.steps);
  P.configure({ ...QUALITY_PRESETS.medium });
  assert.ok(!ssr.enabled && !materialWriting(), 'medium: off, the material output not drawn');
  P.configure({ ...QUALITY_PRESETS.ultra, taaOff: true });
  assert.ok(!ssr.enabled && !materialWriting(), 'the TAA off (?taa=0, the cinema): off');
  P.configure({ ...QUALITY_PRESETS.ultra, ssrOff: true });
  assert.ok(!ssr.enabled);
  P.configure({ ...QUALITY_PRESETS.ultra });
  assert.ok(ssr.enabled);
  const warn = console.warn;
  console.warn = () => {};
  try {
    P.taaFail('a black frame');
  } finally {
    console.warn = warn;
  }
  assert.ok(!ssr.enabled && !materialWriting(), 'the TAA given up: the SSR with it');
  assert.ok(TAA_TIERS.high.on);
});

/* ---------------------------------------------------------------- the chain ---------------------------------------------------------------- */

test('its place in post.js: after the scene, its AO, the late overlay and TAA\'s motion; before the media, the guard, the bloom and the tone mapping', () => {
  const post = src('render/post.js');
  const ctor = post.slice(post.indexOf('constructor(renderer, scene, camera, overlay)'), post.indexOf('  configure(p)'));
  const order = [...ctor.matchAll(/composer\.addPass\(([^)]*\)?)\)/g)].map((m) => m[1]);
  const at = (k) => {
    const i = order.findIndex((o) => o.includes(k));
    assert.ok(i >= 0, `${k} in ${order.join(', ')}`);
    return i;
  };
  const s = at('this.ssr');
  for (const k of ['this.renderPass', 'new SceneMark', 'ao', 'this.overlayLate', 'this.motion']) assert.ok(at(k) < s, `${k} before the SSR`);
  for (const k of ['this.groundFog', 'this.firefly', 'this.bloom', 'new OutputPass()', 'this.grade', 'this.taaPass']) assert.ok(at(k) > s, `${k} after the SSR`);
  assert.equal((ctor.match(/new RenderPass\(/g) ?? []).length, 1, 'one draw of the scene');
  assert.match(post, /count: 3/);
  // (WP-SSR2: RGBA8, the normal map's detail in B and A)
  assert.match(post, /mt\.format = THREE\.RGBAFormat/);
  assert.equal((post.match(/velocityWrites\((this|P)\.taaOn\)/g) ?? []).length, 2, 'the velocity (and the material output) drawn by the scene and its overlay only');
});

test('no extra scene draw: the pass draws quads only, the trace into its own target and the composite over the frame (and, WP-SSR2, the mip chain before them where the tier marches through it)', () => {
  const s = src('render/ssr.js');
  assert.ok(!/\.render\(\s*(this\.)?(post\.)?scene\b/.test(s) && !/\bP\.scene\b|this\.post\.scene\b/.test(s), 'never the scene');
  const drawn = [];
  const R = {
    autoClear: true,
    rt: null,
    setRenderTarget(t) { this.rt = t; },
    getRenderTarget() { return this.rt; },
    render(obj, camera) { drawn.push({ obj, target: this.rt, autoClear: this.autoClear }); },
  };
  const mk = () => {
    const t = new THREE.WebGLRenderTarget(16, 8, { type: THREE.HalfFloatType, count: 3 });
    t.depthTexture = new THREE.DepthTexture(16, 8);
    return t;
  };
  const S = mk(), O = mk();
  const scene = new THREE.Scene();
  const post = { sceneTarget: S, camera: cam, scene };
  const pass = new SSRPass(post);
  // (the linear march: the trace and the composite alone; the hierarchical one is test/ssr2.test.js's)
  pass.configure(ssrConfig({ ...SSR_TIERS.high, march: 'linear' }));
  pass.setSize(16, 8);
  assert.deepEqual([pass.target.width, pass.target.height], [8, 4], 'half a side');
  // after the AO: the frame in the other target, the scene's depth read for the bilateral upsampling
  pass.render(R, S, O);
  assert.equal(drawn.length, 2);
  assert.ok(drawn.every((d) => d.obj !== scene && d.obj.isMesh), 'quads only');
  assert.equal(drawn[0].target, pass.target);
  assert.equal(drawn[1].target, O);
  assert.equal(drawn[1].autoClear, false, 'blended over the frame, not cleared');
  assert.equal(R.autoClear, true, 'put back');
  const U = pass.traceMat.uniforms, C = pass.compMat.uniforms;
  assert.equal(U.tColor.value, O.texture);
  assert.equal(U.tDepth.value, S.depthTexture);
  assert.equal(U.tMat.value, S.textures[2]);
  assert.equal(C.tDepth.value, S.depthTexture);
  assert.equal(C.uBilateral.value, 1);
  // no AO: the frame and the scene's depth one target, drawn into: its depth not read by the composite (a feedback loop)
  drawn.length = 0;
  post.sceneTarget = O;
  pass.render(R, S, O);
  assert.equal(drawn[1].target, O);
  assert.equal(C.tDepth.value, null);
  assert.equal(C.uBilateral.value, 0);
  assert.equal(pass.needsSwap, false);
  assert.equal(pass.compMat.blending, THREE.CustomBlending);
  assert.equal(pass.compMat.blendSrc, THREE.OneFactor);
  assert.equal(pass.compMat.blendDst, THREE.OneMinusSrcAlphaFactor);
  pass.dispose();
});

test('the shaders: the march, the fades and the upsampling as the CPU\'s, the numbers from the rules', () => {
  for (const k of ['ssrNormal', 'ssrGgx', 'reflect(V, H)', 'uMaxRough', 'uSteps', 'uRefine', 'F_SCREEN', 'F_FAR', 'F_TOWARD', 'F_EDGE', 'WET_LIFT', 'uMatWx.x', 'gl_FragColor = vec4(col * w, w);']) assert.ok(SSR_TRACE.includes(k), k);
  assert.ok(SSR_TRACE.includes(`#define GROW ${SSR_RULES.march.grow}`));
  for (const k of ['texelFetch(tSsr', 'DEPTH_K', 'uBilateral']) assert.ok(SSR_COMPOSITE.includes(k), k);
  // the tier is in uniforms: one program for both tiers, nothing compiled again at a change
  assert.ok(!/\$\{.*tier/.test(SSR_TRACE));
});

/* ---------------------------------------------------------- the material output ---------------------------------------------------------- */

const FS = (body, pre = '') => `#version 300 es\n#define OPAQUE\n${pre}\nlayout(location = 0) out highp vec4 pc_fragColor;\n#define gl_FragColor pc_fragColor\nvoid main() {\n${body}\n}`;

test('the scene\'s draw writes the roughness and metalness after three\'s physical lighting has them; the water and SSR_SKIP do not', () => {
  const lit = FS(`float roughnessFactor = 0.3; float metalnessFactor = 0.0;\nPhysicalMaterial material;\nmaterial.roughness = max( roughnessFactor, 0.045 );\n${MAT_AT}\ngl_FragColor = vec4(1.0);`);
  const f = velocityFragment(lit, true);
  assert.ok(f.includes('layout(location = 2) out highp vec4 velMat;'));
  assert.ok(f.indexOf('velRough = material.roughness;') > f.indexOf(MAT_AT), 'after the roughness is final');
  assert.match(f, /velMat = vec4\(clamp\(velRough, 0\.0, 1\.0\), velSsr > 0\.5 \? 0\.5 \+ 0\.5 \* clamp\(velMetal, -0\.1, 1\.0\) : 0\.0/); // (WP-FACELIGHT: down to 0.45, the skin's mark)
  assert.equal(velocityFragment(f, true), f, 'once');
  // the water's surfaces: their planar mirror
  const water = velocityFragment(FS(`PhysicalMaterial material;\n${MAT_AT}`, 'uniform sampler2D uWMirror, uWBehind;'), true);
  assert.ok(water.includes('velMat') && !water.includes('velSsr = 1.0'), 'the output, never the mask');
  const skip = velocityFragment(FS(`PhysicalMaterial material;\n${MAT_AT}`, '#define SSR_SKIP '), true);
  assert.ok(!skip.includes('velSsr = 1.0'));
  // an unlit or a ShaderMaterial: the output, no mask (velSsr stays 0)
  const plain = velocityFragment(FS('gl_FragColor = vec4(1.0);'), false);
  assert.ok(plain.includes('velMat') && !plain.includes('velSsr = 1.0'));
  const m = ssrSkip(new THREE.MeshStandardMaterial());
  assert.ok('SSR_SKIP' in m.defines);
  // three's own chunk still has the line the hook looks for
  assert.ok(THREE.ShaderChunk.lights_physical_fragment.includes(MAT_AT), 'three\'s lights_physical_fragment changed: render/velocity.js MAT_AT');
});

globalThis.WebGL2RenderingContext ??= class WebGL2RenderingContext {};
test('the draw buffers: the material output only with the velocity and the SSR on; cleared with it', () => {
  const gl = Object.create(globalThis.WebGL2RenderingContext.prototype);
  Object.assign(gl, {
    COLOR_ATTACHMENT0: 0x8ce0, NONE: 0, COLOR: 0x1800, MAX_DRAW_BUFFERS: 0x8824, VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, SHADER_TYPE: 3,
    log: { drawBuffers: [], clears: [] },
    drawBuffers(b) { this.log.drawBuffers.push([...b]); },
    clearBufferfv(kind, i) { this.log.clears.push(i); },
    getParameter(p) { return p === this.MAX_DRAW_BUFFERS ? 8 : 0; },
    getShaderParameter(sh) { return sh.type; },
    shaderSource() {},
  });
  const R = { getContext: () => gl, extensions: { has: () => true }, rt: null, setRenderTarget(t) { this.rt = t; }, getRenderTarget() { return this.rt; }, clear() {}, info: { programs: [] } };
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(installVelocity(R), true);
  } finally {
    console.warn = warn;
  }
  const C0 = gl.COLOR_ATTACHMENT0;
  const t = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, count: 3 });
  t.textures[1].name = 'velocity';
  materialWrites(false);
  velocityWrites(false);
  R.setRenderTarget(t);
  assert.deepEqual(gl.log.drawBuffers.at(-1), [C0, gl.NONE, gl.NONE], 'a post pass: only the colour');
  velocityWrites(true);
  assert.deepEqual(gl.log.drawBuffers.at(-1), [C0, C0 + 1, gl.NONE], 'the TAA without the SSR: no bandwidth for the material output');
  R.clear();
  assert.deepEqual(gl.log.clears, [1]);
  materialWrites(true);
  assert.deepEqual(gl.log.drawBuffers.at(-1), [C0, C0 + 1, C0 + 2], 'the SSR on: the scene\'s draw writes it');
  gl.log.clears.length = 0;
  clearVelocity(R);
  assert.deepEqual(gl.log.clears, [1, 2], 'no reflection where nothing was drawn');
  velocityWrites(false);
  assert.deepEqual(gl.log.drawBuffers.at(-1), [C0, gl.NONE, gl.NONE], 'every other draw: the colour alone');
  materialWrites(false);
});

/* ---------------------------------------------------------------- WebGPU ---------------------------------------------------------------- */

test('the WebGPU path: three\'s SSRNode wired where the tier and the TAA are', () => {
  const np = src('render/nodePost.js');
  for (const k of ["from 'three/addons/tsl/display/SSRNode.js'", 'directionToColor(normalView)', 'vec2(metalness, roughness)', 'ssrComposite(base, node.rgb', 'stochastic: true', 'p.ssr?.on && taa']) assert.ok(np.includes(k), k);
  assert.ok(np.indexOf('ssrComposite(base, node.rgb') < np.indexOf('finiteTraa(base'), 'added before the TAA');
  // (WP-SSRNAN: r187's alpha is the ray's length, 1e4 for a miss: blendColor over it made the ground black)
  assert.ok(!/blendColor\(base, node\)/.test(np.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')), 'not blended by its alpha');
  assert.ok(fs.existsSync(new URL('../node_modules/three/examples/jsm/tsl/display/SSRNode.js', import.meta.url)), 'three r187 has the node');
});
