// PLAN3 GQ (FEAT-144): retopology and remeshing (objects/remesh.js and its parts): voxel remesh closed whatever the
// input, the quad remesh at its face count and mostly quads, decimation with the uv kept, regions and pieces carried
// over, the normal map baked; the Objects panel's Remesh previewed, applied as one undo step; the assistant's tools.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { primitive, edgeStats, meshVolume, mergeMeshes, transformMesh } from '../src/objects/design.js';
import { unwrap, uvStretch } from '../src/objects/uv.js';
import { voxelRemesh, voxelForFaces } from '../src/objects/voxelRemesh.js';
import { quadRemesh, quadShare } from '../src/objects/quadRemesh.js';
import { decimate } from '../src/objects/decimate.js';
import { remeshMesh, remapPieces, isClosed } from '../src/objects/remesh.js';
import { simplifyMesh } from '../src/objects/lod.js';
import { installFakeDom } from './fakeDom.js';
import { ModelStore } from '../src/editor/modelStore.js';
import { mountObjectsPanel } from '../src/objects/panel.js';
import { saveDesign } from '../src/objects/library.js';
import { AssistantApi } from '../src/editor/assistantApi.js';

const doc = installFakeDom();

/** Two regions: a sphere (Body) and a box beside it (Lid), joined (overlapping, not welded: not closed). */
function twoRegions() {
  const a = primitive('sphere', { size: 1 });
  const b = primitive('box', { size: 0.5 });
  b.regions = [{ name: 'Lid', color: '#aa3333', material: 'steel' }];
  transformMesh(b, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.45, 0, 0, 1]);
  return mergeMeshes(a, b);
}

/** A .glb's first mesh (positions, indices, uv): the library's TRELLIS camel, read here without three.js. */
function readGlb(path) {
  const b = fs.readFileSync(path);
  const L = b.readUInt32LE(12);
  const J = JSON.parse(b.subarray(20, 20 + L).toString());
  const bin = 20 + L + 8;
  const acc = (i, C) => {
    const A = J.accessors[i], V = J.bufferViews[A.bufferView];
    const n = A.count * { SCALAR: 1, VEC2: 2, VEC3: 3 }[A.type];
    const o = bin + (V.byteOffset ?? 0) + (A.byteOffset ?? 0);
    const T = A.componentType === 5126 ? Float32Array : A.componentType === 5125 ? Uint32Array : Uint16Array;
    return C.from(new T(b.buffer.slice(b.byteOffset + o, b.byteOffset + o + n * T.BYTES_PER_ELEMENT)));
  };
  const p = J.meshes[0].primitives[0];
  const idx = acc(p.indices, Uint32Array);
  return { pos: acc(p.attributes.POSITION, Float32Array), idx, uv: acc(p.attributes.TEXCOORD_0, Float32Array), reg: new Uint8Array(idx.length / 3), regions: [{ name: 'Body', color: '#ffffff', material: 'plaster' }], col: null, texture: null };
}
/** The connected parts of a mesh (by shared vertices). */
function parts({ pos, idx }) {
  const p = Int32Array.from({ length: pos.length / 3 }, (_, i) => i);
  const f = (x) => { while (p[x] !== x) x = p[x] = p[p[x]]; return x; };
  for (let t = 0; t < idx.length; t += 3) { const a = f(idx[t]); p[f(idx[t + 1])] = a; p[f(idx[t + 2])] = a; }
  return new Set(Array.from(idx, (v) => f(v))).size;
}

const CAMEL = new URL('../public/library/objects/imported/camel/object.glb', import.meta.url);

