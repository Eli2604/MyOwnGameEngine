# Rendering and performance

How the engine computes only what is active and draws the voxel world. One subject per file; the history of each
piece is in its PLAN3 phase, linked from the file.

- [voxels-and-performance.md](voxels-and-performance.md): why voxels; sleeping blocks, the heat at 20 Hz, the whole-grid
  scans; fine detail close up; the voxel size; measuring with scripts/bench.js.
- [gpu-solvers.md](gpu-solvers.md): the air model and radiation blur on WebGPU compute; the backend choice, the
  emulation, tests, limits.
- [world-surface.md](world-surface.md): the smooth surface over the voxels (meshing, edits, the simulation on it), the
  PBR library, scanned materials, finishes, the bake and its cache.
- [scene-looks.md](scene-looks.md): the forest, steam, fog banks, the city's streets and marks, the carrier, the armour
  range's tree lines, the water fixes.
- [lighting-and-frame.md](lighting-and-frame.md): sky light, the sun's shadow, the post chain, a fire's light, a steady
  image under a moving camera, three.js r187.
- [standard-techniques.md](standard-techniques.md): the standard real-time techniques (noise, normal and roughness maps, AO, soft shadows, SSS, planar reflection, caustics, Fresnel and rim light, volumetric fog, bloom, tone mapping): where each stands and whether to go further.
- [caustics.md](caustics.md): the caustics (FEAT-370): the moving net of light on whatever lies under the water, and the
  flicker the water reflects onto hulls, quays and bridges just above it. One addition to three's lights chunk and a window of
  water cells round the eye. Both renderer paths, by tier.
- [shadows.md](shadows.md): the sun's shadows (AAA A12): near cascades round the camera (texel-snapped, blended into
  the sun's own map), PCSS on the nearest, screen-space contact shadows, the hair's and coats' shadow pools; costs by tier.
- [probe-gi.md](probe-gi.md): the voxel irradiance probes (AAA A4): a probe grid traced over the voxels in a worker, L1
  harmonics in a 3D texture, one shared chunk read by every lit material (the ambient by where a thing stands; specular
  occlusion).
- [look-bench.md](look-bench.md): the look bench (AAA A0): fixed shots of the teaser, the Rig's close-ups (an HDRI
  studio) and three outdoor scenes at every tier, shot before and after each roadmap step, compared side by side; the
  credits (assets/CREDITS.md).
- [temporal-aa.md](temporal-aa.md): temporal AA (AAA A2): the velocity target every program writes (one shared patch),
  the jitter, the motion pass, the resolve with its clip and reactive mask, RCAS, TAAU on medium and low, the WebGPU
  path's TRAA, the bench's held history.
- [quality-tiers.md](quality-tiers.md): the tiers and their keys, one quality table (`TIER_SECTIONS`), what medium and
  below leave out, the auto governor.
- [renderer-core.md](renderer-core.md): the renderers' lifecycle, the light rig, chained shader patches, shader compiles
  kept out of play; [shapes from library files](renderer-core.md#shapes-from-library-files) (render/fileShapes.js,
  made once from the old code: git e0001b44:scripts/makeRenderFiles.mjs).
- [draw-calls-and-culling.md](draw-calls-and-culling.md): draw calls (batched trees, merged creatures and doors,
  matrices), culling (bounds, empty pools, occlusion by the voxels).
- [materials.md](materials.md): the material library for hand-made meshes (`mat`, `matUnique`).
- [model-pipeline.md](model-pipeline.md): the library's models optimised in plain JS (reindexing, vertex-cache order, quantisation, the lower rungs; `scripts/optimizeModels.mjs`) and the texture rungs by tier (FEAT-330, AAA A8).
- [particles-fire-media.md](particles-fire-media.md): one particle system, one fire look, one media pass.
- [people-drawn.md](people-drawn.md): render/people.js levels and ladder, the figure pool, the far crowd instanced.
- [reflections-and-mirrors.md](reflections-and-mirrors.md): reflections by distance; the cars' mirrors.
- [rayengine-reference.md](rayengine-reference.md): RayEngine (native C++ path tracer, Apache-2.0) as an offline ground-truth reference for the look bench, not a renderer; scripts/rayRefExport.mjs and scripts/rayRef.mjs export a bench shot and set its reference beside the bench's picture (FEAT-331).
- [ground-marks-and-dust.md](ground-marks-and-dust.md): ruts, tracks and prints; dust raised and carried by the air.
- [settled-cover.md](settled-cover.md): dust, sand and snow lying on things, blown, wiped and baked by distance.
- [hanging-cloth.md](hanging-cloth.md): curtains, tents, banners and flags drawn: cuts, tears, threads, holes, LOD.
- [areas-side-by-side.md](areas-side-by-side.md): neighbouring areas by distance, the border crossing, the memory.
- [costs-and-limits.md](costs-and-limits.md): the latest step and frame times, the load time, flaky tests.

The old single file [performance-and-rendering.md](../performance-and-rendering.md) is now an index from its old
headings to these files.
