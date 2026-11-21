import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { snapshotGraph, restoreGraph, saveSnapshot, loadSnapshot, snapshotMeta } from '../src/sim/snapshot.js';
import { seedRandom, randomState } from '../src/sim/rng.js';
import { initCars } from '../src/sim/cars.js';

/*
 * Saving a game in progress (sim/snapshot.js): a world with a fire, a squad, a car, the wind;
 * saved part way, run on; the save read back into a world built afresh, run on the same: the two
 * are the same, to the last bit.
 */
const SCENE = () => ({
  world: { size: [24, 5, 24], h: 0.25, ground: 'soil' },
  weather: { ambient: 15, windSpeed: 3, windDir: 40 },
  fireStarts: [{ p: [8, 0.5, 8], radius: 0.8 }],
  objects: [
    { type: 'couch', params: {}, x: 8, z: 8, rotation: 0 },
    { type: 'crate', params: {}, x: 10, z: 8, rotation: 0 },
    { type: 'squad', params: { unit: 'Alpha', side: 'red' }, x: 16, z: 16 },
    { type: 'car', params: {}, x: 6, z: 18, rotation: 0 },
  ],
});
const build = () => {
  const sim = createSimulation(SCENE());
  initCars(sim.world);
  return sim;
};
const run = (sim, n) => {
  for (let k = 0; k < n; k++) sim.step(sim.dt);
};
/** The two graphs' differences (node by node), for the message. */
function diff(a, b) {
  const J = (x) => {
    const n = new DataView(x.buffer, x.byteOffset).getUint32(8, true);
    return JSON.parse(new TextDecoder().decode(x.subarray(12, 12 + n)));
  };
  const A = J(a), B = J(b);
  const out = [];
  if (A.nodes.length !== B.nodes.length) out.push(`nodes ${A.nodes.length} / ${B.nodes.length}`);
  for (let k = 0; k < Math.min(A.nodes.length, B.nodes.length) && out.length < 8; k++) {
    const x = JSON.stringify(A.nodes[k]), y = JSON.stringify(B.nodes[k]);
    if (x !== y) out.push(`#${k}: ${x.slice(0, 300)}\n   vs ${y.slice(0, 300)}`);
  }
  if (!out.length) {
    let k = 0;
    while (k < a.length && a[k] === b[k]) k++;
    out.push(`the buffers differ from byte ${k} of ${a.length}`);
  }
  return out.join('\n');
}

test('save, load, step: the loaded game plays on exactly as the one never saved (voxels, heat, fire, air, squad, car, random draws)', async () => {
  seedRandom(11);
  const a = build();
  run(a, 40);
  assert.ok(a.stats.burning > 0, 'a fire going');
  const saved = await saveSnapshot({ sim: a }, { scene: 'test', place: null, when: 1 });
  const rng = randomState();
  run(a, 40);
  // the save read back into a world built afresh (with other random draws: they are written over)
  seedRandom(999);
  const b = build();
  run(b, 3);
  const r = await loadSnapshot(saved, { sim: b });
  assert.equal(r.root.sim, b, 'into the fresh simulation, in place');
  assert.deepEqual(randomState(), rng, 'Math.random where it was');
  assert.deepEqual(r.unknownClasses, []);
  run(b, 40);
  const A = snapshotGraph({ sim: a }), B = snapshotGraph({ sim: b });
  assert.ok(A.length === B.length && A.every((v, k) => v === B[k]), diff(A, B));
  assert.ok(b.stats.burning > 0 && b.world.enemies.length > 0 && b.world.cars.length === 1);
  console.log(`saved: ${(saved.length / 1024).toFixed(0)} kB gzipped (${(A.length / 1024).toFixed(0)} kB raw); ${r.kept} objects kept in place, ${r.made} made`);
});

test('the snapshot: shared references and cycles kept, typed arrays (views of one buffer too), Maps, Sets, odd numbers; functions that capture nothing written as their source, the others left as they are', () => {
  class Thing {
    constructor() {
      this.k = 1;
    }
    twice() {
      return this.k * 2;
    }
  }
  const buf = new Float32Array(8);
  const shared = { name: 'shared' };
  const src = { a: shared, b: shared, list: [new Thing(), new Thing()], buf, half: buf.subarray(4), m: new Map([['x', shared]]), s: new Set([1, 'two']), n: [NaN, -0, Infinity, -Infinity, undefined, null], fn: () => buf.length, pure: (q) => (q.arrived = true), gone: 1 };
  src.self = src;
  src.list[1].k = 21;
  buf[5] = 3.5;
  const bytes = snapshotGraph(src);
  // a fresh one: same shape, other values, a callback of its own, one more field
  const mine = () => 2;
  const fresh = { a: { name: '?' }, list: [new Thing()], buf: new Float32Array(8), fn: mine, extra: 5 };
  const r = restoreGraph(bytes, fresh);
  const o = r.root;
  assert.equal(o, fresh);
  assert.equal(o.a, o.b, 'one object, twice');
  assert.equal(o.self, o, 'a cycle');
  assert.equal(o.list[1].twice(), 42, 'made new, of its class');
  assert.equal(o.buf, fresh.buf, 'the typed array filled in place');
  assert.equal(o.buf[5], 3.5);
  assert.equal(o.half.buffer, o.half.buffer);
  assert.equal(o.half[1], 3.5);
  assert.equal(o.m.get('x'), o.a);
  assert.deepEqual([...o.s], [1, 'two']);
  assert.ok(Number.isNaN(o.n[0]) && Object.is(o.n[1], -0) && o.n[2] === Infinity && o.n[3] === -Infinity && o.n[4] === undefined && o.n[5] === null);
  assert.equal(o.fn, mine, 'a function that captures something: the fresh one kept');
  const q = {};
  o.pure(q);
  assert.ok(q.arrived, 'one that captures nothing: made again from its source');
  assert.ok(!('extra' in o), 'a field the save did not have: gone');
  assert.equal(o.gone, 1);
});

test('the save slot description (meta) is read without the rest; not a save: an error', async () => {
  const bytes = await saveSnapshot({ x: new Float64Array(1000) }, { name: 'Quick save', scene: 'carrier', place: 'deck', time: 42 });
  const m = await snapshotMeta(bytes);
  assert.equal(m.name, 'Quick save');
  assert.equal(m.time, 42);
  await assert.rejects(() => loadSnapshot(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]), {}));
});
