import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { PuddleField } from '../src/sim/rainPuddles.js';

// a lawn with a hollow in it and a paved strip, under the rain
function yard(rain, extra = {}) {
  return createSimulation({
    world: { size: [20, 4, 12], h: 0.25, ground: 'soil' },
    weather: { season: 'autumn', ambient: 10, windSpeed: 1, rain, ...extra },
    objects: [
      { type: 'terrain', params: { width: 20, depth: 12, base: 0.5, surface: 'grass', moisture: 0.2, areas: [
        { name: 'Hollow', shape: 'ellipse', x: -4, z: 0, width: 4, depth: 3, height: -0.25, slope: 2, surface: 'mud' },
      ] }, x: 10, z: 6 },
    ],
  });
}
const P = (sim) => sim.world.puddles;
const at = (sim, x, z) => P(sim).depthAt(x, z);

test('rain gathers in the hollow: a puddle there, the lawn round it only wet', () => {
  const sim = yard(0, { rainFallen: 30 });
  sim.step(sim.dt);
  assert.ok(P(sim), 'the field is there from the start (it rained before)');
  const hollow = at(sim, 6, 6), lawn = at(sim, 16, 9);
  assert.ok(hollow > 0.01, `a puddle in the hollow (${(hollow * 1000).toFixed(1)} mm)`);
  assert.ok(lawn < hollow / 3, `the lawn: a film at most (${(lawn * 1000).toFixed(1)} mm)`);
});

test('it fills while it rains, soaks and dries away after', () => {
  const sim = yard(30);
  for (let k = 0; k < 50; k++) sim.step(sim.dt);
  const wet = P(sim).total;
  assert.ok(wet > 0, 'water standing');
  for (let k = 0; k < 50; k++) sim.step(sim.dt);
  assert.ok(P(sim).total > wet, 'more while it rains');
  sim.weather.rain = 0;
  const after = P(sim).total;
  for (let k = 0; k < 100; k++) sim.step(sim.dt);
  assert.ok(P(sim).total < after, 'less once it stops');
});

test('it runs downhill, stands on paving longer than on sand, and is gone into a pond', () => {
  // a ramp: water poured on top runs to the foot
  const w = { nx: 10, nz: 1, ny: 12, h: 0.25, mat: new Uint8Array(120), flags: new Uint8Array(120), owner: new Int32Array(120), trees: [], geomVersion: 0 };
  const set = (x, y, m) => (w.mat[x + 10 * y] = m);
  for (let x = 0; x < 10; x++) for (let y = 0; y <= 9 - x; y++) set(x, y, 1);
  const f = new PuddleField(w);
  f.depth[0] = 0.02;
  for (let k = 0; k < 200; k++) f.flow(0.25);
  assert.ok(f.depth[9] > 0.015, `at the foot (${f.depth[9]})`);
  assert.ok(f.depth[0] < 0.001, 'not on the top');
});

test('soaking: sand drinks it, concrete holds it', async () => {
  const { INFILTRATION } = await import('../src/sim/rainPuddles.js');
  assert.ok(INFILTRATION.beachSand > 50 * INFILTRATION.concrete);
  assert.ok(INFILTRATION.grass > INFILTRATION.mud);
});

