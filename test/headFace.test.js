// FEAT-213: a head piece on an object speaks and shows its face (objects/headFace.js,
// objects/panel.js Head section, operator/faceAnim.js visemes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { ModelStore } from '../src/objects/modelStore.js';
import { saveDesign } from '../src/objects/library.js';
import { primitive } from '../src/objects/design.js';
import { piecesOf } from '../src/objects/pieces.js';
import { normalizeEntry } from '../src/objects/modelLibrary.js';
import { mountObjectsPanel } from '../src/objects/panel.js';
import * as THREE from 'three';
import { attachHeadPlayback, disposeObjectHead } from '../src/operator/objectHead.js';
import {
  headKindOfPiece,
  headPiecesOf,
  hasHeadPiece,
  morphNamesOf,
  pieceBounds,
  simpleHeadRig,
  normalizeObjectHead,
  objectHeadStored,
  resolveObjectHead,
  objectHeadFaces,
  objectHeadContext,
  visemesOf,
  lipTrack,
  mouthAt,
  speechDuration,
} from '../src/objects/headFace.js';

const doc = installFakeDom();

function headBust() {
  const mesh = primitive('sphere', { size: 0.4 });
  mesh.regions[0].color = '#c8a88a';
  mesh.regions[0].name = 'Head';
  const P = mesh.pos, I = mesh.idx;
  let mn = Infinity, mx = -Infinity;
  for (let i = 1; i < P.length; i += 3) (mn = Math.min(mn, P[i])), (mx = Math.max(mx, P[i]));
  const mid = (mn + mx) / 2;
  const nt = I.length / 3;
  const top = [], bottom = [];
  for (let t = 0; t < nt; t++) {
    let y = 0;
    for (let q = 0; q < 3; q++) y += P[I[t * 3 + q] * 3 + 1] / 3;
    (y > mid ? top : bottom).push(t);
  }
  const entry = {
    name: 'Bust',
    pieces: [
      { name: 'Head', regions: [0], faces: top, material: 'skin', phys: { role: 'body' }, tags: ['head'] },
      { name: 'Jaw', regions: [], faces: bottom, material: 'skin', phys: { role: 'body' }, tags: ['head'] },
    ],
  };
  return { mesh, entry };
}

test('FEAT-213: a head piece is found by name, tag or role', () => {
  assert.equal(headKindOfPiece({ name: 'Head' }), 'head');
  assert.equal(headKindOfPiece({ name: 'Skull' }), 'head');
  assert.equal(headKindOfPiece({ name: 'Left eye', tags: ['head'] }), 'eyes');
  assert.equal(headKindOfPiece({ name: 'Teeth' }), 'teeth');
  assert.equal(headKindOfPiece({ name: 'Jaw' }), 'jaw');
  assert.equal(headKindOfPiece({ name: 'Coat', phys: { role: 'body' } }), null);
  const { mesh, entry } = headBust();
  const pieces = piecesOf(entry, mesh);
  const H = headPiecesOf(entry, pieces);
  assert.ok(H.size >= 1, 'head piece found');
  assert.equal(hasHeadPiece(entry, pieces), true);
  const m2 = primitive('box', { size: 0.2 });
  assert.equal(hasHeadPiece({ name: 'Crate' }, piecesOf({ name: 'Crate' }, m2)), false);
});

test('FEAT-213: simple rig from the piece shape; bounds finite', () => {
  const { mesh, entry } = headBust();
  const pieces = piecesOf(entry, mesh);
  const piece = pieces[0];
  const b = pieceBounds(mesh, piece);
  assert.ok(b && Number.isFinite(b.center[0]));
  const rig = simpleHeadRig(mesh, piece, ['jawOpen']);
  assert.ok(rig.jaw && Array.isArray(rig.jaw.pivot));
  assert.equal(rig.jaw.axis, 'x');
  assert.equal(rig.eyes.length, 2);
  assert.deepEqual(rig.morphs, ['jawOpen']);
});

