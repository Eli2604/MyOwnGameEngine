import { DRILLS, newFormation, order, stepDrill, stepMorale, standing, shieldStrike, pikeFront, horseAtPikes, circleGoal, stepHorseArchers, bowShot, missileE, MISSILES, axes } from '../ai/formations.js';
import { rideHorse } from '../ai/riding.js';
import { hurtAnimal } from './fear.js';
import { fling } from './flung.js';
import { wound } from './wounds.js';
import { emitSound } from '../ai/perception.js';
import { simRandom } from './rng.js';

/**
 * The historic formations on the world (PLAN3 EM; their logic: ai/formations.js). Each step:
 *
 *  - The men of one formation object (library/models/formation.json; e.drill: its key, kind, slot, orders) made
 *    into a formation once (the best men where they count), taken from their own AI (actTask 'drill')
 *    while it holds; its orders on a timeline (the first, then the next after a while: advance, charge
 *    on the target or the nearest enemy formation), and its drill's own answers: a cohort near the
 *    enemy opens its ranks, throws its pila and closes again, then charges; a column shot at by horse
 *    archers goes out after them; a line of archers looses its volleys.
 *  - Each man walked to his slot (stepDrill: the centre on by its pace, slowed on broken ground; a gap
 *    filled by the next man of the file; the front rank relieved), turned to its face, posed in its
 *    stance (operator/rig.js: shields locked, overhead, pikes levelled, the bow drawn); the front
 *    strikes what is in its reach (a sword, a pike's point).
 *  - Arrows, pila and stones are the one projectile (sim/explosions.js, a plain arrow: g.plain) and hit
 *    the one way (ai/enemies.js hit → drillHit here): a man's shield, by its angle and its stuff, makes
 *    it glance off, stick or come through (ai/formations.js shieldStrike); a gap and it wounds.
 *  - A horse at a hedge of pikes (pikeFront, horseAtPikes): it refuses (rears, bolts away: ai/riding.js
 *    its spook); one carried on is impaled, its rider thrown (sim/flung.js fling) and the pikeman it
 *    strikes knocked down.
 *  - The horse archers ride their loop round their target (circleGoal), each shooting as he passes;
 *    a feigned retreat when it comes out at them (shooting back: the Parthian shot); at it when it breaks.
 *  - Morale: wounds, losses, the din of missiles on the shields (the raw), cavalry at it, a threat at its
 *    flank (stepMorale); broken, its men run (their own AI again, fleeing).
 *
 *   stepFormations(sim, dt)          every simulation step (nothing without any formation)
 *   drillHit(sim, e, g, p)           a projectile at a man of a formation: null (a wound as ever) | 'glance' | 'stuck' | 'through'
 *   loose(sim, by, from, to, o)      a plain arrow (or a pilum: o.kind) from a man at a point: its flight solved
 */
const TAU = Math.PI * 2;
const wrap = (d) => {
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
};
const hd = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** The cost of the step (ms, a running mean) and the formations' count: read by the bench, the scene's info. */
export const FORMATION_COST = { ms: 0, n: 0, men: 0 };

/** Once: the formations of the world from their men (and their horses). */
function link(sim) {
  const w = sim.world;
  w.formationsLinked = true;
  const by = new Map();
  for (const e of w.enemies ?? []) if (e.drill?.key && !e.dead) {
    if (!by.has(e.drill.key)) by.set(e.drill.key, []);
    by.get(e.drill.key).push(e);
  }
  w.formations = [];
  for (const [key, men] of by) {
    men.sort((a, b) => a.drill.slot - b.drill.slot);
    const d = men[0].drill;
    const F = newFormation(d.kind, men, { side: men[0].side ?? 'red', c: [d.at[0], d.at[2]], heading: d.heading ?? 0 });
    F.key = key;
    F.first = d.order;
    F.then = d.then;
    F.after = d.after ?? 4;
    F.targetPt = d.target ? [d.target[0], d.target[2]] : null;
    F.base = [d.at[0], d.at[2]];
    F.pila = DRILLS[F.kind].shield === 'scutum';
    order(F, d.order === 'advance' || d.order === 'charge' ? d.order : d.order, F.targetPt);
    for (const e of men) {
      e.actTask = 'drill';
      e.guardCtl = true;
      e.formation = F;
      e._h = e.health ?? 100;
      // (a shield on his arm: the far crowd's figure carries one too, render/crowdFigures.js)
      if (DRILLS[F.kind].shield) e.shield = true;
    }
    if (!DRILLS[F.kind].foot) {
      // (its horses: the riders' own; sim/mounts.js puts the riders on them and leaves the reins to us)
      const ids = new Map((w.animals ?? []).filter((a) => a.mountId != null).map((a) => [a.mountId, a]));
      F.horses = men.map((e) => ids.get(e.rides) ?? null);
    }
    w.formations.push(F);
  }
}

