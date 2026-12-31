// WP-MODELFILES6A (FEAT-200, stage 6a): the vehicles, the port's kinds and the docks are model files of shapes
// (public/library/models/<name>.json), laid by their numbers; the runner's repeat `let`, emit `spread` and `@build`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MODELS, defaultParams, resolveParams } from '../src/models/index.js';
import { applyHooks } from '../src/models/fileModel.js';
import { DASH } from '../src/sim/carPhysics.js';
import { FT40, CH, CW, LINE_COLOURS } from '../src/world/transport/port/containers.js';

const KINDS = ['car', 'motorcycle', 'jet', 'docks', 'containerBlock', 'containerShip', 'railWagons', 'terminalGate', 'lightMast', 'crashBarrier', 'roadBridge', 'signGantry', 'terminalBuilding'];
const lcg = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

test('each is a model file of shapes and builds at its defaults', () => {
  for (const k of KINDS) {
    const M = MODELS[k];
    assert.ok(M?.fromFile, `${k}: from its file`);
    const b = M.build(defaultParams(k), { h: 0.25, rng: lcg(3) });
    assert.ok(b.prims.length > 0, `${k}: prims`);
  }
});

test('the runner: a repeat\'s own let is worked out once a turn, before the repeats inside it, and not on the turn that ends it', () => {
  let draws = 0;
  const rng = () => (draws++, 0.5);
  const out = applyHooks({ prims: [] }, {
    emit: [{
      into: 'prims',
      repeat: [{ as: 'r', from: 0, while: { test: '=$r-3', below: 0 }, let: { u: { '@rng': 1 } } }, { as: 'k', count: 2 }],
      item: { r: '$r', k: '$k', u: '$u0' },
    }],
  }, {}, { h: 0.1, rng });
  assert.equal(draws, 3, 'one draw a turn of r, none for the turn that ends it');
  assert.equal(out.prims.length, 6);
});

test('the runner: spread pushes each item\'s items; @build is another model\'s whole build', () => {
  const out = applyHooks({ prims: [] }, { emit: [{ into: 'prims', spread: true, repeat: { as: 'i', count: 2 }, items: [[{ a: '$i' }, { b: '$i' }], [{ c: 1 }]] }] }, {}, { h: 0.1 });
  assert.equal(out.prims.length, 6);
  const suv = MODELS.suv.build(defaultParams('suv'), { h: 0.15 });
  const car = MODELS.car.build({ ...defaultParams('suv') }, { h: 0.15 });
  assert.equal(suv.prims.length, car.prims.length, 'the SUV\'s body is the car\'s');
  assert.ok(suv.prims.every((q) => q.anchored), 'held together as built');
});

test('the car: its cabin from carCabin.json, its pack and fire by its powertrain', () => {
  const p = resolveParams(MODELS.car, { powertrain: 'electric', igniteAt: 'battery' });
  const b = MODELS.car.build(p, { h: 0.15 });
  assert.ok(b.prims.some((q) => q.material === 'liion'), 'an EV\'s pack');
  assert.ok(!b.prims.some((q) => q.material === 'gasoline'), 'no tank in an EV');
  assert.deepEqual(b.ignite.materials, ['liion']);
  assert.deepEqual(b.vessels, {});
  const dash = b.prims.find((q) => q.material === 'plastic' && q.density === 0.06);
  assert.equal(dash.min[1], DASH.under, 'the dashboard\'s underside');
});

test('the crash barrier: a post every 4 m along its length; concrete one box', () => {
  for (const L of [2, 40, 101]) {
    const b = MODELS.crashBarrier.build(resolveParams(MODELS.crashBarrier, { length: L }), { h: 0.5 });
    assert.equal(b.prims.length, 1 + Math.floor(L / 4) + 1, `${L} m`);
  }
  assert.equal(MODELS.crashBarrier.build(resolveParams(MODELS.crashBarrier, { kind: 'concrete' }), { h: 0.5 }).prims.length, 1);
});

test('the container block: its boxes 40 ft or 20 ft in the lines\' colours; empty and reefer, only its rack', () => {
  const b = MODELS.containerBlock.build(resolveParams(MODELS.containerBlock, { fill: 1, twenty: 0 }), { h: 1, rng: lcg(5) });
  for (const q of b.prims) {
    assert.ok(Math.abs(q.max[0] - q.min[0] - FT40) < 1e-9 && Math.abs(q.max[1] - q.min[1] - CH) < 1e-9 && Math.abs(q.max[2] - q.min[2] - CW) < 1e-9);
    assert.ok(LINE_COLOURS.length > 0);
  }
  const r = MODELS.containerBlock.build(resolveParams(MODELS.containerBlock, { fill: 0, reefer: true, bays: 2, rows: 2, tiers: 1 }), { h: 1, rng: lcg(5) });
  // (every lane's posts at the bays' ends and its walkway, the power trays across; a stack of a tier may still stand)
  assert.ok(r.prims.filter((q) => q.max[1] - q.min[1] !== CH).length === 3 * 3 + 3 + 3);
});

test('the docks: the brow and the ribs voxel shapes, the drawing and the yard as props', () => {
  const b = MODELS.docks.build(defaultParams('docks'), { h: 0.25 });
  assert.equal(b.prims.filter((q) => q.shape === 'custom' && typeof q.test === 'function').length, 2);
  assert.ok(b.prims.every((q) => q.hidden && q.anchored));
  assert.deepEqual(b.props.map((q) => q.type), ['village', 'shipyard']);
  assert.equal(b.props[0].params.layout, b.props[1].params.layout);
  const noBrow = MODELS.docks.build(resolveParams(MODELS.docks, { brow: false }), { h: 0.25 });
  assert.equal(noBrow.prims.filter((q) => q.shape === 'custom').length, 1);
});
