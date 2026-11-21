/**
 * Where a step's time goes (PLAN3 phase GL; the app's profiler, ui/profiler.js, F3): the
 * simulation's step marks its parts as it goes (lap('air'), lap('squads'), ...); while the
 * profiler is on each lap's time is added to its part (performance.now between marks), and
 * frame() closes a frame: each part's ms in it, averaged over the last second or so. Off, a lap
 * is one test of a flag.
 *
 *   PROF.on            measuring
 *   lap(name)          the time since the last mark to the part before it; name is the next
 *   lap(null)          the last part ended (nothing runs between steps)
 *   frame(dt)          the frame's sums into the running averages (PROF.avg: name → ms a frame)
 */
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export const PROF = { on: false, cur: null, t0: 0, sum: new Map(), avg: new Map(), steps: 0, stepsAvg: 0, frames: 0 };

export function lap(name) {
  if (!PROF.on) return;
  const t = now();
  if (PROF.cur) PROF.sum.set(PROF.cur, (PROF.sum.get(PROF.cur) ?? 0) + (t - PROF.t0));
  PROF.cur = name;
  PROF.t0 = t;
}

/** The frame's sums into the averages (a time constant of ~1 s at 60 frames a second). */
export function frame(k = 1 / 60) {
  if (!PROF.on) return;
  const a = PROF.frames++ ? k : 1;
  for (const [n, v] of PROF.avg) if (!PROF.sum.has(n)) PROF.avg.set(n, v * (1 - a));
  for (const [n, v] of PROF.sum) PROF.avg.set(n, (PROF.avg.get(n) ?? 0) * (1 - a) + v * a);
  PROF.stepsAvg = PROF.stepsAvg * (1 - a) + PROF.steps * a;
  PROF.sum.clear();
  PROF.steps = 0;
}

/** On or off; off forgets what it had. */
export function setProfiling(on) {
  PROF.on = !!on;
  PROF.cur = null;
  PROF.sum.clear();
  if (!on) {
    PROF.avg.clear();
    PROF.frames = 0;
  }
}

/** The parts by their time a frame, most first: [[name, ms], ...], and their total. */
export function report() {
  const rows = [...PROF.avg].filter(([, v]) => v > 0.0005).sort((a, b) => b[1] - a[1]);
  return { rows, total: rows.reduce((s, r) => s + r[1], 0), steps: PROF.stepsAvg };
}
