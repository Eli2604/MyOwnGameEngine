// WP-FOG2 (AAA-24's Left; docs/engine/rendering/lighting-and-frame.md "Volumetric fog", "Specular occlusion"): the lamps'
// shadows in the froxel fog, the ground under each cell (a map round the eye, pooled toward the low ground), GTAO with
// bent normals (the diffuse by the sky through the open cone, the specular by the cones' overlap), the WebGPU march's
// ground at the ray's ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import {
  VFOG_RULES, VFOG_TIERS, VFOG_INJECT, VFOG_SHADOW_POINTS, VFOG_SHADOW_SPOTS, vfogConfig, lampShadowOf, lampShadowSlots, groundGrid, poolGround,
  FogGround, FroxelFogPass, mediumAt, weatherMedium,
} from '../src/render/froxelFog.js';
import {
  BENT_RULES, BENT_PATCH, bentConfig, bentDiffuse, capsIntersection, conesSO, installBentNormals, installSpecOcc, soFrame, SO_GLSL, SO_BLEND_FRAG,
} from '../src/render/specularOcclusion.js';
import { QUALITY_LEVELS, QUALITY_PRESETS, TIER_SECTIONS } from '../src/render/quality.js';

const src = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e * Math.max(1, Math.abs(a), Math.abs(b));

/* ------------------------------------------------------------------ the tiers ------------------------------------------------------------------ */

test('the tiers: shadowLamps and aoBent from the rules, capped by the lamps and the shader\'s slots', () => {
  for (const L of QUALITY_LEVELS) {
    assert.equal(QUALITY_PRESETS[L].vfog.shadowLamps, VFOG_RULES.tiers[L].shadowLamps, L);
    assert.equal(TIER_SECTIONS.aoBent[L], BENT_RULES.tiers[L], L);
    assert.equal(QUALITY_PRESETS[L].aoBent, BENT_RULES.tiers[L], L);
  }
  assert.ok(VFOG_TIERS.ultra.shadowLamps > VFOG_TIERS.high.shadowLamps && VFOG_TIERS.high.shadowLamps > VFOG_TIERS.medium.shadowLamps);
  assert.equal(VFOG_TIERS.low.shadowLamps, 0);
  for (const L of ['ultra', 'high', 'medium']) {
    const c = vfogConfig(VFOG_TIERS[L]);
    assert.ok(c.shadowLamps <= c.lights && c.shadowLamps <= VFOG_SHADOW_POINTS + VFOG_SHADOW_SPOTS, L);
  }
  assert.equal(vfogConfig({ ...VFOG_TIERS.high, lights: 1, shadowLamps: 4 }).shadowLamps, 1, 'never more than the lamps');
  // the bent normals: where the AO is (high, ultra), off below, off where the GTAO could not be patched
  assert.equal(bentConfig(QUALITY_PRESETS.high.aoBent, { ao: QUALITY_PRESETS.high.ao }).on, true);
  for (const L of ['medium', 'low', 'lowest']) assert.equal(bentConfig(QUALITY_PRESETS[L].aoBent, { ao: QUALITY_PRESETS[L].ao }).on, false, L);
  assert.equal(bentConfig(1, { ao: true, ready: false }).strength, 0);
});

/* --------------------------------------------------------------- the lamps' shadows --------------------------------------------------------------- */

const cubeMapped = (l, intensity = 1) => {
  l.castShadow = true;
  const depthTexture = new THREE.DepthTexture(4, 4);
  depthTexture.compareFunction = THREE.LessEqualCompare;
  l.shadow.map = { isWebGLCubeRenderTarget: !!l.isPointLight, depthTexture };
  l.shadow.intensity = intensity;
  return l;
};

