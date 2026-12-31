// WP-PLACEPARTS7 (FEAT-491, the trees' close-up growth; the showcase audit's C1): the fixed shapes render/treeDetail.js
// instanced over every tree in reach (the brackets, the climber's stem and leaf, the moss cushion, the lichen, the
// mistletoe, the resin drop, the wasp nest) are one library kit, nature/parts/trees/kit, made by
// tools/authoring/makeTreeParts.mjs from render/treeDetail.js at REV (read from git). Where each grows stays code (each
// tree's own, by its seed). Here: the file is what the maker writes from the old code; each shape as drawn is the old
// one; the close-up drawing of a wood of several kinds and seeds, in each season, is the old renderer's object by object
// in its order (each pool's kind, material, shadows, count, every instance's matrix and tint, its shape), and the roots'
// pools alike; the comparison sees a difference; the renderer keeps no shape builders.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { TreeDetailRenderer, TREE_KIT, TREE_KIT_SHAPES } from '../src/render/treeDetail.js';
import { fileShapes } from '../src/render/fileShapes.js';
import { REV, oldShapes, checkTreeParts } from '../tools/authoring/makeTreeParts.mjs';
import { oldModule } from '../scripts/creatureFigures/lib.mjs';

const POS = 1e-4; // metres on a unit shape: the pipeline's 16-bit step over the kit's bounds
const NRM = Math.cos((2.5 * Math.PI) / 180); // the pipeline's normals within 1.5° (8 bits, else 16)
const COL = 1e-4; // the painted colours (16-bit where they are within 0..1; else as floats)
const EXACT = 1e-6; // the instances' matrices and tints: the same code on the same growth

const maxDiff = (a, b) => {
  let d = 0;
  for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i]));
  return d;
};
/** A geometry's corners in its triangles' order (its index expanded): { position, normal, color, uv } arrays or null. */
function corners(g) {
  const out = {};
  for (const k of ['position', 'normal', 'color', 'uv']) {
    const A = g.attributes[k];
    if (!A) {
      out[k] = null;
      continue;
    }
    const n = g.index ? g.index.count : A.count;
    const a = new Float32Array(n * A.itemSize);
    for (let c = 0; c < n; c++) {
      const i = g.index ? g.index.getX(c) : c;
      for (let j = 0; j < A.itemSize; j++) a[c * A.itemSize + j] = A.array[i * A.itemSize + j];
    }
    out[k] = a;
  }
  return out;
}
/** The smallest cosine between two arrays of normals (a degenerate corner of the old left out). */
function minCos(a, b) {
  let c = 1;
  for (let k = 0; k < a.length; k += 3) {
    const l = Math.hypot(a[k], a[k + 1], a[k + 2]);
    if (l < 0.5) continue;
    c = Math.min(c, (a[k] * b[k] + a[k + 1] * b[k + 1] + a[k + 2] * b[k + 2]) / l / (Math.hypot(b[k], b[k + 1], b[k + 2]) || 1));
  }
  return c;
}
/** Two shapes as drawn: → the differences. */
function compareShape(gA, gB, at) {
  const A = corners(gA), B = corners(gB);
  const bad = [];
  if (A.position.length !== B.position.length) return [`${at}: ${B.position.length / 9} triangles, the old ${A.position.length / 9}`];
  for (const k of ['color', 'uv']) if (!A[k] !== !B[k]) bad.push(`${at}: ${k} ${A[k] ? 'lost' : 'added'}`);
  const dp = maxDiff(A.position, B.position);
  if (dp > POS) bad.push(`${at}: positions ${dp} off`);
  const cn = minCos(A.normal, B.normal);
  if (cn < NRM) bad.push(`${at}: normals (cos ${cn})`);
  if (A.color && B.color && maxDiff(A.color, B.color) > COL) bad.push(`${at}: colours ${maxDiff(A.color, B.color)} off`);
  if (A.uv && B.uv && maxDiff(A.uv, B.uv) > COL) bad.push(`${at}: uv ${maxDiff(A.uv, B.uv)} off`);
  return bad;
}