/** Every step: each formation's drill, its men, its missiles, its morale; the horses at the pikes. */
export function stepFormations(sim, dt) {
  const w = sim.world;
  if (!w.formationsLinked) {
    if (!(w.enemies ?? []).some((e) => e.drill)) return;
    link(sim);
  }
  if (!w.formations?.length) return;
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const now = w.time ?? 0;
  for (const F of w.formations) {
    F.step = { hits: 0, losses: 0, blocked: F.blockedStep ?? 0, flank: 0, charge: 0, contact: 0 };
    F.blockedStep = 0;
  }
  for (const F of w.formations) stepOne(sim, F, dt, now);
  pikesAgainstHorses(sim, dt, now);
  // morale: what it took this step
  let men = 0;
  for (const F of w.formations) {
    for (const e of F.members) {
      if (!e) continue;
      men++;
      if ((e.health ?? 100) < (e._h ?? 100) - 0.5) F.step.hits++;
      e._h = e.health ?? 100;
      if (!e.counted && !standing(e)) {
        e.counted = true;
        F.step.losses++;
      }
    }
    F.hitsLately = (F.hitsLately ?? 0) * Math.exp(-dt / 15) + F.step.hits;
    const was = F.broken;
    F.lastFoe = F.foe ?? F.lastFoe;
    stepMorale(F, dt, { ...F.step, victory: F.lastFoe?.broken && !F.foeBrokeSeen });
    if (F.lastFoe?.broken) F.foeBrokeSeen = true;
    if (F.broken && !was) breakUp(sim, F, now);
  }
  if (t0) {
    const ms = performance.now() - t0;
    FORMATION_COST.ms = FORMATION_COST.ms * 0.95 + ms * 0.05;
  }
  FORMATION_COST.n = w.formations.length;
  FORMATION_COST.men = men;
}

/** The nearest enemy formation (not broken), else null. */
function foeOf(w, F) {
  let best = null;
  for (const G of w.formations) {
    if (G === F || G.side === F.side || G.broken) continue;
    const d = Math.hypot(G.c[0] - F.c[0], G.c[1] - F.c[1]);
    if (!best || d < best.d) best = { G, d };
  }
  return best?.G ?? null;
}
/** The nearest standing man of a formation to a point. */
function nearestMan(G, p) {
  let best = null, bd = Infinity;
  for (const m of G.members) {
    if (!standing(m)) continue;
    const d = Math.hypot(m.p[0] - p[0], m.p[2] - p[1]);
    if (d < bd) (bd = d), (best = m);
  }
  return best ? { m: best, d: bd } : null;
}

