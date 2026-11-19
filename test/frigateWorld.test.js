import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, cloneScene, zoneScene } from '../src/scenarios.js';
import { createSimulation } from '../src/sim/createSimulation.js';

test('her place in the Fantasy world: the frigate prop gets her ship, held to her voxels, rocking on the bay; her anchor falls to the voxel sea bed', () => {
  const sim = createSimulation(zoneScene(cloneScene(SCENARIOS.fantasy), 'frigate'));
  const w = sim.world;
  for (let k = 0; k < 10; k++) sim.step(sim.dt);
  assert.equal(w.frigates?.length, 1, 'one ship');
  const F = w.frigates[0];
  const s = F.ship;
  assert.equal(F.level, w.sea.level);
  assert.ok(s.hold, 'held where her voxels are');
  assert.equal(s.sails.mainCourse.set, 0, 'at anchor, her sails furled (the model’s sails parameter)');
  const p0 = F.pr.p;
  for (let k = 0; k < 150; k++) sim.step(sim.dt);
  const p = s.state.position;
  assert.ok(Math.hypot(p[0] - p0[0], p[2] - p0[2]) < 0.5, `still over her voxels (${Math.hypot(p[0] - p0[0], p[2] - p0[2]).toFixed(2)} m off)`);
  assert.ok(Math.abs(p[1] - w.sea.level) < 1, 'afloat at the sea’s level');
  assert.ok(s.cost.total < 15, `${s.cost.total.toFixed(2)} ms a step`);
  // the anchor: down to the voxel bottom
  assert.ok(s.letGo('bower.starboard').ok);
  for (let k = 0; k < 40; k++) sim.step(sim.dt);
  const a = s.anchors['bower.starboard'];
  assert.equal(a.state, 'bottom');
  const floor = F.floor(a.p[0], a.p[2]);
  assert.ok(floor < w.sea.level - 4 && Math.abs(a.p[1] - floor - 0.15) < 1e-6, `on the sea bed ${(w.sea.level - floor).toFixed(1)} m down`);
  assert.ok(s.fx.some((e) => e.kind === 'sediment'));
  // a gun fired: heard, its splash out in the bay
  const G = 'gun.port.5';
  s.readyGun(G);
  assert.ok(s.fire(G, { lit: true, by: 'gunner', at: s.vent(G) }).ok);
  for (let k = 0; k < 20; k++) sim.step(sim.dt);
  assert.ok(w.events.some((e) => e.type === 'cannon'), 'the gun heard');
  assert.ok(s.fx.some((e) => e.kind === 'splash' || e.kind === 'ricochet' || e.kind === 'strike'), 'the ball landed');
});
