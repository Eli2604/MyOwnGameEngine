import { trunkAt } from './giantSpider.js';
import { canopyOf } from './monkeys.js';
import { fireNear } from './fear.js';
import { emitSound } from '../ai/perception.js';
import { shyStep, dryGoal, dryWay, depthAt } from './waterShy.js';
import { parkMiller } from './rng.js';
import { idCounter } from './ids.js';
import { beastFoot, trackFeet, stampBody } from './groundMarks.js';
import APE_RULES from '../files/rules/apes.json' with { type: 'json' };
import { flowHost, flowDriver } from './flowHost.js';

/**
 * Great apes (library/models/apes.json: a troop where it lives; drawn by render/apes.js): gorillas (and
 * chimpanzees), on the ground, a troop that follows its silverback (w.apes; w.apeTroops).
 *
 * The troop. A silverback, females, a blackback in a big troop, the young. The silverback leads:
 * he feeds a while, then moves on to another spot in the troop's range (a dry way to it:
 * sim/waterShy.js), knuckle-walking; the others each keep a place round him (behind and to the
 * sides, the young by their mothers) and follow when he goes, at a walk, at a run when left
 * behind. Where he stops they settle: sitting and feeding (a stem pulled up, a hand to the mouth),
 * carrying a branch or an armful of stems to a place to eat it (on three limbs, the load in one
 * hand), grooming the one beside them, the young climbing a tree near (hand over hand up the
 * trunk, out onto a bough that bears them, feeding up there, down again).
 *
 * Its fears. A man in sight within APE.alertAt: the silverback rises on his legs and looks, puts
 * himself between him and the troop, and the troop draws in behind him. Nearer (APE.displayAt),
 * or coming on: the threat display: he rises, hoots, beats his chest (a 'apeCall' event, heard
 * far: sim/perception), tears up a branch or takes up a stone and throws it at him (w.apeThrown:
 * its flight, where it lands), then charges on all fours, flat out, and stops short of him
 * (APE.stopShort m: a bluff), slaps the ground, and goes back to his troop; again if the man
 * stays. A shot, a blast, fire: the troop flees (the females and the young first, away from it,
 * the silverback last and between), and settles when it is calm.
 *
 * Afraid of water (APE.species.waterShy: a gorilla wades to its shins and no deeper): every
 * goal has a dry way to it, a river or a pool bounds the troop's range; fleeing they go along the
 * bank; come to the edge they stop, hesitate and hoot at it (anim 'call'), and a charge ends at
 * the bank.
 *
 * Who decides (WP-GROUPFLOW3): apes.json `driver` 'graph' (each troop runs the Groups editor's apes graph,
 * ai/groupFlowPresets.js apesFlow, or a group's copy set to drive the apes: T.flow, reached through sim/flowHost.js;
 * w.flowDrivers.apes overrides the file's) or 'code'. troopTo: the troop's choices (to flee, to go on the alert, to move
 * on, the silverback's display) are taken only where the graph takes the link; the ends (calm again, the man gone,
 * there, the display done) are told to it. The same as the code with the preset's graph.
 *
 *   w.apes: [{ p, yaw, pitch, anim, phase, speed, size, role, species, troop, act, look, carry, dead }]
 *   w.apeTroops: [{ members, leader, mode, home, range, goal, threat, flow }]
 *   stepApes(sim, dt)             (sim/forestLife.js)
 *   spawnApeTroop(sim, o)         (the tests; an 'apes' prop: library/models/apes.json)
 *                                 (o.flow: its group's own copy of the apes graph, o.group its name: WP-GROUPFLOW5)
 */
// (its numbers in src/files/rules/apes.json, moved from here unchanged: WP-GROUPFLOW2; the Groups editor's apes graph reads them there too)
export const APE = JSON.parse(JSON.stringify(APE_RULES.ape));
const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const hd = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rng = (seed) => parkMiller(seed);

/* ───────────────────────────── the troop ───────────────────────────── */

