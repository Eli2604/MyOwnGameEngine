// Caustics under and above the water (FEAT-370, WP-CAUSTICS; docs/engine/rendering/caustics.md): the light's sums (the
// fade with depth, with the water's murk, with the height over it and the eye's distance; the swells' focus; the tiers),
// the water's cells round the eye (inland levels, the open sea), the GLSL in three's lights chunk put together as three
// does (its includes resolved, the directional loop unrolled for two lights) and the WebGPU port compiled to WGSL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import {
  CAUSTICS, CAUSTIC_RULES, CA_GLSL, G, HEAD, N, NONE, SEA_TAG, Caustics, causticNet, causticTier, underFade, underFactor, underBlur, aboveFactor,
  fresnelUp, farFade, swellFocus, waterAtten, coarseWater, cellValue, fillWindow, withCaustics, installCaustics, CAUSTICS_INSTALLED,
} from '../src/render/caustics.js';
import { TIER_SECTIONS, presetOf, QUALITY_LEVELS } from '../src/render/quality.js';
import { causticNodes } from '../src/render/tslCaustics.js';
import { nodeMaterialFor, causticOn } from '../src/render/tslMaterials.js';
import { mat, MATERIAL_KIND_NAMES } from '../src/render/materials.js';
import { material as pbrMaterial, pbrContext, PBR_NAMES } from '../src/render/pbr.js';
import { convert } from '../src/render/tslMaterials.js';
import { litWith } from '../src/render/tslLook.js';
import { MAT } from '../src/sim/materials.js';

const R = CAUSTIC_RULES;

test('the depth fade: none at the waterline, in over fadeIn, then out with depth, faster in murky water', () => {
  const clear = waterAtten({ clarity: 0.95, turbidity: 0 });
  const murky = waterAtten({ clarity: 0.5, turbidity: 0.6 });
  assert.ok(murky.deep > clear.deep * 3, `murk attenuates more: ${murky.deep} vs ${clear.deep}`);
  assert.equal(underFade(0, clear), 0);
  assert.equal(underFade(-1, clear), 0, 'over the water: no net');
  assert.ok(underFade(R.under.fadeIn / 2, clear) < underFade(R.under.fadeIn, clear));
  let last = Infinity;
  for (const d of [0.3, 1, 2, 4, 8, 16]) {
    const f = underFade(d, clear);
    assert.ok(f > 0 && f < last, `fades with depth at ${d} m`);
    assert.ok(underFade(d, murky) < f, `murkier, fainter at ${d} m`);
    last = f;
  }
  assert.ok(underFade(1, clear) > 0.5, 'a metre down in clear water: strong');
  assert.ok(underFade(3, murky) < 0.05, 'three metres down in murky water: nearly gone');
  // (a stirred shore: the silt off the floor in the shallows)
  const stirred = waterAtten({ clarity: 0.9, turbulence: 0.8 });
  assert.ok(stirred.shore > 0);
  // the light: brighter on the net's lines, a little dimmer between, 1 where no net
  assert.ok(underFactor(1, 1, clear) > 1.5 && underFactor(1, 0, clear) < 1 && underFactor(1, 0, clear) > 0.7);
  assert.equal(underFactor(0, 1, clear), 1);
  assert.equal(underFactor(1, 1, clear, { k: 0 }), 1, 'off: unchanged');
  assert.ok(underBlur(0) === 0 && underBlur(R.under.blurDepth / 2) > 0 && underBlur(100) === R.under.blur, 'blurred deeper');
});

test('the net: 0..1, moving, a net of thin bright lines (mostly dark)', () => {
  let bright = 0, sum = 0, moved = 0;
  const n = 4000;
  for (let i = 0; i < n; i++) {
    const x = (i % 63) * 0.173, z = Math.floor(i / 63) * 0.211;
    const a = causticNet(x, z, 3.1);
    assert.ok(a >= 0 && a <= 1 && Number.isFinite(a));
    sum += a;
    if (a > 0.5) bright++;
    if (Math.abs(a - causticNet(x, z, 3.6)) > 0.05) moved++;
  }
  assert.ok(sum / n < 0.35, `mostly dark between the lines: mean ${(sum / n).toFixed(3)}`);
  assert.ok(bright > n * 0.01, 'bright lines');
  assert.ok(moved > n * 0.2, 'it moves');
});

