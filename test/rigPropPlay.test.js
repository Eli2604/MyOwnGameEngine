// FEAT-316, WP-PROPPLAY: a Rig clip keyed with its objects played in the world from the editor and as a man's task:
// he walks to where the clip starts, the AI held off him while he plays it and given back after; the object put down on
// what is under the place it was let go (a table under it, not the roof over it), not at the height it was let go.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { World } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { stepActs } from '../src/sim/acts.js';
import { addBenchProp, keyProp, propEvent, BP } from '../src/rig/benchProps.js';
import { startObjectPlay, stepWorldBenchPlays, benchPlayTask, benchPlayChoices, putDownAt } from '../src/rig/benchPlayWorld.js';
import { TOOLS, TOOL_GROUPS, pickToolGroups } from '../src/editor/assistantTools.js';

const CRATE = JSON.parse(fs.readFileSync(new URL('../public/library/objects/props/containers/crate/entry.json', import.meta.url), 'utf8'));

function pickUp() {
  let D = { id: 'human', animations: [{ id: 'lift', name: 'Lift', length: 3, target: 'agent', clip: 'pickup' }] };
  D = addBenchProp(D, { object: CRATE.id, label: CRATE.name, shape: CRATE.shape });
  const id = D.benchProps[0].id;
  D = keyProp(D, 'lift', id, 0, { at: [0, 0, 0.55], rot: [0, 0, 0] });
  D = propEvent(D, 'lift', id, { t: 1, type: 'grab', bone: 'hands' });
  D = propEvent(D, 'lift', id, { t: 2.5, type: 'release' });
  return D;
}
// (a floor of 16 × 16 m, a table 0.75 m high from x 4 to 6, a roof over it at 2.75 to 3 m; the crate placed on the floor at (10, 5))
function room() {
  const w = new World({ size: [16, 6, 16], h: 0.25 });
  const set = (x, y, z) => w.setVoxel(w.idx(x, y, z), MAT.concrete, { anchored: true });
  for (let x = 0; x < w.nx; x++) for (let z = 0; z < w.nz; z++) set(x, 0, z);
  for (let x = 16; x < 24; x++) for (let z = 16; z < 24; z++) {
    for (let y = 1; y < 3; y++) set(x, y, z);
    set(x, 11, z);
  }
  Object.assign(w, { time: 0, enemies: [], objectTree: [{ rec: { type: 'imported', params: { id: CRATE.id }, x: 10, z: 5, rotation: 0 } }], origins: [[10, 0.25, 5]] });
  return w;
}

test('WP-PROPPLAY: the put-down stands it on what is under it: a table under, not the roof over; the floor beside', () => {
  const w = room();
  // (let go 5 cm over the table: on it, 0.75 m up, 0.5 m over the ground layer; the column's top would be the roof)
  assert.deepEqual(putDownAt(w, [5, 0.8, 5]), [5, 0.5, 5]);
  // (let go 0.6 m in the air beside it: down on the floor)
  assert.deepEqual(putDownAt(w, [8, 0.6, 5]), [8, 0, 5]);
  // (let go a little into the table's top: on it still, BP.putAbove over the place it was let go)
  assert.ok(BP.putAbove > 0.1);
  assert.deepEqual(putDownAt(w, [5, 0.65, 5]), [5, 0.5, 5]);
  // (no voxels: the column's top, as a spawn by [x, z])
  assert.deepEqual(putDownAt({}, [5, 0.8, 5]), [5, 5]);
});

