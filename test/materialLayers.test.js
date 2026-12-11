// PLAN3 GE: material layers (objects/materialLayers.js): the stack cleaned, its masks, its bake, its PNGs, kept in
// the .glb, the .mtl, the entry and through save and load; the sim material apart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { primitive } from '../src/objects/design.js';
import { booleanMesh } from '../src/objects/csg.js';
import { unwrap } from '../src/objects/uv.js';
import { newLayer, normalizeLayer, normalizeLayers, addStroke, layerGeometry, maskValue, bakeRegion, bakedMaps, encodePng, pngSize, splitPacked, layersKey, hasLayers, LAYER_KINDS, MASK_SOURCES, MAX_LAYERS } from '../src/objects/materialLayers.js';
import { writeGlb, writeObj, glbRegionMaterials, objLayerNames } from '../src/objects/glb.js';
import { saveDesign, loadDesign } from '../src/objects/library.js';
import { ModelStore } from '../src/editor/modelStore.js';
import { cloneMesh } from '../src/objects/design.js';
import { objectRecord, objectOfRecord } from '../src/editor/libraryFiles.js';

const box = () => unwrap(primitive('box', { size: 1 }), 'smart', {});

test('a stack cleaned: every kind its preset, values clamped, at most 8; a dab merged, an erase kept apart', () => {
  for (const k of Object.keys(LAYER_KINDS)) {
    const l = newLayer(k);
    assert.equal(l.kind, k);
    assert.ok(MASK_SOURCES[l.mask.src], `${k}: its mask`);
    assert.deepEqual(normalizeLayer(JSON.parse(JSON.stringify(l))), l, `${k}: through JSON as it was`);
  }
  assert.equal(newLayer('rust').mask.src, 'edge');
  assert.equal(newLayer('dirt').mask.src, 'cavity');
  assert.equal(newLayer('moss').mask.src, 'slope');
  assert.ok(newLayer('decal').decal);
  const bad = normalizeLayer({ kind: 'nope', opacity: 7, rough: -1, color: 'red', blend: 'x', mask: { src: 'y', amount: 3 } });
  assert.equal(bad.kind, 'custom');
  assert.equal(bad.opacity, 1);
  assert.equal(bad.rough, 0);
  assert.match(bad.color, /^#[0-9a-f]{6}$/);
  assert.equal(bad.blend, 'normal');
  assert.equal(bad.mask.amount, 1);
  assert.equal(normalizeLayers(Array.from({ length: 12 }, () => newLayer('paint'))).length, MAX_LAYERS);
  let l = newLayer('paint');
  l = addStroke(l, [0, 0, 0], 0.1, 1);
  l = addStroke(l, [0.001, 0, 0], 0.1, 1);
  assert.equal(l.mask.strokes.length, 1, 'a dab on the last one merged');
  l = addStroke(l, [0, 0, 0], 0.1, -1);
  assert.equal(l.mask.strokes.length, 2, 'an erase is a dab of its own');
  assert.ok(hasLayers({ layers: [l] }) && !hasLayers({ layers: [{ ...l, on: false }] }) && !hasLayers({}));
});

test('masks: edge wear at a box’s edges (not its faces’ middles), cavities in a cut’s inner corner, height, facing up, painted and erased', () => {
  const m = box();
  const G = layerGeometry(m);
  assert.ok(G.convex.length > 0 && G.concave.length === 0, 'a box: its edges convex');
  const edge = newLayer('rust', { mask: { src: 'edge', amount: 1, breakup: 0, soft: 0.05, width: 0.05 } });
  const at = (p, n) => maskValue(edge, { p, n }, G);
  assert.ok(at([0.5, 0.5, 0.49], [0, 0, 1]) > 0.5, 'at an edge');
  assert.ok(at([0, 0, 0.5], [0, 0, 1]) < 0.05, 'a face’s middle');
  // a box with a notch cut out: concave edges, cavity there
  const cut = booleanMesh(primitive('box', { size: 1 }), primitive('box', { size: 0.6 }).pos && (() => { const b = primitive('box', { size: 0.6 }); for (let i = 0; i < b.pos.length; i += 3) (b.pos[i] += 0.4), (b.pos[i + 1] += 0.4); return b; })(), 'subtract');
  const Gc = layerGeometry(cut);
  assert.ok(Gc.concave.length > 0, 'the notch’s inner edges concave');
  const cav = newLayer('dirt', { mask: { src: 'cavity', amount: 1, breakup: 0, soft: 0.05, width: 0.05 } });
  assert.ok(maskValue(cav, { p: [0.1, 0.1, 0.3], n: [0, 1, 0] }, Gc) > 0.5, 'in the notch’s corner');
  assert.ok(maskValue(cav, { p: [-0.3, 0.5, 0], n: [0, 1, 0] }, Gc) < 0.05, 'on the top, away from it');
  const h = newLayer('dirt', { mask: { src: 'height', lo: 0, hi: 0.3, invert: true, breakup: 0, amount: 1, soft: 0.05 } });
  assert.ok(maskValue(h, { p: [0, -0.5, 0.5], n: [0, 0, 1] }, G) > 0.9 && maskValue(h, { p: [0, 0.5, 0.5], n: [0, 0, 1] }, G) < 0.1, 'low down, not high up');
  const up = newLayer('moss', { mask: { breakup: 0, amount: 1, soft: 0.05 } });
  assert.ok(maskValue(up, { p: [0, 0.5, 0], n: [0, 1, 0] }, G) > 0.9 && maskValue(up, { p: [0, 0, 0.5], n: [0, 0, 1] }, G) < 0.1, 'on what faces up');
  let p = newLayer('custom', { mask: { src: 'paint', breakup: 0, amount: 0.5 } });
  assert.equal(maskValue(p, { p: [0, 0, 0.5], n: [0, 0, 1] }, G), 0, 'painted only: nothing yet');
  p = addStroke(p, [0, 0, 0.5], 0.1, 1);
  assert.ok(maskValue(p, { p: [0, 0, 0.5], n: [0, 0, 1] }, G) > 0.9, 'a dab painted');
  assert.equal(maskValue(p, { p: [0.3, 0, 0.5], n: [0, 0, 1] }, G), 0, 'not beyond its radius');
  const full = addStroke(newLayer('paint'), [0, 0, 0.5], 0.1, -1);
  assert.ok(maskValue(full, { p: [0, 0, 0.5], n: [0, 0, 1] }, G) < 0.1, 'erased where it was all over');
});

test('the bake: rust over paint with edge wear and a painted patch; the base where paint is erased; the normal flat on a face; the key follows the stack', () => {
  const m = box();
  m.regions[0] = { ...m.regions[0], look: { name: 'Steel', kind: 'steel', color: '#a0a4a8', rough: 0.35, metal: 1, pattern: 'none', scale: 1 }, material: 'steel' };
  let paint = newLayer('paint', { color: '#2060a0', grain: 0 });
  paint = addStroke(paint, [0, 0.5, 0], 0.15, -1); // worn through on top
  let rust = newLayer('rust', { mask: { width: 0.06, amount: 0.8, breakup: 0 } });
  rust = addStroke(rust, [0, 0, 0.5], 0.12, 1); // a patch on the front
  m.regions[0].layers = [paint, rust];
  const S = 128;
  const R = bakeRegion(m, 0, { size: S });
  const cover = R.cover.reduce((a, b) => a + b, 0) / (S * S);
  assert.ok(cover > 0.3, `its islands cover the map (${cover.toFixed(2)})`);
  // texels by where they are on the object: found through the mesh's uv (the face's middles, an edge)
  const texAt = (p, n) => {
    // the triangle whose middle is nearest p facing n, its uv at its middle
    let best = null, bd = Infinity;
    for (let t = 0; t < m.idx.length / 3; t++) {
      const c = [0, 1, 2].map((k) => (m.pos[m.idx[t * 3] * 3 + k] + m.pos[m.idx[t * 3 + 1] * 3 + k] + m.pos[m.idx[t * 3 + 2] * 3 + k]) / 3);
      const d = Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]);
      if (d < bd) (bd = d), (best = t);
    }
    const u = [0, 1, 2].reduce((s, k) => s + m.uv[m.idx[best * 3 + k] * 2] / 3, 0), v = [0, 1, 2].reduce((s, k) => s + m.uv[m.idx[best * 3 + k] * 2 + 1] / 3, 0);
    return (Math.floor((1 - v) * S) * S + Math.floor(u * S)) * 4;
  };
  const paintAt = texAt([0.3, -0.3, 0.5], [0, 0, 1]);
  assert.ok(R.color[paintAt + 2] > R.color[paintAt] + 40, 'paint blue on the front, away from the patch and the edges');
  assert.ok(R.packed[paintAt + 2] < 40, 'paint is not metal');
  const patch = texAt([0, 0, 0.5], [0, 0, 1]);
  assert.ok(R.color[patch] > R.color[patch + 2], 'the painted rust patch: red over blue');
  const bare = texAt([0, 0.5, 0], [0, 1, 0]);
  assert.ok(R.packed[bare + 2] > 200, 'the paint worn through on top: the steel under it, metal');
  assert.ok(Math.abs(R.normal[paintAt] - 128) < 12 && Math.abs(R.normal[paintAt + 1] - 128) < 12 && R.normal[paintAt + 2] > 240, 'a flat painted face: its normal straight out');
  const k1 = layersKey(m, 0, S);
  m.regions[0].layers = [paint, { ...rust, opacity: 0.5 }];
  assert.notEqual(layersKey(m, 0, S), k1, 'the key follows the stack');
  assert.equal(m.regions[0].material, 'steel', 'its sim material apart');
});

