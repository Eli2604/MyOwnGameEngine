// WP-E (FEAT-200, code-to-files): the code models that laid prims read library files now (models/primFile.js
// primModel; made by scripts/make<Model>Files.mjs through scripts/primFiles.mjs, whose --check compares them with the old
// builders voxel by voxel). Here: the files' ids (the shaping parameters, the voxel size, a placement's offset between two
// voxels' middles), every listed file there, and the passes putting back what does not shape a model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { MODELS, resolveParams } from '../src/models/index.js';
import { primFileId, primFileNear, yPhase, shapeParams } from '../src/models/primFile.js';
import { PRIM_FILES } from '../src/models/generatedFiles.js';
import { buildScene } from '../src/models/voxelizer.js';

const P = (type, params = {}) => resolveParams(MODELS[type], params);

test('a prim file id: its shaping parameters hashed, its voxel size, its frame\'s offset between two voxels\' middles', () => {
  assert.equal(yPhase(0, 0.5), 0);
  assert.equal(yPhase(2.4, 0.5), 400, 'a camp put 2.4 m up on 0.5 m voxels: 0.4 m over a middle');
  assert.equal(yPhase(1.5, 0.5), 0);
  assert.equal(yPhase(-0.1, 0.25), 150);
  assert.equal(yPhase('auto', 0.25), 0, 'stood on what is there: on a voxel, no offset');
  // (the water works' files retired: their shapes are layouts with parameters now, test/waterStructures.test.js)
  const def = { free: ['dust'], params: MODELS.dustyAltar.params };
  const a = primFileId('dustyAltar', P('dustyAltar', { dust: 1 }), def, 0.1), b = primFileId('dustyAltar', P('dustyAltar', { dust: 3 }), def, 0.1);
  assert.equal(a, b, 'a free parameter does not change the file');
  assert.notEqual(a, primFileId('dustyAltar', P('dustyAltar', { size: 8 }), def, 0.1));
  assert.match(a, /^generated\/dustyAltar\/[0-9a-f]{8}-h10$/);
  assert.match(primFileId('dustyAltar', P('dustyAltar'), def, 0.5, 2.4), /-h50-y400$/);
  assert.deepEqual(Object.keys(shapeParams({ a: 1, b: 2, c: 'x' }, { free: ['b'], flags: ['c'], params: { a: {}, b: {}, c: {} } })), ['a', 'c']);
  assert.equal(shapeParams({ c: 'zone' }, { flags: ['c'], params: { c: {} } }).c, true, 'a flag shapes it only by being set');
});

test('every listed prim file is in the library; a size not made for reads the nearest', () => {
  assert.ok(PRIM_FILES.length > 40, `${PRIM_FILES.length} files`);
  for (const id of PRIM_FILES) assert.ok(existsSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url)), id);
  const def = { free: MODELS.waystone.free, flags: MODELS.waystone.flags, params: MODELS.waystone.params };
  const at25 = primFileNear('waystone', P('waystone'), def, 0.25);
  assert.ok(at25 && at25.endsWith('-h25'));
  assert.equal(primFileNear('waystone', P('waystone'), def, 0.3), at25, 'none at 0.3 m: the 0.25 m one, voxelized again');
});

test('the passes put back what does not shape a model: water, doors, a frigate at sea, the fair\'s soft bodies', () => {
  const shut = MODELS.castle.build(P('castle', { portcullisDown: true, gateOpen: false }), { h: 0.35 });
  assert.equal(shut.prims.find((q) => q.door === 'portcullis').doorOpen, false);
  assert.equal(shut.prims.find((q) => q.door === 'castle gate').doorOpen, false);
  const open = MODELS.castle.build(P('castle'), { h: 0.35 });
  assert.equal(open.prims.find((q) => q.door === 'castle gate').doorOpen, true);
  const sea = MODELS.frigate.build(P('frigate', { hull: false, nation: 'britain' }), { h: 0.5 });
  assert.equal(sea.prims.length, 0, 'at sea she lays nothing, no file read');
  assert.equal(sea.props[0].params.nation, 'britain');
  const fair = MODELS.fairground.build(P('fairground', { balloons: 3, carried: false }), { h: 0.15 });
  assert.equal(fair.softs.filter((s) => s.prop === 'bunch').length, 3);
  assert.equal(fair.enemies.length, 0);
  const altar = MODELS.dustyAltar.build(P('dustyAltar', { map: false, webs: false, dust: 5 }), { h: 0.1 });
  assert.deepEqual([altar.webs.length, altar.props.length, altar.dustCovers[0].mm, altar.dustCovers[0].under.length], [0, 0, 5, 0]);
});

test('a model read from its file lays voxels in a world, put up off the ground or not', () => {
  const count = (y) => {
    const { world: w } = buildScene({ world: { size: [8, 8, 8], h: 0.25, ground: 'none' }, objects: [{ type: 'tipFrame', params: {}, x: 4, z: 4, ...(y != null ? { y } : {}) }] });
    let n = 0;
    for (let i = 0; i < w.mat.length; i++) if (w.mat[i]) n++;
    return n;
  };
  // (the tipping trough's frame: a layout with parameters now, FEAT-235 W2; its voxels its old builder's and its file's)
  assert.equal(count(), 22, 'the tipping trough\'s frame: 22 voxels, as its old builder');
  assert.equal(count(1), 22);
});
