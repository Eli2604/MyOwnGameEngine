import { holdsNear } from '../models/climbRock.js';
import { contactOf, bodyPosition, newClimber, stepPump, sideX, LIMBS, BODY, climbJoints } from './climb.js';
import { gripFor, gripCost, moveKind, stepTired, REACH, TIRE } from './climbTech.js';
import { workers as pool } from '../ui/workers.js';
import STEEP from '../files/rules/climbSteep.json' with { type: 'json' };

/**
 * The route planned before the climb (PLAN3 DP). At the foot of the wall the climber reads it and
 * plans his whole way up: which holds, in what order, with which hand or foot, the grip and the
 * footwork for each, the kind of move (static, a lock-off, a deadpoint, a dyno, a high step, a
 * rock-over, a match), his body for it (hips, a flag, a drop knee), where he rests and shakes out,
 * and the crux. By his reach (sim/body.js through ai/climb.js climbDims), his strength (his level:
 * ai/climb.js STRENGTH, and the holds his skills allow) and his skill (the grips' and the moves'
 * costs, ai/climbTech.js).
 *
 * The search: a beam search over his stances (the four limbs' holds), a move at a time up the face.
 * From each stance the next limb by turns (a hand, then a foot, the one across from the last: as
 * ai/climb.js nextMove), the holds in its reach on its own side, the best few by a quick score each
 * tried in full (ai/climb.js bodyPosition: his statics, his body, a flag); each move's cost:
 *   1 (a move) + 1.2 × the load on his arms after it + the grip's cost for his skill + a poor hold
 *   + the move's kind (a deadpoint 0.8, a dyno 2.2, a lock-off 0.25) + feet cut loose (2)
 * plus what is left to the top (`h`: ~1.6 a 0.45 m of height). The `beam` cheapest stances are kept
 * at each depth; the first to get a hand near the top and the cheapest of those found by then win.
 * It runs in slices (`planJob(...).step(ms)`): a climber reads the route over a few frames.
 *
 * Then the plan is gone through with his pump (ai/climb.js stepPump): where it would run high
 * and a stance is good (feet on, little on his arms) he rests there, shaking out each arm in turn;
 * the crux is the dearest move.
 *
 * He climbs it (ai/climbAI.js) and replans from where he is when a hold breaks (`breakHold`), when
 * a planned stance does not hold him, or when he is stuck.
 */
export const PLAN = { beam: 3, k: 3, tries: 9, depth: 70, depthPerMetre: 10, spare: 60, backtrack: 2, stepUp: 0.15, budget: 6, perMetre: 1.6 / 0.45 };
/** A move's added cost by its kind (ai/climbTech.js moveKind). */
export const KIND_COST = { static: 0, lockoff: 0.25, deadpoint: 0.8, dyno: 2.2, match: 0.15, highStep: 0.15, rockover: 0.2, footSwap: 0.25, step: 0 };
const LEVELS = { novice: 0, regular: 1, veteran: 2, elite: 3 };

/** A hold broken off the rock: off the holds and their hash, a limb on it off (ai/climbAI.js replans). */
export function breakHold(H, hold) {
  hold.broken = true;
  for (const [k, list] of H.hash) {
    const i = list.indexOf(hold);
    if (i >= 0) {
      list.splice(i, 1);
      if (!list.length) H.hash.delete(k);
    }
  }
  return hold;
}

const keyOf = (limbs) => LIMBS.map((l) => (limbs[l]?.hold ? limbs[l].hold.id : limbs[l] ? 's' : '-')).join(',');
const at = (a) => a?.hold?.p ?? a?.p ?? null;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * A planning job from a stance: `start` (limb → hold) for a climb from the foot, or `from` (an
 * ai/climb.js climber: his limbs, his pump) to replan from where he is.
 *   opts: { level, dims, allow (h, limb), top (y a hand must reach), beam, k, depth, dynos (may he) }
 * job.step(ms) → true when done; job.result: { ok, steps, cost, crux, rests, start, why }.
 */
