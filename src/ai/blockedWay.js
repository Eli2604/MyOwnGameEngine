/**
 * "This way is blocked" (pure logic, no three.js; over ai/squad.js).
 *
 * A man who finds his way closed tells the others, the place is marked for the squad's
 * path-finding for a time, and whoever was going that way goes round.
 *
 *  - What closes a way (wayClosed looks a step or two ahead of a man on his path, twice a second;
 *    ai/squad.js advance hands over what its own probes find):
 *      a locked door      host.doorAhead(p, q) → { locked, center? }   (closed and locked)
 *      rubble             a pile he cannot get over (ai/parkour.js: no move for it, host.rubbleAt
 *                         says it is loose debris; else "an obstacle")
 *      fire               host.hazard(x, y, z) over BLOCK.fire (heat, flames, thick smoke)
 *      a gap              a drop too deep to jump with no rope in the team (ai/ropeTeam.js 'cannot')
 *      deep water         over his head and his load would sink him (host.water, ai/swim.js), and
 *                         not on his route's grid (risen since): water route() took, he goes in
 *      wire               wire across it and no cutters
 *  - The call (reportBlocked): on the radio, in the team's net and to the friendly teams on it
 *    ("Alpha, R1: way blocked, grid 0412 0386, locked door, going round"), a hand signal with it;
 *    with no working set, or in a place of an age before radio (ai/comms.js periodMan), he
 *    shouts it in his own words ("No way through here! Go round!") and only those within a
 *    shout hear. Once for a place: the same spot is not called again while it is marked.
 *  - The mark (sq.blockedWays: [{ p, r, why, by, t, until }]): the grid cells within r of it are
 *    closed to route() (banMask) until `until` (BLOCK.ttl s; fire and water a shorter while:
 *    they change); the teams that heard it get the same mark. When a mark runs out the grid is
 *    looked at again (the door may be open now, the fire out).
 *  - The reroute: every man of a team that has the mark whose way led through it is routed again
 *    from where he is (round it); a man with no other way stops where he is and the squad plans
 *    its bound again from there.
 *
 *   wayClosed(sq, m)                     what closes the way just ahead of him: { why, at } or null
 *   reportBlocked(sq, m, at, why)        the call, the mark, the reroute: the mark, or null (known already)
 *   stepBlocked(sq, dt)                  marks running out
 *   banMask(sq)                          the grid cells closed by marks (Uint8Array) or null
 *   isBlocked(sq, p)                     is p inside a mark?
 */
import { radioPeers, hasRadio, periodMan, VOICE_R } from './comms.js';
import { friendliesOf } from './retreatRadio.js';
import { SWIM_DEPTH } from './swim.js';

/** How long a mark stands (s), by what closed the way; its radius (m); how far ahead a man looks; how often; the hazard that closes a way. */
export const BLOCK = {
  ttl: { 'locked door': 120, rubble: 180, obstacle: 90, fire: 40, gap: 180, 'deep water': 60, wire: 120 },
  r: { 'locked door': 1.3, rubble: 1.6, obstacle: 1.3, fire: 3, gap: 1.6, 'deep water': 2.5, wire: 1.6 },
  ahead: 1.6,
  every: 0.5,
  fire: 1.2,
  same: 2.5,
};
const WORDS = { 'locked door': 'locked door', rubble: 'rubble across it', obstacle: 'obstructed', fire: 'fire', gap: 'a drop, no way down', 'deep water': 'deep water', wire: 'wire across it' };
/** What a man of an age before radio shouts. */
const PERIOD = { 'locked door': 'The door is barred! Go round!', rubble: 'No way through here! Go round!', obstacle: 'No way through here! Go round!', fire: 'Fire! Back, go round!', gap: 'No way down here! Go round!', 'deep water': 'Too deep to cross! Go round!', wire: 'No way through here! Go round!' };
const d2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const grid = (p) => `${String(Math.max(0, Math.round(p[0]))).padStart(4, '0')} ${String(Math.max(0, Math.round(p[2]))).padStart(4, '0')}`;
const nowOf = (sq) => sq.time ?? 0;

/** Is p inside a standing mark of this team? (the mark) */
export function isBlocked(sq, p) {
  const t = nowOf(sq);
  return (sq.blockedWays ?? []).find((B) => t < B.until && d2(B.p, p) < B.r && Math.abs((B.p[1] ?? 0) - (p[1] ?? B.p[1] ?? 0)) < 2) ?? null;
}

/**
 * What closes the way just ahead of him (BLOCK.ahead m along his heading, towards the next point
 * of his path): a locked door, fire, deep water he cannot cross: { why, at } or null. Looked at
 * BLOCK.every s a man (m.blockLookT), and only while he is going somewhere.
 */
