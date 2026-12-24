import { ramContact, bedContact } from '../../physics/hullContact.js';
import { KEEL_Y, KEEL_DEPTH, railY, halfBreadth, innerHalf, stemX, DECK_Y, BREAKS } from '../../vehicles/ship/frigateLayout.js';
import { pointVelocity } from '../../physics/floating/hullDynamics.js';
import { damageOf, hullRammed, DAMAGE } from '../../vehicles/ship/damage.js';
import { SAIL, sparThroughSails } from '../../vehicles/ship/sails.js';
import { swimAbility } from '../swim.js';
import { MATERIALS } from '../../sim/materials.js';
import { applyMelee, stepKnocked } from '../melee.js';
import { CLIP, CREW_CLIPS } from '../crews/crewClips.js';
import { headToWind } from './sailingMaster.js';
import { rowBoatHull } from '../../sim/buoyancy.js';
import { WRECK, seaSurface, hoistPoint, launchAt, stepBoatAfloat, floatDrowned, drift } from '../../sim/shipWreck.js';
import { crown } from '../../sim/waterWake.js';
import { windHeading } from '../../sim/wind.js';
import { tuned } from '../../rig/rigTuning.js';

/**
 * A captain's tactics beyond the gunnery (src/ai/commanders/battle.js calls these): what to do when she is
 * beaten, ramming, grapnels and boarding, abandoning ship. Pure logic, cheap: a few numbers a ship
 * and the men's places.
 *
 *  - beaten (`chooseWhenBeaten`): a weighted choice between running (her rig still drawing, his no
 *    better, the wind free, the shore near), abandoning her (sinking: the water aboard and coming
 *    in against her pumps) and striking (her men too few, the enemy close);
 *  - running (`fleeCourse`): for the shore if it is within 2 km (shoal water: her sea bed, F.floor),
 *    else before the wind and away from him; all sail set ("cracking on");
 *  - abandoning (`abandonShip`, `stepAbandon`): her colours struck (nobody fires on her), the men
 *    leave her: her boats (the frigate's launch, src/vehicles/ship/frigateLayout.js boats) hoisted out and
 *    in the water alongside after BOATS.launch s, filled to their room (the hurt first, carried),
 *    rowed for the shore or to the enemy to be taken up; the rest jump and swim (src/ai/swim.js
 *    swimAbility: a seaman in his shirt and breeches; his wind runs out treading water, then he
 *    drowns), for a boat with room, the shore, or the enemy, who takes up those who reach her side
 *    (her prisoners). With nobody at the pumps she founders (src/vehicles/ship/damage.js sinking);
 *  - ramming (`wantsToRam`, `stepCollisions`): stronger, or him disabled (his rig shot away, no way
 *    on), her bow nearly on him and way on her: she steers for where he will be. Her stem in his hull
 *    is a collision: an impulse between the two (restitution 0.2) at the point of contact, the
 *    energy of their closing (½ μ v²) into both hulls (his side stove in under the waterline: a
 *    breach of 0.3 m²; her bow a little), the men on both decks knocked down, and the two fouled
 *    (her stem held to his side: a link);
 *  - grapnels (`lash`): alongside within 30 m, ropes from her side to his, fore and aft (links that
 *    pull to a metre at most 150 kN each: they warp the two together and hold them);
 *  - boarding (`board`, `stepBoarding`): lashed or fouled and touching, her boarders (most of her men
 *    standing, cutlasses and a pistol each) cross onto his deck, a few at a time: each runs to her
 *    rail, and goes over it and across the gap (a jump, src/ai/crews/crewClips.js CLIP.boardVault) or,
 *    the gap wider than a jump (TACTICS.board.jump), along a grapnel's line hand over hand
 *    (CLIP.boardRope), and drops onto his deck; his men repel them. Each man goes for the nearest of
 *    the other side: a pistol shot first (once, 2.5–9 m, a third hit: CLIP.pistol), then the
 *    cutlass (SWORD: a cut or a thrust that lands at its moment if he is within its reach, a parry
 *    against what comes at him; CLIP.cut, CLIP.thrust, CLIP.parry, on guard between: CLIP.onGuard),
 *    the blows' reactions and knock-downs src/ai/melee.js's (applyMelee, stepKnocked). A side down
 *    to 15 % of its men (or outnumbered three to one with fewer than six) gives up: the defenders
 *    beaten, she strikes, her men prisoners (kneeling or sitting in rows in her waist, hands behind
 *    them: CLIP.kneel, CLIP.sitBound, two or three of the prize crew over them: CLIP.guard), the
 *    boarders her prize crew; the boarders beaten, they go back (the survivors), the ropes cut.
 *
 * Every link is a spring between a point of each ship (`stepLinks`, forces on ship.extra), on
 * world.shipLinks: [{ A, B, a, b (each ship's frame), rest, k, c, max, kind }].
 */
// its numbers: public/examples/rigs/frigate.rig.json, rig frigate's tuning 'tactics.*' (PLAN3 HH, FEAT-206; live: the Rig workbench's Tuning)
export const TACTICS = tuned('frigate#frigate', {}, { group: 'tactics' });
export const BOATS = { launch: 40, man: 25, room: 3.4, row: 1.3, pickup: 70 };

