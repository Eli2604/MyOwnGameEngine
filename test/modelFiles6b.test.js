// WP-MODELFILES6B (FEAT-200, stage 6b): the cloth works, the washing line, the base's blast walls and roads, the railway's
// models, the city's streets, the rocket truck, the naval launcher, the tank and the boats are model files of shapes
// (public/library/models/<name>.json), laid by their numbers; the runner's @each carry, @concat, @pairs, @min/@max, the
// object condition, @build's defaults, atan2 in the sums; a model file's paramsFrom (the SUV's are the car's).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { MODELS, defaultParams, resolveParams } from '../src/models/index.js';
import { applyHooks, fileModel } from '../src/models/fileModel.js';
import { MODEL_DEFS } from '../src/files/modelFiles.js';
import { layoutExpr } from '../src/rig/rigLayout.js';
import { BOAT_PRESETS, ROW_BOAT_PARAMS, placeRowBoat } from '../src/vehicles/boat/rowBoat.js';
import { garmentShape, garmentSpan } from '../src/sim/laundry.js';

const ROOT = new URL('../', import.meta.url);
const KINDS = ['curtain', 'banner', 'flag', 'marketStall', 'tent', 'tarpaulin', 'clothWalker', 'clothesline', 'blastWall', 'road', 'tank', 'rocketTruck', 'navalLauncher', 'railTrack', 'railStation', 'railBridge', 'levelCrossing', 'railTrain', 'cityStreets', 'rowBoat', 'motorBoat', 'sailBoat', 'canoe'];
const GONE = ['clothWorks', 'clothesline', 'militaryBase', 'cityStreets', 'rail', 'rocketTruck', 'navalLauncher', 'rowBoat', 'tank'];

test('each is a model file and builds at its defaults; their src/models/*.js are gone', () => {
  for (const k of KINDS) {
    const M = MODELS[k];
    assert.ok(M?.fromFile, `${k}: from its file`);
    const b = M.build(defaultParams(k), { h: 0.25 });
    assert.ok(Array.isArray(b.prims), `${k}: prims`);
  }
  for (const m of GONE) assert.ok(!existsSync(new URL(`src/models/${m}.js`, ROOT)), `no src/models/${m}.js`);
});

test('the runner: @each carry, @concat, @pairs, @min and @max, the object condition, atan2', () => {
  const out = applyHooks({ prims: [] }, {
    let: { xs: { '@each': { as: 'w', over: [1, 2, 3] }, carry: { init: { x: 0 }, next: { x: '=$x+$w' } }, item: '$x' } },
    emit: [
      { into: 'list', value: { '@concat': ['$xs', [9], 7, null] } },
      { into: 'open', value: { '@pairs': { '@each': { as: 'i', count: 2 }, item: ['d${i}', true] } } },
      { into: 'lo', value: { '@min': '$xs' } },
      { into: 'hi', value: { '@max': '$xs' } },
      { into: 'obj', value: { '@if': { object: '$a' }, then: 'yes', else: 'no' } },
      { into: 'yaw', value: '=atan2(1,0)' },
    ],
  }, { a: ['x'] }, { h: 0.1 });
  assert.deepEqual(out.list, [0, 1, 3, 9, 7]);
  assert.deepEqual(out.open, { d0: true, d1: true });
  assert.equal(out.lo, 0);
  assert.equal(out.hi, 3);
  assert.equal(out.obj, 'yes');
  assert.equal(out.yaw, Math.PI / 2);
  assert.equal(layoutExpr('2*$x+1', { x: 3 }), 7, 'a sum read again from its kept tokens');
  assert.equal(layoutExpr('2*$x+1', { x: 4 }), 9);
});

test("@build with defaults: the tank's and the truck's bodies are the car's at their size, held as built", () => {
  const t = MODELS.tank.build(defaultParams('tank'), { h: 0.25 });
  const car = MODELS.car.build({ ...defaultParams('car'), length: 7.7, width: 3.7, height: 1.75, bodyColor: '#5b6142', fuelLiters: 1160, heavy: true }, { h: 0.25 });
  assert.equal(t.prims.length, car.prims.length + 2, 'the body, the turret and the gun');
  assert.ok(t.prims.every((q) => q.anchored));
  assert.deepEqual(t.tank, defaultParams('tank'));
  const r = MODELS.rocketTruck.build(defaultParams('rocketTruck'), { h: 0.25 });
  assert.ok(r.prims.some((q) => q.max?.[1] === 2.9), 'the launcher pod');
});

test("paramsFrom: the SUV's parameters are the car's, its crew first, its own values over them; one added to the car is the SUV's too", () => {
  const car = MODELS.car.params, suv = MODELS.suv.params;
  assert.deepEqual(Object.keys(suv).slice(0, 3), ['crewBoard', 'belts', 'crewMen']);
  for (const k of Object.keys(car)) assert.ok(k in suv, `the SUV has ${k}`);
  assert.equal(suv.powertrain.value, 'petrol');
  assert.deepEqual(suv.drivetrain.options, ['awd']);
  assert.equal(suv.length.min, car.length.min, "a field it does not give is the car's");
  assert.ok('esp' in suv && !('esp' in car));
  MODEL_DEFS.carPlus = { ...MODEL_DEFS.car, params: { ...MODEL_DEFS.car.params, roofRack: { value: false, label: 'Roof rack' } } };
  MODEL_DEFS.suvPlus = { ...MODEL_DEFS.suv, paramsFrom: 'carPlus' };
  assert.ok('roofRack' in fileModel('suvPlus').params, 'a parameter added to the car');
  delete MODEL_DEFS.carPlus;
  delete MODEL_DEFS.suvPlus;
});

