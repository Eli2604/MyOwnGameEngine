import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { CATAPULT } from '../src/sim/catapult.js';
import { openScenario } from '../src/scenarios.js';

function field(params = {}, more = []) {
  return createSimulation({ world: { size: [30, 8, 80], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0, humidity: 0.4 }, objects: [{ type: 'catapult', params: { power: 9000, interval: 60, ...params }, x: 15, z: 8, y: 'auto' }, ...more] });
}
const run = (sim, s, each) => {
  for (let k = 0; k < s / sim.dt; k++) {
    sim.step(sim.dt);
    each?.();
  }
};

test('the crew: two haul the arm down, one loads a bolt, one lights it, the commander calls, one cuts the release', () => {
  const sim = field();
  const w = sim.world;
  const seen = {};
  let minTheta = 99, called = false, lit = false;
  run(sim, 40, () => {
    for (const e of w.enemies) (seen[e.catapultCrew.role] ??= new Set()).add(e.anim);
    minTheta = Math.min(minTheta, w.catapults[0].theta);
    if (w.catapults[0].lit) lit = true;
    if (w.events.some((v) => /Loose!/.test(v.name ?? ''))) called = true;
  });
  assert.ok(seen.winder.has('haulRope'), 'the windlass hauled');
  assert.ok(seen.loader.has('pickup') && seen.loader.has('placeCharge'), 'a bolt fetched and loaded');
  assert.ok(seen.torch.has('pickup') && seen.torch.has('placeCharge'), 'the torch lit and held to it');
  assert.ok(seen.commander.has('signalHalt') && called, 'the commander: "Loose!"');
  assert.ok(seen.release.has('stab'), 'the release cut');
  assert.ok(minTheta <= CATAPULT.cocked + 1, `the arm wound down (${minTheta.toFixed(0)}°)`);
  assert.ok(lit, 'the bolt lit');
  const S = w.catapults[0].lastShot;
  assert.ok(S && S.speed > 10, `loosed (${S?.speed.toFixed(1)} m/s)`);
  // released at its angle: the bolt flies up at about the release angle
  const elev = (Math.atan2(S.v[1], Math.hypot(S.v[0], S.v[2])) * 180) / Math.PI;
  assert.ok(Math.abs(elev - 52) < 4, `at ${elev.toFixed(0)}° (52° set)`);
  assert.equal(w.catapults[0].theta, CATAPULT.stop, 'the arm against its crossbar');
});

test('the swing is the springs’: more energy, a faster bolt (about as the square root)', () => {
  const v = [];
  for (const power of [5000, 20000]) {
    const sim = field({ power, crew: false });
    run(sim, 18);
    v.push(sim.world.catapults[0].lastShot.speed);
  }
  // (the arm's own weight takes a fixed share of the energy: a little more than the square root)
  assert.ok(v[1] > 1.6 * v[0] && v[1] < 3 * v[0], `${v.map((x) => x.toFixed(1))}`);
});

test('a burning bolt sets the wood it lodges in alight', () => {
  const sim = field({ power: 9000, crew: false }, [{ type: 'woodPile', params: { arrangement: 'stack', logs: 16, logLength: 1.4, logRadius: 0.1, stones: false, kindling: false }, x: 15, z: 36, y: 'auto' }, { type: 'fence', params: { length: 8, height: 2.4, style: 'boards', moisture: 0.08 }, x: 15, z: 37.2, y: 'auto' }]);
  run(sim, 30);
  const g = sim.world.projectiles.find((q) => q.bolt);
  assert.ok(g?.resting, 'it landed');
  assert.ok(sim.stats.hrr > 2000, `alight (${(sim.stats.hrr / 1000).toFixed(1)} kW) where it lodged (z ${g?.p[2].toFixed(1)})`);
});

test('the Fantasy world: the siege field, its catapult and crew, a sign from the village', () => {
  const sc = openScenario('catapult');
  assert.equal(sc.startZone, 'siege');
  const Z = sc.zones.siege;
  assert.ok(Z.objects.some((o) => o.type === 'catapult'));
  assert.ok(sc.zones.village.objects.some((o) => o.type === 'signpost' && o.params.to === 'siege'));
});