export function wayClosed(sq, m) {
  const H = sq.host, t = nowOf(sq);
  if (!m.path || m.dead || m.swimming) return null;
  if (t < (m.blockLookT ?? -Infinity)) return null;
  m.blockLookT = t + BLOCK.every;
  const tgt = m.path[Math.min(m.pathI ?? 0, m.path.length - 1)];
  if (!tgt) return null;
  const L = d2(tgt, m.p);
  if (L < 0.3) return null;
  const dir = [(tgt[0] - m.p[0]) / L, (tgt[2] - m.p[2]) / L];
  const reach = Math.min(BLOCK.ahead, L);
  const at = [m.p[0] + dir[0] * reach, m.p[1], m.p[2] + dir[1] * reach];
  // a door, closed and locked, between him and there
  const door = H.doorAhead?.(m.p, at, m);
  if (door?.locked) return { why: 'locked door', at: door.center ? [door.center[0], m.p[1], door.center[2]] : at };
  // fire (heat, flames, smoke he cannot stand in) where he is about to step, and not where he stands
  if (H.hazard) {
    const here = H.hazard(m.p[0], m.p[1], m.p[2]) ?? 0;
    for (const s of [reach, reach + 1.2]) {
      const q = [m.p[0] + dir[0] * s, m.p[1], m.p[2] + dir[1] * s];
      const hz = H.hazard(q[0], q[1], q[2]) ?? 0;
      if (hz > BLOCK.fire && hz > here + 0.4) return { why: 'fire', at: q };
    }
  }
  // water over his head that he cannot swim (or that would sweep him off his feet)
  // (m.swim: his load's class in the water, ai/swim.js: 'sinks' cannot cross water over his head).
  // Only water his route did not know of (risen since the grid was built): deep water on the grid
  // route() has weighed for his load (ai/swim.js waterCost) and taken for want of a dry way
  // round, so he goes in (ditching gear, or gearing up first with diving kit: ai/dive.js)
  if (H.water && sq.waterAt) {
    const W = sq.waterAt(at[0], at[2], m);
    if (W && W.depth > 1.3 && (m.swim === 'sinks' || m.swim === 'none')) {
      const k = sq.cellOf?.(at[0], at[2]) ?? -1;
      if (!(k >= 0 && sq.wdepth?.[k] > SWIM_DEPTH)) return { why: 'deep water', at };
    }
  }
  return null;
}

/**
 * He calls it: the place marked for his team (and the friendly teams that hear it), the men whose
 * way led through it routed again. `at`: the closed place (on his level); `why`: a key of BLOCK.ttl.
 * The mark, or null when that place is marked already (no second call).
 */
export function reportBlocked(sq, m, at, why = 'obstacle') {
  if (!m || m.dead || !at) return null;
  if (!(why in BLOCK.ttl)) why = 'obstacle';
  const t = nowOf(sq);
  const known = (sq.blockedWays ?? []).find((B) => t < B.until && d2(B.p, at) < Math.max(BLOCK.same, B.r) && Math.abs((B.p[1] ?? 0) - (at[1] ?? 0)) < 2);
  if (known) {
    reroute(sq, known);
    return null;
  }
  const B = { p: at.slice(), r: BLOCK.r[why], why, by: m, unit: sq.unit, t, until: t + BLOCK.ttl[why] };
  mark(sq, B);
  // the call
  const era = sq.host.era?.() ?? null;
  const who = sq.name?.(m) ?? m.squad ?? 'one';
  const text = `${sq.unit}, ${who}: way blocked, grid ${grid(at)}, ${WORDS[why]}, going round`;
  let heardBy = [];
  if (periodMan(m, era)) {
    m.signal = { text: PERIOD[why].toUpperCase(), until: t + 3 };
    sq.host.shout?.(m, PERIOD[why]);
    sq.status = 'Shout: ' + PERIOD[why];
    heardBy = inVoice(sq, m);
    B.how = 'shout';
  } else if (hasRadio(m)) {
    // (his own set: any man can call it, not only the leader)
    m.signal = { text: 'WAY BLOCKED', until: t + 3 };
    if (!sq.busy?.(m)) sq.setAnim?.(m, 'radio');
    sq.host.radio?.(m, text, 'blocked');
    sq.status = 'Radio: ' + text;
    heardBy = radioPeers(sq);
    heardBy.forEach((p, i) => p.radioQueue?.push({ at: (p.time ?? 0) + 2.2 + i * 2, text: `${p.unit}, copy ${sq.unit}, way blocked at ${grid(at)}, out`, kind: 'reply' }));
    B.how = 'radio';
  } else {
    m.signal = { text: 'WAY BLOCKED', until: t + 3 };
    sq.host.shout?.(m, `Way blocked, ${WORDS[why]}! Go round!`);
    sq.status = `Shout (no radio): way blocked, ${WORDS[why]}`;
    heardBy = inVoice(sq, m);
    B.how = 'shout';
  }
  B.text = B.how === 'radio' ? text : PERIOD[why];
  for (const p of heardBy) mark(p, { ...B, until: (p.time ?? t) + BLOCK.ttl[why], t: p.time ?? t, heard: true });
  const w = sq.host.world ?? sq.host.ropeSim?.world;
  w?.events?.push({ type: 'wayBlocked', pos: at.slice(), time: w.time ?? t, name: sq.unit, why, text: B.text, how: B.how });
  sq.log?.push(`blocked:${why}`);
  return B;
}

