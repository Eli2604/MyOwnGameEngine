/**
 * The air model on the WebGPU render path: three's node compute (TSL) on the renderer's own device (ENG-15, AAA
 * roadmap A15 stage 3; docs/engine/rendering/gpu-solvers.md "On the WebGPU path").
 *
 * On the WebGL path the air's kernels run on a WebGPU device of their own (sim/gpu/gpuAir.js GpuAirSolver), and stay
 * so. On the WebGPU path that would be a second device on the same GPU, beside the renderer's; here the same kernels
 * run on the renderer's: its queue, its compute pipelines, its buffers (three's StorageBufferAttributes, which the
 * node materials can read too).
 *
 *  - The kernels: sim/gpu/airFunctions.js rewrites the one WGSL module (sim/gpu/airKernels.js) into functions; each
 *    becomes a compute node (wgslFn with the shared code as its include, called with instanceIndex), the eight
 *    passes of the radiation blur eight nodes with their pass as constants. One renderer.compute() a step.
 *  - The host side is GpuAirSolver's (what changed goes up, what comes back is merged on top of the CPU's edits made
 *    meanwhile, the step one late, the fallbacks), with its device calls put on three: the changed blocks into the
 *    attributes' arrays with update ranges (three sends only those ranges up),
 *    the readback by renderer.getArrayBufferAsync into kept ReadbackBuffers, only the fields due this step
 *    (gpuSolvers.json air.readEvery), contiguous ones in one copy.
 *  - The sim does not know: rendererGpuContext(renderer) is a GPU context (sim/gpu/gpuContext.js's shape) whose
 *    makeAirSolver gives sim/solverBackend.js this solver; main.js hands it to the scene's AirSolver on this path.
 *
 * Node's tests run it with a stand-in renderer whose compute runs the kernels' JS emulation (sim/gpu/airEmulation.js)
 * on its own copies of the buffers (test/gpuTslAir.test.js), and compile the nodes to WGSL offline.
 */
import { StorageBufferAttribute, ReadbackBuffer } from 'three/webgpu';
import { storage, wgslFn, wgsl, Fn, instanceIndex, uint } from 'three/tsl';
import RULES from '../files/rules/gpuSolvers.json' with { type: 'json' };
import { GpuAirSolver } from '../sim/gpu/gpuAir.js';
import { airKernelFunctions, AIR_BUFFERS, bufferName, PARAMS_NAME } from '../sim/gpu/airFunctions.js';
import { RAD_PASSES } from '../sim/gpu/airKernels.js';
import { N_FIELDS, N_ADVECTED, GEOM_LEN, N_SRC, N_RAD, PARAM_BYTES, tableOffsets, mirrorPlan } from '../sim/gpu/airLayout.js';

export const SOLVER_RULES = RULES;
/** The buffers the kernels only read (bound read-only). */
const READ_ONLY = new Set(['geom', 'src', 'tables']);

/** Elements of each storage buffer for a grid of w's size (sim/gpu/gpuAir.js alloc's sizes; at least 4). */
export function airBufferSizes(w) {
  const NA = w.NA;
  const n = { fields: N_FIELDS * NA, tmp: N_ADVECTED * NA, geom: GEOM_LEN(NA), src: N_SRC * NA, rad: N_RAD * NA, tables: tableOffsets(w.anx, w.any, w.anz).length };
  for (const k of Object.keys(n)) n[k] = Math.max(4, n[k]);
  return n;
}

/**
 * The compute nodes of one air step on these attributes ({ fields, tmp, geom, src, rad, tables, params }) for NA
 * cells: { velocity, advect, mixHeat, radiation: [one per RAD_PASSES], list (in dispatch order) }. Each node carries
 * airKernel: { name, pass, attrs } (what it runs on: the tests' stand-in renderer reads it).
 */
