/**
 * Shader text the same from one load to the next (WP-SHADERCACHE, FEAT-438; docs/engine/rendering/renderer-core.md
 * 'Shaders compiled once').
 *
 * A web page cannot keep a compiled program: WebGL has no program binaries and WebGPU no pipeline cache. The browser
 * keeps them itself (Chrome's and Edge's GPU shader disk cache, ANGLE's on WebGL and Dawn's on WebGPU), keyed by the
 * exact text handed to the driver: a program whose text is byte for byte last load's is taken from that cache in
 * milliseconds; one that differs by a single character is compiled again from the start (the figure's, ~105 s on a
 * Radeon 780M through ANGLE/D3D11). So the text must depend only on the engine's code and the quality tier, never on
 * the load's order, a clock, a random draw or an object's id.
 *
 * What made it differ (fixed here): three writes `#define SHADER_NAME <the material's name>` into every program's
 * vertex and fragment text, and its program cache key leaves the name out, so the materials that share a program
 * (every `pbr:<name>` of one space, the city's `mat:<kind>`s, the cars' `car:wiper:<id>`, the crews' `pirate <n>`)
 * get the text of whichever of them was compiled first: an order that the workers, the files and the background
 * compile change from one load to the next. The name is only a label for debugging tools; the line is written the
 * same in every program (stableShaderText), on the context's shaderSource, under every other hook (installed first).
 *
 *   stableShaderText(src)          → src with its SHADER_NAME line made the same for every program
 *   installStableShaderText(renderer) → whether it is on (WebGL only: a WebGPU renderer's text is WGSL, no SHADER_NAME)
 *   textHash(s)                    → a short hash of a text (FNV-1a and its length, base 36)
 *   firstDiff(a, b, context)       → null, or { line (1-based), before: [lines], after: [lines] } round the first line that differs
 */
const NAME_LINE = /^#define SHADER_NAME\b.*$/gm;
export const STABLE_NAME = '#define SHADER_NAME program';

export const stableShaderText = (src) => (typeof src === 'string' && src.includes('#define SHADER_NAME') ? src.replace(NAME_LINE, STABLE_NAME) : src);

export function installStableShaderText(renderer) {
  const gl = renderer?.getContext?.();
  if (!gl || typeof gl.shaderSource !== 'function' || gl.__stableText === true) return gl?.__stableText === true; // (=== true: a stand-in context answers any name)
  const source = gl.shaderSource;
  gl.shaderSource = function (shader, src) {
    return source.call(this, shader, stableShaderText(src));
  };
  gl.__stableText = true;
  return true;
}

export function textHash(s) {
  s = String(s ?? '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36) + '.' + s.length.toString(36);
}

export function firstDiff(a, b, context = 3) {
  if (a === b) return null;
  const A = String(a ?? '').split('\n'), B = String(b ?? '').split('\n');
  let i = 0;
  while (i < A.length && i < B.length && A[i] === B[i]) i++;
  const from = Math.max(0, i - context);
  return { line: i + 1, before: A.slice(from, i + context + 1), after: B.slice(from, i + context + 1) };
}

/** A program's key as it is from one load to the next: three's cache key with a ShaderMaterial's text ids (its shader cache's counters) taken out. */
export const stableKey = (cacheKey) => String(cacheKey ?? '').replace(/^\d+,\d+,/, 'custom,');