const G = 9.81;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const hyp = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** A random of the ship's (seeded: tests repeat). */
function rnd(F) {
  let s = (F._ts ??= 987654 + Math.floor((F.pr?.params?.seed ?? 1) * 104729)) >>> 0;
  s = (s + 0x6d2b79f5) >>> 0;
  F._ts = s;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** The men she has standing (not dead, not down for good, not in the water or her boats, not prisoners). */
export function ableMen(F) {
  return (F.crew?.men ?? []).filter((m) => !m.dead && !m.hurt?.lasting && !m.overboard && !m.inBoat && !m.prisoner && !(m.board && m.board.on !== F));
}

/** A point of her frame in the world inside her hull (q filled in: her frame), with a margin. */
export function insideHullOf(F, p, q = [0, 0, 0], m = 0.1) {
  F.ship.toShip(p, q);
  if (q[1] < KEEL_Y - KEEL_DEPTH || q[1] > railY(q[0]) + m) return false;
  return Math.abs(q[2]) <= halfBreadth(q[0], Math.max(KEEL_Y, Math.min(q[1], railY(q[0]) - 0.05))) + m;
}

/** Shoal water within reach: the direction (rad, as her heading) and distance to it, or null. */
export function shoreNear(F, level, reach = TACTICS.shore) {
  if (!F.floor) return null;
  const p = F.ship.toWorld([0, 0, 0]);
  let best = null;
  for (let k = 0; k < 12; k++) {
    const h = (k / 12) * Math.PI * 2;
    for (let r = 200; r <= reach; r += 200) {
      const x = p[0] + Math.cos(h) * r, z = p[2] - Math.sin(h) * r;
      if (F.floor(x, z) > level - 6) {
        if (!best || r < best.d) best = { heading: h, d: r, at: [x, z] };
        break;
      }
    }
  }
  return best;
}

/**
 * Beaten: run, abandon her or strike? Weighted by her state (hull, water and its rise, rig, men), his
 * (his rig: can he chase), the wind and the shore. Returns { choice, w: { flee, abandon, strike } }.
 */
export function chooseWhenBeaten(sim, F, G0) {
  const D = damageOf(F), DG = damageOf(G0);
  const level = F.level ?? F.ship.level;
  const able = ableMen(F).length / Math.max(1, F.crew?.men.length ?? 1);
  // sinking: the water aboard against what founders her, and coming in faster than the pumps
  const sinking = Math.min(2, D.water / DAMAGE.founder + ((D.inflow ?? 0) > DAMAGE.pump * 1.5 ? 0.4 : 0) + (D.sunk ? 1 : 0) + (1 - D.hull) * 0.3);
  const shore = shoreNear(F, level);
  const p = F.ship.toWorld([0, 0, 0]), e = G0.ship.toWorld([0, 0, 0]);
  const d = hyp(p, e);
  // (her rig against his: can she outrun him)
  const rigEdge = D.rig - DG.rig;
  const w = {
    abandon: sinking > 0.55 ? 1.6 * sinking : 0,
    flee: D.sunk ? 0 : Math.max(0, D.rig - 0.25) * (1.2 + rigEdge) * (1 - Math.min(1, sinking)) + (shore ? 0.35 : 0) + (d > 250 ? 0.2 : 0),
    strike: 0.45 + (able < 0.6 ? 0.35 : 0) + (d < 200 ? 0.3 : 0),
  };
  const choice = Object.entries(w).sort((a, b) => b[1] - a[1])[0][0];
  return { choice, w, shore };
}

/**
 * Running for a shore, in under it already (within TACTICS.standOff): her course kept at least 70°
 * off the way to it (along the coast, the side nearer the course she would run), not onto the rocks.
 */
function offShore(h, shore) {
  if (!shore || shore.d > TACTICS.standOff) return h;
  const e = wrap(h - shore.heading);
  const min = (70 * Math.PI) / 180;
  return Math.abs(e) >= min ? h : wrap(shore.heading + (e >= 0 ? 1 : -1) * min);
}

/**
 * Her course h (rad, as heading) kept off shoal water: the bed looked at ahead along it (out to
 * `look` m); shoal (within 6 m of the sea), the nearest course either side of it (in 20° steps) with
 * the water clear ahead. Her lookout in the bows and the lead going: a ship running does not run up
 * onto an islet a shore sweep missed.
 */
export function steerClear(F, h, level, look = 320) {
  const bed = F.bedAt ?? F.floor;
  if (!bed) return h;
  const p = F.ship.toWorld([0, 0, 0]);
  const clear = (a) => {
    for (let r = 40; r <= look; r += 40) if (bed(p[0] + Math.cos(a) * r, p[2] - Math.sin(a) * r) > level - 6) return false;
    return true;
  };
  if (clear(h)) return h;
  for (let k = 1; k <= 8; k++) {
    const d = (k * 20 * Math.PI) / 180;
    if (clear(wrap(h + d))) return wrap(h + d);
    if (clear(wrap(h - d))) return wrap(h - d);
  }
  return h;
}

/** Her course running from him: for the shore near, else before the wind and away from him (rad, as heading). */
export function fleeCourse(sim, F, G0) {
  const level = F.level ?? F.ship.level;
  const shore = shoreNear(F, level);
  if (shore) return steerClear(F, offShore(shore.heading, shore), level);
  const p = F.ship.toWorld([0, 0, 0]), e = G0.ship.toWorld([0, 0, 0]);
  // (away from him; her heading's convention: atan2(−dz, dx))
  const awayH = Math.atan2(-(p[2] - e[2]), p[0] - e[0]);
  const down = wrap(headToWind(sim.weather?.windDir ?? 0) + Math.PI);
  // (between the two, nearer the wind's way: her best point of sailing, broad off)
  return steerClear(F, wrap(down + 0.5 * wrap(awayH - down)), level);
}

// ------------------------------------------------------------------ links between ships

/** A link (a rope, her stem held in his side): forces on both each step. */
export function link(w, A, B, a, b, o = {}) {
  const L = { A, B, a, b, rest: o.rest ?? 1, k: o.k ?? 2e5, c: o.c ?? 4e5, max: o.max ?? 1.5e5, kind: o.kind ?? 'grapnel' };
  (w.shipLinks ??= []).push(L);
  return L;
}
export const linksOf = (w, F) => (w.shipLinks ?? []).filter((L) => L.A === F || L.B === F);
export function cut(w, F, G0) {
  w.shipLinks = (w.shipLinks ?? []).filter((L) => !((L.A === F && L.B === G0) || (L.A === G0 && L.B === F)));
  // (cleared away: her stem worked out of his side; a minute before they can foul again)
  F.clearOf = { G: G0, until: (w.time ?? 0) + 60 };
  G0.clearOf = { G: F, until: (w.time ?? 0) + 60 };
}

/** The links' pull this step (ship.extra on each: a force at a point of her frame). Called once a world step. */
export function stepLinks(w) {
  for (const L of w.shipLinks ?? []) {
    const sA = L.A.ship, sB = L.B.ship;
    const pa = sA.toWorld(L.a), pb = sB.toWorld(L.b);
    const d = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
    const len = Math.hypot(d[0], d[1], d[2]);
    L.len = len;
    if (len < 1e-6) continue;
    const u = d.map((x) => x / len);
    const va = pointVelocity(sA.H, sA.body, L.a), vb = pointVelocity(sB.H, sB.body, L.b);
    const vrel = (vb[0] - va[0]) * u[0] + (vb[1] - va[1]) * u[1] + (vb[2] - va[2]) * u[2];
    // (a rope only pulls; her stem in his side holds both ways)
    let f = L.k * (len - L.rest) + L.c * vrel;
    if (L.kind === 'grapnel') f = Math.max(0, f);
    f = Math.max(-L.max, Math.min(L.max, f));
    // (fouled and grinding hard: her jib boom works on in his sails, once a second, src/vehicles/ship/sails.js)
    if (L.kind === 'fouled' && Math.abs(f) > 0.5 * L.max && (w.time ?? 0) >= (L.tearT ?? -Infinity)) {
      L.tearT = (w.time ?? 0) + 1;
      sparThroughSails(sA, sB, Math.abs(f));
    }
    // (level: the ropes and the stem do not lift or sink the hulls)
    const Fv = [u[0] * f, 0, u[2] * f];
    (sA.extra ??= []).push({ at: L.a, F: Fv });
    (sB.extra ??= []).push({ at: L.b, F: [-Fv[0], 0, -Fv[2]] });
  }
}

/** Grapnels over: alongside, two ropes from her side to his, fore and aft (her heading's way and his matched). */
export function lash(sim, F, G0) {
  const w = sim.world;
  const sF = F.ship, sG = G0.ship;
  const qG = sF.toShip(sG.toWorld([0, 0, 0]));
  const sideF = qG[2] >= 0 ? 1 : -1;
  const qF = sG.toShip(sF.toWorld([0, 0, 0]));
  const sideG = qF[2] >= 0 ? 1 : -1;
  // (heading the same way: her bow to his bow; opposite: her bow to his stern)
  const same = Math.cos(sF.body.yaw - sG.body.yaw) >= 0 ? 1 : -1;
  for (const x of [13, -13]) link(w, F, G0, [x, 4.5, sideF * 5.6], [same * x, 4.5, sideG * 5.6], { rest: 0.8, kind: 'grapnel' });
  F.lashedTo = G0;
  G0.lashedTo = F;
  w.events?.push({ type: 'seaBattle', time: w.time ?? 0, name: 'grapnels over: the ships lashed together' });
}

// ------------------------------------------------------------------ ramming

/** Should she ram him now: stronger (or him disabled), her bow nearly on him, way on her, in reach. */
export function wantsToRam(F, G0, d) {
  const D = damageOf(F), DG = damageOf(G0);
  if (D.hull < 0.45 || F.lashedTo || d > TACTICS.ram.range) return false;
  const s = F.ship;
  const q = s.toShip(G0.ship.toWorld([0, 0, 0]));
  const off = Math.abs(Math.atan2(q[2], q[0]));
  if (q[0] < 0 || off > TACTICS.ram.bow) return false;
  if ((s.state.speed ?? 0) < TACTICS.ram.speed) return false;
  const mine = D.hull + D.rig + ableMen(F).length / 50;
  const his = DG.hull + DG.rig + ableMen(G0).length / 50;
  const disabled = DG.rig < 0.35 || (G0.ship.state.speed ?? 0) < 1.0;
  return disabled || mine > TACTICS.ram.strength * his;
}

/**
 * Where she meets him (world [x, z], and the time t s): the point of his track (his velocity held)
 * she reaches at the same moment at her speed (at least `vMin`: a ship working up to her speed, or
 * lying slow in a fight, does not aim short of him); `off` a point in his frame (his beam for
 * boarding). No meeting soon (he as fast as she is, or faster, and drawing across or away: the meeting
 * further off than `slow` times her time to cover the range now): straight for him (a pursuit: the
 * range closes fastest that way, where the lead would only run her alongside his track).
 */
export function intercept(F, G0, { off = [0, 0, 0], vMin = 3, tMax = 120, slow = 1.6 } = {}) {
  const s = F.ship, g = G0.ship.body;
  const p = s.toWorld([0, 0, 0]), e = G0.ship.toWorld(off);
  const v = Math.max(vMin, s.state.speed ?? 0);
  const rx = e[0] - p[0], rz = e[2] - p[2];
  const gx = g.vx ?? 0, gz = g.vz ?? 0;
  // |r + vg t| = v t: (vg² - v²) t² + 2 (r·vg) t + r² = 0
  const a = gx * gx + gz * gz - v * v, b = 2 * (rx * gx + rz * gz), c = rx * rx + rz * rz;
  let t = null;
  if (Math.abs(a) < 1e-6) t = b < 0 ? -c / b : null;
  else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const r1 = (-b - Math.sqrt(disc)) / (2 * a), r2 = (-b + Math.sqrt(disc)) / (2 * a);
      t = [r1, r2].filter((x) => x > 0).sort((x, y) => x - y)[0] ?? null;
    }
  }
  const t0 = Math.sqrt(c) / v;
  if (t == null || t > slow * t0) return { at: [e[0], e[2]], t: t0, pursuit: true };
  t = Math.min(tMax, t);
  return { at: [e[0] + gx * t, e[2] + gz * t], t, pursuit: false };
}

