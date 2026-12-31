import { FILM_LOOK_TIERS } from '../cinema/filmStyles.js';
import PROBE_GI_RULES from '../files/rules/probeGI.json' with { type: 'json' };
import TAA_RULES from '../files/rules/taa.json' with { type: 'json' };
import SHADOW_RULES from '../files/rules/shadows.json' with { type: 'json' };
import SKY_RULES from '../files/rules/sky.json' with { type: 'json' };
import TRIM_RULES from '../files/rules/buildingTrim.json' with { type: 'json' };
import SNOW_RULES from '../files/rules/snow.json' with { type: 'json' };
import EDGE_DECAL_RULES from '../files/rules/edgeDecals.json' with { type: 'json' };
import SSR_RULES from '../files/rules/ssr.json' with { type: 'json' };
import VFOG_RULES from '../files/rules/volumetricFog.json' with { type: 'json' };
import CAUSTIC_RULES from '../files/rules/caustics.json' with { type: 'json' };
import CROWD_HAIR_RULES from '../files/rules/crowdHair.json' with { type: 'json' };
import DOF_RULES from '../files/rules/portraitDof.json' with { type: 'json' };
/**
 * Graphics quality presets (Graphics › Quality; render/view.js setQuality). Level 0 is the best;
 * 'auto' starts by the GPU (startLevel: high on a discrete one, medium on an integrated one) and
 * steps down, and up as far as ultra, by the frame time (autoStep).
 *
 *   scale      render resolution × the device's pixel ratio (× the Render scale setting)
 *   shadows    the sun's shadows drawn; shadowMap its size (texels a side), fitted round what
 *              the camera looks at; softness the PCF blur radius; shadowEvery: frames between
 *              its redraws (render/view.js shadowUpdate: at once on a big refit); it is the far cascade
 *              where the tier has near ones (TIER_SECTIONS.cascades, FEAT-346: farEvery then)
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
 *   fogSteps   the weather zones' fog banks as a volume: steps along each ray (render/weatherZones.js; the
 *              points' fallback, without the post-processing)
 *   mediaSteps the one media pass (render/media.js): steps along each ray through the fog banks, the dust and
 *              the air grid's smoke together (shared by their spans' lengths)
 *   roundBark  the trunks close by drawn round (16 sides, else 8: render/trees.js)
 *   shore      a shore's small things (render/shore.js: marram tufts, wrack, shells): the share of
 *              them drawn (≤ 1); 1 and over a tuft has 16 blades (else 10), over 1.1 24 and shadows
 *   faceNear   metres within which a face is fully animated (operator/faceAnim.js: lip sync, expressions,
 *              the gaze); faceFar: within which it still blinks; beyond, nothing moves (no cost). Both
 *              reach further through a long lens (a close-up)
 *   clouds     the clouds in the sky (render/clouds.js): 'flat' the shaded layer the dome looks up
 *              through (a few texture lookups a pixel), 'volume' the layer marched as a volume:
 *              cloudSteps along each ray, cloudLight steps toward the sun at each (the cloud's own
 *              shadow), at cloudRes × the frame's resolution (blended over the frames), out to
 *              cloudRange m; cloudShafts: steps for the sun's beams under a broken sky (0: none);
 *              cloudRain: steps through the rain shafts under the base (PLAN3 DE)
 *   creakDetail the boards' creak (audio/footsteps.js creakVoice): 0 a band of noise, 1 one glide,
 *              2 the slip in pulses with the nail's squeak and the knock, 3 with frost's tick;
 *              creakVoices: creaks sounding at once (audio/sound.js creak)
 *   voiceDetail a human's vocal sounds (audio/voice.js renderVocal): formants within voiceNear m (2 past it,
 *              1 past 3×); vocalVoices: vocal sounds at once (audio/sound.js vocal: a quieter one dropped)
 *   frostRes   octaves of a car's frost pattern on its glass; carSnowSeg: cells a side of the snow on
 *              its roof, bonnet and boot; plume: the most exhaust puffs at once (render/carWinter.js)
 *   mirrorEvery frames between the water's planar mirror drawn again (render/waterMirror.js mirrorDue: the
 *              whole scene drawn a second time; at once on a cut or a fast turn)
 *   detailPx   a mesh under this many pixels across on the screen is not drawn that frame; shadowPx: under
 *              this many it casts no shadow into the sun's map (render/detailCull.js; 0: all of them). On
 *              the integrated GPU a frame is mostly its draw calls: a thing a pixel across costs a draw
 *   occludeRays rays a frame from the eye to each thing the voxel world may hide (render/culling.js: a figure,
 *              a vehicle, an animal behind a wall or a hill is left out of the eye's draws; 0: none hidden);
 *              occludeHold: frames in a row wholly hidden before it goes (shown again at once); occludeFar: m
 *              within which they are looked at; occludeChunks: rays a look at each batch of the world's
 *              surface besides its 8 corners (its box: a hill's far side, the street behind a block; one frame in eight while it
 *              is shown, every frame once hidden, hidden after twice the hold; 0: none hidden)
 *   carBody    a plain car's shaped body (render/carShape.js): 0 coarse sections, no clear coat; 1; 2
 *              finer sections; frostTex: the frost crystals' texture (px a side, render/carWinter.js)
 *
 * The audit's fields (PLAN3 CF, "quality scales with the hardware"): medium and below keep the
 * numbers these features were tuned to on the laptop (Intel UHD); high and ultra get more. Read at
 * run time through LIVE (below), so a switch changes a number, never a shader:
 *   tex        (above) 1024 on high and ultra: the scanned CC0 sets (assets/textures, 1K) at their
 *              own resolution; aniso: the arrays' anisotropic filtering (render/pbr.js)
 *   waterMirror the water's planar mirror, × the frame's size (render/waterMirror.js)
 *   figFar     m within which a city's people are full figures, not the instanced far crowd
 *              (render/enemies.js FIGURE_FAR); figFull: the most figures at full detail at once
 *              (render/lod.js budgets); figDetail: m within which a figure has its full sculpt (else
 *              its 'low' one, operator/rig.js detailFor); animRates: frames between a figure's
 *              animation updates by its level of detail (render/enemies.js FIGURE_LOD.rates)
 *   creatureLod × the creatures' detail distances (fur shells, small parts: render/animals.js,
 *              monkeys.js, giantSpider.js, kraken.js)
 *   leafNear   m within which a tree has all its leaf cards (render/trees.js leafShare); leafShadow:
 *              m within which its leaves cast their shadow (and within the sun's map: render/view.js shadowFit)
 *   hair       a man's groomed hair (operator/hairGroom.js, sim/groom.js hairLod): 3 strands and all
 *              the cards up close, 2 strands and 60 % of them, 1 shells only (4), 0 painted
 *   hairNear   m within which the strands are drawn (the shells to 2.5× as far)
 *   cloth      clothes by patterns (operator/clothFigure.js, sim/clothDrape.js clothLod): 0 the baked drape
 *              only, 1 its live panels (a skirt, a cape, a coat's tails) simulated close up with 3
 *              iterations, 2 with 5, 3 with 8 twice a frame
 *   clothNear  m within which a man's live panels are simulated (past it: the drape skinned)
 *   traceN     the trace maps' size (sim/traceMap.js, FEAT-197: texels a side per layer; 0 none): wet, mud,
 *              stains and sand where they touched, on the nearest figures' skin, clothes and hair
 *   traceNear  m within which a figure has a trace map; traceMax how many at most (the nearest)
 *   cover      × the ground cover's reach (grass tufts, flowers, mushrooms: render/groundCover.js)
 *   sprayNear  m within which the sea's impacts throw all their spray (render/waveSpray.js)
 *   flameNear  m within which a fire draws all its flame particles (render/flames.js FLAME_LOD)
 *   smokeSteps steps along each ray of the volumetric smoke (render/volume.js)
 *   viewReach  × how far the edge ground reaches before the haze (render/edgeGround.js) and the far plane
 *   crowdNear  × the city's people near the camera simulated and drawn as full figures
 *              (world/life/crowd.js CROWD.maxNear, world/life/life.js LIFE.maxNear: their count, not their rules)
 *   oceanSeg   × the ocean's rings and segments (render/ocean.js, at a world's build)
 *   sandHaze   layers of the blowing sand's haze over the ground in a strong wind (render/sand.js; 0: none, the grains only)
 *   puddleWaves × the size of the rain puddles' wave simulation round the eye (render/puddleWaves.js; 0: the rain's rings drawn without it)
 *   groundRamp columns a gentle slope's one-voxel terraces are looked along for their edges, to lay
 *              them onto one ramp (render/mesher.js: terraces up to ~1.3× it wide come out one slope)
 *   keepPlaces places left whose built surface and props are kept, hidden (a jump back: no rebuild)
 *   beam       the beams of torches, flood lights and headlights in the air (render/lightBeams.js):
 *              0 a smooth cone soft at its rim; 1 the smoke sampled along it, motes drifting in it;
 *              2 more sides to it and a hot core along its axis
 *   firefly    the frame's firefly guard before the bloom (render/post.js FIREFLY): 1 NaN and +Inf made
 *              safe and the luminance capped; 2 also a lone pixel far over its neighbours pulled down
 *   hexGround  without hex tiling, the ground layers marked for it (render/pbr.js hex 2: the beach's sand)
 *              hex-tiled still (three taps where they are): its dimples a lattice from above otherwise
 *   snowDrift  the blowing snow's puffs at most (render/snowDrift.js: a ground blizzard, spindrift; 0 none)
 *   hail       the hailstones drawn at most, falling and lying (render/hail.js; PLAN3 DM)
 *   cenote     a cenote's weather drawn (render/cenote.js, render/rain.js; PLAN3 EZ): 0 its roots and vines (4 in 10)
 *              and the sun's patch only; 1 the pours over its lip (3), drops off the roots (80 in the air), 6 in 10 of
 *              what hangs; 2 six pours, 200 drops, all that hangs; 3 all eight pours, 400 drops
 *   roadIce    the road's film (sim/roadIce.js) on the world's surface (render/roadIce.js): 0 none,
 *              1 wet darker and glossy, black ice's glaze, frost's white; 2 the water standing in the
 *              hollows, the frost's crystals, a ragged edge to its texels; 3 the frost's glints
 *   taa        temporal anti-aliasing (render/taa.js; FEAT-339): { on, jitter (the Halton points in its cycle), sharpen
 *              (RCAS, stops: 0 the most, -1 none), upscale (TAAU: the canvas at the device's pixels, the scene at
 *              scale) }: src/files/rules/taa.json tiers. Where on, the tier's aa is the fallback only
 *   ssr        screen-space reflections (render/ssr.js, its pass in render/post.js; AAA-14, WP-SSR): { on, res (its share
 *              of the frame a side), steps, refine, maxDist m, maxRough }: src/files/rules/ssr.json tiers. On high and
 *              ultra only, and only with the TAA on (render/ssr.js ssrConfig)
 *   vfog       the volumetric fog (render/froxelFog.js, its pass in render/post.js; AAA-24, WP-FOG): { on, rows, slices,
 *              far m, lights, history, steps (the WebGPU path's march) }: src/files/rules/volumetricFog.json tiers. Off at
 *              low and lowest; Graphics › Volumetric fog turns it off on every tier
 *   specOcc    specular occlusion's strength 0..1 (render/specularOcclusion.js; AAA-24): volumetricFog.json specOcc.tiers;
 *              on where the tier's ambient occlusion is (high, ultra)
 *   aoBent     GTAO's bent normals' strength 0..1 (render/specularOcclusion.js installBentNormals; WP-FOG2): volumetricFog.json
 *              bent.tiers; the diffuse and the specular occlusion by the bent cone where the AO is (high, ultra; WebGL)
 *   caustics   the light's net under the water and its flicker over it (render/caustics.js; FEAT-370): { on, above, k }:
 *              src/files/rules/caustics.json tiers. Off on low and lowest, under the water from medium, over it from high
 *   lights     the light rig's real lights (render/lightRig.js): point and spot lights used, and how many
 *              of them cast shadows; made once at the start tier's counts (a light added later compiles
 *              every lit shader again), a tier change uses fewer or more of those, never makes one
 */
