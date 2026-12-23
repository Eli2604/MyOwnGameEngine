/**
 * One aircraft on a runway at a time (FEAT-238 RT5; no three.js, no DOM): the runway's bookings, a take-off or a
 * landing each an interval of time it holds the runway, kept apart by a separation (the wake). A take-off is booked at
 * the earliest free time (it holds short of the runway till then); a landing held longer than maxHold at the approach
 * fix goes around instead, and is booked again goAround seconds later (as often as it must).
 *
 *   const R = new RunwayScheduler({ separationS, maxHoldS, goAroundS })
 *   R.request(runwayId, { flight, kind: 'takeoff' | 'landing', wantT, durationS })
 *        → { flight, kind, start, end, heldS (from wantT), goAround, goArounds }
 *   R.release(flight)        its bookings taken off every runway → how many
 *   R.bookings(runwayId)     the runway's bookings by their start (copies)
 *   R.freeAt(runwayId, t)    no booking (with its separation) covers t
 *   R.prune(t)               bookings over before t forgotten
 *
 * Deterministic: no timers, no clock of its own. (Plan 1 chunk 2: the local model's structure, written over by claude.)
 */
export class RunwayScheduler {
  constructor({ separationS = 90, maxHoldS = 120, goAroundS = 300 } = {}) {
    this.separationS = separationS;
    this.maxHoldS = maxHoldS;
    this.goAroundS = goAroundS;
    /** runwayId → [{ flight, kind, start, end }] by start */
    this.runways = new Map();
  }

  /** The earliest start >= t at which [start, start + d] is clear of every booking widened by the separation. */
  earliest(runwayId, t, d) {
    const list = this.runways.get(runwayId) ?? [];
    const sep = this.separationS;
    let start = t;
    // (moved past each booking it meets, until a pass moves it no more: the list is by start, so one pass mostly)
    for (let moved = true, guard = 0; moved && guard < 1000; guard++) {
      moved = false;
      for (const b of list) {
        if (start < b.end + sep && start + d > b.start - sep) {
          start = b.end + sep;
          moved = true;
        }
      }
    }
    return start;
  }

  book(runwayId, b) {
    let list = this.runways.get(runwayId);
    if (!list) this.runways.set(runwayId, (list = []));
    list.push(b);
    list.sort((p, q) => p.start - q.start);
    return b;
  }

  request(runwayId, { flight, kind = 'takeoff', wantT, durationS }, _first = wantT, _n = 0) {
    const d = Math.max(0, +durationS || 0);
    const start = this.earliest(runwayId, wantT, d);
    if (kind === 'landing' && start - wantT > this.maxHoldS && _n < 50) {
      // (too long a hold: it goes around and asks again)
      return this.request(runwayId, { flight, kind, wantT: wantT + this.goAroundS, durationS: d }, _first, _n + 1);
    }
    const b = this.book(runwayId, { flight, kind, start, end: start + d });
    return { ...b, heldS: start - _first, goAround: _n > 0, goArounds: _n };
  }

  release(flight) {
    let n = 0;
    for (const [id, list] of this.runways) {
      const keep = list.filter((b) => b.flight !== flight);
      n += list.length - keep.length;
      this.runways.set(id, keep);
    }
    return n;
  }

  /** Bookings that ended before t taken off (a long run's list kept short). */
  prune(t) {
    for (const [id, list] of this.runways) this.runways.set(id, list.filter((b) => b.end + this.separationS >= t));
  }

  bookings(runwayId) {
    return (this.runways.get(runwayId) ?? []).map((b) => ({ ...b }));
  }

  freeAt(runwayId, t) {
    const sep = this.separationS;
    return !(this.runways.get(runwayId) ?? []).some((b) => t >= b.start - sep && t <= b.end + sep);
  }
}
