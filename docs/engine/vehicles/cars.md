# Cars: driving, the road and the weather, the SUV, two wheels, tyres

Every road vehicle you or an AI drives: the plain cars, jeeps, vans and trucks on an axle model, the
luxury SUV on its per-wheel dynamics, the motorcycle and the bicycle on their own balance model, and the
one tyre model all of them read. The road's grip, ice and wind, the exhaust and the car in winter, and the
shaped bodies drawn over the voxels are here too.
Main files: `player/carDrive.js`, `sim/carPhysics.js`, `sim/cars.js`, `sim/carBody.js`, `ai/carDriver.js`,
`render/cars.js`, `sim/groundContact.js`, `sim/roadIce.js`, `sim/carWind.js`, `sim/exhaust.js`,
`sim/carWinter.js`, `sim/carShape.js`, `public/library/models/suv.json`, `sim/suvDynamics.js`, `sim/suvParts.js`,
`physics/suspension.js`, `public/library/models/motorcycle.json`, `sim/bikeDynamics.js`, `rig/motorcycleMesh.js`,
`sim/tyres.js`, `render/tyres.js`.

## Driving a car

Every `car` object (the street's cars, the military base's jeep and trucks) can be driven. Walk up to a
front door and press **E** (`player/carDrive.js`): you take the driver's seat and turn the key.

