# Light and the frame: sky light, shadows, post-processing, a fire's light, three.js r187

How a frame is lit and finished (render/view.js, render/post.js), how a fire's light is held in big and small places,
what keeps the image steady when the camera moves, and what the three.js version means for the engine. Dynamic lights
come from the [light rig](renderer-core.md#the-light-rig-renderlightrigjs); the quality numbers from
[quality-tiers.md](quality-tiers.md).

## The frame

- **Sky light**: the sky dome (and a dark ground) as an environment map (PMREM, made again when the sky changes, at
  most every 2 s, always the same size: no compiles); the hemisphere light turned down by as much. Both scaled where a
  thing stands by the voxel irradiance probes (darker under eaves and indoors, coloured by the bounce; the sky's
  reflection occluded): [probe-gi.md](probe-gi.md).
- **The sun's shadow**: fitted to cover the whole world when it fits at a fine texel (`shadowFit`: at most 0.16 of a
  voxel; a 160 m valley of 1 m voxels on a 2048 map), else sized in steps of √2 round what the camera looks at, with
  room either way (grow at once, shrink only when well past a step); its centre held to whole texels (no shimmer); PCF
  with the quality's radius (`softness`). Drawn every frame on high and ultra, every other frame on medium and below
  (`shadowEvery`; at once when its fit moves by a tenth). On high and ultra it is the far cascade: near cascades round
  the camera (texel-snapped, blended into it), PCSS on the nearest, contact shadows and the cards' shadow pools:
  [shadows.md](shadows.md) (AAA A12).
