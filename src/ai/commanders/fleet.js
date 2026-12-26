/**
 * A fleet of frigates at sea (FEAT-193): its chain of command (ai/fleets.js) bound to her ships
 * (src/vehicles/ship/frigateWorld.js), run every rules' every.think s (src/files/rules/fleets.json); stepWorldFleets
 * is the ships' world step after the frigates' (src/vehicles/ship/register.js).
 *
 *   bindFleet(sim, def, ships, o)   the fleet's group (a fleet of ai/groups.js: its vessels, its squadrons) and
 *                                   her ships in its vessels' order: → the fleet { root, vessels, t } (also in
 *                                   world.fleets; each ship's F.fleet, F.fleetNode); o: { groups, lib, order }
 *   bindSceneFleets(sim)            the scene's: frigates whose params carry fleet (its id), fleetSlot (her place)
 *                                   and on the first fleetDef (ai/groups.js groupVehicles places them so)
 *   fleetOrder(sim, fleet, order, o) a fleet's order (lineAhead, lineAbreast, close, engage, board, breakOff) down
 *                                   its chain: each vessel's, her captain's, her officers', their men's;
 *                                   o.enemy: the enemy fleet (else any ship of a hostile flag)
 *   stepFleet(sim, fleet, dt)       each look: each vessel's morale from what happens to her (her crew down
 *                                   since the last look, round shot striking her, outnumbered within reach;
 *                                   struck, sunk or taken: broken), rolled up and down the chain; each vessel's
 *                                   strategy under her order (ai/strategy.js chooseVesselStrategy) carried out by
 *                                   her captain (ai/commanders/battle.js captainOrder: engage, board, flee) and her
 *                                   crew (src/ai/crews/crew.js orders); in line ahead her sailing master steers
 *                                   for her station astern of the ship ahead (ai/tactics.js lineStations)
 */
import { commandTree, vesselsOf, bindCrew, giveOrder, orderVessel, stepVesselMorale, stepCommand, FLEET_RULES as R } from '../fleets.js';
import { chooseVesselStrategy, vesselAssess } from '../strategy.js';
import { lineStations } from '../tactics.js';
import { captainOrder } from './battle.js';
import { ableMen } from './naval.js';
import { friends } from '../nations.js';
import { damageOf } from '../../vehicles/ship/damage.js';
import { headToWind } from './sailingMaster.js';

const posOf = (F) => F.ship.toWorld([0, 0, 0]);
const hd = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
/** Out of the fight for good: struck, sunk, wrecked, taken. */
const outOf = (F) => !!(F.struck || F.damage?.sunk || F.wreck || F.abandoned || F.battle?.state === 'struck');
/** Her men down (dead, or hurt for good). */
const downOf = (F) => (F.crew?.men ?? []).filter((m) => m.dead || m.hurt?.lasting).length;
/** Crew orders the fleet's officers may give (src/ai/crews/crew.js Crew.order). */
const CREW_ORDERS = new Set(['setAll', 'furlAll', 'beatToQuarters', 'secure', 'trim']);

/** The fleet's group and her ships (in its vessels' order): see the top. */
export function bindFleet(sim, def, ships, { groups = [], lib = [], order = null } = {}) {
  const root = commandTree(def, { groups, lib });
  const vessels = vesselsOf(root);
  const fleet = { root, vessels, t: 0, think: 0, enemy: null, ships: [] };
  vessels.forEach((v, k) => {
    const F = ships[k];
    if (!F) return;
    v.F = F;
    F.fleet = fleet;
    F.fleetNode = v;
    bindCrew(v, F.crew?.men ?? []);
    v.down = downOf(F);
    v.hits = damageOf(F).hits;
    fleet.ships.push(F);
  });
  (sim.world.fleets ??= []).push(fleet);
  if (order) fleetOrder(sim, fleet, order);
  return fleet;
}

/** The scene's fleets: frigates tagged with a fleet's id (params.fleet), their places (fleetSlot), its group (fleetDef on one). */
export function bindSceneFleets(sim) {
  const w = sim.world;
  const by = new Map();
  for (const F of w.frigates ?? []) {
    const p = F.pr?.params;
    if (!p?.fleet || F.fleet) continue;
    if (!by.has(p.fleet)) by.set(p.fleet, []);
    by.get(p.fleet).push(F);
  }
  const out = [];
  for (const list of by.values()) {
    list.sort((a, b) => (a.pr.params.fleetSlot ?? 0) - (b.pr.params.fleetSlot ?? 0));
    const def = list.find((F) => F.pr.params.fleetDef)?.pr.params.fleetDef;
    if (def) out.push(bindFleet(sim, def, list, { order: def.behaviour?.fleetOrder ?? 'lineAhead' }));
  }
  return out;
}

/** A fleet's order down its chain (see the top). */
export function fleetOrder(sim, fleet, order, { enemy } = {}) {
  if (enemy !== undefined) fleet.enemy = enemy;
  giveOrder(fleet.root, order, { t: sim.world.time ?? fleet.t });
  look(sim, fleet, 0);
  return fleet;
}

/** The ships she may fight: the enemy fleet's afloat, else any ship of a hostile flag. */
function enemiesOf(sim, fleet, F) {
  const pool = fleet.enemy ? fleet.enemy.ships : sim.world.frigates ?? [];
  return pool.filter((G) => G !== F && !outOf(G) && !friends(F, G));
}
/** Her enemy: the ship at her own place in the enemy's line if there is one afloat, else the nearest. */
function enemyFor(sim, fleet, v) {
  const F = v.F;
  const E = enemiesOf(sim, fleet, F);
  if (!E.length) return null;
  const k = fleet.vessels.indexOf(v);
  const mate = fleet.enemy?.vessels?.[k]?.F;
  if (mate && E.includes(mate)) return mate;
  const p = posOf(F);
  return E.slice().sort((a, b) => hd(posOf(a), p) - hd(posOf(b), p))[0];
}

