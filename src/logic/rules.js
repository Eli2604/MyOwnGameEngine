/**
 * Game logic you write yourself (FEAT-152): the rules, the data half of it (visual scripting as data:
 * events → conditions → actions). A scene keeps its logic in `scene.logic` (saved with the scene file,
 * files/sceneFile.js copies the scene whole):
 *
 *   scene.logic = { rules: [rule, …], scripts: [script, …] }   (scripts: logic/scriptHost.js)
 *
 * A rule:
 *   { id, name?, enabled?: true, once?: false, cooldown?: s,
 *     on:  { event: 'doorOpen', match?: { … }, count?: n }   a world event (sim/events.js; story.js EVENTS),
 *                                                           matched as a story's ({ name: 'gate' } matches a
 *                                                           part of a string); count: on every n-th one
 *        | { start: true }                                 once, when the game starts (Play)
 *        | { every: s }                                    every s seconds of play
 *        | { after: s }                                    once, s seconds after the start
 *        | { when: condition }                             each time the condition becomes true
 *     if:  condition                                        the story's conditions (story/story.js holds:
 *                                                           flag, counter, agent, group, object, item, said,
 *                                                           met, talked, reach, all/any/not) and two more:
 *                                                           { counter, below: n } and { chance: 0..1 }
 *     do:  [action, …] }
 *
 * The actions, in order:
 *   { say: 'text' }                    a line shown ({kills} a counter or flag, {e.name} the event's field)
 *   { set: { flags: { … }, add: { … }, counters: { … } } }   flags set, counters added to, counters set
 *   { emit: 'type', …fields }          a world event of our own (other rules, scripts, stories hear it)
 *   { wait: s }                        the rest of the list s seconds later
 *   { if: condition, then: [ … ], else: [ … ] }
 *   { enable: ruleId } / { disable: ruleId }
 *   { log: 'text' }                    into the trace only (the debug view)
 *   anything else: a world action, the story's (story/runner.js doAction: message, load, place, riot,
 *   drawbridge, feast, spawnObject + at/rot/tag/scale, removeObject, agent + attitude, followCam, train, relation,
 *   feel + agent, for, amount, side (WP-EMOKEYS: { agent: 'Bob', feel: 'anger', for: 3 }: his face shows it that long, eased
 *   in and out: sim/emotionKeys.js; or { feel: { who, emotion, amount, for, side } }),
 *   nature's: earthquake, tsunami, tornado, dustDevil, meteor, meteorShower, comet)
 *
 * stepRules() is pure: it changes the logic state (flags, counters, timers) and returns the effects the
 * host does (say, emit, world, log); logic/logicRunner.js is the host in the page. No DOM, no three.js.
 */
import { holds } from '../story/story.js';
import { emotionOf, emotionNames } from '../sim/faceEmotions.js';

export const TRIGGERS = ['event', 'start', 'every', 'after', 'when'];
export const WORLD_ACTIONS = ['message', 'load', 'place', 'riot', 'drawbridge', 'feast', 'spawnObject', 'removeObject', 'agent', 'followCam', 'train', 'relation', 'feel', 'earthquake', 'tsunami', 'tornado', 'dustDevil', 'meteor', 'meteorShower', 'comet'];
/** Fields that go with a world action (not actions of their own). */
const WORLD_FIELDS = ['at', 'rot', 'tag', 'scale', 'attitude', 'for', 'amount', 'side', 'easeIn', 'easeOut'];
export const LOGIC_ACTIONS = ['say', 'set', 'emit', 'wait', 'if', 'enable', 'disable', 'log'];
const COND_KEYS = new Set(['event', 'match', 'count', 'reach', 'time', 'flag', 'is', 'counter', 'atLeast', 'below', 'said', 'talked', 'ended', 'item', 'object', 'state', 'group', 'agent', 'met', 'all', 'any', 'not', 'chance']);
const TRACE_MAX = 200;

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** A scene's logic made sound: { rules: [], scripts: [] } (the object itself kept when it is one). */
export function normalizeLogic(L) {
  if (!isObj(L)) return { rules: [], scripts: [] };
  if (!Array.isArray(L.rules)) L.rules = [];
  if (!Array.isArray(L.scripts)) L.scripts = [];
  return L;
}

/** The scripts' time limit (ms): a request to the scripts' worker not answered in it stops the script running
 * (logic/scriptSandbox.js). Per scene: scene.logic.limitMs, kept between LOGIC_LIMIT_RANGE's ends. */
export const LOGIC_LIMIT_DEFAULT = 1000;
export const LOGIC_LIMIT_RANGE = [50, 10000];
export function logicLimit(L) {
  const v = +L?.limitMs;
  if (!Number.isFinite(v) || v <= 0) return LOGIC_LIMIT_DEFAULT;
  return Math.round(Math.min(LOGIC_LIMIT_RANGE[1], Math.max(LOGIC_LIMIT_RANGE[0], v)));
}

