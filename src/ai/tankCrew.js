import { vehicleContacts, vehicleSide } from './vehicleSides.js';
import { hostile, sideOf, PLAYER_SIDE } from './sides.js';
import { traceVoxels } from './sight.js';
import { MATERIALS } from '../sim/materials.js';
import { driveTo } from './carDriver.js';
import { fireGun } from '../sim/tankDynamics.js';
import { lineClear } from '../sim/tankGun.js';
import { carToWorld } from '../sim/carPhysics.js';
import { crewOf } from './crewSkills.js';
import { tuned } from '../rig/rigTuning.js';

/**
 * A tank's crew at war (PLAN3 AP; sim/launchers.js tankFireControl hands them the gun when a crew
 * of a side is in it and you are not): the commander looks for what is hostile, the gunner lays on
 * it and fires, the driver halts for the shot and goes on, or drives to where the enemy was.
 *
 *  - Looking (every CREW.scan s): the hostile cars and boats (ai/vehicleSides.js: a tank first),
 *    the men on foot of another side, you if you are hostile to its side, within CREW.range and
 *    in sight of the commander's eye over the turret (ai/perception.js sightLine: walls, the
 *    ground and thick smoke block it). The one taken: armour first, then a vehicle, then men; the
 *    nearer the sooner; the one it is on kept unless another is much worse (CREW.keep).
 *  - Laying: the round for it (APFSDS for armour, HE for the rest), where it will be when the
 *    round gets there (its velocity × the time of flight, twice over), the elevation with the
 *    round's drag counted (sim/tankGun.js ballisticSolution); the turret and the gun turn to it at
 *    their drives' rates (sim/tankDynamics.js).
 *  - Firing: laid within CREW.tol m at the target, loaded, the line clear of anyone else
 *    (sim/tankGun.js lineClear: the target itself aside). On the move at more than CREW.haltAbove
 *    m the driver stops for the shot (the short halt: c.halt, sim/cars.js holds it braked), then
 *    drives on; closer it fires on the move (its gun is stabilised).
 *  - Driving: a tank with no route of its own (no lap) that has lost sight of its enemy drives to
 *    where it was last seen, to CREW.close m of it, and stops again once it sees it.
 *  - The commander (the second man in it: commanderSeat) stands in his open hatch (placeAboard poses him: the
 *    clip tankHatch, turned with the turret) and goes down inside, the hatch shut, for CREW.button
 *    s when it is shot at or hostile men on foot are within CREW.exposed m (hatchOpen).
 *
 *   stepTankCrew(sim, c, dt, t)   true while the crew has the gun (on a target)
 *   tankTargets(sim, c)           what it could shoot at: [{ ref, kind, armour, p, look, vel }]
 *   hatchOpen(c)                  is the commander up in his hatch
 *   hatchPoint(c)                 where his feet are in it (world)
 */
// its numbers: public/examples/rigs/tank.rig.json, rig tank's tuning 'crew.*' (PLAN3 HH, FEAT-206 WP-3; live: the Rig workbench's Tuning)
export const CREW = tuned('tank#tank', {}, { group: 'crew' });

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** A target's weight by what it is (armour first, then a vehicle, then men): the tank rig's tuning 'targets.*'. */
export const CREW_TARGETS = tuned('tank#tank', {}, { group: 'targets' });
const W = CREW_TARGETS;

/** The commander's eye over the turret (world). */
function eyeOf(c) {
  const p = carToWorld(c, [c.spec?.turretX ?? -0.35, 0, 0]);
  return [p[0], c.y + 3.1, p[2]];
}

