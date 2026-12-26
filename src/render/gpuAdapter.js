import * as THREE from 'three';

/**
 * The renderer adapter (FEAT-332, AAA roadmap A15 stage 1; docs/engine/rendering/renderer-core.md "The WebGPU path"):
 * what the scene code asks of "the renderer" that differs between three's WebGLRenderer and WebGPURenderer, in one
 * place, so both run the same scene code. On WebGL every answer is exactly what the code read before (its pictures
 * unchanged); on WebGPU each says what that path has, or that it has none (the GL-only feature is then skipped).
 *
 *   isWebGPU(r), isWebGL(r)             which renderer
 *   isRendererObject(v)                 a renderer of either kind (render/rendererSet.js leaves them out)
 *   glOf(r)                             the WebGL context, or null on WebGPU (no GL calls there)
 *   hasExtension(r, name)               a WebGL extension (false on WebGPU: none of them applies)
 *   maxAnisotropy(r)                    the most anisotropic filtering
 *   maxTextures(r)                      the texture units a program may take (WebGPU: sampled textures per stage)
 *   parallelCompile(r)                  KHR_parallel_shader_compile (WebGPU: false; its pipelines are not polled)
 *   programReady(r, material)           its program compiled (WebGPU: true; nothing to poll)
 *   gpuInfo(r)                          { name, type }: the GPU's name (WEBGL_debug_renderer_info, or the adapter's
 *                                       info), its type where WebGPU says ('integrated GPU', 'discrete GPU', 'CPU')
 *   gpuClassFrom(info, classify)        'software' | 'integrated' | 'discrete' (classify: render/quality.js gpuClass)
 *   makePMREM(r)                        a PMREMGenerator for this renderer (three's, or three/webgpu's)
 *   rendererLabel(r)                    'WebGL2 · <gpu>' | 'WebGPU · <gpu>' (the F3 readout)
 *   setWebGPUModule(W), webgpuModule()  the three/webgpu module once loaded (render/gpuPath.js)
 *
 * Anything that is not a WebGPURenderer is taken for the GL path (three's WebGLRenderer, or a test's stand-in for one),
 * so the WebGL answers are what the code read before, stand-ins included.
 *
 * The places that read the renderer's GL side (docs/engine/rendering/renderer-core.md lists each, and what it does on WebGPU).
 */
let W = null;
/** The three/webgpu module, once the WebGPU path loaded it (render/gpuPath.js openRenderer). */
export const setWebGPUModule = (m) => (W = m ?? null);
export const webgpuModule = () => W;

export const isWebGPU = (r) => !!r?.isWebGPURenderer;
export const isWebGL = (r) => !!r?.isWebGLRenderer;
export const isRendererObject = (v) => !!(v && (v.isWebGLRenderer || v.isWebGPURenderer || v.isRenderer));

/** The WebGL context, or null (WebGPU, or nothing). */
export function glOf(r) {
  if (!r || isWebGPU(r)) return null;
  return r.getContext?.() ?? null;
}

/** A WebGL extension present (on WebGPU none). */
export function hasExtension(r, name) {
  if (!r || isWebGPU(r)) return false;
  return !!(r.extensions?.has?.(name) || glOf(r)?.getExtension?.(name));
}

export function maxAnisotropy(r) {
  if (isWebGPU(r)) return r.getMaxAnisotropy?.() ?? 16;
  return r.capabilities.getMaxAnisotropy();
}

/** The texture units a program may take (WebGL: MAX_TEXTURE_IMAGE_UNITS; WebGPU: the device's sampled textures per stage). */
export function maxTextures(r) {
  if (isWebGPU(r)) return r.backend?.device?.limits?.maxSampledTexturesPerShaderStage ?? 16;
  return r?.capabilities?.maxTextures;
}

/** The driver compiles programs in parallel (KHR_parallel_shader_compile); WebGPU: false (its pipelines are not polled). */
export const parallelCompile = (r) => hasExtension(r, 'KHR_parallel_shader_compile');

/** A material's program compiled (WebGL: three's program, isReady; WebGPU: true, nothing polled). */
export function programReady(r, material) {
  if (isWebGPU(r)) return true;
  const p = r.properties.get(material)?.currentProgram;
  return !!p && (p.isReady?.() ?? true);
}

/** The GPU: { name, type } (type: WebGPU's adapter type where the browser gives it, else ''). */
export function gpuInfo(r) {
  if (!isWebGPU(r)) {
    const gl = glOf(r);
    const info = gl?.getExtension?.('WEBGL_debug_renderer_info');
    return { name: info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '', type: '' };
  }
  const a = r?.backend?.device?.adapterInfo ?? r?.backend?.adapter?.info ?? null;
  if (!a) return { name: '', type: '' };
  const name = [a.description, a.vendor, a.architecture].filter(Boolean).join(' ').trim();
  return { name, type: String(a.type ?? (a.isFallbackAdapter ? 'CPU' : '')) };
}

/** The GPU's class: WebGPU's adapter type where given, else by its name (classify: render/quality.js gpuClass). */
export function gpuClassFrom(info, classify) {
  const t = String(info?.type ?? '');
  if (/cpu|software/i.test(t)) return 'software';
  if (/integrated/i.test(t)) return 'integrated';
  if (/discrete/i.test(t)) return 'discrete';
  return classify(info?.name ?? '');
}

/** A PMREMGenerator for this renderer: three's (WebGL) or three/webgpu's. */
export function makePMREM(r) {
  if (isWebGPU(r)) {
    if (!W) throw new Error('gpuAdapter.makePMREM: the three/webgpu module is not loaded (render/gpuPath.js)');
    return new W.PMREMGenerator(r);
  }
  return new THREE.PMREMGenerator(r);
}

/** The renderer's name for the F3 readout. */
export function rendererLabel(r) {
  const g = gpuInfo(r).name;
  const kind = isWebGPU(r) ? 'WebGPU' : isWebGL(r) ? 'WebGL2' : 'none';
  return g ? `${kind} · ${g}` : kind;
}
