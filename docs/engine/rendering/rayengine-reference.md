# RayEngine as a ground-truth reference for the AAA look

Written 2026-12-24 from the project's GitHub page and README
([juggrnaute/rayengine](https://github.com/juggrnaute/rayengine)), version 0.1.12. **RayEngine was not
installed, built or run for this page.** Its features and requirements are the README's own claims, and
of the integration below ([FEAT-331](../../plans/PLAN.md#feat-331)) step 1 (does it run on our GPU) is the
user's and not done; steps 2–4 (the scripts, WP-RAYREF) are built and tested in node, not yet run against
the binary. Its linked docs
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
Steps 2–4 are built (WP-RAYREF, 2026-12-25); step 1 is the user's and still open.

### 1. Does it run here? (the user, first)

The README requires a hardware-ray-tracing GPU with a Shader Model 6.10 driver. The development PC's
Radeon 780M (RDNA 3) has ray-tracing hardware; whether AMD's current driver offers SM 6.10, and how long a
reference frame takes on an iGPU, is unknown. The steps, in PowerShell:

1. Update the AMD driver (AMD Software: Adrenalin Edition, the latest), then restart.
2. Get RayEngine outside the repo, e.g. in `C:\Tools\rayengine`:
   - its packaged zip from the project's GitHub *Releases* page if there is one (unzip it there); else
   - build it: `git clone https://github.com/juggrnaute/rayengine C:\Tools\rayengine`, then in that folder
     `cmake -B build` and `cmake --build build --config Release` (needs Visual Studio 2022's C++ tools and
     CMake; follow its README where it says otherwise).
3. Note the version: `git -C C:\Tools\rayengine log -1 --format=%h` (or the zip's name). The flags below
   were written for 0.1.12.
4. Find the executable (`Get-ChildItem C:\Tools\rayengine -Recurse -Filter *.exe`) and run its `--help`:
   check that `--headless`, `--mode reference`, `--frames`, `--camera` and `--output` are there, and how it
   takes a scene file, the field of view and the picture's size.
5. Render its own sample scene once, timed:
   `Measure-Command { & <the exe> <its sample scene> --headless --mode reference --frames 64 --output test.png }`.
   Look at test.png and note the seconds.
6. If it fails (no DirectX 12 ray tracing, no SM 6.10, a crash), note the error and stop here: FEAT-331's
   step 1 stays parked until a machine with a supported GPU is at hand.
7. If it runs, point the scripts at it: `$env:RAYENGINE = 'C:\Tools\rayengine\…\rayengine.exe'` (for the
   session; `setx RAYENGINE …` to keep it; never in a committed file). If its `--help` names the scene,
   fov or size differently from src/files/rules/rayRef.json's `rayengine.args`, fix that list there.
8. One shot, end to end: `node scripts/rayRef.mjs --shot pasture --tier high --gpu` (after a bench run,
   so the reference goes beside its picture), then open `/tools/lookBench.html?tier=high&group=outdoor`.

Tell the lead: does it run, the seconds for 64 frames of the sample, the version, and any flag fixed.

### The scripts (steps 2–4)

**Step 2, the export.** `node scripts/rayRefExport.mjs --shot <id> [--tier high] [--run <bench folder>]` opens
the shot in a headless browser as the bench does (`index.html?bench=<shot>&tier=<tier>`, its helpers from
scripts/objectThumbs.mjs), waits for `window.lookBench.ready`, and calls src/render/rayRefScene.js
`exportFromPage`: the drawn scene (the view's, or the Rig's stage for a close-up) copied into a plain one
and written by three's `GLTFExporter` (`three/examples/jsm/exporters`, no new dependency) as
`bench/<run>/ref/<shot>-<tier>.gltf` (the buffers and images embedded), with its notes
`<shot>-<tier>.ref.json` (the camera, the sun, the sky, the counts, what was left out). `--dry` prints the links
and files. It needs no RayEngine.

- **Materials to plain PBR** (`pbrOf`): a standard or physical material's base colour, roughness,
  metalness, emissive (times its intensity), its colour and normal maps where they can be written (an
  image, a canvas, a bitmap, a DataTexture's bytes; not a compressed one), its vertex colours; glass where it
  transmits or is more see-through than `glassOpacity`. A Phong material's roughness from its shininess
  (`sqrt(k / (shininess + k))`), a Lambert one rough; an unlit (basic) one's colour as emissive; a shader
  material's colour uniform (`uColor`, `color`, `diffuse`, …) or the default colour and roughness. Every guess
  is listed (`missing`, what `material`).
- **The figures** in their pose at the shot's frame: a skinned or morphed mesh baked (its posed positions,
  normals made again). An InstancedMesh expanded into nodes sharing one mesh, up to `maxInstances` (the rest
  listed). Objects past `maxDistance` m from the camera left out and listed. The library objects as their
  drawn rung (an LOD's hidden levels are not visible, so not exported).
- **Left out and listed, not approximated** (`skipOf`, by the object's type and the words of its and its
  material's names): particles (points, sprites, lines), media (fog, cloud, smoke, fire, spray, …), water
  (water, sea, wave, foam, pond, …), the sky dome. The word lists are in rayRef.json.
- **The camera** as a glTF camera node at the shot's position, looking at its orbit target, its vertical fov
  and the picture's aspect; **the sun** as a KHR_lights_punctual directional light along the brightest
  directional light's direction, its colour and intensity; **the sky** in the scene's extras (`rayRef`): the
  hemisphere and ambient lights, the fog, the background, the sky dome's sun direction, zenith, horizon and
  glow colours, the renderer's exposure.

**Step 3, the render.** `node scripts/rayRef.mjs --shot <id> [--tier high] [--run <bench folder>]`. Without
`RAYENGINE` it says so and stops (exit 0), whatever else it was given. With it, it exports the shot if its
`.gltf` is not there yet (`--export` again), then runs the binary with rayRef.json's argument template
(`{scene}`, `--headless`, `--mode reference`, `--frames` (256 by default, `--frames N`), `--camera
x,y,z,tx,ty,tz` and `--fov` from the export's notes, `--width` and `--height` the shot's size, `--output
<shot>-<tier>.pfm`, linear). The scene as the first argument, `--fov`, `--width` and `--height` are not
verified (no run): step 1's `--help` says, and the template is fixed in the rules file, not the code.
`--dry` prints the command.

**Step 4, the comparison.** The `.pfm` is tone-mapped (rayRef.json `toneMap`: ACES's fitted curve by default,
times the shot's own renderer exposure) to `<shot>-<tier>.png`, and set beside the run's own picture of the
shot and tier, both read as linear luminance (sRGB decoded, Rec. 709 weights). Per cell of an 8 × 4 grid,
for the whole picture and for any region the rules name for the shot (`stats.regions`):

- the mean luminance, the *shade* (the mean of the darkest fifth) and the *sun* (the brightest fifth), and
  the shadow ratio shade / sun;
- the ratios to the reference: `lum` (our mean over its), `rel` (the same with each picture's own mean
  divided out: where the light falls, whatever the two exposures) and `shadow` (our shadow ratio over its).
  A ratio under 1: ours darker, or our shade darker beside the sun than the reference's (too little bounce
  light, A4; too hard or dark a shadow, A12). A cell is *matched* within `tolerance` (±0.15, ±0.2).

These go in `<shot>-<tier>.stats.json`, a difference picture `<shot>-<tier>-diff.png` (log2 of ours over the
reference, ±2 stops, blue darker, red brighter), and the run's run.json lists the reference under
`references`. `--stats-only` does this step alone from the `.pfm` there (no RAYENGINE needed). The bench's
comparison page ([look bench](look-bench.md#rayengines-reference-the-third-column)) shows it as a third column.
Pictures, scenes and stats all stay in bench/ (not in git).

### Licence

Nothing of RayEngine is copied into the repo. If a shader idea is ported later, it goes under
`src/vendor/` with Apache-2.0's licence and NOTICE (decision D2), named in `assets/CREDITS.md`.

Order: after A0 (the bench gives the cameras and the comparison page) and before A4, A12 and A13, which
would use it.

### Tests

test/rayRef.test.js: a small scene (a standard box, a vertex-coloured Lambert ground, particles, a sea, a
posed two-bone strip, three instances, the sun, a hemisphere light, fog) exported to glTF in node: its PBR
factors, the vertex colours, the particles and the sea left out and listed, the pose baked, the instances
sharing a mesh, the directional light along the sun, the camera node where the shot's is with its fov,
aspect and target, the extras; far objects and the instance cap; the camera matching (cameraOf,
targetFrom from a quaternion, cameraArg, the argument template, the command from an export's notes); the
ratio maths (cells, shade and sun quantiles, the ratios to a reference twice as bright and to one with
brighter shade, regions, the difference picture, resampling); the tone curve, luminance, PNG and PFM round
trips; the scripts' arguments; rayRef without RAYENGINE (in process and as a child process: exit 0, the
message); `--stats-only` end to end in a temporary bench folder (run.json's references, the stats, the
difference picture, the page's rows); `--dry`.

## Risks

- **Very new.** It is eleven days old with one author, and its file formats may change. Pin the version
  used and write it into each reference run's notes.
- **Drivers.** On NVIDIA it needs a developer preview driver, which is not for an everyday machine. On
  AMD and Intel the SM 6.10 requirement is unverified.
- **Unfair comparisons.** Unmatched materials or missing media make a reference misleading. Compare only
  what was exported faithfully, and list the rest per shot.
- **Time.** A converged reference frame on an iGPU may take minutes. The bench's references are few,
  three outdoor scenes and the Rig close-ups, so run them once per roadmap step, not per change.
