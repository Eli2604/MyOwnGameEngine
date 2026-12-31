// WP-PLACEPARTS5 (FEAT-491 stage 7; the showcase audit's C1): the docks' fixed drawing is library parts, a file a
// parameter set (buildings/parts/docks/docks-<key>: render/docks.js docksPartsId) and one kit of the shapes it repeats
// (buildings/parts/docks/kit), made by tools/authoring/makeDocksParts.mjs from render/docks.js at REV (read from git).
// Here: the files are what the maker writes from the old code; the docks drawn from them are the old drawing object by
// object (every mesh of the village drawing in order: kind, material, shadows, vertex counts, positions, normals, tints,
// glow; every instance's matrix and tint and its shape) and part by part (the parts list in the old order: names,
// materials, detail, what each follows, glow, instance shapes, tints, voxel boxes, bounds, vertex ranges); the comparison
// sees a difference; the hull on the stocks stays the yard's drawing's, built in code as it gets on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as THREE from 'three';
import { VillageDrawing } from '../src/render/villageDrawing.js';
import { ShipyardDrawing } from '../src/render/shipyardDrawing.js';
import { buildDocks, docksPartsId } from '../src/render/docks.js';
import { placeParts, DOCKS_KIT } from '../src/render/placeParts.js';
import { docksLayout } from '../src/world/gen/port/docksLayout.js';
import { REV, docksSets, placedDocks, oldDocks, checkDocksParts } from '../tools/authoring/makeDocksParts.mjs';
import { placements } from '../tools/authoring/makeCastleParts.mjs';

const POS = 1e-3; // metres: the pipeline's 16-bit step (half a millimetre at most)
const NRM = Math.cos((2.5 * Math.PI) / 180); // the pipeline's normals within 1.5° (8 bits, else 16)
const TINT = 1e-5; // (the tints, kept to 1e-6 in the file's drawing)
const MAT = 1e-5; // (an instance's matrix, kept to 1e-6)
const SHAPE = 1e-4; // metres: the kit's shapes (a metre or so across: a far finer step)

const SETS = docksSets();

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

/** The new drawing against the old, object by object and part by part: → the differences (none: the same drawing). */
function compareDocks(a, b, at) {
  const bad = [];
  const say = (s) => bad.push(`${at}: ${s}`);
  if (b.meshes.length !== a.meshes.length) return [`${at}: ${b.meshes.length} meshes, the old ${a.meshes.length}`];
  a.meshes.forEach((A, i) => {
    const B = b.meshes[i];
    const w = `mesh ${i} (${A.material.name}${A.isInstancedMesh ? ` × ${A.count} ${A.userData.instKey}` : ''})`;
    if (B.isInstancedMesh !== A.isInstancedMesh || B.material.name !== A.material.name || B.castShadow !== A.castShadow || B.receiveShadow !== A.receiveShadow || !!B.userData.detail !== !!A.userData.detail || B.material.vertexColors !== A.material.vertexColors) return say(`${w}: its kind, material or shadows`);
    const gA = A.geometry, gB = B.geometry;
    if (gB.attributes.position.count !== gA.attributes.position.count) return say(`${w}: ${gB.attributes.position.count} vertices, the old ${gA.attributes.position.count}`);
    const dp = maxDiff(gA.attributes.position.array, gB.attributes.position.array);
    const cn = minCos(gA.attributes.normal.array, gB.attributes.normal.array);
    if (A.isInstancedMesh) {
      if (B.count !== A.count || B.userData.instKey !== A.userData.instKey) return say(`${w}: its instances`);
      if (dp > SHAPE) say(`${w}: its shape ${dp} m off`);
      if (cn < NRM) say(`${w}: its shape's normals (cos ${cn})`);
      const dm = maxDiff(A.instanceMatrix.array, B.instanceMatrix.array);
      if (dm > MAT) say(`${w}: its instances' matrices ${dm} m off`);
      const dc = maxDiff(A.instanceColor.array, B.instanceColor.array);
      if (dc > TINT) say(`${w}: its instances' tints ${dc} off`);
      if (maxDiff(gA.attributes.aGlow.array, gB.attributes.aGlow.array) > 0) say(`${w}: its instances' glow`);
    } else {
      if (dp > POS) say(`${w}: positions ${dp} m off`);
      if (cn < NRM) say(`${w}: normals (cos ${cn})`);
      const dc = maxDiff(gA.attributes.color.array, gB.attributes.color.array);
      if (dc > TINT) say(`${w}: its parts' tints ${dc} off`);
      if (maxDiff(gA.attributes.aGlow.array, gB.attributes.aGlow.array) > 0) say(`${w}: its parts' glow`);
    }
  });
  // the parts, in the old order
  const LA = a.parts.list, LB = b.parts.list;
  if (LB.length !== LA.length) return [...bad, `${at}: ${LB.length} parts, the old ${LA.length}`];
  LA.forEach((p, k) => {
    const q = LB[k];
    const w = `part ${k} (${p.name})`;
    if (q.name !== p.name || q.mat !== p.mat || q.detail !== p.detail || q.follow !== p.follow || q.lit !== p.lit || (q.inst ?? null) !== (p.inst ?? null)) return say(`${w}: its name, material, detail, leader, glow or shape`);
    if (maxDiff(p.tint, q.tint) > TINT) say(`${w}: its tint`);
    if (!!p.bind !== !!q.bind || (p.bind && maxDiff(p.bind.flat(), q.bind.flat()) > TINT)) say(`${w}: its voxel box`);
    const bA = a.parts.bounds(p), bB = b.parts.bounds(q);
    if (maxDiff([...bA.min.toArray(), ...bA.max.toArray()], [...bB.min.toArray(), ...bB.max.toArray()]) > POS) say(`${w}: its bounds`);
    if (!p.inst && (p.range?.[0] !== q.range?.[0] || p.range?.[1] !== q.range?.[1])) say(`${w}: its vertices in its mesh`);
    if (p.inst && p.slot !== q.slot) say(`${w}: its instance`);
  });
  return bad;
}

