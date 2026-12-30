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

/* ---- stage 4 (WP-MODELFILES4): the placements of records, no voxels ---- */

const RECORDS = ['gravityZone', 'timeZone', 'weatherZone', 'windJet', 'windHose', 'waterVortex', 'teaCup', 'flowerBed', 'groundCover', 'spikeStrip', 'looseProps', 'jetFlight', 'spiderWeb', 'monkeys', 'apes', 'giantSpider', 'kraken', 'submarine', 'dragon', 'climber', 'throwPair', 'wallRunner', 'fightPair', 'actor', 'campPatrol', 'furniturePiece', 'livingRoom'];
const built = (m, given = {}, h = 0.1) => MODELS[m].build(resolveParams(MODELS[m], given), { h });

test('the 27 placements of records: model files with a records shape, no code of their own, nothing laid but their records', () => {
  for (const m of RECORDS) {
    assert.equal(MODEL_DEFS[m]?.shape?.kind, 'records', `${m}: its model file, shape records`);
    assert.ok(!existsSync(new URL(`src/models/${m}.js`, ROOT)), `${m}: no src/models/${m}.js`);
    assert.equal(MODELS[m].label, MODEL_DEFS[m].label);
    if (m !== 'livingRoom') assert.deepEqual(built(m).prims, [], `${m}: no voxels`);
  }
  assert.ok(MODELS.flowerBed.hidden && MODELS.groundCover.hidden, 'the vegetation\'s own: hidden from the palette');
  assert.ok(!MODELS.teaCup.hidden);
  // (its options from a named list, a parameter set shared with code)
  assert.ok(MODELS.submarine.params.nation.options.includes('britain'));
  assert.ok(MODELS.jetFlight.params.formation.options.includes('fingerFour'));
  assert.ok(MODELS.furniturePiece.params.kind.options.includes('chair') && !MODELS.furniturePiece.params.kind.options.includes('book'));
  assert.ok(MODELS.campPatrol.params.patrolPath && MODELS.campPatrol.params.leash, 'the patrol\'s drawn path and area (ai/patrol.js)');
});

test('records: a zone is its parameters, a troop its prop, a stirrer and its crates', () => {
  const g = built('gravityZone', { strength: 1.6 });
  assert.deepEqual(g.gravityZone, resolveParams(MODELS.gravityZone, { strength: 1.6 }));
  const a = built('apes', { count: 5 });
  assert.equal(a.props[0].type, 'apes');
  assert.equal(a.props[0].params.count, 5);
  const v = built('waterVortex', { flotsam: 3, direction: 'clockwise' });
  assert.equal(v.stirrers[0].dir, -1);
  assert.equal(v.loose.length, 3);
  assert.ok(v.loose.every((q) => q.kind === 'crate' && q.onWater));
  assert.equal(built('windHose', { debris: 0 }).loose.length, 0);
  const s = built('spikeStrip', { kind: 'spikes', width: 2 });
  assert.equal(s.tyreHazard.width, 0.5, 'a strip no wider than half a metre; glass its patch');
  assert.equal(built('spikeStrip', { kind: 'glass', width: 2 }).tyreHazard.width, 2);
});

test('records: logs by the rules file, a dragon\'s age by its table, the web\'s dew', () => {
  const R = JSON.parse(readFileSync(new URL('src/files/rules/waterPaths.json', ROOT), 'utf8')).log;
  const L = built('looseProps', { kind: 'log', count: 2 });
  assert.equal(L.loose.length, 2);
  assert.equal(L.loose[0].r, R.r);
  assert.equal(L.loose[0].mass, Math.round(R.density * Math.PI * R.r * R.r * 2 * R.half));
  assert.equal(built('looseProps', { kind: 'crate', count: 3, stack: true }).loose.length, 5, 'three crates, two on top');
  const old = built('dragon', { age: 'ancient', health: 600 }).dragons[0];
  assert.equal(old.health, 960);
  assert.equal(old.scaleArmour, 0.2);
  assert.equal(built('spiderWeb', { dew: 'heavy' }).webs[0].dew, 1);
  assert.equal(built('spiderWeb', { dew: 'weather' }).webs[0].dew, null);
});

test('records: the men of a fight pair, an actor, a climber and a patrol', () => {
  const F = built('fightPair', { style: 'kungfu', heavyB: 10 }).enemies;
  assert.deepEqual(F.map((e) => e.name), ['Red', 'Blue']);
  assert.ok(F[0].skills.includes('horseStance') && F[1].bodyKg === 90 && !('bodyKg' in F[0]));
  const act = built('actor', { act: 'caveDive', dress: 'civilian' }).enemies[0];
  assert.equal(act.kit.breather, 'scuba');
  assert.ok(act.looks, 'dressed in his own clothes (ai/archetypes.js dressedAs)');
  assert.equal(built('actor', { weapon: 'bow' }).enemies[0].kit.primary, 'bow');
  const c = built('climber', { level: 'regular' }).enemies[0];
  assert.deepEqual(c.skills, ['vault', 'mantle', 'climbJump', 'rockClimb']);
  assert.equal(c.archetype, 'climber');
  const P = built('campPatrol', { count: 4, corners: 4, radius: 10 }).enemies;
  assert.equal(P.length, 4);
  assert.equal(P[0].area.corners.length, 4);
  assert.deepEqual(P.map((e) => e.skill), ['veteran', 'regular', 'regular', 'recruit']);
  const drawn = built('campPatrol', { patrolPath: '0,0; 10,0; 10,10' }).enemies[0];
  assert.equal(drawn.area.corners.length, 3, 'a drawn path is the round');
});

test('records: a furniture piece as bodies, the living room\'s furniture with its fire', () => {
  const off = built('furniturePiece', { kind: 'chair', lit: false });
  assert.ok(off.furniture.length && off.furniture.every((f) => f.on === false));
  const room = built('livingRoom', {}, 0.1);
  assert.ok(room.prims.length > 0 && room.ignite);
});
