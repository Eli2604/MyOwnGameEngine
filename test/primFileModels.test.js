// The models whose definition is a file (FEAT-200, WP-MODELFILES): public/library/models/<model>.json, read by
// src/files/modelFiles.js, made models by src/models/fileModel.js; no src/models/<model>.js of their own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { MODELS, resolveParams } from '../src/models/index.js';
import { MODEL_DEFS } from '../src/files/modelFiles.js';
import { cenoteStamp } from '../src/world/gen/terrain/cenote.js';
import { cenoteFeature } from '../tools/authoring/lands/island.js';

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

/* ---- stage 4b (WP-MODELFILES4B): the other placements of records, their modules' tables moved to data and engine code ---- */

const RECORDS_4B = ['agentGroup', 'formation', 'squad', 'enemy', 'animal', 'dog', 'seaLife', 'cavalry', 'helicopter', 'suv', 'camera', 'light', 'portrait', 'imported', 'scannedProp', 'statue', 'groundProp'];
const rng = (seed = 1) => { let s = seed * 7919 + 17; return () => ((s = (s * 1664525 + 1013904223) >>> 0), s / 4294967296); };
const built4b = (m, given = {}, h = 0.1) => MODELS[m].build(resolveParams(MODELS[m], given), { h, rng: rng(given.seed) });

test('stage 4b: 17 placements of records are model files, no code of their own; the trees\' palette stays code', () => {
  for (const m of RECORDS_4B) {
    assert.equal(MODEL_DEFS[m]?.shape?.kind, 'records', `${m}: its model file, shape records`);
    assert.ok(!existsSync(new URL(`src/models/${m}.js`, ROOT)), `${m}: no src/models/${m}.js`);
    assert.equal(MODELS[m].label, MODEL_DEFS[m].label);
    assert.ok(MODELS[m].fromFile);
  }
  assert.ok(existsSync(new URL('src/models/treeObjects.js', ROOT)), 'treeObjects: the trees\' palette (the user\'s decision)');
  // (the tables other code reads: data and engine modules, src/files/creatures.js, ai/squadMen.js …)
  assert.ok(MODELS.animal.params.species.options.includes('horse') && MODELS.animal.params.coat.options.includes('auto'));
  assert.ok(MODELS.dog.params.breed.options.includes('wolf'));
  assert.ok(MODELS.squad.params.archetype.options.includes('knight'));
  assert.ok(MODELS.camera.params.lens.options.length && MODELS.camera.inert && MODELS.camera.paramGroups.includes('Lens'));
  assert.deepEqual(MODELS.light.params.kind.options, ['omni', 'directional']);
  // (a parameter set laid where it was: the squad's weapons per role before its men, the patrol after its name)
  const keys = Object.keys(MODELS.squad.params);
  assert.ok(keys.indexOf('wpn_leader') > keys.indexOf('windowEntry') && keys.indexOf('wpn_leader') < keys.indexOf('men'));
  assert.ok(keys.indexOf('patrolPath') > keys.indexOf('name'));
  assert.equal(MODELS.suv.params.length.value, 4.93, 'the SUV\'s length its rig file\'s (tuningValue)');
});

test('stage 4b: a camera made at eye height, a light\'s beam, a helicopter\'s heading, the sea\'s counts', () => {
  assert.deepEqual(MODELS.camera.create({ x: 1, y: 2 }), { x: 1, y: 3.6, keys: [] });
  assert.deepEqual(built4b('camera').prims, []);
  const L = built4b('light', { kind: 'directional', pan: 90, tilt: 0 }).light;
  assert.equal(L.kind, 'directional');
  assert.ok(Math.abs(L.dir[0] - 1) < 1e-9 && Math.abs(L.dir[2]) < 1e-9);
  const H = built4b('helicopter', { fromX: -100, fromZ: 0, armament: 'none' }).helis[0];
  assert.ok(Math.abs(H.yaw - Math.PI / 2) < 1e-9 && !('armament' in H));
  const S = built4b('seaLife', { kind: 'harbour', sharks: 2 }).seaLife[0];
  assert.equal(S.sharks, 2);
  assert.equal(S.coral, 0);
});

