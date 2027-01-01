/**
 * The scenes' groups in Play (WP-GROUPFLOW5, FEAT-449 stage 5): what a group's graph has its squad do, given to the squad
 * AI (ai/squad.js) by its own orders, never in its place. sim/groupFlows.js steps the graphs and calls this through
 * sim/flowHost.js (sim/ imports nothing of ai/); this module adds it to the host ai/groupFlowPresets.js set, with the
 * sides (ai/sides.js) the host reads to tell a threat from a friend. Loaded with the scene's models (library/models/agentGroup.json).
 *
 *   driveSquad(sq, D, g)   D (the world's terms, sim/groupFlows.js directiveAt): move { to } → the team sent there (its
 *                          goal: in formation, then bounding, as to a flank); hold → held where it is (holdOff); attack
 *                          { at } → at it (the command's engage order: its threat); flee { rally } → its retreat ordered
 *                          (as ai/retreat.js orderRetreat); behave / follow → what the graph set let go (the squad AI's own).
 *                          g: the group (its gate on the squad's retreat: ai/retreat.js retreatWanted reads sq.flowGroup).
 *                          breach { door, at } (WP-GROUPGRAPH3) → the group's men of the squad moved as one into the room
 *                          (ai/tactics.js moveGroup), so the squad's own room breach (stack, flash-bang, in) is done on
 *                          the way; the room: a room key as its door, else the one at `at`, else the nearest not
 *                          the one they are in (breachRoomOf). There: sq.flowBreach.arrived (sim/groupFlows.js tells
 *                          groupArrived). No room on the squad's grid: to `at` as a move, else its own AI.
 */
import { flowHost, setFlowHost } from '../sim/flowHost.js';
import './groupFlowPresets.js';
import { sideOf, hostile, PLAYER_SIDE } from './sides.js';
import { moveGroup, endGroup, roomAt, rooms } from './tactics.js';

const hd = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** The room a breach act names on the squad's grid (WP-GROUPGRAPH3): a room key, the one at `at`, else the nearest one not c's. */
export function breachRoomOf(sq, D, c) {
  const R = rooms(sq);
  if (!R.length) return null;
  const byKey = D.door && D.door !== 'nearest' ? R.find((r) => r.key === D.door) : null;
  if (byKey) return byKey;
  if (D.at) return roomAt(sq, D.at) ?? R.slice().sort((a, b) => hd(a.c, D.at) - hd(b.c, D.at))[0];
  const here = roomAt(sq, c);
  return R.filter((r) => r !== here).sort((a, b) => hd(a.c, c) - hd(b.c, c))[0] ?? null;
}

/** The breach act in Play (WP-GROUPGRAPH3): the group's men of this squad as one into the room, breaching its door on the way. */
function breachRoom(sq, D, g) {
  const men = (g?.men ?? sq.members()).filter((m) => !m.dead && !(m.health <= 0) && m.squad && m.squad !== 'UAV' && !m.guard && (m.unit ?? 'Alpha') === sq.unit);
  if (!men.length) return false;
  const c = [0, 0, 0];
  for (const m of men) for (let k = 0; k < 3; k++) c[k] += m.p[k] / men.length;
  // (its grid, its rooms: built now if no contact has built them yet, as its route does)
  if (!sq.blocked) sq.rebuildNav?.();
  const R = sq.roomOf ? breachRoomOf(sq, D, c) : null;
  if (!R) {
    if (!D.at) return true;
    sq.goal = D.at.slice();
    sq.holdOff = false;
    sq.assigned = false;
    if (sq.phase === 'hold') sq.phase = 'bound';
    sq.flowSet = { by: g?.name ?? null, goal: true };
    return true;
  }
  // (the room breached anew, even one they went through before; the squad held from its bounds and its fighting strategy
  // meanwhile, as while it clears a building (ai/strategy.js waits on sq.clearing); a contact seen ends it, ai/squad.js)
  sq.cleared?.delete(R.key);
  sq.holdOff = true;
  const B = { group: g?.name ?? null, room: R.key, at: R.c.slice(), arrived: false };
  sq.clearing = { flowBreach: B, stage: 'travel', wait: null };
  const G = moveGroup(sq, men, R.c, { route: sq.route(c, R.c), quiet: 'noSplit', then: () => sq.flowBreach === B && (B.arrived = true) });
  if (G) G.flowBreach = B;
  sq.flowBreach = B;
  sq.flowSet = { by: g?.name ?? null, hold: true, breach: true };
  return true;
}

/** What the group's graph has its squad do (the squad AI's own orders); true when given. */
export function driveSquad(sq, D, g = null) {
  if (!sq) return false;
  const was = sq.flowSet ?? null;
  // (WP-GROUPGRAPH3: two groups in one squad, as the rescue team and its casualty: one's own behaviour leaves the other's order standing)
  if (was?.by && g && was.by !== g.name && (!D || D.kind === 'behave' || D.kind === 'follow')) return true;
  if (g) sq.flowGroup = g;
  const release = () => {
    if (was?.goal) sq.goal = null;
    if (was?.hold) sq.holdOff = false;
    if (was?.breach) {
      // (a breach of ours under way: called off, the stack let go)
      if (sq.breach?.g?.flowBreach) {
        for (const m of sq.breach.men) m.stackAt = null;
        sq.breach = null;
      }
      for (const G of [...(sq.groups ?? [])]) if (G.flowBreach) endGroup(sq, G);
      if (sq.clearing?.flowBreach) sq.clearing = null;
      sq.flowBreach = null;
    }
    sq.flowSet = null;
  };
  release();
  if (!D || D.kind === 'behave' || D.kind === 'follow') return true;
  if (D.kind === 'move' && D.to) {
    sq.goal = D.to.slice();
    sq.holdOff = false;
    sq.assigned = false;
    if (sq.phase === 'hold') sq.phase = 'bound';
    sq.flowSet = { by: g?.name ?? null, goal: true };
    return true;
  }
  if (D.kind === 'breach') return breachRoom(sq, D, g);
  if (D.kind === 'hold') {
    sq.holdOff = true;
    sq.flowSet = { by: g?.name ?? null, hold: true };
    return true;
  }
  if (D.kind === 'attack' && D.at) {
    sq.applyOrder?.({ kind: 'engage', to: D.at.slice() });
    return true;
  }
  if (D.kind === 'flee') {
    // (ai/retreat.js orderRetreat's order, written here: this module loads with the scene's models, the squad AI's own later)
    sq.retreatOrder = { order: true, ...(D.rally ? { rally: D.rally.slice() } : {}), why: 'its group’s graph' };
    if (sq.strategy) sq.strategy.dirty = true;
    sq.stratT = 0;
    return true;
  }
  return false;
}

// (added to the host ai/groupFlowPresets.js set as it loaded)
setFlowHost({ ...(flowHost() ?? {}), squad: driveSquad, sideOf, hostile, playerSide: PLAYER_SIDE });
