// FEAT-212: a hair piece on an object becomes a groom that our brushes edit, in the Objects
// panel and in a scene (objects/hairGroom.js, operator/objectGroom.js, objects/panel.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { ModelStore } from '../src/objects/modelStore.js';
import { saveDesign } from '../src/objects/library.js';
import { primitive } from '../src/objects/design.js';
import { piecesOf } from '../src/objects/pieces.js';
import { normalizeEntry } from '../src/objects/modelLibrary.js';
import { GroomDoc, HUMAN_CELL } from '../src/sim/groom.js';
import { mountObjectsPanel } from '../src/objects/panel.js';
import {
  hairRegionOfPiece,
  hairPiecesOf,
  hasHairPiece,
  objectGroomContext,
  objectGroomCell,
  normalizeObjectGroom,
  objectGroomStored,
  resolveObjectGroom,
  objectHairFaces,
  shellArrays,
  cardArrays,
} from '../src/objects/hairGroom.js';

const doc = installFakeDom();

/** A bust-like sphere with a hair piece on its top half. */
function bust({ hairName = 'Hair', long = false } = {}) {
  const mesh = primitive('sphere', { size: 0.4 });
  mesh.regions[0].color = '#4a3a2a';
  mesh.regions[0].name = 'Bust';
  const P = mesh.pos, I = mesh.idx;
  let mn = Infinity, mx = -Infinity;
  for (let i = 1; i < P.length; i += 3) (mn = Math.min(mn, P[i])), (mx = Math.max(mx, P[i]));
  const mid = (mn + mx) / 2;
  const nt = I.length / 3;
  const hair = [], head = [];
  for (let t = 0; t < nt; t++) {
    let y = 0;
    for (let q = 0; q < 3; q++) y += P[I[t * 3 + q] * 3 + 1] / 3;
    (y > mid ? hair : head).push(t);
  }
  const entry = {
    name: 'Bust',
    pieces: [
      { name: 'Head', regions: [0], faces: head, material: 'skin', phys: { role: 'body' } },
      { name: hairName, regions: [], faces: hair, material: 'cotton', phys: { role: 'hair' } },
    ],
  };
  return { mesh, entry };
}

test('FEAT-212: a hair piece is found by name, tag or role and mapped to the groom’s regions', () => {
  assert.equal(hairRegionOfPiece({ name: 'Hair' }), 'scalp');
  assert.equal(hairRegionOfPiece({ name: 'Long hair' }), 'scalp');
  assert.equal(hairRegionOfPiece({ name: 'Beard' }), 'beard');
  assert.equal(hairRegionOfPiece({ name: 'Eyebrows' }), 'brows');
  assert.equal(hairRegionOfPiece({ name: 'stubble', phys: { role: 'hair' } }), 'scalp');
  assert.equal(hairRegionOfPiece({ name: 'Mop', tags: ['hair'] }), 'scalp');
  assert.equal(hairRegionOfPiece({ name: 'Coat', phys: { role: 'body' } }), null);
  assert.equal(hairRegionOfPiece({ name: 'Leaves', phys: { role: 'leaves' } }), null);
  const { mesh, entry } = bust();
  const pieces = piecesOf(entry, mesh);
  const H = hairPiecesOf(entry, pieces);
  assert.deepEqual([...H.keys()], ['scalp']);
  assert.equal(H.get('scalp').piece.name, 'Hair');
  assert.equal(hasHairPiece(entry, pieces), true);
  assert.equal(hasHairPiece({ name: 'Crate' }, piecesOf({ name: 'Crate' }, mesh)), false);
});

test('FEAT-212: the object’s groom base takes the hair piece’s colour and style; its cell fits the piece', () => {
  const { mesh, entry } = bust();
  const pieces = piecesOf(entry, mesh);
  const ctx = objectGroomContext(entry, pieces, mesh);
  assert.equal(ctx.hair, 'short');
  assert.equal(ctx.hairColour, '#4a3a2a');
  const h = objectGroomCell(entry, pieces, mesh);
  assert.ok(h >= 0.004 && h <= 0.025, `cell ${h}`);
  const ctxL = objectGroomContext(bust({ hairName: 'Long hair' }).entry, piecesOf(bust({ hairName: 'Long hair' }).entry, bust({ hairName: 'Long hair' }).mesh), bust({ hairName: 'Long hair' }).mesh);
  assert.equal(ctxL.hair, 'long');
  // (the entry keeps a cleaned groom, and drops one that is not)
  const g = normalizeObjectGroom({ v: 1, h: 0.01, regions: { scalp: { len: 0.03 } } });
  assert.equal(g.object, true);
  assert.equal(g.h, 0.01);
  const E = normalizeEntry({ name: 'Bust', groom: g });
  assert.equal(E.groom.h, 0.01);
  assert.equal(normalizeEntry({ name: 'Bust', groom: { nope: 1 } }).groom, undefined);
  assert.equal(normalizeObjectGroom(null), null);
});

