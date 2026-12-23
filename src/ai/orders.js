/**
 * Orders as data (PLAN3 GO, FEAT-191): what a group's members are set to do, written as data a
 * group file carries (behaviour.orders) instead of code: when it is given, whom it takes, what they
 * do, what their work drives, how much it matters. Pure logic, no three.js.
 *
 *   {
 *     id        its name ('makeSail', 'brace', 'weigh', 'beatToQuarters', 'fireParty', 'carpenter')
 *     order     what does it (the crew's order of that name: src/ai/crews/crew.js runs its steps;
 *               default its id)
 *     label     what it is, in words
 *     priority  0..100: a higher one may take men off a lower one (preempt); a task of no order
 *               (a man set to work by hand) is 0: any order that may preempt takes him (men at a
 *               boarding, in the boats, are not able: the caller's able() leaves them out)
 *     when      when a standing order is given by itself (ORDER_WHENS): 'ordered' (only when given),
 *               'start', 'underWay', 'atAnchor', 'fire', 'leaks', 'quarters'
 *     arg, o    its argument and options as given (a sail's id, a side, { guns: 1 })
 *     claim     { role: [roles in their order of preference] | 'any', strict (only those roles),
 *                 n (men wanted), min (fewer: it waits), near (where it is: the men nearest it) }
 *     do        its steps, in order (the states its doer goes through: ['aloft', 'haul', 'belay'])
 *     drives    { control (what their work moves: 'sail.set', 'yard.brace', 'capstan', 'repair'),
 *                 by: 'share' (rate × the share of the gang at it) | 'man' (ratePerMan × men at it,
 *                 up to max), rate, ratePerMan, max }
 *     preempt   [{ after (s since it was given), below (priority) }]: once `after` has passed, men
 *               busy at an order below `below` may be taken off it (the fire party: the sheets'
 *               men after 3 s, the guns' after 10)
 *   }
 *
 *   normalizeOrder(o), normalizeOrders(list)     made sound (an id needed); null / [] if not
 *   mergeOrders(base, over)       a table by id, a group's orders over the defaults (field by field)
 *   pickMembers(pool, spec, o)    whom an order takes: the free first (by role, then nearest), then
 *                                 (by its preempt rules) those at lower orders, the lowest first
 *   driveRate(drives, working, total)   what the men at it drive now (× a control's full rate)
 *   whenHolds(order, ctx)         is a standing order's `when` true now (ctx: { [when]: () => bool })
 */

export const ORDER_WHENS = ['ordered', 'start', 'underWay', 'atAnchor', 'fire', 'leaks', 'quarters'];
export const DRIVE_BY = ['share', 'man'];
/** A task with no order (no priority of its own): the lowest, taken off it by any order that may preempt. */
export const NO_ORDER_PRIORITY = 0;

const clamp = (v, a, b, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.max(a, Math.min(b, +v)) : d);
const str = (s, n = 40) => (typeof s === 'string' && s.trim() ? s.trim().slice(0, n) : null);
const ID = /^[A-Za-z][A-Za-z0-9_.-]{0,39}$/;

/** A plain value an order's argument may be (a string, a number, a bool; a small object of them). */
function plain(v, depth = 0) {
  if (v == null) return null;
  if (typeof v === 'string') return v.slice(0, 80);
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean') return v;
  if (Array.isArray(v)) return depth < 2 ? v.slice(0, 32).map((x) => plain(x, depth + 1)).filter((x) => x != null) : null;
  if (typeof v === 'object' && depth < 2) {
    const o = {};
    for (const [k, x] of Object.entries(v).slice(0, 16)) {
      const y = plain(x, depth + 1);
      if (y != null && /^[A-Za-z][A-Za-z0-9_]{0,23}$/.test(k)) o[k] = y;
    }
    return Object.keys(o).length ? o : null;
  }
  return null;
}