export function tankTargets(sim, c) {
  const w = sim.world;
  const side = vehicleSide(c);
  if (!side) return [];
  const out = [];
  for (const v of vehicleContacts(w)) {
    if (v.ref === c || v.ref.dead || !hostile(side, v.side)) continue;
    out.push({ ref: v.ref, kind: 'car', armour: !!v.ref.spec?.tracked, p: v.aim, look: v.at, vel: v.v });
  }
  for (const m of w.enemies ?? []) {
    if (m.dead || m.aboard != null || m.inCar || !m.p || !hostile(side, sideOf(m))) continue;
    out.push({ ref: m, kind: 'man', armour: false, p: [m.p[0], m.p[1] + 0.9, m.p[2]], look: [m.p[0], m.p[1] + 1.5, m.p[2]], vel: [m.vx ?? 0, 0, m.vz ?? 0] });
  }
  const P = sim.ai?.player;
  if (P && !P.dead && P.p && !P.inCar && hostile(side, PLAYER_SIDE)) out.push({ ref: P, kind: 'man', armour: false, p: [P.p[0], P.p[1] + 0.9, P.p[2]], look: [P.p[0], P.p[1] + 1.5, P.p[2]], vel: [0, 0, 0] });
  return out;
}

const gone = (t) => !!(t.ref.dead || t.ref.wrecked || t.ref.armsWreck || t.ref.body?.sunk);

const OPAQUE = Uint8Array.from(MATERIALS, (m) => (m.fluidity < 0.95 && m.name !== 'glass' ? 1 : 0));
/**
 * Does the commander see it: the line from his eye to it, voxel by voxel (ai/sight.js), not through
 * anything solid (the ground, a wall, a building), its own tank's voxels and the target's passed
 * over (his eye is over the turret; a vehicle's roof is what he sees of it).
 */
function inSight(sim, c, eye, t) {
  const w = sim.world;
  const d = Math.hypot(t.look[0] - eye[0], t.look[2] - eye[2]);
  if (d > CREW.range) return false;
  if (!w.mat) return true;
  const own = c.owner ?? -9, theirs = t.ref.owner ?? -9;
  return !traceVoxels(w, eye, t.look, (i) => i >= 0 && w.mat[i] && OPAQUE[w.mat[i]] && w.owner[i] !== own && w.owner[i] !== theirs);
}

/** The commander looks round: the target worth taking now (or the one it is on), or null. */
function pick(sim, c, K) {
  const eye = eyeOf(c);
  let best = null, bs = 0;
  for (const t of tankTargets(sim, c)) {
    if (!inSight(sim, c, eye, t)) continue;
    const R = Math.hypot(t.p[0] - c.x, t.p[2] - c.z);
    let s = (t.armour ? W.armour : W[t.kind]) / (1 + R / 200);
    if (K.target && t.ref === K.target.ref) s *= CREW.keep;
    if (s > bs) (bs = s), (best = t);
  }
  return best;
}

