import { makeHold, holdWater, stepFlood } from '../../sim/buoyancy.js';
import { holeTyre } from '../../sim/tyres.js';

/**
 * A vehicle's damage (FEAT-245: any vehicle's; was vehicles/ship/damage.js and sim/vehicleParts.js).
 * Kept cheap: a few numbers a vehicle, no extra simulation. Two parts:
 *
 * Her soundness, flooding and repairs (a hull's: a ship's, a sub's, a train's car):
 *  - her soundness (`hull`, 1 → 0: what the blows' energy broke of her, E / tune.sinkE each); a blow
 *    under her waterline (or within tune.wash of it) a hole (leaks: { q her frame, A m² }), drawn on
 *    her (`marks`: where, the way it went, its kind and size; the oldest go past MARKS);
 *  - the sea through her holes (the engine's flooding, sim/buoyancy.js stepFlood: Torricelli through
 *    each hole under the sea, the water lying in her hold as she lies), her pumps (tune.pump, manned
 *    while she has men standing), the water's weight a load where it lies (s.loads): she settles and
 *    lists; past tune.founder she founders (her kind's own sinking);
 *  - mended part by part (`repair`: her hull, her holes, the water, her rudder; her kind's own parts).
 *
 * What is a vehicle kind's own (a ship's: src/vehicles/ship/damage.js, round shot through her hull,
 * her sails and masts, her hold, her foundering) comes from `damageKind(test, kind)`:
 *   kind { fresh() her record, tune { sinkE, wash, hole, pump, founder }, event (her events' type),
 *          founders (its name), state(x, D) her own parts' state, repair(x, part, amount, D) → true
 *          if hers, health(x) her rig's health after a blow, hold(s) her hold (sim/buoyancy.js makeHold),
 *          sinking(sim, F, dt) foundered }
 *
 *   damageOf(V) → { hits, hull, rig, water, leaks, marks, down, dead, …her kind's, sunk }
 *   damageState(x)                        her damage part by part (for a yard: what to mend)
 *   repair(x, part, amount)               mend her
 *   hullHit(sim, F, q, dir, E, o)         a blow on her hull at q (her frame): soundness, a hole, its mark
 *   hullRammed(sim, F, q, E, A)           a blow from another vehicle (a ram): a breach of A m²
 *   stepDamage(sim, F, dt)                the sea coming in, the pumps, the water's weight; foundered: her kind's sinking
 *   floodHold(s, D, dt, level, pump, add, hold)  a step of her flooding and the water's weight on her
 *   damageRandom(F)                       her damage's random (repeatable: seeded per vehicle)
 *
 * Piece by piece (PLAN3 DG: a car's, an SUV's, a truck's, a tank's; was sim/vehicleParts.js), on
 * top of a crash's harm (sim/suvParts.js crashDamage: c.wreck, its wheels bent or broken, the
 * radiator, the engine) and the hit zones (sim/ordnance.js carHit: fuel, engine, tyres, cabin): what
 * a round, a shell, a blast does to what makes it go, part by part, and what that leaves it able to do.
 *
 *  - The wheels (car, SUV, truck: W.parts.wheels[FL, FR, RL, RR] 0..1): a round in a tyre (the
 *    'tyres' zone, the corner it is nearest) holes it (sim/tyres.js: it goes down by its hole, a heavy
 *    one bursts it; the dynamics pull to that side, the rim on the road), a heavy hit breaks the wheel
 *    or its arm (1: the rim on the ground, it drags and pulls hard, ≤ 5 m/s).
 *  - The tracks (a tank: W.parts.tracks[L, R] 0..1): a hit low on its side, on the running gear
 *    (a mine, a shell): at 1 the track is thrown: that side's sprocket drives nothing, the tank only
 *    slews round the dead track (sim/tankDynamics.js), both: it cannot move.
 *  - The engine (W.parts.engine 0..1, the 'engine' zone): its power falls with it (W.power: × the
 *    drive, the throttle), at 1 it is dead (sim/ordnance.js stops it).
 *  - The steering (W.parts.steer 0..1: a hit at a front corner, in the engine bay forward, a
 *    tank's final drives): sluggish (the wheel turned less, × 1 − 0.6·s), at 1 jammed where it was.
 *
 *   partAt(c, zone, local)          which part a hit at local (its frame: x forward, z right) in zone is
 *   vehiclePartHit(c, part, sev, o) that part hurt sev (0..1 more), its effect; returns c.wreck
 *   partsInput(c, out)              on whoever drives (sim/suvParts.js wreckInput): the steering and the power
 *   partsOf(c)                      { wheels, tracks, engine, steer, power, vmax } for a test, the inspector
 */