/** An order made sound (null without a good id). Only what it says is kept: a field it leaves out is the default's (mergeOrders). */
export function normalizeOrder(o) {
  if (!o || typeof o !== 'object' || !ID.test(String(o.id ?? ''))) return null;
  const out = { id: o.id };
  if (str(o.order) && ID.test(o.order)) out.order = o.order;
  if (str(o.label, 120)) out.label = str(o.label, 120);
  if (o.priority != null) out.priority = Math.round(clamp(o.priority, 0, 100, 50));
  if (ORDER_WHENS.includes(o.when)) out.when = o.when;
  const arg = plain(o.arg);
  if (arg != null && typeof arg !== 'object') out.arg = arg;
  const opts = plain(o.o);
  if (opts && typeof opts === 'object' && !Array.isArray(opts)) out.o = opts;
  if (o.claim && typeof o.claim === 'object') {
    const C = o.claim;
    const c = {};
    const roles = Array.isArray(C.role) ? C.role : typeof C.role === 'string' ? [C.role] : [];
    const r = roles.map((x) => str(x, 24)).filter(Boolean).slice(0, 8);
    if (r.length && !(r.length === 1 && r[0] === 'any')) c.role = r;
    if (C.strict) c.strict = true;
    if (C.n != null) c.n = Math.round(clamp(C.n, 0, 200, 1));
    if (C.min != null) c.min = Math.round(clamp(C.min, 0, 200, 1));
    if (str(C.near)) c.near = str(C.near);
    if (Object.keys(c).length) out.claim = c;
  }
  if (Array.isArray(o.do)) {
    const d = o.do.map((x) => str(x, 24)).filter(Boolean).slice(0, 24);
    if (d.length) out.do = d;
  }
  if (o.drives && typeof o.drives === 'object' && str(o.drives.control)) {
    const D = o.drives;
    const d = { control: str(D.control), by: DRIVE_BY.includes(D.by) ? D.by : D.ratePerMan != null ? 'man' : 'share' };
    if (D.rate != null) d.rate = clamp(D.rate, 0, 1e6, 1);
    if (D.ratePerMan != null) d.ratePerMan = clamp(D.ratePerMan, 0, 1e6, 1);
    if (D.max != null) d.max = clamp(D.max, 0, 1e9, Infinity);
    out.drives = d;
  }
  if (Array.isArray(o.preempt)) {
    const p = o.preempt
      .filter((q) => q && typeof q === 'object')
      .map((q) => ({ after: clamp(q.after, 0, 3600, 0), below: Math.round(clamp(q.below, 0, 101, 0)) }))
      .sort((a, b) => a.after - b.after)
      .slice(0, 8);
    if (p.length) out.preempt = p;
  }
  return out;
}
export const normalizeOrders = (list) => (Array.isArray(list) ? list.map(normalizeOrder).filter(Boolean).slice(0, 64) : []);

/** A table by id: the base's orders, each over-written field by field (claim and drives merged too) by the list's; new ids added. */
export function mergeOrders(base = {}, over = []) {
  const out = { ...base };
  for (const o of normalizeOrders(over)) {
    const b = out[o.id] ?? {};
    out[o.id] = { ...b, ...o, ...(b.claim || o.claim ? { claim: { ...b.claim, ...o.claim } } : {}), ...(b.drives || o.drives ? { drives: { ...b.drives, ...o.drives } } : {}) };
  }
  return out;
}

/** An order's priority (a task of none: NO_ORDER_PRIORITY). */
export const priorityOf = (task) => (task == null ? -1 : task.priority ?? task.order?.priority ?? NO_ORDER_PRIORITY);

/** The highest priority an order may take men from now (t s since it was given): -1, none. */
export function preemptBelow(order, t = 0) {
  let below = -1;
  for (const q of order?.preempt ?? []) if (t >= q.after) below = Math.max(below, q.below);
  return below;
}

/**
 * Whom an order takes: pool [members]; spec { n, role (list | 'any'), strict, near (a point), filter };
 * o { able(m), taskOf(m) (his task now, null free), distance(m, near), order (its preempt rules,
 * priority), t (s since given), self (the task asking: his own men not taken again) }.
 * The free first, by the roles' order then the nearest; then, as its rules allow, those at lower
 * orders (the lowest order first, then the nearest). → up to n members.
 */
export function pickMembers(pool, spec = {}, o = {}) {
  const n = Math.max(0, spec.n ?? 1);
  if (!n) return [];
  const able = o.able ?? (() => true);
  const taskOf = o.taskOf ?? ((m) => m.task ?? null);
  const dist = o.distance ?? (() => 0);
  const roles = Array.isArray(spec.role) ? spec.role : spec.role && spec.role !== 'any' ? [spec.role] : null;
  const rank = (m) => {
    if (!roles) return 0;
    const i = roles.indexOf(m.role);
    return i < 0 ? roles.length : i;
  };
  const ok = (m) => able(m) && (!spec.filter || spec.filter(m)) && (!spec.strict || !roles || roles.includes(m.role));
  const key = (m) => (spec.near ? dist(m, spec.near) : 0);
  const byRankNear = (a, b) => rank(a) - rank(b) || key(a) - key(b);
  const free = pool.filter((m) => ok(m) && !taskOf(m)).sort(byRankNear);
  if (free.length >= n) return free.slice(0, n);
  const below = preemptBelow(o.order, o.t ?? 0);
  if (below < 0) return free;
  const busy = pool
    .filter((m) => ok(m) && taskOf(m) && taskOf(m) !== o.self && priorityOf(taskOf(m)) < below)
    .sort((a, b) => priorityOf(taskOf(a)) - priorityOf(taskOf(b)) || byRankNear(a, b));
  return free.concat(busy).slice(0, n);
}

/** What the men at it drive now, as a share of the control's full rate ('share': rate × working / total) or a sum ('man': ratePerMan × working, ≤ max). */
export function driveRate(drives, working, total = working) {
  if (!drives || !(working > 0)) return 0;
  if (drives.by === 'man') return Math.min(drives.max ?? Infinity, (drives.ratePerMan ?? 1) * working);
  return (drives.rate ?? 1) * (total > 0 ? working / total : 0);
}

/** Is a standing order's `when` true now? ctx: { start, underWay, atAnchor, fire, leaks, quarters: () => bool }. */
export function whenHolds(order, ctx = {}) {
  const w = order?.when ?? 'ordered';
  if (w === 'ordered') return false;
  const f = ctx[w];
  return typeof f === 'function' ? !!f() : !!f;
}