const TID = idCounter('apeTroop'); // (sim/ids.js: saved with a game)
/** A troop where an 'apes' prop stands: a silverback, females, the young; the boughs near that bear them. */
export function spawnApeTroop(sim, o) {
  const w = sim.world;
  const sp = APE.species[o.species] ? o.species : 'gorilla';
  const S = APE.species[sp];
  const R = rng(o.seed ?? 1);
  const home = o.at.slice();
  const ground = (x, z, ref) => sim.ai?.floorAt?.(x, z, ref + 1.5) ?? ref;
  // (the prop may stand over the ground: the floor under it, however far down)
  for (let r = home[1]; r > home[1] - 12 && sim.ai?.floorAt; r -= 2.5) {
    const y = sim.ai.floorAt(home[0], home[2], r + 1.5);
    if (y != null) {
      home[1] = y;
      break;
    }
  }
  const range = o.range ?? 18;
  // the trees of its range: their trunks (kept clear of on the ground), the boughs that bear an ape
  const G = canopyOf(w, home, range + 6, ground);
  const perches = [];
  for (const n of G.nodes) {
    if (n.kind !== 'bough' || (n.r ?? 0) < S.bough || n.p[1] - n.tree.base > 6) continue;
    const tn = G.adj[n.id].map((e) => G.nodes[e.to]).find((q) => q.kind === 'trunk' && q.tree === n.tree);
    if (tn) perches.push({ T: n.tree, trunk: tn, bough: n });
  }
  const troop = { id: ++TID.n, species: sp, S, home, range, members: [], leader: null, mode: 'forage', modeUntil: (w.time ?? 0) + 8 + R() * 10, goal: null, threat: null, alarm: -1e9, calmAt: -1e9, lookT: -1, R, trunks: G.trees, perches, displays: 0, charges: 0 };
  const n = Math.max(1, Math.round(o.count ?? 7));
  // one silverback; of the rest about half females, a blackback from seven up, the others young
  const roles = ['silverback'];
  const females = Math.max(n > 1 ? 1 : 0, Math.round((n - 1) * 0.5));
  for (let k = 0; k < females; k++) roles.push('female');
  if (n >= 7) roles.push('blackback');
  while (roles.length < n) roles.push('young');
  roles.length = n;
  roles.forEach((role, k) => {
    const Rr = APE.roles[role];
    // (its place in the troop: round the silverback, behind and to the sides; a young one by a female)
    const ang = k === 0 ? 0 : Math.PI + (R() - 0.5) * 2.6, r = k === 0 ? 0 : 2.2 + R() * 3.2;
    const slot = [Math.sin(ang) * r, Math.cos(ang) * r];
    let p = [home[0] + slot[0], home[1], home[2] + slot[1]];
    if (k > 0 && !dryWay(sim, home, p, S.waterShy)) p = home.slice();
    p[1] = ground(p[0], p[2], home[1]);
    const m = {
      troop, species: sp, role, coat: sp, size: Rr.size * (role === 'young' ? 0.8 + 0.5 * R() : 0.95 + 0.1 * R()), kg: S.kg * Rr.kg,
      p, yaw: R() * TAU, pitch: 0, anim: 'sit', phase: R(), speed: 0, slot, act: null, look: null, carry: null, seed: R(), health: role === 'young' ? 40 : 120, dead: false, hidden: false, up: 0,
    };
    if (role === 'young') m.mother = troop.members.find((q) => q.role === 'female' && !q.child) ?? null;
    if (m.mother) (m.mother.child = m), (m.slot = [m.mother.slot[0] + 0.7, m.mother.slot[1] - 0.5]);
    troop.members.push(m);
    (w.apes ??= []).push(m);
  });
  troop.leader = troop.members[0];
  // (its graph: apes.json driver 'graph', WP-GROUPFLOW3)
  // (an ape group's own copy of the apes graph, saved in the scene: its troop's, WP-GROUPFLOW5; else the city's)
  troop.flow = flowDriver(w, 'apes', APE_RULES) === 'graph' ? flowHost().run('apes', troop.id, w.time ?? 0, o.flow ?? null) : null;
  if (o.group) troop.group = o.group;
  (w.apeTroops ??= []).push(troop);
  return troop;
}

/**
 * Troop T on to mode `mode` at its moment `type` (its graph's stage `stage`: the display is a stage of the graph, the
 * alarm's mode in the code). Driven by its graph (T.flow): a choice (`choice` true) is taken only when the graph is, or
 * once told goes, in that stage (false: the code does not take it); an end is told to the graph and taken all the same.
 * The code's: at once. Returns whether it was taken.
 */
function troopTo(sim, T, mode, type, choice = true, stage = mode) {
  const F = T.flow;
  if (F) {
    const H = flowHost();
    const now = sim.world.time ?? 0;
    if (choice) {
      if (!H.gate(F, now, type, stage)) return false;
    } else if (F.stage !== stage) H.tell(F, now, type);
  }
  T.mode = mode;
  return true;
}

/** People: you and the men (on foot). */
function people(sim) {
  const w = sim.world;
  const out = [];
  for (const e of w.enemies ?? []) if (!e.dead && !e.inCar && !e.devoured) out.push(e);
  const pl = sim.ai?.player;
  if (pl?.p) out.push(pl);
  return out;
}

/** The troop's middle (the living). */
function centre(T) {
  let x = 0, y = 0, z = 0, n = 0;
  for (const k of T.members) if (!k.dead) (x += k.p[0]), (y += k.p[1]), (z += k.p[2]), n++;
  return n ? [x / n, y / n, z / n] : T.home;
}

/** The troop looks round (four times a second): a man near (watched, displayed at), a fright (a shot, a blast, fire: it flees). */
function troopLook(sim, T) {
  const w = sim.world;
  const now = w.time ?? 0;
  const L = T.leader;
  const c = centre(T);
  let man = null, md = Infinity;
  for (const m of people(sim)) {
    const d = Math.min(hd(m.p, c), L && !L.dead ? hd(m.p, L.p) : Infinity);
    if (d < md && Math.abs(m.p[1] - c[1]) < 6) (md = d), (man = m);
  }
  let fright = null;
  for (const n of w.noises ?? []) {
    if (now - n.time > APE.frightFresh || (n.source && T.members.includes(n.source))) continue;
    if ((n.dB ?? 0) >= APE.frightDb && hd(n.p, c) < APE.frightReach) fright = { p: n.p.slice(), kind: 'noise' };
  }
  const f = fireNear(sim, c, APE.fireAt);
  if (f) fright = { p: f.p, kind: 'fire' };
  // (the silverback down: nothing to stand behind)
  if (!fright && man && md < APE.displayAt && (!L || L.dead)) fright = { p: man.p.slice(), kind: 'man' };
  // (flight: the graph's choice)
  const was = T.mode;
  if (fright && (was === 'flee' || troopTo(sim, T, 'flee', 'fright'))) {
    if (was !== 'flee') {
      T.goal = null;
      // (one up a tree keeps his climb, his tree: flee() turns it into the way down; a 'down' without its tree has no way down)
      for (const k of T.members) if (!k.dead && k.act?.kind !== 'down' && k.act?.kind !== 'climb') k.act = null;
      const caller = T.members.find((k) => !k.dead);
      if (caller) {
        w.events?.push({ type: 'apeCall', pos: caller.p.slice(), time: now, call: 'scream', species: T.species });
        emitSound(w, { pos: caller.p, loudness_dB: 95, kind: 'ape', source: caller });
      }
    }
    T.from = fright.p;
    T.calmAt = now + APE.calm;
    T.threat = null;
    return;
  }
  if (T.mode === 'flee') {
    if (now < T.calmAt) return;
    troopTo(sim, T, 'forage', 'calm', false);
    T.modeUntil = now + APE.afterFlee[0] + T.R() * APE.afterFlee[1];
    T.home2 = centre(T);
  }
  // (on the alert: the graph's choice)
  const was2 = T.mode;
  if (man && md < APE.alertAt && L && !L.dead && (was2 === 'alarm' || troopTo(sim, T, 'alarm', 'man'))) {
    T.threat = man;
    T.threatD = md;
    if (was2 !== 'alarm') {
      T.alarm = now;
      T.goal = null;
      L.act = null;
    }
    T.calmAt = now + APE.alarmHold;
  } else if (T.mode === 'alarm' && now > T.calmAt) {
    troopTo(sim, T, 'forage', 'gone', false);
    T.threat = null;
    T.modeUntil = now + APE.afterAlarm[0] + T.R() * APE.afterAlarm[1];
    if (L) L.act = null;
  }
}

