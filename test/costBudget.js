// The cost tests' clock, robust on a loaded machine (PLAN3 HJ): a budget in ms is the budget on the
// machine idle; while the run's own reference work (a fixed piece of typed-array arithmetic, the
// kind the simulation does) is measured slower than it is idle, the budget is scaled by as much.
// Both are timed as the best of a few rounds (a round a moment of the machine; the best one the least
// disturbed), so a spike of other work does not fail a test and a real regression still does:
// on an idle machine the scale is 1 and the budget the one the test names.
//
//   import { costOf, budget } from './costBudget.js';
//   const ms = costOf(() => step(), { n: 100 });        // ms a call: the best of the rounds
//   assert.ok(ms < budget(1.0), `${ms} ms (budget ${budget(1.0)})`);

/** ms the reference work takes on the laptop idle (its best round; measured there, PLAN3 HJ). */
export const REF_IDLE_MS = 1.9;
const REF_N = 1 << 16;
const _a = new Float32Array(REF_N), _b = new Float32Array(REF_N);
for (let i = 0; i < REF_N; i++) _a[i] = (i % 97) * 0.01;

/** One round of the reference work: a smoothing stencil and a square root over 64 k floats, 8 times. */
function refWork() {
  let s = 0;
  for (let k = 0; k < 8; k++) {
    for (let i = 1; i < REF_N - 1; i++) _b[i] = Math.sqrt(_a[i - 1] * 0.25 + _a[i] * 0.5 + _a[i + 1] * 0.25 + k);
    for (let i = 0; i < REF_N; i++) s += _b[i];
  }
  return s;
}

/** ms a call of fn, the best of `rounds` rounds of n calls each (a warm-up round first). */
export function costOf(fn, { n = 1, rounds = 5 } = {}) {
  for (let i = 0; i < Math.min(n, 3); i++) fn();
  let best = Infinity;
  for (let r = 0; r < rounds; r++) {
    const t0 = performance.now();
    for (let i = 0; i < n; i++) fn();
    best = Math.min(best, (performance.now() - t0) / n);
  }
  return best;
}

/** ms the reference work takes now (the best of its rounds). */
export function refMs() {
  return costOf(refWork, { n: 1, rounds: 9 });
}

/** How much slower the machine is now than idle (1 at least: a fast machine is not given less). */
export function slowness() {
  const ms = refMs();
  return Math.max(1, ms / REF_IDLE_MS);
}

let _scale = null;
/** A budget (ms on the idle laptop) as it is on the machine now (its slowness measured once a file). */
export function budget(ms) {
  _scale ??= slowness();
  return ms * _scale;
}
/**
 * A budget (ms on the idle laptop) as the machine is at this moment (its slowness measured now):
 * for a test whose cost is measured at the end, after the parallel suite has loaded the machine.
 */
export function budgetNow(ms) {
  return ms * slowness();
}
/**
 * The parallel suite's allowance for memory-heavy steps. `npm test` runs a test file on every core,
 * and a step that walks the world's arrays then measures up to twice its idle cost here (16 cores,
 * 8 test files at once, 2026-12-28); the small cache-bound reference above runs at its idle speed
 * meanwhile, so budget()/budgetNow() do not see it. A test with such a step takes
 * `budgetNow(ms * PARALLEL_SLACK)` and names both numbers in its message; run alone, the named
 * budget is the one that holds. It stays a bound: a real regression of twice the step's cost still
 * fails on a run of the file by itself.
 */
export const PARALLEL_SLACK = 2;
/** The scale budget() applies (for the messages). */
export const budgetScale = () => (_scale ??= slowness());
