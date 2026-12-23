# Plan 3, phases CA–CZ (history)

*History: this is part of [Plan 3](../PLAN3.md), split by phase group; the index of all phases is in [the history](README.md).*
*Before: [Plan 3, phases BA–BZ](plan3-ba-bz.md). After: [Plan 3, phases DA–DN](plan3-da-dn.md).*

## Phase CA — soldiers: in through the windows, a blocked way, laser marks, flares

**Status: Done (node); seen in the browser (soldiers2-shots: the rappel at the window, the breaker on
the pane, the glass going, in through the opening, the laser beam in fog at night, the flares and
their light; night2's windowEntryNight).** The request: entry from the roof through the windows, "this
way is blocked" calls, marking targets with a laser, a flare gun. Branch `soldiers2`.

- **Window entry** (ai/windowEntry.js over ropeTeam.js and rope.js; models/officeShell.js;
  operator/rig.js rappelHold, placeBreaker, windowSwing): ropes over the windows, down the wall, a
  breaker on each pane and "Go!", or the swing in feet first; inside, their sides of the window, "room
  clear". Scenes `windowEntry`, `windowEntryNight`.
- **A blocked way** (ai/blockedWay.js): a locked door, rubble, fire, a drop without a rope, deep water,
  wire; called on the radio or shouted; the mark closes the squad's grid there for a time; the teams
  that hear it reroute (a man who chose deep water knowingly goes in).
- **Laser marking** (ai/laserMark.js in ai/fireSupport.js; drawn by render/soldierFx.js): beam and dot,
  the call with grid and description, the strike on the dot, a moving target followed, off when the
  marker is hit or loses sight.
- **Flares** (sim/signalFlares.js): red and green signals, illumination flares (rise, parachute, drift,
  light for the AI's eyes: `w.flareBeams`), a burning one lands and ignites; friends come, enemies look.
- Tests: windowEntry, blockedWay, laserMark, signalFlares.
- Described in [People and AI: window entry, a blocked way, laser marks and flares](../../engine/people-and-ai.md#window-entry-a-blocked-way-laser-marks-and-flares).
- What's left (the details, moved from docs/TODO.md on 2026-11-28):
  - window entry: laminated glass is not entered (no charge or cutter for it); no flashbang before
    them, no cover from the roof; the clips (rappelHold, placeBreaker, windowSwing) need a pass in the
    Rig and the rope hangs straight (not swinging with the man); inside they hold their corners (the
    next rooms are the squad's own clearing); no sound or subtitle for the breaker beyond the glass;
  - blocked way: the guards and the city's people do not call or use the marks; rubble told from an
    obstacle by an ownerless voxel; a swimmer just swims; a blocked stair between floors not marked;
  - laser: no order or key for the player to mark; a jet tasked through ai/flight.js gets the point
    once; the enemy does not react to a dot on him (`dotsNear` is there); the beam is not stopped by
    glass or bent by water;
  - flares: no clip of the shot; the light has no shadows (ultra could); guards and animals do not
    react; the player has no flare gun; a green star means the same as a red one.

## Phase CB — senses: mirrors, glass and the light

**Status: Done (node); seen in the browser (surveilPost at night: the lobby's planar mirror, the
office).** The request: agents see by one bounce off reflective surfaces (and are seen back), break or
avoid mirrors that betray them, and look through glass by its state and the light. Branches `surveil`,
`nightSight`, `creatures5` (the mirrors' look).

- ai/reflect.js: the surfaces (placed mirrors: wall, convex, polished metal, still water; both faces of
  every window against its back light; the cars' wing mirrors and paint), the bounce and its quality
  by kind, size, angle and light. ai/perception.js perceive takes one bounce when the straight line
  fails (`via` / `unsure` on the result; both ways by the geometry; within 60 m).
- sim/surveil.js waryOfMirrors: a round at it, a blow within reach, or a step to the spot least on show;
  dangers and hiding places spotted directly or in a mirror (spotDangers).
- ai/glass.js: a pane's state (clear, dirty, tinted, misted, frosted, wet, blind, curtain), the veil of
  the looker's own side's light, glare by day; the guards' and squads' noticing line goes through it.
- **The light** (nightSight): ai/perception.js reads the light at a point (sim/lights.js: the sky's by
  the sun, the moon's phase and the cloud; a third indoors; the local lights: fires, torches, lamps,
  muzzle flashes, lit windows, flood lights, flares, headlights) instead of the air temperature; the
  naked eye keeps ~0.4 of its range under a full moon, ~0.1 on a moonless night; night vision 0.8 of
  the loss back, thermals all; guards' torches on at night; hearing 1.25× further in the dark.
- Drawn: render/surveil.js, planar mirrors on ultra and high (medium one, since night2), glass on
  silver below (MIRROR_LOOK).
- Tests: reflect, glassSight, nightSight.
- Described in [People and AI: reflections, glass and the light](../../engine/people-and-ai.md#reflections-glass-and-the-light).
- What's left (the details, moved from docs/TODO.md on 2026-11-28):
  - the avoid step is only decided (e.mirrorAct.to), not walked; covering one's own reflection not done;
  - the windows' glass states are not drawn (render/windows.js: frosted, misted, blinds, curtains),
    nor in the window model's editor params; other glass (the office's windows, a car's) is plain
    unless set in w.paneStates; screen-space reflections not done; the dragon untuned;
  - the convex mirror shows the room from a cube map at its middle (render/surveil.js convexCube: a
    face or two drawn again a frame, by tier), not a true reflection of each point (the parallax is
    off for what is near it); the lowest tier keeps the polished surface (a dark disc at night);
  - the light: the furniture lamps do not go out with a cabinet's power; the lights are not occluded
    (LIGHT.through ~1/8 through a wall); a fire's light by voxel counts, not flame size; an indoor
    world (sky: false) is lit day and night; explosions give no flash; the player's view of the dark
    is the renderer's; a scene with view.dark counts as underground (no moon).

## Phase CC — security cameras and their power

**Status: Done (node); seen in the browser (surveilPost: the office at night, the monitor wall, the
power cut; night2's monitors).** The request: CCTV cameras (fixed, pan, dome) on walls, poles and
ceilings, a sense that raises the guards; cabled to a power cabinet and a recorder; killed by a cut
cable, the power, the server room or a round by its hardening class. Branches `surveil`, `night2`.

- models/surveillance.js: cctv (fixed / pan / dome; wall, pole, ceiling; plain / vandal / armoured),
  powerCabinet (switch, main cable, lit group), serverRack (analytics or not), monitorWall, mirror,
  guardedOffice.
- sim/surveil.js: the cameras look with perceive (infrared while powered, through glass); a guard at
  the monitors raises the guards in ~1 s, a server with analytics in 3 s, else only recorded; every way
  of killing one (cable, cabinet, server shot, blown, burnt or soaked, the camera by HARDENING); the
  cabinet's lamps go out with it; the guards notice a dead feed and a power cut. ai/darken.js: a
  squad whose objective is watched cuts the power or shoots the cameras from out of their view.
- Drawn (render/surveil.js): housings, the pan head, the LED; the monitor wall's feeds rendered from
  each camera (512 px at 15 Hz on ultra to 96 px at 1 Hz on lowest); since night2 each screen as CCTV
  shows it (infrared grey by night, name and time, VIDEO LOSS, black when the power is cut; sim/surveil.js
  screenState), the monitor wall on its cabinet's power.
- Scene `surveilPost` (src/surveilScene.js). Tests: test/surveil.test.js.
- Described in [People and AI: security cameras and their power](../../engine/people-and-ai.md#security-cameras-and-their-power).
- What's left: the cables are drawn as they run (under the ceiling, square to the walls) but go
  straight through the walls they cross (no ducts, no ceiling void); a camera cannot be covered (a
  bag, paint); the darken drill stops at contact and tries again only after 45 s; in surveilPost the
  first contact is still at ~4 s (a guard's torch over the team at ~36 m: the team's start or the
  guards' round wants moving); the feeds skip post-processing (no CCTV grain); the monitors give no
  light into the guard room; no UI to switch a cabinet or cut a cable as the player.

## Phase CD — wooden floors creak

**Status: Done (node); not heard in a browser (headless captures have no sound).** The request: wood
creaks under a step by the board, the weight and the step; heard by agents as a noise. Branch `creak`.

- src/sim/boards.js: every wooden floor (wood, oak, pine, planks, parquet…) laid in boards (1.6 × 0.2 m
  along w.boardAxis), each with its own age, loose (12 %) or nailed, pitch and squeak; wet boards
  quieter, frozen ones sharper; the step (crawl … sprint, land, shift) and the weight set the chance and
  level; a loose board creaks every step and is remembered (m.knownBoards: its nailed edge trodden next
  time). Wired to the soldiers' footfalls and weight shifts, the player's steps, landings and rolls;
  heard as a 'creak' noise by guards and squads. The voice: audio/footsteps.js creakVoice,
  audio/sound.js creak, by the tier (creakDetail 0–3, creakVoices 2–8). ~2 µs a step on wood.
- Tests: test/boardCreak.test.js.
- Described in [Impacts, rigid bodies, floating and sound: wooden floors creak](../../engine/physics-and-sound.md#wooden-floors-creak).
- What's left: not heard in a browser yet; the frigate's decks at sea are not voxels (a host.surface
  of 'oak' would make her crew and a boarding party creak); her crew, the guards walking alone and the
  animals make no footfalls; ladders have no caller; the player standing still does not shift his
  weight; a sneaking agent's path does not go round a known board (a path cost on m.knownBoards);
  stairs have no groan of their own.

## Phase CE — exhaust, the car in winter, shaped car bodies

**Status: Done; seen in the browser (winterCar-shots and cars2-shots in `?scenario=winterMorning`: the
frosted and snow-covered cars, the half-scraped screen, the fern frost, the plumes).** The request:
exhaust by the weather into the air simulation, a parked car under snow and frost, cleared by the
heater, wipers, a scraper, warm water; agents clear their glass or drive half blind; by the tier.
Branches `winterCar`, `cars2`, `creatures5` (the yard's edge, the cars' sight).

- sim/exhaust.js: every running engine's exhaust (heat, water, a diesel's soot, oxygen used) into the
  air grid at its tailpipe each heat step: it fills a closed garage (models/garage.js); the coolant
  warms and cools (c.engineT); the plume's mist by the mixing line (thick in a frost); the city's far
  traffic its own (city/life.js trafficExhaust).
- sim/carWinter.js: each pane a grid of cells (temperature, frost, glaze, snow, a wet film, mist inside),
  the cabin's air, snow on the roof, bonnet and boot, rime; cleared by the heater off the coolant, the
  heated rear window, wipers and washer (winter fluid or a glaze), a scraper, warm water; snow slides
  off on a hard stop, a warm roof or at speed. sightOf: an AI driver creeps half blind or waits for
  the heater; a man walking up to a frosted car starts it, brushes and scrapes it (clip `scrapeGlass`).
- Shaped bodies (cars2: sim/carShape.js, render/carShape.js): every plain car of world.cars drawn as a
  lofted, clear-coated body over its hidden voxels (dented, its glass gone and its paint burnt where
  they are); the panes and snow cushions follow its lines; fern frost (render/frostCrystals.js).
- Drawn (render/carWinter.js): the panes' state under a frost shader, snow cushions, plume puffs.
  Tiers: frostRes, frostTex, carSnowSeg, plume, carBody.
- Scene `winterMorning`. Tests: carWinter (13), carShape (6), carSight (3), edgeSnow.
- Described in [Vehicles: exhaust and the car in winter](../../engine/vehicles.md#exhaust-and-the-car-in-winter).
- What's left (the details, moved from docs/TODO.md on 2026-11-28):
  - the city traffic's lofted bodies (render/carBodies.js) get no frost or snow; a van's or truck's
    glass is opaque-ish over its box (no cab, except the office film's van: render/carShape.js
    vanCab); no lamps lit on the shaped bodies but the office film's; their doors do not open; burnt
    holes show as dark dents;
  - no player controls (wipers, washer, heater, a scraper in hand); no brush clip; the snow sliding
    off is not drawn falling (c.winter.events);
  - to check: a windscreen under deep snow (a fix went in after the last shot), the frost's glints in
    a low sun, the driver's scrape pose; the blue car's `sight` stays ~0.01 as it drives off (sightOf);
    the scene takes ~3 min to be ready on this machine;
  - the cabin overheats with the heater left on (no thermostat: 45 °C after 15 min); the edge
    ground's snow keeps the starting height when the snow melts;
  - hot water on very cold glass does not crack it; no CO of its own; a garage's fumes hurt no one.

## Phase CF — quality scales with the hardware: the audit

**Status: Partly done (the tiers' fields, run-time switching and the ladder into ultra built and
measured on the laptop; the governor and the frame's cuts, perfTiers: auto holds medium on the laptop,
still short of 30 fps there; a discrete GPU not measured).** The principle (2026-11-23): every feature has
tiers; the integrated GPU gets the best baseline it can run, a better GPU more detail, distance,
resolution and samples, and the same scene still smooth. Branch `qualityAudit`.

- render/quality.js: every tier has every audit field, each better or equal a tier up (`tex`, `aniso`,
  `oceanSeg`, `sprayNear`, `waterMirror`, `figFar`, `figFull`, `figDetail`, `animRates`,
  `creatureLod`, `leafNear`, `cover`, `flameNear`, `smokeSteps`, `viewReach`, `crowdNear`; with the
  new features' own: faces, clouds, shores, creak, frost, plume, beams…); medium and below keep the
  numbers the features were tuned to. Read at run time (quality.js `LIVE`, render/qualityApply.js):
  a switch changes numbers, it compiles and builds nothing.
- The ladder climbs into ultra (`autoStep`: frames under 15 ms for ~12 s) and starts by the GPU
  (`gpuClass`, `startLevel`). A quality switch no longer freezes the page (render/pbr.js
  `pbrSwitchPlan`: a smaller texture size copied from the mips, a bigger one baked in the background).
- Measured on the laptop (Intel UHD, loaded): the auto tier settles at lowest in the intro, the city
  and the great forest before and after, with the same work there; loading 65–96 s for the intro
  (91–169 before); a switch medium → lowest 0.5 s at worst and no program (2.6 s before).
- Tests: test/qualityTiers.test.js.
- **perfTiers (2026-11-26):** the governor measures the median of ~2 s windows, leaves out compiles,
  prebuilt places, the loading screen, a switch's own frames and lone hitches, and undoes a step down
  that does not make the frames smooth or 25 % faster (held 5 min): auto now holds medium on the
  laptop where it fell to the lowest for nothing. The frame's cuts: the crews' full figures by the
  tier (`figFar`, their shadows, their posing rate), the sun's shadow every other frame below high
  (`shadowEvery`), the trains' shut doors merged, the surface's worker jobs gathered over frames.
  Measured at medium: the dock 200–216 → 167–183 ms, the city 216 → 200–233 (the simulation's), the
  great forest 365–725 → 271–350; draws dock 965 → 302–604, city 1172 → 576–980. 30 fps at medium is
  not reached: the simulation is 60–100 ms of the frame (docs/engine/performance-and-rendering.md, *Known limits* Performance).
  Tests: test/qualityGovernor.test.js, test/perfTiers.test.js, test/worldSurface.test.js.
- Described in [Performance and rendering: quality tiers](../../engine/performance-and-rendering.md#quality-tiers-every-feature-by-the-hardware).
- The principle in full (2026-11-23): on the development laptop (Intel UHD, integrated GPU) the best
  look its performance allows; on better hardware the same scene looks better and still runs
  smoothly. Every feature has tiers (render/quality.js): the integrated GPU's baseline, made as good
  as possible, and on a discrete GPU more detail, distance, resolution and samples, full simulation
  instead of a stand-in. The adaptive quality picks the tier by measured frame time; per-character
  work (faces, cloth, hair) is level of detail by distance.
- What's left (the details, moved from docs/TODO.md on 2026-11-28):
  - **Textures:** 2K sets on ultra (37 layers × 2 arrays are ~1.6 GB at 2048: arrays of only the
    layers a scene uses, an index table, and the 2K scans fetched by scripts/fetch-textures.mjs); a
    switch up to 1024 reads each baked layer back for the cache in one go (a stall of ~1 s on the
    first visit), not spread over frames.
  - **Shadows:** cascades, or a shadow camera fitted round the view (view.js sizeShadows covers the
    whole world once); contact shadows.
  - **Reflections and AO:** screen-space reflections on water and wet ground (none yet); GTAO's
    samples are a define (8 high, 16 ultra): the climb high → ultra compiles it once.
  - **Figures:** the clothing shader's weave and folds (no detail knob), hair (a painted texture, no
    strands), cloth and hair simulation on figures (none yet).
  - **Creatures:** more fur shells on ultra (built at construction: render/animals.js `SHELLS`,
    dogs.js, beasts.js); the herds' LOD (sim/animals.js).
  - **Vegetation:** tree and leaf-card density at build (render/trees.js `cards`), the grass fur's
    reach (grassFur.js `FUR_RINGS`), forest billboards (none yet).
  - **Water:** the caustics' loop (render/waterOptics.js, fixed at 3), underwater fog, the spray
    pools' sizes (waveSpray.js `MAX`). **Effects:** particle pool sizes (flames.js, impactFx.js: built
    once), the smoke's grid at full resolution (render/volume.js).
  - **World:** the view distance itself (the far plane is the world's size; viewReach moves only the
    edge's fade). **Simulation:** the quiet places' 10 Hz heat, the GPU air on a discrete GPU, the
    sea's spray and buoyancy samples: not touched (tests rely on their outcomes).
  - On this laptop auto now holds medium (`perfTiers`, 2026-11-26: the governor keeps the look
    where a lower tier buys no smoothness; see [Performance](../../engine/performance-and-rendering.md#known-limits)); medium is still far from
    30 fps there. On a discrete GPU, see that it starts at high and climbs to ultra, and measure each
    tier's cost.

## Phase CG — the office raid: the second demo film

**Status: Done (node); seen in the browser (officeMovie-shots and office2-shots: every beat's key
moment jumped to and captured, full figures).** The request: a van in rain on a highway, an office
building, a helicopter insert onto the roof, a window entry, a fight upstairs, the car park and a C4
door, a fight in a lab (a man thrown over a desk, glassware and screens broken, gas through the
vents), with cameras, a blocked way, a laser mark, a flare and creaking floors on the way. Branches
`officeMovie`, `office2`.

- src/office/ (officeScene.js the world of two places: the motorway at 0.5 m and the office at 0.25 m;
  officeMovie.js the director; officeScript.js the beats and shots; officeStage.js headless;
  officeFilm.js the browser's), models/officeBlock.js (a two-storey block with a lab wing, 37 tempered
  windows, six cameras on Cabinet A, the lab's Cabinet B, nine guards), lab things as furniture bodies
  (models/furniturePieces.js: flask, beaker, reagent bottle, monitor, bench, chemicals shelf: broken,
  they spill). `?scenario=officeMovie`, ▶ Play the office raid in the Movie panel (the intro's player
  now takes a film). ~4 min 45 s in seven beats.
- The cast are the world's own soldiers and guards; the systems do the rest (the van's driver, the
  helicopter and its fast-rope, the window rappel, the C4, the masks, the gas in the air grid); the
  film orders rounds, blows and throws, the glass, the power cut, the laser mark, the flare, the
  blocked way. Rain on a car's glass and its wipers; spray off a wet road; a gas mask drawn.
- office2: jumps land on their moment (jump(beat, at) / playTo; shots cut on the film's own events);
  the player holds film and world till the scene is in (src/intro/filmHold.js); the stand-ins lit as
  the scene (the white silhouettes); the helicopter modelled (render/heliMesh.js); the office's
  finishes (render/officeDress.js: precast panels, reveals, the roof, plaster, ceilings, floors, door
  frames; tiles gone with their voxels); the motorway's ground, lanterns and lit cars; the van's cab
  open behind its glass.
- Tests: test/officeMovie.test.js (8), test/officeJump.test.js (8).
- Described in [The editor and tools: the office raid](../../engine/editor-and-tools.md#the-office-raid-the-second-film).
- What's left (the details, moved from docs/TODO.md on 2026-11-28; the office look's mending is
  phase CR):
  - seen wrong, not fixed: the office come back to after the lab and the motorway was drawn without
    its finishes once (E-arrival-building.png: the props kept or rebuilt on the place's return, or the
    tiles' voxel check after the lab's beat?); the muzzle-flash shot (now exposed for the dark window)
    and the lab benches' shot (the door leaves moved) not seen again;
  - to check: the light panels' strength (1.6 emissive), the plaster on the facade, whether the hold
    reads as a freeze (no loading mark), the driver behind the wipers (he may sit lower than the dash),
    the lab in gas bright near the lamps, the motorway's tail shot milky (the rain's beams and spray);
    a sliver of the old surface inside a window's frame;
  - the finishes are the office block's own (no general facade system for the city); the doors drawn
    open never close; no stairs (Hawk comes down between beats by a cut);
  - not jump-safe backwards: windows, the blown door and glassware not restored;
  - the guards are puppets for the whole film; the laser's fire mission does not strike by itself;
    the gunner's pane is broken by the film before he fires;
  - the gas hardly leaves the lab; the choking is a hit clip with no cough;
  - sound: no heli rotor, no radio voices;

## Phase CH — the road under the wheels, the weather and the wind on a car

**Status: Done (node); not yet seen in the browser (`winterPass` was still loading after ~5 min on the
loaded machine).** The user's request (2026-11-25): *"terrain impact on the wheels, snow coverage and
ice making it slippery, uphill is tougher, and the weather's impact on steering: high side winds can
push cars from the road"*. Branch `carDynamics`.

- Already there: sim/groundContact.js μ per surface, wet and water films, sinkage, ruts, snow packed
  and ploughed; the tyre model's slip, friction circle and ESP; the slope's pull.
- Surfaces added: laid stone and tiles apart from tarmac, slush, hoar frost, black ice and glaze.
  Tyres (params.tyres: all-season, summer, winter, snow chains), params.mass and params.cargo.
- Split μ per wheel (a brake on one side's ice yaws the car; an open differential gives the slipping
  wheel's torque; traction control).
- sim/roadIce.js: per column open to the sky its top's temperature (a bridge's deck colder), its water,
  black ice, freezing rain's glaze, hoar frost; it melts and dries; snow thawing turns to slush.
- Uphill: a car slows on 12 %, a loaded truck crawls in a low gear, nothing but chains climbs an icy
  hill; braking down an icy 6 % grade takes > 1.8× the flat's distance.
- The wind (sim/carWind.js → carPhysics aeroForces; physics/carCore.js at the centre of pressure):
  the weather's wind and gusts, drag, side force, rolling moment (a 30 m/s gust tips an empty box van),
  lift; c.wind.
- Drivers (ai/carDriver.js roadSense): the grip they see (not black ice till it bites), speed by μ,
  slower in a side wind, the wheel held into it; the city's traffic slows and spaces out
  (city/traffic.js roadCondition). Hills of coarse voxels driven as their slope (sim/cars.js
  smoothGround).
- Scene `winterPass`. Tests: test/carDynamics.test.js (9).
- Described in [Vehicles: the road, the weather and the wind](../../engine/vehicles.md#the-road-the-weather-and-the-wind).
- What's left (the details, moved from docs/TODO.md on 2026-11-28):
  - not yet seen in the browser (`winterPass` still loading after ~5 min on the loaded machine);
  - the road ice is not drawn (a glaze's shine, frost's white on the road, slush's grey); the HUD does
    not show c.ground.label / c.wind; the car sound does not use the wind or the slush;
  - the SUV (sim/suvDynamics.js), the bikes and the tank take no wind or split μ; a parked car asleep
    is not blown;
  - the body still meets a terrace's corner on a 0.5 m grid now and then; the grade felt there wavers;
    a car spun on the bridge's ice takes long to get off it;
  - no salt or gritting, no snow ploughs, packed snow does not polish to ice, no ABS;
  - aerodynamics are a flat plate per car (no yaw curves, no shelter behind a truck or in a cutting).
  - since then the road ice is drawn (wet, black ice, frost: render/roadIce.js, phase CP).

## Phase CI — the night's light, and the fixes after the seventh browser check

**Status: Done; seen in the browser (night2-shots, water4-shots, the office2 captures).** Not a
request of its own: what the browser verification `verify7` found wrong in the scenes, fixed by the
branches after it. Branches `verify7`, `night2`, `water2`, `water3`, `water4`, `office2` (and `faces2`,
`creatures5`: under BV and BY).

- **The night's light** (night2): beams of torches, weapon lights, flood lights and headlights as
  light scattered in the air (render/lightBeams.js, quality `beam`), seen in fog, mist, rain, snow and
  smoke, with a soft spot where they fall; the night lit as the agents see it (render/nightLight.js
  from skyLightOf: the moon's phase and height, the stars, the cloud) and the eye adapted (exposure
  1.9–2.8), a town's glow, the night's tone in the grade (render/post.js uNight); the frigates' stern
  lanterns; lightning's strokes on a capped frame clock (view.js BOLT_STEP) and the fog lit for the flash.
- **The kraken's white blobs**: its arms' water kept in range (verify7); the stand-ins while a program
  compiles dimmed by the light and coloured their own (render/asyncCompile.js standColor, view.js
  standInLight; office2's standInScale); a flash capped by the film camera's exposure too; a firefly
  guard before the bloom (render/post.js FIREFLY).
- **The sea** (water2–water4): the intro's jump back keeps its place built (quality.js keepPlaces,
  view.js keptPlaces); the white water broken, not discs; the frigate's wet band 1.6 m down to 0.9 m up
  with foam where the sea is; the sea's fine middle follows the camera by whole cells; the submarine's
  jumping wires drawn as lines, her flooding holes a lit recess.
- Fixed since verify7 (the list the old docs/TODO.md kept): the kraken's white blobs (the stand-ins), the fish
  not drawn, the torch cones, the night's exposure, the monitors, the stars, the faces' mouth pits, stipple,
  glasses, beards and hat brims, the figures' load watchdog, the pond's jets, the dunes' lattice, the
  submarine's wires, the office film's walls, helicopter and jumps. What is left of it, per feature, is in the
  engine pages' *Known limits* (the frigate's waterline and the submarine's holes in vehicles.md, the kraken
  in walk-through-and-creatures.md, the beams and the exposure in weather-sky-water.md, the intro in
  editor-and-tools.md).
- Tests: test/nightLight.test.js, test/waterLook.test.js, test/viewKeep.test.js, test/oceanRise.test.js,
  test/sprayFoam.test.js.
- Described in [Weather, sky and water: the night's light](../../engine/weather-sky-water.md#the-nights-light).
- What's left: a beam's soft edge at a wall and its shadows; exposure from the light model, not a
  histogram; the intro's storm beat not captured again; the kraken drawn as a flat stand-in for a few
  seconds after a jump (compile its programs ahead); the frigate's stepped lower planking and her heave;
  the submarine's holes still dashes from afar; the monitors give no light.

## Phase CJ — the editor's top bar in two levels, the Rig laid out as Edit world

**Status: Done (2026-11-27, branch `editorUx`).** The request (user, 2026-11-27): the editor's menus
and navigation, the top bar in two levels, and the Rig "to the same layout and widgets as Edit world".

- **The top bar in two levels** (editor/topBar.js):
  - **Top row:** the modules, each showing its current selection: `🌍 Scene: <name> ▾`, `🦴 Rig: <object> ▾`, `📖 Story: <storyline> ▾`.
    - A module's selection is reused across the system. The rig's object is the one placed and played; the story's storyline is the one run in Play.
  - **Second row:** the active module's own tools.
    - Scene: ▶ Play · ✎ Edit world · ⛰ Terrain · ◇ Patrols · 🎬 Movie.
    - Rig: clips, loadout, gear, hit zones, squad.
    - Story: scenes, moments, endings, choices, ▶ Run.
  - Before: the scene picker sat apart on the right, its tools were split across both ends of one flat row, and Rig's and Story's selections were hidden in their panels ([editor.js buildUi](../../../src/editor/editor.js)).
- **The Rig redesigned** (rig/stage.js `layout: 'editor'`): to the same layout and widgets as Edit
  world: the list on the left, the properties on the right, the stage in the middle, and the same
  panels, buttons and shortcuts. Before, it had a style of its own and was clumsier.
- Tests: test/topBar.test.js.
- Described in [The editor: Play, Edit world, Rig, Story, Terrain](../../engine/editor-and-tools.md#the-editor-play-edit-world-rig-story-terrain).
- What's left: Play does not yet take the Rig's object where it picks a character or vehicle type of
  its own, only Edit world's palette does; Play runs the Story's storyline only from ▶ Run, not on
  every ▶ Play; the vehicles' and the dragon's own controls are still their HTML widgets restyled with
  lil-gui's variables, not lil-gui controllers; room is kept for a clip transport bar at the bottom
  middle of the stage.

## Phase CK — the Rig around named agents; the panels; hit zones

**Status: Done (2026-11-27, branch `rigAgents`; the browser check's round 2 fixed there too).** The
request (user, 2026-11-27): *"a foot soldier, a knight, a sniper, … all from the human kind, each with
a different skill tree, gear, hairstyle, clothes"*; and the panels piling up, hit zones a section of
their own, subscreens staying on a module switch.

- **The Rig around named agents** ([editor-and-tools.md](../../engine/editor-and-tools.md#agents-and-squads-the-rig)):
  - **done:** the top bar's 🦴 Rig picker lists the agent library by kind (Humans, Dogs, Animals,
    Vehicles), then the other rig objects; + New agent… (name, kind, start from), Duplicate, Rename,
    Delete; presets Foot soldier, Sniper, Knight, Samurai, Medic, Officer, Civilian (each its own tree,
    gear, hair, beard, clothes, skin, age and build); an agent picked is loaded whole onto the figure;
    **autosave** to the library, its state in the Agent section ("● Saving…", "✓ Saved");
  - **done:** the Rig's sections per kind: Agent (name, kind, notes) · Looks · Body · Skills · Gear &
    loadout · Clips · Hit zones; Looks its own section (clothing colour and camouflage, the period
    garments of operator/garment.js, hair, beard, skin, age, tattoos, chains, ropes); Body its own
    (bodyPanel and 🗿 Sculpt…); a dog's and an animal's looks (breed or species, coat, size, markings);
  - **done:** the skill tree as an overlay in the stage (under the top bar, the figure live beside
    it, Esc or ✕), and a skill's card: ▶ its animations on the figure, + Add animation (any clip, for
    him or all of his kind), ＋ New animation… on that skill, ✕ remove;
  - **done:** Edit world's From the Rig places the picked agent (one guard as designed: models/enemy.js `agent`);
- **The panels** ([editor-and-tools.md](../../engine/editor-and-tools.md#the-editors-layout)): one left
  dock (the outliner or the section's overlay), one right dock (the properties), the transport and
  Force box in one bottom strip between them (only in Clips and the acts' sections), FPS in the bar,
  one overlay at a time (stacked with ← Back), the overlays and panels of a module or section hidden
  when another is active and restored on return (editor/topBar.js, ui/overlay.js).
- **Hit zones**: the hit zones' list only in the Hit zones section, the zones drawn over the body
  there (they sat inside it, depth-tested: hidden), the picked one lit; the dragon's, phoenix's,
  helicopter's and vehicles' hit parts shown while their section is open.
- **The browser check's round 2 (2026-11-27)**: the Story ▾ picker opened from the Rig no longer
  draws the Story graph over the Rig (a stage not of the active mode is hidden: src/style.css,
  editor.js showStages) and Esc closes the picker; the Force box and the transport share the bottom
  strip; scrubbing, stepping or holding a clip no longer feeds the force and contact read-out (only
  playing it); Save as… is a popover under its button, not inline in the bar; the game menu's ☰ sits
  under the bar; place names lifted under the top bar are not drawn there; 🫀 Echo and 🦴 X-ray
  toggle off on a second click; the Story graph fits the view beside its side panel; sculpting folds
  the right dock and frames the figure in the free stage.
- Tests: test/rigAgents.test.js.
- What's left:
  - Play does not pick the Rig's agent where it picks a character of its own (the walk-in, the
    player's man); dog and animal *markings* are kept with the agent but not yet drawn
    (models/dog.js, render/animals.js draw the breed's or species' coat); a dog, animal or vehicle
    agent is edited on the Rig's human stage (its own figure is not shown there); squad men of the
    squad designer carry their agent's added clips, a squad's men edited in Edit world do not.
  - Edit world keeps its own panels (outliner, properties, palette, the patrol and movie panels) as
    before: the rule is applied to the Rig; the dragon's, phoenix's, helicopter's and vehicles' acts
    and hit parts are still one section each (not split into Acts and Hit parts); the Rig's old
    standalone page (rig.html, without the editor's layout) keeps its old side panel.
  - Mouse-wheel zoom in sculpt mode: to see in the browser ([ENG-24](../engine-plan.md#tests-and-verification)).

## Phase CL — editing any animation in the Rig; parkour against its obstacles

**Status: Done (2026-11-27, branches `animEdit2`, `animEdit3`).** The requests (user, 2026-11-27):
pause any animation and edit it in the Rig, then a second round: undo, several keys at once, the
built-in's motion under the edit, bake, the shipped clips in the project, the skeleton and the flow of
the moves; the parkour legs against their obstacles.

- **The transport and the Clips folder**: the transport bar (play, pause on Space, steps on the
  arrows, scrub, speed, loop, the hands' and feet's paths), the ✏️ Edit the clip folder (bones by the
  list, a click or a rotate gizmo; hands and feet dragged or pinned; the root) and Save / Save as /
  Revert to original (rig/clipTransport.js, rig/stage.js;
  [editor-and-tools.md](../../engine/editor-and-tools.md#editing-any-clip-in-the-rig-the-transport-the-clips-folder-save--save-as)).
- **Parkour against its obstacles**: the parkour legs are fixed in the code that makes them (foot IK,
  the vaults' feet on the top, the climbs, drops and slide against their obstacles;
  [people-and-ai.md](../../engine/people-and-ai.md#parkour-over-up-and-down-obstacles-aiparkourjs-operatorrigjs)).
- **The second round** ([editor-and-tools.md](../../engine/editor-and-tools.md#undo-and-redo-and-the-keys-several-at-once)):
  - **done:** undo and redo per edit (↶ ↷, Ctrl+Z / Ctrl+Y; rig/clipHistory.js) and the keys several
    at once (the Keys section: picked, moved a frame, copied and pasted, deleted, scaled in time);
  - **done:** the built-in's own motion under an edited copy's curves and paths (faint, dashed), and
    ⤓ Bake to keys (the whole clip recorded into keys over the rest pose, to retime it);
  - **done:** src/data/clips.js, the shipped animations the boot installs under the browser's; ⇪ To the
    project writes it through the opt-in dev save (`serve.mjs --dev-save`, localhost only, that file
    only) or downloads clips.json for `node scripts/clips.mjs merge`;
  - **done:** the far crowd and the stand-ins walk as an overridden walk or run does (ai/crowdGait.js:
    its swing and period); every OperatorFigure plays the overrides as before;
  - **done:** a Save-as (duplicate, recording) of a parkour act keeps its move and is carried along its
    path over the obstacle; the feet at the Obstacle slider's ends fitted to its height
    (operator/rig.js fitParkour; the vaults' soles within 1.5 cm, the test tightened from 6 cm);
  - **done:** one transport bar for the Clips folder and both docked editors; the bar above the hint line;
  - **done:** the skeleton view (over the body, ghosted, alone; the picked bone; humans and the dragon)
    and the flow of the moves (trails by speed with frame and key ticks, onion, strobe, velocity arrows),
    built once per clip or edit (rig/motionViz.js).
- Tests: test/clipOverride.test.js, test/clipTransport.test.js, test/parkourObstacles.test.js,
  test/clipHistory.test.js, test/clipShip.test.js, test/motionViz.test.js.
- What's left:
    - the dog and the other animals are not on the Rig's stage, so their skeletons are not seen there
      yet (`boneSkeleton` draws any object with bones once it is); the phoenix, helicopters and vehicles
      have none drawn;
    - the flow (trails, onion, strobe) is for the human clips on the transport; the dragon has the
      skeleton only;
    - the docked editors' own edits (the card's ✏️ adjustments) are not on undo; Bake keeps the 17
      edited bones and the hips, not the weapon's or the fingers' tracks;
    - the crowd's instanced figures take the override's swing and period only (their shader walk has
      no other poses); seated, climbing and lying stand-ins are as before;
    - the parkour fit moves the feet up and down only (an obstacle's other thickness or distance is the
      root path's, as before).

## Phase CM — sculpting agents' body, fur and cloth in the Rig

**Status: Phases 1 and 2 done (2026-11-27, branches `sculptBody`, `sculptSkin`), and the sculpt mode's
look (2026-11-28, branch `sculptLook`); phase 3, fur and hair, done (2026-11-28, branch `sculptFur`: a groom per agent, the ✂ Groom brushes, shells and cards by tier, the coat of dogs and animals from it, the waiting state; [people-and-ai.md](../../engine/people-and-ai.md), "His hair and a creature's coat"; what is left: long hair as flat cards poking through hats, short hair and brows heavy close up, a groomed dog's coat patchy, no shadow from the hair, no groom for hoofed beasts, the fox, apes and monkeys); phase 4,
cloth by patterns, done (2026-11-28, branch `sculptCloth`: panels and seams, templates, materials, the drape on the
bare sculpted body, live cloth close up by tier and distance, the 👕 Cloth tab, the kit over it, saved with the agent;
[people-and-ai.md](../../engine/people-and-ai.md), "His clothes by patterns"; what is left: under phase 4 below);
phase 5, the weather on the body, fur and cloth, done (2026-11-28, branch `bodyWeather`; [people-and-ai.md](../../engine/people-and-ai.md), "The weather on his body, hair, fur and clothes"; what is left: under phase 5 below). All five phases done.** The request (user, 2026-11-27): a full sculpting tool
for the agents' body, fur and cloth. PLAN3's agent designer asked for *"clothing and looks … skin,
hair, a dog's fur and markings"*, built only as a few pickers ([ai/agents.js LOOKS](../../../src/ai/agents.js)).

### The request

  - **The body from the inside out:** the layers are bone, muscle, fat and skin, so what is sculpted is also what the hit tests use.
    - **Height and proportions** set on the skeleton itself.
      - Each bone's length and width: stature, limb, torso and neck lengths, shoulder and hip width, hand and foot size.
      - Height is the result, not a scale: the animations, IK and gear fit follow the new skeleton.
    - **Muscle:** per muscle group (neck, shoulders, chest, arms, back, core, glutes, thighs, calves), by volume and definition.
    - **Fat:** body fat overall and where it sits.
    - **Skin:** the surface over all of it, then sculpted with brushes.
    - Each layer shapes the one above it.
  - **The anatomy for the hit calculation:**
    - **Today:** the skeleton, arteries, veins and organs in [sim/anatomy.js](../../../src/sim/anatomy.js) have the same fixed measurements for everyone. Broken bones, cut vessels and bleeding come from them, and the x-ray and echo views ([render/anatomyVision.js](../../../src/render/anatomyVision.js)) draw them.
    - **Wanted:** they follow the sculpted body. Bones scale with the skeleton. Vessels and organs move with the bones and muscles. The depth of muscle and fat over each one is the sculpt's.
    - So a bullet's or blade's path through a heavy or a thin man meets what is really there:
      - what reaches a bone or artery;
      - how deep the protection is;
      - where an organ sits.
    - Mass, reach and strength follow from the body as well.
    - In the sculpt view, every layer can be shown, hidden and edited: bones, vessels and organs drawn as in x-ray and echo, with veins and arteries editable in their main paths.
  - **Body sculpting:** brush sculpting on the skinned mesh as the main tool.
    - Brushes: push, pull, smooth, inflate, pinch, flatten, crease, grab.
    - Symmetry, masks and layers (each a strength to dial in or out). The sculpt is kept as offsets on the base body, so it skins and animates.
    - Surface detail on the skin: visible veins, scars, tendons.
    - Faces join the faces lab's work ([faces.html](../../../faces.html)).
  - **Fur and hair:** grooming per vertex for dogs, animals, hair and beards.
    - Brushes: comb (direction), length, density, clump, curl, and colour or pattern paint.
    - Drawn as shells or strands by tier.
  - **Cloth:** a pattern editor.
    - Garments from panels (shirt, coat, trousers, boots, hat, period clothes), sewn round the body.
    - Fit, thickness, material (cotton, wool, leather, canvas) and colour.
    - Drawn with cloth simulation up close, by tier and distance. Garments replace the clothes painted on the soldier's body ([operator/garment.js](../../../src/operator/garment.js)).
  - **Saving:** saved with the agent (its library) and exported. Placed agents carry their sculpt, groom and clothes into scenes, Play and the films. Detail LOD by distance (the quality principle).
  - **The weather on the body, fur and cloth, animated** (user, 2026-11-27).
    - **Today:** mud from the terrain colours a figure in three zones, boots, legs and body, with how wet it still is ([sim/mud.js](../../../src/sim/mud.js), operator/shader.js `uMud`). Rain and wind don't reach skin, hair, fur or clothes.
    - **Rain and water:**
      - Skin, hair, fur and cloth get wet by exposure: rain from above and the wind's side, wading or swimming up to the water line, splashes.
      - Wet means darker and glossier, cloth heavier and clinging to the body, fur and hair clumped and flattened, drops running and dripping off.
      - Drying over time by the air's temperature, wind and sun; a shake-off for dogs and animals.
    - **Wind:** hair, fur and loose cloth (coats, capes, flags of a scarf) move with the wind's speed, gusts and direction, through the cloth and fur simulation. The body leans into a strong wind.
    - **Mud and dirt by the terrain:**
      - Splashes and caking where the body touches or kicks it up: feet, legs, knees, hands, a fall's side.
      - By the ground's surface (mud, sand, snow, dust, blood) and colour.
      - Fur clotted with it; washed off by rain or water, dried and flaking.
    - **Snow, frost and cold:** settling on shoulders, hair, fur and brims; rime on a beard; breath fog (exists for the cars' exhaust).
    - **Heat:** sweat on the skin and dark patches in cloth after effort.
    - **Simulated, not painted:**
      - Per-region masks on the sculpted body, fur and garments, driven by the simulation's weather and terrain.
      - The rig shows them live: the Rig's stage gets a weather panel to preview and tune.
      - Detail scaled by tier and distance; the masks are cheap.

### Phases

1. ~~The skeleton's proportions and height, with the anatomy (bones, vessels, organs) following them in the hit tests.~~ Done (2026-11-27, [sim/body.js](../../../src/sim/body.js); docs/engine/people-and-ai.md "His body"): each bone's length and width per agent (presets and per-bone sliders in the Rig's Agent tab, Body), height from the bones; the figure bound to them through the skeleton's inverses (shared sculpt and shader), the clips fitted each frame (hips by the legs, hands to the grips, feet planted); the anatomy's bones, vessels and organs moved and scaled with the segments in the hit tests and the x-ray and echo (also on the Rig's figure); mass, stride and reach into mobility and the climber; saved with the agent, carried into squads, scenes and Play. Left of it:
   - the clips' own targets are the average man's: a very short man's hands fall a cm or two short of the rifle's grips at full stretch (the weapon is not pulled in), and contacts other than the grips and the planted feet (a ladder rung, a car's wheel, a partner's body in a drag) are not refitted;
   - the coarse prefilters before the anatomy (ai/enemies.js hit box 0.45 m, sim/ordnance.js `manHit` 1.85 m tall) and the eye height for sight (1.6 m) are still the average man's;
   - the crowd's and the city's stand-ins (render/crowdFigures.js), animals and dogs have no body yet;
   - normals are skinned without the inverse transpose: a strongly non-uniform bone (a very broad, short limb) shades slightly off.
2. ~~Muscle, fat and skin layers, and brush sculpting.~~ Done (2026-11-27, [sim/bodyLayers.js](../../../src/sim/bodyLayers.js), [sim/bodySculpt.js](../../../src/sim/bodySculpt.js), [operator/sculptLayers.js](../../../src/operator/sculptLayers.js), [rig/sculptPanel.js](../../../src/rig/sculptPanel.js); docs/engine/people-and-ai.md "His muscle, fat and skin"): muscle per group (volume, definition), fat (overall and where), skin (veins, tendons, age, scars); the surface baked per design into his own meshes (near full, far coarse, a budget; no program of his own, nothing per frame); the hit anatomy's tissue depths and vessels follow, mass and strength too; brushes (push, pull, smooth, inflate, pinch, flatten, crease, grab) with radius, strength, falloff, X symmetry, masks, layers, undo and redo, stored sparse and quantized in the bind pose; the Rig's sculpt mode (🗿 Sculpt… in the Body step); the weather's per-region masks (`skinMasks`), the mud their first user. Left of it:
   - a near bake takes ~60 ms on the main thread when a sculpted design first comes within NEAR_DETAIL (a worker, or baking ahead, would hide it);
   - the lattice's 6 mm cells blur a crease finer than that; thin parts (fingers, ears) take a stroke on both faces;
   - definition is drawn by the displacement only (no normal-map detail of the fibres); the veins are a pattern, not the anatomy's vessels;
   - shadows are cast with the average body's low meshes; the hit zones (render ZONES) and the coarse prefilters are not widened with the fat;
   - the faces lab's faces are not sculpted with them (a sculpted face moves with the face rig approximately);
   - vessels and organs are shown in the sculpt view, not yet editable; the crowd's stand-ins have no flesh;
   - ~~the sculpt view draws the soldier's clothes as skin over his clothed sculpt~~ (2026-11-27: the bare body, `anat`).
3. Fur and hair grooming (done 2026-11-28: branch `sculptFur`).
4. ~~Cloth, by patterns.~~ Done (2026-11-28, branch `sculptCloth`; [sim/clothPattern.js](../../../src/sim/clothPattern.js), [sim/clothDrape.js](../../../src/sim/clothDrape.js), [operator/clothFigure.js](../../../src/operator/clothFigure.js), [rig/clothPanel.js](../../../src/rig/clothPanel.js); docs/engine/people-and-ai.md "His clothes by patterns"): garments from 2D panels (outlines with point and curve handles, named edges, pins, live panels) and seams; templates (T-shirt, shirt, jacket, coat, combat smock, trousers, cargo trousers, breeches, skirt, dress, waistcoat, period coat, cloak or cape, hood, tabard, apron, scarf; boots and gloves as shells); per garment material (cotton, wool, leather, canvas, denim, silk, nylon: stretch, bend, weight, friction), colour, print, fit, thickness and layer; cut, placed round the bare sculpted body, sewn and settled (position-based; the body's distance field grown by his muscle and fat; the layers over each other), skinned by place; the baked drape skinned most of the time, the live panels (skirts, capes, coats' tails, a scarf's end, an apron) simulated close up against his posed limbs with the wind and his motion, by tier and distance (quality.js `cloth`, `clothNear`); they replace the clothes painted on the soldier's body near the camera (his bare body under them; far, and for whoever has no pattern, the old clothes); the plate carrier and pack pushed out over them, the clothes under the carrier held to their thickness; the weather masks' wet and snow read by each garment (darker, glossier, heavier, clinging; snow on top); saved compact with the agent (`looks.cloth`) into squads, scenes, Play and the films; the knight's tabard, the tavern keeper's apron and a woman's long skirt rebuilt as draped patterns, the felt, round and tarred hats sat on the head. Cost (node): a clothed man's frame baked the same as in the old clothes; a live coat ~1.1 ms a frame within 4 m at medium; a drape 0.3–0.5 s a garment, once per design and build. Left of it:
   - a design's drape is made on the main thread the first time it is seen (a shirt, trousers and boots ~1 s): a worker, or draping ahead, would hide it;
   - it is draped in the held-rifle bind pose: the armpits and the elbows' crooks are where it reads worst (a relaxed bind would be better); its folds are the drape's, no wrinkles from motion on the baked drape;
   - no cloth-on-cloth collision within a garment (a skirt folding into itself) and between layers only by their offsets; the live cloth meets capsules of his limbs, not the sculpt; no scene-wide budget of live figures (distance and tier only);
   - the brush sculpt is not followed by the drape (only muscle and fat): a sculpted bump can poke through a tight shirt;
   - gloves are the soldier's gloved hands (no colour of their own), boots a simple swept shell; hats, belts and buttons are not patterns;
   - the editor: no sizes graded, no darts, pleats or patch pockets sewn on (pockets are pinned patches), mirrored panels edited one at a time;
   - the voyages' and the crowd's period figures keep their painted clothes (the period coat, breeches and waistcoat exist as templates, not worn by them: their count); the soldier's headset goes with his clothed head under a pattern (the bare head);
   - seen in the browser (`%TEMP%\claude\sculptCloth-shots\`: the editor, two builds, a cape and a coat in the wind, layers, the period coat, the tabard, the tavern's hat and skirt); what showed: the obese chest poking through a shirt where it meets the arm, small slits at the shoulder seams and armpits, a forearm held across a heavy belly in the bind pose catching the cloth; the plate carrier over the layers not captured (the 🎒 Kit toggle in the capture missed); the live cloth stands still in the sculpt mode (its pose held: the figure's update has no time there).
5. ~~The weather on all of it: wet, wind, mud, snow, sweat.~~ Done (2026-11-28, branch `bodyWeather`; [sim/bodyWeather.js](../../../src/sim/bodyWeather.js), [render/bodyWeatherFx.js](../../../src/render/bodyWeatherFx.js), [operator/bodyWeatherFig.js](../../../src/operator/bodyWeatherFig.js), [rig/weatherPanel.js](../../../src/rig/weatherPanel.js), [render/bodyDrips.js](../../../src/render/bodyDrips.js); docs/engine/people-and-ai.md "The weather on his body, hair, fur and clothes"): per figure, per region (the 18 skin-mask regions) wet, mud, snow and sweat stepped from the simulation four times a second, staggered (who has no figure once a second): rain by each region's catch of the drops' slant (from above and the wind's side) times the sky open along it (a roof blocks it, leaves some, rain driven under the eaves); wading to the water line and its mark kept while it dries; splashes (a puddle run through, a car through a puddle or mud, a breaking wave); drying by the vapour's deficit, the wind and the sun; mud by the ground's surface and colour (mud, sand, dust, blood) on the boots walking, the shins running, the knees kneeling, the seat sitting, the front and hands crawling, a side falling, the back lying; washed off by water and rain, drying paler, cracking and flaking; snow settling on what faces up when cold and exposed, melting into wet, shaken off running, walked into the boots; rime on the beard and brows in a hard frost; sweat from effort (pace, carrying, climbing, fighting) and heat, drying at rest; the local wind (the air's where it has run) for each figure's hair spring and live cloth, a lean into it past 7 m/s (operator/rig.js `windLean`, a small layer over the clip). The look: the skin's masks with the mud's colour and dryness, the water line and the rime (`uWxE`); his hair wet, clumped and rimed; each point of a garment reading the region under it (wet to the line, mud, sweat's patches on the back, chest and armpits, snow); dogs and animals one value each, their coats clotted by mud, the shake-off when they leave the water (spray and a twisting body). Drops off him (hands, chin, forearms, chest) and a dog's spray near the camera only (14 m); his breath in the cold at his effort's rate (render/breath.js). The Rig's sculpt mode's 🌧 Weather tab: rain, snow, wind and direction, temperature, humidity, sun, the ground and how much, the water's depth, his exertion, the time's speed; presets; rain and snow falling round him. Cost (node, warm): 4 men ≤ 0.015 ms a frame, 20 ≤ 0.045 ms, 100 0.08–0.15 ms. Left of it:
   - only `w.enemies` (soldiers, the city's people, the crews ashore), dogs and animals: the player's own figure (walk.js), the boat and frigate crews, the drivers and the camp's figures are not driven; the crowd's stand-ins (far) show none of it;
   - one mud colour per man (the last ground's, mixed by amount), not per region; the creatures' coats are clotted darker by mud, not coloured;
   - rime whitens the face's lower half and brow and all his hair's tips (the hair's shells and cards know no beard of their own);
   - snow on a helmet's or a pack's top is the shader's: whatever faces up in the region gets it, not a cushion of its own; brims are the hats' own meshes, not read;
   - splashes only wet him: no spray drawn for a car's splash or a puddle run through (the drops are the drips' and a dog's shake);
   - the lean is the soldier figure's (operator/rig.js): the crowd's instanced figures and the creatures do not lean; the dog's shake twists its whole body (no spine of its own);
   - the Weather tab runs in the sculpt mode only (the pose held: walking or running there is the masks', not the clip's); the stage outside it has no weather of its own.

The masks start with phase 2 for the skin, and each later phase adds its own.

Phase 1: tests test/body.test.js; described in [People and AI: his body](../../engine/people-and-ai.md#his-body-the-skeletons-proportions-simbodyjs).
Phase 5: tests test/bodyWeather.test.js, test/bodyWeatherFig.test.js; described in [People and AI: the weather on the body](../../engine/people-and-ai.md#the-weather-on-his-body-hair-fur-and-clothes-simbodyweatherjs-renderbodyweatherfxjs).
Phase 4: tests test/clothPattern.test.js, test/clothFigure.test.js; described in [People and AI: his clothes by patterns](../../engine/people-and-ai.md#his-clothes-by-patterns-simclothpatternjs-simclothdrapejs-operatorclothfigurejs).
Phase 2: tests test/bodyLayers.test.js, test/sculptFigure.test.js, test/sculptPanel.test.js; described in
[People and AI: his muscle, fat and skin](../../engine/people-and-ai.md#his-muscle-fat-and-skin-and-brush-sculpting-simbodylayersjs-simbodysculptjs).

### The sculpt mode's look (branch `sculptLook`)

Done (2026-11-27/28; [People and AI: the bare body](../../engine/people-and-ai.md#his-muscle-fat-and-skin-and-brush-sculpting-simbodylayersjs-simbodysculptjs)):
a bare anatomical body to sculpt (sculpt.js `anat`, bare head and hands, everything carried hidden),
the clothes over it reading the sculpt on the skin under them; the muscles' shares are their
anatomical forms and the presets distinct (woman added); veins raised along the superficial veins'
paths; a dab stronger, the brush painted on the skin, front/side/back and framing; the sculpt saved
delta- and Rice-coded (~4× smaller). What is left of it:

  - the bare body is sculpted in the held-rifle bind pose: its hands keep the grip's curl, its arms
    the rifle's hold (a relaxed or A-pose bind for sculpting would read better);
  - the pectorals still read a little round on the average man; the bodybuilder's lower thigh and
    calf show their bellies' ends as steps; the skinny man's pectoral edge shows as a ridge;
  - the bare foot and toes are simple; no nails on the hands or feet; the neck is the bare head's
    (thin for a heavy man: the head's mesh has no muscle of its own);
  - the woman's build is a man's body with her skeleton, breasts and hips: no face or pelvis of her own;
  - the veins' paths are per arm frame, not per vertex: a heavy sculpt (a grab) on the forearm can
    move the skin off them by a few mm;
  - the veins read faintly in the browser check (sculpt3-shots veins-*.png): soft ridges, most of the
    forearm's on its underside in the held-rifle pose; their width and height want tuning by eye in a
    relaxed pose (and a normal-map detail at the full LOD).
  - the first seconds in sculpt mode show the old clothed body as skin without legs, until the bare body is ready (sculpt3-shots build-average-front.png): it needs a waiting state.

Fixed after the round-3 browser check (2026-11-28, branch `bodyWeather`; `verify-round3\sculpt\`):
  - ~~a build switched to one with no layers of its own (woman → average) and then any hairstyle or beard
    changed turned him into his clothed meshes drawn as skin (no legs, a floating torso, the headset,
    sunglasses and old beard back: s5, s7, s8, s19)~~: his body set to the average man's meanwhile has no
    design, and the figure's meshes were re-taken from his clothed ones past the sculpt's live copy
    (operator/sculptLayers.js fleshGeometry: the live copy first now); the old beard's shell kept off
    when his looks change in the sculpt mode;
  - ~~the woman's 1.69 m skeleton stayed under the next build~~: a build without bones of its own after
    one with them takes the average man's (rig/sculptPanel.js `AVG_BONES`);
  - ~~Heavy 149 kg in the Body section, 99 kg in the sculpt's read-out~~: the sculpt's Heavy takes the heavy
    skeleton as the Body section's does (sim/bodyLayers.js LAYER_PRESETS.heavy `bones`). Both 149 kg now:
    the heavy skeleton's widths and 30 % fat together read heavier than the label's (a tuning left);
  - the dark hole at the base of a skinny man's neck and the woman's neck seam (s3_build_skinny, s18): the
    layers fade out on both sides of the seam where his body meets his head's own mesh
    (sim/bodySculpt.js `NECK_SEAM`, 1.38–1.56 m near the neck's axis) — not yet seen in a browser;
  - ~~the dog's Groom panel titled "Groom: Soldier"~~: its name, or its breed's or species' (rig/groomPanel.js `creatureTitle`);
  - left: "short" hair reading as a skin cap (s5) was seen in the broken state above (his clothed head
    under the hair); not changed, to look at again; the woman keeps the male head (no face of her own).
  Tests: test/sculptPanel.test.js (the build switched and a style changed keeps the bare body, the
  skeleton the build's, the beard's shell off, Heavy's mass; the dog panel's title).

## Phase CN — the Terrain mode on scenes built in code

**Status: Done (2026-11-27, branch `terrainTake`).** The request: terrain mode on the scenes built in
code. **⛰ Take over this ground** beside "+ New terrain" ([editor/terrainMode.js](../../../src/editor/terrainMode.js),
[models/groundTakeover.js](../../../src/models/groundTakeover.js), the terrain's height map
[models/terrainHeightmap.js](../../../src/models/terrainHeightmap.js);
[editor-and-tools.md](../../engine/editor-and-tools.md#terrain-the-ground-from-above)). The docks, the city
and the great forest rebuild from their terrain voxel for voxel; the height maps 5–43 KB saved.

- Tests: test/terrainTakeover.test.js.
- What's left:
  - What a generator placed at its own ground's height (trees, props, a quay's posts with a fixed height) stays at that height when the ground under it is raised or lowered; objects with y *auto* do not follow either (they are placed on the generator's ground, before the terrain).
  - The generator still runs and its ground is stripped each build (~0.1–0.3 s more on the city and the great forest); a generator changed in code later changes what is stripped, not the terrain.
  - Each place of a world is taken over by itself (its own terrain); the land round a place (render/edgeGround.js, the archipelago) and the sea (not voxels) are not part of it.
  - Ground under a structure that is lowest in its column (a cellar's floor, a quay wall sunk in the land) and ground above a structure stay the generator's.
  - Each rebuild after a brush stroke or undo takes 50–85 s in the city and the forest. It needs an
    incremental rebuild of only the columns touched (being done: branch `polishFixes`).
  - A raise next to a building lifted its roof's ground and made it grassy.

## Phase CO — gravity and time zones, and their spells

**Status: Done (2026-11-27, branches `zones`, `zonesFix`); seen in the browser (timeLab, gravityLab:
`%TEMP%\claude\verify-round2\`).** The requests (user, 2026-11-27): everything feels the gravity zones,
and a gravity spell; time zones (frozen, slow, fast) and a time spell
([physics-and-sound.md](../../engine/physics-and-sound.md#gravity-and-time-zones-simgravityjs-simtimezonesjs),
[people-and-ai.md](../../engine/people-and-ai.md#magic-and-telekinesis-aimagicjs-aitelekinesisjs)).

- **Gravity:**
  - **Built:** the men, dogs and animals float (drift, grab holds, pull themselves out, land), jump higher and fall slowly in light gravity, are slowed or pinned in heavy (sim/zoneBodies.js), their way-finding keeps out of a zone they would float or be pinned in; ragdolls, rigid bodies and the vehicles' world feel the zones (a car's grip from its weight, lifted in reverse); grenades, arrows, rockets and thrown men bend; hot gas rises against the local pull (a flame weightless a ball); a fountain's jet bends, a pond lifts out as globes weightless (sim/zoneWater.js, models/waterJet.js); sand and snow by the pull. The spells weightless, light, heavy, lift, well, push and dispel (ai/zoneMagic.js), used by the AI casters (ai/zoneTactics.js). Scene `gravityLab` (a guard floating off, fountains).
  - **Left:** bullets do not bend in a gravity zone (rays; centimetres at fight ranges); the voxel water and a collapse's falling voxels keep the plain gravity (only the fountain's drops and the globes feel it); the squad's nav grid does not route round a zone (a man stops at its edge); a ward against a spell (a dispel ends one); the walker's (your) float is walk/walk.js's own; the gravity spell's look is the zone's shimmer and the cast's flash, no dust and debris pulled yet.
- **Time zones:**
  - **Built:** the time zone (models/timeZone.js, Edit world: box or sphere, soft edge, rate 0 stasis .. fast; sim/timeZones.js), the rate blended across its edge (nothing jumps in speed). Inside at its rate: the men, dogs, animals and their clips (held in stasis), rigid bodies, vehicles and ragdolls (a per-body scaled step; fixed in stasis), grenades, arrows, rockets (the fuse too), bullets (crawling through a slow zone as a seen round, hung in stasis, a shot again out of it), the solids' heat and fire (dt × the rate of the air cell over each voxel), the air's heat, smoke, flames, gas and flow in its cells, debris, shards, leaves, water drops, snow settling, the sound from inside (pitched). The look (render/zoneFx.js): the edge shimmering, blue slow, ice stasis, warm fast, trails in fast zones. The spells slow, haste, stasis (and dispel). Scene `timeLab`.
  - **Cost:** measured in one process, the same scene (a burning stack, three guards, a crate; 28×8×20 m at 0.2 m) stepped in alternating batches against the tree before this work: without zones no difference beyond the noise (2.78–3.16 ms against 2.97–3.36 ms a step, the order of the two deciding which is faster); with a gravity and a time zone over it about 7% more (2.18 against 2.03 ms).
  - **Left:** something half in (a man's arm reaching in) takes the rate of his middle; from inside, the world outside does not race (the camera and your own walker are not in a zone's time); rain and the drawn snow falling are not slowed (render-side); the air's mixing and its heat exchange with the solids are not split by rate within a step (the change is scaled as a whole); the GPU air does not model zones (the CPU takes over while there is one); the fountain's drops are points, the globes plain spheres (no merging, no surface tension).
- **What the browser check found** (zonesFix):
  - **Fixed:** timeLab's bubbles sat with their middles 3.7–4.2 m up (a sphere's middle is half its width over the ground), so no fire, round or guard was in one: sunk round their props (a test checks the rate at each fire, the maple, the rifle's line, the guard's route); the stasis comes on at 6 s (its fire burning first); the jet arcs in from 2 m outside and hangs at the top of its arc, its drops drawn as streaks; a deep core (0.004) on the rifle's line where the rounds crawl, seen (a round hangs only under 0.001 now); the guard deaf to the rifle on a drawn round through the slow bubble. gravityLab's fountains drained their basins in under a minute (their drops landing outside) and then threw nothing: the mains top them up; the jet's speed is for its height under the pull there (weightless it leaves slowly and hangs as a cloud). Its globes drifted to the roof: slow now, kept under 3 m over their water and inside their zone. A brazier per bay; the air in a zone keeps the wind apart from what the fire drives (weightless no draught round the flame), the heater flame stands against the pull (a ball weightless), the drawn flames and sparks rise and fall by the pull; the wind down to 0.8 m/s. The floating guard treads the air with a slow tumble and roll about his hips, swims along a hold. The zone spells on U / Shift+U and I in play; their durations 8–9 s at no skill. The zones tinted as a volume, the gravity colour by its pull (the moon a grey-blue).
  - **Left:** the float pose is the treadWater and swim clips turned about the hips, not a clip of its own (one in operator/rig.js would be better: arms drifting up and forward, knees half bent, the neutral body of weightlessness); the air grid is 0.4 m in the labs, so a brazier's flame is a cell or two: the ball and the lean show in the drawn flames and the smoke more than in the field; a weightless jet's drops go at 30 s rather than gathering into globes; the volume tint is not cut by what stands inside a zone.
- Tests: test/gravityZones.test.js, test/timeZones.test.js, test/zoneMagic.test.js.

## Phase CP — the winter look, and what the wind carries

**Status: Done (2026-11-27, branches `winterRoad` and `winterLook`, merged 2026-11-28); not all seen in
the browser yet.** The requests: the browser check's round 2 on `winterPass` (captures in
`%TEMP%\claude\verify-round2\`), and (user, 2026-11-27) *"wind can also take sand, leaves, snowflakes
with it"*.

- **The road** (winterRoad): the land round the box (render/edgeGround.js) a ring with the box's
  footprint open (the plane through the box lay over the road and the bridge deck, white with blue
  blotches); road ice drawn (render/roadIce.js: wet darker and glossy, black ice a near-invisible
  glaze, frost's crystals by the edges; by tier); the cars' way over the bridge deck, a route planned
  again past its end, rolling back up a hill handled ([vehicles.md](../../engine/vehicles.md#the-road-the-weather-and-the-wind)).
- **The look** (winterLook):
  - **done:** the exhaust's puffs soft gaussians, wide and faint (a five-lobed rim read as stars);
    the wet road darker and glossier, the black ice a near-mirror bluish glaze (render/roadIce.js);
    the bridge deck laid as asphalt (models/wall.js `topFinish`: it was drawn as a roof's ballast
    gravel); the snow on the fields on the ground's terrace ramps, not voxel stairs (sim/snow.js
    `groundRamps`: lit treads and dark risers banded the fields in the low sun, the likely cause of
    the dark streaks: the simulation had no bare ground there); the car's snow cushions lit as the
    ground's snow (their unlit shader went dark blue at dawn).
- **What the wind carries** (winterLook, [weather-sky-water.md](../../engine/weather-sky-water.md#the-sky-the-seasons-snow-and-ice)):
    by the wind (sim/snowDrift.js: scour, drifts in the lee, cornices, onto the road, onto parked
    cars; render/snowDrift.js: a ground blizzard and spindrift); the lee of what stands
    (sim/windShelter.js); flakes and rain carried by the wind where they are, eddying in a lee
    (render/rain.js); leaves stopped by walls, piling in corners and the lee (sim/foliage.js); sand
    carried on across a road (sim/sand.js `F.skin`). Docs: weather-sky-water.md.
- Tests: test/winterRoad.test.js, test/snowDrift.test.js, test/windDrift.test.js.
- What's left:
  - **left:** see the browser check of winterLook (below, or its report) for whether the parked car's
    dark-blue box and the lapping car's slab over its roof are gone; snow on the windscreen's foot
    and in the wheel arches is not drawn as its own cushion (the pane's snow lies thickest at its
    foot); the road on the hill is still stepped paving (not a ramp).

## Phase CQ — riders on their bikes, the bikes' look, the kit on a bent back

**Status: Done (2026-11-27, branch `riders`; 2026-11-28, branches `bikeLook`, `kitFix`).** The report
(2026-11-27): *"they look as an object put on top of the other"*.

- **Riders seated** (sim/bikeDynamics.js `riderPoints`, render/riderIK.js, the stand-ins astride): a
  rider's hips on the saddle, his hands on the grips and his feet on the pegs or pedals
  ([vehicles.md](../../engine/vehicles.md#two-wheels-the-motorcycle-and-the-bicycle)).
- **The kit**: a rider's backpack and slung rifle floated detached above his back when he bent to the
  bars (the kit did not follow `reachFor`'s spine bend): the worn kit put back on the skin each frame
  (operator/kitFollow.js), a least-squares rigid fit over the whole part (kitFix).
- **The bikes' look**: the motorcycle was crude (boxes, flat panels, a block engine): now a real trail
  bike (frame, fork, swingarm, engine and exhaust, tank and seat shapes, knobbly tyres, PBR materials),
  the bicycle likewise: rig/motorcycleMesh.js on rig/bikeKit.js (5 draw calls a motorcycle, 8 a
  bicycle; near and far builds).
- Tests: test/riders.test.js, test/bikeLook.test.js, test/kitFollow.test.js.
- What's left: getting off is drawn only for the world's riders (render/enemies.js), not for you (your
  walking figure takes over where walk/bikeRide.js puts you) and it slides his root sideways to where
  the AI put him (ai/vehicles.js: 1.3 m out); the body leans with the bike, not more or less than it
  (no hanging off in a bend, no counter-lean on the dirt); the head is not turned up when his back is
  bent down to the bars (`reachFor`); a pillion's hands hold the rider's waist as a point, not his
  body; your own figure on a bike (render/cars.js) is the average man's (no `setBody` there); the
  rider's attack position (being done: branch `polishFixes`).

## Phase CR — the office film's look, and the film light

**Status: Done (2026-11-27, branches `officeLook`, `filmLight`).** The browser check of the office raid
(phase CG).

- **The office look** (officeLook): the motorway's smoke wall mended (a jump back read as a 3400 m/s
  crash, a stalled frame while the place loaded as a 7 m/s one for every car, the steaming wreck's
  steam piled up in the held air: sim/occupants.js TELEPORT, sim/suvParts.js stepWreck); the window
  panes' rough stone (a voxel of wall left behind each pane); the walls' and pillars' rock look (the
  concrete scan calmed, the walls painted); the fume hood and the lab's door modelled; the throw shot
  side on; the van's speed its own, the convex mirror cheaper. Tests: test/officeLook.test.js.
- **The film light** (filmLight): the lens's bloom takes only the near-white (render/cinePost.js
  CINE_BLOOM: three's pass let the misty sky, the motorway's smoke and the lab's ceiling go white and
  spread); the clouds' honeycomb under a closed deck gone (render/clouds.js: the march's first steps
  short, the light step jittered). Tests: test/filmLight.test.js.
- What's left: the fume hood's model stays when its voxels are blown away; the lab door's frame stays
  when the door is blown (meant); the cables of the office's cameras run under its ceilings through
  its walls; the clouds' faint lattice at low frame rates
  ([weather-sky-water.md](../../engine/weather-sky-water.md#known-limits)); the sky behind the helicopter:
  a fine dither over the whole sky, and a hexagonal dotted band at the right edge.

## Phase CS — Groups: a module for groups of agents

**Status: Done (2026-11-27, branch `groups`); not yet seen in the browser.** The request (2026-11-27):
groups of agents as a module in the top bar.

- `👥 Groups: <name> ▾` after the Rig ([editor-and-tools.md › Groups](../../engine/editor-and-tools.md#groups-the--groups-module);
  [ai/groups.js](../../../src/ai/groups.js), [src/groups/](../../../src/groups), [models/agentGroup.js](../../../src/models/agentGroup.js)):
  a library of named groups (squads, patrols, crews; flocks, herds, packs; schools, troops) with
  members, formation, behaviour, home area and side; ten presets; a stage that previews the
  behaviour; placed in Edit world as one object that expands into its members; run by Play; named by
  the Story; kept in saved scenes with a copy of the definition. The Rig's Squad designer moved there.
- Tests: test/groups.test.js.
- What's left:
  - **Play's own flocking:** in Play a flock of birds is the world's birds (sim/animals.js: they walk, lift off together at a fright, wheel and settle), not the group's boids with its weights; a school is sim/fishSchool.js's boids with their own weights. The group's flocking weights (`groupBehaviour` on each animal) are carried but not read by the world's sims yet.
  - **A pack's own AI:** wolves run as working dogs on their own (ranging and searching round where they stand); no pack hunt (following a leader, surrounding prey) in Play yet.
  - **Follow the leader, grazing's move-on time and a polygon home area in Play:** the herds of sim/herds.js keep their own leader's way and radius (the group's home radius is used as their range); a polygon home only bounds the preview.
  - **Fish and apes on the stage:** a school is drawn as small darts (not render/seaLife.js's fish), apes stand where the preview puts them (the troop's sim is not run there).
  - **The Story** names a group in a choice's condition (down, alerted, fled); an action that brings a group into the running world (`spawn: 'Wolf pack'`) is not there yet.
  - **A group's members picked one by one on the stage** (to rig one, give one his own role) and a drag to set the formation's spacing in the view.

## Phase CT — Objects: a module for designing objects

**Status: Done (2026-11-28, branch `objects`); the browser check of 2026-11-28 (below).** The request
(2026-11-27): Objects as a module in the top bar: sculpt new ones, import and export, photogrammetry,
point clouds, a photo to depth or a silhouette.

- `📦 Objects: <name> ▾` after the Groups ([editor-and-tools.md › Objects](../../engine/editor-and-tools.md#objects-the--objects-module);
  [src/objects/](../../../src/objects)): the model library's entries as named objects by heading, with a
  search, + New object…, Duplicate, Rename, Delete, Place; the sections Shape · Sculpt · Materials ·
  Physics · Import/Export · Place; designed objects from the primitives (box, sphere, cylinder, cone,
  torus, capsule, plane) or a voxel block, sculpted with the body's brushes (one shared move,
  sim/bodySculpt.js `brushMove`; symmetry, a mask, undo / redo, stretched faces split), booleans (add,
  subtract, intersect: a BSP of our own, objects/csg.js; no CSG library was in node_modules), regions
  painted with sim materials; import of FBX, STL and PLY besides glTF / GLB and OBJ; export of one
  object as GLB, OBJ or STL; point clouds (PLY, XYZ / TXT, LAS) meshed in a worker (normals, signed
  distance, marching cubes, decimated, coloured); one photo to a relief (Depth Anything V2 Small by
  transformers.js 3.0.2 from the CDN, pinned, run in the browser; a luminance relief where it cannot
  load) or a closed slab; a photo's silhouette extruded or lathed; placed in Edit world (+ Add › From
  📦 Objects), listed in the Rig (Gear & loadout › Props from 📦 Objects), named by the Story
  (`{ object, state: present | burning | destroyed }`); saved scenes keep the id, the name and a copy
  of its shape when small (else a missing-object cube named after it).
- Tests: test/objects.test.js, test/objectsImport.test.js, test/objectsPanel.test.js.
- **The leftovers, done (2026-11-28, branch `objects2`):**
  - **Sharp edges:** normals split at edges over a crease angle (35°, per object: Shape › Sharp edges, `design.crease`), on the stage, in the GLB and OBJ written and so in the placed object; the sculpt keeps the welded mesh (read back welded: design.js `creasedMesh`, `weldExact`). A box's faces flat after export and import (test).
  - **Carrying an object in the Rig:** Gear & loadout › Props from 📦 Objects: ✋ Carry, then its socket (right or left hand, back, belt: the hand bone, the chest, the hips, as the kit), its grip (one hand; two hands, held before the chest, each hand on a side; over the shoulder, the right hand on its front end: a two-bone reach after the pose), offset, turn and size; saved with the agent (`props`), handed to his man in a squad and carried by his full figure in the world (objects/carryProps.js, objects/carry.js; operator/rig.js only calls `carryPose` after the kit).
  - **The Story's actions with objects:** `{ spawnObject: id or name, at, rot, tag }` builds one in the running world, `{ removeObject: id, name or tag }` takes them out (story/objectActions.js; render/props.js draws props that come later); editable on a choice.
  - **Textures through sculpting an imported file:** each region's colour map and the uv kept (objects/textures.js), through sculpting, splits, booleans and joins, in the GLB written and the OBJ's .mtl.
  - **Sculpt layers:** named layers with a strength each, on the body's mechanism (bodySculpt's `Field`, codec and `SculptDoc` over the object's frame: objects/objectLayers.js); kept on the entry and the base in its .glb.
  - **Booleans on big meshes:** only the faces near the other's box in the BSP (a 7 840-face sphere cut in 43 ms, not 834; 45 696 faces in 158 ms), the clipping iterative (a convex mesh's chain of a tree overflowed the stack), in a worker with its progress (objects/csg.worker.js).
- What's left:
  - **Screened Poisson:** point clouds are meshed by a signed distance from each point's tangent plane and marching cubes (closed where the scan is; an open scan's edges grow by the band); no screened Poisson.
  - **Not yet seen in the browser:** the round above (`objects2`) is checked in node only unless its captures say otherwise (below).
  - **Carrying:** the grip moves the arms only (the fingers keep the clip's hand); a man carrying in two hands or over the shoulder keeps the clip's walk for the rest of him; distant figures (the crowd's, the bare far ones) do not draw what they carry; nothing weighs (the object's kg does not slow him).
  - **Textures:** the colour map only (no normal, roughness or emissive maps); an FBX's textures only where a file of their name came with it or in a browser (the decoded image, written as PNG); a texture's own repeat and offset are not carried.
  - **Layers:** the lattice cell is about half the mean edge when the layers start (finer detail later is averaged); the base is kept in the .glb as `_BASE` (exported files leave it out); booleans, a new start, Subdivide all and a new height fold the layers.
  - **Booleans:** the result is not remeshed (long thin faces and T-junctions where the BSP split them; sculpting splits them); the prefilter's box is the other's whole box (a cutter across a big mesh still sends all it overlaps).
  - **Story objects:** `at` is world coordinates or the player (not a named place or an object's position); a spawned object is not kept in a saved scene.

## Phase CU — the night sky

**Status: Done 2026-11-28 (branch `nightSky`; [weather-sky-water.md](../../engine/weather-sky-water.md#the-night-sky-eclipses-stars-planets-meteors-the-aurora)); the cloud dither behind the helicopter fixed with it (blue noise turned each frame).** The request (user, 2026-11-27).

- **Built:** eclipses on their real dates from the sun's and the moon's positions (the sun and the moon now Meeus 25 and 47 with the nutation, ΔT and the moon's full parallax: sim/sky.js): the solar one partial or total by place (the 12 August 2026 eclipse total in Burgos at 18:29 UT, its greatest off Iceland as published), the moon's disc over the sun's, the corona, the horizon's glow all round, the sky a deep twilight in totality and the ground's light, the eye and the agents' sight with it; the lunar one greyed in the penumbra and copper-red in the umbra (2025's and 2026's total ones within 2 minutes and 0.01 of their magnitudes), the moonlight with it; Weather › Sky › Eclipses jumps to the next one (solar or lunar here, a blood moon, a total solar one at its track: sim/eclipses.js). The moon orange, larger and flattened low down. The stars of the Yale Bright Star Catalogue (5080 to V 6.0, public domain, 42 KB) wheeling round the pole for the latitude, coloured by spectral type, dimmed and twinkling low down; the Milky Way with its dust lanes (procedural, in the dome); Venus, Mars, Jupiter and Saturn where they are (Standish's elements). Meteors any clear night and the seven showers on their dates with their radiants and rates, a fireball now and then. The aurora by geomagnetic latitude and a Kp setting (Weather › Sky, `&kp=`), curtains that ripple and drift, lighting the snow and the water a little and the agents' night (`skyLightOf`). All by tier (render/nightSky.js `SKY_TIERS`). test/nightSky.test.js.
- **What's left:** the aurora's curtains end in a hard outline at their top and bottom (the browser check, aurora_overhead.png); no constellation lines (the real stars make them out; an overlay would want the IAU stick figures); the stars' proper motion, nutation and aberration (≤ 20") and the planets' light time are left out; the Milky Way is procedural (no panorama), its brightness tuned by eye; Mercury and Uranus are not drawn; the aurora's oval follows Kp alone (no substorms, no solar-wind data) and its curtains are a few ribbons, not a volume (no raymarch tier); its light on the water is the sky colour's tint, not a reflection of the curtains in the mirror; the eclipse's shadow does not sweep across the ground as a visible edge (the whole scene darkens together); a solar eclipse's darkness is the sky's elevation look, not a sky model of the shadow's edge.

  - **Today:** the moon's position and phase come from the date, time and place ([sim/sky.js](../../../src/sim/sky.js)), and it lights the night by phase. The stars are hidden by cloud and haze.
  - **Wanted** (all by the scene's date and place where they can be, and lighting the ground and the agents' night sight, [perception.js](../../../src/ai/perception.js), where they do):
    - **Eclipses on their real dates.**
      - Solar: the sky darkens and the corona shows; partial or total by place.
      - Lunar: a red "blood moon" in the Earth's shadow.
    - **The moon's colour by its height:** orange near the horizon.
    - **Stars that wheel over the night** round the pole: real constellations, the Milky Way, the bright planets (Venus, Jupiter, Mars, Saturn).
    - **Falling stars:** shooting stars any night, and meteor showers on their dates (Perseids, Geminids, …).
    - **Northern and southern lights** by latitude and a solar-activity setting: green and red curtains that move, lighting snow and water.
  - Scaled by quality tier, cheap on the laptop's medium.

## Phase CV — weapons as things, attachments, the sniper, first or third person, a follow camera

**Status: Built 2026-11-28 (branch `weapons`); node-tested; the browser check below.** The request
(user, 2026-11-28, docs/TODO.md *Weapons, the view and cameras*): magazines emptied round by round,
spent cases and dropped magazines lingering as objects, the reload as an animation that holds the
shooting back; a camera that follows a bullet, a drone, …; first or third person as a setting on one
logic; the sniper (zoom, breath control, steadier shots); and, added later, gear with sub-items: a
grenade launcher, a scope, a suppressor on the weapon.

- **One weapon state for the AI and you** ([ai/weaponState.js](../../../src/ai/weaponState.js)): the
  magazine empties round by round, each spare counted with its own rounds (a **tactical reload** puts
  a part-used one back in the pouch; a dry one drops the empty), the **reload in phases** (release,
  draw, insert, the bolt worked when dry; a pump shotgun shell by shell) holding fire for the gun's
  time × experience × what is fitted; the AI's reload follows the same plan (ai/soldier.js `manage`,
  the same totals as before) and drops its magazine through `host.magDrop`.
- **Cases and magazines as things** ([sim/brass.js](../../../src/sim/brass.js), drawn instanced by
  [render/brass.js](../../../src/render/brass.js)): out of the port (1.8–3.2 m/s to the right), they fall,
  bounce off the voxels (brass on stone jumps, on soil it stays), roll, tick as they land (`brassTick`:
  audio/sound.js plays brass or a steel magazine on what it hit) and lie; capped by tier (cases 24–320,
  magazines 4–32), the oldest first; nothing a step while all lie still, the instances redrawn only on
  a change. A magazine with rounds in it is picked up with E (the rifle's and the carbine's fit each other).
- **Attachments** ([ai/attachments.js](../../../src/ai/attachments.js)): optic (red dot ×1.5, a 4–12×
  scope with a mil-dot reticle), suppressor (the report −27 dB, so the AI hears it over ~60 % of the
  range by ai/perception.js; the flash ×0.15; 2 % slower; +18 cm, +0.55 kg), foregrip (rise ×0.85),
  an under-barrel **40 mm launcher** (its own rounds, its arc, its own reload; fired as a world
  projectile that bursts where it strikes), bipod (deployed prone or rested: the sway ×0.12), light,
  laser. What fits which gun; kept in the kit (`kit.attach`, saved with the agent), counted in the
  loadout's weight (ai/loadout.js `kitMass`) and handling (`handlingK`), drawn on the weapon in the
  Rig, on your figure and on the soldiers ([operator/attachMeshes.js](../../../src/operator/attachMeshes.js))
  and on your first-person gun ([walk/viewModel.js](../../../src/walk/viewModel.js)). The Rig's
  **Gear & loadout › Attachments** ([rig/attachPanel.js](../../../src/rig/attachPanel.js)).
- **The sniper**: the **marksman branch** in [ai/skills.js](../../../src/ai/skills.js) (the sniper rifle,
  the scope, the bipod, breath control, the ghillie suit), not in any archetype's own list; the
  Sniper agent has it, with a scope, bipod, suppressor and a ghillie suit (ai/loadout.js: camo 0.7
  for the AI's eyes). The **sway** ([ai/sway.js](../../../src/ai/sway.js)): by heart rate, stance
  (standing, kneeling, prone, rested, the bipod), fatigue and experience; Shift held while aiming holds
  the breath (× 0.22 for 3–7 s by experience and fitness), then the strain (up to × 2.4, the heart
  climbing), then a recovery. The scope's picture ([walk/scopeView.js](../../../src/walk/scopeView.js))
  with its reticle wandering by the sway; the wheel steps the zoom. **Drop and wind**
  ([sim/bulletFlight.js](../../../src/sim/bulletFlight.js)): drag by a G1 BC, gravity, the weather's
  wind; zeroed at 100 m; the hitscan bent to where the curved round lands (`chordDir`): a 7.62 mm
  round falls ~2.5 m below its bore line at 500 m. **The AI marksman** uses the same sway: on target he
  holds his breath and fires at a steady moment (ai/soldier.js `sniperTrigger`, ai/squad.js).
- **First or third person** ([walk/viewMode.js](../../../src/walk/viewMode.js)): the game menu's
  Controls › View and H / F6 (kept as the setting). Your weapon handling is one module
  ([walk/arms.js](../../../src/walk/arms.js)) that does not know the view (test/arms.test.js plays the same
  script in both and gets the same events); what you breathe, reach, light and shoot from is your
  eyes (`eyeP`), not the camera: before, in third person the face's air and heat, the lamp, the
  beam, a strike's reach and the muzzle were taken at the camera 2.6 m behind you. From behind, the
  shot goes from your muzzle to what the crosshair is on; your figure plays the aim, the shots, the
  reload; through a scope the view is the scope's in both.
- **A follow camera** ([cinema/followCam.js](../../../src/cinema/followCam.js)): rides behind a round, a
  grenade, a 40 mm grenade, a rocket, an arrow or a drone, the world slowed (a round × 0.03, the rest
  × 0.3, a drone in real time), back when it lands. The **bullet cam**
  ([sim/camRound.js](../../../src/sim/camRound.js)): a visible round flown along the ballistic path to
  where the hitscan ends, the hitscan fired when it arrives (the hit is still the hitscan's). In Play
  F7 (your next round), Shift+F7 (the snipers' shots), F8 (what is in the air); the films (the
  subjects 'bullet', 'grenade', 'gl', 'rocket', 'arrow', 'drone': cinema/rig.js); the Story (an action
  `followCam: { target }`; the edge's *Then follow*).
- Tests: test/weaponState.test.js, test/attachments.test.js, test/sway.test.js, test/arms.test.js,
  test/followCam.test.js, test/playerView.test.js.
- **After the browser check round 3** (branch `playerFix`, 2026-11-28): third person was a flat grey
  silhouette (the async compile's stand-in: the figures' program was started only when H was pressed;
  now from the walk's start) and unarmed (made unarmed, then given `setLoadout('rifle')`, which takes a
  kit); now the operator figure with the weapon in your hands and your loadout. First person: the
  viewmodel from the figure's sculpt (rifle, attachments, magazine, gloved hands, sleeves; one skinned
  mesh, one draw, its own camera layer), the reload moving the left hand and the magazine. The cases
  lay under the ground (a long step through the ground row): now on the voxel column's top; the
  magazine drawn lying on its side above the ground. The bullet cam's round: a bullet of its calibre
  with a faint trail, the camera close and to its side, put on the round after the step. The HUD out
  of the scope's field (`#maskHud.scoped`). The attachments at the sculpted rifle's own bore, rail
  and handguard (the launcher had lain a hand's breadth under the handguard, behind the foregrip),
  the launcher drawn in olive-grey with its muzzle ring, mount, breech and trigger; the Rig's
  Attachments panel a *Close up on the weapon*. The red dot is a hood round the line of sight (in
  first person looked through: no glass), and the sculpted rifle's laser box and rear and front sight
  blocks are left out of the viewmodel (they stood in the line of sight); the sleeves are turned about
  the wrists to come up from below (in the figure's low-ready rest pose its elbows were over the
  rifle). Seen in a browser 2026-11-30 (captures in %TEMP%claudeerify-round3playerFix: `pf_third`,
  `pf2_third_aim`, `pf3_first`, `pf3_first_aim`, `pf3_reload_*`, `pf2_mag_ground`, `pf3_bullet_cam`,
  `pf2_scope`, `pf_rig_launcher`): your figure lit and textured with the rifle, pack and helmet; the
  red dot looked through; the cases and the magazine lying on the ground; the round a copper bullet with
  a trail; the HUD beside the scope; the launcher clear under the handguard.
- **What's left:**
  - The AI's grenadiers do not use the launcher yet (the hand grenade still); the AI never makes a tactical reload (it reloads dry).
  - The viewmodel's gloves are the figure's rest-pose ones at the game LOD: the right glove reads as a round lump close under the sight when aiming; no finger on the trigger; the right hand stays on the grip through a reload; a pistol is held with the rifle's two-handed grip.
  - The reload's left hand is mostly below the picture at the hip (only the cant and the magazine falling show); not looked at frame by frame.
  - A small dark block still shows at the back of the red dot's hood (a part of the sculpted receiver).
  - In a scene with no soldiers the figures' program still compiles once (tens of seconds the first time on D3D); until then your figure and hands are its khaki stand-in.
  - The ghillie suit is not drawn on the figure (its colour over the camouflage is the looks'); its camo is not tied to the ground's green.
  - The scope's picture is the camera's zoom with an overlay: no lens distortion, no parallax or eye relief; the mil-dots are at the true scale but there is no range card or windage readout.
  - A round's flight is bent only past 100 m and only for your shots; the AI's long shots are hitscans as before (he is taken to dial the range).
  - Play cannot pick the Rig's agent yet (the TODO's Rig item), so in Play your attachments come from the scene's loadout.

## Phase CW — the Terrain editor, more: a topographic map, weather, areas with a character, forests, grounds

**Status: part 1 of 3 built 2026-12-01 (branch `terrainEditor2`); node-tested; the browser check below.**
The request (user, 2026-11-30, docs/TODO.md *The Terrain editor, more*). Part 1 (this branch): the map,
the weather, the characters, the forests, the grounds, saved; parts 2 and 3 (other agents): water flowing
downhill, waves by the sea floor, wind and moon, water that evaporates and floods; vibration and pressure waves.

- **The topographic map** ([editor/topoMap.js](../../../src/editor/topoMap.js)): 🗺 Map (M) in the Terrain
  mode, over the top and the tilted view: contour lines by marching squares over the terrain's height field
  at an interval (index contours every fifth), draped at their own heights; the ground by height
  (hypsometric) or by its surface, or lines only; the trees as dots by group; a legend. Drawn again on
  every change of the terrain.
- **Weather in the editor** ([editor/terrainMode.js](../../../src/editor/terrainMode.js) `weatherFolder`,
  `runWeather`; main.js `applyWeather`): wind and direction, rain/snow, temperature, humidity, sun,
  fog, time of day, season, put into the sim and the view at once; ▶ Weather runs the sim at a chosen
  speed (snow faster still): the trees sway, rain falls and wets, snow builds; ⟲ back to the ground as edited.
- **Areas with a character** ([models/terrainCharacter.js](../../../src/models/terrainCharacter.js)): an
  area's `character` volcanic (a patchy heat field: lava pools ≥ 1050 °C, basalt, ash and black sand,
  steam vents), eternal snow (a ragged snow line, snow kept at its depth: sim/snow.js `keep`; glacier
  ice above), a boulder field (boulders by density, sizes spread). Heat held by
  [sim/geothermal.js](../../../src/sim/geothermal.js) (vents, hot ground, hot springs, lava), its vents and
  springs breathing heat and steam into the air (sim/exhaust.js `emitInto`). The archipelago's volcano
  is kept as it was: the lava is the same molten basalt at 1180 °C the terrain's lava surface already laid.
- **Forests** (models/vegetation.js `FORESTS`, `SHRUB_MIXES`): needle, oak and mixed broadleaf, jungle,
  by area (the presets) or with the Plant brush; new kinds beech, jungleGiant (buttress roots, lianas:
  models/tree.js), banana, fern (models/treeKinds.js). The densities kept to the scatter's cap (4000
  objects an area) and the tiers' tree LOD (render/trees.js, unchanged).
- **Grounds** (models/terrain.js SURFACES; sim/materials.js): white, black and desert sand (blowing by
  their grain: sim/sand.js `SANDS`), pebbles (loose), desert dunes, beaches, sea grass, kelp, coral,
  seaweed, hot springs, glacier, hot ground; ten materials appended.
- **Saving**: all of it is in the terrain's params (areas, the brush layer's palette); on a taken-over
  ground a change is laid in place (models/terrainRebuild.js compares the heat and the snow kept; the
  geothermal set replaced per terrain), a boulder field or a forest rebuilds the scene.
- **Tests**: [test/terrainCharacter.test.js](../../../test/terrainCharacter.test.js): contours at their
  heights; each ground lays its material; volcanic ground held hot with lava and vents; a hot spring heats
  its water and the air; the snow line holds while other snow melts; a boulder field; each forest plants
  its species, the jungle giant's buttresses and lianas; areas saved and rebuilt, in place on a taken-over
  ground equal to a full rebuild.
- **Seen in a browser** (2026-12-01, one headless GPU Chrome, a 72 × 72 m showcase terrain with every
  area, captures in %TEMP%\claude\tw2\shots2): it builds in 83–128 s (170 trees and plants, 85
  geothermal sources, ~1.7 GB of JS heap); the map draws (12 contour levels at 1 m, 83 k cells, the
  legend, the trees by group) from above and tilted; the snow peak's cap, the lava and the coral show.
  The whole frame is dark in every capture although the light is a summer afternoon's (sun 2.27,
  exposure 1, dayF 1): most likely the forest's fog volume (docs/TODO.md *Known problems*: its dark
  screen-aligned rectangle), so the forests' close-ups are black and the looks are not judged yet. The
  weather run reached 4–8 s of sim time in a minute at ×20: the 5.3 M-voxel world steps at ~0.5× real
  time on the CPU (node: 46 steps in 20 s), so the preview's speed is capped by the world's size; the
  geothermal step is 0.3 ms.
- **Left**:
  - The captures dark (above): to be looked at again once the forest fog's dark rectangle is fixed.
  - The sea plants and coral are voxels (coloured, no swaying fronds); the fish schools and sea life are
    not placed by them.
  - The hot ground's heat into the air is a fixed share; no hot-spring runoff, no sinter growing.
  - A glacier does not flow or calve; the eternal snow's depth is kept, not grown by a season's balance.
  - The weather panel's changes are not undo steps; the preview run changes the world until ⟲.
  - Lianas are bark segments (no leaves along them but a ball at the top); the jungle's tree LOD is the
    oak family's.

## Phase CX — water on the land and the sea by its floor: run-off, mudflows, evaporation, floods, waves, tides

**Status: built 2026-12-01 (branch `terrainWater`, part 2 of CW's request); node-tested; seen in a
browser (below).** The request (user, 2026-11-30, docs/TODO.md *The Terrain editor, more*): "A lot of
rain on a hill should result in waterflow / mudstream going downhill"; "determine waves (height and
shape depend on the underground, wind, moon: tides)"; "have physics consider evaporation and overrun
of rivers and ponds due to sun / rain". Engine page: [weather-sky-water.md](../../engine/weather-sky-water.md#water-on-the-land-run-off-mudflows-evaporation-and-floods),
[the sea by its floor](../../engine/weather-sky-water.md#the-sea-by-its-floor-the-wind-and-the-moon),
[physics-and-sound.md](../../engine/physics-and-sound.md#floating-archimedes-boats-the-carrier).

- **Run-off downhill** ([sim/runoff.js](../../../src/sim/runoff.js), on the rain water's field
  [sim/rainPuddles.js](../../../src/sim/rainPuddles.js)): the rain the ground cannot take (by the
  ground: rock and paving none, sand much, soil some, saturated soil hardly) runs downhill as a
  local-inertial shallow-water flow on the column grid (Bates et al. 2010; Manning's roughness;
  critical flow over a voxel's step; the volume conserved), sub-stepped by its stability limit,
  4 Hz at most, only where there is water; the voxel terraces laid as a ramp under it. It gathers in
  the valleys into streams, runs into ponds, rivers (their voxels) and the sea, and out over an
  open world's edge. The voxel path's own rain run-off on the open ground is the field's now
  (sim/simulation.js `groundRunoff`): no stacks of water voxels on a soaked lawn.
- **Mudflows**: excess shear (τ = ρ·g·d·S over the ground's threshold) picks up earth
  (Partheniades), the flow carries it (up to 55 %; over 20 % a mudflow), it settles where the flow
  slows; a voxel's worth taken lowers the ground a voxel, laid is a voxel of mud.
- **Drawn** ([render/rainPuddles.js](../../../src/render/rainPuddles.js)): running water's ripples and
  foam streaks carried at its speed, brown with the earth it carries.
- **Evaporation and floods** ([sim/openWater.js](../../../src/sim/openWater.js)): Penman's open-water
  evaporation (sun, warmth, wind, the air's humidity) off the puddles and off the ponds' and rivers'
  surfaces (their top voxels, every 2 s); rain and run-off raise them; over their banks the water
  left on the land is a sheet of the rain water's field again (it runs back, soaks, dries); a river
  running out of the world runs on at its starting level over a weir at the edge. The ledger
  (w.waterLedger): the water conserved apart from rain, evaporation and what runs out.
- **Waves by the floor, the wind and the moon** ([sim/seaState.js](../../../src/sim/seaState.js),
  [render/oceanShore.js](../../../src/render/oceanShore.js)): the wind's fetch (JONSWAP) in
  `waveSpectrum`; shoaling (Ks = √(c_g0/c_g)) and depth-limited breaking (0.78 h for the boats and
  the drawn sea; Weggel's index by the beach's slope for the surf) as one rule (`shoalFactor`) for the
  boats, the spray's impacts and the shader; spilling, plunging or surging by the Iribarren number;
  refraction by the sea floor's travel-time field (the eikonal from the shore): the shore's wave's
  crests along the depth contours, running in, in the shader (a half-float texture of the field)
  and for the boats; the tide (the equilibrium tide of the moon and the sun from sim/sky.js, scaled to
  the scene's spring range; springs and neaps, ~50 min later each day) moving the sea's level, the
  shoreline and the wet sand, the boats' and the frigates' water level, the spray's waterline.
- **The Terrain editor**: a terrain's `sea` (the open sea at its base water level), `tideRange`,
  `fetch` (models/terrain.js; in the Water level folder); the map's *Run-off and floods* colour
  (editor/topoMap.js `flowLayer`: where the rain gathers by the area draining through each cell, the
  low ground a rise of the water by `flood` m floods, the water on the ground in the simulation now).
- **A showcase scene**: `?scenario=terrainWater` (a valley down to a sandy shore, a river across a
  flood plain, a bare soil slope; a 3 m spring tide).
- **Tests**: [test/runoff.test.js](../../../test/runoff.test.js) (rock sheds, sand soaks; a stream in a
  valley; a mudflow moves earth downhill; the map's flow and flood),
  [test/openWater.test.js](../../../test/openWater.test.js) (evaporation by the weather; a pond
  evaporates in sun and rises in rain; a river overflows and drains back; the water conserved),
  [test/seaState.test.js](../../../test/seaState.test.js) (the fetch; shoaling and breaking; spilling and
  plunging; refraction over a beach; the tide with springs and neaps; the sea's level in the sim).
- **Costs**: a 72 × 72 m terrain at 0.25 m (82 944 columns, node): dry 0.01 ms a step; in 60 mm/h ~35–39 ms a 0.25 s step (2 sub-steps), ~140–160 ms a simulated second (a few per cent of that world's voxel step); draining ~27 ms a step; the open water ~0.6 ms every 2 s; the sea floor field ~60 ms once per half-voxel of tide; the tide ~3 ms a second while the clock moves. The 20 × 8 m test slopes: ~0.25 ms a step.
- **Seen in a browser** (2026-12-01, one headless GPU Chrome, the terrainWater showcase and dunes,
  captures in %TEMP%claude	errainWater-shots): the scene builds and runs (40 × 9 × 40 m at 0.25 m); the
  ocean's shader with the shore's wave compiles (no errors; the shore's field on, Tp 8.4 s in a
  12 m/s onshore wind, 5.8 s in dunes); 80 s of 90 mm/h: ~4 900 columns running faster than 10 cm/s,
  ~2 100 kg into the sea, ~80 kg out over the edge; 90 s more at 160 mm/h: ~900 columns of mudflow
  (over a fifth earth), ~0.5 m³ of earth moved; a 60 l/s flash flood into the river over the flood plain
  and back (the first run counted ~1 200 kg run into the river as boiled: a stale top after the flood's
  sheet was handed back, fixed: it stays a sheet). The tide on the same shore: high water at 12:15
  (+1.74 m, the beach under water to the grass) and low at 18:30 (−1.44 m, the sand flats out to the
  bar bare). Every frame is dark (the same dark frame as CW's captures: the forest fog's rectangle,
  likely; the darkFog work), so the running water, the mud and the breakers' look are not judged.
- **Left**: 
  - The captures are dark (the forest fog's dark frame of CW, likely: the other agent's darkFog work), so the
    looks of the running water, the mud and the shore's waves are not judged yet.
  - The sheet and the ponds' voxels are two models joined at the bank: a pond rises a voxel layer at a
    time and its surface spreads by the voxels' slow random walk; the flood's sheet is handed back to
    the run-off every 2 s. The soil's moisture under a sheet and the sheet's soaking are two stores.
  - Evaporation does not go into the air's humidity; a river's own source (sim/river.js) does not feel
    the rain; no bank undercutting or landslides; the mud is laid a voxel at a time.
  - A big mudflow is not yet a force like a tsunami's bore: its flow's speed and pressure do not shove
    parked cars, loose objects, trees or agents as one mass, and it does not rip a tree out of the
    ground; what it pushes, it pushes by water drag (people, loose bodies, a car once the water is
    over its sills) (FEAT-197).
  - The tide's range is the scene's (no amphidromes or resonance; the diurnal part a fixed tenth); one
    shore wave of the peak period (no groups or sets), no rip currents, longshore drift or set-up.
  - The run-off costs ~150 ms a simulated second on a 72 m terrain in heavy rain: a coarser grid
    (0.5 m cells) for big worlds would cut it ~8×.

## Phase CY — vibration and pressure waves: the ground shaken, the air pushed, the water struck

**Status: built 2026-12-01 (branch `terrainShake`, part 3 of 3 of CW's request); node-tested; seen in a browser.**
The request (user, 2026-11-30): "A tank, heli, jet,... shakes ground and vibrates water, trembling and
moving of leafs and trees (foliage) due to pressure waves. Also when hovering above water/ocean, or a
bomb that gives a shockwave/splash in the water."

- **One field** ([sim/shake.js](../../../src/sim/shake.js), `w.shake`): steady sources gathered from the
  vehicles ten times a second (a tank or a heavy truck moving, a helicopter's rotor, a jet and its
  path of the last 3 s), passing blasts added by `explode` / `battleBlast` (`shakeBlast`) and a jet's
  sonic boom. Sampled by each system: `groundShakeAt` (PPV by distance and ground: √(r0/r) spreading,
  Bornitz loss by rock / hard / soil / sand / mud; a blast by the USBM law, its front at the ground's
  wave speed), `airShakeAt` (rotor wash as a wall jet from vi = √(mg/2ρA), a jet's wake, a blast's
  wind by Sadovsky and Rankine–Hugoniot; also inside sim/airAt.js), `feels`, `cameraShake`,
  `shakeView` (for the renderer). Details: [physics-and-sound.md](../../engine/physics-and-sound.md#vibration-and-pressure-waves-simshakejs-plan3-cy).
- **Ground vibration shows** as the camera shaking (walk/walk.js), loose things rattling, creeping and
  hopping (`w.loose`), dust shaken up (`w.debris`), ripples on puddles, ponds and the sea
  (render/waterOptics.js `wShakeRipples`), leaves shivering and grass quivering (render/shakeFx.js
  `SHAKE_GLSL` in render/trees.js and render/grassFur.js). **The AI** hears it as a `'rumble'` noise
  carrying the source's felt range (~200 m for a tank on soil): felt behind a wall before it is seen.
- **Pressure waves in the air**: rotor wash and a jet's low pass lean the trees and flatten the grass
  out from them (springing back), strip leaves and whirl the litter (sim/foliage.js through airAt),
  blow the sand; a supersonic jet's boom rattles windows and breaks a weak pane under a low one, its
  double crack heard (audio/sound.js `'boom'`).
- **Over water**: a hovering helicopter's wash blows a ring of spray, ripples and white water; a jet
  under 30 m leaves a spray trail (render/shakeFx.js `spawnWash`, into render/cetaceans.js's pool).
- **In the water**: a blast in or by it lifts a dome, then a plume (~9 W^¼ m), sends two rings (the
  long one to the shore, where foam and spray are thrown up the beach), foam and the whump, stuns the
  fish within ~6 W^⅓ (sim/fishSchool.js: they drift up still) and scatters the schools round it. Its
  blast across the ground leans the trees and flattens the grass outward.
- **Cost**: quiet, each sample returns at once (~40 ns); busy (a tank and a rotor) ~200 ns a sample;
  `stepShake` 0.03–0.06 ms a step in the showcase scenes (node); the renderer's update 0.1–0.6 ms.
  Nothing per voxel.
- **Scenes**: `?scenario=shakeLand` (a tank round a pond among trees), `?scenario=shakeSea` (a
  helicopter hovering off a beach; a charge set off in the water with `&blast=`).
- **Tests**: [test/shake.test.js](../../../test/shake.test.js): falls off with distance, further on rock
  than sand; a tank felt and its rumble heard by a man behind a wall; rotor wash outward in a ring,
  down under the disc, weaker higher up, in airAt, spray ring and ripples over the sea, the bends for
  the renderer; a jet's wake and spray trail, the sonic boom and the windows; an underwater blast's
  dome, plume, rings, the fish stunned within its radius and rising, none on land; the waves reaching
  the beach; a blast's lean out and back, its wind, a cup hopping; quiet costs nothing (timed).
- **Seen in a browser** (2026-12-01, one headless GPU Chrome; captures in %TEMP%\claude\shake-shots):
  the land scene builds in ~75 s, the sea scene in ~55 s; the pond, the trees and the tank draw with
  the new shaders and no console errors; the helicopter's ring of spray on the sea reads clearly (its
  mist puffs rather big); the charge's column rises white, the rings cross the water and the foam
  runs up the beach. The stills cannot show the trembling and the swaying (motion); the blast on the
  grass is washed out by the explosion's own flash in the frames taken.
- **Left**:
  - An underwater charge still shows explode()'s fireball and flash (it should be all water); the
    frames could not be timed to catch the dome alone before the plume.
  - The helicopter 28 m from a 10 kg charge is crippled by the existing blast-on-helicopter model.
  - The jet captured was the leader's mesh outside the view; its spray trail showed, its bending
    of the trees needs a video to judge.
  - Loose things' rattle (`o.rattle`) is data: render/loose.js does not jitter them yet; furniture and
    rigid bodies are not shaken.
  - The run-up on the beach is foam and spray at the waterline, not the swash itself (the ocean's
    swash is render/ocean.js's, the terrainWater branch's).
  - Up to four sources reach the shaders (the strongest near the eye).

## Phase CZ — nature's forces: earthquakes, tsunamis, tornadoes and dust devils, meteors and comets

**Status: built 2026-12-02 (branch `natureForces`); node-tested; seen in a browser (three runs, one headless GPU Chrome).**
The request (user, 2026-12-01): "Tsunami and earthquake modeling, triggered by an event from the
story, shaking camera and actual terrain, ...", "Wind hose, similar to vortex in the water but moves
across the land and pulls in objects, ...", "Meteor, comet shower." (docs/TODO.md, the first three
bullets of "nature's forces".)

- **One entry** ([sim/nature.js](../../../src/sim/nature.js)): `natureAction(sim, { earthquake | tsunami |
  tornado | dustDevil | meteor | meteorShower | comet })`, from a Story edge's action
  (story/runner.js; the Story page's "Then nature strikes" and its strength), the Terrain editor's
  🌋 Nature's forces (where the view looks) or the console; `w.nature` stepped by `stepNature`
  (sim/simulation.js, before the vibration field), nothing while none is on. The ground's columns
  changed with the terrain's shell kept ([sim/groundEdit.js](../../../src/sim/groundEdit.js)).
- **Earthquakes** ([sim/quake.js](../../../src/sim/quake.js); the ground motion in sim/shake.js `QUAKE`):
  PGV by magnitude, hypocentral distance and the ground (a Joyner–Boore form; MMI by Wald 1999), the
  P and S waves arriving by distance, the strong phase by M; through the vibration field the camera,
  the grass and trees, loose things and the AI feel it. Fissures past MMI 7.6, landslides of loose
  ground past the pseudo-static slope, buildings cracking and crumbling by their material (SEISMIC)
  and the support check bringing down what they held, toppling outward; windows broken; people
  stumbling, falling, taking cover indoors and running out (`e.refuge`, ai/enemies.js); aftershocks
  (Båth, Gutenberg–Richter, Omori); under the sea, a tsunami. Details:
  [physics-and-sound.md](../../engine/physics-and-sound.md#earthquakes-and-meteor-strikes-simquakejs-simmeteorsjs-plan3-cz).
- **Tsunamis** ([sim/tsunami.js](../../../src/sim/tsunami.js)): the sea draws back (the tide's level plus
  `w.seaSurge`: sim/seaState.js), a bore runs in, the flood stands under the run-up line by the
  ground's height and only where joined to the sea, sweeps people, carries loose things and boats,
  breaks what is built at its front, drains back, the rest left to the run-off sheet. Drawn as a
  heightfield of the flood (render/natureFx.js). Details:
  [weather-sky-water.md](../../engine/weather-sky-water.md#tsunamis-tornadoes-and-dust-devils-meteor-showers-and-comets-plan3-cz).
- **Tornadoes and dust devils** ([sim/tornado.js](../../../src/sim/tornado.js)): a travelling, wandering
  wind hose (sim/stirrers.js, into the air model: fire, smoke, foliage, sand and airAt feel it; its
  funnel render/stirrers.js's), EF0–5 and dust devils (by themselves on a hot, dry, still afternoon
  over bare ground); people and cars lifted by drag over weight, spun up and thrown out; light loose
  things whirled, heavy ones not; what is built and the crowns torn off along its path.
- **Meteors and comets** ([sim/meteors.js](../../../src/sim/meteors.js), sim/nightSky.js `cometDir`,
  `cometTail`): a strike's fireball, crater (bowl, ejecta, raised rim, a hot floor), blast,
  shockwave and fires; showers of streaks with a rare strike; a comet with its tails away from the
  sun. Drawn by render/natureFx.js (also: the orbit camera shaken by the ground).
- **Cost**: nothing without one (a dust devil's chance every 5 s on a hot day: a few comparisons). A
  quake: a quarter of the columns and an eighth of the solids four times a second; a tsunami: a flood
  fill of the column grid four times a second; a tornado: its hose in the air model and the columns
  under it; a strike: its crater once. The renderer: the flood's mesh rewritten when it changes, a
  few hundred points for the sky.
- **Tests**: [test/quake.test.js](../../../test/quake.test.js), [test/nature.test.js](../../../test/nature.test.js)
  (the shaking by magnitude, distance and ground; cracks and slides; a weak building down, a strong
  one standing; aftershocks; people's reactions; a tsunami drawing back then flooding by the ground's
  height; an undersea quake's tsunami; a tornado lifting a light body, not a heavy one; tearing up a
  shed; a crater with its rim, ejecta and fires; a comet's tail; the Story's actions).
- **Seen in a browser** (2026-12-02; captures in %TEMP%claude
ature-shots): a quake on
  `shakeLand` with a brick and a steel (first concrete) tower and a soil mound added: debris thrown
  from the brick tower's foot, the steel one standing; the page's simulation ran at about half real
  time through the strong phase, so the stills show the start of the collapse, not its end; the
  fissures (a voxel deep at 0.5 m) hide under the grass fur. The first run found the trees broken
  into voxels and a flat field "sliding" everywhere (PGA from PGV overestimated, slides onto the pond
  and over the voxel steps of level ground): fixed (trees, cars and boats are shaken, not cracked;
  PGA ≤ 0.8 g; no slide gentler than 37°, only onto ground). A tsunami on `terrainWater`: the flood
  reads as clear grey-green water over the grass with the bore as a pale wall over the sea (the first
  colouring was all foam: now only the front and the thin edge). The tornado's funnel of dust over
  `shakeLand`, tearing grass and a tree; the comet over the sea at night, its tail away from the set
  sun; a strike's fireball, its flash (first too bright: dimmed) and a crater dug (2069 voxels, a rim
  of 928) under the explosion's own fire and smoke, which still hide the bowl 9 s on. A strike on
  `shakeLand` stalled the page ~20 s (its blast's fragments; with rigid bodies on): not yet traced.
- **Left**:
  - A quake's building damage is by material only (no storeys, no resonance, no structural model of
    frames); the buildings do not visibly rock; a fissure is lowered columns, not a fault's offset.
  - The tsunami is a run-up line over the ground, not a solved wave (no reflection, no funnelling up
    a bay); the sea's draw-back and set-up are of the whole sea at once; cars are not carried.
  - A tornado's funnel is the wind hose's points (no debris cloud of its own); a lifted car is placed
    where its throw lands rather than flown.
  - A tornado tears a tree apart piece by piece (leaves, twigs and wood voxels past `TORNADO.cap`);
    it does not rip a whole tree out of the ground at a wind speed (FEAT-197).
  - A comet stays where it is put (no orbit); the shower's streaks are drawn by render/natureFx.js,
    not render/nightSky.js's pool; no capture of a shower yet.
  - A strike on a large scene stalls the page for seconds (to trace: explode's fragments as rigid
    bodies); the crater is hidden by the blast's smoke for a while.
  - The wind hose's dust (render/stirrers.js) is unlit: it glows at night.
