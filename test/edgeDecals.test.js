// FEAT-366: edge decals (objects/edgeDecals.js): strips along a mesh's sharp edges (their lengths, offsets, uv), the
// rule's choice and the brush's dabs, the seams where placed pieces meet (render/buildingTrim.js paneSeams), the atlas
// made from the file's numbers, the layer kind kept and not baked, the cut-off by distance and tier.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boxPiece, meshEdges, selectEdges, edgeStrips, objectEdgeStrips, seamStrips, edgeAtlas, atlasCells, edgeDecalShown, edgeTierOf, normalizeEdgeRule, EDGE_RULES, EDGE_CELLS } from '../src/objects/edgeDecals.js';
import { newLayer, normalizeLayer, hasLayers, bakeRegion, LAYER_KINDS } from '../src/objects/materialLayers.js';
import { primitive } from '../src/objects/design.js';
import { unwrap } from '../src/objects/uv.js';
import { paneSeams } from '../src/render/buildingTrim.js';
import { TIER_SECTIONS, QUALITY_LEVELS } from '../src/render/quality.js';

const v3 = (A, i) => [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]];
const sub = (a, b) => a.map((x, k) => x - b[k]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(...a);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** The distance from p to the line through a, b. */
const lineDist = (p, a, b) => {
  const e = sub(b, a), l = len(e);
  return len(cross(sub(p, a), e)) / l;
};
/** A floor and a wall meeting at a concave corner (open: two quads). */
function corner() {
  const pos = new Float32Array([0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, /* wall x=0 */ 0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0]);
  // floor facing +y, wall facing +x
  const idx = new Uint32Array([0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6]);
  return { pos, idx };
}

test('a cube: its 12 edges, each a strip of its length, a hair off its faces, its uv along it and across its cell', () => {
  const c = boxPiece([0, 0, 0], [1, 1, 1]);
  const E = meshEdges(c);
  assert.equal(E.length, 12);
  for (const e of E) {
    assert.ok(Math.abs(e.len - 1) < 1e-6);
    assert.ok(Math.abs(e.angle - 90) < 1e-3);
    assert.equal(e.convex, true);
  }
  const R = normalizeEdgeRule({});
  const S = edgeStrips(c, {});
  assert.equal(S.count, 12, 'one strip an edge (1 m: shorter than maxSeg)');
  assert.equal(S.pos.length, 12 * 6 * 3);
  assert.equal(S.idx.length, 12 * 12);
  const cells = atlasCells();
  for (let i = 0; i < S.count; i++) {
    const o = i * 6;
    const [A0, A1, E0, E1, B0, B1] = [0, 1, 2, 3, 4, 5].map((j) => v3(S.pos, o + j));
    // the edge's line lifted by the offset along the faces' bisector
    const a = [Math.round(E0[0]), Math.round(E0[1]), Math.round(E0[2])], b = [Math.round(E1[0]), Math.round(E1[1]), Math.round(E1[2])];
    assert.ok(Math.abs(len(sub(E0, a)) - R.offset) < 1e-5, 'the line a hair off');
    assert.ok(Math.abs(len(sub(b, a)) - 1) < 1e-6, 'its length the edge\'s');
    // each rim on its face (the offset off its plane), the width in from the edge
    for (const [P, Q] of [[A0, A1], [B0, B1]]) {
      const n = v3(S.nrm, o + (P === A0 ? 0 : 4));
      const plane = dot(n, a);
      assert.ok(Math.abs(dot(n, P) - plane - R.offset) < 1e-5, 'the rim a hair off its face');
      assert.ok(Math.abs(lineDist(P, a, b) - Math.hypot(R.width, R.offset)) < 1e-5, 'the rim its width from the edge');
      assert.ok(Math.abs(len(sub(Q, P)) - 1) < 1e-6);
    }
    // uv: along by the tile, across the cell (rim, the edge at its middle, rim)
    const u = [0, 1, 2, 3, 4, 5].map((j) => S.uv[(o + j) * 2]), v = [0, 1, 2, 3, 4, 5].map((j) => S.uv[(o + j) * 2 + 1]);
    assert.ok(Math.abs(u[1] - u[0] - 1 / R.tile) < 1e-5 && Math.abs(u[3] - u[2] - 1 / R.tile) < 1e-5);
    const [c0, c1] = cells[S.edges[i].cell];
    assert.ok(Math.abs(v[0] - c0) < 1e-6 && Math.abs(v[4] - c1) < 1e-6 && Math.abs(v[2] - (c0 + c1) / 2) < 1e-6);
    // its triangles face out (along the faces' normals)
    for (let t = 0; t < 4; t++) {
      const [p, q, r] = [0, 1, 2].map((k) => S.idx[i * 12 + t * 3 + k]);
      const n = cross(sub(v3(S.pos, q), v3(S.pos, p)), sub(v3(S.pos, r), v3(S.pos, p)));
      const nn = v3(S.nrm, p);
      assert.ok(dot(n, nn) > 0, 'facing out');
    }
  }
  // the convex edges' cells by the mix; none grime
  assert.ok(S.edges.every((e) => ['chips', 'bevel', 'dents'].includes(e.cell)));
  // a long edge cut into pieces no longer than maxSeg
  const long = edgeStrips(boxPiece([0, 0, 0], [3, 1, 1]), {});
  assert.equal(long.count, 4 * Math.ceil(3 / R.maxSeg) + 8);
});

test('the rule: sharper than its angle, convex or concave, its density seeded; the brush adds and takes away', () => {
  const c = boxPiece([0, 0, 0], [1, 1, 1]);
  assert.equal(selectEdges(c, { angle: 95 }).length, 0, 'a cube\'s 90° edges not sharper than 95°');
  assert.equal(selectEdges(c, { convex: false }).length, 0);
  const K = corner();
  const ke = selectEdges(K, {});
  assert.equal(ke.length, 1);
  assert.equal(ke[0].convex, false);
  assert.equal(ke[0].cell, 'grime', 'the concave seam grime');
  assert.equal(selectEdges(K, { concave: false }).length, 0);
  // density: none, all, and the same edges each time
  assert.equal(selectEdges(c, { density: 0 }).length, 0);
  const half = selectEdges(c, { density: 0.5, seed: 3 }).map((e) => e.a.join() + e.b.join());
  assert.deepEqual(selectEdges(c, { density: 0.5, seed: 3 }).map((e) => e.a.join() + e.b.join()), half, 'seeded: the same edges');
  assert.ok(half.length > 0 && half.length < 12);
  // the brush: a dab on the edge (1, 1, 0.5)–… takes it away; on a rule that keeps none, it adds it
  const dab = [1, 1, 0.5, 0.05, -0.5];
  const less = selectEdges(c, {}, { strokes: [dab] });
  assert.equal(less.length, 11);
  assert.ok(!less.some((e) => Math.abs(e.a[0] - 1) < 1e-6 && Math.abs(e.a[1] - 1) < 1e-6 && Math.abs(e.b[0] - 1) < 1e-6 && Math.abs(e.b[1] - 1) < 1e-6));
  const more = selectEdges(c, { angle: 120 }, { strokes: [[1, 1, 0.5, 0.05, 0.5]] });
  assert.equal(more.length, 1);
  assert.equal(more[0].by, 'brush');
  // a dab out of reach changes nothing
  assert.equal(selectEdges(c, {}, { strokes: [[0.5, 0.5, 0.5, 0.05, -1]] }).length, 12);
  // a region: only the edges with a face in it
  const m = { ...c, reg: new Int32Array(12).map((_, t) => (t < 2 ? 1 : 0)) };
  assert.equal(selectEdges(m, {}, { region: 1 }).length, 4, 'the −x face\'s four edges');
});

test('the edge-decal layer: kept with its rule, not baked into the maps; an object\'s strips from its layers', () => {
  assert.ok(LAYER_KINDS.edgeDecal);
  const l = newLayer('edgeDecal', { edge: { angle: 40, convex: true, junk: 'x', mix: { chips: 1, bad: 'y' } } });
  assert.deepEqual(l.edge, { angle: 40, convex: true, mix: { chips: 1 } });
  assert.deepEqual(normalizeLayer(JSON.parse(JSON.stringify(l))).edge, l.edge, 'through JSON');
  assert.equal(hasLayers({ layers: [l] }), false, 'nothing to bake');
  const box = unwrap(primitive('box', { size: 1 }), 'smart', {});
  box.regions[0].layers = [l];
  const S = objectEdgeStrips(box);
  // (the box's faces cut in a grid: its 12 edges in pieces, 12 m of them)
  const E = selectEdges(box, {}, { region: 0 });
  assert.equal(S.count, E.length);
  assert.ok(Math.abs(E.reduce((s, e) => s + e.len, 0) - 12) < 1e-4);
  // the bake is the plain region's: the edge layer passed over
  const plain = bakeRegion(box, 0, { size: 16, layers: [] });
  const withEdge = bakeRegion(box, 0, { size: 16 });
  assert.deepEqual([...withEdge.color], [...plain.color]);
  // off: none
  box.regions[0].layers = [{ ...l, on: false }];
  assert.equal(objectEdgeStrips(box), null);
});

test('seams: end to end a flat joint, a frame on a wall a folded one, none between one group\'s pieces nor over an opening', () => {
  const A = boxPiece([0, 0, 0], [1, 1, 0.2]), B = boxPiece([1, 0, 0], [2, 1, 0.2]);
  const butt = seamStrips([A, B]);
  assert.equal(butt.count, 4, 'the joint\'s four visible edges');
  // flat: both its sides in one plane (normals alike)
  for (let i = 0; i < 4; i++) assert.ok(dot(v3(butt.nrm, i * 6), v3(butt.nrm, i * 6 + 4)) > 0.99);
  A.group = B.group = 'wall';
  assert.equal(seamStrips([A, B]), null);
  const W = boxPiece([-1, -1, -0.1], [2, 2, 0]), F = boxPiece([0, 0, 0], [0.1, 1, 0.05]);
  const fold = seamStrips([W, F]);
  assert.equal(fold.count, 4, 'round the frame\'s foot');
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(dot(v3(fold.nrm, i * 6), v3(fold.nrm, i * 6 + 4))) < 0.1, 'folded: up its side, out on the wall');
  assert.ok([...fold.uv].filter((_, k) => k % 2).every((v) => v >= atlasCells().seam[0] - 1e-6), 'the seam cell');
  // a window's trim: seams, none over the glass
  const pane = { axis: 'z', s: 1, plane: 5, inner: 4.95, outer: 5.05, face: 5.1, u0: 2, u1: 3.2, v0: 1, v1: 2.4, wall: 'brick' };
  const S = paneSeams([pane]);
  assert.ok(S.count >= 8);
  for (let i = 0; i < S.pos.length / 3; i++) {
    const [x, y] = v3(S.pos, i);
    assert.ok(!(x > 2.01 && x < 3.19 && y > 1.01 && y < 2.39), 'nothing over the opening');
  }
  // windows alike made once, moved: the same count each
  const two = paneSeams([pane, { ...pane, u0: 10, u1: 11.2 }]);
  assert.equal(two.count, S.count * 2);
});

