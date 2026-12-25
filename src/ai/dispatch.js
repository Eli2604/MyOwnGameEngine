/**
 * A dispatch behaviour for machine fleets (FEAT-194): a job queue with priorities and dependencies, the jobs handed to
 * machines by their cost, reservations of places (a quay slot, a stack, a berth) and locks on lanes (one direction at a
 * time, or one machine at a time), and the jobs of a broken or stuck machine given back to the queue. Pure logic: no
 * three.js, no world; a fleet (the container terminal's cranes and carriers: world/transport/port/terminal.js) keeps
 * its machines' motion and tells this what they do. Its numbers are the fleet's rules (src/files/rules/dispatch.json,
 * one entry a fleet), passed to createDispatch.
 *
 *   const D = createDispatch(rules)
 *
 * Jobs
 *   D.job({ kind, prio, after, only, needs, at, data })   a job (open): prio higher first; after: the jobs it waits
 *        for (it is ready when they are done); only: the one machine (its id) it is for; needs: { kind (a machine
 *        kind or a list), load (what it carries: a machine's cap at least) }; at: [x, z] where it starts (its cost)
 *   D.ready(job)               its dependencies done
 *   D.assign(machines, { now, claim })   the ready open jobs (prio, then the order they became ready) each to the
 *        cheapest free machine that may do it: machines [{ id, kind, cap, x, z, speed }] (each takes one job); the
 *        cost the travel time to its start (its way there / speed: travel(machine, at, job) m, the fleet's routes;
 *        else the straight distance) plus rules.kindCost[kind]; may(job, machine): false when the fleet forbids
 *        it that one (where it is); claim(job) (when a machine
 *        could take it): false when its places cannot be had now (it waits), else true or { at } (its start, then).
 *        → [[job, machine], …] in the order handed out
 *   D.give(job, machineId, now)  a job to a machine as it is (a crane's own move)
 *   D.start(job, now)          its machine has begun it (what it carries is on it: not handed over again)
 *   D.done(job, now)           done: its dependants may be ready
 *   D.cancel(job)              out of the queue; its places released
 *   D.unassign(job)            back to the queue, open (its places kept: they are the job's)
 *   D.overdue(now, stateOf)    the jobs whose machine broke, is stuck (stateOf(id).stuck ≥ rules.stuckAfter s) or
 *        has not begun them in rules.startTimeout s: [{ job, why }] (the fleet decides: D.unassign to hand it on)
 *
 * Places (reservations: one owner a place)
 *   D.reserve(key, owner)      true if it is free or already the owner's
 *   D.book(key, owner)         reserved now (true), else booked: it is the owner's when those before it release it
 *   D.release(key, owner)      its owner's: to the first booked, else free (a booking: given up)
 *   D.holder(key)              its owner or null; D.booked(key): those booked, in order
 *   D.releaseAll(owner)
 *
 * Lanes (locks: several machines going one way, or one at a time; head-on never)
 *   D.enter(lane, owner, { dir, excl, dist, now })   true when it may go in: the lane empty, or held the same way
 *        (dir ≠ 0, not excl); and no one waiting before it: those waiting more than rules.yieldAfter s first (the
 *        longest first: let through), then those nearer their entrance (dist: how far it is from its entrance, whichever
 *        way they go, so a machine never takes a lane that one stopped ahead of it is waiting for)
 *   D.leave(lane, owner)       out of it
 *   D.leaveAll(owner)          out of all, no longer waiting for any
 *   D.lane(lane)               { dir, in: Set, wait: Map(owner → { t0, dir, dist, seen }) }
 *
 * For another fleet (the shipyard's cranes and its carts; the railway's yard: its shunting engines, its sidings as
 * places, its single-track sections as lanes): its jobs with their dependencies (a hull's plates before its frames are
 * welded; a wagon brought before the train leaves), its machines as { id, kind, cap, x, z, speed }, its places and
 * lanes by their keys, an entry of its own in dispatch.json; the fleet keeps its motion and its own routes.
 */

/** The item of the lowest finite cost ({ item, cost }), the earlier on a tie; null when none. (qwen2.5-coder:7b) */
export function cheapest(list, costOf) {
  let best = null;
  for (const item of list) {
    const cost = costOf(item);
    if (!Number.isFinite(cost)) continue;
    if (!best || cost < best.cost) best = { item, cost };
  }
  return best;
}

const kindOk = (needs, m) => !needs?.kind || (Array.isArray(needs.kind) ? needs.kind.includes(m.kind) : needs.kind === m.kind);
const capOk = (needs, m) => (needs?.load ?? 0) <= (m.cap ?? Infinity);

