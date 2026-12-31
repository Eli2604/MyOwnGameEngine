import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diskScene } from '../src/files/sceneKeys.js';
import { createSimulation } from '../src/sim/createSimulation.js';

/**
 * FEAT-277: "The boats don't float on the water they go sideways and move too much up as if they float in the air"
 * (?scenario=fantasy). The village's boats lay on an open sea's 1 m waves (the wind's fully developed sea at its stage:
 * heaving 1.3 m), and moored by a painter ahead of the stem the wind blew them over it, round to lie across the stage.
 * The fantasy's sea is an island sea (its weather's fetch: 10 km), the boats alongside its stages moored fore and aft
 * (vehicles/boat/rowBoat.js mooredAft, sim/boats.js, physics/boatCore.js).
 */
const scene = diskScene('fantasy');

test('the village\'s boats at rest: in the water at their waterline, staying where they lie', () => {
  const sim = createSimulation({ ...JSON.parse(JSON.stringify(scene)), zone: 'village', noFire: true });
  const w = sim.world;
  sim.step(0.02);
  const boats = w.floats.filter((f) => !f.voyage && f.mooring);
  assert.ok(boats.length >= 2, `moored boats: ${boats.length}`);
  const S = new Map(boats.map((f) => [f, { x: f.body.X, z: f.body.Z, yaw: f.body.yaw, ylo: 1e9, yhi: -1e9, depth: 0, n: 0, dry: 0 }]));
  for (let i = 0; i < 1500; i++) {
    sim.step(0.02);
    if (i < 250) continue;
    for (const f of boats) {
      const s = S.get(f), b = f.body;
      const keel = b.pose.p[1], surf = f.surf(b.X, b.Z);
      s.ylo = Math.min(s.ylo, b.Y);
      s.yhi = Math.max(s.yhi, b.Y);
      s.depth += surf - keel;
      s.n++;
      if (keel > surf) s.dry++;
    }
  }
  for (const f of boats) {
    const s = S.get(f), b = f.body, T = -f.spec.keelY;
    const name = f.label;
    assert.equal(s.dry, 0, `${name}: its keel never out of the water`);
    assert.ok(Math.abs(s.depth / s.n - T) < 0.06, `${name}: its keel ${(s.depth / s.n).toFixed(3)} m under the surface (its draft ${T.toFixed(3)})`);
    assert.ok(s.yhi - s.ylo < 0.6, `${name}: heaving ${(s.yhi - s.ylo).toFixed(2)} m`);
    assert.ok(Math.hypot(b.X - s.x, b.Z - s.z) < 0.8, `${name}: moved ${Math.hypot(b.X - s.x, b.Z - s.z).toFixed(2)} m`);
    assert.ok(Math.abs(b.yaw - s.yaw) < 0.3, `${name}: turned ${(b.yaw - s.yaw).toFixed(2)} rad`);
  }
});
