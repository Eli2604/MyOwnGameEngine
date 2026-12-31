// WP-F206 (FEAT-206): the ships' nations (their flags as rules in frigate.rig.json, painted by src/ai/flagPaint.js),
// the submarine's walk boxes' and fittings' sizes (submarine.rig.json layout.sizes) and the smithy's weapons
// (smithy.rig.json tuning 'make.*') read from their files are what the code made before the move, to the bit
// (test/fixtures/rigMovedF206.json, recorded from the code as it was). And the flags are live: an edit plays at once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { NATIONS, NATION_IDS, nationOf, piratical, friends } from '../src/ai/nations.js';
import { flagColour } from '../src/ai/flagPaint.js';
import { subLayout, subDeckBoxes, ladderAt } from '../src/vehicles/sub/layout.js';
import { initSmithy, newBlade, weapons } from '../src/sim/smithy.js';
import { tuningTable, retune, checkTuning } from '../src/rig/rigTuning.js';
import { rigOf } from '../src/rig/rigFiles.js';
import { factionsData, applyFactionsData } from '../src/ai/factions.js';
import { addBuiltSofts, stepSoftBodies } from '../src/sim/softBodies.js';
import { stepFairground, FAIR } from '../src/sim/fairground.js';
import { MODELS } from '../src/models/index.js';
// (the fairground: a model file since WP-MODELFILES2, public/library/models/fairground.json)
const fairground = MODELS.fairground;
import { suvSpec, makeSuv, stepSuv, suvEngineTorque, SUV_BODY } from '../src/sim/suvDynamics.js';
import { setMode } from '../src/sim/carPhysics.js';
const suvModel = (await import('../src/models/fileModel.js')).fileModel('suv');

const FIX = JSON.parse(fs.readFileSync(new URL('./fixtures/rigMovedF206.json', import.meta.url), 'utf8'));
const sha = (s) => createHash('sha256').update(s).digest('hex');
const GRIDS = [[96, 64], [128, 8], [24, 16], [10, 7], [16, 3], [16, 1], [200, 200]];

function flagSamples(n) {
  const s = [];
  for (const [w, h] of GRIDS)
    for (let j = 0; j <= h; j++)
      for (let i = 0; i <= w; i++) {
        s.push(n.ensign(i / w, j / h).join(), n.pennant(i / w, j / h).join());
        s.push(n.ensign((i + 0.5) / w, (j + 0.5) / h).join(), n.pennant((i + 0.5) / w, (j + 0.5) / h).join());
      }
  return s.join('|');
}

test('the nations from frigate.rig.json: the same flags, names and friends as the code had', () => {
  assert.deepEqual(NATION_IDS, FIX.ids);
  for (const id of NATION_IDS) {
    const n = NATIONS[id], want = FIX.flags[id];
    assert.equal(n.name, want.name, id);
    assert.equal(n.adjective, want.adjective, id);
    assert.equal(!!n.hostile, want.hostile, id);
    assert.equal(sha(flagSamples(n)), want.samples, `${id}: every sampled point of its ensign and pennant`);
  }
  assert.equal(nationOf({}), 'spain');
  assert.ok(piratical({ nation: 'pirates' }) && !piratical({ nation: 'britain' }));
  assert.ok(friends({ nation: 'france' }, { nation: 'france' }) && !friends({ nation: 'france' }, { nation: 'britain' }));
  assert.deepEqual(checkTuning(tuningTable('frigate#frigate')), []);
});