export function airComputeNodes(attrs, NA, workgroup = RULES.air.workgroup) {
  const { prelude, kernels } = airKernelFunctions();
  const shared = wgsl(prelude);
  const S = {};
  for (const k of AIR_BUFFERS) {
    const n = storage(attrs[k], 'float', attrs[k].count);
    S[k] = (READ_ONLY.has(k) ? n.toReadOnly() : n).setName(bufferName(k));
  }
  S.params = storage(attrs.params, 'uint', attrs.params.count).toReadOnly().setName(PARAMS_NAME);
  const fns = {};
  const make = (name, pass = null) => {
    fns[name] ??= wgslFn(kernels[name], [shared]);
    const extra = pass ? [pass.axis, pass.from, pass.to, pass.mode].map((v) => uint(v)) : [];
    // (every buffer's element 0 passed along: the graph then uses every storage node and three binds them all, as
    // the shared helpers read them by name)
    const dummies = [...AIR_BUFFERS.map((k) => S[k].element(0)), S.params.element(0)];
    const node = Fn(() => {
      uint(0).toVar(`air_${name}_ran`).assign(fns[name](instanceIndex, ...extra, ...dummies));
    })().compute(NA, [workgroup]);
    node.setName(pass ? `air radiation ${pass.axis}.${pass.mode}` : `air ${name}`);
    node.airKernel = { name, pass, attrs };
    return node;
  };
  const out = { velocity: make('velocity'), advect: make('advect'), mixHeat: make('mixHeat'), radiation: RAD_PASSES.map((p) => make('radiation', p)) };
  out.list = [out.velocity, out.advect, out.mixHeat, ...out.radiation];
  return out;
}

/**
 * The fields to read back this step (step: the steps so far), as runs of mirrors next to each other in one buffer:
 * [{ buf, offset, len, mirrors }] (offset and len in elements). readEvery: gpuSolvers.json air.readEvery.
 */
export function readbackRuns(mirrors, step, readEvery = RULES.air.readEvery) {
  const runs = [];
  let run = null;
  for (const { m } of mirrors) {
    if (!m.down) continue;
    const every = Math.max(1, readEvery[m.name] ?? 1);
    if (step % every !== 0) {
      run = null;
      continue;
    }
    if (run && run.buf === m.buf && run.offset + run.len === m.offset) {
      run.len += m.len;
      run.mirrors.push(m);
    } else {
      run = { buf: m.buf, offset: m.offset, len: m.len, mirrors: [m] };
      runs.push(run);
    }
  }
  return runs;
}

export class TslAirSolver extends GpuAirSolver {
  /** ctx: rendererGpuContext's; renderer: three's WebGPURenderer (initialised). */
  constructor(ctx, renderer, rules = RULES.air) {
    super(ctx);
    this.renderer = renderer;
    this.rules = rules;
    this.readbacks = new Map(); // a run's key -> its ReadbackBuffer
    this.readsLast = 0; // elements read back by the last step (the HUD, the tests)
  }

  alloc(w) {
    this.release();
    const n = airBufferSizes(w);
    const attrs = {};
    for (const k of AIR_BUFFERS) attrs[k] = new StorageBufferAttribute(new Float32Array(n[k]), 1);
    attrs.params = new StorageBufferAttribute(new Uint32Array(Math.max(4, PARAM_BYTES / 4)), 1);
    this.attrs = attrs;
    this.buffers = attrs; // (GpuAirSolver.upload passes this.buffers[m.buf] to put)
    this.tablesCpu = attrs.tables.array.subarray(0, tableOffsets(w.anx, w.any, w.anz).length);
    this.paramBuf = new ArrayBuffer(PARAM_BYTES);
    this.nodes = airComputeNodes(attrs, w.NA, this.rules.workgroup);
    this.NA = w.NA;
    this.world = w;
    this.mirrors = mirrorPlan(w).map((m) => ({ m, src: null, shadow: null, cmpA: null, cmpB: null, f32: null, valid: false, wasNull: true }));
  }

  /** The blocks that changed into the attribute's array, marked for three to send up (and only those). */
  put(attr, m, data, i0, n) {
    const at = m.offset + i0;
    attr.array.set(data.subarray(i0, i0 + n), at);
    attr.addUpdateRange(at, n);
    attr.needsUpdate = true;
  }

