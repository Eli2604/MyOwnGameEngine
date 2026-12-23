# Routes, stations and services: one model for trains, buses, trams, metros, ships and flights

Every transport system of the engine runs on one model ([FEAT-236](../../plans/PLAN.md#feat-236) SR2 and
[FEAT-238](../../plans/PLAN.md#feat-238) RT1–RT2): a **route** (a polyline drawn in the Terrain editor) with **stops**
on it (its stations), **lines** (an ordered list of stations) with **schedules** (departures by the clock), and one
**service** that runs vehicles between the stations at those times, keeps them to time and boards and lands the
passengers. The railway ([rail.md](../vehicles/rail.md)) and the boats' voyages
([ship-crew-and-voyages.md](../vehicles/ship-crew-and-voyages.md)) are two users of the same schedule and keep-to-time
code; a bus, a tram or a metro on a drawn route runs on the service itself.

Code (no three.js, no DOM): `src/world/transport/routes.js` (the route record, its stops, geometry along it, snapping),
`src/world/transport/schedule.js` (lines and schedules), `src/world/transport/service.js` (the runtime).

## The route record

One record for every kind, kept in its terrain's brush layer (`models/terrainLayer.js` `D.routes`, in the terrain's
frame; saved with the scene, undone and redone with it). `normalizeRoute` gives the terrain's fields, then
`world/transport/routes.js` `normalizeTransport` the transport ones:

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
`models/pathStructures.js`). `snapToRoute(routes, x, z, reach, mode)` finds the route nearest a click within reach of
its edge (of a mode if given) and the stop's `s` and `lat` there (its lat kept within the platform's edge).

The vehicle kinds (`VEHICLE_KINDS`: cruise speed m/s, capacity, length m): bus (10, 70), coach (20, 50), tram (9, 160;
on a road or a rail route), train (22.2, 300), metro (16, 600), ferry (5, 200), boat (2, 10), ship (6, 400),
plane (70, 180), helicopter (50, 12).

**Old saves.** A route saved before these fields reads as one with its mode from its kind, its mode's vehicles and no
stops; its old `station: 'bus' | 'train'` (a station at each end) is read by `routeStops(route)` as two stops at its
ends (derived, not written into it; the route network still draws them as before). The route network
(`models/routeNet.js`) draws a road or rail route's stops as bus stops and train stations; a sea or an air route is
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

## Lines and schedules

A **line** (`world/transport/schedule.js`) is kept in the scene: `scene.transport = { lines, firstWeekday }`, saved
with it and undone and redone with it; an old scene has none.

```js
{ id, name, mode,                          // rail | road | sea | air
  vehicle: { kind, capacity, speed },      // a VEHICLE_KINDS kind of its mode; capacity and speed its kind's unless given
  stops: [{ station, dwell? }],            // the stations in order (their ids); dwell: this line's least stop there
  pattern,                                 // 'there-and-back' (from both ends at the times), 'loop', 'one-way'
  schedules: [                             // its departures from its first station (and its last, there-and-back)
    { days, every, first, last },          // every `every` minutes from first to last ('hh:mm', '24:30' past midnight)
    { days, times: ['hh:mm', …] } ],       // or a list; days: daily | weekday | weekend (firstWeekday: the year's first day)
  fleet,                                   // its vehicles (0: as many as the timetable needs)
  demand }                                 // passengers an hour arriving at each station (0: none)
```