/* ───────────────────────────── moving ───────────────────────────── */

/**
 * On the ground towards goal at speed: on all fours (knuckle-walking; a run a gallop), round the
 * trunks and what stands in the way, never into water deeper than it wades (sim/waterShy.js: at
 * the edge it stops and hoots, in flight it goes along the bank). true: under way.
 */
function go(sim, m, goal, speed, dt, fleeing = false) {
  const T = m.troop, S = T.S;
  const ai = sim.ai;
  const now = sim.world.time ?? 0;
  const calls = m.bankCalls ?? 0;
  const g = shyStep(sim, m, goal, { waterShy: S.waterShy, shoulder: S.shoulder }, fleeing, speed, dt);
  if ((m.bankCalls ?? 0) > calls) {
    // come to the water's edge: it hoots at it
    m.hoot = now + 1.4;
    sim.world.events?.push({ type: 'apeCall', pos: m.p.slice(), time: now, call: 'hoot', species: m.species });
  }
  if (!g) {
    m.speed = 0;
    m.anim = now < (m.hoot ?? 0) ? 'call' : 'stand';
    m.stuck = (m.stuck ?? 0) + dt;
    return false;
  }
  let dx = g[0] - m.p[0], dz = g[2] - m.p[2];
  const L = Math.hypot(dx, dz);
  if (L < 0.05) return false;
  dx /= L;
  dz /= L;
  // (round the trunks: pushed aside from one close ahead)
  for (const tr of T.trunks) {
    const tx = tr.foot[0] - m.p[0], tz = tr.foot[2] - m.p[2];
    const td = Math.hypot(tx, tz), clear = (tr.r0 ?? 0.2) + 0.5 * m.size;
    if (td > clear + 0.8 || tx * dx + tz * dz < 0) continue;
    // (to the side the trunk is not on)
    let px = -dz, pz = dx;
    if (px * tx + pz * tz > 0) (px = -px), (pz = -pz);
    const k = clamp((clear + 0.8 - td) / 0.8, 0, 1);
    dx += px * k * 1.2 - (tx / td) * k * 0.6;
    dz += pz * k * 1.2 - (tz / td) * k * 0.6;
    const n = Math.hypot(dx, dz) || 1;
    dx /= n;
    dz /= n;
  }
  const s = Math.min(L, speed * dt);
  const step = 0.55;
  const tryAt = (ax, az) => {
    const nx = m.p[0] + ax * s, nz = m.p[2] + az * s;
    const fy = ai?.floorAt ? ai.floorAt(nx, nz, m.p[1] + step + 0.05) : m.p[1];
    if (fy == null || fy - m.p[1] > step || m.p[1] - fy > 1.5) return null;
    if (ai?.solidAt && ai.solidAt(nx, fy + 0.6 * m.size, nz)) return null;
    return [nx, fy, nz];
  };
  let to = tryAt(dx, dz);
  if (!to) {
    m.side ??= m.seed > 0.5 ? 1 : -1;
    for (const turn of [0.7, 1.3, -0.7, -1.3, 2.0]) {
      const c = Math.cos(turn * m.side), n = Math.sin(turn * m.side);
      const ax = dx * c + dz * n, az = -dx * n + dz * c;
      // (not round it into the water)
      if (depthAt(sim, m.p[0] + ax * Math.max(s, 0.4), m.p[2] + az * Math.max(s, 0.4), m.p[1]).depth > S.waterShy * m.size) continue;
      to = tryAt(ax, az);
      if (to) {
        dx = ax;
        dz = az;
        break;
      }
    }
  }
  if (!to) {
    m.speed = 0;
    m.anim = 'stand';
    m.stuck = (m.stuck ?? 0) + dt;
    return false;
  }
  m.stuck = 0;
  m.p = to;
  m.yaw += wrap(Math.atan2(dx, dz) - m.yaw) * Math.min(1, dt * (speed > 3 ? 9 : 5));
  m.speed = s / Math.max(dt, 1e-6);
  m.pitch = 0;
  const run = m.speed > S.walk * 2.2;
  m.anim = run ? 'run' : m.carry ? 'carry' : 'walk';
  // (its stride: longer the bigger it is; a gallop's bound)
  m.phase = (m.phase + (dt * m.speed) / ((run ? 1.9 : 1.15) * m.size * S.shoulder)) % 1;
  return true;
}

