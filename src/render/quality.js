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
 */
export const QUALITY_LEVELS = ['ultra', 'high', 'medium', 'low', 'lowest'];

export const QUALITY_PRESETS = {
  ultra: { scale: 1, shadows: true, shadowMap: 4096, softness: 2.5, ao: true, aoSamples: 16, bloom: true, aa: 'smaa', grade: true, post: true, ibl: true, grass: 1.2, tex: 512, hex: true, tri: true, macro: true, lodNear: 90, meshMs: 8, fog: 0.0011, fogSteps: 12, roundBark: true },
  high: { scale: 1, shadows: true, shadowMap: 2048, softness: 2, ao: true, aoSamples: 8, bloom: true, aa: 'smaa', grade: true, post: true, ibl: true, grass: 1, tex: 512, hex: true, tri: true, macro: true, lodNear: 60, meshMs: 6, fog: 0.0011, fogSteps: 8, roundBark: true },
  medium: { scale: 0.75, shadows: true, shadowMap: 2048, softness: 1.5, ao: false, aoSamples: 8, bloom: true, aa: 'fxaa', grade: true, post: true, ibl: true, grass: 0.55, tex: 512, hex: false, tri: true, macro: true, lodNear: 40, meshMs: 5, fog: 0.0009, fogSteps: 6, roundBark: true },
  low: { scale: 0.5, shadows: false, shadowMap: 1024, softness: 1, ao: false, aoSamples: 4, bloom: false, aa: 'fxaa', grade: false, post: true, ibl: true, grass: 0, tex: 256, hex: false, tri: false, macro: false, lodNear: 25, meshMs: 4, fog: 0, fogSteps: 4, roundBark: false },
  lowest: { scale: 0.35, shadows: false, shadowMap: 1024, softness: 1, ao: false, aoSamples: 4, bloom: false, aa: 'none', grade: false, post: true, ibl: true, grass: 0, tex: 256, hex: false, tri: false, macro: false, lodNear: 15, meshMs: 3, fog: 0, fogSteps: 4, roundBark: false },
};

/**
 * The soldiers' kit that shows (render/soldierFx.js, render/windows.js), by tier: the laptop's
 * integrated GPU runs medium and below, a discrete GPU high and ultra.
 *   beamSeg     samples along a laser designator's beam (its brightness follows the smoke it runs through)
 *   beamSmoke   the air's smoke sampled along it; beamHalo: the soft halo round its core;
 *   beamShimmer the motes drifting through it; dotLight: the dot lights what it lies on
 *   flareLights how many flares light the scene at once; flareGain: × their light
 *   flareTrail  points of a flare's smoke trail; flareSparks: sparks dripping off them (at once)
 *   shards      the most glass shards drawn of each kind (the simulation keeps them all)
 */
export const FX_TIERS = {
  ultra: { beamSeg: 48, beamSmoke: true, beamHalo: true, beamShimmer: true, dotLight: true, flareLights: 3, flareGain: 1, flareTrail: 96, flareSparks: 240, shards: 4000 },
  high: { beamSeg: 32, beamSmoke: true, beamHalo: true, beamShimmer: true, dotLight: true, flareLights: 2, flareGain: 1, flareTrail: 64, flareSparks: 120, shards: 4000 },
  medium: { beamSeg: 16, beamSmoke: true, beamHalo: true, beamShimmer: false, dotLight: false, flareLights: 1, flareGain: 1, flareTrail: 40, flareSparks: 48, shards: 2500 },
  low: { beamSeg: 8, beamSmoke: true, beamHalo: false, beamShimmer: false, dotLight: false, flareLights: 1, flareGain: 1, flareTrail: 24, flareSparks: 16, shards: 1200 },
  lowest: { beamSeg: 4, beamSmoke: false, beamHalo: false, beamShimmer: false, dotLight: false, flareLights: 1, flareGain: 1, flareTrail: 12, flareSparks: 0, shards: 600 },
};
/** The effects' tier of a preset (presetOf's; none: high). */
export const fxOf = (preset) => FX_TIERS[preset?.name] ?? FX_TIERS.high;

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