/** How broken the ground is under its front (0..1): the floor's rise across a few points ahead. */
function roughAt(sim, F) {
  const floorAt = sim.ai?.floorAt?.bind(sim.ai);
  if (!floorAt) return 0;
  const { f, r } = axes(F.heading);
  const half = Math.max(1, (F.slots.reduce((m, S) => Math.max(m, Math.abs(S.at[0])), 0) + 0.5) * F.open);
  const ys = [];
  const y0 = F.members.find(standing)?.p[1] ?? 0;
  for (const a of [-1, -0.5, 0, 0.5, 1]) for (const ahead of [0, 2]) {
    const x = F.c[0] + r[0] * half * a + f[0] * ahead, z = F.c[1] + r[1] * half * a + f[1] * ahead;
    const y = floorAt(x, z, y0 + 2);
    if (y != null) ys.push(y);
  }
  if (ys.length < 3) return 0;
  return clamp((Math.max(...ys) - Math.min(...ys) - 0.35) / 1.0, 0, 1);
}

function stepOne(sim, F, dt, now) {
  const w = sim.world;
  if (F.broken) return void stepBroken(sim, F, dt, now);
  const D = DRILLS[F.kind];
  F.foe = foeOf(w, F);
  const foeC = F.foe ? F.foe.c : F.targetPt;
  const dFoe = F.foe ? Math.hypot(F.foe.c[0] - F.c[0], F.foe.c[1] - F.c[1]) : Infinity;
  // its orders on their timeline: the next after a while (on the target, or the enemy)
  if (!F.thenGiven && F.orderT > F.after && F.then && F.then !== F.first) {
    F.thenGiven = true;
    order(F, F.then, F.then === 'wheel' ? F.heading + Math.PI / 2 : F.targetPt ?? foeC ?? null);
  }
  if (!D.foot) return void stepHorse(sim, F, dt, now);
  // the drill's own answers (the pila at foot, not at riders who come and go)
  const mountedFoe = F.foe && !DRILLS[F.foe.kind].foot;
  if (F.pila && F.foe && !mountedFoe && dFoe < 24 && (F.order === 'advance' || F.order === 'halt')) {
    order(F, 'open');
    F.pila = false;
    F.thrown = false;
    F.chargeAfter = now + 7;
  }
  if (F.order === 'open' && !F.thrown && F.open > 1.4 && F.foe) {
    F.thrown = true;
    throwPila(sim, F, now);
  }
  if (F.chargeAfter && now > F.chargeAfter && F.foe && F.order !== 'open' && F.order !== 'charge') {
    F.chargeAfter = null;
    order(F, 'charge', F.foe.c);
  }
  if (F.order === 'charge' && F.foe) {
    F.goal = F.foe.c.slice();
    // (a body of foot charging home: the one it runs at feels it, as it feels horse)
    if (dFoe < 20 && F.foe.step) F.foe.step.charge = Math.max(F.foe.step.charge, 0.7);
  }
  // a column galled by horse archers goes out after them (a while), then on its way again
  const galled = mountedFoe && F.kind !== 'testudo';
  if (galled && (F.hitsLately ?? 0) >= 4 && !F.sallyT && F.order !== 'charge') {
    F.sallyT = now;
    F.resume = { order: F.order, goal: F.goal };
    order(F, 'charge', F.foe.c);
  }
  if (F.sallyT && F.order === 'charge') F.goal = F.foe ? F.foe.c.slice() : F.goal;
  if (F.sallyT && now - F.sallyT > 12) {
    F.sallyT = null;
    F.hitsLately = 0;
    if (F.resume) order(F, F.resume.order === 'charge' ? 'advance' : F.resume.order, F.targetPt ?? F.resume.goal);
  }
  // in action: under fire or at grips within the last 10 s (the front rank relieved in turn while it lasts)
  if (F.step.hits + F.step.blocked + F.step.contact > 0) F.actionT = now;
  const underFire = now - (F.actionT ?? -99) < 10;
  const prev = F.c.slice();
  const goals = stepDrill(F, dt, { rough: roughAt(sim, F), contact: F.step.contact > 0, underFire });
  F.vel = [(F.c[0] - prev[0]) / Math.max(dt, 1e-6), (F.c[1] - prev[1]) / Math.max(dt, 1e-6)];
  const floorAt = sim.ai?.floorAt?.bind(sim.ai);
  for (const g of goals) {
    const e = g.m;
    if (e.mount || e.thrown || e.stunnedUntil > now) continue;
    const dx = g.p[0] - e.p[0], dz = g.p[1] - e.p[2], d = Math.hypot(dx, dz);
    const v = Math.min(d < 0.05 ? 0 : D.run * 1.2, d * 3);
    if (d > 1e-4 && v > 0) {
      const s = Math.min(d, v * dt);
      const nx = e.p[0] + (dx / d) * s, nz = e.p[2] + (dz / d) * s;
      const y = floorAt ? floorAt(nx, nz, e.p[1] + 0.7) : e.p[1];
      e.p = [nx, y ?? e.p[1], nz];
    }
    e.speed = v;
    e.moving = v > 0.15;
    // (far from his place he walks to it facing his way; in it, he faces as it says)
    e.yaw = d > 1.2 ? Math.atan2(dx, dz) : g.yaw;
    const st = e.throwT > now - 0.9 ? 'pilumThrow' : g.stance;
    e.anim = st + (e.moving && WALK_CLIP[st] ? 'Walk' : '');
    e.state = 'drill';
  }
  // the front: what is within its reach struck (a sword's 1.5 m; a levelled pike's points)
  if (F.foe) strikeFront(sim, F, now);
  if (D.bow) volleys(sim, F, now);
}
/** The stances with a walking clip of their own (operator/rig.js DRILL_CLIPS). */
const WALK_CLIP = { shieldFront: 1, shieldOver: 1, shieldSide: 1, shieldBack: 1, pikeLevel: 1, pikeUp: 1 };

