/**
 * The graphs that drive the sim's machines (WP-GROUPFLOW3, FEAT-449): a hook the sim reads without importing the
 * graphs' interpreter (sim/ imports only from files/ and itself). ai/groupFlowPresets.js sets it when it loads (the
 * city loads it: world/life/riot.js, life.js; a scene's models load it too: library/models/agentGroup.json, WP-GROUPFLOW5); with none set, a machine whose rules file says driver 'graph' runs its
 * code's own.
 *
 *   setFlowHost(H)   H: { run(machine, seed, now) → a graph's run (the preset's, or a group's copy set to drive it),
 *                         gate(F, now, type, to, ctx?) → bool (a choice put to the graph: ai/groupFlow.js flowGate),
 *                         tell(F, now, type, ctx?) (an outcome told to it: flowTell),
 *                         choose(F, now, type, order, ctx?) → bool (WP-GROUPFLOW6: a choice within a stage, an order of
 *                         its rules: flowChoose),
 *                         run(machine, seed, now, own) own: a group's graph of its own for this one (an ape group's troop),
 *                         WP-GROUPFLOW5, the scenes' groups (sim/groupFlows.js): newRun(flow, seed) → a run, step(F, dt, ctx)
 *                         → its effects (ai/groupFlow.js stepFlow), sceneFlows({ machine: flow }) (the scene's copies
 *                         driving the city), squad(sq, D, g) (ai/groupFlowPlay.js: the squad AI's orders), sideOf(x),
 *                         hostile(a, b), playerSide (ai/sides.js) }
 *   flowHost() → H | null
 *   flowDriver(w, machine, rules) → 'graph' | 'code'   the world's own (w.flowDrivers[machine]: a test, a scene) or the
 *                                   rules file's `driver`; 'code' while no host is set
 */
let HOST = null;

export function setFlowHost(H) {
  HOST = H ?? null;
}
export const flowHost = () => HOST;
export function flowDriver(w, machine, rules) {
  const d = w?.flowDrivers?.[machine] ?? rules?.driver ?? 'code';
  return d === 'graph' && HOST ? 'graph' : 'code';
}
