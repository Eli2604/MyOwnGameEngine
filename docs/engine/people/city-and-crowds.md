# City life and crowds

The living city (its residents, traffic, buses, police, crime and riots), voyages' crews ashore, the
period clothes of seamen and villagers, and the low-poly stand-ins drawn while the full figures load
or beyond their distance. The figures themselves: [Humans and archetypes](humans-and-archetypes.md),
[Clothes and kit](clothes-and-kit.md); the boats and voyages: [Vehicles](../vehicles/ship-crew-and-voyages.md#boats-on-voyages-srcworldtransportseavoyagesjs).

## The city's life: residents and traffic

A city place with a layout (`src/world/gen/city/layout.js`: roads, blocks, buildings and their units) lives
through `cityLife(sim, layout, { residents, cars, seed, origin })`. It steps in `sim/simulation.js`
while `world.city` is there.

- **Residents** (civilians, side *neutral*): a home (a flat or house with a bed), most adults a job
  (office desk, shop counter, classroom, ward, police, fire station), children their school, some a
  car parked near home. A daily plan by the world's clock and date (`sim.weather`'s time and day; the
  weekday from the date): up, cooking and breakfast, to work, desk, lunch (desk or café), shop or park
  on the way home, cooking and dinner, TV or a book, bed.
  - Shifts: hospital and police early, late and night (22:00–06:00, sleeping by day); the fire
    station 24 h every third day, asleep in its dormitory.
  - The retired and unemployed: park, shops, café, a nap. Weekends: up late, shops, park.