/** The new renderer's group against the old's, object by object in order: → the differences. */
function compareDrawing(a, b, at) {
  const bad = [];
  const say = (s) => bad.push(`${at}: ${s}`);
  const KA = a.group.children, KB = b.group.children;
  if (KA.length !== KB.length) return [`${at}: ${KB.length} objects, the old ${KA.length}`];
  KA.forEach((A, i) => {
    const B = KB[i];
    const w = `object ${i} (${A.material.name || A.material.type} × ${A.count})`;
    if (B.type !== A.type || B.material.name !== A.material.name || B.material.type !== A.material.type || B.material.vertexColors !== A.material.vertexColors || B.material.side !== A.material.side) return say(`${w}: its kind or material`);
    if (B.castShadow !== A.castShadow || B.receiveShadow !== A.receiveShadow || B.userData.shadowCaster !== A.userData.shadowCaster) return say(`${w}: its shadows`);
    if (B.count !== A.count) return say(`${w}: ${B.count} instances`);
    const n = A.count * 16;
    const dm = maxDiff(A.instanceMatrix.array.subarray(0, n), B.instanceMatrix.array.subarray(0, n));
    if (dm > EXACT) say(`${w}: its instances' matrices ${dm} off`);
    if (!!A.instanceColor !== !!B.instanceColor) say(`${w}: its tints`);
    else if (A.instanceColor) {
      const dc = maxDiff(A.instanceColor.array.subarray(0, A.count * 3), B.instanceColor.array.subarray(0, A.count * 3));
      if (dc > EXACT) say(`${w}: its instances' tints ${dc} off`);
    }
    // (the roots' own attributes: the tree's foot and height, its moss)
    for (const k of ['aTree', 'aLeafS', 'aMoss']) {
      const GA = A.geometry.attributes[k], GB = B.geometry.attributes[k];
      if (!GA !== !GB) say(`${w}: ${k}`);
      else if (GA && maxDiff(GA.array.subarray(0, A.count * GA.itemSize), GB.array.subarray(0, A.count * GA.itemSize)) > EXACT) say(`${w}: its ${k}`);
    }
    bad.push(...compareShape(A.geometry, B.geometry, `${at}: ${w}'s shape`));
  });
  return bad;
}

const SUMMER = { windSpeed: 1, ambient: 20, season: 'summer', time: 12, rain: 0, sunshine: 1, humidity: 0.6 };
/** A wood of several kinds, their seeds `s` on (the markers last: an object's random stream is its place in the list). */
function woodOf(s) {
  const trees = [
    { type: 'oakTree', params: { height: 12, trunkRadius: 0.4, seed: 3 + s }, x: 6, z: 10 },
    { type: 'birchTree', params: { seed: 2 + s }, x: 12, z: 10 },
    { type: 'pineTree', params: { seed: 5 + s }, x: 18, z: 10 },
    { type: 'beechTree', params: { height: 9, seed: 4 + s }, x: 24, z: 10 },
    { type: 'appleTree', params: { seed: 2 + s }, x: 30, z: 10 },
    { type: 'deadWood', params: { kind: 'stump', length: 3, radius: 0.3, decay: 0.8, seed: 2 + s }, x: 6, z: 16 },
    { type: 'deadWood', params: { kind: 'log', length: 3, radius: 0.2, decay: 0.8, seed: 2 + s }, x: 14, z: 16, rotation: 30 },
  ];
  const markers = [
    { type: 'treeGrowth', params: { ivy: 1, climber: s ? 'ivy' : 'creeper', fungi: 1, nest: 1, moss: 1, lichen: 1 }, x: 6.3, z: 10 },
    { type: 'treeGrowth', params: { resin: 1, ivy: 0, fungi: 1 }, x: 18.2, z: 10 },
    { type: 'treeGrowth', params: { mistletoe: 1, ivy: 1 }, x: 30.2, z: 10 },
  ];
  return createSimulation({ world: { size: [36, 14, 22], h: 0.25, ground: 'grass' }, weather: SUMMER, noFire: true, objects: [...trees, ...markers] }).world;
}

const SEASONS = ['summer', 'autumn', 'winter', 'spring'];
const EYE = [18, 2, 13];

/** Both renderers over the same world, a season at a time: [{ season, a, b }]. */
async function drawBoth(world, tier = 'high') {
  const { TreeDetailRenderer: Old } = await oldModule(REV, 'src/render/treeDetail.js');
  const treesR = { items: [], windU: {} };
  const a = new Old(new THREE.Group()), b = new TreeDetailRenderer(new THREE.Group());
  const out = [];
  for (const R of [a, b]) (R.setTier(tier), R.setWorld(world));
  SEASONS.forEach((season, k) => {
    for (const R of [a, b]) R.update(world, treesR, k * 10, EYE, { season });
    out.push({ season, a, b, sa: { ...a.stats }, sb: { ...b.stats }, da: compareDrawing(a, b, `${season}`) });
  });
  return out;
}

