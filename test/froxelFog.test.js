// Volumetric fog and specular occlusion (AAA-24, WP-FOG; docs/engine/rendering/lighting-and-frame.md "Volumetric fog",
// "Specular occlusion"): the froxel grid's math, the medium from the weather and the height, the phase function, the
// front-to-back integration, the tiers, the shaders built from the rules, the pass's draws, the WebGPU nodes in WGSL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import {
  sliceDepth, sliceOf, froxelAtlas, froxelGrid, weatherMedium, mediumAt, farFade, smokeAt, hgPhase, fogCarveDensity, integrateSlices,
  gatherLamps, vfogConfig, VFOG_TIERS, VFOG_RULES, VFOG_MAX_SLICES, VFOG_TERMS, VFOG_INJECT, VFOG_INTEGRATE, VFOG_APPLY, FroxelFogPass,
} from '../src/render/froxelFog.js';
import { lagardeSO, specShare, soBlend, soConfig, SO_GLSL, SO_BLEND_FRAG, installSpecOcc, soFrame, SO_RULES } from '../src/render/specularOcclusion.js';
import { QUALITY_LEVELS, QUALITY_PRESETS, TIER_SECTIONS } from '../src/render/quality.js';

const src = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e * Math.max(1, Math.abs(a), Math.abs(b));

/* ------------------------------------------------------------------ the grid ------------------------------------------------------------------ */

test('the slices: from near to far, exponential in (z + offset), thin near the eye, sliceOf the inverse', () => {
  const n = VFOG_RULES.slices.near, o = VFOG_RULES.slices.offset, far = 96;
  assert.ok(near(sliceDepth(0, n, far, o), n));
  assert.ok(near(sliceDepth(1, n, far, o), far));
  const D = 48;
  let prev = -Infinity, prevW = 0;
  for (let k = 0; k <= D; k++) {
    const z = sliceDepth(k / D, n, far, o);
    assert.ok(z > prev, 'monotonic');
    if (k > 0) {
      const w = z - prev;
      assert.ok(w >= prevW - 1e-9, 'each slice at least as thick as the one before');
      prevW = w;
    }
    prev = z;
    assert.ok(near(sliceOf(z, n, far, o), k / D, 1e-9), 'the inverse');
  }
  const first = sliceDepth(1 / D, n, far, o) - n, last = far - sliceDepth((D - 1) / D, n, far, o);
  assert.ok(first > 0.15 && first < 1, `the first slice ${first.toFixed(2)} m (not needlessly thin with the offset)`);
  assert.ok(last > 4 * first, 'the far slices longer');
});

test('the atlas: the slices tiled, every tier\'s grid within a texture and the shaders\' loops', () => {
  const a = froxelAtlas(128, 72, 48);
  assert.equal(a.cols * a.rows >= 48, true);
  assert.equal(a.width, a.cols * 128);
  for (const L of QUALITY_LEVELS) {
    const c = vfogConfig(VFOG_TIERS[L]);
    if (!c.on) continue;
    assert.ok(c.slices <= VFOG_MAX_SLICES, L);
    const g = froxelGrid(c, 16 / 9);
    assert.ok(g.width <= 4096 && g.height <= 4096, `${L} ${g.width}×${g.height}`);
    assert.equal(g.h, c.rows);
    assert.equal(g.w, Math.round(c.rows * 16 / 9));
  }
  assert.equal(froxelGrid({ rows: 40, slices: 16 }, 1).w, 40, 'square: as many across as down');
});

/* ----------------------------------------------------------------- the medium ----------------------------------------------------------------- */

test('the medium from the weather: fog, mist by the humidity, rain, dust; none of them but the haze floor on a clear dry day', () => {
  const M = VFOG_RULES.medium;
  const clear = weatherMedium({ fog: 0, humidity: 0.4, rain: 0 });
  assert.equal(clear.length, VFOG_TERMS);
  assert.ok(near(mediumAt(clear, 0).sigma, M.haze), 'the haze alone');
  const fog = mediumAt(weatherMedium({ fog: 1 }), 0).sigma;
  assert.ok(near(fog, M.fog.density + M.haze));
  assert.ok(mediumAt(weatherMedium({ fog: 0.5 }), 0).sigma < fog, 'less fog, less');
  // mist: from mistFrom of humidity
  assert.ok(near(mediumAt(weatherMedium({ humidity: M.mist.mistFrom }), 0).sigma, M.haze));
  assert.ok(near(mediumAt(weatherMedium({ humidity: 1 }), 0).sigma, M.mist.density + M.haze));
  assert.ok(near(mediumAt(weatherMedium({ rain: 10 }), 0).sigma, 10 * M.rain.density + M.haze));
  const dust = mediumAt(weatherMedium({ dust: 1 }), 0);
  assert.ok(dust.albedo[0] > dust.albedo[2], 'dust is warm');
});