/** The front ranks' pila, thrown over the enemy's first ranks. */
function throwPila(sim, F, now) {
  for (let k = 0; k < F.members.length; k++) {
    const e = F.members[k];
    if (!standing(e) || F.slots[k].rank > 1) continue;
    const T = nearestMan(F.foe, [e.p[0], e.p[2]]);
    if (!T || T.d > 30) continue;
    e.throwT = now;
    const to = [T.m.p[0] + (simRandom() - 0.5) * 1.5, T.m.p[1] + 1.1, T.m.p[2] + (simRandom() - 0.5) * 1.5];
    loose(sim, e, [e.p[0], e.p[1] + 1.7, e.p[2]], to, { kind: 'pilum' });
  }
  (sim.world.events ??= []).push({ type: 'pila', pos: [F.c[0], 0, F.c[1]], time: now, name: F.name });
}

/** The front strikes: a sword at a man within 1.5 m before him; a pike's point at one within its reach ahead. */
function strikeFront(sim, F, now) {
  const D = DRILLS[F.kind];
  const reach = D.pike ? D.pike * 0.8 : 1.5;
  for (let k = 0; k < F.members.length; k++) {
    const e = F.members[k];
    if (!standing(e) || (e.strikeT ?? -9) > now - (D.pike ? 1.6 : 1.1)) continue;
    const S = F.slots[k];
    if (D.pike ? S.stance !== 'pikeLevel' || F.cohesion < 0.4 : S.rank > 0 && F.order !== 'charge') continue;
    const T = nearestMan(F.foe, [e.p[0], e.p[2]]);
    if (!T || T.d > reach) continue;
    // (before him: within his front's arc)
    const rel = wrap(Math.atan2(T.m.p[0] - e.p[0], T.m.p[2] - e.p[2]) - e.yaw);
    if (Math.abs(rel) > 0.9) continue;
    F.step.contact++;
    // (and the man struck at: his formation is at grips too)
    if (T.m.formation?.step) T.m.formation.step.contact++;
    e.strikeT = now;
    const skill = 0.6 + 0.4 * F.drill;
    const hit = simRandom() < skill * (T.m.formation && !T.m.formation.broken ? 0.45 : 0.75);
    if (!hit) continue;
    const dmg = D.pike ? 28 : 32;
    if (sim.ai?.damage) sim.ai.damage(T.m, dmg);
    else T.m.health = (T.m.health ?? 100) - dmg;
    (sim.world.events ??= []).push({ type: 'drillStrike', pos: T.m.p.slice(), time: now, name: D.pike ? 'pike' : 'sword' });
  }
}

