import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../vendor/drones/src/core/sim.js';
import { SCENARIOS } from './scenes.js';

test('the camp flies the drones repo swarm: GNSS until jammed, links to the camp, jamming found', () => {
  assert.equal(SCENARIOS.droneCamp.page, 'camp.html');
  // (the camp page's drones as its scene file sets them: FEAT-205, scene.camp.drones, read by editor/camp/stage.js)
  const sim = new Simulation(JSON.parse(JSON.stringify(SCENARIOS.droneCamp.camp.drones)));
  sim.run(120);
  assert.equal(sim.drones.length, 6);
  assert.ok(sim.stats.gnssFixes > 0, 'GNSS fixes outside the jammers');
  assert.ok(sim.leader, 'a leader');
  assert.ok(sim.events.some((e) => e.type === 'ew'), 'electronic warfare events (jamming noticed, links lost)');
});
