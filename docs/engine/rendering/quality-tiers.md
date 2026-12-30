# Quality tiers: every feature by the hardware

render/quality.js, render/qualityApply.js. PLAN3
[CF](../../plans/history/plan3-ca-cz.md#phase-cf--quality-scales-with-the-hardware-the-audit),
[EA (one quality table)](../../plans/history/plan3-ea-en.md#phase-ea--renderer-core-one-lifecycle-one-light-rig-chained-shader-patches-one-quality-table).

## The tiers

*Graphics › Quality*: **ultra, high, medium, low, lowest**, or **auto**; `?quality=` holds a level for the page. The
table at the top of render/quality.js (its comment block explains every key) says what each changes. Every feature has
its numbers per tier, each better or equal a tier up (test/qualityTiers.test.js): medium and below keep the numbers the
features were tuned to on the integrated GPU; high and ultra get more detail, distance and samples.

- **The frame**: resolution (`scale`), shadows (`shadows`, `shadowMap` size, `softness`, `shadowEvery`), AO
  (`ao`, `aoSamples`), bloom, AA (`aa`: smaa, fxaa, none; under `taa` the fallback only: [temporal AA](temporal-aa.md),
  TAAU on medium and low), grade, haze (`fog`), `fogSteps`, `mediaSteps`, the lights
  (`lights`: [the light rig](renderer-core.md#the-light-rig-renderlightrigjs)).
- **The surface**: textures (`tex` 1024 on high and ultra, 512 medium, 256 below; `aniso`), hex tiling (`hex`,
  `hexGround`), triplanar (`tri`), large-scale variation (`macro`), the ground's ramp (`groundRamp`), LOD distance
  (`lodNear`), meshing budget (`meshMs`), round bark (`roundBark`).
- **Figures**: `figFar`, `figFull`, `figDetail`, `animRates`, faces (`faceNear`, `faceFar`), hair and cloth (`hair`,
  `hairNear`, `cloth`, `clothNear`), the ladder ([people-drawn.md](people-drawn.md)), creatures (`creatureLod`), the
  city's crowd (`crowdNear`).
- **Vegetation**: `leafNear`, `leafShadow`, `cover`, the grass blades (`grass`), the world's edge (`viewReach`).
- **Water and sky**: `oceanSeg`, `sprayNear`, `waterMirror` (the mirror's size), `mirrorEvery`, shores (`shore`),
  clouds (`clouds` volume or flat, `cloudSteps`, `cloudLight`, `cloudRes`, `cloudRange`, `cloudShafts`, `cloudRain`),
  `puddleWaves`, `hail`, `cenote`, `sandHaze`.
- **Effects**: `flameNear`, `smokeSteps`, `beam`, `firefly`, the car's frost, snow, plume and body (`frostRes`,
  `frostTex`, `carSnowSeg`, `plume`, `carBody`), `roadIce`, `snowDrift`, the boards' creak and voices (`creakDetail`,
  `creakVoices`, `voiceDetail`, `voiceNear`, `vocalVoices`), the mirrors (`SURVEIL_QUALITY`), places kept built
  (`keepPlaces`).
- **Culling**: `detailPx`, `shadowPx`, `occludeRays`, `occludeChunks`, `occludeHold`, `occludeFar`
  ([draw-calls-and-culling.md](draw-calls-and-culling.md#culling-the-frustum-per-pass-empty-pools-and-what-the-world-hides-plan3-ey)).

They are read at run time (quality.js `LIVE`): a switch changes numbers; it compiles and builds nothing. A texture size
down is copied from the bigger arrays' mips, one up is baked in the background while the old arrays are drawn
(render/pbr.js `pbrSwitchPlan`).

## One quality table

The tier tables of the modules are sections of render/quality.js's presets (`TIER_SECTIONS`: `preset.apes`,
`preset.marks`, `preset.dust`, `preset.particles`, `preset.reflect`, `preset.areas`, `preset.materials`, …): one setting
drives them all; the modules' old names are kept as views of them (`APE_TIERS = tiersOf('apes')`; also MONKEY_TIERS,
FISH_TIERS, SKY_TIERS, MARKS_TIERS, DUST_DRAW, DUST_TIERS, COMMAND_WALL, BRASS_CAP, MAG_CAP, FX_TIERS). Some sections:

- **`preset.debris`** (sim/crush.js `DEBRIS_TIERS`, `setDebrisTier`; PLAN3
  [FA](../../plans/history/plan3-fa-fn.md#phase-fa--the-dragon-breaks-walls-a-charge-a-tail-sweep-its-fire)): what a ram breaks out (a
  car, a tank, the dragon): `chunks` rigid lumps at once (120, 90, 60, 36, 20; past it the rest of a blow falls as
  flying voxels) and `perRam` voxels a blow breaks (320, 240, 160, 100, 60; the rest of its energy cracks what is left).
- **`preset.treeDetail`** (sim/treeDetail.js `TREE_DETAIL_TIERS`, render/barkLook.js `setBarkTier`,
  render/treeDetail.js `setTier`; PLAN3 [FJ](../../plans/history/plan3-fa-fn.md#phase-fj--trees-in-detail-close-up-each-kinds-bark-moss-fungi-ivy-ants)):
  a tree's ladder by distance: `bark` m within which its kind's bark, moss, lichen and wet are in the material
  (70 / 50 / 32 / 16 / 0), `close` m within which the nearest `trees` trees carry their growths (30 / 22 / 14 / 8 / 0 m;
  28 / 16 / 8 / 4 / 0 trees), `ivy` and `litter` the most leaves a tree, `ants` a trail and `antNear` m they are drawn
  within, `shadows` whether the growths cast. The lowest tier has none of it.
  [world-and-places.md "Trees close up"](../world/terrain-and-vegetation.md#trees-close-up).
- **`preset.insects`** (sim/insects.js `INSECT_TIERS`, `w.insectTier` set by the view each frame; render/insects.js
  `setTier`; PLAN3 [FC](../../plans/history/plan3-fa-fn.md#phase-fc--insects-bees-from-the-hive-to-the-flowers-flies-round-the-herds-the-dung-and-the-dead)):
  `bees` and `flies` at once (360/480 … 30/45), `near` m drawn whole with beating wings (9, 6, 4, 2.5, 0), `mid` m a
  speck (45 … 10), `far` m a faint shimmer of every `shimmer`-th past it (90, 70, 45; none on low and lowest), `sim` m
  from the eye within which a colony or a host has any out (120 … 30), `hz` their steps a second (30 … 10).
- **`preset.probeGI`** (render/probeGI.js, src/files/rules/probeGI.json `tiers`; FEAT-343, AAA A4): the voxel irradiance
  probes: off on the lowest (the old flat ambient), `spacing` 4 / 3 / 2 / 1.5 m on low / medium / high / ultra (at most
  `maxProbes`), `rays` a probe, `budget` probes traced a frame, `weighted` lookup (no leaks through walls) on high and
  ultra, `specOcc`. A change of tier compiles nothing (the grid stays in the scene): [probe-gi.md](probe-gi.md).
- **`preset.ssr`** (render/ssr.js, its pass in render/post.js; src/files/rules/ssr.json `tiers`; AAA-14, WP-SSR): the
  screen-space reflections, on high and ultra only and only with the TAA on (`res` 0.5 a side, `steps` 32 / 48, `refine`
  4 / 5, `maxDist` 40 / 60 m, `maxRough` 0.6 / 0.7); off below (the probe and the sky). A change of tier compiles
  nothing: [reflections-and-mirrors.md](reflections-and-mirrors.md#screen-space-reflections-aaa-14).
- **`preset.vfog`** (render/froxelFog.js, its pass in render/post.js; render/tslFog.js on WebGPU;
  src/files/rules/volumetricFog.json `tiers`; AAA-24, WP-FOG): the volumetric fog's froxel grid (`rows` down, `slices`,
  `far` m, `lights`, `shadowLamps` (WP-FOG2: the lamps whose shadow maps carve their shafts, 4 / 2 / 1), `history`; `steps` of the WebGPU march): off at low and lowest, medium 45 rows × 32 slices to 64 m,
  high 72 × 48 to 96 m, ultra 90 × 64 to 128 m; Graphics › Volumetric fog turns it off. **`preset.specOcc`** (0..1,
  render/specularOcclusion.js): the specular occlusion's strength, on where the AO is (high, ultra); **`preset.aoBent`**
  (0..1, WP-FOG2): GTAO's bent normals' strength (the diffuse and the specular occlusion by the bent cone; high, ultra; WebGL):
  [lighting-and-frame.md](lighting-and-frame.md#volumetric-fog).
- **`preset.cascades`** (render/shadowCascades.js, contactShadows.js, cardShadows.js; src/files/rules/shadows.json `tiers`;
  FEAT-346, AAA A12): the sun's `near` cascades (3 on ultra, 2 on high, none below: the sun's one map as before), their
  `splits` m and `tile` texels, `farEvery` (the sun's own map, the far cascade, every 2nd / 3rd frame then), `pcss` on
  the nearest (high and ultra; PCF below), the screen-space `contact` shadows { on, steps 16 / 12, res 1 / 0.5 }, the
  hair and coat `cards`' shadow. The near light is made at the start tier's count (none on medium and below: their
  programs as before); a tier without hides it, compiling nothing: [shadows.md](shadows.md).
- **`preset.skyLut`** (render/sky.js, render/atmosphere.js, src/files/rules/sky.json `tiers`; FEAT-345, AAA A13): Hillaire's
  sky-view LUT, `lut` 128 × 64 / 96 × 48 / 64 × 32 / 48 × 24 on ultra / high / medium / low (none on the lowest: the keyed
  sky), its `steps`, `rows` baked a frame when the sun has moved; `aerial`: the aerial perspective on every fogged
  material on medium and up (standing in for `fog`, the quality's haze; low and lowest keep the old fog). No compile on a
  change: [the physical sky](../weather/sky-and-clouds.md#the-physical-sky).
- **`preset.buildingTrim`** (render/buildingTrim.js, src/files/rules/buildingTrim.json `tiers`; FEAT-345): `trim` the
  voxel buildings' sills, frames, lintels and fascia (low and up), `interior` the rooms behind their windows (high and
  up): [trim and windows](../world/models.md#trim-and-windows).
- **`preset.caustics`** (render/caustics.js `Caustics.setTier`, src/files/rules/caustics.json `tiers`; FEAT-370,
  [caustics.md](caustics.md)): `on` the net of light under the water (from medium), `above` the sun mirrored off the
  water onto hulls and quays (from high), `k` × both. Off on low and lowest, where the water's own net is drawn as before.
- **`preset.snowLook`** (render/snow.js `setTier`, src/files/rules/snow.json `tiers`; FEAT-362): the lying snow's close
  layer, `detail` 0 (lowest: the old relief) to 3 (ultra), full within `near` m, faded by `far` m to the macro:
  [snow up close](../weather/snow-ice-and-hail.md#snow-that-holds-up-close-feat-362).
- **`preset.crowdHair`** (sim/crowdHair.js, src/files/rules/crowdHair.json `tiers`; WP-CROWDHAIR): which share of the
  crowd draws its face and body hair presets as cards (100 / 60 / 25 / 0 / 0 %, within `cardsNear` m) or as paint only
  (at least painted: 100 / 100 / 70 / 35 / 0 %, within `paintNear` m); the rest only the tint, with nothing made for them:
  [the crowd's face and body hair](../people/hair-and-faces.md#the-crowds-face-and-body-hair-by-reference-packed-by-quality-tier-wp-crowdhair).
- The other sections are described with their systems: marks and dust
  ([ground-marks-and-dust.md](ground-marks-and-dust.md)), particles
  ([particles-fire-media.md](particles-fire-media.md)), reflections ([reflections-and-mirrors.md](reflections-and-mirrors.md)),
  areas ([areas-side-by-side.md](areas-side-by-side.md)), materials ([materials.md](materials.md)), settled cover
  ([settled-cover.md](settled-cover.md)), hanging cloth ([hanging-cloth.md](hanging-cloth.md)).

## What medium and below leave out

- **Small things far off** (render/detailCull.js; `detailPx`, `shadowPx`): on medium a mesh under 1 pixel across on the
  screen is not drawn that frame (nor into the water's mirror), one under 3 casts no shadow into the sun's map; low 1.5
  and 4, lowest 2 and 4; high and ultra draw all of it. Bounding spheres only (an object's own where render/culling.js
  gave it one), childless meshes only, what is not frustum culled left alone; put back after the frame.
- **The water's planar mirror** (render/waterMirror.js `mirrorDue`; `mirrorEvery`: 1 high and ultra, 2 medium, 3 low,
  4 lowest): the whole scene drawn a second time, kept for a frame or more (its texture and matrix together), drawn at
  once when the eye moves over 0.5 m or turns over 3°.
- **Low and lowest nearer**: the full figures (`figFar` 18 and 14 m, medium 23), their animation rates, the leaf cards
  (`leafNear` 14 and 10 m), the ground cover (× 0.75, × 0.5), the flames, the smoke's steps (64, 48), the sea's spray,
  the edge's reach, the mirror's size (0.35, 0.25), the ocean's rings.
- **The sun's shadow** every other frame on medium and below (`shadowEvery`); one map, PCF, no near cascades, contact
  shadows or card shadows (`cascades`: high and ultra).
- **Crews** (render/frigateCrew.js `crewNear`, `crewEvery`): the frigate's and the shipyard's crews are full figures
  within the tier's `figFar` (23 m on medium, 40 on ultra), their shadows within twice its `figDetail`, posed every
  frame within 9 m, further by the tier's `animRates`; only the crew's group matrix is composed.

On every tier: a train's door leaves are drawn merged while its doors are shut (render/railTrain.js), and a worker's
meshing job is gathered over frames within the meshing's budget (render/worldSurface.js `chunkJobSteps`).

## Auto: the governor

**Auto** starts by the GPU (`gpuClass`, `startLevel`: high on a discrete one, medium on an integrated one; a software
renderer starts at medium and goes no higher) and is governed by render/quality.js `governFrame` and `autoStep`
(render/view.js `governQuality` feeds it each frame's time):

- It measures the **median** frame time of windows of ~2 s (a hitch, a garbage collection or a place's meshing moves a
  mean, not a median), leaving out the frames that compiled shaders (and a second after), those while a place is
  prebuilt, those behind the loading screen and for 20 s after it, the ~2 s after a switch and a lone frame over 4× the
  last median.
- **After a camera cut** (quality.js `cameraCut`: the camera moved over 3 m or turned over ~26° in a frame; a film's
  cut, the walk or third person, another view) the window is forgotten and the next 3 s left out: those frames are
  what came into view being built, not the scene's pace. (A tier step changes the whole picture and rebuilds
  materials, so stepping on a cut makes the image flicker.)
- Three windows over 40 ms (under ~25 fps; the aim is a steady 30) step down; five under 24 ms step up, into ultra only
  under 15 ms for ~16 s.
- **A step down that did not help is undone** (two windows after it, the frames neither under the slow mark nor 25 %
  faster) and the levels under it are not tried again for 5, 10, 20, 40, then every 80 minutes: the frame's cost was
  the CPU's (the simulation, three.js's draw submission), which no tier takes away, so the look is kept.
- A level found too slow right after a climb into it is not tried again for 2 minutes.

Tested in test/qualityGovernor.test.js (spikes, compiles, a GPU-bound and a CPU-bound scene, a light one, the
see-saw).

## Adaptive quality in the View

*View* (on by default): when frames are slow (rendering in software) the view steps its resolution, ambient occlusion
and shadows down, and back up when there is time to spare; a software renderer is recognised at the start and begins a
step down. Shadows stepped down are only no longer drawn (the lights keep `castShadow`:
[renderer-core.md](renderer-core.md#shader-compiles-lights-and-shadows-fixed-from-the-start)); shadows switched off in
the View settings are off for real.
