import { SPECIES } from '../files/creatures.js';
import { emitSound } from '../ai/perception.js';
import { envNow, defendAgainst, playerNow, senseNow, loudNoise, scare, move, turnTo, flee, inside, leapStep } from './animals.js';
import { simRandom } from './rng.js';
import { homeOf, wildThreat } from './animalLife.js';
import { pointInPolygon, randomInPoly } from '../ai/patrol.js';
import { compileRigForces } from './rigForces.js';
import { rigOf, builtinRigFile } from '../rig/rigFiles.js';
import GOAT from '../files/rules/goat.json' with { type: 'json' };
import HERD_RULES from '../files/rules/herds.json' with { type: 'json' };

/** A herd's alarm and flight (src/files/rules/herds.json, moved from here unchanged: WP-GROUPFLOW2). */
export const HERD = JSON.parse(JSON.stringify(HERD_RULES.herd));

/**
 * The hoofed animals and the fox (PLAN3 Z; library/models/animal.json kind 'ungulate' and 'fox'; drawn by
 * render/beasts.js): their days, their herds, their fears. Called from sim/animals.js think() on
 * each one's turn (its level of detail by distance as the others').
 *
 *  - A herd is the animals of one object, of its species (w.herds): red deer, a sounder of wild
 *    boar, horses, cattle, a flock of sheep. Its centre each step; a point in its range it drifts
 *    towards, renewed now and then (its leader's way): each grazes a step at a time, head down,
 *    mostly that way and back towards the others when it strays (herdR, its spread); walks on;
 *    looks up; lies down to rest (cattle chewing the cud, a horse dozing on its feet, a hind leg
 *    rested); a stag bellows; a boar roots, its snout in the ground. They keep a body's length
 *    apart.
 *  - Goats (WP-GOAT; their numbers src/files/rules/goat.json herd): they graze, but browse as much: to a shrub or a
 *    tree's low twigs (browseSpot), facing it, the head up in it, up on their hind legs for one out of reach
 *    (a.rear); and they climb: onto a rock, a wall's top, a ledge near them (climbSpot, leaping up what is in the way)
 *    to stand up there and look out, leaping down again when the herd moves on.
 *  - Their fear: of people (sight, smell with the wind, hearing: sim/animals.js sense), of a shot or
 *    a blast, of fire and smoke (sim/fear.js), of a wound. One frightened alarms the herd: the
 *    others take flight after it (a beat later the farther they are). They flee together: away from
 *    what frightened them, along the herd's own heading, back towards the others if strayed, a
 *    body's length apart; at a gallop while it is close, then a canter, a trot; at fleeTo they stop
 *    and turn to look back, heads up. Round what is in their way they step aside, and veer when
 *    stuck (no paths searched: their cost stays bounded with a herd in flight).
 *  - A boar charges (chargeAt, gore): cornered (its ways off blocked, or stuck in its flight with
 *    the man close), or come on suddenly at close quarters, or wounded with the man near. Head low,
 *    at a gallop at him; its tusks (you: hit; a man: hurt, knocked off his feet a moment); then it
 *    runs on past and off. Soldiers who see it coming shoot (sim/animals.js defendAgainst).
 *  - The fox: shy (it slips off to cover from people at fleeAt, as a cat hides); it hunts mice and
 *    rabbits: patrols its range at a trot, stops and listens, nose down; on a mouse it stalks in low
 *    and slow to ~2.5 m and makes its mousing jump, up and down onto it from above (it may have
 *    heard it come: it darts off, into its nest); a rabbit it stalks to ~8 m and rushes (it bolts,
 *    zigzagging, for cover). Caught, it is killed and eaten (gone); fed, the fox rests a while.
 *    A mouse or rabbit keeps away from a fox that is about (foxNear: one stalking it is seen only
 *    close, by chance).
 */
const TAU = Math.PI * 2;
const hd = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** The herd of an animal: the animals of its object, of its species (w.herds). */
export function herdOf(w, a) {
  const key = a.herdKey ?? (a.herdKey = `${a.owner ?? 'x'}:${a.species}`);
  const H = (w.herds ??= {});
  if (!H[key]) H[key] = { key, members: w.animals.filter((b) => !b.companion && `${b.owner ?? 'x'}:${b.species}` === key), t: null, centre: a.p.slice(), alarm: null, alert: null, goal: null, goalT: -1, fleeDir: null, n: 1 };
  return H[key];
}

/** Its centre, and the heading of those in flight (once a step for the whole herd). */
function herdNow(w, H, now) {
  if (H.t === now) return H;
  H.t = now;
  let x = 0, z = 0, n = 0, fx = 0, fz = 0, nf = 0;
  for (const b of H.members) {
    if (b.dead || b.rider) continue;
    x += b.p[0];
    z += b.p[2];
    n++;
    if (b.fear && (b.speed ?? 0) > 1) {
      fx += Math.sin(b.yaw ?? 0);
      fz += Math.cos(b.yaw ?? 0);
      nf++;
    }
  }
  if (n) H.centre = [x / n, H.centre[1], z / n];
  H.n = n;
  const L = Math.hypot(fx, fz);
  H.fleeDir = nf >= 1 && L > 0.3 * nf ? [fx / L, fz / L] : null;
  return H;
}

