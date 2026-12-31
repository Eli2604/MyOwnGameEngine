# The railway: trains between the Port city and Eastgate

The Port city world's double-track electric line with its trains running: a clock-face service both ways,
units with their dynamics, fixed-block signals, the level crossing's barriers and the lane's cars, doors,
people boarding and riding (travellers and the cities' commuters), you on board as on a moving platform or
at the controls in the cab, and the world changing place with the train you ride. The line, stations and
cars as built, and their walk bodies, are in
[The world](../world/port-city.md#the-railway-the-port-city-to-eastgate).
Main files: `src/world/transport/rail/line.js` (tracks per place, chained; stations, signals, the level crossing, the
crossovers: the scene's `railways.portLine`, read from its copy railLine.json through `src/files/railLines.js`, FEAT-205 (c)), `src/world/transport/rail/route.js`, `src/vehicles/train/dynamics.js`, `src/world/transport/rail/trains.js` (`attachRail`,
`stepRail`; the service `railService()` on `world.rail`), `src/world/transport/rail/timetable.js`, `src/world/transport/rail/riders.js`,
`src/vehicles/train/aboard.js`, `src/vehicles/train/trainData.js`, `player/trainRide.js`; models and drawing `library/models/railStation.json and the railway's other model files`,
`render/rail.js`, `render/railTrain.js`, `render/trains.js`.

## Routes (src/world/transport/rail/route.js)

- Both stations are termini with a **scissors crossover** in the throat (`line.js`): X, the arrivals'
  diagonal, from the track in from the line onto the other one; Y, the departures', from the other platform
  road (run against its track's direction) onto the track out. A train comes in at either platform
  (straight on along its own track, or over X) and leaves from the one it came in at, the other way (its
  driver walks to the other cab: the last car is the first): from the platform of the track out straight
  along it, from the other back along its platform road (its starter facing that way: a signal's `dir` −1)
  and over Y. The two diagonals cross in the middle: one piece of track for the blocks.
- Each unit has its platform at both ends (`timetable.js PLATFORM`: unit 1 platform 2, unit 2 platform 1),
  so a station's departures alternate between its two platforms. Four routes, `east2`, `east1`, `west2`,
  `west1`, each one distance x from its departure platform's buffer stop, e.g. `east2`: A@city → A@railway →
  A@city2 straight on to Eastgate's platform 2; `east1`: B@city back from its buffers → Y@city → A@city →
  A@railway → A@city2 → X@city2 → B@city2 back to its buffers. 930–931 m each: the city 0–165, the railway
  165–765, the other city 765–930. `routeAt(route, x)` gives the track and s, the point, the way of travel
  and its grade. A train in at a platform (its head at `arr` ≈ 923 on one route) stands at `dep` = 68.5 on
  the next one out of it: its far end 2 m short of the platform's buffer end, 61.5 m (3 × 20.5) back.
- Along it, by x: the speed limits (the least of each track's ranges: 30 km/h along the platforms and over
  the crossovers, 40 in the cities, 60 near the railway's ends, 100 on the line), the signals facing its
  way (a starter, the crossing's signal, the block signal half way, the home before the far throat), their
  blocks (from each signal to the next, the last to the buffers: pieces of track `{ track, lo, hi }`), the
  crossing, the places.

## Dynamics and the driver (src/vehicles/train/dynamics.js)

- The unit: a 3-car EMU, 132 t empty (+75 kg a passenger), a rotating-mass factor of 1.06. Traction:
  150 kN up to the base speed of 20 m/s (≈ 1 m/s² on the level), constant power beyond it (3 MW: the force
  falling as 1/v; 0.6 m/s² at 27 m/s). Davis resistance R = 2200 + 32 v + 6.5 v² N (8 kN at 100 km/h). The
  grade: m g · grade. The brake: a deceleration asked of it, the service brake up to 1.0 m/s², the
  emergency 1.5.
- The automatic driver plans to a braking curve below the service brake (0.75 m/s²): for each thing ahead
  (a lower limit starting, a red signal, the stop at the platform) the speed from which it can still come
  down to it, √(v_t² + 2 b d); it drives to the least of them and the limit it is in (held until its tail
  is out of a lower one), its effort changing at a jerk of 0.8 m/s³, and on the last approach brakes just
  as hard as it takes (v²/2d) to stop at the mark.
- The run alone on the line (`timetable.js runProfile`: the same driver and dynamics in 0.05 s steps):
  79.5 s from the Port city's platform to Eastgate's (79 s back), 84 km/h at most (the 100 km/h stretch is
  short), stopped 1 cm short of the mark.

## Signals (fixed block) and the level crossing (src/world/transport/rail/trains.js)

- A unit within 650 m of a signal asks for its block. It is given it (the signal clears) when no other unit
  stands on any of its pieces of track or holds a block sharing one (the crossover and the platform road in
  a throat are shared by two routes: an arrival waits at the home signal while the departure is still on
  them). A unit given no block stops 8 m short of the signal (its driver's braking curve); it lets each
  block go once its tail is past its end. The starters clear at the departure time with the doors shut and
  locked; the crossing's signals only with its barriers down. The aspects (`world.rail.aspects`: red;
  yellow when the next is at red for it; green) light the signals `render/rail.js` draws.
- The level crossing (the lane across both tracks in the railway place): its lights start flashing (4 s)
  and its barriers come down (6 s) when a unit comes within reach (its braking distance plus 16 s at its
  speed, at least 260 m; a unit about to leave a platform within 400 m of it: 15 s before), stay down while
  one is on it or coming, and lift (6 s) 4 s after the last one is past. `world.rail.crossings`: `down`
  0..1, `warning`.
- The lane's cars (the railway place's: a few, every 12–40 s, at 43 km/h): short of their stop line they
  stop there while the barriers are not up (and queue behind each other); one already past it when the
  lights start drives on and clears the crossing.

## The timetable and the boards (src/world/transport/rail/timetable.js)

- Its departures are a schedule of the one route and service model ([routes, stations and services](../world/transport.md)):
  `RAIL_SCHEDULES`, written as a line's schedules are (`world/transport/routes/schedule.js`), give `DAY_DEPS`; its slots
  (`depAt`, `slotAt`) and a unit's keeping to time at a terminus (`keepToTime`: at its slot, or its least dwell after
  it came in) are that model's. A railway drawn in the Terrain editor with stations and a line runs on the model's own
  service (`world/transport/routes/service.js`) instead.
- Departures from both termini at the same minutes: every 15 minutes 06:00–22:00, every 30 05:00–06:00 and
  22:00–00:30, none 01:00–05:00 (the units stabled at the platforms), by the world's clock (seconds since
  the year's first midnight, as the cities' life counts them). Two units: at each departure the one at the
  Port city leaves east and the one at Eastgate west; they pass on the line, and each turns round at the
  far end, waiting there, doors open, for its next departure. The scheduled run: the profile's time plus
  6 s of recovery, rounded up to the half minute (90 s).
- A unit held (a red, the barriers not yet down, the doors held, you at its controls) is late; its delay
  carries on to its next departure, which is no sooner than 45 s (`DWELL_MIN`) after it came in.
  `schedulePos(k, t, delay)`: where the timetable has unit k at t (the profile shifted by its delay): its
  trip, route, x, v, phase (dwell, run, in).
- The departure boards (`trains.js board`; `world.rail.departures` for the stations' screens and the hall's
  board): the next trains, their platform, and live: Boarding, Doors closing, Departed, or the expected
  time when its unit is late (`expectedIn`: what is left of its run's profile from where it is, and the turn
  round). Worked out each second; `world.rail.boardsRev` is bumped only when what they show changes, and the
  screens (`render/rail.js`) redraw then and on the minute.

## In the place you are in, and in the others

- One service for the world (like a city kept going), attached to every place of the Port city world
  (`sim/createSimulation.js`: `world.rail`) and stepped by whichever is running (`sim/simulation.js
  stepRail`, before the city's life). Its clock: the world's when that runs, else on by the steps; the
  cities' life follows it (`src/world/life/life.js stepCity`), so a city you come back to has its people where
  their plans have them by then.
- A unit whose way (from its tail to 520 m past its head: it must see the signals in time) is not in the
  place you are in is where the timetable has it: pure arithmetic, no physics, no signals. In the place (or
  coming into it) its dynamics run, its automatic driver (or you) at the controls. Leaving the place it goes
  back to the timetable, its delay how far behind its profile it then is.
- Each car's pose: its middle between its bogies (±7 m) on the route, turned to the track there (the
  crossovers' S curves), tipped to its grade; turned round (`u.flip`) after each trip, the physical cars
  keeping their frames (you stay in yours).
- In the world (`src/vehicles/train/aboard.js`): each car near the place is a walk body (`trainData.js carColliders`:
  its floor level with the platforms, walls, door leaves left out on the platform's side while open, seats,
  the cab's desk and partition) and its seats are `world.seats`; the same objects from step to step and
  place to place, moved with the car. `render/trains.js` draws each unit near the place with the EMU's
  model, its doors as they are, its destination on the cab's display; and the lane's cars.

## Doors, people boarding and riding (src/world/transport/rail/riders.js)

- At the platform the doors open on the platform's side (from the platform's side of its track and the
  car's yaw) 2 s after the stop; the chime 18 s before the departure; they shut over 2.5 s from 12 s before
  it, and are locked shut while the unit moves (no traction with a door open).
- Travellers for each departure (2–4 by day, 6–10 in the rush hours, 1–2 late) arrive at the station's
  entrance 2–7 minutes before it, go through the hall to the platform their train leaves from (to platform
  2 up the footbridge, over the tracks and down), to a spot by where a door of the train will be (the
  trains stop at their mark: their doors are known), and wait. When a unit stands with its doors open they
  go to the nearest door, in, along the car to a free seat (every seat taken before anyone stands), else a
  place to stand in a vestibule or the aisle; they ride in the car's frame; at the other end, once the doors
  open, out of the nearest door, along the platform and out of the station. Their places are a function of
  the clock and the train; the near ones (within 70 m, at most 40) are people of the world
  (`world.enemies` civilians: walking, standing, sitting).
- The cities' commuters (`src/world/life/life.js`, a city on the railway: `railCity`): about one in twelve of
  the office workers works in the other city (`r.job.away`). Their day: up, breakfast, to the station's
  entrance on the north street, by train (`railTrip`: the travellers' way), work there (away: out of this
  city's sight), back by train in the evening and home from the station. In the Port city 15 of 300
  residents commute to Eastgate.

## You on the train (player/trainRide.js)

- No firefighter's kit in the Port city's places (the scene's `walkKit`: `'civilian'`; `player/walk.js
  civilian`): no breathing set, mask or helmet lamp, and the HUD is a passenger's readout
  (`trainRide.js riderReadout`): on a train its number and destination, its speed, the next stop with its
  platform and when it is expected in; at a platform, when it leaves; your health only when you are hurt.
  The firefighter's HUD (air, gas, visibility, the hose) shows only where he wears the kit.
- **Riding**: a car is a moving platform. Standing in one, where you are in it is kept in its own frame
  from frame to frame (`rideBody`, `noteBody`): you go and turn with it; you walk about in it (its walls,
  seats and doors stop you), sit on a seat (**E**), look out of its windows.
- **Boarding**: walk in through an open door (level: the platform is the car's floor), or **E** at one (in
  to the vestibule; E inside by it: out onto the platform).
- **The cab**: **E** at the driver's seat of the leading cab of a unit in the place you are in, and you
  drive it: **W/S** (↑/↓) the one lever (power up, brake down, coasting round the middle), **Space** the
  emergency brake. The desk's display: speed, limit, lever, the next signal and its aspect, the doors, the
  time to departure. The train protection is not yours: coming up to a red too fast to stop within its
  overlap, or past one, the emergency brake (TPWS); over the limit by 10 % the brake; the vigilance: no
  control touched for 60 s, its alarm, 5 s more, the emergency brake. Full brake at a stand resets it.
  **E** again: back to the automatic driver.
- **Into the next place**: when the car you are in runs out of the place you are in, the world changes
  place with it (`main.js followTrain`: `activateZone`, the service attached there): the car's body the same
  object, now in the new place's frame, you where you were in it; the place ahead is built in the
  background (`sim/prebuild.js`) before the train gets there. The boards are the service's wherever you
  are.

## Cost and tests

- The service's step (node, 1/30 s steps over six minutes round a departure, including the world's lists,
  the signals' aspects, the boards and the near riders): ~35 µs on average in the Port city (one unit under
  its dynamics, the other by the timetable), ~22 µs in the railway place (both under their dynamics); by
  the timetable alone ~25 µs. 0.5 ms is the test's bound.
- `test/railTrains.test.js` (traction and resistance, the timetable, a run on time stopped within ±0.5 m,
  doors, blocks, the crossing and the lane's cars, timetable-only units, the board's live delay, the cost),
  `test/railRiders.test.js` (boarding and seating, a commuter's day, you riding into the next place, driving
  from the cab and the protection at a red).

## Limits

- Only two units and one line (the Port city to Eastgate).
- Away from the place you are in, a unit is pure timetable arithmetic: no physics, no signals there.
- The commuters' work in the other city is out of sight (not simulated there).
- The train protection cannot be switched off; you cannot drive from the trailing cab.

## History

[PLAN3 BD](../../plans/history/plan3-ba-bz.md#phase-bd--the-railway-trains-between-the-port-city-and-eastgate)