test('voxel remesh: closed from overlapping parts, an open sheet and a non-manifold generated model; regions by the nearest face', async () => {
  const m = twoRegions();
  assert.equal(edgeStats(m).closed, true, '(each part is closed, the two cross)');
  const R = await remeshMesh(m, { method: 'voxel', voxel: 0.03 });
  assert.ok(R.stats.closed && edgeStats(R.mesh).closed, 'watertight');
  const vol = meshVolume(R.mesh);
  assert.ok(vol > 0.522 && vol < 0.522 + 0.125 - 0.02, `one solid, the overlap counted once (${vol})`);
  const lid = R.mesh.reg.reduce((s, r) => s + (r === 1 ? 1 : 0), 0);
  assert.ok(lid > 100 && lid < R.mesh.reg.length / 2, `the Lid's faces kept their region (${lid})`);
  assert.equal(R.mesh.regions[1].name, 'Lid');
  assert.equal(R.srcFace.length, R.mesh.idx.length / 3);
  // a single sheet: a slab behind it, closed
  const P = voxelRemesh(primitive('plane'), { voxel: 0.04 });
  assert.ok(edgeStats(P).closed, 'a plane made a closed slab');
  // a hollow skin thinner than a voxel (a generated model's): one solid, filled, not two films
  const outer = primitive('sphere', { size: 1, detail: 3 }), inner = primitive('sphere', { size: 0.98, detail: 3 });
  for (let t = 0; t < inner.idx.length; t += 3) [inner.idx[t + 1], inner.idx[t + 2]] = [inner.idx[t + 2], inner.idx[t + 1]];
  const H = voxelRemesh(mergeMeshes(outer, inner), { voxel: 0.04 });
  assert.equal(parts(H), 1, 'the hollow ball one part');
  const hv = meshVolume(H);
  assert.ok(Math.abs(hv - meshVolume(outer)) < 0.03, `filled (${hv} against ${meshVolume(outer)})`);
  // the symmetric grid: mirrored exactly
  const S = voxelRemesh(m, { voxel: 0.04, symmetry: 'x' });
  let maxX = -Infinity, minX = Infinity;
  for (let i = 0; i < S.pos.length; i += 3) (maxX = Math.max(maxX, S.pos[i])), (minX = Math.min(minX, S.pos[i]));
  assert.ok(Math.abs(maxX + minX) < 1e-4, `symmetric about x = 0 (${minX}, ${maxX})`);
  // the TRELLIS camel: non-manifold in, closed out
  const C = readGlb(CAMEL);
  assert.equal(edgeStats(C).closed, false);
  const t0 = Date.now();
  const V = voxelRemesh(C, { voxel: 0.03 });
  assert.ok(edgeStats(V).closed, 'the camel closed');
  assert.equal(parts(V), 1, 'the camel one part (its hollow, double-walled skin and its legs whole)');
  assert.ok(Date.now() - t0 < 20000, 'in seconds');
});