test('WP-PROPPLAY: the AI held off him while he plays it, given back as it was after', () => {
  const D = pickUp();
  for (const before of [null, 'city']) {
    const w = room();
    const m = { id: 'a1', name: 'Ann', p: [8, 0.25, 8], yaw: 0, anim: 'walk', moving: true, actTask: before };
    w.enemies.push(m);
    const play = startObjectPlay(w, m, { rigs: [D], lift: () => 1 });
    assert.equal(m.actTask, 'benchPlay', 'his own moves held (ai/enemies.js, ai/squad.js leave an actTask to it)');
    assert.equal(m.moving, false);
    // (let go over the table: put down on it)
    play.last = { at: [5, 0.9, 5], q: [0, 0, 0, 1] };
    const put = [];
    stepWorldBenchPlays(w, 4, { put: (W, a) => (put.push(a), 1) });
    assert.equal(m.actTask, before, `given back: ${before}`);
    assert.equal(m.benchPlay, null);
    assert.deepEqual(put[0].at, [5, 0.5, 5], 'stood on the table');
  }
  // (busy with an act of his own: refused)
  const w = room();
  assert.throws(() => startObjectPlay(w, { name: 'Bob', p: [8, 0, 8], act: { kind: 'sit', steps: [] } }, { rigs: [D], lift: () => 1 }), /busy \(sit\)/);
});

test('WP-PROPPLAY: as a task of his: he walks there, plays it, the act ends with it; what he can play listed nearest first', () => {
  const D = pickUp();
  const w = room();
  const sim = { world: w };
  const m = { id: 'a1', name: 'Ann', p: [10, 0.25, 9], yaw: 0, anim: 'idle', side: 'neutral' };
  w.enemies.push(m);
  const C = benchPlayChoices(w, m, [D]);
  assert.equal(C.length, 1);
  assert.deepEqual([C[0].k, C[0].object, C[0].anim, C[0].label, C[0].d], [0, CRATE.id, 'lift', 'Lift', 4]);
  const lifted = [];
  const act = benchPlayTask(sim, m, { rigs: [D], lift: (W, ks) => lifted.push(...ks) });
  assert.equal(act.kind, 'benchPlay');
  assert.equal(m.actTask, 'benchPlay', 'held from the start, his walk too');
  assert.equal(lifted.length, 0, 'not yet: he walks there first');
  let n = 0;
  while (!m.benchPlay && n++ < 400) stepActs(sim, 0.05);
  assert.ok(m.benchPlay, 'he got there and began');
  assert.deepEqual(lifted, [0]);
  assert.ok(Math.abs(m.p[0] - 10) < 1e-3 && Math.abs(m.p[2] - (5 - 0.55)) < 1e-3, 'stood where the clip starts');
  assert.equal(m.anim, 'pickup');
  assert.throws(() => benchPlayTask(sim, m, { rigs: [D], lift: () => 1 }), /already/);
  const put = [];
  for (let k = 0; k < 80 && m.act; k++) {
    stepActs(sim, 0.05);
    stepWorldBenchPlays(w, 0.05, { put: (W, a) => (put.push(a), 1) });
  }
  assert.equal(m.act, null, 'the act through');
  assert.equal(m.actTask, null, 'his own moves again');
  assert.equal(m.anim, 'idle');
  assert.equal(put.length, 1);
  assert.equal(put[0].at.length, 3, 'on what is under it (its height looked for)');
  // (no such object: refused, nothing started)
  const b = { name: 'Bob', p: [1, 0.25, 1] };
  assert.throws(() => benchPlayTask(sim, b, { object: 'props/none', rigs: [D] }), /No placed/);
  assert.equal(b.actTask, undefined);
});

test('WP-PROPPLAY: the assistant\'s playBenchClip in the world group; the editor\'s menu item', () => {
  const T = TOOLS.find((t) => t.name === 'playBenchClip');
  assert.ok(T, 'a tool');
  assert.deepEqual(T.input.required, ['who']);
  assert.ok(TOOL_GROUPS.world.tools.includes('playBenchClip'));
  assert.ok(pickToolGroups('make Ann pick up the crate').includes('world'));
  const ed = fs.readFileSync(new URL('../src/editor/editor.js', import.meta.url), 'utf8');
  assert.match(ed, /🎬 Play clip with its objects…/);
  assert.match(fs.readFileSync(new URL('../src/editor/benchPlayMenu.js', import.meta.url), 'utf8'), /benchPlayTask\(ed\.ctx\.sim/);
});
