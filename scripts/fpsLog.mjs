/**
 * The frame rate of the three movie scripts' runs (FEAT-477, WP-FLYTHROUGH): scripts/personFromPicture.mjs,
 * scripts/islandsFromPlace.mjs and scripts/movieScene.mjs record it at every pictured step and over their flights, so each
 * engine improvement shows as numbers in the movie's log (test/fpsLog.test.js).
 *
 *   frameStats(ms[], { calls, tris })   the frames' times (ms) → { frames, avgFps, avgMs, low1Fps (the slowest 1% of the
 *                                       frames' average, as fps), worstMs, worstFps, p95Ms, calls, tris (the largest drawn) }
 *   PROBE_START / probeStop()           the page's side (evaluated in it over the DevTools protocol): each frame's time from
 *                                       requestAnimationFrame, the renderer's draw calls and triangles where the page has
 *                                       them (window.fire.view.renderer: the engine's page, its F3 profiler's renderer)
 *   measure(tab, label, ms)             a probe run over ms of the page's frames → frameStats
 *   mockStats(label, kind)              made-up numbers for a run without a browser (--mock, --no-shots): marked mock
 *   FpsLog                              one run's: add(label, kind, stats), json(), write(dir) (fps.json next to the
 *                                       pictures), lines() (printed at the end)
 *   lastRun(dir, script, mock)          the latest earlier run's fps.json beside this one (its sibling folders), the same
 *                                       kind (mock or measured)
 *   compareRuns(now, before)            each step's and the whole run's numbers against the last run's: better or worse, by
 *                                       how much (fps up is better; worst frame, draw calls and triangles down)
 *
 * Its numbers (how long a step is measured, what counts as the same): src/files/rules/fpsLog.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const FPS_RULES = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/files/rules/fpsLog.json'), 'utf8'));
export const FPS_FILE = 'fps.json';

const r1 = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : null);
const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);

/** The frames' times (ms each) as numbers: average, 1% low, worst frame, 95th percentile; the draw counts' largest. */
export function frameStats(ms, { calls = [], tris = [] } = {}) {
  const f = (ms ?? []).filter((v) => Number.isFinite(v) && v > 0);
  if (!f.length) return { frames: 0, avgFps: null, avgMs: null, low1Fps: null, worstMs: null, worstFps: null, p95Ms: null, calls: null, tris: null };
  const sum = f.reduce((s, v) => s + v, 0);
  const sorted = f.slice().sort((a, b) => b - a);
  const n1 = Math.max(1, Math.ceil(sorted.length * 0.01));
  const low1Ms = sorted.slice(0, n1).reduce((s, v) => s + v, 0) / n1;
  const p95Ms = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.05))];
  const most = (a) => (a?.length ? Math.max(...a.filter(Number.isFinite)) : null);
  return {
    frames: f.length,
    avgFps: r1((1000 * f.length) / sum),
    avgMs: r2(sum / f.length),
    low1Fps: r1(1000 / low1Ms),
    worstMs: r2(sorted[0]),
    worstFps: r1(1000 / sorted[0]),
    p95Ms: r2(p95Ms),
    calls: Number.isFinite(most(calls)) ? most(calls) : null,
    tris: Number.isFinite(most(tris)) ? most(tris) : null,
  };
}

/**
 * The page's side: a probe started (each frame's time, the renderer's draw calls and triangles), stopped and read. The
 * engine's page's renderer is window.fire.view.renderer (the F3 profiler's); a page of its own may set window.fpsRenderer.
 */
export const PROBE_START = `(() => {
  const P = (window.__fpsProbe = { ms: [], calls: [], tris: [], on: true, last: performance.now() });
  const info = () => (window.fpsRenderer ?? window.fire?.view?.renderer)?.info?.render ?? null;
  const tick = (t) => {
    if (!P.on) return;
    P.ms.push(t - P.last);
    P.last = t;
    const I = info();
    if (I) (P.calls.push(I.calls), P.tris.push(I.triangles));
    requestAnimationFrame(tick);
  };
  requestAnimationFrame((t) => ((P.last = t), requestAnimationFrame(tick)));
  return true;
})()`;
export const PROBE_STOP = `(() => { const P = window.__fpsProbe; if (!P) return null; P.on = false; return { ms: P.ms, calls: P.calls, tris: P.tris }; })()`;

