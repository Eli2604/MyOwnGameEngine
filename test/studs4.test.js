// FEAT-363 WP-STUDS4: a stud wall with both skins in one cell (every stud wall at 25 cm, the city's) drawn at the
// wall's whole thickness, from one skin's outer face to the other's, the gap hidden (not one 25 mm slab in the middle
// of the cell): world.wallSpan (models/meshVoxels.js claimGrid, sim/failure.js wallSpanCode), read by
// render/thinVoxels.js thinCell (the instanced voxels) and thinCode (the smooth surface's span code, the far chunks'
// coarseThinCell too). A single skin drawn as before; the rule meets both skins as the cell's fill, unchanged.
// A stud's own voxel standing alone in the gap thin along the wall (render/thinVoxels.js thinCell's tie).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { World } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { FAILURE, isSheet, wallSpanCode, wallSpanOf, wallSpanTurned, WALL_SPAN_STEPS } from '../src/sim/failure.js';
import { placeObject } from '../src/models/voxelizer.js';
import { MODELS } from '../src/models/index.js';
import { meshParts } from '../src/models/meshVoxels.js';
import { rotationMatrix } from '../src/models/composite.js';
import { thinCell, thinCode } from '../src/render/thinVoxels.js';
import { meshChunk, thinFace, thinSpan, coarseThinCell, THIN_SPAN, THIN_STEPS } from '../src/render/mesher.js';
import { WorldSurface } from '../src/render/worldSurface.js';

const SKIN = FAILURE.studWall.skin;

/** A box's 12 triangles, as a region of a mesh (as test/buildingFiles.test.js). */
function boxMesh(boxes) {
  const pos = [], regions = [];
  for (const set of boxes) {
    const idx = [];
    for (const [min, max] of set) {
      const P = [];
      for (const z of [min[2], max[2]]) for (const y of [min[1], max[1]]) for (const x of [min[0], max[0]]) P.push([x, y, z]);
      for (const [a, b, c, d] of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]])
        for (const k of [a, b, c, a, c, d]) (idx.push(pos.length / 3), pos.push(...P[k]));
    }
    regions.push({ index: Uint32Array.from(idx) });
  }
  return { pos: Float32Array.from(pos), regions };
}

/**
 * A 15 cm stud partition across x (its file's frame), two 12.5 mm plasterboard skins, its outer faces at x ±0.075 m:
 * 1.75 m long (its ends between voxel middles), the model's origin on a voxel's middle (models/voxelizer.js placeObject), so at h 0.25 both skins fall in the cell
 * round x = 0 (its outer faces at 0.2 and 0.8 of the cell), at h 0.1 in cells side by side.
 */
function studPartition(h, rotation = 0) {
  const M = boxMesh([
    [
      [[-0.075, 0, -0.875], [-0.075 + SKIN, 2, 0.875]],
      [[0.075 - SKIN, 0, -0.875], [0.075, 2, 0.875]],
    ],
  ]);
  const { prims } = meshParts(M, [{ material: 'plaster', regions: [0], studs: true }], h);
  MODELS.__studs4 = { label: 'studs4', params: {}, build: () => ({ prims }) };
  const w = new World({ size: [4, 3, 4], h });
  placeObject(w, { type: '__studs4', params: {}, x: 2, z: 2, y: 0, rotation }, 0);
  return w;
}
const plasterCells = (w) => {
  const out = [];
  for (let i = 0; i < w.mat.length; i++) if (w.mat[i] === MAT.plaster) out.push(i);
  return out;
};

test('the wall span\'s code: its axis and faces round trip, turned with its model (sim/failure.js)', () => {
  const c = wallSpanCode(0, 0.2, 0.8);
  const sp = wallSpanOf(c);
  assert.equal(sp.a, 0);
  assert.equal(sp.lo, Math.floor(0.2 * WALL_SPAN_STEPS) / WALL_SPAN_STEPS);
  assert.equal(sp.hi, Math.ceil(0.8 * WALL_SPAN_STEPS) / WALL_SPAN_STEPS);
  assert.equal(wallSpanOf(0), null);
  assert.ok(c < 65536, 'fits the world\'s Uint16Array');
  // a quarter turn about up: across z, its faces swapped (it turns onto -z)
  const t = wallSpanOf(wallSpanTurned(wallSpanCode(0, 0.1, 0.5), rotationMatrix(90)));
  assert.equal(t.a, 2);
  assert.ok(Math.abs(t.lo - (1 - 0.5)) < 1 / WALL_SPAN_STEPS + 1e-9 && Math.abs(t.hi - (1 - 0.1)) < 1 / WALL_SPAN_STEPS + 1e-9, `faces swapped (${t.lo}, ${t.hi})`);
  assert.equal(wallSpanTurned(c, rotationMatrix(0)), c, 'unturned: the same');
  assert.equal(wallSpanTurned(c, rotationMatrix(45)), 0, 'not a quarter turn: none (drawn as its fill)');
});

