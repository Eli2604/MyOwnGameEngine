# The simulation core: events, random numbers, ids

Three things every part of the engine shares, each done one way ([PLAN3 DZ](../plans/history/plan3-do-dz.md#phase-dz--engine-core-one-event-queue-separate-random-streams-per-world-ids);
the [engine audit](engine-audit.md)'s #2, #4 and hazards 6, 7 and 9).

## The world's events (src/sim/events.js)

Everything that happens once (a blast, a shot, a glass broken, a radio call, a door forced, a line
said) is an event `{ type, pos?, time, name?, ... }` in `world.events`. Many things react to them:
the view's flashes, the sound, the shards and sparks, the subtitles, the story, the films, the city's
residents and police, the sim's ice, snow, cups, furniture and surveillance.

`world.events` is an **EventList**: an Array (push, filter, some and indexing work as before) that
numbers each event pushed (the number kept beside it, not on the event) and keeps itself bounded:
past `MAX` (8192) events the oldest are dropped down to `KEEP` (4096). No consumer keeps an index
into it; each reads through a **cursor** that remembers the number of the last event it saw:

```js
import { emit, cursor, recent, trimEvents } from '../sim/events.js';

emit(w, { type: 'glass', pos, time: w.time });           // or w.events.push(...): the same
for (const e of cursor(this, 'shards', { from: 'now' }).read(w)) if (e.type === 'glass') burst(e.pos);
```

- `cursor(owner, name, { from })`: the consumer's cursor, one per owner (a renderer, a sound
  engine, a world, a state object) and name, kept in a WeakMap (never written into a save).
  `from: 'start'` (the default) reads a list from its oldest event, `'now'` only what is pushed
  after the cursor first sees it.
- `cur.read(src)`: the events new since the last read, oldest first (a world, whose `.events` is
  read, or a list). A different list than last time (a new world, `w.events = []`) starts the
  cursor again. A trim, a stage's splice or `length = 0` never makes it miss or repeat an event; a
  cursor more than `KEEP` events behind loses the oldest (counted in `cur.missed`). An event pushed
  while a consumer is reading comes at its next read.
- `cur.reset(list?, from?)`: start again (a renderer's `setWorld`; with no list: on the next list
  read, as a new world would).
- `worldCursor(owner, w, name, opts)`: one cursor per owner and world, kept while the owner looks at
  another (the films moving between their places read each place's events on from where they left
  them).
- `recent(w, n, keep?)`: the last n events that pass, scanning back (a log of the last few).
- `trimEvents(w, keep)`: drop all but the newest (the rig's dragon and phoenix stages).
- `eventsOf(w)`: `w.events` as an EventList (a plain array, a test's or a stage's world, is upgraded
  in place on the first read).

The HUD's event rows read through a cursor too (the last two said), no longer filtering the whole
list every update.

## Random numbers (src/sim/rng.js)

Three kinds, kept apart so that what the renderer and the audio draw never changes what the
simulation does:

- **The simulation's stream**, `simRandom()`, everywhere in sim/, ai/, ship/ and city/ (in place of
  `Math.random()`; a function with a `rand = simRandom` parameter takes another generator). A
  seeded sfc32 whose state (four numbers) a saved game keeps (sim/snapshot.js, the meta's `rng`):
  a game loaded plays on as it would have, and a test, a replay or a save does not depend on the
  frame rate, the quality tier or anything drawn between the steps. main.js seeds it
  (`seedSim`) once at start. The simulation's own `sim.rand()` and the physics' `world.rng` are
  seeded generators of their own.
- **`Math.random`**: the browser's own, for the renderer, the audio and the UI (sparks, grain, voices:
  never saved, never replayed). A function of sim/ that only the renderer calls keeps it
  (sim/clouds.js `stormCoreNear`, the lightning's place).
- **Seeded generators for placement and looks**: one function per family, giving exactly the numbers
  the local copies they replace gave: `mulberry32(state)`, `parkMiller(seed, open?)`, `lcg(state)`,
  `xorshift32(seed)`, `lcgOn(M)` / `mulberryOn(o)` (a state kept on an object, saved with it), and
  `hash01(a, b, c)` (no state: the same thing at the same place).

For tests and headless runs: `seedRandom(seed)` (test/seed.js `seed(n)`) seeds the simulation's
stream (the numbers it gave before, when it was Math.random) and gives Math.random a seeded stream of
its own; `restore()` gives both back. `simSource(fn)` draws the simulation's stream from a generator
for a while: the headless films (src/intro/introStage.js, src/office/officeStage.js) draw both their
Math.random and the simulation's from one seeded generator, so the films play as before.
`randomState()` / `setRandomState(s)` save and restore it.

Until main.js seeds it, the stream starts from `Math.random` (a node test that does not call `seed`
gets a different stream each run: a test whose outcome hangs on how a fight or a school goes calls
`seed(n)` first, as test/swords.test.js's knight and test/seaLife.test.js's school do since WP-FIX8:
unseeded, the knight made no cut in 2 of 20 streams and the school did not scatter in 6 of 20). A draw that decides how a scene goes and is made in its
simulation's step takes the simulation's own `sim.rand()` (seeded, kept with the simulation), with
`simRandom()` only when there is no simulation: the frigates' jitter (vehicles/ship/frigateWorld.js).
A number that only needs to differ thing by thing takes no stream at all: a frigate's first lookout
in a fight (ai/commanders/battle.js `stepBattle`, `lookPhase(seed, index)`: `hash01` of her seed and
her index in `world.frigates`). ENG-139: drawn from simRandom, the boarding in
test/frigateTactics.test.js failed about one run in three; drawn from `sim.rand()`, the one draw moved
everything the kraken drew after it (test/krakenForces.test.js's golden: drag → lurk, no submerge);
from the ship's own seeded `rnd` both ships got the same phase. The phase decides how the first pass
goes: over a 4 × 4 grid of the two ships' phases the seaBattle scene's first pass gave 2 to 14 hits in
720 s (fewer than 4 when the British first looks at about 0.6 of a sweep and the Spaniard sooner: one pass, the
ships draw apart past `battle.open` and take minutes to close again).

Not yet on the simulation's stream: the player's own code in walk/ (a shot's spread, the jet's and
the car's controls: it runs per frame, not per step) and the rig's stages (rig/).

## Ids (src/sim/ids.js)

The numbers given to a ship's men and tasks, a grenade, a helicopter (`heli${n}`), a physics body and
shape, an ape or monkey troop, the giant spider, a camera round, a torpedo, a rope, a city agent are
named counters: `idCounter(name)` → `{ n }` (`++c.n`), `nextId(name)`. A snapshot's meta carries
them (`idState()`) and a load moves each past what the save had (`restoreIds`), so a game loaded
into a fresh page never gives an id it loaded. (`resetIds()` is a test's fresh page.)

## The ground and the water at a point (src/sim/ground.js, src/sim/waterBody.js)

PLAN3 EC. "How high is the ground here, and what is it" has one answer for everything that stands,
lands, falls or drives: `groundAt(w, x, z, opts)` → `{ y, kind, material, mat, i, owner, rubble,
water, normal, slope }` or `null`. "Where is the water" has one: `waterAt(w, x, z, opts)`
(sim/waterBody.js, the same function as `waterBody`: `{ kind, surface, bed, depth, flow, open, mat,
i }` or `null`). A caller says with the options what it stands on; the rules are the module's.

What counts as ground, reading a column down from `from` (default the world's top; the scan starts
at the world's `colTop` when that is lower and the world's lists are fresh):

| what | ground? | kind | option |
|---|---|---|---|
| air | no | | |
| water, a spilt fuel, molten metal (fluidity ≥ 0.95, F_LIQUID) | no: reported as `water` (m over the ground) | `water` / `liquid` | `liquid: true`: its top is the ground |
| water under ice that bears `load` kg (default 80); lake and sea ice (sim/ice.js) | yes | `ice` | `ice: false`, `load` |
| a car's own voxels (`w.carOwners`), a boat's (`w.floats`), what lies on them | no | `deck` when asked | `through` without `'vehicles'` / `'boats'` |
| a tree's voxels (its owner in `w.trees`) | no | `tree` when asked | `through` without `'trees'` |
| leaves, needles, twigs, a tree's thin wood (sim/undergrowth.js `plantAt`) | no | `plant` when asked | `through` without `'plants'` |
| tall grass (the blades over the turf) | no | | `through` without `'grass'`: a man, an animal stand on its top |
| a voxel drawn as a mesh (F_HIDDEN) | yes | | `through` with `'hidden'` |
| rubble (F_BROKEN), what is falling (F_FALLING) | yes | `rubble` | `solidOnly` |
| the terrain's materials (sim/groundEdit.js GROUND_NAMES) | yes | `ground` | `natural`: only these (under a roof) |
| anything else solid: a floor, a roof, a deck, a wall's top | yes | `structure` | |
| a walk body's floor (sim/walkBodies.js: a railway car, a station) over the voxels | yes | `body` | `bodies: false` |
| the sea (`w.sea`, not in a vacuum, not a ship section's own sea, not inside `w.sea.box`) | no: `water` over a lower bed | `sea` | `liquid`; `sea: false` |

`through` defaults to `'vehicles,boats,trees,plants,grass'` (a string, a list or an array; `'none'`
sees nothing through); `owners` (a Set) and `skip(i, m)` see more through (a boat's own hull, a
door being planned through, the dragon's turf); `depth` (m) looks no further down than that from
`from`; `normal: true` adds `normal` and `slope` (rise over run) from the neighbouring columns (four
more lookups). Off the world, an empty column, nothing within `depth`: `null` (with `liquid`, the
sea where there is one): the caller's own fallback says what that means (0, the sea's level, −∞, its
own height), never a hidden 0. `groundY(w, x, z, opts, fallback)` is the height alone;
`surfaceY(w, x, z, fallback = 0)` the top of whatever is there, the water's too (a flyer's height
over it); `seaLevelOf(w, x, z)` the sea's rule; `plantAt`, `treeOwners`, `vehicleVoxel`.

Who asks with what: a car's, the SUV's, the tank's and a bike's wheels and tracks `through:
'vehicles,grass'` and the leaves, needles and twigs, ≤ 8 m down (sim/cars.js `voxelGround`, on
sim/groundContact.js `groundTop(w, x, z, from, owns, false)`; it adds the grip and the road; carEnv's
`env.ground` adds the rut, the snow, the sinkage, the lake's ice); `groundTop` itself (a car's belly, the
marks, a boat's keel with its `owns`) the same, but what lies on a car is ground there, as it was and `wheelGround(env, x, z, from)` (null where there is nothing under a wheel: the
cars, the core cars and the bikes drop, the SUV falls, the tank stops at the edge; flat at 0 with no
`env.ground`); a man (ai/enemies.js `floorAt`, player/walk.js `floorAt`) `through: 'plants'` (he
stands on a car's roof, a bough, a train's floor, ice that bears him), ≤ 3 m for the soldiers; the
dragon `'plants'` and its own turf and ash; a bird the first thing down (none on the water); a
flare where it falls, the water's top too; a loose thing in a whirlpool the first solid; a tornado
and a quake the terrain under the roofs; the helicopter's and the shake's height over the ground
`surfaceY`; the ground cover and the editor's outlines past the trees, the plants, the water.

The water: `waterAt` sees a vehicle's or a boat's hull through (`own`), looks down from `from` (and
from under the water's top up to it), `puddles: false` for standing water only, `openDepth` for the
open sea past the world's edge (60 m; the dolphins' 30). sim/seaLife.js `waterColumn`, sim/cetaceans.js
`seaAt`, sim/waterWake.js `waterDepthAt`, sim/waterBody.js `waterLevel` (the physics world's
buoyancy: physics/forces.js's own `waterLevelOfWorld` is gone) and the soldiers' `waterAt` read it;
the modules under the car's import chain (sim/shake.js `waterAt`, sim/stirrers.js `waterSurfaceAt`:
waterBody imports the splash, the wake and the animals) read the same water from `groundAt`'s
`water` and `liquid`. test/lookups.test.js: a fixture of the sea, a pond, a deck, a vehicle, rubble,
a tree and ice, where every lookup agrees.

Cost: ~0.07 µs a call over turf (a column of terrain is a few voxel reads from its top; no cache is
needed); `normal` five calls.

## Navigation: one search, one grid, profiles, one steering (src/sim/nav.js, src/sim/navSearch.js)

PLAN3 EE. Every piece that finds a way searches with **one A\*** (`search` in sim/navSearch.js: one
binary heap, ties in the order pushed, no imports so any graph may use it) and, where it walks the
world, on **one grid** with the walker's **profile**; it follows its way by **one steering**.

| call | what |
|---|---|
| `search({ size?, start \| starts, goal \| isGoal, next(k, add), h, maxNodes, maxCost, stop })` | A\* (Dijkstra with no `h`). `size`: integer nodes in pooled typed arrays (no allocation, no clearing: a stamp per node); none: any keys in a Map. `add(to, cost, via?)`. Returns `{ found, end, expanded, closest (least h expanded: a partial path's end), g(k), prev(k), via(k), path(k) }`. |
| `PROFILES`, `profileOf(a)` | `man`, `crawl`, `dog`, `small` (a mouse, a rabbit), `horse`, `car`, `suv`, `truck`, `tank`: half width `r`, `height` (headroom), `step` up, `drop` down, `slope`, `wade` (m), `swim`, `doors` (opens unlocked doors), `climb` (link kinds it takes: ladder, rope, window, climb, stairs), `crush` (cars, trees, rubble, fences), `drive` (the drive layer), `offroad` (× a road's cost). `profileOf` takes a name, a profile, a car (by its spec: `wadeDepth`), a species' table, a man (crawling or not). |
| `navOf(w)` | the world's grid (`w._nav`, not enumerable: never saved): cells of `max(0.5 m, h)`, built lazily by tiles of 16 × 16 columns, each column up to 4 floors read down through `groundAt` (a man's rules: on a car's roof, a tree's bough, ice that bears 250 kg; not plants nor a door) with the headroom over each (to the first voxel a body cannot be in, 4 m at most), the water on it, what it is (road, rubble, deck, tree, ice, a walk body, a structure) and a door in it (its state read when searched). Air in a hill's shell is no floor. |
| `navChanged(w, box)` / the events | the tiles over a box dropped (rebuilt when next asked), the drive layer redone there, the version on and the path cache cleared. Read from the world's events (sim/events.js cursor, from now): `doorOpen`, `doorClose`, `collapse` (a wall down whole; not each sagging piece), `explosion` (its radius), `breach`, `treeFall`, `matLand`, `windowGo`, `webGone`, `navChange` (a scene's own); and `w.navDirty` boxes (a gate rammed). |
| `pathTo(w, profile, from, to, opts)` | `{ pts, partial, cost, nodes, version, ms }` or null: on the walk layers (8 neighbours, a step no higher than `step`, no deeper than `drop`, its headroom, its body clear of solids at its radius (`bodyBlocked`), not across a corner; water over `wade` swum (dear) or no way; a shut door by `doors`; links by `climb`) or the drive layer for a vehicle (below); string-pulled (a straight line where every column on it is as cheap as its ends; not across a link); not there: as near as it got (`partial`). opts: `maxNodes` (20 000), `cost(x, y, z)` (an extra: heat, smoke), `radius`, `cache` (by profile, cells and version; 512 kept), `smooth`, `gates`, `avoid`, `replan` (the last result: kept while the world's version and the goal's cell are the same). |
| `addLink(w, a, b, { kind, cost, both })` | a way the grid does not see (a ladder, a rope, a window, a climb), taken by the profiles whose `climb` has its kind. |
| `driveGrid(w)`, `planPath(G, a, b, o)`, `refreshNav`, `wadeDepth`, `GATE_COST` | the drive layer (ai/carDriver.js re-exports them as `navGrid` …): 1 m cells (2 voxels on a fine world), the lowest surface with 1.9 m of headroom (a bridge's deck, not the gully; turf from the floor up), drivable or not, road or not, the distance to the nearest undrivable, the water on it, the gates; what broke off and lies there is driven over. `planPath` by the vehicle's `wade`, `width` (1.6 m) and `offroad`. |
| `walkLattice(from, to, o)` | the fine lattice a man plans on near him (0.4 m through his start, so every start finds a 1 m doorway; any number of floors): the guards' `EnemyAI.path` (their floor, body, water, heat, smoke and plants as hooks), and by it the film script's walks and the patrols; its hook `cross` looks along each step for a thin wall between two points' probes (a one-voxel plasterboard on a fine grid: [FEAT-363 stage 4](physics/destruction.md#one-failure-rule-sheets-and-voxels-simfailurejs)). |
| `steerAlong(a, path, o)` | one step along a path for any kind: its next point (on once within `reach` or seeing past a corner), bent round the others near (sim/bodies.js `avoidOthers`, the world's `w.bodyGrid` or `o.others`) by the profile's radius; `{ ux, uz, slow, target, arrived }`. |
| `routeStep(sim, a, goal, s, o)` | a walker round what is in its way: its way by its profile (every 2 s), a step along it by `steerAlong` (the dogs, the animals). |

Who searches what (EE): the guards (`walkLattice`), the squad (its grid round the team with its
parkour links (vaults, climbs, drops; rock lanes; and, for a man whose own tree has them, the wall
moves: a wall run over a gap, a tic-tac up to a ledge, a cat leap, ai/wallLinks.js, FEAT-27: see
[the wall moves on the squads' routes](people/climbing-parkour-ropes.md#the-wall-moves-on-the-squads-routes-walls-that-are-not-straight-hands-and-feet-on-the-wall-feat-27))
and covers, on `search`), a car at the wheel (the drive layer, `planPath`), the street
people and the traffic (world/gen/city/streets.js `pedRoute`, `fleeField`, `carRoute` on `search`), a building's
rooms (world/gen/city/indoor.js), the monkeys' trees (sim/monkeys.js, was an O(n²) scan), the climbing gym's
way-points (sim/climbGym.js `nodePath`), the dogs and the animals (`routeStep`: a dog's, a mouse's,
a deer's or a horse's own profile; the man's lattice before), a group's members in the editor's
preview (`steerAlong` round each other). Not searches: a climber reading a face (ai/climbPlan.js, a
beam over stances, sliced across frames) and a ship's crew aloft (ai/crews/crew.js `aloftRoute`, its
segments laid out by the rigging).

Cost: see PLAN3 EE's table (the walk grid's build a tile at a time, its bytes, a man's way, a
cached one, an update). test/pathfinding.test.js: the search, the profiles' limits, a wall broken
opening a way, a tank through a pond a car goes round, 50 ways within budget and the cache, a ladder
link, the steering.

## The clock, the day and the sun (src/sim/clock.js)

PLAN3 EH (the [audit](engine-audit.md#17-clock-day-and-sun-p3-s)'s #17). The weather carries the
sky's clock (sim/sky.js: `time` in hours, `day` of the year or a `season`, `year`, `latitude`,
`longitude`, `utcOffset`, `clock` 'fixed' or 'running', `timeSpeed`); everything that asks the time of
day or where the sun is asks **`timeOf(src)`** (a simulation, or a weather), cached per weather and moment:

| field | what |
|---|---|
| `hour` | the time of day, 0..24 (12 when the weather has no clock) |
| `day`, `year`, `t` | the day of the year (sim/sky.js `dayOf`: the one set, else the season's), the year; `t` seconds since the year's first midnight (null: no clock) |
| `known` | false when the weather has no time of day (the sun is then the season's late-morning one, a little east of south) |
| `running`, `speed` | the clock runs with the simulation; its rate (clock s per simulated s; 1 when fixed) |
| `sunDir`, `elevation`, `azimuth` | the sun by the date and the latitude (sim/sky.js `sunPosition`: refraction included; +z south, +x east) |
| `sunUp`, `daylight`, `twilight` | its upper edge over the horizon (> −0.833°); 0 (civil dusk, −6°) .. 1 (6° up); sim/sky.js `phaseOfDay` ('day', 'golden hour', 'civil twilight', …, 'night') |

Also: `yearSeconds(W)` (the clock as seconds since the year's first midnight: the city's and the
railway's clock), `clockHours(W)` (the hours a running clock has run: the patrols' and the boats' halts,
the voyages; was ai/patrol.js's), `hourOfDay(t)` (seconds → hour). Moved onto it: world/life/life.js and
world/transport/rail/trains.js `clockOf` (one copy each), render/railKit.js `clockOf` (its modulo), sim/feast.js
`hourOf` (the feast, the climbing gym's opening hours), world/life/life.js `hourOf` (the police), the
animals' fixed 7–19 h day (a snake basks while the sun is up: the midnight sun, a winter's short
day), power.js `sunNow` (was probing six places; the panels' sun), ai/magicAI.js's fixed 7–18.5 h day,
sim/bodyWeather.js's 6–18 h sine (the sun on a man: by its height, full from 50°), the voyages' time
of day, the tornado's and the webs' hour. The simulation's own `sim.sky` (the moon, the night, the
aurora: the agents' night sight) stays on sim/sky.js `skyState`. sim/foliage.js `dayOf` (its own
default day, the leaves' phenology) is left.

## The wind at a point (src/sim/wind.js)

PLAN3 EH (the [audit](engine-audit.md#18-wind-at-a-point-p3-s)'s #18). The weather gives the wind
2 m over open ground (`windSpeed` m/s, `windDir` the way it blows towards: 0 +x, 90 +z). Everything
that is blown asks **`windAt(sim, x, y, z, out?, o?)`** → `{ vx, vy, vz, speed, inside }`: the
simulation's air where it runs (sim/airAt.js: the grid's velocity with its lee and gaps, the fans and
hoses, a rotor's wash and a blast's wind), else the weather's by the height (`o.above`, default y)
over land (a power law, at most ×1.3, as the air model lays it on) or over the sea (`o.sea`: the log
profile, roughness 0.2 mm), with the weather's gusts when `o.gusts` (a smooth ±15 %, ±30 % when the
weather is changeable, travelling down the wind, no random draw), `o.air: false` the weather's only.

| call | what |
|---|---|
| `windAt(sim, x, y, z, out, o)` | the wind at a point (above) |
| `weatherWind(W, out?)` | the weather's 2 m wind as `[x, 0, z]` (a bullet's drift, hail's slant, a dog's scent, the rain) |
| `windHeading(W)` | the unit way it blows `[x, z]` (sand and snow drifting, a tornado's track, a ship's lee, a turbine's yaw) |
| `windProfile(h, sea?)` | × the 2 m wind at a height (the air model's own, sim/air.js and airPressure.js) |
| `gustAt(W, t, x, z)` | × the wind of the gusts there and then |

Moved onto it: editor/windMap.js `windAt` (the general one, in the editor), sim/waveSpray.js `seaWind`
(the spray's and a whale's blow's wind), sim/bulletFlight.js `windVec` (bullets, the camera round,
hail, the walk's aim), sim/airPressure.js `windProfile`, the weather part of sim/carWind.js
`windAtCar` (its own per-car gusts kept: a car's turbulence near the ground), sim/foliage.js's low wind,
and the vector reads in the animals, dogs, flares, senses, blood in water (it had x and z swapped),
a man's weather, sand, snow drift, clouds, the tornado, traffic, the voyages, a frigate's anchorage
and lee, the turbines, render/view.js's particles, rain, hail and the fur. Angles kept as angles (not
a vector): the waves' direction (sim/buoyancy.js), a ship's head to wind (ai/commanders/naval.js), the snow
field's remembered direction.

## The page's workers (src/ui/workers.js)

PLAN3 EH (the [audit](engine-audit.md#22-worker-pools-p3-s)'s #22). Eight factories each made their own
workers (the climb planner up to 3, the mesher 2, the holds, the booleans, the scans, the creatures' and
the operator's sculpts, the prebuild one each): together they could take every core, and a scene left
kept meshing and planning for the scene gone. Now one pool, **`workers`**, sized by the machine
(`navigator.hardwareConcurrency` − 1, 1..8), with a **kind** per task (its worker script's `make`
stays in its own module, where the bundler finds the `new URL(…)`):

| call | what |
|---|---|
| `workers.kind(name, { make, on?, max, perWorker, scene, done })` | a kind: at most `max` of its workers, `perWorker` tasks in flight on one, `scene` (its tasks are the scene's), `done(data)` (a reply that ends a task: one without `progress`), `on()` its own switch (the tests' fakes) |
| `workers.run(name, msg, transfer, { onProgress })` | a promise of the reply (`{ id, … }`: each message carries its `id`); a worker failing rejects with "… worker …" (the callers do it on their own thread), a task's own error with `err.task`, a cancel with `err.cancelled` |
| `workers.send(name, msg, transfer, { done, fail, progress })` | the same with callbacks called as the reply arrives (the creatures' sculpts read in the same frame); 0: no worker for it |
| `workers.open(name)` / `workers.close(w)` | a worker for a protocol of its own (the operator's sculpt with its watchdog, the prebuild), counted in the pool |
| `workers.warm(name, n)`, `ready(name)`, `free(name)`, `end(name, why)` | started ahead (the mesher), loaded, room for more, given up |
| `workers.cancel(why, { all })` | the scene changed (main.js `load`): its tasks queued dropped, its busy workers ended, an idle one kept warm; `all`: the page gone (installPageLife's teardown) |
| `workers.info()` | `{ size, live, busy, queued, byKind, oldest, timeouts }` (oldest: the oldest task in flight a kind, seconds) |

Scheduling: a task goes to the least busy worker of its kind, else a new one while the pool has room
(an idle worker of another kind let go to make it), else it waits. Kinds: `mesher` (render/meshPool.js
`MeshPool` over it: 2, two jobs each, kept warm), `climbPlan` (up to 3), `holds`, `sculpt` (the
creatures), the scene's; `csg`, `scan` (the editor's objects), `prebuild`, `operatorSculpt` (kept
across scenes). test/smallMerges.test.js: replies and progress, two kinds within the size, a cancel
ending the scene's worker and not the editor's, a failure, no workers.

### A task never left waiting (WP-DESIGNTHUMBS5)

The picture page's figures failed "not dressed" with a drape task (and hair tasks) in the pool that never answered: the
drape and hair workers busy for good, the queue growing behind them across objects. **The cause**: the worker scripts
set their listener (`self.onmessage`) in their own body, which runs only after their static imports are in, and some of
those modules wait at their top for files (top-level await: `rig/rigFiles.js` `await loadRigFiles()`, `files/simFiles.js`
`await loadSimFiles()`). A module worker hands out the messages that come while its modules are still waiting to
whatever listener is set by then: the job the pool sent as the worker was made went to none and was never answered. The
workers whose modules wait for nothing (the flesh basis, the hands) answered; the drape's (`sim/clothDrape.worker.js`,
171 modules), the hair's (`operator/hairBuild.worker.js`) and the climbers' planner's (`ai/climbPlan.worker.js`) did not.
**The fix**: those scripts set their listener first and import their modules by `import()`, awaited inside the
listener (their figure cache builders name the imported module too, `clothFigure.js` and `hairGroom.js`
`defineBuilder`, as the closure follows static imports only). test/workerPool.test.js walks every `*.worker.js`'s
static imports and fails on a module that waits at its top. The place builder's (`sim/prebuild.worker.js`, an open
worker of its own protocol: landFiles, landMaps, modelFiles, outfits, agents, groups wait at their top) was listed as
known; since WP-PARKS3 it too sets its listener first and imports its modules by `import()` (a place's first prebuild
job was lost: that place built on the page's thread when it was walked into).

**The fail path**: a task its worker has not answered in its kind's `timeoutSec` (`src/files/rules/workers.json`
`taskSec` 120 s, a kind's own in `kinds`: the drape and the hair 40, the long editor jobs longer; a progress message
starts the clock again) is rejected with `err.timeout` and `err.kind` (its caller makes it on its own thread, as for a
failed worker), named in the console and in `info().timeouts`, and that worker ended; after `failAfter` (2) a kind is given
up for the page. A worker ended with tasks still on it (`terminate`, `close`) rejects them (`err.closed`); a reply that
cannot be read (`messageerror`) fails its worker; a kind named again is changed in place (its workers and tasks hold it by
identity). test/workerPool.test.js with fake workers: a task queued behind a closing worker, a worker that throws, a
reply that cannot be read, a worker that never answers, progress keeping a long task alive, the counts back to zero.

## Steps independent of the machine (Simulation.tick; the detail patches' work)

PLAN3 EH (the [audit](engine-audit.md#stability-hazards)'s hazard 11). The main loop stepped the world
by `advance(frame seconds, 22 ms)`: steps of the world's dt with the frame's remainder as the last
one, and stopped when out of wall-clock time; the detail patches (sim/patches.js) followed their coarse
world within 8 ms a frame. So the world's steps depended on the frame rate and the machine (the same
scene 1.5 s on at 60 frames a second and at uneven ones differed in its air), and a patch's candle on
the machine's speed.

| call | what |
|---|---|
| `sim.tick(frameSeconds, { rate, maxSteps, maxLag })` | the main loop's: the frame's seconds × `rate` (the time scale, the focus) in fixed steps of `TICK.dt` (1/60 s) × rate, never more than the world's dt; what is short of a step carried to the next frame; at most `maxSteps` a frame (`TICK.maxSteps` 4, up to `TICK.maxScaled` 8 where a time scale's steps are the world's dt: a 60 Hz frame's need × 1.5); more due: `sim.lastTick.capped`, a backlog of `maxLag` (0.25 s × rate) kept and the rest let go (`lastTick.dropped`: the world slower than real time on an overloaded machine, as before, each step the same) |
| `sim.advance(seconds, maxSteps)` | the explicit one (tests, ?advance=, the editor's "Advance 1 s"): steps of dt, the last what is left; its cap a count of steps (was ms) |
| `sim.stepWhole(seconds, maxSteps)` | whole steps only: what is short of one waits (a patch following its coarse world) |
| `patches.update(cam, work)` | the patches' share of the frame as a work count: voxel-steps (`PATCH.work` 6e5: ~7 ms on a 2024 laptop; a patch's step costs its voxels), shared nearest first, a step each at least; each patch on by its own whole steps |

Frame-rate safety: the cap is a count, so a frame's work is bounded on every machine; a capped frame
defers what can wait, not the world: the detail patches get a quarter of their work, the prebuild's
background build waits a frame (main.js), and the view's governor (render/quality.js) steps the
rendering down when such frames run long. test/smallMerges.test.js: the same steps from one second cut
two ways, a time scale, a stalled frame capped and its backlog let go, `advance`'s count, `stepWhole`;
a scene stepped at 60 frames a second and at uneven ones ends the same to the bit (it did not before).
Left on frame time: the weather's drift and the sky's clock in main.js (`drift.step(simDt)`), the
editor's own stages (camp, intro, office) stepping their worlds by the frame.

## Parameters where 0 means "auto"

About 25 model parameters use 0 for "auto" or "none" (a car's `mass` and `batteryKWh`, a city
building's `floorTo` (its top), a furniture piece's `width`, a pond's `pondRadiusZ`, a bar's
`flameRadius`, dolphins' `podSize`, a roof's `pitch`...). main.js writes every parameter with its
default, so a reader of a scene object's params must test `> 0` (or `||`), never `??`: `p.mass ?? auto`
reads a filled-in 0 as 0 kg (the SUV mass bug). models/cityBuilding.js `floorBand(p, F)` is the one
rule for a building's band of floors (sim/createSimulation.js read `floorTo ?? floors` and gave a
city interior 0 or fewer floors). test/simCore.test.js builds every model with its defaults filled
in and left out: the same voxels, no NaN.

## Names

`stepBodies` is sim/bodies.js's (the bodies kept apart each step); the thrown ragdolls' step is
sim/bodyRagdoll.js `stepThrownBodies`. `groundTop` is sim/groundContact.js's (the ground's top under a
point); sim/groundEdit.js's "is this column's top ground?" is `isGroundTop`.
