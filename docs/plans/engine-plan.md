# The engine plan: how it runs

Written 2026-12-11 (branch `todoPlans`, PLAN3 FX) when [docs/TODO.md](../TODO.md) was split into three plans. This one
holds **how the engine runs**: the "one engine" leftovers, performance and culling, seamless areas and streaming, the
solvers and physics cores (the GPU solvers, the shared physics for boats and aircraft), the three.js/WebGPU path,
scene files and saves, stability, and the test and verification tooling. The look is in the [AAA plan](AAA-plan.md)
(its section 2 is the renderer question: linked here, not repeated); what you can do, and the known bugs, in the
[features plan](features-plan.md). What is done is recorded under its phase in [PLAN3](PLAN3.md).

**How an item reads.** `ENG-n` is its stable ID; "(was TODO 52)" its number in the old list (the list before the split
is in git at 9f1b188c, docs/TODO.md). Then its **status** (open, in progress, done — with its PLAN3 phase), its
**priority** (P1 next, P2 soon, P3 later) and its **size** (S a day's agent run, M two to three, L a week or more).
**The priorities are first guesses** from the old list's wording and order, for the user to adjust.

Counts: 25 items before 2026-12-16 — 21 open, 4 in progress; P1 3, P2 10, P3 12. (Since: ENG-13 partly done in GF; ENG-81 and ENG-90 partly done in GK; ENG-81 further and ENG-121, ENG-122 in progress in GL; ENG-120 … ENG-126 added by GF, all open: P1 2, P2 3, P3 2; ENG-130 … ENG-137 added 2026-12-16 (the ship on the engine): P1 5, P2 2, P3 1; ENG-130 … ENG-133 done and ENG-134 partly done in GN; ENG-127 added and done with FEAT-177's third pass; ENG-128 added and done in GR.)

## One engine

The request (the user, 2026-12-03): the same thing was done in different ways in different scenes, so a fix in one did
not reach the others; merge each into one shared module with its quality tiers, make every scene use it, and keep a
checklist each showcase is verified against. The audit: [docs/engine/engine-audit.md](../engine/engine-audit.md) (24
systems); every merge is done (DT, DU, DV, DX, DZ–EK; checked 2026-12-10 in [FP](PLAN3.md#phase-fp--the-backlog-verified))
but the first item here.

- **ENG-1** · open · P3 · M — **Poses and frames** ([audit 21](../engine/engine-audit.md#21-poses-and-frames-p3-m)): a
  `Pose { p, q }` for the ~10 per-kind toWorld/toLocal/Rot functions (still as the audit lists them, 2026-12-10).
- **ENG-2** · open · P3 · M — **What the done merges left**: the metre LODs of the quality tiers (apes' `lod`,
  seaLife's `far`) onto lod.js; sim/treeDetail.js's own LCG (onto the named seeded streams); the ground lookups of their
  own geometry (the audit's list), your wave-height `waterAt`, a ship section's tilted sea (EC); ~24 point systems their
  owners move (EB); the squad's own grid round the team (its parkour links and covers) beside the guards' lattice, the
  crowd's, the birds' and the whales' steering their own (EE); the people pools per owner, the hand-built pilot, the
  single figures of the walk and the editors (ED); the world's AO and bloom on the editor stage, its quality tiers (EJ);
  the torpedo, the rig's preview, the voxels by their strength on the one blast (EF); the per-kind ray hits, a round's
  water entry (EF); the frigate's rigging as static shapes (EG); the garment drape's one-off settling (`drapeGarment`)
  still sim/clothDrape.js's own (EX); the Rig's and the editor's panes through navPane (EH).
- **ENG-3** (was TODO 47's left) · open · P3 · M — **One collision rule, everywhere**
  ([FD](PLAN3.md#phase-fd--one-collision-rule-what-breaks-and-what-is-marked-by-force-and-material)): the bullets, the
  hail, the vehicles' crashes, the rams through walls and the people's blows keep their own models (each a regime of its
  own); no mark on a moving body but a dent; a burst's pieces are hulls, not the thing's shape fractured; only cloth
  tears for real.
- **ENG-4** · open · P3 · M — **Zones on the shared systems** ([CO](PLAN3.md#phase-co--gravity-and-time-zones-and-their-spells)):
  bullets bending; the voxel water in a zone; the nav grid round a zone; a float clip of its own; a ward; the GPU air
  with zones.

## Performance and culling

- **ENG-5** · partly done ([GC](PLAN3.md#phase-gc--the-load-time-and-the-frame-at-medium-perfload): measured in five scenes, `structure()` cut; the rest ENG-90–95) · P1 · M — **30 fps at medium is not reached on the laptop**: the GPU air's readback,
  `structure()`'s scan, the activity scans, draw submission
  ([performance: step and frame times](../engine/performance-and-rendering.md#step-and-frame-times)).
- **ENG-6** · done for windowEntry ([GC](PLAN3.md#phase-gc--the-load-time-and-the-frame-at-medium-perfload): 42.5 → 24 s cold, 31 → 20 s warm; the figures' stand-in; the rest ENG-93, ENG-96) · P1 · M — **The load time**: 35–50 s against the 20–30 aimed at; the figures' program, the material
  variants (fewer since EI: the hand-made props share the library's programs), the compile order
  ([performance: the load time](../engine/performance-and-rendering.md#the-load-time)). Three r187 added shader
  programs' compile time at load (FV).
- **ENG-7** (was TODO 38's left) · open · P3 · M — **Culling, a third pass**
  ([FI](PLAN3.md#phase-fi--culling-second-pass-bounds-for-what-a-shader-moves-the-worlds-batches-hidden-the-far-crowd-by-camera)):
  20 lines that still switch three's test off in files another branch worked in (operator/rig.js 7, clothFigure.js 3,
  hairGroom.js 2, kitGear.js 1: a figure's own parts, culled with him at run time; rig/ 7: the Rig's overlays); a hidden
  figure's cloth and hair still step; furniture and props are not occludees; mesh occluders hide nothing; no cells or
  portals for interiors (a batch seen through a very small opening is found by rays); the far crowd is not hidden man by
  man; 10 and 3 pixels of 921 600 differ at wolfValley's edge at two of four poses (not found yet).
- **ENG-8** · open · P3 · M — **Big worlds' simulation costs**: the run-off ~150 ms a simulated second on a 72 m terrain
  in heavy rain (a coarser grid for big worlds; CX); the Terrain editor's weather preview capped by the sim's speed on a
  big world (~0.5× real time at 5 M voxels; CW); painted vegetation still rebuilds the whole scene (CN, CP).
- **ENG-9** · open · P3 · S — **The kraken is a flat stand-in for seconds after a jump to its beat**: compile its
  programs ahead ([creatures: known limits](../engine/walk-through-and-creatures.md#known-limits)).
- **ENG-10** · open · P3 · S — **Entering the walk froze the headless page 33–44 s the first time**; the bfcache path
  not measured (headless CDP never caches the page).
- **ENG-11** · open · P2 · S — **The crater's re-meshing costs a ~3 s frame** after a meteor strike (the meshing falls
  back to the main thread; DC).
- **ENG-12** · open · P3 · S — **Work still on the main thread**: the sculpt's near bake (CM). (A garment's drape the
  first time and a body mesh's flesh basis are made in workers since [GK](PLAN3.md#phase-gk--the-frames-after-a-group-is-placed-and-campnights-draws-p1frames).)
- **ENG-80** · open · P2 · L — **An edit builds the whole place's voxels again** (main.js `load(scene, false)`:
  createSimulation, 0.2–1.2 s in one frame on windowEntry, portCity, dunes, rescueTeam; GB): the surface is kept since GB,
  but placing a group or an object that adds no voxels need not rebuild them at all (the group's members added to the
  world as it is; an object voxelized into the world in place, as models/terrainRebuild.js does for a terrain's brush).
- **ENG-81** · partly done ([GK](PLAN3.md#phase-gk--the-frames-after-a-group-is-placed-and-campnights-draws-p1frames), [GL](PLAN3.md#phase-gl--the-frames-after-a-group-is-placed-a-crossing-and-a-boat-put-on-the-water-p1engine)) · P1 · M — **Frames of 3–9 s after a group is placed**: the figures' garments
  draped on the main thread (a CPU profile of a group placed in windowEntry: 16.6 s of 20 in sim/clothDrape.js,
  drapeGarment, bodyDistance; GB). Done: the drape in a worker (sim/clothDrape.worker.js), the flesh basis in a worker
  (operator/fleshBasis.worker.js). windowEntry, a squad placed (the laptop, shared, medium): the longest frames
  16.4 / 15.8 / 11.8 s → 2.7 / 0.9 / 0.8 / 0.5 s, the drape's 40 s of main thread → none. Left (the frames of 0.5–0.9 s
  and the placing frame itself): the first build of a groom (hairGroom.js `cached` rebuild ~0.6 s), the weapon kind's
  clips baked (rig.js weaponClips → makeClip ~0.45 s), program switches and compiles (~0.55 s), the editor's
  annotations refreshed on the rebuild (~0.47 s), the rebuild itself (ENG-80, ~0.46 s). GL: a groom's hair made in a
  worker (operator/hairBuild.worker.js), a weapon kind's clips baked when first played, the bare body's parts and skin
  weights spread over frames, the notes' pins no longer refreshing the outliner every 120 ms: the longest frames
  1 001 / 598 / 579 / 544 ms → 547 / 396 (the placing frame) then 256 / 209 / 156, the frames over 100 ms 2.3–5.6 s →
  0.8–1.7 s. Left: the placing frame (the rebuild, ENG-80, ~0.45 s) and a program used before its compile is done
  (`getProgramInfoLog` at its first draw, up to ~0.55 s now and then).
- **ENG-82** · open · P3 · S — **An object deleted re-rolls the objects after it**: each own object is still seeded by its
  index in the scene (models/voxelizer.js placeObject; the generated vegetation is by its place among it since GB), so
  deleting one gives the rocks, crowns and walls after it another shape and the surface meshes them again.

## Seamless areas and streaming

- **ENG-90** · partly done ([GK](PLAN3.md#phase-gk--the-frames-after-a-group-is-placed-and-campnights-draws-p1frames)) · P1 · M — **campNight's draw submission**: 1 391 draws a frame, 45 ms in the view
  at medium (median 65.6 ms) ([GC](PLAN3.md#phase-gc--the-load-time-and-the-frame-at-medium-perfload)). Done: the
  carrier deck's jets drawn beside you, the drone camp, the solar park's rails, the cables and the deck's fittings merged
  by material: 1 415 → 959 draws a frame (−32 %), the view's lap 88.6 → 80.7 ms, the median frame 143 → 123 ms on the
  shared, loaded laptop. Left: the deck's jets still ~13 draws each (200), the surface's chunks (52 and 83 into the
  shadow), the camp's small props on the root (~90: boxes and cylinders of gunmetal, aluminium, fabric), the cars' and
  boats' parts into the shadow (~45), sea life (42), the figures (~150).
- **ENG-91** · open · P2 · M — **portCity's frame**: GPU ~41 ms a frame and the view ~38 ms on the CPU (three's draw 18,
  wave spray's per-particle step 5.5); the surface still meshing ~10 ms a frame 40 s after the load (chunks marked
  changed again: water or the city's changes; ~6 ms gathering, ~4 ms re-shading) ([GC](PLAN3.md)).
- **ENG-92** · open · P2 · M — **rescueTeam's activity scans**: `updateActivity` and `gasRows` scan the whole world each
  frame at this frame rate (K = 1), ~12 ms of a 65 ms frame; the remaining single scan in `structure()`; make them
  incremental ([GC](PLAN3.md)).
- **ENG-93** · open · P2 · S — **The figures' program, cheaper to compile**: 48.7 s alone on D3D against 0.55 s for a
  standard material; the noise evaluated once for all parts (a5ece400, reverted until its close-ups match the old look),
  the part-id branches flattened, the camouflage's octaves; compare close-ups before and after ([GC](PLAN3.md)).
- **ENG-94** · open · P2 · S — **dunes' hitches**: whole-buffer uploads from `projectObject` (`bufferSubData` 4.4 s of a
  10.3 s profile); find the buffer and upload only its changed range ([GC](PLAN3.md)).
- **ENG-95** · open · P3 · M — **The GPU air's merge and compare** (~1 ms a frame in windowEntry, 7.7 in rescueTeam): the
  GPU would have to report which blocks changed (a kernel change) ([GC](PLAN3.md)).
- **ENG-96** · open · P3 · S — **Late materials and the load's checks left**: plastic, glass, rope and brass first drawn
  15–65 s into a cold load; the stand-in figures and their switch to the full program not yet seen in the browser; the
  other four scenes' loads before and after not measured ([GC](PLAN3.md)).
- **ENG-13** (was TODO 52) · partly done ([GF](PLAN3.md#phase-gf--areas-side-by-side-the-rest-the-crossing-made-ahead-the-builds-off-the-page-cars-over-borders)) · P1 · L — **Moving between areas seamlessly: what is left**
  ([FS](PLAN3.md#phase-fs--areas-side-by-side-walked-and-driven-across-the-one-next-door-drawn-as-if-close),
  [FU](PLAN3.md#phase-fu--areas-side-by-side-finished-the-crossing-made-ahead-the-neighbours-life-what-flies-over-the-citys-kerb),
  [GF](PLAN3.md#phase-gf--areas-side-by-side-the-rest-the-crossing-made-ahead-the-builds-off-the-page-cars-over-borders);
  [world-and-places.md](../engine/world-and-places.md) "Areas side by side"). GF did: the places built ahead in the
  worker again (it had not loaded since 2026-11-19: a bare `three` in its imports), in the right order (the area you go
  to first); the area you go to made one that runs on the way; what the frames after a crossing made at once made ahead
  or kept (programs, cars' bodies, trains, grass, the sea's depth, stand-ins, the sweep); the Fantasy isle's gaps walked
  (village → island, → siege, → frigate and back); a car driven over a border in the browser (the core's collider
  meets the area beside; a car held short of one not built) carrying its voxels; a neighbour city's residents and
  traffic within the tier's budget; edges open from every area. What is left is ENG-120 … ENG-126: the crossing still
  over twice a frame (the Port city 2–4 ×, the Fantasy isle far more), a neighbour's surface gathered in a worker, and
  the rest below. The request, kept: in a world of several areas (the Fantasy world, the port city, the island, the
  carrier, an HQ with its rooms — src/main.js `activateZone`, `updateProxies`, sim/prebuild.js and its worker,
  render/proxies.js) you walk or drive from one area into the next without a break, the neighbouring areas built ahead
  and drawn with their real renderers by distance (the same ladders, the culling of EY/FI), the border crossed without
  a stop (bodies, vehicles, projectiles and the weather handed over; the next area's simulation at a lower rate while
  near), memory within a budget per tier.
- **ENG-120** · open · P2 · M — **A neighbour's full surface gathered in a worker** (ENG-13's, not done in GF): its
  chunks' samples are gathered on the page's thread (8–12 ms a frame near it, render/worldSurface.js
  `gatherFineSteps`). The mesh worker would need the area's `mat`/`flags` (a copy of ~2 bytes a voxel per area
  sent once, or a SharedArrayBuffer, which needs the page cross-origin isolated: scripts/serve.mjs's headers).
- **ENG-121** · in progress ([GL](PLAN3.md#phase-gl--the-frames-after-a-group-is-placed-a-crossing-and-a-boat-put-on-the-water-p1engine)) · P1 · M — **The Port city's crossing within twice a frame**: after GF the worst frame within 1.5 s
  of the harbour ↔ highway crossing is 90–106 ms against a 36 ms frame (2.5–3 ×; 268–304 ms on the base the same day),
  the crossing's own work 11–26 ms. What is left in the frames after it: the first draws of the new area (its trees'
  leaves shaded, the grass's first scan of an area not yet kept, the surface's shading: render 50–70 ms against 25–35),
  a program still linked at its first draw on D3D now and then (55 ms: a standard material on an instanced mesh, its
  program compiled in the background and reported ready), GPU uploads (a thousand `bufferSubData` in one frame). A warm
  draw of what is made ahead into a 1×1 target, and the grass's first scan made with its trees in prepareWorld, are the
  next steps. GL: a surface not whole yet after a crossing (its area not made ahead in time: `adopted: false`) was
  meshed in as many whole jobs as the pool took in one frame (250–370 ms); in play it is gathered within 12 ms a frame
  now (render/worldSurface.js `playSendMs`, view.js `inPlay`), as behind the loading screen it still takes them all. The
  worst frame within 1.5 s of the three crossings, against the run's median frame (the laptop shared and loaded: the
  medians themselves 71–166 ms): 699 / 572 / 516 ms (7–10 ×) → 450 / 300 / 350 ms (2.1–4.5 ×). Not yet twice a frame.
  Left: a program used before its compile is done (`getProgramInfoLog` at its first draw, up to 370 ms in the shadow
  pass and 330 in the main), GPU uploads (~1 000 `bufferSubData` in one frame).
- **ENG-122** · in progress ([GL](PLAN3.md#phase-gl--the-frames-after-a-group-is-placed-a-crossing-and-a-boat-put-on-the-water-p1engine)) · P1 · M — **The Fantasy isle's frames after a crossing**: after GF the crossing's own work there
  is 22–69 ms (was 91–1269), but the worst frame within 1.5 s is 233–550 ms against a 50–117 ms frame before it
  (gap.mjs, the areas made ahead first). In them: the voyages' boats put on the water of the place walked into
  (voyage/voyages.js `putFloat`: their floats' equilibrium and tuning in the first step, 40–150 ms), the new area's
  first draws, its people's first figures. Its page's frame alone is 50–350 ms on the laptop. GL: a float's rest
  (sim/buoyancy.js `equilibrium`) and its first tuning kept by its spec and state, so a boat put on the water again
  (the same spec, the same sea) costs nothing (node: 8–27 ms of rest and 34–52 ms of tuning a boat → 0 ms the second
  time). Left: the first time a boat's spec is put on the water, the new area's first draws and figures.
- **ENG-123** · open · P2 · S — **An area's first step is one long frame** (on the way to the border now, not after it:
  every part awake, its lists made, ~150 ms on the highway): spread it (the first steps with the activity's sleep
  carried from the build) or take it in a worker.
- **ENG-124** · open · P3 · S — **The sea life made again at each crossing** (render/seaLife.js `build`, 19–25 ms):
  keep it per world as the cars' bodies are.
- **ENG-125** · open · P2 · S — **A neighbour city only built ahead has no life to draw**: world.city is made by
  createSimulation, so its residents and traffic show only once it runs (walked up to within 40 m, or crossed into
  before). A city's life seeded in the build (or a cheap stand-in crowd from its layout) would show it from afar.
- **ENG-126** · open · P3 · S — **The Fantasy village → siege gap's middle**: the siege's timbers stand over a 2.75 m
  drop at the middle of the village's south edge; the gap is crossed further east. Bridge it in the scene (a ramp) if
  the middle is the way in.
- **ENG-14** · open · P2 · L — **Larger worlds streamed in seamlessly** (old "Later: scale and rendering"): levels of
  detail and occlusion culling instead of places built on arrival. (The rendering half of that line — GI, shadows, TAA,
  reflections, volumetric media, authored models — is the [AAA roadmap](AAA-plan.md#4-the-roadmap).)

## Solvers and physics cores

- **ENG-15** · in progress (per the old list; no branch named) · P2 · L — **The grid solvers on the GPU**: heat, air,
  smoke and water with WebGPU compute, the CPU kept as fallback. Goes with [AAA A15 and decision D12](AAA-plan.md#5-what-the-user-needs-to-provide-or-decide).
- **ENG-16** · in progress (per the old list; no branch named) · P2 · L — **One rigid-body core** for vehicles, debris,
  props and ragdolls.
- **ENG-17** · open · P2 · L — **Boats and aircraft on the shared physics**: boats, the helicopter and the jets still on
  their own models ([vehicles: known limits](../engine/vehicles.md#known-limits)).
- **ENG-18** · open · P3 · L — **A general navigation mesh** for walkers and vehicles (old "Later: AI and tools").

**The ship on the engine** (requested 2026-12-16 after a read-only audit of src/ship, sub, harbour, camp, voyage: the
frigate is simulated three ways (voxels at her berth; a stashed hull of scalars under way with its own fire, damage and
rig; the sub a copy of her hull) where the engine has moving voxel bodies, fire on them, holes and water aboard, lines
and cloth that tear, part and burn, hull contacts and grounding; and sim/ imports src/ship in five places). Each move
comes with an engine test for the ship case.

- **ENG-130** · done ([GN](PLAN3.md#phase-gn--the-ship-on-the-engine-shipengine)) · P1 · S — **Direct duplicates onto the engine**: frigateWorld.js stepStashFire → physics/chunkFire.js
  stepChunkFire; guns.js stepBall's water skip → ballistics.js resolveImpact (class water); the shot's voxel breaking
  (worldHooks.strike, breakEnergy) → a public energy-budget penetrator from tankGun.js penetrate.
- **ENG-131** · done ([GN](PLAN3.md#phase-gn--the-ship-on-the-engine-shipengine)) · P1 · M — **Flooding by the engine**: shipDamage.js stepDamage and subSim's leaks → buoyancy.js holes
  and water aboard on her body (leaks as holeBoat holes); the engine gains pumps (an outflow) and settling on the bed.
  Test: a breach lowers her freeboard and lists her by Archimedes; the pumps hold a small leak.
- **ENG-132** · done ([GN](PLAN3.md#phase-gn--the-ship-on-the-engine-shipengine)) · P1 · M — **The rig's lines as engine lines**: shipParts.js's breakN table and overload timers →
  lines.js makeLine hemp kinds near the eye (part, roundThroughLines, blastLines); rigTensions the far estimate. Test: a
  sheet parts when the sail's load passes its breaking load.
- **ENG-133** · done ([GN](PLAN3.md#phase-gn--the-ship-on-the-engine-shipengine); shipFire.js's own tearing of a burning sail left to ENG-136) · P1 · M — **Sail damage read from the cloth**: no scalar torn increments (rigStruck, blastAboard,
  stepSails' split and blow-out): the net's tear (tornOf), a coarse net far off; a net-level cloth fire in lines.js (heat
  per cell, spread, burning scraps) so igniteSail is an adapter. Test: a sail in a gale vs at rest; a sail burns through.
- **ENG-134** · partly done ([GN](PLAN3.md#phase-gn--the-ship-on-the-engine-shipengine): the ram's and the bed's laws, the frame ragdolls, no sim/ → ship/ imports; the hulls as PhysicsWorld bodies and the links as joints left, with ENG-135) · P1 · M — **Collisions, links and ragdolls aboard by the engine**: tactics.js stepCollisions and
  stepLinks → hull bodies in the shared PhysicsWorld (as boatCore.js) and DistanceJoints; a ragdoll in a moving frame in
  sim/bodyRagdoll.js (deckRagdoll.js's), removing the sim/ → ship/ imports. Tests: a ram holes the struck ship; rock
  holes a keel, sand only drags.
- **ENG-135** · open · P2 · L — **One 6DOF hull for everything afloat**: buoyancy.js stepBody and boats.js stepDrift one step
  with a foil list and external loads; hullDynamics.js and subDynamics.js coefficient sets; one sail-aero function for
  the dinghy and the frigate.
- **ENG-136** · open · P2 · L — **The frigate as engine voxels at sea** (movingBody.js, no stash): her object's materials
  (objects/shipObject.js) the source; shipFire.js's combustion gone, burnt planking floods (plankHoles). Test: a gun's wad
  lights her oak hull under way, it spreads, not below the waterline.
- **ENG-137** · open · P3 · M — **The leftovers**: spars that break under bending (masts), cargo that shifts, an engine
  anchor for any float, an underwater blast on any float.

## The renderer path

- **ENG-19** · open · P3 · S — **After three r187 (FV), and towards WebGPU**: the D3D compiler's warnings (our
  functions' early returns: a later tidy); the probe grid (AAA A4) and the two-cascade SunLight (AAA A12) on WebGL; the
  extra programs' compile time at load (ENG-6). WebGPU/TSL is [AAA A15](AAA-plan.md#4-the-roadmap), its timing decision
  D12; the renderer question is [AAA section 2](AAA-plan.md#2-the-renderer-question-three-r169-webgl2-and-webgpu).

## Scene files, saves and stability

- **ENG-20** (was TODO 7's left) · open · P2 · M — **Scene files and the bake**
  ([DH](PLAN3.md#phase-dh--the-editors-files-new-open-save-as-bake-scenes-as-data)): the renderer's meshes not baked; an
  every-place bake of the Port city large and read whole; the big worlds' generators (fantasyWorld, portCity) still the
  source of their files (the films' scripts are their files' own now: DO); Save in place needs the File System Access
  API (else a download).
- **ENG-21** · open · P2 · M — **Saves of every place visited** (old "Later: game layer";
  [editor: known limits](../engine/editor-and-tools.md#known-limits)).
- **ENG-22** · open · P2 · S — **A library edit's last writes can be lost when Chrome is closed at once** (its storage
  written lazily: the MCP client waits a few seconds before it ends; FT).
- **ENG-127** · done (FEAT-177's third pass, no phase) · P2 · S — **The project library loaded lazily**: at start only
  public/library/objects/index.json and the entries newer than this browser's (8 at a time, made known to the world at
  once: one rebuild of a scene waiting for its models, not one per entry); an object's .glb fetched when first needed
  (placed, opened, edited, an example that names it), from one place (editor/modelStore.js files: the remote source,
  the same request at the same time shared, then kept in IndexedDB); a newer entry drops the old files. On a fresh
  profile, windowEntry&mode=edit: the editor up in 8 s (was 40–42 s), all 271 entries in at 21–25 s (was still loading
  after 4 min, entry and .glb one by one: about 63 MB), 0.1–3 MB fetched at start.
- **ENG-128** · done ([GR](PLAN3.md#phase-gr--the-rigs-as-files-rigfiles)) · P2 · M — **The rigs as data, not code**: the
  per-item rig tables (the dragon's, phoenix's and helicopter's acts; the vehicles' moving parts, seats and boarding
  clips; the doors' rules; the vehicle interactions; the animals' clip settings; the bikes' joints and looks; the SUV's,
  tank's and rocket truck's joints; the terminal's cranes and carriers; the film camera's moves) are rig files in
  public/examples/rigs/ attached to their 📦 objects, bundled by src/rig/rigFiles.js (JSON imports) and read by the
  code that drives them; a file saved in the editor is kept in the browser and read in their place from the next load.
  Joints are driven from a state by one allocation-free loop (rigFiles.js jointsPose: 600 joints in 0.015 ms).

## Tests and verification

- **ENG-23** · open · P2 · M — **Automated screenshot comparisons and frame-time budgets per scene; a profiler view in
  the app** (time per solver per step). Wanted, noted again 2026-12-10 (FP), not built. FP's scripts (one tab over the
  DevTools protocol: load a scene, wait for `fire.sceneReady()`, place the camera in the sim's frame, run a probe,
  capture) are the start of the first: a list of (scene, camera, wait) with a reference image each and a
  pixel-difference budget, and `fire.view`'s frame times kept per scene against a budget per tier. (The tests that fail
  only under load: [performance: known limits](../engine/performance-and-rendering.md#known-limits).)
- **ENG-24** · open · P3 · M — **Still to see in a real browser**: *Weapons and the view* (CV; node-tested): a dropped
  magazine not seen (none dropped in 25 s), not listened to (headless). *Not all seen yet*: sculpting with the bare
  body and mouse-wheel zoom in sculpt mode (CM); the new bikes (CQ); Objects beyond the 2026-11-28 check: import,
  export, the Rig's and the Story's use (CT); the snow's new cover in the spell hall (DY); the plate carrier over cloth
  (CM). *Not seen or heard*: the dog's scent (BZ, no scene shows it); the floor's creak not listened to. *Done in node,
  mostly not seen* (PLAN3 BI–BU): voyages, a shipyard repair, the intro at speed on a GPU, the ballistics' and the sea's
  sounds, the forest floor, hail, the castle's court, the submarine, the feast; the saves, Access tabs and profiler on an
  idle machine. *AV, written but not seen* ([AV](PLAN3.md#phase-av--the-aaa-look-on-the-other-scenes)): the scanned sets
  at the dock, in the great forest and the city; the steam's wisps; the scenes dressed 2026-11-30 (the carrier's
  non-skid deck and painted hull, the house's rooms, the camp, the armour range's grass, the tank field's tree lines,
  the city's canopies); the city and house not re-measured at medium and low; the frame times again with the mirror's
  beat on a quiet machine. *Faces*: the close-ups in the scenes (the captain's papers, the intro's gentleman) taken
  again (BV). *The Terrain editor's looks* (CW, CX): the browser's captures were dark, the looks not judged. *The older
  list*: poses, sounds, film cameras, sailing, driving, the gate, the seated drivers and the crash, the riot, the reef's
  GPU frame time, the dolphins and the whale, the colossus and the spray, the armour range, the crash's ragdoll, the
  furniture fire, the seamen's and villagers' clothes (most covered by node tests only).
- **ENG-25** · open · P2 · S — **On a discrete GPU** (not to be had on the laptop's integrated GPU): that auto starts at
  high and climbs to ultra, and each tier's cost ([CF](PLAN3.md#phase-cf--quality-scales-with-the-hardware-the-audit));
  AAA decision D11.