const G = 9.81;

// ------------------------------------------------------------------ her kind

const KINDS = []; // [{ test, …kind }]
/** A kind of vehicle's own damage (see the top): test(V) says she is one. */
export function damageKind(test, kind) {
  if (!KINDS.some((K) => K.test === test)) KINDS.push({ test, ...kind });
}
const NONE = {};
const kindOf = (V) => KINDS.find((K) => K.test(V)) ?? NONE;
const fresh = () => ({ hits: 0, hull: 1, rig: 1, water: 0, leaks: [], marks: [], down: 0, dead: 0, sunk: false });

/** Her damage (kept on her hull, `ship.damage`, F.damage the same object): F or the hull. */
export function damageOf(F) {
  const s = F.ship ?? F;
  const D = (s.damage ??= (kindOf(F).fresh ?? fresh)());
  D.marks ??= [];
  if (F.ship) F.damage = D;
  return D;
}

/**
 * Her damage part by part (for a yard: what to mend): { hull (soundness 0..1), holes (n, and
 * their places in her frame), marks, water (m³), …her kind's own parts (a ship's sails, masts,
 * lines), sunk }.
 */
export function damageState(x) {
  const D = damageOf(x);
  const K = kindOf(x);
  return {
    hull: D.hull,
    holes: D.leaks.length,
    holeAt: D.leaks.map((L) => L.q.slice()),
    marks: D.marks.length,
    water: D.water,
    ...(K.state?.(x, D) ?? {}),
    sunk: D.sunk,
  };
}

/**
 * Mend her (a yard's builders, or her own carpenter): part and how much of it.
 *  - 'hull': amount of soundness back (0..1), and as many holes plugged as amount × 10 (rounded up)
 *  - 'holes': amount holes plugged (the lowest first)
 *  - 'water': amount m³ pumped out
 *  - 'rudder': amount of her rudder back (0..1)
 *  - her kind's own parts (a ship's: src/vehicles/ship/damage.js, 'sails', 'masts', 'lines')
 * Returns her damageState after it.
 */
export function repair(x, part, amount = 1) {
  const s = x.ship ?? x;
  const D = damageOf(x);
  const K = kindOf(x);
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
    case 'rudder':
      D.rudder = Math.min(1, (D.rudder ?? 1) + n(amount));
      s.rudderK = D.rudder;
      break;
    default:
      if (!K.repair?.(x, part, amount, D)) throw new Error(`repair: no such part: ${part}`);
  }
  if (!D.leaks.length) {
    s.loads = D.water > 0 ? s.loads : [];
    D.inflow = 0;
  }
  if (D.sunk && D.water < (K.tune?.founder ?? Infinity) * 0.5 && D.hull > 0.3) D.sunk = false;
  K.health?.(x);
  return damageState(x);
}
function plug(D, k) {
  D.leaks.sort((a, b) => a.q[1] - b.q[1]);
  D.leaks.splice(0, Math.min(k, D.leaks.length));
}

/**
 * A blow on her hull from another vehicle (a ram: src/ai/commanders/naval.js, a torpedo): E J at q
 * (her frame); under or near her waterline a breach (area A m²: a stem stove into her side opens far
 * more than a ball).
 */
export function hullRammed(sim, F, q, E, A = 0.25) {
  const D = damageOf(F);
  const K = kindOf(F);
  D.hits++;
  D.hull = Math.max(0, D.hull - E / K.tune.sinkE);
  if (q[1] < K.tune.wash + 0.6) D.leaks.push({ q: q.slice(), A });
  // (drawn on her: her planking stove in there, as big as the breach: render/frigateDamage.js)
  mark(D, q, null, 'ram', Math.max(0.6, Math.min(1.6, Math.sqrt(A) * 2.4)));
  K.health?.(F);
  return D;
}

/** Her damage's random (repeatable in tests: seeded per vehicle). */
export function damageRandom(F) {
  let s = (F._rs ??= 1234567 + (F.ship?.L ? 0 : 0) + Math.floor((F.pr?.params?.seed ?? 1) * 7919)) >>> 0;
  s = (s + 0x6d2b79f5) >>> 0;
  F._rs = s;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * A blow on her hull at q (her frame), going dir (her frame, unit; null: none known), E J broken
 * out of her: her soundness, a hole under her waterline, its mark. o.hole: the hole's area (m², else
 * her kind's tune.hole); o.kind: what made it ('shot', 'crush': the kraken's arm stoving her planks in).
 */