test('stage 4b: animals by their seed, a horse tied to its post, an eyrie; a dog\'s leash post', () => {
  const A = built4b('animal', { species: 'deer', count: 4 });
  assert.equal(A.animals.length, 4);
  assert.ok(A.animals[0].male && A.animals.every((a) => a.species === 'deer'));
  assert.deepEqual(built4b('animal', { species: 'deer', count: 4 }), A, 'the same by its seed');
  const T = built4b('animal', { species: 'horse', kit: 'saddle bridle reins', lead: 'post' });
  assert.ok(T.animals[0].tieAt && T.animals[0].tack && T.prims.length === 1);
  assert.equal(built4b('animal', { species: 'eagle', nest: true }).prims.length, 11);
  const D = built4b('dog', { kit: 'collar leash', lead: 'post' });
  assert.ok(D.dogs[0].tieAt && D.prims[0].anchored);
});

test('stage 4b: a squad\'s men, guards by the rng, a formation of horse archers, cavalry, a sitter, a group', () => {
  const Q = built4b('squad', { size: 6, mission: 'ambush' }).enemies;
  assert.equal(Q.length, 6);
  assert.ok(Q.every((e) => e.ambush && !e.threat));
  const E = built4b('enemy', { count: 5, key: true }).enemies;
  assert.equal(E.length, 5);
  assert.equal(E[0].key, 'dungeon');
  assert.ok(!('key' in E[1]));
  const F = built4b('formation', { kind: 'cantabrian', count: 6 });
  assert.equal(F.enemies.length, 6);
  assert.equal(F.animals.length, 6);
  assert.ok(F.enemies.every((e, k) => e.rides === F.animals[k].mountId));
  const C = built4b('cavalry', { kind: 'elephants', count: 2, archers: 2 });
  assert.deepEqual(C.enemies.map((e) => e.name), ['The king', 'Archer 1.1', 'Archer 1.2', 'Archer 2.1', 'Archer 2.2']);
  const P = built4b('portrait', { jewellery: 'necklace, ring', bruises: 'head armL' }).enemies[0];
  assert.deepEqual(P.looks.jewellery, ['necklace', 'ring']);
  assert.deepEqual(P.looks.bruises.map((b) => b.zone), ['head', 'armL']);
  assert.equal(P.actor.act, 'pose');
  assert.deepEqual(MODELS.agentGroup.children({ def: null }), undefined);
});

test('stage 4b: the things laid from their objects: a statue\'s solid, a scanned prop\'s outline, the SUV\'s body, a missing import', () => {
  const St = built4b('statue');
  assert.ok(St.prims.length > 0 && St.prims.every((q) => q.hidden && q.material === 'sandstone') && St.prims.some((q) => q.anchored));
  assert.equal(St.props[0].polyhaven, 'gothic_statue');
  const Sc = built4b('scannedProp', { asset: 'drum' });
  assert.equal(Sc.prims[0].material, 'steel');
  assert.ok(Sc.prims[0].density > 0 && Sc.prims[0].density <= 1);
  const U = built4b('suv');
  assert.ok(U.prims.length && U.prims.every((q) => q.anchored) && U.suvParts.some((q) => q.id === 'engine'));
  const I = built4b('imported', { id: 'no-such-object', name: 'Lost' });
  assert.ok(I.missing && I.prims.length === 8, 'the missing-model sign');
  assert.equal(built4b('groundProp', { what: 'ball' }).groundProps[0].kind, 'ball');
});

/* ---- stage 5 (WP-MODELFILES5): the small props and four places that laid their shapes in code ---- */