/** Where to steer to ram him: where he will be when she gets there (rad, as heading). */
export function ramCourse(F, G0) {
  const p = F.ship.toWorld([0, 0, 0]);
  const { at } = intercept(F, G0, { vMin: 2.5, tMax: 90 });
  return Math.atan2(-(at[1] - p[2]), at[0] - p[0]);
}

/**
 * Collisions between ships' hulls (her stem, at the waterline and a metre over it, in his hull):
 * the impulse, the damage, the men knocked down, fouled. Once a world step.
 */
const RAM_STEM = [0.3, 1.5]; // (her stem's two points tried, at the waterline and a metre over it: y in her frame)
export function stepCollisions(sim) {
  const w = sim.world;
  const L = w.frigates ?? [];
  for (const A of L)
    for (const B of L) {
      if (A === B || A.wreck || B.wreck) continue;
      const a = A.ship.body, b = B.ship.body;
      if (Math.hypot(a.X - b.X, a.Z - b.Z) > 60) continue;
      if ((w.shipLinks ?? []).some((k) => k.kind === 'fouled' && ((k.A === A && k.B === B) || (k.A === B && k.B === A)))) continue;
      if ((A.clearOf?.G === B && A.clearOf.until > (w.time ?? 0)) || (B.clearOf?.G === A && B.clearOf.until > (w.time ?? 0))) continue;
      let hit = null;
      for (const y of RAM_STEM) {
        const stem = [stemX(y) - 0.2, y, 0];
        const p = A.ship.toWorld(stem);
        const q = [0, 0, 0];
        if (!insideHullOf(B, p, q, 0)) continue;
        hit = { stem, p, q };
        break;
      }
      if (!hit) continue;
      if (hit.stem[1] > RAM_STEM[0]) {
        // (her stem is raked: its head over the waterline reaches his side a step or two before her forefoot, which
        // her way drives in after it; the blow is hers at the waterline, where his side is stove in under it, not
        // only where the head first touched: else which of the two the step happened to find first decided it)
        const y = RAM_STEM[0], stem = [stemX(y) - 0.2, y, 0];
        const p = A.ship.toWorld(stem);
        const q = [0, 0, 0];
        if (insideHullOf(B, p, q, Math.abs(stemX(hit.stem[1]) - stemX(y)) + 0.2)) hit = { stem, p, q };
      }
      collide(sim, A, B, hit.stem, hit.p, hit.q);
    }
}

function collide(sim, A, B, stemA, p, qB) {
  const w = sim.world;
  const sA = A.ship, sB = B.ship;
  // his side's outward normal there (his frame z), in the world: her bow goes in against it
  const side = qB[2] >= 0 ? 1 : -1;
  const nB = sB.toWorld([qB[0], qB[1], qB[2] + side]).map((x, k) => x - p[k]);
  const nl = Math.hypot(nB[0], nB[2]) || 1;
  const u = [-nB[0] / nl, 0, -nB[2] / nl]; // into him
  const va = pointVelocity(sA.H, sA.body, stemA), vb = pointVelocity(sB.H, sB.body, qB);
  const vrel = (va[0] - vb[0]) * u[0] + (va[2] - vb[2]) * u[2];
  // (the engine's law of a ram, physics/hullContact.js: the impulse by their masses that way, the blow's energy, the breach)
  const R = ramContact({ mA: sA.H.mass.surge, mB: sB.H.mass.sway, vrel, e: TACTICS.restitution, qB });
  if (!R) return;
  const { J, E } = R;
  sA.impulse(p, [-u[0] * J, 0, -u[2] * J]);
  sB.impulse(p, [u[0] * J, 0, u[2] * J]);
  // his side stove in (a breach under the waterline), her bow and stem started
  hullRammed(sim, B, qB, R.EB, R.holeB);
  hullRammed(sim, A, stemA, R.EA, R.holeA);
  // her bowsprit and jib boom through his sails: the ram's impulse over its blow (src/vehicles/ship/sails.js, FEAT-201)
  const torn = sparThroughSails(sA, sB, J / SAIL.ramT);
  if (torn) w.events?.push({ type: 'seaBattle', time: w.time ?? 0, pos: p.slice(), name: `her jib boom through his canvas (${torn} threads)` });
  // the men thrown off their feet on both decks
  for (const F of [A, B])
    for (const m of F.crew?.men ?? []) {
      if (m.dead || m.aloft || m.hurt || m.overboard || m.inBoat) continue;
      if (rnd(F) < Math.min(0.9, vrel / 2.5)) {
        // (thrown along her deck the way she was going: forward in hers, his way across in his)
        const v = Math.min(3, vrel * 0.8);
        m.hurt = { t: 0, by: 'ram', push: F === A ? [v, 0.3, 0] : [0, 0.3, (qB[2] >= 0 ? -1 : 1) * v] };
      }
    }
  // fouled: her stem held in his side
  link(w, A, B, stemA, qB.slice(), { rest: 0, k: 6e5, c: 8e5, max: 6e5, kind: 'fouled' });
  A.lashedTo = B;
  B.lashedTo = A;
  A.rammed = { t: w.time ?? 0, v: vrel, E };
  B.rammedBy = { t: w.time ?? 0, v: vrel, E };
  w.events?.push({ type: 'seaBattle', time: w.time ?? 0, pos: p.slice(), name: `rammed at ${vrel.toFixed(1)} m/s (${(E / 1e6).toFixed(1)} MJ): the ships fouled` });
}

// ------------------------------------------------------------------ boarding

const deckY = (x) => (x < BREAKS.quarterdeck || x > BREAKS.forecastle ? DECK_Y.quarterdeck : DECK_Y.upper);

/**
 * The cutlass (the boarders' and the defenders'): a cut (from the shoulder, down and across) and a
 * thrust (a lunge: further, quicker, harder to see coming), each landing at `hit` s into its clip if
 * the other is within its reach then (m), unless he parries; a parry (the blade up across his head)
 * for `dur` s. The damage in health (a man has 100), the daze (stun, s), the chance it puts him down.
 */
export const SWORD = {
  cut: { clip: CLIP.cut, dur: 0.75, hit: 0.36, reach: [0.6, 1.7], dmg: 32, stun: 0.5, down: 0.18 },
  thrust: { clip: CLIP.thrust, dur: 0.65, hit: 0.33, reach: [0.8, 1.9], dmg: 38, stun: 0.4, down: 0.1 },
  parry: { clip: CLIP.parry, dur: 0.55 },
};

/** Her boarders over his side: the fight on his deck (w.boardings). */
export function board(sim, F, G0) {
  const w = sim.world;
  if ((w.boardings ?? []).some((b) => b.def === G0 || b.att === F)) return null;
  const att = ableMen(F);
  const n = Math.max(1, Math.round(att.length * TACTICS.board.share));
  const party = att.slice(0, n);
  const defs = ableMen(G0);
  // their places on his deck (his frame): the boarders come over his side nearest her
  const qF = G0.ship.toShip(F.ship.toWorld([0, 0, 0]));
  const side = qF[2] >= 0 ? 1 : -1;
  // (her side towards him)
  const sideF = F.ship.toShip(G0.ship.toWorld([0, 0, 0]))[2] >= 0 ? 1 : -1;
  F.crew.order('cancel');
  G0.crew.order('cancel');
  const task = { kind: 'boarding', done: false, men: [] };
  const fighters = [];
  party.forEach((m, k) => {
    // (over her rail abreast of where he stands, onto his deck across from it, in from his rail)
    const f = { m, side: 'att', home: F, p: [0, 0, 0], pistol: true, alive: true };
    f.cross = crossing(F, G0, m, side, sideF, k);
    f.p = f.cross.from.slice();
    m.board = { on: G0, f };
    m.task = task;
    m.plan = [];
    m.cur = null;
    fighters.push(f);
  });
  for (const m of defs) {
    m.task = task;
    m.plan = [];
    m.cur = null;
    const f = { m, side: 'def', home: G0, p: [m.p[0], deckY(m.p[0]), Math.max(-4.5, Math.min(4.5, m.p[2]))], pistol: rnd(G0) < 0.5, alive: true };
    m.board = { on: G0, f };
    fighters.push(f);
  }
  const B = { att: F, def: G0, fighters, t: 0, n0: { att: party.length, def: defs.length }, state: 'fighting', log: [] };
  (w.boardings ??= []).push(B);
  w.events?.push({ type: 'seaBattle', time: w.time ?? 0, name: `boarders away: ${party.length} men over the side, ${defs.length} to repel them` });
  return B;
}