test('the docks part files: a file for every parameter set the scenes place and the model\'s defaults, and the kit; each what the maker writes from the old code now', async () => {
  assert.ok(SETS.length >= 1);
  for (const q of placements('docks')) {
    const id = docksPartsId(placedDocks(q.params, q.owner).params);
    const F = placeParts(id);
    assert.ok(F?.drawing && F.shapes.size, `${q.from}: its file ${id} read at once (node), with its drawing`);
  }
  const K = placeParts(DOCKS_KIT);
  assert.deepEqual([...K.shapes.keys()], ['cope', 'flag', 'bollard', 'fender', 'keelBlock', 'plank', 'sticker', 'baulk', 'wallPlank'], 'the kit\'s shapes');
  for (const S of SETS) {
    assert.match(S.id, /^buildings\/parts\/docks\/docks-[0-9a-f]{8}$/);
    const E = JSON.parse(readFileSync(new URL(`../public/library/objects/${S.id}/entry.json`, import.meta.url), 'utf8'));
    assert.equal(E.id, S.id);
    assert.equal(E.generator.rev, REV);
    assert.ok(E.pieces.every((p, i) => p.regions[0] === i), `${S.id}: a piece a region`);
    assert.ok(E.generator.drawing.parts.length > 400, `${S.id}: ${E.generator.drawing.parts.length} parts`);
  }
  assert.deepEqual(await checkDocksParts(), [], `the files are the code's at ${REV}`);
});

test('a placement\'s file by the numbers its fixed drawing follows: the quay\'s level, the berth and the seed; not the yard\'s work', () => {
  const S = SETS[0];
  const p = S.pr.params;
  for (const k of [{ builders: 3 }, { pace: 5 }, { auto: !p.auto }, { brow: !p.brow }, { layout: null }, { slipHull: true }]) assert.equal(docksPartsId({ ...p, ...k }), S.id, JSON.stringify(k));
  for (const k of [{ level: p.level + 0.1 }, { shipX: p.shipX + 1 }, { shipZ: p.shipZ + 0.5 }, { seed: 2 }]) assert.notEqual(docksPartsId({ ...p, ...k }), S.id, JSON.stringify(k));
  // (the docks asked for with no numbers: the defaults', the Fantasy world's)
  assert.equal(docksPartsId({}), docksPartsId(placedDocks({}, 0).params));
});

