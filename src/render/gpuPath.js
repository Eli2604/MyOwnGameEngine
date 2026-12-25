import RULES from '../files/rules/gpuPath.json' with { type: 'json' };
import { autoVerdict } from './gpuChoice.js';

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
    const lim = av.adapter?.limits;
    const requiredLimits = lim?.maxStorageBufferBindingSize ? { maxStorageBufferBindingSize: lim.maxStorageBufferBindingSize, maxBufferSize: lim.maxBufferSize } : undefined;
    r = new W.WebGPURenderer({ canvas, antialias: params.antialias ?? true, alpha: params.alpha ?? false, ...(requiredLimits ? { requiredLimits } : {}) });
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
  await o.onWebGPU?.(r, W);
  return { renderer: r, path: 'webgpu', want, from, reason: '', W, auto };
}