/**
 * A boarder's way over (in the defender's frame, as the fight is): from where he stands on her deck
 * to her rail nearest the other ship (a run), then over it and across the gap to his rail (a jump,
 * or along the grapnel's line when the gap is wider than a jump) and down onto his deck at `land`.
 * They go a few at a time (TACTICS.board.wave s apart).
 */
function crossing(F, G0, m, side, sideF, k) {
  const W = (q) => G0.ship.toShip(F.ship.toWorld(q));
  // (his place on her deck; her rail abreast of it on her side towards him)
  const xs = Math.max(-14, Math.min(14, m.p[0]));
  const from = W([m.p[0], m.p[1], m.p[2]]);
  const ry = railY(xs);
  const railF = W([xs, ry, sideF * (innerHalf(xs, ry - 0.2) + 0.1)]);
  // (his rail across from it, where he lands: in from it on his deck)
  const xl = Math.max(-14, Math.min(14, railF[0] + ((k * 0.618) % 1 - 0.5) * 1.5));
  const land = [xl, deckY(xl), side * Math.min(4.6, innerHalf(xl, deckY(xl)) - 0.6)];
  const ryG = railY(xl);
  const railG = [xl, ryG, side * (innerHalf(xl, ryG - 0.2) + 0.1)];
  const gap = Math.hypot(railG[0] - railF[0], railG[1] - railF[1], railG[2] - railF[2]);
  const how = gap > TACTICS.board.jump ? 'rope' : 'vault';
  const run = Math.hypot(railF[0] - from[0], railF[2] - from[2]);
  return { from, railF, railG, land, how, gap, t: -k * TACTICS.board.wave * (0.6 + 0.8 * ((k * 0.618) % 1)), tRun: run / TACTICS.board.speed, tOver: how === 'rope' ? gap / TACTICS.board.rope + 0.6 : 1.6, u: 0, phase: 'wait' };
}

/** A boarder on his way over: his place along it (f.p, the defender's frame) and its phase. True while he is still crossing. */
function stepCrossing(f, dt) {
  const C = f.cross;
  if (!C) return false;
  C.t += dt;
  const lerp = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
  if (C.t < 0) {
    C.phase = 'wait';
    f.p = C.from.slice();
    return true;
  }
  if (C.t < C.tRun) {
    C.phase = 'run';
    C.u = C.t / Math.max(0.01, C.tRun);
    f.p = lerp(C.from, [C.railF[0], C.from[1], C.railF[2]], C.u);
    return true;
  }
  const t = C.t - C.tRun;
  if (t < C.tOver) {
    C.phase = C.how;
    const u = (C.u = t / C.tOver);
    if (C.how === 'vault') {
      // up onto her rail, the arc across, down onto his deck
      const lift = 0.5;
      if (u < 0.25) f.p = lerp([C.railF[0], C.from[1], C.railF[2]], C.railF, u / 0.25);
      else if (u < 0.75) {
        const v = (u - 0.25) / 0.5;
        f.p = lerp(C.railF, C.railG, v);
        f.p[1] += lift * Math.sin(Math.PI * v);
      } else f.p = lerp(C.railG, C.land, (u - 0.75) / 0.25);
    } else {
      // along the line (it sags between the rails: he hangs from it, his hands on it), then down
      const end = (C.tOver - 0.6) / C.tOver;
      if (u < end) {
        const v = u / end;
        f.p = lerp(C.railF, C.railG, v);
        f.p[1] -= 1.6 + 0.4 * Math.sin(Math.PI * v);
      } else f.p = lerp([C.railG[0], C.railG[1] - 1.3, C.railG[2]], C.land, (u - end) / (1 - end));
    }
    return true;
  }
  f.p = C.land.slice();
  f.cross = null;
  return false;
}

/** A cutlass stroke or a parry started (his clip and when it lands): as src/ai/melee.js startMelee does for its moves. */
function startSword(m, kind, now) {
  const S = SWORD[kind];
  m.anim = S.clip;
  m.animT = now;
  m.animDur = S.dur;
  m.animUntil = now + S.dur;
  if (kind === 'parry') {
    m.guardKind = 'parry';
    m.guardUntil = now + S.dur;
    m.meleeAt = null;
  } else {
    m.meleeKind = kind;
    m.meleeAt = now + S.hit;
  }
}

/** A cutlass stroke landing on def (d m off): parried, out of reach, or a wound (health, the daze, perhaps down). */
function resolveSword(def, kind, d, now, rand) {
  const S = SWORD[kind];
  const out = { hit: false, kind, dmg: 0, stun: 0, zone: 'torso', down: false, react: null, why: '' };
  if (d < S.reach[0] - 0.2 || d > S.reach[1]) return (out.why = 'out of reach'), out;
  if ((def.knockedUntil ?? -Infinity) > now || def.dead) return (out.why = 'he is down'), out;
  if ((def.guardUntil ?? -Infinity) > now && def.guardKind === 'parry') {
    // (parried: the blades ring, he is driven back a little)
    out.parried = true;
    return out;
  }
  out.hit = true;
  out.dmg = S.dmg * (0.75 + 0.5 * rand());
  out.stun = S.stun;
  out.down = rand() < S.down;
  out.react = out.down ? 'knockDown' : 'hitBody';
  if (out.down) out.stun = Math.max(out.stun, 2);
  return out;
}

/** The fight on his deck: each man at the nearest of the other side (a pistol shot, then the cutlass). */
export function stepBoarding(sim, B, dt) {
  const w = sim.world;
  B.t += dt;
  const now = B.t;
  const G0 = B.def;
  const rand = () => rnd(G0);
  // (the boarders on their way over: not in the fight till they are on his deck)
  for (const f of B.fighters) if (f.cross && f.alive) stepCrossing(f, dt);
  const live = B.fighters.filter((f) => f.alive && !f.cross && !f.m.dead && !f.m.hurt?.lasting);
  for (const f of B.fighters) if (f.alive && (f.m.dead || f.m.hurt?.lasting || (f.m.health ?? 100) <= 0)) die(f);
  const att = live.filter((f) => f.side === 'att'), def = live.filter((f) => f.side === 'def');
  B.crossing = B.fighters.filter((f) => f.cross && f.alive).length;
  for (const f of live) {
    const m = f.m;
    const foes = f.side === 'att' ? def : att;
    if (!foes.length) continue;
    // (his place in the fight is in the defender's frame: f.p; m.p for the drawing below)
    if (stepKnocked(fp(f), now)) continue;
    let foe = null, bd = Infinity;
    for (const o of foes) {
      const d = Math.hypot(o.p[0] - f.p[0], o.p[2] - f.p[2]);
      if (d < bd) (bd = d), (foe = o);
    }
    const P = fp(f);
    P.yaw = Math.atan2(foe.p[0] - f.p[0], foe.p[2] - f.p[2]);
    // a stroke landing now
    if (P.meleeAt != null && now >= P.meleeAt) {
      const kind = P.meleeKind;
      P.meleeAt = null;
      const res = resolveSword(fp(foe), kind, bd, now, rand);
      if (res.parried) {
        B.parries = (B.parries ?? 0) + 1;
        foe.p[0] += (foe.p[0] - f.p[0]) * 0.15;
        foe.p[2] = Math.max(-5, Math.min(5, foe.p[2] + (foe.p[2] - f.p[2]) * 0.15));
        continue;
      }
      if (res.hit) B.cuts = (B.cuts ?? 0) + 1;
      applyMelee(fp(foe), res, now, P);
      continue;
    }
    if ((P.animUntil ?? 0) > now) continue;
    // his pistol, once, at a few paces
    const [p0, p1] = TACTICS.board.pistol;
    if (f.pistol && bd > p0 && bd < p1) {
      f.pistol = false;
      if (rand() < TACTICS.board.pistolHit) {
        const F2 = fp(foe);
        F2.health = (F2.health ?? 100) - TACTICS.board.pistolDmg;
        if (F2.health <= 0) F2.dead = true;
      }
      B.shots = (B.shots ?? 0) + 1;
      P.anim = CLIP.pistol;
      P.animT = now;
      P.animDur = CREW_CLIPS[CLIP.pistol].length;
      P.animUntil = now + P.animDur;
      continue;
    }
    // closing: towards him across the deck
    if (bd > SWORD.thrust.reach[1] - 0.15) {
      // (his men hold their ground, cutlasses ready, while most of the boarders are still coming over)
      if (f.side === 'def' && B.crossing > att.length) continue;
      const sp = TACTICS.board.speed * dt;
      const k = Math.min(1, sp / bd);
      f.p[0] += (foe.p[0] - f.p[0]) * k;
      f.p[2] += (foe.p[2] - f.p[2]) * k;
      f.p[2] = Math.max(-5, Math.min(5, f.p[2]));
      f.p[1] = deckY(f.p[0]);
      P.anim = 'run';
      continue;
    }
    // a parry against his stroke coming (now and then: he sees it in time)
    const F2 = fp(foe);
    if (F2.meleeAt != null && F2.meleeAt - now < 0.3 && !((P.guardUntil ?? -Infinity) > now) && rand() < 0.4) {
      startSword(P, 'parry', now);
      continue;
    }
    // (him down: a stroke at him where he lies, now and then)
    if ((F2.knockedUntil ?? -Infinity) > now) {
      if (rand() < 0.3 && bd <= SWORD.cut.reach[1]) startSword(P, 'cut', now);
      continue;
    }
    // a cut or a thrust, whichever reaches (the thrust further: now and then from a pace off)
    const canThrust = bd >= SWORD.thrust.reach[0] && bd <= SWORD.thrust.reach[1];
    const canCut = bd >= SWORD.cut.reach[0] && bd <= SWORD.cut.reach[1];
    if (canThrust && (!canCut || rand() < 0.35)) startSword(P, 'thrust', now);
    else if (canCut) startSword(P, 'cut', now);
    else if (bd < SWORD.cut.reach[0]) {
      // (too close: a step back)
      const k = (0.6 * dt) / Math.max(0.1, bd);
      f.p[0] -= (foe.p[0] - f.p[0]) * k;
      f.p[2] = Math.max(-5, Math.min(5, f.p[2] - (foe.p[2] - f.p[2]) * k));
    }
  }
  // given up?
  const give = TACTICS.board.give;
  if (B.state === 'fighting') {
    if (def.length <= Math.max(1, B.n0.def * give) || (att.length >= 3 * def.length && def.length < 6)) return (B.state = 'taken'), B;
    if (!B.crossing && (att.length <= Math.max(1, B.n0.att * give) || (def.length >= 3 * att.length && att.length < 6))) return (B.state = 'repelled'), B;
  }
  return B;
}

