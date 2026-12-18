# Code that should be files: the audit of src/ (2026-12-17, at 0ebc2d36)

The question: which code in src/ is not engine code but a kind's behaviour (it belongs in a rig file), a world or place (a scene file), or geometry (a library object, FEAT-200)? This page is the answer and the plan. FEAT-205 (scenes) and FEAT-206 (rig tuning, layout, events, munitions) in [features-plan.md](features-plan.md) carry it.

## What sets the shape of the work

1. **Every scene has a file, but the code is still the source.** `scripts/scenes.mjs export` writes public/examples/scenes/ from src/scenarios.js, and `check` compares the files against the code. main.js boots `?scenario=` from `SCENARIOS`. Moving a scene needs no new feature, only the flip to files-as-source (async boot).
2. **Films are half data.** Beats, cues and shots are in the scene files; the named hooks (`INTRO_HOOKS`, `OFFICE_HOOKS`, about 780 lines) are code.
3. **Rig files have no tuning.** The kinds' constant tables (`TORPEDO`, `SUB_SIM`, `TANK`, `BIKES`, `SPIDER`, …) are code. `RIG_EDIT_KEYS` has no tuning key, and the rig files are static imports (a new kind means a code edit).
4. **Rig events are thin.** Triggers start/press/enterArea/signal; the only action is play an animation.
5. **Engine code imports scene constants:** `LANDS` (fantasyIsland) in frigateWorld and voyages, portCoast in rail/line and render/rail, rail/plan in city/layout, docks in shipyard, `LAKESIDE_WINTER` in main.js.

## Where the examples given disagree with the code

- **heliBattle.js and portCity.js** place objects in a scene; they hold no kind behaviour. They are SCENE, not RIG.
- **The frigate** splits three ways: layout and tuning to its rig, hull and drawing to a library object (FEAT-200 ships), the sim stays engine.
- **"The train ride"** is rail/trainData.js and rail/dynamics.js (`EMU`): the train's rig. walk/trainRide.js is generic riding and stays.
- **torpedo.js** is mixed: the `TORPEDO` table goes to a rig/munition file, the stepping becomes a generic guided-munition step next to sim/ordnance.js.
- **smithyPlace, surveilScene, heliTreeFall, rescueTeam** are scenes, as expected (rescueTeam.js is already an exported JSON blob in a .js file).

## Engine gaps

