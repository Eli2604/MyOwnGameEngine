import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MAT } from '../src/sim/materials.js';
import { wadeForces, ringAmp, wade, safeToWade, waterAtFeet, RISK } from '../src/sim/wading.js';

test('the current on a man wading: drag by depth and the square of the speed; his hold less the deeper; swept past it', () => {
  const a = wadeForces({ depth: 0.5, current: [1, 0] }), b = wadeForces({ depth: 0.5, current: [2, 0] }), c = wadeForces({ depth: 1, current: [1, 0] });
  assert.ok(Math.abs(b.F / a.F - 4) < 1e-6, 'v²');
  assert.ok(c.F > 1.9 * a.F, 'deeper, more of him in it');
  assert.ok(c.hold < a.hold, 'buoyed up: less grip');
  // the rule of thumb (depth × speed ~0.5–1 m²/s) comes out of it
  assert.equal(wadeForces({ depth: 0.3, current: [1, 0] }).swept, false, 'ankle deep, 1 m/s: he stands');
  assert.equal(wadeForces({ depth: 1, current: [1.4, 0] }).swept, true, 'waist deep, 1.4 m/s: swept off');
  assert.equal(wadeForces({ depth: 0.5, current: [2.5, 0] }).swept, true, 'knee deep, 2.5 m/s: swept off');
  // walking against it adds to it
  assert.ok(wadeForces({ depth: 0.5, current: [1, 0], walk: [-1, 0] }).F > a.F);
});

test('the rings he makes: bigger the harder he pushes through', () => {
  assert.ok(ringAmp(5) < ringAmp(200) && ringAmp(200) < ringAmp(2000));
  assert.ok(ringAmp(0) > 0 && ringAmp(1e6) <= 0.06);
});

// a channel across the world (z 4..8), water 0.9 m deep over the soil, its current along +x: fast,
// except a slow ford at x < 4
function channel(fast = 1.6) {
  const sim = createSimulation({ world: { size: [20, 4, 12], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [] });
  const w = sim.world;
  const g = (() => {
    for (let k = w.ny - 1; k >= 0; k--) if (w.mat[w.voxelAt(10, (k + 0.5) * w.h, 6)]) return k + 1;
    return 0;
  })();
  for (let x = 0; x < w.nx; x++)
    for (let z = 16; z < 32; z++)
      for (let y = g; y < g + 4; y++) w.setVoxel(w.idx(x, y, z), MAT.water, { liquid: true });
  w.rebuildLists?.();
  w.updateDerived?.();
  const stations = [];
  for (let x = 0.25; x < 20; x += 0.5) stations.push({ p: [x, (g + 4) * w.h, 6], t: [1, 0, 0], half: 2 });
  w.rivers = [{ stations, v: stations.map((s) => (s.p[0] < 4 ? 0.2 : fast)) }];
  return { sim, w, floor: g * w.h };
}

test('in the water: its depth and current at his feet; the agents will not wade where it would sweep them off', () => {
  const { w, floor } = channel();
  const W = waterAtFeet(w, 10, 6, floor);
  assert.ok(W && Math.abs(W.depth - 1) < 0.05, `depth (${W?.depth})`);
  assert.ok(W.speed > 1.2, `fast (${W.speed.toFixed(2)})`);
  assert.equal(safeToWade(w, 10, 6, floor), false, 'too fast');
  assert.equal(safeToWade(w, 2, 6, floor), true, 'the ford');
  assert.ok(wadeForces({ depth: 1, current: [0.2, 0] }).ratio < RISK);
});

test('a man in the fast water is swept off his feet and carried; in the ford he keeps his feet and makes rings', () => {
  const { w, floor } = channel();
  w.time = 0;
  const b = { p: [10, floor, 6], v: [0, 0] };
  let x0 = b.p[0], swept = false;
  for (let t = 0; t < 1; t += 0.05) {
    const r = wade(w, b, 0.05);
    b.wade = r.state;
    swept ||= r.swept;
    b.p[0] += r.drift[0];
    b.p[2] += r.drift[1];
    w.time += 0.05;
  }
  assert.ok(swept, 'swept off');
  assert.ok(b.p[0] - x0 > 0.8, `carried downstream (${(b.p[0] - x0).toFixed(2)} m)`);
  // in the ford, walking across: on his feet, rings behind him
  w.wadeRings = [];
  const f = { p: [2, floor, 4.5], v: [0, 1.2] };
  for (let t = 0; t < 2; t += 0.05) {
    const r = wade(w, f, 0.05);
    f.wade = r.state;
    assert.equal(r.swept, false);
    f.p[2] += 1.2 * 0.05;
    w.time += 0.05;
  }
  assert.ok(w.wadeRings.length >= 4, `rings (${w.wadeRings.length})`);
  assert.ok(w.noises.some((n) => n.kind === 'slosh'), 'the slosh heard');
});

test('a guard planning his way over the channel goes by the ford', () => {
  const { sim, w, floor } = channel();
  const path = sim.ai.path([10, floor, 2], [10, floor, 10], 20000);
  assert.ok(path, 'a way');
  const end = path[path.length - 1];
  assert.ok(Math.hypot(end[0] - 10, end[2] - 10) < 1, 'to the far side');
  const inWater = path.filter((p) => p[2] > 4.2 && p[2] < 7.8);
  assert.ok(inWater.length > 0 && inWater.every((p) => p[0] < 4.3), `through the ford (${inWater.map((p) => p[0].toFixed(1)).join(',')})`);
});