/** A line of archers: a volley together every 7 s at the enemy formation in its range, loosed high onto it. */
function volleys(sim, F, now) {
  if (!F.foe || now < (F.volleyAt ?? 0)) return;
  const d = Math.hypot(F.foe.c[0] - F.c[0], F.foe.c[1] - F.c[1]);
  if (d > 150 || d < 8) return;
  F.volleyAt = now + 7 - 2 * F.drill;
  let n = 0;
  for (const e of F.members) {
    if (!standing(e)) continue;
    const T = F.foe.members[(n * 7 + Math.floor(now)) % F.foe.members.length];
    const at = standing(T) ? T.p : [F.foe.c[0], 0, F.foe.c[1]];
    const spread = 1.5 + d * 0.03 * (1.4 - F.drill);
    const to = [at[0] + (simRandom() - 0.5) * spread, (at[1] ?? 0) + 1.2, at[2] + (simRandom() - 0.5) * spread];
    loose(sim, e, [e.p[0], e.p[1] + 1.5, e.p[2]], to, { arc: d > 40 ? 0.45 : 0 });
    e.yaw = Math.atan2(to[0] - e.p[0], to[2] - e.p[2]);
    e.throwT = -9;
    e.bowT = now;
    n++;
  }
  if (n) {
    (sim.world.events ??= []).push({ type: 'volley', pos: [F.c[0], 0, F.c[1]], time: now, name: F.name, n });
    emitSound(sim.world, { pos: [F.c[0], 1.5, F.c[1]], loudness_dB: 70, kind: 'volley', source: F.members[0] });
  }
}

/**
 * A plain arrow (or a pilum, a stone: o.kind) loosed from a point at another: its speed the missile's,
 * its elevation the low solution (o.arc: at least this, rad, the speed then cut to land it), a little
 * ahead of the man so it never starts in him.
 */
export function loose(sim, by, from, to, o = {}) {
  const w = sim.world;
  const kind = o.kind ?? 'arrow';
  const M = MISSILES[kind];
  const g = 9.81;
  const dx = to[0] - from[0], dz = to[2] - from[2], dy = to[1] - from[1];
  const D = Math.max(0.5, Math.hypot(dx, dz));
  let v = M.v * (o.vK ?? 1), th;
  const disc = v ** 4 - g * (g * D * D + 2 * dy * v * v);
  th = disc >= 0 ? Math.atan((v * v - Math.sqrt(disc)) / (g * D)) : Math.PI / 4;
  if (o.arc && th < o.arc) {
    th = o.arc;
    // (the speed that lands it at that elevation: D tan θ − g D² / (2 v² cos² θ) = dy)
    const den = 2 * Math.cos(th) ** 2 * (D * Math.tan(th) - dy);
    if (den > 0) v = Math.min(v, Math.sqrt((g * D * D) / den));
  }
  const ux = dx / D, uz = dz / D;
  const vel = [ux * v * Math.cos(th), v * Math.sin(th), uz * v * Math.cos(th)];
  const p = [from[0] + ux * 0.7, from[1], from[2] + uz * 0.7];
  (w.projectiles ??= []).push({ type: 'arrow', p, v: vel, resting: false, plain: true, burnLeft: 0, mass: M.m, missile: kind, by, ttl: 15 });
  return vel;
}

/**
 * A projectile at a man of a formation (ai/enemies.js hit): his shield's work (ai/formations.js
 * shieldStrike). null: no shield there or a gap (it wounds as ever); 'glance': it flies on off the
 * shield (g's way and speed changed, the man skipped); 'stuck': it stays in the shield; 'through': it
 * came out of the back with enough to wound (the wound done here, by what it had left).
 */
