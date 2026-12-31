// WP-PLACEPARTS8 (FEAT-491 stage 6b): the frigate's rig is library parts: her still spars one file (ships/parts/frigate/rig:
// a piece a material, a stump a mast, the parts list its drawing), the shapes her rig, boats and damage repeat another
// (ships/parts/frigate/rig-kit: the yards' spar, the block, the deadeye, the oar, the shot hole, stove-in planking), made by
// tools/authoring/makeFrigateRig.mjs from render/frigate.js, frigateSail.js and frigateDamage.js at REV (read from git).
// Here: the files are what the maker writes from the old code; for every seed the scenes place, her drawing built from
// them is the old one object by object (every child of her rig in order: kind, name, material, shadows, vertex counts,
// positions, normals, colours; every instance's matrix and tint) and part by part (each still part's triangles, mast and
// tint in the old order), and again with a mast lost (its stump); the oar and the holes the old shapes; what follows the
// sim stays code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seedRandom } from '../src/sim/rng.js';
import { FrigateDrawing, frigateParts, frigatePartsReady } from '../src/render/frigate.js';
import { frigateRigFiles, rigKitShape } from '../src/render/frigateHull.js';
import { setHoles } from '../src/render/frigateDamage.js';
import { placeParts, FRIGATE_RIG, FRIGATE_RIG_KIT } from '../src/render/placeParts.js';
import { oldModule } from '../scripts/creatureFigures/lib.mjs';
import { REV, BLOCK_SEED, KIT_SHAPES, checkFrigateRig, oldRig, oldKitShapes, rigSeeds } from '../tools/authoring/makeFrigateRig.mjs';

const POS = 1e-3; // metres: the pipeline's 16-bit step over her rig (65 m: half a millimetre at most)
const NRM = Math.cos((2.5 * Math.PI) / 180); // the pipeline's normals within 1.5° (8 bits, else 16)
const SHAPE = 1e-4; // metres: the kit's shapes (its own file, a few metres across: a far finer step)
const COL = 1e-4; // the holes' painted colours (16-bit)
const EXACT = 1e-6; // the instances' matrices and tints, the still parts' tints: the same code on the same seed

const OLD = await oldModule(REV, 'src/render/frigate.js');
// (the old drawing's block on the stream the file's was drawn from: it was Math.random's, each frigate's its own)
const buildLines0 = OLD.FrigateDrawing.prototype.buildLines;
OLD.FrigateDrawing.prototype.buildLines = function () {
  const S = seedRandom(BLOCK_SEED);
  try {
    return buildLines0.call(this);
  } finally {
    S.restore();
  }
};
const SEEDS = await rigSeeds();
for (const s of [1, ...SEEDS]) {
  await frigateParts(s);
  await OLD.frigateParts(s);
}

const maxDiff = (a, b) => {
  let d = 0;
  for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i]));
  return d;
};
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
/** A geometry's corners in its triangles' order (its index expanded): an attribute's array. */
function corners(g, a) {
  const A = g.attributes[a];
  if (!A) return null;
  if (!g.index) return A.array;
  const out = new Float32Array(g.index.count * A.itemSize);
  for (let k = 0; k < g.index.count; k++) for (let j = 0; j < A.itemSize; j++) out[k * A.itemSize + j] = A.array[g.index.getX(k) * A.itemSize + j];
  return out;
}
/** Two shapes alike: their corners' positions within pos, normals within 2.5°, colours within COL (both or neither). */
function sameShape(gA, gB, at, pos) {
  const bad = [];
  const pA = corners(gA, 'position'), pB = corners(gB, 'position');
  if (pA.length !== pB.length) return [`${at}: ${pB.length / 3} corners, the old ${pA.length / 3}`];
  const dp = maxDiff(pA, pB);
  if (dp > pos) bad.push(`${at}: positions ${dp} off`);
  const cn = minCos(corners(gA, 'normal'), corners(gB, 'normal'));
  if (cn < NRM) bad.push(`${at}: normals (cos ${cn})`);
  const cA = corners(gA, 'color'), cB = corners(gB, 'color');
  if (!cA !== !cB) bad.push(`${at}: colours ${cA ? 'lost' : 'added'}`);
  else if (cA && maxDiff(cA, cB) > COL) bad.push(`${at}: colours ${maxDiff(cA, cB)} off`);
  return bad;
}