/** The friendly teams with a man within a shout of him. */
function inVoice(sq, m) {
  let peers = [];
  try {
    peers = friendliesOf(sq);
  } catch {
    peers = [];
  }
  return peers.filter((p) => p !== sq && p.members().some((o) => !o.dead && d2(o.p, m.p) < VOICE_R));
}

/** A mark on a team's map: its grid closed there, its men routed round it. */
function mark(sq, B) {
  (sq.blockedWays ??= []).push(B);
  if (sq.blockedWays.length > 24) sq.blockedWays.shift();
  sq.banKey = null;
  reroute(sq, B);
}

/** Every man of the team whose way leads through the mark: again from where he is, round it; with no other way he stops (the squad plans its bound again). */
function reroute(sq, B) {
  if (!sq.route || !sq.follow) return;
  let dropped = false;
  for (const m of sq.members()) {
    if (m.dead || !m.path?.length || m.rope || m.ropeTask || m.guardCtl || m.aboard != null) continue;
    if (!crosses(m, B)) continue;
    const end = m.path[m.path.length - 1];
    const then = m.then, mode = m.moveMode ?? 'run';
    let way = null;
    try {
      way = sq.route(m.p, end, m);
    } catch {
      way = null;
    }
    const ok = way?.length && !pathCrosses(m.p, way, B) && d2(way[way.length - 1], end) < 1.5 && d2(end, B.p) >= B.r;
    if (ok) {
      sq.follow(m, way, mode, then);
      m.rerouted = { t: nowOf(sq), why: B.why };
    } else {
      m.path = null;
      m.then = null;
      m.arrived = true;
      m.moving = false;
      m.rerouted = { t: nowOf(sq), why: B.why, stopped: true };
      dropped = true;
    }
  }
  if (dropped) {
    sq.assigned = false;
    for (const m of sq.members()) m.coverCell = -1;
  }
}
const crosses = (m, B) => pathCrosses(m.p, m.path.slice(m.pathI ?? 0), B);
/** Does the way from p along pts pass through the mark's circle (on its level)? */
function pathCrosses(p, pts, B) {
  let a = p;
  for (const q of pts) {
    if (Math.abs(((q[1] ?? a[1]) + a[1]) / 2 - (B.p[1] ?? a[1])) < 2) {
      const ux = q[0] - a[0], uz = q[2] - a[2], L2 = ux * ux + uz * uz;
      const u = L2 > 1e-9 ? Math.max(0, Math.min(1, ((B.p[0] - a[0]) * ux + (B.p[2] - a[2]) * uz) / L2)) : 0;
      if (Math.hypot(a[0] + ux * u - B.p[0], a[2] + uz * u - B.p[2]) < B.r) return true;
    }
    a = q;
  }
  return false;
}

/**
 * The grid cells closed by the team's standing marks (for ai/squad.js route), or null when there
 * are none. Made again when the marks or the grid change.
 */
export function banMask(sq) {
  const L = sq.blockedWays;
  if (!L?.length || !sq.nx) return null;
  const key = `${L.length}:${L[L.length - 1].t}:${sq.nx}:${sq.nz}:${sq.x0}:${sq.z0}:${L[0].t}`;
  if (sq.banKey === key) return sq.banCells;
  const { nx, nz, cs, x0, z0 } = sq;
  const ban = new Uint8Array(nx * nz);
  const t = nowOf(sq);
  let any = false;
  for (const B of L) {
    if (t >= B.until) continue;
    const i0 = Math.max(0, Math.floor((B.p[0] - B.r - x0) / cs)), i1 = Math.min(nx - 1, Math.floor((B.p[0] + B.r - x0) / cs));
    const j0 = Math.max(0, Math.floor((B.p[2] - B.r - z0) / cs)), j1 = Math.min(nz - 1, Math.floor((B.p[2] + B.r - z0) / cs));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = x0 + (i + 0.5) * cs, z = z0 + (j + 0.5) * cs;
        if (Math.hypot(x - B.p[0], z - B.p[2]) < B.r) (ban[j * nx + i] = 1), (any = true);
      }
  }
  sq.banKey = key;
  sq.banCells = any ? ban : null;
  return sq.banCells;
}

/** Each squad step: marks that have run out are dropped, and the grid looked at again (the way may be open now). */
export function stepBlocked(sq) {
  const L = sq.blockedWays;
  if (!L?.length) return;
  const t = nowOf(sq);
  const keep = L.filter((B) => t < B.until);
  if (keep.length === L.length) return;
  sq.blockedWays = keep;
  sq.banKey = null;
  sq.navAge = Infinity;
}