test('quad remesh: about the faces asked, mostly quads, closed, along the sharp edges; symmetric; all quads', () => {
  for (const [kind, faces] of [['sphere', 600], ['torus', 800], ['box', 600]]) {
    const R = quadRemesh(primitive(kind), { faces });
    const polys = R.quads + R.tris;
    assert.ok(Math.abs(polys - faces) / faces < 0.25, `${kind}: ${polys} faces for ${faces}`);
    assert.ok(R.quads / polys > 0.75, `${kind}: ${Math.round((100 * R.quads) / polys)} % quads`);
    assert.ok(edgeStats({ pos: R.pos, idx: R.idx }).closed, `${kind}: closed`);
    assert.ok(quadShare({ pos: R.pos, idx: R.idx }).share > 0.4, `${kind}: its triangles pair into square quads`);
    assert.equal(R.wire.length / 2, (R.quads * 4 + R.tris * 3) / 2, `${kind}: the wire is the polygons' edges`);
  }
  // the box's sharp edges kept: its volume and its corners
  const B = quadRemesh(primitive('box'), { faces: 600 });
  assert.ok(Math.abs(meshVolume({ pos: B.pos, idx: B.idx }) - 1) < 0.01, 'the box stays a box');
  // symmetry: every vertex has its mirror
  const S = quadRemesh(primitive('sphere'), { faces: 500, symmetry: 'x' });
  const key = (x, y, z) => `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
  const at = new Set();
  for (let i = 0; i < S.pos.length; i += 3) at.add(key(S.pos[i], S.pos[i + 1], S.pos[i + 2]));
  for (let i = 0; i < S.pos.length; i += 3) assert.ok(at.has(key(-S.pos[i], S.pos[i + 1], S.pos[i + 2])), 'mirrored');
  assert.ok(edgeStats({ pos: S.pos, idx: S.idx }).closed, 'welded on the plane');
  // all quads
  const Q = quadRemesh(primitive('sphere'), { faces: 600, pure: true });
  assert.equal(Q.tris, 0);
  assert.ok(Math.abs(Q.quads - 600) / 600 < 0.25, `${Q.quads} quads`);
});

test('quad remesh of an object: regions kept, a normal map and its maps baked into a new uv, pieces carried over', async () => {
  const m = unwrap(twoRegions(), 'smart');
  // its base colour: red on the left half of its uv, blue on the right (rows from the top)
  const w = 64, data = new Uint8ClampedArray(w * w * 4);
  for (let i = 0; i < w * w; i++) data.set(i % w < w / 2 ? [255, 0, 0, 255] : [0, 0, 255, 255], i * 4);
  const R = await remeshMesh(m, { method: 'quad', faces: 800, bakeSize: 128, images: [{ slot: 'map', region: 0, w, h: w, data }] });
  assert.ok(R.stats.closed, 'closed');
  assert.ok(Math.abs(R.stats.faces - 800) / 800 < 0.3, `${R.stats.faces} faces`);
  assert.ok(R.stats.quads / R.stats.faces > 0.6, `${R.stats.quads} quads`);
  assert.ok(R.mesh.uv && uvStretch(R.mesh) < 1, 'a new uv');
  assert.deepEqual(R.mesh.regions.map((r) => r.name), ['Body', 'Lid']);
  assert.ok(R.mesh.reg.includes(0) && R.mesh.reg.includes(1), 'both regions');
  // a quad's two triangles are of one region
  for (let q = 0; q < R.stats.quads; q++) assert.equal(R.mesh.reg[q * 2], R.mesh.reg[q * 2 + 1]);
  const N = R.mesh.regions[0].maps?.normal;
  assert.ok(N?.data?.length > 100 && N.mime === 'image/png', 'a normal map');
  assert.equal(R.mesh.regions[1].maps.normal, N, 'one atlas, every region');
  assert.ok(R.mesh.regions[0].map?.data?.length > 100, 'its base colour carried over');
  assert.ok(!R.mesh.regions[1].map, 'the Lid had none');
  // pieces by faces: carried to the new faces
  const lidFaces = [...m.reg.keys()].filter((t) => m.reg[t] === 1);
  const P = remapPieces([{ id: 'lid', name: 'Lid', regions: [], faces: lidFaces }, { id: 'b', name: 'Body', regions: [0] }], R.srcFace);
  assert.ok(P[0].faces.length > 10 && P[0].faces.every((t) => R.mesh.reg[t] === 1 || R.srcFace[t] >= 0));
  assert.deepEqual(P[1], { id: 'b', name: 'Body', regions: [0] });
});

test('decimate: to the target, closed, its uv and regions kept; LOD levels by it', () => {
  const m = unwrap(primitive('sphere'), 'smart');
  const D = decimate(m, { faces: 800 });
  assert.ok(D.idx.length / 3 <= 800 && D.idx.length / 3 > 700, `${D.idx.length / 3} faces`);
  assert.ok(isClosed(D.pos, D.idx), 'closed');
  assert.ok(D.uv && uvStretch(D) < 0.6, `uv kept (${uvStretch(D)})`);
  assert.ok(Math.abs(meshVolume(D) - meshVolume(m)) / meshVolume(m) < 0.03, 'its shape kept');
  const R = twoRegions();
  const L = simplifyMesh(R, 0.2);
  assert.ok(L.idx.length / 3 <= (R.idx.length / 3) * 0.25, 'a LOD level');
  assert.ok(L.reg.includes(1), 'its regions');
  assert.ok(voxelForFaces(m, 1000) > 0);
});

test('the panel: Remesh previewed in the object’s place (nothing changed), applied as one undo step, undone; the assistant’s tools', async () => {
  const S = new ModelStore();
  const E = await saveDesign(S, primitive('sphere'), { name: 'Ball' });
  const box = doc.createElement('div');
  doc.body.append(box);
  const shown = [];
  const P = mountObjectsPanel(box, { store: S, objectId: E.id, onMesh: (D, what) => shown.push(what) });
  await P.ready;
  const f0 = P.doc().mesh.idx.length / 3;
  Object.assign(P.remesh, { method: 'quad', faces: 400, normalMap: false });
  const pv = await P.previewRemesh();
  assert.ok(pv?.stats.quads > 200, JSON.stringify(pv?.stats));
  assert.equal(P.doc().mesh.idx.length / 3, f0, 'nothing changed');
  assert.equal(P.remeshPreview(), pv);
  assert.equal(shown.at(-1), 'preview', 'the stage shown it');
  await P.applyRemesh();
  assert.equal(P.remeshPreview(), null);
  assert.equal(P.doc().mesh.idx.length / 3, pv.mesh.idx.length / 3, 'applied');
  P.undo();
  assert.equal(P.doc().mesh.idx.length / 3, f0, 'undone');
  // the assistant: remesh and quadRemesh in the objects group, previewed then applied
  const st = { panel: P, tools: { tool() {}, setView() {}, state: {} }, previewMesh: async () => {} };
  const ed = { undo: [], redo: [] };
  const api = new AssistantApi(ed, { objects: st });
  const q = await api.call('quadRemesh', { faces: 300, normalMap: false });
  assert.ok(q.preview && !q.error, JSON.stringify(q).slice(0, 300));
  assert.equal(P.doc().mesh.idx.length / 3, f0);
  const a = await api.call('applyPreview', { previewId: q.previewId });
  assert.ok(a.applied, JSON.stringify(a).slice(0, 300));
  assert.ok(P.doc().mesh.idx.length / 3 < f0 / 2, 'quad remeshed');
  const v = await api.call('remesh', { method: 'decimate', faces: 100, apply: true });
  assert.ok(v.applied && P.doc().mesh.idx.length / 3 <= 100, JSON.stringify(v).slice(0, 300));
  assert.equal(ed.undo.length, 2, 'one undo step each');
});