export function planJob(H, start, opts = {}) {
  const S = H.spec;
  const cl0 = opts.from ?? newClimber(H, start, { level: opts.level, body: opts.body });
  const F = cl0.F;
  const level = opts.level ?? cl0.level ?? 'regular';
  const dims = opts.dims ?? cl0.dims ?? BODY;
  const allow = opts.allow ?? (() => true);
  const top = opts.top ?? S.h - 0.55;
  const B = opts.beam ?? PLAN.beam, K = opts.k ?? PLAN.k, maxDepth = opts.depth ?? Math.max(PLAN.depth, Math.ceil((opts.top ?? S.h - 0.55) * PLAN.depthPerMetre));
  const L = LEVELS[level] ?? 1;
  const dynos = opts.dynos ?? L >= 3;
  // (on a face leaning out past STEEP.steep° his body lies along it: a foot's step up measured up the face from his hips,
  // not in height, and higher (STEEP.stepUp: his knees drawn up under him); his hips low under the cave's overhang, its next foothold was above them in height and never tried: FEAT-306)
  const steep = S.lean > (STEEP.steep * Math.PI) / 180;
  const ctx = { level, pump: { handL: 0, handR: 0 }, com: null };
  const job = { done: false, result: null, evals: 0, ms: 0, peek: () => ({ depth, beam, best }) };
  const startLimbs = {};
  for (const l of LIMBS) startLimbs[l] = cl0.limbs[l] ? { ...cl0.limbs[l] } : null;
  if (!cl0.body?.ok) {
    job.done = true;
    job.result = { ok: false, why: 'no stance to start from', steps: [] };
    job.step = () => true;
    return job;
  }
  const topped = (limbs) => ['handL', 'handR'].some((l) => (at(limbs[l])?.[1] ?? -1) > top);
  const hEst = (limbs) => Math.max(0, top - Math.max(at(limbs.handL)?.[1] ?? -9, at(limbs.handR)?.[1] ?? -9)) * PLAN.perMetre;
  let beam = [{ limbs: startLimbs, body: cl0.body, last: cl0.last ?? null, g: 0, path: [], key: keyOf(startLimbs) }];
  let depth = 0;
  let lastBeam = [];
  let best = topped(startLimbs) ? beam[0] : null;
  const seen = new Map();
  const spare = [];
  let far = null;

  /** The children of a stance: the next limb by turns, its best holds, each tried in full. */
  const expand = (st, wide = false) => {
    const out = [];
    const y = (l) => at(st.limbs[l])?.[1] ?? (l.startsWith('hand') ? -Infinity : Infinity);
    const hands = ['handL', 'handR'], feet = ['footL', 'footR'];
    const gap = Math.max(...hands.map(y)) - Math.min(...feet.map(y));
    const last = st.last;
    const across = (ls) => [...ls].sort((a, b) => y(a) + (last && a.slice(-1) === last.slice(-1) ? 0.25 : 0) - (y(b) + (last && b.slice(-1) === last.slice(-1) ? 0.25 : 0)));
    const handsFirst = gap < 0.95 || (gap < 1.55 && !last?.startsWith('hand'));
    // (a foot off the rock: back on first)
    // (a foot cut loose: back on first; one off to flag for a reach goes on in its turn)
    const off = feet.filter((f) => !st.limbs[f] && f !== st.flagged);
    // (nothing from those: every limb, every hold in reach: wide)
    // (the flagged foot back on at the next foot's turn)
    const fo = st.flagged && !st.limbs[st.flagged] ? [st.flagged, ...feet.filter((f) => f !== st.flagged)] : across(feet);
    const order = off.length ? off : wide ? [...across(hands), ...fo] : handsFirst ? [across(hands)[0], fo[0], across(hands)[1]] : [fo[0], across(hands)[0], fo[1]];
    const com = st.body.com;
    ctx.com = com;
    order.forEach((limb, rank) => {
      const hand = limb.startsWith('hand');
      const s = sideX(limb);
      const up = st.body.up ?? F.U;
      const root = hand ? [com[0] + up[0] * dims.shoulderUp + s * dims.shoulderW, com[1] + up[1] * dims.shoulderUp, com[2] + up[2] * dims.shoulderUp] : [com[0] + s * dims.hipW, com[1], com[2]];
      const reach = (hand ? dims.arm + (dynos ? REACH.dyno : REACH.deadpoint) : dims.leg + 0.25);
      const from = at(st.limbs[limb]) ?? root;
      const pair = hand ? (limb === 'handL' ? 'handR' : 'handL') : limb === 'footL' ? 'footR' : 'footL';
      // (the other foot off, flagged or cut: his hips' line stands for it, so the feet do not cross)
      const px = at(st.limbs[pair])?.[0] ?? (hand ? null : com[0] - s * 0.1);
      const takenP = LIMBS.filter((l) => l !== limb && st.limbs[l]?.hold).map((l) => st.limbs[l].hold.p);
      const place = !hand && !st.limbs[limb];
      const cand = holdsNear(H, root, reach, (h) => !h.broken && (hand ? h.kind !== 'smear' : h.foot) && (px == null || (h.p[0] - px) * s >= (hand ? -0.06 : 0.04)) && !takenP.some((q) => dist(q, h.p) < (hand ? 0.05 : 0.04)) && allow(h, limb));
      const scored = [];
      for (const h of cand) {
        const gain = place ? 0.1 : h.p[1] - from[1];
        if (!place && gain < (hand ? 0.06 : 0.04)) continue;
        // (a foot no higher than he can step: above his hips only as a rock-over onto a ledge; his hips may come up as he steps: hanging low on an overhang, his hips under his feet's next hold; bodyPosition
        // finds his hips for it and keeps the foot below them, FEAT-306: a dead end at the start of an overhang's routes)
        if (!hand && !place && (steep ? (h.p[1] - com[1]) * F.U[1] + (h.p[2] - com[2]) * F.U[2] : h.p[1] - com[1]) > (steep ? STEEP.stepUp : PLAN.stepUp)) continue;
        const grip = hand ? gripFor(h, limb, com, { level, pump: 0 }) : null;
        const q = Math.min(gain, hand ? 0.6 : 0.5) * 2 + (h.quality ?? 0.5) * 0.8 - (grip ? gripCost(grip, level) : 0) - Math.abs(h.p[0] - com[0]) * 0.3;
        scored.push([q, h, gain, grip]);
      }
      scored.sort((a, b) => b[0] - a[0]);
      // (the best few that hold him: tried in the quick score's order until K do, or TRIES are spent)
      let got = 0, tries = 0;
      for (const [, h, gain, grip] of scored) {
        if (got >= (wide ? K + 2 : K) || (!wide && tries++ >= PLAN.tries)) break;
        let limbs = { ...st.limbs, [limb]: { hold: h, grip } };
        const contacts = LIMBS.filter((l) => limbs[l]).map((l) => contactOf(l, limbs[l], F, ctx));
        job.evals++;
        let b = bodyPosition(contacts, F, { dims });
        let flagOff = null;
        // a reach that would not hold him, or only with much on his arms (a barn door): a foot off
        // its hold and flagged as a counterweight instead, if that holds him better (ai/climbTech.js)
        if (hand && st.limbs.footL && st.limbs.footR && (!b.ok || b.cut || b.sol.armForce > 0.45))
          for (const f of ['footL', 'footR']) {
            const l2 = { ...limbs, [f]: null };
            job.evals++;
            const b2 = bodyPosition(LIMBS.filter((l) => l2[l]).map((l) => contactOf(l, l2[l], F, ctx)), F, { dims });
            if (b2.ok && b2.flag && !b2.hang && (!b.ok || b.cut || b2.cost < b.cost - 0.03)) (b = b2), (limbs = l2), (flagOff = f);
          }
        if (!b.ok || (!hand && b.cut)) continue;
        // (feet cut loose this low, his legs would hang through the floor: he stands on it instead; a board's start, FEAT-306)
        if (b.cut?.length === 2 && b.com[1] - dims.leg < 0) continue;
        // (feet cut loose: off their holds in the stance after it)
        if (b.cut) {
          limbs = { ...limbs };
          for (const l of b.cut) limbs[l] = null;
        }
        const key = keyOf(limbs);
        const kind = moveKind(limb, h.p, from, com, dims, { level, otherHand: hand ? at(st.limbs[pair]) : null, otherFoot: hand ? null : at(st.limbs[pair]) });
        if (kind === 'dyno' && !dynos) continue;
        if (kind === 'deadpoint' && L < 1) continue;
        got++;
        const cost = 1 + 1.2 * b.sol.armForce + (grip ? gripCost(grip, level) : 0) + (1 - (h.quality ?? 0.5)) * 0.4 + (KIND_COST[kind] ?? 0) + (b.cut ? 2 : 0) + rank * 0.25 + (last && last.slice(0, 4) === limb.slice(0, 4) ? 0.8 : 0) + (b.flag ? 0.08 : 0);
        out.push({
          limbs, body: b, last: limb, g: st.g + cost, key, gain, flagged: flagOff ?? (limbs[st.flagged] ? null : st.flagged ?? null),
          path: [...st.path, { limb, hold: h, grip, kind, flagOff, cut: b.cut ?? null, cost: +cost.toFixed(3), gain: +gain.toFixed(3), com: b.com, up: b.up, d: b.d, twist: b.twist, tech: b.tech, edge: b.edge, flag: b.flag, hang: !!b.hang, arm: +b.sol.armForce.toFixed(3), sol: b.sol, slopers: b.slopers ?? null }],
        });
      }
    });
    // (a dyno only where nothing static goes on from the stance: his feet cut, he landed where no foot went back on and the
    // beam lost its way, an elite's plan dead at 3.4 and 5.8 m on the gym's ropes where a veteran's went up: FEAT-306)
    const still = out.filter((c) => c.path[c.path.length - 1].kind !== 'dyno');
    return still.length ? still : out;
  };

  job.step = (ms = PLAN.budget) => {
    if (job.done) return true;
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      if (depth >= maxDepth * PLAN.backtrack || !beam.length) {
        finish();
        return true;
      }
      const kids = [];
      for (const st of beam) {
        let cs = st.wide ? [] : expand(st);
        if (!cs.length) cs = expand(st, true);
        // (its other limbs and holds, all of them, kept aside for a dead end further on: the next foot's turn went to the
        // lower foot only, and the overhang's start was a dead end with the other foot's step untried)
        else spare.push({ ...st, wide: true });
        for (const c of cs) kids.push(c);
      }
      depth++;
      // the cheapest of each stance, then the beam's best by cost so far and what is left
      const byKey = new Map();
      for (const c of kids) {
        const f = c.g + hEst(c.limbs);
        const old = seen.get(c.key);
        if (old !== undefined && old <= c.g) continue;
        seen.set(c.key, c.g);
        if (topped(c.limbs)) {
          if (!best || c.g < best.g) best = c;
          continue;
        }
        // (no longer than maxDepth moves; the furthest up kept, a partial plan's end)
        if (c.path.length >= maxDepth) continue;
        if (!far || hEst(c.limbs) < hEst(far.limbs)) far = c;
        if (!byKey.has(c.key) || byKey.get(c.key).g > c.g) byKey.set(c.key, { ...c, f });
      }
      // (the beam kept varied: one stance per pair of hand holds first, then the rest by cost)
      const sorted = [...byKey.values()].sort((a, b) => a.f - b.f);
      const hk = (c) => `${c.limbs.handL?.hold?.id}|${c.limbs.handR?.hold?.id}`;
      const seenH = new Set();
      const pickd = [];
      for (const c of sorted) if (pickd.length < B && !seenH.has(hk(c))) (seenH.add(hk(c)), pickd.push(c));
      for (const c of sorted) if (pickd.length < B && !pickd.includes(c)) pickd.push(c);
      // (the stances left out of the beam kept aside: where every stance in it is a dead end, nothing on from any, he
      // goes back to the best of those and on from there, not giving up at the first dead end: FEAT-306)
      for (const c of sorted) if (!pickd.includes(c)) spare.push(c);
      if (spare.length > PLAN.spare * 2) spare.sort((a, b) => a.f - b.f).length = PLAN.spare;
      if (!pickd.length && !best && spare.length) {
        spare.sort((a, b) => a.f - b.f);
        for (const c of spare.splice(0, B)) if ((seen.get(c.key) ?? Infinity) >= c.g) pickd.push(c);
      }
      if (pickd.length) lastBeam = pickd;
      beam = pickd;
      // (done: a way up found and nothing left that could be cheaper)
      if (best && (!beam.length || beam[0].f >= best.g)) {
        finish();
        return true;
      }
    }
    job.ms += performance.now() - t0;
    return false;
  };

  function finish() {
    job.done = true;
    const end = best ?? far ?? (beam.length ? beam : lastBeam).sort((a, b) => hEst(a.limbs) - hEst(b.limbs))[0] ?? null;
    const steps = end?.path ?? [];
    annotate(steps, cl0, level);
    job.result = { ok: !!best, steps, cost: +(end?.g ?? 0).toFixed(2), crux: steps.crux ?? -1, rests: steps.filter((s) => s.rest).length, start: startLimbs, evals: job.evals, depth, why: best ? null : 'no way up found' };
  }
  return job;
}

