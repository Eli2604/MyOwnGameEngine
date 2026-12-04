import { knows } from './skills.js';
import { squadKnows } from './squadSkills.js';
import { awarenessOf } from './perception.js';
import { simRandom } from '../sim/rng.js';

/**
 * The ambush (the squad model's Mission: ambush; the squad tree's node: ai/squadSkills.js). A team
 * sets itself round a kill zone, hides, lures the enemy in and springs on him there.
 *
 *  1. Occupy: a spot for each man in an arc round the zone, OFFSET m out from its edge on the
 *     team's side, each with a clear line into it and, where there is one, something solid
 *     between him and it to fire over or round (`ambushSpots`); the gunner the middle of the arc.
 *     They go there quietly (sneaking).
 *  2. Wait: low, still, quiet (radio silence, lights off); hard to see (`m.exposure`: concealed;
 *     less with the Cloak's camouflage). What they see they only watch: no contact yet.
 *  3. Lure ('noise', or 'auto' with a man who has learnt it: ai/skills.js stoneThrow): a hostile
 *     seen near the zone but outside it, a stone into the middle of it (host.stone): he goes to
 *     look there (sim: a stone heard where it lands).
 *  4. Spring: once enough of the enemy is in the zone (`spring`: 'any', 'half' of those seen,
 *     'all'), or one of them has made out one of the team, or the wait is too long (`maxWait`):
 *     "Ambush! Fire!", everyone at once; the threat is where they are, and the squad's fight
 *     takes over (ai/squad.js, ai/strategy.js).
 *
 * State: sq.amb { zone, r, phase ('occupy' | 'wait' | 'sprung'), spots: Map man → p, t0, lureT }.
 * host.ambush (from the model): { zone: [x, y, z], r, lure, spring, maxWait }.
 */
export const AMBUSH_DEFAULTS = { r: 5, lure: 'auto', spring: 'half', maxWait: 600, offset: 7 };
const CONCEALED = 0.12; // exposure while waiting: down, still, in what cover there is (camouflaged: 0.07)
const LYING = 0.5; // the size of a man lying down (ai/perception.js noticeRate)

/** Is p inside the kill zone? */
export const inZone = (A, p) => Math.hypot(p[0] - A.zone[0], p[2] - A.zone[2]) <= A.r;

/**
 * Spots for n men round the zone, on the side `from` is (the team): an arc of ~150° facing the
 * zone, `offset` m out from its edge. solid(x, y, z) for the line into it and the cover in front.
 */
export function ambushSpots(zone, r, from, n, solid, offset = AMBUSH_DEFAULTS.offset) {
  const base = Math.atan2(from[2] - zone[2], from[0] - zone[0]);
  const R = r + offset;
  const out = [];
  const tries = [];
  for (let k = 0; k < 15; k++) tries.push(base + ((k / 14) - 0.5) * (Math.PI * 100) / 180);
  const clearTo = (p) => {
    // (a line into the zone at a crouched man's eye: nothing solid in it past the first metre)
    const d = Math.hypot(zone[0] - p[0], zone[2] - p[2]);
    for (let s = 1.2; s < d; s += 0.3) {
      const t = s / d;
      if (solid(p[0] + (zone[0] - p[0]) * t, p[1] + 1.1, p[2] + (zone[2] - p[2]) * t)) return false;
    }
    return true;
  };
  const coverAt = (p) => {
    // something solid just in front of him (towards the zone), low: to fire over
    const d = Math.hypot(zone[0] - p[0], zone[2] - p[2]) || 1;
    const ux = (zone[0] - p[0]) / d;
    const uz = (zone[2] - p[2]) / d;
    for (let s = 0.4; s <= 1.0; s += 0.3) if (solid(p[0] + ux * s, p[1] + 0.5, p[2] + uz * s)) return true;
    return false;
  };
  const cand = tries.map((a) => {
    // along this bearing: out from R up to 6 m further, the first free spot with cover just in front
    // of it (a hedge, a wall, a bank to lie behind and fire over); none: the spot at R
    const at = (rr) => [zone[0] + Math.cos(a) * rr, zone[1], zone[2] + Math.sin(a) * rr];
    const free = (p) => !solid(p[0], p[1] + 0.5, p[2]) && !solid(p[0], p[1] + 1.2, p[2]);
    for (let rr = R; rr <= R + 6; rr += 0.5) {
      const p = at(rr);
      if (free(p) && coverAt(p)) return { a, p, ok: true, cover: true };
    }
    const p = at(R);
    return { a, p, ok: free(p) && clearTo(p), cover: false };
  });
  const good = cand.filter((c) => c.ok);
  const pool = good.length >= n ? good : cand;
  // spread over the arc: evenly by index, cover preferred where two are equally placed
  for (let i = 0; i < n; i++) {
    const idx = Math.round(((i + 0.5) / n) * (pool.length - 1));
    out.push(pool[Math.min(pool.length - 1, idx)].p);
  }
  return out;
}

