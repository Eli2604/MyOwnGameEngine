// FEAT-363 WP-STUDS6: four stud walls meeting in one cell (a cross on the 25 cm grid) drawn as both walls' arms, not
// as a whole cube (models/meshVoxels.js wallSpans → world.wallSpan's cross code, sim/failure.js wallCrossCode /
// wallCrossOf / wallBoxesOf; render/thinVoxels.js thinCell's two boxes, thinTwo, thinCode; render/mesher.js
// THIN_CROSS, thinFace, coarseThinCell; render/voxels.js a second instance), and a lifted lump of a two-skin wall put
// back turned off the quarter turns drawn turned with it, not as its fill (sim/movingBody.js restamp → world.wallTurn,
// world.wallTurns; render/thinVoxels.js out.R, turned codes for the smooth surface). The rule unchanged; single walls,
// single skins, corners and T-joins as before (test/studs2-5).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { World } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import {
  FAILURE, isSheet, wallSpanCode, wallSpanOf, wallBoxOf, wallShapeCode, wallSpanTurned, wallCrossCode, wallCrossOf,
  wallBoxesOf, wallTurnOf, WALL_CROSS, WALL_CROSS_STEPS,
} from '../src/sim/failure.js';
import { makeMovingBody, restamp } from '../src/sim/movingBody.js';
import { placeObject } from '../src/models/voxelizer.js';
import { MODELS } from '../src/models/index.js';
import { meshParts } from '../src/models/meshVoxels.js';
import { rotationMatrix } from '../src/models/composite.js';
import { thinCell, thinCode, thinTwo } from '../src/render/thinVoxels.js';
import { thinFace, thinSpan, thinBox, thinCross, coarseThinCell, THIN_CROSS, THIN_BOX } from '../src/render/mesher.js';
import { WorldSurface } from '../src/render/worldSurface.js';
import { VoxelRenderer } from '../src/render/voxels.js';

const SKIN = FAILURE.studWall.skin;
const H = 0.25;
const T = 0.075; // (a 15 cm partition's outer faces either side of its middle)
const C = 8, Y = 4;
const S16 = 1 / WALL_CROSS_STEPS;
// (an outer face 0.2 of the cell in, as a cross keeps it: in 16ths, rounded outward)
const LO16 = Math.floor(0.2 * WALL_CROSS_STEPS + 1e-6) / WALL_CROSS_STEPS;
const HI16 = Math.ceil(0.8 * WALL_CROSS_STEPS - 1e-6) / WALL_CROSS_STEPS;
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;

/** A box's 12 triangles, as a region of a mesh (as test/studs5.test.js). */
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
const alongZ = (z0, z1) => [[[-T, 0, z0], [-T + SKIN, 2, z1]], [[T - SKIN, 0, z0], [T, 2, z1]]];
const alongX = (x0, x1) => [[[x0, 0, -T], [x1, 2, -T + SKIN]], [[x0, 0, T - SKIN], [x1, 2, T]]];

/** Stud partitions placed with the model's origin on cell (8, 0, 8)'s middle of a 4 × 3 × 4 m world at 25 cm (as studs5). */
function studWalls(boxes, rotation = 0) {
  const { prims } = meshParts(boxMesh(boxes), [{ material: 'plaster', regions: [0], studs: true }], H);
  MODELS.__studs6 = { label: 'studs6', params: {}, build: () => ({ prims }) };
  const w = new World({ size: [4, 3, 4], h: H });
  placeObject(w, { type: '__studs6', params: {}, x: 2, z: 2, y: 0, rotation }, 0);
  return w;
}
// a cross: one wall straight through along z, two butting up to its outer faces and running on along -x and +x
const cross = () => studWalls([...alongZ(-0.875, 0.875), ...alongX(-0.875, -T), ...alongX(T, 0.875)]);

