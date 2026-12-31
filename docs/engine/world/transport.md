# Routes, stations and services: one model for trains, buses, trams, metros, ships and flights

Every transport system of the engine runs on one model ([FEAT-236](../../plans/PLAN.md#feat-236) SR2 and
[FEAT-238](../../plans/PLAN.md#feat-238) RT1–RT2): a **route** (a polyline drawn in the Terrain editor) with **stops**
on it (its stations), **lines** (an ordered list of stations) with **schedules** (departures by the clock), and one
**service** that runs vehicles between the stations at those times, keeps them to time and boards and lands the
passengers. The railway ([rail.md](../vehicles/rail.md)) and the boats' voyages
([ship-crew-and-voyages.md](../vehicles/ship-crew-and-voyages.md)) are two users of the same schedule and keep-to-time
code; a bus, a tram or a metro on a drawn route runs on the service itself.

Code (no three.js, no DOM): `src/world/transport/routes/routes.js` (the route record, its stops, geometry along it, snapping),
`src/world/transport/routes/schedule.js` (lines and schedules), `src/world/transport/routes/service.js` (the runtime),
`src/world/transport/routes/routing.js` (what the routing pane and the assistant read: the network, timetables, the
time–distance graph, the preview of a time of day, departure boards, live counts; RT4),
`src/world/transport/routes/network.js` (the way over the route network between two routes), `ferryVoyages.js` (a boat
line sailed by the voyages' boats) and `boards.js` (departure boards as signs) (WP-TR2), `ferryAfloat.js` (the 40 m
ferry afloat on a ferry line, FEAT-250 WP-FERRY; its decks as drawn and its deck nav `ferryPlan.js`, its people
`ferryPeople.js`, its voxels `ferryVoxels.js`, its look-out `ferryAvoid.js`: WP-FERRY2), `voyageLine.js` (a line the voyages' boats sail, seen from the
service: its passengers aboard them, a late boat's expected time on the boards; WP-SEASTOP) and
`src/world/transport/sea/seaStops.js` (a stop's moor point and heading on a drawn sea route, WP-SEASTOP).

## The route record

One record for every kind, kept in its terrain's brush layer (`world/gen/terrain/terrainLayer.js` `D.routes`, in the terrain's
frame; saved with the scene, undone and redone with it). `normalizeRoute` gives the terrain's fields, then
`world/transport/routes/routes.js` `normalizeTransport` the transport ones:

```js
{ id, name, kind,            // kind: road | path | railway | river (a canal) | sea | air
  points: [[x, z], …],       // its line (m, the terrain's frame)
  width, shoulder, surface, depth, lanes, height, station, roundabout, crossing, trafficLights, streetlight,
  waypoints, showcase,       // the terrain's (a sea or an air route changes no ground)
  mode,                      // rail | road | sea | air: MODE_OF_KIND[kind] (railway → rail; road, path → road;
                             // river, sea → sea; air → air)
  vehicles: ['bus', …],      // the vehicle kinds it takes (VEHICLE_KINDS of its mode; default: the mode's own)
  stops: [stop, …],          // its stations, in order along it
  loop,                      // its last point joins its first (a circle line, a round voyage)
  altitude }                 // an air route's cruising height (m; 0 for the others)
```

A **stop** (a station on its route):

```js
{ id,          // unique in the scene: lines name it ('stop-market-square')
  name,        // shown in the editor, on the boards, to the assistant
  kind,        // railStation | metroStation | tramStop | busStop | port | pier | landingStage | beach | anchorage | airport
  s, lat,      // its place: s m along the route from its first point, lat m to its left (+) or right (−)
  platforms,   // platforms (a station), berths (a port, a pier), gates (an airport)
  dwell }      // the least time a vehicle stands there (s)
```

Its place follows its route: `stopPlace(route, stop)` → `{ x, z, heading }`; a route drawn again keeps its stations,
clamped onto its new line (as a water structure follows its water path, [FEAT-235](../../plans/PLAN.md#feat-235) W2:
`world/gen/terrain/pathStructures.js`). `snapToRoute(routes, x, z, reach, mode)` finds the route nearest a click within reach of
its edge (of a mode if given) and the stop's `s` and `lat` there (its lat kept within the platform's edge).

The vehicle kinds (`VEHICLE_KINDS`: cruise speed m/s, capacity, length m): bus (10, 70), coach (20, 50), tram (9, 160;
on a road or a rail route), train (22.2, 300), metro (16, 600), ferry (5, 200), boat (2, 10), ship (6, 400),
plane (70, 180), helicopter (50, 12).

**Old saves.** A route saved before these fields reads as one with its mode from its kind, its mode's vehicles and no
stops; its old `station: 'bus' | 'train'` (a station at each end) is read by `routeStops(route)` as two stops at its
ends (derived, not written into it; the route network still draws them as before). The route network
(`world/transport/routes/routeNet.js`) draws a road or rail route's stops as bus stops and train stations; a sea or an air route is
no way for the cars (no edges in the network).

**Drawing them.** WP-SR1 draws ⛴ sea routes (`kind: 'sea'`) into the same list; the 🚏 Station tool places stops
(below).

## Stations in the Terrain editor

**Terrain › Polyline › 🚏 Station** (`editor/transitTools.js`): pick a kind (railway or metro station, tram or bus
stop, port, pier, landing stage, beach, anchorage, airport), type its name, its platforms (berths, gates) and its
dwell, and click beside a drawn route: the station is put on the nearest route within 8 m of its edge, snapped to its
line (its `s` along it, its `lat` beside it), one undo step. A kind the route's mode does not take becomes the
mode's own (a bus stop asked for on a railway: a railway station). The panel lists a route's stations: rename one,
change its platforms and dwell, remove it. The route's own panel (⛙ Route, 🛤 Railway) names its stations. A road or
rail route's stations are drawn by `render/routeProps.js` (a bus shelter, a station platform with its named sign).

**On a sea route** (WP-SEASTOP, `world/transport/sea/seaStops.js`; its numbers `src/files/rules/seaStops.json`): a
click up to `reach` (40) m beyond the route's half width is a stop on it (a quay is often well off the line the
boats sail). Its **moor point** is the water nearest the click deep enough for the route's vessel (`snapToWater`, as
the ⛴ Sea route tool snaps its points: a click on the quay comes off it into the water alongside; a click in open
water is kept), kept as the stop's place relative to its route (`s`, `lat`: `stopPlace` gives it back, and it moves
with the route and its terrain). Its **heading** (`heading`, rad as a route's, kept on a sea route's stop only) is the
way the boat lies there: along the shore when there is one within `shore` (30) m of the moor point (square to the
land's side, the way nearer the route's), else along the route. The panel shows a sea stop's moor point and edits
its heading (°) and how far off the line it is. The service's station is its moor point (a sea line's leg runs from
it out to the route, along it and in to the next one's), the voyages' stop is there with the boat's yaw from its
heading, and the 40 m ferry's berth is looked for from it, along its heading.

## Lines and schedules

A **line** (`world/transport/routes/schedule.js`) is kept in the scene: `scene.transport = { lines, firstWeekday }`, saved
with it and undone and redone with it; an old scene has none. **The first day by the calendar** (WP-TR2): with no
`firstWeekday` of its own (null) a scene's weekdays and weekends are the calendar's for the world's year (the sky's
`year`: `calendarFirstWeekday(year)`, 1 January 2026 a Thursday; `firstWeekdayOf(T, year)`), in the service, the
routing pane's table and preview, the assistant's boards and a ferry voyage's timetable; a number 0 (Monday) … 6 is
the scene's own.