test('flagColour: the rules in order, the first that holds; then, patterns, colours by name', () => {
  const C = { red: [1, 0, 0], gold: [1, 1, 0], w: [1, 1, 1], k: [0, 0, 0] };
  const spain = [{ 'v<': 0.25, colour: 'red' }, { 'v>': 0.75, colour: 'red' }, { colour: 'gold' }];
  assert.deepEqual(flagColour(spain, 0.5, 0.75, C, {}), [1, 1, 0], 'v > 0.75 is strict');
  assert.deepEqual(flagColour(spain, 0.5, 0.1, C, {}), [1, 0, 0]);
  assert.deepEqual(flagColour([{ cross: [0.1, 0.1], colour: [1, 0, 0] }, { colour: [0, 0, 1] }], 0.55, 0.9, C, {}), [1, 0, 0]);
  const P = { p: [{ 'u>': 0.7, colour: 'k' }, { colour: 'w' }] };
  assert.deepEqual(flagColour([{ 'u<': 0.5, pattern: 'p', scale: [0.5, 1] }, { colour: 'w' }], 0.4, 0.2, C, P), [0, 0, 0]);
  assert.deepEqual(flagColour([{ disc: { at: [0.5, 0.5], stretch: 1, r: 0.1 }, then: [{ colour: 'k' }] }, { colour: 'w' }], 0.52, 0.5, C, {}), [0, 0, 0]);
  assert.deepEqual(flagColour([], 0.5, 0.5, C, {}), [0, 0, 0], 'no rule: black');
});

// (since FEAT-243 the flags are not frigate.rig.json's tuning but the shared factions file, src/files/rules/factions.json,
// edited in the Story's Factions pane: docs/engine/editor/rig-files.md, The ships' flags; ai/factions.js applyFactionsData)
test('a flag edited in the factions shows at once (the nations\' tables are live)', () => {
  const file = factionsData();
  const T = JSON.parse(JSON.stringify(file));
  try {
    T.colours.gold = [0, 1, 0];
    applyFactionsData(T);
    assert.deepEqual(NATIONS.spain.ensign(0.5, 0.5), [0, 1, 0]);
    T.factions.france.adjective = 'Royal French';
    applyFactionsData(T);
    assert.equal(NATIONS.france.adjective, 'Royal French');
  } finally {
    applyFactionsData(file);
  }
  assert.deepEqual(NATIONS.spain.ensign(0.5, 0.5), [0.95, 0.76, 0.15]);
});

test('the submarine\'s sizes from her rig file\'s layout.sizes: her layout and walk boxes as the code made them', () => {
  const L = subLayout();
  const decks = L.decks.map((d) => ({ ...d, half: [-30, -20, -5, -1, 0, 0.5, 2, 10, 25].map((x) => d.half(x)), sheer: d.sheer ? d.sheer(3) : null }));
  const boxes = subDeckBoxes(L);
  assert.equal(boxes.length, FIX.sub.nBoxes);
  assert.equal(sha(JSON.stringify({ ...L, decks })), FIX.sub.lay, 'her decks, ladders, holes, lamps, helm');
  assert.equal(sha(JSON.stringify(boxes)), FIX.sub.boxes, 'her walk boxes');
  assert.equal(sha(JSON.stringify(L.ladders.map((l) => [0, 0.3, 0.77, 1].map((t) => ladderAt(l, t))))), FIX.sub.ladderAt);
  const Z = rigOf('submarine', 'submarine').layout.sizes;
  assert.ok(Z.plate > 0 && Z.ladder.rise > 0 && Z.sides.casing.h > 0, 'her sizes in the file');
});

