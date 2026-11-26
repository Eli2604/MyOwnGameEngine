import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shadowUpdate } from '../src/render/view.js';
import { crewEvery, CREW_ANIM } from '../src/render/frigateCrew.js';
import { QUALITY_PRESETS, QUALITY_LEVELS } from '../src/render/quality.js';

// The frame's cuts for the laptop at medium (docs/TODO.md Performance, PLAN3 phase CF): the sun's
// shadow drawn every other frame below high, the crew's full figures posed less often further off.

test('the sun\'s shadow: every frame on high and ultra, every other below, at once on a refit', () => {
  for (const k of QUALITY_LEVELS) assert.ok(QUALITY_PRESETS[k].shadowEvery >= 1, k);
  assert.equal(QUALITY_PRESETS.ultra.shadowEvery, 1);
  assert.equal(QUALITY_PRESETS.high.shadowEvery, 1);
  assert.equal(QUALITY_PRESETS.medium.shadowEvery, 2);
  const c = { x: 0, y: 0, z: 0 };
  // every frame
  let st = {};
  assert.deepEqual([1, 2, 3, 4].map(() => shadowUpdate(st, true, 1, c, 20)), [true, true, true, true]);
  // every other frame, the camera still
  st = {};
  assert.deepEqual([1, 2, 3, 4, 5].map(() => shadowUpdate(st, true, 2, c, 20)), [true, false, true, false, true]);
  // a small move (under a tenth of the fit) waits; a cut draws it at once
  st = {};
  shadowUpdate(st, true, 2, c, 20);
  assert.equal(shadowUpdate(st, true, 2, { x: 1, y: 0, z: 0 }, 20), false);
  st = {};
  shadowUpdate(st, true, 2, c, 20);
  assert.equal(shadowUpdate(st, true, 2, { x: 30, y: 0, z: 0 }, 20), true);
  assert.equal(shadowUpdate(st, true, 2, { x: 30, y: 0, z: 0 }, 40), true, 'the fit grew');
  // off: never
  assert.equal(shadowUpdate({}, false, 1, c, 20), false);
});

test('the crew\'s figures: posed every frame near, by the tier\'s rates further off', () => {
  assert.equal(crewEvery(2, [1, 2, 4, 8]), 1);
  assert.equal(crewEvery(CREW_ANIM.bands[0] + 1, [1, 2, 4, 8]), 2);
  assert.equal(crewEvery(CREW_ANIM.bands[1] + 1, [1, 2, 4, 8]), 4);
  assert.equal(crewEvery(100, [1, 2, 4, 8]), 8);
  // ultra's rates: more often at every distance
  for (const d of [2, 12, 22, 35]) assert.ok(crewEvery(d, QUALITY_PRESETS.ultra.animRates) <= crewEvery(d, QUALITY_PRESETS.medium.animRates));
});

test('the GPU air falling behind: on the CPU for a while, longer each time, back once in time', async () => {
  const { gpuBackoff, GPU_BACKOFF: B } = await import('../src/sim/solverBackend.js');
  const st = {};
  // in time: never
  for (let i = 0; i < 20; i++) assert.equal(gpuBackoff(st, false), 0);
  assert.equal(gpuBackoff(st, null), 0, 'no GPU step out');
  // late every time: after a couple, B.steps on the CPU; then twice that, to B.max
  const runs = [];
  for (let i = 0; i < 40 && runs.length < 6; i++) {
    const n = gpuBackoff(st, true);
    if (n) runs.push(n);
  }
  assert.deepEqual(runs, [B.steps, B.steps * 2, B.steps * 4, B.steps * 8, B.steps * 16, B.max].map((n) => Math.min(n, B.max)));
  // one late step now and then (a hitch): no backoff
  const s2 = {};
  for (let i = 0; i < 60; i++) assert.equal(gpuBackoff(s2, i % 10 === 0), 0, `step ${i}`);
  // in time for a while: back to the first length
  for (let i = 0; i < 20; i++) gpuBackoff(st, false);
  let n = 0;
  for (let i = 0; i < 10 && !n; i++) n = gpuBackoff(st, true);
  assert.equal(n, B.steps);
});

test('a train\'s doors shut are drawn merged, one draw a material; open, each leaf slides', async () => {
  const { buildTrain } = await import('../src/render/railTrain.js');
  const draws = (T) => {
    let n = 0;
    T.group.traverseVisible((o) => o.isMesh && n++);
    return n;
  };
  const tris = (node) => {
    let n = 0;
    node.traverseVisible((o) => o.isMesh && (n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3));
    return n;
  };
  const T = buildTrain(4, { doors: 'none' });
  const shut = draws(T);
  for (const c of T.cars) {
    assert.ok(c.shut.visible, 'shut: merged');
    assert.ok(c.doors.every((d) => d.leaves.every((l) => !l.visible)), 'shut: the leaves hidden');
  }
  // the merged leaves are the leaves (as many triangles)
  const leafTris = T.cars[0].doors.reduce((s, d) => s + d.leaves.reduce((a, l) => (l.visible = true, a + tris(l)), 0), 0);
  assert.equal(tris(T.cars[0].shut), leafTris);
  T.setDoors('none', 1);
  // open on one side: the car's leaves drawn, sliding; its merged set hidden
  T.setDoors('left', 0.5);
  for (const c of T.cars) {
    assert.ok(!c.shut.visible);
    const d = c.doors.find((x) => x.side === 'left');
    assert.ok(d.leaves.every((l) => l.visible && Math.abs(l.position.x - l.userData.closed) > 0.01), 'sliding');
  }
  const open = draws(T);
  assert.ok(shut < open * 0.6, `${shut} draws shut, ${open} open`);
  // and shut again
  T.setDoors('none', 1);
  assert.equal(draws(T), shut);
});

test('the crew\'s full figures reach as far as the tier\'s figures do (ultra as before)', async () => {
  const { crewNear, CREW_LOD } = await import('../src/render/frigateCrew.js');
  const { LIVE, applyLive, QUALITY_PRESETS: Q } = await import('../src/render/quality.js');
  const was = { ...LIVE };
  try {
    applyLive(Q.medium);
    assert.equal(crewNear(), Q.medium.figFar);
    applyLive(Q.ultra);
    assert.ok(crewNear() >= CREW_LOD.near, 'ultra: the old reach');
    applyLive(Q.high);
    assert.ok(crewNear() > Q.medium.figFar && crewNear() < CREW_LOD.near);
  } finally {
    applyLive(was);
  }
});