/** One step of the crew's fight. True while they have the gun (laid on a target, firing). */
export function stepTankCrew(sim, c, dt, t, laySolution) {
  const w = sim.world;
  const T = c.td;
  const K = (T.crew ??= { scanT: 0, target: null, seen: null, seenT: -1e9, shots: 0, kills: 0, advancing: false });
  // its men at their posts and how good they are there (ai/crewSkills.js: the loader's reload, the gunner's lay)
  crewOf(c, t);
  // knocked out: its gun silent
  if (c.dead || c.wrecked || c.armsWreck) {
    T.lay = null;
    T.laying = false;
    K.target = null;
    return true;
  }
  stepHatch(sim, c, dt, K);
  // the target down: the next
  if (K.target && gone(K.target)) {
    w.events?.push({ type: 'tankKill', pos: K.target.p.slice(), time: t, name: `${c.label ?? 'the tank'}: target destroyed` });
    K.kills++;
    K.target = null;
    K.seen = null;
    K.scanT = 0;
  }
  K.scanT -= dt;
  if (K.scanT <= 0) {
    K.scanT = CREW.scan;
    const prev = K.target;
    const tg = pick(sim, c, K);
    if (tg) {
      K.target = tg;
      K.seen = tg.p.slice();
      K.seenT = t;
      if (!prev || prev.ref !== tg.ref) w.events?.push({ type: 'tankTarget', pos: tg.p.slice(), time: t, name: `${c.label ?? 'the tank'}: ${tg.armour ? 'tank' : tg.kind === 'car' ? 'vehicle' : 'troops'}, ${Math.round(Math.hypot(tg.p[0] - c.x, tg.p[2] - c.z))} m` });
    } else if (K.target && t - K.seenT > 2) K.target = null;
  }
  advance(sim, c, K, t);
  // a fire mission called on a mark (ai/fireSupport.js): laid on it with HE, fired when it is due
  const FM = T.fireMission;
  if (FM) {
    const L = laySolution(c, [FM.p[0], FM.p[1] + 0.8, FM.p[2]], 'he'); // (on what stands there, not the ground short of it)
    T.lay = { yaw: L.yaw, el: L.el };
    T.laying = true;
    const laid = Math.max(Math.abs(wrap(L.yaw - T.turret)), Math.abs(L.el - T.gunEl)) < Math.max(1.5e-4, CREW.tol / Math.max(1, L.R));
    if (laid && t >= FM.due && T.reload <= 0 && Math.abs(c.u ?? 0) < 1) {
      const block = lineClear(sim, c, FM.p);
      if (!block || block.kind === 'wall') {
        if (fireGun(sim, c, 'he')) {
          FM.rounds--;
          w.events?.push({ type: 'tankEngage', pos: FM.p.slice(), time: t, name: `${c.label ?? 'the tank'} fire mission, HE at ${Math.round(L.R)} m` });
        }
      }
    }
    if (Math.abs(c.u ?? 0) > 1) c.halt = (c.t ?? 0) + CREW.halt;
    if (FM.rounds <= 0) T.fireMission = null;
    return true;
  }
  const tg = K.target;
  if (!tg) return false;
  // where it is now (it moves), and where it will be when the round gets there
  const r = tg.ref;
  if (tg.kind === 'car') {
    const S = r.spec;
    tg.p = [r.x, r.y + (S?.H ?? 1.5) * 0.55, r.z];
    tg.vel = [r.vx ?? 0, 0, r.vz ?? 0];
  } else if (r.p) {
    const p = [r.p[0], r.p[1] + 0.9, r.p[2]];
    if (tg.last && dt > 0) tg.vel = tg.vel.map((v, i) => v * 0.8 + ((p[i] - tg.last[i]) / dt) * 0.2);
    tg.last = p;
    tg.p = p;
  }
  const kind = tg.armour ? 'apfsds' : 'he';
  let aim = tg.p, L = laySolution(c, aim, kind);
  for (let k = 0; k < 2; k++) {
    aim = [tg.p[0] + tg.vel[0] * L.tof, tg.p[1] + tg.vel[1] * L.tof, tg.p[2] + tg.vel[2] * L.tof];
    L = laySolution(c, aim, kind);
  }
  // (a gunner worse than a regular lays off by a little, a different way each round: ai/crewSkills.js errK)
  const off = Math.max(0, (c.crewK?.k?.lay ?? 1) - 1);
  if (off > 0) {
    const u = ((K.shots * 7919 + 3) % 13) / 6 - 1;
    L = { ...L, yaw: L.yaw + off * 1.5e-3 * u, el: L.el + off * 0.8e-3 * (((K.shots * 104729 + 5) % 11) / 5 - 1) };
  }
  T.lay = { yaw: L.yaw, el: L.el };
  T.laying = true;
  T.aimAt = aim;
  const err = Math.max(Math.abs(wrap(L.yaw - T.turret)), Math.abs(L.el - T.gunEl));
  const laid = err < Math.max(1.5e-4, CREW.tol / Math.max(1, L.R));
  const moving = Math.abs(c.u ?? 0) > 1;
  if (laid && T.reload <= 0 && moving && L.R > CREW.haltAbove) c.halt = (c.t ?? 0) + CREW.halt; // (the short halt)
  const steady = !moving || L.R <= CREW.haltAbove;
  if (!laid || !steady || T.reload > 0 || t - K.seenT > 1) return true;
  // never through one of ours (or anyone else): the target itself in the line is what it fires at
  const block = lineClear(sim, c, aim);
  const isTarget = (b) => b.car === r || b.man === r || (b.kind === 'player' && r === sim.ai?.player) || (b.kind === 'wall' && r.owner != null && w.owner?.[b.wall?.i] === r.owner);
  T.blockedBy = block && !isTarget(block) ? block : null;
  if (T.blockedBy) return true;
  const shot = fireGun(sim, c, kind);
  if (shot) {
    K.shots++;
    shot.round.target = r;
    w.events?.push({ type: 'tankEngage', pos: aim.slice(), time: t, name: `${c.label ?? 'the tank'} fires ${kind === 'apfsds' ? 'APFSDS' : 'HE'} at ${Math.round(L.R)} m` });
  }
  return true;
}