In the 🚏 Station panel, **Lines and timetables** makes a line through the picked route's stations in their order: its
name, vehicle, capacity, every N minutes between a first and a last departure, the kind of day, how it runs; the
scene's lines are listed (stations, times, vehicle) and one can be removed. The routing panel (a timetable as a table,
a time-distance graph, stations reordered across routes) is [FEAT-238](../../plans/PLAN.md#feat-238) RT4's.

**Keeping to time** is one function for every user: `keepToTime(scheduled, arrived, least)` — a vehicle in early leaves
at its time; one in late leaves as soon as its least dwell is over.

## The service

`world/transport/service.js` runs a scene's lines: `makeService({ routes, transport, t })` (t: the clock, seconds since
the year's first midnight), `stepService(svc, dt)`. For each day it lays out the trips of each line (a there-and-back
line: from both ends at each scheduled time); a trip is given a vehicle of its line standing at its first station, or a
new one (up to its fleet); the vehicle runs each leg along the route between the two stations' places (a loop route:
on round; stations on two routes: straight from one to the other), speeding up and braking at its mode's rates, stands
its dwell at each station and leaves at its time; late, it runs up to 12 % faster until it is back on time. Each
leg's scheduled run is its time at cruise with the time to speed up and slow down, plus 6 % recovery, rounded up to the
half minute. Passengers arrive at each station (the line's `demand`), each for another station of the line, board the
next vehicle going their way while it has room and leave it at theirs.

- `serviceVehicles(svc)`: what to draw (id, line, kind, x, z, heading, phase, station, load, delay);
  `boardAt(svc, stationId)`: a departure board (line, time, expected, destination); `holdVehicle(svc, id, s)`: a
  vehicle stopped where it is (a red signal, a blocked road); `svc.log`: departures and arrivals with how late;
  `svc.stats`: trips, boarded, alighted, wait, greatest load, greatest lateness.
- **In Play**: `models/voxelizer.js` gives a world whose scene has lines its `world.transit` (its routes in the world's
  frame: `models/transitRoutes.js`); `sim/simulation.js` steps it (`stepTransit`: by the sky's clock while it runs,
  at most ten minutes a step, begun again when the clock is set back); `render/transit.js` draws each vehicle as a
  body of its kind's length in its line's colour, on the ground, on the sea or at an air route's height.

### Its users: the railway, the voyages, the city's bus

- **The railway** ([rail.md](../vehicles/rail.md)): its departures are a schedule of this model
  (`rail/timetable.js RAIL_SCHEDULES`: the same departures and slots as before), its slots `depAt` and `slotAt` this
  model's, and a unit in at a terminus leaves by `keepToTime`. Its own route, signals, dynamics and riders stay its own.
- **The boats' voyages** ([ship-crew-and-voyages.md](../vehicles/ship-crew-and-voyages.md)): a voyage may carry a
  `timetable` (`{ schedules, firstWeekday }`): a ferry leaves its first stop at its times by the clock and keeps to
  them with `keepToTime`, its crew aboard at the stops (no camp, no tavern), a stop's `stay` its dwell. A voyage with
  none goes round as before. (A frigate's route, `sea/ships.js`, has no timetable: her stops are the marks of her
  cruise.)
- **The city's bus** (`world/life/traffic.js`): `world/transport/cityBus.js timetableBus(c, { every, t0 })` gives a bus
  departures from each of its stops; at a stop it keeps to them by `keepToTime` (with none, its 20 s as before).

## Airports and flights (WP-RT5, on this model)

The records above take airports and flights with no change: an **airport** is a stop of kind `airport` on an `air`
route (placed at its ends; its `platforms` its gates; its runways, taxiways and stands an optional `layout` of the stop
that WP-RT5 adds); an **air route** is a drawn polyline of kind `air` with its cruising `altitude`; a **flight** is a
line of mode `air` (vehicle `plane` or `helicopter`) between airports with its schedules. The service runs it as any
other line; WP-RT5 gives its vehicle the phases of a flight (pushback, taxi, line up, take-off, climb, cruise, descent,
approach, landing, taxi in to a free gate) inside the legs' times, and the runway's occupancy (one aircraft at a time,
holds and go-arounds) as a hold (`holdVehicle`).

## Tests

`test/transportRoutes.test.js` (the record of every kind, old records read into it, geometry along a route, stations
snapped and kept through save, load and laying the route again, the Station tool, a line through a route's stations);
`test/transportService.test.js` (schedules and day kinds, the railway's timetable as a schedule, a bus every 10 minutes
in its slots, a late bus recovering, a train and a ferry by the same code, passengers, the scene's lines saved and
loaded, a voyage on a timetable, a scene's lines run by its simulation, the city's bus on a timetable).

## Limits

- Between stations on two different routes a vehicle goes straight from one to the other: the way over the route
  network between them is RT3/RT4's. Vehicles of the service do not see each other (no queue behind a bus at a stop, no
  block signals): the railway's own trains keep theirs.
- The vehicles are drawn as plain bodies of their kind's size (render/transit.js); the library's bus, tram, train and
  ferry in their place, departure boards at the stations and the routing panel are RT4's.
- The assistant has no tool for stations and lines yet (RT4; SR3 for sea routes).