test('PNG: valid, its pixels as given (inflated back); the packed map split in two greys', async () => {
  const w = 5, h = 3;
  const px = new Uint8ClampedArray(w * h * 4).map((_, i) => (i * 37) & 255);
  for (let i = 3; i < px.length; i += 4) px[i] = 255;
  const png = await encodePng(px, w, h);
  assert.deepEqual(pngSize(png), { w, h });
  // the IDAT inflated, the Up filter undone
  let o = 8, idat = [];
  while (o < png.length) {
    const len = new DataView(png.buffer, png.byteOffset + o).getUint32(0);
    const type = String.fromCharCode(...png.subarray(o + 4, o + 8));
    if (type === 'IDAT') idat.push(png.subarray(o + 8, o + 8 + len));
    o += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const rows = [];
  for (let y = 0; y < h; y++) {
    const f = raw.subarray(y * (1 + w * 3) + 1, (y + 1) * (1 + w * 3));
    rows.push(Array.from(f, (v, i) => (v + (y ? rows[y - 1][i] : 0)) & 255));
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) assert.equal(rows[y][x * 3 + c], px[(y * w + x) * 4 + c]);
  const { rough, metal } = splitPacked(Uint8ClampedArray.from([255, 100, 200, 255]));
  assert.deepEqual([...rough.slice(0, 3)], [100, 100, 100]);
  assert.deepEqual([...metal.slice(0, 3)], [200, 200, 200]);
});

test('kept: the baked maps in the .glb (its material’s textures), the stack in its extras, the .mtl names them; through save, load and the .object.json', async () => {
  const m = box();
  m.regions[0].layers = [newLayer('paint'), newLayer('rust')];
  const B = await bakedMaps(m, 0, { size: 64 });
  assert.ok(pngSize(B.map.data)?.w === 64 && B.rough.packed);
  const glb = writeGlb(m, { name: 'L', baked: [B] });
  const dv = new DataView(glb.buffer, glb.byteOffset);
  const J = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + dv.getUint32(12, true))));
  const M = J.materials[0];
  assert.ok(M.pbrMetallicRoughness.baseColorTexture && M.normalTexture && M.pbrMetallicRoughness.metallicRoughnessTexture, 'the bake’s three textures');
  assert.deepEqual(M.pbrMetallicRoughness.baseColorFactor, [1, 1, 1, 1], 'white under them');
  assert.equal(M.extras.layers.length, 2);
  const R = glbRegionMaterials(glb);
  assert.equal(R[0].layers.length, 2, 'the stack read back');
  assert.equal(R[0].map, undefined, 'the bake is not taken for its own base map');
  const { mtl } = writeObj(m, { name: 'L', baked: [B] });
  const n = objLayerNames(B);
  for (const l of [`map_Kd ${n.map}`, `norm ${n.normal}`, `map_Pr ${n.rough}`, `map_Pm ${n.metal}`]) assert.ok(mtl.includes(l), l);
  // saved (baked here, plain, at 256: the .glb's textures; node's glTF reader reads no images, so read back without)
  const S = new ModelStore();
  const E = await saveDesign(S, m, { name: 'Layered' });
  assert.equal(E.parts[0].layers.length, 2, 'the stack with its part');
  const files = await S.files(E.id);
  const G = files.find((f) => f.name.endsWith('.glb')).data;
  assert.ok(glbRegionMaterials(G)[0].layers, 'the .glb written with them');
  assert.ok(G.length > 20000, 'its baked maps inside');
  const E2 = await saveDesign(S, m, { name: 'Layered 2', maps: async () => ({}) });
  const L = await loadDesign(S, E2.id);
  assert.deepEqual(L.mesh.regions[0].layers.map((l) => l.kind), ['paint', 'rust'], 'the stack back from its entry');
  const c = cloneMesh(L.mesh);
  c.regions[0].layers[0].mask.src = 'noise';
  assert.notEqual(L.mesh.regions[0].layers[0].mask.src, 'noise', 'an undo step keeps a copy of the stack');
  const rec = objectOfRecord(JSON.parse(JSON.stringify(objectRecord(E, files))));
  assert.equal(rec.entry.parts[0].layers.length, 2, 'through the .object.json');
});
