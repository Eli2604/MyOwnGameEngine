/**
 * A film's vessels and creatures (PLAN3 HE, FEAT-205): what the intro's code did by name (its hooks,
 * once the intro's code) as the film script's generic actions (cinema/filmScript.js registers them):
 *
 *   { act: 'vessel', vessel, order?, target?, crew?, place?, sail?, speed? }   order a vessel:
 *       order 'engage' | 'board' | 'flee' | 'wreck' (its captain, at the target: a vessel, or a point [x, z])
 *             'broadside' (every gun of its side facing the target, one after another: gap s)
 *             'standDown' (every fight of hers over, her guns' crews stood down)
 *       crew  a drill for her crew ('setAll', 'trim', 'secure': ai/crews/crew.js)
 *       place { aboard: '<vessel>', at: [x, y, z] (that one's frame), heading: 'same' | deg (a course), speed: 'same' | m/s }
 *             or { at: [x, z], course: deg, speed }: the vessel put there, upright, held by nothing
 *       sail  [[x, z], …]: her sailing master steering for those marks under plain sail (set: false: as she is)
 *       cruise deg: on that course (as the wind's: where she goes to), as a scene's frigate cruises; her course
 *             already: nothing done
 *   { act: 'damage', vessel, batter?: { hull, water, masts }, dismast?: [mast], refit?: true, lean?: { side, N } }
 *   { act: 'creature', kind: 'kraken', prey, from, dist?, depth?, size?, seed?, flag? }   raise a creature
 *       near a target (on its far side from `from`), after it; flag: set when it has surfaced
 *   { act: 'effect', kind: 'lightning', near, off: [dx, dz] }   a bolt from the clouds near a vessel or a subject
 *
 *   The vessel action's more (what were the intro's beats' setups, PLAN3 HE):
 *       berth: 'atOnce'   in her berth again at once (a jump back), her sails furled, no voyage
 *       underWay          off her berth (her crew's work done behind the cut)
 *       place { anchorage: [dx, dz], course, speed }   by her anchorage (her berth's 70 m off if none)
 *       sail with from: 'anchorage' (the marks [dx, dz] off it)
 *       atSea { at: [x, z], course, speed, force }   at sea there under plain sail, unless she is at sea near it already
 *       offStage [x, z]   held far off, sails furled, no voyage, no fight (until her beat brings her in)
 *       approach { from, off: [dx, dz], speed, sail: [dx, dz] }   put off another (dx, dz from her), heading for her
 *       clothOff          her sails drawn as flat panels (one ship's cloth near the camera at a time)
 *       unforce           her fight's forced target let go;  stop: no voyage;  helm: null (let go)
 *       target 'kraken'   the film's kraken (its contact: to flee from)
 *   { act: 'yard', captain: 'reset' | speaking: bool | board: { access, to, from } }   the shipyard's captain of the film's ship
 *   { act: 'creature', clear: true } | { act: 'creature', submerge: true }   the film's krakens gone, or down
 *   { act: 'creature', kind: 'kraken', hold: true }   the scene's own kraken (its prop's) the film's, held where it
 *       lurks: its plan (after a delay, the nearest ship) left to the film
 *   { act: 'creature', kind: 'kraken', attack: '<vessel>' | 'nearest', side?: 'port' | 'starboard', range? }   the
 *       film's kraken (the scene's own) up from the deep and after her; already after a ship: nothing done
 * Spots: { spot: 'yard', of: '<a yard spot>', facing?: d, local?: [ahead, up, left] } (the shipyard's: captain, gate,
 *   browFoot, browTop, camera, cameraTarget; a stand-in round the film's ship without a yard); { spot: 'farSide', of,
 *   from, d, h, turn } (beyond a vessel, away from another); { spot: 'aboard', vessel, at, side: '<vessel>' } (z
 *   to that vessel's side). Conditions: { vessel, is: 'wreckedHull' } (on the rocks, sunk or held: her masts aside).
 *
 * A vessel by name: the director's own (I.ours(), I.pirates()), else a frigate of the running world by
 * its nation, its name or its film tag.
 */