/** A fighter's melee state (on the man: m.health and the rest, as ai/melee.js keeps them), his place p (the defender's frame). */
function fp(f) {
  const m = f.m;
  // (melee.js reads p; the fight is in the defender's frame: f.p)
  if (!f._view) {
    f._view = new Proxy(m, {
      get: (o, k) => (k === 'p' ? f.p : o[k]),
      set: (o, k, v) => {
        if (k === 'p') f.p = v;
        else o[k] = v;
        return true;
      },
    });
  }
  return f._view;
}

function die(f) {
  f.alive = false;
  const m = f.m;
  if ((m.health ?? 100) <= 0) m.dead = true;
  m.hurt = { t: 0, by: 'boarding', lasting: true };
}

/**
 * The boarding's men where they fight (their own crew's frame) and their poses: after the crews'
 * steps. A man down lies as his body fell (src/vehicles/core/deckRagdoll.js: m.body); the prisoners of a
 * prize taken kneel or sit in rows in her waist, two or three of the prize crew standing over them.
 */
export function placeFighters(B) {
  const taken = B.state === 'taken';
  if (taken && !B.pen) {
    const guards = B.fighters.filter((f) => f.side === 'att' && f.alive && !f.m.dead && !f.m.hurt?.lasting).slice(0, 3);
    const prisoners = B.fighters.filter((f) => f.side === 'def' && f.alive && !f.m.dead && !f.m.hurt?.lasting);
    penPrisoners(B, prisoners, guards);
  }
  for (const f of B.fighters) {
    const m = f.m;
    const home = f.home;
    const turn = home === B.def ? 0 : B.def.ship.body.yaw - home.ship.body.yaw;
    if (f.pen && f.alive && !m.dead && !m.hurt?.lasting) f.p = f.pen.at.slice();
    const w = B.def.ship.toWorld(f.p);
    m.p = home === B.def ? f.p.slice() : home.ship.toShip(w);
    const yawW = (m.yaw ?? 0) + turn;
    if (!f.alive || m.dead || m.hurt?.lasting) {
      // (fallen: as his body lies, src/vehicles/core/deckRagdoll.js; till it is made, the wounded pose)
      m.pose = m.body ? { kind: 'body', clip: 'idle', yaw: yawW, standIn: { down: true } } : { kind: 'down', clip: 'woundedDown', u: 1, yaw: yawW, standIn: { down: true } };
      continue;
    }
    if (f.pen) {
      // a prisoner or his guard: in his place in the waist
      const C = CREW_CLIPS[f.pen.clip];
      const u = ((B.t + f.pen.ph) / (C?.length ?? 4)) % 1;
      const guard = f.pen.clip === CLIP.guard;
      m.yaw = f.pen.yaw;
      m.pose = { kind: guard ? 'fight' : 'prisoner', clip: f.pen.clip, yaw: f.pen.yaw + turn, u, props: guard ? [{ kind: 'cutlass', hand: 'R' }] : [], standIn: guard ? { speed: 0 } : { sit: f.pen.clip === CLIP.sitBound ? 1 : 0.55, kneel: f.pen.clip === CLIP.kneel } };
      continue;
    }
    // crossing: running to her rail, over it, along the line
    const C = f.cross;
    if (C) {
      const clip = C.phase === 'vault' ? CLIP.boardVault : C.phase === 'rope' ? CLIP.boardRope : C.phase === 'run' ? 'run' : CLIP.onGuard;
      const yC = Math.atan2(C.railG[0] - C.railF[0], C.railG[2] - C.railF[2]) + turn;
      const u = C.phase === 'rope' ? (C.t * 0.9) % 1 : C.phase === 'vault' ? C.u : C.phase === 'wait' ? ((B.t + (m.id ?? 0) * 0.37) / 1.6) % 1 : 0;
      m.pose = { kind: 'fight', clip, yaw: C.phase === 'wait' ? yawW : yC, u, props: [{ kind: 'cutlass', hand: 'R' }], standIn: C.phase === 'rope' ? { climb: true } : { speed: C.phase === 'run' ? 3 : 0, lean: C.phase === 'vault' ? 0.4 : 0 } };
      continue;
    }
    const busy = m.anim && (m.animUntil ?? 0) > B.t;
    const clip = m.knockedUntil != null ? 'downed' : busy ? m.anim : CLIP.onGuard;
    const C2 = CREW_CLIPS[clip];
    // (a clip of the crew's: held at its phase, its start the logic's)
    const u = C2 ? (busy ? Math.max(0, Math.min(1, (B.t - (m.animT ?? B.t)) / Math.max(0.05, m.animDur ?? C2.length))) : ((B.t + (m.id ?? 0) * 0.37) / C2.length) % 1) : 0;
    const props = clip === CLIP.pistol ? [{ kind: 'pistol', hand: 'R' }] : [{ kind: 'cutlass', hand: 'R' }];
    m.pose = { kind: 'fight', clip, yaw: yawW, u, props, standIn: { speed: clip === 'run' ? 2 : 0, lean: clip === CLIP.cut || clip === CLIP.thrust ? 0.3 : 0.1 } };
  }
}

/** A prize's prisoners in rows in her waist (kneeling, sitting: by turns), facing aft; her guards before and beside them. */
function penPrisoners(B, prisoners, guards) {
  B.pen = true;
  const per = 6;
  prisoners.forEach((f, k) => {
    const row = Math.floor(k / per), col = k % per;
    const x = 4.5 - row * 1.3;
    const z = (col - (per - 1) / 2) * 0.95;
    // (facing aft: -x; his yaw as the crew's, atan2(dx, dz))
    f.pen = { at: [x, deckY(x), z], yaw: -Math.PI / 2, clip: k % 3 === 2 ? CLIP.sitBound : CLIP.kneel, ph: k * 0.7 };
  });
  const rows = Math.max(1, Math.ceil(prisoners.length / per));
  const mid = 4.5 - (rows - 1) * 0.65;
  const spots = [[4.5 - rows * 1.3 - 1.2, 0], [6.2, 3.6], [6.2, -3.6]];
  guards.forEach((f, k) => {
    const [x, z] = spots[k % spots.length];
    f.pen = { at: [x, deckY(x), z], yaw: Math.atan2(mid - x, -z), clip: CLIP.guard, ph: k };
  });
}

