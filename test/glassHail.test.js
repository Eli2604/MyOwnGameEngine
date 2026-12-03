import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GLASS_RAIN, updateGlassRain } from '../src/render/glassRain.js';
import { HailRenderer, hailShare, HAIL_MELT } from '../src/render/hail.js';
import { paintDents, dentUniforms, DENT_RES } from '../src/render/hailDents.js';
import { hailstone } from '../src/sim/ballistics.js';

// PLAN3 phase DM: glass and hail (branch glassHail)

test('rain on car glass: clear beads, smooth tilts, mipmapped (not a crazed, milky pane)', () => {
  for (let k = 0; k < 40; k++) updateGlassRain(0.25, { rain: 12, windSpeed: 3, ambient: 11 });
  const t = GLASS_RAIN.tex;
  assert.equal(t.image.width, 512);
  assert.ok(t.generateMipmaps && t.minFilter !== 1006, 'mipmapped: at a distance the beads come to their mean');
  const D = t.image.data;
  let wet = 0, maxTilt = 0, n = 0;
  for (let k = 0; k < D.length; k += 4) {
    n++;
    if (D[k + 2] > 0) wet++;
    maxTilt = Math.max(maxTilt, Math.abs(D[k] - 128), Math.abs(D[k + 1] - 128));
  }
  assert.ok(wet > 0 && wet / n < 0.8, `beads on ${((100 * wet) / n).toFixed(0)}% of the tile`);
  // (a bead's tilt to 0.8 at its rim: never the clamped 0/255 texels that glittered)
  assert.ok(maxTilt <= 103, `tilt ${maxTilt}`);
});

test('hail drawn: white balls of a spread of sizes at their own terminal speeds, bouncing, lying, melting', () => {
  const R = new HailRenderer({ add() {} }, 3000);
  const nx = 80, nz = 80, h = 0.25;
  const mat = new Uint8Array(nx * 2 * nz).fill(0);
  const w = { h, nx, ny: 2, nz, colTop: new Int16Array(nx * nz).fill(0), mat, idx: (x, y, z) => x + nx * (y + 2 * z), hailNow: { rate: 10, size: 0.05, max: 10 } };
  const weather = { ambient: 22, sunshine: 0.1, windSpeed: 0, windDir: 0 };
  const eye = [10, 1.7, 10];
  const t0 = performance.now();
  for (let k = 0; k < 60 * 20; k++) R.update(1 / 60, w, weather, eye);
  const ms = (performance.now() - t0) / 1200;
  const lying = R.s.filter((s) => s.rest > 0), falling = R.s.filter((s) => !(s.rest > 0) && !s.bounces);
  assert.ok(lying.length > 50, `${lying.length} lying after 20 s`);
  assert.ok(falling.length > 5, `${falling.length} falling`);
  // sizes: none over the storm's, most smaller
  const D = falling.map((s) => s.r * 2); // (the lying are melting)
  assert.ok(Math.max(...D) <= 0.05 + 1e-9 && Math.min(...D) >= 0.05 * hailShare(0) - 0.004);
  // each falls at its own terminal velocity
  for (const s of falling.slice(0, 20)) {
    const v = hailstone(s.r * 2).v;
    assert.ok(-s.v[1] > 0.85 * v && -s.v[1] < 1.15 * v, `${(-s.v[1]).toFixed(1)} vs ${v.toFixed(1)} m/s`);
  }
  // melting: a golf ball at 22 °C gone in a couple of minutes
  assert.ok(0.025 / (HAIL_MELT * 22) < 180);
  console.log(`  hail drawn: ${R.s.length} (${lying.length} lying), ${ms.toFixed(3)} ms a frame`);
  assert.ok(ms < 3, `${ms} ms a frame`);
  // off a hard face they bounce
  const B = new HailRenderer({ add() {} }, 500);
  B.surface = () => [0, 'concrete'];
  B.update(1 / 60, w, weather, eye);
  let bounced = 0;
  for (let k = 0; k < 120; k++) {
    B.update(1 / 60, w, weather, eye);
    bounced = Math.max(bounced, B.s.filter((s) => s.bounces > 0).length);
  }
  assert.ok(bounced > 0, 'some bounced off the concrete');
});

test('hail dents on a car: a height map of bowls over its plan, nothing elsewhere', () => {
  const U = dentUniforms();
  const n = paintDents(U, [{ at: [0.5, 1.45, 0.2], r: 0.07, depth: 0.007 }, { at: [-1.2, 1.2, -0.4], r: 0.07, depth: 0.007 }], { L: 4.2, W: 1.8 });
  assert.equal(n, 2);
  assert.equal(U.uDentOn.value, 1);
  const D = U.uDentMap.value.image.data;
  const [NX] = DENT_RES;
  const at = (u, v) => D[Math.floor(((u + 2.1) / 4.2) * NX) + NX * Math.floor(((v + 0.9) / 1.8) * DENT_RES[1])];
  assert.ok(at(0.5, 0.2) > 50, `deepest at its middle: ${at(0.5, 0.2)}`);
  assert.equal(at(1.5, -0.6), 0);
  paintDents(U, [], { L: 4.2, W: 1.8 });
  assert.equal(U.uDentOn.value, 0);
});

test('hail on the yard: cars dented in their frame, tiles cracked and drawn, panes chipped', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { SCENARIOS, cloneScene } = await import('../src/scenarios.js');
  const sim = createSimulation(cloneScene(SCENARIOS.hailstorm));
  const w = sim.world;
  for (let t = 0; t < 14; t += sim.dt) sim.step(sim.dt);
  const dents = w.cars.flatMap((c) => (Array.isArray(c.dents) ? c.dents.map((d) => [c, d]) : []));
  assert.ok(dents.length > 0, 'dents');
  for (const [c, d] of dents) assert.ok(Math.abs(d.at[0]) <= (c.spec?.L ?? 4.5) / 2 && Math.abs(d.at[2]) <= (c.spec?.W ?? 1.9) / 2);
  assert.ok((w.decals ?? []).some((d) => d.kind === 'crack'), 'cracks drawn on the tiles');
});