import { makeHullBody } from '../physics/floating/hullDynamics.js';
import { Pilot } from '../ai/commanders/sailingMaster.js';
import { cut, endBoarding } from '../ai/commanders/naval.js';
import { damageOf, rigStruck, repair } from '../vehicles/ship/damage.js';
import { spawnKraken, placedKrakens, nearestShip } from '../sim/kraken.js';
import { elevate } from '../vehicles/ship/cannon.js';
import { layFor, sideOf } from '../ai/commanders/battle.js';
import { registerFilmActions, spotPoint } from './filmScript.js';
import { berthAtOnce, getUnderWay, cruiseOn } from '../vehicles/ship/frigateWorld.js';
import { SHIP_SPOTS } from '../world/transport/sea/shipyard.js';

const DEG = Math.PI / 180;

/** A heading (rad) from a course in degrees as the wind's (0: +x, 90: +z). */
export const headingOfCourse = (deg) => -deg * DEG;

/** A ship put at (x, z) heading `heading` (rad, as her yaw) at `speed` m/s ahead, upright, held by nothing. */
export function placeShip(F, x, z, heading, speed = 0) {
  const s = F.ship;
  const b = makeHullBody(s.H, { x, z, level: F.level ?? s.level, yaw: heading });
  Object.assign(s.body, { X: b.X, Y: b.Y, Z: b.Z, yaw: b.yaw, roll: 0, pitch: 0, R: b.R, wr: 0, wy: 0, wp: 0, vy: 0 });
  s.body.vx = Math.cos(heading) * speed;
  s.body.vz = -Math.sin(heading) * speed;
  s.hold = null;
  s.tow = null;
  // (her sides' spray begun again where she is put: sim/hullSpray.js reads their speeds from their last places)
  if (F.adapter) F.adapter.hullSpray = null;
  for (const a of Object.values(s.anchors)) if (a.state === 'stowed' && a.p) a.p = s.toWorld(a.def?.cathead ?? [20, 6, 0]);
  return F;
}

/** Her sailing master: a Pilot of hers steering for marks (place frame), all plain sail drawing. */
export function sailOn(F, marks, { set = true } = {}) {
  const P = new Pilot(F.ship, { route: marks.map((m) => m.slice()), anchorAt: null, crew: F.crew, phase: 'sail' });
  F.voyage = P;
  F.demo = null;
  if (set) {
    F.ship.setAll(1);
    // (braced for the wind she feels after her next step: the beat's weather, her new heading)
    F.ship.trim(1, true);
  }
  return P;
}
/** Every fight of hers over: no enemy, her guns' crews stood down. */
export function standDown(sim, F) {
  for (const B of [...(sim.world.boardings ?? [])]) if (B.att === F || B.def === F) ((B.state = 'repelled'), endBoarding(sim, B));
  if (F.lashedTo) cut(sim.world, F, F.lashedTo), (F.lashedTo.lashedTo = null), (F.lashedTo = null);
  F.battle = null;
  F.fleeing = null;
  F.crew?.order('secure');
}
/** Her damage as a long fight and a night's gale leave it (if it is not already worse): her hull, the mizzen gone, sails torn, water in her. */
export function batter(sim, F, { hull = 0.42, water = 140, mast = 'mizzen', masts = [mast] } = {}) {
  const D = damageOf(F);
  D.hull = Math.min(D.hull, hull);
  D.water = Math.max(D.water, water);
  dismast(sim, F, masts);
  for (const q of Object.values(F.ship.sails)) if (!q.lost) q.torn = Math.max(q.torn ?? 0, 0.35);
  return D;
}
/** Her masts over the side (src/vehicles/ship/damage.js rigStruck: three strikes each; drawn as stumps, render/frigate.js setMastLost). */
export function dismast(sim, F, masts) {
  for (const id of masts) {
    const x = { fore: 15.5, main: 1, mizzen: -14 }[id];
    for (let k = 0; k < 3 && !F.ship.mastLost?.[id]; k++) rigStruck(sim, F, [x, 20, -6], [x, 20, 6]);
  }
}
/**
 * A ship made whole again (a beat jumped back to, after the film has wrecked or sunk her): afloat,
 * off the rocks, her hull, masts, sails and lines as new, the water out of her, no one holding her.
 */
