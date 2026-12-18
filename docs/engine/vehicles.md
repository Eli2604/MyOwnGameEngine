# Vehicles

The helicopter, cars, the jet and the spaceship, the luxury SUV, the armour range (the tank's turret
and gun, its rounds' ballistics and impacts, the rocket truck), the motorcycle and the bicycle, the
people in a vehicle (getting in round the car, seated at the wheel, a crash: the car crushed, its
parts torn off, its glass; the people's injuries, thrown out through the windscreen as a ragdoll),
the railway's trains (their timetable, dynamics, signals, the level crossing, people boarding
and riding, you aboard and in the cab, from one place into the next), the frigate (an
18th-century Spanish frigate: her layout, model and drawing; under sail: her sails, rigging, hull,
anchors and guns, the sailing master; her crew and their orders; the sea battle between ships of
different flags; the shipyard whose shipwrights mend a damaged ship), the submarine (her hull dived
and surfaced, her tanks, planes and helmsman, her torpedoes, her decks to walk, her captain and sonar),
and how the vehicles run on the
rigid-body engine. The railway's line, stations and train as built (the scenery, the walk bodies)
are in [The world](world-and-places.md#the-railway-the-port-city-to-eastgate). Boats and ships
afloat (their stability, the water aboard) are in [Impacts, rigid bodies, floating and sound](physics-and-sound.md#floating-archimedes-boats-the-carrier).

## The helicopter: crew, door guns, fast-rope, and how it comes down

Model `helicopter` (editor group *Vehicles*; `models/helicopter.js`, flown by `ai/helicopter.js`,
drawn by `render/heliMesh.js` / `render/helis.js`) is a Black Hawk-sized utility helicopter: main
rotor, tail rotor on the right of the fin, a cabin open inside with sliding doors each side, skids,
engines on the roof, a fuel tank under the floor, cockpit glass. The object is its landing zone; it
comes from an offset (in the air, or on the ground with the rotor still: it spins up first) and flies
its **mission**: *insert* (approach and flare to a hover over the zone, cables out of both doors, the
troops fast-rope down, cut, climb away and circle), *land* (touch down, the troops jump out, off
again), *overwatch* (circle the zone, doors open, guns), *hover*. Parameters: soldiers in the back
(0–8), door guns (both / left / right / none), **side** (*enemy*: red, it brings their soldiers;
*friendly*: blue, yours), altitude, cruise speed, hover height, rope length, orbit radius, call sign,
paint.

- **Flight**: a pilot model, not blade aerodynamics: the velocity he wants (to a point, slowing to
  stop at it; round a circle; up or down) within the accelerations a helicopter has (less with a hurt
  engine); the attitude follows (nose down to speed up, nose up in the flare, banked in turns). The
  rotor spins up in 9 s before it can lift and runs down after landing; the doors slide.
- **Crew**: pilot (right seat), co-pilot, then the men in the back: one door gunner per gun, then
  troops on the benches. They are the simulation's soldiers (`world.enemies`, drawn by
  `render/enemies.js`: seated, at the gun, crouched in the door, on the rope) held in their seats
  (`guardCtl`, `aboard`), posed in the helicopter's frame: each man (and his weapon) tilts with its
  pitch and roll (`e.frame`, `e.seatYaw`), and his eye (`e.eye`) and his gun's muzzle are where they
  really are when he looks and shoots.
- **Who they shoot at**: an *identified threat*, not just you. The crew look out of the doors (the men
  in the back) and through the glass (the pilots) and notice what they see as the soldiers do
  (`ai/perception.js perceive`: distance, light, smoke, a moment to notice, sooner where rounds came
  from or where a friendly squad has its threat); what one man identifies the whole crew knows
  (`h.known`). The contacts are you on foot, the soldiers, the dragons and the other helicopters, each on
  a **side** (`ai/sides.js`: you and friendly helicopters *blue*, the simulation's soldiers *red* unless
  they say otherwise, a dragon everybody's enemy). Of the hostile ones identified and in sight out of
  his door the gunner picks the most dangerous (`threatScore`: shooting at them ×4, a dragon or a
  helicopter over a man, nearer and more exposed first); a friendly in the line of fire holds it; an
  unidentified or friendly contact is never fired at. With a door open the **gunner** fires the pintle
  machine gun (bursts, spread by the helicopter's speed and vibration) and the **troop by the door**
  (on one knee in it, weapon ready, covering below and outward; during a fast-rope he is the next man
  down, waiting his turn there) his own weapon, both through `sim/wounds.js shoot`: real rounds that wound a soldier, strike a dragon,
  hit another helicopter's parts, or you. Fire teams of the two sides see each other as hostiles too
  (`squadHostiles`), so troops roped down from a friendly helicopter fight the red ones, not you.
- **Fast-rope**: the cables are `world.ropes` entries (`{ kind: 'fastrope', top, bottom, owner,
  attached }`): the helicopter writes `bottom` once and moves `top` with the door every step; each
  trooper is handed to `ai/rope.js startRope` (retried each step: one man every 3.2 m), off the rope
  his squad (`ai/squad.js`) has him again.
- **Hit parts** (`models/vehicleZones.js VEHICLE_ZONES.helicopter`): cockpit (a pilot is hit; both
  down: nobody flies it), mast, engines, fuel tank, tail rotor, tail boom, main rotor blades (a round
  through the spinning disc meets a blade 30 % of the time), cabin (the men in the back are hit),
  skids. Bullets (`shoot`), arrows and rockets (`sim.hitEnemy`) and blasts (`explode`) find them.
- **Coming down** depends on what went: *tail rotor / boom*: no yaw control, the fuselage spins round
  the mast faster and faster while it sinks at ~5–6 m/s, a spinning hard landing the crew survive;
  a boom shot through breaks off at its root and falls as one piece (boom, fin and tail rotor, tumbling,
  lying where it lands, hurting whoever it lands on), the nose dropping without its weight aft;
  *main rotor / mast*: no lift, it drops and tumbles, the blades fly off (and hurt whoever they land
  on); *engine*: autorotation, a ~9 m/s glide with forward speed and a flare to a hard landing; *fuel
  tank*: it burns, the pilot puts it down at once (too long in the air: it blows up). Every touchdown
  and crash goes through `sim/impact.js` (force, shockwave, sound); a crash hurts the men by how hard
  it was, a torn or burning tank lights the fire simulation (`sim.ignite`, a torch) and may explode;
  the survivors climb out and fight on.
- **Rig** (*Helicopter* in the Object drop-down, `rig/heli.js`, `rig/heliStage.js`): parked, start-up,
  hover, transit, approach & flare, land, doors, fast-rope, door gunners fire, troops fire from the
  doors, and the four ways of being shot down; soldiers and door guns, the hit parts shown and resized,
  damage on click (bullet, shell, rocket), the crew's state and the radio. The stage's targets are
  identified like anyone else and the rounds hit them (100 HP each: lit up when hit, knocked over when
  down). `?mode=rig&obj=helicopter
  &hact=fastRope&hzones=1&hsteps=n&hfollow=1&hhits=tailRotor`.

## Flying the helicopter

Walk up to a helicopter that is on the ground (parked, landed, or started on the ground) and press
**E** by its cockpit (`walk/heliFlight.js`): you take the pilot's seat. An enemy crew climb out and
fight; a friendly pilot moves to the back, a friendly crew stay at the guns and on the benches. The
rotor runs up first (9 s) before it will lift. **W/S** collective (let go: it holds its height),
**mouse** (or the **arrow keys**) cyclic: nose down to fly forward, bank to turn (mouse up: nose up, as
in the jet; the stick centres itself), **A/D** pedals (at speed a bank turns you too). **G** at a steady
hover low enough for the ropes: the troops in the back fast-rope down, the ropes are cut when all are
down (G again with nobody on them: cut now). **E** climbs out once it is on the ground and still. The
crew in the back fight from the open doors on their own (identified threats, above). The hit parts and
the ways of coming down are the same as for its own pilot: a tail rotor shot away spins you round the
mast (the pedals do nothing; more collective, faster), a dead engine autorotates (the collective can
only spend the rotor's spin: save it for the flare), no rotor drops you, a burning tank gives you 14 s
to put it down; rounds through your side of the cockpit hit you. A crash puts you out of the wreck,
hurt by how hard it was. Chase camera; the instruments show the collective, rotor speed, height,
speed, attitude, troops, contacts and damage.

## Driving a car

Every `car` object (the street's cars, the military base's jeep and trucks) can be driven. Walk up
to a front door and press **E** (`walk/carDrive.js`): you take the driver's seat and turn the key.
**W/S** on / brake (an automatic: S held at a standstill puts it in reverse, then S drives and W
brakes), **A/D** steer, **Space** the handbrake, **H** the horn, **R** the engine off / on, the
**mouse** looks round it, **E** gets you out once it is slow. Chase camera; the HUD shows the speed,
the gear, the revs and the fuel, and what a crash left it (*A crash, and what it does to the car*,
below).

- **Dynamics** (`sim/carPhysics.js`, pure): an engine torque curve (petrol for a car, a diesel for
  the jeep and trucks) with an idle governor, a rev limiter, engine braking and stalling; an
  automatic gearbox (a slipping clutch from rest, shifts that come later the harder you press);
  the driven rear wheels' spin integrated against the tyre's force (slip ratio: wheelspin, locked
  wheels), lateral tyre forces from the slip angles (a bicycle model: understeer at speed), all in
  the friction circle of the surface's grip; brakes (front-biased, they lock and skid), rolling
  resistance, air drag, the load moved on and off the axles, the slope. A hatchback does 0-100 km/h
  in ~10 s and ~190 km/h. Fuel is burnt from its power (~250 g/kWh) and idle flow.
- **In the world** (`sim/cars.js`): the ground under each wheel is the top of the voxels there
  (steps of a coarse grid smoothed into ramps), the grip from its material; its body stops on
  solid voxels above its ground clearance (an impact: damage, sim/impact.js crushes what it hits
  and makes the sound); cars push each other (momentum along the normal); a man in the way is
  knocked down at speed, stopped for when it is slow. Its **voxels move with it**
  (`sim/carBody.js`): taken out of the grid and put back at its pose with all their state, so a
  burning car keeps burning as it drives (and its fuel tank stays a sealed vessel). The engine dies
  when its bay has burnt or the car is wrecked; the fuel left is what the tank's petrol voxels hold.
  On the move its voxels are hidden and `render/cars.js` draws it with its wheels turning and
  steering and its body on its springs.
- **AI drivers** (`ai/carDriver.js`): `driveTo(car, target, { speed })` plans a route over the
  ground (A* on 1 m cells: roads cost less, walls and trees are out, steps of more than
  ~0.6 m too; a cell's surface the lowest with headroom over it, but a road deck open to the sky
  over ground that is no road, a bridge over a gully, is the deck; grass from the floor up is ground,
  growth over other ground is driven through; water is driven on its bed, up to the depth the
  vehicle wades, `wadeDepth`: a tank 1.2 m, a truck 0.75, a jeep or an SUV 0.5, a car 0.3, a bike
  0.25, costing more the deeper, deeper water within half its width out; PLAN3 DI), follows it by pure pursuit,
  slows for bends, stops for what is ahead (another car by its box turned to its way) and steers
  round cars and men just off its line, backs out when stuck (not under power down a hill: let back
  down on the brakes; a tank on its brake, straight back, and it slows to pivot on its tracks when
  facing well off its way). Past the end of a route that stops short of its target it plans again, then
  gives the leg up, rather than turning at full lock there. A squad falling back to a car, or
  mounting up to back up a team that called, is driven by the man at its wheel
  (`ai/vehicles.js` car adapter: seats with their weight).
- **Sound** (`audio/carSound.js`, `audio/carVoices.js`): the engine at its firing frequency (rpm /
  60 × cylinders / 2), louder and brighter under load, the intake, a diesel's rattle, the starter,
  the gear shifts; the tyres' roll and squeal from their slip, scrub off the road; the wind; the
  brakes; the horn; crashes; for every car, with distance and the Doppler shift.

### The road, the weather and the wind

(sim/groundContact.js, sim/roadIce.js, sim/carWind.js, ai/carDriver.js `roadSense`; PLAN3 CH.) Try
it: `?scenario=winterPass` (a mountain road at +0.5 °C, black ice on a bridge, slush on a 14 % hill,
a gusty 11 m/s side wind; yours on chains at the start).

- **Grip by surface** (sim/groundContact.js): μ per material (tarmac 1.0; laid stone 0.85, wet 0.5;
  tiles 0.7, wet 0.35; gravel, soil, turf, mud, sand, ash; snow by depth, packed into tracks; slush
  0.3, heavy and planing above ~40 km/h; hoar frost 0.3; black ice and glaze 0.1, wet 0.05; lake
  ice), a wet surface and a water film (aquaplaning), sinkage and rolling resistance, ruts.
- **What the wheels and tracks leave** (PLAN3 DT): every vehicle's ruts, tread marks, berms, braking
  bumps, a tank's grousers and its pivot turns' torn ground, and the dust and roost they raise, go
  through the one field of marks (sim/groundMarks.js) and the one dust volume (sim/groundDust.js): no
  vehicle needs code of its own; a tread other than its kind's is `spec.tread` ('grouser', 'knobby',
  'bicycle', 'allTerrain', 'road'). See [performance-and-rendering.md "One engine: the ground's marks
  and the dust off it"](performance-and-rendering.md#one-engine-the-grounds-marks-and-the-dust-off-it-plan3-dt).
  **Tyres** (params.tyres): all-season, summer (worse on snow and ice and in the cold), winter
  (×1.35 on snow, ×1.3 on ice), snow chains (×1.9 snow, ×2.6 ice, ×0.8 on a dry road; an AI keeps
  under 50 km/h). params.mass and params.cargo load vans and trucks.
- **Split μ**: each axle's force shared by its wheels' grip near the limit: braking with one side on
  ice yaws the car (a spin without a correction; no ABS); an open differential gives the torque the
  slipping wheel can take (traction control brakes it).
- **Road ice** (sim/roadIce.js): per column open to the sky, its top's temperature (the air, the
  clear sky, the sun, the ground's warmth; a bridge's deck has air under it and cools further and
  faster) and its water (rain, melt, `weather.roadWet`): black ice where that freezes, freezing
  rain's glaze (`weather.freezingRain`), hoar frost under the dew point; it melts and dries. Snow
  lying is the snow field's (sim/snow.js); thawing under the wheels it turns to slush. **Drawn**
  (render/roadIce.js, a hook at the end of the world surface's pbrMain, render/pbr.js): a float
  texture of the field (water, ice, a glaze's sign, frost × its edge weight, the top's height) read
  on the up-facing surface at the column's top: wet darker and glossy (on medium and up the water
  standing in the hollows), black ice a glaze hardly seen (a little darker and bluer, smoother than
  wet: the sky in it), a freezing rain's glaze paler, hoar frost white crystals on the high points,
  most by the verges and the parapets. (2026-11-27: the browser check found the wet road reading dry
  and matte and the bridge's black ice unseen: wet is now ~0.45 of the dry albedo, a little richer,
  roughness 0.09 and the texture's relief mostly filled; black ice ~0.65 bluish, roughness 0.03, a
  near-mirror at a slant. The winter pass's deck was drawn as ballast gravel, a flat top more than
  2.5 m over the gully's floor taken for a roof: its top is laid as asphalt, models/wall.js
  `topFinish`.) Copied over ≤ 4 times a second; by the tier (quality.js
  `roadIce`: 1 the tints and gloss on low and lowest, 2 the pools, crystals and a ragged edge, 3 the
  frost's glints on ultra). One texture fetch a fragment.
- **Uphill**: the engine's torque through the gears against the slope: a car slows on 12 %, a truck
  with 7 t on crawls in its first gear (the winter pass's: with 18 t its diesel could not hold the
  14 % hill from a crawl), on an icy hill nothing but chains gets up (the wheels spin, it slides back:
  the driver gives it a moment's more throttle, then brakes and holds it straight, tries again, and
  after two goes lets it back down on the brakes for a run at it: ai/carDriver.js); braking down an icy 6 % grade takes > 1.8× the flat's distance. Coarse terraces
  (voxels > 0.2 m) are driven as the slope they are (sim/cars.js `smoothGround`).
- **The wind on the car** (sim/carWind.js → carPhysics `aeroForces`; physics/carCore.js applies it at
  the centre of pressure): the weather's wind at the side's height (sheltered under a roof) with gusts
  of its own; drag from the relative wind, a side force (a car's centre of pressure ahead of the
  middle: the nose pushed downwind; a box van's near it), a rolling moment (a 30 m/s gust tips an
  empty box van at 72 km/h), a little lift. `c.wind` and `c.ground` (the worst wheel's label, each
  wheel's kind, μ, grip, black ice, bridge, the grade, the tyres) say what the car is on.
- **Drivers** (ai/carDriver.js `roadSense`): they see the grip (snow, slush, frost, a glaze, a wet
  road), not black ice until it bites (then slower for 30 s); ~6 + 30·μ m/s on it; bends and braking by
  μ, slower down a slippery slope and in a side wind, the wheel held into it. The city's traffic
  (city/traffic.js `roadCondition`) slows, spaces out and is nudged across its lane by strong gusts.

### Exhaust and the car in winter

(sim/exhaust.js, sim/carWinter.js, render/carWinter.js, the garage: library buildings/garage, models/buildingFile.js; PLAN3 CE.) Try it:
`?scenario=winterMorning` (a yard after a night at −7 °C).

- **The driver who walks to his car** (`crewBoard: 'walk in'`, sim/occupants.js): placed on the
  ground a few metres off his door and kept on it as he walks and works round the car
  (`feetOnGround`: the top of the ground under him). He was placed 0.3 m under the car's floor line
  and the walk set only x and z: in winterMorning he went round his car with his legs in the yard and
  the snow and seemed not to walk (fixed 2026-12-01). Whether he clears the glass is decided once
  the car's winter state is there (in the browser the first step could come before it: he got in and
  drove off blind). test/carWinter.test.js.

- **Exhaust**: every running engine (cars, the SUV, vans, trucks, a hybrid's engine; not an EV) puts
  its exhaust into the air grid at its tailpipe each heat step: heat, water (more from a cold engine),
  a diesel's soot by its load and on a rev, its oxygen used. It drifts with the air and fills a closed
  garage. The coolant warms idling and driving (`c.engineT`). The plume shows by the gas's mixing line
  with the air (as breath does): thick white in a frost, next to nothing on a mild dry day, lingering
  in damp; the puffs ride the air's wind, curl and thin. The snow under a tailpipe melts. Each puff a
  soft gaussian sprite (its rim was five-lobed: the plume read as white stars), wide and faint, its
  density mottled, so that they overlap into one plume. The mixing line is taken in the vapour's
  pressure (by moles, as the heat mixes), at the gas's temperature at the pipe's mouth (`mouthRise`:
  what is over ~60 K above the air lost along the cold pipe); mixed by density, the hot gas's
  shrinking as it cooled lost most of its vapour, and winterPass's raw morning (0.5 °C, 92 %) showed
  a mist of 0.16 and no plume (883 live puffs, none seen); now ~0.6. A wind mixes it away sooner (a
  puff's life ÷ (1 + wind/4): in 11 m/s each was carried ~100 m, too thin to see), each puff in within a
  tenth of a second of the pipe, the vapour lit at least as the sky (seen in the browser 2026-11-30).
- **The car in winter**: each pane a grid of cells (temperature, frost, glaze, snow, a wet film with
  its antifreeze, mist inside), the cabin's air, snow on the roof, bonnet and boot, rime on the paint.
  A clear freezing night frosts it, snow lies on it parked, breath mists it inside. A car standing in a
  snowy scene starts under the night's snow: the weather's lying snow (`snowCover`), else the snow
  lying on the ground round it (`groundSnowNear`: a terrain's snowfields 2–8 m off; its own spot may be
  a cleared lay-by), half of it, at most 12 cm (not a car already driving its lap); falling and blown
  snow add to it (winterPass's parked car had 0, 0, 0 after 80 s: the scene's snow is its terrain's).
- **Clearing it**: the heater off the coolant (a cold engine blows cold) clears the screen from the
  vents up (its thermostat holds the cabin at its set point, 21 °C or `params.cabinT`, blending in fresh
  air, 8 °C warmer until the screen is clear: PLAN3 DI); the heated rear window in lines; wipers and washer (winter fluid dissolves frost, plain
  water glazes); a scraper's ragged patch; warm water poured melts, then glazes over; roof snow slides
  forward onto the screen on a hard stop, off a warmed roof, or blows off at speed.
- **Driving half blind** (`sightOf`): an AI driver sees obstacles later, creeps, or waits up to 90 s
  for the heater; a man walking up to a frosted car starts it with the heater on, brushes the snow off
  and scrapes his glass (clip `scrapeGlass`) before he drives (params.clearGlass 'none': he does not).
- **Shaped bodies** (sim/carShape.js, render/carShape.js): every plain car of `world.cars` is drawn as
  a lofted body over its hidden voxels (sedan, SUV, van or truck by its size: bonnet, raked screen,
  glasshouse, wheel arches, lamps, grille, mirrors, the seats and dash through the glass, clear-coated
  paint; the glasshouse's A, B and C pillars and a roof panel with its drip rails: without them the roof
  floated as a plate over a clear glass wedge), dented where its voxels are gone, its paint burnt as they char.
  Each family is drawn from its library object (FEAT-200: vehicles/road/sedan, vehicles/road/suv, vehicles/road/van, vehicles/road/truck;
  public/examples/rigs/shaped-cars.rig.json), fitted to the car's size along its family's lines (sim/carShape.js
  shapeFor at the file's size and at the car's: each line moved where it is, between them stretched), so the winter's
  sheets, the windscreen that cracks and the seats lie on it as on the sim's shape; the wheels keep their size at
  the axles. The tiers' bodies (`carBody` 2, 1, 0) are the file's levels; the paint's look (clear coat, vertex
  colours) is the file's, the rime patch and the char's base colours render/carShape.js's. The frost is fern frost
  grown from scratches and specks (render/frostCrystals.js); snow lies as cushions on its lines: on
  the roof, the bonnet sloping to its nose and the boot, deepest in the middle and rounded off to
  nothing at the edges, ragged where it thins. The cushions are lit as the ground's snow is (the sun,
  the sky's light, shadows: a standard material, its shape raised on the CPU when the depth changes
  by a millimetre); their own unlit shader made them a dark blue slab at dawn. The parked car's dark-blue
  box frosted at its edges (winterPass) was its own voxels drawn round its shaped body: when the
  bodies are built again at another tier (render/cars.js setQuality → drop) a never-moved car's voxels
  were shown and never hidden again; they are now weighed afresh (test/carWinter.test.js). Snow blown by
  the wind at a parked car (sim/snowDrift.js) partly lies on it, at most `DRIFT.carMax` (6 cm: the
  wind scours a roof; it laid up to 40 cm, a slab), the rest drifts against its side; a car
  driving packs its tracks. Tiers: `frostRes`, `frostTex`, `carSnowSeg`, `plume`, `carBody`.

## Flying the jet (carrier scenario)

Walk up to any of the jets on the flight deck and press **E** (the two on the bow catapults
face down the deck, clear of the deck park). W/S sets the throttle (on the deck,
full throttle fires the catapult), the mouse pitches and rolls, A/D works the rudder, and
**Space or a click fires a rocket** from under the wings. A rocket's motor burns for 3 s,
then it flies on ballistically. It explodes in whatever it hits: the island's hills, the house,
the trees, the ship. That zone is built first if you have not been there yet. The explosion
throws debris, breaks windows and starts fires. A rocket that hits the sea just splashes.

Lift grows with the square of the speed, so the jet sinks when slow. Banking turns it.

**Damage** changes how it flies. The HUD lists each part:

| Part | What damage does |
|---|---|
| Wings | Less lift and more drag. The jet rolls towards the damaged wing, and a wing that is torn off sends it into a spin. |
| Engine | Less thrust and smoke. Past 60 % the engine catches fire, and the fire keeps eating into the engine, the tail and the fuel tank. |
| Tail | Sluggish controls and a pitch wobble. |
| Fuel tank | It leaks, and when it is dry the engine stops. A burning, holed tank can explode. |

Damage comes from blasts (your own rockets fired too close, a bursting tank), from flying
through flames, hot gas or smoke, from scraping a wing tip or the tail on something, and
from heavy landings. Hitting something nose first, flying into the sea or landing far too
hard is a crash. A jet shot to pieces (both wings gone, or almost everything wrecked) breaks up
in the air. Either way the fuel explodes (at least as hard as a rocket, more with a full tank)
where it comes down, and starts fires there. As it goes, the seat fires on its own: you come
down under the parachute (below), steering it as if you had pulled the handle yourself. Only
in space, with no air for a parachute, are you brought back to the ship.

**X ejects.** The rocket seat throws you clear, and it also works on the deck. The parachute
opens after 1.2 s and you come down at about 5 m/s, drifting with the wind. W/S makes the
canopy faster or slower, and A/D or the mouse turns it. Land on the deck or on the island and
you walk on from there; land in the sea and the ship's boat picks you up. Hitting the ground
before the canopy opens hurts. The empty jet flies on: its nose drops and it rolls off, until
it comes down and explodes.

To land, stop on the deck or on flat ground (S brakes) and press **E**. The jet becomes
voxels again where it stands, with its damage, fuel and remaining rockets kept. It can burn
and explode like everything else.

## Into space (carrier scenario)

**Hold B for the booster**: a rocket that gives far more thrust than the engine and burns 25
litres of fuel a second. The air thins with height (on a 350 m scale, squeezed to fit the
game), and lift, drag and the control surfaces fade with it; thrusters take over the
steering. Gravity fades too, and is gone above about 2.2 km. The sky goes black and the stars
come out. Above about 1.5 km you are in **space**:

- Flight is Newtonian: thrust pushes along the nose, and momentum is kept, so turning the
  nose does not turn your path.
- S at zero throttle fires the braking thrusters.

The **spaceship** orbits 2.4 km up. It is built when you come within 60 m.

- **Docking:** fly slowly (under 4 m/s) up to its docking port and the jet locks on. You go
  aboard through the airlock.
- **Undocking:** the docking port inside the airlock (E) puts you back in the jet.
- **Impacts:** bump into the hull slowly and you bounce off; ram it fast and you crash and
  explode against it.
- **Going home:** fly back down. Coming in too fast through thin air heats the airframe
  (re-entry damage and flames).
- **No ejecting up there:** there is no air for a parachute.

Inside the spaceship you walk and fight as anywhere else: the grenade, the bow and the
extinguishers all work. Its main corridor runs from the bridge, which has big windows, to
the engine room, which has machinery, cable trays and a propellant tank. Along it are the
crew quarters, the mess, the cargo bay, a lab and the airlock. Guards walk the corridor,
and a cable fire starts in the engine room after 40 s.

**Decompression** (sim/vacuum.js) is flooding the other way round (sim/breach.js): on a ship
holed below the waterline the sea is the higher pressure and comes in; in space the cabin
air is, and goes out. Breach the hull with a grenade or rocket, shoot out a window, or open
both airlock doors, and every space connected to the hole empties:

- Each compartment (the air cells joined through open faces; closed doors and bulkheads
  part them) has one pressure. Through the hole the air leaves as a choked jet,
  ṁ = Cd·A·p·√(γ/RT)·(2/(γ+1))^((γ+1)/(2(γ−1))) (the pressure ratio to vacuum is always
  under the critical 0.528), so it empties as exp(−t/τ), τ = V / (Cd·A·0.685·√(RT)): a
  1 m² hole empties 100 m³ in about a second, a fist-sized one takes minutes.
- The air converges on the hole: the flow potential of a compartment expanding uniformly
  (∇²φ = −1/τ, φ = 0 outside the hole) is solved, so the air is slow in the far corners,
  faster where the way narrows (a doorway) and fastest in the hole (the jet, up to the speed
  of sound). It carries the smoke out, and drags what is loose with it: ½·ρ·Cd·A·|u−v|·(u−v)
  against the thing's weight and its friction on the floor. Crates, a gas cylinder, debris,
  bodies and soldiers (who hold on harder) slide and tumble to the hole, go through it and
  drift on in space (no air, no gravity out there). Something bigger than the hole is
  pressed into it and plugs it: the leak almost stops until the pressure behind it (p·A,
  tonnes) crushes it through. What is strapped down or bolted stays.
- The oxygen goes too, so fires die. The gas cools as it expands (T ∝ p^((γ−1)/γ)) and
  its vapour condenses: a fog flash in the compartment, a white plume out of the hole.
- Interior doors close themselves once their compartment loses pressure (unless something
  is in the doorway; *Doors close themselves* in the spaceship's parameters). A closed door
  holds the difference: you cannot open it against it (18 t on a door); its equalising valve
  lets the air through first (subsonic or choked by the pressure ratio) and it opens once
  the two sides are level, the air shared out by volume. A door burnt or blown half away
  bursts when the difference is more than it can take.

The sea's breach works the same way round: the jet of sea water coming in through the hole
(√(2 g Δh)) shoves loose things away from it, deeper into the ship, the flood floats what
floats, and soldiers in its way are knocked over.

For you: the suction pulls you towards the hole, and below a third of cabin pressure you get
hurt. Your breathing apparatus gives you air but not pressure, so get behind a closed door.
The HUD shows the cabin pressure, and the sound is a roar of escaping air, doors slamming.

## The luxury SUV (models/suv.js, sim/suvDynamics.js)

Scenario **Test track**: a large luxury all-wheel-drive SUV (its class: ~4.93 m, 2.1 t, a turbo V6
of ~250 kW, an 8-speed automatic, air suspension; an original vehicle). Get in and drive it like
the other cars. It runs on its own dynamics, per wheel (the other cars keep their axle model):
- **Body and corners**: a sprung body with heave, pitch and roll on four unsprung corners (air
  springs for ~1.3 Hz, digressive dampers, bump and rebound stops, anti-roll bars, roll
  centres). It dives under braking, squats under power and rolls in a turn; on a block one
  corner up, the diagonal wheels unload.
- **Tyres**: a Magic Formula for each, with load sensitivity, combined slip and relaxation lengths
  (smooth at a standstill too). Each by its air ([Tyres](#tyres-squashed-holed-flat-on-the-rim-plan3-eu)): soft,
  it squashes more and its corner sits lower, with less grip and more drag; flat, its rim on the road; it pulls the car
  to its side.
- **Drivetrain**: a torque converter (multiplying from a stall, locked up once moving), an 8-speed
  automatic, the rear driven and the front through a clutch coupling that takes more as the
  rear slips, open differentials (a light wheel spins).
- **Aids**: ABS (each wheel held at the tyre's peak slip), traction control (the engine trimmed),
  ESP (the outer front braked when it oversteers, the inner rear when it pushes wide).
- **Figures**: 0–100 km/h in ~5.4 s, 100–0 km/h in ~38 m (ABS; locked wheels: further), ~0.95 g
  on a 40 m skid pad, understeering.
- **Wheels cast against the ground**: each wheel's circle against the ground ahead of and behind
  it: it rolls up a kerb (with a jolt), and a step higher than its axle is a wall.
- **Parts** (sim/suvParts.js): rounds go to the part they reach (a tyre holed: it goes down by its hole; the radiator
  leaks until the engine overheats and seizes; a door, the bonnet or the tailgate holed: its
  latch goes). A crash goes to the part there: below its strength a dent (drawn: its mesh pushed
  in there), past it the part comes off and falls as a body of its own, the car lighter by it.
  A sprung door swings open in a turn and slams; flung against its stop, it tears off. The
  crumple zones (bumpers, bonnet, tailgate) take part of a blow.
- **Jointed arms** (physics/suspension.js, in the shared engine: `armsOf(c)`, `c.susp`): per corner a
  lower and an upper control arm hinged to the chassis, the upright on a ball joint at each, a tie
  rod for its toe, and the spring and damper as a `SpringJoint` (the corner's rate and damping over
  the motion ratio the linkage gives, its preload the corner's weight). Stepped with the car at
  120 Hz in the car's frame, its hub held at the corner's travel: the arms swing, the upright tilts
  (about −2° of camber at 6 cm of bump, +1.4° at 6 cm of droop: the shorter upper arm), and its
  spring carries what the dynamics' corner carries (within 1–2 %). Drawn: the arms, the uprights and
  the springs under the body, each wheel on its hub with its camber. A hard blow on a wheel (12 % of
  it into its lower arm; past ~1200 N·s a substep on an arm joint) or a crash that broke the wheel
  snaps the arms: the wheel and upright come off as a part of their own (`world.carParts`), what is
  left of the arms hangs, and the body's corner comes down on the ground and scrapes (it slows and
  pulls the car round).

## The armour range: the tank's gun, the rocket truck, the naval launcher

Scenario **Armour range** (`armourRange`; `&walk=1` to walk it): a 300 × 120 m range of soil at
11:00 in summer. A tank at its near end shoots at a **bunker** 70 m down the range (a concrete
`wall` 8 m long, 3 m high, 2 m thick) every 12 s, its rounds in turn `HE HE APFSDS` (the tank's
`ammo`); a second tank with one man aboard drives a lap round it (filmed: 🎬 Movie › ▶ Play movie);
a brick wall to drive through; a rocket truck firing a ripple of six at three concrete walls
~230 m off every 60 s; a naval launcher; an **earth berm** 9 m high across the far end, where a
round that misses ends.

- **The turret and the gun** (sim/tankDynamics.js; the tank 62 t, 1.1 MW, reload 6 s): the turret
  traverses at its drive's **40°/s** and the gun elevates at **4°/s** (−9° to +20°, stabilised),
  laid by the fire control (`c.td.lay`) or by hand. Firing, the barrel recoils (back 0.55 m over
  ~0.46 s, drawn) and the hull takes the round's momentum (PLAN3 DC, sim/reaction.js `hullKick`: a
  120 mm HE 35 kN·s, an APFSDS 26 kN·s): it surges back ~0.5 m/s (braked out in a few cm), nods back
  on its torsion bars (~0.8°) and, the turret turned, rolls away from the shot (~2.5°), drawn by
  `c.pitchS` and `c.rollS`. A parked tank (handbrake on, no throttle) stays where it is.
- **Crushing what it drives over** (PLAN3 DC, sim/tankCrush.js; [physics-and-sound.md](physics-and-sound.md#tanks-crush-what-they-drive-over-simtankcrushjs)):
  walls, fences and crates by their bending strength against its push (a brick garden wall goes
  down, the 2 m concrete bunker stops it), cars shoved, climbed and crushed flat (the roof to the
  sills, the glass out, the hull riding up over them), loose crates and drums flattened, a sapling
  snapped, a pond waded with a bow wave (its depth read under its own hull: `waterAt(w, x, z, under)`). Its drivers no longer stop for what it crushes; its lap goes straight ('ram') at the crates and the sapling and plans through the pond by a waypoint in its middle (PLAN3 DI). The range
  has them on the driving tank's lap, out of the firing lane (z 30–50): a car across its way at
  (60, 21), three crates and two stacked (70, 21.5), three drums (79, 22.5), a fence (87, 24) on its
  way out; a pond in a low bank (90, 87; a metre of water) and a birch sapling (52.5, 80) on its way
  back. On the ground it sits on its tracks (sim/groundContact.js: a track's long patch, 0.5 m under
  its hull; it had sunk 0.2 m on dry soil and bellied on the bank's voxel steps). The mesh (rig/tankMesh.js) eases to the stepped angles each frame, so the turret
  turns smoothly between the sim's steps; the recoil and the muzzle flash run on the screen's clock.
- **The fire control** (sim/launchers.js `tankFireControl`): between shots it watches its sector
  (±50° at 15°/s, a pause at each end); 4.5 s before a shot it lays on the target (`laySolution`:
  the elevation with the round's drag counted, sim/tankGun.js `ballisticSolution`: at 2 km the HE
  round needs ~1.5 mrad more than the drag-free arc, which falls ~3 m short), and fires once laid,
  loaded, due and the line of fire clear. It aims 0.8 m up the target, and once that is gone at the
  nearest part still standing within 4 m, low first. Your tank's fire control is off: you lay it.
- **A crew at war** (ai/tankCrew.js): a tank with a crew of a side looks for what is hostile every
  0.5 s (hostile vehicles, a tank first; men on foot; you), within 1.5 km and in the commander's
  sight over the turret (the ground, walls; its own and the target's voxels passed over); lays on
  where it will be when the round gets there (its velocity × the time of flight), APFSDS for armour
  and HE for the rest; fires when laid within 0.35 m at the target, loaded and the line clear of
  anyone else. On the move beyond 250 m the driver stops for the shot (the short halt, `c.halt`:
  sim/cars.js holds it braked) and drives on; a tank with no route of its own drives to where it
  last saw the enemy. Nothing hostile: the old sector watch and the look at the range's walls. A
  round on a vehicle's own voxels now hits the vehicle (sim/ordnance.js carHit, by the part
  struck); a tank's armour by the side struck (`ARMOUR`: the rod 0.2 of its damage on the front,
  1 on the side, 1.4 at the back; HE much less), and its fighting compartment or its engine gone,
  it is knocked out. A fire mission called on a mark (ai/fireSupport.js) lays it on the mark and
  fires HE when it is due.
- **The commander in his hatch**: the second man of a crew stands in his open hatch on the turret
  (`tankHatch` clip: his hands on the rim, looking round, now and then the binoculars), turned
  with the turret, his feet inside it with the rim at his waist; hit, or hostile men on foot within
  40 m, he goes down inside and shuts it for 8 s.
- **The voxel turret and gun turn** (sim/tankTurret.js): the hull's body is taken without them and
  they are two moving bodies of the same owner, put in the grid where the drawn turret and gun are
  (turned on the ring, the gun at its elevation), restamped when they have turned half a voxel at
  the muzzle. A round or a blast meets the turret where it is drawn.
- **The rounds fly** (sim/tankGun.js `ROUNDS`): **HE** at 1050 m/s (10 MJ) and **APFSDS** at
  1700 m/s (a penetrator of 0.65 m steel equivalent), each under gravity and drag
  (dv/dt = −k|v|v), stepped in straight pieces of at most 30 m tested against the voxels
  (`ordnance.firstHit`, the tank's own voxels skipped). One that leaves the world is a `roundLost`
  event. The shot is a 140 dB report, a `cannon` event and a 2 MJ blast on the ground before the
  muzzle (dust).
- **The tracer** (render/tankFx.js): drawn from the muzzle on, its head where the round is, along
  the path as the sim flies it (the arc and all), a streak of 0.05 s of flight behind it; once it
  has struck, the streak runs into the point of impact and fades.
- **The bunker comes down by its load paths** (sim/tankGun.js `undermine`): with less than half
  of its foot left (cracked voxels counting for what is left of them), or its centre of mass no
  longer over what is left of it, it comes down whole, toppled into rubble (up to 400 voxels thrown
  over outwards, the higher the further); else each voxel further than 1.6 m from the foot along
  the structure (up a column free, sideways or down a voxel each) or cut off from it falls.
- **The first shot**: its step was 365–514 ms because the crewed tank's crew ran to look at the
  blast (their walking grid built over the whole range); a crew at its posts no longer does
  (ai/squad.js investigate): ~70 ms now, its impact a few ms.
- **The impacts**: **HE** breaks out up to five voxels of concrete, brick or stone round where it
  struck (voxels of 0.3 m or less fly whole, bigger ones as chips), then bursts (`explode`, its
  fragments, a dust shockwave). **APFSDS** goes through on a budget: each material counts as
  (7850/ρ)^1.3 less than steel (0.65 m of steel is ~3.2 m of concrete), it throws the voxels ahead
  of it out and spalls the back face; through, it flies on with √(what is left) of its speed; stopped
  inside, the voxel it stopped in is cracked. Into the ground it leaves a crater's blast and a
  scorch. A vehicle hit takes a shell's damage (×3 for APFSDS, ×1.5 for HE); a man 150.
- **The bunker coming down** (`undermine`): what of the struck structure is more than 1.6 m from
  an intact voxel of its lowest row falls (the world's own ground support does the rest); several
  hits at its foot bring it down over the breach.
- **Drawn** (render/tankFx.js): the tracer (once the round has struck, fading over 0.5 s), the
  muzzle's fireball, its ring of smoke, the gun smoke drifting off and the dust ring the blast
  raises; an HE burst's fire, dark smoke and dust of the material's colour; APFSDS sparks and dust,
  a cone of spall dust out of the exit hole; the impacts' flash from one light made at the start
  (a light added later would compile every material again).
- **You** (walk/carDrive.js): E by the tank or the truck; W/S, A/D drive (the tank turns on the
  spot), J/L the turret (the truck's pod), I/K the gun, Space fires ("Loading (n s)" until it is
  loaded). Your shots take the next round of the tank's `ammo`.
- Tests: test/armourRange.test.js (the traverse at 40°/s, the gun at a few °/s; the sector watch,
  laid on the bunker before each shot, the recoil; the drop over the range in the elevation, the
  rounds' speeds; the firing tank's rounds hit the bunker; no round leaves the world without an
  impact; an HE round on concrete; an APFSDS round through the bunker, spalling its back; the
  bunker down over the breach after several hits at its foot; the cost of a shot),
  test/military.test.js (the tank on its tracks and through a brick wall, the rocket truck's
  ripple, the naval launcher).

## Two wheels: the motorcycle and the bicycle

`models/motorcycle.js` (its `kind`: motorcycle or bicycle; its side, its crew) is a vehicle of
`world.cars` (`sim/cars.js`, kind 'motorcycle' / 'bicycle') on its own dynamics,
`sim/bikeDynamics.js`, drawn by `rig/motorcycleMesh.js` (render/cars.js).

- **The lean**: the bike is an inverted pendulum on its contact line, h·φ'' = g·sin φ + v²·κ·cos φ.
  Its rider balances it by steering: he wants the lean of the turn asked for (the bars'
  curvature; no more than he dares lean, no more than the tyres grip) and steers the curvature
  that brings the roll there. Steady in a bend that gives tan φ = v²/(g·R); to lean into a turn
  the curvature is first the other way: the counter-steer falls out of it.
- **Slow**: below ~1.2 m/s it cannot be balanced by steering (the bars' lock caps the curvature):
  the rider's foot goes down; parked it stands on its side stand; nobody holding it, it tips over.
- **Brakes** front and rear (the front most), the drive (a motorcycle's 48 kW over its speed, no
  more than the rear tyre grips; a bicycle's rider ~420 W, its cranks turning), drag, rolling,
  the slope.
- **Wheelies** (Space held on the throttle: the front up on the rear wheel, too far and it loops
  out), **hops** (a tap of Space) and **jumps**: on the ground it rises with the ground; where the
  ground falls away faster than it would fly on (a ramp's lip) it leaves it, flies, lands: hard
  or crooked, it goes down.
- **Falls**: too much lean, a low-side (a lean the ground cannot hold), a hard landing, a crash
  (what is ahead of its front wheel higher than a ramp: `collideBike`): its rider is thrown on at
  its speed (sim/bikeDynamics.js `throwOff`: `m.ejected`, `m.knock`, the clip `bikeFall`; his
  figure a ragdoll meanwhile). A crew's
  rider gets up, walks back, picks it up and gets on again (`stepRiders`).
- **The rider's clips** (operator/rig.js `bikeClipPose`): getting on (a leg over), riding (hands
  on the grips, which turn with the bars; the figure tilted with the bike), the foot down,
  pedalling, a wheelie, standing on the pegs (off road, in the air), the vault onto a moving
  bike, falling off, one-handed aim and fire. `riderAnim` picks the clip from what the bike does.
- **The rider seated on it, his legs at work** (the report: riders looked like a stiff figure put
  on top of the bike). The bike's own geometry (`BIKE_GEO`: the saddle's top, the steering head and
  its rake, the bars, the footpegs and the pillion's, a bicycle's crank) is what
  rig/motorcycleMesh.js draws and what the rider is put on: `riderPoints(c, s, A)` gives, in the
  bike's frame, his hip joints' middle `HIP_UP` (8 cm) over the saddle, his ankles with the balls of
  his feet on the pegs (or on the pedals where the crank has turned them: `pedalAt`), his wrists on
  the grips where the bars have turned (`gripAt`, about the raked steering axis), stopped his left
  foot on the ground beside it (`groundFoot`; his hips slid over to it, off a bicycle's saddle onto
  its top tube; further for shorter legs, sim/body.js), the knees forward and out by the tank; a
  pillion's feet on his pegs, his hands at the rider's waist. Getting on and the vault weigh the
  saddle and pegs in as he comes over (`w`). render/riderIK.js `riderIK` turns that into the
  figure's IK pose (operator/rig.js `setIKPose`: `seat` moves the clip's hips so his hip joints are
  there, the legs and arms solved to their points, `reach` leans him down to the bars when
  they are further than his arms go: `reachFor`, as an enduro rider's attack position, most of it at
  the hips (the pelvis tipped about his hip joints, `REACH_SHARE` 72 %), the back nearly straight and
  his head kept up, looking ahead (`HEAD_UP`); up on the pegs his back bent 28°, was 56° with his head
  hanging 90° from upright, now 34°: test/riders.test.js), every frame, for the world's riders (render/enemies.js) and
  for you and anyone render/cars.js draws; a target that jumps when the clip changes is eased
  there (`RIDE_EASE`), a pedal going round is followed exactly; not the hands, on the grips in every
  clip (eased, they came off them by up to 17 cm for a fifth of a second at each change), and a rider
  within ~40 m is posed every frame (every other one, the bars turned between poses); the hands are
  checked every frame round both laps (test/riders.test.js). So he sits on it, his legs either
  side of it, whatever his body, however it leans, steers, wheelies or flies. The clips themselves
  are baked onto the same points (the legs solved to the pegs and the pedals: pose `lFT`/`rFT`),
  so the Rig's preview of them sits astride too. Getting off (render/enemies.js): the mount clip
  back, from the saddle down beside it on its left (`dismountPose`, `DISMOUNT_T`).
  The stand-ins (far off, or before the sculpted figures load: render/crowdFigures.js pose
  `astride`, the plain soldier) sit astride it turned with it, the knees bent forward either side,
  the feet down by the pegs, pedalling in turn on a bicycle (render/enemies.js `bikeStandIn`).
- **Skills** (ai/skills.js 'vehicles': cycling, cars, motorcycles, off road, stunts, shooting from
  the saddle; ai/riding.js): a man takes a drive seat only of what he has learnt (`mayDrive`, in
  `boardCar`); you may, unskilled, and it wobbles. With the stunt skill he runs at a bike and
  vaults on (`startVault` / `stepVault`); with shootWhileRiding he fires from it, his rounds
  scattered by `rideSpread` (one hand, its speed, in the air: ai/soldier.js aimPoint).
- **You** (walk/bikeRide.js): E by it, W/S throttle and brakes (S at a standstill: walk it back),
  A/D steer (it leans), Space hop (held: wheelie), click fires one-handed, R the engine, E off.
- The showcase: `motocross` (a dirt track with kickers, a rider lapping it, a stunt rider vaulting
  onto a bicycle, a spare motorcycle for you). Tests: test/motorcycle.test.js, test/riders.test.js
  (round the lap, over a kicker, stopped: the hips on the saddle, the feet on the pegs, the hands on
  the grips within 3 cm; the cyclist's feet on the pedals; a tall and a short body; the stand-ins
  astride).
- **What they look like** (rig/motorcycleMesh.js on rig/bikeKit.js; the report: "the motorcycle
  and bicycle models are crude: boxes, flat panels, a block engine"). Built on `BIKE_GEO`, so the
  rider still fits: the grips where `gripAt` has his hands, the pegs and the pedals (`pedalAt`)
  under his feet, the saddle's top at `seatTop` (the mesh's `points` say where; the tests hold the
  drawn parts round them). The motorcycle is an air-cooled trail / enduro bike: a tubular steel
  frame (the backbone, the split down tubes cradling the engine, the rails to the swingarm's pivot
  plates, the subframe) with a rippled weld bead at each joint; an upside-down fork (black outer
  tubes in orange triple clamps, gold inner tubes, the axle lugs, the guards); a box-section alloy
  swingarm and the rear shock with its coil spring, preload collar and piggyback; the engine (the
  crankcases, the clutch and ignition covers and their bolts, the finned barrel and head, the plug,
  the carburettor and its boot to the airbox, the kick starter, the gear lever, the brake pedal);
  the header (bronze and blue from its heat near the port) round to the silencer, a heat shield; a
  shaped tank and its radiator shrouds (an angular outline: a straight top along the tank, a raked
  front edge, the scoop's point low at the front, a cut-back rear; wrapped onto the tank's side at its
  top and flaring out over the radiator; a white band raked back, a dark pinstripe and the black
  scoop on it: they read as flat round discs with a white slash), the seat (rounded foam, its cover), the side panels and the number
  plates with their digits, the high front mudguard, the tail, the rear plate; knobbly tyres (rows of
  tread blocks), 36 crossed spokes, the hubs, wave discs and calipers; the chain's plates and
  rollers round both sprockets; the bars with grips, levers, the master cylinder, mirrors; the lamp
  in its mask. The bicycle is an aluminium hardtail: welded tubes, a rigid fork, spoked wheels with a
  fine tread, disc brakes, the chainring on its spider and the cranks turning, the pedals kept level,
  the chain over the nine-speed cassette and through the rear derailleur's jockey wheels, the front
  derailleur, the saddle on its rails and post, flat bars with grips, levers and a shifter, the
  cables, a bottle in its cage.
  - **Cheap**: each moving group (the frame, the steering, each wheel, the cranks, each pedal, the
    side stand) is one merged, indexed geometry, and every part's look (painted plastic with a clear
    coat, brushed and anodised alloy, chrome, rubber, the lamp's and the tail light's glow, the mud) is
    in its vertices: `color`, `aPbr` (roughness, metalness, mud, clear coat), `aEmit`. One material
    for every bike (`bikeMaterial`: one shader program), so a motorcycle is 5 draw calls and a
    bicycle 8, near or far. The mud is laid by the shader as splashes from a noise of the part's own
    position (it sticks to a turning wheel), more on the tyres and the lower parts (`aPbr.z`: the
    part's share × how low it sits), matte and without metal or clear coat under it.
  - **Level of detail**: a near build and a far one (half the spokes, thicker; no tread blocks, chain
    links or small parts, fewer sides: a fifth of the vertices; with no spokes a wheel read as a dark
    disc, and the lowest tier draws only the far build), switched as the frame is drawn by the camera's
    distance (`BIKE_LOD`: 18 m at medium, 30 m on high and ultra; a long lens brings it nearer).
    By the tier (render/quality.js `carBody`, render/cars.js `setQuality` builds the bikes again):
    the lowest only the far build; medium and low the near one at 8 sides a tube; high and ultra 12
    sides, finer rings, and `MeshPhysicalMaterial`'s clear coat on the paint. At medium: a
    motorcycle 74k vertices near, 17k far; a bicycle 58k and 7k.
  - Every two-wheeler drawn is this one: render/cars.js builds it for any car with `c.bk` (the
    motocross's bikes, an agent's or a squad's motorbike: ai/agents.js `VEHICLE_TYPES.motorcycle`,
    models/motorcycle.js); the city's traffic has no two-wheelers.
  - Tests: test/bikeLook.test.js (the grips, pegs, pedals and saddle on `BIKE_GEO`; the draw calls
    and vertices at medium; near and far; the looks in the vertices; render/cars.js at the tier).
- **The rider's kit on his bent back** (operator/kitFollow.js; the report: "the rider's backpack and
  slung rifle float detached above his back when he bends to the bars"). The kit on the chest bone
  (the pack and all on it, the carbine across the back, a rifle put on the back, the flame
  trooper's tanks, the grenades on the carrier) and the long gun on the weapon bone while it is
  slung was rigid on its bone, but the torso's skin is blended between the hips, the spine and the
  chest by height (operator/rig.js `trunk`): bent to the bars by `reachFor` his back folded between
  those bones while a 45 cm pack, its bottom down by his hips, swung out with the chest alone (15 cm
  off his back). Now every frame, after the pose is final, each such part is moved by the rigid
  motion that best puts it back on the skin: 32 of its own vertices (and its long axis' ends) are
  taken back to the rest figure from where the chest carries them and skinned as the torso's skin
  there is (the same weights, the same bones' matrices, a body's maps included), and the part is
  turned and moved by the least-squares fit of the one set onto the other (Horn's quaternion; a
  first version only swung its long axis onto two skinned end anchors, which left the pack's
  bottom 8-10 cm off a kneeling or riding man over the clips' whole loops). The correction goes into
  the part's own matrix while it is on the bone it is worn from (its position, quaternion and scale
  untouched: putting it on, setting it down, fitting it to a body see what they set). Measured as
  the pack's vertices against the skin under them, worst over the lap and over each clip's whole
  loop (90th percentile / worst): on the bike 7 / 11 cm (rigid 14 / 18: its bottom lifts off his
  seat as a pack's does when a man leans forward, its middle stays on his back), kneeling to aim
  4 / 9 (rigid 9 / 12), the mantle and the climbing jump 7 / 10 (rigid 10 / 14), prone and crawling
  under 1 cm; the slung rifle on the pack within 3.5 cm. (Looped clips start at a random time:
  the test seeds the random and samples each loop through.) Tests: test/kitFollow.test.js.

## The people in a vehicle: getting in, seated, and a crash

### Getting in and sitting

- **Getting out** (sim/occupants.js `exitSequence`; the clip operator/rig.js `carExit`): seated,
  his left hand to the inside handle and the door pushed open (`ALIGHT.open` 0.6 s, his weight off
  the seat at its end), the legs swung out, a duck under the frame and up onto his feet beside the
  door, turned out of the car (`out` 1.1 s), then turned back to it and the door pushed shut
  (`close` 0.7 s); an `alighted` event. A squad arriving by car (ai/squadVehicle.js arrive) gets
  out so when the car is stopped in a world.
- **Getting in** (sim/occupants.js `boardSequence`): a crew set to walk in (a vehicle's
  `crewBoard`: 'walk in') walk up to the doors of their seats, **round the car, not through it**
  (`aroundCar`: from the far side or past an end, by its corners, 0.6 m clear of them, to the
  door's side). At the door each reaches for the handle and pulls the door open (the SUV's door
  swings on its hinge; a car without hinged parts: `c.doorOpen`), turns, **ducks** at the door
  frame (the first `SIT_DUCK` = 0.3 of the sit: operator/rig.js `carEnterPose` bends him over),
  goes in under it and down onto the seat, then reaches out and pulls the door shut
  (`carDoorClose`). Then he is in it (sim/cars.js `boardCar`), and the driver drives off (its
  route, its orders). The phases' lengths: `BOARD` (reach 0.5 s, open 0.55, sit 1.1, close 0.8).
- **Seated** (operator/rig.js `carClipPose`): the hips low on the cushion, the knees up a little
  (clear under the wheel), the feet forward on the footwell floor, the back against the seat back
  (`RECLINE` 0.3 rad, the head brought forward again to look level). The driver (`carDrive`)
  holds the steering wheel where it is drawn (`CAR_WHEEL`: its centre, rim and column tilt in the
  figure's space, render/cars.js draws it at the same place), both hands on the rim at the
  wheel's angle, hand over hand past ±`WHEEL_HOLD`; a passenger (`carSit`) has his hands on his
  thighs and looks about. In the plain car (models/car.js `DASH`) the dashboard is a shelf under
  the windscreen with the footwell open under it and the front seats 0.85 m back from the firewall:
  his knees under the dash, his toes short of the firewall. The cushion's top (sim/cars.js `carSeats`) is 0.48 m in a car (its
  1.45 m roof), 0.6 m in the SUV (its floor along the sills at 0.36 m); the figure's feet go
  `SEAT_DROP` = 0.45 m below it.
- **Drawn seated whatever AI he is under** (render/enemies.js `carSeated`): a man in a car's
  seat whose clip is a car clip is drawn with that clip at its phase, turned with the car (its
  yaw, pitch and roll), not with his AI state's clip (a guard who walked up and got in stood up
  in his seat, his head out through the roof).
- Tests: test/carSeat.test.js (in every seat of the car and the SUV his crown, shoulders and knees
  inside the cabin, his ankles on its floor; the hands on the drawn wheel, straight and turned;
  getting in to every seat from either side round the car, ducking, the head never through the
  roof; render/enemies.js draws him with the car clip), test/occupants.test.js.

### Getting in and out by the rigged clips (PLAN3 DA)

- **One clip for a person and a part together** (rig/rigParts.js, sim/boarding.js `startRun` /
  `stepRun`): a vehicle kind's getting-in and getting-out clips, the same the Rig shows and edits
  ([editor-and-tools.md](editor-and-tools.md#vehicle-parts-doors-and-getting-in-and-out--parts-rigpartsrigjs-rigrigpartsjs)):
  the door's (hatch's, step's) openness keyed over time, the person's place on a line from his stand
  outside the seat's door to the seat (in, up for a climb, his turn) and his figure's clips, and its
  sound cues (the latch, the creak, his steps, the slam, a tank's engine). The seat logic stays the
  vehicle's: the run calls its `onSeat` at the clip's seat time (sim/cars.js `boardCar`, `leaveCar`).
- **The cars and SUVs** (sim/occupants.js): after the walk round the car, `stepBoarding` and
  `stepAlighting` play `car.getIn` / `car.getOut` (its door by `setDoor`, `DOOR_OPEN` 1.15 rad at
  openness 1); the phases (`reach`, `open`, `sit`, `close`; `open`, `out`, `close`) are the clip's
  named stretches, the times as before (`BOARD`, `ALIGHT`).
- **The squads mounting up** (ai/squadVehicle.js, ai/vehicles.js `boardingRun`): at the door each man
  plays his vehicle's clip (a car's, an SUV's, a van's, a tank's hatch, a boat's gunwale step, a
  helicopter's skid and sliding door: each adapter's `rigKind` and `setPart`) instead of crouching a
  second and being put in his seat; seated (`V.board`) at its end. A vehicle with no clip: as before.
- **You** (walk/boardClip.js `PlayerBoard`): E at a car, a landed helicopter or a boat plays its
  getting-in clip from your eyes (the door opened, in, seated, shut), then you are at the wheel, the
  controls or the oars (walk.js `boardCarNow`, `boardHeliNow`, `boardBoatNow`; a saved game puts you
  back in at once).
- **Their parts in the world**: a car's doors as sim/suvParts.js has them; a helicopter's sliding
  doors through `doorsWant`; the rest in the vehicle's `rigOpen` (by part id, 0..1).
- Tests: test/occupants.test.js and test/carSeat.test.js (as before, now by the clip),
  test/rigParts.test.js, test/rigBoardAI.test.js, test/soundtrack.test.js.

### The mirrors (PLAN3 EQ)

Every car, SUV, van, truck and bus has its door mirrors and (but a truck) the inside one, placed by its body,
aimed for the driver's eyes, adjustable and folding, broken by rounds, blows, bodies, other cars and crashes
(cracked, burst into shards you can pick up, snapped off to hang on the cable, torn off to fall); their glass is
one of the reflecting surfaces drawn by distance. Driving: V the driver's seat, Z / X / C a glance at the left,
right and inside mirror, I J K L adjust it, M folds them; F strikes one on foot. See
[performance-and-rendering.md "Reflections by distance, and the cars' mirrors"](performance-and-rendering.md#reflections-by-distance-and-the-cars-mirrors-plan3-eq).

### A crash, and what it does to the car

- **Seen** (`crashWatch`, every step for every car): the vehicle's speed along itself over the
  last 0.4 s; a drop of more than `CRASH_DV` = 4 m/s in that time starts a crash (a hard stop
  loses at most ~3.2). Its **Δv is the whole pulse's**: from the fastest speed of the 0.15 s
  before it to where the drop ends (the slowest, or bounced back), not the first frame of it (at
  60 steps a second a wall's pulse is two or three frames, and the first alone is past
  `CRASH_DV`: taken there, a 10 m/s ram counted as 4 and threw no one out). An event `crash`
  (its Δv) goes into `world.events`. A car **put** somewhere (a film's jump, a reset), its move in
  a step far past what its own speed carries it (`TELEPORT`: speed + 25 m/s, + 1 m), is no speed:
  the watch starts over there (the office film's van jumped back to the motorway read as a crash
  of 3400 m/s: engine dead, windscreen crazed, steaming before the film began). Nor is a drop the
  car's own (physics) speed does not share: a stalled frame, longer than the step its physics took,
  read as every car on the road losing 7 m/s at once while a place loaded.
- **Held air**: a wreck's steam and smoke, and a running engine's exhaust, go into the air only
  while it moves: in a place a film holds (`sim.thermoHold`) nothing carries them off, and what
  went in piled up in the cells it passed (a wall of it along the road, 0.03 kg/m³ and growing).
  Held, the exhaust is stepped with the motion for its look only (its puffs: render/carWinter.js).
- **What the car takes** (sim/suvParts.js `crashDamage`, any car, the SUV, a truck, a tank; a
  lighter knock on one of the SUV's parts is its `suvImpact`, above), by the Δv (a tank's over its
  armour, 8×); a new crash cannot start within 1 s of the last:
  - **the crush** (sim/crashDeform.js `recordCrush`): the crumple zone pushed in ~4 cm per m/s
    (`CRUSH_PER_DV`), front (`c.wreck.crush`) or rear (`crushRear`) as it was hit, a second crash
    adding to the first as energies do (√Σd², at most a quarter of the car's length), each blow
    kept in `c.wreck.hits` (where, how hard);
  - **what comes off** (`tearOff`; not a bike's or a tank's): the headlight on the side hit from
    6 m/s, both from 9.5, the bumper from 8, the SUV's mirror from 10 and its bonnet from 16. Each
    flies on as a body of its own (`world.carParts`, an event `carPartOff`), the car lighter by it;
  - **the engine bay**: from 6 m/s frontal the radiator holed (the coolant runs out: steam over the
    bonnet, the engine runs hot and seizes in a minute or two) and the airbags fire (not a bike's or
    a tank's); from 9 m/s frontal the **engine** pushed off its mounts and the fuel pump cut (it
    dies and will not start: `c.dead`, smoke from the bay; the AI at the wheel gives up its route);
    coolant (7 l) and oil (3 l) spread in puddles under it (`stepLeak`, at most six);
  - **the wheel** at the corner it hit (the more off-centre the worse) **bent** from 4.5 (it pulls
    to that side, ≤ 16 m/s) or **broken** from 9.5 (the rim on the ground: it drags and pulls hard,
    ≤ 5 m/s; the SUV's tyre flat). A lighter hit leaves it drivable but hurt: a top speed
    (36 − 2·Δv m/s, at least 6), a pull, a drag (`wreckInput`, on whoever drives: an AI's controls
    or yours). An event `carDamage` says what went;
  - **the glass** (sim/crashGlass.js): the windscreen is laminated. A head that hits it in a
    frontal crash from 5 m/s (someone unbelted in a front seat) **crazes** it (`burst`: a star
    where the head struck); from 9 m/s it is **shattered** (140 crumbs fly); a body going through
    it tears a hole of ~0.34 m (`windscreenThrough`, 260 crumbs more). The side windows are
    tempered and go into cubes (900 a pane): the front one on the side hit from 8 m/s frontal, both
    from 11; the front and rear on the side of a side impact from 4. Each break makes a shatter's
    sound.
- **Drawn** (render/cars.js with render/crashDamage.js, once per crash, not every frame): the
  body's mesh crushed as the sim has it (`deformBody`: the front pushed back and flattened onto
  what it hit, the metal folded, the bonnet tented, the wings bowed out, the grille dished in; past
  0.28 m the A-pillars' feet pushed back); the parts torn off hidden; a crazed windscreen
  (`crazeWindscreen`) or a shattered one, a spider's web from where it was hit with petals and a
  hole where a body went through (`shatterScreen`); a broken side window gone from its frame; the
  airbags (full in 30 ms, limp over half a second); a bent or broken wheel toed in or out and the
  body sagging onto a dropped corner; the puddles; the steam or smoke over the bay.
- **On the driving HUD** (walk/carDrive.js): the engine dead and why, a wheel bent ("pulls") or
  broken ("dragging"), the radiator holed, the top speed left.

### The people in a crash

- **Everyone** in it feels the jolt (its g from the Δv). Injuries are scored per body region on
  the AIS scale and summed as an ISS (sim/injury.js): dead with any AIS 6 or an ISS of 50 or more,
  critical with an AIS 5 or an ISS of 25 or more, serious with an AIS of 3 or more or an ISS of 9 or more; his
  health follows the ISS. An event `injured` or `killed`; the inspector
  (sim/inspectVehicles.js `describePerson`) lists his injuries, the ISS and his state.
- **Belted** (the vehicle's `belts`, on by default, or the man's own `belted`): held by the belt
  (`beltInjuries`): an airbag's grazes from 6 m/s, whiplash from 7, a belt bruise from 9, the
  sternum from 11 and ribs from 14 (14 and 17 with the airbags), a concussion from 13 without them.
- **Unbelted**: into the wheel, the dash, the seat in front (`dashInjuries`: the thighs at the Δv,
  the chest and the head at most of it, softened by an airbag), and in a frontal one from
  `EJECT_DV` = 7 m/s (25 km/h) **out through the windscreen** (not a tank's crew: a hull, no
  windscreen). His body is then an **articulated ragdoll** in the sim (sim/bodyRagdoll.js
  `throwBody`: the rig's own bones, 80 kg, in a physics world of the sim's, the car's cabin a
  kinematic hull shaped by its crush). It starts doubled over at the cowl in line with where his
  head breaks the glass (the hole torn, `windscreenThrough`), each part keeping most of the Δv
  relative to the car (0.7 of it for a shin, 0.97 for a forearm), thrown up a little
  (1.5 + 0.12·Δv m/s) and tumbling forward. Every blow on the way (the glass, the bonnet, the wall,
  the ground) is scored on the part it lands on by its speed or force (injury.js `blow`: the head
  from 3 m/s, the neck, the chest, the pelvis, the femurs, the shins, the arms; softened by what it
  hits: glass, steel, an airbag), and sliding faster than 3 m/s grazes. At rest he lies dead, or
  critical (stirring now and then), or gets up after 6 s. An event `ejected`.
- **Drawn where the sim has him** (render/enemies.js): the sculpted figure posed from his body's
  bones (`m.body.bones`: operator/ragdoll.js `simBones` → `applyBones`, blended in over 0.1 s);
  a stand-in (before the figures have loaded) from the same bones (`posePlain`), and the far
  crowd's figure turned with his torso (render/crowdFigures.js). The same stand-ins sit in a car's
  seats in its clip's pose (`carRest`) and on a chair, sofa or bed body (`restPose`, the hips
  0.47 m over the floor), as the full figures do.
- **On the test track** (`suvTrack`) the SUV's driver walks up and gets in unbelted: at the ram
  into the wall (at ~15 of the 16 m/s its waypoint asks: a driver going straight at it, ai/carDriver.js `direct`, does not ease off for the line he takes in) he goes through the windscreen and the engine dies.
  The SUV's empty mass: its `mass` param, 0 (the model's default, "by its size", as the editor
  fills it in) its own 2.1 t (sim/suvDynamics.js `suvSpec`; taken as 0 kg the parked SUV had no
  mass or inertia and went to NaN on the first step with its driver in: he vanished as he sat
  down, and the car with him; test/occupants.test.js builds it with the editor's params).
- Tests: test/carCrash.test.js (the SUV track's ram as the browser steps it: the driver out
  through the windscreen, the engine dead; a light bump: dented, still drivable, slower and
  pulling; a hard one belted: he stays in, hurt little, the AI gives up; the harm by Δv: a tank
  hardly notices, a corner hit bends the wheel there), test/crashDamage.test.js (a 40 km/h wall
  crushes the front by the crush depth, the rear untouched, a second crash deepens it; an offset
  blow its own side most; what comes off flies with the blow; the windscreen crazed, shattered or
  holed, the side windows into cubes; drawn once per crash), test/bodyRagdoll.test.js (the sim's
  ragdoll is the rig's; thrown at the car's Δv, tumbling and sliding to rest within its joints'
  limits; the injury thresholds; unbelted into a wall at ~40 km/h: thrown out, dead or critical; a
  slow bump: unhurt; out through the hole his head tears; drawn where the sim has him),
  test/carSeat.test.js and test/seatPose.test.js (the stand-ins seated in every seat, on a sofa,
  lying on a bed), test/occupants.test.js.

## The railway: trains between the Port city and Eastgate

The Port city world's double-track electric line (src/rail/line.js: tracks per place, chained;
stations, signals, the level crossing, the crossovers; its models and drawing in models/rail.js,
render/rail.js, render/railTrain.js; the line, stations and cars as built, and their walk bodies:
[The world](world-and-places.md#the-railway-the-port-city-to-eastgate)) with its trains running
(src/rail/trains.js `attachRail`, `stepRail`; the service `railService()` on `world.rail`): a clock-face service both ways,
units with their dynamics, fixed-block signals, the level crossing's barriers and the lane's cars,
doors, people boarding and riding (travellers and the cities' commuters), you on board as on a
moving platform, at the controls in the cab, and the world changing place with the train you ride.

### Routes (src/rail/route.js)

- Both stations are termini with a **scissors crossover** in the throat (line.js): X, the
  arrivals' diagonal, from the track in from the line onto the other one; Y, the departures', from
  the other platform road (run against its track's direction) onto the track out. A train comes
  in at either platform (straight on along its own track, or over X) and leaves from the one it
  came in at, the other way (its driver walks to the other cab: the last car is the first): from
  the platform of the track out straight along it, from the other back along its platform road
  (its starter facing that way: a signal's `dir` −1) and over Y. The two diagonals cross each
  other in the middle: one piece of track for the blocks.
- Each unit has its platform at both ends (timetable.js `PLATFORM`: unit 1 platform 2, unit 2
  platform 1), so a station's departures alternate between its two platforms. Four routes,
  `east2`, `east1`, `west2`, `west1`, each one distance x from its departure platform's buffer
  stop, e.g. `east2`: A@city → A@railway → A@city2 straight on to Eastgate's platform 2;
  `east1`: B@city back from its buffers → Y@city → A@city → A@railway → A@city2 → X@city2 →
  B@city2 back to its buffers. 930–931 m each: the city 0–165, the railway 165–765, the other
  city 765–930. `routeAt(route, x)` gives the track and s, the point, the way of travel and its
  grade. A train in at a platform (its head at `arr` ≈ 923 on one route) stands at `dep` = 68.5
  on the next one out of it: its far end, 2 m short of the platform's buffer end, 61.5 m
  (3 × 20.5) back.
- Along it, by x: the speed limits (the least of each track's ranges: 30 km/h along the
  platforms and over the crossovers, 40 in the cities, 60 near the railway's ends, 100 on the
  line), the signals facing its way (a starter, the crossing's signal, the block signal half way,
  the home before the far throat), their blocks (from each signal to the next, the last to the
  buffers: pieces of track `{ track, lo, hi }`), the crossing, the places.

### Dynamics and the driver (src/rail/dynamics.js)

- The unit: a 3-car EMU, 132 t empty (+75 kg a passenger), a rotating-mass factor of 1.06.
  Traction: 150 kN to the base speed of 20 m/s (≈ 1 m/s² on the level), constant power beyond
  it (3 MW: the force falling as 1/v; 0.6 m/s² at 27 m/s). Davis resistance
  R = 2200 + 32 v + 6.5 v² N (8 kN at 100 km/h). The grade: m g · grade. The brake: a
  deceleration asked of it, the service brake up to 1.0 m/s², the emergency 1.5.
- The automatic driver plans to a braking curve below the service brake (0.75 m/s²): for each
  thing ahead (a lower limit starting, a red signal, the stop at the platform) the speed from
  which it can still come down to it, √(v_t² + 2 b d); it drives to the least of them and the
  limit it is in (held until its tail is out of a lower one), its effort changing at a jerk of
  0.8 m/s³, and on the last approach brakes just as hard as it takes (v²/2d) to stop at the mark.
- The run, alone on the line (timetable.js `runProfile`: the same driver, the same dynamics, in
  0.05 s steps): 79.5 s from the Port city's platform to Eastgate's (79 s back), 84 km/h at
  most (the 100 km/h stretch is short), stopped 1 cm short of the mark.

### Signals (fixed block) and the level crossing (src/rail/trains.js)

- A unit coming within 650 m of a signal asks for its block. It is given it (the signal clears
  for it) when no other unit stands on any of its pieces of track or holds a block sharing one
  (the crossover and the platform road in a throat are shared by the two routes: an arrival waits
  at the home signal while the departure is still on them). A unit given no block stops 8 m short
  of the signal (its driver's braking curve); it lets each block go once its tail is past its
  end. The starters clear at the departure time, the doors shut and locked; the crossing's
  signals only with its barriers down. The aspects (world.rail.aspects: red, yellow when the next
  is at red for it, green) light the signals render/rail.js draws.
- The level crossing (the lane across both tracks in the railway place): its lights start
  flashing (4 s), its barriers come down (6 s) when a unit comes within reach (its braking
  distance and 16 s more at its speed, at least 260 m; a unit about to leave a platform within
  400 m of it: 15 s before), stay down while one is on it or coming, and lift (6 s) 4 s after the
  last one is past. world.rail.crossings: `down` 0..1, `warning`.
- The lane's cars (the railway place's: a few, every 12–40 s, at 43 km/h): short of their stop
  line they stop there while the barriers are not up (and queue behind each other); one already
  past it when the lights start drives on and clears the crossing.

### The timetable and the boards (src/rail/timetable.js)

- Departures from both termini at the same minutes: every 15 minutes 06:00–22:00, every 30
  05:00–06:00 and 22:00–00:30, none 01:00–05:00 (the units stabled at the platforms), by the
  world's clock (seconds since the year's first midnight, as the cities' life counts them). Two
  units: at each departure the one at the Port city leaves east and the one at Eastgate west;
  they pass on the line and each turns round at the far end, waiting there, doors open, for its
  next departure. The scheduled run: the profile's time plus 6 s of recovery, rounded up to the
  half minute (90 s).
- A unit held (a red, the barriers not yet down, the doors held, you at its controls) is late; its
  delay carries on to its next departure, which is no sooner than 45 s (DWELL_MIN) after it came
  in. `schedulePos(k, t, delay)`: where the timetable has unit k at t (the profile shifted by its
  delay): its trip, route, x, v, phase (dwell, run, in).
- The departure boards (trains.js `board`; world.rail.departures for the stations' screens and
  the hall's board): the next trains, their platform, and live: Boarding, Doors closing,
  Departed, or the expected time when its unit is late (`expectedIn`: what is left of its run's
  profile from where it is, and the turn round). Worked out each second; `world.rail.boardsRev`
  bumped only when what they show changes, and the screens (render/rail.js) redraw then as well
  as on the minute: a handful of redraws round a departure, none in between.

### In the place you are in, and in the others

- One service for the world (like a city kept going), attached to every place of the Port city
  world (sim/createSimulation.js: world.rail) and stepped by whichever is the one running
  (sim/simulation.js `stepRail`, before the city's life). Its clock: the world's when that runs,
  else on by the steps; the cities' life follows it (src/city/life.js stepCity), so a city you
  come back to after a while has its people where their plans have them by then.
- A unit whose way (from its tail to 520 m past its head: it must see the signals in time) is not
  in the place you are in is where the timetable has it: pure arithmetic, no physics, no signals.
  In the place (or coming into it) its dynamics run, its automatic driver (or you) at its
  controls. Leaving the place it goes back to the timetable, its delay how far behind its profile
  it then is.
- Each car's pose: its middle between its bogies (±7 m) on the route, turned to the track there
  (the crossovers' S curves), tipped to its grade; turned round (u.flip) after each trip, the
  physical cars keeping their frames (you stay in yours).
- In the world (src/rail/aboard.js): each car near the place is a walk body (trainData.js
  carColliders: its floor level with the platforms, walls, door leaves left out on the
  platform's side while open, seats, the cab's desk and partition) and its seats are world.seats;
  the same objects from step to step and from place to place, moved with the car. render/trains.js
  draws each unit near the place with the EMU's model, its doors as they are, its destination on
  the cab's display; and the lane's cars.

### Doors, people boarding and riding (src/rail/riders.js)

- At the platform: the doors open on the platform's side (worked out from the platform's side of
  its track and the car's yaw) 2 s after the stop, the chime 18 s before the departure, shut over
  2.5 s from 12 s before it; locked shut while the unit moves (no traction with a door open).
- Travellers for each departure (2–4 by day, 6–10 in the rush hours, 1–2 late), at the
  station's entrance 2–7 minutes before it: through the hall (to the platform their train leaves from: to platform 2 up the footbridge,
  over the tracks and down to platform 2), to a spot on the platform by where a door of the train
  will be (the trains stop at their mark: their doors are known), waiting there; when a unit
  stands at the platform with its doors open, to the nearest door, in, along the car to a free
  seat (every seat taken before anyone stands), else a place to stand in a vestibule or the
  aisle; riding in the car's frame; at the other end, once the doors open, out of the nearest
  door, along the platform and out of the station. Their places are a function of the clock and
  the train; the near ones (within 70 m, at most 40) are people of the world (world.enemies
  civilians: walking, standing, sitting).
- The cities' commuters (src/city/life.js, a city on the railway: `railCity`): about one in
  twelve of the office workers works in the other city (r.job.away). Their working day: up,
  breakfast, to the station's entrance on the north street, by train (railTrip: the same way as
  the travellers'), work there (away: out of this city's sight), back by train in the evening and
  home from the station. In the Port city 15 of 300 residents commute to Eastgate.

### You on the train (walk/trainRide.js)

- No firefighter's kit in the Port city's places (the scene's `walkKit`: 'civilian'; walk/walk.js
  `civilian`): no breathing set, mask or helmet lamp, and the HUD a passenger's readout
  (trainRide.js `riderReadout`): on a train its number and where it goes, its speed, the next
  stop with its platform and when it is expected in; standing at a platform, when it leaves; your
  health only when you are hurt. The firefighter's HUD (air, gas, visibility, the hose) only where
  he wears the kit.
- Riding: a car is a moving platform. Standing in one, where you are in it is kept in its own
  frame from frame to frame (`rideBody`, `noteBody`): you go and turn with it; you walk about in
  it (its walls, seats and doors stop you), sit on a seat (E), look out of its windows.
- Boarding: walk in through an open door (level: the platform is the car's floor), or E at one
  (in to the vestibule; E inside by it: out onto the platform).
- The cab: E at the driver's seat of the leading cab of a unit in the place you are in, and you
  drive it: W/S (↑/↓) the one lever (power up, brake down, coasting round the middle), Space the
  emergency brake; the desk's display: the speed, the limit, the lever, the next signal and its
  aspect, the doors, the time to departure. The train protection is not yours: coming up to a red
  too fast to stop within its overlap, or past one, the emergency brake (TPWS); over the limit by
  10% the brake; the vigilance: no control touched for 60 s, its alarm, 5 s more, the emergency
  brake. Full brake at a stand resets it. E again: back to the automatic driver.
- Into the next place: when the car you are in runs out of the place you are in, the world
  changes place with it (main.js `followTrain`: activateZone, the service attached there): the
  car's body the same object, now in the new place's frame, you where you were in it; the place
  ahead built in the background (sim/prebuild.js) before the train gets there. The boards are the
  service's wherever you are.

### Cost

- The service's step (node, 1/30 s steps over six minutes round a departure, including the
  world's lists, the signals' aspects, the boards and the near riders): 35 µs on average in the
  Port city (one unit under its dynamics, the other by the timetable), 22 µs in the railway place
  (both under their dynamics); by the timetable alone ~25 µs. 0.5 ms is the test's bound.
- Tests: test/railTrains.test.js (the EMU's traction and resistance; the timetable; a run from
  the Port city to Eastgate on time, accelerating at ~1 m/s², cruising, braking at the service
  rate, stopped within ±0.5 m (1 cm); the doors on the platform side only, only when stopped; a
  red signal stops a following train short of it until the block clears; the barriers down
  whenever a train is on the crossing, up after; the lane's cars stop at them; units not
  simulated where the timetable has them; the board's live delay; the cost),
  test/railRiders.test.js (boarding through the doors, every seat taken before anyone stands,
  out at the other end; a commuter by train to Eastgate and at work there; you boarding, seated,
  going with the train and into the railway place with it, where you were in the car; driving
  from the cab, the protection stopping you at a red).

## The frigate (src/ship/frigateLayout.js, models/frigate.js, render/frigate.js)

A Spanish frigate of the 1780s, after the Fregata Siglo XVIII replica, at the docks of the Fantasy
world (`?scenario=frigate`; place `frigate`, its label *Frigate (at the docks)*): 46.2 m on deck,
11.5 m in the beam, 5.35 m draft; 26 eighteen-pounders on the gun deck under the upper deck, ten
eight-pounders on the quarterdeck and forecastle; three masts with tops, topmasts, topgallants
and their yards; square sails on the fore and the main (course, topsail, topgallant) and a
mizzen topsail, a spanker on the mizzen, three jibs and three staysails. She rides head to the
east in the deep bay south-west of the village (8.7 m of water under her at the shallowest, to
17 m), sheltered by the village's coast to the north and the great forest's to the south-east,
her starboard side to the stone quay of the docks, a brow from the quay up to her entry port (the
road from the village square comes down to it; [the docks](world-and-places.md#the-docks-and-the-shipyard-the-fantasy-world),
[the shipyard](#the-shipyard-a-damaged-ship-mended-srcshipshipyardjs)).
A boat at the village's landing stage (*Boat: out to the frigate at anchor*, E) rows you out: you
come up her starboard side at the entry port onto the gangway; E there takes you down into her
boat and ashore. Alongside the quay her boats are aboard (her launch on the booms over the waist;
the 2.4 m between her side and the quay is no place for a boat, and the brow serves her entry port).

**The layout is the contract** (`frigateLayout()`, plain numbers, no three.js; the model, the
drawing, the simulation of the sails, rigging, anchors and guns and the crew all read it). In the
ship's frame, metres: x forward, y up (0 the waterline at rest), z to port.

- `hull`: `halfBreadth(x, y)` (the midship section, a round bilge and a tumblehome over 1 m, fined
  to the stem, full in the bow, the run to the sternpost, the stern wide to its transom),
  `stemX(y)`, `sternX(y)`, `railY(x)`, `innerHalf(x, y)` (less the side's 0.3 m), the wales and
  the paint's bands; `deckOutline(y, x0, x1, inset)`, `inOutline`, `outlineArea`.
- `decks`: `gun` (y 1.5), `upper` (3.75, full length; the waist open from x −11 to 11),
  `quarterdeck` and `forecastle` (6.0, aft of −11 and forward of 11), the two `gangway`s along the
  waist at 6.0; each with its outline, its open hatches (holes), the masts through it, its clear
  height under the beams (1.8 m under every covered deck: the deck 0.25 and its beams 0.2 under it).
- `ladders`: companion ladders at 45° (a step a quarter metre up and along, so the voxels' stairs
  are walked up as any): gun deck to upper deck through the main, fore and after hatches; upper deck
  to the quarterdeck and to the forecastle at the breaks, both sides.
- `masts` (fore x 15.5, main 1.0, mizzen −14.0): `step`, `height`, `parts` (lower, topmast,
  topgallant: ends and radii), `tops` (the top: centre, size, the lubber's hole; the crosstrees),
  `hounds`, `cap`, `yards` (`{ id, x, y, lowered, length, radius, sail }`: y hoisted, `lowered` where
  a topsail or topgallant yard comes down to). `yards` by id; `spars`: the bowsprit (steeved 30°),
  the jib boom, the spanker's gaff and boom; `stays`.
- `sails` (14): `{ id, kind 'square'|'fore-and-aft', shape, corners, area, mast, yard, below,
  stay, halyard, sheets, tacks, braces, clewlines, buntlines, downhaul, outhaul, peakHalyard,
  brails }`: corners in the rest pose (set, the yards square): a square sail's `headL headR footL
  footR` (L port), a jib's or staysail's `head tack clew` (its luff on its stay), the spanker's
  `throat peak clew tack`. 1 386 m² in all (the main course 206 m²).
- `rigging` (262 lines): `{ id, kind, from, via, to, pin, sail, yard, mast, side, radius, length }`.
  Standing (no pin): shrouds (lower: 8, 9 and 6 a side, set up with deadeyes on the channels;
  topmast; topgallant), futtocks, stays, backstays, bobstays, the bowsprit's shrouds, lifts. Running
  (115, each from where it works through its leads, `via`, the blocks, to `to`, the pin it is
  belayed on): halyards (a course's jeers), sheets, tacks, braces, clewlines, buntlines, a jib's
  downhaul, the spanker's peak and throat halyards, outhaul, brails and sheet, the gaff's vangs.
- `pins` (302) on `rails`: pin rails along the bulwarks at the gangways' height from the
  quarterdeck to the forecastle, fife rails round the masts' feet; every running line on its own
  pin (the nearest free one to where it leads, on its own side).
- `ratlines` (12 sets): `{ mast, side, level 'lower'|'topmast', shrouds, spacing 0.38, rungs, corners }`.
- `guns` (36): `{ id, deck 'gun'|'upper', level, side, index, at (the carriage on the deck), port
  { centre, width, height, sill, head, lid { hinge } }, axis (out of the port), muzzle, breech,
  trunnion, carriage { front, rear, … }, recoil, weight, calibre, shot, length, crewSpots, rack,
  cartridges, rammer, sponge, tub }`. An 18-pounder: 2 130 kg, a 137 mm bore, 8.2 kg shot, 2.75 m
  long, 1.4 m of recoil, a crew of nine (the captain behind the breech, the loader and sponger at the
  muzzle run in, four on the tackles, a handspike, the powder boy); an 8-pounder 1 100 kg, six.
- `capstan`: at x −6.0 on the upper deck, 10 bars of 2.4 m (their ends sweep 2.75 m), the `drum`
  (radius 0.42, from 3.87 to 4.75 m: the cables come in at 4.4, the hawse holes' height), the
  `head` with its bar holes, four `pawls`, `haulPerTurn`. `bitts`: the riding bitts at x 13.4.
- `anchors` (the two bowers): `cathead` (inboard, end), `hawse { out, in, r }` (through the bow
  on the upper deck under the forecastle), `cable { path (ring, hawse out, hawse in, bitts, the
  drum's side), length 219 m, diameter }`, `anchor { weight 2 400 kg, shank, stock, arms, ring,
  crown }` (stowed at the cathead), `stopper`, `fish`.
- `wheel` (a double wheel on the quarterdeck, its axis along x), `rudder` (its axis up the
  sternpost, its chord, ±35°), `tiller`; `boats`, `booms`, `entry`, `lanterns`, `magazine` (the
  scuttle on the gun deck), `galley`, `pumps`, `hatches`.
- `crewStations`: `sails` (per line: the men tailing on along the deck from its pin, the task
  hoist, trim, brace or furl; per square sail the men out on its yard's footropes), `capstan` (two
  to a bar, the way they push), `guns` (each gun's spots), `helm`, `anchors` (catting, the stopper,
  the cable).
- `walkColliders`: `deck`s, the three `top`s (walkable outlines at a height, their holes),
  `ladder`s (and the entry from the water), `ratlines` (climbable quads up to the top or the
  crosstrees), `footrope`s, and what stands on the decks: `cylinder`s (the masts, the capstan) and
  `box`es (each gun run out, the wheel, the launch, the bitts).

**Her voxels** (models/frigate.js): the hull's side 0.3 m thick up to the rail, the transom, the
keel; under the gun deck the hold filled (ballast and stores: the sea never shows inside her; a
shell 0.75 m thick under the deck and inside her planking, hollow within: a round shot is spent in
half of it);
the decks a voxel thick, the companionways open, the stairs a voxel column a step; the masts'
feet; the capstan, the bitts, the galley stove, the wheel, the guns on their carriages (oak and
iron), the launch on its booms; the gunports cut through. All hidden (210 000 voxels at 0.25 m):
she is drawn over them. Her place: 53 × 15 × 31 m at 0.25 m since the docks were built beside her (it
was 53 × 15 × 17 m; [the docks](world-and-places.md#the-docks-and-the-shipyard-the-fantasy-world)), her waterline 5.75 m over its floor.

**Drawn** (render/frigateHull.js, render/frigate.js), in her frame, the textures in her own frame
too (`space: 'object'`: she may move):

- the hull (over its voxels through render/villageDrawing.js: each part chars, glows and burns
  away with the voxels under it; never shown as voxels far off): planking strakes lofted on the
  half-breadths (17 girth strakes under the waterline, level ones over it, so that the gunports'
  sills and heads are seams), butted every ~6 m and staggered, each plank a part with its edges set
  in (the seam); copper sheathing under the waterline, black wales and upper works, an ochre band
  along the gun deck's ports; inside red ochre, the ports lined, the rail capped. The stern: a
  rounded transom, the great cabin's gallery of seven lights between gilt mullions, a stern walk
  with its balusters, quarter galleries, the carved taffrail with the arms, three gilt stern
  lanterns. The bow: the knee of the head, the head rails, a crowned gilt lion leaping off the stem,
  catheads with gilt faces, the hawse holes lined with iron. The decks: 1 086 planks (instanced,
  one draw) over the pitch in their seams, beams and hanging knees under them, stanchions,
  waterways, coamings and gratings, the companion ladders, the cabin's bulkhead under the
  quarterdeck, breastwork rails at the breaks, the gangways' rails. Fittings: pin rails and fife
  rails, 302 belaying pins and a coil on every one in use, channels and chainplates, the riding
  bitts, the galley stove and its chimney, the pumps, the belfry, the binnacle, the skylight. On the
  gun deck: shot racks with their balls, cartridge boxes, rammers and sponges on hooks under the
  beams, match tubs, mess tables hung between the guns. The launch on the booms.
- the rig: masts (tapered, the hounds, iron hoops), tops (planked, rimmed, a rail on their after
  edge, trestle and cross trees), caps, crosstrees, the bowsprit (its gammoning), the jib boom, the
  spritsail yard, the martingale: merged. The yards, the gaff and the boom: one instanced spar.
  Every line (standing and running rigging, ratlines, footropes and stirrups, the deadeyes'
  lanyards, the anchor cables, each gun's breeching and side tackles): segments of one instanced
  tube (3 880), sagging by their length; blocks at every lead, deadeyes (instanced).
- the sails: one mesh, each sail a grid (15 × 13 square, 11 × 12 fore-and-aft) with uv in metres,
  its rest shape full (a square sail bellied forward, a course's foot cut up in a curve); the
  ensign (red, yellow, red) at the gaff's peak and a pennant at the main truck, streaming and
  flapping.
- what moves: the guns (instanced barrels and carriages), the gun deck's 26 port lids (instanced,
  ochre outside, red inside, hinged at the head), the capstan (drum, whelps, head, the cable's turns,
  its bars), the wheel, the rudder and tiller, the two anchors, the lanterns' glass.
  The guns, the anchors, the capstan, the port lids, the wheel, the rudder and the lanterns are drawn
  from their files, and the figurehead and the launch on the booms are parts of the hull made from theirs
  (FEAT-200, PLAN3 GW: the library's ships/parts/ship-gun, ships/parts/bower-anchor, ships/parts/capstan,
  ships/parts/port-lid, ships/parts/ship-wheel, ships/parts/rudder, ships/parts/gun-deck-lantern, ships/parts/stern-lantern,
  ships/parts/figurehead and ships/boats/launch, their files their source;
  `frigateParts` reads them once for every frigate, each piece in the frame the drawing moves it in:
  the barrel about its trunnions, its rig's `elevation` pivot; the carriage under them, where the
  layout has the trunnions on it; the anchor from its ring, its rig's `ring`; the capstan about its
  axis, its rig's `capstan`; the lid about its `hinge`, the wheel and rudder about theirs, the lanterns, lion and
  launch at their `mount`; render/frigateHull.js `buildFrigateHull(L, seed, P)` given the shapes). Till they are in they are drawn empty and fitted on the next frame
  (`fitParts`; the pawls' rim and the pawls merged with the rest of what stands still; a hull built bare is built
  again with the lion and the launch, `rebuildHull`, with the bare one's materials), and the
  scene waits for them (render/props.js `filesReady`). Their normals are the files' (creased at the
  library's 35°): the muzzle's face and the carriage's edges flat where the old lathes smoothed them.

**The boats' fittings** (render/rowBoatMesh.js): the oars, the rowlocks, the outboard, the canoe's paddle and the
sailing dinghy's mast, boom and tiller are the library's files (FEAT-200, PLAN3 GW: ships/parts/oar, ships/parts/rowlock,
ships/parts/outboard-motor, ships/parts/canoe-paddle, ships/parts/dinghy-spars), read once (`boatFittings`), each piece in the
frame its group moves it in (its pivot's): the oar about its rowlock (laid along the thwarts it is turned flat and
stretched to half the boat), the outboard in its steering frame with its shaft stretched to the transom's depth and
the propeller at its foot, the mast and boom stretched to the rig. Their hull, stripe, strake, transom, floorboards
and thwarts are the shape the boat floats by (sim/buoyancy.js rowBoatHull), drawn from it. A boat drawn before the
files are in gets them as they come (its meshes and materials made with it); the scene waits for them
(render/floats.js `filesReady`).

**For the simulation** (render/frigate.js `FrigateDrawing`, its group's `userData.drawing`):
`setYard(id, { y, brace })`, `setSpar('gaff'|'boom', { swing, peak })`, `setLine(id, points)` (a
line's segments spread over a new polyline), `linePoints(id)`, `sailGrid(id)`, `setSail(id,
positions)` (its normals made again), `setSailSet(id, amount)` (1 set; 0 a square sail rolled on
top of its yard, a headsail handed down its stay, the spanker brailed in to the mast),
`setGun(id, { run, elevation })`, `setLid(id, open)`, `setCapstan(angle, bars)`, `setWheel(angle)`,
`setRudder(angle)`, `setAnchor(id, matrix | null)`, `setLanterns(glow)`. The model's `sails`
parameter (set, furled) is how she is drawn until they are worked: at anchor, furled.

**Level of detail** (`FRIGATE_LOD`, by her size on the screen): 0 everything; 1 (under ~200 px)
the ratlines, lanyards, footropes and the hull's fine detail off, no shadow from the lines; 2
(under ~55 px) the running rigging, the blocks, deadeyes, guns and capstan off, no shadow from the
sails. The lines are drawn by tiers out of the one instanced mesh (its `count`): the standing
rigging first, then the running, then the fine.

**Cost**: 58 draw calls close by, 50 at level 1, 43 at level 2 (a merged mesh a material, an instanced mesh a repeated shape; the lines 3 880 / 2 234 / 754 segments), 374 000 triangles (the hull 235 000 of them); building the hull and rig ~0.5 s in node, binding the hull to its 210 000 voxels a few hundred ms (a 1 m grid of them: searching them all for each of its 4 420 parts was 3 s); following them ~6.5 ms a quarter second, spread over the frames (a slice of parts a frame, ≤ 4 ms). In the browser (Intel UHD, the Fantasy world, the frigate place) it draws as the scene's other places do; the rigging's lines are kept at least 0.75 px wide on the screen (render/frigate.js `linesNoSparkle`: each tube widened in its vertex shader by its radius and depth, its alpha the coverage it had, so far off the rig is a faint web, not glitter; the line mesh is transparent for it).

Tests: test/frigate.test.js: her size; every sail's lines on their own pins; the guns behind their
ports, inboard, their crews on their decks; headroom under every covered deck, the ladders joining
the decks, every deck reached; the capstan's drum level with the hawse holes, the cables clear of
the masts, the capstan's sweep clear; crew stations and walk colliders; her voxels walkable where
the colliders say, the stairs a quarter metre a step, the spawn on the gangway, the hold filled,
the ports open, every voxel hidden; the draw-call budget by level, the triangles, the instancing;
the moving parts' answers (a gun run in by its recoil, a lid shut and open, a sail furled and set
again, a line, a yard, the capstan, the rudder, an anchor); the anchorage's depth, the boat out
and back.

## The frigate under sail (src/ship/: sails, rigging, hull, anchors, guns)

Her simulation, on her layout (the contract above): `new Frigate({ x, z, heading, level, sails:
'set' | 'furled', hold })` (src/ship/frigateSim.js), stepped `ship.step(dt, { wind: { speed, dir },
waves, t, level, floor(x, z), eye, hooks })`. In the world every `frigate` prop gets one
(src/ship/frigateWorld.js `stepFrigates`, in sim/simulation.js after the boats' spray: the
weather's wind, its sea's waves, the voxel sea bed, the camera's distance), on `world.frigates`
`[{ pr, ship, level, floor, hooks }]`; her drawing follows it every frame (render/frigateSail.js
`driveFrigate`, called from `FrigateDrawing.update`).

**The sails** (src/ship/sails.js). Each is a sheet of canvas held at its edges: a square sail's
head laced to its yard (hoisted to its height, braced round its mast), its clews on their sheets
at the yardarms below (a course's out to the side), hauled up to the yard by the clewlines and
buntlines as it is clewed up; a jib's or staysail's luff along its stay (hoisted up it), its clew
on its sheet; the spanker's head on the gaff, its luff to the mizzen, its clew at the boom's end
(gaff and boom swing to leeward with it). Its cloth is a net of the one line simulation (sim/lines.js
`makeCloth`, PLAN3 FG; no solver of its own): an 8 × 8 grid in the ship's frame, its held edges pinned where
the rig has them, each clew tethered within its sheet's eased length of where the sheet leads, its threads'
lengths the sail's cut as it is spread now, gravity given in her frame (`env.gv`: she heels), stepped at most
30 times a second. The wind on each panel is the net's outer force (`net.force`): the apparent wind V (the
true wind at its height, the log profile over the sea, less the ship's motion there, her rolling included) at
angle of attack α presses with ½·ρ·|V|²·A·Cn(α) along the panel's normal (Cn = Cn_max·(1 − e^(−α/0.2)), Cn_max
1.3 square, 1.45 fore-and-aft) plus a little skin friction, × `SAIL.press` (40 %); a panel under ~7.5° shakes
(a flutter across it). So a sail bellies out to leeward (a course or topsail 15–25 % of its width), shakes head
to wind, flogs with a sheet gone, and a square sail with the wind on its fore side is pressed back against the
mast. As any cloth of that solver a round holes it, a blade slits it and its threads part past their strength
(`shotThroughSails`, `bladeThroughSails`; what is gone is the sail's `torn`, and a sail torn by the ships'
damage model has its net opened to match); rain wets it (heavier). **A hole or a slit widens** (PLAN3 GD:
the solver's tear fronts, [physics-and-sound.md "A tear that widens"](physics-and-sound.md#a-tear-that-widens-plan3-gd)):
under the wind's load and its own weight, thread by thread from its ends, faster in a gale and in wet canvas
(`s.wet`), old canvas (`s.strength`) or burning canvas (`s.burn` → `net.weak`); its bolt ropes round its edges and
its reef bands across it (`net.reefRows`, where they are drawn) stop a tear, its seams slow one running across its
cloths (× 1.4). A slit 2 cells across the main topsail holds in 12 m/s (and 14 dry), runs across to the leeches'
bolt ropes in ~4 s in 22 m/s, in ~15 s wet in 14 m/s; a round shot's hole starts one in a gale, a musket ball's
does not. **Torn right across it blows out** (`s.blownOut`, the ship's note "splits right across and blows out"):
what no longer hangs between its head and its clews flogs (its panels' pressure × 0.25 and a hard flutter) and
draws nothing: `s.rent` (1 − (the whole cells still spanned + 0.25 of the rest) / its cells) takes its share off
the force on the ship with `s.torn` (the larger of the two; when its net goes, far off, it stays as `s.torn`); the
main topsail blown out in 22 m/s drives 21 % of what it did. Near the eye a sail's own tears run and the damage
model's "a holed sail splits in a breeze" (src/ship/shipParts.js) is left to the far ones. A man's blade
(sim/clothCut.js `bladeStroke`) slits the sails of the ships near it. By distance (render/quality.js `hangCloth`
`sailSim`, `sailSway`, `sailPoints`): simulated near while the fleet's points last, laid as it fills and
swayed by the drawing farther off, no net far off; drawn by render/hangingCloth.js with a sail's look, the far
ones as one mesh. **The force on the ship is always the sailing model's**: the same law on one flat panel
between the sail's corners (a jib weathercocking within its sheet's swing). The yards brace to ±35° (the shrouds and
stays stop them: `SAIL.braceMax`).

**Rigging under load** (src/ship/rigging.js). Every line's tension from the sails' forces: a square
sail's sheets ~30 % of its force each, a course's weather tack, its braces holding the yardarms back
and the yard against its turning moment, its halyard the yard's weight; a jib's lee sheet, halyard
and stay; the spanker's sheet, outhaul, halyards, lee vang; clewlines and buntlines only while
hauling. The masts' loads into the standing rigging at their hounds: the weather shrouds (lower and
topmast) take the sideways pull (F·h/(H·sin θ)), the lee shrouds ease off their setting-up tension,
the backstays take the drive, the stays a sail aback. Each line is drawn along its leads as they are
now (on the braced yards, at the clews of the cloth) sagging as a shallow catenary, sag =
w·L²/(8·T) across the span (gravity in her heeled frame): the weather shrouds taut, the lee ones in a
curve, an eased sheet in a bight.

**Her hull** (src/ship/hullDynamics.js): six degrees of freedom on Archimedes, her hull's shape
(`halfBreadth`) cut into ~4,300 cells a metre long, half a metre high, a quarter of the half-breadth
wide, each pushing up ρ·g·(its submerged volume) under the weather's waves (sim/buoyancy.js
`waveSpectrum`: the sea render/ocean.js draws). Her mass is what she displaces to her waterline:
1,530 t. The ballast sets her centre of gravity: KG 4.4 m over the keel, GM 1.6 m (KB 3.3, BM 2.7):
she rolls in ~8 s, heaves in ~5 s. The water on her: resistance ½·ρ·S·(Cf + Cw(Fn))·u|u| (660 m²
wetted, the wave-making rising steeply past Fn 0.11); across, her hull and keel as a wing of low
aspect ratio (lift with leeway, acting ahead of amidships with way on: weather helm) and the
cross-flow drag; yaw, roll (and the bilges' quadratic drag), pitch and heave damped; the rudder a
foil at the stern (stalling past ~25°). Added masses 5 % ahead, 80 % across, 90 % heaving. Plus the
wind on her hull and rig (furled sails, spars), the anchors' cables at the hawse, the guns' recoil.
Under all plain sail in 12 m/s (the weather's wind at 2 m; ~15 m/s at her yards): a beam reach at
7.5 kn, heeled 10°, 7.5° leeway, 10° of weather helm; close-hauled at 70° 7 kn but 0.9 kn to
windward (her leeway), at 60° 5.5 kn and little better, at 40° nothing; running 7.3 kn; head to
the wind she gathers sternway. In 20 m/s with her topgallants and flying jib in she heels to ~22°
and rights herself when it drops; in a gale's sea (Hs 3.4 m) she pitches and rolls (under 25°). Her
hull meets the waves through sim/hullSpray.js (an adapter: her hull as a float's body): spray off
her bow and sides, slams, her wake, the seas' blows back on her.

**Held to her voxels.** Her voxels (the decks you walk) stay where the place built them, so in the
world she is held there as if moored fore and aft (`ship.hold`: a soft spring on her place and
heading, ~25 s): she heaves, rolls, pitches, heels under sail and to the guns, but does not sail off
from under her decks. `ship.hold = null` frees her for the simulation alone; in the world she is
let go by getting under way (below).

**Under way** (src/ship/frigateWorld.js `getUnderWay(sim, F)`). Her voxels cannot sail with her, so
they are taken up: every voxel of hers (`owner`) cleared from the grid, each with its whole state
kept (every per-voxel array of the world: material, heat, char, moisture, damage...), and the
spring let go (`F.mode`: 'berth' → 'underWay'). Her decks become a walk body
(src/ship/frigateDecks.js `deckBoxes(L)`, ~620 boxes in her frame: the decks in half-metre slices
cut round the open hatches, the gangways, the bulwarks and sides up to the rail, the ladders as
quarter-metre steps, the masts, capstan, wheel, guns and boat from the layout's walk colliders) on
`world.walkBodies` with `ship` and `moving`, moved every step to her frame's origin with her
whole rotation (`R`, row-major: heading, heel and pitch; sim/walkBodies.js uses it in place of
`yaw`, its floor where the world's vertical meets a box's top: heeled 10°, 4 m across her deck
slopes 0.7 m). The walk-through stands on it, is stopped by it and rides it as in a railway car
(walk/trainRide.js `noteBody` takes any `moving` body; `rideBody` keeps where you are in her
frame and turns you with her heading). Her hull's drawing stops following the voxels and keeps its
look (render/frigateSail.js: `hull.bound` off while `F.mode` is not 'berth'; a drawing built
while she is away from her voxels is built unbound and tied to them once she is berthed).

**Her bed off her place's grid.** Out of her own place's box (watched from the shore: she sails on
in her own place; or out of the box of the place she has been carried into) the sea bed under her
is the land of the world of places round it (models/fantasyIsland.js LANDS, the height function
every place's `fantasyLand` voxelises its window of): the frigate prop's `land`, `landX`,
`landZ` (her place's origin in that land's world; src/fantasyWorld.js gives them) make
`F.landAt(x, z)` (`landBed`: the sea's level plus the land's height there, the frame of the
place she is in with `F.off`), used by `floorAt` (her anchors' depth, the spray's bottom) and by
`F.bedAt` (`stepGrounding`, src/ship/tactics.js): she touches a sandy shore off the grid and
strikes its rock (`landRock`: as fantasyLand lays the ground, rock where it is steep or high, sand
on the shore and the sea bed), on another place's coast without its voxels. Without a land (a scene
of its own) the open sea outside the grid is 30 m deep, as before.

**Places follow her** (as they follow a train: main.js `followShip`, like `followTrain`). Aboard her
under way (you stand on her deck body), when she sails 2 m into another open-air place's box
(src/ship/frigateWorld.js `shipPlaceAt`; her own place first; between places, the open sea, she
stays in the one she is in) and that place is built (the places within 150 m of where she will be
in 20 s are built ahead in the background) and has a sea, the world changes place with her:
`carryFrigate(F, from, to, d)` moves everything of hers in the place's frame by the places' offset
(her body, anchors, shot in flight, berth, the sailing master's marks, the prop) and her entries in
the world's lists (`frigates`, `props`, `walkBodies`) to the new place; there she owns no voxels
(`F.owner` −99, `pr.away`: the drawing is built unbound), her stash stays her own place's
(`F.home`, `F.off`); berthed, she is carried home first. What of her own place belongs to her rides
with her while she is under way (as a train's seats do): its portals on her decks (the entry
port's boat, where you arrive by it: `F.riders`, in her frame, put back at her berth).

**One sea across the places, her drawing carried with her.** The waves' phases are taken from the
place's origin in the world of places (`world.seaOrigin` [x, z], set by render/view.js from the
place's origin; sim/buoyancy.js `waveSpectrum(weather, origin)`, sim/waveSpray.js `seaWaves`; the
drawn sea's render/ocean.js `SEA_WAVES.uSeaOrigin`, in its shaders, `gerstnerAt` and `heightAt`):
the same point of the world has the same waves under it in every place's frame. Before, each place's
sea was its own, so at the change of place the waves under her jumped: her heave up to 1.7 m and her
roll 9° off where she would have been within 20 s, and the sea drawn round her shifted. Now, carried
across, she is within a centimetre of where she would have been (test/frigateSeaway.test.js). Her
drawing (render/frigate.js `FrigateDrawing`) is carried into the next place's props with her
(render/props.js `FRIGATE_DRAWN`, `rehome`): not built again (it was ~0.35 s of building, her
crew's figures and her sails started again: the hitch at the change), and a kept place she has
left no longer shows her.

**Shot, fire and damage under way** (her voxels are in the stash, not the grid). Her hull is still
a target: `hullHit(F, p0, p1)` (a segment against her hull's shape in her frame: the half-breadths
from keel to rail) is checked by another ship's round shot (`worldHooks` hit), through
`sim.hitEnemy` (chained) by arrows and rockets in flight (sim/explosions.js), and by **the other
weapons**: a rifle's (pistol's, machine gun's) round (sim/wounds.js `shoot` asks `sim.shipShot`:
it lodges in her planking, nothing broken, a `bulletImpact` on oak, `F.roundsIn`), a tank's round
(sim/ordnance.js `firstHit` asks `w.shipRay`: hit kind `ship`; sim/tankGun.js hands it to
`sim.shipRound`: the long rod goes through her as round shot of 4.6 kg, the HE shell bursts at her
side) and a burst (sim/explosions.js `explode` calls `sim.shipBlast`: a grenade or a shell within
reach breaks her stashed voxels within ~0.25·∛(E/100 kJ) m, 0.4 m for a grenade, ~1.1 m for a
shell, and heats those round them, alight within half again). Round shot (`strikeUnderWay`) goes
on through her stashed voxels where they were at her berth along its way through her frame
(`stashCell`: her frame → her berth's frame `F.berthBody` → the cell), breaking each it has the
energy for (`breakEnergy`, as in the grid: an 18-pounder at 420 m/s through both sides of her gun
deck), out through her other side with what is left; the blow (`ship.impulse`) of the momentum it
lost; heard; listed. **What it breaks is thrown** (`throwStashed`: up to 14 a strike, a rocket's and
a burst's too): each broken voxel becomes a piece of the world's debris (sim/vessels.js
`stepDebris`, as `launchVoxel` makes them) from where it is in her now, with her motion there
and the shot's way, still hot or burning as it was. A rocket breaks those within 0.5 m; a rocket,
or a burning arrow, sets alight what it strikes (its ignition temperature and 40 °C) and heats
those round it (320 °C). The broken ones are left out when her voxels are put back: the holes are
there at her berth.

**A fire aboard under way** (`stepStashFire`, each step while any stashed voxel is warmer than the
air): her stashed voxels where they lie in her (each one's neighbours as at her berth) burn by the
engine's fire on voxels off the grid (physics/chunkFire.js `stepChunkFire`, the solid pass's laws,
the grid's thin skin, 25 kW/m² from the flames onto the neighbours' open faces: [the ship on the
engine](physics-and-sound.md#the-ship-on-the-engine-plan3-gn), ENG-130): a voxel at its ignition
temperature with fuel left, dry enough and a face to the air burns, its fuel and char going as the
heat release burns them; its neighbours warm towards it and catch (the fire creeps along her timbers). What
does not burn cools to the air (a hot voxel with one face open in ~5 min; faster with more faces
and with her way through the air), and anything under her waterline is quenched. Her burning is
`F.fireAboard` (voxels) and `F.fireHRR` (W), an event when it starts and when it is out, and
its heat and smoke go into the world she is in as a heater over the middle of it, moved with her
(`F.fireHeater`). Berthed, her voxels are put back as they are: a fire still burning goes on in the
grid (and she will not get under way again until it is out: `getUnderWay` false, `F.refused`).
The fire is not drawn on her hull under way (its smoke and hot air are, from the heater).

**Back to her berth** (`warpToBerth(sim, F, speed = 0.6)`, `F.mode` 'warping'): as a ship was
warped in, by her boats and kedges and the capstan. Her anchors weighed first (the capstan at 0.6
rad/s); then hauled (`ship.tow`: a force at a point of her frame, here the warp at her bow, at most
150 kN along the line and 80 kN across it: enough against a fresh breeze and its sea on her bare
poles, her head coming round to it) towards her berth at `speed` (slowing within 0.15·d of it), her
way across the line taken off; within 6 m the spring takes her the rest of the way and turns her to her berth's
heading; there (0.35 m, 0.03 rad, under 0.15 m/s) her voxels are put back into the same cells with
the state they left with, the deck body taken off `world.walkBodies`, and she is held over them
again. From ~120 m out at 2 m/s: ~5 minutes.

**The sailing master** (src/ship/frigatePilot.js `new Pilot(ship, { route, anchorAt, anchor,
ride, scope, on, crew, letGo })`, `P.step(dt)` after each `ship.step`): given her crew, his
orders go through it (`crewHands(crew)`: `crew.order` letGo, weigh, setAll / setSail, furlAll /
furl, brace, trim): the men act them out and the sails, yards and capstan move only while they
haul and heave; a sail ordered the other way while it is being worked is countermanded first (its
task belayed where it is, or taken out of a program's queue), a trim ordered only when the yards
are 0.15 rad off the wind's brace and nobody is bracing, an order in hand not given twice. Without
a crew (`shipHands`) his orders go through her controls at fixed hauling rates. The helm and the
boats' tow are his own either way. With the crew casting takes longer: the boats hold her head 80–100°
off the wind while the sails are loosed and sheeted home, and let her go once her fore and main
topsails are set (0.7). A new course under way: `P.goTo(marks, { anchorAt })` (the marks from the
first: a route's next waypoint, a point to close on), `P.steerFor(heading)`. `P.phase`:
letGo (`letGo: true` and the anchor stowed: let go to `scope`, riding once it is off the cathead) → riding (`ride` s at anchor) → weigh (the capstan at 0.6 rad/s; aweigh: `on.underWay`) → makeSail
(the side to cast her to, towards the first mark) → cast (head to
wind a square-rigger cannot sail off it: her boats tow her bow round, `ship.tow` 30 kN across it
22 m forward, to the side the first mark is on, until she lies 80° off the wind) → sail (topsails,
courses, jib, fore topmast staysail and spanker loosed and sheeted home, the yards trimmed; steering
for each mark, never closer than 70° to the wind: to windward of her she holds close-hauled; she
goes about by wearing, round before the wind, not by tacking through it, the spanker and mizzen
topsail taken in while she bears away and set again once she is round (her rudder and
headsails alone pay her off: in a beam sea she hangs at most ~20 s, `P.wear.hang`; her boats no
longer tow her round, see the seaway's corrections below); caught aback with sternway she is cast again; a mark is rounded within 60 m or once abreast of it across the wind) → home (a
beam reach to her anchorage's line downwind of it: against her leeway she cannot work back up to
windward) → roundUp (on the line: everything clewed up, the yards squared, her head put to the
wind: she rounds up and carries her way; her headway gone (lying across a sea she still drifts
down the wind), a minute after the helm went down, or within 8 m of the spot, let go) → anchoring
(the crew at the pawls and the stopper) → anchored (`on.anchored`, once the anchor is off the cathead). `headToWind(dir)`, `headingOf(dx, dz)`: the headings.

**The demonstration** (`sailDemo(sim, F, { reach = 90, ride = 20, rest = 30, warp = 1.2 })`, stepped in
`stepFrigates`; `F.demo` { pilot, phase: sailing | resting | warping }; in the app: the ship's
orders panel, `\` then `=` (ui/frigateOrders.js `sailingMaster`, `F.startDemo`); `=` again while she
is out: her sails furled and the yards squared by the men, she is warped home; the crew's own
routine stands down while he has her and while she is away from her berth): she gets under way,
her crew lets go her starboard bower and she rides to it; the sailing master weighs, casts, sails two marks laid
across the wind from her berth (`reach` m to one side, then 0.45·reach down the wind and 0.9·reach
to the other), comes home and anchors downwind of her berth; after `rest` s at anchor she is warped
in at `warp` m/s and her voxels put back. In 9 m/s (its sea: Hs 2.1 m) the whole turn takes ~32
minutes of the world's time (~9,600 steps of 0.2 s, ~13–17 ms each in node): weighed by 1.5 min,
under sail by 2, her circuit 300–800 m out at up to 7 kn heeling to 19° as she rolls, anchored at
~13.5 min some 800 m downwind of her berth, warped home by ~32. (In a seaway she sails her marks
wide: her leeway and the seas make her ground downwind.)

**In a seaway, three corrections to her hull** (src/ship/hullDynamics.js). Her pitching is damped
about the world's level athwartships axis (as her heave on the vertical) and her yaw, roll and pitch
angles are stepped from her body's rates by the Euler angles' own kinematics (R = Ry(yaw)·Rx(roll)·
Rz(pitch): yaw' = (wr·sinθ + wy·cosθ)/cosφ, roll' = wr·cosθ − wy·sinθ, pitch' = wp + yaw'·sinφ):
damped about her own z alone, heeled, the share of her pitching about her tilted mast axis went
undamped and her rates were taken as her angles' rates, so a beam sea yawed her to and fro and she
hung in the wind for up to ~80 s when she wore (her boats had to tow her round). Now she wears in
9 m/s and its sea in 50–55 s, never hanging over ~20 s (test/frigatePilot.test.js). Her heave is damped on the
world's vertical (damped along her own vertical axis, pitching in a sea its fore-and-aft share drove
her along, under bare poles at up to 5 kn), and her rudder's lift reverses when the water comes at
it from behind (going astern, or the cross-flow as she rolls with little way on: the lift had kept
its side and sculled her along). Under bare poles in 9 m/s and its sea she now drifts down the wind
at ~0.4 m/s whatever her helm (test/frigateSails.test.js). At a crawl (under 1.5 m/s) a linear
drag besides (`HULL_DYN.creep`: her surge mass over 90 s, fading out by 1.5 m/s, so her pace under
sail is as it was): the eddies off her keel, rudder and stern; the quadratic friction alone left
her carrying ~1 m/s for many minutes after rounding up. From 1.2 m/s on a calm sea she is down to
0.13 m/s in 5 minutes (it was ~1.0; test/frigatePilot.test.js).

**The anchors** (src/ship/anchors.js). `letGo(anchorId, { scope })`: the bower falls from the
cathead through the air and the sea (its weight less the water's buoyancy against its drag:
~4.5 m/s), the cable running out after it through the hawse, the capstan turning backwards with its
pawls off. It strikes the sea bed (the voxels under it; a puff of sediment), digs in, and the cable
is veered to the scope asked (or three times the depth and the hawse's height). The cable hangs as a
catenary (its weight in the water 60 N/m; part of it lying on the bottom; past its length it
stretches, damped): its pull at the hawse swings her head to the wind and holds her downwind of her
anchor; the wind veers, she swings to it. An anchor holds 2× its weight on the bottom, up to 8×
bedded in; pulled harder it drags, and beds itself in as it drags. `weigh(anchorId, rate,
maxTorque)`: the capstan turned at `rate` (rad/s, the men at its bars) hauls in its drum's girth a
turn (2.95 m), its pawls clicking eight times a turn, heaving her up to her anchor; the torque it
needs is the cable's pull at the drum (`capstan.torque`); more than the men give (`maxTorque`) and
it stands, held by its pawls. Hove short, the anchor breaks out, comes up under the hawse and is
catted (stowed).

**The guns** (src/ship/guns.js). Each gun: its lid, its run (out against the side, or in by its
recoil's length), its loading in order: `openPort`, `runIn`, `sponge`, `loadCartridge`, (`loadWad`),
`loadShot`, `ram`, `runOut` (the lid open), `prime`, `fire(gunId, linstock)`; every step refused
with its reason when out of order (no loading a foul gun, nothing through a shut port, no firing
unprimed, run in, or without a lit match held by a crewman within 0.6 m of the vent). Fired: the
priming flashes at the vent, 0.12 s later the charge: the flash and powder smoke at the muzzle, the
ball away at 480 m/s (an 8-pounder 450) with her own way on it, and the recoil (the shot's and the
gases' momentum, 6.9 kN·s: 2.5 m/s for the 2.7 t of gun and carriage) rolling it back on its trucks
until the breeching takes it up as a stiff damped spring (no more than ~8 cm past its 1.4 m); it is
left run in, foul. The reaction kicks the ship: one gun heels her 0.04°, a broadside of 13 rocks her
~0.5°. The ball flies with gravity and drag (Cd of a sphere by its Mach number, ~0.9 at Mach 1.4):
first graze at ~330 m fired level from the gun deck, 1,550 m at 5° (4,100 m in vacuo), arriving at
~170 m/s. On the sea: a column of water where it falls in (sim/hullSpray.js `pushSpray`), a skip
when it strikes at under 7° (it ricochets on, slower, as round shot did). On the voxels: solid shot,
it breaks through what its energy takes it through (~0.4 MJ a metre of oak, ~1.1 MJ of brick: an
18-pounder through half a metre of brick wall), the voxels thrown on ahead of it, its dust
(render/tankFx.js), the strike heard; it stops in what it cannot. The flash, the smoke and the
splashes come from `ship.fx` (render/frigateSail.js draws the vent's and the muzzle's, src/ship/frigateWorld.js
pushes the splashes into the spray, `shot: true`). The splash is a column of water
(sim/waveSpray.js `emitColumn`: big blobs thrown up at 0.55–1.05 × `vUp`, 20 m/s where it falls in,
11 where it skips: ~10–15 m and ~5 m high, bursting at the top into drops and mist, a ring of mist at
its foot, white water round it): drawn wherever the spray is worked out (render/waveSpray.js: within
`SPRAY.far`, 900 m of the eye; 20 + 8 parcels near, 6 + 3 big ones past 160 m, taking a little more
than the boats' share of the pool if it must), where a plain splash (an oar's) is drawn only within
90 m. The flash is a glare (render/frigateSail.js `makeGlare`: additive points, one draw call, at
most 48, sized in metres near and never under 5 px far: a 60 cd point light, all there was, is
nothing at 300 m): three at each shot, at the port and out along the bore, 0.08–0.16 s.

**For the crew** (the controls move at the rate they haul; angles in radians):

| Control | What it does |
|---|---|
| `brace(yardId, angle, rate)`, `braceMast(mast, angle, rate)`, `braceAll(angle, rate)` | a yard braced round its mast (+ the port yardarm forward: braced up for the wind from port) |
| `sheet(sailId, ease, rate)` | a sheet eased (m; 0 home) |
| `hoist(sailId, fraction, rate)` | a topsail's or topgallant's yard hoisted, a jib up its stay |
| `loose(sailId, rate)`, `furl(sailId, rate)`, `setFraction(sailId, f, rate)` | set (clewlines, buntlines, brails, downhaul): 0 furled … 1 set |
| `trim(rate)` | every yard braced for the apparent wind (a sailor's rule) |
| `helm(angle, rate)`, `steer(heading)` | the rudder (+ to port: the bow turns to port; the wheel follows, `ship.wheel`), or the helmsman holding a heading |
| `letGo(anchorId, { scope })`, `veer(anchorId, length)`, `weigh(anchorId, rate, maxTorque)` | the anchors and the capstan |
| `openPort`, `closePort`, `runIn`, `runOut`, `sponge`, `loadCartridge`, `loadWad`, `loadShot`, `ram`, `prime`, `elevate`, `fire(gunId, { lit, by, at })`, `vent(gunId)` | the gun drill (each returns `{ ok }` or `{ ok: false, reason }`) |

State: `ship.state` { speed, knots, heading, course, heel, pitch, leeway, twa, awa, aws, drive,
side, rudder, wheel, position }; `ship.sails[id]` { set, hoist, ease, F, ce, aoa, luff, backed,
belly, swing }; `ship.yards[id]` { brace, y }; `ship.tension[lineId]` (N); `ship.anchors[id]`
{ state: stowed | falling | bottom | hanging, p, out, scope, H, tension, dug, dragging };
`ship.capstan` { angle, rate, torque, pawls, clicks, stalled }; `ship.guns[id]` { lid, x (m back
from run out), elevation, loaded, foul, fired, maxRecoil }; `ship.balls`; `ship.fx` (what happened,
for the drawing and the crew: vent, muzzle, splash, ricochet, strike, letGo, sediment, pawl,
breakOut, catted). Frames: `ship.toWorld(p)`, `ship.toShip(p)`, `ship.pose()`.

**Cost** (test/frigateSails.test.js, steps of 1/30 s): ~2.5–3 ms a step near the camera (14 cloth
sails, the hull's 4,300 cells, the rigging's loads), ~0.2–0.3 ms far (flat sails); in the world at
its 0.2 s steps ~10 ms (the cloth's three sub-steps). The drawing: the sails resampled onto their
grids every frame near (twice a second far), the lines ten times a second at full detail. The canvas lets
the light through: its shaded side glows (an emissive of canvas colour, scaled twice a second by the
scene's sun and sky: render/view.js), so a sail seen from its lee is not black, and at night it is as
dark as the night. No line segment has no length (a folded cable, coincident sag points: their
matrices were NaN).

Tests: test/frigateSails.test.js (a sail bellying to leeward, the jib's clew out on its sheet; head
to wind the jib luffing and flapping, the square sails aback; the drive falling off as she points
higher; a beam reach at 5–9 kn, close-hauled making ground to windward, running, no way into the
wind; her heel bounded in 20 m/s and righting; a gale's sea with the spray off her; the rigging's
tensions and sags; the controls' rates; the helm; the cost), test/frigateAnchor.test.js (the
catenary; the fall to the bottom, the sediment, the capstan run back, veered, swinging head to wind
and to a new wind; weighed by the capstan's turns, its clicks, the torque, a crew too weak; dragging
in a squall), test/frigateGuns.test.js (the drill in order; the flash, the recoil within the
breeching, 480 m/s, the drag's range; a broadside's roll; splashes and ricochets; a brick wall broken
by round shot, the splash in the world's sea), test/frigateWorld.test.js (her place in the Fantasy
world: held to her voxels, the anchor to the voxel bed, a gun heard; under way: her voxels taken up,
a walker on her deck body carried 10+ m, warped back and every voxel put back with its heat),
test/frigateDecks.test.js (her deck body heeled 10°: the floor under a walker on both sides of her,
the slope across her, room to stand, the frames round trip, R of a heading alone as yaw),
test/frigatePilot.test.js (the circuit: weigh, cast, sail, home, round up, anchored; 200+ m out,
over 4.5 kn, head to wind at anchor downwind of the anchorage), test/frigateWorld.test.js's
demonstration (under way, weighed, cast, under plain sail making way, her deck body with her) and
test/frigateSails.test.js's bare poles in a seaway (drifting downwind, helm amidships or hard over).

## The frigate's crew (src/ship/crew.js, src/ship/crewClips.js, render/frigateCrew.js)

Fifty seamen aboard her (`new Crew(ship, { size, seed, pace })`, made by
src/ship/frigateWorld.js `addFrigate` for every frigate prop: its `crew` param, 50 if not given, 0
none; `crewDemo: false` no routine; `gunPace` the crews' pace), each a small state machine
walking a plan of steps, set to work by orders. They drive the ship only through her controls and
only as fast as they work: nothing sets, turns or fires unless the men are at it.

**Their ways** (`crewNav`, built once): lanes along each deck (the gun deck inboard of the guns'
crews, the waist either side of the hatches and the capstan, the gangways, the quarterdeck and
forecastle), joined across where clear and by the companion ladders and the ladders at the breaks;
next hops between all ~130 nodes by Floyd–Warshall. A route: the nearest node, the hops, the
point; segments `walk` or `ladder` (the stairs clips). **Aloft** (`aloftRoute`): from the deck
beside the shrouds onto the rail, up the lower ratlines, out over the futtock shrouds to the top's
rim, up the topmast ratlines, onto the crosstrees and up the topgallant shrouds, as high as the
yard's footrope is now (a topsail's yard lowered or hoisted), across to the footrope and out
along it to his place; a yard's points are in its own frame (`onYard`), so the men on it go round
with its brace. Coming down is the way up reversed.

**Everything is in the ship's frame** (x forward, y up, z to port; `ship.toWorld` / `toShip` for
the world): their places, paths and poses, so they ride with her as she heaves and rolls (and
sails, once her decks move with her). The drawing is a group under hers.

**Orders** (`crew.order(kind, arg, opts)` → its task `{ state, done, ok, reason, history }`; the
panel, ui/frigateOrders.js `FrigateOrders`, at the bottom left while the camera is within 180 m of
her: `\` opens it, then a key or a click; under the orders what the crew is about and the last
orders; `cancel`, with no key, drops every task and sends the men back to their duties):

| Order | Key | What the men do |
|---|---|---|
| `setSail` id / `furl` id; `setAll`, `furlAll` (`{ only }`) | 1 / 2 (`setAll`, `furlAll`) | square: topmen up to the yard to cast off the gaskets, then in off it; the gang at the halyard and sheets hauls hand over hand (the set and the yard's hoist rising at `CREW.setRate`, `hoistRate` × the share of the gang hauling; nobody hauling, nothing moves), then belays at the pin. Furling: the clewlines and buntlines hauled (the yard lowered), the topmen waiting in the top, then out on the yard gathering it up and passing the gaskets. Fore-and-aft sails: the halyard, or the downhaul and brails. All sail: one sail after another, three at once |
| `brace` angle, `trim` | 3 (`trim`: braced for the apparent wind) | men on each mast's braces in turn, the yards swung at `CREW.braceRate` while they haul |
| `tack`, `wear` | | the helm put over (`steer`), the yards braced round as the wind comes over the other side |
| `letGo` anchor (`{ scope }`) | 4 (the first bower still stowed) | a man knocks the capstan's pawls out with a maul, another the stopper off at the cathead: the anchor falls, the cable runs out, the capstan spins backwards (its bars out, everyone clear); stoppered at its scope |
| `weigh` anchor | 5 | 8–12 men ship the bars and heave the capstan round, walking a circle leaning into them, feet planted as they drive; each pushes `CREW.pushF` (650 N) standing, nothing at `CREW.pushV` (1.35 m/s): the rate is where their torque meets the cable's (its tension at the drum): ~0.55 rad/s on a slack cable, ~0.2 heaving her up, near stalling as it breaks out. The pawls click (`capstan.clicks`; not heard yet); a fiddler plays by the capstan when there are hands to spare (seen, not heard). At the cathead: the bars unshipped, two men cat and fish her |
| `beatToQuarters` side (`{ guns }`) | 6 / 7 | four to a gun (captain, sponger who also rams, loader, a tackle man who trains it), the gun deck's guns first from amidships, a powder boy to every four guns: 60 men man the side's 13 eighteen-pounders and one more |
| `fire` side (`{ mode: 'broadside' \| 'ripple' \| 'atWill', force }`) | 8 / 9 | each ready gun's captain touches off; reloaded, they wait for the next order (at will: fire as they come ready) |
| `secure` | 0 | the crews finish what is in hand and stand down |
| `demo` | - (on or off) | the scene's routine (on in the Fantasy world unless the prop's `crewDemo` is false): topsails and courses set, furled, the anchor let go, a salute broadside to seaward, secured, weighed; and round again |
| (the sailing master) | = | his turn round the bay (`sailDemo`), his orders through the crew as above; again: home to her berth |

**As a group** (PLAN3 GO; docs/engine/people-and-ai.md, *Crews at stations*). Her stations, in her frame
(src/ship/shipStations.js `frigateStations`): `gun.<gun>.<role>` (captain, sponger, loader, tackle, boy),
`brace.<line>.<k>`, `line.<line>.<k>`, `yard.<yard>.<k>` (aloft), `capstan.<bar>.<0|1>`, `helm.<k>`, `pump.<k>`,
`anchor.<id>.<task>`; a man with a station stands by at it when idle. The orders above are data (crew.js
`CREW_ORDERS`, ai/orders.js) with priorities: a task claims its men through `crew.pick` (a sail's topmen by role, its
gang tailing on), and a higher order takes men off a lower one as its `preempt` rules allow: the fire party (priority
80, src/ship/shipFire.js) after 3 s off anything below 60, after 10 s below 80; the task gives them up (`onPreempt`: a
sail's gang refilled when they come back, a gun's crew doubling up, the boy reassigned) and the set rises only as fast
as those left haul. Standing orders (`when`: start, underWay, atAnchor, fire, leaks, quarters) are posted each second;
`carpenter`: her carpenters to the lowest leak (`ship.repairHands`). Her machine (src/ship/shipMachine.js
`shipMachine`): the guns' controls, `brace`, `letGo`, `weigh`; the pivots `capstan.pawls`, `capstan.bars`,
`capstan.angle`, `<gun>.lid`, `<gun>.run`, `<gun>.elevation`, `<yard>.brace`, struck by the clips' acts
(crewClips.js `GUN_DRILL_ACTS`, `CAPSTAN_ACTS`; each act logged on the gun's crew: by, role, clip, u). A man down, the
gun's others double his post and the drill is slower (`shortHandedK`); no boy, the cartridge takes twice as long.
**From a group file** (src/ship/crewGroups.js `crewFromGroup`; the frigate's `crewGroup` param, or a group with
`behaviour.vessel: 'frigate'` placed): the agents Gunner, Topman, Able seaman, Helmsman, Ship's carpenter, Ship's boy;
public/examples/groups/frigate-crew.group.json (50 at their stations, her orders) and gun-crew.group.json (one gun's
five, to quarters from the start); a group crew has no demo routine.

**The gun drill** (each gun's `GunCrew`, its steps as clips with their tools in hand, the guns.js
call at the clip's act): the port lid hauled up (`openPort`); run in on the train tackle
(`runIn`); the sponge on its staff down the bore and out (`sponge`); the powder boy's cartridge
from the magazine scuttle into the muzzle (`loadCartridge`), a wad (`loadWad`), a ball from the
rack (`loadShot`); the rammer, two strokes (`ram`); the captain's pricker and horn at the vent
(`prime`); run out on the side tackles, the men leaning back (`runOut`); the handspike under the
carriage, the captain sighting and the quoin (`elevate`: level with the sea, her heel taken out);
everyone stands clear, the captain beside the breech with the linstock, its match glowing. On the
order the match goes to the vent (`fire(gun, { lit, at: the match's tip, by })`): the flash, the
shot, the recoil. Nobody may be in the recoil's path (`inRecoilPath`: the carriage's run back and a
body's breadth): the captain tells them to stand clear and waits; forced, whoever is there is
struck down (`m.hurt`, up again after 12 s). A trained crew (`pace` 1): ~2 min to quarters with
the first load, ~85 s from shot to shot (`pace` 2: twice as quick).

**The clips** (src/ship/crewClips.js; installed as custom clips in the group 'Ship', so the Rig's
animation editor lists them): haul, belay, climb, lay out, gaskets (loose), furl the sail, capstan,
ship a bar, maul, sponge, load, ram, prime, handspike, sight, touch off, pick up, coil, swab, the
rail, the fiddle, stand by. Each has root keys (lowered, leant), some IK keys for the editor's
preview, and its acts as events (`actsBetween`). Aboard, the logic holds each man's clip at its
phase and lays his IK pose over it (render/frigateCrew.js → operator/rig.js `setIKPose`): hands on
the rope, the bar, the rungs, the staff, the vent; feet on the rungs, the footrope, the deck as he
drives the capstan; hips and torso placed (climbing, leaning over a yard, crouched at the gun).
The long tools (sponge, rammer, linstock, maul, handspike, swab, a bar) are held in his palms:
after the IK puts his wrists on the logic's points, each arm is solved again so the palm (operator/rig.js
`PALM`) is there; the staff is then laid through both palms as they are (`staffInHands`: the hands
whose points lie on it, their places along it and its length kept; a sponge or rammer in the bore
turned about its head; one hand on it, carried with that palm), so an arm that cannot reach or a
clip between posings does not leave it floating beside his hands; a cartridge or a ball rides his palm.

**On her heeling deck**: a man standing, working or walking on her deck (not aloft, climbing, on a
ladder, seated, down or jumping: `onDeck`) stands upright to the world (`CREW_DECK.upright` 0.92 of
the way), turned about his feet; the feet his clip leaves free are put on her deck's plane by the IK
(operator/rig.js `setIKPose` `ground` → `groundFeet`: each as far over the deck as the clip has it
over his level floor, his hips down by what the lower foot needs (up to 25 cm), the sole turned to
the deck while it is down, the legs put back next frame: `keepBone`). Heeled 15–20° and pitched 5–7°
both feet stay within 3 cm of their height over the deck flat and do not slide (under 5 cm in her
frame); walking across a 13° heel no foot goes into the deck (test/frigateCrewFeet.test.js).

**Idle**: coiling down lines at the pin rails, swabbing, at the rail, yarning; a new duty every
half minute to two minutes.

**Drawing and cost**: full figures (operator/rig.js, the `sailor` outfit: a shirt plain or striped,
knee breeches, a kerchief, a knitted cap or a tarred hat, bare calves and feet or stockings and
shoes) for the 18 nearest within 38 m of the camera, two built a frame; the instanced low-poly
seaman (render/crowdFigures.js, `new CrowdFigures(n, { kind: 'sailor' })`) in their colours
farther (walking, climbing, leaning back on a line or into a bar, down), nobody beyond 520 m.

The full figures are built on **the seaman's body** (operator/rig.js `loadSailorAssets`), not the
soldier's: the same sculpt (operator/sculpt.js) polygonised without the shemagh at the neck
(`personBare`: the shirt open, the head's neck going down into it under the kerchief) and the
head without the headset's ear cups, the glasses and the beard (`faceBare`: his own ears, eyes in
their sockets, id 16 in operator/shader.js with an iris and a pupil from its uv, shaven); both
closed meshes, their occlusion worked out against the bare body. His hands are the gloved ones
with the gloves' id drawn as skin (the geometry shared). The soldier's knife sheath on his thigh and the flash-bang on his belt
are hidden on him (render/frigateCrew.js). Everything else (legs, kit, clips, the
`low` set: its bare parts sculpted after the operator's) is the operator's, shared; the soldier is
unchanged. The two bare parts cost two more sculpt jobs in the workers (~2 s in all, once, when
the first seaman is near) and have fewer triangles than the soldier's (body and head ~137k against ~164k at
`game`; ~12k at `low`).

The stand-in seaman (`sailorFigureGeometry`, ~480 triangles against the plain figure's ~350, one
instanced draw for all): a loose shirt with its sleeves rolled (bare forearms), knee breeches, the
calves and the feet bare or in white stockings and black shoes (`FIG_FLAG.bare`), the kerchief in
its own colour (the instance's `extra`), the knitted cap, his hair, or the tarred hat with its
brim (`FIG_FLAG.brim`). Its colours are the full figure's (the shirt sRGB as its shader takes it;
the breeches, the kerchief, the cap linear as setOutfit's materials have them), a striped shirt
the mix of its cloth and stripe as it reads from afar, each shirt a shade washed or not. The logic: ~0.02–0.05 ms a step for 50–60 men at work
in node (test bound 0.5 ms), the worst step under 1 ms.

The same bare body clothes the other seamen and the villagers of the age (the boats' boatmen, the
voyages' crews, the taverns' keepers and locals, the shipwrights): [People and AI: their
clothes](people-and-ai.md#their-clothes-seamen-and-villagers-of-the-age).

**Not yet** ([known limits](#known-limits)): no chanty or fiddle heard (the capstan's pawls are:
audio/sound.js `capstanPawl`); some feet twist in the capstan's gait (its feet are the logic's
points); the far stand-ins stand square to her deck; the seaman's hands keep the gloves' shape (drawn as skin).

Tests: test/frigateCrew.test.js (the ways reach every deck; the aloft routes; a sail set by
topmen on the yard and a gang whose haul alone moves it, furled back; a gang that stops stops the
sail; let go with the pawls out first and the capstan spinning back; weighed only while they push,
slower under tension, to the cathead; the drill in order with its tools in hand, fired only primed,
run out and the match at the vent, the recoil clear; a man in the path makes them wait, forced he
is struck; a broadside of the side's 14 guns within 3 min, fired within 3 s, reloaded in 60–120 s;
the cost; the clips).

## Boats on voyages

Boats go from harbour to harbour with a crew (src/voyage/; PLAN3 BK): the crew goes ashore at each
stop and makes camp or goes to the tavern ([People and AI](people-and-ai.md#voyages-crews-ashore)),
then they come back, board and sail on.

**A route** (src/voyage/route.js) is a round of stops, each: its place (in a world of places), its
kind (`stage`, `pier`, `beach`, `anchor`), where the boat lies and its heading, where its painter
is made fast, where the crew steps ashore, how long they stay, camp or tavern (and which camp site,
which tavern). Each leg is planned once: A* on a 2 m grid over the water (a cell is water where the
depth under the still sea is at least the boat's draft and a margin there and 1.6 m round it: the
land function of a world of places, `scene.voyageLand`, or the voxels of a scene of its own), the
ends joined to the nearest water (a beach, alongside a stage), the path pulled tight (each point
straight on to the furthest it sees over deep water), kept clear of `keepOff` circles (the frigate
at anchor). `nextWaypoint` gives the mark to steer for (marks reached or passed are dropped; the
last is the stop, come up to slowly); `pointAlong` / `sAlong` a point on a leg and back.

**Under way** (src/voyage/voyages.js) the boat is a float of the world (models/rowBoat.js: rowing
boat, motor launch, sailing dinghy, canoe; Archimedes on the waves, sim/buoyancy.js) **with voxels
of its own** (voxelised by models/voxelizer.js `placeObject` as a scene's boat is, under an owner
number of the voyage's own, `VOYAGE.owner` (32000) down, one a voyage: a moving body, stamped where
it is; they burn, round shot and blasts break them and the sea comes in through the holes as in any
boat), put on the water while it is in the place that runs (taken out of the grid when it leaves,
what of it was lost kept, `V.lost`, and lost again where it is put on the water next; within 3 m of
the place's edge, or `VOYAGE.voxels` off, a float without voxels, holed by its hull's shape): its skipper in the drive seat
rows, motors or sails it for each mark (sim/boats.js `f.row.goal`: rowToward, sailToward), the rest
seated (sim/boatCrew.js). Off a beach it first backs off astern, bow free of the sand; stuck under
way it backs a few strokes; held up within a few metres of its berth it is there. At the stop it is
made fast (its painter drawn) and held in its berth by its lines (a soft spring to where it came to
lie and its heading; the waves still rock it).

**A world of places** has one service (`scene.voyages`: `sceneVoyages`), attached to each place as
it runs (createSimulation, main.js activateZone): a boat inside the place's box (6.5 m in) is put on
its water under way, at the leg's point and heading; one that comes within 3.4 m of the edge is taken
off it and goes on as arithmetic (`s` m along its leg at its cruising speed: rowing 1.25 m/s, motor
3.2; a sailing dinghy by the wind, `offStageSpeed`: its heading's angle to the weather's wind on a
polar, nothing within 40° of it, close-hauled at 45° ~0.55 of its best 2.2 m/s, a reach the best,
running ~0.8, times the wind's strength (its best at ~6 m/s, ~0.3 in a light air); to windward it
beats, its way along the leg what it makes good close-hauled; becalmed, rowed at a third) and is drawn there from wherever you are (render/voyages.js: its hull at its draft,
rocking on the waves); at a stop of another place its crew's stay is a clock. Indoors (the catacombs)
it all goes on as arithmetic.

**Models** (models/voyage.js; the editor's *Voyages* group): `voyage` (name; stops as text, its own
frame: `name x,z[,heading°] kind stay ashore [land=dx,dz]; …`; boat kind and colour; crew 1–4; the
stop it starts at; how long it lies there first), `campSite` (its id, bedrolls, wood moisture),
`tavern` (name, size, tables, locals). A voyage model needs a sea (an island, a fantasyLand, a
world's `sea`).

**The Fantasy world** (src/fantasyWorld.js VOYAGES, HARBOURS): the *Gull* (a rowing boat) between the
village's landing stage and the old island's south beach (the tavern there, a camp here); the *Heron*
(a motor launch) between the colossus's point (camp) and the village beach (tavern); the *Otter* (a
motor launch) round the island, the point and the village. Each its own berth at each harbour.

**A berth taken** (`berthTaken`: another voyage lying within 6 m of it, alongside or with its crew
ashore from it): a boat coming in lies off, `VOYAGE.waitOff` (22 m) short of it along its leg (on
stage its helmsman holds it there; off stage its arithmetic stops there), an event, `V.waiting`;
the berth free, it comes in.

**The frigates** sail routes too (src/voyage/ships.js, `scene.shipRoutes`): each leg, planned for
her draft (at least 9 m of water, a 20 m grid, wide of the far islands), is given to her sailing
master through `P.goTo(marks)` in the frame of the place she is in, the next when she has run it
out. A fight (src/ship/battle.js) takes her course and gives back what was left of the leg. In the
Fantasy world the cruising British frigate goes round the isle by four marks (SHIP_ROUTES); the
Spanish one at anchor keeps her own routine (a route for her: the same, by her nation).
`pilotLeg(route, k)` is a leg as a Pilot's `{ route, anchorAt }`. **A stop where she anchors and sends
her boat ashore** (an `anchor` stop with `landing`: a harbour's stop for a boat, its `stay` and
`ashore`; `party`: how many go, 2–6): her sailing master comes to anchor there (`goTo` with
`anchorAt`: home to its line, rounded up, let go); anchored, her boat is lowered at her entry port
and a party of her men pulls ashore in it (a voyage of its own, `svc.addVoyage`: from her side to
the landing and back; on stage a real boat with its voxels and real men, ashore at the tavern or a
camp as any crew; off stage arithmetic); back at her side the boat is hoisted in and the voyage is
over (`V.party.done`), and she weighs (`P.go('riding')`, ride 0: the capstan, cast, sail) and
sails on for her next stop. In the Fantasy world the British cruise anchors off Colossus point
(12 m of water, 94 m off its beach) and sends four men to camp on the point (its berth is the
Heron's: taken, her boat lies off). Tests: test/voyages.test.js.

**Talking to a crew** (src/voyage/crewTalk.js; [People and AI](people-and-ai.md#voyages-crews-ashore)):
your replies change what the voyage does. The skipper's *sail now* sets the stay's end to now (ashore:
the muster; at the 'aboard' or 'moored' phase: away), *stay a while* puts it off (a minute ashore,
half a minute aboard); a passage booked (`V.passenger`: { to, from, until, boarded }) holds the boat
at the 'aboard' phase (voyages.js `holdForPassenger`) till you sit in it (a seat of its float whose
`who.player`: walk/boatRow.js) or `CREW_TALK.passage` (120 s) go by (`passengerMissed`); at the next
stop it is over (`passengerLanded`). Each order on the voyage's log (`ordered`, `traded`, `passage`,
`asked`) and as a `voyage` world event. test/voyageTalk.test.js (the orders on a bare service; the
story runner's hook; on stage, told to sail, the crew at the tavern leave long before their 300 s stay
is out).

**Cost** (node, headless, 20 steps a second; the service's own time, stepVoyages, all in): the
Fantasy village with its three voyages (two boats on its water, the third as arithmetic, a crew of
three ashore in the tavern, its keeper and two locals) 0.39 ms a step, ~0.13 ms a boat and crew; the
colossus's point with one boat and its crew 0.16 ms; the sound of the tests (one boat, three men, a
camp with its fire) 0.17–0.31 ms. Off stage a voyage is a few arithmetic operations (µs). The
crew's walks are the guards' A* (~0.1 ms a node in a fine place): each search is kept to what the
walk needs (300–1400 nodes) and planned again at most every 3 s, a search that finds nothing
followed by a straight walk; the leg plans are made once, when the service is first attached
(~70 ms for the Fantasy world's seven legs). Per frame: a matrix for each boat drawn off stage, a
few visibility flags for each camp's gear.
## The sea battle (src/ship/battle.js, src/ship/shipDamage.js, src/ship/nations.js)

Ships under different flags fight when they meet: `?scenario=seaBattle` (a Spanish and a British
frigate cruising on opposite courses a mile apart in the open sea: a small place, only the sea,
models/openSea.js, built in well under a second), and in the Fantasy world a British frigate
cruising in from the west to the Spaniard at her berth in the bay (alongside the quay since the docks; they sight each other some twenty
minutes on).

**Flags** (src/ship/nations.js `NATIONS`: Spain, Great Britain, France, the Dutch Republic; the
frigate model's `nation`). Each its ensign at the gaff's peak and its colours (a long pennant) at
the main topgallant's truck, as colour functions over the cloth (render/frigate.js `buildFlags`,
streaming downwind and flapping as before). Ships of the same flag are friends (`friends`).
**A ship at sea**: the frigate model's `hull: false` builds no voxels (only her prop: her
simulation and drawing); she starts under way (`getUnderWay`, her stash empty) with her crew (not
the anchorage's routine) and, given `cruise` (degrees, as the wind's: where she goes to), a
sailing master steering that course (`F.voyage`, a Pilot in its `sail` phase, its route a mark
20 km along it).

**The lookout** (every 2 s, `stepBattle` from `stepFrigates`): another frigate within sight
(`visibility`: 3 km in clear weather, (1 − fog)² of it, less 60 % in rain; at least 150 m), not
sunk. Of her own flag: noted once (`F.friendsSeen`, an event), nothing more. Of another, neither
struck: `F.battle` = { enemy, state, side, ... }: the crew beats to quarters on the side he is on
(`BATTLE.guns`, 9 guns, four men each and the boys: ~16 men left for the sails; the anchorage's
routine stood down first), and her sailing master leaves his voyage: his route and mark kept
(`F.battle.saved`), given courses by the captain (`goTo`, `steerFor`), resumed when the fight is
over. A ship at anchor fights where she lies: no sailing master to steer her, a spring on her cable
turns her (below); a ship at her berth (on her voxels) with nothing bearing for 12 s lets go a bower
and is taken off her voxels onto it (`getUnderWay`), then rides to the spring.

**The captain** (every half second):
- closing (farther than `BATTLE.close`, 700 m): for a point 180 m up wind of the enemy and 140 m
  across his bow (the weather gauge; to cross his bow and rake him);
- engaged: the heading that puts him square on the manned side's beam (port: `atan2(dx, dz)`, her
  +z towards him), turned 20° towards him past 1.3 × `BATTLE.range` (320 m), away within half of
  it; the pilot keeps her 70° off the wind and wears her round to a course on the other tack;
- the chase: an enemy running, farther than 0.8 × range: for a point 120 m ahead of him;
- the guns: laid for the range (`crew.laying`: the elevation whose first graze is 30 m past him,
  `layFor`: a table from guns.js `flightRange`, "between wind and water"; the quoin set again on a
  ready gun), fired when they bear: each ready gun whose bore points within `BATTLE.bear` (8°, or
  his half length's angle) of him, within `BATTLE.open` (900 m), ordered one by one
  (`crew.order('fire', gunId)`: all that bear at once a broadside, by divisions as they come to
  bear), reloaded by their crews' drill (~90 s);
- what she aims at (`aimFor`): his hull, or his rig (a dismasting shot: the guns laid
  `BATTLE.rigAim`, 16 m, higher at the range): the rig when he runs (to stop him), when she is a
  pirate (a prize is worth more whole) or French (their way: to disable, then choose), or ordered
  (`F.captain.order('dismast')`); her shot through his rig tears his sails and brings his masts
  down (`shotThroughRigs`);
- waiting for the roll (`rollRight`, a sea running: her roll more than 0.015 rad): the guns that bear
  are fired as her engaged side comes down through level (at his hull: the shot low) or rises (at
  his rig: the shot high), not at the top of a roll; not longer than `BATTLE.rollWait` (4 s)
  (`B.waits`, `B.onRoll` count them);
- at anchor, a spring on her cable (`springTo`: a hawser from her quarter to the cable, hove in at
  the capstan): a turning moment (a couple at her bow and quarter, up to 2.5 MN·m, damped by her
  yaw rate) brings her head to where he is square on her manned side; she comes round ~70° in a
  minute and a half where she lies;
- the enemy on her other side for `BATTLE.shift` (90 s): the guns' crews shifted over;
- broken (hull under 0.45 or rig under 0.35, and worse off than him): she runs before the wind,
  away from him; out of his range for two minutes, she gets away (both fights end);
- beaten (her men down past 45 %, her hull under 0.22, over 330 m³ of water aboard, foundering;
  or running, her hull under 0.36, and overhauled within 0.9 × range): she runs, is abandoned or
  strikes, a weighted choice (`chooseWhenBeaten`: [Tactics](#tactics-running-abandoning-ship-ramming-boarding-srcshiptacticsjs),
  below). Struck (`F.struck`): her crew stands down (`cancel`: the guns left as they are), her sails furled, the helm let go,
  her colours hauled down (drawn: the ensign down to the taffrail, the pennant down the mast,
  render/frigateSail.js `flagHoist`). Nobody fires at a ship that has struck; the other's fight
  is won (`F.lastBattle.state` 'won'), her guns secured, her cruise resumed.

**Damage** (src/ship/shipDamage.js `damageOf(F)`: { hits, hull, rig, water, leaks, marks, down,
dead, masts, lines, sunk }). Round shot meets a ship under way at her hull's shape (`hullHit`), at her
berth at her voxels (the strike finds whose voxel it was):
- the hull: each strike takes the energy the shot spent in her from her soundness (5 MJ batters
  her to nothing: an 18-pounder at 300 m spends ~0.2–0.4 MJ); a ship with no voxels has sides of
  ~0.45 m of oak (`breakEnergy`), the shot through one, maybe both; a strike within 0.6 m of her
  waterline (or under it) a hole (0.014 m²): the sea comes in through each at 0.62·A·√(2gh) (h its
  depth now: heeled, the low side's deeper) into her hold's side it is in, the two sides joined low by
  her well and high by the gun deck (the engine's flooding: sim/buoyancy.js `makeHold`, `stepFlood`,
  ENG-131), her chain pumps take out 0.03 m³/s while she has over eight men standing, each side's
  water lying level in the world, its weight a load where it lies (`ship.loads`): she settles and
  lists to the flooded side; over 520 m³ she founders, and on the bottom she lies on the bed (`restOnBed`). Each strike is kept for the
  drawing (`D.marks`: its place in her frame, the shot's way, its kind and size, the last 180): a
  ball's hole ('shot', ~0.15 m), a ram's breach ('ram', `hullRammed`) and the kraken's stove-in
  planks ('crush', `hullStruck(..., { hole, kind })`) a metre and more; mending her side takes them
  off (`repair` 'hull', 'holes');
- the rig: each ball's way through a ship's rig (its segment since the last step in her frame,
  `shotThroughRigs` → `rigStruck`: over her rail, within her masts' span) tears the set sail
  nearest it (0.1–0.25 a strike, to 0.9, opened in its cloth: src/ship/sails.js `tearSail`, its threads
  in their tear order, far off on a coarse net; `s.torn` is read from the net: it draws that much less,
  src/ship/frigateSim.js; ENG-133)
  and parts lines; a sail already in rags (torn 0.75 or more) struck again is, six times in ten,
  shot away (`s.shotAway`: lost, torn 1: it draws nothing and cannot be set; a new suit,
  `repair('sails', 1)`, bends a new one); within 0.5 m of a mast, a strike on it: three and it goes over the side with
  its yards and sails (`s.lost`: they cannot be set; she loses their drive). It is drawn gone
  (render/frigate.js `setMastLost`, from `ship.mastLost`): a stump of the lower mast broken off
  3.4 m over the deck, and its spars, yards, sails, the rigging that went up to it and the blocks
  aloft on it gone (her colours too when the main and the mizzen are both gone). The rig's still
  parts are merged again without it, so there are no more draw calls. A mast stepped again (the
  shipyard) is drawn again. Her damage at sea is drawn too (render/frigateDamage.js, from
  `driveFrigate`): the marks as shot holes in her side (a ragged black hole, the splinters of her
  planking standing out round it in fresh wood, on her planking's surface and facing out of it:
  `onHull`; one instanced mesh, at most 160) and as stove-in planking (a dark breach along her
  strakes, the broken planks bent in, their ends splintered; a second instanced mesh, at most 24):
  two draw calls for all of it; a torn sail has holes cut out of its cloth (cells of its grid
  dropped from the shared sail mesh's index: still one draw call; the more torn, the more and the
  bigger, the same holes growing), the cloth round them darker and greyer (frayed), the shreds below
  each hole flapping (`flapShreds`); a sail shot away hangs from its yard (or its furl) in tatters:
  the head row kept, ribbons hanging down from it streaming with the wind across her deck and
  swinging (`tatters`). `F.lean` ({ side: 1 port | −1 starboard, N }) puts a steady weight on
  her rail: a wreck lies over on the rocks;
- her men: the splinters a strike drives inboard (within 3.5 m, on its deck, the nearer the likelier)
  and the ball itself through those in its way: a blow each (sim/injury.js `blow`: the chest or the
  head at 4–14 m/s, the ball at 25), his state (`outcome`): minor, knocked down for a while; serious
  or worse, down for good (`m.hurt.lasting`: a gun whose crew has lost a man falls silent); dead
  (`m.dead`). He goes down as a ragdoll (src/ship/deckRagdoll.js, [below](#the-fallen-ragdolls-on-her-deck-srcshipdeckragdolljs));
- a fire (src/ship/shipFire.js `wadFire`): each gun's wad, now and then (0.4 % of shots), starts a
  fire on her deck by the gun (a wad blown back, sparks in spilt powder); fired close aboard
  another ship (within 45 m, the way the gun points) a burning wad may lodge in his side (5 %). At
  her berth the fire is the fire simulation's (`sim.ignite` on her voxels); at sea it is hers
  (`F.fires`: its place and size): it grows (faster in the wind over her deck), a party of four
  of her free men runs to it with buckets and wet swabs (the swab clip; each puts out 0.07 m a
  second after the first 4 s), it burns her a little (her hull's soundness); left to grow past 2.6 m
  it is in her rigging (the sail over it burnt: torn), past 4.5 m with nobody at it she blows up
  (`F.exploded`, an 'explosion' event: she founders). Drawn by render/frigateSail.js: flames and
  dark smoke where it is.

**Cost** (node, 0.2 s steps, the camera far off, the seaBattle place: its world and both ships):
at her berth (the Fantasy frigate place before the quay was built: the Spaniard at anchor with her
routine, the British cruising far off) 38 ms a step, ~13 ms of it the two ships (25 ms without them;
the place with the quay: [the docks](world-and-places.md#the-docks-and-the-shipyard-the-fantasy-world)); two ships cruising 8.6 ms
(2.6 ms the ships); two ships in battle 11.5 ms (4.4 ms the ships: their crews at the guns, the
lookouts, the captains, the shot through the rigs, ~0.7–0.8 ms each ship's own step); in battle
with both near the camera (their cloth sails) 25 ms (19 ms the ships: the cloth ~9–10 ms each). A
whole battle (sighted to struck, ~10 minutes of the world's time) runs in ~25 s in node. The
battle's own work (lookout, captain, rig checks, damage) is under 0.1 ms a step.

### Tactics: running, abandoning ship, ramming, boarding (src/ship/tactics.js)

**Beaten** (her men down past 45 %, her hull under 0.22, over 330 m³ of water aboard, foundering,
or running and overhauled): a weighted choice (`chooseWhenBeaten`, `F.battle.choice.w`):
- run: her rig still drawing (rig − 0.25), more so if his is worse (the chase), the shore near
  (within 2 km: shoal water, her sea bed under 6 m), the range open; nothing if she is sinking,
  fouled or overhauled;
- abandon her: sinking (the water aboard against what founders her, coming in faster than 1.5 ×
  her pumps, her hull gone): 1.6 × that;
- strike: 0.45, more with few men left or him close.
Running (`fleeCourse`): for the shore if it is near, else broad off before the wind and away from
him, every sail she can carry set by her men ("cracking on").

**Abandoning ship** (`abandonShip`, `stepAbandon`; also out of a fight when the sea gains on her
pumps fast, or she founders): her colours struck (nobody fires on her), the sheets let fly, the
helm left. Her boats (the launch on the booms: 7.4 m, room for 25) hoisted out and in the water on
her lee side after 40 s, filled (the badly hurt carried in first), rowed after 25 s more at 1.3
m/s for the shore, or for the enemy to be taken up. The rest go over the side (the badly hurt left
aboard): each a swimmer (src/ai/swim.js `swimAbility`: a seaman in his shirt and breeches, ~0.8
m/s, his wind draining; treading water a third of that), making for a boat with room (four over
it clinging to her), the shore within 400 m, or the enemy within 300 m; his wind gone, he drowns.
The enemy who sees her abandoned stands by (`F.rescue`, up to 7 minutes): her boat sent to those
within 70 m of her takes them up (her prisoners, sitting on her upper deck). With nobody at the
pumps she founders: her gun deck's ports go under and the sea pours in (~0.9 m³/s each, her deck
awash more), by the head or the stern as the water runs (a load low in her hold), until she rests
on the bottom (or 60 m down): a wreck (`F.wreck`: no more steps), drawn going down. The men in the
water and the boats are her crew's men, drawn where they are (their clips: swim, treadWater).
Her launch, once it is in the water, leaves her booms (its parts hidden in her hull's meshes:
render/frigateDamage.js `setLaunchAway`) and is drawn where it floats as built (its own parts
merged by material: `launchModel`, three meshes; riding with a little roll and pitch of its own);
another boat is a bowl.

**Ramming** (`wantsToRam`, `ramCourse`): her hull over 0.45, him within 600 m and within 57° of her
bow, way on her (2 m/s), and him disabled (his rig under 0.35, or no way on him) or her 1.35 × as
strong (hull + rig + men): she bears down for where he will be (`F.battle.state` 'ram'), given up
after 150 s or out of reach. `stepCollisions` (once a world step): her stem (at the waterline and a
metre over it) in his hull is a collision: the closing speed at the point (each hull's point
velocity) along his side's normal, the engine's law of a ram (physics/hullContact.js `ramContact`,
  ENG-134): an impulse (1 + 0.2)·μ·v between them there (μ the two masses'
reduced mass; she is checked, he is pushed and heeled), the energy ½·μ·v² into both hulls (70 % his,
a breach of 0.3 m² if under 1.2 m: `hullRammed`; 30 % her bow, a leak of 0.04 m²), the men on both
decks thrown down (each with a chance of v / 2.5 m/s), and the two fouled: her stem held in his
side (a stiff link). At 2.6 m/s, 3.5 MJ: his hull to ~0.5, hers to ~0.8, and his breach floods him.

**Grapnels** (`lash`): a captain with the men (1.3 × his standing, his hull under 0.7) closes to
board: alongside on his heading, 13 m off his beam; within 30 m the grapnels go over: two ropes from
her side to his, fore and aft (her bow to his bow, or to his stern on opposite headings), links that
pull them to a metre at most 150 kN each (`stepLinks`: forces at points of each ship, `ship.extra`;
a rope pulls, it does not push).

**Boarding** (`board`, `stepBoarding`): lashed within 4 m, or fouled, and she has the men (1.1 × his,
or 0.85 × and him the worse hurt): three quarters of her men standing go over his side with a
cutlass and a pistol each; all his men standing repel them (half with a pistol). The fight is on
his deck, in his frame (a boarder's own drawing frame is hers: he is placed through the world each
step).
- **Over the side** (`crossing`, `stepCrossing`): each boarder runs from where he stands to her rail
  abreast of him (2.2 m/s), a few at a time (`TACTICS.board.wave`, 0.12 s apart), and goes over:
  the gap from her rail to his within a jump (`TACTICS.board.jump`, 3.2 m), up onto her rail, the
  arc across (half a metre over the higher rail) and down onto his deck (CLIP.boardVault, 1.6 s);
  wider, hand over hand along a grapnel's line (CLIP.boardRope, hanging under it as it sags, 1.6 m/s)
  and dropped onto his deck. He lands across from where he went over, in from his rail. Nobody
  fights him on the way (he is not yet among them), and his men hold their ground, cutlasses
  ready, while more boarders are still coming over than have landed;
- **The fight**: each man goes for the nearest of the other side: his pistol first (once, 2.5–9 m,
  a third of them hit, 65 health: CLIP.pistol, levelled at arm's length), then closes and fights
  with the cutlass (`SWORD`): a cut (CLIP.cut, 0.75 s, landing at 0.36 s, reach 0.6–1.7 m, ~32
  health, 18 % puts him down) or a thrust (CLIP.thrust, 0.65 s, reach 0.8–1.9 m, ~38, 10 %), a
  parry (CLIP.parry: the blade up across his head) four times in ten against a stroke he sees
  coming (it does nothing, and drives him back a little), on guard between (CLIP.onGuard); too
  close, a step back; a man down cut at where he lies now and then. The reactions (hit, knocked
  down, getting up) are the melee's (src/ai/melee.js `applyMelee`, `stepKnocked`); no boxing or judo;
- **Over**: a side down to 15 % of its men (or outnumbered three to one with fewer than six, none
  of them still crossing) gives up: his men beaten, she strikes, his standing men prisoners, the
  boarders still standing her prize crew (`F.prize` { by, crew }); the boarders beaten, the
  survivors go back and the ropes are cut (fouled again no sooner than a minute). The prisoners
  are put in rows of six in her waist facing aft (`penPrisoners`), kneeling, hands behind them
  (CLIP.kneel) or every third sitting on the deck, knees up (CLIP.sitBound); three of the prize crew
  stand over them with their cutlasses (CLIP.guard: one before them, one at each side). 38 boarders
  against 32 took a prize in ~30 s of the world's time (the boarders coming over along the lines).

All these clips are the crew's (src/ship/crewClips.js, installed as custom clips in the Rig's group
'Ship': the editor shows and edits them), each held at the phase the logic has it at.

#### The fallen: ragdolls on her deck (src/ship/deckRagdoll.js)

A man who goes down aboard (struck by splinters or the ball, cut down or shot in a boarding, thrown
down by a ram) falls as a ragdoll (physics/ragdoll.js, the operator rig's body: sim/bodyRagdoll.js
`BODY_SPEC`, as a crash victim's), not into the wounded pose: in the engine's physics world of a
moving frame (sim/bodyRagdoll.js `makeFrameWorld`, `stepFrameWorld`; ENG-134) of the ship he
falls on, in her frame: her decks (the gun deck, the upper deck, the quarterdeck and forecastle, the
gangways along the waist) and her bulwarks as static boxes, gravity turned into her frame as she
rolls and heels (a body slides to her low side, stopped by her bulwark). He falls from where he
stood, pushed the way what struck him went (`m.hurt.push`: a splinter's or the ball's way, a ram's
along her deck or across his), limp; at rest (or after 7 s) he leaves the physics and lies as he
came to rest (`m.body` { bones, on, still }); at most 8 falling on a ship at once (the oldest laid
to rest as it is). A man only knocked down gets up when his hurt is over (his body gone). A
boarder's body lies on the deck he fought on (`m.body.on`: that ship; his bones in her frame).
Drawn (render/frigateCrew.js): the full figure's bones set from the body's (operator/ragdoll.js
`applyBones`, blended in over 0.15 s), the stand-in lying along his torso.

**Pirates** (src/ship/nations.js `pirates`, `piratical`): black colours with a white skull over
crossed bones, a black pennant; hostile to every flag (friends only of pirates). A pirate captain
closes to board (within 900 m, with 0.9 × his men or more) and boards at odds a navy captain would
not (her ratio counted 1.4 ×). Her crew wear their own clothes (src/ship/crew.js `pirateLook`; the
outfit 'pirate' on the bare body, operator/rig.js): no navy's coat; shirts gone grey and yellow,
faded red, a check, now and then striped; loose trousers to the calf, their hems torn into rags;
a sash round the waist with its knot and ends at the left hip; perhaps an open waistcoat, a
baldric across the chest, an earring; a bandana knotted at the back of the head (most of them), a
weather-beaten cocked hat, a knitted cap or bare-headed; bare feet or sea boots. Their stand-ins
show the bandana's colour on the head and the sash's as the extra colour.

**Aground** (`stepGrounding`, each step for a ship not at her berth): her keel at four places along
it (the forefoot, 10 m forward, 6 and 18 m aft) against the sea bed under it (`F.bedAt`: her
place's voxels only, not the grid's floor; a rock standing out of the sea, a shore); shoaler than she
draws. On a soft bottom (sand, mud, soil) she only touches: it drags at her keel (2 % of her way
there a step) and she can be got off. On rock (basalt, stone, bedrock, hill rock, sandstone, ashlar,
concrete, brick; `F.rockAt` overrides) she strikes (the engine's law of a keel on the bed:
physics/hullContact.js `bedContact`, ENG-134). Her way taken
off her at the point (an impulse, no bounce: low in her, it heels her), its energy (60 % of ½ M v²)
into her hull, a breach of 0.4 m² in her bottom if she struck at over 0.8 m/s, the men thrown down,
her sails let fly; then she is held there (her hold: a stiff spring on her place and heading) and
fills through her bottom, settling on the rocks (a wreck there, not deeper than the bed).
`F.aground` { q, t, v, E }. A director aims her at a rock: `F.captain.order('wreck', [x, z])`
(`wreckOn`: her sailing master steers for it with all plain sail). Her bed: her place's voxels, and outside its grid the land of the world of places
(`landBed`, `landRock`: see *Her bed off her place's grid* above); another place's piers and other
voxels are not under her.

**Fleeing any threat** (`flee(sim, F, from)`: a ship, a monster, a point): any fight broken off
(her guns still fire as they bear), her course away from it (`fleeFrom`: broad off before the wind
and away, or for the shore near if it is away from it), all sail set; over beyond 2.5 km or after 15
minutes. The lookout makes out a monster in the sea within 1.5 km (`world.seaMonsters`: { p or
position, kind: 'monster' }, a kraken's contacts) and she flees it.

**A director's orders** (`F.captain.order(kind, arg)`, src/ship/battle.js `captainOrder`): 'flee'
(from arg, else her enemy), 'engage' (arg: a ship), 'board' and 'ram' (arg: the ship; forced: done
whatever the odds, a ram not given up), 'abandon', 'strike', 'wreck' ([x, z]). A movie stages the
fight with them.

**Repairs** (for a shipyard's builders: src/ship/shipDamage.js). `damageState(ship)` → { hull,
holes, holeAt, water, sails { id: torn }, masts { id: { hits, lost } }, lines, sunk };
`repair(ship, part, amount)` (ship or F): 'hull' (soundness back, and amount × 10 holes plugged),
'holes' (the lowest first), 'water' (m³ pumped out), 'sails' (off every sail's tear), 'masts' (a mast
id stepped again with its yards and sails, or a number of them), 'lines' (spliced); returns the new
state. The damage is kept on the ship (`ship.damage`; `F.damage` the same).

**Cost** (node, 0.2 s steps, the seaBattle place, the camera far off): a boarding of 88 men (all of
both crews' standing men) 10.8 ms a step, the melee itself 0.65 ms of it (each man's nearest foe
among ~45: a few thousand distances); a ship abandoned and foundering, her boats and ~20 swimmers,
9.6 ms a step (the two ships ~11.5 ms in battle); a wreck is no longer stepped. A ram is a few
point tests a step between ships within 60 m of each other.


**Cost** of what draws her damage and brings her men down (node; seaVisuals): see the numbers under
[the kraken](walk-through-and-creatures.md#the-kraken) and in [Performance and rendering: known limits](performance-and-rendering.md#step-and-frame-times).
Tests: test/frigateSeaDamage.test.js (the marks, a sail shot away, the holes, torn sails and tatters
drawn, the launch off her booms), test/frigateBoarding.test.js (the clips, the crossing, the cutlass
and the pistol, the fallen as ragdolls, the prisoners, pirates' clothes),
test/frigateGunnery.test.js (wad fires, the aim, waiting for the roll, the spring).

What is not done ([known limits](#known-limits)): **not yet seen in the browser (node tests only: the captures timed out on the loaded machine; none of the drawing, the clips, the pirates’ clothes or the ragdolls has been looked at)**; a fight is between
two ships (each fights the first enemy her lookout saw); off her place's grid she grounds on the
land's height, not on another place's voxels (its piers); the holes are drawn over her side (decals standing a few centimetres out of it), not cut
through it (no light through them, nothing seen inside); a body comes to rest and stays where it
lay (her rolling afterwards does not move it again); the boarders' jump is keyed by hand (its hands
and feet near the rail, not on it), along the line the hands are the zipline clip's (not on the
line itself); the prisoners are put in their places (no walk there, no binding); a man knocked
down gets straight up out of his body (no getting-up clip from where it lies); a fire at sea burns
on a ship's stashed voxels (not in the fire simulation's grid), its party four men from those with
no task.

## The shipyard: a damaged ship mended (src/ship/shipyard.js)

At the docks where the frigate lies ([the docks](world-and-places.md#the-docks-and-the-shipyard-the-fantasy-world):
models/docks.js, its 'shipyard' prop) a **master shipwright and eight shipwrights** work on the
hull on the stocks: one dresses a timber with the adze, two caulk and drive treenails at her
planking (mallet and iron), a pair saw a log over the sawpit (the top sawyer on the log, the pitman
under it, the blade going up and down between their hands), one planes at the workshop's bench,
one stirs the pitch, one tends the steam box; now and then a man walks to the timber stack and
back. They wear a working outfit (the seaman's shirt and breeches under a **leather apron**, a
knitted cap or a tarred hat; the master a plain coat). A ship's **captain** (a blue coat with gold
facings, a cocked hat) stands on the quay at the foot of her brow with his papers in his hand
while she is sound; in a fight, or away from the quay, he is aboard.

**When a damaged ship lies at the quay** (`damageState`: anything of it; not in a fight, struck or
abandoned) the yard takes her in hand by itself after 4 s, or a director orders it:

```js
const yard = sim.world.shipyard;          // (the first of sim.world.shipyards)
const job = yard.repair(ship, { pace });  // ship: F, its Frigate or its prop → { state, tasks, talk, log, eta } or { ok: false, reason }
yard.jobOf(ship); yard.docked(ship); yard.damaged(ship); yard.needs(ship); yard.summary();
yard.spots;                               // the place's frame: captain, master, guest, browFoot, browTop, gate, berth, stairs, slip, camera
```

1. **`report`**: her captain leaves her (along her gangway to the entry port, over the rail and
   down the brow) and walks up the yard to the master shipwright.
2. **`talk`**: five lines between them, 3.4 s each, said as world events (`type: 'shipyard'`,
   *The captain: …*) and kept on the job (`job.talk.lines`, and `job.talk.conversation`: the same
   as a conversation of the dialogue system, story/dialogue.js). What he says is what she needs
   (*"3 shot holes at the waterline, 63 tons of water in the well, the mizzen mast gone by the
   board…"*); the master names his time (`job.eta`).
3. **`muster`**: the gang takes its tools from the workshop, every other man a plank (or a roll
   of canvas) from the stack on his shoulder, one brings the hand cart down to the quay with
   planks, oakum, a pitch kettle and canvas; the master and the captain go to the brow's foot.
4. **`work`**: aboard, each task as fast as the men at it, calling `repair(ship, part, amount)`
   (src/ship/shipDamage.js) as they get on, so `damageState` comes back bit by bit:

   | damage | what they do | rate (pace 1) |
   |---|---|---|
   | shot holes | a stage slung over the side they are on (both sides: two), two men on it with mallet and iron | a hole plugged and planked every 26 s (`repair(ship, 'holes', 1)`) |
   | water | four men at the pumps' brakes in the waist | 0.5 m³/s, more when she is deep (dry within ~200 s) |
   | a mast gone | four at the falls: the sheers raised over its step (16 s), the new spar swayed up from the quay and stepped (70 s) | `repair(ship, 'masts', id)` when it is in |
   | sails | three hauling new canvas aloft | a whole new suit in 110 s (`'sails'`, a little each step) |
   | lines | two splicing at the pin rails | a line every 4.5 s a man |
   | hull | caulking and paying with tar from the stages, once the holes are stopped | 0.45 % of her soundness a man a second |
   | a mast struck | two fishing it (last: it also rights the sails on it) | 22 s |

   The gang of eight is shared out by need (holes first, then the pumps, a mast, the lines, the
   hull, the sails); a task with nobody at it does not move.
5. **`return`**, **`done`**: sound again (hull 1, no holes, dry, sails whole, masts standing, no
   line parted), the gang goes back down the brow to the workshop and their stations, the cart
   home; her captain goes aboard to his quarterdeck: `F.repaired` (the world's time), an event
   *"… is repaired: her captain is aboard, she may sail"*.

**Her timbers put back.** Her voxels as the place built them are kept once at her berth
(`F.pattern`, src/ship/frigateWorld.js `takePattern`: each one's cell, material, tint, density,
flags, moisture, fuel, paint; ~90,000 for the Spanish frigate, ~1 MB, a 10 ms scan); what is missing
of them (shot away, burnt through: `missingVoxels`) is a need of its own (`needs().voxels`, *"her
planking shot through"*): the shot-holes' stages go over the side where they are (`holeSpots`) and
with each hole's work (26 s) its share of them is put back, at least `YARD.plank` (12), the nearest
the stage first (`refillHoles`: new oak as built, at the air's heat, unburnt; at her berth into the
grid, at anchor into her stash). A drawing's part that went with its voxels is not drawn again.

**An order to bring her in** (`yard.bringIn(ship)`, or her captain's `F.captain.order('quay', yard)`;
src/ship/frigateWorld.js `toQuay`): the quay's berth becomes hers (`yard.quayBerth()`: the berth,
its heading, the anchorage 70 m off it); under way her sailing master takes her there (made sail if
she lies under bare poles, home to the anchorage's line, rounded up, let go: `F.toQuay` phase
'sailing'), then she is warped in (her anchor weighed, towed to the anchorage, her head to the
berth's heading, hauled in sideways: 'warping'); alongside, an event, and a hurt ship is taken in
hand by the yard by itself. At anchor within 250 m she is warped in at once. Not a ship whose own
voxels lie at another berth (refused). From 300 m off in 8 m/s: alongside in ~15–25 minutes.

**The brow's voxels** (`yard.browCells()`: the docks' own over the brow's line and its steps inboard)
are taken up when the ship alongside leaves the quay (`rigBrow(false)`, their state kept) and put
back when one lies there again (`rigBrow(true)`), once a second with the yard's look round
(`scan`); its drawing comes and goes with them (render/shipyardDrawing.js).

**About the yard** a man walking keeps out of the others' way and yours (`giveWay`: someone in his way
within 1.8 m ahead and closer to his line than 0.7 m (you: 0.9, `sim.ai.player`) he steps round, to
the side of the line he is on, to his right when it is dead ahead (the other does too); too close at
his side, they part; on the apron he keeps 0.35 m off the quay's edge). Not the voxel walkers' A*:
the yard's ways are its own few points.

**The talk on the screen** (src/ship/yardTalk.js): standing by the captain and the master (within 7 m
of either, 1.2 s still) while they talk, each line goes into the dialogue box
(story/dialogue.js's box, story/dialogueBox.js) as it is said, the speaker named; *Stand by and hear
them out* (`job.talk.listener`), or *Walk on* (1, Esc): the box closes and that talk is left to them.
The world is not held. main.js `yardTalk.frame` each frame in the walk-through; the voyages' crews
talking ashore show the same way (`chatNear`), with a third choice, *Speak to them* (their crew's
conversation with you: src/voyage/crewTalk.js, main.js `talkTo`).

**The hull on the stocks** gets on (`yard.build`, `stepBuild`; `SLIP`): planked from the keel up
(SLIP.planking 1,200 s at pace 1, from the first strakes the docks are drawn with), launched down the
ways into the water (25 s), afloat off the slip (90 s), towed off; a new keel laid, its frames going
up one after another from the stern (45 s each), then its planking. Not while the yard's men are
away mending a ship. Its voxels follow (`slipVoxels`: the keel while she is on the slip, the frames
that are up; none once she is launched) and its drawing (render/shipyardDrawing.js `slipHull`:
render/docks.js `slipHull`, rebuilt a frame or a strake at a time, slid down the ways; the docks'
own drawing leaves it out, `slipHull: false`), events at each stage.

A battered frigate (three holes, 60 m³ of water, a mast gone and one struck, torn sails, five
lines, her hull at 55 %) takes ~5 minutes at pace 4 (the walking is not paced).
**Any frigate**: one alongside the quay is boarded by the brow; one lying still (anchored or held)
within 220 m is served by the **yard's launch** from the boat steps (the captain comes ashore in
it, the gang rows out eight at a time and climbs her side). One job at a time. A ship that gets
under way or is attacked breaks the work off (the men go back; put ashore if she left with them).

How it is made: a dozen men, each a plan of steps (walk along a few points of the yard's ways or of
her decks, src/ship/crew.js `crewNav`; act with a pose until the task is done), kept in the yard's
frame, a man aboard in the ship's and put into the yard's each step (she moves at her moorings).
Drawn by render/shipyardDrawing.js with the crew's drawing (render/frigateCrew.js: the full figure
near the camera, the instanced stand-in farther off) and their tools (adze, mallet, iron, pit saw,
plane, tar brush, the pump's brake, plank, canvas, papers).

**Cost** (node): the yard at rest 0.05 ms a step, in a repair 0.1–0.15 ms (max ~1 ms when a
task is planned).

What is not done: the men keep out of each other's way but are not the voxel walkers (no A* over
the voxels, not hurt by fire or shot); torn sails and lost masts are not drawn (the sea battle's
drawing); a part of her hull's drawing gone with its voxels is not drawn again when they are put
back; you cannot join the talk with lines of your own; only frigates (the open boats have no damage
of this kind); one ship in hand at a time; nothing is paid. The quay and the captain at the brow
were seen in the browser once; **the yard at work, a repair and the hull on the stocks getting on
have not been seen in the browser** (node tests only: test/shipyard.test.js).


## The submarine (src/sub/, models/submarine.js, render/submarine.js)

A WW2-style ocean-going diesel-electric boat, 68 m overall, 6.4 m in the beam over her saddle
tanks, 5 m draught surfaced (1 710 t dry, 1 930 t dived), test depth 200 m, crush depth 260 m;
four torpedo tubes forward and one aft, eight reloads forward and one aft; a deck gun forward of
the sail; a crew of ~40. One layout (src/sub/subLayout.js) for her simulation, her decks and her
drawing; her frame as the frigate's (x forward, y up, z to port, the origin amidships on her
surfaced waterline). `?scenario=submarine`.

### Her shape and her decks (src/sub/subLayout.js)

- **The outer hull**: each station a super-ellipse about the axis 2 m under the waterline (3.2 m out
  to each side, 3 m down to the keel, 3 m up), fine at the bow, drawn out to the shafts at the
  stern (`outerHalf`). Over it the free-flooding casing (its deck 1.65 m up, 2.8 m wide amidships,
  rising and narrowing to a flared bow) and the sail (the conning tower's fairing: its bridge at
  4.9 m, the coaming at 6.1 m, lower aft over the after platform).
- **The pressure hull**: 5.8 m across from 21 m aft to 21 m forward, coned to 3.4 m at its domes
  (±28 m); the conning tower's own cylinder (2.6 m across) on top. `insideHull` is her dry space.
- **Her decks**: the main deck (−1.6 m) the length of the pressure hull, from the bow the forward
  torpedo room (the tubes' breeches, the reloads on their racks), the forward mess (bunks three
  high, the table), the officers' quarters with the sound room and the radio room, the control room
  (the helm, the planesmen's station and its two wheels, the two periscopes, the ballast manifold
  and its board of lights, the chart table), the after mess and galley, the engine room (two
  diesels, a walk between them), the motor room and the after torpedo room. Under the control room
  the lower deck (−4.1 m: the pump room and the battery). Over it the conning tower (+1.4 m) and the
  bridge (+4.9 m); outside, the casing deck. Bulkheads with oval doors (a 0.2 m sill to step over).
- **Ladders** between them, steps a quarter of a metre up (0.15–0.3 m along: steep, but within the
  walk-through's 0.42 m step): the lower deck to the control room, the control room up through the
  pressure hull's hatch into the conning tower, the tower up to the bridge, the bridge down to the
  casing aft of the sail, and the forward (torpedo loading) and after (galley) hatches between the
  main deck and the casing.
- **Walk boxes** (`subDeckBoxes`, ~1 050): the decks in half-metre slices (a fifth of a metre in the
  conning tower) with the ladders' holes, the pressure hull's sides, the bulkheads, the steps, the
  conning tower's and the sail's walls, the bridge's coaming, a toe rail along the casing, what
  stands on the decks. The hatches' lids are doors of the walk body (shut, you stand on them).

### Her hull in the sea (src/sub/subDynamics.js)

A rigid body in six degrees of freedom, the frigate's way (src/ship/hullDynamics.js `mulv`,
sim/buoyancy.js `rot`, `waveHeight`):

- **Archimedes cell by cell**: the watertight envelope (the outer hull and the conning tower's
  cylinder) in ~3 100 cells a metre long, half a metre high, four across, each pushing up
  ρ·g·(its volume under the sea there), the sea's height over each column from the weather's
  waves. Deep (every cell under the lowest trough) the whole envelope at its centre: one force, no
  cells visited (a dived boat costs almost nothing).
- **Her weight**: the boat dry (ρ·(V₀ − the trim water), so that, her main ballast blown, she
  floats on her waterline) at G, set for a metacentric height of 0.35 m surfaced; dived, G is 0.33 m
  under the envelope's centre. Each tank's water is a weight at the tank, and mass she carries.
- **The water on her** (relative to the current): ahead ½·ρ·CdA·u|u| (CdA 4 m² deep; surfaced 2.7
  m² and the waves she makes past Fn 0.2), a creep at a crawl; across and up and down the long
  body's cross-flow ½·ρ·L·D·(Yv·|U|·v + Cdc·v|v|), its centre ahead of G with way on (the Munk
  moment); the foils, each in its local flow (her way, her pitching or turning there): the bow
  planes, the stern planes on their fixed fins, the rudder on its skeg, the sail as a fin (a snap
  roll in a hard turn), lift ½·ρ·A·U²·CL(α) stalling past 26°; yaw, pitch and roll damped. The
  screws' thrust along her axis, under G.
- **The bottom**: four points along her keel meet the bed (a spring, a drag, sliding friction).

### Her tanks, screws, helmsman and orders (src/sub/subSim.js)

- **Main ballast** (fore, the saddle tanks, aft: 226 m³, her reserve buoyancy, ~12 %): vents open,
  the sea comes in as fast as the head over the tank drives it (~20 s surfaced, 12 in a crash dive);
  blown by the air bank (1 600 m³ of free air: what it pushes out shrinks with the sea's pressure,
  1 + depth/10 atm), the low-pressure blower finishing at the surface. The **regulating** tank is
  pumped to neutral (the trim officer's sums: what she weighs against what she displaces), and at a
  crawl on the depth itself (she hovers); the **trim tanks** fore and aft by her pitch and the stern
  planes' steady work; the **negative** tank flooded for a crash dive and blown at 25 m.
- **The screws**: the diesels surfaced (1.2 MW: ~17 knots), the motors dived on the battery (0.25
  MW: ~8 knots); thrust = power / speed through the water, capped. The battery runs down dived and
  is charged surfaced; the air bank too.
- **The helmsman**: the rudder to her course (the swing checked); the telegraph for her speed; for
  her depth (her keel's) the rate she should be going down at, the stern planes to the pitch that
  gives it (±8.6°), the bow planes on the rate; more planes at a crawl.
- **Orders** (`sub.order(kind, arg)`): `course` (degrees, as the frigate's cruise), `heading`,
  `speed`, `depth`, `dive` (the bridge cleared, the hatches shut, the vents opened), `periscope`
  (14 m: the periscope's head 1.5 m over the sea), `surface` (vents shut, blow, rise; at the surface
  the blower, the bridge hatch opens), `crash` (the bridge cleared in seconds, every vent and the
  negative tank, full dive, ahead full; levelled off at 45 m), `emergencyBlow` (every tank with the
  bank's air, full rise, ahead flank), `stop`, `hold`. Measured: 40 m held within ±2.5 m (and
  hovering at 0.5 m/s within ±4 m); a crash dive to 20 m in ~35 s; surfacing from 40 m in ~120 s,
  an emergency blow from 45 m in ~30 s.
- **Her damage**: past her test depth the hull works (it creaks; its soundness falls with the
  excess); at crush depth (260 m, less for a damaged hull: ×(0.55 + 0.45·soundness)) it gives way
  (4.5 m² of holes) and she floods in seconds. A hole lets the sea in at Cd·A·√(2·g·depth); the
  pumps take 0.05 m³/s; the flood is a weight low in her. An open hatch under the sea floods her.
  On the bottom flooded, or far past crush depth: lost.

### Her torpedoes (src/sub/torpedo.js)

53 cm, 7.2 m, 1.5 t: out of the tube on the compressed air (11 m/s, a burst of bubbles at the
muzzle, a kick back on her), the motor started after a second, up to 20 m/s (~40 knots) for 4.5 km.
Its gyro takes it round onto its course (~170 m turning radius), or to a point set on the target's
track (the captain's intercept: its course and speed from the plot), then straight on; its depth
gear to the depth set (a ship's 3.5 m, a boat's 1 m, a submarine's where she is). A steam
torpedo's trail of exhaust bubbles rises behind it (its track on the sea when it runs shallow). A
homing one searches a cone of ±35° ahead to 450 m once armed and turns for the loudest thing in it.
Armed 30 m out, it strikes what its way passes through: a frigate's hull (src/ship/frigateWorld.js
`hullHit`), a boat (its plan and draught: a shallow runner hits, a deep one passes under), a
submarine's outer hull (a magnetic pistol: within 1.5 m). The warhead (280 kg TNT, ~1.2 GJ): a
column of water (as high as it is shallow: the spray's column and the blast's own drawing), the
boom; a frigate's side stove in (src/ship/shipDamage.js `hullRammed`, ~2.8 m² under her waterline,
most of her soundness), splinters among her men (`hullStruck`), lifted bodily, her lookouts taking
the submarine for a monster under the sea and running from it (`world.seaMonsters`,
src/ship/battle.js); a boat's planking blown in (sim/boats.js `holeBoat`, `boatBlast`); a submarine
holed (near misses within ~18 m by the distance) and thrown. Measured: a frigate torpedoed founders
in ~35 s; a motor boat swamps at once.

### Her crew, her captain and her sound room (src/sub/subCrew.js, src/sub/subCaptain.js)

- **The crew**: ~40 men at their stations (the helm, the planes, the periscope, the manifold, the
  sound room, the torpedo rooms, the engines), the off watch in the messes. Surfaced, the watch goes
  up: the lookouts by the tower and bridge ladders, a deck party out of the forward and after
  hatches onto the casing (the hatches open as the first man comes to them). Diving, "clear the
  bridge": every man down the nearest hatch (in a crash dive at a run), the last one shuts it; she
  floods only with every hatch shut. The torpedomen at a tube being reloaded set its pace (40 s).
- **Sonar** (every second): what is heard by its noise over hers (a frigate under sail 135 dB +
  15·log₁₀ of her speed, a motor boat 135, a rowing boat 110, a submarine on her diesels 140 and
  dived 118 + 20·log₁₀(1 + speed), a torpedo 160), less the spreading loss and her own noise (her
  speed; on her diesels she is deaf). Through the periscope or from the bridge what is on the sea is
  seen as far as the weather lets. A contact lost a moment stays on the plot half a minute.
- **The captain** (`hunt`, `patrol`, `hold`, `none`): a torpedo heard closing within 1.5 km, evade
  (hard over across its track, ahead full, deep; surfaced, a crash dive). An enemy (another flag,
  src/ship/nations.js): to periscope depth, an intercept course while it is far, then followed 15 s
  (her plot) and a spread of two from the bow tubes (or the stern tube when it is astern) to points
  on its track; a submarine dived: a homing torpedo set to the depth heard. Holding (`hold`), she
  does not move to attack: her gyros take the torpedoes round up to 90° off her bow or stern; after
  an evasion she stops again and comes back up.

### In the world (src/sub/subWorld.js) and you aboard (walk/subHelm.js)

- Every `submarine` prop is a boat on `w.subs`, stepped after the frigates (sim/simulation.js). Her
  decks are a walk body with her whole rotation (she pitches as she dives; the walk-through rides
  with her). Inside her pressure hull is dry however deep she is (`w.dryAt`: walk/walk.js `inSea`
  asks it, so you are not in the sea in her control room at 40 m); flooded, the water is in her.
  Her bow wave and wake surfaced, the swirl over her running shallow and the periscope's feather,
  the vents' plumes as she dives, the sea pouring off her casing as she surfaces (the spray's
  events: render/waveSpray.js).
- **Aboard**: from a boat alongside (E: up her side onto the casing, walk/boatRow.js) or from the
  quay or the water by her side (E). Her hatches open as you come to them (surfaced).
- **The helm** (E at the helmsman's station in the control room): W/S the telegraph, A/D the
  rudder, R/F the planes (let go: she holds the depth she is at), G flood and B blow the main
  ballast, 1 surface, 2 periscope depth, 3 to 60 m, C crash dive, X emergency blow, Space a bow
  tube at the nearest enemy heard or seen (T the stern tube), V the periscope (the mouse turns it;
  a circular field with its cross), E hands her back. The board: her depth and the depth ordered,
  speed, course, the telegraph, rudder and planes, the main ballast, the air, the battery, the hull,
  the tubes and the sound room's contacts.

### Her drawing (render/submarine.js)

- **Outside**: one smooth hull (170 stations of 56 points) in the library's painted steel, light
  grey over her waterline and near black under it, with the water's colour over what is under the
  sea (render/waterSurface.js `addUnderwater`); the planked casing with its rows of flooding holes,
  the flared bow; the sail with the bridge, its binnacle and torpedo sight, the after platform's
  rail, the periscope standards; the deck gun; the jumping wires; the bollards; the tubes' muzzles.
  What moves: the bow and stern planes and the rudder as her planesmen and helmsman have them, the
  two bronze screws turning, the hatches' lids, the tubes' outer doors, the periscopes raised at
  periscope depth, her ensign surfaced. The planes, the rudder, the screws and the hatches' lids are the 📦 library object
  ships/ships/submarine's, its file their source since FEAT-200 (`subParts`: each part about its pivot as the
  file has it, the fixed fins ahead of the stern planes a stern plane's foil sized; drawn empty and unculled
  till the file is in, the scene ready once it is); her hull with its holes, her inside and her crew are still
  drawn from this code.
- **Inside** (within 70 m of the camera): the pressure hull's inside painted cream on its frames,
  the decks' tread plates, the bulkheads and their oval doors swung open, the ladders, each
  compartment's fittings (see her decks above), the pipes and cable runs along the deckhead, the
  lamps: white surfaced, red dived (flashing red when she floods); three of the view's lights at the
  lamps nearest the camera inside her. The reloads on their racks (as many as are left), one swung
  across and run into its tube while it is being reloaded.
- **Her crew**: the instanced figures (render/crowdFigures.js) at their stations, walking the decks,
  climbing the ladders (the climbing pose), on the bridge and the casing.
- **The world's** (SubmarineFx, a renderer of the view's as the kraken's is): the torpedoes running
  (instanced, and the reloads racked inside her: their look is the 📦 library object vehicles/military/torpedo, its file the
  source since FEAT-200, read by `torpedoLook` (centred, faceted), the scene ready once it is in);
  the bubbles (the screws' wash, the tanks blown and vented, the torpedoes' trails, the launch's
  burst, a hull leaking, the blast's gas: rising, wobbling and growing, gone at the surface); an
  explosion's flash, the white dome on the sea and the column of water falling back; inside a
  submarine's dry spaces the sea is not drawn (it is the other side of her hull); under the sea
  (not inside one) the view is the water's murk, darker deeper.

### Cost

Her step alone ~0.1–0.4 ms at 0.1 s surfaced in a sea (the cells and the waves' columns), almost
nothing deep (one force); the submarine scenario's whole step (two submarines, a frigate and her
crew, a boat, a 100 × 50 × 100 m place) ~20 ms in node at 0.2 s.

## Vehicles on the rigid-body engine

The engine itself is described in [Impacts, rigid bodies, floating and sound](physics-and-sound.md#rigid-body-physics-srcphysics).

### Vehicle adapters (physics/vehicles.js)

Each vehicle becomes one chassis body plus a force generator, so it meets debris, crates,
ragdolls and the voxel world through ordinary contacts:

- `RaycastVehicle(world, chassis, { wheels })`: per wheel a ray down the chassis from its mount;
  a spring–damper strut; tyre grip in the ground plane (lateral slip curve, drive, brake, rolling
  resistance) inside the friction circle μN; the forces at the contact (and back on a body it
  stands on). `controls = { throttle, brake, steer }`. Tested: it settles on its springs, drives,
  steers and brakes.
- `RotorForce(body, { hub, axis, maxThrust })`: collective thrust along the cyclic-tilted rotor
  axis at the hub, rotor reaction and tail-rotor yaw torque; `hoverCollective()`.
- `HullBuoyancy(body, { cells, level })`: buoyancy from a hull's own displacement cells.

### The vehicles on the core (physics/vehicleCore.js, carCore.js, boatCore.js, heliCore.js)

Cars, boats and the helicopter run on the engine (the default for all three; `v.physics =
'legacy'` puts one back on its old model, `VEHICLE_PHYSICS=legacy` all of them for a headless run).
A sim World has **one** `PhysicsWorld` for everything (`sharedWorld(w)`: `sim.rigid`'s when it is on,
else one made on demand and taken over by `sim.rigid` if it is enabled later): the cars, the boats,
the helicopters, the debris chunks, loose things, fragments and ragdolls, the people near a moving
car and the carrier's hull. Each body has its own view of the grid (`body.collider`: the
vehicles' `vehicleCollider`, not liquid, not grass / leaves / snow, not a vehicle's own stamped
voxels, the world's edge a wall; the boats' only the hull's points; the debris' the grid without
the vehicles' stamped voxels, so a chunk hits a car's body, not its voxels) and a collision group
(`GROUP`, `MASK`: people meet cars only; the carrier's hull meets boats, helicopters and
debris). In a simulation's frame (`motionStep`: `beginVehicleFrame` … `endVehicleFrame`) each kind
does its part before the step as it comes (the boats' models, the drivers, the pilots, the debris
captured), the world steps **once** for all of them at the end, then each takes what it did
(`stepVehicles(w, PW, bodies, dt, post)`); outside a frame (a test stepping cars, boats or a
helicopter alone) the world steps at once with only those bodies moving and the rest held where
they are as obstacles (`stepAlone`). A car or a boat stepped outside a simulation gets a world of
its own on its `env.ground` as a heightfield, or open water. Their models drive the bodies two ways:

- **Cars, by forces** (`carCore.js`): the chassis is a convex box (bevelled underneath) from the
  old ground clearance to the roof, the mass `massOf(c)` (load and fuel: kept up to date), the
  centre of mass at carSpec's `cgX`, `cgH`. Four spring–dampers (~1.6 Hz, ζ 0.55, preloaded with
  the static weight: at rest the model origin is on the ground, as before) push along the ground's
  normal at the wheels; the ground under each is `env.ground` as before (voxels, ruts, sinkage,
  per-wheel grip from `sim/groundContact.js`). Every substep the body's force generator runs
  carPhysics' `subStep` unchanged (drivetrains, EV / hybrid, ESP, steering, brakes, tyres) at
  1/120 s (1/240 s below 4 m/s, where the tyres are stiffest; the old model ran at 1/300 s) over the body's velocity (`env.core`: it does not move the car), with the axles' loads
  the springs' (so a wheel in the air grips nothing and the load moves across in a turn); the
  velocity and yaw-rate change it makes, less the slope's pull (gravity's job now), is applied as a
  force at the ground under the centre of mass and a torque about the vertical. So it dives under
  braking, leans in a turn and, with enough side force for its track and centre of mass, rolls
  over (a jeep turned hard across a 20° slope; not a low car, not on the flat). What it hits is a
  contact (voxels, the other cars' bodies): each impact (closing speed, point, normal, material)
  goes to `sim/cars.js` for the damage, the crash sound, crushed cells and `sim/impact.js`; two
  cars exchange momentum through the contact. A parked car's body sleeps; c.x … c.roll, c.vx …
  are the body's (written from outside, they are taken over: placed, set moving).
- **Boats and the helicopter, by tracking** (`boatCore.js`, `heliCore.js`): the model moves its
  vehicle as before (Archimedes over the displacement cells on the waves, water aboard, added mass,
  drift, wind, oars, outboard, sail; the pilot model and the failures' descents), the body is given
  the velocities that take it there (`trackPose`) and the world steps; with nothing in the way it
  arrives exactly (the old results are kept), and what a contact or a joint changed
  (`trackedChange`) goes back into the model's velocities. A boat's hull is the convex hull of its
  lines (mass, G, inertia from `updateMass` with the water aboard); boats bump each other; the
  painter is a rope `DistanceJoint` from the stem to the ring (`f.mooring.taut`, `.tension` from
  what it takes out); against the voxels only the hull's points, and soft beds (sand, mud, soil)
  are left to `groundContact`'s furrow; a boat built touching a pier collides with nothing until
  clear. The helicopter's airframe (cabin, tail boom, two skids; the centre of mass high in the
  cabin) is carried while it flies or stands; flown or tumbled into something above the ground (a
  wall, its boom into the ground) that is its crash; its crash (`crash()` decides how hard, as
  before) lets go of it: a free body with the velocity and spin it hit with that lands on its
  skids or tips over a skid onto its side or roof; the wreck lies where the body comes to rest.

What meets what in the one world:

- **Helicopters** meet each other, the cars, the boats and the carrier's hull: flown into one
  another both crash (their models decide how hard) and tumble on as free bodies; one coming down
  on a car presses it into its springs and dents it (the car's impact code: by the energy of the
  hit) and the wreck lies on it; skids on another body (a car's roof, a boat) are the model's
  ground there while they touch (`h.core.under`). The airframe's mass follows the fuel burnt
  (`heliBodyMass`).
- **Debris** (sim.rigid's chunks, fragments, loose things) hitting a car pushes it through the
  contact and dents it (`c.dents`, `c.struck`, damage by the impact's energy, a knock heard);
  a boat or a helicopter takes the push in its model's velocities (`trackedChange`).
- **Explosions** push every vehicle body in range (`blastVehicles`: as debris, v0·k·√(2m), at the
  point of its box nearest the blast and square to that face, so a charge under one side rolls a
  car over); a car is damaged by it ((Δv / 5)²), a boat or a flying helicopter takes it in its
  model's velocities.
- **People** near a moving car are upright capsules of 85 kg (`physics/peopleCore.js`) held where
  they stand: the car gives up his share of its momentum through the contact; above 2 m/s he is
  knocked down and hurt (sim/impact.js; you: a hit) and thrown off its side, slower he is pushed
  aside.
- **The carrier's hull** (the whole ship round the deck's slice: `physics/shipCore.js`, a static
  compound of convex sections from the drawn lines, `models/carrierLines.js`) stops a boat
  against its side or transom (a knock on steel) and a helicopter flown into it.
- **Cars and boats** meet each other on a ramp or a beach like any two bodies.

The solver applies restitution as a velocity target per contact from its closing speed before the
solve, all of a manifold's points together (simultaneous passes, then sweeps alternating in
direction): two cars hit square bounce back square.

Performance (ms of CPU per simulated second, old model → core): a car alone about equal (it was
~2.8×: the tyres at 1/360 s inside the force generator, CCD and contact searches on the
heightfield every substep); a car in a voxel street ~0.75–1.0× (it was 1.45×: the voxel-corner
test scanned the car's whole box each substep); a boat ~1.0–1.2×; a helicopter ~1.4–2× of a
tiny 0.1–0.3 ms (it was 4–11×: a world per helicopter, its four-part airframe against the grid
every 1/120 s); parked cars asleep cost ~0.07 ms each. What did it: a vehicle keeps a free box
round it (the grid is scanned again only when it leaves it, at most every 0.1 s: `worldFreeOf`),
the grid's exposed corners are found from a one-pass occupancy of the box (`gridCornersIn`), a
carried body with nothing in its way to its target is put there without the world's steps
(`clearWay`), a world whose moving bodies all sleep is not stepped, no island search when no body
is ready to sleep, the tyres at 1/120 s on the move, fewer allocations (inertia, AABBs, the car's
scratch). test/vehicleWorld.test.js checks the budgets.

**Limitations**: contacts are matched by position (no persistent features); polyhedron–world
contacts sample corners (an edge crossing a voxel edge is caught a substep late);
capsule–polyhedron uses a line search (fine for these shapes, not exact); restamping snaps a
turned chunk to the grid (a voxel with no free cell is lost, counted in `sim.rigid.stats.lost`);
a chunk's fire and the air round it pause while it flies; chunk impacts do not yet crack what
they hit; ragdolls are drawn only (the sim's casualty stays where he fell; a man thrown alive,
out of a car or by a throw, is the sim's body, the ragdoll giving only his limbs); boats and helicopters are carried by
their own models (above).

## What the vehicles shake and push (sim/shake.js; PLAN3 CY)

Every vehicle heavy or loud enough is a source of the shake field
([physics-and-sound.md](physics-and-sound.md#vibration-and-pressure-waves-simshakejs-plan3-cy)),
gathered ten times a second from `w.cars`, `w.helis` and `w.flights`:

- **The tank** (and a truck over 3.5 t): its tracks and weight through the ground, ~0.3 + 0.28 v mm/s
  at 10 m (~3 mm/s at 9 m/s), carried far on rock, less on soil, least on sand and mud. Felt ~200 m off
  on soil (a `'rumble'` noise the AI hears, `feels(w, p)` for one lying down), the camera shaking as it
  passes, a pond rippling, the leaves shivering, cups rattling and creeping, dust off the ground.
- **The helicopter**: its rotor wash, vi = √(m g / 2ρA), down under the disc and out along the ground
  in a ring (strongest under ~2 rotor radii of height): the grass flattened out from under it, the
  trees leaning away, the leaves and litter whirled, the dry sand and dust blown out; over the water
  a ring of spray and ripples. Its blades' beat is felt in the ground under a low one.
- **The jet**: a low pass leaves a wake down and out from its path (the trees bent and swinging back,
  the litter lifted), a trail of spray under 30 m over the water; supersonic, a boom every two seconds
  along its carpet (the windows rattled, a weak pane broken under a very low one, the double crack heard).

## Damaged piece by piece: ships and vehicles (PLAN3 DG)

On top of the sea battle's damage (src/ship/shipDamage.js: her hull's soundness, the holes and the
sea through them, a mast with three balls in it over the side, torn sails) and her fires
(src/ship/shipFire.js), src/ship/shipParts.js keeps what is left of her part by part, and her
ship's own step feels it (src/ship/frigateSim.js: a sail's `s.keep`, `ship.rudderK`,
`ship.partLoads`). Stepped under way (src/ship/frigateWorld.js, after her fires): ~0.05–0.13 ms a
step (the first ~1 ms, building her index of lines by mast and side).

- **Lines** (`ship.parted`: id → { by, t }). Parted by a ball passing within `PARTS.shotR` (0.35 m)
  of one (`rigStruck` → `shotThroughLines`: the ball's step against each line's rest polyline,
  boxes first), cut by a blade (`cutLine(sim, F, id, 'blade')`), by an arrow (a 25 % chance within
  0.1 m), burnt through by a sail burning on them, or snapped by overload (its tension from
  src/ship/rigging.js when near, or its sail's pull: over its kind's breaking strength `PARTS.breakN`,
  the engine's hemp kinds — sim/lines.js `RIG_HEMP`: a shroud 250 kN, a stay 300 kN, a sheet 70 kN, a
  brace 50 kN. Near the eye a line so loaded is an engine line hauled by the load, `haulLine`,
  `pullLine`: it parts where the solver's tension passes its breaking load, ENG-132; far off over it
  for `PARTS.overT` 1.5 s). A sheet
  or a tack gone: the sail flogs (it draws `PARTS.flog` 15 %, and in a breeze it tears itself to rags);
  a brace: it draws 60 %; the halyard or the jeers: the yard comes down, it cannot be set; a shroud,
  backstay or stay: its mast held the less.
- **Masts.** Each holds in bending what its spar and its standing rigging hold (`PARTS.mastM`: main
  6.0 MN·m about the upper deck, fore 5.6, mizzen 2.2), × (0.05 + 0.95·support^1.5), support = ¾ its
  weather shrouds' and backstays' share left + ¼ its stays' (or backstays', as the pull goes). The
  load: each of its sails' pull × its height over the deck. Over it for `PARTS.mastT` 4 s (a gust's peak, a wave's roll ridden out) it breaks (`dropMast`):
  over the side to her low side, its sails and the lines up to it with it (`ship.mastFall`: drawn
  falling, render/shipWreckage.js). All plain sail in a 14 m/s breeze loads the main ~1.9 MN·m; its
  weather shrouds shot away, it goes. The sails over the cap pull it about the cap (`PARTS.topM`):
  over that, they blow out of their bolt-ropes (shot away, tatters) — a 22 m/s gale takes her
  topgallants, her masts hold.
- **The wreckage alongside** (`F.wreckage`): the fallen mast held by its rigging: its weight on her
  chains on that side (6×10⁴ N: she lies over to it) and its drag (½ρ·9 m²·v², at her side: she
  slows and her head swings), until her men cut it away (`PARTS.cutAway` 45 s × her carpenters'
  skill). In a calm she heels ~0.02 rad to it.
- **Sails.** Holed or torn, a breeze over 160 Pa on the cloth splits them further; over 650 Pa for
  1.5 s they blow out. Burning (`igniteSail`: a fire arrow, her deck's fire up the rigging, the sail
  below): the canvas goes at 0.012 + 0.0016·U a second (~35 s in a 10 m/s wind), what is burnt
  draws nothing; at 0.35 the sail over it catches, at 0.5 burning scraps fall on her deck under it
  (a fire there), at 0.8 its sheets and halyard burn through, at 1 it is gone (burnt: tatters).
- **Her deck's fires spread** (src/ship/shipFire.js `F.fires`): one over 2.2 m sets the planking
  downwind of it alight every 8 s; burning 50 s on her upper deck it burns through to the gun deck
  (`F.deckHoles`); on her gun deck over a cargo that burns (rum, oil, cloth, timber, grain) it grows
  faster and eats the cargo. Her fire party douses × its skill.
- **Her rudder** (`D.rudder` 1 → 0): a strike under her counter, low at her stern (aft of
  `DAMAGE.sternX`), takes 25 % and more of it; `ship.rudderK` holds the rudder to that share of its
  throw (src/ship/frigateSim.js controls), gone she cannot be steered. `repair(ship, 'rudder', k)`.
- **Her gear and load** (`F.load`: { cargo: { kind, kg, secured }, powder, shot } kg; the frigate
  model's *Her cargo*, *Powder*, *Round shot*): over what her lines were drawn for (`LOAD_STD`: 6 t of
  powder, 30 t of shot) she sits deeper (120 t of grain: 0.26 m), less lifts her; each gun fired takes
  its 2.7 kg charge and 8.2 kg ball; an unsecured cargo heeled past 15° shifts to her low side and
  stays (she lists). Her magazine blows up only with 200 kg of powder in it or more, with the
  powder's energy (3 MJ/kg).
- **Fire arrows on her** (`arrowAboard`, asked by src/ship/frigateWorld.js missileHitsHer for every
  arrow's sub-step over her): into a sail set (alight, 75 %), a line (cut, 25 %), a man on her deck (a
  blow: sim/injury.js; burning, a fire at his feet: `m.burning`), her deck (a burning arrow: a fire,
  40 %, a third of that in the rain).
- **A blast in her rig** (`blastAboard`, asked by src/ship/frigateWorld.js shipBlast for every burst
  near her: a shell, a grenade, a mine): within 2.5·∛(E / 1 MJ) m her lines parted, her sails torn
  (and alight, a heavy one), a mast within half that of its foot struck; over 20 MJ it breaks.
- **Her carpenter's party** (`F.damageControl`, or a crew rated by skill): the wreckage cut away
  first, then a hole plugged every 40 s, then a line spliced every 20 s (sheets and halyards first),
  × their skill.
- **Mended** (`repair`): 'lines' splices `ship.parted`; 'masts' clears the fall, the wreckage and the
  lines up to it; 'rudder'. `partsState(F)` says what is left (parted, masts, falling, wreckage, each
  sail's torn / burn / keep / lost / burnt / flogging, rudder, water, leaks, fires, load).
- **Drawn** (render/shipWreckage.js, from render/frigateSail.js): a falling mast (its spar, yards and
  the rags of its sails pivoting over the side about its stump, faster and faster, lying half under
  alongside, its shrouds to her chains; cut away, it drifts astern and sinks); a sail burning (flames
  over its cloth, a column of smoke downwind, a glow); a parted line hanging from its upper end,
  streaming to leeward (`dangling`).

**Vehicles** (sim/vehicleParts.js; on top of a crash's harm, sim/suvParts.js `crashDamage`, and the
hit zones, sim/ordnance.js `carHit`): each hit on a car, an SUV, a truck or a tank finds the part it
struck (`partAt(c, zone, local)`) and hurts it (`vehiclePartHit`, by `PART_HP`: a wheel 30, a track
150, the engine 160, the steering 70):
- a tyre holed (sim/tyres.js: it goes down by its hole, a heavy hit bursts it; the pull, the drag and the rim are
  the dynamics', no input pull), a wheel broken (1: the rim on the ground, it drags and pulls hard, ≤ 5 m/s);
- a tank's track (low on its side) thrown at 1: that side drives nothing, the tank only slews round
  the dead track (sim/tankDynamics.js), both thrown: it cannot move;
- the engine: its power falls with it (`W.power`: the tank's drive, the throttle held to it), dead at 1;
- the steering (a front corner low in the engine bay; a tank's final drives at its back): sluggish
  (× 1 − 0.6·s), jammed where it was at 1.
Whoever drives feels it through `wreckInput` (sim/suvParts.js → `partsInput`). `partsOf(c)` says
what is left.

## One vehicle physics path (PLAN3 DV)

Vehicles behaved differently scene by scene (the winter road's cars, the armour range's tank and
crushed car, the SUV track's crash). The audit, 2026-12-03, of what each kind does on each count,
and what is now shared.

### The audit: how each kind meets the world

| kind | ground contact | other vehicles | structures (voxels) | props | people | damage | crushing, debris |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **car, van, truck, bus** (models/car.js; the city's buses near you are these) | the rigid-body core (physics/carCore.js): a chassis on four springs over `env.ground` (sim/cars.js `smoothGround` → sim/groundContact.js `wheelContact`: ruts, sinkage, grip) | the core's contacts with every other core car (`carsCollided`) | the core's contacts with the voxels (`vehicleCollider`) → `hitSomething` | dynamic bodies in the same world (`struck`: debris, a drum, a boat) | bodies near a moving car (physics/peopleCore.js `peopleNear`, `runOver`) | `crashWatch` (Δv) → sim/suvParts.js `crashDamage`: crashDeform, crashGlass, tearOff, wheels, engine; `damage` by the impact | `ramStructure` (below) |
| **SUV** (sim/suvDynamics.js, its own per-wheel model) | its own wheels on `env.ground` | `collideCars` among the own models only | `collideWorld` (planar: put back, the closing velocity taken out) → `hitSomething` + `suvImpact` (its parts) | voxel props as voxels | `collidePeople` | as a car, plus its parts (`suvImpact`, sim/suvParts.js) | as a car |
| **tank** (sim/tankDynamics.js) | the ground under its tracks, riding up what is lower than its climb (`CLIMB` 1.1 m) and a crushed car (`rideHeight`) | `collideCars` among the own models; a car under its bow by rule (sim/tankCrush.js) | `crushAhead` → sim/tankCrush.js: a bending check per probe across its bow (`breaksInBending`, mass vs push: blocked), the rest broken out | `crushLoose` (drums, crates flattened), saplings snapped | `collidePeople` | its armour: a twentieth of a car's | the car crushed by rule (roof to the sills: `CAR_ROOF`), the structure by `ramStructure` |
| **bike** (sim/bikeDynamics.js) | its own two wheels | `collideCars` among the own models | `collideBike` → `hitSomething` | as voxels | `collidePeople` | the rider thrown (sim/occupants.js) | none |
| **boat on land** (sim/boats.js, physics/boatCore.js) | its keel's furrow in the soft beds (sim/groundContact.js `boatGround`; the boat collider has no beds) | other boats' bodies | its hull's points against the voxels | bodies | none (boats do not meet people) | sim/shipDamage.js for ships | none |

What differed (and was what the user saw):

- **A car on the core and a vehicle on its own model never met.** `stepCarList` stepped the core
  cars in their physics world and the SUV, tanks and bikes apart, with `collideCars` only among the
  latter: a car drove through the SUV or a tank's side as if it were not there.
- **What a vehicle broke depended on who rammed it.** A car or the SUV cracked three spheres round
  the contact point by a "force" clamped to 0.3–4 (sim/crush.js `crush`), whatever the energy, at
  the contact's height (the winter bridge's parapet: the point was over its top, and a 1.5 t car at
  11 m/s broke none of it); the tank crushed spheres of a fixed force across its bow, its own crushed
  car's voxels too.
- **Damage between cars** was (v/30)² of the closing speed for both cars whatever their masses.

### The shared path

- **Collision** (sim/cars.js): the core's contacts among core cars as before; every pair across the
  two paths (a core car against the SUV, a tank, a bike) through the same box test and impulse as
  the own models' (`collideCars` with a pair filter, after both have stepped; what it moves of a
  core car reaches its body at the next step through `adoptWrites`). A tank driving onto a car ahead
  of it is left to its crushing rules (`ridden`), not pushed apart.
- **Damage between vehicles** (`vehiclesMet`, the core's contacts and the boxes alike): each takes
  the change of speed it felt, Δv = v·m_other/(m_a + m_b)·(1 + e), as the wall crash that stops it
  as hard ((Δv/1.2 / 26)², a tank a twentieth), the SUV its part there, a battery's cells crushed;
  one impact (the sound). The crush, the glass, the parts and the people are the Δv each felt
  (`crashWatch` → `crashDamage`), as before.
- **Structures** (sim/crush.js `ramStructure`, for every vehicle, from `hitSomething` and the
  tank's `tankCrush`; the dragon's charge, fall and tail too: ai/dragonWalls.js, PLAN3 FA, a push
  straight down laying the patch flat): the structure's share of the energy the vehicle brings (`RAM_SHARE`: a car's
  crumple zone takes 60 %, a tank's hull 15 %, a dragon's body 45 %) breaks out the voxels of the face it presses with (its
  bumper to its bonnet across its width; a tank's glacis over what its tracks climb), nearest first,
  each costing its tensile strength × its volume × `RAM_WORK` (0.06: calibrated on the SUV's ram
  through the test track's brick wall, 14 m/s); what is left cracks the next one (`w.crack`, counted
  against it the next time: a push that cracks it a little each tick breaks it in the end). What
  breaks comes away as rigid lumps of up to four voxels where the world has rigid bodies (bricks,
  blocks), else as flying voxels, thrown on along the push fast enough to clear their own cell; its
  dust goes into the shared dust volume (sim/groundDust.js); the place is marked for the load check
  (sim/collapse.js `markDamaged`, now in sim/collapseMarks.js), so a lintel, a floor or a roof that
  lost its support sags and comes down. Not the ground, liquids, steel plate, nor any vehicle's own
  voxels. The tank's bending rule (`breaksInBending`, too heavy to shove) stays the limit: what does
  not break by it stops the tank; what does is broken out by the work its tracks do over the tick
  (push × the way it went), the tank slowed by that work against its 62 t (F = E / (u dt)), its
  tracks driving it on again.
- **Ground contact**: each kind keeps its own ground model (the core's springs, the SUV's wheels,
  the tank's tracks), all over the same `env.ground` (sim/groundContact.js). Two fixes in it: a
  core car's wheels are drawn where its tyres meet the ground (render/cars.js `wheelLift`: the chassis
  dips up to ~0.16 m on its springs braking or loaded, and the wheels drawn on it went into the road
  with it); and a tank climbs only what is lower than its climb (`CLIMB`, sim/tankCrush.js) unless
  it is the ground or a heap of rubble (what broke away and landed is marked `F_BROKEN`, sim/vessels.js
  and the rigid chunks: `voxelGround` says `rubble`), no steeper than ~37° for the way it went, and
  what lies on a vehicle (bricks on its deck) is no one's ground (`voxelGround`): a house's walls of
  1 m voxels were a stair to its roof, and the bricks falling on its own hull lifted it 9 m.

### What was wrong where, and why

- **winterRoad (winterPass)**: the cars collide on the core (two of them met on the bridge's ice in
  the browser, both crumpled: 0.31 and 0.18 m); the "burst like an explosion at the rear" was the
  exhaust's plume: at a few frames a second each frame's dozen puffs were all put at the pipe's
  point, a dense white ball a frame behind every car (render/carWinter.js: now strung along the way
  the pipe went in the frame and aged by it, each fainter, the vapour a veil); the "sinking" was the
  wheels drawn on the chassis as it dipped on its springs (above); the parapet broke none of itself
  (above: the contact point over its top and a force not by the energy; now the corner of its end
  comes off at 11 m/s). A car into an SUV, a tank or a bike went through it (above).
- **armourRange**: the crushed car's "floating parts" were its steering wheel, drawn at its height
  over the body flattened to its sills (render/cars.js: now down with the roof and gone into the dash
  once it is folded in); the crushed car could also be shoved 16 m ahead of the tank by the new
  cross-path collision before its rules took it (`ridden`). The wall pieces that "disappear and come
  back" were the voxels the tank's crush knocked off at 1–3.5 m/s: on the range's 1 m grid they fell
  back into their own cells (gone while they flew, back when they landed); every piece now clears
  its cell (`crush` and `ramStructure`). The ash "like lava" was a burnt cell of grass turned into a
  full cell of ash (150 kg/m³, from 4 kg/m³ of grass) whose core, 1 m of an insulator, held its
  heat for days (still 1014 °C a minute on, drawn glowing): ash is now as much as is left (its share
  of what burnt at its own density, sim/simulation.js; charcoal, which burns on, keeps its cell), a
  film at the temperature of its surface, cooling as the fire round it passes. The tank's driver was killed by the bricks of the
  house it drove through (ai/enemies.js `debrisHits` and sim/collapse.js now skip a man under
  armour, `inCar` a tank).
- **The house on the tank's lap** (scenarios.js armourRange, a furnished brick house, 7 × 5 m, at
  (116, 73.5), its gable ends square to the leg from (122, 65) to (110, 82), the lap's 'ram' legs
  straight through it): the tank, 5.6 m/s before it, is slowed to ~1.5 m/s breaking out ~100 voxels
  (its walls, windows, furniture), the roof and what the walls held fall by the load check (~90
  more), and it rides on over the rubble and the slab (up 1.5–3 m on the 1 m grid) back to its speed.
  A heavy one (concrete, 0.5 m walls, two storeys) stops it at its wall (test/oneVehicles.test.js).
- **suvTrack**: its crash is the reference and unchanged (the Δv, the crush, the parts, the driver
  through the windscreen: test/carCrash.test.js); the wall loses more of itself to the ram (~34 of
  its cells at the first ram where the spheres took ~20), thrown on as rigid lumps.

### Cost

Node (the laptop, `%TEMP%/claude/oneVehicles-work/bench.mjs`, the whole step at 1/30 s): winterPass
56–70 ms a step before and 60–77 after across runs (the machine's noise is ±5 ms; the vehicles'
own code in a CPU profile, 20 s of it: cars.js, carCore, groundContact, the physics world and the
voxel collider 790 ms before, 915 after, +0.2 ms a step, most of it `voxelGround`'s look at what a
ground voxel lies on); armourRange 23.7 ms a step before, 21.8 after (with the house). The
cross-path collision is a box test per pair across the paths, only when a scene has both kinds;
`ramStructure` runs only at an impact or a tank's push (a sphere's voxels sorted: well under a
millisecond for a car's ram on the 0.25 m grid, a tank's tick on the 1 m grid).

**Captures** (headless GPU Chrome at high, `%TEMP%/claude/oneVehicles-work/shots`; frames 100–270 ms
there whatever is drawn, the loads 3–4 min): before-wp-red-rear, before-wp-van-rear,
before-wp-truck-rear, before-wp-red-side (a white ball behind every car, a frame's puffs) against
after-wp-* (a thin trail); after3-headOn2-* (the red car, 1.4 t, and the box van, 2.2 t, at 10 m/s
each: the car thrown back at 4.5 m/s, crushed 0.54 m, its windscreen crazed, parts and fluids on the
road, steam; the van 0.32 m); before-pp-* and after3-parapet2-* (at 4.5 m/s nothing came off; at
8.5 m/s the end of the parapet breaks, chips flying); before-ar-car-crushed against
after-ar-car-crushed (the steering wheel no longer over the flattened car); before-ar-far-60 (the
crater ringed with glowing "lava" veins) against after-ar-far (dark ash); after-ar-house-in,
-through, -after (the tank into the brick house, on its rubble, the ruin with the bricks round it);
before-suv-wall-* and after-suv-wall-* (the SUV's crash at 26.6 and 26.7 s, crush 0.69 and 0.70,
damage 0.37 both: unchanged).

**Left:** a crushed car's core chassis keeps its full height (a car driving into it meets a 1.45 m
box) and its hidden voxels are not flattened with its drawn body; a tank still crushes a car by its
rule (the roof against `CAR_ROOF` × the car's weight), not from contact forces, and does not crush
another tank or a boat; each kind keeps its own ground model (the core's springs, the SUV's wheels,
the tracks, a bike's two wheels) over the one `env.ground`; the own models meet the core cars as
boxes (no rolling over each other, no yaw from an off-centre hit beyond the box impulse's); a boat
on land does not meet a car; the house on the range's 1 m grid is coarse (its 0.15 m slab a 1 m step
the tank rides up; timber breaks out as voxels, not splinters); the tank field (tankDuel) has no
building yet; the exhaust's plume at a few frames a second is still a trail of soft sprites.

## Tyres: squashed, holed, flat, on the rim (PLAN3 EU)

Every wheel of a car, a truck, the SUV, a motorcycle and a bicycle has a tyre (sim/tyres.js), one
model that each vehicle's own dynamics reads: the axle model of sim/carPhysics.js and the springs of
physics/carCore.js, sim/suvDynamics.js per wheel, sim/bikeDynamics.js. A tank has none.

- **Its air**: a gauge pressure by kind (a car's 2.3 bar, the SUV's 2.5, a truck's 6.5, a
  motorcycle's 2.4, a bicycle's 3.5) in its volume (30, 40, 90, 12, 2.5 litres). A hole lets it out
  as an orifice does: choked (sonic) while the pressure is over ~0.9 bar gauge, dP/dt = −198.6·A/V·P_abs,
  then subsonic (√(2ΔP·ρ)). A rifle round's two holes empty a car's tyre in ~4 s; a spike strip's
  hollow spike (one or two of them go in and break off, their 3 mm bores open) in 10–30 s; a glass
  cut by its size, from seconds (a 20 cm shard's slash) to minutes; a nail (its shank in the hole) in
  ten minutes and more; a blowout at once. A bicycle's thin tube goes down several times sooner.
- **What the pressure does** (f = P / P0): the tyre's vertical stiffness is mostly its air (the
  carcass ~12 %): under the same load it squashes more, its corner sits lower (`drop`: the SUV's
  through its own tyre spring, a car's through its spring's gap on the core, a bike's through the
  ground under that wheel); at its sidewall's height the rim is on the road. Its grip (× 1 − 0.45(1 − f)²,
  the rim's 0.32), its cornering stiffness (× 0.35 + 0.65√f) and its rolling resistance (+0.13(1 − f)²,
  +0.1 on the rim) follow. One corner dragging is a yaw moment through each model's own forces (the
  SUV's per wheel; the axle model's difference of its two wheels' drag × half its track); a front one
  also turns the SUV's compliant steering on its scrub radius. A bike's front soft, it squirms (a weave
  under the rider), its grip is the worse tyre's (a lean the rim cannot hold washes it out).
- **Heat**: run soft at speed it flexes (its deflection over its own at full pressure) and heats;
  past its limit it blows out: at a third of its pressure and 130 km/h in under a minute; at 43 km/h
  it holds.
- **Run on the rim**: sparks off a hard road (`sparks`: render/tyres.js throws them); after ~400 m
  the tyre is torn off the rim (`shred`).
- **What holes it**, through the engine's shared paths: a round along its ray (sim/wounds.js `shoot`:
  `tyreShot`, the nearest tyre on the ray as a cylinder about its axle; the round stops in the wheel);
  a shell, a round from a vehicle's gun (sim/ordnance.js `carHit`: the SUV's corners and a car's
  'tyres' zone, through sim/vehicleParts.js: holed, a heavy one bursts it); a crash that breaks the
  wheel (sim/suvParts.js crashDamage's flag); the lying glass (sim/windows.js `shardsNear`, the one
  grid of lying shards sim/glassHurt.js reads for feet: a float shard or a stained piece under the
  patch cuts it by chance, ~1.5 % a shard of 8 cm, by its size; tempered cubes do not; the crash's
  glass and the mirrors' shards are these); a spike strip or a nail board (models/spikeStrip.js: no
  voxels, w.tyreHazards: once each time a wheel rolls over it); broken glass laid by the same model
  is lying shards in w.shards.
- **AI drivers** (`tyreDriver`, after ai/carDriver.js's input): a moment after a tyre goes soft
  (f < 0.55) or blows: on a lap he limps on at 6 m/s to the pit (new tyres there, sim/cars.js's lap);
  on a drive he slows, eases to the right and stops, his drive given up. **You** feel it through the
  same dynamics (the pull to hold, the drag, the rim's lost grip).
- **Drawn** (render/tyres.js, TIER_SECTIONS.tyres): within the tier's `near` (ultra 40 m … low 8 m,
  lowest none) each wheel's own mesh (the tyre's, or the whole wheel's merged: the shaped cars', the
  bikes') gets its own copy of its material with a vertex patch ('tyreDeform'): the ground's plane, the
  hub and the axle in its frame; what of the round tyre goes into the ground is flattened onto it (the
  contact patch) and the sidewall bulges out over it by how far it is squashed; past `near` the shared
  material again (no cost far off). A car's wheels are drawn down by their load's squash close up; the
  SUV's are at their hub's height already. Sparks off a rim on a hard road into the one particle
  system (× the tier's `sparks`). The spike strips (black and yellow hinged segments, two rows of
  raked hollow spikes) and nail boards drawn as instances.
- **The showcase**: suvTrack's tyre test road (a paved loop north of the dirt circuit): a car laps it
  over a spike strip laid under its right wheels on the way out (holed; the front and rear right flat
  in ~13–20 s, the driver limping on, the rims on the road throwing sparks) and back over broken glass;
  new tyres at its pit each lap. The SUV's lap and its crash are as they were.

  tyresOf(c), tyreOf(c, i), holeTyre(c, i, cause, o), mendTyre(c, i?), stepTyres(w, cars, dt),
  tyreShot(w, from, d, max), tyreDriver(c, dt), tyreDraw(c, i), tyreReport(c)   // sim/tyres.js

**Cost** (node, the laptop, `%TEMP%/claude/tyres-work/bench.mjs`, a step at 1/60 s): `stepTyres` 0.008 ms a step on
suvTrack (two vehicles with tyres, the strip, 250 lying shards looked at under eight wheels), 0.0007 ms on winterPass
and 0.0004 ms on motocross (no hazard, no glass, nothing holed: no tyre made, a look per car); the whole step 12.1,
20.6 and 10.1 ms. In the dynamics: a tyre's factors read per wheel per substep (the SUV's 960 Hz: its cost test
within budget, unchanged), the axle model's two means and a difference per substep. The tyre test road's car adds its
own step to suvTrack (a core car).
**In the browser** (headless GPU Chrome on the laptop, medium; `%TEMP%/claude/tyres-work/cap.mjs`, shots in `shots/`):
`?scenario=suvTrack` ready in 225–324 s, no page errors; render/tyres.js 0.1–0.8 ms a frame with four tyres patched
close up, sparks 2–5 a frame off two rims. The car's front right gone soft (1.5 bar) squashed onto the road
(keep-car-tyre-soft-close), the SUV's tyre on its load (keep-suv-tyre-close: the flat patch, the sidewall's bulge), the
flat on its rim (b-4-flat-close), the rims on the road throwing sparks as the driver limps on (b-3-rim-sparks), from
above with no one steering (b-5-pull-above; the pull is measured in node: a front flat takes a hands-off car more than
0.8 m off its line in 5 s). `?scenario=windowEntry` ready in 57 s and `?scenario=dunes` in 82 s, no page errors.

**Tests**: test/tyres.test.js (new, 11), and suv, suvParts, crewsShips, cars, carDynamics, carPower, crashDamage, oneVehicles, motorcycle, bikeLook, ballistics, wounds, windows, glassDrops, mirrors, scenes (the spike strip not voxels), sceneFiles, projects, qualityTiers, renderCore, vehiclesCore, inspectVehicles, carCrash (the SUV track's crash unchanged), patrolPick, occupants: all pass.

**Left**: a truck's tyres are four (its twin rear wheels and further axles not apart; the rocket truck's
six drawn wheels have no tyres); the flattened patch and the bulge are a vertex patch on the wheel's
mesh, not a tyre of its own (no tread squirm, no folds of a flat's sidewall, its shadow round); a bike's
tyres are drawn squashed only by what they lost (not their load's squash); a tyre torn off the rim is
not drawn gone; no sound of its own (the hiss, the blowout's bang, the rim's grinding) beyond the
events; the AI does not change a wheel by the road (only at a lap's pit); a strip does not move (no
officer to throw it); a car's dragging corner is on the axle model's mean grip of the axle (not each
wheel's slip on its own).

## Drawn from their files (PLAN3 GX, FEAT-200)

The jet, the rocket truck, the tank, the helicopter, the plain car (and the jeep, the truck, the cart), the luxury SUV,
the shaped cars, the motorcycle and the bicycle, the train, the drones, the world's catapult and the city traffic's
bodies are drawn from their 📦 library objects, not built in code: the file
(public/library/objects/<id>/: object.glb, its levels lod1.glb and lod2.glb, entry.json) is the source the
user edits, its rig file (public/examples/rigs/<name>.rig.json) moves it.

- **render/objectFiles.js** reads a file once through render/fileModels.js `fileModel` (the shared reader, GZ: node
  or a page, a page's newer 📦 copy; `loadObjectFiles`; main.js reads every file the world's renderers say they draw
  from, `drawsFrom`, before a scene opens) and makes it ready to draw rigged: each region of the glb its own compact
  geometry (its own points, a 16-bit index where it fits; shared by every copy, never disposed by one), its look
  (the render/materials.js kind and options it was made with, kept by the bake: `looks`), and its pieces.
  `objectModel(id, { tint, unique, apart, level })` is a copy to draw: its pivots (entry.rig.pivots, nested by
  their parents) as nodes, each piece under its pivot, a mesh per region per level built when that level is
  first wanted; `lodAt(x, y, z)` picks the level by its size on the screen (render/lod.js, FEAT-199); a level
  whose materials were merged is drawn whole. Materials come from `mat()` (shared) or `matUnique()` (`unique`:
  for parts that darken with damage); `tint` recolours a kind (the paint) from the colour the file was made in.
- **The jet** (render/jetMesh.js, jet.rig.json): the canopy and the flaps are the file's pivots, the rig's
  joints drive them (`canopy`, `flaps`); its parts (wings, tail, fin, engine: the pieces that darken with damage,
  `shadeJetPart`), its gear, its eight rockets, its paint and anchors (the flame, the glow, the pilot) are the rig
  file's. The afterburner flame stays a code effect. The Rig's canopy hinge is the file's pivot (FEAT-176).
- **The rocket truck** (rig/rocketTruckMesh.js, rocket-truck.rig.json): the turntable and the cradle (on the
  turntable) and the six wheels are the file's pivots; the tubes are pieces, drawn in the rig's `emptied` look once
  fired; the muzzle flash at `anchors.flash`.
- **The tank** (rig/tankMesh.js, tank.rig.json): hull, turret and gun (its recoil a slide in code), seven road
  wheels, a sprocket and an idler a side on their pivots, off the springs with the return rollers. Near, the
  track's shoes run round their loop (an instanced code effect); at its farther levels the file's still track is
  drawn instead and the shoes are not posed.
- **The helicopter** (render/heliMesh.js, heli.rig.json `heliMesh`): the lofted fuselage, its glass, engines,
  skids and tail as pieces; the main rotor, its four blades (each its flap, about its own chord), the tail boom, the
  tail rotor (on the boom) and the two sliding doors are the file's pivots (the doors' a slide), the rig's joints
  drive them (`rotorAngle`, `tailAngle`, `droop`, `doors.L/R`, FEAT-176). The panels' texture and its bump are the
  file's: the bake keeps the builder's uv and its own DataTexture as the region's map (a PNG in the glb), and the look
  says `map: 'own'`, `bumpMap: 'own'`. The stub and torn end the boom leaves are pieces shown when it is shot
  through; the falling boom and a flying blade are the same file with only those pieces shown. Its far level keeps its
  pieces (no merged materials: its rotors turn and its blades hide at every distance; objects/exampleLevels.js). The
  blur discs, the door guns and an armed one's weapons stay engine effects; its detail is its levels (the quality
  tier no longer rebuilds it).
- **The plain car** (rig/vehicleMeshes.js buildCarMesh, car.rig.json `carPlain`): one file (vehicles/road/plain-car, made at
  models/car.js' defaults, 4.2 × 1.8 × 1.45 m) for every plain car, jeep, truck and cart, sized by its rig's `sizes`:
  its pieces stretched to the car's length and width about the file's origin (a door about its hinge, along its length
  only), its glasshouse and roof (`cabin`) also to its height above the belt line; the doors' hinges and the wheels'
  pivots placed along it and kept at its sides (`edge`); the wheels (a spin in a steer, the file's pivots) and the roof
  gun (`own`) their own size, the gun at a fifth of its length behind the middle on its roof. Its paint and glass are its
  own per car (render/cars.js chars the paint, cracks the glass), the doors a shade darker, the seats in its
  upholstery; `show` draws the roof gun (MG or HMG: before, a gun's cylinders were taken for wheels and its receiver
  drawn in the body's paint), the fuel tank and the electric pack only when its parameters say so. The bumpers and
  headlights are their own pieces, so a crash tears them off (render/crashDamage.js hideTorn). A crash folds the
  shell's pieces (`dent`): render/crashDamage.js `splitLong` divides a file region's triangles where the blows reach
  (an edge split at its middle by its length alone, so the twins either side split alike and nothing gapes; again as
  later blows reach further; the glass whole, its holes cut from it), as it divided the builder's boxes: 17.7k
  triangles after a 40 km/h wall and a rear knock (the boxes': 25.6k). Its files are read before a scene opens
  (`drawsFrom`); render/cars.js and render/cityLife.js wait for them, rig/standIn.js reads them.
- **The luxury SUV** (rig/suvMesh.js buildSuvMesh, suv.rig.json `suv`): vehicles/road/luxury-suv, baked once from the builder
  that lofted it (the same 24.6k triangles, in 47 meshes instead of 120), then that builder deleted. Its four doors, the
  bonnet and the tailgate are the file's pivots (`parts[id]`, turned by `poseSuvParts` from the rig's joints), the
  bumpers its pieces; its wheels a spin in a steer, the calliper on the steer. The rig gives its paint (another colour
  tinted from the one it was made in), its glass (its own per car, on the glass of every piece: the cabin, the doors'
  windows, the tailgate's), the mirrors render/carMirrors.js replaces (`suv:mirror`), and `debris`: what comes off it
  (a door, the bonnet, the tailgate, a bumper, a headlight, a wheel and its calliper) is drawn from those pieces
  (render/objectFiles.js `pieceDebris`: the file's geometries centred on their middle) instead of a slab of its size;
  the plain car's bumpers and headlights too (car.rig.json `debris`, at the car's size). Its pieces are as finely
  divided as the loft was, so its dents (render/suvParts.js) are as before. Its profile (`BODY`: the seats and the
  ragdoll's car fit by it) stays in code.
- **Textures in a baked file**: objects/bakedObjects.js `o.looks` keeps each mesh's uv and the builder's own map
  (its DataTexture), `bakedTextures(B)` makes them PNGs (rows turned over: glTF's v runs down the image); the shared
  reader (render/fileModels.js) gives a region its `image` and the level its `uv`; render/objectFiles.js decodes the
  image once (`createImageBitmap`, not flipped) and puts it where the look says `'own'`. In node (scripts, tests) a
  .glb's images are left out of three.js' loader (models/meshTools.js); writeGlb keeps an image once when the same
  bytes come again (a level's regions read back with their own copies).
- **The motorcycle and the bicycle** (rig/motorcycleMesh.js, motorcycle.rig.json `objects`): vehicles/two-wheel/motorcycle and
  vehicles/two-wheel/bicycle, their pieces (frame, steering, wheels, stand; the bicycle's cranks and pedals) placed at the
  builder's nodes (head, rake, steer, wheels, stand, cranks); each region's `look.bike` (roughness, metal, mud, clear
  coat, the lamp's light; `tint`: the bike's paint) laid into its vertices (`color`, `aPbr`, `aEmit`) for the one
  material every bike shares (rig/bikeKit.js bikeMaterial), the mud by height. Near and far are its levels 0–1 and 2.
- **The train** (render/railTrain.js): `TRAIN_OBJECTS` its parts' files: the car body (vehicles/rail/train-car-body), a cab
  end (vehicles/rail/train-cab: at the front as it is, at the back turned 180°), the pantograph (vehicles/rail/train-pantograph) and
  the door leaf (vehicles/rail/train-door, mirrored, scale ±1, for the other leaf and side; slides as before). `carLayout(k, n)`
  says what each car has (a cab at either end, a pantograph, powered bogies); `buildCar` hides the body's pieces a cab
  or the pantograph stands in for (its gangway at that end, its roof units), places the parts and merges them a
  material (a table kept small: it moves into the rig's `layout` with FEAT-206). The body's pieces named `… inside`
  throw no shadow; Doors shut hide while a door is open. vehicles/rail/train-car (a car alone) stays for the scenes that place one. Its looks are the railway's render/pbr.js materials: a file keeps such a
  look as `{ pbr, draw }` (the layer and its options; render/pbr.js keeps `userData.pbrOpts`), render/objectFiles.js
  draws it with `pbr.material` (one a look, shared). `buildTrain` is null until its files are read (`trainFiles()`).
- **The spaceship** (render/spaceship.js, a `spaceship` prop of models/spaceship.js): drawn from vehicles/air/spaceship
  over her voxels, which her model hides (simulated still: the air, the fire, a breach). Her file was made on her
  voxels (at the bake, its code since deleted: her boxes exact, each snapped to the 0.2 m voxels her place makes of it, faces
  cut every 0.6 m) so the drawn floors and walls are where the simulated ones are. Each triangle knows the voxels just
  behind it; once one is gone or they have charred, the triangle is dropped and what is left of them shown (the hole,
  the char, what flies off in the draught). Her doors stay render/doors.js's; the propellant in its tank is not drawn.
  Another size, or another voxel or place, and she is her voxels as before (`drawn` in her model).
- **The drones**: the camp's quadcopters (render/campPower.js: vehicles/air/drone on each pad, its piece Light one material
  a camp switched with its power; merged per material as before); the operator's kit (operator/rig.js `DRONE_KIT`:
  vehicles/air/drone-fpv, its props its pivots, spun in flight; props/fpv-goggles; props/drone-controller), filled in
  once read.
- **The world's catapult** (render/catapult.js): vehicles/siege/catapult-arm made for a 4 m arm (`ARM_MADE`), its beam's
  points stretched from its foot to each catapult's cup and the cup moved to its end; vehicles/siege/catapult-bolt (in the cup,
  in the pile, carried: one tow material, lit with the shot); vehicles/siege/catapult-torch (its flame a glow, code).
- **The city traffic** (render/carBodies.js `carFamily`, `FAMILY_OBJECTS`): vehicles/road/city-sedan, -van and -bus, each
  piece (Paint, Glass, Detail) merged into one geometry with its vertex colours, instanced by render/cityLife.js over
  every car of the family as before (`familyBody` for a car under the dynamics); null until read (`carFamilies()`).
- **Normals**: a file's normals are split at its crease (objects/library.js `creaseOf`: its design's `crease`, else
  35°). The objects above carry the crease that matches their builders' normals (61°; the goggles 75°), so round
  parts of few sides stay smooth and boxes flat.
- render/cars.js, render/vehicles.js, render/flights.js and render/helis.js wait for a vehicle's file before drawing it.
- **The check**: objects/fileObjects.js lists the objects whose files are their source; `scripts/codeObjects.mjs
  --check` checks them as files with the rest no code makes (objects/fileCheck.js: whole, its pieces' regions and its
  pivots' parts there, its levels, the index) instead of comparing them with code. The crude code builders of the jet, the tank,
  the helicopter, the catapult, the car (vehicles/road/car) and the station (buildings/station) are deleted with it; the car's
  file's wheel pivots each turn their own rim and tyre (they named a `Wheels` the file has not: fileCheck's warning).
- The running gear built from a vehicle's pieces moved to sim/vehicleGear.js (was objects/vehicleParts.js).
- **Their rams are their rig files' too** (FEAT-201, sim/vehicleForces.js): what a car presses on a wall it drives
  into (vehicle.rig.json: the `bumper` contact, its face across the side it hit with from its bumper to its bonnet;
  the `ram` clip: 0.4 of ½ m v² into the structure), the tank's at speed (tank.rig.json `hull`, 0.85) and its
  tracks' push through what gives (`glacis`, the `crush` clip's 450 kN, its work × 0.85 broken out). The same
  results as the hand-coded numbers in four scenes (test/vehicleForces.test.js against
  test/fixtures/vehicleForcesGolden.json).

## Known limits

What the vehicles and ships do not do yet, and what still looks wrong (moved from docs/TODO.md on
2026-11-28; the ones to act on are also items in the three plans indexed by [docs/TODO.md](../TODO.md)).

- The SUV's jointed arms (physics/suspension.js): the linkage follows the dynamics' travel (the
  reduced model at 960 Hz still decides the ride; the arms' geometry gives no camber thrust or bump
  steer back to the tyres), the steering is not in the linkage (the wheel is turned on its hub), and
  a corner hangs off its arms or comes off whole (no arm bent but holding).
- Cars: no gearbox creep at idle; collisions treat the body as a box; hitting the player gives a
  fixed hit; enemies lose sight of you while you drive or row.
- Ruts are flat marks (except in snow), laid on the drawn ground's ramps and tilted with it
  (render/groundMarks.js `rampAt`: on the voxel steps' tops they were a stair-stepped strip), each cell a
  soft round spot drawn wider than itself so they run into a band (square cells on a diagonal drew
  stairs in plan), and are
  not saved with the scene; ice never breaks under a car. The wheels' spray and the dust are round soft
  sprites (render/softPoints.js: they were hard square pixels), lit as the scene is (unlit, a dust
  cloud glowed as large white blobs over a track at night).
- Boats cannot run up a beach; the wake does not move the water surface.
- The gate: sentries walk straight to the barrier; no driver gets out to open an unmanned gate;
  ordinary doors are not managed gates.
- The armour range (sim/tankGun.js, PLAN3 AP): HE breaks at most five voxels a round; a structure's
  load paths are its voxels' (no reinforcing steel: a slab does not hang off its rebar); a tank crew
  has no infantry tactics of its own (it does not reverse into cover or keep a hull-down position);
  the commander in his hatch is drawn as the sculpted figure only (the stand-ins stand in full).
- Vehicles on the shared physics engine:
  - Boats and the helicopter are still carried by their own models (velocity tracking); the
    HullBuoyancy / RotorForce force generators are unused by them. Jets (walk/flight.js) are not
    bodies in the shared world.
  - People are bodies only for the cars (near a moving car, this frame); a helicopter or a boat
    does not meet them.
  - A helicopter's step costs ~1.5–2× its old model's (~0.2 ms more per simulated second: the
    carried body's bookkeeping; the old model is tiny); cars and boats are at or under 1.3×.
- The frigate under way (src/ship/frigateWorld.js): the sea is one sea across the places and her
  drawing is carried with her (no jump of her heave or roll, nor of the sea, nor a rebuild hitch at the
  change: [one sea across the places](#the-frigate-under-sail-srcship-sails-rigging-hull-anchors-guns));
  the world changes place with her only when you are aboard (main.js `followShip`; watched from the shore she sails on in her own place, her bed
  outside its box the world of places' land: she touches and strikes another place's coast, but not
  its piers or other voxels); a fire aboard under way burns on her stashed voxels but is not drawn on
  her hull (its heat and smoke are: a heater over it); seen from far off her hull rides high with the
  keel showing and the frozen hull drawing shows dark gaps at ~280 m (still not looked into in the
  browser: the GPU browser shared with the other agents did not answer within a capture's minutes);
  her rigging's lines are kept 0.75 px wide and faded by their coverage (render/frigate.js
  `linesNoSparkle`), not yet seen in the browser.
- The frigate's waterline: the foam line is thin from off her side, and the lowest strakes' plank
  ends make a stepped lower edge where a trough bares them (render/frigateHull.js: boxes per strake,
  not a smooth skin). (She heaves: her pose's y 4.4–7.0 m over a still level of 5.75 in a 14 m/s sea
  in node; the "does not heave" of the water4 capture is not seen again in the browser yet.)
- The sea battle (src/ship/battle.js, [vehicles.md](#the-sea-battle-srcshipbattlejs-srcshipshipdamagejs-srcshipnationsjs)):
  the shot holes are drawn over her side (decals standing out of it), not cut through it; a body on
  her deck stays where it came to rest (her rolling afterwards does not move it again), and a man
  knocked down gets straight up out of his body (no getting-up clip from where it lay); the
  boarders' jump and the line are keyed clips (their hands near the rail and on the zipline clip's
  line, not on the real rail or rope), the prisoners are put in their places (no walk there, no
  bonds); a fire at sea burns on her stashed voxels (not in the fire simulation's grid), its party four
  men (idle ones first, then sail trimmers, then the guns' crews: a gun crew's man taken to it is not
  given back to his gun's drill by the drill itself); the frigates make only ~3.3 m/s in an 8 m/s wind
  (all sail), so a forced board or ram from 400 m takes 4–6 minutes and a ship to leeward of her
  enemy cannot always work up the last 50–70 m to him (the weather gauge); a ship running from a
  threat in a gale may hang in a wear (she cannot bear away with her after sails drawing) — the
  flight now stays on her side of the wind and looks ahead for shoal water (steerClear); the sail
  tears are cut in the shader but not in the sails' shadow (the shadow is whole); off her place's grid a ship grounds on the world of places' land, not on
  another place's voxels (its piers); a ship fights one enemy (the first her lookout saw), no squadrons; the captain
  waits for the roll only when the guns are ready and bearing (the half-second tick: a roll seen at
  2 Hz); the drawn damage, the boarding clips, the prisoners, the pirates’ clothes, the ragdolls and the wad fires are not yet seen in the browser (node tests only: the captures timed out on the loaded machine; none of the drawing, the clips, the pirates’ clothes or the ragdolls has been looked at).
- The frigate's crew (src/ship/crew.js, render/frigateCrew.js,
  [vehicles.md](#the-frigates-crew-srcshipcrewjs-srcshipcrewclipsjs-renderfrigatecrewjs)):
  - some feet twist in the capstan's gait (the logic's points for his feet); the far stand-ins stand
    square to her heeled deck (the full figures stand upright, their feet on it by the IK); the feet on
    the deck and the staves in the palms: browser check 2026-11-30 (seaBattle, heeled 4–7°) shows the men
    upright on her deck from a few metres off; close-ups of the feet and of a staff in two hands were not
    captured (the men had moved on by the time the camera was placed);
  - the clothes on the bare body (the boatmen, the voyages' seamen, the taverns' keeper and locals
    in the `period` outfit, the shipwrights' aprons, the intro's `gentleman`:
    [people-and-ai.md](people-and-ai.md#their-clothes-seamen-and-villagers-of-the-age)) have
    not been seen in the browser (node tests only); the soldiers of a squad in a boat and you are
    still the soldier's and the firefighter's figure;
  - until the bare body's assets have loaded, those who wear it are drawn as the far crowd's
    low-poly figure; its 'period' outfit (the keeper's apron, waistcoats, skirts and shawls) is a
    few simple pieces over the body, no cloth;
  - the seaman's body is sculpted from the soldier's held-rifle pose: his hands keep the gloves'
    shape (drawn as skin); his feet are the boots shrink-wrapped onto the bare body's feet (operator/rig.js
    `bareFeet`: heel, arch and toes; shoes painted on them; browser check round 5: they were boot shapes).
- Open boats (src/sim/buoyancy.js, sim/boatSeaway.js): at 20 m/s the hull spray breaks ~80% of crests
  at full height (whitecaps cover ~10% at sea), each dumping 0.5–2 m³ aboard, so a launch lying ahull
  beam-on goes over in 13–65 s (`f.seamanship = false`; in seaSpray, cast off by the stack and drifting
  into the surf, ~15–20 s, where it was 4–10 s: the sea's floor map read the launch's own voxels as the
  bottom under it, so its shore wave switched on and off between rebuilds, the sea under it jumping
  metres, and it was thrown ~9 m up: sim/seaState.js `floatCells` now leaves what floats out; where the
  seas come from, `f.seaway.rel`, is kept when it lies ahull); with her people at it (sim/boatSeaway.js) she
  lies to a sea anchor head to the seas, bracing and bailing, and rides it out; a rowed launch makes no
  way against a 20 m/s gale (blown to leeward at ~2.7 m/s on the edge of the safe way); bailing is not
  drawn (no bailing clip: the bracing is, the `boatHike` lean), nor the sea anchor and its line;
  only a boat with a man seated at its oars or tiller is steered to the seas (a scene's `crew` boatmen
  are loads with no one at the helm: they brace and bail, nobody steers); browser check 2026-11-30
  (seaSpray, wind 20): the moored launch lay head to the seas, its people bracing, dry; the cast-off
  launch beam on was not captured; the rowBoatHull floor is flat (no deadrise), so water aboard spreads with a wide free surface;
  in the browser the motor launch near the breakwater takes green water within its first seconds.
  In the page the moored launch swamps at wind 20 (5.5 m³ aboard, 65° by 57 s) while node on the same
  drawn ocean keeps it near 19°, and the motor launch rolls to 38° at wind 12 against 23–27° in node: the
  page still differs (hull-spray green water on the view's clock, or the 0.02–0.1 s frame steps).
- The abandon-ship launch: the men sit and row in step, but their hands are not on the oars (the
  boatRow clip as it is) and they do not roll and pitch with the boat.
- The submarine (src/sub/): not yet seen in the browser (the GPU headless captures timed out on the
  loaded machine; her drawing runs in node: ~132 000 triangles inside and out, no errors): the
  shots surfaced, diving, under the sea, a torpedo run and hit and her decks are still to take. A frigate's guns do not fire at her surfaced, and the frigates' lookouts
  see her only once she has torpedoed one of them (then they run: `world.seaMonsters`); no depth
  charges, no deck gun firing, no snorkel, no decoys. Her crew are the instanced low-poly figures
  (no full figures, no hauling pose at a reload); men are not left on deck when she crash dives
  (you are, if you stand there: swim). Her hull's damage is not drawn (no holes, no dents) and a
  flooded compartment is not drawn as water inside her. The torpedoes' trails and her bubbles are
  the drawing's own particles (not the spray's); the explosion's column is drawn twice over (the
  spray's and the blast's own). The ocean is hidden whole while the camera is inside her dry spaces
  (up an open hatch you see the sky, no sea). Under the sea the murk is the scene's fog (no god
  rays, no caustics on her hull from below). Not placed in the Fantasy world's bay (an 18th-century
  world: a WW2 boat would not fit there); only `?scenario=submarine`. The walk-through is stopped
  at the place's edge: aboard her you walk only while she is within the place's 100 m.
- The submarine's flooding holes still read as rows of dark dashes from afar.
- A torpedo's track is patches of white water riding the waves (render/submarine.js Track, on
  the open sea's drawn surface since water3), not foam in the sea's own shader.
- The moving city car's wheels (the traffic's family body) neither spin nor steer.