| Key | Does |
|---|---|
| **W/S** | on / brake (an automatic: S held at a standstill puts it in reverse, then S drives and W brakes) |
| **A/D** | steer |
| **Space** | handbrake |
| **H** | horn |
| **R** | engine off / on |
| **mouse** | look round |
| **E** | get out once it is slow |
| **N** | the wipers in turn: auto (by the rain), off, intermittent, slow, fast ([the wipers](#the-wipers-feat-356)) |
| **T** | one wipe; held: the washer and three wipes |

Chase camera; the HUD shows speed, gear, revs and fuel, and what a crash left it (the engine dead and why,
a wheel bent or broken, the radiator holed, the top speed left: see
[people-in-vehicles.md](people-in-vehicles.md#a-crash-and-what-it-does-to-the-car)). The mirrors and
their keys are in [people-in-vehicles.md](people-in-vehicles.md#the-mirrors).

- **Dynamics** (`sim/carPhysics.js`, pure): an engine torque curve (petrol for a car, diesel for the jeep
  and trucks) with an idle governor, a rev limiter, engine braking and stalling; an automatic gearbox (a
  slipping clutch from rest, shifts later the harder you press); the driven rear wheels' spin integrated
  against the tyre's force (slip ratio: wheelspin, locked wheels), lateral tyre forces from the slip
  angles (a bicycle model: understeer at speed), all in the friction circle of the surface's grip; brakes
  (front-biased, they lock and skid), rolling resistance, air drag, load transfer between the axles, the
  slope. A hatchback does 0–100 km/h in ~10 s and ~190 km/h. Fuel is burnt from its power (~250 g/kWh)
  plus idle flow.
- **In the world** (`sim/cars.js`): the ground under each wheel is the top of the voxels there (steps of
  a coarse grid smoothed into ramps), its grip from its material. The body stops on solid voxels above its
  ground clearance (an impact: damage; `sim/impact.js` crushes what it hits and makes the sound); cars
  push each other (momentum along the normal); a man in the way is knocked down at speed, stopped for when
  slow. Its **voxels move with it** (`sim/carBody.js`): taken out of the grid and put back at its pose
  with all their state, so a burning car keeps burning as it drives (and its fuel tank stays a sealed
  vessel). The engine dies when its bay has burnt or the car is wrecked; the fuel left is what the tank's
  petrol voxels hold. On the move its voxels are hidden and `render/cars.js` draws it, wheels turning and
  steering, body on its springs.
- **AI drivers** (`ai/carDriver.js`): `driveTo(car, target, { speed })` plans a route over the ground (A*
  on 1 m cells: roads cost less; walls, trees and steps over ~0.6 m are out; a cell's surface is the
  lowest with headroom over it, but a road deck open to the sky over ground that is no road, a bridge
  over a gully, is the deck; grass from the floor up is ground, growth over other ground is driven
  through). Water is driven on its bed up to the depth the vehicle wades (`wadeDepth`: tank 1.2 m, truck
  0.75, jeep or SUV 0.5, car 0.3, bike 0.25), costing more the deeper; deeper water within half its width
  is out. It follows the route by pure pursuit, slows for bends, stops for what is ahead (another car by
  its box turned to its way), steers round cars and men just off its line, and backs out when stuck (not
  under power down a hill: it lets back down on the brakes; a tank backs straight on its brake and slows
  to pivot on its tracks when facing well off its way). Past the end of a route that stops short of its
  target it plans again, then gives the leg up rather than turning at full lock. A squad falling back to
  a car, or mounting up to back up a team that called, is driven by the man at its wheel (`ai/vehicles.js`
  car adapter: seats with their weight).
- **Sound** (`audio/carSound.js`, `audio/carVoices.js`): the engine at its firing frequency
  (rpm / 60 × cylinders / 2), louder and brighter under load, the intake, a diesel's rattle, the starter,
  gear shifts; the tyres' roll and squeal from their slip, scrub off the road; the wind; the brakes; the
  horn; crashes; for every car, with distance and Doppler shift.

### The road, the weather and the wind

(`sim/groundContact.js`, `sim/roadIce.js`, `sim/carWind.js`, `ai/carDriver.js roadSense`.) Try it:
`?scenario=winterPass` (a mountain road at +0.5 °C, black ice on a bridge, slush on a 14 % hill, a gusty
11 m/s side wind; yours on chains at the start).

- **Grip by surface** (`sim/groundContact.js`): μ per material (tarmac 1.0; laid stone 0.85, wet 0.5;
  tiles 0.7, wet 0.35; gravel, soil, turf, mud, sand, ash; snow by depth, packed into tracks; slush 0.3,
  heavy and planing above ~40 km/h; hoar frost 0.3; black ice and glaze 0.1, wet 0.05; lake ice), a wet
  surface and a water film (aquaplaning), sinkage and rolling resistance, ruts.
- **What the wheels and tracks leave**: every vehicle's ruts, tread marks, berms, braking bumps, a tank's
  grousers and its pivot turns' torn ground, and the dust and roost they raise go through the one field of
  marks (`sim/groundMarks.js`) and the one dust volume (`sim/groundDust.js`); no vehicle needs code of its
  own. A tread other than its kind's is `spec.tread` (`'grouser'`, `'knobby'`, `'bicycle'`,
  `'allTerrain'`, `'road'`). See
  [performance-and-rendering.md](../rendering/ground-marks-and-dust.md).
- **Tyre kinds** (`params.tyres`): all-season, summer (worse on snow and ice and in the cold), winter
  (×1.35 on snow, ×1.3 on ice), snow chains (×1.9 snow, ×2.6 ice, ×0.8 on a dry road; an AI keeps under
  50 km/h). `params.mass` and `params.cargo` load vans and trucks. (Pressure and holes: [Tyres](#tyres).)
- **Split μ**: each axle's force is shared by its wheels' grip near the limit: braking with one side on
  ice yaws the car (a spin without a correction; no ABS); an open differential gives the torque the
  slipping wheel can take (traction control brakes it).
- **Road ice** (`sim/roadIce.js`): per column open to the sky, its top's temperature (air, clear sky,
  sun, the ground's warmth; a bridge deck has air under it and cools further and faster) and its water
  (rain, melt, `weather.roadWet`): black ice where that freezes, freezing rain's glaze
  (`weather.freezingRain`), hoar frost under the dew point; it melts and dries. Lying snow is the snow
  field's (`sim/snow.js`); thawing under the wheels it turns to slush.
  - **Drawn** (`render/roadIce.js`, a hook at the end of the world surface's `pbrMain`, `render/pbr.js`):
    a float texture of the field (water, ice, a glaze's sign, frost × its edge weight, the top's height)
    read on the up-facing surface at the column's top. Wet: ~0.45 of the dry albedo, a little richer,
    roughness 0.09, the texture's relief mostly filled (on medium and up water stands in the hollows).
    Black ice: ~0.65 albedo, bluish, roughness 0.03, a near-mirror at a slant. A freezing rain's glaze is
    paler; hoar frost is white crystals on the high points, most by the verges and parapets. A flat top
    more than 2.5 m over a gully floor (a bridge deck) is laid as asphalt (`library/models/wall.json topFinish`).
    Copied over ≤ 4 times a second; one texture fetch a fragment. By tier (`render/quality.js roadIce`):
    1 tints and gloss (low, lowest), 2 pools, crystals and a ragged edge, 3 the frost's glints (ultra).
- **Uphill**: the engine's torque through the gears against the slope: a car slows on 12 %; a truck with
  7 t on crawls in first gear (with 18 t its diesel cannot hold the winter pass's 14 % hill from a crawl).
  On an icy hill nothing but chains gets up: the wheels spin, it slides back; the driver gives it a
  moment's more throttle, then brakes and holds it straight, tries again, and after two goes lets it back
  down on the brakes for a run at it (`ai/carDriver.js`). Braking down an icy 6 % grade takes > 1.8× the
  flat distance. Coarse terraces (voxels > 0.2 m) are driven as the slope they are (`sim/cars.js
  smoothGround`): on the ground drawn as a ramp (earth, sand, grass; a terrain's paving and asphalt:
  `sim/groundRamp.js`) each column's height is its top on its terrace's ramp, edge to edge, as
  `render/mesher.js` draws it (a road up a hill of 0.25 m voxels is driven on the slope it is drawn as, not on
  its steps: FEAT-48); elsewhere the mean of the 5 × 5 columns of the same slope round it.
- **The wind on the car** (`sim/carWind.js` → `carPhysics aeroForces`; `physics/carCore.js` applies it at
  the centre of pressure): the weather's wind at the side's height (sheltered under a roof) with gusts of
  its own; drag from the relative wind, a side force (a car's centre of pressure ahead of the middle: the
  nose pushed downwind; a box van's near it), a rolling moment (a 30 m/s gust tips an empty box van at
  72 km/h), a little lift. `c.wind` and `c.ground` (the worst wheel's label; each wheel's kind, μ, grip,
  black ice, bridge; the grade; the tyres) say what the car is on.
- **Drivers** (`ai/carDriver.js roadSense`): they see the grip (snow, slush, frost, a glaze, a wet road),
  not black ice until it bites (then slower for 30 s); ~6 + 30·μ m/s on it; bends and braking by μ, slower
  down a slippery slope and in a side wind, the wheel held into it. The city's traffic
  (`world/transport/routes/traffic.js roadCondition`) slows, spaces out and is nudged across its lane by strong gusts.

### Exhaust and the car in winter

(`sim/exhaust.js`, `sim/carWinter.js`, `render/carWinter.js`; the garage: library `buildings/garage`,
`models/buildingFile.js`.) Try it: `?scenario=winterMorning` (a yard after a night at −7 °C).

- **The driver who walks to his car** (`crewBoard: 'walk in'`, `sim/occupants.js`): placed on the ground a
  few metres off his door and kept on it as he walks and works round the car (`feetOnGround`: the top of
  the ground under him). Whether he clears the glass is decided once the car's winter state exists.
  Test: `test/carWinter.test.js`.
- **Exhaust**: every running engine (cars, the SUV, vans, trucks, a hybrid's engine; not an EV) puts its
  exhaust into the air grid at its tailpipe each heat step: heat, water (more from a cold engine), a
  diesel's soot by its load and on a rev, its oxygen used. It drifts with the air and fills a closed
  garage. The coolant warms idling and driving (`c.engineT`). The plume shows by the gas's mixing line with
  the air (as breath does): thick white in a frost, next to nothing on a mild dry day, lingering in damp.
  The mixing line is taken in vapour pressure (by moles), at the gas's temperature at the pipe's mouth
  (`mouthRise`: what is over ~60 K above the air is lost along the cold pipe). Puffs are soft gaussian
  sprites, wide and faint, density mottled, overlapping into one plume; they ride the wind, curl and thin;
  a wind mixes them away sooner (a puff's life ÷ (1 + wind/4)), each puff emitted within a tenth of a
  second of the pipe, the vapour lit at least as brightly as the sky. Snow under a tailpipe melts.
- **The car in winter**: each pane a grid of cells (temperature, frost, glaze, snow, a wet film with its
  antifreeze, mist inside), the cabin's air, snow on the roof, bonnet and boot, rime on the paint. A clear
  freezing night frosts it, snow lies on it parked, breath mists it inside. A car standing in a snowy scene
  starts under the night's snow: the weather's lying snow (`snowCover`), else the snow on the ground round
  it (`groundSnowNear`: a terrain's snowfields 2–8 m off; its own spot may be a cleared lay-by), half of
  it, at most 12 cm (not a car already driving its lap); falling and blown snow add to it.
- **Clearing it**: the heater off the coolant (a cold engine blows cold) clears the screen from the vents
  up (its thermostat holds the cabin at its set point, 21 °C or `params.cabinT`, blending in fresh air, 8 °C
  warmer until the screen is clear); the heated rear window in lines; the wipers and the washer (winter fluid
  dissolves frost, plain water glazes: [the wipers](#the-wipers-feat-356)); a scraper's ragged patch; warm water poured melts, then glazes
  over; roof snow slides forward onto the screen on a hard stop, off a warmed roof, or blows off at speed.
- **Driving half blind** (`sightOf`): an AI driver sees obstacles later, creeps, or waits up to 90 s for
  the heater; a man walking up to a frosted car starts it with the heater on, brushes the snow off and
  scrapes his glass (clip `scrapeGlass`) before he drives (`params.clearGlass` `'none'`: he does not).
- **Shaped bodies** (`sim/carShape.js`, `render/carShape.js`): every plain car of `world.cars` is drawn as
  a lofted body over its hidden voxels (sedan, SUV, van or truck by its size: bonnet, raked screen,
  glasshouse with A, B and C pillars and a roof panel with drip rails, wheel arches, lamps, grille,
  mirrors, the seats and dash through the glass, clear-coated paint), dented where its voxels are gone,
  its paint burnt as they char. Each family is drawn from its library object (FEAT-200:
  `vehicles/road/sedan`, `vehicles/road/suv`, `vehicles/road/van`, `vehicles/road/truck`;
  `public/examples/rigs/shaped-cars.rig.json`), fitted to the car's size along its family's lines
  (`sim/carShape.js shapeFor` at the file's size and at the car's: each line moved where it is, stretched
  between), so the winter's sheets, the windscreen that cracks and the seats lie on it as on the sim's
  shape; the wheels keep their size at the axles. The tiers' bodies (`carBody` 2, 1, 0) are the file's
  levels; the paint's look (clear coat, vertex colours) is the file's, the rime patch and the char's base
  colours `render/carShape.js`'s. When bodies are rebuilt at another tier (`render/cars.js setQuality`) a
  never-moved car's voxels are hidden again (`test/carWinter.test.js`).
  - The frost is fern frost grown from scratches and specks (`render/frostCrystals.js`); snow lies as
    cushions on its lines (roof, bonnet sloping to its nose, boot; deepest in the middle, rounded off to
    nothing at the edges, ragged where it thins), lit as the ground's snow is (a standard material, its
    shape raised on the CPU when the depth changes by a millimetre).
  - Its nooks (FEAT-362, AAA-16 (5)): a cushion in the cowl at the windscreen's foot (the snow it caught and
    the wipers' pile at park) and one packed in each wheel arch of a shaped car (by driving through snow):
    [snow up close](../weather/snow-ice-and-hail.md#snow-that-holds-up-close-feat-362).
  - Snow blown at a parked car (`sim/snowDrift.js`) partly lies on it, at most `DRIFT.carMax` (6 cm: the
    wind scours a roof), the rest drifts against its side; a car driving packs its tracks.
  - Tiers: `frostRes`, `frostTex`, `carSnowSeg`, `plume`, `carBody`.

### The wipers (FEAT-356)

Each car's wipers are rigged parts of its body (`sim/carWipers.js`): arms and blades on pivots on the scuttle under
the windscreen, parked low along the glass's foot, and a rear wiper where the body has one (the SUV's upright
tailgate, the van's rear door; not a saloon's raked rear window or a truck's cab). Where they pivot, how long the
arm and the blade are (shares of the pane's height, so they fit the car's size), how far each sweeps, which way it
parks and whether the two arms work in **tandem** (side by side, parked the same way: the sedan, the SUV, the van) or
**opposed** (from the two ends, parked towards each other: the truck) are each family's `wipers` in
`public/examples/rigs/shaped-cars.rig.json`; how they run is `src/files/rules/wipers.json`.

- **The motion**: a real wiper's, from park up through its sweep eased like the crank that drives it (fastest
  mid-sweep), a short pause at the top, back down, a pause at park; the two arms on the one motor at the same share
  of their sweeps. Intermittent waits longer at park, the longer the lighter the rain. Switched off mid-sweep a
  blade finishes its sweep and parks; with the ignition off (and no one at the wheel) auto parks them.
- **The setting** (`c.wipers.set`, a scene's car `params.wipers`): **auto** (the default) by the rain on the
  glass as a rain sensor sees it (the rain's rate, × (1 + speed / 8 m/s): driving into it; snow counts double):
  off when dry, intermittent from 0.15 mm/h, slow from 2.5, fast from 7.5, a setting down only below 0.7 × its
  threshold and none sooner than 3 s after the last change; a splash or spray on a screen it was not wiping
  (`splashGlass`) gets one sweep. Or manual: **off**, **int**, **slow**, **fast**; **once** sweeps once and goes
  back. The washer (`washer`) sprays and sweeps three times. The rear wiper (`params.rearWiper`): auto (every
  6 s while the front ones run), off, on. The driver switches them with N and T
  ([Driving a car](#driving-a-car)); an agent with the assistant's `setWipers` (a car by its name or id, the one
  driven by default, else every car); a film with `drive { wipers }` (true, false or a setting).
- **What they clear**: run in the rain (or with snow, frost or water on the glass) a car gets its glass's state
  ([the car in winter](#exhaust-and-the-car-in-winter)): the rain wets its panes (more on the windscreen at speed).
  A blade crossing a cell of the windscreen's grid leaves a third of its water film, smears soft frost and glaze
  and barely touches hard frost, and pushes its snow along to the end of its sweep, where it piles (past the top
  of its sweep; along the foot, which the parked blade rides over); snow over 3 cm deep on average stalls them.
  Behind a blade the glass is clear: each cell's `wipe` is 1 just wiped and falls back to 0 as the rain beads it
  again (in about 6 s / the rain's mm/h); the drops drawn on the glass (`render/glassRain.js`) are left off
  where it is high (a car's glass has its own material and a small mask of those cells: `setWipeMask`).
- **Drawn**: an arm and a blade per wiper on its pivot (`car:wiper:<id>`, `render/carShape.js
  poseShapedWipers`), parked or sweeping, on every shaped body but at the lowest tier (`carBody` 0); the SUV of
  parts' while they run (`render/carWinter.js`).
- **winterMorning**: the driver still clears his glass by hand; once he is in at the wheel the wipers sweep once
  for what the scraper left.

## The luxury SUV (public/library/models/suv.json, sim/suvDynamics.js)

Scenario **Test track** (`suvTrack`): a large luxury all-wheel-drive SUV (~4.93 m, 2.1 t, a turbo V6 of
~250 kW, an 8-speed automatic, air suspension; an original vehicle). Drive it like the other cars. It runs
on its own per-wheel dynamics (the other cars keep their axle model). Its empty mass is its `mass` param;
0 (the editor's default, "by its size") means its own 2.1 t (`sim/suvDynamics.js suvSpec`). Its numbers are its rig
file's, public/examples/rigs/suv.rig.json's tuning (`body.*`, `susp.*`, `tyre.*`, `engine.*`, `torque.*`, `drive.*`;
[rig files](../editor/rig-files.md#tuning-a-kinds-numbers)): edited in the Rig workbench's Tuning, live.

- **Body and corners**: a sprung body with heave, pitch and roll on four unsprung corners (air springs for
  ~1.3 Hz, digressive dampers, bump and rebound stops, anti-roll bars, roll centres). It dives under
  braking, squats under power and rolls in a turn; on a block one corner up, the diagonal wheels unload.
- **Tyres**: a Magic Formula for each, with load sensitivity, combined slip and relaxation lengths (smooth
  at a standstill too). Each by its air ([Tyres](#tyres)): soft, it squashes more and its corner sits
  lower, with less grip and more drag; flat, its rim on the road; it pulls the car to its side.
- **Drivetrain**: a torque converter (multiplying from a stall, locked up once moving), an 8-speed
  automatic, the rear driven and the front through a clutch coupling that takes more as the rear slips,
  open differentials (a light wheel spins).
- **Aids**: ABS (each wheel held at the tyre's peak slip), traction control (the engine trimmed), ESP (the
  outer front braked when it oversteers, the inner rear when it pushes wide). Their thresholds and rates, the shift
  points, the converter's lock-up, the starter and the idle governor are suv.rig.json's tuning (abs, traction, esp,
  shift, converter, start, governor: [tuning](../editor/rig-files.md#tuning-a-kinds-numbers)), live in the Rig.
- **Figures**: 0–100 km/h in ~5.4 s, 100–0 km/h in ~38 m (ABS; locked wheels: further), ~0.95 g on a 40 m
  skid pad, understeering.
- **Wheels cast against the ground**: each wheel's circle against the ground ahead of and behind it: it
  rolls up a kerb (with a jolt), and a step higher than its axle is a wall.
- **Parts** (`sim/suvParts.js`): rounds go to the part they reach (a tyre holed goes down by its hole; the
  radiator leaks until the engine overheats and seizes; a door, the bonnet or the tailgate holed: its latch
  goes). A knock goes to the part there (`suvImpact`): below its strength a dent (its mesh pushed in), past
  it the part comes off and falls as a body of its own, the car lighter by it. A sprung door swings open in
  a turn and slams; flung against its stop, it tears off. The crumple zones (bumpers, bonnet, tailgate)
  take part of a blow. Crashes: [people-in-vehicles.md](people-in-vehicles.md#a-crash-and-what-it-does-to-the-car).
- **Jointed arms** (`physics/suspension.js`, in the shared engine: `armsOf(c)`, `c.susp`): per corner a
  lower and an upper control arm hinged to the chassis, the upright on a ball joint at each, a tie rod for
  its toe, and the spring and damper as a `SpringJoint` (the corner's rate and damping over the linkage's
  motion ratio, its preload the corner's weight). Stepped with the car at 120 Hz in the car's frame, its
  hub held at the corner's travel: the arms swing, the upright tilts (about −2° camber at 6 cm bump, +1.4°
  at 6 cm droop: the shorter upper arm), and its spring carries what the dynamics' corner carries (within
  1–2 %). Drawn: arms, uprights and springs under the body, each wheel on its hub with its camber. A hard
  blow on a wheel (12 % of it into its lower arm; past ~1200 N·s a substep on an arm joint) or a crash that
  broke the wheel snaps the arms: wheel and upright come off as a part of their own (`world.carParts`),
  what is left of the arms hangs, and the body's corner comes down on the ground and scrapes (it slows and
  pulls the car round).

## Two wheels: the motorcycle and the bicycle

`public/library/models/motorcycle.json` (its `kind`: motorcycle or bicycle; its side, its crew) is a vehicle of
`world.cars` (`sim/cars.js`, kind `'motorcycle'` / `'bicycle'`) on its own dynamics,
`sim/bikeDynamics.js`, drawn by `rig/motorcycleMesh.js` (`render/cars.js`).

### Riding it

- **The lean**: the bike is an inverted pendulum on its contact line, h·φ'' = g·sin φ + v²·κ·cos φ. Its
  rider balances it by steering: he wants the lean of the turn asked for (the bars' curvature; no more than
  he dares lean or the tyres grip) and steers the curvature that brings the roll there. Steady in a bend,
  tan φ = v²/(g·R); to lean into a turn the curvature is first the other way: counter-steer falls out of it.
- **Slow**: below ~1.2 m/s it cannot be balanced by steering (the bars' lock caps the curvature): the
  rider's foot goes down; parked it stands on its side stand; nobody holding it, it tips over.
- **Brakes** front and rear (the front most), the drive (a motorcycle's 48 kW over its speed, no more than
  the rear tyre grips; a bicycle rider's ~420 W, the cranks turning), drag, rolling resistance, the slope.
- **Wheelies** (Space held on the throttle: front up on the rear wheel, too far and it loops out), **hops**
  (a tap of Space) and **jumps**: on the ground it rises with the ground; where the ground falls away
  faster than it would fly on (a ramp's lip) it leaves it, flies and lands: hard or crooked, it goes down.
- **Falls**: too much lean, a low-side (a lean the ground cannot hold), a hard landing, a crash (what is
  ahead of the front wheel higher than a ramp: `collideBike`): the rider is thrown on at its speed
  (`sim/bikeDynamics.js throwOff`: `m.ejected`, `m.knock`, clip `bikeFall`; his figure a ragdoll
  meanwhile). A crew's rider gets up, walks back, picks it up and gets on again (`stepRiders`).
- **Skills** (`ai/skills.js` `'vehicles'`: cycling, cars, motorcycles, off road, stunts, shooting from the
  saddle; `ai/riding.js`): a man takes a drive seat only of what he has learnt (`mayDrive`, in
  `boardCar`); you may, unskilled, and it wobbles. With the stunt skill he runs at a bike and vaults on
  (`startVault` / `stepVault`); with `shootWhileRiding` he fires from it, rounds scattered by `rideSpread`
  (one hand, its speed, in the air: `ai/soldier.js aimPoint`).
- **You** (`player/bikeRide.js`): **E** by it, **W/S** throttle and brakes (S at a standstill: walk it back),
  **A/D** steer (it leans), **Space** hop (held: wheelie), **click** fires one-handed, **R** the engine,
  **E** off.
- **Showcase**: `?scenario=motocross` (a dirt track with kickers, a rider lapping it, a stunt rider vaulting
  onto a bicycle, a spare motorcycle for you).

### The rider on it

- **Clips** (`operator/rig.js bikeClipPose`): getting on (a leg over), riding (hands on the grips, which
  turn with the bars; the figure tilted with the bike), the foot down, pedalling, a wheelie, standing on
  the pegs (off road, in the air), the vault onto a moving bike, falling off, one-handed aim and fire.
  `riderAnim` picks the clip from what the bike does.
- **Seated with his legs at work**: the bike's own geometry (`BIKE_GEO`: the saddle's top, the steering
  head and its rake, the bars, the footpegs and the pillion's, a bicycle's crank) is what
  `rig/motorcycleMesh.js` draws and what the rider is put on. `riderPoints(c, s, A)` gives, in the bike's
  frame: his hip joints' middle `HIP_UP` (8 cm) over the saddle; his ankles with the balls of his feet on
  the pegs (or on the pedals where the crank has turned them: `pedalAt`); his wrists on the grips where the
  bars have turned (`gripAt`, about the raked steering axis); stopped, his left foot on the ground beside
  it (`groundFoot`; his hips slid over to it, off a bicycle's saddle onto its top tube; further for shorter
  legs, `sim/body.js`); the knees forward and out by the tank; a pillion's feet on his pegs, his hands at
  the rider's waist. Getting on and the vault weigh the saddle and pegs in as he comes over (`w`).
- **IK**: `render/riderIK.js riderIK` turns that into the figure's IK pose (`operator/rig.js setIKPose`:
  `seat` moves the clip's hips so his hip joints are there, the legs and arms solved to their points;
  `reach` leans him down to bars further than his arms go: `reachFor`, an enduro rider's attack position,
  most of it at the hips (`REACH_SHARE` 72 % hips), the back nearly straight and his head kept up looking
  ahead (`HEAD_UP`); up on the pegs his back bent ~34°). Done every frame for the world's riders
  (`render/enemies.js`) and for you and anyone `render/cars.js` draws. A target that jumps when the clip
  changes is eased there (`RIDE_EASE`, 12/s); a pedal going round is followed exactly; the hands stay on
  the grips in every clip. A rider within ~40 m is posed every frame (further: every other one, the bars
  turned between poses). The clips are baked onto the same points (legs solved to pegs and pedals: pose
  `lFT`/`rFT`), so the Rig's preview sits astride too. Getting off: the mount clip back, from the saddle
  down beside it on its left (`render/riderIK.js dismountPose`, `DISMOUNT_T`).
- **Stand-ins** (far off, or before the sculpted figures load: `render/crowdFigures.js` pose `astride`, the
  plain soldier) sit astride turned with it, knees bent forward either side, feet down by the pegs,
  pedalling in turn on a bicycle (`render/enemies.js bikeStandIn`).
- **The rider's kit on his bent back** (`operator/kitFollow.js`): the kit on the chest bone (the pack and
  all on it, the carbine across the back, a rifle put on the back, the flame trooper's tanks, the grenades
  on the carrier) and the long gun on the weapon bone while slung would swing off a back that folds
  between hips, spine and chest (`operator/rig.js trunk`). Every frame, after the pose is final, each such
  part is moved by the rigid motion that best puts it back on the skin: 32 of its own vertices (and its
  long axis' ends) are taken back to the rest figure and skinned as the torso's skin there is (same
  weights and bone matrices, a body's maps included), and the part is fitted by least squares (Horn's
  quaternion). The correction goes into the part's own matrix while it is on the bone it is worn from (its
  position, quaternion and scale untouched). Pack vertices to skin, 90th percentile / worst: on the bike
  7 / 11 cm (its bottom lifts off his seat as a real pack does), kneeling to aim 4 / 9, the mantle and
  climbing jump 7 / 10, prone and crawling under 1 cm; the slung rifle on the pack within 3.5 cm.
- Tests: `test/motorcycle.test.js`, `test/riders.test.js` (round the lap, over a kicker, stopped: hips on
  the saddle, feet on the pegs, hands on the grips within 3 cm; the cyclist's feet on the pedals; a tall
  and a short body; the stand-ins astride), `test/kitFollow.test.js` (looped clips start at a random time:
  the test seeds the random and samples each loop through).

### What they look like

`rig/motorcycleMesh.js` on `rig/bikeKit.js`, drawn from the library objects `vehicles/two-wheel/motorcycle`
and `vehicles/two-wheel/bicycle` (FEAT-200; rig file `public/examples/rigs/motorcycle.rig.json`: joints,
LOD, looks, objects). Built on `BIKE_GEO`, so the rider fits: the grips where `gripAt` has his hands, the
pegs and pedals (`pedalAt`) under his feet, the saddle's top at `seatTop` (the mesh's `points` say where;
the tests hold the drawn parts round them).

- **The motorcycle**: an air-cooled trail / enduro bike: a tubular steel frame (backbone, split down tubes
  cradling the engine, rails to the swingarm's pivot plates, subframe) with a weld bead at each joint; an
  upside-down fork (black outer tubes in orange triple clamps, gold inner tubes, axle lugs, guards); a
  box-section alloy swingarm and rear shock (coil spring, preload collar, piggyback); the engine
  (crankcases, clutch and ignition covers and bolts, finned barrel and head, plug, carburettor and its boot
  to the airbox, kick starter, gear lever, brake pedal); the header (bronze and blue near the port) to the
  silencer, a heat shield; a shaped tank and radiator shrouds (angular outline, a white band raked back, a
  dark pinstripe, the black scoop); the seat, side panels and number plates with digits, high front
  mudguard, tail, rear plate; knobbly tyres, 36 crossed spokes, hubs, wave discs and calipers; the chain
  round both sprockets; the bars with grips, levers, master cylinder, mirrors; the lamp in its mask.
- **The bicycle**: an aluminium hardtail: welded tubes, rigid fork, spoked wheels with a fine tread, disc
  brakes, the chainring on its spider and the cranks turning, pedals kept level, the chain over the
  nine-speed cassette and through the rear derailleur's jockey wheels, front derailleur, saddle on rails
  and post, flat bars with grips, levers and a shifter, cables, a bottle in its cage.
- **Cheap**: each moving group (frame, steering, each wheel, the cranks, each pedal, the side stand) is
  one merged geometry, and every part's look (painted plastic with clear coat, brushed and anodised alloy,
  chrome, rubber, the lamp's and tail light's glow, mud) is in its vertices (`color`, `aPbr`: roughness,
  metalness, mud, clear coat; `aEmit`). One material for every bike (`bikeMaterial`: one shader program),
  so a motorcycle is 5 draw calls and a bicycle 8, near or far. The shader lays the mud as splashes from a
  noise of the part's own position (it sticks to a turning wheel), more on the tyres and the lower parts
  (`aPbr.z`), matte and without metal or clear coat under it.
- **Level of detail**: a near build and a far one (no spokes, tread blocks, chain links or small parts,
  fewer sides: the file's second level), switched as the frame is drawn by the camera's distance
  (`BIKE_LOD`, from the rig file: 18 m at medium, 30 m on high and ultra; a long lens brings it nearer). By
  tier (`render/quality.js carBody`; `render/cars.js setQuality` rebuilds the bikes): lowest only the far
  build; medium and low the near build at the file's first level; high and ultra its full mesh and
  `MeshPhysicalMaterial`'s clear coat on the paint.
- Every two-wheeler drawn is this one: `render/cars.js` builds it for any car with `c.bk` (the motocross
  bikes, an agent's or a squad's motorbike: `ai/agents.js VEHICLE_TYPES.motorcycle`); the city's traffic
  has no two-wheelers.
- Tests: `test/bikeLook.test.js` (grips, pegs, pedals and saddle on `BIKE_GEO`; draw calls and vertices at
  medium; near and far; the looks in the vertices; `render/cars.js` at the tier).

## Tyres

Every wheel of a car, a truck, the SUV, a motorcycle and a bicycle has a tyre (`sim/tyres.js`): one model
that each vehicle's own dynamics reads (the axle model of `sim/carPhysics.js` and the springs of
`physics/carCore.js`, `sim/suvDynamics.js` per wheel, `sim/bikeDynamics.js`). A tank has none.

- **Its air**: a gauge pressure by kind (car 2.3 bar, SUV 2.5, truck 6.5, motorcycle 2.4, bicycle 3.5) in
  its volume (30, 40, 90, 12, 2.5 litres). A hole lets it out as an orifice: choked (sonic) while the
  pressure is over ~0.9 bar gauge, dP/dt = −198.6·A/V·P_abs, then subsonic (√(2ΔP·ρ)). A rifle round's two
  holes empty a car's tyre in ~4 s; a spike strip's hollow spike (one or two go in and break off, their
  3 mm bores open) in 10–30 s; a glass cut by its size, from seconds (a 20 cm shard's slash) to minutes; a
  nail (its shank in the hole) in ten minutes or more; a blowout at once. A bicycle's thin tube goes down
  several times sooner.
- **What the pressure does** (f = P / P0): the tyre's vertical stiffness is mostly its air (the carcass
  ~12 %): under the same load it squashes more and its corner sits lower (`drop`: the SUV's through its own
  tyre spring, a car's through its spring's gap on the core, a bike's through the ground under that wheel);
  at its sidewall's height the rim is on the road. Its grip (× 1 − 0.45(1 − f)², the rim's 0.32), its
  cornering stiffness (× 0.35 + 0.65√f) and its rolling resistance (+0.13(1 − f)², +0.1 on the rim)
  follow. One corner dragging is a yaw moment through each model's own forces (the SUV's per wheel; the
  axle model's difference of its two wheels' drag × half its track); a front one also turns the SUV's
  compliant steering on its scrub radius. A bike's front soft, it squirms (a weave under the rider), its
  grip is the worse tyre's (a lean the rim cannot hold washes it out).
- **Heat**: run soft at speed it flexes (its deflection over its own at full pressure) and heats; past its
  limit it blows out: at a third of its pressure and 130 km/h in under a minute; at 43 km/h it holds.
- **Run on the rim**: sparks off a hard road (`sparks`: `render/tyres.js` throws them); after ~400 m
  (`TYRE.shredM`) the tyre is torn off the rim (`shred`).
- **What holes it**, through the engine's shared paths: a round along its ray (`sim/wounds.js shoot` →
  `tyreShot`, the nearest tyre on the ray as a cylinder about its axle; the round stops in the wheel); a
  shell or a vehicle gun's round (`sim/ordnance.js carHit`: the SUV's corners and a car's `'tyres'` zone,
  through `vehicles/core/damage.js`: holed, a heavy one bursts it); a crash that breaks the wheel
  (`sim/suvParts.js crashDamage`'s flag); lying glass (`sim/windows.js shardsNear`, the one grid of lying
  shards `sim/glassHurt.js` reads for feet: a float shard or stained piece under the patch cuts it by
  chance, ~1.5 % for a shard of 8 cm, by size; tempered cubes do not; the crash's glass and the mirrors'
  shards are these); a spike strip or nail board (`library/models/spikeStrip.json`: no voxels, `w.tyreHazards`: once
  each time a wheel rolls over it); broken glass laid by the same model is lying shards in `w.shards`.
- **AI drivers** (`tyreDriver`, after `ai/carDriver.js`'s input): a moment after a tyre goes soft
  (f < 0.55) or blows: on a lap he limps on at 6 m/s to the pit (new tyres there, `sim/cars.js`'s lap); on
  a drive he slows, eases to the right and stops, his drive given up. **You** feel it through the same
  dynamics (the pull to hold, the drag, the rim's lost grip).
- **Drawn** (`render/tyres.js`, `TIER_SECTIONS.tyres`): within the tier's `near` (ultra 40 m … low 8 m,
  lowest none) each wheel's own mesh (the tyre's, or the whole wheel's merged: the shaped cars', the
  bikes') gets its own copy of its material with a vertex patch (`'tyreDeform'`): the ground's plane, the
  hub and the axle in its frame; what of the round tyre goes into the ground is flattened onto it (the
  contact patch) and the sidewall bulges out by how far it is squashed; past `near` the shared material
  again (no cost far off). A car's wheels are drawn down by their load's squash close up; the SUV's are at
  their hub's height already. Sparks off a rim go into the one particle system (× the tier's `sparks`).
  Spike strips (black and yellow hinged segments, two rows of raked hollow spikes) and nail boards are
  drawn as instances.
- **Showcase**: `suvTrack`'s tyre test road (a paved loop north of the dirt circuit): a car laps it over a
  spike strip under its right wheels on the way out (front and rear right flat in ~13–20 s, the driver
  limping on, the rims throwing sparks) and back over broken glass; new tyres at its pit each lap.

API (`sim/tyres.js`):

```js
tyresOf(c), tyreOf(c, i), holeTyre(c, i, cause, o), mendTyre(c, i?), stepTyres(w, cars, dt),
tyreShot(w, from, d, max), tyreDriver(c, dt), tyreDraw(c, i), tyreReport(c)
```

**Cost**: `stepTyres` ~0.008 ms a step (1/60 s) on suvTrack (two vehicles with tyres, the strip, 250 lying
shards looked at under eight wheels), well under 0.001 ms where nothing is holed (winterPass, motocross:
no tyre made, a look per car). In the dynamics: a tyre's factors read per wheel per substep (the SUV's
960 Hz), the axle model's two means and a difference per substep. In the browser `render/tyres.js` costs
~0.1–0.8 ms a frame with four tyres patched close up. Tests: `test/tyres.test.js`.

## Limits

- **Cars**: no gearbox creep at idle; collisions treat the body as a box; hitting the player gives a fixed
  hit; enemies lose sight of you while you drive or row.
- **The moving city car's wheels** (the traffic's family body) neither spin nor steer.
- **Wipers**: the cars of the routes' traffic (`render/routeTraffic.js`, drawn instanced) and the moving city
  car's family body have none; spray from another car or a puddle is not thrown on a windscreen by itself
  (`splashGlass` is there to call); the blades are flat on flat panes (no curved glass, no lift at speed); the
  drops drawn on the glass are one tile for every pane, only masked behind the blades.
- **Ruts** are flat marks (except in snow), laid on the drawn ground's ramps and tilted with it
  (`render/groundMarks.js rampAt`), each cell a soft round spot drawn wider than itself so they run into a
  band; they are not saved with the scene. Ice never breaks under a car. The wheels' spray and the dust
  are round soft sprites (`render/softPoints.js`) lit as the scene is.
- **The SUV's jointed arms** (`physics/suspension.js`): the linkage follows the dynamics' travel (the
  reduced model at 960 Hz still decides the ride; the arms' geometry gives no camber thrust or bump steer
  back to the tyres); the steering is not in the linkage (the wheel is turned on its hub); a corner hangs
  off its arms or comes off whole (no arm bent but holding).
- **Tyres**: a truck's tyres are four (its twin rear wheels and further axles not apart; the rocket truck's
  six drawn wheels have no tyres); the flattened patch and the bulge are a vertex patch on the wheel's
  mesh, not a tyre of its own (no tread squirm, no folds of a flat's sidewall, its shadow round); a bike's
  tyres are drawn squashed only by what they lost (not by their load); a tyre torn off the rim is not drawn
  gone; no sound of its own (hiss, blowout bang, rim grinding) beyond the events; the AI does not change a
  wheel by the road (only at a lap's pit); a strip does not move (no officer to throw it); a car's dragging
  corner is on the axle model's mean grip of the axle (not each wheel's slip on its own).

## History

[PLAN3 AE](../../plans/history/plan3-m-az.md#phase-ae--motorcycles-and-driving-as-a-skill),
[CE](../../plans/history/plan3-ca-cz.md#phase-ce--exhaust-the-car-in-winter-shaped-car-bodies),
[CH](../../plans/history/plan3-ca-cz.md#phase-ch--the-road-under-the-wheels-the-weather-and-the-wind-on-a-car),
[CQ](../../plans/history/plan3-ca-cz.md#phase-cq--riders-on-their-bikes-the-bikes-look-the-kit-on-a-bent-back),
[DI](../../plans/history/plan3-da-dn.md#phase-di--open-points-and-logic-bugs-after-dh),
[DT](../../plans/history/plan3-do-dz.md#phase-dt--one-engine-ground-marks-and-dust-volumes-shared-by-every-scene),
[EU](../../plans/history/plan3-eo-ez.md#phase-eu--tyres-squashed-holed-flat-on-the-rim),
[FEAT-356](../../plans/PLAN.md#feat-356)