export const QUALITY_LEVELS = ['ultra', 'high', 'medium', 'low', 'lowest'];

export const QUALITY_PRESETS = {
  ultra: { traceN: 128, traceNear: 12, traceMax: 8, scale: 1, shadows: true, shadowEvery: 1, shadowMap: 4096, softness: 2.5, ao: true, aoSamples: 16, bloom: true, aa: 'smaa', grade: true, post: true, ibl: true, grass: 1.2, tex: 1024, hex: true, tri: true, macro: true, lodNear: 90, meshMs: 8, fog: 0.0011, fogSteps: 12, mediaSteps: 48, roundBark: true, faceNear: 9, faceFar: 18, shore: 1.3, clouds: 'volume', cloudSteps: 40, cloudLight: 5, cloudRes: 0.5, cloudRange: 16000, cloudShafts: 8, cloudRain: 12, creakDetail: 3, creakVoices: 8, voiceDetail: 4, voiceNear: 40, vocalVoices: 8, frostRes: 5, carSnowSeg: 28, plume: 2400, carBody: 2, frostTex: 1024, aniso: 16, waterMirror: 0.75, figFar: 40, figFull: 10, figDetail: 18, animRates: [1, 1, 2, 4], creatureLod: 2, leafNear: 40, leafShadow: 220, cover: 1.3, sprayNear: 260, flameNear: 24, smokeSteps: 160, viewReach: 1.4, crowdNear: 2, oceanSeg: 1.5, groundRamp: 32, keepPlaces: 2, beam: 2, firefly: 2, hexGround: true, roadIce: 3, snowDrift: 4000, hair: 3, hairNear: 6, cloth: 3, clothNear: 10, detailPx: 0, shadowPx: 0, occludeRays: 14, occludeChunks: 8, occludeHold: 3, occludeFar: 600, mirrorEvery: 1, sandHaze: 10, puddleWaves: 1.5, hail: 5000, cenote: 3, lights: { point: 12, spot: 8, pointShadows: 2, spotShadows: 3 } },
  high: { traceN: 128, traceNear: 8, traceMax: 6, scale: 1, shadows: true, shadowEvery: 1, shadowMap: 2048, softness: 2, ao: true, aoSamples: 8, bloom: true, aa: 'smaa', grade: true, post: true, ibl: true, grass: 1, tex: 1024, hex: true, tri: true, macro: true, lodNear: 60, meshMs: 6, fog: 0.0011, fogSteps: 8, mediaSteps: 32, roundBark: true, faceNear: 5.5, faceFar: 10, shore: 1, clouds: 'volume', cloudSteps: 26, cloudLight: 4, cloudRes: 1 / 3, cloudRange: 12000, cloudShafts: 6, cloudRain: 8, creakDetail: 3, creakVoices: 6, voiceDetail: 3, voiceNear: 30, vocalVoices: 6, frostRes: 4, carSnowSeg: 20, plume: 1600, carBody: 2, frostTex: 1024, aniso: 16, waterMirror: 0.5, figFar: 30, figFull: 6, figDetail: 10, animRates: [1, 2, 3, 6], creatureLod: 1.4, leafNear: 28, leafShadow: 150, cover: 1.15, sprayNear: 200, flameNear: 16, smokeSteps: 128, viewReach: 1.2, crowdNear: 1.5, oceanSeg: 1.25, groundRamp: 24, keepPlaces: 1, beam: 2, firefly: 2, hexGround: true, roadIce: 2, snowDrift: 3000, hair: 2, hairNear: 4, cloth: 2, clothNear: 7, detailPx: 0, shadowPx: 0, occludeRays: 12, occludeChunks: 8, occludeHold: 3, occludeFar: 500, mirrorEvery: 1, sandHaze: 8, puddleWaves: 1, hail: 3500, cenote: 3, lights: { point: 12, spot: 8, pointShadows: 2, spotShadows: 3 } },
  medium: { traceN: 64, traceNear: 5, traceMax: 3, scale: 0.75, shadows: true, shadowEvery: 2, shadowMap: 2048, softness: 1.5, ao: false, aoSamples: 8, bloom: true, aa: 'fxaa', grade: true, post: true, ibl: true, grass: 0.55, tex: 512, hex: false, tri: true, macro: true, lodNear: 40, meshMs: 5, fog: 0.0009, fogSteps: 6, mediaSteps: 24, roundBark: true, faceNear: 4, faceFar: 6, shore: 0.65, clouds: 'volume', cloudSteps: 16, cloudLight: 2, cloudRes: 0.25, cloudRange: 8000, cloudShafts: 0, cloudRain: 6, creakDetail: 2, creakVoices: 4, voiceDetail: 3, voiceNear: 20, vocalVoices: 5, frostRes: 3, carSnowSeg: 14, plume: 900, carBody: 1, frostTex: 512, aniso: 8, waterMirror: 0.5, figFar: 23, figFull: 4, figDetail: 6, animRates: [1, 2, 4, 8], creatureLod: 1, leafNear: 20, leafShadow: 90, cover: 1, sprayNear: 160, flameNear: 12, smokeSteps: 96, viewReach: 1, crowdNear: 1, oceanSeg: 1, groundRamp: 24, keepPlaces: 1, beam: 1, firefly: 2, hexGround: true, roadIce: 2, snowDrift: 1500, hair: 1, hairNear: 3, cloth: 1, clothNear: 4, detailPx: 1, shadowPx: 3, occludeRays: 10, occludeChunks: 6, occludeHold: 3, occludeFar: 400, mirrorEvery: 2, sandHaze: 5, puddleWaves: 0.6, hail: 2200, cenote: 2, lights: { point: 10, spot: 6, pointShadows: 2, spotShadows: 2 } },
  low: { traceN: 32, traceNear: 3, traceMax: 2, scale: 0.5, shadows: false, shadowEvery: 2, shadowMap: 1024, softness: 1, ao: false, aoSamples: 4, bloom: false, aa: 'fxaa', grade: false, post: true, ibl: true, grass: 0, tex: 256, hex: false, tri: false, macro: false, lodNear: 25, meshMs: 4, fog: 0, fogSteps: 4, mediaSteps: 16, roundBark: false, faceNear: 3, faceFar: 5, shore: 0.4, clouds: 'flat', cloudRange: 8000, creakDetail: 1, creakVoices: 3, voiceDetail: 2, voiceNear: 14, vocalVoices: 4, frostRes: 2, carSnowSeg: 8, plume: 400, carBody: 1, frostTex: 256, aniso: 8, waterMirror: 0.35, figFar: 18, figFull: 3, figDetail: 5, animRates: [1, 3, 6, 12], creatureLod: 0.8, leafNear: 14, leafShadow: 45, cover: 0.75, sprayNear: 120, flameNear: 10, smokeSteps: 64, viewReach: 0.85, crowdNear: 1, oceanSeg: 0.8, groundRamp: 16, keepPlaces: 1, beam: 1, firefly: 1, hexGround: true, roadIce: 1, snowDrift: 600, hair: 0, hairNear: 2, cloth: 0, clothNear: 0, detailPx: 1.5, shadowPx: 4, occludeRays: 8, occludeChunks: 6, occludeHold: 3, occludeFar: 300, mirrorEvery: 3, sandHaze: 3, puddleWaves: 0, hail: 1200, cenote: 1, lights: { point: 8, spot: 4, pointShadows: 0, spotShadows: 1 } },
  lowest: { traceN: 0, traceNear: 0, traceMax: 0, scale: 0.35, shadows: false, shadowEvery: 2, shadowMap: 1024, softness: 1, ao: false, aoSamples: 4, bloom: false, aa: 'none', grade: false, post: true, ibl: true, grass: 0, tex: 256, hex: false, tri: false, macro: false, lodNear: 15, meshMs: 3, fog: 0, fogSteps: 4, mediaSteps: 10, roundBark: false, faceNear: 2, faceFar: 3.5, shore: 0.25, clouds: 'flat', cloudRange: 6000, creakDetail: 0, creakVoices: 2, voiceDetail: 2, voiceNear: 8, vocalVoices: 3, frostRes: 1, carSnowSeg: 4, plume: 160, carBody: 0, frostTex: 128, aniso: 8, waterMirror: 0.25, figFar: 14, figFull: 2, figDetail: 4, animRates: [2, 4, 8, 16], creatureLod: 0.6, leafNear: 10, leafShadow: 30, cover: 0.5, sprayNear: 90, flameNear: 8, smokeSteps: 48, viewReach: 0.7, crowdNear: 1, oceanSeg: 0.6, groundRamp: 12, keepPlaces: 0, beam: 0, firefly: 1, hexGround: false, roadIce: 1, snowDrift: 0, hair: 0, hairNear: 1.5, cloth: 0, clothNear: 0, detailPx: 2, shadowPx: 4, occludeRays: 8, occludeChunks: 6, occludeHold: 3, occludeFar: 250, mirrorEvery: 4, sandHaze: 0, puddleWaves: 0, hail: 600, cenote: 0, lights: { point: 6, spot: 3, pointShadows: 0, spotShadows: 1 } },
};

