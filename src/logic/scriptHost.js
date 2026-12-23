/**
 * Game logic you write yourself (FEAT-152): scripts, the code half of it. A script is JavaScript text kept
 * in the scene (`scene.logic.scripts`, logic/rules.js normalizeLogic):
 *
 *   { id, name?, enabled?: true, target?: { object: 'Barrel' } | { agent: 'Gate guard' } | { group: '…' },
 *     source: "on('doorOpen', { name: 'gate' }, (e) => { add('opened'); say('The gate is open ({opened})'); });" }
 *
 * The script's text runs once when it is loaded (it registers its handlers), then its handlers as the game
 * plays. What it can use (its only names; the page's are hidden):
 *   on(type, [match], fn(e))   a world event (matched as a story's), fn called with it
 *   every(s, fn) / after(s, fn) → id;  cancel(id)
 *   onStart(fn)  once, when the game starts (not again when the script is reloaded)
 *   onFrame(fn(dt))
 *   flag(name) / setFlag(name, v = true) / counter(name) / add(name, n = 1) / setCounter(name, n)
 *                               the flags and counters the rules share (logic/rules.js)
 *   say(text), emit(type, fields), act(action)   (act: a world action, the rules' and the story's)
 *   enableRule(id) / disableRule(id), log(…)
 *   world: { time, place, agent(name), group(name), object(name), player() }   (read only)
 *   self   (the page's self hidden) the script's target ({ object | agent | group, name }) or null
 *   store  an object of the script's own, kept when the script is changed and loaded again (hot reload)
 *   random()  (the host's: seeded in tests)
 *   game   all of the above in one object
 *
 * The sandbox is a guard, not a wall: the code runs in the page, in strict mode, with the page's names
 * (window, document, fetch, localStorage, Function, setTimeout, …) shadowed, and a check that refuses
 * eval, import(), constructor, prototype and __proto__ in the code. A script that throws is reported
 * (onError, host.errors) and stopped after MAX_ERRORS; one that takes too long, after MAX_SLOW slow calls.
 * A loop that never ends would hold the thread it runs on: in the game the scripts run in a Web Worker
 * (logic/scriptSandbox.js SandboxHost, this class inside it), and one that does not answer in time is
 * stopped there and reported; this class alone (in node, or where there is no Worker) is the fallback.
 *
 *   new ScriptHost(S, { onError, now, random, onScript(id, where) })   onScript: called before a script
 *   is loaded or stepped (the sandbox tells the page which script runs)
 *
 * No DOM, no three.js (tested in node).
 */
import { matchEvent, runActions, trace, WORLD_ACTIONS, fill } from './rules.js';

export const MAX_ERRORS = 5;
export const MAX_SLOW = 3;
export const SLOW_MS = 30;

