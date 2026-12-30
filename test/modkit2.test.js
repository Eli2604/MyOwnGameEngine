// FEAT-367 stage 2 (WP-MODKIT2): the modular kit's vertex paint in relief (moss raised, damage chipped in: the normal
// bent on WebGL and WebGPU), each layer's edge moved by the base texture's own height (into the joints, onto the
// arrises), the rules' shade from a baked occlusion (the object's own triangles and the world's voxels), broken-off
// pieces keeping their paint. docs/engine/world/modular-kit.md#stage-2-relief-height-blend-occlusion-pieces
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { VP_RULES, VP_KINDS, paintLooks, layerCover, reliefHeight, occlusion, hemisphereDirs, vertexWeights } from '../src/objects/vertexPaint.js';
import { withVertexPaint, paintMeshes, paintUniforms, VP_FRAG, VP_FRAG_PARS } from '../src/render/vertexPaintShader.js';
import { patchShader, patchesOf } from '../src/render/shaderPatch.js';
import { portOf, nodeMaterialFor } from '../src/render/tslMaterials.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');

function meshOf(...geos) {
  const pos = [], nrm = [], idx = [];
  for (const g of geos) {
    const o = pos.length / 3;
    pos.push(...g.getAttribute('position').array);
    nrm.push(...g.getAttribute('normal').array);
    if (g.index) idx.push(...Array.from(g.index.array, (i) => i + o));
    else for (let i = 0; i < g.getAttribute('position').count; i++) idx.push(o + i);
  }
  return { pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), idx: Uint32Array.from(idx) };
}
const wallGeo = () => new THREE.BoxGeometry(2, 3, 0.3, 8, 12, 2).translate(0, 1.5, 0);
function mean(G, Wt, ch, f, stride = 4) {
  let s = 0, n = 0;
  for (let i = 0; i < G.pos.length / 3; i++) {
    if (!f(G.pos[i * 3], G.pos[i * 3 + 1], G.pos[i * 3 + 2], G.nrm[i * 3], G.nrm[i * 3 + 1], G.nrm[i * 3 + 2])) continue;
    s += Wt[i * stride + ch];
    n++;
  }
  assert.ok(n > 0, 'some vertices pass');
  return s / n;
}

test('the numbers are in the rules file: each look\'s relief and height blend, the occlusion', () => {
  const L = VP_RULES.looks;
  for (const k of VP_KINDS) for (const f of ['relief', 'reliefGrain', 'heightBlend']) assert.ok(Number.isFinite(L[k][f]), `${k}.${f}`);
  assert.ok(L.moss.relief > 0, 'moss stands proud');
  assert.ok(L.damage.relief < 0, 'damage is chipped in');
  for (const k of ['moss', 'dirt', 'damp']) assert.ok(L[k].heightBlend < 0, `${k}: into the joints first`);
  assert.ok(L.damage.heightBlend > 0, 'chips on the high arrises first');
  const O = VP_RULES.rules.occlusion;
  assert.ok(O.rays >= 4 && O.reach > 0 && O.lift > 0 && O.falloff >= 0 && O.falloff <= 1);
  for (const k of ['moss', 'soot', 'dirt']) assert.ok(VP_RULES.rules[k].occlusion > 0, `${k} takes the shade`);
  const P = paintLooks(['moss', 'dirt', 'damp', 'damage']);
  assert.equal(P[0].relief, L.moss.relief);
  assert.equal(P[3].heightBlend, L.damage.heightBlend);
  const U = paintUniforms(P);
  assert.equal(U.uVpE.value.length, 4);
  assert.deepEqual(U.uVpE.value[3].toArray(), [L.damage.relief, L.damage.reliefGrain, L.damage.heightBlend, 0]);
});

test('the base\'s own height moves the edge: low first for moss, high first for damage; bare and full stay so', () => {
  const m = VP_RULES.looks.moss, d = VP_RULES.looks.damage;
  const cov = (L, w, bh) => layerCover(w, 0.5, L.contrast, L.soft, bh, L.heightBlend);
  assert.ok(cov(m, 0.5, 0.1) > cov(m, 0.5, 0.9) + 0.3, 'moss in the low joints before the stone\'s face');
  assert.ok(cov(d, 0.5, 0.9) > cov(d, 0.5, 0.1) + 0.3, 'chips on the high arrises first');
  for (const bh of [0, 0.5, 1]) {
    assert.equal(cov(m, 0, bh), 0);
    assert.equal(cov(m, 1, bh), 1);
    assert.equal(cov(d, 1, bh), 1);
  }
  // no height (½) or no blend: stage 1's formula exactly
  for (const w of [0.2, 0.5, 0.8]) assert.equal(layerCover(w, 0.3, 0.9, 0.08, 0.5, -0.8), layerCover(w, 0.3, 0.9, 0.08));
  assert.equal(layerCover(0.5, 0.3, 0.9, 0.08, 0.1, 0), layerCover(0.5, 0.3, 0.9, 0.08));
});