/** A lump of stud wall (a column of three cells with code) lifted and put back turned about up by deg (as studs5). */
function liftedLump(code, deg, w = new World({ size: [4, 3, 4], h: H })) {
  const cells = [4, 5, 6].map((y) => w.idx(C, y, C));
  for (const i of cells) w.setVoxel(i, MAT.plaster, { density: (2 * SKIN) / H, wallSpan: code });
  const p = [(C + 0.5) * H, 5.5 * H, (C + 0.5) * H];
  const B = makeMovingBody(w, cells, null, { pose: { p, R: [1, 0, 0, 0, 1, 0, 0, 0, 1] } });
  for (const i of cells) w.clearVoxel(i);
  B.nCells = 0;
  B.copies.fill(0);
  B.at.fill(-1);
  B.cells.clear();
  const R = rotationMatrix(deg);
  const r = restamp(w, B, { p, R });
  assert.equal(r.placed, 3);
  return { w, cells, R };
}
/** A turned piece's local middle (shares of its build cell from the cell's middle): Rᵀ · o. */
const localOf = (Tc, o = Tc.o) => [0, 1, 2].map((a) => Tc.R[a] * o[0] + Tc.R[3 + a] * o[1] + Tc.R[6 + a] * o[2]);

test('a cross code: its arms round trip in 16ths, past the boxes\' codes, turned a quarter (sim/failure.js)', () => {
  assert.equal(WALL_CROSS, THIN_CROSS, 'the render side reads the same layout');
  const c = wallCrossCode(1, [0.2, 0, 0.3], [0.8, 1, 0.7]);
  assert.ok(c >= WALL_CROSS && c < 65536, `a cross code in the world's Uint16 (${c})`);
  assert.equal(wallBoxOf(c), null, 'not a box');
  assert.equal(wallSpanOf(c), null, 'not a span');
  const X = wallCrossOf(c);
  assert.equal(X.free, 1);
  assert.ok(near(X.lo[0], LO16) && near(X.hi[0], HI16), `across x (${X.lo[0]}, ${X.hi[0]})`);
  assert.ok(X.lo[2] <= 0.3 && X.lo[2] > 0.3 - S16 && X.hi[2] >= 0.7 && X.hi[2] < 0.7 + S16, 'across z, rounded outward');
  assert.ok(X.lo[1] === 0 && X.hi[1] === 1, 'whole up');
  // its two arms
  const [A, B] = wallBoxesOf(c);
  assert.deepEqual([A.lo[2], A.hi[2], A.lo[1], A.hi[1]], [0, 1, 0, 1], 'the arm thin across x: whole along z and up');
  assert.ok(near(A.lo[0], X.lo[0]) && near(A.hi[0], X.hi[0]));
  assert.deepEqual([B.lo[0], B.hi[0]], [0, 1], 'the arm thin across z: whole along x');
  assert.equal(wallBoxesOf(wallSpanCode(0, 0.2, 0.8)).length, 1, 'a span one box');
  // a range reaching a side is no cross
  assert.equal(wallCrossCode(1, [0, 0, 0.3], [0.6, 1, 0.7]), 0);
  assert.equal(wallCrossCode(1, [0.2, 0, 0.3], [0.97, 1, 0.7]), 0);
  // the largest code fits
  assert.ok(wallCrossCode(2, [14 / 16, 14 / 16, 0], [15 / 16, 15 / 16, 1]) < 65536);
  // a quarter turn about up: x onto -z (flipped), z onto x
  const off = wallCrossCode(1, [0.125, 0, 0.5], [0.375, 1, 0.875]);
  const t = wallCrossOf(wallSpanTurned(off, rotationMatrix(90)));
  assert.ok(t && t.free === 1, 'still whole up');
  assert.ok(near(t.lo[0], 0.5) && near(t.hi[0], 0.875), `x the old z (${t.lo[0]}, ${t.hi[0]})`);
  assert.ok(near(t.lo[2], 0.625) && near(t.hi[2], 0.875), `z the old x flipped (${t.lo[2]}, ${t.hi[2]})`);
  assert.equal(wallSpanTurned(off, rotationMatrix(0)), off);
  // turned onto its side (about z): free onto x
  const side = wallCrossOf(wallSpanTurned(off, rotationMatrix(0, 0, 90)));
  assert.ok(side && side.free === 0, `on its side, whole along x (${side?.free})`);
  // the render side's decoder agrees
  const r = thinCross(c);
  assert.deepEqual(r.lo, X.lo);
  assert.deepEqual(r.hi, X.hi);
});

