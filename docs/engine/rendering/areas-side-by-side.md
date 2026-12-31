# Areas side by side: the neighbours by distance, the crossing, the memory

How a world of places (the Port city, the Fantasy isle) draws and runs its neighbouring areas within one budget per
tier, and what is made ahead so that walking or driving over a border does not stop the page. The places themselves:
[world-and-places.md](../world-and-places.md). PLAN3
[FS](../../plans/history/plan3-fo-fz.md#phase-fs--areas-side-by-side-walked-and-driven-across-the-one-next-door-drawn-as-if-close),
[FU](../../plans/history/plan3-fo-fz.md#phase-fu--areas-side-by-side-finished-the-crossing-made-ahead-the-neighbours-life-what-flies-over-the-citys-kerb),
[GF](../../plans/history/plan3-ga-gq.md#phase-gf--areas-side-by-side-the-rest-the-crossing-made-ahead-the-builds-off-the-page-cars-over-borders).

## The budget

render/quality.js `areas`, read through `LIVE.areas`; sim/areas.js `areaSchedule`. By the camera's distance to each
area's box:

- the nearest `full` within `fullNear` m are drawn with their full look (render/scenery.js level 0: the same
  WorldSurface, props, trees, torches and doors as the area you are in, built in the background a few ms a frame);
- the rest by the size ladder; past `coarseFar` only the stand-in;
- a built neighbour within `simNear` steps `simHz` times a second (one step, one area a frame, never on a frame already
  over; none in the 2 s after a crossing);
- the built areas hold at most `memMB` (60 % of it for the worlds built ahead, sim/prebuild.js `maxBytes`; the farthest
  parked areas past `dropFar` let go).

| Tier | In full | Stand-ins past | Neighbours running | Memory |
|---|---|---|---|---|
| ultra | three within 260 m | | 8 steps a second | 2400 MB |
| medium (the laptop) | one within 120 m | 1200 m | within 60 m, 2 steps a second | 1000 MB |
| lowest | none | | none | |

(The other tiers' numbers are in the `areas` row of render/quality.js.)

## The crossing

Crossing a border on foot or at the wheel changes the view's world (render/view.js `setWorld`), timed by part
(`view.setWorldMs`, each renderer's `renderers.lastMs`, main.js `window.fire.areas.marks`). What is made ahead or kept:

- **Made ahead while you are within 40 m of a border** (render/view.js `prepareWorld`, a few ms a frame): the area
  beyond's props, trees and grass (their programs compiled), its sea's mesh (kept by its size) and depth, the island
  group's mesh and heights (render/archipelago.js `prepare`/`pump`), the stand-in of the area you are in and what the
  scene draws for the sweep.
- **The surface is taken, not meshed**: the scenery's full-look surface of the next area is adopted as it is
  (render/worldSurface.js `adopt`); the area left's is given to the scenery. The surface's shading memo is kept, its
  chunks hashed a share a frame; a neighbour's coarse chunks are made coarse in the mesh worker.
- **Kept per world**: the area left keeps its trees, props and smoke points built; the cars' shaped bodies, the line's
  trains and the grass's grid; the island group keeps one material.
- **The area you are going to runs on the way** (its first step on a frame of its own).
- **Programs**: render/asyncCompile.js waits for every program of a material and starts compiles 10 ms a flush; the
  post's precompile takes its full-screen quads (the media march).
- **Afterwards**: the panels are made again a frame later, one a frame; the area left's scenery is built a prop, a tree,
  a patch of grass a step; the GPU sweep comes a few frames later.
- **Places are built in the worker** (sim/prebuild.worker.js), off the page's thread. A module worker has no import
  map (scripts/serve.mjs), so nothing it imports may import `three` (test/seamlessAhead.test.js walks its graph): the
  building files are read by objects/glbRead.js, the city buildings' ids by world/gen/city/cityBuildingIds.js, the house's
  parameters by world/gen/building/houseParams.js and the office block's plan by world/gen/building/officeBlockPlan.js, three-free; the
  generators that need three (cityBuildingDesign, houseGenerator) are loaded only when a file is to be made.
- **A surface not whole yet** (its area not made ahead in time: `adopted: false`) is meshed within 12 ms a frame in
  play (render/worldSurface.js `playSendMs`, render/view.js `inPlay`), not in as many whole jobs as the pool takes at
  once; behind the loading screen it still takes them all. On the Port city's three crossings the worst frame within
  1.5 s went from 699 / 572 / 516 ms to 450 / 300 / 350 ms.
- **A boat put on the water again costs nothing**: a float's rest (sim/buoyancy.js `equilibrium`) and its first tuning
  are kept by its spec and state, so the Fantasy isle's voyage boats (world/transport/sea/voyages.js `putFloat`) are worked out
  only the first time a spec meets a sea (8–27 ms of rest and 34–52 ms of tuning a boat, then 0 ms).

### The Fantasy isle's frames after a crossing (WP-ISLEFRAMES, ENG-122)

The numbers are src/files/rules/isleFrames.json's; test/isleFrames.test.js holds them (in node, the whole view on the
watched stand-in GL: test/helpers/viewInNode.mjs).

- **A boat's spec worked out before it first comes in.** A float's rest and first tuning worked out ahead
  (sim/buoyancy.js `restAhead`) are kept whatever its heading and the still sea's level (its height over the level): on
  still water neither depends on them, to the solve's tolerance (~1e-7 m), and the voyages came in on a new heading each
  time, so each crossing worked them out again. Worked out ahead, the heave's bisection stops within `rest.heaveTol` (it
  ran 50 halvings to 1e-15 m, seven times a rest). Any other rest or tuning (`equilibrium`, `tune`) is kept only at its
  own heading and level, the very numbers worked out there, its bisection the full 50 halvings (WP-KRAKENFIX: a boat's
  draft at level 0 taken for one put on a sea at 8.2 m moved the kraken's boat off the old code's step for step,
  test/krakenForces.test.js; so did the shorter bisection). A boat's draft is
  kept by what it floats by, not its colours or label (vehicles/boat/rowBoat.js `rowBoatDraft`). The voyage service works
  each voyage's boat out ahead, one task a step while its step has room (world/transport/sea/voyages.js `warmVoyages`:
  its hull's cells, its draft, its float as the model builds it at rest, its tuning with nobody aboard and with its crew
  boarded in seatCrew's order), also while its place is stepped as a neighbour. In node: two boats put on the water
  72 and 63 ms the first time → 4–9 ms once warmed (no rest or tuning worked out), 3–5 ms again (`svc.stats.puts`).
- **A boat's drawn mesh kept by its params** (render/floats.js `meshFor`, `keepMesh`, `prepare`): one taken off the
  water, or left in the area you leave, is kept hidden for the next of its params (at most `boats.spare`); the next
  area's own boats and the voyages' (their params known once warmed, `V.drawn`) made ahead. No boat's mesh is built
  after the village → island crossing (it was one each).
- **The next area's first draws made ahead** (render/view.js `prepareAhead`, after its props, trees and sea in
  `prepareWorld`): its people's figures and the boats' meshes, their programs compiled as the scene draws them (shown
  for the call), then the textures of those and of its props and trees uploaded, `textures.perCall` a frame
  (render/uploadAhead.js, three's `initTexture`). After the crossing no query waits on a program still compiling.
- **Its people's first figures from the area left** (render/figurePool.js `release`, `prepare`; render/enemies.js
  `crossTo`, `prepareFigures`): a crossing (setWorld with the camera kept in a zone) gives the figures back to the pool
  instead of disposing of them all, and the new area's people take them by kind (their loadout, or the bare body); the
  kinds it needs beyond those are built ahead, hidden, `figures.ahead` an area within `figures.ms` a frame. Before, every
  figure was built again after each crossing, three a frame.
- **The isle's frame: the dragons' heads** (render/mergeStill.js `mergeStillParts`, render/dragon.js): the still parts of a
  dragon's head under one parent and of one material are one mesh (its 52 upper and 46 lower teeth, its plates); the
  handles its poses turn or hide are kept. A head 112 meshes → 11; the island's frame in node 232 physical draws in the
  main pass → 26, its draws (main and shadow) 1 310 → 906, the objects whose matrices three composes each frame ~200
  fewer.

## Costs

On the Port city's harbour ↔ highway border (medium, headless, the laptop shared): the crossing's own work 11–26 ms, the
worst frame within 1.5 s of it 90–106 ms against a normal frame of ~36 ms (the before/after tables are in PLAN3 FS, FU
and GF).

## Limits

- The worst frame round a crossing is still more than twice a frame (ENG-121; 2.1–4.5 × the run's median on the shared
  laptop): the first draws of the new area (render 50–70 ms against 25–35), a program or two still linked at its first
  draw on D3D (the shadow pass's depth programs, which render/asyncCompile.js leaves alone: up to ~370 ms), the GPU's
  uploads (~1 000 `bufferSubData` in one frame).
- The Fantasy isle's crossings are heavier (ENG-122). WP-ISLEFRAMES made the boats, the figures and the first draws
  ahead (above); not yet timed in the browser. What is still done in the crossing's frame: the renderers' setWorld (in
  node the volcanoes 15 ms, the smoke 10, the doors 9, the waterworks 8), the props' 100-odd separate draws, and the
  figures' first dressing (their looks put on) as they take the kept figures.
- See [the plan: performance](../../plans/PLAN.md#area-perf) for both.
