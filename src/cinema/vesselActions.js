/**
 * A film's vessels and creatures (PLAN3 HE, FEAT-205): what the intro's code did by name (its hooks,
 * src/intro/introScript.js) as the film script's generic actions (cinema/filmScript.js registers them):
 *
 *   { act: 'vessel', vessel, order?, target?, crew?, place?, sail?, speed? }   order a vessel:
 *       order 'engage' | 'board' | 'flee' | 'wreck' (its captain, at the target: a vessel, or a point [x, z])
 *             'broadside' (every gun of its side facing the target, one after another: gap s)
 *             'standDown' (every fight of hers over, her guns' crews stood down)
 *       crew  a drill for her crew ('setAll', 'trim', 'secure': ship/crew.js)
 *       place { aboard: '<vessel>', at: [x, y, z] (that one's frame), heading: 'same' | deg (a course), speed: 'same' | m/s }
 *             or { at: [x, z], course: deg, speed }: the vessel put there, upright, held by nothing
 *       sail  [[x, z], …]: her sailing master steering for those marks under plain sail (set: false: as she is)
 *   { act: 'damage', vessel, batter?: { hull, water, masts }, dismast?: [mast], refit?: true, lean?: { side, N } }
 *   { act: 'creature', kind: 'kraken', prey, from, dist?, depth?, size?, seed?, flag? }   raise a creature
 *       near a target (on its far side from `from`), after it; flag: set when it has surfaced
 *   { act: 'effect', kind: 'lightning', near, off: [dx, dz] }   a bolt from the clouds near a vessel or a subject
 *
 * A vessel by name: the director's own (I.ours(), I.pirates()), else a frigate of the running world by
 * its nation, its name or its film tag. The helpers (placeShip, sailOn, batter, dismast, refit, …) are the
 * ones the intro's director used (src/intro/introMovie.js re-exports them).
 */
import { makeHullBody } from '../ship/hullDynamics.js';
import { Pilot } from '../ship/frigatePilot.js';
import { cut, endBoarding } from '../ship/tactics.js';
import { damageOf, rigStruck, repair } from '../ship/shipDamage.js';
import { spawnKraken } from '../sim/kraken.js';
import { elevate } from '../ship/guns.js';
import { layFor, sideOf } from '../ship/battle.js';
import { registerFilmActions } from './filmScript.js';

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
    F.ship.trim(1);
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
/** Her masts over the side (src/ship/shipDamage.js rigStruck: three strikes each; drawn as stumps, render/frigate.js setMastLost). */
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

/** { act: 'vessel', … }: a vessel ordered, put somewhere, set sailing (see the head of this file). */
export function vesselAction(I, a) {
  const F = vesselOf(I, a.vessel);
  if (!F) return;
  if (a.place) {
    const p = a.place;
    if (p.aboard) {
      const G = vesselOf(I, p.aboard);
      if (G) {
        const q = G.ship.toWorld(p.at ?? [0, 0, 0]);
        const heading = p.heading === 'same' || p.heading == null ? G.ship.body.yaw : headingOfCourse(p.heading);
        placeShip(F, q[0], q[2], heading, p.speed === 'same' ? speedOf(G) : p.speed ?? 0);
      }
    } else if (p.at) placeShip(F, p.at[0], p.at[1], headingOfCourse(p.course ?? 0), p.speed ?? 0);
  }
  if (a.sail) sailOn(F, a.sail, { set: a.set !== false });
  if (a.crew) a.concurrent ? F.crew?.order(a.crew, null, { concurrent: a.concurrent }) : F.crew?.order(a.crew);
  if (!a.order) return;
  const target = Array.isArray(a.target) ? a.target.slice() : vesselOf(I, a.target);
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

/** { act: 'creature', kind: 'kraken', … }: a creature raised near its prey, after it. */
export function creatureAction(I, a) {
  if ((a.kind ?? 'kraken') !== 'kraken') return console.warn('film script: no creature', a.kind);
  const prey = vesselOf(I, a.prey), from = vesselOf(I, a.from) ?? prey;
  if (!prey) return;
  const o = {};
  for (const k of ['dist', 'depth', 'size', 'seed']) if (a[k] != null) o[k] = a[k];
  const K = raiseKraken(I, prey, from, { ...o, world: simOf(I, prey).world });
  if (a.flag) K.on('surfaced', () => ((I.flags ??= {})[a.flag] = true));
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
    case 'sunk': return !!F.damage?.sunk;
    case 'boarded': return !!F.lashedTo;
    default: return false;
  }
}

// (the film script's own from here: any film, a place's 🎬 Movie or a film of places, can name them)
registerFilmActions({ vessel: vesselAction, damage: damageAction, creature: creatureAction, lightning: lightningAction, vesselOf }, { vessel: vesselIs });
