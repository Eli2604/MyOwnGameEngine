/**
 * Steps the simulation runs for what a scene's own modules bring (ENG-134): the engine
 * (sim/simulation.js) knows no ship, no shipyard; their modules register their world steps here when
 * they are loaded (src/vehicles/ship/register.js, through the model that puts them in a scene:
 * library/models/frigate.json), and the simulation runs each slot's steps where it stood.
 *
 *   onWorldStep(slot, name, fn)   fn(sim, dt) run in the slot (once a name: registered again, replaced)
 *   runWorldSteps(slot, sim, dt)  the slot's steps, in the order they were registered
 */
const SLOTS = new Map();

export function onWorldStep(slot, name, fn) {
  let L = SLOTS.get(slot);
  if (!L) SLOTS.set(slot, (L = []));
  const i = L.findIndex((e) => e.name === name);
  if (i >= 0) L[i].fn = fn;
  else L.push({ name, fn });
}

export function runWorldSteps(slot, sim, dt) {
  const L = SLOTS.get(slot);
  if (!L) return;
  for (const e of L) e.fn(sim, dt);
}
