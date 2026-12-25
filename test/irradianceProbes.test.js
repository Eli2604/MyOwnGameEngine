// FEAT-343 (the AAA roadmap's A4): the voxel irradiance probes. The harmonics, a probe in the open, under a roof and
// inside a solid, the lookup's weights, the update's budget, the tier table, and the one shared chunk in every lit
// family's shader (render/probeTrace.js, render/probeGI.js, src/files/rules/probeGI.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  fibonacciSphere,
  shAdd,
  shIrradiance,
  planProbes,
  traceCellVoxels,
  TraceGridBuilder,
  traceProbe,
  openSH,
  ProbeTracer,
  changedCells,
  dilateInvalid,
  columnTops,
  PROBE_FLOATS,
  INVALID_BIAS,
} from '../src/render/probeTrace.js';
import { PROBE_GI, PROBE_TIERS, PROBE_GI_INSTALLED, PROBE_GI_PARS, PROBE_GI_APPLY, ProbeGI, installProbeGI, lookupWeights, atlasSize, atlasTexel, writeHeader, writeProbe, envMoved, probeEnv, seeThroughWeights } from '../src/render/probeGI.js';
import { QUALITY_LEVELS, QUALITY_PRESETS } from '../src/render/quality.js';
import { MAT } from '../src/sim/materials.js';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} ${a} vs ${b}`);

test('the harmonics: a uniform sky gives πL on every normal; a sky above only gives πL up and nothing down', () => {
  const dirs = fibonacciSphere(256);
  for (let i = 0; i < 256; i++) near(Math.hypot(dirs[i * 3], dirs[i * 3 + 1], dirs[i * 3 + 2]), 1, 1e-5, 'unit');
  const all = new Float32Array(4), up = new Float32Array(4);
  const w = (4 * Math.PI) / 256;
  for (let i = 0; i < 256; i++) {
    const [x, y, z] = [dirs[i * 3], dirs[i * 3 + 1], dirs[i * 3 + 2]];
    shAdd(all, 0, 2, x, y, z, w);
    shAdd(up, 0, y > 0 ? 2 : 0, x, y, z, w);
  }
  for (const n of [[0, 1, 0], [1, 0, 0], [0, 0, -1], [0, -1, 0]]) near(shIrradiance(all, 0, ...n), 2 * Math.PI, 0.02, 'uniform');
  near(shIrradiance(up, 0, 0, 1, 0), 2 * Math.PI, 0.05, 'up');
  near(shIrradiance(up, 0, 0, -1, 0), 0, 0.05, 'down');
  near(shIrradiance(up, 0, 1, 0, 0), Math.PI, 0.05, 'side: half');
});

// a 32 x 12 x 32 m field of 0.5 m voxels: grass two voxels deep, a house (walls, a door, a roof) in the middle, a block of stone
function field() {
  const nx = 64, ny = 24, nz = 64, h = 0.5;
  const mat = new Uint8Array(nx * ny * nz), tint = new Uint8Array(mat.length * 3);
  const solids = [];
  const set = (x, y, z, c, m = MAT.stone ?? 1) => {
    const i = x + nx * (y + ny * z);
    if (!mat[i]) solids.push(i);
    mat[i] = m;
    tint.set(c, i * 3);
  };
  for (let x = 0; x < nx; x++) for (let z = 0; z < nz; z++) for (const y of [0, 1]) set(x, y, z, [60, 110, 40]);
  for (let x = 20; x < 44; x++)
    for (let z = 20; z < 44; z++)
      for (let y = 2; y < 10; y++) {
        const wall = x === 20 || x === 43 || z === 20 || z === 43;
        if ((wall && !(z === 20 && x > 29 && x < 34 && y < 7)) || y === 9) set(x, y, z, [200, 190, 170]);
      }
  for (let x = 4; x < 10; x++) for (let z = 50; z < 56; z++) for (let y = 2; y < 8; y++) set(x, y, z, [128, 128, 128]);
  return { nx, ny, nz, h, mat, tint, solids: Int32Array.from(solids), solidCount: solids.length, size: [nx * h, ny * h, nz * h], geomVersion: 1 };
}
const ENV = { sun: [2.4, 2.3, 2.1], sunDir: [0.42, 0.8, 0.43], sky: [0.95, 1, 1.05], ground: [0.07, 0.05, 0.03] };
function grid(w, spacing = 2) {
  const f = traceCellVoxels([w.nx, w.ny, w.nz], w.h, spacing, PROBE_GI.trace.div, PROBE_GI.trace.maxCells);
  const b = new TraceGridBuilder(w, f, seeThroughWeights(), () => [0.5, 0.5, 0.5]);
  // (built in slices as the page does)
  let n = 0;
  while (!b.step(5000)) n++;
  assert.ok(n > 0, 'more than one slice');
  const G = b.result();
  columnTops(G, PROBE_GI.trace.invalid);
  return G;
}

test('a probe in the open field, under the roof, inside a solid', () => {
  const w = field();
  const G = grid(w);
  assert.equal(G.cs, 0.5);
  const dirs = fibonacciSphere(64);
  const open = openSH(dirs, ENV);
  const opt = { reachCells: 40 / G.cs, sunCells: 24 / G.cs, stop: 0.03, openUnder: 0.3, invalid: 0.5 };
  const out = new Float32Array(PROBE_FLOATS);
  const ratio = (n) => [0, 4, 8].map((o) => shIrradiance(out, o, ...n) / shIrradiance(open, o, ...n));
  const vis = (n) => shIrradiance(out, 12, ...n) / Math.PI;
  // the open field: the sky as open, the walls lit by the sunlit grass (more than the hemisphere's dark ground), green
  assert.equal(traceProbe(G, 5, 2, 5, dirs, ENV, opt, out), true);
  const upO = ratio([0, 1, 0]), sideO = ratio([1, 0, 0]);
  assert.ok(upO.every((r) => r > 0.8 && r < 1.2), `open up ${upO}`);
  assert.ok(sideO[1] > 1.2, `open side: the ground's bounce ${sideO}`);
  assert.ok(sideO[1] > sideO[2], "the grass's bounce: green");
  near(vis([0, 1, 0]), 1, 0.08, 'open: the sky seen');
  // under the roof (inside the house, the door to the south): dark, the sky not seen above
  assert.equal(traceProbe(G, 16, 2, 16, dirs, ENV, opt, out), true);
  const upI = ratio([0, 1, 0]);
  assert.ok(upI.every((r) => r < 0.3), `under the roof up ${upI}`);
  assert.ok(vis([0, 1, 0]) < 0.15, 'no sky overhead');
  assert.ok(ratio([1, 0, 0])[1] < sideO[1] * 0.4, 'darker on the walls too');
  // inside the block of stone: flagged, nothing but the flag
  assert.equal(traceProbe(G, 3.5, 2, 26.5, dirs, ENV, opt, out), false);
  assert.equal(out[12], INVALID_BIAS);
  assert.ok(out.slice(0, 12).every((v) => v === 0));
});

