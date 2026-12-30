import RULES from '../files/rules/gpuPath.json' with { type: 'json' };
import { autoVerdict } from './gpuChoice.js';
import { guardVertexBuffers, guardSharedBindings, guardBoneCounts } from './gpuVertexBuffers.js';

/**
 * The renderer's path (FEAT-332, AAA roadmap A15 stage 1; docs/engine/rendering/renderer-core.md "The WebGPU path").
 *
 * WebGL2 (three's WebGLRenderer) is the default and draws as it always has. three's WebGPURenderer (three/webgpu, no
 * new dependency) is a second path, asked for by the link (?gpu=webgpu) or by Graphics > Renderer (ui/settings.js
 * graphics.renderer); it falls back to WebGL2 where the browser has no navigator.gpu, no adapter, or its init fails
 * (and where three would fall back to its own WebGL2 backend: our WebGL code wants three's WebGLRenderer then).
 * 'auto' (Graphics > Renderer's Auto, or ?gpu=auto: WP-GPUSWITCH) asks the adapter and takes WebGPU only where it passes
 * render/gpuChoice.js autoVerdict (gpuSwitch.json auto), else WebGL2 with the reason.
 *
 *   gpuWanted({ search, setting, urlKey })    -> { want: 'webgl' | 'webgpu' | 'auto', from: 'url' | 'setting' | 'default' }
 *   gpuAvailable(nav)                          -> a Promise of { ok, reason, adapter }: is there WebGPU here
 *   openRenderer(canvas, params, { search, setting, nav, loadWebGPU, makeWebGL, onWebGPU })
 *                                              -> a Promise of { renderer, path, want, from, reason, W, auto }
 *                                                 (o.urlKey: the link's key, 'gpu' unless said: the stage's is 'stagegpu';
 *                                                 auto: Auto's verdict { good, why } when Auto was asked, else null)
 *   uniformBuffersPerStage(shaders)            -> { vertex, fragment, compute }: the uniform buffers each stage's WGSL declares
 *   guardUniformLimit(renderer, onSkip)        -> the guard ({ skipped }): a material over the device's uniform buffers a stage
 *                                                 is not drawn as built (one invalid pipeline drops a whole WebGPU pass) but
 *                                                 as three's plain node material, named in skipped and to onSkip(msg)
 * (and openRenderer's two more on the WebGPU renderer, render/gpuVertexBuffers.js: a draw over the device's vertex buffers
 * drawn from a packed copy of its attributes; three's shared uniform groups uncounted only by what counted them)

 *
 * The WebGPU modules are loaded only when that path is asked for (a dynamic import): the WebGL path loads nothing new.
 * Pure but for openRenderer's renderer (node's tests give it stand-ins).
 */
export const GPU_RULES = RULES;
export const GPU_PATHS = RULES.paths;

/** A path's name as the link or the setting gives it ('webgpu', 'WebGL2', 'gl', 'auto'…) → 'webgl' | 'webgpu' | 'auto' | null. */
export function gpuName(v, rules = RULES) {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s) return null;
  if (s === 'auto') return 'auto';
  if (rules.paths.includes(s)) return s;
  return rules.aliases[s] ?? null;
}

/** The path asked for: the link's ?gpu= (or urlKey's) first, then the setting, else the default (WebGL2). */
export function gpuWanted({ search = '', setting = null, urlKey = 'gpu' } = {}, rules = RULES) {
  const q = new URLSearchParams(search ?? '');
  const u = gpuName(q.get(urlKey), rules);
  if (u) return { want: u, from: 'url' };
  const s = gpuName(setting, rules);
  if (s) return { want: s, from: 'setting' };
  return { want: rules.default, from: 'default' };
}