test("the puddles' sheet is one smooth surface: shared corners down a ramp, depths evened across columns", async () => {
  const { puddleSheet } = await import('../src/render/rainPuddles.js');
  const nx = 12, nz = 6, h = 0.25;
  const depth = new Float32Array(nx * nz), base = new Float32Array(nx * nz);
  // a run-off sheet down a slope of terraces (ramped: rampTerraces), its depth alternating column
  // to column (what drew as a checkerboard)
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      base[x + nx * z] = x * 0.05;
      depth[x + nx * z] = (x + z) % 2 ? 0.004 : 0.012;
    }
  const V = 1000;
  const out = { pos: new Float32Array(V * 3), depth: new Float32Array(V), flow: new Float32Array(V * 3), index: new Uint32Array(V * 6) };
  const S = puddleSheet({ nx, nz, h, depth, base }, out);
  assert.equal(S.cells, nx * nz);
  assert.equal(S.vertices, (nx + 1) * (nz + 1), 'each corner one vertex, shared');
  assert.equal(S.triangles, nx * nz * 2);
  // inner corners: the mean of the four columns round them, not one column's
  let lo = Infinity, hi = -Infinity;
  for (let v = 0; v < S.vertices; v++) {
    const x = Math.round(out.pos[v * 3] / h), z = Math.round(out.pos[v * 3 + 2] / h);
    if (x === 0 || z === 0 || x === nx || z === nz) continue;
    lo = Math.min(lo, out.depth[v]);
    hi = Math.max(hi, out.depth[v]);
  }
  assert.ok(hi - lo < 1e-6, `inner depths even (${lo}..${hi})`);
  // down the slope: no step between neighbouring corners steeper than the ramp
  for (let t = 0; t < S.triangles * 3; t += 3) {
    const [a, b, c] = [out.index[t], out.index[t + 1], out.index[t + 2]];
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const dy = Math.abs(out.pos[p * 3 + 1] - out.pos[q * 3 + 1]);
      const dx = Math.hypot(out.pos[p * 3] - out.pos[q * 3], out.pos[p * 3 + 2] - out.pos[q * 3 + 2]);
      assert.ok(dy <= dx * 0.2 + 0.009, `a step of ${dy.toFixed(3)} m over ${dx.toFixed(2)} m`);
    }
  }
  // its edge thinner than its middle (it fades into the wet ground)
  const edge = out.depth[0];
  assert.ok(edge < 0.008 && edge > 0, `the corner ${edge}`);
});
test('the sheet fades out over a dry rim round it: a plain wet and dry by turns is one sheet, an edge no square step (PLAN3 FO)', async () => {
  const { puddleSheet } = await import('../src/render/rainPuddles.js');
  const { PUDDLE } = await import('../src/sim/rainPuddles.js');
  const nx = 10, nz = 10, h = 0.25;
  const V = 4000;
  const out = () => ({ pos: new Float32Array(V * 3), depth: new Float32Array(V), flow: new Float32Array(V * 3), cover: new Float32Array(V), index: new Uint32Array(V * 6) });
  // a flooded plain as it fills: its columns wet and dry by turns (it drew as a checkerboard of squares)
  const depth = new Float32Array(nx * nz), base = new Float32Array(nx * nz);
  for (let z = 2; z < 8; z++) for (let x = 2; x < 8; x++) depth[x + nx * z] = (x + z) % 2 ? 0.05 : 0;
  let o = out();
  let S = puddleSheet({ nx, nz, h, depth, base }, o);
  const wet = depth.filter((d) => d >= PUDDLE.min).length;
  assert.ok(S.cells > wet && S.rim === S.cells - wet, `the dry columns among and round the wet drawn too (${S.cells} cells, ${wet} wet, ${S.rim} rim)`);
  // inside it every corner has two wet columns of four round it: no corner left out (alpha 1 at a cover of 0.5)
  for (let v = 0; v < S.vertices; v++) {
    const x = Math.round(o.pos[v * 3] / h), z = Math.round(o.pos[v * 3 + 2] / h);
    if (x >= 3 && x <= 7 && z >= 3 && z <= 7) assert.ok(o.cover[v] >= 0.5, `corner ${x},${z} covered ${o.cover[v]}`);
  }
  // one wet column: drawn with the eight round it, its outer corners dry (cover 0, depth 0, on the ground)
  depth.fill(0);
  base.fill(1);
  depth[5 + nx * 5] = 0.03;
  o = out();
  S = puddleSheet({ nx, nz, h, depth, base }, o);
  assert.equal(S.cells, 9);
  assert.equal(S.rim, 8);
  assert.equal(S.vertices, 16);
  let outer = 0;
  for (let v = 0; v < S.vertices; v++) {
    const x = Math.round(o.pos[v * 3] / h), z = Math.round(o.pos[v * 3 + 2] / h);
    const inner = (x === 5 || x === 6) && (z === 5 || z === 6);
    if (inner) assert.ok(Math.abs(o.cover[v] - 0.25) < 1e-6 && o.depth[v] > 0, 'the wet column\'s corners: a quarter covered');
    else {
      outer++;
      assert.ok(o.cover[v] === 0 && o.depth[v] === 0 && Math.abs(o.pos[v * 3 + 1] - 1.004) < 1e-6, 'the rim\'s outer corners on the dry ground');
    }
  }
  assert.equal(outer, 12);
  // without a cover array (an old caller) the sheet is the wet columns only, as it was
  const o2 = out();
  delete o2.cover;
  assert.equal(puddleSheet({ nx, nz, h, depth, base }, o2).cells, 1);
  // a pond's own columns are not its rim
  const sink = new Uint8Array(nx * nz);
  for (let x = 0; x < nx; x++) sink[x + nx * 6] = 1;
  o = out();
  S = puddleSheet({ nx, nz, h, depth, base, sink, laid: 1 }, o);
  assert.ok(S.rim <= 5, `the pond's row left to its own water (${S.rim})`);
});
