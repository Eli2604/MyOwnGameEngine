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
  The numbers per scene are in [docs/TODO.md](../TODO.md#performance).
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
are in [docs/TODO.md](../TODO.md#performance).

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
  a frame; the cubes are drawn until the whole surface has been meshed once. Eight chunks are one
  draw call (a 32³ batch). Far chunks (beyond the quality's `lodNear`) are meshed at 2-voxel
  samples, overlapping their neighbours by one coarse sample so no crack shows.
- **The simulation on it**: per vertex, from the voxels round it (render/voxels.js shadeVoxel):
  a colour multiplier of the texture (scorching, soot, wet, foam, paint against the material's
  own colour), char (the char texture blended over it), wetness (a sheen, water in the hollows
  first) and the glow of hot material; the thermal view as it was. Only chunks with an awake block
  (sim/activity.js) are shaded again (the cubes too: render/voxels.js shades only the awake blocks,
  all of them after a rebuild, and uploads only what changed).
- **Materials** (render/pbr.js, render/pbrBake.js): 39 procedural materials (stone ashlar and
  rubble, brick, plaster, planks, beams, bark, soil, grass, sand, wet sand, gravel, cobbles, moss,
  thatch, roof tiles, shingles, iron, steel, glass, cloth, rock, concrete, the water's edge, char,
  ash, clay, rope, net, leather, burlap, straw, wrought iron, algae; for the forest leaf litter,
  needle litter and pine bark; for the city asphalt and paving), each a GLSL function of its tile baked once on the GPU into two texture arrays (albedo +
  height; normal + roughness + metalness), sampled triplanar, hex-tiled where the pattern has no
  courses (no repeat shows), with a large-scale variation, and weathered: dirt in crevices (the
  texture's hollows, the mesh's occlusion) and near the ground, moss on what faces up. A triangle
  between materials blends its corners' materials by height. `material(name, opts)` gives the same
  surfaces to modelled meshes (the API is at the top of render/pbr.js). The bake's programs are
  compiled in parallel and its loops kept as loops (the D3D compiler unrolled them into a 27 s
  compile); three r169 does not make an array render target's mip levels, so pbr.js makes them.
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

What medium and below also leave out for the frame (docs/TODO.md Performance): the sun's shadow map is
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
open, docs/TODO.md). The bloom
takes only what is over its threshold (a soft knee), each pixel's share clamped (render/post.js
`BLOOM_CLAMP`, 4).