/** The page's names a script does not see (each a parameter left undefined). */
const HIDDEN = ['window', 'globalThis', 'document', 'fetch', 'XMLHttpRequest', 'WebSocket', 'Worker', 'SharedWorker', 'EventSource', 'localStorage', 'sessionStorage', 'indexedDB', 'caches', 'importScripts', 'navigator', 'location', 'history', 'process', 'require', 'module', 'exports', 'Function', 'AsyncFunction', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'requestAnimationFrame', 'queueMicrotask', 'postMessage', 'open', 'alert', 'confirm', 'prompt', 'Reflect', 'Proxy', 'WebAssembly', 'Atomics', 'SharedArrayBuffer'];
const API = ['on', 'every', 'after', 'cancel', 'onStart', 'onFrame', 'flag', 'setFlag', 'counter', 'add', 'setCounter', 'say', 'emit', 'act', 'enableRule', 'disableRule', 'log', 'world', 'self', 'store', 'random', 'game'];
/** Words refused in a script's code (outside its strings and comments). */
const REFUSED = [/\beval\b/, /\bimport\s*\(/, /\bimport\s+[\w{*]/, /\bconstructor\b/, /\bprototype\b/, /\b__proto__\b/, /\b__defineGetter__\b/, /\b__lookupGetter__\b/];

/** The code without its strings and comments (for the check; template parts ${…} are kept as code). */
export function codeOnly(src) {
  let out = '', i = 0;
  const s = String(src ?? '');
  while (i < s.length) {
    const c = s[i], d = s[i + 1];
    if (c === '/' && d === '/') {
      while (i < s.length && s[i] !== '\n') i++;
    } else if (c === '/' && d === '*') {
      i = s.indexOf('*/', i + 2);
      i = i < 0 ? s.length : i + 2;
      out += ' ';
    } else if (c === '"' || c === "'") {
      i++;
      while (i < s.length && s[i] !== c && s[i] !== '\n') i += s[i] === '\\' ? 2 : 1;
      i++;
      out += '""';
    } else if (c === '`') {
      i++;
      out += '`';
      while (i < s.length && s[i] !== '`') {
        if (s[i] === '\\') i += 2;
        else if (s[i] === '$' && s[i + 1] === '{') {
          // (the code in ${ … }: kept, till its brace closes)
          let depth = 1;
          i += 2;
          out += '${';
          while (i < s.length && depth) {
            if (s[i] === '{') depth++;
            else if (s[i] === '}') depth--;
            if (depth) out += s[i];
            i++;
          }
          out += '}';
        } else i++;
      }
      i++;
      out += '`';
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** What is wrong with a script's code: { ok, error, line? } (a syntax error, a word refused). */
export function checkScript(source) {
  const code = codeOnly(source);
  for (const re of REFUSED) {
    const m = re.exec(code);
    if (m) return { ok: false, error: `"${m[0].trim()}" is not allowed in a game script` };
  }
  try {
    compile(source, 'check');
    return { ok: true, error: null };
  } catch (err) {
    return { ok: false, error: `${err.name}: ${err.message}` };
  }
}

function compile(source, name) {
  const tag = String(name ?? 'script').replace(/[^\w.-]/g, '_');
  // eslint-disable-next-line no-new-func
  return new Function(...HIDDEN, ...API, `"use strict";\n${source}\n//# sourceURL=logic/${tag}.js`);
}

/**
 * The scripts of a scene, run on the logic state the rules share (logic/rules.js newLogicState).
 * new ScriptHost(S, { onError(script, err, where), now() → ms, random() })
 */
export class ScriptHost {
  constructor(S, o = {}) {
    this.S = S;
    this.o = o;
    this.scripts = new Map(); // id → the loaded script
    this.errors = []; // { script, where, message, t }
    this.out = null; // (the effects of the call going on)
    this.ctx = {};
    this.seq = 0;
  }

  /**
   * The scripts as they are in the scene now: new ones loaded, changed ones loaded again (their handlers
   * and timers dropped, their store kept: hot reload), those gone dropped. → the ids loaded this time.
   */
  sync(list = []) {
    const seen = new Set(), loaded = [];
    for (const d of list ?? []) {
      if (!d || typeof d !== 'object' || !d.id) continue;
      seen.add(d.id);
      const cur = this.scripts.get(d.id);
      const on = d.enabled !== false;
      if (cur && cur.source === (d.source ?? '') && cur.on === on && JSON.stringify(cur.target ?? null) === JSON.stringify(d.target ?? null)) continue;
      this.load(d, cur);
      loaded.push(d.id);
    }
    for (const id of [...this.scripts.keys()]) if (!seen.has(id)) this.scripts.delete(id);
    return loaded;
  }

  /** Load (or load again) one script: its code run, its handlers registered. */
  load(d, prev = this.scripts.get(d.id)) {
    const X = {
      id: d.id,
      name: d.name ?? d.id,
      source: d.source ?? '',
      on: d.enabled !== false,
      target: d.target ?? null,
      handlers: [], // { type, match, fn }
      timers: [], // { id, at, every?, fn }
      starts: [],
      frames: [],
      store: prev?.store ?? {},
      started: prev?.started ?? false,
      errors: 0,
      slow: 0,
      stopped: null,
      version: (prev?.version ?? 0) + 1,
    };
    this.scripts.set(d.id, X);
    if (!X.on) return X;
    const chk = checkScript(X.source);
    if (!chk.ok) return this.stop(X, chk.error, 'load'), X;
    let fn;
    try {
      fn = compile(X.source, X.name);
    } catch (err) {
      return this.stop(X, `${err.name}: ${err.message}`, 'load'), X;
    }
    const api = this.api(X);
    this.o.onScript?.(X.id, 'load');
    this.call(X, 'load', () => fn(...HIDDEN.map(() => undefined), ...API.map((k) => api[k])));
    trace(this.S, { script: X.id, log: prev ? `reloaded (v${X.version})` : 'loaded' });
    return X;
  }

  stop(X, message, where) {
    X.stopped = message;
    this.report(X, message, where);
  }

  report(X, message, where) {
    const e = { script: X.id, where, message, t: +this.S.t.toFixed(2) };
    this.errors.push(e);
    if (this.errors.length > 100) this.errors.splice(0, this.errors.length - 100);
    trace(this.S, { script: X.id, error: message, where });
    this.o.onError?.(X, message, where);
  }

  /** A call into the script, its errors and its time watched. */
  call(X, where, f) {
    if (X.stopped) return;
    const now = this.o.now ?? (() => (globalThis.performance?.now?.() ?? Date.now()));
    const t0 = now();
    try {
      f();
    } catch (err) {
      X.errors++;
      this.report(X, `${err?.name ?? 'Error'}: ${err?.message ?? err}`, where);
      if (X.errors >= MAX_ERRORS) this.stop(X, `stopped after ${MAX_ERRORS} errors`, where);
      return;
    }
    const ms = now() - t0;
    if (ms > SLOW_MS) {
      X.slow++;
      this.report(X, `slow: ${ms.toFixed(0)} ms in ${where}`, where);
      if (X.slow >= MAX_SLOW) this.stop(X, `stopped: too slow (${MAX_SLOW} calls over ${SLOW_MS} ms)`, where);
    }
  }

  /** The names a script gets (bound to it). */
  api(X) {
    const S = this.S, host = this;
    const fx = (e) => {
      if (host.out) host.out.push({ ...e, script: X.id });
    };
    const num = (v, d) => (Number.isFinite(+v) ? +v : d);
    const timer = (s, fn, every) => {
      if (typeof fn !== 'function') throw new TypeError('a timer needs a function');
      const id = ++host.seq;
      X.timers.push({ id, at: S.t + Math.max(0, num(s, 0)), every: every ? Math.max(0.01, num(s, 1)) : 0, fn });
      return id;
    };
    const ctx = () => host.ctx;
    const world = Object.freeze({
      get time() {
        return S.t;
      },
      get place() {
        return ctx().place ?? null;
      },
      agent: (name) => copy(ctx().agent?.(name)),
      group: (name) => copy(ctx().group?.(name)),
      object: (name) => copy(ctx().object?.(name)),
      player: () => copy(ctx().player?.() ?? null),
    });
    const g = {
      on(type, match, fn) {
        if (typeof match === 'function') (fn = match), (match = null);
        if (typeof fn !== 'function') throw new TypeError('on(type, [match], fn): fn a function');
        X.handlers.push({ on: { event: String(type), ...(match ? { match } : {}) }, fn });
      },
      every: (s, fn) => timer(s, fn, true),
      after: (s, fn) => timer(s, fn, false),
      cancel(id) {
        X.timers = X.timers.filter((t) => t.id !== id);
      },
      onStart(fn) {
        if (typeof fn === 'function') X.starts.push(fn);
      },
      onFrame(fn) {
        if (typeof fn === 'function') X.frames.push(fn);
      },
      flag: (name) => S.flags[name] ?? false,
      setFlag(name, v = true) {
        S.flags[String(name)] = v;
      },
      counter: (name) => S.counters[name] ?? 0,
      add(name, n = 1) {
        S.counters[String(name)] = (S.counters[name] ?? 0) + num(n, 0);
        return S.counters[name];
      },
      setCounter(name, n) {
        S.counters[String(name)] = num(n, 0);
      },
      say: (text) => fx({ kind: 'say', text: fill(text, S) }),
      emit(type, fields = {}) {
        fx({ kind: 'emit', event: { ...(fields && typeof fields === 'object' ? copy(fields) : {}), type: String(type), by: 'logic' } });
      },
      act(a) {
        if (!a || typeof a !== 'object' || !WORLD_ACTIONS.some((k) => a[k] !== undefined)) throw new TypeError(`act(action): one of ${WORLD_ACTIONS.join(', ')}`);
        const out = [];
        runActions([copy(a)], 0, S, host.ctx, out, { script: X.id });
        for (const e of out) fx(e);
      },
      enableRule(id) {
        (S.rules[id] ??= { fired: 0, last: -Infinity, seen: 0, was: false, next: null, off: null }).off = false;
      },
      disableRule(id) {
        (S.rules[id] ??= { fired: 0, last: -Infinity, seen: 0, was: false, next: null, off: null }).off = true;
      },
      log: (...v) => trace(S, { script: X.id, log: v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ') }),
      world,
      store: X.store,
      random: () => (host.o.random ?? Math.random)(),
    };
    g.game = Object.freeze({ ...g, self: X.target ? copy(X.target) : null });
    g.self = g.game.self;
    return g;
  }

  /**
   * One step: dt seconds of play, the world's new events (ctx: the story's lookups, as the rules'). The clock
   * (S.t) is the rules': stepRules moves it, this only reads it (logic/logicRunner.js steps the rules first).
   * → the effects for the host (as stepRules': say, emit, world), each with its script.
   */
  step(events = [], dt = 0, ctx = {}) {
    const out = [];
    this.out = out;
    this.ctx = ctx;
    const S = this.S;
    for (const X of this.scripts.values()) {
      if (!X.on || X.stopped) continue;
      this.o.onScript?.(X.id, 'step'); // (the sandbox's: which script runs, should it never finish)
      if (!X.started) {
        X.started = true;
        for (const f of X.starts) this.call(X, 'onStart', () => f());
      }
      for (const ev of events) {
        if (ev?.by === 'logic' && ev.script === X.id) continue; // (not its own event)
        for (const h of X.handlers) if (matchEvent(ev, h.on)) this.call(X, `on ${h.on.event}`, () => h.fn(copy(ev)));
      }
      // (timers due: each once a step; every-timers on)
      const due = X.timers.filter((t) => t.at <= S.t + 1e-9);
      if (due.length) {
        X.timers = X.timers.filter((t) => t.at > S.t + 1e-9 || t.every);
        for (const t of due) {
          if (t.every) t.at = Math.max(t.at + t.every, S.t - t.every * 0.5);
          this.call(X, t.every ? 'every' : 'after', () => t.fn());
        }
      }
      for (const f of X.frames) this.call(X, 'onFrame', () => f(dt));
    }
    this.out = null;
    for (const e of out) if (e.kind === 'emit') e.event.script = e.script;
    return out;
  }

  /** The scripts' state in words (the debug view, the assistant). */
  status() {
    return [...this.scripts.values()].map((X) => ({ id: X.id, name: X.name, on: X.on, version: X.version, handlers: X.handlers.map((h) => h.on.event), timers: X.timers.length, stopped: X.stopped, errors: X.errors }));
  }
}

/** A plain copy (what a script is given cannot change the world's objects). */
function copy(v) {
  if (v == null || typeof v !== 'object') return v;
  try {
    return JSON.parse(JSON.stringify(v));
  } catch {
    return null;
  }
}