test('a lamp\'s shadow map as the fog reads it: a point light\'s cube, a spot light\'s 2D map; none unless drawn and comparing', () => {
  const p = cubeMapped(new THREE.PointLight(0xffffff, 5, 12));
  p.shadow.camera.near = 0.2;
  p.shadow.bias = -0.001;
  const sp = lampShadowOf(p);
  assert.equal(sp.kind, 'point');
  assert.equal(sp.map, p.shadow.map.depthTexture);
  assert.equal(sp.near, 0.2);
  assert.equal(sp.far, 12, 'the light\'s distance (three draws its cube to it)');
  assert.ok(near(sp.bias, -0.001 + VFOG_RULES.lampShadows.bias));
  const s = cubeMapped(new THREE.SpotLight(0xffffff, 5, 20, 0.6));
  const ss = lampShadowOf(s);
  assert.equal(ss.kind, 'spot');
  assert.equal(ss.matrix, s.shadow.matrix);
  // not drawn, not casting, not a comparison map (the basic shadow type): none
  assert.equal(lampShadowOf(cubeMapped(new THREE.PointLight(), 0)), null, 'the rig\'s idle slot (intensity 0)');
  const off = cubeMapped(new THREE.SpotLight());
  off.castShadow = false;
  assert.equal(lampShadowOf(off), null);
  const basic = cubeMapped(new THREE.SpotLight());
  basic.shadow.map.depthTexture.compareFunction = null;
  assert.equal(lampShadowOf(basic), null);
  const noCube = cubeMapped(new THREE.PointLight());
  noCube.shadow.map.isWebGLCubeRenderTarget = false;
  assert.equal(lampShadowOf(noCube), null, 'a point light without its cube');
  assert.equal(lampShadowOf(null), null);
});

test('the shadow slots: the tier\'s cap in all, the shader\'s slots of each kind, the strongest lamps first', () => {
  const mk = (kind) => ({ light: { kind } });
  const of = (l) => (l.kind ? { kind: l.kind } : null);
  const lamps = [mk('point'), mk('spot'), mk('point'), mk(null), mk('point'), mk('spot'), { p: [0, 0, 0] }];
  const s4 = lampShadowSlots(lamps, 4, 2, 2, of);
  assert.deepEqual(s4.map((x) => x && `${x.kind}${x.slot}`), ['point0', 'spot0', 'point1', null, null, 'spot1', null]);
  const s1 = lampShadowSlots(lamps, 1, 2, 2, of);
  assert.deepEqual(s1.map((x) => x && `${x.kind}${x.slot}`), ['point0', null, null, null, null, null, null], 'medium: one');
  assert.ok(lampShadowSlots(lamps, 0, 2, 2, of).every((x) => x === null), 'none below');
  assert.deepEqual(lampShadowSlots([], 4), []);
});

test('the pass gives each shadowed lamp its slot: the map, its near and far or its matrix, the bias and intensity', () => {
  const pass = new FroxelFogPass({ camera: new THREE.PerspectiveCamera() });
  pass.configure(vfogConfig(VFOG_TIERS.ultra));
  const p = cubeMapped(new THREE.PointLight(0xffffff, 5, 10));
  p.shadow.camera.near = 0.3;
  const s = cubeMapped(new THREE.SpotLight(0xffffff, 5, 20, 0.5));
  s.shadow.matrix.makeTranslation(1, 2, 3);
  const plain = new THREE.PointLight(0xffffff, 5, 10);
  const rec = (l, x) => ({ p: [x, 2, 0], range: 10, dir: [0, -1, 0], cosOuter: l.isSpotLight ? 0.8 : -2, cosInner: l.isSpotLight ? 0.9 : -1, col: [5, 5, 5], light: l });
  pass.setScene({ weather: { fog: 1 }, lamps: [rec(p, 0), rec(plain, 1), rec(s, 2)] });
  const U = pass.injectMat.uniforms;
  assert.equal(U.uLampN.value, 3);
  assert.deepEqual(U.uLampS.value[0].toArray().slice(0, 2), [1, 0], 'the point light: cube slot 0');
  assert.deepEqual(U.uLampS.value[1].toArray(), [0, 0, 0, 0], 'no shadow: no slot');
  assert.deepEqual(U.uLampS.value[2].toArray().slice(0, 2), [2, 0], 'the spot light: 2D slot 0');
  assert.equal(U.uPtSh0.value, p.shadow.map.depthTexture);
  assert.deepEqual(U.uPtNF.value[0].toArray(), [0.3, 10]);
  assert.equal(U.uSpSh0.value, s.shadow.map.depthTexture);
  assert.ok(U.uSpM.value[0].equals(s.shadow.matrix));
  assert.equal(U.uLampS.value[0].w, 1, 'the shadow\'s intensity');
  assert.equal(pass.stats.shadowLamps, 2);
  // medium: one; and the slots let go when the lamps go
  pass.configure(vfogConfig(VFOG_TIERS.medium));
  pass.setScene({ weather: {}, lamps: [rec(p, 0), rec(s, 2)] });
  assert.equal(pass.stats.shadowLamps, 1);
  assert.equal(U.uSpSh0.value, null);
  pass.setScene({ weather: {}, lamps: [] });
  assert.equal(U.uPtSh0.value, null);
  assert.equal(pass.stats.shadowLamps, 0);
  pass.dispose();
});

