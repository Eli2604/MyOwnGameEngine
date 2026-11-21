import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rockSpec, rockSDF, extractHolds, holdsNear, faceFrame } from '../src/models/climbRock.js';
import { buildScene } from '../src/models/voxelizer.js';

/** The holds of a face with one feature (u 0, v 1.5). */
const one = (type, lean = 0, size = 1) => extractHolds(rockSpec({ lean, width: 2, height: 3, features: [{ type, u: 0, v: 1.5, size }] })).holds;
const main = (hs) => hs.filter((h) => h.cls === 'up' || h.kind === 'crack' || h.kind === 'pinch');

test('a jug on a vertical wall is found as a jug, its pull upward (the hand hangs on it), across it', () => {
  const hs = main(one('jug'));
  assert.equal(hs.length, 1);
  const j = hs[0];
  assert.equal(j.kind, 'jug');
  assert.ok(j.pullDir[1] > 0.7, `the hold pushes the hand up: ${j.pullDir[1].toFixed(2)}`);
  assert.ok(Math.abs(j.p[0]) < 0.02 && Math.abs(j.p[1] - 1.52) < 0.04, 'where it is');
  assert.ok(j.size > 0.15 && j.size < 0.3, `as wide as the lip: ${j.size}`);
  assert.ok(j.foot, 'a foot can stand on it too');
  // and its underside: an undercling
  assert.ok(one('jug').some((h) => h.kind === 'undercling' && h.pullDir[1] < -0.7));
});

test('each kind of feature is found as what it is', () => {
  assert.equal(main(one('crimp'))[0]?.kind, 'crimp');
  assert.equal(main(one('ledge'))[0]?.kind, 'ledge');
  assert.equal(main(one('pocket'))[0]?.kind, 'pocket');
  assert.equal(main(one('sloper'))[0]?.kind, 'sloper');
  const crack = main(one('crack'));
  assert.ok(crack.length >= 3 && crack.every((h) => h.kind === 'crack'), 'jams up the crack');
  // deeper is better: a jug is a better hold than a crimp, a crimp than a sloper (for the hand)
  assert.ok(main(one('jug'))[0].cap > main(one('crimp'))[0].cap);
  assert.ok(main(one('crimp'))[0].mu > main(one('sloper'))[0].mu);
});

test('on an overhang a jug is still a jug; on a slab the face itself is no hold', () => {
  assert.equal(main(one('jug', 25))[0]?.kind, 'jug');
  const slab = extractHolds(rockSpec({ lean: -40, width: 2, height: 3, features: [{ type: 'jug', u: 0, v: 1.5 }] })).holds;
  assert.equal(slab.filter((h) => h.cls === 'up').length, 1, 'only the jug, not the slab round it');
});

test('a whole face: holds of every kind, a spatial hash, nearest first; voxelised as stone', () => {
  const S = rockSpec({ kind: 'cliff', width: 3, height: 3, seed: 2, grade: 'medium' });
  const H = extractHolds(S);
  const kinds = new Set(H.holds.map((h) => h.kind));
  for (const k of ['jug', 'crimp', 'sloper', 'pocket']) assert.ok(kinds.has(k), `has ${k}`);
  const p = [0, 1.5, 0];
  const near = holdsNear(H, p, 0.6);
  assert.ok(near.length > 0);
  const d = near.map((h) => Math.hypot(h.p[0] - p[0], h.p[1] - p[1], h.p[2] - p[2]));
  assert.ok(d.every((x, i) => i === 0 || x >= d[i - 1]) && d.at(-1) <= 0.6);
  // the SDF: inside behind the face, outside in front of it
  const sdf = rockSDF(S);
  const F = faceFrame(S.lean);
  assert.ok(sdf(0.05, 2.9, -0.3) < 0 && sdf(0.05, 2.9, 0.3) > 0);
  void F;
  const { world } = buildScene({ world: { size: [6, 5, 6], h: 0.1 }, objects: [{ type: 'climbRock', params: { width: 3, height: 3, seed: 2 }, x: 3, z: 3 }] });
  assert.equal(world.climbRocks.length, 1);
  const o = world.climbRocks[0].origin;
  assert.ok(Math.abs(o[0] - 3) < 0.1 && Math.abs(o[2] - 3) < 0.1, `placed (on the grid): ${o}`);
  let stone = 0;
  for (let i = 0; i < world.mat.length; i++) if (world.mat[i]) stone++;
  assert.ok(stone > 500, `voxels: ${stone}`);
});

test('the holds found off the main thread (models/climbHolds.js): the worker gets the spec and sends back the holds; until then the rock waits', async () => {
  const { prefetchHolds, holdsReady, HOLDS_WORKER } = await import('../src/models/climbHolds.js');
  const { addClimbLinks } = await import('../src/ai/climbAI.js');
  const spec = rockSpec({ kind: 'cliff', width: 2, height: 2.5, grade: 'easy', seed: 3 });
  // the worker as the browser runs it (models/climbHolds.worker.js), its messages passed through a structured clone
  const posted = [];
  globalThis.self = { postMessage: (d) => posted.push(structuredClone(d)) };
  await import('../src/models/climbHolds.worker.js');
  const onmsg = globalThis.self.onmessage;
  const fake = { onmessage: null, postMessage(d) { setTimeout(() => { onmsg({ data: structuredClone(d) }); fake.onmessage({ data: posted.shift() }); }, 0); } };
  const was = { on: HOLDS_WORKER.on, make: HOLDS_WORKER.make };
  Object.assign(HOLDS_WORKER, { on: true, make: () => fake });
  try {
    const rec = { spec };
    assert.ok(prefetchHolds(rec), 'sent off');
    assert.ok(rec.holdsPending && !holdsReady(rec), 'being found');
    assert.equal(prefetchHolds(rec), false, 'once');
    // meanwhile the AI does not plan up it (nor find them on the main thread)
    const nav = { nx: 1, nz: 1, cellPos: () => [0, 0, 0], walk: [0], raised: [0], fy: [0] };
    addClimbLinks(nav, { ...rec, origin: [0, 0, 0] });
    assert.ok(!rec.holds, 'not found on the main thread');
    await new Promise((r) => setTimeout(r, 50));
    assert.ok(holdsReady(rec) && !rec.holdsPending, 'arrived');
    const sync = extractHolds(spec);
    assert.equal(rec.holds.holds.length, sync.holds.length, 'the same holds');
    const p = sync.holds[0].p;
    assert.equal(holdsNear(rec.holds, p, 0.3).length, holdsNear(sync, p, 0.3).length, 'their spatial hash built again');
  } finally {
    Object.assign(HOLDS_WORKER, was);
    delete globalThis.self;
  }
});
