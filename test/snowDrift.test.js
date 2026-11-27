import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { stepSnowDrift, snowThreshold, snowFriction, snowFlux, snowSurfaceT, DRIFT } from '../src/sim/snowDrift.js';
import { groundRamps } from '../src/sim/snow.js';

/** A snowfield (24 × 12 m) under 0.3 m of loose snow; more objects on it; the snow field's own weather. */
function field(objects = [], areas = [], h = 0.25) {
  const sim = createSimulation({
    world: { size: [24, 5, 12], h, ground: 'soil' },
    weather: { windSpeed: 0, ambient: -5 },
    noFire: true,
    objects: [{ type: 'terrain', params: { width: 24, depth: 12, base: 0.5, surface: 'snow', snow: 0.3, areas }, x: 12, z: 6 }, ...objects],
  });
  const w = sim.world;
  // (the snow laid by the terrain: loose, a few days old)
  w.snow.rho.fill(150);
  const fake = { world: w, weather: { windSpeed: 0, windDir: 0, ambient: -5, rain: 0 } };
  return { sim, w, S: w.snow, fake };
}
const run = (fake, s, wind, D = { clear: 0.3 }) => {
  Object.assign(fake.weather, wind);
  for (let t = 0; t < s; t++) {
    fake.world.time = (fake.world.time ?? 0) + 1;
    stepSnowDrift(fake, 1, D);
  }
};
const mean = (S, x0, x1, z0, z1) => {
  let s = 0, n = 0;
  for (let x = x0; x < x1; x += S.sh) for (let z = z0; z < z1; z += S.sh) {
    const j = S.cell(x, z);
    if (j >= 0 && S.cover[j]) (s += S.depth[j]), n++;
  }
  return n ? s / n : 0;
};
const massOf = (S) => {
  let m = 0;
  for (let j = 0; j < S.depth.length; j++) m += S.depth[j] * S.rho[j];
  return m * S.sh * S.sh;
};

test('the physics: fresh powder lifts at a fresh breeze, settled snow at more; crust, trodden and wet snow not at all', () => {
  const fresh = snowThreshold(100, -8), settled = snowThreshold(350, -8);
  assert.ok(fresh > 0.1 && fresh < 0.25, `fresh u*t ${fresh}`);
  assert.ok(settled > 0.4, `settled u*t ${settled}`);
  // the wind at 2 m that lifts fresh powder: a few m/s (Li & Pomeroy: ~4–5 m/s at 2 m)
  let U = 0;
  while (snowFlux(snowFriction(U), fresh) === 0) U += 0.1;
  assert.ok(U > 3 && U < 7, `fresh powder lifts at ${U.toFixed(1)} m/s`);
  assert.equal(snowThreshold(DRIFT.crust, -8), Infinity, 'a crust, trodden snow: it holds');
  assert.equal(snowThreshold(150, 1), Infinity, 'wet snow: it holds');
  assert.ok(snowThreshold(150, -0.5) > snowThreshold(150, -8), 'near 0 °C: damp, sticky');
  // the surface after a clear night colder than the air: a frosty dawn's powder at +0.5 °C air still blows
  assert.ok(snowSurfaceT(0.5, 0.9) < -1.5 && snowThreshold(250, snowSurfaceT(0.5, 0.9)) < snowFriction(11 * 1.2));
  // the flux: rising steeply with the wind (a strong wind some hundredths of a kg/m/s)
  const q10 = snowFlux(snowFriction(10), fresh), q15 = snowFlux(snowFriction(15), fresh);
  assert.ok(q10 > 0.002 && q10 < 0.1, `q(10 m/s) ${q10}`);
  assert.ok(q15 > q10 * 2);
});