test('a cross: the cell four stud walls meet in keeps both walls\' arms (models/meshVoxels.js → world.wallSpan)', () => {
  const w = cross();
  const i = w.idx(C, Y, C);
  assert.equal(w.mat[i], MAT.plaster, 'the cross laid');
  assert.ok(isSheet(w, i), 'a sheet of the rule still');
  const X = wallCrossOf(w.wallSpan?.[i] ?? 0);
  assert.ok(X, `a cross kept (${w.wallSpan?.[i]})`);
  assert.equal(X.free, 1);
  assert.ok(near(X.lo[0], LO16) && near(X.hi[0], HI16), `across x the wall along z's outer faces (${X.lo[0]}, ${X.hi[0]})`);
  assert.ok(near(X.lo[2], LO16) && near(X.hi[2], HI16), `across z the walls along x's (${X.lo[2]}, ${X.hi[2]})`);
  // the walls on from it: spans as before (WP-STUDS4)
  for (const [x, z, a] of [[C - 2, C, 2], [C + 2, C, 2], [C, C - 2, 0], [C, C + 2, 0], [C + 1, C, 2], [C, C + 1, 0]]) {
    const sp = wallSpanOf(w.wallSpan[w.idx(x, Y, z)]);
    assert.ok(sp && sp.a === a, `the wall at (${x}, ${z}): a span across ${'xyz'[a]}`);
  }
  // the nooks round it empty
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) assert.equal(w.mat[w.idx(C + dx, Y, C + dz)], 0);
});

test('a cross drawn by the instanced voxels: two boxes, both walls\' arms (render/thinVoxels.js thinCell, render/voxels.js)', () => {
  const w = cross();
  const i = w.idx(C, Y, C);
  const Tc = thinCell(w, i);
  assert.ok(Tc && Tc.two, 'drawn as two boxes, not a whole cube');
  assert.equal(Tc.R, null, 'not turned');
  assert.ok(near(Tc.s[0], HI16 - LO16) && Tc.s[1] === 1 && Tc.s[2] === 1, `the arm thin across x (${Tc.s})`);
  assert.ok(Tc.s2[0] === 1 && Tc.s2[1] === 1 && near(Tc.s2[2], HI16 - LO16), `the arm thin across z (${Tc.s2})`);
  assert.ok(near(Tc.o[0], (LO16 + HI16) / 2 - 0.5) && near(Tc.o2[2], (LO16 + HI16) / 2 - 0.5), 'their middles');
  assert.equal(Tc.torn, false);
  assert.ok(thinTwo(w, i), 'a second instance');
  assert.equal(thinTwo(w, w.idx(C, Y, C + 2)), false, 'the walls on from it one box each');
  // the arms' faces in line with the walls' on from it (within a 32nd: the cross in 16ths)
  const A = thinCell(w, w.idx(C, Y, C + 2));
  assert.ok(near(A.o[0] - A.s[0] / 2, Tc.o[0] - Tc.s[0] / 2, 1 / 32 + 1e-6), 'the -x face in line with the wall along z\'s');
  // the instanced voxels: the cross's two instances side by side, each its box
  const vr = new VoxelRenderer(new THREE.Scene());
  vr.setWorld(w);
  vr.rebuild();
  const ks = [];
  for (let k = 0; k < vr.count; k++) if (vr.visible[k] === i) ks.push(k);
  assert.equal(ks.length, 2, 'two instances for the cross');
  assert.equal(ks[1], ks[0] + 1, 'next to each other');
  const m = new THREE.Matrix4(), sc = new THREE.Vector3(), q = new THREE.Quaternion(), p = new THREE.Vector3();
  m.fromArray(vr.mesh.instanceMatrix.array, ks[0] * 16).decompose(p, q, sc);
  assert.ok(near(sc.x, H * Tc.s[0], 1e-5) && near(sc.z, H, 1e-5), `the first the arm thin across x (${sc.toArray()})`);
  m.fromArray(vr.mesh.instanceMatrix.array, ks[1] * 16).decompose(p, q, sc);
  assert.ok(near(sc.x, H, 1e-5) && near(sc.z, H * Tc.s2[2], 1e-5), `the second the arm thin across z (${sc.toArray()})`);
  assert.equal(vr.voxelOfInstance(ks[1]), i, 'either picks the cross');
});