/**
 * The soldiers' kit that shows (render/soldierFx.js, render/windows.js), by tier: the laptop's
 * integrated GPU runs medium and below, a discrete GPU high and ultra.
 *   beamSeg     samples along a laser designator's glow (its brightness follows the air it runs through)
 *   beamSmoke   the air's smoke sampled along it; beamHalo: the dot's wider halo;
 *   beamShimmer the finer grain of the dust drifting through it; dotLight: the dot lights what it lies on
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
/**
 * The modules' sections of the presets (PLAN3 EA: one setting drives them all; the Graphics menu and
 * the governor's steps reach each). Each module reads its own through presetOf(level)[key] or
 * tiersOf(key) (its old table's name kept for it: APE_TIERS = tiersOf('apes')).
 *   apes, monkeys     the sculpted creatures (render/apes.js, render/monkeys.js): cell × the sculpt's grid,
 *                     shells of hair on the nearest, lod m to the middle and far level, far m, near: how many at the finest
 *   fish              the sea's schools (render/seaLife.js): far m, frac of a school's fish drawn, detail
 *   grassLod          the land's grass tufts by distance (render/groundCover.js, render/coverLod.js, PLAN3 HG): all in
 *                     full within near m, midFrac of them a simpler tuft to mid m, farFrac a crossed card to far m
 *   seabed            the sea's plants the same way (render/underseaDressing.js: kelp, sea grass, sea whips; a ribbon of
 *                     6, 2, 1 rows), and bed: m within which the shells, rubble, sponges and stones of a reef are drawn;
 *                     the coral heads in full within coralNear m, coralFrac of them a simpler head to coralFar m, none past it
 *   sky               the night sky (render/nightSky.js): starMag the faintest star, milky, meteors' pool, aurora, auroraSeg, twinkle
 *   marks             the ground's marks (render/groundMarks.js): radius m, tiles, prints, shadow, micro
 *   dust, dustDraw    the dust off the ground: its grid (sim/groundDust.js: cell m, n cells, hz) and its volume
 *                     drawn (render/groundDust.js: slices, sunSteps, hz uploads a second)
 *   commandWall       the monitor wall's headcams (render/commandWall.js): res px, perFrame, hz, near m
 *   brass, mags       how many spent cases and dropped magazines may lie (render/brass.js)
 *   fx                the soldiers' kit that shows (FX_TIERS above)
 *   particles         the one particle system (render/particles.js): glow, lit: the pools' sizes (the emissive
 *                     kinds, a ring; the lit ones, sorted); sort: the lit ones back to front each frame; near: m
 *                     past which a burst thins out (fewer, bigger: count × size² kept)
 *   bubbles           a breath's bubbles (sim/waterBody.js releaseAir, render/bubbles.js; PLAN3 EO): near m within which
 *                     a release is drawn as bubbles too (past it only its plume and the patch), patches: how many
 *                     patches on the water are drawn at once (the nearest, ≤ 8), far m past which none is,
 *                     rings: the rings of froth in each (0: a plain fleck of foam)
 *   reflect           every reflecting surface by distance (render/reflections.js; PLAN3 EQ): live: planar reflections
 *                     at once (the biggest on the screen), renders: drawn in one frame (the water's mirror one of them), near:
 *                     m within which (and minPx: pixels across, at least) a surface may have one, res/minRes: its texels a side
 *                     (px: per pixel it covers), every: frames between its draws in the near, middle and far third, reach: m its
 *                     scene is drawn out to; the probe (one cube map round the eye): probeRes texels a face, probeNear m within
 *                     which a surface shows it, probeHz faces drawn a second (probeFaces at most in a frame), probeReach m;
 *                     envFar: m within which the sky's map shows in it (past it: plain grey)
 *   passFluid         a wall made fluid (render/passThrough.js; PLAN3 ER): seg its faces' grid cells a metre, rings and
 *                     dents of the sim's (sim/passThrough.js) moving them at most, sheen the slow light running over it (0: none)
 *   figureLadder      a human's level-of-detail ladder (render/people.js ladderOf; PLAN3 ET): closeN how many figures at once
 *                     get the close rung (within faceNear: the live face, the skin's fine detail, goosebumps, jewellery,
 *                     the hair's strands, the live cloth), skin the most of the skin's detail there (2 pores, goosebumps
 *                     and freckles in relief, 1 colours only), jewel: jewellery and small kit drawn at the close rung; vmFull:
 *                     your first-person hands sculpted at the finest level ('full': the fingers on the grip and trigger);
 *                     jiggle: his fat and muscle swinging against his bones at the close rung (operator/rig.js jiggleStep);
 *                     digits: the rig file's digits (PLAN3 HA, operator/figureDetail.js: 2 every joint at close and the pose
 *                     baked whole at near, 1 the baked pose only, 0 none), muscles: muscles working under load at close (1/0),
 *                     eyes: the close eye (FEAT-233: 2 lash cards, tear line, caruncle, the eye-occlusion shell; 1 wedge lashes),
 *                     teeth: the teeth close up (FEAT-233 T2: 1 a mesh a tooth and the gums from his teeth set; 0 the painted strip);
 *                     skinShade, eyeShade, sss: skin and eyes (FEAT-341, AAA A6: operator/skinA6.js, render/skinSSS.js);
 *                     close: how far the close ranges reach (WP-HANDLOD: a step of groundIK.json lod.close: the people's
 *                     rungs with their feet on the ground and their hands on what they touch, the m for beasts' feet and paws);
 *                     hairSwing: how far the hair swings fully and sways cheaply (WP-HAIRCHAINS: a step of hairSwing.json lod.steps);
 *                     dq: the close and near rungs skinned keeping their volume (FEAT-477: operator/dqSkin.js; 0 linear);
 *                     subdiv: the close head refined once (FEAT-477 WP-DISPLACE: operator/headSubdiv.js; 0 the mesh as it is)
 *   tyres             the tyres drawn as they are (render/tyres.js; PLAN3 EU): near m within which a wheel's tyre is
 *                     squashed where it meets the ground (its contact patch, the sidewall's bulge: a vertex patch on its
 *                     own material; past it the shared one), sparks: × the sparks thrown off a rim on a hard road (0: none)
 *   lines             the one line simulation (sim/lines.js LINE_TIERS; PLAN3 EG): near (m: every net within steps fully),
 *                     far (m: past it a net freezes), slowEvery (steps between the steps of a net between them), ms (the most
 *                     a step spends: past it the farthest nets wait for the next)
 *   hangCloth         hanging cloth (sim/lines.js CLOTH_TIERS, render/ropes.js; PLAN3 EX): sim (m within which a cloth is
 *                     simulated), sway (m: past sim it only sways in the wind, undrawn work; past this it is still), points
 *                     (the most cloth points stepped a step: the nearest cloths first, the rest sway), fray (m within which
 *                     a cut's or a tear's loose threads are drawn), holes (the round holes a cloth keeps), normals (frames
 *                     between a simulated cloth's normals: 1 every frame), sub (the solver's small steps a step), hz (its steps a second);
 *                     a ship's sails (vehicles/ship/sails.js, nets of the same solver; PLAN3 FG): sailSim (m within which her sails' cloth
 *                     is simulated), sailSway (m: past sailSim laid as it fills and swayed by the drawing; past this no net, the
 *                     one filled shape); their nets' grid and the sail points stepped a step: src/files/rules/sailNet.json
 *   dustLayer         dust, sand and snow settled on things (sim/dustLayer.js, render/dustLayer.js; PLAN3 EW): cell m of the
 *                     live layer's grid, hz its steps, near m within which a patch is drawn live (past it baked into the
 *                     material: render/settleCover.js), cells at most a patch, puffs a frame of a lifted cloud's particles
 *   insects           the bees and the flies (sim/insects.js, render/insects.js; PLAN3 FC): how many at once, the reach
 *                     of the whole insect (wings beating), of a speck, of the far shimmer; how far from the eye they live
 *   softBodies        soft bodies (sim/softBodies.js SOFT_TIERS via sim/lines.js, render/softBodies.js; PLAN3 FF): sim (m within
 *                     which one is simulated, while the points last), wobble (m: past sim it breathes as drawn, not stepped;
 *                     past this still), points (the most stepped a step), sub (its small steps), detail (its skin's mesh)
 *   animalLife        the animals' moods drawn (sim/animalLife.js, render/dogs.js, render/animals.js; PLAN3 FE): m from the eye
 *                     within which the ears, the tail and the body follow the mood (mood), the ears twitch (twitch), the
 *                     fur rises (hackles), the lips and the eyes show it (face); coat: the winter coat drawn
 *   treeDetail        a tree close up (sim/treeDetail.js, render/barkLook.js, render/treeDetail.js; PLAN3 FJ), one ladder a tree
 *                     by its distance: far (past bark m) as it always was; mid (within bark m, fading in over its outer third):
 *                     its kind's bark in the material (the look, moss on the north side, lichen, the rain's wet); close (within
 *                     close m, the nearest `trees` of them): its roots, fungi, climbers, moss cushions, lichen, mistletoe, resin,
 *                     a wasp nest, the leaves at its foot (ivy: a tree's climber leaves at most; litter: the fallen leaves at most
 *                     at a foot), its ants and beetles (ants: at most on a trail; antNear: m within which they are drawn)
 *   feathers          feathers on the birds (render/feathers.js; PLAN3 FK), one ladder a bird by its distance (× √ its
 *                     length): close (within cards m, the nearest `birds`): its feathers as cards that spread and fold with
 *                     the wingbeat (contour: the share of body feathers and down); mid (within shade m): the panel's
 *                     feathered shading wet, fluffed and ruffled; far: as it was. PLAN3 FQ: head (the small feathers),
 *                     the nearest `near` within barbs m their barbs drawn and their body feathers in `shells` shells,
 *                     shadows (each feather its own)
 *   filmLooks         the film looks, drawn styles and lens effects (cinema/filmStyles.js FILM_LOOK_TIERS,
 *                     render/cinePost.js): the style passes, the depth for outlines, the depth of field's samples,
 *                     the motion blur's kind, how many lights flare, the split screen's resolution
 *   areas             the areas of a world of places round the one you are in (sim/areas.js areaSchedule, render/scenery.js,
 *                     main.js; PLAN3 FS): full: how many neighbours are drawn with their full look at once (the nearest),
 *                     within fullNear m of the camera (or big enough on the screen); coarseFar: m past which one is only its
 *                     stand-in; simNear: m within which a built neighbour's simulation runs (simHz steps a second, one a frame
 *                     at most, on a frame with room; 0: parked, frozen as it was left); memMB: what built areas may hold (the
 *                     worlds built ahead and the ones left; the farthest parked ones let go past it, none nearer than dropFar m)
 */
