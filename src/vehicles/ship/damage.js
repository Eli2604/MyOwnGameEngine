import { blow, outcome } from '../../sim/injury.js';
import { railY, KEEL_Y, DECK_Y } from './frigateLayout.js';
import { makeHold, holdWater, stepFlood, restOnBed } from '../../sim/buoyancy.js';
import { shotThroughLines, dropMast } from './parts.js';
import { shotThroughSails, shotThroughSail, tearSail } from './sails.js';
import { tuned } from '../../rig/rigTuning.js';

/**
 * What round shot does to a ship (src/ai/commanders/battle.js; the shot: src/vehicles/ship/cannon.js, its strike on a
 * hull: src/vehicles/ship/frigateWorld.js strikeUnderWay or the voxels at her berth). Kept cheap: a few
 * numbers a ship and her crew's injuries, no extra simulation.
 *
 *  - the hull: each strike takes from her soundness (`hull`, 1 → 0: what the shot's energy broke
 *    of her, ~25 full-charge strikes to batter her to nothing); a strike under the waterline (or
 *    within 0.4 m of it, the sea washing in as she rolls) a hole of the ball's size (~0.014 m²):
 *    the sea comes in through each at Cd·A·√(2gh), h its depth under the sea now (heeled, the low
 *    side's deeper); the chain pumps take out what the men at them can (~0.03 m³/s); the water's
 *    weight a load low in her hold towards the holes (ship.loads): she settles and lists;
 *  - the rig: shot through it tears the sail nearest its way (`s.torn`: it draws that much less,
 *    src/vehicles/ship/frigateSim.js), parts lines; three strikes on a mast and it goes over the side with
 *    its yards and sails (`s.lost`: they cannot be set);
 *  - her men: the splinters a strike drives off her side, in a fan inboard (within ~3 m of it, on
 *    its deck), and the ball itself through those in its way: each a blow (sim/injury.js `blow`, a
 *    chest struck by splinters at 4–14 m/s, by the ball at 25), his state from it (`outcome`): a
 *    minor hurt knocks him down for a while (crew.js m.hurt), a serious one keeps him down (out of
 *    the fight: m.hurt.lasting), dead (m.dead).
 *
 *   damageOf(F) → { hits, hull, rig, water, leaks, down, dead, masts, lines, sunk }
 *   hullStruck(sim, F, q, dirShip, E)  a strike at q (her frame), the shot's way dirShip, E J taken
 *   rigStruck(sim, F, a, b, ball)      a shot's way a → b (her frame) through her rig (ball: its contact through the sail)
 *   stepDamage(sim, F, dt)             the sea coming in, the pumps, the water's weight
 */
// its numbers: public/examples/rigs/frigate.rig.json, rig frigate's tuning 'damage.*' (PLAN3 HH, FEAT-206; live: the Rig workbench's Tuning)
export const DAMAGE = tuned('frigate#frigate', {}, { group: 'damage' });
const G = 9.81;
const MASTS = { fore: 15.5, main: 1, mizzen: -14 };

/** Her damage (kept on her ship, `ship.damage`, F.damage the same object): F or the ship. */
export function damageOf(F) {
  const s = F.ship ?? F;
  const D = (s.damage ??= { hits: 0, hull: 1, rig: 1, water: 0, leaks: [], marks: [], down: 0, dead: 0, masts: { fore: 0, main: 0, mizzen: 0 }, lines: 0, rigHits: 0, sunk: false });
  D.marks ??= [];
  if (F.ship) F.damage = D;
  return D;
}

/**
 * Her damage part by part (for a shipyard: what to mend): { hull (soundness 0..1), holes (n, and
 * their places in her frame), water (m³), sails { id: torn 0..1 }, masts { id: { hits, lost } },
 * lines (parted), sunk }.
 */
export function damageState(x) {
  const s = x.ship ?? x;
  const D = damageOf(x);
  return {
    hull: D.hull,
    holes: D.leaks.length,
    holeAt: D.leaks.map((L) => L.q.slice()),
    marks: D.marks.length,
    water: D.water,
    sails: Object.fromEntries(Object.values(s.sails).map((q) => [q.id, q.lost ? 1 : q.torn ?? 0])),
    masts: Object.fromEntries(Object.keys(D.masts).map((id) => [id, { hits: D.masts[id], lost: !!s.mastLost?.[id] }])),
    lines: D.lines,
    sunk: D.sunk,
  };
}

