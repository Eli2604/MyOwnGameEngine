// The models whose definition is a file (FEAT-200, WP-MODELFILES): public/library/models/<model>.json, read by
// src/files/modelFiles.js, made models by src/models/fileModel.js; no src/models/<model>.js of their own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { MODELS, resolveParams } from '../src/models/index.js';
import { MODEL_DEFS } from '../src/files/modelFiles.js';
import { cenoteStamp } from '../src/world/gen/terrain/cenote.js';
import { cenoteFeature } from '../src/models/island.js';

const ROOT = new URL('../', import.meta.url);

test('the catacombs, the catapult and the church: model files, no code of their own', () => {
  for (const m of ['catacombs', 'catapult', 'church']) {
    assert.ok(MODEL_DEFS[m], `${m}: its model file is read`);
    assert.ok(!existsSync(new URL(`src/models/${m}.js`, ROOT)), `${m}: no src/models/${m}.js`);
    assert.equal(MODELS[m].label, MODEL_DEFS[m].label);
    assert.deepEqual(MODELS[m].params, MODEL_DEFS[m].params, `${m}: the editor's parameters are the file's`);
  }
  assert.ok(!existsSync(new URL('src/models/cenote.js', ROOT)), 'the cenote is a terrain feature, not a model');
});

test('the catapult: its crew, its brazier and its record from its hooks', () => {
  const M = MODELS.catapult;
  const b = M.build(resolveParams(M, { power: 6000, interval: 28, side: 'blue' }), { h: 0.25 });
  assert.equal(b.enemies.length, 6);
  assert.deepEqual(b.enemies.map((e) => e.catapultCrew.role), ['winder', 'winder', 'loader', 'torch', 'commander', 'release']);
  assert.ok(b.enemies.every((e) => e.side === 'blue' && e.loadout === 'unarmed'));
  assert.equal(b.heaters.filter((q) => q.kind === 'brazier').length, 1, 'the brazier lit beside it');
  assert.equal(b.catapult.power, 6000);
  assert.deepEqual(b.catapult.brazier, [2.4, 0.9, -2.6]);
  const quiet = M.build(resolveParams(M, { crew: false }), { h: 0.25 });
  assert.equal(quiet.enemies.length, 0);
});

test('the catacombs\' stairs and the church\'s crypt lead where the placement says', () => {
  const C = MODELS.catacombs;
  assert.ok(C.build(resolveParams(C, { exitTo: 'island' }), { h: 0.2 }).portals.every((q) => q.to === 'island'));
  assert.equal(C.build(resolveParams(C, {}), { h: 0.2 }).portals.length, 0);
  const K = MODELS.church;
  const k = K.build(resolveParams(K, { crypt: 'catacombs' }), { h: 0.4 });
  assert.ok(k.portals.length && k.portals.every((q) => q.to === 'catacombs'));
  assert.ok(k.heaters.length >= 2 && k.props[0]?.type === 'church');
  assert.equal(K.build(resolveParams(K, {}), { h: 0.4 }).portals.length, 0);
});

test('a parameter set without a baked file: the editor is told it needs a bake and the command', () => {
  const C = MODELS.catacombs;
  assert.match(C.fileStatus(resolveParams(C, {}), 0.2), /^generated\/catacombs\//);
  assert.match(C.fileStatus(resolveParams(C, { cellsX: 5 }), 0.2), /needs a bake.*tools\/authoring\/primFiles\.mjs catacombs/);
});

test('the cenote: a terrain feature, its numbers in src/files/rules/cenote.json', () => {
  const R = JSON.parse(readFileSync(new URL('src/files/rules/cenote.json', ROOT), 'utf8'));
  const p = resolveParams(MODELS.island, { width: 44, depth: 40, seaLevel: 6, cenote: true });
  const ground = (x, z) => 7 + Math.sin(x * 0.3);
  const c = cenoteStamp(cenoteFeature(p, 22, 20), { h: 0.25, sea: 6, W: 22, D: 20, ground });
  assert.equal(c.record.width, R.width);
  assert.equal(c.record.roof, Math.floor((6 - R.roof) / 0.25 + 1e-6) * 0.25);
  assert.equal(c.prims.length, 2, 'the bell and the passage carved');
});
