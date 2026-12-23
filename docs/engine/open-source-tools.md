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

## Tools seen in recent posts (checked 2026-12-18)

These tools were named in four social posts. They are grouped by what they do. None was
installed or tested here.

### CAD and parametric modelling tools

These are authoring tools. They run on a workstation. They are not browser libraries.

| Tool | Licence | What it does | Fit for this engine |
|---|---|---|---|
| [Pascal Editor](https://github.com/pascalorg/editor) | MIT | 3D building editor (walls, slabs, roofs, levels, rooms, furniture) | Draw and edit buildings in the browser; export GLB (materials, glass, structure as glTF extras), USDZ, STL, OBJ, IFC; import IFC | Make or edit a building outside the editor, export GLB, import as an object |
| [FreeCAD](https://www.freecad.org/) | LGPL-2.1+ | Parametric 3D CAD | Make hard-surface props outside the editor, export GLB/STL, import as objects |
| [OpenSCAD](https://openscad.org/) | GPL-2.0 | Code-based solid modelling | Same: external authoring, then import GLB/STL |
| [CadQuery](https://github.com/CadQuery/cadquery) | Apache-2.0 | Python CAD on OpenCASCADE | Good for helper scripts that make parametric parts and export STEP/GLTF |
| [build123d](https://github.com/gumyr/build123d) | Apache-2.0 | Modern Python CAD library | Same as CadQuery |
| [SolveSpace](https://solvespace.com/) | GPL-3.0 | Small parametric CAD | External authoring only |
| [CAD Sketcher](https://github.com/francipvb/CAD_Sketcher) | GPL (Blender add-on) | Constraint sketching in Blender | External authoring only |
| [Bonsai](https://github.com/IfcOpenShell/IfcOpenShell) | GPL (Blender BIM) | Architectural BIM in Blender | External authoring only; IFC output |
| [Dune 3D](https://github.com/dune3d/dune3d) | GPL-3.0 | Parametric 3D CAD | External authoring only |
| [LibreCAD](https://librecad.org/) | GPL-2.0 | 2D drafting | Draw plans, then turn them into 3D with a floor-plan tool |

Notes:

- GPL tools stay outside the project. Do not vendor them.
- CadQuery and build123d are Apache-2.0. They are good choices for helper scripts that
  generate parametric parts.
- These tools do not replace the engine's voxel world, physics or rendering. They only
  make source assets.

### AI image-to-3D tools

| Tool | Licence | What it does | Fit for this engine |
|---|---|---|---|
| [img2threejs](https://github.com/img2threejs/img2threejs) | Apache-2.0 | One photo to editable Three.js code, or a textured GLB | Good for simple hard-surface objects that you want to edit in code; compare with TRELLIS.2, which gives a mesh |
| [Modly](https://github.com/lightningpixel/modly) | MIT | Desktop app that runs local image-to-3D models (TRELLIS.2, Hunyuan3D, TripoSG) | External GUI around the same models; use it to make GLBs, then import them |
| [Code Any Shape](https://github.com/dyfcalid/code-any-shape) | Apache-2.0 code and weights; GPL-2.0-or-later for one add-on folder | One photo to an editable GeoFunc program, run in Blender 5.0.1 | Gives editable code, not a mesh; needs Linux, an NVIDIA GPU with 16 GB and Blender 5.0.1; trained on untextured gray renders |
| [Tencent Hunyuan 3D](https://github.com/Tencent-Hunyuan/Hunyuan3D-2) | Tencent licence | One photo to a 3D model with shape and texture | Alternative backend to TRELLIS.2; needs about 16 GB of VRAM; check its licence before shipping |

Notes:

- img2threejs outputs code plus a GLB. The code path is useful when you want to change a
  part later. The GLB path is like TRELLIS.2.
- Modly does not add a new model. It wraps models you can already run with trellis.cpp.
- Code Any Shape is not tested on real photos. Its input is a gray render from a fixed
  camera angle.
- Hunyuan 3D is a possible second backend. It must match the editor's server contract
  (`/health`, `/jobs` or `/generate`, GLB output).

### AI motion tools

| Tool | Licence | What it does | Fit for this engine |
|---|---|---|---|
| [HY-Motion 1.0](https://github.com/Tencent-Hunyuan/HY-Motion-1.0) | Tencent community licence with regional limits | Text to human motion on an SMPL-H skeleton | Compare with Kimodo; needs 24-26 GB VRAM; not for use in the EU, UK or South Korea; products with over 1 million monthly users need a separate licence |
| [UniRig](https://github.com/VAST-AI-Research/UniRig) | Check its own terms | Adds a skeleton and skin weights to a mesh | Already noted as NVIDIA-only; still not integrated |

Notes:

- Kimodo stays the preferred motion tool. It has a C++ port and a clearer licence path.
- HY-Motion is useful for research only, because of its regional and scale limits.

### Programmatic and reconstruction tools

| Tool | Licence | What it does | Fit for this engine |
|---|---|---|---|
| [sand3d](https://github.com/Sandflow-ai/sand3d) | Apache-2.0 | Python library for 3D modelling over Blender bpy; LLM-friendly | Good for helper scripts that make articulated props and export GLB; needs Blender |
| [Meta MapAnything](https://github.com/facebookresearch/map-anything) | Apache-2.0 code and weights (commercial variant) | Feed-forward metric 3D reconstruction from photos or video | Could feed the point-cloud import path (`modelFromPointCloud`); needs a GPU and a meshing step |
| [Blender MCP](https://github.com/ahujasid/blender-mcp) | Check its own terms | Lets an agent drive Blender | External asset-pipeline tool; not part of the engine runtime |
| [Poly Haven](https://polyhaven.com/) | CC0 | Textures, materials and HDRIs | Asset source, not a tool |

Notes:

- sand3d exports GLB with joints in node extras. That fits the engine's object rigging
  and motion work.
- MapAnything outputs point clouds and camera poses. It would need the same meshing step
  as a scanned point cloud.
- Blender MCP is useful for asset creation, not for the running game.

### Comparison with the current solution

- The engine already makes textured meshes from a photo with TRELLIS.2 through trellis.cpp.
- The new image tools do not replace that path. They add two things: editable code
  (img2threejs, Code Any Shape) and a desktop GUI around the same models (Modly).
- The engine already has a text-to-motion candidate (Kimodo). HY-Motion is a second
  candidate with heavier limits.
- The engine already imports point clouds. MapAnything could become a better photo-to-cloud
  step, but it still needs meshing.
- CAD tools are outside the engine. They make source assets that the engine imports as
  GLB or STL.

## Tools named in three more posts (checked 2026-12-18)

### Ten repos for "one photo to a rigged, animated 3D model"

| Tool | Licence | What it does | Fit for this engine |
|---|---|---|---|
| TRELLIS.2 | MIT (code and weights) | Photo to textured mesh | Already used by the engine through trellis.cpp |
| Hunyuan3D 2.1 | Tencent licence | Photo to 3D model with shape and texture | Alternative backend to TRELLIS.2; check licence |
| [SAM 3D Objects](https://github.com/facebookresearch/sam-3d-objects) | SAM License (Meta) | Single image to posed 3D object mesh or Gaussian splat, robust to occlusion | Alternative image-to-3D backend; compare with TRELLIS.2 and SAM 3D Body for humans |
| [Pixal3D](https://github.com/TencentARC/Pixal3D) | MIT (code); DINOv3 weights follow Meta terms | Single image to high-fidelity 3D with PBR textures, pixel-aligned | Alternative backend with better texture alignment; needs GPU |
| [PartPacker](https://github.com/NVlabs/PartPacker) | NVIDIA Source Code License (non-commercial) | Single image to a 3D object split into separate parts | Useful for props that need separate parts; non-commercial only |
| UniRig | Check its own terms | Adds a skeleton and skin weights to a mesh | Already noted as NVIDIA-only; still not integrated |
| [Puppeteer](https://github.com/Seed3D/Puppeteer) | Apache-2.0 | Automatic rigging and video-guided animation for arbitrary meshes; FBX export | Compare with UniRig for rigging generated models; GPU needed |
| HY-Motion 1.0 | Tencent community licence with regional limits | Text to human motion on an SMPL-H skeleton | Already documented above; research only |
| [HunyuanWorld 1.0](https://github.com/Tencent-Hunyuan/HunyuanWorld-1.0) | Tencent community licence (EU/UK/South Korea excluded) | Text or image to an explorable 3D world with mesh export | World generation reference; licence limits; compare with voxel world |
| Modly | MIT | Desktop GUI around local image-to-3D models | Already documented above |

Notes:

- SAM 3D Objects outputs meshes and Gaussian splats. It can take a point cloud to improve
  output. Its licence has trade-control limits.
- Pixal3D is built on the TRELLIS.2 backbone. Its code is MIT, but the DINOv3 weights it
  loads are not.
- PartPacker is useful when a model must have separate parts for editing or animation. It is
  non-commercial.
- Puppeteer rigs arbitrary meshes and can animate them from a reference video. It is a
  candidate for the rigging step after TRELLIS.2 or PartPacker.
- HunyuanWorld 1.0 makes a whole world, not one object. It exports meshes and keeps objects
  separate.

### Pocket City / Pocket Nature (map skill)

- **Source:** https://april-zhu.com/pocketcity
- **Licence:** PolyForm Noncommercial 1.0.0 (non-commercial only). Some copies claim MIT,
  but the package licence file says PolyForm Noncommercial. Check the downloaded file. Map
  data comes from OpenStreetMap (ODbL).
- **What it is:** a skill for Claude, Codex and Cursor. It reads a real map from
  OpenStreetMap and draws a small hand-drawn isometric city on one HTML page. The page has
  moving people, cars and boats, and switches for seasons and special occasions. Pocket
  Nature does the same for landscapes using elevation data.
- **Requirements:** Python 3.9+, Node 18+, Chrome, internet access.
- **Output:** one folder with an HTML file you open in a browser.
- **Fit for this engine:** not a 3D asset tool. It is useful as a map visualisation
  reference and for making small place-based scenes. Compare with the floor-plan and map
  tools in [floorplan-and-map-tools.md](floorplan-and-map-tools.md).

### Five Godot repos for game worlds

These are Godot add-ons and projects. They are not browser libraries. They are useful as
references or as external asset generators that export GLTF/GLB.

| Tool | Licence | What it does | Fit for this engine |
|---|---|---|---|
| [GodotGrass](https://github.com/2Retr0/GodotGrass) | MIT | Per-blade grass rendering inspired by Ghost of Tsushima, using GPU instancing | Reference for grass rendering and wind animation in the engine's WebGL renderer |
| [Cosmo Tree Gen](https://github.com/FrogCosmonaut/cosmo_tree_gen) | MIT | Procedural tree generator for Godot 4; tweak trees in the editor; export GLB with LODs and collisions | External tree asset generator; export GLB and import as objects |
| [Godot Road Generator](https://github.com/TheDuckCow/godot-road-generator) | MIT | Procedural 3D roads, streets and highways with lane-following traffic; export GLTF | Reference for roads and traffic; export GLTF and import |
| [Cyclops Level Builder](https://github.com/blackears/cyclopsLevelBuilder) | MIT | Block out levels in the Godot viewport; export GLTF | Level blockout tool; export GLTF and import |
| [Godot Voxel Destruction](https://github.com/Terabase-Studios/Godot-Voxel-Destruction) | MIT | Dynamic voxel destruction with debris from .vox files | Reference for voxel destruction mechanics; the engine already has voxels |

Notes:

- All five are MIT. They are Godot-specific, so they do not run in the browser.
- Cosmo Tree Gen exports GLB with LODs and collisions. That fits the engine's object
  import path.
- Godot Voxel Destruction imports MagicaVoxel `.vox` files. The engine does not read
  `.vox` yet.

## Tools named in four more posts (checked 2026-12-18)

### Estella (AI-driven game engine)

- **Repo:** https://github.com/esengine/estella
- **Licence:** Apache-2.0 for the engine runtime, SDK, asset pipeline and CLI. The visual
  editor is a separate, closed-source product.
- **What it is:** a 2D and 3D game engine with a TypeScript SDK and a C++ core compiled
  to WebAssembly or native code. Its editor is an MCP server with 167 tools, so an AI
  agent can build and edit scenes the same way a person does. One project exports to web,
  desktop, mini-game platforms, playable ads and native mobile.
- **Fit for this engine:** a reference for AI-driven editing and MCP tool design. It is a
  full engine, not a library; we would not replace our engine with it. Its editor-is-MCP
  idea matches our assistant tool pattern.

### LATO.2 (again)

Already documented at the top of this page. The post repeats the same tool.

### Modly (again)

Already documented above. The post repeats the same tool.

### Seven repos that replace 3D designers

The post names seven tools. Three of them (TRELLIS.2, Hunyuan3D, Blender MCP) are already
covered on this page or in [floorplan-and-map-tools.md](floorplan-and-map-tools.md). The other
four are below.

| Tool | Licence | What it does | Fit for this engine |
|---|---|---|---|
| [BlendRelay MCP](https://github.com/shefq/blendrelay-mcp) | MIT for the server; GPL-3.0-or-later for the Blender add-on | Blender AI add-on and MCP server for prompt-based 3D modelling and scene editing | Alternative to Blender MCP for AI-driven asset creation; keep the GPL add-on outside the repo |
| [TripoSR](https://github.com/VAST-AI-Research/TripoSR) | MIT (code and weights) | Fast feed-forward 3D reconstruction from one image, in under a second | Another image-to-3D backend; compare speed and quality with TRELLIS.2 and Pixal3D |
| [ShaderAgent](https://github.com/VAST-AI-Research/ShaderAgent) | MIT code; CC BY-NC-SA 3.0 for two preview scenes | Turns a reference photo into an editable Blender procedural material (node graph) | Could feed the engine's material layers with procedural materials; needs Blender and a GPU |
| [Nerfstudio](https://github.com/nerfstudio-project/nerfstudio) | Apache-2.0 | Train and view NeRFs and Gaussian splats from photos or video | Could feed the splat renderer path (Gaussian Splat Lite) with captured scenes |

Notes:

- BlendRelay MCP's Blender add-on is GPL-3.0-or-later. Keep it as an external tool, not
  vendored code.
- ShaderAgent's code is MIT, but its two default preview scenes are CC BY-NC-SA 3.0. Point
  it at your own preview scene for commercial work.
- TripoSR is older (2024) but very fast. It is a good fallback when TRELLIS.2 is too slow.
- Nerfstudio needs an NVIDIA GPU and training time. It produces splats or point clouds,
  not game-ready meshes.

## Blender AI addons (external authoring tools, checked 2026-12-18)

These are Blender add-ons sold on Superhive (formerly Blender Market). They run inside Blender on a
workstation. They are **not** browser libraries and are **not** part of this engine's runtime. All of
them are **GPL** add-ons unless noted otherwise; keep them outside the repository. They make source
assets (meshes, UVs, textures, depth reliefs, animation) that the engine can import as GLB/OBJ and
textures.

| Add-on | Licence | What it does | Fit for this engine |
|---|---|---|---|
| [Nitro Retopo](https://superhivemarket.com/products/nitro-retopo) | GPL | Draw boundaries on a dense mesh, split it into patches, repair holes, rebuild topology; automatic UVs | Clean up AI-generated or scanned meshes before import; external only |
| [AI Material Factory](https://superhivemarket.com/products/ai-material-factory) | GPL | Stable Diffusion textures and PBR maps up to 8K, local or cloud | Make texture sets outside the editor, then import them |
| [Auto Unwrap](https://superhivemarket.com/products/auto-unwrap) | GPL | One-click UV unwrap for organic, hard-surface and garment meshes | Prepare UVs for imported meshes; external only |
| [AutoDepth AI](https://superhivemarket.com/products/autodepth-ai) | GPL | Depth maps from an image, local offline in 2.0, optional online text-to-image | Make depth reliefs or terrain, export as meshes |
| [TrueDepth](https://superhivemarket.com/products/truedepth) | GPL | Depth Anything V2 depth maps, flat relief, perspective scene, 360 HDRI dome | Make 2.5D scenes and reliefs from one photo |
| [Video Depth AI](https://superhivemarket.com/products/video-depth-ai) | GPL | Depth maps from video, animated displacement | Make animated 2.5D scenes; cloud option broken, local needs NVIDIA |
| [Blender AI Library Pro](https://superhivemarket.com/products/blenderailibrary) | GPL (Royalty Free on older page) | Text/image to 3D, PBR materials and HDRIs via online services | Asset generator; needs internet; external only |
| [Auto Painter AI](https://superhivemarket.com/products/auto-painter-ai) | GPL | Stable Diffusion plus ControlNet textures baked to UVs | Make textures outside the editor; needs a local or cloud WebUI |
| [Smart Remesh](https://superhivemarket.com/products/smart-remesh) | GPL | Rebuild a heavy mesh as clean quads or n-gons, preserves UVs and materials | Reduce AI-generated or scanned meshes before import |
| [Image to 3D](https://superhivemarket.com/products/imageto3d) | GPL add-on; engines have their own licences | One photo or text to a textured model with TRELLIS, Pixal3D, Hunyuan or SUPRA | Alternative to the engine's TRELLIS.2 path; local, needs NVIDIA GPU |
| [Smart Segmentation](https://superhivemarket.com/products/smart-segmention-) | GPL on Superhive; author site says personal and indie use | Split one fused mesh into natural parts, then refine by hand | Prepare AI-generated meshes before rigging or texturing |
| [MotionGen](https://superhivemarket.com/products/motiongen) | MIT for the add-on code; the motion engine is a paid proprietary licence | Video to rigged animation, local after activation | Make motion clips outside the engine; Windows plus NVIDIA GPU |

### Nitro Retopo

- **Licence:** GPL. Paid add-on by Adrien Rouquie (Adriflex).
- **Input:** a dense mesh from a sculpt, scan or AI model.
- **Output:** a separate retopology mesh with UVs; can also split a high-poly mesh into parts.
- **Fit:** external clean-up step before import. It is semi-manual, so it needs an artist.
- **Limits:** Blender 5.2 and newer. Handles millions of triangles, but the working mesh is
  decimated first.

### AI Material Factory

- **Licence:** GPL. Paid add-on by Blender Procedural.
- **Input:** a text prompt, with optional local Automatic1111 WebUI or cloud generation.
- **Output:** PBR texture maps (albedo, normal, roughness and others) up to 8K, with AI upscaling.
- **Fit:** make texture sets outside the editor and import them as materials.
- **Limits:** needs an active internet connection for cloud use; local mode needs a WebUI server.

### Auto Unwrap

- **Licence:** GPL. Paid add-on by Milad Kambari (3DRedbox Studio).
- **Input:** a mesh.
- **Output:** UV islands with seams, UDIM packing and stacked repeats, for organic, hard-surface
  and garment meshes.
- **Fit:** prepare UVs for imported meshes before texturing.
- **Limits:** Blender 4.2 and newer; Windows, macOS and Linux.

### AutoDepth AI

- **Licence:** GPL. Paid add-on by Blender Procedural.
- **Input:** an image, or a text prompt for the optional online image generator.
- **Output:** depth/height maps and displaced 3D models or terrain.
- **Fit:** make 2.5D reliefs and terrain outside the editor.
- **Limits:** 2.0 runs fully local and offline with Depth Anything V2 on DirectML (NVIDIA, AMD,
  Intel) with CPU fallback; the text-to-image part is online.

### TrueDepth

- **Licence:** GPL. Paid add-on by Lewis Martin.
- **Input:** one image or video, or an HDRI.
- **Output:** depth maps, flat relief meshes, perspective scenes and 360 HDRI domes.
- **Fit:** make 2.5D scenes and backgrounds from one photo.
- **Limits:** processing is local on CPU or GPU; best on NVIDIA GPUs.

### Video Depth AI

- **Licence:** GPL. Paid add-on by Blender Procedural.
- **Input:** a video file.
- **Output:** frame-by-frame depth maps and animated displacement meshes.
- **Fit:** make animated 2.5D scenes and backgrounds.
- **Limits:** cloud option is broken at the time of writing; local mode needs an NVIDIA GPU.
  Blender 4.2 to 4.5 only.

### Blender AI Library Pro

- **Licence:** GPL on the current Superhive page (older pages say Royalty Free). Paid add-on by
  Blender Procedural.
- **Input:** text prompts or images.
- **Output:** 3D models, images, PBR materials and HDRIs, using InstantMesh, Stable Diffusion and
  Shap-E through online services.
- **Fit:** quick asset generation outside the editor.
- **Limits:** needs an active internet connection and a standard Blender install on Windows.

### Auto Painter AI

- **Licence:** GPL. Paid add-on by Blender Procedural.
- **Input:** a 3D model plus a text prompt, with depth and normal maps baked for ControlNet.
- **Output:** textures baked onto the model's UVs, local or cloud.
- **Fit:** make textures outside the editor.
- **Limits:** needs Stable Diffusion WebUI with ControlNet, set up through Stability Matrix, or
  the cloud option.

### Smart Remesh

- **Licence:** GPL. Paid add-on by Milad Kambari.
- **Input:** a heavy mesh.
- **Output:** a cleaner quad or n-gon mesh; preserves UVs, UDIMs and materials and can bake
  PBR channels.
- **Fit:** reduce AI-generated or scanned meshes before import, like AutoRemesher but inside
  Blender.
- **Limits:** Blender 4.2 to 5.2; Windows, macOS and Linux.

### Image to 3D (Milad Kambari)

- **Licence:** GPL for the add-on; each engine has its own licence.
- **Input:** one photo, or text in the newer versions.
- **Output:** a textured 3D model using TRELLIS, Pixal3D, Hunyuan or SUPRA, running on the local
  NVIDIA GPU.
- **Fit:** an alternative image-to-3D path to the engine's TRELLIS.2 server. It runs inside
  Blender and needs no cloud.
- **Limits:** Windows, NVIDIA GPU with 8 GB VRAM, about 25-35 GB of disk space. Hunyuan3D 2.1 is
  not licensed for use in the EU, UK and South Korea. SUPRA needs the Pixal3D engine and adds
  about 10.9 GB.

### Smart Segmentation (Milad Kambari)

- **Licence:** GPL on Superhive, but the author's own shop lists personal and indie use. Check
  the licence before commercial use.
- **Input:** one fused mesh.
- **Output:** the mesh split into parts, with manual merge, brush, lasso and box tools.
- **Fit:** split AI-generated or scanned meshes into parts before rigging or texturing.
- **Limits:** Blender 3.6 or newer; no external dependencies; tested up to 2 million faces.

### MotionGen

- **Licence:** MIT for the add-on code; the motion engine is a paid perpetual licence.
- **Input:** an MP4, MOV or AVI video of a person.
- **Output:** a rigged armature animation, retargeted to Rigify, Unreal or Mixamo rigs, with
  jitter removal and keyframe reduction.
- **Fit:** make motion clips outside the engine and import them as animations.
- **Limits:** Windows, NVIDIA GPU with 8 GB VRAM, Blender 3.6 to 5.2. The body meshes are for
  simulation only and must not be resold or used directly.

## NEDO (Neural Deformable Optimizer)

- **Repo:** https://github.com/zhojyu/nedo
- **Licence:** Apache-2.0. Created by Jingyu Zhou, Chenyang Zhou, Junjie Cao, Miles Macklin and
  Anka He Chen (Dalian University of Technology and NVIDIA).
- **What it is:** a small learned solver for cloth and soft-body simulation. A graph network of
  about 110,000 parameters refines vertex positions step by step. It trains in under 2 hours on
  one RTX 4090 and runs a two-layer outfit of 45,000 triangles faster than real time with no
  self-intersections.
- **Input:** a mesh and motion constraints.
- **Output:** simulated cloth or soft-body motion.
- **Fit:** a candidate for cloth simulation in the engine. It is Python plus CUDA and runs on
  Linux with an NVIDIA GPU. It is being integrated into NVIDIA Newton.
- **Limits:** research code; not a drop-in for the browser. Needs a GPU. Training code is not
  fully released yet. Use it as a local tool or reference, not as a runtime dependency.

## Forma (now Sculta)

- **Repo:** https://github.com/wrong-nebula/forma (redirects to wrong-nebula/sculta)
- **Licence:** GPL-3.0-or-later.
- **What it is:** a small pure-Rust headless 3D modelling engine for AI agents. It replaces
  headless Blender for mesh modelling, booleans and preview rendering. It ships as a CLI, an npm
  WASM package and an MCP server with four tools.
- **Input:** a short text language (Forma-Pipe / Sculta-Pipe).
- **Output:** watertight meshes, previews, and exports such as GLB, STL, OBJ, STEP, 3MF, PNG and
  SVG.
- **Fit:** a possible lightweight authoring or agent tool beside Blender. It is small (about 1.7 MB
  native, 0.8 MB WASM) and needs no GPU.
- **Limits:** GPL-3.0-or-later, so it cannot be vendored into closed software. Benchmarks are
  self-reported. It is not a full Blender replacement.

## TRELLIS.2

- **Repo:** https://github.com/microsoft/TRELLIS.2
- **Licence:** MIT for the code and weights. The reference pipeline depends on nvdiffrast and
  nvdiffrec under the NVIDIA Source Code License, which is non-commercial.
- **What it is:** a 4-billion-parameter image-to-3D model. It uses a sparse voxel representation
  called O-Voxel and produces meshes with full PBR materials at up to 1536 cubed resolution.
- **Input:** one image.
- **Output:** a textured 3D asset (GLB).
- **Fit:** this is the model the engine already uses through trellis.cpp. It is the reference
  image-to-3D backend.
- **Limits:** needs a strong NVIDIA GPU. Use a clean pipeline without the NVIDIA dependencies for
  commercial work.

## DiligentEngine

- **Repo:** https://github.com/DiligentGraphics/DiligentEngine
- **Licence:** Apache-2.0.
- **What it is:** a cross-platform graphics API abstraction library. It wraps Direct3D11,
  Direct3D12, Vulkan, Metal, OpenGL, OpenGLES and WebGPU behind one API and uses HLSL as a
  universal shading language.
- **Input:** application code and shaders.
- **Output:** rendered frames across many platforms.
- **Fit:** a reference for a future native or C++ renderer. It is not a browser library and does
  not fit the current three.js web app.
- **Limits:** it is a low-level graphics layer, not a game engine. Metal support is commercial.
  Each module has its own third-party licences.

## Character, voice, cloth, hair and UV tools (checked 2026-12-21)

These five tools were checked from their own pages, READMEs, licences and release notes on
2026-12-21. None was installed, built or tested here. The links in the request were cut off;
the repos below are the matches: AC9 is `openfashion-labs/ac9_cloth_sim`, Mesh2Hair is
`vibegameengine/mesh-2-hair`, and Foil is `codepawl/foil` (the UV unwrapper, not
`usefoil/foil`, which is a macOS dictation app and overlaps Voicebox).

| Tool | Licence | Runs in the browser? | What it could bring here | Recommendation |
|---|---|---|---|---|
| [Humanoit](#humanoit) | MIT (code); assets and add-ons have their own terms | Yes, Three.js + React/Vite, with a Node Companion for cloth | Body measurements with garment fit, lock-by-lock hair tint, MCP | **Do not embed.** Take ideas and export GLB; add measurements and fit check in our editor |
| [Voicebox](#voicebox) | MIT (code); bundled parts GPL-3.0, OmniVoice weights CC-BY-NC | No (Tauri app + local Python server) | Local voice cloning and TTS in many languages, dictation (STT), agent voice over MCP | **Integrate as an optional local service** (HTTP API + MCP); add backend, cache and voice field in our editor |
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
  1. **External authoring:** keep its GLB export as an input we already read (Rigged model GLB →
     📦 Objects import). A user who likes Humanoit makes the character there and imports it.
  2. **Body measurements (feature):** add named measurements (height, chest, waist, hips, arm
     length) on top of `bodyDesign.js`, with a pin-one-change-another mode, and a fit check that
     reports where a garment's panels pull tight or clip (`src/sim/garmentFit.js` already measures
     fit). Show the numbers in the Body panel and keep them with the agent's `body`.
  3. **Hair tint by lock (feature):** our groom paints regions and colours; a tint brush that
     writes a second colour into the groom along a stroke matches its Strands → Tint.
  4. **Pattern alongside 3D (feature):** our garment panel edits panels as outlines; a 2D view
     of the front/back panels beside the figure is a UI addition to `clothPanel.js`.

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
  1. **A "hair from mesh" tool in 📦 Objects:** on an imported character object, let the user
     paint which faces are hair (brushes on the mesh with a green colour key, or use the region
     tools we already have) instead of repainting the texture in Blender.
  2. **Segment and rebuild:** find hair faces by the mask/colour, remove them, close the scalp and
     face with a smooth fill (the repo's Laplacian scalp dome and Dirichlet skin fill are the
     reference), keep the result as the object's body mesh.
  3. **Grow curves:** sample strand roots along the hair surface, trace curves along the flow
     (geodesic locks or simply along the surface tangent toward the tip), assign them to our
     groom regions (scalp, brows, beard) so the existing groom brushes and shader work on them.
     Export from the tool is also possible: OBJ polylines or JSON curves are simple formats we
     can read in `src/objects/`; a user can run the app locally and import its result.
  4. **Expose it to the assistant** as an object tool beside `unwrapUV` and `remesh`
     (`src/editor/assistantTools.js`), and run the heavy part in a worker like hair building
     (`src/operator/hairBuild.worker.js`).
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
  1. Add `@codepawlhq/foil` as a dependency (or vendor the WASM and its licence under
     `src/vendor/` per decision D2) and add its entry to the import map in `scripts/serve.mjs`
     so `npm run serve` still works without a bundler. Load the module lazily, only on the first
     unwrap.
  2. Add `foil` to `UNWRAPS` in `src/objects/uv.js` (for example "Automatic (foil)") with a
     preset choice, and a branch in `unwrap` that converts our mesh (`pos`, `idx` in metres) to
     the adapter's geometry or typed arrays, runs `unwrapAndPack`, and writes the result back
     through our `rebuild` so vertices split at seams and colours/regions are kept as they are
     now. Skip the adapter's `uv1`: our meshes keep one UV channel.
  3. Run it in a worker for big meshes; add the new kind to the texture panel and to the
     `unwrapUV` assistant tool's enum. Keep `box`, `planar`, `cylinder` and `sphere` ours: they
     are for tiling textures in metres. Keep `smart` as the fallback while comparing.
  4. Compare on real inputs (TRELLIS.2 output, scans, our own models) with our `uvStretch` and
     the islands count, and make the better one the default for imported meshes.
- **Limits:** the package is new (published 2026); check its size and speed on large meshes and
  confirm its licence file ships with the WASM. It writes a packed atlas, while our `box` and
  `planar` deliberately use metres for tiling, so it does not replace all kinds. Verify the
  `.wasm` is included in the Vite build (`npm run build`) and in `dist/`.
