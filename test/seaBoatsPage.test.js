// FEAT-49 (WP-SEABOATS): open boats on the drawn sea in the page as in node. FEAT-47: the sea battle framed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openScenario } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { waveSpectrum, stepFloats } from '../src/sim/buoyancy.js';
import { Ocean } from '../src/render/ocean.js';
import { followShips, FOLLOW } from '../src/render/followShips.js';

/*
 * The page steps the world in fixed 1/60 s steps, several a frame (sim.tick), and drew the sea and
 * floated the boats on it at the view's clock, set once a frame after the steps: the steps of a frame
 * found the waves held still, then the next frame's first step found them jumped by a frame's worth.
 * A boat reads the water's own rise and roll under it from one step to the next (sim/buoyancy.js
 * stepBody: its damping is its motion through the water), so each jump was the sea racing past it at
 * Δη / (1/60 s): at 0.1 s frames (10 fps) seaSpray's moored launch at wind 20 had 5.5 m³ aboard within
 * 10 s and lay over at 50–130°, where node (one step a frame, the sea on the world's clock) kept it
 * near 20°, dry. Now the sea is on the world's clock (render/view.js: world.waveAt reads
 * ocean.heightAt at world.time; the ocean drawn at world.time).
 */

const deg = (r) => (r * 180) / Math.PI;

/** seaSpray at wind 20 with the drawn ocean, wired as render/view.js wires it now; frames of `frame` s. */
function pageRun(frame, secs) {
  const sc = openScenario('seaSpray');
  sc.weather.windSpeed = 20;
  const sim = createSimulation(sc);
  const w = sim.world;
  const o = new Ocean();
  o.build(w, Math.hypot(...w.size));
  o.setWeather(sim.weather);
  o.update(0);
  w.waveAt = (x, z) => o.heightAt(x, z, w.time);
  w.waveTime = () => w.time;
  const f = w.floats.find((q) => q.label === 'Moored launch');
  let heel = 0, water = 0;
  for (let t = 0; t < secs; t += frame) {
    sim.tick(frame);
    o.update(w.time);
    heel = Math.max(heel, deg(Math.acos(Math.cos(f.body.roll) * Math.cos(f.body.pitch))));
    water = Math.max(water, f.body.water);
  }
  return { heel, water };
}

test('the view floats the boats on the sea at the world\'s time, and draws it at that time', () => {
  const src = readFileSync(new URL('../src/render/view.js', import.meta.url), 'utf8');
  assert.match(src, /world\.waveAt = this\.sea \? \(x, z\) => this\.ocean\.heightAt\(x, z, world\.time\)/);
  assert.match(src, /world\.waveTime = this\.sea \? \(\) => world\.time/);
  assert.match(src, /this\.ocean\.update\(this\.world\?\.time \?\? this\.time\)/);
});

test('ocean.heightAt at a time is the sea drawn at that time', () => {
  const sc = openScenario('seaSpray');
  const sim = createSimulation(sc);
  const o = new Ocean();
  o.build(sim.world, Math.hypot(...sim.world.size));
  o.setWeather(sim.weather);
  o.update(3.7);
  const a = o.heightAt(20, 25);
  o.update(0);
  assert.equal(o.heightAt(20, 25, 3.7), a);
  assert.notEqual(o.heightAt(20, 25), a);
});

test('at 10 frames a second (6 steps a frame) the moored launch in seaSpray at wind 20 stays up and dry, as in node', () => {
  const r = pageRun(0.1, 12);
  assert.ok(r.water < 0.5, `${r.water.toFixed(2)} m³ aboard`);
  assert.ok(r.heel < 45, `heeled to ${r.heel.toFixed(0)}°`);
});

test('the drawn sea is the open sea\'s: a boat in a harbour\'s lee floats on it lowered by the shelter there, as on the weather\'s waves', () => {
  const sc = openScenario('seaSpray');
  sc.weather.windSpeed = 12;
  const sim = createSimulation(sc);
  const w = sim.world;
  sim.step(sim.dt);
  // (a lee all over: the shelter grid at 0.4 everywhere, as sim/seaShelter.js keeps it on the world)
  const spec = w.waveSpec?.Hs > 0 ? w.waveSpec : waveSpectrum(sim.weather, w.seaOrigin ?? null);
  const f4 = new Float32Array([0.4]);
  w.seaShelter = { grid: { cell: 1e4, gw: 1, gd: 1, f: f4, t: new Float32Array([1]), water: new Uint8Array([1]) }, dir: spec.dir, U: spec.U ?? 0, version: w.geomVersion, yL: Math.floor((w.sea.level - 1e-3) / w.h), at: w.time };
  w.waveAt = () => 1;
  stepFloats(sim, sim.dt);
  for (const f of w.floats) if (f.water?.sea) assert.ok(Math.abs(f.surf(f.body.X, f.body.Z) - f.water.level - 0.4) < 1e-6, `${f.label}: ${(f.surf(f.body.X, f.body.Z) - f.water.level).toFixed(3)} m`);
});