/** The herd alarmed by one of them: what frightened it, where it was, for how long. */
function alarm(H, from, a, now, calm) {
  if (H.alarm && now < H.alarm.until && now - H.alarm.t < 2) return;
  H.alarm = { from: from.slice(), at: a.p.slice(), t: now, until: now + calm };
}

/**
 * Has the herd grown used to this noise: the same loud noise again and again from the same place
 * (a catapult loosing, a quarry, a range), heard more than twice in five minutes, and not close
 * (8 m)? Then it only looks up.
 */
function usedTo(H, boom, now) {
  const L = (H.booms ??= []);
  let e = L.find((b) => Math.hypot(b.p[0] - boom.p[0], b.p[2] - boom.p[2]) < 6);
  if (!e) L.push((e = { p: boom.p.slice(), n: 0, last: -99, first: now }));
  if (now - e.last > 1) {
    if (now - e.last > 300) e.n = 0;
    e.n++;
  }
  e.last = now;
  if (L.length > 8) L.shift();
  return e.n > 2 && boom.d > 8;
}

/** Towards goal, stepping aside round what is in the way (no path searched: bounded, a herd in flight). */
function beastMove(sim, a, goal, speed, dt, S) {
  const f = a.fear;
  a.fear = null;
  a.fleeing = !!f; // (a water-shy one in flight goes along the bank: sim/waterShy.js)
  move(sim, a, goal, speed, dt, S);
  a.fleeing = false;
  a.fear = f;
}

/** The body a round meets (sim/fear.js rayAnimal): its middle, at its height. */
function bodyOf(a, S) {
  const h = S.shoulder * 0.72 * (a.size ?? 1);
  a.bodyH = h;
  a.bodyC = [a.p[0], a.p[1] + h, a.p[2]];
}

/* ─────────────────────────────── the herds ─────────────────────────────── */

export function herdThink(sim, a, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  a.rear = false; // (up on its hind legs only while browsing so: herdLife)
  const H = herdNow(w, herdOf(w, a), now);
  bodyOf(a, S);
  if (a.leap) return leapStep(sim, a, S, dt), (a.anim = 'jump');
  if (a.charge) return chargeStep(sim, a, S, dt);
  const fresh = !a.seen || now - a.seen.t > 4; // (a man not noticed till now)
  const t = senseNow(sim, a);
  const boom = loudNoise(sim, a);
  if (boom && !usedTo(H, boom, now)) {
    scare(a, boom.p, now, S.calm * 1.5);
    alarm(H, boom.p, a, now, S.calm * 1.5);
  } else if (boom) H.alert = { p: boom.p.slice(), until: now + 3 };
  const env = envNow(sim, a, S);
  if (env) {
    scare(a, env.p, now, env.calm);
    alarm(H, env.p, a, now, env.calm);
  }
  // a wolf pack on the hunt (sim/animalLife.js): the herd runs from it
  const wolf = wildThreat(sim, a, S);
  if (wolf) {
    scare(a, wolf.p, now, S.calm);
    alarm(H, wolf.p, a, now, S.calm);
  }
  // a wound: off (a boar at the man who did it, if he is near)
  if ((a.hurtT ?? -9) > (a.hurtSeen ?? -9)) {
    a.hurtSeen = a.hurtT;
    if (S.chargeAt && t && t.d < 30 && now - (a.charged ?? -99) > 6) return startCharge(sim, a, S, t.man, 'wounded');
    const from = a.hurtFrom ?? t?.man.p ?? [a.p[0] + 1, a.p[1], a.p[2]];
    scare(a, from, now, S.calm * 2);
    alarm(H, from, a, now, S.calm * 2);
  }
  if (t) {
    a.seen = { p: t.man.p.slice(), t: now };
    // (a man riding one of its own kind, a knight on his horse past the horses: let come near, fled only at riderFleeAt; WP-FIX5)
    const fleeAt = t.man.mount?.species === a.species && S.riderFleeAt != null ? S.riderFleeAt : S.fleeAt;
    if (t.d < fleeAt || (a.fear && t.d < S.alertAt)) {
      // a boar come on suddenly at close quarters, or with no way off: it charges
      if (S.chargeAt && t.d < S.chargeAt && now - (a.charged ?? -99) > 20 && ((fresh && !a.fear) || cornered(sim, a, t.man))) return startCharge(sim, a, S, t.man, 'cornered');
      scare(a, t.man.p, now, S.calm);
      alarm(H, t.man.p, a, now, S.calm);
    } else if (t.d < S.alertAt && !a.fear) {
      if (!a.alert) a.alert = { start: now };
      a.alert.until = now + HERD.alertHold;
      a.alert.man = t.man;
      H.alert = { p: t.man.p.slice(), until: now + HERD.herdLook };
    }
  }
  // the others' flight: a beat later the farther off they are
  const A = H.alarm;
  if (A && now < A.until && !a.fear && hd(a.p, A.at) < HERD.reach && now >= A.t + HERD.beat + hd(a.p, A.at) / HERD.spread) scare(a, A.from, now, A.until - now);
  if (a.fear && now < a.fear.until) return herdFlee(sim, a, S, H, dt, t);
  a.fear = null;
  if (a.alert && now < a.alert.until) return herdAlert(sim, a, S, H, dt, a.alert.man.p);
  a.alert = null;
  // (one of them has seen something: the others look up, that way)
  if (H.alert && now < H.alert.until) return herdAlert(sim, a, S, H, dt, H.alert.p);
  herdLife(sim, a, S, H, dt);
}

