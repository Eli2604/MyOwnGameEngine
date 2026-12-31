# Where the engine stands: next to Blender, Godot and Jolt, Unity and Unreal

**Live worlds. Built with AI. Played anywhere.**
*Where the world simulates itself, and AI builds it with you: in your browser, at the best your hardware can give.*

(The tagline, chosen by the user on 2026-12-12: the live simulation, the AI that builds, the browser and the hardware in one line.)

Updated 2026-12-23 (where it stands now, the specialist simulators, the showcases to make). Written 2026-12-12 from the user's direction: **integrate with Blender for film, lead as a live-world game engine, and
add what a game maker would otherwise leave for**. The items named here are in
[the plan](plans/PLAN.md) (the editor, the assistant and outside tools, making a game, and the look). This page is a position, not a feature list: it says what we are, what the others do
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

## Where it stands now (2026-12-23)

| Capability | What is in the engine | Engine pages | Scenes that show it |
|---|---|---|---|
| A simulated world | One voxel simulation: fire, heat, smoke and air, water (rivers, floods, the sea, waves), destruction, sand, snow, dust, weather, quakes | [fire and air](engine/fire-and-air.md), [weather, sky, water](engine/weather-sky-water.md), [physics](engine/physics-and-sound.md) | impactLab, hailstorm, dunes, seaSpray, cenote, terrainWater |
| Water works on the terrain | Water paths (stream, race, channel, canal) with gates, weirs, locks, wheels and culverts on them; reaches with their own levels | [terrain tools](engine/editor/terrain-tools.md), [land water](engine/weather/land-water.md) | waterWorks |
| Ground and vegetation | Trees seated and grown to their height, forests, grass, ivy, reefs; one ground-marks stamp for every foot, hoof, tyre, track and keel | [terrain and vegetation](engine/world/terrain-and-vegetation.md), [ground marks](engine/rendering/ground-marks-and-dust.md) | wildlife, oldWood, greatForest, winterMorning, motocross, reef |
| People | Body design, faces close up (teeth sets, tongue sets and motions, lashes, the tear line), groom, garments cut and draped, kit, skills, squads, voices, lip sync | [people](engine/people/README.md), [hair and faces](engine/people/hair-and-faces.md) | human.html, faceGallery, bodyParade, clothMarket, dojo, martialYard, battleFormations, petYard (the archer) |
| Creatures | Land animals, birds, sea life, dogs, apes, insects, the dragon, the kraken; their rigs fitted to their meshes | [creatures](engine/creatures/README.md) | pasture, wolfValley, aviary, reef, beeMeadow, kraken, dragonSiege |
| Vehicles | Cars, motorbikes, tanks, aircraft, the frigate, the submarine, trains on a timetable | [vehicles](engine/vehicles.md), [rail](engine/vehicles/rail.md) | suvTrack, motocross, armourRange, frigate, seaBattle, submarine, railway |
| Places | A generated port city with traffic and crowds, the Fantasy world, areas side by side | [world and places](engine/world-and-places.md) | portCity, city, highway, fantasy |
| The editor | 📦 Objects (layouts with parameters), the Rig and rig files, Terrain, Edit world, 👥 Groups with home areas, Story, Game logic, Films | [editor and tools](engine/editor-and-tools.md), [the walkthrough](engine/walkthrough-architecture.md) | the showcase's editor cards, intro, officeMovie |
| Files as the source | Scenes, library objects, rigs, agents, groups, stories are files; no models built in code; the one-off generators retired | [scripts](engine/scripts.md), [src layout](engine/src-layout.md) | every scene |
| The assistant and local AI | 168 tools in 24 groups, the MCP bridge, local models through Ollama with a tool-size budget, photo → model on the laptop's GPU | [assistant architecture](engine/assistant-architecture.md), [local AI benchmark](local-ai-benchmark.md) | the MCP test drive (scripts/mcp-showcase.mjs) |
| Quality by hardware | Quality tiers from integrated graphics up; per-character detail (faces, cloth) by distance | [quality tiers](engine/rendering/quality-tiers.md) | human.html?quality=ultra |