test('a steady wind: nothing moves in a light air; a strong one scours the open and lays a drift in a wall\'s lee', () => {
  // a wall across the wind (it blows along +x), 1.5 m high, at x 8
  const { S, w, fake } = field([{ type: 'wall', params: { length: 10, height: 1.5, thickness: 0.3, material: 'concrete' }, x: 8, z: 6, rotation: 90 }]);
  const m0 = massOf(S);
  const lee0 = mean(S, 8.4, 10.5, 3, 9), open0 = mean(S, 1, 6, 3, 9);
  run(fake, 20, { windSpeed: 2 });
  assert.equal(S.drift.moving, 0, 'a light air: nothing moves');
  assert.ok(Math.abs(massOf(S) - m0) < 1e-6);
  run(fake, 240, { windSpeed: 14, windDir: 0 });
  assert.ok(S.drift.moving > 100, `blowing (${S.drift.moving} cells)`);
  const lee = mean(S, 8.4, 10.5, 3, 9), open = mean(S, 1, 6, 3, 9), far = mean(S, 16, 22, 3, 9);
  assert.ok(lee > lee0 + 0.01, `a drift in the lee: ${lee0.toFixed(3)} → ${lee.toFixed(3)} m`);
  assert.ok(lee > far, `deeper in the lee than in the open beyond it (${lee.toFixed(3)} / ${far.toFixed(3)})`);
  assert.ok(open < open0, `scoured upwind: ${open0.toFixed(3)} → ${open.toFixed(3)} m`);
  // (what was blown is still there, but for what went off the world's downwind edge)
  assert.ok(massOf(S) <= m0 + 1e-6 && massOf(S) > m0 * 0.8, `mass ${m0.toFixed(1)} → ${massOf(S).toFixed(1)} kg`);
  // wind-packed where it was laid
  const j = S.cell(10, 6);
  assert.ok(S.rho[j] > 150, `the drift wind-packed (${S.rho[j].toFixed(0)} kg/m³)`);
  void w;
});

test('a ridge in the wind is scoured; its lee side gains', () => {
  const ridge = [{ name: 'Ridge', shape: 'rectangle', x: 0, z: 0, width: 3, depth: 12, height: 1.25, slope: 3, profile: 'linear', surface: 'snow', snow: 0.3 }];
  const { S, fake } = field([], ridge);
  const crest0 = mean(S, 11.5, 12.5, 2, 10), lee0 = mean(S, 12.6, 14, 2, 10);
  run(fake, 240, { windSpeed: 13, windDir: 0 });
  const crest = mean(S, 11.5, 12.5, 2, 10), lee = mean(S, 12.6, 14, 2, 10);
  assert.ok(crest < crest0 - 0.02, `the crest scoured: ${crest0.toFixed(3)} → ${crest.toFixed(3)} m`);
  assert.ok(lee > lee0, `its lee slope gains: ${lee0.toFixed(3)} → ${lee.toFixed(3)} m`);
});

test('snow blown onto a cleared road beside a snowfield; none in a thaw', () => {
  const road = [{ name: 'Road', shape: 'rectangle', x: 4, z: 0, width: 4, depth: 12, height: 0, slope: 0, surface: 'paving' }];
  const { S, fake } = field([], road);
  const on0 = mean(S, 15, 17.5, 2, 10);
  assert.ok(on0 < 0.005, `the road cleared (${on0})`);
  run(fake, 120, { windSpeed: 13, windDir: 0, ambient: 4 });
  assert.ok(mean(S, 15, 17.5, 2, 10) < 0.001, 'a thaw: wet snow does not blow');
  run(fake, 180, { windSpeed: 13, windDir: 0, ambient: -6 });
  const on = mean(S, 14.5, 16, 2, 10);
  assert.ok(on > 0.003, `blown onto the road: ${on.toFixed(4)} m`);
});

test('the snow over a gentle slope lies on a ramp, not on the voxel terraces', () => {
  const hill = [{ name: 'Hill', shape: 'rectangle', x: 0, z: 0, width: 30, depth: 12, height: 1.5, slope: 12, profile: 'linear', surface: 'snow', snow: 0.3 }];
  const { S, w } = field([], hill);
  // along x up the slope: the snow's base rises by less than half a voxel between neighbouring cells
  let worst = 0;
  for (let x = 1; x < 11; x += S.sh) {
    const a = S.base[S.cell(x, 6)], b = S.base[S.cell(x + S.sh, 6)];
    worst = Math.max(worst, Math.abs(b - a));
  }
  assert.ok(worst < w.h * 0.45, `no step (the largest between cells ${worst.toFixed(3)} m, a voxel ${w.h})`);
  const r = w._snowRamps?.r;
  assert.ok(r && r.length === w.nx * w.nz);
  void groundRamps;
});