test('the medium thins with the height over the ground (its own height scale each), the haze the same at every height', () => {
  const M = VFOG_RULES.medium;
  const t = weatherMedium({ fog: 1, humidity: 1 });
  const at = (h) => mediumAt(t, h).sigma;
  assert.ok(at(0) > at(2) && at(2) > at(10) && at(10) > at(50));
  assert.ok(near(at(-3), at(0)), 'under the ground level: as at it');
  const fogOnly = weatherMedium({ fog: 1 });
  assert.ok(near(mediumAt(fogOnly, M.fog.height).sigma - M.haze, M.fog.density / Math.E, 1e-9), 'e-folding at its height');
  assert.ok(near(mediumAt(weatherMedium({}), 500).sigma, M.haze));
  // the mist lies lower than the fog
  assert.ok(M.mist.height < M.fog.height);
});

test('the far fade: whole to fadeFrom × far, nothing at far (no edge where the volume ends)', () => {
  const far = 96, a = VFOG_RULES.medium.fadeFrom * far;
  assert.equal(farFade(0, far), 1);
  assert.equal(farFade(a, far), 1);
  assert.ok(farFade((a + far) / 2, far) > 0.4 && farFade((a + far) / 2, far) < 0.6);
  assert.equal(farFade(far, far), 0);
  assert.ok(VFOG_RULES.medium.fadeFrom > 0 && VFOG_RULES.medium.fadeFrom < 1);
});

test('the fire\'s smoke: a column over the fire, thinning up and out, none well under it, by the fire\'s strength', () => {
  const S = VFOG_RULES.smoke;
  assert.ok(near(smokeAt(0, 0, 0, 1), S.density));
  assert.ok(smokeAt(0, 3, 0) < smokeAt(0, 0, 0) && smokeAt(0, 3, 0) > 0);
  assert.ok(smokeAt(S.radius * 2, 0, 0) < smokeAt(0, 0, 0) * 0.05);
  assert.equal(smokeAt(0, -2, 0), 0);
  assert.ok(near(smokeAt(0, 1, 0, 0.5), smokeAt(0, 1, 0, 1) / 2));
});

/* ------------------------------------------------------------------ the light ----------------------------------------------------------------- */

test('Henyey-Greenstein: integrates to 1 over the sphere, forward for g > 0, even for g = 0', () => {
  for (const g of [0, 0.3, VFOG_RULES.light.phaseG, 0.8]) {
    let s = 0;
    const N = 4000;
    for (let i = 0; i < N; i++) {
      const mu = -1 + (2 * (i + 0.5)) / N;
      s += hgPhase(g, mu) * 2 * Math.PI * (2 / N);
    }
    assert.ok(Math.abs(s - 1) < 2e-3, `g ${g}: ${s}`);
  }
  assert.ok(near(hgPhase(0, 0.3), 1 / (4 * Math.PI)));
  const g = VFOG_RULES.light.phaseG;
  assert.ok(hgPhase(g, 1) > 10 * hgPhase(g, -1), 'toward the sun the shafts are brightest');
});

test('the carve: the material fog\'s dF/dz (FogExp2), so ∫ over the depth is its fog factor', () => {
  const k = 0.012;
  let s = 0;
  const Z = 150, N = 30000;
  for (let i = 0; i < N; i++) s += fogCarveDensity(k, ((i + 0.5) * Z) / N) * (Z / N);
  assert.ok(Math.abs(s - (1 - Math.exp(-((k * Z) ** 2)))) < 1e-4);
  assert.equal(fogCarveDensity(0, 10), 0, 'no fog, nothing carved');
});