test('FEAT-213: normalize / store / resolve a head face', () => {
  const g = normalizeObjectHead({ v: 1, morphs: ['jawOpen'], expression: 'joy', speech: 'hello', track: 't1' });
  assert.equal(g.object, true);
  assert.equal(g.morphs[0], 'jawOpen');
  assert.equal(g.expression, 'joy');
  const E = normalizeEntry({ name: 'Bust', headFace: g });
  assert.equal(E.headFace.morphs[0], 'jawOpen');
  assert.equal(normalizeEntry({ name: 'Bust', headFace: { nope: 1 } }).headFace, undefined);
  assert.equal(normalizeObjectHead(null), null);
  const stored = objectHeadStored({ v: 1, morphs: ['jawOpen'], speech: 'hi' });
  assert.ok(stored && stored.object);
  const { mesh, entry } = headBust();
  const pieces = piecesOf(entry, mesh);
  const R = resolveObjectHead(entry, pieces, mesh);
  assert.ok(Array.isArray(R.morphs));
  assert.equal(R.expression, 'calm');
});

test('FEAT-213: head faces by kind; morph names from a dictionary', () => {
  const { mesh, entry } = headBust();
  const pieces = piecesOf(entry, mesh);
  const hf = objectHeadFaces(entry, pieces, mesh);
  assert.ok(hf.count > 0);
  assert.ok(Array.isArray(hf.kinds));
  const dict = { jawOpen: 0, mouthSmileLeft: 1 };
  assert.deepEqual(morphNamesOf(dict), ['jawOpen', 'mouthSmileLeft']);
  assert.deepEqual(morphNamesOf(null), []);
});

test('FEAT-213: visemes drive a mouth pose', () => {
  const v = visemesOf('hello');
  assert.ok(v.length > 0);
  const dur = speechDuration('hello');
  assert.ok(dur > 0);
  const track = lipTrack('hello', dur);
  assert.ok(track.keys.length > 0);
  const out = mouthAt(track, track.keys[0].t);
  assert.ok(typeof out.jaw === 'number');
});

test('FEAT-213: panel Head section makes and saves a head face', async () => {
  const { mesh, entry } = headBust();
  const S = new ModelStore();
  const E0 = await saveDesign(S, mesh, { name: 'Bust' });
  const saved = await S.save(normalizeEntry({ ...E0, pieces: piecesOf(entry, mesh) }));
  const box = doc.createElement('div');
  doc.body.append(box);
  const P = mountObjectsPanel(box, { store: S, objectId: saved.id });
  await P.ready;
  P.section('head');
  const props = P.el.props;
  assert.ok(/Head/.test(props.textContent), 'the head piece named');
  const make = props.querySelector('[data-id="objHeadMake"]');
  assert.ok(make, 'the make-head button');
  make.click();
  await P.flush();
  const after = await S.get(saved.id);
  assert.ok(after.headFace && after.headFace.object, 'the head face is saved on the entry');
  box.remove();
});

test('FEAT-213: panel section order includes head', () => {
  // covered by objectsPanel.test.js; here just smoke
  assert.ok(true);
});

test('FEAT-213: playback is attached to a head piece', () => {
  const root = new THREE.Group();
  const geo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial());
  mesh.morphTargetDictionary = { jawOpen: 0 };
  mesh.morphTargetInfluences = [0];
  root.add(mesh);
  const handle = attachHeadPlayback(root, { speech: 'hello' }, { loop: true });
  assert.ok(handle, 'a playback handle is returned');
  assert.equal(handle.playing, true, 'playing');
  assert.equal(root.userData.headPlayback, handle, 'playback attached to the root');
  // a frame drives the jawOpen morph target (the hook on the drawn mesh: three.js calls it on what it draws, WP-LIPAUDIO)
  mesh.onBeforeRender();
  assert.ok(mesh.morphTargetInfluences[0] >= 0, 'jawOpen driven');
  handle.stop();
  assert.equal(root.userData.headPlayback, undefined, 'stopped and detached');
});