test('the fairground\'s run from its rig file (fairground.rig.json): 60 s of darts, shots, balloons, balls, the bed and the sandbags as before', () => {
  const p = Object.fromEntries(Object.entries(fairground.params).map(([k, v]) => [k, v.value]));
  assert.deepEqual([p.dartEvery, p.shotEvery, p.letGoEvery], [FAIR.dart.every, FAIR.shot.every, FAIR.letGo.every], 'the placement\'s defaults are the file\'s');
  const out = fairground.build(p, { h: 0.1 });
  assert.ok(out.softs?.length, 'its softs');
  const w = { lines: [], enemies: [{ key: 'balloonMan', p: [1, 0, 2], yaw: 0.4 }], events: [], time: 0 };
  const toWorld = (x, y, z) => [x + 100, y + 2, z + 50];
  addBuiltSofts(w, out, toWorld, 1);
  w.fairground = { ...out.fairground, owner: 1, toWorld: Object.fromEntries(Object.entries(out.fairground.points).map(([k, q]) => [k, toWorld(...q)])) };
  const sim = { world: w, solid: (x, y) => y < 2 };
  const log = [];
  for (let i = 0; i < 1800; i++) {
    w.time = i / 30;
    stepFairground(sim, 1 / 30);
    stepSoftBodies(sim, 1 / 30);
    if (i % 30 === 0) {
      const F = w.fairground;
      log.push(JSON.stringify({ d: F.darts, tr: F.traces, cap: F.cap, s: F.stats, nd: F.nextDart, ns: F.nextShot, nl: F.nextLetGo, nk: F.nextKick, ss: F.nextSand, x: w.lines.map((N) => Array.from(N.x ?? []).slice(0, 12)) }));
    }
  }
  const ev = JSON.stringify(w.events.map((e) => [e.type, e.time, e.name]));
  assert.deepEqual(w.fairground.stats, FIX.fairground.stats);
  assert.equal(w.events.length, FIX.fairground.events);
  assert.equal(sha(log.join('\n') + ev), FIX.fairground.h, 'every second of it, to the bit');
});

test('the SUV\'s numbers from suv.rig.json (body, susp, tyre, engine, torque, drive): its spec, torque and driving as before', () => {
  const PS = [{}, { mass: 0, esp: false, abs: false }, { length: 5, width: 2, height: 1.8, wheelbase: 3, mass: 2500, frontShare: 0.5, cgH: 0.7, rideHz: 1.2, damping: 0.4, fuelLiters: 60 }];
  const specs = PS.map((p) => suvSpec(p));
  assert.deepEqual(JSON.parse(JSON.stringify(specs[0])), FIX.suv.spec, 'its spec, key by key');
  const torque = [];
  for (let rpm = 0; rpm < 8000; rpm += 137) for (const thr of [0, 0.3, 1]) torque.push(suvEngineTorque(specs[0].engine, rpm, thr));
  const FLAT = { ground: () => ({ y: 0, mu: 1, road: true }) };
  const runs = [];
  for (const s of specs) {
    const c = makeSuv(s, {});
    c.running = true;
    c.md.we = 750 / 9.549;
    setMode(c, 'D');
    for (let i = 0; i < 600; i++) {
      c.input = { throttle: i < 400 ? 0.8 : 0, brake: i >= 400 ? 1 : 0, steer: i > 200 && i < 400 ? 0.3 : 0 };
      stepSuv(c, 1 / 120, FLAT);
    }
    runs.push([c.x, c.z, c.yaw, c.vx, c.gear, c.pitch, c.roll, ...c.md.Fz, ...c.md.w]);
  }
  assert.equal(sha(JSON.stringify({ specs, torque, runs })), FIX.suv.h, 'to the bit');
  assert.equal(suvModel.params.length.value, SUV_BODY.length, 'the placement\'s defaults are the file\'s');
  assert.equal(suvModel.params.fuelLiters.value, SUV_BODY.tank);
  assert.deepEqual(checkTuning(tuningTable('suv#suv')), []);
  assert.notEqual(specs[0].gears, suvSpec().gears, 'a spec\'s tables its own (not the live table\'s)');
});

test('the smithy\'s weapons from its rig file (make.*): the shop stocked and the blank as before', () => {
  assert.deepEqual(weapons().map((W) => W.kind), ['sword', 'axe', 'spear', 'dagger']);
  const S = { init: { weapons: 7 }, stations: { forge: { p: [0, 0, 0], face: [1, 0, 0] } }, slots: new Array(12).fill(0) };
  initSmithy(S);
  assert.deepEqual(JSON.parse(JSON.stringify({ w: S.weapons, b: newBlade(S, 20) })), FIX.smithy);
});