export const TIER_SECTIONS = {
  // temporal AA by tier (src/files/rules/taa.json tiers; render/taa.js)
  taa: Object.fromEntries(QUALITY_LEVELS.map((L) => [L, TAA_RULES.tiers[L]])),
  // screen-space reflections by tier (src/files/rules/ssr.json tiers; render/ssr.js; WP-SSR): high and ultra
  ssr: Object.fromEntries(QUALITY_LEVELS.map((L) => [L, SSR_RULES.tiers[L]])),
  // the volumetric fog by tier (src/files/rules/volumetricFog.json tiers; render/froxelFog.js; WP-FOG): medium and up
  vfog: Object.fromEntries(QUALITY_LEVELS.map((L) => [L, VFOG_RULES.tiers[L]])),
  // the specular occlusion's strength by tier (volumetricFog.json specOcc.tiers; render/specularOcclusion.js): where the AO is
  specOcc: Object.fromEntries(QUALITY_LEVELS.map((L) => [L, VFOG_RULES.specOcc.tiers[L]])),
  // GTAO's bent normals' strength by tier (volumetricFog.json bent.tiers; render/specularOcclusion.js; WP-FOG2): where the AO is
  aoBent: Object.fromEntries(QUALITY_LEVELS.map((L) => [L, VFOG_RULES.bent.tiers[L]])),
  // GTAO's multi-bounce colour's strength by tier (volumetricFog.json multiBounce.tiers; render/specularOcclusion.js; WP-FACELIGHT): where the AO is
  aoBounce: Object.fromEntries(QUALITY_LEVELS.map((L) => [L, VFOG_RULES.multiBounce.tiers[L]])),
  // the depth of field outside the films (WP-PORTRAIT; render/depthOfField.js, src/files/rules/portraitDof.json tiers): on, scale (1
  // full resolution, 0.5 half), samples; off on low and lowest
  dof: Object.fromEntries(QUALITY_LEVELS.map((L) => [L, DOF_RULES.tiers[L]])),
  // the caustics under and over the water (FEAT-370; render/caustics.js, src/files/rules/caustics.json tiers): on (from medium),
  // above the light thrown up onto walls and hulls (from high), k × both
  caustics: Object.fromEntries(QUALITY_LEVELS.map((L) => [L, CAUSTIC_RULES.tiers[L]])),
  // the crowd's face and body hair (WP-CROWDHAIR, round 328; sim/crowdHair.js, src/files/rules/crowdHair.json tiers): which share of
  // the crowd draws its drawn presets as cards (within cardsNear m) or as paint only (its body chart within paintNear m), the rest
  // only the tint (nothing made for them): ultra all cards, high 60 %, medium 25 % and 70 % painted, low 35 % painted, lowest none
  crowdHair: Object.fromEntries(QUALITY_LEVELS.map((L) => [L, CROWD_HAIR_RULES.tiers[L]])),
  apes: {
    // cell: × the sculpt's grid; shells: of hair on the nearest; lod: m to the middle and the far level of detail; far: m, not drawn past it
    // near: how many apes at once get the finest level (the nearest ones; the rest of a troop close by the middle one)
    // (the nearest on high ~80k triangles, its shells included: render/creatureSculpt.js's grid, the shells over the coarsest level)
    ultra: { cell: 1, shells: 12, lod: [10, 30], far: 240, near: 5 },
    high: { cell: 1.3, shells: 9, lod: [8, 24], far: 200, near: 3 },
    medium: { cell: 1.6, shells: 6, lod: [6, 19], far: 160, near: 2 },
    low: { cell: 2, shells: 4, lod: [4.5, 15], far: 120, near: 1 },
    lowest: { cell: 2.5, shells: 2, lod: [3.5, 11], far: 90, near: 1 },
  }, // (was APE_TIERS, render/apes.js)
  monkeys: {
    // cell: × the sculpt's grid; shells of hair on the nearest; lod: m to the middle and the far level; far: not drawn past it; near: how many at the finest at once
    // (the nearest on high ~35k triangles with its shells)
    ultra: { cell: 1.2, shells: 8, lod: [5, 16], far: 140, near: 4 },
    high: { cell: 1.6, shells: 6, lod: [4, 13], far: 120, near: 3 },
    medium: { cell: 1.9, shells: 4, lod: [3, 10], far: 100, near: 2 },
    low: { cell: 2.2, shells: 3, lod: [2.2, 8], far: 80, near: 1 },
    lowest: { cell: 2.6, shells: 2, lod: [1.6, 6], far: 60, near: 1 },
  }, // (was MONKEY_TIERS, render/monkeys.js)
  fish: {
    ultra: { far: 95, frac: 1, detail: 1.25 },
    high: { far: 70, frac: 1, detail: 1 },
    medium: { far: 55, frac: 0.8, detail: 0.8 },
    low: { far: 40, frac: 0.55, detail: 0.6 },
    lowest: { far: 30, frac: 0.35, detail: 0.5 },
  }, // (was FISH_TIERS, render/seaLife.js)
  grassLod: {
    ultra: { near: 34, mid: 70, far: 130, midFrac: 0.5, farFrac: 0.14 },
    high: { near: 26, mid: 52, far: 100, midFrac: 0.45, farFrac: 0.12 },
    medium: { near: 20, mid: 40, far: 75, midFrac: 0.4, farFrac: 0.1 },
    low: { near: 13, mid: 28, far: 50, midFrac: 0.32, farFrac: 0.07 },
    lowest: { near: 8, mid: 18, far: 32, midFrac: 0.25, farFrac: 0.05 },
  }, // (render/coverLod.js GRASS_TIERS, render/groundCover.js)
  seabed: {
    ultra: { near: 26, mid: 56, far: 110, midFrac: 0.6, farFrac: 0.2, bed: 32, coralNear: 22, coralFar: 90, coralFrac: 0.7 },
    high: { near: 19, mid: 44, far: 90, midFrac: 0.5, farFrac: 0.16, bed: 24, coralNear: 16, coralFar: 70, coralFrac: 0.6 },
    medium: { near: 14, mid: 34, far: 70, midFrac: 0.45, farFrac: 0.14, bed: 18, coralNear: 12, coralFar: 50, coralFrac: 0.5 },
    low: { near: 10, mid: 24, far: 48, midFrac: 0.35, farFrac: 0.1, bed: 12, coralNear: 8, coralFar: 34, coralFrac: 0.4 },
    lowest: { near: 6, mid: 15, far: 30, midFrac: 0.25, farFrac: 0.07, bed: 8, coralNear: 5, coralFar: 22, coralFrac: 0.3 },
  }, // (render/coverLod.js SEABED_TIERS, render/underseaDressing.js)
  sky: {
    ultra: { starMag: 6.0, milky: 3, meteors: 10, aurora: 4, auroraSeg: 160, twinkle: 1 },
    high: { starMag: 6.0, milky: 3, meteors: 8, aurora: 3, auroraSeg: 120, twinkle: 1 },
    medium: { starMag: 5.5, milky: 2, meteors: 4, aurora: 2, auroraSeg: 72, twinkle: 1 },
    low: { starMag: 5.0, milky: 1, meteors: 3, aurora: 1, auroraSeg: 48, twinkle: 0.7 },
    lowest: { starMag: 4.5, milky: 0, meteors: 2, aurora: 1, auroraSeg: 32, twinkle: 0.5 },
  }, // (was SKY_TIERS, render/nightSky.js)
  marks: {
    ultra: { radius: 75, tiles: 240, prints: 4000, shadow: 6, micro: 1 },
    high: { radius: 55, tiles: 160, prints: 3000, shadow: 5, micro: 1 },
    medium: { radius: 40, tiles: 100, prints: 1800, shadow: 4, micro: 1 },
    low: { radius: 28, tiles: 56, prints: 900, shadow: 2, micro: 0 },
    lowest: { radius: 18, tiles: 28, prints: 350, shadow: 0, micro: 0 },
  }, // (was MARKS_TIERS, render/groundMarks.js)
  dustDraw: {
    ultra: { slices: 48, sunSteps: 16, hz: 15 },
    high: { slices: 32, sunSteps: 12, hz: 12 },
    medium: { slices: 22, sunSteps: 10, hz: 10 },
    low: { slices: 14, sunSteps: 6, hz: 6 },
    lowest: { slices: 8, sunSteps: 4, hz: 5 },
  }, // (was DUST_DRAW, render/groundDust.js)
  dust: {
    ultra: { cell: 0.5, n: [88, 22, 88], hz: 12 },
    high: { cell: 0.6, n: [72, 19, 72], hz: 10 },
    medium: { cell: 0.75, n: [50, 15, 50], hz: 8 },
    low: { cell: 0.9, n: [38, 12, 38], hz: 6 },
    lowest: { cell: 1.2, n: [24, 9, 24], hz: 5 },
  }, // (was DUST_TIERS, sim/groundDust.js)
  commandWall: {
    ultra: { res: 320, perFrame: 3, hz: 10, near: 40 },
    high: { res: 240, perFrame: 2, hz: 6, near: 35 },
    medium: { res: 160, perFrame: 2, hz: 4, near: 30 },
    low: { res: 112, perFrame: 1, hz: 2, near: 25 },
    lowest: { res: 64, perFrame: 1, hz: 1, near: 15 },
  }, // (was COMMAND_WALL, render/commandWall.js)
  brass: { ultra: 320, high: 200, medium: 120, low: 60, lowest: 24 }, // (was BRASS_CAP, render/brass.js)
  // (what a ram breaks out, sim/crush.js ramStructure: a car, a tank, the dragon: rigid lumps at once, voxels a blow)
  debris: {
    ultra: { chunks: 120, perRam: 320 },
    high: { chunks: 90, perRam: 240 },
    medium: { chunks: 60, perRam: 160 },
    low: { chunks: 36, perRam: 100 },
    lowest: { chunks: 20, perRam: 60 },
  },
  mags: { ultra: 32, high: 20, medium: 12, low: 8, lowest: 4 }, // (was MAG_CAP, render/brass.js)
  fx: FX_TIERS,
  particles: {
    ultra: { glow: 20000, lit: 6000, sort: true, near: 40 },
    high: { glow: 16000, lit: 4000, sort: true, near: 30 },
    medium: { glow: 12000, lit: 2500, sort: true, near: 22 },
    low: { glow: 8000, lit: 1500, sort: false, near: 16 },
    lowest: { glow: 4000, lit: 800, sort: false, near: 10 },
  }, // (render/particles.js PARTICLE_TIERS)
  materials: {
    // the material library (render/materials.js): maps, the PBR library's textures on what is made by hand (0 none, 1 the
    // large surfaces': wood, stone, brick, concrete, plaster, iron; 2 all: steel, cloth, leather, rope, varnish too), chosen
    // when a material is made; detail: the colour wandering, the dirt and the wear (a uniform: at once)
    ultra: { maps: 2, detail: 1 },
    high: { maps: 2, detail: 1 },
    medium: { maps: 1, detail: 1 },
    low: { maps: 1, detail: 0 },
    lowest: { maps: 0, detail: 0 },
  },
  bubbles: {
    ultra: { near: 80, patches: 8, far: 260, rings: 3 },
    high: { near: 60, patches: 8, far: 200, rings: 3 },
    medium: { near: 40, patches: 6, far: 140, rings: 2 },
    low: { near: 25, patches: 4, far: 90, rings: 1 },
    lowest: { near: 15, patches: 2, far: 60, rings: 0 },
  }, // (render/bubbles.js, sim/waterBody.js w.bubbleLod)
  reflect: {
    // (a planar reflection is the scene drawn again: on the laptop ~20 ms of draw calls each (the car park, medium), the
    // probe's face as much at its size: the budget is hard, the draws spread over frames; low and lowest keep one only
    // for a glass at your face: the shard you hold, your own mirror from the driver's seat)
    ultra: { live: 3, renders: 2, near: 18, minPx: 20, res: 1024, minRes: 128, px: 1.25, every: [1, 2, 3], reach: 400, probeRes: 128, probeNear: 60, probeHz: 12, probeFaces: 2, probeReach: 100, envFar: 600 },
    high: { live: 2, renders: 1, near: 12, minPx: 24, res: 512, minRes: 128, px: 1, every: [2, 3, 4], reach: 200, probeRes: 96, probeNear: 45, probeHz: 6, probeFaces: 1, probeReach: 80, envFar: 400 },
    medium: { live: 1, renders: 1, near: 4, minPx: 80, res: 256, minRes: 64, px: 0.75, every: [3, 4, 6], reach: 60, probeRes: 64, probeNear: 30, probeHz: 2, probeFaces: 1, probeReach: 50, envFar: 250 },
    low: { live: 1, renders: 1, near: 2, minPx: 150, res: 128, minRes: 64, px: 0.5, every: [4, 6, 8], reach: 40, probeRes: 32, probeNear: 15, probeHz: 1, probeFaces: 1, probeReach: 30, envFar: 150 },
    lowest: { live: 1, renders: 1, near: 1.5, minPx: 200, res: 128, minRes: 64, px: 0.4, every: [4, 8, 16], reach: 40, probeRes: 0, probeNear: 0, probeHz: 0, probeFaces: 0, probeReach: 0, envFar: 80 },
  },
  passFluid: {
    // (one slab per area, a few thousand vertices; its cost the vertex shader's rings and dents, three times a vertex for the slope)
    ultra: { seg: 28, rings: 10, dents: 4, sheen: 1 },
    high: { seg: 22, rings: 8, dents: 4, sheen: 1 },
    medium: { seg: 16, rings: 6, dents: 3, sheen: 1 },
    low: { seg: 10, rings: 4, dents: 2, sheen: 0 },
    lowest: { seg: 6, rings: 2, dents: 1, sheen: 0 },
  },
  figureLadder: {
    // (the close rung's reach is faceNear; its cost per figure: the face's twelve-plus-eight numbers a frame, the skin's
    // relief a few noise taps a pixel, the strands and live cloth the tier's own; the budget holds them to the nearest few)
    // (jiggle: his fat and muscle swinging at the close rung, PLAN3 FH: eight springs a figure, a few µs; off at the lowest)
    // (digits, muscles: PLAN3 HA, the rig file's lod lowered: 2 every digit joint at close, 1 the hand pose baked whole only, 0 none)
    // (eyes: FEAT-233 T4+T5, the close eye at the close rung: 2 the lash cards, the tear line, the caruncle and the
    // eye-occlusion shell (~1.3k triangles a face, in the head's own mesh and draw); 1 the lashes as thin wedges)
    // (teeth: FEAT-233 T2, the teeth close up at the close rung: 1 a mesh a tooth and the gums (~2.2k triangles a face, in the
    // head's own mesh and draw, shaped in the vertex shader; nothing on the CPU but their fade); 0 the painted strip only)
    // (FEAT-341, AAA A6; operator/skinA6.js, src/files/rules/skin.json: skinShade 0 the GJ wrap, 1 the pre-integrated diffuse (a table
    // lookup a light a skin pixel more), 2 + two specular lobes (one GGX more a light), 3 + pores by region at the close rung
    // (two 8-tap cell patterns a face pixel); eyeShade 1 the cornea's highlight and the limbal ring by angle, 2 + the iris
    // refracted (a few derivatives an eye pixel), the lids' occlusion on its reflections, the wet line; sss: the separable
    // SSS's kernel samples (render/skinSSS.js: two full-screen passes, sss taps a skin pixel each; 0 off))
    // (hairCards: FEAT-342, AAA A7, operator/hairCards.js, src/files/rules/hairCards.json: the hair as cards from the groom's guides over
    // a dense scalp cap where the groom draws strands (hairCards.json far, 2, at most in its shells' reach): 1 (low, WP-HAIR2) a card a
    // guide, wide and cut opaque, also in the painted reach near (lowNear); 2 a card a guide, wider (~370 for long hair, one draw);
    // 3 two a guide, layered, flyaways, and 70 brow cards a side at the close rung (~740, two draws); 4 three a guide, flyaways,
    // the fine strand cards over them (20 %) and 110 brow cards a side (~1110 + ~500, three draws); 0 the hair as before (painted);
    // short hair: its short cards over the cap, a layer a card a guide)
    // (close: WP-HANDLOD, the user's answer 702: how far the close ranges reach, a step of src/files/rules/groundIK.json lod.close:
    // the people's rungs whose feet are fitted to the ground and whose hands reach what they touch, the m within which a beast's
    // feet and a dog's or a small animal's paws are; 2 (medium) the reference, ultra and high farther, low and lowest nearer)
    // (hairSwing: WP-HAIRCHAINS, a step of src/files/rules/hairSwing.json lod.steps: how far his hair (the ring's chains, the locks:
    // a fringe, a bob's sides, a bun, a long beard) swings fully, every link sprung, and how far it sways cheaply, one spring for all
    // (sim/hairSwing.js swingReach); 2 (medium) the reference 6 m and 20 m, high 3 and ultra 4 farther, low and lowest nearer: a visible step a tier)
    // (subdiv: FEAT-477 WP-DISPLACE, operator/headSubdiv.js: 1 his own moving ICT head at the close rung refined once (the modified
    // butterfly: a vertex on each edge of the face, the head and neck, the mouth and the eye sockets: 50.8k → 135k triangles, 27.2k →
    // 69.4k vertices a close head; the near and far rungs keep theirs); 0 the mesh as before. Medium 0: no GPU measured yet, the laptop's
    // too slow to judge; to be set by the browser check's numbers)
    // (dq: FEAT-477 WP-SKINNING, operator/dqSkin.js, src/files/rules/skinning.json: 1 the close and near rungs skinned keeping their volume
    // (dual quaternions blended with linear, the joints' correctives: a few dozen instructions more a vertex); 0 linear, three's own)
    ultra: { closeN: 8, skin: 2, jewel: 1, vmFull: 1, jiggle: 1, digits: 2, muscles: 1, eyes: 2, teeth: 1, skinShade: 3, eyeShade: 2, sss: 25, hairCards: 4, close: 4, hairSwing: 4, dq: 1, subdiv: 1 },
    high: { closeN: 5, skin: 2, jewel: 1, vmFull: 1, jiggle: 1, digits: 2, muscles: 1, eyes: 2, teeth: 1, skinShade: 3, eyeShade: 2, sss: 17, hairCards: 3, close: 3, hairSwing: 3, dq: 1, subdiv: 1 },
    medium: { closeN: 3, skin: 2, jewel: 1, vmFull: 0, jiggle: 1, digits: 2, muscles: 1, eyes: 1, teeth: 1, skinShade: 3, eyeShade: 2, sss: 0, hairCards: 2, close: 2, hairSwing: 2, dq: 1, subdiv: 0 },
    low: { closeN: 2, skin: 1, jewel: 1, vmFull: 0, jiggle: 1, digits: 2, muscles: 0, eyes: 1, teeth: 0, skinShade: 2, eyeShade: 1, sss: 0, hairCards: 1, close: 1, hairSwing: 1, dq: 0, subdiv: 0 },
    lowest: { closeN: 1, skin: 1, jewel: 0, vmFull: 0, jiggle: 0, digits: 1, muscles: 0, eyes: 1, teeth: 0, skinShade: 1, eyeShade: 0, sss: 0, hairCards: 0, close: 0, hairSwing: 0, dq: 0, subdiv: 0 },
  },
  lines: {
    // the one line simulation's budgets (sim/lines.js: ropes, cables, chains, cords)
    ultra: { near: 70, far: 220, slowEvery: 2, ms: 3 },
    high: { near: 50, far: 160, slowEvery: 3, ms: 2 },
    medium: { near: 35, far: 120, slowEvery: 4, ms: 1.5 },
    low: { near: 25, far: 80, slowEvery: 6, ms: 1 },
    lowest: { near: 15, far: 50, slowEvery: 8, ms: 0.6 },
  },
  hangCloth: {
    // hanging cloth (sim/lines.js stepLines, render/ropes.js; PLAN3 EX): simulated within sim m while the points last, swaying to
    // sway m, still past it; the loose threads of a cut within fray m; the holes a cloth keeps; its normals every n-th frame;
    // a ship's sails (14 a frigate): simulated within sailSim m while the tier's sail points last (src/files/rules/sailNet.json), swaying to sailSway m
    ultra: { sim: 40, sway: 160, points: 5000, fray: 14, holes: 48, normals: 1, sub: 4, hz: 60, sailSim: 420, sailSway: 1500 },
    high: { sim: 26, sway: 110, points: 3000, fray: 9, holes: 32, normals: 1, sub: 3, hz: 60, sailSim: 320, sailSway: 1000 },
    medium: { sim: 16, sway: 75, points: 1600, fray: 6, holes: 24, normals: 2, sub: 3, hz: 30, sailSim: 220, sailSway: 700 },
    low: { sim: 10, sway: 45, points: 800, fray: 3, holes: 12, normals: 3, sub: 2, hz: 30, sailSim: 140, sailSway: 450 },
    lowest: { sim: 6, sway: 28, points: 400, fray: 0, holes: 6, normals: 4, sub: 2, hz: 20, sailSim: 90, sailSway: 300 },
  },
  dustLayer: {
    // the settled layer (sim/dustLayer.js, render/dustLayer.js; PLAN3 EW): cell m of the live layer's grid, hz its steps a second,
    // near m within which a patch is drawn live (past it baked: the material's mask, render/settleCover.js), cells at most a patch
    // (a big floor coarser), puffs: particles of a lifted cloud a frame at most
    ultra: { cell: 0.02, hz: 20, near: 14, cells: 160000, puffs: 60 },
    high: { cell: 0.025, hz: 15, near: 10, cells: 100000, puffs: 40 },
    medium: { cell: 0.035, hz: 12, near: 7, cells: 50000, puffs: 24 },
    low: { cell: 0.05, hz: 8, near: 4.5, cells: 20000, puffs: 12 },
    lowest: { cell: 0.08, hz: 5, near: 2.5, cells: 6000, puffs: 6 },
  },
  tyres: {
    // (a wheel's own material copy within near: one program for all of them, a few uniforms each a frame)
    ultra: { near: 40, sparks: 1.5 },
    high: { near: 28, sparks: 1 },
    medium: { near: 16, sparks: 0.7 },
    low: { near: 8, sparks: 0.4 },
    lowest: { near: 0, sparks: 0.2 },
  },
  insects: {
    // the bees and the flies (sim/insects.js, render/insects.js; PLAN3 FC): bees, flies: how many at once (the nearest the
    // eye first); near m: drawn whole, wings beating; mid m: a speck (instanced points); far m: past mid every shimmer-th
    // one a faint speck (0: none past mid); sim m: past it from the eye a colony or a host has none out (only counted);
    // hz: their steps a second at most
    ultra: { bees: 360, flies: 480, near: 9, mid: 45, far: 90, shimmer: 3, sim: 120, hz: 30 },
    high: { bees: 240, flies: 320, near: 6, mid: 35, far: 70, shimmer: 4, sim: 90, hz: 30 },
    medium: { bees: 140, flies: 200, near: 4, mid: 25, far: 45, shimmer: 5, sim: 70, hz: 20 },
    low: { bees: 70, flies: 100, near: 2.5, mid: 16, far: 0, shimmer: 0, sim: 45, hz: 15 },
    lowest: { bees: 30, flies: 45, near: 0, mid: 10, far: 0, shimmer: 0, sim: 30, hz: 10 },
  },
  softBodies: {
    // soft bodies (sim/softBodies.js, sim/lines.js stepLines, render/softBodies.js; PLAN3 FF): simulated within sim m while the
    // points last (the nearest first), breathing as drawn (not stepped; a free balloon drifting as one) to wobble m, still past
    // it; sub: the solver's small steps a step at most; detail: the skin's mesh (2: 162 points a balloon, 1: 42, 0: 12)
    ultra: { sim: 45, wobble: 160, points: 9000, sub: 10, detail: 2 },
    high: { sim: 30, wobble: 110, points: 4000, sub: 7, detail: 2 },
    medium: { sim: 20, wobble: 70, points: 2400, sub: 5, detail: 2 },
    low: { sim: 12, wobble: 45, points: 1200, sub: 4, detail: 1 },
    lowest: { sim: 7, wobble: 25, points: 500, sub: 3, detail: 1 },
  },
  animalLife: {
    // the animals' moods drawn (sim/animalLife.js; PLAN3 FE): m from the eye within which the ears, tail and body follow the
    // mood, the ears twitch, the fur rises (a dog's hackles, a cat's bushed tail), the lips and eyes show it; coat: the winter coat
    ultra: { mood: 70, twitch: 20, hackles: 40, face: 16, coat: true },
    high: { mood: 55, twitch: 15, hackles: 30, face: 12, coat: true },
    medium: { mood: 40, twitch: 10, hackles: 20, face: 8, coat: true },
    low: { mood: 25, twitch: 0, hackles: 10, face: 0, coat: true },
    lowest: { mood: 12, twitch: 0, hackles: 0, face: 0, coat: false },
  },
  treeDetail: {
    // a tree close up (sim/treeDetail.js; PLAN3 FJ): bark m: within it the kind's bark, moss, lichen and wet in the material (0: never);
    // close m: within it the growths on it, for the nearest `trees` trees (and pieces of dead wood); ivy: a climber's leaves at most a
    // tree; litter: fallen leaves at most at a foot; ants: at most on a trail; antNear m: ants and beetles drawn within it; shadows: the
    // growths cast into the sun's map
    ultra: { bark: 70, close: 30, trees: 28, ivy: 4500, litter: 160, ants: 90, antNear: 9, shadows: true },
    high: { bark: 50, close: 22, trees: 16, ivy: 3000, litter: 110, ants: 64, antNear: 7, shadows: true },
    medium: { bark: 32, close: 14, trees: 8, ivy: 1600, litter: 60, ants: 40, antNear: 5, shadows: false },
    low: { bark: 16, close: 8, trees: 4, ivy: 500, litter: 24, ants: 16, antNear: 3, shadows: false },
    lowest: { bark: 0, close: 0, trees: 0, ivy: 0, litter: 0, ants: 0, antNear: 0, shadows: false },
  },
  feathers: {
    // feathers on the birds (render/feathers.js; PLAN3 FK), one ladder a bird by its distance (m × √ its length: a 1 m bird's):
    // within cards m the nearest `birds` get their feathers as cards (the flight feathers, coverts, tail, contour feathers
    // and down; contour 0..1: how many body feathers); within shade m the panel's shading with its state (wet, fluffed,
    // ruffled); past it as it was. PLAN3 FQ, the feathers modelled as the fur is: head, the small feathers on the cards birds
    // (the lesser, median and underwing coverts, the head's and the neck's); the nearest `near` card birds within barbs m their
    // barbs drawn (the vanes split, frayed, the down loose strands) and their body feathers in `shells` shells; shadows: each
    // feather casts its own
    ultra: { cards: 34, birds: 24, contour: 1, shade: 110, head: true, barbs: 14, near: 4, shells: 2, shadows: true },
    high: { cards: 24, birds: 12, contour: 1, shade: 80, head: true, barbs: 9, near: 3, shells: 2, shadows: true },
    medium: { cards: 15, birds: 6, contour: 0.6, shade: 50, head: true, barbs: 5, near: 1, shells: 1, shadows: false },
    low: { cards: 8, birds: 2, contour: 0.3, shade: 25, head: false, barbs: 0, near: 0, shells: 0, shadows: false },
    lowest: { cards: 0, birds: 0, contour: 0, shade: 0, head: false, barbs: 0, near: 0, shells: 0, shadows: false },
  },
  // the voxel irradiance probes (FEAT-343, AAA A4; render/probeGI.js, src/files/rules/probeGI.json tiers): on (off: the old
  // ambient), spacing m, maxProbes, rays a probe, reach / sunReach m, budget probes traced a frame, weighted (the eight probes
  // weighted against leaks, else three's hardware trilinear), specOcc
  probeGI: Object.fromEntries(QUALITY_LEVELS.map((L) => [L, PROBE_GI_RULES.tiers[L]])),
  // the sun's shadows (FEAT-346, AAA A12; render/shadowCascades.js, contactShadows.js, cardShadows.js; src/files/rules/shadows.json
  // tiers): near cascades round the camera (0: the sun's one map as before), their splits m and tile texels, farEvery (the
  // sun's own map, the far cascade, redrawn every so many frames while they carry the detail), pcss on the nearest, the
  // screen-space contact shadows { on, steps, res }, the hair and coat cards' shadow
  cascades: Object.fromEntries(QUALITY_LEVELS.map((L) => [L, SHADOW_RULES.tiers[L]])),
  // the physical sky and the aerial perspective (FEAT-345, AAA A13; render/atmosphere.js, render/sky.js, render/aerialPerspective.js,
  // src/files/rules/sky.json tiers): lut the sky-view LUT [azimuth, elevation] (0: the keyed sky only), steps its ray's, rows
  // baked a frame, aerial the aerial perspective's strength (0: the old fog and the quality's haze, fog above)
  skyLut: Object.fromEntries(QUALITY_LEVELS.map((L) => [L, SKY_RULES.tiers[L]])),
  // the buildings' trim and the rooms behind their windows (FEAT-345, AAA A13; render/buildingTrim.js, src/files/rules/
  // buildingTrim.json tiers): trim the sills, frames, lintels and fascia; interior the rooms (interior mapping)
  buildingTrim: Object.fromEntries(QUALITY_LEVELS.map((L) => [L, TRIM_RULES.tiers[L]])),
  // the edge decals (FEAT-366; render/edgeDecals.js, src/files/rules/edgeDecals.json tiers): on, far m past which an object's
  // strips are not drawn (its nearest point; the trim's seams faded by the eye's distance), fade the share of far they fade over
  edgeDecals: Object.fromEntries(QUALITY_LEVELS.map((L) => [L, EDGE_DECAL_RULES.tiers[L]])),
  // the lying snow's close layer (FEAT-362; render/snow.js setTier, render/snowLook.js, src/files/rules/snow.json tiers): detail
  // 0 the old relief only .. 3 a finer crystal octave and a second facet's glints; near m full, faded by far m to the macro
  snowLook: Object.fromEntries(QUALITY_LEVELS.map((L) => [L, SNOW_RULES.tiers[L]])),
  filmLooks: FILM_LOOK_TIERS,
  areas: {
    // (a full neighbour: its smooth surface, props, trees and lights, a WorldSurface and renderers of its own: tens of MB
    // on the GPU, a few ms a frame of background meshing until it is in; a running one: a step of its simulation, 15-55 ms
    // on the laptop, on the frames that have room)
    // (people, lights: what of a neighbour drawn in full is drawn of them, PLAN3 FU: its people as the far crowd's
    // figures, at most `people`, within peopleFar m; its burning torches and fires lit by the light rig, at most `lights`)
    // (traffic: of a neighbour city drawn in full, at most this many of its cars, buses and service vehicles, with
    // its residents out of doors within people: render/cityLife.js, PLAN3 GF)
    ultra: { full: 3, fullNear: 260, coarseFar: 2600, simNear: 120, simHz: 8, memMB: 2400, dropFar: 300, people: 600, peopleFar: 260, lights: 4, traffic: 300 },
    high: { full: 2, fullNear: 180, coarseFar: 1800, simNear: 90, simHz: 5, memMB: 1600, dropFar: 250, people: 400, peopleFar: 180, lights: 3, traffic: 200 },
    medium: { full: 1, fullNear: 120, coarseFar: 1200, simNear: 60, simHz: 2, memMB: 1000, dropFar: 200, people: 200, peopleFar: 120, lights: 2, traffic: 120 },
    low: { full: 1, fullNear: 60, coarseFar: 800, simNear: 0, simHz: 0, memMB: 700, dropFar: 150, people: 80, peopleFar: 60, lights: 1, traffic: 40 },
    lowest: { full: 0, fullNear: 0, coarseFar: 500, simNear: 0, simHz: 0, memMB: 450, dropFar: 100, people: 0, peopleFar: 0, lights: 0, traffic: 0 },
  },
};
for (const L of QUALITY_LEVELS) for (const [k, S] of Object.entries(TIER_SECTIONS)) QUALITY_PRESETS[L][k] = S[L];
/** A section across the tiers: { ultra, high, medium, low, lowest } (the presets' own objects). */
export const tiersOf = (key) => Object.fromEntries(QUALITY_LEVELS.map((L) => [L, QUALITY_PRESETS[L][key]]));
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