export function drillHit(sim, e, g, p) {
  const F = e.formation;
  if (!F || F.broken || !g?.v) return null;
  const k = F.members.indexOf(e);
  if (k < 0) return null;
  const v = Math.hypot(g.v[0], g.v[1], g.v[2]);
  if (v < 1) return null;
  const d = [g.v[0] / v, g.v[1] / v, g.v[2] / v];
  const E = 0.5 * (g.mass ?? MISSILES.arrow.m) * v * v;
  const R = shieldStrike(F, k, d, v, E, () => sim.rand?.() ?? simRandom());
  if (!R || R.outcome === 'gap') return null;
  const w = sim.world;
  F.blockedStep = (F.blockedStep ?? 0) + 1;
  F.blocked = (F.blocked ?? 0) + 1;
  (F.shieldLog ??= { glance: 0, stuck: 0, through: 0 })[R.outcome]++;
  w.events.push({ type: 'shieldHit', pos: p.slice(), time: w.time, name: R.outcome, outcome: R.outcome, missile: g.missile ?? 'arrow', n: R.n });
  if (R.outcome === 'glance') {
    g.v = R.dir.map((c) => c * R.v);
    g.skip = e;
    for (let c = 0; c < 3; c++) g.p[c] += R.dir[c] * 0.15;
    return 'glance';
  }
  if (R.outcome === 'through') {
    const zone = p[1] - e.p[1] > 1.5 ? 'head' : 'torso';
    wound(sim, e, zone, 'arrow', p, R.dir, { dmgK: Math.min(1, R.E / Math.max(1, missileE('arrow'))) });
    return 'through';
  }
  return 'stuck';
}

/** Every horse near a hedge of pikes: it refuses, or it is carried on and impaled, its rider thrown. */
function pikesAgainstHorses(sim, dt, now) {
  const w = sim.world;
  const pikes = w.formations.filter((F) => DRILLS[F.kind].pike && !F.broken);
  if (!pikes.length) return;
  for (const a of w.animals ?? []) {
    if (a.dead || a.species !== 'horse' || !a.rider || a.rider.dead) continue;
    for (const F of pikes) {
      if (a.rider.side === F.side) continue;
      if (Math.hypot(a.p[0] - F.c[0], a.p[2] - F.c[1]) > 40) continue;
      const P = pikeFront(F, [a.p[0], a.p[2]]);
      if (!P) continue;
      // (a horse running in is a charge at it)
      const v = a.speed ?? 0;
      const toward = -(Math.sin(a.yaw ?? 0) * P.n[0] + Math.cos(a.yaw ?? 0) * P.n[1]);
      if (P.dist < 25 && v > 4 && toward > 0.3) F.step.charge = Math.max(F.step.charge, 1);
      if (P.dist > 14) {
        a.pikeWill = null; // (out of it: the next approach is chosen afresh)
        continue;
      }
      if (toward < 0.2 && P.dist > 0.2) continue; // (going past or away)
      // its will, once an approach: a barded war horse driven on at the gallop goes in one time in four,
      // less each time it has refused
      a.pikeWill ??= a.tack === 'barding' && v > 8 && simRandom() < 0.25 / (1 + 2 * (a.refusedN ?? 0)) ? 1 : 0;
      const what = horseAtPikes(v * Math.max(0.3, toward), P.dist, a.pikeWill);
      if (what === 'refuse') refuse(sim, a, F, P, now);
      // (impaled only running onto them: one bolting away from among them is not)
      else if (what === 'impaled' && toward > 0.3) impale(sim, a, F, P, now);
    }
  }
}
function refuse(sim, a, F, P, now) {
  const R = a.ride;
  if (!R || (R.spook && now < R.spook.until)) return;
  R.spook = { until: now + 2.2, dir: Math.atan2(P.n[0], P.n[1]) };
  R.rearT = now;
  R.v = Math.min(R.v, 1.5);
  a.refusedN = (a.refusedN ?? 0) + 1;
  (sim.world.events ??= []).push({ type: 'horseRefuses', pos: a.p.slice(), time: now, name: a.rider?.name ?? 'a horse' });
  emitSound(sim.world, { pos: a.p.slice(), loudness_dB: 85, kind: 'neigh', source: a });
  F.refusals = (F.refusals ?? 0) + 1;
}
function impale(sim, a, F, P, now) {
  const w = sim.world;
  const m = a.rider;
  const vx = Math.sin(a.yaw ?? 0) * (a.speed ?? 0), vz = Math.cos(a.yaw ?? 0) * (a.speed ?? 0);
  hurtAnimal(w, a, 1000, a.p.slice());
  // the rider over its neck, into the pikes and beyond (sim/flung.js: the one flung body)
  for (const r of a.riders ?? [m]) {
    if (!r) continue;
    r.mount = null;
    r.unmounted = true;
    r.p = [a.p[0], a.p[1] + 1.4, a.p[2]];
    fling(sim, r, { v: [vx * 0.7, 2.8, vz * 0.7], cause: 'throw', stun: 3, spin: 4 });
    if (sim.ai?.damage) sim.ai.damage(r, 25);
  }
  a.rider = null;
  a.riders = [];
  // the pikeman it comes onto: knocked down
  const T = nearestMan(F, [a.p[0], a.p[2]]);
  if (T && T.d < 3) {
    fling(sim, T.m, { v: [vx * 0.3, 1, vz * 0.3], cause: 'push', stun: 2 });
    if (sim.ai?.damage) sim.ai.damage(T.m, 20);
  }
  w.events.push({ type: 'impaled', pos: a.p.slice(), time: now, name: m?.name ?? 'a horse' });
  F.impaled = (F.impaled ?? 0) + 1;
}

