// The grid solvers on the WebGPU render path (ENG-15, AAA roadmap A15 stage 3; docs/engine/rendering/gpu-solvers.md
// "On the WebGPU path"): the air's WGSL kernels rewritten into functions for three's node compute, the TSL compute
// nodes compiled to WGSL offline, and the host side (TslAirSolver) run on a stand-in renderer whose compute runs the
// kernels' JS emulation on its own copies of the buffers (what three would send up and read back), against the CPU.
// Node has no WebGPU: the WGSL on the renderer's device is a browser check (scripts/planChecks.data.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as W from 'three/webgpu';
import { createSimulation } from '../src/sim/createSimulation.js';
import { stepAir, blurRadiation, radiationGain, windShelter } from '../src/sim/air.js';
import { deriveWeather } from '../src/sim/weather.js';
import { FIELD_NAMES, F, unpackParams, PARAM_BYTES, PARAM_U32, PARAM_F32, mirrorPlan } from '../src/sim/gpu/airLayout.js';
import { emuVelocity, emuAdvect, emuMixHeat, emuRadiationPass } from '../src/sim/gpu/airEmulation.js';
import { AIR_WGSL, RAD_PASSES } from '../src/sim/gpu/airKernels.js';
import { airKernelFunctions, AIR_KERNELS, AIR_BUFFERS, DUMMIES } from '../src/sim/gpu/airFunctions.js';
import { createEmulatedGpuContext } from '../src/sim/gpu/emulatedDevice.js';
import { AirSolver } from '../src/sim/solverBackend.js';
import { TslAirSolver, airComputeNodes, airBufferSizes, readbackRuns, rendererGpuContext, SOLVER_RULES } from '../src/render/tslAir.js';

const ADV_TMP = ['tmpA', 'tmpB', 'tmpC', 'tmpD', 'tmpE', 'tmpF', 'tmpG', 'tmpH', 'tmpI'];
const AIR = [...FIELD_NAMES, ...ADV_TMP, 'radField', 'airG', 'airGT', 'airQ', 'flameAcc', 'radSrc', 'shelter'];
const snap = (w, names = AIR) => Object.fromEntries(names.filter((k) => w[k]).map((k) => [k, w[k].slice()]));
const restore = (w, s) => Object.entries(s).forEach(([k, v]) => w[k].set(v));
const ALL_EVERY = Object.fromEntries([...FIELD_NAMES, 'radField'].map((k) => [k, 1]));
const EVERY_STEP = { ...SOLVER_RULES.air, readEvery: ALL_EVERY };

/** As test/gpuAir.test.js close(): the worst mismatch within atol (+ srel of the largest) and rtol. */
function close(name, got, want, { rtol = 2e-5, atol = 1e-6, srel = 1e-6 } = {}) {
  assert.equal(got.length, want.length, `${name}: length`);
  let big = 0;
  for (let i = 0; i < want.length; i++) if (Math.abs(want[i]) > big) big = Math.abs(want[i]);
  atol += srel * big;
  let worst = 0;
  let at = -1;
  for (let i = 0; i < want.length; i++) {
    const e = Math.abs(got[i] - want[i]) / (atol + rtol * Math.max(Math.abs(got[i]), Math.abs(want[i])));
    if (!(e <= worst)) {
      worst = e;
      at = i;
    }
  }
  assert.ok(worst <= 1, `${name}: cell ${at} ${got[at]} vs CPU ${want[at]} (${worst.toFixed(1)}x the tolerance)`);
}
const ATOL = { airT: 1e-3, smoke: 1e-12, smokeR: 1e-12, smokeG: 1e-12, smokeB: 1e-12, steam: 1e-12, fgas: 1e-3, supp: 1e-9, o2: 1e-7, flame: 1e-6, vx: 1e-6, vy: 1e-6, vz: 1e-6, radField: 1e-3 };

const hallway = () =>
  createSimulation({
    world: { size: [8, 3.6, 4], h: 0.1 },
    weather: { ambient: 18 },
    objects: [{ type: 'hallway', params: { length: 6 }, x: 4.5, z: 2 }],
    fireStarts: [{ p: [4, 0.3, 2], radius: 0.4, power: 30000 }],
  });