```js
{ id, name, mode,                          // rail | road | sea | air
  vehicle: { kind, capacity, speed },      // a VEHICLE_KINDS kind of its mode; capacity and speed its kind's unless given
  stops: [{ station, dwell? }],            // the stations in order (their ids); dwell: this line's least stop there
  pattern,                                 // 'there-and-back' (from both ends at the times), 'loop', 'one-way'
  schedules: [                             // its departures from its first station (and its last, there-and-back)
    { days, every, first, last },          // every `every` minutes from first to last ('hh:mm', '24:30' past midnight)
    { days, times: ['hh:mm', …] } ],       // or a list; days: daily | weekday | weekend (by the calendar, above)
  fleet,                                   // its vehicles (0: as many as the timetable needs)
  demand }                                 // passengers an hour arriving at each station (0: none)
```

In the 🚏 Station panel, **Lines and timetables** makes a line through the picked route's stations in their order: its
name, vehicle, capacity, every N minutes between a first and a last departure, the kind of day, how it runs; the
scene's lines are listed (stations, times, vehicle) and one can be removed. The [routing pane](#the-routing-pane) shows a
line's timetable as a table and its time–distance graph and reorders its stations across routes.

**Keeping to time** is one function for every user: `keepToTime(scheduled, arrived, least)` — a vehicle in early leaves
at its time; one in late leaves as soon as its least dwell is over.

## The service

`world/transport/routes/service.js` runs a scene's lines: `makeService({ routes, transport, t })` (t: the clock, seconds since
the year's first midnight), `stepService(svc, dt)`. For each day it lays out the trips of each line (a there-and-back
line: from both ends at each scheduled time); a trip is given a vehicle of its line standing at its first station, or a
new one (up to its fleet); the vehicle runs each leg along the route between the two stations' places (a loop route:
on round; stations on two routes: along the routes that join them, below), speeding up and braking at its mode's rates, stands
its dwell at each station and leaves at its time; late, it runs up to 12 % faster until it is back on time. Each
leg's scheduled run is its time at cruise with the time to speed up and slow down, plus 6 % recovery, rounded up to the
half minute. Passengers arrive at each station (the line's `demand`), each for another station of the line, board the
next vehicle going their way while it has room and leave it at theirs.

- `serviceVehicles(svc)`: what to draw (id, line, kind, x, z, heading, phase, station, load, delay);
  `boardAt(svc, stationId)`: a departure board (line, time, expected, destination); `holdVehicle(svc, id, s)`: a
  vehicle stopped where it is (a red signal, a blocked road); `svc.log`: departures and arrivals with how late;
  `svc.stats`: trips, boarded, alighted, wait, greatest load, greatest lateness.
- **The way between two routes** (WP-TR2, `network.js`): a leg between stations on two routes runs over the network of
  the line's mode (a tram also the rail routes): the routes joined where their lines cross (a junction on each, a link of
  no length) and where a route's end lies within 12 m of another's line (a road drawn up to another: linked by the
  gap); Dijkstra from the first station along its route to a junction, on through the network, along the last route to
  the station (`routeNetwork(routes, { mode })`, `networkWay(net, a, b)`). Routes that never meet: straight across, as
  before. The leg's length (and so its scheduled run) is the way's.
- **A sea line's legs** (WP-SEASTOP): from a station's moor point along the route both stand on to the next one's (on
  two routes the way of the routes that join them, else straight across); in a world with a sea (`stepTransit` gives
  `makeService` the world's depth from its voxels, `depthAt`, and its box) whatever of it crosses land or water too
  shallow for the line's vessel (its draught: a ferry's its rig's, a boat's or a ship's `seaStops.json draught`) is the
  sea planner's way round (`drawnRoute.js seaRoutePath`): **where the user drew no way between two stops, the planner
  fills it in**, and the leg's run is the way's. The ways are kept with the world's transit (`T.seaWays`) while it
  lasts; a leg with an end outside the world's box (a region's line from place to place) is not planned.
- **In Play**: `models/voxelizer.js` gives a world whose scene has lines its `world.transit` (its routes in the world's
  frame: `world/transport/routes/transitRoutes.js`); `sim/simulation.js` steps it (`stepTransit`: by the sky's clock while it runs,
  at most ten minutes a step, begun again when the clock is set back or jumps on more than half an hour (the time pane,
  below), or when the routing pane's preview was showing; begun **warm**: `warmService` makes it two hours before the
  clock and runs it up to it, so what is under way stands on its route where the timetable has it; clock.json `service`);
  `render/transit.js` draws each vehicle on the ground, on the sea or at an air route's height, from the library where
  its kind has an object (`TRANSIT_LOOKS`; a ferry line the voyages' boats run is theirs, below): a bus or a coach is the city traffic's bus (`vehicles/road/city-bus`,
  `render/carBodies.js`, instanced, its paint the line's colour, scaled to the kind's size); a train or a metro is the
  Port city railway's unit (`render/railTrain.js buildTrain`, 3 or 4 cars by the kind's length, each car on the line
  behind the one before, round the curves); a tram is three sections of the library's tram (`vehicles/rail/tram`), each on
  the line behind the one before; a ferry the library's ferry (`ships/ships/ferry`), its keel its draught under the sea
  (WP-TR2: their numbers in `public/examples/rigs/transit.rig.json`, rigs `tram` and `ferry`; the objects made by
  `tools/authoring/makeTransitFiles.mjs`, own geometry); a boat, a ship, a plane and a helicopter (no library object
  yet), and any kind while its files are read, are a plain body of the kind's length in the line's colour.

