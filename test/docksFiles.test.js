// The docks from their files (FEAT-200, PLAN3 HI): the quay's bollards, moorings and the brow's foot as layout points
// (models/docks.js docksLayout), and the pieces the yard draws (the spar, the cart, the sheers) drawn from their files
// as render/docks.js buildDockPiece made them, the cart's load shown by its ctx.
import test from 'node:test';
import assert from 'node:assert/strict';
import { docksLayout, DOCK_PIECE_FILES, BROW_FILE } from '../src/world/gen/port/docksLayout.js';
import { buildingDrawing, buildingPrims } from '../src/models/buildingFile.js';
import { partsFromDrawing } from '../src/render/villageKit.js';
import { buildDockPiece, layBrow, shapesOf } from '../src/render/docks.js';
import { frigatePoints } from '../src/vehicles/ship/frigateLayout.js';
import { DOCK_PIECES } from '../src/world/gen/building/docksDesign.js';
import { triangleMismatch, soup } from './sameTriangles.mjs';

test('the quay file: its bollards, the hawsers’ ends and the brow’s foot for the quay’s level and the berth', () => {
  for (const [lv, shipX] of [[1.25, 24], [2, 30.5]]) {
    const Lo = docksLayout({ level: lv, shipX });
    assert.deepEqual(Lo.bollards, [2, 8, 14, 20, 31, 37, 43, 49].map((x) => [x, -0.55]));
    assert.deepEqual(Lo.brow.foot, [shipX + 3.9, lv, -3.9]);
    assert.deepEqual(Lo.nodes.find((n) => n.id === 'B0').p, [shipX + 3.9, lv, -3.9]);
    assert.deepEqual(Lo.moorings.map((M) => M.bollard), [7, 4, 3, 0]);
    for (const M of Lo.moorings) assert.deepEqual(M.at, [Lo.bollards[M.bollard][0], Math.round((lv + 0.45) * 1e6) / 1e6, -0.55]);
    assert.deepEqual(Lo.moorings[0].ship, [19.6, 5.7, -3.5]);
  }
});

test('the spar, the cart and the sheers drawn from their files as buildDockPiece made them; the cart’s load by its ctx', () => {
  const cases = [['spar', {}], ['sheers', {}], ['cart', { planks: true, canvas: true }], ['cart', {}]];
  for (const [kind, ctx] of cases) {
    const old = buildDockPiece(kind, kind === 'cart' ? { load: ctx } : DOCK_PIECES[kind].params).parts;
    const D = buildingDrawing(DOCK_PIECE_FILES[kind], ctx);
    assert.ok(D, `${kind}: its file read`);
    const neu = partsFromDrawing(D);
    assert.equal(neu.list.length, old.list.length, `${kind} ${JSON.stringify(ctx)}: its parts`);
    old.list.forEach((a, k) => {
      const b = neu.list[k];
      assert.equal(b.mat, a.mat);
      assert.equal(b.name, a.name);
      assert.equal(b.follow, a.follow);
      for (let i = 0; i < 3; i++) assert.ok(Math.abs(a.tint[i] - b.tint[i]) < 1e-4);
      // (the same triangles within the model pipeline's step, in its vertex-cache order: FEAT-330)
      const A = a.geos.flatMap(soup), B = b.geos.flatMap(soup);
      assert.equal(B.length, A.length, `${kind}: ${a.name || a.mat}'s triangles`);
      const e = triangleMismatch(A, B, 1e-3);
      assert.ok(!e, `${kind}: ${a.name || a.mat} where it was (${e})`);
    });
  }
});

test('the pieces’ voxels: their bodies of their material, what follows them drawn only', () => {
  const mats = (id) => [...new Set(buildingPrims(id, 0.1).map((p) => p.material))];
  assert.deepEqual(mats(DOCK_PIECE_FILES.spar), ['bark']);
  assert.deepEqual(mats(DOCK_PIECE_FILES.sheers), ['bark']);
  assert.deepEqual(mats(DOCK_PIECE_FILES.cart), ['wood']);
});

test('the ship’s side from her file (PLAN3 GW): the hawsers made fast to her points, the brow’s head on her rail; the slip’s frames a table', () => {
  const her = frigatePoints();
  for (const [lv, shipX, shipZ] of [[1.25, 24, 8], [2, 30.5, 9.5]]) {
    const Lo = docksLayout({ level: lv, shipX, shipZ });
    assert.deepEqual(Lo.moorings.map((M) => M.line), ['headLine', 'foreSpring', 'afterSpring', 'sternLine']);
    for (const M of Lo.moorings) assert.deepEqual(M.ship, her[M.line].at);
    assert.deepEqual(Lo.brow.top, [shipX + her.browHead.at[0], her.browHead.at[1], shipZ + her.browHead.at[2]]);
    assert.equal(Lo.frames.length, 17);
    for (const F of Lo.frames) assert.ok(F.y > lv && F.b > 0.4 && F.h > 2.5);
  }
});

test('the brow laid from its file’s shapes to its length, the stage, a hawser and the launch from theirs, as the code makes them', () => {
  const same = (label, A, B) => {
    assert.equal(B.length, A.length, `${label}: its parts`);
    A.forEach((a, k) => {
      const b = B[k];
      assert.equal(b.mat, a.mat);
      assert.equal(b.name, a.name);
      assert.equal(b.follow, a.follow);
      for (let i = 0; i < 3; i++) assert.ok(Math.abs(a.tint[i] - b.tint[i]) < 1e-4);
      // (the same triangles within the model pipeline's step, in its vertex-cache order: FEAT-330)
      const pa = a.geos.flatMap(soup), pb = b.geos.flatMap(soup);
      assert.equal(pb.length, pa.length, `${label}: ${a.name || a.mat}'s triangles`);
      const e = triangleMismatch(pa, pb, 1e-3);
      assert.ok(!e, `${label}: ${a.name || a.mat} where it was (${e})`);
    });
  };
  const S = shapesOf(partsFromDrawing(buildingDrawing(BROW_FILE)));
  for (const [lv, shipZ] of [[1.25, 8], [3, 12]]) {
    const Lo = docksLayout({ level: lv, shipZ });
    const p = { a: Lo.brow.foot, b: Lo.brow.top, width: Lo.brow.width, steps: Lo.brow.steps, deck: Lo.brow.deck, trestle: [Lo.brow.foot[0], lv + 0.3, -0.35], ground: lv };
    same(`brow at ${lv}`, buildDockPiece('brow', p).parts.list, layBrow(S, p).parts.list);
  }
  for (const kind of ['stage', 'line', 'launch']) same(kind, buildDockPiece(kind, DOCK_PIECES[kind].params).parts.list, partsFromDrawing(buildingDrawing(DOCK_PIECE_FILES[kind])).list);
});
