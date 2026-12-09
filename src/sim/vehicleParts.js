/**
 * Vehicles damaged piece by piece (PLAN3 DG), on top of a crash's harm (sim/suvParts.js
 * crashDamage: c.wreck, its wheels bent or broken, the radiator, the engine) and the hit zones
 * (sim/ordnance.js carHit: fuel, engine, tyres, cabin): what a round, a shell, a blast does to what
 * makes it go, part by part, and what that leaves it able to do.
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
import { holeTyre } from './tyres.js';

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