let hallCase = null;
function burningHallway() {
  if (hallCase) {
    restore(hallCase.w, hallCase.state);
    return hallCase;
  }
  const sim = hallway();
  while (sim.world.time < 8) sim.step(0.1);
  const w = sim.world;
  const D = deriveWeather(sim.weather);
  sim.applyHeaters(0.1);
  sim.solidPassA(0.1, D);
  sim.solidPassB(0.1, D);
  windShelter(w);
  hallCase = { sim, w, W: sim.weather, D, dt: 0.1, state: snap(w) };
  return hallCase;
}
function cpuStep({ sim, w, W, D, dt }) {
  const before = snap(w);
  stepAir(w, W, D, dt, sim);
  const out = snap(w, FIELD_NAMES);
  blurRadiation(w, radiationGain(w));
  out.radField = w.radField.slice();
  restore(w, before);
  return out;
}

const KERNELS = { velocity: emuVelocity, advect: emuAdvect, mixHeat: emuMixHeat, radiation: emuRadiationPass };
/**
 * A stand-in for three's WebGPURenderer, as much as TslAirSolver uses: its GPU copy of each attribute made when first
 * bound (all of the array, the update ranges left, as three's createStorageAttribute), then the update ranges (or all
 * of it) when the version moves; compute() runs each node's kernel emulation on the GPU copies; getArrayBufferAsync
 * copies a range of a GPU copy into a ReadbackBuffer (mapped until released).
 */
function standInRenderer() {
  const gpu = new Map();
  let lose = null;
  const lost = new Promise((res) => (lose = (message) => res({ message })));
  const r = {
    lose,
    isWebGPURenderer: true,
    computed: [], // { name, pass } of the last compute
    gpu,
    lost: null,
    backend: {
      device: {
        limits: { maxStorageBufferBindingSize: 2 ** 31 - 4, maxBufferSize: 2 ** 31 - 4 },
        lost,
        adapterInfo: { vendor: 'stand-in', architecture: 'node' },
        pushErrorScope() {},
        popErrorScope: () => Promise.resolve(null),
      },
    },
    copyOf(attr) {
      let g = gpu.get(attr);
      if (!g) {
        g = { data: attr.array.slice(), version: attr.version, writes: 0 };
        gpu.set(attr, g);
      } else if (attr.version > g.version) {
        if (attr.updateRanges.length === 0) {
          g.data.set(attr.array);
          g.writes += attr.array.length;
        } else
          for (const u of attr.updateRanges) {
            g.data.set(attr.array.subarray(u.start, u.start + u.count), u.start);
            g.writes += u.count;
          }
        attr.clearUpdateRanges();
        g.version = attr.version;
      }
      return g;
    },
    compute(nodes) {
      if (r.lost) return;
      r.computed = [];
      for (const n of nodes) {
        const { name, pass, attrs } = n.airKernel;
        const b = {};
        for (const k of AIR_BUFFERS) b[k] = r.copyOf(attrs[k]).data;
        const P = unpackParams(r.copyOf(attrs.params).data.buffer.slice(0, PARAM_BYTES));
        r.computed.push({ name, pass, count: n.count });
        KERNELS[name](P, b, pass && { axis: pass.axis, from: pass.from, to: pass.to, mode: pass.mode });
      }
    },
    async getArrayBufferAsync(attr, rb, offset, count) {
      if (r.lost) throw new Error('device lost');
      if (rb._mapped) throw new Error('ReadbackBuffer must be released before being used again');
      assert.ok(count <= rb.maxByteLength, 'the readback fits its buffer');
      const g = gpu.get(attr);
      rb._mapped = true;
      await Promise.resolve();
      rb.buffer = g.data.buffer.slice(offset, offset + count);
      const off = () => {
        rb.buffer = null;
        rb._mapped = false;
        rb.removeEventListener('release', off);
      };
      rb.addEventListener('release', off);
      return rb;
    },
  };
  return r;
}

