import { World } from './world.js';
import { buildWorld } from './createSimulation.js';
import { simRandom } from './rng.js';
import { workers } from '../ui/workers.js';
import { entriesOf } from '../objects/sceneEntries.js';

/**
 * Places of a world built ahead, in the background: the scenery of a place you have not been to
 * yet (the island seen from the flight deck) is drawn from its real world (render/scenery.js),
 * not a placeholder. Built as createSimulation builds it (createSimulation.js: buildWorld), in a
 * worker (sim/prebuild.worker.js) so the page never waits for it, one at a time, the biggest on
 * the screen first; never simulated. Going there later takes the same world (`take`): entering
 * is quicker too, and what you saw is what you find.
 *
 * A world is its simulation's arrays (the island ~170 MB, the lake house's ~340 MB): at most
 * `maxBytes` are kept built ahead; the one not asked for the longest goes first (asked for: big
 * enough on the screen, main.js: updateProxies). Places too small on the screen for more than
 * their stand-in are not built at all.
 *
 * Without workers (tests, a page that cannot start one) it builds on the main thread, one place
 * per idle moment.
 */
/** A want at or over this is an area you are about to walk into (main.js wantArea), not scenery seen. */
export const URGENT = 1e6;
/** At or over this: the area you are walking or driving up to (main.js prepareNext), before the other areas near. */
export const AHEAD = 2e7;

export class Prebuild {
  constructor({ makeWorker = defaultWorker, delay = 1.5 } = {}) {
    this.makeWorker = makeWorker;
    this.delay = delay; // s after a (re)load before the first build: the first interaction comes first
    this.gen = 0;
    this.built = new Map(); // name -> { sig, built: { world, ignitions, spawn } }
    this.wanted = new Map(); // name -> { desc, sig, priority }
    this.busy = null; // { name, sig, gen }
    this.since = now();
    this.worker = undefined; // (made on first use; null: none to be had)
    this.onReady = null; // (name) => …: a place's world has arrived
    this.stats = { builds: 0, ms: 0, last: null, bytes: 0, evicted: 0 };
    this.maxBytes = 600e6;
    this.keep = 20; // s a built world asked for is safe from eviction
  }

  /** A new scene, or a restart: forget what was built (a build under way is dropped when it comes). */
  reset() {
    this.gen++;
    this.built.clear();
    this.wanted.clear();
    this.busy = null;
    this.since = now();
  }

  /** The world built for place `name` (not yet taken), or null. */
  world(name) {
    return this.built.get(name)?.built.world ?? null;
  }

  has(name) {
    return this.built.has(name) || this.busy?.name === name;
  }

  /** Bytes of the worlds kept built ahead. */
  bytes() {
    let b = 0;
    for (const e of this.built.values()) b += e.bytes;
    return b;
  }

  /**
   * Make room for `need` more bytes: the worlds not asked for the longest go first (none asked
   * for in the last `keep` s). urgent (an area you are about to walk into, whose edge holds till it
   * is built: main.js prepareNext): then also those asked for only as scenery (priority under
   * URGENT), the least wanted first, however lately (PLAN3 GF: the Fantasy isle's village held at
   * its edges to the island and the siege, the places seen round it filling the budget). Whether
   * there is room now.
   */
  makeRoom(need, urgent = false) {
    const t = now();
    // (urgent: a level, 1 an area near, 2 the one you are going to: it may let go of those of a lower level; on the
    // Fantasy isle a dozen areas are near at once and the budget holds a few: by the camera alone the island, the
    // one walked up to, could not be built for the others near; PLAN3 GF)
    const lv = urgent === true ? 1 : +urgent || 0;
    const old = [...this.built].filter(([, e]) => t - e.seen > this.keep).sort((a, b) => a[1].seen - b[1].seen);
    if (lv) old.push(...[...this.built].filter(([, e]) => t - e.seen <= this.keep && this.urgent(e, t) < lv).sort((a, b) => (a[1].priority ?? 0) - (b[1].priority ?? 0)));
    while (this.bytes() + need > this.maxBytes && old.length) {
      this.built.delete(old.shift()[0]);
      this.stats.evicted++;
    }
    this.stats.bytes = this.bytes();
    return this.bytes() + need <= this.maxBytes;
  }