/* FEAT-47: following the battle. The ships a mile apart were framed whole from 2.25 km (spread × margin × 2),
   specks; two ships sailing side by side 350 m apart pushed a camera put 78 m from one back to ~1 km. */

const V = (x, y, z) => ({ x, y, z });
const battle = (pts) => ({ frigates: pts.map(([X, Z]) => ({ ship: { body: { X, Y: 7, Z }, level: 7.5 }, level: 7.5 })) });

test('the sea battle\'s opening (a mile apart): the nearest ship held near, the other ahead over her, not two specks', () => {
  const world = battle([[30, 30], [330, 1500]]);
  const cam = V(-140, 40, -160), target = V(30, 8, 300), S = {};
  let f;
  for (let k = 0; k < 600; k++) f = followShips(cam, target, world, 1 / 60, { state: S });
  assert.equal(f.apart, true);
  assert.equal(f.focus, 0, 'the Spanish ship, nearest the view');
  const d = Math.hypot(cam.x - 30, cam.y - 7.5, cam.z - 30);
  assert.ok(d < FOLLOW.near * 1.2 && d > FOLLOW.near * 0.6, `the camera ${d.toFixed(0)} m from her`);
  // (behind her: the other ship is ahead, on the camera's line through her)
  const look = [target.x - cam.x, target.z - cam.z], to = [330 - cam.x, 1500 - cam.z];
  const cos = (look[0] * to[0] + look[1] * to[1]) / Math.hypot(...look) / Math.hypot(...to);
  assert.ok(cos > 0.95, `the other ship ${deg(Math.acos(cos)).toFixed(0)}° off the line of sight`);
});

test('ships closing: framed together again; a camera you put near one ship is not pushed off to the frame of both', () => {
  const world = battle([[3900, 30], [3900, 380]]);
  const cam = V(3900 - 60, 30, 30 - 46), target = V(3900, 11, 30), S = {};
  followShips(cam, target, world, 1 / 60, { state: S });
  // (you move it: 78 m from her)
  cam.x = 3900 - 70;
  cam.z = 30 - 30;
  cam.y = 25;
  for (let k = 0; k < 120; k++) followShips(cam, target, world, 1 / 60, { state: S });
  const d = Math.hypot(cam.x - 3900, cam.z - 30);
  assert.ok(d < 120, `the camera pushed ${d.toFixed(0)} m off her`);
  // close together: all in the frame (the old rule)
  const near = battle([[0, 0], [0, 80]]);
  const S2 = {}, c2 = V(0, 40, -200), t2 = V(0, 8, 40);
  let f;
  for (let k = 0; k < 300; k++) f = followShips(c2, t2, near, 1 / 60, { state: S2 });
  assert.equal(f.apart, false);
  assert.ok(Math.hypot(t2.x - 0, t2.z - 40) < 2, 'the target on their middle');
  assert.ok(Math.hypot(c2.x - t2.x, c2.y - t2.y, c2.z - t2.z) >= f.want * 0.99);
});

test('a frigate 3.9 km out is drawn as at the start: no mesh of hers left out by three\'s frustum test 78 m off her', async () => {
  const THREE = await import('three');
  const { FrigateDrawing, frigateParts } = await import('../src/render/frigate.js');
  const { refreshAllBounds } = await import('../src/render/culling.js');
  await frigateParts();
  const drawn = (shift) => {
    const sim = createSimulation(openScenario('seaBattle'));
    const w = sim.world;
    sim.step(sim.dt);
    const root = new THREE.Group();
    const ds = w.frigates.map((F) => {
      const d = new FrigateDrawing(F.pr, w);
      root.add(d.group);
      return d;
    });
    for (const F of w.frigates) F.ship.body.X += shift;
    for (let k = 0; k < 4; k++) {
      sim.step(sim.dt);
      for (const d of ds) d.update(0.05);
    }
    root.updateMatrixWorld(true);
    refreshAllBounds();
    const b = w.frigates[0].ship.body;
    const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.15, 5200);
    cam.position.set(b.X - 60, b.Y + 20, b.Z - 46); // (78 m off her)
    cam.lookAt(b.X, b.Y + 8, b.Z);
    cam.updateMatrixWorld(true);
    const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const S = new THREE.Sphere();
    const shown = (o) => {
      for (let p = o; p; p = p.parent) if (!p.visible) return false;
      return true;
    };
    let n = 0;
    ds[0].group.traverse((o) => {
      if (!(o.isMesh || o.isLine || o.isPoints) || !shown(o)) return;
      if (o.frustumCulled) {
        if (!o.boundingSphere && !o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        S.copy(o.boundingSphere ?? o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
        if (!fr.intersectsSphere(S)) return;
      }
      n++;
    });
    return n;
  };
  const home = drawn(0), far = drawn(3870);
  assert.ok(home > 40, `${home} meshes drawn at the start`);
  assert.equal(far, home, '3.9 km out');
});