test('the lamps: the strongest at the eye first, spot lights with their cone, the fire as a lamp, the unlit left out', () => {
  const mk = (cls, x, I) => {
    const l = new cls(0xffffff, I, 10);
    l.position.set(x, 2, 0);
    l.updateMatrixWorld();
    return l;
  };
  const a = mk(THREE.PointLight, 1, 5), b = mk(THREE.PointLight, 30, 50), c = mk(THREE.PointLight, 2, 0);
  const s = mk(THREE.SpotLight, 3, 8);
  s.angle = 0.5;
  s.penumbra = 0.2;
  s.target.position.set(3, 0, 0);
  s.target.updateMatrixWorld();
  const fire = { pos: new THREE.Vector3(0, 0, 4), color: new THREE.Color(4, 1.5, 0.3) };
  const r = gatherLamps([{ l: a }, { l: b }, { l: c }, { l: s }], fire, new THREE.Vector3(0, 2, 0), 8);
  assert.equal(r.length, 4, 'the unlit one left out');
  assert.equal(r[0].p[0], 1, 'the near one first');
  const sp = r.find((x) => x.cosOuter > -1.5);
  assert.ok(near(sp.cosOuter, Math.cos(0.5)) && sp.cosInner > sp.cosOuter);
  assert.ok(near(sp.dir[1], -1, 1e-6), 'pointing at its target');
  assert.ok(r.some((x) => x.fire));
  assert.equal(gatherLamps([{ l: a }, { l: b }], fire, new THREE.Vector3(), 2).length, 2, 'at most n');
});

/* --------------------------------------------------------------- the integration -------------------------------------------------------------- */

test('the integration front to back: a constant medium as the closed form, energy conserving, in any number of slices', () => {
  const sigma = 0.05, L = [0.2, 0.3, 0.4], Z = 60;
  for (const n of [1, 8, 64]) {
    const cells = Array.from({ length: n }, () => ({ sigma, L: L.map((v) => v * sigma), dz: Z / n }));
    const out = integrateSlices(cells);
    const last = out.at(-1);
    assert.ok(near(last.T, Math.exp(-sigma * Z), 1e-9), `T, ${n} slices`);
    for (let c = 0; c < 3; c++) assert.ok(near(last.S[c], L[c] * (1 - Math.exp(-sigma * Z)), 1e-9), `S, ${n} slices`);
  }
  // nothing in the air: all through, no light
  const empty = integrateSlices([{ sigma: 0, L: [0, 0, 0], dz: 10 }]);
  assert.equal(empty[0].T, 1);
  assert.deepEqual(empty[0].S, [0, 0, 0]);
  // a light per m with no extinction (the carve): its sum × the depth
  const thin = integrateSlices([{ sigma: 0, L: [1, 1, 1], dz: 3 }, { sigma: 0, L: [1, 1, 1], dz: 2 }]);
  assert.ok(near(thin[1].S[0], 5));
  // in front hides behind: a dense cell's light screens what is behind it
  const two = integrateSlices([{ sigma: 2, L: [0, 0, 0], dz: 5 }, { sigma: 0.1, L: [1, 1, 1], dz: 5 }]);
  assert.ok(two[1].S[0] < 1e-3 && two[1].T < 1e-4);
  // the transmittance never rises along the column
  const ramp = integrateSlices(Array.from({ length: 20 }, (_, i) => ({ sigma: i * 0.01, L: [0.1, 0.1, 0.1], dz: 2 })));
  for (let i = 1; i < ramp.length; i++) assert.ok(ramp[i].T <= ramp[i - 1].T && ramp[i].S[0] >= ramp[i - 1].S[0]);
});

/* ------------------------------------------------------------------ the tiers ------------------------------------------------------------------ */