/** Is there WebGPU here: navigator.gpu and an adapter. → { ok, reason, adapter }. */
export async function gpuAvailable(nav = globalThis.navigator, rules = RULES) {
  if (!nav?.gpu) return { ok: false, reason: 'no navigator.gpu (this browser has no WebGPU)', adapter: null };
  let adapter = null;
  try {
    adapter = await nav.gpu.requestAdapter({ powerPreference: rules.adapter.powerPreference });
  } catch (e) {
    return { ok: false, reason: `requestAdapter failed: ${e?.message ?? e}`, adapter: null };
  }
  if (!adapter) return { ok: false, reason: 'no WebGPU adapter', adapter: null };
  return { ok: true, reason: '', adapter };
}

const defaultLoad = () => import('three/webgpu');

/**
 * The renderer for a canvas on the path asked for (WebGL2 the fallback). params: the WebGLRenderer's ({ antialias,
 * preserveDrawingBuffer, … }; the same are given to WebGPURenderer). On the WebGPU path the renderer is initialised
 * (awaited) before it is handed back, so it draws at once; onWebGPU(renderer, W) is called then (the node materials
 * hooked in: render/tslMaterials.js). → { renderer, path, want, from, reason, W (the three/webgpu module or null) }.
 */
export async function openRenderer(canvas, params = {}, o = {}) {
  const { want, from } = gpuWanted({ search: o.search ?? globalThis.location?.search ?? '', setting: o.setting ?? null, urlKey: o.urlKey ?? 'gpu' });
  const makeWebGL = o.makeWebGL ?? (async (c) => new (await import('three')).WebGLRenderer({ canvas: c, ...params }));
  let auto = null;
  const gl = async (reason, c = canvas) => ({ renderer: await makeWebGL(c), path: 'webgl', want, from, reason, W: null, auto });
  // (a canvas WebGPU took a context of: it cannot give a WebGL2 one any more; a fresh copy in its place, the same id)
  const fresh = () => {
    if (!canvas?.parentNode || !canvas.cloneNode) return canvas;
    const c = canvas.cloneNode(false);
    canvas.replaceWith(c);
    return c;
  };
  if (want !== 'webgpu' && want !== 'auto') return gl('');
  const av = await gpuAvailable(o.nav ?? globalThis.navigator);
  if (!av.ok) return ((auto = want === 'auto' ? { good: false, why: av.reason } : null), gl(av.reason));
  // (Auto: WebGPU only on an adapter that passes gpuSwitch.json auto's rules)
  if (want === 'auto') {
    auto = autoVerdict(av.adapter);
    if (!auto.good) return gl(`Auto kept WebGL2: ${auto.why}`);
  }
  let W, r;
  try {
    W = await (o.loadWebGPU ?? defaultLoad)();
    // (the air grid of a big scene in one storage buffer: render/tslAir.js runs the air on this device, so it asks for
    // what the adapter has, as sim/gpu/gpuContext.js does for the air's own device)
    // (and the adapter's own uniform buffers a stage: 12 is WebGPU's default and most adapters' limit, more where it has more)
    // (and its colour bytes a sample: the scene pass's outputs with TAA, SSR or SO and the skin's SSS together are 40, over WebGPU's default 32)
    const lim = av.adapter?.limits;
    const want = { maxStorageBufferBindingSize: lim?.maxStorageBufferBindingSize, maxBufferSize: lim?.maxBufferSize, maxUniformBuffersPerShaderStage: lim?.maxUniformBuffersPerShaderStage, maxColorAttachmentBytesPerSample: lim?.maxColorAttachmentBytesPerSample };
    const requiredLimits = Object.fromEntries(Object.entries(want).filter(([, v]) => v));
    r = new W.WebGPURenderer({ canvas, antialias: params.antialias ?? true, alpha: params.alpha ?? false, ...(Object.keys(requiredLimits).length ? { requiredLimits } : {}) });
    await r.init();
  } catch (e) {
    try {
      r?.dispose?.();
    } catch {
      // (nothing more to free)
    }
    return gl(`WebGPURenderer failed: ${e?.message ?? e}`, r ? fresh() : canvas);
  }
  // (three falls back to its own WebGL2 backend without WebGPU: our WebGL code wants three's WebGLRenderer then)
  if (!r.backend?.isWebGPUBackend) {
    r.dispose?.();
    return gl('WebGPURenderer chose its WebGL2 backend', fresh());
  }
  guardUniformLimit(r);
  // (a draw over the device's vertex buffers drawn from a packed copy; three's shared uniform groups counted right:
  // render/gpuVertexBuffers.js, WP-GPUSWITCH4)
  guardVertexBuffers(r);
  guardSharedBindings(r);
  // (a skinned draw rebuilt when its skeleton's bones change: the close rung's digit bones, WP-GPUSWITCH5)
  guardBoneCounts(r);
  await o.onWebGPU?.(r, W);
  return { renderer: r, path: 'webgpu', want, from, reason: '', W, auto };
}

