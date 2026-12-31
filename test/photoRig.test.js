// A person from a picture (FEAT-166, WP-H): rigged only when asked (📦 Objects › Physics › 🧍 Rig as a person, or the
// assistant's objectMotion { rig: "person" }), never by itself on import (MediaPipe comes from its CDN). One path: the
// photo's pose when the model was made from one in this session (its cut-out kept in memory only), else its 3D model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { modelStore } from '../src/objects/modelStore.js';
import { saveDesign, startMesh } from '../src/objects/library.js';
import { mountObjectsPanel } from '../src/objects/panel.js';
import { PHOTO_LM } from '../src/objects/humanFit.js';
import { unregisterEntry, libraryEntries } from '../src/objects/modelLibrary.js';

const doc = installFakeDom();
const PNG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);

/** A standing person's landmarks in a picture (all seen): 33 [x, y, visibility]. */
function standingPose(vis = 1) {
  const at = { nose: [0.5, 0.1], earL: [0.53, 0.09], earR: [0.47, 0.09], shoulderL: [0.6, 0.22], shoulderR: [0.4, 0.22], elbowL: [0.63, 0.38], elbowR: [0.37, 0.38], wristL: [0.64, 0.52], wristR: [0.36, 0.52], pinkyL: [0.645, 0.55], pinkyR: [0.355, 0.55], indexL: [0.64, 0.56], indexR: [0.36, 0.56], hipL: [0.56, 0.52], hipR: [0.44, 0.52], kneeL: [0.56, 0.72], kneeR: [0.44, 0.72], ankleL: [0.56, 0.92], ankleR: [0.44, 0.92], heelL: [0.56, 0.94], heelR: [0.44, 0.94], toeL: [0.56, 0.96], toeR: [0.44, 0.96] };
  const lm = Array.from({ length: 33 }, () => [0.5, 0.5, 0]);
  for (const [k, i] of Object.entries(PHOTO_LM)) lm[i] = [...at[k], vis];
  return { lm, box: [0.3, 0.05, 0.7, 0.98], aspect: 1 };
}
const until = async (f) => {
  for (let i = 0; i < 300 && !(await f()); i++) await new Promise((r) => setTimeout(r, 10));
};

test('🧍 Rig as a person: from the 3D model without a photo; from the photo’s pose with this session’s cut-out; one step of the undo', async () => {
  // (the page's store: the rig reads the model's files from it, render/importedModels.js)
  const S = modelStore();
  const E = await saveDesign(S, startMesh('box'), { name: 'Pirate' });
  const asked = [];
  const root = doc.createElement('div');
  doc.body.append(root);
  const P = mountObjectsPanel(root, { store: S, objectId: E.id, subjectPose: async (bytes) => (asked.push(bytes.length), standingPose()) });
  await P.ready;
  P.section('physics');
  const q = (id) => P.el.props.querySelector(`[data-id="${id}"]`);
  const status = () => P.el.list.querySelector('[data-id="objStatus"]')?.textContent;
  // no photo (a reloaded object): the button says it rigs from the 3D model, and does
  assert.match(q('objRigPerson').textContent, /from the 3D model/);
  q('objRigPerson').click();
  await until(async () => (await S.get(E.id)).rig);
  assert.equal((await S.get(E.id)).rig?.kind, 'human', `rigged as a person (${status()})`);
  assert.equal((await S.get(E.id)).rig.photo, undefined, 'no photo: its joints from the mesh');
  assert.equal(asked.length, 0, 'no pose read');
  P.undo();
  await until(async () => !(await S.get(E.id)).rig);
  assert.equal((await S.get(E.id)).rig, undefined, 'undone: not rigged');
  // made from a photo in this session: its cut-out in memory only (nothing saved with the object)
  P.cutouts.set(E.id, PNG);
  assert.ok(!(await S.get(E.id)).files.some((f) => /\.png$/.test(f.name)), 'no picture saved with it');
  P.section('materials');
  P.section('physics');
  assert.match(q('objRigPerson').textContent, /from the photo/);
  q('objRigPerson').click();
  await until(async () => (await S.get(E.id)).rig);
  assert.equal(asked.length, 1, 'the pose read on the click');
  const R = (await S.get(E.id)).rig;
  assert.equal(R?.kind, 'human', `rigged as a person (${status()})`);
  assert.ok(R.photo, 'its joints from the photo kept on the rig');
  // the photo shows no whole person: rigged from the 3D model, said why
  const P2 = mountObjectsPanel(doc.createElement('div'), { store: S, objectId: E.id, subjectPose: async () => standingPose(0.1) });
  await P2.ready;
  P2.cutouts.set(E.id, PNG);
  const r2 = await P2.rigPerson(E.id);
  assert.equal(r2.from, 'mesh');
  assert.match(r2.summary, /3D model \(not a whole person in the photo\)/);
  await P.flush();
  for (const e of libraryEntries()) unregisterEntry(e.id);
});

test('a model from a photo never runs the pose or the rig by itself, and saves no picture (FEAT-166)', () => {
  const src = readFileSync(new URL('../src/objects/panel.js', import.meta.url), 'utf8');
  const a = src.indexOf('async function modelFromPhoto(');
  const b = src.indexOf('\n  async function makeFromPhoto(', a);
  assert.ok(a > 0 && b > a);
  const body = src.slice(a, b);
  assert.doesNotMatch(body, /detectPhotoPose|poseOfPicture|rigObject|rigPerson|putFiles|subject\.png/);
  assert.match(body, /cutouts\.set/, 'its cut-out kept in memory for the click');
});
