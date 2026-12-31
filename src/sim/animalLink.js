import RULES from '../files/rules/animalLink.json' with { type: 'json' };
import { SPECIES } from '../files/creatures.js';
import { heelSpot } from './companions.js';
import { TACK, tackKind, anchorOf, handOf, tackWorn, releaseTack } from './animalTack.js';
import { touchHand } from './handContacts.js';
import { makeLine, setPin, addNet, removeNet } from './lines.js';
import { simRandom } from './rng.js';

/**
 * An animal tied to a person (FEAT-481, WP-LEASH; the user, 2026-12-31: "animal linked to person (option to either have
 * it on the leash or freely running around the person)"). The link is a setting on a man's companion (ai/agents.js
 * normalizeCompanion: { pick, side, link, length?, radius? }), carried by the creature spawned at his side
 * (sim/companions.js companionCreature: e.link, e.linkLength, e.linkRadius) and by the city's dog walkers
 * (world/life/dogWalkers.js). A dog (world.dogs) or any creature that walks (world.animals): its own step hands over to
 * linkStep while it is at heel with its handler alive (sim/dogs.js heel, sim/animals.js followStep). Pure logic here, no
 * three.js; its numbers src/files/rules/animalLink.json.
 *
 *   LINK                     the rules
 *   normalizeLink(v)         'heel' | 'leash' | 'free', or null (none given or not one of them)
 *   linkLength(e)            its lead's length (m): its own (e.linkLength) within the rules', else the rules'
 *   linkRadius(e)            how far it may range free (m): its own (e.linkRadius) within the rules', else the rules'
 *   linkGear(gear, link)     its tack for the link: a lead on (a collar and a leash, in his hand), free (a collar, no lead)
 *   ringOf(e)                where the lead is clipped on: a dog's collar ring (sim/animalTack.js anchorOf), another's neck
 *   leashGap(e)              the straight distance from its ring to the hand that holds its lead (m), or null
 *   linkStep(sim, e, dt, M)  its step on its link (M: move(goal, speed), gaits { walk, trot, run }, anim(kind)): on a
 *                            lead (walking at his pace a little ahead at his side, stopping to sniff or stand till
 *                            the lead pulls taut, sitting when he has stood; never past the lead's length from his hand:
 *                            pulled along; his hand on the lead, drawn out by its pull: the contact hook, kind leash) or
 *                            free (ranging ahead of him, nosing about, coming back; past its radius it runs back to him;
 *                            to his heel when he stops or calls it). → true when it took the step.
 *   callAnimal(e)            he calls it: it comes to his heel (free), until it is there
 *   stepLinkLines(sim)       each step (sim/simulation.js, after the tack): the lead of a creature that is not a dog as a
 *                            line from its neck to his hand (a dog's is its tack's: sim/animalTack.js)
 *   releaseLink(w, e)        its lines taken out of the world (it leaves it: world/life/dogWalkers.js)
 *
 * Detail by distance: the line is simulated near the eye only (the tack's lines.sim within / drop); the hand drawn onto
 * the lead by the contact hook at the close rungs (operator/handReach.js lod); the link's behaviour runs at every distance.
 */
export const LINK = RULES;

/** 'heel' | 'leash' | 'free', or null. */
export function normalizeLink(v) {
  return typeof v === 'string' && RULES.links.includes(v) ? v : null;
}
const within = (v, a, b, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.min(b, Math.max(a, +v)) : d);
/** Its lead's length (m). */
export const linkLength = (e) => within(e?.linkLength, RULES.leash.lengthMin, RULES.leash.lengthMax, RULES.leash.length);
/** How far it may range free of him (m). */
export const linkRadius = (e) => within(e?.linkRadius, RULES.free.radiusMin, RULES.free.radiusMax, RULES.free.radius);

/**
 * Its tack for the link (a dog's: FEAT-461 gear, normalized by ai/agentKit.js): on a lead a collar (or its harness) and the
 * leash, the lead in his hand; free a collar and no lead; at heel (or none) as it was.
 */
export function linkGear(gear, link) {
  const g = gear && typeof gear === 'object' ? structuredClone(gear) : {};
  const tack = new Set(Array.isArray(g.tack) ? g.tack : []);
  if (link === 'leash') {
    if (!tack.has('harness')) tack.add('collar');
    tack.add('leash');
    g.lead = 'hand';
  } else if (link === 'free') {
    tack.delete('leash');
    if (!tack.has('harness')) tack.add('collar');
    if (g.lead === 'hand') delete g.lead;
  } else return gear ?? null;
  g.tack = [...tack];
  return g;
}

