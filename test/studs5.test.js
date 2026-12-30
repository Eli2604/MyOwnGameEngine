// FEAT-363 WP-STUDS5: two stud walls whose skins meet in one cell (a corner, a T; every stud wall at 25 cm, the city's)
// drawn as the box round both at their whole thickness, not as the 25 mm fill (models/meshVoxels.js wallSpans →
// world.wallSpan's box code, sim/failure.js wallShapeCode / wallBoxOf; render/thinVoxels.js thinCell, thinCode;
// render/mesher.js THIN_BOX, thinFace, coarseThinCell), and a lifted lump of a two-skin wall keeping its span, turned
// with it by quarter turns, its fill when turned any other way (sim/movingBody.js restamp). The rule unchanged: the
// cells' fill and sheets as before. Single walls and single skins as before (test/studs2-4 unchanged).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { World } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { FAILURE, isSheet, wallSpanCode, wallSpanOf, wallBoxOf, wallShapeOf, wallShapeCode, wallSpanTurned, WALL_SPAN_STEPS, WALL_BOX } from '../src/sim/failure.js';
import { makeMovingBody, restamp } from '../src/sim/movingBody.js';
import { placeObject } from '../src/models/voxelizer.js';
import { MODELS } from '../src/models/index.js';
import { meshParts } from '../src/models/meshVoxels.js';
import { rotationMatrix } from '../src/models/composite.js';
import { thinCell, thinCode } from '../src/render/thinVoxels.js';
import { meshChunk, thinFace, thinSpan, thinBox, coarseThinCell, THIN_SPAN, THIN_BOX } from '../src/render/mesher.js';
import { WorldSurface } from '../src/render/worldSurface.js';

const SKIN = FAILURE.studWall.skin;
const H = 0.25;
const T = 0.075; // (a 15 cm partition's outer faces either side of its middle)
const STEP = 1 / WALL_SPAN_STEPS;
// (its outer face 0.2 of the cell in, as the span keeps it: in 32nds, rounded outward)
const FACE = Math.floor(0.2 * WALL_SPAN_STEPS + 1e-6) / WALL_SPAN_STEPS;

/** A box's 12 triangles, as a region of a mesh (as test/studs4.test.js). */
function boxMesh(boxes) {
  const pos = [], idx = [];
  for (const [min, max] of boxes) {
    const P = [];
    for (const z of [min[2], max[2]]) for (const y of [min[1], max[1]]) for (const x of [min[0], max[0]]) P.push([x, y, z]);
    for (const [a, b, c, d] of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]])
      for (const k of [a, b, c, a, c, d]) (idx.push(pos.length / 3), pos.push(...P[k]));
  }
  return { pos: Float32Array.from(pos), regions: [{ index: Uint32Array.from(idx) }] };
}
/** A 15 cm stud partition's two skins along z (thin across x) at x = 0, from z0 to z1. */
const alongZ = (z0, z1) => [[[-T, 0, z0], [-T + SKIN, 2, z1]], [[T - SKIN, 0, z0], [T, 2, z1]]];
/** One along x (thin across z) at z = 0, from x0 to x1. */
const alongX = (x0, x1) => [[[x0, 0, -T], [x1, 2, -T + SKIN]], [[x0, 0, T - SKIN], [x1, 2, T]]];

/**
 * Stud partitions (one part, studs: true) placed with the model's origin on a voxel's middle (models/voxelizer.js
 * placeObject) at (2, 0, 2) of a 4 × 3 × 4 m world at 25 cm: the cell round the origin is (8, y, 8), its outer faces
 * 0.2 and 0.8 of it.
 */
function studWalls(boxes, rotation = 0) {
  const { prims } = meshParts(boxMesh(boxes), [{ material: 'plaster', regions: [0], studs: true }], H);
  MODELS.__studs5 = { label: 'studs5', params: {}, build: () => ({ prims }) };
  const w = new World({ size: [4, 3, 4], h: H });
  placeObject(w, { type: '__studs5', params: {}, x: 2, z: 2, y: 0, rotation }, 0);
  return w;
}
const C = 8, Y = 4;
const near = (a, b, tol = STEP + 1e-9) => Math.abs(a - b) <= tol;