/** Horse archers: the loop round the target, shooting as they pass; the feigned retreat; at it once it breaks. */
function stepHorse(sim, F, dt, now) {
  const w = sim.world;
  const T = F.foe;
  const target = T ? T.c : F.targetPt ?? F.c;
  // (is it coming out at them? its pace towards the loop)
  let chasing = 0;
  if (T?.vel) {
    const ux = F.c[0] - T.c[0], uz = F.c[1] - T.c[1], L = Math.hypot(ux, uz) || 1;
    chasing = (T.vel[0] * ux + T.vel[1] * uz) / L;
  }
  stepHorseArchers(F, dt, { c: target, broken: !T && F.hadFoe, chasing });
  if (T) F.hadFoe = true;
  let cx = 0, cz = 0, n = 0;
  F.members.forEach((m, k) => {
    const a = F.horses?.[k];
    if (!a || a.dead || !m || m.dead || m.mount !== a) return;
    cx += a.p[0];
    cz += a.p[2];
    n++;
    let goal, gear;
    if (F.mode === 'close') {
      // at them: the nearest of whoever ran (their own AI: fleeing)
      const prey = nearestFleeing(w, F, a.p);
      goal = prey ? [prey.p[0], prey.p[2]] : target;
      gear = 4;
      if (prey && hd(prey.p, a.p) < 2.5 && now > (m.strikeT ?? -9) + 1.3) {
        m.strikeT = now;
        m.swingT = now;
        if (sim.ai?.damage) sim.ai.damage(prey, 35);
      }
    } else {
      const C = circleGoal(F, k, F.loopT, target);
      goal = C.p;
      const d = Math.hypot(goal[0] - a.p[0], goal[1] - a.p[2]);
      gear = d > 10 ? 4 : d > 4 ? 3 : 2;
    }
    const want = Math.atan2(goal[0] - a.p[0], goal[1] - a.p[2]);
    const turn = clamp(wrap(want - (a.yaw ?? 0)) * 2, -1, 1);
    rideHorse(sim, a, { gear, turn }, dt);
    // the bow: as he passes (the target on his left), or back over the rump on the way out
    if (T && F.mode !== 'close' && now > (m.bowCd ?? 0)) {
      const aim = nearestMan(T, [a.p[0], a.p[2]]);
      const how = aim ? bowShot([a.p[0], a.p[2]], a.yaw ?? 0, [aim.m.p[0], aim.m.p[2]], { min: 12, max: 75 }) : false;
      if (how && (how === 'left' || F.mode === 'feign' || simRandom() < 0.3)) {
        m.bowCd = now + 2.2 + simRandom() * 1.2 - F.drill * 0.6;
        m.bowT = now;
        m.bowBack = how === 'back';
        const at = aim.m.p;
        // (leading a moving man a little; the spread of a shot from a running horse)
        const lead = T.vel ? [T.vel[0] * aim.d / 50, T.vel[1] * aim.d / 50] : [0, 0];
        const spread = 0.6 + aim.d * 0.025 * (1.3 - F.drill);
        loose(sim, m, [a.p[0], a.p[1] + 2.1, a.p[2]], [at[0] + lead[0] + (simRandom() - 0.5) * spread, at[1] + 1.2, at[2] + lead[1] + (simRandom() - 0.5) * spread]);
        F.shots = (F.shots ?? 0) + 1;
        if (how === 'back') F.parthian = (F.parthian ?? 0) + 1;
      }
    }
  });
  if (n) F.c = [cx / n, cz / n];
}
function nearestFleeing(w, F, p) {
  let best = null, bd = 80;
  for (const e of w.enemies) {
    if (e.dead || e.side === F.side || e.mount || !e.fledFrom) continue;
    const d = hd(e.p, p);
    if (d < bd) (bd = d), (best = e);
  }
  return best;
}

