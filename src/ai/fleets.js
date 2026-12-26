/**
 * Groups of groups and fleets (FEAT-193): a group's members may be groups (sub-groups) and vessels with their
 * crews (ai/groups.js: { group, count } and { vessel, crew }); this is their chain of command. Pure logic, no
 * three.js; the fleet of frigates at sea that runs it: ai/commanders/fleet.js. Its numbers:
 * src/files/rules/fleets.json.
 *
 *   commandTree(g, { groups, lib })   the tree: a node per group (level 'fleet' when it holds vessels or fleets,
 *                                     else 'group'), per vessel ('vessel': her officers' divisions under her,
 *                                     level 'division'); each node its men, its morale (cfg, state), its order
 *   bindCrew(vessel, men)             her crew's men shared out to her officers' divisions (by their roles)
 *   giveOrder(node, order, o)         an order down the chain: a fleet's to its sub-fleets and vessels (each
 *                                     vessel's the vessel order it becomes: rules orders.fleet), a vessel's to her
 *                                     captain and officers and theirs to their men (orderVessel); a broken node
 *                                     passes down breakOff whatever it is told (its standing order kept)
 *   orderVessel(v, vOrder, o)         a vessel's order (a VESSEL_STRATEGIES key, ai/strategy.js): her captain's
 *                                     order (v.pending.captain) and each officer's (division.order, its men's
 *                                     m.fleetOrder; v.pending.crew the crew orders to give)
 *   stepVesselMorale(v, ev, dt)       her morale a step on (ai/groupMorale.js stepMorale; ev.struck: broken)
 *   stepCommand(root, t)              morale rolled up (each parent's level its members' by their men; broken when
 *                                     under its breakAt or breakShare of them broken) and down (a parent newly
 *                                     broken: its vessels' levels less shock, breakOff passed down; rallied: its
 *                                     standing order again): → [{ node, what: 'broke' | 'rallied' }]
 *   vesselsOf(node), nodesOf(node)    its vessels in their line's order; every node
 *   weightedLevel(parts)              [{ level, weight, broken }] → { level, brokenShare, weight }
 *
 * The chain's log (the root's node.log): [{ t, level: 'fleet' | 'vessel' | 'officer' | 'men', from, to, order }].
 */
import RULES from '../files/rules/fleets.json' with { type: 'json' };
import { normalizeGroup, memberList, subUnits } from './groups.js';
import { normalizeMorale, newMorale, stepMorale } from './groupMorale.js';

export const FLEET_RULES = RULES;
/** The orders a fleet (or a squadron) is given. */
export const FLEET_ORDERS = Object.keys(RULES.orders.fleet);
/** Who gives a node's orders. */
const LEADER = { fleet: 'the commodore', group: 'its leader', vessel: 'her captain' };

/** A parent's level from its members': the weighted mean of their levels, the share (by weight) of them broken. */
export function weightedLevel(parts) {
  if (parts.length === 0) return { level: 1, brokenShare: 0, weight: 0 };
  let totalWeight = 0;
  let totalWeightBroken = 0;
  let totalLevel = 0;
  for (const part of parts) {
    totalWeight += part.weight;
    totalWeightBroken += part.weight * (part.broken ? 1 : 0);
    totalLevel += part.level * part.weight;
  }
  const level = totalWeight === 0 ? parts.reduce((acc, part) => acc + part.level, 0) / parts.length : totalLevel / totalWeight;
  const brokenShare = totalWeight === 0 ? parts.filter((part) => part.broken).length / parts.length : totalWeightBroken / totalWeight;
  return { level, brokenShare, weight: totalWeight };
}

function divisionsOf(vessel) {
  return Object.entries(RULES.orders.officers).map(([officer, O]) => ({ id: `${vessel.id}.${officer}`, name: O.label, level: 'division', officer, roles: O.roles.slice(), men: [], order: null, children: [], parent: vessel }));
}

function vesselNode(u, G, k, lib) {
  const crew = u.crew ? normalizeGroup(u.crew) : null;
  const node = {
    id: `${G.id}.v${k}`,
    name: u.name ?? `${G.name} ${k + 1}`,
    level: 'vessel',
    vessel: u.vessel,
    faction: u.faction ?? G.faction ?? null,
    crew,
    seed: u.seed ?? null,
    men: crew ? memberList(crew, lib).filter((m) => m.as === 'man').length : 0,
    order: null,
    standing: null,
    cfg: normalizeMorale(RULES.morale.vessel),
    children: [],
  };
  node.morale = newMorale(node.cfg);
  node.children = divisionsOf(node);
  return node;
}

