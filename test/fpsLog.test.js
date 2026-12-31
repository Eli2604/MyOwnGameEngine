// The frame rate of the three movie scripts' runs (FEAT-477, WP-FLYTHROUGH): scripts/fpsLog.mjs's sums, the comparison with
// the last run, the JSON written next to the pictures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { frameStats, mockStats, FpsLog, overallOf, compareValue, compareRuns, lastRun, finishFps, fpsLines, measure, FPS_RULES, FPS_FILE, PROBE_START, PROBE_STOP } from '../scripts/fpsLog.mjs';

test('frameStats: the average, the 1% low, the worst frame, the 95th percentile, the largest draw counts', () => {
  const ms = [...Array(99).fill(10), 100];
  const S = frameStats(ms, { calls: [100, 250, 180], tris: [5000, 9000] });
  assert.equal(S.frames, 100);
  assert.equal(S.avgMs, 10.9);
  assert.equal(S.avgFps, 91.7);
  assert.equal(S.low1Fps, 10, 'the slowest 1% (one frame of a hundred): 100 ms');
  assert.equal(S.worstMs, 100);
  assert.equal(S.worstFps, 10);
  assert.equal(S.p95Ms, 10);
  assert.equal(S.calls, 250);
  assert.equal(S.tris, 9000);
  // (200 frames: the slowest 2 averaged)
  assert.equal(frameStats([...Array(198).fill(20), 40, 60]).low1Fps, 20);
  // (nothing measured, or nonsense: nulls)
  const E = frameStats([NaN, -1, 0]);
  assert.equal(E.frames, 0);
  assert.equal(E.avgFps, null);
  assert.equal(frameStats([16]).calls, null);
});

test('mockStats: stable for a label, marked mock; the log marks a browserless run mock', () => {
  assert.deepEqual(mockStats('scene'), mockStats('scene'));
  assert.notDeepEqual(mockStats('scene'), mockStats('towns'));
  assert.equal(mockStats('scene').mock, true);
  assert.ok(mockStats('scene').avgFps > 20 && mockStats('scene').avgFps < 80);
  const L = new FpsLog({ script: 'islandsFromPlace', mock: true });
  L.add('place', 'step', mockStats('place'));
  const J = L.json();
  assert.equal(J.mock, true);
  assert.equal(J.overall.mock, true);
  assert.equal(J.entries[0].mock, true);
});

test('the JSON\'s shape: format, script, when, mock, the page, the whole run, each entry with its label and kind', () => {
  const L = new FpsLog({ script: 'movieScene', mock: false, page: { run: 'real', browser: true } });
  L.add('view-harbour', 'step', frameStats(Array(60).fill(16.7), { calls: [300], tris: [2e5] }));
  L.add('fly-through', 'flight', frameStats([...Array(59).fill(20), 50]));
  L.add('towns', 'step', null, 'a map drawn in node: no page');
  const J = L.json();
  assert.equal(J.format, 'fireSim.fpsLog');
  assert.equal(J.version, 1);
  assert.equal(J.script, 'movieScene');
  assert.equal(J.mock, false);
  assert.deepEqual(J.page, { run: 'real', browser: true });
  assert.ok(!Number.isNaN(Date.parse(J.started)));
  assert.deepEqual(J.entries.map((e) => [e.label, e.kind]), [['view-harbour', 'step'], ['fly-through', 'flight'], ['towns', 'step']]);
  for (const k of ['frames', 'avgFps', 'avgMs', 'low1Fps', 'worstMs', 'worstFps', 'p95Ms', 'calls', 'tris']) assert.ok(k in J.entries[0], k);
  assert.equal(J.entries[2].frames, 0);
  assert.equal(J.entries[2].why, 'a map drawn in node: no page');
  // (the whole run: frames weighted, the worst the worst)
  assert.equal(J.overall.frames, 120);
  assert.equal(J.overall.worstMs, 50);
  assert.equal(J.overall.calls, 300);
  assert.equal(J.overall.avgFps, Math.round(((1000 * 120) / (60 * 16.7 + 59 * 20 + 50)) * 10) / 10);
  assert.deepEqual(overallOf([]).frames, 0);
});

test('compareValue: fps up is better, the worst frame and the draw counts down; within the rules\' samePct the same', () => {
  assert.equal(compareValue('avgFps', 60, 50).verdict, 'better');
  assert.equal(compareValue('avgFps', 50, 60).verdict, 'worse');
  assert.equal(compareValue('low1Fps', 30, 40).verdict, 'worse');
  assert.equal(compareValue('worstMs', 40, 50).verdict, 'better');
  assert.equal(compareValue('calls', 300, 250).verdict, 'worse');
  assert.equal(compareValue('tris', 1e5, 2e5).verdict, 'better');
  const same = compareValue('avgFps', 60 * (1 + FPS_RULES.samePct / 200), 60);
  assert.equal(same.verdict, 'same');
  const c = compareValue('avgFps', 55, 50);
  assert.equal(c.delta, 5);
  assert.equal(c.pct, 10);
  assert.equal(compareValue('avgFps', null, 50).verdict, null);
});

