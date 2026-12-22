# The world: places, zones, models and terrain

How a world is laid out (places and zones), the scenes in it, the parameterised models and the terrain, objects made of objects, the temple, the sea colossus (a stone giant on a rock in the sea, the causeway out to it), the docks and the shipyard where the frigate lies (a quay, a slip with a hull on the stocks), the scene file format, the drone operations camp, the Port city world (a container terminal, a highway, a city) and the city itself: its layout, its buildings and their insides. The city's people and traffic are in [people-and-ai.md](people-and-ai.md#the-citys-life-residents-and-traffic).

## A world of places: boxes from afar, the scenery close up

The **carrier's world** (`carrier`, `places: true`) is a world of places, each a zone of its
own voxel size laid out by its `origin`, with a `label`. The lake house and its neighbours
(the old Garden by the tea house, Laundry on the line, Tea by the lake and Wind-driven grass
fire scenes):

| Place | Origin | Size | Voxels | Time |
|---|---|---|---|---|
| Lake house: tea on the veranda (the lake island) | 240, 1.8, 150 | 22 × 19 × 7 m | 10 cm | 1× |
| Washing line & barbecue (the lawn east of the island, across ~1 m of water) | 263, 3, 159 | 7 × 5 × 3 m | 5 cm | 15× |
| Meadow: grass fire (on the shore south of the lake island) | 258, 2.85, 170.5 | 24 × 14 × 9 m | 20 cm | 3× |
| Car fire by a house (the street, east of the meadow; the old Car fire next to a house) | 284, 2.9, 172 | 14 × 11 × 8 m | 15 cm | 10× |
| Garden on a dry day (the street, east of the garden; the old scene of that name) | 272, 2.85, 150 | 22 × 18 × 9 m | 20 cm | 10× |
| Oak, willow & pine: grass fire (east of the meadow; the old Oak, willow and pine in a grass fire) | 283, 2.85, 185 | 22 × 12 × 11 m | 20 cm | 4× |

The lake house and its garden share one weather (the garden's `weatherOf: 'lake'`): a mild
early-autumn afternoon (19 °C, 45 % humidity, 2.5 m/s, the lake open), so the wash can dry and
catch and the tea still steams; Weather › Presets › Cold snap (or `?scenario=winterTea`) freezes
the lake over. The meadow keeps the old grass fire's hot, dry, windy spell (28 °C, 25 %, 4 m/s).
The two street places keep their old scenes' weather too: the car fire 15 °C with 1.5 m/s of
wind blowing from the car onto the house, the dry garden 25 °C, 30 % humidity, 2 m/s; both are
neighbours of the lake house (group `lake`).
East of the meadow, the field of the oak, the willow and the pine keeps its old scene's weather (30 °C,
25 %, 3 m/s towards +x, lit on its west edge): the pine goes up in a crown fire, the willow drops
burning branches, the oak's limbs burn where they are (each tree an object of its kind, below).
Places inside or under another have no `origin` (the jet, the boats and the stand-ins do not go
by them) but a schematic `box` for the overview: below deck and the lower decks in the hull, the
catacombs under the church. Zoomed out, each place is
drawn as a box at its true location and size with its name over it (render/places.js); close
up, its scenery: the place you are in as its voxels, the other as its stand-in (its last state,
render/proxies.js). Click a box or its name and it becomes the place that runs, built the first
time; the others wait where they were. In Play (not walking or flying) bringing the camera close
to a neighbour (a place of the same `group` as the one you are in: the lake house, its garden,
its meadow) does the same; the ship, the islands and orbit are left to their hatches, boats and
the jet. Walking or flying, the world is its scenery (no boxes). A zone's `timeScale` applies
while you are there. Edit world lists the places at the top of the outliner (where each is:
outdoors, indoors, underground or sealed; its size; its voxels; a click goes there) and shows
their outlines and names all the time. Any zoned scene with `places: true` works this way.

## Zones: big scenes without simulating everything at once

The carrier scenario is split into five **zones**:

| Zone | Voxel size | Size | Cost per step |
|---|---|---|---|
| Flight deck (210 × 48 m, 16 jets) | 0.5 m | ~115k solids | ~55 ms |
| Below deck: corridors, mess, berthing, store room, server room | 0.2 m | ~70k solids | ~25 ms |
| The island | 0.4 m | ~20k solids | ~20 ms |
| The catacombs under the island | 0.2 m | ~56k solids | ~40 ms |
| The spaceship in orbit | 0.2 m | ~52k solids | ~35 ms |

Only the zone you are in is built and simulated. Each of the others is built the first time
you go there and is frozen while you are away. Fire, smoke and damage are kept when you come
back. You move between zones with **E**:

- the hatch next to the carrier's island leads below deck, and the ladder leads back up;
- the boat ladder at the stern takes you to the island's pier, and the boat there takes you back;
- the stone hut at the island's north shore has stairs down into the catacombs;
- the spaceship is reached only by flying (and docking).

The flight deck and the island lie in one sea, each at its own `origin`. Flying, you see the
zone under the jet in full, and the others as simple stand-ins: columns of the voxels' top
colours, or a placeholder hill for a zone not built yet. When you cross into the island's
area it becomes the zone that is simulated.

The **island** is a height field: sandy shores, grassy slopes, two hills with rocky tops, a
canal from the hills to the sea, and a pond on a terrace on the hillside. A plateau holds a
house and a campfire with dry grass around it. Only the top layers of the terrain are
voxels, which keeps it cheap. Objects can be put on any surface with `"y": "auto"`.

