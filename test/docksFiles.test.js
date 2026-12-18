// The docks from their files (FEAT-200, PLAN3 HI): the quay's bollards, moorings and the brow's foot as layout points
// (models/docks.js docksLayout), and the pieces the yard draws (the spar, the cart, the sheers) drawn from their files
// as render/docks.js buildDockPiece made them, the cart's load shown by its ctx.
import test from 'node:test';
import assert from 'node:assert/strict';
import { docksLayout, DOCK_PIECE_FILES } from '../src/models/docks.js';
import { buildingDrawing, buildingPrims } from '../src/models/buildingFile.js';
import { partsFromDrawing } from '../src/render/villageKit.js';
import { buildDockPiece } from '../src/render/docks.js';
import { DOCK_PIECES } from '../src/models/docksDesign.js';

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
      const A = a.geos.flatMap((g) => [...g.attributes.position.array]), B = b.geos.flatMap((g) => [...g.attributes.position.array]);
      assert.equal(B.length, A.length, `${kind}: ${a.name || a.mat}'s triangles`);
      let e = 0;
      for (let i = 0; i < A.length; i++) e = Math.max(e, Math.abs(A[i] - B[i]));
      assert.ok(e < 1e-5, `${kind}: ${a.name || a.mat} where it was (${e})`);
    });
  }
});

test('the pieces’ voxels: their bodies of their material, what follows them drawn only', () => {
  const mats = (id) => [...new Set(buildingPrims(id, 0.1).map((p) => p.material))];
  assert.deepEqual(mats(DOCK_PIECE_FILES.spar), ['bark']);
  assert.deepEqual(mats(DOCK_PIECE_FILES.sheers), ['bark']);
  assert.deepEqual(mats(DOCK_PIECE_FILES.cart), ['wood']);
});