export function refit(sim, F) {
  standDown(sim, F);
  const s = F.ship;
  const D = damageOf(F);
  repair(F, 'masts', true);
  repair(F, 'sails', 1);
  repair(F, 'lines', 1e3);
  Object.assign(D, { hull: 1, rig: 1, water: 0, leaks: [], marks: [], hits: 0, rigHits: 0, inflow: 0, sunk: false, sinkT: 0, down: 0 });
  for (const id of Object.keys(D.masts)) D.masts[id] = 0;
  repair(F, 'water', 0);
  s.loads = [];
  F.wreck = null;
  F.aground = null;
  F.lean = null;
  F.struck = false;
  F.prize = null;
  F.seizedBy = null;
  F.fleeing = null;
  s.hold = null;
  return F;
}
/** Whether the film has left her past what a beat before it wants: on the rocks, sunk, held, or (masts) a mast by the board. */
export function wrecked(F, masts = true) {
  const D = F.damage;
  return !!(F.wreck || F.aground || D?.sunk || F.seizedBy || (masts && F.ship.mastLost && (F.ship.mastLost.fore || F.ship.mastLost.main)));
}
/** The film's krakens gone from a world's sea (a jump back: the one it raises next is the only one). */
export function clearKrakens(I, w = I.sim().world) {
  for (const K of w.krakens ?? []) K.letGo?.();
  if (w.krakens) w.krakens.length = 0;
  I.kraken = null;
}
/** The film's kraken, risen in a world near a ship (its far side from `from`), after it. */
export function raiseKraken(I, prey, from, { dist = 150, depth = 22, size = 30, seed = 7, world = I.sim().world } = {}) {
  const w = world;
  const p = prey.ship.toWorld([0, 0, 0]);
  const q = from.ship.toWorld([0, 0, 0]);
  const d = [p[0] - q[0], p[2] - q[2]];
  const L = Math.hypot(d[0], d[1]) || 1;
  const at = [p[0] + (d[0] / L) * dist, p[2] + (d[1] / L) * dist];
  const K = spawnKraken(w, { at, depth, size, seed, roam: 40 });
  K.noAbandon = true;
  // (the film's kraken shrugs off the shot and the blasts: it does not let go before she is under)
  K.flinch = () => K;
  // (the side of her away from the other ship: it takes her from the far side)
  const side = prey.ship.toShip([at[0], 0, at[1]])[2] >= 0 ? 'port' : 'starboard';
  K.attack(prey, { side, approach: 'surface' });
  I.kraken = K;
  return K;
}
/**
 * A broadside (the film's: on its cue, not when the drill has the guns ready): every gun of F's side that
 * faces G cleared away, laid for the range and fired, one after another down her side (gap s apart).
 */
export function broadside(I, F, G, { gap = 0.14 } = {}) {
  const s = F.ship;
  const side = sideOf(F, G);
  const p = s.toWorld([0, 0, 0]), q = G.ship.toWorld([0, 0, 0]);
  const lay = layFor(Math.hypot(q[0] - p[0], q[2] - p[2]));
  const ids = Object.keys(s.guns).filter((id) => id.includes(side)).sort((a, b) => s.guns[b].def.muzzle[0] - s.guns[a].def.muzzle[0]);
  ids.forEach((id, k) => {
    s.readyGun(id);
    elevate(s.guns[id], lay);
    I.later(k * gap, () => s.fire(id, { lit: true, by: 'gunner', at: s.vent(id) }));
  });
  I.mark('broadside', { again: true, by: F.nation, guns: ids.length });
  return ids;
}

/* ------------------------------------------------------------------ the actions */