/** Can it not get away from him: the ground away from him blocked straight on and to either side? */
function cornered(sim, a, man) {
  const ai = sim.ai;
  if (!ai?.floorAt) return false;
  const S = SPECIES[a.species];
  const dx = a.p[0] - man.p[0], dz = a.p[2] - man.p[2], L = Math.hypot(dx, dz) || 1;
  const head = Math.atan2(dx / L, dz / L);
  const clear = Math.min(0.45, S.shoulder * 0.7);
  const step = S.step ?? 0.3;
  for (const turn of [0, 0.7, -0.7]) {
    const x = a.p[0] + Math.sin(head + turn) * 1.6, z = a.p[2] + Math.cos(head + turn) * 1.6;
    const fy = ai.floorAt(x, z, a.p[1] + step + 0.05);
    if (fy != null && fy - a.p[1] <= step && !(ai.solidAt && ai.solidAt(x, fy + clear, z))) return false;
  }
  return true;
}

/** Fleeing as a herd. */
function herdFlee(sim, a, S, H, dt, t) {
  const w = sim.world;
  const now = w.time ?? 0;
  const F = a.fear;
  const sz = a.size ?? 1;
  const from = F.from;
  const dx = a.p[0] - from[0], dz = a.p[2] - from[2];
  const dist = Math.hypot(dx, dz) || 1e-3;
  let ax = dx / dist, az = dz / dist;
  if (F.turn) {
    const c = Math.cos(F.turn), s = Math.sin(F.turn);
    [ax, az] = [ax * c + az * s, -ax * s + az * c];
  }
  // with the herd: along its heading in flight, back towards the others if strayed, a length apart
  if (H.fleeDir) (ax += H.fleeDir[0] * 0.9), (az += H.fleeDir[1] * 0.9);
  const R = S.herdR * sz;
  const cx = H.centre[0] - a.p[0], cz = H.centre[2] - a.p[2], cd = Math.hypot(cx, cz);
  if (cd > R) {
    const k = Math.min(1, (cd - R) / R) * 0.8;
    ax += (cx / cd) * k;
    az += (cz / cd) * k;
  }
  const [sx, sz2] = apart(a, S, H);
  ax += sx;
  az += sz2;
  // (not into the place's edge, where they piled up: turned along it, back into the open)
  const [ex, ez] = edgeAway(sim.world, a.p, 12);
  ax += ex * 1.6;
  az += ez * 1.6;
  const L = Math.hypot(ax, az) || 1;
  ax /= L;
  az /= L;
  if (dist > (a.groupBehaviour?.flee?.to ?? S.fleeTo)) {
    // far enough: it stops, turns and looks back, head up
    a.yaw = turnTo(a.yaw ?? 0, Math.atan2(-dx, -dz), dt * 2);
    a.anim = 'alert';
    return;
  }
  const G = S.gaits;
  const sp = dist < (a.groupBehaviour?.flee?.at ?? S.fleeAt) * HERD.gallopAt ? G.run : dist < (a.groupBehaviour?.flee?.to ?? S.fleeTo) * HERD.canterAt ? G.canter : G.trot;
  const g = inside(w, a.p[0] + ax * 4, a.p[2] + az * 4, 3);
  beastMove(sim, a, [g[0], a.p[1], g[1]], sp, dt, S);
  if (a.leap) return;
  a.anim = 'move';
  if ((a.speed ?? 0) < sp * 0.2) F.stuck = (F.stuck ?? 0) + dt;
  else F.stuck = Math.max(0, (F.stuck ?? 0) - dt);
  if (F.stuck > 0.8) {
    // stuck: a boar turns on the man close behind it; the others veer off
    if (S.chargeAt && t && t.d < S.chargeAt * 2 && now - (a.charged ?? -99) > 20) return startCharge(sim, a, S, t.man, 'cornered');
    F.turn = (F.turn ?? 0) + ((a.seed ?? 0.5) > 0.5 ? 1 : -1) * 0.9;
    F.stuck = 0;
  }
}

/** Away from the place's edges within m metres: [x, z] (0 at m, 1 at the edge). */
export function edgeAway(w, p, m = 12) {
  const [sx, , sz] = w.size ?? [1e9, 0, 1e9];
  const k = (d) => Math.max(0, 1 - d / m);
  return [k(p[0]) - k(sx - p[0]), k(p[2]) - k(sz - p[2])];
}

/** Away from the others closer than a body's length: [x, z]. */
function apart(a, S, H) {
  const r = S.shoulder * 1.5 * (a.size ?? 1);
  let x = 0, z = 0;
  for (const b of H.members) {
    if (b === a || b.dead) continue;
    const dx = a.p[0] - b.p[0], dz = a.p[2] - b.p[2];
    const d = Math.hypot(dx, dz);
    if (d < r && d > 1e-4) {
      x += (dx / d) * (1 - d / r) * 1.5;
      z += (dz / d) * (1 - d / r) * 1.5;
    }
  }
  return [x, z];
}

