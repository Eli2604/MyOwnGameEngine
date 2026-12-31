// PLAN3 GE (FEAT-59's other items): edge bevels, the knife, a bridge, the edge loop across a sharp corner, a loop
// cut where it is put, the boolean's tool sized on one axis, a slot's own tiling and separate roughness + metalness
// packed into one glTF image, both through the .glb.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { primitive, meshVolume, edgeStats, weldMap, meshBounds } from '../src/objects/design.js';
import { bevelEdges, knifeCut, bridgeLoops, edgeLoop, deleteSel, emptySel, faceNormal, openRims, loopCut } from '../src/objects/meshEdit.js';
import { writeGlb, glbRegionMaterials } from '../src/objects/glb.js';
import { unwrap } from '../src/objects/uv.js';
import { installFakeDom } from './fakeDom.js';
import { ModelStore } from '../src/objects/modelStore.js';
import { mountObjectsPanel } from '../src/objects/panel.js';
import { saveDesign, startMesh } from '../src/objects/library.js';

const box = () => primitive('box', { size: 1, detail: 0.34 });

test('edge bevels: a box’s twelve edges chamfered, closed, the volume each chamfer takes; a cylinder’s rims; only the faces picked', () => {
  const b = box();
  for (const d of [0.02, 0.05, 0.1]) {
    const R = bevelEdges(b, null, d);
    assert.ok(edgeStats(R).closed, `closed at ${d}`);
    const want = 1 - 12 * (d * d) / 2;
    assert.ok(Math.abs(meshVolume(R) - want) < d * d * 0.6, `${d}: ${meshVolume(R).toFixed(4)} ≈ ${want.toFixed(4)}`);
    assert.ok(R.bevelled > 0);
  }
  const c = primitive('cylinder', { size: 1, detail: 0.5 });
  const C = bevelEdges(c, null, 0.04);
  assert.ok(edgeStats(C).closed && meshVolume(C) < meshVolume(c), 'a cylinder’s two rims');
  // only the top's edges: the top's faces and the sides' top row
  const top = new Set();
  for (let t = 0; t < b.idx.length / 3; t++) {
    const n = faceNormal(b, t);
    const y = Math.max(...[0, 1, 2].map((k) => b.pos[b.idx[t * 3 + k] * 3 + 1]));
    if (n[1] > 0.9 || y > 0.49) top.add(t);
  }
  const T = bevelEdges(b, top, 0.05);
  assert.ok(T.bevelled > 0 && T.bevelled < bevelEdges(b, null, 0.05).bevelled, 'fewer edges');
  assert.ok(edgeStats(T).closed);
  assert.equal(bevelEdges(primitive('sphere', { size: 1, detail: 0.5 }), null, 0.05).bevelled, 0, 'a sphere has no sharp edge');
});

test('the knife cuts the faces seen between two points, closed; a bridge joins two open rims, closed again', () => {
  const b = box();
  const K = knifeCut(b, [-0.4, 0.1, 0.5], [0.4, -0.1, 0.5], [0, 0, -1]);
  assert.ok(K.cuts > 0 && K.idx.length > b.idx.length, 'faces cut');
  assert.ok(edgeStats(K).closed, 'closed');
  assert.ok(Math.abs(meshVolume(K) - 1) < 1e-6, 'its shape as it was');
  // the back faces (not seen) untouched: no vertex on the line there
  const back = [...Array(K.pos.length / 3).keys()].filter((i) => K.pos[i * 3 + 2] < -0.49);
  assert.equal(back.length, [...Array(b.pos.length / 3).keys()].filter((i) => b.pos[i * 3 + 2] < -0.49).length, 'the back not cut');
  // a tube: a box with its top and bottom taken out, bridged at one end
  const S = emptySel('face');
  for (let t = 0; t < b.idx.length / 3; t++) if (Math.abs(faceNormal(b, t)[1]) > 0.9) S.faces.add(t);
  const tube = deleteSel(b, S);
  assert.equal(openRims(tube).length, 2);
  const B = bridgeLoops(tube);
  assert.ok(B.idx.length > tube.idx.length);
  const st = edgeStats(B);
  assert.equal(st.over, 0, 'no edge of three faces');
  assert.throws(() => bridgeLoops(b), /two open rims/);
});

