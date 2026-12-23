# Code that should be files: the audit of src/ (2026-12-17, at 0ebc2d36)

The question: which code in src/ is not engine code but a kind's behaviour (it belongs in a rig file), a world or place (a scene file), or geometry (a library object, FEAT-200)? This page is the answer and the plan. FEAT-205 (scenes) and FEAT-206 (rig tuning, layout, events, munitions) in [features-plan.md](features-plan.md) carry it.

## State 2026-12-19 (after HE, HH, HN and the first port slice)

**How the audit reads now** (the five points above):

1. Scenes: done in HE (WP-S0, WP-1): the builders and the `SCENARIOS` table's scenes are deleted, the scenes read their files,
   `scenes.mjs check` validates them. Left: the library's story and group examples are still made from code.
2. Films: done in HE: the hooks are data, one director and stage in cinema/. The film actions B lists are the actions the
   rig's routines now share (filmScript).
3. Rig numbers: done in HH (R1 `tuning` with its table editor, R2 the rig index, R3 `layout`). Left: the domains move their
   own tables and layouts (WP-2 … WP-5). First port slice 2026-12-19: the crane's shape and motion numbers
   (gauge, span, height, outreach, backreach, clear, travel, lock, unlock, maxTiers, spreaderKg) are its rig file's
   `tuning` (cranes.rig.json, stsCrane); `models/port.js` stsCrane params and `harbour/terminal.js` read them there, the
   `machine` copy is gone. The crane's mesh itself is made from those numbers by `scripts/makeCraneFile.mjs` (its
   object file `machines/harbour/sts-crane`, `--check`; the code builder deleted): the file is the source.
