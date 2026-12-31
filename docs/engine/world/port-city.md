# The Port city world: the harbour, the highway, the city, the climbing gym and the railway

The scene `portCity` (public/examples/scenes/portCity/; `?scenario=harbour`, `highway`, `city`, `railway`, `city2` /
`eastgate`, `climbGym` open it at that place; `?scenario=portCity&deploy=harbour` puts you down walking on the quay) is a
world of places side by side along a flat North Sea coast (its numbers the coast file's, src/files/coastFile.js: the sea at y 6, the polder 4 m above it,
the sea to the south), all neighbours (group `port`), walked and driven across as
[areas side by side](places-and-zones.md#areas-side-by-side). The city's people and traffic are in
[people-and-ai.md](../people/city-and-crowds.md#the-citys-life-residents-and-traffic) (near the camera its residents
get into and out of their cars step by step, the car handed over to the world while near: FEAT-328, WP-PORTGETIN); the trains that run in
[vehicles.md](../vehicles/rail.md#the-railway-trains-between-the-port-city-and-eastgate).
Phase: [PLAN3 AH](../../plans/history/plan3-m-az.md#phase-ah--the-port-city-the-harbour-the-highway-and-a-living-city).

| Place | Origin | Size | Voxels |
|---|---|---|---|
| Harbour: the container terminal | 0, 2, 0 | 240 × 46 × 140 m | 1 m |
| Highway: harbour to city | 240, 8, 0 | 400 × 16 × 80 m | 1 m |
| City (seed 7: its station on its north edge, 300 residents, 90 cars) | 640, 9, −110 | 300 × 29 × 300 m (raised for its trees as it is built: FEAT-217) | 1 m |
| Railway: the line to Eastgate | 940, 4, −125 | 600 × 16 × 60 m | 1 m |
| Eastgate (seed 31: its station, its centre by it, 220 residents, 60 cars) | 1540, 9, −110 | 300 × 32 × 300 m (the same) | 1 m |

The scene is the one source of the coast (FEAT-205): the places' frames (origin, size, voxel) are its zones' own (the
editor moves a place there) and the land's data its `lands.portCoast` (the sea's level and the land's, the quay's z, the
highway's cross-section `hw`, the interchange `cross` and `slip`, the yard and its ground `blocks`, the crane rails, the
gate, the spur's tracks, the city's ramp, the ground's `kinds` and their `materials`; WP-F205b). The coast file
(public/examples/scenes/portCity/coast.json, `placesFrom`, `landFrom`) is made from it, never edited, for the code that
reads it at start (src/files/coastFile.js `HARBOUR`, `HIGHWAY`, `CITY`, `RAILWAY`, `CITY2`, `SEA_Y`, `HW` …: the
sea-only coast, the bake and its roads, the railway; it does not wait for the scene's 2 MB): written by `node scripts/scenes.mjs export`; `check` (and
test/portCityPlaceFrames.test.js) says when it differs from the scene.

## The world

- **One ground** (tools/authoring/lands/portCoast.js `portSurface`, the authoring tool's since FEAT-488): the ground's
  height above the sea and what it is (quay concrete, yard paving, asphalt, white and yellow lines, rails flush in
  ballast, grass), in the world's frame. Each coast place's window of it was voxelised (`coastLand`: columns, down to the
  floor along the quay's wall; no voxels at all over deep water, where the sea is drawn) and baked into its terrain
  (world/gen/port/coastBake.js); the place's `portLand` object (public/library/models/portLand.json, a model file of
  records) is its sea and the ramp's walk boxes. The island group renderer draws the same land round the place you are in
  from its heightmap (`lands: ['portCoast']`: public/library/lands/portCoast.land.json, a grid every metre made from the
  function by tools/authoring/landMaps.mjs; src/files/landMaps.js), so the ground runs on past a place's edge.
- **The harbour, the highway and the railway on terrains** (FEAT-269, WP-PORTCITY2: src/world/gen/port/coastBake.js,
  run by `node tools/authoring/makePortFiles.mjs terrain`): each place's ground is a terrain (world/gen/terrain/terrain.js,
  `baked: 'coast'`) with a height map (world/gen/terrain/terrainHeightmap.js) of the coast's columns as `portLand` laid them: the
  quay and its wall down to the floor, the yard's paving and lines, the access road, the highway's asphalt, lines and
  the interchange's embankments, the crane rails and the spur's rails flush in their ground, the railway's bed, its
  embankment and cutting, the river's channel (their tops, depths, materials and colours: world/gen/terrain/groundTakeover.js
  `startTakeover` with `owners`, every voxel of the coast object its ground). The Terrain mode's brushes, areas, roads
  and water edit it as any taken-over ground. The coast object stays for the sea only (`seaOnly`: the sea's level, and
  on the highway the ramp's walk boxes up to the city), as in the cities; what stood on the coast (`y: 'auto'`) is put
  at the height it stood at (the terrain is laid after the place's objects); a thing added after the terrain with
  `y: 'auto'` (a car put on the highway) stands on it (models/voxelizer.js lays the terrain first then). The world built from the terrain is the
  coast's voxel for voxel, its colours too (test/coastBake.test.js, against the place on its coast land again:
  `unbakeCoastZone`). **The land drawn round the places is their terrains'** (WP-PORTROUTES: coastBake.js
  `coastLandPatches`, `coastArchSpec`, which main.js gives the view as its island group; world/gen/terrain/archipelago.js
  `patches`): in a baked coast place's box the land drawn (seen from the places beside it; the sea's depths) is its
  terrain's as edited (a brush stroke, an area), not the coast's function, the function's own sea where the place has
  no ground; past its edge the place's edge ground runs on, eased into the function over `margin` m
  (src/files/rules/coastLand.json). An edit gives the patch another key, so the drawn land is sampled again
  (render/archipelago.js `archKey`). test/portRoutes.test.js.
- **The coast's roads as road routes** (FEAT-269, WP-PORTDECK: src/world/gen/port/coastBake.js `coastRoads`,
  `roadCoastZone`; run by `node tools/authoring/makePortFiles.mjs roads`, and after `terrain`; run again it changes
  nothing): the highway's two carriageways are road routes on its terrain, one way each (`oneway`: eastbound on the
  south side, westbound on the north, each two lanes between its edge lines, the coast's cross-section `hw`), from the
  harbour's gate road to the city's edge; the harbour's access road is one, two way (four lanes in its 12.4 m), from
  the yard's middle lane out through the gate to the highway. They are kept in the terrain's layer as the city's
  streets are (in the terrain's frame), the ground untouched (the height map is what it is: the route lays no ground,
  as a sea route does not), their lines the ground's own (`painted`: render/routeProps.js draws no markings over them).
  So the routing pane, the AI's route network (world/transport/routes/routeNet.js `worldRouteNet`) and the traffic
  (world/transport/routes/flow.js: the highway's flow one way a carriageway) see them; their names, lanes and traffic
  (on, the highway at 100 km/h, the access road at 50) are src/files/rules/coastRoads.json's. A car planned along a
  route it is already on starts part way along its edge, not back at the node behind it (world/transport/routes/routeNet.js
  `planRouteNet`). test/portDeck.test.js.
- **The interchange's roads as routes** (WP-PORTROUTES: coastBake.js `interchangeRoads`): each carriageway has a node
  where its slip roads leave and join it (the coast's `slip` u0 and u1); the four slip roads are one way road routes
  (out to their own line over `taper` m, along it and out to where they cross the crossroad at the land's level: a
  junction each side); the crossroad is three routes: its two approaches from the place's edges up the embankments
  (height 0: drawn on the ground) and its deck on the bridge (from |v| `cross.ramp0` in), a route of its own at the
  bridge's height (`hw.bridge`), so the net has it pass over the carriageways (world/transport/routes/routeNet.js `passes`), no
  junction with them. Their names, lanes, width and traffic are coastRoads.json's `slip` and `crossroad`. The traffic
  comes in at the crossroad's ends too and turns off and on by the slips; a car on a carriageway under the bridge is
  drawn at the ground just beyond it (world/transport/routes/routeNet.js `passGround`, `draw.bridgeNear` of
  src/files/rules/traffic.json; render/routeTraffic.js), not on the deck over it. test/portRoutes.test.js.
- **The harbour** (after Antwerp's Deurganckdok; the port's kinds are model files, public/library/models/containerBlock.json … terminalBuilding.json, WP-MODELFILES6A): a straight quay along deep water (z 100), three
  ship-to-shore gantry cranes (`stsCrane`) over a 160 m container ship moored alongside (the 📦 object
  `ships/ships/container-ship`: her hull, the hatch covers and cell guides of her eight bays, the accommodation aft, the
  funnel; her numbers, `vessel`, and her bays as named points in her entry); behind the apron the yard:
  blocks of stacks (`containerBlock`: each box a steel box of 20 or 40 ft in a line's colour, up to three high, the
  straddle lanes between the rows), a block of reefers in their rack, the freight station's shed, light masts; along its
  back a rail spur with a container train (the 📦 `vehicles/rail/shunting-loco` and `vehicles/rail/container-wagon`, the
  boxes on them the container objects in the lines' looks); in the east the offices and the gate (`terminalGate`: four
  lanes, their booths, the canopy, the OCR portal) where the access road leaves for the highway. The cranes, six
  straddle carriers (`straddleCarrier`), the boxes on the ship's deck and in the yard's two front blocks are not voxels
  but the terminal's, at work (below). Its deploy point and walk-in start: on the quay under the cranes.
- **The port's things are objects** (FEAT-269, WP-CITY): the ship, the train and the light masts (the yard's
  `props/lights/yard-light-mast`, the highway's `props/lights/road-light-mast`) are 📦 library objects modelled by
  tools/authoring/makePortFiles.mjs (own geometry, the library's materials) and placed in the scene where the voxel models
  of models/port.js stood (`makePortFiles.mjs scene`: `portObjects`, run again it changes nothing); the models stay in
  Edit world's Port group for a scene of one's own. The ship is placed moored at her draught (her keel at y −6 of the
  harbour's frame).
- **The ship afloat, her gangway rigged** (FEAT-269, WP-PORTCITY2: sim/shipAfloat.js, render/floatPoses.js): a library
  object whose entry gives a vessel's numbers (`vessel`: length, beam, depth, draught; `vessel.afloat`: her centre of
  mass `kg` over her keel, her `run` aft) and the sea as its element (`physics.environment`) is, placed on the sea, a
  float as well as its voxels (public/library/models/imported.json: sim/buoyancy.js stepFloats, Archimedes on the harbour's sheltered
  waves): her hull a ship's of her size, her weight that of the water she displaces at her draught, put over the middle
  of it so she lies on an even keel (`vesselSpec`); moored (no helm, no drift) she lies where she was put, rising,
  rolling and pitching there (a few centimetres in the harbour's breeze). Her drawing goes with the float (a prop with
  `follow: 'float'`); her voxels (walked on, hit, burnt) are her float's own (WP-PORTDECK: public/library/models/imported.json tags them
  `float: 0`), a moving body (sim/movingBody.js) restamped where she is once she has moved half a voxel, as a boat's
  are, and anchored (held by her float, not by what is under them: before, some 4 000 of them, her cell guides and
  the tops of her accommodation, settled apart at load); they are not the bottom under her (where the world has no
  floor under her keel, `deepWater` m of it). Her gangway (the 📦
  `ships/parts/gangway`: 7 m of aluminium walkway, its treads, stanchions and handrails, a roller under its foot; its
  numbers `gangway` and its hinge, a pivot of its rig, in its entry; `vessel.gangway` names it, the point of her its
  head is at and her side) is hinged on her deck: its foot finds the quay (the first solid ground it reaches lowered
  out over her port side) and each step its head goes where her deck is now and it turns about it, so its foot stays
  on the quay (`stepGangways`, a world step of the 'ships' slot); a walk body (sim/walkBodies.js: its deck, its rails)
  walked from the quay up onto her deck, drawn in its pose. The numbers: src/files/rules/shipAfloat.json (the water
  under her, her centre of mass and run when her entry gives none, her topsides to the wind, how the gangway's foot
  looks for the quay). test/portShipAfloat.test.js.
- **Her deck's boxes ride with her** (WP-PORTDECK): the boxes the terminal works on her deck (render/terminal.js) are
  drawn where her float has taken them: their places on the deck as she was built carried by how she has moved since
  (sim/shipAfloat.js `floatMotion`, `carried`: her heave, roll and pitch), turned with her; the terminal finds her as
  the library ship afloat under its stowage (world/transport/port/terminal.js `terminalShipFloat`, `boxPose`); the
  yard's, the apron's and the cranes' boxes are where the terminal put them. A crane's spreader lowered onto her deck
  goes to it as she lies now (WP-PORTROUTES: `terminalDeckRise`, her float's heave, roll and pitch at the stack, the
  hoist's target followed as she moves). test/portDeck.test.js.
- **The highway**: a dual carriageway (two 3.75 m lanes and a hard shoulder each way, the edge lines and dashes in the
  ground, a concrete barrier on the median with lighting masts on it, guard rails along the edges) level with the
  polder all the way, from the harbour's gate road (both on the axis z 40) to the city's west edge. Half way a diamond
  interchange: a crossroad on a bridge over it (`roadBridge`, its pier on the median; its embankments are steep 1 m
  steps: scenery), slip roads leaving and joining each carriageway that meet the crossroad where it is back at the
  land's level; sign gantries before the exits. Level because a car does not climb a metre's voxel step: an AI car
  (ai/carDriver.js) drives it end to end (test/portCity.test.js), and plans a way off it by a slip road.
- **The city's kerb** (the coast file's `cityRamp`, src/files/coastFile.js `CITY_RAMP`): the city's streets are one voxel over its ground, so the
  highway's last 10 m are a voxel (1 m) higher, level with them. On foot you go up a ramp of 12 shallow walk boxes
  (sim/walkBodies.js; portLand.json's `walkBodies`); at the wheel the step is driven as a slope (sim/cars.js `smoothGround`).
- **Signposts** at the roads' ends join the places both ways (harbour ↔ highway ↔ city, city ↔ railway ↔ Eastgate).
- **Cost** (node, one core, test/portCity.test.js on a loaded machine): the harbour builds in ~2.2 s and steps in
  ~30 ms at dt 0.2 (`node scripts/bench.js portCity 50 20 0.2`: 1.5 M cells, ~82 000 solids), the highway ~0.25 s and
  ~15 ms; the cities: [the city](#the-city-its-layout-its-buildings-their-insides). The metre's voxel is what keeps
  them cheap: a box is ~70 voxels.

## The container terminal at work

src/world/transport/port/terminal.js (its behaviour only, next to the city's traffic), render/terminal.js.
The harbour place's `terminal` in Port City's scene file (the ground, the cranes' starts, the ship, the two working
blocks, six carriers, its lanes, its gaps and merges, its vessels and their calls) starts it (sim/createSimulation.js `attachTerminal`); it steps at real time in
sub-steps of 0.1 s (sim/simulation.js `stepTerminal`), cheap (a few dozen multiplications a machine a step), whatever
the world's clock does. Its hoists are motors of its rig file (public/examples/rigs/cranes.rig.json): a box heavier
than a hoist holds stalls it under the hook ([physics-and-sound.md](../physics-and-sound.md), "The terminal's hoists").

- **Where its data is** (no list or place number in the code; checked again for FEAT-205 (e)(9): the module holds no
  layout and, since WP-F205b, no defaults: a def without one of its numbers is refused, `terminalDefGaps` naming what it
  lacks): the place's def (`zones.harbour.terminal` of
  public/examples/scenes/portCity/portCity.scene.json) holds `shipFill` (how full her stacks come in, 0.7), `seed` (5),
  `blocks` (`x0`, `z0`, `x1`, `z1`, `bays`, `rows`, `bayGap` 0.4 m, `rowGap`, `tiers`, `fill`), `vessels` (`[{ name, line }]`, called in turn), `call`
  (`pause` 90 s between calls, `perBay` 3 moves a bay each way), `lanes` (the lanes' z and turns' x, the queue's places
  `park`, its `entry`, the second lane's way in `entryQ`, `xOn` the furthest east a carrier drives on after an export
  drop), `gaps` (`off` the gap's lane off a block's end, `half` its lock's half-width, `top` the locks north of the
  blocks) and `merges` (the locked boxes where the lanes meet, `{ id, x0, x1, z0, z1 }`). The machines' numbers are
  public/examples/rigs/cranes.rig.json's: the crane's `tuning` (sizes, clearances, lock times, and its driving:
  `swayDamp`, `settleAngle`, `settleRate`, `settleMax`, `lowOver`, `laneHold`, `homeBack`), the carrier's `machine`
  (speeds, sizes, and `laneBand`, `clearUnder`, `askGap`, `passOn`, `dropLift`); the dispatch's are
  src/files/rules/dispatch.json `terminal`'s ([below](#the-dispatch-for-machine-fleets)). Shared with the city's
  traffic: a route's point and heading along it (world/gen/city/streets.js `alongPath`); its own: the routes' rounded corners
  (`makeRoute`: arcs and their speed limits), the machines' trapezoidal axes.
- **The ship's calls**: the vessel alongside is a call (her name and line: *Maersk Antwerp*, *MSC Scheldt*, …); each
  crane has the bays in its reach (the ship's eight: 3, 2, 3) and a share of the call, three moves a bay each way: its
  discharge first (the highest stack of its bays first, the nearest when they tie), then its load (the lowest stack
  first). The moves done and nothing between ship and yard, she sails (`vesselSailed`, her moves and minutes in
  `world.events`) and after 90 s the next is alongside (`vesselBerthed`). The hull stays (it is the place's voxels):
  only her deck's boxes are the terminal's. A call of 48 moves takes ~43–49 min with six carriers (the file's first
  call 45.9 min; before the dispatch, FEAT-194: 56.2 min, and 5 of 8 seeds of the same file stuck in their first call).
- **The cranes**: each its gantry along the rails (0.75 m/s), its trolley along the boom (3 m/s), its hoist (1.2 m/s
  with a box, 2.2 empty), each with its acceleration (trapezoidal profiles), travelling with the box 19 m over the quay.
  The spreader hangs on its ropes as a damped pendulum driven by the trolley's acceleration; the driver waits for it to
  settle (or 8 s) before he lowers onto a stack or the apron. The spreader locks (4 s) and unlocks (3 s). The gantries
  are interlocked: 22 m between any two; a crane out of work goes home to a bay of its own, and steps aside along its
  rails when another's bay is too near it (of two that keep each other from their bays, the higher number backs off).
  A box is set down on the apron's lane opposite its bay (z 82: the quay slot) only when no carrier is under it and
  the slot is free; its load moves ask for their export boxes a move ahead (the next box fetched while one is worked).
- **The straddle carriers**: along routes of the lanes (one-way: east along the apron under the cranes, west along the
  yard's front at z 66.5, the rows westwards from the gap east of a block; their corners arcs of up to 5 m) at up to
  6 m/s with a box and 7.5 empty, accelerating at 0.5 m/s², braking at 1.1 (2.5 at most when something comes into their
  way), slowing for each arc (1.2 m/s² across), stopping for the carrier ahead (two that see each other at a merge: the
  lower number first), for a crane's spreader low over the lane, and at the end of the route. The gaps between the
  blocks and the two merges onto the yard's lane are locked, one carrier at a time (the dispatch's lanes: the one
  stopped nearest first, one who waits 20 s let in first; a carrier with another ahead of it short of the gap neither
  asks for it nor keeps it). The hoist (0.45 m/s) works while it drives; a box is lifted over
  the rows' three tiers before it goes into a row. The yard: a stack reserved for each box it brings (the lowest with
  room) or takes (the highest). The free ones queue in two lanes at the apron's east end, first in first out.
- **The dispatch** ([below](#the-dispatch-for-machine-fleets)): each crane move a job of its own; a carrier's import job
  (the box from the quay slot to a yard stack) ready when the crane's discharge has set it down; the crane's load move
  after the carrier's export job (a box from a stack to the quay slot); imports first, then the order they became
  ready; each to the free carrier nearest in time along its lanes; the ship's and the yard's stacks and the quay slots
  reserved, one owner each (an export may be booked after a box already in its slot, when that box's carrier is ahead
  of it on the apron's lane, and waits short of the slot); a broken carrier (`breakCarrier`) towed off, the job it had
  not begun handed on (`jobHandedOn`; `repairCarrier` sends it back); a job not begun in 15 min or a carrier stopped
  10 min: `jobOverdue`. The rest to the queue.
- **Drawn** (render/terminal.js, seven draw calls for all of it): the cranes' portal, boom and A-frame one geometry read
  from the crane's library file (public/library/objects/machines/harbour/sts-crane: its Portal and Boom pieces, their
  colours per vertex; render/fileModels.js) as instances where their gantries are; the trolleys with their cabs (its
  Trolley piece, about its joint); the spreaders on their ropes (swinging with the pendulum); the carriers' frames and
  cabs (machines/harbour/straddle-carrier's Frame and Cab) at their poses. The rig file gives each machine's `origin`
  (between its rails, on the quay) in its object's frame. No code builds them: an edit of the object in the Objects
  module is what the terminal draws. Every box is one instance of the container's 📦 object (props/containers/container-40:
  its Container piece) in its line's colour, on the deck, in the blocks, on the apron, on a spreader; a crane's spreader
  is its file's Spreader piece (its hoist joint's `pieces`). FEAT-243: the crane's rig file names the pieces each joint
  carries and keys its animations, so the Rig plays them on the crane's object (gantry along the quay, trolley out,
  spreader down, lock, unlock: [the Rig](../editor/rig.md)); the containers' looks (container-20, container-40) are the
  lines' colours and markings (owner code, ISO size type), the reefers white: world/transport/port/containers.js `LINE_COLOURS` reads them (models/port.js did before WP-MODELFILES6A),
  so the stacks, the ship's deck, the train and the terminal's boxes all take their colours from the object. Left: the
  markings not painted on the doors yet; the yard's still stacks, the ship's deck load and the train's boxes are the
  place's voxel boxes (the model files containerBlock, containerShip, railWagons: public/library/models/), not instances of the object.
- Tests: test/portTerminal.test.js (the def's vessels, call and merges read; two ships worked in two hours, every box accounted for, the carriers' speeds and
  accelerations within their limits, kept apart, the cranes 22 m apart, no box jumping, the swing settling, the routes'
  arcs).

**The blocks are the land's** (FEAT-247 (1)): the terminal's stacking blocks name the land's block they stand on
(`zones.harbour.terminal.land`: `portCoast`; each block `{ "block": 5, … }`) and take its rectangle from it
(world/transport/port/terminal.js `terminalBlockRect`; the lands passed in by sim/createSimulation.js), so a block
moved on the land moves its stacks; a block with its own `x0..z1` still works.

## The dispatch for machine fleets

src/ai/dispatch.js (FEAT-194; pure: no three.js, no world): a job queue, assignment, reservations and locks for a
fleet of machines; the fleet keeps its machines' motion and routes and tells the dispatch what they do. Its numbers are
src/files/rules/dispatch.json, one entry a fleet (`terminal` now).

- **Jobs**: `D.job({ kind, prio, after, only, needs: { kind, load }, at })`; ready when the jobs it is `after` are done;
  `D.assign(machines, { claim, travel, may })` hands the ready ones (higher `prio` first, then the order they became
  ready) each to the free machine of the right kind and capacity that is cheapest in time (`travel`: the fleet's way
  there, else the straight line; `/ speed`; `+ kindCost`), once `claim` has its places; `start`, `done`, `cancel`.
- **Places**: `reserve`, `book` (the next owner, in order), `release`, `holder`: one owner a place.
- **Lanes**: `enter(lane, owner, { dir, excl, dist })`, `leave`: one way at a time (or one at a time), never head-on;
  the waiters in one order (those past `yieldAfter` s the longest first, then the nearest their entrance), so no two
  hold back for each other. The fleet keeps the physical order: a machine with another ahead of it short of the lane
  neither asks for it nor keeps it.
- **Overdue**: `D.overdue(now, stateOf)`: a broken machine's job, a stuck one's (`stuckAfter`), one not begun in
  `startTimeout`; `D.unassign` gives it back to the queue with its places.
- **Next: the shipyard and the railway** (not converted yet): the shipyard's cranes and carts as machines, a hull's
  steps as jobs after each other (plates before frames are welded), its slipways and stores as places; the railway's
  yard: its shunting engines as machines, wagons brought as jobs the train's departure is after, its sidings as places
  and single-track sections as lanes (one way at a time). Each an entry of its own in dispatch.json; their routes
  their own (a `travel` and a `may` from them).

test/dispatch.test.js: the module on its own; the terminal from its file working two calls of 48 moves faster than
before (45.9 min, 56.2 before), no two carriers on one stack or quay slot, no head-on in a gap, one in a merge at any
step; three other seeds without a stop over 2 min; a carrier broken on its way to a job, the job handed on, the call
still worked.

## The city: its layout, its buildings, their insides

A city is a place of its own. Its contents are **generated into the scene's file** (PLAN3
[HI](../../plans/history/plan3-hc-hi.md#phase-hi--the-buildings-from-their-files-part-by-part-filesbuildings), FEAT-205): the
scene reads them and nothing is generated as it opens. The generator is a tool: src/world/gen/city/cityMake.js
`cityOfZone(zd, key)` (run by tools/authoring/makeCity.mjs; rules in src/files/rules/cityRules.json) makes a city place again from its
streets' params (seed, size, station, centre) with `cityPlace({ seed, size, origin, h })` (src/world/gen/city/cityPlace.js) and
its **layout** (src/world/gen/city/layout.js `cityLayout({ seed, size })`: pure, a few tens of ms, the same for a seed, shared
with the city's people and traffic), its streets (world/gen/city/streetsLayout.js `streetsData`), trees, buildings (each its
library file's id) and their insides (each building's furniture: src/world/gen/city/furnish.js `furnishData`); the zone's other
objects (its land, the climbing gym, the signposts, the railway) are kept where they were.

**Baked into the scene** (FEAT-269, WP-CITY: src/world/gen/city/cityBake.js, run by `makeCity.mjs scene` through
cityMake.js `bakeCity`): the city's ground is a **terrain** (world/gen/terrain/terrain.js, `baked: 'city'`, in the place of the city
streets object that laid it before) with the streets and the railway modelled on it, so the Terrain mode, the 🚆 Routing
pane and the route network see and edit them:

- its level (`base` 1 m: one voxel over the world's ground, the buildings and trees on it at y 1), a mown lawn
  (surface `lawn`), the rail trough a metre under it (its brush layer's heights);
- its **streets as road routes** (`kind: 'road'`), one per straight line of a kind through its junctions (*Avenue 1
  (east–west)*, *Street 4 (north–south)* …; their points the junctions), their width, lanes, zebra crossings and
  traffic setting (`traffic: { on, limit }`, the limit the road's speed in km/h; off by the rules: the city's own
  residents' cars drive them, world/life), carriageways `asphalt`, pavements, car parks and the station's platforms
  and forecourt painted (`paving`, `asphalt`), the park a lawn of grass with its gravel paths;
- its **railway's two tracks as rail routes** through the trough (`kind: 'railway'`), the station a stop of kind
  `railStation` on each (its name the station's);
- its **blocks as the terrain's areas** (no height of their own; `block: { id, district, use, buildings }`), its park
  the same (`park`); the zone's `city.blocks` the same as data, `city.baked` the streets' params it was made from
  (seed, size, station, centre: to bake it again; `unbakeCityZone` gives the zone back as the generator reads it).

Its numbers are the rules' `bake` (src/files/rules/cityRules.json: the cell, the level, the trough, the surfaces, each
road kind's traffic, crossings and lights, the tracks' width and the stop's kind and dwell). The buildings stay the
generator's placed objects (library/models/cityBuilding.json: each its library file `buildings/city/…`, its door a portal into its
inside): moved and turned in the editor as any object. The page runs no generator as it opens (test/cityBake.test.js
against the generator's streets, blocks, buildings, rails and stations; test/cityFromFile.test.js). The world built
from the terrain is the one the streets object built (the same voxels by material within a few hundred of 239 000).
In the editor, ⛰ Terrain › **🏙 Bake city into the scene** does the same for a city placed there (a City streets object:
editor/cityBakeTools.js, cityMake.js `bakePlacedCity`), its buildings' insides with it (WP-PORTCITY2): each building's
inside places its children, its door a portal into it, named apart from the scene's other places (models/composite.js
`uniquifyPlaces`) and, in a world of places, lifted as its zones at once (`liftPlaces`), furnished where its building's
file is read (else by its rooms' kinds as it is built, and written as the scene is saved: world/gen/city/citySaved.js).
test/cityFollow.test.js.

**Following its edits** (WP-PORTCITY2: src/world/gen/city/cityFollow.js `followCity`, run as the editor builds the scene
again, editor/editor.js `rebuild`): a block's area moved (the Terrain mode, the terrain's properties), its buildings
move by as much (their insides with them, as their children) and so do the block and its buildings where the city's
layout has them (rects, entrances, units' rooms: what its people read); a street's points moved (the 🚆 Routing pane,
the Terrain mode), its junctions in the layout go where the route has them (where its residents walk and its cars
drive; a junction two streets share goes with the one moved). The streets' junctions and points as followed last are
kept with the city (`city.streets`, by the routes' names' ends: `avenue-1`, `street-4` …). WP-PORTROUTES: a block's
area turned or resized, its buildings keep where they stood across and along it (spread with a wider block, none made
bigger) and turn with it (their own turn by as much; in the layout their footprints, entrances and rooms turned, their
rects the turned bounds; the block's turn and size kept with it, `rot`, `size`); a street redrawn, its old carriageway
and pavements go back to the ground and its pavements are painted along its new line (the streets near it painted
again, carriageways over pavements, so the junctions are road); the trees along it (on its pavements, within
`follow.treeReach` m beyond them, nearer it than any street not moved) keep where they stood along it and off it; the
station's rail routes moved (`<key>-rail-A`, `-B`), the scene's line (`railways.portLine`) in that place follows,
its tracks and crossovers kept where they ran along and off the routes (the routes as followed last kept,
`city.rails`), and the trains run it (src/world/transport/rail/line.js `setRailLine`, from the scene as it is built:
sim/createSimulation.js); `scenes.mjs export` writes the copy again. Numbers: cityRules.json `bake.follow`.
test/cityFollowMore.test.js.

- **Roads**: a grid of avenues (14 m, 4 lanes, 50 km/h) and streets (8 m, 2 lanes, 30 km/h), their pavements, blocks
  of varied sizes between them (55–110 m apart); the main avenue runs along the middle from the place's west edge,
  where the highway comes in (`entry`). A graph: `roads.nodes [{ id, p }]`, `roads.edges [{ id, a, b, lanes, speed,
  kind, width }]`.
- **Blocks** by district: the centre (office blocks and blocks of flats with shops at street level, a department
  store), the residential rest (blocks of flats, rows of terraced houses, a corner shop); among them a school, a
  hospital, a police and a fire station, a car park (its bays) and a park. A block's buildings stand along its north
  and south roads, a row each when it is deep enough, their fronts and entrances to the road
  (`entrances [{ p, floor, road }]`). What stands on a car park (the climbing gym) has its bays left out and is a block
  the people on foot go round (`extraBlocks`: src/world/life/crowd.js).
- **Units** per floor, counted from each building's floor plan (src/world/gen/city/plan.js): flats (`beds`, their rooms: living
  room, kitchen, bathroom, bedrooms), offices (`desks`), shops; a hospital's wards, a school's classrooms, the police
  station's cells, the fire station's dormitory (`use`). Each room with its rectangle in the place's frame.

**The buildings** (public/library/models/cityBuilding.json, a model file of its own since WP-CITYFILES3: an `entry` over
its building file, its band of floors the file's `ctx`, its doors' and stairs' portals `emit`s, its makers
models/cityFiles.js; the city's API (a scene's buildings and their files, read before it is built; a band of floors; a
building's plan for its people) src/world/gen/city/cityFiles.js since WP-CITYFILES4; Edit world › add › *City building*; drawn from their library files,
world/gen/city/cityBuildingDesign.js): kind, width, depth, floors, floor height, shops below, seed, and a
**detail**:

| Detail | What is built | Where |
|---|---|---|
| `full` | every floor: slabs, the stair core (a dog-leg stair a storey: steps of 0.3 × 0.2 m, a half landing, a wall between the flights, a rail round the well on top), the corridor, the units' walls (brick or concrete between units, plasterboard inside a flat), the doors (sim/doors.js: a flat's front door shut, its inside doors open), windows with panes, frames and curtains, every room furnished (src/world/gen/city/furnish.js) | the inside: a place of its own, 0.2 m voxels |
| `shell` | the outside as it is: walls, windows where the rooms have them, the roof (flat with a parapet, a terraced house's tiled gable), the entrance doors; hollow (on a coarse grid no floors inside: they are its inside's) | the city's own grid (1 m) |
| `box` | walls and a roof | far off (`boxBeyond`, from a point `from`; the Port city's city sets neither, so all its buildings are shells) |

The floor plans: a corridor along the length (a lobby from the entrance to it, the stairs straight across), flats either
side (a hall off the corridor, the bathroom behind it and the kitchen at the window, the living room beside them, one or
two bedrooms; a studio has its bed in its living room); a shop's or the fire station's hall with the stairs against its
back wall; a terraced house's hall along one side, the stairs off it, living room and kitchen downstairs, bedrooms
upstairs. The furniture by the room: sofa, coffee table, armchair, bookshelves of books (`books`), a TV, a lamp, a rug,
a dining table with chairs; a double bed, nightstands, a wardrobe of clothes; counters, a stove, a fridge; a bath or a
shower, a basin, a toilet; desks in rows with office chairs, screens and paper, shelves of files; a meeting table;
pupils' desks and a blackboard; shop shelves of goods and a counter; hospital beds with curtains between; lockers and
hose racks. Pieces keep the doorways and a way between the doors clear (test/cityBuildings.test.js walks every room of
every floor as ai/enemies.js paths go). Chairs, sofas and benches are seats (`world.seats`). Furniture is voxels (wood,
foam, fabric, books, paper, plastic): it burns, chars and falls as any voxels do.

**The pieces are a file** (FEAT-489 stage 1, WP-CITYFILES1): every piece a room is furnished with (the sofa, bed,
desk, shelf, counter, bath … 31 of them) is an entry of public/library/tables/room-pieces.json, read by
src/files/roomPieces.js `roomPiece(name, args)` (read at start with the simulation's tables, files/simFiles.js): its
arguments in order (a building's stored `furniture` keeps `[name, …arguments]`), their defaults, its footprint `w` and
`d`, its `tag`, its primitives (`box` six numbers and its fields, or a cylinder or sphere as it is; `when` a condition),
its seats and its rigid bodies, each number a number, `"$name"` or `"=…"`. The chair and the armchair are the chair
model file's (library/models/chair.json) turned to face out. The scenes' buildings place theirs from their stored
`furniture`, so they draw from the file and place nothing by the recipes. Every piece and every stored room made the
same as the code made it (test/cityFiles1.test.js, against furnish.js at 903960510 from git).

**What a room holds by its kind is a file too** (FEAT-489 stage 2, WP-CITYFILES2): public/library/tables/room-layouts.json,
read by src/files/roomLayouts.js (at start, files/simFiles.js `roomLayouts`), holds each kind's steps (living, bedroom,
study, kitchen, bathroom, office, classroom, meeting, shop, ward, dorm, cell, lobby, hall, utility, storage, garage),
the lists a step picks from by the room's seed (`sofas` and `rugs` colours, the shops' `goods`) and how far a room's
inside is in from its plan (`inset`). world/gen/city/furnish.js is the packer that runs them: `wall` (a piece against
the first wall where it fits: the room's walls inner first, a list, or `{ prefer }`), `put` (at `[q, X, Z]`, from a
named placement `rel`, or `{ wall, s }`; `force`, `solid`), `table` (a table with chairs round it), `taken` (a
rect kept clear), `ignite` (where its fire starts), `each` (over a list, a range, the desks' grid or the beds' row of
the plan), `let`; `when` a condition (`all`, `any`, `gt`, `ge`, `lt`, `eq`, `not`), `as` a step's placement by
name, `else` a step tried when it found none. A value is a number, `"$name"` (`"$goods.0"` an element), `"=…"`
(rig/rigLayout.js layoutExpr, written as the code's sums so they are the same to the bit), `{ pick: <list> }` (the
room's random source, in step order) or `{ if, then, else }`. A room of a kind the file lacks is left empty. Every room
of every kind of building and every scene's furnished building furnished the same as the code did, as voxels and as
bodies (test/cityFiles2.test.js, against furnish.js at 52acb9be3 from git). Then the model a file (stage 3) and
the city's API beside the generator (stage 4): [FEAT-489](../../plans/history/done-items.md#feat-489), done.

**One level.** The streets object (library/models/cityStreets.json) lays one layer of voxels over the whole place on the world's
ground (objects cannot change the ground layer itself): soil and lawn in the blocks, asphalt, pavements, crossings, car
parks in it, all at that one level, so a car never meets a step (kerbs are a surface, not a step); the buildings and
trees stand on it (`y`: one voxel).

**Insides on demand.** A city at 1 m is 400 × 43 × 400 m = 7 M cells; its rooms, stairs and furniture want 0.2 m. So
each building's inside is a place (a child of type `place` of the building: models/composite.js), the building in full
detail in a world round it: built the first time you go in by its door (its main entrance a portal into it, its own
front door the way back out). Those within 40 m of the camera (`prebuildNear`) are built ahead in the background
(main.js `interiorsNear`, sim/prebuild.js), so the door opens at once. A tall building's inside comes in bands of floors
(each at most ~2.5 M cells), its stairs portals from one band to the next. An inside is a zone (`interior: true`) but no
place of the world's own: the places list, the overview's boxes and `placeBoxes` leave it out. Insides that are not
turned have the city drawn round them ([the place round an indoor place](places-and-zones.md#the-place-round-an-indoor-place)).

test/unbundled.test.js checks that nothing in src/ leans on a bundler (`import.meta.glob`, `import.meta.env`,
`require`), so the app also runs unbundled (`npm run serve`).

Measured in node (test/cityBuildings.test.js):

| | Cells | Build | A step |
|---|---|---|---|
| A city of seed 1, 400 × 400 m, 113 buildings, every building a shell | 7.0 M (508 k solid) | 1.7–2.3 s | 62–73 ms |
| The Port city's (seed 7, 300 × 300 m, 90 buildings; offices up to 8 floors) | 3.2 M | 1.5 s | 73 ms (dt 0.2) |
| Six insides near the middle (offices of 5, 7 and 10 floors, a shop, flats) | 0.5–2.5 M each | 0.6–1.4 s each, 4.9 s together | 57–80 ms (the one you are in) |
| A block of flats, 4 floors, 24 × 14 m | 1.0 M | 1.0 s (84 doors, 330 pieces) | |

### The city's files

(FEAT-220, WP-CITYFILES.) **Their size.** The building files' meshes are written small (src/objects/glbCompact.js
`compactGlb`, by tools/authoring/makeCity.mjs as it writes them; `makeCity.mjs compact` for the files on the disk): no
normals (the world voxelizes the triangles and render/cityDrawing.js draws them flat; a reader without normals works
them out flat), the points that are bit for bit the same one, 16-bit indices under 65 535 points. Each region's
triangles read back corner for corner as they were (test/cityFiles.test.js makes every set and piece again with the
generator and compares them with the files). The 505 meshes 15.7 to 3.4 MB; the folder (meshes, entries, pictures)
23.6 to 11.2 MB. `makeCity.mjs buildings` writes only what changed: a piece already on the disk is its shape (its id
its shape's hash); a set the same as on the disk is left with its picture and time; one that changed keeps its picture
for the bake to make again (its rev newer). Left: the entries (6.4 MB: the collision shape, the plan, the parts'
physics written out in full) as they are.

**The scene's file.** Each inside is kept once, in its building's children (files/sceneFile.js `toSceneFile` leaves
out the zones models/composite.js `liftPlaces` made of places in objects; lifted again as the file is read, an older
file with both reads the same): the Port city's file 2.35 to 1.52 MB, the region's 3.30 to 2.16 MB.

**Built again.** A building's voxel claims (models/meshVoxels.js `claimGrid`: the triangles' crossings along each
axis) are kept between builds (`voxelMemo`; models/buildingFile.js `buildingPrims`, keyed by the file, the ctx its
pieces were laid by, its colours aside, the voxel size and the grid's exact phase; at most `memoCells` cells,
src/files/rules/buildingVoxels.json, the oldest let go first), so a zone built again or an inside entered again reads
them. The worlds are the same cell for cell. Measured in node (warm, the build alone): the city zone 645 to 390 ms,
city-b20 770 to 540 ms, city-b0 (a house) 120 to 90 ms; from the files and from the generator the same (the generator's
buildings are the same files).

**Partitions.** A wall between two rooms of one flat is plaster, a wall to another flat, the stairs or the corridor
brick or concrete, run by run along a room's side (world/gen/city/cityBuildingDesign.js; one box a side made a partition beside
a party wall one, its brick taking the voxels both had): the Port city's house city-b0 has 1208 voxels of plaster
partitions where it had none (nine inside pieces made again, the twelve sets that place them).

**A city placed in the editor** is saved as the Port city is: world/gen/city/citySaved.js `citiesSaved` (run by
`toSceneFile`) writes a City streets object's layout (`layout`, with `of`: the seed, size, station and centre it is
of) and a City building's file (`file`) and, in full detail, its furniture (`furniture`, with `of`: its file, seed
and band of floors) into the file, so it opens with nothing generated; what is of other params (its seed changed
since) is laid out or furnished anew and saved again.

## The climbing gym

On the city's main avenue (the highway's way in), at the south end of the car park by the station road (x 205,
z 121.5 of the city's frame; sim/climbGymLayout.js `GYM_SIZE`, src/files/rules/climbGymPlan.json), a tall steel-framed hall, 44 × 30 m and 14 m high, its
front glazed, its name over the door (**BLOC & ROPE**). [library/models/climbGym.json](../../../public/library/models/climbGym.json) (its plan [sim/climbGymLayout.js](../../../src/sim/climbGymLayout.js)) is one
model in two parts: `outside` in the city (a metre's voxels: the box, its cladding, the lit glass front, the sign; its
door a portal into the gym) and `inside`, the gym's own place (`climbGym`, a child place of the building: `interior`,
`indoor`, a 0.3 m grid, 48 × 16 × 38 m with the street before its front; built ahead when the camera is within 40 m).
Phase: [PLAN3 DR](../../plans/history/plan3-do-dz.md#phase-dr--a-climbing-gym-in-the-city-with-its-people-and-its-bar).

Where everything is comes from `gymLayout()` (the model, its drawing, its life and the tests share it):

- **the bouldering walls** along the back wall, over thick crash mats (0.35 m, blue, 2 m pads): a slab (−12°), a
  vertical wall, an overhang (25°), a 45° cave, a competition wall with five volumes;
- **the rope walls**, 12.5 m: two auto-belay routes, three top-rope routes (each its rope hanging from the anchor when
  no one is on it), three lead routes on a 16° overhang with volumes (quickdraws every 1.15 m from 2.2 m,
  `LEAD_CLIPS`); a rubber floor below;
- **the training area**: a frame with three hangboards, a campus board (20°, its rungs), a system board (a 40° wall of
  its own over a mat); the warm-up mats beside it;
- benches before the walls, chalk buckets at the walls' feet;
- **the changing rooms** (men's, women's: lockers, benches, mirrors), **the reception desk** by the door (its screen,
  the card reader);
- **the bar and café** in the front corner: the counter (an oak front, a concrete top), the back counter in steel with
  the espresso machine and its grinder, the beer tap, the drinks fridge (its bottles lit), the glass washer, shelves of
  glasses, the menu board; eight tables of four by the windows;
- the hall: a polished concrete floor, oak boards in the café, the walls' faces (a mural band), the roof's steel
  trusses and deck, ducts, rows of LED high-bays (emissive; a few real lights by the quality); beyond the glass the
  avenue and the buildings over the road, their windows lit at dusk.
- **its floors** (`floors`, FEAT-267) as the hall's file draws them over the ground: the concrete 1 cm, the rope walls' rubber and the
  café's oak 3 cm, the street's pavement 12 cm; with the mats, the floor its people stand on (sim/climbGym.js `floorAt`) and walk
  boxes for you ([climbing › out of the wall, on the floor](../people/climbing-parkour-ropes.md#within-the-joints-limits-out-of-the-wall-on-the-floor-feat-267)).

**The walls** are climbing rocks ([models/climbRock.js](../../../src/models/climbRock.js) with `surface: 'gym'`),
objects of their own in the place: a plywood wall 0.3 m deep (wood voxels) where the crag's is a block of stone, **set
with routes** (`gymRoutes`): `routes` lines up the wall, each its own colour (`HOLD_COLOURS`: no two alike on a wall)
and grade (`GYM_GRADES`: Font 4–7A on the boulders, French 5a–7a+ on the ropes, by the wall's grade and spread across
its routes), the holds by the grade (jugs and ledges every ~0.3 m on the easy ones … crimps, slopers and pockets every
~0.45 m on the hard; bigger on a steep wall for the same grade), stepping either side of the route's line, foot chips
of its colour between, two marked start holds at head height over two foot holds, a jug at the top to match; `volumes`
plywood pyramids and triangles (`relief` type `volume`, `volumeOff`) bolted on, the holds on them turned with their
faces. Each hold found on the wall carries its route (`route`): a climber on a route uses its colour only
(ai/climbAI.js `allowsOf`, ai/climbPlan.js `msg.route`). A gym's wall is not topped out (`topOut` off): at the top hold
the climb returns `'topHold'` (the gym's life drops him to the mats or has him lowered off: ai/climbAI.js `lowerOff`).
`belay`: 'top rope', 'auto-belay' or 'lead' (each a rope over its routes: ai/topRope.js).

**The walls drawn**: as a procedural region of the library object `nature/rocks/climb-rock` (part `object / Rock` has
`gen: { kind: 'climbFace' }`; src/objects/procedural.js, render/objectFiles.js): render/climbRock.js registers the
generator and draws the natural rock or, for surface 'gym', the wall from
[render/climbGymWall.js](../../../src/render/climbGymWall.js) (no SDF sampled: a 12.5 m wall would be millions of
samples): the plywood face as a grid moved out by the volumes, each wall its paint, the volumes theirs, shoe rubber low
down, the panels' seams and the T-nut grid in a texture; the holds as resin shapes by kind (one instanced mesh each) in
their routes' colours, chalked on their tops (an instance attribute: more on the starts and the hard ones), the bolt in
each, tape by the start holds; the anchors, the quickdraws up the lead routes, the auto-belays' boxes. The ropes
(render/climbRock.js `ropes`) are tubes: a top rope from the harness up to the anchor and down to the belayer's hands; a
lead rope down through the quickdraws he has clipped; an auto-belay's strap; the top ropes no one is on hanging down
both strands.

**The gym drawn** ([render/climbGym.js](../../../src/render/climbGym.js) `ClimbGymDrawing`, a prop of the model): its
geometry is library files, modelled once by git e0001b44:scripts/makeClimbGymFile.mjs and drawn from them (render/objectFiles.js):
`buildings/climb-gym-hall` (the hall, the mats, the rooms, the bar, the training area, the city beyond the glass, the
LED high-bays, the menu board's and facades' canvas textures kept as PNGs) and `buildings/climb-gym-exterior` (the
cladding, glass front and the lit sign, in the city). In code: the real lights and what moves: the drinks (made on the
back counter, carried, on the tables, the empties on the tray), the people's gear (a chalk bag, a harness and its loops,
near the camera), the chalk dust (motes puffed where a hand goes into a bag and off the climbers' hands, drifting down).

**Its life**: [people-and-ai.md](../people/climbing-parkour-ropes.md#the-climbing-gyms-people-members-belayers-the-bar).
**Its sound**: the hall's chatter while it is busy (audio/sound.js, the feast's murmur), the thud of a body on the mats,
the clip of a quickdraw, the coffee machine, the tap (player/walk.js `gym`; the music: `gymMusic`, a four-on-the-floor
beat, a bass line).

**Opening it**: `?scenario=climbGym`, or `?scenario=crag` (an alias, `SCENARIO_ALIASES` in src/files/sceneKeys.js, to
the gym); the place keeps its own clock, an October evening at 18:36, its busiest hour; its camera from the lobby over
the bouldering hall. In the Port city by its door on the main avenue. The natural crag's three faces and climbers are
kept as a test fixture (test/fixtures/cragRocks.scene.json) for the climbing tests.

The place: 48.2 × 16.2 × 38.1 m at 0.3 m (1.12 M cells), built in ~0.2–0.4 s in node; its walls' holds found in a
worker (0.1–1.6 s a wall in node, the rope walls the longest).

## The railway: the Port city to Eastgate

A double-track electric line runs east along the coast from the Port city's station to Eastgate's, a second city 600 m
further on (the places `railway` and `city2`; the plan: src/world/transport/rail/plan.js; the line as tracks: src/world/transport/rail/line.js; the
models: library/models/railStation.json and the railway's other model files; drawn: render/rail.js, render/railTrain.js). Left-hand running, as in Belgium: track A (the
northern) eastbound, track B westbound, 5 m apart.
Phase: [PLAN3 BD](../../plans/history/plan3-ba-bz.md#phase-bd--the-railway-trains-between-the-port-city-and-eastgate).

- **The stations** lie in a strip along each city's north edge, kept clear of roads by its layout
  (`cityLayout({ …, rail: { from: 'e' | 'w', name } })`: its north street moves to z 52, the station's front; the
  layout's `stations` give its rects, its entrance on that street's pavement with its road, and its spots: the hall,
  the platforms, the footbridge's ends, for the city's life). The tracks lie on the ground itself, in a trough a metre
  down (library/models/cityStreets.json leaves it open), so **the platforms are the city's level**: no step from the street to the
  platform, none from the platform into the train (its floor 0.8 m over the rails, the rails 0.2 m over the ballast).
  Side platforms (75 m; platform 1 by the building on track B, platform 2 across on A), their coping, tactile strip and
  yellow line; canopies on Y columns with a glazed strip, the lights, name boards, platform numbers, departure screens
  and a clock under them; benches and bins. The building: a glazed hall between brick ends under a roof with a deep
  overhang, the name in lit letters; inside the ticket office, two ticket machines, the big departure board, a clock,
  benches, a kiosk. A footbridge over the tracks: stairs of 38 steps (0.17 m) with a landing, handrails, a glazed deck,
  lift towers. Both termini: buffer stops, a crossover in the throat. Eastgate (seed 31) has its centre district by its
  station (`cityLayout({ …, centre })`).
- **The railway** place (a metre's voxels, the track drawn instanced: cheap): the line on the polder, up a 2 m
  embankment (2.4 % at most) to a truss bridge over the river, down again and through a cutting in a low ridge
  (tools/authoring/lands/portCoast.js `railwaySurface`, baked into the railway's terrain: the bed, its 1 : 1.5 slopes, the river, the ridge; the land drawn round the
  places has them too); a lane crosses it at a level crossing (half barriers on the right of each way, their lights and
  St Andrew's crosses); fences either side.
- **The line drawn**: ballast with its shoulders, concrete sleepers every 0.6 m and their clips (the library's `props/rail/sleeper`, instanced), rails
  (head, web, foot), crossovers, buffer stops; the overhead line: H-beam masts between the tracks every ~45 m, their
  cantilevers with insulators and steady arms, the messenger wire sagging between them, droppers, the contact wire
  5.3 m over the rails zig-zagging ±0.2 m; signals on the left of their tracks (red, yellow, green lamps).
- **The train** (src/vehicles/train/trainData.js: data, no three.js; render/railTrain.js `buildTrain`; both from
  src/vehicles/train/train.js): an EMU of 3 cars (2–4), 20 m bodies on a 20.5 m pitch, 2.84 m wide; two pairs of sliding plug
  doors a side per car (x ±5.2, 1.3 m wide); a cab at each end (sloped windscreen, the driver's desk with its screens
  and master controller, his seat, the partition with its door), open gangways with bellows, seats in bays of four
  (moquette, shells, headrests, armrests, tables by the windows), vestibules with grab poles and glass screens, luggage
  racks, light strips, information screens; the pantograph raised on the middle car, bogies with their wheelsets, discs
  and springs. The `railTrain` model (library/models/railStation.json and the railway's other model files, in Edit world's Railway group) is a unit standing at a platform;
  in the Port city world the units are the running service's (render/trains.js; timetable, signals, doors, riders and
  the cab: [vehicles.md](../vehicles/rail.md#the-railway-trains-between-the-port-city-and-eastgate)).
- **Fully accessible: walk bodies.** A metre's voxels cannot give a 0.17 m step or a floor 0.8 m over the rails, so the
  train and the footbridge are modelled meshes with a collision body of boxes (sim/walkBodies.js, `world.walkBodies`: a
  model's `walkBodies`, placed by the voxelizer): floors (with the doors' gap fillers out over the platform's edge, the
  gangway plates), walls with doorways, door leaves (left out while `open[door]`), seats, the cab's desk. The
  walk-through (player/walk.js) stands on the voxels' floor or a body's, whichever is higher, and is stopped by either;
  the seats are `world.seats` (E to sit). A moving car is the same body with its `origin` and `yaw` set each step
  (src/vehicles/train/aboard.js). A body that heels and pitches (the frigate's decks under way: src/vehicles/ship/frigateDecks.js; the
  castle's drawbridge) gives its whole rotation `R` instead of `yaw` (sim/walkBodies.js: `toBody`, `fromBody`,
  `bodySolidAt`, `bodyFloorAt`, `bodyAt`).

**The contract** (src/world/transport/rail/line.js, for the trains that run): `railLine()` → `{ tracks, stations, signals, crossings,
crossovers, order, bridge, cars, floor }`, the scene's (FEAT-205 (c), WP-LANDDATA: portCity.scene.json `railways.portLine`
places the tracks, their points, speeds and links, the platforms, signals, crossings and crossovers; `scenes.mjs export`
writes the copy the code reads at start, railLine.json, read by src/files/railLines.js, and `check` fails when it
differs; nothing of the line is built at load: an edit of the line is an edit of the scene's `railways`); tracks per place in their direction of travel (`A@city → A@railway → A@city2`,
`B@city2 → B@railway → B@city`: `next`/`prev`; a train leaving one enters the next at s 0), their `points` (world, the
rails' top, every 5 m), `length`, `speed` limits; stations one per platform (`track`, `at`, `from`/`to`, `stop`: where
a head stops, `platformSide: 'left'`); `pointAt(track, s)` → `{ p, dir, grade }`; a car's pose
`carPose(pointAt(track, s_head − (k + 0.5) · 20.5))`. The renderer reads `world.rail`: `aspects[signalId]`,
`crossings[id].down` (0..1) and `.warning`, `departures` (else a quarter-hourly service), `clock`.

| Place | Build | A step (dt 0.2) | Drawn |
|---|---|---|---|
| Railway (600 × 16 × 60 m) | ~0.9–1.5 s, 70 k solids | ~28 ms | the line ~180 k triangles in 32 meshes (sleepers and clips instanced) |
| Eastgate (300 × 41 × 300 m) | ~2.0–2.6 s, 236 k solids | ~100 ms (its life) | its station ~13 k triangles + text panels, the line ~92 k |
| A train of 3 cars | | | ~37 k triangles, ~40 meshes a car (each door leaf its own) |

(node, one core, a loaded machine.) Tests: test/railway.test.js (the line's continuity and chaining, the platforms level
with the train's floor, the stations on the cities' streets, a walk from the street over the footbridge into a standing
train, along it into its cab and through its gangway, the cars' colliders, Eastgate, the places joined both ways).

## Limits

- **The terminal**: the cranes, the carriers and the worked boxes are not voxels (you walk through them; they do not
  burn or block a shot); the hull does not sail off and in; no lorries or trains served (the gate and the rail spur
  stand still); no people on the quay (lashers, drivers). A carrier broken with a box on it keeps it (the call is not
  finished); a stuck carrier's job is handed on only between its routes (no turning mid-route); a crane's lookahead is
  one move (two stall the calls).
- **The roads**: the road edges' bands are the city's carriageways only (not the pavement's edge to the lawn, nor the
  Fantasy world's dirt roads).
- **The city**: its buildings are shells on the city's grid; their floors exist only in their insides, built when
  near. A city only built ahead (not yet run) has no residents or traffic.