test('the inject shader: each lamp lit through its own shadow map (constant slots), the medium over the ground under the cell', () => {
  for (const k of ['samplerCubeShadow uPtSh0', 'sampler2DShadow uSpSh0', 'vfPtShadow', 'vfSpShadow', 'vfLampShadow(i, wp, v)', 'vfGround(wp.xz)', 'tGround', 'uGroundBox', 'uPool']) {
    assert.ok(VFOG_INJECT.includes(k), k);
  }
  assert.equal((VFOG_INJECT.match(/uniform samplerCubeShadow/g) ?? []).length, VFOG_SHADOW_POINTS);
  assert.equal((VFOG_INJECT.match(/uniform sampler2DShadow uSpSh/g) ?? []).length, VFOG_SHADOW_SPOTS);
  // a sampler array is read with a constant index only: each slot by name
  assert.ok(!/uPtSh\[|uSpSh\[/.test(VFOG_INJECT));
  assert.match(VFOG_INJECT, /if \(k == 1\) sh = vfPtShadow\(uPtSh1, v, uPtNF\[1\], s\.z\)/);
  // three's point-light depth: far / range + bias − near·far / (range · z) along the face's axis
  assert.match(VFOG_INJECT, /nf\.y \/ \(nf\.y - nf\.x\) \+ bias - nf\.x \* nf\.y \/ \(\(nf\.y - nf\.x\) \* z\)/);
  const three = fs.readFileSync(new URL('../node_modules/three/src/renderers/shaders/ShaderChunk/shadowmap_pars_fragment.glsl.js', import.meta.url), 'utf8');
  assert.match(three, /float depthA = shadowCameraFar \/ depthRange \+ shadowBias;/);
  assert.ok(!VFOG_INJECT.includes('wp.y - uGroundY'), 'not the eye\'s ground alone');
  assert.ok(!/\$\{|undefined|NaN/.test(VFOG_INJECT));
});

/* ------------------------------------------------------------------ the ground ------------------------------------------------------------------ */

// a valley along x = 0 (its floor at 0), hills rising 0.5 m a metre either side to 30 m; a 6 m house at x 10..12
const valley = (x, z) => Math.min(30, Math.abs(x) * 0.5) + (x >= 10 && x < 12 && Math.abs(z) < 3 ? 6 : 0);

test('the ground map: the lowest of each cell\'s columns (a house smaller than a cell gone), the low ground round it, a fallback', () => {
  const n = 32, half = 64;
  const { ground, low, cell } = groundGrid(valley, 0, 0, half, n, { sub: 2, radius: 30, fallback: -5 });
  assert.equal(cell, 4);
  const at = (A, x, z) => A[Math.floor((x + half) / cell) + n * Math.floor((z + half) / cell)];
  assert.ok(at(ground, 1, 0) < 1, 'the valley floor');
  assert.ok(near(at(ground, 41, 0), 20.5, 0.05), 'the hillside: the lowest column of the cell');
  // the house at 10..12 in the cell 8..12: its lowest column the ground beside it
  assert.ok(at(ground, 10.5, 0) < 5, 'the house left out (its roof 11.5 m)');
  // the low ground within 30 m: the valley's floor from the hillside 20 m up, not from the ridge 60 m off
  assert.ok(at(low, 21, 0) < 1);
  assert.ok(at(low, 61, 0) > 10);
  for (let i = 0; i < n * n; i++) assert.ok(low[i] <= ground[i] + 1e-9, 'the low never over the ground');
  // no number: the fallback
  const g2 = groundGrid(() => NaN, 0, 0, 8, 4, { fallback: -5 });
  assert.ok(g2.ground.every((v) => v === -5));
  assert.equal(poolGround(20, 0, 0.5), 10);
  assert.equal(poolGround(20, 0, 0), 20);
});

test('the map round the eye: refilled as the eye moves, the world changes or time passes; read bilinear and pooled; the eye\'s ground outside', () => {
  const G = new FogGround();
  const R = VFOG_RULES.ground;
  const eye = new THREE.Vector3(0, 40, 0);
  const far = 96;
  assert.equal(G.update({ eye, far, heightAt: valley, key: 'w', time: 0, fallback: 0 }), true);
  assert.equal(G.box.w, R.cells);
  const cell = 1 / G.box.z;
  assert.ok(near(cell, (2 * far * R.margin) / R.cells));
  assert.equal(G.update({ eye, far, heightAt: valley, key: 'w', time: 0.1 }), false, 'still: kept');
  eye.x += cell * (R.refreshCells - 0.6);
  assert.equal(G.update({ eye, far, heightAt: valley, key: 'w', time: 0.2 }), false, 'a little: kept');
  eye.x += cell * 2;
  assert.equal(G.update({ eye, far, heightAt: valley, key: 'w', time: 0.3 }), true, 'moved: refilled');
  assert.equal(G.update({ eye, far, heightAt: valley, key: 'other', time: 0.4 }), true, 'a new world');
  assert.equal(G.update({ eye, far, heightAt: valley, key: 'other', time: 0.4 + R.everyS }), true, 'time');
  assert.equal(G.tex.image.width, R.cells);
  assert.equal(G.tex.format, THREE.RGFormat);
  assert.equal(G.tex.type, THREE.FloatType);
  // read: the valley's floor low, the hillside pooled toward it, the eye's ground outside
  eye.set(0, 40, 0);
  G.update({ eye, far, heightAt: valley, key: 'w2', time: 10 });
  const floor = G.groundAt(0, 0, 99), side = G.groundAt(30, 0, 99);
  assert.ok(floor < 2, `the floor ${floor.toFixed(2)}`);
  const raw = Math.min(30, 30 * 0.5);
  assert.ok(side < raw && side > raw * (1 - R.pool) - 3, `the hillside pooled ${side.toFixed(2)} (its ground ${raw})`);
  assert.equal(G.groundAt(1e4, 0, 99), 99, 'outside the map');
  // the fog: thicker in the valley than on the hill at the same height over each
  const terms = weatherMedium({ fog: 1 });
  const sFloor = mediumAt(terms, 5 + valley(0, 0) - floor).sigma, sSide = mediumAt(terms, 5 + valley(30, 0) - side).sigma;
  assert.ok(sFloor > sSide * 1.3, 'fog in the valley sits in the valley');
  // none: the box off (the eye's ground in the shader)
  assert.equal(G.update({ eye, far, heightAt: null }), false);
  assert.equal(G.box.w, 0);
  G.dispose();
});

test('the pass fills the map from the view\'s columns, or reads the eye\'s ground alone', () => {
  const pass = new FroxelFogPass({ camera: new THREE.PerspectiveCamera() });
  pass.configure(vfogConfig(VFOG_TIERS.high));
  const U = pass.injectMat.uniforms;
  pass.setScene({ weather: { fog: 1 }, groundY: 2, eye: new THREE.Vector3(), groundAt: valley, groundKey: 1, time: 0 });
  assert.equal(U.tGround.value, pass.ground.tex);
  assert.equal(U.uGroundBox.value.w, VFOG_RULES.ground.cells);
  assert.equal(U.uPool.value, VFOG_RULES.ground.pool);
  assert.equal(pass.stats.groundFills, 1);
  pass.setScene({ weather: { fog: 1 }, groundY: 2 });
  assert.equal(U.uGroundBox.value.w, 0, 'no columns: the ground under the eye');
  assert.equal(U.uGroundY.value, 2);
  pass.dispose();
  // the view hands it the columns (render/view.js fogGroundAt) and the eye
  const view = src('render/view.js');
  assert.match(view, /groundAt: this\.world\?\.colTop \? e\.groundAt : null/);
  assert.match(view, /fogGroundAt\(x, z\)/);
});

test('the view\'s column ground: the top of the ground\'s materials under a house or a tree; NaN outside the world', async () => {
  const { View } = await import('../src/render/view.js');
  const { MATERIALS } = await import('../src/sim/materials.js');
  const id = (n) => MATERIALS.findIndex((m) => m.name === n);
  const nx = 4, ny = 16, nz = 1, h = 0.5;
  const mat = new Uint8Array(nx * ny * nz), colTop = new Int16Array(nx * nz).fill(-1);
  const put = (x, y, m) => {
    mat[x + nx * (y + ny * 0)] = id(m);
    colTop[x] = Math.max(colTop[x], y);
  };
  for (let x = 0; x < nx; x++) for (let y = 0; y <= 3; y++) put(x, y, 'soil');
  for (let y = 4; y <= 10; y++) put(1, y, 'brick'); // a wall on the soil
  for (let y = 4; y <= 12; y++) put(2, y, 'oak'); // a tree
  for (let y = 0; y <= 6; y++) put(3, y, 'concrete'); // a slab with no ground under it
  const v = Object.create(View.prototype);
  v.world = { nx, ny, nz, h, mat, colTop };
  v.root = new THREE.Object3D();
  v.root.updateMatrixWorld();
  assert.equal(v.fogGroundAt(0.25, 0.25), 2, 'bare soil: its top');
  assert.equal(v.fogGroundAt(0.75, 0.25), 2, 'under the wall: the soil');
  assert.equal(v.fogGroundAt(1.25, 0.25), 2, 'under the tree: the soil');
  assert.equal(v.fogGroundAt(1.75, 0.25), 3.5, 'no ground material: its top solid');
  assert.ok(Number.isNaN(v.fogGroundAt(-3, 0)), 'outside');
  v.world = null;
  assert.ok(Number.isNaN(v.fogGroundAt(0, 0)));
});

/* --------------------------------------------------------------- bent normals --------------------------------------------------------------- */

test('the bent diffuse: 1 open, about the AO with no sky tilt, darker where the bent normal looks down, lighter toward the sky', () => {
  assert.ok(near(bentDiffuse(1, 1, 1), 1));
  assert.ok(near(bentDiffuse(1, -0.3, -0.3), 1), 'open, any way');
  assert.ok(near(bentDiffuse(0.6, 0.2, 0.5, 0), 0.6), 'no tilt: the AO');
  const ao = 0.6;
  const under = bentDiffuse(ao, -0.4, 0), up = bentDiffuse(ao, 0.6, 0);
  assert.ok(under < ao && up > ao, `the underside ${under.toFixed(3)} < ${ao} < the opening ${up.toFixed(3)}`);
  assert.equal(bentDiffuse(0, 1, -1), 0);
  for (const [a, b, n] of [[0.3, 1, -1], [0.9, -1, 1], [1, 1, -1]]) {
    const v = bentDiffuse(a, b, n);
    assert.ok(v >= 0 && v <= 1, 'in [0, 1]');
  }
});

test('the cones: a cap inside another its own area, apart none, symmetric; the specular occlusion 1 open at any angle, less where the bent cone looks away', () => {
  assert.ok(near(capsIntersection(0.5, 0.9, 1), 1 - 0.9), 'the smaller inside');
  assert.equal(capsIntersection(0.95, 0.95, -1), 0, 'apart');
  assert.ok(near(capsIntersection(0.3, 0.8, 0.7), capsIntersection(0.8, 0.3, 0.7)));
  let prev = Infinity;
  for (const c of [1, 0.8, 0.5, 0.2, 0]) {
    const v = capsIntersection(0.4, 0.7, c);
    assert.ok(v <= prev + 1e-12, 'less as the axes part');
    prev = v;
  }
  // open (ao 1, the bent normal the normal): 1, also at grazing (the wet street's reflection kept)
  for (const cNR of [1, 0.5, 0.1]) assert.ok(near(conesSO(cNR, cNR, 1, 0.5), 1), `open at ${cNR}`);
  // occluded (the visibility cone narrower than the reflection's): less, and less still where the reflection leaves the bent cone
  const head = conesSO(1, 1, 0.2, 0.5), away = conesSO(0.2, 1, 0.2, 0.5);
  assert.ok(head < 1 && away < head, `${away.toFixed(3)} < ${head.toFixed(3)} < 1`);
  assert.ok(near(conesSO(0.2, 1, 0.2, 0.05), 1), 'a mirror: left alone');
  for (const [b, n, a, r] of [[0.5, 0.9, 0.3, 0.3], [-0.2, 0.4, 0.8, 1], [1, 0, 0.1, 0.7]]) {
    const v = conesSO(b, n, a, r);
    assert.ok(v >= 0 && v <= 1);
  }
  // the GLSL as the CPU's
  for (const k of ['soBent', 'soCaps', 'soCones', 'soBentDiffuse', '-3.321928', `#define SO_TILT ${BENT_RULES.skyTilt}`]) assert.ok(SO_GLSL.includes(k), k);
});

test('GTAO patched for the bent normal: three\'s shader text as expected, once, the denoiser\'s luminance the AO; nothing changed when not', async () => {
  const { GTAOShader } = await import('three/addons/shaders/GTAOShader.js');
  const { PoissonDenoiseShader } = await import('three/addons/shaders/PoissonDenoiseShader.js');
  const mk = (fs0 = GTAOShader.fragmentShader) => ({
    gtaoMaterial: new THREE.ShaderMaterial({ defines: { ...GTAOShader.defines }, fragmentShader: fs0 }),
    pdMaterial: new THREE.ShaderMaterial({ defines: { ...PoissonDenoiseShader.defines }, fragmentShader: PoissonDenoiseShader.fragmentShader }),
  });
  for (const [from] of Object.values(BENT_PATCH)) assert.equal(GTAOShader.fragmentShader.split(from).length, 2, `three's GTAO has ${from} once`);
  assert.match(PoissonDenoiseShader.fragmentShader, /#ifndef SAMPLE_LUMINANCE/);
  const ao = mk();
  assert.equal(installBentNormals(ao), true);
  const fsx = ao.gtaoMaterial.fragmentShader;
  for (const k of ['vec3 bentSum = vec3(0.0);', 'bentSum += (cos(bentG) * viewDir - sin(bentG) * sliceTangent) * bentW;', 'gl_FragColor = vec4(ao, vec2(dot(bentN, bentA), dot(bentN, bentB)) * 0.5 + 0.5, 1.0);']) {
    assert.ok(fsx.includes(k), k);
  }
  assert.ok(!fsx.includes('gl_FragColor = FRAGMENT_OUTPUT;'));
  assert.equal(ao.pdMaterial.defines.SAMPLE_LUMINANCE, 'a.r');
  assert.equal(ao.userData.bent, true);
  assert.equal(installBentNormals(ao), true);
  assert.equal(ao.gtaoMaterial.fragmentShader, fsx, 'once');
  // not the expected text: nothing changed
  const odd = mk('void main() { gl_FragColor = vec4(1.0); }');
  assert.equal(installBentNormals(odd), false);
  assert.equal(odd.pdMaterial.defines.SAMPLE_LUMINANCE, undefined);
  assert.equal(installBentNormals(null), false);
  // the bisector: no occlusion, the horizons at the tangent plane, gives the normal in the slice
  const thN = 0.3; // the normal tilted 0.3 rad toward -sliceTangent
  const thP = Math.PI / 2 + thN, thM = Math.PI / 2 - thN; // horizon angles from the view ray: toward -sliceTangent, +sliceTangent
  const g = 0.5 * (thP - thM);
  assert.ok(near(g, thN), 'the bent angle the normal\'s');
});

test('GTAO\'s blend and the SSR read the bent normal where the tier has it; soFrame sets it with the view\'s up', async () => {
  const { GTAOPass } = await import('three/addons/postprocessing/GTAOPass.js');
  const ao = Object.create(GTAOPass.prototype);
  ao.blendMaterial = new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null }, intensity: { value: 1 } }, fragmentShader: 'void main(){}' });
  const U = installSpecOcc(ao);
  for (const k of ['uniform float uBent;', 'uniform vec3 uUp;', 'soBent(texel.gb, V)', 'soBentDiffuse(texel.r, dot(B, uUp), dot(N, uUp))', 'soCones(B, N, reflect(-V, N), fd, rough)', 'mix(1.0, texel.r, intensity)']) {
    assert.ok(SO_BLEND_FRAG.includes(k), k);
  }
  const cam = new THREE.PerspectiveCamera();
  cam.rotation.x = -0.5;
  cam.updateMatrixWorld();
  const d = new THREE.DepthTexture(4, 4);
  soFrame(ao, { depth: d, mat: null, camera: cam, width: 64, height: 64, strength: 1, bent: 1 });
  assert.equal(U.uBent.value, 0, 'not patched: none');
  ao.userData = { bent: true };
  soFrame(ao, { depth: d, mat: null, camera: cam, width: 64, height: 64, strength: 1, bent: 1 });
  assert.equal(U.uBent.value, 1, 'the depth alone is enough (no material output: the diffuse still by the bent cone)');
  assert.equal(U.uSO.value, 0);
  const up = new THREE.Vector3(0, 1, 0).transformDirection(cam.matrixWorldInverse);
  assert.ok(U.uUp.value.distanceTo(up) < 1e-9 && Math.abs(U.uUp.value.y - 1) > 0.05, 'the world\'s up in the view');
  soFrame(ao, { depth: null, mat: null, camera: cam, strength: 1, bent: 1 });
  assert.equal(U.uBent.value, 0, 'no depth: none');
  // the SSR's reflection by the cones too; the chain patches GTAO once and takes the tier's strength
  const ssr = src('render/ssr.js');
  assert.match(ssr, /soCones\(soBent\(aoT\.gb, -V\), N, reflect\(V, N\), aoV, rough\)/);
  assert.match(ssr, /U\.uBent\.value = so && P\.ao\?\.userData\?\.bent \? P\.bentStrength \|\| 0 : 0;/);
  const post = src('render/post.js');
  assert.match(post, /this\.bentReady = installBentNormals\(ao\);/);
  assert.match(post, /bentConfig\(p\.aoBent, \{ ao: !!p\.ao, ready: !!this\.bentReady \}\)/);
  assert.match(post, /bent: this\.bentStrength(, bounce: this\.bounceStrength \?\? 0)? \}\)/); // (WP-FACELIGHT: the multi-bounce after it)
});