test('a 25 cm grid: both skins in one cell keep the wall\'s whole thickness (models/meshVoxels.js claimGrid → world.wallSpan)', () => {
  const h = 0.25, w = studPartition(h);
  const cells = plasterCells(w);
  assert.ok(cells.length > 20, `the wall laid (${cells.length})`);
  const cx = Math.floor(2 / h);
  for (const i of cells) {
    assert.equal(i % w.nx, cx, 'one cell thick');
    // the rule unchanged: the cell's fill both skins, a sheet
    assert.ok(Math.abs(w.dens[i] - (2 * SKIN) / h) < 0.01, `its fill both skins (${w.dens[i]})`);
    assert.ok(isSheet(w, i), 'a sheet of the rule still');
    const sp = wallSpanOf(w.wallSpan?.[i] ?? 0);
    assert.ok(sp, 'its span kept');
    assert.equal(sp.a, 0, 'across x');
    assert.ok(Math.abs(sp.lo - 0.2) <= 1 / WALL_SPAN_STEPS && Math.abs(sp.hi - 0.8) <= 1 / WALL_SPAN_STEPS, `its outer faces (${sp.lo}, ${sp.hi})`);
  }
});

test('the instanced voxels draw it from outer face to outer face (render/thinVoxels.js thinCell → render/voxels.js)', () => {
  const h = 0.25, w = studPartition(h);
  const i = plasterCells(w).find((j) => {
    const x = j % w.nx, r = (j - x) / w.nx, y = r % w.ny;
    return y === 4;
  });
  const T = thinCell(w, i);
  assert.ok(T, 'drawn thin');
  assert.equal(T.axis, 0);
  assert.ok(Math.abs(T.s[0] * h - 0.15) < h / WALL_SPAN_STEPS * 2 + 1e-9, `the wall's 15 cm, not 25 mm (${(T.s[0] * h).toFixed(4)} m)`);
  assert.ok(Math.abs(T.o[0]) < 1e-9, 'centred where the wall is');
  assert.equal(T.s[1], 1);
  assert.equal(T.s[2], 1);
});

test('the smooth surface draws it at the wall\'s thickness, near and far (render/thinVoxels.js thinCode, render/mesher.js)', () => {
  const h = 0.25, w = studPartition(h);
  const i = plasterCells(w)[10];
  const code = thinCode(w, i);
  assert.ok(code >= THIN_SPAN, `a span code (${code})`);
  const sp = thinSpan(code);
  assert.equal(sp.a, 0);
  assert.ok(Math.abs(sp.lo - 0.2) <= 1 / 32 && Math.abs(sp.hi - 0.8) <= 1 / 32, `its faces (${sp.lo}, ${sp.hi})`);
  assert.ok(Math.abs(thinFace(code, 0, 1) - (sp.hi - 0.5)) < 1e-9 && Math.abs(thinFace(code, 0, -1) - (0.5 - sp.lo)) < 1e-9);
  assert.equal(thinFace(code, 2, 1), -1, 'along the wall not thin');
  // a fine chunk: a one-cell wall meshed with its span, its faces at x 8 ± 0.3, not 7.5 / 8.5 nor 8 ± 0.05
  const sample = (x, y, z) => (x === 8 && y >= 2 && y <= 12 && z >= 2 && z <= 12 ? MAT.plaster : 0);
  const box = [0, 0, 0, 16, 16, 16];
  const xs = (m, step = 1) => {
    const out = [];
    for (let v = 0; v < m.pos.length / 3; v++) {
      const y = m.pos[v * 3 + 1] / (h * step) - 0.5, z = m.pos[v * 3 + 2] / (h * step) - 0.5;
      if (y > 4 && y < 10 && z > 4 && z < 10) out.push(m.pos[v * 3] / (h * step) - 0.5);
    }
    return out;
  };
  const b = xs(meshChunk(sample, box, { sharpOf: () => 1, h, thinAt: (x, y, z) => (sample(x, y, z) ? code : 0) }));
  const half = sp.hi - 0.5;
  assert.ok(b.length && b.every((x) => Math.abs(Math.abs(x - 8) - half) < 0.05), `the wall's faces (${[...new Set(b.map((x) => x.toFixed(3)))]})`);
  // far: its 2³ fine samples (the wall in the coarse cell's low half along x) one span, from its faces to the middle
  const cc = coarseThinCell((k) => (k & 1) === 0, (k) => ((k & 1) === 0 ? code : 0));
  const cs = thinSpan(cc);
  assert.ok(cc >= THIN_SPAN && cs.a === 0, 'a span code across x');
  assert.ok(Math.abs(cs.lo - sp.lo / 2) <= 1 / 32 && Math.abs(cs.hi - sp.hi / 2) <= 1 / 32, `the wall's faces in the coarse cell (${cs.lo}, ${cs.hi})`);
});

