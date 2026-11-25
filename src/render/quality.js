/**
 * Graphics quality presets (Graphics › Quality; render/view.js setQuality). Level 0 is the best;
 * 'auto' starts at high and steps down (and back up, never past high) by the frame time.
 *
 *   scale      render resolution × the device's pixel ratio (× the Render scale setting)
 *   shadows    the sun's shadows drawn; shadowMap its size (texels a side), fitted round what
 *              the camera looks at; softness the PCF blur radius
 *   ao         ambient occlusion (GTAO, screen space), aoSamples its samples
 *   bloom      the glow round fire, lamps, the sun on metal (HDR, before tone mapping)
 *   aa         anti-aliasing after the frame: 'smaa', 'fxaa' or 'none' (the canvas's own MSAA
 *              is lost under post-processing)
 *   grade      the colour grade: contrast, saturation, warm lights / cool shadows, vignette
 *   post       the post-processing chain at all (off: the frame straight to the screen). On at every
 *              level, the lowest with nothing in it but the tone mapping: the scene drawn into a
 *              target is another shader program for every material than one drawn to the screen
 *              (tone mapping, sRGB), and a step down to it compiled the whole scene's again (the dock
 *              had ~80 programs twice over, seconds each on D3D)
 *   ibl        the sky as image-based light (an environment map from the sky dome, PMREM)
 *   grass      the fine grass blades (render/grassFur.js), × the Grass setting
 *   tex        the material library's texels per tile (render/pbr.js; baked again on a change)
 *   hex        hex tiling of the textures (no repeats; 3 lookups each)
 *   tri        full triplanar (else the dominant axis only: stretching on slopes)
 *   macro      the textures' large-scale variation
 *   lodNear    metres within which the world's surface is meshed at full resolution
 *   meshMs     ms a frame for meshing what changed (render/worldSurface.js)
 *   fog        aerial perspective: the least fog density outdoors (per metre, exp²)
 *   fogSteps   the weather zones' fog banks as a volume: steps along each ray (render/weatherZones.js)
 *   roundBark  the trunks close by drawn round (16 sides, else 8: render/trees.js)
 *   shore      a shore's small things (render/shore.js: marram tufts, wrack, shells): the share of
 *              them drawn (≤ 1); 1 and over a tuft has 16 blades (else 10), over 1.1 24 and shadows
 *   faceNear   metres within which a face is fully animated (operator/faceAnim.js: lip sync, expressions,
 *              the gaze); faceFar: within which it still blinks; beyond, nothing moves (no cost). Both
 *              reach further through a long lens (a close-up)
 */
export const QUALITY_LEVELS = ['ultra', 'high', 'medium', 'low', 'lowest'];

export const QUALITY_PRESETS = {
  ultra: { scale: 1, shadows: true, shadowMap: 4096, softness: 2.5, ao: true, aoSamples: 16, bloom: true, aa: 'smaa', grade: true, post: true, ibl: true, grass: 1.2, tex: 512, hex: true, tri: true, macro: true, lodNear: 90, meshMs: 8, fog: 0.0011, fogSteps: 12, roundBark: true, faceNear: 9, faceFar: 18, shore: 1.3 },
  high: { scale: 1, shadows: true, shadowMap: 2048, softness: 2, ao: true, aoSamples: 8, bloom: true, aa: 'smaa', grade: true, post: true, ibl: true, grass: 1, tex: 512, hex: true, tri: true, macro: true, lodNear: 60, meshMs: 6, fog: 0.0011, fogSteps: 8, roundBark: true, faceNear: 5.5, faceFar: 10, shore: 1 },
  medium: { scale: 0.75, shadows: true, shadowMap: 2048, softness: 1.5, ao: false, aoSamples: 8, bloom: true, aa: 'fxaa', grade: true, post: true, ibl: true, grass: 0.55, tex: 512, hex: false, tri: true, macro: true, lodNear: 40, meshMs: 5, fog: 0.0009, fogSteps: 6, roundBark: true, faceNear: 4, faceFar: 7, shore: 0.65 },
  low: { scale: 0.5, shadows: false, shadowMap: 1024, softness: 1, ao: false, aoSamples: 4, bloom: false, aa: 'fxaa', grade: false, post: true, ibl: true, grass: 0, tex: 256, hex: false, tri: false, macro: false, lodNear: 25, meshMs: 4, fog: 0, fogSteps: 4, roundBark: false, faceNear: 3, faceFar: 5, shore: 0.4 },
  lowest: { scale: 0.35, shadows: false, shadowMap: 1024, softness: 1, ao: false, aoSamples: 4, bloom: false, aa: 'none', grade: false, post: true, ibl: true, grass: 0, tex: 256, hex: false, tri: false, macro: false, lodNear: 15, meshMs: 3, fog: 0, fogSteps: 4, roundBark: false, faceNear: 2, faceFar: 3.5, shore: 0.25 },
};

/** The preset of a level (0 ultra .. 4 lowest), clamped. */
export function presetOf(level) {
  const k = Math.max(0, Math.min(QUALITY_LEVELS.length - 1, Math.round(level)));
  return { name: QUALITY_LEVELS[k], ...QUALITY_PRESETS[QUALITY_LEVELS[k]] };
}

/** The level of a quality setting ('auto' -> null: the view keeps its own). */
export function levelOf(quality) {
  const k = QUALITY_LEVELS.indexOf(quality);
  return k < 0 ? null : k;
}

/** Auto never climbs past this (ultra only when chosen). */
export const AUTO_BEST = 1;

/**
 * Surveillance by level (render/surveil.js): mirrors drawn as planar reflections (a second render
 * of the scene from the mirrored eye, mirrorRes texels a side, at most `mirrors` of them, the
 * nearest) or, below, a polished surface that shows the sky's light (no extra render); the monitor
 * wall's camera feeds rendered feedRes texels wide, feedHz times a second each, feedsPerFrame of
 * them at most in one frame (the rest wait their turn).
 */
export const SURVEIL_QUALITY = {
  ultra: { mirror: 'planar', mirrors: 3, mirrorRes: 1024, feedRes: 512, feedHz: 15, feedsPerFrame: 2 },
  high: { mirror: 'planar', mirrors: 1, mirrorRes: 512, feedRes: 320, feedHz: 8, feedsPerFrame: 1 },
  medium: { mirror: 'env', mirrors: 0, mirrorRes: 0, feedRes: 256, feedHz: 4, feedsPerFrame: 1 },
  low: { mirror: 'env', mirrors: 0, mirrorRes: 0, feedRes: 160, feedHz: 2, feedsPerFrame: 1 },
  lowest: { mirror: 'env', mirrors: 0, mirrorRes: 0, feedRes: 96, feedHz: 1, feedsPerFrame: 1 },
};
