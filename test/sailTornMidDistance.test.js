import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Frigate } from '../src/vehicles/ship/frigateSim.js';
import { SAIL } from '../src/vehicles/ship/sails.js';
import { CLOTH_TIERS } from '../src/sim/lines.js';

// FEAT-247 (4): a torn sail's cloth meets her masts, yards and hull at mid distance too (SAIL.tornSim, the rig file's)
test('at mid distance a torn sail is simulated with her rig and hull as colliders; the whole ones sway; far off none', () => {
  const s = new Frigate({ sails: 'set' });
  s.hold = { x: 0, z: 0, yaw: 0, period: 6 };
  const mid = (CLOTH_TIERS.high.sailSim + Math.min(SAIL.tornSim, CLOTH_TIERS.high.sailSway)) / 2;
  assert.ok(SAIL.tornSim > CLOTH_TIERS.high.sailSim, `tornSim ${SAIL.tornSim} m past the tier's sailSim`);
  const env = (d) => ({ wind: { speed: 14, dir: (Math.atan2(1, 0) * 180) / Math.PI }, eye: [s.body.X + d, 10, s.body.Z] });
  for (let k = 0; k < 30; k++) s.step(1 / 30, env(mid));
  assert.equal(s.clothLod, 'sway');
  assert.equal(s._sailCaps, undefined, 'no colliders while nothing is torn');
  const q = s.sails.mainTopsail;
  q.torn = 0.5;
  for (let k = 0; k < 30; k++) s.step(1 / 30, env(mid));
  assert.equal(q.lod, 'sim', 'the torn sail simulated');
  assert.ok(s._sailCaps?.length > 3, 'her masts and yards its colliders');
  assert.equal(s.sails.foreTopsail.lod, 'sway', 'a whole sail sways');
  for (let k = 0; k < 4; k++) s.step(1 / 30, env(CLOTH_TIERS.high.sailSway + 50));
  assert.equal(q.lod, 'still', 'far off: none');
});