test('the relief\'s height: moss raised, damage sunk, laid by cover', () => {
  const m = VP_RULES.looks.moss, d = VP_RULES.looks.damage;
  assert.equal(reliefHeight([]), 0);
  assert.equal(reliefHeight([{ a: 0, relief: m.relief }]), 0, 'uncovered: flat');
  assert.ok(reliefHeight([{ a: 1, relief: m.relief, reliefGrain: m.reliefGrain, g: 0.5 }]) > 0);
  assert.ok(reliefHeight([{ a: 1, relief: d.relief, reliefGrain: d.reliefGrain, g: 0.5 }]) < 0);
  // damage over moss: the chip wins where it covers
  assert.ok(Math.abs(reliefHeight([{ a: 1, relief: m.relief }, { a: 1, relief: d.relief }]) - d.relief) < 1e-12);
  // the grain's bumps
  assert.ok(reliefHeight([{ a: 1, relief: m.relief, reliefGrain: m.reliefGrain, g: 1 }]) > reliefHeight([{ a: 1, relief: m.relief, reliefGrain: m.reliefGrain, g: 0 }]));
});

test('the occlusion: open faces 0, the inside angle shut in, the world\'s hook counted, alike points once', () => {
  const D = hemisphereDirs(12);
  assert.equal(D.length, 12);
  for (const v of D) assert.ok(Math.abs(Math.hypot(...v) - 1) < 1e-9 && v[2] > 0, 'unit, over the hemisphere');
  // a floor alone: nothing over it
  const floor = new THREE.PlaneGeometry(4, 4, 16, 16).rotateX(-Math.PI / 2);
  const F = meshOf(floor);
  const o0 = occlusion(F.pos, F.nrm, F.idx, { rays: 12, reach: 0.9 });
  assert.ok(o0.every((v) => v === 0), 'open: 0');
  // a wall standing on it at z = 0 (its face toward −z): the floor's points by the wall are shut in, far ones not
  const wall = new THREE.PlaneGeometry(4, 3, 8, 6).rotateY(Math.PI).translate(0, 1.5, 0);
  const G = meshOf(floor, wall);
  const o = occlusion(G.pos, G.nrm, G.idx, { rays: 12, reach: 0.9 });
  const at = (f) => mean(G, o, 0, f, 1);
  const nearWall = at((x, y, z, nx, ny) => ny > 0.9 && z > -0.3 && z < -0.1 && Math.abs(x) < 1.5);
  const farFloor = at((x, y, z, nx, ny) => ny > 0.9 && z < -1.5);
  assert.ok(nearWall > 0.1, `the floor by the wall shut in (${nearWall})`);
  assert.ok(farFloor < 0.05, `the floor far off open (${farFloor})`);
  // the world's hook (something else along a way): every way blocked near
  const oh = occlusion(F.pos, F.nrm, F.idx, { rays: 8, reach: 1, falloff: 0.5, other: () => 0.2 });
  assert.ok(oh.every((v) => Math.abs(v - 0.9) < 1e-6), 'blocked at 0.2 of reach: 1 − 0.5 × 0.2');
  // alike points (a non-indexed copy) the same
  const ni = meshOf(floor.toNonIndexed(), wall.toNonIndexed());
  const on = occlusion(ni.pos, ni.nrm, null, { rays: 12, reach: 0.9 });
  assert.equal(on.length, ni.pos.length / 3);
  assert.ok(on.some((v) => v > 0.1));
});

test('the rules take the shade: moss and grime where it is shut in', () => {
  const G = meshOf(wallGeo());
  const sunny = (x, y, z, nx, ny, nz) => nz > 0.9;
  const open = vertexWeights(G, { rules: true, seed: 7 }, {});
  const shut = vertexWeights(G, { rules: true, seed: 7 }, { occludedAt: () => 0.05 });
  assert.ok(mean(G, shut, 0, sunny) > mean(G, open, 0, sunny) + 0.1, 'moss on the sunny face when shut in');
  assert.ok(mean(G, shut, 3, sunny) > mean(G, open, 3, sunny) + 0.1, 'soot and grime too');
  // a wall with a floor slab in front: its foot's inside angle takes more moss than the open face higher up at the same rules
  const slab = new THREE.BoxGeometry(2, 0.2, 2, 8, 1, 8).translate(0, -0.1, 1.15);
  const G2 = meshOf(wallGeo(), slab);
  const S = vertexWeights(G2, { rules: true, seed: 7 }, {});
  const foot = (x, y, z, nx, ny, nz) => nz > 0.9 && z < 0.16 && y < 0.3;
  const S0 = vertexWeights(meshOf(wallGeo()), { rules: true, seed: 7 }, {});
  assert.ok(mean(G2, S, 0, foot) > mean(meshOf(wallGeo()), S0, 0, foot) + 0.05, 'the inside angle by the floor gathers moss');
});