/** The side of him it is on ('left' | 'right'), and his hand that holds its lead. */
const sideOf = (e) => (e?.heelSide === 'right' ? 'right' : 'left');
const handKey = (e) => (sideOf(e) === 'right' ? 'R' : 'L');
/** Its handler, alive and with a place, or null. */
const handlerOf = (e) => (e?.handler && !e.handler.dead && e.handler.p ? e.handler : null);

/** A creature's shoulder height (m): a dog's breed's withers by its tack scale, else its species' × its size. */
function shoulderOf(e) {
  if (tackKind(e) === 'dog') return 0.62 * (e.tackS ?? e.size ?? 1);
  return (SPECIES[e?.species]?.shoulder ?? 0.4) * (e?.size ?? 1);
}
/** Where its lead is clipped on (world). */
export function ringOf(e) {
  if (!e?.p) return null;
  if (tackKind(e) === 'dog') {
    const ring = tackWorn(e).some((t) => t.key === 'collar') || !tackWorn(e).some((t) => t.key === 'harness') ? 'ring' : 'harnessRing';
    return anchorOf(e, ring);
  }
  const s = shoulderOf(e), y = e.yaw ?? 0, f = RULES.line.fwd * s;
  return [e.p[0] + Math.sin(y) * f, e.p[1] + RULES.line.up * s, e.p[2] + Math.cos(y) * f];
}
/** The straight distance from its ring to his hand (m), or null (no handler). */
export function leashGap(e, now = null) {
  const h = handlerOf(e);
  const r = ringOf(e);
  if (!h || !r) return null;
  const q = handOf(h, sideOf(e), now);
  return Math.hypot(r[0] - q[0], r[1] - q[1], r[2] - q[2]);
}

/** He is on the move: walking, running (his speed, else his moving mark). */
const paceOf = (h) => (Number.isFinite(h.speed) && h.speed > 0.05 ? h.speed : h.moving ? 1.3 : 0);
const rand = (a, b) => a + simRandom() * (b - a);
/** The time to the next of something that comes every `every` s on average (a Poisson clock). */
const nextIn = (every) => -Math.log(1 - simRandom() * 0.999) * every;

/** It calls it to heel: it comes (free), until it is there. */
export function callAnimal(e) {
  if (e) (e.linkState ??= {}).called = true;
}

/** Its step on its link (see the top). → true when it took it. */
export function linkStep(sim, e, dt, M) {
  const link = normalizeLink(e?.link);
  const h = handlerOf(e);
  if (!h || (link !== 'leash' && link !== 'free')) return false;
  const now = sim.world.time ?? 0;
  const st = (e.linkState ??= {});
  const v = paceOf(h);
  if (v > 0.05) st.stillT = 0;
  else st.stillT = (st.stillT ?? 0) + dt;
  if (link === 'leash') leashStep(sim, e, h, dt, M, st, v, now);
  else freeStep(sim, e, h, dt, M, st, v, now);
  e.linkPhase = st.phase ?? null;
  return true;
}

/* ---------------------------------------------------------------- on a lead */

function leashStep(sim, e, h, dt, M, st, v, now) {
  const L = RULES.leash, len = linkLength(e);
  const G = M.gaits;
  e.dragged = false;
  // (its stops come every `every` s on average, a sniff or a pause; both clocks as one)
  const every = 1 / (1 / L.sniff.every + 1 / L.pause.every);
  st.phase ??= 'walk';
  st.next ??= now + nextIn(every);
  // (stopping now and then while he walks: to sniff, or to stand a moment)
  if (st.phase === 'walk' && v > 0.05 && now >= st.next) {
    const sniff = simRandom() < L.pause.every / (L.sniff.every + L.pause.every);
    const P = sniff ? L.sniff : L.pause;
    st.phase = sniff ? 'sniff' : 'pause';
    st.until = now + rand(P.for[0], P.for[1]);
    st.taut = 0;
  }
  if (st.phase !== 'walk') {
    const gap = leashGap(e, now) ?? 0;
    st.taut = gap >= len * L.tautAt ? (st.taut ?? 0) + dt : 0;
    if (now >= st.until || st.taut >= L.give || v <= 0.05) {
      st.phase = 'walk';
      st.next = now + nextIn(every);
    } else {
      e.speed = 0;
      M.anim(st.phase === 'sniff' ? 'sniff' : 'stand');
    }
  }
  if (st.phase === 'walk') {
    // (its spot: at his side, a little ahead of him; at his pace, closing the gap to it)
    const want = heelSpot(h, sideOf(e), L.lat, -L.ahead);
    const dd = Math.hypot(want[0] - e.p[0], want[2] - e.p[2]);
    if (dd > 0.15) M.move(want, dd > L.catchUp ? G.run : Math.min(G.trot, Math.max(G.walk * 0.5, v + dd * L.follow)));
    else {
      e.speed = v;
      e.yaw = h.yaw ?? e.yaw;
      M.anim(v > 0.05 ? 'walk' : st.stillT > L.sitAfter ? 'sit' : 'stand');
    }
  }
  // (never past the lead's length from his hand: pulled along by it)
  holdIn(e, h, len, now);
  const gap = leashGap(e, now) ?? 0;
  e.leashTaut = gap >= len * L.tautAt;
  e.leashGap = gap;
  // (his hand on the lead, drawn out by its pull: the contact hook; his figure reaches it at the close rungs)
  holdLead(e, h, gap, len, now);
}

