# Performance and rendering

This file is now an index. Its content was rewritten as one-subject files in [rendering/](rendering/README.md), which
describe the engine as it is now; the history of each piece is in its PLAN3 phase, linked from the new files. Each old
heading below keeps its anchor and points to where its content lives now.

## Why voxels?

Now in [rendering/voxels-and-performance.md](rendering/voxels-and-performance.md#why-voxels).

## Performance: only what is doing something is computed

Now in [rendering/voxels-and-performance.md](rendering/voxels-and-performance.md#zones-and-sleeping-blocks) (sleeping
blocks, the heat step's scans, the heat at 20 Hz, measuring with scripts/bench.js).

## Grid solvers on the GPU (WebGPU)

Now in [rendering/gpu-solvers.md](rendering/gpu-solvers.md).

## The world drawn: smooth, textured surfaces over the voxels

Now in [rendering/world-surface.md](rendering/world-surface.md) (meshing, the PBR library, scans, finishes, the bake),
[rendering/scene-looks.md](rendering/scene-looks.md) (the forest, the city, the carrier, the other scenes) and
[rendering/lighting-and-frame.md](rendering/lighting-and-frame.md#the-frame) (light and the frame).

## Quality, close-up detail and voxel size

Now in [rendering/quality-tiers.md](rendering/quality-tiers.md#adaptive-quality-in-the-view) (adaptive quality) and
[rendering/voxels-and-performance.md](rendering/voxels-and-performance.md#fine-detail-close-up) (fine detail close up,
the voxel size).

### Quality tiers: every feature by the hardware

Now in [rendering/quality-tiers.md](rendering/quality-tiers.md).

## Many people: full figures within a budget, the far crowd instanced

Now in [rendering/people-drawn.md](rendering/people-drawn.md#full-figures-within-a-budget-the-far-crowd-instanced).

## Draw calls: what a frame costs the CPU

Now in [rendering/draw-calls-and-culling.md](rendering/draw-calls-and-culling.md#draw-calls-what-a-frame-costs-the-cpu).

## Culling: the frustum per pass, empty pools, and what the world hides (PLAN3 EY)

Now in [rendering/draw-calls-and-culling.md](rendering/draw-calls-and-culling.md#culling-the-frustum-per-pass-empty-pools-and-what-the-world-hides-plan3-ey).

## Shader compiles: lights and shadows fixed from the start

Now in [rendering/renderer-core.md](rendering/renderer-core.md#shader-compiles-lights-and-shadows-fixed-from-the-start).

## A fire's light in a big place

Now in [rendering/lighting-and-frame.md](rendering/lighting-and-frame.md#a-fires-light-in-a-big-place).

## A steady image under a moving camera

Now in [rendering/lighting-and-frame.md](rendering/lighting-and-frame.md#a-steady-image-under-a-moving-camera).

## One engine: the ground's marks and the dust off it (PLAN3 DT)

Now in [rendering/ground-marks-and-dust.md](rendering/ground-marks-and-dust.md).

### The ground's marks: sim/groundMarks.js

Now in [rendering/ground-marks-and-dust.md](rendering/ground-marks-and-dust.md#the-grounds-marks-simgroundmarksjs).

### The dust off the ground: sim/groundDust.js

Now in [rendering/ground-marks-and-dust.md](rendering/ground-marks-and-dust.md#the-dust-off-the-ground-simgrounddustjs).

### Costs

Now in [rendering/ground-marks-and-dust.md](rendering/ground-marks-and-dust.md#costs).

## Hanging cloth drawn (PLAN3 EX)

Now in [rendering/hanging-cloth.md](rendering/hanging-cloth.md).

## Dust, sand and snow settled on things (PLAN3 EW)

Now in [rendering/settled-cover.md](rendering/settled-cover.md).

## The renderer core: one lifecycle, one light rig, chained shader patches (PLAN3 EA)

Now in [rendering/renderer-core.md](rendering/renderer-core.md).

### The renderers' lifecycle (render/rendererSet.js)

Now in [rendering/renderer-core.md](rendering/renderer-core.md#the-renderers-lifecycle-renderrenderersetjs).

### The light rig (render/lightRig.js)

Now in [rendering/renderer-core.md](rendering/renderer-core.md#the-light-rig-renderlightrigjs).

### Shader patches chained (render/shaderPatch.js)

Now in [rendering/renderer-core.md](rendering/renderer-core.md#shader-patches-chained-rendershaderpatchjs).

### One quality table

Now in [rendering/quality-tiers.md](rendering/quality-tiers.md#one-quality-table).

## One material library (PLAN3 EI)

Now in [rendering/materials.md](rendering/materials.md).

## One engine: one particle system, one fire, one media pass (PLAN3 EB)

Now in [rendering/particles-fire-media.md](rendering/particles-fire-media.md).

### The particle system (render/particles.js)

Now in [rendering/particles-fire-media.md](rendering/particles-fire-media.md#the-particle-system-renderparticlesjs).

### One fire look (render/flameLook.js)

Now in [rendering/particles-fire-media.md](rendering/particles-fire-media.md#one-fire-look-renderflamelookjs).

### One media pass (render/media.js)

Now in [rendering/particles-fire-media.md](rendering/particles-fire-media.md#one-media-pass-rendermediajs).

### Costs

Now in [rendering/particles-fire-media.md](rendering/particles-fire-media.md#costs).

## One way of drawing people (PLAN3 ED)

Now in [rendering/people-drawn.md](rendering/people-drawn.md#one-way-of-drawing-people-renderpeoplejs).

## One ladder for a human (PLAN3 ET)

Now in [rendering/people-drawn.md](rendering/people-drawn.md#one-ladder-for-a-human-plan3-et).

## Reflections by distance, and the cars' mirrors (PLAN3 EQ)

Now in [rendering/reflections-and-mirrors.md](rendering/reflections-and-mirrors.md).

### The cars' mirrors (sim/carMirrors.js, render/carMirrors.js)

Now in [rendering/reflections-and-mirrors.md](rendering/reflections-and-mirrors.md#the-cars-mirrors-simcarmirrorsjs-rendercarmirrorsjs).

## Areas side by side: the neighbours by distance, the crossing, the memory (PLAN3 FS)

Now in [rendering/areas-side-by-side.md](rendering/areas-side-by-side.md).

## The renderer: three.js r187 on WebGL2 (PLAN3 FV)

Now in [rendering/lighting-and-frame.md](rendering/lighting-and-frame.md#the-renderer-threejs-r187-on-webgl2).

## Known limits

Now in [rendering/costs-and-limits.md](rendering/costs-and-limits.md#known-limits); each subsystem's own limits are at
the end of its file.

### Step and frame times

Now in [rendering/costs-and-limits.md](rendering/costs-and-limits.md#step-and-frame-times).

### The load time

Now in [rendering/costs-and-limits.md](rendering/costs-and-limits.md#the-load-time).

### Tests

Now in [rendering/costs-and-limits.md](rendering/costs-and-limits.md#tests).