test('the tiers: off at low and lowest, cheaper at medium, full at high and ultra; off in the settings; numbers in the rules', () => {
  for (const L of QUALITY_LEVELS) {
    assert.deepEqual(TIER_SECTIONS.vfog[L], VFOG_RULES.tiers[L], L);
    assert.deepEqual(QUALITY_PRESETS[L].vfog, VFOG_RULES.tiers[L]);
    assert.equal(QUALITY_PRESETS[L].specOcc, VFOG_RULES.specOcc.tiers[L]);
  }
  for (const L of ['low', 'lowest']) assert.equal(vfogConfig(VFOG_TIERS[L]).on, false, L);
  for (const L of ['medium', 'high', 'ultra']) assert.equal(vfogConfig(VFOG_TIERS[L]).on, true, L);
  const cells = (L) => VFOG_TIERS[L].rows ** 2 * VFOG_TIERS[L].slices;
  assert.ok(cells('medium') < cells('high') / 2 && cells('high') < cells('ultra'), 'medium cheaper');
  assert.ok(VFOG_TIERS.medium.lights < VFOG_TIERS.high.lights && VFOG_TIERS.medium.far < VFOG_TIERS.high.far);
  assert.equal(vfogConfig(VFOG_TIERS.ultra, { off: true }).on, false, 'Graphics › Volumetric fog off');
  assert.match(vfogConfig(VFOG_TIERS.low).why, /tier/);
  // the specular occlusion: where the AO is (high, ultra), off below
  assert.equal(soConfig(QUALITY_PRESETS.high.specOcc, { ao: QUALITY_PRESETS.high.ao }).on, true);
  assert.equal(soConfig(QUALITY_PRESETS.ultra.specOcc, { ao: QUALITY_PRESETS.ultra.ao }).on, true);
  for (const L of ['medium', 'low', 'lowest']) assert.equal(soConfig(QUALITY_PRESETS[L].specOcc, { ao: QUALITY_PRESETS[L].ao }).on, false, L);
  assert.equal(soConfig(1, { ao: false }).on, false, 'no AO, none');
});

test('the settings: Graphics › Volumetric fog, on by default, kept off when turned off', async () => {
  const { defaults, load } = await import('../src/ui/settings.js');
  assert.equal(defaults().graphics.volumetricFog, true);
  const store = (v) => ({ getItem: () => JSON.stringify(v) });
  assert.equal(load(store({ graphics: { volumetricFog: false } })).graphics.volumetricFog, false);
  assert.equal(load(store({ graphics: {} })).graphics.volumetricFog, true);
  assert.match(src('ui/gameMenu.js'), /this\.check\(body, t\('g\.vfog'\), G, 'volumetricFog'\)/);
  assert.match(src('main.js'), /view\.setVolumetricFog\(G\.volumetricFog\)/);
  const i18n = src('ui/i18n.js');
  assert.equal((i18n.match(/'g\.vfog':/g) ?? []).length, 2, 'English and Dutch');
});

/* ------------------------------------------------------------------ the chain ------------------------------------------------------------------ */

test('the chain switches it by the tier and the setting; its place: after the SSR, before the media, the guard, the bloom', async () => {
  const post = src('render/post.js');
  const ctor = post.slice(post.indexOf('constructor(renderer, scene, camera, overlay)'), post.indexOf('  configure(p)'));
  const order = [...ctor.matchAll(/composer\.addPass\(([^)]*\)?)\)/g)].map((m) => m[1]);
  const at = (k) => order.findIndex((o) => o.includes(k));
  assert.ok(at('this.vfog') > at('this.ssr') && at('this.ssr') > at('ao'));
  for (const k of ['this.groundFog', 'this.firefly', 'this.bloom', 'new OutputPass()', 'this.taaPass']) assert.ok(at(k) > at('this.vfog'), k);
  assert.equal((ctor.match(/new RenderPass\(/g) ?? []).length, 1, 'still one draw of the scene');

  const { PostFX } = await import('../src/render/post.js');
  const { TemporalAA } = await import('../src/render/taa.js');
  const { materialWriting } = await import('../src/render/velocity.js');
  const on = () => ({ enabled: false });
  const vfog = { enabled: false, cfg: null, configure(c) { this.cfg = c; } };
  const ssr = { enabled: false, configure() {} };
  const P = Object.assign(Object.create(PostFX.prototype), {
    ao: { enabled: false, updateGtaoMaterial() {} }, overlayEarly: on(), overlayLate: on(), bloom: on(), firefly: { uniforms: { uSpeckle: {} } }, grade: on(),
    temporal: new TemporalAA(), motion: on(), taaPass: on(), smaa: on(), fxaa: on(), taaWhyNot: '', taaBroken: '', ssr, vfog, vfogUserOff: false,
  });
  P.configure({ ...QUALITY_PRESETS.high });
  assert.ok(vfog.enabled && P.vfogOn && vfog.cfg.slices === VFOG_TIERS.high.slices, 'high: on');
  assert.ok(P.soOn && P.soStrength === 1 && materialWriting(), 'high: the specular occlusion, the material output drawn');
  P.configure({ ...QUALITY_PRESETS.medium });
  assert.ok(vfog.enabled && vfog.cfg.slices === VFOG_TIERS.medium.slices, 'medium: on, cheaper');
  assert.ok(!P.soOn && !materialWriting(), 'medium: no AO, no specular occlusion');
  P.configure({ ...QUALITY_PRESETS.low });
  assert.ok(!vfog.enabled, 'low: off');
  P.configure({ ...QUALITY_PRESETS.ultra, ssrOff: true });
  assert.ok(P.soOn && materialWriting(), 'the material output for the specular occlusion alone');
  P.setVolumetricFog(false);
  assert.ok(!vfog.enabled, 'the setting off');
  P.setVolumetricFog(true);
  assert.ok(vfog.enabled);
  P.configure({ ...QUALITY_PRESETS.ultra, taaOff: true });
  assert.ok(!materialWriting(), 'no TAA: no material output (the AO alone)');
});