test('the chain: the bent strength by the tier and the AO', async () => {
  const { PostFX } = await import('../src/render/post.js');
  const { TemporalAA } = await import('../src/render/taa.js');
  const on = () => ({ enabled: false });
  const P = Object.assign(Object.create(PostFX.prototype), {
    ao: { enabled: false, updateGtaoMaterial() {} }, overlayEarly: on(), overlayLate: on(), bloom: on(), firefly: { uniforms: { uSpeckle: {} } }, grade: on(),
    temporal: new TemporalAA(), motion: on(), taaPass: on(), smaa: on(), fxaa: on(), taaWhyNot: '', taaBroken: '', vfogUserOff: false, bentReady: true,
  });
  P.configure({ ...QUALITY_PRESETS.high });
  assert.equal(P.bentStrength, BENT_RULES.tiers.high);
  P.configure({ ...QUALITY_PRESETS.medium });
  assert.equal(P.bentStrength, 0, 'medium: no AO, none');
  P.bentReady = false;
  P.configure({ ...QUALITY_PRESETS.ultra });
  assert.equal(P.bentStrength, 0, 'GTAO not patched: none');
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

test('WebGPU: the march reads the ground map at the ray\'s two ends (WGSL with texel loads, no errors); its uniforms filled as WebGL\'s', async () => {
  const { fogUniforms, setFogUniforms, fogMarchNode, groundNode } = await import('../src/render/tslFog.js');
  const { texture, vec4, vec2 } = await import('three/tsl');
  const U = fogUniforms();
  assert.ok(U.ground instanceof FogGround);
  const rt = new THREE.RenderTarget(4, 4, { depthTexture: new THREE.DepthTexture(4, 4) });
  const out = wgsl(fogMarchNode(texture(new THREE.Texture()), texture(rt.depthTexture), U, { steps: VFOG_TIERS.high.steps, lights: VFOG_TIERS.high.lights }));
  assert.deepEqual(out.errors, []);
  assert.match(out.fs, /textureLoad\(/, 'the map read by texel loads');
  const g = wgsl(vec4(groundNode(vec2(1, 2), U), 0, 0, 1));
  assert.deepEqual(g.errors, []);
  setFogUniforms(U, { weather: { fog: 1 }, groundY: 3, far: 96, eye: new THREE.Vector3(), groundAt: valley, groundKey: 'w', time: 0 });
  assert.equal(U.groundBox.value.w, VFOG_RULES.ground.cells);
  assert.ok(near(U.groundBox.value.z, U.ground.box.z));
  setFogUniforms(U, { weather: { fog: 1 }, groundY: 3 });
  assert.equal(U.groundBox.value.w, 0, 'no columns: the ground under the eye');
  assert.match(src('render/tslFog.js'), /mix\(gEye, gEnd, t\.div\(max\(tMax, 1e-4\)\)\)/);
});
