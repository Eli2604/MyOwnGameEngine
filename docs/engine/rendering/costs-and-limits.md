# Costs and known limits

The latest measured step and frame times, what is still too slow, the load time, and the tests that fail under load.
What is to be done about them is in [the plan](../../plans/PLAN.md#area-perf). How to measure: [voxels-and-performance.md](voxels-and-performance.md#measuring).

All figures were taken on the test laptop (i5-1335U, Intel UHD, ANGLE D3D11), often with other agents loading it: runs
swing by up to 2×, frame times come in vsync steps of 16.7 ms; take differences under ~15–20 % as noise. The
before/after tables of each piece of work are in its PLAN3 phase.

## Known limits

In short: **30 fps at medium is not reached on this laptop** in the big scenes: the view is ~75–120 ms and the
simulation 60–100 ms of each frame in the dock, the city and the great forest. A step down in quality does not help
there (the cost is the CPU's), so the governor keeps medium ([quality-tiers.md](quality-tiers.md#auto-the-governor)).
Each subsystem's own limits are at the end of its file.

### Step and frame times

**Whole steps in node** (`node scripts/bench.js <scenario> [warm] [steps] [dt]`), pinned to the performance cores, best
of 2–4 runs, ms a step at dt 0.2 (the heat step in brackets):

| Scene | ms a step (heat step) |
|---|---|
| greatForest | 58.6 (45.2) |
| city | 28.6 (25.0) |
| city2 | 38.9 (39.9) |
| seaSpray | 36.7 (23.0) |
| furnishedHouse | 20.4 (18.1) |
| fantasy | 16.8 (10.4) |
| colossus | 19.1 (18.9) |
| frigate | 23.5 (14.2) (mostly its motion step) |

Unpinned and loaded the great forest has measured up to 224 ms a step. What is left in the great forest's heat step
(~45 ms): the air step over the awake cells and its sweep of every cell for heat arriving (~14 ms), the check of every
air cell and solid for what woke (~10 ms: every one each step at 0.2 s steps, the guarantee that a change made from
outside the step is seen within 0.2 s), labelling the air spaces again every other step (~6 ms; an incremental labelling
is not done), the rain (~5 ms), the solid passes (~7 ms), the snow (~2 ms). The air on the GPU is the next step
([ENG-15](../../plans/PLAN.md#eng-15)).

Other scenes in node:

- **The city** (`?scenario=city`): 63–89 ms a step at dt 0.05, almost all of it the world's own step, not the city's
  life, police or riot (under 1 ms: [people-and-ai.md](../people/city-and-crowds.md#the-citys-police-and-riots)). At 30 frames a
  second (`bench.js city 40 90 0.0333`) 24–26 ms a frame (the heat at 10 Hz while quiet); the intro 22 ms.
- **Motocross** (`?scenario=motocross`): 64–119 ms a step, the slowest 0.35 s (the whole-world refresh is spread over
  the steps).
- **The rainy yard** (`rainyYard`): 33 ms a step.
- **The sea battle and the kraken** (measured at full load, to be measured again): a boarding near the eye with its
  fallen as ragdolls (src/vehicles/core/aboard.js: physics only within 150 m of the eye, at most 4 falling a ship, 1/30 s
  steps): five bodies falling near the eye ~10–25 ms a 0.2 s step for the 1–2 s they fall; the kraken's step ~0.95 ms
  at 1/60 s while crushing; two ships in battle 7.1 ms a step. A torn sail's holes ~3 ms once when its tear changes, the
  holes ~4 ms once when a mark is added, two draw calls for all holes, one for the ink; not timed in a browser.

**Frames in the browser at medium** (Intel UHD, headless or not, loaded machine; p50, ms):

| Scene | Frame p50 | Draws a frame (with the shadow pass) | Triangles |
|---|---|---|---|
| dock (intro, held) | 83–183 | 302–604 | 1.5–2.6 M |
| city | 90–233 | 576–980 | 3.2 M |
| greatForest | 100–350 | 461–843 | 5.7 M |
| furnishedHouse | 34–50 | 212 | 1.9 M |

The spread is the machine's load between runs. What the frame is made of at medium (CPU profiles):

- **the simulation**: the city ~45–50 % (the heat step: the air 40–45 ms, the activity scans 30–43 ms, the solid passes
  ~20 ms; the city is not quiet, so the heat steps at 20 Hz), the dock ~28 %, the forest ~30 %. At 5–6 fps the heat
  step runs every frame and the activity scans look at everything: the cost falls as the frame does;
- **the GPU air's round trip**: 0.25–1 s on the shared iGPU (past `MAX_GPU_WAIT`: a third to a half of its steps go to
  the CPU); its uploads in the city ~7 MB a step; the compare of its ten uploaded fields with their shadows every step
  (`same`, ~5 % of the city's frame) and the merge after (~4 %): a list of the cells the CPU touched would replace both
  scans; a lighter readback (only the fields the CPU reads each step) or a longer wait would cut the trip;
- **native time** (`(program)`, ~30–35 %): the GPU's own time and the driver (GPU timer queries are not available under
  ANGLE here);
- **draw submission** (three's renderObject, setProgram: ~8–25 %): the city's buildings (~140 draws and 1.3 M triangles
  under one group), the windows' instanced frames (~0.7 M triangles), the stations (~80 draws: sign panels each with its
  own texture; an atlas would merge them), the figures (~20 draws each);
- **matrices** (`updateMatrixWorld` ~3 %), the crews' posing (render/frigateCrew.js, operator/rig.js IK: ~5 % at the
  dock), `structure()` (every solid's flags looked at to find what falls or flows; it now gathers the movers in its
  one look at every solid and looks again only when the lists are made again, `world.listStamp`: rescueTeam 2.87 →
  2.27 ms a step in node, the world the same to the bit after 100 steps), the activity scans (sim/activity.js gasRows,
  solidsAt: 6–8 %), the CPU air's sweep for heat arriving (`exchange`, 4–10 ms when the CPU steps the air).

In the city, switching each post pass off in turn changes nothing; the water's mirror off saves ~10 %, half resolution
~25 %: the city's frame is the scene drawn twice (the mirror, now every other frame on medium) and its pixels' shading,
and the JavaScript. Not done: the scene's own shading cheaper on medium (a dynamic resolution under the tier's), the
frame measured again with `mirrorEvery` on a quieter machine.

**Scenes to fix while there**:

- the great forest's opening camera sits inside a tree crown;
- `riverPatrol`'s opening camera faces away from the camp
  ([PLAN3 AK](../../plans/history/plan3-m-az.md#phase-ak--river-patrols-in-the-great-forest));
- the river camp fire's smoke was a large white cloud over the tents (steam: `steamDepth` now thins it; to be checked).

### The load time

The shader programs compile in the background (render/asyncCompile.js, on by default; `?asyncCompile=0` for three's own
compile-when-drawn: [renderer-core.md](renderer-core.md#shader-compiles-lights-and-shadows-fixed-from-the-start)); the
loading screen is held till the surface and the programs are in (main.js `settleScene`). The figures are sculpted in
workers, each with its own list (operator/rig.js `sculptParts`), the bare body beside the soldier's, and a stand-in of
three triangles starts the figures' program at once (`operatorStub`): in squadClash the sculpt is in at ~29 s (a lab page
alone: 6–8 s for all eleven parts), the figures ready ~57 s after they were asked for. In windowEntry the load is
~24 s cold (was 42.5 s) and ~20 s warm (was 31 s), within the 20–30 s aimed at; the voxels' pattern atlas is kept in
IndexedDB (`?patternCache=0` to skip it) and the loading screen waits for the figures till 20 s after the load began.
Heavier scenes were ~35 s (intro), ~40 s (greatForest), ~50 s (city) on the loaded machine before that work and have
not been measured again. What is left:

- the figures' program (operator/shader.js with operator/garment.js) is ~30–55 s to compile on D3D beside the scene's
  own (a second visit takes it from the browser's cache in seconds); the loading screen's 20 s cap for the figures
  (main.js `SETTLE_FIGS_S`) lifts before it, so the stand-ins show for about half a minute. `surf()`'s id chain still
  inlines fbm and vn in every branch: one noise evaluation for the branch's scales, chosen first, would cut it again;
- the PBR library's materials are one program per variant (two-sided, instanced, vertex colours, transparent: 5–10 of
  them a scene, ~3 s each on D3D, the voxel surface ~7 s); merging the variants (one side flag a uniform) would need
  three's key changed;
- the compiles share the browser's one compile pool: a stand-in's small program waits behind the large ones (18 s at
  worst, the mesh not drawn meanwhile); first the stand-ins, then the rest in the order they are needed, would show the
  scene sooner;
- the intro's film look (render/cinePost.js) and the material bake (render/pbr.js `bakePBR`) still compile their
  programs when first drawn (behind the loading screen);
- two or three 2–4 s waits are left in the scene's own pass, behind the loading screen: a material drawn before whose
  program changes later (needsUpdate, an instance colour added: the gate knows a material by its kind of draw, not by
  three's program key) and the RawShaderMaterials (never gated) compile when drawn;
- the world's build itself holds the page 5–14 s at the start (CPU).

### Tests

- The step-budget tests of apes ("a troop a step"), frigateCrew ("a crew of 60") and voxelFlow ("the flood's steps")
  take their budget with test/costBudget.js `PARALLEL_SLACK` (2×) and name it in the message. Their steps walk the
  world's arrays: the full suite runs a test file on every core, and they then measure up to twice their idle cost here
  (16 cores, 8 test files at once, 2026-12-28), while the cache-bound reference `budget()` uses runs at its idle speed.
  Run alone, the named budget is the one that holds, and a regression of twice a step's cost still fails there.
- Tests that fail only on a loaded machine or in a long batch (they pass alone): riverPatrols "a day: both squads out
  at 08:00…", waveSpray "costs… per frame (the spray)", forestCreatures
  "cost bounded", frigateBoarding "the men who go down fall as ragdolls…" (once, a fallen man inside her hull),
  sceneryPolish "the pasture: the herds keep to their ground…", animalsHerds' cost bound, the cost bounds of introMovie
  and officeMovie ("the costs per beat"), submarine "…within a cost bound", kraken "its step is cheap", worldSurface's
  timing and batch tests ("the surface shaded again within a budget a frame", "a chunk meshed again: only its batch
  shaded with it"), carSight (the heater clearing the screen over minutes of simulated time) and riverBank ("driven to
  it, they stop at the edge and call").
- The full test suite runs about 35–40 min.
- The tests that failed now and then are seeded (test/seed.js; `TEST_SEED=n` to try one over other seeds) and
  vehiclePerf measures this thread's CPU time. The catacomb guards' door test waits up to four minutes for one opened
  and one closed; the dolphins' pod leaps only along its heading (seeds 1–12: 5.8–12.7 m at most); the whale's
  surfacings and the fox's "each kind spawns…" are seeded (PLAN3 [DI](../../plans/history/plan3-da-dn.md#phase-di--open-points-and-logic-bugs-after-dh)).
  Other tests that draw from Math.random unseeded may still flake.

## The view from afar

A world of many places seen from afar (the region, FEAT-318): its budget, in src/files/rules/farView.json `budget`, for
the frame at medium on the user's laptop (AMD Radeon 780M), the shadow pass included: **at most 600 draws and 3 M
triangles**, under the city's measured frame (576–980 draws, 3.2 M triangles above). What keeps it there: only the
places within 300 m of the camera built and drawn as they are, the others their far rung (one instanced mesh each: from
the region's start view 9 draws, ~4 600 triangles, where their stand-ins' voxel columns had been ~2.4 M instances), far
trains plain bodies, far departure boards not drawn ([the region](../world/region.md#seen-from-afar-the-camera-the-load-and-the-frame-feat-318-wp-region2)).
The built places' own draws are not measured in node: F3 in the browser (to be filled in from the user's check).

**The Port city's park** (`?scenario=portCity&place=park`, FEAT-319; node, the camera's start over the park, medium's
one shadow map): the city's life 15 draws, ~0.34 M triangles (32 far people at ~1 000 each, 94 cars at ~3 200 each:
their bodies the most of it); its props 15 draws, ~0.91 M (the window frames 0.72 M and sills 0.1 M of it: ~10 000 of
each); the world's surface ~0.4 M (its solid/empty faces, estimated). Within the budget's 600 draws and 3 M. The shadow
pass had drawn the window frames and sills again (6 cm off the wall: no shadow the map can show): it no longer does
(render/cityProps.js `NO_SHADOW`), the props' share of it 1.25 M → 0.43 M triangles. The frame's larger share is the
simulation's: the world's heat and air over its 300×30×300 voxels. The city never counted as quiet (its cars' exhaust
keeps ~7 g of steam in its air, over the quiet test's 0.1 g), so its heat stepped at 20 Hz: the quiet test's amounts are
in src/files/rules/quiet.json now (steam 50 g), the city quiet, its heat at 10 Hz: ~444 → ~326 ms of simulation a real
second in node (~27 % less; the life itself ~0.3 ms a step). The cars' far bodies (a lighter rung) are the next step
(WP-RUNGS). F3 in the browser to confirm.

## Texture units per program

A GPU binds a fixed number of textures to one draw (16 on the Radeon 780M). A material's own maps, the environment, the
DFG table and every shadowed light's shadow map count; the reef's sea asked for 17 (FEAT-280). The light rig's shadowed
point and spot lights are cut to what still fits (render/textureUnits.js `fitLightCounts`, the numbers in
src/files/rules/textureUnits.json; on high and ultra the sun's near-cascade atlas counts as one more, FEAT-346), and a
material still over is named once in the console. test/textureUnits.test.js
counts the engine's shader variants against 16.
