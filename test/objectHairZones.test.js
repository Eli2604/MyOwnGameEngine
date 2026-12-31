// FEAT-422 (WP-HAIRZONE6, stage 6 of docs/plans/history/hair-growth-brushes.md): hair grown on any library object where it is
// painted: the groom's zones in the object's own frame (sim/hairMask.js), objects/hairGroom.js growing shells and cards
// on any triangle the paint reaches, the 📦 Objects › Hair's 🌱 block, saved with the object.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { ModelStore } from '../src/objects/modelStore.js';
import { saveDesign } from '../src/objects/library.js';
import { primitive } from '../src/objects/design.js';
import { piecesOf } from '../src/objects/pieces.js';
import { normalizeEntry } from '../src/objects/modelLibrary.js';
import { mountObjectsPanel } from '../src/objects/panel.js';
import {
  hasHairPiece,
  normalizeObjectGroom,
  resolveObjectGroom,
  objectHairFaces,
  objectHairOf,
  objectHairSpot,
  objectZoneCell,
  objectZoneRadius,
  paintObjectZone,
  paintObjectDabs,
  setObjectZone,
  shellArrays,
  cardArrays,
  OBJECT_HAIR,
} from '../src/objects/hairGroom.js';

const doc = installFakeDom();

/** A bare bust: a sphere with no hair piece (a statue's head). */
function bareBust() {
  const mesh = primitive('sphere', { size: 0.4 });
  mesh.regions[0].name = 'Marble';
  return { mesh, entry: { name: 'Bust' } };
}
/** A bust whose top half is a hair piece (as test/hairGroom.test.js's). */
function hairBust(hairName = 'Hair') {
  const mesh = primitive('sphere', { size: 0.4 });
  mesh.regions[0].color = '#4a3a2a';
  mesh.regions[0].name = 'Bust';
  const P = mesh.pos, I = mesh.idx;
  let mn = Infinity, mx = -Infinity;
  for (let i = 1; i < P.length; i += 3) (mn = Math.min(mn, P[i])), (mx = Math.max(mx, P[i]));
  const mid = (mn + mx) / 2;
  const hair = [], head = [];
  for (let t = 0; t < I.length / 3; t++) {
    let y = 0;
    for (let q = 0; q < 3; q++) y += P[I[t * 3 + q] * 3 + 1] / 3;
    (y > mid ? hair : head).push(t);
  }
  return { mesh, entry: { name: 'Bust', pieces: [{ name: 'Head', regions: [0], faces: head, material: 'skin', phys: { role: 'body' } }, { name: hairName, regions: [], faces: hair, material: 'cotton', phys: { role: 'hair' } }] }, mid };
}
const bounds = (mesh) => {
  const P = mesh.pos, mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) (mn[k] = Math.min(mn[k], P[i + k])), (mx[k] = Math.max(mx[k], P[i + k]));
  return { mn, mx, mid: mn.map((x, k) => (x + mx[k]) / 2), half: mn.map((x, k) => (mx[k] - x) / 2) };
};
/** The shells' roots that grow (density over 0): their points. */
function grownRoots(S) {
  const pos = S.attrs.position[0], A = S.attrs.aHairA[0], out = [];
  for (let j = 0; j < pos.length / 3; j++) if (A[j * 4 + 1] > 0.05) out.push([pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]]);
  return out;
}