/** Where auto starts (high), and the level the Adaptive switch falls back to when turned off. */
export const AUTO_BEST = 1;
/** The best auto climbs to when the frames allow (ultra). */
export const AUTO_TOP = 0;

/**
 * The adaptive ladder (render/view.js governQuality, through governFrame below), by the MEDIAN
 * frame time of each window of ~2 s (a hitch, a place coming in or a garbage collection moves a
 * mean, not a median): slow windows in a row step down, fast ones step up; into ultra only on
 * faster frames still (ultraMs). Frames that compiled shaders, loaded a place or followed a
 * switch are left out (governFrame's skip, settleS), and so is a lone frame far over the last
 * median (hitchX). No see-saw:
 *   - a level that proved too slow soon after a climb into it (within holdWin windows) is not
 *     tried again for holdS seconds;
 *   - a step down that did not make the frames smooth or much faster (judged over judgeWin
 *     windows: kept only if they came under slowMs, or gainBig faster; gainMin at least) is
 *     undone, and the levels under it are not tried again for uselessS seconds: the frame's cost is
 *     the CPU's (the simulation, the draw calls), which no tier takes away, so the look is kept
 *     (the laptop: low ~12-15 % faster than medium in the dock, both ~150 ms a frame).
 * After the loading screen nothing is gathered for loadS (the scene settling: its places, the figures,
 * the first steps of its fire: the great forest's frames fell by a fifth over them, and a step down
 * then looked as if it had helped). slowMs is a frame rate under ~25 (the aim is a steady 30), fastMs over ~40: a level up has room.
 */
