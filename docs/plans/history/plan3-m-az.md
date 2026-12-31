# Plan 3 — the forest of the valley, vegetation in the terrain editor, people among the plants

*History: this is part of [Plan 3](../PLAN3.md), split by phase group; the index of all phases is in [the history](README.md).*
*After: [Plan 3, phases BA–BZ](plan3-ba-bz.md).*

Status: phases M–Y **done**; Z **done**; AA–AU **done** (remainders open: AH's cranes and carriers moving, residents riding the buses; AI's getting out of a car, a tank commander in his hatch, the plain car's footwell, the SUV's ram speed; AJ's shop shutters, the player's riot gear, car thieves seen driving off, the crowd's pathfinding; the step times of the great forest, the city, motocross and the rainy yard; AP's bunker only partly collapsing and its first shot's long step; AR's living room forming no hot layer; AT's dolphin straying from its pod); AV, the AAA look on the other scenes, **done** (2026-11-30; the dressed scenes not yet seen in the browser); AW–BH **done** (the frigate: her model, sails and hull, rigging, anchors and capstan, guns, crew, sailing master, under way; the railway; hull spray; open boats afloat; the animation editor; custom animations; remainders open: what is not done under way, her crew's sounds and staves, open boats beam on in a gale); BI–BM **done in node, mostly not yet seen in the browser** (BI the sea battle and its tactics, BJ the kraken (seen), BK voyages, BL the docks and the shipyard (the quay seen), BM the intro movie); BN–BU **done in node, mostly not yet seen in the browser** (BN ballistics and the sea's sounds (the range seen), BO the forests' creatures, BP the forest floor, BQ hail, BR the castle's court and approach, BS the submarine, BT the great hall and the king's feast, BU the game layer); BV–CI, the requests of 2026-11-23 and after, **done** (CF, the quality audit, partly; BZ, CD and CH in node only, not yet seen or heard in the browser; the others seen): BV faces, BW clouds, BX shores and dunes, BY water-shy animals, apes and fish, BZ the dog's scent, CA the soldiers' window entry, blocked ways, laser marks and flares, CB mirrors, glass and the light as senses, CC security cameras, CD creaking wood, CE exhaust and the car in winter, CF the quality tiers, CG the office raid film, CH the road, the weather and the wind on a car, CI the night's light and the fixes after verify7; CJ–CT, the requests of 2026-11-27 and after, **done** (CS Groups and parts of CP the winter look, CM's bare body and CQ's new bikes not yet seen in the browser): CJ the top bar in two levels, CK the Rig around named agents, its panels and hit zones, CL editing any animation and parkour against its obstacles, CM sculpting phases 1–4 and the sculpt look (phase 4, cloth by patterns, done 2026-11-28; 5 open), CN the terrain take-over, CO gravity and time zones and their spells, CP the winter look and what the wind carries, CQ riders, bikes and the kit, CR the office look and the film light, CS Groups, CT Objects; CU the night sky **being built**. The open items, in order, are in [docs/TODO.md](TODO.md); what each built phase has left is under its phase below.

Branch `plan-humans-world`, after [PLAN2.md](PLAN2.md) (phases A–I built, J–L open then; K and L since built). This plan
takes the vegetation further: a whole forest that changes with the climate up a valley, the
terrain editor painting vegetation on its own, and people that move through the plants and
are heard doing it. Each piece: implement, node tests, a browser check where it is visual,
commit; the full suite at each phase end.

## Phase M — a forest across the Fantasy world's valley

**Status: Done.** In the Fantasy world (`?scenario=greatForest`, src/fantasyWorld.js) and the terrain editor (models/vegetation.js).

- **The forest** fills the valley of the Fantasy world (`src/fantasyWorld.js`,
  `tools/authoring/lands/dragonIsle.js`), from the river up to the mountains, instead of the one stand in
  the fog valley. It is laid out by **bands of height and climate**, blended at their edges (no
  hard lines: the species mix shifts over tens of metres, with outliers up and down a band):
  - **Near the river, in the south**: warm, humid and often rainy, a **rainforest** in layers:
    emergent trees over a closed canopy, an understorey of palms, tree ferns and young trees,
    lianas and epiphytes on the trunks, buttress roots, a shaded floor of ferns and leaf litter.
  - **Higher and colder**: a broadleaf forest (the existing species: oak, maple, birch, lime),
    then mixed with conifers.
  - **The mountain**: vegetation adapted to the cold: a **conifer** belt (pine, spruce, fir:
    narrow crowns that shed snow), thinning to krummholz at the tree line, then **dwarf shrubs**
    (heather, juniper, dwarf willow), **alpine meadow**, and **bare rock and snow** at the top.