/** A vessel a film names: the director's own (I.ours(), I.pirates()), else a frigate of the running world by nation, name or film tag. */
export function vesselOf(I, name) {
  if (!name) return null;
  if (typeof name === 'object' && name.ship) return name;
  // (the director's own: I.vessel(name), or its ours() and pirates())
  const own = I.vessel?.(name) ?? (name === 'ours' || name === 'pirates' ? I[name]?.() : null);
  if (own) return own;
  const low = String(name).toLowerCase();
  return (I.sim?.()?.world.frigates ?? []).find((F) => F.nation === name || F.film === name || String(F.name ?? '').toLowerCase() === low) ?? null;
}
/** The simulation a vessel is in (the director's whereShip, else the running one). */
const simOf = (I, F) => (I.whereShip && I.stage?.sim ? I.stage.sim(I.whereShip(F) ?? I.stage.current()) : I.sim());
const speedOf = (F) => Math.hypot(F.ship.body.vx, F.ship.body.vz);

/** At sea at a point under plain sail on a course (unless she is at sea near it already, or force). */
function atSea(F, { at, course, speed = 4.5, force = false }) {
  if (force || !F.voyage || F.mode !== 'underWay' || Math.hypot(F.ship.body.X - at[0], F.ship.body.Z - at[1]) > 3000) {
    placeShip(F, at[0], at[1], headingOfCourse(course), speed);
    const h = headingOfCourse(course);
    sailOn(F, [[at[0] + Math.cos(h) * 20000, at[1] - Math.sin(h) * 20000]]);
  }
}
/** Out of the way (far off, her sails furled, held there) until her beat brings her in. */
function offStage(F, [x, z]) {
  if (F.wreck) return;
  placeShip(F, x, z, 0, 0);
  F.ship.setAll(0);
  F.ship.hold = { x, z, yaw: 0, period: 25 };
  F.voyage = null;
  F.battle = null;
}

/** { act: 'vessel', … }: a vessel ordered, put somewhere, set sailing (see the head of this file). */
export function vesselAction(I, a) {
  const F = vesselOf(I, a.vessel);
  if (!F) return;
  if (a.berth === 'atOnce') {
    F.voyage = null;
    if (berthAtOnce(simOf(I, F), F)) F.ship.setAll(0);
  }
  if (a.underWay && F.mode === 'berth') getUnderWay(simOf(I, F), F);
  if (a.stop) F.voyage = null;
  if (a.offStage) offStage(F, a.offStage);
  if (a.atSea) atSea(F, a.atSea);
  // (her course: cruising on it, unless she is already)
  if (Number.isFinite(a.cruise) && !(F.cruise?.deg === a.cruise && F.voyage === F.cruise.voyage)) cruiseOn(F, a.cruise);
  if (a.clothOff) F.clothOff = true;
  if (a.unforce) F.battle && (F.battle.forced = null);
  if (a.approach) {
    const A = a.approach;
    const G = vesselOf(I, A.from);
    const o = G.ship.toWorld([0, 0, 0]);
    const at = [o[0] + A.off[0], o[2] + A.off[1]];
    const h = Math.atan2(-(o[2] - at[1]), o[0] - at[0]);
    placeShip(F, at[0], at[1], h, A.speed ?? 0);
    if (A.sail) sailOn(F, [[o[0] + A.sail[0], o[2] + A.sail[1]]]);
  }
  if (a.place) {
    const p = a.place;
    if (p.anchorage) {
      const q = F.anchorage ?? { x: F.berth.x, z: F.berth.z + 70 };
      placeShip(F, q.x + p.anchorage[0], q.z + p.anchorage[1], headingOfCourse(p.course ?? 0), p.speed ?? 0);
    } else if (p.aboard) {
      const G = vesselOf(I, p.aboard);
      if (G) {
        const q = G.ship.toWorld(p.at ?? [0, 0, 0]);
        const heading = p.heading === 'same' || p.heading == null ? G.ship.body.yaw : headingOfCourse(p.heading);
        placeShip(F, q[0], q[2], heading, p.speed === 'same' ? speedOf(G) : p.speed ?? 0);
      }
    } else if (p.at) placeShip(F, p.at[0], p.at[1], headingOfCourse(p.course ?? 0), p.speed ?? 0);
  }
  if (a.sail) {
    const q = a.from === 'anchorage' ? F.anchorage ?? { x: F.berth.x, z: F.berth.z + 70 } : null;
    sailOn(F, q ? a.sail.map(([dx, dz]) => [q.x + dx, q.z + dz]) : a.sail, { set: a.set !== false });
  }
  if (a.helm !== undefined) F.ship.steer(a.helm);
  if (a.crew) a.concurrent ? F.crew?.order(a.crew, null, { concurrent: a.concurrent }) : F.crew?.order(a.crew);
  if (!a.order) return;
  const target = Array.isArray(a.target) ? a.target.slice() : a.target === 'kraken' ? I.kraken?.contact : vesselOf(I, a.target);
  switch (a.order) {
    case 'broadside':
      return target && broadside(I, F, target, a.gap != null ? { gap: a.gap } : {});
    case 'standDown':
      return standDown(simOf(I, F), F);
    default:
      return target && F.captain?.order(a.order, target);
  }
}

