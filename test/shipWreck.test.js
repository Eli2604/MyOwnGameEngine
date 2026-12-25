// FEAT-312 (WP-SPLASH): the kraken's wreck (any ship abandoned): her boat hoisted out of her booms or torn free (no pop),
// riding the waves as a floating body (src/sim/buoyancy.js: heave, roll, pitch); the dead float face down by their
// buoyancy, rising and falling with the waves, never through them (src/sim/shipWreck.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WRECK, hoistPoint, launchAt, stepBoatAfloat, floatDrowned } from '../src/sim/shipWreck.js';
import { waveSpectrum, waveHeight } from '../src/sim/buoyancy.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { SCENARIOS, cloneScene } from './scenes.js';
import { abandonShip, BOATS } from '../src/ai/commanders/naval.js';

/** A fresh-breeze sea (the kraken's: 9 m/s) at time t. */
function seaAt(t, spec) {
  return { level: 0, t, amp: spec.waves.reduce((s, q) => s + Math.abs(q.amp), 0), surf: (x, z) => waveHeight(spec, x, z, t) };
}

test('the hoist: from her booms, lifted, swung out over her side, lowered to the sea; no jump on the way', () => {
  const stow = [-2, 3.1, 0.4];
  const a = hoistPoint(0, stow, 1, 0);
  assert.deepEqual(a, stow, 'it starts where it lies');
  const b = hoistPoint(1, stow, 1, -0.2);
  assert.ok(Math.hypot(b[0] - stow[0], b[1] + 0.2, b[2] - WRECK.out) < 1e-9, 'it ends alongside at the sea');
  let prev = a, most = 0;
  for (let u = 0.01; u <= 1.0001; u += 0.01) {
    const q = hoistPoint(Math.min(1, u), stow, 1, -0.2);
    most = Math.max(most, Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2]));
    prev = q;
  }
  assert.ok(most < 0.5, `a hundredth of the way (smooth: ~0.15 s of it): at most ${most.toFixed(3)} m`);
  assert.ok(Math.max(...[0.2, 0.4, 0.6].map((u) => hoistPoint(u, stow, 1, 0)[1])) > stow[1] + 0.9 * WRECK.lift, 'lifted clear of her rail');
});

test('over a minute on the waves: the boat rides them, rolling and pitching; a drowned man floats face down in them, never through them', () => {
  const spec = waveSpectrum({ windSpeed: 9, windDir: 0 });
  assert.ok(spec.Hs > 0.5, `a sea running (Hs ${spec.Hs.toFixed(2)} m)`);
  const Bt = { length: 7.5, beam: 2.2, depth: 0.8, yaw: 0.4, p: [0, 0, 0] };
  launchAt(Bt, [0, 0, 0], 0.4, seaAt(0, spec));
  const o = { p: [6, 0, 3] };
  const dt = 0.05;
  let boatOff = 0, rollMax = 0, pitchMax = 0, bodyOver = 0, bodyUnder = 0;
  const hb = [], hs = [];
  for (let t = 0; t <= 60; t += dt) {
    const sea = seaAt(t, spec);
    // (rowed slowly along)
    Bt.p[0] += 0.8 * dt;
    stepBoatAfloat(Bt, dt, sea, null, [{ x: 0, y: 0.2, z: 0 }, { x: 1.2, y: 0.2, z: 0.4 }]);
    floatDrowned(o, dt, sea, 0.7);
    if (t < 3) continue;
    // the boat's waterline on the sea there (its frame's origin at its waterline amidships)
    boatOff = Math.max(boatOff, Math.abs(Bt.pose.p[1] - sea.surf(Bt.pose.p[0], Bt.pose.p[2])));
    rollMax = Math.max(rollMax, Math.abs(Bt.body.roll));
    pitchMax = Math.max(pitchMax, Math.abs(Bt.body.pitch));
    // the body: his back (fy + thick/2) never under the sea, his front never out of it
    const s = sea.surf(o.p[0], o.p[2]);
    bodyUnder = Math.max(bodyUnder, s - (o.fy + WRECK.drowned.thick / 2));
    bodyOver = Math.max(bodyOver, o.fy - WRECK.drowned.thick / 2 - s);
    hb.push(o.fy);
    hs.push(s);
  }
  assert.ok(boatOff < 0.45, `the boat on the waves: its waterline within ${boatOff.toFixed(2)} m of the sea there`);
  assert.ok(rollMax > 0.01 && pitchMax > 0.01, `rolling (${rollMax.toFixed(3)} rad) and pitching (${pitchMax.toFixed(3)} rad)`);
  assert.ok(rollMax < 0.6, 'not capsized');
  assert.ok(bodyUnder <= 1e-9, `never through the waves (${bodyUnder.toFixed(3)} m)`);
  assert.ok(bodyOver <= 0, `never out of them (${bodyOver.toFixed(3)} m)`);
  const range = (a) => Math.max(...a) - Math.min(...a);
  assert.ok(range(hb) > 0.7 * range(hs), `rising and falling with them (${range(hb).toFixed(2)} m against ${range(hs).toFixed(2)} m)`);
});

test('abandoning her: the launch leaves her booms where it lies on them and goes down her side, no jump; in the water it rides the waves', () => {
  const sim = createSimulation(cloneScene(SCENARIOS.seaBattle));
  sim.world.eye = [-5000, 0, -5000];
  sim.step(sim.dt);
  const F = sim.world.frigates[0];
  const A = abandonShip(sim, F);
  const Bt = A.boats.find((b) => b.id === 'launch') ?? A.boats[0];
  const s = F.ship;
  let first = null, prev = null, most = 0;
  for (let k = 0; k < (BOATS.launch + 8) / sim.dt; k++) {
    sim.step(sim.dt);
    if (!Bt.pose) continue;
    const p = Bt.pose.p.slice();
    if (!first) {
      first = p;
      const on = s.toWorld(Bt.stow);
      assert.ok(Math.hypot(p[0] - on[0], p[1] - on[1], p[2] - on[2]) < 0.6, 'it starts from her booms');
    }
    if (prev) most = Math.max(most, Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]));
    prev = p;
  }
  assert.ok(Bt.afloat && Bt.body, 'in the water, a floating body');
  assert.ok(most < 1.5, `no jump from step to step (${most.toFixed(2)} m at most)`);
  assert.ok(!Bt.torn, 'hoisted out (she was not going down)');
});
