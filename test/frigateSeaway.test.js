import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Frigate } from '../src/vehicles/water/frigateSim.js';
import { seaWaves } from '../src/sim/waveSpray.js';
import { waveHeight } from '../src/sim/buoyancy.js';
import { gerstnerAt, SEA_WAVES } from '../src/render/ocean.js';
import { World } from '../src/sim/world.js';
import { PropsRenderer, FRIGATE_DRAWN } from '../src/render/props.js';
import { FrigateDrawing } from '../src/render/frigate.js';

/*
 * The frigate under way across the places of a world (src/vehicles/water/frigateWorld.js carryFrigate, main.js
 * followShip): one sea under her in every place (the waves' phases from the place's origin in the
 * world of places: sim/buoyancy.js waveSpectrum, render/ocean.js uSeaOrigin), so carried into the
 * next place she sails on as if nothing had happened; and her drawing carried with her, not built
 * again (render/props.js FRIGATE_DRAWN).
 */

const W = { windSpeed: 14, windDir: 30 };

test('one sea across the places: the waves at a point of the world are the same in the frame of every place', () => {
  const A = { seaOrigin: [1200, -800] }, B = { seaOrigin: [1200 + 640, -800 - 410] };
  const sa = seaWaves(A, W), sb = seaWaves(B, W);
  for (const [x, z, t] of [[700, -300, 3.1], [655, -420, 40], [800, -200, 91.7]]) {
    const ha = waveHeight(sa, x, z, t), hb = waveHeight(sb, x - 640, z + 410, t);
    assert.ok(Math.abs(ha - hb) < 1e-6, `${ha.toFixed(4)} = ${hb.toFixed(4)} m`);
  }
  // (as before, without: a place's own frame; the same point would have other waves under it)
  const plain = seaWaves({}, W);
  assert.ok(Math.abs(waveHeight(plain, 10, 10, 5) - waveHeight(plain, 10 - 640, 10 + 410, 5)) > 0.05, 'without the origin the sea jumps');
  // the drawn sea's (its JS mirror) takes the same origin
  const waves = sa.waves.map((w) => ({ x: w.dx, y: w.dz, z: w.k, w: w.amp }));
  const d1 = gerstnerAt(waves, 0.6, 7, 500, 200, [0, 0, 0], new THREE.Vector2(1200, -800));
  const d2 = gerstnerAt(waves, 0.6, 7, 500 - 640, 200 + 410, [0, 0, 0], new THREE.Vector2(1840, -1210));
  assert.ok(Math.abs(d1[1] - d2[1]) < 1e-6 && Math.abs(d1[0] - d2[0]) < 1e-6, 'the drawn waves too');
  assert.equal(SEA_WAVES.uSeaOrigin.value.x, 0, '(the uniform: the view sets it per place)');
});

test('under way into the next place: her hull goes on as it would have (no jump in her heave, roll or way at the change)', () => {
  const oA = [1200, -800], d = [640, 0, -410], oB = [oA[0] + d[0], oA[1] + d[2]];
  const wA = { seaOrigin: oA }, wB = { seaOrigin: oB };
  const make = () => new Frigate({ x: 40, z: 10, heading: 0.4, level: 0, sails: 'set' });
  const env = (w, t) => ({ wind: { speed: W.windSpeed, dir: W.windDir }, waves: seaWaves(w, W), t, level: 0, floor: () => -30, near: false });
  // the same ship twice: one sails on in place A, the other is carried into place B after 20 s
  const a = make(), b = make();
  const dt = 0.1;
  let t = 0, worst = 0, jump = 0;
  const glob = (s, o) => [s.body.X + o[0], s.body.Y, s.body.Z + o[1]];
  let prev = null;
  for (let k = 0; k < 400; k++, t += dt) {
    if (k === 200) {
      // (carryFrigate: her frame moved by the places' offset)
      b.body.X -= d[0];
      b.body.Z -= d[2];
    }
    const inB = k >= 200;
    a.step(dt, env(wA, t));
    b.step(dt, env(inB ? wB : wA, t));
    const pa = glob(a, oA), pb = glob(b, inB ? oB : oA);
    worst = Math.max(worst, Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]), Math.abs(a.body.roll - b.body.roll) * 10);
    if (prev) {
      const v = Math.hypot(pb[0] - prev[0], pb[2] - prev[2]) / dt;
      if (k === 200 || k === 201) jump = Math.max(jump, Math.abs(v - Math.hypot(a.body.vx, a.body.vz)));
    }
    prev = pb;
  }
  assert.ok(worst < 0.01, `carried, she is where she would have been (${(worst * 100).toFixed(2)} cm at most)`);
  assert.ok(jump < 0.05, `her way at the change: no jump (${jump.toFixed(3)} m/s)`);
  assert.ok(Math.hypot(a.body.vx, a.body.vz) > 1, 'she is sailing');
});

test('her drawing is carried with her into the next place: the same drawing, not built again; a place she has left does not show her', () => {
  const tiny = () => {
    const w = new World({ size: [2, 1, 2], h: 0.25 });
    w.rebuildLists();
    w.props = [];
    w.frigates = [];
    return w;
  };
  const A = tiny(), B = tiny();
  const pr = { type: 'frigate', p: [0, 0, 0], heading: 0, params: { seed: 1 } };
  const F = { pr, mode: 'underWay', ship: null };
  A.props.push(pr);
  const P = new PropsRenderer(new THREE.Scene());
  P.keep = 1;
  P.setWorld(A);
  const d = FRIGATE_DRAWN.get(pr);
  assert.ok(d instanceof FrigateDrawing && d.world === A);
  // carried into B (carryFrigate moves the prop and her entry in the lists)
  A.props = [];
  B.props.push(pr);
  pr.away = true;
  B.frigates.push(F);
  const t0 = performance.now();
  P.setWorld(B);
  const ms = performance.now() - t0;
  assert.equal(FRIGATE_DRAWN.get(pr), d, 'the same drawing');
  assert.equal(d.world, B, 'drawing on in B');
  assert.ok(P.group.children.includes(d.group));
  assert.ok(ms < 150, `the change of place without building her again: ${ms.toFixed(0)} ms`);
  // back to A (kept built): she is not there any more
  P.setWorld(A);
  assert.ok(!P.group.children.includes(d.group), 'not left behind in A');
  assert.ok(!P.drawings.includes(d));
});