export function hullHit(sim, F, q, dir, E, o = {}) {
  const D = damageOf(F);
  const K = kindOf(F);
  D.hits++;
  D.hull = Math.max(0, D.hull - E / K.tune.sinkE);
  const A = o.hole ?? K.tune.hole;
  if (q[1] < K.tune.wash) D.leaks.push({ q: q.slice(), A });
  const kind = o.kind ?? (A > 0.1 ? 'crush' : 'shot');
  mark(D, q, dir, kind, kind === 'shot' ? 0.15 + 0.05 * damageRandom(F) : Math.max(0.6, Math.min(1.6, Math.sqrt(A) * 2.4)));
  return D;
}

/** A hole drawn on her (render/frigateDamage.js): where, the way the blow went, its kind and size; the oldest go past MARKS. */
export const MARKS = 180;
function mark(D, q, dir, kind, r) {
  D.marks.push({ q: q.slice(), n: dir ? dir.slice() : null, kind, r: +r.toFixed(3) });
  if (D.marks.length > MARKS) D.marks.splice(0, D.marks.length - MARKS);
}

/** A hold for the engine's flooding (sim/buoyancy.js makeHold) from her hull's cells: her kind's hold made with it. */
export const vehicleHold = makeHold;

/**
 * The sea through her holes, the pumps, the water's weight on her: the engine's flooding
 * (sim/buoyancy.js stepFlood: Torricelli through each hole under the sea, the water lying in her
 * hold as she lies, her parts filling and crossing): its weight a load where it lies, so she
 * settles and lists to it by Archimedes (her hull's cells, hullDynamics.js). Foundered: her kind's sinking.
 */
export function stepDamage(sim, F, dt) {
  const D = F.damage;
  if (!D || !D.leaks.length || D.down === 'gone') return;
  const K = kindOf(F);
  if (D.sunk) return K.sinking?.(sim, F, dt);
  const s = F.ship;
  const level = F.level ?? s.level;
  // (the pumps: manned while she has men standing)
  const able = F.crew ? F.crew.men.filter((m) => !m.dead && !m.hurt?.lasting).length : 0;
  const pump = able > 8 && !F.abandoned ? K.tune.pump : 0;
  floodHold(s, D, dt, level, pump, null, K.hold(s));
  if (D.water > K.tune.founder && !D.sunk) {
    D.sunk = true;
    D.sinkT = 0;
    sim?.world?.events?.push({ type: K.event ?? 'vehicle', time: sim.world.time ?? 0, name: K.founders ?? 'she founders' });
  }
}