export const LADDER = { winS: 2, minFrames: 12, slowMs: 40, fastMs: 24, ultraMs: 15, slowWin: 3, fastWin: 5, ultraWin: 8, holdWin: 8, holdS: 120, judgeWin: 2, gainMin: 0.12, gainBig: 0.25, uselessS: 300, settleS: 2, loadS: 20, hitchX: 4, hitchRun: 5 };

/** The median of the first n numbers of a (sorted in place). */
export function median(a, n = a.length) {
  if (!n) return 0;
  const s = a.length === n ? a : a.slice(0, n);
  s.sort((x, y) => x - y);
  return n & 1 ? s[n >> 1] : 0.5 * (s[(n >> 1) - 1] + s[n >> 1]);
}

/**
 * One window of the ladder: q { level, slowFor, fastFor, ... } (kept between calls), ms the
 * window's median frame time, now in seconds; top the best level allowed (software rendering:
 * medium), floor the worst. Returns the level to go to, or null to stay.
 */
export function autoStep(q, ms, now, { top = AUTO_TOP, floor = QUALITY_LEVELS.length - 1, L = LADDER } = {}) {
  q.win = (q.win ?? 0) + 1;
  // a step down being judged: did it make the frames faster? (if not, back up, and stay there)
  if (q.judge) {
    const J = q.judge;
    if (++J.wins >= L.judgeWin) {
      q.judge = null;
      const gain = 1 - ms / J.before;
      if ((gain < L.gainMin || (ms > L.slowMs && gain < L.gainBig)) && J.from >= top) {
        q.useless = J.from;
        // (held 5 min, then 10, 20, 40, 80: each try is a step down and back up, the whole picture
        // changing twice; on a machine where it never helps, it was tried again every 5 min)
        q.uselessN = (q.uselessN ?? 0) + 1;
        q.uselessUntil = now + L.uselessS * 2 ** Math.min(4, q.uselessN - 1);
        q.slowFor = q.fastFor = q.ultraFor = 0;
        q.upAt = null;
        return J.from;
      }
    }
  }
  if (q.useless != null && now >= q.uselessUntil) q.useless = null;
  const low = q.useless != null ? Math.min(floor, q.useless) : floor;
  if (ms > L.slowMs) {
    q.slowFor = (q.slowFor ?? 0) + 1;
    q.fastFor = q.ultraFor = 0;
  } else if (ms < L.fastMs) {
    q.fastFor = (q.fastFor ?? 0) + 1;
    q.slowFor = 0;
  } else q.slowFor = q.fastFor = q.ultraFor = 0;
  if (q.slowFor >= L.slowWin && q.level < low) {
    // (fell back soon after climbing: that level is too much here for a while)
    if (q.upAt != null && q.win - q.upAt <= L.holdWin) {
      q.ceil = q.level;
      q.ceilUntil = now + L.holdS;
    } else q.judge = { from: q.level, before: ms, wins: 0 };
    q.slowFor = 0;
    q.upAt = null;
    return q.level + 1;
  }
  const ceil = q.ceil != null && now < q.ceilUntil ? q.ceil : -1;
  const up = q.level - 1;
  if (up < top || up <= ceil) return null;
  // (into ultra: on frames well under the fast mark, for longer)
  if (up === 0) q.ultraFor = ms < L.ultraMs ? (q.ultraFor ?? 0) + 1 : 0;
  if (up === 0 ? q.ultraFor >= L.ultraWin : q.fastFor >= L.fastWin) {
    q.fastFor = q.ultraFor = 0;
    q.upAt = q.win;
    q.judge = null;
    return up;
  }
  return null;
}