test('the lookup weights: trilinear × facing, a probe inside a solid all but skipped', () => {
  const sp = [2, 2, 2], res = [8, 4, 8];
  // a point on a floor facing up, between four probes below it and four above
  const p = [4.6, 4, 5.4];
  const all = lookupWeights(p, [0, 1, 0], sp, res, () => true, 0);
  near(all.w.reduce((a, b) => a + b, 0), 1, 1e-6, 'sum');
  const above = all.idx.map((i, k) => [Math.floor(i / 8) % 4, all.w[k]]);
  const wy = (y) => above.filter(([iy]) => iy === y).reduce((a, [, w]) => a + w, 0);
  assert.ok(wy(2) > wy(1), 'the probes it faces (above) weigh more');
  // one of them inside a solid: its weight near nothing, the others take it
  const bad = all.idx[all.w.indexOf(Math.max(...all.w))];
  const skip = lookupWeights(p, [0, 1, 0], sp, res, (i) => i !== bad, 0);
  assert.ok(skip.w[skip.idx.indexOf(bad)] < all.w[all.idx.indexOf(bad)] / 100, 'the one in a solid');
  near(skip.w.reduce((a, b) => a + b, 0), 1, 1e-6, 'renormalised');
  // the GLSL does the same: facing squared + 0.05, an invalid probe × 1e-4, flagged by the bias
  assert.match(PROBE_GI_PARS, /w \*= bf \* bf \+ 0\.05;/);
  assert.match(PROBE_GI_PARS, /w \*= 1e-4;/);
  assert.match(PROBE_GI_PARS, /pv\.x > 5\.0/);
  assert.ok(4 * Math.PI * 0.282095 < 5 && INVALID_BIAS > 5, 'a valid visibility under the GLSL threshold 5 (at most 3.55), a flagged one over it');
});