/** A new rule's id, not yet used in the list. */
export function ruleId(rules = [], base = 'rule') {
  const used = new Set(rules.map((r) => r?.id));
  for (let i = rules.length + 1; ; i++) if (!used.has(`${base}${i}`)) return `${base}${i}`;
}

/** The state of the logic while a game plays: what the rules and the scripts share. */
export function newLogicState() {
  return { t: 0, since: 0, started: false, flags: {}, counters: {}, counts: {}, said: {}, talked: {}, met: {}, items: [], rules: {}, pending: [], trace: [] };
}

/** One line into the trace (the debug view: which rule fired, when, on what). */
export function trace(S, o) {
  S.trace.push({ t: +S.t.toFixed(2), ...o });
  if (S.trace.length > TRACE_MAX) S.trace.splice(0, S.trace.length - TRACE_MAX);
}

/** Does a world event match an event trigger (as a story's: a string matches a part of it, any case)? */
export function matchEvent(ev, on) {
  if (!ev || ev.type !== on.event) return false;
  for (const [k, v] of Object.entries(on.match ?? {}))
    if (ev[k] !== v && !(typeof ev[k] === 'string' && typeof v === 'string' && ev[k].toLowerCase().includes(v.toLowerCase()))) return false;
  return true;
}

/** Is condition c true now (the story's conditions, and { counter, below }, { chance })? */
export function evalCond(c, S, ctx = {}) {
  if (!c || !Object.keys(c).length) return true;
  if (c.all) return c.all.every((q) => evalCond(q, S, ctx));
  if (c.any) return c.any.some((q) => evalCond(q, S, ctx));
  if (c.not) return !evalCond(c.not, S, ctx);
  if (c.chance != null) return (ctx.random ?? Math.random)() < c.chance;
  if (c.counter && c.below != null) return (S.counters[c.counter] ?? 0) < c.below;
  return holds(c, S, ctx);
}

/** A line's {name} filled: {e.field} the event's, else a counter's or a flag's value. */
export function fill(text, S, ev = null) {
  return String(text ?? '').replace(/\{([\w.]+)\}/g, (m, k) => {
    if (k.startsWith('e.')) return ev && ev[k.slice(2)] != null ? String(ev[k.slice(2)]) : m;
    if (k in S.counters) return String(S.counters[k]);
    if (k in S.flags) return String(S.flags[k]);
    return m;
  });
}

/** The world's talk events kept on the state (as a story's run: said, talked, met), for the conditions. */
function heardTalk(S, events) {
  for (const ev of events) {
    if (ev?.type === 'said' && ev.choice) {
      S.said[ev.choice] = true;
      if (ev.give && !S.items.includes(ev.give)) S.items.push(ev.give);
    } else if (ev?.type === 'talkEnded') {
      if (ev.conv) S.talked[ev.conv] = ev.ended ?? null;
      for (const v of [ev.name, ev.unit]) {
        const k = String(v ?? '').trim().toLowerCase();
        if (k && k !== 'agent' && k !== '*') S.met[k] = true;
      }
    }
  }
}

const ruleState = (S, r) => (S.rules[r.id] ??= { fired: 0, last: -Infinity, seen: 0, was: false, next: null, off: null });
const enabled = (S, r) => {
  const rs = ruleState(S, r);
  if (rs.off != null) return !rs.off;
  return r.enabled !== false;
};

/** Do a list of actions from index i (a wait: the rest later). Effects pushed to out. */
export function runActions(list, i, S, ctx, out, src, ev = null) {
  for (; i < (list?.length ?? 0); i++) {
    const a = list[i];
    if (!isObj(a)) continue;
    if (a.wait != null) {
      S.pending.push({ at: S.t + Math.max(0, +a.wait || 0), list, i: i + 1, src, ev });
      return;
    }
    if (a.if !== undefined && (a.then || a.else)) {
      runActions(evalCond(a.if, S, ctx) ? a.then : a.else, 0, S, ctx, out, src, ev);
      continue;
    }
    if (a.say != null) out.push({ kind: 'say', text: fill(a.say, S, ev), ...src });
    if (a.set) {
      for (const [k, v] of Object.entries(a.set.flags ?? {})) S.flags[k] = v;
      for (const [k, v] of Object.entries(a.set.add ?? {})) S.counters[k] = (S.counters[k] ?? 0) + (+v || 0);
      for (const [k, v] of Object.entries(a.set.counters ?? {})) S.counters[k] = +v || 0;
    }
    if (a.emit) {
      const { emit, ...rest } = a;
      out.push({ kind: 'emit', event: { ...rest, type: String(emit), by: 'logic' }, ...src });
    }
    if (a.enable) ((S.rules[a.enable] ??= { fired: 0, last: -Infinity, seen: 0, was: false, next: null, off: null }).off = false);
    if (a.disable) ((S.rules[a.disable] ??= { fired: 0, last: -Infinity, seen: 0, was: false, next: null, off: null }).off = true);
    if (a.log != null) trace(S, { ...src, log: fill(a.log, S, ev) });
    if (WORLD_ACTIONS.some((k) => a[k] !== undefined)) {
      const w = {};
      for (const k of [...WORLD_ACTIONS, ...WORLD_FIELDS]) if (a[k] !== undefined) w[k] = a[k];
      out.push({ kind: 'world', action: w, ...src });
    }
  }
}

