/**
 * Game scripts in a sandbox of their own (FEAT-152): the scene's scripts (logic/scriptHost.js) run in a
 * Web Worker, with a time limit, so a script whose loop never ends cannot freeze the editor or the game.
 *
 * The page's side, SandboxHost, has ScriptHost's face (sync, step, status, errors), so the runner
 * (logic/logicRunner.js) uses either. Each frame of play it sends the worker one request: the scripts if
 * they changed (hot reload), the world's new events, dt, the logic's clock, flags, counters and the rules
 * switched on or off, and what the scripts read of the world (world.agent(name), group, object, place,
 * player(): a copy of the names they use; a name first asked for in the worker is sent from the next
 * frame on). The worker steps its ScriptHost and answers: the effects (say, emit, world), the flags,
 * counters and rules the scripts changed, their trace lines, errors, status and stores. The answer is
 * taken in at the next frame (collect), so a script's effect comes one frame later than a rule's.
 *
 * One request at a time. While the worker works, events and time wait for the next request. A request
 * that has not been answered in LOGIC_LIMIT_MS (a script's load, a handler, a timer, a frame: an endless
 * loop, or one far too slow) is the end of that worker: it is terminated, the script that was running
 * (the worker says which before each one) is stopped and reported ("did not finish in 1000 ms"), and a
 * new worker takes the others on from the next frame, their stores and started state kept (their
 * timers start anew). The stopped script stays stopped until its code changes.
 *
 *   new SandboxHost(S, { spawn() → port, now() → ms, limitMs, onError(X, message, where) })
 *     port: { postMessage(msg), onmessage (set: called with { data }), terminate() } — a Web Worker
 *     (scriptHost.worker.js), or in tests a worker_threads one wrapped, or inlinePort() (the same code
 *     in this thread: no time limit, the answers at once)
 *   makeScriptHost(S, o)   a SandboxHost on a Web Worker where there is one, else a ScriptHost
 *   serveScripts(post) → handle(msg)   the worker's side (scriptHost.worker.js wires it to self)
 *
 * No DOM, no three.js (tested in node).
 */
import { ScriptHost } from './scriptHost.js';
import { LOGIC_LIMIT_DEFAULT } from './rules.js';

/** How long a request may take before its worker is stopped (ms): the default; a scene sets its own (scene.logic.limitMs, rules.js logicLimit; the runner sets host.limit). */
export const LOGIC_LIMIT_MS = LOGIC_LIMIT_DEFAULT;