test('FEAT-422: a bust with no hair piece grows a painted beard (its chin and jaw, nothing on its crown)', () => {
  const { mesh, entry } = bareBust();
  const pieces = piecesOf(entry, mesh);
  assert.equal(hasHairPiece(entry, pieces), false, 'no hair piece');
  assert.equal(objectHairOf(entry, pieces, mesh), null, 'nothing grows before it is painted');
  // (the chin and both jaws, as the assistant names them: on the sphere's surface, its normal outwards)
  const chin = objectHairSpot(mesh, 'chin');
  const jawL = objectHairSpot(mesh, 'jawL');
  assert.ok(chin && jawL, 'the spots found');
  const B = bounds(mesh);
  assert.ok(chin.p[1] < B.mid[1] && chin.p[2] > B.mid[2], `the chin low and in front: ${chin.p}`);
  assert.ok(jawL.p[0] > B.mid[0], 'jawL on +x');
  const r = objectZoneRadius(mesh);
  const h = objectZoneCell(mesh, null, r);
  assert.ok(h >= OBJECT_HAIR.cell.min && h <= OBJECT_HAIR.cell.max, `cell ${h}`);
  const res = paintObjectZone(null, 'beardZone', [{ pts: [chin.p], n: chin.n, r, strength: 1, op: 'grow' }, { pts: [jawL.p], n: jawL.n, r, strength: 1, op: 'grow' }], { mirror: 'x', base: 'beard', props: { len: 0.02, thick: 1.4, root: '#201008' }, h });
  assert.ok(res.cells > 0 && res.painted > 0, 'cells painted');
  const g = res.groom;
  assert.equal(g.object, true, 'the object’s groom');
  const z = g.zones.beardZone;
  assert.equal(z.base, 'beard');
  assert.equal(z.h, h, 'its cell kept');
  assert.equal(z.len, 0.02);
  assert.equal(z.thick, 1.4);
  assert.equal(z.root, '#201008');
  const E = normalizeEntry({ ...entry, groom: g });
  const H = objectHairOf(E, pieces, mesh);
  assert.ok(H && H.hf.count > 0, 'triangles grow it');
  assert.ok(H.hf.systems.some((s) => s.name === 'beardZone'), 'its system');
  const S = shellArrays(mesh, H.G, H.hf);
  assert.ok(S, 'shells');
  const roots = grownRoots(S);
  assert.ok(roots.length > 3, `roots ${roots.length}`);
  for (const p of roots) assert.ok(p[1] < B.mid[1] + B.half[1] * 0.3, `a root low on the face, not on the crown: ${p}`);
  assert.ok(roots.some((p) => p[0] < B.mid[0] - B.half[0] * 0.3), 'mirrored: the other jaw grows too');
  // (its root colour, darkened by its root darkening)
  const C0 = S.attrs.aRoot[0];
  assert.ok(C0[0] <= 0x20 + 1, 'the zone’s own root colour');
  // (the built-in beard painted on a bust with no beard piece grows the full beard's fields)
  const b2 = paintObjectZone(null, 'beard', [{ pts: [chin.p], n: chin.n, r, strength: 1, op: 'grow' }], { h });
  const E2 = normalizeEntry({ ...entry, groom: b2.groom });
  const G2 = resolveObjectGroom(E2, pieces, mesh);
  assert.ok(G2.regions.beard.len > 0.003 && G2.regions.beard.dens > 0.3, 'the full beard’s fields');
  const H2 = objectHairOf(E2, pieces, mesh);
  assert.ok(H2 && grownRoots(shellArrays(mesh, H2.G, H2.hf)).length > 0, 'the built-in beard grows');
  // (shaved again: nothing grows)
  const sh = paintObjectZone(g, 'beardZone', [{ pts: [chin.p], n: chin.n, r: r * 3, strength: 1, op: 'shave' }, { pts: [jawL.p], n: jawL.n, r: r * 3, strength: 1, op: 'shave' }], { mirror: 'x' });
  const H3 = objectHairOf(normalizeEntry({ ...entry, groom: sh.groom }), pieces, mesh);
  const S3 = H3 ? shellArrays(mesh, H3.G, H3.hf) : null;
  assert.ok(!S3 || grownRoots(S3).length === 0, 'shaved: none left');
});

test('FEAT-422: a hair piece’s hair unchanged when nothing is painted (byte for byte); its zone shaved takes hair off', () => {
  for (const name of ['Hair', 'Long hair']) {
    const { mesh, entry, mid } = hairBust(name);
    const pieces = piecesOf(entry, mesh);
    const g0 = normalizeObjectGroom({ v: 1, h: 0.01 });
    const E0 = normalizeEntry({ ...entry, groom: g0 });
    const G0 = resolveObjectGroom(E0, pieces, mesh);
    const hf0 = objectHairFaces(E0, pieces, mesh);
    const S0 = shellArrays(mesh, G0, hf0), C0 = cardArrays(mesh, G0, hf0, { full: 48 });
    // (the same through objectHairOf, and with a zone made but not painted: no systems, the same arrays)
    const made = setObjectZone(g0, 'beardZone', { base: 'beard', props: { len: 0.02 } });
    for (const g of [g0, made]) {
      const E = normalizeEntry({ ...entry, groom: g });
      const H = objectHairOf(E, pieces, mesh);
      assert.ok(H && !H.hf.systems, 'the hair piece’s own faces');
      assert.deepEqual([...H.hf.triReg], [...hf0.triReg]);
      const S = shellArrays(mesh, H.G, H.hf), C = cardArrays(mesh, H.G, H.hf, { full: 48 });
      for (const k of Object.keys(S0.attrs)) assert.deepEqual([...S.attrs[k][0]], [...S0.attrs[k][0]], `shells ${k}`);
      assert.deepEqual([...S.index], [...S0.index]);
      if (C0) for (const k of Object.keys(C0.attrs)) assert.deepEqual([...C.attrs[k][0]], [...C0.attrs[k][0]], `cards ${k}`);
      else assert.equal(C, null);
    }
    if (name !== 'Hair') continue;
    // (the scalp zone shaved at the top: fewer roots grow; its whole piece is its default)
    const top = objectHairSpot(mesh, 'top');
    const r = objectZoneRadius(mesh);
    const sh = paintObjectZone(g0, 'scalp', [{ pts: [top.p], n: top.n, r, strength: 1, op: 'shave' }], { mirror: false, h: objectZoneCell(mesh, null, r) });
    const H = objectHairOf(normalizeEntry({ ...entry, groom: sh.groom }), pieces, mesh);
    assert.ok(H.hf.systems, 'by the systems now');
    const before = grownRoots(S0).length, after = grownRoots(shellArrays(mesh, H.G, H.hf)).length;
    assert.ok(after < before, `shaved: ${before} → ${after}`);
    // (the shells stay on the hair piece: no triangle's middle below the mesh's)
    const S1 = shellArrays(mesh, H.G, H.hf), pos1 = S1.attrs.position[0];
    for (let i = 0; i < S1.index.length; i += 3) {
      let y = 0;
      for (let q = 0; q < 3; q++) y += pos1[S1.index[i + q] * 3 + 1] / 3;
      assert.ok(y >= mid - 1e-4, 'a shell triangle on the hair piece only');
    }
  }
});

