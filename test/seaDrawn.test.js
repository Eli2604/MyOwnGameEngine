import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openScenario } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { waveSpectrum, waveHeight, stepBody, unNaNFloat } from '../src/sim/buoyancy.js';
import { placeRowBoat } from '../src/vehicles/boat/rowBoat.js';
import { launchBoat } from '../src/sim/boats.js';
import { Ocean } from '../src/render/ocean.js';
import { closestOnPoly } from '../src/physics/collide.js';
import { ConvexHull } from '../src/physics/shapes.js';
import { Body } from '../src/physics/body.js';
import { PhysicsWorld } from '../src/physics/world.js';

/*
 * The boats on the sea the page draws (render/ocean.js heightAt: world.waveAt), not only on the
 * weather's waves as the headless runs have them. The drawn sea is lower where it is shallow
 * (shoaling, from a depth map of the first solid under the surface); the boats' own voxels were
 * read as that bottom, so each launch flattened the sea under itself to 12 % and drifted off the
 * edge of its calm patch: in ?scenario=seaSpray at 12 m/s both launches went over in seconds and
 * one's pose went NaN (closestOnPoly threw in the physics world's ccd).
 */

const deg = (r) => (r * 180) / Math.PI;

/** seaSpray at `wind` m/s with the drawn ocean under it, as the page has it (render/view.js). */
function drawnSea(wind) {
  const sc = openScenario('seaSpray');
  sc.weather.windSpeed = wind;
  const sim = createSimulation(sc);
  const w = sim.world;
  const o = new Ocean();
  o.build(w, Math.hypot(...w.size));
  o.setWeather(sim.weather);
  let vt = 0;
  o.update(vt);
  w.waveAt = (x, z) => o.heightAt(x, z);
  w.waveTime = () => vt;
  return {
    sim, w, o,
    step(dt) {
      sim.step(dt);
      vt = w.time;
      o.update(vt); // (its depth map again every 3 s, the boats where they are now)
    },
  };
}

// (seaSpray is a small world of shallow water: the drawn sea there is the shore's waves, not
// the open sea's weather waves, so heightAt is not waveHeight; what must hold is that the depth
// map under the launches is the sea bed and that the hulls' own voxels are not read as it)
test('the drawn sea does not take a boat for its bottom: under the launches the depth is the sea bed, not their hulls', () => {
  const { w, o, step } = drawnSea(12);
  step(0.1);
  o.updateDepth(true);
  assert.ok(w.floats.length >= 2);
  const b = o.uniforms.uDepthBox.value;
  for (const f of w.floats) {
    // (over the hull and its beam either side: the columns its voxels are in)
    for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 0.6], [0, -0.6]]) {
      const x = f.body.X + dx, z = f.body.Z + dz;
      const ix = Math.floor(((x - b.x) / (b.z - b.x)) * w.nx);
      const iz = Math.floor(((z - b.y) / (b.w - b.y)) * w.nz);
      const depth = (o.depthOnly[ix + w.nx * iz] / 255) * 12; // (12 m: DEEP, the depth map's saturation)
      assert.ok(depth > 4, `${f.label} at (${x.toFixed(1)}, ${z.toFixed(1)}): the depth under it is ${depth.toFixed(2)} m (the sea bed, not its hull)`);
    }
    // and the drawn sea there still moves with the waves (not a calm patch flattened to 12 %)
    const hs = waveSpectrum({ windSpeed: 12 }).Hs;
    let lo = Infinity, hi = -Infinity;
    for (let t = 0; t < 8; t += 0.2) {
      o.update(t); // (the sea's clock: heightAt reads uTime)
      const h = o.heightAt(f.body.X, f.body.Z);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    assert.ok(hi - lo > 0.4 * hs, `${f.label}: the sea under it moves ${(hi - lo).toFixed(2)} m in Hs ${hs.toFixed(2)} m`);
  }
});