function fire(r, S, ctx, out, ev = null) {
  const rs = ruleState(S, r);
  rs.fired++;
  rs.last = S.t;
  trace(S, { rule: r.id, ...(r.name ? { name: r.name } : {}), ...(ev?.type ? { on: ev.type } : {}) });
  runActions(r.do, 0, S, ctx, out, { rule: r.id }, ev);
}

/** Can the rule fire now (on, not used up, cooled down, its condition true)? */
function ready(r, S, ctx) {
  const rs = ruleState(S, r);
  if (!enabled(S, r)) return false;
  if (r.once && rs.fired > 0) return false;
  if (r.cooldown && S.t - rs.last < r.cooldown) return false;
  return evalCond(r.if, S, ctx);
}

/**
 * One step of the rules: dt seconds of play, the world's new events. Returns the effects for the host,
 * in order: { kind: 'say', text } | { kind: 'emit', event } | { kind: 'world', action }, each with its
 * rule. ctx: the story's (place, agent(name), group(name), object(name)) and random().
 */
export function stepRules(rules, S, events = [], dt = 0, ctx = {}) {
  const out = [];
  S.t += dt;
  S.since = S.t; // (story.js holds: { time } is the time since the start)
  heardTalk(S, events);
  // (lists waiting: those due go on)
  if (S.pending.length) {
    const due = S.pending.filter((p) => p.at <= S.t + 1e-9);
    S.pending = S.pending.filter((p) => p.at > S.t + 1e-9);
    for (const p of due) runActions(p.list, p.i, S, ctx, out, p.src, p.ev);
  }
  const first = !S.started;
  S.started = true;
  for (const r of rules ?? []) {
    if (!isObj(r) || !isObj(r.on) || !r.id) continue;
    const on = r.on, rs = ruleState(S, r);
    if (on.start) {
      if (first && ready(r, S, ctx)) fire(r, S, ctx, out);
    } else if (on.event) {
      for (const ev of events) {
        if (!matchEvent(ev, on)) continue;
        if (ev.by === 'logic' && ev.rule === r.id) continue; // (not its own event)
        rs.seen++;
        if (on.count > 1 && rs.seen % on.count !== 0) continue;
        if (ready(r, S, ctx)) fire(r, S, ctx, out, ev);
      }
    } else if (on.every > 0) {
      rs.next ??= on.every;
      if (S.t + 1e-9 >= rs.next) {
        rs.next = Math.max(rs.next + on.every, S.t - on.every * 0.5); // (one a step: a long frame does not make a burst)
        if (ready(r, S, ctx)) fire(r, S, ctx, out);
      }
    } else if (on.after != null) {
      if (!rs.fired && S.t + 1e-9 >= on.after && ready(r, S, ctx)) fire(r, S, ctx, out);
    } else if (on.when) {
      const now = evalCond(on.when, S, ctx);
      if (now && !rs.was && ready(r, S, ctx)) fire(r, S, ctx, out);
      rs.was = now;
    }
  }
  // (an emitted event carries its rule, so that rule does not hear itself)
  for (const e of out) if (e.kind === 'emit' && e.rule) e.event.rule = e.rule;
  return out;
}

/* ------------------------------------------------------------------ checks */

function checkCondition(c, path, out) {
  if (c == null) return out;
  if (!isObj(c)) return out.push(`${path}: a condition is an object`), out;
  for (const k of Object.keys(c)) if (!COND_KEYS.has(k)) out.push(`${path}.${k}: not a condition (${[...COND_KEYS].join(', ')})`);
  for (const k of ['all', 'any']) if (c[k] !== undefined) (Array.isArray(c[k]) ? c[k].forEach((q, i) => checkCondition(q, `${path}.${k}[${i}]`, out)) : out.push(`${path}.${k}: a list`));
  if (c.not !== undefined) checkCondition(c.not, `${path}.not`, out);
  return out;
}

