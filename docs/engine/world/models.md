# Models: parameterised objects, objects of objects, adding a model

A **model** (src/models/*.js, registered in src/models/index.js) builds an object of the voxel world from its
parameters: simple shapes of real materials that the voxelizer (models/voxelizer.js) lays into the grid at any
position, rotation and voxel size. The ground is a model too ([terrain](terrain-and-vegetation.md#terrain)). Where a
model's look comes from a library file (📦 public/library/objects/), the file is drawn over the voxels
([code-to-files](../../plans/PLAN.md#area-files)).

**What src/models holds** (FEAT-200 stage 8, WP-MODELFILES8, 2026-12-31): the models still made in code (the trees,
plants and climbing rock, cable and curve, the drone camp, the Port city's coast; the city building a model file since
WP-CITYFILES3, its makers and the city's API models/cityFiles.js; the carrier and the
surveillance kit model files since WP-AUDITPORT1, the signpost, landing stage, tree growth, rope and village props since
WP-AUDITPORT5, below) and the model machinery (the voxelizer, composite, the index,

plants and climbing rock, rope, cable and curve, the carrier, the drone camp, the village props, the city building, the
surveillance kit, the landing stage; the Port city's coast a model file and a heightmap since WP-AUDITPORT3) and the model machinery (the voxelizer, composite, the index,
the runner of model files and its makers: fileModel, entryModel, recordModel, shapeModel, landModel, layoutModel,
primFile, buildingFile, groupExpand, importedObject …). What was not a model lives with its subsystem: the terrain engine
and its brushes in world/gen/terrain/, the building designs in world/gen/building/, the routes in world/transport/routes/,
the hit zones and tree kinds in sim/ (their tables src/files/rules/), the light helpers and the dog's head in render/,
teeth and tongues in people/body/, the cable tools' core and the model library in objects/ ([the moves](../../plans/history/code-to-files.md#stage-8-the-not-models-to-their-folders-round-420-wp-modelfiles8)).
The generators kept in code read their numbers from rules files: the climbing gym's plan (climbGymPlan.json `layout`),
the docks' (docksPlan.json), a city station's (railStation.json), the rowing boat's (rowBoat.json), the city building's
(cityBuilding.json), an imported object's (importedObject.json) and a placed group's (groupExpand.json).

## Models and their parameters

| Model | Parameters |
|---|---|
| Tree | kind (any of the kinds below; older scenes' `deciduous` / `conifer` are oak / pine); height, trunk and crown radius, foliage density, foliage and wood moisture, main branches, seed |
| Oak, Weeping willow, Pine, Birch, Maple, Plane tree, Lombardy poplar, Spruce, Fir, Apple, Palm (`oakTree`, `willowTree`, ...: the palette's *Trees*) | each kind of tree as an object of its own, with its kind's defaults: height, crown and trunk radius, foliage density and moisture, wood moisture, main branches, dead lower branches (age), seed. A kind (sim/treeKinds.js) is a parameter set for the procedural generator (models/tree.js): a leader to the top with whorled or spiralled laterals (excurrent: conifers, birch, poplar) or a bole breaking up into limbs (decurrent: maple, plane, apple), branches per order, branching and divergence (phyllotaxis) angle, length and radius ratios, gravitropism (up or drooping), the crown's shape, leaves or needles, the wood. Oak (heavy forking limbs, leaf clusters), weeping willow (arching limbs, hanging whips) and pine (whorls, needle clusters, dead lower branches) keep their own forms; a palm has a leaning stem, arching fronds and a skirt of dead ones; `ancientOak` and `sakura`: [the castle](fantasy-world.md#the-trees-of-the-court). The branch structure comes from the seed. Kinds share the tree woods by how they burn: oak (dense, limbs burn in place: oak, maple, plane, apple), willow (soft, burnt branches snap and fall: willow, birch, poplar), pine (resinous, needles carry a crown fire: pine, spruce, fir). `oakTree` with its defaults is exactly `tree` with `species: 'oak'` and the same parameters (and so on) |
| Grass patch | size, height, density, moisture (dry vs green), rectangle/ellipse, bare circle in the middle |
| Car | length, width, height, paint and seat colour, fuel litres, plastic or steel tank, tank vent working or blocked, fire starts in engine or interior. Steel body, glass, foam seats, plastic dashboard and engine parts, rubber tyres, the fuel tank a pressure vessel of petrol |
| House | size, storeys (1–3, wooden floors with a stairwell), storey height and wall thickness, walls (brick/wood/concrete), roof (tiles/wood shingles/metal), roof pitch, fascia and soffits (wood/uPVC/open), gutter (uPVC/metal/none), windows per side, window width, window frames (wood/uPVC/aluminium), furnished (living room downstairs, bedrooms upstairs), curtains, front door open, back door, chimney |
| Hedge | kind (conifer: thuja or leylandii, privet, beech, dead), length, height, thickness, drought, seed. Living stems inside a clipped skin of foliage; a dried-out conifer hedge burns like a torch |
| Living room furniture | room width and depth, sofa and carpet colour, bookshelf, bed. A foam sofa, a coffee table, a bookshelf full of books and a carpet, without walls: the house's living room, to put anywhere. Lit, the sofa burns |
| Candle | height, radius, paraffin or beeswax, colour, wick length, holder. In a coarse scene (voxels larger than the candle) it is drawn, and burns as a small flame that gives light |
| Underground church (crypt chapel) | nave length and width, passage to the catacombs, rows of benches. A barrel-vaulted nave cut in the limestone, pillars, benches, a dais and an altar under a cross in a round apse, torches |
| Metal bar on burner | steel/aluminium/copper, length, thickness, elevation, burner power, position and flame radius, supports |
| Wood pile / campfire | log cabin / teepee / stack, number, length and radius of logs, moisture, kindling, stone ring |
| Gas burner | power, flame radius and height, nozzle height |
| Wooden fence | length, height, boards or rails, moisture |
| Gas cylinder (LPG) | gas (propane, butane), size (kg when full), fill level, cylinder valve closed / open with the gas burning at it, relief valve working/blocked, colour |
| Ship section | length, beam, depth, draft (waterline), corridor width, furnished cabins, sprinklers, fuel line burst delay and power, loose stores. Two decks, the lower one below the waterline, a long corridor plus cross corridors out to the hull sides, cabins, a stair, cabin and watertight doors |
| Catacombs | passages along x and z (default 4 × 4), spacing, width and height, flat or vaulted ceiling, share of masonry walls, share of ossuary walls, torch spacing, entrance open or closed, seed. Vaulted limestone passages with carved inscriptions, stretches of walls of stacked skulls and long bones (ossuary), domed chambers with bone walls and coffins, burial niches with bones and rags, wooden doors on both sides of each chamber (one locked), burning torches on iron brackets that light the passages |
| Aircraft carrier | an object of objects: the flight deck's params, and in it its 16 jets, the flight of four overhead, a tow tractor, gas bottles and drums, and the places *Below deck* (with *Lower decks* in it). See [the carrier](carrier-world.md#the-carrier) |
| Carrier flight deck | length, width, deck height, waterline, where the hatch leads (`hatchTo`). Hull at sea, deck markings, the island with a glazed bridge and door, a hatch below deck |
| Group | nothing of its own: the objects in it, moved and turned as one |
| Place | a room of its own (a zone) inside an object or a world: its world (size, voxels), view and objects |
| Jet fighter | paint, fuel (a pressure vessel of jet fuel), rockets. Aluminium airframe, glass canopy, rubber tyres. Flyable |
| Island | size, sea level, main hill height, plateau height, canal, pond, which zones the catacomb stairs and the boat lead to, waterfall (where, which way its river runs, height, width, river width, flow), seed. Its boats at the pier are rowing boats (below) |
| Rowing boat | length, beam, depth, hull of wood planks / aluminium / GRP, hull, inside and stripe colours, thwarts, oars, people aboard (80 kg each on the thwarts), load on the floorboards, buoyancy tanks, the water (auto: the sea, or fresh on a pond), the place it takes you to and where you step ashore coming back, moored (and its line's length; off: it drifts), its kind (rowing boat, outboard dinghy, sailing dinghy, canoe: also the models *Motor boat*, *Sailing dinghy*, *Canoe*), the transom's width, the motor and its power, the sail's area. Floats by Archimedes (`sim/buoyancy.js`): put its origin at the water's level; its hidden voxels burn as their material does, and are drawn afloat in their pose (`render/floats.js`) |
| Water mill | house size, wall height, wheel radius, width, paddles and their depth, axle height, race wall, millstones grinding (a load) |
| Volcano | base radius, height, crater radius, how close a moving dragon must come to wake it, how long it erupts, lava rate, seed. A basalt cone with a crater, a vent and old lava ridges |
| Terrain | width, depth, base ground thickness, base surface, grass moisture, tall grass, water / lava level and snow depth (for a base of those), border slope, ground under the surface (the rest hollow), seed, and its **areas** ([terrain](terrain-and-vegetation.md#terrain)) |
| Spaceship | length, width, hull height, engine-room cable fire delay, windows, doors that close themselves on a pressure drop, loose cargo. Pressure hull with vacuum outside, corridor, bridge, engine room, quarters, mess, cargo bay, lab, airlock and docking port |
| Carrier below deck | length, width, deck height, server rack fire delay, inert-gas system on/off |
| Helicopter | side (enemy / friendly), mission (insert / land / overwatch / hover), soldiers in the back, door guns, start in the air or on the ground, where it comes from, altitude, cruise speed, fast-rope hover height, rope length, orbit radius, call sign, paint. Flies there with its crew (`ai/helicopter.js`) |
| Rope / zipline | kind (fast rope from a steel gantry, zipline cable between a tall and a short pole, rappel anchor at a roof edge), height, rope length, zipline span and drop, whether it builds what holds it (gantry, poles, a rappel tower). Gives the world a rope (`world.ropes`) that soldiers and the player go down or along (`ai/rope.js`) |
| Enemies | number, spread, floor height, patrol (wander / area / guard round), patrol area width, depth and offset, seed; a drawn patrol path and area (order, sweep, leash: see *Patrols* in the editor) |
| Dragon (lair) | length nose to tail, scales (bronze / tarpon / koi), health, resting or flying at the start, route (waypoints with rest / climb / sniff / fly), seed |
| Building hallway | size, walls, paint colour, suspended/plain ceiling, void depth, cable tray, doors, entrance, end window, windows in the outer wall, gas pipe in the ceiling void or along the wall, burst on a timer or only by fire/blast, burst position, delay and power, boxes, notice board, carpet |
| Camp island | size, sea level, ground and pad heights, how far east the pad reaches, ridge height, place and width, where the landing ground is, pier length, the zone the boat goes to, seed. A height field like the island: the level camp pad in the west, the ridge across the middle, the landing ground (its walk-in start) and a pier with a boat in the east |
| Drone camp | bastion ring radius, which way the gate faces, drones on launch pads, monitors on the desk, jammers, operations and floodlight loads (kW), the grid it runs on, tent canvas moisture. HESCO bastions, the command tent with the operations desk (a monitor per drone, the tactical map), crew tents, launch pads with quadcopters, a radio mast, jammers, floodlights, the power panel |
| Solar panel park | rows, panels in a row, tilt, facing (compass), row spacing, panel peak power, battery (kWh) and its charge at the start, the grid it feeds, where its cable runs. Panels on steel frames, an inverter/battery container |
| Wind turbine (windmill) | hub height, rotor radius, rated power, cut-in, rated and cut-out wind, restart speed after a cut-out, yaw rate, the grid it feeds, where its cable runs. Tower, nacelle, three blades turning with the weather's wind |
| Soldier squad on patrol | soldiers, the round's radius and corners, clockwise, call sign, expertise, body armour, ground height, recoil; a drawn patrol path (in place of the round) and area |
| River patrol base (`riverCamp`) | its ground over the water, tents (0–4), canvas moisture, the jetty (where, how far out, its deck), the footbridge on piles (from, to, its deck at each end and over the middle, its width). Tents, a fire ring, sandbags, a jetty, a footbridge to the far bank: the great forest's patrol base ([river patrols](../people/squad-tactics.md#river-patrols-day-trips-a-patrol-dog-a-boat-on-patrol)) |
| Sea life (`seaLife`) | its area (width, depth), its water's kind (reef, coast, harbour, river mouth), how much, sharks (whether they hunt, their hunger), fish schools and fish in a school, octopuses, coral and kelp per 100 m², dolphin pods and dolphins in a pod, humpback whales, how far out past the area they roam, seed. Laid out on the real bed when the world is built ([sea life](../weather/sea-life.md#sea-life); the dolphins and whales: [walk-through-and-creatures.md](../creatures/sea-creatures.md#dolphins-and-whales)) |
| (Reef coast: no model) | the Reef scene's warm coast is a terrain with a painted reef (world/gen/terrain/reef.js `reefTerrain`: land, a beach, an area of character *Reef* in the shallows, deep water beyond; [PLAN3 HG](../../plans/history/plan3-hg-ho.md#phase-hg--a-reef-painted-with-the-terrain-editor-reefpaint)). A reef is painted with the Terrain mode's Reef brush or a *Reef* area, under water only, and brings its sea life ([editor-and-tools.md](../editor/terrain-tools.md#a-reef-painted-under-water)) |
| Sea colossus (`seaColossus`) | the sea's level and depth, the rock's radius, the ledge's height over the sea, the giant's scale, its torch burning. [The sea colossus](fantasy-world.md#the-sea-colossus) |
| Rocky coast (`seaRocks`) | its length along the shore and from the land to the sea, the sea's level, the land and beach, deep water and how the bed falls away; a sea stack (where, its radius, its height over the sea), a breakwater (where, its length, thickness, crest over the sea), a causeway from the beach to the stack (its top over the sea), seed. What the waves break on: the Sea spray scene ([weather-sky-water.md](../weather/waves-and-spray.md#waves-breaking-on-what-stands-in-the-sea)) |
| Furniture piece (`furniturePiece`) | its kind (a sofa, an armchair, a chair, tables, lamps, a bookshelf, a vase, a plant, a TV, a bed, pots, plates…), its colour, a chair's kind, its width, seed (its books), a lamp on. One piece as a rigid body that falls, tips, breaks and burns ([physics-and-sound.md](../physics/rigid-bodies.md#furniture-as-bodies-simfurniturejs)) |
| Furnished house (`furnishedHouse`) | furnished, books on the shelves, lamps on, seed. A two-storey house with ~170 pieces of furniture as bodies (the *furnishedHouse* scene) |
| Imported model (`imported`) | the library model's id, its scale. A model from a real 3D file, voxels of its parts' materials under its mesh ([editor-and-tools.md](../editor/model-library.md)) |
| Causeway (`causeway`) | length, width, the sea's level, its top over the still sea, every so many blocks a dry one, posts along its side, seed. Stone blocks out through the sea, awash |
| Waystone (`waystone`) | height, its fire burning, a place it takes you to (a portal, as a signpost's), whether you come ashore there, which way you face. A carved standing stone with a fire on it |
| Tree growth (`treeGrowth`) | what a tree within 1.5 m carries: [trees close up](terrain-and-vegetation.md#trees-close-up) |
| Dead wood (`deadWood`) | fallen logs, stumps and snags: [the forest floor](terrain-and-vegetation.md#the-forest-floor) |
| Brazier (`brazier`) | height, bowl radius; its shape the file props/lights/bronze-brazier, its fire at the file's heater point |
| Water works (`spout`, `hoseJet`, `sluice`, `waterWheel`, `tipFrame`, `weir`, `canalLock`, `culvert`) | each a [layout with parameters](#layouts-with-parameters-a-library-object-for-any-value) (props/water/…), its water code ([water-force.md](../weather/water-force.md)); the gate, weir, wheel, lock and culvert go [on a water path](../editor/terrain-tools.md#structures-on-a-water-path) |
| City building (`cityBuilding`) | [the city](port-city.md#the-city-its-layout-its-buildings-their-insides) |
| Climbing gym, climbing rock (`climbGym`, `climbRock`) | [the climbing gym](port-city.md#the-climbing-gym) |

The table lists the main models; src/models/index.js has them all.

### Shapes, materials and effective density

Models are made of simple shapes (box, cylinder, capsule, sphere, ellipsoid, cone, gable roof; and `columns` for a
height field) in their own frame. These are voxelised at any position, rotation and resolution. Each shape has a
material (src/sim/materials.js, all properties documented at the top of that file), an optional fill probability
(foliage, grass), moisture, colour and an **effective density**. The density lets a 15 cm voxel stand for a 1.5 mm car
panel, a 6 mm glass pane or a 24 mm roof tile with the right mass, heat capacity and fuel, so results do not depend on
the voxel size.

## Objects of objects

Any object can hold objects (models/composite.js): its `children`, each placed in its frame (x, z and a numeric y in
metres from the parent's origin; its turn and tilts on top of the parent's), so they move and turn with it, and each
stays an object of its own: its own params, voxels, animations (the jets fly, the rig opens them), selectable and
editable. They are numbered depth first (a parent, then what is in it): the voxels' owner, `world.origins` and
`world.objectTree` (each one's record in the world and its pose).

A child of type `place` is a place: a world of its own (its `world`, `view`, `indoor`…) with its own `objects`, which
may hold places again. `liftPlaces` (src/files/sceneKeys.js; run when a scene loads and on `cloneScene`) makes each
place a zone of the scene: `scene.zones[key]` is the place object itself (editing the zone edits the object), with its
schematic `box` where it lies in the world and `within`: the place it is in (a portal `to: '..'` leads there). A scene
of one world with a place put in it becomes a world of places (its world the zone `main`). `boxTurned` marks a place
whose frame is turned in the one it is in. See [places and zones](places-and-zones.md).

Examples: the aircraft carrier (its 16 jets and places: [the carrier](carrier-world.md#the-carrier)), the temple
([the Fantasy world](fantasy-world.md#the-temple)), a city building and its inside
([the city](port-city.md#the-city-its-layout-its-buildings-their-insides)).

**In Edit world** the outliner shows the objects as a tree (what is in an object under it, indented; a place in it as
⌂, a click goes there). The gizmo moves and turns the selected object with all that is in it; a child picked in the
view or the list is moved on its own, in its parent's frame (its X, Z and height in the properties are in that frame).
*⇥ Into the one above* puts the selected object into the object above it in the list, *⇤ Out* takes it out (both keep
it where it is in the world); in *+ Add*, *Put it inside …* places the new object into the selected one; Duplicate and
Delete take what is in an object along. A *Group* (nothing of its own) moves things as one; a *Place* adds a room of
its own to an object or a world.

## Models from their files: primModel

Many places and big things no longer lay their shapes in code: their old builder was run once and what it laid is a
library file, which the model reads (models/primFile.js `primModel`). The model keeps its label and its parameters,
so scenes, the editor and the assistant place and edit it as before.

- **The file**: `public/library/objects/generated/<model>/<hash>-h<cm>[-y<mm>]` (shown in 📦 Objects under its
  model's folder, its name from public/library/layout.json, written to objects/libraryAliases.js by
  scripts/libraryLayout.mjs), listed in `src/models/generatedFiles.js`
  `PRIM_FILES` (read before a scene is built). `<hash>` is of the parameters that **shape** it (`primFileId`,
  `shapeParams`), `h<cm>` the voxel size it was made at; `-y<mm>` a placement whose numeric `y` puts its frame between
  two voxels' middles (`yPhase`: a round or sloped shape samples other cells there). Its parts are the old prims in the
  order they were laid (their fields kept whole in each part's `gen`: material, colour, mode, anchored, hidden, door,
  density…; models/buildingFile.js lays each in turn), a box or other simple shape as its mesh, any other shape as the
  voxel cells it filled; what else the builder made (props, heaters, doors, lights, portals, spawn points) is the
  file's layout point `built`, its frame the point `origin`.
- **Parameters**: one that only passes something on (a fire's time, a door's state, the sprinklers, a flow) is
  `free`: one file serves all its values, and the model's `pass(built, p)` puts it back where the builder did; `flags`
  shape it only by being set or not; `bake` the free values the file was made with (for its pass to keep or drop);
  `bare` parameters it lays nothing by (the frigate at sea: no file, her pass makes what she carries); `strip` leaves
  out what is another model's file (the catapult's brazier). A world of another voxel size reads the nearest file's
  shapes, voxelized again at its own (exact only at the size made for). A placement turned by other than a right
  angle may differ at its edges by a voxel. What a model lays under its own floor (piles, foundations, a pond's floor)
  is in its file: on the ground the ground layer has it, as before; put up off the ground it is laid.
- **Making one**: `tools/authoring/primFiles.mjs` (one way for all) runs a model's old builder from git, at the commit before
  its move, for every set of parameters the example scenes place it with and for its defaults, at its world's voxel
  size and with the scene builder's rng. Each model's old revision and extra cases are its `MAKERS` entry there (`node tools/authoring/primFiles.mjs <model>`; they were a `scripts/make<Model>Files.mjs` each, git e0001b44); `--check` builds the scenes
  with the old builder and with the file and compares them **voxel by voxel** (material, density, flags) and what else
  it built (test/primFiles.test.js). A new set of parameters (the editor's) has no file till the script makes one:
  the model then lays nothing and warns (`no file for these parameters … tools/authoring/primFiles.mjs <model> makes one`).

**Read from their files** (all of them model files since WP-MODELFILES and WP-MODELFILES2: [below](#model-files-the-definition-is-a-file-too)): the catacombs, the carrier's lower decks (`carrierBelow`), the hallway, the spaceship, the
sea colossus, causeway and waystone, the military base's headquarters, barracks, helipad and guard post, the crypt chapel, the ship section, the fairground, the guarded office, the castle, the river camp, the dusty
altar, the frigate (in her berth), the catapult's frame and the castle's court: 0 voxels differ in every check (the
castle's scenes: up to 3 % of two roofs' boards, where a shape's edge falls on a voxel's middle). The drone camp's
pieces are modelled library objects laid by a layout (`git e0001b44:scripts/makeCampFiles.mjs`:
[the camp island](carrier-world.md#the-camp-island)).

**Not converted, and why**: the car, the motorcycle and the jet (any colour, size, fuel, load: their parameters shape
them), the port's kinds, the crash barriers and the light masts (any length; the container blocks by their rng): all of
these model files of shapes since WP-MODELFILES6A, laid by their numbers (below); the
cloth works' curtains, banners, flags, stalls, tents and tarpaulins (kinds of many colours and sizes: model files of
shapes since WP-MODELFILES6B, below), the
surveillance cameras, cabinets, racks, monitors and mirrors (a box or two each: model files of shapes since WP-AUDITPORT1, below), the furniture (kinds; the couch is a model
of shapes since WP-MODELFILES5), the island (its rng by its place in the scene: a land file since WP-MODELFILES7), the base's blast walls and roads (any length: model files of shapes since WP-MODELFILES6B), trees and climbing rock
(procedural by choice). For kinds like these a layout with parameters ([below](#layouts-with-parameters-a-library-object-for-any-value))
suits better than a file a parameter set; the water works went that way (FEAT-235 W2: their per-size files and
scripts/makeWaterWorksFiles.mjs retired). What src/render drew in code is files too:
[shapes from library files](../rendering/renderer-core.md#shapes-from-library-files).

## Model files: the definition is a file too

A model whose shape is a file no longer needs a `src/models/<model>.js` for the rest (FEAT-200, WP-MODELFILES): its
**model file**, `public/library/models/<model>.json` (listed in that folder's `index.json`), holds its label, its
`about`, its parameter list (`params`: `{ value, min, max, step, options, label }`, the editor's knobs and the
assistant's, as `MODELS[type].params` gave them), `free`, `flags` and `bake` (as for `primModel` above), its shape
(`shape.kind`: `generated`, a baked file a parameter set under `generated/<model>/`, read through `primModel`; or
`entry` with its `id` and `h`, one library object such as `buildings/church`; or `layout` with its `file`, a library object with
parameters laid for any value, [below](#layouts-with-parameters-a-library-object-for-any-value), its `derive` (more of
its layout's context worked out first: a wheel's axle by its kind) and `also` (another layout laid with it on a
condition: a sluice's own pond); a `generated` one's `bare`, a condition on which it lays nothing: a frigate at sea; or
`records`, no voxels at all: what it makes is what its hooks emit, an agent, a zone or a drawn thing, WP-MODELFILES4; or
`shapes`, a kind sized by its numbers: its simple shapes, the voxelizer's prims (boxes, cylinders, capsules, spheres,
ellipsoids, cones, prisms with their material, colour, density, moisture, fill, seed …), are what its hooks emit into
`prims` from the placement's parameters, with what else it makes, WP-MODELFILES5; among them a **cut shape**,
`{ shape: 'cut', bounds, all: [test, …] }`, a box cut by tests on its coordinates (`{ on: 'x', min, max, abs }`, `any`,
`not`) and on a pitched roof's slope (`{ on: 'y', roof: { along, mid, peak, fall, run }, min, max }`: the height
`peak − fall·|c − mid| / run` there, the coordinate between it plus `min` and plus `max`), the great hall's and the
tavern's gables and shingles, made the voxelizer's `custom` prim by models/shapeModel.js `cutPrim`, WP-MODELFILES5B) and
its **behaviour hooks as data**. A parameter may take its value and range from a rig file's tuning key (`tuning: [rig,
key]`: the fairground's run times) or its options from a named list (`optionsFrom: 'nations'`: the frigate's flag; `formations`, `furniturePieces`: models/recordModel.js); a
file's `paramSets` (`['patrol']`: the drawn path and area every patrolling man has, ai/patrol.js PATROL_PARAMS) are
appended to its own parameters, or laid where a `{ "paramSet": name }` entry stands among them (the squad's weapons per role
before its men, `squadWeapons`), and a file may be `hidden` from the palette (the flowers, the ground cover: the vegetation
places them). A parameter's `tuningValue: [rig, key]` takes only its default from a rig file's tuning (the SUV's length,
width, height and tank). Since WP-MODELFILES6B a file may take another model file's parameter list, `paramsFrom: '<model>'`
(its entries in their order, that file's own `paramsFrom` followed in turn): each of its own entries is merged over the one
of its name (a field given replaces that field; `replace: true` the whole entry) or added after them, and `paramsFirst`
[names] moves those to the front. The SUV's parameters are the car's so (its crew first; its size and tank from its rig,
its paint, powertrain and drive its own; ESP and ABS added), and the motor boat's, the sailing dinghy's and the canoe's
the rowing boat's (each only its kind's own values): a parameter added to the car or the rowing boat is theirs too. A model of records may also be `inert` (nothing simulated: the camera, the light), group its
parameters (`paramGroups`), make its placement's first parameters (`create: { let, value }`: a camera put at eye height)
and list the scene objects it stands for (`children`: a group's members, by a maker). Since WP-MODELFILES4B.
`src/files/modelFiles.js` reads them before anything that imports it runs (top-level await, the pattern of
files/simFiles.js); `src/models/fileModel.js` (`fileModel(name)`) makes each a model, one generic loader for all; the
registry (models/index.js) names them by one line each. The hooks:

| Hook | What it makes | Used by |
|---|---|---|
| `portalsTo { param }` | the file's portals lead to the zone the parameter names; none when it is empty | the catacombs' stairs (`exitTo`) |
| `points { portals, heaters, drawing }` | an entry's layout points as portals (`to`: a parameter), heaters, and a prop drawn over its voxels (`prop`: its type, the point's `spec`) | the church: the crypt's stairs (`crypt`), its two torches, render/church.js's drawing |
| `units { when, as, list, fields, params }` | men placed with it (`world.enemies`): each list item's place and role (`as`: `{ role, k }` under that key), the `fields` as given, `params` from the placement's; only when the parameter `when` is set | the catapult's crew of six (`catapultCrew`), worked by sim/catapult.js |
| `with [{ model, params, at }]` | another model built beside it (its prims and heaters moved by `at`; its `params` values of the placement's, WP-MODELFILES5B) | the catapult's brazier (its own file); the camp site's pit (the wood pile's file, its moisture the placement's) |
| `record { key, data, params }` | a record for the simulation (`built[key]`: the `data` and the placement's `params`) | the catapult's axle, pile, brazier and windlass for sim/catapult.js; the fairground's points and times |
| `let { name: value }` | names for the values below, worked out in turn (an array also gives `name0`, `name1`, …) | the ship section's decks and the burst's place; the carrier below deck's burst along the passageway |
| `doors [{ door, open }]` | the prims of a door shut or open by a condition | the castle's portcullis and gates; the castle court's drawbridge (its deck and its raised leaf) |
| `set [{ in, where, index, first, keepIf, fields, remove, last, when, unless }]` | what the baked file built changed in place: `in` a path (`heaters[]` each item, `fountains[].spouts[]`, `settle` an object), `where` items by their fields (equal, `{ not }`, `{ truthy }`), `keepIf` a matched item dropped when false, `fields` set (`gasPipe.power` into a copy of that object), `remove` fields deleted, `last` moved to the end; an item's own fields are `$its_<field>`, its index `$i` | the hallway's burst, way out and extinguisher; the castle court's spouts and drawing; the dusty altar's dust; the spaceship's fire and her voxels shown at another size; the guard post's gate; the waystone's portal and start |
| `drop [{ key, when, unless, delete }]` | a list emptied (or the key deleted) when it holds | the colossus's torch put out; the hallway's sprinklers; the spaceship's cargo |
| `emit [{ into, when, unless, repeat, let, carry, item \| items \| value, append }]` | a list made from the placement (the first emit into a key empties it, unless `append`: added to what the file built, the smithy's charcoal to its prims) or a key set (`value`), or a maker's whole record merged into the build (`assign`: a group's agents, an imported model's prims, the SUV's body; it empties nothing); `repeat` `{ as, count }`, `{ as, over }` (a tuple: `as` names) or `{ as, from, step, while }` (a counter, or a sum by `step`), nested in turn, each with its own `let` if it says one (worked out once a turn at its level, before the repeats inside it, and only on a turn its `while` lets through: a container stack's height drawn from the rng before its tiers, WP-MODELFILES6A); `spread` (each item a list, its items pushed: the reefers' rack's posts along a lane, then its walkway beam); `carry` `{ init, next }` names carried from one repeat to the next, `next` worked out after its items (a pile of books' height so far, the pile it is on: WP-MODELFILES5) | the fairground's balloons, jellies, bed, balls, sandbags and man; the frigate's prop and boat; the ship section's burst, sprinklers, stores and ladder; the carrier below deck's sprinklers; every water work's spouts, jets, gates, ponds, mills, weirs, locks, cisterns; every model of records' agents, zones, props, stirrers, webs, flights, cups and furniture (WP-MODELFILES4); every model of shapes' prims, seats, heaters, alarms, lamps, generators (WP-MODELFILES5) |

A hook's **value**: a number, a string, an array or an object of values; `"$name"` (the placement's parameter, `h`, a
`let`, a repeat's name, as it is), `"=…"` (a sum of them: rig/rigLayout.js `layoutExpr`, which has `mod` and `pick`
for this), `"…${name}…"` (a string with it in); `{ "@if": cond, then, else }` (a branch missing leaves the field out),
`{ "@pick": i, from }`, `{ "@entry": 'block.key', else }` (the layout's library entry's numbers: the cistern's outlet),
`{ "@out": 'list[0].p', else }` (what the baked file built), `{ "@collect": list, where, item }` and `{ "@find": list,
where }` (the water wheel's frame boxes and axle), `{ "@point": 'kind.name' }` (a kind's point its own code works out,
rig/kindPoints.js: `frigate.entryPort`, registered by src/vehicles/ship/register.js), `{ "@make": maker, args }` (drawing
or physics data from numbers, engine code: `wheelDrawn`, models/wheelDrawn.js; `gate`, a hinged gate's sluice record from
its leaf and the library entry's gate block; `officeDress`, the office block's finishes' record, models/officeBlockFile.js; a model of records's, models/recordModel.js:
`dressedAs` (a man's clothes, ai/archetypes.js), `drawnPatrol` (a drawn patrol's area, ai/patrol.js), `placed` (a furniture
piece's bodies, files/furniturePieces.js), `livingRoomPrims` (world/gen/building/furniture.js), `hexToRgb`). Since WP-MODELFILES4 also
`"$name.key"` (a path into a name: `"$clothes.kit"`, `"$t0.0"`), `{ "@params": true }` (a copy of the placement's parameters:
a time zone's record, a troop's prop), `{ "@or": [v, …], else }` (the first that is not null: the code's `??`), `{ "@key": k,
from, else }` (a table's entry: a dragon's age, a fight pair's skills by style), `{ "@merge": [obj, …] }` (objects merged in
turn: a spread), `{ "@each": repeat, let, item }` (a list made by a repeat: the patrol's round) and `{ "@rule": 'file.path' }`
(a rules file's number: a log's size, waterPaths.json; models/recordModel.js RULE_FILES); and `hypot` in the sums. Since
WP-MODELFILES5 also `{ "@rng": n }` (the build's rng, the voxelizer's for the placement, drawn n times in turn: a list; the
volcano's ridges), `{ "@tuning": key }` (its rig's tuning key: the placement's rig, else the file's `rig`; the gun rest's
muzzle), `{ "@rig": path }` (a path into the placement's rig: its file, its events), `cbrt` and `pow` in the sums (since
WP-MODELFILES5B a name in a sum a path too: `"=$G.W/2"`, `"=$room.1.2-0.4"`, the climbing gym's plan), and a
model of shapes's makers (models/shapeModel.js: `parkMiller` (a seed's Park–Miller draws: a boulder's lumps, dead wood's
splinters, a pile of books), `serial` (a name's next number: the candelabra's tag), `composeWhen` (a lamp's hours),
`groundPropSpec` and `propBase` (a pushed crate), `wireTopping` (a wall's wire), `parseAims` (the gun rest's aim points),
`windowHalf` (a window's opening at a height, sim/windowShape.js); since WP-MODELFILES5B `gymLayout` (the climbing gym's
plan, sim/climbGymLayout.js, its numbers src/files/rules/climbGymPlan.json) and `parseStops` (a voyage's stops from their
text); since WP-MODELFILES6A `tankLiters`, `powertrainOf`, `packKWh` (a car's tank, powertrain and pack from its params,
sim/carPhysics.js), `bikeOf` (a motorcycle's or a bicycle's numbers, sim/bikeDynamics.js BIKES, its rig's tuning),
`shipStowage` (a container ship's bays and rows, world/transport/port/containers.js), `numberList` (a bridge's piers from
their text), `docksLayout`, `browSlab` and `slipRibs` (the docks' plan, the brow's slab and the hull on the stocks' ribs
as voxel shapes, world/gen/port/docksLayout.js); its lists `chairKinds`, `toppings`, `lampWhen`,
`lampSeasons`, `glassTypes`, `windowFrames`; its rules `chairKinds`, `failure`, `glassTypes`, and since WP-MODELFILES6A
`carCabin` (src/files/rules/carCabin.json: the car's dashboard and front seats, sim/carPhysics.js DASH) and `containers`
(the boxes' sizes, src/files/rules/containers.json, the lines' colours and the reefers' white)). Since WP-MODELFILES6A
also `{ "@build": model, params }` (another model's whole build at this one's voxel size and rng: the SUV's body is the
car's; since WP-MODELFILES6B `defaults: true` fills that model's defaults under the params given: the tank's and the rocket
truck's bodies, the car at their size). Since WP-MODELFILES6B also an `@each`'s own `carry` (as emit's: the washing
line's place along it as its wash is pegged out, a stall's draws so far, a hall wall's openings in turn),
`{ "@concat": [list, …] }` (lists joined, a value that is not a list one item: the station's walk boxes, the footbridge's
then the benches'), `{ "@pairs": [[key, value], …] }` (an object from pairs: a train's doors open, by name),
`{ "@min": list }` and `{ "@max": list }` (a park's corners), a condition `{ "object": value }` (an object or a list given:
an agent designed in the Rig), `atan2` in the sums (the walker's first heading), and a sum's tokens kept by its text (a
city's streets work out thousands); the makers `lcg` (the market stall's goods' draws), `garmentShape` and
`garmentSpan` (the wash's pieces, sim/laundry.js; the wash itself src/files/rules/laundry.json, rule `laundry`),
`stationPlan`, `footbridgeBoxes`, `stationFurniture`, `hallX` (a city's station, world/transport/rail/station.js),
`railTrackOf`, `trainColliders`, `trainCarPose` (a track by its id, a train's cars and a car's pose along its track in its
place's frame), `streetsLayout` (the layout a City streets object lays, world/gen/city/streetsLayout.js), `rowBoatBuild` (a
boat's hull cut by its lines with its float and portal, src/vehicles/boat/rowBoat.js); the rules `railPlaces`,
`railStation`, `railBridge`, `trainDoors`, `cityRoads` (the city's kinds of road), the list `hullMaterials`. Since WP-MODELFILES4B a
condition `{ "truthy": value }` (any value, not only a parameter, taken as true or false), and the record makers of the
men, the animals, the group and the things laid from their objects (models/recordModel.js: `squadMen`, `guardKit`,
`drillTree` … from ai/squadMen.js, guardMen.js, drillMen.js; `seedRng` and `draw` (a seed's Park–Miller generator and its
next draw, in turn: an animal's herd); `expandGroup`, `groupChildren` (models/groupExpand.js); `importedBuild`
(models/importedObject.js); `solidBoxes` (a library object's solid as boxes: the statue)), with their lists (`species`, `dogBreeds`, `archetypes`, `lenses`, `lightKinds` …) and rules (`seaLife`,
`scannedProps`, `suvParts`, `animalTack`). An
**entry's own values** (models/entryModel.js, WP-MODELFILES3): `{ "@filePoint": type, name, field, else }` and
`{ "@filePoints": type, field }` (its file's layout points, laid by its context: the deck's lookouts and stairs, the
mill's axle, the brazier's fire), `{ "@ignite": true, else }` (where its fire starts), `{ "@furniture": ctx }` (its
furniture as bodies: the furnished house, the office block), `{ "@cell": [x, y, z] }` and `{ "@cellBox": [x0, y0, z0,
x1, y1, z1], … }` (on the voxel cell grid: the smithy's stations, poses and charcoal), `{ "@shown": list }` (WP-AUDITPORT1:
the list's items whose `when` holds for its context, `when` taken off, and so in the lists of objects in them: the
carrier deck's drawn spots and their painted marks by its spots' count), `{ "@lights": true }` (WP-AUDITPORT5: its file's
lights: the garage's, the greenhouse's). Any model file's hooks (WP-AUDITPORT5): `{ "@model": path }` (a path into its own
model file: a table it holds, the village props' `kinds`) and `{ "@clamped": specs, given }` (the values given read by a
table of parameter specs: each given or its default, an option not offered its default, a number clamped to its range
and rounded when its step is 1 or more, not a number its default, colours left out: a village prop's parameters by its
kind). A **condition**: rig/rigLayout.js `layoutHolds`'s (`'flag'`, `'!flag'`,
`{ param, is, min, max }`), `all`, `any`, `not`, `{ test: value, above, below, atLeast, atMost }`, `{ has: key }` (the baked
file built that).

An `entry` shape may say more than its id (models/entryModel.js builds it, the hooks after, `$fileId` the file laid):
`ctx` (the context its layout is laid by and its points read with: the brazier's height and radius, the mill's axle and
race wall, the temple's open doors), `derive` (names worked out before: the mill's `high`, `{ test: '$axleHeight', above:
0.5 }`), `idParam` (the parameter naming its file: the house's and the village house's `file`), `idOf` (WP-AUDITPORT5: a value
naming its file, worked out on the names: the village prop's `"props/village/${kind}"`), `bare` (WP-AUDITPORT5: a
condition on the names on which no file is laid, its hooks alone make what it builds, the name `bare` theirs too: the
cobbles drawn along their way, a kind with no file, the hitched cart the ground prop's build), `pick` (the file whose
sizes the placement's are, `{ table, match }`: the temples'); and the file `clamp` (parameters clamped to their range:
the brazier's) and `generator` (the editor's generator of its files, models/modelGenerators.js: the house's, whose panel
writes a new file). Its derive, idOf, bare, ctx and hooks read `{ "@params": true }` as the parameters given (before
their defaults: a village prop's kind's own defaults then apply) and `$fileCtx`, the context its file was laid by.

The simulation reads what the hooks make (the world's portals, heaters and enemies; `world.catapults` from the
catapult's record): no model has code of its own. A model file's parameters that **shape** it pick its baked file;
a set no scene used has none, and the model's builder is no longer code, so the editor says so: the object's
*Parameters* show **Its file** (models/primFile.js `fileStatus`: the file's id, the nearest voxel size's, or *needs a
bake … node tools/authoring/primFiles.mjs <model>*, which runs the old builder from git for the scenes' sets: save
the scene with the new setting first). The model then lays nothing and warns, as before. tools/authoring/primFiles.mjs
reads a model file's `free`, `flags` and `bake` from the registry.

**Model files**: the catacombs, the catapult and the church (WP-MODELFILES stage 1, 2026-12-30); the castle, the castle
court, the crypt chapel, the dusty altar, the fairground, the frigate, the hallway, the river camp, the sea colossus,
causeway and waystone, the ship section, the spaceship, the ten water works (spout, hose jet, sluice, water wheel,
tipping trough, flume, cistern, weir, lock, culvert: `layout` shapes) and the baked halves of the mixed models (the
carrier's `carrierBelow`, the military base's headquarters, barracks, helipad and guard post, the guarded office)
(WP-MODELFILES2 stage 2, 2026-12-30); the brazier, the deck, the furnished house, the house, the mill, the office block,
the smithy, the temple and the village house (`entry` shapes; WP-MODELFILES3 stage 3, 2026-12-30: the temple's candles,
braziers and webs tools/authoring/templeObject.js, the village house's plan world/gen/building/villageHousePlan.js, the office block's frame
models/officeBlockFile.js; the drone camp, the village props and the city building stay code, with their reasons in the
inventory). Each built the same as its code did, to the bit, for its defaults, every scene's
placement and each parameter changed in turn (prims, heaters, portals, records, softs, mills, gates: compared; the one
difference a ship section's heater without `blast` rather than `blast: undefined` at a 0 J burst, which the voxelizer
makes the same; stage 3's all the same but the furnished house built with no voxel size, now 0.1 m). **Records** (`records`
shapes; WP-MODELFILES4 stage 4, 2026-12-31): the gravity, time and weather zones, the wind jet, the wind hose, the water
vortex, the cup of tea, the flowers, the ground cover, the spike strip, the loose props, the jet flight, the spider web, the
monkeys, the apes, the giant spider, the kraken, the submarine, the dragon, the climber, the throw pair, the wall runner,
the fight pair, the actor, the patrol (`campPatrol`), the furniture piece and the living room's furniture: 27 placements
that lay no voxels, each emitting the same records as its code for its defaults, every example scene's placement and
each parameter changed in turn (1533 cases at two voxel sizes, all identical); the broken glass a spike strip lays is
sim/tyres.js `glassPatch`. Their `src/models/*.js` are deleted; the water wheel's drawing is models/wheelDrawn.js. **Shapes**
(`shapes` shapes; WP-MODELFILES5 stage 5a, 2026-12-31): the alarm, the boulder, the gas burner, the candelabra, the candle,
the chair, the command post, the couch, the crate, dead wood, the fence, the flood light, the gas cylinder, the grass
patch, the gun rest, the hedge, the impact lab, the metal bar, the phoenix's perch, the range target, the side table, the
torch head, the training dummy, the wall, the fountain (`waterJet`), the window, the wind turbine, the wood pile, and four
places: the open sea, the office shell, the volcano and the solar park: 32 models, each emitting the same prims and records
as its code for its defaults, the 640 placements in public/, each parameter changed and each pair of options, at seven
voxel sizes (16676 cases, all identical). Their `src/models/*.js` are deleted; the window's shape (frames, glass, outline,
panes) is src/sim/windowShape.js, a flood light's aim render/lightAim.js `lampDir`. Stage 5b (WP-MODELFILES5B,
2026-12-31): the great hall (its gables and its roof's shingles cut shapes), the climbing gym (its plan
sim/climbGymLayout.js, the tables it read, GYM_SIZE, GYM_NAME, GYM_WALLS and LEAD_CLIPS, in src/files/rules/climbGymPlan.json),
the voyage, the camp site (its pit the wood pile's file, `with`) and the tavern (its roof and gables cut shapes): five
models of shapes, each the same as its code for its defaults, the placements in public/, each parameter at its min, max
and a step either side, each option and each pair, at eight voxel sizes (1872 cases, the cut shapes' tests at 2.05
billion points: all identical). **Records, stage 4b** (WP-MODELFILES4B, 2026-12-31): the group, the formation,
the squad, the guards (`enemy`), the animals, the dog, the sea's life, the cavalry, the helicopter, the SUV, the camera,
the light, the sitter (`portrait`), the imported model, the scanned prop, the statue and the ground prop: 17 model files
of records, their tables first moved to rules files (species.json, dogBreeds.json, seaLife.json, suvParts.json,
scannedProps.json, read through src/files/creatures.js and sim/suvPartList.js) and engine modules (ai/squadMen.js,
guardMen.js, drillMen.js; sim/seaFiles.js, sim/portrait.js; models/groupExpand.js, importedObject.js). Each emits the same
as its code (4497 cases at two voxel sizes: every record, the parameters in order, create and children; the only
differences the `about` text added). treeObjects stays code (the trees' palette). **Vehicles, the port's kinds
and the docks, stage 6a** (WP-MODELFILES6A, 2026-12-31): the car (any length, width, height, paint, fuel, powertrain,
pack, gun: its cabin's numbers src/files/rules/carCabin.json), the motorcycle and bicycle, the jet, and the port's kinds of
any length or count: the container block (its stacks drawn from the build's rng as before), the container ship, the
container train, the terminal gate, the light mast, the crash barrier (its posts every 4 m along its length), the road
bridge, the sign gantry and the terminal building; and the docks (laid by their plan, world/gen/port/docksLayout.js, which the
drawing and the yard's people share): 13 model files of shapes. The SUV's body is the car's file (`@build`), the tank's
and the rocket truck's too (their models read it). What models/port.js held besides its models (the boxes' sizes, the
lines' colours, `shipStowage`) is world/transport/port/containers.js (the terminal no longer imports models/). Each the same
as its code for its defaults at seven voxel sizes, the 167 placements in public/, each parameter at its min, max, a step
either side and a step in from each end, each option, three colours, and pairs (the car's powertrain, fire, pack and
size; the block's reefers, twenties and fill; the train's locomotive and load; the docks' brow, level and berth), two
rng seeds each (4568 cases: every prim, record and prop, the docks' custom shapes sampled over their bounds and at the
voxels' middles, the parameters in order and the label): all identical. **The cloth works, the base's runs, the
railway, the streets and the rest of the vehicles, stage 6b** (WP-MODELFILES6B, 2026-12-31): the curtain (a pair, one,
strips, beads), the banner, the flag, the market stall, the ridge tent, the tarpaulin and the walker through cloth (the
cloth simulation is the engine's, sim/hangingCloth.js and sim/lines.js: what moved is each placement's layout and numbers),
the washing line (its wash src/files/rules/laundry.json, a garment's pieces sim/laundry.js: sim/cloth.js no longer imports
models/), the blast wall and the road (any length), the railway's track, station, bridge, level crossing and standing train
(the station's plan world/transport/rail/station.js, which its drawing and riders read: riders.js no longer imports models/;
the places' tracks world/transport/rail/line.js `placeTracks` since WP-AUDITPORT3), the city's streets laid along their layout's roads (its layout's choice
world/gen/city/streetsLayout.js), the naval launcher, the rocket truck and the tank (their bodies the car's file), and the
rowing boat with the motor boat, the sailing dinghy and the canoe (their parameters the rowing boat's, `paramsFrom`; the
hull, its seats and loads src/vehicles/boat/rowBoat.js, which every reader of a boat now imports: voyages.js no longer
imports models/): 23 model files of shapes. Each the same as its code (src/models/*.js read from before the change) for its
defaults, every placement in public/ (and the Port city's and the region's cities as stored and from their seeds), each
parameter at its min, max, a step either side of each end and of its default, each option, three colours, combinations
(the curtain's kind and cloth, the stall's goods and seed, the tent's walls and ridge, the walker's round and agent, the
line at every length, the train on every track) at four voxel sizes and two rng seeds (14190 cases; every prim, record,
cloth, line, prop and walk body, the boats' hulls sampled, the parameters in order and the label): all identical. **The
surveillance kit and the carrier** (WP-AUDITPORT1, FEAT-483 and FEAT-487, the [showcase audit](../files/showcase-audit.md)'s
G12 and G8, 2026-12-31): the security camera (`cctv`: fixed, pan or dome, on a wall, a pole or a ceiling, its housing's
hardening), the power cabinet, the server rack, the monitor wall and the mirror are model files of shapes (their boxes by
their numbers, their record for sim/surveil.js the placement's parameters with its points, the aim render/lightAim.js
`lampDir` by `@make`; the kinds' names src/files/rules/surveillance.json, the options' lists `cameraKinds`, `hardenings`,
`mirrorKinds`); the carrier's flight deck an `entry` model file (its file ships/ships/carrier-deck laid by its spots'
count, `shape.ctx`; its drawn props, sea, spawn, fire and the hatch's and boat's portals its drawing point `deck`'s, the
spots shown by `@shown`) and the carrier a model file of the deck's build (`@build`, its parameters the deck's,
`paramsFrom`) with its `children` (the 16 jets, the flight, the deck's kit, below deck and the lower decks, at the
deck's height). models/surveillance.js and models/carrier.js are deleted; nothing of them is left in code (the guarded
office's plan, which no reader imported, is in its model file's about). Each the same as its code (read from git at
c2a4352d: test/auditPort1.test.js) for its defaults, each parameter at each option, its min, max and middle, the camera's
mount, kind and housing crossed, the mirror's kind with its pole, every placement in surveilPost, officeMovie, carrier and
heliBattle, and the spots' counts 0 to 6 with the portals on and off: all identical. **The small code models and the
village props** (WP-AUDITPORT5, FEAT-484 and FEAT-486, the audit's G2, G5, G6, G13, G14, 2026-12-31): the signpost
(`signpost.json`, shapes: its post and board, its road portal by `to`), the landing stage (`landingStage.json`, shapes:
its deck and a pile pair every 2 m by a repeat, its moored rowing boat the maker `placeRowBoat`'s (vehicles/boat/rowBoat.js:
the boat's build moved to the stage's end, its prims tied to its float), its portal, float, drawn prop and spawn), the
rope (`rope.json`, shapes: the gantry, the poles and platform, the posts, the rappel tower and eye by its kind, its rope or
line a record), the tree growth marker (`treeGrowth.json`, records: its record the placement's parameters), the veranda,
greenhouse, tiled shed and garage (`entry` model files of their buildings' files, their fire and lights by `@ignite` and
`@lights`; models/buildingFile.js `fileBuilding` gone) and the village props (`villageProp.json`, one `entry` model file
of thirteen kinds: its file `props/village/${kind}` by `idOf`, laid by its kind's parameters, the file's `kinds`, read by
`@clamped` from the parameters given, the fence's bays a `derive` of src/files/rules/villageProps.json's numbers; `bare`
for the cobbles, a kind with no file (the landing) and the hitched cart, `@build` of groundProp; the tint by the maker
`hexRgb`, models/util.js). models/landingStage.js, treeGrowth.js, rope.js and villageProp.js are deleted: no scene changes
type. Each the same as its code (read from git at 54ffdfa0d: test/auditPort5.test.js) for its defaults, each parameter at
each option, its min, max and middle, every kind with each kind's own ranges and the parameters given alone, and every
placement of every scene file: all identical. The city building (FEAT-489 stage 3, WP-CITYFILES3) is `cityBuilding.json`,
an `entry` model file over its building file (buildings/city/…, made by world/gen/city/cityBuildingDesign.js; the Park
city's made in memory as the scene opens, models/cityFiles.js loadCityFiles): its file, plan, band of floors and walls'
colour `derive`d (the makers `cityFileOf`, `cityFileRead`, `cityFloorBand`, `cityWallColor`), `bare` when its file is
not read (`cityFileMissing`), its band of floors the file's `ctx` (`f<k>`, `y<k>`, `t<k>` by `@each` and `@pairs`), its
doors' and stairs' portals and its spawn `emit`s from its plan's entrance and stair core, its rooms furnished by the
maker `cityFurnish` (the packer on the room layouts, or its stored `furniture`); models/cityBuilding.js is deleted, the
same as its code for every scene's city building and fresh ones of each kind (test/cityFiles3.test.js). The models still
in code follow in later stages
([the 2026-12-30 inventory](../../plans/history/code-to-files.md#inventory-of-srcmodels-2026-12-30-wp-modelfiles)).

**Terrain features**: the cenote is no model of its own either: a terrain feature stamped into the island's ground
as it is built (`src/world/gen/terrain/cenote.js` `cenoteStamp(feature, …)`, the island's record from its parameters
`tools/authoring/lands/island.js cenoteFeature`), its shape's numbers in `src/files/rules/cenote.json` (sim/cenote.js reads the
stair's width there: its layering exception is gone). Since stage 7 the island is a land file (below): its file keeps
the record and the passage's exit, and the carves are made again from them (`cenoteCarves`).

### The generators kept in code: thin model files

The trees and the climbing rock stay procedural by the user's decision (2026-12-19); since FEAT-490 (WP-AUDITPORT4) they
are model files all the same, thin ones: `tree.json`, `climbRock.json` (and the vegetation patch, `vegetation.json`)
hold the label and the parameter list (options from the lists `treeKinds`, `rockKinds`, `rockGrades`), shape
`records`, and one hook: `emit [{ assign: { "@make": "treeBuild", args: [{ "@params": true }, { "@buildCtx": true }] } }]`,
the generator's build called by name with the placement's parameters and the build's `{ h, rng, rig }` (models/tree.js
`treeBuild`, models/climbRock.js `climbRockBuild`; models/recordModel.js registers them). The vegetation patch lays
nothing: its fields are the parameter set `vegetation` (models/vegetation.js VEG_PARAMS), its trees' default its own by
the entry's `values` (`{ "paramSet": "vegetation", "values": { "trees": "mix: temperate" } }`). The generators' numbers
are rules files they read once at their load: src/files/rules/trees.json, climbRock.json, vegetation.json, and the
terrain's tables, area fields, defaults and numbers terrain.json (the terrain model itself stays code: it interprets the
scene's data). The same builds to the bit as before: test/auditPort4.test.js; the stage:
[code to files](../../plans/history/code-to-files.md#the-kept-generators-as-thin-model-files-their-numbers-in-rules-files-round-461-wp-auditport4).

## Land files: the lands are files too

Stage 7 of the code-to-files work (WP-MODELFILES7, round 419): the lands the scenes place (the **island** with its
waterfall, canal, pond and cenote; the **camp island** with its beach; the **beach**; the rocky coast **seaRocks**; the
**wreck coast**; the dragon isle's windows, **fantasyLand**) are model files of shape `{ kind: 'land' }`
(`public/library/models/<model>.json`: label and parameters) whose ground and features are a **land file** per
parameter set and voxel size, `public/library/lands/generated/<model>/<hash>-h<cm>.land.json` and `.land.bin`, listed in
that folder's `index.json`. Their generators are authoring code now (`tools/authoring/lands/`: island.js, islandFall.js,
campIsland.js, beach.js, seaRocks.js, wreckCoast.js, dragonIsle.js), run by `tools/authoring/landFiles.mjs`; the engine
lays a land from its file (`src/world/gen/terrain/landFile.js` `layLand`), `src/files/landFiles.js` reads the files and
`src/models/landModel.js` makes them models.

A land file holds what its generator built:

- **cells**: the ground as a column per cell, in the generator's order: the cells' corners (`xs`, `zs`), per cell its
  column's bottom and top and up to two water tops (a pond's, a river's) as worked out (float64, kept as the bits'
  difference from the cell before, or from the top less the shell for the bottom: smooth fields deflate well), its kind
  (an index into `kinds`: material, colour, which channels the cell's noise is added to, variation, a sward of grass over
  soil) and, for a kind that `blend`s a beach's bands (the wet strand into the dry sand into the dunes), its two fades.
  The cell's noise is the build's rng drawn once per cell (the islands) or a hash of the cell's place (the beach), as
  the generator made it, so the colours are the generator's to the bit. What stands on a cell (marram, driftwood) is laid
  after it.
- **columns**: height-field prims (the coasts, the dragon isle's windows) as they were (float32).
- **prims**: the rest (a pier, a hut, a waterfall's rock): plain data; `{ "@cenote": k }` for the carves of its k-th
  cenote (`cenoteCarves` from its record and exit: a shaft and a passage cut by tests), `{ "@boat": { params, at, index } }`
  for a moored rowing boat (`vehicles/boat/rowBoat.js placeRowBoat`: its hull is cut by a test too).
- **built**: what else the generator returned (the sea, portals, floats, the spawn, rivers, the cenote's record and its
  fish, a beach's small things).

The arrays are in the `.bin` (deflated; their table `arrays` in the JSON: `i16d`, `u8`, `f32`, `f64`, `f64x`, `f64r`,
`json`). Laid again from what was written the prims are the generator's, number for number: the authoring tool checks
every file as it writes it. The files are made for the scenes' placements (each at its world's voxel size), the sets
the tests build, and each land's defaults (at the voxel size its scenes use most). **A parameter set with no file lays
nothing**: the editor's file line says so and gives the command (`node tools/authoring/landFiles.mjs <model>`); a world
built finer or coarser (Graphics › voxel scale) takes the file of its parameters made at the nearest voxel size, its
cells that size. The page reads a scene's land files before it builds it (main.js, sim/prebuild.worker.js:
`loadSceneLands`); node reads a file when it is asked for.

Not land files (the reasons in [code-to-files.md](../../plans/history/code-to-files.md#stage-7-the-lands-round-419-wp-modelfiles7)):
the reef and the dunes (terrain brushes and characters shaping any painted ground), the archipelago (the drawn sea floor
round a scene's places, from the scene's own list of islands) and the Port city's coast.

**The Port city's coast** (FEAT-488, WP-AUDITPORT3, round 460; [the stage](../../plans/history/code-to-files.md#the-showcase-audits-ports-the-port-citys-coast-round-460-wp-auditport3)):
its places' ground is their baked terrains (world/gen/port/coastBake.js); `portLand` is a model file of `records`
(public/library/models/portLand.json: the sea's level and the ramp's walk boxes, from the coast file's numbers by
`@rule` coast, models/recordModel.js RULE_FILES); the land drawn round the places is a **heightmap** of
src/files/landMaps.js's format (public/library/lands/portCoast.land.json and .heights.bin: a grid every metre, as the
dragon isle's), not a land file of voxel windows: it is a height field the archipelago draws, made from the coast's
surface function by tools/authoring/landMaps.mjs. The coast's numbers are read from coast.json by src/files/coastFile.js;
its surface function and voxel coast (`coastLand`) are the authoring tool's, tools/authoring/lands/portCoast.js.

## Layouts with parameters: a library object for any value

A kind shaped by its numbers (a sluice gate as wide as its channel, a wheel of any radius; later crash barriers and
light masts of any length) is **one** library object whose entry holds its parameters and how its parts depend on
them, laid for whatever values a placement gives: no file per size, nothing missing for a new size (FEAT-235 W2; the
bronze brazier's way, grown to shapes).

- **Its parameters**: the entry's `params`, as a model's: `{ value, min, max, step, label }` (a number),
  `{ value, options }`, `{ value: true | false }`. A placement's context is `layoutContext(params, given)`
  (src/rig/rigLayout.js): each given value or its default, a number clamped to its min and max (any value between, not
  only the steps), an option not listed its default; names the entry does not have pass on (the model's own).
- **Its parts**: the layout's `parts` (FEAT-206 R3, [the layout](../editor/rig-files.md)), each a piece of another library
  object (`object`, as the brazier's legs and bowl) or a **shape**: `{ name, shape: 'box', min, max }` (or `size`
  about `at`), `{ shape: 'cylinder', a, b, r }`, `{ shape: 'wedge', min, max, down: 'x' | '-x' | 'z' | '-z' }` (its top
  falling that way), with `material`, `color` ([r, g, b] or '#rrggbb'), `variation`, `anchored`, `hidden`,
  `mode` ('carve' clears what is there: a culvert's bore through its bank), `fill`; placed by `at`, `rot`, `scale`,
  `repeat` (a trestle every so far), `mirror` (a post each side: `['z']`) and `when` (`{ param: 'kind', is: 'pump' }`,
  `{ param: 'apron', min: 0.001 }`, `all`, `any`, `not`), as any part. Its points (an axle, a hinge, a crest) as any layout's.
- **Its numbers**: any number may be `"$name"` (a parameter) or `"=…"`: `layoutExpr`, a tiny evaluator of numbers,
  the context's `$names`, `+ - * / ( )`, `pi` and `floor ceil round min max abs clamp sqrt sin cos` (radians):
  `"=$height+0.45"`, `"=clamp(0.02+sqrt($flow/1000)*0.4,0.05,0.3)"`. Nothing else is read: no code runs from a file
  (anything else gives NaN, the number's default). `$h` is the world's voxel size.
- **Laid as**: `layoutShapes` turns the shapes into the voxelizer's prims (a box stays a box where its placing only
  moves, stretches or mirrors it; a turned box or a wedge a `custom` prim), laid by models/buildingFile.js
  `buildingPrims` after the entry's mesh and its pieces: the same voxelizer, the same materials, drawn as the world's
  voxels. An entry of data only (`main: null`, no files) is read as a file with no mesh of its own.
- **The model**: models/layoutModel.js `layoutModel(file, def)`: its `params` the file's then its own (`def.params`:
  what only the simulation reads, a flow, a time); `def.derive(ctx, h)` adds numbers its kind decides (a wheel's
  axle: "$axle"); `def.also(ctx, h)` lays another file with it (a scene's own pond); `def.pass(out, ctx)` what it
  builds besides its voxels (its water). `layoutFilePrims(file, given, h)` lays a file for a placement.
- **The water works'**: public/library/objects/props/water/ (📦 Objects › Props › Water works): `spout`, `hose-jet`,
  `sluice-gate` (its leaf, posts and latch), `reservoir` (a scene's own pond: walls, floor, yard, flume),
  `water-wheel` (piers, hidden axle, an overshot one's flume on trestles; the wheel itself drawn), `mill-race` (a
  wheel's own race), `tipping-trough`, `weir`, `lock`, `culvert` (and, since, `flume` and `cistern`: FEAT-325, made as layouts by hand); written by `git e0001b44:scripts/makeWaterStructures.mjs`
  (`--check`) from the old builders' shapes: the waterWorks scene's voxels the same, voxel for voxel
  (test/waterStructures.test.js).

## Trim and windows

FEAT-345, the AAA roadmap's step A13 ([the AAA plan](../../plans/history/AAA-plan.md#4-the-roadmap), §1.10). Code:
`src/render/buildingTrim.js`; numbers: `src/files/rules/buildingTrim.json`; tests: `test/skyAerialTrim.test.js`,
`test/trimDetail.test.js` (WP-TRIM2: gutters, downpipes, quoins, the cards, the reflection, the placed windows).

A building from its file is voxels (models/buildingFile.js): what is thinner than a voxel (12.5 cm in most scenes) is
lost or rounded, so a window was a hole with glass in it, a roof ended in a stair of tiles, and from outside the glass
showed only the sky's map. The trim is read back **from the world's voxels by rule**, so every voxel building has it
alike (the house generator's, the furnished house, the city's, the village's), with nothing baked into the files:

- **Windows** (`findPanes`): a flat run of glass voxels one or two thick across x or z, filling 60 % of its box, between
  0.3 m and 3.5 × 4 m (larger glass, a greenhouse or a shop's front, is left as it is); its outside the side open to the
  sky 0.8 m off the glass (the other side roofed: a room). The wall's face found along the jamb beside it; the wall's
  material the jamb's.
- **The trim** (`trimBoxes`): a sill under the opening, from the glass out 6 cm past the face and 5 cm past the sides
  (6 cm thick); a frame round the opening on the face (7 cm, 2.5 cm proud); a lintel over it on masonry (brick, stone,
  concrete: 12 cm high, 8 cm past the sides). Tinted by the wall's material (`colours`).
- **Seams** (FEAT-366, `paneSeams`): the trim's members and the wall's face round the opening (four pieces, 30 cm past
  the trim) as pieces for the edge decals' seams ([edge decals](../rendering/materials.md#edge-decals)): a grime line where
  a frame or a lintel stands on the wall, a joint where a jamb meets the head or the opening's reveal. Made once per kind
  of window (its wall's side, size, masonry or not) and moved to each; one mesh, faded by distance (the edge decals'
  tier: none on low and lowest).
- **Eaves** (`findEaves`): a roof voxel of tiles or shingles over air two deep, open out and down: a fascia board
  (20 × 2.5 cm) on its outer face (the eaves' edge and the verges of the overhang).
- **Gutters and downpipes** (`findGutters`, WP-TRIM2): the eaves in straight runs (one height, one way out, along one
  line of voxels) of at least 1.2 m, so a verge's steps get none: a gutter (11 × 9 cm) hung on each run's fascia, 4 cm
  under the roof's top; a downpipe at one end (both ends past 6 m), 15 cm in from it: the wall found within 1.5 m in
  under the eave, a square pipe (8 cm) 2 cm off its face down to the ground under it (at least 1.5 m long, else none) and
  a neck out to the gutter. Tinted dark grey (`gutters.colour`, `downpipes.colour`).
- **Quoins** (`findQuoins`, WP-TRIM2): a masonry wall's outside corner (brick, stone, concrete: a wall voxel with air out
  on both sides and between them, its column at least 3 m high, the sky open past it; a door's jamb is shorter): stone
  blocks 26 cm a course (2 cm between), alternately 42 and 24 cm along each face, 1.8 cm proud, tinted by the wall
  (`colours.*.quoin`).
- **The rooms behind the glass** (high and up): a quad just inside each window, the library's plaster with one named
  patch (`trim:interior`): a box room 2.5–4.5 m deep (by the window, seeded) drawn by the eye's ray through it (interior
  mapping, van Dongen 2008): its walls the library's plaster (tinted a little warmer or cooler a room), its floor the
  library's wood, its ceiling paler, a doorway in its back wall, darker towards the back. **Lit as by day through the
  window** (WP-ROOMS, `interior.light`): three's lights taken on the window's outside, its normal out, so the irradiance
  probe (render/probeGI.js) is looked up outside the glass in the street's light; the sky's and street's light let in
  (`sky` 0.7), the sun on the window (`sun` 0.35), under them a floor of the sky's colour times `floor` plus `min`,
  so a room is never black; by night a lamp in about a third of them. One quad per rectangle of the window's glass
  cells (`paneRects`, `roomCells`): a window's box can take in wall (an L, a band's joins: `fill` is 60 %), and no
  room is drawn there. *The fix (WP-ROOMS, 2026-12-30):* till then the quad's normal was turned into the room and the
  probe looked up a half spacing inside the building, where a solid or closed building holds no light: the probe's
  factor fell to its floor (0.12) with no sun and no other light, so on high a building of many windows (the harbour's
  terminal) drew nearly black where medium drew its blue-grey glass. Faded out (dithered) from 10 m to 6 m, so
  a furnished house's real rooms show near. The voxels' glass is opaque (the world's surface), so a voxel window's quad
  stands 1.2 cm **outside** its glass: it is that window's glass and room (till WP-TRIM2 it stood inside, hidden by the
  glass); a placed window's stands just inside, behind its own translucent pane.
- **Furniture cards** (WP-TRIM2, `interior.furniture`): in the same patch, up to two flat silhouettes standing across
  the room at 30–80 % of its depth (each in three rooms of four): a table, a standard lamp, a shelf, or a person (in about
  one card of five), drawn to a room 2.6 m high (the box's own height is the window's) in the library's wood darkened;
  the eye's ray stops at a card nearer than the room's wall, so they hide the back wall and each other.
- **The glass's reflection** (WP-TRIM2, `reflect`; `BOX_REFLECT_GLSL`): the sky's environment map (scene.environment,
  three's PMREM cube; without one the water's sky colour) sampled **box-projected**: the street before the window a box
  from the ground under it (`streetOf`: found in the voxels) out to the facing building (found along the window's
  outward line up to 30 m, with its top), the probe's eye 1.7 m over the ground in its middle. A reflected ray hits the
  street's floor (the map's lower half: the ground), the facing building's plane (tinted towards `facadeColour`) or,
  over its top, the sky far off: the horizon and the street sit where they are from every window, not at the same place
  in all of them. Fresnel from 4 % head on. In the rooms' patch for voxel windows (`aGlass`: ground, depth, top, on).
- **Placed windows** (sim/windows.js, library/models/window.json: hidden glass voxels drawn by render/windows.js with their own
  frame and panes): `findPanes` takes their glass (by the owner of a window in `w.windows`; other hidden glass, a
  church's or a train's, is left to its own object) and marks it `sim`: a sill and a lintel but no frame of ours, a
  room behind the pane (seen through it), and the pane's own glass material (`windows:20`) reflecting the street
  box-projected by the same GLSL, its window's street found by `streetOf` when it is built.

Drawn in three instanced draws (the library's stone: sills, lintels and quoins; its paint: frames, fascia, gutters and
downpipes; the rooms) with no new hand-made material and no program more: WP-TRIM2 added no draw and no program (the
gutters, pipes and quoins are instances of the two box draws; the cards and the reflection are in the rooms' program; the
placed windows' glass keeps its one program, `window-glass-v2`). Its shaders' growth: the rooms' program +0.4 KB vertex,
+3.1 KB fragment source; the placed windows' glass about +1.3 KB fragment. Built when the world is set and again when its shape changed (`geomVersion`, at most every 5 s, `rebuildS`:
a window blown out loses its trim). Tiers (`TIER_SECTIONS.buildingTrim`): the trim on low and up, the rooms on high and
up, nothing on the lowest. Costs (estimates): the scan a few ms when a world is built (one pass over its solids); a few
hundred to a few thousand boxes (a house ~60, the city ~10 000), two draws; the rooms one draw, ~40 ALU a pixel of glass.

Left: the trim does not fall or burn with its wall till it is rebuilt; the reflection is of the sky's map (the street and
the facing building tinted, not their image: the reflection probe's cube, render/reflections.js, is not bound to it); round
downpipes and a gutter's profile (boxes today); the browser's compile and the bench shots.

## Adding a model

A kind sized by its numbers is a **model file** of `shapes` (above): `public/library/models/myModel.json`, listed in that
folder's index.json and named by one line in src/models/index.js; no code. A model of code, the old way (none new: a
generator kept in code needs a stated reason, the user's rule 2026-12-30), is `src/models/myModel.js` registered in
`src/models/index.js`:

```js
export default {
  label: 'Bench',
  params: { length: { value: 1.6, min: 0.5, max: 4, step: 0.1, label: 'Length (m)' } },
  build(p, { h, rng }) {
    return {
      prims: [{ shape: 'box', min: [-p.length / 2, 0.4, -0.2], max: [p.length / 2, 0.45, 0.2], material: 'wood' }],
      ignite: { p: [0, 0.45, 0], radius: 0.2, power: 3000 }, // optional
      heaters: [], // optional: burners { pos, power, radius, height }
    };
  },
};
```

Materials live in `src/sim/materials.js`, with all properties documented at the top of that file. A model whose look
should be a library file (a building, prop or machine) keeps its voxels in code and draws the file over them
([PLAN3 GZ](../../plans/history/plan3-gr-hb.md#phase-gz--buildings-props-trees-and-machines-from-their-files-filesprops)); the
scenes that use it are files ([the scene file](places-and-zones.md#the-scene-file)). A model whose prims are fixed
for its parameters is better a file read by `primModel` ([above](#models-from-their-files-primmodel)); one shaped by
its numbers a [layout with parameters](#layouts-with-parameters-a-library-object-for-any-value).