/**
 * One frame into the ladder: ms the frame's time, now in seconds; skip: the frame compiled
 * shaders, loaded a place or was held (not the scene's own pace). Frames are gathered into
 * windows of winS seconds (at least minFrames); each window's median goes to autoStep. After a
 * switch nothing is gathered for settleS (the switch's own work). Returns the level to go to,
 * or null. opts: autoStep's.
 */
export function governFrame(q, ms, now, skip = false, opts = {}) {
  const L = opts.L ?? LADDER;
  const buf = (q.buf ??= []);
  if (q.t0 == null) q.t0 = now;
  if (skip || (q.settleUntil != null && now < q.settleUntil)) return null;
  // (a lone hitch: far over the last window's median; several in a row are the scene's pace now)
  if (q.lastMs && ms > L.hitchX * q.lastMs && (q.hitches = (q.hitches ?? 0) + 1) <= L.hitchRun) return null;
  q.hitches = 0;
  buf.push(ms);
  if (now - q.t0 < L.winS || buf.length < L.minFrames) {
    // (a window that could not fill, its frames too slow for minFrames: closed after 3 windows' time)
    if (!(buf.length >= 3 && now - q.t0 >= 3 * L.winS)) return null;
  }
  const m = median(buf);
  buf.length = 0;
  q.t0 = now;
  q.lastMs = m;
  const to = autoStep(q, m, now, opts);
  if (to != null) q.settleUntil = now + L.settleS;
  return to;
}