test('the atlas from the file\'s numbers: its cells, tiling along the edge, the grime on the edge and none at the rims', () => {
  const A = edgeAtlas();
  const R = EDGE_RULES.atlas;
  assert.equal(A.w, R.w);
  assert.equal(A.h, R.h * EDGE_CELLS.length);
  assert.equal(A.color.length, A.w * A.h * 4);
  const alpha = (cell, across, x) => {
    const ci = EDGE_CELLS.indexOf(cell);
    const y = ci * R.h + R.pad + Math.round(across * (R.h - 2 * R.pad - 1));
    return A.color[(y * A.w + x) * 4 + 3];
  };
  let mid = 0, rim = 0;
  for (let x = 0; x < A.w; x += 8) (mid += alpha('grime', 0.5, x)), (rim += alpha('grime', 0, x) + alpha('grime', 1, x));
  assert.ok(mid > 0 && rim === 0, 'grime on the edge, nothing at the rims');
  // tiles along u: the first and last columns alike
  let diff = 0;
  for (let y = 0; y < A.h; y++) diff += Math.abs(A.color[(y * A.w) * 4 + 3] - A.color[(y * A.w + A.w - 1) * 4 + 3]);
  assert.ok(diff / A.h < 40, `it tiles (${diff / A.h})`);
});