test('a cross on the smooth surface, near and far (render/thinVoxels.js thinCode, render/mesher.js THIN_CROSS)', () => {
  const w = cross();
  const i = w.idx(C, Y, C);
  const code = thinCode(w, i);
  assert.ok(code >= THIN_CROSS && code < 65536, `a cross code (${code})`);
  assert.equal(code, THIN_CROSS + (w.wallSpan[i] - WALL_CROSS), 'the world\'s, the same layout');
  assert.equal(thinSpan(code), null);
  assert.equal(thinBox(code), null);
  // the lines from its middle run in the arms: no face either way across (the walls run on), none up
  for (const b of [0, 1, 2]) for (const d of [-1, 1]) assert.equal(thinFace(code, b, d), -1, `${'xyz'[b]} ${d}`);
  // a cross off the middle: the line misses the arm along it, the other arm's face
  const off = THIN_CROSS + (wallCrossCode(1, [0.1, 0, 0.6], [0.4, 1, 0.9]) - WALL_CROSS);
  assert.equal(thinFace(off, 2, 1), Math.max(0, thinCross(off).hi[2] - 0.5), 'along z: the arm along x\'s face');
  assert.equal(thinFace(off, 0, 1), 0, 'along x: the arm along z ends short of the middle, as far in as the middle');
  // far: its coarse cell (the cross, the walls on from it along x and z, the nook) one cross in the coarse cell
  const s = new WorldSurface(new THREE.Scene());
  s.setWorld(w);
  const far = s.coarseThinAt(C >> 1, Y >> 1, C >> 1);
  const X = thinCross(far);
  assert.ok(X && X.free === 1, `a coarse cross (${far})`);
  for (const b of [0, 2]) {
    assert.ok(X.lo[b] <= LO16 / 2 && X.lo[b] > LO16 / 2 - S16, `${'xyz'[b]}: from the outer face (${X.lo[b]})`);
    assert.ok(X.hi[b] >= HI16 / 2 && X.hi[b] < HI16 / 2 + S16, `${'xyz'[b]}: to the other (${X.hi[b]})`);
  }
  // the fold on its own: the cross (k 0, 2), the wall along x (k 1, 3), the wall along z (k 4, 6)
  const sx = thinCode(w, w.idx(C + 1, Y, C)), sz = thinCode(w, w.idx(C, Y, C + 1));
  const codes = { 0: code, 2: code, 1: sx, 3: sx, 4: sz, 6: sz };
  assert.equal(coarseThinCell((k) => k in codes, (k) => codes[k] ?? 0), far);
  // a cross with a whole cube among them: a whole cube, as before
  assert.equal(coarseThinCell((k) => k < 2, (k) => (k === 0 ? code : 0)), 0);
});

test('a lifted lump turned 30°: its span kept in its build frame with the turn, drawn turned with it (sim/movingBody.js, render/thinVoxels.js)', () => {
  const code = wallSpanCode(0, 0.2, 0.8);
  const { w, cells, R } = liftedLump(code, 30);
  const sp = wallSpanOf(code);
  for (const i of cells) {
    assert.equal(w.mat[i], MAT.plaster, 'put back in its column');
    assert.equal(w.wallSpan[i], code, 'its build frame\'s span kept');
    assert.ok(w.wallTurn?.[i] > 0, 'with its turn');
    assert.ok(wallTurnOf(w, i), 'the turn there');
    assert.ok(Math.abs(w.dens[i] - (2 * SKIN) / H) < 1e-6, 'its fill unchanged: the rule as before');
    assert.ok(isSheet(w, i));
  }
  const Tc = thinCell(w, cells[1]);
  assert.ok(Tc && Tc.R, 'drawn turned');
  for (let k = 0; k < 9; k++) assert.ok(near(Tc.R[k], R[k], 1e-9), `its turn the lump's (${Tc.R})`);
  assert.ok(near(Tc.s[0], sp.hi - sp.lo), `across the wall its span (${Tc.s[0]})`);
  const c30 = Math.cos(Math.PI / 6), s30 = Math.sin(Math.PI / 6);
  assert.ok(near(Tc.s[2], c30 + s30, 1e-6), `along it the cell's shadow (${Tc.s[2]})`);
  assert.ok(near(Tc.s[1], 1, 1e-6), 'up whole');
  const m = localOf(Tc);
  assert.ok(near(m[0], (sp.lo + sp.hi) / 2 - 0.5, 1e-6), `its middle across where the span's is (${m[0]})`);
  assert.equal(Tc.two, false);
  assert.equal(Tc.torn, false);
  // the smooth surface: across x (the world axis nearest), the turned slab's faces on the line through the middle
  const tc = thinCode(w, cells[1]);
  const ts = thinSpan(tc);
  assert.ok(ts && ts.a === 0, `a span across x (${tc})`);
  const want = (0.5 - sp.lo) / c30;
  assert.ok(Math.abs(0.5 - ts.lo - want) <= 1 / 32 + 1e-6 && Math.abs(ts.hi - 0.5 - want) <= 1 / 32 + 1e-6, `its faces (${ts.lo}, ${ts.hi}; ${want})`);
});

