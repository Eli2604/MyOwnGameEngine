import RULES from '../files/rules/shaderCompile.json' with { type: 'json' };

/**
 * three's shader error check by the rules (WP-RIGLOAD, FEAT-372; src/files/rules/shaderCompile.json checkShaderErrors):
 * on under the dev server and in node (the tests), off in a built page; ?shaderChecks=1 or 0 for one visit.
 *
 * With it on, the first use of each program reads its info logs (three's onFirstUse): on D3D11 (ANGLE) that read waits
 * till the driver has compiled and linked it, and on the lead's timing of the Rig's open it was 148 of 150 s. Off, three
 * reads the program's uniforms there instead, which wait the same for a program not linked yet: what keeps the page
 * going is the background compile (render/asyncCompile.js: nothing drawn with a program before it says it is ready).
 * Off, a shader that fails to compile is not reported with its line: the dev server keeps it on.
 *
 *   shaderChecksOn({ mode, dev, search })   → boolean (pure: the rules' mode, whether this is the dev server, the page's query)
 *   applyShaderChecks(renderer)             → whether they are on (sets renderer.debug.checkShaderErrors)
 */
export function shaderChecksOn({ mode = RULES.checkShaderErrors?.mode ?? 'dev', dev = isDev(), search = pageSearch() } = {}) {
  const q = /[?&]shaderChecks=([01])/.exec(search ?? '');
  if (q) return q[1] === '1';
  if (mode === true || mode === 'on') return true;
  if (mode === false || mode === 'off') return false;
  return !!dev;
}

/** A development page unless a build marked itself (globalThis.MOGE_BUILD = true): src/ runs unbundled too (scripts/serve.mjs, test/unbundled.test.js), so no import.meta.env; node and the dev servers: true. */
export function isDev() {
  return globalThis.MOGE_BUILD !== true;
}

function pageSearch() {
  return globalThis.location?.search ?? '';
}

export function applyShaderChecks(renderer, opts) {
  const on = shaderChecksOn(opts);
  if (renderer?.debug) renderer.debug.checkShaderErrors = on;
  return on;
}