test('the pass: three draws, none of the scene (inject and integrate into its atlas, the apply over the frame or copied with it)', () => {
  const drawn = [];
  const R = {
    autoClear: true,
    rt: null,
    setRenderTarget(t) { this.rt = t; },
    getRenderTarget() { return this.rt; },
    render(obj) { drawn.push({ obj, target: this.rt, autoClear: this.autoClear }); },
  };
  const mk = () => {
    const t = new THREE.WebGLRenderTarget(32, 18, { type: THREE.HalfFloatType, count: 3 });
    t.depthTexture = new THREE.DepthTexture(32, 18);
    return t;
  };
  const S = mk(), O = mk();
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  cam.updateMatrixWorld();
  const scene = new THREE.Scene();
  const post = { sceneTarget: S, camera: cam, scene };
  const pass = new FroxelFogPass(post);
  pass.configure(vfogConfig(VFOG_TIERS.high));
  pass.setSize(1920, 1080);
  const g = pass.grid;
  assert.deepEqual([pass.hist[0].width, pass.hist[0].height], [g.width, g.height]);
  assert.deepEqual([pass.integ.width, pass.integ.height], [g.width, g.height]);
  // after the AO: over the frame (the scene's depth in the other target)
  pass.render(R, S, O);
  assert.equal(drawn.length, 3);
  assert.ok(drawn.every((d) => d.obj !== scene && d.obj.isMesh), 'quads only');
  assert.equal(drawn[0].target, pass.hist[0]);
  assert.equal(drawn[1].target, pass.integ);
  assert.equal(drawn[2].target, O);
  assert.equal(drawn[2].autoClear, false, 'blended over the frame');
  assert.equal(pass.needsSwap, false);
  assert.equal(pass.applyMat.blendDst, THREE.SrcAlphaFactor, 'colour × T + S');
  assert.equal(pass.injectMat.uniforms.uHistory.value, 0, 'no history on the first frame');
  assert.equal(pass.injectMat.uniforms.tHist.value, pass.hist[1].texture);
  // no AO: the frame copied with the fog into the other target (its depth not read while drawn into)
  drawn.length = 0;
  post.sceneTarget = O;
  pass.render(R, S, O);
  assert.equal(drawn[2].target, S);
  assert.equal(pass.needsSwap, true);
  assert.equal(pass.applyMat.uniforms.tDiffuse.value, O.texture);
  assert.equal(pass.applyMat.uniforms.tDepth.value, O.depthTexture);
  assert.equal(drawn[0].target, pass.hist[1], 'ping-pong');
  assert.equal(pass.injectMat.uniforms.uHistory.value, VFOG_TIERS.high.history, 'the camera still: the history kept');
  // a cut: the history thrown away
  cam.position.set(50, 0, 0);
  cam.updateMatrixWorld();
  pass.render(R, S, O);
  assert.equal(pass.injectMat.uniforms.uHistory.value, 0);
  pass.dispose();
});

