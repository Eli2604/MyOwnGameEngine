/**
 * Which full figure (operator/rig.js OperatorFigure) draws which person of the world, built a few
 * at a time and kept for reuse.
 *
 * A figure is costly to build (its skinned meshes bound to a skeleton of its own, its parts and
 * gear, a mixer with an action for every clip, its outfit's pieces): a riot of 80 coming near
 * the camera asked for two dozen at once and the page stopped for that frame. So:
 *
 *  - Built within a budget each frame: at most FIGURE_BUILD.perFrame, and no more once the
 *    builds of this frame have taken FIGURE_BUILD.ms (at least one a frame, so it gets on). The
 *    nearest first. Those still waiting are drawn meanwhile as the instanced low-poly human
 *    (render/crowdFigures.js), in their outfit's colours and at their size: the step small.
 *  - Pooled: a person who leaves (out of the detail range, back to the far crowd) gives his
 *    figure back, hidden; the next one with the same loadout (the figure is made with it: armed
 *    or bare-handed) takes it, made over (reset) as new, before anything is built.
 *    A figure that cannot be made over (its rifle dropped) is disposed of instead.
 *
 *   const P = new FigurePool({ build(e), reset(f, e), hide(f), dispose(f), loadout(e), reusable(f) });
 *   P.assign(list, distanceOf, first) → { built, waiting: [e...] }; P.of(e) → its figure or undefined
 *   P.release()  every figure given back (hidden, kept): an edit's rebuild of the same place (render/enemies.js, WP-PLACEFAST);
 *                each man of it built again takes the one he had (o.who(e): who he is, his name and his object's index),
 *                else one of his loadout; only those new to the place are built
 *   (first(f, e): what a new figure's first frame costs (his looks and body put on: render/enemies.js dressOperator), done
 *   as he is built and counted in the frame's FIGURE_BUILD.ms; WP-FANTASYLOAD: the Fantasy village's nine figures were
 *   built three a frame within 6 ms each, then all dressed in the same frames, 1.3-1.6 s a frame in node)
 */
export const FIGURE_BUILD = { perFrame: 3, ms: 6, keep: 40 };

export class FigurePool {
  constructor(o) {
    this.o = o;
    this.figs = new Map(); // person → figure
    this.free = []; // hidden figures, ready for someone else
    this.all = new Set();
    this.stats = { built: 0, reused: 0, disposed: 0, maxPerFrame: 0, worstMs: 0 };
    this.now = o.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  }

  of(e) {
    return this.figs.get(e);
  }

  loadoutOf(e) {
    return this.o.loadout ? this.o.loadout(e) : e.loadout ?? 'rifle';
  }

  /**
   * The figures for this frame's people (list; `dist(e)`: how far from the camera, the nearest
   * built first). Returns how many were built now and who waits for a figure (drawn meanwhile as
   * the far figures are). first(f, e): his first dressing, timed with his build (above).
   */
  assign(list, dist = null, first = null) {
    const here = new Set(list);
    for (const [e, f] of this.figs)
      if (!here.has(e)) {
        this.figs.delete(e);
        this.give(f);
      }
    const want = list.filter((e) => !this.figs.has(e));
    if (want.length > 1 && dist) {
      const d = new Map(want.map((e) => [e, dist(e)]));
      want.sort((a, b) => d.get(a) - d.get(b));
    }
    const waiting = [];
    let built = 0, ms = 0;
    for (const e of want) {
      const lo = this.loadoutOf(e);
      // (a figure's key: its loadout, or what it was made as: the bare body, render/bareFigure.js; the one he had
      // before a rebuild of his place first: release)
      const fits = (f) => (f.poolKey ?? f.loadout) === lo;
      const who = this.o.who && this.free.some((f) => f.poolWas != null) ? this.o.who(e) : null;
      let k = who != null ? this.free.findIndex((f) => f.poolWas === who && fits(f)) : -1;
      if (k < 0) k = this.free.findIndex(fits);
      if (k >= 0) {
        const f = this.free.splice(k, 1)[0];
        f.poolWas = null;
        this.o.reset?.(f, e);
        this.figs.set(e, f);
        this.stats.reused++;
        continue;
      }
      if (built >= FIGURE_BUILD.perFrame || (built > 0 && ms >= FIGURE_BUILD.ms)) {
        waiting.push(e);
        continue;
      }
      const t0 = this.now();
      const f = this.o.build(e, lo);
      if (first && f) first(f, e);
      ms += this.now() - t0;
      built++;
      this.all.add(f);
      this.figs.set(e, f);
    }
    this.stats.built += built;
    this.stats.maxPerFrame = Math.max(this.stats.maxPerFrame, built);
    this.stats.worstMs = Math.max(this.stats.worstMs, ms);
    this.lastBuilt = built;
    return { built, waiting };
  }

  /** A figure back: hidden, for the next one (or disposed of: not reusable, or the pool is full). */
  give(f) {
    if ((this.o.reusable && !this.o.reusable(f)) || this.free.length >= FIGURE_BUILD.keep) {
      this.all.delete(f);
      this.o.dispose?.(f);
      this.stats.disposed++;
      return;
    }
    this.o.hide?.(f);
    this.free.push(f);
  }

  /**
   * Every figure given back, hidden and kept for the next ones (an edit's rebuild of the same place: its men are new
   * objects, the same men; WP-PLACEFAST; and a crossing into the next area of a world of places, whose people take the
   * figures of the area left by kind, WP-ISLEFRAMES). Who each was kept on it (o.who) for his own to take it again. Those not
   * reusable, or past the pool's keep, are disposed of as give() does.
   */
  release() {
    const keep = FIGURE_BUILD.keep;
    FIGURE_BUILD.keep = Math.max(keep, this.figs.size + this.free.length);
    try {
      for (const [e, f] of this.figs) {
        f.poolWas = this.o.who ? this.o.who(e) : null;
        this.give(f);
      }
    } finally {
      FIGURE_BUILD.keep = keep;
    }
    this.figs.clear();
    this.stats.released = (this.stats.released ?? 0) + 1;
  }

  /** How many free figures of a kind (its pool key: the loadout, or what it was made as) are kept. */
  spareOf(key) {
    let n = 0;
    for (const f of this.free) if ((f.poolKey ?? f.loadout) === key) n++;
    return n;
  }

  /**
   * Figures built ahead, hidden, for people who are coming (the area you are walking into: render/enemies.js
   * prepareFigures): for each key wanted (a list of pool keys, one an expected person) not already free, one built
   * while the call has had under ms. → whether every one wanted is there.
   */
  prepare(keys, ms = FIGURE_BUILD.ms) {
    const t0 = this.now();
    const have = new Map();
    for (const f of this.free) {
      const k = f.poolKey ?? f.loadout;
      have.set(k, (have.get(k) ?? 0) + 1);
    }
    for (const k of keys) {
      const n = have.get(k) ?? 0;
      if (n > 0) {
        have.set(k, n - 1);
        continue;
      }
      // (the pool full: nothing more kept ahead)
      if (this.free.length >= FIGURE_BUILD.keep) return true;
      if (this.now() - t0 >= ms) return false;
      const f = this.o.build(null, k);
      if (!f) return false;
      this.all.add(f);
      this.o.hide?.(f);
      this.free.push(f);
      this.stats.ahead = (this.stats.ahead ?? 0) + 1;
    }
    return true;
  }

  /** Every figure disposed of (a new scene). */
  clear() {
    for (const f of this.all) this.o.dispose?.(f);
    this.all.clear();
    this.figs.clear();
    this.free.length = 0;
  }
}