/**
 * An ape's bare foot (sim/groundMarks.js beastFoot, for its prints and the snow it presses): a broad
 * hand-like paw from its species' shoulder height (APE.species) and its own size.
 */
export function apeFoot(m) {
  const S = m.troop?.S ?? APE.species[m.species] ?? APE.species.gorilla;
  return beastFoot({ sole: 'paw', L: S.shoulder * 0.28, W: S.shoulder * 0.16, size: m.size ?? 1 });
}

/** Turned towards a point (on the spot). */
function face(m, p, dt, k = 4) {
  m.yaw += wrap(Math.atan2(p[0] - m.p[0], p[2] - m.p[2]) - m.yaw) * Math.min(1, dt * k);
}

/** Its place in the troop: round the silverback as he stands (his slot turned with him), on dry ground with a dry way to it. */
function placeOf(sim, m) {
  const T = m.troop, L = T.leader;
  const ref = m.mother && !m.mother.dead ? m.mother : L && !L.dead ? L : null;
  if (!ref || ref === m) return null;
  const now = sim.world.time ?? 0;
  if (m.place && now - m.placeT < 1 && hd(m.placeRef, ref.p) < 1.2) return m.place;
  let sx, sz;
  if (ref === m.mother) (sx = 0.8), (sz = -0.5);
  else {
    // (behind him as the troop travels; in alarm behind him from what he faces)
    const yaw = T.mode === 'alarm' && T.threat ? Math.atan2(T.threat.p[0] - L.p[0], T.threat.p[2] - L.p[2]) : T.travelYaw ?? L.yaw;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const k = T.mode === 'alarm' ? 1.5 : 1;
    sx = m.slot[0] * c + m.slot[1] * s * k;
    sz = -m.slot[0] * s + m.slot[1] * c * k;
  }
  let p = [ref.p[0] + sx, ref.p[1], ref.p[2] + sz];
  if (!dryWay(sim, ref.p, p, T.S.waterShy * m.size, 0.7)) p = [ref.p[0] + sx * 0.25, ref.p[1], ref.p[2] + sz * 0.25];
  m.place = p;
  m.placeT = now;
  m.placeRef = ref.p.slice();
  return p;
}

/* ───────────────────────────── the silverback ───────────────────────────── */

/** The silverback's day: feeding, then on to another spot of the range (the troop follows). */
function lead(sim, m, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  const T = m.troop;
  if (T.mode === 'travel') {
    if (!T.goal || hd(T.goal, m.p) < 1 || now > T.modeUntil || (m.stuck ?? 0) > 2.5) {
      troopTo(sim, T, 'forage', 'arrived', false);
      T.goal = null;
      m.stuck = 0;
      T.modeUntil = now + APE.forage[0] + T.R() * APE.forage[1];
      m.act = null;
      return settle(sim, m, dt);
    }
    // (not too far ahead of them: he waits for the last)
    let last = 0;
    for (const k of T.members) if (!k.dead && k !== m && k.up < 0.3) last = Math.max(last, hd(k.p, m.p));
    if (last > 11) {
      m.speed = 0;
      m.anim = 'stand';
      m.look = centre(T);
      return;
    }
    m.look = null;
    T.travelYaw = Math.atan2(T.goal[0] - m.p[0], T.goal[2] - m.p[2]);
    go(sim, m, T.goal, T.S.walk * m.size * 1.05, dt);
    return;
  }
  if (now > T.modeUntil) {
    // on: a spot in the range with a dry way to it (none found: he stays a while longer)
    const c = T.home2 && hd(T.home2, T.home) < T.range ? T.home : T.home;
    const g = dryGoal(sim, m.p, c, T.range * 0.25, T.range, T.S.waterShy * m.size, 8, T.R);
    // (on to it: the graph's choice; not taken, he stays a while longer)
    if (g && hd(g, m.p) > 4 && troopTo(sim, T, 'travel', 'moveOn')) {
      T.goal = g;
      T.modeUntil = now + APE.travelFor;
      T.travels = (T.travels ?? 0) + 1;
      m.act = null;
      m.carry = null;
      return;
    }
    T.modeUntil = now + 5;
  }
  settle(sim, m, dt);
}