- **Post-processing**, in order: GTAO (from the scene's own depth, normals reconstructed: no second scene draw), the
  overlay's flames and spray (before the bloom, so fire glows), on high and ultra the screen-space reflections
  ([reflections-and-mirrors.md](reflections-and-mirrors.md#screen-space-reflections-aaa-14), AAA-14), the media pass (fog banks, ground dust, sand haze,
  volume smoke: [particles-fire-media.md](particles-fire-media.md#one-media-pass-rendermediajs)), bloom (only what is
  over its threshold, a soft knee, each pixel's share clamped: `BLOOM_CLAMP` 4, `softBloom`), tone mapping (ACES
  filmic by default: [the tone curve](#the-tone-curve)), a
  colour grade (contrast, saturation, warm lights against cool shadows, a vignette) and SMAA or FXAA, or on the
  tiers with it the temporal AA and its sharpening ([temporal-aa.md](temporal-aa.md)).
- Passes are switched on and off, never added: a change of quality compiles nothing. The post's precompile takes its
  full-screen quads too.
- Outdoors the fog has at least the quality's density (aerial perspective: far islands paler).
- The x-ray and echo visions' screen overlay (render/anatomyVision.js) is hidden until a vision is chosen
  (test/anatomyVision.test.js); under it every scene would be drawn near black.

## The tone curve

FEAT-371 (WP-TONE; [standard-techniques.md](standard-techniques.md)): the curve that maps the frame's linear HDR to the
screen is one of three.js r187's three, named in `src/files/rules/tone.json`:

| curve | three.js | exposure factor | what it does |
|---|---|---|---|
| `aces` (the default) | `ACESFilmicToneMapping` | 1 | the filmic S curve, three's 1/0.6 brighter; bright saturated colours shift (fire goes yellow, skin and neon flatten) |
| `agx` | `AgXToneMapping` | 0.9916 | Blender's AgX (Filament's): the hues held into the highlights, which desaturate towards white |
| `neutral` | `NeutralToneMapping` | 1.4061 | Khronos PBR Neutral: colours as made up to near white, a soft roll-off above |

- **Who chooses** (render/toneCurve.js `resolveTone`, the first that names a curve): the link's `?tone=aces|agx|neutral`;
  a film look's `tone` (the film looks' *Tone* group: *AgX tone*, *PBR Neutral tone*, *ACES filmic tone*; a world
  camera's *Tone curve* param) while a camera is looked through or Play's view option has the look; Graphics › *Tone
  curve* (ui/settings.js `graphics.tone`, `auto` by default); the rules' `default`.
- **The exposure matched at mid-grey**: each curve's factor brings 0.18 out where ACES puts it at exposure 1 (0.2131
  linear), so a curve changes the highlights and the colours, not the picture's brightness (PBR Neutral unmatched is
  about a stop darker there). toneCurve.js has the three curves written out from three's shaders, `midGreyFactor` finds
  the factor by bisection; test/toneCurve.test.js checks the stored ones.
- **The renderers**: render/view.js `applyTone`, each frame, sets the renderer's `toneMapping` and its
  `toneMappingExposure` = the eye's exposure (`setExposure`: 1 by day, wider by night) × the curve's factor. The readers
  of the exposure (the eyes' pupils, the flames' adaptation, the flash) take the eye's, not the factor. WebGL:
  post.js's OutputPass reads the renderer's curve as it draws (no post.js change). WebGPU: render/nodePost.js's
  `renderOutput` is given the curve when the chain is built, and `toneChanged` builds it again when the curve changes.
  The editor's stage (render/stage.js `setTone`: the Rig's close-ups, the labs) takes the link's or the saved setting's
  curve when it is made.
- **Judged on the bench**: `node scripts/lookBench.mjs --label tone --tone all` shoots the fire, the face, the dusk
  sky, the pasture and the snow once per curve ([look-bench.md](look-bench.md#the-tone-curves-compared)); the lead
  keeps ACES or changes the rules' default.

## A fire's light in a big place

The fire's light (render/view.js `updateFireLight`) sits at the flames' weighted centre and is scaled so that a fire
filling a third of its **reach** lights it like daylight. The reach is the scene's size, but no more than the fire's
own spread calls for (6 × its spread + 3 air cells, at least 30 m): two cars burning in a 426 m city are not lit as a
fire over the whole of it. A blast's flash scales with the scene up to 60 m the same way.

Close by it is held again: at the fire's own size (its spread, at least 1.5 m) its light is at most `FIRE_NEAR` (1.5)
× the daylight (by night the dark's floor of it), so a few hot voxels do not light what is within a metre many times
the daylight. A white cloud over a small hot patch in humid air is steam, not the light (render/smoke.js `steamDepth`:
[scene-looks.md](scene-looks.md#steam-that-thins-as-it-spreads)). The bloom takes only what is over its threshold, each
pixel's share clamped, so a wall lit just over white does not bloom as much as the fire.

## A steady image under a moving camera

PLAN3 [DK](../../plans/history/plan3-da-dn.md#phase-dk--skyvalley-a-steady-image-under-a-moving-camera-snow-lying-over-the-land-and-the-trees).
The rules the view follows:

- **Anything fitted to the view changes the image as the view moves.** Snapping the shadow's centre to texels is not
  enough: the sun's map covers the whole world when it can, else changes size in √2 steps with hysteresis (above).
- **Every distance switch needs room either way and must not change what light falls.** A level of detail may thin
  what is drawn; it should not switch off a shadow the eye can see. The crowns' shadow goes by tier and within the map
  (`leafShadow`), a tenth further before it goes; the crowns' detail steps have the same tenth.
- **A coarse level of detail must keep the surface where it was.** Coarse chunks are laid on the fine ground's height
  (`snapToGround`, a hair under it so the fine wins where both are drawn); otherwise far hills rise by up to a voxel,
  bury what lies on the ground and open seams.
- **Bounds for what the shader grows.** Batched trees' far cards are 2.5 × their size: their bounding sphere grows
  with them and takes every card.
- **Draw on what is drawn.** The snow stands on a height map of the drawn surface from above (`drawBed`: the
  surface's meshes on a layer of their own, one plain draw again only when a batch changes), at any level of detail.

Costs (skyValley at high, headless GPU Chrome on the laptop): the whole valley in the sun's map costs no more than a
fitted map; the snow's bed 1.3 ms a redraw, only when the surface is built again; `snapToGround` 0.3 ms a coarse chunk.

## The renderer: three.js r187 on WebGL2

The engine draws with three.js **0.187.0** (`WebGLRenderer`, WebGL2). PLAN3
[FV](../../plans/history/plan3-fo-fz.md#fv-threejs-r169--r187-on-the-webgl-path-threeupgrade-aaa-plan-a1-decision-d1). Our materials
are three's with `onBeforeCompile` patches (all through render/shaderPatch.js:
[renderer-core.md](renderer-core.md#shader-patches-chained-rendershaderpatchjs)). A patch that no longer finds its text
changes nothing and says nothing, so **test/shaderAnchors.test.js** checks every fixed text a patch searches for against
the installed three's ShaderChunk/ShaderLib: the next upgrade shows a lost anchor in node.

What the engine depends on in r187:

- **Shadow maps are depth textures compared in hardware**: `PCFShadowMap` is the soft one (a 5-tap Vogel disk rotated
  per pixel, `shadow.radius` its width in texels; `PCFSoftShadowMap` is deprecated); point lights' maps are cube depth
  maps. Anything reading a shadow map itself reads `shadow.map.depthTexture` as a `sampler2DShadow` (render/media.js).
- **PMREM is a cube render target**; rough materials' indirect specular is a little brighter; direct light has
  multi-scattering energy compensation.
- **three caches the pixel storage state**: raw `gl.pixelStorei` goes through `renderer.state.pixelStorei`.
- **Lambert and Phong take the scene's environment** as the standard materials do; ours are lit by the hemisphere
  light that stands for the sky, so render/lightLoops.js `installNoLambertIBL` keeps the environment's diffuse light for
  the standard materials only (else grass and the shore's tufts draw near white).
- `renderer.info.render.calls` counts the shadow pass's draws too.
- `THREE.Timer` instead of `THREE.Clock` (call `update()` each frame); `transformDirectionByInverseViewMatrix` instead of
  `inverseTransformDirection` in GLSL.

**On WebGL, its hook used**: the light-probe grid three hands every lit program (`NUM_LIGHT_PROBE_GRIDS`) carries our
voxel irradiance probes ([probe-gi.md](probe-gi.md), AAA A4; three's own `LightProbeGridWebGL` bake, a cube capture per
probe, not used). **On WebGL, its uniforms used**: the sun light's (`isSunLight`: `sunShadowMap`, `sunShadowMatrix[]`,
`sunShadowCascade[]`) carry our near cascades' atlas ([shadows.md](shadows.md), AAA A12; three's addon `SunLight` and its
view-depth fit not used). **On WebGL, not yet used**:
`renderer.compileAsync` (render/asyncCompile.js does its own), the old WebGL passes (TAARenderPass, SSRPass; our own SSR is render/ssr.js).
**WebGPU/TSL only**: the SSR, TRAA, SSGI and screen-space shadow nodes, clustered lights, the LightMapper, VXGI; and
`WebGPURenderer` does not run `onBeforeCompile` patches (the look's roadmap step A15). See [the plan: the look](../../plans/PLAN.md#area-look).