/** { act: 'damage', … }: a vessel battered, dismasted, made whole, lying over. */
export function damageAction(I, a) {
  const F = vesselOf(I, a.vessel);
  if (!F) return;
  const sim = simOf(I, F);
  if (a.refit) refit(sim, F);
  if (a.batter) batter(sim, F, a.batter === true ? {} : a.batter);
  if (a.dismast?.length) dismast(sim, F, a.dismast);
  if (a.lean) F.lean = { ...a.lean };
}

/** { act: 'creature', kind: 'kraken', … }: a creature raised near its prey, after it; { clear } the film's gone, { submerge } down. */
export function creatureAction(I, a) {
  if (a.clear) return clearKrakens(I);
  if (a.submerge) return void I.kraken?.submerge?.();
  if ((a.kind ?? 'kraken') !== 'kraken') return console.warn('film script: no creature', a.kind);
  if (a.hold || a.attack) return sceneKraken(I, a);
  const prey = vesselOf(I, a.prey), from = vesselOf(I, a.from) ?? prey;
  if (!prey) return;
  const o = {};
  for (const k of ['dist', 'depth', 'size', 'seed']) if (a[k] != null) o[k] = a[k];
  const K = raiseKraken(I, prey, from, { ...o, world: simOf(I, prey).world });
  if (a.flag) K.on('surfaced', () => ((I.flags ??= {})[a.flag] = true));
  return K;
}

/** The scene's own kraken (its prop's) as the film's: held (its plan the film's), or sent after a vessel. */
export function sceneKraken(I, a) {
  const w = I.sim().world;
  const K = I.kraken && w.krakens?.includes(I.kraken) ? I.kraken : placedKrakens(w)[0];
  if (!K) return null;
  I.kraken = K;
  K.plan = null;
  if (!a.attack || K.target) return K;
  const F = a.attack === 'nearest' ? nearestShip(w, K, a.range ?? Infinity) : vesselOf(I, a.attack);
  if (F && !F.damage?.sunk) K.attack(F, { side: a.side ?? null });
  return K;
}

/** { act: 'effect', kind: 'lightning', near, off }: a bolt drawn from the clouds down to the sea near a point (render/view.js). */
export function lightningAction(I, a) {
  const p = I.point(a.near);
  if (!p) return;
  const off = a.off ?? [0, 0];
  const w = I.w ?? I.sim().world;
  w.events.push({ type: 'lightning', pos: [p[0] + off[0], w.sea?.level ?? p[1], p[2] + off[1]], time: w.time, name: 'lightning over the sea' });
}

/** A film condition on a vessel: { vessel, is: 'aground' | 'wrecked' | 'sunk' | 'boarded' }. */
export function vesselIs(I, c) {
  const F = vesselOf(I, c.vessel);
  if (!F) return false;
  switch (c.is) {
    case 'aground': return !!F.aground;
    case 'wrecked': return wrecked(F);
    case 'wreckedHull': return wrecked(F, false);
    case 'sunk': return !!F.damage?.sunk;
    case 'boarded': return !!F.lashedTo;
    default: return false;
  }
}

/* ------------------------------------------------------------------ the shipyard */