test('the kernels as functions: one WGSL source, no bindings left, every line of every kernel kept', () => {
  const { prelude, kernels, words } = airKernelFunctions();
  assert.deepEqual(Object.keys(kernels).sort(), [...AIR_KERNELS].sort());
  assert.equal(words, PARAM_U32.length + PARAM_F32.length);
  const all = prelude + Object.values(kernels).join('\n');
  assert.doesNotMatch(all, /@group|@binding|@compute|var<uniform>|let a = cell\(gid/);
  for (const k of AIR_BUFFERS) assert.doesNotMatch(all, new RegExp(`(?<![\\w.])${k}\\[`), `${k}[ rewritten to air_${k}.value[`);
  assert.match(prelude, /var<private> P: Params;/);
  assert.match(prelude, /var<private> BP: Blur;/);
  for (const k of AIR_KERNELS) {
    assert.match(kernels[k], new RegExp(`^fn air_${k}\\(a: u32, .*${DUMMIES.map((d) => `${d}: \\w+`).join(', ')}\\) -> u32 \\{\\n  P = airParams\\(\\);`));
    assert.doesNotMatch(kernels[k], /return;/);
    assert.match(kernels[k], /return 0u;\n\}\n$/);
  }
  assert.match(kernels.radiation, /BP = Blur\(axis, srcIdx, dstIdx, mode\);/);
  // every line of the original module is there but the bindings and the entry points' heads
  const norm = (s) => s.replace(/\b(fields|tmp|geom|src|rad|tables)\[/g, 'air_$1.value[').replace(/return;/g, 'return 0u;');
  const dropped = (l) => /^@group|^@compute|^fn (velocity|advect|mixHeat|radiation)\(|let a = cell\(gid, nwg\);/.test(l.trim());
  const want = norm(AIR_WGSL).split('\n').filter((l) => l.trim() && !dropped(l));
  const have = [prelude, kernels.velocity, kernels.advect, kernels.mixHeat, kernels.radiation].join('\n').split('\n');
  for (const l of want) assert.ok(have.includes(l), `line kept: ${l}`);
  // and each kernel's body in its order
  for (const k of AIR_KERNELS) {
    const body = norm(AIR_WGSL.split(new RegExp(`fn ${k}\\(`))[1].split('\n}\n')[0]).split('\n').slice(2).filter((l) => l.trim());
    const lines = kernels[k].split('\n');
    let at = 0;
    for (const l of body) {
      const i = lines.indexOf(l, at);
      assert.ok(i >= 0, `${k}: line kept in order: ${l}`);
      at = i + 1;
    }
  }
  // the params' loader unpacks the uniform block's members in order (u32, then the f32s by bitcast)
  assert.match(prelude, /fn airParams\(\) -> Params \{\n {2}return Params\(\n {4}air_params\.value\[0u\],/);
  assert.match(prelude, new RegExp(`bitcast<f32>\\(air_params\\.value\\[${PARAM_U32.length}u\\]\\)`));
  assert.match(prelude, new RegExp(`bitcast<f32>\\(air_params\\.value\\[${words - 1}u\\]\\)\\);`));
});

// three/webgpu's WGSL node builder on a renderer never initialised (as test/webgpuPath.test.js)
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
function compileCompute(node) {
  const errors = [];
  const oe = console.error, ow = console.warn;
  console.error = (...a) => errors.push(a.join(' '));
  console.warn = (...a) => errors.push(a.join(' '));
  try {
    const b = new W.WGSLNodeBuilder(null, R);
    b.compute = node;
    b.build();
    return { cs: b.computeShader, errors };
  } finally {
    console.error = oe;
    console.warn = ow;
  }
}

test('the TSL compute nodes: one per kernel and blur pass, compiled to WGSL with every buffer bound', () => {
  const sim = hallway();
  const w = sim.world;
  const n = airBufferSizes(w);
  const attrs = {};
  for (const k of AIR_BUFFERS) attrs[k] = new W.StorageBufferAttribute(new Float32Array(n[k]), 1);
  attrs.params = new W.StorageBufferAttribute(new Uint32Array(PARAM_BYTES / 4), 1);
  const nodes = airComputeNodes(attrs, w.NA);
  assert.equal(nodes.list.length, 3 + RAD_PASSES.length);
  assert.deepEqual(
    nodes.list.map((x) => x.airKernel.name),
    ['velocity', 'advect', 'mixHeat', ...RAD_PASSES.map(() => 'radiation')],
  );
  for (const x of nodes.list) {
    assert.ok(x.isComputeNode);
    assert.equal(x.count, w.NA);
    assert.equal(x.workgroupSize[0], SOLVER_RULES.air.workgroup);
  }
  const seen = new Set();
  for (const x of nodes.list) {
    const { name, pass } = x.airKernel;
    const { cs, errors } = compileCompute(x);
    assert.deepEqual(errors, [], `${name}: ${errors.join('; ')}`);
    assert.match(cs, /@compute @workgroup_size\( 64, 1, 1 \)/);
    for (const k of ['fields', 'tmp', 'rad']) assert.match(cs, new RegExp(`var<storage, read_write> air_${k} : air_${k}Struct;`), `${name}: air_${k} read-write`);
    for (const k of ['geom', 'src', 'tables', 'params']) assert.match(cs, new RegExp(`var<storage, read> air_${k} : air_${k}Struct;`), `${name}: air_${k} read-only`);
    assert.match(cs, new RegExp(`fn air_${name} \\( a: u32`));
    assert.match(cs, /fn airParams\(\) -> Params/);
    const call = cs.match(new RegExp(`= air_${name}\\( instanceIndex, ([^;]*)\\);`));
    assert.ok(call, `${name}: called with the cell`);
    if (pass) {
      assert.ok(call[1].startsWith(`${pass.axis}u, ${pass.from}u, ${pass.to}u, ${pass.mode}u,`), `${name}: the pass ${call[1]}`);
      seen.add(`${pass.axis}${pass.from}${pass.to}${pass.mode}`);
    }
  }
  assert.equal(seen.size, RAD_PASSES.length);
});

test('the readback runs: only the fields due this step, neighbours in one copy', () => {
  const sim = hallway();
  const mirrors = mirrorPlan(sim.world).map((m) => ({ m }));
  const NA = sim.world.NA;
  const all = readbackRuns(mirrors, 0, SOLVER_RULES.air.readEvery);
  assert.deepEqual(all.map((r) => [r.buf, r.offset / NA, r.len / NA]), [['fields', 0, 13], ['rad', 0, 1]]);
  const odd = readbackRuns(mirrors, 1, SOLVER_RULES.air.readEvery);
  // (the smoke's colour and the velocities every other step by the rules: T and smoke, steam to flame, radiation)
  assert.deepEqual(odd.map((r) => [r.buf, r.offset / NA, r.len / NA]), [['fields', 0, 2], ['fields', 5, 5], ['rad', 0, 1]]);
  assert.deepEqual(odd[1].mirrors.map((m) => m.name), ['steam', 'fgas', 'supp', 'o2', 'flame']);
  for (const k of ['airT', 'smoke', 'steam', 'fgas', 'supp', 'o2', 'flame', 'radField']) assert.equal(SOLVER_RULES.air.readEvery[k], 1, `${k} every step: the sim reads it`);
});

test('the TSL solver on a stand-in renderer: the same step as the CPU, one compute, what it sends and reads', async () => {
  const c = burningHallway();
  const { sim, w, W: Wx, D, dt } = c;
  const cpu = cpuStep(c);
  const r = standInRenderer();
  const ctx = rendererGpuContext(r);
  assert.equal(ctx.status, 'ready');
  assert.match(ctx.label, /stand-in node, the renderer's device/);
  const g = ctx.makeAirSolver(ctx);
  assert.ok(g instanceof TslAirSolver);
  g.rules = EVERY_STEP;
  assert.equal(g.unsupported(w), null);
  g.step(w, Wx, D, dt, sim);
  assert.ok(g.busy);
  await g.flush();
  assert.equal(g.failed, null, g.failed);
  for (const k of [...FIELD_NAMES, 'radField']) close(`TSL solver ${k}`, w[k], cpu[k], { atol: ATOL[k] });
  assert.deepEqual(r.computed.map((x) => x.name), ['velocity', 'advect', 'mixHeat', ...RAD_PASSES.map(() => 'radiation')]);
  assert.deepEqual(r.computed.slice(3).map((x) => ({ ...x.pass })), RAD_PASSES.map((p) => ({ ...p })));
  assert.equal(g.readsLast, 14 * w.NA);
  for (const a of Object.values(g.attrs)) assert.equal(a.updateRanges.length, 0, 'the update ranges cleared after the compute');
  // the next steps send (almost) nothing but the params when the CPU changed nothing
  for (const k of ['airG', 'airGT', 'airQ', 'flameAcc', 'radSrc']) w[k].fill(0);
  g.step(w, Wx, D, dt, sim);
  await g.flush();
  const before = r.copyOf(g.attrs.fields).writes;
  g.step(w, Wx, D, dt, sim);
  await g.flush();
  g.step(w, Wx, D, dt, sim);
  assert.ok(g.stats.uploadKB < 64, `upload ${g.stats.uploadKB} KB`);
  await g.flush();
  assert.ok(r.copyOf(g.attrs.fields).writes - before < w.NA, 'few blocks of the fields went up again');
  g.release();
});

test('the TSL solver keeps what the CPU did meanwhile, and reads the colour and velocities every other step', async () => {
  const c = burningHallway();
  const { sim, w, W: Wx, D, dt } = c;
  const r = standInRenderer();
  const g = new TslAirSolver(rendererGpuContext(r), r);
  g.step(w, Wx, D, dt, sim); // (step 0: all of it back)
  await g.flush();
  assert.equal(g.readsLast, 14 * w.NA);
  const before = snap(w);
  g.step(w, Wx, D, dt, sim); // (step 1: no colour, no velocities)
  const cell = Math.floor(w.NA / 2);
  w.smoke[cell] += 1e-3;
  w.airT[cell] += 50;
  const kept = { smokeR: w.smokeR.slice(), vx: w.vx.slice() };
  await g.flush();
  assert.equal(g.readsLast, 8 * w.NA);
  assert.deepEqual(w.smokeR, kept.smokeR, 'the colour not read this step');
  assert.deepEqual(w.vx, kept.vx, 'the velocities not read this step');
  const edited = { smoke: w.smoke[cell], airT: w.airT[cell] };
  // the same step without the edit, on a solver reading everything
  const after = snap(w);
  restore(w, before);
  const r2 = standInRenderer();
  const g2 = new TslAirSolver(rendererGpuContext(r2), r2, EVERY_STEP);
  g2.step(w, Wx, D, dt, sim);
  await g2.flush();
  assert.ok(Math.abs(edited.smoke - (w.smoke[cell] + 1e-3)) < 1e-6, 'smoke added meanwhile kept');
  assert.ok(Math.abs(edited.airT - (w.airT[cell] + 50)) < 1e-3, 'heat added meanwhile kept');
  restore(w, after);
  // the GPU kept stepping the colour: it comes back on the next even step
  g.step(w, Wx, D, dt, sim);
  await g.flush();
  assert.equal(g.readsLast, 14 * w.NA);
  assert.notDeepEqual(w.smokeR, kept.smokeR, 'the colour back');
  g.release();
  g2.release();
});

test('a whole simulation with the air on the renderer\'s device (stand-in) follows the CPU one', async () => {
  const cpu = hallway();
  const gpu = hallway();
  const r = standInRenderer();
  gpu.airSolver.configure('auto', rendererGpuContext(r));
  while (cpu.world.time < 12) cpu.step(0.1);
  while (gpu.world.time < 12) {
    gpu.step(0.1);
    await gpu.airSolver.flush();
  }
  assert.ok(gpu.airSolver.gpu instanceof TslAirSolver);
  assert.equal(gpu.airSolver.active, 'gpu');
  assert.equal(gpu.airSolver.cpuSteps, 0);
  assert.ok(gpu.airSolver.gpuSteps > 50);
  assert.match(gpu.airSolver.label, /^GPU \(stand-in node, the renderer's device\)$/);
  const maxT = (s) => Math.max(...s.world.airT);
  assert.ok(maxT(gpu) > 200 && maxT(cpu) > 200, `hot gas: GPU ${maxT(gpu)}, CPU ${maxT(cpu)}`);
  assert.ok(gpu.stats.burning > 0 && cpu.stats.burning > 0);
  assert.ok(Math.abs(Math.log(gpu.stats.smoke / cpu.stats.smoke)) < 0.7, `smoke ${gpu.stats.smoke} vs ${cpu.stats.smoke}`);
});

test('the renderer\'s context: none without a device, lost with it (the CPU takes over); another context frees the old solver', async () => {
  assert.equal(rendererGpuContext({ backend: {} }).status, 'unavailable');
  const c = burningHallway();
  const r = standInRenderer();
  const s = new AirSolver().configure('auto', rendererGpuContext(r));
  s.step(c.w, c.W, c.D, c.dt, c.sim);
  assert.equal(s.active, 'gpu');
  await s.flush();
  r.lost = true;
  r.lose('reset');
  await new Promise((res) => setTimeout(res, 0));
  assert.equal(s.ctx.status, 'lost');
  s.step(c.w, c.W, c.D, c.dt, c.sim);
  assert.equal(s.active, 'cpu');
  assert.match(s.label, /CPU \(GPU device lost: reset\)/);
  // a step lost on the way: the solver gives up, the CPU runs
  const r2 = standInRenderer();
  const s2 = new AirSolver().configure('gpu', rendererGpuContext(r2));
  r2.lost = true; // (lost, not yet said)
  s2.step(c.w, c.W, c.D, c.dt, c.sim);
  await s2.flush();
  assert.match(s2.gpu.failed, /device lost/);
  s2.step(c.w, c.W, c.D, c.dt, c.sim);
  assert.equal(s2.active, 'cpu');
  // the app switching contexts (the WebGL path's own device, the renderer's): the old solver let go
  const s3 = new AirSolver().configure('auto', createEmulatedGpuContext());
  s3.step(c.w, c.W, c.D, c.dt, c.sim);
  await s3.flush();
  const old = s3.gpu;
  s3.configure('auto', rendererGpuContext(standInRenderer()));
  assert.equal(s3.gpu, null);
  assert.equal(old.NA, 0, 'released');
  s3.step(c.w, c.W, c.D, c.dt, c.sim);
  assert.ok(s3.gpu instanceof TslAirSolver);
  await s3.flush();
});

test('the rules: the air on the renderer\'s device by TSL, what is read every step', () => {
  assert.equal(SOLVER_RULES.air.onWebGPU, 'tsl');
  assert.equal(SOLVER_RULES.air.workgroup, 64);
  for (const k of [...FIELD_NAMES, 'radField']) assert.ok(Number.isInteger(SOLVER_RULES.air.readEvery[k]) && SOLVER_RULES.air.readEvery[k] >= 1, k);
  assert.equal(F.VX, 10);
});

test('the WebGPU path asks for the adapter\'s storage limits (the air grid of a big scene on the renderer\'s device)', async () => {
  const { openRenderer } = await import('../src/render/gpuPath.js');
  const made = [];
  class WebGPURenderer {
    constructor(p) {
      this.params = p;
      this.backend = { isWebGPUBackend: true };
      made.push(this);
    }
    async init() {}
  }
  const limits = { maxStorageBufferBindingSize: 2 ** 30, maxBufferSize: 2 ** 31 };
  const nav = { gpu: { requestAdapter: async () => ({ limits }) } };
  const o = await openRenderer({ id: 'view' }, {}, { search: '?gpu=webgpu', nav, loadWebGPU: async () => ({ WebGPURenderer }), makeWebGL: async () => ({}) });
  assert.equal(o.path, 'webgpu');
  assert.deepEqual(made[0].params.requiredLimits, limits);
  // (an adapter without limits: three's defaults)
  const o2 = await openRenderer({ id: 'view' }, {}, { search: '?gpu=webgpu', nav: { gpu: { requestAdapter: async () => ({}) } }, loadWebGPU: async () => ({ WebGPURenderer }), makeWebGL: async () => ({}) });
  assert.equal(o2.path, 'webgpu');
  assert.equal(made[1].params.requiredLimits, undefined);
});
