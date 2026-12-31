/**
 * The story across the zones of a world of places (FEAT-475, WP-FALKLANDS2; docs/engine/editor/story.md, the story across
 * zones): each zone runs its own world (main.js zoneSims: the one you are in steps, the others are frozen or run near as
 * neighbours), and the Story runner (story/runner.js) reads the world you are in. So that a condition met in one zone
 * can carry a beat in another, this keeps what the story asked of each zone's world the last time it saw it:
 *
 *  - a condition on a group, a character or an object (story.js holds: { group }, { agent }, { object }) is read in the
 *    world you are in now (and in each other zone's world the runner's hooks give, `worlds()`: those built and running
 *    near) and kept per zone; the zones not seen now count as they were last seen. The answer is all the zones' counts
 *    added (members, dead, down …; an object's left the least of those placed), so "the raiders down" holds in the town
 *    once they were seen down at the coast. A condition naming a zone (`zone: 'coast-1'`) reads that zone's only.
 *    What a zone shows now is what counts for it: a group seen nowhere in it any more is taken out of it (carried
 *    across a border: ai/groupCrossing.js, found in the next one).
 *  - an action naming a zone (`action: { zone, … }`: a character's attitude, his feel, an object spawned or taken out)
 *    taken while you are in another is kept and done in that zone's world when it is there: a running neighbour's at
 *    once (the hooks' `worlds()`), else as you walk into it. Its message is shown at once, where you are.
 *
 * Pure: no DOM, no three.js (test/storyZones.test.js).
 *
 *   new ZoneMemory()
 *   M.read(kind, name, here, others, readIn, zone?)  → the state over the zones (mergeStates); here: { zone, world } the
 *                                                     one you are in, others: [{ zone, world }], readIn(world) → a state
 *   M.defer(zone, action)                            kept for that zone
 *   M.take(zone)                                     → the actions kept for it (taken off the list)
 *   M.pendingZones()                                 → the zones with actions waiting
 *   splitAction(a, here)                             → { now, later: { zone, action } | null }: what is done here at once
 *                                                     (the message, a scene loaded, the story's own) and what waits
 *   mergeStates(kind, list)                          the states of one name in several zones as one
 *   isSeen(kind, s)                                  a state that finds something (members, a character, an object)
 */

const SUM = {
  group: ['members', 'dead', 'down', 'asleep', 'alerted', 'seen', 'fled', 'joined', 'alive'],
  agent: ['found', 'alive', 'dead', 'down', 'asleep', 'alerted', 'fled', 'joined'],
  object: ['placed', 'voxels', 'burning', 'removed', 'pickups', 'picked'],
};

/** Does a state find anything there (a group's members, a character, an object placed, removed or a pickup)? */
export function isSeen(kind, s) {
  if (!s) return false;
  if (kind === 'group') return (s.members ?? 0) > 0;
  if (kind === 'agent') return (s.found ?? 0) > 0;
  return (s.placed ?? 0) > 0 || (s.removed ?? 0) > 0 || (s.pickups ?? 0) > 0;
}

/** The states of one name in several zones as one: the counts added; an object's left the least of the zones it is placed in. */
export function mergeStates(kind, list) {
  const L = (list ?? []).filter(Boolean);
  const out = {};
  for (const k of SUM[kind] ?? []) out[k] = L.reduce((s, q) => s + (q[k] ?? 0), 0);
  if (kind === 'object') {
    const placed = L.filter((q) => (q.placed ?? 0) > 0);
    out.left = placed.length ? Math.min(...placed.map((q) => q.left ?? 0)) : 0;
  }
  return out;
}

/** What of an action is done at once where you are, and what waits for its zone (an action naming another zone). */
export function splitAction(a, here) {
  if (!a || !a.zone || a.zone === here) return { now: a, later: null };
  const { zone, message, load, place, ...rest } = a;
  const now = { ...(message ? { message } : {}), ...(load ? { load } : {}), ...(place ? { place } : {}) };
  return { now, later: Object.keys(rest).length ? { zone, action: rest } : null };
}

export class ZoneMemory {
  constructor() {
    /** `${kind}|${name}` → Map(zone → state) */
    this.seen = new Map();
    /** zone → [action] */
    this.waiting = new Map();
  }
  /**
   * A group's, character's or object's state over the zones: here's world read now and kept (what it does not find there
   * taken out of here's), the others' given read the same way, the rest as last seen; zone: that zone's only.
   */
  read(kind, name, here, others, readIn, zone = null) {
    const key = `${kind}|${String(name ?? '').trim().toLowerCase()}`;
    let Z = this.seen.get(key);
    if (!Z) this.seen.set(key, (Z = new Map()));
    // (a scene of no zones: its one world, under '')
    const look = (q) => {
      if (!q?.world) return;
      const z = q.zone ?? '';
      const s = readIn(q.world);
      if (isSeen(kind, s)) Z.set(z, s);
      else Z.delete(z);
    };
    look(here);
    for (const q of others ?? []) if (q && q.zone != null && q.zone !== here?.zone) look(q);
    if (zone != null) return mergeStates(kind, Z.has(zone) ? [Z.get(zone)] : []);
    return mergeStates(kind, [...Z.values()]);
  }
  defer(zone, action) {
    if (zone == null || !action) return;
    if (!this.waiting.has(zone)) this.waiting.set(zone, []);
    this.waiting.get(zone).push(action);
  }
  take(zone) {
    const L = this.waiting.get(zone) ?? [];
    this.waiting.delete(zone);
    return L;
  }
  pendingZones() {
    return [...this.waiting.keys()];
  }
}