test('the pass takes the frame\'s medium, sun, shadow, carve and lamps', () => {
  const pass = new FroxelFogPass({ camera: new THREE.PerspectiveCamera() });
  pass.configure(vfogConfig(VFOG_TIERS.medium));
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  sun.shadow.map = { depthTexture: new THREE.DepthTexture(4, 4) };
  const lamps = Array.from({ length: 5 }, (_, i) => ({ p: [i, 2, 0], range: 8, dir: [0, -1, 0], cosOuter: -2, cosInner: -1, col: [1, 1, 1] }));
  const fog = new THREE.FogExp2(0xa0a8b0, 0.01);
  pass.setScene({ weather: { fog: 1 }, groundY: 3, sun, sunDir: new THREE.Vector3(0, 1, 0), sunCol: new THREE.Color(2, 2, 2), skyCol: new THREE.Color(0.5, 0.5, 0.6), fog, sunShare: 0.5, lamps, fire: { pos: new THREE.Vector3(1, 0, 1), strength: 0.5 } });
  const U = pass.injectMat.uniforms;
  assert.equal(U.uGroundY.value, 3);
  assert.ok(near(U.uMed.value[0].w, VFOG_RULES.medium.fog.density), 'the fog term');
  assert.equal(U.uShadowOn.value, 1);
  assert.equal(U.uLampN.value, VFOG_TIERS.medium.lights, 'the tier\'s lamps at most');
  assert.ok(near(U.uFogK.value, 0.01));
  assert.ok(U.uCarveCol.value.r > 0 && near(U.uCarveCol.value.r, fog.color.r * VFOG_RULES.light.carve * 0.5));
  assert.ok(near(U.uFireP.value.w, VFOG_RULES.smoke.density * 0.5));
  // no shadow map: no carve (nothing to say where the shade is)
  sun.castShadow = false;
  pass.setScene({ weather: {}, sun, fog, sunShare: 1 });
  assert.equal(U.uShadowOn.value, 0);
  assert.equal(U.uCarveCol.value.r, 0);
  assert.equal(U.uFireP.value.w, 0);
  pass.dispose();
});