test('the trees\' close-up kit: one file, a piece a shape, what the maker writes from the old code now', async () => {
  const K = fileShapes(TREE_KIT);
  assert.ok(K, 'read at once (node)');
  assert.deepEqual([...K.keys()], Object.keys(TREE_KIT_SHAPES), 'its shapes, in order');
  const E = JSON.parse(readFileSync(new URL(`../public/library/objects/${TREE_KIT}/entry.json`, import.meta.url), 'utf8'));
  assert.equal(E.id, TREE_KIT);
  assert.equal(E.generator.rev, REV);
  assert.ok(E.pieces.every((p, i) => p.regions[0] === i), 'a piece a region');
  const L = JSON.parse(readFileSync(new URL('../public/library/layout.json', import.meta.url), 'utf8'));
  assert.ok(L.folders?.['nature/parts/trees'] ?? JSON.stringify(L).includes('"nature/parts/trees"'), 'its folder in the layout');
  assert.deepEqual(await checkTreeParts(), [], `the file is the code's at ${REV}`);
});

test('each kit shape as drawn is the old renderer\'s, corner by corner in its triangles\' order', async () => {
  const old = await oldShapes();
  const R = new TreeDetailRenderer(new THREE.Group());
  assert.ok(R.build(), 'built from the file');
  for (const S of old) {
    const P = R.pools[TREE_KIT_SHAPES[S.name].pool];
    assert.deepEqual(compareShape(S.geo, P.geometry, S.name), [], S.name);
  }
});

test('the close-up drawing of a wood is the old one object by object, for several kinds and seeds, every season', async () => {
  for (const s of [0, 7]) {
    const world = woodOf(s);
    const runs = await drawBoth(world);
    let any = 0;
    for (const { season, sa, sb, da } of runs) {
      assert.deepEqual(da, [], `seeds +${s}, ${season}: as the old code drew it`);
      const { fills: _fa, fillMs: _ma, ...A } = sa;
      const { fills: _fb, fillMs: _mb, ...B } = sb;
      assert.deepEqual(B, A, `seeds +${s}, ${season}: the same counts`);
      any += A.brackets + A.leaves + A.pads + A.lichen + A.mistletoe + A.resin + A.nest + A.stems;
      assert.ok(A.trees >= 3, `seeds +${s}, ${season}: ${A.trees} trees in reach`);
    }
    assert.ok(any > 100, `seeds +${s}: ${any} growths drawn`);
    // (the kinds of growth the wood has, over the seasons: each pool drawn somewhere)
    const R = runs[0].b;
    for (const k of ['shelf', 'stems', 'leaves', 'pads', 'lichen']) assert.ok(runs.some((r) => r.sb[k === 'shelf' ? 'brackets' : k] > 0), `${k} drawn`);
    assert.ok(R.group.children.length >= 11, 'the pools and the roots\' pools');
  }
});

test('the comparison sees a difference: an instance moved, a tint, a shape\'s point', async () => {
  const world = woodOf(0);
  const { a, b } = (await drawBoth(world)).at(-1);
  const inst = b.group.children.find((m) => m.count > 2 && m.instanceColor && !m.geometry.attributes.aTree);
  const M = new THREE.Matrix4();
  inst.getMatrixAt(1, M);
  M.elements[13] += 0.01;
  inst.setMatrixAt(1, M);
  inst.instanceColor.array[0] += 0.05;
  const bad = compareDrawing(a, b, 'x');
  assert.ok(bad.some((s) => s.includes('matrices')), 'the instance');
  assert.ok(bad.some((s) => s.includes('tints')), 'the tint');
  const g = b.pools.nest.geometry.clone();
  g.attributes.position.array[4] += 0.01;
  assert.ok(compareShape(a.pools.nest.geometry, g, 'nest').some((s) => s.includes('positions')), 'the shape');
});

test('render/treeDetail.js keeps no shape builders; where each grows stays its own (the tree\'s seed, the season, the fade, the char, the fall)', () => {
  const src = readFileSync(new URL('../src/render/treeDetail.js', import.meta.url), 'utf8');
  for (const n of ['bracketGeometry', 'leafGeometry', 'padGeometry', 'lichenGeometry', 'mistletoeGeometry', 'resinGeometry', 'nestGeometry', 'function painted', 'new THREE.CylinderGeometry', 'LatheGeometry', 'IcosahedronGeometry']) assert.ok(!src.includes(n), `${n}: drawn from its file`);
  for (const n of ['treeGrowth(', 'climberSeason(', 'litterSeason(', 'growthLife(', 'fall.angle * k', 'barkGeometry(']) assert.ok(src.includes(n), `${n}: kept`);
  assert.ok(existsSync(new URL('../tools/authoring/makeTreeParts.mjs', import.meta.url)));
});