test('a probe inside a solid filled from its neighbours (the hardware path)', () => {
  const res = [5, 2, 2];
  const sh = new Float32Array(20 * PROBE_FLOATS);
  const valid = new Uint8Array(20).fill(1);
  for (let i = 0; i < 20; i++) sh[i * PROBE_FLOATS] = i;
  valid[6] = 0;
  sh[6 * PROBE_FLOATS] = 0;
  assert.equal(dilateInvalid(sh, valid, res, [6]), 1);
  // (its neighbours: x 5 and 7, y 1 (it is on the top row), z 16): their mean
  const nb = [5, 7, 1, 16];
  near(sh[6 * PROBE_FLOATS], nb.reduce((a, b) => a + b, 0) / nb.length, 1e-5);
});

test('the update budget: the nearest dirty probes first, so many a tick; a voxel changed dirties only those near it', () => {
  const w = field();
  const G = grid(w);
  const probes = planProbes(w.size, 2, 1e6);
  assert.deepEqual(probes.res, [16, 6, 16]);
  const T = new ProbeTracer();
  T.setup(probes, { rays: 16, reach: 24, sunReach: 12 }, PROBE_GI.trace);
  T.setGrid(G);
  T.setEnv(ENV);
  const P = 16 * 6 * 16;
  assert.equal(T.ndirty, P);
  const r = T.tick(40, [1, 1, 1]);
  assert.equal(r.idx.length, 40);
  assert.equal(r.sh.length, 40 * PROBE_FLOATS);
  assert.equal(T.ndirty, P - 40);
  assert.equal(r.idx[0], 0, 'the nearest the camera first');
  // all of them traced in budgets
  let n = 40;
  for (let k = 0; k < 100 && T.ndirty; k++) n += T.tick(64, [1, 1, 1]).idx.length;
  assert.equal(n, P);
  assert.equal(T.tick(64, [1, 1, 1]), null, 'nothing left');
  // a wall knocked through: only the probes within reach traced again
  const w2 = field();
  for (let k = 0; k < w2.solidCount; k++) {
    const i = w2.solids[k];
    const x = i % w2.nx, y = ((i - x) / w2.nx) % w2.ny, z = Math.floor(i / (w2.nx * w2.ny));
    if (x === 43 && z > 28 && z < 34 && y >= 2 && y < 7) w2.mat[i] = 0;
  }
  const G2 = grid(w2);
  assert.ok(changedCells(G, G2).length > 0);
  const k = T.setGrid(G2, { dirtyReach: 4, dirtyAll: 1e6 });
  assert.ok(k > 0 && k < P / 3, `${k} of ${P}`);
  // the sun moved past its step: all of them
  const unit = (v) => v.map((x) => x / Math.hypot(...v));
  const E1 = { ...ENV, sunDir: unit(ENV.sunDir) };
  assert.equal(envMoved(E1, { ...ENV, sunDir: unit([0.42, 0.79, 0.44]) }), false, 'a small step: kept');
  assert.equal(envMoved(E1, { ...ENV, sunDir: unit([0.6, 0.6, 0.53]) }), true);
  T.setEnv(ENV);
  assert.equal(T.ndirty, P);
});

test("the probes in the page (no worker): a budget a frame, the texture's header on once filled, the old ambient off-tier", () => {
  const scene = new THREE.Scene();
  const gi = new ProbeGI(scene, { worker: false });
  assert.ok(scene.children.includes(gi.grid) && gi.grid.isLightProbeGrid && gi.grid.isLight && gi.grid.texture);
  const H = (x) => {
    const t = atlasTexel(gi.res, x, 0, atlasSize(gi.res)[2] - 1);
    return [0, 1, 2, 3].map((c) => THREE.DataUtils.fromHalfFloat(gi.data[t + c]));
  };
  assert.equal(H(3)[0], 0, 'off until a world and a tier');
  const tier = { ...PROBE_TIERS.low, budget: 20, rays: 16 };
  gi.setTier(tier);
  gi.setWorld(field());
  assert.deepEqual(gi.res, planProbes(gi.world.size, tier.spacing, tier.maxProbes).res);
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(4, 8, 4);
  const hemi = new THREE.HemisphereLight(0xdfeeff, 0x4a3f30, 1.1);
  const camera = new THREE.PerspectiveCamera();
  const view = { sun, hemi, camera, root: null };
  gi.update(view);
  assert.equal(H(3)[0], 1, 'on, every probe the open sky until traced');
  assert.equal(H(3)[1], 0, 'low: hardware trilinear');
  // (a probe far from the camera not traced yet: the open sky's light, the old ambient)
  const last = gi.valid.length - 1, [rx, ry] = gi.res, lz = Math.floor(last / (rx * ry));
  const t = atlasTexel(gi.res, last % rx, Math.floor(last / rx) % ry, 1 + lz);
  near(THREE.DataUtils.fromHalfFloat(gi.data[t]), gi.open[0], 2e-3, 'open sky R');
  for (let k = 0; k < 4; k++) gi.update(view);
  assert.ok(gi.stats.traced > 0 && gi.stats.traced <= 20 * 4 * 2, `traced ${gi.stats.traced}`);
  const before = gi.stats.traced;
  gi.update(view);
  assert.ok(gi.stats.traced - before <= 20, 'no more than the budget a frame');
  // the lowest: off, a small texture, nothing traced; the grid still in the scene (no compile)
  gi.setTier(PROBE_TIERS.lowest);
  assert.equal(H(3)[0], 0);
  assert.deepEqual(gi.res, [5, 2, 2]);
  const t0 = gi.stats.traced;
  gi.update(view);
  assert.equal(gi.stats.traced, t0);
  assert.ok(scene.children.includes(gi.grid));
  // the WebGPU path: not in the scene at all
  const s2 = new THREE.Scene();
  new ProbeGI(s2, { off: true, worker: false });
  assert.equal(s2.children.length, 0);
  gi.dispose();
});

