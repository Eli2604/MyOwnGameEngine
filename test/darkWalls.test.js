// WP-DARKWALLS (round 263): the irradiance probes' weighted lookup (high, ultra) on a closed building's outer wall. The
// harbour's terminal drew near black at high (blue-grey at medium): the reflection's occlusion was the probes' visibility
// toward the reflection alone (a wall seen from above reflects the lit ground: a third of the sky's reflection kept even in
// the open; a bare metal, all reflection, near black), and where every probe of the eight was skipped (inside a solid, past
// a wall) the renormalised skipped probes (no harmonics, no visibility) were used as they were. Now the occlusion is never
// under the irradiance ratio toward the reflection, and the hardware trilinear (the medium tier's) is mixed in where the
// weighted lookup has next to nothing left (src/files/rules/probeGI.json look.good; render/probeGI.js PROBE_GI_PARS,
// lookupWeights, probeSpecOcc). A closed building's inside stays dark.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planProbes, traceCellVoxels, TraceGridBuilder, ProbeTracer, openSH, fibonacciSphere, shIrradiance, PROBE_FLOATS } from '../src/render/probeTrace.js';
import { PROBE_GI, PROBE_GI_PARS, lookupWeights, probeSpecOcc, seeThroughWeights } from '../src/render/probeGI.js';
import { MAT } from '../src/sim/materials.js';

// a 48 x 20 x 40 m field of 1 m voxels (the harbour's grid): a concrete ground two deep, a closed hollow building
// 20 x 9 x 14 m on it, its walls and roof a metre thick, no door, no window; the probes at the high tier's numbers
const B = { x0: 14, x1: 34, y0: 2, y1: 11, z0: 13, z1: 27 };
function traced() {
  const nx = 48, ny = 20, nz = 40, h = 1;
  const mat = new Uint8Array(nx * ny * nz), solids = [];
  const set = (x, y, z) => {
    const i = x + nx * (y + ny * z);
    if (!mat[i]) solids.push(i);
    mat[i] = MAT.concrete ?? 1;
  };
  for (let x = 0; x < nx; x++) for (let z = 0; z < nz; z++) for (let y = 0; y < 2; y++) set(x, y, z);
  for (let x = B.x0; x < B.x1; x++)
    for (let y = B.y0; y < B.y1; y++)
      for (let z = B.z0; z < B.z1; z++) if (x === B.x0 || x === B.x1 - 1 || y === B.y1 - 1 || z === B.z0 || z === B.z1 - 1) set(x, y, z);
  const tier = PROBE_GI.tiers.high;
  const probes = planProbes([nx, ny, nz], 4, 1e9); // (the harbour's 240 × 46 × 140 m at the high tier's maxProbes: about 4 m)
  const f = traceCellVoxels([nx, ny, nz], h, Math.min(...probes.spacing), PROBE_GI.trace.div, PROBE_GI.trace.maxCells);
  const gb = new TraceGridBuilder({ nx, ny, nz, h, mat, tint: null, solids, solidCount: solids.length }, f, seeThroughWeights(), () => [0.6, 0.6, 0.6]);
  gb.step();
  const tr = new ProbeTracer();
  tr.setup(probes, { rays: tier.rays, reach: tier.reach, sunReach: tier.sunReach }, { ...PROBE_GI.trace, lights: PROBE_GI.lights });
  tr.setGrid(gb.result(), {});
  const env = { sun: [0, 0, 0], sunDir: [0, 1, 0], sky: [1, 1, 1], ground: [0.3, 0.3, 0.3] }; // (overcast: the ambient all of it)
  tr.setEnv(env, true);
  const res = probes.res, P = res[0] * res[1] * res[2];
  const sh = new Float32Array(P * PROBE_FLOATS), valid = new Uint8Array(P);
  for (let k = 0; k < 100; k++) {
    const r = tr.tick(P, [0, 0, 0]);
    if (!r) break;
    r.idx.forEach((i, j) => {
      sh.set(r.sh.subarray(j * PROBE_FLOATS, (j + 1) * PROBE_FLOATS), i * PROBE_FLOATS);
      valid[i] = r.valid[j];
    });
    if (!r.left) break;
  }
  return { probes, res, sh, valid, open: openSH(fibonacciSphere(tier.rays), env) };
}

/** The weighted lookup at p on the normal n, the reflection rd, as the GLSL has it (the red channel). */
function look(S, p, n, rd) {
  const { probes, res, sh, valid, open } = S;
  const L = lookupWeights(p, n, probes.spacing, res, (i) => !!valid[i], PROBE_GI.look.normalOffset, (i) => [sh[i * PROBE_FLOATS + 16], sh[i * PROBE_FLOATS + 17], sh[i * PROBE_FLOATS + 18]], PROBE_GI.look.leak);
  const acc = new Float64Array(PROBE_FLOATS);
  L.idx.forEach((i, k) => {
    for (let q = 0; q < PROBE_FLOATS; q++) acc[q] += L.w[k] * sh[i * PROBE_FLOATS + q];
  });
  const fac = Math.max(0, shIrradiance(acc, 0, ...n)) / shIrradiance(open, 0, ...n);
  const vis = shIrradiance(acc, 12, ...rd);
  const ratio = Math.max(0, shIrradiance(acc, 0, ...rd)) / shIrradiance(open, 0, ...rd);
  return { L, fac, visOnly: Math.min(1, Math.max(0, vis / Math.PI)), so: probeSpecOcc(vis, ratio) };
}

