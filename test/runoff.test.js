// Water running off the ground (sim/runoff.js, PLAN3 CX): the rain the ground cannot take up runs
// downhill, gathers into streams in the valleys, and on loose soil a heavy flow carries the earth
// down as a mudflow and lays it where the slope eases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { PuddleField } from '../src/sim/rainPuddles.js';
import { velocities, flowAccumulation, floodZone } from '../src/sim/runoff.js';

/** A 20 × 8 m world: a slope rising `rise` m over `len` m towards +x (flat below it), of `surface`. */
function slope(surface, rise = 4, len = 16, extra = []) {
  return createSimulation({
    world: { size: [20, rise + 3, 8], h: 0.25, ground: 'soil' },
    weather: { windSpeed: 0, ambient: 15 },
    noFire: true,
    objects: [{ type: 'terrain', params: { width: 20, depth: 8, base: 1, surface, areas: [
      { name: 'Hill', shape: 'rectangle', x: 10, z: 0, width: 2 * len, depth: 30, height: rise, slope: len, profile: 'linear', surface },
      ...extra,
    ] }, x: 10, z: 4 }],
  }).world;
}
/** rainMm mm/h for `seconds` on the field (steps of 0.25 s, as the puddles' schedule). */
function rainOn(w, P, rainMm, seconds) {
  for (let k = 0; k < seconds * 4; k++) P.step(w, 0.25, { ambient: 15, rain: rainMm }, rainMm, null, {});
}

test('rain on rock runs off down the slope; on sand it soaks in', () => {
  const out = {};
  for (const s of ['rock', 'sand', 'soil']) {
    const w = slope(s);
    const P = new PuddleField(w, 0, { open: true });
    rainOn(w, P, 30, 600);
    const L = P.ledger;
    out[s] = { soaked: L.soaked / L.rain, ran: (L.offEdge + P.depth.reduce((a, d) => a + d, 0) * w.h * w.h * 1000) / L.rain };
  }
  assert.ok(out.rock.soaked < 0.1 && out.rock.ran > 0.85, `rock: ${(out.rock.soaked * 100).toFixed(0)} % soaked, ${(out.rock.ran * 100).toFixed(0)} % ran off`);
  assert.ok(out.sand.soaked > 0.95, `sand: ${(out.sand.soaked * 100).toFixed(0)} % soaked`);
  assert.ok(out.soil.soaked > out.rock.soaked * 3 && out.soil.soaked < 0.8, `soil: ${(out.soil.soaked * 100).toFixed(0)} % soaked (some, then saturated)`);
});

test('a stream forms in a valley: the flow gathers in it and grows downstream', () => {
  // the grassy slope, its sides rising 1.2 m to either edge: a V valley down the middle
  const side = (name, z) => ({ name, shape: 'rectangle', x: 0, z, width: 40, depth: 7, height: 1.2, slope: 3.5, profile: 'linear', surface: 'keep' });
  const w = slope('grass', 4, 16, [side('North side', 4), side('South side', -4)]);
  const P = new PuddleField(w, 0, { open: true });
  rainOn(w, P, 80, 600);
  // the discharge down the slope (m³/s, over the last five minutes) across the valley's middle
  // 2.25 m and across a band of the flank as wide
  const acc = new Float64Array(w.nx * w.nz);
  for (let k = 0; k < 1200; k++) {
    P.step(w, 0.25, { ambient: 15, rain: 80 }, 80, null, {});
    for (let c = 0; c < acc.length; c++) acc[c] -= P.qx[c] / 1200;
  }
  velocities(P);
  const across = (x, z0, z1) => {
    let q = 0;
    for (let z = z0; z <= z1; z++) q += acc[x + w.nx * z] * w.h;
    return q;
  };
  const up = across(70, 12, 20), down = across(24, 12, 20), flank = across(24, 0, 8);
  assert.ok(down > up * 2, `it grows downstream: ${(up * 1000).toFixed(2)} → ${(down * 1000).toFixed(2)} L/s`);
  assert.ok(down > flank * 4, `the valley carries it: ${(down * 1000).toFixed(2)} L/s against the flank's ${(flank * 1000).toFixed(2)}`);
  // it runs: tens of centimetres a second in the valley's bottom
  let vmax = 0;
  for (let z = 12; z <= 20; z++) vmax = Math.max(vmax, Math.hypot(P.vx[24 + w.nx * z], P.vz[24 + w.nx * z]));
  assert.ok(vmax > 0.1, `running at ${vmax.toFixed(2)} m/s`);
});

test('a mudflow: a cloudburst on a bare soil slope carries the earth down and lays it where the slope eases', () => {
  const w = slope('soil', 5, 10);
  const P = new PuddleField(w, 0, { open: true });
  const tops0 = Int32Array.from(P.top);
  let maxC = 0;
  for (let k = 0; k < 20; k++) {
    rainOn(w, P, 100, 60);
    for (let c = 0; c < P.depth.length; c++) if (P.depth[c] > 1e-3) maxC = Math.max(maxC, P.sed[c] / P.depth[c]);
  }
  const L = P.ledger;
  assert.ok(L.eroded > 0.5, `earth washed off: ${L.eroded.toFixed(2)} m³`);
  assert.ok(maxC > 0.2, `a mudflow (earth ${(maxC * 100).toFixed(0)} % of the flow)`);
  // where the ground went and where it came: by the voxels and what is short of a voxel (P.dz)
  const h = w.h;
  let ex = 0, em = 0, dx = 0, dm = 0;
  for (let c = 0; c < P.top.length; c++) {
    const change = ((P.top[c] - tops0[c]) / w.nx) * h - P.dz[c]; // m: + laid, − taken
    const x = (c % w.nx) * h;
    if (change < -1e-4) (ex += x * -change), (em += -change);
    if (change > 1e-4) (dx += x * change), (dm += change);
  }
  assert.ok(P.groundV > 0, `the ground changed by whole voxels (${P.groundV})`);
  assert.ok(dm > 0 && em > 0 && dx / dm < ex / em, `laid lower down (x ${(dx / dm).toFixed(1)} m) than it was taken (x ${(ex / em).toFixed(1)} m)`);
});

test('the map: where the water runs (the area draining through a cell) and the low ground a rise floods', () => {
  // a V valley falling to −x
  const nx = 20, nz = 11;
  const H = new Float32Array(nx * nz);
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) H[x + nx * z] = 0.1 * x + 0.3 * Math.abs(z - 5);
  const A = flowAccumulation(H, nx, nz, 1);
  assert.ok(A[0 + nx * 5] > 50, `the valley's mouth drains ${A[nx * 5]} m²`);
  assert.ok(A[19 + nx * 0] <= 1, 'a ridge top drains only itself');
  // a river along z = 5 at level 0.15 in a valley: a rise of 0.5 m floods the low ground beside it
  const W = new Float32Array(nx * nz).fill(NaN);
  for (let x = 0; x < nx; x++) W[x + nx * 5] = 0.1 * x + 0.05;
  const F = floodZone(H, W, nx, nz, 0.5);
  assert.ok(F[3 + nx * 4] === 1 && F[3 + nx * 6] === 1, 'its banks flood');
  assert.ok(F[3 + nx * 0] === 0, 'the valley side above stays dry');
});
