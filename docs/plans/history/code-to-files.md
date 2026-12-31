# Code that should be files: the audit of src/ (2026-12-17, at 0ebc2d36)

The question: which code in src/ is not engine code but a kind's behaviour (it belongs in a rig file), a world or place (a scene file), or geometry (a library object, FEAT-200)? This page is the answer and the plan. FEAT-205 (scenes) and FEAT-206 (rig tuning, layout, events, munitions) in [features-plan.md](features-plan.md) carry it.

**Since (2026-12-31, FEAT-482):** what every showcase scene still builds in code, scene by scene, and the ports that follow (stage (h) of FEAT-200, FEAT-483 to FEAT-493): [the showcase audit](../../engine/files/showcase-audit.md).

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
  lays them by its radius and gate (a layout file kept in memory: models/buildingFile.js `registerLayoutFile`; since
  FEAT-485, round 459, the library's layout file props/military/drone-camp: [the drone camp as files](#the-drone-camp-as-files-feat-485-round-459-wp-auditport2)); their
  voxels hidden (the earth anchored, the canvas fabric 1.5 mm, as wet as `tentMoisture`), drawn over by
  render/villageDrawing.js (kind `camp`: one instanced draw a piece's part, 16 draws and ~32k triangles for the camp, each
  copy tied to its voxels: it burns and is blown away with them). The Military camp page (src/editor/camp/stage.js) draws the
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
    old builder laid only its eight lights there too, on flat ground; put up off it, its apron is laid: see below.) Its blast walls and roads stay code: kinds of any
    length, a box or two each, used in 14 and 51 places at many sizes (a layout with parameters, the brazier's way,
    would suit them, not a file a size).
  - **spout, hoseJet, sluice, waterWheel, tipFrame** (models/waterWorks.js; `makeWaterWorksFiles.mjs`, from 3b48ab19):
    16 files (the water works scene's, test/waterForce.test.js's, a flushing gate with a stream in, the defaults'); the
    water they pour, push and turn stays code: each one's `pass` makes its spouts, jets, gate, pond and mill from the
    placement's parameters, which do not shape it (`free`: flows, speeds, times, the latch, the wheel's paddles and
    load; a pond's stream shapes it only by being there, its flume: `flags`); 0 voxels differ in 16 cases.
  - **cryptChapel** (`makeCryptChapelFiles.mjs`, from 3b48ab19): 2 files (the fantasy and intro catacombs', which are
    its defaults, and one without benches); its rock a part laid `fill` (only where the catacombs left the world empty),
    its nave, vault and apse carves; 0 voxels differ, its torches and vault (render/cryptVault.js) the same.
  - **shipSection** (`makeShipSectionFiles.mjs`, from 39ad647f): 3 files (the carrier's lower deck's, which is its
    defaults, the tests' 12 m section, an unfurnished one); its fuel line's burst (time, power, blast), sprinklers, loose
    stores and ladder up `free` (its pass; the fuel line's power on its gas pipes); 0 voxels differ in five cases.
  - **fairground** (`makeFairgroundFiles.mjs`, from e381db53): no parameter shapes it, 1 file at its scene's 0.15 m;
    its soft bodies (balloons, jellies, the water bed, balls, sandbags), the man with the balloon and its run are its
    pass's; 0 voxels differ, the world's lines (the soft bodies) the same but for their running ids.
  - **guardedOffice** (models/surveillance.js; `makeGuardedOfficeFiles.mjs`, from 7ee04adf): 3 files (the surveillance
    post's, which is its defaults, at 0.25 and 0.2 m; brick); 0 voxels differ, its doors the same. The cameras, cabinets,
    racks, monitors and mirrors stay code: a box or two each, shaped by their many parameters.
  - **castle** (`makeCastleFiles.mjs`, from 482bb6a5): 3 files (the dragon siege's, the fantasy castle's, the
    defaults'); its portcullis and gates' state `free` (its pass sets its doors open or shut). The defaults: 0 voxels
    differ; the scenes': 16 to 73 voxels (0.1 to 3 % of the hoarding's and the stables' roof boards) where a custom
    shape's edge falls exactly on a voxel's middle: the voxelizer's rounding there (a world voxel's middle less the
    snapped origin) differs with where it is placed, the old builder's too (the dragon siege's castle in a 44 m world:
    0 differ).
  - **riverCamp** (`makeRiverCampFiles.mjs`, from 16f1383c): 2 files (the great forest's, the defaults'); its jetty's
    and footbridge's piles down into the river under its floor; 0 voxels differ.
  - **dustyAltar** (`makeDustyAltarFiles.mjs`, from 16f1383c): 2 files (the catacomb altar scene's, which is its
    defaults, and one without torches and a short gallery); its dust, the map under it and its cobwebs `free` (made
    with them all, its pass drops or sets them); 0 voxels differ in three cases.
  - **frigate** (`makeFrigateFiles.mjs`, from ba9d7d29): 2 files (her berth's, furnished, which is her defaults and
    test/frigate.test.js's; unfurnished); her flag, sails, looks, course, land, crew, gear, load and boat's way `free`
    (her pass makes the prop that carries them and the entry port's portal); at sea (`hull` off: the kraken's, the sea
    battle's, the submarine's, the crew groups' frigate) she lays nothing: `bare`, no file. 0 voxels differ in 11 cases.
  - **catapult** (`makeCatapultFiles.mjs`, from 24d18cbb): its frame's hidden voxels (drawn over by 📦
    vehicles/siege/catapult-frame), no parameter shapes it: 1 file. Its brazier is left out of it (`strip`: it is the
    brazier's own file, models/brazier.js), put beside it by its pass with its crew and its sim's numbers: no geometry
    twice. 0 voxels differ in three cases.
  - **castleCourt** (`makeCastleCourtFiles.mjs`, from 8d06aff6): 2 files (the fantasy castle's court; the tests'
    defaults); its spouts' flow and its drawbridge up or down `free` (its pass sets its spouts, its doors, its
    drawbridge and its drawing's parameters); 0 voxels differ in four cases.

  What a model lays under its own floor (a camp's piles into the river, a castle's foundations into its hill, a pond's
  floor) is in its file too: on the ground the voxelizer leaves it to the ground layer as before; put up off the
  ground (a numeric `y`, or `auto` on a hill) it is laid. Each --check puts the model up by as much as it goes under
  its floor, so that is compared too (the helipad's concrete apron: under its floor, in the ground layer on flat ground;
  laid when raised, 0 differ).

  A file's id carries the voxel size it was made at (`<hash>-h<cm>`): a world of another size reads the nearest's,
  its shapes voxelized again at its own (exact only at the size made for: the --check's). A placement with a numeric
  `y` that puts its frame between two voxels' middles (the river camp at 2.4 m on 0.5 m voxels: 0.4 m over one) samples
  a round or sloped shape at other heights than one on the ground: its file is made for that offset
  (`<hash>-h<cm>-y<mm>`, models/primFile.js yPhase; the voxelizer hands a model its `y`), else the river camp's
  footbridge came out a voxel off and a squad crossed to the wrong bank (test/riverPatrols.test.js). A placement turned
  by other than a right angle samples the file's voxel boxes turned, not the old shapes: its edges may differ by a
  voxel (none of the scenes' converted placements is).
  The models not converted, and why: the car, the motorcycle and the jet (vehicles any colour, size, fuel, load:
  their parameters shape them), the port's kinds and the crash barriers and light masts (any length; the container
  blocks by their rng, which the voxelizer seeds by their place in the scene), the cloth works' curtains, banners,
  flags, stalls, tents and tarpaulins (kinds of many colours and sizes), the surveillance cameras, cabinets, racks,
  monitors and mirrors (a box or two each), the furniture and the couch (kinds), the island (its rng). For kinds like
  these a layout with parameters (the brazier's way, FEAT-205) suits better than a file a parameter set.

**Still made in code**:
- **The Rig stage**: only drawing aids now (the heli pad, the dragon's walls, the phoenix's perch, the tank's track shoes
  and muzzle flash, the motion overlays). Every object of the 📦 Objects list and every rig of the Rig list is a file.
- **src/models**: 176 files; 25 read a file; 80 still lay shape prims in code (`shape: '…'`). The most (2026-12-23 morning; since then
  the catacombs, carrierBelow, hallway, spaceship, sea colossus and four of the base's moved, above): carrier 49 (its
  jet left), car 35 (a vehicle any colour, size, fuel and battery: its parameters shape it; a layout with
  parameters, not a file a set, would suit it), clothWorks 25, port 21, surveillance 20 (its cameras' and racks' boxes left),
  treeKinds 16 and climbRock (procedural by the user's decision), motorcycle 14, furniture 14, island 13 (its rng by its place in the scene: not a file a parameter set), couch 11 (a furniture kind
  any colour and width), … The places among them (castle, hallway, waterWorks, militaryBase, catacombs, fairground) are FEAT-205 (c)
  world data; the kinds want the brazier's treatment (a maker from the old builder, `--check` on the voxels, the builder
  deleted).
- **src/render**: 254 files; 164 still make three.js geometry (`new THREE.…Geometry(`): church 37, props 21, campPower 16, waterworks 14, doors 13, cityLife 12, treeDetail 10, torches 10, markers 10, loose 10,
  castleCourt 10, …; cityLife and enemies keep their effects and sized boxes; the converted ones keep a few (routeProps 4, cityProps 7, frigateCrew 5, ossuary 6, heliMesh 5:
  sized by the voxel, the route or the staff). Left as they are, parametric or drawing aids: props.js (masts, radars and
  nets sized by their parameters), doors.js (the hardware sized by the door), waterworks (the mill wheel's R and W),
  campPower's leftovers, torches.js (the wall torch's handle and lean follow the wall's distance, 0.05–0.7 m; the candle
  sized by models/candle.js), church (tied to its voxels: the building-files plan). The rest of src/render is drawing aids, effects and instancing of shapes sized at runtime.

## Inventory of src/models (2026-12-30, WP-MODELFILES)

The user's question (2026-12-30): "why is catacombs, church, cenote, catapult, … still in src/models and not a scene?"
They were scenes already (the fantasy world's zones; public/examples/scenes/catacombs, catapult, cenote open them) and
their shapes baked files; what src/models still held for them was each one's parameter list, small behaviour hooks
and, for the cenote, a live carve of the island's terrain. The user's rule for the rest (2026-12-30): **a generator
kept in code needs a really good reason**: most can be ported to an object, a rig, a scene, land data or a
file-driven builder reading data; one kept in code keeps its numbers and choices in rules or data files.

**Done in stage 1** (WP-MODELFILES, round 413): the catacombs, the catapult and the church are **model files**,
public/library/models/<model>.json (label, parameter list, `free`/`bake`, shape, hooks as data), read by
src/files/modelFiles.js and made models by the one generic loader src/models/fileModel.js
([model files](../../engine/world/models.md#model-files-the-definition-is-a-file-too)); the cenote is a **terrain
feature** (src/world/gen/terrain/cenote.js `cenoteStamp`, its numbers src/files/rules/cenote.json; the island gives its
record, `cenoteFeature`). models/catacombs.js, catapult.js, church.js and cenote.js are deleted; sim/cenote.js no longer
imports models/ (its srcLayout exception gone). Built the same, to the bit: each model's prims, portals, heaters, crew
and records for the scenes' and the default parameters, and the cenote's shape, solid, rock, carves and record over its
island, compared against the deleted code. A parameter set with no baked file: the editor shows *Its file: needs a
bake … node tools/authoring/primFiles.mjs <model>* (models/primFile.js `fileStatus`) rather than a file-driven builder:
the builders exist only in git, and the bake keeps the file the source (a file-driven builder for the catacombs' seeded
grid is stage 2's choice to make).

**Done in stage 2** (WP-MODELFILES2, round 414): the twelve `primModel` lists and the mixed models' baked halves are
**model files**: castle, castleCourt, cryptChapel, dustyAltar, fairground, frigate, hallway, riverCamp, seaColossus,
causeway, waystone, shipSection, spaceship, carrierBelow (carrier.js), hqBuilding, barracks, helipad, guardPost
(militaryBase.js) and guardedOffice (surveillance.js); and the water works, which were not `primModel`s but layouts
with parameters (`layoutModel` over props/water/*) with a `pass` each: all ten of them (spout, hoseJet, sluice,
waterWheel, tipFrame, and flume, cistern, weir, canalLock, culvert, added since the inventory's count) are model files
with a `layout` shape. Every `pass` became hooks of the one runner (models/fileModel.js), new generic ones where a pass
did more than lay parts: `let`, `doors` (the castle's portcullis and gates, the drawbridge), `set` (a list's items or an
object changed in place: the hallway's burst and way out, the castle court's spouts, the dusty altar's dust, the guard
post's gate, the carrier's burst moved along its passageway), `drop` (a list emptied, a key deleted), `emit` (a list
laid from the placement, with repeats: the fairground's soft bodies, the ship section's sprinklers, every water work's
water), a shape's `bare` (the frigate at sea), `derive` and `also` (a layout's), and values with sums (`=…`, rig/rigLayout.js
layoutExpr, which gained `mod` and `pick`), branches, the layout entry's numbers, what the baked file built, a kind's
points (`@point`, rig/kindPoints.js: the frigate's entry port, which her hull's lines decide), and two makers of engine
data (`@make`: `wheelDrawn`, `gate`). Parameters may take a rig's tuning key (`tuning`) or a named list (`optionsFrom`).
Built the same, compared with a throwaway script before and after (prims, heaters, portals, records, softs, mills,
sluices, parameters, file status) for each model's defaults at three voxel sizes, every example scene's placement and
each parameter changed in turn (1577 cases): identical but for a ship section's burst heater at a 0 J blast (its
`blast` key left out rather than undefined: the voxelizer makes them the same); `scenes.mjs check` without drift. The
twelve src/models/*.js and models/waterWorks.js deleted; carrier.js, militaryBase.js and surveillance.js keep only
their unbaked halves (stage 6). One thing the code had that never worked: hqBuilding's `children` (its corridor place),
dropped by `primModel` since WP-E; the model file keeps that (no children), the scenes place the corridor themselves.
**Kept in code from this stage, with the reason**: models/wheelDrawn.js (moved from waterWorks.js: a water wheel's
drawn shapes from its numbers, drawing code shared by the water wheel's model file and the mill; not a model), the
`gate` maker in fileModel.js (a hinged gate's sluice record: its hinge, mass and damping from its leaf and the library
entry's gate block, physics set-up shared by the sluice and the lock), and the frigate's entry port in
src/vehicles/ship/register.js (her hull's lines decide it: her layout is engine code, the model file names the point).

**Done in stage 3** (WP-MODELFILES3, round 415): of the twelve entry and layout models, nine are **model files** with an
`entry` shape on stage 2's runner: brazier, deck, furnishedHouse, house, mill, officeBlock, smithy, temple and
villageHouse (public/library/models/<model>.json). What their code did is `emit` hooks (`value`: a key set) on an
entry's own values, added in one small module the runner imports (models/entryModel.js): its file's layout points
(`@filePoint`, `@filePoints`: the deck's lookouts and stairs, the mill's axle and fire, the brazier's fire, the smithy's
way in), its fire's start (`@ignite`, with the old fallbacks as `else`), its furniture as bodies (`@furniture`: the
furnished house, the office block when furnished) and the voxel cell grid (`@cell`, `@cellBox`: the smithy's stations,
the blade's poses and the fire pot's charcoal, its height a sum of the placement's coal); and an entry that says more
than an id: laid by a context (`shape.ctx`: the brazier's height and radius, the mill's axle and race wall, the temple's
open doors and its double great door), names `derive`d first (the mill's `high`), the file named by a parameter
(`idParam`: the house's and the village house's `file`) or picked by its sizes (`pick`: the temples' two files and their
halls, the table TEMPLE_FILES was), parameters `clamp`ed (the brazier's) and the editor's `generator` (the house's, its
panel writing a new file: models/modelGenerators.js). `emit` gained `append` (added to what the file built: the
charcoal into the smithy's prims). The mill's wheel is stage 2's `@make: wheelDrawn`; the office block's finishes'
record a maker `officeDress`. Built the same, compared with a throwaway script against integrate-dec24 (prims, records,
heaters, mills, furniture, props and parameters; defaults at their voxel size and none, every example scene's
placement at its place's voxel size, parameter sets changed at three voxel sizes: 173 cases): identical but for the
furnished house built with no voxel size (the code passed none on to its file and laid nothing sensible; the model file
lays it at 0.1 m, no scene does that); `scenes.mjs check` without drift. The nine src/models/*.js deleted; what of them
was not the model moved: the temple's candles, braziers and webs (templeObject, an authoring helper: stage 8 to
tools/authoring) and its files' table to models/templeObject.js (read from the model file), the village house's plan
(housePlan, frameWall, VILLAGE_HOUSES: its files' maker and drawing read it) to models/villageHousePlan.js, the office
block's frame (OFFICE_BLOCK, doorsOf, officeDress: the office movie's code and tests read it) to models/officeBlockFile.js,
the furnished house's file id to its design. **Kept in code from this stage, with the reason**:
- **droneCamp**: the ring of bastions is laid round any radius with a gap at the gate's bearing, the pads, poles and
  sandbags by the radius; a layout's repeats are linear (an axis, a count, a spacing), so it makes its layout and
  registers it in memory, and render/villageDrawing.js makes the same one to draw it. Its numbers moved to
  src/files/rules/droneCamp.json. A polar repeat with a gap in rig/rigLayout.js would make it a model file (a layout
  shape with parameters): a change to the layout format every rig reads, left for its own package. **Done** (FEAT-485,
  round 459): [the drone camp as files](#the-drone-camp-as-files-feat-485-round-459-wp-auditport2).

### The drone camp as files (FEAT-485, round 459, WP-AUDITPORT2)

The showcase audit's G7 ([the showcase audit](../../engine/files/showcase-audit.md)). The layout format got a **ring**
(rig/rigLayout.js: `{ ring: { r, count | spacing, from, span, gap: { at, width | arc }, face } }`, the set-up files'
angles, which world/gen/terrain/homeSetups.js now reads through the same `ringCopies`), a part laid **on** a type of
point, **"{n}"** in a part's name and a condition on a **sum** (`{ param: '=…', above }`)
([rig files](../../engine/editor/rig-files.md#layout-where-things-are-on-it)). With them the camp is one file: the
library's layout file props/military/drone-camp (parameters radius, gate, gateGap, drones, jammers and kit; the ring of
bastions, the command and crews' tents, and the small pieces on its points: desk, pads, mast, jammers, panel,
floodlights, sandbags; every number of models/droneCamp.js and src/files/rules/droneCamp.json in it) under the model
file library/models/droneCamp.json (a `layout` shape; its hooks the tents' moisture, the camp's load and what
render/campPower.js draws, read from the file's points with `@filePoint(s)`: a layout model's hooks now have its file and
context). render/villageDrawing.js draws the same file for the placement's context; the camp page (editor/camp/stage.js)
lays its HESCO ring from it (its scene file's `camp.ring`, the kit off). models/droneCamp.js and its rules file are
deleted; nothing of the camp is left in code. test/auditPort2.test.js reads the old module from git (2e9045b34) and
compares the placements (radii 5 to 30 m, seven gates, every count of drones and jammers), the build (prims with their
voxels sampled, loads, props) for the scenes' placements and more, the drawing's instances, the page's cells and the
set-up files' rings.
- **villageProp**: one type of thirteen kinds built three ways (the cobbles drawn along a way, no voxels; a hitched
  cart a moving prop of the simulation, models/groundProp.js; the rest its kind's file laid by its kind's own clamped and
  rounded parameters, the fence's bays from its length), its kind tables read by the tests. A model file a kind would
  change every scene's type (51 placements). Its fence numbers moved to src/files/rules/villageProps.json.
- **cityBuilding**: its fabric is its file already; what stays generates what is in it (each room furnished by its kind
  and the seed, world/gen/city/furnish.js; the portals and stairs between bands of floors; a file made in memory for a
  set the library has not got), and it is the city's API (cityPlanOf, floorBand, loadCityFiles, cityBuildingsOf: main.js,
  sim/createSimulation.js, the prebuild worker, tools/authoring/makeCity.mjs). Its labels, curtain colours and portal
  offsets to a rules file in stage 8.

**Done in stage 4** (WP-MODELFILES4, round 416, 2026-12-31: the first half of the 45 record placements): 27 placements
that lay no voxels are **model files** with a new shape, `records` (nothing laid: what it makes is what its hooks
`emit`), on the one runner: the zones and stirrers (gravityZone, timeZone, weatherZone, windJet, windHose, waterVortex),
the drawn things (teaCup, flowerBed and groundCover, `hidden` as their code was, spikeStrip, looseProps, spiderWeb), the
creatures and craft a prop or record stands for (monkeys, apes, giantSpider, kraken, submarine, dragon, jetFlight), the
showcase men (climber, throwPair, wallRunner, fightPair, actor, campPatrol) and the furniture as bodies (furniturePiece,
livingRoom). The runner gained (models/fileModel.js) `{ "@params": true }` (the placement's parameters: a zone's record,
a troop's prop), `@or` (the code's `??`), `@key` (a table's entry), `@merge` (a spread), `@each` (a list made by a
repeat: the patrol's round), `@rule` (a rules file's number: a log's, waterPaths.json), paths into a name (`"$clothes.kit"`)
and `hypot` in the sums (rig/rigLayout.js); a file's `paramSets` (the patrol's drawn path and area, shared with every
patrolling man: ai/patrol.js PATROL_PARAMS) and `hidden`; the engine code the files name is listed in one small module,
models/recordModel.js (makers `dressedAs`, `drawnPatrol`, `placed`, `livingRoomPrims`, `hexToRgb`; lists `formations`,
`furniturePieces`; the parameter set `patrol`; the rules file `waterPaths`). What was a table in the code is the file's
data now: the dragon's ages (health and scales by age), the fight pair's skill trees by style, the climber's skills by
level, the web's dew. Behaviour stayed where it was already (the sim/ and ai/ modules each record names: sim/apes.js,
sim/thrown.js, ai/closeCombat.js …; the men's skills and clothes from ai/skills.js and ai/archetypes.js): what the deleted
code held was placement and the tables above, no behaviour of its own. The broken glass a spike strip lays moved to the
sim (sim/tyres.js `glassPatch`, read by models/voxelizer.js). Built the same, compared with a throwaway script against
integrate-dec24 (every record the build makes, the parameter list and label; defaults, every placement in public/ (scenes,
groups, rigs), each parameter at its min, max, a step on and each option, at 0.1 and 0.25 m voxels: 1533 cases): all
identical. The 27 src/models/*.js deleted; the tests that imported them read the model (`MODELS.actor.params.act.options`,
the web's record from `MODELS.spiderWeb`).
**Left for stage 4b** (18): agentGroup, formation, squad, enemy, animal, dog, seaLife, cavalry, helicopter, suv, camera,
light, portrait, imported, scannedProp, statue, groundProp, treeObjects. Not kept for a reason of their own but because
each module is more than its placement: tables and functions other code imports (animal's and dog's species and breeds:
some 50 modules of sim/, render/, ai/, rig/; seaLife's SEA_SPECIES: sim/ and render/; squad's squadMen and enemy's guardKit
and trackSpecOf: the editor, rig/stage.js, the tests; agentGroup's expandGroup and formation's drillTree; suv's SUV_PARTS:
render/cars.js, sim/ordnance.js; light's LIGHT_KINDS and LIGHT_WHEN: the editor's light tools; portrait's portraitStep:
sim/acts.js; imported's importedParams and embedDef: the editor, the story; scannedProp's ASSETS), so each table moves to a
data, rules or creature file first; and the few that lay prims (statue, scannedProp, imported, groundProp) from their
objects. treeObjects is the trees' palette (the user's decision 2026-12-19: trees stay procedural), not records: it stays.

**Done in stage 4b** (WP-MODELFILES4B, round 438, 2026-12-31): the 17 are model files with a `records` shape
(public/library/models/<name>.json, in its index); their src/models/*.js are deleted. treeObjects stays code, as the user
decided. The tables other code imported moved first:
- The species, breeds, coats and the sea's species went to rules files (src/files/rules/species.json, dogBreeds.json,
  seaLife.json), read through one creature module, src/files/creatures.js. Some 80 modules and tests now import it in
  place of models/animal.js and models/dog.js.
- The SUV's parts went to suvParts.json, read by sim/suvPartList.js. The scanned props' list and the materials' densities
  went to scannedProps.json.
- The sea's wanted files went to sim/seaFiles.js, and the portrait's step and dress to sim/portrait.js. This removes the
  sim's 18 srcLayout exceptions on models/.
- The men went to ai/squadMen.js, ai/guardMen.js and ai/drillMen.js: squadMen, guardKit, trackSpecOf and drillTree, as
  they were.
- The light's kinds and hours went to models/lightWhen.js.
- groundPropSpec went to sim/groundProps.js.
- The group's reading went to models/groupExpand.js, and imported's helpers to models/importedObject.js.

The runner gained a few small things (models/fileModel.js): a `truthy` condition, an `assign` emit (a maker's whole
record merged into the build), a parameter's `tuningValue` (its default from a rig file's tuning: the SUV's size), a
`{ "paramSet" }` entry that lays a shared parameter set where it stood, and a model's `inert`, `paramGroups`, `create`
and `children` (the camera's and the group's).

A few makers stay engine code, each for a reason. models/recordModel.js names them:
- expandGroup: the Groups module's reading of a group definition, which crews and the Story share. It is not the
  placement's own content.
- importedBuild: an imported model's test functions over its library entry's cells. Those cannot be data.
- solidBoxes: a library object's solid, as boxes.
- carBuild: the car is still a code model (stage 6).

Built the same. A throwaway script compared every model against the old code (401a72fc5): its defaults, every placement
in public/, 36 example groups (drills, horse archers, herds, packs), and each parameter at its min, max, a step on and each
option, at 0.1 and 0.25 m voxels. It compared every record, the parameter list in order, the label, create and children:
4497 cases and 11 differences. All 11 are the `about` text added to models whose code had none. A key left undefined and
a key left out compare the same.

**Done in stage 5** (WP-MODELFILES5, round 417, 2026-12-31: stage 5a, 28 of the 29 small props and 4 of the 8 places): 32
model files with a new shape, `shapes` (the voxelizer's simple shapes are what the hooks emit into `prims`, with the
fires, lamps, alarms and records the code made): alarm, boulder, burner, candelabra, candle, chair, commandPost, couch,
crate, deadWood, fence, floodLight, gasCylinder, grass, gunRest, hedge, impactLab, metalBar, phoenixPerch, rangeTarget,
sideTable, torch, trainingDummy, wall, waterJet, window, windTurbine, woodPile, and the places openSea, officeShell,
volcano and solarPark. A shape kind rather than a layout or a library object because these props lay spheres, capsules,
cones and prisms with density, moisture and seed, which a layout's parts cannot say, and the sim reads the prims at load
(no fetch). The runner gained (models/fileModel.js) `@rng` (the build's rng drawn n times: the volcano's ridges, the
candle's flicker), `@tuning` (the rig's tuning key: the gun rest's muzzle), `@rig` (a path into the placement's rig), an
emit's `carry` (names carried from repeat to repeat: a pile of books, the wood pile's layers) and `cbrt`/`pow` in the
sums (rig/rigLayout.js); the engine code the files name is one small module, models/shapeModel.js (makers `parkMiller`,
`serial`, `parseAims`, `propBase`, `windowHalf`, `composeWhen`, `groundPropSpec`, `wireTopping`; lists and rules
`chairKinds`, `toppings`, `lampWhen`, `lampSeasons`, `glassTypes`, `windowFrames`, `failure`). The window's shape
(frames, glass kinds, outline, panes), read by sim/windows.js, render/windows.js and render/glassLight.js, moved to
sim/windowShape.js (the sim imported models/window.js: an exception srcLayout no longer needs); a flood light's aim to
models/lightAim.js `lampDir`. Three modules that built a prop at load (coatings: the boulder; city furnish: the chair;
voyage: the wood pile) take the file lazily, the model files being read by a top-level await. Built the same, compared
with a throwaway script against the old code (every prim and record, the parameter list; defaults, the 640 placements in
public/, each parameter at its min, max and a step either side, each option and each pair of options, at seven voxel
sizes, the wood pile at every count and arrangement, the gun rest under its own rigs: 16676 cases): all identical (the
dead hedge's prim has no `moisture` key where the code wrote it undefined: the same JSON). The 32 src/models/*.js
deleted. No new library objects.
**Left for stage 5b** (4 places and 1 prop): greatHall (its gables and roof carved by test functions of its own: a
voxel-test shape the `shapes` kind has not got), campIsland (a land: stage 7 with the lands), climbGym (gymLayout and the
GYM_* tables other code reads: the climbing sim and tests; the tables to a data file first), voyage (with the camp site's
and the tavern's roofs, custom carved shapes as the hall's). furniture is not a model (room helpers buildingFile and
models/recordModel.js livingRoomPrims call): stage 8 with the not-models.
**Stage 5b done (round 437, WP-MODELFILES5B, 2026-12-31):** greatHall, climbGym, voyage, campSite and tavern are model
files of `shapes`. The `shapes` kind gained a **cut shape** (`{ shape: 'cut', bounds, all: [test, …] }`: tests on a
coordinate, `{ on, min, max, abs }`, `any` and `not`, and on a pitched roof's slope, `{ on: 'y', roof: { along, mid, peak,
fall, run }, min, max }`: the height peak − fall·|c − mid| / run, the coordinate between it plus min and plus max), made the
voxelizer's `custom` prim by models/shapeModel.js `cutPrim` when the model is built: the hall's gables (the end walls over
the plate, under the slope) and its shingles (a band over the slope), the tavern's the same; no test function in a file.
The runner gained paths in its sums (`"=$G.W/2"`, `"=$room.1.2-0.4"`: rig/rigLayout.js layoutExpr) and a `with` whose
params are values of the placement's (the camp site's pit: the wood pile's own file, its moisture the placement's). The
climbing gym's tables (GYM_SIZE, GYM_NAME, GYM_WALLS, LEAD_CLIPS) moved to src/files/rules/climbGymPlan.json and its plan,
`gymLayout`, to src/sim/climbGymLayout.js (the sim, its drawing, the city and the tests read it from there; sim/climbGym.js no
longer imports models/, its srcLayout exception gone); the model file names it as a maker. The voyage's stops are
world/transport/sea/route.js `parseStops` (a maker). Compared with a throwaway script against the deleted code: defaults,
the 16 placements in public/, each parameter at its min, max, a step either side and past each end, each option and each
pair of options, the gym's two parts and the hall on its own at every size's ends, at eight voxel sizes (1872 cases; each
cut shape's test against the code's at every voxel centre of its bounds, three grid offsets, 2.05 billion points): all
identical. The three src/models/*.js deleted. No new library objects. **Kept in code, with the reason**: the climbing
gym's plan (sim/climbGymLayout.js `gymLayout`): its spots are sums of the hall's width and depth (some from its back wall,
some from its front; rows of benches, the café's tables, the changing rooms' spots), read by the sim, the drawing and the
tests as one record; a plan of sums is code until the layout format can say a spot relative to a side (its numbers to the
rules file with the kept generators', stage 8).

**Done in stage 6a** (WP-MODELFILES6A, round 418, 2026-12-31: the first half of stage 6): the vehicles and the port's kinds are
**model files of `shapes`**, laid by their numbers (the brazier's way: one file for any value, no file a parameter set):
car, motorcycle (and bicycle), jet (the carrier's deck park; models/carrier.js keeps the flight deck, which reads its
file already, and its children), the port's nine kinds (containerBlock, containerShip, railWagons, terminalGate, lightMast,
crashBarrier, roadBridge, signGantry, terminalBuilding: any length, count or size) and the docks. The SUV's body is the car's
file (`{ "@build": "car" }`; recordModel's `carBuild` is gone), and so are the tank's and the rocket truck's bodies (their
models read the car's file). The runner gained (models/fileModel.js) a repeat's own `let` (worked out once a turn at its level,
before the repeats inside it, only on a turn its `while` lets through: a stack's height drawn from the rng before its tiers,
as the code drew it), an emit's `spread` (each item a list: a row of posts, then the beam over them) and `@build` (another
model's whole build). Repeats along a length were there already (`{ as, from, step, while }`: a crash barrier's posts every 4 m,
the rope walk's posts, the shed's doors). The engine code the files name is in models/shapeModel.js (makers `tankLiters`,
`powertrainOf`, `packKWh`, `bikeOf`, `shipStowage`, `numberList`, `docksLayout`, `browSlab`, `slipRibs`; rules `carCabin`,
`containers`). Moved out of the deleted modules first: the car's dashboard and seats (DASH) to src/files/rules/carCabin.json,
read by sim/carPhysics.js (sim/cars.js no longer imports models/: its srcLayout exception gone); the containers' sizes to
src/files/rules/containers.json and models/port.js's other exports (the lines' looks and colours, the reefers' white,
`shipStowage`) to world/transport/port/containers.js (the terminal's srcLayout exception on models/ gone); the docks' plan
(`docksLayout`, `docksPoints`, `docksPaved`, the docks' files and slip, and the brow's and the ribs' voxel tests) to
models/docksLayout.js. Built the same, compared with a throwaway script against the deleted code (defaults at seven voxel
sizes, the 167 placements in public/ at their world's voxel size and at 0.25 m, each parameter at its min, max, a step either
side and a step in from each end, each option, three colours, and pairs of the car's powertrain, fire, pack and size, the
container block's reefers, twenties and fill, the train's locomotive and load, the jet's rockets and fuel and the docks' brow,
level and berth, each with two rng seeds: 4568 cases; every prim, record and prop compared, the docks' custom shapes sampled
over their bounds and at the voxels' middles, the parameter lists in order and the labels): all identical; the files add an
`about` text the code had not. car.js, motorcycle.js, port.js and docks.js deleted; carrier.js keeps the flight deck and the
carrier. No new library objects. **Kept in code from this stage, with the reason**: models/docksLayout.js, the docks' plan:
one record of the quay's, the yard's and the berth's places read by the voxels (the model file names it), the drawing
(render/docks.js, shipyardDrawing.js) and the yard's people (world/transport/sea/shipyard.js); its quay's points are its file's
(buildings/docks/quay) already, its other spots sums of the level and the berth (a plan of sums: as the climbing gym's, until
the layout format can say them). The brow's slab and the hull on the stocks' ribs are voxel tests (a slope along a line
between two points, the nearest of a table's frames), not cut shapes: they stay functions in docksLayout.js, named by the file.
**Left for stage 6b**: the cloth works (curtains, banners, flags, stalls, tents, tarpaulins), the base's blast walls and roads,
and the streets' and the rail's runs on route data. Not in 6a's list and left with them: the rocket truck, the naval
launcher, the rowing boats and the tank (their own vehicles' code; the tank's and the truck's bodies now the car's file).

**Done in stage 6b** (WP-MODELFILES6B, round 445, 2026-12-31: the second half of stage 6): 23 **model files of `shapes`**,
laid by their numbers: the cloth works' curtain, banner, flag, marketStall, tent, tarpaulin and clothWalker (the cloth
simulation stays the engine's, sim/hangingCloth.js, sim/lines.js, sim/clothCut.js: what moved is each placement's frame,
cloth nets, pins, guy lines and numbers), the clothesline (its wash src/files/rules/laundry.json; a garment's pieces
sim/laundry.js `garmentShape`, read by the file, render/laundry.js and sim/cloth.js, whose srcLayout exception on models/ is
gone), the base's blastWall and road (any length: models/militaryBase.js held nothing else and is deleted), the railway's
railTrack, railStation, railBridge, levelCrossing and railTrain (laid along the line's data: its tracks, its stations'
plans, a car's pose at its head along its track), the cityStreets (laid along its layout's roads, car parks and park: the
kept sweep's passes as repeats over its edges, its roads' widths the city's rules), the navalLauncher, the rocketTruck and
the tank (their bodies the car's file, `@build` with `defaults`), and the rowBoat with the motorBoat, sailBoat and canoe
(their parameters the rowing boat's: `paramsFrom`). The runner gained (models/fileModel.js) an `@each`'s own `carry`,
`@concat`, `@pairs`, `@min`/`@max`, the `object` condition, `@build`'s `defaults` and a file's `paramsFrom` and
`paramsFirst` (the SUV's parameters now the car's: [known limitations](../../engine/known-limitations.md#models-from-files-feat-200-wp-modelfiles)
loses its entry); `atan2` in the sums and a sum's tokens kept by its text (rig/rigLayout.js). Moved out of the deleted
modules first: a city station's plan (`footbridgeBoxes`, `stationFurniture`, `hallX`) to world/transport/rail/station.js
(riders.js's srcLayout exception gone), the places' tracks (`RAIL_PLACES`, `placeTracks`) to models/portCoast.js, a city's
layout's choice and its helpers (`layoutOf`, `streetsData`, `streetsOf`, `layoutOpts`, `streetsLayout`) to
world/gen/city/streetsLayout.js, the boat's engine code to src/vehicles/boat/rowBoat.js (voyages.js's srcLayout exception
gone; its parameters and the kinds' defaults read from the model files). Built the same, compared with a throwaway script
against the deleted code (defaults, every placement in public/ and the Port city's and the region's cities as stored and
from their seeds, each parameter at its min, max, a step either side of each end and of its default, each option, three
colours, combinations (the curtain's kind, cloth and width, the stall's goods, seed and width, the banner's foot and
cloth, the tent's wall, ridge and length, the walker's round of 1 to 4 points each way and an agent of the Rig given as an
object, a list, a text or none, the line at every length, the tarpaulin's load, the road's surface, the wall's panels and
wire, the train on every track at three heads), four voxel sizes (0.1, 0.25, 0.5, 1 m), two rng seeds: 14190 cases;
every prim, record, cloth, line, snag, prop, seat and walk body compared, the boats' custom shapes sampled over their
bounds, the parameter lists in order and the labels): all identical, to the order of their keys; the SUV's list the same
but for the order of the fields inside its four entries from its rig (its `value` first). The nine src/models/*.js
deleted. No new library objects. A city's streets take 25–50 ms to lay from their file where the code took under 1 ms (a
city is laid once a scene).
**Kept in code from this stage, with the reason**: src/vehicles/boat/rowBoat.js `rowBoatBuild` (named by the boats'
files): a boat's planking, its open inside, its stripe, floorboards and thwarts are voxel tests on its hull's lines
(sim/buoyancy.js `rowBoatHull`: its keel, sheer and half-breadth at any point), the same lines it floats by and is drawn
from, and its float record (seats, rowlocks, loads, a sailing rig) is what sim/boats.js and render/ read: the hull format
is the buoyancy's, not a cut shape's; world/transport/rail/station.js, a station's plan of sums (its footbridge's 38 steps
and landing, its benches by the canopy's length) read by the voxels, the drawing and the riders as one record (as the
docks' plan); world/gen/city/streetsLayout.js, which layout a City streets object lays (the city's generator, not a
model).

### Stage 7: the lands (round 419, WP-MODELFILES7)

**Done on its branch (2026-12-31).** The lands are **land files**: island (with its waterfall, canal, pond and cenote),
campIsland (with its beach: stage 5 left it here), beach, seaRocks, wreckCoast and the dragon isle's windows
(fantasyLand) are model files of a new shape `land` (public/library/models/<model>.json: label and parameters; made a
model by src/models/landModel.js, one line in models/fileModel.js), their ground and features a land file per parameter
set and voxel size (public/library/lands/generated/<model>/<hash>-h<cm>.land.json and .land.bin, listed in its
index.json; read by src/files/landFiles.js, laid by src/world/gen/terrain/landFile.js;
[the format](../../engine/world/models.md#land-files-the-lands-are-files-too)). Their generators are **authoring code**
now: src/models/island.js, islandFall.js, campIsland.js, beach.js, seaRocks.js and wreckCoast.js moved to
tools/authoring/lands/, and fantasyIsland.js's land (its places' numbers, the height functions, fantasyLand) to
tools/authoring/lands/dragonIsle.js; its signpost and landing stage (no lands) to src/models/landingStage.js, the
`LANDS` registry the archipelago draws by function (the Port city's coast) to models/portCoast.js. The authoring tool
tools/authoring/landFiles.mjs runs a generator for each scene placement (at its world's voxel size), the sets the tests
build and each land's defaults, and writes what it built: the ground as a column per cell (bottom, top and water tops
float64 as made, its kind of ground, the cell's noise the build's rng or a hash of its place as the generator drew it, a
beach's two band fades), height-field prims as they were (float32), the rest of its prims as data, a cenote as its
record and exit (its carves made again by src/world/gen/terrain/cenote.js `cenoteCarves`: cenoteStamp split so) and a
moored boat as the call that made it (models/rowBoat.js placeRowBoat: hulls are cut by tests); every file is laid again
as it is written and must give the same prims. 26 files, 1.8 MB (the dunes' beach 360 KB, the shakeSea beach 230 KB, the
carrier's camp island 170 KB, an island 50–130 KB, the tests' two beaches 95–100 KB, a coast or a window of the dragon
isle 1–25 KB; float64 kept so that
the voxels are the generator's to the bit: quantised to the voxels, an island was 6 KB, but a box thinner than a voxel is
widened about its middle by the voxelizer, so a quantised level does not always give the same voxels). The page reads a
scene's land files before it builds it (main.js, sim/prebuild.worker.js `loadSceneLands`); node reads one when asked.

Compared with a throwaway script (the world built from the old generators, src/models/*.js at fcac7893f read from git,
against the world laid from the files: every typed array of the world and every record, by hash): the defaults, every
placement in public/ (35: the islands of the carrier, cenote, fantasy, heliBattle and intro scenes, the camp islands, the
dunes and shakeSea beaches, the rocky coast, the wreck coast, 18 windows of the dragon isle) and each parameter at its
min, max and a step on (width, depth and length at 1.5× rather than their max, a 300 m coast being 2 GB of voxels), each
flag flipped and each option, at two voxel sizes each (0.25 and 0.5 m; the camp island and the coasts 0.5 and 1 m):
666 cases (with the three sets the tests build), 0 differences. Two of the dragon isle's windows (the smithy's and
the forest's) lay nothing in a world of their zone's size alone, from the old code as from the file (their ground is
under their zone's floor).

**The seed:** a land's rng (an island's colour noise) and its seeded shapes are baked per parameter set, the seed one of
them: a file per seed a scene uses, not one for any seed. A new seed (or any new setting) lays nothing until the tool is
run (the editor says *needs a bake* with the command; [known limitations](../../engine/known-limitations.md#models-from-files-feat-200-wp-modelfiles)).
The colour noise itself is not in the file: the build's rng is drawn once per cell at load, as the generator drew it.

**Kept in code, with the reason:**
- **reef** (models/reef.js) and **dunes** (models/dunes.js): not lands but the terrain's brushes and characters (the Reef
  brush, a terrain area's `reef` and `dunes` character: models/terrainLayer.js, terrainCharacter.js, dunePaint.js), which
  shape whatever ground the user painted, any size and place; a file can hold a shape made once, not a rule applied to
  painted ground. The beach's dunes were baked with the beach (its generator calls duneField).
- **archipelago** (models/archipelago.js, drawn by render/archipelago.js): not voxels but the drawn sea floor round a
  scene's places to 2.6 km, from the scene's own list of islands (data already: `archipelago.islands`), shelves round its
  zones and its lands' heightmaps (files/landMaps.js): sampled wherever the camera looks at any distance; a file of it
  would be a heightmap a scene, its look then the file's resolution. Its noise and the islands' profile are the
  renderer's. (A question: bake each scene's archipelago into a heightmap? Default: no.)
- **portCoast** (the Port city's coast, 5 placements): left for a later stage: its surface (portSurface, drawnHeight) is
  read live by the rails' drawing (render/rail.js), the sea and world/gen/port/coastBake.js; those readers move to the
  file's grid first. Done in round 460 ([the Port city's coast](#the-showcase-audits-ports-the-port-citys-coast-round-460-wp-auditport3)).

### Stage 8: the not-models to their folders (round 420, WP-MODELFILES8)

**Done on its branch (2026-12-31).** src/models holds the models and the model machinery only. **Moved** (57 modules, git
mv, every importer, test, tool, worker URL and doc path rewritten; the code itself unchanged but for its imports):
- the terrain engine and its brushes and characters to **src/world/gen/terrain/**: terrain, terrainLayer, terrainCharacter,
  terrainHeightmap, terrainRebuild, groundTakeover, surfacePaint, swarmPaint, ivyPaint, dunePaint, dunes, reef, waterPaths,
  pathStructures, homeSetups (a group's home's set-up on its terrain area), archipelago (the drawn sea floor's heights);
- the building designs (the authoring side: they write building files) and plans to **src/world/gen/building/**:
  buildingDesign, houseGenerator, houseParams, furnishedHouseDesign, officeBlockDesign, officeBlockPlan, villageHouseDesign,
  villageHousePlan, docksDesign, furniture (the rooms' furniture as prims: buildingFile and recordModel call it); the
  city's to **src/world/gen/city/**: cityBuildingDesign, cityBuildingIds, citySaved; the docks' plan to
  **src/world/gen/port/docksLayout.js** (the shipyard reads it there: its srcLayout exception gone);
- the routes to **src/world/transport/routes/**: routeNet, transitRoutes (world/life/life.js's and traffic.js's exceptions gone);
- the hit zones and the trees' kinds to **src/sim/**: hitZones, humanZones, creatureZones, vehicleZones, treeKinds, with a
  light's hours, lightWhen (the sim read them all: 17 exceptions gone); an object's light pieces in the world to
  **src/rig/pieceLightWorld.js** (beside rig/pieceLights.js; sim/lights.js's exception gone);
- a light's aim and keyframes, the dog's head and the climbing holds (and their worker) to **src/render/**: lightAim,
  lightAnim, dogHead, climbHolds; teeth and tongues to **src/people/body/**: teethSet, tongueSet (sim/faceSculpt.js's two
  exceptions gone); the carrier's hull lines to **src/physics/floating/carrierLines.js** (physics/shipCore.js's exception
  gone);
- the cable tools' shared core (the scene's Cable tool and the Objects editor's Lines tool both use it), an object's own
  lines, its coatings and the model library to **src/objects/**: cablePick, cableShapes, cableSources, curveMath,
  objectLines, coatings, modelLibrary; the cable's data (normalized by the scene files) to **src/files/cableData.js**; the
  cable commands (the editor's and the assistant's) to **src/editor/cableCommands.js**;
- the temple's candles, braziers and webs (an authoring helper: makeBuildingFiles.mjs and the tests) to
  **tools/authoring/templeObject.js**.

srcLayout: 22 exceptions gone, one renamed (world/gen/building/buildingDesign.js → objects/modelStore.js: its bake loads the
editor's store when a building is baked), none added. **Tables to rules files** (each module reads its file; deep-equal
to the code's tables, checked as they were written): the zones (src/files/rules/hitZones.json, humanZones.json,
creatureZones.json, vehicleZones.json), the trees' kinds and growth (treeKinds.json), the office block's plan
(officeBlockPlan.json), the village houses (villageHouses.json), the house's walls, roofs, frames, eaves and gutters
(houseParams.json). **The kept generators' numbers to rules files** (their sums stay code, reading them): the climbing gym's
plan (climbGymPlan.json `layout`: its nodes, ways, the café's tables, the benches, the changing rooms, the desk, the bar,
the training area, the mats, floors, lights and sign as points, spots, sums of the hall's size and repeats; the props'
clearances stay in the code, worked out from what they wrap), the docks' plan (docksPlan.json: the quay's size, the slip,
the dock road's ways, the saw pit, the brow, the lanterns, sheers and crane, the yard's stacks, steam box, rope walk, shed,
forge, office, cart, master, captain, store and stations, sums of the quay's level and the berth), a city station's plan
(railStation.json: the footbridge's stairs, deck and lift towers, the benches, counter and machines), the rowing boat's
plain numbers (rowBoat.json: a person's and an oar's weight, the rowlocks, the oars, the rig's and the outboard's
weights), the city building's labels, curtain colours, door and stair portals and a room's fire (cityBuilding.json), an
imported object's (importedObject.json) and a placed group's (groupExpand.json: a squad's least size, a dog's skills and
health, an ape troop's count and range, a school's).

Built the same, compared with a throwaway script against the merged branch before the work (every model's defaults and
parameter list at 0.25 and 0.1 m voxels, the 2440 distinct placements in public/ at their world's voxel size and one more,
every example scene and every zone of a scene of zones built whole by the voxelizer: 5531 + 442 cases, every prim,
record, custom shape's source and world array hashed): all identical. The moved generators' outputs compared directly
too (the docks' plan at 48 levels and berths, the gym's at 49 sizes, the station's at 162 plans, the boats at 48 builds
with their hulls' tests sampled).

**Left, with the reason:**
- **The models still code**: tree, treeGrowth, treeObjects, treeFoot, crownForm, vegetation, climbRock (the user's
  decision 2026-12-19: trees, plants and the climbing rock stay procedural; their kinds' table is now treeKinds.json, the
  crowns' crowns.json; what stays are the generators' hand-shaped forms and coefficients), rope, cable and curve (swept
  along the placement's own path), carrier (the flight deck and its children), droneCamp, villageProp, cityBuilding (the
  reasons of stage 3), surveillance (its cameras, cabinets, racks, monitors and mirrors: stage 6's "layouts with parameters"
  not yet made), landingStage (the signpost and the landing stage, laid by the boat's hull code), portCoast (stage 7: its
  surface is read live by the rails' drawing, the sea and the coast bake; gone in round 460, WP-AUDITPORT3). FEAT-200's left work.
- **The terrain engine's own tables** (world/gen/terrain: SURFACES, AREA_PARAMS, DEFAULT_AREAS, the brushes' kinds and
  defaults, PATH_STRUCTURES): the Terrain editor's parameter specs and option lists, read by its panels as they are; a
  rules file of them is the editor's change to make.
- **The kept generators' shape code**: the docks' brow and slip ribs (voxel tests), the boat's hull inside, stripe,
  floorboards and thwarts (voxel tests on its lines, their proportions of its length and beam), the gym's props' clearances,
  a station's stair maths, the streets' layout choice (no numbers of its own: its defaults are its model file's).
- **The sim's imports of the model machinery**: sim/createSimulation.js, bake.js, patches.js and prebuild.worker.js build a
  world through the voxelizer, models/index.js, composite.js, buildingFile.js and cityBuilding.js; player/flight.js,
  world/transport/sea/voyages.js the voxelizer; player/climb.js the climbing rock: a world builder under sim/ (FEAT-234) is
  their fix, not a move of the models.

**The 201 files of src/models after stage 1**, by kind, and the plan for each (counts: 27 over baked files, 45
records, 29 small props, 8 places, 6 vehicles, 10 lands, 6 networks and cloth, 45 not models, 25 kept in code):

| Kind | Files | Plan (stage) |
|---|---|---|
| **Param list over a baked file** (`primModel`, 12) | castle, castleCourt, cryptChapel, dustyAltar, fairground, frigate, hallway, riverCamp, seaColossus (+causeway, waystone), shipSection, spaceship, waterWorks (spout, hoseJet, sluice, waterWheel, tipFrame; layouts, and flume, cistern, weir, canalLock, culvert with them) | **done in stage 2**: model files, their passes as hooks; the .js deleted |
| **Param list over an entry or layout** (12) | brazier, deck, droneCamp, furnishedHouse, house, mill, officeBlock, smithy, temple, villageHouse, villageProp, cityBuilding | params into the entry's `params` (the layout models' way) or a model file; their fires, lights and doors as hooks; the .js deleted (stage 3). Done (round 415): nine model files; droneCamp, villageProp and cityBuilding kept, the reasons above |
| **Mixed** (3) | carrier (carrierBelow a file; the jet and the flight deck lay 16 shapes), militaryBase (four files; blast walls and roads any length), surveillance (the guarded office a file; cameras, cabinets, racks, monitors, mirrors 10 shapes) | the files' halves **done in stage 2** (model files: carrierBelow, hqBuilding, barracks, helipad, guardPost, guardedOffice); the rest as layouts with parameters (the brazier's way: a library object for any value, stage 6). Done (round 418, 6a): the jet; (round 445, 6b) the blast wall and the road, militaryBase.js deleted |
| **Records, no voxels** (45: a placement that makes agents, zones or drawn things) | actor, agentGroup, animal, apes, camera, campPatrol, cavalry, climber, dog, dragon, enemy, fightPair, flowerBed, formation, furniturePiece, giantSpider, gravityZone, groundCover, groundProp, helicopter, imported, jetFlight, kraken, light, livingRoom, looseProps, monkeys, portrait, scannedProp, seaLife, spiderWeb, spikeStrip, squad, statue, submarine, suv, teaCup, throwPair, timeZone, treeObjects, wallRunner, waterVortex, weatherZone, windHose, windJet | model files with a generic `emit` hook (the record under its key, the placement's parameters in it); the agents' behaviour in their rig and agent files (FEAT-206); the few prims some lay (animal, dog, imported, scannedProp, statue) from their objects (stage 4). Done (round 416): 27 model files with a `records` shape (above); round 438 the other 17 (stage 4b); treeObjects stays code |
| **Small props laid in code** (29) | alarm, boulder, burner, candelabra, candle, chair, commandPost, couch, crate, deadWood, fence, floodLight, furniture, gasCylinder, grass, gunRest, hedge, impactLab, metalBar, phoenixPerch, rangeTarget, sideTable, torch, trainingDummy, wall, waterJet, window, windTurbine, woodPile | library objects; those sized by their parameters (a wall, a fence, a window, a woodpile) layouts with parameters; their fires and lights hooks (stage 5). Done (round 417): 28 model files with a `shapes` shape (above); furniture not a model: moved to world/gen/building (round 420) |
| **Places laid in code** (8) | campIsland, climbGym, greatHall, officeShell, openSea, solarPark, volcano, voyage | baked files (tools/authoring/primFiles.mjs) or layouts, their behaviour hooks; the places' scenes keep the placement (stage 5). Done (round 417): openSea, officeShell, volcano, solarPark model files of `shapes`; (round 437, 5b) greatHall, climbGym, voyage (with campSite and tavern) model files of `shapes`, the roofs cut shapes; (round 419, stage 7) campIsland a land file |
| **Vehicles laid in code** (6) | car, motorcycle, rocketTruck, navalLauncher, rowBoat, tank | layouts with parameters per kind (colour, size, load as numbers in the layout), the hull format agreed with the frigate's for the boats (stage 6). Done (round 418, 6a): car, motorcycle and the carrier's jet model files of `shapes`; the tank's and the rocket truck's bodies the car's file; (round 445, 6b) rocketTruck, navalLauncher, tank and rowBoat (with motorBoat, sailBoat, canoe: `paramsFrom`) model files, the boat's hull src/vehicles/boat/rowBoat.js |
| **Lands** (10) | island, islandFall, fantasyIsland, beach, reef, archipelago, portCoast, wreckCoast, seaRocks, dunes | each land a land file (heights and features: the cenote's record, the waterfall, the canal, the pond, the pier and boats as scene objects), baked by an authoring tool from its parameters and seed (files/landMaps.js already reads the dragon isle's heights); the voxels laid from the file at load (stage 7). Done (round 419): island, campIsland, beach, seaRocks, wreckCoast and fantasyLand (the dragon isle's windows) land files, their generators tools/authoring/lands/; reef, dunes and the archipelago kept, portCoast left ([stage 7](#stage-7-the-lands-round-419-wp-modelfiles7)) |
| **Networks and cloth** (6) | port, rail, docks, cityStreets, clothWorks, clothesline | the port's kinds, the docks' pieces and the cloth works' curtains, banners, flags, stalls, tents and tarpaulins layouts with parameters; the streets' and the rail's runs laid along the scene's route data by the kept sweep, their numbers in rules (stage 6). Done (round 418, 6a): the port's nine kinds and the docks model files of `shapes` (the docks' plan models/docksLayout.js); (round 445, 6b) the rail's five, the city's streets, the cloth works' seven and the washing line model files of `shapes` (a station's plan world/transport/rail/station.js, a city's layout's choice world/gen/city/streetsLayout.js) |
| **Not models** (45: tools, data and engine parts in the wrong folder) | cableCommands, cableData, cablePick, cableShapes, cableSources, curveMath; carrierLines, objectLines; buildingDesign, cityBuildingDesign, docksDesign, furnishedHouseDesign, officeBlockDesign, officeBlockPlan, villageHouseDesign, houseGenerator, houseParams; cityBuildingIds, citySaved; hitZones, humanZones, creatureZones, vehicleZones; lightAim, lightAnim, lightWhen, pieceLightWorld; teethSet, tongueSet, dogHead, crownForm; surfacePaint, swarmPaint, ivyPaint, dunePaint, groundTakeover; routeNet, transitRoutes, pathStructures, waterPaths; homeSetups, coatings; modelLibrary; climbHolds, climbHolds.worker | moved to their folders (src-layout.md): the cable tool and designs to editor/ or tools/authoring (they write files), the zones' tables to rig and rules files, lights to render/lights and sim/, teeth, tongue, dog's head and crowns to people/ and creatures/, the paints to editor/brushes, routes to world/transport, homeSetups and coatings to data files, the hull lines to vehicles/ (stage 8). **Done (round 420, WP-MODELFILES8)**: all 45 and furniture, templeObject, villageHousePlan, docksLayout, treeKinds and the terrain engine moved ([stage 8](#stage-8-the-not-models-to-their-folders-round-420-wp-modelfiles8)) |
| **Kept in code, with the reason** (25, +1 in stage 2) | voxelizer, primFile, fileModel, layoutModel, buildingFile, composite, index, generatedFiles, meshVoxels, meshTools, util | the engine's loaders: they read the files (no content) |
| | ~~droneCamp~~ (a file since FEAT-485, round 459), villageProp, cityBuilding (stage 3) | the camp's ring round any radius with a gap (a polar repeat in the layout format since round 459); the props' thirteen kinds built three ways under one type; the city building's furnishing by room and seed and the city's API (the reasons above); their numbers in rules files (droneCamp.json, villageProps.json; the city building's cityBuilding.json, round 420) |
| | entryModel, modelGenerators (stage 3) | the runner's entry values and the house's generator (an authoring panel that writes files): engine code, no content |
| | recordModel (stage 4) | the engine code a model file of records names (makers, lists, a shared parameter set, a rules file): engine code, no content; stage 4b added groupExpand and importedObject (the group's reading, an import's test functions), and the men's modules ai/squadMen, guardMen, drillMen |
| | shapeModel (stage 5) | the engine code a model file of shapes names (makers, lists, rules files): engine code, no content; the window's shape moved to sim/windowShape.js (the sim's, read by render/ too) |
| | docksLayout (stage 6a, from docks) | the docks' plan shared by the voxels, the drawing and the yard's people (a plan of sums of the level and the berth), and the brow's and the ribs' voxel tests (the reason above) |
| | vehicles/boat/rowBoat.js, world/transport/rail/station.js, world/gen/city/streetsLayout.js (stage 6b, from rowBoat, rail, cityStreets) | a boat's hull cut by the lines it floats by, with its float record; a station's plan of sums; a city's layout's choice (the reasons above) |
| | wheelDrawn (stage 2, from waterWorks) | a water wheel's drawn shapes from its numbers and its library entry's wheel block: drawing code the water wheel's model file (`@make`) and the mill share, not a model |
| | tree, treeKinds, treeFoot, treeGrowth, vegetation, climbRock | the user's decision (2026-12-19): trees, plants and the climbing rock stay procedural; their numbers to rules files (stage 8: the kinds' table treeKinds.json, moved to sim/treeKinds.js; the generators' forms stay code) |
| | terrain, terrainLayer, terrainCharacter, terrainHeightmap, terrainRebuild | the terrain engine: it lays a land's voxels from its heightmap and layers (data), sculpted in the editor; to world/gen/terrain (stage 8). Done (round 420) |
| | rope, cable, curve | swept along the placement's own path between its ends (any run): a file a run would be absurd; their profiles and numbers in rules (cableShapes.json exists) |

**Later stages** (one agent each, rounds 414–420 in [PLAN.md](../PLAN.md), FEAT-200): 2 the twelve `primModel` lists and
the mixed models' baked halves to model files; 3 the entry and layout models' lists; 4 the record placements (4a done in round 416: 27 of them; 4b done in round 438: the other 17,
their tables moved out first; treeObjects stays); 5 the
small props and the places laid in code (5a done in round 417: 28 props and 4 places; 5b done in round 437: greatHall, climbGym, voyage); 6 the vehicles, the port, docks and cloth works as layouts with parameters (6a done in round 418: the car, the motorcycle, the jet, the port's kinds and the docks; 6b done in round 445: the cloth works, the washing line, the blast walls and roads, the railway, the streets, the rocket truck, the naval launcher, the tank and the boats),
the networks' sweeps on route data; 7 the lands as land files (the cenote's record into the island's); 8 the not-models
to their folders and the kept generators' numbers to rules files (done in round 420: [stage 8](#stage-8-the-not-models-to-their-folders-round-420-wp-modelfiles8)).

### The showcase audit's ports: the surveillance kit and the carrier (round 457, WP-AUDITPORT1)

FEAT-483 and FEAT-487 ([the showcase audit](../../engine/files/showcase-audit.md), G12 and G8), the user's rule "Generators
kept in code: should be really good reason because most can be ported to object, rig, etc.": neither had one.

- **The surveillance kit** (models/surveillance.js, 155 lines): `cctv`, `powerCabinet`, `serverRack`, `monitorWall` and
  `mirror` are model files of `shapes` (public/library/models/<name>.json): their boxes `emit`ted from the placement's
  numbers (the pole and its foot, the housing by its hardening and kind, the desk and the screens' backing, the glass or
  the pool), their records (`cctv`, `cabinet`, `server`, `monitor`, `mirror`) the placement's parameters merged with their
  points (`@merge` of `@params`), the camera's and the mirror's aim `{ "@make": "lampDir" }` (render/lightAim.js, now a
  maker of models/shapeModel.js). CAMERA_KINDS, HARDENING_NAMES and MIRROR_KINDS are src/files/rules/surveillance.json
  (the options' lists `cameraKinds`, `hardenings`, `mirrorKinds`; the names kept with their keys). OFFICE, the guarded
  office's plan, had no reader: its numbers are in library/models/guardedOffice.json's about.
- **The carrier** (models/carrier.js, 150 lines): `carrierDeck` an `entry` model file (its file ships/ships/carrier-deck,
  `shape.ctx` `{ helipads: clamp(round($helipads), 0, 6) }`; its drawing point `deck` read by `@filePoint`: the props kept
  by the spots' count through a new entry value `@shown` (models/entryModel.js `shownBy`: a list's items whose `when` holds,
  `when` taken off, and so in their lists of objects: the deck marks' spots), the sea, spawn and fire, the hatch's and the
  boat's portals by `hatchTo` and `boatTo`); `carrier` a model file of shapes whose build is the deck's (`assign` of
  `@build carrierDeck`, its parameters the deck's by `paramsFrom`) with `children` (an `@each` over the deck's height,
  11 m unless the placement says `deckHeight`, and the places' keys `below` and `lower`). carrierChildren and
  carrierObject were read by tests only: they read `MODELS.carrier.children` now.
- **Built the same**: test/auditPort1.test.js reads both modules from git at c2a4352d (scripts/creatureFigures/lib.mjs
  oldModule) and compares the parameters, labels and builds (prims, records, props, portals, sea, spawn, fire; the
  children) for the defaults, each parameter at each option, its min, max and middle, the camera's mount × kind × housing,
  the mirror's kind × pole, every placement of surveilPost, officeMovie, carrier and heliBattle and the spots 0 to 6 with
  the portals on and off, at two voxel sizes: all identical. `scenes.mjs check` without drift.
- **Left in code**: nothing of these two. What the runner gained is engine code with no content: `@shown` and the
  `lampDir` maker.

### The showcase audit's ports: the Port city's coast (round 460, WP-AUDITPORT3)

FEAT-488 ([the showcase audit](../../engine/files/showcase-audit.md), G11), the user's rule "Generators kept in code:
should be really good reason because most can be ported to object, rig, etc.": models/portCoast.js (334 lines) had none
left. Since WP-PORTCITY2 the places' ground was baked into terrains and its `portLand` objects were `seaOnly`; what it
still did at run time was the sea, the ramp's walk boxes, the land drawn round the places and its constants.

- **The sea-only coast** is public/library/models/portLand.json, a model file of `records`: its `let` reads the coast's
  numbers (`@rule` coast: the sea's level, the land's, the highway's frame, CITY_RAMP), its `emit` sets `sea` and, when
  the place's window takes in the ramp (three conditions: the ramp's x range and the highway's z range overlap it), one
  walk body `cityRamp` whose boxes are an `@each` over the ramp's steps. The sums are written in the order the code
  added them, so the numbers are the same to the bit. Its parameters are the old ones (the editor's knobs, `seaOnly` too);
  a placement lays the sea and the ramp whatever `seaOnly` says: no scene places the voxel coast, its voxels are the
  authoring tool's.
- **The far land** is the heightmap public/library/lands/portCoast.land.json and .heights.bin (src/files/landMaps.js's
  format, the dragon isle's since WP-LANDDATA): a grid every metre over [-766, -1206]–[2496, 696] (3263 × 1903 heights,
  34 kB deflated; beyond it the coast's sea floor, -54 m, which the function gave there too), made by
  tools/authoring/landMaps.mjs portCoast from `LANDS.portCoast.drawn`. The archipelago reads it as it reads the dragon
  isle's (its by-function fallback gone); the railway's fences (render/rail.js lineFences) sample it at their posts,
  which stand on its whole metres: there it is the function's height to its centimetre step. The heightmap and not a
  land file of src/files/landFiles.js: those hold a model's voxel windows (cells, columns, prims) per parameter set; the
  far land is a height field drawn round the places, which is what landMaps.js holds and the archipelago reads.
- **The constants** are read from coast.json by src/files/coastFile.js (the only module that imports the file: the
  srcLayout exception for models/portCoast.js importing public/ is gone): coastBake (HW, HARBOUR, HIGHWAY, ROAD_Z,
  GATE_X, CROSS, SLIP, SEA_Y), models/shapeModel.js (RAIL_PLACES, RAILWAY, SEA_Y, LAND), render/rail.js (RAIL_PLACES,
  SEA_Y), the model file (through models/recordModel.js RULE_FILES `coast`). `placeTracks` (a place's tracks in its
  frame) moved to world/transport/rail/line.js beside `railLine`.
- **The surface function and the voxel coast** (portSurface, drawnHeight, coastLand: the old portLand's build) are
  tools/authoring/lands/portCoast.js, the dragon isle's way: what makes the heightmap (landMaps.mjs) and bakes a place's
  terrain again (makePortFiles.mjs terrain, which puts coastLand in for MODELS.portLand while it builds the place:
  `withCoastLand`; so does test/coastBake.test.js to compare the baked world with the coast's voxels).
- **Built the same**: test/auditPort3.test.js reads models/portCoast.js and coastBake.js from git at 2e9045b34
  (scripts/creatureFigures/lib.mjs oldModule) and compares the parameters and label, the records for the five placements,
  each parameter at its ends and middle and 576 windows round the ramp at three voxel sizes (with `seaOnly` on and off);
  the authoring tool's coastLand and portSurface with the old ones; the heightmap with the function on every third grid
  point (within 0.005 m, the file's centimetre step), its floor beyond; the archipelago's ground round the Port city
  (within 0.0051 m); the 400 fence posts (identical); every constant and the readers' outputs (the coast roads, each
  place's tracks, the rail models' rules). `scenes.mjs check` without drift.
- **Left in code**: nothing of the coast in src/. The authoring module stays code: it is the source the terrains and the
  heightmap were made from (a function of the coast's file), run only to make them again.

### The kept generators as thin model files, their numbers in rules files (round 461, WP-AUDITPORT4)

FEAT-490, the showcase audit's G1, G3, G4 and G10 ([the showcase audit](../../engine/files/showcase-audit.md)). The trees
and the climbing rock stay procedural by the user's decision (2026-12-19), the vegetation's scatter and the terrain's
builder are engine steps; what need not be code moved out of it:

- **Thin model files** (public/library/models/, shape `records`): `tree.json` (its label and eleven parameters, the kinds
  by `optionsFrom: treeKinds`), `climbRock.json` (fifteen, the kinds and grades by `rockKinds`, `rockGrades`) and
  `vegetation.json` (the patch: its shape, width, depth and the vegetation fields as the parameter set `vegetation`,
  its trees a temperate mix by the set's `values`). A generator's build is a named maker their hook calls with the
  placement's parameters and the build's context (`{ "@make": "treeBuild", "args": [{ "@params": true }, { "@buildCtx":
  true }] }`: models/tree.js `treeBuild`, models/climbRock.js `climbRockBuild`, registered in models/recordModel.js);
  fileModel's new value `@buildCtx` gives { h, rng, rig } and a `{ paramSet, values }` entry sets that set's defaults.
  The palette's tree kinds (treeObjects.js) take their knobs from the tree's file; tree.js and climbRock.js have no model
  object of their own.
- **Rules files, read once at the generator's load** (a JSON import: no read per build): `src/files/rules/trees.json`
  (tree.js's 461 numbers, by form and step: `form` the start every tree shares, `pine`, `willow`, `oak` the old oak,
  `oakClumped`, `clumped`, `branching` with its `limb`, `excurrent`, `decurrent`, `buttress` and `lianas`, `palm`,
  `bamboo`, `ancientOak`), `climbRock.json` (its seven tables: kinds, grades, a gym's hold colours, grades and route
  mixes, the sit start, the holds' grip; the build's colours; 331 numbers by step: `reliefOff`, `rockSpec`,
  `gymRoutes`, `naturalRock` with `roof`, `bulge`, `arete`, `corner`, `featureShape` by the feature's type,
  `rockSDF`, `march`, `extractHolds` …), `vegetation.json` (the mixes, the undergrowth's mixes, the forests, the crop
  fields, the flowers' colours, the fields a terrain area and a patch share, the shrub kinds, the scatter's numbers
  named: its grid, streams, dead wood, fairy rings, flowers) and `terrain.json` (the surfaces, the coral's colours, the
  Place area, an area's fields with markers where the characters' and the vegetation's go, a new terrain's areas, the
  model's label and parameters, the builder's numbers). In trees.json and climbRock.json each key is named by what it is
  bound to in the code (the variable, the call, the field), a list where a name holds several numbers in the code's
  order: moved mechanically so that every value stays the same.
- **Left in code, the reasons**: the growth and the face (the user's decision), the math helpers' constants (a smooth
  step's, the noise's hash, a centred draw's 0.5, the degrees' 180), the hash keys' strides, the terrain's builder and
  its `create` and `ground` (it interprets the scene's data), the scatter's per-100 m² units and rounding.
- **The same, to the bit** (test/auditPort4.test.js, the old modules read from git at 2e9045b34): every tree kind at its
  defaults and three ages, two seeds, varied or not, four voxel sizes (800 trees) and the palette's 25 kinds; 112
  climbing rocks over kinds, grades, reliefs, surfaces, seeds and sizes (their spec, bounds, custom prim and field on a
  grid) and the holds of four; every mix, undergrowth mix, forest, crop field and flower colour scattered over two
  outlines with and without caps; the terrain's tables, area fields, defaults and parameters and a terrain with an area
  of every surface (field and build at two voxel sizes). The cost: 160 trees at 0.1 m six times, 91 ms through the
  model file against 122 ms before (the same within the noise); a natural face's holds 4471 against 4369 ms for four.

### The showcase audit's ports: the small code models and the village props (round 465, WP-AUDITPORT5)

FEAT-484 and FEAT-486 ([the showcase audit](../../engine/files/showcase-audit.md), G2, G5, G6, G13, G14), the user's rule
"Generators kept in code: should be really good reason because most can be ported to object, rig, etc.": none had one.

- **The signpost and the landing stage** (models/landingStage.js, 72 lines): public/library/models/signpost.json and
  landingStage.json, model files of `shapes`. The signpost's post and board are two boxes, its road portal an item when
  `to` is set (its reach `=max(0.9, $h*3)`, its arrival's yaw `=$arriveYaw*pi/180`). The stage's deck a box, its piles a
  repeat (`floor($length/2)+1` pairs at `min($length-0.2, $k*2+0.3)`), its moored boat a `let` of the maker
  `placeRowBoat` (vehicles/boat/rowBoat.js, now registered in models/shapeModel.js), whose prims are spread into the
  stage's and whose portal and float are the stage's; its drawn prop and spawn emits. Not `@build: rowBoat` as the audit
  proposed: the boat has to be moved to the stage's end with its cut hull's test and tied to the stage's float, which is
  what placeRowBoat does (the island's pier and the voyages use it too).
- **The tree growth marker** (models/treeGrowth.js): public/library/models/treeGrowth.json, `records`, its one emit
  `treeGrowth: { "@params": true }`.
- **The rope** (models/rope.js, 76 lines): public/library/models/rope.json, `shapes`: the gantry, the zipline's poles and
  platform, the span's posts, the rappel tower and its eye emitted by `kind` and `structure`, the rope (or the span's line)
  a value emit; the code's defaults for a line and slack left out kept by `@or`.
- **The file buildings** (models/index.js `fileBuilding` for the veranda, greenhouse, tiled shed and garage):
  public/library/models/veranda.json, greenhouse.json, tiledShed.json, garage.json, `entry` model files; their fire and
  lights emitted when their file has them (`@ignite`, and a new entry value `@lights`). fileBuilding deleted.
- **The village props** (models/villageProp.js, 125 lines): public/library/models/villageProp.json, one `entry` model file
  for the thirteen kinds, so no scene changes type. Its file is `props/village/${kind}` (a new `shape.idOf`: a value
  naming the file; `idParam` names a parameter whose value is the file's id, which the kind is not). Its kinds' parameter
  tables (VILLAGE_PROP_PARAMS) are the file's `kinds`, read by two new values of the hooks' language: `{ "@model": path }`
  (a path into its own model file) and `{ "@clamped": specs, given }` (the code's propCtx made generic: each given or its
  default, an option not offered its default, a number clamped and rounded by a step of 1 or more, colours left out); one
  `clamp` range a parameter cannot give each kind its own (barrels up to 4, crates 5, sacks 6, skeps 3). The fence's bays
  are a `derive` of src/files/rules/villageProps.json's numbers (registered for `@rule`). A new `shape.bare` (a condition:
  no file laid, its hooks alone build) takes the cobbles (drawn along their way), a kind with no file (the landing stage's
  drawing, by kind 'landing') and the hitched cart (`@build` of groundProp, as the audit said). An entry's derive, ctx and
  hooks read `@params` as the parameters given before their defaults, so a kind's own default count applies as in the code;
  `$fileCtx` is the context its file was laid by; the tint is the maker `hexRgb` (models/util.js). PROP_KINDS,
  VILLAGE_PROP_FILES, VILLAGE_PROP_PARAMS and propCtx were read by tests only: village, villagePropFiles and insects read the
  model file now.
- **Built the same**: test/auditPort5.test.js reads the old modules from git at 54ffdfa0d (scripts/creatureFigures/lib.mjs
  oldModule; fileBuilding from its source with today's helpers) and compares the parameters, labels and builds (prims, the
  boat's hull test on a grid, portals, floats, props, spawn, ropes, lines, records, ignite, lights, ground props) for the
  defaults, each parameter at each option, its min, max and middle, the rope's kinds × structure × heights × lengths, every
  village kind with its own ranges (counts 0 to 7, a fraction and a word, lengths off the fence's bays, the logs past their
  ends), the parameters given alone, the hitched cart's rounds, the cobbles' ways, and every placement of every scene file
  (the signposts of the Fantasy world, the intro and the Port city; the props of the Fantasy world, the intro, beeMeadow,
  aviary and petYard; oldWood's growth; the buildings of winterMorning, hailstorm and the carrier world), at two or three
  voxel sizes: all identical. `scenes.mjs check` without drift.
- **Left in code**: nothing of these. What the runner gained is engine code with no content: `@model`, `@clamped`, `@lights`,
  `idOf`, `bare`, and the makers `placeRowBoat` and `hexRgb`.

### The showcase audit's ports: the city's room pieces (round 470, WP-CITYFILES1)

FEAT-489 stage 1 (the showcase audit's G9). A city building's fabric (facades, slabs, insides, stairs, windows) was a
building file already (world/gen/city/cityBuildingDesign.js writes one a parameter set, tools/authoring/makeCity.mjs the
scenes'), and its plain numbers a rules file (src/files/rules/cityBuilding.json, WP-MODELFILES8). What was still code
is what is in it: world/gen/city/furnish.js made each piece (31 of them: the sofa, the bookshelf, the beds, the desk,
counters, the bath, the shop's shelves, the ward's curtains …) as primitives in functions of their arguments, chose
them by the room's kind and seed, and packed them along the walls.

- **Moved**: the pieces. public/library/tables/room-pieces.json holds each: its arguments in order and their
  defaults, its footprint, its tag, its primitives (`box` six numbers and its fields, a cylinder or a sphere as it is,
  `when` a condition), its seats and its rigid bodies, every number a number, `"$name"` or `"=…"` (rig/rigLayout.js
  layoutExpr; a number the code worked out, a leg's `x - 0.03`, written as the same sum so it is the same to the bit).
  src/files/roomPieces.js `roomPiece(name, args)` makes one (files/furniturePieces.js valueOf and holds: the house's
  furniture file's forms); it is read at start with the simulation's tables (files/simFiles.js `roomPieces`).
  furnish.js's `PIECES` are the file's and the chair model's two (the chair and the armchair: library/models/chair.json
  turned to face out, kept as the transform of a model file they are).
- **The same**: test/cityFiles1.test.js loads furnish.js at 903960510 from git (scripts/creatureFigures/lib.mjs
  oldModule) and compares: the file's names with the code's; every piece with its defaults and other arguments, at
  four placements, two floors, as voxels and as bodies; every stored room of every city building in the scenes' files
  (portCity, parkCity, the region: 342 furnished buildings) as voxels and as bodies; every kind of building furnished
  from its plan (three sizes, three seeds), which runs the recipes and the packer over the pieces' footprints.
- **Left** (FEAT-489): (2) the rooms' recipes as room layout files of these pieces (what a room of a kind gets, the
  walls it prefers, the colours it picks from: SOFAS and RUGS), furnish.js the packer that reads them; (3) the model a
  file of an `entry` shape over the building's file, its band of floors a `ctx`, its portals and stairs `emit`s from
  its plan's points, its furniture a hook, models/cityBuilding.js deleted; (4) the city's API (cityPlanOf, floorBand,
  loadCityFiles, cityBuildingsOf, cityFilesReady) to world/gen/city.

### The showcase audit's ports: the city rooms' recipes (round 473, WP-CITYFILES2)

FEAT-489 stage 2 (the showcase audit's G9). After stage 1 the pieces were a file, but which pieces a room gets was a
`switch` on its kind in world/gen/city/furnish.js, with the colour lists SOFAS and RUGS beside it and the shops' goods
inline.

- **Moved**: the recipes. public/library/tables/room-layouts.json holds, by kind (17: living, bedroom, study, kitchen,
  bathroom, office, classroom, meeting, shop, ward, dorm, cell, lobby, hall, utility, storage, garage), the steps a
  room of it runs in order: `wall`, `put`, `table`, `taken`, `ignite`, `each` (a list, a range added as the code
  added, the plan's desks' grid or beds' row), `let`, with `when`, `as` and `else`; its `lists` (`sofas`, `rugs`,
  `goods`) picked from by the room's seed with `{ pick }` in the order the code took them (a pick behind an `else` taken
  only when that step runs, as the code's `??`); `inset` the room's inside from its plan. The house's furnished rooms
  (furnishedHouse's design, files/furniturePieces.js) place their pieces where they stand, with no packing: no format to
  reuse, so the steps are the packer's own, its values the house's furniture file's (files/furniturePieces.js valueOf:
  `"$name"`, `"=…"`) and its sums the code's so they are the same to the bit. src/files/roomLayouts.js reads it
  (`roomLayout`, `roomList`, `roomInset`; at start, files/simFiles.js `roomLayouts`); furnish.js `furnishRoom` runs
  a kind's steps on its `Room` (the packer: walls in order, from the middle out, doors' ways kept clear), unchanged.
- **The same**: test/cityFiles2.test.js loads furnish.js at 52acb9be3 from git and compares: the file's kinds with the
  code's `case`s and its lists with SOFAS and RUGS; every room of the 8 kinds of building (five sizes, one storey to six,
  mixed and not; four seeds) furnished room by room, as voxels and as bodies (prims, seats, items, bodies, the fire's
  start, the placements), and `furnishData`; every scene's furnished city building furnished anew from its plan and
  band of floors the same, and its stored rooms placed the same (`furnishFrom`, as voxels and as bodies).
- **Left** (FEAT-489): (3) the model a file of an `entry` shape over the building's file (its band of floors a `ctx`,
  its portals and stairs `emit`s from its plan's points, its furniture a hook running the packer on the room layouts or
  placing its stored `furniture`, the file made in memory for a set the library lacks a hook too), models/cityBuilding.js
  deleted; (4) the city's API (cityPlanOf, floorBand, furnitureOf, loadCityFiles, cityBuildingsOf, cityFilesOf,
  cityFilesReady, cityFiles.onMade) to world/gen/city, its importers repointed.

### The showcase audit's ports: the city building a model file (round 477, WP-CITYFILES3)

FEAT-489 stage 3 (the showcase audit's G9). After stages 1 and 2 the rooms' pieces and recipes were files, but the
model was still code: models/cityBuilding.js picked its building file, worked out its band of floors and its colours,
laid the file, made its doors' and stairs' portals and its spawn from its plan, and furnished its rooms.

- **Moved**: the model. public/library/models/cityBuilding.json is an `entry` model file over the building's file
  (models/entryModel.js): its parameters the code's (18, the same labels and ranges); `derive` its detail (the old
  `box` read as `shell`), its file (`@make: cityFileOf`: the one its scene names while still of its set, else its
  parameters'), its plan and origin, its band of floors (`cityFloorBand`), its walls' colour by its seed
  (`cityWallColor`) and its curtains' (`@pick` from src/files/rules/cityBuilding.json); `bare` when its file is not
  read (`cityFileMissing`: node an error, the page makes it in memory and rebuilds the scene); `idOf` its file;
  **its band of floors its file's `ctx`** (inside, coarse, fine, roofed, yTop, its colours, and `f<k>`, `y<k>`,
  `t<k>` for each storey of the band, made by `@each` and `@pairs`); **its portals and spawn `emit`s**: the
  entrance's door into its interior (a shell's `doorTo`) or out to the street (`exitTo`), the stair core's portals up
  and down to the bands above and below (`upTo`, `downTo`, their points worked out from the core's rect and entry
  side), the spawn inside the door or at the stairs; a shell's drawing (`cityDrawing`) at 0.4 m and coarser; the
  numbers cityBuilding.json's and cityRules.json's plan (`@rule`: recordModel.js RULE_FILES `cityBuilding`,
  `cityRules`). Its furniture a hook: `cityFurnish` runs the packer (world/gen/city/furnish.js) on the room layouts,
  or places its stored `furniture` (of its file, seed and band), → prims (appended), seats, bodies, items, its fire.
  The makers are models/cityFiles.js's (entryModel.js ENTRY_MAKERS, read when called: cityFiles.js imports furnish.js,
  which imports fileModel.js), with the city's API (floorBand, furnitureOf, cityFileIdOf, cityFileOf, cityPlanOf,
  cityBuildingsOf, cityFilesOf, cityFilesReady, loadCityFiles, cityFiles.onMade, MODEL_DEFAULTS from the model file,
  fileCtx); its importers (main.js, sim/createSimulation.js, the prebuild worker, cityMake, citySaved, makeCity.mjs,
  makeRegion.mjs, the tests) repointed. The Park city's building files are still made in memory as the scene opens
  (loadCityFiles), not written. models/cityBuilding.js deleted.
- **The same**: test/cityFiles3.test.js loads models/cityBuilding.js at 26c3ec9b1 from git and compares: its parameters,
  label and defaults, the API (floorBand, furnitureOf, a scene's buildings and files); every city building of portCity,
  parkCity and the region (their files read or made in memory) built at its detail's voxel sizes, the whole build
  (prims, portals, spawn, seats, bodies, the fire's start, the plan and items, a shell's drawing and its ctx) and its
  file as the editor names it; fresh buildings of the 8 kinds (four sizes; shells with a door in, the old `box` with a
  colour, full bands with stairs up and down and a door out, bodies off, other seeds; their stored furniture of their
  band and of another's) at two or three voxel sizes; a set with no file the same error; and four voxelized both ways
  (the world's voxels, portals, spawn, seats and bodies).
- **Left** (FEAT-489, done by WP-CITYFILES4, round 479, below): (4) the city's API (models/cityFiles.js: floorBand, furnitureOf, cityFileIdOf, cityFileOf,
  cityPlanOf, cityBuildingsOf, cityFilesOf, cityFilesReady, loadCityFiles, cityFiles.onMade, MODEL_DEFAULTS, fileCtx) to
  world/gen/city, its importers (main.js, sim/createSimulation.js and the prebuild worker, which drops their two
  srcLayout exceptions, cityMake, citySaved, makeCity.mjs, makeRegion.mjs, the editor's thumbnails, the tests)
  repointed; models/cityFiles.js keeping only the makers the model file names.

### The showcase audit's ports: the city's API beside its generator (round 479, WP-CITYFILES4)

FEAT-489 stage 4, its last (the showcase audit's G9). After stage 3 the model was a file, but models/cityFiles.js
held the city's API as well as the model file's makers, so the simulation (sim/createSimulation.js, the prebuild
worker) imported models/: two srcLayout exceptions.

- **Moved**: the city's API to src/world/gen/city/cityFiles.js: floorBand, furnitureOf, cityFileIdOf, cityFileOf,
  cityFileRead, cityPlanOf, cityBuildingsOf, MODEL_DEFAULTS, cityFilesOf, cityFilesReady, loadCityFiles, cityFiles.onMade,
  fileCtx (and cityBuildingFileFor, the generator loaded only when a file is made). Its importers repointed: main.js,
  sim/createSimulation.js and sim/prebuild.worker.js (their two srcLayout exceptions dropped: sim/ imports it from
  world/gen/city), cityMake.js and citySaved.js, tools/authoring/makeCity.mjs and makeRegion.mjs, the tests.
  models/cityFiles.js keeps the makers the model file names: cityFileMissing, cityWallColor, cityFurnish, and
  CITY_MAKERS, which names the API's cityFileOf, cityFileIdOf, cityFileRead and floorBand (cityFloorBand) too.
- **The cycle kept broken**: world/gen/city/cityFiles.js imports models/buildingFile.js, whose graph reaches
  models/entryModel.js and through it models/cityFiles.js before the API's bindings are made. entryModel.js already
  reads CITY_MAKERS when a maker is called (WP-CITYFILES3); CITY_MAKERS in turn calls the API's functions through
  small wrappers, so nothing reads an imported binding while the modules load.
- **The same**: the code moved as it was. test/cityFiles1.test.js to cityFiles3.test.js pass (cityFiles3 compares the
  API and the makers, read from both modules, with models/cityBuilding.js at 26c3ec9b1); test/srcLayout.test.js passes
  with the two exceptions gone.
- **Left**: none. FEAT-489 is done; the user checks of WP-CITYFILES1 to WP-CITYFILES3 stay in scripts/planChecks.data.mjs.

### The showcase audit's ports: the trees' close-up kit (round 481, WP-PLACEPARTS7)

FEAT-491's stage for render/treeDetail.js (the showcase audit's C1; G1 the trees stay procedural, the user's decision of
2026-12-19). The close rung of a tree's ladder instances what grows on it in pools shared by every tree in reach.

- **Moved**: the pools' fixed shapes, built in code by bracketGeometry (shelf, hoof, conk), a CylinderGeometry (the
  climber's stem piece), leafGeometry, padGeometry, lichenGeometry, mistletoeGeometry (a seeded ball, the same for every
  tree), resinGeometry and nestGeometry, are one kit, `nature/parts/trees/kit`: a piece a shape about its own origin at
  its unit size, its vertex colours as painted, its normals as drawn. Made by tools/authoring/makeTreeParts.mjs from
  render/treeDetail.js at 7dcb61483 (read from git; each pool's geometry as the old build() made it), `--check`.
  render/treeDetail.js reads it through render/fileShapes.js (`drawsShapesFrom` at its load; a pool's shape is
  render/placeParts.js `drawnPiece`: the uv turned back for the stem, dropped elsewhere, the colours dropped where the
  old shape had none).
- **Kept in code, the reason**: everything that follows each tree's own growth or the sim. Where each growth is and
  how big (sim/treeDetail.js treeGrowth: from the tree's seed, its trunk line and limbs, the ground's slope), how many
  the season gives (climberSeason, litterSeason, the honey fungus by the season) and the tier (`ivy`, `litter`), the
  fade-in at the edge of reach, the cushions by the moss's cover and dryness over the days (sim/mossLife.js), the
  charring segment by segment (growthLife) and a felled tree's fall (its growths swung about the cut each frame while it
  topples). A tree's growth is procedural by the user's decision (G1); these are its placement, not shapes. The roots are
  the tree's own bark geometry and batched material (render/trees.js barkGeometry, barkMaterial); the honey fungus was a
  file already (nature/plants/mushrooms).
- **The same**: test/placeParts7.test.js: the file is what the maker writes now; each shape as drawn is the old one corner
  by corner (within 0.1 mm on a unit shape, 1.5°, the colours within 1e-4); a wood of five kinds (oak, birch, pine,
  beech, apple) and two pieces of dead wood at two sets of seeds, in each season, drawn by the old renderer and the new
  is the same object by object in order (each pool's material, shadows, count, every instance's matrix and tint, the
  roots' attributes).
- **Left**: the lead's shots (the look unchanged) and the kit's picture.

### The showcase audit's ports: the frigate's rig (round 486, WP-PLACEPARTS8)

FEAT-491's stage 6b (the showcase audit's C1), after the hull (round 480) and WP-FRIGATEFIX (round 482: her files asked
for as render/frigate.js loads in a page, so she is built whole; a part built after the scene said it was ready broke
the frame loop).

- **Moved**: render/frigate.js buildSpars' still spars (her three masts tapered and hooped, their caps and trucks, the
  tops with rim, rail, trestle and cross trees, the crosstrees, the bowsprit, jib boom, cap, gammoning, spritsail yard
  and martingale: 162 parts, tagged by mast) and the stumps (setMastLost) are `ships/parts/frigate/rig`: a piece a
  material, its parts' triangles in order; the parts list its entry's drawing (each part's material, mast, triangles, and
  whether its tint takes her seed's jitter, ±0.05: the jitter drawn from the seed's stream at draw time in the same order,
  so every seed is drawn as before, not only those made). The yards' unit spar, the block and the deadeye (buildSpars,
  buildLines), the launch's oar (frigateSail.js boatOars) and the shot hole and stove-in planking (frigateDamage.js
  shotHoleGeo, stoveGeo, with their painted colours) are `ships/parts/frigate/rig-kit`. Made by
  tools/authoring/makeFrigateRig.mjs from those files at 1ece6fdf4 (read from git), `--check`. The block was a lump of
  `Math.random`'s, each frigate's its own: now one, drawn on `seedRandom(1)` (known limitations).
- **Kept in code, the reason**: what follows the sim. The sails are cloth: a grid a sail bellied by the wind, set and
  furled on its yard, braced round, torn and shot away (render/frigate.js setSail, setSailSet; frigateSail.js;
  frigateDamage.js tatters, flapShreds, tearMaterial), drawn as its net close by; their rest shape is her layout's
  corners, not a shape to keep. The lines are a unit tube laid along each line's polyline as it sags, hauls and parts;
  the flags are waved each frame; the yards', gaff's and boom's places follow the braces and a mast lost; the crew is
  posed by their work (render/frigateCrew.js; what they hold was kit/tools/ship-tools already, a staff a rod sized to it
  each frame); the holes' and grapnels' places, fire and smoke, her voxels. THREE's own primitives sized by a number (the
  lines' and cables' unit tube, a cannon ball, an abandoning boat's bowl, the saw's blade, a plank) stay as they are: a
  file would hold the same few numbers as thousands of points.
- **The same**: test/placeParts8.test.js: the files are what the maker writes now; for seeds 1, 2, 3 and 5 her drawing
  from the files is the old one object by object (every child of her rig in order: kind, material, shadows, vertices
  within 1 mm, normals 2.5°, tints exactly, every instance's matrix and tint; the kit's shapes within 0.1 mm) and part
  by part (each still part's material, mast, triangles and tint in the old order), and with her main mast lost and
  stepped again; the oar and the holes the old shapes. test/frigateFix.test.js: her rig built bare when her files come
  late (as in a page) and fitted with the rest, drawn as one built whole.
- **Left**: the lead's shots (the look unchanged) and the two files' pictures.

## What sets the shape of the work

1. **Every scene has a file, but the code is still the source.** `scripts/scenes.mjs export` writes public/examples/scenes/ from src/scenarios.js, and `check` compares the files against the code. main.js boots `?scenario=` from `SCENARIOS`. Moving a scene needs no new feature, only the flip to files-as-source (async boot).
2. **Films are half data.** Beats, cues and shots are in the scene files; the named hooks (`INTRO_HOOKS`, `OFFICE_HOOKS`, about 780 lines) are code.
3. **Rig files have no tuning.** The kinds' constant tables (`TORPEDO`, `SUB_SIM`, `TANK`, `BIKES`, `SPIDER`, …) are code. `RIG_EDIT_KEYS` has no tuning key, and the rig files are static imports (a new kind means a code edit).
4. **Rig events are thin.** Triggers start/press/enterArea/signal; the only action is play an animation.
5. **Engine code imports scene constants:** `LANDS` (fantasyIsland) in frigateWorld and voyages, portCoast in rail/line and render/rail, rail/plan in city/layout, docks in shipyard, `LAKESIDE_WINTER` in main.js.

## Where the examples given disagree with the code

- **heliBattle.js and portCity.js** place objects in a scene; they hold no kind behaviour. They are SCENE, not RIG.
- **The frigate** splits three ways: layout and tuning to its rig, hull and drawing to a library object (FEAT-200 ships), the sim stays engine.
- **"The train ride"** is vehicles/train/trainData.js and vehicles/train/dynamics.js (`EMU`): the train's rig. player/trainRide.js is generic riding and stays.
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
- **T, V** (FEAT-200 props): trees grown from a file skeleton; voxel buildings voxelized from the file's mesh. How a model reaches the voxels today, and what is still drawn straight from the grid: [fire-and-air.md](../../engine/fire-and-air.md#how-a-model-reaches-the-simulation). Decided 2026-12-17 (the user): a building is parts (roof covering, rafters, frame and beams, infill and plaster, floors and joists, windows, doors, chimney, stairs), each its own sim material, voxelized per part; repeated pieces stored once and placed by a layout table (FEAT-206 R3). **The parametric house (models/house.js) becomes a generator in the editor**: its parameters write a house file (its parts and layout table) once, the scenes reference those files, and nothing builds a house at runtime (option c; not fixed variants, not the generator at runtime). The fixed-size buildings (mill, smithy, temple, church, deck, village house, furnished house, office block, city buildings) are files made by scripts/makeBuildingFiles.mjs; their named points (ignite, seats, portals, spawn, heaters, lookouts, the mill wheel) go in R3 layout, not a separate field. Done (PLAN3 HI, 1): the house generator (models/houseGenerator.js) and the scenes' houses as files (buildings/houses/*), the pieces stored once (buildings/parts/pane, frame-wood, frame-upvc, frame-aluminium, curtain, door-leaf, timber); next the mill, smithy and temple.

## Inventory (size S < 1 day, M 1–3, L > 3)

**SCENE**: smithyPlace S, surveilScene S, heliBattle S, scenes/heliTreeFall S, scenes/rescueTeam S, campIsland S, introScene/officeScene/spellHallScene S each (after B), story/examples S, ship/crewGroups S, voyage/dress S, ship/yardTalk S (dialogue file), portCity M (E, F), fantasyWorld M (E), rail/plan+line+timetable M (F), editor/camp/stage.js L (G), scenarios.js L (the `SCENARIOS` table; its helpers move to editor/, `WEATHERS` to a data file).

**RIG** (tables to `tuning`, the code stays as a generic driver):
- Sea: sub/torpedo M (R1, R2, R5), sub/subLayout L (R3), sub/subSim M, ship/frigateLayout L (R3, the biggest blocker), frigate render files L, shipMachine + shipStations S, crewClips S, sails/guns/battle/tactics/shipFire M each, crew.js L (drills as orders, R4), shipyard L (R4), nations S, sim/kraken M.
- Land: suvDynamics M, suvParts M, tankDynamics M, tankTurret S, tankGun M (owns R5), bikeDynamics M, launchers M, catapult M, laserCutter/signalFlares/gunRest S each, rail/trainData + dynamics M, walk/subHelm M (after R3), ai/helicopter, heliArms, tankCrew, flight, dragon, phoenix tables M each.
- Creatures: giantSpider L, monkeys, apes, dogs, cetaceans, herds M each; volcano S (R4).
- Places: tea S (the R1 proof), impactLab S, castleCourt M (drawbridge onto doors.rig), fairground M, feast M, cenote M, smithy L (thermal physics to engine first), climbGym L, harbour/terminal M.
- models/humanZones, creatureZones, vehicleZones S: delete once every rig has `hitZones`.

**ENGINE** (stays; some moves): the sub and ship sims, voyage, walk (seat and cockpit constants to the rigs' `seat`), rail runtime, city (except world/gen/city/furnish.js, which is OBJECT), cinema, the film directors (to cinema/), ui/frigateOrders.js (to a generic machine-orders panel), main.js (once B is done).

**OBJECT** (FEAT-200; GZ's and the domain agents' Left lists): props and furniture, voxel buildings (V), trees (T), world/gen/city/furnish.js, and the render files with kind geometry per domain. In progress: see the state above and [leftover-plan.md](leftover-plan.md).

## Work packages

Two engine packages first, in parallel (different files):
- **WP-S0 `scenesSource` (A, B, G), L.** Done in HE (scenes read their files, one director and stage in cinema/).
- **WP-R0 `rigTuning` (R1–R5), L.** Done in HH: R1 `tuning` (and its groups, '<group>.<key>'), R2 the index, R3 `layout`, R4 partly (rigRoutines), R5 munitions (the torpedo the first domain's). Left: R4's missing behaviour actions (move, seat, light or heat).

Then, by domain:
1. **WP-1 `scenesOut`** (done in HE, d; left: stories and groups): rescueTeam, heliTreeFall, heliBattle, surveilScene, smithyPlace, stories and groups, campIsland, fantasyWorld (E), portCity (after WP-7), the `SCENARIOS` table, the three film scenes. Done in PLAN3 HE (d): the builders and the table's scenes deleted (the table reads the files; the land's height functions and the railway's constants, which the engine imports, stay in models/ and rail/ for E and F); left: stories and groups (the library's examples still made from code).
2. **WP-2 ships** (in filesShips after GW): frigateLayout to the rig, then stations, clips, tables, nations, the sub, the torpedo (after R5), the shipyard, the kraken's tuning. Done (HH, 2026-12-23): the frigate's eleven tables, the sub's four, the torpedo as a munition, the kraken's tuning; left: nations, stations and clips, drills, the shipyard's routine.
3. **WP-3 land vehicles and weapons** (in filesVehicles): SUV, tank (owns R5), bikes, launchers, heli and tank-crew AI tables, catapult, small tools, the train. Done (HH): the train's EMU; 2026-12-23 the tank's (drive, crush, armour, crew, targets, watch, range), the helicopter's (flight, combat, targets), the bikes' (motorcycle, bicycle, ride), the rocket truck's pod, the naval launcher's and the catapult's tables in their rig files' tuning. Left: the rounds, rockets and missiles as munitions (R5), the SUV, small tools.
4. **WP-4 creatures** (in filesCreatures): species tuning tables, dragon and phoenix AI tables, the volcano trigger. Done (GY, HM, HH 2026-12-23).
5. **WP-5 `placeRigs`** (after WP-R0's events): tea, impactLab, castleCourt, fairground, feast, cenote, smithy, climbGym, terminal, editor/camp/stage.js. Done (HH): tea, the drawbridge's numbers (doors.rig.json), the feast's (feast.rig.json), the terminal's crane; 2026-12-23 the smithy's (smithy.rig.json), the cenote's (cenote.rig.json), the climbing gym's (climb-gym.rig.json); impactLab and editor/camp/stage.js have no table (placed parameters; a page). Left: the fairground's inline numbers and the routines.
6. **WP-6 props geometry** (in filesProps; in progress: HN's kit, code-made objects, village props and carrier deck, and the crane's numbers in its rig's tuning; left: [leftover-plan.md](leftover-plan.md)): GZ's Left list.
7. **WP-7 `railScene`** (before WP-1's portCity): the railway as scene objects.
