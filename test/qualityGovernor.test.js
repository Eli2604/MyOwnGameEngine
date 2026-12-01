import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoStep, governFrame, governReset, median, LADDER, AUTO_BEST } from '../src/render/quality.js';

// The adaptive quality's governor (render/quality.js governFrame, autoStep; render/view.js
// governQuality): it measures steadily (the median of ~2 s windows, hitches and compiles left
// out), keeps the look where a lower tier does not make the frames faster (the laptop: the
// frame's cost the CPU's), climbs when the frames allow and does not see-saw.

const MEDIUM = AUTO_BEST + 1;

/**
 * Frames at ~fps, for `secs` seconds: ms(level, i) each frame's time; skip(i) left out. Returns
 * the levels gone through, and q.
 */
function run(q, secs, ms, { skip = () => false, t0 = 0, opts } = {}) {
  let t = t0;
  const seen = [];
  for (let i = 0; t < t0 + secs; i++) {
    const f = ms(q.level, i);
    t += f / 1000;
    const to = governFrame(q, f, t, skip(i), opts);
    if (to != null) {
      q.level = to;
      seen.push(to);
    }
  }
  return { seen, t };
}

test('median: the middle of a window, whatever its spikes', () => {
  assert.equal(median([5, 1, 3]), 3);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([30, 30, 30, 30, 900]), 30);
  assert.equal(median([]), 0);
});

test('a steady 30 fps at medium stays at medium (not slow, not fast enough to climb)', () => {
  const q = { level: MEDIUM };
  const { seen } = run(q, 120, () => 30);
  assert.deepEqual(seen, []);
  assert.equal(q.level, MEDIUM);
});

test('one-off spikes and load hitches do not step down', () => {
  const q = { level: MEDIUM };
  // 30 ms frames with a 2 s freeze every 7 s, and a run of 300 ms frames (a garbage collection, a
  // place's meshing) every 10 s
  const ms = (lv, i) => (i % 210 === 100 ? 2000 : i % 300 < 4 ? 300 : 30);
  const { seen } = run(q, 180, ms);
  assert.deepEqual(seen, []);
});

test('frames that compiled shaders or loaded a place are left out', () => {
  const q = { level: MEDIUM };
  // 20 s of slow frames, all flagged (compiling), then steady 30 ms
  const ms = (lv, i) => (i < 200 ? 120 : 30);
  const { seen } = run(q, 60, ms, { skip: (i) => i < 200 });
  assert.deepEqual(seen, []);
  assert.equal(q.level, MEDIUM);
});

test('slow frames that a lower tier makes faster: steps down, as far as it helps', () => {
  const q = { level: MEDIUM };
  // GPU-bound: medium 60 ms, low 34 ms, lowest 25 ms
  const ms = (lv) => [12, 20, 60, 34, 25][lv];
  const { seen } = run(q, 60, ms);
  assert.deepEqual(seen, [3]);
  assert.equal(q.level, 3, 'low is fast enough (34 ms under the slow mark): no further');
  // slower still at low: on to the lowest
  const q2 = { level: MEDIUM };
  run(q2, 90, (lv) => [12, 20, 90, 60, 30][lv]);
  assert.equal(q2.level, 4);
});

test('slow frames that no tier makes faster (the CPU): the step down is undone, the look kept', () => {
  const q = { level: MEDIUM };
  // CPU-bound: ~100 ms whatever the tier (lowest barely faster)
  const ms = (lv) => [104, 102, 100, 97, 95][lv];
  const { seen, t } = run(q, 120, ms);
  assert.deepEqual(seen, [3, MEDIUM], 'one try down, then back');
  assert.equal(q.level, MEDIUM);
  // and not tried again while the hold lasts (LADDER.uselessS)
  const r = run(q, LADDER.uselessS - 130, ms, { t0: t });
  assert.deepEqual(r.seen, []);
  // after it: tried once more (the scene may have changed), undone again
  const r2 = run(q, 60, ms, { t0: r.t });
  assert.deepEqual(r2.seen, [3, MEDIUM]);
});

test('a light scene climbs to high, and to ultra only on frames faster still', () => {
  const q = { level: MEDIUM };
  run(q, 60, (lv) => [30, 20, 15, 12, 10][lv]);
  assert.equal(q.level, 1, 'high: 20 ms there, not under the ultra mark');
  const q2 = { level: MEDIUM };
  run(q2, 90, () => 10);
  assert.equal(q2.level, 0, 'ultra');
});

test('no see-saw: a climb that turns out too slow is undone and held off', () => {
  const q = { level: MEDIUM };
  // medium 20 ms (fast), high 50 ms (slow): climbs once, falls back, stays
  const ms = (lv) => [80, 50, 20, 15, 12][lv];
  const { seen } = run(q, 110, ms);
  assert.deepEqual(seen, [1, MEDIUM]);
  assert.equal(q.level, MEDIUM);
});

test('governReset forgets the window being gathered (a scene loading)', () => {
  const q = { level: MEDIUM };
  run(q, 1.5, () => 120);
  assert.ok(q.buf.length > 0);
  governReset(q);
  assert.equal(q.buf.length, 0);
  assert.equal(q.t0, null);
});

