// A person from a picture (FEAT-166, WP-H): the model's cut-out kept with it, and its auto-rig run only on a click
// (📦 Objects › Physics › 🧍 Rig from the photo), never by itself on import (MediaPipe comes from its CDN).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { ModelStore, modelStore } from '../src/editor/modelStore.js';
import { saveDesign, startMesh, PHOTO_FILE, hasSubjectPhoto, keepSubjectPhoto, subjectPhoto } from '../src/objects/library.js';
import { mountObjectsPanel } from '../src/objects/panel.js';
import { PHOTO_LM } from '../src/objects/humanFit.js';
import { unregisterEntry, libraryEntries } from '../src/models/modelLibrary.js';

const doc = installFakeDom();
const PNG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);

/** A standing person's landmarks in a picture (all seen): 33 [x, y, visibility]. */
function standingPose() {
  const at = { nose: [0.5, 0.1], earL: [0.53, 0.09], earR: [0.47, 0.09], shoulderL: [0.6, 0.22], shoulderR: [0.4, 0.22], elbowL: [0.63, 0.38], elbowR: [0.37, 0.38], wristL: [0.64, 0.52], wristR: [0.36, 0.52], pinkyL: [0.645, 0.55], pinkyR: [0.355, 0.55], indexL: [0.64, 0.56], indexR: [0.36, 0.56], hipL: [0.56, 0.52], hipR: [0.44, 0.52], kneeL: [0.56, 0.72], kneeR: [0.44, 0.72], ankleL: [0.56, 0.92], ankleR: [0.44, 0.92], heelL: [0.56, 0.94], heelR: [0.44, 0.94], toeL: [0.56, 0.96], toeR: [0.44, 0.96] };
  const lm = Array.from({ length: 33 }, () => [0.5, 0.5, 0]);
  for (const [k, i] of Object.entries(PHOTO_LM)) lm[i] = [...at[k], 1];
  return { lm, box: [0.3, 0.05, 0.7, 0.98], aspect: 1 };
}

test('the cut-out picture kept with its object, and kept when it is saved as a design again', async () => {
  const S = new ModelStore();
  const E = await saveDesign(S, startMesh('box'), { name: 'Pirate' });
  assert.equal(hasSubjectPhoto(E), false);
  assert.equal(await subjectPhoto(S, E.id), null);
  const kept = await keepSubjectPhoto(S, E.id, PNG);
  assert.ok(hasSubjectPhoto(kept));
  assert.equal(kept.files.find((f) => f.name === PHOTO_FILE).type, 'image/png');
  assert.deepEqual([...(await subjectPhoto(S, E.id))], [...PNG]);
  const again = await saveDesign(S, startMesh('box'), { entry: kept });
  assert.ok(hasSubjectPhoto(again), 'still listed after a save');
  assert.deepEqual([...(await subjectPhoto(S, E.id))], [...PNG], 'and its bytes kept');
  for (const e of libraryEntries()) unregisterEntry(e.id);
});

test('🧍 Rig from the photo: shown only for an object with its picture; the pose read on the click, the skeleton fitted, one step of the undo', async () => {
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
  assert.equal(q('objRigPhoto'), null, 'no picture: no button');
  await keepSubjectPhoto(S, E.id, PNG);
  await P.select(E.id);
  P.section('physics');
  assert.ok(q('objRigPhoto'), 'its picture kept: the button');
  assert.equal(asked.length, 0, 'nothing detected before the click');
  q('objRigPhoto').click();
  for (let i = 0; i < 300 && !(await S.get(E.id)).rig; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(asked.length, 1, 'the pose read on the click');
  const R = (await S.get(E.id)).rig;
  assert.equal(R?.kind, 'human', `rigged as a person (${P.el.list.querySelector('[data-id="objStatus"]')?.textContent})`);
  assert.ok(R.photo, 'its joints from the photo kept on the rig');
  P.undo();
  for (let i = 0; i < 40 && (await S.get(E.id)).rig; i++) await new Promise((r) => setTimeout(r, 5));
  assert.equal((await S.get(E.id)).rig, undefined, 'undone: not rigged');
  // no whole person: said, not rigged
  const P2 = mountObjectsPanel(doc.createElement('div'), { store: S, objectId: E.id, subjectPose: async () => ({ ...standingPose(), lm: standingPose().lm.map(([x, y]) => [x, y, 0.1]) }) });
  await P2.ready;
  await assert.rejects(P2.rigFromPhoto(E.id), /Not a whole person/);
  await P.flush();
  for (const e of libraryEntries()) unregisterEntry(e.id);
});

test('a model from a photo never runs the pose or the rig by itself (FEAT-166: only on the button)', () => {
  const src = readFileSync(new URL('../src/objects/panel.js', import.meta.url), 'utf8');
  const a = src.indexOf('async function modelFromPhoto(');
  const b = src.indexOf('\n  async function makeFromPhoto(', a);
  assert.ok(a > 0 && b > a);
  const body = src.slice(a, b);
  assert.doesNotMatch(body, /detectPhotoPose|poseOfPicture|rigObject|rigFromPhoto/);
  assert.match(body, /keepSubjectPhoto/, 'its cut-out kept for the click');
});