/** Plan to the end, now (the tests; a replan where frames do not matter). */
export function planRoute(H, start, opts = {}) {
  const J = planJob(H, start, opts);
  while (!J.step(1e9));
  return J.result;
}

/**
 * The plan gone through with his pump: each move takes its time (ai/climbAI.js MOVE_T), the pump
 * as each stance loads his forearms; where it would pass PLAN_REST.pump and the stance is a rest
 * (both feet on, little on his arms: a jug, the ledge), he rests and shakes out there. The crux:
 * the dearest move (and those round it are where the pump will be worst).
 */
export const PLAN_REST = { tired: 0.3, pump: 0.32, arm: 0.6, moveT: 1.1, most: 6 };
function annotate(steps, cl0, level) {
  const sim = { pump: { ...(cl0.pump ?? { handL: 0, handR: 0 }) }, level, tired: cl0.tired ?? 0 };
  let crux = -1, worst = -Infinity;
  steps.forEach((s, i) => {
    if (s.cost > worst && i < steps.length - 1) (worst = s.cost), (crux = i);
    stepPump(sim, s.sol, PLAN_REST.moveT);
    stepTired(sim, s.arm, PLAN_REST.moveT);
    const pumped = Math.max(sim.pump.handL, sim.pump.handR);
    const feetOn = !s.hang && s.tech && Object.keys(s.tech).length >= 2;
    // (a rest where he is tired or pumped and the stance is good: both feet on, little on his arms;
    // not on the last move, and before the crux rather than after it)
    if ((sim.tired > PLAN_REST.tired || pumped > PLAN_REST.pump) && feetOn && s.arm < PLAN_REST.arm && i < steps.length - 2) {
      s.rest = +Math.min(PLAN_REST.most, Math.max(2, sim.tired / TIRE.rest)).toFixed(1);
      sim.tired = Math.max(0, sim.tired - s.rest * TIRE.rest);
      sim.pump.handL = sim.pump.handR = Math.max(0, pumped - 0.3);
    }
    s.pumpAfter = +Math.max(sim.pump.handL, sim.pump.handR).toFixed(2);
    s.tiredAfter = +sim.tired.toFixed(2);
  });
  if (crux >= 0) steps[crux].crux = true;
  steps.crux = crux;
  for (const s of steps) delete s.sol;
}