/** A step of her flooding (the engine's) in her hold h and the water's weight on her where it lies. */
export function floodHold(s, D, dt, level, pump, add, h) {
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

// ------------------------------------------------------------------ piece by piece (was sim/vehicleParts.js)

export const VPARTS = { flat: 0.5, steerSlow: 0.6, trackVmax: 1.5 };

/** Its wreck record (as sim/suvParts.js crashDamage keeps it) and its parts. */
export function wreckOf(c) {
  const W = (c.wreck ??= { crush: 0, crushRear: 0, radiator: false, engine: false, airbags: false, wheels: [0, 0, 0, 0], vmax: Infinity, pull: 0, drag: 0, steam: 0, smoke: 0, crashes: 0, worstDv: 0 });
  W.parts ??= { wheels: [0, 0, 0, 0], tracks: [0, 0], engine: 0, steer: 0 };
  W.power ??= 1;
  return W;
}

/** Which part a hit at local (x forward, y up, z right) in zone is. */
export function partAt(c, zone, l) {
  const S = c.spec ?? {};
  const L = S.L ?? 4.2, Wd = S.W ?? 1.8;
  const right = l[2] > 0;
  const front = l[0] > 0;
  if (S.tracked) {
    // (low on its side: the running gear; at the back, low: the final drives, its steering)
    if (l[1] < 1.0 && Math.abs(l[2]) > Wd * 0.3) return right ? 'trackR' : 'trackL';
    if (zone === 'engine' && l[1] < 1.2 && l[0] < -L * 0.35) return 'steering';
    if (zone === 'engine') return 'engine';
    return null;
  }
  if (zone === 'tyres') return 'wheel' + ((front ? 0 : 2) + (right ? 1 : 0));
  if (zone === 'engine') return front && Math.abs(l[2]) > Wd * 0.25 && l[1] < 0.7 ? 'steering' : 'engine';
  return null;
}

/** The part hurt sev more (0..1), and what it does to it (see the top). o: { heavy }. */
export function vehiclePartHit(c, part, sev, o = {}) {
  if (!part) return null;
  const W = wreckOf(c);
  const P = W.parts;
  const add = (v) => Math.min(1, v + Math.max(0, sev) * (o.heavy ? 2 : 1));
  const w = c.world;
  let name = null;
  if (part.startsWith('wheel')) {
    const i = +part.slice(5);
    const was = W.wheels[i];
    P.wheels[i] = add(P.wheels[i]);
    // the tyre holed (sim/tyres.js: it goes down by its hole; a heavy hit bursts it); the wheel broken at 1
    holeTyre(c, i, o.heavy ? 'blowout' : 'bullet');
    name = 'a tyre holed';
    W.wheels[i] = Math.max(W.wheels[i], P.wheels[i] >= 1 ? 2 : 0);
    if (W.wheels[i] > was) {
      const side = i % 2 ? -1 : 1; // (a right wheel pulls it right: steer +: to the left)
      W.pull = Math.max(-0.45, Math.min(0.45, W.pull + side * (W.wheels[i] === 2 ? 0.25 : 0.07) * (i < 2 ? 1 : 0.5)));
      if (W.wheels[i] === 2) W.drag = Math.max(W.drag, 0.3);
      name = 'a wheel broken';
    }
  } else if (part === 'trackL' || part === 'trackR') {
    const i = part === 'trackL' ? 0 : 1;
    const was = P.tracks[i];
    P.tracks[i] = add(P.tracks[i]);
    if (P.tracks[i] >= 1 && was < 1) name = `its ${i ? 'right' : 'left'} track thrown`;
  } else if (part === 'engine') {
    P.engine = add(P.engine);
    W.power = Math.max(0, 1 - P.engine);
    if (P.engine >= 1) (W.engine = true), (name = 'its engine wrecked');
    else name = 'its engine hit';
  } else if (part === 'steering') {
    const was = P.steer;
    P.steer = add(P.steer);
    if (P.steer >= 1 && was < 1) (W.steerJam = c.input?.raw?.steer ?? c.input?.steer ?? 0), (name = 'its steering jammed');
    else name = 'its steering hit';
  } else return null;
  // what it can still do
  const worst = Math.max(...W.wheels);
  const thrown = P.tracks.filter((x) => x >= 1).length;
  W.vmax = Math.min(W.vmax, worst === 2 ? 5 : worst === 1 ? 16 : Infinity, thrown === 2 ? 0 : thrown === 1 ? VPARTS.trackVmax : Infinity, P.engine >= 1 ? 0 : Infinity);
  if (name) w?.events?.push({ type: 'vehiclePart', pos: [c.x, c.y, c.z], time: w.time ?? 0, name: `${c.label ?? 'the vehicle'}: ${name}`, part, value: +(part.startsWith('wheel') ? P.wheels[+part.slice(5)] : part.startsWith('track') ? P.tracks[part === 'trackL' ? 0 : 1] : part === 'engine' ? P.engine : P.steer).toFixed(2) });
  return W;
}

/** On whoever drives: the steering sluggish or jammed, the throttle held to the power left. */
export function partsInput(c, out) {
  const W = c.wreck;
  const P = W?.parts;
  if (!P) return out;
  if (P.steer >= 1) out.steer = W.steerJam ?? 0;
  else if (P.steer > 0) out.steer = (out.steer ?? 0) * (1 - VPARTS.steerSlow * P.steer);
  if (W.power < 1) out.throttle = Math.min(out.throttle ?? 0, W.power);
  return out;
}

/** How much of a part a hit of `amount` (sim/ordnance.js VEHICLE_WEAPONS scale) takes: its hp. */
export const PART_HP = { wheel: 30, track: 150, engine: 160, steering: 70 };
export const hitSev = (part, amount) => amount / (PART_HP[part.startsWith('wheel') ? 'wheel' : part.startsWith('track') ? 'track' : part] ?? 100);

/** What is left of it, part by part. */
export function partsOf(c) {
  const W = c.wreck;
  const P = W?.parts ?? { wheels: [0, 0, 0, 0], tracks: [0, 0], engine: 0, steer: 0 };
  return { wheels: W?.wheels?.slice() ?? [0, 0, 0, 0], damage: { ...P, wheels: P.wheels.slice(), tracks: P.tracks.slice() }, power: W?.power ?? 1, vmax: W?.vmax ?? Infinity, pull: W?.pull ?? 0 };
}
