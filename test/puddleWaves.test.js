// The rain's ripples on a puddle (docs/TODO.md, rainYard 2026-12-02): they run out, reflect off the
// puddle's edge and die out in its shallows, not cut off at the edge or running on past it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepWaves, rippleSpeed, rippleDamping, WAVES } from '../src/render/puddleWaves.js';
import { PUDDLE } from '../src/sim/rainPuddles.js';

const N = 80, dx = WAVES.cell, dt = 1 / 240;
/** A square puddle of depth d with a dry rim `rim` cells wide; a drop's dimple at (cx, cz). */
function puddle(d, rim = 10, cx = 40, cz = 40) {
  const depth = new Float32Array(N * N), eta = new Float32Array(N * N), vel = new Float32Array(N * N);
  for (let z = rim; z < N - rim; z++) for (let x = rim; x < N - rim; x++) depth[x + N * z] = d;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const r2 = ((x - cx) ** 2 + (z - cz) ** 2) / 2; eta[x + N * z] = depth[x + N * z] ? -1e-3 * Math.exp(-r2) : 0; }
  return { depth, eta, vel };
}

test('a ripple runs at the short waves\' speed, slower and damped hard in the last millimetres', () => {
  assert.ok(Math.abs(rippleSpeed(0.02) - 0.23) < 1e-9);
  assert.ok(rippleSpeed(0.002) < 0.6 * rippleSpeed(0.02));
  assert.ok(rippleDamping(0.002) > 3.5 * rippleDamping(0.02), 'dies out in the shallows');
  assert.ok(WAVES.c * (1 / 120) / WAVES.cell < 0.5, 'the step stable');
});

test('it reflects off the edge: nothing past it, and it comes back in', () => {
  const P = puddle(0.02);
  const dry = (k) => !P.depth[k];
  // the ring's time to the edge (30 cells = 0.75 m at 0.23 m/s ≈ 3.3 s) and back to the middle
  let back = 0;
  for (let s = 0; s < 240 * 7; s++) {
    stepWaves(P.eta, P.vel, P.depth, N, dx, dt);
    for (let k = 0; k < N * N; k++) if (dry(k)) assert.equal(P.eta[k], 0);
  }
  // the middle stirred again by the wave come back off the walls
  for (let z = 35; z < 45; z++) for (let x = 35; x < 45; x++) back += Math.abs(P.eta[x + N * z]);
  assert.ok(back > 1e-7, `the reflection back in the middle: ${back.toExponential(2)}`);
});

test('it dies out in the shallows: the ring that reaches half a metre out is far weaker over a film than in a puddle', () => {
  const deep = puddle(0.02), shallow = puddle(0.0018);
  const ringMax = (P) => { let m = 0; for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const r = Math.hypot(x - 40, z - 40); if (r > 18 && r < 22) m = Math.max(m, Math.abs(P.eta[x + N * z])); } return m; };
  let md = 0, ms = 0;
  for (let s = 0; s < 240 * 4; s++) {
    stepWaves(deep.eta, deep.vel, deep.depth, N, dx, dt);
    stepWaves(shallow.eta, shallow.vel, shallow.depth, N, dx, dt);
    if (s % 8 === 0) (md = Math.max(md, ringMax(deep))), (ms = Math.max(ms, ringMax(shallow)));
  }
  assert.ok(ms < 0.3 * md, `${ms.toExponential(2)} at 0.5 m over a film, ${md.toExponential(2)} in a puddle`);
  assert.ok(PUDDLE.min > 0);
});

test("the rain on a pond is the pond's: no puddle sheet drawn over its columns (it flickered in the columns' squares over the pond)", async () => {
  const { puddleSheet } = await import('../src/render/rainPuddles.js');
  const nx = 6, nz = 6, n = nx * nz;
  const P = { nx, nz, h: 0.25, depth: new Float32Array(n).fill(0.004), base: new Float32Array(n).fill(0.2), sink: new Uint8Array(n) };
  for (let c = 0; c < n; c++) if (c % nx < 3) (P.sink[c] = 1), (P.base[c] = 0); // the left half a pond's (the right a bank 20 cm over it)
  const out = { pos: new Float32Array(n * 12), depth: new Float32Array(n * 4), flow: new Float32Array(n * 12), index: new Uint32Array(n * 6) };
  const S = puddleSheet(P, out);
  assert.equal(S.cells, 18, 'only the columns off the pond');
});

test("nor on the pond's margin where the rain stands at its level (it was drawn over the pond's edge in squares)", async () => {
  const { puddleSheet } = await import('../src/render/rainPuddles.js');
  const nx = 12, nz = 4, n = nx * nz;
  const P = { nx, nz, h: 0.25, depth: new Float32Array(n).fill(0.004), base: new Float32Array(n).fill(0.6), sink: new Uint8Array(n), laid: 1 };
  for (let z = 0; z < nz; z++) for (let x = 0; x < 3; x++) { P.sink[x + nx * z] = 1; P.base[x + nx * z] = 0.5; }
  // the shelf next to it at the pond's level, then the bank 20 cm higher
  for (let z = 0; z < nz; z++) for (let x = 3; x < 5; x++) P.base[x + nx * z] = 0.6;
  for (let c = 0; c < n; c++) if (c % nx >= 5) P.base[c] = 0.7;
  const out = { pos: new Float32Array(n * 12), depth: new Float32Array(n * 4), flow: new Float32Array(n * 12), index: new Uint32Array(n * 6) };
  const S = puddleSheet(P, out);
  assert.equal(S.cells, (nx - 5) * nz, 'the shelf is the pond\'s; the bank above it its own puddles');
});
