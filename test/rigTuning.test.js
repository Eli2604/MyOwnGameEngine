// PLAN3 HH (`rigTuning`, FEAT-206 R1): a kind's numbers in its rig file's `tuning` (value, unit, range, note);
// tuningOf / tuned (live) / setTuningValue / checkTuning; the Rig workbench's Tuning table; and a golden test per
// move: the cup of tea (sim/tea.js TEA) and the gun rest (library/models/gunRest.json, sim/gunRest.js) do what they did when
// their numbers were code (recorded at e258a3bc, before the move).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { seedRandom } from '../src/sim/rng.js';
import { RIG_FILE_NAMES, rigFile, withRigEdits, RIG_EDIT_KEYS } from '../src/rig/rigFiles.js';
import { tuningOf, tuned, retune, tuningTable, tuningRows, setTuningValue, checkTuning, normalizeTuningEntry } from '../src/rig/rigTuning.js';

const findAttr = (n, k, v) => (n.getAttribute?.(k) === v ? n : [...(n.children ?? [])].reduce((a, c) => a ?? findAttr(c, k, v), null));
const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${what}: ${a} ≠ ${b}`);

test('the format: long and short entries, values over defaults within their ranges, a fresh object', () => {
  const rig = { tuning: { a: { value: 5, unit: 'm', min: 0, max: 3, note: 'x' }, b: 2, c: { value: 'rifle' }, d: { value: [1, 2] } } };
  const T = tuningOf(rig, { a: 1, e: 9 });
  assert.deepEqual(T, { a: 3, b: 2, c: 'rifle', d: [1, 2], e: 9 }, 'clamped to max, the short form, words and lists, the defaults under');
  T.d.push(3);
  assert.deepEqual(tuningOf(rig).d, [1, 2], 'a copy');
  assert.deepEqual(normalizeTuningEntry(4), { value: 4 });
  assert.deepEqual(tuningOf('tea#teaCup').r, 0.038, 'by a reference');
  assert.deepEqual(tuningOf(null, { q: 1 }), { q: 1 });
  assert.deepEqual(tuningRows(tuningTable(rig)).map((r) => [r.key, r.number]), [['a', true], ['b', true], ['c', false], ['d', false]]);
});

test('editing: a value set within its range, a word for a number refused, an unknown key refused; the check', () => {
  const T0 = tuningTable(rigFile('tea').rigs.teaCup);
  const T1 = setTuningValue(T0, 'r', '0.05');
  assert.equal(T1.r.value, 0.05);
  assert.equal(T0.r.value, 0.038, 'the table it was given kept');
  assert.equal(setTuningValue(T0, 'r', 9).r.value, T0.r.max, 'held at its max');
  assert.throws(() => setTuningValue(T0, 'r', 'big'), /is a number/);
  assert.throws(() => setTuningValue(T0, 'nope', 1), /No tuning “nope”/);
  assert.deepEqual(checkTuning({ a: { value: 9, min: 0, max: 3 }, b: { value: 'x', min: 1 }, c: { value: 1, min: 2, max: 1 }, d: { unit: 'm', value: null } }).length, 5);
  assert.deepEqual(checkTuning(null), []);
  // every rig file's tuning is sound
  for (const name of RIG_FILE_NAMES) for (const [id, r] of Object.entries(rigFile(name).rigs)) assert.deepEqual(checkTuning(r.tuning), [], `${name}#${id}`);
  // saved into its file by the editor's key
  assert.ok(RIG_EDIT_KEYS.includes('tuning'));
  assert.equal(withRigEdits(rigFile('tea'), { teaCup: { tuning: T1 } }).rigs.teaCup.tuning.r.value, 0.05);
});

test('live: a driver’s table set again in place by retune', () => {
  const L = tuned('gun-rest#gunRest', { extra: 1 });
  assert.equal(L.range, 120);
  const T = setTuningValue(tuningTable(rigFile('gun-rest').rigs.gunRest), 'range', 300);
  assert.ok(retune('gun-rest#gunRest', T) >= 1);
  assert.equal(L.range, 300);
  assert.equal(L.extra, 1, 'its defaults kept under');
  retune('gun-rest#gunRest', tuningTable(rigFile('gun-rest').rigs.gunRest));
  assert.equal(L.range, 120);
  assert.throws(() => tuned('nope#x'), /No rig/);
});

