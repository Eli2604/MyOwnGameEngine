import { workers } from './workers.js';
import { unpackBuilt } from '../sim/prebuild.js';
import { entriesOf } from '../objects/sceneEntries.js';
import RULES from '../files/rules/placeFast.json' with { type: 'json' };

/**
 * An edited place's world built again off the page's thread (WP-PLACEFAST, ENG-81). A group placed in Edit world
 * (editor/editor.js placeGroup) restarted the place at once (main.js load(scene, false)): its world built again on the
 * page's thread, voxels and all, for men who add no voxels (~0.45 s in the lead's profile of windowEntry with a Fire
 * team placed: the placing frame). Now the place's description goes to a worker of its own (the place builder's
 * script, sim/prebuild.worker.js, as sim/prebuild.js builds the places ahead), the world as it was drawn and run till
 * the new one is in; it comes back transferred (sim/prebuild.js packBuilt) and the place is restarted from it
 * (createSimulation(scene, built): ~1 ms where the build was all of it). A later edit restarted at once, or another
 * build sent, drops what is on its way.
 *
 *   const R = new RebuildAhead({ makeWorker })
 *   R.build(desc, done) → true: on its way (done(built) when it comes; done(null, error) if the worker failed: build it
 *                         now); false: no worker to be had (build it now, as before)
 *   R.cancel()          what is on its way dropped (an edit restarted at once)
 *   R.warm()            the worker made now (its modules loaded before the first placement: Edit world opened)
 *   R.busy              a build on its way
 *   R.stats             { sent, arrived, dropped, failed, lastMs (the worker's build), sendMs (the page's part of sending) }
 *
 * Without workers (node, the tests' default) build() says false. rules: files/rules/placeFast.json worker.
 */
export class RebuildAhead {
  constructor({ makeWorker = defaultWorker, now = clock, on = RULES.worker?.on !== false } = {}) {
    this.makeWorker = makeWorker;
    this.now = now;
    this.on = on;
    this.worker = undefined; // (made on first use; null: none to be had)
    this.job = null; // { id, done, t0 }
    this.nextId = 0;
    this.fails = 0;
    this.stats = { sent: 0, arrived: 0, dropped: 0, failed: 0, lastMs: 0, sendMs: 0 };
  }

  get busy() {
    return !!this.job;
  }

  /** The worker, made if it is not yet (null: none to be had). */
  open() {
    if (this.worker !== undefined) return this.worker;
    let w = null;
    try {
      w = this.on ? this.makeWorker?.() ?? null : null;
    } catch {
      w = null;
    }
    this.worker = w;
    if (w) {
      w.onmessage = (e) => this.arrived(e.data);
      w.onerror = (e) => {
        e?.preventDefault?.();
        this.fails++;
        this.stats.failed++;
        try {
          w.terminate?.();
        } catch {
          // (gone)
        }
        // (another next time, a few times; then none: built on the page's thread as before)
        this.worker = this.fails < 3 ? undefined : null;
        const j = this.job;
        this.job = null;
        j?.done(null, e?.message ?? 'the worker failed');
      };
    }
    return w;
  }

  warm() {
    if (RULES.worker?.warm !== false) this.open();
  }

  /** desc: what createSimulation is given (the scene, its objects' params filled in). */
  build(desc, done) {
    const w = this.open();
    if (!w) return false;
    if (this.job) this.stats.dropped++;
    const t0 = this.now();
    const id = ++this.nextId;
    try {
      // (with the library objects it places: a worker has no registry of its own, objects/sceneEntries.js)
      w.postMessage({ id, desc, entries: entriesOf(desc) });
    } catch {
      // (a description that cannot be sent: built here)
      this.job = null;
      return false;
    }
    this.job = { id, done, t0 };
    this.stats.sent++;
    this.stats.sendMs = Math.round((this.now() - t0) * 10) / 10;
    return true;
  }

  cancel() {
    if (this.job) this.stats.dropped++;
    this.job = null;
  }

  arrived(msg) {
    const j = this.job;
    if (!j || msg?.id !== j.id) return; // (one dropped: a later edit came)
    this.job = null;
    if (msg.error) {
      this.stats.failed++;
      return j.done(null, msg.error);
    }
    this.stats.arrived++;
    this.stats.lastMs = Math.round(msg.ms ?? this.now() - j.t0);
    j.done(unpackBuilt(msg));
  }
}

// (a worker of the page's pool, ui/workers.js: the place builder's script, one, not the scene's: an edit's restart
// cancels the scene's tasks, not the build of what it restarts into)
workers.kind('rebuild', { make: () => new Worker(new URL('../sim/prebuild.worker.js', import.meta.url), { type: 'module' }), max: 1, scene: false });
function defaultWorker() {
  if (typeof Worker === 'undefined' || typeof window === 'undefined') return null;
  return workers.open('rebuild');
}
const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