The **catacombs** belong to the island: the stairs down are in the north arm of the church
(the crypt), and they are built only when you first go down (the Catacombs scenario is the
same place, for going there directly). Off their east passage lies an **underground
church** (models/cryptChapel.js): benches, an altar under a cross, and on it the candles,
burning (in this scene they are drawn, each a small flame that lights the vault), with tall
candles on stands either side. The ship's **lower decks**, below the waterline, are the
carrier's too: a ladder down from the corridor below deck. The **campfire** burns on an islet
out on the reef (a second boat at the island's pier): a log-cabin fire lit from the kindling
in a stone ring on dry grass, its logs charring into embers, then ash. The **boats** at the
piers (the red one back, the blue one on: islet, island, lake island) are rowing boats
(`models/rowBoat.js`) afloat on the sea: walk up to one and press E (Shift+E: row it yourself).

**Scanned objects that burn and break** (models/statue.js, models/candelabra.js,
render/statue.js): photo-scanned models (CC0, Poly Haven) are simulated as voxels of their
material filling their shape, hidden, and the scan is drawn over them with every triangle
tied to its nearest voxel. A part blown off leaves the object and flies, tumbles and lies
as that piece of it (not a block); the rest stands or falls; it blackens with soot and
glows where it is hot, and molten (brass) it is gone. In the underground church: a gothic
statue (sandstone: a grenade within a metre wrecks it, at 1.5 m it chips) and brass
candelabra on the altar (each candlestick a column of brass voxels holding its weight in
metal; their candles burn with flames of ours, which go out when their part is gone).
The skulls in the ossuary walls are a real skull model (CC0, Khronos glTF samples),
reduced to 3,000 triangles (render/models/skull.bin).

**Ready-made assets are not kept in the repository**: the photo textures and the scanned
models are loaded from Poly Haven (and the Khronos samples) when a scene needs them
(render/assets.js); only what is made from them is kept (the reduced skull, a statue's
solid shape as voxel cells, in its library object's entry). Without a connection the scenes still work,
with plain surfaces and the objects shown as their voxels.

**Laundry on the line** (the *Washing line & barbecue* place of the tea house garden;
models/clothesline.js, render/laundry.js): the wash hangs on the lawn across the water from the
tea house's island on a mild, sunny autumn afternoon (19 °C, 45 % humidity, a light breeze),
nearly dry after a few hours: a sheet folded over
the line, towels, polyester shirts, jeans, a pillowcase, socks. Cotton holds a lot of water and
dries in the sun and the wind (a dead fuel's moisture, about half an hour from the machine; it
will not burn while it is wet: the model's Water setting); half a minute in a spark from the
barbecue lands at the foot of the sheet and catches once it is dry enough (sparks keep
landing for 20 s; it catches ~30 s in, and nine tenths of the wash are gone ~95 s in, at the
place's 15× time). Then the fire runs along the line; the shirts
shrink, melt and drip before they burn; garments burnt through at the top fall; the lawn
scorches under them. The cloth is drawn as cloth (folds, weave, stripes, seams, pegs),
swaying in the breeze, and tied to its voxels: it chars, glows and burns through to holes.

*What the cloth is, and what Inspect shows of it* (sim/cloth.js, render/pick.js): every
garment is real voxels – boxes of cotton or polyester one voxel thick whose density factor
makes them half a millimetre of cloth (thicker for towels and jeans), the pegged top row
anchored, all of them *hidden*. They carry the physics (water, heat, char, flames, falling
when the top burns through); the drawn cloth is only their picture, folded and swaying up
to ~0.2 m out of their plane at the hem. A click used to be tested against the voxel cubes
alone, and hidden voxels are not among them: the ray went through the sheet to the lawn, and
the inspector showed the grass, or nothing. Now the pick (the same one for every tool and the
editor) also raycasts the drawn cloth as it is drawn – sway, folds and holes – maps the
triangle hit to its voxel and that voxel to its garment. Inspect then shows the garment as a
whole (one voxel of a sheet says little): which garment and its cloth, its size and dry
mass, its water, mean / hottest / surface temperature, how much has burnt (charred, ash,
fallen off), the cloth left, whether it still hangs from its pegs, its heat release, its
voxels and the air cells round it, and the clicked voxel's own state. The same pick finds
the other things drawn over hidden voxels by a mesh of their own: the scanned statues,
candelabra and props, and trees (bark, leaves) and grass blades.

**More ready-made objects** (models/scannedProp.js: any CC0 Poly Haven model over voxels of
its material, holding its real weight): in the underground church a brass vase on the
altar and a tall gothic chair in the apse; in the garden a painted bench and a jerrycan;
on the flight deck two oil drums. They burn, char, melt and are thrown about with their
voxels, like the statue. (Poly Haven has no people: the guards are still our own figures.)

## Areas side by side: moving between them, and what is drawn next door (PLAN3 FS)

A world of places (the Port city's harbour, highway and city; the Fantasy world's isle places; the carrier's
lake house and its neighbours) is a set of zones laid out in one frame by their `origin`. An **area** here is
such a zone in the open: it has an `origin`, and is not a building's inside (`interior`, `indoor`) nor a place
under another (below deck, the catacombs: no origin). sim/areas.js holds the rules for them.

### How it worked before (the map)

- **Built**: each zone is built (sim/createSimulation.js) the first time it is needed (main.js `zoneSim`), from
  its description (`zoneDesc`: its world, objects, weather, exposure); a zone in the open the camera can see
  big enough (`updateProxies`: over 36 px) is built ahead in a worker (sim/prebuild.js, prebuild.worker.js: its
  world only, never simulated; at most 600 MB of them, the one not asked for longest let go), and taken as it is
  when you go there. Indoor children of the zone you are in (the HQ's corridor, a city's buildings near the
  camera: `interiorsNear`) are built ahead too (commits 903df07f, 30ece278), so a door opens at once. (Asked for
  through main.js `wantPlace`: a place's description made and measured once while it waits, then only its priority
  changed (sim/prebuild.js `rewant`); the indoor children loop leaves the city's building insides to
  `interiorsNear`: every one of them was asked for, its description made and serialised again, every second.)
- **Simulated**: only the zone you are in steps. Every other one built is frozen as it was left (`zoneSims`, its
  air solver's GPU memory released), never let go while the scene is loaded.
- **Drawn**: the zone you are in by the view's renderers (render/view.js `setWorld`: the world's surface, props,
  trees, people, water, lights). The others by render/proxies.js (a stand-in: columns of the top voxel's colour,
  ~0.8 m, or a placeholder box, hill or hull before its world is built) and render/scenery.js over it, by the
  place's size on the screen: level 1 (over ~38 px) its **coarse voxels** (cells of ~0.5–0.8 m coloured as their
  top voxel) and its objects (props, trees, parked vehicles, waterworks, boats); level 0 (over ~400 px: in
  practice only when the camera was nearly over it) its smooth surface, torches and doors; one place at a time.
  Never its people, its water's surface, its lights beyond torches. So the area next door, even across the road,
  was mostly coarse voxels: the user's complaint.
- **Crossing**: a zone's edge was a wall for the walk (walk/walk.js `blocked`: within 0.3 m of the box's side)
  and for a car (sim/cars.js `hardIn`: 'edge'); you went from one area to the next by a signpost, a hatch, a
  ladder or a boat (E: main.js `switchZone`, a jump to the other side's arrival point), or by clicking its box
  (`goToPlace`, the camera put on it). A train (`followTrain`) and the frigate (`followShip`) carried their cars,
  bodies and riders across; the jet (walk/flight.js `followZone`) changed zone under it once 1.5 m inside. Each
  change was `activateZone`: the next zone's simulation built if it was not (a stop of seconds without a
  prebuilt world), the view's renderers set to its world (the surface meshed again unless kept: render/quality.js
  keepPlaces), the camera kept in the world (keepView) or placed; the weather settings are the scene's (or the
  zone's own), its clock the scene's; what you carry, your health and air are the walk's and go with you. Lost on
  a change: nothing of the zone left (frozen), but what was in flight there (rounds, thrown things) stopped with it.

### What FS changed

The rules are sim/areas.js (tested in test/seamless.test.js), the budget one section of the quality table
(render/quality.js `areas`, read at run time through `LIVE.areas`):

| Tier | Drawn in full (nearest) | within | Stand-in past | Neighbours run within | at | Memory |
|---|---|---|---|---|---|---|
| ultra | 3 | 260 m | 2600 m | 120 m | 8 steps/s | 2400 MB |
| high | 2 | 180 m | 1800 m | 90 m | 5 steps/s | 1600 MB |
| medium (the laptop) | 1 | 120 m | 1200 m | 60 m | 2 steps/s | 1000 MB |
| low | 1 | 60 m | 800 m | — (parked) | — | 700 MB |
| lowest | 0 | — | 500 m | — | — | 450 MB |

- **Open edges.** The world that runs has `w.beyond` (main.js `areaBeyond`): past its edge, the area beside it, if it
  is built (ahead in the worker, or kept). The ground there (sim/ground.js `groundAt`, so the walk's floor, the
  wheels, the people), what is hard there (sim/cars.js `hardIn`) and the walk's edge (walk/walk.js `blocked`) are
  that area's, in this one's frame; one not built yet is asked for at once and the edge holds until it is. A gap of up
  to 6 m between two (the isle's places lie a metre or few apart) is bridged: the nearer one's edge carried on
  (`BRIDGE`).
- **Crossing.** Every frame after the walk's step (main.js `followBorder`): you on foot, or the car you drive, 5 cm past
  the border (in a gap: once nearer the other area) cross. The next area becomes the one that runs (`activateZone`,
  the camera kept where it is in the world); you are moved into its frame (`shiftPoint`: the same place in the world,
  your heading, your motion, what you carry, your air and health the walk's own); your car with you (`carryCar`: off
  the list of the area it leaves, its voxels cleared there, onto the next one's with its speed, spin, engine and the
  people in it; there it has no voxels and is drawn as its shaped body, render/cars.js `carried`, as the city's cars
  under the world's dynamics are). Its surface as the scenery drew it in full is taken by the view's as it is
  (render/worldSurface.js `adopt`), and the surface of the area you left is given to the scenery to draw it (no
  meshing again either way). Back over the border the same. Trains, the frigate and the jet keep their own carrying.
- **The weather and the time** are the scene's: an outdoor area without weather of its own uses the scene's settings
  (main.js `settingsOf`), the sky's clock and the weather's drift are the scene's (`drift`), so the light, the wind and
  the rain go on across the border. Each area's simulation keeps its own clock (`world.time`).
- **Drawn as if close** (render/scenery.js): the camera's distance to each area's box (level, 0 over it) ranks them; the
  nearest `full` within `fullNear` are drawn in full (their smooth textured surface, props, trees, torches and doors,
  the same renderers as where you are), however small on the screen; the size ladder as before beyond that; past
  `coarseFar` only the stand-in. The full look of the next area is built in the background a few ms a frame while you
  come up to it.
- **Near ones run** (main.js `runNeighbours`): a built neighbour within `simNear` steps at `simHz` (one step at a time,
  one area a frame, never on a frame already over its budget), so its fire, its people and its traffic go on while you
  look at it; the area you left keeps running at that rate while you are near its border. Farther ones are parked as
  they were left.
- **Memory** (main.js `trimAreas`, once a second): the worlds built ahead get 60 % of the tier's `memMB` (sim/prebuild.js
  `maxBytes`: 600 MB on medium, as before); of the areas left and parked farther than `dropFar`, the farthest are let go
  while the total is over it: their simulation disposed (built again from the scene if you go back: what happened there
  is lost), their drawing freed as its world goes (render/scenery.js drops an item whose world changed; its GPU
  resources through the renderers' own dispose, PLAN3 EA). Indoor places are not areas and are kept as before.
- `window.fire.areas` (stats: the crossings with their ms, the areas dropped, the neighbours' steps, the bytes held;
  `list()`, `beyond(x, z)`, `zoneSims`) is for measuring from the console or a test driver.

**Measured** (the Port city, harbour ↔ highway on foot, three times; medium, headless on the loaded laptop, a normal frame
50–66 ms): the crossing's own work 215, 191 and 152 ms (was 680 before the island group was sampled ahead and the
panels deferred; its surface taken as drawn on the second and third), the worst frame round it 333–533 ms: not yet the
wanted two frames (performance-and-rendering.md "Areas side by side" has what is left in it). Looking back from the
highway the harbour is drawn in full (its textured quay, the gate's canopy, the ship's side), not as voxels.

**Known** (as FS left it; FU, below, ramps the kerb, carries what flies, draws the neighbour's people, water and lights): the Port city's city stands a metre above the land and the highway (its streets one voxel over its ground
layer: models/portCoast.js CITY, rail/line.js), so the highway ends at a 1 m kerb into it on foot and by car; the
Fantasy isle's gaps are bridged in node (test/seamless.test.js), not yet walked in the browser. A neighbour's people,
its water's surface and its lights beyond torches are not drawn yet; rounds in flight stay in the area they were fired
in (it goes on running at the near rate while you are near it).

### What FU changed (branch `seamless2`)

- **The area you walk into is made ahead** (main.js `prepareNext` → render/view.js `prepareWorld`, while you are within
  40 m of its border, a few ms a frame, each part at least a step): its props (render/props.js `prepare`), its trees
  and grass (render/trees.js `make`/`prepare`), their programs compiled as this scene draws them, its sea's mesh and
  depth (render/ocean.js `prepare`, `geoFor`, `depthSteps`), the island group's heights and mesh
  (render/archipelago.js). The crossing's setWorld takes them as made. The area you leave keeps its trees, props and
  smoke points built (keepPlaces), so walking back is not a rebuild.
- **The crossing's frame** makes only the places' list (main.js `updateProxies(true, light)`: what to build ahead the
  next frame); the surface's shading memo is kept across worlds (render/worldSurface.js `memo`), its chunks hashed a
  share a frame (`findDirty`, `hashMs`). A place built again by an edit keeps its surface's meshes where its voxels
  are the same (render/worldSurface.js `carry`, PLAN3 GB; docs/engine/performance-and-rendering.md).
- **The area left is drawn without a long frame**: render/scenery.js builds its props a prop a step
  (props.js `setWorldSteps`), its trees and grass a tree or a patch a step.
- **A neighbour's life**, within the tier's budget (render/quality.js `areas`: `people`, `peopleFar`, `lights`; medium
  200 people within 120 m and 2 lights, ultra 600 / 260 m / 4, lowest none): render/scenery.js `neighbourLife` draws its
  people (`w.enemies`) as the far crowd's figures (render/crowdFigures.js), its ponds' and channels' water
  (render/waterSurface.js InlandWaterRenderer; the sea is the one sea round you) and asks the light rig for its nearest
  burning torches and fires (render/lightRig.js `requestLight`).
- **A neighbour's full surface comes in sooner**: a coarse chunk's samples are made coarse in the mesh worker
  (render/mesher.js `coarseSamples`), and 8 ms a frame (12 with room in the frame) are given to gathering them near it
  (was 4).
- **What flies over a border flies on** (sim/projectiles.js `carryFlying`): an arrow, bolt, grenade, stone, canister or
  rocket (sim/explosions.js `stepProjectiles`) or a tank's shell (sim/tankGun.js, its tracer a new shot from the edge)
  out over an open edge goes into the next area's list in its frame, with its motion, and is stepped there at the full
  rate (main.js `flyNeighbours`) whatever that area's own rate.
- **The Port city's kerb** (models/portCoast.js `CITY_RAMP`): the highway's last 10 m are a voxel (1 m) higher, level
  with the city's streets (the city keeps its level: the railway's stations are laid by it). On foot you go up a ramp
  of 12 shallow walk boxes before it (sim/walkBodies.js; models/portCoast.js `cityRampBoxes`, part of the coast's own
  window). At the wheel the step is driven as a slope (sim/cars.js `smoothGround`).

**Measured** (FU, same walk as FS, medium, headless on the loaded laptop): the crossing's own work 91, 81 and 60 ms
(was 334, 206, 227 the same day), the worst frame within 1.5 s 217, 400, 367 ms (was 600, 450, 316) against a 50–67 ms
frame. That is still not the wanted two frames: the frames just after the crossing carry the new area's first
simulation steps, GPU uploads and a shadow program compiled at once (PLAN3 FU, performance-and-rendering.md).
**Checked in the browser** (headless, medium): the harbour ↔ highway walk above; walked from the highway up the kerb's
ramp into the city (crossed); the Fantasy isle's village → frigate gap (3 m) walked across and back. The village →
island (2 m) and village → siege (6 m) gaps held: the areas beyond were not built ahead in the worker within 200 s, and
the edge holds until they are. A car over a border was not shown in the browser: the harbour's own car stops at the
terminal gate's barrier before the border, and the test driver's car (spawned without voxels, as the city's traffic)
took no throttle from it (it drives in node). Driving over a border is tested in node only (test/seamless.test.js: the
kerb's slope; FS's hand-over). portCity, fantasy, carrier, `?scenario=windowEntry` and `?scenario=dunes` load with no
page errors.

### What GF changed (branch `seamless3`)

- **Places are built ahead in the worker again.** sim/prebuild.worker.js had not loaded since 2026-11-19: ai/agents.js
  imported operator/animAdjust.js, which imports three, and a bare `three` has no import map in a worker; Prebuild fell
  back for good to building every place on the page's thread in idle callbacks (frames of 0.3–1.7 s while one was
  built; the Fantasy isle's island waited minutes, and its edge held). The sets' data is in operator/animSets.js
  (three-free); test/seamlessAhead.test.js walks the worker's imports for a bare one. A worker that fails is tried again
  a few times, and one not to be had now is waited for, instead of building on the page's thread for good.
- **Built ahead in the right order** (sim/prebuild.js): the area you are walking or driving up to (main.js
  `prepareNext`: the nearest to a point 3 m ahead of you, not to the camera; not one inside the area you are in) is
  asked for at `AHEAD` and may let go of the other areas near; an area near (within 40 m of the camera) is asked for
  urgently and may let go of places only seen; an area built and still near stays urgent (`touch`), so it is not let
  go for the next one near and built again; while one near waits for room no place only seen is built.
- **The area you go to made one that runs on the way** (main.js `prepareNext`, `runNeighbours`): once its view is made
  ahead it gets its simulation (createSimulation on the world built ahead) and its first step on a frame of its own,
  whatever the tier's near rate; no neighbour steps in the 2 s after a crossing. The stand-in of the area you are in is
  made ahead too (render/proxies.js `prepare`; the area walked into put aside, `stash`), and what the scene draws is
  taken for the sweep on the way (render/view.js `preSweep`; the sweep itself a few frames after the crossing).
- **Kept across a crossing** (render/cars.js the shaped cars' bodies per world, render/trains.js the line's units,
  render/grassFur.js the grass's grid per world and its meshes across worlds), the sea's depth made ahead used
  (render/ocean.js: setBathy threw it away), the weather's panel made again only for another weather, the menu's water
  summary once per world, a boat's draft by its params; a place left does not take the voyages back when it steps as
  a neighbour (voyage/voyages.js `idle`); the area left keeps its air on the GPU while it runs near.
- **Programs** (render/asyncCompile.js): a material drawn two ways waits for each way's program (its *current* program,
  the other way's, let it through and it was compiled at once, 160–240 ms); a disposed one waits as a new one; compiles
  are started 10 ms a flush. The post's precompile takes the passes' full-screen quads (the media march).
- **Cars over borders**: the rigid-body core's collider meets the area beside past an open edge (physics/vehicleCore.js
  `beyondSolid`; it was a wall, and a car driven into it had its engine killed: FU's "no throttle"); a car driven up to
  an area not built yet is braked short of it (walk/carDrive.js `holdEdge`). A car's voxels go with it
  (sim/areas.js `carryCar(…, { voxels: true })`: held aboard while it straddles the border, `landCarried` once all of it
  is over the next area, under an owner of that world's, w.carOwners).
- **Edges open from every area in its own frame** (main.js `edgesOf`): what flies out of a neighbour comes on into the
  area you are in.
- **A neighbour city's life** (render/scenery.js `neighbourLife`, render/cityLife.js `maxPeople`/`maxCars`): its
  residents out of doors and its traffic within the tier's `people` and `traffic` (render/quality.js `areas`), once it
  runs (world.city is made by createSimulation: a city only built ahead has none yet). A zone made to run from its
  description (main.js `zoneDesc`: crossed into, or run as a neighbour) carries the zone as createSimulation reads it,
  so it gets its city's life: a city driven into over a border had no residents and no traffic (its commuters are left
  out: the railway and the terminal are attached to the place that runs).
- **The island group keeps one material** (render/archipelago.js): made anew and the old one disposed at each crossing,
  its program was linked again at its first draw after it (90–120 ms); its heights and mesh are kept for the last three
  zones (walking back they were sampled again in the crossing's frame, 330–480 ms) and sampled 6 ms a frame within 20 m
  of the border.

## The carrier and its server room

The **carrier**: its flight deck is simulated over 210 × 48 m (a ship of ~250 m drawn round
it, render/hull.js: a flared hull narrowing to a raked stem under a broad bow, red
antifouling and a black boot-top, the angled landing deck overhanging to port, deck-edge
elevators, sponsons with catwalks and nets, the hull number). On deck: a deck park of 16
jets (two on the bow catapults, two on the waist catapults, rows along both sides of the bow
with their tails over the deck edge, and the "corral" aft of the island), the angled landing
deck's lines and its red-and-white foul line, four arresting wires, three numbered
helicopter spots aft to starboard, and the island (bridge, flight control, mast, radars).
Every jet is voxels (airframe, fuel tank, rockets): a fire or a blast on deck can spread
from one to the next.

The **server room** has a raised floor full of cables, rows of racks, a suspended ceiling,
and a locked glass door. A rack catches fire after 25 s (an electrical fault). Heat
detectors under the ceiling (the hottest gas within 3 m counts) release the **inert-gas system** at 57 °C. This floods the
room down to ~3 % oxygen and puts the fire out, but only if the door is shut. With the door
open (or the glass broken) the gas escapes and the fire keeps burning.

## Models and their parameters

| Model | Parameters |
|---|---|
| Tree | kind (any of the kinds below; older scenes' `deciduous` / `conifer` are oak / pine); height, trunk and crown radius, foliage density, foliage and wood moisture, main branches, seed |
| Oak, Weeping willow, Pine, Birch, Maple, Plane tree, Lombardy poplar, Spruce, Fir, Apple, Palm (`oakTree`, `willowTree`, ...: the palette's *Trees*) | each kind of tree as an object of its own, with its kind's defaults: height, crown and trunk radius, foliage density and moisture, wood moisture, main branches, dead lower branches (age), seed. A kind (models/treeKinds.js) is a parameter set for the procedural generator (models/tree.js): a leader to the top with whorled or spiralled laterals (excurrent: conifers, birch, poplar) or a bole breaking up into limbs (decurrent: maple, plane, apple), branches per order, branching and divergence (phyllotaxis) angle, length and radius ratios, gravitropism (up or drooping), the crown's shape, leaves or needles, the wood. Oak (heavy forking limbs, leaf clusters), weeping willow (arching limbs, hanging whips) and pine (whorls, needle clusters, dead lower branches) keep their own forms; a palm has a leaning stem, arching fronds and a skirt of dead ones. The branch structure comes from the seed. Kinds share the tree woods by how they burn: oak (dense, limbs burn in place: oak, maple, plane, apple), willow (soft, burnt branches snap and fall: willow, birch, poplar), pine (resinous, needles carry a crown fire: pine, spruce, fir). `oakTree` with its defaults is exactly `tree` with `species: 'oak'` and the same parameters (and so on) |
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
| Aircraft carrier | an object of objects: the flight deck's params, and in it its 16 jets, the flight of four overhead, a tow tractor, gas bottles and drums, and the places *Below deck* (with *Lower decks* in it). See *Objects of objects* below |
| Carrier flight deck | length, width, deck height, waterline, where the hatch leads (`hatchTo`). Hull at sea, deck markings, the island with a glazed bridge and door, a hatch below deck |
| Group | nothing of its own: the objects in it, moved and turned as one |
| Place | a room of its own (a zone) inside an object or a world: its world (size, voxels), view and objects |
| Jet fighter | paint, fuel (a pressure vessel of jet fuel), rockets. Aluminium airframe, glass canopy, rubber tyres. Flyable |
| Island | size, sea level, main hill height, plateau height, canal, pond, which zones the catacomb stairs and the boat lead to, waterfall (where, which way its river runs, height, width, river width, flow), seed. Its boats at the pier are rowing boats (below) |
| Rowing boat | length, beam, depth, hull of wood planks / aluminium / GRP, hull, inside and stripe colours, thwarts, oars, people aboard (80 kg each on the thwarts), load on the floorboards, buoyancy tanks, the water (auto: the sea, or fresh on a pond), the place it takes you to and where you step ashore coming back, moored (and its line's length; off: it drifts), its kind (rowing boat, outboard dinghy, sailing dinghy, canoe: also the models *Motor boat*, *Sailing dinghy*, *Canoe*), the transom's width, the motor and its power, the sail's area. Floats by Archimedes (`sim/buoyancy.js`): put its origin at the water's level; its hidden voxels burn as their material does, and are drawn afloat in their pose (`render/floats.js`) |
| Water mill | house size, wall height, wheel radius, width, paddles and their depth, axle height, race wall, millstones grinding (a load) |
| Volcano | base radius, height, crater radius, how close a moving dragon must come to wake it, how long it erupts, lava rate, seed. A basalt cone with a crater, a vent and old lava ridges |
| Terrain | width, depth, base ground thickness, base surface, grass moisture, tall grass, water / lava level and snow depth (for a base of those), border slope, ground under the surface (the rest hollow), seed, and its **areas** (see *Terrain* below) |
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
| River patrol base (`riverCamp`) | its ground over the water, tents (0–4), canvas moisture, the jetty (where, how far out, its deck), the footbridge on piles (from, to, its deck at each end and over the middle, its width). Tents, a fire ring, sandbags, a jetty, a footbridge to the far bank: the great forest's patrol base (*River patrols*, [people-and-ai.md](people-and-ai.md#river-patrols-day-trips-a-patrol-dog-a-boat-on-patrol)) |
| Sea life (`seaLife`) | its area (width, depth), its water's kind (reef, coast, harbour, river mouth), how much, sharks (whether they hunt, their hunger), fish schools and fish in a school, octopuses, coral and kelp per 100 m², dolphin pods and dolphins in a pod, humpback whales, how far out past the area they roam, seed. Laid out on the real bed when the world is built ([weather-sky-water.md](weather-sky-water.md#sea-life); the dolphins and whales: [walk-through-and-creatures.md](walk-through-and-creatures.md#dolphins-and-whales)) |
| (Reef coast: no model now) | the Reef scene's warm coast is a terrain with a painted reef (models/reef.js `reefTerrain`: land, a beach, an area of character *Reef* in the shallows, deep water beyond; PLAN3 HG). A reef is painted with the Terrain mode's 🪸 Reef brush or a *Reef* area, under water only, and brings its sea life ([editor-and-tools.md](editor-and-tools.md#a-reef-painted-under-water-plan3-hg)) |
| Sea colossus (`seaColossus`) | the sea's level and depth, the rock's radius, the ledge's height over the sea, the giant's scale, its torch burning. A stone giant on a rock in the sea: the rock (barnacles and weed at the waterline), a dressed pedestal, a landing and steps up to the ledge at its feet; the giant (sandstone: it cracks and spalls) with its torch raised (a beacon) and a sword (the Fantasy world's *Sea colossus*) |
| Rocky coast (`seaRocks`) | its length along the shore and from the land to the sea, the sea's level, the land and beach, deep water and how the bed falls away; a sea stack (where, its radius, its height over the sea), a breakwater (where, its length, thickness, crest over the sea), a causeway from the beach to the stack (its top over the sea), seed. What the waves break on: the Sea spray scene ([weather-sky-water.md](weather-sky-water.md#waves-breaking-on-what-stands-in-the-sea-and-their-spray)) |
| Furniture piece (`furniturePiece`) | its kind (a sofa, an armchair, a chair, tables, lamps, a bookshelf, a vase, a plant, a TV, a bed, pots, plates…), its colour, a chair's kind, its width, seed (its books), a lamp on. One piece as a rigid body that falls, tips, breaks and burns ([physics-and-sound.md](physics-and-sound.md#furniture-as-bodies-simfurniturejs-plan2-k)) |
| Furnished house (`furnishedHouse`) | furnished, books on the shelves, lamps on, seed. A two-storey house with ~170 pieces of furniture as bodies (the *furnishedHouse* scene) |
| Imported model (`imported`) | the library model's id, its scale. A model from a real 3D file, voxels of its parts' materials under its mesh ([editor-and-tools.md](editor-and-tools.md#models-from-real-3d-files-the-model-library)) |
| Causeway (`causeway`) | length, width, the sea's level, its top over the still sea, every so many blocks a dry one, posts along its side, seed. Stone blocks out through the sea, awash |
| Waystone (`waystone`) | height, its fire burning, a place it takes you to (a portal, as a signpost's), whether you come ashore there, which way you face. A carved standing stone with a fire on it |

Models are made of simple shapes (box, cylinder, capsule, sphere, ellipsoid, cone, gable
roof) in their own frame. These are voxelised at any position, rotation and resolution.
Each shape has a material, optional fill probability (foliage, grass), moisture, colour
and an **effective density**. The density lets a 15 cm voxel stand for a 1.5 mm car
panel, a 6 mm glass pane or a 24 mm roof tile with the right mass, heat capacity and
fuel, so results do not depend on the voxel size.

### Terrain

`terrain` (`models/terrain.js`, edited with `editor/terrainPanel.js`) is the ground of a place:
a bed of ground `base` metres thick over the world's ground layer, of one surface, and on it a
list of **areas** in `params.areas`, saved with the scene like any parameter:

```jsonc
{ "type": "terrain", "x": 15, "z": 15, "params": { "width": 30, "depth": 30, "base": 1, "surface": "grass",
  "areas": [
    { "name": "Hill", "shape": "ellipse", "x": -6, "z": -5, "width": 12, "depth": 9, "rotation": 0,
      "height": 3, "mode": "add", "slope": 4.5, "profile": "smooth", "noise": 0.3, "surface": "grass" },
    { "name": "Pond", "shape": "ellipse", "x": 6, "z": 5, "width": 7.5, "depth": 5.5,
      "height": -1.2, "slope": 2, "surface": "water", "level": -0.2 },
    { "name": "Lava field", "shape": "polygon", "x": 0, "z": 8, "points": [[-3, -2], [3, -2], [0, 3]],
      "height": -0.6, "slope": 0.5, "surface": "lava", "level": -0.2 }
  ] } }
```

- **Footprint**: `rectangle` (width × depth), `ellipse` (across x and z), `polygon` (`points`,
  [x, z] in metres in the area's frame); `x`, `z` in the terrain's frame (from its centre),
  `rotation` in degrees.
- **Height**: `height` metres; `mode` `add` raises a hill or a plateau (+) or digs a pit or a lake
  bed (−) on the ground as the areas before left it, `level` flattens the ground at `height` above
  the base (a terrace, a pad). The flanks lie inside the footprint: `slope` metres wide (0: a
  cliff), `profile` smooth, linear or dome; `noise` metres of roughness. A pit goes down to the
  world's ground layer at most.
- **Surface**: `grass` (a turf of grass on soil; `moisture` dry < 0.15 kg/kg, green > 0.6; `tall`
  metres of tall grass over it: real grass fuel, a fire runs over it, and its blades are drawn),
  `soil`, `mud`, `sand`, `gravel`, `rock`, `volcanic` (basalt), `ash` (volcanic ash and cinders on
  basalt), `snow` (`snow` metres of the snow field, `sim/snow.js`, on frozen soil: it lies,
  settles, is trodden and melts like snow that fell), `water` (a mud bed filled with water to
  `level` metres above the base: a lake, a pond), `lava` (a basalt bed filled to its level with
  molten basalt at 1180 °C: it glows, flows, sets what it touches alight and crusts over as it
  cools), or `keep` (only the height changes).
- **Stacking**: areas apply in their order; heights add up (or level what is there), the last
  surface covering a spot wins. `enabled: false` leaves one out.
- **More grounds** (PLAN3 CW): `whiteSand` (coral sand), `blackSand` (volcanic, on basalt),
  `pebbles` (shingle: granular, laid unanchored, loose), `desert` (desert sand with `dunes` metres
  of transverse dunes built by the wind towards `duneDir`°: a gentle windward rise, a steep lee),
  `beach` (sand falling `beachDrop` metres across its depth to its +z side, water to its `level`),
  under water `seagrass` (blades on sand), `kelp` (stipes on rock up to 40 cm under the surface, a
  column in eight), `coral` (a reef of coral in five colours, coral heads on it), `seaweed` (low
  weed on rock), `hotSpring` (a sinter rim, water at 70 °C held hot), `glacier` (glacier ice under
  snow that never melts), `hotGround` (steaming tephra on basalt at 160 °C). Each is a material of its
  own (sim/materials.js: whiteSand, blackSand, desertSand, pebbles, coral, seaweed, kelp, seagrass,
  glacierIce, sinter; appended, so older ids keep their meaning) with its look (render/pbr.js) and its
  behaviour: the sands blow by their grain (sim/sand.js `SANDS`: Bagnold's threshold ∝ √((ρs − ρ) d):
  the desert's at the least wind, the black basalt grains at the most; a drift is laid in its own
  sand), pebbles are loose, coral is hard and brittle, the sea plants do not burn, the sands, pebbles,
  coral and sinter count as ground for wheels, blasts, crushing and the take-over.
- **Character** (`character`, PLAN3 CW, models/terrainCharacter.js), applied after the areas and the
  brushes (the brushes' painted cells are left as painted):
  - `volcanic`: a heat field over it (`heat` °C the hottest, in patches ~4 m across, falling to its
    edge with its slope): ≥ 1050 °C the ground sinks into a pool of lava (molten basalt, held molten),
    ≥ 250 °C bare basalt, cooler ash and cinders and black sand; `vents` steam vents per 100 m² where
    it is over 80 °C. The ground is laid at its heat and held there (sim/geothermal.js below); no
    volcano object is needed.
  - `eternalSnow`: above the snow line (`snowLine` m over the base, ragged by ± 40 cm) snow `snow`
    m deep that never melts below that depth (world.snowKeep0 → the snow field's `keep`, sim/snow.js);
    `glacier` m higher, glacier ice under it.
  - `boulders`: `boulders` per 100 m² (models/boulder.js), sizes round `boulderSize` spread by
    `boulderSpread` (a heavy tail of big ones), scattered when the scene is built (voxelizer.js
    expandVegetation).
- **Generated vegetation stays as it was when the scene is edited** (PLAN3 GB): the trees, shrubs and boulders
  expandVegetation scatters come after the scene's own objects; each is seeded (its shape, a crown's leaf fill) by
  its place among them (`seedAt`), not by its index after the objects. By that index, an object placed or deleted
  re-rolled every tree of the forests and the world surface was meshed again almost whole (a group placed in
  rescueTeam: 508 of its 784 chunks). BAKE_VERSION 2.
- **Geothermal** (sim/geothermal.js, the terrain's `geothermal` built into world.geothermal, one set per
  terrain): vents (~30 kW and 10 g/s of steam each into the air), hot ground in ~2 m tiles (its top
  three voxels held at their heat: it melts snow on it, rain does not cool it; ~8 W/m²K into the air),
  hot springs (their water held at 70 °C, ~1.5 kW/m² and 0.6 g/s/m² of steam into the air), lava pools
  (held at 1180 °C, molten). A vent or a spring keeps its air block awake.

It is a height field voxelised as columns (the voxelizer's `columns` shape): under the hills only
a shell of ground (`shell` metres; the rest hollow, as the island's), down at least to the
lowest neighbour's top so no gap shows at a step. Objects on it stand on its surface with y
*auto*. Burning at start lights its grass nearest its centre. Two ground materials came with it:
**mud** (wet soil: heavy, ~2.2 kJ/(kg·K), it holds water) and **tephra** (volcanic ash and
cinders: porous basalt, ~1.1 t/m³, insulating, it melts as basalt does; drawn as loose dark cinders on the
ground's smooth field, render/pbr.js gravel with its own colour, `TINT_OF_SIM`: as the fire's pale ash, no
ground layer, its terraces stood as grey slabs round a volcanic area, PLAN3 FO).

**A taken-over ground** (the Terrain mode's *Take over this ground*, models/groundTakeover.js; see
[editor-and-tools.md](editor-and-tools.md#terrain-the-ground-from-above)): a terrain with a
`params.heightmap` (models/terrainHeightmap.js) holds the ground a scene built in code laid:

```jsonc
"heightmap": { "cell": 0.25, "nx": 212, "nz": 124, "x0": -26.5, "z0": -15.5,
  "top": "4,0*20,1,…", "depth": "6*30,…", "s": "0*12,2*40,…", "fl": "0*26288",
  "palette": [{ "surface": "grass", "top": "grass", "moisture": 0.2, "layers": [
    { "m": "grass", "n": 1, "color": [0.32, 0.42, 0.2], "v": 0.06 },
    { "m": "soil", "n": 0, "color": [0.3, 0.24, 0.16], "v": 0.06 }] }, …] }
```

Per node (`cell` metres apart from `x0`, `z0` in the terrain's frame, on the voxel columns'
centres): `top` the ground's top in cells (saved as the step from its left neighbour), `depth` how
deep its column goes, `s` its kind of ground (1 + its palette entry; 0: no ground there: a
building's footprint, the sea), `fl` the water standing on it (cells); each run-length coded text. A palette entry's `layers` run
from the top down (`n` cells thick; the last, `n` 0, to the column's bottom), each with the colour
and colour variation the generator gave it (read back from the voxels' tints).
The terrain's field starts from it (no ground where it has none) instead of the flat bed; its areas
and brush layer apply over it as on any terrain, and a cell an area or a brush paints takes that
surface's own materials. Its columns go as deep as the generator's did where the ground is as it
was (else the usual shell, down to the lowest neighbour with ground), and are laid into empty cells
only. The scene builds it after its other objects (models/voxelizer.js: they stand where they
stood), the generator's ground stripped first by the same rule that sampled it, and before the
vegetation its areas and brushes planted. Between nodes (built at another voxel size) the heights
are bilinear.

### The forest floor: ground cover and webs in the trees

Any vegetation setting (an area's of a terrain, a `vegetation` patch, the Terrain mode's 🌲 Plant
brush; models/vegetation.js) can also put down **ground cover** and **webs**, each by its own
density, in any mix:

| Field | What |
|---|---|
| `mushrooms` | clusters a m² (where they suit, below); `mushroomKind` `mixed` (each where it grows) or one of fly agaric, porcini, chanterelle, honey fungus, fairy-ring champignon, bracket |
| `grassTufts` | tufts a m²: tussocks (some blades dead and straw), seed heads (nodding panicles on culms), sedge (broad arching blades, a brown spike), blue fescue |
| `flowers` with `flowerColor: 'wildflowers'` | daisies, poppies, cornflowers, buttercups, bluebells, clover, foxgloves (the other colours are the old flower bed) |
| `deadWood` | fallen logs and stumps a 100 m² (model `deadWood`, editor group *Nature*: dry, rotting wood, mossy by its `decay`; it burns) |
| `webs` | spider webs a 100 m², hung in the setting's trees and shrubs |
| `ecology` | 0..1: how strictly each keeps to where it grows (0: wherever its candidate fell) |

The scatter makes one hidden `groundCover` object of candidates (x, z, kind of plant, seed) and
fairy rings; once the scene is built (models/voxelizer.js buildScene → `placeGroundCover`,
sim/groundCover.js) each is kept by its **ecology**:

- **Shade**: per ground column, how much crown is over it (its leaf and needle voxels, blurred over
  ~1.5 m: 1 − e^(−metres of crown / 1.2)), and how much of it is a conifer's.
- **Mushrooms** keep to the damp shade (kept with 0.12 + 1.15 × shade), to the dead wood and its
  edge: on a log or stump honey fungus in clusters or brackets on its side (the side where the
  ground falls away), beside it honey fungus or chanterelles; under conifers fly agaric and porcini,
  under broadleaves chanterelles and porcini; out in the open the champignon, and the fairy rings
  (one in ~150 m², 0.8–2.4 m across, a mushroom every ~22 cm with gaps) only where it is open. Each
  kept candidate is a cluster (fly agaric 1–3, porcini 1–2, chanterelle 2–5, honey 4–9), a quarter
  of them young buttons.
- **Flowers** keep to the sun ((1 − shade)^2.2), bluebells and foxgloves to the half-shade at a
  wood's edge; they grow in drifts of one to three.
- **Grass** thins in the shade (1.05 − 1.1 × shade), sedge where it is shadier, tussocks and seed
  heads in the open.
- Not on rock, sand, water or a tree; all stand on the ground column's top.

`world.mushrooms`, `world.grassTufts` ([{ p, k, s, yaw, wilt, gone }]) and `world.flowers` (with a
kind `k`). Each heat step (a quarter of them in turn) what stands in air over 55 °C wilts (`wilt`
0..1: it droops and browns), over 200 °C it burns (`gone`); the flowers of a colour too.

**Drawn** (render/groundCover.js, the meshes their files': figure.glb beside nature/plants/mushrooms, grass-tufts and
flower-bed, render/coverFigures.js, FEAT-200): each kind one
instanced mesh of a small detailed model at its real size, its colours in its vertices (the fly
agaric's red cap flecked with white warts, white gills, its ring and bulb; the porcini's brown bun
and netted stem; the chanterelle's wavy apricot funnel; the bracket's bands), so a forest floor is
at most 17 draw calls (only the kinds near). Culled by distance: 8 m cells, refilled when the
camera has moved 1.5 m (mushrooms to 30 m, grass 40 m, flowers 45 m, the last 15 % shrinking
away); grass and flowers move in the trees' wind.

**Webs in the trees** (`placeForestWebs`): an orb web (a cobweb tangle sometimes near the ground)
by a branch, a trunk or a shrub's stems of a tree in the setting's box, its hub 0.15–2.9 m over the
tree's foot (where you walk into it), its plane upright through the branch it hangs from. It is
anchored on the branches as they are drawn (the trees' skeletons, not their voxels), the ground,
a log or a stone: rays in its plane, as sim/webs.js does on voxels, three anchors or more round
it; its hub clear of every branch, none on top of another. A garden spider sits at the hub of four
in ten. Otherwise these are the webs of [Spider webs](fire-and-air.md): they sway in the air, bead
with dew, burn in hot gas and tear when someone walks through them (sim/undergrowth.js
brushThrough, for the player and every walker). `bigWeb({ p, n, radius })` (sim/groundCover.js)
makes a web of any size (a giant spider's) for `world.webs`.

In the Fantasy world: the forest in the fog valley has a fallen pine and a stump, mushrooms in the
needles and on the dead wood, grass tufts and webs in the pines' dead lower branches, beaded in the
fog; the great forest's bands have dead wood, mushrooms, grass tufts and webs (wildflowers in the
broadleaf woods' clearings, grass up on the alpine meadow).

### Trees close up (PLAN3 FJ)

Try it: `?project=oldWood` (*The old wood*; `&walk=1` starts you at the ancient oak). A tree has one
level-of-detail ladder, by its distance from the eye and the tier (render/quality.js
`TIER_SECTIONS.treeDetail`; sim/treeDetail.js `rungOf`):

| Rung | Within | What |
|---|---|---|
| far | past `bark` m | the tree as it always was: its family's bark, its leaf cards |
| mid | `bark` m (70 / 50 / 32 / 16 / 0, ultra … lowest), fading in over the outer third | its kind's own bark, moss, lichen and the rain's wet, in the trees' own material (render/barkLook.js) |
| close | `close` m (30 / 22 / 14 / 8 / 0), the nearest `trees` (28 / 16 / 8 / 4 / 0) trees and pieces of dead wood | what grows and lives on it (render/treeDetail.js; the ants and beetles: sim/insects.js) |

- **The bark of each kind** (`barkOf(kind)`, `BARK_LOOKS`): furrowed (oak, ancient oak, willow),
  smooth (beech, kapok, fig: a silver-grey skin, fine wrinkles across it, dark eyes), peeling (birch:
  white paper, dark lenticels, strips curling off over a tan underlayer, the foot dark and rough),
  plated (pine, larch: dark seams, orange higher up the stem), scaly (spruce, fir, juniper), flaking
  (plane: patches of olive, cream and tan), ridged (maple, apple, poplar), fibrous (palms: the
  family's own). The look is a chunk in the bark's shader (`BARK_LOOK_GLSL`, after the material
  library's surface and before the fire's char), chosen by a uniform, so every bark still shares one
  program; a look with a texture of its own (`barkPbr`) makes the trees of that kind in a 64 m cell a
  batch of their own (`barkKey`: a beech no longer shares the oaks' draw). Past `bark` m the chunk
  is skipped whole.
- **Moss, lichen, wet**: moss on the side facing north (-z: sim/clock.js has +z south) and on the
  boughs' tops, thicker low down, by the kind (`moss`) and the air's humidity; an algae film round
  it; lichen in crusts, grey-green, yellow on the lit side. The rain is the material library's
  wetness (render/materials.js `MAT_GLOBAL.uMatWx`, the same every made surface takes): dark and
  shining, more on the side the wind drives it onto (`barkWeather`: against sim/wind.js `windDir`)
  and on what faces up, in streaks down the stem; none when it freezes.
- **What grows on a tree** (`treeGrowth(t, w)`): made once, when the tree first comes into reach,
  from its own seed (`treeSeed`: models/tree.js's seed, its kind, where it stands), its kind's bark
  and its age (its height against its kind's full height), so it is the same tree every time: roots
  flaring into the ground (the trunk's own bark material); bracket fungi in tiers on old and dead
  wood (banded shelves on the broadleaves, a pale hoof on a birch, a red-belted conk on a conifer)
  and honey fungus round the foot (autumn mostly); a climber, ivy (evergreen) or a creeper (crimson
  in autumn, bare in winter: `climberSeason`); moss cushions on the north side; lichen rosettes;
  mistletoe in the crown (apple, poplar, maple); resin on a conifer; rarely a wasp nest; the fallen
  leaves at a broadleaf's foot (`litterSeason`: autumn); an ants' trail and beetles.
- **Dead wood** (models/deadWood.js; `w.deadWood`, `deadWoodGrowth`): a stump, a log and a snag (a
  `stump` some metres long) carry brackets on their damp side, moss cushions and beetles.
- **Saying what a tree carries**: a `treeGrowth` object (models/treeGrowth.js, *Tree growth*) put
  within 1.5 m of a tree's foot: `ivy`, `climber` (ivy | creeper), `fungi`, `moss`, `lichen`,
  `mistletoe`, `resin`, `nest`, `ants`, `beetles` (-1: by the tree's seed; 0 none; up to 1) and
  `dead` (a dying tree: fungi and beetles as on dead wood). It has no voxels.
- **Drawing** (render/treeDetail.js `TreeDetailRenderer`): instances in a few pools shared by every
  tree in reach (roots a bark kind, three kinds of bracket, mushrooms, stems, leaves, moss, lichen,
  mistletoe, resin, nests), each culled by `cullDynamic`; the materials are the library's
  (render/materials.js `mat`). A tree coming into reach grows its things in over the outer quarter
  of `close` (`closeSet`: a fade in eighths); the pools are filled again only when the set of
  trees, a fade, the season or a tree's char changes. `ivy` (4500 / 3000 / 1600 / 500) caps a
  tree's climber leaves, `litter` its fallen leaves; `shadows` (ultra, high): the roots, brackets
  and mistletoe cast.
- **Fire and felling**: nothing here touches the tree's voxels (the fire reads those as before; a
  marker makes none). A tree that is felled or has fallen has no growths; as its bole chars the
  soft things shrivel and go and the fungi blacken; the bark's look gives way to the char.
- To measure against: `TREE_DETAIL_SWITCH.on = false` (sim/treeDetail.js), then `setBarkTier(name)` and
  `view.trees.setWorld(world)`: the trees as they were (no look, no growths, no ants, the old batches).
  `?treeDetail=0` sets it at load (it did not take with `?project=…` in the one load that tried it).

Tests: test/treeDetail.test.js.

### Objects of objects

Any object can hold objects (`models/composite.js`): its `children`, each placed in its frame
(x, z and a numeric y in metres from the parent's origin; its turn and tilts on top of the
parent's), so they move and turn with it, and each stays an object of its own: its own params,
voxels, animations (the jets fly, the rig opens them), selectable and editable. They are numbered
depth first (a parent, then what is in it): the voxels' owner, `world.origins` and
`world.objectTree` (each one's record in the world and its pose).

A child of type `place` is a place: a world of its own (its `world`, `view`, `indoor`…) with its
own `objects`, which may hold places again. `liftPlaces` (run on every scenario, on
`cloneScene` and when a scene loads) makes each place a zone of the scene: `scene.zones[key]`
is the place object itself (editing the zone edits the object), with its schematic `box` where
it lies in the world and `within`: the place it is in (a portal `to: '..'` leads there). A
scene of one world with a place put in it becomes a world of places (its world the zone
`main`). `boxTurned` marks a place whose frame is turned in the one it is in (its parent, or
itself, turned or tilted): its box, square to the world, is not its outline there.

**The place round an indoor place** (main.js `updateProxies`, scenarios.js `surroundingsOf`):
inside a building in the open (the HQ corridor in the camp) the place it is `within` is drawn
round it as the places beside one in the open are (render/proxies.js, render/scenery.js, from its
world built or built ahead), placed by the indoor place's `box`; the building that holds it is cut
away over that box from its floor up (render/scenery.js `setCut`: clipping planes on the materials
only the scenery and the stand-ins draw with, so the HQ's shell, roof, units and mast are not
drawn over the corridor), and its ground is that place's sea out to the horizon (render/view.js
`setSurround`) instead of a plain floor. Nothing is drawn round it until that world is there (its
placeholder hill would stand over it); from inside, the other places in the open are not built
ahead for it. In Edit (zoomed out the corridor reads inside the camp) and in Play (through its
windows and its door; main.js `SURROUND.play`).
Measured (headless Edge, SwiftShader, the camp at its coarse level): at eye height in the corridor
48 → 64 draw calls, 125 k → 323 k triangles; zoomed out over it 43 → 94 calls, 141 k → 352 k; the camp
is drawn within the tier's areas budget as any neighbour in the open is (render/scenery.js schedule).
Not round: a place with a
hand-placed schematic box and no `within` (the catacombs under the church), a turned one
(`boxTurned`: some of the city's building insides), one within an indoor place (the lower decks),
one within a ship afloat (below deck: the carrier's hull is one mesh round its slice that would
close over it, and the ship heels and settles), or one whose `view.surroundings` is `false`. The
city's building insides that are not turned have the city round them.

The **aircraft carrier** (`carrier`, `models/carrier.js`) is one: the hull and flight deck, and
in it the 16 jets, the flight of four, a tow tractor, gas bottles and drums, and **Below deck**
(a place: corridors, server room, guards) with the **Lower decks** in it (a place again). The
carrier scenario is built from it (the deck zone holds one object; below deck and the lower
decks are its places). Put it into any world from *+ Add › Places › Aircraft carrier*: it comes
with all of it, its places named apart from any already there (`below2`, … and its hatch and
ladders pointing at them).

In **Edit world** the outliner shows the objects as a tree (what is in an object under it,
indented; a place in it as ⌂, a click goes there). The gizmo moves and turns the selected object
with all that is in it; a child picked in the view or the list is moved on its own, in its
parent's frame (its X, Z and height in the properties are in that frame). *⇥ Into the one
above* puts the selected object into the object above it in the list, *⇤ Out* takes it out
(both keep it where it is in the world); in *+ Add*, *Put it inside …* places the new object
into the selected one; Duplicate and Delete take what is in an object along. A *Group* (nothing
of its own) moves things as one; a *Place* adds a room of its own to an object or a world.

### Adding a model

Create `src/models/myModel.js` and register it in `src/models/index.js`:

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

Materials live in `src/sim/materials.js`, with all properties documented at the top of
that file.

## The temple: an object of objects (models/temple.js)

The temple's shell (podium, walls, doors, columns, roof, altar) is its own model; what is in it
are the existing objects, as its children (`templeObject(params, at)`): candles on the altar and
in the wall niches (models/candle.js), candelabras either side of the altar and down the nave
(models/candelabra.js), braziers inside the great door (models/brazier.js, a reusable object: its shape the file
props/lights/bronze-brazier, its legs and bowl laid for its height and radius, its fire at the file's heater point), spider webs in the corners and across the back openings (models/spiderWeb.js). Any of
them can be moved, removed or changed in the editor like any other object.

## The sea colossus (the Fantasy world)

Off the great forest's west coast, where the open sea is to the west and the swell rolls in from
it (the world's wind blows towards +x), a headland runs out from the coast (models/fantasyIsland.js
`colossusGround`): a low point with a beach at its tip, and from there a spur of the land under the
sea, its back sinking from the beach to the bed round a rock about 95 m out. On the rock the
**colossus** (models/seaColossus.js): a hooded stone giant in a long robe, its right arm raised with
a torch whose bowl burns (a heater with its light: a beacon over the sea), its left hand on a sword
standing point down before it. The rock is weathered stone from the sea floor up out of the water
(a pale crust of barnacles round the waterline, weed under it, dark where the waves wash); on it a
dressed pedestal with a ledge round the giant's feet, a landing on the landward side a quarter
metre over the still sea and steps up from it. The giant is sandstone, weathered grey-green and
stained at its hem: it takes heat and soot, cracks and spalls, and pieces broken off it fall (only
its lowest layer is held). The rock and the pedestal stand in the sea: the waves break on them.

The way out: a **waystone** on the beach (a carved standing stone with a fire on it; where you
come ashore in the place, facing the giant), and from it the **causeway**, blocks of stone along
the spur to the landing, their tops a quarter metre under the still sea (every fourth one a
quarter over it, dry), stone posts along its seaward side. You wade it ankle deep; step off it and
the water is two to seven metres deep (you swim); the guards' path finding walks it (it wades
water up to 0.6 m) and climbs the steps.

| | |
|---|---|
| Place | `colossus` (`?scenario=colossus`), signposts to and from the great forest's west edge |
| Box | origin −40, −6.35, 113 (world); 124 × 44 × 34 m; 0.5 m voxels (248 × 88 × 68 cells, ~77k solids) |
| The giant | centre at world x −24, z 130; its crown about 28 m and its torch about 33 m over the sea (41 m over the sea floor); facing the shore (+x) |
| The rock | radius about 9.5 m (footprint world x −33…−14, z 120…140; the landing on to x −10), its top 1–2.25 m over the sea; the pedestal radius 6.5 m, its ledge 3.25 m over the sea |
| The sea there | 7.5 m deep round the rock; the spur 0 m at the beach (x 70) sinking to 6–7 m at the rock, deeper either side |
| The causeway | world x −10.5 (the landing) to 70 (the beach) along z 130, 3 m wide, its top 0.25 m under the still sea |
| Its weather | the world's, the wind 9 m/s (a swell of about 2 m) |
| Cost | built in about 0.6 s, about 45 ms a step (node, CPU) |

The place's frame puts the sea's level half a voxel up (9.25 m over its floor), so that the
causeway's top and the landing are whole voxels; its objects' frame starts a voxel up from the
place's floor, as every place's does (their `sea` is 8.75 m). Its camera (`view.target`: what a
scene's camera looks at, else its box's middle) frames the giant from the north-east, low over the
sea.

## The docks and the shipyard (the Fantasy world)

The frigate lies **alongside a stone quay** (models/docks.js, render/docks.js; `?scenario=frigate`),
and behind the quay is a **shipyard** whose shipwrights mend a ship that comes in damaged
([Vehicles: the shipyard](vehicles.md#the-shipyard-a-damaged-ship-mended-srcshipshipyardjs)).

**The ground** is the land's (models/fantasyIsland.js `DOCKS`, in the height function
`docksGround`): a level flat 51 × 15 m at 1.25 m over the sea (a whole voxel of the place's 0.25 m),
built out over the shoal north of her berth with upright sides: its south face (world z 86) is the
berth's wall, in over 6 m of water, her starboard side 2.4 m off it (her own boat is on her booms
while she lies alongside: the gap is no place for it, and the brow serves her entry port).
A **causeway** (level on top, a bank down to the shoal either side) joins its east end to the village's shore, and
the **road** (`DOCKS.road`, one of the land's `ROADS`: gravel) runs from the west end of the village
square down it, in at the yard's gate and west along the quay. A signpost at either end (E) takes
you between the village and the docks; the frigate's place was moved and widened to hold them
(`FRIGATE`: origin z 84 → 70, 53 × 15 × 31 m; **positions in that place's frame shifted by +14 m in
z**: the showcase's camera links were moved with it). The land's `paved` (a land may have one) says
what the ground is made of there: the quay's fill (grey sand-and-gravel voxels: not rock to a ship's
keel, so a ship that touches the quay is not wrecked on it; the flagstones are drawn over them) on
the apron, trodden earth in the yard; the **sawpit** is a metre of the yard's ground left out.

**What stands on it** (one layout, `docksLayout()`, read by the voxels, the drawing and the yard's
people; its frame: x along the quay from its west end, z across it from the berth's face, y up
from the sea):

| | |
|---|---|
| the quay | ashlar walls with a coping, a flagged apron, eight stone bollards with their rings, rope fenders down the face, boat steps at the west end (the yard's launch at their foot), lanterns on posts, sheers leaning out over the water with their tackle and windlass, a post crane with its jib and winch |
| the slip | ground ways running down into the water at the west end, keel blocks, and on them a **hull in frame**: keel and keelson, the curved stem, the sternpost and transom, seventeen frames of futtocks, ribbands, cross spalls, the first strakes of plank aft, shores under her bilges, scaffolding with a stage either side and a ladder, chips under her |
| the yard | the sawpit (lined with boards, a log on its sills, the kerf sawn part way, sawdust), stacks of plank on stickers, squared baulks and spars, the steam box on trestles with its brick furnace and boiler, two pitch pots on their fires, a rope walk (an open shed 23 m long: the strands on their bearers, the wheel, the top's sledge, a coil of new rope), a workshop (a bench along the back wall, tools on a rail, a grindstone) |
| beside them (objects of their own) | the harbour office (a village house) on the quay's east end, the yard's forge (the village's forge prop), casks, cases and sacks landed on the apron |

It is **drawn** as the village's props are (render/villageDrawing.js: PBR materials of the library,
merged per material, the repeated pieces instanced: coping stones, flagstones, bollards, fenders,
keel blocks, planks, wall boards): **28 draw calls, ~28 000 triangles** for all of it (built in
~0.1 s). Its **voxels** (hidden under the drawing) are what you walk on and into and what burns: the
brow, the hull's keel and frames, the timber stacks, the workshop's walls and posts, the steam box,
the bollards. The **brow** is a slab of voxels from the quay up onto her rail at the entry port
(7 m over the sea, 32°) and three steps down inboard to her gangway: a walker goes up it a voxel
at a time. What comes and goes with a ship is drawn by render/shipyardDrawing.js (the brow and her
four hawsers to the bollards while one lies alongside; a repair's stages, sheers and new mast; the
hand cart; the launch): each a small merged piece, ≤ 30 draw calls and < 6 000 triangles with all of them out.

**Where things are** (the place's frame, metres; `sim.world.shipyard.spots` gives them, and the
world's are these plus the place's origin [14, −2.85, 70]):

| spot | place frame (x, y, z) | what |
|---|---|---|
| `captain` | 30.2, 7.0, 13.4 | her captain, standing on the quay at the foot of the brow with his papers, facing east (the way the road comes in) |
| `browFoot` / `browTop` | 29.0, 7.0, 12.2 / 23.5, 12.75, 19.3 | the brow: its foot on the quay, its head on her rail |
| `gate` | 51.7, 7.0, 9.9 | where the road from the village comes onto the quay |
| `master` / `guest` | 41.7, 7.0, 5.9 / 41.6, 7.0, 7.2 | the master shipwright before his workshop; where the captain stands to talk to him |
| `slip` | 15.1, 7.0, 5.7 | the hull on the stocks (its middle) |
| `berth` | 25.1, 5.75, 24.1 | the frigate's midships at the sea's level (her bow east) |
| `camera` → `cameraTarget` | 43.1, 8.7, 13.8 → 23.1, 14.75, 24.1 | a camera on the quay at eye height, east of the brow, looking west at her |

The quay's top is y 7.0 in the place's frame (the sea 5.75); west is −x, north −z. From `camera`
you look west along the quay: the brow and the captain in the foreground, her hull and rig to the
left, the yard to the right, a sun setting in the west ahead.

**Cost**: the place is 1.58 M cells (0.86 M before the docks) with ~136 000 solid voxels (the
quay's ground a half-metre shell; her hold's fill a 0.75 m shell, hollow within: solid, it was
122 000 of the place's then 211 000). A step of the place (`node scripts/bench.js frigate 50 40
0.2`, the best of three on a loaded machine): 24 ms (21 ms before the docks; 31 ms with the docks
and the hold filled solid), ~80 MB more memory than before the docks. Nearly all of the place
sleeps (98 % of its blocks), and what a step costs is the passes that look at every solid and every
air cell to find what is awake (sim/activity.js: ~12 ms of it), the air's, the structure's and the
water's own passes over them: memory traffic, by the count of solids and cells. So the solids were
cut (the hold), the pass that lists the awake solids reads each voxel's block from a table, and the
gas pass keeps its fields in locals. The bench now puts a camera in the place, as the app has:
without one the British frigate cruising 6.8 km off had her sails stepped as cloth, 5 ms a step
of the motion step that no frame pays. The yard's people cost 0.05–0.15 ms a step
([Vehicles](vehicles.md#the-shipyard-a-damaged-ship-mended-srcshipshipyardjs)).

**Getting under way from the quay** (src/ship/frigateWorld.js): a ship alongside has an
`F.anchorage` (the yard gives it: 70 m off the berth, room to swing). The sailing master's turn
round the bay first warps her off the quay sideways to it, her heading kept (`F.demo.phase`
'warpOff'), lets go and makes sail from there, and comes to anchor there again; warped home she is
towed to the anchorage, her head brought to her berth's heading, and hauled in sideways
(`F.warpIn`), or straight in sideways when she is within 14 m and nearly on her heading. (Riding to
her anchor at the berth itself she swung her bow over the quay.)

**What comes and goes**: the brow's voxels are taken up when she leaves the quay and put back when
she lies there again; the hull on the stocks gets on over time (planked, launched down the ways,
afloat, towed off; a new keel laid and framed: its voxels and its drawing with it); an order brings a
ship in to the quay by herself (`yard.bringIn`); see [the shipyard](vehicles.md#the-shipyard-a-damaged-ship-mended-srcshipshipyardjs).

What is not done: from the village the docks show only as the frigate's place's stand-in (a place
draws its own scenery). Seen in the browser once (the quay at sunset: her hull
alongside, the brow, the captain at its foot, the crane, casks and cases); the yard at work and a
repair not yet. test/shipyard.test.js.

## The castle: its court and its approach (the Fantasy world)

The castle (models/castle.js, `?scenario=fantasy&zone=castle`) stands **turned to face north**
(`CASTLE_TURN` −90 in src/fantasyWorld.js: the model has its gate to its own −x), its gate up a
**spur** of its hill that runs north to the coast (models/fantasyIsland.js `CASTLE_APPROACH`, in the
height function `castleApproach`: level at the hilltop's height near the castle, falling gently to
its north end, its sides steep). Its place was widened north to hold it (`CASTLE`: origin z 23 → 8,
32 × 23 × 47 m; the hill's top a little wider, r 16.5; the castle 24 × 22 m, its well off). The road
from the village goes round the hill's west flank, onto the spur's north end and up it.

**The approach**: the road runs up the spur between **eight Japanese cherries in bloom**
(`CHERRY_AVENUE`; the tree kind `sakura`, held in bloom: below) to a **ditch** cut across the spur in
front of the gate (the ground's own, 3.4 m deep, `CASTLE_APPROACH.ditch`; its faces lined with
coursed masonry), and over it the **drawbridge** (5 m of oak deck hinged at the gatehouse's sill),
raised and let down on two chains by a **windlass** in the gate passage.

**The court** (models/castleCourt.js, in the castle's frame, placed with it): at the courtyard's
middle a **pond** (a basin lined with stone, so nothing seeps into the hill; a kerb of curved coping
with a rounded nosing; flagstones round it), full of the simulation's water; beside it a carved
**fountain wall** (a moulded plinth, coursed ashlar, pilasters, a cornice and a gabled coping, a
scallop-shell niche and two rosettes) with three **lion heads** jetting arcs of water into it; and
by it the **ancient oak** (a hero tree, the kind `ancientOak`: below), its hollow towards the water.

| | |
|---|---|
| the pond's water (sim/castleCourt.js) | voxel water: it ripples (sim/wading.js rings where the jets come down), puts fires out, the hose fills it. The jets: each spout pours its rate on a ballistic arc (`jetPath`), its pump drawing the same from the pond, the water in the air for its flight. The level is kept without a voxel appearing or going (the surface stays flat: the inland water renderer draws whole voxels): what comes in or goes out moves the mass of the top layer, levelled across it at once. A **spring** behind the wall tops up what the pond loses (a fire boiling it); its **weir** takes what rain and the hose add (and run-off voxels standing on it). `pondBudget` accounts for every kg: the pond, in flight, soaked into its lining, in from the spring, out over the weir |
| the drawbridge (sim/castleCourt.js) | down, its deck is **voxels in the grid** (a door, `drawbridge deck`, locked to all but its windlass: you walk and drive on it, it chars and burns); up, it stands **across the gate's mouth** (the door `drawbridge raised`: it shuts the way as a door shut does); moving (`RAISE_T` 9 s), it is a **walk body turning on its hinge** (sim/walkBodies.js, its rotation `R`, as the frigate's decks are): you stand on it, it lifts you, it stops you. Raised and lowered by **E at the windlass** (walk/walk.js), a story's edge (`action: { drawbridge: 'up' / 'down' / 'toggle' }`, story/runner.js; its event `drawbridge` to wait for), the director (`fire.view.cinema.drawbridge(up)`), and the **guards on an alarm** (an alarm sounding or a guard's shout within 60 m, a fit guard within 45 m of the windlass: after 3 s, up it goes). Burnt through (its deck's voxels mostly gone), it is gone. Its log and `w.events` ('raising:hand', 'up', 'alarm:guards', 'burnt'); the windlass's pawl, the chains and the hinge's creak, the thud at the top or down (audio/sound.js `drawbridge`) |
| the drawing (render/castleCourt.js) | the masonry and carving modelled over their voxels and tied to them (render/villageDrawing.js: they char, soot and go as they do): the coping, the pond's lining and floor seen through the water, the flags, the fountain wall, its lion heads (a rayed mane, brow, eyes, muzzle, the open mouth and a verdigris bronze pipe), the ditch's revetments, the windlass's frames. Over them: the jets (a stream along each arc, its water streaming along it; spray shed from it; the splash and a churned patch where it lands), lily pads and two water lilies; the drawbridge turned on its hinge (planks on stringers, edge timbers, iron straps and nails, the end beam's eye plates, the hinge knuckles; charred as its voxels char), its chains from the eye plates up into the gatehouse (wound in as it rises, slack resting), the windlass's wheel turning; the oak's hollow (a dark opening in its bole). The fountain is heard near it (a patter over a burble, audio/sound.js) |

**The trees** (models/tree.js, models/treeKinds.js, render/trees.js, sim/foliage.js):

- `ancientOak` (a form of its own): a massive short bole (radius ~1 m, leaning and twisting), flared
  into seven roots running out over the ground and into it, **hollow** (a cavity up its heart, open on
  one side, its floor punk: the dry rotten heartwood where a fire in an old oak starts, and where it
  is lit), huge limbs reaching out low and wide from the top of the bole (kinked and twisting, the
  lowest sagging), two leaders, a dead stag's-head limb over the crown, every limb branching twice
  into heavy leaf clusters. Oak wood: it burns where it stands. Drawn as an oak (the bark material
  `bark` by name: the scanned barks, when they come, are picked up; moss up its foot); its hollow by
  render/castleCourt.js (`t.hollow`).
- `sakura` (Japanese cherry): a short dark trunk, limbs spreading into a flat-topped vase; drawn as
  its own family (`render: 'sakura'`): darker, redder bark, its cards **cherry blossom** (five-petalled
  flowers notched at the tip, darker eyes and stamens, young leaves among them). Its calendar
  (sim/foliage.js `PHENOLOGY.sakura`): in flower before it leafs (most of its cards pink:
  `flower.share`, `cover`). The tree's `bloom` (0..1; −1 by the calendar) **holds it in bloom**
  whatever the date (`heldBloom`): its petals already lying round it when the world starts, and
  drifting down from it all the time (more in a gust), lying on the grass and the road, whirled up
  again by the wind (the litter). The avenue's are held in bloom.

test/castleCourt.test.js: the pond holds its water and the spouts feed it (its level, its budget, none
spilt, the weir, the spring); the bridge by hand (a floor down, moving a turning body, up it shuts
the gate), by a story, the director and the guards on an alarm, burnt; the oak's form, the cherry
held in bloom (petals lying and drifting), both burn; the castle in the Fantasy world (north gate,
the bridge across the ditch, the pond at the middle, the oak by it, the avenue); no NaN.

## The great hall and the king's feast (the Fantasy world's castle)

The castle is a little deeper now (26 m across its frame, its foundations 6 m: its corners stand off
the hilltop) and its timber hall is gone: along the inside of its back wall, from the gatehouse to
the keep, stands the **great hall** (models/greatHall.js, in the castle's frame; on its own in
`?scenario=feast`, a quick scene of just the hall).

| | |
|---|---|
| the hall | 11.4 × 7.6 m inside, stone walls 6 m to the wall plate, a steep shingled roof; tall lancets in its front wall and through the curtain wall behind (leaded glass, the night beyond), a door to the courtyard by the dais end; a **great fireplace** in its west end (a chimney breast, the hearth, its flue up through the roof: the woodpile in it is lit, its smoke goes up the flue); a raised **dais** at the east end with the **high table** (a white cloth) and the **throne** under a cloth of estate and its canopy; two **long tables** down the hall with a bench each (the guests on the wall's side, facing the open floor where the jester plays); **tapestries** (fabric voxels: they burn) and **banners** from the purlins |
| its light | two iron **chandeliers** of eight candles, candles in candlesticks on every table, four **torches** in sconces: the fire simulation's candles and torches (heaters with their light: drawn by render/torches.js, the nearest lighting the hall), the fire in the hearth |
| drawn (render/greatHall.js) | ashlar wall faces round the openings, a string course and a plinth, a flagged floor; the **hammer-beam roof** (principals, hammer beams on stone corbels with curved braces, hammer posts, arch braces to the collars, purlins, the ridge, rafters and boards); the fireplace's hooded chimney piece, fire-back and firedogs; the tables on trestles, benches, the dais's boards, the throne (a tall carved back with a gable, gilded finials, a crimson cushion); woven tapestries (a millefleur field with a stag and hounds, a lion on a shield, a border of leaves); the feast on the tables (roasts, fowl, pies, bread, goblets). The furniture and the tapestries are tied to their voxels: they char as those char, glow burning, and are gone once burnt |

**The feast** (sim/feast.js): it starts **at dusk** (the sky's clock from 18:30 to 01:30), by a
story's edge (`action: { feast: 'start' | 'stop' }`; its events `feast`, `jesterAct`, `fireBreath`
to wait for) or `setFeast(w, 'start')`. The hall fills with people of the world (civilians, their
AI held off: `actTask 'feast'`): **the king** on his throne (`royal`: a long robe, an ermine mantle, a
gold chain, a crown over a velvet cap), four **nobles** at the high table, lords, ladies and
**knights** down the benches (`gentleman`, `period`, `knight` outfits; all of it plain data,
`FEAST_DRESS`, so a later branch's king and knights can take it), two **servants** carrying dishes
and jugs from the door down the aisle to each guest in turn and pouring, two **minstrels** by the
fireplace (a lute, a tabor). The guests eat, drink and talk (the voyages' tavern clips), clap and
laugh after each of the jester's acts, and flinch from a great flame near them (`applaudSit`,
`laughSit`, `flinchSit`, the king's `kingSit`; `carryDish`, `pourWine`, `playLute`, `playDrum`:
operator/rig.js).

**The jester's fire show** (`JESTER_ACTS`, looped, 34 s): a bow; **juggling** three lit torches (a
cascade: each torch a small real flame, a heater of the fire simulation that moves with it on its
arc); **fire breathing** twice (a jet of real flame, 120 kW, 2.4 m up and out from his mouth: it heats
the air, and what burns within it catches: a tapestry too near is set alight); spinning **fire poi**
(two flaming heads on their chains, each a heater); a bow. His clips: `juggle`, `fireBreath`, `poi`,
`jesterBow`; his `jester` outfit: motley halved in two colours, a three-pointed cap with bells, a
dagged collar, pointed belled shoes. Drawn: the torches (handles, flames), the poi's chains and
heads, the breath's billowing flame, a warm light on him. Heard (audio/sound.js): the hall's chatter,
the minstrels' tune, the applause, the breath's roar.

Camera spots for the browser (`?scenario=feast&cam=…&look=…`, its frame; `FEAST_SHOTS` in
src/scenarios.js): the hall from the fireplace end (4.5, 3.2, 6.6 → 13, 1.6, 6.6), the jester
(9.6, 1.9, 8.9 → 6.9, 1.6, 6.6), the king (9.4, 2.0, 6.6 → 13.4, 1.8, 6.6), the fireplace
(7.5, 2.2, 8.4 → 2.4, 1.2, 6.6), the roof (8.5, 1.8, 5.2 → 8, 7.5, 6.6).

test/feast.test.js: the hall in the castle (its seats, tapestries, furniture, candles, the fire in
the hearth); the feast at dusk (not by day; everyone seated; servants moving); a story starts and
stops it; the torches carry real fire (heaters, moving, the air heated); the breath heats the air and
lights a tapestry within reach (none from the open floor); flinches; no NaN.

## Scene file format

```jsonc
{
  "name": "My scene",
  "world": { "size": [12, 8, 10], "h": 0.15, "ground": "soil" },  // metres; h = voxel size
  "weather": { "ambient": 20, "humidity": 0.4, "windSpeed": 2, "windDir": 0, "rain": 0, "fog": 0 },
  "timeScale": 5,
  "view": { "mode": "realistic", "camera": [6, 6, 14] },
  "objects": [
    { "type": "house", "params": { "wallMaterial": "wood" }, "x": 6, "z": 6, "rotation": 0, "ignite": true }
  ]
}
```

Objects can stand on something with `"y"` (metres above the ground, e.g. the jet on the
flight deck), and hold objects of their own (`"children"`, in their frame; a child
`{ "type": "place", "key", "name", "world", "view", "objects", "x", "y", "z" }` is a place of its
own: *Objects of objects*). A scene can be split into **zones** instead of having one `world` and
`objects`:

```jsonc
{
  "name": "Carrier", "weather": { … }, "startZone": "deck",
  "zones": {
    "deck":  { "name": "Flight deck", "world": { … }, "view": { … }, "objects": [ … ] },
    "below": { "name": "Below deck",  "world": { … }, "view": { … }, "objects": [ … ] }
  }
}
```

Models connect zones with `portals` (`{ p, r, to: "below", label, arrive? }`). Pressing E
there switches to that zone, and you arrive at the portal there that leads back (its
`arrive` point). Zones in the open sea have an `origin` [x, y, z], so the jet and its
rockets can travel between them, and a `proxy` hint for how they look from afar before they
are built (`cell`: the stand-in's column size). With `"places": true` the zones are places of
one world: each with a `label` (its box's name in the overview) and optionally its own
`timeScale`; the camera coming close to one makes it the simulated one.

## Drone operations camp

A stage of the editor (`src/camp/stage.js`: `mountCamp(el, { onExit })` → `{ show, hide, dispose }`,
markup and CSS inside `el`, class `campst`); `camp.html` (scenario **Military camp: drone
operations desk**) mounts it on its own. A camp with a swarm of drones
flown by the group logic of the [drones](https://github.com/Eli2604/drones) repo, included as a
git submodule in `vendor/drones` (clone with `git clone --recurse-submodules`, or run
`git submodule update --init`). The operator walks to his desk in the command tent: a monitor per
drone (its camera and status: leader, battery, GNSS, link to the camp) and a tactical map of where
each drone last reported. Jammers (from the drones repo) cut GNSS or the radio link to the camp;
place more with *Place jammer*. `node scripts/build-rig-artifact.mjs out.html camp` builds it as
one file.

### The camp island (in the carrier's world)

Another island of the carrier's world (the place **Camp island: drone camp**, the carrier's file, zone `camp`;
`?scenario=campIsland`), out on its own south-west of the lake house: a drone camp
(models/droneCamp.js: the camp page's tents, operations desk, launch pads with drones, radio mast
and jammers, as objects of the voxel world) inside a ring of bastions on a level pad in the west,
powered by a **solar park** (models/solarPark.js) and a **wind turbine** (models/windTurbine.js)
beside it, their cables laid on the ground to the camp's power panel. Across the middle of the
island runs a **ridge** (11 m), and behind it, in the east, a grassy **landing ground** with a pier
(a boat to the island).

- **Power** (sim/power.js, every heat step): the turbine takes the weather's wind at its hub (the
  wind at 2 m by the 1/7 power law), turns into it at 6°/s, idles below cut-in (3 m/s), makes
  ½ρAv³·Cp up to its rating (30 kW at 11 m/s), and above cut-out (25 m/s: a storm) is feathered
  and braked to a stop, starting again only below 20 m/s; its rotor spins up and down with
  inertia at a tip-speed ratio of ~6.5. The panels take the weather's sunlight (the season's sun
  through clouds, rain and fog) by how high the sun stands and the angle it meets them at
  (beam and sky light), less 0.4 %/K for hot cells and the inverter's 4 %. The sun's direction
  comes from a time-of-day sky if the simulation has one (`sim.sky.sunDir`, `world.sunDir`,
  `weather.sunDir` or an hour `weather.timeOfDay`), else a midday sun of the season from a
  little east of south. A small battery (1 kWh) in the park's container evens it out. Short of
  power the floodlights (on at night) go out first, then the operations: the monitors, the map,
  the drones' and jammers' lights go dark. A panel blown away or burnt gives nothing (and is
  not drawn); the turbine's nacelle or the park's inverter gone, nothing at all.
- **The patrol** (models/campPatrol.js): a squad of four soldiers (call sign Kilo: a commander,
  a gunner, two riflemen, in armour) walks a round of eight corners about the camp, outside the
  bastions, in file (ai/enemies.js), and is a fire team the moment it sees or hears you
  (ai/squad.js: cover, bounding overwatch, radio, parkour only once alerted). Soldiers, not
  guards: they do not light fires to lure you.
- **Deploy**: Play › *Deploy: the camp island, behind the ridge*, the *🪂 Deploy here* entry
  under the place in Edit world's places list, or `?deploy=camp` (or `?scenario=campIsland&walk=1`)
  puts you down walking on the landing ground, the island's walk-in start, out of sight of the
  camp and its patrol (the ridge is between: test/campIsland.test.js traces every line of sight).
  Like every place it is also a box in the overview (click it), and the jet can fly there.
- **From their files** (FEAT-200, PLAN3 GZ): the turbine's tower, nacelle and rotor are the pieces of
  public/library/objects/machines/energy/wind-turbine on its entry's pivots (yaw, rotor), at the drawing's level of
  detail (its lod1, lod2; a piece a level dropped, the thin rotor, drawn from the level before), scaled to the
  hub height; its foundation is the sim's voxels. The camp's radio mast is machines/comms/radio-mast's Mast piece, its
  red region the blinking beacon.
- **Level of detail** (render/campPower.js): the rotor, the panels (one instanced mesh) and the
  camp's screens and lights by their size on the screen; frames, cables, drones and antennas go
  first; the soldiers are the characters' own (render/enemies.js).

## The Port city world

`portCity` (src/portCity.js; `?scenario=harbour`, `highway`, `city` open it at that place;
`?scenario=portCity&deploy=harbour` puts you down walking on the quay) is a
world of three places side by side along a flat North Sea coast (models/portCoast.js: the sea at
y 6, the polder 4 m above it, the sea to the south), all neighbours (group `port`):

| Place | Origin | Size | Voxels |
|---|---|---|---|
| Harbour: the container terminal | 0, 2, 0 | 240 × 46 × 140 m | 1 m |
| Highway: harbour to city | 240, 8, 0 | 400 × 16 × 80 m | 1 m |
| City (seed 7: its station on its north edge, 300 residents, 90 cars) | 640, 9, −110 | 300 × 35 × 300 m (its height its tallest building's and 4 m) | 1 m |
| Railway: the line to Eastgate | 940, 4, −125 | 600 × 16 × 60 m | 1 m |
| Eastgate (seed 31: its station, its centre by it, 220 residents, 60 cars) | 1540, 9, −110 | 300 × 41 × 300 m | 1 m |

- **One ground** (models/portCoast.js `portSurface`): the ground's height above the sea and what
  it is (quay concrete, yard paving, asphalt, white and yellow lines, rails flush in ballast,
  grass), in the world's frame. Each place voxelises its window of it (`portLand`: columns, down
  to the floor along the quay's wall; no voxels at all over deep water, where the sea is drawn),
  and the archipelago draws the same land round the place you are in (`lands: ['portCoast']`,
  registered in `LANDS`), so the ground runs on past a place's edge.
- **The harbour** (PLAN2 J, after Antwerp's Deurganckdok; models/port.js): a straight quay along
  deep water (z 100), three ship-to-shore gantry cranes (`stsCrane`: legs on the apron's two rails,
  the boom out over the water, the A-frame and its stays, the trolley with its spreader) over a
  160 m container ship moored alongside (`containerShip`: a hollow hull, the hatch covers of its
  eight bays, the accommodation aft, its lines to the bollards); behind the apron the yard: blocks
  of stacks (`containerBlock`: each box a steel box of 20 or 40 ft in a line's colour, up to three
  high, the straddle lanes between the rows), a block of reefers in their rack, the freight
  station's shed, light masts; along its back a rail spur with a container train (`railWagons`);
  in the east the offices and the gate (`terminalGate`: four lanes, their booths, the canopy, the
  OCR portal) where the access road leaves for the highway. The cranes, six straddle carriers
  (`straddleCarrier`), the boxes on the ship's deck and in the yard's two front blocks by the
  cranes are not voxels but the terminal's, at work (below). Its deploy point and walk-in start:
  on the quay under the cranes.
- **The highway**: a dual carriageway (two 3.75 m lanes and a hard shoulder each way, the edge
  lines and dashes in the ground, a concrete barrier on the median with lighting masts on it,
  guard rails along the edges) level with the polder all the way, from the harbour's gate road
  (both on the axis z 40) to the city's west edge. Half way a diamond interchange: a crossroad on
  a bridge over it (`roadBridge`, its pier on the median; its embankments are steep 1 m steps:
  scenery), slip roads leaving and joining each carriageway that meet the crossroad where it is
  back at the land's level; sign gantries before the exits. Level because a car does not climb a
  metre's voxel step: an AI car (ai/carDriver.js) drives it end to end on the road
  (test/portCity.test.js), and plans a way off it by a slip road onto the crossroad.
- **The city**: the place is made here (its ground the voxelizer's ground layer at the land's
  level: what stands on it, y 0; its waterfront its south edge, the sea beyond), what is in it by
  the city builder (src/city/cityPlace.js, below:
  `cityPlace({ seed: 7, size: [300, 300], origin, entry: { p: [0, 150] }, h })` → `{ objects,
  layout, world }`; objects in the place's frame, `world` its height). The highway comes in at its
  west edge (x 0) halfway down (z 150): the city's road entry. The place's `city` (its layout,
  300 residents, 90 cars) starts the city's life. The builder is imported as any module is (it
  came by Vite's `import.meta.glob` before, which the app served unbundled, `npm run serve`, does
  not have: there the city stood empty, bare ground); should building it fail, the place stands
  empty. test/unbundled.test.js checks that nothing in src/ leans on a bundler
  (`import.meta.glob`, `import.meta.env`, `require`) and that the Port city's city is built.
- **Signposts** at the roads' ends join them both ways (harbour ↔ highway ↔ city), and along
  the line (city ↔ railway ↔ Eastgate: `?scenario=railway`, `?scenario=eastgate`). The railway and
  Eastgate: [The railway](#the-railway-the-port-city-to-eastgate) below.
- **Cost** (node, one core, measured by test/portCity.test.js on a loaded machine): the harbour
  builds in ~2.2 s and steps in ~30 ms at dt 0.2 (`node scripts/bench.js portCity 50 20 0.2`:
  30.4 ms median, 31.9 before the terminal worked; 1.5 M cells, ~82 000 solids: the ship and the
  other blocks' boxes, the cranes and the worked boxes now drawn), the highway ~0.25 s and ~15 ms;
  the city with its buildings: the table at the end of the next section. The metre's voxel is
  what keeps them cheap: a box is ~70 voxels.

### The container terminal at work (src/harbour/terminal.js, render/terminal.js)

(Its hoists are motors of its rig file, FEAT-201: a box heavier than a hoist holds stalls it under the hook; see
[physics and sound](physics-and-sound.md), "The terminal's hoists".)

The harbour place's `terminal` (src/portCity.js: the ground, the cranes' starts, the ship, the two
working blocks, six carriers) starts it (sim/createSimulation.js `attachTerminal`); it steps at real
time in sub-steps of 0.1 s (sim/simulation.js `stepTerminal`), cheap (a few dozen multiplications
a machine a step), whatever the world's clock does.

- **The ship's calls**: the vessel alongside is a call (her name and line: *Maersk Antwerp*, *MSC
  Scheldt*, …); each crane has the bays in its reach (the ship's eight: 3, 2, 3) and a share of the
  call, three moves a bay each way: its discharge first (the highest stack of its bays first, the
  nearest when they tie), then its load (the lowest stack first). The moves done and nothing
  between ship and yard, she sails (`vesselSailed`, her moves and minutes in `world.events`) and
  after 90 s the next is alongside (`vesselBerthed`). The hull stays (it is the place's voxels):
  only her deck's boxes are the terminal's. A call of 48 moves takes ~54–57 min with six carriers.
- **The cranes**: each its gantry along the rails (0.75 m/s), its trolley along the boom (3 m/s),
  its hoist (1.2 m/s with a box, 2.2 empty), each with its acceleration (trapezoidal profiles: no
  instant speeds), travelling with the box 19 m over the quay (clear of the deck's four tiers and
  the carriers). The spreader hangs on its ropes as a damped pendulum driven by the trolley's
  acceleration; the driver waits for it to settle (or 8 s) before he lowers onto a stack or the
  apron. The spreader locks (4 s) and unlocks (3 s). The gantries are interlocked: 22 m between
  any two (where each is and is going); a crane out of work goes home to a bay of its own, clear
  of the others. A box is set down on the apron's lane under the crane (z 82) only when no carrier
  is under it and its last box there has been taken; an export box is asked for as soon as the
  crane chooses its stack (a carrier fetches it while the crane moves over).
- **The straddle carriers**: along routes of the lanes (one-way: east along the apron under the
  cranes, west along the yard's front at z 66.5, the rows westwards from the gap east of a block;
  their corners arcs of up to 5 m) at up to 6 m/s with a box and 7.5 empty, accelerating at
  0.5 m/s², braking at 1.1 (2.5 at most when something comes into their way), slowing for each arc
  (1.2 m/s² across), stopping for the carrier ahead (two that see each other at a merge: the lower
  number first), for a crane's spreader low over the lane, and at the end of the route (the last
  centimetres at a creep). The gaps between the blocks and the two merges onto the yard's lane are
  locked (one direction at a time in a gap, one carrier in a merge; one who waits 20 s the other
  way is let in first). The hoist (0.45 m/s) works while it drives; a box is lifted over the rows'
  three tiers before it goes into a row. The yard: a stack reserved for each box it brings (the
  lowest with room) or takes (the highest). The free ones queue in two lanes at the apron's east
  end, the first in the first out, their place in the line given as they come into it.
- **The dispatcher**: a box set down under a crane to the nearest free carrier (with a stack for
  it); a crane waiting for an export box, a carrier sent to a stack for one; the rest to the queue.
- **Drawn** (render/terminal.js, seven draw calls for all of it): the cranes' portal, boom and
  A-frame one geometry read from the crane's 📦 file (public/library/objects/machines/harbour/sts-crane: its Portal and
  Boom pieces, their colours per vertex; render/fileModels.js, FEAT-200) as instances where their gantries are;
  the trolleys with their cabs (its Trolley piece, about its joint); the spreaders on their ropes
  (swinging with the pendulum); the carriers' frames and cabs (machines/harbour/straddle-carrier's Frame and Cab) at
  their poses, their spreaders at their hoists' heights. The rig file (cranes.rig.json) gives each machine's
  `origin`: where its own origin (between its rails, on the quay) is in its object's frame. No code builds them:
  an edit of the object in the Objects module is what the terminal draws; every box one instance of a ribbed steel box in its line's
  colour, on the deck, in the blocks, on the apron, on a spreader.
- Tests: test/portTerminal.test.js (two ships worked in two hours, every box accounted for, the
  carriers' speeds and accelerations within their limits, kept apart, the cranes 22 m apart, no box
  jumping, the swing settling, the routes' arcs).
- Not done: the cranes, the carriers and the worked boxes are not voxels (you walk through them;
  they do not burn or block a shot); the hull does not sail off and in; no lorries or trains
  served (the gate and the rail spur stand still); no people on the quay (lashers, drivers).

## The city: its layout, its buildings, their insides

A city is a place of its own (the Port city world lays one out by its harbour, the highway
coming in from the west), filled by `cityPlace({ seed, size, origin })`
(src/city/cityPlace.js) from its **layout** (src/city/layout.js `cityLayout({ seed, size })`,
pure, a few tens of ms, the same for a seed, shared with the city's people and its traffic:
[The city's life](people-and-ai.md#the-citys-life-residents-and-traffic)):

- **Roads**: a grid of avenues (14 m, 4 lanes, 50 km/h) and streets (8 m, 2 lanes, 30 km/h),
  their pavements, blocks of varied sizes between them (55–110 m apart); the main avenue runs
  along the middle from the place's west edge, where the highway comes in (`entry`). A graph:
  `roads.nodes [{ id, p }]`, `roads.edges [{ id, a, b, lanes, speed, kind, width }]`.
- **Blocks** by district: the centre (office blocks and blocks of flats with shops at street
  level, a department store), the residential rest (blocks of flats, rows of terraced houses, a
  corner shop); among them a school, a hospital, a police and a fire station, a car park (its
  bays) and a park. A block's buildings stand along its north and south roads, a row each when
  it is deep enough, their fronts and entrances to the road (`entrances [{ p, floor, road }]`).
- **Units** per floor, counted from each building's floor plan (src/city/plan.js, the plan its
  model is built from): flats (`beds`, their rooms: living room, kitchen, bathroom, bedrooms),
  offices (`desks`), shops; a hospital's wards, a school's classrooms, the police station's cells,
  the fire station's dormitory (`use`). Each room with its rectangle in the place's frame.

**The buildings** (models/cityBuilding.js, a model of its own: Edit world › add › *City
building*): kind, width, depth, floors, floor height, shops below, seed, and a **detail**:

| Detail | What is built | Where |
|---|---|---|
| `full` | every floor: slabs, the stair core (a dog-leg stair a storey: steps of 0.3 × 0.2 m, a half landing, a wall between the flights, a rail round the well on top), the corridor, the units' walls (brick or concrete between units, plasterboard inside a flat), the doors (sim/doors.js: a flat's front door shut, its inside doors open), windows with panes, frames and curtains, every room furnished (src/city/furnish.js) | the inside: a place of its own, 0.2 m voxels |
| `shell` | the outside as it is: walls, windows where the rooms have them, the roof (flat with a parapet, a terraced house's tiled gable), the entrance doors; hollow (on a coarse grid no floors inside: they are its inside's) | the city's own grid (1 m) |
| `box` | walls and a roof | far off (`boxBeyond`, from a point `from`; the Port city's city sets neither, so all its buildings are shells) |

The floor plans: a corridor along the length (a lobby from the entrance to it, the stairs straight
across), flats either side (a hall off the corridor, the bathroom behind it and the kitchen at the
window, the living room beside them, one or two bedrooms; a studio has its bed in its living room);
a shop's or the fire station's hall with the stairs against its back wall; a terraced house's hall
along one side, the stairs off it, living room and kitchen downstairs, bedrooms upstairs. The
furniture by the room: sofa, coffee table, armchair, bookshelves of books (`books`), a TV, a lamp,
a rug, a dining table with chairs; a double bed, nightstands, a wardrobe of clothes; counters, a
stove, a fridge; a bath or a shower, a basin, a toilet; desks in rows with office chairs, screens
and paper, shelves of files; a meeting table; pupils' desks and a blackboard; shop shelves of
goods and a counter; hospital beds with curtains between; lockers and hose racks. Pieces keep the
doorways and a way between the doors clear (test/cityBuildings.test.js walks every room of every
floor as ai/enemies.js paths go). Chairs, sofas and benches are seats (world.seats). Furniture is
voxels (wood, foam, fabric, books, paper, plastic): it burns, chars and falls as any voxels do;
the rigid-body furniture of PLAN2 K would take these pieces as they are.

**One level.** The streets object (models/cityStreets.js) lays one layer of voxels over the
whole place on the world's ground (objects cannot change the ground layer itself): soil and lawn
in the blocks, asphalt, pavements, crossings, car parks in it, all at that one level, so a car
never meets a step (kerbs are a surface, not a step); the buildings and trees stand on it (`y`:
one voxel).

**Insides on demand.** A city at 1 m is 400 × 43 × 400 m = 7 M cells; its rooms, stairs and
furniture want 0.2 m. So each building's inside is a place (a child of type `place` of the
building: models/composite.js), the building in full detail in a world round it: built the first
time you go in by its door (its main entrance a portal into it, its own front door the way back
out), as the Fantasy world's places are. Those within 40 m of the camera (`prebuildNear`) are
built ahead in the background (main.js: updateProxies asks sim/prebuild.js, `interiorsNear`), so
the door opens at once. A tall building's inside comes in bands of floors (each at most ~2.5 M
cells), its stairs portals from one band to the next. An inside is a zone (`interior: true`) but
no place of the world's own: the places list, the overview's boxes and `placeBoxes` leave it out.

Measured in node (seed 1, 400 × 400 m, 113 buildings, 1 m grid; test/cityBuildings.test.js):

| | Cells | Build | A step |
|---|---|---|---|
| The city, every building a shell | 7.0 M (508 k solid) | 1.7–2.3 s | 62–73 ms |
| The Port city's (seed 7, 300 × 300 m, 90 buildings; offices up to 8 floors, shells without floors inside) | 3.2 M | 1.5 s | 73 ms (dt 0.2; the empty place ~0.5 s, ~95 ms on the same loaded machine) |
| Six insides near the middle (offices of 5, 7 and 10 floors, a shop, flats) | 0.5–2.5 M each | 0.6–1.4 s each, 4.9 s together | 57–80 ms (the one you are in) |
| A block of flats, 4 floors, 24 × 14 m | 1.0 M | 1.0 s (84 doors, 330 pieces) | |

## The climbing gym (the Port city; PLAN3 DR)

On the city's main avenue (the highway's way in), at the south end of the car park by the station
road (`GYM_AT` in src/portCity.js: x 205, z 121.5 of the city's frame; the car park's bays under it
left out, its footprint a block the people on foot go round: src/city/crowd.js `extraBlocks`), a
tall steel-framed hall, 44 × 30 m and 14 m high, its front glazed, its name over the door
(**BLOC & ROPE**). [models/climbGym.js](../../src/models/climbGym.js) is one model in two parts:
`outside` in the city (a metre's voxels: the box, its cladding, the lit glass front, the sign; its door
a portal into the gym) and `inside`, the gym's own place (`climbGym`, a child place of the building, as
the city's building interiors are: `interior`, `indoor`, a 0.3 m grid, 48 × 16 × 38 m with the street
before its front; built ahead when the camera is within 40 m).

Where everything is comes from `gymLayout()` (the model, its drawing, its life and the tests share it):

- **the bouldering walls** along the back wall, over thick crash mats (0.35 m, blue, 2 m pads): a slab
  (−12°), a vertical wall, an overhang (25°), a 45° cave, a competition wall with five volumes;
- **the rope walls**, 12.5 m: two auto-belay routes, three top-rope routes (each its rope hanging from
  the anchor when no one is on it), three lead routes on a 16° overhang with volumes (quickdraws every
  1.15 m from 2.2 m, `LEAD_CLIPS`); a rubber floor below;
- **the training area**: a frame with three hangboards, a campus board (20°, its rungs), a system board
  (a 40° wall of its own over a mat); the warm-up mats beside it;
- benches before the walls (to rest and watch), chalk buckets at the walls' feet;
- **the changing rooms** (men's, women's: lockers, benches, mirrors), **the reception desk** by the door
  (its screen, the card reader);
- **the bar and café** in the front corner: the counter (an oak front, a concrete top), the back
  counter in steel with the espresso machine and its grinder, the beer tap, the drinks fridge (its
  bottles lit), the glass washer, shelves of glasses, the menu board; eight tables of four by the
  windows;
- the hall: a polished concrete floor, oak boards in the café, the walls' faces (a mural band), the
  roof's steel trusses and deck, ducts, rows of LED high-bays (emissive; a few real lights by the
  quality); beyond the glass the avenue and the buildings over the road, their windows lit at dusk.

**The walls** are climbing rocks ([models/climbRock.js](../../src/models/climbRock.js) with
`surface: 'gym'`), objects of their own in the place: a plywood wall 0.3 m deep (wood voxels) where the
crag's is a block of stone, **set with routes** (`gymRoutes`): `routes` lines up the wall, each its own
colour (`HOLD_COLOURS`: no two alike on a wall) and grade (`GYM_GRADES`: Font 4–7A on the boulders,
French 5a–7a+ on the ropes, by the wall's grade and spread across its routes), the holds by the grade
(jugs and ledges every ~0.3 m on the easy ones … crimps, slopers and pockets every ~0.45 m on the hard;
bigger on a steep wall for the same grade, as setters do), stepping either side of the route's line,
foot chips of its colour between, two marked start holds at head height over two foot holds, a jug at
the top to match; `volumes` plywood pyramids and triangles (`relief` type `volume`, `volumeOff`) bolted
on, the holds on them turned with their faces. Each hold found on the wall carries its route (`route`):
a climber on a route uses its colour only (ai/climbAI.js `allowsOf`, ai/climbPlan.js `msg.route`). A gym's
wall is not topped out (`topOut` off): at the top hold the climb returns `'topHold'` (the gym's life
drops him to the mats or has him lowered off: ai/climbAI.js `lowerOff`). `belay`: 'top rope',
'auto-belay' or 'lead' (each a rope over its routes: ai/topRope.js).

**Drawn** as a procedural region of the library object `nature/rocks/climb-rock` (part `object / Rock`
has `gen: { kind: 'climbFace' }`; src/objects/procedural.js, render/objectFiles.js): render/climbRock.js
registers the generator and draws the natural rock or, for surface 'gym', the wall from
[render/climbGymWall.js](../../src/render/climbGymWall.js) (no SDF sampled — a 12.5 m wall would be
millions of samples): the plywood face as a grid
moved out by the volumes, each wall its paint, the volumes theirs, shoe rubber low down, the panels'
seams and the T-nut grid in a texture; the holds as resin shapes by kind (one instanced mesh each) in
their routes' colours, chalked on their tops (an instance attribute: more on the starts and the hard
ones), the bolt in each, tape by the start holds; the edges and the back; the anchors, the quickdraws up
the lead routes (a hanger, the dogbone, two carabiners), the auto-belays' boxes. The ropes (render/
climbRock.js `ropes`) are tubes now, not lines: a top rope from the harness up to the anchor and down to
the belayer's hands; a lead rope down through the quickdraws he has clipped; an auto-belay's strap; the
top ropes no one is on hanging down both strands.

**The gym drawn** ([render/climbGym.js](../../src/render/climbGym.js) `ClimbGymDrawing`, a prop of the
model): its geometry is library files, modeled once by scripts/makeClimbGymFile.mjs and drawn from them
(render/objectFiles.js): `buildings/climb-gym-hall` (the hall, the mats, the rooms, the bar, the training
area, the city beyond the glass, the LED high-bays, the menu board's and facades' canvas textures kept as
PNGs) and `buildings/climb-gym-exterior` (the cladding, glass front and the lit sign, in the city). In code,
the real lights and what moves: the drinks (made on the back counter, carried, on the tables, the empties
on the tray), the people's gear (a chalk bag, a harness and its loops, near the camera), the chalk dust
(motes puffed where a hand goes into a bag and off the climbers' hands, drifting down; more on the higher
tiers).

**Its life**: people-and-ai.md "The climbing gym's people". **Its sound**: the hall's chatter while it is
busy (audio/sound.js, the feast's murmur), the thud of a body on the mats, the clip of a quickdraw, the
coffee machine, the tap (walk/walk.js `gym`; the music: `gymMusic`, a four-on-the-floor beat, a bass line).

**Opening it**: `?scenario=crag` (the Crag that was a scene of its own: now an alias, SCENARIO_ALIASES,
to the gym; the place keeps its own clock, an October evening at 18:36, its busiest hour; its camera from the lobby over the bouldering hall,
walking in by the door) and `?scenario=climbGym`; in the Port city by its door on the main avenue. The
natural crag's three faces and climbers are kept as data (`CRAG_ROCKS` in src/scenarios.js) for the
climbing tests.

The place: 48.2 × 16.2 × 38.1 m at 0.3 m (1.12 M cells), built in ~0.2–0.4 s in node; its walls' holds found in a worker
(0.1–1.6 s a wall in node, the rope walls the longest). Its cost with its people: people-and-ai.md.

## The railway: the Port city to Eastgate

A double-track electric line runs east along the coast from the Port city's station to
Eastgate's, a second city 600 m further on (src/portCity.js places `railway` and `city2`; the
plan: src/rail/plan.js; the line as tracks: src/rail/line.js; the models: models/rail.js; drawn:
render/rail.js, render/railTrain.js). Left-hand running, as in Belgium: track A (the northern)
eastbound, track B westbound, 5 m apart.

- **The stations** lie in a strip along each city's north edge, kept clear of roads by its
  layout (`cityLayout({ …, rail: { from: 'e' | 'w', name } })`: its north street moves to z 52,
  the station's front; the layout's `stations` give its rects, its entrance on that street's
  pavement with its road, as a building's, and its spots: the hall, the platforms, the
  footbridge's ends, for the city's life). The city's level is one voxel over its ground; the
  tracks lie on the ground itself, in a trough a metre down (models/cityStreets.js leaves it
  open), so **the platforms are the city's level**: no step from the street to the platform, none
  from the platform into the train (its floor 0.8 m over the rails, the rails 0.2 m over the
  ballast). Side platforms (75 m; platform 1 by the building on track B, platform 2 across on A),
  their coping, tactile strip and yellow line; canopies on Y columns with a glazed strip, the
  lights, name boards, platform numbers, departure screens and a clock under them; benches and
  bins. The building: a glazed hall between brick ends under a roof with a deep overhang, the
  name in lit letters; inside the ticket office, two ticket machines, the big departure board, a
  clock, benches, a kiosk. A footbridge over the tracks: stairs of 38 steps (0.17 m) with a
  landing, handrails, a glazed deck, lift towers. Both termini: buffer stops, a crossover in the
  throat. Eastgate (`CITY2_SEED` 31) has its centre district by its station
  (`cityLayout({ …, centre })`).
- **The railway** place (a metre's voxels, the track drawn instanced: cheap): the line on the
  polder, up a 2 m embankment (a gentle 2.4 % at most) to a truss bridge over the river, down
  again and through a cutting in a low ridge (models/portCoast.js `railwaySurface`: the bed, its
  1 : 1.5 slopes, the river, the ridge; the land drawn round the places has them too); a lane
  crosses it at a level crossing (half barriers on the right of each way, their lights and
  St Andrew's crosses); fences either side.
- **The line drawn**: ballast with its shoulders, concrete sleepers every 0.6 m and their clips
  (instanced), rails (head, web, foot), crossovers, buffer stops; the overhead line: H-beam masts
  between the tracks every ~45 m, their cantilevers with insulators and steady arms, the
  messenger wire sagging between them, droppers, the contact wire 5.3 m over the rails
  zig-zagging ±0.2 m; signals on the left of their tracks (red, yellow, green lamps).
- **The train** (src/rail/trainData.js: data, no three.js; render/railTrain.js `buildTrain`;
  both from src/rail/train.js): an EMU of 3 cars (2–4), 20 m bodies on a 20.5 m pitch, 2.84 m
  wide; two pairs of sliding plug doors a side per car (x ±5.2, 1.3 m wide); a cab at each end
  (sloped windscreen, the driver's desk with its screens and master controller, his seat, the
  partition with its door), open gangways with bellows, seats in bays of four (moquette, shells,
  headrests, armrests, tables by the windows), vestibules with grab poles and glass screens,
  luggage racks with handrails, light strips, information screens; the pantograph raised on the
  middle car, bogies with their wheelsets, discs and springs. The `railTrain` model (models/rail.js,
  in Edit world's Railway group) is a unit standing at a platform; in the Port city world the
  units are the running service's (render/trains.js; their timetable, signals, doors, riders and
  the cab are in [Vehicles: the railway](vehicles.md#the-railway-trains-between-the-port-city-and-eastgate)).
- **Fully accessible: walk bodies.** A metre's voxels cannot give a 0.17 m step or a floor 0.8 m
  over the rails, so the train and the footbridge are modelled meshes with a collision body of
  boxes (sim/walkBodies.js, `world.walkBodies`: a model's `walkBodies`, placed by the
  voxelizer): floors (with the doors' gap fillers out over the platform's edge, the gangway
  plates), walls with doorways, door leaves (left out while `open[door]`), seats, the cab's desk.
  The walk-through (walk/walk.js) stands on the voxels' floor or a body's, whichever is higher,
  and is stopped by either; the seats are `world.seats` (E to sit). A moving car is the same body
  with its `origin` and `yaw` set each step (src/rail/aboard.js). A body that heels and pitches (the
  frigate's decks under way: src/ship/frigateDecks.js) gives its whole rotation `R` instead of `yaw`
  (sim/walkBodies.js: `toBody`, `fromBody`, `bodySolidAt`, `bodyFloorAt`, `bodyAt`).

**The contract** (src/rail/line.js, for the trains that run): `railLine()` → `{ tracks, stations,
signals, crossings, crossovers, order, floor }`; tracks per place in their direction of travel
(`A@city → A@railway → A@city2`, `B@city2 → B@railway → B@city`: `next`/`prev`; a train leaving
one enters the next at s 0), their `points` (world, the rails' top, every 5 m), `length`,
`speed` limits; stations one per platform (`track`, `at`, `from`/`to`, `stop`: where a head
stops, `platformSide: 'left'`); `pointAt(track, s)` → `{ p, dir, grade }`; a car's pose
`carPose(pointAt(track, s_head − (k + 0.5) · 20.5))`. The renderer reads `world.rail`:
`aspects[signalId]`, `crossings[id].down` (0..1) and `.warning`, `departures` (else a
quarter-hourly service), `clock`.

| Place | Build | A step (dt 0.2) | Drawn |
|---|---|---|---|
| Railway (600 × 16 × 60 m) | ~0.9–1.5 s, 70 k solids | ~28 ms | the line ~180 k triangles in 32 meshes (sleepers and clips instanced) |
| Eastgate (300 × 41 × 300 m) | ~2.0–2.6 s, 236 k solids | ~100 ms (its life) | its station ~13 k triangles + text panels, the line ~92 k |
| A train of 3 cars | | | ~37 k triangles, ~40 meshes a car (each door leaf its own) |

(node, one core, a loaded machine: test/railway.test.js.) Tests: test/railway.test.js (the
line's continuity and chaining, the platforms level with the train's floor, the stations on the
cities' streets, a walk from the street over the footbridge into a standing train, along it into
its cab and through its gangway, the cars' colliders, Eastgate, the places joined both ways).

## Known limits

What the places do not do yet, and what still looks wrong (moved from docs/TODO.md on 2026-11-28;
the ones to act on are also items in the three plans indexed by [docs/TODO.md](../TODO.md)).

- The forest floor and its webs ([PLAN3 phase BP](../plans/PLAN3.md#phase-bp--the-forest-floor-mushrooms-grass-wildflowers-and-webs-in-the-trees),
  ?scenario=forestFloor): the ground cover is not trampled (only the webs tear when walked through);
  the mushrooms and flowers do not burn as fuel (they wilt and vanish in the heat, the fire is the
  voxels'); no dew on the mushrooms and flowers themselves; the shade is the crowns' at the start (a
  crown burnt away does not move the mushrooms); webs are not rebuilt by their spiders after tearing;
  the scenery seen from afar (render/scenery.js) leaves the ground cover out; the great forest's
  webs and wildflowers and the showcase scene have only been checked in node: none of it has been seen
  in the browser yet (the close-ups of the mushrooms, the meadow and the dewy webs are still to take).
- The king's feast ([PLAN3 phase BT](../plans/PLAN3.md#phase-bt--the-kings-feast-and-the-jesters-fire-show)):
  not yet tuned in the browser (the clips, the shots, the hall's light). The servants walk straight
  lines through the hall (not the voxels' paths); a servant's dish and jug, the minstrels' lute and
  tabor and the jester's torches are drawn at the figure, not held in its hands (no hand props on the
  figures yet). The guests stay seated through a fire in the hall (they flinch, they do not flee).
  The king's and the knights' dress is plain data (`FEAST_DRESS`), to be unified with the animals
  branch's king on his war elephant and its knights.
- The castle's court and approach ([PLAN3 phase BR](../plans/PLAN3.md#phase-br--the-castles-court-and-its-approach)):
  not yet seen in the browser (every drawn piece, render/castleCourt.js, is built and stepped only in node). The castle's walls, towers and keep are still drawn as the smooth voxel surface, not modelled
  masonry like the court's pond, fountain wall and ditch. On an alarm the guard who raises the
  drawbridge is not seen walking to the windlass (a fit guard within 45 m is enough). The pond's level
  is kept by moving its top layer's mass (the surface drawn at the voxels' tops): a bucket or a fire
  does not show as a lower level. The bridge and the portcullis are worked apart; cars only drive on the
  bridge when it is fully down (it is voxels then; moving it is a walk body only).
- The docks and the shipyard (models/docks.js, src/ship/shipyard.js,
  [world-and-places.md](#the-docks-and-the-shipyard-the-fantasy-world),
  [vehicles.md](vehicles.md#the-shipyard-a-damaged-ship-mended-srcshipshipyardjs),
  [PLAN3 phase BL](../plans/PLAN3.md#phase-bl--the-docks-and-the-shipyard)): the quay seen in the
  browser once, but the yard at work, a repair and the hull on the stocks getting on never (node
  tests only); the shipwrights and the captain give way to each other and to you but are the yard's
  own figures on its ways (not the voxel walkers, not hurt by fire or shot); a repair puts her voxels
  back, but a part of her hull's drawing gone with them is not drawn again; you hear the captain's
  talk with the master in the dialogue box but cannot answer; one ship in hand at a time; only
  frigates (open boats have no such damage); the far stand-in figure shows the apron and the coats as
  colours only; from the village the docks are the frigate's place's stand-in; the place costs
  ~24 ms a step in node (21 ms before the quay; its grid is 1.58 M cells for 0.86 M: the passes over
  every air cell are what is left of the difference).
- The sea colossus's figure is a smooth mesh over its hidden voxels: soot, heat and spalling on it
  no longer show (its voxels still take them).
- The road edges' bands are the city's carriageways only (not the pavement's edge to the lawn,
  nor the Fantasy world's dirt roads).