test('FEAT-212: the groom draws on the hair piece’s triangles only; long hair as cards; the brushes change it', () => {
  const { mesh, entry } = bust();
  const pieces = piecesOf(entry, mesh);
  const hf = objectHairFaces(entry, pieces, mesh);
  assert.ok(hf.count > 0 && hf.regions.join() === 'scalp');
  const G = resolveObjectGroom(entry, pieces, mesh);
  const S = shellArrays(mesh, G, hf);
  assert.ok(S, 'shells made');
  const pos = S.attrs.position[0], dir = S.attrs.aHairDir[0], A = S.attrs.aHairA[0];
  assert.ok(S.index.length >= 3, 'triangles');
  let maxLen = 0, down = 0;
  for (let i = 0; i < A.length; i += 4) maxLen = Math.max(maxLen, A[i]);
  for (let i = 1; i < dir.length; i += 4) if (dir[i] < 0) down++;
  assert.ok(maxLen > 0.01 && maxLen <= 0.03 + 1e-6, `length ${maxLen}`);
  assert.ok(down > dir.length / 8, 'the flow mostly falls down the surface');
  assert.ok(S.attrs.aRoot[0].some((v) => v > 30), 'a root colour');
  // (the shells stay on the hair piece: all their triangles below the mesh's middle are none)
  const P = mesh.pos, I = mesh.idx;
  let mn = Infinity, mx = -Infinity;
  for (let i = 1; i < P.length; i += 3) (mn = Math.min(mn, P[i])), (mx = Math.max(mx, P[i]));
  const mid = (mn + mx) / 2;
  for (let i = 0; i < S.index.length; i += 3) {
    let y = 0;
    for (let q = 0; q < 3; q++) y += pos[S.index[i + q] * 3 + 1] / 3;
    assert.ok(y >= mid - 1e-4, 'a shell triangle on the hair piece only');
  }
  // (a long hair piece: cards)
  const L = bust({ hairName: 'Long hair' });
  const Lp = piecesOf(L.entry, L.mesh);
  const GL = resolveObjectGroom(L.entry, Lp, L.mesh);
  const C = cardArrays(L.mesh, GL, objectHairFaces(L.entry, Lp, L.mesh), { full: 48 });
  assert.ok(C, 'cards made');
  assert.ok(C.userData.cards >= 1 && C.attrs.aCard[0].length === C.userData.verts * 4);
  assert.ok(C.attrs.aSide[0].length === C.userData.verts * 3);
  // (the brushes: grow and paint at a root; stored with the entry, the shells show it)
  const p0 = [pos[S.index[0] * 3], pos[S.index[0] * 3 + 1], pos[S.index[0] * 3 + 2]];
  const n0 = [0, 1, 0];
  const D = new GroomDoc(HUMAN_CELL);
  D.begin();
  for (let k = 0; k < 5; k++) D.dab({ kind: 'grow', radius: 0.06, strength: 1 }, { p: p0, n: n0 });
  D.dab({ kind: 'paint', radius: 0.06, strength: 1, colour: '#ff2000' }, { p: p0, n: n0 });
  assert.ok(D.end());
  const stored = objectGroomStored({ v: 1, regions: {}, cells: D.encode(), h: HUMAN_CELL }, HUMAN_CELL);
  assert.ok(stored.cells && stored.object);
  const E2 = normalizeEntry({ ...entry, groom: stored });
  const G2 = resolveObjectGroom(E2, pieces, mesh);
  const S2 = shellArrays(mesh, G2, hf);
  let maxLen2 = 0, red = 0;
  for (let i = 0; i < S2.attrs.aHairA[0].length; i += 4) maxLen2 = Math.max(maxLen2, S2.attrs.aHairA[0][i]);
  const root2 = S2.attrs.aRoot[0];
  for (let i = 0; i < root2.length; i += 3) if (root2[i] > 180 && root2[i + 2] < 100) red++;
  assert.ok(maxLen2 > maxLen * 1.05, `grown: ${maxLen} → ${maxLen2}`);
  assert.ok(red > 0, 'painted red at its roots');
  // (a live doc draws the same as its stored cells)
  const G3 = resolveObjectGroom(E2, pieces, mesh, stored, D);
  const S3 = shellArrays(mesh, G3, hf);
  assert.equal(S3.attrs.position[0].length, S2.attrs.position[0].length);
});

