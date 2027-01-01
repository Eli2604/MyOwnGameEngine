# The region: three cities, their airports, railways, roads and a coast

The scene `region` (public/examples/scenes/region/; `?scenario=region`) is one world of places along a coast
([FEAT-272](../../plans/PLAN.md#feat-272), WP-REGION): three cities, each with its streets, blocks, buildings, a railway
station and a bus stop, an airport over each, the country between them and the coast under them with a harbour at the
coastal ones, all linked by routes with stations and run by the [service](transport.md#the-service) on a timetable. It
is written once by `node tools/authoring/makeRegion.mjs` (then `node scripts/scenes.mjs export region` for the index and
the thumbnail) from its design in `src/files/rules/region.json`: nothing is generated when it opens. The airfield scene
stays the airport's small test scene. A region made from a real island group's place on Earth (its heights,
OpenStreetMap's towns, harbours and ferries) is [islands-from-place.md](islands-from-place.md).

## The places

x runs east, z south; the sea is to the south. Three clusters `pitch` (1100) m apart, each:

| Place | Key | Size | Voxels |
|---|---|---|---|
| The airport (its runway along the coast, heading west; its landside south, towards its city) | `portCityAirport`, `eastgateAirport`, `saltmereAirport` | 1100 × 4 × 400 m | 1 m |
| The city under it (Port City seed 7, the station from the east; Eastgate seed 31, from the west; Saltmere seed 101, from the west) | `portCity`, `eastgate`, `saltmere` | 300 × 300 m (as high as its buildings) | 1 m |
| The country between the cities (and west and east of them) | `country1` … `country4` | 400 or 800 × 4 × 300 m | 1 m |
| The coast under them: 70 m of land, then the sea (its bed 8 m down) | `portCityCoast`, `eastgateCoast`, `saltmereCoast` | 1100 × 12 × 300 m | 2 m |

Every place's land is at the same height (2 m over the world's 0; the coast's origin 8 m lower for its sea). They are
neighbours (group `region`), walked and driven across as [areas side by side](places-and-zones.md#areas-side-by-side).
You start at Port City Airport at 07:45 on a Friday (19 June: `start.day`; a Sunday morning's city sleeps in).

- **The cities** are the city generator's, run once and baked ([the city](port-city.md#the-city-its-layout-its-buildings-their-insides),
  src/world/gen/city/cityBake.js): a terrain each with its avenues and streets as road routes, its railway's two tracks
  as rail routes with the station a stop on each (`stop-<city>-station-A`, `-B`), its blocks and park the terrain's areas,
  its buildings placed library objects (`buildings/city/…`) with their insides as places of their own (keys
  `city-`, `eastgate-`, `saltmere-`: a city's `city.insides`, src/world/gen/city/cityMake.js). Port City and Eastgate are
  the Port city world's two cities (the same seeds, the same buildings); Saltmere is new (its building files written by the
  script: tools/authoring/makeCity.mjs `writeSets`; `makeCity.mjs buildings` keeps them, its `CITY_SCENES` lists the
  region). Their residents, cars and buses (every 30 minutes, 06:00 to 23:00) are the city's life as in the Port city.
  A bus stop (`stop-<city>-centre`) stands on the avenue nearest the city's middle.
- **The airports** are procedural airports converted into objects ([airportConvert.js](transport.md#airports-and-flights-wp-rt5)):
  each a stop of the airway (its layout: a 1000 m runway, four gates, the airfield's numbers), its layout its own, its
  runway, taxiways and apron paved on its place's terrain, the library's terminal and parking tower on its landside, a
  landside road with its bus stop and a rail link with its station (both "<city> Airport").
- **The coast**: a terrain with the open sea at its base water level (waves, tides) south of 70 m of land; a harbour (a
  stop of kind port) on the sea lane off Port City and Saltmere (Eastgate's coast is a beach).

## The links

Routes with their stations, the [route model](transport.md#the-route-record) of every kind:

- **The airway**: one air route over the three airports (the polyline on a terrain with several stations: each airport a
  stop on it), at 600 m, kept by Eastgate Airport's terrain.
- **The railways**: the Coast Line between Port City's and Eastgate's stations through the country, the Saltmere Line
  from Saltmere's station round to Eastgate Airport's rail link (and on by its spur to Eastgate), a spur from each
  airport's rail link to its city's tracks.
- **The roads**: the coast roads between the cities' streets, a road from each airport's landside road down to its
  city's streets, a harbour road from Port City and Saltmere down to the quay.
- **The sea lane**: one sea route along the coast, 18 m off the quay, the two harbours on it.

A link is laid from an anchor to an anchor (`region.json` `links`: a station's track end, the street nearest an edge's
middle, an airport's road or rail link end, a quay; an elbow along x or z first, its corner cut), and cut where it
crosses from one place into the next: each piece a route of that place's terrain (painted there), joined to the next at
the border (the network joins a route's end within 12 m of another's line). In a city only the record is kept (its
streets and blocks are not painted over).

## The lines

`scene.transport` (region.json `lines`), each every N minutes from its first to its last departure, there and back:

| Line | Vehicle | Stations | Every |
|---|---|---|---|
| RA 100 | plane | Port City – Saltmere (airports) | 60 min, 07:00–20:00 |
| RA 200 | plane | Port City – Eastgate | 60 min, 07:30–19:30 |
| RA 7 | helicopter | Eastgate – Saltmere | 120 min, 08:15–18:15 |
| R1 Coast Line | train | Port City Central – Eastgate | 30 min |
| R2 Saltmere Line | train | Saltmere – Eastgate Airport – Eastgate | 30 min |
| R3 Port City Airport Express | train | Port City Central – Port City Airport | 15 min |
| R4 Saltmere Airport | train | Saltmere – Saltmere Airport | 30 min |
| X1, X4, X5 | bus | each city's centre – its airport | 20–30 min |
| X2, X3 | coach | Port City – Eastgate – Saltmere centres | 60 min |
| F1 Coast Ferry | ferry | Port City Harbour – Saltmere Harbour | 90 min |

**Across the places** (world/transport/routes/transitRoutes.js `placesTransitRoutes`): a world of places with lines gives each place it
builds the routes of all its places in that place's frame (main.js `zoneDesc`: `transport` and `transitRoutes`; the
voxelizer's `transitOf`), so the service in any place runs every line, from a station in one place to one in another,
over the network of its mode; each place's service keeps to the same clock. The routing pane and the assistant read the
same (`sceneTransitRoutes`). The airports of the other places and their flights are drawn by render/airports.js. The
ferry is the service's (not the voyages' launch, which runs in a world of one place).

## Across the places: the service carried, the vehicles beside (WP-REGION2, round 224)

**One service handed on.** Each place's world runs every line with a service of its own; one begun from the clock
(`warmService`) puts the vehicles where the timetable has them, but not as the place you came from had them (a train
late, a flight held short, a bus's riders, the vehicles numbered in their own order). So when another place becomes
the one that runs (main.js activateZone: crossing a border, or the camera's place taking over), it takes over the
service of the place it takes over from, moved into its frame (src/world/transport/routes/carryService.js
`carryTransit`): every vehicle on the same trip, at the same distance along the same leg (its place less the offset
between the two origins), as late, with its riders; a flight with its plan (its legs, descent and landing moved), its
runway and gate those of the new frame's airports; the trips, the queues at the stations, the runways' bookings and the
gates the same. The new place's own service is let go, so no vehicle is doubled: one a trip, under the ids it had. Its
lines' legs are kept (made for it when it had none); a ferry afloat is floated again where it lies (ferryAfloat.js); an
airport's travellers waiting at their gate stay in the carried queue (world/life/travellers.js `travellersCarried`).
The carried log begins empty. Two places that do not run the same lines keep their own. Side by side for twenty minutes
the carried service and the one it came from stay in step (the same places to 1e-6 m, the same departures and arrivals).

**The vehicles beside.** A vehicle of the service in another place stands on that place's ground (render/transit.js
`yAt`): the other place's own ground when it is built and within `groundNear` (450 m) of the camera (main.js
`builtBeyond`, which never asks for it to be built), else its land's height, or a coast's sea for a ferry
(render/farView.js `placeLands`, `landAt`: the place's terrain base and a voxel, its origin's height), no longer the
ground at this place's nearest edge. By its distance from the camera (src/files/rules/farView.json `vehicles`):
farther than `otherPlain` (250 m) a plain body whatever its kind (one instanced mesh), farther than `otherHide` (3 km)
not drawn.

## Life in and out of the airports

`src/world/life/travellers.js` (its numbers: src/files/rules/airports.json `travellers`), attached to each airport place
(its zone's `travellers`: the terminal's doors, check-in desks, security lanes, shops and gates, the stops' places, the
parking tower's way in, ramps, lifts and 130 bays, the landside road; written by the script from the objects' entries,
in the place's frame). On the service's clock:

- **Leaving**: for each flight that leaves the airport, 18 of its passengers come 95 to 45 minutes before it: by car
  (45 %: up the landside road, into the tower, up its ramps to a bay on a deck, parked there; the driver down by the lift
  and out of its door), by bus (30 %) or train (25 %), off the next one in at the terminal's stop. In at the nearest
  door, to a check-in desk, through a security lane, half of them into a shop of the mall, then to the gate their flight's
  aircraft stands at; there each is a passenger of the service (in its queue for the line: on when the aircraft stands
  there with room) and walks out to it when on board.
- **Arriving**: for each flight in, up to 14 of those off it walk from its gate through the terminal and out of a door:
  to a car in the tower (one a traveller left there, else a bay), which drives down and out along the road, or to the
  bus or rail stop, gone with the next one that leaves.
- Each one's place is a function of the clock (moves: walking at his pace, standing, out of sight): no pathfinding. The
  nearest 40 within 140 m of the player or the camera are people of the world (civilians, render/enemies.js); the cars
  are the city's sedan, drawn by render/transit.js (moving and parked). The service's log says how many got off and on
  at an arrival (`off`, `on`).

## Seen from afar: the camera, the load and the frame (FEAT-318, WP-REGION2)

**The mouse camera.** In Play (not walking) the place the camera *looks at* (the orbit's target) becomes the one that
runs (main.js updatePlaces, render/places.js placeNear), not the one it hangs over. The region's start camera stands
90 m over the country beside the airport, Fantasy's beside the village over the great forest's edge: by the camera's
place the neighbour took over at once (and from high up every 0.4 s, as each place's box was about as near), and the
switch put the orbit's point along the view at the depth of the new place's middle, a metre ahead of the camera when
that middle was behind it: the mouse then turned the view about the camera, zoomed by centimetres and panned by
millimetres. Now a place taking over moves the camera and its orbit point together into its frame
(render/farView.js `keptView`), and in a world seen from afar (its group listed in src/files/rules/farView.json
`groups`: the region) the place looked at takes over only with the camera within `switchNear` m of it and the place
built (else it is built first). This holds for every world of places (the lake house, Fantasy).

**The load.** Measured in node (each place's world built, ms, one run on the laptop): Port City 1022, Eastgate 678,
Saltmere 581, each airport ~450–550, the country 190–320, the coasts 140–175: ~5.2 s for the 13 places, each built
ahead at the start because a place a kilometre wide is large on the screen from anywhere. Then each was drawn, till its
scenery came in, as its stand-in's voxel columns (render/proxies.js: an airport ~440 000 instances, ~2.4 M in all,
~28 M triangles). Now a place of a far group is built ahead only with the camera within `buildNear` m of its box (let
go beyond `dropFar`), the nearest first; from the start view three are (the country under the camera, Port City and
its coast), the other nine are their **far rung** only. `fire.loadTimes` in the browser has the page's phases.

**The far rung** (render/farView.js `farRung`, render/proxies.js `farMesh`): one instanced mesh of boxes a place: its
ground a plate at its land (a coast its land strip and the sea's colour beyond it), a city's buildings as boxes their
height in their walls' colours (cityRules.json `walls`, by seed) with a darker roof band. A built place of the group
is drawn so too while its scenery is not shown (never as columns). From the start view the nine far places are 9 draws
and ~4 600 triangles. A place whose proxy carries a heightfield (`proxy.field`: an island group's places,
[islands-from-place.md](islands-from-place.md#the-far-land-and-the-sea-bed-wp-islands2)) has it as its ground instead of
the plate: one mesh more in its cover's colours, and a plate of the sea's colour just under the sea's level. A place
whose proxy carries houses (`proxy.houses`: an island group's settlements and towns,
[islands-from-place.md](islands-from-place.md#the-far-houses-the-holes-and-the-house-files-wp-islands3)) has their walls
among its boxes and their gabled roofs as one instanced mesh more (8 triangles a roof).

**Far vehicles and boards** (render/transit.js, `vehicles` in the rules): a train farther than `modelFar` m is a plain
body (one instanced mesh for all) instead of its cars' models; a station's departure board farther than `boardFar` m
is neither made nor painted. The flights far off were already icons (render/airports.js); the travellers only the
nearest 40 within 140 m; a far city's people and cars are not run (its place is not built).

**The budget** (farView.json `budget`, [costs and limits](../rendering/costs-and-limits.md#the-view-from-afar)): the
frame from afar at medium at most 600 draws and 3 M triangles on the Radeon 780M (with the shadow pass); F3 shows them.

## Tests

`test/region.test.js`: the scene loads from its file (the cities baked with their buildings' files and insides, the
airports converted, one airway with the three airports); every line's stations on the routes and the rail and road ways
along the network; a station the same in two places' frames; the timetable run three hours (a flight Port City →
Saltmere taking off and landing, R1 both ways, the coach, the ferry, on time); the travellers by car, bus and train
reaching a gate and boarding, the arrivals off, cars parked on the tower's decks and driven out; a place built with
every place's stations in its service and its travellers people of the world; a city of it alive (in a simulated
minute its residents and cars on their way, the service's buses and trains out; the clock set back two days, everyone's
day made again from then: src/world/life/life.js `activityAt`, before which they all kept the old plan's first activity).
`test/farView.test.js` (FEAT-318): from the region's and Fantasy's start views no other place takes over and a place
taking over keeps the orbit; the region's start view builds three places, the rest their far rung, one draw each,
within the budget. `test/timePane.test.js` (FEAT-301): jumping to a flight two hours on starts it.
`test/regionCarry.test.js` (WP-REGION2): a service carried from Port City Airport into Port City with a flight in the
air, and from Eastgate into Saltmere's coast with one landing: the same vehicles on the same trips, in step for twenty
minutes, a vehicle crossing from one place into another on the trip it had, the same departures and arrivals; the
airport's own service let go (none doubled), its travellers at their gate still queued and boarding; the places' land
and sea heights, a vehicle beside on the other place's ground (built and near, or its land's height), plain and hidden
by distance.

## Limits

- The service is carried into the place that takes over, not shared: a neighbour running near steps a service of its
  own (not drawn), and a place you come back to after a jump of the clock begins its own from the clock again.
- A link's piece in a city is a record only: the road or track is not drawn over the city's own streets there (it
  meets them at the edge; later). The Saltmere Line runs round Eastgate's north by its airport's rail link: there is no through
  station; trains turn at a junction as a point (no turning radius; the junctions' shapes later).
- The travellers walk straight from point to point inside the terminal (their paths later) (through its walls' corners where a straight
  line crosses one), take the lift as a jump between decks, and are not the service's own passengers' count (18 of a
  flight's, not all); the shops and the food court have no one of their own working there; the travellers' cars do not
  meet the road traffic. The parking tower's bays are laid out by the rules (two rows a deck), not its file's.
- The countryside and the coast are plain (grass, a beach, the sea): no fields, villages or ferry terminal building;
  the harbours are a stop on the quay, not a port of their own.
- The new building files (Saltmere's) have no pictures yet (the integrator's bake).