/**
 * A camera cut: the view jumped since the last frame (moved more than CUT.move m, or turned more
 * than CUT.turn rad), a film's cut or you changing view (the walk, third person, another camera).
 * st: kept between frames; pos and dir: the camera's place and its look (unit), [x, y, z].
 * The frames just after a cut are not the scene's pace (what comes into view is meshed, its
 * detail built, its programs compiled): the ladder stepped on them, a level down and soon back up,
 * and each step changed the picture (its resolution, the grade, bloom and shadows, the materials
 * rebuilt and drawn plain for a frame, the shadows gone till their programs were in): the flicker
 * on changing the camera in ?scenario=winterMorning. View.governQuality holds the ladder after one.
 */
export const CUT = { move: 3, turn: 0.45, holdS: 3 };
export function cameraCut(st, pos, dir) {
  const was = st.camPos;
  st.camPos = [pos[0], pos[1], pos[2]];
  const wd = st.camDir;
  st.camDir = [dir[0], dir[1], dir[2]];
  if (!was) return false;
  const moved = Math.hypot(pos[0] - was[0], pos[1] - was[1], pos[2] - was[2]);
  const cos = wd ? wd[0] * dir[0] + wd[1] * dir[1] + wd[2] * dir[2] : 1;
  return moved > CUT.move || Math.acos(Math.max(-1, Math.min(1, cos))) > CUT.turn;
}

/**
 * Forget the window being gathered (a scene loading, the governor off): it starts afresh; with now
 * (s), nothing is gathered for loadS after (each frame of a load pushes it on).
 */
export function governReset(q, now = null, L = LADDER) {
  if (now != null) q.settleUntil = now + L.loadS;
  if (q.buf) q.buf.length = 0;
  q.t0 = null;
  q.slowFor = q.fastFor = q.ultraFor = 0;
}

/**
 * The GPU's class from its renderer string (WEBGL_debug_renderer_info): 'software' (no graphics
 * card), 'integrated' (Intel UHD/Iris, an AMD APU's Radeon Graphics, phones' GPUs) or 'discrete'.
 */
export function gpuClass(name = '') {
  if (/swiftshader|llvmpipe|software|basic render/i.test(name)) return 'software';
  if (/intel|mali|adreno|powervr|videocore|radeon\(tm\) graphics|radeon graphics|vega \d+ graphics/i.test(name)) return 'integrated';
  return 'discrete';
}
/**
 * Where auto starts, by the GPU: a discrete one at high (it climbs to ultra when the frames allow),
 * an integrated one at medium (the laptop: it bakes and builds what it can run, the textures at 512
 * not 1024), and software too. The ladder moves from there either way.
 */
export const startLevel = (cls) => (cls === 'discrete' ? AUTO_BEST : AUTO_BEST + 1);

/**
 * The live values of the audit's fields (above), read at run time by the features themselves; set
 * from the preset by applyLive (render/view.js setQuality). Its defaults are the laptop's numbers
 * (medium's), so node (the tests) and a page before its first setQuality see what they always did.
 */
export const LIVE = Object.fromEntries(
  // (name: the tier's, from presetOf: undefined in node and before the first setQuality; operator/motionMatch.js reads it)
  ['name', 'aniso', 'waterMirror', 'figFar', 'figFull', 'figDetail', 'animRates', 'creatureLod', 'leafNear', 'leafShadow', 'cover', 'sprayNear', 'flameNear', 'smokeSteps', 'viewReach', 'crowdNear', 'oceanSeg', 'hair', 'hairNear', 'cenote', 'cloth', 'clothNear', 'traceN', 'traceNear', 'traceMax', 'sandHaze', 'puddleWaves', 'faceNear', 'faceFar', 'figureLadder', 'animalLife', 'areas', 'cascades', 'crowdHair', 'dof'].map((k) => [k, QUALITY_PRESETS.medium[k]]),
);
/** Copy the preset's audit fields into LIVE. */
export function applyLive(P) {
  for (const k in LIVE) if (P[k] !== undefined) LIVE[k] = P[k];
  return LIVE;
}

/**
 * Surveillance by level (render/surveil.js) (its flat mirrors: render/reflections.js, TIER_SECTIONS.reflect); the monitor
 * wall's camera feeds rendered feedRes texels wide, feedHz times a second each, feedsPerFrame of
 * them at most in one frame (the rest wait their turn). A convex mirror: the room round it caught
 * in a cube map convexRes texels a side, convexFaces of its six faces drawn again on a
 * convexShare of the frames, while the eye is within convexNear m of it (0: the polished surface only).
 */
export const SURVEIL_QUALITY = {
  ultra: { feedRes: 512, feedHz: 15, feedsPerFrame: 2, convexRes: 256, convexFaces: 2, convexShare: 1, convexNear: 30 },
  high: { feedRes: 320, feedHz: 8, feedsPerFrame: 1, convexRes: 128, convexFaces: 1, convexShare: 0.5, convexNear: 25 },
  medium: { feedRes: 256, feedHz: 4, feedsPerFrame: 1, convexRes: 64, convexFaces: 1, convexShare: 0.2, convexNear: 15 },
  low: { feedRes: 160, feedHz: 2, feedsPerFrame: 1, convexRes: 32, convexFaces: 1, convexShare: 0.08, convexNear: 10 },
  lowest: { feedRes: 96, feedHz: 1, feedsPerFrame: 1, convexRes: 0, convexFaces: 0, convexShare: 0, convexNear: 0 },
};
