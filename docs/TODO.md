# To do: what is still missing

This is the one list of what the engine still lacks: the plan items not built yet, the known
shortfalls of what was built, and the open topics. What the engine does support is described in
[docs/engine](engine/README.md). Strike or move an item when it is decided or done.

## Open plan items

From [PLAN2](plans/PLAN2.md) (phases A–I, K and L are built):

- **J — the harbour, alive**: the container terminal stands in the Port city (src/portCity.js,
  models/port.js); its cranes lifting containers and its straddle carriers driving are still to do.
  [PLAN2 phase J](plans/PLAN2.md#phase-j--the-harbour)

From [PLAN3](plans/PLAN3.md):

- **Z — the other animals**: deer, boar, fox, horse, cattle, sheep (cats, squirrels, rabbits, mice,
  snakes and birds are done). [PLAN3 phase Z](plans/PLAN3.md#phase-z--birds-and-other-animals)

- **AH — the Port city, what is left**: the gantry cranes and straddle carriers stand still (see J
  above); the residents do not ride the buses (src/city/traffic.js runs them round their stops
  empty).
  [PLAN3 phase AH](plans/PLAN3.md#phase-ah--the-port-city-the-harbour-the-highway-and-a-living-city)
- **BK — voyages, what is left**: the boats have no voxels of their own (they do not burn; shots
  hole them by their hull's shape); one tavern (the village's) and two camp sites in the Fantasy
  world, no restaurant or second village; the crew step in and out of the boat by a short scripted
  hop, not a climb; no props in their hands (the mugs and plates stand on the tables); the dialogue
  with the locals is lines to the event log, not the story's conversations (story/dialogue.js);
  sailing dinghies run their legs on the arithmetic's fixed speed off stage (no wind there); a boat
  that finds its berth taken does not wait off (each voyage has its own berth); the frigate does not
  stop at an `anchor` stop to send her boat ashore with a crew (she sails her route's legs:
  src/voyage/ships.js).
  [PLAN3 phase BK](plans/PLAN3.md#phase-bk--voyages-boats-from-harbour-to-harbour-their-crews-ashore)
- **AI — crashes and the seated driver, what is left**: getting out of a car (there is no clip for
  an AI driver getting out: sim/occupants.js has only the way in); a tank commander standing in his
  open hatch; in the plain car (models/car.js) a seated man's feet go into its dashboard; on the test
  track the SUV reaches the wall at ~10 m/s, not the 16 m/s its ram waypoint asks for (the crash and
  the ejection are tuned to what it does reach).
  [PLAN3 phase AI](plans/PLAN3.md#phase-ai--crashes-and-the-seated-driver)
- **AJ — police and riots, what is left**: the shops' shutters are marked (`unit.shut`) but not
  drawn; no riot gear for the player (a shield, a helmet); a car thief is hidden while he drives the
  stolen car off; the crowd's agents (src/city/crowd.js) walk straight to their goals without
  pathfinding (through what is in the way).
  [PLAN3 phase AJ](plans/PLAN3.md#phase-aj--the-citys-police-crime-and-riots)
- **AV — the AAA look on the other scenes** (phase AU built it and tuned it on the Fantasy
  world's village; the great forest and the city done): the materials, their mapping and
  weathering scene by scene (the camp island, the carrier, the interiors); CC0 scanned textures for
  grass, bark, soil and rock if the procedural ones fall short; the village's default camera loads
  the great forest; the frame time on integrated GPUs (the great forest ~100–200 ms a frame on
  Intel UHD at high, the city ~70 ms). In the city: its windows are single 1 m voxels (the pane the
  shape the grid gives it, no frame or reveal), its flat roofs plain dark felt, its street
  furniture (bins, lamp posts) the voxel props they were, no lane markings (they need a grid of
  0.5 m; the city's is 1 m). In the great forest: the river's mist as a volume (render/weatherZones.js `GroundFogPass`) is
  written but off (`GROUND_FOG.on`): on high, with the ambient occlusion, the frame came out dark and
  fogged all over (the pass blends over the frame there; with it off the points are drawn, the
  white smear as before); terraces of 3 or more voxels still show a
  rounded step (the relaxing reaches 1.25 voxels); the trunks' shaded sides are dark under the
  canopy; a few hot voxels (a charred trunk at ~800 °C) still put a white cloud over the view: not
  the fire's light (held now: 9 where it was 150) but the smoke particles' white steam over the hot
  patch in the humid river air (render/smoke.js: a cap on the condensed steam's thickness was not
  enough); the pine and needle-litter textures read as
  smears past ~10 m; the PBR bake compiles for 60–240 s at load on this integrated GPU (all 39
  layers, two passes each).
  [PLAN3 phase AV](plans/PLAN3.md#phase-av--the-aaa-look-on-the-other-scenes)
- **AW–BC, BF — the frigate and open boats, what is left**: listed under *Known shortfalls* below
  (the frigate under way, her crew, open boats).
  [PLAN3 phase BB](plans/PLAN3.md#phase-bb--the-frigates-crew)
- The player's own fall from a rock still ends the climb without a ragdoll (the scene's climbers fall
  as ragdolls: ai/climbAI.js).
- Wire cutters: a squad cutting a way through barbed wire when there is no way round (PLAN3 Y).

Steps [PLAN1](plans/PLAN1.md) left for later (all its phases are built):

- Gas: kicking or throwing a canister back, and the AI's "throw it back" for elite humans.
  [PLAN1 §2](plans/PLAN1.md#2-gas-grenades-spreading-gradually-pushed-by-wind-and-ventilation-ml)
- Archetypes: sculpted variants instead of the accessory layer on the soldier figure.
  [PLAN1 §3](plans/PLAN1.md#3-soldier-becomes-human-archetypes-and-a-skill-tree-xl-split-into-3a3d)
- The ambush's tells beyond the glint and the moving bush (birds).
  [PLAN1 §4](plans/PLAN1.md#4-squad-skill-tree-and-the-ambush-l)
- Climbing: the top-rope catch on a fall; climb edges in the AI's route planning, so a squad
  with climbers can take a cliff (see also *Climbing* under *Known limits* below).
  [PLAN1 §5](plans/PLAN1.md#5-third-person-realistic-rock-climbing-xl)
- Command intel: the command's orders to linked squads (see also *Intel board* below).
  [PLAN1 §7](plans/PLAN1.md#7-a-headset-with-a-camera-under-the-helmet-constantly-linked-to-command-intel-ml)
- The SUV: real jointed suspension arms (computed suspension for now).
  [PLAN1 §11](plans/PLAN1.md#11-an-suv-built-from-sub-objects-physically-driven-coming-apart-when-hit-xl)

## Known shortfalls

- The intro movie (?scenario=intro, [PLAN3 phase BM](plans/PLAN3.md#phase-bm--the-intro-movie),
  [editor-and-tools.md](engine/editor-and-tools.md#the-intro-movie-srcintro)): seen in stills headless
  (the dock, the kraken, the wreck, the morning), not yet played through at speed on a GPU (the full
  figures; whether the smooth surfaces are meshed in time for a cut: a still taken too soon after a
  jump shows Wreck Point's rocks as voxels). Its sound (audio/introSound.js: each beat's
  ambience, the guns, the kraken) is synthesised and not yet heard; under each line a voice's babble, no recorded speech, and the dialogue box shows the lines. The passengers walk straight lines between
  their spots. The cuts hide the warping off the quay and the closing of the range (the ships are
  put there). The broadsides are scripted and the captains' own fire comes on top. The lightning
  bolts are drawn but strike nothing. Wreck Point is a separate islet: from its beach the isle
  is only its distant stand-in, and nothing takes you off it yet. Your walk-through figure is the
  walk's own, not the film's townsman.
- Hail ([PLAN3 phase BO](plans/PLAN3.md#phase-bo--hail),
  [weather-sky-water.md](engine/weather-sky-water.md#hail-simhailjs-plan3-bo)): it falls straight down
  onto the tops of things (the wind does not drive it onto walls and windows); the cars' dents are
  data (`c.dents`), not drawn into the body; broken tiles fall as voxels (no tile shards); the AI's
  roof search is a straight scan (it may pick a roof behind a wall it cannot reach); a man under a
  crown counts as out in the open; not yet seen or heard in a browser (the machine was overloaded).
- Weather zones change rain, hail, fog, wind and temperature; the air grid itself keeps the world's
  wind (a zone's wind acts on trees and litter only).
- A guard team answers an alarm by its commander's careful investigation (slow); there is no
  "all men run to the alarm" mode.
- The flood light pool lights only the 6 lamps nearest the eye with real spot lights.
- Tank AI driving (an AI crew driving the tank) is not done; tanks fire by themselves only at a
  fixed target (`fireEvery`).
- Models from real 3D files (PLAN2 L): no online source yet (Poly Haven, Sketchfab need an account or
  an API key; the library's Online sources area waits for one); a box or a hull collision is all of
  the one material most of the model is (voxelised keeps each part's); a model is one object (its parts
  do not come apart as objects of their own, only as its voxels' pieces); its shape is at most 64
  cells along its longest side; an OBJ's textures (.mtl maps) load after its picture is rendered.
- The frigate under way (src/ship/frigateWorld.js): the world changes place with her only when you
  are aboard (main.js `followShip`; watched from the shore she sails on in her own place, the open
  sea everywhere outside its box, and does not ground on another place's land); under way nothing
  burns or cools on board (a hot spot from a fire arrow or a rocket waits for her berth), and a
  shot's broken voxels are not thrown as debris (only gone from her stash: the hole is there at her
  berth); only another frigate's round shot and arrows and rockets (sim.hitEnemy) find her hull, not
  the other weapons; she yaws hard wearing in a beam sea (the boats tow her head round as a
  stand-in); seen from far off her hull rides high with the keel showing and the frozen hull drawing
  shows dark gaps at ~280 m (not looked into: the browser could not build her place within a capture's
  few minutes on the shared machine); her rigging's lines are now kept 0.75 px wide and faded by their
  coverage (render/frigate.js `linesNoSparkle`), not yet seen in the browser.
- The kraken (sim/kraken.js, render/kraken.js,
  [walk-through-and-creatures.md](engine/walk-through-and-creatures.md#the-kraken)): it does not
  snatch men from a deck or a boat (the splinters of her stove-in sides are what hurts them); the
  masts it breaks and the holes it makes are not drawn (as the sea battle's); its arms pass
  through her masts, yards and rigging, and through each other (only her hull is in their way); a
  ship at her berth is taken off her voxels (getUnderWay) rather than crushed in them; the sea's
  bottom does not stop it (in the open sea's 30 m it lurks "under" the bottom, and drags her to
  30 m); a boat keeps its own drift under the arms' pull (its body has no way of its own); the
  swell lifts the sea's drawing only (boats and ships do not ride it); no ink; its sound (audio/seaVoices.js) is synthesised and not yet heard in a browser;
  one kraken's swell and two on the sea at most.
- Ballistics ([PLAN3 phase BN](plans/PLAN3.md#phase-bn--ballistics-ricochets-penetration-impacts-the-seas-sounds),  [physics-and-sound.md](engine/physics-and-sound.md#bullets-ricochet-penetration-embedding-simballisticsjs-plan3-bn)):  a round through a man is not continued (no over-penetration); the shotgun's pellets fly as one  round; arrows and the tank's shells keep their own models; the soldiers hold fire for a ricochet  towards their own men but do not yet bounce rounds round cover on purpose; a chewed-out block  falls as a broken pane does (no flying debris); the ricochet whine, the strikes and the sea's  voices (the chanty, the fiddle, the pawls, the kraken, the intro's ambience) not yet heard in a  browser (headless captures have no sound).
- The sea battle (src/ship/battle.js, [vehicles.md](engine/vehicles.md#the-sea-battle-srcshipbattlejs-srcshipshipdamagejs-srcshipnationsjs)):
  shot holes and torn sails are not drawn on a ship at sea (a lost mast is: a stump) (her voxels' holes show at
  her berth), nor a ram's stove-in planking; the men down lie in the crew's wounded pose, not as
  ragdolls; the launch stays drawn on her booms while it is in the water (abandoning ship: its
  stand-in bowl is drawn there too); boarders cross by being placed on his deck (no climbing clip),
  fight with the melee's boxing and judo clips holding a cutlass; prisoners stand on the victor's
  deck; no fire from the guns' wads; pirates wear the navy's outfit; a ship runs aground only on her
  own place's voxels (another place's terrain is not under her); a ship fights one enemy (the first her
  lookout saw), no squadrons; the captain does not wait for the roll or aim at the rig (dismasting
  shot); a ship at her berth fights only with her guns (no spring on her cable to turn her); not
  yet seen in the browser, neither the battle nor its tactics (running, abandoning, ramming,
  boarding, pirates, aground, a director's orders: node tests only; no capture, the machine's
  memory and the shared browser).
- The docks and the shipyard (models/docks.js, src/ship/shipyard.js,
  [world-and-places.md](engine/world-and-places.md#the-docks-and-the-shipyard-the-fantasy-world),
  [vehicles.md](engine/vehicles.md#the-shipyard-a-damaged-ship-mended-srcshipshipyardjs),
  [PLAN3 phase BL](plans/PLAN3.md#phase-bl--the-docks-and-the-shipyard)): the quay seen in the
  browser once, but the yard at work and a repair never (node tests only); the shipwrights and
  the captain are the yard's own figures on its ways (straight
  lines between a few points, through one another and through you; not the voxel walkers, not hurt
  by fire or shot); a repair mends her damage state, not her voxels (holes shot in her at her berth
  stay; torn sails and lost masts were never drawn); the captain's talk with the master is events
  and data only (no speech on the screen, the player cannot join it); the brow's and its steps'
  voxels stay in the air when she sails (their drawing goes); her own boat lies in the 2.4 m
  between her side and the quay; one ship in hand at a time; only frigates (open boats have no
  such damage); no order yet that brings a ship in to the quay by herself (a director anchors her
  within 220 m, or warps the Spaniard home); the far stand-in figure shows the apron and the
  coats as colours only; the hull on the stocks never gets further; from the village the docks
  are the frigate's place's stand-in; the place costs ~24 ms a step in node (21 ms before the quay;
  its grid is 1.58 M cells for 0.86 M: the passes over every air cell are what is left of the
  difference).
- The frigate's crew (src/ship/crew.js, render/frigateCrew.js,
  [vehicles.md](engine/vehicles.md#the-frigates-crew-srcshipcrewjs-srcshipcrewclipsjs-renderfrigatecrewjs)):
  - some feet twist in the capstan's gait; the long staves (sponge, rammer, linstock, handspike, the
    bars) are placed between the hands, not parented to a hand bone;
  - the clothes on the bare body (the boatmen, the voyages' seamen, the taverns' keeper and locals
    in the `period` outfit, the shipwrights' aprons, the intro's `gentleman`:
    [people-and-ai.md](engine/people-and-ai.md#their-clothes-seamen-and-villagers-of-the-age)) have
    not been seen in the browser (node tests only); the soldiers of a squad in a boat and you are
    still the soldier's and the firefighter's figure;
  - until the bare body's assets have loaded, those who wear it are drawn as the far crowd's
    low-poly figure; its 'period' outfit (the keeper's apron, waistcoats, skirts and shawls) is a
    few simple pieces over the body, no cloth;
  - the seaman's body is sculpted from the soldier's held-rifle pose: his hands keep the gloves'
    shape (drawn as skin) and his boots stay under the outfit's bare feet or shoes.
- Open boats (src/sim/buoyancy.js): at 20 m/s the hull spray breaks ~80% of crests at full height
  (whitecaps cover ~10% at sea), each dumping 0.5–2 m³ aboard, so a launch lying beam-on goes over in
  13–65 s; the rowBoatHull floor is flat (no deadrise), so water aboard spreads with a wide free surface;
  in the browser the motor launch near the breakwater takes green water within its first seconds.
  In the page the moored launch swamps at wind 20 (5.5 m³ aboard, 65° by 57 s) while node on the same
  drawn ocean keeps it near 19°, and the motor launch rolls to 38° at wind 12 against 23–27° in node: the
  page still differs (hull-spray green water on the view's clock, or the 0.02–0.1 s frame steps).
- Wet wood burns too well: a dry surface burns on a soaked core and the burn rate has no moisture term,
  so test/vehicleBody.test.js's wet-boat check (wet < 0.3 × dry) passes at 0.2995 at yaw 0 (0.28–0.47 turned);
  a boat's 'wet' seal looks for liquid only within a cell or two at a restamp; cars carry no loose contents.
- The full test suite runs about 35–40 min; the tests that fail now and then are listed under
  *Verification* below.

## Performance

Whole steps measured in node with `node scripts/bench.js <scenario> [warm] [steps] [dt]` (see
[Performance and rendering](engine/performance-and-rendering.md#performance-only-what-is-doing-something-is-computed)),
in the last testing pass, on a shared machine under load (other agents' test runs at the same
time): the times swing by up to 2× from run to run, so compare runs made one after the other. The
scenes still too slow to play smoothly:

- **The heat step's whole-grid scans** (`perfThermo`: what woke, the connected air spaces, the
  heat arriving in sleeping air, the rain per column; [engine/performance-and-rendering.md](engine/performance-and-rendering.md#performance-only-what-is-doing-something-is-computed))
  were made cheaper with every field the same to the bit. Pinned to the performance cores, the
  old and new code alternated, the best of 2–4 runs each (ms a step at dt 0.2, the heat step in
  brackets; the machine was loaded and runs swung by up to 2×, so take differences under ~15 % as
  noise: the frigate is mostly its motion step):

  | Scene | Before | After |
  |---|---|---|
  | greatForest | 63.4 (54.6) | 58.6 (45.2) |
  | city | 35.4 (32.1) | 28.6 (25.0) |
  | city2 | 60.5 (61.4) | 38.9 (39.9) |
  | seaSpray | 51.1 (33.5) | 36.7 (23.0) |
  | furnishedHouse | 21.0 (19.3) | 20.4 (18.1) |
  | fantasy | 20.2 (11.6) | 16.8 (10.4) |
  | colossus | 26.4 (26.0) | 19.1 (18.9) |
  | frigate | 18.7 (13.1) | 23.5 (14.2) |

  The physics is unchanged: every field (temperatures, skin, moisture, flags, fuel, the air's
  fields, the oxygen spaces) hashed the same before and after 30–150 steps of the great forest, the
  orchard set alight (76 voxels lit; 4262 burning, 7177 charred, 14 burnt out, peak 1117 °C, the same
  in both), the furnished house, city2, seaSpray, the colossus and the frigate.

  What is left in the great forest's heat step (~45 ms): the air step over the awake cells and its
  sweep of every cell for heat arriving (~14 ms), the check of every air cell and solid for what
  woke (~10 ms: every one each step at 0.2 s steps, the guarantee that a change made from outside
  the step is seen within 0.2 s), labelling the air spaces again every other step (~6 ms: a moving
  body changes faces; an incremental labelling is not done), the rain (~5 ms), the solid passes
  (~7 ms), the snow (~2 ms). The air on the GPU is the next step ([In progress](#in-progress)).
- **The great forest** (`?scenario=greatForest`, `riverPatrol`): 224 ms a step at dt 0.2 (the
  `perf` work measured ~85–135 ms on a quieter machine; ~360 before it), ~59 ms pinned to the
  performance cores after `perfThermo` (above). Its trees no longer come loose at the start.
- **The city** (`?scenario=city`): 89 and 63 ms a step in two runs at dt 0.05, almost all of it the
  world's own step, not the city's life, police or riot (under 1 ms:
  [people-and-ai.md](engine/people-and-ai.md#the-citys-police-and-riots)).
- **Motocross** (`?scenario=motocross`): 64–119 ms a step, the slowest 0.35 s (the 1.5 s spikes, a
  whole-world refresh every 50th step, are gone: the refresh is spread over the steps).
- **The rainy yard** (`rainyYard`): 33 ms a step (rain on solids at rest no longer wakes their
  blocks).
- **The armour range** (`armourRange`): the first shot costs a step of 365–514 ms (the later shots'
  impacts stay under 60 ms: test/armourRange.test.js).
- The frame time on integrated GPUs with the AAA look (render/worldSurface.js, render/post.js): being
  worked on (see *AV* above).
- Scenes to fix while there:
  - the great forest's opening camera sits inside a tree crown;
  - `riverPatrol`'s opening camera faces away from the camp
    ([PLAN3 phase AK](plans/PLAN3.md#phase-ak--river-patrols-in-the-great-forest));
  - the river camp fire's smoke is a large white cloud over the tents.
- While the figures load (render/enemies.js: the low-poly stand-ins, render/crowdFigures.js), a man
  thrown by a throw flies upright (one thrown out of a car is posed from his ragdoll's bones,
  `posePlain`; a seated or climbing man sits or climbs: only the hip-thrown are left).
- The full figures take minutes to come in headless on the loaded workstation (their sculpt's
  results wait for the page's main thread; [people-and-ai.md](engine/people-and-ai.md#while-the-figures-load-the-stand-ins-rendercrowdfiguresjs)):
  a still taken on a fixed time shows the stand-ins. Wait on `window.fire.figures().ready` (the
  capture helper's `FIGS=<s>`). (`opLoading` is reset 5 s after a failed load, and tried again.)
- The stand-ins (render/crowdFigures.js) have no arms that hold anything: a captain's papers float
  at the pose's point beside his stand-in until his full figure is drawn.

## In progress

- Grid solvers (heat, air, smoke, water) on the GPU with WebGPU compute, CPU path kept as fallback.
- Shared general physics: one rigid-body core for vehicles, debris, props and ragdolls.
- Room acoustics: echo and reverb from the size of a space and what is in it.

## Verification

- Tests that fail now and then (random draws or timing under a loaded machine; each passes on its
  own): squad against squad (squadSides "two squads engage"), catacomb guards closing doors
  (fixes), a squad's drawn patrol (patrolDraw), hand-to-hand moves (melee), and the vehicle cost
  budget (vehiclePerf, a wall-clock ratio); the dolphins' pod keeping together (test/dolphins.test.js:
  a dolphin can stray ~55 m from its pod). Seed their random draws and make the timing ones
  measure work, not wall-clock time.
- Look at the recent features in a real browser: poses, sounds, film cameras, sailing, driving,
  the gate, the smithy, the seated drivers and the crash, the riot, the river patrols, the reef
  (its GPU frame time was not measured), the dolphins and the whale, the colossus and the spray,
  the armour range, the crash's ragdoll, the furniture fire, the sea battle and its tactics, a
  shipyard repair, the seamen's and villagers' clothes, the intro movie's beats. Most are covered
  by node tests only.
- Automated screenshot comparisons and frame-time budgets per scene.
- A profiler view in the app (time per solver per step).

## Scale and rendering

- Larger worlds streamed in seamlessly (levels of detail, occlusion culling) instead of separate
  places built on arrival.
- Global illumination, better shadows, temporal anti-aliasing, reflections.
- Volumetric smoke, steam and fog instead of particles.
- Authored physically based art: the world has procedural PBR materials over smooth surfaces
  (render/pbr.js, render/worldSurface.js, PLAN3 AU); scanned textures and authored models are not
  in yet (see *AV* above).

## Animation

- Motion-captured clips and smooth blending between motions.
- Full-body inverse kinematics: feet on uneven ground, hands on grips and oars (a driver's hands
  on the steering wheel are done: operator/rig.js `wheelHands`; the frigate's crew's hands and feet
  on ropes, bars, rungs and footropes too: `setIKPose`).
- Facial animation. (Ragdolls are done: the dead, the thrown, a climber's fall; physics/ragdoll.js.)

## Audio

- Recorded samples next to the synthesised sounds (there is no sample loader yet; the sea's voices,
  the chanty, the fiddle and the intro's ambience are synthesised: audio/seaVoices.js).
- Sound muffled through walls and doors (occlusion), mixing groups, a better 3D positioning model.

## AI and tools

- A general navigation mesh for walkers and vehicles.
- A behaviour-tree editor and a debug view of AI decisions.
- Asset browser, visual scripting, scene version history, full undo.

## Game layer

- Save and load a game in progress.
- Gamepad support.
- Pause, settings and loading menus.
- Multiplayer.
- Localisation and accessibility options.
- The film recorder's download on the shared page (the page needs the downloads capability).

## Platforms

- Mobile tuning; consoles are out of reach for a browser app.

## Vehicles on the shared physics engine: what is left

- Boats and the helicopter are still carried by their own models (velocity tracking); the
  HullBuoyancy / RotorForce force generators are unused by them. Jets (walk/flight.js) are not
  bodies in the shared world.
- People are bodies only for the cars (near a moving car, this frame); a helicopter or a boat
  does not meet them.
- A helicopter's step costs ~1.5–2× its old model's (~0.2 ms more per simulated second: the
  carried body's bookkeeping; the old model is tiny); cars and boats are at or under 1.3×.

## Known limits of features already built

- X-ray / echo vision draws the anatomy's simple pose per stance (standing, crouched, lying): the
  arms hang at the sides even when the figure holds its rifle up. Drive it from the figure's
  animated bones instead.

- Blue and red soldiers look the same; you can shoot blue soldiers.
- The smith follows a fixed routine and cannot be hurt by fire.
- Cars: no gearbox creep at idle; collisions treat the body as a box; hitting the player gives a
  fixed hit; enemies lose sight of you while you drive or row.
- Ruts are flat marks (except in snow) and are not saved with the scene; ice never breaks under a car.
- Boats cannot run up a beach; the wake does not move the water surface.
- Film cameras: one track only; a dissolve needs touching clips; framing ignores roll.
- The gate: sentries walk straight to the barrier; no driver gets out to open an unmanned gate;
  ordinary doors are not managed gates.
- Intel board (ai/intel.js): drones (squad.intel) report a point, not a hostile, and are not on the board yet; the command post's monitor wall (render-to-texture from each headcam) and its orders to linked teams are not built.
- Climbing (ai/climbAI.js): the squad's strategies do not yet seek the top of a rock (high ground, a flank up a cliff); a man takes a climb only when a route he is given ends up there. Hold extraction (models/climbRock.js) takes ~2.7 s per 4×6 m face on the main thread: move it to a worker.
- Furniture as bodies (sim/furniture.js, PLAN2 K): water from a hose, an extinguisher or a
  sprinkler does not wet a part (a burning piece goes out only for want of oxygen); a plastic part
  does not melt; the AI walks through furniture (a man walking calmly only brushes what stands on the
  floor), it does not path round it; a piece's fire reads the air at up to three points a part (a
  long sofa's base burns as three); after a blast ~60 awake bodies cost the rigid world 10–40 ms a
  step for a few seconds; a city resident takes the nearest free seat or bed within ~3 m of the spot
  his room gives him (it may be in the next room through a wall).
- Furniture fire (sim/furniture.js, PLAN3 AR): in the furnished house's big open living room no
  hot layer forms (~65 °C under the ceiling with the sofa at ~1.4 MW: the air model mixes the room
  top to bottom), so the spread there is by the flames' radiation alone and there is no flashover;
  in a closed room the layer does form (~600 °C).
- The armour range (sim/tankGun.js, PLAN3 AP): the bunker comes down only in part (what is within
  1.6 m of an intact foot voxel stands; HE breaks at most five voxels a round); the first shot
  costs a step of 365–514 ms; the lay ignores drag (fine at 70 m, not at long range); the tracer is
  a straight line drawn once the round has struck; a crewed tank lays on targets but does not fire;
  the voxel turret and barrel do not turn (only the drawn mesh does).
- Magic (ai/magic.js): the squad AI does not cast yet (a magician fights with his staff); no cast clips or spell effects drawn (a fire bolt is seen only by the fire it lights); telekinesis on people (its skill node) is not built.
