/**
 * The page's workers: one pool (PLAN3 EH; were 8 factories, each its own pool: the climb planner up
 * to 3, the mesher 2, the holds, the booleans, the scans, the creatures' and the operator's sculpts,
 * the prebuild one each, together able to take every core).
 *
 *   workers.kind(name, { make, max, perWorker, scene, done })   a kind of task: its worker script
 *       (`make`: `() => new Worker(new URL('./x.worker.js', import.meta.url), { type: 'module' })`, kept in
 *       its own module so the bundler finds it), at most `max` workers of it, `perWorker` tasks in flight
 *       on one, `scene` (true: its tasks are the scene's, cancelled when it changes), `done(data)` (a
 *       reply that ends a task; default: one without `progress`)
 *   workers.run(name, msg, transfer?, { onProgress }) → a promise of the reply (`{ id, ... }`: the
 *       worker answers each message with its `id`; progress messages to onProgress). Rejected with an
 *       Error ('… worker …') when the worker fails (the callers make it on their own thread), or with
 *       `err.cancelled` when cancelled (the callers drop it).
 *   workers.send(name, msg, transfer?, { done, fail, progress }) → its id (0: no worker for it, nothing
 *       called): the same with callbacks called as the reply arrives (a frame that reads it at once)
 *   workers.open(name) → a worker of the kind for a protocol of its own (the operator's sculpt and its
 *       watchdog, the prebuild), counted in the pool (tasks wait behind it); `workers.close(w)` (or
 *       w.terminate()) lets it go.
 *   workers.end(name, why)  a kind given up (its workers ended; its callers on their own thread)
 *   workers.warm(name, n)  n workers of a kind started now (the mesher: its script fetched before the
 *       scene's assets)
 *   workers.cancel(why, { all })  the scene changed: its tasks queued dropped, its workers busy ended
 *       (their tasks rejected, cancelled); `all`: every kind's (the page hidden)
 *   workers.size   how many workers at once: navigator.hardwareConcurrency − 1 (the page's own thread
 *       keeps one), 1..8; workers.info() { size, live, busy, queued, byKind }
 *
 * Where there are no workers (node, the tests) `workers.on` is false and run rejects at once ('no worker').
 *
 * A task its worker has not answered in its kind's timeoutSec (src/files/rules/workers.json taskSec, a kind's own in its
 * kinds; a progress message starts the clock again) is rejected with err.timeout and its kind named, that worker ended,
 * the kind given up after failAfter of them (WP-DESIGNTHUMBS5: the picture page's drape and hair tasks never answered and
 * held their workers for good, the queue growing behind them). A worker ended with tasks still on it (terminate, close)
 * rejects them (err.closed); a reply that cannot be read (messageerror) fails the worker. info() names the oldest task in
 * flight a kind (oldest: seconds) and the timeouts so far.
 */
import RULES from '../files/rules/workers.json' with { type: 'json' };

const nowMs = () => globalThis.performance?.now?.() ?? Date.now();
const defaultSize = () => Math.max(1, Math.min(8, (globalThis.navigator?.hardwareConcurrency ?? 4) - 1));

export class WorkerPool {
  constructor({ size = defaultSize(), on = null } = {}) {
    this.size = size;
    this._on = on;
    this.kinds = new Map(); // name → kind
    this.live = []; // { w, kind, load, tasks: Map(id → task), open }
    this.queue = []; // tasks waiting
    this.seq = 0;
  }

  get on() {
    return this._on ?? typeof Worker !== 'undefined';
  }

  /** (a kind named again is changed in place: its live workers and queued tasks hold it by identity) */
  kind(name, K) {
    const old = this.kinds.get(name);
    if (old) Object.assign(old, K);
    else this.kinds.set(name, { name, max: Infinity, perWorker: 1, scene: true, done: (d) => d?.progress == null, failed: null, timeoutSec: RULES.kinds?.[name] ?? RULES.taskSec, timeouts: 0, ...K });
    return this;
  }

  /** Can a kind's tasks go to a worker (the kind's own switch, else: are there workers)? */
  kindOn(K) {
    return !!K && !K.failed && !!K.make && (K.on ? !!K.on() : this.on);
  }

  /** A task for a kind's worker: a promise of its reply. */
  run(name, msg, transfer = [], { onProgress = null } = {}) {
    return new Promise((resolve, reject) => {
      if (this.send(name, msg, transfer, { done: resolve, fail: reject, progress: onProgress })) return;
      const K = this.kinds.get(name);
      reject(new Error(K?.failed ? `the ${name} worker failed: ${K.failed}` : `no worker for ${name}`));
    });
  }

  /**
   * A task, its reply to callbacks (called as it arrives, not a microtask later): done(data),
   * fail(err), progress(f, what, data). Returns its id, or 0 when there is no worker for it (nothing
   * called: the caller does it itself).
   */
  send(name, msg, transfer = [], { done = () => {}, fail = () => {}, progress = null } = {}) {
    const K = this.kinds.get(name);
    if (!this.kindOn(K)) return 0;
    const id = ++this.seq;
    this.queue.push({ id, K, msg: { ...msg, id }, transfer, onProgress: progress, resolve: done, reject: fail });
    this.pump();
    return id;
  }