/** A small world of voxels: x, y, z in [0, 40) of 0.1 m, solid where f(ix, iy, iz). */
function fakeWorld(f) {
  const n = 40, h = 0.1;
  const mat = new Uint8Array(n * n * n);
  const idx = (x, y, z) => x + n * (y + n * z);
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (f(x, y, z)) mat[idx(x, y, z)] = 1;
  return { h, nx: n, ny: n, nz: n, mat, idx };
}

test('the world\'s voxels round a copy shade it (not its own)', () => {
  const paint = (world, own = null) => {
    const root = new THREE.Group();
    root.position.set(2, 0, 2);
    const m = new THREE.Mesh(wallGeo(), new THREE.MeshStandardMaterial());
    root.add(m);
    paintMeshes([m], root, { vpaint: { rules: true, seed: 3 }, p: [2, 0, 2], scale: 1 }, { world, own });
    const A = m.geometry.getAttribute('aPaint');
    const G = { pos: m.geometry.getAttribute('position').array, nrm: m.geometry.getAttribute('normal').array };
    return mean(G, A.array, 0, (x, y, z, nx, ny, nz) => nz > 0.9 && y > 0.5 && y < 2.5);
  };
  const empty = fakeWorld(() => false);
  // a block standing 15 cm in front of the wall's sunny face (+z: the wall's face is at z = 2.15)
  const block = fakeWorld((x, y, z) => z >= 23 && z <= 26 && x >= 8 && x <= 32 && y <= 32);
  const a = paint(empty), b = paint(block);
  assert.ok(b > a + 20, `moss on the face behind the block (${a} → ${b}, of 255)`);
  // the same voxels as the copy's own: skipped
  const ownIdx = [];
  for (let i = 0; i < block.mat.length; i++) if (block.mat[i]) ownIdx.push(i);
  const c = paint(block, ownIdx);
  assert.ok(Math.abs(c - a) < 3, `its own voxels do not shade it (${a} vs ${c})`);
});