// a corner: one wall from the corner on along +z, the other along +x, both from the other's outer face
const corner = () => studWalls([...alongZ(-T, 1.625), ...alongX(-T, 1.625)]);
// a T: one wall straight through along z, the other butting up to its outer face and running on along +x
const tee = () => studWalls([...alongZ(-0.875, 0.875), ...alongX(T, 1.625)]);

test('a box code: its ranges round trip, a span when it is thin one way only, turned with its wall (sim/failure.js)', () => {
  const c = wallShapeCode([0.2, 0, 0.2], [1, 1, 1]);
  assert.ok(c >= WALL_BOX && c < 65536, `a box code in the world's Uint16 (${c})`);
  const b = wallBoxOf(c);
  assert.equal(b.free, 1, 'whole up the wall');
  assert.ok(near(b.lo[0], 0.2) && b.hi[0] === 1 && near(b.lo[2], 0.2) && b.hi[2] === 1, `its ranges (${b.lo}, ${b.hi})`);
  assert.equal(wallSpanOf(c), null, 'not a span');
  const lowHigh = wallBoxOf(wallShapeCode([0, 0, 0.3], [0.7, 1, 1]));
  assert.ok(lowHigh.lo[0] === 0 && near(lowHigh.hi[0], 0.7) && near(lowHigh.lo[2], 0.3), 'a range from the low side too');
  // thin one way: the span code as before
  assert.equal(wallShapeCode([0.2, 0, 0], [0.8, 1, 1]), wallSpanCode(0, 0.2, 0.8));
  assert.deepEqual(wallShapeOf(wallSpanCode(2, 0.25, 0.75)), { lo: [0, 0, 0.25], hi: [1, 1, 0.75] });
  // reaching no side of the cell both ways: none
  assert.equal(wallShapeCode([0.2, 0, 0.2], [0.8, 1, 0.8]), 0);
  // a quarter turn about up: x onto -z (its range flipped), z onto x
  const t = wallBoxOf(wallSpanTurned(c, rotationMatrix(90)));
  assert.ok(t && t.free === 1, 'still whole up the wall');
  assert.ok(near(t.lo[0], 0.2) && t.hi[0] === 1, `x from the old z (${t.lo[0]}, ${t.hi[0]})`);
  assert.ok(t.lo[2] === 0 && near(t.hi[2], 0.8), `z the old x flipped (${t.lo[2]}, ${t.hi[2]})`);
  assert.equal(wallSpanTurned(c, rotationMatrix(0)), c);
  assert.equal(wallSpanTurned(c, rotationMatrix(30)), 0, 'not a quarter turn: none');
  // the render side reads the same layout (render/mesher.js thinBox)
  const r = thinBox(THIN_BOX + (c - WALL_BOX));
  assert.deepEqual(r.lo, b.lo);
  assert.deepEqual(r.hi, b.hi);
});

test('a corner: the cell both walls\' skins meet in keeps the box round both (models/meshVoxels.js → world.wallSpan)', () => {
  const w = corner();
  const i = w.idx(C, Y, C);
  assert.equal(w.mat[i], MAT.plaster, 'the corner laid');
  assert.ok(isSheet(w, i), 'a sheet of the rule still');
  const b = wallBoxOf(w.wallSpan?.[i] ?? 0);
  assert.ok(b, 'a box kept');
  assert.equal(b.free, 1);
  assert.ok(near(b.lo[0], FACE) && b.hi[0] === 1, `across x: from the wall along z's outer face to the side the other runs on (${b.lo[0]}, ${b.hi[0]})`);
  assert.ok(near(b.lo[2], FACE) && b.hi[2] === 1, `across z: the same (${b.lo[2]}, ${b.hi[2]})`);
  // the walls on from it: their spans as before (WP-STUDS4)
  const az = wallSpanOf(w.wallSpan[w.idx(C, Y, C + 2)]), ax = wallSpanOf(w.wallSpan[w.idx(C + 2, Y, C)]);
  assert.ok(az && az.a === 0 && near(az.lo, 0.2) && near(az.hi, 0.8), 'the wall along z: its span across x');
  assert.ok(ax && ax.a === 2 && near(ax.lo, 0.2) && near(ax.hi, 0.8), 'the wall along x: its span across z');
  // the cell next to the corner on each wall (its neighbour is the corner): unchanged
  const nz = wallSpanOf(w.wallSpan[w.idx(C, Y, C + 1)]), nx = wallSpanOf(w.wallSpan[w.idx(C + 1, Y, C)]);
  assert.ok(nz && nz.a === 0 && near(nz.hi - nz.lo, 0.6, 2 * STEP), 'next to it along z: a span');
  assert.ok(nx && nx.a === 2 && near(nx.hi - nx.lo, 0.6, 2 * STEP), 'next to it along x: a span');
  // nothing outside the corner
  assert.equal(w.mat[w.idx(C - 1, Y, C)], 0);
  assert.equal(w.mat[w.idx(C, Y, C - 1)], 0);
});