const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
const sig = (d) => JSON.stringify([d.source ?? '', d.enabled !== false, d.target ?? null, d.name ?? null]);
/** The names a script's code reads of the world by a literal: agent('Gate guard') … */
const NAMED = /\b(agent|group|object)\(\s*(['"`])([^'"`\n]+)\2\s*\)/g;

/* ---------------- the worker's side ---------------- */

/**
 * The worker's side: a ScriptHost on a logic state of its own, filled from each request.
 * → handle(msg): msg { op: 'step', seq, sync?: [scripts], seed?: { id: { store, started } }, events, dt,
 *   t, flags, counters, offs: { ruleId: bool }, world: { place, player, agent: {}, group: {}, object: {} } }
 *   posts { op: 'at', seq, id, where } before each script, then { op: 'done', seq, fx, set, trace, errors,
 *   status, stores, wanted } (or { op: 'done', seq, fail } if the host itself failed).
 */
export function serveScripts(post) {
  const S = { t: 0, since: 0, started: false, flags: {}, counters: {}, counts: {}, said: {}, talked: {}, met: {}, items: [], rules: {}, pending: [], trace: [] };
  let seq = 0;
  const host = new ScriptHost(S, { onScript: (id, where) => post({ op: 'at', seq, id, where }) });
  const storeText = new Map(); // id → its store as last sent
  return function handle(msg) {
    if (!msg || msg.op !== 'step') return;
    seq = msg.seq;
    try {
      S.t = +msg.t || 0;
      S.flags = msg.flags ?? {};
      S.counters = msg.counters ?? {};
      S.rules = {};
      for (const [id, off] of Object.entries(msg.offs ?? {})) S.rules[id] = { fired: 0, last: -Infinity, seen: 0, was: false, next: null, off };
      S.trace = [];
      host.errors = [];
      const counters0 = { ...S.counters }, flagsBefore = clone(S.flags);
      const W = msg.world ?? {};
      const wanted = { agent: new Set(), group: new Set(), object: new Set() };
      const look = (kind) => (name) => {
        const m = W[kind] ?? {};
        if (Object.prototype.hasOwnProperty.call(m, name)) return m[name];
        wanted[kind].add(String(name));
        return null;
      };
      const ctx = { place: W.place ?? null, agent: look('agent'), group: look('group'), object: look('object'), player: () => W.player ?? null };
      if (msg.sync) {
        // (after a new worker: the scripts' stores and started state as they were)
        for (const [id, s] of Object.entries(msg.seed ?? {})) if (!host.scripts.has(id)) host.scripts.set(id, { id, source: null, store: s.store ?? {}, started: !!s.started, version: s.version ?? 0 });
        host.ctx = ctx;
        host.sync(msg.sync);
      }
      const fx = host.step(msg.events ?? [], +msg.dt || 0, ctx);
      // (what the scripts changed: only that goes back; the page's state goes on with the rest)
      const set = { flags: {}, counters: {}, offs: {} };
      for (const [k, v] of Object.entries(S.flags)) if (JSON.stringify(v) !== JSON.stringify(flagsBefore[k])) set.flags[k] = v;
      for (const [k, v] of Object.entries(S.counters)) if (v !== counters0[k]) set.counters[k] = v;
      for (const [id, r] of Object.entries(S.rules)) if (r.off != null && r.off !== msg.offs?.[id]) set.offs[id] = r.off;
      const stores = {};
      for (const X of host.scripts.values()) {
        const txt = JSON.stringify({ store: X.store, started: X.started, version: X.version });
        if (storeText.get(X.id) !== txt) {
          storeText.set(X.id, txt);
          stores[X.id] = JSON.parse(txt);
        }
      }
      post({ op: 'done', seq, fx: clone(fx), set, trace: S.trace, errors: host.errors, status: host.status(), stores, wanted: { agent: [...wanted.agent], group: [...wanted.group], object: [...wanted.object] } });
    } catch (err) {
      post({ op: 'done', seq, fail: `${err?.name ?? 'Error'}: ${err?.message ?? err}` });
    }
  };
}

/** The worker's code in this thread (tests; a page without workers): answers at once, no time limit. */
export function inlinePort() {
  const port = { onmessage: null, terminated: false, postMessage: (m) => !port.terminated && handle(clone(m)), terminate: () => (port.terminated = true) };
  const handle = serveScripts((m) => !port.terminated && port.onmessage?.({ data: clone(m) }));
  return port;
}

/* ---------------- the page's side ---------------- */

export class SandboxHost {
  constructor(S, o = {}) {
    this.S = S;
    this.o = o;
    this.limit = o.limitMs ?? LOGIC_LIMIT_MS;
    this.now = o.now ?? (() => globalThis.performance?.now?.() ?? Date.now());
    this.port = null;
    this.seq = 0;
    this.busy = null; // { seq, at (ms), script, where } the request out
    this.inbox = []; // answers not yet taken in
    this.list = []; // the scripts as the scene has them
    this.sent = null; // the list's signature as the worker has it
    this.killed = new Map(); // id → { sig, message }: stopped by the time limit
    this.seed = {}; // id → { store, started, version }: the worker's, kept for a new worker
    this.state = []; // the worker's status
    this.errors = []; // { script, where, message, t }
    this.queue = []; // events waiting for the next request
    this.dt = 0;
    this.want = { agent: new Set(), group: new Set(), object: new Set() };
    this.workers = 0; // workers started (the debug view)
  }

  /** The scripts as they are in the scene now (sent with the next request when they changed). */
  sync(list = []) {
    this.list = (list ?? []).filter((d) => d && typeof d === 'object' && d.id);
    for (const [id, k] of [...this.killed]) {
      const d = this.list.find((q) => q.id === id);
      if (!d || sig(d) !== k.sig) this.killed.delete(id); // (its code changed: tried again)
    }
    for (const d of this.list)
      for (const m of String(d.source ?? '').matchAll(NAMED)) this.want[m[1]].add(m[3]);
    return [];
  }

  /** The list the worker runs: the scripts stopped by the time limit left out. */
  live() {
    return this.list.filter((d) => !this.killed.has(d.id)).map((d) => ({ id: d.id, ...(d.name ? { name: d.name } : {}), ...(d.enabled === false ? { enabled: false } : {}), ...(d.target ? { target: clone(d.target) } : {}), source: String(d.source ?? '') }));
  }

  spawn() {
    const port = (this.o.spawn ?? defaultSpawn)();
    port.onmessage = (e) => this.receive(port, e?.data);
    // (a worker that cannot start, its module not loaded: the scripts in this thread, without the time limit)
    port.onerror = (e) => {
      if (port !== this.port) return;
      e?.preventDefault?.();
      this.report('*', `the script worker failed (${e?.message ?? 'not loaded'}): the scripts run in the page, without a time limit`, 'host');
      this.o = { ...this.o, spawn: inlinePort };
      this.port = null;
      this.busy = null;
    };
    this.port = port;
    this.sent = null;
    this.workers++;
    return port;
  }

  receive(port, m) {
    if (port !== this.port || !m || !this.busy || m.seq !== this.busy.seq) return; // (an old worker's)
    if (m.op === 'at') {
      this.busy.script = m.id;
      this.busy.where = m.where;
    } else if (m.op === 'done') {
      this.busy = null;
      this.inbox.push(m);
    }
  }

  /** Is the request out over its time? Then its worker goes and its script is stopped. */
  watch() {
    if (!this.busy || this.now() - this.busy.at <= this.limit) return false;
    const { script, where } = this.busy;
    try {
      this.port?.terminate?.();
    } catch {
      /* gone already */
    }
    this.port = null;
    this.busy = null;
    const message = `stopped: did not finish in ${this.limit} ms${where ? ` (${where === 'load' ? 'loading' : 'a step'})` : ''}: an endless loop?`;
    const ids = script ? [script] : this.live().map((d) => d.id); // (none said yet: the scripts the worker was loading)
    for (const id of ids) {
      const d = this.list.find((q) => q.id === id);
      this.killed.set(id, { sig: d ? sig(d) : '', message });
      this.report(id, message, where ?? 'load');
    }
    return true;
  }

  report(id, message, where) {
    const e = { script: id, where, message, t: +(+this.S.t || 0).toFixed(2) };
    this.errors.push(e);
    if (this.errors.length > 100) this.errors.splice(0, this.errors.length - 100);
    (this.S.trace ??= []).push({ t: e.t, script: id, error: message, where });
    this.o.onError?.({ id }, message, where);
  }

  /** The answers that came in, taken in: their changes into the logic's state. → their effects. */
  collect() {
    const out = [];
    const S = this.S;
    for (const m of this.inbox.splice(0)) {
      if (m.fail) {
        this.report('*', `the script sandbox failed: ${m.fail}`, 'host');
        continue;
      }
      Object.assign(S.flags, m.set?.flags);
      Object.assign(S.counters, m.set?.counters);
      for (const [id, off] of Object.entries(m.set?.offs ?? {})) (S.rules[id] ??= { fired: 0, last: -Infinity, seen: 0, was: false, next: null, off: null }).off = off;
      for (const t of m.trace ?? []) S.trace.push(t);
      for (const e of m.errors ?? []) {
        this.errors.push(e);
        this.o.onError?.({ id: e.script }, e.message, e.where);
      }
      if (this.errors.length > 100) this.errors.splice(0, this.errors.length - 100);
      Object.assign(this.seed, m.stores);
      this.state = m.status ?? this.state;
      for (const k of ['agent', 'group', 'object']) for (const n of m.wanted?.[k] ?? []) this.want[k].add(n);
      for (const e of m.fx ?? []) out.push(e);
    }
    return out;
  }

  /** The world as the scripts read it (a copy of what they ask for). */
  worldFor(ctx = {}) {
    const W = { place: ctx.place ?? null, player: null, agent: {}, group: {}, object: {} };
    for (const k of ['agent', 'group', 'object'])
      for (const n of this.want[k]) {
        try {
          W[k][n] = clone(ctx[k]?.(n) ?? null);
        } catch {
          W[k][n] = null;
        }
      }
    if (this.list.some((d) => /\bplayer\b/.test(d.source ?? ''))) W.player = clone(ctx.player?.() ?? null);
    return W;
  }

  /**
   * One frame: the time limit checked, and if the worker is free, the next request (this frame's events,
   * the time since the last one). → the effects that have come in (collect).
   */
  step(events = [], dt = 0, ctx = {}) {
    this.watch();
    for (const e of events ?? []) this.queue.push(e);
    this.dt += dt;
    if (!this.busy) {
      const live = this.live();
      if (!live.length) {
        // (nothing to run: no worker, and nothing waits)
        this.queue.length = 0;
        this.dt = 0;
        return this.collect();
      }
      if (!this.port) this.spawn();
      const S = this.S;
      const liveSig = JSON.stringify(live.map((d) => [d.id, sig(d)]));
      const seq = ++this.seq;
      const offs = {};
      for (const [id, r] of Object.entries(S.rules ?? {})) if (r?.off != null) offs[id] = r.off;
      const msg = { op: 'step', seq, events: clone(this.queue.splice(0)), dt: this.dt, t: S.t, flags: clone(S.flags), counters: clone(S.counters), offs, world: this.worldFor(ctx) };
      if (liveSig !== this.sent) {
        msg.sync = live;
        msg.seed = clone(this.seed);
        this.sent = liveSig;
      }
      this.dt = 0;
      this.busy = { seq, at: this.now(), script: null, where: null };
      try {
        this.port.postMessage(msg);
      } catch (err) {
        this.busy = null;
        this.report('*', `could not reach the script sandbox: ${err?.message ?? err}`, 'host');
      }
    }
    return this.collect();
  }

  /** The scripts' state in words (as ScriptHost's): the worker's, and those stopped by the time limit. */
  status() {
    const by = new Map(this.state.map((s) => [s.id, s]));
    return this.list.map((d) => {
      const k = this.killed.get(d.id);
      const s = by.get(d.id);
      if (k) return { id: d.id, name: d.name ?? d.id, on: d.enabled !== false, version: s?.version ?? this.seed[d.id]?.version ?? 0, handlers: [], timers: 0, stopped: k.message, errors: s?.errors ?? 0 };
      return s ?? { id: d.id, name: d.name ?? d.id, on: d.enabled !== false, version: 0, handlers: [], timers: 0, stopped: null, errors: 0, pending: true };
    });
  }

  /** The worker away (play stopped, another scene). */
  dispose() {
    try {
      this.port?.terminate?.();
    } catch {
      /* gone already */
    }
    this.port = null;
    this.busy = null;
    this.inbox.length = 0;
  }
}

function defaultSpawn() {
  return new Worker(new URL('./scriptHost.worker.js', import.meta.url), { type: 'module' });
}

/** May the scripts run in a worker here? (a browser's Worker; not in node, not in a worker itself) */
export const SCRIPT_WORKER = { on: typeof Worker === 'function' && typeof document !== 'undefined' };

/** The host the runner uses: a sandbox on a Web Worker where there is one, else the scripts in this thread. */
export function makeScriptHost(S, o = {}) {
  if (o.spawn || SCRIPT_WORKER.on) return new SandboxHost(S, o);
  return new ScriptHost(S, o);
}