/** The chain of command of a group (see the top). groups: a library of groups (a member given by id or name); lib: the agents'. */
export function commandTree(g, { groups = [], lib = [], name = null } = {}, depth = 0) {
  const G = normalizeGroup(g);
  const node = { id: G.id, name: name ?? G.name, level: 'group', def: G, faction: G.faction ?? null, side: G.side, own: memberList(G, lib).filter((m) => m.as === 'man' || m.as === 'dog').length, children: [], order: null, standing: null, log: depth === 0 ? [] : null };
  let k = 0;
  for (const u of subUnits(G, groups)) {
    if (node.children.length >= RULES.depth.members) break;
    let c = null;
    if (u.as === 'vessel') c = vesselNode(u, G, k++, lib);
    else if (depth + 1 < RULES.depth.max) c = commandTree(u.group, { groups, lib, name: u.label ?? null }, depth + 1);
    if (!c) continue;
    c.parent = node;
    node.children.push(c);
  }
  if (G.kind === 'fleet' || node.children.some((c) => c.level === 'vessel' || c.level === 'fleet')) node.level = 'fleet';
  // (a fleet's morale the rules' for a group of vessels; a squad's its own, ai/groupMorale.js)
  node.cfg = normalizeMorale(node.level === 'fleet' ? RULES.morale.group : G.behaviour.morale);
  node.morale = newMorale(node.cfg);
  // (its own men: their morale, stepped by whoever runs them: ownMorale; steady until then)
  if (node.own) node.ownMorale = newMorale(node.cfg);
  node.men = node.own + node.children.reduce((s, c) => s + (c.men || 0), 0);
  return node;
}

/** Every node under it (itself first, depth first). */
export function nodesOf(node, out = []) {
  out.push(node);
  for (const c of node.children ?? []) nodesOf(c, out);
  return out;
}
/** Its vessels, in their line's order. */
export const vesselsOf = (node) => nodesOf(node).filter((n) => n.level === 'vessel');
const rootOf = (n) => {
  while (n.parent) n = n.parent;
  return n;
};
const leaderOf = (n) => (n ? `${LEADER[n.level] ?? 'its leader'} (${n.name})` : 'orders');

/** Her crew's men shared out to her officers: each man to an officer whose roles take his, by turns among those that do (else the last). */
export function bindCrew(vessel, men = []) {
  const D = vessel.children.filter((c) => c.level === 'division');
  for (const d of D) d.men = [];
  men.forEach((m, i) => {
    const can = D.filter((d) => d.roles.includes(m.role));
    const d = can.length ? can[(m.k ?? i) % can.length] : D[D.length - 1];
    d?.men.push(m);
  });
  vessel.men = men.length || vessel.men;
  return vessel;
}

/**
 * A vessel's order (a strategy: lineAhead, weatherGauge, rake, board, breakOff): her captain's and her officers'
 * and their men's, logged; v.pending: what the ship's runner has to do ({ captain, crew: [{ officer, order }] }).
 * The same order again: nothing (null).
 */
export function orderVessel(v, vOrder, { t = 0, by = v.parent } = {}) {
  if (v.order === vOrder) return null;
  const T = RULES.orders.vessel[vOrder] ?? RULES.orders.vessel.lineAhead;
  const log = rootOf(v).log ?? (v.log ??= []);
  v.order = vOrder;
  log.push({ t, level: 'vessel', from: leaderOf(by), to: `${LEADER.vessel} (${v.name})`, order: vOrder, captain: T.captain });
  const crew = [];
  for (const d of v.children.filter((c) => c.level === 'division')) {
    d.order = T.officers[d.officer] ?? 'hold';
    log.push({ t, level: 'officer', from: `${LEADER.vessel} (${v.name})`, to: d.name, order: d.order });
    for (const m of d.men) m.fleetOrder = d.order;
    log.push({ t, level: 'men', from: d.name, to: `${d.men.length} men`, order: d.order, n: d.men.length });
    if (d.order !== 'hold') crew.push({ officer: d.officer, order: d.order });
  }
  v.pending = { captain: T.captain, crew };
  return v.pending;
}