/** Something seen, not yet close: head up, ears to it, facing it; a sheep closes in on the others. */
function herdAlert(sim, a, S, H, dt, p) {
  a.yaw = turnTo(a.yaw ?? 0, Math.atan2(p[0] - a.p[0], p[2] - a.p[2]), dt * 2.5);
  a.anim = 'alert';
  if (a.species === 'sheep' && hd(a.p, H.centre) > S.herdR * 0.5) {
    beastMove(sim, a, H.centre, S.gaits.walk, dt, S);
    a.anim = 'move';
  }
  if (!a.alert?.snorted && a.alert && (a.species === 'horse' || a.species === 'deer' || S.trumpets) && (sim.world.time ?? 0) - a.alert.start > 1) {
    a.alert.snorted = true;
    emitSound(sim.world, { pos: [a.p[0], a.p[1] + S.shoulder, a.p[2]], loudness_dB: S.trumpets ? 100 : 72, kind: a.species === 'deer' ? 'bark' : S.trumpets ? 'trumpet' : 'snort', source: a });
    if (S.trumpets) (sim.world.events ??= []).push({ type: 'trumpet', pos: a.p.slice(), time: sim.world.time ?? 0, name: a.species });
  }
  // (an elephant: ears spread, trunk up, trumpeting a moment)
  if (S.trumpets && a.alert && (sim.world.time ?? 0) - a.alert.start < 3) a.anim = 'trumpet';
}

/** The herd's home as a place in the world (its outline, [[x, z]…]: ai/placeAreas.js linkPlaces), or null (its range round home; its winter grazing). */
function placeOf(a, H, home) {
  const lead = H.members[0] ?? a;
  const HA = lead.homeArea ?? a.homeArea;
  return HA?.length >= 3 && home === (H.members[0]?.home ?? a.p) ? HA : null;
}

/** Its day in the herd. */
function herdLife(sim, a, S, H, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  // the herd's drift: a point in its range, renewed now and then
  if (!H.goal || now > H.goalT) {
    // (its home, or in winter its winter grazing: sim/animalLife.js homeOf)
    const home = homeOf(sim, a, H);
    // (a placed group's home a place in the world: a spot in its outline, ai/placeAreas.js; not in its winter grazing)
    const HA = placeOf(a, H, home);
    const ang = simRandom() * TAU, r = Math.sqrt(simRandom()) * (a.range ?? 12) * 0.8;
    if (HA) {
      const [x, z] = randomInPoly(HA, simRandom);
      H.goal = [x, home[1], z];
    } else H.goal = [home[0] + Math.cos(ang) * r, home[1], home[2] + Math.sin(ang) * r];
    H.goalT = now + (a.groupBehaviour?.graze?.moveOn ?? (40 + simRandom() * 60)); // (a placed group's grazing: its own moveOn: ai/groups.js)
    // (its cue rules for moving on (ai/groups.js behaviour.cues): the renderer plays them)
    for (const c of (a.groupBehaviour?.cues ?? []).filter((q) => q.on !== false && q.event === 'moveOn')) {
      const by = c.who === 'random' ? H.members[Math.floor(simRandom() * H.members.length)] : c.who === 'all' ? H.members : [H.members[0] ?? a];
      for (const b of (Array.isArray(by) ? by : [by])) if (b) (w.events ??= []).push({ type: 'groupCue', cue: c, by: b, pos: b.p?.slice(), time: now });
    }
  }
  if (!a.act || now >= a.act.until) a.act = nextAct(sim, a, S, H, now);
  const A = a.act;
  if (A.goal) {
    if (hd(A.goal, a.p) > 0.3) {
      beastMove(sim, a, A.goal, A.speed, dt, S);
      if (a.leap) return;
      a.anim = A.moving ?? 'move';
      if ((a.speed ?? 0) < 0.02) A.stuck = (A.stuck ?? 0) + dt;
      if ((A.stuck ?? 0) > 2) A.goal = null;
      return;
    }
    A.goal = null;
    A.until = Math.min(A.until, now + (A.stay ?? 4));
  }
  a.anim = A.then ?? 'stand';
  // (a goat at its shrub: facing the twig, up on its hind legs for one out of reach)
  if (A.face) a.yaw = turnTo(a.yaw ?? 0, Math.atan2(A.face[0] - a.p[0], A.face[2] - a.p[2]), dt * 3);
  a.rear = A.then === 'browse' && !!A.rear;
  if (A.then === 'trumpet' && !A.called) {
    A.called = true;
    emitSound(w, { pos: [a.p[0], a.p[1] + S.shoulder, a.p[2]], loudness_dB: 100, kind: 'trumpet', source: a });
    (w.events ??= []).push({ type: 'trumpet', pos: a.p.slice(), time: now, name: a.species });
  }
  if (A.then === 'call' && !A.called) {
    // a stag's bellow (its roar in the rut): heard far off
    A.called = true;
    emitSound(w, { pos: [a.p[0], a.p[1] + S.shoulder * 1.2, a.p[2]], loudness_dB: 96, kind: 'bellow', source: a });
    (w.events ??= []).push({ type: 'wildCall', call: 'roar', pos: [a.p[0], a.p[1] + S.shoulder * 1.2, a.p[2]], time: now, seed: a.seed ?? 0.5 }); // (heard: audio/forestSounds.js)
  }
}

