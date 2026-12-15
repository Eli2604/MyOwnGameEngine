# Open-source tools: what they could bring, and how to integrate them

Written 2026-12-15 from the projects' own pages, READMEs, licences and release notes. **None of these
tools was installed, built or benchmarked for this page**: the numbers are the projects' own claims, and
the integration steps are plans, not work done. Check each licence and every model weight card again
before shipping anything.

The engine is a browser application (three.js 0.187.0, plain ES modules; `npm run serve` and Vite both
work). Its dependency rule is [decision D2](../plans/AAA-plan.md): small permissive files may be vendored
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
1. Run it as a local service, like TRELLIS.2: either the ComfyUI-LATO2 node behind a small HTTP
   wrapper, or the upstream inference scripts behind the same simple contract (`POST /jobs` with an
   image or an OBJ/GLB and a target vertex count; `GET /jobs/:id` returns the OBJ/GLB). Keep it
   loopback-only, as `src/objects/generate.js` does for the TRELLIS server.
2. Add a second backend behind the editor's photo-to-3D / remesh path: `src/objects/generate.js`
   already talks to a local server; put the LATO.2 client beside it and say which tool made the mesh in
   the status line and in the entry's `design`.
3. On the returned mesh, reuse the existing object pipeline: `src/objects/design.js` /
   `src/objects/library.js` `saveDesign`, `src/objects/uv.js` unwrap, `src/objects/materialLayers.js`
   bake or paint, then optional LODs. For a remesh of an existing object, bake the old colour/normal
   maps onto the new UVs or keep the result as a new object beside the original.
4. Compare it with AutoRemesher on the same sculpts and TRELLIS.2 outputs before choosing a default.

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
1. Add a local remesh helper script, for example `scripts/remesh.mjs`, in the same pattern as
   `scripts/trellis.mjs`: a loopback-only HTTP endpoint that receives the selected object's exported
   mesh (GLB or OBJ, written with `src/objects/glb.js`), writes a temp file, runs the AutoRemesher CLI
   with the user's target quad count and sharp-edge angle, and returns the OBJ.
2. In the Objects panel (`src/objects/panel.js`), add a **Retopologize / Remesh…** action: export the
   current mesh, send it, import the result as a new object (or replace the mesh after a confirmation),
   with one undo step and the original kept.
3. Convert quads to triangles in the returned mesh before `saveDesign`; then unwrap with
   `src/objects/uv.js` and optionally bake the original materials with `src/objects/materialLayers.js`.
4. Expose it to the assistant as an object tool when the helper is running (same pattern as the
   existing `importTexture` / `unwrapUV` tools).
5. Build the binary separately (its releases have platform downloads); it is an external tool, not
   committed to the repo.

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
1. Write a benchmark scene first: bodies a frame, stacking, joints, a vehicle lap, comparing the
   current core (`src/physics/`, `src/sim/contact.js`) with Jolt on the same input. Only continue if
   ours clearly falls short.
2. Add the Jolt module lazily: either `jolt-physics/wasm-compat` as an npm dependency (updates the
   dependency list and, for `npm run serve`, the import map), or vendor the WASM bundle and its
   licence under `src/vendor/`. Load it once when a scene first needs rigid bodies.
3. Put a thin adapter in `src/physics/` behind the existing rigid-body interface: create Jolt
   shapes from our boxes, convex hulls and compounds; step at the simulation's fixed rate; copy
   transforms back to render each tick. Keep our own bodies for anything that touches voxels unless
   a voxel collider (boxes from world chunks, rebuilt as voxels break) is built and measured.
4. Move one use case at a time (debris stacks first, then jointed objects, then vehicles/ragdolls),
   with a test per case and the old core still available behind a switch.
5. Use the three.js addon and JoltPhysics.js demos as integration references only; do not ship a CDN
   import.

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
1. Design the stable scripting API first, as FEAT-152 needs anyway: a flat object exposing the world,
   agents, groups, objects, stories, events, timers, spawning and the editor's existing actions. Keep
   it independent of the script language.
2. Put the host in `src/script/`: create one VM per world, register the API as global tables/functions,
   load scripts from the scene file and from object/group entries as text, run event callbacks, and
   report errors to the editor's status line. Save scripts with the scene and library exports.
3. Choose the VM: **Fengari** is the easiest first step for JS interop and for an instruction budget
   and tests in Node; **Wasmoon** gives real Lua 5.4 speed if its maintenance is acceptable; **Luau**
   only if typed scripts are wanted and a WASM build is acceptable. Always sandbox: no DOM, network or
   file access beyond the API; stop a script that runs too long (instruction hook or worker).
4. Add an assistant tool and editor panel to write, run, hot-reload and debug scripts, and test the
   same scripts in Node with the same VM.
5. Do not add Lua if the JavaScript API of FEAT-152 already meets the need: two scripting languages
   are two surfaces to maintain.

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
   camera), and test the draw order with the existing post stack: opaque voxels, splats, transparent
   effects, fire/smoke media, bloom and fog. Depth rendering is what lets splats sit behind normal
   geometry; fog and post effects may need tuning or disabling for splats.
4. Convert captures with the project's Node CLI to RAD or SOG with LODs, store them under
   `public/assets/splats/` with their licence, and keep them out of the project library's object
   files. Objects that must collide can carry their own hidden box/voxel shape as today.
5. Test on the development laptop's WebGLRenderer first (the engine uses `THREE.WebGLRenderer`), then
   on the WebGPU path if the renderer moves there.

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

**How to integrate.** Already documented in detail in
[local-3d-generation.md](local-3d-generation.md#kimodo-motion-generation-not-a-trellis2-replacement):
run the Python upstream or kimodo.cpp as a separate local tool server (kimodo.cpp's demo uses port
8094, loopback only), then add a named editor adapter that converts root translation and local joint
rotations into the engine's clip format, retargets the supported skeleton, and exposes the result
through the existing library/clip interface rather than through `modelFromPhoto`. Check joint counts
(30/77 SOMA, 34 G1, 22 SMPL-X), frame rate and root motion, and choose a checkpoint whose licence
matches the intended use. Upstream needs about 17 GB of VRAM on GPU; kimodo.cpp is the option for
machines without an NVIDIA GPU.