/** In alarm: between the man and the troop; the display (rise, hoot and beat, throw, charge, stop short, slap), and back. */
function guard(sim, m, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  const T = m.troop;
  const man = T.threat;
  if (!man) return settle(sim, m, dt);
  const d = hd(man.p, m.p);
  m.look = [man.p[0], man.p[1] + 1.5, man.p[2]];
  const A = m.act;
  if (A?.kind === 'display') {
    const t = now - A.t0;
    if (A.stage === 'rise') {
      face(m, man.p, dt, 6);
      m.speed = 0;
      m.anim = t < 0.7 ? 'rise' : 'beat';
      m.phase = (m.phase + dt * 1.0) % 1;
      if (t >= 0.7 && !A.called) {
        A.called = true;
        T.displays++;
        w.events?.push({ type: 'apeCall', pos: m.p.slice(), time: now, call: 'chestbeat', species: m.species });
        emitSound(w, { pos: m.p, loudness_dB: 100, kind: 'ape', source: m });
      }
      if (t > 2.6) {
        // a branch torn up (or a stone) and thrown at him
        A.stage = 'throw';
        A.t0 = now;
        m.carry = { kind: T.R() < 0.6 ? 'branch' : 'rock' };
      }
    } else if (A.stage === 'throw') {
      face(m, man.p, dt, 6);
      m.anim = 'throw';
      m.phase = clamp(t / 0.9, 0, 1);
      if (t > 0.55 && m.carry) throwAt(sim, m, man);
      if (t > 0.9) {
        A.stage = 'charge';
        A.t0 = now;
        A.from = m.p.slice();
        m.stuck = 0;
        T.charges++;
      }
    } else if (A.stage === 'charge') {
      // flat out at him, and stopped short (at the water's edge if that comes first)
      const stop = APE.stopShort * (0.9 + 0.4 * m.seed);
      if (d <= stop || t > 6 || (m.stuck ?? 0) > 0.4) {
        A.stage = 'slap';
        A.t0 = now;
        A.stopAt = d;
        m.stuck = 0;
        m.speed = 0;
        w.events?.push({ type: 'apeCall', pos: m.p.slice(), time: now, call: 'slap', species: m.species });
        emitSound(w, { pos: m.p, loudness_dB: 90, kind: 'ape', source: m });
      } else {
        // (slowing over its last metres: it stops where it means to)
        const sp = T.S.run * m.size * clamp((d - stop) / 2.5 + 0.25, 0.25, 1);
        const gd = Math.max(0, d - stop + 0.05);
        go(sim, m, [m.p[0] + ((man.p[0] - m.p[0]) / d) * gd, m.p[1], m.p[2] + ((man.p[2] - m.p[2]) / d) * gd], sp, dt, true);
        if (m.anim === 'walk') m.anim = 'run';
        m.charging = now;
      }
    } else if (A.stage === 'slap') {
      face(m, man.p, dt, 6);
      m.speed = 0;
      m.anim = t < 1.1 ? 'slap' : 'rise';
      m.phase = (m.phase + dt * 1.6) % 1;
      if (t > 2.2) {
        A.stage = 'back';
        A.t0 = now;
      }
    } else {
      // back to his troop, between it and the man
      const c = centre(T);
      const k = clamp(3.5 / (hd(c, man.p) || 1), 0, 0.6);
      const post = [c[0] + (man.p[0] - c[0]) * k, m.p[1], c[2] + (man.p[2] - c[2]) * k];
      if (hd(post, m.p) < 1.2 || t > 8 || (m.stuck ?? 0) > 1) {
        m.act = { kind: 'watch', until: now + 4 + T.R() * 3 };
        troopTo(sim, T, 'alarm', 'displayed', false);
        m.stuck = 0;
      } else go(sim, m, post, T.S.walk * m.size * 1.6, dt);
    }
    return;
  }
  // watching him: risen now and then; nearer, the display
  face(m, man.p, dt, 3);
  m.speed = 0;
  const closing = d < (T.lastD ?? d) - 0.02;
  T.lastD = d;
  // (the display: the graph's choice; not taken, he watches on)
  if (d < APE.displayAt && (!A || A.kind !== 'watch' || now > A.until || (closing && d < APE.displayAt * 0.6 && now > A.until - 3)) && troopTo(sim, T, 'alarm', 'display', true, 'display')) {
    m.act = { kind: 'display', stage: 'rise', t0: now };
    return;
  }
  // (his post: between the troop and the man)
  const c = centre(T);
  const post = [c[0] + ((man.p[0] - c[0]) / (hd(c, man.p) || 1)) * 3, m.p[1], c[2] + ((man.p[2] - c[2]) / (hd(c, man.p) || 1)) * 3];
  if (hd(post, m.p) > 2.5 && (!A || A.kind !== 'watch' || hd(post, m.p) > 5)) {
    go(sim, m, post, T.S.walk * m.size * 1.5, dt);
    return;
  }
  m.anim = Math.sin(now * 0.5 + m.seed * 9) > 0.2 ? 'rise' : 'alert';
  m.phase = (m.phase + dt * 0.5) % 1;
}

/** What he threw: on its way (w.apeThrown), a hand's cast at the man (it falls short more often than not). */
function throwAt(sim, m, man) {
  const w = sim.world;
  const kind = m.carry.kind;
  m.carry = null;
  const from = [m.p[0] + Math.sin(m.yaw) * 0.5 * m.size, m.p[1] + 1.6 * m.size, m.p[2] + Math.cos(m.yaw) * 0.5 * m.size];
  const d = Math.max(2, hd(man.p, m.p)) * (0.75 + 0.2 * m.troop.R());
  // (a lob at 35°: v² = g·d / sin 2θ, the drop to the ground gives it a little more)
  const v = Math.min(13, Math.sqrt((9.81 * d) / 0.94));
  const yaw = Math.atan2(man.p[0] - m.p[0], man.p[2] - m.p[2]) + (m.troop.R() - 0.5) * 0.2;
  const T = { kind, p: from, v: [Math.sin(yaw) * v * 0.82, v * 0.57, Math.cos(yaw) * v * 0.82], spin: [(m.troop.R() - 0.5) * 8, (m.troop.R() - 0.5) * 8, 6], rot: [0, 0, 0], t0: w.time ?? 0, by: m, size: m.size, landed: false };
  (w.apeThrown ??= []).push(T);
  m.troop.throws = (m.troop.throws ?? 0) + 1;
  w.events?.push({ type: 'apeThrow', pos: from.slice(), time: w.time ?? 0, what: kind });
}