function nextAct(sim, a, S, H, now) {
  const R = simRandom();
  const G = S.gaits;
  const sz = a.size ?? 1;
  const R0 = S.herdR * sz;
  const toC = hd(a.p, H.centre);
  if (H.n > 1 && toC > R0 * 1.5) {
    // strayed: back to the others
    const ang = simRandom() * TAU, r = simRandom() * R0 * 0.4;
    return { kind: 'rejoin', goal: [H.centre[0] + Math.cos(ang) * r, a.p[1], H.centre[2] + Math.sin(ang) * r], speed: toC > R0 * 4 ? G.trot : G.walk, then: 'graze', stay: 5, until: now + 30 };
  }
  // a step mostly the herd's way (its drift), the separation from the others in it
  const gx = H.goal[0] - a.p[0], gz = H.goal[2] - a.p[2], gL = Math.hypot(gx, gz);
  const [sx, szz] = apart(a, S, H);
  // (driven off its ground (a fright, a flight): it makes its way back, walking, before it grazes on)
  const home = homeOf(sim, a, H);
  const HA = placeOf(a, H, home);
  const away = HA ? !pointInPolygon(HA, H.centre[0], H.centre[2]) : hd(H.centre, home) > (a.range ?? 12) * 0.9;
  const bias = away ? 2.5 : 0.9;
  const [ex, ez] = edgeAway(sim.world, a.p, 6);
  const stepTo = (k) => {
    const ang = simRandom() * TAU;
    let x = Math.cos(ang) + (gL > 2 ? (gx / gL) * bias : 0) + sx + ex, z = Math.sin(ang) + (gL > 2 ? (gz / gL) * bias : 0) + szz + ez;
    const L = Math.hypot(x, z) || 1;
    const p = inside(sim.world, a.p[0] + (x / L) * k, a.p[2] + (z / L) * k, 2);
    return [p[0], a.p[1], p[1]];
  };
  const sp = a.species;
  if (away && R < 0.75) return { kind: 'walk', goal: stepTo(3 + simRandom() * 3), speed: G.walk, then: 'stand', stay: 1, until: now + 20 };
  // (by the clock, sim/animalLife.js: a stag roars in the rut; at dawn and dusk they graze the most; a young one keeps to its mother)
  const L = a.life;
  if (L?.rut && a.male && sp === 'deer' && R < 0.3) return { kind: 'call', then: 'call', until: now + 3.5 };
  if (a.young && a.mother && !a.mother.dead && hd(a.p, a.mother.p) > 2.5) return { kind: 'rejoin', goal: [a.mother.p[0] + 0.8, a.p[1], a.mother.p[2] + 0.5], speed: G.trot, then: 'stand', stay: 1, until: now + 6 };
  if (L && L.graze > 0.6 && R < 0.75 && sp !== 'boar') return { kind: 'graze', goal: stepTo(0.5 + simRandom() * 1.5), speed: G.walk * 0.35, moving: 'graze', then: 'graze', stay: 6 + simRandom() * 10, until: now + 25 };
  if (sp === 'goat') {
    const g = goatAct(sim, a, S, now, R, stepTo);
    if (g) return g;
  }
  if (sp === 'boar') {
    if (R < 0.55) return { kind: 'root', goal: stepTo(0.6 + simRandom() * 1.6), speed: G.walk * 0.35, moving: 'root', then: 'root', stay: 6 + simRandom() * 10, until: now + 25 };
    if (R < 0.72) return { kind: 'walk', goal: stepTo(3 + simRandom() * 5), speed: G.walk, then: 'stand', stay: 2, until: now + 20 };
    if (R < 0.82) return { kind: 'look', then: 'look', until: now + 2 + simRandom() * 3 };
    return { kind: 'rest', then: 'lie', until: now + 20 + simRandom() * 30 };
  }
  if (R < 0.55) return { kind: 'graze', goal: stepTo(0.5 + simRandom() * 1.5), speed: G.walk * 0.35, moving: 'graze', then: 'graze', stay: 6 + simRandom() * 10, until: now + 25 };
  if (R < 0.7) return { kind: 'walk', goal: stepTo(2.5 + simRandom() * 4), speed: G.walk, then: 'stand', stay: 2, until: now + 20 };
  if (R < 0.8) return { kind: 'look', then: 'look', until: now + 2 + simRandom() * 3 };
  if (R < 0.92) {
    if (sp === 'horse' || sp === 'elephant') return { kind: 'doze', then: 'doze', until: now + 15 + simRandom() * 25 };
    return { kind: 'rest', then: sp === 'cattle' ? 'ruminate' : 'lie', until: now + (sp === 'deer' ? 15 : 25) + simRandom() * 30 };
  }
  if (sp === 'deer' && a.male) return { kind: 'call', then: 'call', until: now + 3.5 };
  if (S.trumpets && simRandom() < 0.5) return { kind: 'trumpet', then: 'trumpet', until: now + 2.5 };
  return { kind: 'graze', then: 'graze', until: now + 4 + simRandom() * 6 };
}

/* ─────────────────────────────── a goat's browsing and climbing ─────────────────────────────── */

const GH = GOAT.herd;
const lerpR = ([lo, hi]) => lo + simRandom() * (hi - lo);

/**
 * A goat's act at ease (src/files/rules/goat.json herd), or null for the herd's others (a walk, a look, a rest): R its
 * roll (0..1), stepTo(k) a step of k m the herd's way.
 */
