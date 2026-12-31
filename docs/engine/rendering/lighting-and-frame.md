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
- **Post-processing**, in order: GTAO (from the scene's own depth, normals reconstructed: no second scene draw; on high
  and ultra with [specular occlusion](#specular-occlusion)), the
  overlay's flames and spray (before the bloom, so fire glows), on high and ultra the screen-space reflections
  ([reflections-and-mirrors.md](reflections-and-mirrors.md#screen-space-reflections-aaa-14), AAA-14), from medium up the
  [volumetric fog](#volumetric-fog) (AAA-24), the media pass (fog banks, ground dust, sand haze,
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

## Volumetric fog

AAA-24 (WP-FOG). Numbers: `src/files/rules/volumetricFog.json`; the tier's in `render/quality.js` `TIER_SECTIONS.vfog`;
code: `render/froxelFog.js` (WebGL), `render/tslFog.js` (WebGPU); tests: `test/froxelFog.test.js`.

- **What it is**: a froxel volume, the view's frustum cut into cells (rows down the screen, rows × the aspect across,
  `slices` along the depth to `far`), kept as one 2D atlas (the slices tiled). Three small draws a frame, none of the
  scene, between the screen-space reflections and the media pass:
  - **inject** (a cell a texel): the cell's centre in the world, jittered along its slice each frame; the weather's
    local medium there (`weatherMedium`: fog, mist from the humidity past `mistFrom`, rain, dust, falling snow, each
    with its density and its height scale over the ground under the cell (see the ground below); a haze floor
    everywhere; the fire's smoke in a column over it), broken up by a drifting noise; lit by the sun through its shadow
    map with Henyey-Greenstein's phase (`phaseG`: the shafts through the trees and the windows brightest toward the
    sun), the sky (even) and the nearest lamps (the light rig's point and spot lights, the fire: intensity / d², their
    cones; the tier's `lights` at most; the lamps' shadows below). Blended with the last frame's cell at the same place
    in the world (reprojected: the jitter averaged; thrown away at a cut)
  - **integrate** (a cell a texel): the cells in front summed front to back, energy-conserving
    (S += T × L × (1 − e^(−σ dz)) / σ, T ×= e^(−σ dz))
  - **apply** (full resolution): the scene's depth → its slice → colour × T + S (two slices lerped, bilinear in
    each); the sky takes the whole volume
- **The slices**: exponential in (z + `offset`) from `near` to `far`: thin near the eye, long far off; the offset
  keeps the first ones from being needlessly thin.
- **The far look unchanged**: the material fog (FogExp2) and the [aerial perspective](../weather/sky-and-clouds.md#the-aerial-perspective)
  stay as they were; the volume adds the local medium near the eye and thins it to nothing from `fadeFrom` × far to
  far, so there is no edge where it ends. **The carve**: the material fog's light is partly the sun's (`carve` ×
  the sun's share of the light); in the sun's shadow the volume takes that share away (−fog colour × share ×
  (1 − shadow) × dF/dz): the fog under a canopy or in a room is darker, the shafts stay bright, the open land as
  before.
- **Tiers**: off at low and lowest; medium 80×45×32 cells to 64 m, 2 lamps; high 128×72×48 to 96 m, 4 lamps; ultra
  160×90×64 to 128 m, 8 lamps. **Graphics › Volumetric fog** (`graphics.volumetricFog`) turns it off on every tier.
- **The lamps' shadows** (WP-FOG2; `lampShadows`, the tier's `shadowLamps`; `lampShadowOf`, `lampShadowSlots`): a
  point or spot lamp among the tier's `lights` whose shadow map is drawn (the light rig's shadow slots: `castShadow`,
  `shadow.intensity` > 0, three's PCF comparison map) lights the cells through that map, so its shaft is carved where
  a pillar, a beam or a man stands between it and the cell. A point light's cube map is read as three's
  `getPointShadow` reads it (the depth along the face's axis), a spot light's 2D map through its shadow matrix; one
  lookup a cell a lamp (no filter: the cells and the temporal blend soften it), the light's own bias plus `bias`
  toward the light. The shader holds `points` cube and `spots` 2D slots (two each); the tier's `shadowLamps` at most:
  ultra 4, high 2, medium 1, none below; the strongest lamps that cast shadows get them first. Each map a uniform of
  its own (a sampler array is read with a constant index only); an unused slot three's empty shadow texture.
- **The ground under each cell** (WP-FOG2; `ground`; `FogGround`, `groundGrid`, render/view.js `fogGroundAt`):
  the medium's height is over the ground under the cell, not under the eye. A map round the eye (`cells` × `cells`,
  48, over a square of side 2 × far × `margin`: about 4.4 m a cell at high) holds in each cell the lowest of
  `sub` × `sub` columns in it (each column's top of the ground's materials, `materials`: soil, rock, sand, water…,
  under a house or a tree standing on it, scanned down at most `scan` cells) and the lowest cell within
  `poolRadius` m (30) round it. The medium's ground is the cell's ground lowered toward that low by `pool` (0.5): fog
  in a valley sits in the valley and thins on the hills round it, half as thick as a layer laid over every hill would
  leave it, and no longer depends on where the eye stands (before, from a hill the valley filled up to the hill's
  level). Read bilinear in the inject shader (four texel loads of an RG float map); refilled when the eye has moved
  `refreshCells` cells (2), the world changed or `everyS` s (3) passed (48² × 2² column scans, ~0.5 ms on the CPU at
  a refill); outside the map or in a world without columns (the smooth city) the ground under the eye as before.
- **Indoors** (a dark place) none of the weather's medium: the haze floor and the fire's smoke, lit by the fire and
  the lamps (a fire-lit hall).
- **The WebGPU path** (`render/nodePost.js`): a march a pixel instead of the grid (the tier's `steps`, jittered,
  resolved by TRAA), the same medium, phase, lamps and smoke, summed the same way; no shadow map there yet (no
  shafts, no carve, no lamps' shadows). The ground map is the same (`FogGround`, render/tslFog.js `groundNode`), read
  at the ray's two ends (the eye, the scene's point or the far end) and lerped along the ray: eight texel loads a
  pixel, not one a step.
- **Costs** (estimates, not measured): the lamps' shadows one comparison lookup a cell a shadowed lamp: high (2 lamps,
  166 k cells) ~0.05-0.1 ms, ultra (4, 518 k) ~0.2-0.3 ms; the ground four texel loads a cell (~0.03 ms at high) and
  the map's refill on the CPU (~0.5 ms every few seconds of walking); WebGPU's ground eight loads a pixel (~0.05 ms at
  1080p).
- **Left**: the bench shots; the costs measured (estimates: medium ~0.4 ms, high ~0.8 ms, ultra ~1.5 ms at 1080p,
  plus WP-FOG2's above); the GLSL compiled on a GPU; the lamps' shadows soft (one lookup, no filter) and on WebGPU;
  the WebGPU path's sun shadows and froxels (compute).

## Specular occlusion

AAA-24 (WP-FOG). `render/specularOcclusion.js`; strength per tier: `volumetricFog.json` `specOcc.tiers` (high and
ultra, where the AO is).

- **Lagarde's formula** (Moving Frostbite to PBR): so = saturate((N·V + ao)^exp2(−16 roughness − 1) − 1 + ao): the
  AO itself for the roughest, a little less than the AO for a smooth surface seen head-on, more at grazing.
- **GTAO's blend** (three's GTAOPass's last draw, which multiplies the frame) made specular-aware: the diffuse share
  by the AO as before, the specular share (a metal all of it; a dielectric its Fresnel, less the rougher) by so. The
  roughness and metalness from the scene's material output (render/velocity.js, drawn with the TAA while the SSR or
  this is on), the normal from the depth; without the material output the AO alone, as before.
- **The screen-space reflections** (render/ssr.js): the found reflection × so: a crease, the underside of an eave
  does not mirror what the ray met.
- **Baked AO**: three's own (`aomap_fragment`, `computeSpecularOcclusion`: the same formula) on every material with
  an aoMap; **the large scale**: the irradiance probes' visibility toward the reflection ([probe-gi.md](probe-gi.md)).
- **The WebGPU path**: three's GTAONode (half resolution) where the tier has it, the frame × so on its specular share
  (the SSR's reflection with it); its diffuse AO still left (gpuPath.json `postLeft`).
- **Bent normals** (WP-FOG2; `volumetricFog.json` `bent`, the tier's `aoBent`: high and ultra; `installBentNormals`,
  `bentDiffuse`, `conesSO`): three's GTAO shader is patched (once, at the pass's making; nothing changed if its text is
  not the expected) to find each pixel's bent normal, the mean of its unoccluded directions: in each slice the
  bisector of its two horizons, weighted by the normal's share in the slice, summed. It goes beside the AO in the
  AO's own target (red the AO as before, green and blue the bent normal in a frame round the view ray: the bent
  normal always faces the eye, so two numbers hold it) and is denoised with it (the denoiser's luminance the AO alone,
  so the AO comes out as before). No new target, no new draw. GTAO's blend then uses it:
  - **diffuse**: the AO × the sky's light through the open cone round the bent normal (aperture cos = √(1 − ao))
    against the whole hemisphere round the normal, the sky taken as L(ω) = 1 + `skyTilt` (ω · up): an opening toward
    the sky a little lighter, the underside of an eave or a table darker than the AO alone; 1 where open;
  - **specular**: the cone-cone occlusion (Jimenez et al. 2016, the caps' intersection as Oat & Sander's smoothed
    approximation): the visibility cone round the bent normal against the reflection's cone from the roughness (cos =
    2^(−3.32 α²)), over the same for the open hemisphere round the normal, so an open surface is 1 at any angle (the
    wet street's grazing reflection kept); a mirror (α < 0.01) left alone. In place of Lagarde's (mixed by the
    strength); the SSR's found reflection the same. Never under 1 − `specFloor` × (1 − ao) (`bentSpecFloor`;
    `specFloor` 1.5; WP-DARKWALLS2, 2026-12-30): the visibility cone is narrowed alike on every side of the bent
    normal, so at a grazing view (a wall seen from above, its reflection near the horizon) any ao under 1 left the
    reflection's cone outside it. An open outer wall with GTAO's ao of 0.85–0.95 kept 0–0.2 of its reflection, and a
    metal one (all of its light specular, so the blend's factor is the so alone) drew black: the harbour's terminal at
    high, lit with either the bent normals or the specular occlusion off. Now such a wall keeps 0.78–0.93 at any angle;
    a deep crease (ao 0.2) is still left to the cones (about 0.1). The diffuse (bentDiffuse) is not touched by it.
    test/darkWalls2.test.js.
  WebGL only: the WebGPU scene pass's colour targets are near the adapter's limit (40 bytes a sample) and three's
  GTAONode gives no bent normal (gpuPath.json `postLeft`). Cost: a few instructions a slice in GTAO, the blend's
  normal from the depth read when the material output is not (estimate < 0.05 ms at 1080p).
  The bent normal reaches the diffuse ambient here, in GTAO's blend, as the sky's light through its cone; the forward
  pass's probe lookup (render/probeGI.js) still takes the surface's normal: turning that lookup to the bent normal needs
  the AO before the lighting (a depth pre-pass or last frame's AO reprojected), not done (WP-FACELIGHT's note).
- **Multi-bounce colour** (WP-FACELIGHT; `volumetricFog.json` `multiBounce`, the tier's `aoBounce`: high and ultra;
  `multiBounce`, GLSL `soBounce`): GTAO's occlusion was a grey dip, so a crease on skin went grey. Jimenez et al. 2016's
  fitted cubic gives back the light that bounces once more inside the crease, more on a bright surface and in its own
  colour: ao' = max(ao, ((a·ao + b)·ao + c)·ao), a = 2.0404·albedo − 0.3324, b = −4.7951·albedo + 0.6417, c =
  2.7552·albedo + 0.6903, per channel, on the diffuse share of the blend (the specular share keeps its so). The post
  chain has no albedo: the material output marks skin (render/velocity.js: the figure's program sets its metalness to
  −0.1 where its SSS weight is, so the output's G is 0.45, read by every other reader as a dielectric, metal 0), whose
  albedo is `skin` (0.78, 0.5, 0.4: a crease on skin keeps a warm share); every other pixel the grey `albedo` (0.4).
  A screen-space bounce of the neighbours' colour (SSGI) is out of scope. WebGL only. Cost: a few ALU a pixel in the
  blend. test/faceLight.test.js.

## Depth of field outside the films

A portrait's shallow focus (WP-PORTRAIT, FEAT-477 point 9): the eyes sharp, the ears, the shoulders and what is behind
soft. `render/depthOfField.js`, the numbers in `src/files/rules/portraitDof.json`, the tiers in render/quality.js
`TIER_SECTIONS.dof` (LIVE.dof).

- **The lens.** A thin lens on a full-frame sensor (36 mm wide): the focal length is the camera's own fov's
  (`lensFocal`), the f-number, and the focus distance along the view. A point at d blurs to
  `cocScale × |d − focus| / d` pixels (cinema/lens.js `cocScalePx`, the films' formula: c = f² |d − s| / (N d (s − f))
  on the sensor), clamped to `maxCocShare` of the picture's width (0.012: 23 px at 1920). Off under `minCocPx`.
- **The gather.** The films' gather, shared: `DOF_GATHER` (render/cinePost.js imports it). A golden-angle disc of taps
  round each pixel, each counted where its own blur reaches this pixel (scatter as gather); a tap behind the pixel is
  no blurrier there than the pixel's own blur, so in-focus hair and skin keep their edges and a blurred foreground
  spreads over what is sharp behind it. In linear HDR, before the tone mapping: a bright spot keeps its weight.
- **By tier.** Off on low and lowest. Medium gathers at half resolution (32 taps), then upsamples with depth weights
  (`DOF_UPSAMPLE`: the four half-resolution taps weighted by how close their depth is to the pixel's, so a blurred
  background does not take the face's colour at its edge). The sharp frame is kept where the pixel's own blur and the
  foreground's cover are under a pixel. High is full resolution (48 taps), ultra 64.
- **Autofocus.** The nearest shown figure's nearer eye (OperatorFigure `eyesWorld`: faceRig.js FC.E's eye centres plus
  the eyeball's radius, from the head bone), its depth along the view (`eyeFocus`). Eased in dioptres at
  `autofocus.ease` per second (`easeFocus`), and snapped on the first frame or on a jump of more than `snapDioptres`.
  With no eyes it focuses on the middle of the picture (the gather's focus < 0).
- **Where.** The editor stage (render/stage.js `dofFor`, its view's `dof` lens): the frame goes into render/skinSSS.js
  StageSkinSSS's multisampled HDR target (its depth kept), then the SSS where the tier has it, then this, then the
  output pass. human.html has it **on by default in its head close-ups** (closer than `human.closeUpDist`, 1.2 m;
  `pages.human`), with the Controls tab's Lens row (auto / on / off, the f-stop, the focus: 0 means his eyes). The Rig
  is off unless asked (`setLens`, the look bench's rig shots' `dof`: [the look bench](look-bench.md)). In the game it is
  off unless the link asks: render/post.js `DofPass` after the firefly guard, before the bloom and the TAA. The TAA
  resolves the gather's taps with the frame's jitter, as Unreal runs its DOF before its TAA; there the focus is the
  middle of the picture or `&focus=`.
- **The link.** `&dof=0|1`, `&fstop=2.8`, `&focal=85`, `&focus=auto|<m>` (`parseDofParams`). A given f-stop or focus
  turns it on. On human.html and the Rig, `&focal=` sets the camera's fov for that lens on the 36 mm sensor
  (`focalFov`). human.html also steps the camera back so the framing `&dist` gave is kept: a longer lens from further
  off, as a photographer stands.
- **WebGPU.** render/tslDof.js: three's DepthOfFieldNode (near and far fields kept apart, its 64 + 16 taps at half
  resolution on every tier) given the thin lens's blur in place of its own linear ramp. The node blurs by
  smoothstep(0, 1, |viewZ′|) × the largest blur, so it is handed the inverse smoothstep of the lens's blur over the
  largest, signed by the side of the focus (`viewZFor`). On the stage it goes after the SSS (tslSkinSSS.js
  StageNodeSSS), in the game before the TAA (render/nodePost.js).
- **Motion blur** outside the films is not shared. The TAA's velocity exists, but the films' VelocityBlurPass blurs
  by the camera's motion from the depth and its history pass mixes frames; neither is a per-object blur from the
  velocity target, so it is left (the films keep theirs).
- **Cost** (estimates, not measured on a good GPU): full resolution at 1080p, 48 taps a pixel of depth and colour, about
  1–2 ms on a mid desktop GPU; medium's half-resolution gather about a quarter of that plus the upsample's 8 taps. On the
  stage at medium it also routes the frame through the 4× multisampled HDR target the SSS uses on high (the WebGL
  stage drew straight to the canvas there before). test/portraitDof.test.js.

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

## Scene lights and the studio's lights

A scene's light (`public/library/models/light.json`: omni or directional) is drawn by `render/sceneLights.js` through the view's light
rig (`render/lightRig.js`): a stand-in point or spot light, so the shader's light count never changes. Each frame it
reads its world entry (colour, strength, reach, cone, direction, place, shadow), so Edit world's handles and
Properties change it live without building the world again (WP-LIGHTUX, `editor/lightMarkers.js` `live`). In Edit
world it is drawn as an icon too ([the editor](../editor/editor.md), *Lights*).

human.html's studio (`render/stage.js` STUDIO) uses the same model: its key and rim are directional lights of
`public/library/models/light.json` params (`render/lightAim.js` `studioLights`: the stage's colour, strength and direction, so the
default look is unchanged), set with the scene editor's light panel and drawn with its icon; the key's direction is
the view's `keyDir`, the rim's its `rimDir`. The fill is the sky's hemisphere light and stays as it is.

**The studio light set** (WP-FACELIGHT, FEAT-358; src/files/rules/studioLights.json; render/stage.js `setLighting`,
`lightSet`): the stage has two sets. `sky`, the default, is the game's, as above. `studio` is a photographer's three-point
set for looking at a figure: a warm key (#ffe8d0, 1.7) from front left above, a cool-neutral fill (#e4ecf7, 0.5) from
beside the camera (1.4 m to its right, a little up), a near-white rim (1.5) from behind, a low neutral ambient (the
hemisphere light grey, 0.12) and the CC0 Poly Haven studio HDRI (assets/hdri/studio_small_09, the look bench's) as a soft
neutral environment (0.6). Before it the shadow side of a face took the sky dome's environment and the hemisphere's
blue: a saturated blue shade. Now it reads grey. The set uses the stage's own lights: the key, the rim, the hemisphere
light, and one point light of the stage's light rig for the fill (no falloff, decay 0, so its strength does not change
with the camera's distance; asked each draw). Nothing is added, so no program compiles again on the switch. A view's own
aim (human.html's handles: `keyDir`, `rimDir`) still wins. It is chosen by the Rig's **Light** choice (Game sky, Studio),
`?light=studio` on any stage page (human.html, the editor) for one visit, and the look bench's Rig close-ups
(lookBench.json `studio.light`). The HDRI is loaded and prefiltered once, the sky's map drawn meanwhile.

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