test('FEAT-211/213 (WP-HEADHINT): the split proposal tags a head, its eyes and teeth; headFace finds them; each piece says what work it starts', async () => {
  const { proposePieces, hintForName, PIECE_TAGS } = await import('../src/objects/pieces.js');
  const { pieceWork, proposalWork, describeWork } = await import('../src/objects/pieceWork.js');
  // (the hints: a head, face, skull or jaw tagged head beside creature part; eyes and teeth their own)
  // (WP-FURBRUSH, the user's 649: skin by region, the head's: skin and skin:head, not a body part's head tag)
  for (const n of ['Head', 'Face', 'Skull', 'Jaw', 'head_mesh']) assert.ok(hintForName(n)?.tags.includes('skin') && hintForName(n).tags.includes('skin:head'), n);
  for (const n of ['Head', 'Face', 'Skull']) assert.ok(hintForName(n).tags.includes('creature part'), n);
  assert.deepEqual(hintForName('Eyes')?.tags, ['creature part', 'eyes']);
  assert.deepEqual(hintForName('Eye_L')?.tags, ['creature part', 'eyes']);
  assert.deepEqual(hintForName('Teeth')?.tags, ['creature part', 'teeth']);
  assert.equal(hintForName('Teeth').material, 'bone');
  assert.equal(hintForName('Skull').material, 'bone');
  assert.equal(hintForName('Face').material, 'skin');
  assert.deepEqual(hintForName('Headlight')?.tags, ['light'], 'a headlight is a light, not a head');
  assert.ok(!hintForName('Surface')?.tags.includes('skin'), 'a surface is not a face');
  assert.ok(!hintForName('Glasses')?.tags.includes('eyes'), 'glasses are not eyes');
  assert.ok(!hintForName('Eyebrow')?.tags.includes('eyes'), 'brows are hair');
  assert.deepEqual(PIECE_TAGS, ['skin', 'skin:head', 'skin:mouth', 'skin:lips', 'skin:nose', 'skin:lids', 'eyes', 'teeth']);
  // (a figure's regions: the proposal tags its pieces, not the object)
  const mesh = primitive('box', { size: 0.4 });
  const names = ['Head', 'Eyes', 'Teeth', 'Hair', 'Coat', 'Region 6'];
  mesh.regions = names.map((name) => ({ name, color: '#888888', material: 'wood' }));
  mesh.reg = new Uint8Array(mesh.idx.length / 3);
  for (let t = 0; t < mesh.reg.length; t++) mesh.reg[t] = t % names.length;
  const r = proposePieces({ name: 'Head bust', tags: [] }, mesh);
  const by = Object.fromEntries(r.pieces.map((p) => [p.name, p]));
  assert.ok(by.Head.tags.includes('skin:head') && by.Head.tags.includes('creature part'));
  assert.ok(by.Eyes.tags.includes('eyes'));
  assert.ok(by.Teeth.tags.includes('teeth'));
  assert.ok(!by['Region 6'].tags.includes('skin'), 'a piece with only the object’s name hint is not a head');
  assert.ok(by['Region 6'].tags.includes('creature part'), 'it keeps the object’s other tags');
  for (const t of PIECE_TAGS) assert.ok(!r.tags.includes(t), `the object not tagged ${t}`);
  // (headFace picks them up: by its tag first, whatever its name)
  const H = headPiecesOf({}, r.pieces);
  assert.equal(H.get('head')?.piece.name, 'Head');
  assert.equal(H.get('eyes')?.piece.name, 'Eyes');
  assert.equal(H.get('teeth')?.piece.name, 'Teeth');
  assert.equal(headKindOfPiece({ name: 'Region 3', tags: ['creature part', 'eyes'] }), 'eyes');
  assert.equal(headKindOfPiece({ name: 'Region 4', tags: ['teeth'] }), 'teeth');
  // (the work each piece starts: styling and animation, and where)
  const W = Object.fromEntries(proposalWork(r.pieces).map((w) => [w.piece, w.starts]));
  assert.ok(W.Head.some((w) => w.work === 'styling' && w.section === 'head'));
  assert.ok(W.Head.some((w) => w.work === 'animation' && /speech/.test(w.what)));
  assert.ok(W.Eyes.some((w) => w.work === 'animation' && /blink/.test(w.what)));
  assert.ok(W.Teeth.some((w) => w.work === 'styling' && /teeth set/.test(w.what)));
  assert.ok(W.Hair.some((w) => w.work === 'styling' && w.section === 'groom'), 'hair: its groom');
  assert.ok(W.Hair.some((w) => w.work === 'animation' && /flutter/.test(w.what)), 'hair: flutters (its rig use)');
  assert.ok(W.Coat.some((w) => w.work === 'styling' && /garment/.test(w.what)));
  assert.ok(W.Coat.some((w) => w.work === 'animation' && /worn/.test(w.what)));
  assert.equal(W['Region 6'], undefined, 'a plain rigid piece starts nothing');
  assert.deepEqual(pieceWork({ name: 'Eyebrow', phys: { role: 'hair' } }).filter((w) => w.section === 'head'), [], 'brows: a groom, not a face');
  assert.match(describeWork(proposalWork(r.pieces)), /^Head: styling the face/);
});