  /**
   * Ask for place `name` to be built from `desc` (what createSimulation is given for it), the
   * biggest `priority` (its size on the screen) first. Asking again updates the priority.
   */
  want(name, desc, priority = 0) {
    const b = this.built.get(name);
    if (b) this.touch(name, priority);
    if (this.has(name)) return;
    const sig = signature(desc);
    this.wanted.set(name, { desc, sig, priority });
    this.pump();
  }

  /**
   * Place `name` asked for again at `priority` without its description: built (touched), being built, or waiting
   * (its priority changed). Whether it was; if not, want(name, desc) it (main.js wantPlace: a description made and
   * measured only once while it waits, not every second for every place inside the one you are in).
   */
  rewant(name, priority = 0) {
    if (this.built.has(name)) return this.touch(name, priority), true;
    if (this.busy?.name === name) return true;
    const q = this.wanted.get(name);
    if (!q) return false;
    q.priority = priority;
    this.pump();
    return true;
  }

  /**
   * A world built ahead still wanted at `priority` (seen now: kept); asked for urgently it stays urgent for `keep`
   * s, whatever it is asked for as scenery meanwhile (an area you are near, built, then asked for by its size on the
   * screen, was let go for the next one near and built again: 30 times in two minutes on the Fantasy isle; PLAN3 GF).
   * Whether it is built.
   */
  touch(name, priority = 0) {
    const b = this.built.get(name);
    if (!b) return false;
    const t = now();
    b.seen = t;
    b.priority = priority;
    if (priority >= URGENT) b.urgentAt = t;
    if (priority >= AHEAD) b.aheadAt = t;
    return true;
  }

  /** How urgently it was asked for within the last `keep` s: 2 the area you are going to, 1 one near, 0 not. */
  urgent(e, t = now()) {
    const p = e.priority ?? 0;
    if (p >= AHEAD || t - (e.aheadAt ?? -Infinity) <= this.keep) return 2;
    return p >= URGENT || t - (e.urgentAt ?? -Infinity) <= this.keep ? 1 : 0;
  }

  /** Not wanted any more (gone from the view before its turn). */
  drop(name) {
    this.wanted.delete(name);
  }

  /**
   * The built world of place `name` if it was built from the same description (it becomes the
   * zone's own: createSimulation(desc, taken)), else null.
   */
  take(name, desc) {
    const b = this.built.get(name);
    this.wanted.delete(name);
    if (!b) return null;
    this.built.delete(name);
    return b.sig === signature(desc) ? b.built : null;
  }

  /** Start the next build, if none is under way and the page has had its moment. */
  pump() {
    if (this.busy || !this.wanted.size || now() - this.since < this.delay) return;
    // (the most wanted there is room for: one too big for now does not hold up the rest, PLAN3 GF)
    let best = null;
    let held = false; // (an urgent one with no room: no place only seen is built meanwhile, to be let go for it again)
    for (const e of [...this.wanted].sort((a, b) => b[1].priority - a[1].priority)) {
      const q = e[1];
      if (held && q.priority < URGENT) break;
      // (room for it: about as big as its grid: ~120 bytes a voxel)
      const [sx, sy, sz] = q.desc.world?.size ?? [0, 0, 0];
      const h = q.desc.world?.h ?? 1;
      if (this.makeRoom(120 * (sx / h) * (sy / h) * (sz / h), q.priority >= AHEAD ? 2 : q.priority >= URGENT ? 1 : 0)) {
        best = e;
        break;
      }
      if (q.priority >= URGENT) held = true;
    }
    if (!best) return;
    const [name, q] = best;
    this.wanted.delete(name);
    const job = { name, sig: q.sig, gen: this.gen, t0: now(), priority: q.priority };
    this.busy = job;
    if (this.worker === undefined) {
      try {
        this.worker = this.makeWorker?.() ?? null;
      } catch {
        this.worker = null;
      }
      // (none to be had now where the page can have workers (the pool full): again in a while, not built here: a
      // place built on the page's thread is a frame of 0.3-1.7 s (the Fantasy isle's island); PLAN3 GF)
      if (!this.worker && hasWorkers() && (this.workerFails ?? 0) < 4) return this.retryLater(job, q);
      if (this.worker) {
        this.worker.onmessage = (e) => this.arrived(e.data);
        // (a worker that failed (it could not load, or a build ran it out of memory): another, a few times; then
        // built here instead. It was let go for good at the first error, and every place built on the page's thread)
        const w = this.worker;
        this.worker.onerror = (e) => {
          e.preventDefault?.();
          this.workerFails = (this.workerFails ?? 0) + 1;
          this.stats.workerError = `${e?.message || 'the worker failed'}${e?.filename ? ` (${e.filename.split('/').pop()}:${e.lineno})` : ''} building ${this.busy?.name ?? '-'}`;
          console.warn('prebuild: the worker failed', this.stats.workerError, this.workerFails);
          try {
            w.terminate?.();
          } catch {
            // (gone)
          }
          this.worker = this.workerFails < 4 ? undefined : null;
          const b = this.busy;
          this.busy = null;
          if (b) this.wanted.set(b.name, { desc: b.desc, sig: b.sig, priority: b.priority ?? 0 });
          this.pump();
        };
      }
    }
    job.desc = q.desc;
    if (this.worker) {
      job.id = (this.nextId = (this.nextId ?? 0) + 1);
      try {
        // (with the library objects it places: a worker has no registry of its own, objects/sceneEntries.js; WP-PARKS2)
        this.worker.postMessage({ id: job.id, desc: q.desc, entries: entriesOf(q.desc) });
        return;
      } catch {
        // (a description that cannot be sent: build here)
      }
    }
    idle(() => {
      if (this.busy !== job) return;
      try {
        this.done(job, buildWorld(q.desc));
      } catch (err) {
        console.warn('prebuild', name, err);
        this.busy = null;
      }
    });
  }