/**
 * Mend her (a shipyard's builders, or her own carpenter): part and how much of it.
 *  - 'hull': amount of soundness back (0..1), and as many holes plugged as amount × 10 (rounded up)
 *  - 'holes': amount holes plugged (the lowest first)
 *  - 'water': amount m³ pumped out
 *  - 'sails': amount taken off every sail's tear (a new suit: 1)
 *  - 'masts': a mast id stepped again ('fore' | 'main' | 'mizzen'; amount true or the id), its yards
 *    and sails back (furled), its strikes cleared; amount a number: that many lost masts, fore first
 *  - 'lines': amount parted lines spliced or rove anew
 * Returns her damageState after it.
 */
export function repair(x, part, amount = 1) {
  const s = x.ship ?? x;
  const D = damageOf(x);
  const n = (v) => Math.max(0, Number(v) || 0);
  switch (part) {
    case 'hull':
      D.hull = Math.min(1, D.hull + n(amount));
      plug(D, Math.ceil(n(amount) * 10));
      // (her side made good: the holes and the stove-in planking drawn on her, as many as mended)
      D.marks.splice(0, Math.min(D.marks.length, D.hull >= 0.999 ? D.marks.length : Math.ceil(n(amount) * 20)));
      break;
    case 'holes':
      plug(D, Math.round(n(amount)));
      D.marks.sort((a, b) => a.q[1] - b.q[1]);
      D.marks.splice(0, Math.min(D.marks.length, Math.round(n(amount))));
      break;
    case 'water':
      D.water = Math.max(0, D.water - n(amount));
      break;
    case 'sails':
      for (const q of Object.values(s.sails)) {
        // (a sail shot away: a new one bent to its yard, its mast standing)
        if (q.shotAway && n(amount) >= 1 && !s.mastLost?.[q.def.mast]) (q.shotAway = false), (q.lost = false), (q.torn = 1);
        const was = q.torn ?? 0;
        if (!q.lost) q.torn = Math.max(0, was - n(amount));
        // (its cloth mended: its net, the record of its holes, made anew to what is left torn: ENG-133)
        if (q.net && q.torn < was) (q.net = null), (q.cloth = null), (q.rent = 0), (q.blownOut = false), (q._owe = 0);
      }
      break;
    case 'masts': {
      const ids = typeof amount === 'string' ? [amount] : Object.keys(D.masts).filter((id) => s.mastLost?.[id]).slice(0, amount === true ? 3 : Math.round(n(amount)));
      for (const id of ids) {
        if (s.mastLost) s.mastLost[id] = false;
        D.masts[id] = 0;
        for (const q of Object.values(s.sails)) if (q.def.mast === id) (q.lost = false), (q.torn = 0), (q.shotAway = false), (q.burnt = false), (q.burn = 0), (q.net = null), (q.cloth = null), (q.rent = 0), (q.blownOut = false);
        // (its fall and its wreckage done with, its lines rove anew: src/vehicles/ship/parts.js)
        if (s.mastFall) delete s.mastFall[id];
        if (x.wreckage) x.wreckage = x.wreckage.filter((W) => W.mast !== id);
        for (const lid of Object.keys(s.parted ?? {})) if (lid.startsWith(id) || s._parts?.lines[lid]?.mast === id) delete s.parted[lid];
      }
      break;
    }
    case 'lines': {
      D.lines = Math.max(0, D.lines - Math.round(n(amount)));
      // (the parted ones spliced or rove anew, as many)
      const ids = Object.keys(s.parted ?? {}).slice(0, Math.round(n(amount)));
      for (const lid of ids) delete s.parted[lid];
      for (const q of Object.values(s.sails)) if (q.keep != null) (q.keep = 1), (q.halyardGone = false), (q.flogging = false);
      break;
    }
    case 'rudder':
      D.rudder = Math.min(1, (D.rudder ?? 1) + n(amount));
      s.rudderK = D.rudder;
      break;
    default:
      throw new Error(`repair: no such part: ${part}`);
  }
  if (!D.leaks.length) {
    s.loads = D.water > 0 ? s.loads : [];
    D.inflow = 0;
  }
  if (D.sunk && D.water < DAMAGE.founder * 0.5 && D.hull > 0.3) D.sunk = false;
  rigHealth(x);
  return damageState(x);
}
function plug(D, k) {
  D.leaks.sort((a, b) => a.q[1] - b.q[1]);
  D.leaks.splice(0, Math.min(k, D.leaks.length));
}

/**
 * A blow on her hull from another ship (a ram: src/ai/commanders/naval.js): E J at q (her frame); under or
 * near her waterline a breach (area A m²: a stem stove into her side opens far more than a ball).
 */
