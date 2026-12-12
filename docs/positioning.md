# Where the engine stands: next to Blender, Godot and Jolt, Unity and Unreal

**Live worlds. Built with AI. Played anywhere.**
*Where the world simulates itself, and AI builds it with you: in your browser, at the best your hardware can give.*

(The tagline, chosen by the user on 2026-12-12: the live simulation, the AI that builds, the browser and the hardware in one line.)

Written 2026-12-12 from the user's direction: **integrate with Blender for film, lead as a live-world game engine, and
add what a game maker would otherwise leave for**. The items named here are in the
[features plan](plans/features-plan.md) ("Next to Blender…" and "Next to Godot…") and the
[AAA plan](plans/AAA-plan.md). This page is a position, not a feature list: it says what we are, what the others do
better, and what we do about it.

## In one line each

| | What it is | Where it is strongest | Our stance |
|---|---|---|---|
| **This engine** | A live, simulated world you build, play and direct, in the browser, with an AI that can do the building | Simulation (fire, air, water, heat, destruction, cloth), game systems built in (agents, groups, stories, vehicles, areas), people as a full pipeline, the assistant over MCP | — |
| **Blender** (GPL) | The open 3D creation suite: modelling, rigging, animation, simulation baked offline, Cycles rendering, compositing, tracking, video | The asset and the film: offline quality, depth of every tool, 30 years of polish | **Integrate for film**; take its editing depth into ours for games |
| **Godot** (MIT) | A general open game engine: nodes and scripts (GDScript, C#), 2D and 3D, exports to desktop, mobile, web | Building any game yourself: scripting, export, multiplayer, UI, a mature editor and community | **Don't compete as a general engine**; close the gaps that stop someone shipping a game made here |
| **Jolt Physics** (MIT) | A rigid-body physics library (Godot's 3D physics since 4.4; also Horizon Forbidden West): bodies, constraints, characters, vehicles, soft bodies, multi-threaded | Fast, stable rigid bodies and constraints at scale | **Measure ours against it**; a WebAssembly build could be vendored (MIT, our decision D2) for the rigid-body core if ours falls short |

## What makes us different

- **The world is simulated, not scripted or baked.** Fire spreads, smoke and air move, water flows and floods, heat dries,
  chars and melts, things break and collapse, cloth tears, sand and dust blow and settle — on one shared voxel
  simulation, live while you build. Blender bakes these offline; Godot (with Jolt) gives rigid bodies and particles that
  look like effects, and every other system is yours to write.
- **The game's systems come built in.** Agents with skills, senses, squad tactics and voices; groups and formations;
  stories with branching conversations and film scripts; vehicles, ships and riders; areas walked or driven across
  seamlessly. Godot gives the blocks (navigation, an animation tree); here they are the model.
- **People are a pipeline, not an import.** A body designed (skeleton, muscle, fat that moves), sculpted, groomed,
  dressed in garments cut from patterns and draped, rigged, given skills — all in the editor.
- **An AI assistant edits everything.** One tool table, every edit previewed and applied as one undo step, from the
  editor's pane, Claude, or a local model over MCP (Continue + Ollama). Neither Blender nor Godot has this built in.
- **In the browser, nothing to install**, scaled by the hardware from integrated graphics up.

## What the others do better, and what we do about it

**Blender — film and asset depth**
- Offline rendering (Cycles), compositing, motion tracking, video editing: **we integrate** — a shot exported with its
  camera, animation, lights and baked materials and set up for Cycles by a small script (FEAT-140); Blender driven by
  the assistant through a bridge of its own, as a separate program (FEAT-141). Blender is installed by the user; the
  engine links nothing of it (its add-ons are GPL).
- Modelling and editing depth: **we add it**, because a game maker should not have to leave — a modifier stack
  (FEAT-143), retopology and remeshing with LODs for the quality tiers (FEAT-144), multiresolution and dynamic-topology
  sculpting (FEAT-145), procedural modelling with nodes (FEAT-146), texture painting and bakes (FEAT-147), weight
  painting, constraints and drivers (FEAT-148), a graph editor and clip layering (FEAT-149), curves and text (FEAT-150),
  one asset browser (FEAT-151).

**Godot — shipping your own game**
- Game logic you write yourself: **the biggest gap** — visual scripting and a JavaScript API for game rules (FEAT-152,
  raised from FEAT-18).
- Export and packaging: an installable web app first, then desktop (FEAT-153).
- Multiplayer: none yet (FEAT-154).
- A UI designer for a game's HUD and menus (FEAT-155).
- Rendering features (real-time GI, lightmaps, GPU particles, a visual shader editor): through the AAA plan (A4 GI
  probes, A15 WebGPU/TSL) and FEAT-156.
- 2D games: **not our field.**
- Maturity (debugger, plugins, asset library, community): grows with use; the assistant's tools and the library files
  (FW) are our way in.

**Jolt — rigid bodies**
- Our rigid bodies are our own core (physics/vehicleCore.js, sim/contact.js's collision rule), tied to the voxel world
  (a car on voxels, debris from a collapse, a body flung against a wall). Jolt is faster and more complete for big
  stacks of bodies and complex constraints. **We measure ours against it** (bodies a frame, stacking, joints) and, if it
  falls short, vendor a WebAssembly build of Jolt for the rigid bodies while the voxel world, the fluids, the heat and
  the cloth stay ours (FEAT-157).

## Next to the commercial engines: Unity and Unreal

| | Where it is strongest | Where we differ | Our stance |
|---|---|---|---|
| **Unreal Engine** (Epic; source available, a royalty on a game's revenue past a threshold) | The AAA benchmark: Lumen GI, Nanite geometry, MetaHuman people, Chaos physics and destruction, Niagara effects, Sequencer and Movie Render Queue for film, World Partition for big worlds, Blueprints and C++ | No web export (only pixel streaming from a server); destruction is pre-fractured geometry and fluids are separate effect systems, where ours is one live voxel simulation; the game's systems are yours to build or buy | **The quality bar** for the AAA plan; MetaHuman is the reference for our people's look, never a source (its assets are licensed for use in Unreal only) |
| **Unity** (Unity Technologies; free under a revenue threshold, paid plans above) | Breadth: every platform including mobile and consoles, C#, the biggest asset store, URP/HDRP, many tutorials and developers | Its web build is a cut-down runtime; systems come from the asset store; no shared world simulation | **The breadth bar** for FEAT-152–155 (logic, packaging, multiplayer, UI): what a developer expects to find |

**What we have that they do not:**
- **The web as home**, not an export target: the editor and the game run in a browser, nothing installed, scaled by the
  hardware. Unreal has no web build; Unity's is limited.
- **One live simulation** under everything (fire, air, water, heat, destruction, cloth, sand), built while you edit.
- **The game's systems built in** (agents, groups, stories, vehicles, seamless areas) rather than assembled from a store.
- **An AI that builds with you through one tool table**, every edit previewed and undoable, open to any MCP client and
  to local models. Both engines are adding assistants and community MCP plugins exist; ours is the engine's own
  editing path, not a layer over it.
- **Open and free**, with no royalty or seat.

**What they have that we will not match head-on:** native performance on high-end PCs and consoles, Nanite-scale
geometry, film-grade real-time rendering, decades of tools, large teams and marketplaces. We meet that with the AAA
plan's best-on-the-web look scaled by the hardware (and WebGPU, A15), with Blender for the film frame, and by staying
in the lane where they are weak: **browser-first, simulation-first, built with AI**.

## How to read this with the plans

The look against AAA: the [AAA plan](plans/AAA-plan.md). How the engine runs: the [engine plan](plans/engine-plan.md).
What you can do: the [features plan](plans/features-plan.md). Revisit this page when one of the items above is done or
when one of the three moves (a Godot web renderer on WebGPU, a Blender feature worth taking).