test('drawn close up only: off at distance, by the quality\'s tier', () => {
  for (const L of QUALITY_LEVELS) assert.deepEqual(TIER_SECTIONS.edgeDecals[L], EDGE_RULES.tiers[L]);
  const hi = edgeTierOf('high');
  assert.equal(edgeDecalShown(10, 1, hi), true);
  assert.equal(edgeDecalShown(hi.far + 5, 1, hi), false, 'past far: not drawn');
  assert.equal(edgeDecalShown(hi.far + 5, 10, hi), true, 'a large object\'s nearest point within far');
  assert.equal(edgeDecalShown(1, 1, edgeTierOf('low')), false, 'none on low');
  assert.equal(edgeDecalShown(1, 1, edgeTierOf('lowest')), false);
  assert.ok(edgeTierOf('ultra').far > hi.far && hi.far > edgeTierOf('medium').far && edgeTierOf('medium').on);
});

test('drawn: one merged mesh an object, shown within the tier\'s far of its nearest point; a library object\'s parts given theirs', async () => {
  const THREE = await import('three');
  const { EdgeDecals, setEdgeDecalTier, addModelEdgeDecals, edgeDecalMaterial } = await import('../src/render/edgeDecals.js');
  const { patchesOf } = await import('../src/render/shaderPatch.js');
  const D = new EdgeDecals(edgeStrips(boxPiece([0, 0, 0], [1, 1, 1]), {}));
  assert.equal(D.children.length, 1, 'merged: one draw');
  assert.ok(D.isLOD, 'updated by the renderer as a level of detail');
  const M = D.children[0];
  assert.ok(M.material.transparent && !M.material.depthWrite && M.material.polygonOffset);
  assert.ok(patchesOf(edgeDecalMaterial()).includes('edgeDecals:fade'));
  assert.equal(M.geometry.getAttribute('color').itemSize, 4, 'tint and opacity by vertex');
  D.updateMatrixWorld(true);
  const cam = new THREE.PerspectiveCamera();
  setEdgeDecalTier(edgeTierOf('high'));
  cam.position.set(0, 0, 10);
  cam.updateMatrixWorld(true);
  D.update(cam);
  assert.equal(M.visible, true);
  cam.position.set(0, 0, edgeTierOf('high').far + 5);
  cam.updateMatrixWorld(true);
  D.update(cam);
  assert.equal(M.visible, false, 'off at distance');
  setEdgeDecalTier(edgeTierOf('low'));
  cam.position.set(0, 0, 3);
  cam.updateMatrixWorld(true);
  D.update(cam);
  assert.equal(M.visible, false, 'off on low');
  // the stage's: always
  const S = new EdgeDecals(edgeStrips(boxPiece([0, 0, 0], [1, 1, 1]), {}), { always: true });
  S.update(cam);
  assert.equal(S.children[0].visible, true);
  assert.ok(D.clone() instanceof EdgeDecals, 'a clone is one');
  setEdgeDecalTier(edgeTierOf('high'));
  // a library object in the world: its part with an edge-decal layer, by its material's name
  const root = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ name: 'crate' }));
  root.add(mesh);
  const entry = { parts: [{ name: 'object / crate', layers: [newLayer('edgeDecal')] }] };
  assert.equal(addModelEdgeDecals(root, entry), 1);
  const E = mesh.children.find((c) => c instanceof EdgeDecals);
  assert.equal(E.children[0].geometry.getAttribute('position').count, 12 * 6);
  assert.equal(addModelEdgeDecals(root, { parts: [{ name: 'object / crate', layers: [newLayer('rust')] }] }), 0, 'no edge layer, none');
});
