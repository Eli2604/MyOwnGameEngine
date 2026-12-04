/**
 * The world's event list, one queue for every consumer (PLAN3 DZ; audit #2).
 *
 * `world.events` is an EventList: an Array (so `w.events.push(e)`, `.filter`, `.some`, indexing all
 * keep working) that numbers every event pushed (a sequence number, kept beside it, not on the
 * event) and bounds itself: past MAX events the oldest are dropped down to KEEP. A consumer never
 * keeps an index into it: it reads through a cursor, which remembers the last sequence number it
 * saw, so a trim, a splice by a stage, a `length = 0` or a new world never makes it miss or repeat
 * an event.
 *
 *   emit(w, e)                          push an event (the list made an EventList if it is not yet)
 *   cursor(owner, name, { from })       the consumer's cursor (one per owner and name, kept in a
 *                                       WeakMap: never saved with a snapshot); from 'start' (default:
 *                                       a new list read from its oldest event) or 'now' (only events
 *                                       pushed after the cursor first sees the list)
 *   cur.read(src = owner)               the events new since the last read; src a world (its
 *                                       .events) or a list. A different list than last time (a new
 *                                       world, `w.events = []`) starts the cursor again per `from`.
 *   recent(w, n, keep?)                 the last n events that pass keep (newest last), scanning back
 *   trimEvents(w, keep)                 drop all but the newest `keep` (cursors unaffected)
 *   eventsOf(w)                         w.events as an EventList (upgrading a plain array in place)
 */

export const MAX = 8192; // a list longer than this is trimmed...
export const KEEP = 4096; // ...to this many (a cursor more than KEEP events behind loses the oldest)

const EMPTY = Object.freeze([]);

export class EventList extends Array {
  static get [Symbol.species]() {
    return Array; // (.filter, .slice, .map give plain arrays)
  }

  constructor(n) {
    super();
    if (typeof n === 'number') this.length = n; // (Array's own calls, not used: species is Array)
    Object.defineProperty(this, 'seqOf', { value: new WeakMap(), writable: true });
    Object.defineProperty(this, 'seq', { value: 0, writable: true }); // the last number given
  }

  push(...es) {
    for (const e of es) {
      if (e && typeof e === 'object') this.seqOf.set(e, ++this.seq);
      else ++this.seq;
      super.push(e);
    }
    if (this.length > MAX) this.splice(0, this.length - KEEP);
    return this.length;
  }

  /** Index of the first event whose number is greater than s (binary search; unnumbered count as older). */
  after(s) {
    let lo = 0, hi = this.length;
    // fast path: everything new is at the end, contiguous
    const n = this.length;
    if (n && (this.seqOf.get(this[n - 1]) ?? 0) <= s) return n;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if ((this.seqOf.get(this[m]) ?? 0) > s) hi = m;
      else lo = m + 1;
    }
    return lo;
  }

  /** The number of the oldest event kept (0 if empty). */
  firstSeq() {
    return this.length ? this.seqOf.get(this[0]) ?? 0 : 0;
  }

  /** A plain array (or anything iterable) as an EventList, its events numbered in order. */
  static wrap(arr) {
    if (arr instanceof EventList) return arr;
    const L = new EventList();
    if (arr) for (const e of arr) L.push(e);
    return L;
  }
}

/** w.events as an EventList (a plain array replaced by one holding the same events). */
export function eventsOf(w) {
  if (!w) return null;
  const L = w.events;
  if (L instanceof EventList) return L;
  if (L != null && !Array.isArray(L)) return null;
  return (w.events = EventList.wrap(L));
}

/** Push an event to the world's list. */
export function emit(w, e) {
  const L = eventsOf(w);
  if (L) L.push(e);
  return e;
}

/** Drop all but the newest `keep` events (the cursors carry on). */
export function trimEvents(w, keep = KEEP) {
  const L = w?.events;
  if (L && L.length > keep) L.splice(0, L.length - keep);
}

/** The last n events passing keep(e), oldest first; stops after `scan` events looked at. */
export function recent(w, n = 1, keep = null, scan = 400) {
  const L = w?.events ?? (Array.isArray(w) ? w : null);
  const out = [];
  if (!L) return out;
  for (let k = L.length - 1, s = 0; k >= 0 && out.length < n && s < scan; k--, s++) if (!keep || keep(L[k])) out.push(L[k]);
  return out.reverse();
}

export class Cursor {
  constructor(owner, name, { from = 'start' } = {}) {
    this.owner = owner;
    this.name = name;
    this.from = from;
    this.list = null;
    this.seq = 0; // the last event's number read (an EventList)
    this.at = 0; // the index read to (a plain array, not upgraded: the old way, reset when it shrinks)
    this.missed = 0; // events trimmed before this cursor read them
    this.nextFrom = null;
  }

  /**
   * Start again on a list (a new world, a list replaced), from its start or from now. With no list:
   * the next list read starts the cursor (as a new world would), from `from`.
   */
  reset(list = null, from = this.from) {
    this.list = list;
    this.nextFrom = list ? null : from;
    if (!list) return;
    if (list instanceof EventList) this.seq = from === 'now' ? list.seq : Math.max(0, list.firstSeq() - 1);
    else this.at = from === 'now' ? list.length : 0;
  }

  /** The events new since the last read (an array; empty and frozen when none). */
  read(src = this.owner) {
    let L = Array.isArray(src) ? src : src && typeof src === 'object' ? (src.events instanceof EventList ? src.events : eventsOf(src)) : null;
    if (!L) return EMPTY;
    if (L !== this.list) this.reset(L, this.nextFrom ?? this.from);
    if (L instanceof EventList) {
      if (L.seq === this.seq) return EMPTY;
      const i = L.after(this.seq);
      if (i === 0 && L.length && L.firstSeq() > this.seq + 1) this.missed += L.firstSeq() - this.seq - 1;
      this.seq = L.seq;
      return i >= L.length ? EMPTY : L.slice(i);
    }
    if (this.at > L.length) this.at = 0;
    if (this.at === L.length) return EMPTY;
    const out = L.slice(this.at);
    this.at = L.length;
    return out;
  }

  /** Mark everything in the list as read (nothing returned). */
  skip(src = this.owner) {
    this.read(src);
  }
}

const CURSORS = new WeakMap();
const WORLD_CURSORS = new WeakMap();

/**
 * The cursor `name` of `owner` on the world w: one per world, kept while the owner looks at another
 * (a film moving between its places reads each place's events on from where it left them).
 */
export function worldCursor(owner, w, name = 'default', opts) {
  let byWorld = WORLD_CURSORS.get(owner);
  if (!byWorld) WORLD_CURSORS.set(owner, (byWorld = new WeakMap()));
  let m = byWorld.get(w);
  if (!m) byWorld.set(w, (m = new Map()));
  let c = m.get(name);
  if (!c) m.set(name, (c = new Cursor(owner, name, opts)));
  return c;
}

/** The cursor `name` of `owner` (a world for the sim's consumers, a renderer, a sound engine...). */
export function cursor(owner, name = 'default', opts) {
  let m = CURSORS.get(owner);
  if (!m) CURSORS.set(owner, (m = new Map()));
  let c = m.get(name);
  if (!c) m.set(name, (c = new Cursor(owner, name, opts)));
  return c;
}