// (what each deleted builder made at its defaults, at 0.1 m, with an rng seeded 1 as the voxelizer's: its prims' count, its keys,
// its first prim's far corner, end or middle; taken from the code before it was deleted, git ce926dbd)
const SHAPES_REF = {"alarm":{"prims":3,"keys":"alarm,prims","first":[0.05,2.4,0.05]},"boulder":{"prims":3,"keys":"prims","first":[0,0.105,0]},"burner":{"prims":1,"keys":"heaters,prims","first":[0,0.1,0]},"candelabra":{"prims":3,"keys":"heaters,prims,props","first":[0.4800000000000001,0.6480000000000001,0.144]},"candle":{"prims":0,"keys":"heaters,prims"},"chair":{"prims":6,"keys":"prims,seats","first":[-0.17,0.41000000000000003,-0.17]},"commandPost":{"prims":4,"keys":"commandPost,prims","first":[1.25,0.74,0.85]},"couch":{"prims":16,"keys":"prims,seats","first":[-0.9099999999999999,0.1,-0.36]},"crate":{"prims":6,"keys":"ignite,prims","first":[0.55,0.1,0.55]},"deadWood":{"prims":4,"keys":"deadWood,prims","first":[0,0.11159999999999999,-0.13139985081804909]},"fence":{"prims":5,"keys":"ignite,prims","first":[-2.45,1.3,0.05]},"floodLight":{"prims":3,"keys":"lamp,prims","first":[0.07,6,0.07]},"gasCylinder":{"prims":5,"keys":"prims,vessels","first":[0,0.4190454164468552,0]},"grass":{"prims":1,"keys":"ignite,prims","first":[3,0.3,3]},"gunRest":{"prims":3,"keys":"gunRest,prims","first":[-0.5,0.75,0.3]},"hedge":{"prims":3,"keys":"ignite,prims","first":[2.95,1.4720000000000002,0.24]},"impactLab":{"prims":5,"keys":"loose,prims","first":[-4,0.3,5.625]},"metalBar":{"prims":4,"keys":"heaters,prims","first":[0.5,0.29,0.02]},"phoenixPerch":{"prims":3,"keys":"phoenixes,prims","first":[0.4,0.2,0.4]},"rangeTarget":{"prims":1,"keys":"prims","first":[0.5,1.2,0.05]},"sideTable":{"prims":5,"keys":"prims","first":[0.22400000000000003,0.04,0.03]},"torch":{"prims":2,"keys":"ignite,prims","first":[-0.048808397169096025,0.09037454508288789,0]},"trainingDummy":{"prims":6,"keys":"prims","first":[0,1.6,0]},"wall":{"prims":1,"keys":"prims,wires","first":[1.5,1.25,0.15]},"waterJet":{"prims":4,"keys":"prims,waterJet","first":[0,0.15,0]},"window":{"prims":28,"keys":"prims,window","first":[0.5900000000000003,0.05,0.004]},"windTurbine":{"prims":6,"keys":"generators,prims,props","first":[2,0.25,2]},"woodPile":{"prims":34,"keys":"heaters,ignite,prims","first":[0.35,0.06,-0.24499999999999997]},"openSea":{"prims":1,"keys":"prims,sea","first":[30,0.1,30]},"officeShell":{"prims":12,"keys":"prims","first":[6,0.4,4]},"volcano":{"prims":11,"keys":"prims,volcano"},"solarPark":{"prims":57,"keys":"generators,prims,props","first":[4.32,0.6000000000000001,-3.3422277716886164]}};
const lcg1 = () => { let s = 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };

test('the 32 models of shapes: model files with a shapes shape, no code of their own, building what their code built', () => {
  for (const [m, R] of Object.entries(SHAPES_REF)) {
    assert.equal(MODEL_DEFS[m]?.shape?.kind, 'shapes', `${m}: its model file, shape shapes`);
    assert.ok(!existsSync(new URL(`src/models/${m}.js`, ROOT)), `${m}: no src/models/${m}.js`);
    assert.equal(MODELS[m].label, MODEL_DEFS[m].label);
    const b = MODELS[m].build(resolveParams(MODELS[m], {}), { h: 0.1, rng: lcg1() });
    assert.equal(b.prims.length, R.prims, `${m}: its prims`);
    assert.equal(Object.keys(b).sort().join(','), R.keys, `${m}: what it builds`);
    if (R.first) assert.deepEqual(b.prims[0].max ?? b.prims[0].b ?? b.prims[0].c, R.first, `${m}: its first prim`);
  }
  assert.ok(!existsSync(new URL('src/models/window.js', ROOT)) && existsSync(new URL('src/sim/windowShape.js', ROOT)), "the window's shape: sim/windowShape.js");
  assert.equal(MODELS.gunRest.rig, 'gun-rest#gunRest', 'its rig the file\'s');
  assert.deepEqual(MODELS.wall.params.topping.options, ['none', 'barbed wire', 'razor wire'], 'its options from a named list (sim/wire.js)');
});