/**
 * An order down the chain (see the top). o.breaking: passed down by a parent that broke (the node's standing order
 * kept for when it rallies). → the vessels whose order changed.
 */
export function giveOrder(node, order, { t = 0, by = node.parent ?? null, breaking = false } = {}) {
  const changed = [];
  if (!breaking) node.standing = order;
  const broken = node.morale?.state === 'fleeing' || breaking;
  if (node.level === 'vessel') {
    node.ordered = broken ? 'breakOff' : order;
    if (orderVessel(node, RULES.orders.fleet[node.ordered] ?? node.ordered, { t, by })) changed.push(node);
    return changed;
  }
  const eff = broken ? 'breakOff' : order;
  node.order = eff;
  const log = rootOf(node).log;
  for (const c of node.children) {
    log?.push({ t, level: 'fleet', from: leaderOf(node), to: leaderOf(c), order: eff });
    changed.push(...giveOrder(c, eff, { t, by: node, breaking: broken }));
  }
  return changed;
}

/** Her morale a step on: ev as ai/groupMorale.js stepMorale's; ev.struck (struck, sunk, taken): broken outright. */
export function stepVesselMorale(v, ev = {}, dt = 0) {
  if (ev.struck) {
    v.morale.level = 0;
    v.morale.state = 'fleeing';
    v.morale.why = 'struck';
    v.struck = true;
    return v.morale;
  }
  return stepMorale(v.morale, v.cfg, { size: v.men || 50, ...ev }, dt);
}

/** A parent's morale from its members' (and its own men's), post-order; its breaks and rallies into ev. */
function rollUp(node, ev) {
  if (node.level === 'vessel' || node.level === 'division' || !node.children.length) return;
  for (const c of node.children) rollUp(c, ev);
  const parts = node.children.filter((c) => c.morale).map((c) => ({ level: c.morale.level, weight: c.men || 1, broken: c.morale.state === 'fleeing' }));
  if (node.ownMorale) parts.push({ level: node.ownMorale.level, weight: node.own, broken: node.ownMorale.state === 'fleeing' });
  const W = weightedLevel(parts);
  const S = node.morale, cfg = node.cfg;
  S.level = W.level;
  node.brokenShare = W.brokenShare;
  const breaks = W.brokenShare >= RULES.morale.breakShare || W.level < cfg.breakAt;
  if (S.state !== 'fleeing' && breaks) {
    S.state = 'fleeing';
    S.why = W.brokenShare >= RULES.morale.breakShare ? 'its members broken' : 'its morale';
    ev.push({ node, what: 'broke' });
  } else if (S.state === 'fleeing' && !breaks && W.level >= cfg.rallyAt) {
    S.state = 'steady';
    S.why = 'rallied';
    ev.push({ node, what: 'rallied' });
  } else if (S.state !== 'fleeing') S.state = W.level < cfg.rallyAt ? 'shaken' : 'steady';
}

/** The chain's morale this look (see the top): → its breaks and rallies, the highest first. */
export function stepCommand(root, t = 0) {
  const ev = [];
  rollUp(root, ev);
  // (the highest first: a fleet that broke takes its squadrons with it)
  ev.sort((a, b) => depthOf(a.node) - depthOf(b.node));
  for (const e of ev) {
    const n = e.node;
    rootOf(n).log?.push({ t, level: 'morale', from: n.name, to: n.name, order: e.what === 'broke' ? `broken (${n.morale.why})` : 'rallied' });
    if (e.what === 'broke') {
      // (down: its vessels shaken by it, and all of them ordered off)
      for (const v of vesselsOf(n)) {
        if (v.struck) continue;
        v.morale.level = Math.max(0, v.morale.level - RULES.morale.shock);
        if (v.morale.level < v.cfg.breakAt && v.morale.state !== 'fleeing') (v.morale.state = 'fleeing'), (v.morale.why = `${n.name} broken`);
      }
      giveOrder(n, 'breakOff', { t, breaking: true, by: n });
    } else if (n.standing) giveOrder(n, n.standing, { t, by: n.parent ?? n });
  }
  return ev;
}
const depthOf = (n) => {
  let d = 0;
  while (n.parent) (n = n.parent), d++;
  return d;
};
