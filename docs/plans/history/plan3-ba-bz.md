# Plan 3, phases BA–BZ (history)

*History: this is part of [Plan 3](../PLAN3.md), split by phase group; the index of all phases is in [the history](README.md).*
*Before: [Plan 3, phases M–AZ](plan3-m-az.md). After: [Plan 3, phases CA–CZ](plan3-ca-cz.md).*

## Phase BA — the guns

**Status: Done.** src/vehicles/ship/cannon.js (the drill in order, each step refused with its reason out of
order; the shot at 480 m/s with drag by its Mach number, splashes and ricochets on the sea, solid
shot through the voxels; the recoil against the breeching; the reaction on the ship).
test/frigateGuns.test.js. Described in
[Vehicles: the frigate under sail](../../engine/vehicles/frigate.md#under-sail-her-simulation-srcvehiclesshipfrigatesimjs).

- **A broadside of 13** rocks her ~0.5°; first graze ~330 m fired level, 1 550 m at 5°.
- **Drawn at range**: the splashes as columns of water wherever the spray is drawn (900 m), a few
  big parcels far off (sim/waveSpray.js `emitColumn`); the muzzle flash a glare of additive points
  never under 5 px (render/frigateSail.js `makeGlare`). test/frigateFx.test.js.
- What's left: nothing of its own.

## Phase BB — the frigate's crew

**Status: Done.** src/ai/crews/crew.js (`Crew`: fifty men walking their ways and aloft, set to work by
`crew.order`: sails set and furled by topmen and gangs, braced, the anchor let go and weighed at the
capstan, the gun crews' drill, the routine, idle duties), src/ai/crews/crewClips.js (their clips as
custom clips in the group Ship), render/frigateCrew.js (full figures in the `sailor` outfit near, the
instanced crowd figure farther; their IK poses on what they work), ui/frigateOrders.js (the orders
panel, `\`). test/frigateCrew.test.js. Described in
[Vehicles: the frigate's crew](../../engine/vehicles/ship-crew-and-voyages.md#the-frigates-crew).

- **Nothing moves unless the men are at it**: a sail sets as fast as they haul, the capstan turns as
  fast as they push.
- **Cost**: ~0.02–0.05 ms a step for 50–60 men in node.
- **The seaman's body** (operator/rig.js `loadSailorAssets`: the sculpt without the soldier's
  shemagh, ear defenders and glasses; render/crowdFigures.js `sailorFigureGeometry` the far
  stand-in in shirt, breeches and cap): done. The same body for the boats' boatmen, the voyages'
  crews and the taverns' people (render/bareFigure.js; [People and AI: their
  clothes](../../engine/people/city-and-crowds.md#seamens-and-villagers-clothes)), not yet
  seen in the browser.
- **On her heeling deck** (2026-11-30): the men standing, working and walking upright to the world,
  their free feet put on the sloping deck by the IK (operator/rig.js `groundFeet`: within 3 cm heeled
  15–20°, not sliding); the palms, not the wrists, on what they hold, the staves laid through both
  palms (render/frigateCrew.js `staffInHands`). test/frigateCrewFeet.test.js.
- What's left ([docs/TODO.md](../../engine/vehicles.md#known-limits)): no chanty or fiddle sound (the
  pawls are heard); some feet twist in the capstan gait; the far stand-ins square to her deck; the
  seaman's hands keep the gloves' shape; the feet and staves not yet seen in the browser.

## Phase BC — the sailing master

**Status: Done.** src/ai/commanders/sailingMaster.js (`Pilot`: riding, weigh, makeSail, cast, sail by marks
wearing round, home, round up, anchored), src/vehicles/ship/frigateWorld.js (`sailDemo`: under way, a turn
round two marks across the wind, anchored downwind, warped home). test/frigatePilot.test.js,
test/frigateWorld.test.js. Described in
[Vehicles: the frigate under sail](../../engine/vehicles/frigate.md#under-sail-her-simulation-srcvehiclesshipfrigatesimjs).

- **A turn round the bay** in 9 m/s: ~32 minutes of the world's time, anchored ~800 m downwind,
  warped home.
- **His orders through the crew** (`crewHands`: let go, weigh, make sail, brace, furl acted out by the
  men; the sails move only while they haul); `=` in the ship's orders panel starts his turn (again:
  home); a new course under way (`goTo`, `steerFor`). test/frigatePilot.test.js,
  test/frigateWorld.test.js.
- **Wearing in a beam sea** without her boats towing her round (src/physics/floating/hullDynamics.js: her
  pitching damped about the world's level athwartships axis and her angles stepped by the Euler
  kinematics; she had hung in the wind up to ~80 s, now under ~20 s). test/frigatePilot.test.js.
- What's left: with the crew the turn is slower to start (the capstan, the sails made by the men:
  under sail ~5 minutes after the order, against 1 with the controls driven directly).
- **The frigate under way, done since**: her bed off her place's grid is the world of places' land
  (`landBed`, `landRock`: she touches and strikes another place's coast); a fire aboard burns and
  cools on her stashed voxels (`stepStashFire`, a heater over it in the world she is in); a shot's
  broken voxels are thrown as debris; rifles, tank rounds and bursts find her hull
  (`shipShot`, `shipRay`/`shipRound`, `shipBlast`). test/frigateUnderWay.test.js. Left: the
  fire aboard is not drawn on her hull under way (its smoke and heat are); the far hull drawing (see
  [docs/TODO.md](../../engine/vehicles.md#known-limits)).

## Phase BD — the railway: trains between the Port city and Eastgate

**Status: Done.** src/world/transport/rail/plan.js and line.js (the line as tracks per place, stations, signals, the
level crossing, crossovers), models/rail.js, render/rail.js, render/railTrain.js,
src/vehicles/train/trainData.js (the EMU and its colliders), sim/walkBodies.js (walk bodies), src/portCity.js
(the places `railway` and `city2`, Eastgate; `?scenario=railway`, `?scenario=eastgate`);
src/world/transport/rail/route.js, dynamics.js, timetable.js, trains.js (routes, the EMU's traction and the automatic
driver, fixed-block signals, the crossing's barriers and the lane's cars, the clock-face timetable,
the boards), riders.js (doors, travellers and the cities' commuters boarding and riding), aboard.js,
render/trains.js, player/trainRide.js (you aboard, at the controls, into the next place with the
train). test/railway.test.js, test/railTrains.test.js, test/railRiders.test.js. Described in
[The world: the railway](../../engine/world/port-city.md#the-railway-the-port-city-to-eastgate) and
[Vehicles: the railway](../../engine/vehicles/rail.md#the-railway-trains-between-the-port-city-and-eastgate).

- **Every 15 minutes both ways**: 79.5 s from platform to platform, stopped 1 cm short of the mark.
- **Cost**: the service ~22–35 µs a step; the railway place ~28 ms a step, Eastgate ~100 ms (its life).
- What's left: nothing listed in docs/TODO.md; the residents still do not ride the buses (phase AH).

## Phase BE — the waves on the boats: hull spray

**Status: Done.** sim/hullSpray.js (each boat's own waterline, the crests against its sides, the
impact and run-up, spray, green water over the gunwale onto the people aboard, the blows on the
hull; its bow's sheet under way, slamming, the wake, the oars' splashes; a man in the surf, the
debris afloat; the frigate's hull through it too), drawn by render/waveSpray.js; the `seaSpray`
scene's boats. test/hullSpray.test.js. Described in
[On what floats](../../engine/weather/waves-and-spray.md#on-what-floats-boats-a-man-in-the-surf-the-debris).

- **Calm, nothing**; lying to in a rising wind, more and harder blows; under way the bow's sheet.
- **Cost**: eight boats in a 16 m/s storm ~0.2–1 ms a step, their spray ~0.4–4.7 ms a frame.
- What's left: at 20 m/s ~80 % of the crests break on a boat at full height, each 0.5–2 m³ aboard
  (phase BF's open boats).

## Phase BF — open boats afloat: stability, the water aboard, buoyancy tanks

**Status: Done.** sim/buoyancy.js (the righting arm from the hull's real shape at its few layers of
cells; the water aboard lying where it would with its free surface, sloshing after it; over the
gunwale both ways; buoyancy tanks along the sides and in the ends, `flotation`; damping on the hull's
motion through the water, `rollDrag`; the wind's heeling arm). test/boatStability.test.js. Described
in [Floating: Archimedes](../../engine/physics/floating.md#floating-archimedes-boats-the-carrier).

- **A 6 m launch** lies out a 14 m/s sea beam on with 300 l in it; swamped it floats on its tanks; in
  a breaking 20 m/s gale head to the sea it rides it out.
- **Her people in a seaway** (2026-11-30, sim/boatSeaway.js): her head (or stern, under power) kept to
  the seas, a sea anchor streamed lying to, the others bracing and bailing; over past 1.3 rad noted and
  heard. Lying ahull beam on in the 20 m/s gale she goes over; with her crew at it she rides it out.
  test/boatStability.test.js.
- What's left ([docs/TODO.md](../../engine/vehicles.md#known-limits)): a rowed launch makes no way against a
  20 m/s gale; bailing and the sea anchor are not drawn; the rowBoatHull's floor is flat (no deadrise), so the water aboard spreads
  with a wide free surface; in the browser the motor launch near the breakwater takes green water
  within its first seconds.

## Phase BG — the Rig's animation editor

**Status: Done.** operator/animAdjust.js (adjustment sets: timing, ease, blends, bone amplitude and
keyed rotations, the root, IK ends, the foot lock; compiled once, laid over the mixer each frame by
`AdjustLayer`), editor/animEditor.js (`mountAnimEditor`), rig/overlays.js (`openAnimEditor`),
rig/animGhost.js, ai/agents.js (an agent's `anim`, the archetypes' sets), render/enemies.js
(`adjustFigure`). test/animAdjust.test.js, test/animEditor.test.js. Described in
[The editor: agents and squads](../../engine/editor/rig.md) (*The
animation editor*).

- **✏️ Edit on a clip**, the figure live beside it; saved for him or for his archetype; played so in
  the world. Under 1 ms a frame for a figure (the test's bound).
- What's left: motion-captured clips; full-body IK on uneven ground
  ([AAA-23](AAA-plan.md#8-backlog-absorbed-from-the-todo)).

## Phase BH — custom animations in the skill tree

**Status: Done.** ai/customAnims.js and ai/customReg.js (clips of one's own: from blank, a duplicate
or a recording; keys, root motion, keyed IK, events, needs; the library in the browser, export and
import; `installCustom` into the animations, the skill tree and the weapons' rules),
editor/clipEditor.js (`mountNewClip`, `mountClipEditor`), operator/animAdjust.js (`compileCustom`),
ai/melee.js (a clip with a hit window a melee move). test/customAnims.test.js,
test/clipEditor.test.js. Described in
[The editor: agents and squads](../../engine/editor/rig.md) (*New
animations*).

- **A node in the skill tree**, in a discipline that is there or a new one; learnt, it is played; a
  hit window makes it a move the fighters pick.
- What's left: the AI has no hook yet to play one as an emote, a signal or a throw; a scene opened
  where the library lacks a clip plays idle for it.

## Phase BI — the sea battle

**Status: Done (node; not yet seen in the browser, nor its part 2).** src/ai/nations.js (the flags: Spain, Great Britain, France, the Dutch Republic;
friends by flag), src/ai/commanders/battle.js (the lookout, quarters, the captain: closing for the weather
gauge and across the bow, broadside to broadside at ~320 m, the guns laid for the range and fired
as they bear, the crews shifted to the engaged side, the chase, breaking off, striking),
src/vehicles/ship/damage.js (round shot on the hull: its soundness, holes and the sea through them, the
pumps, the water's weight; through the rig: sails torn, lines parted, masts shot away; splinters
and the ball among the men: sim/injury.js), models/openSea.js and `?scenario=seaBattle` (two
frigates at sea, a small place), the frigate model's `nation`, `hull` (a ship at sea, no voxels)
and `cruise`; a British frigate cruising in to the Fantasy bay; render/frigate.js (the flags by
nation, hauled down when struck). test/frigateBattle.test.js. Described in
[Vehicles: the sea battle](../../engine/vehicles/sea-battle.md#the-sea-battle).

- **Sighted to struck in ~10 minutes** of the world's time: closing from a mile, engaged at ~320 m,
  the British (seed 2) struck at ~616 s with half her hull's soundness gone.
- **Cost**: two ships in battle 11.5 ms a step in node (4.4 ms the ships), the camera far off.
- **Part 2, tactics** (src/ai/commanders/naval.js): beaten, a weighted choice to run (for the shore or
  broad off before the wind, all sail set), abandon her (her launch filled and rowed off, the rest
  swimming, taken up by the enemy; she founders and goes down: a wreck) or strike; ramming (a
  collision between the hulls: an impulse at the point, both stove in, men thrown down, fouled);
  grapnels and boarding (a melee on his deck with ai/melee.js, cutlasses and pistols; the prize
  taken, a prize crew aboard); per-part damage and `repair(ship, part, amount)` for a shipyard.
  Pirates (black colours, hostile to all, boarding); running aground on rocks and shores (struck,
  holed, held there; `captain.order('wreck', [x, z])`); `flee(from)` any threat, a monster sighted;
  a director's `captain.order(flee | board | ram | abandon | strike | wreck | engage)`.
  test/frigateTactics.test.js.
- **Part 3, drawn and fought closer** (seaVisuals): her damage at sea drawn (render/frigateDamage.js:
  shot holes and a ram's or the kraken's stove-in planking from `damage.marks`, two instanced
  meshes; torn sails with holes cut from the shared sail mesh's index, frayed and flapping; a sail
  shot away hanging in tatters; the launch off her booms, drawn where it floats); the boarders over
  the rails by a jump or along a grapnel's line, fighting with the cutlass (cut, thrust, parry, on
  guard) and the pistol (src/ai/crews/crewClips.js, the Rig's group 'Ship'); the prisoners kneeling and
  sitting in her waist under guard; the fallen as ragdolls on the deck they fell on
  (src/vehicles/core/deckRagdoll.js; laid down at once far from the eye); pirates in their own clothes (the
  'pirate' outfit, src/ai/crews/crew.js `pirateLook`); fires from the guns' wads (src/vehicles/ship/fire.js);
  the captain aiming at the hull or the rig and waiting for the roll; a spring on her cable at
  anchor (and off her berth onto a bower to use it). test/frigateSeaDamage.test.js,
  test/frigateBoarding.test.js, test/frigateGunnery.test.js.
- What's left ([docs/TODO.md](../../engine/vehicles.md#known-limits)): the holes are decals over her side, not
  cut through it; a body stays where it came to rest; the boarders' hands are the clips' (not on the
  real rail or line); the prisoners are put in their places; a fire at sea is her own (no voxels);
  aground only on her own place's voxels; one enemy at a time; **part 3 not yet seen in the browser (node tests only: the captures timed out on the loaded machine; none of the drawing, the clips, the pirates’ clothes or the ragdolls has been looked at)**.

## Phase BJ — the kraken

**Status: Done.** sim/kraken.js (the
animal: a body that swims to where its state wants it, eight arms as position-based chains with
weight, drag and muscle to a goal curve; the wraps' paths on a ship in her frame, the grips, the
pull through the free span onto her hull's body and back on its own; the splashes, the swell and
the boil; the states lurk → stalk → rise → seize → crush → drag → submerge; flinching from shot,
blasts and fire; a small boat), render/kraken.js (the body, the eyes, the arms' mesh from the
simulation's points, the suckers painted and as cups, the wet skin's shader, three levels of
detail), models/kraken.js and `?scenario=kraken`, render/ocean.js `setSwells`.
test/kraken.test.js. Described in
[Creatures: the kraken](../../engine/creatures/sea-creatures.md#the-kraken).

- **A frigate taken in about a minute** (measured after the last tuning: the arms keeping a ship's
  pace, 0.55 MN on a mast): surfaced beside her ~20 s after it sets out, seized ~8 s later (seven
  arms holding within ~2 s), her masts going 6, 11 and 16 s after it seized her, her rail 6 m under
  ~33 s after it seized her, on the bottom ~10 s later, the kraken gone down ~3 s after that; at
  night in the gale (`krakenStorm`, the ship making 4–5 m/s) the same within a second.
- **With battle tactics** (phase BI part 2): sighted through `world.seaMonsters` (its contact live
  while anything of it shows), fled from by `flee`; her flooding, foundering, going down and wreck
  are shipDamage's own (the kraken holes her with `hullStruck`, breaks her masts with `rigStruck`
  and pulls on her hull's body); foundering in its arms her crew `abandonShip`.
- **Cost**: its step ~0.2–0.4 ms at 1/60 s with all eight arms at work (~0.9–1.6 ms for a step of
  0.2 s, cut into six); the kraken scenes' whole step ~6–8 ms in node; drawn near ~88,000 triangles
  in 4 calls, mid ~9,800 in 3, far ~4,000 in 3.
- **Part 2** (seaVisuals): its arms kept out of her masts, yards and shrouds (capsules) and out of
  each other; the bottom under it (it lurks on the open sea's 30 m bottom, not under it); a rowing
  boat pulled for real (its own way and turn); ships and boats riding its swell (sim/swells.js); a man
  snatched from her deck or her boats (a ragdoll held at its arm's tip, lifted, dragged under); its
  ink when it flees (a slick and a cloud, render/kraken.js); its roar (the sound's 'roar' event); the
  holes it stoves in and the masts it breaks drawn (render/frigateDamage.js, setMastLost).
  test/krakenPrey.test.js.
- What's left ([docs/TODO.md](../../engine/walk-through-and-creatures.md#known-limits)): a ship at her berth is taken off her
  voxels rather than crushed in them; a man is held at the arm's tip (not in its coils); a few
  capsules for her rig (not every line); its voice is the dragon's roar (its own left to the ship
  sounds); under the surface it is hidden by the sea's own colour until it is nearly through. Seen in the browser by day and
  at night in the gale (`?scenario=kraken`, `?scenario=krakenStorm`).

## Phase BK — voyages: boats from harbour to harbour, their crews ashore

**Status: Done (first pass).** src/world/transport/sea/route.js (routes: stops, the legs planned by sea, the
marks to steer for), src/world/transport/sea/voyages.js (the service: the boats under way, made fast, the crew
landing and boarding; on stage in the place that runs, arithmetic elsewhere), src/world/transport/sea/ashore.js
(the crew ashore: camp or tavern, threats), src/world/transport/sea/spots.js, models/voyage.js (the `voyage`,
`campSite` and `tavern` models), render/voyages.js (boats out of the place, camp gear), the clips in
operator/rig.js (eatSit, drinkSit, talkSit, drinkBar, talk, wipeBar, sitGround, eatGround,
warmHands, kneelWork), src/fantasyWorld.js (VOYAGES, HARBOURS; The Anchor in the village, camp sites
on the island's south beach and the colossus's point). test/voyages.test.js. Described in
[People and AI](../../engine/people/city-and-crowds.md#voyages-crews-ashore) and
[Vehicles](../../engine/vehicles/ship-crew-and-voyages.md#boats-on-voyages-srcworldtransportseavoyagesjs).

- **Voyages**: a route of stops (a landing stage, a beach, a pier; where the boat lies, where it is
  made fast, where its crew steps ashore, how long they stay, camp or tavern); each leg planned
  round the land by A* over the water's depth (the land function of a world of places, or the
  voxels of a scene of its own), pulled tight, kept off what is in the way (the frigate at anchor).
  The boat (rowing, motor, sailing, canoe) is a real float on stage: its helmsman steers for each
  mark, backs off a beach, is made fast and held by its lines at the next stop.
- **Done since** (test/voyages.test.js): the boats have voxels of their own on stage (they burn,
  round shot and blasts break them; what was lost kept off stage); a second house, the island's
  restaurant (The Gull's Rest); the crew climb out and in with clips (`mantle`, `vaultStep`,
  `dropDown`); mugs and plates in their hands (render/enemies.js `drawHandProps`); their talk ashore
  a conversation of the dialogue system, heard in the dialogue box standing by; sailing dinghies off
  stage go by the wind (`offStageSpeed`); a boat whose berth is taken lies off; the British frigate
  anchors off Colossus point and sends her boat ashore with a party (src/world/transport/sea/ships.js
  `anchorStop`).
- **Crews ashore**: landing (a step up onto the stage, over the bow into the shallows); camp (the
  tent, wood gathered, the fire lit in the pit as real fire, the bedrolls, the meal, sleep at night;
  doused until nothing in the pit burns before they leave) or the tavern (the bar and its keeper,
  the tables, eating, drinking, talking with the locals); back, aboard, away. Threats (heat, flames,
  a blast or a fight within earshot, the dragon awake and close) cut the stay short.
- **Level of detail**: one service for a world of places, attached to the place that runs; out of
  it the boat goes on as arithmetic along its leg and is drawn there, the stay ashore a clock; into
  the place's box it is put on the water and its crew in it.
- **The frigates on routes** (src/world/transport/sea/ships.js, `scene.shipRoutes`): each leg planned for her
  draft and given to her sailing master (`goTo`); the British cruiser goes round the isle by four
  marks; `pilotLeg(route, k)` a leg as a Pilot's `{ route, anchorAt }`, `nextWaypoint` the mark to
  steer for.
- **Dressed for the age** (src/world/services/dress.js `seamanOutfit`, src/world/transport/sea/ashore.js `PERIOD`,
  render/bareFigure.js): the crews and the boatmen in a seaman's clothes, the tavern's keeper and
  locals in the `period` outfit, all on the seaman's bare body with none of the soldier's kit
  (test/voyages.test.js *dressed for the age*); not yet seen in the browser.
- **Answering the crews** (branch crowdsVoyages; src/story/crewTalk.js, test/voyageTalk.test.js):
  E by a crewman ashore or in his boat at a stop (or *Speak to them* while you overhear them): a
  conversation of the dialogue system made from the voyage's state; questions (where bound, when
  they sail, news), the skipper's orders (sail now, stay longer, wait, cast off), provisions bought,
  your passage to the next stop (the boat waits till you are in it); a reply's `crew` order reaches
  the voyage through the story runner's `crewReply` hook, so a Story's own conversation with a crew
  carries the same orders.
- What's left: the passage holds the boat for you but you board it yourself (E at the boat; you may
  take the oars if you are in before the crew); no talk while you ride in it (E there steps ashore);
  the Conversation editor has no field for a reply's `crew` order (set in the story's JSON); a boat's voxels
  within 3 m of a place's edge are left out (a float holed by its hull's shape there); the crews walk
  round a boat run up on the beach (its voxels are solid), so a camp's stay runs a little longer; the
  mugs and plates are drawn at the stand-in's hands for the clip when the full figures have not loaded
  (not seen with the full figures yet); none of it seen in the browser (node tests only:
  test/voyages.test.js).

## Phase BL — the docks and the shipyard

**Status: Done (node); seen in the browser once (the quay at sunset: her hull alongside, the brow, the captain at its foot, the crane, casks and cases); the yard and a repair in progress not yet captured (the machine's memory).** The request: *"When a damaged ship enters the
docks, the captain will leave the ship to get builders at the shipyard to come and fix the ship."*
And for a film's opening, the frigate at a proper dock of a harbour town, her captain on the quay
with his papers.

- **The docks** (tools/authoring/lands/dragonIsle.js `DOCKS`, models/docks.js, render/docks.js): a stone quay
  51 × 15 m built out over the shoal north of the frigate's berth (the land's own ground: level,
  upright sides, flagged apron, a sawpit sunk in the yard), a causeway and a gravel road from the
  village square down to it, signposts both ways; the frigate's place moved and widened to hold it
  (origin z 84 → 70, 53 × 15 × 31 m). On the quay: bollards, fenders, boat steps, lanterns, sheers,
  a crane, the harbour office; a brow of voxels from the quay over her rail at the entry port and
  down to her gangway. The yard: a slip with a hull in frame on the stocks in its scaffolding, the
  sawpit, timber stacks, the steam box, pitch pots, a rope walk, a workshop, a forge. One batched
  model in the AAA look: 28 draw calls, ~28 000 triangles.
- **The shipyard** (src/world/transport/sea/shipyard.js, render/shipyardDrawing.js): a master shipwright and
  eight shipwrights in leather aprons at their work in the yard (adze, mallet and caulking iron,
  the pit saw, the plane, the tar brush); a ship's captain (coat, cocked hat, papers) on the quay.
  A damaged ship lying at the quay (or still within 220 m: the yard's launch) is taken in hand by
  itself, or by `sim.world.shipyard.repair(ship)`: the captain goes ashore to the master, they
  talk, the gang comes with tools, planks, canvas and the cart, and works where she is hurt:
  stages over the side at the shot holes, the pumps, the sheers and a new mast, canvas sent up,
  lines spliced, seams caulked and payed: each calling `repair(ship, part, amount)` as the men get
  on, until `damageState` is sound; then they go back and the captain goes aboard.
- **Cost**: the yard 0.05 ms a step at rest, 0.1–0.15 ms in a repair; the place's step in node
  ~24 ms (21 ms before; 31 ms as first built: 1.58 M cells for 0.86 M. Brought back by hollowing
  her hold's fill to a 0.75 m shell (211 000 → 136 000 solids), a table for each voxel's block in
  the pass that lists the awake solids, the gas pass's fields in locals; scripts/bench.js with a
  camera in the place).
- test/shipyard.test.js (six tests: the ground and the road; the model's batching; the whole
  repair in a bare sea; an undamaged ship; the launch and a director's order; in the Fantasy world).
  Described in [The world: the docks](../../engine/world/fantasy-world.md#the-docks-and-the-shipyard)
  and [Vehicles: the shipyard](../../engine/vehicles/ship-crew-and-voyages.md#the-shipyard-a-damaged-ship-mended).
- **Done since** (test/shipyard.test.js): the men give way to each other and to you (`giveWay`); a
  repair puts her shot-away voxels back as built (`F.pattern`, `refillHoles`); the captain's talk
  with the master in the dialogue box when you stand by (src/story/yardTalk.js); the brow's voxels
  taken up when she sails and put back at the berth (`rigBrow`); her own boat out of the gap (on her
  booms alongside); an order brings a ship in to the quay by herself (`yard.bringIn`, `toQuay`:
  sailed to the anchorage, anchored, warped in); the hull on the stocks gets on (planked, launched,
  a new keel framed: `stepBuild`, its voxels and drawing with it).
- What's left ([docs/TODO.md](../../engine/world-and-places.md#known-limits)): the yard at work, a repair and the hull
  on the stocks getting on not seen in the browser (the quay was, once); the men are not the voxel
  walkers (they give way, no A* over the voxels; not hurt by fire or shot); a part of her hull's
  drawing gone with its voxels is not drawn again when they are put back; you cannot answer in the
  talk; one ship in hand at a time; only frigates; the docks are not drawn from the village
  (another place).

## Phase BM — the intro movie

**Status: Done (node); not yet seen in the browser (the machine's memory: ~0.45 GB free while the
other agents ran).** The request: *"Wire everything together in a showcase movie which places a
camera at the docks facing the fregat at a beautiful sunny day around sunset. The player, a normal
middle-aged man of that time, is coming from the city to the docks asking the captain who stands at
the boat with his papers in hand if he can board the ship. He is allowed to go onto it together with
several others. The camera is following the boat. They take off, during the night the sea is getting
wilder because storm is coming. And another ship, pirates, are on the horizon they come closer and
want to board the ship so the battle starts. Before the other ship can enter, ours is leaving the
area because the captain saw a big monster (the kraken) coming at the surface. While fleeing they see
the kraken putting its tentacles around the other ship and dragging it into the ocean. As the ship
moves on, heavily damaged, it crashes into a rock formation at an island. And you wake up the other
day with better weather. And then the game starts."*

- **`?scenario=intro`** (src/intro/introScene.js): the Fantasy world, with **Wreck Point** added (a
  small rocky islet out at sea south-west of the isle: tools/authoring/lands/wreckCoast.js, a beach, a headland, a
  reef of rock stacks with a ledge 1.5 m under the sea) and the British cruiser taken out of the
  frigate's place. Also the Movie panel's **▶ Play intro**, the showcase card, `&beat=` to
  start at a beat and `&beatAt=` that far into it (stills).
- **The film** (src/intro/introScript.js; played by src/intro/introMovie.js `IntroDirector`), seven
  beats:
  - the docks at sunset (the shipyard's quay, its captain at the brow with his papers; seven lines
    in the dialogue box; five passengers up the brow);
  - she sails (the crew's `setAll`, a Pilot out of the bay; crane, chase, orbit);
  - night and the storm (a time-lapse of the sky's clock, the wind, rain and lightning);
  - the pirates (sighted, then on the beam: four broadsides, then alongside: `captain.order('board')`,
    the grapnels);
  - the kraken (risen beyond the pirate, `approach: 'surface'`; the lines cut, `captain.order('flee')`;
    it seizes her and drags her under);
  - the wreck (battered, `captain.order('wreck', reef)`, the keel on the ledge, the men thrown, black);
  - the morning (you wake on the beach; control handed over: the walk-through in civilian dress).
  Scripted orders at set times, the passengers world agents walked along spots in the place's frame
  or the ship's; seeded headless: the same film each time. Esc or ▸▸ Skip: straight to the beach.
- **Engine additions**: the cinema director's `playScript` (a film whose script gives the camera,
  lens, look and fade each frame); `sim.thermoHold` (src/sim/simulation.js: the place's heat and air
  held while the film plays far off its grid or where nothing burns); `F.clothOff`
  (src/vehicles/ship/frigateWorld.js: a ship's sails flat panels near the camera); the `gentleman` outfit
  (operator/rig.js: a coat to the knee, a waistcoat, a stock, breeches, stockings, buckled shoes, a
  tricorne or a round hat); tools/authoring/lands/wreckCoast.js (with a ground `shell`: a cheap place); main.js
  keeps the camera's nearness from switching places while a film plays.
- **Cost** (node, ms a step, all in): docks 30–34, departure 24, night 5–8, pirates 8–9, kraken 7–11,
  wreck 5–10, morning 5–11; the film (~5½ min) runs in ~25 s.
- test/introMovie.test.js (five tests): the scenario and the reef; the film runs to its end without an
  exception or a NaN (the ships, the cast, every camera); each beat's key event in order (the dialogue,
  aboard, under way, the storm at its height, the pirates engaged, a broadside, the grapnels, the
  kraken surfaced, our flight, the pirate seized and dragged under, aground on the reef, the morning,
  control); the costs; the skip lands at the start of the game.
- Described in [The editor: the intro movie](../../engine/editor/films.md#the-intro-movie).
- What's left ([docs/TODO.md](../../engine/editor-and-tools.md#known-limits)): see it in the browser (none of its
  beats has been) and adjust the shots; no sound or voices of its own; the passengers walk straight lines; the cuts hide the
  warping off the quay and the closing of the range; Wreck Point stands apart from the isle.

## Phase BN — ballistics: ricochets, penetration, impacts; the sea's sounds

**Status: Done (node); the range seen in the browser (headless GPU stills: sparks off steel, dust
off concrete, splinters off wood); sound not heard (headless).** The request: *"implement gun
bullets can also bounce back (eg. gun shooting on concrete vs metal, not only deforming or breaking
but also sparkles)"*, with the sounds left open in docs/TODO.md (the intro's, the frigate crew's,
the kraken's).

- **The model** (src/sim/ballistics.js): a round meeting a stuff glances off, goes through or stops
  in it, by a critical grazing angle per stuff (scaled with speed), the energy it spends per metre,
  and what a ricochet keeps (speed, angle, a scatter cone, tumbling); glass breaks and lets it on;
  water skips a flat round. Steel, metal, concrete, stone, brick, wood, glass, earth, sand, water,
  flesh, soft.
- **Live rounds on** (src/sim/wounds.js): a ricochet and a round out of the back of a wall fly on
  (`shoot` from the face, up to three surfaces) and hit whoever is there, the shooter's own side
  included, by what they have left; `raySolid` is now a voxel DDA (the true face), and the face's
  normal a plane fitted to the struck object's voxels (a turned plate is not a staircase to a round).
  The energy given up chips the voxels (`w.crack`): ~15 rifle rounds break a concrete block out.
- **What flies out** (src/render/impactFx.js): sparks, a bright spot, dust, chips, splinters,
  dirt, a water column, glass; one pool, two draw calls.
- **Sound**: a ricochet's Doppler whine; strikes by stuff (steel pings and clangs, concrete cracks,
  wood thuds, water plops). The sea's voices (src/audio/seaVoices.js): the intro movie's ambience
  per beat, its guns, the kraken and a voice's babble under each line (src/audio/introSound.js);
  the capstan's pawls, the chanty and the fiddle aboard; the kraken's roar, groan, shriek and the
  timbers it cracks in the walk-through.
- **The AI**: a ricochet past a man is a round at him (he takes cover); a soldier holds his fire
  when his round would glance off towards his own men (`ricochetRisk`).
- **`?scenario=ricochet`** (models/rangeTarget.js, models/gunRest.js, sim/gunRest.js) and its
  showcase card.
- **Cost** (node): 0.14–0.5 ms a shot with its continuations; ~5,000 particles stepped and written in
  0.65–2.6 ms a frame (the machine shared).
- test/ballistics.test.js (ten tests: ricochet / embed / penetrate by stuff and angle, the smooth
  edge of θc, a ricochet hitting a man and you, sparks off steel and none off wood, the board and the
  sandbags, the glass, a block chewed out, the range firing, no NaN, the cost, the whine's Doppler and
  the strikes' sounds, the soldiers' fire discipline); test/seaSound.test.js (the intro's ambience,
  events and voices; the chanty, the pawls, the kraken).
- Described in [physics-and-sound.md](../../engine/physics/ballistics-and-blasts.md#bullets-ricochet-penetration-embedding-simballisticsjs).
- What's left ([docs/TODO.md](../../engine/physics-and-sound.md#known-limits)): rounds through people (over-penetration) are not
  continued; the shotgun's pellets are one round; the arrows and the tank's shells keep their own
  models (sim/tankGun.js); soldiers do not yet aim a ricochet round cover on purpose; the sounds
  not heard in a browser; recorded samples.

## Phase BO — the forests' creatures: a giant spider, monkeys, songbirds

**Status: Done.** "In the fantasy scene a giant spider lives in the forest, and live in the
forests monkeys and birds as well." sim/giantSpider.js (the spider: a body framed on what it
stands on — the ground, a trunk, its web, its dragline, the air — eight legs stepping by inverse
kinematics in an alternating gait; its lair web between two trunks with its prey wrapped in it;
lurk → rush / stalk / ambush → drop or pounce → bite (venom) → wrap → drag to its web; flees fire,
torches and shots past its nerve; shot dead it falls and curls up; it takes you, soldiers, animals
and monkeys), render/giantSpider.js (a hairy shelled body, rigid instanced leg segments with
spines and bands, glossy eyes, chelicerae and fangs, the web as silk ribbons lit as fibres with
dew and a stabilimentum, cocoons, its dragline; LOD), sim/monkeys.js (troops through a canopy
graph of the trees: climb, walk, leap, swing; sit, eat, groom, call; down to the ground; alarm up
the trees; a curious young one), render/monkeys.js (a troop as one skinned mesh with fur shells),
songbirds (models/animal.js `songbird`: robin, great tit, chaffinch; their song in
sim/forestLife.js), audio/forestSounds.js. Placed in the fog valley's forest (the spider, macaques,
songbirds) and the great forest (capuchins, langurs, songbirds); `?scenario=spiderForest`.
test/forestCreatures.test.js. Described in
[Creatures: the forests' creatures](../../engine/creatures/land-animals.md#the-forests-creatures-the-giant-spider-monkeys-songbirds).

- What's left ([docs/TODO.md](../../engine/walk-through-and-creatures.md#known-limits)): the monkeys steal nothing (you carry
  no small items to take); the spider walks straight over the ground (no path round rocks or
  walls), its legs do not feel branches (only the ground, the trunk it is on and its web), and it
  does not leap from tree to tree; the web's threads do not catch arrows or burn; a cocoon is not
  cut open; the bird and monkey sounds are synthesised, simple.

## Phase BP — the forest floor: mushrooms, grass, wildflowers, and webs in the trees

**Status: Done (node); not yet seen in the browser (the GPU tabs timed out on the loaded machine).** The request: *"The ground can
have mushrooms and/or grass and/or flowers as vegetation. Within trees, the forest, spiderwebs can be
seen from close up."*

- **Ground cover as vegetation** (models/vegetation.js; any area, patch or the Terrain mode's 🌲
  Plant brush): `mushrooms` (clusters a m², a kind or `mixed`), `grassTufts`, `flowers` with
  `flowerColor: 'wildflowers'`, `deadWood` (model `deadWood`: fallen logs and stumps), `webs`,
  `ecology`. Placed once the scene is built by sim/groundCover.js: mushrooms in the damp shade under
  the crowns, on and by the dead wood (honey fungus, brackets), fly agaric and porcini under conifers,
  chanterelles under broadleaves, fairy rings in the open; flowers in the sun (bluebells and foxgloves
  at a wood's edge); grass in the open. They wilt (> 55 °C) and burn (> 200 °C); the flowers of a
  colour too.
- **Drawn** (render/groundCover.js, render/groundCoverMeshes.js): six mushrooms, four grasses, seven
  wildflowers, each a small detailed mesh at its real size, instanced, one draw call a kind (17 at
  most), culled by distance (30–45 m, shrinking away at the edge), grass and flowers in the wind.
- **Webs in the forest** (sim/groundCover.js placeForestWebs): orb webs (tangles low down) by a
  branch, a trunk or a shrub's stems, 0.15–2.9 m up, anchored on the drawn branches (the skeletons),
  the ground and dead wood; a spider in four in ten. They sway, bead with dew, burn and now tear when
  anyone walks through (sim/undergrowth.js brushThrough → tearWebs).
- **The webs drawn anew** (render/webs.js): all the webs in reach one batch (threads, drops, glints,
  spiders: 4 draw calls at most), fading in between 15 and 10 m (further for a bigger one), threads
  as anti-aliased screen-space ribbons ~1.5 px wide with a fibre's highlight and forward glow, dew
  glints twinkling, brightest backlit. `bigWeb()` (sim/groundCover.js) makes a web of any size for
  a giant spider's; it is drawn the same way.
- **In the Fantasy world**: the forest in the fog valley (a fallen pine, a stump, mushrooms, grass
  tufts, ten webs in the pines' dead lower branches) and the great forest's bands.
- test/groundCover.test.js (four tests): the params per mix; the ecology (mushrooms in the shade and
  on the dead wood, flowers and grass in the open); the forest webs' anchors; webs torn by a walker and
  burnt in hot gas, mushrooms and flowers wilting and burning; no NaN.
- Described in [The forest floor](../../engine/world/terrain-and-vegetation.md#the-forest-floor)
  and [Spider webs](../../engine/fire-and-air.md).

## Phase BQ — hail

**Status: Done (node); the browser not tried at length (the machine overloaded).** The request:
*"To the weather: hail which is similar to rain, and when large balls is more like bullets that
demolish stuff."*

- **The weather**: `hail` (mm/h) and `hailSize` (mm) next to the rain, in both weather panels,
  the presets, the weather zones and the address (`&hail=`, `&hailsize=`); a storm's sky.
- **The stones** by the ballistics of ice (sim/ballistics.js `hailstone`, `hailStrike`): terminal
  velocity and energy by size, a threshold per stuff: glass, tiles, a car's skin, thin wood,
  leaves and crops suffer; masonry does not.
- **Statistical** (sim/hail.js): the stones of each 0.25 s drawn from the flux and thrown at random
  columns (at most 400, weighted above that); cars (dents, windscreens), people (struck; run for
  a roof over 20 mm: ai/enemies.js), animals (a crow knocked down), you.
- **It lies and melts**: in the snow field as dense pellets, by its heat balance.
- **Drawn** (render/hail.js): stones round the eye bouncing and rolling; what they broke through
  render/impactFx.js. **Heard**: a drumming by surface (metal, tiles, glass, wood, turf, leaves),
  the breaking panes and tiles.
- **`?scenario=hailstorm`** (models/greenhouse.js, models/tiledShed.js) and its showcase card.
- **Cost** (node, shared machine): 2–6 ms a 0.25 s tick on the yard; ~0.1 ms with pellets; the
  stones drawn 0.3 ms a frame.
- test/hail.test.js (six tests: the stones and the stuffs; small hail lies and melts; large hail
  breaks the glass and dents the car, not the concrete; people take cover and come out again; no
  NaN; the cost).
- Described in [weather-sky-water.md](../../engine/weather/snow-ice-and-hail.md#hail).
- What's left ([docs/TODO.md](../../engine/weather-sky-water.md#known-limits)): hail falls straight down onto the tops of things (the
  wind does not drive it onto walls and windows); the cars' dents are data (not drawn into the
  body's mesh); broken tiles fall as voxels (no tile shards); the AI's roof search is a straight
  scan (a roof behind a wall it cannot reach may be chosen); not seen or heard in a browser.

## Phase BR — the castle's court and its approach

**Status: Done (node); not yet seen in the browser (the machine at 100% CPU: the captures never got the browser; an early run loaded another worktree's server on a shared port).** The request: *"The castle
needs to have a pond at it's center courtyard, with an old oak (like the tomasz niedzwiedz) near it,
and water spraying into the pond from a sculpted wall."* and *"The castle has a wooden bridge that
can be lowered or raised, and towards the bridge a pathway exists which has at both sides japanese
cherry trees."*

- **The castle turned** to face north up a spur of its hill (tools/authoring/lands/dragonIsle.js
  `CASTLE_APPROACH`, `castleApproach`; src/fantasyWorld.js `CASTLE_TURN`, `CASTLE_AT`, `castleXZ`);
  its place widened north (origin z 23 → 8, 47 m deep), the road rerouted round the hill and up the
  spur; a ditch cut across the spur before the gate.
- **The court** (models/castleCourt.js): the pond (stone-lined, voxel water), the carved fountain
  wall with three lion-head spouts, the ditch's revetments, the drawbridge (two locked doors: its
  deck down, its leaf up) and its windlass.
- **Its simulation** (sim/castleCourt.js): the jets on ballistic arcs, the pond's level kept by
  moving the top layer's mass (pump, spring, weir; `pondBudget`), rings where they land; the
  drawbridge raised and lowered (a walk body turning on its hinge between), by E at the windlass,
  a story's action, the director, the guards on an alarm; burnt, it is gone.
- **The trees**: `ancientOak` (a hero form: hollow bole with punk in it, roots, huge low limbs, a
  stag's head) and `sakura` (its own drawn family: blossom cards, darker bark; held in bloom by the
  tree's `bloom`, petals drifting and lying: sim/foliage.js `heldBloom`).
- **Drawn** (render/castleCourt.js): masonry over its voxels as the village's, the jets, spray and
  splash, lilies, the bridge and its chains, the windlass's wheel, the oak's hollow. **Heard**: the
  fountain, the windlass and chains, the hinge's creak (audio/sound.js).
- test/castleCourt.test.js (eight tests); test/fantasy.test.js's castle test (the gate north, the
  bridge's doors).
- Described in [The castle: its court and its approach](../../engine/world/fantasy-world.md#the-castle-its-court-and-its-approach).
- What's left ([docs/TODO.md](../../engine/world-and-places.md#known-limits)): look at it in the browser (the court, the jets, the bridge up and down, the avenue) and tune; the castle's own walls are still the
  smooth voxel surface (not modelled masonry as the court is); the guards do not walk to the windlass
  (one near enough is taken to); no portcullis link (the bridge and the portcullis are worked apart).

## Phase BS — the submarine

**Status: Done (first pass).** src/sub/ (subLayout.js her shape, decks, ladders, hatches, tubes and
fittings; subDynamics.js her hull in six degrees of freedom, Archimedes cell by cell and one force
deep, the cross-flow, the foils; subSim.js her tanks, screws, helmsman, orders, tubes and damage;
torpedo.js the torpedoes and their warheads; subCrew.js her crew topside and below; subCaptain.js
her sound room and her captain; subWorld.js in the world: the walk body, the dry inside, the spray),
models/submarine.js, render/submarine.js (her outside and inside, her crew, the torpedoes, the
bubbles, the blasts, the sea from inside her and under it), player/subHelm.js (aboard, the helm, the
periscope) and `?scenario=submarine`; hooks in sim/simulation.js, render/view.js, player/walk.js
(`w.dryAt` in `inSea`, E, the hint), player/boatRow.js (up her side from a boat). test/submarine.test.js.
Described in [Vehicles: the submarine](../../engine/vehicles/submarine.md#the-submarine).

- **Diving and surfacing as forces**: her main ballast's water a weight at each tank, the sea in at
  the vents as fast as its head drives it, out by the air bank's air (less as she goes deeper) and
  the blower; neutral by the regulating tank, level by the trim tanks; the planes' lift in their
  local flow. Measured in node: 40 m held within ±2.5 m, hovering at a crawl within ±4 m, a crash
  dive to 20 m in ~35 s, surfacing from 40 m in ~120 s, an emergency blow from 45 m in ~30 s; past
  test depth the hull creaks, at crush depth it gives way.
- **Torpedoes**: a frigate torpedoed founders in ~35 s (shipDamage's `hullRammed`, her lookouts
  running from the submarine through `world.seaMonsters`); a boat swamps; a submarine holed by a
  homing torpedo goes down. The scenario: her captain sinks the frigate, the enemy submarine fires on
  her, she hears it and crash dives.
- **Cost**: her step ~0.1–0.4 ms surfaced, nearly nothing deep; the scenario's step ~20 ms in node.
- What's left: [docs/TODO.md](../../engine/vehicles.md#known-limits).

## Phase BT — the king's feast and the jester's fire show

**Status: Done (node); one capture in the browser (`?scenario=feast`, the figures not yet fully loaded): the guests seated at the tables with their roasts, the tapestries, the fire in the hearth, the flagged floor; a roof plane hung across the hall there (fixed since, not seen again).** The request: *"Nar die vuurshow geeft tijdens
avond feestmaal koning in grote majistiuze feestzaal in kasteel"* (a jester giving a fire show during
the king's evening feast in a great, majestic banquet hall in the castle). (Lettered BT: the
integrator renumbers it.)

- **The great hall** (models/greatHall.js, render/greatHall.js): in the castle along its back wall
  (the castle deepened to 26 m, its old timber hall off); hammer-beam roof, fireplace lit, dais,
  high table and throne under a cloth of estate, long tables and benches, tapestries and banners,
  chandeliers and candles and torches of the fire simulation. `?scenario=feast`: the hall alone.
- **The feast** (sim/feast.js): at dusk, by a story's `{ feast: 'start' }`; the king, nobles,
  guests, servants, minstrels; reactions; outfits as plain data (`FEAST_DRESS`: `royal`, `jester`,
  `gentleman`, `period`, `knight`).
- **The fire show**: juggled torches, fire breath, poi, each with real fire-simulation flames; the
  breath sets alight what it reaches.
- operator/rig.js: the `royal` and `jester` outfits; the clips applaudSit, laughSit, flinchSit,
  kingSit, carryDish, pourWine, playLute, playDrum, juggle, fireBreath, poi, jesterBow.
- Heard: chatter, the minstrels, applause, the breath (audio/sound.js).
- test/feast.test.js (six tests).
- Described in [The great hall and the king's feast](../../engine/world/fantasy-world.md#the-great-hall-and-the-kings-feast).
- What's left ([docs/TODO.md](../../engine/world-and-places.md#known-limits)): see it in the browser and tune the
  shots and clips; the servants walk straight lines through the hall; the carried dish and the
  instruments are placed before the figure, not in its hands; the guests do not get up to flee a fire.

## Phase BU — the game layer

**Status: Done (node; the menus, a save and a load seen in the browser).** The request: the *Game
layer*, part of *AI and tools* and part of *Verification* in docs/TODO.md: save and load a game in
progress (a compact binary snapshot in IndexedDB, slots, quick keys, a node round trip); pause,
settings and loading menus; gamepad (walk, drive, fly, sail, menus, remappable); localisation (English
and Dutch) and accessibility (subtitles, a colour-blind palette, UI scale); the film recorder's
download on the shared page; full undo and scene version history; a profiler; the flaky tests.

- **Saved games**: sim/snapshot.js (the object graph: JSON nodes + raw typed-array buffers, gzipped;
  read back into a scene built afresh, in place; functions that capture nothing written as their
  source), sim/rng.js (Math.random seeded, its state in the save), ui/saveStore.js (IndexedDB slots),
  main.js (what is saved, the load's steps, the vehicle boarded again, F5 / F9, the autosave). The
  squad's "then"s that captured the squad are named data now (ai/squad.js THEN, `thenDo`).
- **Menus**: ui/gameMenu.js's Saves, Access and Scenes tabs; ui/loading.js; the game held while the
  menu is open in the walk.
- **Gamepad**: ui/analog.js (held keys with how far), ui/input.js (sticks part way, the triggers as
  throttle and brake in a vehicle, the dead zone); the vehicles and the walk read `keyLevel`.
- **Localisation and access**: ui/i18n.js (English, Dutch), ui/subtitles.js, the palettes and the
  interface's size (style.css), settings `access`.
- **Downloads**: ui/saveFile.js (claude.ai's `downloads` capability on a shared page, else a link).
- **Versions**: editor/versions.js and Scene › Version history (undo was there: 60 whole-scene steps).
- **Profiler**: sim/profile.js laps in the simulation's step and main.js's frame; ui/profiler.js (F3).
- **Flaky tests**: test/seed.js (`seed(n)`, TEST_SEED to sweep) in squadSides, fixes (the catacomb
  doors, and a minute more for a door to close), patrolDraw, melee (and the squad test run till two
  moves), dolphins; vehiclePerf on this thread's CPU time, alternating runs till each side has 0.6 s.
- Tests: test/saveGame.test.js (the round trip, bit for bit: a fire, a squad, a car, the wind; the
  graph's cases; the meta), test/gameLayer.test.js (settings, i18n complete, analogue keys, the
  gamepad through the input layer, the save store, subtitles, the profiler, the downloads, versions).
- Described in [The game menu](../../engine/editor/play.md#the-game-menu).
- What's left: [docs/TODO.md](../../engine/editor-and-tools.md#known-limits).

## Phase BV — faces that move

**Status: Done (node and the lab page `faces.html`); the art pass (faces2) seen in the lab, the
scenes' close-ups (the captain's papers, the tavern's locals, the intro's gentleman) to be taken again
after the merge.** The request (2026-11-23): faces move: blinks, eyes that follow a look target,
brows, the jaw and lips with speech, expressions driven by the agent's state; level of detail by
distance, scaled with the quality tier. Branches `faces`, `faces2`.

- **The rig** (operator/faceRig.js): at the sculpt's full and game spacings an orbit's hollow and a pit
  for each eye; a bare head gets eyeballs (turned by the gaze), lids (sphere patches placed by the
  vertex shader) and lashes (thin wedges, ~170 triangles a head, shown within faceNear); every head
  has its skin cut along the mouth's line, the lips' rims, the mouth's inside and two rows of teeth;
  the skin below the line turns with the jaw; brows, the corners and the lips move by smooth fields.
  All of it in the figures' vertex shader from twelve numbers (uFA, uFB, uFG): no morph targets, no
  bones, no memory per figure. The soldier keeps his glasses (mouth and brows move); the far and low
  sculpts keep the painted face.
- **The animation** (operator/faceAnim.js): blinks, glances, a look target (the eyes first, the head
  part of the way: OperatorFigure.setLookAt), visemes from a line's spelling timed to its duration
  (say), expressions (calm, strain, fear, pain, anger, shout, dead) from the agent's state
  (faceStateOf: lastHitT, shotAt, flee, the firing flash, carrying and climbing clips).
- **Level of detail**: render/quality.js faceNear / faceFar (ultra 9 / 18 m … lowest 2 / 3.5); a long
  lens brings a face near; faceCloseUp forces it. Cost: 1.6 µs a face a frame animated, 0.3 µs
  blinking; six faces animated or still drew in the same frame time on Intel UHD.
- **The art pass** (faces2, from the verify7 shots): the black pits by the mouth's corners gone (the
  nose-to-mouth folds no longer carved voids; the cut's ends sealed); lips with volume and colour; the
  eyes snug in their pits, a relaxed opening; the skin's and the gear's stipple faded by the pixel's
  footprint (operator/shader.js); the soldier's glasses modelled (lenses, frames, arms; a tinted lens
  that reflects the sky); bare hands' occlusion lightened; beards a shell over the jaw's own skin
  (faceRig.js beardMask, beardShell); round hats' brims a lathe with a rolled edge; the figures' sculpt
  workers watched (rig.js SCULPT_WATCH: a silent worker given up after 30 s, its parts sculpted again;
  `window.fire.figures().people.waiting`).
- Tests: test/faceAnim.test.js, test/sculptWatch.test.js.
- Described in [People and AI: faces that move](../../engine/people/hair-and-faces.md#faces-that-move).
- What's left (the details, moved from docs/TODO.md on 2026-11-28):
  - the close-ups in the scenes (the captain's papers, the tavern's locals, the intro's gentleman) to
    be taken again after the merge (seen in the lab: faces.html, `hair=beard`, `clay=1|2`, `cy=`);
  - the brows are painted bands, the hairline the sculpt's staircase in relief (its colour blended),
    the upper lid's show a little large; no tongue; the lashes one colour; no wrinkles with the
    expressions, wet eyes or tears;
  - beard styles (short, a moustache alone, sideburns) and the shell's strands; grey only by colour;
  - the lips follow spelling, not sound (no phoneme dictionary, nothing timed to the voice's audio);
  - the captain's line at sea has no man to say it; yardTalk's lines, the squads' radio calls and
    shouts move no lips (shoutAt / orderAt are read by faceStateOf, nothing sets them);
  - no suppression value per man; the frigate's crews show only dead, knocked down and hauling;
  - a figure on its low meshes has no rig: on ultra figDetail (14 m) cuts faceFar (18 m) short;
  - the shadow pass draws the face at rest.

## Phase BW — clouds with shading

**Status: Done; seen in the browser (the sky page test/pages/clouds.html at every tier; verify7's
fair, storm, sunset and night-flash shots).** The request: volumetric clouds lit by the sun, silver
linings, dark undersides, shadows on the ground; moved by the wind, formed by the weather and the
magicians' weather, lit at night and by lightning, by the quality tier. Branches `clouds`, `night2`
(the stars).

- render/clouds.js: on medium and up the layer as a volume (each pixel's ray marched, cloudSteps;
  self-shadowed toward the sun or the moon, cloudLight; forward scatter for the silver lining; the sky
  above and the ground below; lightning inside it; marched at a share of the frame, cloudRes, and
  blended over frames; cloudShafts the sun's beams through the gaps on high and ultra); on low and
  lowest the flat layer shaded from the same field in the sky's shader (render/sky.js), as in the
  environment map and the water's mirror. The ground's shadows from the same tiled map (sim/clouds.js),
  two lookups per shadowed material.
- render/lightningFlash.js: the flash capped (by the tone mapping's and, since water4, the film
  camera's exposure). The conjured night navy, the fog banks' puffs lit by the night.
- The stars hidden by the cloud in front of each and by the haze and fog (night2: render/sky.js starFrag).
- Tests: test/cloudsSky.test.js; the page test/pages/clouds.html (the sky alone, with a bench).
- Described in [Weather, sky and water: clouds](../../engine/weather/sky-and-clouds.md#clouds).
- What's left (the details, moved from docs/TODO.md on 2026-11-28):
  - the moon's disc is drawn over the clouds, only dimmed by the cover;
  - the sun's beams (cloudShafts) are in the sky's picture only, not in front of the scene's geometry
    (a post pass with the depth, like the ground fog's);
  - the volume is not in the water's mirror nor the environment map (both get the flat layer); from
    above the layer (a flight over 1200 m) the clouds are not drawn over the ground;
  - one map repeated (4 km for cumulus): far off its rows can be told; no cirrus layer, no anvil on a
    storm's towers, no cloud of its own over a weather zone's shower;
  - tankDuel's conjured night not looked at again in the browser.

## Phase BX — shores: sand banks, the swash and dunes

**Status: Done; seen in the browser (`?scenario=dunes`: dunes-shots, then water2–water4's).** The
request: sand banks under the shallows, ripples, wet and dry sand, a swash line, shells and wrack;
dunes with marram, a blow-out and paths behind the beach. Branches `dunes`, `water2`, `water3`, `water4`.

- The banks and bars (tools/authoring/lands/beach.js `seaFloor`, `bars`); the swash and the ripple marks
  (render/waterSurface.js `addUnderwater` shore, render/waterOptics.js `SWASH`; render/ocean.js
  `shoreNear`, the depth map's second channel); shells, wrack, driftwood logs and marram tufts
  (tools/authoring/lands/beach.js `beachShore`, render/shore.js, by the quality's `shore`); the dunes
  (models/dunes.js; the beach's `rows`, `blowout`, `paths`). The castle pond one round sheet
  (render/waterSurface.js `basinsOf`).
- water2: the shore foam a thin lacy line over a smoothed shallows depth (ocean.js `shallowDepth`);
  the strand's terraces laid onto one ramp (mesher.js `GROUND_RAMP`).
- water3: the strand's hard line and band (four causes: the shore shader's normal, the risers, the
  ground's occlusion, the voxels' colour bands: beach.js BAND_FADE); the ramp's reach by tier
  (quality.js `groundRamp` 32/24/24/16/12); the wet/dry line drawn in the shader (addUnderwater `wet`),
  the swash's front ragged.
- water4: the sand's lattice of smudges (the scan's dimples repeating) hex-tiled on medium and low
  too (quality.js `hexGround`), the beach's cross-section carried past the box (render/edgeGround.js
  `shoreSkirt`); the castle pond's jets land in a splash (render/castleCourt.js `splashCover`).
- Tests: test/shores.test.js, test/shoreWet.test.js, test/groundRamp.test.js, test/waterLook.test.js.
- Described in [Weather, sky and water: sand banks, the swash and dunes](../../engine/weather/sea-and-shore.md#sand-banks-the-swash-and-dunes).
- What's left (the details, moved from docs/TODO.md on 2026-11-28):
  - two straight dotted dark lines across the dry sand and the dunes (water4's A2-dunes-edge,
    A2-dunes-a: cause not found; the path's footprints or a terrace edge's faces?) and a light lip
    where the shore skirt meets the box's edge; the skirt is the edge's profile carried straight on
    (no dunes out there); the lowest tier keeps the sand's lattice (no hex tiling);
  - the dune foot (z ≈ 36 m in `dunes`) keeps a trough a few cm deep; render/sand.js's ripple decals
    are flat quads at the voxels' tops, not on the ramp;
  - the camp island's south shore and the intro's beach still have the old low bank and turf voxels
    (pass `rows`, `bars` and lay `beachShore` in tools/authoring/lands/campIsland.js);
  - the drawn marram is not in the simulation (it does not burn, shelter or hold the sand);
  - the swash is drawn only: it does not wet the sand's columns (sim/sand.js), move the shells, or
    reach a walker's feet (sim/wading.js); the ocean's own surface still runs up the slope over it;
    the ripple marks follow the wind's waves, not the bars' refraction; the tide does not move the line;
  - other basins (a trough, a well, a lock) are drawn column by column (`basinsOf` knows only the
    fountains' ponds); the castle pond's stone ring stands ~0.6 m outside its water with a trench
    between (render/castleCourt.js).

## Phase BY — water-shy animals, apes, schools of fish

**Status: Done; seen in the browser (apeGlade, the reef, the lab page `creatures.html`; verify7's and
creatures5's shots).** The request: apes, monkeys and other water-shy animals keep off deep water and
flee along the bank; apes as a sculpted species living in a troop; schools of fish that move as one
and scatter, drawn instanced. Branches `creatures3`, `creatures4`, `creatures5`.

- **Water-shy** (sim/waterShy.js): a species' `waterShy` depth; dry goals and ways, flight along the
  bank, a stop and a call at the edge (cats, lions, leopards, rabbits, squirrels, mice, sheep, the
  monkeys' ground links, the apes). Scene `riverBank`.
- **Apes** (sim/apes.js; render/sculpt.js, apeAnatomy.js, apePose.js, apes.js): gorillas and
  chimpanzees, a troop behind its silverback: knuckle-walking, climbing, feeding, grooming, the
  display (chest beat, a thrown branch, a charge that stops short). Scene `apeGlade`.
- **Monkeys** sculpted on the same machinery (render/monkeyAnatomy.js, monkeyPose.js, monkeys.js:
  macaque, capuchin, langur; MONKEY_TIERS); **faces** for apes and monkeys (render/apeFace.js over
  operator/faceAnim.js); the sculpts in a worker (render/creatureSculpt.worker.js).
- **Fish** (sim/fishSchool.js boids under sim/seaLife.js; render/fishLook.js, render/seaLife.js
  FISH_TIERS): each species its own lofted shape and skin, a silver flank that flashes as it rolls
  into a turn; a bait ball round a shark or dolphins; the dolphins' own splashes no longer scatter the
  reef's schools.
- creatures5 (after verify7): no fish had been drawn since creatures4 (a shader that did not compile:
  fixed, and test/coatLook.test.js checks every creature shader's chunks); the coat takes the light (a
  sheen, black hair ~5 % albedo); the eyes open on the iris; apeGlade's and the reef's cameras framed.
- Tests: waterShy, apes, apeSculpt, apeFace, monkeySculpt, fishSchools, fishLook, coatLook, riverBank.
- Described in [The walk-through and creatures: water-shy animals, apes, sculpted monkeys](../../engine/creatures/land-animals.md#water-shy-animals-apes-sculpted-monkeys)
  and [Weather, sky and water: schools of fish](../../engine/weather/sea-life.md#schools-of-fish).
- What's left (the details, moved from docs/TODO.md on 2026-11-28):
  - the apes: the young do not ride their mothers; no nests at dusk; a charge always stops short and
    what the silverback throws does not hurt; no play; their bodies do not collide with men or each
    other; a round does not wound them (no ray test: sim/fear.js rayAnimal);
  - the coat's shells have no self-shadowing and no wet look; the sheen is the material's lobe, not a
    hair fibre's (Kajiya-Kay / Marschner); the saddle laid on by place; monkey strands are the apes'
    shell at a finer density;
  - skinning is linear (an armpit, a sitting monkey's rump stretch a few cm); the eyes do not follow a
    gaze; the lids are shells over the eyeball, not folds of skin;
  - fish: no feeding or shape by the time of day; an obstacle is a capsule; steered on the CPU (a GPU
    pass would carry thousands); the bait ball is flattened and never feeds the hunter; the reef's
    framed school roams off (no camera that follows a school);
  - the creature sculpt worker is not inlined in the single-file builds (falls back to the main thread);
  - water-shy: the bank is felt by probing ahead, not planned round (an animal on a spit between two
    waters can stand stuck); bridges and fords are not sought.

## Phase BZ — the dog's scent: what fades it

**Status: Done (node); no scene shows it.** The request: what fades a scent trail (ground, water,
rain, masking smells, smoke) and how the wind breaks up the air scent. Branch `soldiers2`.

- src/sim/dogs.js: each crumb fades by the ground it lies on (`SCENT_GROUND`: mud, standing and
  running water), rain washes all of it, flowers and tar mask it, smoke at the dog's nose covers
  everything; the dog loses the trail there and casts ahead on dry ground (`castAhead`) to pick it up
  beyond. The airborne cone swings and is torn thin by the gusts (`smellRange`'s `air`,
  `w.scentAir`).
- Tests: test/dogScent.test.js.
- Described in [The walk-through and creatures: what fades a scent](../../engine/creatures/land-animals.md#what-fades-a-scent).
- What's left: tar is only the `pitch` material or a scene's `w.tarAt` (the city's streets are
  concrete); rain washes a trail under a roof as well; turbulence near a fire or in a downwash does
  not break the cone; no scene shows it (a trail through a stream, a dog casting on the far bank).