- **Ways**: indoors from the spot through the rooms' doors and down the dog-leg stairs of the
  building's core (`src/world/gen/city/indoor.js`: the floor plan of `src/world/gen/city/plan.js` as a graph of rooms and
  doors), out of the door, along the pavements (`src/world/gen/city/streets.js`: a graph of walking lines down
  each side of each road, joined round corners and over crossings), in at the other door and up to
  the spot; by car when it is far and the car near.
  - Clips: `walk`, `stairsUp`/`stairsDown`, `run`, `sitChair` (tables, sofas, café), `deskSit`,
    `sleep` (in bed), `idle` (counter, stove, ward), `carDrive`.
  - Spots come from the room's rectangle (`indoor.js` `spotIn`). At rest a resident moves onto the
    nearest free seat or bed body within ~3 m (`life.js` `onFurniture`, `world.seats`, `world.beds`;
    see [Furniture as bodies](../physics/rigid-bodies.md#furniture-as-bodies-simfurniturejs)),
    sitting on it or lying along it; with none, he stands about.
- **Traffic** (`src/world/transport/routes/traffic.js`): cars on the road graph's lanes, keeping right, their speed by
  the intelligent driver model (to the road's speed; braking for the car ahead with a gap of
  2.5 m + 1.3 s, for a red or amber light at the stop line, to give way, for people on a crossing
  it turns across, at the end of its way).
  - Junctions of four roads or with an avenue have lights: two phases, 24 s green, 3 s amber, 2 s all
    red, offsets along the grid. A T of streets is give-way (the stem waits for the through road and a
    clear junction). A car never enters a junction it cannot leave.
  - Inner lane to turn left, outer to turn right. Kerb bays and car-park bays: out when the lane
    behind is clear, in at the end of the way. Ambient cars drive bay to bay.
  - Buses run a loop with stops (20 s at each, a stop every ~180 m; two lines in the Port city, 822
    and 548 m round).
- **By bus** (`life.js` `byBus`, `BUS`; `traffic.js` `busEta`, `busAtStop`): a resident with no car
  to take who goes 140 m or more takes the bus when it is sooner than walking, weighted by liking (the
  old and children more, everyone in the rain): from a stop within 170 m of where he is to one within
  170 m of his goal, on the same line, the bus's real ETA counted as his wait.
  - Legs: walk to the stop, the bus, walk from the stop. At the stop he waits by its post (a little
    apart, facing the road); he boards when his bus stands there with a seat free (60 aboard at most),
    rides out of sight (heads drawn at the windows, `render/cityLife.js`) and gets off at his stop.
  - No bus in 25 min: he walks. Riders do not flee; a trip given up takes them off the bus.
  - Stops are drawn as a post with its sign. The Port city has ~40–50 rides in a weekday morning's
    two hours (`test/cityLife.test.js`).
- **Crossings**: people step onto a lit crossing only in their walk phase (not its last 5 s), onto a
  zebra when no car is within 3 s of it or in the junction; cars turning across a crossing in use wait.
- **Danger**: a fire (ignitions; burning voxels found in a slice of the solids a step; heat and smoke
  near a resident), an explosion or gunfire noise. Those within reach (35, 90, 110 m) run (3.3 m/s)
  out of their building along a *flee field* (one Dijkstra per danger: from every pavement point the
  way to the nearest point far enough away), wait a quarter of an hour or more and do not go back
  while it lasts (45 min). The first calls the fire brigade or police (`world.events`:
  `{ type: 'call', service }`); a fire engine or police car comes from its station through traffic,
  lights flashing, through red lights, stays a quarter of an hour and returns.
- **Level of detail**: every resident's place is a function of the clock (his activity's spot, or
  s along his way at his pace: no pathfinding, no physics).
  - The nearest outdoors (within 80 m of the player, or of the camera when nobody walks; height
    difference counted double; at most 32: `LIFE` in `src/world/life/life.js`) are also people of the world
    (`world.enemies` records, `civilian`, drawn by `render/enemies.js` in their clothes' colours, hurt
    like anyone), who wait at crossings and open doors they pass. A shut door of the world on the walk (its door
    mark within `residents.lead` m) is walked through by its handle at the world's pace ([the door
    walk-through](humans-and-archetypes.md#the-door-walk-through), WP-DOORS2): the walk's s held meanwhile, then on
    from the walk's nearest point past it; a door he left open shut by the city after `residents.closer` s
    (src/files/rules/doorWalk.json). A fast clock (over 1.5×) opens it as before. Switching near/far keeps s.
  - The nearest cars (within 70 m, at most 4, clock at real time) are world cars (`sim/cars.js`
    dynamics, `ai/carDriver.js` driving along the lane's points at the lane model's speed); the rest
    move on their lanes.
  - **Into and out of their cars** (FEAT-328, WP-PORTGETIN): a resident who is a person of the world, walking to his
    parked car within those 70 m (the clock at real time, the city's own place), has it handed over to the world where
    it stands (`traffic.js handOver`: its world car, parked, its size its kind's) when his walk to it has
    `city.getIn.startAt` (6 m, src/files/rules/traffic.json) left, and gets in by sim/occupants.js `boardSequence`:
    round it to its door, the handle, the door, one leg, the seat, the other leg, the door shut
    ([into a car step by step](../editor/rig.md#into-a-car-step-by-step-feat-328)). Seated, the traffic drives it
    (`setOff`): its world car put on the lane model's way out of its bay, then under the world's dynamics, he at its
    wheel in sight. Arrived within reach, the same car on the way into its bay (eased onto it at `catchUp`, 1.5 m/s over
    that way, where it stopped is up to a metre off it), he gets out by `exitSequence` and walks on from where he
    stands. Such a car stays the world's while it stands or pulls in and out of its bay within 80 m (the nearest
    `keepParked`, 3), and is the traffic's again further off. A resident at the wheel of any world car is seen in it
    (seated by `setDriver`), of a traffic car out of sight. Far, or the clock fast, he is put in and out of it at once
    as before; a trip given up while he gets in takes him out of its seat and lets the car go (test/portGetIn.test.js).
  - Far cars, people and lights are instances (`render/cityLife.js`); far people are the instanced
    low-poly human in their clothes, walking in its vertex shader (`render/crowdFigures.js`; see
    [Performance and rendering](../rendering/people-drawn.md#full-figures-within-a-budget-the-far-crowd-instanced)).
- **Inside a building** (the Port city, `src/portCity.js`: building shells in the city's place, each
  interior a place of its own, `city-<id>`): the city's place runs its life (kept going while you are
  elsewhere: `persist`). Go in by a door and the same city goes on, the people in that building (that
  band of floors) become the world's, in the interior's frame (`cityInterior(sim, zoneKey)`, called by
  `sim/createSimulation.js`); back out, the city's place again.
- **Clock**: the world's sky clock when it runs (a jump puts everyone where their plan has them); else
  the city's own from the world's time of day at real time (`timeSpeed` changes it).

**Use:** a scene's or place's `city: { layout, residents, cars, seed }` starts it
(`sim/createSimulation.js`); the Port city scene has one.

**Cost** (node, `test/cityLife.test.js`: 400 residents, 122 cars, player in the middle of a 300 m
city, 07:54 on a Tuesday): ~0.3 ms a step for residents and lane traffic, ~0.7 ms per car under world
dynamics (4 at most: ~3–6 ms in all); at ×60 time ~0.9 ms mean. In the Port city's place (300 × 300 m
at 1 m voxels, 300 residents, 92 cars) the city's part of a step is ~1.1 ms mean at real time (11:00),
~2.3 ms mean at ×60 through the morning rush (the place itself ~60–140 ms a step at dt 0.2 on a loaded
machine).

**Files:** `src/world/life/life.js` (plans, residents, LOD, buses), `src/world/gen/city/layout.js`, `src/world/gen/city/plan.js`,
`src/world/gen/city/indoor.js` (rooms, doors, spots), `src/world/gen/city/streets.js` (pavements), `src/world/transport/routes/traffic.js`
(lanes, lights, buses), `render/cityLife.js` (instances), `render/crowdFigures.js` (far people).

History: [PLAN3 phase AH](../../plans/history/plan3-m-az.md#phase-ah--the-port-city-the-harbour-the-highway-and-a-living-city)

## Traffic on the routes

Roads drawn in the Terrain editor (Terrain › Polyline › ⛙ Route: their route network, `world/transport/routes/routeNet.js`
`routeNet`) carry traffic of their own ([FEAT-238](../../plans/PLAN.md#feat-238) RT3): each road a **density
curve over the day** and a **mix** of vehicles, the vehicles coming in at the network's open ends and driving to
the others by the quickest way, jams forming at a lane drop, a light or an incident and clearing by themselves.
**Every road has traffic** unless its setting says none (WP-TRAFFIC2; the user: "if the setting determines a road has
no traffic it has none"). A city's own streets keep the city's cars above (`world/transport/routes/traffic.js`: owned, parked,
driven to where their people go), but those run on this model's rules: [the city's cars on the flow model](#the-citys-cars-on-the-flow-model).

- **A road's traffic** is its route's `traffic` field, saved with the scene in its terrain layer
  (`params.layer.routes[i].traffic`; `world/gen/terrain/terrainLayer.js` `normalizeRoute` keeps it):
  `{ on, curve: [24 values: vehicles an hour coming in at each of its open ends, by hour 0..23], mix: { car,
  van, truck, bus, motorcycle, bicycle: shares }, limit: km/h (optional) }`. What is not set takes the defaults
  of `src/files/rules/traffic.json` (a morning peak at 08:00 and an evening one at 17:00, ~70 % cars);
  `traffic: true` is all defaults. A road whose `traffic` is not set has the defaults; `false`, `{ on: false }`,
  `scale: 0` or a curve of zeros is none (`flowSpec.js trafficSetting`: undefined not set, null none, else the spec;
  `effectiveTraffic`; `keptTraffic`: off is kept as `{ on: false, curve, mix, scale }`, so on again it comes back).
  `scale` (the density slider, 0..`slider.max` = 3) multiplies the curve. The world's `roadTrafficDefaults: false`
  puts traffic only on the roads that have it set. Between the hours the curve is read linearly (`curveAt`).
- **The kinds** are library vehicles, their numbers their rig files' (`world/transport/routes/flowSpec.js` `trafficKinds`;
  the rules file names the rig and the tuning group): the car, van and truck `shaped-cars.rig.json` (their size
  its `made`, their manners its `cruise`, `accel`, `decel`, `headway`, `gap`), the bus `bus.rig.json` (`cityBus`,
  📦 vehicles/road/city-bus), the motorcycle and the bicycle `motorcycle.rig.json` (their sizes `motorcycle.L/W/H`,
  `bicycle.L/W/H`; their manners the groups `motorcycleTraffic`, `bicycleTraffic`). A bus here is through
  traffic; a timetabled bus line is a transport service's.
- **The links**: each road edge of the net (kinds road, highway, street, avenue) as one link a way, its lanes
  halved between the ways (one lane: one way), each lane's place right of the road's middle; a link goes on into
  the links leaving its end node (not back along its own road). Not a second road graph: a directed view of the
  net's edges, rebuilt when the net is.
- **Demand**: at each open end of a road with traffic (a node no other road meets; a road with none: its first
  node) a Poisson stream at its curve's rate over its open ends; the kind the one furthest behind its share (the
  mix kept to within a vehicle). A vehicle that finds no room waits at the entry (`waiting`). Its way: Dijkstra
  over the links (length / limit) to a sink chosen at random (another open end; a closed net: any node).
- **Near** (within `near` = 300 m of the camera, out again past `near + margin`; at most `maxNear` = 600
  vehicles, the nearest links first): one by one. The intelligent driver model (IDM, as the city's cars: its
  kind's cruise capped by the road's limit, a, b, T, s0); lane changes by MOBIL (politeness 0.3, a threshold of
  0.15 m/s², at most 4 m/s² of braking asked of the new one behind; thought of about once a second); a lane that
  ends at a lane drop is left as soon as there is a gap (6 m/s² allowed), its drivers let in turn (the one in the
  lane that goes on lets in the head of the ending lane when it is wholly ahead: a zip); a red light, or an amber
  one it can stop for; at a junction without lights the narrower road gives way (to anyone on the wider within
  4 s, and for 2 s after another has gone through); an incident (`addIncident`: a lane or the road blocked at s
  for a time) a stopped obstacle. **Turning lanes** (WP-TRAFFIC2): within `turnLane` = 150 m of a junction a
  driver keeps to its turn's lane (keep right: a left turn or a U-turn from the innermost lane, a right from the
  outermost: `world/transport/routes/turnAt.js`), changing to it as a lane drop's drivers do and easing off when one alongside
  is in the way; at a junction every lane goes on (into its turn's lane); a lane drop is a road going on as one with
  fewer lanes (`L.drop`), not a junction with a narrower road. Lights: at a crossing with lights vehicles stop 19 s of 60 for the people
  crossing; at a junction of three roads or more where a road has lights, two phases by the roads' axes (27 s
  green, 3 s amber each).
- **Far**: the same vehicle records as flow. No lanes; each one's speed from the room to the one ahead times the
  lanes, less its length and gap, over its time gap (the triangular fundamental diagram one vehicle at a time),
  at most its cruise and the limit; out of a link at most at its capacity (1 / (T + (length + gap) / v) a lane;
  at a lane drop the lanes out × `mergeCap` 0.6, about what the drivers near manage) and only into room (a link
  holds `jamDensity` 0.14 vehicles a metre a lane). A link's density and speed are its vehicles' (`flowCounts`).
- **The swap**: a link goes near or far as a whole; no vehicle is added, dropped or moved (going near, each takes
  the lane with the most room ahead of it, front to back; its drawn place eases across, `lat`). Near and far
  give about the same throughput at a lane drop (~1050 and ~1100 an hour through a two-into-one drop at 50 km/h).
- **In a scene**: `render/routeTraffic.js` makes the world's traffic for its net (`attachRoadTraffic(world,
  net)`: once a net; none when no road has traffic), sets its focus to the camera and draws the vehicles near
  and the far ones within 900 m, one instanced draw a kind (its 📦 object's coarsest level fitted to the kind's
  size, a paint colour each). The simulation steps it in the world step `roads` (`sim/worldSteps.js`) on the
  sim's clock (the weather's time of day when it runs: a jump of the clock sets the traffic's time).

### The city's cars on the flow model

The city's own cars (`world/transport/routes/traffic.js`, WP-TRAFFIC2) stay the city's records (an owner, a bay, a way to
where their people go, the police's and the thieves' fields), on its streets' lanes, but drive by this model:

- **Far** (an ordinary car: not a bus, a patrol, the emergency services, a stolen or chased one; further than the
  rules' `city.near` = 150 m from the focus, back within near − `margin` = 120 m): flow, its speed `flow.js
  farSpeed` (the room to what is ahead of it — the car in front in its lane, a red or amber light's stop line, a
  junction it cannot get out of, people on a crossing, a roadblock, the end of its way — less its gap, over its time
  gap, at most the street's speed; the road's state's `T` and `s0` on ice and snow), no acceleration of its own. It
  keeps its lane, route and place: near again it drives on where it is, and it turns, parks and arrives as before.
  No focus (a test, a headless city): all near.
- **Near**: the city's IDM as before (sirens, pursuits, bus stops, crossings, give-way, the world's dynamics within
  `physR`), and **MOBIL** on a straight through a street of two lanes a way (not within 40 m of its end; its turn's
  lane kept: `planRoute` chose it): the gain, the old and the new one behind's share × politeness, the braking asked
  of the new one behind at most `safeBrake`; eased across (`c.lat`).
- **Counts**: `traffic.js cityTrafficCounts(city)` → `{ vehicles, near, flow, avgSpeed, routes: { 'city-<edge id>':
  { name, vehicles, speed, queue } }, queues }` (queues by `flow.js queueOf`); the routing pane's counts add them.
- **Cost** (node, a 900 × 900 m generated city, ~210 of 300 cars on the move, the focus at a corner): the traffic
  0.22 ms a step before, 0.12 ms with the far ones as flow (all near: 0.18 ms, MOBIL added). The Port city's city
  (93 cars, a few on the move at a time): ~0.01–0.02 ms a step either way.

**The city's life as the place's settings** (FEAT-247 (5)–(7), (9); ⛰ Terrain › 🏙 City life, editor/cityLifeRows.js,
world/life/cityLifeSettings.js): where its cars become flow (`flowNear`, m, within `city.flowNearRange` 40–800
in src/files/rules/traffic.json; unset: `city.near`) and its buses' hours (on a timetable or not; every, first,
last: `city.busTimetable`). Side streets are quieter by default: a route's density is its kind's
(`defaults.kindScale`: a street 0.35, the rest 1; world/transport/routes/flowSpec.js `kindScale`), the baked
city's streets written with it. The assistant: `setRoadTraffic` (a route or a match: density, on, reset),
`getCityLife`, `setCityLife` (editor/assistantCityTraffic.js, the transport group).

Left: the far cars still step on the city's substep (0.25 s) one by one (as flow, not as a link's aggregate); conflicts
inside a junction (a left turn across the oncoming traffic) are the lights' and the give-way's only; the city's streets
are not links of the routes' net (`net.city` is left out of `attachRoadTraffic`), so a road's traffic does not drive on
into a city's streets.

**The API** (for the routing panel and the assistant, RT4; `world/transport/routes/flow.js`, `world/transport/routes/flowSpec.js`):

| call | what |
|---|---|
| `createFlow(net, { specs, defaults, lod, seed, hour, focus, model })` | the traffic of a net (lod `auto` \| `near` \| `far`) |
| `stepFlow(T, dt)` | dt s of the clock on (substeps of 0.5 s, at most 60 a call) |
| `T.focus = [x, z]` | where the camera is |
| `setRouteTraffic(T, routeId, spec)` / `routeTraffic(T, routeId)` | a road's curve and mix now (null: off) / its spec |
| `flowCounts(T)` | `{ hour, vehicles, near, far, waiting, avgSpeed, byKind, spawned, exited, spawnedByKind, routes: { id: { name, vehicles, speed, queue (m), queued, waiting, on } }, queues: [{ route, link, length, vehicles, at }], links: [{ id, route, lanes, near, vehicles, density (/km/lane), speed, queue }] }` |
| `addIncident(T, { link \| route, dir, s, lane, duration })` / `clearIncident(T, id)` | a lane (−1: all) blocked |
| `vehiclePose(T, c)` | `{ x, z, y, yaw }` of a vehicle |
| `attachRoadTraffic(world, net, o)` | `world.roadTraffic` for the net |
| `normalizeTrafficSpec(spec)`, `curveAt(curve, hour)`, `trafficKinds()` | a spec kept clean, the curve's rate, the kinds |
| `trafficSetting(raw)`, `effectiveTraffic(raw, defaults)`, `keptTraffic(spec)` | not set / none / a spec; in effect; what a route keeps |
| `farSpeed(room, gap, headway, vmax)`, `queueOf({ vehs, limit })` | the far model's speed; a link's longest queue (the city's cars use both) |
| `layerRouteTraffic(layer, routeId)` / `layerWithRouteTraffic(layer, routeId, spec)` | a saved terrain layer's road traffic / a copy with it set (the editor saves that layer) |

**Cost** (node, `test/routeTraffic.test.js`): ~2000 vehicles on ten 4 km roads, 556 of them near, ~0.17 ms a
step of 0.5 s on the dev machine (all far: ~0.05 ms; the budget the test holds: 6 ms, for a loaded machine). A 6 × 6 grid
of signalled two-lane roads at the default curve's peak is over its capacity (queues at the entries grow): the
default curve is for a road, not a whole grid's every street.

**Files:** `src/world/transport/routes/flow.js` (links, demand, IDM and MOBIL, flow, LOD, counts, the world step),
`src/world/transport/routes/flowSpec.js` (kinds, specs, the layer), `src/world/transport/routes/turnAt.js` and `densityScale.js` (written by
the local model), `src/files/rules/traffic.json` (kinds, defaults, the model's numbers, the slider, the city's),
`render/routeTraffic.js` (drawn), `public/examples/rigs/bus.rig.json`; tests `test/routeTraffic.test.js`,
`test/roadTrafficHook.test.js`, `test/cityFlow.test.js`.

## The city's police and riots

Police and crime (`src/world/life/police.js`) and riots (`src/world/life/riot.js`) run in the city's step
(`src/world/life/life.js` `advanceCity`), on its streets and in its traffic.

Their numbers are in src/files/rules/police.json (police, pursuit and speeders), riot.json and cityAlarm.json
(the alarm: reach, services, onlookers, shelter). The riot's phases, the alarm's response and calls and the police's
choices run as graphs (`driver: "graph"`; "code" runs the old state machine): the Groups editor shows them under City,
watches them and lets a group's copy drive them ([group-behaviour-graph.md](../editor/group-behaviour-graph.md)).

### People on foot

The non-residents on foot (officers out of their cars, a riot's crowd, riot police, a shopkeeper) are
agents of `src/world/life/crowd.js`, walking to their goals on street level by the city's clock.

- **Paths** (`pathFor`): straight when nothing is in the way. A building between him and the goal
  (its footprint on a 1 m grid, a little widened, checked along the line) sends him along the
  pavements from the nearest point he can walk to straight, over the crossings, to the one by the
  goal, cutting corners where the line is clear; re-planned when the goal moves 2 m
  (`test/crowdPaths.test.js`).
- **Avoidance** (`AVOID`): each agent a 0.3 m disc, each parked or stopped car a box of its length and
  width plus 0.3 m. A car box across his way within 3.2 m sends him to its nearer corner (the shorter
  way round). Others within 2.2 m are velocity obstacles (time to closest approach from both
  velocities: the sooner and closer, the harder he steers off; head-on, both to the same side); he
  slows when one stands close in his way. A car whose box holds his goal (his patrol car's door, the
  van) is not in his way.
- **Overlap clean-up** (`avoidCrowd`, after everyone has moved): two closer than 0.6 m are pushed apart
  half each (one down, held, dead or in the shield line is pushed by nobody); a man inside a car is
  put out by its nearest side; never into a building.
- Near a shared goal and no nearer for 1.6 s with someone at it: arrived. No nearer his goal for 4 s
  (e.g. a patrol car at a narrow pavement's kerb): he goes through others and cars for 4 s.
- Avoidance runs only at walking clock steps (at most 1.6 m a step); with a fast clock they move
  without it. A step of 20 agents ~0.05 ms (`test/crowdAvoid.test.js`).
- The nearest to the player (within 70 m, at most 24) are people of the world (`world.enemies` records
  in their outfits: `operator/rig.js` `police`, `riotPolice` with helmet, visor and shield, `rioter`
  with hood and scarf); the rest are drawn as instances.

### Police and crime

- **Patrols**: police cars (white, a blue band along each side, a light bar: dark on patrol, flashing
  blue on a call, red and blue with the siren) leave the police station with two officers each and
  drive a loop of their beat (six sectors round the city's middle, three junctions each:
  `traffic.js` `patrolLoop`; bus loops are made the same way). They are part of the traffic (lanes far
  off, world car dynamics near the player). Two by day, four from 20:00 to 06:00 (`POLICE.patrols`);
  at 06:00, 14:00 and 22:00 each returns to the station and leaves with a new crew (`shiftChange`).
- **Crime**: 3% of adults are felons, each with a 2% chance an hour of a felony suited to the hour
  (`commitCrime(city, r, kind)` forces one):
  - **burglary**: a flat within 400 m whose people are all out (day) or asleep (night); he walks there
    and forces the door (the world's door opened and `forced` when present), takes a few things, the
    unit is marked `burgled` (event `burglary`);
  - **car theft** (at night): a parked car driven to a bay across the city with him at the wheel. Near
    you the car is under world dynamics with him seated as its driver (`traffic.js` `setDriver`; a
    stolen car comes first among those the dynamics take); further off he is in its instanced box. At
    the bay he gets out and resumes his day from there;
  - **robbery** or **assault**: on a busy pavement by a shop, someone passing within 6 m; the victim
    stands shaken, the robber runs off along the pavements.
- **Calls** (`policeCall`): a witness outdoors nearby (at once), the victim (a minute on), the
  household coming home to a burgled flat, the owner finding the bay empty. In `world.events`:
  `{ type: 'call', service: 'police', crime, at, suspect }` and `callPolice`. Residents' own calls
  (gunfire, an explosion: `life.js` `alarm`) go the same way.
- **Dispatch**: the nearest free patrol car (none out: one from the station) drives there with lights
  and siren at 1.25× road speed, through red lights; cars ahead on its road slow, pull over and wait
  (`traffic.js` `yieldTo`, `aside`); at the scene it stops at the kerb and traffic passes it. The siren
  is heard (`audio/sound.js`; `player/walk.js` feeds it the city's cars on a call).
- **Car chase** (`src/ai/commanders/pursuit.js`): a car theft called in while the thief still drives sends the
  patrol car after the car itself (`startPursuit`), re-planned to the stolen car's lane every 1.5 s.
  - The thief flees (`flee`: through red lights at 1.15× road speed, pulling over for nobody); the
    patrol car is quicker (1.25×) and keeps close (`traffic.js` `pursuing`: gap 1 m + 0.35 s).
  - A second free patrol car goes to a point on his way it can reach 4 s first and blocks the road
    (`city.blocks`: every lane of that side; re-planned further on if he passes first).
  - Ends **boxed in** (stopped, the patrol car within 12 m behind or the roadblock within 16 m ahead),
    by the **PIT** (close behind on a straight, both at 4–24 m/s, for 2 s, after 12 s of chase: he
    spins half round to a stop; under world dynamics a yaw kick and a slide), or **parked** at his
    destination. Then the foot chase and arrest go as for any suspect; the car is left and towed after
    a quarter of an hour. Lost: over 350 m off for 90 s, or 15 minutes.
  - Events `pursuit`, `roadblock`, `boxedIn`, `pit`, `pursuitEnd`, `pursuitLost`
    (`test/cityPursuit.test.js`).
- **Speeders** (WP-GROUPFLOW3; police.json `speeder`): now and then (every ~15 minutes of the clock, its own random
  numbers) a resident's car on the road drives too fast (1.4× its road's limit, 4 minutes). A patrol car on its beat
  that sees one within 70 m over 1.2× the limit goes after it (`speederSeen`: a crime `speeding`, event `speeder`):
  the car chase above; one in three flees, the others pull over 30 m on (`pulledOver`). Stopped, both officers write
  the ticket at their car (the `report`), the car is not towed, and he drives on to where he was going at his own
  pace (`test/groupFlow3.test.js`). `opts.speeders: false` turns them off.
- **You speeding** (FEAT-471, WP-CITYRESCUE, the user's answer 845: the city treats you as anyone; police.json
  `speeder.player`; `police.js` `stepPlayerSpeeding`, `playerSpeederSeen`; `ai/commanders/pursuit.js`
  `startPlayerPursuit`): a patrol on its beat with its crew aboard, within 70 m of your car going over 1.2× the limit
  of the road you are on (within `offRoad` 12 m of it), lights you up: a crime `speeding` with you its suspect, the
  police graph's same `speeder` link (a copy without it lets you go). You **pull over** (under `stopV` 1 m/s for
  `stopHold` 3 s, the patrol within `stopNear` 45 m, inside `pullOverIn` 25 s): it stops behind you, an officer walks
  to your window (the driver's, the left) and writes the ticket (the task `ticket`, police.report 60 s), the other by
  their car: the **fine** (`fine` €120; the event `fine`, `world.playerFines`). Not stopped in time you **flee**
  (`playerFlees`): the chase as for any fleeing car, the patrol aiming ahead of you; the **roadblock** (a second free
  car to a lane point `blockLead` 10 s ahead of you at your speed, if it can be there first; near you it is the
  world's car, `traffic.js` `handOver`, so you hit it), the **PIT** (close behind you at speed: your car's rear
  quarter pushed under the world's dynamics, `pursuit.pitKick`), **boxed in** (stopped with it close behind, or at the
  roadblock); then the ticket and `fineFled` €450. Driving off while they write it (over `driveOff` 4 m/s): after you
  again once they are back in (the graph's link *drivesOff* from the scene to the chase). On foot more than `walkOff`
  15 m from where you stopped: the chase on foot and the arrest as for any suspect. Lost as any (350 m for 90 s). Not
  stopped again within `again` 300 s of a ticket. `opts.playerSpeeding: false` turns it off
  (`test/speedingPlayer.test.js`).
- **Onlookers and the ambulance** (WP-GROUPFLOW3; `life.js` `alarm`, cityAlarm.json `onlookers`): at a fire, a
  blast or someone hurt, half of those out of doors up to 60 m past its reach **gather round it** (FEAT-471,
  WP-CITYRESCUE, the user's answer 845; `onlooker`, `ringSpot`, `onlookers.ring`): each walks to a spot of a loose
  ring round it, on his own side of it (turned up to `jitter` 0.35 rad), `gap` 1.4 m from the others' (turned along
  the ring if taken) — 6–10 m round someone hurt, a crash or a fall (`ring.near`), `pad` 8 m past its reach round a
  fire or a blast — stands there facing it and watches for one to three minutes (an activity `watching`, each his
  own time), so they drift off one by one (`test/onlookersGather.test.js`). Someone hurt (an assault's victim, `alarm(city, 'hurt',
  p)`): nobody runs, the first near calls an **ambulance**: a van (`traffic.js` `dispatch(city, 'ambulance', p)`,
  kind `ambulance`) out of the hospital with its lights and siren. A blast calls one too.
- **The ambulance takes the hurt away** (WP-GROUPFLOW6; `src/world/life/ambulance.js`, cityAlarm.json `ambulance`):
  there, its two paramedics (green, `role: 'paramedic'`) get out, draw the stretcher out of its back and carry it
  to the hurt, put it down beside him, kneel and give first aid (45–90 s), lift him across onto it, lift it and carry
  it to its back between them, the load shared, and slide it in onto the van's floor, where he lies on it
  (`ambulanceThere`, `ambulanceLoaded`; [the stretcher](#rescue-gear-the-stretcher-and-the-hose-feat-467)); it drives to the hospital with its siren on, where he stays four hours
  (`hospital`) before going home. Nobody named hurt at the danger (a blast, a crash whose driver was not hurt): they
  take the one down nearest it within `findR` 25 m (a resident hurt, an assault's victim; FEAT-471). Nobody to carry (a
  soldier, the hurt already up, you not badly hurt): they treat at the spot and drive back.
- **You badly hurt** (FEAT-471, WP-CITYRESCUE, the user's answer 862; cityAlarm.json `ambulance.player`,
  `ambulance.js` `hurtPlayer`): your own fall with your health at most `badly` 60 (or not known) holds you where you
  fell (`city.playerHurt`; `world.playerRescue` for `player/walk.js`: lying, the view from where you lie, your
  controls off; `playerHurt`). The crew come as for anyone, give first aid, lift you onto the stretcher and carry you
  to the van's back, put you down there (`setDown`) and treat you on it (`treatAt`, 60–90 s); then you get up
  (`playerTreated`; `world.playerHealed`: your health at least `heal` 80) and they slide the empty stretcher in and
  drive back: no hospital. No ambulance within `wait` 600 s: you get up untreated (`test/rescuePlayer.test.js`). The danger's graph is told (`loaded`: its stage *the hurt taken away*). Near the focus they walk
  and run with the clips; far off they are where they are going at once (the same times).
- **A car crash and a fall** (WP-GROUPFLOW6; `life.js` `crashDanger`, `fallDanger`; cityAlarm.json `crash`, `fall`):
  a world car's crash of 6 m/s or more (sim/occupants.js `crash`) is a danger `crash`: nobody runs, onlookers stop and
  watch, the police and an ambulance are called; hit hard (9 m/s) the city's car there stops for good (towed a quarter of
  an hour on) and its driver, a resident, lies hurt beside his door. A landing at 7 m/s or more (about a 2.5 m drop,
  sim/impact.js `bodyLanding`), a fall from a rope, a rider thrown, is a danger `fall`: a resident who fell lies hurt,
  an ambulance comes.
- **On the scene**: the officers get out; one questions the caller (who waits outdoors, or at his
  building's door) for 40 s; the other searches the pavements within 30 m (after a robbery or assault,
  once the victim says which way he ran: round there). An officer who sees the suspect outdoors within
  28 m starts a **foot chase** (officers 4.4 m/s, suspect 3.3 m/s along pavements). Caught, he gives up
  (65%) or **resists** (near the player a hip throw, `ai/melee.js`; far a struggle of a few seconds,
  one in ten breaking free), and is **arrested** (`arrest`): hands bound, walked to the car, driven to
  the station's **cells** for 12 hours, then released. Lost (out of sight, 60 m off, 25 s) or nobody
  seen in 2.5 minutes: a radio **report** (`report`), then back on patrol.
- **The player's crimes**: a shot fired (residents hear it: suspect `player`), a car taken that is not
  his, a door blown or forced (`breach`, `doorBroken`), a blow at a resident or officer. Officers chase
  him while they see him; caught: `{ type: 'arrest', suspect: 'player' }`.
- **Residents held by police** (`r.ctl`: questioned, victim, arrested, in the cells) are off their plan
  (`life.js` `holdResident` / `releaseResident`).

### Riots

**Use:** `startRiot(sim, { at, size })`; a story's action `{ riot: { size } }`; the URL `?riot=60`
(it breaks out once the city is loaded, near you or the camera).

- **The crowd as a group**: its centre on the nearest avenue's axis (its straight run through the
  junctions), each rioter a slot round it (along and across, on road and pavements) that he walks to;
  the crowd's will (`morale`) against each one's boldness. Cheap at any size.
- **Gathering** (a minute): they come in along the avenue from both ends (`riotStarted` at once).
  - Residents outdoors within 70 m go in (home if within 150 m, else the nearest shop; within 25 m
    they run).
  - Shops within 50 m close (`unit.shut`; `riot.js` `shutShop`, `city.shutters`): a roller shutter
    7 m wide, 3.2 m high, comes down in 8 s of the clock, its slats and box drawn by
    `render/cityLife.js`. A smashed shop's shutter is forced (half up, bent out at the foot); shutters
    go up again half an hour after the riot. A shopkeeper stands at the nearest shop's door.
  - After 45 s someone at a window calls it in (`callPolice`, crime `riot`): two to four vans of four
    riot police are sent, by its size.
- **Marching**: along the avenue at 0.7 m/s, chanting (a noise every 4 s), turning back at the end of
  its run, stopping short of the police.
- **The rampage** (WP-GROUPFLOW6: a stage of its own, 20 s into the march; riot.json `rampageAfter`): on along the
  avenue, every ~15 s a shop window smashed (the shop's glass voxels by its door knocked out where the world has
  them, with their sound, `sim/impact.js`; `shopSmashed`) or a smashed shop looted (three go in: `shopLooted`,
  `unit.looted`).
- **The fire-setting** (45 s into the rampage; `firesAfter`): among the smashing and looting a parked car set on
  fire (burnt black; a 1.2 MW world fire for a quarter of an hour via `sim.addTorch`; `carBurning`; the `fire` event
  calls the fire brigade), a bin set on fire. The police line, when it forms, ends either; the crowd at the line
  smashes and burns as before.
- **The police line**: the vans stop ~50 m ahead of the crowd; riot police form a shield line across
  the avenue and pavements (`policeLine`), advance at 0.45 m/s to 9 m from the crowd's front and hold.
  Bold rioters come forward and throw stones and bottles (near the player a world stone,
  `sim.throwStone`, mostly hitting shields; a hurt officer returns to his van; now and then a petrol
  bomb's fire). Tear gas every 25 s (a `sim/gas.js` canister where the world has air; the crowd feels
  it either way: `tearGas`); every 15 s a snatch of one who came too close (`arrest`, `rioter`).
- **Dispersal**: gas, the line's closeness, each arrest and time wear the crowd's will down; one by
  one they run off along the avenue. At a fifth left it is over (`riotDispersed`); the police return
  to their vans and the station.
- **The player in it** (flags a story's replies set): `joinedRiot` (close to the line, he is snatched
  too: `arrest`, suspect `player`), `helpedPolice` (a rioter he knocks down is arrested), `guardShop`
  (the shopkeeper's shop is not smashed or looted while he is by its door).
- **Riot gear for you** (`riot.js` `riotKitNear`, `riotGearHit`; `player/walk.js`): <kbd>E</kbd> within
  5 m of a stopped riot police van (or at the police station's door) takes a shield and helmet (E
  again: back).
  - In view: the shield's clear polycarbonate low on your left with its POLICE band (knocked back when
    hit), the helmet rim over your brow and the visor's faint tint; from behind your shoulder (H) you
    wear the riot police outfit.
  - With the police (`helpedPolice`, or in their gear) and within 28 m of a bold rioter at the line, a
    stone or bottle comes at you now and then (a world stone; half land on you: `world.playerHits`,
    weapon `stone` or `bottle`, a bruise or cut: 0.3 and 0.4 of a round's harm).
  - The shield stops what comes from within 60° of where you face (stones, bottles, a fist, a knife:
    no harm, its knock heard); the helmet takes a quarter of a blunt blow to the head.

**The story** "Riots in the streets" (`src/story/examples.js` `riotStory`, in the Story mode's default
library beside "The castle gate" and "Castaway on Wreck Point"): its first choice loads the city
(`portCity`, place `city`) and starts a riot of 60 near you (the runner's `riot` hook; `main.js` starts
it once the city is there). Three conversations open anytime: a rioter (join them), a riot officer
(help them, or leave), the shopkeeper (stand by him, or not); or slip away to the highway. Endings: a
night in the cells, got away with it, order restored, the shop still stands, looted anyway, out of it.

**Cost** (node, `test/riots.test.js`; 400 residents, 120 cars, player by the avenue; real time, 1/30 s
steps; loaded machine). The **city's own step** (`advanceCity`: residents, lane traffic, police, riot),
not the world's whole step:

| case | mean | median | p95 |
|---|---|---|---|
| life only | 0.54 ms | 0.40 ms | |
| with police | 0.52 ms | 0.44 ms | |
| riot of 80 in confrontation (police line, 16 riot police, 24 agents and 32 residents as world people) | 0.81 ms | 0.67 ms | 1.59 ms |

Police and riot are ~0.2 ms of it. The 4 cars under world dynamics near the player (`sim/cars.js`) add
~10–12 ms on that machine. The whole step of the city scene (`?scenario=city`: heat, air, world people,
cars and the city's step) is 67–78 ms in node, almost all the world's own
([Performance and rendering: known limits](../rendering/costs-and-limits.md#step-and-frame-times)).

**Files:** `src/world/life/police.js` (patrols, crime, calls, arrests), `src/ai/commanders/pursuit.js` (car chase),
`src/world/life/riot.js` (riots, shutters, riot gear), `src/world/life/crowd.js` (agents on foot: paths, avoidance),
`src/world/transport/routes/traffic.js` (patrol loops, yielding, pursuit gaps), `src/story/examples.js` (`riotStory`).

History: [PLAN3 phase AJ](../../plans/history/plan3-m-az.md#phase-aj--the-citys-police-crime-and-riots)

## Voyages: crews ashore

A voyage's crew (`src/world/transport/sea/ashore.js`; boat and route in [Vehicles](../vehicles/ship-crew-and-voyages.md#boats-on-voyages-srcworldtransportseavoyagesjs))
are people of the place they are in: `world.enemies` records, civilians (side `neutral`), each with
his own looks and clothes, drawn as full figures close up. The guard AI leaves them
(`actTask: 'voyage'`); they walk the voxels by the guards' paths (`ai/enemies.js` `path`, `move`:
floors, steps, round what is hot; a search limited to what the walk needs, straight on for a step
where the grid shows no way), sit on the world's chairs (`sim/acts.js` `sit`, `stand`) and walk round
furniture rather than shoving it (`careful`: `sim/furniture.js`).

At each stop (`ashore`: `camp`, `tavern` or `auto`, which picks by what is there and the time of day;
a soldiers' crew camps; on each second visit the other):

- **Landing**: one by one out of the boat (0.6 s apart) with a parkour clip from `operator/rig.js` at
  the move's pace (`climbClip`): onto a stage or pier over 0.6 m a `mantle` (pulled up on his hands,
  most of the height first, then over the edge), onto a beach a step over the gunwale (`vaultStep`);
  then up to where they gather.
- **Camp** (a `campSite`: a pit of logs on kindling in a ring of stones, the tent's place, bedrolls,
  wood lying about): one pitches the tent; one gathers wood (two armfuls carried to the pit) and
  lights the fire (`sim.ignite` in the kindling: real fire, burning as the logs do); one lays the
  bedrolls and, once it burns, cooks (crouched, the pot on its tripod). They sit on the fire's
  windward side (a man in its smoke moves round), eat, talk, and at night (21:00–06:00 by the sky's
  clock) sleep in their bedrolls. Leaving, one douses it (a bucket every couple of seconds on what
  burns, smoulders or is hot in the pit: `pour`, `sim.douse`, until nothing does), another strikes the
  tent and rolls the bedrolls; then to the boat.
- **Tavern** (a `tavern`: The Anchor in the Fantasy world's village): the skipper stands at the bar
  with a mug (`drinkBar`) and talks with the keeper, who answers (`talk`; between times he wipes the
  counter, `wipeBar`); the others take free chairs (`eatSit`, `drinkSit`, `talkSit`); two locals sit at
  the tables.
  - **In their hands** (`handPropOf`, drawn by `render/enemies.js` `drawHandProps` at the figure's hand
    bones, or where the stand-in's hands are for the clip): a pewter mug drinking and at the bar, a
    wooden plate (and mug) eating; at the fire a plate.
  - What is said goes to the event log (`say`: who, the line) and into **a story dialogue
    conversation** (`openChat`: `story/dialogue.js` `newConversation`/`addLine`, a chain of lines with
    their speakers; one per bar, table or fire; the last few on `world.voyageChats`). Standing within
    6 m for 1.2 s you hear it line by line in the dialogue box (`src/story/yardTalk.js` `chatNear`), and
    may walk on or **speak to them**.
- **Answering the crews** (`src/story/crewTalk.js`): <kbd>E</kbd> by a crewman (ashore, or in their
  boat at a stop from the stage or beach within 4.5 m), or *Speak to them* in the box while
  overhearing, opens a conversation built from where the voyage is (`crewConversation`, id
  `crew-<voyage id>`):
  - where they are bound, when they sail, any news (the berth taken, the alarm);
  - the **skipper's orders**: sail now (the stay cut short; they muster and go); stay a while, a round
    on you, 2 gold (a minute longer); aboard: wait for me (half a minute) or cast off now. A hand sends
    you to the skipper;
  - **provisions** (2 gold, item `provisions`, once);
  - **your passage** to the next stop (3 gold, flag `passage`): the boat waits after boarding until you
    sit in it (`player/boatRow.js`) or two minutes pass, and lands you there (`passengerLanded`).
  - A reply's order is its `crew` field (`story/dialogue.js`), carried out through the story runner's
    `crewReply` hook (`main.js` `applyCrewReply`), so a Story's own conversation with a crew (its
    `with` the voyage's name; used before this one where the story has it) can carry the same orders.
    Replies are `said` events for the story's conditions (`test/voyageTalk.test.js`).
- **A second house**: the old island has a restaurant over its beach (The Gull's Rest: a `tavern` with
  three tables and two locals); a crew stopping there on `auto` eats there by day and camps at night.
- **Back**: they gather side by side at the landing (within reach of their spot: a boat run up on a
  beach has voxels and may be in the way), climb into the boat one by one (a `dropDown` off a stage, a
  `vaultStep` over the gunwale from a beach; seated by `sim/boatCrew.js`) and the boat leaves.

**Threats**: heat and flames hurt a man and can set him alight. The hazard the guards' paths avoid
(heat, smoke, flames, gas) over his threshold sends him to a cooler spot and the crew back to the boat
(`V.alarm`); so do a blast, a shot or a fight within earshot, and the dragon awake within 22 m (or
hunting within 45 m). They leave at once (the fire left as it is). Dragons hunt them as they hunt
guards.

**Clips** (`operator/rig.js`, unarmed): `eatSit`, `drinkSit`, `talkSit` (at a table), `drinkBar`,
`talk`, `wipeBar` (standing), `sitGround`, `eatGround` (on the ground at the fire), `warmHands`
(crouched at it, stirring the pot), `kneelWork` (pegging the tent, laying a bedroll, lighting or dousing
the fire).

**Off stage** (the stop's place not the one running) the stay is a clock (`abstractAshore`): tent up
and fire lit a minute in, the meal, out when they muster. When the place becomes the running one
mid-stay, each man is put where his task has him (round the fire, in his bedroll, at the bar, at a
table) and the pit's fire set burning or out as the camp has it (`placeAshore`).

**Files:** `src/world/transport/sea/ashore.js` (stops, tasks, props, off-stage clock), `src/story/crewTalk.js`
(conversations with crews), `src/story/yardTalk.js` (`chatNear`), `story/dialogue.js`,
`sim/boatCrew.js`, `operator/rig.js` (clips).

History: [PLAN3 phase BK](../../plans/history/plan3-ba-bz.md#phase-bk--voyages-boats-from-harbour-to-harbour-their-crews-ashore)

## Seamen's and villagers' clothes

People who are not soldiers are drawn on **the bare body** (`render/bareFigure.js`; `operator/rig.js`
`loadSailorAssets`: the sculpt without the soldier's ear defenders, glasses and neck scarf, with his
own ears and eyes; the frigate crew's body, see
[Vehicles: the frigate's crew](../vehicles/ship-crew-and-voyages.md#the-frigates-crew)).
`stripKit` hides the rest of the soldier's kit (armour, the knife sheath on the thigh, the flash-bang
on the belt, the headset microphone). A voyage's people are `world.enemies` records with
`body: 'bare'` (drawn by `render/enemies.js`; until its assets load they are the far crowd's low-poly
figure) and carry no kit (`src/world/transport/sea/ashore.js` `CREW_KIT`: no weapon, armour, helmet, pack, radio or
knife). The garments are drawn on the skinned body (`operator/garment.js`, outfits set by
`operator/rig.js` `setOutfit`):

| who | outfit | what he wears |
|---|---|---|
| voyages' crews (`src/world/transport/sea/voyages.js`), boats' boatmen (`render/boatCrew.js`) | `sailor` (the library object `kit/outfits/seaman` read by `src/people/kit/outfits.js` `seamanOutfit(seed)`: the seed picks among the usual ones) | a shirt plain or striped, knee breeches, a kerchief, a knitted cap, a tarred hat or nothing |
| a tavern's keeper and locals (`src/world/transport/sea/ashore.js` `PERIOD`) | `period` | the keeper a shirt, waistcoat and long apron over breeches; the men a waistcoat and breeches, stockings and buckled shoes, a felt hat; the women a long skirt and a shawl, a linen cap |
| shipwrights (`src/world/transport/sea/shipyard.js`) | `sailor` with an `apron` or a `coat` | the seaman's shirt and breeches under a leather apron, a knitted cap or tarred hat; the master a plain coat; the ship's captain a blue coat with gold facings and a cocked hat |
| a pirate crew (`src/ai/crews/crew.js` `pirateLook`, drawn by `render/frigateCrew.js`) | `pirate` | rough mixed clothes: shirts gone grey and yellow, breeches, a hat, bandana or cap, a sash, a waistcoat, a baldric, an earring, boots |
| a film's own people (`src/cinema/filmDirector.js`: the film's `cast`, e.g. the intro's passengers) | `gentleman` (by default) | a coat with skirts to the knee and turned-back cuffs, a waistcoat, a white stock, knee breeches, white stockings, buckled shoes; a tricorne, a round hat or none |

A seaman's or villager's clothes are his own (a pooled figure handed to the next person is rebuilt for
him: `setOutfit` keys them by what they are). Soldiers of a squad in a boat keep the soldier's figure,
and you the firefighter's (after the intro movie's hand-over too: the townsman is the film's figure,
not the walk-through's). Any agent can be given a period garment (`ai/agents.js` `garment`: `sailor`,
`period`, `gentleman`, `pirate`).

**Limits:**

- Checked in node only (`test/voyages.test.js` *dressed for the age*: outfits right, no soldier's kit).
- Still the soldier's sculpt underneath: a seaman's or gentleman's legs keep a trace of the combat
  trousers' thigh pockets and knee pads (pulled in, not gone); his feet are the boots shrink-wrapped
  onto the bare feet (`operator/rig.js` `bareFeet`; shoes and bare feet painted on them); the shoulders
  are the soldier's (broad, padded); the hands keep the gloves' shape, drawn as skin. A bare-body sculpt
  of its own (no pockets, no boots, a civilian's neck and shoulders, a real eye opening) would fix
  these.
- The coat's skirts are one skinned shell (no cloth simulation: in a deep crouch or a stride a thigh
  can show through); folds are bump only (the silhouette is the body's). Hats, kerchiefs and a woman's
  shawl are rigid pieces on the bones; the keeper's apron and a woman's long skirt are draped patterns
  ([clothes by patterns](clothes-and-kit.md#clothes-by-patterns)).
- Eyes are real (eyeballs, lids, the mouth cut, `operator/faceRig.js`) at the full and game spacings;
  painted only on the far and low sculpts.
- The clothed figure costs ~25% more GPU time per covered pixel (figure lab, five figures filling the
  frame: ~57 → ~71 ms on the shared machine), with half the draw calls (81 against 172).

History: [PLAN3 phase BV](../../plans/history/plan3-ba-bz.md#phase-bv--faces-that-move) (faces)

## Stand-ins while the figures load

The full figures are sculpted in workers when the first people come near (`render/enemies.js`
`useOperator`: `opLoading`, then `loadOperatorAssets`, the figures' shaders compiled ahead in `warmUp`,
then `op`; a crew's or yard's people: `render/frigateCrew.js` `CrewDrawing.assets`, `loadSailorAssets`).
A failed load is reported in the console, `opLoading` reset and tried again 5 s later.

Until they are in, and beyond their distance, people are the **instanced stand-in**
(`render/crowdFigures.js`), one draw for all (~1000 triangles each): a turned torso with rounded
shoulders, hips, a head with jaw, nose, ears and dark eyes, mitten hands with a thumb, shoes.

- **Look** (`figureLook`): the outfit's colours: coat or shirt, breeches or trousers, the calves
  (trousers, white stockings or bare), the waistcoat showing in front of an open coat (or the seaman's
  kerchief), hair or hat. A man dressed in garments by patterns (`looks.garments`) is coloured by them
  (`garmentLook`, FEAT-300): his outermost garment over the trunk (cloak, coat, smock, tabard, jacket,
  waistcoat, shirt), his legs' (trousers, cargo, breeches, a skirt); a helm only where one is worn close up.
- **Shown once dressed** (`operator/dressing.js` `dressGate`, FEAT-313): a full figure whose garments'
  drapes, kit objects (`kitLoading`), worn objects or hair are still coming stays his stand-in, so he is
  never seen dressed piece by piece; after `dress.wait` s (the human rig file) he is shown as he is.
- **Optional pieces** (`FIG_FLAG`, folded away in the vertex shader unless the look has them): a round
  hat's crown and brim (`brim`), a cocked hat or tricorne (`tri`), coat skirts to the knee (`coat`; a
  woman's long skirt too), the riot shield, the hood.
- The 1780s outfits (`gentleman`, `period`, `sailor`) map onto these: passengers in coat, waistcoat,
  breeches, stockings and tricorne or round hat; the yard's captain (`CrewDrawing.lookOf`) in his blue
  coat with skirts and cocked hat.
- **Astride** a motorcycle or bicycle (`add(..., { astride, pedal, quat, pivot })`,
  `FIG_FLAG.astride`): turned with the bike, hips on the saddle, thighs forward and shins bent back
  about the knee (`CROWD_ASTRIDE`), legs out either side by the pegs, pedalling in turn on a bicycle,
  arms forward to the bars. `footAt` / `astrideLeg` are the shader's legs in JS for the tests
  (`render/enemies.js` `bikeStandIn`; the plain soldier is posed the same way).
- A flung man's stand-in is posed from his body: the ragdoll's bones near the camera, his point body's
  tilt far off (`sim/bodyRagdoll.js` `pointBones`).

**Use:** `window.fire.figures()` says whether they are in:
`{ ready, people: { loading, ready, lo }, crews: [{ name, loading, ready, lo, ms }] }` (`ms`: how long
sculpt and compile took; a crew that has not yet started loading is not `ready`,
`render/frigateCrew.js` `crewReady`). A still or a check waits on it (the capture helper's
`FIGS=<s>`) rather than on a fixed time.

**Slow headless loads.** On a starved machine (CPU ~95%, <1 GB memory free, the GPU Chrome processes
paged down) the full figures can take minutes: the workers finish (the nine parts sculpt in ~10 s in a
bare page) but their results wait in the page's main-thread queue, which did not run them for 100+ s.
It is not tab visibility (`document.visibilityState` is 'visible' in a DevTools-protocol tab) nor a
fetch. On a free machine they are in within seconds. The figure programs compile before the first is
drawn (stand-ins meanwhile); the dock's shaders are much smaller (point lights a loop,
`render/lightLoops.js`; sampling and noise loops bounded by uniforms) but a program still takes seconds
on D3D.

**The captain's papers** (`src/world/transport/sea/shipyard.js` `papers`, `reading`): at the brow's foot or by a
repair he holds them before his chest in both hands at their sides, tilted to his eyes, head bowed
(the pose's `pitch`: `setLook`); speaking (`m.speaking`, set by the intro's dialogue) in his left hand
by its edge, the right out; walking, in his left hand; seated in the launch, on his lap. Drawn
(`render/frigateCrew.js` Props) on his hand bones when his full figure is drawn, a few sheets with the
top one written over; otherwise at the pose's point beside the stand-in.

**Files:** `render/crowdFigures.js` (the instanced stand-in), `render/enemies.js` (loading, bike
stand-ins), `render/frigateCrew.js` (crews' loading, props), `src/main.js` (`figuresStatus`).

**Limits:**

- Stand-ins have no arms that hold anything: a captain's papers float at the pose's point beside his
  stand-in until his full figure is drawn.
- A still taken at a fixed time on the loaded workstation shows the stand-ins; wait on
  `window.fire.figures().ready`.

History: [PLAN3 phase AN](../../plans/history/plan3-m-az.md#phase-an--crowd-figures-and-shader-compiles),
[PLAN3 phase EK](../../plans/history/plan3-ea-en.md#phase-ek--one-model-for-a-body-flung)

## The park's benches and a link to a place

The city's bake puts benches in its parks (src/files/rules/cityRules.json `bake.parkBenches`) and the sitters sit on them,
near and far. A link's `&place=park` (or a zone's or a city place's name) starts the camera over that place
(world/namedPlace.js, FEAT-292).

**At real time, facing the path, all getting up (FEAT-319).** The Port city's clock had run at 60× (its file's
`timeSpeed`), and the city's life runs on the scene's clock: its cars at ~70 m/s, its people walking at 60× when they
set off. Its clock runs at real time now (the file's `timeSpeed` 1), and a scene with life (a city, its own or a
place's, or services) whose running clock names no speed opens at `clock.json` `life` (1×), not the sky's default 60×
(sim/clockControl.js `lifeClock`, main.js `load`); the time pane's speeds still run everything at what they say. A city
begun, or its clock jumped, is put where its people's plans have them `city.warm` (900) clock seconds before the clock
and run up to it far (life.js `warmCity`, ~0.1–0.4 s once): those on their way at the clock are on their way (put all at
their places, a city at real time had next to nobody out for its first minutes). The benches face the path as the bench
object says: its entry's `seat` (public/library/objects/props/city/bench: its seat faces its −x, its back at +x; read
through src/files/seats.js); they had stood with their backs to the path and their sitters faced the backs. Each sitter
gets up when his plan's hour there ends (none was found staying in node, near or far; a person of the world sits only
while his resident does). `test/portCityLife.test.js`.

## Parks in the made city (FEAT-479)

(A camera flight through the city and its parks, kept as scene data: [the fly-through of a city](../editor/films.md#the-fly-through-of-a-city-feat-478), FEAT-478.)

A small town has one park, a city several, and what each holds rises with its size (WP-PARKS1). The numbers are
src/files/rules/cityParks.json; what a park holds is its layout file's; src/world/gen/city/parks.js only places it.

**How many, and where.** A city whose area is under `count.smallTown` (12 ha) is a small town: it keeps the one park
the generator always picked (layout.js: a residential block under `blocks.parkUnder`), so a small town's blocks and
buildings are as they were (the Port city's, Eastgate's, Saltmere's). A bigger city has its area / `count.perArea`
(8 ha) parks, at most `count.most`, so long as `count.keepBlocks` of its residential blocks keep their buildings
(`moreParkBlocks`): the largest free residential block first (its central park), then each the block farthest from
the parks already there. A 400 m city has two, a 600 m one five, an 800 m one eight.

**What each holds.** A park's size is its area's (`sizes`: small under 3800 m², medium under 6500 m², large past it), and
its layout the file of that name in public/library/parks/ (read by src/files/parkLayouts.js; add a style by adding a file
and naming it in the index):

- *small* (small.park.json): two gravel walks across it from street to street, benches along both sides facing the walk,
  lamps and bins, trees on the lawn, shrubs along its edge, flower beds by the crossing;
- *medium*: a walking loop inside its edge, the two walks meeting at a paved square with the fountain
  (props/city/fountain), a pond a metre down ringed by willows, a playground of sand (swing set, slide, climbing frame,
  picnic tables by it), a small football pitch with its goals and a basketball court with its hoops;
- *large*: a red cinder running track round its edge and a gravel promenade inside it, the square with the kiosk
  (props/city/kiosk) and its café tables under parasols, a lake ringed by willows and poplars, a football pitch, a
  tennis court with its net, a playground, wide lawns kept free of trees.

A layout's walks and areas are in u, v (0 .. 1 along the park's long and short sides: a park turned either way reads the
same), an area's size in metres (at most `most` of the park) shrunk until it is clear of the walks; its items are laid
along the walks (`along`: every so many metres, each side, a bench facing the walk, a lamp or bin beside it, none
round a corner or by another walk), on an area (`on`: a goal at a pitch's end facing in), beside or near one, in a
ring round it (the willows), or scattered over the lawn or its edge (`scatter`, by the hectare, kept off the walks and
areas). `parkPlan` lays it from the park's own seed (not the city's draws) and the layout keeps it: `parks[k].plan`
(its `centre`, `paths` and `gates` where its walks meet the pavement, `areas`, `benches`, `lamps`, `bins`,
`objects`, `trees`, `loops` (the walking and running rounds), `play`, `water`): what a fly-through over the parks
reads (FEAT-478). The bake paints its ground (cityBake.js `parkGround`: lawn, the areas' surfaces by the rules'
`surfaces`, the walks, the squares over them), the city place adds its kit and trees as objects (cityPlace.js
`parkObjects`: each library object marked with its park, made again with the city), render/cityProps.js draws its
benches, lamps and bins with the street's.

**The kit.** Eight library objects made from numbers by scripts/bakeParkKit.mjs (src/files/rules/parkKit.json, CC0, their
front toward +x, two levels: the swings' chains, the goal's net cords and the hoop's bracket close up only, switched at
`lod.near`): props/park/swing-set, slide, climbing-frame, football-goal, basketball-hoop, tennis-net, picnic-table,
cafe-parasol. The benches, lamps and bins are the street's (props/city/bench, lamp-post, litter-bin), the shrubs and
flower beds the vegetation library's, the trees the tree kinds.

**The people in them.** The day plans send residents to the park as before (life.js `dayPlan`); in a park with a plan
what one does there is by the rules' `life` shares and the layout's own (`planPlace`): sit on one of its benches
facing the walk, stroll its walking round, jog its running round (from medium up), play (round a pitch's or a court's
middle, or about the playground: a child mostly, `childPlay`), or stand by the water; a senior mostly sits
(`seniorSit`). **Dog walkers** (FEAT-481, world/life/dogWalkers.js; src/files/rules/animalLink.json `crowd`): some
of the households' first (adults and seniors, `owners`, by their own seeds) own a dog, `leashShare` of them on a lead,
the rest free; a dog owner's time in a park is a walk with it (most along the walking round: `walkShare`), his evening
out one too (`evening`), a day off's morning one in the park; the dog is in the world while he is one of the near
people and out with it (on his way there, in the park, home again: `dogOut`), walked by the link
([an animal tied to a person](../creatures/land-animals.md#an-animal-tied-to-a-person-on-a-leash-or-running-free-feat-481)).
A round is walked or run from when one reaches it (`loopAt`: posNow puts him along it, an open walk
there and back), its people of the world walking or running (their `moving` and speed). After dinner `evening` of the
adults go out again for `eveningLength` h, a jog (`eveningJog`) or a walk: few at night. Who is drawn how is the
crowd's (the nearest the world's people, the rest the crowd's rungs): no Graphics switch.

**OpenStreetMap's parks.** scripts/islandsFromPlace.mjs reads leisure=park (geoOsm.js `parks`) and lays out those in a
focus tile, the largest first (geoBuilt.js `makeParks`, `osm` rules): the layout on the largest rectangle about the
park's middle inside its outline (`parkInPolygon`), its planting over the whole outline, its water left to the map's
lakes; its walks and areas painted into the place's layer, its benches, lamps, bins, kit and trees placed on the ground.

**Links.** `&place=park-large` (or `park-medium`, `park-small`) starts over the first park of that size
(world/namedPlace.js). The Port city was baked again (tools/authoring/makeCity.mjs scene): its two small parks laid out;
the region's three cities keep their old parks until tools/authoring/makeRegion.mjs is run again. test/cityParks.test.js.

**The parks' library objects draw as themselves (WP-PARKS2).** A park's shrubs, flower beds and kit are library objects
placed by id (`imported`, models/importedObject.js); one whose entry the world does not know is built as the
missing-model sign, a magenta and black checkered cube. The page reads the whole library's entries in the background as
it starts (objects/projectLibrary.js loadProjectLibrary: some 1 100 entry files, half a minute and more in a browser
that has not kept them) and builds a scene that waited for them again once they are in, so a fresh browser (the
bench's) showed the Port city's park shrubs and flower beds as checkered cubes all that while. Now main.js reads the
entries a scene names first, as it reads its city buildings' and lands' files (objects/sceneEntries.js
`loadSceneEntries`: their entry.json only, a few dozen; one the browser's library has, maybe as edited there, kept;
`objects` one of the scene's file terms the bench waits on), and a place built ahead in the worker (sim/prebuild.js) is
sent the entries it names (a worker has no library: every library object of a place built ahead was the missing sign).
test/parkObjects.test.js checks every object a park file names: in the library, its files there, a material on every
part of its mesh, its parts of known materials, built as itself at the city's metre and close up; the props the
benches, lamps and bins are drawn from with their pieces. A medium or a large park's pitches and courts are given
their `rect` by `parkGround` (the bake stopped on them: no city with one had been baked).

**Their meshes, not their bare voxels (WP-PARKS3).** After WP-PARKS2 the Port city's park showed no cubes, but flat
pale blocks on the lawn where the shrubs and flower beds stood, and no plants. A placed library object is its hidden
voxels with its mesh drawn over them (render/statue.js, its mesh by render/importedModels.js `loadImportedModel`); when
its mesh cannot be read its voxels are shown instead, at the city's metre a block or two of leaves. Its mesh's files
are listed by the store's kept entry (objects/modelStore.js `files`), and in a browser that has not kept the library
the entries read ahead for the scene were known to the world but not kept (and the project's source not yet set, or
set before the entries were kept): no files, the mesh rejected, the voxels shown for good. Now `files` lists them by
the world's entry when the store keeps none, and fetches them from where it was read (objects/projectLibrary.js
`fetchedSource`, the project's folder) until the project's source has it. test/parkObjects.test.js.

**No sky through the lawn (WP-PARKS4).** After WP-PARKS3 the Port city's park still showed flat pale-blue
patches flush with the lawn where the shrubs and flower beds stood, rectangles and L shapes with dark rims. They were
holes: a placed library object is its hidden voxels with its mesh over them, and the voxel cubes (render/voxels.js)
took a hidden voxel for solid, so the turf under the plant's bottom voxels was never drawn, nor the soil under it, and
the sky showed through; the smooth surface coloured that turf by the plant's leaves (render/worldSurface.js shade). Both
now leave hidden voxels out. The same pale gaps along the top edges of a box of ground one voxel thick (the page's small
ground) were the surface rounded off at the box's sides under the land round it: now carried on level
([the world surface](../rendering/world-surface.md#the-simulation-on-it)). test/parkObjects.test.js stands every park
object on a lawn and checks the turf under it drawn, in its own colour.

**The Park city.** `public/examples/scenes/parkCity` (`?scenario=parkCity`): a city of 480 × 480 m (seed 42,
src/files/rules/parkCity.json) with a small, a large and a medium park (park0, park1, park2), made by `node
tools/authoring/makeCity.mjs parkcity` (the generator run once and baked as the Port city; its scene 2.1 MB). Its
building sets the library has not got (59) are not written: the page makes them as it opens
([known limitations](../known-limitations.md#parks-in-the-made-city-feat-479)). `&place=park-large` starts over its
central park: the city the fly-through (FEAT-478) is shot over.
Limits: [known limitations](../known-limitations.md#parks-in-the-made-city-feat-479).

## Fire hydrants and speed limit signs (FEAT-412)

The city's streets have fire hydrants along their pavements and speed limit signs at their entries (WP-STREETKIT),
laid from the streets by `src/world/gen/city/streetKit.js` (`buildStreets` calls `layStreetKit`: `S.hydrants`,
`S.signs`) by the numbers of `src/files/rules/streetKit.json`, and drawn by `src/render/streetKit.js` (from
`render/cityProps.js`).

- **One limit a road.** A road kind's limit is `src/files/rules/cityRules.json` `roads.<kind>.limit` (km/h: an
  avenue 50, a street 30), the one source of it: its layout's speed (m/s, `layout.js speedOfLimit`), its streets'
  `E.limit` and `E.speed` (that limit's), the number its signs show, the pace its drivers keep to and the limit the
  police measure a speeder against (`world/life/police.js`). A road of an older baked layout with only a speed reads
  its limit as that speed in km/h rounded to `signs.step` (`limitOf`).
- **Drivers keep to it.** A driver's own pace (0.92–1.08 of the road's speed, by its id) is at most
  1 + `drivers.over` of it (`traffic.js addCar`; 0: none over). A speeder (`police.json speeder.vf`) and the
  emergency services go over it as before.
- **Hydrants.** One at a corner of every junction (on its first road by angle with room for it past the crossing: a short stub to the city's edge passed over; on the side toward the next road),
  `hydrants.fromCorner` m past the crossing; then along each road none further apart than `hydrants.spacing`
  (90 m), the extra ones taking its sides in turn; `hydrants.kerb` m into the pavement; moved along when against a
  lamp post (`lampStations`, as cityProps stands the lamps); the kerb bays within `hydrants.noParking` m of one on
  its side kept clear. A fire engine called (`traffic.js dispatch`) drives to the hydrant nearest the fire within
  `hydrants.reach` m and stops in the lane beside it (`c.hydrant`, its hose `c.hose` m; the dispatch event says
  which); with none in reach it stops at the road nearest the fire, as before. Its crew couple a hose to it and put
  the fire out ([the hose](#rescue-gear-the-stretcher-and-the-hose-feat-467)).
- **Speed limit signs.** At the start of a road's lane on its right (traffic keeps right), `signs.from` m past its
  junction's crossing, facing the traffic coming: where the limit changes (another road at the junction has another
  limit), at the city's open ends and on roads longer than `signs.repeatOver` m (`signs.at` 'change'; 'every': at
  every junction). Its number is its road's limit, stood on its face digit by digit.
- **The library objects** (made from numbers by `scripts/bakeStreetKit.mjs`, CC0, two levels each):
  `props/city/fire-hydrant` (a pillar hydrant: flange, barrel, bonnet, pumper and hose nozzles, caps; its nut, bolts
  and chains small), `props/city/speed-limit-sign` (post, back, white face, red ring; its clamps small) and
  `props/city/sign-digits` (0–9 side by side, the strokes `bake.digits.glyphs`).
- **Detail by distance** (`lod`; no Graphics switch): within `lod.near` m the close level with every piece, within
  `lod.far` the far level without the small pieces, none beyond; a sign's digits within `lod.digits` m. The rungs
  are given out again when the eye has moved `lod.step` m.
- **The editor's road tools**: a terrain's road (the terrain tool's Routes in this terrain) has **Speed limit (km/h; 0: the road's
  own)** with its traffic: its vehicles' limit (`world/transport/routes/flow.js`).

`test/streetKit.test.js`; the limits in [known limitations](../known-limitations.md#street-kit-feat-412).

## Rescue gear: the stretcher and the hose (FEAT-467)

The ambulance's crew carry the hurt on a stretcher and the fire engine's crew lay a hose to the fire (WP-RESCUEGEAR),
by the numbers of `src/files/rules/rescueGear.json` (read by `src/sim/rescueGear.js`, which also holds the carry's
geometry), with clips of their own (`operator/rig.js` `RESCUE_CLIPS`) and drawn by `src/render/rescueGear.js`.

- **The stretcher** (`src/world/life/ambulance.js`, `carry`): a pole stretcher, `props/rescue/stretcher` in the
  library (made from numbers by `scripts/bakeRescueGear.mjs`, CC0, two levels: its straps and legs small). Out of the
  van's back (`slideOut` s), carried empty to the hurt and put down beside him, along him (`lower` s); first aid;
  the two kneel on his other side and lift him across onto it (`transfer` s: `stretcherTransfer`, the hurt
  `liftedOnto`); they step to its ends and lift it together (`lift` s: `stretcherLiftHead`, `stretcherLiftFoot`; he
  `stretcherRaised`); the head man leads to the van's back with his hands at his sides (`stretcherHead`), the foot
  man follows with his hands before him (`stretcherFoot`), each half the load, the stretcher between their grips at
  `handY` m; at the back the head man steps aside and the foot man slides it in onto the floor (`load` s). The hurt
  lies on it (`onStretcherLow`, `onStretcher`: on his back, raised to its canvas) and rides on it to the hospital.
  The states: `drive`, `fetch`, `toPatient`, `lower`, `toTreat`, `treat`, `transfer`, `lift`, `carry`, `load`,
  `toHospital` (`back`: nobody to carry, the empty stretcher back in; `setDown`, `treatAt`: you, treated on it at the
  van, FEAT-471). The van's frame (FEAT-471): a car of the traffic heads (cos yaw, −sin yaw), a figure and the
  stretcher (sin yaw, cos yaw); `sim/rescueGear.js` `carFace(car)` is the van's way as a figure's yaw, and `vanSpot`,
  `vanBack` lie on its axis behind its middle, so the stretcher goes in and out by the back doors, along the van (it
  had gone in by its side before).
- **The hose** (`src/world/life/fireCrew.js`, `hose`, `water`, `fireCrew`): at the fire the engine's four get
  out (`fireCrewThere`) and take the gear off it (`out` s); the hoseman couples the hose to the side outlet of the
  hydrant the engine stopped by (or, with none in reach, to the engine's pump: its tank) crouching (`coupleHose`,
  `couple` s; `hoseCoupled`), the next opens the hydrant; the hoseman walks it to `standOff` m short of the fire
  (`hoseAdvance`), laid on the ground behind him, his backup behind him; it fills (`charge` s) and the water plays
  (`waterOn`; `hoseNozzle`, `hoseBackup`): `sim.douse` at the fire every `water.every` s (`water.flow` l/s), its
  torches out after `water.knockDown` s and the danger over (`fireOut`). From a hydrant it plays `water.hydrant` s,
  from the tank `water.tank` / `water.flow` s, a shorter time (too short: `tankEmpty`, the fire burns on). They
  roll it up (`makeUp` s) and drive back. The states: `drive`, `out`, `couple`, `lay`, `charge`, `spray`,
  `makeUp`, `back`, `home`.
  The engine's frame (FEAT-471, WP-FIRECREW): as the van's, `carFace(car)` turns a figure's frame to the engine's real
  heading (+x its left, +z ahead; its yaw is not a figure's): `sim/rescueGear.js` `engineSpot(car, v)`, `crewSpot(car, k)`.
  The crew get out and back in at `fireCrew.getOut` (two at its sides by the cab doors, two behind its back), the
  pump outlet the hose starts from with no hydrant is at its back (`hose.engine`), the hoseman and the pump man stand
  behind it (`hose.places.pump`, `pumpMan`), the rest on its kerb side (`standBy`). The places are worked out from
  its pose at the kerb (`traffic.js` `carPose` on arrival: it pulls over after its last pose). Before, its yaw was
  read as a figure's and the crew stepped out ahead of and behind it, the outlet on its side.
- **Detail by distance** (the user's rule; `lod`, no Graphics switch): near the focus (`crowd.js` `CROWD.nearR`)
  the crews walk with their clips and the charged hose is a line of the line simulation (`sim/lines.js` `makeLine`,
  pinned at the outlet and in the hoseman's hands; drawn by `render/ropes.js`); further they are where they are going
  at once (the same stages and times) and the hose is its plain path on the ground. By the eye: the stretcher's close
  level within `lod.near` m, its far level within `lod.far`; a plain hose within `lod.hoseFar`; the water's drops
  (`render/spray.js`) within `lod.water`. The fire is put out the same at any distance.
- **The Rig**: the clips under *Rescue* in the animations, and *Stretcher carry (head end + foot end)* among the
  casualty acts (the two men walking, `rig/objects.js` `CASUALTY_ACTS.stretcherHead`).

`test/rescueGear.test.js`; the limits in [known limitations](../known-limitations.md#people) (the ambulance's
stretcher) and [street kit](../known-limitations.md#street-kit-feat-412) (the hose).
