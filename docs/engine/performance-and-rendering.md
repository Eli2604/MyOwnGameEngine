# Performance and rendering

Why the world is voxels; how only what is active is computed (sleeping blocks, the air over its awake cells, measuring with scripts/bench.js); the grid solvers on the GPU; how it is drawn (smooth textured surfaces over the voxels, the material library, the frame's light and post-processing, the quality presets); adaptive quality, fine detail close up and the voxel size; many people on the screen (full figures within a budget, the far crowd instanced); shader compiles (why a light or a shadow switched at run time freezes the page, and how the view avoids it); a fire's light in a big place.

## Why voxels?

The voxels are the *simulation*, not just the look. Heat has to flow *through* material
(into a log, along a bar, through a wall), objects have to change shape as they burn,
melt and collapse, and neighbouring objects have to exchange heat. That needs a
volumetric state: temperature, fuel, moisture and melt state everywhere inside every object.
A mesh with a fire shader only paints flames and char on a fixed surface and cannot do any
of that. The way games and VFX tools do it (Houdini Pyro, EmberGen) is the same: simulate
on grids, then render the result.

Rendering is a separate choice, and both options are available in **View**. The *smooth*
surface mode extracts a mesh from the voxel field (surface nets) and colours it from the
voxel state, so char, wetness, foam, incandescence and the thermal view carry over.
*Volumetric* smoke ray-marches the simulated smoke, steam, flame and hot-gas fields in a
fragment shader. A shader can render any volume, but it needs those fields to march
through; the simulation provides them, for every scenario. A possible next step is moving
the simulation itself to the GPU (WebGPU compute) for larger scenes.

## Performance: only what is doing something is computed

Big scenes are split twice over:

- **Zones** (the carrier scenario): only the zone you are in is built and simulated; the
  others are built the first time you go there and frozen while you are away, and drawn as
  simple stand-ins from a distance.
- **Sleeping blocks** (sim/activity.js): inside a zone the world is cut into blocks of 2 air
  cells (0.8 m at 0.2 m voxels). A block is awake when anything in it is off rest: gas or
  solids off the air temperature, smoke, steam, burning gas, flames, thermal radiation
  arriving, oxygen that is not fresh air, something burning, smouldering, molten, falling,
  wet or foamed, a heater, debris or a projectile. An awake block wakes the blocks round it:
  one block every way, and downwind as far as the wind carries the air in a step (1 +
  ⌈wind·dt / block⌉ blocks along x and along z where the wind has a share of more than a tenth
  of its speed; not upwind, up or across), so fire, heat and smoke spread into sleeping parts
  the normal way. (Before, it was that reach every way: in the great forest every wisp of the
  camp fire's smoke drifting over it woke 5³ blocks round it, half its air.) Only awake blocks
  go through the solid passes and the air model: its velocity, advection and mixing passes run
  over the awake cells as runs along x (sim/air.js `awakeSpans`), a sleeping cell copied only
  where it touches an awake one (the fields come out the same to the bit). Every block is still
  computed once in 50 steps, a fiftieth of them (a slab) each step (it was all of them every 50th
  step: a 0.5–0.7 s step every 10 s in the motocross). With heat steps shorter than 0.2 s (real
  time, 20 a second) what was awake last step is looked at each step and the sleeping air and
  solids in turns, every one within 0.2 s. Rain on a solid at rest soaks in and runs off without
  waking its block (`solidAtRest`, Simulation.rainOn: the river's rain had kept ~2900 blocks
  awake); an extinguisher in use, sprinklers or a decompression keep everything awake. The
  oxygen's conservation goes only over the closed spaces' cells (with none it is skipped), and the
  scan for what falls, flows or trickles runs only when something does. The voxel cubes' colours
  are shaded only for the awake blocks and uploaded only when a value changed (render/voxels.js).
  In the great forest the quiet step went from ~360 to ~85–135 ms (0.2 s steps; the air from
  ~200–280 to 30–60 ms, the solid passes from ~120–180 to 12–19), only the camp fire's plume awake.
- **What is left of the heat step in a big quiet world is whole-grid scans**, not the physics of
  the awake parts: with 96 % of the great forest asleep its heat step (`thermoStep`) was a dozen
  passes over all 320 000 air cells or 190 000 solids, each 1–10 ms — looking for what woke
  (sim/activity.js: every cell and solid each step at 0.2 s steps), labelling the connected air
  spaces (sim/oxygen.js: every other step, a moving body changes faces), the heat exchange's
  sweep for heat arriving in sleeping cells, rain down every column. They were made cheaper
  without changing a result (the world's fields come out the same to the bit: hashed after 30
  steps of each scene, before and after):
  - the scans are module functions, not closures made each step inside one long function: V8 ran
    those as on-stack-replaced loops and did not inline their calls (the air's `lap`, called 9
    times a cell, is now written out per field);
  - a cell with no smoke, steam, burning gas, suppressant, flame or radiation has all those
    fields' bits 0: one OR of their Int32 views skips it, instead of a comparison each (the same
    for a solid's water and blanket, and for heat arriving in a sleeping air cell);
  - a voxel's block from lookup tables and a multiply by the reciprocal (`(i + 0.5) / nx` is never
    within rounding of a whole number, so the floor is exact), not three integer divisions;
  - the connected air spaces by one union-find pass (each cell joined to the ones before it, a
    space's root its first cell) and one numbering pass: the same labels as the flood fill from
    each first cell, at about half its cost;
  - rain per column with the fields at hand (Simulation `rainColumn`, `rainVoxel`), and the rain's
    cooling of the gas looked at only where the gas is over 100 °C.
  The numbers per scene are in *Known limits* below ([step and frame times](#step-and-frame-times)).
- **Soldiers far off are coarser** (OperatorFigure.setDetail): a soldier is ~570k triangles
  sculpted; beyond 6 m from the camera it swaps to the 'low' sculpt (its shadow too),
  ~54k, sculpted in under a second after the first. The rig page's shadow map is 2048².
  Many people at once: *Many people*, below.
- **The heat at 20 Hz** (Simulation.step): the heat, the air, fire and smoke and the weather
  step at most 20 times a second; at 60 frames a second they take every third frame (with
  the time since they last stepped), while the soldiers, projectiles, debris and water move
  every frame. Thermal radiation is blurred only round what radiates, and the air's view of
  the solids (open faces, occupancy) is updated at most 5 times a second while debris keeps
  landing. A grenade in the squad range: the simulation's share of a frame went from 15-25 ms
  to about 4-5 ms while the crates it set alight burn.

| Scene, quiet | All awake | With sleeping blocks |
|---|---|---|
| Hallway (before the pipe bursts) | 239 ms | 59 ms |
| Carrier below deck | 108 ms | 43 ms |
| The island (campfire, wind) | 116 ms | 46 ms |
| Catacombs (18 burning torches) | 222 ms | 120 ms |

(ms per 0.2 s step on the test machine, measured before the work above: dated.)

**Measuring**: `node scripts/bench.js <scenario> [warm=50] [steps=20] [dt=0.2]` builds a scenario
headless (`openScenario`, `createSimulation`), steps it `warm` times, then times `steps` steps. It
prints the build and warm-up times, the median, mean and slowest step, and the average ms a step
of each part (the thermo and motion steps, the solid passes, `structure`, the heaters, the water,
the air), the grids' sizes and the solid count (`BENCH_JSON=1`: a JSON line too). The times swing
with the machine's load: compare runs made one after the other on one machine. On a hybrid CPU
(the test machine's i5-1335U: 2 performance cores, 8 efficient ones) Windows moves node between
the two kinds and one run can take twice as long as the one before: pin it to the performance
cores (PowerShell: `$p = Start-Process node -ArgumentList ... -PassThru; $p.ProcessorAffinity = 15`)
and alternate the versions being compared. The latest figures
are in *Known limits* below ([step and frame times](#step-and-frame-times)).

Drawing: the voxel renderer draws only exposed
voxel faces; ossuary bones are drawn only in the chunks near you. The resolution is the same
everywhere in a zone: a coarser grid far from you is not done.

## Grid solvers on the GPU (WebGPU)

The air model (`sim/air.js` stepAir: buoyancy, entrainment, the ceiling jet, wind and
turbulence through open faces, semi-Lagrangian advection of gas temperature, smoke and its
colour, steam, burning gas, powder and oxygen, mixing, rain and humidity decay, the implicit
heat exchange with the solids, flames) and the radiation blur (`blurRadiation`) can run as
WebGPU compute shaders. Everything else (solids, combustion, water, snow, the AI, rendering)
stays on the CPU.

**Where the time went** (scratch profiler mirroring `Simulation.thermoStep`, ms per 0.2 s
thermal step, node, before this change):

| Scene | Air cells | Air step | Radiation blur | Solid pass A (conduction, convection, radiation) | Solid pass B (combustion, phase) | Activity | Rest | Total |
|---|---|---|---|---|---|---|---|---|
| Carrier deck | 275 600 | 87 (43 %) | 0.8 | 7.9 | 4.3 | 26 | 76 | 202 |
| Camp island | 368 640 | 95 (22 %) | 2.1 | 1.6 | 0.8 | 35 | 300¹ | 434 |
| Lake house (teaGarden) | 365 750 | 86 (27 %) | 4.9 | 20 | 15 | 28 | 160¹ | 315 |
| Hallway, fire burning | 67 830 | 24 (39 %) | 3.6 | 8.9 | 12 | 7.3 | 5 | 61 |
| Car by a house, fire | 46 953 | 12 (44 %) | 3.9 | 3.0 | 2.4 | 2.9 | 2.3 | 26 |

¹ mostly `updateDerived` (the air's view of the solids after debris moves; the profiler ran it
every step, the simulation at most 5 times a second) and the motion step (AI, structure).
The air step is the largest single grid solver everywhere; the solid passes only touch the
awake solids and are small in comparison, so they stayed on the CPU (see *Limitations*).

**How it is built** (`src/sim/solverBackend.js`, `src/sim/gpu/`):

- `AirSolver` (one per `Simulation`, `sim.airSolver`) is the backend interface. The CPU backend
  is `stepAir` + `blurRadiation` as they are: the reference, unchanged, and what headless runs
  and the tests use. `configure('auto' | 'cpu' | 'gpu', ctx)` opts a simulation in (the app does
  for the scene being played). Each thermal step `chooseAirBackend` picks: the GPU when asked
  for, the device is ready and the world has nothing the kernels do not model (wind hoses /
  jets, `sim/stirrers.js`, run on the CPU), else the CPU. A failed step or a lost device falls
  back to the CPU for good (reload the page to try the GPU again), with the reason shown.
- `gpu/airLayout.js`: the buffer layout. Six structure-of-arrays f32 storage buffers (the
  fields carried from step to step, the advected scratch copies, geometry, sources, the
  radiation field, per-row tables) and one uniform block, all shared with the emulation.
- `gpu/airKernels.js`: the WGSL kernels, line for line the CPU's math (same discretisation,
  constants, boundaries): `velocity`, `advect`, `mixHeat` (mixing + heat exchange + flames,
  fused: each only touches its own cell), `radiation` (the separable box blur, 8 dispatches).
- `gpu/gpuAir.js`: the data stays resident on the GPU. Before a step only what the CPU changed
  since the GPU last saw it goes up: each mirrored array is compared in 4096-cell blocks with a
  shadow of the GPU's copy (the sources the solids put in, the cells heaters, water and
  combustion touched; the geometry when walls change). The velocities are never uploaded (the
  step recomputes them). After the step the fields the CPU logic reads come back with one
  asynchronous `mapAsync`; what the CPU changed while the step was in flight is added on top of
  the GPU's result. Velocities can be read back at a reduced rate (`velocityEvery`).
- **One step late**: `Simulation.step` lets the next thermal step wait (up to 0.2 s of
  simulated time, `MAX_GPU_WAIT`; `advance` ends the frame early) until the previous GPU step
  is back, so the CPU and GPU never own the air at once. The solids see the air as the CPU
  path would; what moves (projectiles, the AI, the renderer) sees it up to one air step later.
  If the GPU is later than that, the CPU takes that step and the GPU's result is dropped.
- `gpu/gpuContext.js`: feature detection (`navigator.gpu`, an adapter, a device with the
  adapter's largest storage buffers); device loss sets the context to lost.
- `gpu/airEmulation.js`: each kernel's math in JS on the same buffers and uniform block;
  `gpu/emulatedDevice.js` a stand-in WebGPU device that runs it, so the whole host side
  (offsets, uploads, dispatch order, blur passes, readback, merge) runs in node.

**In the app**: *Simulation › Grid solvers (air)*: Auto (GPU when available, the default),
CPU, GPU (WebGPU); *Air runs on* shows which runs it and why (e.g. `CPU (no WebGPU here)`,
`GPU (intel gen-12lp …)`), the HUD the GPU round trip and what went up. `?solver=cpu|gpu|auto`
sets it from the link. *Voxel size › Scene voxels* has a *Fine (0.5×)* entry for the GPU (8×
the air cells); the default stays 1×.

**Measured** (node with Dawn, the `webgpu` package, on an Intel UHD (gen-12lp) laptop GPU,
D3D12; the machine was also running other test suites, so absolute times are inflated: compare
within a row). CPU-side cost per air step (submit + merge back), against the CPU solver on the
same state:

| Scene | Air cells | CPU solver | GPU path, CPU-side cost | GPU round trip |
|---|---|---|---|---|
| Camp island | 368 640 | 420 ms | 58 ms (20 submit + 38 merge) | 74 ms |
| Lake house | 365 750 | 684 ms | 82 ms | 113 ms |
| Carrier deck | 275 600 | 331 ms | 79 ms | 88 ms |
| Hallway | 67 830 | 83 ms | 26 ms | 32 ms |
| Hallway, voxels 0.5× | 542 640 | 648 ms | 219 ms | 267 ms |

So the air step's CPU cost drops 3–8×; what is left is scanning the
mirrored arrays for changes and copying the results back, which scales with the grid, not
the fire. On an unloaded machine that is roughly 10–20 ms for a 370 000-cell grid, against
~90 ms for the CPU solver. Whole-step speed-up is smaller (the air was 22–44 % of a step).

**Tests** (`test/gpuAir.test.js`): each kernel's emulation against the CPU step on a burning
hallway and on randomised grids that take every branch (sleeping cells, ceilings, closed
faces, a vacuum's suction, rain, fog, open boundaries); the layout and uniform block
round-trip (and the WGSL struct matches the JS one); the host side end to end on the emulated
device (only changed blocks uploaded, edits made while a step is in flight kept); a whole
simulation with the air on the emulated GPU; backend choice, no WebGPU, failure, device loss,
the wait. With WebGPU in node they also run the real WGSL against the CPU (to f32 tolerance):
`npm i --no-save webgpu` (or `WEBGPU_MODULE=<path to the package>`), then `npm test`;
otherwise those two are skipped.

**Checking it in a browser** (Chrome / Edge 113+ on Windows, macOS, ChromeOS; Firefox 141+ on
Windows; Safari 26):

1. `npm run dev`, open the printed URL with `?scenario=campIsland` (or any scene).
2. Open *Simulation*: *Grid solvers (air)* is *Auto*; *Air runs on* should read `GPU (…)`.
   `CPU (no WebGPU here)` means the browser has no `navigator.gpu` (check
   `chrome://gpu`, *WebGPU: Hardware accelerated*).
3. Light a fire (Tools › Ignite); the smoke and hot gas should rise and spread as on the CPU.
   Switch *Grid solvers* to *CPU* and back: the scene continues without a jump.
4. Compare the FPS / *x real time* figures in the HUD with *CPU* and *GPU* at a high time
   scale (e.g. 20×), and the *Air solver* row (round trip, KB up).
5. *Voxel size › Scene voxels › Fine (0.5×)* rebuilds with 8× the air cells.
6. Opening `chrome://gpucrash` in another tab (it crashes Chrome's GPU process) loses the
   device: *Air runs on*
   turns to `CPU (GPU device lost …)` and the simulation goes on.

**Limitations**: the solid passes (conduction, convection, radiation exchange, combustion,
melting, the state machine of every voxel) stay on the CPU: they walk a sparse list of awake
solids, scatter into the air's sources and drive events, and uploading the voxel temperatures
(millions of voxels) each step would cost more than conduction itself; moving them means
moving pass B with them. Wind hoses and jets (`sim/stirrers.js`) run their steps on the CPU.
The renderer is WebGL (three.js), which can not read WebGPU buffers, so it reads the CPU copy.
The fine-detail patches (`sim/patches.js`) are small and stay on the CPU. The GPU computes
every cell, awake or not (the sleeping-block mask is honoured, so results match); the totals
of smoke and steam count every cell. Finer voxels still cost on the CPU (the solid passes,
activity, `updateDerived`, the change scan grow with the grid).

## The world drawn: smooth, textured surfaces over the voxels

(Round-5 fixes, 2026-12-02: a sward's moisture is not drawn as a wet sheen (`wetFrom` on grass,
render/voxels.js); indoors, under a roof (render/worldSurface.js `roofShare`, render/pbr.js
`PBR_ROOF_GLSL`), the sky's light comes in grey-warm and less of it, the panes left out; a pane's
edge against its wall by the corners' weights alone, not the brick's relief; what glows (lava)
glows from its cracks, its crust dark (`GLOW_CRUST_GLSL`); glacier ice drawn as firn (matt, relaxed
as ground) and pebbles as gravel; the undersea grounds dressed with kelp and sea-grass blades and coral
heads (render/underseaDressing.js) and the camera's murk under a lake's or lagoon's water
(render/submarine.js `cameraWater`, run with or without submarines); the orbit camera kept out of the
sea's surface (render/view.js `keepEyeOutOfSea`); a charge under water draws no fireball or flash
(sim/explosions.js); the snow's mesh reaches the box's edge (render/snow.js); the crag drawn with
the rock's relief and the library's rock (render/climbRock.js `rockRelief`).)

(Round-5 looks seen and fixed, PLAN3 DJ, branch `sceneLook`. Lessons: **what the refraction sees is
whatever is opaque under the water**: the smooth surface meshed the water's own voxels, so every pond
showed its own glossy top for a bed; the water seen through is left out of the surface
(`WorldSurface.waterTop`, as render/voxels.js did), and the sheet's edge is seen through to the bank
(`aIWE`) so its square steps do not stand over the smoothed slope. **A layer by its corners is a
layer by majority**: a pane's glass spread a voxel past its frame along the triangles' diagonals;
for a material that must keep its edges (glass), the triangle's own face voxel decides
(render/mesher.js `fmat`, `paneByFace`). **Spray piled up passes the bloom's threshold**: hundreds
of mist puffs lit at the sun's 1.2 became one glowing blob; the mist is capped at 0.8. A metal
fascia at dusk mirrors the dusk: props meant to read as painted are matt. None of it costs a frame:
a pass over the columns when the voxels change, one over a chunk's triangles as it is meshed, one
texture read a water fragment.)

The voxels stay the simulation; what is drawn over them is a mesh (*Graphics › World surface*:
**smooth**, the default, or **cubes**, the voxels as they are, render/voxels.js).

- **Meshing** (render/mesher.js, render/worldSurface.js): per 16³ chunk, surface nets on the
  voxels' occupancy, the vertex placed by the material. Soil, sand, grass, rock: on a density
  blurred over 5³ voxels, its gradient the normal (terraces become slopes). Masonry, timber,
  roofs: dual contouring with the normals of a 3³ blur, snapped to the axis on a face or a box's
  edge, so walls keep their corners and ridges while a roof's voxel staircase becomes its plane;
  normals split at creases over 35°. A smooth vertex is then moved off its cell onto the blurred
  density's own surface (up to 1.25 voxels: what is left of a terrace is the slope; see *The
  polish*, below). A chunk is meshed again only when the occupancy hash of its
  voxels changes (burnt away, broken, built), nearest the camera first, within the quality's ms
  a frame; the cubes are drawn until the whole surface has been meshed once (not after an edit:
  below). Eight chunks are one draw call (a 32³ batch). Far chunks (beyond the quality's `lodNear`)
  are meshed at 2-voxel samples, overlapping their neighbours by one coarse sample so no crack shows.
- **An edit keeps the surface** (PLAN3 GB): an edit in the editor (an object or a group placed, undo
  and redo, the assistant's apply, a terrain change that builds the scene again) builds the place's
  world again (main.js `load(scene, false)`, which marks the new world `rebuildOf` the old one).
  render/worldSurface.js `carry` keeps the old world's chunks and batches, drawn as they are, and
  compares the two worlds' voxels (`changedColumns`: material, hidden flag, colour, finish, four
  bytes at a time, and the crowns' cover; the dunes' 20 M voxels in tens of ms): only the chunks
  within chunkHash's margin of a changed column are meshed again (`markChunks`), nearest the camera
  first, each batch's old mesh drawn till all its chunks are back; every batch is shaded again from
  the new world and the chunk hashes swept after as a check. `ready` stays: no voxel cubes after an
  edit. A world of another size, or one without `rebuildOf` (a scene opened, a place crossed into),
  is meshed anew as before.
- **The simulation on it**: per vertex, from the voxels round it (render/voxels.js shadeVoxel):
  a colour multiplier of the texture (scorching, soot, wet, foam, paint against the material's
  own colour), char (the char texture blended over it), wetness (a sheen, water in the hollows
  first) and the glow of hot material; the thermal view as it was. Only chunks with an awake block
  (sim/activity.js) are shaded again (the cubes too: render/voxels.js shades only the awake blocks,
  all of them after a rebuild, and uploads only what changed).
- **Materials** (render/pbr.js, render/pbrBake.js): 42 procedural materials (stone ashlar and
  rubble, brick, plaster, planks, beams, bark, soil, grass, sand, wet sand, gravel, cobbles, moss,
  thatch, roof tiles, shingles, iron, steel, glass, cloth, rock, concrete, the water's edge, char,
  ash, clay, rope, net, leather, burlap, straw, wrought iron, algae; for the forest leaf litter,
  needle litter and pine bark; for the city asphalt and paving; for the carrier and the rooms non-skid, painted steel and floor tiles), each a GLSL function of its tile baked once on the GPU into two texture arrays (albedo +
  height; normal + roughness + metalness), sampled triplanar, hex-tiled where the pattern has no
  courses (no repeat shows), with a large-scale variation, and weathered: dirt in crevices (the
  texture's hollows, the mesh's occlusion) and near the ground, moss on what faces up. A triangle
  between materials blends its corners' materials by height. `material(name, opts)` gives the same
  surfaces to modelled meshes (the API is at the top of render/pbr.js). The bake's programs are
  compiled in parallel and its loops kept as loops (the D3D compiler unrolled them into a 27 s
  compile); three (r169, still so in r187) does not make an array render target's mip levels, so pbr.js makes them
  (its uploads set the pixel storage through `renderer.state.pixelStorei`: three caches it since r184).
- **Scanned materials** (render/pbrScans.js, assets/textures/, phase AV): the main layers are
  photo-scanned CC0 sets instead of their procedural functions: rock, stone rubble and ashlar, oak
  and pine bark, leaf and needle litter, soil, grass, sand, wet sand, planks, plaster, brick,
  concrete, asphalt, cobbles, paving, rusty iron, canvas (cloth), burlap, roof tiles, gravel, rope
  (Poly Haven; the rope ambientCG). `scripts/fetch-textures.mjs` fetches them and packs each into
  `albedo.jpg` (1024²), `nh.jpg` (the normal's xy + the height, 1024²) and `arm.jpg` (occlusion,
  roughness, metalness, 512²); `manifest.json` gives each its source, its real size (the tile, in
  metres) and its mean albedo; README.md and LICENSE list the sources (all CC0). 24 sets, 18 MB.
  At the bake one shared program copies a scan into its layer of the arrays instead of compiling
  its procedural one: the albedo matched to the layer's mean colour (a voxel's paint is measured
  against it; 30 % of the scan's own hue kept), the scan's occlusion half in the albedo; the
  runtime's hex tiling and large-scale variation break up the repeat as before. A set missing (no
  file, no server) falls back to the procedural layer; `?scans=0` draws the procedural library
  only, to compare. A layer's `flat` takes a scan's blotches over a few tenths of its tile out, its
  `calm` draws its light and dark in toward its mean with its relief and normal (concrete: flat 1,
  calm 0.6; its scan is a weathered floor's, and on walls and pillars it read as rock in a cave).
- **Finishes** (a prim's `finish`, sim/world.js `setFinish`, render/worldSurface.js): what a
  voxel's surface is drawn as over what it is made of: a concrete wall rendered and painted is
  `finish: 'plaster'` (surveilPost's guarded office, the office block's outer walls where its
  tiles leave them bare); a per-voxel byte made only in a world that uses one.
- **The bake, lazily and cached** (render/pbr.js `pbrWant`, `pbrTick`, `PBR_BAKE`): only the layers
  a scene shows are baked, as they are asked for (`material()` asks for its layer, the voxel
  surface for each chunk's), a few seconds' batch at a time from render/view.js's frame; a layer
  not baked yet shows its mean colour. The copy programs and the scans' images are made and
  fetched at the start, while the scene loads. A procedural layer, once baked, is read back and
  kept in IndexedDB (`fire-pbr`, keyed by the bake's source, the size and the layer's numbers):
  the next load uploads it and compiles nothing. Before: all 39 layers, 78 programs, 60–240 s at
  load on Intel UHD (160 s measured on the dock); now the scanned ones copy in at once and the
  rest come from the cache after the first visit.
- **The forest** (phase AV, tuned on the great forest; any world with trees): the floor under
  the crowns (render/forestFloor.js): each column's crown overhead (its leaf and needle voxels,
  blurred over ~1.5 m) turns the soil and grass drawn there into leaf litter (fallen leaves over
  humus, twigs) or needle litter (whichever crown is over it), in patches with a ragged edge, and
  the rocks' tops there mossy; the grass's tufts and blades are left out where the litter covers
  the ground and shortened at its edge. The world's surface takes the layer per vertex, so the
  height blend joins litter to grass and soil. The bark (render/trees.js) is the library's (the
  oak's furrows, the willow's greyer and finer, the pine's plates: `barkPine`), triplanar on the
  tree's position at rest (the wind does not make it swim), moss and damp up the foot of the
  trunk; the simulation's char puts the char's surface over it (its ridges first) and its heat
  embers in the cracks (in the bloom). The leaf cards: drawn at 512 texels with each leaf shaded
  from its stalk to its tip, its midrib and veins, the ones behind darker (the pine's needles in
  pairs along their twigs); their normals bent out from the crown's middle, so a crown has a sunny
  and a shaded side; the sun through them from behind (after the shadow: only the outer leaves),
  a little wrapped round (both per kind: `leafLook` on render/trees.js's renderer; a pine's dense
  crown, seen from under it, bends less). The bark's segments are 8-sided open tubes (16
  triangles, were 40) and the twigs go from 15 m (were 25 m), inside the crowns where the cards
  hide them. An instance's normal is taken by the inverse transpose for the library's surface (a
  long, thin segment's normal leaned up its length and its side was textured from above). The
  great forest's wide view (Intel UHD, the frame's every pass): 5.4 M triangles a frame on high,
  ultra and medium before, 3.7–4.7 M now; 3.8 M on low, 2.7 M now; the draw calls as they were
  (~560 on high, ~455 on low); the frame time within the noise of a loaded machine (100–200 ms). Its
  first meshing gets 120 ms a frame (was 40): the smooth surface replaced the cubes after ~100 s
  instead of ~180 s at load there.
- **The polish after the great forest** (phase AV):
  - *Trunks* (render/trees.js): close by (within `BARK_ROUND_M`, 8 m, of a batch's bounds) a
    batch's bark is drawn with 16 sides instead of 8, the same instances in the same draw (its
    geometry swapped, `TreeBatch.lodSides`; off on low and lowest: `roundBark`). Each segment tapers
    to the radius of the segment carrying on from its top (`segTapers`, carried per instance in
    `aLeafS`, `BARK_TAPER` in the shader), so a wider segment no longer ends in a step round a
    narrower one. The oak's bark is paler (its ridges lit and greyer on top, the fissures narrow),
    its lichen soft grey-green crusts over the ridges (they were bright dots: noise), its cross
    cracks shallow.
  - *Terraces* (render/mesher.js): a smooth vertex (soil, sand, grass, rock; not masonry, timber,
    roofs) is moved off its cell along the blurred density's gradient onto that density's own
    surface, up to `RELAX` (1.25 voxels): what the cell held as ledges (a staircase of 2-voxel steps
    was 0.43 voxels off its slope, now 0.08) becomes the slope. The margin round a chunk is 5 (was
    4) and its occupancy hash reads 5 round it (was 3), so chunks meshed apart still meet.
  - *Textures on steep faces* (render/pbr.js): on the voxel surface the projections are weighted
    by the face's own normal where the smoothed normal leans far from it (`pbrWN`): what was left
    of a riser, textured from above, stretched into streaks.
  - *The fog banks* (render/weatherZones.js `GroundFogPass`, in render/post.js after the flames and
    before the bloom): a volume from the scene's depth: along each pixel's ray, through each zone
    with fog (its soft outline), thick at the ground and thinning with the height over it (the
    world's ground under it: its columns' tops under the trees, not their crowns; gone above the
    bank's height), broken by slow drifting noise; `fogSteps` steps (12 ultra, 8 high, 6 medium,
    4 low). On (`GROUND_FOG.on`). It was off a while: on high the great forest drew dark and fogged
    all over. Two faults: after the ambient occlusion the pass blends over the frame, and the
    renderer cleared that frame to black first (`autoClear`: the fog was laid over black); and the
    ground map took the columns' tops, the trees' crowns, so the whole forest under the canopy
    stood inside the bank. Now no clear when blending, and the ground is the top under the trees
    (bark, leaves, needles, twigs skipped). It fades with depth and height and
    closes round you as you walk in (the scene's fog round the eye is no longer thickened then).
    With it on, the points it was (cut off flat by the ground and the trunks: a white wall, a
    smear) are drawn only without the post-processing (lowest).
  - *A fire's light and the bloom* (render/view.js `updateFireLight`, render/post.js `softBloom`):
    at the fire's own size (its spread, at least 1.5 m) its light is held to `FIRE_NEAR` (1.5) ×
    the daylight; the bloom takes only what is over its threshold, each pixel's share clamped
    (`BLOOM_CLAMP`, 4): three's pass let a pixel's whole colour through once it was over the
    threshold, so a wall lit just over white bloomed as much as the fire. (Both are described in
    [A fire's light in a big place](#a-fires-light-in-a-big-place).)
  - *Steam* (render/smoke.js `steamDepth`, the particles and render/volume.js alike): a charred
    trunk's few hot voxels, or the river camp's fire, put a white sheet over the whole view in the
    humid river air: at a relative humidity near 1 every trace of vapour the sim spread round
    counted as condensed. Now the visible part is the vapour beyond what the air can still take up,
    the ambient counted as never above 88 %, less a little depth in every cell (a thin trace has
    evaporated into the air): a plume shows near its source and thins out as it spreads. Its
    particles are drawn as wisps: thinned by a drifting noise over the world, each squashed along
    its own angle, a cell of steam never more than about half opaque.
  - *Bark under the canopy* (render/trees.js `BARK_FILL_GLSL`): a trunk's shaded side had only the
    sky's light; light bounced off the ground and through the leaves (the hemisphere's colours,
    so it follows day and night) fills it.
  - *The city* (`?scenario=city`; the streets are concrete voxels by colour, models/cityStreets.js):
    two new layers, `asphalt` (the binder round its aggregate's stones, hairline cracks, patched
    repairs, oil stains) and `paving` (0.5 m slabs, gritty joints, chipped edges, a cracked one,
    old gum, stains); render/worldSurface.js `streetLayer` draws concrete laid dark as asphalt (the
    carriageways, the car parks), pale and warm lying flat at the street's level as paving (the
    pavements, the platforms, the forecourt), soil coloured green as grass (the lawns in the
    blocks); walls, slabs and roofs stay concrete. Glass is dark and part metallic (`m` 0.6): a
    window mirrors the sky instead of being a white blob. Its decals come from its voxels
    (render/decals.js `voxelDecals`: under every window a sill the grime streaks from, over it an
    opening's head for the soot, the eaves' longer run under every wall's top over 3 m), since its
    buildings have no drawn marks as the village's do. None of it is a draw call or a program of
    its own: 39 layers, one shader. Its road markings (render/cityMarks.js) are decals, not voxels
    (the grid is a metre; a line is 12 cm): from the streets the traffic drives by
    (src/city/streets.js, `world.city.S`), the centre line (dashed on a street, double on an
    avenue), the lines between lanes going the same way, the edge lines, a stop line across the
    lanes coming into each junction and a zebra at each crossing; thin quads just over the road (its
    height from the world's columns), one mesh, one draw call, worn white paint (a noise in the
    alpha).
- **The other scenes** (phase AV, after the forest and the city; written and node-tested, not yet
  seen in the browser: the browser time went to the frame-time measurements):
  - *The carrier*: its flight deck (deckSteel) is the `nonSkid` layer, a dark grey coat with grit
    rolled into it, the plates' welded seams under it, tyre streaks and fuel stains, worn paler in
    patches (it was the library's bare, polished steel: a mirror); the painted markings keep their
    voxels' colours (its tint weight 0.9). The island, the bulkheads, deckheads and pipes below are
    `paintedSteel` (2 × 1 m plates, welded seams, rust weeping down from a few points, chipped
    paint: the voxel's colour the paint's), the passageways' decks non-skid, and the hull drawn
    round the slice (render/hull.js) in the same painted steel, its bands' colours from its
    vertices (it was a plain metallic grey).
  - *Finishes without voxels* (models/voxelizer.js mode `'finish'`, with a material only its
    cells): what a surface is drawn as, set over what is there and nothing else (no material, no
    state changed). The furnished house: its brick plastered inside, the ceilings plaster under
    the first floor's boards and the roof slab, an oak floor (`timberPlanks`) in the living room and
    `floorTiles` (glazed 0.3 m tiles in grout) in the kitchen and the hall; the windows' glass in
    the walls left as glass.
  - *The camp*: its doors, water tanks and gate post painted steel.
  - *The armour range*: grass (moist, green) either side of the firing lane in the ground's own
    layer (models/militaryBase.js road, `inGround`: no step, nothing raised into a line of fire),
    the lane itself beaten earth from the firing point to the berm, the meadow round it
    (`view.edge: 'grass'`).
  - *The tank field's tree lines* (render/edgeTrees.js; a scene's `view.edgeTrees`): at metre voxels
    a tree is a few leaf voxels, so trees stand past the field's long sides on its edge ground, in
    clumps with gaps, drawn and never simulated: each kind (oak, birch) grown once in a small world
    of its own at 0.25 m and drawn by render/trees.js, its bark segments and leaf cards copied to
    every spot (turned, scaled about its foot) into one TreeBatch a kind: two draws a kind, four
    with the shadow, whatever their number; the wind and the season as the forest's. Fewer on the
    low tiers (their `cover`).
  - *The city's entrance canopies* (render/cityProps.js): over every block's main entrance on its
    metre grid (where models/cityBuilding.js leaves its voxel slab out), a slab 1.4 m out at 2.8 m
    on two tie rods, a painted fascia: two instanced draws for all of them.
  - *The bake's cache keyed per layer* (render/pbr.js `bakeSourceOf`): the shared code and the
    layer's own function. Three layers added no longer bake the other 39 again on every machine.
- **Light and the frame** (render/view.js, render/post.js): the sky dome (and a dark ground) as
  an environment map (PMREM, made again when the sky changes, at most every 2 s, always the same
  size: no compiles), the hemisphere light turned down by as much; the sun's shadow fitted round
  what the camera looks at, its centre held to whole texels (no shimmer), PCF with the quality's
  radius; then GTAO, the flames and spray (before the bloom, so fire glows), the weather zones' fog banks
  as a volume, bloom (only what is over its threshold, clamped), ACES tone
  mapping, a colour grade (contrast, saturation, warm lights against cool shadows, a vignette) and
  SMAA or FXAA. Passes are switched on and off, never added: a change of quality compiles nothing.
  Outdoors the fog has at least the quality's density (aerial perspective: the far islands paler).
- **Quality** (render/quality.js; *Graphics › Quality*): ultra, high, medium, low, lowest (and
  auto: from high down by the frame time, back up to high; on a software GPU it starts at medium
  and goes no higher). The table at the top of quality.js
  says what each changes: resolution, shadows (map size, softness), AO, bloom, AA, grade, the
  grass blades, texture size, hex tiling, triplanar, LOD distance, meshing budget, haze.

## Quality, close-up detail and voxel size

**Adaptive quality** (View: on by default): when frames are slow (rendering without a
graphics card, in software) the view steps its resolution, ambient occlusion and shadows
down, and back up when there is time to spare; a software renderer is recognised at the
start and begins a step down. Shadows stepped down are only no longer drawn (the lights keep
`castShadow`: *Shader compiles*, below); shadows switched off in the View settings are off for
real. The scanned skulls in the ossuary are used up to ~7 m, the
light procedural ones beyond.

**Fine detail close up** (sim/patches.js, render/patches.js; View: "Fine detail close up"):
a scene at 20 cm voxels cannot hold a candle, a torch's head or the logs of a campfire as they
char. There they are drawn and simulated coarsely; each also carries a description of
itself, and when you come close it gets a small world of its own at fine voxels:

- a candle (within ~3.5 m): 1 cm voxels (5 mm for a candelabra's thin candles), the old
  Candles scene's physics: the wick draws molten wax, the pool forms, wax runs down the side
  and sets. The nearest one within 1.2 m goes finer again (5 mm), its wax and flame carried
  over (resampled), so a drip is a drip and not a stack of cubes;
- a wall torch (within 2.5 m): its head at 1 cm, rags soaked in pitch burning as many wicks
  at once (models/torch.js), the pitch running and dripping; ~1–2 kW, as the coarse torch;
- a campfire that burns (within ~8 m): its logs, kindling and stone ring at a few cm
  (coarser for a big bonfire: at most 100k voxels), started from the coarse fire as it is
  (what has burnt away, what is charred, what burns) and burning on in detail, with flames
  of its own; the coarse pile and its flames are not drawn meanwhile.

Each is drawn as the smooth surface of its own voxels (surface nets, rounded). The coarse air
round it is its surroundings (temperature, oxygen, a draught). A candle's and a torch's patch
gives back what it burns (the coarse flame's heat release, its flame drawn where the patch
burns, as big); a campfire's coarse voxels stay the fire for the scene (its heat, its smoke).
The nearest few run (8; 4 without a graphics card), within a time budget per frame; further
away the coarse one stands in again. A blast nearby blows candles and torches out. The
candelabra's own scanned candles are cut out of the scan and ours stand in its cups.

Costs, per simulated second: a 1 cm candle ~30 ms, a 5 mm one ~65–270 ms, a torch's head
~170 ms, the islet's campfire ~190 ms. The dragon's fire breath has no patch: a jet 10 m long
that moves with the head would need a fine grid along all of it (far more than the scene
itself); what it sets alight burns in the scene's voxels.

**Voxel size** (folder "Voxel size (performance vs detail)", or `&voxel=1.5`, `&detailvoxel=0.7`
in the link): a factor on every scene's (and zone's) own voxel size, one on the close-up
detail's, how many close-up objects run at once, how many candles go finest, and torches and
campfires close up on or off. Coarser is faster (1.5×: about a fifth of the work), finer is
more detailed (half the size: ~16× the work: 8× the voxels, twice the steps).

### Quality tiers: every feature by the hardware

(render/quality.js, render/qualityApply.js; PLAN3 CF.) Graphics › Quality: ultra, high, medium, low,
lowest, or auto; `?quality=` holds a level for the page. Every feature has its numbers per tier, each
better or equal a tier up (test/qualityTiers.test.js): medium and below keep the numbers the features
were tuned to on the integrated GPU; high and ultra get more detail, distance and samples:

- textures (`tex` 1024 on high and ultra, 512 medium, 256 below; `aniso`), the ground's ramp
  (`groundRamp`), hex tiling (`hexGround`);
- figures (`figFar`, `figFull`, `figDetail`, `animRates`), faces (`faceNear`, `faceFar`), creatures
  (`creatureLod`), the city's crowd (`crowdNear`);
- vegetation (`leafNear`, `cover`), the world's edge (`viewReach`);
- water (`oceanSeg`, `sprayNear`, `waterMirror`), shores (`shore`), clouds (`clouds` volume or flat,
  `cloudSteps`, `cloudLight`, `cloudRes`, `cloudShafts`);
- effects (`flameNear`, `smokeSteps`, `beam`, `firefly`), the car's frost, snow, plume and body
  (`frostRes`, `frostTex`, `carSnowSeg`, `plume`, `carBody`), the boards' creak (`creakDetail`,
  `creakVoices`), the mirrors (`SURVEIL_QUALITY`), places kept built (`keepPlaces`).

They are read at run time (quality.js `LIVE`): a switch changes numbers; it compiles and builds
nothing. A texture size down is copied from the bigger arrays' mips, one up is baked in the
background while the old arrays are drawn (render/pbr.js `pbrSwitchPlan`). **Auto** starts by the GPU
(`gpuClass`, `startLevel`: high on a discrete one, medium on an integrated one) and is governed
by render/quality.js `governFrame` (render/view.js `governQuality` feeds it each frame's time):

- it measures the **median** frame time of windows of ~2 s (a hitch, a garbage collection or a
  place's meshing moves a mean, not a median), leaving out the frames that compiled shaders (and a
  second after), those while a place is prebuilt, those behind the loading screen and for 20 s after
  it (the scene settling), the ~2 s after a switch (the switch's own work) and a lone frame
  over 4× the last median;
- three windows over 40 ms (under ~25 fps; the aim is a steady 30) step down; five under 24 ms step
  up, into ultra only under 15 ms for ~16 s;
- **a step down that did not help is undone** (`autoStep`'s judge: two windows after it, the
  frames neither under the slow mark nor 25 % faster) and the levels under it are not tried for 5 minutes: the frame's cost was
  the CPU's (the simulation, three.js's draw submission), which no tier takes away, so the look is
  kept. On the laptop (Intel UHD) the dock, the city and the great forest were ~100–200 ms a frame at
  every tier, lowest barely faster than medium, and auto had gone to the lowest in each;
- a level found too slow right after a climb into it is not tried again for 2 minutes.

Tested in test/qualityGovernor.test.js (spikes, compiles, a GPU-bound and a CPU-bound scene, a
light one, the see-saw).

The cheaper medium and low tiers (phase AV; *Known limits* below for the measurements):

- **small things far off** (render/detailCull.js; `detailPx`, `shadowPx`): on medium a mesh under
  1 pixel across on the screen is not drawn that frame (nor into the water's mirror), one under 3
  casts no shadow into the sun's map; low 1.5 and 4, lowest 2 and 4; high and ultra draw all of it.
  Bounding spheres only (an object's own where render/culling.js gave it one), childless meshes only,
  what is not frustum culled left alone; put back after the frame;
- **the water's planar mirror** (render/waterMirror.js `mirrorDue`; `mirrorEvery`: 1 high and ultra,
  2 medium, 3 low, 4 lowest): the whole scene drawn a second time, kept for a frame or more (its
  texture and matrix together), at once when the eye moves over 0.5 m or turns over 3°;
- **low and lowest nearer**: the full figures (`figFar` 18 and 14 m, medium 23), their animation
  rates, the leaf cards (`leafNear` 14 and 10 m), the ground cover (× 0.75, × 0.5), the flames, the
  smoke's steps (64, 48), the sea's spray, the edge's reach, the mirror's size (0.35, 0.25), the
  ocean's rings. Medium keeps the numbers it was tuned to on the laptop.

What medium and below also leave out for the frame (*Known limits* below): the sun's shadow map is
drawn every other frame (`shadowEvery`; at once when its fit moves by a tenth: a cut; high and ultra
every frame); the frigate's and the shipyard's crews are full figures within the tier's `figFar`
(23 m on medium, 40 on ultra as before; render/frigateCrew.js `crewNear`), their shadows within
twice its `figDetail`, and posed every frame only within 9 m, further by the tier's `animRates`
(`crewEvery`). On every tier: a train's door leaves are drawn merged while its doors are shut
(render/railTrain.js), and a worker's meshing job is gathered over frames within the meshing's
budget (render/worldSurface.js `chunkJobSteps`; a chunk's samples with their margin for the ramps
are ~170 000 voxels, ~800 000 for a coarse one).

## Many people: full figures within a budget, the far crowd instanced

A full figure (operator/rig.js `OperatorFigure`: skinned meshes bound to a skeleton of its own,
its parts and gear, a mixer with an action for every clip, its outfit's pieces) is costly to
build, and a riot of 80 coming near the camera asked for two dozen at once: the page stopped
for that frame. So (render/enemies.js, render/figurePool.js, render/crowdFigures.js):

- **The far people** (the city's residents, its officers, a riot's crowd and riot police beyond
  the people of the world: render/cityLife.js) are **one instanced low-poly human** (a head, a
  torso, two arms, two legs, the feet; ~400 triangles) for all of them. Each instance carries its
  look (`figureLook`: the shirt, the trousers, the skin, what is on the head: hair, a police cap,
  a riot helmet, a rioter's hood; a riot shield on the left arm), taken from the outfit as the
  full figure is dressed (the same sRGB colours, the same height, so the step between the two is
  small), its yaw, and a phase and stride rate: the walk (legs swinging about the hips, arms
  against them, more when he runs) is in the vertex shader, nothing stepped on the CPU. Down
  (knocked down, dead) it lies on its back. Up to 1500 in a city.
- **Full figures within a budget** (`FigurePool`, `FIGURE_BUILD`): at most 3 built a frame, and
  none more once that frame's builds have taken 6 ms (at least one a frame, so it gets on), the
  nearest first. Those still waiting are drawn as the instanced human meanwhile (`standIns`), in
  their outfit and at their size.
- **Pooled**: a person who leaves (out of the detail range, back to the far crowd) gives his
  figure back, hidden; the next one with the same loadout (armed or bare-handed) takes it, made
  over as new (`resetFigure`), before anything is built. One that cannot be made over (its rifle
  dropped) is disposed of.
- **The near figures' level of detail** (`FIGURE_LOD`, by their size on the screen): the full
  meshes within ~6 m (at most `lod.budgets.character`), the 'low' meshes without small gear to
  ~18 m, the animation every 2nd, 4th, 8th frame further off, no shadow when tiny, not drawn out
  of view.
- **Beyond ~25 m the people of a city or a crowd are the far crowd too** (`FIGURE_FAR`, render/
  enemies.js `splitFar`): a person of the world (a resident near the focus, the police, a riot's
  people) further than that is drawn as the instanced human, his full figure given back to the
  pool; soldiers (their rifles, their kit), and anyone held, aboard, burning or luring, stay full.
- Tests: test/crowdDraw.test.js (the far people one instance each in their outfit's colours and
  walk phases; the far figure matching the full one; the build budget, the nearest first; pooled
  figures reused and made over, forgetting the last one they drew); test/drawCalls.test.js (who is
  drawn far, nobody missing, the hysteresis).

## Draw calls: what a frame costs the CPU

On integrated graphics through ANGLE (Intel UHD, D3D11) every draw call costs ~40–70 µs of CPU
(three.js's uniforms and state, the driver), whatever its size: the Fantasy village at street
level was ~3 300 draw calls a frame on the high preset (1 650 on low) and 140 ms, while its world
surface is 21 draws. What drew them, and what draws them now:

- **Trees** (render/trees.js `TreeBatch`): each tree was two draws (bark, leaf cards) and its own
  material; the trees of one kind in a 64 m cell are now one instanced draw for the bark and one
  for the leaves, each instance carrying its tree's foot and height (the wind) and its cards'
  scale. Each tree keeps its own instanced meshes off the scene as the record its shading and
  level of detail write to (and render/pick.js picks on); the batch copies them in only when one
  has changed, writing only what differs (a tree shaded again as it was uploads nothing). Leaf
  detail by distance in steps of √2 (`leafShare`), so a batch is packed again only when a tree
  changes step. A felled tree leaves its batch. Trees are shaded each on its own beat, not all in
  one frame; a place you are not in (render/scenery.js) is shaded once. The great forest seen from
  the village was 650 draws, now ~10.
- **Animals** (render/animals.js `mergeCreature`; render/dogs.js uses it too): a creature was 22–32
  meshes (each part, each part's fur shells). Its parts stay where they are in its hierarchy,
  posed as before, but are bones now (not drawn): one skinned mesh for all its fur (every shell of
  it one instanced draw; each part's fur length, pattern and strands by vertex), one for a bird's
  feathers, one for its plain parts (colours, roughness, glow by vertex), one for the small parts
  given up far off; one skeleton. A cat is 2 draws, a bird 4. Culled by a sphere round the creature
  (the shells were drawn wherever it was); out of view it is neither posed nor its matrices
  updated. Shells by distance: 8, 4, 2 (`SHELL_LOD`); no shadow from mice, from birds beyond 12 m,
  from anything beyond 30 m.
- **Doors** (render/doors.js): a door was ~40 meshes (each plank its own material and texture);
  its parts are merged by material (render/mergeStatic.js `mergeByMaterial`), a plank door's
  planks one material (tones in the vertex colours, the grain in the UVs), and the shut ones are
  drawn together per 96 m cell and kind of material (their colours in the vertices). A door that
  opens, chars or loses its glass leaves its batch (collapsed there) and is drawn by itself; its
  own meshes, kept on a layer no camera draws (`HIDDEN_LAYER`), are what a click finds. The city's
  doors were 6 600 draws a frame at street level on high (with the shadow and the mirror); 42 now.
- **A place you are not in** (render/scenery.js): its props merged by material (all but what
  turns), its trees batched and shaded once, its matrices frozen (its group moved only when its
  offset changes).
- **The ambient occlusion from the scene's own depth** (render/post.js): GTAO drew the whole scene
  a second time for its normals, and as three.js draws the shadow maps in every `render` of a
  scene with lights, the sun's shadow a second time with it. It now reads the depth texture of the
  composer's target the scene was drawn into (the normals reconstructed from it).
- **The water's mirror leaves out what does not show in it** (`view.mirrorSkip`): animals, doors,
  litter, blood, marks, flowers, debris, furniture, windows, what is under the water (sea life,
  dolphins). Never a light: the mirror is drawn with the frame's lights, or three.js looks every
  material's program up again twice a frame.
- **The world surface's shading** (render/worldSurface.js) is no draw call but was the great
  forest's biggest CPU cost: every batch of the surface was shaded again whenever any chunk was
  meshed, and with every block awake (rain on all of it) the whole surface every 60 ms in one
  frame. Now a chunk meshed again has its own batch shaded with it, and a sweep of the awake ones
  goes on over frames within `shadeMs` (3 ms) a frame, where it left off. Trees are shaded from
  their voxels twice a second close by, every 2 s to 80 m, every 5 s beyond, and they and the
  grass upload only what changed (each chunk of grass was uploaded whole twice a second).
- **Matrices** (render/view.js `skipHiddenMatrices`, `lazyMatrices`): three.js composes every
  object's matrix every frame, and an object it composed forces everything below it to be
  multiplied again; the scene and the root (which never move) forced all of it. They, and a
  renderer's group while it stands still, are no longer composed; what is hidden directly in a
  renderer's group (the helicopters', tank's and flights' pools: 1 500 objects in the village,
  none in use; an animal out of view) is not updated at all while hidden, and all of it again the
  frame it is shown. A matrix set by hand must be flagged (`matrixWorldNeedsUpdate`) as three.js
  asks: nothing above it forces it any more.

The view's frame alone (`view.render` and `gl.finish`, 24 frames: median, and the fastest in
brackets; the machine was shared, so the medians wander), at 1280×720 on Intel UHD:

| Scene | draw calls high | ms high | draw calls low | ms low |
| --- | --- | --- | --- | --- |
| Village street (22, 5.2, 8), before | 3 191 | 108 (98) | 857 | 48 (29) |
| Village street, after | 479 | 63 (21) | 300 | 24 (12) |
| City street (a resident's place), before | 7 298 | 162 (132) | 4 332 | 71 (46) |
| City street, after | 315 | 52 (22) | 197 | 24 (13) |
| Great forest (its view), before | 5 408 | 294 (215) | 2 601 | 136 (110) |
| Great forest, after | 636 | 141 (103) | 380 | 50 (35) |

The great forest is now held by its triangles (6 M at high: the leaf cards) and the simulation,
not its draw calls.

Measure with the view's debug hook (`window.__fs.view`): `renderer.info.render.calls` after
`view.render(...)` with `info.autoReset` off, per renderer by wrapping `renderer.renderBufferDirect`
and climbing each drawn object's parents to the view's renderer that owns it.
Tests: test/drawCalls.test.js (a creature merged into a few draws, every skinned vertex where its
part puts it, inside its bounds; the animals drawn for the world's list, shells and shadows by
distance; dogs; trees batched per kind and cell, packed as they change, a felled one alone; doors
merged and batched, one that opens or chars alone; the far people).

## Culling: the frustum per pass, empty pools, and what the world hides (PLAN3 EY)

One module, render/culling.js; render/view.js calls it once before a frame's draws (`culling.update`) and
once after (`culling.finish`). Three things:

**1. Bounds that are right, so three.js's frustum test can be left on.** three tests every drawn object's
bounding sphere against the camera of the pass in hand: the eye's, the sun's shadow camera, a mirror's, the
water's reflection. What broke it was a sphere that was wrong (instances that move, points written every
frame, vertices a shader moves), so ~190 places in src/ switched the test off (`frustumCulled = false`) and
their objects were drawn by every pass, in view or not, with something in them or not. The helper gives an
object a sphere of its own (`o.boundingSphere`, which three reads before the geometry's), so every pass culls
it by its own camera: out of the eye's view it still casts into the sun's map if it stands in the sun's.

| call | for | the sphere |
|---|---|---|
| `cullDynamic(o, { pad, attr })` | a pool written on the CPU: an instanced mesh, points, lines, a ribbon | round what is drawn now: the instances' places (those of no size left out) and the geometry's radius × the largest scale; else the `attr` (default `position`) over the draw range or the instance count; made again only when that buffer was written (its `version`) or the count changed. Nothing in it: an empty sphere, no pass draws it |
| `cullStatic(o, pad)` | a still mesh a shader moves | the geometry's (an instanced mesh's: its instances'), once, + `pad` m (the most the shader moves a vertex) |
| `cullFollow(o, anchor, r, at)` | a skinned thing | r m round `anchor` (an Object3D), every frame |
| `cullSkinned(o, { pad, hair })` | a skinned mesh by its skeleton (PLAN3 FI) | round its bones as they stand (in the mesh's frame), every frame: one look at a skeleton for all the meshes it carries; grown by the skin's reach from the bones that carry it (from the bind pose, once per geometry: the farthest a vertex is from a bone that weighs on it), by `hair: { attr, k }` (a coat's length attribute × k), `pad`, and twice what the pose moved since the last frame. Just made, or shown again by its owner (its bones' matrices are stale): drawn that frame whatever the camera |
| `cullFigure(group)`, `figureCulled(fig, kind)` | a figure drawn outside render/enemies.js (a ship's crew, a boat's, a car's occupants) | every never-culled skinned part under it by `cullSkinned`; `figureCulled` makes him an occludee too (1.4 m round his hips), his parts looked up again now and then |
| `alwaysDrawn(o, why)` | what every pass must draw | none: the test stays off, `userData.alwaysDrawn` says why (the sky's dome, the stars, the moon, the rain round the camera, the sea laid out round the camera, a full-screen pass's quad; since FI the view model on its own layer, the ground dust's slices and the grass fur's patches laid out round the eye, a camera probe, the editor's pixel-sized handles: 26 in all) |

`cullDynamic`'s options (PLAN3 FI): `below` (places under this height are parked, not drawn: left out), `grow`
(× the radius: a shape the shader swells by a share of itself), `quads` (an indexed pool of quads in a row: only
those the draw range holds), a draw range that does not start at 0, and a `pad` its owner changes as it goes
(`o.userData.cullDyn.pad`): **the particles** (render/particles.js) are moved by their vertex shader from where
each began, so their pool's sphere is round those places (`attr: 'a0'`) and its pad is the pool's reach: the
farthest any of them gets in its life by the shader's own motion (m in still air + m per m/s of wind: its
velocity and the air's, its acceleration, its drag), noted as each is spawned (`Pool.reach`), made again when
some die. The same for impacts (the longest streak).

**What a shader moves** gets its rest bounds and the most the shader moves a vertex as the pad: the fur's
shells 1.7 × the hair's length, a web 1.5 m of sway, ground cover 0.6 m, the sand haze the world's height (the
shader lifts the sheet to the ground), a torpedo's track the waves' rise, the kraken's mantle 6 % of itself.
After FI nothing in render/ switches the test off itself: `grep -rn "frustumCulled = false" src` finds the
helpers and 20 lines in operator/ and rig/ (the figure's own parts, culled with him at run time; the Rig's
overlays).

**2. Never-culled things with nothing in them are not drawn** (`skipEmpty`, no bounds needed): an instanced
mesh of count 0, an instanced geometry of none, an empty draw range. Most of the never-culled are pools that
are empty most of the time (brass, tracers, splashes, markers, torpedoes …); each was a program bound and its
uniforms sent by every pass, for nothing, ~60 of them in every scene. The list of the scene's never-culled
leaves is looked up again every second; the empty ones are hidden for the frame and put back after it.

A figure's skinned parts put on after it was made (its kit, a beard, a coat's skirts: operator/rig.js and
kitGear.js make them never culled) are culled with him by the figure's own sphere (render/enemies.js
`cullNewParts`, called twice a second through the occludee's `upkeep`): they were the bulk of what was drawn
out of view (92 skinned meshes in the armoury).

**3. Occlusion by the voxel world.** What stands wholly behind a wall, a floor or a hill as the eye sees it is
left out of the eye's draws. The occluders are the world's voxels themselves, walked on the CPU (sim/raycast.js
`walkCells`, the one walk): no depth read back from the GPU, no frame of latency, nothing reprojected, and a
wall knocked down stops hiding the frame it goes. `occludee(group, { anchor | center, radius, kind, pad,
upkeep })` registers a thing by a sphere (a figure: 1.4 m round his hip bone, grown to hold what he holds, a
pike or a banner; a vehicle: `occludeeOf`, the sphere of its body as built); each frame `occludeRays` rays go
from the eye to points over the sphere's disc (the first to its centre, the rest on a spiral that turns every
frame):

- only a voxel that fills its cell and is not seen through stops a ray (`opaqueVoxel`: stone, brick, concrete,
  soil, sand, planks, steel …; not glass, foliage, a door's voxels, a thin part (`dens` < 1), a mesh's
  stand-in (`F_HIDDEN`), anything falling or liquid), and only where the 3 × 3 voxels of the face the ray came
  in by are all such (`occludingFace`): an opening counts a voxel wider all round, an edge a voxel shorter.
  The occluders are eroded, never the occludee;
- a ray counts only up to the sphere's near side: what is in or behind the thing never hides it;
- hidden only after `occludeHold` (3) frames in a row with every ray stopped (30 points on medium), shown
  again the frame one ray gets through; within 1 m, past `occludeFar`, or with the eye inside a solid: shown;
- its sphere is grown by twice what it moved since the last frame (its matrices are last frame's).

A thing wholly outside the eye's frustum by the same sphere is left out of the eye's draws as a group too
(three tests its meshes one by one: a figure is dozens of nodes to walk).

**The world's surface** (PLAN3 FI; render/worldSurface.js: a draw per batch of 2 × 2 × 2 chunks) is hidden by
box: `occludeeBox(mesh, box)`, `boxHidden`. A look at a batch is its 8 corners (what comes out from behind a
straight edge — a ridge line, a wall's end, a roof's line — shows a corner first: the box's outline as the eye
sees it is convex) and the tier's `occludeChunks` rays more (two in three into the box's volume, evenly over
what the eye sees of it: a room seen through a window; the third to its top face or along an edge), each
counted up to where it enters the box. A shown batch is looked at one frame in eight (and on while every ray
is stopped); hidden after twice the hold of such looks; then every frame, and shown the frame one ray gets
through; never within 3 m of the eye. **Animals** (render/animals.js) and **crews** (render/frigateCrew.js,
boatCrew.js: `figureCulled`) are occludees as figures are.

**The far crowd by camera** (PLAN3 FI; render/crowdFigures.js: one instanced mesh for the city's people, a
battle's far ranks, a ship's far crew): `part()` writes those in the eye's view first (the eye's frustum of
this frame: render/culling.js `EYE`, set by `eyeView` in the view's `beginLod`), the eye's draw takes only
them (`mesh.onBeforeRender`: the count, if the camera is still where they were sorted for; else all), the
sun's map and every other camera all of them.

**Per camera.** Hidden things are switched off only for the draws by the eye's camera
(`Scene.onBeforeRender` knows the camera): the water's mirror, the planar reflections, the probe and any other
camera draw them as before, and the shadow pass of the eye's own draw too (`renderer.shadowMap.render` is
wrapped: it comes after the eye's list is made, the hidden are switched on again before it, their skeletons
brought up to date). Outside the draws nothing is changed: an owner's `visible` is its own.

**The ladder.** `group.userData.occluded` tells the owner: a hidden figure is posed at the tier's slowest
`animRates` step, as one out of view is (render/enemies.js `lodBefore`). The x-ray and echo visions (which see
people through walls) switch the occlusion off.

**Knobs and tools.** render/quality.js: `occludeRays` (14 ultra, 12 high, 10 medium, 8 low and lowest; 0: off),
`occludeChunks` (8, 8, 6, 6, 6 rays a look at a batch besides its corners; 0: no batch hidden), `occludeHold`
(3), `occludeFar` (600 … 250 m). `?cull=debug`: an overlay with what was culled and why (bounds made, by
their bones, and their ms; empty pools skipped; groups out of view; hidden behind the world by kind — figure,
vehicle, animal, crew, chunk — of how many; the world's batches in and out of view, hidden, looked at this
frame; voxels walked, ms);
`fire.view.culling.stats` the same as numbers. `?cull=0`: as before this phase (to measure against);
`?cull=frustum`: no occlusion. `culling.dryRun = true`: everything worked out, nothing hidden (the checks).

**Costs** (the laptop's integrated GPU, 1280 × 720, medium; the sim frozen at the same moment, the culling
switched off and on in the same page; PLAN3 EY has the table): the occlusion walk 0.1–0.7 ms a frame for 6–71
figures; a frame's draw calls −29 … −43 %, its triangles −25 … −44 % in the ten scenes measured, mostly the empty
pools, the pools of instances of no size and the kit out of view no longer drawn by three passes.

**Costs after PLAN3 FI** (the same laptop, medium; its tables are in the phase): the bounds 0.1–0.3 ms a frame
(0.8 ms in fantasy), the occlusion 0.1–0.3 ms where there is little to look at. Every kind of look is within a
frame's budget of voxels walked (`Culling.rayBudget` 25 000 for figures, vehicles and animals, `hidBudget`
12 000 for the hidden batches, `boxBudget` 6 000 for the shown ones: about 0.4–0.7 ms): past it a thing is
shown, never left hidden unlooked at (before the caps a battlefield's 87 hidden batches cost 13 ms a frame, a
valley's herd 3 ms). From the default cameras the second pass changes a frame's calls and triangles by a few
percent at most (the empty pools were EY's gain); the never-culled visible objects fall from 20–94 a scene to
0–16. Walking through the office block and the furnished house the occlusion takes 3–12 % of the triangles
off what the bounds leave, with no pixel different from the frame with all the culling off (`walk.mjs`: 0 of
921 600 at 36 poses; 10 and 3 pixels from the bounds at two poses in wolfValley, not found yet).

**Left** (after PLAN3 FI): 20 lines in operator/rig.js, clothFigure.js, hairGroom.js, kitGear.js and rig/ still
switch the test off themselves (a figure's own parts: culled with him at run time by render/enemies.js or
`cullFigure`; the Rig's overlays); a hidden figure's cloth and hair still step (inside those files; the hook
is `group.userData.occluded`); furniture (nine instanced meshes for a whole world) and props (a church, a
village) are not occludees; mesh occluders (a ship's hull, a vehicle) do not hide anything; interiors have no
cells or portals: a batch seen through a very small opening is found by rays (two in three of
`occludeChunks` a frame over its outline), so one seen by less than a few hundredths of its outline can stay
hidden a few frames; the far crowd is sorted by the eye's frustum, not hidden man by man.

## Shader compiles: lights and shadows fixed from the start

three.js builds each lit material's shader for the lights in the scene: their number and kinds,
and which of them cast shadows. **Adding or removing a light, or changing a light's
`castShadow`, recompiles every lit shader in the scene** (twice over with the post-processing
composer's pass), and the first frame that draws a new material compiles its shader too. On a
graphics card that is a stutter; in software rendering it was 20–40 s with the page standing
still. In a riot it came three times: the figures' flashlights and the flash-bang's light were
added when the first people came near, the adaptive quality turned the sun's shadows off as the
frames slowed (and on again), and the figures' own large shader compiled the frame the first
one came into view. What the view does instead (render/view.js, render/enemies.js,
render/flashlights.js):

- **The lights are there from the start, dark until used**: the flashlight pool's spot lights
  (weapon lights and hand torches) and the flash-bang's point light are made with the figure
  renderer and stay in the scene at intensity 0; an unused flashlight's shadow is not drawn
  (`shadow.autoUpdate` off).
- **Shadows are hidden, not switched off**, when the adaptive quality steps them down
  (`showShadow`: the shadow's intensity 0 and its map no longer updated; `castShadow` kept). Only
  the View setting turns them off for real (once). The torches' shadows (the nearest two) the
  same way.
- **The figures' shaders compiled ahead** (`warmUp`): once the figure assets are loaded (in a
  world with people, or a city whose people will come near), one figure is made off the scene
  and compiled for the screen and for the composer's render target (render/view.js
  `compileAhead`: `renderer.compile` lists its materials' programs, then they are polled every
  10 ms until each is ready, `isReady`, in the background where the browser has
  `KHR_parallel_shader_compile`; not `compileAsync`, which in some browsers never settled), then
  disposed of; the people are drawn as the instanced human until it is done. The wait is capped
  (4 s in `warmUp`): past it the figures compile when first drawn.
- **The rule**: a light or a shadow that may be needed later is created up front and dimmed;
  never add or remove lights, or flip `castShadow`, while playing.
- **Since PLAN3 EA the rule is the light rig's** (render/lightRig.js, [below](#the-light-rig-renderlightrigjs)):
  every dynamic light is a request to its fixed pool; a stand-in's `castShadow` flips freely (it picks a
  shadowed slot or not), the real lights' never do.

## A fire's light in a big place

The fire's light (render/view.js) sits at the flames' weighted centre and is scaled so that a
fire filling a third of its **reach** lights it like daylight. The reach is the scene's size, but
no more than the fire's own spread calls for (6 × its spread + 3 air cells, at least 30 m): in
the city (426 m across) two cars burning in a riot were lit as a fire over the whole of it (a
light 7500 strong) and washed the street out white. A blast's flash scales with the scene up to
60 m the same way.

Close by it is held again: at the fire's own size (its spread, at least 1.5 m) its light is at most
`FIRE_NEAR` (1.5) × the daylight (by night the dark's floor of it). A point light at a small fire's
middle put many times the daylight on what was within a metre of it: a charred trunk's few hot
voxels lit the trunk and the ground round it many times the daylight (the light now 9 where it was
150). The white cloud over the view there is not the light, though: it stays with the light held, and
is the smoke particles' white steam over the hot patch in the humid river air (render/smoke.js;
seen as a grey plume over the fire on 2026-12-10, PLAN3 FP). The bloom
takes only what is over its threshold (a soft knee), each pixel's share clamped (render/post.js
`BLOOM_CLAMP`, 4).

## A steady image under a moving camera

What changed with the camera in skyValley (PLAN3 DK), and the lessons:

- **Anything fitted to the view changes the image as the view moves.** The sun's shadow map was fitted
  round the camera's target at a size following its distance, every frame: the shadows' texels
  changed size continuously (their edges swam) and whatever lay outside the shrinking map lost its
  shadow (lit bright as the camera came down to the ground). Snapping the centre to texels is not
  enough. Cover the whole world when it fits at a fine texel (`shadowFit`: at most 0.16 of a voxel;
  a 160 m valley of 1 m voxels on a 2048 map), else change the size in steps (√2) with room either
  way (grow at once, shrink only when well past a step).
- **Every distance switch needs room either way and must not change what light falls.** The crowns'
  shadow went off at 45 m from the camera (a hard switch with no hysteresis: the ground under the
  trees lit and shaded as the camera passed). A level of detail may thin what is drawn; it should not
  switch off a shadow the eye can see. Now by tier and within the map (`leafShadow`), a tenth further
  before it goes; the crowns' detail steps have the same tenth.
- **A coarse level of detail must keep the surface where it was.** Sampling 2³ voxels as solid if any
  is solid raises the ground by half a voxel on the mean, a whole voxel at worst: at 1 m voxels the far
  hills rose a metre as the detail dropped, buried what lies on the fine ground (snow, grass, water)
  and opened seams (dark ledges, slits of sky) against the fine chunks. Lay the coarse ground on the
  fine ground's height (`snapToGround`), a hair under it so the fine wins where both are drawn.
- **Bounds for what the shader grows.** Batched trees' far cards are 2.5 × their size: their bounding
  sphere had to grow with them, and take every card, not the share drawn when it was made.
- **Draw on what is drawn.** The snow stood on the simulation's own bed (the ground's ramps), the
  drawn ground is smoothed further (a hill's top a metre lower): a height map of the drawn surface
  from above (`drawBed`, the surface's meshes on a layer of their own, one plain draw again only when
  a batch changes) puts it on the ground as seen, at any level of detail.

Costs (headless GPU Chrome on the laptop, skyValley at high, frames ~90-100 ms there): the whole valley
in the sun's map against the fitted map, alternated, no difference over the noise; the snow's bed 1.3 ms
a redraw, only when the surface is built again; `snapToGround` 0.3 ms a coarse chunk (node). See PLAN3 DK.

## One engine: the ground's marks and the dust off it (PLAN3 DT)

The same thing was done in different ways in different scenes (the old TODO's "One engine for all scenes", now [the engine plan](../plans/engine-plan.md#one-engine)),
so a fix in one never reached the others. For the ground's marks and deformation, and for dust and spray,
the audit (2026-12-03) found:

| What | Where it was | Now |
|---|---|---|
| Ruts, berms, the water in them | sim/groundContact.js: a Map of 10 cm cells (depth, berm, water), drawn by render/groundMarks.js as a soft round decal a cell | **sim/groundMarks.js**, the one field (5 cm cells in 3.2 m tiles), drawn as relief |
| A tank's tracks | the same four "wheel" points as a car's (0.64 m wide): two parallel round-decal strips like a bike's, smoothed once and never pressed again | a track's whole run pressed with its grousers, pivot turns tearing it (`trackGround`) |
| A bike's track | four points (0.12 m apart) stamped as two 0.2 m ruts | one line, the tyre's width, its knobs |
| A boat's keel furrow | its own cell loop in groundContact (`furrow`) | `stampStrip` |
| Footprints in mud | sim/mud.js `w.footprints`, a boot sprite decal (mud only) | `footfall` prints on any soft ground (the mud list kept for its own use) |
| Trodden grass | sim/trails.js, a streaked decal per 0.2 m cell turned the way walked: the arena's "odd tracks" | prints (grass laid flat in the sole's shape) and the field's crush; trails.js kept for the guards who follow a trail |
| Grass torn to soil by wheels | groundContact `wearGrass` (a voxel to soil) | kept; the field's crush and the berm's soil colour over it |
| Snow tracks and footprints | sim/snow.js's own field (packed, thinner), render/snow.js | kept as it is (the snow's own work); the marks field skips where snow lies |
| Craters, fissures, scour | sim/groundEdit.js (whole voxel columns) | kept: the large scale; the marks are the fine scale on top |
| Dust off wheels | groundContact `emitDust`: up to 600 round point sprites (`M.dust`), unlit-ish | **sim/groundDust.js**, a volume advected by the air, settling; render/groundDust.js |
| A spinning wheel's roost | spray points (soil, sand, gravel the same as mud) | dry: clods and stones as debris (they fly, land, lie as lumps) and the grit as dust; wet: the mud spray as before |
| A blast's dust | impact.js flakes (`w.debris` dust ring), senses.js `w.dustClouds` (sight and coughing only), render/tankFx.js and render/impactFx.js puffs | the flakes kept, and off dry loose ground a cloud into the volume; senses reads the volume too (a bike's plume makes a man cough); the render-only puffs left |
| Blowing sand | render/sand.js grains and `SandHaze` (PLAN3 DL) | left: the wind's saltation sheet (see Left) |
| A wind hose's dust | render/stirrers.js points | left |

### The ground's marks: sim/groundMarks.js

`w.groundMarks` (made when first needed, kept with the world: plain typed arrays, the save takes it as
it is): `tiles` (a Map of 64 × 64 cells of 5 cm; per cell `dh` the height off the ground as it was, in
0.1 mm, − pressed, + a berm; `water` standing in it; `crush` 0..255 grass laid flat, ground scuffed, a
wet tyre's mark on tarmac; `dust` laid on it; `kind` the ground; `y0` its top), `prints` (each foot,
boot, hoof, paw: place, heading, side, sole, depth, heel, toe, scuff), and the wheels' `spray` and a
boat's `wake` as before.

- **A vehicle** needs nothing of its own: sim/cars.js `groundWork` (every car, SUV, truck, bike and
  tank) presses each wheel's patch over the frame (`stampStrip`: to its Bekker sinkage on fresh ground,
  `add` deeper each pass, `dig` by its spin, the pressed soil heaped in berms beside it by the ground's
  looseness) with its tread (`treadOf(spec)`: `spec.tread`, else a tank's `grouser`, a trail bike's
  `knobby`, a bicycle's, an off-roader's `allTerrain`, a road tyre's `road`); braking hard it ripples
  the rut (braking bumps, growing lap on lap). A tank's track is pressed whole (rear point to front),
  and turning on the spot its ends tear the ground and heap it on the outside of each end's sweep.
- **A walker**: `footfall(w, st, p, dir, dist, dt, { weight, sole, speed, crawl, fight, legs, gauge })`
  each step (sim/simulation.js for every man, walk/walk.js for you, sim/animals.js for the bigger
  beasts on four legs: hooves and paws): a print a stride, left and right, its depth by his weight on
  the sole's area into the ground (Bekker: dry sand ~2.5 cm, firm soil 2 mm, soaked mud several cm;
  grass a crushed print; rock, tarmac, snow none, the snow's own field presses snow), the heel deepest
  walking, the toe running; scuffed and the ground churned where he turns or fights (`fight` 1: the
  arena's swordsmen); a runner on dry sand kicks a little dust.
- **A body**: `stampBody(w, { x, z, yaw, weight, impact })` (sim/thrown.js: a thrown man's landing).
- **Anything else**: `stampStrip(w, o)` (a sledge, a log dragged, a crater's rim) and `addClod`.
- **Read**: `rutAt` (the depth, 15 cm mean: physics), `markAt`, `marksStats`.
- **Weathering**, `stepMarks` once a second (an eighth of the tiles each time): the rain gathers in the
  hollows (off ~3× their area) and soaks away at ~1 mm/h; the rain softens marks in soil and sand over
  hours; dry sand in a wind over 6 m/s is smoothed within minutes (prints too); mud prints fill in over
  half an hour; crushed grass rises over two hours; a wet tyre's mark on tarmac dries in a minute.

Drawn by **render/groundMarks.js**: each tile near the eye a 64² half-float texture on a patch draped
over the drawn ground (its voxel steps on their ramps, `rampAt`); the shader works the relief out per
pixel (the height's slope lit by the sun, its shadow across the rut a few steps towards the sun, the
inside of a deep rut darker, lumps of worked soil), darkens the pressed damp soil, lightens the loose
heaped soil, lays grass flat or tears it to soil, drowns the relief in standing water, pales where dust
lies, and **multiplies the ground under it by that** (the ground's own texture shows through: no painted
strip). Prints: an instance each, the sole's shape worked out in the shader (a boot's chevron lugs, a
shoe's, a bare foot's toes and arch, a hoof's rim and frog, a paw's pads; mirrored left and right; the
rim pushed up round it; smeared where he turned), lit the same way.

| Level | Field drawn to | Tiles at most | Prints at most | Sun-shadow steps | Clods of worked soil |
|---|---|---|---|---|---|
| ultra | 75 m | 240 | 4000 | 6 | yes |
| high | 55 m | 160 | 3000 | 5 | yes |
| medium | 40 m | 100 | 1800 | 4 | yes |
| low | 28 m | 56 | 900 | 2 | no |
| lowest | 18 m | 28 | 350 | 0 | no |

### The dust off the ground: sim/groundDust.js

`w.groundDust`: a box of cells kept round the eye (`setDustFocus`, render/view.js each frame), its size by
the tier (`setDustTier`): per cell the dust's density (kg/m³) and its colour (the ground's, paler).
Stepped 5 to 12 times a second by the tier, over the live part only: carried by the air there (sim/airAt.js: the
weather's wind with its log profile, or the air grid's own velocity where it is stirred: a rotor's
wash, a fire's draught), settling at 6 cm/s (the hanging fraction), the coarser grains falling out over ~10 s, mixed by the
surface layer's eddies; what reaches the ground is laid on the marked ground (`addDust`), what
leaves the box is let go. Its optical depth 600 m²/kg (mineral dust).

- **Raise dust**: `raiseDust(w, p, kg, { color, v, r })`. The wheels do it (groundContact `deform`: dry
  soil, gravel, sand, ash, by speed, slide and spin; a tank ×4, a bike ×1.6), a blast on dry loose
  ground (sim/impact.js), a runner on dry sand (footfall), a clod landing hard.
- **A roost**: `roost(w, { x, y, z, fx, fz, v, m3, color, kind })`: clods and stones as debris (sim/
  vessels.js flies them with their own little drag; landed, `addClod` leaves a lump), the grit as dust.
- `dustAt(w, p)` (sim/senses.js: a man in a plume's dust), `dustStats(w)`.

Drawn by **render/groundDust.js** as slices across the view over the box's live part (each depth-tested
against the scene: a bike in its own cloud is in it), the density and colour in a 3D texture, the
sunlight reaching each cell through the dust towards the sun marched on the CPU (its self-shadow), per
pixel a tiling noise texture drifting with the wind eroding the cells into wisps, faded at the box's walls, forward scattering (a plume against
the sun glows), the sky's light; jittered through each slab (grain, not bands).

| Level | Cell | Box (cells) | Box (m) | Steps/s | Slices | Sun steps | Uploads/s |
|---|---|---|---|---|---|---|---|
| ultra | 0.5 m | 88 × 22 × 88 | 44 × 11 × 44 | 12 | 48 | 16 | 15 |
| high | 0.6 m | 72 × 19 × 72 | 43 × 11 × 43 | 10 | 32 | 12 | 12 |
| medium | 0.75 m | 50 × 15 × 50 | 38 × 11 × 38 | 8 | 22 | 10 | 10 |
| low | 0.9 m | 38 × 12 × 38 | 34 × 11 × 34 | 6 | 14 | 6 | 6 |
| lowest | 1.2 m | 24 × 9 × 24 | 29 × 11 × 29 | 5 | 8 | 4 | 5 |

### Costs

Node (the laptop, profiled and timed): the marks' presses and lookups ~0.4 % of a motocross step (three
bikes) and ~2 % of an armourRange step (the two tanks' whole tracks pressed each frame they move); their
weathering under 0.3 %. The dust's step over its live part (a 20 m plume, `bench`): lowest 1.8 ms × 5 a
second, low 1.7 ms × 6, medium 2.2 ms × 8, high 4.3 ms × 10, ultra 6.5 ms × 12 (9, 10, 18, 43, 78 ms a
second); nothing while no dust is up (no box is made until dust is first raised). The renderers' CPU in
node (motocross at high, three bikes, 25 s): the marks 0.4 ms a frame on average (12 ms the frame a
batch of new tiles is draped), the dust's upload and sun march 0.8 ms.

Headless GPU Chrome on the laptop at high (frames 100–180 ms there whatever is drawn; the load 3–5 min):
motocross 100–115 ms a frame after against 150 ms before, armourRange 133 against 133, suvTrack 183 after
(noise-bound: no slower). Measured in the page: the marks' renderer 1.9–2.9 ms of CPU a frame (100–160
tiles drawn, at most 3 texture uploads), the dust's 2.0–2.7 ms (32 slices), the dust's step 2–8 ms (10 a
second at high). The first round drew 52 slices with a hashed 3D noise per pixel and uploaded 8 tiles a
frame: the page crawled (a capture that never got past its first scene); now a 32³ noise texture, 32
slices, 3 uploads.

**Left**: the dust round a slow or spinning bike still reads as a puff round it more than a plume trailing
behind (the trail thins fast: more of it should hang and be carried); the ground itself is not displaced (the marks are relief in the shading and a sun shadow, the
silhouette of a deep rut or a berm is still the flat ground's); dust laid where no mark is (only on the
field's tiles: the tracks, the paths); the blowing sand's haze (render/sand.js `SandHaze`), a wind hose's
dust (render/stirrers.js), the tank's muzzle and impact puffs (render/tankFx.js) and the bullets' dust
(render/impactFx.js) are still their own; snow keeps its own field (render/snow.js) and the prints in it
are its cells; a wet road's spray and the water's (the sea, puddles) are the water's (another branch).

## Hanging cloth drawn (PLAN3 EX)

render/hangingCloth.js `ClothSheets` (owned by render/ropes.js, which hands it every cloth of `world.lines`;
`ropes.update(camera, { wind, t })`, `ropes.setTier(preset.hangCloth)`). The simulation and what is hung:
[physics-and-sound.md "Cloth cut, torn and drawn aside"](physics-and-sound.md#cloth-cut-torn-and-drawn-aside-plan3-ex).

- **The sheet**: one mesh a cloth (its grid's points; `mat('fabric' | 'canvas' | 'leather' | 'plastic', …)`,
  two-sided). Whole cells as two triangles. A cell a cut or a tear went through is drawn as what is left of it
  (`cellSides`): with its left and right sides, two halves each hanging from its side, their free edge carried
  on by the cloth beside it (a point half a cell out along the line from the neighbour: so a slit has no width
  until it is pulled open); with two sides that meet, a corner; with one, a flap; with three, whole (a nick).
  Burnt cells are gone. A cloth cut to an outline (a gable, a swallowtail) draws the cells its edge crosses as
  their corner (a slope, not stairs); a strip curtain's strips, cut so by their maker, meet without a gap and
  fray nothing. A cut's free edge is set back by 0–5 % of a cell at each point (clean), a tear's by 0–34 %
  (ragged).
- **Loose threads** (within the tier's `fray` m: 14 / 9 / 6 / 3 / 0): one a free edge point of a cut, three of a
  tear (2–7 cm, hanging), as line segments in the cloth's colour, lighter; 900 a cloth at most.
- **Holes**: a round's hole is two small marks (either side of the cloth) with a dark middle and broken threads
  at its rim, placed in its cell each frame (the tier's `holes` a cloth: 48 / 32 / 24 / 12 / 6).
- **Looks** (`N.look.kind`): plain (a weave drawn once: over-and-under crossings, slubs; its relief a normal
  map), stripes / bands (a period a texture, in metres), a banner's device and hem, a flag's design, canvas, a
  tarpaulin (matte plastic), strips (clear PVC: transparent, no shadow), beads (an instanced bead a point, two
  colours down each strand). Silk, nylon, polyester, PVC and leather smoother; wet darker.
- **By distance** (`N.lod`): `sim`: its points as they are when it moved (not uploaded again while it rests),
  its normals every `normals`-th frame (1 / 1 / 2 / 3 / 4); `sway`: moved along its normals by the wind's speed
  (up to 7 cm), more the farther from where it is held (the hops to its nearest pin, worked out when it is
  rebuilt), every other frame; `still`: uploaded once.
- **Its hardware**: the rings it hangs by and the stakes it is pegged with, instanced (placed again only when
  they moved); the pegs of the wash as before.
- **Bounds**: each sheet's bounding sphere and box are its net's (`boxOf`), kept as it moves (the meshes are
  still `frustumCulled = false`, as the lines').

**In the browser** (headless GPU Chrome on the laptop; `%TEMP%/claude/clothCut-work/cap2.mjs`, `loadcheck.mjs`, shots in
`shots/`; four runs of the showcase, what each showed fixed before the next): `?scenario=clothMarket` ready in 39–56 s
(166 s the first, cold), no page errors. On high from the scene's camera (24 cloths, 18 000 triangles): 9 cloths
simulated (3 600 points), 15 swaying; the lines' step 2.5–3.0 ms (2.6–2.8 steps a frame at the page's 75–90 ms frames
there: the headless laptop, the scene's people and shadows), render/hangingCloth.js 1.4–2.0 ms of CPU a frame (11–17
sheets uploaded, their normals). From 60 m (all swaying) 1.0 ms a step and 1.0 ms a frame; from 190 m (all still)
0.13 ms and 0.4 ms (nothing uploaded). By tier from the scene's camera: ultra 4.1 ms a step and 1.7 ms a frame (10
simulated, 4 900 points); medium 2.2 ms and 1.5 ms (3 simulated, 21 swaying); lowest 0.55 ms and 0.7 ms (1 simulated,
19 swaying, 4 still; the page's frame 31 ms). The first run's 4.5–8 ms a step on high (and the step's time overrun
by the cloths a man stood by) is what the tier's rate, the stricter share of the step's time and the bounded touch
were for. The shots: the market (market-overview, market-lowest), a banner and the flag in the breeze and at 8 m/s
(banner-wind, banner-wind-strong, flag-wind, flag-wind-strong: limp in the first run, the air grid's wind being slack
there), a man's left hand drawing the street's curtain aside and the curtain left gathered on its rail
(curtain-drawing, curtain-parted, curtain-left-gathered: drawn 1.00), the soldier slitting the tent's gable with his
knife and the slit after (tent-cutting, tent-cut-through, tent-slit-after, tent-slit-close: 33 threads), a silk banner
hauled till it rips and its ragged edge with its loose threads (tear-pulling, frayed-tear, frayed-tear-close,
frayed-tear-still: 43 threads torn, 136 loose threads drawn; it stretched to twice its length and never ripped until
`tearBetween`), a round's hole (round-holes: seven in the first run's), near, far and very far (lod-near, lod-far,
lod-very-far). `?scenario=windowEntry` ready in 24–42 s and `?scenario=dunes` in 27–56 s, no page errors.

## Dust, sand and snow settled on things (PLAN3 EW)

One settled layer for every scene, on top of the ground's dust above: what lies on every surface that faces up, how it
is moved, and how it is drawn by distance.

**sim/dustLayer.js** — `w.dustLayer` = `{ patches, cover, puffs, … }`. A **patch** is a heightfield over the voxels' tops
in an area (between two heights: the floor, the steps, the dais, an altar's top all in one), per cell the top it lies
on (`base`, NaN where none), its thickness `t` in mm, `open` (under the sky) and `still` (sheltered: walls round it at its
height make the corners hold more, an open one less). Kinds (`LAYER_KINDS`): dust (500 kg/m³ loose, hides what is
under it at ~0.12 mm, moves at 0.9 m/s over it), sand (4.5 m/s), snow (3.2 m/s, melts). Its grid is the tier's cell.

```js
addDustCover(w, { min: [x0, z0], max: [x1, z1], y0, y1, mm: 2.4, kind: 'dust', color, rate /* mm a year */, under: [{ label, min, max }] });
setSettleCover(w, { kind: 'dust', amount: 0.75, color });   // the scene's baked cover
gustDust(w, { p, dir, speed: 16, r0: 0.012, reach: 1.2, dt });   // a jet of air: a breath, a fan, a draught
wipeDust(w, p, dir, { r: 0.07, len: 0.3, cloth });              // a hand or a cloth
stepOnDust(w, x, y, z, yaw, speed);                              // a foot (sim/groundMarks.js footfall calls it)
blastDustLayer(w, p, E);                                         // a blast's wind (sim/blast.js calls it)
depositLayer(w, x, y, z, mm, half);                              // settling out of the air (sim/groundDust.js calls it)
dustRay(w, o, d, reach); layerAt(w, x, y, z); uncovered(patch, k); dustLayerStats(w);
```

- **What moves it**: air faster than the kind's lift speed over a cell takes it off at a rate by how much faster (a
  film of 8 µm always stays): the fines (a few per cent: more the faster) lifted into the shared dust volume
  (`raiseDust`, by bins of half a metre) and queued as `puffs` for the particles, the rest carried a few centimetres
  down the flow and laid again: against a step up or a wall it piles, off an edge it falls to the foot of it. The wind
  and the air grid's draughts over a patch (sim/wind.js `windAt` at nine points, twice a second; under the sky the
  weather's at least), a breath (a round jet: `u = U0 · 6 r0 / x` past six radii, spreading 0.11 x; the player's
  ~16 m/s through 1.2 cm lips moves dust ~0.7 m off), a blast (its wind by the scaled distance: ~18 m/s a metre off a
  grenade), a foot (the sole's ellipse pressed to 40 %, pushed to its rim, a puff off it, more running), a hand (the
  stroke bare, a ridge at its end). Rain washes what is under the sky; snow falls on an open snow patch and melts in
  the warm; a pile steeper than the kind's repose slides. A jet sways the webs in it and thins fresh light snow of
  the shared snow field (sim/snow.js).
- **What settles**: the patch's own rate (mm a year, laid every few seconds: centuries of it are its laid thickness),
  and whatever the shared dust volume lays where it lies (`depositLayer`): a cloud blown off the altar settles back on
  it and round it. The dust volume now finds the floor under a roof, a vault or the rock over a crypt (the highest top
  under the eye, or under where the dust was raised) instead of the column's top: a crypt's dust stays in the crypt.
- **What it hides** (`under`): the share uncovered (cells thinner than 0.7 of the opaque thickness); at half, a
  `dustRevealed` event (the HUD: "A treasure map shows under the dust"; the walk says it once).
- **The models' covers** (`dustCovers`, `settle` in a model's build: models/dustyAltar.js) are queued by
  models/voxelizer.js and laid when the world is whole (`layPending`).

**Drawn by distance** (render/dustLayer.js, render/settleCover.js):

- **Live, close up**: within the tier's `near` a patch is one draw: strips of quads over its cells' tops (a step's
  riser left bare: the voxels' own face), each vertex lifted by the thickness there × 3.5 (a wiped edge is a step you
  see), its normal from the thickness's slope (lit as it leans), its opacity `1 − e^(−t / opaque)` with a grain of its
  own (a cleared spot shows the stone or the map under it, the thinning round it the stone's colour coming through).
  The thickness is a byte a cell (√ coded to 8 mm) uploaded when the patch changed. Over the last quarter of `near`
  it fades out.
- **Baked, far off**: a mask in the shared patches of the material library (render/materials.js: the option `settle`,
  default 1; 0 for glass, a mirror, a screen and what glows) and the PBR library (render/pbr.js: the voxels' surface
  and the textured meshes), one set of uniforms (`SETTLE_UNIFORMS`, `setSettleUniforms`) for all: the cover's colour
  and amount on what faces up (a film on steep faces, none under), its grain; within the nearest four patches' areas
  the voxels take the patch's own mean cover, and none under its live layer. A scene that asks (`fromSnow`) has the
  shared snow's cover (sim/snow.js `totals`) on what stands out in it (× a material's `rain`); the voxels' snow stays
  the snow field's own. Not by default: a car's snow is sim/carWinter.js's (its warm bonnet).
- **The cloud**: the puffs as the shared particles' dust (a few a puff, 3.5 cm growing ×7, 3–6.5 s), the rest in the
  shared dust volume (render/groundDust.js, the media pass: lit by the torches' fire light and a torch's spot); the
  beams' scatter (render/lightBeams.js `beamScatter` dust) from the dust in the air at and ahead of the eye.

| Level | Cell | Steps/s | Live within | Cells a patch at most | Puff particles a frame |
|---|---|---|---|---|---|
| ultra | 2 cm | 20 | 14 m | 160 000 | 60 |
| high | 2.5 cm | 15 | 10 m | 100 000 | 40 |
| medium | 3.5 cm | 12 | 7 m | 50 000 | 24 |
| low | 5 cm | 8 | 4.5 m | 20 000 | 12 |
| lowest | 8 cm | 5 | 2.5 m | 6 000 | 6 |

**Costs** (node, the laptop, test/dustLayer.test.js: a 5.6 m room with a block, one patch): a step (still air, no
rain: the settling every 5 s, the reveal) 0.01–0.6 ms; a breath's frame (its cone's cells) 0.06 ms on lowest
(4 800 cells), 0.12–0.65 on medium (25 000), 0.5–1.2 on high and ultra (49 000–77 000). The catacomb scene's two
patches: 12 000 + 8 700 cells on medium, a step 0.17 ms. 
**In the browser** (headless GPU Chrome on the laptop, medium; `%TEMP%/claude/dustLayer-work/cap.mjs`, `cap2.mjs`,
shots in `shots/`): `?scenario=catacombAltar` ready in 17–51 s, no page errors; the two patches live (77 000
vertices, one draw each), render/dustLayer.js 0.3–0.9 ms of CPU a frame (2 ms the frame a breath's uploads come), a
breath's frame 0.4–1.8 ms, the step 0.07–0.5 ms; the page's frames 535 ms median there (the headless laptop: the
crypt's torches and the media pass, not the layer). The dust on the altar (a-1-dust-on-altar), a breath and its
cloud in the torch's beam (c-2-breath, c-3-cloud-in-beam), nine breaths and the map 47 % shown, the event said
(c-5-map-blown-clear; the hand's strokes: a-5-map-revealed), a web torn by the candle stand (a-6-web-torn), the crypt
from the gallery baked and live (a-7-far-baked, a-8-far-live: the same look, the hand-over unseen).
`?scenario=windowEntry` ready in 23–101 s and `?scenario=dunes` in 36–39 s, no page errors.

## The renderer core: one lifecycle, one light rig, chained shader patches (PLAN3 EA)

### The renderers' lifecycle (render/rendererSet.js)

The view makes ~100 renderers. Each is registered once (render/view.js `registerRenderers`) in a
`RendererSet`, in the order a scene change sets them:

```js
const R = new RendererSet();
R.add('lamps', lampRenderer);                         // { setWorld(w)?, update(...)?, clear()?, dispose()? }
R.add('shoreR', stub, { setWorld: (w) => ... });      // a step of its own, in its place (made when first needed)
R.setWorld(world);   // a scene change: each in its order: setWorld(w), or clear() for one re-pointed in its update
R.dispose();         // the view gone (View.dispose): each one's dispose(), the last added first
```

The renderers the view makes and does not list by name are found by `renderersOf(view)` (its fields
with update, setWorld or dispose) and added after the ordered ones: a renderer added to the view is in
the set without a line in `setWorld`. A creature renderer re-pointed through its `update(world, …)`
(apes, monkeys, the kraken, the sea's life, the breath, the cars' winter) is `clear()`ed on the change:
the last scene's figures no longer wait for an update that never comes where the new scene has none.

**What a world built is freed in one place, whoever built it.** `View.setWorld` lists what the scenes
draw before the change (`gpuOf([scene, overlay])`: geometries, materials, textures, instanced and
skinned meshes) and, once the new world is built, `sweepGpu` disposes what was drawn and is no longer
in the graph: the geometries, the textures (never a render target's, a copy of the frame's or one
marked `userData.keepGpu`) and the meshes' own buffers (instance matrices, bone textures). three sends
a freed thing again when it is drawn again, so a renderer that keeps a pool off the scene and shows it
later still works. Materials are left (`{ materials: true }` frees them too): a material's program is
shared by every material of its kind, a freed one is compiled again the next scene that draws its kind
(seconds on D3D), and a material's own GPU memory is small. The view's last sweep: `view.lastSweep`.

A renderer that holds more than the graph shows (render targets, listeners, timers) keeps them in an
`Owned`: `own(x)`, `listen(target, type, fn)`, `every(ms, fn)`, `free()`. `freeGeometry(obj)` frees an
object's geometries (its shared materials left) and takes it off its parent: the lamps', catapults',
trains' and torches' `setWorld` now let their last world's parts go (the lamps' heads, lenses and alarm
boxes share their geometry and materials: made once, not per lamp per scene).

The simulation: `Simulation.dispose()` releases its air's GPU buffers; main.js `load()` disposes the
last simulation and every place's simulation kept built (`zoneSims`, which a scene without places
kept for the session). The editor's timers and its panels' are the editor's `life` (an `Owned`;
`editor.dispose()`), the page's own (`pageTimers`) stopped by the page's teardown.

Measured in PLAN3 EA (headless GPU Chrome, medium, rainyYard → ten scenes → rainyYard): geometries 1115 → 452 (245 at
the start), programs 218 → 185 (91), JS heap after a GC 1191 → 896 MB (202): better, not yet back to the
start (caches that fill once, and what is kept off the graph); the table in PLAN3 EA.

### The light rig (render/lightRig.js)

three.js compiles a lit material's program for the number of lights in the scene: a light added
after the first frame (a lamp pool the first time a world had lamps, a climbing gym's lamps, a lantern,
a gun's flash) compiled every lit shader again. The rig makes the real lights once, a fixed number
per kind, kept in the scene from the start and dark when unused, and gives them each frame to what asks:

```js
const rig = new LightRig(scene, camera, { space: root, counts: presetOf(level).lights });
rig.setBudget(preset.lights);    // a tier: how many of them it uses (never more made)
// a stand-in where a light was: three's fields (position in its parent, color, intensity, distance,
// decay, visible, castShadow, shadow.bias…, a spot's target, angle, penumbra); not a light to three
const l = new RigPointLight(0xffb468, 0, 22, 1.6);   // or new RigSpotLight(color, I, dist, angle, penumbra, decay)
l.priority = 2;                  // ranks it (default 1)
group.add(l);                    // a standing request while it is in the scene, shown, and bright
// a one-off (pos in the rig's space: the world's coordinates; ttl s, 0 this frame; fade to nothing over it;
// a key replaces the last of that key):
requestLight({ pos, color, intensity, range, kind: 'point', ttl: 0.08, fade: true, key: 'muzzle' });
rig.stats();                     // { point: { slots, used }, spot: …, sources, requests, dropped }
```

Each frame, at the first draw by the eye's camera (the scene's `onBeforeRender`: after three has
composed the matrices, before it gathers the lights; the water's mirror and the security cameras draw
with the frame's lights), the requests are ranked by priority, then by nearness against their reach
(1 / (1 + (d / reach)²)); a light farther than its reach and 150 m is not given one. The shadow casters
get the shadowed slots first (a few per kind, `pointShadows`, `spotShadows`; a non-caster may take a
shadowed slot no caster needs, its shadow dark), a light keeps the slot it had (no shadow map drawn
again, no jump), the rest are dropped (`stats().dropped`): the stand-in pools of light on the ground
(render/lamps.js, render/flashlights.js) still show those. A stand-in under a hidden group is not lit
(three's `updateMatrixWorld` marks the stand-ins drawn this frame; one hidden by `lazyMatrices` is not).

Per tier (render/quality.js presets' `lights`): ultra and high 12 point and 8 spot lights (2 and 3 of
them with shadows), medium 10 and 6 (2, 2), low 8 and 4 (0, 1), lowest 6 and 3 (0, 1); made at the
start tier's counts. Every dynamic light of render/, walk/ and intro/ is a stand-in now (the fire's
light, the torches, the flash of a blast, the lamps' and flashlights' pools, the gym's and the camp's
lamps, the frigate's lantern, the muzzle flashes of the guns, the tank, the walk's view model, the
dragon's and phoenix's fire, the spells, the flares, the intro's shot light); a test fails on a
`new THREE.PointLight`/`SpotLight` there. ~~The editor's stages (rig/) keep their own.~~ Since PLAN3 EJ none
anywhere in src/ (test/editorStages.test.js): the editor's one stage (render/stage.js) has a rig of its own,
moved from scene to scene (`hook: false`, `retarget(scene, camera)`; [editor-and-tools.md](editor-and-tools.md#the-editors-one-stage-srcrenderstagejs-plan3-ej)),
and the vehicles' flashes and glows (rig/tankMesh.js, rocketTruckMesh.js, vehicleMeshes.js, vehicles.js) are stand-ins.

### Shader patches chained (render/shaderPatch.js)

```js
patchShader(material, 'name', (shader, renderer) => { ... });   // `this` the material, as onBeforeCompile
patchesOf(material);                                              // ['library', 'snow', ...]
```

`material.onBeforeCompile = fn` replaced the patch a material had (the library's triplanar lost under
a wetness patch). Every patch goes through `patchShader` now (a test fails on `onBeforeCompile =`):
the material's patches run in the order added (a patch of the same name replaced, not run twice), and
its `customProgramCacheKey` is the material's own (given before or after) and its patches' names and
sources (a short hash): a program for each set of patches, shared by the materials that have the same.

### One quality table

The tier tables that lived in their modules (APE_TIERS, MONKEY_TIERS, FISH_TIERS, SKY_TIERS,
MARKS_TIERS, DUST_DRAW, DUST_TIERS, COMMAND_WALL, BRASS_CAP, MAG_CAP; FX_TIERS) are sections of
render/quality.js's presets (`TIER_SECTIONS`: `preset.apes`, `preset.marks`, `preset.dust`, …): one
setting drives them all; the modules' names are kept as views of them (`APE_TIERS = tiersOf('apes')`).
`preset.debris` (PLAN3 FA; sim/crush.js `DEBRIS_TIERS`, `setDebrisTier`): what a ram breaks out (a car, a
tank, the dragon): `chunks` rigid lumps at once (120, 90, 60, 36, 20; past it the rest of a blow falls as
flying voxels) and `perRam` voxels a blow breaks (320, 240, 160, 100, 60; the rest of its energy cracks
what is left).
`preset.treeDetail` (PLAN3 FJ; sim/treeDetail.js `TREE_DETAIL_TIERS`, render/barkLook.js `setBarkTier`,
render/treeDetail.js `setTier`): a tree's ladder by distance: `bark` m within which its kind's bark, moss,
lichen and wet are in the material (70 / 50 / 32 / 16 / 0; the chunk skipped past it), `close` m within which
the nearest `trees` trees carry their growths (30 / 22 / 14 / 8 / 0 m; 28 / 16 / 8 / 4 / 0 trees), `ivy` and
`litter` the most leaves a tree, `ants` a trail and `antNear` m they are drawn within, `shadows` whether the
growths cast. The lowest tier has none of it. [world-and-places.md "Trees close up"](world-and-places.md#trees-close-up-plan3-fj).

`preset.insects` (PLAN3 FC; sim/insects.js `INSECT_TIERS`, w.insectTier set by the view each frame;
render/insects.js `setTier`): `bees` and `flies` at once (360/480 … 30/45), `near` m drawn whole with
beating wings (9, 6, 4, 2.5, 0), `mid` m a speck (45 … 10), `far` m a faint shimmer of every
`shimmer`-th past it (90, 70, 45; none on low and lowest), `sim` m from the eye within which a colony
or a host has any out (120 … 30), `hz` their steps a second (30 … 10).

## One material library (PLAN3 EI)

Every lit surface made by hand (props, vehicles, buildings, ships, weapons, furniture) takes its material from
render/materials.js by what it is made of. The same stuff then looks the same everywhere, takes the rain, dirt and wear
the same way, and costs one material per set of options rather than one per mesh:

```js
import { mat, matUnique } from './render/materials.js';
mat('wood');                                          // shared and cached: every caller with the same options gets this one
mat('paint', { color: 0x2b4a6b, wear: 0.4 });         // painted steel, chipped down to the metal
mat('glass', { opacity: 0.3, side: THREE.DoubleSide });
mat('ceramic', { emissive: 0xfff2d0, emissiveIntensity: 2 });   // a lamp's lens
matUnique('paint', { color });                        // one of its own, for a material changed later (same program)
```

- **The kinds** (`MATERIAL_KINDS`): wood, woodDark, woodPale, varnish; steel, iron, gunmetal, rust, brass, bronze,
  copper, gold, silver, pewter, aluminium, chrome; stone, rock, brick, concrete, plaster, terracotta; ceramic, glass;
  plastic, plasticMatte, rubber, paint, carPaint (clearcoat), screen; fabric, canvas, leather, rope, straw, paper; bone,
  organic, foliage, soot. Skin is the figures' own. Each kind has a base colour, roughness and metalness in physical
  ranges (a test checks them), the PBR library layer that textures it (render/pbr.js), how porous it is (darker when
  wet), and what wear shows (paint shows bare steel, wood paler wood, leather paler leather).
- **Options**: `color` (clamped to the physical range: a dielectric between charcoal 0.03 and fresh snow 0.92 sRGB, a
  metal no darker than about 0.45, because a metal's colour is its reflectance; dark gun steel is `gunmetal`, a coat at
  0.6 metalness), `rough`, `metal`, `wet` (wet of its own), `rain` (how much the scene's rain reaches it; 0 under cover),
  `settle` (how much of the scene's settled cover it takes: [dust, sand, snow](#dust-sand-and-snow-settled-on-things-plan3-ew);
  default 1, 0 for glass, a mirror, a screen and what glows),
  `dirt`, `wear`, `vary`, `emissive`, `emissiveIntensity`, `maps` (false: never textured), `scale`; any other
  MeshStandardMaterial field (`side`, `transparent`, `opacity`, `map`, `vertexColors`, `polygonOffset`, …) is passed on
  and is part of the cache key.
- **Shared, so never changed**: a `mat()` material is drawn by every caller with the same options. Use `matUnique` for
  one whose colour, emissive, opacity or map changes later, or that gets a patch of its own (a car charring, lamps
  switching on, a sign's canvas, rain beads on a windscreen). A shared material's `dispose()` does nothing;
  `releaseMaterials()` frees them all. Its `clone()` is a `matUnique`, which keeps the patch (three's clone drops it).
  render/cars.js swaps in a car's own copy of a shared material only when that car chars or lights its lamps.
- **One shader patch** (`'mat'`, through `patchShader`): the colour and roughness wander over the surface in the object's
  own metres (a flat colour reads as plastic); wear chips through to what is under; dirt collects in blotches and on what
  faces sideways and down; wetness is the material's own plus the scene's rain on what faces up and out, streaked
  (rougher surfaces go glossy, porous ones darker). All of it is in uniforms (`uMatA`, `uMatB` and `uMatUnder` per
  material, `uMatWx` shared), so the plain kinds share one program (a test checks it); the textured, transparent and
  clearcoat variants have one each.
- **The rain** (`setMaterialWeather`, render/view.js each frame): the scene's wetness follows the rain (6 mm/h and more
  soaks it) in about half a minute and dries over minutes. It is zero indoors (`world.indoor`) and below 0.5 °C.
- **Textured kinds** take the PBR library's layer, tinted to the asked colour and roughness, in the new `'scaled'`
  space of render/pbr.js: the object's own frame in its metres, so a box scaled into a plank shows the grain at its
  real size, and the pattern moves with a moving object.
- **Tiers** (render/quality.js `materials`, one row of the table): `maps` 2 on ultra and high (every kind with a layer
  is textured: steel, cloth, leather, rope, varnish too), 1 on medium and low (the large surfaces: wood, stone, brick,
  concrete, plaster, iron, rust), 0 on lowest; `detail` (the wandering colour, dirt and wear) on from medium up. The
  texture size is the PBR library's `tex`. Maps are chosen when a material is made (a scene's build); detail switches at once.
- `materialStats()`: `{ made, shared, hits, unique, cached, kinds }`.

What moved (PLAN3 EI): 520 hand-made `MeshStandardMaterial`/`MeshPhysicalMaterial` literals in 124 files fell to 119.
What is left on purpose: the creatures' coats and bodies (animals, dragon, apes, spider, dogs, the sea's life, the
kraken), the figures' skin and hair, water, snow, ice and the world's surface (their own shaders), the effects that fade
per frame, the editor's stages and panels. A test keeps the count under its budget.

Measured (headless GPU Chrome on the laptop, 1280×720, medium; the same script before and after: the materials in the
scene graph, three's programs, the median frame over 4 s and the time inside `renderer.render` a frame):

| scene | lit materials | library's | programs | median frame | render ms a frame |
|---|---|---|---|---|---|
| armourRange | 329 → 318 | 0 → 79 | 144 → 148 | 63.6 → 59.4 ms | 21.7 → 22.1 |
| rainyYard | 80 → 73 | 0 → 38 | 88 → 90 | 44.7 → 41.3 ms | 16.9 → 10.3 |
| furnishedHouse | 135 → 105 | 0 → 66 | 91 → 93 | 47.9 → 49.0 ms | 19.4 → 6.8 |
| feast | 425 → 219 | 0 → 130 | 105 → 107 | 172.8 → 164.9 ms | 64.8 → 84.6 |

The feast by tier (median frame / render ms), before → after: ultra 269/102 → 249/112, high 261/70 → 256/80, medium
158/53 → 170/81, low 84/25 → 84/31, lowest 58/18 → 58/19. The frames are unchanged within the run's noise (the same
scene measured twice differs by ~10 %). The lit materials drop by up to half (the feast: no material per carried dish,
cup and cloth any more). The programs do not drop yet (+2 to +4): a library material and a hand-made one alike are two
programs (the library's patch is part of the key), so the count falls only once the 119 left move too. The feast's
time inside `render` rose, likely on the GPU (the patch's work a pixel and the textured kinds on its tables and cloth):
`detail` off (low) is the knob to turn if it shows on a slower machine.

## One engine: one particle system, one fire, one media pass (PLAN3 EB)

The audit's §5 (fire, smoke and particles drawn: ~34 `Points` systems, fire drawn 7 ways, smoke 5 ways)
and §7 (5 ray-marched media) merged, branch `fireFx`.

### The particle system (render/particles.js)

One system the view makes (`view.particles`, in the overlay scene, world coordinates) and every effect
emits into; off the view (an editor's stage, the tests) an emitter makes one of its own on its parent
(`particlesFor(parent)` says which).

```js
const fx = particles();                     // the view's (or particlesFor(parent))
fx.emit('dust', { pos, vel, count: 6, size: 0.8, grow: 3, life: 3, color, alpha, spread: 0.3, jitter: 0.5,
                  heat, T: [1400, 800], drag, accel, wind, air, soft, stretch, light: { color, intensity, range } });
fx.spawn(kind, x, y, z, vx, vy, vz, life, size, heat, size1, air);   // the hot path: one particle, no options
const S = fx.stream('exhaust', 'steam', 4000);                       // particles their owner moves
S.begin(); S.add(x, y, z, size, r, g, b, a, T); S.end();             // each frame
fx.stats();                                 // { glow, lit, streamed, streams, drawn, dropped, emitted, draws }
```

- **Kinds are data** (`PARTICLE_KINDS`): flame, fireball, ember, spark, muzzle (emissive: `T` [start, end] °C),
  smoke, steam, dust, splash, spray, debris, rainSplash, snow, blood (lit: an albedo `color`); each its
  alpha, size [start, end], life, drag, its own rise or fall (`accel`), how much the wind carries it, a streak
  along its motion (`stretch`: sparks, drops), its softness against the scene, forward scattering (`g`), a
  noise-broken edge (`breakup`).
- **Motion on the GPU.** A particle is written once, when it is born (7 vec4s: p0 and t0, v0 and life, the
  sizes, drag and acceleration, colour and alpha, the air it was born in and its share of the wind, its
  temperatures, stretch and fade-in, softness, phase, seed, breakup); the vertex shader works out where it is
  (drag towards the air plus the scene's wind, its acceleration: the closed form), how big, how bright.
- **Two pools, one material, one program**: `glow` (the emissive kinds: a ring, unsorted; added, each
  covering a little of what is behind: a deep fire's many converge on FLAME_SAT × their colour) and `lit`
  (blended over, compacted and sorted back to front each frame on the tiers that sort). Instanced quads: a
  draw call a pool, one a stream.
- **Lit by the DY rule**: an emissive particle's colour is the blackbody's by its temperature (render/colors.js's
  ramp normalised to its red: `flameColor`), its brightness the flames' gain (`flameAdapt`: orange in the sun,
  as at night); a lit one is lit as a matt surface (albedo × (the sun on its round normal + the sky + the
  fire's light) / π), forward-scattering for the thin kinds, fogged by the scene's fog.
- **Soft**: faded into what is behind it over its kind's `soft` metres where the frame has a depth texture to
  read (the late overlay after the ambient occlusion, the volume's pass); the hardware's depth test otherwise.
- **Budgets by tier** (`TIER_SECTIONS.particles`): glow 20 000 / 16 000 / 12 000 / 8 000 / 4 000, lit 6 000 /
  4 000 / 2 500 / 1 500 / 800 (ultra … lowest), sorted on medium and up; `near` 40 / 30 / 22 / 16 / 10 m: past
  it a burst thins out (fewer, bigger: count × size² kept). An emissive puff wider than 1.5 × FLAME_MAX_SIZE is
  split into up to 16 smaller ones (as the air grid's flames are).

Its users: the air grid's flames, embers and the API's `flames.spawn` (render/flames.js: the dragon's and
phoenix's fire, a burning man, the walk's and the flight's fires); `Puffs` (render/flights.js: the jets',
helis', frigate's and the tank's fire, smoke and spray: 400–600 sprites each, each its own material, before);
the tank's dust, smoke and sparks (render/tankFx.js); a bullet's dust (render/impactFx.js); the fire bolt
(render/spellFx.js); the laser cutter's and the flares' sparks; and as streams the cars' exhaust
(render/carWinter.js), the wind hose's dust and the jets' mist (render/stirrers.js), the meteors' fire
(render/natureFx.js).

### One fire look (render/flameLook.js)

The fire's look constants (FLAME_SAT, FLAME_MAX_SIZE, `flameSize`, `sceneWhite`, `flameAdapt`, SMOKE_LIT) and
the hand-made flames' gain: a torch's and a candle's teardrop, the church's candles, the great hall's jester,
the fire bolt's core register their material once (`adaptFlame(material, base)`); the view sets the gain each
frame (`setFlameGain(view.flameK)`), so every flame follows the scene's light the way the particles do (they
were white-hot in the sun). The spell areas' rings take the same gain (the ward's ring was a white line over the
bloom by day). A fire bolt's fire is the system's flames shed along its path since the last frame, its embers
and a thin smoke, its light a keyed one-off of the light rig (render/spellFx.js `boltFire`).

### One media pass (render/media.js)

`MediaPass` (render/post.js `post.groundFog`, where the fog banks' pass was): one march a pixel after the scene,
the ambient occlusion and the overlay's flames, before the bloom, through

- the fog banks (render/weatherZones.js writes their uniforms, `updatePass`, as before),
- the ground's dust (render/groundDust.js's 3D textures and its sun march: its slices no longer drawn),
- the sand's haze in a strong wind (render/sand.js SandHaze's field: its layers no longer drawn),
- the air grid's smoke, steam and flames where the smoke is drawn as a volume (render/volume.js's textures:
  its second render of the whole scene no longer made where the post-processing is on).

Their spans along the ray are merged where they overlap and marched in order, the tier's steps shared by their
lengths (`mediaSteps` 48 / 32 / 24 / 16 / 10, the banks alone their `fogSteps`: a plume near is not stepped over for a bank behind it); at each
step their extinctions are summed (they intersect), and the light scattered toward the eye is the sun's through
the sun's shadow map and the media's own shadow, the sky's, the light rig's spot lights in their cones (up to 4:
a torch's or a headlight's beam seen in the dust, the fog, the smoke) and the fire's; the air grid's flames emit
by the flames' gain.

```js
const M = post.groundFog;                       // the MediaPass
M.fogOn = …;  M.setDust(groundDustR);  M.setHaze(sandR.haze);  M.setSmoke(volume);   // null: none
M.setSteps(preset.mediaSteps);  M.setLight({ camera, root, sun, sunDir, sunCol, skyCol, rig, fire, time });
M.refresh();                                    // on while any of them is there; M.stats
```

The clouds stay their own pass (render/clouds.js): their layer is kilometres up and 8–16 km across, marched at
a fraction of the frame's resolution and blended over frames; a step that suits them steps over a dust plume,
and the near media's would need thousands of steps for them. They are the sky, behind everything the media pass
draws. The lamp beams' cones (render/lightBeams.js) stay as the beam in clear air; in a medium the pass's
in-scattering of the rig's spot lights is the beam.

### Costs

CPU (node, the laptop; render/particles.js against the old render/flames.js for the same fire: the glow pool's
budget × 0.7 alive, ~0.33 s each): ultra 0.11 ms a frame against 0.53 (13 700 alive), high 0.09 against 0.40,
medium 0.06 against 0.30, low 0.05 against 0.24, lowest 0.02 against 0.10: a particle is written once, not moved
and uploaded every frame. The lit pool's sort adds ~1 ms on ultra at its 5 600, 0.4 ms on medium at 2 250.

The banks alone march at their old steps (`fogSteps`); `mediaSteps` only when the dust, the haze or the smoke is in
the march. In the browser (headless GPU Chrome, the laptop; PLAN3 EB's table): grassFire 133 → 84 ms a frame on
high, 100 → 83 on medium, 100 → 50 on low; foggyForest 133 → 117, winterPass 117 → 83, skyValley (a bank through
the media pass) 50.2 → 50.0 on medium: none slower.

## One way of drawing people (PLAN3 ED)

([docs/engine/engine-audit.md §9](engine-audit.md#9-people-drawn-p2-m); what it means for the people themselves:
[people: drawn](people-and-ai.md#drawn-one-way-of-drawing-people-renderpeoplejs-plan3-ed).) Eight renderers drew
people, each with its own pool, level of detail, budget and choice of clothes: the soldiers' and townsfolk's
(render/enemies.js), a car's occupants (render/cars.js: every one a soldier in his kit, the winter morning's driver
too), the boats' crews (render/boatCrew.js), the frigate's and the yard's seamen (render/frigateCrew.js: its own 18
full figures outside the characters' budget), the city's far crowd (render/cityLife.js), the submarine's crew; a
crew and a riot meeting each took their own budget. Now **render/people.js** decides for all of them:

```js
import { people, LEVEL, dressOf, dressFigure, farDressOf, castOf, peopleTier, PEOPLE_FAR } from './people.js';
const lv = people.ask('cars', who, d, { crowd: false, state }); // 0 DETAIL, 1 FIGURE, 2 CROWD
if (people.due(state, d)) pose(); else place();                  // the tier's animRates by distance, staggered
dressFigure(fig, who, world);                                    // his own, his archetype's, else the scene's casting
crowd.add(x, y, z, yaw, figureLook(farDressOf(who, world)));     // the same clothes far off
people.count('city', LEVEL.CROWD, n);                            // drawn without asking: counted
people.stats();                                                  // last frame: { cap, detail, figure, crowd, owners }
```

| level | what is drawn | where (the tier: render/quality.js) |
|---|---|---|
| 0 `DETAIL` | the full figure, its full sculpt, small gear, cloth live close up (`cloth`, `clothNear`) | within `figDetail` (12 % hysteresis), among the `figFull` nearest of all owners' people |
| 1 `FIGURE` | the full figure on its 'low' meshes (painted clothes), his loose garments by patterns (a robe, a coat, a cloak, a hood) baked over them | within `figFar` (`PEOPLE_FAR` in/out, render/qualityApply.js), under the cap |
| 2 `CROWD` | the instanced low-poly human (render/crowdFigures.js) in his clothes' colours and silhouette | farther, or past the cap: `figFull` × 6 full figures across the owners, the nearest win |

An owner with no far form (`crowd: false`: a driver, a man in a boat, a soldier with his rifle) is never 2 and
takes his place under the cap first. Posing: `animEvery(d)` = `animRates[k]`, k by the bands `figDetail`, `figFar`,
2 × `figFar`; render/enemies.js keeps its own screen-size rule (render/lod.js `FIGURE_LOD`) for the rate and the
shadow, its full sculpt only where both say so. Dressing (`dressOf`, cached per person): `own` (his outfit, or looks
with clothes), `archetype` (a non-soldier archetype's outfit and sculpt), `soldier` (a squad's or a side's man, the
player, anyone armed, or anyone in a military scene: `castOf(world).military`, or `world.casting`), `seaman` (a
scene before 1900: `world.era`), `civilian` (ai/archetypes.js `dressedAs`, home or winter by the ambient).

**Loading.** The bare body under clothes by patterns is sculpted with the soldier's when the scene's people wear
them (operator/clothFigure.js `prefetchAnat`; it was asked for when the first clothed man came near, and the spell
hall's film began with it still pending); the garments' program compiled in render/enemies.js
`warmUp` with the figures'; main.js `figuresStatus` not ready till it is in; the film's start held up to 150 s
(intro/filmHold.js `busyMax`) while the figures' sculpt still moves on (`figuresBusy`), not past 40 s when it stalls.

**Measured** (headless GPU Chrome on the laptop, `%TEMP%/claude/peopleDrawn-work`: before = the tree at 79e911e0, `cap-b*.log`, after
`cap-a*.log`; the scene's own camera, 5 s of frames: the frame's median, the view's render() CPU median, the draw calls a frame, all
passes, their mean: medium draws the sun's shadow every other frame, so a frame has two counts):

| scene, tier | draw calls before → after | frame (ms) before → after | render() CPU (ms) before → after |
|---|---|---|---|
| spellHall (editor view, 6 people), medium | 390 → 257 (median) | 66.6 → 83.3 | 44.8 → 30.6 |
| climbGym (23 people), medium | 628 → 669 | 82.8 → 83.3 | 36.7 → 30.9 |
| arena (10 knights, samurai, fighters), medium | 678 → 679 | 83.3 → 83.3 | 39.4 → 34.0 |
| squadClash (12 soldiers), medium | 573 → 583 | 66.8 → 83.2 | 22.5 → 31.4 |
| climbGym (31 people), high | 849 → 872 | 116 → 133 | 27.6 → 37.4 |
| climbGym (23 people), low | 498 → 498 | 49.9 → 50.1 | 17.9 → 15.8 |

The frames on this machine come in steps of a vsync (16.7 ms) and move a step either way between runs of the same tree (spellHall's
before was 50 → 66.6 between two runs), so only the calls and the CPU say much: the same within a few per cent but at high in the gym,
+23 draws (the coats of its members on a cold day kept on past the detail distance, with their shadows then:
those since taken off) and +10 ms of render() CPU in one run. The first version kept every garment far off: the gym drew 507 → 876 calls,
mended by keeping only the loose ones (`LOOSE`). The far views (the camera 12 m behind a person) are not compared: each run's person
stood elsewhere. The magicians past 6 m on medium: the outfit's cone (b3-spellHall-medium-far.png) → their robes
(a4-spellHall-medium-far.png); the bare body in when the scene says ready (`people.anat` true; before, `anat@0.006` still pending).

## One ladder for a human (PLAN3 ET)

(What it means for the people: [people: one ladder for a human](people-and-ai.md#one-ladder-for-a-human-faces-that-live-skin-goosebumps-renderpeoplejs-plan3-et).)
Before, each feature of a person had a reach of its own and no budget: the face's (`faceNear`, `faceFar`), the hair's
(`hair`, `hairNear`: strands on everyone within it), the cloth's (`cloth`, `clothNear`: every man within it simulated),
the sculpt's (`figDetail`). Now **render/people.js** gives each figure one rung a frame and every feature reads it:

```js
import { people, RUNG, rungAllows, ladderOf, peopleTier } from './people.js';
people.close(who, d, reach)      // the close rung: within reach (faceNear), among the tier's figureLadder.closeN nearest
rungAllows(RUNG.NEAR)            // { face: 1, skin: 1, jewel: false, hair: ≤ 1, cloth: 0, silhouette: true }
ladderOf(LIVE)                   // the table below for the tier
people.force = RUNG.FIGURE       // every figure on one rung (the tools, the browser check); null: by distance
people.stats().close             // how many had the close rung last frame
```

`OperatorFigure.ladderStep()` (operator/rig.js, in `updateFace`) takes his rung (`this.rung`, `this.rungAllows`); the face's
level is capped by it, operator/hairGroom.js and operator/clothFigure.js cap their tiers by it, `applyLadder` writes the
skin's rung (`uSkM.z`), the goosebumps (`uSkM.w`), the bruises and the jewellery's visibility. No program of its own: the
face's life is two more vec4 uniforms of the one operator program (`uFL`, `uFM`), the skin's a uniform's two free lanes.

| tier | close: reach, budget | near: reach, budget | figure: reach, cap | the close rung's hair, cloth, skin | jewellery |
|---|---|---|---|---|---|
| ultra | 9 m, 8 | 18 m, 10 | 40 m, 60 | strands and all the cards (3), cloth 3 within 10 m, fine skin | yes |
| high | 5.5 m, 5 | 10 m, 6 | 30 m, 36 | strands and 60 % of the cards (2), cloth 2 within 7 m, fine skin | yes |
| medium | 4 m, 3 | 6 m, 4 | 23 m, 24 | shells (1), cloth 1 within 4 m, fine skin | yes |
| low | 3 m, 2 | 5 m, 3 | 18 m, 18 | painted (0), skinned, the skin's colours only | yes |
| lowest | 2 m, 1 | 4 m, 2 | 14 m, 12 | painted, skinned, the skin's colours only | no |

The near rung everywhere: the face blinks (to `faceFar`), the skin's colours baked (freckles, bruises, scars), the hair's
shells at most, the clothes skinned; the figure rung: the painted face, a painted cap of hair, the clothes baked; the
crowd: the colours and the silhouette (the helm, the shield, the robe and hood, the weapon slung across the back:
render/crowdFigures.js `FIG_FLAG.weapon`). Your first-person hands and rifle at the top rung (`figureLadder.vmFull`, high
and ultra): sculpted at the 'full' spacings (operator/rig.js `loadViewModelAssets`, a few seconds of the workers' once).
His fat and muscle swinging (PLAN3 FH; `figureLadder.jiggle`: 1 down to low, 0 at the lowest) are the close rung's:
eight springs a figure (operator/rig.js `jiggleStep`, about 2 µs a figure a frame; `JIGGLE_COST`), their offsets one
uniform of the one operator program (no draw call, no program more); the other rungs keep his build's silhouette.

**Costs** (node, the laptop): a live face's frame 1.0 µs (1.1 before: the life's few numbers in the noise), `lifeOf` 0.11 µs,
`people.close` 0.15 µs; the close rung's budget holds the strands, the live cloth and the fine skin to the nearest few
(they had none: the gym's 23 people on high could all be within `hairNear` and `clothNear`). In the browser: see PLAN3 ET.

## Reflections by distance, and the cars' mirrors (PLAN3 EQ)

One system for every reflecting surface (render/reflections.js `Reflections`, `view.reflections`), its numbers
one section of the one quality table (render/quality.js `TIER_SECTIONS.reflect`). A surface is registered once
and drawn each frame at the level its distance, its size on the screen and the tier give it:

| level | what it shows | its cost |
|---|---|---|
| `grey` | past `envFar`, or no sky light: a plain sheen (the library's `mirror`) | none |
| `env` | the sky's environment map (the scene's image-based light) or the surface's own material (`plain`) | none |
| `probe` | within `probeNear`: one shared cube map round the eye, `probeRes` a face, a face or two drawn again at `probeHz` | one face a few times a second, to `probeReach` |
| `planar` | within `near` and at least `minPx` across: a real planar reflection (three's Reflector) | the scene drawn again, to `reach` (all of it: with the water's skip list hidden the ground behind a car went) |

- **The budget**: at most `live` planar reflections at once (the biggest on the screen: `px × prio`), at most
  `renders` drawn in one frame, the water's own mirror (render/waterMirror.js, `waterMirror.drawn`) one of them
  in the frame it is drawn; each drawn every `every[0..2]` frames by the third of `near` it is in (the longest
  overdue first), keeping its last image between (its texture and its matrix together). Its texels by its size
  on the screen (`planarRes`: a power of two, `px` texels a pixel, within `minRes`..`res`), made again only when
  they should halve or double. A planar one shows the probe (or the sky) until it has its first image.
- **Hysteresis** at each edge (15 % for planar, 10 % for the probe) so a surface does not flicker between two.
- **On it**: the cars' mirrors (render/carMirrors.js), the placed flat mirrors (render/surveil.js; the convex ones
  keep their own cube), the shard held round a corner (render/shardMirror.js: `prio` 8, it always wins); the
  water's mirror counted. Not yet: windows, car paint, glass and chrome, polished floors (on the sky's map).

```js
const S = view.reflections.add({ root, geometry, w, h, tint, max: 'planar', prio: 1, plain }); // root: the glass in z = 0, facing +z
view.reflections.hide(S, true); view.reflections.remove(S);
view.reflections.frame(view, dt);   // render/view.js, after the water's mirror is prepared
view.reflections.stats;             // the last frame: { levels, live, renders, water, probeFaces, ms }
view.reflections.cost();            // over the frames since the last call: renders, water, probe faces, CPU ms a frame
reflectLevel(T, { dist, px, facing, inView, max, hasEnv, was }), planarRes(T, px), planarEvery(T, dist), planBudget(cands, T, { frame, water })
```

### The cars' mirrors (sim/carMirrors.js, render/carMirrors.js)

Every car, SUV, van, truck and bus has two door mirrors (`L` the driver's side, `R`) and, but in a truck's cab, the
inside one (`I`), placed by its body (sim/carShape.js: the side window's front foot on the belt, the half width
there; the SUV's own; a bus's on long arms from the roof's corners, forward of its windscreen) and sized by it
(`MIRROR_GLASS`). Each glass is aimed for the driver's eyes (its normal halves the way back to them and the way
it shows: the lane alongside, a little out; the inside one straight back), adjusted (`adjustMirror`, ±0.35 rad),
folded by its motor (`foldMirrors`). None on a bike, a tank, a rocket truck.

Struck (`strikeMirror(sim, c, key, E, { kind, p, d })`) by the energy into it (`MIRROR_BREAK`, J): ≥ 3 the glass
cracks (the crash glass's web, render/crashDamage.js `webTexture`, from where it was struck), ≥ 12 it bursts (float
glass pieces into `world.shards`, the bigger a hand's breadth: picked up as a mirror or a blade, sim/glassHurt.js),
≥ 30 the housing snaps off and hangs on its cable (a pendulum swung by the car's accelerations; torn off at 22 m/s
after 2.5 s), ≥ 90 it is torn off and falls (`world.carParts`, drawn by render/suvParts.js). A blow from ahead or
behind between 5 and 30 J folds it on its detent instead. What strikes it, each step (`stepCarMirrors`): a round's
way (the `shot` events: 15 J + 3 % of its energy into the housing it goes through), a blast, a man it is driven
into or who runs into it (½ m v² of the housing at the speed between them, ≥ 2 m/s), another car's flank; a side
impact (`crashMirrors`, from sim/crashGlass.js); a frontal crash's torn-off mirror (sim/crashDeform.js `mirrorTorn`).
You strike one with F. The agents see by them as they are (`mirrorSurfaces` → ai/reflect.js; none folded, hanging
or burst; a cracked one shows less).

The cost per tier, measured from a driver's seat on the laptop: [PLAN3 EQ](../plans/PLAN3.md#phase-eq--the-cars-mirrors-and-reflections-by-distance)
(one planar draw ~20–29 ms of draw calls there: medium draws one every 3rd–6th frame, +4.6 ms on the median frame).

Driving (walk/carDrive.js): V your eyes in the driver's seat, Z / X / C held a glance at the left, right and inside
mirror (I / K, J / L adjust it), M folds them.

## Areas side by side: the neighbours by distance, the crossing, the memory (PLAN3 FS)

A world of places is drawn and run by one budget per tier (render/quality.js `areas`, read through `LIVE.areas`;
sim/areas.js `areaSchedule`): by the camera's distance to each area's box, the nearest `full` within `fullNear` m are
drawn with their full look (render/scenery.js level 0: the same WorldSurface, props, trees, torches and doors as the
area you are in, built in the background a few ms a frame), the rest by the size ladder as before, past `coarseFar`
only the stand-in; a built neighbour within `simNear` steps `simHz` times a second (one step, one area a frame, never on
a frame already over); the built areas hold at most `memMB` (60 % of it for the worlds built ahead, sim/prebuild.js
`maxBytes`; the farthest parked areas past `dropFar` let go). Medium (the laptop): one neighbour in full within 120 m,
stand-ins past 1200 m, neighbours within 60 m at 2 steps a second, 1000 MB; ultra three within 260 m, 8 steps a second,
2400 MB; the lowest none in full and none running.

Crossing a border on foot or at the wheel changes the view's world (render/view.js `setWorld`), which is timed by part
(`view.setWorldMs`, each renderer's `renderers.lastMs`, main.js `window.fire.areas.marks`). What it no longer does in the
crossing's frame: mesh the next area's surface (the scenery's, drawn in full, is taken as it is: render/worldSurface.js
`adopt`; the area left's is given to the scenery), sample the island group's heights round it (render/archipelago.js
`prepare`/`pump`, a few ms a frame while you are within 40 m of the border: 423 → 30–48 ms), make the panels again (a
frame later, one a frame). Measured on the Port city's harbour ↔ highway border (medium, headless, the laptop loaded: a
normal frame 50–66 ms): the crossing's own work 152–215 ms, the worst frame within 1.5 s of it 333–533 ms. Still to make
ahead or keep per area: the trees (47–78 ms), the sea (32–54 ms), the island group's mesh, the scenery of the area left.


**PLAN3 FU** (branch `seamless2`) makes the rest ahead or keeps it. While you are within 40 m of a border, the area beyond
is made off the scene a few ms a frame (render/view.js `prepareWorld`): its props, trees and grass (their programs
compiled), its sea's mesh (kept by its size) and depth, the island group's mesh. The area left keeps its trees, props
and smoke points built. The crossing's frame makes only the places' list. The surface's shading memo (~50 MB on the
harbour) is no longer made anew, and its chunks are hashed a share a frame. The area left's scenery is built a prop, a
tree, a patch of grass a step. A neighbour's coarse chunks are made coarse in the mesh worker.

Measured on the same walk the same day (base `base0` → `a2`):

| | before | after |
|---|---|---|
| the crossing's own work | 334, 206, 227 ms | 91, 81, 60 ms |
| of it: setWorld | 305, 173, 207 ms | 64, 45, 48 ms |
| of it: trees / sea / island group | 119 / 71 / 64 ms (first) | 14 / 1 / 10 ms (first) |
| the worst frame within 1.5 s | 600, 450, 316 ms | 217, 400, 367 ms |
| a normal frame | 67–83 ms | 50–67 ms |
| JS heap over the walk | 971 → 1264 MB | 979 → 1339 MB |

The worst frame is not yet within twice a frame. A CPU profile of the 1.5 s round a crossing puts the rest in the frames
after it: the new area's first simulation steps on the page's thread (the air solver's `merge`, `structure`, water),
the GPU's uploads (`writeBuffer`, `upload`), a program compiled at once (`getProgramInfoLog`: the shadow pass, which
render/asyncCompile.js leaves alone), and the next area's surface being gathered. To do: the first steps of the new
area's simulation spread (or run ahead at the near rate up to the crossing), the shadow programs compiled ahead.

**PLAN3 GF** (branch `seamless3`) measured every frame round a crossing by its parts (the main loop's laps, the GL
calls' time, a CPU profile of each long frame) and made ahead or kept what they held. The area you are going to is made
one that runs on the way (its first step on a frame of its own) and no neighbour steps in the 2 s after a crossing;
render/asyncCompile.js waits for every program of a material (a material drawn two ways was let through on its other
way's program and compiled at once, 160–240 ms) and for a disposed one, and starts compiles 10 ms a flush; the island
group keeps one material (made anew, its program was linked again at the first draw after a crossing, 90–120 ms); the
post's precompile takes its full-screen quads (the media march, 0.8 s on D3D the first time the media came on); the
cars' shaped bodies, the line's trains and the grass's grid are kept per world; the sea's depth made ahead is used; the
stand-in of the area you are in, and what the scene draws for the sweep, are made on the way; the sweep comes a few
frames later. And the places are built in the worker again: sim/prebuild.worker.js had not loaded since 2026-11-19 (a
bare `three` among its imports), so every place built ahead was built on the page's thread, frames of 0.3–1.7 s.

The same walk, the same day (base feec0246 → after; the laptop shared with other agents):

| | before | after |
|---|---|---|
| the crossing's own work | 100, 92, 65 ms | 26, 14, 11 ms |
| the worst frame within 1.5 s | 268, 304, 268 ms | 106, 90, 106 ms |
| a normal frame | 36–63 ms | 36 ms |

Still 2.5–3 × a frame (ENG-121): the first draws of the new area (render 50–70 ms against 25–35), a program or two
still linked at its first draw on D3D, the GPU's uploads. The Fantasy isle's crossings are heavier (ENG-122).

## The renderer: three.js r187 on WebGL2 (PLAN3 FV)

The engine draws with three.js **0.187.0** (`WebGLRenderer`, WebGL2; it was 0.169.0 until PLAN3 FV). Our materials are
three's with `onBeforeCompile` patches (render/shaderPatch.js and the direct sites), and a patch that no longer finds
its text changes nothing and says nothing: **test/shaderAnchors.test.js** checks every fixed text a patch searches for
against the installed three's ShaderChunk/ShaderLib, so the next upgrade shows a lost anchor in node.

What r170–r187 changed that the engine depends on:
- **Shadow maps are depth textures compared in hardware** (r182): `PCFShadowMap` is the soft one (a 5-tap Vogel disk
  rotated per pixel, `shadow.radius` its width in texels; `PCFSoftShadowMap` is deprecated); point lights' maps are
  cube depth maps. Anything reading a shadow map itself reads `shadow.map.depthTexture` as a `sampler2DShadow` (the media
  pass: render/media.js).
- **PMREM is a cube render target** (r187); the indirect specular of rough materials is a little brighter (r181);
  direct light has multi-scattering energy compensation.
- **three caches the pixel storage state** (r184): raw `gl.pixelStorei` goes through `renderer.state.pixelStorei`.
- **Lambert and Phong take the scene's environment** (r187) as the standard materials do: ours are lit by the
  hemisphere light that stands for the sky, so render/lightLoops.js `installNoLambertIBL` keeps the environment's
  diffuse light for the standard materials only (as on r169; the grass and the shore's tufts were drawn near white).
- `renderer.info.render.calls` counts the shadow pass's draws too (r187 resets it before the shadow maps, r169 after):
  the call counts on the Rig's and the culling overlay's readouts are higher for the same draws.
- `THREE.Timer` instead of `THREE.Clock` (r183, call `update()` each frame); `transformDirectionByInverseViewMatrix`
  instead of `inverseTransformDirection` in GLSL (r185).

**On WebGL now (not yet used)**: `LightProbeGridWebGL` (r186: an L2 SH irradiance grid the core shaders read; its bake
is a cube capture per probe: AAA plan A4), `SunLight` (r187 addon: a sun with two shadow cascades, read by
WebGLLights: A12), `renderer.compileAsync` (render/asyncCompile.js does its own), the old WebGL passes (TAARenderPass,
SSRPass, GTAOPass). **WebGPU/TSL only**: the SSR, TRAA, SSGI and screen-space shadow nodes, clustered lights, the
LightMapper (r187), VXGI; and `WebGPURenderer` does not run `onBeforeCompile` patches (AAA plan A15).

## Known limits

The measurements, what is still too slow, and the tests that fail under load (moved from
docs/TODO.md on 2026-11-28; what is to be done about them is
items in the three plans indexed by [docs/TODO.md](../TODO.md)).

### Step and frame times

Whole steps measured in node with `node scripts/bench.js <scenario> [warm] [steps] [dt]` (see
[Performance and rendering](#performance-only-what-is-doing-something-is-computed)),
in the last testing pass, on a shared machine under load (other agents' test runs at the same
time): the times swing by up to 2× from run to run, so compare runs made one after the other. The
scenes still too slow to play smoothly:

- **The heat step's whole-grid scans** (`perfThermo`: what woke, the connected air spaces, the
  heat arriving in sleeping air, the rain per column; [engine/performance-and-rendering.md](#performance-only-what-is-doing-something-is-computed))
  were made cheaper with every field the same to the bit. Pinned to the performance cores, the
  old and new code alternated, the best of 2–4 runs each (ms a step at dt 0.2, the heat step in
  brackets; the machine was loaded and runs swung by up to 2×, so take differences under ~15 % as
  noise: the frigate is mostly its motion step):

  | Scene | Before | After |
  |---|---|---|
  | greatForest | 63.4 (54.6) | 58.6 (45.2) |
  | city | 35.4 (32.1) | 28.6 (25.0) |
  | city2 | 60.5 (61.4) | 38.9 (39.9) |
  | seaSpray | 51.1 (33.5) | 36.7 (23.0) |
  | furnishedHouse | 21.0 (19.3) | 20.4 (18.1) |
  | fantasy | 20.2 (11.6) | 16.8 (10.4) |
  | colossus | 26.4 (26.0) | 19.1 (18.9) |
  | frigate | 18.7 (13.1) | 23.5 (14.2) |

  The physics is unchanged: every field (temperatures, skin, moisture, flags, fuel, the air's
  fields, the oxygen spaces) hashed the same before and after 30–150 steps of the great forest, the
  orchard set alight (76 voxels lit; 4262 burning, 7177 charred, 14 burnt out, peak 1117 °C, the same
  in both), the furnished house, city2, seaSpray, the colossus and the frigate.

  What is left in the great forest's heat step (~45 ms): the air step over the awake cells and its
  sweep of every cell for heat arriving (~14 ms), the check of every air cell and solid for what
  woke (~10 ms: every one each step at 0.2 s steps, the guarantee that a change made from outside
  the step is seen within 0.2 s), labelling the air spaces again every other step (~6 ms: a moving
  body changes faces; an incremental labelling is not done), the rain (~5 ms), the solid passes
  (~7 ms), the snow (~2 ms). The air on the GPU is the next step ([ENG-15](../plans/engine-plan.md#solvers-and-physics-cores)).
- **The great forest** (`?scenario=greatForest`, `riverPatrol`): 224 ms a step at dt 0.2 (the
  `perf` work measured ~85–135 ms on a quieter machine; ~360 before it), ~59 ms pinned to the
  performance cores after `perfThermo` (above). Its trees no longer come loose at the start.
  In the browser (renderPerf, low tier, loaded machine) a frame moved ~25 MB to the GPU whatever the
  tier: ~12 MB of buffer uploads (the flames', spray's and smoke's pools uploaded whole: now only
  the live range, render/uploadRange.js) and ~12 MB a step of the GPU air solver's `writeBuffer`
  (src/sim/gpu/gpuAir.js upload). That was the steps the CPU took over (`cpuFrame`): the GPU's
  readback took ~350 ms on the shared iGPU, past MAX_GPU_WAIT, a third of the city's steps went to
  the CPU, and each dropped GPU step marked every mirror invalid, so the next sent all of them
  (29 MB, 123 ms in the city). Now the shadows take what came back and only the blocks that differ
  go; the faces and occupancy are compared only when `passVersion` changes.
- **The frame on the CPU** (`cpuFrame`, 2026-11-23): still far from 30 fps on the shared machine.
  Frame times in ms (mean / median) at medium, the movie held at the dock, two windows of 5–6 s
  after the figures were in; the old code (22d40dd) served beside the new and run in turn, the
  machine loaded by other agents (450 MB free; a window with a shader compile in it is left out):

  | Scene | Before | After |
  |---|---|---|
  | dock (intro) | 188 / 162 | 90–138 / 83–125 |
  | city | 124 / 109 | 102–104 / 90–93 |
  | greatForest (burning) | 228 / 239 | 210 / 219 |

  The other tiers were not measured again (a switch recompiles for minutes on this machine). The
  simulation in node at 30 frames a second (`bench.js <scene> 40 90 0.0333`, mean a frame):
  intro 35 → 22 ms, city 34–36 → 24–26 ms (the heat at 10 Hz while quiet); the great forest burns,
  so its heat steps at 20 Hz as before (node runs of it swapped: not compared). What went, by its share of the dock's frame: the near
  place's background meshing (11 % → 1 %), the surface's own meshing and shading (11 % → 1 %), the
  drawn parts' measuring (4 % → 1 %), the GPU air's uploads (5 % → 1 %); the great forest's heat
  step 32 % → 19 %. Left over, by their share of a frame:
  - matrices: `updateMatrixWorld` 2–7 % (the crew's rigs, the renderers' groups; the static props
    were not set to `matrixAutoUpdate = false` here);
  - the crew's posing (render/frigateCrew.js pose, operator/rig.js IK: ~5 % at the dock);
  - the GPU air's round trip (~350 ms, so ~1/3 of the steps still go to the CPU): a lighter
    readback (only the fields the CPU reads each step, the rest every few) or a longer wait;
  - the GPU air's compare of its ten uploaded fields with their shadows every step (`same`, ~5 % of
    the city's frame) and the merge after (~4 %): the CPU's writes to the air between steps are
    sparse, a list of the cells it touched would replace both scans;
  - `structure()`: every solid's flags and material looked at each step to find what falls or
    flows (4–13 ms a step in node: intro, city, great forest) though nothing does; a count kept by
    what sets F_FALLING / F_LIQUID or lays granular material would skip it (many writers);
  - the activity scans (sim/activity.js gasRows, solidsAt: 6–8 % of a frame);
  - the CPU air step's sweep of every cell for heat arriving (`exchange`, 4–10 ms when the CPU
    steps the air): two cells a compare was only ~30 % faster;
  - three.js's draw submission (setProgram, uniforms: 10–25 % of a frame) and native time
    (`(program)`, ~25 %): the draw calls, not this work.
- **The frame at medium and the auto tier** (`perfTiers`, 2026-11-26; Intel UHD, the machine shared
  and short of memory, ~70 MB free at times: take differences under ~15 % as noise). Frame time p50 in
  ms (mean in brackets), the intro held at the dock, ~10–40 s after the loading screen:

  | Scene | Before, medium | After, medium | Before, auto | After, auto |
  |---|---|---|---|---|
  | dock (intro) | 200–216 (186–200) | 167–183 (164–180) | lowest, 144 | medium, 149 |
  | city | 216 (197) | 200–233 (184–228) | lowest, 179 | medium (tried low once, undone), 266–465 (machine at its most loaded) |
  | greatForest | 365–725 (357–758) | 271–350 (264–337) | lowest (page blocked) | medium (tried low 27 s after the loading screen, undone), 450 (loaded) |
  | threeTrees | | | medium → lowest at ~58 s | medium (tried low once, undone), 200 (61 draws: the simulation's) |

  Draws a frame at medium (renderer.info, with the shadow pass): dock 965 → 302–604, city 1172 →
  576–980, forest 589 → 461–583; triangles dock 3.5 M → 1.5–2.6 M, city 4.2 M → 3.2 M. The view's
  share (the lap profiler, ms a frame): dock 122 → 90–97, city 90 → 74–83, forest 274 → 120.
  What changed:
  - **The governor** (render/quality.js `governFrame`, `autoStep`; view.js `governQuality`): the
    median of ~2 s windows; frames that compiled shaders, while a place is prebuilt, behind the
    loading screen and 20 s after it, after a switch and lone hitches left out; a step down kept only if the frames
    came under 40 ms or 25 % faster, else undone and held 5 min. Before, it fell to the lowest in each
    scene for nothing: lowest was ~12–30 % faster, still 100–180 ms. test/qualityGovernor.test.js.
    **After a camera cut** (quality.js `cameraCut`: the camera moved over 3 m or turned over ~26° in
    a frame; a film's cut, the walk or third person, another view) the window is forgotten and the
    next 3 s left out: those frames are what came into view being built, not the scene's pace. The
    ladder stepped on them (in `?scenario=winterMorning`, medium ↔ low 1–2 s after a cut, measured
    in a headless GPU Chrome), and a step changes the whole picture: the resolution, the grade, bloom,
    fog and the shadows (low was ~45 % brighter there: see the next point), every rebuilt material drawn plain for a frame
    (render/asyncCompile.js stand-ins, ~120 at a step) and the shadows gone until their depth
    programs are in: the flicker the user saw on changing the camera (2026-12-01). And where a step
    down never helps (the headless GPU Chrome: 55–70 ms at medium and at low), it was tried again every
    5 min, a step down and back each time; now 5, 10, 20, 40, then every 80 min.
  - **The tiers' brightness, the dark scenes** (branch `darkFog`, 2026-12-01): the x-ray and echo's
    screen overlay (render/anatomyVision.js: a full-screen quad, 96 % of a near black, under the
    figures) sat in a group that was only hidden by `setMode`, never at the start, so every scene on
    every tier was drawn under it from the round-3 x-ray work on: the Terrain CW showcase's summer
    afternoon (sun 2.27, exposure 1, dayF 1) at a fifth of its brightness, the great forest's "dark
    screen-aligned rectangle and stipple" (the fog volume's dithered steps and its edge showing against
    the near black), and the tier step: what came through the overlay was crushed further by medium's
    grade (its contrast S), so low read ~40 % brighter. The light, the exposure, the night and eclipse
    factors (view.js `applySky`) and the fog volume's bounds were all right. Now hidden until a vision
    is chosen (test/anatomyVision.test.js). Measured in a headless GPU Chrome (mean luminance of the
    frame, 0–255, before → after): winterMorning medium 25 → 154, low 34 → 158 (medium and low within
    ~3 %; the grade off at medium +3 %, bloom, shadows and fog ±1 %); the great forest at medium
    30 → 71, no rectangle, no stipple; the Terrain CW showcase at medium: the desert 21 → 137, the
    snow peak 16 → 85, the needle forest 12 → 40 (at low 140, 94, 57: the exposure the same on both,
    1; what is left between them is medium's own shadows under and in the dense crowns and its grade,
    not a brightness of the tier).
  - **The crews** (render/frigateCrew.js): full figures within the tier's `figFar` (medium 23 m,
    ultra 40 as before; ~20 draws each, ~12 more in the shadow: most of the dock's draws), their
    shadows within 2 × `figDetail`, posed every frame within 9 m, further by `animRates`; the crew's
    group matrix only (every figure's bones were composed a third time a frame).
  - **The sun's shadow** every other frame on medium and below (`shadowEvery`, at once on a refit).
  - **Trains** (render/railTrain.js): a car's door leaves merged while its doors are shut (a four-car
    train 288 → 148 draws; the city's trains were ~270 of its ~600 draws a frame).
  - **The surface's worker jobs** (render/worldSurface.js `chunkJobSteps`): gathered over frames
    within the meshing budget (a chunk's samples with the ramps' margin are ~170 000 voxels, ~800 000
    for a coarse one, 20–30 ms each): they were a fifth of the burning forest's frame and ~12 % of the
    dock's (its neighbouring places meshed in the background).
  - Tried and reverted: the GPU air left on the CPU while its readback is late (the city's air 40 →
    59 ms a frame, the dock's 19 → 24: the GPU's late steps cost less than the CPU's own).

  What is left, by its share of the frame at medium (CPU profiles):
  - **the simulation**: the city ~45–50 % (the heat step: the air 40–45 ms, the activity scans
    30–43 ms, the solid passes ~20 ms; the city is not quiet, so the heat steps at 20 Hz), the dock
    ~28 %, the forest ~30 %. At 5–6 fps the heat step runs every frame and the activity scans look
    at everything (K = 1): the cost falls as the frame does. The GPU air's round trip is 0.25–1 s on
    the shared iGPU (half its steps late); its uploads in the city ~7 MB a step;
  - **native time** (`(program)`, ~30–35 %): the GPU's own time and the driver; the GPU timer queries
    are not available under ANGLE here, so the GPU's frame was not measured apart;
  - **draw submission** (three.js renderObject, setProgram: ~8–10 %): the city's buildings (~140 draws
    and 1.3 M triangles a frame under one group), the windows' instanced frames (~0.7 M triangles),
    the stations (~80 draws: sign panels each with its own texture: an atlas would merge them), the
    figures (~20 draws each: one skinned mesh per figure would be ~3);
  - matrices (`updateMatrixWorld` ~3 % now), the crews' posing, `structure()` (2–6 ms a frame).
  So 30 fps at medium is not reached on this laptop: the view is ~75–120 ms and the simulation
  60–100 ms of each frame.
- **The city** (`?scenario=city`): 89 and 63 ms a step in two runs at dt 0.05, almost all of it the
  world's own step, not the city's life, police or riot (under 1 ms:
  [people-and-ai.md](people-and-ai.md#the-citys-police-and-riots)).
- **Motocross** (`?scenario=motocross`): 64–119 ms a step, the slowest 0.35 s (the 1.5 s spikes, a
  whole-world refresh every 50th step, are gone: the refresh is spread over the steps).
- **The rainy yard** (`rainyYard`): 33 ms a step (rain on solids at rest no longer wakes their
  blocks).
- **The sea battle’s and the kraken’s additions** (seaVisuals; measured with the machine at full load, so to be measured again): a boarding near the eye with its fallen falling as ragdolls was ~65 ms a step before the far-off ones were laid down at once (src/ship/deckRagdoll.js: physics only within 150 m of the eye, at most 4 falling a ship, 1/30 s steps); five bodies falling near the eye ~10–25 ms a 0.2 s step for the 1–2 s they fall; the kraken’s step ~0.95 ms at 1/60 s while crushing (was ~0.2–0.4); two ships in battle 7.1 ms a step (unchanged). The drawing: a torn sail’s holes ~3 ms once when its tear changes, the holes ~4 ms once when a mark is added, two draw calls for all holes, one for the ink; not timed in a browser.
- **The frame time on integrated GPUs with the AAA look** (phase AV, 2026-11-30; Intel UHD, headless
  Chrome on D3D11 at 1100 × 700, the machine shared; the frame times are quantised to the display's
  16.7 ms steps and swing by up to a third between runs, so take differences under ~20 % as noise).
  Frame time p50 / mean in ms, two windows each, draws and triangles a frame with the shadow pass,
  the view's own CPU time (the lap profiler):

  | Scene | Before, medium | Before, low | After (cull, nearer low), medium | After, low |
  |---|---|---|---|---|
  | dock (intro, held) | 67 / 68, 67 / 75; 549 draws, 2.7 M tris; view 46 | 83 / 89 (a fresh bake at 256 in it); 536 draws | 100 / 97, 84 / 91 (the same: the first load on a new origin, baking); 812 draws | 50 / 60, 50 / 61; 418 draws, 1.9 M tris; view 44 |
  | city | 133 / 129, 117 / 123; 1220 draws, 5.6 M tris; view 36 | 83 / 106, 67 / 106; 1003 draws | 133 / 128 (cull on or off the same) | (not measured) |
  | greatForest | 100 / 108, 167 / 164; 1090 draws, 6.9 M tris; view 96 | 167 / 168, 183 / 167; 706 draws | 100 / 120, 84 / 108; 843 draws, 5.7 M tris; view 71 | 83 / 94, 83 / 100; 614 draws, 4.5 M tris; view 55 |
  | furnishedHouse | 50 / 55, 34 / 57; 212 draws, 1.9 M tris; view 28 | 33 / 41, 33 / 44; 198 draws | (not measured) | (not measured) |

  The "after" runs were made before the mirror's beat (mirrorEvery) went in, the medium dock's while
  the new origin baked its layers. What the city showed, each switched in turn at medium (the
  frame's p50 / mean): as it was 133 / 128; the shadows off 133 / 135, the bloom off 133 / 144, the
  clouds flat 133 / 131, the firefly guard, grade and FXAA off 133 / 129: none of them; the water's
  mirror off 117 / 124; the resolution at half 100 / 116. So the city's frame on the laptop is
  the scene drawn twice (the mirror) and its pixels' shading, and the JavaScript (57 ms of laps, 36
  of it the view): no post pass or the sun's shadow is worth taking off on medium. The cull left out
  105 of 815 meshes in the city at night, 0 at the dock; the forest's draws 1090 → 843 at medium and
  706 → 614 at low. Not done: the scene's own shading cheaper on medium (its triplanar layers skip a
  projection under 3 % already; a dynamic resolution under the tier's), the mirror's and the main
  frame's measurements again with mirrorEvery, a quieter machine for the comparison.
- Scenes to fix while there:
  - the great forest's opening camera sits inside a tree crown;
  - `riverPatrol`'s opening camera faces away from the camp
    ([PLAN3 phase AK](../plans/PLAN3.md#phase-ak--river-patrols-in-the-great-forest));
  - the river camp fire's smoke is a large white cloud over the tents.

### The load time

- The load time (Intel UHD, ANGLE D3D11, the workstation shared): the shader programs now compile
  in the background (render/asyncCompile.js, on by default; `?asyncCompile=0` for three's own
  compile-when-drawn), the loading screen held till the surface and the programs are in (main.js
  settleScene); the black/white surfaces of the first try were one stand-in shared by every
  material (its colour never uploaded again). What is left:
  - the full figures still come in 2–2.5 minutes after the page opens: their sculpt in workers takes
    ~60–80 s on the loaded machine, then their programs compile. The figures' surface
    (operator/shader.js with operator/garment.js) was ~55 s to compile alone on D3D, ~30 s now
    (cloth and skinSurf called once, the noise's corners a loop); surf()'s id chain still inlines
    fbm and vn in every branch: one noise evaluation for the branch's scales, chosen first, would
    cut it again. Their programs could be started before the sculpt is done (the material does
    not depend on it);
    **2026-11-24:** done, and the sculpt's wait found: the page's thread handed each part to a
    worker as the last came back, so the sculpt stood still whenever the page was busy building
    the scene; the bare body's two parts were only asked for after the soldier's nine were in and
    compiled. Now each worker has its own list (operator/rig.js sculptParts), the bare parts are
    sculpted beside the soldier's, and a stand-in of three triangles starts the figures' program
    at once (operatorStub). Measured (squadClash, the machine shared): the sculpt in at 29 s
    (a lab page alone: 6–8 s for all eleven parts), the figures ready at 57 s after they were asked
    for, where it was 2–2.5 minutes. What is left is the program itself (~55 s on D3D beside
    the scene's own; a second visit takes it from the browser's cache in a few seconds): the
    loading screen's 20 s cap (main.js SETTLE_FIGS_S) still lifts before it, so the stand-ins show
    for about half a minute. Not measured again in the docks or the intro;
  - the library's materials (render/pbr.js) are one program per variant (two-sided, instanced,
    vertex colours, transparent: 5–10 of them a scene, ~3 s each on D3D, the voxel surface ~7 s);
    merging the variants (one side flag a uniform) would need three's key changed;
  - the compiles share the browser's one compile pool: a stand-in's small program waits behind the
    large ones (18 s at worst, the mesh not drawn meanwhile); first the stand-ins, then the rest
    in the order they are needed, would show the scene sooner;
  - the intro's film look (render/cinePost.js) and the material bake (pbr.js bakePBR) still compile
    their programs when first drawn (the page waits a few seconds, behind the loading screen);
  - two or three 2–4 s waits are left in the scene's own pass, behind the loading screen: a material
    drawn before whose program changes later (needsUpdate, an instance colour added: the gate knows a
    material by its kind of draw, not by three's program key) and the RawShaderMaterials (never
    gated) compile when drawn; the world's build itself holds the page 5–14 s at the start (CPU);
  - measured (loaded machine, three agents): the loading screen goes after ~35 s (intro), ~40 s
    (greatForest), ~50 s (city), not yet the 20–30 s aimed at: most of it the programs compiling
    in the shared pool;
  - after the loading screen the quality stepped down to the lowest on this machine: the governor
    now keeps medium where a step down does not make the frames smooth or 25 % faster
    (`perfTiers`, above).

### Tests

- Tests that fail only on a loaded machine or in a long batch (they pass alone; 2026-11-23, added to 2026-11-26): riverPatrols "a day: both squads out at 08:00…" (random: a boar, the dog's search; it still failed once in a batch beside a browser run), waveSpray "costs… per frame (the spray)" (13–35 ms against 16 with load), frigateCrew "a crew of 60… under a millisecond", forestCreatures "cost bounded", frigateBoarding "the men who go down fall as ragdolls…" (once, a fallen man inside her hull), sceneryPolish "the pasture: the herds keep to their ground…" (once in a batch), animalsHerds' cost bound, the cost bounds of introMovie and officeMovie ("the costs per beat"), submarine "…within a cost bound", kraken "its step is cheap", worldSurface's timing and batch tests ("the surface shaded again within a budget a frame", "a chunk meshed again: only its batch shaded with it"), carSight (the heater clearing the screen over minutes of simulated time) and riverBank ("driven to it, they stop at the edge and call").
- The full test suite runs about 35–40 min; the tests that fail now and then are listed in this
  subsection (under load, above; by seed, below).
- The tests that failed now and then are seeded (test/seed.js; TEST_SEED=n to try one over other
  seeds) and vehiclePerf measures this thread's CPU time. The two that failed over other seeds for
  reasons of their own are robust now (PLAN3 DI): the catacomb guards leave a door open one time in
  five and a round may take one door in two minutes, so the test waits up to four minutes for one
  opened and one closed; the dolphins' pod had one dolphin 16 m off one seed in eight (seed 7: it
  began a leap as the pod turned about, and leapt the old way): a leap now only along the pod's
  heading, a charge given up when its slot swings well behind it (seeds 1-12: 5.8-12.7 m at most).
  The whale's surfacings test and the fox's ("each kind spawns…": resting by day it stood its 40 s
  out now and then) were unseeded: seeded now. Other tests that draw from Math.random unseeded may
  still flake.