test('shapes: branches, the rng, a running stack, a pushed crate, a candle coarse or fine', () => {
  const b = (m, given = {}, h = 0.1) => MODELS[m].build(resolveParams(MODELS[m], given), { h, rng: lcg1() });
  const pushed = b('crate', { moves: 'pushed', size: 1.1 });
  assert.deepEqual(pushed.prims, []);
  assert.equal(pushed.groundProps[0].kind, 'crate');
  assert.equal(pushed.props[0].type, 'groundProp');
  assert.equal(pushed.ignite, undefined);
  const coarse = b('candle', {}, 0.2), fine = b('candle', {}, 0.01);
  assert.equal(coarse.prims.length, 0);
  assert.equal(coarse.heaters[0].kind, 'candle');
  assert.equal(fine.prims.length, 3);
  assert.equal(fine.heaters, undefined);
  assert.deepEqual(fine.ignite.materials, ['wick']);
  // (a stack of books: each on the one under it, a pile's first on the ground)
  const books = b('woodPile', { fuel: 'books', arrangement: 'stack', logs: 6, stones: false, kindling: false }).prims;
  assert.equal(books.length, 6);
  assert.equal(books[0].min[1], 0);
  assert.equal(books[1].min[1], books[0].max[1], 'the second book on the first');
  const cabin = b('woodPile', { fuel: 'books', logs: 4, stones: false, kindling: false }).prims;
  assert.equal(cabin[2].min[1], Math.max(cabin[0].max[1], cabin[1].max[1]), 'a layer on the higher of the two under it');
  // (the volcano's ridges the build's rng: the same for the same rng, the drawing's ridges the prims')
  const v = b('volcano');
  assert.deepEqual(v.volcano.shape.ridges.map((q) => q.a), v.prims.slice(5).map((q) => q.a));
  assert.equal(b('rangeTarget', { material: 'quarrySand', width: 1, height: 0.3 }).prims.length, 4, 'two courses of two bags');
  assert.equal(b('window', { wall: 0.3 }).prims.filter((q) => q.mode === 'carve').length, 28, 'the opening cut in bands, then the glass');
  const chair = b('chair', { kind: 'office' });
  assert.equal(chair.prims.filter((q) => q.shape === 'capsule').length, 5, 'an office chair on its five-star base');
  assert.equal(chair.seats.length, 1);
});

/* ---- stage 5b (WP-MODELFILES5B): the great hall, the climbing gym, the voyage, the camp site, the tavern ---- */

// (what each deleted builder made at its defaults, at 0.1 m: its prims' count, its keys, its custom prims (the hall's and the
// tavern's gables and roofs, cut shapes now), its first prim's far corner; taken from the code before it was deleted)
const SHAPES_5B = {"greatHall":{"prims":28,"keys":"feasts,heaters,prims,props","custom":2,"first":[2.400000000000001,0,-4.200000000000001]},"climbGym":{"prims":57,"keys":"climbGyms,portals,prims,props,seats,walkBodies","custom":0,"first":[22,14,-14.7]},"voyage":{"prims":0,"keys":"prims,voyages","custom":0},"campSite":{"prims":36,"keys":"heaters,prims,voyageSpots","custom":0,"first":[0.06,0.7224999999999999,0]},"tavern":{"prims":27,"keys":"furniture,prims,voyageSpots","custom":2,"first":[3.6,0.1,2.85]}};

test('stage 5b: the great hall, the climbing gym, the voyage, the camp site and the tavern are model files of shapes', () => {
  for (const [m, R] of Object.entries(SHAPES_5B)) {
    assert.equal(MODEL_DEFS[m]?.shape?.kind, 'shapes', `${m}: its model file, shape shapes`);
    assert.equal(MODELS[m].label, MODEL_DEFS[m].label);
    const b = MODELS[m].build(resolveParams(MODELS[m], {}), { h: 0.1 });
    assert.equal(b.prims.length, R.prims, `${m}: its prims`);
    assert.equal(Object.keys(b).sort().join(','), R.keys, `${m}: what it builds`);
    assert.equal(b.prims.filter((q) => q.shape === 'custom' && typeof q.test === 'function').length, R.custom, `${m}: its cut shapes made custom prims`);
    assert.ok(!b.prims.some((q) => q.shape === 'cut'), `${m}: no cut prim left for the voxelizer`);
    if (R.first) assert.deepEqual(b.prims[0].max ?? b.prims[0].b ?? b.prims[0].c, R.first, `${m}: its first prim`);
  }
  for (const f of ['greatHall', 'climbGym', 'voyage']) assert.ok(!existsSync(new URL(`src/models/${f}.js`, ROOT)), `no src/models/${f}.js`);
  assert.ok(existsSync(new URL('src/sim/climbGymLayout.js', ROOT)), "the climbing gym's plan: sim/climbGymLayout.js");
});