/** A probe over ms of the page's frames (tab: scripts/objectThumbs.mjs openTab's) → frameStats, or null. */
export async function measure(tab, ms = FPS_RULES.stepMs) {
  if (!tab?.evaluate) return null;
  await tab.evaluate(PROBE_START, 10e3);
  await new Promise((r) => setTimeout(r, ms));
  const got = await tab.evaluate(PROBE_STOP, 10e3).catch(() => null);
  return got ? frameStats(got.ms, got) : null;
}
/** The probe started (a flight or a movie measured while it plays), and its stop: → () → frameStats. */
export async function startProbe(tab) {
  await tab.evaluate(PROBE_START, 10e3);
  return async () => {
    const got = await tab.evaluate(PROBE_STOP, 10e3).catch(() => null);
    return got ? frameStats(got.ms, got) : null;
  };
}

/** Made-up numbers for a step of a run without a browser (stable for a label: a mock's runs compare as the same). */
export function mockStats(label, kind = 'step') {
  let h = 2166136261;
  for (const c of `${kind}:${label}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const base = 16.7 + (h % 1000) / 200;
  const ms = Array.from({ length: 120 }, (_, i) => base + (((h >>> (i % 24)) & 7) - 3) * 0.3 + (i % 60 === 59 ? 12 : 0));
  return { ...frameStats(ms, { calls: [200 + (h % 300)], tris: [150000 + (h % 90000)] }), mock: true };
}

/** Entries taken together: each measured one weighted by its frames (fps averaged over all of them), its worst the worst. */
export function overallOf(entries) {
  const E = (entries ?? []).filter((e) => e.frames > 0);
  if (!E.length) return frameStats([]);
  const frames = E.reduce((s, e) => s + e.frames, 0);
  const ms = E.reduce((s, e) => s + e.avgMs * e.frames, 0);
  const pick = (k, f) => (E.some((e) => e[k] != null) ? f(...E.filter((e) => e[k] != null).map((e) => e[k])) : null);
  return { frames, avgFps: r1((1000 * frames) / ms), avgMs: r2(ms / frames), low1Fps: pick('low1Fps', Math.min), worstMs: pick('worstMs', Math.max), worstFps: pick('worstFps', Math.min), p95Ms: pick('p95Ms', Math.max), calls: pick('calls', Math.max), tris: pick('tris', Math.max) };
}

/** One run's frame rates: its steps and flights. */
export class FpsLog {
  constructor({ script, mock = false, page = null } = {}) {
    Object.assign(this, { script, mock: !!mock, page, started: new Date().toISOString(), entries: [] });
  }
  /** A step's or a flight's numbers (stats null: not measured, its reason kept). */
  add(label, kind, stats, why = null) {
    const e = { label, kind, ...(stats ?? frameStats([])), ...(this.mock || stats?.mock ? { mock: true } : {}) };
    if (!stats && why) e.why = why;
    this.entries.push(e);
    return e;
  }
  /** The whole run's (overallOf its entries). */
  overall() {
    return overallOf(this.entries);
  }
  json() {
    return { format: 'fireSim.fpsLog', version: 1, script: this.script, started: this.started, mock: this.mock, page: this.page, overall: { ...this.overall(), ...(this.mock ? { mock: true } : {}) }, entries: this.entries };
  }
  /** fps.json written next to the pictures (CRLF, as the repo's JSON). → its path. */
  write(dir) {
    const file = path.join(dir, FPS_FILE);
    fs.writeFileSync(file, JSON.stringify(this.json(), null, 1).replace(/\n/g, '\r\n') + '\r\n');
    return file;
  }
}

/** The latest earlier run's fps.json beside dir (its parent's other folders), of the same script and kind, or null. */
export function lastRun(dir, script, mock = false, variant = null) {
  const parent = path.dirname(path.resolve(dir));
  let best = null;
  let names = [];
  try {
    names = fs.readdirSync(parent, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return null;
  }
  for (const name of names) {
    const file = path.join(parent, name, FPS_FILE);
    if (path.resolve(parent, name) === path.resolve(dir) || !fs.existsSync(file)) continue;
    try {
      const J = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (J.format !== 'fireSim.fpsLog' || J.script !== script || !!J.mock !== !!mock) continue;
      // (a run of another kind (its page's variant: a person's shell or the blank person, WP-SCRIPTRUN1) not compared)
      if ((J.page?.variant ?? null) !== (variant ?? null)) continue;
      if (!best || J.started > best.started) best = { ...J, file };
    } catch {
      /* (not one of ours) */
    }
  }
  return best;
}

/** Up is better (fps) or down (times, counts). */
const BETTER_UP = { avgFps: true, low1Fps: true, worstFps: true, avgMs: false, worstMs: false, p95Ms: false, calls: false, tris: false };
export const COMPARED = ['avgFps', 'low1Fps', 'worstMs', 'calls', 'tris'];

/** One number against the last run's: { now, before, delta, pct, verdict: 'better' | 'worse' | 'same' | null }. */
export function compareValue(key, now, before, R = FPS_RULES) {
  if (now == null || before == null) return { now: now ?? null, before: before ?? null, delta: null, pct: null, verdict: null };
  const delta = now - before;
  const pct = before !== 0 ? (100 * delta) / Math.abs(before) : null;
  const up = BETTER_UP[key] ?? true;
  const verdict = pct == null || Math.abs(pct) < R.samePct ? 'same' : (delta > 0) === up ? 'better' : 'worse';
  return { now, before, delta: r2(delta), pct: r1(pct), verdict };
}

/**
 * This run against the last: { before (its file and start), overall: { key: compareValue } (over the steps both runs
 * measured, so a run with fewer pictures compares like with like), entries: [{ label, kind, key: compareValue }] (the
 * steps both runs have, by label and kind), shared (how many), verdict (the shared steps' average fps') }.
 */
export function compareRuns(now, before, R = FPS_RULES) {
  if (!before) return null;
  const cmp = (a, b) => Object.fromEntries(COMPARED.map((k) => [k, compareValue(k, a?.[k], b?.[k], R)]));
  const entries = [], A = [], B = [];
  for (const e of now.entries ?? []) {
    const b = (before.entries ?? []).find((q) => q.label === e.label && q.kind === e.kind);
    if (!b) continue;
    entries.push({ label: e.label, kind: e.kind, ...cmp(e, b) });
    if (e.frames > 0 && b.frames > 0) A.push(e), B.push(b);
  }
  const overall = cmp(overallOf(A), overallOf(B));
  return { before: { file: before.file ?? null, started: before.started ?? null }, overall, entries, shared: A.length, verdict: overall.avgFps.verdict };
}

const sign = (v) => (v > 0 ? `+${v}` : `${v}`);
const NAMES = { avgFps: 'fps', low1Fps: '1% low', worstMs: 'worst ms', calls: 'calls', tris: 'triangles' };
/** A compareValue as text: '58.2 fps (+3.1, +5.6%: better)'. */
export function compareText(key, c) {
  if (c.now == null) return `${NAMES[key]} –`;
  if (c.before == null) return `${NAMES[key]} ${c.now}`;
  return `${NAMES[key]} ${c.now} (${sign(c.delta)}, ${sign(c.pct)}%: ${c.verdict})`;
}

/** The lines printed at a run's end: each step's numbers, the whole run's, and the comparison with the last run. */
export function fpsLines(log, cmp = null) {
  const J = log.json ? log.json() : log;
  const tag = J.mock ? ' [mock: no browser, made-up numbers]' : '';
  const L = [`frame rate${tag}:`];
  const fmt = (e) => (e.frames ? `${e.avgFps} fps avg, ${e.low1Fps} 1% low, worst ${e.worstMs} ms${e.calls != null ? `, ${e.calls} calls` : ''}${e.tris != null ? `, ${e.tris} triangles` : ''} (${e.frames} frames)` : `not measured${e.why ? ` (${e.why})` : ''}`);
  for (const e of J.entries) L.push(`  ${e.kind === 'flight' ? 'flight' : 'step  '} ${e.label.padEnd(24)} ${fmt(e)}`);
  L.push(`  whole run                       ${fmt(J.overall)}`);
  if (!cmp) L.push('  (no earlier run of this kind beside it to compare with)');
  else {
    L.push(`  against the last run (${cmp.before.started ?? '?'}; ${cmp.shared} steps both measured): ${COMPARED.map((k) => compareText(k, cmp.overall[k])).join('; ')}`);
    for (const e of cmp.entries) if (e.avgFps.verdict && e.avgFps.verdict !== 'same') L.push(`    ${e.label}: ${compareText('avgFps', e.avgFps)}`);
  }
  return L;
}

/** A run's end: fps.json written, compared with the last run's, the lines printed (log), the comparison kept in it. */
export function finishFps(log, dir, print = (t) => console.log(t)) {
  const before = lastRun(dir, log.script, log.mock, log.page?.variant ?? null);
  const J = log.json();
  const cmp = compareRuns(J, before);
  const file = path.join(dir, FPS_FILE);
  fs.writeFileSync(file, JSON.stringify({ ...J, compared: cmp }, null, 1).replace(/\n/g, '\r\n') + '\r\n');
  for (const L of fpsLines(J, cmp)) print(L);
  return { file, json: J, compared: cmp };
}