/** Her rig drawn: every child of her rig group in order, against the old drawing's. → the differences. */
function compareRig(a, b, at) {
  const bad = [];
  const say = (s) => bad.push(`${at}: ${s}`);
  const KA = a.rig.children, KB = b.rig.children;
  if (KB.length !== KA.length) return [`${at}: ${KB.length} children of her rig, the old ${KA.length} (${KA.map((o) => o.name)} / ${KB.map((o) => o.name)})`];
  KA.forEach((A, i) => {
    const B = KB[i];
    const w = `child ${i} (${A.name})`;
    if (B.name !== A.name || B.type !== A.type || !!B.isInstancedMesh !== !!A.isInstancedMesh || B.visible !== A.visible || B.castShadow !== A.castShadow || B.receiveShadow !== A.receiveShadow) return say(`${w}: its name, kind, shadows or showing (${B.name})`);
    if (A.material && B.material?.name !== A.material.name) say(`${w}: its material`);
    if (!A.geometry) return;
    if (A.isInstancedMesh) {
      if (B.count !== A.count) return say(`${w}: ${B.count} instances, the old ${A.count}`);
      if (maxDiff(A.instanceMatrix.array, B.instanceMatrix.array) > EXACT) say(`${w}: its instances' matrices`);
      if (!!A.instanceColor !== !!B.instanceColor || (A.instanceColor && maxDiff(A.instanceColor.array, B.instanceColor.array) > EXACT)) say(`${w}: its instances' tints`);
      // (an instanced shape: the kit's, on its own scale; the rest the same code)
      if (/yards|blocks|deadeyes/.test(A.name)) bad.push(...sameShape(A.geometry, B.geometry, `${at}: ${w}`, SHAPE));
      else if (A.geometry.attributes.position.count !== B.geometry.attributes.position.count || maxDiff(A.geometry.attributes.position.array, B.geometry.attributes.position.array) > EXACT) say(`${w}: its shape`);
      return;
    }
    const gA = A.geometry, gB = B.geometry;
    if (gB.attributes.position.count !== gA.attributes.position.count) return say(`${w}: ${gB.attributes.position.count} vertices, the old ${gA.attributes.position.count}`);
    bad.push(...sameShape(gA, gB, `${at}: ${w}`, A.name.startsWith('frigate:rig:') ? POS : EXACT).filter((s) => !/colours/.test(s)));
    if (gA.attributes.color && maxDiff(gA.attributes.color.array, gB.attributes.color.array) > EXACT) say(`${w}: its parts' tints`);
  });
  return bad;
}

/** The still parts (her Collect) in order: each part's material, mast, triangles and tint. */
function compareStill(a, b, at) {
  const bad = [];
  const ka = [...a.still.by.keys()], kb = [...b.still.by.keys()];
  if (kb.join() !== ka.join()) return [`${at}: materials ${kb}, the old ${ka}`];
  for (const k of ka) {
    const A = a.still.by.get(k), B = b.still.by.get(k);
    if (B.length !== A.length) {
      bad.push(`${at}: ${k}: ${B.length} parts, the old ${A.length}`);
      continue;
    }
    A.forEach((g, i) => {
      const q = B[i];
      const w = `${at}: ${k} part ${i}`;
      if ((q.userData.tag ?? null) !== (g.userData.tag ?? null)) bad.push(`${w}: its mast`);
      if (q.attributes.position.count !== g.attributes.position.count) return bad.push(`${w}: ${q.attributes.position.count / 3} triangles, the old ${g.attributes.position.count / 3}`);
      if (maxDiff(g.attributes.position.array, q.attributes.position.array) > POS) bad.push(`${w}: its place`);
      if (maxDiff(g.attributes.color.array, q.attributes.color.array) > EXACT) bad.push(`${w}: its tint`);
    });
  }
  return bad;
}