test('the shaders: the grid, the medium, the phase, the shadow, the history, the integration and the apply from the rules', () => {
  for (const k of ['vfDepth', 'vfSliceOf', 'vfShadow', 'vfHG', 'vfHistory', 'uPrevView', 'uMedH', 'uLampN', 'uCarveCol', 'uFireP', 'FADE_FROM', 'mix(cur, hst, uHistory)']) assert.ok(VFOG_INJECT.includes(k), k);
  assert.ok(VFOG_INJECT.includes(`#define FADE_FROM ${VFOG_RULES.medium.fadeFrom}`));
  assert.ok(VFOG_INJECT.includes(`#define NOISE ${VFOG_RULES.medium.noise}`));
  assert.ok(VFOG_INJECT.includes(`#define TERMS ${VFOG_TERMS}`));
  for (const k of ['texelFetch(tInject', '(1.0 - Tj) / st', 'Tr *= Tj', 'MAX_SLICES']) assert.ok(VFOG_INTEGRATE.includes(k), k);
  for (const k of ['vfSliceOf', 'c.rgb * a.a + a.rgb', 'uOver']) assert.ok(VFOG_APPLY.includes(k), k);
  // the tier in uniforms: one program for every tier, nothing compiled again at a change
  for (const s of [VFOG_INJECT, VFOG_INTEGRATE, VFOG_APPLY]) assert.ok(!/\$\{|undefined|NaN/.test(s));
  // the GLSL's slice depth as the CPU's
  const n = 0.5, far = 96, o = 4, L = Math.log((far + o) / (n + o));
  const glslDepth = (s) => (n + o) * Math.exp(s * L) - o;
  for (const s of [0, 0.25, 0.7, 1]) assert.ok(near(glslDepth(s), sliceDepth(s, n, far, o)));
});

test('GLSL: each program is a whole fragment shader (one main, balanced braces, every uniform it reads declared)', () => {
  for (const [name, s] of [['inject', VFOG_INJECT], ['integrate', VFOG_INTEGRATE], ['apply', VFOG_APPLY], ['so blend', SO_BLEND_FRAG]]) {
    assert.equal((s.match(/\bvoid main\(\)/g) ?? []).length, 1, name);
    assert.equal((s.match(/\{/g) ?? []).length, (s.match(/\}/g) ?? []).length, `${name}: braces`);
    assert.equal((s.match(/\(/g) ?? []).length, (s.match(/\)/g) ?? []).length, `${name}: parentheses`);
    const declared = new Set([...s.matchAll(/uniform\s+(?:highp\s+|lowp\s+|mediump\s+)?\w+\s+([\w\s,[\]]+);/g)].flatMap((m) => m[1].split(',').map((x) => x.trim().replace(/\[.*$/, ''))));
    for (const u of new Set(s.match(/\bu[A-Z]\w*|\bt[A-Z]\w*/g))) assert.ok(declared.has(u), `${name}: ${u} declared`);
  }
});

/* ------------------------------------------------------------- specular occlusion ------------------------------------------------------------- */

test('Lagarde\'s specular occlusion: the formula, 1 where open, the AO for the roughest, more than the AO head-on and less at grazing for the smooth', () => {
  for (const [n, a, r] of [[0.5, 0.6, 0.3], [1, 0.2, 0], [0.1, 0.9, 0.8]]) {
    const ref = Math.min(1, Math.max(0, Math.pow(n + a, Math.pow(2, -16 * r - 1)) - 1 + a));
    assert.ok(near(lagardeSO(n, a, r), ref));
  }
  for (const n of [0, 0.5, 1]) for (const r of [0, 0.5, 1]) assert.ok(near(lagardeSO(n, 1, r), 1), 'open: none');
  assert.ok(Math.abs(lagardeSO(0.7, 0.4, 1) - 0.4) < 1e-3, 'the roughest: the AO');
  assert.ok(lagardeSO(1, 0.5, 0) > 0.5, 'smooth, head-on: less than the AO');
  assert.ok(lagardeSO(0.05, 0.5, 0) < 0.5, 'smooth, grazing (a crease seen along it): more');
  assert.equal(lagardeSO(0, 0, 0.5), 0, 'fully closed');
  // three's computeSpecularOcclusion is this formula (the baked aoMap's)
  const three = fs.readFileSync(new URL('../node_modules/three/src/renderers/shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js', import.meta.url), 'utf8');
  assert.match(three, /pow\( dotNV \+ ambientOcclusion, exp2\( - 16\.0 \* roughness - 1\.0 \) \) - 1\.0 \+ ambientOcclusion/);
  assert.match(SO_GLSL, /pow\(max\(NdotV, 0\.0\) \+ ao, exp2\(-16\.0 \* r - 1\.0\)\) - 1\.0 \+ ao/);
});

test('the specular share and the blend: a metal all specular, a rough dielectric little; without the material output the AO alone', () => {
  assert.ok(near(specShare(0.8, 0.3, 1), 1));
  assert.ok(specShare(1, 0.8, 0) < 0.01);
  assert.ok(specShare(0.05, 0, 0) > 0.7, 'a smooth dielectric at grazing: its Fresnel');
  assert.ok(near(specShare(1, 0, 0), SO_RULES.f0));
  const ao = 0.5, I = 0.85;
  assert.ok(near(soBlend({ ao, intensity: I, hasMat: false }), 1 - I * 0.5), 'the old blend');
  assert.ok(near(soBlend({ ao, intensity: I, rough: 1, metal: 0, NdotV: 1 }), 1 - I * 0.5, 1e-3), 'a rough matt surface: the AO');
  // a smooth metal in a crease seen at grazing: darker than the AO alone
  assert.ok(soBlend({ ao, intensity: I, rough: 0.1, metal: 1, NdotV: 0.05 }) < 1 - I * 0.5);
  assert.ok(near(soBlend({ ao, intensity: I, rough: 0.1, metal: 1, NdotV: 0.05, strength: 0 }), 1 - I * 0.5));
});

test('GTAO\'s blend made specular-aware once; soFrame gives it the depth and the material output, or the AO alone', async () => {
  const { GTAOPass } = await import('three/addons/postprocessing/GTAOPass.js');
  const ao = Object.create(GTAOPass.prototype);
  ao.blendMaterial = new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null }, intensity: { value: 1 } }, fragmentShader: 'void main(){}' });
  const U = installSpecOcc(ao);
  assert.equal(ao.blendMaterial.fragmentShader, SO_BLEND_FRAG);
  assert.equal(installSpecOcc(ao), U, 'once');
  for (const k of ['soLagarde', 'soShare', 'tMat', 'tDepth', 'uSO', 'mix(1.0, texel.r, intensity)']) assert.ok(SO_BLEND_FRAG.includes(k), k);
  const d = new THREE.DepthTexture(4, 4), m = new THREE.Texture();
  soFrame(ao, { depth: d, mat: m, camera: new THREE.PerspectiveCamera(), width: 100, height: 50, strength: 1 });
  assert.equal(U.uSO.value, 1);
  assert.equal(U.tMat.value, m);
  assert.ok(near(U.uTexel.value.x, 0.01));
  soFrame(ao, { depth: d, mat: null, strength: 1 });
  assert.equal(U.uSO.value, 0, 'no material output: the AO alone');
  // the SSR's reflection under it too
  const ssr = src('render/ssr.js');
  assert.match(ssr, /SO_GLSL/);
  assert.match(ssr, /float so = soLagarde\(/);
  assert.match(ssr, /w \*= mix\(1\.0, so, uSO\);/);
  assert.match(src('render/post.js'), /installSpecOcc\(ao\)/);
});