/** Kept within the lead's length of his hand (across the ground; its height as it is). */
function holdIn(e, h, len, now) {
  for (let k = 0; k < 3; k++) {
    const r = ringOf(e), q = handOf(h, sideOf(e), now);
    const dx = r[0] - q[0], dz = r[2] - q[2], dy = r[1] - q[1];
    const flat = Math.sqrt(Math.max(0, len * len - dy * dy));
    const d = Math.hypot(dx, dz);
    if (d <= flat + 1e-6 || d < 1e-6) return;
    const k2 = (d - flat) / d;
    e.p[0] -= dx * k2;
    e.p[2] -= dz * k2;
    e.dragged = true;
  }
}

/** His hand on the lead (the contact hook, kind leash): at his side, drawn out towards the collar as it pulls taut. */
function holdLead(e, h, gap, len, now) {
  const H = RULES.leash.hold;
  const T = h.handTouch?.[handKey(e)];
  if (T && T.kind !== 'leash' && T.until >= now) return; // (that hand on something else: a door, a rail)
  const y = h.yaw ?? 0, c = Math.cos(y), s = Math.sin(y);
  const lat = sideOf(e) === 'right' ? -H.side : H.side;
  const p = [h.p[0] + lat * c + H.fwd * s, h.p[1] + H.up, h.p[2] - lat * s + H.fwd * c];
  const r = ringOf(e);
  const pull = Math.max(0, Math.min(1, (gap / len - H.pullFrom) / Math.max(1e-6, RULES.leash.tautAt - H.pullFrom)));
  const dx = r[0] - p[0], dz = r[2] - p[2], d = Math.hypot(dx, dz) || 1;
  p[0] += (dx / d) * H.armOut * pull;
  p[2] += (dz / d) * H.armOut * pull;
  p[1] -= H.drop * pull;
  // (the palm towards his body: its back out to his side)
  const n = [lat > 0 ? c : -c, 0, lat > 0 ? -s : s];
  touchHand(h, handKey(e), p, n, 'leash', now, H.hold);
  h.leashPull = pull;
}

/* ---------------------------------------------------------------- free */