test('the atlas: four pages with their padding, the header last', () => {
  const res = [5, 3, 4];
  assert.deepEqual(atlasSize(res), [5, 3, 4 * 6 + 1]);
  const data = new Uint16Array(5 * 3 * 25 * 4);
  const sh = new Float32Array(PROBE_FLOATS).map((_, k) => k + 1);
  sh[12] = 2; // (a visibility's first harmonic: at most 3.55)
  writeProbe(data, res, 2 + 5 * (1 + 3 * 0), sh, 0, 1); // (x 2, y 1, z 0)
  const at = (x, y, s, c) => THREE.DataUtils.fromHalfFloat(data[atlasTexel(res, x, y, s) + c]);
  assert.equal(at(2, 1, 1, 0), 1, 'R page, its first data slice');
  assert.equal(at(2, 1, 0, 0), 1, 'and its padding');
  assert.equal(at(2, 1, 6 + 1, 0), 5, 'G page');
  assert.equal(at(2, 1, 18 + 1, 0), 2, 'the visibility');
  writeProbe(data, res, 2 + 5 * 1, sh, 0, 0);
  assert.equal(at(2, 1, 18 + 1, 0), 2 + INVALID_BIAS, 'inside a solid: flagged');
  writeHeader(data, res, new Float32Array(12).fill(0.5), { on: true, weighted: true, strength: 1, specOcc: 0.8, factor: [0.1, 2], normalOffset: 0.5 });
  assert.deepEqual([0, 1, 2, 3].map((c) => at(3, 0, 24, c)), [1, 1, 1, THREE.DataUtils.fromHalfFloat(THREE.DataUtils.toHalfFloat(0.8))]);
  assert.equal(at(4, 0, 24, 1), 2);
});

test("the light the probes are traced with: over the sky's luminance (a brighter sky alone traces nothing again)", () => {
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(0, 10, 0);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x404040, 1);
  const a = JSON.parse(JSON.stringify(probeEnv(sun, hemi, { sun: [0, 0, 0], sunDir: [0, 1, 0], sky: [1, 1, 1], ground: [0, 0, 0] })));
  near(a.sunDir[1], 1, 1e-6);
  sun.intensity = 4;
  hemi.intensity = 2;
  const b = probeEnv(sun, hemi, { sun: [0, 0, 0], sunDir: [0, 1, 0], sky: [1, 1, 1], ground: [0, 0, 0] });
  assert.equal(envMoved(a, b), false);
});

test('the tier table: off on the lowest, finer and more a tier up; the numbers in the rules file', () => {
  for (const L of QUALITY_LEVELS) assert.deepEqual(QUALITY_PRESETS[L].probeGI, PROBE_GI.tiers[L], L);
  assert.equal(PROBE_TIERS.lowest.on, false);
  for (const L of ['ultra', 'high', 'medium', 'low']) assert.equal(PROBE_TIERS[L].on, true, L);
  for (let i = 1; i < QUALITY_LEVELS.length - 1; i++) {
    const a = PROBE_TIERS[QUALITY_LEVELS[i - 1]], b = PROBE_TIERS[QUALITY_LEVELS[i]];
    assert.ok(a.spacing <= b.spacing && a.maxProbes >= b.maxProbes && a.rays >= b.rays && a.budget >= b.budget && a.reach >= b.reach && a.specOcc >= b.specOcc, QUALITY_LEVELS[i]);
    assert.ok(!b.weighted || a.weighted);
  }
  assert.equal(PROBE_TIERS.high.weighted, true);
  assert.equal(PROBE_TIERS.low.weighted, false);
  // the costs held: the texture at most ~6 MB (half floats), the worker's grid at most 2 M cells
  for (const L of QUALITY_LEVELS) {
    const T = PROBE_TIERS[L];
    assert.ok(T.maxProbes * (PROBE_GI.tiers[L].on ? 1 : 0) * 4 * 8 * 1.2 <= 6.5e6, L);
  }
  assert.ok(PROBE_GI.trace.maxCells <= 2e6);
});