/* --------------------------------------------------------------- the WebGPU path --------------------------------------------------------------- */

const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;

function wgsl(fragmentNode) {
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = (...a) => errors.push(a.join(' '));
  console.warn = (...a) => errors.push(a.join(' '));
  try {
    const m = new W.NodeMaterial();
    m.fragmentNode = fragmentNode;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
    const scene = new THREE.Scene();
    scene.add(mesh);
    const b = new W.WGSLNodeBuilder(mesh, R);
    b.scene = scene;
    b.camera = new THREE.PerspectiveCamera();
    b.material = m;
    b.build();
    return { fs: b.fragmentShader, errors };
  } finally {
    console.error = oe;
    console.warn = ow;
  }
}

test('WebGPU: the fog\'s march compiled to WGSL (no errors), its uniforms filled as WebGL\'s', async () => {
  const { fogUniforms, setFogUniforms, fogMarchNode, soNode } = await import('../src/render/tslFog.js');
  const { texture, float, vec4 } = await import('three/tsl');
  const U = fogUniforms();
  const col = texture(new THREE.Texture());
  // (the scene pass's depth: a render target's, as the node post's)
  const rt = new THREE.RenderTarget(4, 4, { depthTexture: new THREE.DepthTexture(4, 4) });
  const depth = texture(rt.depthTexture);
  const out = wgsl(fogMarchNode(col, depth, U, { steps: VFOG_TIERS.high.steps, lights: VFOG_TIERS.high.lights }));
  assert.deepEqual(out.errors, []);
  assert.match(out.fs, /fn main/);
  assert.match(out.fs, /loop|for\s*\(/, 'the march a loop, not unrolled');
  assert.ok(/exp\(/.test(out.fs) && /pow\(/.test(out.fs));
  setFogUniforms(U, { weather: { fog: 1 }, groundY: 2, sunDir: new THREE.Vector3(0, 1, 0), sunCol: new THREE.Color(1, 1, 1), lamps: [{ p: [1, 2, 3], range: 5, dir: [0, -1, 0], cosOuter: -2, cosInner: -1, col: [2, 2, 2] }], fire: { pos: new THREE.Vector3(), strength: 1 }, lights: 4 });
  assert.ok(near(U.med.array[0].w, VFOG_RULES.medium.fog.density));
  assert.equal(U.groundY.value, 2);
  assert.equal(U.lampP.array[0].x, 1);
  assert.equal(U.lampC.array[1].x, 0, 'the unused lamps dark');
  assert.ok(near(U.fireP.value.w, VFOG_RULES.smoke.density));
  const so = wgsl(vec4(soNode(float(0.5), float(0.6), float(0.3), float(1), float(1)), 0, 0, 1));
  assert.deepEqual(so.errors, []);
  assert.match(so.fs, /exp2\(/);
});

test('WebGPU: the node post builds the fog and the specular occlusion by the tier and the setting', async () => {
  const { NodePost } = await import('../src/render/nodePost.js');
  const p = new NodePost(R, new THREE.Scene(), new THREE.PerspectiveCamera());
  p.configure({ ...QUALITY_PRESETS.high });
  assert.ok(p.vfogOn && p.fogNode, 'high: the fog');
  assert.ok(p.aoNode, 'high (TAA on): the GTAO for the specular occlusion');
  p.configure({ ...QUALITY_PRESETS.low });
  assert.ok(!p.vfogOn && !p.fogNode, 'low: none');
  p.configure({ ...QUALITY_PRESETS.medium });
  assert.ok(p.fogNode && !p.aoNode, 'medium: the fog, no specular occlusion');
  p.setVolumetricFog(false);
  assert.ok(!p.fogNode, 'the setting off');
  p.setFog({ weather: { fog: 1 } });
  p.free();
});