export function createDispatch(rules = {}) {
  const R = { startTimeout: Infinity, stuckAfter: Infinity, yieldAfter: Infinity, kindCost: {}, staleWait: 0.25, ...rules };
  const jobs = [];
  const places = new Map();
  const lanes = new Map();
  let nId = 0, nReady = 0;

  const D = { rules: R, jobs, places, lanes };

  const readyNow = (j) => j.after.every((a) => a.state === 'done');
  const markReady = (j) => {
    if (j.readySeq == null && readyNow(j)) j.readySeq = nReady++;
  };

  D.job = (spec = {}) => {
    const j = {
      id: nId++, kind: spec.kind ?? 'job', prio: spec.prio ?? 0, after: (spec.after ?? []).filter(Boolean), only: spec.only ?? null,
      needs: spec.needs ?? null, at: spec.at ?? null, data: spec.data ?? {}, state: 'open', machine: null, readySeq: null,
      tGiven: null, tStart: null, tDone: null, given: 0,
    };
    jobs.push(j);
    markReady(j);
    return j;
  };
  D.ready = (j) => j.readySeq != null;

  D.give = (j, id, now = 0) => {
    j.state = 'assigned';
    j.machine = id;
    j.tGiven = now;
    j.given++;
    return j;
  };

  D.assign = (machines, { now = 0, claim = null, travel = null, may = null } = {}) => {
    const out = [];
    const open = jobs.filter((j) => j.state === 'open' && j.readySeq != null).sort((a, b) => b.prio - a.prio || a.readySeq - b.readySeq);
    let free = machines.slice();
    for (const j of open) {
      if (!free.length) break;
      const fit = free.filter((m) => (j.only == null || j.only === m.id) && kindOk(j.needs, m) && capOk(j.needs, m) && (!may || may(j, m)));
      if (!fit.length) continue;
      let at = j.at;
      if (claim) {
        const c = claim(j);
        if (!c) continue;
        if (c.at) at = c.at;
      }
      const way = (m) => (!at ? 0 : travel ? travel(m, at, j) : Math.hypot(m.x - at[0], m.z - at[1]));
      const best = cheapest(fit, (m) => way(m) / (m.speed || 1) + (R.kindCost[m.kind] ?? 0));
      if (!best) continue;
      j.at = at;
      D.give(j, best.item.id, now);
      free = free.filter((m) => m !== best.item);
      out.push([j, best.item]);
    }
    return out;
  };

  D.start = (j, now = 0) => {
    j.state = 'started';
    j.tStart = now;
  };
  D.done = (j, now = 0) => {
    j.state = 'done';
    j.tDone = now;
    D.releaseAll(j);
    // (its dependants: ready in the order their last dependency was done)
    for (const o of jobs) if (o.readySeq == null && o.after.includes(j)) markReady(o);
    // (the done jobs no one waits for any more: out of the list)
    for (let i = jobs.length - 1; i >= 0; i--) {
      const d = jobs[i];
      if ((d.state === 'done' || d.state === 'cancelled') && !jobs.some((o) => o.state !== 'done' && o.state !== 'cancelled' && o.after.includes(d))) jobs.splice(i, 1);
    }
  };
  D.cancel = (j) => {
    j.state = 'cancelled';
    D.releaseAll(j);
    const i = jobs.indexOf(j);
    if (i >= 0 && !jobs.some((o) => o.after.includes(j) && o.state !== 'done' && o.state !== 'cancelled')) jobs.splice(i, 1);
  };
  D.unassign = (j) => {
    if (j.state !== 'assigned') return false;
    j.state = 'open';
    j.machine = null;
    j.tGiven = null;
    return true;
  };

  D.overdue = (now, stateOf = () => ({})) => {
    const out = [];
    for (const j of jobs) {
      if (j.state !== 'assigned' && j.state !== 'started') continue;
      const s = stateOf(j.machine) ?? {};
      if (s.broken) out.push({ job: j, why: 'broken' });
      else if ((s.stuck ?? 0) >= R.stuckAfter) out.push({ job: j, why: 'stuck' });
      else if (j.state === 'assigned' && now - j.tGiven >= R.startTimeout) out.push({ job: j, why: 'timeout' });
    }
    return out;
  };

  D.reserve = (key, owner) => {
    const P = places.get(key);
    if (P && P.owner !== owner) return false;
    if (!P) places.set(key, { owner, next: [] });
    return true;
  };
  D.book = (key, owner) => {
    if (D.reserve(key, owner)) return true;
    const P = places.get(key);
    if (!P.next.includes(owner)) P.next.push(owner);
    return false;
  };
  D.release = (key, owner) => {
    const P = places.get(key);
    if (!P) return;
    if (P.owner === owner) {
      if (P.next.length) P.owner = P.next.shift();
      else places.delete(key);
    } else P.next = P.next.filter((o) => o !== owner);
  };
  D.holder = (key) => places.get(key)?.owner ?? null;
  D.booked = (key) => places.get(key)?.next ?? [];
  D.releaseAll = (owner) => {
    for (const k of [...places.keys()]) D.release(k, owner);
  };

  const laneOf = (id) => {
    let L = lanes.get(id);
    if (!L) lanes.set(id, (L = { dir: 0, in: new Set(), wait: new Map() }));
    return L;
  };
  D.lane = laneOf;
  const rankOf = (W, now) => (now - W.t0 > R.yieldAfter ? [0, W.t0] : [1, W.dist]);
  const before = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1] - 1e-6);
  D.enter = (id, owner, { dir = 0, excl = false, dist = 0, now = 0 } = {}) => {
    const L = laneOf(id);
    if (L.in.has(owner)) return true;
    const d = excl ? 0 : dir;
    const w = L.wait.get(owner);
    const me = { t0: w?.t0 ?? now, dir: d, dist, seen: now };
    L.wait.set(owner, me);
    // (the waiters in one order, so that no two hold back for each other: those waiting longer than yieldAfter first,
    // the longest first; then the nearest their entrance, whichever way they go: one stopped ahead of it in its line
    // never waits behind it; those not asking again within staleWait s gone)
    const k = rankOf(me, now);
    for (const [o, W] of L.wait) {
      if (o === owner || now - W.seen > R.staleWait) continue;
      if (before(rankOf(W, now), k)) return false;
    }
    if (L.in.size && !(L.dir === d && d !== 0)) return false;
    L.in.add(owner);
    L.dir = d;
    L.wait.delete(owner);
    return true;
  };
  D.leave = (id, owner) => {
    const L = laneOf(id);
    L.in.delete(owner);
    if (!L.in.size) L.dir = 0;
  };
  D.leaveAll = (owner) => {
    for (const [id, L] of lanes) {
      L.wait.delete(owner);
      if (L.in.has(owner)) D.leave(id, owner);
    }
  };

  return D;
}