test('the lookup point moves out along the normal: a wall facing +z weighs the probes in front of it', () => {
  const sp = [4, 4, 4], res = [12, 5, 10];
  const p = [21.3, 6, 27];
  const L = lookupWeights(p, [0, 0, 1], sp, res, () => true, PROBE_GI.look.normalOffset);
  const front = L.idx.reduce((a, i, k) => a + ((Math.floor(i / (res[0] * res[1])) + 0.5) * sp[2] > p[2] ? L.w[k] : 0), 0);
  assert.ok(front > 0.6, `the probes in front of the wall: ${front.toFixed(3)} of the weight`);
  const back = lookupWeights(p, [0, 0, -1], sp, res, () => true, PROBE_GI.look.normalOffset);
  const behind = back.idx.reduce((a, i, k) => a + ((Math.floor(i / (res[0] * res[1])) + 0.5) * sp[2] < p[2] ? back.w[k] : 0), 0);
  assert.ok(behind > 0.6, `the normal turned: the probes behind (${behind.toFixed(3)})`);
});

test('every probe of the eight skipped: the weighted lookup gives way to the hardware trilinear; none skipped: the weighted alone', () => {
  const sp = [2, 2, 2], res = [8, 4, 8];
  const p = [4.6, 4, 5.4];
  const none = lookupWeights(p, [0, 1, 0], sp, res, () => false, 0.5);
  assert.ok(none.share < PROBE_GI.look.good[0], `the share left: ${none.share}`);
  assert.equal(none.good, 0, 'the hardware trilinear only');
  const all = lookupWeights(p, [0, 1, 0], sp, res, () => true, 0.5);
  assert.equal(all.share, 1);
  assert.equal(all.good, 1, 'the weighted alone');
  const one = lookupWeights(p, [0, 1, 0], sp, res, (i) => i === none.idx[7], 0.5);
  assert.ok(one.share > 0 && one.share < 1 && one.good >= 0 && one.good <= 1, 'one left: between');
  assert.ok(PROBE_GI.look.good[0] < PROBE_GI.look.good[1], 'the rules: a ramp');
  // the GLSL: the share before the skips summed, the ramp from the rules, the trilinear mixed in under it
  assert.match(PROBE_GI_PARS, /wbase \+= w;/);
  assert.match(PROBE_GI_PARS, /good = smoothstep\( PROBE_GI_GOOD_LO, PROBE_GI_GOOD_HI, wsum \/ max\( wbase, 1e-6 \) \);/);
  assert.ok(PROBE_GI_PARS.includes(`#define PROBE_GI_GOOD_LO ${PROBE_GI.look.good[0]}`) && PROBE_GI_PARS.includes(`#define PROBE_GI_GOOD_HI ${PROBE_GI.look.good[1]}`));
  assert.match(PROBE_GI_PARS, /r = mix\( texture\( atlas, vec3\( uvw\.xy, zb \/ depth \) \), r, good \);/);
});

test("the reflection's occlusion: the visibility, never under the irradiance ratio toward the reflection", () => {
  assert.equal(probeSpecOcc(Math.PI, 0), 1, 'the open sky');
  assert.equal(probeSpecOcc(0.3 * Math.PI, 1.4), 1, 'the lit ground in the reflection: not dark');
  assert.ok(Math.abs(probeSpecOcc(0, 0.2) - 0.2) < 1e-9, 'under an eave: dark as the eave');
  assert.equal(probeSpecOcc(0, 0), 0);
  assert.match(PROBE_GI_PARS, /float sw = clamp\( max\( probeGIE\( v, rd \) \* 0\.31831, dot\( er, vec3\( 0\.2126, 0\.7152, 0\.0722 \) \) \), 0\.0, 1\.0 \);/);
  assert.match(PROBE_GI_PARS, /so = mix\( so, sw, good \);/);
});

test("a closed building's outer wall gets the open air's light at high; its inside stays dark", () => {
  const S = traced();
  for (const y of [3.5, 6, 9])
    for (const x of [17.3, 23.9, 29.1]) {
      const r = look(S, [x, y, B.z1], [0, 0, 1], [0, -0.6, 0.8]); // (the south wall seen from above: its reflection goes down and out)
      assert.ok(r.L.good === 1, `the weighted lookup at ${x}, ${y}: ${r.L.share.toFixed(3)} of its weight left`);
      assert.ok(r.fac > 0.9, `the ambient's factor at ${x}, ${y}: ${r.fac.toFixed(3)}`);
      assert.ok(r.so > 0.95, `the reflection kept at ${x}, ${y}: ${r.so.toFixed(3)}`);
      assert.ok(r.visOnly < 0.7, `(the visibility alone, as it was: ${r.visOnly.toFixed(3)})`);
    }
  for (const x of [17.3, 23.9, 29.1]) {
    const r = look(S, [x, B.y0, 20.2], [0, 1, 0], [0, 0.6, 0.8]);
    assert.ok(r.fac < 0.35, `the floor inside at ${x}: ${r.fac.toFixed(3)}`);
    assert.ok(r.so < 0.4, `its reflection inside at ${x}: ${r.so.toFixed(3)}`);
  }
  const roof = look(S, [24, B.y1, 20], [0, 1, 0], [0, 0.6, 0.8]);
  assert.ok(roof.fac > 0.85 && roof.so > 0.95, `the roof: ${roof.fac.toFixed(3)}, ${roof.so.toFixed(3)}`);
});