function goatAct(sim, a, S, now, R, stepTo) {
  if (R < GH.browse) {
    const b = browseSpot(sim.world, a, S, simRandom() < GH.rear);
    if (b) return { kind: 'browse', goal: b.stand, speed: S.gaits.walk, then: 'browse', face: b.at, rear: b.rear, stay: lerpR(GH.browseStay), until: now + 40 };
  } else if (R < GH.browse + GH.climb) {
    const p = climbSpot(sim, a, S);
    if (p) return { kind: 'climb', goal: p, speed: S.gaits.walk, then: 'look', stay: lerpR(GH.perch), until: now + 45 };
  } else if (R < GH.browse + GH.climb + GH.graze) return { kind: 'graze', goal: stepTo(0.5 + simRandom() * 1.5), speed: S.gaits.walk * 0.35, moving: 'graze', then: 'graze', stay: 6 + simRandom() * 10, until: now + 25 };
  return null;
}

/**
 * A twig a goat can browse: of the nearest shrub or tree (w.trees) within browseR m whose foot is where it stands, from
 * browseLow m over the ground up to reach × its shoulder (on its four feet) or, high (it rears), up to reachUp × it;
 * the lowest one in reach, or the highest when it would rear. → { at (the twig), stand (where it stands, standOff ×
 * its shoulder back from it towards the goat), rear } or null.
 */
export function browseSpot(w, a, S, high = false) {
  const sh = S.shoulder * (a.size ?? 1);
  let best = null;
  for (const t of w.trees ?? []) {
    if (t.burnt || !t.segs?.length) continue;
    const foot = t.segs[0].a;
    const d = Math.hypot(foot[0] - a.p[0], foot[2] - a.p[2]);
    if (d > GH.browseR || Math.abs(foot[1] - a.p[1]) > 1 || (best && d > best.d)) continue;
    let twig = null;
    for (const s of t.segs) {
      if (s.trunk && t.kind !== 'shrub') continue;
      const p = s.b[1] < s.a[1] ? s.b : s.a;
      const h = p[1] - foot[1];
      if (h < GH.browseLow || h > GH.reachUp * sh) continue;
      if (!twig || (high ? h > twig.h : h < twig.h)) twig = { h, p };
    }
    if (!twig) continue;
    const dx = a.p[0] - twig.p[0], dz = a.p[2] - twig.p[2], L = Math.hypot(dx, dz) || 1;
    const off = GH.standOff * sh;
    best = { d, at: twig.p.slice(), stand: [twig.p[0] + (dx / L) * off, a.p[1], twig.p[2] + (dz / L) * off], rear: twig.h > GH.reach * sh };
  }
  return best;
}

/**
 * Somewhere higher near a goat to climb onto and stand on (a rock, a wall's top, a ledge): climbMin to climbUp m over
 * where it stands, within climbR m, its top clear (sim.ai: floorAt, solidAt); looked for in rings climbStep m apart (a
 * look every climbStep m round each, from a random start), the highest found. → its top [x, y, z] or null.
 */
export function climbSpot(sim, a, S) {
  const fl = sim.ai?.floorAt;
  if (!fl) return null;
  let best = null;
  const st = GH.climbStep, turn = simRandom() * TAU;
  for (let r = st; r <= GH.climbR + 1e-9; r += st) {
    const n = Math.max(6, Math.ceil((TAU * r) / st));
    for (let k = 0; k < n; k++) {
      const ang = turn + (k / n) * TAU;
      const [x, z] = inside(sim.world, a.p[0] + Math.cos(ang) * r, a.p[2] + Math.sin(ang) * r, 2);
      const fy = fl.call(sim.ai, x, z, a.p[1] + GH.climbUp + 0.2);
      if (fy == null) continue;
      const up = fy - a.p[1];
      if (up < GH.climbMin || up > GH.climbUp || sim.ai.solidAt?.(x, fy + Math.min(0.45, S.shoulder * 0.7), z)) continue;
      if (!best || fy > best[1]) best = [x, fy, z];
    }
  }
  return best;
}

/* ─────────────────────────────── a boar's charge ─────────────────────────────── */

/**
 * Its gore from the beasts' rig file (FEAT-201: public/examples/rigs/beasts.rig.json, its tusks' contact and its gore
 * clip; sim/rigForces.js): how far ahead its tusks reach (the contact's at, at its size), the margin more the man may
 * be, the harm, the man's stun, the zone of a hit on you. The file's own, else the built-in (one without them).
 */
export const GORE = (() => {
  const r = rigOf('beasts');
  const R = compileRigForces(r.contacts?.tusks ? r : builtinRigFile('beasts').rigs.beasts);
  const T = R.clips.gore.tracks[0];
  return { contact: R.contacts[T.ci], track: T, reach: R.contacts[T.ci].at[2], margin: T.margin ?? 0.4, harm: T.harm, stun: T.stun ?? 1.2, zone: T.zone ?? 'legs' };
})();

function startCharge(sim, a, S, man, why) {
  const w = sim.world;
  const now = w.time ?? 0;
  a.charge = { man, t0: now, why, stuck: 0 };
  a.fear = null;
  a.alert = null;
  a.act = null;
  emitSound(w, { pos: [a.p[0], a.p[1] + S.shoulder, a.p[2]], loudness_dB: 90, kind: 'squeal', source: a });
  (w.events ??= []).push({ type: 'animalCharge', pos: a.p.slice(), time: now, name: a.species, why });
  return chargeStep(sim, a, S, 0);
}