/** What her captain weighs (ai/strategy.js vesselAssess). */
function assessOf(sim, v, G) {
  const F = v.F;
  const p = posOf(F);
  let upwind = 0, range = Infinity;
  if (G) {
    const e = posOf(G);
    range = hd(e, p);
    // (how far he lies up wind of her: along the way the wind comes from)
    const h = headToWind(sim.weather?.windDir ?? 0);
    upwind = (e[0] - p[0]) * Math.cos(h) - (e[2] - p[2]) * Math.sin(h);
  }
  return vesselAssess({ broken: v.morale.state === 'fleeing', struck: outOf(F), men: ableMen(F).length, enemyMen: G ? ableMen(G).length : 0, range, upwind });
}

/** Her captain set on her enemy G (a fight already on with another: turned on this one). */
function setOn(sim, F, G, kind) {
  if (F.battle && F.battle.enemy !== G && G) F.battle.enemy = G;
  return captainOrder(sim, F, kind, G);
}

/** Her strategy carried out (her order just changed): her captain's order, then her officers' crew orders. */
function carryOut(sim, fleet, v, G) {
  const F = v.F;
  const P = v.pending;
  if (!P) return;
  v.pending = null;
  if (P.captain === 'flee') {
    // (away from her enemy, or the enemy fleet's nearest; else nothing to run from: she keeps her station)
    const from = G ?? F.battle?.enemy ?? null;
    if (from && !F.fleeing) captainOrder(sim, F, 'flee', from);
  } else if (P.captain && G) setOn(sim, F, G, P.captain);
  for (const c of P.crew) {
    if (!CREW_ORDERS.has(c.order) || !F.crew) continue;
    // (her captain's order has given it already: the guns manned when she engages)
    if (c.order === 'beatToQuarters' && F.crew.quarters && !F.crew.quarters.done) continue;
    F.crew.order(c.order);
  }
}

/** Her station in the line: astern of the ship ahead (on his heading), her sailing master steering a little ahead of it. */
function keepStation(fleet, v) {
  const F = v.F;
  if (F.battle || F.fleeing || outOf(F)) return;
  const k = fleet.vessels.indexOf(v);
  const lead = fleet.vessels.slice(0, k).reverse().find((u) => u.F && !outOf(u.F));
  const P = F.voyage;
  if (!lead || !P) return;
  const L = lead.F;
  const yaw = L.ship.body.yaw;
  // (her heading's way: x cos yaw, z −sin yaw, as the ship's own)
  const ahead = [Math.cos(yaw), -Math.sin(yaw)];
  const [[, back]] = lineStations(2, R.line.spacing).slice(1);
  const at = posOf(L);
  const st = [at[0] + ahead[0] * back, at[2] + ahead[1] * back];
  v.station = st;
  const p = posOf(F);
  v.offStation = Math.hypot(p[0] - st[0], p[2] - st[1]);
  P.goTo([[st[0] + ahead[0] * R.line.lead, st[1] + ahead[1] * R.line.lead]]);
}

/** A look (every every.think s): morale, the chain's, each vessel's strategy, the stations. */
function look(sim, fleet, dt) {
  const t = sim.world.time ?? fleet.t;
  for (const v of fleet.vessels) {
    const F = v.F;
    if (!F) continue;
    if (outOf(F)) {
      if (!v.struck) stepVesselMorale(v, { struck: true });
      continue;
    }
    const down = downOf(F);
    const hits = damageOf(F).hits;
    const p = posOf(F);
    const near = (L) => L.filter((G) => hd(posOf(G), p) < R.morale.reach).length;
    const foes = near(enemiesOf(sim, fleet, F));
    const mates = near(fleet.ships.filter((G) => !outOf(G)));
    stepVesselMorale(v, { lost: Math.max(0, down - v.down), size: v.men || 50, blasts: Math.max(0, hits - v.hits), ratio: foes / Math.max(1, mates) }, dt);
    v.down = down;
    v.hits = hits;
  }
  stepCommand(fleet.root, t);
  for (const v of fleet.vessels) {
    if (!v.F) continue;
    // (her boarders away, or his on her decks: the fight is there, her order stands; her men at it are not her able men)
    if ((sim.world.boardings ?? []).some((b) => b.att === v.F || b.def === v.F)) continue;
    const G = enemyFor(sim, fleet, v);
    const ordered = R.orders.fleet[v.ordered] ?? v.ordered ?? 'lineAhead';
    const s = chooseVesselStrategy(ordered, assessOf(sim, v, G));
    if (s) orderVessel(v, s, { t, by: v.parent });
    if (v.pending) carryOut(sim, fleet, v, G);
    if (v.order === 'lineAhead') keepStation(fleet, v);
  }
}

/** The fleet a step on: a look every every.think s. */
export function stepFleet(sim, fleet, dt) {
  fleet.t += dt;
  fleet.think -= dt;
  if (fleet.think > 0) return;
  fleet.think = R.every.think;
  look(sim, fleet, R.every.think);
}

/** The world's fleets a step on (src/vehicles/ship/register.js: after the frigates' step): the scene's bound once (bindSceneFleets), each stepped. */
export function stepWorldFleets(sim, dt) {
  const w = sim.world;
  if (!(dt > 0) || !w.frigates?.length) return;
  if (!w._fleetScan) {
    w._fleetScan = true;
    bindSceneFleets(sim);
  }
  for (const Fl of w.fleets ?? []) stepFleet(sim, Fl, dt);
}
