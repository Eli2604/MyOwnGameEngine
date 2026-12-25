/**
 * The air kernels (sim/gpu/airKernels.js AIR_WGSL) as plain WGSL functions, for three's node compute (TSL) on the
 * WebGPU render path (render/tslAir.js; ENG-15, AAA roadmap A15 stage 3).
 *
 * The kernels are not written twice: this rewrites the one WGSL module mechanically, so what runs on the renderer's
 * device is line for line what test/gpuAir.test.js checks against the CPU (its emulation always, the WGSL itself on a
 * real GPU when node has one). The rewrite:
 *
 *  - the bindings go: the six storage buffers become the named storage nodes three declares (`air_fields.value[…]`,
 *    `air_tmp`, `air_geom`, `air_src`, `air_rad`, `air_tables`), the uniform block a read-only u32 storage buffer
 *    (`air_params`) unpacked into a private `P` at the start of each kernel (bitcast for the f32 members);
 *  - each `@compute` entry point becomes `fn air_<name>(a: u32, …) -> u32`: the cell is three's instanceIndex
 *    (passed in), `return;` returns 0u, and one dummy argument per buffer (the element 0 of each) makes the TSL
 *    graph use every storage node, so three binds them all (the shared helpers read them);
 *  - the radiation blur's pass (bind group 1 there) comes in as four arguments into a private `BP`.
 *
 * Pure strings: no three here (sim/ never imports render/ or three's node modules). The TSL nodes are built in
 * render/tslAir.js.
 */
import { AIR_WGSL } from './airKernels.js';
import { PARAM_U32, PARAM_F32 } from './airLayout.js';

/** The storage buffers by their name in the GPU layout, and the name three declares each under. */
export const AIR_BUFFERS = ['fields', 'tmp', 'geom', 'src', 'rad', 'tables'];
export const bufferName = (k) => `air_${k}`;
export const PARAMS_NAME = 'air_params';
/** The kernels (entry points) and the arguments each takes after the cell. */
export const AIR_KERNELS = ['velocity', 'advect', 'mixHeat', 'radiation'];
const EXTRA = { radiation: ['axis', 'srcIdx', 'dstIdx', 'mode'] };
/** The dummy arguments (one per storage buffer, the params last): their order in every kernel's call. */
export const DUMMIES = [...AIR_BUFFERS.map((k) => `d_${k}`), 'd_params'];

const ENTRY = /@compute @workgroup_size\(\d+\)\r?\nfn (\w+)\(@builtin\(global_invocation_id\) gid: vec3u, @builtin\(num_workgroups\) nwg: vec3u\) \{\r?\n {2}let a = cell\(gid, nwg\);\r?\n([\s\S]*?)\r?\n\}\r?\n/g;
const BINDING = /^@group\((\d)\) @binding\((\d)\) var<([^>]+)> (\w+): ([^;]+);\r?$/gm;

/** The WGSL that unpacks the params buffer into a Params (the struct of airKernels.js, same member order). */
function paramsLoader() {
  const n = PARAM_U32.length;
  const parts = [...PARAM_U32.map((_, i) => `${PARAMS_NAME}.value[${i}u]`), ...PARAM_F32.map((_, i) => `bitcast<f32>(${PARAMS_NAME}.value[${n + i}u])`)];
  return `fn airParams() -> Params {\n  return Params(\n    ${parts.join(',\n    ')});\n}\n`;
}

/**
 * The kernels as functions: { prelude, kernels: { velocity, advect, mixHeat, radiation }, words } where prelude is
 * the module's shared code (structs, constants, helpers, the private P and BP, the params' loader) and each kernel
 * one `fn air_<name>(…) -> u32` (for three's wgslFn, which takes one function with the prelude as an include).
 * `words` is the number of u32 words in the params buffer.
 */
export function airKernelFunctions(src = AIR_WGSL) {
  const kernels = {};
  let rest = src.replace(ENTRY, (_, name, body) => {
    const extra = (EXTRA[name] ?? []).map((p) => `${p}: u32`);
    const dummies = DUMMIES.map((d) => `${d}: ${d === 'd_params' ? 'u32' : 'f32'}`);
    const args = ['a: u32', ...extra, ...dummies].join(', ');
    const setPass = EXTRA[name] ? `  BP = Blur(${EXTRA[name].join(', ')});\n` : '';
    const b = body.replace(/return;/g, 'return 0u;');
    kernels[name] = `fn air_${name}(${args}) -> u32 {\n  P = airParams();\n${setPass}${b}\n  return 0u;\n}\n`;
    return '';
  });
  rest = rest.replace(BINDING, (_, g, b, kind, name, type) => {
    if (kind === 'uniform') return `var<private> ${name}: ${type};`;
    return '';
  });
  const access = new RegExp(`\\b(${AIR_BUFFERS.join('|')})\\[`, 'g');
  rest = rest.replace(access, (_, k) => `${bufferName(k)}.value[`);
  for (const k of Object.keys(kernels)) kernels[k] = kernels[k].replace(access, (_, b) => `${bufferName(b)}.value[`);
  const missing = AIR_KERNELS.filter((k) => !kernels[k]);
  if (missing.length) throw new Error(`air kernels not found in the WGSL: ${missing.join(', ')}`);
  return { prelude: rest + '\n' + paramsLoader(), kernels, words: PARAM_U32.length + PARAM_F32.length };
}