test('a corner drawn by the instanced voxels: one box at the walls\' thickness (render/thinVoxels.js thinCell)', () => {
  const w = corner();
  const Tc = thinCell(w, w.idx(C, Y, C));
  assert.ok(Tc, 'drawn thin, not a whole cube');
  for (const a of [0, 2]) {
    assert.ok(near(Tc.s[a], 1 - FACE), `${'xyz'[a]}: from the outer face to the side (${Tc.s[a]})`);
    assert.ok(near(Tc.o[a], (FACE + 1) / 2 - 0.5), `${'xyz'[a]}: its middle (${Tc.o[a]})`);
  }
  assert.equal(Tc.s[1], 1, 'whole up the wall');
  assert.equal(Tc.o[1], 0);
  // its outer faces where the walls' are (the cells on along each wall)
  const A = thinCell(w, w.idx(C, Y, C + 2));
  assert.ok(near(A.o[0] - A.s[0] / 2, Tc.o[0] - Tc.s[0] / 2, 1e-6), 'the -x face in line with the wall along z\'s');
  const Bx = thinCell(w, w.idx(C + 2, Y, C));
  assert.ok(near(Bx.o[2] - Bx.s[2] / 2, Tc.o[2] - Tc.s[2] / 2, 1e-6), 'the -z face in line with the wall along x\'s');
});

test('a corner on the smooth surface, near and far (render/thinVoxels.js thinCode, render/mesher.js THIN_BOX)', () => {
  const w = corner();
  const i = w.idx(C, Y, C);
  const code = thinCode(w, i);
  assert.ok(code >= THIN_BOX && code < 65536, `a box code (${code})`);
  assert.equal(thinSpan(code), null);
  assert.ok(near(thinFace(code, 0, -1), 0.5 - FACE) && near(thinFace(code, 2, -1), 0.5 - FACE), 'its outer faces across x and z');
  assert.equal(thinFace(code, 0, 1), 0.5, 'to the side the other wall runs on');
  assert.equal(thinFace(code, 1, 1), -1, 'up the wall not thin');
  // the fine chunk: the outer -x face in line along the wall and at the corner, not at the cell's side
  const s = new WorldSurface(new THREE.Scene());
  s.setWorld(w);
  const sample = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= w.nx || y >= w.ny || z >= w.nz ? 0 : w.mat[w.idx(x, y, z)]);
  const m = meshChunk(sample, [2, 1, 2, 15, 10, 15], { sharpOf: () => 1, h: H, thinAt: (x, y, z) => s.thinAt(x, y, z) });
  const xs = [];
  for (let v = 0; v < m.pos.length / 3; v++) {
    const x = m.pos[v * 3] / H - 0.5, y = m.pos[v * 3 + 1] / H - 0.5, z = m.pos[v * 3 + 2] / H - 0.5;
    if (y > 3 && y < 7 && z > C + 0.1 && z < C + 0.9 && x < C) xs.push(x);
  }
  const face = C - (0.5 - FACE);
  assert.ok(xs.length && xs.every((x) => Math.abs(x - face) < 0.05), `the -x face at ${face} (${[...new Set(xs.map((x) => x.toFixed(3)))]})`);
  // far: the corner's coarse cell (the corner, the walls on from it) one box at their outer faces
  const X = C >> 1, Z = C >> 1;
  const far = s.coarseThinAt(X, Y >> 1, Z);
  const fb = thinBox(far);
  assert.ok(fb && fb.free === 1, `a coarse box (${far})`);
  assert.ok(near(fb.lo[0], FACE / 2) && fb.hi[0] === 1 && near(fb.lo[2], FACE / 2) && fb.hi[2] === 1, `its faces in the coarse cell (${fb.lo}, ${fb.hi})`);
  // the fold on its own: the corner (k 0), the wall along x (k 1), the wall along z (k 4), up both (k + 2)
  const codes = { 0: code, 2: code, 1: thinCode(w, w.idx(C + 1, Y, C)), 3: thinCode(w, w.idx(C + 1, Y, C)), 4: thinCode(w, w.idx(C, Y, C + 1)), 6: thinCode(w, w.idx(C, Y, C + 1)) };
  assert.equal(coarseThinCell((k) => k in codes, (k) => codes[k] ?? 0), far);
  // a coarse cell of spans only: folded as before (WP-STUDS3/4)
  const sp = thinCode(w, w.idx(C, Y, C + 2));
  const cc = coarseThinCell((k) => (k & 1) === 0, (k) => ((k & 1) === 0 ? sp : 0));
  assert.ok(cc >= THIN_SPAN && cc < THIN_BOX && thinSpan(cc).a === 0);
});

