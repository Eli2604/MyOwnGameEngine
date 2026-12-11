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

Counts: 25 items — 23 open, 2 in progress; P1 3, P2 10, P3 12.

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
- **ENG-12** · open · P3 · S — **Work still on the main thread**: a garment's drape the first time (0.3–0.6 s a
  garment); the sculpt's near bake (CM).
- **ENG-80** · open · P2 · L — **An edit builds the whole place's voxels again** (main.js `load(scene, false)`:
  createSimulation, 0.2–1.2 s in one frame on windowEntry, portCity, dunes, rescueTeam; GB): the surface is kept since GB,
  but placing a group or an object that adds no voxels need not rebuild them at all (the group's members added to the
  world as it is; an object voxelized into the world in place, as models/terrainRebuild.js does for a terrain's brush).
- **ENG-81** · open · P1 · M — **Frames of 3–9 s after a group is placed**: the figures' garments draped on the main thread
  (a CPU profile of a group placed in windowEntry: 16.6 s of 20 in sim/clothDrape.js, drapeGarment, bodyDistance; GB):
  the view stands still meanwhile. Drape in a worker, or keep the drapes by design and body across rebuilds (ENG-12).
- **ENG-82** · open · P3 · S — **An object deleted re-rolls the objects after it**: each own object is still seeded by its
  index in the scene (models/voxelizer.js placeObject; the generated vegetation is by its place among it since GB), so
  deleting one gives the rocks, crowns and walls after it another shape and the surface meshes them again.

## Seamless areas and streaming

- **ENG-90** · open · P1 · M — **campNight's draw submission**: 1 391 draws a frame, 45 ms in the view at medium
  (median 65.6 ms) ([GC](PLAN3.md#phase-gc--the-load-time-and-the-frame-at-medium-perfload)): batch or instance what
  repeats (tents, crates, the camp's props, the boats' parts), merge static meshes by material.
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
- **ENG-13** (was TODO 52) · open · P1 · L — **Moving between areas seamlessly: what is left**
  ([FS](PLAN3.md#phase-fs--areas-side-by-side-walked-and-driven-across-the-one-next-door-drawn-as-if-close),
  [FU](PLAN3.md#phase-fu--areas-side-by-side-finished-the-crossing-made-ahead-the-neighbours-life-what-flies-over-the-citys-kerb);
  [world-and-places.md](../engine/world-and-places.md) "Areas side by side"). Done but for the hitch's last frames: the
  crossing's own work is 60–90 ms (was 150–330), but the worst frame within 1.5 s is still 220–400 ms against a 50–67 ms
  frame on the loaded laptop (the frames after it: the new area's first simulation steps, GPU uploads, a shadow program
  compiled at once) — the aim: within twice a frame (the first steps spread or run ahead, the shadow programs compiled
  ahead). Also left: a neighbour city's residents and traffic (src/city/life.js) not drawn; a neighbour's full surface
  still gathered on the page's thread (sooner: coarse chunks reduced in the worker); a car carried in carries no voxels
  (drawn by its shaped body); what flies from a neighbour back into the area you are in (its edges are open only while
  it is the one that runs). Not shown in the browser: a car over a border (the test driver's car took no throttle; node
  tests only) and the Fantasy isle's village → island and → siege gaps (the areas beyond not built ahead in 200 s;
  village → frigate crossed). The request, kept: in a world of several areas (the Fantasy world, the port city, the
  island, the carrier, an HQ with its rooms — src/main.js `activateZone`, `updateProxies`, sim/prebuild.js and its
  worker, render/proxies.js) you walk or drive from one area into the next without a break, the neighbouring areas
  built ahead and drawn with their real renderers by distance (the same ladders, the culling of EY/FI), the border
  crossed without a stop (bodies, vehicles, projectiles and the weather handed over; the next area's simulation at a
  lower rate while near), memory within a budget per tier.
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
