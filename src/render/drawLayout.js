import * as THREE from 'three';

/**
 * (WP-OPCOMPILE4, FEAT-337) What a WebGL program is drawn with, kept to what its link foresaw, so ANGLE on D3D11 does not
 * compile it a second time at its first draw, on the GPU process's thread, the page waiting (docs/engine/rendering/
 * renderer-core.md 'The figure's programs never compiled at their first draw').
 *
 * ANGLE's D3D11 back end links a program (in the background, KHR_parallel_shader_compile) for a default vertex input layout
 * (every attribute the shader reads as a float given as floats, or in a format D3D reads as floats itself) and a default
 * set of pixel outputs (the shader's first output alone). Drawn with anything else, it writes another HLSL text for that
 * draw and compiles it there and then, synchronously: the program's completion status said ready, the page still waits as
 * long as the driver takes. For the figure's programs that is about their whole compile again (~40 s on a Radeon 780M for
 * the near one in the pasture). Two causes, two cuts:
 *
 *  - the outputs: a figure's program drawn into the scene's target with the velocity's and the SSR's outputs (render/
 *    velocity.js) is drawn there with its first output only (velocitySolo: its draw buffers [0, NONE, …]); its motion and
 *    material outputs are written by a small program of its own right after (its twin: operator/shader.js
 *    makeOperatorMotion), whose own second compile takes milliseconds.
 *  - the vertex input: an attribute the shader reads as a float but given as integers not normalized (three's skinIndex,
 *    a Uint16BufferAttribute) has no D3D format read as floats: ANGLE converts it in the shader, a vertex shader of its
 *    own. floatAttributes gives such attributes as floats (Float32, the same numbers: every integer under 2^24 is exact),
 *    once, before the geometry's first draw.
 *
 *   floatAttributes(geometry)  → how many attributes were turned to floats now (0: none, or done before)
 *   needsFloat(attribute)      → whether an attribute is one of those
 */

const INTS = [Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array];
const DONE = new WeakSet(); // the float attributes made here (an attribute set on the geometry later is looked at again)

/** Whether an attribute is read as floats from integers not normalized (a vertex conversion ANGLE's D3D11 writes into the shader). */
export function needsFloat(a) {
  if (!a || a.isInterleavedBufferAttribute || a.normalized) return false;
  // (one read as integers by the shader (three's IntType: vertexAttribIPointer) is native: left as it is)
  if (a.gpuType === THREE.IntType) return false;
  if (a.isFloat16BufferAttribute) return false;
  return INTS.some((T) => a.array instanceof T);
}

/** The geometry's integer attributes read as floats given as Float32 (the same values), once; → how many were changed now. */
export function floatAttributes(geometry) {
  if (!geometry?.attributes) return 0;
  let n = 0;
  for (const [k, a] of Object.entries(geometry.attributes)) {
    if (DONE.has(a) || !needsFloat(a)) continue;
    const f = new THREE.BufferAttribute(new Float32Array(a.array), a.itemSize, false);
    f.name = a.name;
    f.usage = a.usage;
    if (a.updateRanges?.length) f.updateRanges = a.updateRanges.slice();
    DONE.add(f);
    geometry.setAttribute(k, f);
    n++;
  }
  return n;
}