test('a corner\'s box and a cross turned 30° with a lump: turned with it (render/thinVoxels.js)', () => {
  const F = Math.floor(0.2 * 32 + 1e-6) / 32;
  const bc = wallShapeCode([F, 0, F], [1, 1, 1]);
  const L = liftedLump(bc, 30);
  const Tb = thinCell(L.w, L.cells[1]);
  assert.ok(Tb && Tb.R && !Tb.two, 'one box, turned');
  const m = localOf(Tb);
  for (const a of [0, 2]) assert.ok(near(m[a] - Tb.s[a] / 2 + 0.5, F, 1e-6), `${'xyz'[a]}: its outer face where the corner's is (${m[a] - Tb.s[a] / 2 + 0.5})`);
  const tb = thinBox(thinCode(L.w, L.cells[1]));
  assert.ok(tb && tb.free === 1, 'the smooth surface: a box');
  // a cross
  const cc = wallCrossCode(1, [0.25, 0, 0.25], [0.75, 1, 0.75]);
  const K = liftedLump(cc, 30);
  const Tx = thinCell(K.w, K.cells[1]);
  assert.ok(Tx && Tx.R && Tx.two, 'two boxes, turned');
  assert.ok(near(Tx.s[0], 0.5) && near(Tx.s2[2], 0.5), `each arm its thickness (${Tx.s[0]}, ${Tx.s2[2]})`);
  assert.ok(thinTwo(K.w, K.cells[1]));
  const kc = thinCode(K.w, K.cells[1]);
  assert.ok(kc === 0 || thinCross(kc)?.free === 1, `the smooth surface: a cross, or a whole cube where its arms reach a side (${kc})`);
});

test('a lump turned a quarter as before; a turned cell lifted again carries none; the walls on unchanged', () => {
  // a quarter turn: the turned code, no turn kept (WP-STUDS5)
  const code = wallSpanCode(0, 0.1, 0.5);
  const q = liftedLump(code, 90);
  for (const i of q.cells) {
    assert.equal(q.w.wallSpan[i], wallSpanTurned(code, q.R));
    assert.ok(!q.w.wallTurn?.[i], 'no turn');
  }
  // a cross a quarter turn: turned
  const cc = wallCrossCode(1, [0.125, 0, 0.5], [0.375, 1, 0.875]);
  const qc = liftedLump(cc, 90);
  assert.equal(qc.w.wallSpan[qc.cells[0]], wallSpanTurned(cc, qc.R));
  // put back turned 30°, then lifted again: its code is the first lump's frame's: not carried
  const { w, cells } = liftedLump(code, 30);
  const B = makeMovingBody(w, cells, null, { pose: { p: [(C + 0.5) * H, 5.5 * H, (C + 0.5) * H], R: [1, 0, 0, 0, 1, 0, 0, 0, 1] } });
  assert.equal(B.s.wallSpan, undefined, 'none carried');
  // cleared with its voxel; moved with it
  const j = cells[0];
  w.clearVoxel(j);
  assert.equal(w.wallTurn[j], 0);
  const k = cells[2], up = w.idx(C, 7, C);
  const t = w.wallTurn[k];
  w.moveVoxel(k, up);
  assert.equal(w.wallTurn[up], t, 'moved with it');
  assert.equal(w.wallTurn[k], 0);
  // a straight wall, a corner and a T: no cross codes
  const straight = studWalls(alongZ(-0.875, 0.875));
  for (let i = 0; i < straight.N; i++) assert.ok(!((straight.wallSpan?.[i] ?? 0) >= WALL_CROSS), 'no cross on a straight wall');
  const corner = studWalls([...alongZ(-T, 1.625), ...alongX(-T, 1.625)]);
  assert.ok(wallBoxOf(corner.wallSpan?.[corner.idx(C, Y, C)] ?? 0), 'a corner still a box (WP-STUDS5)');
  // a world without stud walls: no arrays
  const w2 = new World({ size: [2, 2, 2], h: H });
  w2.setVoxel(w2.idx(3, 3, 3), MAT.brick);
  assert.equal(w2.wallSpan, null);
  assert.equal(w2.wallTurn, null);
});