test('the world surface reads it, near and far (render/worldSurface.js thinAt, coarseThinAt; 16-bit samples)', () => {
  const h = 0.25, w = studPartition(h);
  const s = new WorldSurface(new THREE.Scene());
  s.setWorld(w);
  const i = plasterCells(w)[10];
  const x = i % w.nx, r = (i - x) / w.nx, y = r % w.ny, z = (r - y) / w.ny;
  assert.ok(s.thinAt(x, y, z) >= THIN_SPAN, 'a fine sample: the span code');
  const far = s.coarseThinAt(x >> 1, y >> 1, z >> 1);
  assert.ok(far >= THIN_SPAN && thinSpan(far).a === 0, 'a coarse sample: a span across x');
  const fs = thinSpan(far);
  assert.ok(fs.hi - fs.lo < 0.5, `thinner than half a coarse cell (${fs.lo}, ${fs.hi})`);
});

test('a 10 cm grid: skins in cells side by side, no span, drawn as before', () => {
  const h = 0.1, w = studPartition(h);
  const cells = plasterCells(w);
  assert.ok(cells.length > 20);
  for (const i of cells) assert.ok(!(w.wallSpan?.[i] > 0), 'no span on a single skin');
  const i = cells[5];
  const T = thinCell(w, i);
  assert.ok(T && T.axis === 0 && Math.abs(T.s[0] - SKIN / h) < 0.02, 'a 12.5 mm slab across x');
  const code = thinCode(w, i);
  assert.ok(code > 0 && code < THIN_SPAN, 'the byte code as before');
  const t = Math.round(T.s[0] * THIN_STEPS) / THIN_STEPS;
  assert.ok(Math.abs(thinSpan(code).hi - thinSpan(code).lo - t) < 1e-9);
});

test('turned a quarter: across z, the same thickness (models/voxelizer.js wallSpanTurned)', () => {
  const h = 0.25, w = studPartition(h, 90);
  const cells = plasterCells(w);
  assert.ok(cells.length > 20);
  for (const i of cells) {
    const sp = wallSpanOf(w.wallSpan?.[i] ?? 0);
    assert.ok(sp && sp.a === 2, 'across z');
    assert.ok(Math.abs(sp.hi - sp.lo - 0.6) <= 2 / WALL_SPAN_STEPS, `its whole thickness (${sp.lo}, ${sp.hi})`);
  }
  const T = thinCell(w, cells[3]);
  assert.ok(T && T.axis === 2 && Math.abs(T.s[2] * h - 0.15) < 0.02);
});

test('the span goes with its voxel and is cleared with it (sim/world.js)', () => {
  const w = new World({ size: [2, 2, 2], h: 0.25 });
  const i = w.idx(3, 3, 3), j = w.idx(4, 3, 3);
  const c = wallSpanCode(0, 0.2, 0.8);
  w.setVoxel(i, MAT.plaster, { density: 0.1, wallSpan: c });
  assert.equal(w.wallSpan[i], c);
  w.moveVoxel(i, j);
  assert.equal(w.wallSpan[j], c);
  assert.equal(w.wallSpan[i], 0);
  w.clearVoxel(j);
  assert.equal(w.wallSpan[j], 0);
  w.setVoxel(j, MAT.plaster, { density: 0.1 });
  assert.equal(w.wallSpan[j], 0, 'a voxel set without one has none');
  const w2 = new World({ size: [2, 2, 2], h: 0.25 });
  w2.setVoxel(i, MAT.brick);
  assert.equal(w2.wallSpan, null, 'a world without stud walls makes no array');
});

test('a stud\'s own voxel standing alone in the gap is thin along the wall (render/thinVoxels.js thinCell)', () => {
  const h = 0.1;
  const w = new World({ size: [10, 3, 8], h });
  const wood = MAT[FAILURE.studWall.stud.material];
  // a wall along z: skins at x 50 and 52, a stud column at x 51, z 40
  for (let y = 1; y <= 24; y++) {
    for (let z = 20; z <= 60; z++) {
      w.setVoxel(w.idx(50, y, z), MAT.plaster, { density: SKIN / h });
      w.setVoxel(w.idx(52, y, z), MAT.plaster, { density: SKIN / h });
    }
    w.setVoxel(w.idx(51, y, 40), wood, { density: 0.45, studVoxel: true });
  }
  const T = thinCell(w, w.idx(51, 12, 40));
  assert.ok(T, 'drawn thin');
  assert.equal(T.axis, 2, 'its 45 mm along the wall (z), not across it');
  // the skins as before
  const S = thinCell(w, w.idx(50, 12, 30));
  assert.ok(S && S.axis === 0);
});