  /** How many more tasks of a kind would start now (its free places, workers it may still start). */
  free(name) {
    const K = this.kinds.get(name);
    if (!K || K.failed) return 0;
    let f = 0, n = 0;
    for (const L of this.live) if (L.kind === K && !L.open) (f += Math.max(0, K.perWorker - L.load)), n++;
    const room = Math.max(0, Math.min(K.max - n, this.size - this.live.length + this.idleOthers(K)));
    return f + room * K.perWorker - this.queue.filter((t) => t.K === K).length;
  }

  idleOthers(K) {
    return this.live.filter((L) => L.kind !== K && !L.open && L.load === 0).length;
  }

  /** A worker started (or null): counted, wired to its tasks. */
  start(K, open = false) {
    let w;
    try {
      w = K.make();
    } catch (e) {
      K.failed = String(e?.message ?? e);
      return null;
    }
    if (!w) return null;
    const L = { w, kind: K, load: 0, tasks: new Map(), open, ready: false };
    this.live.push(L);
    if (!open) {
      w.onmessage = (e) => this.back(L, e.data);
      w.onerror = (e) => {
        e?.preventDefault?.();
        this.fail(L, String(e?.message || 'the worker failed'));
      };
      // (a reply that could not be read: its task would never end)
      w.onmessageerror = () => this.fail(L, 'a reply could not be read');
    }
    const term = w.terminate?.bind(w);
    w.terminate = () => {
      this.forget(L);
      try {
        term?.();
      } catch {
        // (gone already)
      }
      // (tasks still on it: rejected, not left waiting for a reply that cannot come; fail, cancel and a timeout take
      // theirs off first)
      const left = [...L.tasks.values()];
      L.tasks.clear();
      L.load = 0;
      for (const T of left) {
        this.disarm(T);
        T.reject(Object.assign(new Error(`the ${K.name} worker was closed with its task pending`), { closed: true, kind: K.name }));
      }
      // (its place free: a task queued behind it started (WP-DESIGNTHUMBS4: an open worker, the sculpt's, let go left the
      // drape queued behind it until some other task came or went); a moment later, not inside the pump that let it go)
      if (this.queue.length) queueMicrotask(() => this.pump());
    };
    return L;
  }

  forget(L) {
    const i = this.live.indexOf(L);
    if (i >= 0) this.live.splice(i, 1);
  }

  /** The queued tasks onto workers: an idle one of the kind, a new one while there is room (an idle one of another kind let go for it). */
  pump() {
    for (let q = 0; q < this.queue.length; ) {
      const T = this.queue[q];
      const K = T.K;
      let L = null;
      for (const M of this.live) if (M.kind === K && !M.open && M.load < K.perWorker && (!L || M.load < L.load)) L = M;
      const mine = this.live.filter((M) => M.kind === K && !M.open).length;
      if ((!L || L.load > 0) && mine < K.max) {
        if (this.live.length >= this.size) {
          const idle = this.live.find((M) => M.kind !== K && !M.open && M.load === 0);
          if (idle) idle.w.terminate();
        }
        if (this.live.length < this.size) L = this.start(K) ?? L;
      }
      if (!L) {
        if (K.failed) {
          this.queue.splice(q, 1);
          T.reject(new Error(`the ${K.name} worker failed: ${K.failed}`));
          continue;
        }
        q++;
        continue;
      }
      this.queue.splice(q, 1);
      L.load++;
      L.tasks.set(T.id, T);
      try {
        L.w.postMessage(T.msg, T.transfer);
        T.sent = nowMs();
        this.arm(L, T);
      } catch (e) {
        L.load--;
        L.tasks.delete(T.id);
        T.reject(new Error(`could not send to the ${K.name} worker: ${e?.message ?? e}`));
      }
    }
  }

  /** A task's clock (its kind's timeoutSec; again from now on each progress message). */
  arm(L, T) {
    this.disarm(T);
    const s = T.K.timeoutSec;
    if (!(s > 0)) return;
    T.timer = setTimeout(() => this.timedOut(L, T), s * 1000);
    T.timer?.unref?.(); // (node: a test's pool does not keep the process up)
  }

  disarm(T) {
    if (T.timer != null) clearTimeout(T.timer);
    T.timer = null;
  }