test('an edge loop goes on across a sharp corner (a box’s ring); a loop cut where it is put', () => {
  const b = box();
  const W = weldMap(b.pos);
  // an edge on the top, along x, near the front
  let a = -1, c = -1;
  const P = (i) => [b.pos[i * 3], b.pos[i * 3 + 1], b.pos[i * 3 + 2]];
  for (let t = 0; t < b.idx.length / 3 && a < 0; t++)
    for (let k = 0; k < 3; k++) {
      const i = W[b.idx[t * 3 + k]], j = W[b.idx[t * 3 + ((k + 1) % 3)]];
      const p = P(i), q = P(j);
      if (p[1] > 0.49 && q[1] > 0.49 && Math.abs(p[2] - q[2]) < 1e-6 && Math.abs(p[2]) < 0.3 && Math.abs(p[0] - q[0]) > 0.1) (a = i), (c = j);
    }
  assert.ok(a >= 0);
  const stop = edgeLoop(b, a, c, { across: false });
  const ring = edgeLoop(b, a, c);
  assert.ok(ring.edges.size > stop.edges.size * 3, `round the box (${ring.edges.size} edges, ${stop.edges.size} stopped)`);
  const ys = [...ring.places].map((v) => b.pos[v * 3 + 1]);
  assert.ok(Math.min(...ys) < -0.49 && Math.max(...ys) > 0.49, 'over its top, down its sides, under it');
  const L = loopCut(b, [0, 0.3, 0], [0, 1, 0]);
  assert.ok(L.cuts > 0 && [...Array(L.pos.length / 3).keys()].some((i) => Math.abs(L.pos[i * 3 + 1] - 0.3) < 1e-6), 'a ring at y = 0.3');
});

const png = (n) => ({ name: `t${n}.png`, mime: 'image/png', data: Uint8Array.from([137, 80, 78, 71, n, n, n]) });
test('a slot’s own tiling and separate roughness + metalness packed into one image, through the .glb', () => {
  const m = unwrap(primitive('box', { detail: 0.3 }), 'box');
  m.regions[0] = { ...m.regions[0], maps: { rough: png(3), metal: png(4), normal: png(5) }, tex: { tint: '#ffffff', repeat: [1, 1], offset: [0, 0], slots: { normal: { repeat: [4, 2], offset: [0, 0] } } } };
  const G = writeGlb(m, { packedRM: [png(9)] });
  const dv = new DataView(G.buffer, G.byteOffset);
  const J = JSON.parse(new TextDecoder().decode(G.subarray(20, 20 + dv.getUint32(12, true))));
  const M = J.materials[0];
  const img = (ti) => J.images[J.textures[ti].source].name;
  assert.equal(img(M.pbrMetallicRoughness.metallicRoughnessTexture.index), 't9', 'the packed one is glTF’s metallicRoughnessTexture');
  const R = glbRegionMaterials(G);
  assert.deepEqual([...R[0].maps.rough.data], [...png(3).data], 'the separate ones kept to edit');
  assert.deepEqual([...R[0].maps.metal.data], [...png(4).data]);
  assert.deepEqual(R[0].tex.slots.normal.repeat, [4, 2], 'the normal map’s own tiling');
});

test('the boolean’s tool sized on one axis (the ghost’s S then X): the tool a slab, not a cube', async () => {
  const doc = installFakeDom();
  const S = new ModelStore();
  const E = await saveDesign(S, startMesh('box'), { name: 'Slab test' });
  const box2 = doc.createElement('div');
  doc.body.append(box2);
  const P = mountObjectsPanel(box2, { store: S, objectId: E.id });
  await P.ready;
  Object.assign(P.boolean, { op: 'subtract', tool: 'box', size: 0.6, at: [0, 0, 0], rot: [0, 0, 0], scale: [1, 0.25, 1] });
  const B = meshBounds(P.boolTool(0.5));
  assert.ok(Math.abs(B.size[0] - 0.6) < 1e-6 && Math.abs(B.size[1] - 0.15) < 1e-6 && Math.abs(B.size[2] - 0.6) < 1e-6, B.size.join(' × '));
  P.boolean.scale = null;
  assert.ok(Math.abs(meshBounds(P.boolTool(0.5)).size[1] - 0.6) < 1e-6, 'even again');
});
