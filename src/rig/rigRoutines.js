/**
 * A kind's routines from its rig file's events (PLAN3 HH, FEAT-206 R4): richer triggers, conditions and state, and
 * actions, played by any driver on its own world. The conditions and actions are the film script's
 * (cinema/filmScript.js `holdsCond`, `runAction`, `ACTIONS`), not a second set: a rig's routine is a small film
 * played on the thing that has it, the rig events (rig/rigEvents.js) its cues.
 *
 *   event: { id, name, trigger, when, if?, do?: [Action], action?: { animation … } (the old form), once?, enabled }
 *     trigger  start | press | enterArea | signal   (as before: rig/rigEvents.js dueRigEvents)
 *              clock      when: { at: hour (0–24) }            each day when the world's clock passes it
 *              timer      when: { every: s, after?: s }         after `after` s, then every `every` s (or once, no every)
 *              near       when: { kind, r }                     something of a kind comes within r m (again once it has gone)
 *              threshold  when: { value: 'path', above? | below? } a value of the thing's state (or the world's) crosses it
 *     if       a film condition ({ flag: 'lit' } is its state, { all }, { any }, { not }, { event }, { time } …) or 'flag' / '!flag'
 *     do       film actions (say, spawn, remove, effect, sound, flag, later, wait, rig …) and the rig's own, registered
 *              with the film script (so a film has them too):
 *                { act: 'emit', signal }               a named signal (a world event { type: 'signal' }: other rigs' 'signal' trigger)
 *                { act: 'set', control, value, object? } a rig control (its joints' drive: rigState), its own when no object
 *                { act: 'state', name, value }         the routine's state (what `if` reads: { flag: name, is })
 *                { act: 'throw', what?, at?, … }       a thing thrown or fired (the driver's: a round, a dart, a stone)
 *                { act: 'act', id }                    one of its acts started (an act sequence: the driver's, e.g. the dragon's)
 *     "$name"  a number written so is the context's (the placed one's params: every "$every")
 *
 *   const R = rigRoutine(rig | events, { self, ctx, host })   once per placed thing
 *   stepRoutine(R, dt, env)  each step: env { clock (hour now), keys, signals, inArea(area), near(kind, r), value(path),
 *                            events (the world's since the last step) } → the events fired [{ event, animation }]
 *   host: { throw(a, R), act(a, R), effect(a), objects(a), sim(), w } — what the driver does for the actions it has
 *
 * Pure: no three.js, no DOM.
 */
import { holdsCond, runActions, registerFilmActions, ACTIONS } from '../cinema/filmScript.js';

export const ROUTINE_TRIGGERS = {
  clock: 'At a time of day',
  timer: 'After a time, or every so often',
  near: 'Something of a kind comes near',
  threshold: 'A value crosses a threshold',
};
/** The rig's own actions (the film script's are the rest: ACTIONS). */
export const RIG_ACTIONS = {
  emit: { label: '📣 Emits a signal', fields: ['signal'] },
  set: { label: '🎚 Sets a control', fields: ['control', 'value', 'object'] },
  state: { label: '🔖 Sets its state', fields: ['name', 'value'] },
  throw: { label: '🎯 Throws or fires', fields: ['what', 'at'] },
  act: { label: '🎬 Starts an act', fields: ['id'] },
};
/** What a routine's `do` may hold: the film's actions and the rig's (the forms' list). */
export const ROUTINE_ACTIONS = { ...ACTIONS, ...RIG_ACTIONS };