/** What was thrown: its flight, its landing (it lies there a while). */
function stepThrown(sim, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  for (const T of w.apeThrown) {
    if (T.landed) continue;
    T.v[1] -= 9.81 * dt;
    for (let k = 0; k < 3; k++) (T.p[k] += T.v[k] * dt), (T.rot[k] += T.spin[k] * dt);
    const g = sim.ai?.floorAt?.(T.p[0], T.p[2], T.p[1] + 1) ?? 0;
    if (T.p[1] <= g + 0.05 && T.v[1] < 0) {
      T.p[1] = g + 0.05;
      T.landed = true;
      T.landedAt = now;
      w.events?.push({ type: 'apeThrowLand', pos: T.p.slice(), time: now, what: T.kind });
      emitSound(w, { pos: T.p, loudness_dB: 70, kind: 'impact' });
    } else if (now - T.t0 > 8) T.landed = true, (T.landedAt = now);
  }
  if (w.apeThrown.some((T) => T.landed && now - T.landedAt > 40)) w.apeThrown = w.apeThrown.filter((T) => !(T.landed && now - T.landedAt > 40));
}

/* ───────────────────────────── the others ───────────────────────────── */

/** One of the troop: to its place by the silverback when it has strayed or he moves; else its own doings there. */
function follow(sim, m, dt) {
  const T = m.troop;
  const now = sim.world.time ?? 0;
  if (m.act?.kind === 'climb' || m.act?.kind === 'down') return climbStep(sim, m, dt);
  const P = placeOf(sim, m);
  if (!P) return settle(sim, m, dt);
  const d = hd(P, m.p);
  const moving = T.mode === 'travel' || T.mode === 'alarm';
  const far = moving ? 1.6 : m.going ? 1.2 : APE.follow * (m.role === 'young' ? 0.6 : 1);
  if (d > far && (m.stuck ?? 0) < 3) {
    m.going = true;
    if (m.act && m.act.kind !== 'go') m.act = null;
    m.look = null;
    // (left behind: at a run)
    const sp = d > 7 ? T.S.run * m.size * 0.7 : T.S.walk * (0.9 + 0.5 * clamp(d / 5, 0, 1)) * Math.sqrt(m.size) * (moving ? 1.25 : 1);
    go(sim, m, P, sp, dt);
    return;
  }
  if (m.going) (m.going = false), (m.speed = 0);
  if ((m.stuck ?? 0) >= 3 && now > (m.stuckT ?? 0)) (m.stuck = 0), (m.stuckT = now + 4);
  if (T.mode === 'alarm' && T.threat) {
    // drawn in behind him, watching the man
    m.speed = 0;
    m.look = [T.threat.p[0], T.threat.p[1] + 1.4, T.threat.p[2]];
    face(m, T.threat.p, dt, 2);
    m.anim = m.role === 'young' ? 'sit' : 'alert';
    m.carry = null;
    m.phase = (m.phase + dt * 0.5) % 1;
    return;
  }
  if (T.mode === 'travel') {
    m.speed = 0;
    m.anim = 'stand';
    return;
  }
  settle(sim, m, dt);
}

/** Its own doings where the troop has stopped: sitting, feeding, carrying its food to a place, grooming, (the young) up a tree. */
function settle(sim, m, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  const T = m.troop;
  m.speed = 0;
  m.pitch = 0;
  if (!m.act || now >= m.act.until) {
    const R = T.R();
    m.look = null;
    if (m.act?.kind === 'gather') {
      // what it pulled up: carried a few steps off to eat (a dry way there)
      const g = dryGoal(sim, m.p, m.p, 1.5, 4, T.S.waterShy * m.size, 4, T.R);
      m.carry = { kind: R < 0.5 ? 'branch' : 'stems' };
      m.act = g ? { kind: 'carry', goal: g, until: now + 12 } : { kind: 'eat', until: now + 6 + T.R() * 6 };
      T.carries = (T.carries ?? 0) + 1;
    } else if (m.act?.kind === 'carry') m.act = { kind: 'eat', until: now + 8 + T.R() * 8 };
    else if (R < 0.34) m.act = { kind: 'eat', until: now + 5 + T.R() * 8 };
    else if (R < 0.5 && m.role !== 'silverback') m.act = { kind: 'gather', until: now + 2.2 };
    else if (R < 0.66) {
      const mate = T.members.find((k) => k !== m && !k.dead && k.up < 0.1 && !k.going && hd(k.p, m.p) < 2.6 && (!k.act || ['sit', 'eat'].includes(k.act.kind)));
      if (mate) {
        m.act = { kind: 'groom', until: now + 8 + T.R() * 8, mate };
        mate.act = { kind: 'groomed', until: m.act.until, mate: m };
      } else m.act = { kind: 'sit', until: now + 3 + T.R() * 5 };
    } else if (R < 0.84 && (m.role === 'young' || (m.role === 'female' && R < 0.72) || T.species === 'chimpanzee') && T.perches.length && T.mode === 'forage') {
      // up a tree near (a dry way to its foot)
      const near = T.perches.filter((q) => hd(q.T.foot, m.p) < 9 && !q.by);
      const q = near[Math.floor(T.R() * near.length)];
      if (q && dryWay(sim, m.p, [q.T.foot[0], m.p[1], q.T.foot[2]], T.S.waterShy * m.size)) {
        q.by = m;
        m.act = { kind: 'climb', perch: q, stage: 'to', until: now + 90 };
        T.climbs = (T.climbs ?? 0) + 1;
      } else m.act = { kind: 'sit', until: now + 3 + T.R() * 4 };
    } else if (R < 0.9) m.act = { kind: 'stand', until: now + 2 + T.R() * 3 };
    else m.act = { kind: 'sit', until: now + 4 + T.R() * 6 };
    if (m.act.kind !== 'eat' && m.act.kind !== 'carry') m.carry = m.act.kind === 'gather' ? null : m.carry && m.act.kind === 'sit' ? m.carry : null;
  }
  const A = m.act;
  if (A.kind === 'climb') return climbStep(sim, m, dt);
  if (A.kind === 'carry') {
    if (hd(A.goal, m.p) < 0.5 || (m.stuck ?? 0) > 1.5) (A.until = now), (m.stuck = 0);
    else go(sim, m, A.goal, T.S.walk * m.size * 0.8, dt);
    return;
  }
  if (A.mate) {
    if (A.mate.dead || hd(A.mate.p, m.p) > 3.5) A.until = now;
    else if (A.kind === 'groom') {
      face(m, A.mate.p, dt, 3);
      m.look = [A.mate.p[0], A.mate.p[1] + 0.6 * A.mate.size, A.mate.p[2]];
      // (up beside the one it grooms)
      if (hd(A.mate.p, m.p) > 0.95 * (m.size + A.mate.size) * 0.5 + 0.3) return void go(sim, m, A.mate.p, T.S.walk * m.size * 0.7, dt);
    }
  }
  m.anim = A.kind === 'gather' ? 'gather' : A.kind;
  if (A.kind === 'eat' && !m.carry) m.carry = { kind: 'stems' };
  m.phase = (m.phase + dt * (A.kind === 'eat' ? 0.45 : A.kind === 'groom' ? 0.9 : 0.3)) % 1;
}

