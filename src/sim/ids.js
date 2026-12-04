/**
 * Id counters (PLAN3 DZ; the audit's hazard 7): the numbers given to a ship's men and tasks, a
 * thrown grenade, a helicopter, a physics body and shape, a troop, a torpedo, a rope... Each is a
 * named counter here instead of a `let` of its own module, so that a saved game carries them all
 * (sim/snapshot.js: the meta's `ids`) and a game loaded into a fresh page goes on numbering after
 * the ids it loaded, never giving one of them again.
 *
 *   idCounter(name, first = 1)   the counter { n }: `++c.n` (first id `first`; the counters that
 *                                gave `n++` start their `n` at their first id)
 *   nextId(name)                 ++ the named counter
 *   idState()                    { name: n } of every counter (for a save)
 *   restoreIds(state)            each counter past what the save had (never back: the ids given
 *                                since the page opened stay unique too)
 *   resetIds()                   all back to their start (a test's "fresh page")
 */
const COUNTERS = new Map();

export function idCounter(name, first = 1) {
  let c = COUNTERS.get(name);
  if (!c) COUNTERS.set(name, (c = { n: first - 1, start: first - 1 }));
  return c;
}

export const nextId = (name) => ++idCounter(name).n;

export function idState() {
  const s = {};
  for (const [k, c] of COUNTERS) s[k] = c.n;
  return s;
}

export function restoreIds(state) {
  if (!state || typeof state !== 'object') return;
  for (const [k, n] of Object.entries(state)) {
    if (!Number.isFinite(n)) continue;
    const c = idCounter(k);
    c.n = Math.max(c.n, n);
  }
}

export function resetIds() {
  for (const c of COUNTERS.values()) c.n = c.start;
}