**Where the plan takes it** ([the plan](plans/PLAN.md)): the routing editor (P1, [FEAT-238](plans/PLAN.md#feat-238)):
named stations and routes, timetables for trains, buses, metro, ships and flights at airports, traffic density and
mix with jams; sea routes drawn in the terrain editor with one route and service model ([FEAT-236](plans/PLAN.md#feat-236));
strategy games on a top-down map ([FEAT-237](plans/PLAN.md#feat-237), P3); game logic, packaging, multiplayer and a UI
designer ([FEAT-152](plans/PLAN.md#feat-152)–[FEAT-155](plans/PLAN.md#feat-155)); the AAA look by hardware.

## What the others do better, and what we do about it

**Blender — film and asset depth**
- Offline rendering (Cycles), compositing, motion tracking, video editing: **we integrate** — a shot exported with its
  camera, animation, lights and baked materials and set up for Cycles by a small script (FEAT-140); Blender driven by
  the assistant through a bridge of its own, as a separate program (FEAT-141). Blender is installed by the user; the
  engine links nothing of it (its add-ons are GPL).
- Modelling and editing depth: **we add it**, because a game maker should not have to leave — a modifier stack
  (FEAT-143, done), retopology and remeshing with LODs for the quality tiers (FEAT-144, done), multiresolution and dynamic-topology
  sculpting (FEAT-145), procedural modelling with nodes (FEAT-146), texture painting and bakes (FEAT-147), weight
  painting, constraints and drivers (FEAT-148), a graph editor and clip layering (FEAT-149), curves and text (FEAT-150),
  one asset browser (FEAT-151).

**Godot — shipping your own game**
- Game logic you write yourself: **the biggest gap** — visual scripting and a JavaScript API for game rules (FEAT-152,
  raised from FEAT-18).
- Export and packaging: an installable web app first, then desktop (FEAT-153).
- Multiplayer: none yet (FEAT-154); PurrNet Cheetah evaluated and not adopted ([the evaluation](engine/net/cheetah-evaluation.md)).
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

## Next to the specialist tools: D5 Render (lighting) and Gaea (terrain)

Written 2026-12-12. These two are not engines. Each is the best at one thing we also do: D5 Render at the lit,
rendered frame, Gaea at the eroded landscape. The stance is the same as with Blender: **we take their output in or send
ours to them, never compete with them head-on, and never ship them or their content.**

| | What it is | Where it is strongest | Our stance |
|---|---|---|---|
| **D5 Render** (Dimension 5; proprietary; a free Community edition and paid Pro; Windows only, a DX12 GPU: GTX 1060 / RX 6400 / Arc A3 at least, no Mac, no web) | A real-time ray-traced renderer for architecture, interiors and landscape: GI, reflections, an asset library, people and trees, stills, video, panoramas | The **lit frame**: physically based GI and reflections at interactive rates, with a one-click good look. Models come in from SketchUp, Revit, Rhino, Archicad, 3ds Max, Blender, C4D and Vectorworks (LiveSync), or as glTF/GLB, FBX, OBJ, Alembic, 3DS, DAE, STL (and, since 3.0, experimental Gaussian splats) | **The lighting bar, and a place to send a shot.** We don't render archviz stills; a scene or shot goes to D5 as glTF (FEAT-164) when someone wants that frame |
| **Gaea** (QuadSpinner; proprietary; Community edition free for non-commercial use, Indie / Professional / Enterprise paid; Windows) | A node-based terrain generator: primitives, erosion, rivers and sediment, snow, masks, colour maps | The **eroded landscape**: hydraulic and thermal erosion, deposits, flow and wear masks, at film resolution. Exports heightmaps (32-bit EXR or .r32, 16-bit PNG / TIFF / RAW), masks and colour maps, tiles, meshes (OBJ, FBX) and XYZ points | **The terrain's source, in.** A Gaea heightmap and its masks become one of our terrains (FEAT-163); from there the world simulates on it |

### D5 Render: what we take from it, what we send it

- **What it does better.** Light. Ray-traced GI, reflections and soft shadows on a desktop GPU, tuned for a still or a
  walk-through; a large library of lit assets. Our lighting is real-time in a browser on any GPU, from integrated
  graphics up (a sun, a sky, a fixed light rig, and probe GI planned in [the plan](plans/PLAN.md#area-look) (roadmap A4; the gap analysis in [the AAA plan's §1.11](plans/history/AAA-plan.md#111-lighting-and-global-illumination)),
  A13). It will not match D5's frame on an RTX card, and it doesn't need to.
- **What we do that it doesn't.** Anything that moves by itself. D5 renders a fixed scene, maybe animated by keys;
  it has no simulation, no game, no agents, and nothing runs in a browser. Our fire, smoke, water, weather and
  people are live.
- **How we integrate.** One way only: our scene goes **to** D5, and nothing comes back.
  - **A scene or shot as glTF (GLB)**, which D5 imports directly: meshes with PBR materials (base colour, normal,
    roughness, metalness), the camera, and the sun's direction and time of day. It can share the exporter with
    FEAT-140 (the shot to Blender). Fire, smoke and water are baked to meshes or left out: D5 has no volumes from us.
  - **Through Blender**: our glTF into Blender (FEAT-140), then D5's Blender LiveSync. This is for a user who already
    works that way.
  - We found **no public API or SDK** for D5 (December 2026), so there is no live link from the editor and no tool for
    the assistant. If D5 publishes one, FEAT-141's shape (a separate program behind its own bridge) fits.
- **The lighting bar.** D5's frames are a reference for what our GI should approach (shade lit by the sky, coloured
  bounce, dark interiors). They are a reference only: its asset library is licensed for use in D5, so nothing from it
  enters the engine.
- **On this machine** (Radeon 780M, integrated), D5's listed minimum (RX 6400) is not met: not tried.

### Gaea: its terrain in our world

- **What it does better.** Erosion and the masks that come from it: where water ran, where sediment settled, where
  rock is bare. It does this at resolutions and quality our in-browser terrain tools won't reach. Our terrain is a
  voxel field edited live (brushes, areas, forests), and its own erosion is still planned (AAA plan §1.x, referencing
  SimpleHydrology's maths).
- **What we do that it doesn't.** A world on the terrain: water that flows and floods on it, fire across its forests,
  weather, people and vehicles crossing it, seamless areas side by side. Gaea ends at the files it exports.
- **How we integrate (FEAT-163).** One way: Gaea's files come **in**.
  - **The heightmap** (16-bit PNG, 32-bit EXR or .r32, or RAW, with its size in metres and its height range) becomes a
    terrain's height map ([world/gen/terrain/terrainHeightmap.js](../src/world/gen/terrain/terrainHeightmap.js), `params.heightmap`, the
    same grid "Take over this ground" fills) at the scene's voxel size.
  - **Its masks** (flow, deposits, rock, snow, grass) choose each column's surface from our palette (grass, sand,
    rock, snow, mud). Its **colour map** tints them.
  - **Tiles** (Gaea's tiled build) become areas side by side, for a world bigger than one scene.
  - From there it is our terrain like any other: brushes, areas and forests on top, and the sim runs on it.
- **No live link.** Gaea runs on its own, and the user exports. A command-line build exists in its paid editions,
  so a "rebuild in Gaea" button could run it if the user has it. That is for later, and it needs Gaea installed by
  the user (the agents install nothing: AAA plan D7).
- **Licences.** The user's Gaea licence governs what they export: the Community edition is non-commercial. That is
  between the user and QuadSpinner. The engine reads plain image files and ships no Gaea code or content (Gaea stays in
  the AAA plan's proprietary list).

**In one line:** D5 Render is where a finished scene can go for its best still. Gaea is where a landscape can come from.
The world in between is lived in here.

## Next to the building and CAD editors: Pascal Editor and FreeCAD

Written 2026-12-22. These two are authoring tools, not engines or renderers. Pascal Editor draws buildings
as a semantic scene graph (walls, slabs, roofs, levels, openings, rooms, furniture) in the browser and
exports them; FreeCAD is a parametric 3D CAD modeller on the desktop. The stance is the same as with
Blender and Gaea: **we take their output in or send ours to them, never compete with them head-on, and
never ship them or their content.**

| | What it is | Where it is strongest | Our stance |
|---|---|---|---|
| **Pascal Editor** (pascalorg/editor; MIT; free; browser-first, with a local CLI and an MCP server) | A free, open-source 3D building editor: walls, doors, windows, levels, slabs, roofs, rooms, furniture, realistic materials, renders, sharing | **The building as editable data**: a semantic scene graph that a person or an agent reads and changes over MCP; trace a plan, scan a room, draw from scratch; runs in the browser with nothing to install | **A building source, in or out.** A Pascal building comes in as GLB (or IFC) into 📦 Objects; our scene or building can go to Pascal as GLB for editing, archviz or sharing. Its MCP server makes a bridge possible, like FEAT-141 for Blender |
| **FreeCAD** (FreeCAD; LGPL-2.1+; free; Windows, macOS, Linux) | A parametric 3D CAD modeller: parts, assemblies, drawings, BIM/IFC | **Precise parametric parts**: dimensions you change later, assemblies, technical drawings, STEP/IGES solids | **A hard-surface source, in.** Parametric parts (props, machines, fittings) come in as GLB or STL into 📦 Objects; we do not vendor it (LGPL, desktop tool) |

### Pascal Editor: buildings as editable data

- **What it does better.** A building is data, not a mesh: walls, openings, levels and rooms stay
  editable, and an agent (Claude, Codex, Cursor, or ours) reads and changes the same scene over MCP.
  It traces a floor plan, starts from a LiDAR scan, draws from scratch, paints materials, and renders
  stills and video. It runs in the browser with nothing to install. Our world is voxel-based and
  live; Pascal is wall-based and editable. They are different jobs.
- **What we do that it doesn't.** A world on and in the building: fire through its walls, smoke in its
  rooms, water and weather, people and vehicles, destruction, and a live simulation while you build.
  Pascal ends at the building and its render.
- **How we integrate.** Two ways, both through files, like D5 and Gaea.
  - **Pascal → us (in).** Export a building from Pascal as **GLB** (materials, glass as real
    transmission, and the Pascal structure as glTF extras) and import it into 📦 Objects, then place it
    with `placeObject`. **IFC** works too, for a BIM round trip, since Pascal imports and exports IFC.
    A Pascal building becomes a placed object or a scene's building; from there it is ours (voxels,
    materials, LODs, levels).
  - **Us → Pascal (out).** Export our scene or a building as **GLB** and open it in Pascal for editing,
    material painting or a render. Useful when someone wants Pascal's editable walls or its renders on
    our geometry.
  - **Live link (optional, later).** Pascal ships an MCP server (`pascal mcp connect`) and WebMCP tools
    in the browser, so an assistant could drive it as a separate program, in FEAT-141's shape. That
    is a bridge, not a dependency: Pascal stays installed by the user, and the engine links nothing
    of it (MIT, but kept external per D2/D7).
- **Licences.** Pascal's editor, packages, CLI and MCP server are MIT. Its hosted API, credits and
  storage are Pascal's own service; the open-source core is free to use and self-host. We ship no
  Pascal code or content.
- **On this machine.** Pascal runs in the browser and through `npx @pascal-app/cli editor` on the
  local machine; not yet tried here.

### FreeCAD: precise parts from a parametric model

- **What it does better.** Parametric modelling: change a dimension and the part updates; assemblies,
  technical drawings, STEP/IGES solids. It is the right tool for a hard-surface prop, a fitting, a
  machine part or a vehicle component that must be exact.
- **What we do that it doesn't.** A live world on and around the part: materials, wear, damage,
  simulation, and a game. FreeCAD ends at the file it exports.
- **How we integrate.** One way: FreeCAD's files come **in**.
  - Export from FreeCAD as **GLB/glTF** (supported since 1.0, via OpenCASCADE) or as **STL/OBJ** and
    import into 📦 Objects. GLB keeps materials; STL and OBJ carry geometry only.
  - **STEP/IGES** are solid formats we do not read directly; convert to GLB in FreeCAD first, or in a
    helper, before import. **IFC** is the path when the part is a building element.
  - From there it is our object like any other: LODs, rigging, materials, placement.
- **No live link.** FreeCAD runs on its own. A command-line or helper conversion could run it if the
  user has it installed; that is for later and needs FreeCAD installed by the user (agents install
  nothing: AAA plan D7).
- **Licences.** FreeCAD is LGPL-2.1+. We do not vendor it; it is an external authoring tool. The
  user's FreeCAD licence governs what they export.

**In one line:** Pascal Editor is where a building can be drawn and edited as data, by a person or an
agent. FreeCAD is where a precise part can be modelled. Both end at a file; the world they feed lives
here.

## Next to the open-source effect, physics and human tools: Grassworks, wobble-fx, Granularity and GNM

Written 2026-12-27. Four more tools, each strong at one thing we also do: Grassworks at dense grass,
wobble-fx at water surfaces, Granularity at granular physics, GNM at parametric human heads. The stance
is the same as with Blender, Gaea and Pascal: **we take their output in or send ours to them, never
compete with them head-on, and never ship them or their content.**

| | What it is | Where it is strongest | Our stance |
|---|---|---|---|
| **Three.js Grassworks** (proprietary, paid; WebGPU only) | Dense, terrain-aware grass for three.js with wind and LOD | The grass field: tile management, a terrain painter, blade and billboard grass | **We build our own.** Renderer mismatch (WebGL today) and the paid licence keep it out; reference for wind and tiles after the WebGPU migration |
| **wobble-fx** (MIT; browser, WebGL2) | Interactive Three.js labs: a realistic pond and nine stylised water looks from one shader | The water surface: reflections, foam, spray, stylised looks | **Take shader snippets in.** MIT, vendored under `src/vendor/`; our voxel water stays the source of height and flow |
| **Granularity** (GPL-3.0; Windows, NVIDIA/AMD) | Free GPU particle simulator: sand, cloth, soft bodies, destruction, timeline, Blender export | Granular physics offline: piles, cloth catch, wall shatter, mud, jelly | **External tool, files in.** GPL keeps it out of the repo; use it for baked shots and renders |
| **Google GNM** (Apache-2.0; Python + JAX/PyTorch) | Parametric human head and body model plus a photo/video to head pipeline | The parametric head: identity, expression, pose, eyes, teeth, tongue | **Candidate head source, via a local service.** Apache-2.0; head only today; not a replacement for our people pipeline |

**In one line:** Grassworks is a reference for later. wobble-fx's water shader is worth vendoring in
snippets. Granularity stays outside as a GPL desktop tool. GNM is a candidate head source through a
local service.

## Next to the browser tree generator, the GPU physics engine and the Blender add-ons: ProcThreeTree, Newton and the rest

Written 2026-12-28. Twelve more tools: one browser module we can vendor (ProcThreeTree), one GPU physics engine (Newton), one Unreal fluid system (FluidNinja LIVE-2), and nine paid or GPL Blender add-ons (X Muscle System, Auto-Rig Pro, Scatter, GrassBlade, FLIP Fluids, RBDLab, Spyderfy, Simply Cloth, Fluent Materializer). The stance is unchanged: **we take their output in or send ours to them, never compete with them head-on, and never ship them or their code or content.**

| | What it is | Where it is strongest | Our stance |
|---|---|---|---|
| **ProcThreeTree** (MIT; browser, WebGL2) | Procedural trees, shrubs, grasses, flowers and rocks from a recipe, with wind, skinned instances, LOD and impostors | Vegetation in the browser: a species, a seed, a wind-driven tree | **Vendor the module.** MIT, runs on the renderer we already use; add a "generate tree" action to Objects and terrain. Priority P2 |
| **Newton** (Apache-2.0; Python + NVIDIA Warp/CUDA) | GPU physics engine for robotics: rigid bodies, joints, cloth, soft bodies, granular media, many solvers behind one scene | High-fidelity offline physics | **Reference, possible local tool.** Needs an NVIDIA GPU; our voxel sim stays ours. Bake physics to GLB or animation via a loopback service. Priority P3 |
| **FluidNinja LIVE-2** (paid on Fab; free non-commercial community; Unreal) | Real-time fluid VFX: 2D sim driving 3D water, fog, smoke, fire, sand, snow | Surface-aligned fluid effects with large-area LOD | **Reference only.** Unreal/Niagara runtime; take the design ideas (surface alignment, LOD regions) into our water and weather code |
| **Auto-Rig Pro** (GPL; Blender) | Auto-rig humanoid and non-humanoid characters, facial rig, retargeting, engine export | Rigging speed and retargeting | **Feature, not integration.** Auto bone placement, facial rig and retarget in our Rig. Priority P2 |
| **Scatter (Geo-Scatter)** (GPL; Blender) | Terrain-aware instance scattering with masks, LOD and physics settle | Scattering at scale | **Feature.** A scatter tool in the terrain editor. Priority P2 |
| **RBDLab** (GPL; Blender) | Fracture, destruction, debris, dust, smoke, metal deformation, cloth | Destruction scenes | **Feature.** Fracture, debris and dust in our destruction. Priority P2 |
| **Simply Cloth Studio** (MIT; Blender) | Pattern sewing, draping, pins, curve patterns | Garment patterns | **Feature.** Pattern sewing (cut and sew) in our garments. Priority P2 |
| **X Muscle System** (GPL; Blender) | Physics-based muscles, fat and bones driving skin | Muscle and tissue deformation | **Feature, later.** A tissue/jiggle layer in people. Priority P3 |
| **GrassBlade** (GPL; Blender) | Grass, weed, field and meadow asset library | Photoreal grass assets | **Reference.** Our grass stays our own. Priority P3 |
| **FLIP Fluids** (GPL add-on; MIT engine) | Liquid simulation (FLIP/APIC, whitewater, viscosity) | Liquid effects offline | **Reference.** MIT engine can inform our water solver; add-on stays outside. Priority P3 |
| **Spyderfy** (GPL; Blender) | Boid swarms of birds and insects | Ambient swarms | **Feature, later.** A boid swarm system for creatures. Priority P3 |
| **Fluent Materializer** (GPL; Blender) | Procedural material layers, edge wear, bake | Material authoring | **Feature, later.** A procedural material layer stack with bake. Priority P3 |

**In one line:** ProcThreeTree is the one to vendor. Newton is a possible local physics tool. The Blender add-ons stay outside and set the bar for our own rigging, scattering, destruction, garments and the rest.

## Next to ComfyUI: the AI workflow engine

Written 2026-12-28. ComfyUI is a different kind of tool from the ones above: not a 3D editor or a
physics solver, but a **graph-based factory for AI assets** (images, video, audio, 3D). It combines
many open-source models (Stable Diffusion, FLUX and others) behind one node graph the user owns and
runs, locally or in the cloud. Its licence is GPL-3.0.

| | What it is | Where it is strongest | Our stance |
|---|---|---|---|
| **This engine** | A live, simulated world you build, play and direct, in the browser, with an AI assistant that edits it | Simulation, game systems, people, the assistant over MCP | — |
| **ComfyUI** (GPL-3.0; Python + GPU) | A node graph that runs generative AI models and saves the result: images, video, audio, 3D | Owning the whole pipeline: model choice, parameters, steps, output format, custom nodes | **External tool, files in.** GPL keeps it out of the repo; use its API as an optional local service to generate assets, then import them. The engine works with no ComfyUI installed |

**What it does.** You connect nodes into a workflow: load a model, encode a prompt, sample, edit,
upscale, save. The same workflow runs on a laptop, on Comfy Cloud, or behind an API. It runs
open-weight models on consumer GPUs (from about 4 GB of VRAM) and hosted models through Partner
Nodes. It exposes an API and MCP, and supports custom nodes, so an agent can drive it.

**How it meets us.** ComfyUI makes assets; our engine uses assets. A user can build a graph that
textures a prop, generates a height map, or turns an image into a 3D model, run it locally, and
import the result into 📦 Objects or the material library. It is a second generator beside TRELLIS.2,
not a replacement for our simulation, rendering or assistant.

**In one line:** ComfyUI is an AI asset factory that runs next to the editor; we take its files in,
never its code.

## Next to Humanoit

Written 2026-12-31 from Humanoit's source (v1.7.0, read, not run). [Humanoit](https://github.com/azakhary/humanoit)
is a browser character editor: one hero figure, studio light, body, face, strand hair and garments. We are a game
engine with many figures on screen at run time. The details and what to take are in
[open-source tools: Humanoit](engine/open-source-tools.md#humanoit).

| Area | Ours | Theirs | Ahead, and why |
|---|---|---|---|
| Skin | ICT-FaceKit head; procedural skin: pre-integrated diffuse, two specular lobes, procedural pores, expression wrinkles, separable SSS on high/ultra; no texture maps yet (`src/operator/skinShader.js`, `src/render/skinSSS.js`) | Spectral skin colour from melanin and blood; separable SSS (Jimenez) plus a d'Eon six-Gaussian lookup; a baked 1024² micro-normal; skin maps from its character packages | **Them**, for a close-up: real maps and a physical colour model. The colour model is MIT and small: we can take it |
| Eyes | Refraction, limbal ring, pupil by light (`src/operator/eyeShade.js`) | Cornea and iris with transmission, thickness and iris relief maps | About even; theirs rely on authored maps (not verified side by side) |
| Hair | Cards with R+TRT lobes and deep opacity; strands on ultra only; no multiple scattering yet (`src/operator/hairCardMaterial.js`, `hairStrands.js`) | 149k-249k strands; R/TRT/TT lobes with a bounce term; voxel density grid for self-shadow; lock grooming tools, curl from GroomLab, mesh-to-groom solver | **Them**, clearly: strand count, self-shadow and grooming tools. Ours scales to a crowd; theirs is one head |
| Body and skinning | Sculpted body with muscle groups; linear blend skinning, neck correctives, jiggle; dual quaternion in progress | Epic-licensed Petite body, an MHR body (Apache-2.0); calf, foot and plantar contact mechanics; no dual quaternion found | **Them** on body shape and contact detail; **even** on skinning |
| Garments | Patterns draped in a worker, CC0 fabric scans, garments follow the soft skin (`src/sim/clothDrape.js`, `src/operator/garment.js`) | Sewn panels with a particle net; heavy draping by a separately installed GPL Blender solver | **Them** on drape quality (offline); **us** on running it in the game with no install |
| Face rig, animation | ICT's 53 expression shapes; operator-driven face life (`src/operator/faceRig.js`, `eyeLife.js`) | ARKit-named poses, VRM with 51 shapes, prompted motion | About even; their VRM export is a plus for others, not for us |
| Renderer | three.js r187, WebGL2 plus a WebGPU/TSL path; a quality ladder by distance and hardware tier | three.js 0.181, WebGL2, a studio portrait renderer | **Us**: two backends and a ladder |
| Assets and licences | Code ours; assets CC0 only (D3); the ICT head is MIT | Code MIT; body and faces under Epic's terms; models, data and artwork excluded from MIT | **Us**, for shipping: everything we draw can go in the repo and the game. Epic's terms allow their characters in other engines since UE 5.6, but not under our CC0 rule (D3), and raw-file and AI use stay open questions: local-only reference, not shipped ([why](engine/open-source-tools.md#humanoit)) |
| Scale | Many figures: LOD by distance, instanced far crowd, per-figure budgets | One hero character, no budget for a second | **Us**: it is a game engine; their look costs one figure's whole frame |

**In one line:** Humanoit is ahead on a single close-up (skin maps, strand hair, grooming, body detail). We are
ahead on running many figures in a game under clean licences. Take its small MIT shader parts (skin colour, hair
self-shadow and lobes); its characters only as local-only reference, never shipped.

## Next to the specialist simulators: traffic, city builders, strategy, flight

Written 2026-12-23, because the new plans (FEAT-236, FEAT-237, FEAT-238) reach into fields that have their own
specialist tools. The stance: **learn their models, take nothing of theirs, and stay a world where these systems
meet** (a jam, a fire and a ferry in one scene), not a better one of each.

| | What it is | Where it is strongest | Where we stand |
|---|---|---|---|
| **SUMO** (Eclipse; EPL-2.0) and other traffic simulators | Microscopic traffic simulation: car-following, lane changes, junctions, signals, public transport timetables, demand from origin–destination data | Validated traffic models at city scale, used for research and planning | City traffic drives cars, buses and emergency services on the road graph, queueing only; FEAT-238 RT3 adds density curves, a vehicle mix, car-following and jams that form and clear, with far traffic as flow per edge. We will not validate against real counts; SUMO's models (Krauss car-following, its timetable format) are the reference. Gap: no OD demand, no signals optimisation |
| **City builders** (Cities: Skylines and the like) | Zoning, services, an economy, transport lines with timetables, traffic at scale | Hundreds of thousands of agents abstracted; the line editor; an economy | We have a generated city, crowds and a railway; the routing editor (RT1–RT4) is the line editor, but there is no zoning or economy, and our people are simulated in detail near the camera only |
| **Strategy engines** (grand strategy, 4X, RTS) | A map of provinces or tiles, units, production, upgrade trees, AI opponents, turns or real time | Scale of the map and depth of the economy and the AI | FEAT-237 (P3) adds a top-down map over the same live world: towns, fleets and armies as units moved along the route graph, upgrades as data, the commanders as the opponent. Today: groups, commanders and formations, no map mode |
| **Flight simulators** (X-Plane, FlightGear: GPL) | Flight models from aerodynamics, real airports and navigation, ATC | Fidelity of the aircraft and the world's airports | Our jets and helicopters have their own flight models for play; FEAT-238 RT5 adds airports with gates, taxiways and runways, and timetabled flights animated through their phases. We will not model real airspace or ATC |

**Honest gaps.** None of these plans is built yet; the railway's timetable is still one service in code and data, the
boats' voyages another, the buses a third (one model is FEAT-236 SR2 / FEAT-238 RT2). Large numbers of vehicles or
units rely on a level of detail (far ones as flow or icons) that does not exist yet.

## Showcases to make

Capabilities with no scene to show them yet (or only a lab page). The plan item for these is being proposed.

- **A lock cycling on a canal**: a boat waits, the keeper empties, opens, fills, opens; reaches at their own levels (FEAT-235 W3 is in; no scene has a lock).
- **A mill on its race**: a weir holding a pond, a sluice let go, an overshot and an undershot wheel turned by the flow.
- **A group at home**: a drawn home area that a squad, a herd or guards keep to, shown in the Groups stage (FEAT-232).
- **Faces close up as a scene**: a pirate with fillings and a missing tooth, a vampire, an ogre talking in a tavern (today only the faces lab page).
- **Game logic you can see**: a small game with rules as node graphs (a gate opens when a flag is taken), its graph beside it (FEAT-152).
- **A commuter line with a timetable**: trains and buses every ten minutes at named stations, departure boards (FEAT-238 RT1–RT2).
- **A jam on a highway**: a morning peak, a lane drop, the jam forming and clearing, a mix of cars, vans, trucks and motorbikes (RT3).
- **An airport**: flights pushing back, taxiing, taking off and landing on a timetable (RT5).
- **Sea routes**: ferries on drawn routes between the Fantasy world's islands, kept to deep water (FEAT-236).
- **A strategy map**: the Fantasy world's islands from above, towns, fleets and armies moved and upgraded (FEAT-237).
- **Quality by hardware side by side**: one scene at each tier.

## How to read this with the plans

The items, the look against AAA and how the engine runs: [the plan](plans/PLAN.md). Revisit this page when one of the items above is done or
when one of the three moves (a Godot web renderer on WebGPU, a Blender feature worth taking).