test('compareRuns: step by step (by label and kind), the whole over the steps both measured', () => {
  const run = (fpsA, fpsB, extra = false) => {
    const L = new FpsLog({ script: 'x' });
    L.add('a', 'step', frameStats(Array(50).fill(1000 / fpsA)));
    L.add('fly', 'flight', frameStats(Array(50).fill(1000 / fpsB)));
    if (extra) L.add('only-now', 'step', frameStats(Array(50).fill(5)));
    return L.json();
  };
  const C = compareRuns(run(60, 30, true), run(50, 30));
  assert.equal(C.entries.length, 2, 'only the steps both have');
  assert.equal(C.entries.find((e) => e.label === 'a').avgFps.verdict, 'better');
  assert.equal(C.entries.find((e) => e.label === 'fly').avgFps.verdict, 'same');
  assert.equal(C.shared, 2);
  assert.equal(C.verdict, 'better');
  assert.ok(C.overall.avgFps.now < 100, 'the step only this run has is left out of the whole');
  assert.equal(compareRuns(run(60, 30), null), null);
  const lines = fpsLines(run(60, 30), C);
  assert.ok(lines.some((l) => /against the last run/.test(l)));
  assert.ok(lines.some((l) => /a: fps .*better/.test(l)));
});

test('lastRun and finishFps: the latest earlier run beside it, of the same script and kind; fps.json written with the comparison', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fpslog-'));
  try {
    const put = (name, script, mock, started, fps, page = null) => {
      fs.mkdirSync(path.join(root, name));
      const L = new FpsLog({ script, mock, page });
      L.started = started;
      L.add('a', 'step', frameStats(Array(40).fill(1000 / fps)));
      fs.writeFileSync(path.join(root, name, FPS_FILE), JSON.stringify(L.json()));
    };
    put('2026-12-01', 'islandsFromPlace', false, '2026-12-01T10:00:00.000Z', 40);
    put('2026-12-02', 'islandsFromPlace', false, '2026-12-02T10:00:00.000Z', 50);
    put('2026-12-03', 'islandsFromPlace', true, '2026-12-03T10:00:00.000Z', 99);
    put('2026-12-04', 'movieScene', false, '2026-12-04T10:00:00.000Z', 99);
    fs.mkdirSync(path.join(root, 'now'));
    const last = lastRun(path.join(root, 'now'), 'islandsFromPlace', false);
    assert.equal(last.started, '2026-12-02T10:00:00.000Z');
    assert.equal(lastRun(path.join(root, 'now'), 'islandsFromPlace', true).started, '2026-12-03T10:00:00.000Z');
    assert.equal(lastRun(path.join(root, 'now'), 'personFromPicture', false), null);
    // (WP-SCRIPTRUN1: a run of another kind, its page's variant (a person's shell, the blank person), not compared)
    put('2026-12-05', 'personFromPicture', false, '2026-12-05T10:00:00.000Z', 5, { variant: 'person' });
    put('2026-12-06', 'personFromPicture', false, '2026-12-06T10:00:00.000Z', 9, { variant: 'shell' });
    assert.equal(lastRun(path.join(root, 'now'), 'personFromPicture', false, 'person').started, '2026-12-05T10:00:00.000Z');
    assert.equal(lastRun(path.join(root, 'now'), 'personFromPicture', false, 'shell').started, '2026-12-06T10:00:00.000Z');
    assert.equal(lastRun(path.join(root, 'now'), 'personFromPicture', false), null);
    const L = new FpsLog({ script: 'islandsFromPlace' });
    L.add('a', 'step', frameStats(Array(40).fill(1000 / 60)));
    const out = [];
    const r = finishFps(L, path.join(root, 'now'), (t) => out.push(t));
    const J = JSON.parse(fs.readFileSync(r.file, 'utf8'));
    assert.equal(path.basename(r.file), FPS_FILE);
    assert.equal(J.compared.verdict, 'better');
    assert.equal(J.compared.entries[0].avgFps.before, 50);
    assert.ok(fs.readFileSync(r.file, 'utf8').includes('\r\n'), 'CRLF as the repo\'s JSON');
    assert.ok(out.some((t) => /better/.test(t)));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the page\'s probe: what it evaluates reads requestAnimationFrame and the renderer\'s counts; no page, no numbers', async () => {
  assert.match(PROBE_START, /requestAnimationFrame/);
  assert.match(PROBE_START, /info\?\.render/);
  assert.match(PROBE_STOP, /__fpsProbe/);
  assert.equal(await measure(null), null);
  // (a stand-in page that gives back frames)
  const tab = { evaluate: async (expr) => (expr === PROBE_STOP ? { ms: [16, 17, 33], calls: [10], tris: [100] } : true) };
  const S = await measure(tab, 1);
  assert.equal(S.frames, 3);
  assert.equal(S.worstMs, 33);
});