/** Up a tree: to its foot, up the trunk hand over hand, out onto the bough; feeding there; down again. */
function climbStep(sim, m, dt) {
  const now = sim.world.time ?? 0;
  const T = m.troop, S = T.S;
  const A = m.act;
  const q = A.perch;
  const tr = q.T;
  const off = (y) => {
    const ta = trunkAt(tr, clamp(y, tr.base, tr.top));
    const a = Math.atan2(q.trunk.p[2] - ta.z, q.trunk.p[0] - ta.x);
    return { x: ta.x + Math.cos(a) * (ta.r + 0.22 * m.size), z: ta.z + Math.sin(a) * (ta.r + 0.22 * m.size), a };
  };
  const done = () => {
    q.by = null;
    m.up = 0;
    m.pitch = 0;
    m.act = null;
  };
  if (A.kind === 'down' && A.stage === undefined) A.stage = m.up > 0.3 ? (hd(m.p, q.bough.p) < hd(m.p, q.trunk.p) ? 'in' : 'descend') : 'off';
  if (A.stage === 'to') {
    const f = off(tr.base + 0.3);
    const foot = [f.x, m.p[1], f.z];
    if (now > A.until - 60 || (m.stuck ?? 0) > 2 || T.mode !== 'forage') return done();
    if (hd(foot, m.p) > 0.35) return void go(sim, m, foot, S.walk * m.size, dt);
    A.stage = 'ascend';
    A.y = m.p[1];
    A.ground = m.p[1];
  }
  if (A.stage === 'ascend' || A.stage === 'descend') {
    const up = A.stage === 'ascend';
    A.y += (up ? 1 : -1) * S.climb * (m.role === 'young' ? 1.4 : 1) * dt * (A.kind === 'down' && T.mode === 'flee' ? 2 : 1);
    const f = off(A.y);
    m.p = [f.x, A.y, f.z];
    m.yaw = Math.atan2(-Math.cos(f.a), -Math.sin(f.a));
    m.pitch = up ? -1.3 : -1.15;
    m.anim = 'climb';
    m.speed = S.climb;
    m.up = A.y - (A.ground ?? tr.base);
    m.phase = (m.phase + dt * 1.3 * (up ? 1 : -1) + 1) % 1;
    if (up && A.y >= q.trunk.p[1]) (A.stage = 'out'), (A.u = 0);
    if (!up && A.y <= (A.ground ?? tr.base) + 0.02) {
      m.p[1] = sim.ai?.floorAt?.(m.p[0], m.p[2], m.p[1] + 0.6) ?? A.ground ?? tr.base;
      return done();
    }
    return;
  }
  if (A.stage === 'out' || A.stage === 'in') {
    const out = A.stage === 'out';
    const a = out ? q.trunk.p : q.bough.p, b = out ? q.bough.p : q.trunk.p;
    const L = d3(a, b) || 1;
    A.u = (A.u ?? 0) + (S.walk * 0.6 * m.size * dt) / L;
    const u = clamp(A.u, 0, 1);
    m.p = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
    m.yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
    m.pitch = 0;
    m.anim = 'walk';
    m.speed = S.walk * 0.6;
    m.phase = (m.phase + dt * 1.2) % 1;
    m.up = m.p[1] - (A.ground ?? tr.base);
    if (u >= 1) {
      if (out) (A.stage = 'perch'), (A.until = now + 10 + T.R() * 14), (T.perched = (T.perched ?? 0) + 1);
      else (A.stage = 'descend'), (A.y = m.p[1]);
    }
    return;
  }
  if (A.stage === 'perch') {
    // up there: sitting on the bough, feeding
    m.speed = 0;
    m.anim = 'eat';
    m.carry ??= { kind: 'stems' };
    m.phase = (m.phase + dt * 0.45) % 1;
    if (now >= A.until || A.kind === 'down' || T.mode !== 'forage') (A.stage = 'in'), (A.u = 0), (A.until = now + 60), (m.carry = null);
    return;
  }
  // ('off': on the ground already)
  done();
}