test('over the water: faint, fading with the height, the Fresnel by the sun\'s angle, none under it or past maxH', () => {
  assert.ok(fresnelUp(1) < fresnelUp(0.3) && fresnelUp(0.3) < fresnelUp(0.05), 'a low sun mirrored more');
  assert.ok(Math.abs(fresnelUp(1) - R.above.f0) < 1e-9);
  assert.equal(aboveFactor(-0.2, 0.5, 1), 0, 'under the water');
  assert.equal(aboveFactor(R.above.maxH + 0.1, 0.5, 1), 0, 'past maxH');
  assert.equal(aboveFactor(1, 0.01, 1), 0, 'the sun on the horizon');
  assert.equal(aboveFactor(1, 0.5, 1, { above: false }), 0, 'the tier without it');
  let last = Infinity;
  for (const h of [0.2, 0.6, 1.2, 2.5, 4, 5.5]) {
    const v = aboveFactor(h, 0.4, 0.5);
    assert.ok(v > 0 && v < last, `fades with height at ${h} m`);
    last = v;
  }
  assert.ok(aboveFactor(0.3, 0.6, 1) < 0.25, `faint: ${aboveFactor(0.3, 0.6, 1)}`);
  assert.ok(aboveFactor(0.5, 0.4, 1) > aboveFactor(0.5, 0.4, 0), 'the net in it');
  // and with the eye's distance, both
  assert.equal(farFade(0), 1);
  assert.equal(farFade(R.under.far + 1), 0);
  assert.ok(aboveFactor(0.5, 0.4, 1, { dist: (R.under.near + R.under.far) / 2 }) < aboveFactor(0.5, 0.4, 1));
});

test('the swells\' focus: brighter under a crest, dimmer under a trough, none on a flat sea, bounded', () => {
  assert.equal(swellFocus(3, [0, 0, 0]), 1);
  assert.ok(swellFocus(3, [-0.05, 0, -0.05]) > 1, 'a crest focuses');
  assert.ok(swellFocus(3, [0.05, 0, 0.05]) < 1, 'a trough spreads');
  assert.ok(swellFocus(40, [-1, 0, -1]) <= R.sea.focusMax);
});

test('the tiers: off on low and lowest, under from medium, above from high; in the quality presets', () => {
  assert.deepEqual(Object.keys(TIER_SECTIONS.caustics).sort(), [...QUALITY_LEVELS].sort());
  for (const L of ['low', 'lowest']) assert.equal(causticTier(L).on, false, L);
  assert.equal(causticTier('medium').on, true);
  assert.equal(causticTier('medium').above, false);
  for (const L of ['high', 'ultra']) assert.ok(causticTier(L).on && causticTier(L).above, L);
  assert.deepEqual(presetOf(2).caustics, R.tiers.medium);
  // the per-frame side writes the tier's k and switches off
  const D = new Float32Array(N * 4);
  const c = new Caustics(D);
  const world = { nx: 8, nz: 8, ny: 4, h: 1, colTop: new Int16Array(64).fill(0), mat: new Uint8Array(256), sea: null, geomVersion: 1 };
  c.setTier(causticTier('low'));
  c.update({ world, eye: [4, 4] });
  assert.equal(D[0], 0);
  c.setTier(causticTier('high'));
  c.update({ world, eye: [4, 4], time: 12 });
  assert.equal(D[0], 1);
  assert.equal(D[1], 12);
  assert.equal(D[2], 1);
  c.setTier(causticTier('medium'));
  c.update({ world, eye: [4, 4] });
  assert.equal(D[2], 0, 'medium: no light over the water');
});