4. Rig events: R4 partly done in HH (rigRoutines: triggers clock, timer, near, threshold; conditions and state; actions
   emit, set, state, throw, act on the film's actions). Left: the actions the behaviour of furniture and catacombs needs
   (move a man, seat him, light or heat a thing) and R5 munitions.
5. Engine imports of scene constants: partly moved in HE (the railway's and Port City coast's numbers are files); the rest
   of E and F (LANDS, the railway as scene objects) is open.

**Decisions of 2026-12-19 (the user)**

- Trees, plants and the climbing rock stay procedural.
- The village props: one file per kind; the per-placement seed's variety is a few parameters in the scene (done, HN).
- **A kind's behaviour goes through its rig file's events.** A portal that moves a man, a seat that holds him, a heater that
  burns while lit: triggers and actions in the rig, not model code. Missing: actions to move an agent, to seat an agent, to
  light or heat a thing, and the portal, seat and heater points in the layout. A locked gate is partly the story script
  (the key check cue: a signal) and partly the rig (the gate's opening animation).
- **Geometry from parameters: the editor (or a tool) computes it once and stores the result as an object file.** The engine
  loads the file and does no geometry sums at run time. The file keeps the values of its parameters so that it can be made
  again (a crane at another gauge, a block at another size). Shape parameters make a new file; pose parameters move parts
  through the layout or the rig's joints.
- **The parameter list belongs to the file.** The village prop files already carry `params` (names, values, ranges, labels);
  the editor's parameter panel and the assistant should read them from the file. Today they read `MODELS[type].params` in
  code (a file object gets no controls).

**Done since the audit**: HE (scenes from files; films as data), HH (R1–R3, R4 partly, FEAT-206 in progress; its status in
features-plan.md is set), HN (the kit's and the code-made objects' files their source; village props one file per kind with
parameters and layout; the carrier's flight deck a file), the crane's numbers in its rig's tuning (above).

**Left in OBJECT (FEAT-200)**: the rowing boat's hull format (with the frigate's), the catacombs (seeded, and its points),
the furniture pieces (rigid-body data, read synchronously by the simulation: needs the synchronous file reader), the rest of
models/port.js, the 18 voxel models, the small fixed objects, the carrier's jet and below deck, the render geometry sweep.
All 241 example recipes are files now (2026-12-19: the last 57 — the frigate, the 28 nature objects including the
trees, the hedges and the climbing boulder the editor sprays, and 28 props/buildings — became `file: true`; their old
builders in models/ still draw the world's terrain/props until the world reads the files). The list with sizes and blockers is [leftover-plan.md](leftover-plan.md).

## Inventory of what is still made in code (2026-12-23, WP-E)

This replaces the inventory of PLAN3 phase HN (2026-12-22); the counts by grep on branch wp-e.

**Moved to files in WP-E**:
- **The drone camp's bastions and tents**: modelled library objects, `props/military/hesco-bastion` (a HESCO MIL 1 cell,
  1.06 × 1.37 m: welded mesh cage, coil hinges, the geotextile liner bulging between the wires, the fill's top),
  `props/military/tent-command` (6 × 5 m frame tent, its east end open under the rolled-up door) and
  `props/military/tent-crew` (5 × 3.6 m, its door closed): canvas sagging between the aluminium arches, sod cloth, mesh
  windows, guy ropes and stakes. Made by `scripts/makeCampFiles.mjs` (`--check`: their parts and voxels). models/droneCamp.js
  lays them by its radius and gate (a layout file kept in memory: models/buildingFile.js `registerLayoutFile`); their
  voxels hidden (the earth anchored, the canvas fabric 1.5 mm, as wet as `tentMoisture`), drawn over by
  render/villageDrawing.js (kind `camp`: one instanced draw a piece's part, 16 draws and ~32k triangles for the camp, each
  copy tied to its voxels: it burns and is blown away with them). The Military camp page (src/camp/stage.js) draws the
  same files, instanced. The crews' tents now stand inside the ring (they crossed the bastions before); the power panel
  and two floodlights moved clear of them. Open check (the user, 2026-12-23: "to be verified later"): the tents' sizes
  (6 × 5 and 5 × 3.6 m, walls 1.9 m) and the crew tents' new places.
- **The drone camp's small pieces** (the user's "yes", 2026-12-23): `props/military/ops-desk` (the desk's top, its steel
  end frames, the electronics rack), `launch-pad` (the slab, a painted H), `mast-foot` (the concrete foot, the mast's
  steel tube to 9 m as voxels: its lattice stays machines/comms/radio-mast), `jammer-case`, `power-panel`, `lamp-pole`
  (its pole no longer drawn by render/campPower.js: the file's) and `sandbag-wall` (three courses of bags). Each its
  maker's origin as the layout point `origin`, laid by models/droneCamp.js `campSpots` where the prims stood; the camp
  lays no prims of its own now. `scripts/makeCampFiles.mjs --check` compares their voxels' volume against the old prims'
  (commit b624eaa5) at 0.1 m: wood and sand 0 %, plastic 9 %, concrete 17 % (the pads' 12 cm over the ground on a 10 cm
  grid); the thin steel reported (the code's `thin(0.004)` changed with the voxel size, the files' 4 mm plates and tubes
  do not). The camp is 30 draws (16 before).
- **The Rig's motor launch**: `ships/boats/motor-launch` (made by `scripts/makeMotorLaunchFile.mjs` from the old
  buildBoatMesh, `--check` the same triangles, pieces and pivots), named by its rig file (boats.rig.json `motorBoat`:
  `object`, `paint`, `glass`); rig/vehicleMeshes.js buildBoatMesh draws it from the file (its hull's paint the boat's
  colour, its glass wet in the rain), the outboard and propeller on the file's pivots.
- **The swarm shapes** (butterflies, dragonflies, midges, moths, minnows, sticklebacks, sardines, damselfish): a figure
  file, `creatures/animals/swarms/figure.glb` (a geometry a species, the same to the bit as the triangles render/swarms.js
  made: `scripts/creatureFigures/makeSwarms.mjs --check`), read by the swarm renderer (it waits for it: filesReady).

**Moved to files in WP-L** (2026-12-23; what src/render made, geometry by geometry): one maker for all,
`scripts/makeRenderFiles.mjs`, its recipes a file a source (`scripts/renderFiles/<source>.mjs`): each object made from
the old code itself (the source at b624eaa5 fetched from git, its renderer built and its meshes read, piece by
piece, each piece's look the material it was drawn with), `--check` (and test/renderFiles.test.js) the stored file's
pieces, triangles and pivots against the old code; each file's crease the one whose normals are nearest three.js's
(1–3° on average). The renderers read them with `render/fileShapes.js` (a shared geometry a piece, in the file's
frame; the renderer keeps its own materials; the scene waits for them: main.js `fileShapesSettled`), a posed figure
with `render/objectFiles.js` objectModel (its pivots). One object for one kind of thing:
- **The city's street furniture and roof plant** (render/cityProps.js): `props/city/lamp-post`, `litter-bin`,
  `bench`, `bollard`, `ac-unit`, `vent-stack`, `skylight`, `entrance-canopy`; render/officeDress.js draws the same
  roof plant. The window frames stay in code (their size is the voxel's).
- **The routes' props** (render/routeProps.js): the streetlights, benches and bins are now the city's lamp post,
  bench and litter bin, the traffic lights the city's signal (`props/signs/traffic-signal`, render/cityLife.js
  `signalShapes`); their own `props/city/bus-shelter`, `train-station`, `fountain`, `statue`, `planter`, `kiosk`,
  `arch`, `billboard`, `flag`, `roundabout-island` and `props/signs/sign-post`. The bridge decks (their length the
  route's) and the signs' lettering stay in code. (The look changed where the route's plain shapes became the city's.)
- **The ossuary's bones** (render/ossuary.js): `props/ossuary-bones` (the skull, four kinds of bone end, a long bone;
  their vertex colours kept), instanced by the thousand.
- **The jet pilot** (render/pilotFigure.js): `creatures/humans/jet-pilot`, his parts on the pivots he is posed by,
  the ejection seat and the parachute's canopy; the risers stay lines.
- **The frigate crew's tools** (render/frigateCrew.js): `kit/tools/ship-tools` (the heads and ends of the gun
  crew's and shipwrights' tools, the things held: ball, cartridge, cutlass, pistol, the captain's papers …); the
  staves stay in code (scaled to the staff).
- **The helicopter's weapons** (render/heliMesh.js): `vehicles/air/heli-weapons` (the door gun, its ammo box, the
  stub wing, the rocket pod, the missile, the chin gun) on the armed variants; the airframe is the heli's own file.
- **The guard** (render/enemies.js: the soldier drawn in Node and until the sculpted operator is in):
  `creatures/humans/guard`, a piece a part of him in one stuff on the pivots he is posed by (hips, torso, head,
  shoulders, thighs, shins, boots, upper arms, forearms, hands, rifle); his hand torch is the library's
  `kit/tools/torch` (the operator's). The muzzle flash stays in code. (No soldier file existed: the operator is sculpted.)
- **The bus stops** (render/cityLife.js): `props/signs/bus-stop` (its post and sign), instanced. The police cars' beacons
  and bands, the passengers' heads and the shutters (sized by the shop) stay in code.
- **The loose gas cylinder and training dummy** (render/loose.js): the library's own `props/containers/gas-cylinder` and
  `props/range/training-dummy`, a piece at a time in the renderer's materials, at the thing's size (no second of each:
  they were files already). The impact lab's boxes and pots stay in code (sized and dented per thing).
- **What flies** (render/markers.js): a rocket is the helicopter's missile (`vehicles/air/heli-weapons` Missile), a
  catapult's bolt the siege engine's (`vehicles/siege/catapult-bolt`). Arrows and spears (a thin box), grenades (sized by
  the voxel), the tripwires' charges and wires (stretched to the doorway) and the marker cones and rings stay stand-ins.
- **The railway's sleepers** (render/rail.js): `props/rail/sleeper` (the monoblock and its four clips), instanced one
  matrix a sleeper. The rails, the ballast, the overhead line and the stations (their lengths and places the line's)
  stay render/railKit.js's beams and shapes.
- **The code models that laid prims, one way for all** (the coordinator's go of 2026-12-23: "convert the src/models
  files that still lay prims into library files, biggest first"): scripts/primFiles.mjs runs a model's old builder
  (from git, at the commit before its move) for each set of parameters the example scenes place it with and for its
  defaults, at the voxel size of the world it stands in and with the rng the scene builder gives it; its prims become a
  file's parts in the order they are laid (the fields kept whole in the part's `gen`: material, colour, mode (a carve
  after the shell it cuts), anchored, hidden, door, density…; models/buildingFile.js lays each part in turn, each
  voxelized on its own), a part's shape the voxel cells its prims filled at that size (a box the middles it took in,
  any other shape its test at the voxels the voxelizer visits). A run of prims that only set (no fill, replace, carve
  or chance) is laid as the voxelizer left it, the last prim on a cell its owner, a part a kind of prim, none
  overlapping (a helipad's 684 cells three parts); a prim that is a thing of the world (a door, a pickup, a pipe, a
  vessel) a part of its own; any other joins the latest part of its kind nothing laid since overlaps. What else it
  built (props, heaters, doors, portals, spawn points) is the file's layout point `built`. The file is
  `generated/<model>/<hash of the parameters that shape it>`, listed in src/models/generatedFiles.js; the model keeps
  its label and parameters and reads the file (models/primFile.js `primModel`: a parameter that does not shape it is
  `free`, put back by its `pass`). Each model's `scripts/make<Model>Files.mjs --check` builds the scene with the old
  builder and with the file: voxel by voxel (material, density, flags) and what else it built. Another set of
  parameters (the editor's) wants its file made by the script. Moved so far:
  - **catacombs** (`makeCatacombsFiles.mjs`, from fc89c188; `exitTo` free, made with a way out): 1 file, 259 prims in 196 runs; 0 of
    68 355 voxels differ, its phoenix, heaters, plaques, barrels, portals and spawn the same.
  - **carrierBelow** (models/carrier.js; `makeCarrierBelowFiles.mjs`, from a464b647): 2 files (the scenes' ladders, the
    defaults'), 327 prims in 67 runs; its rack fire's and gas line's times, the burst's place and power, the sprinklers
    and the inert-gas system `free` (its `pass` puts them in: the sim's numbers, as the brazier keeps its fire's); 0
    voxels differ, the world's doors, gas pipe and hull the same, in five cases (test/carrier.test.js's rack fire at 1 s
    among them).
  - **hallway** (`makeHallwayFiles.mjs`, from 96ffe937): 5 files (the camp headquarters' corridor, which is also its
    defaults, and the tests' four: lengths 6, 7, 8, a plain ceiling); its burst's trigger, time and power, the way out,
    the extinguisher's agent and the sprinklers `free`; 0 voxels differ in eight cases.
  - **spaceship** (`makeSpaceshipFiles.mjs`, from 7190ba42): 2 files (the carrier's, the tests' 24 m ship); her cable
    fire, loose cargo and doors' sealing `free`; at another voxel size than 0.2 m her voxels shown and not drawn from
    vehicles/air/spaceship, as before (its pass); 0 voxels differ in four cases.
  - **seaColossus, causeway, waystone** (models/seaColossus.js; `makeSeaColossusFiles.mjs`, from 9c705e08): the giant's
    round limbs and the rock's custom shapes as their voxels at 0.5 m (the voxels the voxelizer visits: a voxel past a
    custom shape's bounds each way); its torch, the waystone's fire, where it takes you and where you come ashore
    `free`; 0 voxels differ in eight cases.
  - **hqBuilding, barracks, helipad, guardPost** (models/militaryBase.js; `makeMilitaryBaseFiles.mjs`, from f015e5af):
    the headquarters' door's place, the guard post's unit, radio, remote and lockdown `free`; 0 voxels differ. (The
    helipad's concrete cells lie under the model's floor, in the ground layer, which the voxelizer gives no model: its
    old builder laid only its eight lights there too; to look at.) Its blast walls and roads stay code: kinds of any
    length, a box or two each, used in 14 and 51 places at many sizes (a layout with parameters, the brazier's way,
    would suit them, not a file a size).

  A file's id carries the voxel size it was made at (`<hash>-h<cm>`): a world of another size reads the nearest's,
  its shapes voxelized again at its own (exact only at the size made for: the --check's).

**Still made in code**:
- **The Rig stage**: only drawing aids now (the heli pad, the dragon's walls, the phoenix's perch, the tank's track shoes
  and muzzle flash, the motion overlays). Every object of the 📦 Objects list and every rig of the Rig list is a file.
- **src/models**: 176 files; 25 read a file; 80 still lay shape prims in code (`shape: '…'`). The most (2026-12-23 morning; since then
  the catacombs, carrierBelow, hallway, spaceship, sea colossus and four of the base's moved, above): carrier 49 (its
  jet left), waterWorks 46, car 35, clothWorks 25, cryptChapel 22, shipSection 21, port 21, fairground 21, surveillance 20,
  frigate 17, treeKinds 16 and climbRock (procedural by the user's decision), riverCamp 16, catapult 15 (its file drawn
  over them), motorcycle 14, furniture 14, island 13, castle 12, dustyAltar 11,
  couch 11, … The places among them (castle, hallway, waterWorks, militaryBase, catacombs, fairground) are FEAT-205 (c)
  world data; the kinds want the brazier's treatment (a maker from the old builder, `--check` on the voxels, the builder
  deleted).
- **src/render**: 254 files; 164 still make three.js geometry (`new THREE.…Geometry(`): church 37, props 21, campPower 16, waterworks 14, doors 13, cityLife 12, treeDetail 10, torches 10, markers 10, loose 10,
  castleCourt 10, …; cityLife and enemies keep their effects and sized boxes; the converted ones keep a few (routeProps 4, cityProps 7, frigateCrew 5, ossuary 6, heliMesh 5:
  sized by the voxel, the route or the staff). Left as they are, parametric or drawing aids: props.js (masts, radars and
  nets sized by their parameters), doors.js (the hardware sized by the door), waterworks (the mill wheel's R and W),
  campPower's leftovers, torches.js (the wall torch's handle and lean follow the wall's distance, 0.05–0.7 m; the candle
  sized by models/candle.js), church (tied to its voxels: the building-files plan). The rest of src/render is drawing aids, effects and instancing of shapes sized at runtime.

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

**OBJECT** (FEAT-200; GZ's and the domain agents' Left lists): props and furniture, voxel buildings (V), trees (T), city/furnish.js, and the render files with kind geometry per domain. In progress: see the state above and [leftover-plan.md](leftover-plan.md).

## Work packages

Two engine packages first, in parallel (different files):
- **WP-S0 `scenesSource` (A, B, G), L.** Done in HE (scenes read their files, one director and stage in cinema/).
- **WP-R0 `rigTuning` (R1–R5), L.** Done in HH: R1 `tuning` (and its groups, '<group>.<key>'), R2 the index, R3 `layout`, R4 partly (rigRoutines), R5 munitions (the torpedo the first domain's). Left: R4's missing behaviour actions (move, seat, light or heat).

Then, by domain:
1. **WP-1 `scenesOut`** (done in HE, d; left: stories and groups): rescueTeam, heliTreeFall, heliBattle, surveilScene, smithyPlace, stories and groups, campIsland, fantasyWorld (E), portCity (after WP-7), the `SCENARIOS` table, the three film scenes. Done in PLAN3 HE (d): the builders and the table's scenes deleted (the table reads the files; the land's height functions and the railway's constants, which the engine imports, stay in models/ and rail/ for E and F); left: stories and groups (the library's examples still made from code).
2. **WP-2 ships** (in filesShips after GW): frigateLayout to the rig, then stations, clips, tables, nations, the sub, the torpedo (after R5), the shipyard, the kraken's tuning. Done (HH, 2026-12-23): the frigate's eleven tables, the sub's four, the torpedo as a munition, the kraken's tuning; left: nations, stations and clips, drills, the shipyard's routine.
3. **WP-3 land vehicles and weapons** (in filesVehicles): SUV, tank (owns R5), bikes, launchers, heli and tank-crew AI tables, catapult, small tools, the train. Done (HH): the train's EMU; 2026-12-23 the tank's (drive, crush, armour, crew, targets, watch, range), the helicopter's (flight, combat, targets), the bikes' (motorcycle, bicycle, ride), the rocket truck's pod, the naval launcher's and the catapult's tables in their rig files' tuning. Left: the rounds, rockets and missiles as munitions (R5), the SUV, small tools.
4. **WP-4 creatures** (in filesCreatures): species tuning tables, dragon and phoenix AI tables, the volcano trigger. Done (GY, HM, HH 2026-12-23).
5. **WP-5 `placeRigs`** (after WP-R0's events): tea, impactLab, castleCourt, fairground, feast, cenote, smithy, climbGym, terminal, camp/stage.js. Done (HH): tea, the drawbridge's numbers (doors.rig.json), the feast's (feast.rig.json), the terminal's crane; 2026-12-23 the smithy's (smithy.rig.json), the cenote's (cenote.rig.json), the climbing gym's (climb-gym.rig.json); impactLab and camp/stage.js have no table (placed parameters; a page). Left: the fairground's inline numbers and the routines.
6. **WP-6 props geometry** (in filesProps; in progress: HN's kit, code-made objects, village props and carrier deck, and the crane's numbers in its rig's tuning; left: [leftover-plan.md](leftover-plan.md)): GZ's Left list.
7. **WP-7 `railScene`** (before WP-1's portCity): the railway as scene objects.