/** The shipyard of the film's docks (its first place), or null. */
const yardOf = (I) => (I.whereShipyard ? I.stage.sim(I.whereShipyard(), false)?.world.shipyard ?? null : I.sim?.()?.world.shipyard ?? null);
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** The docks' spots (the shipyard's), or a stand-in round the film's ship for a dock place without a yard. */
export function yardSpots(I) {
  const Y = I.whereShipyard ? I.stage.sim(I.whereShipyard()).world.shipyard : yardOf(I);
  if (Y) return Y.spots;
  const F = I.ours();
  const o = F.ship.toWorld([0, 0, -12]);
  return { captain: add(o, [4, 1.2, -1]), captainFacing: [1, 0, 0], browFoot: add(o, [2, 1.2, 0]), browTop: F.ship.toWorld([-1.6, 7, -4.8]), gate: add(o, [22, 1.2, -3]), camera: add(o, [18, 3, -2]), cameraTarget: F.ship.toWorld([-2, 9, 0]) };
}
/**
 * A yard spot as a spot names it: the spot itself; facing d: d m ahead along the captain's facing (as given, level);
 * local [ahead, up, left]: in his frame (his facing made level and unit: in front of him, up, to his left).
 */
export function yardPoint(Sp, s) {
  const c = Sp[s.of];
  if (!c) return null;
  if (s.facing != null) {
    const F = Sp.captainFacing;
    return add(c, [(F?.[0] ?? 1) * s.facing, 0, (F?.[2] ?? 0) * s.facing]);
  }
  if (s.local) {
    const f0 = Sp.captainFacing ?? [1, 0, 0];
    const l = Math.hypot(f0[0], f0[2]) || 1;
    const f = [f0[0] / l, 0, f0[2] / l];
    const left = [f[2], 0, -f[0]]; // (facing +z, his left is +x)
    const [a, u, b] = s.local;
    return [c[0] + f[0] * a + left[0] * b, c[1] + u, c[2] + f[2] * a + left[2] * b];
  }
  return c.slice();
}
/** { act: 'yard', … }: the yard's captain of the film's ship (src/world/transport/sea/shipyard.js). */
export function yardAction(I, a) {
  const Y = yardOf(I), F = I.ours?.();
  if (a.captain === 'reset') {
    // (at the brow's foot, papers in hand; back ashore when jumped back to)
    const cap = Y?.captainOf?.(F, 'quay');
    if (cap && Y.Lo?.captain && (cap.on || cap.plan?.length)) {
      cap.on = null;
      cap.plan = [];
      cap.cur = null;
      cap.q = Y.Lo.captain.at.slice();
      cap.f = Y.Lo.captain.face.slice();
      Y.place(cap);
    }
  }
  if (a.speaking != null) {
    const cap = Y?.captains.get(F);
    if (cap) cap.speaking = !!a.speaking;
  }
  if (a.board) {
    // (up the brow to his quarterdeck)
    const cap = Y?.captains.get(F);
    if (cap && cap.on !== F) cap.plan = [...Y.board(cap, F, a.board.access ?? 'brow'), ...Y.aboard(cap, F, SHIP_SPOTS[a.board.to], SHIP_SPOTS[a.board.from])];
  }
}

// (the film script's own from here: any film, a place's 🎬 Movie or a film of places, can name them)
registerFilmActions(
  { vessel: vesselAction, damage: damageAction, creature: creatureAction, lightning: lightningAction, yard: yardAction, vesselOf },
  {
    vessel: vesselIs,
    // ({ apart: [a, b], over: m }: two vessels more than m apart, on the sea's plane)
    apart: (I, c) => {
      const F = vesselOf(I, c.apart[0]), G = vesselOf(I, c.apart[1]);
      return !!F && !!G && Math.hypot(F.ship.body.X - G.ship.body.X, F.ship.body.Z - G.ship.body.Z) > (c.over ?? 0);
    },
  },
  {
    yard: (I, s) => yardPoint(yardSpots(I), s),
    farSide: (I, s) => {
      const P = vesselOf(I, s.of), F = vesselOf(I, s.from);
      if (!P || !F) return null;
      const p = P.ship.toWorld([0, 0, 0]), q = F.ship.toWorld([0, 0, 0]);
      const a = Math.atan2(p[2] - q[2], p[0] - q[0]) + (s.turn ?? 0.5);
      return [p[0] + Math.cos(a) * s.d, (I.w.sea?.level ?? p[1]) + s.h, p[2] + Math.sin(a) * s.d];
    },
  },
);