test("the boats: the other kinds are their own files over the rowing boat's parameters", () => {
  assert.equal(BOAT_PRESETS.motor.kind, 'motor');
  assert.equal(BOAT_PRESETS.canoe.transom, 0);
  assert.deepEqual(BOAT_PRESETS.row, {});
  assert.deepEqual(Object.keys(MODELS.motorBoat.params), Object.keys(MODELS.rowBoat.params));
  assert.equal(MODELS.sailBoat.params.oars.value, false);
  assert.ok(ROW_BOAT_PARAMS.material.options.includes('wood'), "its hulls' materials");
  assert.equal(ROW_BOAT_PARAMS.crew.group, 'Crew & load');
  const b = MODELS.canoe.build(defaultParams('canoe'), { h: 0.1 });
  assert.equal(b.floats[0].boatKind, 'canoe');
  assert.ok(b.prims.some((q) => q.shape === 'custom' && q.floatHull), 'its hull cut by its lines');
  const m = placeRowBoat({ kind: 'motor' }, [2, 0, 3], 0.1);
  assert.ok(m.floats[0].outboard, 'an outboard');
});

test("the cloth works: curtains of each kind, the stall's goods by its seed, the tent laced and guyed", () => {
  for (const kind of ['pair', 'single', 'strips', 'beads']) {
    const b = MODELS.curtain.build(resolveParams(MODELS.curtain, { kind }), { h: 0.1 });
    assert.equal(b.cloths.length, kind === 'pair' ? 2 : 1, kind);
  }
  const s1 = MODELS.marketStall.build(resolveParams(MODELS.marketStall, { goods: 'cloth', seed: 5 }), { h: 0.1 });
  const s2 = MODELS.marketStall.build(resolveParams(MODELS.marketStall, { goods: 'cloth', seed: 5 }), { h: 0.1 });
  assert.deepEqual(s1.prims, s2.prims, 'the same seed, the same goods');
  assert.equal(s1.snags.length, 1);
  const t = MODELS.tent.build(defaultParams('tent'), { h: 0.1 });
  assert.equal(t.cloths.length, 4, 'its wall, back gable, two door flaps');
  assert.equal(t.lines.length, 8, 'six from the eaves, two from the ridge pole');
  const a = MODELS.tent.build(resolveParams(MODELS.tent, { wall: 0 }), { h: 0.1 });
  assert.equal(a.lines.length, 2, "an A tent: only the ridge pole's");
});

test('the washing line: the wash pegged out while it fits (sim/laundry.js its pieces)', () => {
  const short = MODELS.clothesline.build(resolveParams(MODELS.clothesline, { length: 2 }), { h: 0.1 });
  const long = MODELS.clothesline.build(resolveParams(MODELS.clothesline, { length: 10 }), { h: 0.1 });
  assert.equal(short.cloths.length, 1, 'the sheet alone on a 2 m line');
  assert.ok(long.cloths.length > short.cloths.length);
  assert.equal(long.props[0].wash.length, long.cloths.length);
  assert.deepEqual(garmentSpan(garmentShape({ kind: 'shirt', w: 0.5, drop: 0.7 })), { off: 0.16, wd: 0.5 + 0.16 + 0.16 });
});

test("the railway: the station's walk body and seats, a train's doors open on its side", () => {
  const s = MODELS.railStation.build({ city: 'city' }, { h: 1 });
  assert.ok(s.walkBodies[0].boxes.some((q) => q.kind === 'desk'), 'the counter');
  assert.equal(s.seats.length % 3, 0, 'three to a bench');
  assert.deepEqual(MODELS.railStation.build({ city: 'nowhere' }, { h: 1 }), { prims: [] });
  const t = MODELS.railTrain.build({ track: 'A@city', head: 78, cars: 3, doors: 'left' }, { h: 1 });
  assert.equal(t.walkBodies.length, 3);
  assert.ok(Object.keys(t.walkBodies[0].open).every((k) => k.startsWith('left')));
});

test("the city's streets: its stored layout when it is of its params, else its seed's", () => {
  const p = resolveParams(MODELS.cityStreets, { width: 200, depth: 200 });
  const a = MODELS.cityStreets.build(p, { h: 1 });
  assert.ok(a.prims.length > 1);
  const b = MODELS.cityStreets.build({ ...p, layout: { roads: { nodes: [], edges: [] }, parking: [], parks: [] } }, { h: 1 });
  assert.equal(b.prims.length, 1, 'an empty layout of its own: its lawn alone');
  const c = MODELS.cityStreets.build({ ...p, layout: { of: 'other', roads: { nodes: [], edges: [] }, parking: [], parks: [] } }, { h: 1 });
  assert.equal(c.prims.length, a.prims.length, 'a layout of other params is not read');
});
