# Open-source tools: what they could bring, and how to integrate them

Written 2026-12-15 from the projects' own pages, READMEs, licences and release notes. **None of these
tools was installed, built or benchmarked for this page**: the numbers are the projects' own claims, and
the integration steps are plans, not work done. Check each licence and every model weight card again
before shipping anything.

The engine is a browser application (three.js 0.187.0, plain ES modules; `npm run serve` and Vite both
work). Its dependency rule is [decision D2](../plans/PLAN.md#decisions-taken): small permissive files may be vendored
under `src/vendor/` with their licence beside them, and the project keeps its few npm dependencies
(`three`, `lil-gui`). Tools that are large (a Python/CUDA model, a C++ desktop program, a WASM physics or
splat bundle) fit best in one of two ways:

1. **A local tool server**, as TRELLIS.2 does today (`scripts/trellis.mjs`, `src/objects/generate.js`,
   [local-3d-generation.md](local-3d-generation.md)): the editor posts a job to `127.0.0.1`, the tool runs
   outside the page, the result comes back as an OBJ/GLB/motion file. No browser bundle grows.
2. **A vendored or imported module**, lazily loaded, with its licence and WASM files served locally.
   A bare npm import added to the page also has to be added to the import map in `scripts/serve.mjs`
   (lines 86–93), or the non-bundler server will not find it.

| Tool | Licence | Runs in the browser? | What it could bring here | First step |
|---|---|---|---|---|
| [LATO.2](#lato2) | MIT (code and weights) | No (Python + CUDA) | Clean low-poly topology from a photo or a dense mesh, 200–5,000 vertices | Optional NVIDIA tool server beside TRELLIS.2 (FEAT-4, FEAT-144) |
| [AutoRemesher](#autoremesher) | MIT (since 1.0.0) | No (C++/Qt desktop + CLI) | Automatic quad remesh of sculpts, scans and TRELLIS.2 output | Local CLI helper (FEAT-144) |
| [QuadriFlow](#quadriflow) | BSD-3-Clause (`LICENSE.txt`) | No (C++ CLI/library) | Field-aligned quad remesh with few singularities | Local CLI helper; compare with AutoRemesher (FEAT-144) |
| [Flecs ECS](#flecs-ecs) | MIT | Yes, via Emscripten only | Fast ECS storage and queries for very many simple entities; not needed by the current JS model | Do not migrate now; revisit if a C++/WASM core or multiplayer needs it |
| [Jolt Physics](#jolt-physics) | MIT | Yes (`jolt-physics` WASM, `JoltPhysics.js`) | Stable rigid bodies, joints, stacking, vehicles, characters at scale | Measure ours against it first, as FEAT-157 already says |
| [Lua scripting](#lua-scripting) | MIT (Fengari, Wasmoon, Lua, Luau) | Yes (Fengari in JS, Wasmoon Lua 5.4 WASM) | A small sandboxed scripting language for game rules, as an alternative or addition to FEAT-152's JS API | Build FEAT-152's API first; bind Lua after if wanted |
| [Gaussian Splat Lite](#gaussian-splat-lite) | Apache-2.0 | Yes (three.js, WebGPU/WebGL2) | Photoreal captured backgrounds and static set pieces, streamed with LOD | Lazy-loaded renderer module and a new `splat` prop |
| [Kimodo](#kimodo) | Code Apache-2.0; weights NVIDIA terms | No (separate GPU/CPU tool) | Text- and constraint-driven humanoid/robot motion for clips | Already planned in [local-3d-generation.md](local-3d-generation.md) |
| [AI Motion Studio](#ai-motion-studio-checked-2026-12-25) | MIT toolkit (GitHub: NOASSERTION); its 38 tools each their own | No (shell scripts for coding agents + Python/CUDA tools) | Not a motion tool: an agent workflow for videos. Its catalogue holds three tools worth taking: Manifold (booleans in the browser), whisper.cpp (lip-sync timing), FFmpeg (MP4 export) | Take those three as separate items; do not install the toolkit |
| [RayEngine](rendering/rayengine-reference.md) | Apache-2.0 | No (C++, DX12/Vulkan/Metal, hardware ray tracing) | Path-traced reference pictures of the look bench's shots, to calibrate GI, shadows and sky | Check it runs on the user's GPU, then a local CLI helper (FEAT-331) |
| [Three.js Grassworks](#threejs-grassworks) | Proprietary (paid) | No (WebGPU only) | Dense, terrain-aware GPU grass with wind and LOD | Do not integrate; build our own grass; reference only |
| [wobble-fx](#wobble-fx) | MIT | Yes (Three.js, WebGL2) | Water surface shader: waves, foam, reflections, stylised looks | Vendor snippets into our water renderer (MIT) |
| [Granularity](#granularity) | GPL-3.0 | No (Windows, NVIDIA/AMD) | Granular physics: sand, cloth, soft bodies, destruction | External tool only; never vendor (GPL) |
| [Google GNM](#google-gnm) | Apache-2.0 | No (Python + JAX/PyTorch) | Parametric human head and body model, plus face prediction | Local tool server candidate for head generation |
| [ProcThreeTree](#proc-threetree) | MIT | Yes (Three.js, WebGL2) | Procedural trees, plants and forests with wind, LOD and skinned instances | Vendor the module; add procedural trees to Objects/terrain |
| [Newton](#newton) | Apache-2.0 | No (Python + NVIDIA Warp/CUDA) | GPU physics solvers (rigid, soft, cloth, MPM) | Reference / optional local tool (P3) |
| [FluidNinja LIVE-2](#fluidninja-live-2) | Paid (Fab); free non-commercial community | No (Unreal) | Real-time fluid VFX (water, smoke, fire, sand) | Reference only |
| [ComfyUI](#comfyui) | GPL-3.0 | No (Python + GPU) | Node-based generative AI workflows (image, video, audio, 3D) | External tool / optional local service (P3) |
| [Mote](#mote-checked-2026-12-31) | MIT | Yes, but its own WebGPU app (TypeScript, no three.js) | Planet-scale terrain as splats made on the GPU, no mesh; positions exact over a planet | Reference only; a P3 spike for far terrain (FEAT-504) |

---

## LATO.2

**What it is.** The official code for *LATO.2: Factorized 3D Mesh Generation with Vertex and Topology
Flow* (2026), [LoHhhha/LATO.2](https://github.com/LoHhhha/LATO.2). It splits mesh generation into a
**vertex flow** that places a controllable number of vertices on a shape and a **topology flow** that
predicts how they connect. It works from an image or from an existing dense mesh, and produces a new
mesh (not a triangle decimation) of roughly 200–5,000 vertices. Code: MIT; weights
([0x4c48/LATO.2](https://huggingface.co/0x4c48/LATO.2)): MIT too.

**What it could bring.**
- A better answer for **FEAT-144** (retopology and remeshing) on AI-generated meshes: a TRELLIS.2 mesh
  is dense marching-cubes-like geometry; LATO.2's output follows the form with clean edges and a
  vertex count chosen for the quality tier.
- A second image-to-mesh path for **FEAT-4** (a photo to a 3D model), with a target vertex count instead
  of a fixed density.
- Cleaner base meshes for sculpting and for the engine's LOD levels (`src/objects/lod.js`).

**Limits.** It is Python 3.10 + PyTorch 2.6 + CUDA 12.4, with CUDA extensions to build; the author
quotes about 8 GB of VRAM and about 5 s a mesh on an H800, and the ComfyUI wrapper
([sakalond/ComfyUI-LATO2](https://github.com/sakalond/ComfyUI-LATO2)) cites 8 GB of VRAM for an NVIDIA
card. That does **not** fit the project laptop's AMD 780M iGPU as it stands. The wrapper says it does
not transfer textures, UVs or materials: the result is geometry only, so it must be unwrapped and
textured/baked in our object pipeline afterwards.

**How to integrate (when an NVIDIA machine is available).**
1. A loopback-only local service like TRELLIS.2 (the ComfyUI-LATO2 node or the upstream scripts behind
   `POST /jobs` with an image or OBJ/GLB and a target vertex count; `GET /jobs/:id` returns the mesh).
2. A second backend beside the TRELLIS client in `src/objects/generate.js`, naming the tool in the status
   line and the entry's `design`.
3. The returned mesh goes through the object pipeline (`saveDesign`, `src/objects/uv.js` unwrap,
   `src/objects/materialLayers.js` bake or paint, LODs); a remesh of an existing object bakes the old maps
   onto the new UVs or stays a new object beside the original.
4. Compare with AutoRemesher on the same sculpts and TRELLIS.2 outputs before choosing a default.

---

## AutoRemesher

**What it is.** [huxingyi/autoremesher](https://github.com/huxingyi/autoremesher): a cross-platform
automatic quad remesher (Windows, Linux, macOS) that turns a dense triangle mesh into quad topology.
It was first an alpha in 2020 and returned in July 2026 as 1.0.0, **relicensed from GPLv3 to MIT**;
1.2.0 followed in August 2026. It is built on Geogram, libigl and isotropicremesher. It has a GUI and
a headless CLI:

```
autoremesher --input in.obj --output out.obj --report report.txt \
  --target-quads 5000 --edge-scaling 1.0 --sharp-edge 90.0 \
  --smooth-normal 0.0 --adaptivity 1.0 --anisotropy 1.0
```

**What it could bring.** A working, permissively licensed automatic retopology step for **FEAT-144**
and the remesh part of **FEAT-143** (modifier stack), without writing a quad remesher ourselves. It
fits scanning, imported meshes, sculpts and LATO.2/TRELLIS.2 comparisons.

**Limits.** Desktop C++ with Qt; no official browser build. Target quad count is a request, not a
guarantee (the UI still shows non-quads). It outputs quads, while this engine's mesh format
(`src/objects/design.js`) is triangles, so each quad becomes two triangles on import. A new topology
loses the old UV layout, material layers, rig and skin weights; those must be re-made or baked.

**How to integrate.**
1. A loopback-only helper, e.g. `scripts/remesh.mjs` in the pattern of `scripts/trellis.mjs`: it takes the
   object's exported GLB/OBJ (`src/objects/glb.js`), runs the CLI with the target quad count and
   sharp-edge angle, and returns the OBJ.
2. A **Retopologize / Remesh…** action in the Objects panel (`src/objects/panel.js`): the result becomes a
   new object (or replaces the mesh after confirmation), one undo step, the original kept.
3. Quads to triangles before `saveDesign`; unwrap with `src/objects/uv.js`; optionally bake the old
   materials with `src/objects/materialLayers.js`.
4. An assistant object tool while the helper runs (like `importTexture` / `unwrapUV`). The binary comes
   from its releases and is not committed.

---

## QuadriFlow

**What it is.** [hjwdzh/QuadriFlow](https://github.com/hjwdzh/QuadriFlow): the code for *QuadriFlow:
A Scalable and Robust Method for Quadrangulation* (Huang, Zhou, Nießner, Shewchuk, Guibas; SGP 2018
best paper). It is a field-aligned method based on Instant Field-Aligned Meshes, with fewer
singularities, written in C++ with Eigen and Boost. The repository's `LICENSE.txt` is **BSD-3-Clause**
(GitHub's metadata says MIT; keep `LICENSE.txt` with any copy). Blender ships the same library for
its QuadriFlow remesh, but Blender is GPL; the library itself is permissive. Upstream has had no
commit since 2019.

CLI use: `quadriflow -i in.obj -o out.obj -f <target_faces>`, with `-sharp`, `-boundary`,
`-adaptive` and `-seed`.

**What it could bring.** A second quad remesher for **FEAT-144**, strong when sharp features and open
boundaries must be kept, with a deterministic seed. Its output is quads only. It is the direct peer
of AutoRemesher: both build quads; QuadriFlow is older and has a field-alignment pedigree, while
AutoRemesher is actively maintained in 2026 with a ready CLI and MIT licence.

**How to integrate.** The same local helper as AutoRemesher: a loopback endpoint, a temp OBJ, the CLI,
an OBJ back into the Objects module. Put both behind one editor action and let the user pick the
engine (or pick a default after measuring quality and time on our meshes). Building needs Eigen and
Boost; a browser/WASM build was not attempted and is not a small task, so the helper-server route is
the realistic first step. Since output topology changes, re-unwrap and re-bake as for AutoRemesher.

---

## Flecs ECS

**What it is.** [SanderMertens/flecs](https://github.com/SanderMertens/flecs) (MIT): a C99/C++17
Entity Component System with archetype/SoA storage, queries, relationships, hierarchies, prefabs and
scalable iteration over millions of entities. It runs in the browser when compiled with Emscripten,
and has a Remote API (REST/JSON) and a web Explorer for inspecting a running app. It has no official
JavaScript/TypeScript API: a JS app must compile its own WASM bridge, with entity ids and component
data crossing the JS/WASM boundary.

**What it could bring.** A proven, cache-friendly home for very many simple entities (gameplay
objects, projectiles, debris, crowd agents) with prefabs and relationships. Its ideas (queries over
components, prefab hierarchies) are useful even in plain JavaScript.

**Fit and recommendation.** Not now. The engine already has its own architecture in JavaScript:
voxels and physics in `src/sim/` and `src/physics/`, agents/groups/stories in `src/ai/` and
`src/story/`, and the assistant's tools over those. There is no measured entity-count bottleneck that
an ECS would fix, and moving the world model to Flecs would touch simulation, rendering, editor and
tests at once, and add a WASM boundary copy every frame. Two cases make it worth revisiting:
- a C++/WASM simulation core (for example after Jolt is vendored) wants one native world; or
- **FEAT-154** (multiplayer) needs a replication-friendly component model, where Flecs's component
  data and relationships could be a good fit for gameplay objects only.

If that happens, vendor `flecs.c`/`flecs.h` with their MIT licence, wrap a small C API for the
subsystem that needs it, and keep the existing JS world as the single source of truth for transforms
and voxels.

---

## Jolt Physics

**What it is.** [jrouwe/JoltPhysics](https://github.com/jrouwe/JoltPhysics) (MIT): a multi-core C++
rigid-body physics library used by *Horizon Forbidden West*, *Death Stranding 2* and Godot 4.4's 3D
physics. It covers rigid bodies, constraints/joints, vehicles, characters, soft bodies and
multithreading. The official JavaScript port is
[jrouwe/JoltPhysics.js](https://github.com/jrouwe/JoltPhysics.js), published on npm as
`jolt-physics` (MIT; 1.1.2 current), with `wasm`, `wasm-compat` (WASM embedded), `asm` and
multithreaded builds. three.js also has a `three/addons/physics/JoltPhysics.js` addon, but it loads
Jolt from a CDN by default, which is wrong for an offline-capable app; import the npm/vendored build
directly instead.

**What it could bring.** Better stability and speed for hard rigid-body cases already named in
[positioning.md](../positioning.md) and **FEAT-157**: big stacks of debris, complex jointed props,
more vehicles, ragdolls and character capsules. It should not replace the voxel world, fire, heat,
fluids or cloth: those are the engine's own simulation.

**How to integrate (after measuring, as FEAT-157 requires).**
1. A benchmark scene first (bodies a frame, stacking, joints, a vehicle lap): our core (`src/physics/`,
   `src/sim/contact.js`) against Jolt on the same input. Continue only if ours clearly falls short.
2. Load Jolt lazily: `jolt-physics/wasm-compat` from npm (plus the serve import map) or the WASM bundle
   vendored with its licence under `src/vendor/`.
3. A thin adapter in `src/physics/` behind the rigid-body interface: Jolt shapes from our boxes, hulls
   and compounds, stepped at the fixed rate, transforms copied back each tick. Bodies that touch voxels
   stay ours unless a voxel collider (chunk boxes rebuilt as voxels break) is built and measured.
4. One use case at a time (debris stacks, jointed objects, vehicles/ragdolls), a test each, the old core
   behind a switch. The three.js addon and the demos are references only; no CDN import.

---

## Lua scripting

**What it is.** Lua is a small, embeddable scripting language (MIT). In a browser it runs through one
of these:

| Option | Package | Licence | Notes |
|---|---|---|---|
| **Fengari** | `fengari`, `fengari-web` | MIT | Lua VM written in JavaScript (ES6); `fengari-interop` lets Lua use JavaScript objects and DOM; can count instructions with a debug hook; slower than native Lua |
| **Wasmoon** | `wasmoon` | MIT | Real Lua 5.4 compiled to WebAssembly with JS bindings; npm latest 1.16.0 was published about three years ago, so check maintenance before relying on it |
| **Luau** | C++ source, build your own WASM | MIT | Roblox's Lua-based language with a fast VM and gradual types; needs a WASM build, not a drop-in npm import |
| **Native Lua / LuaJIT** | — | MIT | Desktop only; not usable in the browser page |

**What it could bring.** An alternative or addition to **FEAT-152** (game logic you write yourself,
which plans a sandboxed JavaScript API and visual scripting). Lua scripts are small text files, easy to
hot-reload and to save in scenes and library files, and familiar to many game makers; the assistant
can write and fix them like any library file. A typical script is a few event handlers and actions:

```lua
on("doorOpened", function(e)
  world.spawn("guard", { x = 12, z = 4 })
  say("The guard wakes up.")
end)
```

**How to integrate.**
1. Design FEAT-152's scripting API first, independent of the language: world, agents, groups, objects,
   stories, events, timers, spawning and the editor's actions.
2. Host in `src/script/`: one VM per world, the API as globals, scripts loaded as text from the scene and
   from object/group entries, errors to the status line, scripts saved with scene and library exports.
3. VM: **Fengari** first (JS interop, instruction budget, Node tests); **Wasmoon** for Lua 5.4 speed if its
   maintenance is acceptable; **Luau** only for typed scripts. Sandbox: no DOM, network or files beyond the
   API; stop long-running scripts (instruction hook or worker).
4. An assistant tool and editor panel to write, run, hot-reload and debug; the same scripts tested in Node.
5. Skip Lua if FEAT-152's JavaScript API meets the need: two languages are two surfaces to maintain.

---

## Gaussian Splat Lite

**What it is.** [WilliamLiu-1997/Gaussian-Splat-Lite](https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite)
(Apache-2.0, npm `gaussian-splat-lite`): a three.js renderer for 3D Gaussian Splatting (captured
scenes stored as many soft points, not triangles). It supports WebGPU and WebGL2, works with
`WebGLRenderer` as well as `WebGPURenderer`, and needs three.js 0.187.0 or later — the version this
project already uses. It loads PLY, SPZ, SOG, RAD and (streamed) LCC2, has streaming levels of detail
for RAD/SOG/LCC2, depth rendering so splats can mix with normal geometry, a `SplatMesh` object that
sits in a three.js scene, a `GaussianSplatRenderer` that sorts visible splats, and a Node converter
CLI. Latest release at the time of writing: 1.7.0 (November 2026).

**What it could bring.** Photoreal static backgrounds and set pieces that are hard to model: a real
forest clearing, a room interior, a statue, a ruin, a street corner, behind a scene's playable area.
It complements the scanned/Poly Haven assets and TRELLIS.2 models; it does not replace voxel objects.

**Limits.** Splats are view-dependent captures: they have no PBR material, no collision or voxel shape
(a scene object still needs its invisible voxels/collider if it must burn or block movement), no wind,
destruction or soot, and they cost memory and sorting time. Use them as background or as static
scenery, on the quality tiers that can afford them. Check each capture's own licence (prefer CC0 or
the user's own captures, per D3).

**How to integrate.**
1. Add the library as a lazily loaded module: if adding the npm package is accepted, install
   `gaussian-splat-lite` and add its entry (and any WASM/worker assets) to `scripts/serve.mjs`'s
   import map; under D2's vendor rule, vendor its built module and licence under `src/vendor/` with
   its WASM files served from `public/`. Loading must stay on demand so scenes without splats load
   nothing extra.
2. Add `src/render/splatProps.js` (or extend `src/render/props.js`) with a new prop/model type,
   `splat`: parameters for the file URL (or library object id), scale, rotation, position and LOD
   setting. It creates a `SplatMesh`, adds a `GaussianSplatRenderer` to the scene or world group, and
   disposes both when the world is rebuilt.
3. Hook it into `render/view.js`'s render path and camera update (sorting and streaming follow the
   camera); check the draw order with the post stack (opaque voxels, splats, transparent effects,
   media, bloom, fog). Depth rendering lets splats sit behind geometry; fog may need tuning for them.
4. Convert captures with its Node CLI to RAD or SOG with LODs, store them under `public/assets/splats/`
   with their licence. Objects that must collide carry their own hidden box/voxel shape.
5. Test on `THREE.WebGLRenderer` (what the engine uses) first.

---

## Kimodo

**What it is.** [NVIDIA Kimodo](https://github.com/nv-tlabs/kimodo) (code Apache-2.0): a kinematic
motion diffusion model trained on 700 hours of optical motion capture that generates humanoid and
robot motion from a text prompt and optional constraints (full-body keyframes, end-effector
positions/rotations, 2D paths and waypoints). It outputs joint rotations, root translations and
contact data on a supported skeleton (SMPL-X 22 joints, G1 34 joints, SOMA 30/77 joints), not a
textured character mesh. The [kimodo.cpp](https://github.com/localai-org/kimodo.cpp) port
(Apache-2.0) runs on CPU or Vulkan and includes a local demo server and animated skeleton GLB export.
Weights follow their own NVIDIA licences (SOMA/G1: NVIDIA Open Model; SMPL-X: NVIDIA R&D terms, not
for commercial production).

**What it could bring.** A large source of new clips for the Rig and for agents and groups: a prompt
like "walk tired, then stop and look around" or constraints along a path become a motion that can be
retargeted to the engine's skeletons, without keyframing it by hand. It is a generator for the
animation library, run offline; the model never ships with the game.

**How to integrate.** See
[local-3d-generation.md](local-3d-generation.md#kimodo-motion-generation-not-a-trellis2-replacement):
a separate local tool server (upstream Python needs ~17 GB VRAM; kimodo.cpp runs without NVIDIA, demo on
port 8094, loopback only) and an editor adapter that turns root translation and joint rotations into our
clip format, retargets the skeleton and goes through the library/clip interface. Pick a checkpoint whose
licence matches the use.

## Grass, water, granular physics and parametric humans (checked 2026-12-27)

### Three.js Grassworks

**What it is.** [grassworks.techredux.co](https://grassworks.techredux.co/) (proprietary, paid): a
dense, terrain-aware grass system for three.js and WebGPU, built on TSL (Three.js Shading Language). It
needs `WebGPURenderer`; `WebGLRenderer` is not supported. It gives blade and billboard grass, terrain
capture, tile management, LOD, wind, and a terrain painter. Version 1.3.0 targets three.js 0.185.0.

**What it could bring.** A ready-made, high-density grass field with wind and LOD, if we ever move to
WebGPU.

**Fit and recommendation.** Do not integrate. Two reasons:
- **Renderer mismatch.** The engine renders with `THREE.WebGLRenderer` today (see the AAA plan, A15
  WebGPU/TSL is still open). Grassworks needs `WebGPURenderer`, so it cannot run in our page as it is.
- **Licence.** It is a paid product, not open source; shipping it would break the "free and open" stance
  and decision D2 (small permissive files only).

**What to do instead (add the feature ourselves).** Our ground and vegetation already draws grass
(`engine/world/terrain-and-vegetation.md`, `docs/engine/rendering/`): instanced blades, wind, and the
quality tiers. Keep that path and improve it:
- Add a wind-driven deformation channel to our grass shader (bend by wind gusts, trampling).
- Add LOD levels to grass (blade count and distance), tied to the quality tier.
- Add terrain-aware placement (grass maps / density maps) so grass avoids paths, water and buildings.
- Revisit Grassworks only after the WebGPU migration (A15) is done and measured; treat it as a reference
  for the wind and tile model, not as a dependency.

### wobble-fx

**What it is.** [dxu/wobble-fx](https://github.com/dxu/wobble-fx) (MIT): a set of interactive Three.js
labs that take a game effect apart, layer by layer. The first lab, **realistic water**, builds a forest
pond from a flat blue surface up through transparency, reflections, waves, foam and spray; a second lab,
**stylized water**, runs nine looks (realistic, cel-shaded, ukiyo-e, pixelated, bioluminescent,
synthwave, lava, ice, swamp) from one water shader and one wave simulation. Plain JavaScript and GLSL,
no build step; works on `WebGLRenderer`.

**What it could bring.** Better water surface look for our water (reflections, foam, spray, stylised
variants), plus a clear, readable shader we can study and adapt. It is MIT, so snippets can be vendored
under `src/vendor/` with the licence beside them (decision D2).

**Fit and recommendation.** Integrate as shader snippets, not as a library. Our water is a voxel
simulation (rivers, floods, the sea, waves: `engine/weather-sky-water.md`); wobble-fx is a surface
shader. The two are different jobs, and the shader should read our simulation's height and flow, not
replace it.
- **Take (MIT, vendored snippets):** the wave math shared by GPU and CPU (so a ball and spray read the
  water height without waiting on the GPU), the reflection/refraction setup, foam from breaking waves,
  and the stylised-look switches (a look is just a list of settings).
- **Leave:** the demo scenery, the 111 MiB of scanned assets and textures, and the tour/breakdown UI.
- **First step:** a small pass in our water renderer that adds foam and reflection using wobble-fx's
  approach, driven by our water height grid. Priority P3 (polish; our water already works).

### Granularity

**What it is.** [msa206/Granularity](https://github.com/msa206/Granularity) (GPL-3.0-only, with a
limited linking permission for the Windows app and worker): a free, open-source particle simulator for
Windows that runs on NVIDIA or AMD GPUs. It simulates sand, cloth, soft bodies and destruction with
real-time interaction, has a timeline, exports to Blender, and ships a Blender add-on (Blender 4.5 LTS /
5.2, Windows). It is a desktop app, not a browser library.

**What it could bring.** High-quality granular physics (sand piles, cloth catch, wall shatter, mud,
jelly) as baked animations or meshes, for scenes that need that look.

**Fit and recommendation.** External tool only, never vendored. Reasons:
- **Licence.** GPL-3.0 keeps it out of our repository (positioning.md already says GPL tools stay
  outside). Its linking permission covers its own app and worker, not our code.
- **Platform.** Windows desktop with a current GPU driver; not a browser module and no WASM build.
- **Overlap.** We already simulate sand, cloth, tearing and destruction in the voxel world
  (`engine/physics-and-sound.md`, `src/sim/cloth.js`, `src/sim/clothCut.js`). Granularity is a better
  *offline* granular solver, not a runtime one.

**How to use it (file in, like Gaea).**
1. Simulate in Granularity, export to Blender (its built-in export) or to GLB/STL.
2. Import the result into 📦 Objects as a baked animation or mesh, placed with `placeObject`.
3. For a live granular effect in the world, keep using our own sim; use Granularity only for offline
   shots and renders.
- Priority P3. No code change; documentation only.

### Google GNM

**What it is.** [google/GNM](https://github.com/google/GNM) (Apache-2.0): an open ecosystem of
parametric human models and a perception stack, starting with **GNM Head** — a statistical 3D model
of the human head (17,821 vertices, 253 identity components, 383 expression components, plus eyeballs,
teeth, gums and tongue), with **GNM Body** (preview: full body, head and hands) and **GNM Head
Prediction** (monocular image/video to head parameters, with landmark regression and a fitter). Python
3.12+, JAX/PyTorch/TensorFlow/NumPy backends; weights on Hugging Face. Apache-2.0, free for commercial
use.

**What it could bring.** A ready-made, high-fidelity parametric head (identity + expression + pose) with
OpenXR blendshapes, and a photo/video to head pipeline. That could feed our people pipeline (faces,
lip sync, FEAT-213 head playback) with a realistic base head and expression basis, instead of sculpting
from scratch.

**Fit and recommendation.** Candidate, not yet. It is a Python/JAX stack that needs a GPU and runs
outside the browser, so it fits our **local tool server** pattern (like TRELLIS.2 and Kimodo), not a
vendored module. Our people pipeline is already deep (body design, face sculpt, groom, garments, rig,
lip sync: `engine/people/README.md`, `engine/people/hair-and-faces.md`), so GNM is an *input source*,
not a replacement.
- **How it would integrate (if we take it):**
  1. A loopback-only local service (upstream Python, or a smaller port) that takes an image or a set
     of identity/expression parameters and returns a GLB head (mesh + blendshapes).
  2. An adapter in `src/objects/generate.js` / the Objects panel that imports the returned head as a
     library object, with its blendshapes mapped to our morph targets (`src/objects/headFace.js`).
  3. Use GNM's expression basis as a reference for our face rig and lip-sync visemes (FEAT-213), not as
     a runtime dependency.
- **Limits:** GNM Head is head only (body is a preview); weights and the perception stack are large;
  running the fitter needs a GPU. The engine must still work with no GNM installed (fallback to our
  sculpted heads).
- Priority P2 for a head-generation backend (after TRELLIS.2 is stable); P3 for replacing our face
  basis. Open question: whether GNM's head topology matches our rig/attachment points; check before
  committing.

**In one line:** Grassworks is a reference for later (WebGPU). wobble-fx's water shader is worth
vendoring in snippets. Granularity stays outside as a GPL desktop tool. GNM is a candidate head source
through a local service.

## Tools seen in recent posts (checked 2026-12-18)

Named in social posts, grouped by what they do. None was installed or tested here.

### CAD and parametric modelling tools

Authoring tools that run on a workstation, not browser libraries. They make source assets that the engine
imports as GLB/STL; they do not replace its voxel world, physics or rendering. GPL tools stay outside the
project and are never vendored.

| Tool | Licence | What it does | Fit for this engine |
|---|---|---|---|
| [Pascal Editor](https://github.com/pascalorg/editor) | MIT | Browser 3D building editor (walls, slabs, roofs, levels, rooms, furniture); exports GLB (glass, structure as glTF extras), USDZ, STL, OBJ, IFC; imports IFC | Make or edit a building outside the editor, export GLB, import as an object |
| [FreeCAD](https://www.freecad.org/) | LGPL-2.1+ | Parametric 3D CAD | Hard-surface props outside the editor, export GLB/STL |
| [OpenSCAD](https://openscad.org/) | GPL-2.0 | Code-based solid modelling | External authoring, then import GLB/STL |
| [CadQuery](https://github.com/CadQuery/cadquery) | Apache-2.0 | Python CAD on OpenCASCADE | Good for helper scripts that make parametric parts (STEP/GLTF) |
| [build123d](https://github.com/gumyr/build123d) | Apache-2.0 | Modern Python CAD library | Same as CadQuery |
| [SolveSpace](https://solvespace.com/) | GPL-3.0 | Small parametric CAD | External authoring only |
| [CAD Sketcher](https://github.com/francipvb/CAD_Sketcher) | GPL (Blender add-on) | Constraint sketching in Blender | External authoring only |
| [Bonsai](https://github.com/IfcOpenShell/IfcOpenShell) | GPL (Blender BIM) | Architectural BIM in Blender | External authoring only; IFC output |
| [Dune 3D](https://github.com/dune3d/dune3d) | GPL-3.0 | Parametric 3D CAD | External authoring only |
| [LibreCAD](https://librecad.org/) | GPL-2.0 | 2D drafting | Draw plans, then turn them into 3D with a floor-plan tool |

### AI image-to-3D tools

| Tool | Licence | What it does | Fit for this engine |
|---|---|---|---|
| [img2threejs](https://github.com/img2threejs/img2threejs) | Apache-2.0 | One photo to editable Three.js code, or a textured GLB | The code path suits simple hard-surface objects you want to edit later; the GLB path is like TRELLIS.2 |
| [Modly](https://github.com/lightningpixel/modly) | MIT | Desktop GUI that runs local image-to-3D models (TRELLIS.2, Hunyuan3D, TripoSG) | Adds no new model (wraps what trellis.cpp already runs); make GLBs, then import |
| [Code Any Shape](https://github.com/dyfcalid/code-any-shape) | Apache-2.0 code and weights; GPL-2.0-or-later for one add-on folder | One photo to an editable GeoFunc program, run in Blender 5.0.1 | Gives code, not a mesh; Linux, NVIDIA 16 GB; trained on untextured gray renders from a fixed angle, not tested on real photos |
| [Tencent Hunyuan 3D](https://github.com/Tencent-Hunyuan/Hunyuan3D-2) | Tencent licence | One photo to a 3D model with shape and texture | Possible second backend (needs ~16 GB VRAM); must match the editor's server contract (`/health`, `/jobs` or `/generate`, GLB output); check the licence |

### AI motion tools

| Tool | Licence | What it does | Fit for this engine |
|---|---|---|---|
| [HY-Motion 1.0](https://github.com/Tencent-Hunyuan/HY-Motion-1.0) | Tencent community licence with regional limits | Text to human motion on an SMPL-H skeleton | Research only: 24–26 GB VRAM; not for the EU, UK or South Korea; over 1 million monthly users needs a separate licence |
| [UniRig](https://github.com/VAST-AI-Research/UniRig) | Check its own terms | Adds a skeleton and skin weights to a mesh | NVIDIA-only; not integrated |

Kimodo stays the preferred motion tool: it has a C++ port and a clearer licence path.

### Programmatic and reconstruction tools

| Tool | Licence | What it does | Fit for this engine |
|---|---|---|---|
| [sand3d](https://github.com/Sandflow-ai/sand3d) | Apache-2.0 | LLM-friendly Python 3D modelling over Blender bpy | Helper scripts for articulated props; exports GLB with joints in node extras, which fits our object rigging; needs Blender |
| [Meta MapAnything](https://github.com/facebookresearch/map-anything) | Apache-2.0 code and weights (commercial variant) | Feed-forward metric 3D reconstruction (point clouds, camera poses) from photos or video | Could feed `modelFromPointCloud`; needs a GPU and the same meshing step as a scan |
| [Blender MCP](https://github.com/ahujasid/blender-mcp) | Check its own terms | Lets an agent drive Blender | Asset creation only, not the running game |
| [Poly Haven](https://polyhaven.com/) | CC0 | Textures, materials and HDRIs | Asset source, not a tool |

### Comparison with the current solution

- The engine already makes textured meshes from a photo with TRELLIS.2 through trellis.cpp. The new image
  tools do not replace that path; they add editable code (img2threejs, Code Any Shape) and a desktop GUI
  around the same models (Modly).
- The engine already has a text-to-motion candidate (Kimodo). HY-Motion is a second candidate with heavier
  limits.
- The engine already imports point clouds. MapAnything could become a better photo-to-cloud step, but it
  still needs meshing.
- CAD tools are outside the engine. They make source assets that the engine imports as GLB or STL.

## Tools named in three more posts (checked 2026-12-18)

### Ten repos for "one photo to a rigged, animated 3D model"

TRELLIS.2 (in use), Hunyuan3D 2.1, UniRig, HY-Motion 1.0 and Modly are covered above. The others:

| Tool | Licence | What it does | Fit for this engine |
|---|---|---|---|
| [SAM 3D Objects](https://github.com/facebookresearch/sam-3d-objects) | SAM License (Meta), with trade-control limits | Single image to a posed 3D mesh or Gaussian splat, robust to occlusion; a point cloud can improve it | Alternative image-to-3D backend; compare with TRELLIS.2 (and SAM 3D Body for humans) |
| [Pixal3D](https://github.com/TencentARC/Pixal3D) | MIT code; the DINOv3 weights it loads follow Meta terms | Image to pixel-aligned 3D with PBR textures, on the TRELLIS.2 backbone | Backend with better texture alignment; GPU |
| [PartPacker](https://github.com/NVlabs/PartPacker) | NVIDIA Source Code License (non-commercial) | Image to an object split into separate parts | Props that need parts for editing or animation; non-commercial only |
| [Puppeteer](https://github.com/Seed3D/Puppeteer) | Apache-2.0 | Automatic rigging and video-guided animation of any mesh; FBX export | Candidate rigging step after TRELLIS.2 or PartPacker; compare with UniRig; GPU |
| [HunyuanWorld 1.0](https://github.com/Tencent-Hunyuan/HunyuanWorld-1.0) | Tencent community licence (EU/UK/South Korea excluded) | Text or image to an explorable 3D world, mesh export with objects kept separate | World generation reference; compare with the voxel world |

### Pocket City / Pocket Nature (map skill)

[april-zhu.com/pocketcity](https://april-zhu.com/pocketcity). PolyForm Noncommercial 1.0.0 (some copies
claim MIT; the package licence file says PolyForm, so check it); map data OpenStreetMap (ODbL). A skill for
Claude, Codex and Cursor that reads a real OpenStreetMap area and draws a small hand-drawn isometric city on
one HTML page, with moving people, cars and boats and switches for seasons and occasions; Pocket Nature does
landscapes from elevation data. Needs Python 3.9+, Node 18+, Chrome and internet. **Fit:** not a 3D asset
tool; a map-visualisation reference for small place-based scenes. Compare
[floorplan-and-map-tools.md](floorplan-and-map-tools.md).

### Five Godot repos for game worlds

All MIT and Godot-specific (they do not run in the browser): references, or external generators that export
GLTF/GLB.

| Tool | What it does | Fit for this engine |
|---|---|---|
| [GodotGrass](https://github.com/2Retr0/GodotGrass) | Per-blade instanced grass after Ghost of Tsushima | Reference for grass and wind in our WebGL renderer |
| [Cosmo Tree Gen](https://github.com/FrogCosmonaut/cosmo_tree_gen) | Procedural trees for Godot 4; GLB export with LODs and collisions | External tree generator; fits the object import path |
| [Godot Road Generator](https://github.com/TheDuckCow/godot-road-generator) | Procedural roads with lane-following traffic; GLTF export | Reference for roads and traffic |
| [Cyclops Level Builder](https://github.com/blackears/cyclopsLevelBuilder) | Level blockout in the Godot viewport; GLTF export | Blockout tool |
| [Godot Voxel Destruction](https://github.com/Terabase-Studios/Godot-Voxel-Destruction) | Voxel destruction with debris from MagicaVoxel `.vox` | Reference only; the engine does not read `.vox` yet |

## Tools named in four more posts (checked 2026-12-18)

### Estella (AI-driven game engine)

[esengine/estella](https://github.com/esengine/estella). Apache-2.0 runtime, SDK, asset pipeline and CLI; the
visual editor is closed source. A 2D/3D engine with a TypeScript SDK over a C++ core (WASM or native); its
editor is an MCP server with 167 tools, so an AI agent edits scenes as a person does; exports to web, desktop,
mini-game platforms, playable ads and mobile. **Fit:** a reference for AI-driven editing and MCP tool design
(it matches our assistant tool pattern); a full engine, not something to adopt.

### LATO.2 (again)

See [LATO.2](#lato2).

### Modly (again)

See Modly under [AI image-to-3D tools](#ai-image-to-3d-tools).

### Seven repos that replace 3D designers

Three (TRELLIS.2, Hunyuan3D, Blender MCP) are covered above or in
[floorplan-and-map-tools.md](floorplan-and-map-tools.md). The other four:

| Tool | Licence | What it does | Fit for this engine |
|---|---|---|---|
| [BlendRelay MCP](https://github.com/shefq/blendrelay-mcp) | MIT server; GPL-3.0-or-later Blender add-on | Blender AI add-on and MCP server for prompt-based modelling and scene editing | Alternative to Blender MCP; the GPL add-on stays outside the repo |
| [TripoSR](https://github.com/VAST-AI-Research/TripoSR) | MIT (code and weights) | Feed-forward 3D from one image in under a second (2024) | Fast fallback when TRELLIS.2 is too slow |
| [ShaderAgent](https://github.com/VAST-AI-Research/ShaderAgent) | MIT code; CC BY-NC-SA 3.0 for its two preview scenes | Reference photo to an editable Blender procedural material | Could feed our material layers; needs Blender and a GPU; use your own preview scene for commercial work |
| [Nerfstudio](https://github.com/nerfstudio-project/nerfstudio) | Apache-2.0 | Train and view NeRFs and Gaussian splats from photos or video | Could feed the Gaussian Splat Lite path; NVIDIA GPU and training time; gives splats or point clouds, not game meshes |

## Blender AI addons (external authoring tools, checked 2026-12-18)

Paid Blender add-ons sold on Superhive (formerly Blender Market). They run inside Blender on a workstation,
are not part of the engine's runtime, and are **GPL** unless noted: keep them outside the repository. They
make source assets (meshes, UVs, textures, depth reliefs, animation) to import as GLB/OBJ and textures.

| Add-on | Licence | What it does | Fit for this engine |
|---|---|---|---|
| [Nitro Retopo](https://superhivemarket.com/products/nitro-retopo) | GPL | Draw boundaries on a dense mesh, split into patches, repair holes, rebuild topology; automatic UVs | Clean up AI or scanned meshes before import |
| [AI Material Factory](https://superhivemarket.com/products/ai-material-factory) | GPL | Stable Diffusion textures and PBR maps up to 8K, local or cloud | Make texture sets, then import them |
| [Auto Unwrap](https://superhivemarket.com/products/auto-unwrap) | GPL | One-click UV unwrap for organic, hard-surface and garment meshes | Prepare UVs for imported meshes |
| [AutoDepth AI](https://superhivemarket.com/products/autodepth-ai) | GPL | Depth maps from an image (local in 2.0), optional online text-to-image | Depth reliefs or terrain, exported as meshes |
| [TrueDepth](https://superhivemarket.com/products/truedepth) | GPL | Depth Anything V2 depth, flat relief, perspective scene, 360 HDRI dome | 2.5D scenes and reliefs from one photo |
| [Video Depth AI](https://superhivemarket.com/products/video-depth-ai) | GPL | Depth maps from video, animated displacement | Animated 2.5D scenes |
| [Blender AI Library Pro](https://superhivemarket.com/products/blenderailibrary) | GPL (Royalty Free on older page) | Text/image to 3D, PBR materials and HDRIs via online services | Asset generator; needs internet |
| [Auto Painter AI](https://superhivemarket.com/products/auto-painter-ai) | GPL | Stable Diffusion plus ControlNet textures baked to UVs | Textures outside the editor |
| [Smart Remesh](https://superhivemarket.com/products/smart-remesh) | GPL | Rebuild a heavy mesh as clean quads or n-gons, keeping UVs and materials | Reduce AI or scanned meshes before import |
| [Image to 3D](https://superhivemarket.com/products/imageto3d) | GPL add-on; engines have their own licences | Photo or text to a textured model with TRELLIS, Pixal3D, Hunyuan or SUPRA | Alternative to our TRELLIS.2 path; local, NVIDIA |
| [Smart Segmentation](https://superhivemarket.com/products/smart-segmention-) | GPL on Superhive; author site says personal and indie use | Split a fused mesh into natural parts, refine by hand | Prepare AI meshes before rigging or texturing |
| [MotionGen](https://superhivemarket.com/products/motiongen) | MIT add-on code; paid proprietary motion engine | Video to rigged animation, local after activation | Motion clips outside the engine |

Details beyond the table:

### Nitro Retopo

By Adrien Rouquie (Adriflex). Input a dense sculpt, scan or AI mesh; output a separate retopology mesh with
UVs, or the high-poly split into parts. Semi-manual (needs an artist). Blender 5.2+; handles millions of
triangles, but the working mesh is decimated first.

### AI Material Factory

By Blender Procedural. Text prompt to PBR maps (albedo, normal, roughness, …) up to 8K with AI upscaling.
Cloud use needs internet; local mode needs an Automatic1111 WebUI server.

### Auto Unwrap

By Milad Kambari (3DRedbox Studio). Seams, UDIM packing and stacked repeats. Blender 4.2+; Windows, macOS,
Linux.

### AutoDepth AI

By Blender Procedural. Image (or prompt) to depth/height maps and displaced models or terrain. 2.0 runs fully
local and offline with Depth Anything V2 on DirectML (NVIDIA, AMD, Intel) with CPU fallback; only the
text-to-image part is online.

### TrueDepth

By Lewis Martin. Image, video or HDRI in; depth maps, relief meshes, perspective scenes and 360 HDRI domes
out. Local on CPU or GPU, best on NVIDIA.

### Video Depth AI

By Blender Procedural. Frame-by-frame depth and animated displacement meshes. The cloud option was broken
when checked; local needs NVIDIA. Blender 4.2 to 4.5 only.

### Blender AI Library Pro

By Blender Procedural. Models, images, PBR materials and HDRIs via InstantMesh, Stable Diffusion and Shap-E
online services. Needs internet and a standard Blender install on Windows.

### Auto Painter AI

By Blender Procedural. Model plus prompt, with depth and normal baked for ControlNet; textures baked onto the
UVs. Needs a Stable Diffusion WebUI with ControlNet (via Stability Matrix) or the cloud option.

### Smart Remesh

By Milad Kambari. Keeps UVs, UDIMs and materials and can bake PBR channels; like AutoRemesher but inside
Blender. Blender 4.2 to 5.2; Windows, macOS, Linux.

### Image to 3D (Milad Kambari)

Photo (or text in newer versions) to a textured model on the local NVIDIA GPU, no cloud. Windows, 8 GB VRAM,
25–35 GB of disk. Hunyuan3D 2.1 is not licensed in the EU, UK and South Korea; SUPRA needs the Pixal3D engine
and adds about 10.9 GB.

### Smart Segmentation (Milad Kambari)

Licence unclear (GPL on Superhive, personal and indie use on the author's shop): check before commercial use.
Splits one fused mesh into parts with merge, brush, lasso and box tools. Blender 3.6+, no dependencies,
tested up to 2 million faces.

### MotionGen

MP4/MOV/AVI of a person to a rigged armature animation, retargeted to Rigify, Unreal or Mixamo, with jitter
removal and key reduction. Windows, NVIDIA 8 GB, Blender 3.6 to 5.2. Its body meshes are for simulation only
and must not be resold or used directly.

## NEDO (Neural Deformable Optimizer)

[zhojyu/nedo](https://github.com/zhojyu/nedo), Apache-2.0 (Dalian University of Technology and NVIDIA: Jingyu
Zhou, Chenyang Zhou, Junjie Cao, Miles Macklin, Anka He Chen). A small learned cloth and soft-body solver: a
graph network of ~110,000 parameters refines vertex positions step by step; trains in under 2 hours on one
RTX 4090 and runs a two-layer outfit of 45,000 triangles faster than real time without self-intersections.
Input a mesh and motion constraints, output simulated motion. Being integrated into NVIDIA Newton. **Fit:** a
reference or local tool for cloth, not a runtime dependency: research code, Python plus CUDA on Linux with an
NVIDIA GPU, training code not fully released.

## Forma (now Sculta)

[wrong-nebula/forma](https://github.com/wrong-nebula/forma) (now wrong-nebula/sculta), GPL-3.0-or-later. A
small pure-Rust headless 3D modelling engine for AI agents, replacing headless Blender for mesh modelling,
booleans and previews; a CLI, an npm WASM package and an MCP server with four tools. A short text language
(Forma-Pipe / Sculta-Pipe) in; watertight meshes and GLB, STL, OBJ, STEP, 3MF, PNG, SVG out. About 1.7 MB
native, 0.8 MB WASM, no GPU. **Fit:** a lightweight authoring or agent tool beside Blender; GPL, so never
vendored; benchmarks self-reported; not a full Blender replacement.

## TRELLIS.2

[microsoft/TRELLIS.2](https://github.com/microsoft/TRELLIS.2). MIT code and weights, but the reference
pipeline depends on nvdiffrast and nvdiffrec under the non-commercial NVIDIA Source Code License: use a clean
pipeline without them for commercial work. A 4-billion-parameter image-to-3D model on a sparse voxel
representation (O-Voxel), giving a GLB with full PBR materials at up to 1536³. It is the model the engine
already uses through trellis.cpp ([local-3d-generation.md](local-3d-generation.md)), the reference backend;
needs a strong NVIDIA GPU.

## DiligentEngine

[DiligentGraphics/DiligentEngine](https://github.com/DiligentGraphics/DiligentEngine), Apache-2.0. A
cross-platform graphics API layer over Direct3D11/12, Vulkan, Metal, OpenGL(ES) and WebGPU with HLSL as the
shading language. A reference for a future native renderer only: not a browser library, not a game engine;
Metal support is commercial and each module has its own third-party licences.

## Character, voice, cloth, hair and UV tools (checked 2026-12-21)

Checked from their own pages, READMEs, licences and release notes; none installed or tested. The repos are
AC9 `openfashion-labs/ac9_cloth_sim`, Mesh2Hair `vibegameengine/mesh-2-hair` and Foil `codepawl/foil` (the UV
unwrapper, not `usefoil/foil`, a macOS dictation app).

| Tool | Licence | Runs in the browser? | What it could bring here | Recommendation |
|---|---|---|---|---|
| [Humanoit](#humanoit) | MIT (code); assets and add-ons have their own terms | Yes, Three.js + React/Vite, with a Node Companion for cloth | Body measurements with garment fit, lock-by-lock hair tint, MCP; spectral skin colour and hair self-shadow code (MIT) | **Do not embed; its characters local-only, never shipped** (Epic's terms, D3). Vendor small MIT shader parts; add measurements and fit check in our editor |
| [Voicebox](#voicebox) | MIT (code); bundled parts GPL-3.0, OmniVoice weights CC-BY-NC | No (Tauri app + local Python server) | Local voice cloning and TTS in many languages, dictation (STT), agent voice over MCP | **Use it offline** (since 2026-12-31) to record the lines that are known in advance as WAVs; do not make the page depend on it. Missing on our side: [FEAT-496](../plans/PLAN.md#feat-496), [FEAT-497](../plans/PLAN.md#feat-497), [FEAT-498](../plans/PLAN.md#feat-498) |
| [AC9 Cloth Sim](#ac9-cloth-sim) | GPL-3.0-or-later (Newton and warp parts Apache-2.0) | No (Blender 5.2 add-on, Windows + NVIDIA only) | Strong draping, pins, self-contact, fabric presets, CLO/DXF/SVG pattern import | **Do not integrate.** Add DXF/SVG pattern import and pin/self-contact improvements to our cloth; Newton is a separate GPU option |
| [Mesh2Hair](#mesh2hair) | MIT | Yes, WebGPU + TSL only | Hair strands and a scalp from an AI `GLB` bust with baked-in hair | **Add the feature, port the maths.** Do not embed the app (we use WebGL2); add "hair from mesh" to the Objects module |
| [Foil](#foil) | MIT | Yes (WASM, Three.js adapter) | Automatic UV unwrap with hidden seams, tight packing, broken-mesh input | **Integrate.** Add it as a new unwrap kind beside our own in `src/objects/uv.js` |

---

### Humanoit

- **Repo:** https://github.com/azakhary/humanoit (site: https://humanoit.dev/). Created by Avetis
  Zakharyan, open-sourced 2026-12-16. The editor is MIT; the character data package, third-party
  components and the optional SAFE-Hair portrait-to-hair model have their own terms (SAFE-Hair is
  non-commercial research). Only the code and three texture maps are MIT.
- **What it is:** a browser 3D character editor, like MetaHuman Creator + Ornatrix + Marvelous
  Designer in one page: parametric body proportions (pin a measurement, change another), face
  landmark sculpting and expressions, strand hair grooming with per-lock tint, 2D garment
  patterns sewn and draped, animation preview, and a built-in MCP server for assistants. Exports a
  `.humanoit` project, rigged and animation-rig GLBs, OBJ and a measurements CSV.
- **Stack:** React 19 + Vite 7 + Three.js 0.181, plus **Humanoit Companion**, a local Node helper
  that prepares character files from a private asset directory (about 83 MB on first use) and runs
  native cloth solvers. Desktop Chrome or Edge only.
- **What we already have:** body design (`src/sim/bodyDesign.js`: muscle groups, fat, skeleton
  presets), face sculpt (`src/sim/faceSculpt.js`, `src/operator/faceRig.js`), strand groom with
  brushes (`src/sim/groom.js`, `src/rig/groomPanel.js`), pattern garments draped in a worker
  (`src/sim/clothPattern.js`, `src/sim/clothDrape.js`, `src/rig/clothPanel.js`), our own MCP tool
  table (`src/editor/assistantTools.js`).
- **Why not embed:** it is a different app, not a library. It needs React and a Vite build with
  its own asset pipeline and Companion; our app is plain ES modules that must run under
  `npm run serve` with two npm dependencies (decision D2). Its cloth simulation needs Companion
  and its character assets are not MIT.
- **What to take instead:**
  1. **External authoring, local only** (corrected 2026-12-31): its GLB export opens in 📦 Objects
     like any rigged GLB, but a character made there carries Epic's terms (see "About Epic's terms"
     below). It may be kept in the local-only library for prototyping and reference, never committed
     or shipped.
  2. **Body measurements (feature):** add named measurements (height, chest, waist, hips, arm
     length) on top of `bodyDesign.js`, with a pin-one-change-another mode, and a fit check that
     reports where a garment's panels pull tight or clip (`src/sim/garmentFit.js` already measures
     fit). Show the numbers in the Body panel and keep them with the agent's `body`.
  3. **Hair tint by lock (feature):** our groom paints regions and colours; a tint brush that
     writes a second colour into the groom along a stroke matches its Strands → Tint.
  4. **Pattern alongside 3D (feature):** a 2D view of the front/back panels beside the figure in
     `clothPanel.js`.

#### Humanoit, read from its source (checked 2026-12-31)

Read from a shallow clone of v1.7.0 (3,285 files); nothing run or built. Three.js 0.181.2, WebGL2 only (no
WebGPU path found), React 19. A side-by-side with our figures is in
[positioning: next to Humanoit](../positioning.md#next-to-humanoit).

**How it does each part:**

| Area | How, and where |
|---|---|
| Skin colour | A spectral model: melanin, pheomelanin, oxy/deoxy haemoglobin over 400-700 nm (OMLC data, Donner/Jensen pigment laws), folded to RGB with CIE fits (`src/skin/spectrum.js`, 41 lines) |
| Skin scattering | Jimenez/Gutierrez separable SSS, screen space, diffuse only (`src/precision/scatter.js`, `kernel.js`); a d'Eon six-Gaussian profile baked into a lookup (`src/skin/diffusion.js`) |
| Skin detail | A baked 1024² micro-normal (pore slopes, cavity, second moment; "procedurally synthesized") in `public/studio/micro-normal.bin`, read by `src/skin/micro.js`; expression creases as analytic tapered arcs in millimetres (`src/skin/motion-glsl.js`) |
| Hair | Strands from guides (budget 149k still, 249k moving: `strand-budget.js`); fitted "locks" with a baked voxel density grid for light reach and self-shadow (`locks/optics.js`, `strand-shadow.js`); an R / TRT / TT lobe shader with a bounce term, not full Marschner (`locks/optics.js`); curl maths from GroomLab (Apache-2.0, `lock-curl.js`); mesh-to-groom by the AnyHair WASM solver (Apache-2.0, `public/hair-solver/`); Alembic and game-GLB groom export |
| Body | Petite body and faces under Epic's terms, downloaded; a second body from Meta's MHR (Apache-2.0, `src/body/archive.js` reads `body/momentum.fmr`); calf, foot and plantar contact mechanics (`src/dynamics/`) |
| Skinning, face | No dual quaternion found. ARKit-named face poses (`src/rig/pose-mix.js`: `jawOpen`, `mouthSmileLeft`); VRM export with 51 face shapes |
| Garments | Panels with a coarse particle net sewn in (`src/clothing/cloth-sheet.js`); heavy draping by the separately installed NeDO Blender solver (GPL-3.0) |
| Export | `Export → Game-ready GLB`, material maps ZIP, VRM, Alembic hair. Its own docs: "Epic's terms apply to the character geometry, rig and textures in these exports" (`docs/game-engines.md`); the VRM is marked non-commercial, no redistribution |

**Licences by part** (from its `LICENSES.md`): code MIT; `src/precision/` SSS under Jimenez's BSD-style
licence (keep the notice and the line "Uses Separable SSS. Copyright (C) 2012 by Jorge Jimenez and Diego
Gutierrez."); AnyHair solver and `lock-curl.js` Apache-2.0; MHR body data Apache-2.0; anatomy CC BY 4.0;
three Soft Porcelain maps MIT; models, data, artwork and media excluded; cloth baking via GPL-3.0 NeDO.

**About Epic's terms:** the EULA text it bundles (`public/licenses/Unreal-Engine.txt`) says an export that
holds Licensed Technology "is a separate Product under this Agreement", and users "must ... agree to be bound by
this Agreement".

*Checked again 2026-12-31, from Epic's pages (not legal advice).* The old rule that MetaHumans must be rendered
in Unreal Engine is gone. Since Unreal Engine 5.6 (June 2025) Epic's licence page says MetaHumans can be used
"with any engine or creative software", under the user's Unreal Engine licence. So Humanoit's Blender and
three.js exports are allowed routes, not workarounds. The terms follow the asset, not the tool: a character
exported to Blender, three.js or our engine is still Licensed Technology under the Unreal Engine EULA.

What still keeps these characters out of the shipped engine:

1. **Raw files.** The EULA lets this content be distributed inside a finished product, not as raw assets. Our
   engine is a web page serving GLB files from the repo, which anyone can download. Whether that counts as raw
   assets is a grey area that only Epic's licensing team can settle, in writing.
2. **AI.** The EULA's June 2025 change restricts the use of MetaHuman characters and animation curves with AI
   or similar technology. Our assistant and the person-from-a-picture tool handle models, so that use would need
   checking too.
3. **Rule D3** (CC0 assets only). It is our own rule, chosen so that every asset can sit in the repo and the game
   with no licence to track. Changing it is the user's decision, not a legal limit.

**The route open now:** a Humanoit export kept in the **local-only library** (`local-assets/library/`, git-ignored;
FEAT-369's assets whose licences forbid sharing; [the shell kept in the library](local-3d-generation.md#the-shell-in-the-world-and-kept-in-the-library-wp-shellworld)),
for prototyping, look comparisons next to our figures, and reference. Never committed, exported with the library
or put in a build. Shipping one would need D3 changed and Epic's written answer on points 1 and 2.

Sources: [MetaHuman licence page](https://www.metahuman.com/license),
[MetaHuman Creator EULA](https://www.unrealengine.com/eula/mhc),
[Unreal Engine EULA change log](https://www.unrealengine.com/en-US/eula-change-log/unreal).

**Integration assessment, ranked:**

| # | What (their path) | Licence; our rules | Where it fits ours | Size | Risk |
|---|---|---|---|---|---|
| 1 | Spectral skin colour (`src/skin/spectrum.js`) | MIT; D2 yes (vendor under `src/vendor/` with the notice) | Skin tone from melanin and blood in `src/operator/skinShader.js` and the skin rules (`src/files/rules/skin.json`); flushing and pallor by blood amount | S | Low: pure maths, our colour space must match |
| 2 | Hair self-shadow by voxel density (`locks/optics.js` `densityGrid`, `strand-shadow.js`) | MIT; D2 yes, but port the idea rather than the files (tied to its lock data) | Beside our deep opacity in `src/operator/hairStrands.js` / `hairCardMaterial.js`; gives the multiple-scattering look we lack | M | Medium: a 3D texture per groom, cost on medium tier |
| 3 | Hair lobe shader with TT and bounce (`locks/optics.js` `hairGLSL`) | MIT; D2 yes | Add the TT (back light) and the dyed bounce term to our R+TRT in `hairCardMaterial.js` | S | Low; tuned for a studio light, needs our sun/sky |
| 4 | Expression creases as analytic arcs (`src/skin/motion-glsl.js`) | MIT; D2 yes | Compare with our procedural wrinkles in `skinShader.js`; take the analytic slope (no texture, no screen derivative) | S | Low |
| 5 | Separable SSS kernel (`src/precision/kernel.js`) | BSD-style (Jimenez); D2 allows BSD with the notice | Check against ours in `src/render/skinSSS.js` / `tslSkinSSS.js`; we likely gain little | S | Low |
| 6 | d'Eon six-Gaussian lookup (`src/skin/diffusion.js`) | MIT; D2 yes | Our pre-integrated diffuse; a second opinion on the profile | S | Low |
| 7 | AnyHair mesh-to-groom solver (`public/hair-solver/`, WASM) | Apache-2.0; D2 allows it, but it is a WASM binary, not a small readable file | "Hair from mesh" in `src/objects/hairGroom.js` (Mesh2Hair above covers the same) | M | Medium: a binary blob we cannot review line by line |
| 8 | Soft Porcelain maps (`Addons/skin/porcelain/`, downloaded) | MIT; **D3 says CC0 only: needs the user's decision** | First skin texture maps for the hero face (`src/objects/mappedSkin.js`) | S | Low technically; maps fit its own UVs, not ICT's, so they need a re-bake |
| 9 | Import a character made there (GLB) | Epic's terms on the exported mesh: other engines allowed since UE 5.6, but not under D3, and raw files and AI use are open questions (above) | The local-only library only: prototyping and reference, never shipped | S | Low locally; high if it ever reached git or a build |
| 10 | MHR body (Meta, via `facebookresearch/MHR`, not via Humanoit) | Apache-2.0 data; **D3 says CC0 only: needs the user's decision** | A scanned-shape parametric body beside our sculpt in `src/sim/bodyDesign.js` | L | High: topology, UVs and rig all differ from ours |

Use as reference only (no code taken): its calf, foot and contact mechanics; the hair lock grooming tools; the
strand budget by motion; its per-material export guide.

**Do not take into the repo or a build:** the Petite body, the faces, any MetaHuman package or GLB exported from them (Epic's terms; local-only use as above);
its artwork, thumbnails and presets ("models, data, artwork and media" are excluded from MIT); the NeDO cloth
bake (GPL-3.0); SAFE-Hair (non-commercial); the stocking package (rights pending); BodyParts3D parts in it (CC BY;
we fetch our own local-only copy).

### Voicebox

- **Repo:** https://github.com/jamiepine/voicebox (site: https://voicebox.sh/, docs:
  https://docs.voicebox.sh/). MIT for the app code; installers bundle parts under GPL-3.0 with a
  source offer; the optional OmniVoice engine uses CC-BY-NC weights. v0.7.3, December 2026.
- **What it is:** a local-first voice studio: voice cloning from a few seconds of audio, 9 TTS
  engines (Qwen3-TTS, Qwen CustomVoice/VoiceDesign, LuxTTS, Chatterbox, Kokoro, …), 23 languages,
  expressive tags, voices described in words, a multi-track Stories editor, Whisper dictation and
  transcription, and agent voice output over MCP (`voicebox_speak` and ten more tools). It also
  exposes an OpenAI-compatible API: `POST /v1/audio/speech`, `GET /v1/models`. Tauri desktop app
  for macOS, Windows (CUDA), Linux (CUDA/ROCm) and Docker; about 5 GB of models.

#### Checked again 2026-12-31: an offline tool for recorded lines

The recommendation changed from "optional local service" to **"offline tool"**. The page should not need a
Python server and gigabytes of models running beside it. The development laptop (Radeon 780M, no CUDA; DirectML
only from source) would run Voicebox on the CPU: too slow for live lines, fine for rendering files once. What the
engine lacks is better speech for its lines, and most lines worth a real voice are known in advance.

**When to use it (the cases):**

| Case | Why Voicebox helps | Where the WAV goes today |
|---|---|---|
| The showcase intro's lines (docks at sunset, the voyage, the storm, the pirates, the kraken, the shipwreck: [the intro movie](editor/films.md#the-intro-movie)) and other film lines | The same words every time; a real voice with emotion instead of the browser's robot voice | A person's take: human.html › emotions tab › 🗣 Speech from a recording, 💾 Keep with him. Played in the film itself only after [FEAT-496](../plans/PLAN.md#feat-496) |
| A named character's lines (the captain, a commander, a guide) | One voice profile for all his lines, in every scene; a voice made from a description (Qwen VoiceDesign) or a preset (Kokoro, Qwen CustomVoice) | The same, one take per line |
| Talking heads and props | Lip sync from the recording, with an emotion over the line | 📦 Objects › Head › Speech from a recording (WP-LIPAUDIO, WP-LIPSYNC2: [lip sync from a recording](lip-sync-and-lip-reading-tools.md#7-lip-sync-from-a-recording-wp-lipaudio)) |
| Fixed radio calls and dispatch messages | A real voice; the radio's band and squelch go over it once it plays through the SoundScape ([FEAT-496](../plans/PLAN.md#feat-496)) | Not playable in the game yet |
| The same line in Dutch, French and English | 23 languages from one script | One take per language |

**Not for:** sound effects, ambience and music (it makes speech only; ours are procedural: [physics sounds](sound/physics-sounds.md),
[the scene's sound](sound/scene-and-voices.md)); the vocal sounds (shouts, screams, coughs, pain), which the formant synth
in `src/audio/voice.js` makes from each person's voice and state; lines made at run time (a squad's chatter, the
assistant's replies), which need a run-time voice ([FEAT-498](../plans/PLAN.md#feat-498)).

**How to record a line:**

1. Install Voicebox (Windows MSI; the CPU backend on the laptop). Use only engines whose weights allow commercial use:
   Qwen3-TTS, Qwen CustomVoice/VoiceDesign, LuxTTS and Kokoro (Apache-2.0) or Chatterbox (MIT; Turbo takes tags such as
   `[laugh]` and `[sigh]`). **Never OmniVoice** (CC-BY-NC). TADA comes under the Llama 3.2 Community License; read it first.
2. Make a voice profile per character. Clone only a voice whose owner has agreed to it, never an actor's or a public
   figure's.
3. Generate the line, set its delivery (calm, urgent, afraid) to match the line's emotion in the engine, and export a
   mono WAV. Name it after the line (`intro-captain-03.wav`) and keep the script beside it.
4. Bring it in as a take (the table above). The take keeps its sound, its words, its mouth keys and its emotion; the
   project saves the sound as a `sounds/` file.

We use only the audio Voicebox makes. We do not ship or redistribute the app or its models, so the GPL-3.0 of its bundled
binaries does not apply to us.

**What is missing on our side** (in the plan):

- [FEAT-496](../plans/PLAN.md#feat-496) (P2): a recorded take played in the game. A speech line, a film or dialogue
  line, the intro's lines and a radio call play their WAV through the SoundScape (3D, the room, the radio's band), the
  mouth from its keys; browser speech stays the fallback. Today every line in the game goes through `speechSynthesis`.
- [FEAT-497](../plans/PLAN.md#feat-497) (P3): a script that renders a scene's or a film's lines through Voicebox's
  local API (`POST /v1/audio/speech`, loopback only) into takes, with the agent's voice profile kept with his voice.
  Optionally later, live use as below (steps 1, 2 and 4) when Voicebox is running.
- [FEAT-498](../plans/PLAN.md#feat-498) (P3): a neural voice in the page for run-time lines: Kokoro-82M (Apache-2.0,
  one of Voicebox's own engines) through kokoro-js on WebGPU or WASM, by quality tier, with browser speech on weak machines.

The user check of the offline route is under [FEAT-496](../plans/PLAN.md#feat-496) in [the user checks](../plans/PLAN.md#user-checks).
The text below is the first check (2026-12-21). Its integration steps are kept as the optional live route; FEAT-496 to
FEAT-498 replace them as the plan.

- **What we already have:** browser `speechSynthesis` for spoken lines with pitch/rate per agent
  (`src/audio/voice.js` `speechFor`, `src/audio/radio.js` `voiceSay`); procedural vocal sounds
  (shout, scream, cough, …) from a formant synth; a Text & speech library and assistant tools
  (`src/audio/speechLines.js`, `src/editor/assistantSpeech.js` `speakLine`); lip sync from video
  (`src/editor/assistantLipsync.js`). Nothing records a real voice and nothing does speech to text.
- **Recommendation: integrate as an optional local service, like TRELLIS.2.** The app is too big
  to bundle (desktop shell, Python sidecar, models), and its licence is only clear for MIT code.
  Use its HTTP API from the page, loopback only, when the user has it installed and running.
- **How to integrate:**
  1. **TTS for speech lines:** in `audio/speechLines.js` add a backend choice: browser speech
     (now) or Voicebox. When Voicebox is on, `speakLine` / `voiceSay` POST the line to
     `http://127.0.0.1:<port>/v1/audio/speech` with the voice profile name, language, speed (and
     Chatterbox tags such as `[whisper]`), play the returned audio and cache it per line in the
     browser so a repeated line does not generate again. Long lines are chunked by Voicebox
     itself. Keep browser speech as the fallback.
  2. **A voice per agent:** add a `profile` (Voicebox voice name) field to `VOICE_FIELDS` in
     `audio/voice.js`, saved with the agent like pitch and rate. Cloned voices let a named
     character speak in the same voice in every scene.
  3. **Lip sync from the generated audio (feature):** the lip-sync tools take video now; a voice
     line rendered to a WAV can feed the same rig if we add a simple audio-driven jaw channel.
  4. **Dictation for the assistant:** add a microphone button to the assistant pane
     (`src/editor/assistantPane.js`) that records, sends the clip to a speech-to-text endpoint
     (Voicebox's Whisper route or the browser's `SpeechRecognition` where available) and puts the
     text in the prompt box. This is the "steer the agent by voice" part and does not need
     cloning.
  5. **MCP:** when Voicebox runs, an MCP client connected to both servers can call
     `voicebox_speak`; no code change on our side. Say so in the docs, do not add a dependency.
- **Limits:** the user installs and starts Voicebox; Windows needs CUDA for speed; the 0.7
  security notes apply to its API (loopback only; no LAN or reverse proxy). Do not ship or
  redistribute its models; the OmniVoice weights are non-commercial. Keep the default browser
  speech so the engine still works on a fresh machine with nothing installed.

### AC9 Cloth Sim

- **Repo:** https://github.com/openfashion-labs/ac9_cloth_sim (guide:
  https://openfashion-labs.github.io/ac9_cloth_sim/). GPL-3.0-or-later; bundles Newton 1.6.0
  and warp-lang 1.17.0 (Apache-2.0) with AC9's own patches. Alpha, v0.7.0 in December 2026;
  stable release planned for spring 2027.
- **What it is:** a Blender 5.2 add-on for garments: draw 2D patterns, sew seams, place pieces
  on guide cylinders round an avatar, pin parts, and simulate drape with Newton's VBD cloth
  solver on the GPU. Imports BOM.xml/DXF/SVG patterns or a mesh with UV seams, has fabric and
  interlining presets (weight, bending, stretch, shear, thickness), self-contact and fold
  handling, pins you can drag while it simulates, and an AC9 Cloth Retopo link. Windows 64-bit
  and NVIDIA RTX 20–50 only, about 1 GB of disk; no Mac.
- **What we already have:** our own browser cloth: 2D panels cut as outlines, sewn and draped
  round the figure (`src/sim/clothPattern.js`, `src/sim/clothDrape.js`, worker in
  `clothDrape.worker.js`), with pins on edges, fabric materials, layers, live wind, and the
  voxel world's cloth (laundry, tearing, burning: `src/sim/cloth.js`, `src/sim/clothCut.js`).
  The assistant can edit garment patterns (`src/editor/assistantAuthoring.js`).
- **Why not integrate:** it is a GPL Blender add-on for Windows and NVIDIA cards. Its licence
  keeps it out of our repo (the positioning page already says Blender add-ons stay outside), it
  cannot run in a browser, and it is alpha (saved files may not open in the next version).
  Our cloth runs everywhere, in the worker, and shares the simulation's wind and physics.
- **What to take instead:**
  1. **Pattern import (feature):** AC9 and CLO export patterns as DXF and SVG (and BOM.xml with
     seams). Add an importer that turns DXF/SVG outlines into `clothPattern.js` panels and maps
     shared edges to seams. That lets users draw in any 2D CAD or pattern tool and bring the
     garment in, which is more useful than the add-on itself.
  2. **Simulation quality (feature):** compare our drape with AC9 on the same garment for
     self-contact between cloth layers and seam-pulled panels; add pins that can be dragged
     during a live drape preview if our solver can keep up.
  3. **A GPU cloth backend (later, optional):** if we ever need a stronger solver off the main
     thread, upstream **Newton + warp** is Apache-2.0 and can run as a local tool server behind
     the same contract as TRELLIS.2. Take the library, not the add-on, and only if our solver is
     measured to fall short (the same rule as Jolt, FEAT-157).

### Mesh2Hair

- **Repo:** https://github.com/vibegameengine/mesh-2-hair. MIT. Created 2026-12-14 by Pavel
  (VibeGameEngine). TypeScript, strict ESM, Bun lockfile, Vite.
- **What it is:** a browser tool that turns a single-mesh `GLB` bust (Tripo, Meshy, Rodin,
  ZBrush) with hair fused into the head into real strand curves. It reads a **chroma-keyed**
  input (skin and clothes painted green, hair left as textured), splits the mesh into 5 zones
  (head hair, mustache, beard, stubble, eyebrows), rebuilds the skull and upper lip under the
  removed hair, grows macro-locks by following the sculpted hair flow, gives 7 hair-curve brushes
  (comb, cut, delete, smooth, pinch, grow/shrink, puff), simulates guides at 60 Hz with XPBD,
  and exports Alembic `.abc` (UE5 Groom / MetaHuman), OBJ polylines, JSON curves, a `.py` for
  Blender 4.3+, hair cards and GLB.
- **What we already have:** our hair is a procedural groom on our own figures: regions with
  length, density, clump, curl, colours and brushes (`src/sim/groom.js`, `src/rig/groomPanel.js`),
  drawn as shells and cards (`src/operator/hairGroom.js`). Imported GLB objects keep their baked
  mesh; we have no path from an AI-generated bust's baked hair to strands.
- **Why not embed the app:** it is built for **WebGPU with three's TSL**; our view and stage
  renderer is `THREE.WebGLRenderer` (`src/render/view.js`, `src/render/stage.js`). It is one
  week old, needs the user to repaint the model green in another tool before it starts, and has
  known gaps (no braids). We cannot drop it in beside our renderer.
- **Recommendation: add the feature, port the parts that are plain maths.** The repo is MIT, so
  a small module can be ported or vendored with its licence.
- **How to add it in our editor:**
  1. **A "hair from mesh" tool in 📦 Objects:** the user paints which faces of an imported character
     are hair (a colour-key brush or our region tools) instead of repainting the texture in Blender.
  2. **Segment and rebuild:** remove the hair faces and close scalp and face with a smooth fill (the
     repo's Laplacian scalp dome and Dirichlet skin fill are the reference).
  3. **Grow curves:** sample roots on the hair surface, trace curves along the flow, and assign them to
     our groom regions (scalp, brows, beard) so the groom brushes and shader work on them. Its OBJ
     polyline or JSON curve export is also simple to read in `src/objects/`.
  4. **Assistant tool** beside `unwrapUV` and `remesh` (`src/editor/assistantTools.js`); the heavy part
     in a worker like `src/operator/hairBuild.worker.js`.
- **Limits:** AI busts have the hair painted into the same texture atlas as the skin, so the
  segmentation is the hard part and stays a user-assisted step. Braids and loose strands are not
  handled. Our shell/card renderer draws our groom format, not UE curves, so the output must go
  through our groom or hair cards.

### Foil

- **Repo:** https://github.com/codepawl/foil (CodePawl). MIT. Rust core with a WASM build, an
  npm package `@codepawlhq/foil` with a Three.js adapter (`@codepawlhq/foil/three`), a CLI and a
  Blender extension.
- **What it is:** automatic UV unwrapping: it picks seams in creases and hidden places, flattens
  charts, packs them tightly into one atlas, keeps quads whole from polygon IDs, keeps forced
  seams, welds split vertices, and accepts broken meshes (triangle soups, non-manifold edges).
  Presets: `balanced`, `fewer-islands`, `low-stretch`, `compact`; options for front direction,
  mirror symmetry, pixel margin, texel density, UDIM tiles. It also checks stretch and overlap,
  packs and optimizes existing UVs, and cleans up islands. `unwrap(geometry, opts)` in the
  Three.js adapter returns a new geometry with the atlas in `uv1`.
- **What we already have:** our own unwrap written for our mesh shape in `src/objects/uv.js`
  (browser and Node, no dependency): `smart` (charts by angle and seams, packed in shelves),
  `box`, `planar`, `cylinder`, `sphere`, plus islands, island move and a stretch measure. It is
  in the Objects panel (`src/objects/texturePanel.js`) and the assistant's `unwrapUV` tool.
- **Recommendation: integrate.** This is the clearest case of the five: a small MIT WASM module
  with no JavaScript dependencies and a Three.js adapter, made for the browser and for exactly
  the "unwrap a generated or imported mesh" problem our `smart` unwrap struggles with (tight
  packing, seams placed sensibly, inputs from TRELLIS.2 or scans). The download size and the
  serve-mode import map must be checked first, as the top of this page says.
- **How to integrate:**
  1. Add `@codepawlhq/foil` (or vendor the WASM and licence under `src/vendor/`, D2) plus its
     `scripts/serve.mjs` import-map entry; load it lazily on the first unwrap.
  2. Add `foil` to `UNWRAPS` in `src/objects/uv.js` with a preset choice; convert our mesh (`pos`,
     `idx` in metres) for `unwrapAndPack` and write back through `rebuild` so seams split vertices
     and colours/regions are kept. Skip the adapter's `uv1`: our meshes keep one UV channel.
  3. A worker for big meshes; the new kind in the texture panel and the `unwrapUV` tool's enum.
     `box`, `planar`, `cylinder`, `sphere` stay ours (metre tiling); `smart` stays the fallback.
  4. Compare on TRELLIS.2 output, scans and our models with `uvStretch` and island counts; the
     better one becomes the default for imported meshes.
- **Limits:** the package is new (published 2026); check its size and speed on large meshes and
  confirm its licence file ships with the WASM. It writes a packed atlas, while our `box` and
  `planar` deliberately use metres for tiling, so it does not replace all kinds. Verify the
  `.wasm` is included in the Vite build (`npm run build`) and in `dist/`.

## AI Motion Studio (checked 2026-12-25)

**What it is.** [gmidave/ai-motion-studio](https://github.com/gmidave/ai-motion-studio) (created 2026-12-17, about 580 stars a week later) is not a motion-capture or character-animation tool, despite its name. It is a control layer for coding agents (Claude Code, Codex, Cursor) that make **videos**: motion graphics, explainers, 3D renders, captions and voice-overs. It holds:
- routing rules (`AGENTS.md`, `CLAUDE.md`) that tell the agent which tool to use for which shot;
- six agent skills;
- a shell installer with profiles (`core`, `motion`, `3d`, `ai-3d`, `ai-video`, `editing`, `audio`);
- starter templates (HyperFrames, Remotion, Three.js, Manim, Motion Canvas, Tone.js, CadQuery);
- a few pipeline scripts;
- a Blender MCP config;
- a catalogue of 38 open-source tools with their licences (`docs/TOOLS.md`).

It vendors none of those tools; it installs them from their own sources.

**Licence.** The README says the toolkit's own files are MIT. GitHub's API reports `NOASSERTION`, so check the LICENSE file before copying anything. The 38 tools keep their own licences, and several of them restrict use:
- non-commercial: the Inria Gaussian Splatting code, AudioCraft's weights, LYGIA (Prosperity);
- Hunyuan3D-2's licence excludes the EU, UK and South Korea;
- Remotion is free only for teams of up to 3;
- ComfyUI, MeshLab and the Blender MCP add-on are GPL-3.0.

**Does it fit the engine?** Not as a whole. It is an agent workflow for producing videos outside an engine, from shell scripts and Python/CUDA tools. Our engine is a browser application with its own films, recorder and assistant ([films.md](editor/films.md), [assistant.md](editor/assistant.md)). On this machine (a Radeon 780M, no NVIDIA GPU) its `ai-3d` and `ai-video` profiles (TRELLIS, Wan2.2, gsplat, ComfyUI video) do not run. TRELLIS.2 already runs here as our own tool server ([local-3d-generation.md](local-3d-generation.md)).

**What is worth taking from its catalogue, one tool at a time.** Each would be added the same way as TRELLIS.2: a local tool server or CLI helper, or a vendored module with its licence.

| Tool | Licence | What it would bring here | How |
|---|---|---|---|
| [Manifold](https://github.com/elalish/manifold) | Apache-2.0 (WASM build on npm: `manifold-3d`) | Guaranteed-manifold booleans in the browser: holes cut by bullets and break-throughs in walls (FEAT-363), doors and windows cut in walls, CSG in the Objects editor | A lazily loaded vendored module (D2), with the `.wasm` served locally and checked in `npm run build` |
| [whisper.cpp](https://github.com/ggml-org/whisper.cpp) | MIT | Word- and phoneme-level timestamps from recorded or generated voice lines, so the visemes match the real audio. Today `objects/headFace.js` `visemesOf` and `lipTrack` time the mouth from the text, and `speechDuration` estimates the length. It would also give the films' subtitles | A local CLI helper (CPU or Vulkan) that writes a timing file next to the audio; the lip track reads it when present |
| [FFmpeg](https://github.com/FFmpeg/FFmpeg) | LGPL-2.1+ (GPL builds optional) | The films' WebM recordings (`cinema/recorder.js`, `cinema/webmWriter.js`) turned into MP4 with the sound muxed in, for sharing | A local CLI helper, called as an external program and never bundled |
| [Kokoro](https://github.com/hexgrad/kokoro) and other local TTS | See [Voicebox](#voicebox) | Voices for speech lines | Already covered under Voicebox. The toolkit's Chatterbox is retired (Aug 2026), and Fish Speech has revenue caps |
| [SuperSplat](https://github.com/playcanvas/supersplat) and [gsplat](https://github.com/nerfstudio-project/gsplat) | MIT, Apache-2.0 | Editing and training Gaussian splats | Covered under [Gaussian Splat Lite](#gaussian-splat-lite). gsplat needs CUDA |
| [Blender MCP](https://github.com/ahujasid/blender-mcp) | GPL-3.0 (≥ v2.4) | An agent modelling in Blender | Asset authoring only; listed above |
| [model-viewer](https://github.com/google/model-viewer) | Apache-2.0 | Nothing new: the library's previews already use our own three.js stage | None |

Not useful here:
- **LivePortrait** animates 2D portrait pictures, not our 3D heads.
- **Remotion, HyperFrames, Manim and Motion Canvas** make videos from code outside the engine.
- **Hunyuan3D-2** is excluded in the EU by its licence.
- **The Inria Gaussian Splatting code** is non-commercial.

**Recommendation.** Do not install or vendor AI Motion Studio itself. Take three of its tools as separate items:
1. **Manifold** for cutting holes and booleans. This is the most valuable one: FEAT-363's holes in walls need it, and it runs in the browser.
2. **whisper.cpp** to time lip-sync and subtitles from the real audio.
3. **FFmpeg** to export films as MP4.

Each goes through its own plan item and licence check.

## Browser tree generator (checked 2026-12-28)

<a name="proc-threetree"></a>
### ProcThreeTree

**What it is.** [SamG-Coder/ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree) (MIT): a browser
studio and a `threejs-tree-gen` module for Three.js r187. It makes procedural trees, shrubs, grasses,
flowers, crops and rocks from a recipe (species, seed, height, detail, bark and leaf), with wind
animation, skinned instances, LOD and impostors. It runs on `WebGLRenderer` with standard depth; an
optional WebGPU meshlet path exists but is not needed. 2,277 models in the studio library.

**What it could bring.** A ready-made, MIT-licensed procedural vegetation source for our terrain and
Objects: generate a tree from a recipe or a seed, place it in the world, animate wind, and drop LOD
levels by distance. It fits the engine's own vegetation path (`engine/world/terrain-and-vegetation.md`)
and the Objects module, instead of hand-placed GLBs.

**Fit and recommendation.** Integrate as a vendored or imported module (decision D2). It is MIT, runs
in the browser on the renderer we already use, and imports Three.js directly. Add it lazily so scenes
without trees load nothing extra. Keep the import-map entry in `scripts/serve.mjs` (lines 86–93) in
sync, as the top of this page requires.

- **First step:** add `threejs-tree-gen` (or vendor the module and its licence under `src/vendor/`),
  load it on first use, and expose a "generate tree" action in 📦 Objects / terrain that creates a
  library object from a species and seed, with wind driven from our render loop.
- **Limits:** match Three.js 0.187.0 (the version we use); WebGPU meshlets are out of scope for us;
  large forests need a small pool of variants and instanced transforms, not a unique mesh per tree.
  Keep the field notices for any bundled collection if generated files are shipped.
- Priority P2.

## Robotics and GPU physics (checked 2026-12-28)

### Newton

**What it is.** [newton-physics/newton](https://github.com/newton-physics/newton) (Apache-2.0): an
open-source, GPU-accelerated physics engine for robotics and simulation research, built on NVIDIA
Warp and OpenUSD. It brings many solvers together (MuJoCo Warp, Kamino, Steel, VBD, implicit MPM,
Style3D cloth, Featherstone, XPBD and more) behind one scene description, so solvers can be swapped
or coupled. Python 3.11+, NVIDIA GPU (CUDA), about 8 GB of VRAM quoted.

**What it could bring.** A high-fidelity offline solver for rigid bodies, joints, cloth, soft bodies
and granular media, as a local tool beside TRELLIS.2 and Granularity. It is the upstream project
that NEDO (noted above) is being folded into.

**Fit and recommendation.** Reference, and an optional local tool server, not a runtime dependency.
Our voxel world (fire, air, water, heat, destruction, cloth, sand) stays our own simulation, and
Newton needs an NVIDIA GPU and a Python stack. A loopback-only service could bake physics to GLB or
animation, like TRELLIS.2 and Granularity, with our engine still working when it is not installed.
Priority P3. Do not replace `src/physics/` or `src/sim/`.

## Unreal fluid VFX (checked 2026-12-28)

### FluidNinja LIVE-2

**What it is.** [FluidNinja LIVE-2](https://majorsmash.github.io/fnl-docs-v2/manual/ninjalive2-manual/)
by Andras Ketzer: a real-time fluid VFX system for Unreal Engine 5.6+, built on Niagara. It uses a
2D simulation to drive 3D visuals (water, fog, smoke, clouds, fire, sand, snow) and reads inputs such
as mesh distance fields, terrain height and slope, splines, particles, bones and destructibles. A free
non-commercial community version exists; the commercial version is sold on Fab.

**What it could bring.** Ideas for our water and effects: 2D sim driving 3D visuals, surface
alignment to terrain, large-area LOD with a player-attached sim region, and linking one character's
motion to several effects (footprints plus dust).

**Fit and recommendation.** Reference only. It is an Unreal/Niagara product with its own licence and
runtime; it does not run in a browser. Take the design ideas (surface alignment, LOD regions,
input/output pairing) into our water and weather code. Priority none (reference).

## Blender physics, VFX, character and material add-ons (checked 2026-12-28)

Paid and GPL Blender add-ons sold on Superhive (formerly Blender Market). They run inside Blender on
a workstation, are not part of the engine's runtime, and are **GPL** unless noted: keep them outside
the repository. They make source assets (meshes, UVs, textures, rigs, animations, materials) that the
engine imports as GLB/OBJ and textures. The stance is the same as with Blender itself: we take their
output in or send ours out, never ship them or their code, and add the useful feature to our editor.

| Add-on | Licence | What it does | Feature to add in our editor | Priority |
|---|---|---|---|---|
| [X Muscle System](https://superhivemarket.com/products/x-muscle-system) | GPL (Blender) | Physics-based muscles, fat and bones that drive skin deformation | A tissue/jiggle layer in the people body design (soft body on muscles) | P3 |
| [Auto-Rig Pro](https://superhivemarket.com/products/auto-rig-pro) | GPL (Blender) | Auto-rig humanoid and non-humanoid characters, facial rig, retargeting, engine export | Auto bone placement, facial rig and animation retarget in the Rig | P2 |
| [Scatter (Geo-Scatter)](https://superhivemarket.com/products/scatter) | GPL (Blender) | Terrain-aware instance scattering with masks, LOD, physics settle | A scatter tool in the terrain editor (instances, masks, LOD, settle) | P2 |
| [GrassBlade](https://superhivemarket.com/products/grassblade) | GPL (Blender) | Grass, weed, field and meadow asset library with scattering | Reference for grass biomes; our grass stays our own | P3 |
| [FLIP Fluids](https://superhivemarket.com/products/flipfluids) | GPL add-on; MIT engine | Liquid simulation (FLIP/APIC, whitewater, viscosity, surface tension) | A liquid particle-water option; reference for the water solver | P3 |
| [RBDLab](https://superhivemarket.com/products/rbdlab) | GPL (Blender) | Fracture, destruction, debris, dust, smoke, metal deformation, cloth | Fracture, debris and dust features in destruction | P2 |
| [Spyderfy](https://superhivemarket.com/products/spyderfy-bug-system-add-on) | GPL (Blender) | Boid swarms of birds and insects with animated assets | A boid swarm system for creatures and ambient life | P3 |
| [Simply Cloth Studio](https://superhivemarket.com/products/simply-cloth) | MIT (3.0) | Pattern sewing, draping, pins, curve patterns | Pattern sewing (cut and sew) in garments | P2 |
| [Fluent Materializer](https://superhivemarket.com/products/fluent-materializer) | GPL (Blender) | Procedural material layers, edge wear, grime, bake | A procedural material layer stack with bake | P3 |

**Stance.** These tools are authors' tools, not runtime parts. Auto-Rig Pro, Scatter, RBDLab and Simply Cloth
name gaps we already plan to close (rigging, scattering, destruction, garments), so they set the bar for
our own features. FLIP Fluids' engine is MIT and can inform our water solver, but the add-on stays
outside. GrassBlade is an asset library we cannot ship. None of them is vendored.

**In one line:** ProcThreeTree is the one to vendor (MIT, browser, WebGL2). Newton and FluidNinja are
references, with Newton as a possible local physics tool. The Blender add-ons stay outside and set the
bar for our own rigging, scattering, destruction, garments, grass, fluids, swarms and materials.

<a name="comfyui"></a>
## ComfyUI (checked 2026-12-28)

**What it is.** [Comfy-Org/ComfyUI](https://github.com/Comfy-Org/ComfyUI) (GPL-3.0): an
open-source, node-based workflow engine and inference backend for generative AI. You connect nodes
(load a model, encode a prompt, sample, edit, upscale, save) into a graph that produces images,
video, audio and 3D. It runs open-weight models on local hardware (from about 4 GB of VRAM) and
hosted models through Partner Nodes. Client-server design: a Python backend does the work, a
JavaScript UI shows the graph. It exposes an API and MCP, and supports custom nodes. It wraps many
open-source models (Stable Diffusion, FLUX and others) into one graph.

**What it could bring.** Asset generation outside the editor: textures, materials, images, video,
audio and image-to-3D workflows, as graphs the user owns and runs on their own machine or in the
cloud. A second local generator beside TRELLIS.2.

**Fit and recommendation.** External tool only, never vendored (GPL-3.0). Use its API mode as an
optional local service: send a prompt or image, receive an asset, import it into 📦 Objects or the
material library. The engine must keep working with no ComfyUI installed. Priority P3 (asset
authoring). Do not bundle it or its models.

**In one line:** ComfyUI is a graph-based AI asset factory that runs next to the editor, not inside
it.

## Mote (checked 2026-12-31)

- **Repo:** https://github.com/3merillon/mote (demo: https://mote.gs). MIT; its upscaler parts carry their own MIT
  notices (from pmndrs/upscaler and AMD FSR). About 490 stars, 81 commits; read from its README and package.json,
  nothing run.
- **What it is:** a standalone web app, not a library (`"private": true`, a Vite site; TypeScript, WGSL, no
  three.js, no runtime dependencies). It draws an Earth-sized procedural planet in WebGPU, from orbit down to a
  pebble, with no mesh, no training and no depth sort: the GPU makes Gaussian splats (position, normal, colour,
  roughness) from a density field as the camera moves, in 16 × 16 × 16 bricks whose children add detail; the
  nearest splat per pixel wins by one 64-bit atomic (or two 32-bit words); a filter, temporal smoothing and an
  upscaler; positions in 1/256 m steps plus a remainder so a 6,371 km planet stays exact.
- **Its needs:** desktop Chrome or Edge 157+, WebGPU subgroups, `float32-filterable`, 25 KiB of workgroup memory;
  about 4.18 GB of GPU buffers and textures at 1920 × 1080 with its tree; 6.8 ms a frame (median) on an RTX 3080.
- **What we already have:** the land to the horizon (FEAT-335, `render/farLand.js`), TAAU on medium and low
  (FEAT-339), a WebGPU path (FEAT-332), region and island scenes (FEAT-272, FEAT-474); our worlds are voxel
  simulations with authored terrain, not one density formula.
- **Recommendation: reference only; port ideas, not files.** Not embeddable (D2: its own renderer and build), and
  too heavy for the laptop (Radeon 780M, shared memory). Worth a spike for one case: a region scene's land far
  below an aircraft, drawn as splats made on the GPU from its heights and cover, WebGPU on high and ultra only:
  [FEAT-504](../plans/PLAN.md#feat-504) (P3). Its upscaler only as a second opinion beside our TAAU.

**In one line:** Mote shows how to draw a planet with no mesh; we take the idea for far terrain, not the app.
