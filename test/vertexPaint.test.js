// FEAT-367 stage 1 (WP-MODKIT1): vertex paint on a placed copy (objects/vertexPaint.js), drawn on WebGL
// (render/vertexPaintShader.js) and WebGPU (render/tslVertexPaint.js), the rules' painting, the brush's strokes, saved
// with the scene's copy; the modular kit's pieces (tools/authoring/makeModularKit.mjs) and their grid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import {
  VP_RULES, VP_KINDS, VP_CHANNELS, OP, normalizeVertexPaint, paintLayersOf, addPaintStrokes, paintLooks, layerCover, seedOf, overhangs, vertexWeights, weightsToBytes, kitSnapOf, snapRecord,
} from '../src/objects/vertexPaint.js';
import { LAYER_PRESETS } from '../src/objects/materialLayers.js';
import { BUILTIN_LOOKS } from '../src/objects/looks.js';
import { withVertexPaint, paintMeshes, VP_FRAG } from '../src/render/vertexPaintShader.js';
import { patchesOf } from '../src/render/shaderPatch.js';
import { portOf, nodeMaterialFor } from '../src/render/tslMaterials.js';
import { mat } from '../src/render/materials.js';
import { normalizeEntry } from '../src/objects/modelLibrary.js';
import { embedDef } from '../src/models/importedObject.js';
import { buildScene } from '../src/models/voxelizer.js';

const ROOT = new URL('../', import.meta.url);
const KIT = ['stone-wall', 'stone-corner', 'stone-trim', 'stone-window', 'stone-floor'].map((n) => `buildings/modular/${n}`);
const entryOf = (id) => normalizeEntry(JSON.parse(readFileSync(new URL(`public/library/objects/${id}/entry.json`, ROOT), 'utf8')));

/** A mesh as the drawing hands it over: { pos, nrm, idx } of three.js geometries put together (the library's frame). */
function meshOf(...geos) {
  const pos = [], nrm = [], idx = [];
  for (const g0 of geos) {
    const g = g0.index ? g0 : g0;
    const o = pos.length / 3;
    pos.push(...g.getAttribute('position').array);
    nrm.push(...g.getAttribute('normal').array);
    if (g.index) idx.push(...Array.from(g.index.array, (i) => i + o));
    else for (let i = 0; i < g.getAttribute('position').count; i++) idx.push(o + i);
  }
  return { pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), idx: Uint32Array.from(idx) };
}
/** A wall 2 m long (x), 3 m high, 0.3 m thick, standing on y = 0, cut into 0.25 m quads. */
const wallGeo = () => new THREE.BoxGeometry(2, 3, 0.3, 8, 12, 2).translate(0, 1.5, 0);
/** Mean weight of a channel over the vertices that pass f(x, y, z, nx, ny, nz). */
function mean(G, Wt, ch, f) {
  let s = 0, n = 0;
  for (let i = 0; i < G.pos.length / 3; i++) {
    if (!f(G.pos[i * 3], G.pos[i * 3 + 1], G.pos[i * 3 + 2], G.nrm[i * 3], G.nrm[i * 3 + 1], G.nrm[i * 3 + 2])) continue;
    s += Wt[i * 4 + ch];
    n++;
  }
  assert.ok(n > 0, 'some vertices pass');
  return s / n;
}

test('the paint is cleaned, kept small and round-trips through JSON (the scene keeps it)', () => {
  assert.equal(normalizeVertexPaint(null), null);
  assert.equal(normalizeVertexPaint({}), null, 'nothing painted, no rules: none');
  assert.deepEqual(normalizeVertexPaint({ rules: true }), { rules: true });
  const v = normalizeVertexPaint({ rules: true, seed: 12.4, strokes: [[0.1, 1, 0.15, 0.4, 0.5, 2, 0], [0, 0, 0, 1, 9, 9, 0], 'x'] });
  assert.equal(v.seed, 12);
  assert.equal(v.strokes.length, 1, 'a bad stroke dropped');
  assert.deepEqual(normalizeVertexPaint(JSON.parse(JSON.stringify(v))), v, 'JSON round trip');
  assert.deepEqual(paintLayersOf(v), VP_CHANNELS, 'its layers: the default channels');
  // a channel swapped is kept even with nothing painted yet
  const sw = normalizeVertexPaint({ layers: ['moss', 'dirt', 'damp', 'damage'] });
  assert.deepEqual(paintLayersOf(sw), ['moss', 'dirt', 'damp', 'damage']);
  // a fill covers that channel's earlier strokes
  let p = addPaintStrokes(null, [[0, 1, 0, 0.3, 0.5, 0, OP.paint], [0, 1, 0, 0.3, 0.5, 1, OP.paint]]);
  p = addPaintStrokes(p, [[0, 0, 0, 0, 1, 0, OP.fill]]);
  assert.deepEqual(p.strokes.map((s) => [s[5], s[6]]), [[1, OP.paint], [0, OP.fill]]);
  assert.ok(VP_RULES.brush.maxStrokes >= 1000);
});