/** Fleeing: away from the fright by a dry way, along the bank where the water bars it; the silverback last, between. */
function flee(sim, m, dt) {
  const T = m.troop;
  if (m.act?.perch && (m.up > 0.3 || m.act.kind === 'climb' || m.act.kind === 'down')) {
    if (m.act?.kind === 'climb') (m.act.kind = 'down'), (m.act.stage = m.act.stage === 'to' ? 'off' : m.act.stage === 'perch' || m.act.stage === 'out' ? 'in' : 'descend'), (m.act.u = 0), (m.act.y ??= m.p[1]);
    return climbStep(sim, m, dt);
  }
  const from = T.from ?? T.home;
  const dx = m.p[0] - from[0], dz = m.p[2] - from[2];
  const d = Math.hypot(dx, dz) || 1;
  m.carry = null;
  m.look = null;
  const rear = m === T.leader;
  // (far enough: it stops and looks back; the silverback not before the others are past him)
  if (d > (rear ? 28 : 38)) {
    m.speed = 0;
    m.anim = 'alert';
    face(m, from, dt, 2);
    m.look = from.slice();
    return;
  }
  let ax = dx / d, az = dz / d;
  if (!rear) {
    // with the others (not each its own way)
    const c = centre(T);
    const cx = c[0] - m.p[0], cz = c[2] - m.p[2], cd = Math.hypot(cx, cz);
    if (cd > 5) (ax += (cx / cd) * 0.5), (az += (cz / cd) * 0.5);
  }
  const n = Math.hypot(ax, az) || 1;
  const sp = T.S.run * Math.sqrt(m.size) * (rear ? 0.7 : 0.9);
  go(sim, m, [m.p[0] + (ax / n) * 5, m.p[1], m.p[2] + (az / n) * 5], sp, dt, true);
}

/* ───────────────────────────── each step ───────────────────────────── */

function apeStep(sim, m, dt) {
  if (m.dead) {
    m.anim = 'dead';
    m.speed = 0;
    const g = sim.ai?.floorAt?.(m.p[0], m.p[2], m.p[1] + 0.5) ?? m.p[1];
    if (m.p[1] > g + 0.02) {
      m.vy = (m.vy ?? 0) - 9.81 * dt;
      m.p[1] = Math.max(g, m.p[1] + m.vy * dt);
    }
    return;
  }
  const T = m.troop;
  if (T.mode === 'flee') return flee(sim, m, dt);
  if (m === T.leader) return T.mode === 'alarm' ? guard(sim, m, dt) : lead(sim, m, dt);
  follow(sim, m, dt);
}

/** The eyes on the world (you, the camera): far troops think less often. */
function eyeDist(sim, p) {
  const w = sim.world;
  let d = Infinity;
  for (const e of [sim.ai?.player?.p, w.eye]) if (e) d = Math.min(d, d3(e, p));
  return d;
}

export function stepApes(sim, dt) {
  const w = sim.world;
  if (!w._apeScan) {
    w._apeScan = true;
    for (const pr of w.props ?? []) {
      if (pr.type !== 'apes' || pr.troop) continue;
      const c = pr.params ?? {};
      pr.troop = spawnApeTroop(sim, { at: pr.p, species: c.species, count: c.count, range: c.range, seed: c.seed, ...(c.flow ? { flow: c.flow } : {}), ...(c.group ? { group: c.group } : {}) });
    }
  }
  if (w.apeThrown?.length) stepThrown(sim, dt);
  if (!w.apeTroops?.length) return;
  const now = w.time ?? 0;
  for (const T of w.apeTroops) {
    if (!T.members.length) continue;
    // (the silverback dead: the next biggest leads)
    if (!T.leader || T.leader.dead) T.leader = T.members.filter((k) => !k.dead && k.role !== 'young').sort((a, b) => b.size - a.size)[0] ?? null;
    const c = T.leader?.p ?? T.home;
    const dd = eyeDist(sim, c);
    const d = Number.isFinite(dd) ? dd : 0;
    const every = d < 60 || T.mode === 'alarm' || T.mode === 'flee' ? 1 : d < 140 ? 4 : 16;
    T.lodN = (T.lodN ?? 0) + 1;
    T.lodDt = (T.lodDt ?? 0) + dt;
    if (T.lodN < every) continue;
    const h = Math.min(T.lodDt, 1);
    T.lodN = 0;
    T.lodDt = 0;
    if (now - T.lookT >= APE.think || now < T.lookT) {
      T.lookT = now;
      troopLook(sim, T);
    }
    const n = Math.max(1, Math.min(6, Math.ceil(h / APE.dt - 1e-6)));
    for (const m of T.members) for (let k = 0; k < n; k++) apeStep(sim, m, h / n);
    // (their bare feet on the ground as they go: a great paw's print, sized and pressed by the individual)
    for (const m of T.members) {
      const S0 = APE.species[m.species] ?? APE.species.gorilla;
      if (m.dead || m.hidden || m.up > 0.3 || m.act?.kind === 'climb' || m.act?.kind === 'down') continue;
      trackFeet(w, m, h, { by: 'ape', src: m, weight: m.kg ?? S0.kg, legs: 4, foot: apeFoot(m), gauge: S0.shoulder * 0.3 * m.size, pace: Math.max(0.1, S0.shoulder * 0.36 * m.size) });
      // sitting, feeding or grooming: its body on the ground leaves a trail too
      if (m.anim === 'sit' || m.act?.kind === 'sit' || m.act?.kind === 'eat' || m.act?.kind === 'groom') stampBody(w, { x: m.p[0], y: m.p[1], z: m.p[2], yaw: m.yaw ?? 0, weight: m.kg ?? S0.kg, len: S0.shoulder * 1.2 * m.size, wid: S0.shoulder * 0.6 * m.size });
    }
  }
}