test('the water\'s cells: the inland levels, the open sea\'s tagged, none on dry land; the window round the eye', () => {
  const nx = 40, nz = 40, ny = 10, h = 1;
  const colTop = new Int16Array(nx * nz).fill(4); // (the ground's top voxel 4: its top at 5 m)
  const mat = new Uint8Array(nx * ny * nz);
  // the sea's floor along the last rows: ground at y 0 (top 1 m), the sea's water over it to 3
  for (let cz = 30; cz < nz; cz++)
    for (let cx = 0; cx < nx; cx++) {
      colTop[cx + nx * cz] = 2;
      for (let y = 1; y <= 2; y++) mat[cx + nx * (y + ny * cz)] = MAT.water;
    }
  const world = { nx, nz, ny, h, colTop, mat, sea: { level: 3 }, geomVersion: 1 };
  // a pond: columns at 10..14, its surface at y 4 + 1 = 5 m
  const columns = new Map();
  for (let cz = 10; cz < 15; cz++) for (let cx = 10; cx < 15; cx++) columns.set(cx + nx * cz, { cx, cz, y: 4, depth: 1 });
  const cell = R.window.cell;
  const cw = coarseWater(world, columns, cell);
  assert.equal(cellValue(cw, Math.floor(12 / cell), Math.floor(12 / cell)), 5, 'the pond');
  assert.equal(cellValue(cw, Math.floor(30 / cell), Math.floor(2 / cell)), NONE, 'dry land');
  assert.equal(cellValue(cw, Math.floor(20 / cell), Math.floor(35 / cell)), 3 + SEA_TAG, 'the open sea');
  assert.equal(cellValue(cw, -3, -3), 3 + SEA_TAG, 'outside the place: the open sea round it');
  // a hull's footprint: the sea outside it only
  const ship = coarseWater({ ...world, sea: { level: 3, box: [10, 10, 30, 30] } }, new Map(), cell);
  assert.equal(cellValue(ship, Math.floor(20 / cell), Math.floor(20 / cell)), NONE);
  assert.equal(cellValue(ship, Math.floor(2 / cell), Math.floor(2 / cell)), 3 + SEA_TAG);
  // the window: G a side round the eye, in whole cells, shifted by the place's height
  const out = new Float32Array(N * 4);
  const [i0, j0] = fillWindow(out, cw, [12, 12], 2);
  assert.equal(i0, Math.floor(12 / cell) - G / 2);
  const at = (x, z) => out[HEAD * 4 + (Math.floor(x / cell) - i0) + G * (Math.floor(z / cell) - j0)];
  assert.equal(at(12, 12), 7, 'the pond, lifted with the place');
  assert.equal(at(30, 2), NONE);
  // the per-frame side: the corner in the scene, the cell's size, the sea's level and swells
  const D = new Float32Array(N * 4);
  const c = new Caustics(D);
  c.update({ world, columns, version: 1, eye: [12, 12], origin: [100, 0, -50], sea: { on: true, waves: [new THREE.Vector4(1, 0, 0.1, 0.5)], time: 3, origin: new THREE.Vector2(7, 8) } });
  assert.equal(D[4], 100 + i0 * cell);
  assert.equal(D[5], -50 + j0 * cell);
  assert.ok(Math.abs(D[7] - 1 / cell) < 1e-6);
  assert.equal(D[8], 3);
  assert.equal(D[9], 1);
  assert.deepEqual([D[12], D[13], D[14]], [3, 7, 8]);
  assert.deepEqual([...D.slice(16, 20)].map((v) => Math.round(v * 1e6) / 1e6), [1, 0, 0.1, 0.5]);
});

/* ---------------------------------------------------------------- the GLSL ---------------------------------------------------------------- */

// three's own assembly (WebGLProgram): the includes resolved, the lights' counts put in, the loops unrolled
const resolve = (s) => s.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (_, k) => resolve(THREE.ShaderChunk[k]));
const unroll = (s) =>
  s.replace(/#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g, (m, a, b, body) => {
    let out = '';
    for (let i = +a; i < +b; i++) out += body.replace(/\[\s*i\s*\]/g, `[ ${i} ]`).replace(/UNROLLED_LOOP_INDEX/g, i);
    return out;
  });
const program = (lib, dirs = 2) => unroll(resolve(THREE.ShaderLib[lib].fragmentShader).replace(/NUM_DIR_LIGHTS/g, dirs).replace(/NUM_DIR_LIGHT_SHADOWS/g, 1));