function freeStep(sim, e, h, dt, M, st, v, now) {
  const F = RULES.free, rad = linkRadius(e);
  const G = M.gaits;
  const gap = Math.hypot(e.p[0] - h.p[0], e.p[2] - h.p[2]);
  const y = h.yaw ?? 0;
  // (to his heel: called, or he has stood still a moment; it sits there)
  if (st.called || (v <= 0.05 && st.stillT >= F.comeAfter && !st.idleGoal)) {
    const want = heelSpot(h, sideOf(e));
    const dd = Math.hypot(want[0] - e.p[0], want[2] - e.p[2]);
    st.phase = 'come';
    st.goal = null;
    // (at its gait for the gap, and faster than he walks: it catches him up)
    if (dd > F.sitBy * 0.5) M.move(want, Math.min(G.run, Math.max(dd > 4 ? G.run : dd > 1.5 ? G.trot : G.walk, v + dd * 2)));
    else {
      st.called = false;
      e.speed = 0;
      e.yaw = y;
      M.anim('sit');
      // (sat by him a while: now and then it gets up to nose about near him while he stands)
      st.satT = (st.satT ?? 0) + dt;
      if (v <= 0.05 && st.satT > F.getUp.after && simRandom() < dt / F.getUp.every) (st.idleGoal = true), (st.satT = 0);
    }
    return;
  }
  // (past its reach: back to him at a run)
  if (gap > rad * F.turnAt || st.phase === 'catch') {
    if (gap <= rad * F.backTo) st.phase = 'range';
    else {
      st.phase = 'catch';
      st.goal = null;
      const k = (rad * F.backTo * 0.6) / Math.max(gap, 1e-6);
      M.move([h.p[0] + (e.p[0] - h.p[0]) * k, h.p[1], h.p[2] + (e.p[2] - h.p[2]) * k], G.run);
      return;
    }
  }
  st.phase = v > 0.05 ? 'range' : 'idle';
  if (v > 0.05) st.idleGoal = false;
  // (a goal: ahead of him while he walks, now and then back at his side; stood still, round him)
  const arrived = st.goal && Math.hypot(st.goal[0] - e.p[0], st.goal[2] - e.p[2]) < 0.6;
  if (arrived && st.sniffUntil == null) st.sniffUntil = now + rand(F.sniff[0], F.sniff[1]);
  if (!st.goal || now >= st.goalUntil || (arrived && now >= st.sniffUntil)) {
    st.sniffUntil = null;
    st.goalUntil = now + F.goalFor;
    if (v > 0.05 && simRandom() < F.back) st.goal = heelSpot(h, sideOf(e), 1.2, 0);
    else if (v > 0.05) {
      // (ahead of where he will be by the time it is there: his pace × lead s on)
      const a = y + (simRandom() * 2 - 1) * F.spread, r = Math.min(rad * F.turnAt * 0.9, rand(F.ahead[0], F.ahead[1]));
      const on = Math.min(rad * F.turnAt * 0.9 - r, v * F.lead);
      st.goal = [h.p[0] + Math.sin(a) * r + Math.sin(y) * Math.max(0, on), h.p[1], h.p[2] + Math.cos(a) * r + Math.cos(y) * Math.max(0, on)];
    } else {
      const a = simRandom() * Math.PI * 2, r = rand(1.5, Math.max(2, rad * F.idleR));
      st.goal = [h.p[0] + Math.sin(a) * r, h.p[1], h.p[2] + Math.cos(a) * r];
    }
  }
  if (arrived) {
    e.speed = 0;
    M.anim('sniff');
    // (stood still: its nosing round him done, it comes back and sits by him)
    if (v <= 0.05 && now >= st.sniffUntil) st.idleGoal = false;
    return;
  }
  const dd = Math.hypot(st.goal[0] - e.p[0], st.goal[2] - e.p[2]);
  M.move(st.goal, v > 0.05 ? Math.max(G.trot, Math.min(G.run, v * 2)) : dd > 3 ? G.trot : G.walk);
}

/* ---------------------------------------------------------------- the lead of one that is not a dog */

const LINES = new WeakMap();
const leashKind = () => ({ ...TACK.lines.leash.kind, name: 'leash' });

/** Its lead made: from its neck to his hand. */
function makeLead(w, e) {
  const len = linkLength(e);
  const ring = () => ringOf(e);
  const hand = () => handOf(e.handler, sideOf(e), w.time ?? null);
  const N = makeLine({ kind: leashKind(), points: [ring(), hand()], length: len, maxPoints: RULES.line.points, name: 'Leash', owner: e, tail: [0, -1, 0] });
  setPin(N, 0, ring, { kind: 'snag' });
  setPin(N, N.length, hand, { kind: 'hand' });
  return N;
}

/** Each step (see the top): the leads of the creatures on a lead that wear no tack of their own (not dogs). */
export function stepLinkLines(sim) {
  const w = sim.world;
  const eye = w.eye ?? null, S = TACK.lines.sim;
  for (const e of w.animals ?? []) {
    if (!e?.p) continue;
    const have = LINES.get(e);
    const on = e.link === 'leash' && handlerOf(e) && !e.dead && tackKind(e) !== 'dog' && tackKind(e) !== 'horse';
    const d = eye ? Math.hypot(e.p[0] - eye[0], e.p[1] - eye[1], e.p[2] - eye[2]) : 0;
    if (!on || d > (have ? S.drop : S.within)) {
      if (have) removeNet(w, have), LINES.delete(e), (e.linkLine = false);
      continue;
    }
    if (!have) {
      const N = makeLead(w, e);
      addNet(w, N);
      LINES.set(e, N);
    }
    e.linkLine = true;
    e.handler.tackHold = (w.time ?? 0) + 1;
  }
}

/** The line of one that is not a dog (tests, the renderer), or null. */
export const linkLineOf = (e) => LINES.get(e) ?? null;

/** Its lines out of the world (it leaves it). */
export function releaseLink(w, e) {
  const N = LINES.get(e);
  if (N) removeNet(w, N), LINES.delete(e);
  releaseTack(w, e);
  if (e?.handler?.handTouch) {
    const k = handKey(e);
    if (e.handler.handTouch[k]?.kind === 'leash') e.handler.handTouch[k] = null;
  }
}