/** A tank with no route of its own drives to where it last saw its enemy, and stops once it sees it. */
function advance(sim, c, K, t) {
  if (c.lap || c.params?.advance === 'hold') return;
  const seeing = K.target && t - K.seenT < 1;
  if (K.advancing && (seeing || !K.seen)) {
    if (c.drive && !c.drive.done) c.drive.done = true;
    K.advancing = false;
    return;
  }
  if (!K.target && K.seen && t - K.seenT > 3 && t - K.seenT < CREW.memory && !K.advancing) {
    const d = Math.hypot(K.seen[0] - c.x, K.seen[2] - c.z);
    if (d < CREW.close) return;
    K.advancing = true;
    driveTo(c, [K.seen[0], c.y, K.seen[2]], { speed: 8, radius: CREW.close });
    sim.world.events?.push({ type: 'tankAdvance', pos: K.seen.slice(), time: t, name: `${c.label ?? 'the tank'} moves up to where the enemy was` });
  }
  if (K.advancing && (!c.drive || c.drive.done)) K.advancing = false;
}

/* ------------------------------------------------------------------ the commander's hatch */

/** The commander's hatch on the turret (turret frame, from the ring: back of it, on the left) and its rim's height over the hull's origin. */
export const HATCH = { at: [-0.7, -0.6], rim: 2.58, waist: 0.8 };

/** The commander's seat: the first seat after the driver's with a man in it (ai/battle.js seats the second man behind). */
export function commanderSeat(c) {
  return c.seats?.find((s) => !s.drive && s.who) ?? null;
}
/** Is the commander up in his open hatch (a crew of two or more; not buttoned up)? */
export function hatchOpen(c) {
  const K = c.td?.crew;
  const m = commanderSeat(c)?.who;
  return !!(c.td && m && !m.dead && !m.down && !(K && K.buttoned > 0) && c.params?.hatch !== 'closed');
}

/** Where the commander's feet are standing in his hatch (world), and his heading (the turret's). */
export function hatchPoint(c) {
  const a = c.td?.turret ?? 0;
  const [hx, hz] = HATCH.at;
  const tx = (c.spec?.turretX ?? -0.35) + hx * Math.cos(a) + hz * Math.sin(a);
  const tz = -hx * Math.sin(a) + hz * Math.cos(a);
  const p = carToWorld(c, [tx, HATCH.rim - HATCH.waist, tz]);
  return { p, yaw: c.yaw + a };
}

function stepHatch(sim, c, dt, K) {
  const w = sim.world;
  K.buttoned = Math.max(0, (K.buttoned ?? 0) - dt);
  // shot at (a hit on it), or hostile men close: down inside, the hatch shut
  const hit = c.lastHit && (c.t ?? 0) - c.lastHit.t < 0.5;
  let near = false;
  if (!hit) {
    const side = vehicleSide(c);
    for (const m of w.enemies ?? []) {
      if (m.dead || !m.p || m.aboard != null || m.inCar || !side || !hostile(side, sideOf(m))) continue;
      if (Math.hypot(m.p[0] - c.x, m.p[2] - c.z) < CREW.exposed) {
        near = true;
        break;
      }
    }
  }
  if (hit || near || (K.target && K.target.kind === 'man' && Math.hypot(K.target.p[0] - c.x, K.target.p[2] - c.z) < CREW.exposed)) {
    if (!(K.buttoned > 0)) w.events?.push({ type: 'hatch', pos: [c.x, c.y, c.z], time: w.time ?? 0, name: `${c.label ?? 'the tank'}: the commander buttons up` });
    K.buttoned = CREW.button;
  }
}