test('the GLSL: in three\'s lights chunk, put together for every lit material, two lights unrolled', () => {
  assert.equal(CAUSTICS_INSTALLED, true);
  assert.equal(installCaustics(), true, 'idempotent');
  assert.equal(THREE.ShaderChunk.lights_fragment_begin.split('caUnder(').length, 2, 'once in the chunk');
  for (const lib of ['standard', 'physical', 'lambert', 'phong', 'toon']) {
    assert.ok(THREE.ShaderLib[lib].uniforms.caData?.value === CAUSTICS.caData, `${lib}: caData by reference`);
    const fs = program(lib);
    assert.equal(fs.split('uniform vec4 caData[ ').length, 2, `${lib}: the uniform once`);
    assert.ok(fs.includes(`caData[ ${N} ]`));
    assert.equal(fs.split('vec3 caP =').length, 2, `${lib}: the point declared once (outside the unrolled loop)`);
    assert.equal(fs.split('IncidentLight caR;').length, 2, `${lib}: the mirrored light declared once`);
    assert.equal(fs.split('caUnder( caP, caN, caLw )').length, 3, `${lib}: each of the two lights`);
    assert.equal(fs.split('caAbove( caP, caN, caLw )').length, 3);
    assert.ok(!/\bvec3 caCol\b[\s\S]*\bvec3 caCol\b/.test(fs));
    // (balanced, and the pars before their use)
    assert.ok(fs.indexOf('float caUnder(') < fs.indexOf('caUnder( caP'), `${lib}: declared before use`);
    assert.ok(fs.indexOf('#define CA_ON') > 0);
  }
  // the clone of a material's uniforms keeps the array (three's UniformsUtils.clone)
  const U = THREE.UniformsUtils.clone(THREE.ShaderLib.physical.uniforms);
  assert.equal(U.caData.value, CAUSTICS.caData);
  // (balanced: the chunk and the pars)
  const bal = (s) => (s.match(/{/g) ?? []).length === (s.match(/}/g) ?? []).length;
  assert.ok(bal(THREE.ShaderChunk.lights_fragment_begin) && bal(CA_GLSL));
  // anchors missing: nothing changed
  assert.equal(withCaustics('void main() {}'), null);
  // the header's layout fits
  assert.ok(N === HEAD + (G * G) / 4 && G % 2 === 0);
  // the water's own shaders hand over and skip
  assert.match(CA_GLSL, /float caHand\(/);
  // only opaque materials: a water's surface, glass and smoke are transparent
  assert.equal(THREE.ShaderChunk.lights_fragment_begin.split('#if defined( OPAQUE ) && ! defined( CA_SKIP )').length, 5);
});

test('the water\'s own shaders: the inland surface skips them and hands its bed\'s net over, the floors under the sea too', async () => {
  const { InlandWaterRenderer, addUnderwater } = await import('../src/render/waterSurface.js');
  const iw = new InlandWaterRenderer(new THREE.Group());
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
  iw.material.onBeforeCompile(sh, null);
  assert.ok(sh.fragmentShader.startsWith('#define CA_SKIP'));
  assert.match(sh.fragmentShader, /ca \*= 1\.0 - caHand\(vIW\)/);
  const fl = { uniforms: {}, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
  addUnderwater(fl, 'vec3(0.0)');
  assert.match(fl.fragmentShader, /#ifdef CA_ON\s+ca \*= 1\.0 - caHand\(uwP\)/);
  // and on the WebGPU path: not the inland surface, nothing transparent
  assert.equal(causticOn(iw.material), false);
  assert.equal(causticOn(new THREE.MeshStandardMaterial({ transparent: true })), false);
  assert.equal(causticOn(new THREE.MeshStandardMaterial()), true);
});

/* --------------------------------------------------------------- the WebGPU port --------------------------------------------------------------- */

const RW = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
RW._bindings = undefined;
RW.hasFeature = () => false;
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
SCENE.add(LIGHT);
const ENV = { ctx: pbrContext(16), fill() {}, wantAll() {} };
function wgsl(m) {
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = (...a) => errors.push(a.join(' '));
  console.warn = (...a) => errors.push(a.join(' '));
  const n = nodeMaterialFor(m, ENV) ?? m;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), n);
  SCENE.add(mesh);
  try {
    const b = new W.WGSLNodeBuilder(mesh, RW);
    b.scene = SCENE;
    b.camera = CAM;
    b.material = n;
    b.lightsNode = RW.lighting.getNode(SCENE, CAM);
    b.lightsNode.setLights([LIGHT]);
    b.environmentNode = null;
    b.fogNode = null;
    b.build();
    return { fs: b.fragmentShader, errors };
  } finally {
    console.error = oe;
    console.warn = ow;
    SCENE.remove(mesh);
  }
}

test('the WebGPU port: compiled to WGSL on the library\'s, a PBR set\'s and three\'s converted materials, one array', () => {
  const C = causticNodes();
  assert.equal(causticNodes(), C, 'built once, shared');
  assert.equal(C.data.array?.length ?? C.data.count ?? N, N);
  for (const m of [mat(MATERIAL_KIND_NAMES[0]), pbrMaterial(PBR_NAMES[0]), litWith(convert(new THREE.MeshStandardMaterial({ color: 0x888888 })), { caustic: true })]) {
    const o = wgsl(m);
    assert.deepEqual(o.errors, [], m.name || m.type);
    assert.ok(o.fs.includes('1.333') || o.fs.includes('0.24981'), `${m.name || m.type}: the caustics in its WGSL`);
    assert.ok(o.fs.length > 1000);
  }
});