test('the looks are the material layers\' presets (no new material), the five kinds, the shader\'s cover formula', () => {
  assert.deepEqual(VP_KINDS.sort(), ['damage', 'damp', 'dirt', 'moss', 'soot']);
  for (const k of VP_KINDS) assert.ok(LAYER_PRESETS[VP_RULES.looks[k].preset], `${k}: from the ${VP_RULES.looks[k].preset} preset`);
  const L = paintLooks(['moss', 'dirt', 'damp', 'soot']);
  assert.equal(L.length, 4);
  assert.equal(L[0].rough, LAYER_PRESETS.moss.rough, 'moss: the preset as it is');
  assert.equal(L[2].blend, 1, 'damp darkens (multiply)');
  assert.ok(L[2].rough < 0.5, 'damp is glossier');
  assert.ok(L[3].color.every((c) => c < 0.05), 'soot is near black (linear)');
  // the cover: none unpainted, full painted full, the edge broken up by the noise height between
  for (const h of [0, 0.3, 0.7, 1]) {
    assert.equal(layerCover(0, h, 1, 0.1), 0);
    assert.equal(layerCover(1, h, 1, 0.1), 1);
  }
  assert.ok(layerCover(0.5, 0.9, 1, 0.05) > 0.9 && layerCover(0.5, 0.1, 1, 0.05) < 0.1, 'at half weight the noise decides');
  assert.match(VP_FRAG, /vpLayer\(vPaint\.w/, 'the shader blends the four channels');
});

test('the rules: damp low on the wall, moss on top and on the shaded side, soot under an overhang, dirt near the ground', () => {
  const G = meshOf(wallGeo());
  const Wt = vertexWeights(G, { rules: true, seed: 7 }, { at: [3, 4] });
  const side = (x, y, z, nx, ny) => Math.abs(ny) < 0.1;
  const [moss, dirt, damp, soot] = [0, 1, 2, 3];
  assert.ok(mean(G, Wt, damp, (x, y, z, nx, ny) => side(x, y, z, nx, ny) && y < 0.3) > 0.6, 'damp at the foot of the wall');
  assert.ok(mean(G, Wt, damp, (x, y, z, nx, ny) => side(x, y, z, nx, ny) && y > 1.5) < 0.05, 'no damp high up');
  assert.ok(mean(G, Wt, moss, (x, y, z, nx, ny) => ny > 0.9) > 0.3, 'moss on the top face');
  assert.ok(mean(G, Wt, moss, (x, y, z, nx, ny) => ny > 0.9) > mean(G, Wt, moss, (x, y, z, nx, ny, nz) => nz > 0.9) + 0.2, 'more moss on top than on the sunny face');
  // the shaded (north, −z) face takes more moss than the sunny (south, +z) one
  assert.ok(mean(G, Wt, moss, (x, y, z, nx, ny, nz) => nz < -0.9) > mean(G, Wt, moss, (x, y, z, nx, ny, nz) => nz > 0.9) + 0.1, 'the shaded side');
  assert.ok(mean(G, Wt, dirt, (x, y, z, nx, ny) => side(x, y, z, nx, ny) && y < 0.1) > mean(G, Wt, dirt, (x, y, z, nx, ny) => side(x, y, z, nx, ny) && y > 1), 'dirt near the ground');
  // turned half round, its north face is the sunny one: the shaded side follows the world, not the piece
  const T = vertexWeights(G, { rules: true, seed: 7 }, { at: [3, 4], heading: Math.PI });
  assert.ok(mean(G, T, moss, (x, y, z, nx, ny, nz) => nz > 0.9) > mean(G, T, moss, (x, y, z, nx, ny, nz) => nz < -0.9) + 0.1, 'turned: the other face is shaded');
  // soot under an overhang: a trim over the wall's top standing out 8 cm
  const trim = new THREE.BoxGeometry(2, 0.22, 0.46, 8, 1, 2).translate(0, 3.11, 0);
  const G2 = meshOf(wallGeo(), trim);
  const S = vertexWeights(G2, { rules: true, seed: 7 }, {});
  const front = (lo, hi) => (x, y, z, nx, ny, nz) => nz > 0.9 && z < 0.16 && y >= lo && y <= hi;
  assert.ok(mean(G2, S, soot, front(2.5, 2.99)) > 0.3, 'soot just under the trim');
  assert.ok(mean(G2, S, soot, front(2.5, 2.99)) > mean(G2, S, soot, front(0, 1.2)) + 0.25, 'more under the trim than far below it');
  assert.ok(mean(G2, S, soot, (x, y, z, nx, ny) => ny < -0.9) > 0.3, 'the trim\'s underside');
  // the world's voxels over a point count too (another piece's eaves)
  const E = vertexWeights(G, { rules: true, seed: 7 }, { aboveAt: () => 0.3 });
  assert.ok(mean(G, E, soot, front(0, 1)) > 0.4, 'under something else\'s eaves');
});

test('seeded: copies of the same piece differ by where they stand, the same seed the same', () => {
  const G = meshOf(wallGeo());
  const a = vertexWeights(G, { rules: true }, { at: [0, 0] });
  const b = vertexWeights(G, { rules: true }, { at: [6, 0] });
  const c = vertexWeights(G, { rules: true }, { at: [6, 0] });
  const d = vertexWeights(G, { rules: true, seed: 5 }, { at: [0, 0] });
  const e = vertexWeights(G, { rules: true, seed: 5 }, { at: [9, 9] });
  const diff = (x, y) => x.reduce((s, v, i) => s + Math.abs(v - y[i]), 0) / x.length;
  assert.ok(diff(a, b) > 0.01, `two places differ (${diff(a, b)})`);
  assert.equal(diff(b, c), 0, 'the same place: the same paint');
  assert.equal(diff(d, e), 0, 'its own seed wins over where it stands');
  assert.notEqual(seedOf({}, [0, 0]), seedOf({}, [6, 0]));
});

test('the brush: a stroke raises its channel where it went, erase and soften and fill', () => {
  const G = meshOf(wallGeo());
  const near = (x, y, z, nx, ny, nz) => nz > 0.9 && Math.hypot(x - 0, y - 1.5) < 0.15;
  const far = (x, y, z, nx, ny, nz) => nz > 0.9 && Math.hypot(x, y - 1.5) > 0.8;
  let vp = addPaintStrokes(null, [[0, 1.5, 0.15, 0.5, 1, 0, OP.paint]]);
  let Wt = vertexWeights(G, vp);
  assert.ok(mean(G, Wt, 0, near) > 0.8, 'painted where the dab was');
  assert.equal(mean(G, Wt, 0, far), 0, 'not outside it');
  assert.equal(mean(G, Wt, 1, near), 0, 'only its channel');
  vp = addPaintStrokes(vp, [[0, 1.5, 0.15, 0.5, -1, 0, OP.paint]]);
  assert.ok(mean(G, vertexWeights(G, vp), 0, near) < 0.05, 'erased');
  // soften: a sharp dab's edge evened out
  const sharp = addPaintStrokes(null, [[0, 1.5, 0.15, 0.3, 1, 1, OP.paint]]);
  const soft = addPaintStrokes(sharp, [[0, 1.5, 0.15, 0.8, 1, 1, OP.soften]]);
  const varOf = (Wx) => {
    const v = [];
    for (let i = 0; i < G.pos.length / 3; i++) if (Math.hypot(G.pos[i * 3], G.pos[i * 3 + 1] - 1.5, G.pos[i * 3 + 2] - 0.15) < 0.8) v.push(Wx[i * 4 + 1]);
    const m = v.reduce((a, b) => a + b, 0) / v.length;
    return v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length;
  };
  assert.ok(varOf(vertexWeights(G, soft)) < varOf(vertexWeights(G, sharp)) * 0.7, 'softened');
  Wt = vertexWeights(G, addPaintStrokes(null, [[0, 0, 0, 0, 0.6, 3, OP.fill]]));
  assert.ok(Math.abs(mean(G, Wt, 3, () => true) - 0.6) < 1e-6, 'filled');
  // the brush over the rules
  const R = vertexWeights(G, addPaintStrokes({ rules: true, seed: 1 }, [[0, 0.2, 0.15, 0.6, -1, 2, OP.paint]]));
  assert.ok(mean(G, R, 2, (x, y, z, nx, ny, nz) => nz > 0.9 && Math.hypot(x, y - 0.2) < 0.1) < 0.05, 'damp erased where brushed');
  assert.ok(mean(G, R, 2, (x, y, z, nx, ny, nz) => nz > 0.9 && x < -0.8 && y < 0.3) > 0.5, 'and kept elsewhere');
  const B = weightsToBytes(R);
  assert.ok(B instanceof Uint8Array && B.length === R.length);
});

test('drawn: the attribute per copy on its own mesh, the patch on WebGL, the port on WebGPU', () => {
  // two copies of the same library mesh: each its own aPaint, the shared geometry untouched
  const shared = wallGeo();
  const copies = [0, 6].map((x) => {
    const root = new THREE.Group();
    const m = new THREE.Mesh(shared.clone(), new THREE.MeshStandardMaterial());
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.01), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.3 }));
    root.add(m, glass);
    const done = paintMeshes([m, glass], root, { vpaint: { rules: true }, p: [x, 0, 0], scale: 1 });
    assert.deepEqual(done, [m], 'the glass is left as it is');
    assert.equal(glass.geometry.getAttribute('aPaint'), undefined);
    assert.deepEqual(patchesOf(m.material), ['vpaint']);
    return m;
  });
  const a = copies[0].geometry.getAttribute('aPaint'), b = copies[1].geometry.getAttribute('aPaint');
  assert.equal(a.count, shared.getAttribute('position').count, 'a weight set a vertex');
  assert.equal(a.itemSize, 4);
  assert.ok(a.normalized && a.array instanceof Uint8Array);
  assert.notDeepEqual(Array.from(a.array), Array.from(b.array), 'the two copies differ');
  assert.equal(shared.getAttribute('aPaint'), undefined, 'the library\'s mesh is not painted');
  // the GLSL patch: its uniforms and its lines in a standard material's shader
  const M = copies[0].material;
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <lights_physical_fragment>' };
  M.onBeforeCompile(sh);
  assert.ok(sh.uniforms.uVpA.value.length === 4 && sh.uniforms.uVpD);
  assert.match(sh.vertexShader, /attribute vec4 aPaint/);
  assert.match(sh.fragmentShader, /vpLayer\(vPaint\.x[\s\S]*#include <lights_physical_fragment>/);
  // on the library's material, over its own patch; and the WebGPU path's port compiled to WGSL
  const L = withVertexPaint(mat('stone', { maps: false }).clone(), paintLooks());
  assert.deepEqual(patchesOf(L).slice(-1), ['vpaint']);
  assert.equal(portOf(L).via, 'tsl:mat', 'drawn by the library\'s port, the paint over it');
  const plain = withVertexPaint(new THREE.MeshStandardMaterial(), paintLooks());
  assert.equal(portOf(plain).via, 'tsl:vpaint', 'a plain material: the paint\'s own port');
  for (const m of [L, plain]) {
    const n = nodeMaterialFor(m, {});
    assert.ok(n?.isNodeMaterial, 'a node material');
    const fs = compileWgsl(n);
    assert.match(fs, /aPaint|nodeVarying|attribute/i, 'the attribute read');
  }
});

