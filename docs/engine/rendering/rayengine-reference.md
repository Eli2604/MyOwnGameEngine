# RayEngine as a ground-truth reference for the AAA look

Written 2026-12-24 from the project's GitHub page and README
([juggrnaute/rayengine](https://github.com/juggrnaute/rayengine)), version 0.1.12. **RayEngine was not
installed, built or run for this page.** Its features and requirements are the README's own claims, and
the integration below is a plan ([FEAT-331](../../plans/PLAN.md#feat-331)), not work done. Its linked docs
(`docs/reference.html`, `docs/code.md`, `docs/assets.md`, `docs/editor.md`) and its source were not read.

## What it is

RayEngine is a native C++ game engine with an editor, a player and a real-time path tracer: "an open
source path tracing game engine that runs on Windows, Mac, and Linux and on NVIDIA, AMD, Intel, and Apple
GPUs".

| | |
|---|---|
| Licence | Apache-2.0 (keep the licence and its NOTICE with any copy) |
| Platform | Windows (DirectX 12 or Vulkan), Linux (Vulkan), Mac M3+ (Metal); built with CMake |
| GPU | **Hardware ray tracing required**; Shader Model 6.10 driver on Windows; NVIDIA needs a developer preview driver (635.05) |
| Real-time mode | direct light plus one bounce, each frame on its own (no accumulation), its own denoiser (from Intel OIDN's weights), optional DLSS, FSR 3.1 or MetalFX |
| Reference mode | `--mode reference`: brute-force, all bounces of light, "used as ground truth" |
| Content | sky and clouds, volumetric fog, water, glass, skin, hair, cloth, procedural terrain, foliage, particles, post |
| Scenes | `.scene` and `.material` files; meshes imported from FBX or glTF; game code in C++ |
| Headless | `--headless --frames N --output render.png` (or `.pfm`, linear float), `--camera x,y,z,tx,ty,tz` |
| Maturity | 12 commits from 13 to 24 December 2026, one author, "a personal project, so there are no support guarantees"; Linux and Mac "not yet run on many real machines" |

## Can it be part of our engine? No, not as a renderer

Our engine is a browser application on three.js (WebGL2, with WebGPU planned as
[A15](../../plans/history/AAA-plan.md)). RayEngine cannot run in a page:
- It is native C++ on DirectX 12, Vulkan or Metal.
- It needs hardware ray tracing, which neither WebGL nor WebGPU exposes.
- It has no library API. It is an application, with no way to draw into a WebGL or WebGPU canvas or hand
  back a GPU texture.

Taking it as our renderer would mean leaving the browser. That would also mean shipping per-OS builds and
asking players for ray-tracing GPUs and, on NVIDIA, a developer preview driver. That contradicts what the
engine is, so it is **not recommended**.

Its shaders can't be ported either. They are HLSL for hardware ray-tracing pipelines and ray queries. The
non-ray-traced pieces (the sky and clouds model, the water, skin, hair and cloth shading) could be read
for ideas under Apache-2.0, but we have not read them, and its README does not say how they are built.

## Where it does bring value: a reference image for each look-bench shot

The AAA roadmap's hardest steps are judged by eye:
- [A4](../../plans/history/AAA-plan.md) bounce light (GI probes)
- A12 soft and contact shadows
- A13 aerial perspective and the sky
- A6 skin
- A9 foliage

The [look bench](../../plans/PLAN.md#the-round-in-progress) (A0, WP-BENCH) shoots fixed cameras at every
tier, before and after each step, so we see whether a step helped. It cannot tell us how far we still are
from *correct* light.

RayEngine's **reference mode** is a brute-force path tracer with every bounce. Rendered offline from the
same camera, it gives a ground-truth picture of the same scene to aim at:
- **GI:** how much light reaches a room's back wall or the underside of a bridge.
- **Shadows:** how soft a tree's shadow is at 20 m.
- **The sky:** how blue the far hills are.

The value is in calibration (the numbers in our rule files), not in pixels shipped.

What it does *not* give:
- It is no measure of our real-time speed.
- Its real-time mode lights the world differently from ours, so it is no target to copy.
- Its materials won't match ours exactly. A reference is only fair where the materials are the same:
  albedo, roughness and the same CC0 textures. So compare light (luminance, shadow and bounce ratios)
  before comparing colour.

## How to integrate it (FEAT-331)

The same pattern as the other desktop tools ([open-source tools](../open-source-tools.md)): RayEngine
stays outside the repo, optional, on the user's machine. Nothing in the engine or its tests needs it.

1. **Does it run here? (the user, first)** The README requires a hardware-ray-tracing GPU with a
   Shader Model 6.10 driver.
   - The development PC's Radeon 780M (RDNA 3) has ray-tracing hardware. Whether AMD's current driver
     offers SM 6.10, and how long a reference frame takes on an iGPU, is unknown.
   - Build it, or take its packaged zip if a release exists. Run its own sample once with `--headless
     --mode reference --frames 64 --output test.png`, and note the time.
   - If it doesn't run, stop here. The plan item stays parked until a machine with a supported GPU is at hand.
2. **Export a bench shot's scene.** New `scripts/rayRefExport.mjs` opens a bench shot in headless Edge
   (as `scripts/objectThumbs.mjs` and the look bench do). It writes the drawn scene with three's own
   `GLTFExporter` (`three/examples/jsm/exporters`, already in `node_modules`, no new dependency) and its
   textures.
   - What it writes: the voxel meshes as they are drawn, the library objects at their nearest rung, the
     figures in their pose at the shot's frame, and the sun, sky and fog numbers.
   - Our PBR library maps to RayEngine `.material` files in a small table: albedo, roughness and normal
     maps, and the glass and water flags.
   - What can't be exported yet: particles, volumetric media and our water's waves. List these per shot
     instead of approximating them.
3. **Render the reference.** `scripts/rayRef.mjs --shot <id>` calls the user's RayEngine binary,
   named by an environment variable (`RAYENGINE`, never committed):
   - with `--mode reference`, enough frames to converge, the bench shot's camera as `--camera`, and its
     field of view;
   - writing `.pfm` (linear) to `bench/<label>/ref/<shot>.pfm`, beside the bench's own pictures (not in git).
4. **Compare.** The bench's comparison page gets a third column, the reference, and a small report per
   shot. The report compares, in linear light after the same tone map:
   - mean luminance in a few regions the shot file names (sky, sunlit ground, shade, a room's back wall);
   - the shadow-to-sun ratio;
   - a difference image.

   These numbers tell A4, A12 and A13 which way to move their rule-file values. Keep the regions and
   tolerances in the bench's shot file, as with all numbers.
5. **Licence.** Nothing of RayEngine is copied into the repo. If a shader idea is ported later, it goes
   under `src/vendor/` with Apache-2.0's licence and NOTICE (decision D2), named in `assets/CREDITS.md`.

Order: after A0 (the bench gives the cameras and the comparison page) and before A4, A12 and A13, which
would use it. It is small, S to M, once step 1 has shown that it runs.

## Risks

- **Very new.** It is eleven days old with one author, and its file formats may change. Pin the version
  used and write it into each reference run's notes.
- **Drivers.** On NVIDIA it needs a developer preview driver, which is not for an everyday machine. On
  AMD and Intel the SM 6.10 requirement is unverified.
- **Unfair comparisons.** Unmatched materials or missing media make a reference misleading. Compare only
  what was exported faithfully, and list the rest per shot.
- **Time.** A converged reference frame on an iGPU may take minutes. The bench's references are few,
  three outdoor scenes and the Rig close-ups, so run them once per roadmap step, not per change.