test('FEAT-422: the 🌱 block paints a zone on a bare bust; saved with the object and read back; undo', async () => {
  const { mesh } = bareBust();
  const S = new ModelStore();
  const E0 = await saveDesign(S, mesh, { name: 'Bust' });
  const box = doc.createElement('div');
  doc.body.append(box);
  const lived = [];
  const P = mountObjectsPanel(box, { store: S, objectId: E0.id, onGroomLive: (D) => lived.push(!!D.entry?.groom?.zones) });
  await P.ready;
  P.section('groom');
  const props = P.el.props;
  const block = props.querySelector('[data-id="objHairZones"]');
  assert.ok(block, 'the 🌱 block with no hair piece');
  for (const id of ['objZone', 'objZoneGrow', 'objZoneShave', 'objZoneSize', 'objZoneMirror', 'objZoneUndo', 'objZoneLen', 'objZoneThick', 'objZone-root']) assert.ok(block.querySelector(`[data-id="${id}"]`), id);
  // (a stroke on the chin: the stage's pick gives points and normals in the object's frame)
  const M = P.doc().mesh;
  const chin = objectHairSpot(M, 'chin'), jaw = objectHairSpot(M, 'jawL');
  const zone = P.hairZones().zone;
  assert.equal(zone, 'beardZone', 'a new beard zone by default');
  const cells = P.paintZoneHits([chin, jaw], { op: 'grow', strength: 1 });
  assert.ok(cells > 0, 'painted');
  await P.flush();
  assert.ok(lived.some(Boolean), 'the stage drew it');
  const saved = await S.get(E0.id);
  assert.ok(saved.groom?.zones?.beardZone?.mask, 'saved with the object');
  assert.equal(saved.groom.object, true);
  // (read back: the same zone, the same hair)
  const again = normalizeEntry(JSON.parse(JSON.stringify(saved)));
  assert.equal(again.groom.zones.beardZone.mask, saved.groom.zones.beardZone.mask);
  assert.equal(again.groom.zones.beardZone.h, saved.groom.zones.beardZone.h);
  const H = objectHairOf(again, piecesOf(again, M), M);
  assert.ok(H && H.hf.count > 0, 'it grows when read back');
  const box2 = doc.createElement('div');
  doc.body.append(box2);
  const P2 = mountObjectsPanel(box2, { store: S, objectId: E0.id });
  await P2.ready;
  assert.equal(P2.doc().entry.groom.zones.beardZone.mask, saved.groom.zones.beardZone.mask, 'opened again');
  box2.remove();
  // (its length set in the block; undo takes the last change back, then the stroke)
  P.section('groom');
  const len = P.el.props.querySelector('[data-id="objZoneLen"]');
  len.value = '25';
  len.dispatch('input');
  assert.equal(P.doc().entry.groom.zones.beardZone.len, 0.025);
  assert.ok(P.zoneUndo(true));
  assert.notEqual(P.doc().entry.groom.zones.beardZone.len, 0.025);
  assert.ok(P.zoneUndo(true));
  assert.ok(!P.doc().entry.groom?.zones?.beardZone?.mask, 'the stroke undone');
  assert.ok(P.zoneUndo(false), 'redone');
  assert.ok(P.doc().entry.groom.zones.beardZone.mask);
  box.remove();
});

test('FEAT-422: paintObjectDabs paints the stroke once (no build-up), mirrored on the axis asked', () => {
  const { mesh } = bareBust();
  const chin = objectHairSpot(mesh, 'cheekL');
  const r = objectZoneRadius(mesh), h = objectZoneCell(mesh, null, r);
  const one = paintObjectDabs(null, 'beardZone', [chin], { r, h, strength: 0.5, mirror: false });
  const twice = paintObjectDabs(null, 'beardZone', [chin, chin, chin], { r, h, strength: 0.5, mirror: false });
  assert.equal(one.groom.zones.beardZone.mask, twice.groom.zones.beardZone.mask, 'a cell takes the most a dab gives');
  const mir = paintObjectDabs(null, 'beardZone', [chin], { r, h, strength: 0.5, mirror: 'x' });
  assert.ok(mir.painted > one.painted * 1.5, 'mirrored across x');
});