  /**
   * A task not answered in time: rejected (err.timeout, its kind named), its worker ended (its other tasks rejected with it:
   * its state unknown), the kind given up after RULES.failAfter of them; a warning names it.
   */
  timedOut(L, T) {
    if (L.tasks.get(T.id) !== T) return;
    const K = L.kind;
    K.timeouts = (K.timeouts ?? 0) + 1;
    const why = `did not answer in ${K.timeoutSec} s`;
    const tasks = [...L.tasks.values()];
    L.tasks.clear();
    L.load = 0;
    for (const X of tasks) this.disarm(X);
    if (K.timeouts >= (RULES.failAfter ?? 2)) K.failed = `${why} (${K.timeouts} times)`;
    console.warn(`workers: the ${K.name} worker ${why} (task ${T.id}${tasks.length > 1 ? ` and ${tasks.length - 1} more on it` : ''}); ${K.failed ? 'the kind given up' : 'that worker ended'}`);
    L.w.terminate();
    for (const X of tasks) X.reject(Object.assign(new Error(`the ${K.name} worker ${why}${X === T ? '' : ' (another task on it)'}`), { timeout: true, kind: K.name }));
    this.pump();
  }

  back(L, data) {
    if (data?.ready && data.id == null) {
      L.ready = true;
      return;
    }
    const T = L.tasks.get(data?.id);
    if (!T) return;
    if (!L.kind.done(data)) {
      this.arm(L, T);
      T.onProgress?.(data.progress, data.what, data);
      return;
    }
    this.disarm(T);
    L.tasks.delete(T.id);
    L.load--;
    if (data.error) T.reject(Object.assign(new Error(String(data.error)), { task: true })); // (the task's own error: err.task)
    else T.resolve(data);
    this.pump();
  }

  /** A worker failed: its tasks rejected, the kind marked (its callers on their own thread from now on). */
  fail(L, why) {
    L.kind.failed = why;
    const tasks = [...L.tasks.values()];
    L.tasks.clear();
    L.load = 0;
    L.w.terminate();
    for (const T of tasks) this.disarm(T), T.reject(new Error(`the ${L.kind.name} worker failed: ${why}`));
    this.pump();
  }

  /** A kind's workers up to n started now (fewer where the pool has no room). Returns how many were started. */
  warm(name, n = 1) {
    const K = this.kinds.get(name);
    if (!this.kindOn(K)) return 0;
    let made = 0;
    while (this.live.length < this.size && this.live.filter((L) => L.kind === K && !L.open).length < Math.min(n, K.max)) {
      if (!this.start(K)) break;
      made++;
    }
    return made;
  }

  /** A kind given up (its callers on their own thread from now on): its workers ended, its tasks rejected. */
  end(name, why = 'given up') {
    const K = this.kinds.get(name);
    if (!K) return;
    K.failed = why;
    for (let q = this.queue.length - 1; q >= 0; q--) if (this.queue[q].K === K) this.queue.splice(q, 1)[0].reject(new Error(`the ${name} worker failed: ${why}`));
    for (const L of [...this.live]) if (L.kind === K) this.fail(L, why);
  }

  /** Have the kind's workers loaded (said `{ ready: true }`)? */
  ready(name) {
    const mine = this.live.filter((L) => L.kind.name === name && !L.open);
    return mine.length > 0 && mine.every((L) => L.ready);
  }

  /** A worker of a kind for a protocol of its own, counted in the pool (null: none to be had). */
  open(name) {
    const K = this.kinds.get(name);
    if (!this.kindOn(K)) return null;
    return this.start(K, true)?.w ?? null;
  }

  close(w) {
    w?.terminate?.();
  }

  /** The scene changed (or the page is going): the scene's tasks dropped, its busy workers ended. Returns how many tasks. */
  cancel(why = 'scene change', { all = false } = {}) {
    const hit = (K) => all || K.scene;
    const err = () => Object.assign(new Error(`cancelled: ${why}`), { cancelled: true });
    let n = 0;
    for (let q = this.queue.length - 1; q >= 0; q--) {
      const T = this.queue[q];
      if (!hit(T.K)) continue;
      this.queue.splice(q, 1);
      T.reject(err());
      n++;
    }
    for (const L of [...this.live]) {
      if (!hit(L.kind)) continue;
      if (L.open) {
        if (all) L.w.terminate();
        continue;
      }
      if (!L.load && !all) continue; // (an idle one kept warm)
      const tasks = [...L.tasks.values()];
      L.tasks.clear();
      L.load = 0;
      L.w.terminate();
      for (const T of tasks) this.disarm(T), T.reject(err());
      n += tasks.length;
    }
    return n;
  }

  info() {
    const byKind = {};
    const oldest = {};
    const timeouts = {};
    const t = nowMs();
    for (const L of this.live) {
      byKind[L.kind.name] = (byKind[L.kind.name] ?? 0) + 1;
      for (const T of L.tasks.values()) if (T.sent != null) oldest[L.kind.name] = Math.max(oldest[L.kind.name] ?? 0, Math.round((t - T.sent) / 100) / 10);
    }
    for (const K of this.kinds.values()) if (K.timeouts) timeouts[K.name] = K.timeouts;
    return { size: this.size, live: this.live.length, busy: this.live.filter((L) => L.load > 0 || L.open).length, queued: this.queue.length, byKind, oldest, timeouts };
  }
}

/** The page's pool. */
export const workers = new WorkerPool();