// three/webgpu's WGSL builder in node (no device): as test/webgpuPath.test.js compiles its ports
function compileWgsl(m) {
  const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
  R._bindings = undefined;
  R.hasFeature = () => false;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), light = new THREE.DirectionalLight();
  scene.add(light);
  const geo = new THREE.BoxGeometry();
  geo.setAttribute('aPaint', new THREE.BufferAttribute(new Uint8Array(geo.getAttribute('position').count * 4), 4, true));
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
    return b.vertexShader + b.fragmentShader;
  } finally {
    console.error = oe;
    console.warn = ow;
  }
}

test('saved and loaded with the scene\'s copy, handed to its drawing', () => {
  const E = entryOf('buildings/modular/stone-wall');
  const vp = addPaintStrokes({ rules: true, seed: 3 }, [[0, 1, 0.15, 0.4, 0.5, 0, OP.paint]]);
  const S = { world: { size: [10, 6, 10], h: 0.2 }, weather: { ambient: 15 }, objects: [
    { type: 'imported', x: 3, z: 5, params: { id: 'test/kit-wall-not-in-library', name: 'Wall', scale: 1, def: embedDef(E) }, vpaint: vp },
    { type: 'imported', x: 6, z: 5, params: { id: 'test/kit-wall-not-in-library', name: 'Wall', scale: 1, def: embedDef(E) } },
  ] };
  const again = JSON.parse(JSON.stringify(S));
  assert.deepEqual(normalizeVertexPaint(again.objects[0].vpaint), vp, 'kept in the scene file as it was');
  const { world } = buildScene(again);
  const props = world.props.filter((p) => p.type === 'statueMesh');
  assert.equal(props.length, 2);
  assert.deepEqual(props.find((p) => p.owner === 0).vpaint, vp, 'the painted copy\'s drawing has its paint');
  assert.equal(props.find((p) => p.owner === 1).vpaint, undefined, 'the other copy has none');
});