test('golden: the cup of tea cools, freezes and warms by a fire as it did with TEA in code', async () => {
  const S = seedRandom(3);
  try {
    const { stepCup, cupLosses, TEA } = await import('../src/sim/tea.js');
    assert.deepEqual({ ...TEA }, { r: 0.038, H: 0.085, wall: 0.004, cupC: 260, cW: 4186, cI: 2100, latent: 334000, eps: 0.93, absorb: 0.9, breakDrop: 0.4, blastReach: 1.5, blastK: 1.2 });
    const gold = {
      room: { T: 61.3976719252, m: 0.24437983972, ice: 0, vapour: 0.0000036098002161 },
      frost: { T: 0, m: 0.0311180541618, ice: 0.205418977668, vapour: 1.4769549158e-7 },
      fire: { T: 68.0485769732, m: 0.242846962624, ice: 0, vapour: 0.00000690146213749 },
    };
    for (const [name, Ta, RH, v, q, T0, s] of [['room', 20, 0.5, 0, 0, 85, 900], ['frost', -6, 0.85, 2, 0, 85, 6 * 3600], ['fire', 15, 0.4, 0.5, 4000, 60, 1200]]) {
      const c = { T: T0, m: 0.25, ice: 0 };
      for (let t = 0; t < s; t += 5) stepCup(c, 5, Ta, RH, v, q);
      for (const k of ['T', 'm', 'ice', 'vapour']) near(c[k], gold[name][k], `${name}.${k}`);
    }
    const L = cupLosses({ T: 85 }, 20, 0.5, 1, 500);
    const gl = { conv: 24.1212257488, rad: 7.23605659343, evap: 39.6520012027, vapour: 0.0000172433742266 };
    for (const k of Object.keys(gl)) near(L[k], gl[k], `losses.${k}`);
  } finally {
    S.restore();
  }
});

test('golden: the gun rest on the ricochet range fires the same rounds as with its numbers in code', async () => {
  const S = seedRandom(7);
  try {
    const { createSimulation } = await import('../src/sim/createSimulation.js');
    const { SCENARIOS, cloneScene } = await import('./scenes.js');
    const { stepGunRests } = await import('../src/sim/gunRest.js');
    const sim = createSimulation({ ...cloneScene(SCENARIOS.ricochet), noFire: true });
    const w = sim.world;
    const G = w.gunRests[0];
    assert.deepEqual(G.tune, { muzzleOut: 0.75, firstShot: 1.5, range: 120 }, 'its rig file’s, carried as it was built');
    w.events.length = 0;
    for (let k = 0; k < 80; k++) stepGunRests(sim, 0.05);
    const imp = w.events.filter((e) => e.type === 'bulletImpact').map((e) => `${e.cls}:${e.outcome}@${e.pos.map((v) => v.toFixed(3)).join(',')}`);
    assert.equal(G.shots, 3);
    assert.equal(G.next, 2);
    assert.deepEqual(G.p.map((v) => +v.toFixed(6)), [1.55, 1.4, 7.05]);
    assert.deepEqual(imp, ['steel:ricochet@14.396,0.917,2.621', 'steel:embed@14.996,0.921,4.308', 'wood:penetrate@13.896,0.586,5.997', 'wood:exit@14.110,0.572,5.979', 'sand:embed@15.296,0.508,5.870']);
  } finally {
    S.restore();
  }
});

test('a scene object’s own rig gives its gun rest other numbers (the model’s default otherwise)', async () => {
  // (the gun rest's model file, library/models/gunRest.json: its rig the file's `rig`, WP-MODELFILES5)
  const { MODELS } = await import('../src/models/index.js');
  const gunRest = MODELS.gunRest;
  const own = { file: null, id: 'mine', rig: { tuning: { muzzleHeight: { value: 0.9 }, range: 40 } } };
  const B = gunRest.build({ every: 1, weapon: 'rifle', spread: 0, aims: '1,1,1' }, { rig: own });
  assert.equal(B.gunRest.p[1], 0.9);
  assert.equal(B.gunRest.tune.range, 40);
  assert.equal(B.gunRest.tune.muzzleOut, 0.75, 'what it does not name: the kind’s');
  assert.equal(gunRest.build({ every: 1, weapon: 'rifle', spread: 0, aims: '' }).gunRest.p[1], 1.3);
});

test('the Rig workbench’s Tuning: the rig file’s table, a value edited (live, clamped), saved into the file, reset', async () => {
  installFakeDom();
  const { mountRigWorkbenchPanel } = await import('../src/rig/rigWorkbenchPanel.js');
  const { TEA } = await import('../src/sim/tea.js');
  const storage = memStorage();
  const tuned = [];
  const P = mountRigWorkbenchPanel({ storage, itemId: 'props/tea-cup', onTuning: (T) => tuned.push(T) });
  P.show('tuning');
  assert.equal(P.fileOf().file, 'tea', 'the item found by its 📦 object');
  assert.ok(findAttr(P.panel, 'data-id', 'wbTuning'));
  assert.ok(findAttr(P.panel, 'data-tuning', 'latent'), 'a row a value');
  P.setTuning('r', 0.05);
  assert.equal(TEA.r, 0.05, 'the driver’s table changed at once');
  assert.equal(tuned.length, 1);
  P.setTuning('eps', 7);
  assert.equal(TEA.eps, 1, 'held at its max');
  assert.ok(!P.setTuning('r', 'wide'), 'refused');
  assert.match(P.status, /is a number/);
  const file = await P.saveToFile({ download: false });
  assert.equal(file.rigs.teaCup.tuning.r.value, 0.05, 'saved into its rig file');
  assert.equal(file.rigs.teaCup.tuning.r.unit, 'm', 'with its unit and range');
  P.resetTuning();
  assert.equal(TEA.r, 0.038);
  assert.equal(TEA.eps, 0.93);
});
