/**
 * Whether a scene is all in (window.fire.sceneReady(); the loading screen waits on it, captures
 * too): the full figures drawn (main.js figuresStatus), the world's surface meshed once
 * (render/worldSurface.js ready; nothing to wait for while the cubes are drawn instead), the
 * library's textures baked, and every shader program drawn so far compiled, with none new for a
 * moment (render/asyncCompile.js idle: a mesh still waiting on its program is drawn plain), and the library files
 * its things are drawn from loaded (FEAT-200: files { ready }, the kraken's: render/kraken.js filesReady).
 *
 *   sceneStatus({ figures, asyncCompile, surface, baking, files, settleMs }) -> { ready, figures, surface, compiling, files }
 */
export function sceneStatus({ figures, asyncCompile = null, surface = null, baking = false, files = null, settleMs = 1500 }) {
  const surfaceReady = !surface || !surface.visible || !!surface.ready;
  const compiling = asyncCompile?.stats.pending ?? 0;
  const programsIn = !asyncCompile || asyncCompile.idle(settleMs);
  return {
    ready: !!figures?.ready && surfaceReady && programsIn && !baking && (files?.ready ?? true),
    figures: !!figures?.ready,
    surface: surfaceReady,
    compiling,
    baking: !!baking,
    files: files?.ready ?? true,
  };
}