  /** No worker to be had now: the job back in the queue, tried again in 2 s. */
  retryLater(job, q) {
    this.worker = undefined;
    this.busy = null;
    this.wanted.set(job.name, q);
    this.stats.waits = (this.stats.waits ?? 0) + 1;
    if (!this.retryT) this.retryT = setTimeout(() => ((this.retryT = null), this.pump()), 2000);
  }

  arrived(msg) {
    const job = this.busy;
    if (!job || msg.id !== job.id) return; // (one from before a reset)
    if (msg.error) {
      console.warn('prebuild', job.name, msg.error);
      this.busy = null;
      return this.pump();
    }
    this.done(job, unpackBuilt(msg));
  }

  done(job, built) {
    this.busy = null;
    if (job.gen === this.gen) {
      let bytes = 0;
      const bufs = new Set();
      for (const v of Object.values(built.world)) if (ArrayBuffer.isView(v) && !bufs.has(v.buffer)) bufs.add(v.buffer) && (bytes += v.buffer.byteLength);
      this.built.set(job.name, { sig: job.sig, built, bytes, seen: now(), priority: job.priority, urgentAt: job.priority >= URGENT ? now() : undefined, aheadAt: job.priority >= AHEAD ? now() : undefined });
      this.stats.bytes = this.bytes();
      this.stats.builds++;
      this.stats.last = { name: job.name, ms: Math.round(now() - job.t0) };
      this.stats.ms += now() - job.t0;
      this.onReady?.(job.name);
    }
    this.pump();
  }
}

/** A built world as a message: its typed arrays transferred, the rest copied. */
export function packBuilt({ world, ignitions, spawn }) {
  const transfer = new Set();
  for (const v of Object.values(world)) if (ArrayBuffer.isView(v) && v.buffer.byteLength) transfer.add(v.buffer);
  return { msg: { world, ignitions, spawn }, transfer: [...transfer] };
}

/** A built world back from a message: a World again. */
export function unpackBuilt(msg) {
  Object.setPrototypeOf(msg.world, World.prototype);
  return { world: msg.world, ignitions: msg.ignitions, spawn: msg.spawn };
}

/**
 * What a build depends on: the description, of its weather only the air temperature it starts
 * at (models/voxelizer.js), to the degree (the weather drifting meanwhile does not undo it).
 */
function signature(desc) {
  try {
    return JSON.stringify({ ...desc, weather: Math.round(desc.weather?.ambient ?? 15) });
  } catch {
    return String(simRandom());
  }
}

// (its worker one of the page's pool, ui/workers.js: counted there; not the scene's, it builds the next ones)
workers.kind('prebuild', { make: () => new Worker(new URL('./prebuild.worker.js', import.meta.url), { type: 'module' }), max: 1, scene: false });
function defaultWorker() {
  if (typeof Worker === 'undefined') return null;
  return workers.open('prebuild');
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
const hasWorkers = () => typeof Worker !== 'undefined' && typeof window !== 'undefined';
const idle = (fn) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 0));