const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** A number, or "$name" (the context's). */
const num = (v, ctx, d = 0) => {
  if (typeof v === 'string' && v.startsWith('$')) v = ctx?.[v.slice(1)];
  return Number.isFinite(+v) && v !== null && v !== '' ? +v : d;
};
/** A condition as the film script takes it ('flag' and '!flag' too). */
export function routineCond(c) {
  if (typeof c === 'string') return c.startsWith('!') ? { not: { flag: c.slice(1) } } : { flag: c };
  if (Array.isArray(c)) return { all: c.map(routineCond) };
  if (!isPlain(c)) return c;
  return Object.fromEntries(Object.entries(c).map(([k, v]) => [k, k === 'all' || k === 'any' ? v.map(routineCond) : k === 'not' ? routineCond(v) : v]));
}

/* ---------------------------------------------------------------- the rig's actions, given to the film script */
const target = (I, a) => (a.object == null ? I.self : I.find?.(a.object) ?? null);
registerFilmActions({
  emit: (I, a) => {
    const w = I.w ?? I.sim?.()?.world;
    const ev = { type: 'signal', signal: String(a.signal ?? ''), object: a.object ?? I.selfName ?? null, time: w?.time ?? 0 };
    if (w) (w.events ??= []).push(ev);
    (I.emitted ??= []).push(ev.signal);
  },
  set: (I, a) => {
    const o = target(I, a);
    if (o) (o.rigState ??= {})[a.control] = a.value;
  },
  state: (I, a) => {
    (I.flags ??= {})[a.name] = a.value ?? true;
  },
  throw: (I, a) => I.host?.throw?.(a, I),
  act: (I, a) => I.host?.act?.(a, I),
});

/* ---------------------------------------------------------------- a routine */
/** A placed thing's routine: its rig's events (or the list) with its own state. */
export function rigRoutine(rigOrEvents, { self = null, ctx = {}, host = {}, name = null } = {}) {
  const events = (Array.isArray(rigOrEvents) ? rigOrEvents : rigOrEvents?.events ?? []).filter((e) => e && e.enabled !== false);
  const I = {
    self, selfName: name, ctx, host, flags: {}, t: 0, bt: 0, marks: new Map(), timers: [], waits: [], beatEvents: [], emitted: [],
    sim: () => host.sim?.() ?? null,
    get w() {
      return host.w ?? host.sim?.()?.world ?? null;
    },
    saw: (k) => I.marks.has(k),
    since: (k) => (I.marks.has(k) ? I.t - I.marks.get(k) : Infinity),
    mark: (k) => I.marks.set(k, I.t),
    later: (after, fn) => I.timers.push({ at: I.t + after, fn }),
    objects: (a) => host.objects?.(a, I),
    effect: (a) => host.effect?.(a, I),
    find: (o) => host.find?.(o, I) ?? null,
    line() {},
    caption() {},
    weather: (p) => host.weather?.(p, I),
  };
  // (each event's own: a timer's clock, whether it has fired, the last of what it watches)
  const state = events.map((e) => ({ timer: -num(e.when?.after, ctx, 0), fired: false, armed: true, last: undefined }));
  return { events, state, I, started: false };
}

/** Is an event's trigger due now (and its own state moved on)? */
function due(e, S, R, dt, env) {
  const w = e.when ?? {};
  const ctx = R.I.ctx;
  switch (e.trigger) {
    case 'start':
      return !R.started;
    case 'press':
      return (env.keys ?? []).some((k) => String(k).toUpperCase() === String(w.key ?? 'E').toUpperCase());
    case 'signal':
      return (env.signals ?? []).includes(w.signal) || (env.events ?? []).some((ev) => ev.type === 'signal' && ev.signal === w.signal);
    case 'enterArea': {
      const inside = !!env.inArea?.(w.area, e);
      const go = inside && S.armed;
      S.armed = !inside;
      return go;
    }
    case 'clock': {
      const now = env.clock;
      if (!Number.isFinite(now)) return false;
      const at = num(w.at, ctx, 0) % 24;
      const prev = S.last ?? now;
      S.last = now;
      // (passed it since the last step, midnight between them too)
      return prev <= now ? prev < at && at <= now : prev < at || at <= now;
    }
    case 'timer': {
      S.timer += dt;
      const every = num(w.every, ctx, 0);
      if (every > 0) {
        if (S.timer < every) return false;
        S.timer = 0;
        return true;
      }
      if (S.timer < 0 || S.fired) return false;
      return true;
    }
    case 'near': {
      const n = env.near?.(w.kind, num(w.r, ctx, 1), e);
      const inside = !!n;
      const go = inside && S.armed;
      S.armed = !inside;
      return go;
    }
    case 'threshold': {
      const v = env.value?.(w.value, e) ?? valueAt(R.I.self, w.value);
      if (!Number.isFinite(v)) return false;
      const was = S.last;
      S.last = v;
      if (was === undefined) return false;
      if (w.above != null && was <= num(w.above, ctx) && v > num(w.above, ctx)) return true;
      if (w.below != null && was >= num(w.below, ctx) && v < num(w.below, ctx)) return true;
      return false;
    }
    default:
      return false;
  }
}
/** The value at a dotted path of an object ('rigState.heat'). */
function valueAt(o, path) {
  let v = o;
  for (const k of String(path ?? '').split('.')) {
    if (v == null) return undefined;
    v = v[k];
  }
  return typeof v === 'number' ? v : undefined;
}

/**
 * One step of a routine: its timers and waits, then each event that is due and whose condition holds: its actions
 * done (and its animation named for the driver to play). → [{ event, animation (the old form's, its id) }].
 */
export function stepRoutine(R, dt, env = {}) {
  const I = R.I;
  I.t += dt;
  I.bt = I.t;
  I.beatEvents = env.events ?? [];
  if (I.timers.length) {
    const now = I.timers.filter((T) => T.at <= I.t);
    I.timers = I.timers.filter((T) => T.at > I.t);
    for (const T of now) T.fn(I);
  }
  if (I.waits.length) {
    const left = [];
    for (const W of I.waits) {
      if (holdsCond(I, W.cond)) W.fn(I);
      else left.push(W);
    }
    I.waits = left;
  }
  const out = [];
  R.events.forEach((e, k) => {
    const S = R.state[k];
    if (S.fired && e.once) return;
    if (!due(e, S, R, dt, env)) return;
    if (e.if != null && !holdsCond(I, routineCond(e.if))) return;
    S.fired = true;
    if (e.do) runActions(I, (Array.isArray(e.do) ? e.do : [e.do]).map(withWaits), I.host.hooks ?? {});
    out.push({ event: e, animation: e.action?.animation || null });
  });
  R.started = true;
  return out;
}
/** (a film 'wait' holds a compiled condition; the routine's are data: kept as they are, read by holdsCond) */
const withWaits = (a) => (a?.act === 'wait' && a.until != null ? { ...a, until: routineCond(a.until) } : a);
