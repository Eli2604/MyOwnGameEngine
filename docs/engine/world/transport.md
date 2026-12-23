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
