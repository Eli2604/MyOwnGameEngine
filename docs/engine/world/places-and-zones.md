# Places, zones and areas side by side

How a big world is split so that only part of it is simulated: **zones** (each its own voxel grid), **places** (zones
laid out in one world frame, seen as boxes from afar), **areas** (places in the open that you walk and drive across
without a stop) and the indoor places drawn with their surroundings. Also the scene file's keys for all of this.
The worlds that use it: [the carrier's world](carrier-world.md), [the Fantasy world](fantasy-world.md),
[the Port city](port-city.md).

## Zones

A scene can be split into **zones** instead of having one `world` and `objects` (see [the scene file](#the-scene-file)).
Each zone has its own voxel size and size, so a big scene costs only what the zone you are in costs. The carrier
scene, for example:

| Zone | Voxel size | Size | Cost per step |
|---|---|---|---|
| Flight deck (210 × 48 m, 16 jets) | 0.5 m | ~115k solids | ~55 ms |
| Below deck: corridors, mess, berthing, store room, server room | 0.2 m | ~70k solids | ~25 ms |
| The island | 0.4 m | ~20k solids | ~20 ms |
| The catacombs under the island | 0.2 m | ~56k solids | ~40 ms |
| The spaceship in orbit | 0.2 m | ~52k solids | ~35 ms |

- **Built** (sim/createSimulation.js) the first time it is needed (main.js `zoneSim`), from its description
  (main.js `zoneDesc`: its world, objects, weather, exposure). A zone in the open that the camera sees big enough
  (main.js `updateProxies`) is built ahead in a worker (sim/prebuild.js, sim/prebuild.worker.js: its world only, not
  simulated), and taken as it is when you go there. Indoor children of the zone you are in (an HQ corridor, a city's
  building insides within 40 m of the camera: `interiorsNear`, src/world/gen/city/cityPlace.js `prebuildNear`) are built ahead
  too, so a door opens at once. A worker that fails is tried again a few times; the worker must not import anything
  that needs a bare `three` import (test/seamlessAhead.test.js walks its imports).
- **Simulated**: only the zone you are in steps (and, for areas, the near neighbours: below). Every other zone built
  is frozen as it was left (`zoneSims`); fire, smoke and damage are kept when you come back.
- **Moving between zones**: models connect zones with `portals` (`{ p, r, to, label, arrive? }`). Pressing **E** at
  one switches zone (main.js `switchZone`) and puts you at the portal there that leads back (its `arrive` point):
  hatches, ladders, stairs, signposts, waystones, boats. A place's box can also be clicked (`goToPlace`). Trains
  (`followTrain`), the frigate (`followShip`) and the jet (player/flight.js `followZone`, once 1.5 m inside) carry
  what is on them across. What you carry, your health and your air are the walk's and go with you.
- **Drawn**: the zone you are in by the view's renderers (render/view.js `setWorld`). Each other zone by a stand-in
  (render/proxies.js: columns of the top voxel's colour, or a placeholder box, hill or hull before its world is
  built; a zone's `proxy.cell` sets the column size) and by render/scenery.js over it, by its size on screen:
  coarse voxels and its objects at the middle distance, its full smooth surface near (below).
- A zone's `timeScale` applies while you are there.

## A world of places

With `"places": true` the zones of a scene are **places** of one world: each a zone of its own voxel size laid out by
its `origin` [x, y, z] in one frame, with a `label` (its name in the overview) and optionally its own `timeScale`.
Places of the same `group` are neighbours.

- **Zoomed out** each place is drawn as a box at its true location and size with its name over it
  (render/places.js); close up, its scenery: the place you are in as its voxels, the others as their stand-ins (their
  last state, render/proxies.js) and scenery. Click a box or its name and it becomes the place that runs (built the
  first time); the others wait where they were.
- **In Play** (not walking or flying) looking at a neighbour (the orbit's target in it, panned or zoomed to) does the
  same, the camera and its orbit point carried over together (FEAT-318: by the camera's own place the region's and
  Fantasy's start cameras, beside their place, handed over at once and the orbit point jumped to a metre ahead of the
  camera; [the region](region.md#seen-from-afar-the-camera-the-load-and-the-frame-feat-318-wp-region2)). Walking or flying, the
  world is its scenery (no boxes) and areas are crossed on foot or by car (below).
- **Places inside or under another** (below deck, the catacombs under a church, a building's inside) have no
  `origin` but a schematic `box` for the overview; they are reached by their portals.
- **Edit world** lists the places at the top of the outliner (outdoors, indoors, underground or sealed; size; voxels;
  a click goes there) and shows their outlines and names all the time. Where a place puts you down when you
  deploy is set by the sub navigation's 🪂 *Deploy here* and its ▶ deploys ([the scene's starts](../editor/editor.md#the-scenes-starts-fire-deploy-walk-in), FEAT-380).

## Areas side by side

An **area** is a place in the open: it has an `origin`, and is not a building's inside (`interior`, `indoor`) nor a
place under another. Areas are walked and driven across without a stop, and the ones next door are drawn as if they
were close. The rules are in sim/areas.js (tests: test/seamless.test.js, test/seamlessAhead.test.js); the budget is
the `areas` section of the quality table (render/quality.js, read at run time through `LIVE.areas`):

| Tier | Drawn in full (nearest) | within | Stand-in past | Neighbours run within | at | Memory | Dropped past | Neighbour people (within) | lights | traffic |
|---|---|---|---|---|---|---|---|---|---|---|
| ultra | 3 | 260 m | 2600 m | 120 m | 8 steps/s | 2400 MB | 300 m | 600 (260 m) | 4 | 300 |
| high | 2 | 180 m | 1800 m | 90 m | 5 steps/s | 1600 MB | 250 m | 400 (180 m) | 3 | 200 |
| medium (the laptop) | 1 | 120 m | 1200 m | 60 m | 2 steps/s | 1000 MB | 200 m | 200 (120 m) | 2 | 120 |
| low | 1 | 60 m | 800 m | — (parked) | — | 700 MB | 150 m | 80 (60 m) | 1 | 40 |
| lowest | 0 | — | 500 m | — | — | 450 MB | 100 m | 0 | 0 | 0 |

(Keys: `full`, `fullNear`, `coarseFar`, `simNear`, `simHz`, `memMB`, `dropFar`, `people`, `peopleFar`, `lights`,
`traffic`.)

### Open edges

The world that runs has `w.beyond` (main.js `areaBeyond`; edges from every area in its own frame: `edgesOf`): past its
edge, the area beside it, if built. The ground there (sim/ground.js `groundAt`: the walk's floor, the wheels, the
people), what is hard there (sim/cars.js `hardIn`), the walk's edge (player/walk.js `blocked`) and the car's collider
(physics/vehicleCore.js `beyondSolid`) are that area's, in this one's frame. An area not built yet is asked for at
once and the edge holds until it is; a car driven up to it is braked short of it (player/carDrive.js `holdEdge`). A gap
of up to 6 m between two areas is bridged: the nearer one's edge carried on (`BRIDGE`).

### Crossing

Every frame after the walk's step (main.js `followBorder`): you on foot, or the car you drive, 5 cm past the border
(in a gap: once nearer the other area) cross.

- The next area becomes the one that runs (`activateZone`, the camera kept where it is in the world); you are moved
  into its frame (`shiftPoint`: the same place in the world, your heading, motion, carried things, air and health).
- Your car goes with you (sim/areas.js `carryCar(…, { voxels: true })`): off the list of the area it leaves, onto the
  next one's with its speed, spin, engine and people. Its voxels are held aboard while it straddles the border and
  laid in the next area once all of it is over (`landCarried`, under an owner of that world's, `w.carOwners`). Until
  then it is drawn as its shaped body (render/cars.js `carried`).
- The surface the scenery drew in full is taken by the view as it is (render/worldSurface.js `adopt`), and the
  surface of the area left is given to the scenery: no meshing again either way.
- **What flies over a border flies on** (sim/projectiles.js `carryFlying`): an arrow, bolt, grenade, stone, canister
  or rocket (sim/explosions.js `stepProjectiles`), or a tank's shell (sim/tankGun.js) goes into the next area's list
  in its frame with its motion, and is stepped there at the full rate (main.js `flyNeighbours`). What flies out of a
  neighbour comes on into the area you are in.
- **The weather and the time** are the scene's: an outdoor area without weather of its own uses the scene's settings
  (main.js `settingsOf`); the sky's clock and the weather's drift are the scene's, so light, wind and rain go on
  across the border. Each area's simulation keeps its own `world.time`.

### Made ahead

So that the crossing frame is short:

- **The area you go to** (main.js `prepareNext`: the nearest area to a point 3 m ahead of you, not to the camera) is
  asked for at `AHEAD` priority in the worker (sim/prebuild.js); an area within 40 m of the camera is urgent and stays
  urgent while near (`touch`), so it is not let go and built again. While one near waits for room, no place only seen
  is built.
- Within 40 m of its border its view is made ahead, a few ms a frame (render/view.js `prepareWorld`): props
  (render/props.js `prepare`), trees and grass (render/trees.js `make`/`prepare`), their programs compiled, the sea's
  mesh and depth (render/ocean.js `prepare`), the island group's heights and mesh (render/archipelago.js, kept for
  the last three zones, sampled 6 ms a frame within 20 m of the border, one material kept across crossings). Then it
  gets its simulation and its first step on a frame of its own; no neighbour steps in the 2 s after a crossing.
- The stand-in of the area you are in is made ahead (render/proxies.js `prepare`, `stash`), and what the scene draws
  is prepared for the sweep (render/view.js `preSweep`; the sweep itself a few frames after the crossing).
- The crossing's frame itself only remakes the places' list (main.js `updateProxies(true, light)`); the surface's
  shading memo is kept across worlds (render/worldSurface.js `memo`), its chunks hashed a share a frame
  (`findDirty`, `hashMs`).
- **Kept across a crossing**: the area left keeps its trees, props and smoke points (render/quality.js `keepPlaces`)
  and its air on the GPU while it runs near; render/cars.js keeps the shaped cars per world, render/trains.js the
  line's units, render/grassFur.js the grass grid; a material drawn two ways waits for each way's program
  (render/asyncCompile.js, compiles started 10 ms a flush).
- The area left is drawn again without a long frame: render/scenery.js builds its props a prop a step
  (props.js `setWorldSteps`), its trees and grass a tree or a patch a step.

### Drawn as if close

render/scenery.js ranks the areas by the camera's distance to their boxes. The nearest `full` within `fullNear` are
drawn in full (their smooth textured surface, props, trees, torches and doors, with the same renderers as where you
are), however small on the screen; farther, by size on the screen: coarse voxels (cells of ~0.5–0.8 m coloured as
their top voxel) and objects; past `coarseFar` only the stand-in. The full look of the next area is built in the
background a few ms a frame (a coarse chunk's samples made in the mesh worker, render/mesher.js `coarseSamples`;
8 ms a frame, 12 with room).

**The coarse level** (render/scenery.js `coarseSurface`, numbers in src/files/rules/scenery.json `coarse`; WP-FANTASYLOAD,
FEAT-279): only the ground is merged into cells (`merged`: the ramped ground, rock, water and the trees' voxels, which
the trees' meshes are drawn over), each cell open to the sky as high as its top voxel (`fitTops`: the shore and the
terraces in steps of a voxel, not of a cell). What is built of voxels (the Fantasy island's house, mill and tavern, the
castle's and the temple's stone) is drawn as the open faces of its own voxels, one instanced mesh for each side, with
the cells' material: from the harbour village the island's house was a lump of 0.8 m cells. At most `maxFineFaces` a
place (the castle 69 k, the temple 29 k, the island 19 k); more, and it is merged with the ground as before.

**A neighbour's life** (render/scenery.js `neighbourLife`), within the tier's budget: its people (`w.enemies`) as the
far crowd's figures (render/crowdFigures.js), its ponds' and channels' water (render/waterSurface.js
InlandWaterRenderer; the sea is the one sea round you), its nearest burning torches and fires lit through the light
rig (render/lightRig.js `requestLight`), and a city's residents out of doors and its traffic (render/cityLife.js
`maxPeople`/`maxCars`) once it runs. A zone made to run from its description carries the zone as createSimulation
reads it, so a city crossed into gets its life (its commuters are left out: the railway and the terminal are
attached to the place that runs).

### Neighbours run, far ones are let go

- **Near ones run** (main.js `runNeighbours`): a built neighbour within `simNear` steps at `simHz` (one step at a
  time, one area a frame, never on a frame already over its budget), so its fire, people and traffic go on while you
  look at it; the area you left keeps running at that rate while you are near its border. A place left does not take
  the voyages back when it steps as a neighbour (world/transport/sea/voyages.js `idle`). Farther ones are parked as they were.
- **Memory** (main.js `trimAreas`, once a second): the worlds built ahead get 60 % of the tier's `memMB`
  (sim/prebuild.js `maxBytes`: 600 MB on medium); of the areas left and parked farther than `dropFar`, the farthest are
  let go while the total is over it: their simulation disposed (built again from the scene if you go back: what
  happened there is lost), their drawing freed with the renderers' own dispose. Indoor places are not areas and are
  kept.
- `window.fire.areas` (stats: crossings with their ms, areas dropped, neighbours' steps, bytes held; `list()`,
  `beyond(x, z)`, `zoneSims`) is for measuring from the console or a test driver.

**Measured** (the Port city, harbour ↔ highway on foot, medium, headless on the loaded laptop, a normal frame
50–67 ms): the crossing's own work 60–90 ms, the worst frame within 1.5 s 217–400 ms: not yet the wanted two frames
(the frames after it carry the new area's first steps, GPU uploads and a shadow program;
[rendering: areas side by side](../rendering/areas-side-by-side.md#costs)). History and the
measurements of each step: PLAN3 [FS](../../plans/history/plan3-fo-fz.md#phase-fs--areas-side-by-side-walked-and-driven-across-the-one-next-door-drawn-as-if-close),
[FU](../../plans/history/plan3-fo-fz.md#phase-fu--areas-side-by-side-finished-the-crossing-made-ahead-the-neighbours-life-what-flies-over-the-citys-kerb),
[GF](../../plans/history/plan3-ga-gq.md#phase-gf--areas-side-by-side-the-rest-the-crossing-made-ahead-the-builds-off-the-page-cars-over-borders),
[GL](../../plans/history/plan3-ga-gq.md#phase-gl--the-frames-after-a-group-is-placed-a-crossing-and-a-boat-put-on-the-water-p1engine).

## The place round an indoor place

Inside a building in the open (the HQ corridor in the camp, a city building's inside), the place it is `within` is
drawn round it as the places beside one in the open are (main.js `updateProxies`, src/files/sceneKeys.js
`surroundingsOf`; render/proxies.js, render/scenery.js, from its world built or built ahead), placed by the indoor
place's `box`. The building that holds it is cut away over that box from its floor up (render/scenery.js `setCut`:
clipping planes on the materials only the scenery and the stand-ins draw with), and its ground is that place's sea
out to the horizon (render/view.js `setSurround`) instead of a plain floor. Nothing is drawn round it until that world
is there; from inside, the other places in the open are not built ahead for it. On in Edit and in Play (main.js
`SURROUND.play`). Measured (headless Edge, SwiftShader, the camp at its coarse level): at eye height in the corridor
48 → 64 draw calls, 125 k → 323 k triangles; zoomed out 43 → 94 calls.

**Not drawn round**: a place with a hand-placed box and no `within` (the catacombs under the church), a turned one
(`boxTurned`: its box, square to the world, is not its outline; some of the city's building insides), one within an
indoor place (the lower decks), one within a ship afloat (below deck), or one whose `view.surroundings` is `false`.

## The scene file

Scenes are files: public/examples/scenes/<id>/ (`project.json`, `<id>.scene.json`), listed in
public/examples/scenes/index.json and read by src/files/sceneKeys.js (`sceneFiles()`, `pageScenes()`; aliases
`SCENARIO_ALIASES`; helpers `cloneScene`, `zoneScene`, `placeOrigin`, `placeBoxes`); `?scenario=<id>`,
`?project=<id>` and `?scene=<id>` open one. `node scripts/scenes.mjs check` validates them
([PLAN3 HE](../../plans/history/plan3-hc-hi.md#phase-he--scenes-from-their-files-scenessource)). One world:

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

Objects can stand on something with `"y"` (metres above the ground, or `"auto"`: on the surface under them), and hold
objects of their own (`"children"`, in their frame; a child `{ "type": "place", "key", "name", "world", "view",
"objects", "x", "y", "z" }` is a place of its own: [objects of objects](models.md#objects-of-objects)). Zones:

```jsonc
{
  "name": "Carrier", "weather": { … }, "startZone": "deck", "places": true,
  "zones": {
    "deck":  { "name": "Flight deck", "world": { … }, "view": { … }, "objects": [ … ], "origin": [0, 0, 0] },
    "below": { "name": "Below deck",  "world": { … }, "view": { … }, "objects": [ … ] }
  }
}
```

Zone keys: `origin` (in the open; the jet and rockets travel between such zones), `box` (a schematic box for a place
without an origin), `within` (the place it is in; a portal `to: '..'` leads there), `label`, `group` (neighbours),
`timeScale`, `weatherOf` (share another place's weather), `proxy` (`cell`: the stand-in's column size), `interior` /
`indoor`, `view.target` (what the camera looks at, else the box's middle), `view.surroundings`. `liftPlaces` (run when
a scene loads and on `cloneScene`) makes each `place` child a zone of the scene.

## Limits

- The crossing still costs a few long frames (see above); not yet the wanted two.
- Areas parked past `dropFar` are let go when memory is short: what happened there is lost.
- A car over a border was checked in node (test/seamless.test.js), not in the browser.
- Indoor places are not areas: they are entered by doors and portals only.