test('FEAT-212: in the Objects panel a hair piece makes a groom; its brushes save with the object', async () => {
  const { mesh, entry } = bust();
  const S = new ModelStore();
  const E0 = await saveDesign(S, mesh, { name: 'Bust' });
  const saved = await S.save(normalizeEntry({ ...E0, pieces: piecesOf(entry, mesh) }));
  const box = doc.createElement('div');
  doc.body.append(box);
  const lived = [];
  const P = mountObjectsPanel(box, { store: S, objectId: saved.id, onGroomLive: (D) => lived.push(!!D.groomLive?.doc) });
  await P.ready;
  assert.ok(P.doc().mesh, 'the mesh is open');
  // (the Hair section: the hair piece listed, a button to make the groom)
  P.section('groom');
  const props = P.el.props;
  assert.ok(/Hair/.test(props.textContent), 'the hair piece named');
  const make = props.querySelector('[data-id="objGroomMake"]');
  assert.ok(make, 'the make-groom button');
  make.click();
  await P.flush();
  const after = await S.get(saved.id);
  assert.ok(after.groom && after.groom.object, 'the groom is saved on the entry');
  assert.ok(after.groom.h >= 0.004 && after.groom.h <= 0.025, 'its cell');
  // (the tab drawn: the brushes, no style base; the ring lives on the stage when there is one)
  const tabs = props.querySelector('[data-id="objGroom"]');
  assert.ok(tabs, 'the groom tab');
  assert.ok(tabs.querySelector('[data-id="groom-comb"]'), 'the comb brush');
  assert.ok(tabs.querySelector('[data-id="groom-grow"]'), 'the grow brush');
  assert.equal(tabs.querySelector('[data-id="groomRead"]').textContent, 'Groom: 0 cells brushed · 0 B saved');
  const G = P.groom();
  assert.ok(G, 'the groom api');
  // (a brush stroke on the hair: the live callback and the saved entry)
  const Ppos = P.doc().mesh.pos, I = P.doc().mesh.idx;
  let hi = 0;
  for (let i = 1; i < Ppos.length; i += 3) if (Ppos[i] > Ppos[hi]) hi = i;
  const hp = [(Ppos[hi - 1] + Ppos[I[0] * 3]) / 2, Ppos[hi] - 0.02, Ppos[hi + 1]];
  G.stroke({ kind: 'grow', radius: 0.08, strength: 1, mirror: false }, [{ p: hp, n: [0, 1, 0] }, { p: [hp[0] + 0.01, hp[1], hp[2]], n: [0, 1, 0] }]);
  await P.flush();
  assert.ok(lived.some(Boolean), 'the stage told to draw the live groom');
  const brushed = await S.get(saved.id);
  assert.ok(brushed.groom.cells && brushed.groom.cells.length > 0, 'the stroke saved in its cells');
  assert.equal(brushed.groom.object, true, 'still the object’s groom');
  assert.equal(brushed.groom.h, after.groom.h, 'its cell kept');
  // (another object opened: the tab is closed, no ring left)
  const B2 = await saveDesign(S, primitive('box', { size: 0.2 }), { name: 'Crate' });
  await P.select(B2.id);
  assert.equal(P.groom(), null, 'closed on another object');
  box.remove();
});

test('FEAT-212: buildObjectGroom makes the stage/scene meshes (shells instanced, cards)', async () => {
  const { buildObjectGroom, disposeObjectGroom } = await import('../src/operator/objectGroom.js');
  const { mesh, entry } = bust({ hairName: 'Long hair' });
  const pieces = piecesOf(entry, mesh);
  const G = resolveObjectGroom(entry, pieces, mesh);
  const grp = buildObjectGroom(mesh, G, objectHairFaces(entry, pieces, mesh));
  assert.ok(grp, 'the group');
  const sh = grp.children.find((c) => c.name === 'groomShells');
  const ca = grp.children.find((c) => c.name === 'groomCards');
  assert.ok(sh && sh.geometry.isInstancedBufferGeometry && sh.geometry.instanceCount === 6);
  assert.ok(sh.geometry.getAttribute('aHairA') && sh.geometry.getAttribute('aHairDir'));
  assert.ok(ca && ca.geometry.getAttribute('aCard') && ca.geometry.getAttribute('aSide'));
  disposeObjectGroom(grp);
});