test('the modular kit: five pieces, one tiling look of the repo\'s CC0 scans, dense enough to paint, on a grid', () => {
  const ashlar = BUILTIN_LOOKS.find((l) => l.name === VP_RULES.kit.look);
  assert.equal(ashlar.pattern, 'stoneAshlar', 'the kit\'s look is a built-in look over the stoneAshlar scan');
  const credits = readFileSync(new URL('assets/textures/README.md', ROOT), 'utf8') + readFileSync(new URL('assets/CREDITS.md', ROOT), 'utf8');
  assert.match(credits, /CC0/);
  const index = JSON.parse(readFileSync(new URL('public/library/objects/index.json', ROOT), 'utf8'));
  for (const id of KIT) {
    const E = entryOf(id);
    assert.ok(index.items.some((i) => i.id === id), `${id} in the library's index`);
    assert.ok(E.tags.includes('modular'), `${id}: tagged modular`);
    const stone = E.parts.filter((p) => p.material === 'stone');
    assert.ok(stone.length && stone.every((p) => p.look?.pattern === 'stoneAshlar'), `${id}: its stone parts share the tiling look`);
    assert.deepEqual(kitSnapOf(E), { step: VP_RULES.kit.snap, turn: VP_RULES.kit.turn });
    assert.ok(E.shape.size[0] <= VP_RULES.kit.module + 0.25, `${id}: within a module`);
    assert.ok(E.shape.tris >= 100, `${id}: its faces cut for the paint (${E.shape.tris} triangles)`);
  }
  assert.equal(kitSnapOf({ tags: ['wall'] }), null, 'not a kit piece: placed freely');
  assert.deepEqual(snapRecord({ x: 3.4, z: 7.62, y: 0, rotation: 100 }, { step: 1, turn: 90 }), { x: 3, z: 8, y: 0, rotation: 90 });
  assert.deepEqual(snapRecord({ x: 3.4, z: 7.62, rotation: 350 }, { step: 1, turn: 90 }).rotation, 0);
});

test('overhangs: the height to the object\'s own triangle over a point (lifted off its face)', () => {
  // a floor at y = 0 and a roof plate at y = 1 over x, z in [-1, 1]
  const roof = new THREE.PlaneGeometry(2, 2).rotateX(Math.PI / 2).translate(0, 1, 0);
  const floor = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const G = meshOf(floor, roof);
  const d = overhangs(G.pos, G.nrm, G.idx, 1.4, 0.03);
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(d[i] - 0.97) < 1e-3, `the floor's points: the roof 0.97 m over them (${d[i]})`);
  for (let i = 4; i < 8; i++) assert.equal(d[i], Infinity, 'the roof\'s: nothing');
});