**Scenes**
- **A. Files are the source.** main.js, editor.js, the film stages and scripts/{bench,headless,profile,trace} open scenes from the files (async); `scenes.mjs check` validates files; `export` retired; tests read files. Same flip for the group, story and agent examples.
- **B. Film hooks as generic script actions:** order a vessel, damage a vessel, raise a creature, set an object's rig control or event, ship-relative spots and shots. Then one `film` path in main.js, the directors in cinema/, one headless stage.
- **E. World land as data.** `LANDS` height functions become a scene heightmap that sea, ship and voyage code sample.
- **F. Railway as scene objects** (tracks, stations, timetable as params).
- **G. Page scenes** (camp.html's drone swarm and monitor desk as scene object types).

**Rigs**
- **R1. `tuning`:** keyed values with unit/min/max/note in `RIG_EDIT_KEYS`, `tuningOf(rig, defaults)`, a table editor in the Rig workbench, one golden test per move.
- **R2. Rig discovery:** public/examples/rigs/index.json instead of static imports; a scene object names its rig file and driver.
- **R3. `layout`:** named frames and points (stations, mounts, hatches, ladders, doors, seats), walk boxes, compartments and tanks, hull offsets tables (replacing frigateLayout `halfBreadth`/`stemX`, subLayout `outerHalf`).
- **R4. Richer events:** clock, timer, kind-within-r and threshold triggers; conditions and state; actions to emit, set a control, spawn/throw, apply an effect, start an act sequence. Reuse cinema/filmScript.js's `Cond` and `ACTIONS`.
- **R5. Munitions data kind:** rounds, rockets, missiles, torpedoes (calibre, mass, v0, drag, penetration, warhead, seeker), shared by tankGun, heliArms, torpedo and ship guns.
- **T, V** (FEAT-200 props): trees grown from a file skeleton; voxel buildings voxelized from the file's mesh. How a model reaches the voxels today, and what is still drawn straight from the grid: [fire-and-air.md](../engine/fire-and-air.md#how-a-model-reaches-the-simulation). Decided 2026-12-17 (the user): a building is parts (roof covering, rafters, frame and beams, infill and plaster, floors and joists, windows, doors, chimney, stairs), each its own sim material, voxelized per part; repeated pieces stored once and placed by a layout table (FEAT-206 R3). **The parametric house (models/house.js) becomes a generator in the editor**: its parameters write a house file (its parts and layout table) once, the scenes reference those files, and nothing builds a house at runtime (option c; not fixed variants, not the generator at runtime). The fixed-size buildings (mill, smithy, temple, church, deck, village house, furnished house, office block, city buildings) are files made by scripts/makeBuildingFiles.mjs; their named points (ignite, seats, portals, spawn, heaters, lookouts, the mill wheel) go in R3 layout, not a separate field. Done (PLAN3 HI, 1): the house generator (models/houseGenerator.js) and the scenes' houses as files (buildings/houses/*), the pieces stored once (buildings/parts/pane, frame-wood, frame-upvc, frame-aluminium, curtain, door-leaf, timber); next the mill, smithy and temple.

## Inventory (size S < 1 day, M 1–3, L > 3)

**SCENE**: smithyPlace S, surveilScene S, heliBattle S, scenes/heliTreeFall S, scenes/rescueTeam S, campIsland S, introScene/officeScene/spellHallScene S each (after B), story/examples S, ship/crewGroups S, voyage/dress S, ship/yardTalk S (dialogue file), portCity M (E, F), fantasyWorld M (E), rail/plan+line+timetable M (F), camp/stage.js L (G), scenarios.js L (the `SCENARIOS` table; its helpers move to editor/, `WEATHERS` to a data file).

**RIG** (tables to `tuning`, the code stays as a generic driver):
- Sea: sub/torpedo M (R1, R2, R5), sub/subLayout L (R3), sub/subSim M, ship/frigateLayout L (R3, the biggest blocker), frigate render files L, shipMachine + shipStations S, crewClips S, sails/guns/battle/tactics/shipFire M each, crew.js L (drills as orders, R4), shipyard L (R4), nations S, sim/kraken M.
- Land: suvDynamics M, suvParts M, tankDynamics M, tankTurret S, tankGun M (owns R5), bikeDynamics M, launchers M, catapult M, laserCutter/signalFlares/gunRest S each, rail/trainData + dynamics M, walk/subHelm M (after R3), ai/helicopter, heliArms, tankCrew, flight, dragon, phoenix tables M each.
- Creatures: giantSpider L, monkeys, apes, dogs, cetaceans, herds M each; volcano S (R4).
- Places: tea S (the R1 proof), impactLab S, castleCourt M (drawbridge onto doors.rig), fairground M, feast M, cenote M, smithy L (thermal physics to engine first), climbGym L, harbour/terminal M.
- models/humanZones, creatureZones, vehicleZones S: delete once every rig has `hitZones`.

**ENGINE** (stays; some moves): the sub and ship sims, voyage, walk (seat and cockpit constants to the rigs' `seat`), rail runtime, city (except city/furnish.js, which is OBJECT), cinema, the film directors (to cinema/), ui/frigateOrders.js (to a generic machine-orders panel), main.js (once B is done).

**OBJECT** (FEAT-200; GZ's and the domain agents' Left lists): props and furniture, voxel buildings (V), trees (T), city/furnish.js, and the render files with kind geometry per domain.

## Work packages

Two engine packages first, in parallel (different files):
- **WP-S0 `scenesSource` (A, B, G), L.** File-first async boot; helpers to editor/; stages and scripts read files; `check` validates files; film actions with the intro and office films held to their golden recordings; one director and stage in cinema/. No scene deleted yet.
- **WP-R0 `rigTuning` (R1–R5), L.** Discovery index, `tuning` plus the workbench editor, `layout`, events on filmScript's Cond/Action, the munitions kind. Proven on tea.js `TEA` and gunRest. After rigDetail and rigRagdoll merge (they touch rigFiles too).

Then, by domain:
1. **WP-1 `scenesOut`** (after WP-S0): rescueTeam, heliTreeFall, heliBattle, surveilScene, smithyPlace, stories and groups, campIsland, fantasyWorld (E), portCity (after WP-7), the `SCENARIOS` table, the three film scenes. Done in PLAN3 HE (d): the builders and the table's scenes deleted (the table reads the files; the land's height functions and the railway's constants, which the engine imports, stay in models/ and rail/ for E and F); left: stories and groups (the library's examples still made from code).
2. **WP-2 ships** (in filesShips after GW): frigateLayout to the rig, then stations, clips, tables, nations, the sub, the torpedo (after R5), the shipyard, the kraken's tuning.
3. **WP-3 land vehicles and weapons** (in filesVehicles): SUV, tank (owns R5), bikes, launchers, heli and tank-crew AI tables, catapult, small tools, the train.
4. **WP-4 creatures** (in filesCreatures): species tuning tables, dragon and phoenix AI tables, the volcano trigger.
5. **WP-5 `placeRigs`** (after WP-R0's events): tea, impactLab, castleCourt, fairground, feast, cenote, smithy, climbGym, terminal, camp/stage.js.
6. **WP-6 props geometry** (in filesProps): GZ's Left list.
7. **WP-7 `railScene`** (before WP-1's portCity): the railway as scene objects.