/** Set the ambush up (the first step with host.ambush, if the team has drilled it). */
export function startAmbush(sq) {
  const o = { ...AMBUSH_DEFAULTS, ...(sq.host.ambush ?? {}) };
  const al = sq.members().filter((m) => !m.dead && m.squad !== 'UAV');
  if (!al.length || !o.zone) return null;
  const c = [al.reduce((s, m) => s + m.p[0], 0) / al.length, al[0].p[1], al.reduce((s, m) => s + m.p[2], 0) / al.length];
  const spots = ambushSpots(o.zone, o.r, c, al.length, sq.host.solid ?? (() => false), o.offset);
  // the gunner in the middle of the arc, the others either side
  const order = [...al].sort((a, b) => (a.squad === 'MG' ? -1 : b.squad === 'MG' ? 1 : 0));
  const mid = Math.floor(spots.length / 2);
  const slots = [mid, ...spots.map((_, i) => i).filter((i) => i !== mid)];
  const A = (sq.amb = { ...o, zone: o.zone.slice(), phase: 'occupy', spots: new Map(), t0: sq.time, lureT: -Infinity });
  order.forEach((m, i) => {
    const p = spots[slots[i]];
    A.spots.set(m, p);
    m.path = [p.slice()];
    m.pathI = 0;
    m.moveMode = 'walk';
    m.stealth = true;
    m.then = null;
  });
  sq.silentUntil = Infinity;
  sq.gear && (sq.gear.light = false);
  // laid before the scene starts (o.laid: the model's "already in place"): each man at his spot, down, hidden
  if (o.laid) {
    for (const [m, p] of A.spots) {
      m.p = [p[0], m.p[1], p[2]];
      m.path = null;
      m.exposure = knows(m, 'camouflage') ? CONCEALED * 0.6 : CONCEALED;
      m.size = LYING;
      m.lookAt = A.zone.slice();
      m.yaw = Math.atan2(A.zone[0] - p[0], A.zone[2] - p[2]);
    }
    A.phase = 'wait';
    A.waitT = sq.time;
  }
  return A;
}

/** Is it time to spring it? the hostiles the team sees now. */
export function springWanted(sq, seen) {
  const A = sq.amb;
  if (!A || A.phase === 'sprung') return false;
  const live = seen.filter((h) => !h.dead);
  if (!live.length) return sq.time - A.t0 > A.maxWait ? 'too long a wait' : false;
  const inside = live.filter((h) => inZone(A, h.p)).length;
  const enough = inside && (A.spring === 'any' || (A.spring === 'all' ? inside === live.length : inside >= Math.ceil(live.length / 2)));
  if (enough) return A.spring === 'all' ? 'all in the kill zone' : 'in the kill zone';
  // made out: one of them has noticed one of the team (it is given away: fire first)
  for (const h of live) for (const m of A.spots.keys()) if (!m.dead && awarenessOf(h, m) >= 1) return 'seen';
  return false;
}

/** Spring it: everyone fires on the enemy in the zone; the squad's fight takes over. */
export function spring(sq, why, seen) {
  const A = sq.amb;
  const live = seen.filter((h) => !h.dead);
  const target = live.find((h) => inZone(A, h.p)) ?? live[0];
  A.phase = 'sprung';
  A.why = why;
  sq.silentUntil = 0;
  sq.threat = (target?.p ?? A.zone).slice();
  sq.contacted = true;
  sq.lastSeen = sq.time;
  for (const m of A.spots.keys()) {
    m.stealth = undefined;
    m.exposure = undefined;
    m.size = undefined;
    m.path = null;
  }
  const cmd = sq.radioMan?.();
  if (cmd) sq.say(cmd, `${sq.unit}, ambush, ambush, fire!`, 'contact');
  sq.host.event?.({ type: 'ambushSprung', why, pos: sq.threat.slice() });
}

/** Every step before it is sprung: positions, hiding, the lure, the spring. */
export function stepAmbush(sq, dt) {
  const A = sq.amb;
  if (!A || A.phase === 'sprung') return;
  let arrived = 0;
  for (const [m, p] of A.spots) {
    if (m.dead) continue;
    const there = Math.hypot(m.p[0] - p[0], m.p[2] - p[2]) < 0.8;
    if (there) {
      arrived++;
      m.path = null;
      // low, still, facing the zone; hard to see
      m.exposure = knows(m, 'camouflage') ? CONCEALED * 0.6 : CONCEALED;
      m.size = LYING;
      m.lookAt = A.zone.slice();
      m.aimAt = A.zone.slice();
    } else if (!m.path) {
      m.path = [p.slice()];
      m.pathI = 0;
      m.moveMode = 'walk';
      m.stealth = true;
    }
  }
  if (A.phase === 'occupy' && arrived >= [...A.spots.keys()].filter((m) => !m.dead).length) {
    A.phase = 'wait';
    A.waitT = sq.time;
  }
  const seen = (sq.seen ?? []).filter((h) => !h.dead);
  // the lure: a stone into the zone for one seen nearby, outside it (every 12 s at most)
  if (A.phase === 'wait' && seen.length && A.lure !== 'none' && sq.time - A.lureT > 12) {
    const near = seen.find((h) => !inZone(A, h.p) && Math.hypot(h.p[0] - A.zone[0], h.p[2] - A.zone[2]) < A.r + 40);
    const thrower = [...A.spots.keys()].find((m) => !m.dead && (A.lure === 'noise' || knows(m, 'stoneThrow')) && (m.stones ?? 3) > 0);
    if (near && thrower && sq.host.stone) {
      thrower.stones = (thrower.stones ?? 3) - 1;
      sq.host.stone(thrower, [A.zone[0] + (simRandom() - 0.5), A.zone[1], A.zone[2] + (simRandom() - 0.5)]);
      A.lureT = sq.time;
      A.lured = (A.lured ?? 0) + 1;
    }
  }
  const why = springWanted(sq, seen);
  if (why) spring(sq, why, seen);
}

/** Does this team lay an ambush (asked for, and drilled)? */
export const ambushOn = (sq) => !!sq.host.ambush?.zone && squadKnows(sq, 'ambush');
