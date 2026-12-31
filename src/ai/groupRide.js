import RIDE from '../files/rules/animalRide.json' with { type: 'json' };
import { parsePath } from './patrol.js';

/**
 * An animal as a group's vehicle (FEAT-480, WP-ANIMALRIDE; the user, 2026-12-31: "For the grouping also allow adding an
 * animal as a vehicle for the people (eg. elephant with many people on it in a saddle)"): a group's behaviour.ride, as the
 * 👥 Groups editor makes it (src/editor/groups/panel.js, beside the crew's vehicle) and the world takes it
 * (models/groupExpand.js). Pure data, no three.js, no DOM; the numbers src/files/rules/animalRide.json.
 *
 *   behaviour.ride   { animal (RIDE_ANIMALS: elephant, horse), count (how many of them), seats? ([man index | null]: who sits
 *                    on each seat in order, the animals' seats one after another; none: the men in order) }; only kept
 *                    where given (a group without one is as before)
 *
 *   RIDE_ANIMALS                 the animals a group can ride (the rules' animals)
 *   normalizeRide(r)             a ride made sound, or null (none, an unknown animal)
 *   rideSeatList(ride)           its seats one after another: [{ animal (its index), seat (on it), label, role, how }]
 *   seatAssignment(ride, n)      the group's n men on them: [{ man, animal, seat }] (each man once; a seat chosen for a man
 *                                past n left empty), and walkers: the men on no seat
 *   expandRide(G, men, o)        the world's records: { animals (each wearing its tack, its seats' riders by mountId, the
 *                                group's route and formation in its cav), seated: [{ man, animal, seat }] } and each man's
 *                                record of men[k] given rides and seat (sim/mounts.js links them, seats them, rides them)
 */
export const RIDE_ANIMALS = Object.fromEntries(Object.entries(RIDE.animals).filter(([k]) => k !== '_'));
const clampInt = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.round(Math.min(hi, Math.max(lo, +v))) : d);

/** The seats of one animal of that kind (the rules' seats of its seat tack). */
export const animalSeats = (animal) => RIDE.seats[RIDE_ANIMALS[animal]?.seats] ?? [];

/** A ride made sound, or null. */
export function normalizeRide(r) {
  if (!r || typeof r !== 'object' || !RIDE_ANIMALS[r.animal]) return null;
  const A = RIDE_ANIMALS[r.animal];
  const count = clampInt(r.count, RIDE.count.min, A.most, RIDE.count.min);
  const n = Math.min(RIDE.count.seats, count * animalSeats(r.animal).length);
  const out = { animal: r.animal, count };
  if (Array.isArray(r.seats) && r.seats.length) {
    const seen = new Set();
    const seats = r.seats.slice(0, n).map((v) => {
      if (v === null || v === '' || !Number.isFinite(+v)) return null;
      const k = Math.round(+v);
      if (k < 0 || k > 199 || seen.has(k)) return null;
      seen.add(k);
      return k;
    });
    if (seats.some((v) => v != null)) out.seats = seats;
  }
  return out;
}

/** Its seats one after another (each animal's in the rules' order). */
export function rideSeatList(ride) {
  const R = normalizeRide(ride);
  if (!R) return [];
  const S = animalSeats(R.animal);
  const out = [];
  for (let a = 0; a < R.count; a++) S.forEach((s, k) => out.push({ animal: a, seat: k, label: R.count > 1 ? `${a + 1}: ${s.label}` : s.label, role: s.role, how: s.how }));
  return out;
}

/**
 * The group's n men on its seats (see the top): the seats chosen (ride.seats[i]: the man on seat i), else the men in order;
 * a man chosen twice or past n is taken once or not at all. → { seated: [{ man, animal, seat }], walkers: [man…] }.
 */
export function seatAssignment(ride, n) {
  const R = normalizeRide(ride);
  const list = rideSeatList(R);
  const seated = [];
  const used = new Set();
  if (R?.seats) {
    R.seats.forEach((m, i) => {
      if (m == null || m >= n || used.has(m) || !list[i]) return;
      used.add(m);
      seated.push({ man: m, animal: list[i].animal, seat: list[i].seat });
    });
  } else if (R) {
    for (let i = 0; i < Math.min(n, list.length); i++) {
      used.add(i);
      seated.push({ man: i, animal: list[i].animal, seat: list[i].seat });
    }
  }
  const walkers = [];
  for (let m = 0; m < n; m++) if (!used.has(m)) walkers.push(m);
  return { seated, walkers };
}

/** The group's route in its own frame as [[x, z]…]: the placement's drawn patrol path, else its behaviour's route. */
function routeOf(G, p) {
  const W = typeof p?.patrolPath === 'string' && p.patrolPath.trim() ? parsePath(p.patrolPath) : [];
  if (W.length) return W.map((w) => [w.p[0], w.p[1]]);
  const R = G?.behaviour?.route ?? [];
  return R.length ? R.map((q) => [q.x, q.z]) : [[0, 0]];
}

/**
 * The world's records for a group's ride (models/groupExpand.js): its animals (each wearing its tack, standing back m behind
 * the group's place and gap apart; mountId and cav as library/models/cavalry.json's: sim/mounts.js runs them as a group of
 * kind ride along the group's route, abreast in a line formation, never charging) and each seated man's record (men[k],
 * the k-th man's record: rides its mountId, seat its index). o: { name, side, seed }. → { animals, seated } or null.
 */
export function expandRide(G, men, o = {}) {
  const R = normalizeRide(G?.behaviour?.ride);
  if (!R || !men?.length) return null;
  const A = RIDE_ANIMALS[R.animal];
  const M = RIDE.move;
  const gap = M.gap[A.species] ?? M.gap.elephant;
  const line = G?.formation?.shape === 'line';
  const key = `ride:${G.id ?? o.name ?? 'group'}:${o.seed ?? 1}`;
  const cav = {
    key,
    kind: 'ride',
    route: routeOf(G, o),
    side: o.side ?? 'blue',
    hostile: false,
    charge: M.charge,
    // (its route in the group's frame: turned as the group was placed, sim/mounts.js)
    frame: true,
    gap,
    ...(line ? { abreast: M.abreast[A.species] ?? gap } : {}),
  };
  const animals = [];
  for (let k = 0; k < R.count; k++) {
    const x = line ? (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (cav.abreast ?? gap) : 0;
    const z = -M.back - (line ? 0 : k * gap);
    animals.push({
      p: [x, 0, z],
      home: [0, 0, 0],
      yaw: 0,
      species: A.species,
      coat: A.coat,
      size: 1,
      range: 30,
      health: A.health,
      kg: A.kg,
      seed: ((k * 0.37 + (o.seed ?? 1) * 0.11) % 1 + 1) % 1,
      mountId: `${key}#${k}`,
      cav,
      cavIndex: k,
      gear: { tack: A.tack.slice() },
      ...(o.name ? { group: o.name } : {}),
    });
  }
  const { seated } = seatAssignment(R, men.length);
  for (const s of seated) {
    const e = men[s.man];
    if (!e) continue;
    e.rides = `${key}#${s.animal}`;
    e.seat = s.seat;
    // (on it from the start: where its seat is, sim/mounts.js seatRiders puts him there as the world is made)
    e.p = animals[s.animal].p.slice();
  }
  return { animals, seated };
}