function chargeStep(sim, a, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  const C = a.charge;
  const m = C.man.isPlayer ? playerNow(sim) ?? C.man : C.man;
  const end = () => {
    a.charge = null;
    a.charged = now;
    scare(a, m.p, now, S.calm);
  };
  if (m.dead || now - C.t0 > 5) return end();
  const d = hd(a.p, m.p);
  defendAgainst(sim, a, m);
  if (d < GORE.reach * (a.size ?? 1) + GORE.margin) {
    // its tusks (the rig file's gore): you hit; a man hurt and knocked off his feet a moment
    const harm = GORE.harm ?? S.gore ?? 20;
    if (m.isPlayer) (w.playerHits ??= []).push({ zone: GORE.zone, time: now, from: a.p.slice(), weapon: 'gore' });
    else {
      if (sim.ai?.damage) sim.ai.damage(m, harm);
      else m.health = (m.health ?? 100) - harm;
      m.stunnedUntil = Math.max(m.stunnedUntil ?? 0, now + GORE.stun);
    }
    (w.events ??= []).push({ type: 'animalGore', pos: a.p.slice(), time: now, name: a.species });
    a.anim = 'gore';
    return end();
  }
  beastMove(sim, a, m.p, S.gaits.run * 0.95, dt, S);
  if (a.leap) return;
  a.anim = 'charge';
  if (dt > 0 && (a.speed ?? 0) < 0.3) C.stuck += dt;
  if (C.stuck > 1) end();
}

/* ─────────────────────────────── the fox ─────────────────────────────── */

const PREY = new Set(['mouse', 'rabbit']);

export function foxThink(sim, a, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  bodyOf(a, S);
  if (a.leap) {
    leapStep(sim, a, S, dt);
    if (!a.leap && a.pounce) pounceLand(sim, a);
    return;
  }
  const t = senseNow(sim, a);
  const boom = loudNoise(sim, a);
  if (boom) scare(a, boom.p, now, S.calm * 1.5);
  const env = envNow(sim, a, S);
  if (env) scare(a, env.p, now, env.calm);
  if ((a.hurtT ?? -9) > (a.hurtSeen ?? -9)) {
    a.hurtSeen = a.hurtT;
    scare(a, a.hurtFrom ?? t?.man.p ?? [a.p[0] + 1, a.p[1], a.p[2]], now, S.calm * 2);
  }
  if (t) {
    a.seen = { p: t.man.p.slice(), t: now };
    if (t.d < S.fleeAt || (a.fear && t.d < S.alertAt)) scare(a, t.man.p, now, S.calm);
    else if (t.d < S.alertAt && !a.fear) {
      if (!a.alert) a.alert = { start: now };
      a.alert.until = now + 4;
      a.alert.man = t.man;
    }
  }
  if (a.fear && now < a.fear.until) {
    // shy: off to cover, there crouched, watching (sim/animals.js flee)
    a.hunt = null;
    a.meal = null;
    return flee(sim, a, S, dt, t);
  }
  a.fear = null;
  if (a.alert && now < a.alert.until) {
    a.yaw = turnTo(a.yaw ?? 0, Math.atan2(a.alert.man.p[0] - a.p[0], a.alert.man.p[2] - a.p[2]), dt * 3);
    a.anim = 'alert';
    return;
  }
  a.alert = null;
  if (a.meal) return eatStep(sim, a, S, dt);
  if (foxHunt(sim, a, S, dt)) return;
  foxIdle(sim, a, S, dt);
}

/** The foxes of the world (once a step). */
function foxesOf(w, now) {
  if (w.foxesT !== now) {
    w.foxesT = now;
    w.foxes = w.animals.filter((b) => !b.dead && SPECIES[b.species]?.kind === 'fox');
  }
  return w.foxes;
}

/**
 * A fox a mouse or a rabbit is aware of: one about within its fleeing distance; one hunting it
 * rushing at it; one stalking it only close, and only by chance; a mousing jump heard (by chance,
 * decided as it leaps). Or null.
 */
export function foxNear(sim, a, S) {
  const w = sim.world;
  const foxes = foxesOf(w, w.time ?? 0);
  for (const f of foxes) {
    const d = hd(a.p, f.p);
    if (d > S.alertAt) continue;
    const H = f.hunt;
    if (H?.prey === a) {
      if (H.mode === 'pounce') {
        if (H.heard) return f;
        continue;
      }
      if (H.mode === 'stalk') {
        if (d < S.fleeAt * 0.4 && (H.seenRoll ??= simRandom()) < 0.3) return f;
        continue;
      }
      return f;
    }
    if (d < S.fleeAt && !f.fear) return f;
  }
  return null;
}