export function hullRammed(sim, F, q, E, A = 0.25) {
  const D = damageOf(F);
  D.hits++;
  D.hull = Math.max(0, D.hull - E / DAMAGE.sinkE);
  if (q[1] < DAMAGE.wash + 0.6) D.leaks.push({ q: q.slice(), A });
  // (drawn on her: her planking stove in there, as big as the breach: render/frigateDamage.js)
  mark(D, q, null, 'ram', Math.max(0.6, Math.min(1.6, Math.sqrt(A) * 2.4)));
  rigHealth(F);
  return D;
}

/** A random of the ship's (repeatable in tests: seeded per ship). */
function rnd(F) {
  let s = (F._rs ??= 1234567 + (F.ship?.L ? 0 : 0) + Math.floor((F.pr?.params?.seed ?? 1) * 7919)) >>> 0;
  s = (s + 0x6d2b79f5) >>> 0;
  F._rs = s;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * A strike on her hull at q (her frame), the shot going dirShip (her frame, unit), E J broken out of
 * her. o.hole: the hole's area (m², else a ball's); o.kind: what made it ('shot', 'crush': the
 * kraken's arm stoving her planks in), for the drawing (D.marks).
 */
export function hullStruck(sim, F, q, dirShip, E, o = {}) {
  const D = damageOf(F);
  D.hits++;
  D.hull = Math.max(0, D.hull - E / DAMAGE.sinkE);
  const A = o.hole ?? DAMAGE.hole;
  if (q[1] < DAMAGE.wash) D.leaks.push({ q: q.slice(), A });
  const kind = o.kind ?? (A > 0.1 ? 'crush' : 'shot');
  mark(D, q, dirShip, kind, kind === 'shot' ? 0.15 + 0.05 * rnd(F) : Math.max(0.6, Math.min(1.6, Math.sqrt(A) * 2.4)));
  // (under her counter, low at her stern: her rudder struck, it goes over only so far: src/vehicles/ship/parts.js)
  if (q[0] < DAMAGE.sternX && q[1] < 3 && Math.abs(q[2]) < 3) {
    D.rudder = Math.max(0, (D.rudder ?? 1) - 0.25 - E / 2e6);
    if (F.ship) F.ship.rudderK = D.rudder;
    sim?.world?.events?.push({ type: 'shipPart', time: sim.world.time ?? 0, name: `her rudder struck (${Math.round(D.rudder * 100)} % left)`, part: 'rudder' });
  }
  splinters(sim, F, q, dirShip);
  return D;
}

/** A hole drawn on her (render/frigateDamage.js): where, the way the shot went, its kind and size; the oldest go past MARKS. */
export const MARKS = 180;
function mark(D, q, dir, kind, r) {
  D.marks.push({ q: q.slice(), n: dir ? dir.slice() : null, kind, r: +r.toFixed(3) });
  if (D.marks.length > MARKS) D.marks.splice(0, D.marks.length - MARKS);
}

/** The splinters off her side at q and the ball's way inboard (dirShip): the men they strike. */
function splinters(sim, F, q, d) {
  const C = F.crew;
  if (!C) return;
  const D = damageOf(F);
  const t = sim?.world?.time ?? 0;
  for (const m of C.men) {
    if (m.dead || m.aloft) continue;
    const p = m.p;
    // (on the deck the strike is on: its height within a deck's)
    if (Math.abs(p[1] + 1.0 - q[1]) > 1.8) continue;
    const r = [p[0] - q[0], p[1] + 1.0 - q[1], p[2] - q[2]];
    const along = r[0] * d[0] + r[1] * d[1] + r[2] * d[2];
    const off = Math.hypot(r[0] - d[0] * along, r[1] - d[1] * along, r[2] - d[2] * along);
    let v = 0;
    // the ball itself through him; the splinters in a fan inboard of the strike
    if (along > -0.3 && along < 14 && off < 0.45) v = 25;
    else {
      const dd = Math.hypot(r[0], r[1], r[2]);
      if (dd > DAMAGE.splinter || along < -0.5) continue;
      if (rnd(F) > 0.8 * (1 - dd / DAMAGE.splinter)) continue;
      v = 4 + 10 * rnd(F) * (1 - dd / DAMAGE.splinter);
    }
    blow(m, v > 20 ? 'chest' : rnd(F) < 0.3 ? 'head' : 'chest', { v, surface: 'wood', t });
    const o = outcome(m);
    if (o.state === 'unhurt') continue;
    const was = !!m.hurt?.lasting || m.dead;
    // (his body thrown the way it came: src/vehicles/core/deckRagdoll.js, her frame, m/s)
    const k = Math.min(4.5, 0.18 * v);
    m.hurt = { t: 0, by: v > 20 ? 'round shot' : 'splinters', lasting: o.state !== 'minor', push: [d[0] * k, 0.5 + 0.1 * k, d[2] * k] };
    if (o.state === 'dead') m.dead = true;
    if (!was && m.hurt.lasting) {
      D.down++;
      if (m.dead) D.dead++;
    }
  }
}

/**
 * A shot's way a → b (her frame) through her rig: the sail nearest it torn, lines parted, a mast struck. ball: the
 * ball (its mass, calibre, velocity; kind 'chain': chain or bar shot), its contact pressed through the sail's cloth
 * where it goes (src/vehicles/ship/sails.js shotThroughSail, FEAT-201: a hole, a chain's slit); none (a blow told
 * by a film or the kraken), the sail torn by a share only.
 */
export function rigStruck(sim, F, a, b, ball = null) {
  const D = damageOf(F);
  const s = F.ship;
  // where it crosses her midships plane (z = 0), or its point nearest it
  const dz = b[2] - a[2];
  const t = Math.abs(dz) > 1e-6 ? Math.max(0, Math.min(1, -a[2] / dz)) : 0.5;
  const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + dz * t;
  if (y < railY(x) + 0.5 || y > 42 || x < -24 || x > 26 || Math.abs(z) > 9) return null;
  D.rigHits++;
  D.lines += 1 + Math.floor(rnd(F) * 3);
  // (the lines it passed close to, parted one by one: src/vehicles/ship/parts.js)
  shotThroughLines(sim, F, a, b);
  // a mast in its way
  let hit = null;
  for (const [id, mx] of Object.entries(MASTS)) if (Math.abs(x - mx) < 0.5 && Math.abs(z) < 0.5) hit = id;
  if (hit && !s.mastLost?.[hit]) {
    D.masts[hit]++;
    // over the side: her yards and sails on it, falling to leeward, its wreckage alongside (src/vehicles/ship/parts.js)
    if (D.masts[hit] >= DAMAGE.mastHits) dropMast(sim, F, hit, 'shot through');
  }
  // (through the cloth where it is cloth, near the camera: a hole in each sail's net it passes, its threads weakened there: src/vehicles/ship/sails.js)
  shotThroughSails(s.sails, a, b, 0.08);
  // the sail nearest its way: on the mast it passes, at the height it passes
  let best = null, bd = 6;
  for (const q of Object.values(s.sails)) {
    if (q.lost || !(q.set > 0.05)) continue;
    const mx = MASTS[q.def.mast] ?? 0;
    const yy = q.yard ? s.yards[q.yard].y - 2.5 : 12;
    const d = Math.hypot((x - mx) * 0.6, y - yy);
    if (d < bd) (bd = d), (best = q);
  }
  if (best) {
    // (a sail already in rags struck again: shot away, hanging from its yard in tatters, it draws nothing and cannot be set)
    if ((best.torn ?? 0) >= 0.75 && rnd(F) < 0.6) {
      best.shotAway = true;
      best.lost = true;
      best.torn = 1;
      sim?.world?.events?.push({ type: 'frigate', time: sim.world.time ?? 0, name: `the ${best.id} is shot away` });
    } else {
      // (what it tears of it: first its contact through the cloth where it goes, the threads under it parted; the
      // rest split along its cloths from there)
      const share = 0.1 + 0.15 * rnd(F), t0 = best.torn ?? 0;
      shotThroughSail(best, s.rig, a, b, ball);
      tearSail(best, share - ((best.torn ?? 0) - t0), 'load', s.rig);
    }
  }
  rigHealth(F);
  return { x, y, z, sail: best?.id ?? null, mast: hit };
}

function rigHealth(F) {
  const D = damageOf(F);
  const all = Object.values((F.ship ?? F).sails);
  const lost = all.reduce((a, q) => a + (q.lost ? 1 : q.torn ?? 0), 0);
  D.rig = Math.max(0, 1 - lost / all.length - 0.004 * D.lines);
  return D.rig;
}

/**
 * Her hold for the engine's flooding (sim/buoyancy.js makeHold): her hull's cells (hullDynamics),
 * open inside over her ballast (her stores, guns and timbers take a tenth of it); two sides, the water
 * crossing her hold slowly through the casks and stores under the orlop, freely over her gun deck.
 */
export function holdOf(s) {
  if (s.bilge) return s.bilge;
  const floor = KEEL_Y + 0.8;
  s.bilge = makeHold(s.H.cells, {
    open: (x, y) => (y < floor ? 0 : 0.9),
    part: (x, y, z) => (z >= 0 ? 0 : 1),
    parts: 2,
    between: [
      { a: 0, b: 1, area: 0.06, p: [0, floor, 0] },
      { a: 0, b: 1, area: 3, p: [0, DECK_Y.gun, 0] },
    ],
    dx: s.H.D.dx,
    dy: s.H.D.dy,
    dz: 1.4,
  });
  return s.bilge;
}

/**
 * The sea through her holes, the pumps, the water's weight on her: the engine's flooding
 * (sim/buoyancy.js stepFlood: Torricelli through each hole under the sea, the water lying in her
 * hold as she lies, her two sides filling and crossing): its weight a load where it lies, so she
 * settles and lists to it by Archimedes (her hull's cells, hullDynamics.js).
 */
export function stepDamage(sim, F, dt) {
  const D = F.damage;
  if (!D || !D.leaks.length || D.down === 'gone') return;
  if (D.sunk) return sinking(sim, F, dt);
  const s = F.ship;
  const level = F.level ?? s.level;
  // (the pumps: manned while she has men standing)
  const able = F.crew ? F.crew.men.filter((m) => !m.dead && !m.hurt?.lasting).length : 0;
  const pump = able > 8 && !F.abandoned ? DAMAGE.pump : 0;
  flood(s, D, dt, level, pump, null);
  if (D.water > DAMAGE.founder && !D.sunk) {
    D.sunk = true;
    D.sinkT = 0;
    sim?.world?.events?.push({ type: 'frigate', time: sim.world.time ?? 0, name: 'the frigate founders' });
  }
}

/** A step of her flooding (the engine's) and the water's weight on her where it lies. */
function flood(s, D, dt, level, pump, add) {
  const h = holdOf(s);
  holdWater(h, D.water);
  stepFlood(h, dt, {
    toWorld: (q) => s.toWorld(q),
    R: s.body.R,
    surface: () => level,
    holes: D.leaks.map((L) => ({ p: L.q, area: L.A })),
    pump,
    add,
  });
  D.water = h.total;
  D.inflow = h.inflow;
  const W = D.water * 1025 * G;
  s.loads = W > 0 ? [{ at: h.at.slice(), F: [0, -W, 0] }] : [];
}

/**
 * Foundered: her ports and hatches go under one after another and the sea pours in through them
 * (the engine's flooding through them as holes of their size: ~1 m³/s each port under), until she
 * holds more than she displaces and goes down, by the head or the stern as the water runs in her;
 * on the bottom (the engine's settling on the bed) or 60 m down, out of sight, she lies still: no
 * more steps (F.wreck).
 */
function sinking(sim, F, dt) {
  const D = F.damage;
  const s = F.ship;
  D.sinkT = (D.sinkT ?? 0) + dt;
  const level = F.level ?? s.level;
  // (the gun deck's ports and the hatches: holes the sea pours in by when they are under it; and
  // the sea working through her strained seams, ~0.4 m³/s)
  const ports = [[12, 1.6, 5.6], [-12, 1.6, 5.6], [12, 1.6, -5.6], [-12, 1.6, -5.6], [0, 3.8, 0]].map((q) => ({ q, A: 0.6 }));
  const leaks = D.leaks;
  D.leaks = leaks.concat(ports);
  flood(s, D, dt, level, 0, [{ p: [0, KEEL_Y + 1, 0], Q: 0.4 }]);
  D.leaks = leaks;
  const M = s.H.M / 1025; // m³ she displaces at her waterline
  const keel = s.toWorld([0, KEEL_Y - 0.4, 0])[1];
  const floor = F.floor ? F.floor(s.body.X, s.body.Z) : level - 30;
  const onBed = restOnBed(s.body, keel, floor, 0.2);
  if ((onBed || keel < floor + 0.2 || keel < level - 60 || D.water > 2.5 * M) && !F.wreck) {
    F.wreck = { t: sim?.world?.time ?? 0, at: keel };
    s.body.vx = s.body.vy = s.body.vz = 0;
    s.body.wr = s.body.wy = s.body.wp = 0;
    sim?.world?.events?.push({ type: 'frigate', time: sim.world.time ?? 0, name: 'the frigate goes down' });
  }
}