  putZeros(m) {
    const attr = this.attrs[m.buf];
    attr.array.fill(0, m.offset, m.offset + m.len);
    attr.addUpdateRange(m.offset, m.len);
    attr.needsUpdate = true;
  }

  putParams(params) {
    const P = this.attrs.params;
    new Uint32Array(P.array.buffer, P.array.byteOffset, params.byteLength / 4).set(new Uint32Array(params));
    P.needsUpdate = true; // (small: all of it)
    this.attrs.tables.needsUpdate = true; // (tablesCpu is its array)
  }

  dispatchAndRead(vel, step) {
    const r = this.renderer;
    r.compute(this.nodes.list);
    // (three sent the ranges up as it bound the attributes: the next step's start empty)
    for (const k of AIR_BUFFERS) this.attrs[k].clearUpdateRanges();
    const runs = readbackRuns(this.mirrors, step, this.rules.readEvery);
    const got = new Map();
    const used = [];
    let elements = 0;
    const reads = runs.map((run) => {
      const key = `${run.buf}:${run.offset}:${run.len}`;
      let rb = this.readbacks.get(key);
      if (!rb) {
        rb = new ReadbackBuffer(4 * run.len);
        rb.name = `air ${key}`;
        this.readbacks.set(key, rb);
      }
      used.push(rb);
      elements += run.len;
      return r.getArrayBufferAsync(this.attrs[run.buf], rb, 4 * run.offset, 4 * run.len).then((t) => {
        const all = new Float32Array(t.buffer, 0, run.len);
        for (const m of run.mirrors) got.set(m, all.subarray(m.offset - run.offset, m.offset - run.offset + m.len));
      });
    });
    this.readsLast = elements;
    this.stats.readKB = (4 * elements) / 1024;
    return {
      ready: Promise.all(reads),
      got: (m) => got.get(m) ?? null,
      done: () => {
        for (const rb of used) if (rb.buffer) rb.release();
      },
    };
  }

  release() {
    const nodes = this.nodes;
    const attrs = this.attrs;
    const rbs = [...this.readbacks.values()];
    const free = () => {
      for (const n of nodes?.list ?? []) n.dispose?.();
      // (three keeps an attribute's GPU buffer until it is let go of: Renderer._attributes, no public call for it)
      for (const a of Object.values(attrs ?? {})) this.renderer?._attributes?.delete?.(a);
      for (const rb of rbs) rb.dispose?.();
    };
    if (this.pending) this.pending.then(free);
    else free();
    this.readbacks = new Map();
    this.nodes = null;
    this.attrs = null;
    this.buffers = null;
    this.NA = 0;
    this.world = null;
  }
}

/**
 * The GPU context of the WebGPU render path (sim/gpu/gpuContext.js's shape): ready at once with the renderer's
 * device, lost with it; makeAirSolver gives the scene's AirSolver (sim/solverBackend.js) the TSL solver. (Where
 * gpuSolvers.json air.onWebGPU says 'own', main.js keeps the device of its own, sim/gpu/gpuContext.js sharedGpu.)
 */
export function rendererGpuContext(renderer, rules = RULES.air) {
  const device = renderer?.backend?.device ?? null;
  const ctx = { status: device ? 'ready' : 'unavailable', device, info: null, label: '', reason: device ? '' : 'no WebGPU device on the renderer', promise: null, shared: 'renderer' };
  ctx.promise = Promise.resolve(ctx);
  if (!device) return ctx;
  const info = device.adapterInfo ?? renderer.backend?.adapter?.info ?? {};
  ctx.info = info;
  ctx.label = `${[info.vendor, info.architecture || info.device].filter(Boolean).join(' ').trim() || 'GPU'}, the renderer's device`;
  device.lost?.then?.((l) => {
    if (ctx.device !== device) return;
    ctx.status = 'lost';
    ctx.reason = `GPU device lost${l?.message ? ': ' + l.message : ''}`;
    ctx.device = null;
  });
  ctx.makeAirSolver = (c) => new TslAirSolver(c, renderer, rules);
  return ctx;
}