test('the docks drawn from their files are the old drawing, object by object and part by part, for every parameter set', async () => {
  for (const S of SETS) {
    const old = await oldDocks(S.pr);
    const a = new VillageDrawing(S.pr, null, old);
    const b = new VillageDrawing(S.pr, null);
    assert.ok(!b.waiting && b.parts, `${S.id}: built at once (its file read)`);
    assert.deepEqual(compareDocks(a, b, S.id), [], `${S.id}: as the old code drew it`);
    assert.equal(b.stats.drawCalls, a.stats.drawCalls);
    assert.equal(b.stats.tris, a.stats.tris);
    assert.deepEqual(b.stats.inst, a.stats.inst);
    assert.ok(a.stats.merged >= 12 && a.stats.instanced === 9 && a.parts.list.length > 400, `${S.id}: ${a.stats.merged} merged, ${a.stats.instanced} instanced, ${a.parts.list.length} parts`);
    // (the groups' objects in order: what render/props.js places)
    assert.deepEqual(b.group.children.map((m) => [m.type, m.material.name]), a.group.children.map((m) => [m.type, m.material.name]));
  }
});

test('the comparison sees a difference: an instance moved, a tint changed, a part\'s voxel box', async () => {
  const S = SETS[0];
  const a = new VillageDrawing(S.pr, null, await oldDocks(S.pr));
  const b = new VillageDrawing(S.pr, null);
  const inst = b.meshes.find((m) => m.isInstancedMesh);
  const M = new THREE.Matrix4();
  inst.getMatrixAt(3, M);
  M.elements[12] += 0.01;
  inst.setMatrixAt(3, M);
  b.meshes.find((m) => !m.isInstancedMesh).geometry.attributes.color.array[0] += 0.05;
  const p = b.parts.list.find((q) => q.bind);
  p.bind = [[0, 0, 0], [1, 1, 1]];
  const bad = compareDocks(a, b, S.id);
  assert.ok(bad.some((s) => s.includes('matrices')), 'the instance');
  assert.ok(bad.some((s) => s.includes('tints')), 'the tint');
  assert.ok(bad.some((s) => s.includes('voxel box')), 'the voxel box');
});

test('render/docks.js keeps no fixed docks geometry; the hull on the stocks stays the yard\'s, built in code as it gets on', () => {
  const src = readFileSync(new URL('../src/render/docks.js', import.meta.url), 'utf8');
  for (const n of ['quayWall', 'boatSteps', 'ropeWalkFrame', 'grindstoneFrame', 'pitLining', 'steamTrestles']) assert.ok(!src.includes(`'${n}'`), `${n}: drawn from its file`);
  assert.ok(existsSync(new URL('../tools/authoring/makeDocksParts.mjs', import.meta.url)));
  // (asked for with its hull, `slipHull` not false: drawn after the file's parts, in code)
  const all = buildDocks({}).parts;
  const names = new Set(all.list.map((p) => p.name));
  for (const n of ['quayWall', 'coping', 'bollard', 'keel', 'frame8', 'ribbands', 'planking', 'shores']) assert.ok(names.has(n), n);
  const first = all.list.findIndex((p) => p.name === 'keel');
  assert.ok(all.list.slice(first).every((p) => !['quayWall', 'coping', 'flag'].includes(p.name)), 'the hull after the rest');
  // the yard's hull: framed as far as the yard has got (a frame, a strake at a time), rebuilt as it gets on
  const Lo = docksLayout({});
  const d = new ShipyardDrawing({ params: { layout: Lo }, p: [0, 0, 0] }, null);
  const frames = (D) => D.slip.d.parts.list.filter((p) => /^frame\d+$/.test(p.name)).length;
  assert.equal(frames(d), Lo.frames.length, 'at rest: all her frames');
  d.slipHull({ Lo, build: { frames: 5, planks: 0, stage: 'frames' } });
  assert.equal(frames(d), 5);
  const was = d.slip.d;
  d.slipHull({ Lo, build: { frames: 9, planks: 0.5, stage: 'planks' } });
  assert.notEqual(d.slip.d, was, 'rebuilt');
  assert.equal(frames(d), 9);
  assert.ok(d.slip.d.parts.list.find((p) => p.name === 'planking').geos.length > 0, 'planked');
});