/** Over: the prize taken (her colours struck, her men prisoners, the boarders her prize crew), or the boarders back aboard theirs. */
export function endBoarding(sim, B) {
  const w = sim.world;
  w.boardings = (w.boardings ?? []).filter((b) => b !== B);
  if (B.state === 'taken') {
    const G0 = B.def;
    G0.struck = true;
    G0.prize = { by: B.att, t: w.time ?? 0, crew: B.fighters.filter((f) => f.side === 'att' && f.alive).map((f) => f.m) };
    for (const f of B.fighters) {
      if (f.side === 'def' && f.alive) f.m.prisoner = true;
      if (f.side === 'att' && f.alive) f.m.prize = G0;
    }
    w.events?.push({ type: 'seaBattle', time: w.time ?? 0, name: `the prize is taken: ${G0.prize.crew.length} of her boarders her prize crew` });
  } else {
    for (const f of B.fighters) {
      if (f.side === 'att') f.m.board = null;
      f.m.task = null;
    }
    cut(w, B.att, B.def);
    B.att.lashedTo = B.def.lashedTo = null;
    w.events?.push({ type: 'seaBattle', time: w.time ?? 0, name: 'the boarders repelled: back to their ship, the ropes cut' });
  }
  for (const f of B.fighters) if (f.side === 'def' || B.state !== 'taken') f.m.board = f.side === 'def' ? null : f.m.board;
}

// ------------------------------------------------------------------ abandoning ship

/** A seated figure's feet under his seat's top (m: sim/boatCrew.js SIT_DROP). */
const SEAT_DROP = 0.24;
/** The boats' stroke: s a stroke, the drive's share of it (sim/boats.js OARS.drive). */
export const BOAT_STROKE = { period: 2.4, drive: 0.42 };
/** The stroke's phase now (0 the catch; the oars and the rowers in step: render/frigateSail.js). */
export function rowPhase(Bt) {
  return ((Bt.rowT ?? 0) / BOAT_STROKE.period) % 1;
}

/**
 * Where her men sit in a boat (its frame: x forward from amidships, z to port, y up from its
 * waterline): its thwarts as the launch is built (render/frigateHull.js: five, 1.2 m apart from a
 * metre in from the transom, 0.25 m under the sheer), a rower at each end of each (an oar each,
 * facing aft), one between them; three in the stern sheets, two in the bows; then on the bottom
 * boards between the thwarts. seat: the seat's top; floor: the bottom boards (y).
 */
export function boatPlaces(Bt) {
  if (Bt._places) return Bt._places;
  const H = rowBoatHull({ length: Bt.length, beam: Bt.beam, depth: Bt.depth ?? 0.8, transom: 0.7 });
  // (its keel 0.3 m under the waterline: the launch's draft, render/frigateDamage.js launchModel)
  const keelY = -0.3;
  const floor = keelY + 0.12;
  const out = [];
  const thwarts = [];
  for (let k = 0; k < 5; k++) {
    const x = H.x0 + 1.0 + k * 1.2;
    if (x > H.x1 - 0.8) break;
    thwarts.push({ x, y: keelY + H.sheer(x) - 0.25 + 0.025, half: H.half(x, H.sheer(x) - 0.25) });
  }
  for (const T of thwarts) for (const s of [1, -1]) out.push({ x: T.x, z: s * Math.max(0.3, T.half - 0.38), seat: T.y, floor, rower: true });
  for (const T of thwarts) out.push({ x: T.x, z: 0, seat: T.y, floor, rower: false });
  const st = H.x0 + 0.45;
  for (const z of [0, 0.5, -0.5]) out.push({ x: st, z: z * Math.min(1, H.half(st, H.sheer(st) - 0.3) / 0.7), seat: keelY + H.sheer(st) - 0.3, floor, rower: false });
  const bw = H.x1 - 1.0;
  for (const z of [0.3, -0.3]) out.push({ x: bw, z, seat: keelY + H.sheer(bw) - 0.3, floor, rower: false });
  // (then on the bottom boards between the thwarts, their knees up)
  for (let k = 0; k + 1 < thwarts.length; k++) for (const z of [0.35, -0.35]) out.push({ x: (thwarts[k].x + thwarts[k + 1].x) / 2, z, seat: floor + 0.3, floor, rower: false });
  return (Bt._places = out);
}

/** Abandon her: the colours struck, the boats hoisted out, the men to them or over the side. */
export function abandonShip(sim, F) {
  const w = sim.world;
  if (F.abandoned) return F.abandoned;
  F.struck = true;
  F.crew?.order('cancel');
  const s = F.ship;
  // (the sheets let fly, the halyards let go: her way off her)
  for (const id of Object.keys(s.sails)) s.furl(id, 1 / 4);
  s.steer(null);
  s.helm(0);
  // the lee side (away from the wind): the boats and the men go down it
  const [ux, uz] = windHeading(sim.weather);
  const qw = s.toShip([s.body.X + ux * 10, s.body.Y, s.body.Z + uz * 10]);
  const lee = qw[2] >= 0 ? 1 : -1;
  // (each boat from where it lies on her booms, stow: its origin as drawn there, its waterline amidships,
  // render/frigateDamage.js launchModel; hoisted out to alongside, at, before it is in the water: FEAT-312)
  const boats = s.L.boats.map((Bt) => ({ id: Bt.id, room: Math.round(Bt.length * BOATS.room), men: [], p: null, yaw: s.body.yaw, stow: [Bt.at[0], Bt.at[1] - 0.25 + 0.3, Bt.at[2]], at: [Bt.at[0], 0, lee * WRECK.out], hoist: 0, afloat: false, length: Bt.length, beam: Bt.beam, depth: Bt.depth ?? 0.8 }));
  F.abandoned = { t: 0, lee, boats, swimmers: [], drowned: 0, saved: 0, taken: 0, task: { kind: 'abandon', done: false, men: [] } };
  w.events?.push({ type: 'seaBattle', time: w.time ?? 0, name: 'abandon ship: the boats hoisted out, the men over the side' });
  return F.abandoned;
}