test('the frigate rig files: her still spars and stumps one file, the shapes repeated another; each what the maker writes from the old code now', async () => {
  assert.ok(frigatePartsReady(), 'her files read');
  const F = frigateRigFiles();
  assert.ok(F, 'read at once (node)');
  assert.deepEqual([...F.R.shapes.keys()], ['rig:shipMast', 'rig:shipIron', 'rig:shipBlack', 'rig:shipWood', 'rig:shipOak', 'rig:shipRope', 'stump:fore', 'stump:main', 'stump:mizzen'], 'its pieces by material, then the stumps');
  assert.ok(F.R.drawing.parts.length > 100 && F.R.drawing.parts.every((q) => q.tris > 0), 'its parts list');
  assert.deepEqual(F.R.drawing.stumps.map((S) => S.mast), ['fore', 'main', 'mizzen']);
  assert.deepEqual([...F.K.shapes.keys()], KIT_SHAPES, 'the kit\'s shapes');
  assert.equal(F.K.drawing, null);
  for (const id of [FRIGATE_RIG, FRIGATE_RIG_KIT]) {
    const E = JSON.parse(readFileSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8'));
    assert.equal(E.id, id);
    assert.equal(E.generator.rev, REV);
    assert.ok(E.pieces.every((p, i) => p.regions[0] === i), `${id}: a piece a region`);
  }
  const L = JSON.parse(readFileSync(new URL('../public/library/layout.json', import.meta.url), 'utf8'));
  assert.ok(Object.keys(L.folders).includes('ships/parts/frigate'), 'its folder in the library\'s layout');
  assert.deepEqual(await checkFrigateRig(), [], `the files are the code's at ${REV}`);
});

test('her drawing from the files is the old one, part by part and object by object, for every seed the scenes place; and with a mast lost', () => {
  assert.ok(SEEDS.length >= 4, `the seeds: ${SEEDS}`);
  for (const seed of SEEDS) {
    const pr = { p: [0, 0, 0], params: { seed } };
    const a = new OLD.FrigateDrawing(pr, null), b = new FrigateDrawing({ ...pr }, null);
    assert.ok(a.partsFitted && b.partsFitted && !b.rigBare, `seed ${seed}: built whole`);
    assert.deepEqual(compareStill(a, b, `seed ${seed}`), []);
    assert.deepEqual(compareRig(a, b, `seed ${seed}`), []);
    assert.deepEqual(Object.keys(b.stumps), Object.keys(a.stumps));
    for (const id of Object.keys(a.stumps)) {
      assert.equal(b.stumps[id].top, a.stumps[id].top, `${id}: its stump's top`);
      assert.deepEqual(sameShape(a.stumps[id].geo, b.stumps[id].geo, `${id}'s stump`, POS), []);
    }
    // a mast gone over the side: its spars gone from the merged rig, its stump in
    for (const d of [a, b]) d.setMastLost('main', true);
    assert.deepEqual(compareRig(a, b, `seed ${seed}, her main lost`), []);
    for (const d of [a, b]) d.setMastLost('main', false);
    assert.deepEqual(compareRig(a, b, `seed ${seed}, her main stepped again`), []);
  }
});

test('the parts and their tints as the old code drew them: the same order, each spar\'s tint her seed\'s', async () => {
  const D = frigateRigFiles().R.drawing;
  for (const seed of SEEDS.slice(0, 2)) {
    const O = await oldRig(seed);
    assert.equal(D.parts.length, O.parts.length);
    D.parts.forEach((q, i) => {
      const p = O.parts[i];
      assert.equal(q.key, p.key, `part ${i}: its material`);
      assert.equal(q.tag ?? null, p.tag, `part ${i}: its mast`);
      assert.equal(q.tris, p.geo.attributes.position.count / 3, `part ${i}: its triangles`);
      assert.equal(!!q.jit, p.jit === 3, `part ${i}: its tint jittered or not`);
    });
  }
  // (two seeds, two tints)
  const t = (seed) => new FrigateDrawing({ p: [0, 0, 0], params: { seed } }, null).still.by.get('shipMast')[0].attributes.color.array[0];
  assert.notEqual(t(SEEDS[0]), t(SEEDS[1]));
});

test('the oar and the holes: the old shapes, drawn from the kit', async () => {
  const O = await oldKitShapes();
  assert.deepEqual(sameShape(O.oar, rigKitShape('oar'), 'the oar', SHAPE), []);
  assert.deepEqual(sameShape(O['shot hole'], rigKitShape('shot hole', { colours: true }), 'the shot hole', SHAPE), []);
  assert.deepEqual(sameShape(O['stove in'], rigKitShape('stove in', { colours: true }), 'stove in', SHAPE), []);
  assert.equal(rigKitShape('oar').attributes.color, undefined, 'the oar plain: its wood\'s material');
  // her holes drawn with them (render/frigateDamage.js setHoles)
  const d = new FrigateDrawing({ p: [0, 0, 0], params: { seed: 3 } }, null);
  setHoles(d, [{ q: [-4, 1, 5.5], kind: 'shot', r: 0.16 }, { q: [3, 0.4, 5.6], kind: 'ram', r: 1.2 }]);
  assert.equal(d.holes.bare, false, 'the kit in: the holes given their shapes');
  assert.equal(d.holes.shot.count, 1);
  assert.equal(d.holes.stove.count, 1);
  assert.deepEqual(sameShape(O['shot hole'], d.holes.shot.geometry, 'the drawn shot hole', SHAPE), []);
  assert.deepEqual(sameShape(O['stove in'], d.holes.stove.geometry, 'the drawn breach', SHAPE), []);
});

test('what follows the sim stays code: the sails\' cloth, the lines, the flags; the shapes gone from the code', () => {
  const d = new FrigateDrawing({ p: [0, 0, 0], params: { seed: 1, sails: 'furled' } }, null);
  // (the sails a grid of cloth each, furled on their yards by the code)
  const s = Object.values(d.sails).find((q) => q.sail.kind === 'square');
  assert.ok(s.nu === 15 && s.nv === 13 && s.set === 0);
  d.setSailSet(s.sail.id, 1);
  const P = d.sailMesh.geometry.attributes.position.array.slice(s.start * 3, (s.start + s.nu * s.nv) * 3);
  assert.ok(maxDiff(P, s.rest) < 1e-6, 'set: its rest shape');
  // (a yard braced turns its instance)
  const k = d.yardIdx[s.sail.yard];
  const before = d.yards.instanceMatrix.array.slice(k * 16, k * 16 + 16);
  d.setYard(s.sail.yard, { brace: 0.3 });
  assert.ok(maxDiff(before, d.yards.instanceMatrix.array.slice(k * 16, k * 16 + 16)) > 0.01, 'braced');
  const src = (f) => readFileSync(new URL(`../src/render/${f}`, import.meta.url), 'utf8');
  assert.ok(!/\blump\(|\blathe\(|\bhoop\(/.test(src('frigate.js')), 'frigate.js: no spar, block or deadeye made in code');
  assert.ok(!src('frigateDamage.js').includes('function shotHoleGeo(') && !src('frigateDamage.js').includes('function stoveGeo('), 'frigateDamage.js: the holes are the kit\'s');
  assert.ok(!src('frigateSail.js').includes('new THREE.BoxGeometry(0.62'), 'frigateSail.js: the oar is the kit\'s');
  assert.ok(placeParts(FRIGATE_RIG_KIT).shapes.size === KIT_SHAPES.length);
});