/** The plan's stances as limbs (for the ghosts and the AI): after step i, every limb's hold. */
export function stancesOf(plan) {
  const out = [];
  let limbs = { ...plan.start };
  for (const s of plan.steps) {
    limbs = { ...limbs, [s.limb]: { hold: s.hold, grip: s.grip } };
    for (const l of [s.flagOff, ...(s.cut ?? [])]) if (l) limbs[l] = null;
    out.push(limbs);
  }
  return out;
}

/* ------------------------------------------------------------------ off the main thread */
/**
 * A plan asked for (ai/climbAI.js, sim/climbers.js): read off the main thread in a worker
 * (ai/climbPlan.worker.js: the rock's holds and the stance in, the steps out with the holds by
 * their ids) so the frames do not stall while he reads the wall; where there is no Worker (node,
 * the tests) in slices on the main thread (`step(ms)`).
 *   const R = requestPlan(H, start, { level, body, crimp, from }); … R.step(ms) → true when R.result is there
 * `start`: limb → a hold (or { p }: a smear); `from` (a replan): { limbs, pump, last } of the climber.
 */
/** (a few workers, so the crag's climbers read their walls side by side, not one after another) */
export const PLAN_WORKER = { on: typeof Worker !== 'undefined', pool: Math.max(1, Math.min(3, (globalThis.navigator?.hardwareConcurrency ?? 2) - 1)), make: () => new Worker(new URL('./climbPlan.worker.js', import.meta.url), { type: 'module' }) };
// (the page's workers, ui/workers.js: at most PLAN_WORKER.pool of them reading walls)
pool.kind('climbPlan', { make: () => PLAN_WORKER.make(), on: () => PLAN_WORKER.on, max: PLAN_WORKER.pool, perWorker: Infinity });
/** A limb's place as plain data: a hold's id, { p } a smear, null. */
const plainLimb = (a) => (a?.hold ? { id: a.hold.id, grip: a.grip ?? null } : a?.p ? { p: a.p.slice() } : null);
const liveLimb = (H, a) => (a?.id != null ? { hold: H.holds[a.id], grip: a.grip ?? null } : a?.p ? { p: a.p } : null);
/** A plan's result as plain data (holds by their ids), and back. */
export function planToPlain(res) {
  return { ...res, start: Object.fromEntries(LIMBS.map((l) => [l, plainLimb(res.start?.[l])])), steps: res.steps.map((s) => ({ ...s, hold: s.hold.id })) };
}
export function planFromPlain(H, res) {
  return { ...res, start: Object.fromEntries(LIMBS.map((l) => [l, liveLimb(H, res.start?.[l])])), steps: res.steps.map((s) => ({ ...s, hold: H.holds[s.hold] })) };
}
/** (the worker's side, and the main thread's when there is none) A plan from plain data. */
export function planPlain(H, msg) {
  // (his joints' reach, from the human rig file: the page's, given to a worker that has not read it, ai/climb.js)
  if (msg.joints) climbJoints(msg.joints);
  // (on a gym's wall his route's colour only: msg.route)
  const allow = (h, limb) => (!limb.startsWith('hand') || !['crimp', 'pocket'].includes(h.kind) || msg.crimp) && (msg.route == null || h.route == null || h.route === msg.route);
  for (const id of msg.broken ?? []) if (H.holds[id] && !H.holds[id].broken) breakHold(H, H.holds[id]);
  const limbs = Object.fromEntries(LIMBS.map((l) => [l, liveLimb(H, msg.limbs?.[l])]));
  const start = Object.fromEntries(LIMBS.map((l) => [l, limbs[l]?.hold ?? limbs[l] ?? null]));
  const cl = newClimber(H, start, { level: msg.level, body: msg.body });
  for (const l of LIMBS) if (limbs[l]?.grip) cl.limbs[l].grip = limbs[l].grip;
  if (msg.pump) cl.pump = { ...msg.pump };
  cl.last = msg.last ?? null;
  return planJob(H, null, { from: cl, level: msg.level, allow, top: msg.top });
}
export function requestPlan(H, limbs, o = {}) {
  const msg = { spec: H.spec, limbs: Object.fromEntries(LIMBS.map((l) => [l, plainLimb(limbs[l]?.kind ? { hold: limbs[l] } : limbs[l]?.hold || limbs[l]?.p ? limbs[l] : null)])), level: o.level ?? 'regular', body: o.body ?? null, crimp: o.crimp !== false, pump: o.pump ?? null, last: o.last ?? null, top: o.top, route: o.route ?? null, joints: climbJoints(), broken: H.holds.filter((h) => h.broken).map((h) => h.id) };
  const R = { result: null, done: false, job: null, t0: performance.now() };
  R.arrive = (res) => {
    R.result = planFromPlain(H, res);
    R.done = true;
  };
  R.fallback = () => {
    R.job = planPlain(H, msg);
  };
  if (PLAN_WORKER.on && !o.sync) {
    const sent = pool.send('climbPlan', { ...msg, holds: H.holds.map(plainHold) }, [], {
      done: (d) => (d.result ? R.arrive(d.result) : R.fallback()),
      fail: (e) => {
        if (e.cancelled) return; // (the scene changed: nobody waits for it)
        if (!e.task) PLAN_WORKER.on = false;
        R.fallback();
      },
    });
    if (!sent) R.fallback();
  } else R.fallback();
  R.step = (ms = PLAN.budget) => {
    if (R.done) return true;
    if (!R.job) return false; // (in the worker)
    // (no workers at all, node and the tests: read at once; a worker that failed: in slices)
    if (R.job.step(typeof Worker === 'undefined' ? 1e9 : ms)) {
      R.result = R.job.result;
      R.done = true;
    }
    return R.done;
  };
  return R;
}
/** A hold as the worker gets it (its own fields, no hash). */
const plainHold = (h) => ({ id: h.id, p: h.p, n: h.n, pullDir: h.pullDir, kind: h.kind, size: h.size, depth: h.depth, off: h.off, foot: h.foot, cls: h.cls, from: h.from, route: h.route, start: h.start, mu: h.mu, cap: h.cap, quality: h.quality, broken: !!h.broken });