/** Its hunt: true while it is on one. */
function foxHunt(sim, a, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  if (now < (a.fedUntil ?? -1)) return false; // (fed: a rest)
  let H = a.hunt;
  if (H && (H.prey.dead || H.prey.hidden || H.prey.tree || now > H.until)) H = a.hunt = null; // (lost: into its nest, up a tree)
  if (!H) {
    if (a.preyT != null && now - a.preyT < 0.5 && now >= a.preyT) return false;
    a.preyT = now;
    let best = null;
    for (const b of w.animals) {
      if (b.dead || b.hidden || b.tree || !PREY.has(SPECIES[b.species]?.kind)) continue;
      const d = hd(a.p, b.p);
      if (d < 22 && Math.abs(b.p[1] - a.p[1]) < 1.5 && (!best || d < best.d)) best = { b, d };
    }
    if (!best) return false;
    H = a.hunt = { prey: best.b, start: now, until: now + 45, mode: 'stalk' };
  }
  const P = H.prey;
  const d = hd(a.p, P.p);
  const mouse = SPECIES[P.species].kind === 'mouse';
  if (mouse) {
    if (d > 2.6) {
      beastMove(sim, a, P.p, S.gaits.walk * 0.6, dt, S);
      a.anim = 'stalk';
      return true;
    }
    // the mousing jump: up and down onto it from above, where it was
    H.mode = 'pounce';
    H.heard = simRandom() < 0.45;
    a.pounce = P;
    a.leap = { from: a.p.slice(), to: [P.p[0], P.p[1], P.p[2]], t: 0, T: 0.6, h: 0.9, kind: 'pounce' };
    leapStep(sim, a, S, dt);
    return true;
  }
  // a rabbit: in close, then a rush
  if (H.mode === 'stalk' && d > 8) {
    beastMove(sim, a, P.p, S.gaits.walk * 0.7, dt, S);
    a.anim = 'stalk';
    return true;
  }
  if (H.mode !== 'rush') (H.mode = 'rush'), (H.rushT = now);
  if (d < 0.5) return kill(sim, a, P), true;
  if (now - H.rushT > 6) {
    // got away: given up, a while
    a.hunt = null;
    a.fedUntil = now + 20;
    return false;
  }
  beastMove(sim, a, P.p, S.gaits.run, dt, S);
  a.anim = 'move';
  return true;
}

/** Down from its mousing jump: on it (caught), or it has gone. */
function pounceLand(sim, a) {
  const now = sim.world.time ?? 0;
  const P = a.pounce;
  a.pounce = null;
  if (a.hunt) a.hunt.mode = 'stalk';
  if (P && !P.dead && !P.hidden && hd(a.p, P.p) < 0.45) return kill(sim, a, P);
  a.hunt = null;
  a.misses = (a.misses ?? 0) + 1;
  a.act = { kind: 'miss', then: 'sniff', until: now + 1.5 + simRandom() * 2 };
}

function kill(sim, a, P) {
  const w = sim.world;
  const now = w.time ?? 0;
  P.dead = true;
  P.health = 0;
  P.anim = 'lie';
  P.speed = 0;
  a.meal = { prey: P, until: now + 15 + simRandom() * 10 };
  a.hunt = null;
  a.catches = (a.catches ?? 0) + 1;
  (w.events ??= []).push({ type: 'animalCaught', pos: P.p.slice(), time: now, name: a.species, prey: P.species });
}

/** At its kill, eating; then it is gone, and the fox rests a while. */
function eatStep(sim, a, S, dt) {
  const now = sim.world.time ?? 0;
  const M = a.meal;
  const P = M.prey;
  if (hd(a.p, P.p) > 0.35) {
    beastMove(sim, a, P.p, S.gaits.walk, dt, S);
    a.anim = 'move';
    return;
  }
  a.yaw = turnTo(a.yaw ?? 0, Math.atan2(P.p[0] - a.p[0], P.p[2] - a.p[2]), dt * 3);
  a.anim = 'eat';
  if (now >= M.until) {
    P.hidden = true;
    P.eaten = true;
    a.meal = null;
    a.fedUntil = now + 60 + simRandom() * 60;
  }
}

/** Unhunting: about its range at a trot, nose down, listening; sitting; curled up asleep. */
function foxIdle(sim, a, S, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  if (!a.act || now >= a.act.until) {
    // (out on a round first, and again after each stop: a listen, a sit, a sleep, a missed pounce;
    // not one still spell after another, a fox lying where it was put for a minute)
    const R = !a.act || a.act.kind !== 'patrol' ? 0 : simRandom();
    const home = a.home ?? a.p;
    const range = a.range ?? 12;
    const ang = simRandom() * TAU, r = Math.sqrt(simRandom()) * range;
    const g = inside(w, home[0] + Math.cos(ang) * r, home[2] + Math.sin(ang) * r, 2);
    a.act =
      R < 0.45 ? { kind: 'patrol', goal: [g[0], a.p[1], g[1]], speed: S.gaits.trot * 0.8, then: 'sniff', stay: 2 + simRandom() * 3, until: now + 30 }
      : R < 0.62 ? { kind: 'listen', then: 'sniff', until: now + 3 + simRandom() * 4 }
      : R < 0.78 ? { kind: 'sit', then: 'sit', until: now + 4 + simRandom() * 8 }
      : { kind: 'rest', then: 'lie', until: now + 15 + simRandom() * 25 };
  }
  const A = a.act;
  if (A.goal) {
    if (hd(A.goal, a.p) > 0.3) {
      beastMove(sim, a, A.goal, A.speed, dt, S);
      if (a.leap) return;
      a.anim = 'move';
      if ((a.speed ?? 0) < 0.02) A.stuck = (A.stuck ?? 0) + dt;
      if ((A.stuck ?? 0) > 2) A.goal = null;
      return;
    }
    A.goal = null;
    A.until = Math.min(A.until, now + (A.stay ?? 3));
  }
  a.anim = A.then ?? 'stand';
}
