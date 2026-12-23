/**
 * The frigate as a machine her men operate (PLAN3 GO, FEAT-192: ai/machineOps.js): her controls by
 * name (each gun's drill, the port lids and the run in and out, the braces, the anchor let go, the
 * capstan's weigh) and her pivots by name (each gun's lid, its run, its elevation; the capstan's
 * pawls, its bars shipped, its turn; each yard's brace). The crew's clips' acts are bound to them
 * (src/ai/crews/crewClips.js GUN_DRILL_ACTS, CAPSTAN_ACTS): a sponge's act sponges, a maul's strike
 * knocks the pawls out.
 *
 *   shipMachine(ship)   made once, kept on her (not saved: ship._machine)
 */
const GUN_CONTROLS = ['openPort', 'closePort', 'runIn', 'runOut', 'sponge', 'loadCartridge', 'loadWad', 'loadShot', 'ram', 'prime', 'elevate', 'fire'];

export function shipMachine(ship) {
  if (ship._machine) return ship._machine;
  const controls = {};
  for (const k of GUN_CONTROLS) controls[k] = (...a) => ship[k](...a);
  controls.brace = (yard, angle, rate) => ship.brace(yard, angle, rate);
  controls.letGo = (anchor, o) => ship.letGo(anchor, o ?? {});
  controls.weigh = (anchor, rate, torque) => ship.weigh(anchor, rate, torque);
  const pivots = {
    'capstan.pawls': { get: () => ship.capstan.pawls, set: (v) => (ship.capstan.pawls = !!v) },
    'capstan.bars': { get: () => ship.capstan.bars, set: (v) => (ship.capstan.bars = !!v) },
    'capstan.angle': { get: () => ship.capstan.angle, set: () => {} },
  };
  for (const [id, g] of Object.entries(ship.guns)) {
    pivots[`${id}.lid`] = { get: () => g.lid, set: () => {}, min: 0, max: 1 };
    pivots[`${id}.run`] = { get: () => g.x, set: () => {} };
    pivots[`${id}.elevation`] = { get: () => g.elevation, set: (v) => ship.elevate(id, v) };
  }
  for (const [id, Y] of Object.entries(ship.yards)) pivots[`${id}.brace`] = { get: () => Y.brace, set: (v) => ship.brace(id, v, 0.09) };
  const M = { controls, pivots, log: [] };
  // (the log kept short: the last of what was done to her)
  const push = M.log.push.bind(M.log);
  M.log.push = (e) => (M.log.length > 200 && M.log.splice(0, 100), push(e));
  Object.defineProperty(ship, '_machine', { value: M, enumerable: false, configurable: true });
  return M;
}