/** Broken: its men run from the enemy (still ours: away at a run, stepBroken; the arrows still find them). */
function breakUp(sim, F, now) {
  const w = sim.world;
  (w.events ??= []).push({ type: 'formationBroken', pos: [F.c[0], 0, F.c[1]], time: now, name: F.name, kind: F.kind });
  emitSound(w, { pos: [F.c[0], 1.6, F.c[1]], loudness_dB: 88, kind: 'shout', source: F.members.find(standing) ?? null });
  for (const e of F.members) {
    if (!e || e.dead) continue;
    e.fledFrom = F.foe ? [F.foe.c[0], 0, F.foe.c[1]] : [F.c[0], 0, F.c[1]];
    e.state = 'flee';
    if (DRILLS[F.kind].foot) e.anim = 'run';
  }
}
/** A broken body of foot runs from the enemy (each man away, at a run); a broken troop of horse gallops off. */
function stepBroken(sim, F, dt, now) {
  const floorAt = sim.ai?.floorAt?.bind(sim.ai);
  const w = sim.world;
  F.members.forEach((e, k) => {
    if (!e || e.dead || e.thrown || e.stunnedUntil > now) return;
    const from = e.fledFrom ?? [F.c[0], 0, F.c[1]];
    if (!DRILLS[F.kind].foot) {
      const a = F.horses?.[k];
      if (!a || a.dead || e.mount !== a) return;
      const want = Math.atan2(a.p[0] - from[0], a.p[2] - from[2]);
      rideHorse(sim, a, { gear: 4, turn: clamp(wrap(want - (a.yaw ?? 0)) * 2, -1, 1) }, dt);
      return;
    }
    // (on foot: away from the enemy at a run, the way out of the world's edge kept)
    const dx = e.p[0] - from[0], dz = e.p[2] - from[2], L = Math.hypot(dx, dz) || 1;
    if (L > 70) return void ((e.moving = false), (e.anim = 'idle'), (e.speed = 0));
    const sp = 4.2 * dt;
    const nx = clamp(e.p[0] + (dx / L) * sp + Math.sin(k * 1.7) * 0.3 * dt, 1, w.size[0] - 1), nz = clamp(e.p[2] + (dz / L) * sp + Math.cos(k * 1.3) * 0.3 * dt, 1, w.size[2] - 1);
    const y = floorAt ? floorAt(nx, nz, e.p[1] + 0.7) : e.p[1];
    e.p = [nx, y ?? e.p[1], nz];
    e.yaw = Math.atan2(dx, dz);
    e.moving = true;
    e.speed = 4.2;
    e.anim = 'run';
    e.fled = true;
  });
}