### Its users: the railway, the voyages, the city's bus

- **The railway** ([rail.md](../vehicles/rail.md)): its departures are a schedule of this model
  (`rail/timetable.js RAIL_SCHEDULES`: the same departures and slots as before), its slots `depAt` and `slotAt` this
  model's, and a unit in at a terminus leaves by `keepToTime`. Its own route, signals, dynamics and riders stay its own.
- **The boats' voyages** ([ship-crew-and-voyages.md](../vehicles/ship-crew-and-voyages.md)): a voyage may carry a
  `timetable` (`{ schedules, firstWeekday, ends, group }`): a ferry leaves its first stop (or each of its `ends`) at its
  times by the clock and keeps to them with `keepToTime`, its crew aboard at the stops (no camp, no tavern), a stop's
  `stay` its dwell. A voyage with none goes round as before.
- **The 40 m ferry afloat** (FEAT-250, WP-FERRY, `ferryAfloat.js`): a line of mode `sea` whose vehicle is a `ferry` (a
  sea line's by default) is run by the service (its timetable, passengers, boards, the time pane), and in the place that
  runs each of its ferries on that place's water is a float (`sim/buoyancy.js`, `sim/boats.js`), its numbers the ferry
  rig's (`public/examples/rigs/transit.rig.json`, rig `ferry`): its hull a ship's (`shipHull`) of the ferry's `length`
  and `width`, `afloat.depth` deep, its run aft `afloat.run`; its weight that of the sea it displaces at its `draught`
  (it floats there), its centre of mass `afloat.kg` over the keel; its engines `afloat.motorPower` kW (their thrust at
  the stern, turned to steer); its hull's lift against leeway `afloat.keel`. Its berth at a station is alongside the
  station's quay: the quay's face found either side of the station's place on its route (solid at the waterline within
  `afloat.quay` m), the berth its half beam and `afloat.fender` off it. Leaving, its thrusters take it `afloat.clear` m
  off the berth (to turn round for a way astern, half its length and a fender, and round away from the quay); under
  way its master steers for the point of its way ahead (`afloat.lookahead` m, or `afloat.lead` s of its way, or farther
  when it is off its way: it closes it at `afloat.intercept`° at most), at its `cruise` (its best `afloat.speed` when it
  would be late), slowing as it could stop at `afloat.brake` to come alongside at `afloat.slow`; within `afloat.dock` m
  of the berth (or held up near it `afloat.held` s) its lines are made fast and bring it in (`afloat.warp`): the
  service's arrival. The service's vehicle follows it (`v.afloat`: its way along the leg its hull's, its place and
  heading the ferry's: the boards, the time pane's follow), and `serviceVehicles` gives its float's `pose`:
  `render/transit.js` draws the library's ferry (ships/ships/ferry) there, heaving, rolling and pitching (`render/floats.js`
  leaves a float with `drawnBy` to it). Out of the place's water (`afloat.edge` m inside its edge), or the clock faster than
  the simulation (over `afloat.rate`: the time pane's 10× and on), the service's arithmetic as before; back in, afloat
  where that has it. A line that gives no `fleet` has `fleet.thereAndBack` ferries (2) there and back, `fleet.loop` (1)
  on a loop. The region's F1 Coast Ferry is sailed so between the Port City and Saltmere harbours
  (`test/ferryAfloat.test.js`).
- **The 40 m ferry with people on its decks, voxels and a look-out** (FEAT-250, WP-FERRY2; numbers in
  `src/files/rules/ferryAboard.json`; `test/ferryAboard.test.js`):
  - *Its decks as drawn* (`ferryPlan.js`, the rules' `plan`: the numbers of `tools/authoring/makeTransitFiles.mjs`'s
    ferry): the main deck 3.4 m over the keel, the main saloon on it, the upper deck on the saloon's roof, the upper
    saloon and the wheelhouse, the liferafts, the bow ramp; rails round the open decks (the rig's `deck.rail` high),
    the stairs from the open deck aft up to the upper deck (along the saloon's aft wall, ten steps, a landing), the
    benches (along the transom, on the upper deck by the upper saloon and along its side). Its walk body is these
    boxes (`planBoxes`: you walk its decks and climb its stairs). Its **deck nav** (`deckNav`): the open decks' ground a
    body's margin (`nav.margin`) clear of what stands on them and of their edges; columns of points across each deck
    joined where the way between is clear; the stairs joining the decks; the benches' seats, the saloons' doors, the
    deckhands' places at the lines, the look-out points by the rails; ways between by Dijkstra; the floor under a
    point (`levelAt`: a deck's, a stair's step, its landing).
  - *Its people* (`ferryPeople.js`): two deckhands and a share of the riders the service has aboard (`people.passengers`:
    30 %, at least 6, at most 30; the rest in the saloons, not drawn), each in the ferry's frame on its deck nav: a
    passenger sits on a bench (a seat of his own), stands at a rail looking out, or strolls (legs with a pause at
    each), for a while each (`people.keep`), then something else by the shares; up and down the stairs as his way
    goes; the deckhands walk their rounds under way and stand at the lines at a berth. At a berth, as the riders
    change, people come out of the saloons' doors and go back in; put aboard (the ferry put on this place's water)
    they are where they would be. By the eye's distance (`lod`, the detail-by-distance rule): within `lod.far` m (260)
    the nearest `lod.most` (28) of a ferry's are people of the world (`world.enemies` records, as the city's near
    crowd: drawn by `render/enemies.js`, full figures near, the far crowd's stand-ins past its reach); within
    `lod.tilt` m (70) their figures are tilted with the deck (`e.aboard`, `e.frame`, `tiltAboard`: seated the whole of
    its roll and pitch, on their feet `feel.stand` of it); farther, nobody drawn. Their feet are on its deck where it
    is (the float's pose), a stair's step on the stairs; nobody walks off it or through a wall as it rolls.
  - *Its voxels* (`ferryVoxels.js`): within `voxels.near` m (180) of the eye (off past 40 m more) its hull (steel, the
    drawn sections), its decks' floors and benches (seasoned wood), its saloons' walls and roofs (steel, their windows'
    bands glass) are voxels of the world, hidden (the library's ferry is drawn), its float's own: a moving body
    restamped where it goes (`sim/movingBody.js`), so a fire on its deck spreads on them and goes with it, rounds and
    blasts take them away, the sea comes in where its hull is holed (`sim/buoyancy.js checkPlanking`). Their owner
    numbers down from `voxels.owner` (31000), one a ferry; taken out of the grid far off, what burnt or was shot away
    remembered by where it was in the hull and gone again when they come back.
  - *Its look-out* (`ferryAvoid.js`): each ferry under way watches the others under way (not near a berth:
    `avoid.berth` m): one whose closest approach within `avoid.horizon` s is nearer than `avoid.clear` m is a danger;
    head on both turn to starboard; crossing, the one with the other on her starboard side gives way (to starboard,
    astern of her, slowing); overtaking, the faster keeps out of the way; the stand-on one keeps her course unless
    within `avoid.close` m. The turn (`avoid.turn`°) is added to the bearing of her master's mark, kept till they are
    past and opening (`keepClear`); his helm law is `helmFor`. Two ferries crossing at right angles, or meeting head
    on, pass about 80 m apart (without the look-out: they meet).
- **A boat line sailed by the voyages' boats** (WP-TR2, `ferryVoyages.js`): in a world built from a scene (not a
  world of places, whose voyages are its file's), each line of mode `sea` whose vehicle is a `boat` (a ferry line is the
  40 m ferry's, above) with departures is given boats of the voyages
  (`models/voxelizer.js` puts their specs in `world.voyageSpecs`, `world.transit.voyageLines` names the lines): its stops
  the line's stations where they stand on their routes (a port or pier a pier, a landing stage a stage, a beach, an
  anchorage), its way the drawn sea route they are on (there and back, or round on a loop line), else the sea planner's;
  stations on several routes (WP-SEASTOP): each leg along the sea route both its ends stand on, the planner's where none
  was drawn between them (the spec's `route.via`, `drawnRoute.js planViaRoute`);
  its boat the ferry rig's launch (`launch.*`: a 7 m motor launch, `vehicles/boat/rowBoat.js`); its timetable the line's, kept
  at both ends of a there-and-back line, each boat leaving the end it is at at the next time no other boat of the line
  has taken there (one in late takes the slot it missed if no other boat has, up to `seaStops.json late` (an hour)
  after it, and leaves as soon as it can, as a late train does). **Its passengers** (WP-SEASTOP, `voyageLine.js`): at
  each stop a boat comes to those for that station get off, and while it lies there those waiting for the line get
  on, going to a station it calls at before it is back at this one, as many as the line's vehicle has places
  (`voyageRiders`, each step from `stepTransit`; the service's stats and log count them, `serviceVehicles` gives each
  boat's `load`). **Its boards** (`voyageExpected`): a trip from one of the line's ends is the boat's that will be there
  for it (the one lying there with that slot, else the line's boats in the order they can be there: coming in and
  their stay, `voyageEta`), so a late boat's trip shows its expected time (`+n min`) as a late train's does, and stays
  on the board till it has gone; at the trip's further stations, by when its boat comes to them. **A bigger boat**
  (WP-SEASTOP): a boat line asking more places than the launch has (its vehicle's capacity over `launch.places`, 12)
  is a ferry's: the 40 m ferry sails it afloat (`ferryAfloat.js isFerryLine`; the service's vehicle drawn as the
  library's ferry, its `look`); a line of ferries is the 40 m ferry's as before. A there-and-back line has two boats, one at each end (its `fleet` if given), a loop or one-way line
  one. The service lays the line's trips out for the boards, runs no vehicle of its own on it (`makeService({
  voyageLines })`) and shows the voyages' boats in their place (`svc.voyageBoats`: `serviceVehicles` with `voyage`
  set; `render/voyages.js` draws them). The routing pane's preview in the editor (no voyages there) runs the line on the
  service's arithmetic, drawn as the library ferry. (A frigate's route, `sea/ships.js`, has no timetable: her stops are the marks of her
  cruise.)
- **The city's bus** (`world/transport/routes/traffic.js`): `world/transport/routes/cityBus.js timetableBus(c, { every, t0,
  first, last })` gives a bus departures from each of its stops (its first and last of a day: none at night); at a stop it
  keeps to them by `keepToTime` (with none, its 20 s as before). A city's scene data sets it (WP-TR2): `city.buses: {
  every, first, last }` (`busTimetableOf`; `true` as before: no timetable); **the Port city's buses run hourly**, 06:00 to
  23:00 from each bus's first stop (public/examples/scenes/portCity: `zones.city.city.buses`, `zones.city2.city.buses`).
  A resident's choice of the bus counts the wait for its next departure (`busEta(c, st, t)`, `nextBusAt`).

## The time pane (FEAT-301)

In Play and Edit world: **K** (not while walking: the walk's own K), the **⏱ button** at the foot of the view (it shows
the clock; a laptop's F-keys want Fn), or the Play panel's *⏱ Time pane* (src/ui/timePane.js; its numbers
src/files/rules/clock.json). It shows the scene's clock (the sky's, sim/sky.js: date, time of day, its speed) and:

- **Speed**: ⏸, 1×, 10×, 60×, 600× real time (`speeds`). The simulation keeps its own rate (Play's time scale); the
  sky's `timeSpeed` is set to the speed over it (sim/clockControl.js `setClockSpeed`: the settings put at the moment
  shown, the clock running from there). Every schedule reads that clock: the service (`stepTransit`, its legs in
  half-second sub-steps), a city's life (world/life/life.js stepCity: at a fast clock in sub-steps of at most 5 clock
  seconds, at most 6 a step, `city`), the travellers (by the service's clock), and, once the pane has set a speed, the
  weather's drift too. A scene with life opens at real time unless its file names a speed (`life`: sim/clockControl.js
  `lifeClock`; the sky's default 60× had its people and cars run, FEAT-319), and a city begun or jumped is run up to the
  clock from `city.warm` s before it (life.js `warmCity`).
- **Jump to** a time of day (hh:mm: today, or tomorrow if it has gone by), or **⏭ Next departure**.
- **The coming departures** (world/transport/routes/departures.js `comingDepartures`: the active place's service's
  trips from the clock on, the next 8: time, line, its kind's icon, from → to). A click jumps to `lead` (60) s before it
  (`departureJump`; the service begun again, warm, when that is more than half an hour on) and the camera follows its
  vehicle (`tripVehicle`): behind and over it at first, then kept as you orbit, till its trip is run (*Stop following*).

`test/timePane.test.js`: the clock's speed and jumps; in the region a jump to a flight two hours on begins the service
again and the flight departs; a service begun warm has its vehicles under way.

## The routing pane

**🚆 Routing** in the scene's tools (beside ⚙ Logic; also from the 🚏 Station panel), `editor/routingPanel.js`, a
floating pane (module `scene`, id `routing`; open in Edit world, the Terrain mode and Play):

- **Time of day**: a slider (5-minute steps) the boards, the table and the graph are read at; *show in the view* puts
  the service's vehicles where they are at that time (`routing.js previewService`: a service begun early enough that
  every vehicle on the way then is, its longest trip and half an hour before, at most four hours, and run up to it;
  `world.transit.svc` set to it, so `render/transit.js` draws it; Play begins its own).
- **Network**: the routes by mode (rail, road, sea, air), their length and their stations.
- **Departures**: a station's board (below).
- **Lines**: a line's vehicle, places, pattern and timetable in words; its stations in order, each ↑ ↓ (moved) or ✕
  (taken off; two kept), and + a station of any route put in at its end (a line may cross from one route to another:
  between them the vehicle goes straight): each change one undo step of the scene (`moveLineStop`, `insertLineStop`,
  `removeLineStop`); its **timetable as a table** (the stations down, eight trips across from the time of day on, an
  arrival and departure where it stands a minute or more; there-and-back: either direction); its **time–distance graph**
  (`lineTable`, `timeDistance`, `graphPaths`: the stations down by their distance along the line, three hours across from
  half an hour before the time of day, each trip a line, its dwell a flat step, the two directions in two colours, the
  time of day a red line).
- **In Play, live counts** (`liveCounts`, twice a second): vehicles (running, at stations), the share of the last
  hour's departures that left within 30 s of their time, their average delay, passengers waiting and boarded, and per
  line.
- **Road traffic** (WP-RT3's, through a hook: `routing.js registerRoadTraffic({ read, write, counts })`): `read(scene,
  routeId)` → `{ density: [24 vehicles an hour], mix: { car: share, … } }` shown as a road's curve (the hour of the time
  of day lit) and its mix; `counts(world)` → `{ avgSpeed, vehicles, queues: [{ route, name, length }] }` in Play (the
  routes' traffic and the city's own streets', `city-<edge>`); `write(scene, routeId, { density, mix, limit, scale, on,
  reset }, { world })`. Until the traffic registers it the pane says so.
- **A road's density slider** (WP-TRAFFIC2): every road has the defaults unless its setting says none; under the
  road's curve a slider × its curve (0 to 3, step 0.05; 0: none), a *traffic* checkbox (off: none, its curve and
  scale kept) and *defaults* (not set again). Each change is one undo step of the scene (the editor's snapshot) and
  live at once (in Play the running traffic's spawn rate on that road; its vehicles on it drive on). The same two
  controls are in the road's properties in Terrain › Polyline › Routes in this terrain.

## Departure boards

`routing.js departures(svc, station, t, n)` (a station by id or name): the next n departures from it, each `{ line, to
(the trip's last station), time, expected ('hh:mm'), delay (whole minutes; 0 on time: within 30 s), vehicle }`; the
expected time is the service's (`boardAt`) or later by how far behind its timetable a vehicle on the way is now (one held
at a signal shows late before it comes in). `stationBoards(svc, t, n)` gives every station's board with its place
(`{ station, name, kind, x, z, heading, rows }`, the world's frame): the data for a sign in the world (a station's
display, a bus stop's board). The routing pane shows a picked station's board, live in Play.

**Signs in the world** (WP-TR2, `boards.js`, drawn by `render/transit.js`): while a service runs (Play, or the pane's
preview) each station but an airport gets the library's departure board (`props/signs/departure-board`: two posts, a
housing, a screen each side) beside its route, `setback` m out on the side its stop stands (a sea route's twice as far,
on the quay; past the route's half width) and `along` m on, its screens facing across the route (`boardPlaces`). Every
`refresh` s its screens are drawn again from `stationBoards`: the station's name and the clock, then its next `rows`
departures (time, line, where to, on time / +n min in red) (`boardText`, `paintBoard`, a canvas each side). Its numbers
are the rig `departureBoard` of `transit.rig.json`.

## The assistant's tools

The `transport` group (`editor/assistantTransport.js`; FEAT-238 RT4, FEAT-236 SR3's tool), each edit previewed and
applied as one undo step:

- `layRoute { kind: road | railway | sea | air, name, points, stations: [{ name, at: [x, z], kind?, dwell? }], loop?,
  altitude? }`: the route laid on the terrain (`applyRoute`), each station put on it where it is nearest its `at`
  (its kind the mode's own unless given and taken by the mode). A sea route's points are snapped into water deep enough
  for a motor launch (`snapToWater`, as the ⛴ Sea route tool), and what still crosses land or shallows is said. The
  same name lays it again: its stations of the same names keep their ids (the lines through them still find them).
- `makeLine { name, stations: [ids or names], vehicle?, every?, first?, last?, times?, days?, pattern?, demand? }`: a
  line through the stations in order (all on routes of one mode; the vehicle one of the mode's), its timetable every
  N minutes between two times or at a list of times; the same name replaces it.
- `listTransport`: the routes with their stations (`name [id]`), the lines with their stations and timetables; in Play
  the live counts.
- `getDepartures { station?, time?, n? }`: a station's board: live in Play, else the service previewed at the time
  given (or the editor's clock).

## Airports and flights (WP-RT5)

Airports and flights are this model with nothing changed in its records: an **airport** is a stop of kind `airport`
on an `air` route (put on it with 🚏 Station, normally at its ends; its `platforms` its gates); an **air route** is a
polyline of kind `air` drawn with ⛙ Route (Kind: air) and its **cruising height** (`altitude`, m; the Route panel
has it for an air route); a **flight** is a line of mode `air` (vehicle `plane` or `helicopter`) through two airports
with its schedules, run by the same service (on time, recovering when late, passengers boarding and leaving at the
gates). Code (no three.js, no DOM) in `src/world/transport/air/`; the rules in `src/files/rules/airports.json`.

**The layout** (`air/layout.js`): a stop of kind airport may carry a `layout` (saved with its stop):

```js
layout: { length, width,          // the runway (m)
          offset, taxiway, pushback,   // its centre line, the parallel taxiway and the apron's taxilane this far to
                                       // the right of the airport's place (m)
          gateSpacing, exits,     // the gates along the apron (their number: the stop's platforms), the runway's exits
          heading,                // the runway's direction (rad, atan2(dz, dx) as the routes'; null: its route's there)
          elev,                   // the field's height (m)
          custom,                 // or a layout of its own in the airport's frame (u along its heading, v to its left):
                                  // { runways, taxi: { nodes, edges }, gates: [{ id, at, node }], ends, exits,
                                  //   apron?, terminal? (their footprints, [[u, v], …]) }
          object }                // a placed 📦 airport's library id (its buildings are that object: no terminal box)
```

Without one it is laid out by the rules file's defaults. `airportLayout(stop, route)` gives it in the route's frame: its
runways (each with its two ends' holding points and its exits along it), its taxi graph, its gates (where each stands,
nose in, and where its pushback ends), its apron and its terminal.

**A procedural airport converted into objects** (FEAT-269, WP-CITY; `src/world/gen/airport/airportConvert.js`, its
numbers `src/files/rules/airports.json`'s `convert`): the ⛰ Terrain panel's **✈ Convert the airport into objects**
(editor/cityBakeTools.js) makes each procedural airport on the place's terrains the scene's own, one undo step. Its
layout becomes its `custom` (as its parameters laid it out, its heading fixed: its flights fly it as before) and its
`object` the terminal; its apron, taxiways and runways are painted on the terrain as paved ground (paving, asphalt);
the library's **terminal** (`buildings/airport/terminal`: 140 × 36 m, three doors, twelve check-in desks, security,
a shopping mall of eight shops with a food court on the mezzanine, six gates) and **parking tower**
(`buildings/airport/parking-tower`: five decks and their ramps) are placed on its landside, turned with its runway,
each marked `airport: <stop id>`; a landside road with a bus stop and a rail link with a station, both named
"<name> Airport", are added as routes of the terrain. Their walkable floors, doors, gates, desks and shops are named
points, boxes and spaces in their entries (`layout`), made by `tools/authoring/makeAirportBuildings.mjs`
(`scene` converts the airfield's). An airport beyond its terrain's edge (the airfield's Eastholm) stays as it is.

**The aircraft** (`air/aircraft.js aircraftOf(kind)`): a flight line's vehicle kind is a library aircraft whose numbers
are its rig file's tuning (the rules file names them): `plane` → the library's **airliner** (`vehicles/air/airliner`,
WP-AIR2: a regional twinjet, 31.7 m long, 26 m across, ~76 seats; own geometry, made by
`tools/authoring/makeAirportFiles.mjs`), its numbers `airliner.rig.json`'s `flight.*` (pushback, taxi, rotate,
takeoffAccel, climbRate, climbSpeed, cruise, descentRate, approach, landingDecel: both its rolls, ~870 m and ~900 m,
fit the airfield's 1000 m runway) and its size and seats (length, span, height, capacity), `helicopter` → `heli.rig.json`'s
`heli.*` (cruise, climb, sink, vAccel, decel, hoverAlt), flown `vtol`: straight up from its gate to its hover height,
straight down onto the other, no runway, no taxiing.

**The phases of a flight** (`air/flightPhases.js`): pushback (the tug, nose away from its way), taxi out along the
shortest way of the taxi graph (Dijkstra, `air/taxiPath.js`) to the holding point of the runway end that points
toward its way, (holding short), line up, the take-off roll (from 0 at takeoffAccel to its rotate speed: v²/2a), the
climb-out (2 km straight on, then toward the route's points; up at climbRate for climbSpeed along), cruise at the
route's height, descent from the top of descent to the **approach fix** (`fixDistance` out on the line of the runway
end the flight comes in toward, `fixHeight` over the field), (holding at the fix), the approach to the threshold, (a
go-around: climb-out over the runway, a circuit to the right back to the fix, another approach), the landing roll
(braking at landingDecel to taxiing speed, harder on a short runway), taxi in by the next exit to a free gate, nose in.
The climb, cruise and descent are one horizontal way with a profile laid over it (`air/profile.js`): a route too short
for its height flies a lower top. A plan is a list of legs, contiguous in time and place; `poseAt(plan, t)` gives the
place, heading, pitch, speed, phase and whether it is on the ground.

**The runway's end by the wind** (WP-AIR2, `air/windRunway.js`, `air/flights.js runwayEndOf`): an airport takes off
and lands on one end of its runway (of its runways) at a time, the one with the most headwind from the world's weather
(`windSpeed`, `windDir`: the way it blows; `stepTransit` gives the service `svc.wind` each step, `makeService({ wind })`
in a test). It keeps that end till the wind is behind it by more than the rules' `runway.tailwind` (2.5 m/s, ~5 kt;
another runway is taken when its headwind is more than the one in use's by twice that), so a wind across the runway or
one veering a little does not make it flap; under `runway.calm` (1 m/s) the end in use is kept, and before any wind
each flight takes the end toward its way (as before). A change is logged (`runwayEnd`: the station, the runway, its
way, the headwind). A take-off into the wind away from its way climbs out 2 km and turns out to the side its way is on;
a flight coming in from ahead of the end in use flies a **downwind leg** 4 km beside the runway to the approach fix; one
whose end changed while it flew rounds the field to the new end's fix (the phase `circuit`).

**One aircraft on a runway at a time** (`air/runwayScheduler.js`): each take-off and landing books the runway for its
line-up and roll (a landing: from short final to its exit), kept `separation` s from the others. A take-off is booked
when it pushes back and held short at the holding point till its time (booked again if it comes late); a landing is
asked for at the top of descent: a short wait is flown as a slower descent, a longer one as a **holding** circle at the
fix (`air/holding.js`), and one that would wait more than `maxHold` s **goes around** and is booked `goAround` s later
(as often as it must).

**On the service** (`air/flights.js`): the service gives a leg between two airports its scheduled run from a planned
flight (gate to gate, with its recovery); a new aircraft stands at a free gate; at its time it pushes back
(`startFlight`), and each step (`stepFlight`) it flies its plan, the next stage planned as it gets to it (the take-off
at the holding point, the landing at the top of descent, the gate when it is off the runway: none free, it waits on
the taxiway); in at its gate it is the service's again (`arrive`: its passengers off, the next ones on). Held
(`holdVehicle`), its plan goes on later by as long. `serviceVehicles` gives a flight also `y`, `pitch`, `flight` (its
phase), `ground` and `gate`; `svc.log` has `takeoff`, `holdShort`, `holding`, `goAround` and `landed`; `svc.air` its
airports, the runways' bookings and the gates.

**A placed airport** (WP-AIR2): the 📦 library's **Regional airport** (`buildings/airport/regional-airport`, Buildings ›
Airport; own geometry, `tools/authoring/makeAirportFiles.mjs`) is an airport to drop into any scene: its mesh is its
terminal (a glass front to the apron), a jet bridge at each of its five stands and its control tower; its entry's
`airport` is its layout in its own frame (`custom` as above: a 2200 × 45 m runway 320 m to the right of the stands, its
parallel taxiway with three exits and a holding point at each end, the apron's taxilane, five stands, the apron's and
the terminal's footprints). Placed (Edit world › + Add › From 📦 Objects, or the assistant's `placeObject`), its params
carry that layout (`public/library/models/imported.json importedParams`) and its station's id (`airport.station`, made unique in the
scene: `world/transport/routes/transitRoutes.js stampAirportStation`); `worldTransitRoutes` gives each placed airport an air route of
its own (`placed: true`, two points along its runway's way) with one stop of kind airport, its layout turned and moved
with the object (`placedAirportRoutes`), so the 🚆 Routing pane, the assistant's `makeLine`, the service and the
drawing see it as any airport: a flight line names it and another airport (a flight between stations on two routes goes
straight, at the higher of their routes' heights, 900 m when neither has one).

**Drawn** (`render/airports.js`): each airport on the ground (its runway with its markings, its
taxiways, apron, stands and terminal: in layers, apron, stands, taxiways, runway, paint, each a mesh of its
own drawn over the one below by its polygon offset, the taxiways rounded where they join and carried across to the
runway's centre line at its exits and holding points; WP-AIR2 fixed the blotches where taxiway lines met: millimetres of
height between the edges and the surfaces the depth buffer could not tell apart from afar; a placed airport's terminal is
its object, not a box), each air route a dashed line at its height, each flight its library aircraft
(the rules file's object for its kind, at its rung of its ladder) turned and pitched; farther than 3 km an arrow icon of a
constant size pointing its way (the far LOD of the routes' traffic). `render/transit.js` leaves the flights to it.

**Close up** (FEAT-302, WP-CLOSE): the paved layers are the material library's scanned CC0 sets at their real size (`render/pbr.js`
material; Poly Haven, `assets/textures/`): the runway and taxiways asphalt, the apron and stands concrete; which layer, its
tint and size in `src/files/rules/pavedGround.json` (`airport.surfaces`). The paint over them, one mesh of the library's
paint: a taxiway's yellow centre line and a lead-in to each stand, a runway's threshold stripes (eight at each end), its
aiming points, its dashed centre line and side stripes (`runwayPaint`; the numbers `airport.runway`). Asphalt and concrete
are hex-tiled on the tiers that hex-tile the ground (pbr.js hex 2: medium and low too), so an apron or a runway does not
repeat from afar. Each flight is drawn at its rung of its object's ladder (`render/lod.js` by its size on the screen: the
full mesh close up, the middle level further off, the coarsest far away): the airliner, and the detailed helicopter
(`vehicles/air/helicopter-detailed`, the world's own). An airport laid out by its parameters stands the library's
terminal (`airport.terminal`) on its footprint. A terrain road gets its markings (`render/routeProps.js` roadMarks: a
dashed centre line, edge lines; `road`). What the airfield draws with no library object is listed in the file's
`noObject` (test/airfieldClose.test.js).

**In the editor**: 🚏 Station with the kind Airport has an **Airport layout** folder (runway length, gate spacing,
runway heading, field height) for the next one, and a placed airport's **Its layout** folder; a flight is made in
Lines and timetables with the vehicle Plane or Helicopter.

**The example**: `airfield` (public/examples/scenes/airfield): Westfield, a small airfield in the scene (a 1000 m runway,
four gates), Eastholm 24 km down the coast airway at 1500 m; WE 101 and WE 201 (jets, every 30 minutes from 08:00 and
08:10, there and back) and WE 7 (a helicopter, hourly from 08:05) share Westfield's runway. The big one: `region`
([region.md](region.md)): three converted airports on one airway, with railways, bus lines, roads and a ferry between
their cities, run across its places, and travellers in and out of the terminals.

## Tests

`test/transportRoutes.test.js` (the record of every kind, old records read into it, geometry along a route, stations
snapped and kept through save, load and laying the route again, the Station tool, a line through a route's stations);
`test/transportRouting.test.js` (RT4: the network, a line's timetable both ways and on a loop, the time–distance graph
and its window, the preview matching a service run since the morning, departure boards and a held bus late on them,
live counts, a line's stations changed, the routing pane on test/fakeDom.js with the traffic hook, the assistant laying
a road, a railway, an air and a sea route with stations, making lines, its errors, the boards, undo; the library looks);
`test/transportService.test.js` (schedules and day kinds, the railway's timetable as a schedule, a bus every 10 minutes
in its slots, a late bus recovering, a train and a ferry by the same code, passengers, the scene's lines saved and
loaded, a voyage on a timetable, a scene's lines run by its simulation, the city's bus on a timetable);
`test/transportServices.test.js` (WP-TR2: the first day by the calendar, the way over the network between two roads
that cross, a road drawn up to another, two that never meet and round a loop; the city's bus hourly from the Port
city's file; a boat line's two boats leaving their ends on the hour off stage, no slot taken twice; the service with a
voyage-run line; the boards' places and text; the tram, the ferry and the board from the library and the rig file);
`test/ferryAfloat.test.js` (FEAT-250, WP-FERRY: the ferry's hull, draught and engines from its rig file, its draught
edited there; a ferry line the 40 m ferry's, a boat line the launch's; the region's F1 at Port City leaving its berth
on time afloat, followed by the time pane, the other docking alongside the quay on time; at Saltmere docking, the
other turning round off its berth and away west, at Port City on time; the clock at 10×: the arithmetic);
`test/ferryAboard.test.js` (FEAT-250, WP-FERRY2: its deck nav, the decks joined by the stairs; its people walking,
sitting and climbing the stairs as it rolls ±14° and pitches, always on the floor under them, never in a wall; drawn
near the eye, none far; its voxels near the eye, off far, what burnt away kept; a fire on its upper deck spreading on its
voxels as it gets under way; two ferries crossing and meeting head on passing clear, meeting without the look-out);
`test/seaStops.test.js` (WP-SEASTOP: a sea stop's moor point alongside the quay clicked and its heading along the
shore, kept relative to its route and saved; the 🚏 Station tool on a sea route; the service's legs planned round an
island between two harbours, the drawn leg followed, kept, not planned out of the world's box; a moor point off the
line; the voyages' legs along each drawn route and planned between; a boat line too big for the launch the 40 m
ferry's; the line's passengers on and off the voyages' boats; a late boat's expected time on the boards and its
departure for the slot it missed at that time);
`test/airports.test.js` (the local model's helpers, an airport's layout, a flight A → B through all its phases, a
helicopter, the runway's bookings, a timetabled flight on time to a free gate with its passengers, two flights on one
runway kept apart, a late landing going around or holding, an airport and an air line saved and loaded, the airfield
example run); `test/airportsWind.test.js` (WP-AIR2: the end into the wind, kept with a wind across it or veering, changed
past the margin, no flapping in a gusty crosswind; a flight off into the wind turning out and in on a downwind leg; the
wind backing while it flies and its circuit to the new end; the world's weather on the service);
`test/airportObjects.test.js` (the airliner, its numbers its rig file's, its rolls on a 1000 m runway; the regional
airport placed, turned, two of them, its station's id stamped; a flight from it to an airport on a drawn route; the
ground in layers, no notch at any join); `test/airportConvert.test.js` (WP-CITY: the airfield's Westfield converted,
converting again the same objects and stops, flown where it was, its runway and apron paved, nothing converted twice; the
terminal's and parking tower's named points).

## Limits

- Between stations on two routes that never meet (no crossing, no end within 12 m of the other) a vehicle still goes
  straight across. A junction is a point: no turning radius, no lights or give-way for the service's vehicles. Vehicles
  of the service do not see each other (no queue behind a bus at a stop, no
  block signals): the railway's own trains keep theirs.
- A ferry line is sailed by the 40 m ferry afloat only in the place that runs and while the clock runs at about the
  simulation's speed; elsewhere it is the service's arithmetic (drawn at its draught, no waves). Its people are drawn
  only on its open decks (those in its saloons are behind their windows, not drawn); its master in the wheelhouse is not
  drawn. Its voxels are on only near the eye, hidden: what burns or is shot away is not cut out of the drawn ferry
  (its fire and smoke are drawn where they burn). Two ferries under way see each other (the give way); one coming in to
  a berth the other still lies at waits off it only by its timetable, and near a berth (`avoid.berth` m) they do not
  give way. Its berth is found by the station's quay at the waterline: a station with no quay within `afloat.quay` m
  is a berth off the lane. A boat line run by the voyages' boats is sailed by a 7 m motor launch (`vehicles/boat/rowBoat.js`
  boats are 7 m at most; a line asking more places is the 40 m ferry's, afloat). The line's passengers aboard the
  voyages' boats are counted, not drawn in the boat nor walked aboard; a late boat's expected time is reckoned at its
  cruise (on the water it may go slower or faster). A boat line sailed by the 40 m ferry keeps the boat's timetable
  speed (2 m/s): the ferry comes in early and waits. A sea line's legs are planned only in a world with a sea and
  inside its box (not in the editor's preview: straight across there). A one-way ferry line sails back to its first station through its
  stops. A tram's sections are drawn on the leg's line; standing, straight back. The boards are drawn near and far (no
  distance cut) and only while a service runs. The pane shows a road's density and mix but has no editor of its own for them (WP-RT3's `write`).
- Airports (WP-RT5, WP-AIR2): one runway in a layout laid out by parameters (a layout of its own may have more); its end
  chosen by the world's mean wind (not its gusts), the same for take-offs and landings at an airport. The aircraft on the
  taxiways do not see each other (only the runway and the gates are taken one at a time). A runway shorter than an
  aircraft's take-off roll is not refused: it lifts off past its end. One airliner (a regional jet: on a long route it
  flies as it would on a short one); a flight line has no choice of type beyond plane or helicopter. The placed
  airport's runway, taxiways and apron are drawn ground marks from its entry, not pieces of its mesh (its mesh is its
  buildings: a 2.2 km object would be voxelized whole); its layout is the one in its file (not edited per placement),
  and its stands are sized for the airliner. The airports are drawn flat at their place's ground height; a parametric
  airport's terminal is a box. The aircraft are not seen by the simulation (no collisions, no wake, no sound); a flight held by `holdVehicle`
  in the air stops there.