// three's includes resolved (as WebGLProgram does): the text a program compiles
const expand = (s) => s.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (_, k) => expand(THREE.ShaderChunk[k] ?? ''));

test("one shared chunk: installed in three's light chunks, read by every lit family", async () => {
  assert.equal(PROBE_GI_INSTALLED, true);
  assert.equal(installProbeGI(), true, 'idempotent');
  assert.ok(THREE.ShaderChunk.lightprobes_pars_fragment.includes('probeGISample'));
  assert.ok(THREE.ShaderChunk.lights_fragment_end.startsWith(PROBE_GI_APPLY));
  assert.ok(THREE.ShaderChunk.lights_fragment_begin.includes('defined( PROBE_GI_ADDITIVE )'), "three's additive grid off");
  // (a fresh copy of three's chunks: every anchor there)
  const fresh = { lightprobes_pars_fragment: 'uniform highp sampler3D probesSH[ 1 ];', lights_fragment_begin: 'a\n#if NUM_LIGHT_PROBE_GRIDS > 0\nb', lights_fragment_end: 'RE_IndirectDiffuse( irradiance );' };
  assert.equal(installProbeGI(fresh), true);
  assert.equal(installProbeGI({ lightprobes_pars_fragment: 'x', lights_fragment_begin: 'y', lights_fragment_end: 'z' }), false, 'another three: left as it is');
  const { mat } = await import('../src/render/materials.js');
  const { material: pbr, PBR_NAMES } = await import('../src/render/pbr.js');
  const { WorldSurface } = await import('../src/render/worldSurface.js');
  const { VoxelRenderer } = await import('../src/render/voxels.js');
  const { Ocean } = await import('../src/render/ocean.js');
  const { makeOperatorMaterial } = await import('../src/operator/shader.js');
  const { clothMaterial } = await import('../src/operator/clothFigure.js');
  const { barkMaterial } = await import('../src/render/trees.js');
  const oc = new Ocean();
  const families = {
    library: mat('wood'),
    libraryPlain: mat('plaster', { maps: false }),
    pbr: pbr(PBR_NAMES[0]),
    voxels: new VoxelRenderer(new THREE.Group()).material,
    surface: new WorldSurface(new THREE.Group()).material,
    sea: oc.material ?? oc.makeMaterial(),
    figure: makeOperatorMaterial(),
    cloth: clothMaterial({ mat: 'cotton', col: '#884422', col2: '#224488', print: 'stripes' }),
    bark: barkMaterial('oak', { uTime: { value: 0 } }, false),
    leaves: new THREE.MeshStandardMaterial(),
    lambert: new THREE.MeshLambertMaterial(),
  };
  const LIB = { MeshStandardMaterial: 'standard', MeshPhysicalMaterial: 'physical', MeshLambertMaterial: 'lambert' };
  for (const [name, m] of Object.entries(families)) {
    const lib = THREE.ShaderLib[LIB[m.type]];
    assert.ok(lib, `${name}: ${m.type}`);
    const sh = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, uniforms: THREE.UniformsUtils.clone(lib.uniforms), defines: {} };
    m.onBeforeCompile(sh, null);
    const f = expand(sh.fragmentShader);
    const body = f.slice(f.indexOf('void main()'));
    assert.ok(f.includes('vec4 probeGISample('), `${name}: the probes' lookup`);
    const at = body.indexOf('probeGI = probeGISample(');
    assert.ok(at > 0, `${name}: read`);
    const end = body.indexOf('RE_IndirectDiffuse( irradiance');
    assert.ok(end > at, `${name}: before the ambient is used`);
    assert.ok('probesSH' in sh.uniforms, `${name}: three's grid uniforms`);
  }
  // the bark's own fill under the canopy follows the probes
  const bs = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {}, defines: {} };
  families.bark.onBeforeCompile(bs, null);
  assert.match(bs.fragmentShader, /bounce \*= PROBE_GI_FACTOR/);
});

test("the voxels' see-through weights: leaves and water let light through, stone does not", () => {
  const w = seeThroughWeights();
  assert.equal(w[0], 0);
  assert.ok(w[MAT.leaves] < 0.5 && w[MAT.water] < 0.5);
  assert.equal(w[MAT.stone ?? 1], 1);
});