/** The men leaving her, in her boats and in the water: after her crew's step. */
export function stepAbandon(sim, F, dt) {
  const A = F.abandoned;
  if (!A) return;
  const w = sim.world;
  A.t += dt;
  const s = F.ship;
  const level = F.level ?? s.level;
  const men = F.crew?.men ?? [];
  // the sea as it is (its waves, a swell): the boats and the men in it ride it (FEAT-312, sim/shipWreck.js)
  const sea = seaSurface(sim, level);
  // the boats hoisted out of her booms and lowered alongside (no boat pops into the water), or torn free
  // as the sea reaches them; in the water, filled: the hurt carried first, then the nearest
  for (const Bt of A.boats) {
    if (Bt.afloat) continue;
    const st = Bt.stow ?? Bt.at;
    const ws = s.toWorld(st);
    const torn = ws[1] < sea.surf(ws[0], ws[2]) + WRECK.tornFree;
    Bt.hoist = torn ? Bt.hoist : clamp01((A.t - (BOATS.launch - WRECK.hoist)) / WRECK.hoist);
    if (!torn && Bt.hoist <= 0) continue;
    // (its place in her frame on the way out; her frame's height of the sea under it there)
    const q = hoistPoint(Bt.hoist, st, A.lee, 0, (Bt._q ??= [0, 0, 0]));
    const qw = s.toWorld([q[0], q[1], q[2]]);
    const wl = q[1] - (s.toWorld([q[0], 0, q[2]])[1] - sea.surf(qw[0], qw[2]));
    hoistPoint(Bt.hoist, st, A.lee, wl, q);
    const o = s.toWorld(q), ox = s.toWorld([q[0] + 1, q[1], q[2]]), oy = s.toWorld([q[0], q[1] + 1, q[2]]), oz = s.toWorld([q[0], q[1], q[2] + 1]);
    Bt.pose = { p: o, x: ox.map((v, k) => v - o[k]), y: oy.map((v, k) => v - o[k]), z: oz.map((v, k) => v - o[k]) };
    Bt.p = o.slice();
    Bt.yaw = s.body.yaw;
    if (torn || Bt.hoist >= 1) {
      Bt.afloat = true;
      Bt.torn = torn && Bt.hoist < 1;
      launchAt(Bt, o, s.body.yaw, sea);
      crown(w, [o[0], sea.surf(o[0], o[2]), o[2]], 6, 1.2);
      const aboard = men.filter((m) => !m.dead && !m.overboard && !m.inBoat && !m.prisoner && !m.board);
      aboard.sort((a, b) => (b.hurt?.lasting ? 1 : 0) - (a.hurt?.lasting ? 1 : 0));
      for (const m of aboard.slice(0, Bt.room)) {
        m.inBoat = Bt;
        m.task = A.task;
        m.plan = [];
        m.cur = null;
        Bt.men.push(m);
      }
    }
  }
  // the rest go over the side (after the boats are away, or sooner if she is going: her deck awash):
  // from where they stand on her deck, a jump out from her side into the sea (FEAT-312: none appears in it)
  const awash = s.toWorld([0, DECK_Y.upper, 0])[1] < level + 0.5;
  if (A.t > BOATS.launch + 5 || awash) {
    for (const m of men) {
      if (m.dead || m.overboard || m.inBoat || m.prisoner || m.board) continue;
      if (m.hurt?.lasting) continue; // (the badly hurt left aboard: they go down with her)
      const side = m.p[2] >= 0 ? 1 : -1;
      const from = s.toWorld(m.p);
      const p = s.toWorld([m.p[0], 0, side * WRECK.jump.out]);
      p[1] = sea.surf(p[0], p[2]);
      const ab = swimAbility(m.loadKg ?? 4, m.fitness ?? 0.6);
      m.overboard = { p, wind: 1, speed: ab.speed, drain: ab.drain, t: 0, jump: { from, t: 0 } };
      m.task = A.task;
      m.plan = [];
      m.cur = null;
      A.swimmers.push(m);
    }
  }
  // where they make for: a boat with room, the shore, the enemy (to be taken up), else they tread water
  const enemy = F.battle?.enemy ?? F.lastBattle?.enemy ?? (sim.world.frigates ?? []).find((q) => q.rescue?.from === F) ?? null;
  // (the enemy standing by to take them up: her boat sent to them within BOATS.pickup m of her)
  const reach = enemy?.rescue?.from === F ? BOATS.pickup : 14;
  const shore = A.shore ??= shoreNear(F, level, 3000);
  for (const Bt of A.boats) {
    if (!Bt.afloat) continue;
    Bt.rowing = false;
    const target = shore ? [shore.at[0], level, shore.at[1]] : enemy && !enemy.wreck ? enemy.ship.toWorld([0, 0, 0]) : null;
    if (target && A.t > BOATS.launch + BOATS.man) {
      const d = hyp(Bt.p, target);
      if (d > (enemy?.rescue?.from === F ? BOATS.pickup : 25)) {
        Bt.yaw = Math.atan2(-(target[2] - Bt.p[2]), target[0] - Bt.p[0]);
        Bt.p[0] += Math.cos(Bt.yaw) * BOATS.row * dt;
        Bt.p[2] -= Math.sin(Bt.yaw) * BOATS.row * dt;
        // (pulling: the oars' stroke, render/frigateSail.js draws them in step)
        Bt.rowT = (Bt.rowT ?? 0) + dt;
        Bt.rowing = true;
      } else if (!shore && enemy && !Bt.taken) {
        // alongside the enemy: taken up
        Bt.taken = true;
        for (const m of Bt.men) (m.prisoner = enemy), (A.taken += 1);
      }
    }
    // (on the waves: its floating body, its men's weight at their places)
    const P = boatPlaces(Bt);
    stepBoatAfloat(Bt, dt, sea, w, Bt.men.map((m, k) => P[k % P.length]).map((S) => ({ x: S.x, y: S.seat, z: S.z })));
  }
  for (const m of A.swimmers) {
    const o = m.overboard;
    if (!o || m.inBoat || m.prisoner) continue;
    o.t += dt;
    // (jumping: from her deck out into the sea; in it, a splash)
    if (o.jump) {
      o.jump.t += dt;
      if (o.jump.t < WRECK.jump.t) continue;
      o.jump = null;
      crown(w, [o.p[0], sea.surf(o.p[0], o.p[2]), o.p[2]], 1.5, 0.4);
    }
    // (the dead float face down on the waves, carried by the water)
    if (m.dead) {
      const c = drift(w, o.p, dt);
      if (c) (o.p[0] += c[0]), (o.p[2] += c[1]);
      floatDrowned(o, dt, sea, (m.yaw ?? 0) + s.body.yaw);
      o.p[1] = o.fy;
      continue;
    }
    let goal = null, gd = Infinity, kind = null;
    for (const Bt of A.boats)
      if (Bt.afloat && Bt.men.length < Bt.room + 4) {
        const d = hyp(o.p, Bt.p);
        if (d < gd && d < 200) (gd = d), (goal = Bt.p), (kind = Bt);
      }
    if (!goal && shore && shore.d < 400) (goal = [shore.at[0], level, shore.at[1]]), (gd = hyp(o.p, goal)), (kind = 'shore');
    if (!goal && enemy && !enemy.wreck) {
      const e = enemy.ship.toWorld([0, 0, 0]);
      const d = hyp(o.p, e);
      if (d < 300) (goal = e), (gd = d), (kind = 'enemy');
    }
    if (goal && gd > (kind === 'enemy' ? 8 : 2)) {
      const k = Math.min(1, (o.speed * dt) / gd);
      o.p[0] += (goal[0] - o.p[0]) * k;
      o.p[2] += (goal[2] - o.p[2]) * k;
      o.wind -= o.drain * dt;
      o.swimming = true;
    } else if (goal) {
      if (kind === 'enemy') {
        m.prisoner = enemy;
        A.taken++;
      } else if (kind === 'shore') A.saved++;
      else {
        m.inBoat = kind;
        kind.men.push(m);
      }
      continue;
    } else {
      // treading water (a third of the effort)
      o.wind -= o.drain * 0.35 * dt;
      o.swimming = false;
    }
    // the enemy passing close takes them up
    if (enemy && !enemy.wreck && hyp(o.p, enemy.ship.toWorld([0, 0, 0])) < reach) {
      m.prisoner = enemy;
      A.taken++;
      continue;
    }
    o.p[1] = sea.surf(o.p[0], o.p[2]);
    if (o.wind <= 0) {
      m.dead = true;
      o.drowned = true;
      A.drowned++;
    }
  }
  // their places for the drawing: her frame (the crew is drawn in it), poses
  let np = 0;
  for (const m of men) {
    if (m.prisoner?.ship) {
      // (taken up: on the enemy's upper deck amidships, sitting under guard)
      const k = np++;
      const wp = m.prisoner.ship.toWorld([-3 + (k % 8) * 0.8, DECK_Y.upper, -1.5 + Math.floor(k / 8) * 0.8]);
      m.p = s.toShip(wp);
      m.pose = { kind: 'prisoner', clip: 'idle', yaw: 0, u: 0, standIn: { down: false } };
    } else if (m.inBoat?.afloat) {
      // sat in the boat: the rowers on the thwarts' ends pulling at their oars (facing aft), the others
      // between them, in the stern sheets and the bows, the hurt laid on the bottom boards
      const Bt = m.inBoat;
      const k = Bt.men.indexOf(m);
      const S = boatPlaces(Bt)[k % boatPlaces(Bt).length];
      const down = !!m.hurt?.lasting;
      const y = down ? S.floor : S.seat - SEAT_DROP;
      // (in its frame as it rides the waves: its pose, FEAT-312)
      const Q = Bt.pose;
      const wp = Q ? [0, 1, 2].map((j) => Q.p[j] + Q.x[j] * S.x + Q.y[j] * y + Q.z[j] * S.z) : [Bt.p[0] + S.x * Math.cos(Bt.yaw) + S.z * Math.sin(Bt.yaw), level + y, Bt.p[2] - S.x * Math.sin(Bt.yaw) + S.z * Math.cos(Bt.yaw)];
      m.p = s.toShip(wp);
      const yaw = Bt.yaw - s.body.yaw + Math.PI / 2 + (S.rower ? Math.PI : 0);
      const row = S.rower && Bt.rowing && !down;
      m.pose = down
        ? { kind: 'boat', clip: 'woundedDown', yaw, u: 0, standIn: { down: true } }
        : { kind: 'boat', clip: row ? 'boatRow' : 'boatSit', phase: row ? rowPhase(Bt) : null, yaw, u: 0, standIn: { sit: 1 } };
    } else if (m.overboard && !m.prisoner) {
      const o = m.overboard;
      if (o.jump) {
        // (in the air between her deck and the sea: out from her side, falling)
        const u = Math.min(1, o.jump.t / WRECK.jump.t), f = o.jump.from;
        const yw = f[1] + (o.p[1] - f[1]) * u * u + 0.6 * Math.sin(Math.PI * u);
        m.p = s.toShip([f[0] + (o.p[0] - f[0]) * u, yw, f[2] + (o.p[2] - f[2]) * u]);
        m.pose = { kind: 'swim', clip: 'treadWater', u: 0, yaw: m.yaw ?? 0, standIn: { speed: 0 } };
      } else if (m.dead) {
        // (face down on the waves: his middle at his body's height, his pitch and roll theirs: render/frigateCrew.js float)
        m.p = s.toShip([o.p[0], o.fy ?? o.p[1], o.p[2]]);
        m.pose = { kind: 'down', clip: 'drown', u: 1, standIn: { down: true }, float: { yaw: (m.yaw ?? 0) + s.body.yaw, pitch: o.pitch ?? 0, roll: o.roll ?? 0 } };
      } else {
        m.p = s.toShip([o.p[0], o.p[1] - (o.swimming ? WRECK.swimmer.swim : WRECK.swimmer.tread), o.p[2]]);
        m.pose = { kind: 'swim', clip: o.swimming ? 'swim' : 'treadWater', u: (o.t * 0.8) % 1, yaw: m.yaw ?? 0, standIn: { speed: o.swimming ? o.speed : 0 } };
      }
    }
  }
  void G;
  void w;
}