function checkActions(list, path, out, ids) {
  if (list == null) return out;
  if (!Array.isArray(list)) return out.push(`${path}: a list of actions`), out;
  list.forEach((a, i) => {
    const p = `${path}[${i}]`;
    if (!isObj(a)) return out.push(`${p}: an action is an object`);
    const keys = Object.keys(a);
    const known = new Set([...LOGIC_ACTIONS, 'then', 'else', ...WORLD_ACTIONS, ...WORLD_FIELDS]);
    for (const k of keys) if (!known.has(k) && !(a.emit !== undefined)) out.push(`${p}.${k}: not an action (${[...LOGIC_ACTIONS, ...WORLD_ACTIONS].join(', ')})`);
    if (!keys.some((k) => LOGIC_ACTIONS.includes(k) || WORLD_ACTIONS.includes(k))) out.push(`${p}: no action in it`);
    if (a.wait != null && !(+a.wait >= 0)) out.push(`${p}.wait: seconds (a number, 0 or more)`);
    if (a.if !== undefined) {
      checkCondition(a.if, `${p}.if`, out);
      if (!a.then && !a.else) out.push(`${p}: an if needs then or else`);
      checkActions(a.then, `${p}.then`, out, ids);
      checkActions(a.else, `${p}.else`, out, ids);
    }
    for (const k of ['enable', 'disable']) if (a[k] !== undefined && !ids.has(a[k])) out.push(`${p}.${k}: no rule "${a[k]}"`);
    if (a.agent !== undefined && a.attitude === undefined && a.feel === undefined) out.push(`${p}: agent needs an attitude (join, pass, alarm, attack) or a feel`);
    // (WP-EMOKEYS) a feel: an emotion of the table, and whom
    if (a.feel !== undefined) {
      const F = isObj(a.feel) ? a.feel : { emotion: a.feel, who: a.agent };
      if (!emotionOf(F.emotion)) out.push(`${p}.feel: an emotion (${emotionNames().join(', ')})`);
      if (F.who == null && a.agent == null) out.push(`${p}.feel: whom (agent, or feel.who)`);
    }
  });
  return out;
}

/** What is wrong with a list of rules (empty: nothing): unknown triggers, conditions, actions, ids. */
export function checkRules(rules) {
  const out = [];
  if (!Array.isArray(rules)) return ['rules: a list'];
  const ids = new Set();
  rules.forEach((r, i) => {
    const p = `rules[${i}]`;
    if (!isObj(r)) return out.push(`${p}: a rule is an object`);
    if (!r.id || typeof r.id !== 'string') out.push(`${p}.id: a name for it`);
    else if (ids.has(r.id)) out.push(`${p}.id: "${r.id}" used twice`);
    ids.add(r.id);
  });
  rules.forEach((r, i) => {
    if (!isObj(r)) return;
    const p = `rules[${i}]`;
    const on = r.on;
    if (!isObj(on) || !TRIGGERS.some((k) => on[k] !== undefined)) out.push(`${p}.on: one of ${TRIGGERS.join(', ')}`);
    else {
      if (on.event !== undefined && typeof on.event !== 'string') out.push(`${p}.on.event: an event's type`);
      if (on.every !== undefined && !(+on.every > 0)) out.push(`${p}.on.every: seconds (more than 0)`);
      if (on.after !== undefined && !(+on.after >= 0)) out.push(`${p}.on.after: seconds`);
      if (on.when !== undefined) checkCondition(on.when, `${p}.on.when`, out);
    }
    checkCondition(r.if, `${p}.if`, out);
    if (!Array.isArray(r.do) || !r.do.length) out.push(`${p}.do: a list of actions`);
    else checkActions(r.do, `${p}.do`, out, ids);
  });
  return out;
}

/** A rule in words (the editor's list, the assistant). */
export function ruleText(r) {
  const on = r?.on ?? {};
  const when = on.event ? `on ${on.event}${on.match ? ` ${JSON.stringify(on.match)}` : ''}${on.count > 1 ? ` (every ${on.count})` : ''}` : on.start ? 'at the start' : on.every ? `every ${on.every} s` : on.after != null ? `after ${on.after} s` : on.when ? `when ${JSON.stringify(on.when)}` : '?';
  const cond = r?.if && Object.keys(r.if).length ? ` if ${JSON.stringify(r.if)}` : '';
  const acts = (r?.do ?? []).map((a) => Object.keys(a ?? {})[0]).join(', ');
  return `${r?.name ?? r?.id}: ${when}${cond} → ${acts || 'nothing'}${r?.once ? ' (once)' : ''}${r?.enabled === false ? ' (off)' : ''}`;
}