test("stage 5b: a cut shape's tests, a sum's paths, a model built beside it with the placement's numbers", async () => {
  const { cutPrim } = await import('../src/models/shapeModel.js');
  const { layoutExpr } = await import('../src/rig/rigLayout.js');
  // (a gable: the ends of a 10 m hall, over its 3 m wall plate, under a roof peaking at 5 m over z 0, falling 2 m over 4 m)
  const roof = { along: 'z', mid: 0, peak: 5, fall: 2, run: 4 };
  const g = cutPrim({ shape: 'cut', bounds: [[-5, 3, -4], [5, 5, 4]], all: [{ any: [{ on: 'x', max: -4.5 }, { on: 'x', min: 4.5 }] }, { on: 'y', min: 3 }, { on: 'y', roof, max: 0 }], material: 'stone' });
  assert.equal(g.shape, 'custom');
  assert.equal(g.material, 'stone');
  assert.deepEqual(g.bounds, [[-5, 3, -4], [5, 5, 4]]);
  assert.equal(g.test(-4.8, 4.9, 0), true, 'under the ridge, in the end wall');
  assert.equal(g.test(0, 4, 0), false, 'not between the end walls');
  assert.equal(g.test(4.8, 4.1, 2), false, 'over the slope (4 m at z 2)');
  assert.equal(g.test(4.8, 3.9, -2), true, 'under it, either side');
  assert.equal(g.test(4.8, 2.9, 0), false, 'under the wall plate');
  const band = cutPrim({ shape: 'cut', bounds: [[-1, 0, -4], [1, 6, 4]], all: [{ on: 'x', abs: true, max: 0.5 }, { on: 'y', roof, min: -0.1, max: 0.2 }] });
  assert.equal(band.test(-0.4, 5.1, 0), true);
  assert.equal(band.test(0.6, 5.1, 0), false, 'its size past 0.5');
  assert.equal(band.test(0, 4.8, 0), false, 'under the band');
  assert.throws(() => cutPrim({ shape: 'cut', bounds: [[0, 0, 0], [1, 1, 1]], all: [{ on: 'w' }] }));
  assert.equal(layoutExpr('$G.W/2-$r.1.2', { G: { W: 44 }, r: [[0, 0, 0], [1, 2, 3]] }), 19, 'a path into a record, into a list');
  // (the camp site's pit: the wood pile's file, its moisture the placement's)
  const pit = MODELS.campSite.build(resolveParams(MODELS.campSite, { moisture: 0.4 }), { h: 0.1 });
  assert.ok(pit.prims.length > 0 && pit.prims.filter((q) => q.moisture != null).every((q) => q.moisture === 0.4), "the pit's wood as wet as the placement says");
  // (the climbing gym's plan from its rules file: the model's walls and size the scenes' and the city's)
  const { GYM_SIZE, GYM_WALLS, LEAD_CLIPS, gymLayout } = await import('../src/sim/climbGymLayout.js');
  const PLAN = JSON.parse(readFileSync(new URL('src/files/rules/climbGymPlan.json', ROOT), 'utf8'));
  assert.deepEqual([GYM_SIZE, GYM_WALLS, LEAD_CLIPS], [PLAN.size, PLAN.walls, PLAN.leadClips]);
  const gym = MODELS.climbGym.build(resolveParams(MODELS.climbGym, { width: 50 }), { h: 0.25 });
  assert.deepEqual(gym.climbGyms[0].nodes, gymLayout({ width: 50, depth: 30, height: 14 }).nodes);
  const out = MODELS.climbGym.build(resolveParams(MODELS.climbGym, { part: 'outside', doorTo: 'gym' }), { h: 1 });
  assert.equal(out.portals[0].to, 'gym');
  assert.equal(out.seats, undefined, 'outside: no seats, no life');
});