test('a T: the wall running through drawn out to the side the other joins it on (a span to the cell\'s side)', () => {
  const w = tee();
  const i = w.idx(C, Y, C);
  const sp = wallSpanOf(w.wallSpan?.[i] ?? 0);
  assert.ok(sp, 'kept (the line through the cell\'s middle misses the butting wall: its neighbour gives it)');
  assert.equal(sp.a, 0, 'across x');
  assert.ok(near(sp.lo, FACE) && sp.hi === 1, `from the through wall's outer face to the side the other joins (${sp.lo}, ${sp.hi})`);
  const Tc = thinCell(w, i);
  assert.ok(Tc && Tc.axis === 0 && near(Tc.s[0], 1 - FACE) && Tc.s[2] === 1, 'one slab, whole along the through wall');
  const code = thinCode(w, i);
  assert.ok(code >= THIN_SPAN && code < THIN_BOX && thinFace(code, 0, 1) === 0.5 && near(thinFace(code, 0, -1), 0.5 - FACE));
  // the through wall's other cells and the joining wall's: as before
  for (const z of [C - 2, C + 2]) {
    const s = wallSpanOf(w.wallSpan[w.idx(C, Y, z)]);
    assert.ok(s && s.a === 0 && near(s.lo, 0.2) && near(s.hi, 0.8), `the through wall at z ${z}`);
  }
  const j = wallSpanOf(w.wallSpan[w.idx(C + 2, Y, C)]);
  assert.ok(j && j.a === 2 && near(j.lo, 0.2) && near(j.hi, 0.8), 'the joining wall');
  assert.ok(isSheet(w, i), 'the rule unchanged: a sheet');
});

test('a corner turned a quarter with its building: the box turned (models/voxelizer.js wallSpanTurned)', () => {
  const w = studWalls([...alongZ(-T, 1.625), ...alongX(-T, 1.625)], 90);
  let boxes = 0;
  for (let i = 0; i < w.N; i++) {
    const b = wallBoxOf(w.wallSpan?.[i] ?? 0);
    if (!b) continue;
    boxes++;
    assert.equal(b.free, 1);
    // (turned onto -z, the wall along +x runs on to -z: its range from the low side)
    const ranges = [0, 2].map((a) => [b.lo[a], b.hi[a]]);
    assert.ok(ranges.every(([lo, hi]) => (lo === 0 && near(hi, 1 - FACE)) || (hi === 1 && near(lo, FACE))), `its ranges (${ranges})`);
  }
  assert.ok(boxes >= 6, `the corner's column kept as boxes (${boxes})`);
});

/** A lump of stud wall (a column of three two-skin cells) lifted and put back turned about up by deg. */
function liftedLump(code, deg) {
  const w = new World({ size: [4, 3, 4], h: H });
  const cells = [4, 5, 6].map((y) => w.idx(C, y, C));
  for (const i of cells) w.setVoxel(i, MAT.plaster, { density: (2 * SKIN) / H, wallSpan: code });
  const p = [(C + 0.5) * H, 5.5 * H, (C + 0.5) * H];
  const B = makeMovingBody(w, cells, null, { pose: { p, R: [1, 0, 0, 0, 1, 0, 0, 0, 1] } });
  // (physics/simPhysics.js knockChunk's way: its cells cleared, held off the grid while it flies, put back)
  for (const i of cells) w.clearVoxel(i);
  B.nCells = 0;
  B.copies.fill(0);
  B.at.fill(-1);
  B.cells.clear();
  for (const i of cells) assert.equal(w.wallSpan[i], 0, 'cleared with its voxels');
  const R = rotationMatrix(deg);
  const r = restamp(w, B, { p, R });
  assert.equal(r.placed, 3);
  for (const i of cells) assert.equal(w.mat[i], MAT.plaster, 'put back in its column');
  return { w, cells, R };
}

