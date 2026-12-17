// PLAN3 HH (`rigTuning`, FEAT-206 R2): the rig files are found by the folder's index (public/examples/rigs/index.json),
// not imported by the code: a new kind is a file and a line. A scene object names its rig file and driver; a model may
// name its kind's default; the rig reaches the model's build (models/voxelizer.js placeObject).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  RIG_FILE_NAMES, ITEM_RIG_FILES, readRigIndex, loadRigFiles, rigRef, sceneObjectRig, registerRigDriver, rigDriver, rigFileOfItem, servedBase, rigFile,
} from '../src/rig/rigFiles.js';

const DIR = new URL('../public/examples/rigs/', import.meta.url);
const INDEX = JSON.parse(readFileSync(new URL('index.json', DIR), 'utf8'));

test('the index lists every rig file of the folder, once, and the code imports none of them', () => {
  const files = readdirSync(DIR).filter((f) => f.endsWith('.rig.json')).map((f) => f.replace(/\.rig\.json$/, ''));
  assert.deepEqual([...INDEX.files].sort(), files.sort());
  assert.equal(new Set(INDEX.files).size, INDEX.files.length, 'no file twice');
  assert.deepEqual(RIG_FILE_NAMES, INDEX.files, 'read in the index order');
  const src = readFileSync(new URL('../src/rig/rigFiles.js', import.meta.url), 'utf8');
  assert.ok(!/import .*\.rig\.json/.test(src), 'no static import of a rig file');
  // the items: each names a rig that is there
  for (const [item, [file, id]] of Object.entries(ITEM_RIG_FILES)) assert.ok(rigFile(file)?.rigs?.[id], `${item}: ${file}#${id}`);
  assert.equal(rigFileOfItem('tank').file, 'tank');
});

test('a bad index is refused with its reason; loading again gives the same files', async () => {
  assert.throws(() => readRigIndex({ kind: 'x', files: [] }), /Not a rig index/);
  assert.throws(() => readRigIndex({ kind: 'fireSim.rigIndex', files: 'dragon' }), /lists its files/);
  assert.throws(() => readRigIndex({ kind: 'fireSim.rigIndex', files: [], items: { a: 'nohash' } }), /not file#rig/);
  const before = RIG_FILE_NAMES.slice();
  await loadRigFiles();
  assert.deepEqual(RIG_FILE_NAMES, before);
});

test('the page base: the document’s, or a module worker’s address less /src/… or /assets/…', () => {
  assert.equal(servedBase('http://localhost:5173/src/sim/prebuild.worker.js?worker_file&type=module'), 'http://localhost:5173/');
  assert.equal(servedBase('https://host/game/assets/prebuild.worker-a1b2.js'), 'https://host/game/');
});

test('a rig named by data: file#rig, file, { file, rig, driver }; a scene object’s own or its model’s; drivers by name', () => {
  assert.equal(rigRef('door#door').rig.label, 'Door');
  assert.equal(rigRef('door').id, 'door', 'the file’s first rig');
  assert.equal(rigRef({ file: 'cranes', rig: 'straddleCarrier' }).id, 'straddleCarrier');
  assert.equal(rigRef('nope#x'), null);
  assert.equal(rigRef('door#nope'), null);
  const inline = rigRef({ id: 'mine', tuning: { a: 1 } });
  assert.equal(inline.file, null);
  assert.equal(inline.rig.tuning.a, 1);
  // a scene object names its rig and driver; else its model's default
  const model = { rig: 'door#door' };
  assert.equal(sceneObjectRig({ type: 'x' }, model).id, 'door');
  assert.equal(sceneObjectRig({ type: 'x', rig: 'cranes#stsCrane' }, model).id, 'stsCrane');
  assert.equal(sceneObjectRig({ type: 'x', rig: 'door#door', driver: 'swing' }, model).driver, 'swing');
  assert.equal(sceneObjectRig({ type: 'x' }, {}), null);
  const D = registerRigDriver('hhProbe', { step: () => 1 });
  assert.equal(rigDriver('hhProbe'), D);
  assert.equal(rigDriver({ driver: 'hhProbe' }), D);
  assert.equal(rigDriver({ rig: { driver: 'hhProbe' } }), D);
  assert.equal(rigDriver('none'), null);
});

test('a scene object’s rig reaches its model’s build (placeObject)', async () => {
  const { MODELS } = await import('../src/models/index.js');
  const { buildScene } = await import('../src/models/voxelizer.js');
  const seen = [];
  MODELS.hhRigProbe = { label: 'probe', params: {}, rig: 'door#door', build: (p, ctx) => (seen.push(ctx.rig), { prims: [] }) };
  try {
    buildScene({ world: { size: [4, 3, 4], h: 0.5 }, objects: [{ type: 'hhRigProbe', x: 1, z: 1 }, { type: 'hhRigProbe', x: 2, z: 2, rig: 'cranes#stsCrane', driver: 'crane' }] });
  } finally {
    delete MODELS.hhRigProbe;
  }
  assert.equal(seen.length, 2);
  assert.equal(seen[0].id, 'door');
  assert.equal(seen[1].id, 'stsCrane');
  assert.equal(seen[1].driver, 'crane');
});