// ------------------------------------------------------------------ aground: rocks and the shore

/**
 * Aground (`stepGrounding`, once a step for a ship under way): her keel (at four places along it)
 * meets the sea bed where it is shoaler than she draws (F.floor: the voxels of her place: rock, sand,
 * a shore; a rock standing out of the sea). The blow: her way taken off her at the point (an impulse
 * with no bounce), its energy into her hull (½ M v², a breach in her bottom there of 0.4 m² if hard),
 * a heel from the blow being low; her men thrown down. Then she stays there (F.aground: a spring
 * holds her on the rock, the sea comes in through her bottom; she lists and, holed enough, settles
 * on the rocks: she does not sink deeper than the bed under her).
 */
export function stepGrounding(sim, F) {
  const s = F.ship;
  if (!(F.bedAt ?? F.floor) || F.mode === 'berth' || F.wreck) return null;
  const level = F.level ?? s.level;
  if (F.aground) return F.aground;
  for (const x of [stemX(-4) - 1, 10, -6, -18]) {
    const q = [x, KEEL_Y + 0.2, 0];
    const p = s.toWorld(q);
    const bed = (F.bedAt ?? F.floor)(p[0], p[2]);
    if (bed < p[1] + 0.3 || bed < level - 25) continue;
    // (a soft bottom, sand or mud, she only touches: it drags at her keel, she can be got off; rock wrecks her)
    // (the engine's law of a keel on the bed, physics/hullContact.js)
    const C = bedContact({ M: s.H.M, vp: pointVelocity(s.H, s.body, q), rock: rockAt(F, p[0], bed - 0.1, p[2]) });
    if (!C.stop) {
      s.impulse(p, C.J);
      if (!F.touched) {
        F.touched = true;
        sim.world.events?.push({ type: 'seaBattle', time: sim.world.time ?? 0, name: 'she touches the ground (a soft bottom)' });
      }
      continue;
    }
    const v = C.v, E = C.E;
    // her way off her (no bounce), the blow low in her: she heels
    s.impulse(p, C.J);
    hullRammed(sim, F, q, E * 0.6, C.hole);
    for (const m of F.crew?.men ?? []) if (!m.dead && !m.aloft && !m.hurt && rnd(F) < Math.min(0.9, v / 2)) m.hurt = { t: 0, by: 'aground' };
    F.aground = { q, X: s.body.X, Z: s.body.Z, t: sim.world.time ?? 0, v, E };
    // (held where she struck: the rocks under her, a stiff spring on her place and heading)
    const o = s.toWorld([0, 0, 0]);
    s.hold = { x: o[0], z: o[2], yaw: s.body.yaw, period: 4 };
    F.voyage = F.battle ? F.voyage : null;
    s.steer(null);
    // (her sails let fly: nothing more to be done with them on the rocks)
    for (const id of Object.keys(s.sails)) s.furl(id, 1 / 6);
    sim.world.events?.push({ type: 'seaBattle', time: sim.world.time ?? 0, pos: p.slice(), name: `aground at ${v.toFixed(1)} m/s: she strikes the rocks (${(E / 1e6).toFixed(1)} MJ)` });
    return F.aground;
  }
  return null;
}

const ROCK = new Set(['basalt', 'stone', 'bedrock', 'hillRock', 'sandstone', 'ashlar', 'concrete', 'brick']);
/** Rock at a point of her world (her place's voxels; F.rockAt overrides): what wrecks a ship. */
function rockAt(F, x, y, z) {
  if (F.rockAt) return F.rockAt(x, y, z);
  const w = F.sim?.world;
  if (!w?.mat) return true;
  const i = w.voxelAt(x, y, z);
  // (off her place's grid: the land round it, src/vehicles/ship/frigateWorld.js landRock)
  if (i < 0 && F.landRock && (x < 0 || z < 0 || x >= w.size[0] || z >= w.size[2])) return F.landRock(x, z);
  return i >= 0 && ROCK.has(MATERIALS[w.mat[i]]?.name);
}

/**
 * A director's way to wreck her: her sailing master steers for a point (a rock, a shore: world
 * x, z), every sail set; she strikes when her keel meets it (stepGrounding). Returns her pilot.
 */
export function wreckOn(sim, F, at) {
  const P = F.voyage ?? F.demo?.pilot ?? F.battle?.pilot;
  if (!P) return null;
  P.goTo([[at[0], at[1]]]);
  P.hands.set(['foreTopsail', 'mainTopsail', 'mizzenTopsail', 'foreCourse', 'mainCourse', 'jib', 'foreTopmastStaysail', 'spanker']);
  F.wreckOn = at;
  return P;
}

// ------------------------------------------------------------------ fleeing any threat

/** Where a threat is: a ship (F), a thing with p or position [x, y, z], or the point itself. */
export function whereIs(x) {
  if (!x) return null;
  if (x.ship) return x.ship.toWorld([0, 0, 0]);
  if (Array.isArray(x)) return x;
  return x.p ?? x.position ?? x.pos ?? null;
}

/**
 * Flee from a threat (an enemy, a monster: src/ai/commanders/battle.js lookout, the kraken's contacts; or a
 * director's order): any fight broken off, her course away from it (broad off before the wind, or the
 * shore if near), every sail set; over when she is BEYOND m away from it or after `for` s.
 * F.fleeing { from, t, until }.
 */
export function flee(sim, F, from, { beyond = 2500, for: dur = 900 } = {}) {
  F.fleeing = { from, t: 0, beyond, dur };
  const P = F.voyage ?? F.demo?.pilot ?? F.battle?.pilot;
  if (P) P.hands.set(['foreTopsail', 'mainTopsail', 'mizzenTopsail', 'foreCourse', 'mainCourse', 'foreTopgallant', 'mainTopgallant', 'jib', 'foreTopmastStaysail', 'spanker']);
  sim.world.events?.push({ type: 'seaBattle', time: sim.world.time ?? 0, name: `she flees from ${from?.kind ?? (from?.ship ? 'the enemy' : 'a threat')}` });
  return F.fleeing;
}

/** Her course away from a point (rad, as heading): broad off before the wind and away, or for the shore near. */
export function fleeFrom(sim, F, at) {
  const level = F.level ?? F.ship.level;
  const shore = shoreNear(F, level);
  const p = F.ship.toWorld([0, 0, 0]);
  const awayH = Math.atan2(-(p[2] - at[2]), p[0] - at[0]);
  if (shore && Math.abs(wrap(shore.heading - awayH)) < 1.6) return steerClear(F, offShore(shore.heading, shore), level);
  const down = wrap(headToWind(sim.weather?.windDir ?? 0) + Math.PI);
  let h = offShore(wrap(down + 0.6 * wrap(awayH - down)), shore);
  // (a little across the wind's line from her: she runs dead before it on the side she is, not wearing
  // round for it with the threat on her: a wear in a gale hangs, and running is what saves her)
  const sideNow = Math.sign(wrap(F.ship.body.yaw - down)) || 1;
  if (Math.sign(wrap(h - down)) !== sideNow && Math.abs(wrap(h - down)) < 1.1) h = wrap(down + sideNow * 0.15);
  return steerClear(F, h, level);
}