- **The climate per zone** comes from the weather zones (`models/weatherZone.js`,
  `render/weatherZones.js`; PLAN2 phase E): the south of the valley warm, humid and often wet
  (a rain zone with frequent showers), cooling with height (a lapse rate of ~6.5 °C per km on
  the zone's temperature), snow lying above a height on the mountain. The trees' seasons
  (PLAN2 phase B) run on their zone's temperature, so the mountain's leaves turn and fall
  earlier and the rainforest stays green.
- **Species as data** (`models/treeKinds.js` species table): each new species its shape (crown,
  branching, leaf or needle, bark), its leaf colour through the year, its fuel (moisture, how
  readily it burns: a wet rainforest barely; a dry conifer crown in a crown fire), and the band
  of height and temperature it grows in.
- **Cost**: a forest of this size is far more than the voxels of a place can hold. Only the
  place you are in is voxels (trees as objects of their kind, as today); the rest is drawn as
  instanced trees and ground cover with distance detail (`render/trees.js`), standing in for
  what is not built, so a fire can still start anywhere you go.
- Tests: the species chosen at a height and temperature (rainforest by the river, conifers and
  dwarf shrubs on the mountain, none on the snow); the blend at a band edge; a zone's
  temperature by height; the leaf season by the zone's temperature; the instance count within
  a budget.

## Phase N — vegetation in the terrain editor

**Status: Done.** In the Fantasy world (`?scenario=greatForest`, src/fantasyWorld.js) and the terrain editor (models/vegetation.js).

- The terrain editor (`editor/terrainPanel.js`, the terrain's **areas** in `models/terrain.js`)
  gets **vegetation** per terrain and per area: **flowers**, **grass**, **sand**, **stones**,
  **shrubs** and **trees** (by species, from the species table of M).
- Each layer has its **properties**: **density** (per m²), **age** (procedurally bigger and
  older: a young tree slender with few branches, an old one broad with a thick trunk and dead
  wood; old grass tussocky), **size variation**, and a **seed** (the same seed, the same
  scatter).
- **Painting and scattering**: a brush paints a layer onto an area (add, erase, its density as
  the brush's strength), or a layer fills a whole area; the scatter keeps a minimum spacing per
  kind (no two trunks in one place; shrubs not under a trunk), follows the slope (no trees on a
  cliff, stones gathering at its foot) and the ground (no grass on rock, sand where it is
  sand).
- **Saved with the scene** as the layers and their parameters, not as the placed plants: the
  scatter is rebuilt from the seed. A plant moved or removed by hand is kept as an exception.
- Tests: the same seed gives the same scatter; density per m² within a tolerance; no plants on
  a too-steep slope; age makes a tree bigger and older; a hand-removed plant stays removed after
  a reload.

## Phase O — people among the plants

**Status: Done.** sim/undergrowth.js (going through, springs, cutting, the noises), audio/physics.js
(leafRustle, twigSnap, branchSwish, macheteChop), render/trees.js (the leaves and grass parting
round the springs), the machete (walk: 0 twice; ai/loadout.js primary 'machete'); test/undergrowth.test.js.

- **Going through**: the player and the agents push **branches and leaves** aside as they pass
  (each branch a spring that the body's capsule pushes away, by its stiffness: a twig gives, a
  bough stops you), and they **spring back** behind them; tall grass and shrubs bend and rise
  again. Thick undergrowth slows a walker (its density and stiffness), and the path finding
  pays for it.
- **Cutting**: with a **machete** (a new hand tool for the player and a skill for the agents)
  a branch, a shrub or a liana is cut where it is struck: the cut part falls (a body, then
  litter) and the stump **stays cut**. A cut path stays open.
- **Sound from the physics** (`audio/physics.js`): the **rustle** of the leaves by how many
  are moved and how fast, the **swish** of a branch springing back, the **snap** of twigs by
  their size and the speed they are bent or stepped on (a thin dry twig a sharp crack, a green
  one a soft creak), the chop of the machete. The guards hear it (a noise event, like
  footsteps), so creeping through slowly is quieter than pushing through.
- Tests: a branch pushed aside springs back to rest; a cut branch stays cut and its part falls;
  the snap's loudness and pitch by twig size and speed; a guard hears a man pushing through
  fast and not one creeping.

## Phase P — trails in the grass

**Status: Done.** sim/trails.js (tread, recovery, findTrail, followTrail), ai/squad.js readTrails
and ai/enemies.js (guards), render/grassFur.js (the grass close up as a fur of fine blades, laid
over in a trail), render/groundMarks.js (the trail on the turf further off); test/trails.test.js.
Also asked along the way and done here: the grass drawn in high detail, as fur (many fine blades),
not as coarse cards.

- **Crushed under feet**: grass (taller grass more) is pressed flat where the player and the
  agents walk: the blades lie over in the direction walked, the trodden grass a lighter, duller
  green; more passes and heavier walkers press it deeper, it rises again over hours (faster
  after rain). A trail stays visible behind each walker.
- **Read by the agents**: a fresh trail is a cue — a guard who comes on one that is not his own
  side's goes to look (investigate along it); a team chasing someone spreads out and follows the
  trail to where it leads, its freshness telling them how far ahead their quarry is.
- Tests: walking flattens the grass along the way and it recovers; a guard finds a fresh trail
  and follows it; a chasing team keeps to the trail when they lose sight.

## Phase Q — the game overlay

**Status: Done.** ui/settings.js (the settings, the actions and their bindings, rebinding with a
swap), ui/input.js (rebound keys and mouse buttons translated to the codes the game knows; the
gamepad), ui/gameMenu.js (the overlay); test/settings.test.js.

- In **Play** the editor's panel of buttons is not shown; the game has an **overlay** of its own
  (Esc, or a menu button; a gamepad's Start) that pauses and offers: Resume, Graphics (a quality
  preset, render scale, shadows, view distance, detail, field of view), Sound (master, effects,
  ambience, voices, music), Controls (every action rebindable to keys and mouse buttons, the
  gamepad's buttons and sticks mapped with the Gamepad API, sensitivity, invert look), and back
  to the editor.
- Settings are kept per browser (localStorage) and applied at once.
- Tests: the bindings (a key rebound, a clash swapped, defaults restored), the settings stored
  and read back.

## Phase R — wading through water

**Status: Done.** sim/wading.js (the forces, swept off, the rings and the slosh, safeToWade),
the agents (sim/simulation.js menInPlants: carried when swept; ai/enemies.js path finding and
ai/squad.js nav grid: no crossing too fast and deep), the player (player/walk.js), the rings drawn on
inland water and the sea (render/waterOptics.js wWadeRings); test/wading.test.js.

- People (the player, the agents) wade through shallow water (up to the waist or so) at a pace
  the depth and the current allow; the water **ripples** round them by the force they put into it
  (rings from each step, a bow wave and a wake as they push through, bigger the faster), drawn
  on the water's surface and heard (sloshing by the speed).
- **The current**: the water's velocity at them pushes them downstream (its drag on the legs:
  ½ρ C_d A v², the deeper the more); past what a man can stand against, he is swept off his feet
  and carried.
- **The agents weigh the risk**: a crossing whose current (depth × speed) is too much is not
  taken; the path finding goes round, looks for a shallower or slower ford, or waits.
- Tests: ripples by the force put in; the drag by depth and speed; a man swept off past the
  limit; the path finding refusing a fast deep crossing and taking a ford.

## Phase S — mud after rain

**Status: Done.** sim/mud.js (soaked soil and turf turning to mud, drying; the pace, the
footprints, the mud on a man and its washing off), audio/footsteps.js 'mud' (the squelch),
render/voxels.js (the ground), render/grassFur.js (turf beaten into it), render/groundMarks.js
(the prints), operator/shader.js uMud (the figures); test/mud.test.js. The player's boots: told in
the walk-through's messages (your own body is not drawn in first person).

- Rain soaks soil and grass ground (its moisture, as the puddles' model does); wet enough it
  becomes **mud**: slippery and soft, darker and glossy, grass trodden into it.
- **Walking in it**: slower (the feet sink and slip, by its wetness and how much is clay), the
  footstep's sound a squelch and a suck as the boot pulls out (from the physics), footprints left.
- **Filth**: boots and trousers (and a man who falls or crawls, more of him) take on mud as he
  walks through it, drying lighter over time, washed off in water; shown on the player's view
  (the boots) and on the agents' figures.
- Tests: wet soil turns to mud and dries again; the pace and the step's sound in mud; the mud on
  a man by how far he walked in it and how deep.

## Phase T — drawn tracks: patrols for creatures, routes for vehicles, a tracking film

**Status: Done.** editor/patrolPanel.js (per kind: a squad's patrol, a dragon's round and roam
area, a vehicle's route with its speeds, drift and ram; the Play overlay shows them all; 🎬 Film
this route), ai/dragon.js (roamArea), cinema/routeFilm.js (the tracking camera, the cut-aways, the
sequence), cinema/aim.js pickCutAway and cinema/director.js (the cut there and back), models/camera.js
(cutAways, cutRadius); the SUV round the test track and a tank round the armour range filmed;
test/routes.test.js.

What is there: patrol paths and areas drawn for squads, guard posts and camp patrols
(editor/patrolPanel.js); film cameras that follow and aim at moving things along keyframed paths,
and a movie timeline cutting between them (editor/cinemaPanel.js, src/cinema/).

- **Patrols for the creatures**: the dragon's (and the phoenix's) patrol area and flight path
  drawn and edited as the squads' are (its height along the path for a flyer), and shown in the
  ◇ Patrols overlay.
- **Routes for vehicles**: any vehicle (the SUV, the tank, the rocket truck, a boat) gets a route
  drawn on the ground (waypoints, a speed per leg, loop or once, wait at a point); in Play it is
  driven along it (ai/carDriver.js steering to the next point, braking for bends by their radius;
  the tank's tracks pivoting), shown in the overlay.
- **A tracking film**: link a camera to a vehicle's route: it keeps the vehicle framed all along
  (following at an offset that eases round the bends), and at chosen points on the route cuts to
  a shot from another angle (a fixed camera by the track, a low one at a bend, from above) and
  back. Made in the movie timeline from the route (one click: "Film this route"); a ready one for
  the SUV round the whole test track and for the tank on its range.
- Tests: a vehicle follows its drawn route (every waypoint passed, in order, within its width);
  the camera keeps it in frame along the route; the cuts at their points.

## Phase U — a dog

**Status: Done.** models/dog.js (breeds: shepherd, Malinois, Labrador, husky; size; skills; side;
its squad; how it starts), sim/dogs.js (scent laid by everyone and carried by the wind; heel,
guard, search, track, hunt, hold, out; indicating; its squad's state its orders, what it finds the
squad's), render/dogs.js (the body of parts in shell fur, the coat by breed; walk, trot, gallop,
sit, lie, sniff, bark, bite, pant), a dog holding you slows you (player/walk.js); the K9 scene
(`?scenario=k9`); test/dogs.test.js.

- **The dog**: a model of its own (a working breed: a shepherd's build, its size and coat by
  breed), its fur drawn as fur (shells or strands, as the grass: render/grassFur.js), and its
  animations: walk, trot, gallop, sit, lie, sniff (nose down, along a line), bark, bite and hold,
  shake off water, pant.
- **Skills** (a skill tree as the soldiers' have, ai/skills.js): **tracking** (it follows a man's
  scent: his trail (sim/trails.js) and the scent he leaves on what he touched, fresher stronger,
  the wind carrying it: it finds a man hidden from sight), **hunting** (it chases, cuts off and
  brings down; holds till called off), **guarding** (barks at what it hears or smells), **search**
  (sweeps an area, sits and barks at what it finds: a man, explosives).
- **In a squad**: a dog is a member of a squad with its handler, taking orders (track, search, go,
  hold, back), its senses (smell far better than a man's, hearing better, sight poorer) feeding
  the squad's picture.
- Tests: its gaits by speed; tracking a man out of sight along his trail to where he hides;
  hunting him down; obeying its handler's recall.

## Phase V — squads as groups, skill tree and animations as overlays

**Status: Done.** ui/overlay.js; editor/animations.js (the clips in groups, those the agent's kind, skills and gear allow, played on the figure); the skill tree full size; ai/agents.js (agents: name, kind, deployed as, role, experience, gear, skills, looks; a dog's breed and skills; the library in the browser; a squad of agents: its men as designed, its dogs and vehicle as its children, its tactics); rig/agentPanel.js (the Rig's Agent tab: name, kind, looks shown on the figure, save and load; 🪖 Squad designer: name, call sign, side, members, vehicle, tactics, placed in the world); operator/rig.js setLooks (clothing colour, skin, hair, beard, tattoos, chains, a rope coil); models/squad.js (each man's name and looks, its own tactics); test/agents.test.js, test/animations.test.js.

- **A squad is a group of objects**: humans, dogs and vehicles (a squad with its jeep, a handler
  and his dog), each member an object of its own (its kit, its skills, its look), the squad above
  them (its orders, its patrol, its formation); made in the editor by grouping, members added and
  taken out.
- **The skill tree as an overlay**: opened over the selected member (or squad) at a size to work
  with, not squeezed into the side panel; its branches, what each skill needs and gives.
- **The animations the same way**: an overlay over the selected figure with its animations in
  groups (moves, combat, acts, idles, the dog's own), each a card to play it on the figure now,
  as the skill tree's are.
- **The Rig as an agent designer**: an agent is defined there, kept with the scene (and a library
  of them to place): its **name** (a knight, a sniper, a handler), the **kind** it is based on
  (human, dog, …), its **skill sets** (the skill tree), its **gear** (weapons, armour, kit); its
  animations follow from those (a knight's sword clips, a dog's gaits, a bowman's draw: the clips
  its kind, skills and gear allow); its **clothing and looks** (the outfit and its colours, ropes
  and chains on it, tattoos, skin, hair, a dog's fur and markings).
- **A squad defined the same way**: its name, the agents that are its members (by the defined
  agents: two riflemen, a handler and his dog, a jeep's crew), and its skill sets as a group: the
  tactics and strategy it uses (ai/tactics.js, ai/strategy.js: bounding overwatch, flanking,
  ambush, clearing, tracking with the dog…).
- Tests: a squad of a man, a dog and a vehicle built and given an order; the overlays' data (the
  tree, the animation groups) from the models; an agent defined in the Rig (kind, skills, gear,
  looks) placed in a scene as it was defined, its animations those its definition allows.

## Phase W — the people in a vehicle: getting in, and a crash

**Status: Done.** sim/occupants.js (boardSequence: to the door, the hand to the handle, the door
open, turned and down into the seat, the door pulled shut; crashWatch: a sudden loss of speed;
crashOccupants: belted held, unbelted hurt, in a hard frontal crash through the windscreen, which
bursts; the man thrown flying, landing, tumbling, lying hurt), operator/rig.js (carEnter,
carDoorClose), render/enemies.js (the boarding clips at their phase; the man thrown a ragdoll),
the vehicles' crewBoard ('walk in') and belts params; on the test track the SUV's driver walks up
and gets in, unbelted, and at the ram into the wall goes through the windscreen; test/occupants.test.js.

## Phase X — hyper-focus: time slowed, the enemy seen through

**Status: Done.** sim/focus.js (the reserve, the world's and his own time scales, the echo vision;
the agents' use of it in a tight moment), ai/skills.js 'focus', ai/soldier.js aimPoint (a focused
shot ×0.3 the spread), player/walk.js (P: held; the echo vision, the dulled sound), main.js (the world
stepped at a quarter speed), ui/settings.js (the action, rebindable; R3 on the gamepad);
test/focus.test.js.

- A human skill (ai/skills.js, its own node): **hyper-focus**. Called on (a key; the AI in a tight
  moment), time slows round him (the world at a fraction of its speed, he a little faster than it),
  sounds deepen, the view narrows; while it lasts he sees the enemies' bodies through their cover and
  clothes as the echo camera does (render/anatomyVision.js: the bones, the vessels, the organs), so
  the shot can be put where it counts. It tires him: limited by a reserve that refills slowly.
- Tests: the time scale while focused and back; the reserve; the echo vision on and off with it;
  an agent with the skill using it at a tight moment.

## Phase Y — barbed wire on a wall: not vaulted

**Status: Done.** sim/wire.js (w.wires: barbed or razor wire along a wall's top; wiredAt, wireAcross),
models/wall.js and models/militaryBase.js blastWall (their `topping`: the camp's blast walls have
barbed wire), render/wire.js (posts, strands, barbs; a razor coil), ai/squad.js (no top to stand on
where it runs, no vault or climb across it: they go round), player/walk.js (you get over, slowly,
snagged and cut); test/wire.test.js. Cutting it with wire cutters: ai/wireCut.js (the man with the cutters, a gap cut, the squad through it).

- A wall with barbed wire along its top (the military camp's) is not vaulted or climbed by the
  agents (ai/parkour.js: the vault and climb options see the wire); they go round, by a gate or a gap,
  or cut it (wire cutters in the kit) if there is no way round. You can still try: it snags and cuts.
- Tests: an agent's route over a plain low wall vaults it; over the same wall with wire, it goes round.

## Phase Z — birds and other animals

**Status: Done.** Cats (house cat, tiger, leopard, lion), squirrels and rabbits; mice
(darting along walls, freezing, fleeing to their nest), snakes (adder and grass snake: slithering by a
travelling wave, basking, coiling; the adder strikes a man too close), birds (crow, gull, pigeon,
buzzard: walking, pecking, perching on roofs and walls, flying, gliding, soaring; flocks lifting off at a
shot and settling elsewhere), with a level of detail by distance in thinking and drawing
(src/models/animal.js, src/sim/animals.js, src/render/animals.js); the Fantasy world's places full of
them, the `wildlife` scene. Deer, wild boar, the fox, horses, cattle and sheep (models/animal.js
kinds `ungulate` and `fox`): skinned bodies lofted through cross-sections with their coats, fur,
hooves, antlers, horns, tusks and a horse's tack (render/beasts.js, two draws each, the geometry
shared by species); their gaits (walk, trot, canter, gallop) and acts (grazing, rooting, alert,
lying, chewing the cud, dozing, a stag's bellow); herds that graze and flee together, the alarm
spreading, used to a noise repeated from one place (sim/herds.js); a boar's charge when cornered,
surprised or wounded; the fox's hunt of mice (its mousing jump) and rabbits, and its shyness;
riding a saddled horse (ai/riding.js, player/horseRide.js; the 'Riding a horse' skill). After them
(the user's): war elephants (trunk by IK, ears, creased hide, amble, trumpeting, amok at fire), the
golden eagle (soaring, stooping on rabbits and fish, its eyrie), knights on barded horses (lance,
shield, formation, the charge, the sword from the saddle, thrown riders fighting on foot) and the
king with archers in a war elephant's howdah (models/cavalry.js, sim/mounts.js). The
`pasture` scene; in the Fantasy world horses at the village, cattle and sheep on its field, deer,
boar and foxes in the great forest. test/animalsHerds.test.js. Not done: agents riding; you drawn
in the saddle.

- **Rigged animals** as the dog is (a body of parts, its fur or feathers, its gaits and acts):
  **birds** (a crow, a gull, a pigeon; a raptor): perched, walking, taking off, flapping, gliding,
  landing; flocks wheeling together and lifting off at a shot or a man coming close (an alarm the
  guards may notice); **deer, boar, a fox, a horse, cattle, sheep**: grazing, walking, trotting,
  fleeing in a herd, a stag's call.
- Their senses (sight, hearing, smell with the wind) and their fear: they flee people, shots,
  fire; a placed animal or herd (models/animal.js: its kind, how many, where they range).
- Tests: a flock lifts off at a shot and settles again; a herd flees a man upwind of it later than
  one downwind; each kind's gaits by speed.

## Phase AA — story: the storylines as a graph

**Status: Done.** story/story.js (the graph: start, scenes, moments, endings; choices with their
conditions: events of the world with counts and matches, places reached, time, flags, counters,
all / any / not; what they set and do; a run fed the world's events; replay; the storylines),
story/storyPage.js (📖 Story: the graph drawn and edited, a choice's condition in words, playthroughs,
export / import), story/runner.js (a story played: the events of Play through it, its scenes loaded,
its messages shown, the playthrough kept at an ending), editor/editor.js (the fourth mode),
main.js (the runner each frame; a place entered is an event); test/story.test.js.

- A fourth mode beside Play, Edit world and Rig: **Story**. The storylines drawn as a graph: its
  nodes the scenes and the moments in them (a place reached, a scene finished, an agent killed or
  spared, an object taken, a time run out), its edges the player's choices and what follows from
  them (the next scene, another branch, an ending), conditions on the edges (all of these done, any
  of those, a flag set, a count reached) and what each sets (flags, counters, a squad's mood).
- In Play the story runs: the world's events (w.events: an enemy down, a door opened, a place
  reached, a vehicle destroyed…) are matched to the graph's triggers; the player's path through it
  is lit up, kept per playthrough, and the next scene is loaded or the world changed as an edge says.
- Tests: a graph of branches followed by events; conditions; the playthrough kept and replayed.

## Phase AB — a sandy beach, and the sand in the wind

**Status: Done.** On the camp island's south shore (campIsland params beach, beachFrom, beachTo) and
as a placeable `beach` model: wet strand, dry sand, driftwood, dunes with marram grass. sim/sand.js:
wet by the sea and by rain (it dries), the wind at the surface cut in the lee of things, a threshold
of ~0.23 m/s friction speed, Lettau–Lettau flux, sand drifting cell to cell, piling in the lee and
against faces, sliding when steep, growing and scouring voxels (~0.1 ms a step); render/sand.js:
streamers, ripples across the wind, fresh drifts, darker wet sand near the camera. The Dry gale
weather preset (`&dryGale=1`). test/sand.test.js.

- A sandy beach on one of the islands (the camp island's west shore, or the Fantasy world's): dry
  sand above the wet strand, dunes with marram grass behind it.
- The sand moves with the wind on dry days: past a threshold (~5–6 m/s at the surface for dry
  sand; none when it is wet: rain, the strand) grains creep and saltate downwind (more as the wind
  rises, ∝ (u − u_t)³), drawn as streamers over the surface, ripples on it, sand piling in the lee of
  what stands there; verified by a test (no movement wet or under the threshold, more with wind).

## Phase AC — throws with ragdoll physics

**Status: Done.** ai/thrown.js (held along the throw's clip, released with its momentum: hip throw,
shoulder throw, foot sweep; a body in flight under gravity in substeps; off a wall at a third of the
speed; landing, rolling, sliding; over a ledge or down stairs in the air again; lying, then getUp or
woundedDown), sim/thrown.js (the harm through sim/impact.js: the wall's material at his speed into it,
a fall beyond a throw's own landing), melee's `flight` option (the squads' hand-to-hand and your B
throw), drawn as the FigureRagdoll; you thrown the same way. The `dojo` scene (models/throwPair.js:
into a wall, off a terrace, onto open ground). test/throws.test.js.

- When an agent throws another (ai/melee.js: a hip throw, a shoulder throw, a foot sweep), the one
  thrown goes as a ragdoll (physics/ragdoll.js) with the throw's momentum: against a wall he hits it
  and bounces back, hurt by the impact (sim/impact.js); over a ledge or down stairs he falls over it
  and down, hurt by the fall; on open ground he lands and rolls; then he gets up if he can.
- Tests: a throw towards a wall: the impact and the hurt; over a ledge: the fall; on open ground:
  the landing and getting up.

## Phase AD — water that refracts and reflects by its physics

**Status: Done.** render/waterOptics.js (the Fresnel equations for water, n = 1.333, in JS and GLSL;
Snell's law; the apparent depth), render/waterMirror.js (a planar mirror at the main water level at half
resolution, only over the water's screen area; ripples bend it), screen-space refraction of the bed in
ponds and rivers (the scene behind copied, sampled along the bent ray, then absorbed and scattered),
puddles and the sea by the same Fresnel. Graphics › Water reflections: off, sky, planar. Refraction
needs the full-quality path (off when the adaptive quality draws direct to the screen).
test/waterOptics.test.js.

- Puddles, pools, ponds and the sea refract what lies under and behind them and reflect what is
  over them as the glass does (render/waterOptics.js, render/windows.js): by the Fresnel equations
  for water's index (1.33) at the angle you look at it (a mirror at a grazing angle, clear looking
  straight down), the bottom seen bent by Snell's law (shallower than it is), the ripples (rain,
  wading, wind) bending both; a screen-space refraction and a reflection of the scene (not only the
  sky's colour), cheap enough for many puddles.
- Tests: the Fresnel reflectance by angle; the apparent depth; the shader compiled.

## Phase AE — motorcycles, and driving as a skill

**Status: Done.** sim/bikeDynamics.js (the lean as an inverted pendulum balanced by steering, so
tan φ = v²/gR and the counter-steer come out of it; a foot down when slow, the side stand, tipping over
unheld; brakes, wheelie, hop, jumps off a ramp; falls throwing the rider as a ragdoll; the rider
getting back on), ai/riding.js (who may drive what by skill, vaulting onto a bike, the aim spread
riding), the skill tree's 'vehicles' discipline (bicycle, car, motorcycle, offroad, stunt,
shootWhileRiding), models/motorcycle.js and rig/motorcycleMesh.js (motorcycle and bicycle), 10 rider
clips, player/bikeRide.js (you riding), the `motocross` scene. test/motorcycle.test.js.

- **A motorcycle**, rigged: its rider's animations (getting on, the lean into a bend with the bike,
  the feet down stopping, a wheelie, a jump, falling off), its own dynamics (a bike's lean and
  counter-steer, the front and rear brakes), driven by you and by agents.
- **Driving as skills** (ai/skills.js, a 'vehicles' discipline): a bicycle, a car, a motorcycle (and
  the tank, the boats…): an agent drives only what he has learnt; with the motorcycle skill also
  vaulting onto a moving bike, shooting from it (a pillion or one-handed), stunts.
- Tests: the bike's lean by speed and turn radius; an agent without the skill does not drive it;
  shooting from it (the aim's spread with its motion).

## Phase AF — conversations with agents in the stories

**Status: Done** (story/dialogue.js, dialogueBox.js, conversationEditor.js, examples.js; test/dialogue.test.js). Dialogue trees with agents (lines,
the player's replies with conditions and effects: flags, counters, the agent's attitude: he joins you,
lets you pass, raises the alarm, attacks), a 'talk' node in the story graph and conditions on what was
said; in Play, E at an agent opens the dialogue box.

## Phase AG — the Terrain mode

**Status: Done** (editor/terrainMode.js, models/terrainLayer.js: strokes kept as the terrain's brush layer; test/terrainMode.test.js). The terrain editor as a mode of its own
(it lived inside Edit world's properties, behind selecting the terrain object): a top-down view, the
areas in a roomy panel, and brushes: raise, lower, smooth, flatten, noise; paint surfaces and
vegetation; water level; roads. Stored in the terrain object (undo, save as before).

## Phase AH — the Port city: the harbour, the highway and a living city

**Status: Done.** src/portCity.js (the world: the harbour, the highway and the city as places on one
coast, signposts between them; `?scenario=portCity&deploy=harbour`, `highway`, `city`), models/portCoast.js
(the coast, the land and the sea), models/port.js (the container terminal: quay, gantry cranes, the
moored ship, stacks, straddle carriers, reefers, rail spur, gate); src/world/gen/city/layout.js, plan.js,
furnish.js, cityPlace.js, models/cityBuilding.js, models/cityStreets.js (the city: its roads and blocks,
its buildings as shells in the city's place, each one's inside a place of its own on a 0.2 m grid,
furnished floor by floor); src/world/life/life.js, streets.js, indoor.js, traffic.js, render/cityLife.js (the
residents' days and nights by the world's clock, fleeing danger and calling the services, the traffic
by lanes, lights and give-ways, the near ones people and cars of the world). test/portCity.test.js,
test/cityBuildings.test.js, test/cityLife.test.js. Then (branch cityLive): the harbour at work
(src/harbour/terminal.js, render/terminal.js: the gantry cranes discharging and loading the ship at
her berth by a scheduler of calls, the straddle carriers between the apron and the yard;
test/portTerminal.test.js: PLAN2 J) and the residents riding the buses (src/world/life/life.js `byBus`:
waiting at the stop, aboard, off by where they go; test/cityLife.test.js). (The seats and beds:
the residents sit and sleep on the furniture's bodies where they are, life.js `onFurniture`.)
Built by three domain agents (the user's request
of 2026-11-18: "a whole city next to the dockyards, with a highway linking both… every building,
apartment with levels, furniture, stairs, doors, windows, bookshelves… and people really live in it,
have day and night chores and traffic").

- **Scenery** (branch portWorld): the Port city world (src/portCity.js, scene `portCity`): the harbour
  after Antwerp's container terminal (PLAN2 J: quays, gantry cranes, stacks, a ship, the gate, rail), a
  dual-carriageway highway with an interchange, and the city's place, with portals between them.
- **Modelling** (branch cityBuildings): src/world/gen/city/layout.js (roads with lanes, blocks, buildings by
  district with floors, entrances and units: the contract the others use), models/cityBuilding.js (the
  shell and, near the player, every floor: stair core, corridors, flats with rooms, doors, windows and
  furniture: beds, sofas, kitchens, bathrooms, bookshelves; offices, shops), src/world/gen/city/cityPlace.js.
- **Simulation & AI** (branch cityLife): src/world/life/life.js (residents with a home, a job and a day and
  night schedule by the world's clock; fleeing danger), src/world/transport/routes/traffic.js (lanes, lights, give-way,
  queues, parking, buses), full agents and cars near the player only, the rest along their routes.

## Phase AI — crashes and the seated driver

**Status: Done** (getting out too: exitSequence, carExit; the commander in his hatch; the plain car's footwell; the ram at speed). sim/occupants.js (crashWatch: the Δv of the whole pulse, from the fastest speed of
the 0.15 s before it to where the drop ends, not its first frame; the man thrown out starts clear of
the car over the bonnet and flies as a thrown man's body, ai/thrown.js and sim/thrown.js; boarding
round the car by its corners, aroundCar, ducking at the door, SIT_DUCK), sim/suvParts.js (crashDamage:
the crumple zone, the radiator, the airbags, the engine, the wheel at the corner it hit, by Δv for
any car, a tank's over its armour; wreckInput: a top speed, a pull, a drag on whoever drives;
stepWreck: steam and smoke, a seized engine), render/cars.js (the crushed nose or tail as dents on
any car, the burst windscreen crazed and holed), player/carDrive.js (the crash's harm on the HUD),
operator/rig.js (carClipPose and carEnterPose: leaning back, RECLINE; the knees clear of the wheel,
the feet on the floor; CAR_WHEEL nearer, the hands on its rim), render/enemies.js (carSeated: a man in
a car seat drawn with its car clip, turned and tilted with the car; a thrown man's ragdoll with its
hips on the sim's body), sim/cars.js (the cushions: 0.48 m in a car, 0.6 m in the SUV).
test/carCrash.test.js, test/carSeat.test.js, test/occupants.test.js. Open: getting out of a car (no
clip for the AI drivers); a tank commander standing in his hatch; the plain car's feet into its
dashboard; the SUV reaching the test track's wall at ~10 m/s, not the 16 m/s its ram waypoint asks.
The man thrown out as a body of ai/thrown.js and
the dents were replaced in phase AO (a ragdoll in the sim, sim/bodyRagdoll.js; the crush, sim/crashDeform.js).

- **The crash** seen as a whole pulse (at 60 steps a second the first frame of a wall's pulse was
  already past the threshold: a 10 m/s ram counted as 4, no one was thrown out); what it does to
  what makes the car go, drawn and shown on the HUD; the AI gives up with a dead engine.
- **Thrown out** through the windscreen as a body of ai/thrown.js (off what the car hit, landing,
  rolling), drawn where the sim has him.
- **Getting in and sitting**: round the car, not through it; ducking under the door frame; seated
  inside the cabin in every seat of the car and the SUV, the head under the roof, the hands on the
  drawn wheel; a guard who walked up and got in drawn seated, not standing up through the roof.
- Tests: the SUV track's ram as the browser steps it (the driver out through the windscreen, the
  engine dead); a light bump (dented, drivable, slower, pulling); a hard one belted; a tank hardly
  noticing; a corner hit bending its wheel; each seat's crown, shoulders, knees and ankles; the
  hands on the wheel; getting in from either side.

## Phase AJ — the city's police, crime and riots

**Status: Done.** src/world/life/police.js (patrol cars round their beats, two by day and four at night, a
new crew at each shift change; felonies by a few residents: burglary, car theft, robbery, assault;
the calls, the dispatch with lights and siren, the officers who question, search, chase and arrest;
the cells; your own crimes), src/world/life/riot.js (a crowd on an avenue as one group: gathering,
marching, smashing, burning, looting; the riot police in vans, the shield line, tear gas, snatches,
dispersal; startRiot, `?riot=N`), src/world/life/crowd.js (the people on foot who are not residents,
straight to their goals; the nearest 24 within 70 m people of the world), src/world/transport/routes/traffic.js
(patrolLoop, yieldTo: cars pull over for a siren), src/world/life/life.js (holdResident, releaseResident),
operator/rig.js (the police, riot police and rioter outfits), render/cityLife.js (the livery, light
bars, the vans), src/story/examples.js riotStory, src/story/runner.js (the `riot` action), story.js
(the city's events), main.js (`?mode=story`, `?riot=`). test/cityPolice.test.js, test/riots.test.js.
Then (branch cityLive): the shops' roller shutters drawn, coming down, forced, up again (riot.js
`shutShop`, render/cityLife.js); riot gear for the player (a shield and a helmet from a riot van or
the station: riot.js `riotKitNear`, `riotGearHit`, player/walk.js); a car thief seen at the wheel of
the stolen car (police.js `thiefAtWheel`, traffic.js `setDriver`); the crowd's agents round the
buildings in their way (crowd.js `pathFor`). test/riots.test.js, test/cityPolice.test.js,
test/crowdPaths.test.js. Then (branch crowdsVoyages): the crowd's agents round each other and the
cars standing still (crowd.js `steer`, `avoidCrowd`, `AVOID`: velocity obstacles between them, a
car's box gone round by its nearer corner, the overlaps undone after each step, through them a while
when they get no nearer); a stolen car chased on the road (src/ai/commanders/pursuit.js: the patrol car after
the car itself, close behind it, a second one blocking its way ahead, boxed in or the PIT, the thief
out on foot and arrested; traffic.js `flee`, `pursuing`, `city.blocks`). test/crowdAvoid.test.js,
test/cityPursuit.test.js.

- **Police**: patrols, crime, calls, dispatch, the officers' work on the scene, the chase, the
  arrest, the report; the player's shots, a car taken, a door broken, a blow reported.
- **Riots**: a crowd of any size as a level-of-detail group; the riot police's line; the player in
  it (joined, helping the police, guarding a shop).
- **The story** "Riots in the streets" in the Story mode's default library: join, help, stand by
  the shopkeeper, slip away; six endings.
- Cost: the city's own step 0.5–0.8 ms with a riot of 80 (the city scene's whole step ~67–78 ms in
  node, the world's own).
- Tests: a burglary called in on coming home and answered; a robber run down and arrested; the
  patrols round their beats, more at night, the shift change; your shots reported and you arrested;
  a riot gathering, the line, gas, arrests, dispersal; the story's two paths to an ending; the cost.
- What's left: the player's own stolen car (a car of the world's, not the traffic's) is reported but
  not chased on the road (the officers chase him on foot when he gets out); a car under the world's
  dynamics spun by the PIT is a yaw kick, not a contact of the two bodies; an officer who gets no
  nearer his goal for 4 s (a patrol car at the kerb by a narrow pavement) walks through the others
  and the cars for 4 s; not seen in the browser yet.

## Phase AK — river patrols in the great forest

**Status: Done.** src/fantasyWorld.js (RIVER_PATROLS, the `riverPatrol` scene: the great forest at
07:45, the clock a minute a second), tools/authoring/lands/dragonIsle.js (the river's south bank), models/riverCamp.js
(two tents, the fire, sandbags, a jetty, a footbridge on piles), ai/patrol.js (a stop held till a
time of day by the sky's clock, LATE_H; a halt with sentries in a ring round the leader), sim/boatPatrol.js
(a boat on a drawn route from its berth, by day, made fast between rounds; the helmsman fires and
reports what he sees on the radio), ai/enemies.js (a route out of deep still water, a river forded
only where safeToWade; a voxel of ground a step in a coarse place, no corner cut, a step down off a
perch; a long leg planned again), sim/dogs.js (the dog ranging ahead of the point man),
editor/patrolPanel.js (Hold till, Halt; boats' routes). test/riverPatrols.test.js.
Open: the great forest's step (~180 ms) and its opening camera inside a
tree crown; the riverPatrol camera facing away from the camp; the camp fire's smoke a large white
cloud over the tents. Listed in [Performance and rendering: known limits](../../engine/rendering/costs-and-limits.md#step-and-frame-times) and [the engine plan](engine-plan.md#performance-and-culling).

- **Day trips**: Alpha with its dog on the north bank at 08:00, Bravo on the south at 08:15, each
  in file, halting at its turn till 15:30, back at the camp by evening.
- **The boat**: a rowing boat up and down the river 07:30–18:30.
- **Their ground**: they keep to their bank, climb a voxel step, push through the undergrowth.
- Tests: a stop till a time and a halt parsed, written back and held by the clock; the place (the
  camp, both squads, the dog, the boat); a day (out at 08:00, the halt, back by evening, the boat);
  the cost with and without the patrols.

## Phase AL — predators and fear

**Status: Done.** sim/fear.js (fire, torches, a burning area, smoke, the loudness at the animal, a
shout, men together, splashes, wounds; predatorThreat against courageOf), sim/animals.js (a big cat
backs off snarling, circles, comes again from another side up to three times, runs from a threat
far over its courage; every animal flees fire, thick smoke and a shot or a blast; soldiers shoot at
a predator or wave a torch: defendAgainst), sim/wounds.js (rounds hit animals and splash into the
water), render/animals.js (the snarl), player/walk.js (Z shouts; the animals know your fire torch).
test/predators.test.js.

- **What scares a predator off**, weighed against its courage (bolder the hungrier, less hurt).
- **Small animals** flee fire, smoke and noise their own ways and come out when it is quiet.
- Tests: a tiger attacks a standing man; turns from a torch and comes again from another side; from
  a gunshot; from a burning area; a soldier shoots at it; small animals flee a fire and come out
  again.

## Phase AM — sea life

**Status: Done.** models/seaLife.js (a sea life area: reef, coast, harbour, river mouth; its sharks,
schools, octopuses, plants; `reefCoast`), sim/seaLife.js (laid out on the real bed; schools as one
record with each fish on a spring to its slot; sharks that circle, bite and are turned by a splash or
a shot; an octopus that jets off in ink; jellyfish, crabs, rays), render/seaLife.js (plants
instanced in 16 m chunks swaying in the vertex shader; fish instanced per kind within 55 m; all
under the water's look), the `reef` scene, sea life round the camp island, the Fantasy world's
coasts and river mouth, the harbour, the lake island and the islet. test/seaLife.test.js.

- **Plants**: kelp, wrack, seagrass, coral, each on its own bed and depth.
- **Animals**: schools, bigger fish, an octopus, jellyfish, crabs, rays, a blacktip reef shark.
- Cost: ~0.1 ms a step for the sea life in node with the eye mid-scene; the plants instanced and
  culled by chunk.
- Tests: plants only under water on their own bed; a shark circles and bites a swimmer; a splash
  and a shot drive it off; a school scatters and regroups; an octopus jets off in ink; the cost.

## Phase AN — crowd figures and shader compiles

**Status: Done.** render/crowdFigures.js (one instanced low-poly human for the far people, its look
from the outfit, its walk in the vertex shader), render/figurePool.js (full figures built within a
budget each frame, the nearest first, pooled and made over for the next person), render/cityLife.js
(the city's far people as crowd figures), render/enemies.js (stand-ins while figures wait; the
flashlight pool and the flash-bang's light in the scene from the start; the figures' shaders
compiled ahead, warmUp), render/flashlights.js (an unused light's shadow not drawn), render/view.js
(shadows hidden rather than switched off by the adaptive quality; precompile for the screen and the
composer; the fire's light reach set by its spread, at least 30 m; a blast's flash up to 60 m).
test/crowdDraw.test.js. Open: while the figures load, a thrown man's stand-in flies upright;
`opLoading` is never reset. Listed in [People and AI: known limits](../../engine/people-and-ai.md#known-limits).

- **The lesson**: adding a light or toggling a light's `castShadow` recompiles every lit shader in
  the scene (twice with the composer's pass; 20–40 s in software, the page standing still): the
  lights are made up front and dimmed, shadows are hidden, and new shaders are compiled ahead
  ([Performance and rendering](../../engine/rendering/renderer-core.md#shader-compiles-lights-and-shadows-fixed-from-the-start)).
- Tests: the far people one instance each in their outfit's colours and walk phases; the far
  figure matching the full one; the build budget, the nearest first; pooled figures reused and made
  over.

## Phase AO — crash damage and the body

**Status: Done.** sim/crashDeform.js (the crush recorded by Δv, ~4 cm per m/s, front and rear apart,
crashes adding as energies, each blow kept; the crush of a point; the parts torn off by Δv: the
headlights, the bumper, the SUV's mirror and bonnet, flying on as bodies of their own, world.carParts;
coolant and oil puddles, stepLeak), sim/crashGlass.js (the laminated windscreen crazed by a head or
shattered, a hole torn by a body through it; the tempered side windows into cubes; the shatter's
sound), sim/bodyRagdoll.js (a man thrown out an articulated ragdoll in the sim's own physics world,
the car's cabin a kinematic hull shaped by its crush; throwBody out through the hole his head tears,
each part keeping its share of the Δv; at rest dead, critical or up after 6 s), sim/injury.js
(AIS by body region from each blow's speed or force, softened by what it hits; ISS, the outcome and
the health; beltInjuries, dashInjuries), sim/occupants.js (eject through throwBody; the injuries in
the seat), sim/suvParts.js (crashDamage: the crush, the tear-off, the top speed), render/crashDamage.js
(the mesh crushed once per crash, the torn parts hidden, the glass cut, the shattered windscreen's
web and hole, the airbags, the wheels toed and the body sagging, the puddles, the plume),
render/cars.js, operator/ragdoll.js (simBones: the sim's bones onto the figure), render/enemies.js
(the figure posed from m.body; the stand-ins seated in a car's seat, on a chair, sofa or bed, lying
along it, and climbing, before the figures load: posePlain, restPose, carRest),
render/crowdFigures.js (sitting, leaning, a ragdoll's torso turn), sim/inspectVehicles.js (the
injuries, the ISS and the state on the inspector). test/crashDamage.test.js,
test/bodyRagdoll.test.js, test/carCrash.test.js, test/carSeat.test.js, test/seatPose.test.js,
test/occupants.test.js. Supersedes AI's thrown man (ai/thrown.js) and its dents. Described in
[Vehicles: a crash](../../engine/vehicles/people-in-vehicles.md#a-crash-and-what-it-does-to-the-car).

- **The car**: crushed where it was hit as deep as its Δv, its pieces flying off, its glass
  crazed, shattered or cubed, its airbags out, its fluids running out under it.
- **The body**: out through the windscreen as a ragdoll of the rig's own bones, every blow on the
  way scored on the part it lands on; drawn where the sim has him, the stand-ins too.
- Tests: a 40 km/h wall crushes the front by the crush depth, the rear untouched, a second crash
  deeper; an offset blow its own side most; what comes off flies with the blow; the windscreen
  crazed, shattered, holed; drawn once per crash; the ragdoll the rig's, within its joints' limits;
  the injury thresholds; unbelted at ~40 km/h dead or critical, a slow bump unhurt, belted light
  injuries; the stand-ins seated in every seat, on a sofa, lying on a bed.

## Phase AP — the armour range

**Status: Done** (and its crew at war: ai/tankCrew.js; the voxel turret turning: sim/tankTurret.js; the lay with drag, the flying tracer, the bunker by its load paths). sim/tankDynamics.js (the turret at its drive's 40°/s, the gun at 4°/s within −9°
to +20°, laid by `c.td.lay` or by hand; the recoil and the hull's rock; a parked tank held),
sim/tankGun.js (the rounds flown: HE at 1050 m/s, APFSDS at 1700 under gravity and drag, in pieces
of at most 30 m against the voxels; HE breaking out the face and bursting, APFSDS through on a
penetration budget and spalling the back; `undermine`: what is left without a foot comes down; a
round lost beyond the world reported), sim/launchers.js (`tankFireControl`: the sector watch, laid
before each shot by the range's drop, fired when laid, loaded and clear; the rocket truck's pod laid
by its rockets' flight), rig/tankMesh.js (the turret and gun eased between steps, the recoil and
flash on the screen's clock), render/tankFx.js (tracers, the muzzle blast and dust, the impacts' fire,
smoke, dust and sparks, the exit's spall), models/tank.js (`ammo`), the `armourRange` scene (the
bunker 70 m off, the berm, a second tank filmed round its lap). test/armourRange.test.js,
test/military.test.js. Described in [Vehicles: the armour range](../../engine/vehicles/armour.md#the-armour-range).
Open: the bunker comes down only in part; the first shot costs a long step (365–514 ms); the lay
ignores drag; the tracer is a straight line, drawn after the hit; a crewed tank does not fire
([docs/TODO.md](../../engine/vehicles.md#known-limits)).

- **The gun**: traverse and elevation at their drives' rates, laid before each shot, the recoil.
- **The rounds**: real muzzle velocities, the drop and the drag, HE and APFSDS impacts on the
  voxels; nothing leaves the world without an impact (the berm).
- Tests: the traverse at 40°/s; the sector watch and the lay; the drop in the elevation and the
  rounds' speeds; the rounds hit the bunker; none lost; an HE round on concrete; an APFSDS through
  the bunker; the bunker down over the breach; the cost of a shot.

## Phase AQ — the Rig's overlays, agent kinds and sword clips

**Status: Done.** rig/overlays.js (`openSkillsOverlay`, `openAnimsOverlay`: the skill tree and the
animations full size, docked down the left, the figure live beside them; a skill clicked learnt and
shown, a clip clicked played, what is ruled out greyed with its reason), ui/overlay.js (`dock:
'left'`), rig/stage.js (the view moved over), rig/agentPanel.js (the Agent tab in its order: name,
kind, skills, gear, clothing and looks, animations; the squad designer), ai/agents.js (`KINDS`:
human, dog, animal, vehicle; `AGENT_PRESETS`; a squad's animals and vehicles its children),
editor/animations.js (`DOG_CLIPS`, `ANIMAL_CLIPS` by body, `VEHICLE_CLIPS`; the swords in the
Blades group, needing one), editor/skillTree.js (`treeSummary`), operator/rig.js (`swordGuard`,
`swordCut`, `swordThrust`, `walk_s`, `run_s`, `crouch_s`, `jump_s`, `SWORD_AS`), ai/soldier.js (the
knights and samurai fight with them), render/enemies.js (`setLooks`: the looks drawn in the world).
test/rigOverlay.test.js (with test/fakeDom.js, a DOM stand-in). Described in
[The editor: agents and squads](../../engine/editor/rig.md).

- **Overlays beside the figure**, not over it; the Skills and Animate tabs a summary and a button.
- **Every kind of agent**: a dog, an animal of any species, a vehicle, each with its own clips.
- **Swords in both hands**: on guard, the cut, the thrust, moving at the ready.
- Tests: the tree beside the figure, a skill learnt and shown; the animation cards and a clip
  played; clips ruled out with their reason; kind, skills and gear deciding the clips; looks on the
  figure; the Agent tab's order; the squad designer; a squad of every kind; the sword clips; the
  stand-ins sitting and climbing.

## Phase AR — furniture fire spread

**Status: Done.** sim/furniture.js (each part's surface heated by convection from the gas round it,
by every flame's radiation by distance and view, shaded by the voxels in the way, and by the hot
layer over it, `pointSourceFlux`, `layerFlux`; its thermal inertia from its material, piloted
ignition at its temperature; burning, a flame front over it, its heat up a Heskestad flame
column stopped at the first solid voxel, spread under the ceiling; a part over a half-floor cell
reads the room's own air), sim/farRadiation.js (`radiantSources`: the voxel fire's and the
furniture's flames gathered once a second), sim/simulation.js (the furniture's heat release in
`sim.stats.hrr`; the oxygen regions updated each air step while it burns). test/furnitureFire.test.js.
Described in [Furniture as bodies](../../engine/physics/rigid-bodies.md#furniture-as-bodies-simfurniturejs).
Open: in the furnished house's open living room the air model mixes the room top to bottom, no
hot layer forms and there is no flashover; water does not wet a part
([docs/TODO.md](../../engine/fire-and-air.md#limitations)).

- **Spread by radiation**: the sofa's fire reaches the armchair at its corner in ~30 s and the
  coffee table at ~61 s in a closed room; the next room through a door and the bedroom above a
  floor of boards stay cold.
- Tests: the armchair and the coffee table catch; the hot layer under the ceiling; the next room
  stays cold; `stats.hrr`; the oxygen regions; the point-source flux.

## Phase AS — the sea colossus and waves breaking with spray

**Status: Done.** models/seaColossus.js (the rock with barnacles and weed at the waterline, the
pedestal, the landing and steps, the sandstone giant with its torch and sword), tools/authoring/lands/dragonIsle.js
(`colossusGround`: the headland and the sunken spur), tools/authoring/lands/seaRocks.js (`causeway`, `waystone`, the
rocky coast), src/fantasyWorld.js (the `colossus` place, its signposts; scenes' `view.target`),
sim/waveSpray.js (the waterline and its faces, the incoming Gerstner waves shoaling, the impact's
momentum flux, the run-up, the overtopping, the spray as parcels of drops under gravity, drag, the
wind, eddies and evaporation), render/waveSpray.js (billowing soft particles by optical thickness,
forward scattering, a rainbow), render/ocean.js (`setSprayFoam`), sim/wading.js (the waves' orbital
velocity and the overtopping surge at a wader's feet), audio/physics.js (`waveImpactSound`), the
`seaSpray` scene. test/seaStatue.test.js, test/waveSpray.test.js. Described in
[The sea colossus](../../engine/world/fantasy-world.md#the-sea-colossus) and
[Waves breaking](../../engine/weather/waves-and-spray.md#waves-breaking-on-what-stands-in-the-sea).

- **The colossus**: a beacon over the sea off the great forest, a causeway awash out to it.
- **Spray**: every face standing in the sea takes the waves, the slam heard, the spray on the wind.
- Tests: the colossus a place of its own, with its alias; the statue in the sea at its depth; the
  waystone on the beach; the causeway wadeable out to the landing, the steps; the signposts both ways;
  the waterline found (not the beach, not a basement below the sea); the impact and run-up by the
  wave and the face; spray in a storm, none in a calm; drops ballistic with drag, downwind; the
  particle budget; a wave knocking a wader over; the sound; the costs; the seaSpray scene.

## Phase AT — sea life: dolphins and a whale

**Status: Done.** sim/cetaceans.js (a pod one record far off, its dolphins each in its own right
within 150 m; cruising, breathing, leaping on a ballistic arc, spins and breaches, bow-riding,
curiosity, fleeing a shot; the humpback's breaths, its fluke-up dive, breaches, pec and tail slaps,
clear of a boat; splashes S = v·L^¾, rings, foam and sound), render/cetaceans.js (lofted bodies and
fins, the fluke beats in the vertex shader, a countershaded clear-coat skin, the blows, the crowns of
drops), models/seaLife.js (`dolphins`, `podSize`, `whales`, `roam`), render/waterOptics.js
(`wSplashRings`), audio/physics.js (`cetaceanSplashSound`, `blowSound`); pods in the reef, round the
colossus, in the village bay and the camp island's waters. test/dolphins.test.js. Described in
[Dolphins and whales](../../engine/creatures/sea-creatures.md#dolphins-and-whales). Open: a dolphin
can stray ~55 m from its pod (the pod test fails now and then); the dolphins and the whale, and the
reef's GPU frame time, still to be looked at in a real browser
([ENG-24](engine-plan.md#tests-and-verification)).

- **Dolphins**: a pod of 3–8 swimming by fluke beats, up to breathe, leaping and in head first.
- **The humpback**: tall blows, the fluke up as it sounds, a breach that crashes down.
- Tests: the pod swims on together; the breaths; a leap's arc; a breach, a spin; the splashes
  scaled by speed and size; bow-riding; fleeing a shot; curious about a swimmer; the whale's
  blows, dive, breach and slaps; the cost.

## Phase AU — the AAA look, phase 1

**Status: Done.** render/mesher.js and render/worldSurface.js (the voxels meshed per 16³ chunk:
surface nets on a blurred density for the ground, dual contouring for what keeps its edges; meshed
again only where the occupancy changes, within a budget a frame; far chunks coarser, no cracks),
render/pbr.js and render/pbrBake.js (26 procedural materials baked on the GPU into texture arrays,
triplanar, hex-tiled, weathered; `material(name, opts)` for modelled meshes; mipmaps made by hand),
render/post.js (GTAO, the flames before the bloom, bloom, ACES, a grade, SMAA or FXAA, switched,
never added), render/quality.js (ultra … lowest, auto), render/view.js (the sky as image-based
light, the sun's shadow fitted round the view; `?cam=&look=` for the start camera),
render/voxels.js (the simulation's colour, char, wet and heat on the surface's vertices),
ui/settings.js (*Graphics › World surface*). Tuned on the Fantasy world's village.
test/worldSurface.test.js. Described in
[The world drawn](../../engine/performance-and-rendering.md#the-world-drawn-smooth-textured-surfaces-over-the-voxels).

- **Surfaces**, not cubes: slopes for the ground, corners and ridges kept for walls and roofs.
- **Materials** that do not repeat, weathered; the simulation still drawn on them.
- **The frame**: image-based light, a fitted shadow, ambient occlusion, bloom, a filmic grade.
- Tests: a cube closed and sharp, a sphere smooth, terrain steps a slope; chunks rebuilt only where
  changed, no cracks between them; colour, char, wet and heat on the vertices; the materials'
  mapping; the quality presets.

## Phase AV — the AAA look on the other scenes

**Status: Done (2026-11-30), with what's left below.** Phase AU was tuned on the village; AV went
scene by scene.

- **The great forest** (done): render/forestFloor.js (the floor under the crowns: leaf or needle
  litter in patches, the grass left out there, mossy rock tops), render/pbr.js and
  render/pbrBake.js (`leafLitter`, `needleLitter`, `barkPine`; the oak's bark made again: ridges,
  fissures, lichen), render/trees.js (the bark from the library on the tree at rest, moss up its
  foot, char and embers from the simulation; the leaf cards drawn finer, their normals bent from the
  crown's middle, the sun through them; the bark's segments 16 triangles, were 40), render/grassFur.js,
  render/worldSurface.js (the floor per vertex; the first meshing at 120 ms a frame, the cubes no
  longer on the screen for minutes). test/worldSurface.test.js. Described in
  [The world drawn](../../engine/performance-and-rendering.md#the-world-drawn-smooth-textured-surfaces-over-the-voxels).
- **The great forest, polished** (done): the trunks round close by (16 sides within 8 m of a
  batch, 8 beyond; low keeps 8) and each segment tapered into the one going on from it (no step);
  the oak's bark paler and lit, its lichen soft crusts (no white specks); the terraces relaxed into
  slopes (render/mesher.js `RELAX`) and the textures on steep faces projected by the face (no
  streaks); the river's mist as a volume over the frame written (render/weatherZones.js `GroundFogPass`:
  fading with depth and height) but off for now (on high it drew the forest dark: open); a fire's light held at its own size and the
  bloom only over its threshold, clamped (the white cloud over a few hot voxels remains: it is the
  steam particles, open).
- **The city** (done): its carriageways and car parks asphalt, its pavements and platforms paving
  slabs, its lawns grass (render/worldSurface.js `streetLayer`, from the streets' concrete by colour
  and lie; render/pbrBake.js `asphalt`, `paving`); its windows dark glass that mirrors the sky; its
  decals from its voxels (render/decals.js `voxelDecals`: grime from every window's sill, the
  eaves' run under the walls' tops, soot over the openings once burnt). No draw call added.
  test/aaaPolish.test.js. Described in
  [The world drawn](../../engine/performance-and-rendering.md#the-world-drawn-smooth-textured-surfaces-over-the-voxels)
  (*The polish after the great forest*).
- **Scanned materials, the bake, the fog, the steam, the city's furniture** (written; not yet
  seen in the browser: the machine was saturated): 24 scanned CC0 sets (Poly Haven, ambientCG) in
  assets/textures/ (18 MB; scripts/fetch-textures.mjs, manifest, README, LICENSE) copied into the
  arrays by one shared program (render/pbrScans.js), the procedural layer the fallback
  (`?scans=0`); the bake lazy (only the layers a scene asks for, `pbrWant`/`pbrTick`) and the
  procedural layers cached in IndexedDB (a second visit: 26 layers from the cache, no compile);
  the fog volume on (the renderer cleared the frame before its blend; its ground was the crowns'
  tops); steam as wisps (`steamDepth`); the bark filled under the canopy; riverPatrol facing the
  camp; the city's road markings as decals (render/cityMarks.js), its lamp posts, bins, benches,
  bollards, roof plant (AC units, vents, skylights) and window frames and sills
  (render/cityProps.js), its flat roofs ballast gravel. test/aaaPolish.test.js. Described in
  [The world drawn](../../engine/performance-and-rendering.md#the-world-drawn-smooth-textured-surfaces-over-the-voxels).
- Open (moved from docs/TODO.md on 2026-11-28; phase AU built the look and tuned it on the Fantasy
  world's village; the great forest and the city done; the main materials now scanned CC0 sets,
  render/pbrScans.js): the materials, their mapping and weathering scene by scene (the camp
  island, the carrier, the interiors); the village's default camera loads the great forest; the
  frame time on integrated GPUs (the great forest ~100–200 ms a frame on Intel UHD at high, the
  city ~70 ms; the dock 137 ms on high with the machine loaded); the medium and low tiers not yet
  made cheaper. **Written but not yet seen in the browser** (the machine was saturated; check
  them): the scanned sets' look at the dock, in the great forest and in the city (and the bake's
  wall time with them: one run measured 182 s with 14 scans and 10 cached layers while the page
  itself took 590 s to load; `PBR_BAKE.split` says where it goes); the city's road markings
  (render/cityMarks.js), its street furniture, roof plant and window frames (render/cityProps.js:
  the frames do not recess the pane, there is no reveal yet) and its flat roofs as gravel; the
  fog volume on (render/weatherZones.js: the clear before its blend and the ground under the
  trees mended); the steam as wisps (render/smoke.js `steamDepth`); the bark's fill under the
  canopy; riverPatrol facing the camp. The ground's terraces of 3 or more voxels are now laid onto
  a height field blurred over 17×17 columns (render/mesher.js groundOf: soil, grass, sand, gravel;
  meshing a ground chunk ~2–3× slower); the parked cars of the yards (world.cars at rest) are
  now shaped bodies over their hidden voxels, as the city's traffic (render/carShape.js, branch
  cars2: see the winter car item); still open: the
  armour range not yet dressed (its tests' lines of fire), the tank field's trees (at its metre
  voxels a tree is a few leaf voxels: none planted), the city's entrance canopies (left out at
  its 1 m grid: to draw instead); the pine and needle-litter textures smear past ~10 m (to check again
  with the scans); its opening camera (to check: the TODO had it in a crown).
- **The other scenes** (done 2026-11-30, branch `aaaScenes`; node-tested, not yet seen in the
  browser): render/pbr.js and render/pbrBake.js `nonSkid` (the carrier's flight deck: its deckSteel
  was bare polished steel), `paintedSteel` (the island, bulkheads, deckheads, pipes; the hull drawn
  round the slice, render/hull.js; the camp's doors, tanks, gate post) and `floorTiles`;
  models/voxelizer.js mode `'finish'` (a surface drawn as another layer, its voxels untouched; with
  a material, only that one's cells): the furnished house plastered inside, its ceilings, an oak
  floor in the living room, tiles in the kitchen and hall; the armour range's grass either side of
  its firing lane in the ground's own layer and the meadow round it; the tank field's tree lines
  past its long sides (render/edgeTrees.js: each kind grown once in a small world at 0.25 m and
  copied into one TreeBatch); the city's entrance canopies on its metre grid (render/cityProps.js);
  the bake's cache keyed per layer (`bakeSourceOf`: a layer added no longer bakes the rest again).
  test/aaaScenes.test.js. Described in
  [The world drawn](../../engine/performance-and-rendering.md#the-world-drawn-smooth-textured-surfaces-over-the-voxels)
  (*The other scenes*).
- **Cheaper medium and low tiers** (done 2026-11-30): render/detailCull.js (`detailPx`, `shadowPx`:
  under a pixel or two not drawn, a few pixels across no shadow; medium, low, lowest),
  render/waterMirror.js `mirrorDue` (`mirrorEvery`: the planar mirror kept 1–3 frames on medium and
  below, at once on a cut or a turn), low and lowest nearer (figures, leaf cards, cover, flames,
  smoke steps, spray, mirror size, ocean). Measured on the Intel UHD: the city's frame is the mirror
  and the pixels' shading, not the post passes or the shadow (each switched off: no change); the
  forest's draws 1090 → 843 at medium, the low dock 83 → 50 ms. test/aaaScenes.test.js,
  test/qualityTiers.test.js. The table is in
  [Known limits](../../engine/rendering/costs-and-limits.md#step-and-frame-times).
- What's left: the dressed scenes seen in the browser (the carrier's deck and hull, the house's
  rooms, the camp, the range, the tree lines, the canopies) and captures before and after; the
  frame times again on a quiet machine with mirrorEvery in (the city at medium and low, the house);
  the medium tier's own shading cheaper (a dynamic resolution under the tier's scale); the great
  forest's fog volume at medium drew a dark screen-aligned band on the path and a stipple
  (base-medium-greatForest, not yet looked into); the items still **written but not yet seen** above.

## Phase AW — the frigate: her layout, model and drawing

**Status: Done.** src/vehicles/ship/frigateLayout.js (`frigateLayout()`: the contract every other part reads,
plain numbers: the hull's half-breadths, the decks, ladders, masts and yards, 14 sails, 262 lines on
302 pins, 36 guns with their ports and crews' spots, the capstan, the anchors and cables, the crew's
stations, the walk colliders), models/frigate.js (her voxels: 210 000 at 0.25 m, hidden),
render/frigate.js and render/frigateHull.js (the hull planked strake by strake, the stern and the
bow, the decks, the rig, the lines as one instanced tube, the sails' grids; `FrigateDrawing` with
its setters for the simulation; `FRIGATE_LOD`), src/fantasyWorld.js (the `frigate` place in the bay,
`?scenario=frigate`; the boat out from the landing stage). test/frigate.test.js. Described in
[Vehicles: the frigate](../../engine/vehicles/frigate.md#the-frigate).

- **A Spanish frigate of the 1780s** after the Fregata Siglo XVIII: 46.2 m on deck, 26 eighteen-pounders.
- **Walkable**: her decks, ladders and gun deck as voxels; the hull and rig drawn over them.
- **Cost**: 58 draw calls close by, 43 at the far level; 374 000 triangles.
- **The rigging far off**: its lines never under 0.75 px, faded by their coverage
  (render/frigate.js `linesNoSparkle`; not yet seen in the browser).
- What's left: seen from far off the hull rides high with the keel showing and the frozen hull
  drawing shows dark gaps at ~280 m
  ([docs/TODO.md](../../engine/vehicles.md#known-limits)).

## Phase AX — the frigate's sails and the wind, her hull afloat

**Status: Done.** src/vehicles/ship/sails.js (each sail cloth near the camera: position-based dynamics on an
8 × 8 grid, the apparent wind's pressure on each panel by its angle of attack, shaking and aback; one
flat panel far off; the yards braced), src/physics/floating/hullDynamics.js (six degrees of freedom on ~4 300
cells of her hull on the weather's waves, her resistance, leeway, the rudder as a foil),
src/vehicles/ship/frigateSim.js (`Frigate`: her controls at their hauling rates, `ship.state`),
src/vehicles/ship/frigateWorld.js (`stepFrigates`; held to her voxels, or under way with her decks a walk
body, sim/walkBodies.js `R`; warped back into her berth), src/vehicles/ship/frigateDecks.js,
render/frigateSail.js. test/frigateSails.test.js, test/frigateWorld.test.js, test/frigateDecks.test.js.
Described in [Vehicles: the frigate under sail](../../engine/vehicles/frigate.md#under-sail-her-simulation-srcvehiclesshipfrigatesimjs).

- **The points of sail emerge**: a beam reach at 7.5 kn in 12 m/s; close-hauled no closer than 60–70°.
- **Under way**: her voxels taken up, her decks a moving walk body you ride; warped back to her berth.
- **Cost**: ~2.5–3 ms a step near the camera, ~0.2–0.3 ms far; ~10 ms at the world's 0.2 s steps.
- **Places follow her** aboard (main.js `followShip`, `carryFrigate`); her place's portals ride with
  her; round shot, rockets and arrows meet her hull under way (her stashed voxels broken or heated:
  the hole at her berth); not under way with a fire aboard; her way off her at a crawl (a linear drag
  under 1.5 m/s). test/frigateUnderWay.test.js.
- **One sea across the places** (2026-11-30): the waves' phases from the place's origin in the world
  of places (sim/buoyancy.js `waveSpectrum`, render/ocean.js `uSeaOrigin`): carried into the next
  place she is within a centimetre of where she would have been (before: her heave up to 1.7 m and
  her roll 9° off, the drawn sea shifted); her drawing carried with her, not built again
  (render/props.js `FRIGATE_DRAWN`: the ~0.35 s hitch gone). test/frigateSeaway.test.js.
- What's left ([docs/TODO.md](../../engine/vehicles.md#known-limits)): the place changes with her only when you
  are aboard; she yaws hard wearing in a beam sea; the change of place not yet seen in the browser.

## Phase AY — the rigging under load

**Status: Done.** src/vehicles/ship/rigging.js (`rigTensions`: every line's tension from the sails' forces and
the masts' loads into the standing rigging; `sagLine`: each line a shallow catenary along its leads
as they are now). test/frigateSails.test.js. Described in
[Vehicles: the frigate under sail](../../engine/vehicles/frigate.md#under-sail-her-simulation-srcvehiclesshipfrigatesimjs).

- **The weather shrouds taut, the lee ones in a curve, an eased sheet in a bight.**
- What's left: nothing of its own (the rigging's sparkle far off is phase AW's).

## Phase AZ — the anchors and the capstan

**Status: Done.** src/vehicles/ship/anchors.js (the bower falling through the air and the sea, the cable
running out, a catenary on the bottom, holding by its weight and bedding in, dragging; the capstan's
drum, its torque and pawls, weighing at the men's rate). test/frigateAnchor.test.js. Described in
[Vehicles: the frigate under sail](../../engine/vehicles/frigate.md#under-sail-her-simulation-srcvehiclesshipfrigatesimjs).

- **Swinging to her anchor** head to the wind, and to a new wind; weighed turn by turn, stalled by
  too weak a crew.
- What's left: the pawls' clicks are counted (`capstan.clicks`) but not heard.