// (at 12 m/s the waves are Hs ~2.6 m and break in the shallows: the motor launch runs into the
// surf and may heel there, as the scene's own note says (over in the surf in ~15-20 s); the
// moored launch, held by its mooring, stays upright. What must not happen is the drawn sea
// driving a pose to NaN or throwing a launch out of the water as its own hull read as bottom)
test('on the drawn sea at 12 m/s the launches keep finite poses and stay on the water; the moored launch stays upright', () => {
  const { w, step } = drawnSea(12);
  const max = w.floats.map(() => 0);
  for (let t = 0; t < 15; t += 0.1) {
    step(0.1);
    w.floats.forEach((f, i) => {
      const b = f.body;
      assert.ok(Number.isFinite(b.roll + b.pitch + b.Y), `${f.label}: its pose NaN at ${w.time.toFixed(1)} s`);
      assert.ok(Math.abs(b.Y - f.water.level) < 4, `${f.label}: ${(b.Y - f.water.level).toFixed(1)} m from the sea's level at ${w.time.toFixed(1)} s`);
      max[i] = Math.max(max[i], deg(Math.acos(Math.cos(b.roll) * Math.cos(b.pitch))));
    });
  }
  const moored = w.floats.findIndex((f) => f.label === 'Moored launch');
  if (moored >= 0) assert.ok(max[moored] < 35, `the moored launch heeled to ${max[moored].toFixed(0)}°`);
});

test('a roll far faster than the water\'s is damped out in a sub-step, never driven up to Infinity', () => {
  const f = launchBoat(placeRowBoat({ kind: 'row', moored: false, length: 6, beam: 2.1, depth: 1.0 }, [0, 0, 0], 0.1).floats[0], { level: 0 });
  const b = f.body;
  stepBody(b, 0.05, { level: 0, t: 0 });
  b.wr = 40;
  b.wp = -30;
  b.vy = -25;
  stepBody(b, 0.05, { level: 0, t: 0.05 });
  assert.ok(Number.isFinite(b.roll + b.pitch + b.Y + b.wr + b.wp + b.vy), `wr ${b.wr}, wp ${b.wp}, vy ${b.vy}`);
  assert.ok(Math.abs(b.wr) < 40 && Math.abs(b.wp) < 30, `wr ${b.wr}, wp ${b.wp}`);
});

test('a NaN pose goes no further: the float put back, the physics body stopped, closestOnPoly asked about no point at all', () => {
  // the float: back to its pose before the step, at rest
  const f = launchBoat(placeRowBoat({ kind: 'row', moored: false, length: 6, beam: 2.1, depth: 1.0 }, [0, 0, 0], 0.1).floats[0], { level: 0 });
  const b = f.body;
  stepBody(b, 0.05, { level: 0, t: 0 });
  const ok = [b.X, b.Y, b.Z, b.roll, b.pitch, b.yaw];
  b.roll = NaN;
  b.wr = NaN;
  unNaNFloat(f, ok);
  assert.equal(b.roll, ok[3]);
  assert.equal(b.wr, 0);
  assert.equal(f.nanResets, 1);
  // closestOnPoly: no face for a NaN point (maxFace −1), not a throw
  const cube = new ConvexHull([-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x, y, z]))));
  const c = closestOnPoly(cube, [NaN, 0, 0]);
  assert.equal(c.inside, false);
  assert.equal(c.dist, Infinity);
  // the physics world: a body gone NaN is stopped where it was, not cast through the others
  const PW = new PhysicsWorld();
  PW.addBody(new Body({ type: 'static', shape: new ConvexHull([-5, 5].flatMap((x) => [-1, 0].flatMap((y) => [-5, 5].map((z) => [x, y, z])))) }));
  const B = PW.addBody(new Body({ shape: cube, position: [0, 3, 0], mass: 10 })) ?? PW.bodies.at(-1);
  B.ccd = true;
  PW.step(1 / 60);
  B.vel[1] = NaN;
  assert.doesNotThrow(() => {
    for (let k = 0; k < 10; k++) PW.step(1 / 60);
  });
  assert.ok(Number.isFinite(B.pos[0] + B.pos[1] + B.pos[2]) && B.pos[1] > 0.5, `at ${B.pos}`);
  assert.ok(B.nanResets >= 1);
});
