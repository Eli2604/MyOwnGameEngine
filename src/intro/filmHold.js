/**
 * A film held while its place comes in (src/intro/introPlayer.js): after a jump, or when the film
 * moves to another place, the new place's surface is meshed, its shader programs compile in the
 * background (render/asyncCompile.js: what is still compiling is drawn with plain stand-ins) and
 * the full figures load. Played on meanwhile, a beat that waits on an event went on without
 * being seen (the camera on a wall, on the ceiling, black) and the stand-ins glared. Held, the
 * film and the world wait (no dt) on the moment the jump landed on, and go on once the scene is
 * all in, or after `max` s regardless (a slow machine; a scene that never says it is ready); while
 * what it waits on still moves on (busy: the figures' sculpt going, render/people.js), up to `busyMax` s.
 *
 *   const H = new FilmHold();
 *   H.start('jump', { max: 90, busyMax: 150, still: false });   // still: held till release(), ready or not (a capture)
 *   if (H.update(ready, busy)) dt = 0;                           // each frame: held now? (busy: still loading, not stalled)
 *   H.release();  H.held  H.reason  H.waited (s)
 */
export class FilmHold {
  constructor({ now = () => performance.now() } = {}) {
    this.now = now;
    this.held = false;
    this.reason = null;
    this.t0 = 0;
    this.max = 0;
    this.still = false;
    this.readyFor = 0;
    this.log = [];
  }
  /** Hold from now: for `max` s at most (unless still), and at least `min` s. */
  start(reason, { max = 90, busyMax = max, min = 0, still = false } = {}) {
    this.held = true;
    this.reason = reason;
    this.t0 = this.now();
    this.max = max;
    this.busyMax = Math.max(max, busyMax);
    this.min = min;
    this.still = !!still;
    this.readyFor = 0;
    return this;
  }
  get waited() {
    return this.held ? (this.now() - this.t0) / 1000 : 0;
  }
  /** Held this frame? ready: the scene all in now (main.js sceneReady). Two ready frames in a row let it go. */
  update(ready, busy = false) {
    if (!this.held) return false;
    if (this.still) return true;
    const s = this.waited;
    this.readyFor = ready ? this.readyFor + 1 : 0;
    // (past max only while what it waits on still moves on: the figures framed, PLAN3 ED)
    const max = busy ? this.busyMax : this.max;
    if ((this.readyFor >= 2 && s >= this.min) || s >= max) this.release(s >= max && this.readyFor < 2 ? 'timeout' : 'ready');
    return this.held;
  }
  release(how = 'released') {
    if (!this.held) return;
    this.log.push({ reason: this.reason, how, s: +this.waited.toFixed(1) });
    this.held = false;
    this.still = false;
    this.reason = null;
  }
}
