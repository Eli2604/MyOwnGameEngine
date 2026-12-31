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
 */
import { flowHost, setFlowHost } from '../sim/flowHost.js';
import './groupFlowPresets.js';
import { sideOf, hostile, PLAYER_SIDE } from './sides.js';

/** What the group's graph has its squad do (the squad AI's own orders); true when given. */
export function driveSquad(sq, D, g = null) {
  if (!sq) return false;
  if (g) sq.flowGroup = g;
  const was = sq.flowSet ?? null;
  const release = () => {
    if (was?.goal) sq.goal = null;
    if (was?.hold) sq.holdOff = false;
    sq.flowSet = null;
  };
  release();
  if (!D || D.kind === 'behave' || D.kind === 'follow') return true;
  if (D.kind === 'move' && D.to) {
    sq.goal = D.to.slice();
    sq.holdOff = false;
    sq.assigned = false;
    if (sq.phase === 'hold') sq.phase = 'bound';
    sq.flowSet = { goal: true };
    return true;
  }
  if (D.kind === 'hold') {
    sq.holdOff = true;
    sq.flowSet = { hold: true };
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