test('WebGL: the relief bends the normal after the layers, the base\'s height read from the PBR patch', () => {
  assert.match(VP_FRAG_PARS, /uniform vec4 uVpE\[4\]/);
  assert.match(VP_FRAG_PARS, /vec3 vpBump\(float h, vec3 N\)[\s\S]*dFdx\(h\)/);
  assert.match(VP_FRAG, /vpLayer\(vPaint\.w[^\n]*\n[\s\S]*normal = vpBump\(vpRh, normal\);/, 'the bump after all four layers');
  // (derivatives outside any branch: the bump is called at the block's top level)
  const block = VP_FRAG.slice(VP_FRAG.indexOf('{'));
  assert.doesNotMatch(block.split('normal = vpBump')[0], /\bif\s*\(/, 'no branch round the bump');
  const run = (m) => {
    const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <lights_physical_fragment>' };
    m.onBeforeCompile(sh);
    return sh;
  };
  const plain = withVertexPaint(new THREE.MeshStandardMaterial(), paintLooks());
  const p = run(plain);
  assert.match(p.fragmentShader, /float vpBh = 0\.5;/, 'no height: ½');
  assert.ok(p.uniforms.uVpE);
  // a material whose PBR patch ran first: its pbr.h
  const pbrLike = new THREE.MeshStandardMaterial();
  patchShader(pbrLike, 'pbr:1232', (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n// PbrS pbr = pbrMain(n);');
  });
  withVertexPaint(pbrLike, paintLooks());
  assert.match(run(pbrLike).fragmentShader, /float vpBh = pbr\.h;/, 'the PBR set\'s own height');
  assert.notEqual(pbrLike.customProgramCacheKey(), plain.customProgramCacheKey(), 'two programs');
});

test('a broken-off piece keeps its paint: its weights and noise frame, the whole\'s uniforms, a program of its own', () => {
  const whole = withVertexPaint(new THREE.MeshStandardMaterial(), paintLooks());
  const piece = withVertexPaint(new THREE.MeshStandardMaterial(), null, { uniforms: whole.userData.vpU, piece: true });
  assert.equal(piece.userData.vpU, whole.userData.vpU, 'the same uniforms');
  assert.deepEqual(patchesOf(piece), ['vpaint']);
  assert.notEqual(piece.customProgramCacheKey(), whole.customProgramCacheKey(), 'its own program');
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <lights_physical_fragment>' };
  piece.onBeforeCompile(sh);
  assert.match(sh.vertexShader, /attribute vec3 aVpO;/);
  assert.match(sh.vertexShader, /vVpO = aVpO;/);
  // render/statue.js: the weights kept from the whole and copied to the piece
  const src = read('src/render/statue.js');
  assert.match(src, /paintMeshes\(drawn, o, pr, \{ world: w, toWorld: inv, own: this\.own \}\)/);
  assert.match(src, /paint: A\.array, lp: m\.geometry\.getAttribute\('position'\)\.array, vpU/);
  assert.match(src, /setAttribute\('aPaint'[\s\S]*setAttribute\('aVpO'[\s\S]*withVertexPaint\(mat, null, \{ uniforms: s\.vpU, piece: true \}\)/);
});

// three/webgpu's WGSL builder in node (no device): as test/vertexPaint.test.js
function compileWgsl(m, attrs = ['aPaint']) {
  const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
  R._bindings = undefined;
  R.hasFeature = () => false;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), light = new THREE.DirectionalLight();
  scene.add(light);
  const geo = new THREE.BoxGeometry();
  const n = geo.getAttribute('position').count;
  if (attrs.includes('aPaint')) geo.setAttribute('aPaint', new THREE.BufferAttribute(new Uint8Array(n * 4), 4, true));
  if (attrs.includes('aVpO')) geo.setAttribute('aVpO', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
  const mesh = new THREE.Mesh(geo, m);
  scene.add(mesh);
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = (...a) => errors.push(a.join(' '));
  console.warn = (...a) => errors.push(a.join(' '));
  try {
    const b = new W.WGSLNodeBuilder(mesh, R);
    b.scene = scene;
    b.camera = cam;
    b.material = m;
    b.lightsNode = R.lighting.getNode(scene, cam);
    b.lightsNode.setLights([light]);
    b.environmentNode = null;
    b.fogNode = null;
    b.build();
    assert.deepEqual(errors, []);
    return b.fragmentShader;
  } finally {
    console.error = oe;
    console.warn = ow;
  }
}

test('WebGPU: the port bends the normal by the relief (surfaceNormalView, not normalView), a piece reads aVpO', () => {
  const tsl = read('src/render/tslVertexPaint.js');
  assert.match(tsl, /bumpNormal\(rh, s\.normal \?\? surfaceNormalView\(\)\)/);
  assert.doesNotMatch(tsl, /\bnormalView\b(?!Geometry)/, 'never normalView');
  assert.match(tsl, /attribute\('aVpO', 'vec3'\)/);
  const plain = withVertexPaint(new THREE.MeshStandardMaterial(), paintLooks());
  assert.equal(portOf(plain).via, 'tsl:vpaint');
  const n = nodeMaterialFor(plain, {});
  assert.ok(n?.isNodeMaterial && n.normalNode, 'its normal set');
  assert.match(compileWgsl(n), /dpdx|dpdy/, 'the relief\'s slope on the screen');
  const piece = withVertexPaint(new THREE.MeshStandardMaterial(), null, { uniforms: plain.userData.vpU, piece: true });
  const np = nodeMaterialFor(piece, {});
  assert.ok(np?.isNodeMaterial);
  compileWgsl(np, ['aPaint', 'aVpO']);
  const gp = JSON.parse(read('src/files/rules/gpuPath.json'));
  const row = JSON.stringify(gp).match(/"patch":"vpaint"[^}]*/)?.[0] ?? '';
  assert.match(row, /WP-MODKIT2/, 'gpuPath.json says what the port has');
});

test('the docs and the plan', () => {
  const doc = read('docs/engine/world/modular-kit.md');
  assert.match(doc, /## Stage 2: relief, height blend, occlusion, pieces/);
  for (const w of ['vpBump', 'bumpNormal', 'surfaceNormalView', 'heightBlend', 'occlusion', 'aVpO', 'vpPatchPiece']) assert.ok(doc.includes(w), `the doc names ${w}`);
  const plan = read('scripts/planSync.data.mjs');
  assert.match(plan, /\*\*268 · WP-MODKIT2[^\n]*\*\*Done on its branch\*\*/);
  const checks = read('scripts/planChecks.data.mjs');
  assert.match(checks, /wp: 'WP-MODKIT2'[\s\S]*?state: 'waiting'/);
});