test('after a switch the frames of the next moments are not counted (the switch\'s own work)', () => {
  const q = { level: MEDIUM };
  // medium slow (GPU), low fast; the first second at low has 200 ms frames (the switch itself)
  let switchedAt = null;
  let t = 0;
  for (let i = 0; t < 40; i++) {
    const f = q.level === 3 && switchedAt != null && t - switchedAt < LADDER.settleS * 0.9 ? 200 : [10, 20, 70, 30, 25][q.level];
    t += f / 1000;
    const to = governFrame(q, f, t, false);
    if (to != null) {
      q.level = to;
      switchedAt = t;
    }
  }
  assert.equal(q.level, 3, 'stays at low: the switch\'s slow frames did not count');
});

test('autoStep: a window under the slow mark resets the count', () => {
  const q = { level: MEDIUM };
  assert.equal(autoStep(q, 80, 1), null);
  assert.equal(autoStep(q, 80, 2), null);
  assert.equal(autoStep(q, 30, 3), null);
  assert.equal(autoStep(q, 80, 4), null);
  assert.equal(autoStep(q, 80, 5), null);
  assert.equal(autoStep(q, 80, 6), MEDIUM + 1);
});

test('a step down a little faster but still far too slow is undone (the look kept, no smoothness bought)', () => {
  const q = { level: MEDIUM };
  // the dock on the laptop: medium 170 ms, low 145 (15 % faster), lowest 140
  const { seen } = run(q, 120, (lv) => [190, 180, 170, 145, 140][lv]);
  assert.deepEqual(seen, [3, MEDIUM]);
  assert.equal(q.level, MEDIUM);
  // a big gain while still slow (GPU-bound: 120 -> 70 ms) is kept, and goes on down
  const q2 = { level: MEDIUM };
  run(q2, 120, (lv) => [200, 160, 120, 70, 45][lv]);
  assert.equal(q2.level, 4);
});

test('after a load, the scene settling is not judged (nothing gathered for LADDER.loadS)', () => {
  // the loading screen lifts at t = 0: the frames 120 ms for 15 s as the scene settles, then 30
  const q2 = { level: MEDIUM };
  governReset(q2, 0);
  let t = 0;
  const levels = [];
  for (let i = 0; t < 60; i++) {
    const f = t < 15 ? 120 : 30;
    t += f / 1000;
    const to = governFrame(q2, f, t, false);
    if (to != null) levels.push((q2.level = to));
  }
  assert.deepEqual(levels, []);
  // without the hold the same frames step down
  const q3 = { level: MEDIUM };
  t = 0;
  const l3 = [];
  for (let i = 0; t < 60; i++) {
    const f = t < 15 ? 120 : 30;
    t += f / 1000;
    const to = governFrame(q3, f, t, false);
    if (to != null) l3.push((q3.level = to));
  }
  assert.ok(l3.length > 0);
});

test('a camera cut: the view jumping (a film cut, another view) is told from the camera moving; the ladder held after it', async () => {
  const { cameraCut, CUT } = await import('../src/render/quality.js');
  const st = {};
  assert.equal(cameraCut(st, [0, 2, 0], [0, 0, 1]), false, 'the first frame: nothing to compare');
  // an orbit, a walk, a car followed at 30 m/s: no cut
  assert.equal(cameraCut(st, [0.5, 2, 0], [0.05, 0, 0.998]), false);
  assert.equal(cameraCut(st, [1, 2, 0.1], [0.1, 0, 0.995]), false);
  // a jump to another place, or a sharp turn: a cut
  assert.equal(cameraCut(st, [26, 4, -9], [0.1, 0, 0.995]), true);
  assert.equal(cameraCut(st, [26, 4, -9], [1, 0, 0]), true);
  assert.equal(cameraCut(st, [26.2, 4, -9], [0.99, 0, 0.1]), false);
  // the governor with a cut in the middle of slow frames: its window forgotten (as View.governQuality does), no step down on them
  const q = { level: AUTO_BEST + 1 };
  let now = 0, step = null;
  for (let i = 0; i < 60 * 30 && step == null; i++) {
    now += 1 / 30;
    // (a cut every 4 s, the frames slow for the 3 s after it, as what comes into view is built)
    const sinceCut = now % 4;
    if (sinceCut < 1 / 30) {
      governReset(q);
      q.skipUntil = now + CUT.holdS;
    }
    const skip = now < (q.skipUntil ?? 0);
    step = governFrame(q, sinceCut < 3 ? 60 : 30, now, skip);
  }
  assert.equal(step, null, 'no quality step from the slow frames after each cut');
});

test('a step down that never helps is tried again less and less often (5, 10, 20 min…), not every 5 min', () => {
  const q = { level: AUTO_BEST + 1 };
  const tries = [];
  let now = 0;
  // frames slow at every level (a step down gains nothing): each try is a step down and back
  for (let i = 0; i < 4000 * 2; i++) {
    now += 0.5;
    const to = autoStep(q, 60, now);
    if (to != null) {
      if (to > q.level) tries.push(Math.round(now));
      q.level = to;
    }
  }
  const gaps = tries.slice(1).map((t, i) => t - tries[i]);
  assert.ok(tries.length >= 3, `tried ${tries.length} times`);
  for (let i = 1; i < gaps.length; i++) assert.ok(gaps[i] > gaps[i - 1] * 1.6 || gaps[i] >= LADDER.uselessS * 16, `the gaps grow: ${gaps}`);
});