/* ------------------------------------------------ the uniform buffers a stage (WP-GPUSWITCH3) ------------------------------------------------ */

/** The uniform buffers each stage's WGSL declares (a node builder's, or { vertexShader, fragmentShader, computeShader }). */
export function uniformBuffersPerStage(b) {
  const n = (src) => (typeof src === 'string' ? (src.match(/var<uniform>/g) ?? []).length : 0);
  return { vertex: n(b?.vertexShader), fragment: n(b?.fragmentShader), compute: n(b?.computeShader) };
}

/** The device's uniform buffers a stage (maxUniformBuffersPerShaderStage), else the rules' (WebGPU's default). */
export const uniformLimitOf = (r, rules = RULES) => r?.backend?.device?.limits?.maxUniformBuffersPerShaderStage ?? rules.limits.uniformBuffersPerStage;

/**
 * Guard a WebGPU renderer against a material with more uniform buffers in a stage than the device allows: WebGPU then
 * rejects its bind group layout, the pipeline is invalid and the whole pass draws nothing (the black view of
 * WP-GPUSWITCH3). three's renderer.debug.onNodeBuilderCreated hook: after each material's build its stages are counted, and
 * one over the limit throws, so three builds that object with a plain NodeMaterial instead (three's own fallback for a
 * material that fails to build) and reports it; the message (the material, the stage, the count, the limit) is kept in
 * the guard's skipped and passed to every onSkip. Installed once a renderer (openRenderer does); a second call adds onSkip.
 */
export function guardUniformLimit(r, onSkip = null, rules = RULES) {
  const dbg = r?.debug;
  if (!dbg) return null;
  let g = dbg.onNodeBuilderCreated?.uniformGuard;
  if (!g) {
    g = { skipped: [], listeners: [] };
    const prev = dbg.onNodeBuilderCreated ?? null;
    const check = (b) => {
      const c = uniformBuffersPerStage(b), limit = uniformLimitOf(r, rules);
      const over = Object.entries(c).find(([, k]) => k > limit);
      if (!over) return;
      const m = b.material, name = m?.name || m?.type || 'a material';
      const msg = `skipped ${name}${b.object?.name ? ` on ${b.object.name}` : ''}: ${over[1]} uniform buffers in its ${over[0]} stage (the device allows ${limit}); drawn plain`;
      if (g.skipped.length < (rules.limits.keepSkipped ?? 20)) g.skipped.push(msg);
      for (const f of g.listeners) f(msg);
      throw new Error(msg);
    };
    const hook = (b, ro) => {
      prev?.(b, ro);
      const build = b.build, buildAsync = b.buildAsync;
      b.build = function (...a) {
        const out = build.apply(this, a);
        check(this);
        return out;
      };
      if (buildAsync)
        b.buildAsync = async function (...a) {
          const out = await buildAsync.apply(this, a);
          check(this);
          return out;
        };
    };
    hook.uniformGuard = g;
    dbg.onNodeBuilderCreated = hook;
  }
  if (onSkip) g.listeners.push(onSkip);
  return g;
}