test('a lifted lump keeps its span, turned with it a quarter (sim/movingBody.js restamp)', () => {
  const code = wallSpanCode(0, 0.1, 0.5);
  // unturned: the same
  const u = liftedLump(code, 0);
  for (const i of u.cells) assert.equal(u.w.wallSpan[i], code, 'unturned: its span kept');
  const { w, cells, R } = liftedLump(code, 90);
  for (const i of cells) {
    const sp = wallSpanOf(w.wallSpan[i]);
    assert.ok(sp && sp.a === 2, 'across z now');
    assert.ok(near(sp.lo, 0.5) && near(sp.hi, 0.9), `its faces swapped (${sp.lo}, ${sp.hi})`);
    assert.equal(w.wallSpan[i], wallSpanTurned(code, R));
  }
  const Tc = thinCell(w, cells[1]);
  assert.ok(Tc && Tc.axis === 2 && near(Tc.s[2], 0.4), 'drawn across z at its thickness');
  // a corner's box turned with it too
  const bc = wallShapeCode([FACE, 0, FACE], [1, 1, 1]);
  const L = liftedLump(bc, 90);
  const b = wallBoxOf(L.w.wallSpan[L.cells[0]]);
  assert.ok(b && b.free === 1 && near(b.lo[0], FACE) && b.hi[0] === 1 && b.lo[2] === 0 && near(b.hi[2], 1 - FACE), `the box turned (${b?.lo}, ${b?.hi})`);
});

// (WP-STUDS6: turned off the quarter turns, a lump's cells keep their build frame's code with its turn, drawn turned
// with it: test/studs6.test.js. Before it they kept none and were drawn as their fill.)
test('a lifted lump turned 30°: not turned onto the world\'s axes, its build frame\'s code kept with its turn (WP-STUDS6)', () => {
  const code = wallSpanCode(0, 0.2, 0.8);
  const { w, cells } = liftedLump(code, 30);
  for (const i of cells) {
    assert.equal(w.wallSpan[i], code, 'its build frame\'s span');
    assert.ok(w.wallTurn?.[i] > 0, 'with its turn');
    assert.ok(Math.abs(w.dens[i] - (2 * SKIN) / H) < 1e-6, 'its fill unchanged');
  }
  const bc = wallShapeCode([FACE, 0, FACE], [1, 1, 1]);
  const L = liftedLump(bc, 30);
  for (const i of L.cells) assert.equal(L.w.wallSpan[i], bc, 'a box the same');
});

test('a single wall, a single skin and a stud\'s voxel as before (test/studs2-4\'s expectations)', () => {
  // one straight wall at 25 cm: spans only, no box
  const w = studWalls(alongZ(-0.875, 0.875));
  let n = 0;
  for (let i = 0; i < w.N; i++) {
    if (w.mat[i] !== MAT.plaster) continue;
    n++;
    assert.equal(wallBoxOf(w.wallSpan?.[i] ?? 0), null, 'no box on a straight wall');
    const sp = wallSpanOf(w.wallSpan?.[i] ?? 0);
    assert.ok(sp && sp.a === 0 && near(sp.lo, 0.2) && near(sp.hi, 0.8), 'its span as WP-STUDS4 kept it');
  }
  assert.ok(n > 20);
  // a world without stud walls: no array
  const w2 = new World({ size: [2, 2, 2], h: H });
  w2.setVoxel(w2.idx(3, 3, 3), MAT.brick);
  assert.equal(w2.wallSpan, null);
  // a lump with no span carries none
  const i = w2.idx(3, 3, 3);
  const B = makeMovingBody(w2, [i], null, { pose: { p: [0.875, 0.875, 0.875], R: [1, 0, 0, 0, 1, 0, 0, 0, 1] } });
  assert.equal(B.s.wallSpan, undefined);
  restamp(w2, B, { p: [0.875, 0.875, 1.125], R: [1, 0, 0, 0, 1, 0, 0, 0, 1] });
  assert.equal(w2.wallSpan, null, 'and its world gets none');
});
