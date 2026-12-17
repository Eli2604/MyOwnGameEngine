# Plan 3 — the forest of the valley, vegetation in the terrain editor, people among the plants

Status: phases M–Y **done**; Z **done**; AA–AU **done** (remainders open: AH's cranes and carriers moving, residents riding the buses; AI's getting out of a car, a tank commander in his hatch, the plain car's footwell, the SUV's ram speed; AJ's shop shutters, the player's riot gear, car thieves seen driving off, the crowd's pathfinding; the step times of the great forest, the city, motocross and the rainy yard; AP's bunker only partly collapsing and its first shot's long step; AR's living room forming no hot layer; AT's dolphin straying from its pod); AV, the AAA look on the other scenes, **done** (2026-11-30; the dressed scenes not yet seen in the browser); AW–BH **done** (the frigate: her model, sails and hull, rigging, anchors and capstan, guns, crew, sailing master, under way; the railway; hull spray; open boats afloat; the animation editor; custom animations; remainders open: what is not done under way, her crew's sounds and staves, open boats beam on in a gale); BI–BM **done in node, mostly not yet seen in the browser** (BI the sea battle and its tactics, BJ the kraken (seen), BK voyages, BL the docks and the shipyard (the quay seen), BM the intro movie); BN–BU **done in node, mostly not yet seen in the browser** (BN ballistics and the sea's sounds (the range seen), BO the forests' creatures, BP the forest floor, BQ hail, BR the castle's court and approach, BS the submarine, BT the great hall and the king's feast, BU the game layer); BV–CI, the requests of 2026-11-23 and after, **done** (CF, the quality audit, partly; BZ, CD and CH in node only, not yet seen or heard in the browser; the others seen): BV faces, BW clouds, BX shores and dunes, BY water-shy animals, apes and fish, BZ the dog's scent, CA the soldiers' window entry, blocked ways, laser marks and flares, CB mirrors, glass and the light as senses, CC security cameras, CD creaking wood, CE exhaust and the car in winter, CF the quality tiers, CG the office raid film, CH the road, the weather and the wind on a car, CI the night's light and the fixes after verify7; CJ–CT, the requests of 2026-11-27 and after, **done** (CS Groups and parts of CP the winter look, CM's bare body and CQ's new bikes not yet seen in the browser): CJ the top bar in two levels, CK the Rig around named agents, its panels and hit zones, CL editing any animation and parkour against its obstacles, CM sculpting phases 1–4 and the sculpt look (phase 4, cloth by patterns, done 2026-11-28; 5 open), CN the terrain take-over, CO gravity and time zones and their spells, CP the winter look and what the wind carries, CQ riders, bikes and the kit, CR the office look and the film light, CS Groups, CT Objects; CU the night sky **being built**. The open items, in order, are in [docs/TODO.md](../TODO.md); what each built phase has left is under its phase below.

Branch `plan-humans-world`, after [PLAN2.md](PLAN2.md) (phases A–I built, J–L open then; K and L since built). This plan
takes the vegetation further: a whole forest that changes with the climate up a valley, the
terrain editor painting vegetation on its own, and people that move through the plants and
are heard doing it. Each piece: implement, node tests, a browser check where it is visual,
commit; the full suite at each phase end.

## Phase M — a forest across the Fantasy world's valley

**Status: Done.** In the Fantasy world (`?scenario=greatForest`, src/fantasyWorld.js) and the terrain editor (models/vegetation.js).

- **The forest** fills the valley of the Fantasy world (`src/fantasyWorld.js`,
  `models/fantasyIsland.js`), from the river up to the mountains, instead of the one stand in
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
ai/squad.js nav grid: no crossing too fast and deep), the player (walk/walk.js), the rings drawn on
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
sit, lie, sniff, bark, bite, pant), a dog holding you slows you (walk/walk.js); the K9 scene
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
shot ×0.3 the spread), walk/walk.js (P: held; the echo vision, the dulled sound), main.js (the world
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
where it runs, no vault or climb across it: they go round), walk/walk.js (you get over, slowly,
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
riding a saddled horse (ai/riding.js, walk/horseRide.js; the 'Riding a horse' skill). After them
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
clips, walk/bikeRide.js (you riding), the `motocross` scene. test/motorcycle.test.js.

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
moored ship, stacks, straddle carriers, reefers, rail spur, gate); src/city/layout.js, plan.js,
furnish.js, cityPlace.js, models/cityBuilding.js, models/cityStreets.js (the city: its roads and blocks,
its buildings as shells in the city's place, each one's inside a place of its own on a 0.2 m grid,
furnished floor by floor); src/city/life.js, streets.js, indoor.js, traffic.js, render/cityLife.js (the
residents' days and nights by the world's clock, fleeing danger and calling the services, the traffic
by lanes, lights and give-ways, the near ones people and cars of the world). test/portCity.test.js,
test/cityBuildings.test.js, test/cityLife.test.js. Then (branch cityLive): the harbour at work
(src/harbour/terminal.js, render/terminal.js: the gantry cranes discharging and loading the ship at
her berth by a scheduler of calls, the straddle carriers between the apron and the yard;
test/portTerminal.test.js: PLAN2 J) and the residents riding the buses (src/city/life.js `byBus`:
waiting at the stop, aboard, off by where they go; test/cityLife.test.js). (The seats and beds:
the residents sit and sleep on the furniture's bodies where they are, life.js `onFurniture`.)
Built by three domain agents (the user's request
of 2026-11-18: "a whole city next to the dockyards, with a highway linking both… every building,
apartment with levels, furniture, stairs, doors, windows, bookshelves… and people really live in it,
have day and night chores and traffic").

- **Scenery** (branch portWorld): the Port city world (src/portCity.js, scene `portCity`): the harbour
  after Antwerp's container terminal (PLAN2 J: quays, gantry cranes, stacks, a ship, the gate, rail), a
  dual-carriageway highway with an interchange, and the city's place, with portals between them.
- **Modelling** (branch cityBuildings): src/city/layout.js (roads with lanes, blocks, buildings by
  district with floors, entrances and units: the contract the others use), models/cityBuilding.js (the
  shell and, near the player, every floor: stair core, corridors, flats with rooms, doors, windows and
  furniture: beds, sofas, kitchens, bathrooms, bookshelves; offices, shops), src/city/cityPlace.js.
- **Simulation & AI** (branch cityLife): src/city/life.js (residents with a home, a job and a day and
  night schedule by the world's clock; fleeing danger), src/city/traffic.js (lanes, lights, give-way,
  queues, parking, buses), full agents and cars near the player only, the rest along their routes.

## Phase AI — crashes and the seated driver

**Status: Done** (getting out too: exitSequence, carExit; the commander in his hatch; the plain car's footwell; the ram at speed). sim/occupants.js (crashWatch: the Δv of the whole pulse, from the fastest speed of
the 0.15 s before it to where the drop ends, not its first frame; the man thrown out starts clear of
the car over the bonnet and flies as a thrown man's body, ai/thrown.js and sim/thrown.js; boarding
round the car by its corners, aroundCar, ducking at the door, SIT_DUCK), sim/suvParts.js (crashDamage:
the crumple zone, the radiator, the airbags, the engine, the wheel at the corner it hit, by Δv for
any car, a tank's over its armour; wreckInput: a top speed, a pull, a drag on whoever drives;
stepWreck: steam and smoke, a seized engine), render/cars.js (the crushed nose or tail as dents on
any car, the burst windscreen crazed and holed), walk/carDrive.js (the crash's harm on the HUD),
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

**Status: Done.** src/city/police.js (patrol cars round their beats, two by day and four at night, a
new crew at each shift change; felonies by a few residents: burglary, car theft, robbery, assault;
the calls, the dispatch with lights and siren, the officers who question, search, chase and arrest;
the cells; your own crimes), src/city/riot.js (a crowd on an avenue as one group: gathering,
marching, smashing, burning, looting; the riot police in vans, the shield line, tear gas, snatches,
dispersal; startRiot, `?riot=N`), src/city/crowd.js (the people on foot who are not residents,
straight to their goals; the nearest 24 within 70 m people of the world), src/city/traffic.js
(patrolLoop, yieldTo: cars pull over for a siren), src/city/life.js (holdResident, releaseResident),
operator/rig.js (the police, riot police and rioter outfits), render/cityLife.js (the livery, light
bars, the vans), src/story/examples.js riotStory, src/story/runner.js (the `riot` action), story.js
(the city's events), main.js (`?mode=story`, `?riot=`). test/cityPolice.test.js, test/riots.test.js.
Then (branch cityLive): the shops' roller shutters drawn, coming down, forced, up again (riot.js
`shutShop`, render/cityLife.js); riot gear for the player (a shield and a helmet from a riot van or
the station: riot.js `riotKitNear`, `riotGearHit`, walk/walk.js); a car thief seen at the wheel of
the stolen car (police.js `thiefAtWheel`, traffic.js `setDriver`); the crowd's agents round the
buildings in their way (crowd.js `pathFor`). test/riots.test.js, test/cityPolice.test.js,
test/crowdPaths.test.js. Then (branch crowdsVoyages): the crowd's agents round each other and the
cars standing still (crowd.js `steer`, `avoidCrowd`, `AVOID`: velocity obstacles between them, a
car's box gone round by its nearer corner, the overlaps undone after each step, through them a while
when they get no nearer); a stolen car chased on the road (src/city/pursuit.js: the patrol car after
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
07:45, the clock a minute a second), models/fantasyIsland.js (the river's south bank), models/riverCamp.js
(two tents, the fire, sandbags, a jetty, a footbridge on piles), ai/patrol.js (a stop held till a
time of day by the sky's clock, LATE_H; a halt with sentries in a ring round the leader), sim/boatPatrol.js
(a boat on a drawn route from its berth, by day, made fast between rounds; the helmsman fires and
reports what he sees on the radio), ai/enemies.js (a route out of deep still water, a river forded
only where safeToWade; a voxel of ground a step in a coarse place, no corner cut, a step down off a
perch; a long leg planned again), sim/dogs.js (the dog ranging ahead of the point man),
editor/patrolPanel.js (Hold till, Halt; boats' routes). test/riverPatrols.test.js.
Open: the great forest's step (~180 ms) and its opening camera inside a
tree crown; the riverPatrol camera facing away from the camp; the camp fire's smoke a large white
cloud over the tents. Listed in [Performance and rendering: known limits](../engine/performance-and-rendering.md#step-and-frame-times) and [the engine plan](engine-plan.md#performance-and-culling).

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
water), render/animals.js (the snarl), walk/walk.js (Z shouts; the animals know your fire torch).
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
`opLoading` is never reset. Listed in [People and AI: known limits](../engine/people-and-ai.md#known-limits).

- **The lesson**: adding a light or toggling a light's `castShadow` recompiles every lit shader in
  the scene (twice with the composer's pass; 20–40 s in software, the page standing still): the
  lights are made up front and dimmed, shadows are hidden, and new shaders are compiled ahead
  ([Performance and rendering](../engine/performance-and-rendering.md#shader-compiles-lights-and-shadows-fixed-from-the-start)).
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
[Vehicles: a crash](../engine/vehicles.md#a-crash-and-what-it-does-to-the-car).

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
test/military.test.js. Described in [Vehicles: the armour range](../engine/vehicles.md#the-armour-range-the-tanks-gun-the-rocket-truck-the-naval-launcher).
Open: the bunker comes down only in part; the first shot costs a long step (365–514 ms); the lay
ignores drag; the tracer is a straight line, drawn after the hit; a crewed tank does not fire
([docs/TODO.md](../engine/vehicles.md#known-limits)).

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
[The editor: agents and squads](../engine/editor-and-tools.md#agents-and-squads-the-rig).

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
Described in [Furniture as bodies](../engine/physics-and-sound.md#furniture-as-bodies-simfurniturejs-plan2-k).
Open: in the furnished house's open living room the air model mixes the room top to bottom, no
hot layer forms and there is no flashover; water does not wet a part
([docs/TODO.md](../engine/fire-and-air.md#limitations)).

- **Spread by radiation**: the sofa's fire reaches the armchair at its corner in ~30 s and the
  coffee table at ~61 s in a closed room; the next room through a door and the bedroom above a
  floor of boards stay cold.
- Tests: the armchair and the coffee table catch; the hot layer under the ceiling; the next room
  stays cold; `stats.hrr`; the oxygen regions; the point-source flux.

## Phase AS — the sea colossus and waves breaking with spray

**Status: Done.** models/seaColossus.js (the rock with barnacles and weed at the waterline, the
pedestal, the landing and steps, the sandstone giant with its torch and sword), models/fantasyIsland.js
(`colossusGround`: the headland and the sunken spur), models/seaRocks.js (`causeway`, `waystone`, the
rocky coast), src/fantasyWorld.js (the `colossus` place, its signposts; scenes' `view.target`),
sim/waveSpray.js (the waterline and its faces, the incoming Gerstner waves shoaling, the impact's
momentum flux, the run-up, the overtopping, the spray as parcels of drops under gravity, drag, the
wind, eddies and evaporation), render/waveSpray.js (billowing soft particles by optical thickness,
forward scattering, a rainbow), render/ocean.js (`setSprayFoam`), sim/wading.js (the waves' orbital
velocity and the overtopping surge at a wader's feet), audio/physics.js (`waveImpactSound`), the
`seaSpray` scene. test/seaStatue.test.js, test/waveSpray.test.js. Described in
[The sea colossus](../engine/world-and-places.md#the-sea-colossus-the-fantasy-world) and
[Waves breaking](../engine/weather-sky-water.md#waves-breaking-on-what-stands-in-the-sea-and-their-spray).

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
[Dolphins and whales](../engine/walk-through-and-creatures.md#dolphins-and-whales). Open: a dolphin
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
[The world drawn](../engine/performance-and-rendering.md#the-world-drawn-smooth-textured-surfaces-over-the-voxels).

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
  [The world drawn](../engine/performance-and-rendering.md#the-world-drawn-smooth-textured-surfaces-over-the-voxels).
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
  [The world drawn](../engine/performance-and-rendering.md#the-world-drawn-smooth-textured-surfaces-over-the-voxels)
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
  [The world drawn](../engine/performance-and-rendering.md#the-world-drawn-smooth-textured-surfaces-over-the-voxels).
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
  [The world drawn](../engine/performance-and-rendering.md#the-world-drawn-smooth-textured-surfaces-over-the-voxels)
  (*The other scenes*).
- **Cheaper medium and low tiers** (done 2026-11-30): render/detailCull.js (`detailPx`, `shadowPx`:
  under a pixel or two not drawn, a few pixels across no shadow; medium, low, lowest),
  render/waterMirror.js `mirrorDue` (`mirrorEvery`: the planar mirror kept 1–3 frames on medium and
  below, at once on a cut or a turn), low and lowest nearer (figures, leaf cards, cover, flames,
  smoke steps, spray, mirror size, ocean). Measured on the Intel UHD: the city's frame is the mirror
  and the pixels' shading, not the post passes or the shadow (each switched off: no change); the
  forest's draws 1090 → 843 at medium, the low dock 83 → 50 ms. test/aaaScenes.test.js,
  test/qualityTiers.test.js. The table is in
  [Known limits](../engine/performance-and-rendering.md#step-and-frame-times).
- What's left: the dressed scenes seen in the browser (the carrier's deck and hull, the house's
  rooms, the camp, the range, the tree lines, the canopies) and captures before and after; the
  frame times again on a quiet machine with mirrorEvery in (the city at medium and low, the house);
  the medium tier's own shading cheaper (a dynamic resolution under the tier's scale); the great
  forest's fog volume at medium drew a dark screen-aligned band on the path and a stipple
  (base-medium-greatForest, not yet looked into); the items still **written but not yet seen** above.

## Phase AW — the frigate: her layout, model and drawing

**Status: Done.** src/ship/frigateLayout.js (`frigateLayout()`: the contract every other part reads,
plain numbers: the hull's half-breadths, the decks, ladders, masts and yards, 14 sails, 262 lines on
302 pins, 36 guns with their ports and crews' spots, the capstan, the anchors and cables, the crew's
stations, the walk colliders), models/frigate.js (her voxels: 210 000 at 0.25 m, hidden),
render/frigate.js and render/frigateHull.js (the hull planked strake by strake, the stern and the
bow, the decks, the rig, the lines as one instanced tube, the sails' grids; `FrigateDrawing` with
its setters for the simulation; `FRIGATE_LOD`), src/fantasyWorld.js (the `frigate` place in the bay,
`?scenario=frigate`; the boat out from the landing stage). test/frigate.test.js. Described in
[Vehicles: the frigate](../engine/vehicles.md#the-frigate-srcshipfrigatelayoutjs-modelsfrigatejs-renderfrigatejs).

- **A Spanish frigate of the 1780s** after the Fregata Siglo XVIII: 46.2 m on deck, 26 eighteen-pounders.
- **Walkable**: her decks, ladders and gun deck as voxels; the hull and rig drawn over them.
- **Cost**: 58 draw calls close by, 43 at the far level; 374 000 triangles.
- **The rigging far off**: its lines never under 0.75 px, faded by their coverage
  (render/frigate.js `linesNoSparkle`; not yet seen in the browser).
- What's left: seen from far off the hull rides high with the keel showing and the frozen hull
  drawing shows dark gaps at ~280 m
  ([docs/TODO.md](../engine/vehicles.md#known-limits)).

## Phase AX — the frigate's sails and the wind, her hull afloat

**Status: Done.** src/ship/sails.js (each sail cloth near the camera: position-based dynamics on an
8 × 8 grid, the apparent wind's pressure on each panel by its angle of attack, shaking and aback; one
flat panel far off; the yards braced), src/ship/hullDynamics.js (six degrees of freedom on ~4 300
cells of her hull on the weather's waves, her resistance, leeway, the rudder as a foil),
src/ship/frigateSim.js (`Frigate`: her controls at their hauling rates, `ship.state`),
src/ship/frigateWorld.js (`stepFrigates`; held to her voxels, or under way with her decks a walk
body, sim/walkBodies.js `R`; warped back into her berth), src/ship/frigateDecks.js,
render/frigateSail.js. test/frigateSails.test.js, test/frigateWorld.test.js, test/frigateDecks.test.js.
Described in [Vehicles: the frigate under sail](../engine/vehicles.md#the-frigate-under-sail-srcship-sails-rigging-hull-anchors-guns).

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
- What's left ([docs/TODO.md](../engine/vehicles.md#known-limits)): the place changes with her only when you
  are aboard; she yaws hard wearing in a beam sea; the change of place not yet seen in the browser.

## Phase AY — the rigging under load

**Status: Done.** src/ship/rigging.js (`rigTensions`: every line's tension from the sails' forces and
the masts' loads into the standing rigging; `sagLine`: each line a shallow catenary along its leads
as they are now). test/frigateSails.test.js. Described in
[Vehicles: the frigate under sail](../engine/vehicles.md#the-frigate-under-sail-srcship-sails-rigging-hull-anchors-guns).

- **The weather shrouds taut, the lee ones in a curve, an eased sheet in a bight.**
- What's left: nothing of its own (the rigging's sparkle far off is phase AW's).

## Phase AZ — the anchors and the capstan

**Status: Done.** src/ship/anchors.js (the bower falling through the air and the sea, the cable
running out, a catenary on the bottom, holding by its weight and bedding in, dragging; the capstan's
drum, its torque and pawls, weighing at the men's rate). test/frigateAnchor.test.js. Described in
[Vehicles: the frigate under sail](../engine/vehicles.md#the-frigate-under-sail-srcship-sails-rigging-hull-anchors-guns).

- **Swinging to her anchor** head to the wind, and to a new wind; weighed turn by turn, stalled by
  too weak a crew.
- What's left: the pawls' clicks are counted (`capstan.clicks`) but not heard.

## Phase BA — the guns

**Status: Done.** src/ship/guns.js (the drill in order, each step refused with its reason out of
order; the shot at 480 m/s with drag by its Mach number, splashes and ricochets on the sea, solid
shot through the voxels; the recoil against the breeching; the reaction on the ship).
test/frigateGuns.test.js. Described in
[Vehicles: the frigate under sail](../engine/vehicles.md#the-frigate-under-sail-srcship-sails-rigging-hull-anchors-guns).

- **A broadside of 13** rocks her ~0.5°; first graze ~330 m fired level, 1 550 m at 5°.
- **Drawn at range**: the splashes as columns of water wherever the spray is drawn (900 m), a few
  big parcels far off (sim/waveSpray.js `emitColumn`); the muzzle flash a glare of additive points
  never under 5 px (render/frigateSail.js `makeGlare`). test/frigateFx.test.js.
- What's left: nothing of its own.

## Phase BB — the frigate's crew

**Status: Done.** src/ship/crew.js (`Crew`: fifty men walking their ways and aloft, set to work by
`crew.order`: sails set and furled by topmen and gangs, braced, the anchor let go and weighed at the
capstan, the gun crews' drill, the routine, idle duties), src/ship/crewClips.js (their clips as
custom clips in the group Ship), render/frigateCrew.js (full figures in the `sailor` outfit near, the
instanced crowd figure farther; their IK poses on what they work), ui/frigateOrders.js (the orders
panel, `\`). test/frigateCrew.test.js. Described in
[Vehicles: the frigate's crew](../engine/vehicles.md#the-frigates-crew-srcshipcrewjs-srcshipcrewclipsjs-renderfrigatecrewjs).

- **Nothing moves unless the men are at it**: a sail sets as fast as they haul, the capstan turns as
  fast as they push.
- **Cost**: ~0.02–0.05 ms a step for 50–60 men in node.
- **The seaman's body** (operator/rig.js `loadSailorAssets`: the sculpt without the soldier's
  shemagh, ear defenders and glasses; render/crowdFigures.js `sailorFigureGeometry` the far
  stand-in in shirt, breeches and cap): done. The same body for the boats' boatmen, the voyages'
  crews and the taverns' people (render/bareFigure.js; [People and AI: their
  clothes](../engine/people-and-ai.md#their-clothes-seamen-and-villagers-of-the-age)), not yet
  seen in the browser.
- **On her heeling deck** (2026-11-30): the men standing, working and walking upright to the world,
  their free feet put on the sloping deck by the IK (operator/rig.js `groundFeet`: within 3 cm heeled
  15–20°, not sliding); the palms, not the wrists, on what they hold, the staves laid through both
  palms (render/frigateCrew.js `staffInHands`). test/frigateCrewFeet.test.js.
- What's left ([docs/TODO.md](../engine/vehicles.md#known-limits)): no chanty or fiddle sound (the
  pawls are heard); some feet twist in the capstan gait; the far stand-ins square to her deck; the
  seaman's hands keep the gloves' shape; the feet and staves not yet seen in the browser.

## Phase BC — the sailing master

**Status: Done.** src/ship/frigatePilot.js (`Pilot`: riding, weigh, makeSail, cast, sail by marks
wearing round, home, round up, anchored), src/ship/frigateWorld.js (`sailDemo`: under way, a turn
round two marks across the wind, anchored downwind, warped home). test/frigatePilot.test.js,
test/frigateWorld.test.js. Described in
[Vehicles: the frigate under sail](../engine/vehicles.md#the-frigate-under-sail-srcship-sails-rigging-hull-anchors-guns).

- **A turn round the bay** in 9 m/s: ~32 minutes of the world's time, anchored ~800 m downwind,
  warped home.
- **His orders through the crew** (`crewHands`: let go, weigh, make sail, brace, furl acted out by the
  men; the sails move only while they haul); `=` in the ship's orders panel starts his turn (again:
  home); a new course under way (`goTo`, `steerFor`). test/frigatePilot.test.js,
  test/frigateWorld.test.js.
- **Wearing in a beam sea** without her boats towing her round (src/ship/hullDynamics.js: her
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
  [docs/TODO.md](../engine/vehicles.md#known-limits)).

## Phase BD — the railway: trains between the Port city and Eastgate

**Status: Done.** src/rail/plan.js and line.js (the line as tracks per place, stations, signals, the
level crossing, crossovers), models/rail.js, render/rail.js, render/railTrain.js,
src/rail/trainData.js (the EMU and its colliders), sim/walkBodies.js (walk bodies), src/portCity.js
(the places `railway` and `city2`, Eastgate; `?scenario=railway`, `?scenario=eastgate`);
src/rail/route.js, dynamics.js, timetable.js, trains.js (routes, the EMU's traction and the automatic
driver, fixed-block signals, the crossing's barriers and the lane's cars, the clock-face timetable,
the boards), riders.js (doors, travellers and the cities' commuters boarding and riding), aboard.js,
render/trains.js, walk/trainRide.js (you aboard, at the controls, into the next place with the
train). test/railway.test.js, test/railTrains.test.js, test/railRiders.test.js. Described in
[The world: the railway](../engine/world-and-places.md#the-railway-the-port-city-to-eastgate) and
[Vehicles: the railway](../engine/vehicles.md#the-railway-trains-between-the-port-city-and-eastgate).

- **Every 15 minutes both ways**: 79.5 s from platform to platform, stopped 1 cm short of the mark.
- **Cost**: the service ~22–35 µs a step; the railway place ~28 ms a step, Eastgate ~100 ms (its life).
- What's left: nothing listed in docs/TODO.md; the residents still do not ride the buses (phase AH).

## Phase BE — the waves on the boats: hull spray

**Status: Done.** sim/hullSpray.js (each boat's own waterline, the crests against its sides, the
impact and run-up, spray, green water over the gunwale onto the people aboard, the blows on the
hull; its bow's sheet under way, slamming, the wake, the oars' splashes; a man in the surf, the
debris afloat; the frigate's hull through it too), drawn by render/waveSpray.js; the `seaSpray`
scene's boats. test/hullSpray.test.js. Described in
[On what floats](../engine/weather-sky-water.md#on-what-floats-boats-a-man-in-the-surf-the-debris).

- **Calm, nothing**; lying to in a rising wind, more and harder blows; under way the bow's sheet.
- **Cost**: eight boats in a 16 m/s storm ~0.2–1 ms a step, their spray ~0.4–4.7 ms a frame.
- What's left: at 20 m/s ~80 % of the crests break on a boat at full height, each 0.5–2 m³ aboard
  (phase BF's open boats).

## Phase BF — open boats afloat: stability, the water aboard, buoyancy tanks

**Status: Done.** sim/buoyancy.js (the righting arm from the hull's real shape at its few layers of
cells; the water aboard lying where it would with its free surface, sloshing after it; over the
gunwale both ways; buoyancy tanks along the sides and in the ends, `flotation`; damping on the hull's
motion through the water, `rollDrag`; the wind's heeling arm). test/boatStability.test.js. Described
in [Floating: Archimedes](../engine/physics-and-sound.md#floating-archimedes-boats-the-carrier).

- **A 6 m launch** lies out a 14 m/s sea beam on with 300 l in it; swamped it floats on its tanks; in
  a breaking 20 m/s gale head to the sea it rides it out.
- **Her people in a seaway** (2026-11-30, sim/boatSeaway.js): her head (or stern, under power) kept to
  the seas, a sea anchor streamed lying to, the others bracing and bailing; over past 1.3 rad noted and
  heard. Lying ahull beam on in the 20 m/s gale she goes over; with her crew at it she rides it out.
  test/boatStability.test.js.
- What's left ([docs/TODO.md](../engine/vehicles.md#known-limits)): a rowed launch makes no way against a
  20 m/s gale; bailing and the sea anchor are not drawn; the rowBoatHull's floor is flat (no deadrise), so the water aboard spreads
  with a wide free surface; in the browser the motor launch near the breakwater takes green water
  within its first seconds.

## Phase BG — the Rig's animation editor

**Status: Done.** operator/animAdjust.js (adjustment sets: timing, ease, blends, bone amplitude and
keyed rotations, the root, IK ends, the foot lock; compiled once, laid over the mixer each frame by
`AdjustLayer`), editor/animEditor.js (`mountAnimEditor`), rig/overlays.js (`openAnimEditor`),
rig/animGhost.js, ai/agents.js (an agent's `anim`, the archetypes' sets), render/enemies.js
(`adjustFigure`). test/animAdjust.test.js, test/animEditor.test.js. Described in
[The editor: agents and squads](../engine/editor-and-tools.md#agents-and-squads-the-rig) (*The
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
[The editor: agents and squads](../engine/editor-and-tools.md#agents-and-squads-the-rig) (*New
animations*).

- **A node in the skill tree**, in a discipline that is there or a new one; learnt, it is played; a
  hit window makes it a move the fighters pick.
- What's left: the AI has no hook yet to play one as an emote, a signal or a throw; a scene opened
  where the library lacks a clip plays idle for it.

## Phase BI — the sea battle

**Status: Done (node; not yet seen in the browser, nor its part 2).** src/ship/nations.js (the flags: Spain, Great Britain, France, the Dutch Republic;
friends by flag), src/ship/battle.js (the lookout, quarters, the captain: closing for the weather
gauge and across the bow, broadside to broadside at ~320 m, the guns laid for the range and fired
as they bear, the crews shifted to the engaged side, the chase, breaking off, striking),
src/ship/shipDamage.js (round shot on the hull: its soundness, holes and the sea through them, the
pumps, the water's weight; through the rig: sails torn, lines parted, masts shot away; splinters
and the ball among the men: sim/injury.js), models/openSea.js and `?scenario=seaBattle` (two
frigates at sea, a small place), the frigate model's `nation`, `hull` (a ship at sea, no voxels)
and `cruise`; a British frigate cruising in to the Fantasy bay; render/frigate.js (the flags by
nation, hauled down when struck). test/frigateBattle.test.js. Described in
[Vehicles: the sea battle](../engine/vehicles.md#the-sea-battle-srcshipbattlejs-srcshipshipdamagejs-srcshipnationsjs).

- **Sighted to struck in ~10 minutes** of the world's time: closing from a mile, engaged at ~320 m,
  the British (seed 2) struck at ~616 s with half her hull's soundness gone.
- **Cost**: two ships in battle 11.5 ms a step in node (4.4 ms the ships), the camera far off.
- **Part 2, tactics** (src/ship/tactics.js): beaten, a weighted choice to run (for the shore or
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
  guard) and the pistol (src/ship/crewClips.js, the Rig's group 'Ship'); the prisoners kneeling and
  sitting in her waist under guard; the fallen as ragdolls on the deck they fell on
  (src/ship/deckRagdoll.js; laid down at once far from the eye); pirates in their own clothes (the
  'pirate' outfit, src/ship/crew.js `pirateLook`); fires from the guns' wads (src/ship/shipFire.js);
  the captain aiming at the hull or the rig and waiting for the roll; a spring on her cable at
  anchor (and off her berth onto a bower to use it). test/frigateSeaDamage.test.js,
  test/frigateBoarding.test.js, test/frigateGunnery.test.js.
- What's left ([docs/TODO.md](../engine/vehicles.md#known-limits)): the holes are decals over her side, not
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
[Creatures: the kraken](../engine/walk-through-and-creatures.md#the-kraken).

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
- What's left ([docs/TODO.md](../engine/walk-through-and-creatures.md#known-limits)): a ship at her berth is taken off her
  voxels rather than crushed in them; a man is held at the arm's tip (not in its coils); a few
  capsules for her rig (not every line); its voice is the dragon's roar (its own left to the ship
  sounds); under the surface it is hidden by the sea's own colour until it is nearly through. Seen in the browser by day and
  at night in the gale (`?scenario=kraken`, `?scenario=krakenStorm`).

## Phase BK — voyages: boats from harbour to harbour, their crews ashore

**Status: Done (first pass).** src/voyage/route.js (routes: stops, the legs planned by sea, the
marks to steer for), src/voyage/voyages.js (the service: the boats under way, made fast, the crew
landing and boarding; on stage in the place that runs, arithmetic elsewhere), src/voyage/ashore.js
(the crew ashore: camp or tavern, threats), src/voyage/spots.js, models/voyage.js (the `voyage`,
`campSite` and `tavern` models), render/voyages.js (boats out of the place, camp gear), the clips in
operator/rig.js (eatSit, drinkSit, talkSit, drinkBar, talk, wipeBar, sitGround, eatGround,
warmHands, kneelWork), src/fantasyWorld.js (VOYAGES, HARBOURS; The Anchor in the village, camp sites
on the island's south beach and the colossus's point). test/voyages.test.js. Described in
[People and AI](../engine/people-and-ai.md#voyages-crews-ashore) and
[Vehicles](../engine/vehicles.md#boats-on-voyages).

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
  anchors off Colossus point and sends her boat ashore with a party (src/voyage/ships.js
  `anchorStop`).
- **Crews ashore**: landing (a step up onto the stage, over the bow into the shallows); camp (the
  tent, wood gathered, the fire lit in the pit as real fire, the bedrolls, the meal, sleep at night;
  doused until nothing in the pit burns before they leave) or the tavern (the bar and its keeper,
  the tables, eating, drinking, talking with the locals); back, aboard, away. Threats (heat, flames,
  a blast or a fight within earshot, the dragon awake and close) cut the stay short.
- **Level of detail**: one service for a world of places, attached to the place that runs; out of
  it the boat goes on as arithmetic along its leg and is drawn there, the stay ashore a clock; into
  the place's box it is put on the water and its crew in it.
- **The frigates on routes** (src/voyage/ships.js, `scene.shipRoutes`): each leg planned for her
  draft and given to her sailing master (`goTo`); the British cruiser goes round the isle by four
  marks; `pilotLeg(route, k)` a leg as a Pilot's `{ route, anchorAt }`, `nextWaypoint` the mark to
  steer for.
- **Dressed for the age** (src/voyage/dress.js `seamanOutfit`, src/voyage/ashore.js `PERIOD`,
  render/bareFigure.js): the crews and the boatmen in a seaman's clothes, the tavern's keeper and
  locals in the `period` outfit, all on the seaman's bare body with none of the soldier's kit
  (test/voyages.test.js *dressed for the age*); not yet seen in the browser.
- **Answering the crews** (branch crowdsVoyages; src/voyage/crewTalk.js, test/voyageTalk.test.js):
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

- **The docks** (models/fantasyIsland.js `DOCKS`, models/docks.js, render/docks.js): a stone quay
  51 × 15 m built out over the shoal north of the frigate's berth (the land's own ground: level,
  upright sides, flagged apron, a sawpit sunk in the yard), a causeway and a gravel road from the
  village square down to it, signposts both ways; the frigate's place moved and widened to hold it
  (origin z 84 → 70, 53 × 15 × 31 m). On the quay: bollards, fenders, boat steps, lanterns, sheers,
  a crane, the harbour office; a brow of voxels from the quay over her rail at the entry port and
  down to her gangway. The yard: a slip with a hull in frame on the stocks in its scaffolding, the
  sawpit, timber stacks, the steam box, pitch pots, a rope walk, a workshop, a forge. One batched
  model in the AAA look: 28 draw calls, ~28 000 triangles.
- **The shipyard** (src/ship/shipyard.js, render/shipyardDrawing.js): a master shipwright and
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
  Described in [The world: the docks](../engine/world-and-places.md#the-docks-and-the-shipyard-the-fantasy-world)
  and [Vehicles: the shipyard](../engine/vehicles.md#the-shipyard-a-damaged-ship-mended-srcshipshipyardjs).
- **Done since** (test/shipyard.test.js): the men give way to each other and to you (`giveWay`); a
  repair puts her shot-away voxels back as built (`F.pattern`, `refillHoles`); the captain's talk
  with the master in the dialogue box when you stand by (src/ship/yardTalk.js); the brow's voxels
  taken up when she sails and put back at the berth (`rigBrow`); her own boat out of the gap (on her
  booms alongside); an order brings a ship in to the quay by herself (`yard.bringIn`, `toQuay`:
  sailed to the anchorage, anchored, warped in); the hull on the stocks gets on (planked, launched,
  a new keel framed: `stepBuild`, its voxels and drawing with it).
- What's left ([docs/TODO.md](../engine/world-and-places.md#known-limits)): the yard at work, a repair and the hull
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
  small rocky islet out at sea south-west of the isle: models/wreckCoast.js, a beach, a headland, a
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
  (src/ship/frigateWorld.js: a ship's sails flat panels near the camera); the `gentleman` outfit
  (operator/rig.js: a coat to the knee, a waistcoat, a stock, breeches, stockings, buckled shoes, a
  tricorne or a round hat); models/wreckCoast.js (with a ground `shell`: a cheap place); main.js
  keeps the camera's nearness from switching places while a film plays.
- **Cost** (node, ms a step, all in): docks 30–34, departure 24, night 5–8, pirates 8–9, kraken 7–11,
  wreck 5–10, morning 5–11; the film (~5½ min) runs in ~25 s.
- test/introMovie.test.js (five tests): the scenario and the reef; the film runs to its end without an
  exception or a NaN (the ships, the cast, every camera); each beat's key event in order (the dialogue,
  aboard, under way, the storm at its height, the pirates engaged, a broadside, the grapnels, the
  kraken surfaced, our flight, the pirate seized and dragged under, aground on the reef, the morning,
  control); the costs; the skip lands at the start of the game.
- Described in [The editor: the intro movie](../engine/editor-and-tools.md#the-intro-movie-srcintro).
- What's left ([docs/TODO.md](../engine/editor-and-tools.md#known-limits)): see it in the browser (none of its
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
- Described in [physics-and-sound.md](../engine/physics-and-sound.md#bullets-ricochet-penetration-embedding-simballisticsjs-plan3-bn).
- What's left ([docs/TODO.md](../engine/physics-and-sound.md#known-limits)): rounds through people (over-penetration) are not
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
[Creatures: the forests' creatures](../engine/walk-through-and-creatures.md#the-forests-creatures-the-giant-spider-monkeys-songbirds).

- What's left ([docs/TODO.md](../engine/walk-through-and-creatures.md#known-limits)): the monkeys steal nothing (you carry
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
- Described in [The forest floor](../engine/world-and-places.md#the-forest-floor-ground-cover-and-webs-in-the-trees)
  and [Spider webs](../engine/fire-and-air.md).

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
- Described in [weather-sky-water.md](../engine/weather-sky-water.md#hail-simhailjs-plan3-bq).
- What's left ([docs/TODO.md](../engine/weather-sky-water.md#known-limits)): hail falls straight down onto the tops of things (the
  wind does not drive it onto walls and windows); the cars' dents are data (not drawn into the
  body's mesh); broken tiles fall as voxels (no tile shards); the AI's roof search is a straight
  scan (a roof behind a wall it cannot reach may be chosen); not seen or heard in a browser.

## Phase BR — the castle's court and its approach

**Status: Done (node); not yet seen in the browser (the machine at 100% CPU: the captures never got the browser; an early run loaded another worktree's server on a shared port).** The request: *"The castle
needs to have a pond at it's center courtyard, with an old oak (like the tomasz niedzwiedz) near it,
and water spraying into the pond from a sculpted wall."* and *"The castle has a wooden bridge that
can be lowered or raised, and towards the bridge a pathway exists which has at both sides japanese
cherry trees."*

- **The castle turned** to face north up a spur of its hill (models/fantasyIsland.js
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
- Described in [The castle: its court and its approach](../engine/world-and-places.md#the-castle-its-court-and-its-approach-the-fantasy-world).
- What's left ([docs/TODO.md](../engine/world-and-places.md#known-limits)): look at it in the browser (the court, the jets, the bridge up and down, the avenue) and tune; the castle's own walls are still the
  smooth voxel surface (not modelled masonry as the court is); the guards do not walk to the windlass
  (one near enough is taken to); no portcullis link (the bridge and the portcullis are worked apart).

## Phase BS — the submarine

**Status: Done (first pass).** src/sub/ (subLayout.js her shape, decks, ladders, hatches, tubes and
fittings; subDynamics.js her hull in six degrees of freedom, Archimedes cell by cell and one force
deep, the cross-flow, the foils; subSim.js her tanks, screws, helmsman, orders, tubes and damage;
torpedo.js the torpedoes and their warheads; subCrew.js her crew topside and below; subCaptain.js
her sound room and her captain; subWorld.js in the world: the walk body, the dry inside, the spray),
models/submarine.js, render/submarine.js (her outside and inside, her crew, the torpedoes, the
bubbles, the blasts, the sea from inside her and under it), walk/subHelm.js (aboard, the helm, the
periscope) and `?scenario=submarine`; hooks in sim/simulation.js, render/view.js, walk/walk.js
(`w.dryAt` in `inSea`, E, the hint), walk/boatRow.js (up her side from a boat). test/submarine.test.js.
Described in [Vehicles: the submarine](../engine/vehicles.md#the-submarine-srcsub-modelssubmarinejs-rendersubmarinejs).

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
- What's left: [docs/TODO.md](../engine/vehicles.md#known-limits).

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
- Described in [The great hall and the king's feast](../engine/world-and-places.md#the-great-hall-and-the-kings-feast-the-fantasy-worlds-castle).
- What's left ([docs/TODO.md](../engine/world-and-places.md#known-limits)): see it in the browser and tune the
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
- Described in [The game menu](../engine/editor-and-tools.md#the-game-menu-play).
- What's left: [docs/TODO.md](../engine/editor-and-tools.md#known-limits).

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
- Described in [People and AI: faces that move](../engine/people-and-ai.md#faces-that-move).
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
- Described in [Weather, sky and water: clouds](../engine/weather-sky-water.md#clouds).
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

- The banks and bars (models/beach.js `seaFloor`, `bars`); the swash and the ripple marks
  (render/waterSurface.js `addUnderwater` shore, render/waterOptics.js `SWASH`; render/ocean.js
  `shoreNear`, the depth map's second channel); shells, wrack, driftwood logs and marram tufts
  (models/beach.js `beachShore`, render/shore.js, by the quality's `shore`); the dunes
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
- Described in [Weather, sky and water: sand banks, the swash and dunes](../engine/weather-sky-water.md#sand-banks-the-swash-and-dunes).
- What's left (the details, moved from docs/TODO.md on 2026-11-28):
  - two straight dotted dark lines across the dry sand and the dunes (water4's A2-dunes-edge,
    A2-dunes-a: cause not found; the path's footprints or a terrace edge's faces?) and a light lip
    where the shore skirt meets the box's edge; the skirt is the edge's profile carried straight on
    (no dunes out there); the lowest tier keeps the sand's lattice (no hex tiling);
  - the dune foot (z ≈ 36 m in `dunes`) keeps a trough a few cm deep; render/sand.js's ripple decals
    are flat quads at the voxels' tops, not on the ramp;
  - the camp island's south shore and the intro's beach still have the old low bank and turf voxels
    (pass `rows`, `bars` and lay `beachShore` in models/campIsland.js);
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
- Described in [The walk-through and creatures: water-shy animals, apes, sculpted monkeys](../engine/walk-through-and-creatures.md#water-shy-animals-apes-sculpted-monkeys)
  and [Weather, sky and water: schools of fish](../engine/weather-sky-water.md#schools-of-fish).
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
- Described in [The walk-through and creatures: what fades a scent](../engine/walk-through-and-creatures.md#what-fades-a-scent).
- What's left: tar is only the `pitch` material or a scene's `w.tarAt` (the city's streets are
  concrete); rain washes a trail under a roof as well; turbulence near a fire or in a downwash does
  not break the cone; no scene shows it (a trail through a stream, a dog casting on the far bank).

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
- Described in [People and AI: window entry, a blocked way, laser marks and flares](../engine/people-and-ai.md#window-entry-a-blocked-way-laser-marks-and-flares).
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
- Described in [People and AI: reflections, glass and the light](../engine/people-and-ai.md#reflections-glass-and-the-light).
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
- Described in [People and AI: security cameras and their power](../engine/people-and-ai.md#security-cameras-and-their-power).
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
- Described in [Impacts, rigid bodies, floating and sound: wooden floors creak](../engine/physics-and-sound.md#wooden-floors-creak).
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
- Described in [Vehicles: exhaust and the car in winter](../engine/vehicles.md#exhaust-and-the-car-in-winter).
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
- Described in [Performance and rendering: quality tiers](../engine/performance-and-rendering.md#quality-tiers-every-feature-by-the-hardware).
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
    where a lower tier buys no smoothness; see [Performance](../engine/performance-and-rendering.md#known-limits)); medium is still far from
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
- Described in [The editor and tools: the office raid](../engine/editor-and-tools.md#the-office-raid-the-second-film).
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
- Described in [Vehicles: the road, the weather and the wind](../engine/vehicles.md#the-road-the-weather-and-the-wind).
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
- Described in [Weather, sky and water: the night's light](../engine/weather-sky-water.md#the-nights-light).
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
  - Before: the scene picker sat apart on the right, its tools were split across both ends of one flat row, and Rig's and Story's selections were hidden in their panels ([editor.js buildUi](../../src/editor/editor.js)).
- **The Rig redesigned** (rig/stage.js `layout: 'editor'`): to the same layout and widgets as Edit
  world: the list on the left, the properties on the right, the stage in the middle, and the same
  panels, buttons and shortcuts. Before, it had a style of its own and was clumsier.
- Tests: test/topBar.test.js.
- Described in [The editor: Play, Edit world, Rig, Story, Terrain](../engine/editor-and-tools.md#the-editor-play-edit-world-rig-story-terrain).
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

- **The Rig around named agents** ([editor-and-tools.md](../engine/editor-and-tools.md#agents-and-squads-the-rig)):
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
- **The panels** ([editor-and-tools.md](../engine/editor-and-tools.md#the-editors-layout)): one left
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
  - Mouse-wheel zoom in sculpt mode: to see in the browser ([ENG-24](engine-plan.md#tests-and-verification)).

## Phase CL — editing any animation in the Rig; parkour against its obstacles

**Status: Done (2026-11-27, branches `animEdit2`, `animEdit3`).** The requests (user, 2026-11-27):
pause any animation and edit it in the Rig, then a second round: undo, several keys at once, the
built-in's motion under the edit, bake, the shipped clips in the project, the skeleton and the flow of
the moves; the parkour legs against their obstacles.

- **The transport and the Clips folder**: the transport bar (play, pause on Space, steps on the
  arrows, scrub, speed, loop, the hands' and feet's paths), the ✏️ Edit the clip folder (bones by the
  list, a click or a rotate gizmo; hands and feet dragged or pinned; the root) and Save / Save as /
  Revert to original (rig/clipTransport.js, rig/stage.js;
  [editor-and-tools.md](../engine/editor-and-tools.md#editing-any-clip-in-the-rig-the-transport-the-clips-folder-save--save-as)).
- **Parkour against its obstacles**: the parkour legs are fixed in the code that makes them (foot IK,
  the vaults' feet on the top, the climbs, drops and slide against their obstacles;
  [people-and-ai.md](../engine/people-and-ai.md#parkour-over-up-and-down-obstacles-aiparkourjs-operatorrigjs)).
- **The second round** ([editor-and-tools.md](../engine/editor-and-tools.md#undo-and-redo-and-the-keys-several-at-once)):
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
look (2026-11-28, branch `sculptLook`); phase 3, fur and hair, done (2026-11-28, branch `sculptFur`: a groom per agent, the ✂ Groom brushes, shells and cards by tier, the coat of dogs and animals from it, the waiting state; [people-and-ai.md](../engine/people-and-ai.md), "His hair and a creature's coat"; what is left: long hair as flat cards poking through hats, short hair and brows heavy close up, a groomed dog's coat patchy, no shadow from the hair, no groom for hoofed beasts, the fox, apes and monkeys); phase 4,
cloth by patterns, done (2026-11-28, branch `sculptCloth`: panels and seams, templates, materials, the drape on the
bare sculpted body, live cloth close up by tier and distance, the 👕 Cloth tab, the kit over it, saved with the agent;
[people-and-ai.md](../engine/people-and-ai.md), "His clothes by patterns"; what is left: under phase 4 below);
phase 5, the weather on the body, fur and cloth, done (2026-11-28, branch `bodyWeather`; [people-and-ai.md](../engine/people-and-ai.md), "The weather on his body, hair, fur and clothes"; what is left: under phase 5 below). All five phases done.** The request (user, 2026-11-27): a full sculpting tool
for the agents' body, fur and cloth. PLAN3's agent designer asked for *"clothing and looks … skin,
hair, a dog's fur and markings"*, built only as a few pickers ([ai/agents.js LOOKS](../../src/ai/agents.js)).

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
    - **Today:** the skeleton, arteries, veins and organs in [sim/anatomy.js](../../src/sim/anatomy.js) have the same fixed measurements for everyone. Broken bones, cut vessels and bleeding come from them, and the x-ray and echo views ([render/anatomyVision.js](../../src/render/anatomyVision.js)) draw them.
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
    - Faces join the faces lab's work ([faces.html](../../faces.html)).
  - **Fur and hair:** grooming per vertex for dogs, animals, hair and beards.
    - Brushes: comb (direction), length, density, clump, curl, and colour or pattern paint.
    - Drawn as shells or strands by tier.
  - **Cloth:** a pattern editor.
    - Garments from panels (shirt, coat, trousers, boots, hat, period clothes), sewn round the body.
    - Fit, thickness, material (cotton, wool, leather, canvas) and colour.
    - Drawn with cloth simulation up close, by tier and distance. Garments replace the clothes painted on the soldier's body ([operator/garment.js](../../src/operator/garment.js)).
  - **Saving:** saved with the agent (its library) and exported. Placed agents carry their sculpt, groom and clothes into scenes, Play and the films. Detail LOD by distance (the quality principle).
  - **The weather on the body, fur and cloth, animated** (user, 2026-11-27).
    - **Today:** mud from the terrain colours a figure in three zones, boots, legs and body, with how wet it still is ([sim/mud.js](../../src/sim/mud.js), operator/shader.js `uMud`). Rain and wind don't reach skin, hair, fur or clothes.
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

1. ~~The skeleton's proportions and height, with the anatomy (bones, vessels, organs) following them in the hit tests.~~ Done (2026-11-27, [sim/body.js](../../src/sim/body.js); docs/engine/people-and-ai.md "His body"): each bone's length and width per agent (presets and per-bone sliders in the Rig's Agent tab, Body), height from the bones; the figure bound to them through the skeleton's inverses (shared sculpt and shader), the clips fitted each frame (hips by the legs, hands to the grips, feet planted); the anatomy's bones, vessels and organs moved and scaled with the segments in the hit tests and the x-ray and echo (also on the Rig's figure); mass, stride and reach into mobility and the climber; saved with the agent, carried into squads, scenes and Play. Left of it:
   - the clips' own targets are the average man's: a very short man's hands fall a cm or two short of the rifle's grips at full stretch (the weapon is not pulled in), and contacts other than the grips and the planted feet (a ladder rung, a car's wheel, a partner's body in a drag) are not refitted;
   - the coarse prefilters before the anatomy (ai/enemies.js hit box 0.45 m, sim/ordnance.js `manHit` 1.85 m tall) and the eye height for sight (1.6 m) are still the average man's;
   - the crowd's and the city's stand-ins (render/crowdFigures.js), animals and dogs have no body yet;
   - normals are skinned without the inverse transpose: a strongly non-uniform bone (a very broad, short limb) shades slightly off.
2. ~~Muscle, fat and skin layers, and brush sculpting.~~ Done (2026-11-27, [sim/bodyLayers.js](../../src/sim/bodyLayers.js), [sim/bodySculpt.js](../../src/sim/bodySculpt.js), [operator/sculptLayers.js](../../src/operator/sculptLayers.js), [rig/sculptPanel.js](../../src/rig/sculptPanel.js); docs/engine/people-and-ai.md "His muscle, fat and skin"): muscle per group (volume, definition), fat (overall and where), skin (veins, tendons, age, scars); the surface baked per design into his own meshes (near full, far coarse, a budget; no program of his own, nothing per frame); the hit anatomy's tissue depths and vessels follow, mass and strength too; brushes (push, pull, smooth, inflate, pinch, flatten, crease, grab) with radius, strength, falloff, X symmetry, masks, layers, undo and redo, stored sparse and quantized in the bind pose; the Rig's sculpt mode (🗿 Sculpt… in the Body step); the weather's per-region masks (`skinMasks`), the mud their first user. Left of it:
   - a near bake takes ~60 ms on the main thread when a sculpted design first comes within NEAR_DETAIL (a worker, or baking ahead, would hide it);
   - the lattice's 6 mm cells blur a crease finer than that; thin parts (fingers, ears) take a stroke on both faces;
   - definition is drawn by the displacement only (no normal-map detail of the fibres); the veins are a pattern, not the anatomy's vessels;
   - shadows are cast with the average body's low meshes; the hit zones (render ZONES) and the coarse prefilters are not widened with the fat;
   - the faces lab's faces are not sculpted with them (a sculpted face moves with the face rig approximately);
   - vessels and organs are shown in the sculpt view, not yet editable; the crowd's stand-ins have no flesh;
   - ~~the sculpt view draws the soldier's clothes as skin over his clothed sculpt~~ (2026-11-27: the bare body, `anat`).
3. Fur and hair grooming (done 2026-11-28: branch `sculptFur`).
4. ~~Cloth, by patterns.~~ Done (2026-11-28, branch `sculptCloth`; [sim/clothPattern.js](../../src/sim/clothPattern.js), [sim/clothDrape.js](../../src/sim/clothDrape.js), [operator/clothFigure.js](../../src/operator/clothFigure.js), [rig/clothPanel.js](../../src/rig/clothPanel.js); docs/engine/people-and-ai.md "His clothes by patterns"): garments from 2D panels (outlines with point and curve handles, named edges, pins, live panels) and seams; templates (T-shirt, shirt, jacket, coat, combat smock, trousers, cargo trousers, breeches, skirt, dress, waistcoat, period coat, cloak or cape, hood, tabard, apron, scarf; boots and gloves as shells); per garment material (cotton, wool, leather, canvas, denim, silk, nylon: stretch, bend, weight, friction), colour, print, fit, thickness and layer; cut, placed round the bare sculpted body, sewn and settled (position-based; the body's distance field grown by his muscle and fat; the layers over each other), skinned by place; the baked drape skinned most of the time, the live panels (skirts, capes, coats' tails, a scarf's end, an apron) simulated close up against his posed limbs with the wind and his motion, by tier and distance (quality.js `cloth`, `clothNear`); they replace the clothes painted on the soldier's body near the camera (his bare body under them; far, and for whoever has no pattern, the old clothes); the plate carrier and pack pushed out over them, the clothes under the carrier held to their thickness; the weather masks' wet and snow read by each garment (darker, glossier, heavier, clinging; snow on top); saved compact with the agent (`looks.cloth`) into squads, scenes, Play and the films; the knight's tabard, the tavern keeper's apron and a woman's long skirt rebuilt as draped patterns, the felt, round and tarred hats sat on the head. Cost (node): a clothed man's frame baked the same as in the old clothes; a live coat ~1.1 ms a frame within 4 m at medium; a drape 0.3–0.5 s a garment, once per design and build. Left of it:
   - a design's drape is made on the main thread the first time it is seen (a shirt, trousers and boots ~1 s): a worker, or draping ahead, would hide it;
   - it is draped in the held-rifle bind pose: the armpits and the elbows' crooks are where it reads worst (a relaxed bind would be better); its folds are the drape's, no wrinkles from motion on the baked drape;
   - no cloth-on-cloth collision within a garment (a skirt folding into itself) and between layers only by their offsets; the live cloth meets capsules of his limbs, not the sculpt; no scene-wide budget of live figures (distance and tier only);
   - the brush sculpt is not followed by the drape (only muscle and fat): a sculpted bump can poke through a tight shirt;
   - gloves are the soldier's gloved hands (no colour of their own), boots a simple swept shell; hats, belts and buttons are not patterns;
   - the editor: no sizes graded, no darts, pleats or patch pockets sewn on (pockets are pinned patches), mirrored panels edited one at a time;
   - the voyages' and the crowd's period figures keep their painted clothes (the period coat, breeches and waistcoat exist as templates, not worn by them: their count); the soldier's headset goes with his clothed head under a pattern (the bare head);
   - seen in the browser (`%TEMP%\claude\sculptCloth-shots\`: the editor, two builds, a cape and a coat in the wind, layers, the period coat, the tabard, the tavern's hat and skirt); what showed: the obese chest poking through a shirt where it meets the arm, small slits at the shoulder seams and armpits, a forearm held across a heavy belly in the bind pose catching the cloth; the plate carrier over the layers not captured (the 🎒 Kit toggle in the capture missed); the live cloth stands still in the sculpt mode (its pose held: the figure's update has no time there).
5. ~~The weather on all of it: wet, wind, mud, snow, sweat.~~ Done (2026-11-28, branch `bodyWeather`; [sim/bodyWeather.js](../../src/sim/bodyWeather.js), [render/bodyWeatherFx.js](../../src/render/bodyWeatherFx.js), [operator/bodyWeatherFig.js](../../src/operator/bodyWeatherFig.js), [rig/weatherPanel.js](../../src/rig/weatherPanel.js), [render/bodyDrips.js](../../src/render/bodyDrips.js); docs/engine/people-and-ai.md "The weather on his body, hair, fur and clothes"): per figure, per region (the 18 skin-mask regions) wet, mud, snow and sweat stepped from the simulation four times a second, staggered (who has no figure once a second): rain by each region's catch of the drops' slant (from above and the wind's side) times the sky open along it (a roof blocks it, leaves some, rain driven under the eaves); wading to the water line and its mark kept while it dries; splashes (a puddle run through, a car through a puddle or mud, a breaking wave); drying by the vapour's deficit, the wind and the sun; mud by the ground's surface and colour (mud, sand, dust, blood) on the boots walking, the shins running, the knees kneeling, the seat sitting, the front and hands crawling, a side falling, the back lying; washed off by water and rain, drying paler, cracking and flaking; snow settling on what faces up when cold and exposed, melting into wet, shaken off running, walked into the boots; rime on the beard and brows in a hard frost; sweat from effort (pace, carrying, climbing, fighting) and heat, drying at rest; the local wind (the air's where it has run) for each figure's hair spring and live cloth, a lean into it past 7 m/s (operator/rig.js `windLean`, a small layer over the clip). The look: the skin's masks with the mud's colour and dryness, the water line and the rime (`uWxE`); his hair wet, clumped and rimed; each point of a garment reading the region under it (wet to the line, mud, sweat's patches on the back, chest and armpits, snow); dogs and animals one value each, their coats clotted by mud, the shake-off when they leave the water (spray and a twisting body). Drops off him (hands, chin, forearms, chest) and a dog's spray near the camera only (14 m); his breath in the cold at his effort's rate (render/breath.js). The Rig's sculpt mode's 🌧 Weather tab: rain, snow, wind and direction, temperature, humidity, sun, the ground and how much, the water's depth, his exertion, the time's speed; presets; rain and snow falling round him. Cost (node, warm): 4 men ≤ 0.015 ms a frame, 20 ≤ 0.045 ms, 100 0.08–0.15 ms. Left of it:
   - only `w.enemies` (soldiers, the city's people, the crews ashore), dogs and animals: the player's own figure (walk.js), the boat and frigate crews, the drivers and the camp's figures are not driven; the crowd's stand-ins (far) show none of it;
   - one mud colour per man (the last ground's, mixed by amount), not per region; the creatures' coats are clotted darker by mud, not coloured;
   - rime whitens the face's lower half and brow and all his hair's tips (the hair's shells and cards know no beard of their own);
   - snow on a helmet's or a pack's top is the shader's: whatever faces up in the region gets it, not a cushion of its own; brims are the hats' own meshes, not read;
   - splashes only wet him: no spray drawn for a car's splash or a puddle run through (the drops are the drips' and a dog's shake);
   - the lean is the soldier figure's (operator/rig.js): the crowd's instanced figures and the creatures do not lean; the dog's shake twists its whole body (no spine of its own);
   - the Weather tab runs in the sculpt mode only (the pose held: walking or running there is the masks', not the clip's); the stage outside it has no weather of its own.

The masks start with phase 2 for the skin, and each later phase adds its own.

Phase 1: tests test/body.test.js; described in [People and AI: his body](../engine/people-and-ai.md#his-body-the-skeletons-proportions-simbodyjs).
Phase 5: tests test/bodyWeather.test.js, test/bodyWeatherFig.test.js; described in [People and AI: the weather on the body](../engine/people-and-ai.md#the-weather-on-his-body-hair-fur-and-clothes-simbodyweatherjs-renderbodyweatherfxjs).
Phase 4: tests test/clothPattern.test.js, test/clothFigure.test.js; described in [People and AI: his clothes by patterns](../engine/people-and-ai.md#his-clothes-by-patterns-simclothpatternjs-simclothdrapejs-operatorclothfigurejs).
Phase 2: tests test/bodyLayers.test.js, test/sculptFigure.test.js, test/sculptPanel.test.js; described in
[People and AI: his muscle, fat and skin](../engine/people-and-ai.md#his-muscle-fat-and-skin-and-brush-sculpting-simbodylayersjs-simbodysculptjs).

### The sculpt mode's look (branch `sculptLook`)

Done (2026-11-27/28; [People and AI: the bare body](../engine/people-and-ai.md#his-muscle-fat-and-skin-and-brush-sculpting-simbodylayersjs-simbodysculptjs)):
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
code. **⛰ Take over this ground** beside "+ New terrain" ([editor/terrainMode.js](../../src/editor/terrainMode.js),
[models/groundTakeover.js](../../src/models/groundTakeover.js), the terrain's height map
[models/terrainHeightmap.js](../../src/models/terrainHeightmap.js);
[editor-and-tools.md](../engine/editor-and-tools.md#terrain-the-ground-from-above)). The docks, the city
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
([physics-and-sound.md](../engine/physics-and-sound.md#gravity-and-time-zones-simgravityjs-simtimezonesjs),
[people-and-ai.md](../engine/people-and-ai.md#magic-and-telekinesis-aimagicjs-aitelekinesisjs)).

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
  again past its end, rolling back up a hill handled ([vehicles.md](../engine/vehicles.md#the-road-the-weather-and-the-wind)).
- **The look** (winterLook):
  - **done:** the exhaust's puffs soft gaussians, wide and faint (a five-lobed rim read as stars);
    the wet road darker and glossier, the black ice a near-mirror bluish glaze (render/roadIce.js);
    the bridge deck laid as asphalt (models/wall.js `topFinish`: it was drawn as a roof's ballast
    gravel); the snow on the fields on the ground's terrace ramps, not voxel stairs (sim/snow.js
    `groundRamps`: lit treads and dark risers banded the fields in the low sun, the likely cause of
    the dark streaks: the simulation had no bare ground there); the car's snow cushions lit as the
    ground's snow (their unlit shader went dark blue at dawn).
- **What the wind carries** (winterLook, [weather-sky-water.md](../engine/weather-sky-water.md#the-sky-the-seasons-snow-and-ice)):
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
  ([vehicles.md](../engine/vehicles.md#two-wheels-the-motorcycle-and-the-bicycle)).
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
  ([weather-sky-water.md](../engine/weather-sky-water.md#known-limits)); the sky behind the helicopter:
  a fine dither over the whole sky, and a hexagonal dotted band at the right edge.

## Phase CS — Groups: a module for groups of agents

**Status: Done (2026-11-27, branch `groups`); not yet seen in the browser.** The request (2026-11-27):
groups of agents as a module in the top bar.

- `👥 Groups: <name> ▾` after the Rig ([editor-and-tools.md › Groups](../engine/editor-and-tools.md#groups-the--groups-module);
  [ai/groups.js](../../src/ai/groups.js), [src/groups/](../../src/groups/), [models/agentGroup.js](../../src/models/agentGroup.js)):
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

- `📦 Objects: <name> ▾` after the Groups ([editor-and-tools.md › Objects](../engine/editor-and-tools.md#objects-the--objects-module);
  [src/objects/](../../src/objects/)): the model library's entries as named objects by heading, with a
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

**Status: Done 2026-11-28 (branch `nightSky`; [weather-sky-water.md](../engine/weather-sky-water.md#the-night-sky-eclipses-stars-planets-meteors-the-aurora)); the cloud dither behind the helicopter fixed with it (blue noise turned each frame).** The request (user, 2026-11-27).

- **Built:** eclipses on their real dates from the sun's and the moon's positions (the sun and the moon now Meeus 25 and 47 with the nutation, ΔT and the moon's full parallax: sim/sky.js): the solar one partial or total by place (the 12 August 2026 eclipse total in Burgos at 18:29 UT, its greatest off Iceland as published), the moon's disc over the sun's, the corona, the horizon's glow all round, the sky a deep twilight in totality and the ground's light, the eye and the agents' sight with it; the lunar one greyed in the penumbra and copper-red in the umbra (2025's and 2026's total ones within 2 minutes and 0.01 of their magnitudes), the moonlight with it; Weather › Sky › Eclipses jumps to the next one (solar or lunar here, a blood moon, a total solar one at its track: sim/eclipses.js). The moon orange, larger and flattened low down. The stars of the Yale Bright Star Catalogue (5080 to V 6.0, public domain, 42 KB) wheeling round the pole for the latitude, coloured by spectral type, dimmed and twinkling low down; the Milky Way with its dust lanes (procedural, in the dome); Venus, Mars, Jupiter and Saturn where they are (Standish's elements). Meteors any clear night and the seven showers on their dates with their radiants and rates, a fireball now and then. The aurora by geomagnetic latitude and a Kp setting (Weather › Sky, `&kp=`), curtains that ripple and drift, lighting the snow and the water a little and the agents' night (`skyLightOf`). All by tier (render/nightSky.js `SKY_TIERS`). test/nightSky.test.js.
- **What's left:** the aurora's curtains end in a hard outline at their top and bottom (the browser check, aurora_overhead.png); no constellation lines (the real stars make them out; an overlay would want the IAU stick figures); the stars' proper motion, nutation and aberration (≤ 20") and the planets' light time are left out; the Milky Way is procedural (no panorama), its brightness tuned by eye; Mercury and Uranus are not drawn; the aurora's oval follows Kp alone (no substorms, no solar-wind data) and its curtains are a few ribbons, not a volume (no raymarch tier); its light on the water is the sky colour's tint, not a reflection of the curtains in the mirror; the eclipse's shadow does not sweep across the ground as a visible edge (the whole scene darkens together); a solar eclipse's darkness is the sky's elevation look, not a sky model of the shadow's edge.

  - **Today:** the moon's position and phase come from the date, time and place ([sim/sky.js](../../src/sim/sky.js)), and it lights the night by phase. The stars are hidden by cloud and haze.
  - **Wanted** (all by the scene's date and place where they can be, and lighting the ground and the agents' night sight, [perception.js](../../src/ai/perception.js), where they do):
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

- **One weapon state for the AI and you** ([ai/weaponState.js](../../src/ai/weaponState.js)): the
  magazine empties round by round, each spare counted with its own rounds (a **tactical reload** puts
  a part-used one back in the pouch; a dry one drops the empty), the **reload in phases** (release,
  draw, insert, the bolt worked when dry; a pump shotgun shell by shell) holding fire for the gun's
  time × experience × what is fitted; the AI's reload follows the same plan (ai/soldier.js `manage`,
  the same totals as before) and drops its magazine through `host.magDrop`.
- **Cases and magazines as things** ([sim/brass.js](../../src/sim/brass.js), drawn instanced by
  [render/brass.js](../../src/render/brass.js)): out of the port (1.8–3.2 m/s to the right), they fall,
  bounce off the voxels (brass on stone jumps, on soil it stays), roll, tick as they land (`brassTick`:
  audio/sound.js plays brass or a steel magazine on what it hit) and lie; capped by tier (cases 24–320,
  magazines 4–32), the oldest first; nothing a step while all lie still, the instances redrawn only on
  a change. A magazine with rounds in it is picked up with E (the rifle's and the carbine's fit each other).
- **Attachments** ([ai/attachments.js](../../src/ai/attachments.js)): optic (red dot ×1.5, a 4–12×
  scope with a mil-dot reticle), suppressor (the report −27 dB, so the AI hears it over ~60 % of the
  range by ai/perception.js; the flash ×0.15; 2 % slower; +18 cm, +0.55 kg), foregrip (rise ×0.85),
  an under-barrel **40 mm launcher** (its own rounds, its arc, its own reload; fired as a world
  projectile that bursts where it strikes), bipod (deployed prone or rested: the sway ×0.12), light,
  laser. What fits which gun; kept in the kit (`kit.attach`, saved with the agent), counted in the
  loadout's weight (ai/loadout.js `kitMass`) and handling (`handlingK`), drawn on the weapon in the
  Rig, on your figure and on the soldiers ([operator/attachMeshes.js](../../src/operator/attachMeshes.js))
  and on your first-person gun ([walk/viewModel.js](../../src/walk/viewModel.js)). The Rig's
  **Gear & loadout › Attachments** ([rig/attachPanel.js](../../src/rig/attachPanel.js)).
- **The sniper**: the **marksman branch** in [ai/skills.js](../../src/ai/skills.js) (the sniper rifle,
  the scope, the bipod, breath control, the ghillie suit), not in any archetype's own list; the
  Sniper agent has it, with a scope, bipod, suppressor and a ghillie suit (ai/loadout.js: camo 0.7
  for the AI's eyes). The **sway** ([ai/sway.js](../../src/ai/sway.js)): by heart rate, stance
  (standing, kneeling, prone, rested, the bipod), fatigue and experience; Shift held while aiming holds
  the breath (× 0.22 for 3–7 s by experience and fitness), then the strain (up to × 2.4, the heart
  climbing), then a recovery. The scope's picture ([walk/scopeView.js](../../src/walk/scopeView.js))
  with its reticle wandering by the sway; the wheel steps the zoom. **Drop and wind**
  ([sim/bulletFlight.js](../../src/sim/bulletFlight.js)): drag by a G1 BC, gravity, the weather's
  wind; zeroed at 100 m; the hitscan bent to where the curved round lands (`chordDir`): a 7.62 mm
  round falls ~2.5 m below its bore line at 500 m. **The AI marksman** uses the same sway: on target he
  holds his breath and fires at a steady moment (ai/soldier.js `sniperTrigger`, ai/squad.js).
- **First or third person** ([walk/viewMode.js](../../src/walk/viewMode.js)): the game menu's
  Controls › View and H / F6 (kept as the setting). Your weapon handling is one module
  ([walk/arms.js](../../src/walk/arms.js)) that does not know the view (test/arms.test.js plays the same
  script in both and gets the same events); what you breathe, reach, light and shoot from is your
  eyes (`eyeP`), not the camera: before, in third person the face's air and heat, the lamp, the
  beam, a strike's reach and the muzzle were taken at the camera 2.6 m behind you. From behind, the
  shot goes from your muzzle to what the crosshair is on; your figure plays the aim, the shots, the
  reload; through a scope the view is the scope's in both.
- **A follow camera** ([cinema/followCam.js](../../src/cinema/followCam.js)): rides behind a round, a
  grenade, a 40 mm grenade, a rocket, an arrow or a drone, the world slowed (a round × 0.03, the rest
  × 0.3, a drone in real time), back when it lands. The **bullet cam**
  ([sim/camRound.js](../../src/sim/camRound.js)): a visible round flown along the ballistic path to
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

- **The topographic map** ([editor/topoMap.js](../../src/editor/topoMap.js)): 🗺 Map (M) in the Terrain
  mode, over the top and the tilted view: contour lines by marching squares over the terrain's height field
  at an interval (index contours every fifth), draped at their own heights; the ground by height
  (hypsometric) or by its surface, or lines only; the trees as dots by group; a legend. Drawn again on
  every change of the terrain.
- **Weather in the editor** ([editor/terrainMode.js](../../src/editor/terrainMode.js) `weatherFolder`,
  `runWeather`; main.js `applyWeather`): wind and direction, rain/snow, temperature, humidity, sun,
  fog, time of day, season, put into the sim and the view at once; ▶ Weather runs the sim at a chosen
  speed (snow faster still): the trees sway, rain falls and wets, snow builds; ⟲ back to the ground as edited.
- **Areas with a character** ([models/terrainCharacter.js](../../src/models/terrainCharacter.js)): an
  area's `character` volcanic (a patchy heat field: lava pools ≥ 1050 °C, basalt, ash and black sand,
  steam vents), eternal snow (a ragged snow line, snow kept at its depth: sim/snow.js `keep`; glacier
  ice above), a boulder field (boulders by density, sizes spread). Heat held by
  [sim/geothermal.js](../../src/sim/geothermal.js) (vents, hot ground, hot springs, lava), its vents and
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
- **Tests**: [test/terrainCharacter.test.js](../../test/terrainCharacter.test.js): contours at their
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
of rivers and ponds due to sun / rain". Engine page: [weather-sky-water.md](../engine/weather-sky-water.md#water-on-the-land-run-off-mudflows-evaporation-and-floods),
[the sea by its floor](../engine/weather-sky-water.md#the-sea-by-its-floor-the-wind-and-the-moon),
[physics-and-sound.md](../engine/physics-and-sound.md#floating-archimedes-boats-the-carrier).

- **Run-off downhill** ([sim/runoff.js](../../src/sim/runoff.js), on the rain water's field
  [sim/rainPuddles.js](../../src/sim/rainPuddles.js)): the rain the ground cannot take (by the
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
- **Drawn** ([render/rainPuddles.js](../../src/render/rainPuddles.js)): running water's ripples and
  foam streaks carried at its speed, brown with the earth it carries.
- **Evaporation and floods** ([sim/openWater.js](../../src/sim/openWater.js)): Penman's open-water
  evaporation (sun, warmth, wind, the air's humidity) off the puddles and off the ponds' and rivers'
  surfaces (their top voxels, every 2 s); rain and run-off raise them; over their banks the water
  left on the land is a sheet of the rain water's field again (it runs back, soaks, dries); a river
  running out of the world runs on at its starting level over a weir at the edge. The ledger
  (w.waterLedger): the water conserved apart from rain, evaporation and what runs out.
- **Waves by the floor, the wind and the moon** ([sim/seaState.js](../../src/sim/seaState.js),
  [render/oceanShore.js](../../src/render/oceanShore.js)): the wind's fetch (JONSWAP) in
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
- **Tests**: [test/runoff.test.js](../../test/runoff.test.js) (rock sheds, sand soaks; a stream in a
  valley; a mudflow moves earth downhill; the map's flow and flood),
  [test/openWater.test.js](../../test/openWater.test.js) (evaporation by the weather; a pond
  evaporates in sun and rises in rain; a river overflows and drains back; the water conserved),
  [test/seaState.test.js](../../test/seaState.test.js) (the fetch; shoaling and breaking; spilling and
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
  - The tide's range is the scene's (no amphidromes or resonance; the diurnal part a fixed tenth); one
    shore wave of the peak period (no groups or sets), no rip currents, longshore drift or set-up.
  - The run-off costs ~150 ms a simulated second on a 72 m terrain in heavy rain: a coarser grid
    (0.5 m cells) for big worlds would cut it ~8×.

## Phase CY — vibration and pressure waves: the ground shaken, the air pushed, the water struck

**Status: built 2026-12-01 (branch `terrainShake`, part 3 of 3 of CW's request); node-tested; seen in a browser.**
The request (user, 2026-11-30): "A tank, heli, jet,... shakes ground and vibrates water, trembling and
moving of leafs and trees (foliage) due to pressure waves. Also when hovering above water/ocean, or a
bomb that gives a shockwave/splash in the water."

- **One field** ([sim/shake.js](../../src/sim/shake.js), `w.shake`): steady sources gathered from the
  vehicles ten times a second (a tank or a heavy truck moving, a helicopter's rotor, a jet and its
  path of the last 3 s), passing blasts added by `explode` / `battleBlast` (`shakeBlast`) and a jet's
  sonic boom. Sampled by each system: `groundShakeAt` (PPV by distance and ground: √(r0/r) spreading,
  Bornitz loss by rock / hard / soil / sand / mud; a blast by the USBM law, its front at the ground's
  wave speed), `airShakeAt` (rotor wash as a wall jet from vi = √(mg/2ρA), a jet's wake, a blast's
  wind by Sadovsky and Rankine–Hugoniot; also inside sim/airAt.js), `feels`, `cameraShake`,
  `shakeView` (for the renderer). Details: [physics-and-sound.md](../engine/physics-and-sound.md#vibration-and-pressure-waves-simshakejs-plan3-cy).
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
- **Tests**: [test/shake.test.js](../../test/shake.test.js): falls off with distance, further on rock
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

- **One entry** ([sim/nature.js](../../src/sim/nature.js)): `natureAction(sim, { earthquake | tsunami |
  tornado | dustDevil | meteor | meteorShower | comet })`, from a Story edge's action
  (story/runner.js; the Story page's "Then nature strikes" and its strength), the Terrain editor's
  🌋 Nature's forces (where the view looks) or the console; `w.nature` stepped by `stepNature`
  (sim/simulation.js, before the vibration field), nothing while none is on. The ground's columns
  changed with the terrain's shell kept ([sim/groundEdit.js](../../src/sim/groundEdit.js)).
- **Earthquakes** ([sim/quake.js](../../src/sim/quake.js); the ground motion in sim/shake.js `QUAKE`):
  PGV by magnitude, hypocentral distance and the ground (a Joyner–Boore form; MMI by Wald 1999), the
  P and S waves arriving by distance, the strong phase by M; through the vibration field the camera,
  the grass and trees, loose things and the AI feel it. Fissures past MMI 7.6, landslides of loose
  ground past the pseudo-static slope, buildings cracking and crumbling by their material (SEISMIC)
  and the support check bringing down what they held, toppling outward; windows broken; people
  stumbling, falling, taking cover indoors and running out (`e.refuge`, ai/enemies.js); aftershocks
  (Båth, Gutenberg–Richter, Omori); under the sea, a tsunami. Details:
  [physics-and-sound.md](../engine/physics-and-sound.md#earthquakes-and-meteor-strikes-simquakejs-simmeteorsjs-plan3-cz).
- **Tsunamis** ([sim/tsunami.js](../../src/sim/tsunami.js)): the sea draws back (the tide's level plus
  `w.seaSurge`: sim/seaState.js), a bore runs in, the flood stands under the run-up line by the
  ground's height and only where joined to the sea, sweeps people, carries loose things and boats,
  breaks what is built at its front, drains back, the rest left to the run-off sheet. Drawn as a
  heightfield of the flood (render/natureFx.js). Details:
  [weather-sky-water.md](../engine/weather-sky-water.md#tsunamis-tornadoes-and-dust-devils-meteor-showers-and-comets-plan3-cz).
- **Tornadoes and dust devils** ([sim/tornado.js](../../src/sim/tornado.js)): a travelling, wandering
  wind hose (sim/stirrers.js, into the air model: fire, smoke, foliage, sand and airAt feel it; its
  funnel render/stirrers.js's), EF0–5 and dust devils (by themselves on a hot, dry, still afternoon
  over bare ground); people and cars lifted by drag over weight, spun up and thrown out; light loose
  things whirled, heavy ones not; what is built and the crowns torn off along its path.
- **Meteors and comets** ([sim/meteors.js](../../src/sim/meteors.js), sim/nightSky.js `cometDir`,
  `cometTail`): a strike's fireball, crater (bowl, ejecta, raised rim, a hot floor), blast,
  shockwave and fires; showers of streaks with a rare strike; a comet with its tails away from the
  sun. Drawn by render/natureFx.js (also: the orbit camera shaken by the ground).
- **Cost**: nothing without one (a dust devil's chance every 5 s on a hot day: a few comparisons). A
  quake: a quarter of the columns and an eighth of the solids four times a second; a tsunami: a flood
  fill of the column grid four times a second; a tornado: its hose in the air model and the columns
  under it; a strike: its crater once. The renderer: the flood's mesh rewritten when it changes, a
  few hundred points for the sky.
- **Tests**: [test/quake.test.js](../../test/quake.test.js), [test/nature.test.js](../../test/nature.test.js)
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
  - A comet stays where it is put (no orbit); the shower's streaks are drawn by render/natureFx.js,
    not render/nightSky.js's pool; no capture of a shower yet.
  - A strike on a large scene stalls the page for seconds (to trace: explode's fragments as rigid
    bodies); the crater is hidden by the blast's smoke for a while.
  - The wind hose's dust (render/stirrers.js) is unlit: it glows at night.

## Phase DA — rigged vehicles and doors, getting in and out by a clip, a clip's soundtrack

**Status: built 2026-12-02 (branch `rigVehicles`); node-tested; seen in a browser (below).**
The request (user, 2026-12-01; docs/TODO.md item 4): "Rigging also on cars, doors, boats ... ->
animation of doors open/close, boarding/offboarding, ..." and "Rigged animation can have soundtrack,
so editor panel required."

- **Rigged parts** ([rig/rigParts.js](../../src/rig/rigParts.js) `RIGS`): a car, an SUV, a van, a tank,
  the helicopter, a boat and the jet, and the world's doors (hinged, sliding, double) and barrier
  gates, each part on a pivot, about an axis, within its limits (`partDef`, `clampPart`,
  `partTransform`): doors (hinged; the van's sliding), the boot, the bonnet, the tailgate, the van's
  rear doors and loading ramp, the tank's hatches, the jet's canopy, a boat's gunwale step, stern
  ladder and cabin door, a door's leaf or leaves, the barrier's arm. Limits edited in the Rig are kept.
- **Clips of parts** (`partClip`, `clipsOf`): each part's open and close, and the **two-actor** clips
  of a person and a part (`car.getIn` / `getOut`, the SUV's, the van's by its sliding door, the tank's
  hatch, the helicopter's skid and door, the boat's gunwale step, from the water up its ladder): the
  part's openness keyed over time, the person's line from his stand to the seat (in, up, turn) and his
  figure's clips, their named phases and seat time, their sound cues. Kept edited in the browser
  (`fireSim.partClips`).
- **The Rig** ([rig/partsRig.js](../../src/rig/partsRig.js); object *Vehicle parts, doors & boarding*,
  or 🚪 in a vehicle's section): the mesh's own parts where it has them, panels where not; every clip on
  the one transport, the person the Rig's figure; a part or the person keyed at the time shown; Save,
  Revert. ([editor-and-tools.md](../engine/editor-and-tools.md#vehicle-parts-doors-and-getting-in-and-out--parts-rigpartsrigjs-rigrigpartsjs))
- **Getting in and out by them** ([sim/boarding.js](../../src/sim/boarding.js)): the cars' walk-in
  crews (sim/occupants.js, the same times and phases as before), the squads mounting up
  (ai/squadVehicle.js through ai/vehicles.js `boardingRun`: no more crouch-and-snap), you
  (walk/boardClip.js: from your eyes before you take the wheel, the controls or the oars); the seat
  logic stays each vehicle's. ([vehicles.md](../engine/vehicles.md#getting-in-and-out-by-the-rigged-clips-plan3-da))
- **The world's doors and gates on their clips** (render/doors.js `doorSwing`, render/gates.js
  `gateOpenness`): eased from where they are, the creak cued at the door.
- **A clip's soundtrack** ([audio/cues.js](../../src/audio/cues.js), [audio/cueSounds.js](../../src/audio/cueSounds.js),
  [editor/soundtrackPanel.js](../../src/editor/soundtrackPanel.js)): cues on a clip's timeline (a
  synthesised sound of the library, or an audio file imported and kept with the clip; time, volume,
  loop, length; music tracks on their own lane), in the Clips folder and the parts' pane; saved with
  custom clips and overrides (ai/customAnims.js) and the parts' clips; played in the Rig, in Play and
  the films (operator/rig.js `clipEvents`, `setCueSink`). Door creaks, the latch and slam, steps on the
  ground and on steel, a ladder's rungs, the engine starting: the boarding clips' defaults.
- **Tests**: [test/rigParts.test.js](../../test/rigParts.test.js), [test/rigBoardAI.test.js](../../test/rigBoardAI.test.js),
  [test/soundtrack.test.js](../../test/soundtrack.test.js); occupants, carSeat, squadVehicle and the
  Rig's tests as before.
- **Seen in a browser** (2026-12-02, one headless GPU Chrome; captures in %TEMP%claudeigVehicles-shots): the
  car with its four doors, boot and bonnet open; getting in mid-way (the figure at the open door);
  the tank, the commander up on the hull by the open hatch; over the boat's side by the gunwale step;
  the Soundtrack panel on car.getIn with its five cues and a music track; no exceptions. The panel's
  rows were stretched by the dock's full-width inputs (fixed after, not re-captured); a mount-order bug
  (the pane before a kind) fixed.
- **Left**: the squads getting out of a boat or a helicopter still step out at once (the cars' by the
  clip); the world draws a double door as one leaf; the car's back doors, boot and bonnet, the van
  and the tank's hatches are panels over the mesh; the person's hands are not pinned to the handle;
  the tank crews (ai/tankCrew.js) and the frigate's boats keep their own ways aboard; the built-in
  figure clips as made carry no cues (an edit adds them).

## Phase DB — sculpted faces: eyes, mouth, teeth, brows, the woman's head

**Status: built 2026-12-02 (branch `sculptFaces`); node-tested; seen in a browser (below).**
The request (user, 2026-12-01; docs/TODO.md item 5): "Further improving sculpting: eyes colours, size,
mouth, teeth, eyebrows, ..." ([people-and-ai.md](../engine/people-and-ai.md#his-face-sculpted-eyes-mouth-teeth-brows-the-womans-head-simfacesculptjs-rigfacepaneljs))

- **The face as data** ([sim/faceSculpt.js](../../src/sim/faceSculpt.js)): 38 sliders and three colours
  (iris, lips, brows), the missing teeth; presets (whole faces; eye and brow shapes laid over); kept
  compact in his looks (`looks.face`), saved with the agent (ai/agents.js), into his squad.
- **One uniform array, one program** (`faceUniforms` → `uFX`, 13 vec4s; 'operator-v12'): the eyes moved,
  scaled and tilted with their lids and pit ([operator/faceRig.js](../../src/operator/faceRig.js) `eyeMove`),
  the lids' arcs and a monolid (`lidPoint`), the teeth's size; the face's shape by smooth fields
  (`faceShape`, FACE_SHAPE_GLSL: mouth width, lips, the bow, corners, nose, cheekbones, jaw, chin, ears,
  forehead, width, a hood, the woman's brow ridge and jaw); the iris (pattern, collarette, crypts,
  limbal ring, pupil, near only in full), sclera, lips, teeth (shade, gaps, missing), brows and age
  lines painted ([operator/garment.js](../../src/operator/garment.js)). No mesh or program per man.
- **The animation drives it** (the pose first, the sculpt after; the shut lips stay sealed whatever
  their fullness; the teeth seen only with the jaw open).
- **The woman's head**: a woman's body gets it (her proportions as `FEM` deltas, a softer brow ridge,
  rounder jaw); `fem: 0` keeps a man's head.
- **His hair follows** ([operator/hairGroom.js](../../src/operator/hairGroom.js)): the shells moved by the
  same fields, the brows by the sculpted line and colour; cached by the face's key.
- **The 😀 Face tab** ([rig/facePanel.js](../../src/rig/facePanel.js), in [rig/sculptPanel.js](../../src/rig/sculptPanel.js)):
  presets, the groups' sliders, iris swatches, the teeth's toggles, a line said and the expressions,
  the face framed, the body's brushes on his head; live, saved as each slider ends.
- **Tests**: [test/faceSculpt.test.js](../../test/faceSculpt.test.js), test/sculptPanel.test.js *the 😀 Face
  tab*; faceAnim, garment, groom, groomFigure, bodyLayers, rigAgents, sculptFigure as before.
- **Seen in a browser** (2026-12-02, one headless GPU Chrome; captures in %TEMP%/claude/sculptFaces-shots,
  df-01..12): the program compiles (D3D11); three faces sculpted apart in the lab (blue round eyes and
  full red lips; a green-eyed monolid with angled brows and a broad jaw; grey hooded eyes, straight
  pale brows, a long nose, big ears), and angry; the iris close (fibres, crypts, collarette, limbal
  ring; amber with a wide pupil and a yellowed sclera); teeth with gaps and three missing seen with the
  jaw open, none shut; the woman's head beside the man's (front and three-quarter); the 😀 Face tab in
  the Rig's sculpt mode, a face set through it and saved. After it: the gaps between teeth narrowed
  (they read as a barcode at 0.6) and the bloodshot veins made stronger (not re-captured).
- **Left**: the faces' fields do not reach the long hair's cards (only the shells follow); the lower
  lid stands a little off the skin below it in a close-up (as before this phase); the Face tab frames
  the face off-centre beside the panel; the vertex normals are not turned by the shape's fields (a
  slider at its end shades a little flat); the woman's neck seam (docs/TODO.md) not looked at.

## Phase DD — moving through water and blood in it: bow waves, wakes, splashes, a red cloud carried downstream

**Status: built 2026-12-02 (branch `waterFx`); node-tested; loaded in a browser, its effects not yet seen (below).**
The request (user, 2026-12-01; docs/TODO.md item 2): "Further enhancements to water: blood mixes in the
water; moving/running through water/fluid results in wave shape on water and splashes."
([weather-sky-water.md](../engine/weather-sky-water.md#moving-through-water-bow-waves-wakes-splashes-blood-in-the-water-simwaterwakejs-simbloodwaterjs-plan3-dd))

- **One wave field round the eye** ([sim/waterWake.js](../../src/sim/waterWake.js)): 160² cells of 0.25 m
  over whatever water lies there (ponds, rivers, the run-off's sheet, the sea), shallow water's wave
  equation by the depth, banks reflecting a little and damping the rest, a sponge at its edges; nothing
  while nobody moves in the water.
- **The bodies**: men wading, running, swimming (through sim/wading.js `wade`: the agents and you), cars,
  trucks and tanks in a ford, boats under way hold a bow wave (a share of V²/2g, by the depth and their
  size) and a trough behind; faster than the waves they leave a V of half angle asin(c/V) (narrower the
  faster and the shallower), slower they send rings ahead.
- **Splashes by speed**: a runner's feet each stride (none at a walk), a swimmer's arms each stroke, a
  sheet off each side of the wheels or tracks; into the splashes' crowns (render/cetaceans.js) and the
  spray (render/waveSpray.js).
- **Drawn as a real height** ([render/waterFx.js](../../src/render/waterFx.js), render/waterOptics.js
  WAKE_GLSL): every water's vertices rise by the field (ponds and rivers, the puddles, the sea near the
  eye) and its slope tilts their normals (mirror, refraction, glint). The wading rings of R stay.
- **Blood in the water** ([sim/bloodWater.js](../../src/sim/bloodWater.js)): a drop falling in, a wound
  under the water; sparse tiles of 0.5 m cells made where it goes, carried by the current (a river's,
  a whirlpool's, the wind's drift on open water) and spread by the eddies as finite volumes (kept), held
  by the banks, settling away in ~15 min; the water reddened by the blood over each square metre
  (haemoglobin's absorption, a dark red scattered back: `wBloodTint`) on the ponds, rivers, the sea and
  the puddles.
- **Costs**: the field ~0.25–0.3 ms a step while live, none idle; the blood ~0.7 ms every 0.2 s for a
  cloud carried down a river (13 tiles), none without blood.
- **Tests**: [test/waterWake.test.js](../../test/waterWake.test.js), [test/bloodWater.test.js](../../test/bloodWater.test.js);
  wading, wounds, waterOptics, water, waterConservation, rainPuddles, runoff, seaState, hullSpray, dive,
  shake as before.
- **In a browser** (2026-12-02, one headless GPU Chrome; captures in %TEMP%/claude/waterFx-shots): the
  scenes load and the shaders compile (no failed programs), the field and the blood step in the page
  (the stream of riverBank: 1.5 l spreading over 3–6 tiles, ~0.2–0.6 ms a step; a runner across it: the
  field live at ~0.7–1 ms a step, his splashes in the pool; a swimmer down it). But the inland water of
  riverBank and shakeLand draws black in headless Chrome on this base (f1646905) with or without this
  branch (base-stream.png against mine-stream.png), so the blood's red and the waves' shape could not be
  seen there; terrainWater has no sim/river.js river (the run-off's) and the tank in shakeLand did not
  take a lap set across its pond: the river and the ford are node-tested only.
- **Left**: no dispersion in the field (a fast boat's V narrows past Kelvin's 19.5°; deep water's slow
  movers send rings, not Kelvin's fan); 40 m round the eye only; the waves move no floating things; the
  blood is one layer through the depth (no plume seen from under the water), not carried by the
  run-off's flow; the vehicles' sheets are the front wheels' only.

## Phase DC — forces, damage and destruction: action and reaction, fragments that hit, walls that fall, tanks that crush

**Status: built 2026-12-02 (branch `destruction`); node-tested; seen in a browser (below).**
The request (user, 2026-12-01; docs/TODO.md item 3): "Shooting: action = reaction, the tanks, guns
also move slightly due to force back." "Exploding pieces also have impact on agent, walls, ..; a wall
can crumble on its own weight after being shot at and fall on an agent who dies, ..." "Tank driving
over objects will crush them due to its weight eg crates, cars, ...; Add this also to the Armour range
showcase (riding over car, crate, having a small pond, ...)."

- **Action and reaction** ([sim/reaction.js](../../src/sim/reaction.js)): every shot pushes back on
  what fired it by the round's momentum and its gases' (I = m v + m_c · 1500 m/s): the tank's hull
  surges, nods back on its torsion bars and rolls from a shot to the side (`hullKick`, 26–35 kN·s);
  a 12.7 mm on a pintle shakes its jeep's or boat's body (an impulse at the gun) and pushes its gunner
  (`gunnerPush`); the rifle's rise one rule for the AI and for you (ai/recoil.js `riseFor`, by the
  hold: aimed, the hip, a bipod) and its kick into the shoulder (`shotReaction`); the command post's
  howitzers run back and slide on their trails (`trailRecoil`).
  ([physics-and-sound.md](../engine/physics-and-sound.md#action-and-reaction-simreactionjs))
- **Fragments** ([sim/fragments.js](../../src/sim/fragments.js)): a cased charge's pieces by the
  Gurney speed and the air's drag; 24 a burst tracked (96 at most) against men and voxels, the rest
  statistically (Poisson hits on the men in the open); wounds by the anatomy, knock-downs by the
  blast's impulse and the pieces' momentum, masonry chipped and cracked, thin walls holed, glass broken.
  ([physics-and-sound.md](../engine/physics-and-sound.md#fragments-simfragmentsjs))
- **Walls that fall under their own weight** ([sim/collapse.js](../../src/sim/collapse.js)): a wall
  shot, blasted or chipped is looked at round the damage: a row crushed by the load over it, a span
  over a breach sagging (cracking a step at a time) and coming down, a wall without its foot toppling;
  what falls crushes, wounds or kills the men under it by its energy and buries them; their friends
  dig them out. ([physics-and-sound.md](../engine/physics-and-sound.md#walls-that-fall-under-their-own-weight-simcollapsejs))
- **Tanks crush what they drive over** ([sim/tankCrush.js](../../src/sim/tankCrush.js)): walls and
  crates by their bending strength against its push (a 2 m bunker stops it), cars shoved, climbed and
  flattened (roof to the sills, glass out), loose crates and drums flattened, saplings snapped, a pond
  waded with a bow wave and the water's drag; its drivers no longer stop for them; it sits on its
  tracks (sim/groundContact.js). The **armour range** has them on the driving tank's lap, out of the
  firing lane: a car, five crates, three drums, a fence, a pond in a low bank, a sapling
  (models/looseProps.js for the loose ones). ([vehicles.md](../engine/vehicles.md#the-armour-range-the-tanks-gun-the-rocket-truck-the-naval-launcher))
- **The meteor strike's stall** (CZ's): the simulation alone does not stall in node (a strike's first
  steps a few hundred ms); what a strike throws at the page at once is bounded: at most 8 new rigid
  chunks a step (4000 voxels; physics/simPhysics.js `capture`), at most 16 debris landings a step
  heard (sim/vessels.js `LANDINGS`: each was a synthesised impact sound).
- **Tests**: [test/destruction.test.js](../../test/destruction.test.js) (recoil momentum = the round's;
  the hull nods and rolls; fragments wound and knock down; a breached wall comes down on a man, buries
  him, he is dug out; a tank crushes a car, crates, drums, a fence and a sapling but not a bunker; the
  strike's cost bounded); test/armourRange.test.js (the driving tank's lap through the props; the
  bunker test given 62 s for its nine or ten rounds); test/tankCrew.test.js (the crew's advance seen on
  its way: on its tracks it gets there in under 6 s); recoil, arms, weaponState, sway, ballistics,
  impact, wounds, combat, fixes, furniture, carCrash, crashDamage, cars, rigid, nature, quake, shake,
  military as before.

- **The stall traced in the browser** (2026-12-02, one headless GPU Chrome, `shakeLand`, low): the
  culprit was not the fragments: the strike made 2–5 rigid chunks (felled trees) and ~300 ejecta. The
  meteor's flash (render/natureFx.js) was a PointLight hidden until the strike: shown, it changed the
  scene's light count and every lit shader recompiled (this machine's first compile of the scene's
  programs: ~38 s in `getProgramInfoLog`). Kept in the scene, dark until used (as render/enemies.js
  does its flash-bang's): the strike's frames after it at most 3.2 s (the crater re-meshed on the
  main thread: "world surface meshing back on the main thread"), no stall.
- **Seen in a browser** (2026-12-02; captures in %TEMP%\claude\destruction-shots): the firing tank's
  hull nodding back with the shot (`tank-fire-1.png`, 35.4 kN·s, its nod 0.39°, settled in 0.25 s);
  the driving tank's lap: the car crushed flat with its glass out, the crates and drums flattened in
  its tracks (`crush-12.png`); a grenade beside a man by the brick wall: he is down, nine fragment
  wounds by the anatomy, the wall chipped (`frag-2.png`); a breach shot through the wall's foot: the
  brickwork over it sags and comes down on the man in it, 960 J on his head, dead and buried under 24
  pieces (`wall-fall-3.png`).
- **Left**: in the browser the driving tank's lap went round the pond (its route there differs from
  node's, where it wades 0.86 m deep), and the pond's bank drew as a black block (the dark terrain
  water seen in CW's captures) — not looked into; the AI's figure does not show the shoulder's kick;
  tracked fragments are not drawn; the statistical hits do not reach the player or animals; a
  collapse looks at a 4 m window; a sagging span is not drawn bending; the tank crushes by rule, not
  by contact forces, and not boats or tanks; the crater's re-meshing costs a ~3 s frame.

## Phase DE — clouds by the weather, the wind on the map, bamboo

**Status: built 2026-12-02 (branch `weatherLook`); node-tested; seen in a browser (below).**
The request (user, 2026-12-01; docs/TODO.md item 1, *nature's forces*): "clouds form, grow and merge with
humidity and rain (cumulus to cumulonimbus), darken as they thicken, show rain shafts falling from them,
and flash inside with lightning"; in the Terrain editor "show the wind's direction and strength (arrows or
streamlines on the map and in the view)" and "bamboo forests (a bamboo grove as a forest type)".

- **Clouds by the weather** ([sim/clouds.js](../../src/sim/clouds.js) `cloudTarget`, `stepCloudLife`,
  `cloudLayer(weather, t, life)`; [weather-sky-water.md](../engine/weather-sky-water.md#clouds-by-the-weather-plan3-de)):
  the sky's life, stepped by the simulation (`sim.cloudLife`, in the sky clock's time): *growth* (fair
  cumulus → congestus → cumulonimbus, from humidity × warmth × sun, showers, lightning, hail, a downpour or
  a storm called), *sheet* (nimbostratus, fog's deck) and *cover* (more as the air nears saturation), each
  approaching its target (growth ~4 min, decay ~8). As they grow the heaps merge (a second field of cells
  four times as big mixed in: `uCloudMerge`, one more texture lookup only then), deepen (0.5 → 3.2 km),
  their base sinks, they darken and grow denser. Without a life (pages, tests) the steady state.
- **Rain shafts** (`rainShaftAt`, `rainShaftParams`; render/clouds.js `rainShaft`, `rainAlong`): under the
  cores (a share of the sky growing with the rain, always within the cloud), leaning downwind, a veil under
  a sheet, virga in dry air; marched from the eye to the layer in front of the volume's clouds (`cloudRain`
  steps: 6 medium, 8 high, 12 ultra; render/quality.js), three looks on the flat layer.
- **Lightning in the cores**: in a grown cumulonimbus the sky flashes three times for each ground strike
  (the weather's `lightning`, no longer only in a gale), each in the deepest of twelve places looked at
  round the eye (`stormCoreNear`; render/view.js `lightning`).
- **The wind on the map** ([editor/windMap.js](../../src/editor/windMap.js); [editor-and-tools.md](../engine/editor-and-tools.md)):
  🌬 Wind (W) in the Terrain mode: arrows on a grid (filled, as long as the wind is strong, Beaufort
  colours) or streamlines (midpoint steps both ways from seeds), on the map in the top view and at a
  height in the tilted 3D view (tilting with the air's rise), a legend; from the simulation's air
  (sim/airAt.js) or the weather's profile; redrawn twice a second while ▶ Weather runs.
- **Bamboo** ([models/tree.js](../../src/models/tree.js) `bamboo`, models/treeKinds.js, render/trees.js
  `BAMBOO_SIM_GLSL`, `bamboo` leaf cards): a clump of jointed, hollow culms (internodes 10 → 40 cm, a
  bark segment every three, nodes ringed in the shader, waxy green to olive), branches from every other
  upper node with sprays of narrow leaves, a plume at the tip, a dead culm now and then; evergreen; sways
  ×2.6 a tree (`uSwayK`); burns (a crown fire through the leaves, the culms charred: willow's wood at a
  third of its density). The forest *🎋 Bamboo grove* (`FORESTS.bamboo`: a clump every ~2.5 m over a few
  ferns), the area preset *Bamboo grove*, the map's group *Bamboo*. Instanced and LOD'd as every tree
  (TreeBatch; leaf cards thinned with distance; the culms kept where twigs go).
- **Costs** (node): a cloud-life step ~0.7 µs a simulation step; a shaft looked up in JS ~10 µs, a flash's core found ~25 µs; the wind's arrows
  (256 on a 48 m terrain) 9–15 ms a redraw in the page (92 ms the first in the 3D view), streamlines ~40
  ms; a bamboo clump of 9 culms builds in ~0.2–0.3 s (306 segments, ~2000 wood and ~1000 leaf voxels at
  0.2 m). In the browser: see below.
- **Tests**: [test/weatherLook.test.js](../../test/weatherLook.test.js) (the clouds' stages in order,
  merging, deepening, darkening, decaying slower; humidity's cover; nimbostratus; shafts under the cores,
  leaning, virga; flashes in the cores; the sim's life; the arrows and streamlines along the wind, in a
  turned frame too; the bamboo clump's culms, internodes, hollowness, branches, the grove's scatter; a
  grove burning); cloudsSky, clouds, terrainCharacter (the bamboo forest's species), terrainMode,
  treekinds, vegetation, trees, foliage, qualityTiers (`cloudRain` a volume field), sky, nightSky,
  windDrift as before.
- **In a browser** (2026-12-02, one headless GPU Chrome, medium; a 48 × 48 m terrain with a hill and a
  bamboo grove of 32 clumps, 6672 bark segments, built in 77–148 s; captures in
  %TEMP%\claude\weatherLook-shots): the wind's arrows on the map (`r2-wind-map-arrows.png`: filled,
  yellow at the 7 m/s breeze's 9 m/s; 256 arrows in 9–15 ms), the streamlines (`wind-map-streamlines.png`,
  2108 segments in 40 ms), the arrows over the topographic map and in the tilted view (`wind-3d-arrows.png`);
  the grove close up (`r2-bamboo-closer.png`: ringed nodes, green to olive culms) and from afar
  (`bamboo-far.png`), in a gale (`bamboo-gale.png`); the sky from fair cumulus
  (`r2-clouds-1-cumulus.png`) through congestus to a cumulonimbus deck with rain shafts slanting under it
  near the horizon (`r3-clouds-3b-shafts-far.png`). The cloud pass at medium (263 × 154): 2.8 ms fair,
  3.3 ms congestus, 3.4–3.6 ms a storm with its shafts, the shafts' march within the noise (±0.2 ms).
  The whole frame on this laptop ran ~1 s with the grove in view (the scene's, with or without the new
  work: the arrows on, the bamboo close or far, the clouds all within it).
- **Left**:
  - The rain shafts read pale far off (the haze they fade into); they are in the sky's picture only, not
    in front of the scene's geometry; a weather zone's shower has no cloud or shaft of its own.
  - The flash in a core is not told apart in a still (the flash's own light dominates the frame).
  - The cloud life is not saved with the scene (a scene starts with its sky grown); no anvil on the
    cumulonimbus; the heaps merge by a second field, not by moving cells.
  - The wind's arrows at 2 m mostly show the weather's wind (the air's grid is asleep in the open: it
    follows the profile there); the hill's lee shows only where the air is awake.
  - Bamboo: the leaf sprays read as clusters from afar; no culms bursting with a crack in a fire; dark
    dead-wood blocks under the grove (the forest's `deadWood` objects) not looked into.

## Phase DF — spells aimed and unseen, what can happen to a body, the senses dulled

**Status: built 2026-12-02 (branch `bodyCombat`); node-tested; seen in a browser (below).****
The request (user, 2026-12-01; docs/TODO.md item 4, *agents*: the bullets *Spells*, *What can happen to
a body*, *Senses*): "invisibility: a shimmer when moving; seen by dogs or heat; every spell can be aimed
at a place, with a radius; spell areas drawn with a fluid-like shader edge"; "set on fire; crushed by
falling bricks; thrown aside by a blast; losing limbs or the head to a sword stroke or an explosion
(severed parts with the anatomy, bleeding)"; "dust (from a blast in sand, a sandstorm) blinds and makes
them cough; a flashbang blinds for seconds; a close bang deafens for a while (muffled sound, ringing),
makes them dizzy, and spoils the aim".
([people-and-ai.md](../engine/people-and-ai.md#what-can-happen-to-a-body-the-senses-dulled-spells-aimed-and-unseen-plan3-df))

- **Invisibility** (ai/magic.js `castInvisibility`, a node of the Magic branch under Ward): on him, or on
  everyone of his side in his circle, for 8–20 s by skill (fading in 0.6 s, out 1 s; a shot of his own
  shows him a moment). Seen (ai/perception.js `invisK`): still, 2 % of him and only within 2.5 m;
  moving, a shimmer (12 % + 6 % a m/s, out to 30 m). Thermals and any heat sight (`prof.heat`: m.thermal)
  see him as ever; a dog's nose (sim/dogs.js) never looked. A squad with an unseen enemy within 80 m
  goes on thermals; a hurt magician casts it on himself if they have none on (ai/magicAI.js). Drawn: his
  figure hidden, the light behind bent round his outline in a post pass (render/post.js SENSES: up to 4,
  the nearest within 80 m; faint still, strong as he runs).
- **Every spell aimed with a radius** (ai/magic.js `spellArea`, `spellAim`; `castSpell(… { at, r })`):
  a circle within the spell's range and size (fire bolt 0.4–3 m to 30 m, gust, ward, invisibility,
  the local weather 8–45 m, the gravity and time zones ½–1.6× their radius), its cost × r / r0: a fire
  bolt bursts over its circle (fire round its edge, the men in it alight), a gust reaches it, a ward as
  wide, a weather zone or a zone that big there. You: **I held** shows the circle where you look (red
  when it cannot be cast), **the wheel** sizes it, **let go** casts (walk/walk.js); telekinesis and the
  global weather cast at once.
- **Spell areas with a fluid edge** (render/spellAreas.js): each area a disc on the voxels' tops, its
  edge a band of domain-warped noise flowing round and out (ink in water), brightest at the rim, a veil
  inside, swelling in and thinning out; the targeting circle crisp with a turning dashed ring. The
  zones' spheres (render/zoneFx.js) flow the same way at their rim, at the zone's pace.
- **Set on fire** (sim/bodyHarm.js, from `e.onFire` as before: walking into flames, a fire arrow, the
  dragon, a bolt): his clothes burn region by region (the 18 of sim/bodyWeather.js), climbing ×2.2 faster
  than round and ×4 faster than down, faster as he runs; the clothes' fuel used up, the skin charred under
  them (`char`, drawn as a soot crust through the figure's mud mask); harm 9 /s all alight. He panics and
  runs (1.2 s elite … 4.5 s a recruit or a civilian), then **stops, drops and rolls** (rollLeft/rollRight,
  the flames smothered), up once out; water or a downpour puts him out; the dead burn on. Flames drawn
  per region alight, lying along him when down (render/bodyHarmFx.js; LOD 1 / ½ / ⅕ / 0 at 25 / 60 /
  120 m). For all the world's men now (the guards' own catch-fire moved there).
- **Crushed** (`crushBody`, from sim/collapse.js's falling masonry): the part flattened on his figure
  (its bones squashed across the blow, the parts beyond kept), blood pressed out under him; a skull
  past 600 J or a chest past 1400 J dead.
- **Thrown by a blast** (`blastThrow`, from sim/fragments.js's push): past 2.2 m/s of Δv (a 3 MJ charge
  a metre off; a grenade only at contact) he goes as a body through sim/thrown.js (kind 'blast': up and
  out, off walls, down, rolling, hurt by what he meets), drawn limp.
- **Severed** (`sever`; a sword's cut by `severChance`: the blade's energy against the bone's
  strength, a forearm likelier than an upper arm, the neck rarely, a thigh never; a blast by its
  impulse at each limb, `blastSever`: past 380 Pa·s, sure by 1030, two at most): the segments gone
  (sim/anatomy.js `posed`: shots pass where it was), the stump bleeding its artery's rate, an arm
  off no gun, a leg off crawling, the head off dead. The part a body of its own (`w.bodyParts`, 24 at
  most): tumbling, bouncing, rolling to rest, bleeding from its cut, a pool under it; drawn with its
  sleeve or trouser leg, the hand or the boot, the cut showing the anatomy (skin, fat, muscle in
  bundles, the bone's ring and marrow; two bones in a forearm or shin; the neck's spine, windpipe and
  arteries); on his figure the bone folded to nothing and the same cut on the stump.
- **The senses dulled** (sim/senses.js; `e.dulled`, the same rules for you: walk/walk.js): a **flash**
  blinds by how he faces it (in front 5 s at 2 m, to the side a third, behind a twelfth), sight down to
  3 m; a **bang** deafens by its level at his ears (the source's dB at 1 m − 20 log d − the walls; over
  140 dB, 0.6 s a dB, up to 30 s: hearing ×0.06) and over 158 dB makes him **dizzy** (sway, stumbles,
  aim off); **dust** (a blast on sand, soil, ash: a cloud growing to 3.2× the blast's radius, drifting
  with the wind, gone in ~14 s; a sandstorm: sim/sand.js's blowing sand) fills his eyes (cleared over
  3.5 s out of it; goggles or a mask keep it out) and makes him cough (heard, 62 dB). The AI: its sight
  and hearing cut (ai/perception.js `senses`), its shots off by `e.dulled.aim` (the squads' fire, the
  guards'). You: the white and a blur (the visor and the post pass), a sandy haze, double sight, the
  view swaying and wandering while dizzy, the sound muffled (the master's low-pass to 400 Hz) with a
  ringing that fades (audio/sound.js `ringing`), coughing.
- **Costs** (node, 40 men): idle 6–45 µs a step (a flame lookup a man every 0.25 s; the timings spread
  with the machine's load), busy 80–370 µs (10 burning, 10 blinded, a dust cloud, 6 parts flying);
  invisibility, aimed spells: nothing a step but the spell's own. Drawn: render/bodyHarmFx.js 0.1 ms a frame (0.2–0.3 at most) with an unseen man, a burning one, a part and
  its stump; the senses pass one full-screen pass only while it has work (off otherwise); the circles a draw each.
- **Tests**: [test/bodyCombat.test.js](../../test/bodyCombat.test.js) (the flash by facing, the bang by
  level, dizzy close, worn off; a flashbang in a world; dust on sand and not on concrete, coughing,
  goggles; invisibility still and moving, thermals; the aimed circles' range, size and cost, a zone of
  the circle's size, invisibility on one's own side; burning upwards, panic, the roll, out, char; crushed
  to death; thrown by a charge; severed by a sword, the part at rest bleeding, the head, a blast; the
  costs; the parts, stumps, circles and the unseen drawn); destruction, wounds, anatomy, magic,
  zoneMagic, skills, senses, combat, throws, dogScent, nightSight, gravityZones, timeZones, dragon,
  tactics, takedown, archetypes, focus, bodyWeather, bodyWeatherFig, playerView, gunSound,
  soundphysics, fixes, nightLight, drawCalls, perfTiers, frameCost, scenes as before.
- **In a browser** (2026-12-02, one headless GPU Chrome, `dojo`; captures in
  %TEMP%\claude\bodyCombat-shots): the unseen man walking along the brick wall: the bricks behind his
  outline bent and rippling, he himself not drawn (`r4-unseen-moving.png`, `r6-unseen-moving.png`); the
  targeting circle (crisp orange ring, the dashed ring, the cross) and two cast areas with their flowing
  fluid edge, one climbing the terrace's side (`r8-spell-circle-and-areas.png`); a man alight running,
  the flames off his legs and hips (`r8-burning-run.png`), then rolling (`r9-burning-roll-1.png`), out
  after 3 rolls and up; a forearm cut off lying in its blood, the stump on his figure (`r3-severed.png`,
  `r2-severed-part.png`); a man thrown up and back by a 3 MJ charge a metre off, limp in the air
  (`blast-thrown-air.png`); the dizzy and blinded player's view (the picture doubled and blurred,
  `senses-flashbang-dizzy.png`) and the dust's haze (`senses-dust.png`, through the post pass with the
  editor's camera). Found and fixed there: the discs faced down (culled from above); a guard's own clip
  for the roll (render/enemies.js now plays `e.anim` while `e.bodyCtl`); the shimmer made twice as strong;
  the char quicker. The frame on this laptop ~40–75 ms with or without it (the scene's). The shader
  programs all linked.
- **Left**: the char does not show on the soldier's uniform in the browser (his weather masks' mud
  channel did not reach those clothes: checked by eye only); a running man's flames are left behind him
  (the flames are the world's particles, not carried with him); the severed part is a simple limb of its clothes' colour (not the figure's own skinned
  mesh cut off); a crushed figure is squashed by its bones, not deformed by the blow's shape; the roll is
  the side roll clip on flat ground; the dust cloud is not drawn of its own (the blast's debris puffs
  are what is seen), and the sandstorm's dust is the sand's flux, not a dust field in the air; you are not
  shown your own shimmer; the unseen without the post pass (the low tiers) are hidden still and seen
  running; the AI does not shield its eyes from a flash or put on goggles in a storm.

## Phase DG — Crews and groups by their skills, ships damaged piece by piece

**Status: built 2026-12-02 (branch `crewsShips`); node-tested; seen in a browser (below).**
The requests (user, 2026-12-01 and 2026-12-02; docs/TODO.md items 4 and 6): "ships, tanks and other
vehicles have a crew whose skills matter: gunner, driver, helmsman, loader; a ship has gear and a load
(cargo, powder, shot) that weigh and burn; fire arrows on a crew, a burning deck"; "a group assigns its
members to positions by their skills (the archer with fire arrows, the best driver at the wheel, the
medic), and a group's own skills shape its tactics"; "learning by training at a place (a training camp, a
school, a master), unlocking nodes of the tree"; "under fire, or suspecting a threat, a squad secures the
area (covering arcs, checking) before mounting"; and boats and vehicles damaged piece by piece: "a breach
takes on water (the boat lists, settles and can sink); fire on the deck spreads and burns through; masts
and spars break (a shot, a blast, a storm, too much sail in a gale), falling with their rigging; ropes
snap: cut by a blade, an arrow or a shot, or by overload; a cut stay or sheet lets its mast or sail go;
sails tear and split, get holes, and catch fire; speed, steering and heeling follow what is left. Vehicles
likewise: wheels, tracks, engine and steering damaged piece by piece."

Built on what was there: the frigate and her crew (BC), the sea battle's damage and fires (BI:
src/ship/shipDamage.js, shipFire.js), the docks' repairs (BL), the tank crew (AP: ai/tankCrew.js), the
skill trees (ai/skills.js, ai/squadSkills.js: CS), the groups (ai/groups.js), the Story (AA), getting in
by a clip (DA: sim/boarding.js, ai/squadVehicle.js), a crash's harm (sim/suvParts.js) and the hit zones
(sim/ordnance.js).

- **Crews by their skills** ([ai/crewSkills.js](../../src/ai/crewSkills.js); [people-and-ai.md](../engine/people-and-ai.md#crews-and-groups-by-their-skills-training-securing-a-vehicle-plan3-dg)):
  two new disciplines in the tree (⚓ *Crew posts*: helm, seamanship, gunnery, loading, tank driving,
  command, damage control, the fire party; 🏹 *Archery*: the bow, fire arrows, volleys); a man's skill at
  a post from his tree and level (`postSkill`); posts filled by skill (`assignPosts`); × on a job's time
  and a lay's scatter (`timeK`, `errK`; a regular 1×; an unrated man as before). A tank's loader on its
  reload, its gunner on its lay (`crewOf`, ai/tankCrew.js, sim/tankDynamics.js); the best at the wheel
  takes it (ai/vehicles.js `assignSeats`); a ship's crew rated (`rateCrew`, the frigate's *Her crew's
  skill*): her helm (`ship.helmK`), her gangs on the sails (`ship.sailK`), her gun crews put in their
  places and drilled by skill (src/ship/crew.js GunCrew), her carpenter's party, her fire party.
- **A ship's gear and load** (src/ship/shipParts.js `F.load`; the frigate's *Her cargo*, *Powder*, *Round
  shot*): they weigh her down (120 t of grain: 0.26 m deeper), each gun fired takes its charge and ball,
  an unsecured cargo shifts to her low side; a cargo that burns feeds a fire on her gun deck; her
  magazine blows up only with powder in it, with its energy.
- **Fire arrows on a crew, a burning deck** (`arrowAboard`, from src/ship/frigateWorld.js
  missileHitsHer): into a sail (alight), a line (cut), a man (struck, burning, a fire at his feet), her
  deck (a fire); her deck's fires spread downwind and burn through to the gun deck.
- **Groups use the skill trees** (`groupTactics`, ai/agents.js `squadFromAgents`): its members at their
  posts by skill (the driver, the medic, the fire archers, a marksman: `m.post`, kept in the scene), and
  its style from its skills (*fire*, *standoff*, *assault*, *steady*) setting its aggression and morale.
- **Skills gained in the Story** ([ai/training.js](../../src/ai/training.js)): a training camp, a school, a
  master teach their disciplines to a tier; staying there he learns node by node (its cost × 40 s);
  `skillLearnt` / `trainingDone` events; the Story's action `{ train: { place, nodes?, … } }`
  (story/runner.js), an edge waiting for `{ event: 'skillLearnt', match: { node } }`.
- **Securing a vehicle before getting in** (ai/squadVehicle.js, the phase *secure*): suspecting a threat,
  or under one and not falling back, the ring round it covering every arc, a man (two) round it looking
  under it and in at the door, "Vehicle clear!", then the boarding as before; a hostile at it: "Contact at
  the vehicle!", given up. The scene *secureVehicle*.
- **Ships damaged piece by piece** ([src/ship/shipParts.js](../../src/ship/shipParts.js); [vehicles.md](../engine/vehicles.md#damaged-piece-by-piece-ships-and-vehicles-plan3-dg)):
  her lines one by one (parted by a ball within 0.35 m, a blade, an arrow, fire, overload over their
  breaking strength: a sheet gone the sail flogs, a halyard the sail comes down, shrouds and stays her
  mast held the less); her masts by the load on them against what holds them (too much sail in a gale
  blows her topgallants out; her weather shrouds shot away, the mainmast goes in a 14 m/s breeze; a
  heavy blast at its foot: `blastAboard`), over
  the side to leeward, falling with their yards and sails, the wreckage alongside heeling her and
  dragging her round until her men cut it away; sails split in a breeze, blow out, burn (up to the sail
  over it, scraps onto her deck, its lines burnt through); her rudder struck (it goes over only so far);
  the hull's breach as before (she lists to it, settles, founders), her carpenter's party plugging holes
  and splicing lines at sea. Speed (each sail's `keep`), steering (`rudderK`) and heel (`partLoads`)
  follow what is left. Drawn by [render/shipWreckage.js](../../src/render/shipWreckage.js): a mast
  falling and lying alongside, a sail burning, a parted line hanging.
- **Vehicles piece by piece** ([sim/vehicleParts.js](../../src/sim/vehicleParts.js)): each hit finds the part it struck
  (`partAt`): a tyre flat or a wheel broken (it pulls, drags, slower), a tank's track thrown (it only
  slews round it), the engine (its power falls), the steering (sluggish, then jammed); whoever drives
  feels it (sim/suvParts.js `wreckInput`).
- **Costs** (node): her parts ~0.05–0.13 ms a step (the first ~1 ms); `shipPosts` 1.5–3 ms every 5 s (a
  rated crew only); `crewOf` ~13 µs every 2 s a vehicle; training ~1.5 µs a trainee a frame; the secure
  phase a few distances a step. The frigate's own step under way 3–12 ms as before. In the browser (medium, the sea battle, one frigate at sea, her parts and their drawing on): her parts 0.5 ms a step on average (the browser's clock, coarser; the first ~34 ms with the index built), the frame 42 ms median (60 max) with a mast down and six sails burning.
- **Tests**: [test/crewsShips.test.js](../../test/crewsShips.test.js) (17: the posts and the trees, a
  group's posts and style, the seats; a tank's and a ship's crews by skill; training and the Story;
  securing a vehicle, contact; lines parted by shot, flogging, a halyard; a mast broken by its load, the
  wreckage, cut away; a gale; a sail burning; fire arrows, a deck fire spreading and burning through; a blast in her rig; a
  breach, the rudder; the load and the magazine; vehicles part by part; a parted line drawn; costs);
  skills, squadSkills, squadVehicle, tankCrew, groups, agents, story, retreat, retreatRadio, frigate,
  frigateSeaDamage, frigateBattle, frigateTactics, frigateBoarding, frigateCrew, frigateGunnery, frigateGuns,
  frigateUnderWay, frigateWorld, frigateSails, frigatePilot, frigateFx, kraken, shipyard, suvParts, crashDamage,
  carCrash, armourRange, inspectVehicles, vehiclesCore, boatFire, introMovie, scenes as before (all pass; the intro's
  storm with all sail set blows her topgallants out now, her masts hold; a man aloft on the crosstrees when she was
  abandoned no longer throws: src/ship/crew.js aloftIdlePose).
- **In a browser** (2026-12-02, one headless GPU Chrome, medium; captures in %TEMP%claudecrewsShips): the sea
  battle's frigate with a veteran crew (`ds-1-crew-at-quarters.png`, `ds-1b-crew-on-deck.png`: her helmsman
  picked, ×1.3 at the helm, ×1.22 on the sails), holed five times under her waterline: 162 m³ in her in 45 s,
  heeled 6.6° (`ds-2-holed-listing-from-ahead.png`, `ds-2b-holed-side.png`); her mainmast going over the side
  (`ds-3-mast-falling.png`), down with her fore sails burning, the fire going up her foremast and out on her
  headsails (`ds-4-mast-down-sails-burning.png`), the wreck alongside on its shrouds (`ds-5-wreck-alongside.png`);
  the *secureVehicle* scene: the ring round the jeep with "Secure the vehicle! Covering arcs!"
  (`sv-1-arcs.png`, `sv-2-checking.png`), a man going round it (`sv-3-checking-more.png`), "Vehicle clear!", the
  best driver in first (`sv-4-boarding.png`). Found there and fixed: the pennant and the ensign hung in the air
  over a lost main or mizzen (render/frigate.js waveFlags: gone with their mast); the fallen mast's yards were
  not drawn.
- **Left**:
  - A topmast over-pressed blows its sails out; it does not carry away on its own (a mast that breaks
    goes whole, its stump left: the drawing has no topmast of its own to drop).
  - The wreckage alongside is a weight and a drag, not a body in the water; its rags are drawn as
    panels, not cloth.
  - A man struck by a fire arrow carries `m.burning` and starts a fire at his feet; his body burning is
    bodyFire's (branch `bodyCombat`), not drawn here.
  - Only the frigate is damaged piece by piece; the small boats (sim/boats.js) keep their own holes.
  - Groups' styles set aggression and morale; no new tactic of their own (a fire archers' opening volley
    is their aggression, not a drill).
  - The Story editor has no form for the training action yet (it is written in the action's JSON).

## Phase DH — the editor's files: new, open, save as, bake; scenes as data

**Status: built 2026-12-02 (branch `sceneFiles`); node-tested; seen in a browser (below).**
The request (user, 2026-12-02; docs/TODO.md item 7): "New, Open, Save, Save as for a scene: the scene,
its objects, agents, terrain, weather, stories, clips and sounds saved as data, not code; Bake:
precompute what a scene needs to start fast into its file; the scenes in code become example files
loaded by the editor, using only the engine, objects and sounds; a scene file can be opened to edit,
played as a movie or played as an environment."
([editor-and-tools.md](../engine/editor-and-tools.md#projects-and-scene-files-new-open-save-save-as-bake-plan3-dh-ep))

- **The format** (editor/sceneFile.js): one JSON file, `<name>.scene.json`: `{ format: 'fireSim.scene',
  version: 1, id?, name, description, start: { as: 'environment' | 'movie' | 'edit', walk?, zone? },
  scene: { … }, library?: { agents, groups, stories, clips, partClips, animSets }, bake?: { file,
  version, keys } }`. `scene` is the description src/scenarios.js always had (world, weather,
  timeScale, view, objects or zones and places; terrain brush layers, film cameras, the movie, groups
  with their definitions are all in it already). A variant of another file (`base` + `at`: its place,
  weather, camera, walk start) stands for the old scenario keys that are a place of a world now. An
  old Export JSON (a bare scene) opens as version 1. One file, not a folder or zip: the scenes need no
  assets of their own (models are the engine's, imported models live in the model library, a clip's
  imported audio is a data URL in its clip); the bake goes beside it (`<name>.bake`) because it is
  binary, large, and made again from the file.
- **The library a file takes with it** (`pickLibrary` / `mergeLibrary`): the agents and groups it names
  (and the agents those groups name), the stories with a node of this scene, the clip libraries
  edited (custom clips with their sound cues, part clips, anim sets); opened, they are merged into
  the editor's (an entry of the same name or id replaced).
- **The File menu** (editor/fileMenu.js, in 🌍 Scene ▾): New, Open… (Ctrl+O; the browser's open dialog
  where it has one, else a file input; a .bake chosen with it is used; drag and drop on the page),
  Open example ▸ (public/scenes/index.json), Save (Ctrl+S: written into the file it came from through
  the File System Access handle; else Save as), Save as… (Ctrl+Shift+S: the save dialog, else a
  download through ui/saveFile.js), Bake / Bake every place / Save bake as…, *Starts as* (a place —
  walking in it or not —, its movie, to edit) with ▶ to play it each way now. A • before the scene's
  name in the bar when it changed (set by every undo step; the text compared before asking); New,
  Open and the examples ask *Save / Don't save / Cancel*. Examples and files opened by address are
  never written back (Save on one is Save as). `?scene=<id or address>&as=…&walk=1` opens a file at
  the page's start.
- **Bake** (sim/bake.js): per place (the start place, or every place of a world), its world built as
  createSimulation builds it, with the drivers' map of its ground (ai/carDriver.js navGrid, unless a
  door starts open), kept as its snapshot (sim/snapshot.js snapshotGraph; read back by the new
  `readGraph`: new objects, each buffer unpacked once, a sparse buffer of zeros left as the zeros a new
  buffer is). Keyed by what a build depends on (`bakeKey`: the place's world and voxel size, its objects'
  parameters with their defaults, `within`, the starting air temperature, and `BAKE_VERSION`): an edit,
  the quality setting's finer voxels, another air temperature or another engine version make it stale,
  and the place is built as ever. main.js `load` and `zoneSim` take a baked place from the open
  scene's `BakeStore`; a restart starts from it too while nothing changed (a running sky clock that
  has moved the air temperature counts as a change). Kept in this browser
  (IndexedDB `fire-bakes`, by the start place's key, the last 6), and as a gzipped `.bake` file.
  Not baked: the renderer's meshes (made from the world in the page, the surface in its worker),
  lighting (none precomputed in this engine; the PBR textures have their own cache), the simulation's
  start (fires lit, the air settled).
- **The scenes as data** (scripts/scenes.mjs `export | check | bake | list`): all 51 scenes of
  src/scenarios.js are pure data once built (no functions, no classes: checked), so each is written as
  a file; the 36 old keys as variant files; public/scenes/ (1.8 MB, index.json lists them). The editor's
  examples open from these files (from the code only where they cannot be fetched). `check` (and the
  test) say when a scene changed in code and its file did not.

**What stays in code, and why:** no scene needs code of its own to play: the 51 scenes are written as
data, and the behaviour they show comes from the engine's models and systems, never a scene key. What
is still code is the *authoring* of the large ones: src/fantasyWorld.js, src/portCity.js (its 131
places), src/campIsland.js, src/heliBattle.js, src/intro/introScene.js, src/office/officeScene.js and the
lap films (cinema/routeFilm.js) generate their data with loops and helpers; the files hold the result.
Editing those scenes as files (and dropping their generators) needs no new engine feature, only the
decision to make the files the source (the films' scripts, src/intro/ and src/office/officeFilm.js,
are code the movie runs: a generic data 'script' block for them is the feature that would be needed).

**Tests** (test/sceneFiles.test.js, 12): a file written and read back the same, saved twice the same
text; what the page adds not saved; old exports open, bad files refused; how a file starts; the
library picked and merged; a baked place the same world as a build and the same run of the
simulation; stale after an object moved, finer voxels, another air temperature, another bake version;
gzipped and back; start place or every place; every example the same as its code scene, opened as the
code opens it (variants too), building the same voxels, people, animals, doors and heaters; the File
menu's unsaved changes, Save into its file, a file started as it says.

**Bake, measured** (node, the start place of each of the 49 scenes with a world: build + drivers' map
against a baked take): 8.8 s in all built, 1.4 s from bakes, ×6.4 (×2 the arena … ×16 the tank duel and
the helicopter battle; the carrier 572 → 47 ms, the dunes 680 → 45 ms). In the browser (headless Chrome, the carrier's flight deck opened from its file): the world built in 2221 ms, from its bake in 78 ms (×28; the bake made in 2.3 s, 31 MB); the whole open ~88 s either way in that headless run, held by the settle (the shader programs compiled, the figures' sculpt: up to 90 s), which a bake does not touch.

**Seen in a browser** (headless Chrome, captures in %TEMP%\claude\sceneFiles-work\shots\): squadRange opened from its file by `?scene=squadRange` (started as a place, as it says); the File menu (File · squadRange.scene.json, New … Bake, Starts as with ▶, In this browser, Examples); an object moved: *Save the changes…?* asked, Cancel kept it open; the file's text written and opened again: the same scene text, the same file text, 40 649 voxels and 18 objects both, not dirty; the carrier opened unbaked, baked, opened again from the bake (above); `temple` (a variant) opened from its file in the Fantasy world at the temple. A restart missed the bake there: the carrier's sky clock runs, the air temperature it starts at had moved (part of the key).

**Left:** the renderer's meshes and the drawn trees are not baked (the surface mesher and the scatter
run as the scene opens); a bake of every place of the Port city is large (hundreds of MB) and is read
whole; nothing shared between bakes of one world; the big worlds' generators are still code (above);
Save into the file it came from needs the File System Access API (Chrome, Edge): elsewhere Save downloads.

## Phase DJ — Scene looks fixed after the round-5 check

The look problems the round-5 browser check found (docs/TODO.md, its Known problems), each looked at
in headless GPU Chrome before and after (captures in %TEMP%\claude\sceneLook-work\shots\). Several had
fixes made on the night of the check and never seen; they were seen now, and the rest fixed here.

- **Water in the smooth surface** (render/worldSurface.js `waterTop`, render/view.js): a pond's or a
  lagoon's water voxels were meshed into the opaque world surface, a glossy blob under the water's
  sheet. The refraction showed its rounded top for the bed (the shakeLand pond's faceted shards), its
  sides stood over the bank (the armour range's pond), and it hid what grows under the water (the
  coral and kelp of the undersea grounds). Where the water is seen through (Graphics › Water
  reflections not off) the water open to the sky is now left out, as the cubes already did
  (render/voxels.js waterTops): the bed and the banks are meshed and drawn through the sheet. The
  sheet's edge against the bank is seen through (render/waterSurface.js `aIWE`): its columns' square
  steps no longer stand over the bank's smoothed slope.
- **A pane drawn on its own faces** (render/mesher.js `fmat`, render/worldSurface.js `paneByFace`): a
  triangle's layers came from its corners, each the material most of the voxels round it are; on the
  city's 1 m grid a window two panes wide had all-glass corners round its middle and the triangles'
  diagonals carried the glass a metre past its frame (the blue blotches), and the house's panes had
  wavy edges. A quad of the surface is one voxel's face: each triangle now knows its face's voxel, a
  pane's faces are glass and no wall's face is.
- **The entrance canopies** (render/cityProps.js): their fascia and rods were brushed steel (metalness
  0.6) and mirrored the dusk: a dark bar. A matt light paint now.
- **The underwater charge** (render/cetaceans.js, render/shakeFx.js): the spray's mist was lit at the
  sun's 1.2 over the sky's light, past the bloom's threshold, and the plume's 320 puffs up to 10 m piled
  into one glowing cloud. The mist is lit no brighter than 0.8; the puffs fewer and smaller, the base
  surge thinner; the dome streaked spray, greyer at its foot (`domeStreaks`).
- **The crag's holds** (render/climbRock.js `rockWarp`): warped a few centimetres into lumps and flakes
  of the rock (the relief and the scanned rock were already there); where they are is the model's.
- **The winter yard's edge** (render/snow.js `SNOW_LIP`): the snow's mesh reaches 0.3 m over the land
  round the box; at the edge the ground's side under the snow showed as a thin dotted dark line.
- **Seen, fixed before** (the round-5 night's commits): the range's grass green (a sward's moisture not
  a wet sheen), the tank field's edge trees with their trunks, the house's shadowed walls grey-white
  under its roof, the seaSpray view with no seam, the knights' great helm, and their kit see-through
  in the x-ray and the echo. The seaSpray launch capsizing with seamanship off is the physics as meant
  (lying ahull, beam-on to breaking seas far over her beam, no one bailing).

**Tests:** test/worldSurface.test.js (a window two voxels wide: every triangle on it all glass, none
on the wall round it; the water left out of the surface when seen through, the bed drawn),
test/edgeSnow.test.js (the snow's lip), test/sceneLook.test.js (a pond sheet's edge corners and its
shader, the mist's cap and the plume's puffs, the dome's streaks, the canopy's paint, the holds'
warp bounded).

**Measured** (node): leaving the water out costs one pass over the columns when the voxels or the ice
change (`waterTops`); `paneByFace` one pass over a chunk's triangles as it is meshed; the sheet's
edge one texture read a fragment of water; the crag's face mesh is built once, the warp adding about
half its build time. Nothing a frame.

**Left:** (the carrier's markings a decal now: [DS](#phase-ds--leftovers-of-didq)) The carrier's deck from the overview stays soft at medium (its painted lines are voxel
colours spread over a metre at the far mesh's 1 m: crisp markings want a decal texture); the crag is
still a tilted slab with its holds in even rows (the model's); the winter yard's land round it drawn
with a blotchier snow than the yard's, and its shadows on the snow a very dark brown at sunrise; the
seaSpray causeway's foam in hard squares; the range's grass strips show a faint grid.

## Phase DI — Open points and logic bugs after DH

**Status: Done (2026-12-02, branch `openFixes`); node-tested; the tank's lap, the movie, the save dialog,
Groups and the sculpt seen in a browser (captures in %TEMP%\claude\openFixes-work\shots\).** The request (2026-12-02):
the open points and logic bugs of docs/TODO.md's known problems, each to its cause, fixed and tested.

- **The tank and the pond** (armour range; ai/carDriver.js, sim/shake.js, sim/tankCrush.js): the
  drivers' map read grass from the floor up (the range's meadow laid in the ground layer) as no
  ground, every cell no way. In node no route was ever planned (the tank drove its lap blind, straight
  through the pond); in the browser it reached a waypoint a little further on, in the soil firing
  lane, planned from there (the meadow out of reach: legs given up, the pond's leg a 9-point route to
  the lane's edge) and stuck, and a tank never counted as stuck (`car.running`, which a tank has not),
  so it stood there for good. Now turf from the floor up is ground, water a surface over its bed
  (`G.depth`), passable up to the vehicle's wading depth (`wadeDepth`: tank 1.2 m, truck 0.75, jeep and
  SUV 0.5, car 0.3, bike 0.25), a tank counts as stuck, backs on its brake and straight, and slows to
  pivot when facing well off its way (it had swung onto the brick wall's end). The tank's own hull
  over the water hid it from its wading check (`waterAt(w, x, z, under)`: its first pass read 0 m).
  The lap goes straight ('ram') over the crates and the sapling and through the pond by a waypoint
  in its middle (a route planned over the ground skirts what it is meant to crush, and the water).
  Seen in the browser: four laps in two minutes, through the pond each time (0.93 m deep at most),
  never standing still (tank-wading.png).
- **Groups** (editor.js `placeGroup`): the panel showed the World because the group was selected after
  the rebuild; selected before it since 02baf1e5 (after the round-5 check). Seen now: placed, the
  panel is the group's ("1. Group …").
- **Play as movie**: `?scene=suvTrack&as=movie` starts the lap's film once the scene has settled (~60 s
  headless), and the File menu's ▶ on *Its movie played* plays it; nothing to fix. The restyled *Save
  the changes…?* dialog captured.
- **The Story's training action** (story/storyPage.js, ai/training.js `trainForm` / `trainOfForm`):
  *Then train*: the place, who, where, within, disciplines, the nodes he came for, the master.
- **Sculpt after a build switch** (woman → average, then a hairstyle or a beard): fixed in node by
  branch `bodyWeather` (PLAN3 DB); seen in the browser now (below).
- **Terrain** (models/terrain.js): a raised taken-over column was laid from its new top down as deep as
  it was: it came up whole and left a void under it, the ground under the docks' house's floor gone
  and the raised ground against it. It is laid to its bottom as taken over now.
- **Wet wood** (sim/simulation.js `moistureDamping`): a bulk fuel wetter than its tables' moisture
  burns × (1 + 1.44 m0) / (1 + 1.44 mo) (its heat of gasification, ~1.8 MJ/kg, and its water's,
  2.59 MJ/kg); the water in what burns boils off with the surface's heat. A soaked block with its skin
  lit had burnt as a seasoned one (0.423 against 0.424).
- **The car's cabin** (sim/carWinter.js): a thermostat: the heater's air blended to hold the set point
  (21 °C, `params.cabinT`), 8 °C warmer while the screen is not clear. It had gone on to 45 °C.
- **surveilPost** (src/surveilScene.js, sim/lights.js, ai/squad.js): the guard at the monitors was
  spread 4 m over the office's west wall, walked it outside and had the team in his torch at 36 m in
  the 4th second. Kept inside, his room was dark to him (a flood light counted only as its beam), his
  light went on and the team saw it through the window at 40 m in the first second. A flood light
  under a ceiling lights its room now, a man where it is lit keeps his light off, and the team comes
  from the south-east, out of the window's sight: first contact at ~18 s or later.
- **Tests that failed on some seeds**: the dolphins' pod (a leap begun as the pod turned about went the
  old way: a leap only along the pod's heading), the whale and the fox (seeded), the catacomb door
  (the test waits up to four minutes for one opened and one closed).

Tests: test/armourRange.test.js (the range as a driver sees it), test/physics.test.js (soaked wood),
test/carWinter.test.js (the set point), test/surveil.test.js (surveilPost), test/terrainTakeover.test.js
(a raise over a house), test/crewsShips.test.js (the training form), test/dolphins.test.js,
test/animalsHerds.test.js, test/fixes.test.js. Scene files re-exported: armourRange, surveilPost.

Left: (tried in [DS](#phase-ds--leftovers-of-didq), not changed) the wet boat (test/vehicleBody.test.js, failing on the base too: the two-node model has no
drying front, so a wet hull's lit skin spreads nearly as a dry one's: 0.48 of the dry boat's burning
voxels, 0.33 of its heat); a lap's legs planned round what it would crush unless marked 'ram'; the
sculpt's skinny neck and the woman's neck seam not looked at.

## Phase DK — skyValley: a steady image under a moving camera, snow lying over the land and the trees

The user's check of skyValley (docs/TODO.md, Known problems): moving the camera changed the light and
made parts of the scene partly disappear; the eternal snow on the west hill's top was a blocky map,
not snow lying over the land and the trees. Reproduced in headless GPU Chrome along a camera path
(dolly in to the hill, round it, a pan along the valley; captures in %TEMP%\claude\skyValley-work\shots\,
`before-*` and `after*-*`), the state logged at each step.

**The causes of the changing image, and their fixes:**

- **The sun's shadow map shrank with the camera's distance** (render/view.js `fitShadows`): fitted at
  dist × 1.3 + 10 m round the camera's target, every frame. Dollying in from the scene's view the map
  went from 135 m to 37 m across: its texels changed every frame (the shadows' edges swam) and what lay
  beyond it lost its shadows (the far hill, the trees across the valley lit bright as the camera came
  down, dark again going up). Now `shadowFit`: where the whole world fits the map at a texel of at most
  0.16 of a voxel (skyValley, 1 m voxels, 2048: 0.15 m) the map covers all of it and stays put; elsewhere
  its size goes in steps of √2 from the world's, grown at once when the view needs more, shrunk only
  when well over a step too big (no flicker at a step's edge). The texel snapping stays.
- **The crowns' shadows went off at 45 m** (render/trees.js `lod`): a tree's leaves cast their shadow
  only within 45 m of the camera, with no room either way. Coming and going past it the ground under the
  trees went from shaded to lit. Now within the tier's `leafShadow` (render/quality.js: 220 / 150 / 90 /
  45 / 30 m) and the sun's map (`shadowReach`; all of it when the map is the whole world), a tenth
  further before it goes. The crowns' level of detail (`leafShare`, its steps of √2) has the same tenth
  either way: a camera at a step's edge flickered the crown.
- **The far ground rose and fell with the level of detail** (render/worldSurface.js, render/mesher.js
  `snapToGround`): beyond `lodNear` the chunks are meshed from 2³-voxel samples, each solid if any of its
  voxels is: the ground stood up to a voxel higher than the fine mesh, at 1 m voxels a metre. As the
  camera came and went the hills' tops rose and sank, what lies on the fine ground (the snow, the grass,
  the puddles) sank under them in squares (the snow's "blocky map" far off), and the seams with the fine
  chunks showed as dark ledges and slits of sky. The coarse ground facing up is now laid on the fine
  ground's height (bilinear between its columns, 4 % of a voxel under it so the fine chunk wins where they
  overlap).
- **Batched trees culled early** (render/trees.js TreeBatch): their bounds had 1.5 m for the wind, but far
  off the leaf cards grow to 2.5 × (a 2.8 m card to 7 m): a crown at the frame's edge was culled while its
  cards still reached in. The bounds now take all the cards (not the share drawn when they were made) and
  the grown cards' reach.
- Looked at and not the cause: exposure (fixed at 1 by day, no eye adaptation in the editor's view), the
  cloud shadows and the sky's light (world-space, re-made only when the sky changes), the fog (the
  valley's bank is a volume in the post; the scene's fog changes with the eye only without it).

**The snow lying** (sim/snow.js, render/snow.js, render/trees.js, render/grassFur.js,
render/groundCover.js; skyValley in src/scenarios.js):

- A terrain's snowfields and eternal snow were taken column by column: metre squares, the area's
  outline in steps. `spreadSnow`: spread past the edge (dilated, blurred: full to ~2.5 m inside, nothing
  7.5 m beyond), bilinear between the columns, thinned in patches where less than full (value noise);
  only over the ground (a cleared road through a snowfield, a roof, keep what they were given).
- `lieOf`: less on steep faces (from ~35°, a tenth at ~60°); with a wind over 2 m/s less on the faces
  turned to it, more in their lee (± ~40 % on a 1:2 slope), for what lies at the start and what falls.
- A tree's wood held the snow: it lay on the top bough's voxels, a white sheet in the air over the crown
  with the ground bare under it. The trunk and boughs (bark, dead wood; a kind's wood where a tree owns
  it) are passed like the leaves now; under the crown the shelter is blurred over the columns round it
  (it was a mosaic of metre squares).
- It stood on its own bed (the ground's ramps), not on the drawn ground: on the hill's smoothed top a
  metre over it, a white table with its edge in the air; on a slope ~0.7 m under it, sunk into the ground. `drawBed`: the world's surface drawn from above
  into a height map (only the surface's meshes, on their own layer; again when a batch is rebuilt, at
  most twice a second); each vertex stands on it, eased back to its own bed where the two differ by more
  than three voxels. A step of a voxel or two in the ground is joined (its holes in crosses where the
  terraces' ramps cross are gone).
- The look: the wind's ripples, drifts and grain in its light near by, glints of single crystals in the
  sun (a facet each, seen from one place and not the next), the light through it to the shaded side
  (blue), greyer where thin. The crowns and boughs over snowy ground carry it on their upper faces
  (render/snow.js `SNOW_MAP`, read where each card and segment stands; the scene's whole share of snow
  before: a snowy hilltop in a summer valley left its trees green); the grass, its fur and the ground
  cover are not drawn under it (a few tips through where thin).
- skyValley's west hill: eternal snow (models/terrainCharacter.js) above a ragged snow line 6.5 m up
  in place of a flat-edged snow patch; its cold zone's snow falls on it.

**Tests:** test/steadyView.test.js (the shadow's fit: the whole valley at any distance, a dolly in
and out in a few steps, no flicker standing at a step; a coarse chunk's ground laid on the fine; the
leaves' shadow by tier), test/snowLie.test.js (skyValley's snow on the hill's top and not in the valley,
none on a tree's wood and less under a crown, its edge soft over metres and varying within a column,
less on steep faces and more in the lee, a winter yard as deep as before). Run: snowLie, steadyView,
edgeSnow, qualityTiers, perfTiers, lod, snowDrift, carWinter, hail, groundCover, trees, foliage,
terrain, terrainCharacter, terrainMode, terrainRebuild, terrainTakeover, winterRoad, worldSurface,
scenes, sceneFiles, cloudsSky, pbrLook.

**Measured:** headless GPU Chrome on the laptop, skyValley at high (frames ~90-100 ms there, swinging):
the whole valley's shadow map against the fitted one, alternated twice at the scene's view and at the hill:
92 / 89 / 89 / 91 and 95 / 99 / 99 / 94 ms medians, no difference over the noise. The snow's bed: 1.3 ms a
redraw (800 × 600), only when a batch of the surface is built again, at most twice a second. In node:
`snapToGround` 0.3 ms a coarse chunk as it lands (its meshing ~100 ms, in the workers); the snow's layout
145 ms for skyValley's 480 000 cells when what it lies on changes, `lieOf` 40 ms of it; `spreadSnow` once at
the start (60 ms skyValley, 184 ms the winter pass). A frame: five reads of the bed a snow vertex (its
normal), the relief's noise and a glint a snow fragment near by, one read of the snow a leaf card, bough
segment or grass card (vertex).

**Left:** (in [DS](#phase-ds--leftovers-of-didq): the snow's albedo, its relief far off, the frozen ground grey; far snow still bright) Far off the snow is a flat white (its shading clipped in the tone mapping under a high sun:
an albedo or exposure for snow scenes); under its thin patches near the snow line the eternal snow's frozen
soil is dark brown, its edge with the grass in column steps; a few slits remain where the ground steps more
than two voxels; the world box's edge shows as a pale line against the land round it, and the east hill's
ground-cover tufts look like dark pits (both older); not measured on the laptop's own GPU at medium.

## Phase DL — The dunes' sand and shore as one, the rain yard's pond and puddle

(Branch `waterSand`; the user's check of 2026-12-02, docs/TODO.md "Known problems": dunes and rainyYard.)

- **The shoreline** (render/oceanShore.js `SWASH_GLSL`, sim/seaState.js `swashAt`, render/ocean.js,
  render/waterSurface.js): the breaking wave and the wash running up the sand were two separate
  effects: the sea's shore wave on its own phase (the travel time to the shore), and a swash painted on
  the sand on a 7 s cycle of its own, wandering by noise, never meeting the sea's surface (a straight
  line where the two met). Now one surface: the wave count u = (time to the shore + t) / Tp (+ a
  wander along the shore, the same on the sea and the sand); the crest reaching the waterline starts
  the swash; its front runs up fast, back slower and under the still level (the run-down), its reach
  by the wave's own height (the groups, which the sea's wave has too) and in lobes. The sea's own
  surface is lifted onto the sand under the sheet (the ground's height over the sea in the depth map's
  fourth channel, the terraces smoothed: `groundElevation`) and cut at its ragged front; the bore's
  foam is carried up and back on it, a lacy band at its front; the sand it leaves glossy and darker,
  matt again in seconds (`swLeft`), dark to about its highest reach.
- **The sea at the sides** ran in and vanished: the open sea's waves kept 12 % of their height on the
  sand at the waterline (`shoalFactor`'s floor, "the swash still moves"), so in the dunes' fresh
  breeze (Hs 1.7 m) the sea's plane was lifted ~0.2 m over the beach and dropped under it again: a
  flood that appeared and vanished instead of drawing back. Past the box's sides, where the beach is
  carried on (render/edgeGround.js `shoreSkirt`), the sea's floor fell away to deep water with full
  waves over the skirt's sand. The floor is gone at the waterline (none on the sand, full past half
  Hs of depth); past a carried-on side the sea's floor, the shore's wave and the swash go on as at the
  edge (`uSkirt`); the backwash draws the water back down the sand.
- **Blown sand** (render/sand.js `SandHaze`): in a strong wind a haze, not separate wisps: the density
  by the flux (`sandHazeOf`) carried downwind over the columns in the wind's order and thinning over
  metres, going on at its height off a crest (streamers over the slip face), drawn as layers up to a
  hand high in a fresh wind and ~1.8 m in a storm, streaked along the wind and running with it.
  Layers by the tier (render/quality.js `sandHaze`: 10/8/5/3/0).
- **The pond** (render/rainPuddles.js `puddleSheet`): the rain falling on it stands in the puddles'
  field a moment between two hand-offs to its voxels (sim/runoff.js `handOff`), and the puddles' sheet
  drew it in its columns' squares over the pond and its shelf, coming and going every second or two
  (browser probe) — the pond switching between that and its own smooth sheet. Not the
  camera's distance, the level-of-detail or the water's level (its voxels did not change: node and
  browser probes). Hiding the puddles' mesh steadied it; hiding the pond's showed the puddles'
  sheet on the pond's shelf (the bed's columns round its water) at its level, its refraction showing
  the shelf's terraces over the pond's edge, as 67 to 92 of the margin's columns filled and drained.
  The pond still switched after the first fix: a ring of the puddles' sheet in squares on its bank,
  12 cm over the water (64 to 82 columns at that level, coming and going). A sink's columns and its
  margin (within 3 columns, under 15 cm over its level: pondMargin) are the pond's and its bank's now,
  the rain there running into it, not drawn by the puddles; and the depth the puddles are drawn by
  eases down over 4 s (SHOWN_FALL), so a puddle there on and off stays drawn.
- **The puddle's ripples** (render/puddleWaves.js): the rain's rings were a pattern drawn over the
  sheet, cut off at its edge. Near the eye they are waves now: a field of 2.5 cm cells over a window
  of 8 m (the tier: `puddleWaves`), the wave equation at the ripples' speed, the dry edge a wall, the
  damping by the depth (γ = 2 + 2.5·10⁻⁵ / d²): they reflect off the edge and die out in the
  shallows; further off the rings fade as the water thins. (The first browser check found the
  waves drawn far too strong: a churned, glittering field; drawn at a quarter of that now, damped
  more, the window's edge faded over 1.5 m.)

Cost (the laptop, medium, headless Chrome): the shore runs at the frame rate it had (32 frames a
second looking along it; a few texture reads more a vertex and a fragment near the waterline only);
the haze 0-3 ms a frame in a gale (24.1 against 24.2 frames a second at 24 m/s, 28.3 against 31.6 at
14); the puddle's waves ~5 ms at first (an 8 m window, two steps a frame), within the noise after
cutting medium to a 4.8 m window and one step (20.4 against 18.9 frames a second).

Tests: test/swash.test.js (one wave one swash, the groups, the sheet and the drying, no waves on the
sand at the waterline, the simulation's wave count, the ground's height), test/sandHaze.test.js,
test/puddleWaves.test.js (reflection, the damping by depth, no sheet over a pond), test/seaState.test.js
and test/shoreWet.test.js updated.

Left: the swash's sheet a little coarse at grazing views far off (the sea's mesh, ~0.4 m); the
haze's layers can show as bands seen edge-on from inside a storm on the lowest tiers with haze (3
layers); senses.js stormDust still reads the flux, not the haze's field. Captures:
%TEMP%/claude/waterSand-work/shots (before-*, after1-*, after2-*, after3-*, r5-*).

## Phase DN — Showcase pitches and a Help section

(Branch `helpPages`; the user's request of 2026-12-03: *"Showcase panes should only pitch what they're
about; the how-to information should be moved to a help section, which can be reached from within the
showcase and the editor from navigation / a key shortcut (e.g. F1)."*)

- **The cards are pitches** (showcase.html): each of the 54 cards now has its title, one to three plain
  sentences of what you will see, its links (Watch, Walk in, Edit…) and **How to ▸** to its help topic.
  Everything else moved, word for word, into that topic: the detailed paragraphs ("What you'll see"),
  the keys and steps ("How to try it"), the links again, and the source files last. The cards have
  short ids (`#suvTrack`, `#crag`, `#editor-terrain`…), the same as their topics. The search still
  finds a card by anything in its help (the page fetches help.html and adds each topic's words).
- **The help** (help.html, src/ui/help.js): one topic shown at a time (`help.html#<topic>`; a section's
  id shows all of its), in a tree with the same pane and search as the showcase, now one module for
  both (src/ui/navPane.js, src/ui/navPane.css; `single` for the help). Sections: Start here (the help,
  the showcase, a scene's address options), Controls (walking, acting and fighting, weapons and tools,
  gear, the camera, vehicles and mounts, game keys, the gamepad, the game menu), The editor (at a
  glance, ▶ Play, ✎ Edit world, ⛰ Terrain, 🎬 Movie, scene files, the Rig, Groups, Objects, models,
  Story, the editor's keys; from docs/engine/editor-and-tools.md, the user's how-to only), then one
  topic per showcase card in the showcase's sections (the editor's cards are the editor's topics).
- **Controls from the bindings** (src/ui/helpControls.js): `<table data-controls="Move">` (a group),
  `data-actions="…"` (those actions), `data-pad="all"` (the gamepad) and `<kbd data-action="interact">`
  are filled from ui/settings.js ACTIONS and the player's own settings: a rebound key shows as it is,
  with its default beside it; the tables follow a change made in another tab.
- **Reachable everywhere** (src/ui/helpOverlay.js): the help opens over the page in a frame
  (`help.html?embed=1#topic`), so the showcase's warmed scene and the editor's world stay as they were;
  Esc, F1 or ✕ Close shuts it. **F1** is the new action `help` (Game group, rebindable); the scene
  information moved from F1 to **F2** (free everywhere; settings saved before keep working: their F1
  goes to the help and the information to F2, or to no key if the player had F2 on something else).
  In the editor F1 opens the mode's topic (`HELP_FOR_MODE`; the Movie's when its panel is up, the
  controls while walking); the top bar has **? Help** at the end of its top row. In the showcase F1
  opens the card in view; Help is in the header and at the top of the pane; a card's How to ▸ opens
  its topic over the cards (Ctrl+click: a tab of its own).
- **Links out of the help** go to the page under it (postMessage `help:link`): a scene opens in the
  showcase's own page (ui/showcaseHost.js `open`) or the editor's (main.js `openPage`); a link to a card
  scrolls the showcase to it; anything else opens in a tab. The showcase host leaves help links alone.

Tests: test/help.test.js (every card a pitch with its How to ▸ to a topic that exists; every topic
has what moved off its card; every link to a topic or a card exists; the controls tables match the
bindings and follow a rebind; F1 bound to the help alone, F2 to the information, no key or gamepad
button twice, old settings migrated; the overlay's open, links and Esc; the top bar's ? Help),
test/showcaseHost.test.js (help links not the host's).

## Phase DM — Glass and hail: light through glass, shards, hail as ice and its damage

The user's checks of rainyYard and hailstorm (docs/TODO.md, Known problems: the car windows drawn
smashed, the tree's fixed specks, the hail that looked like rain, no hail damage seen) and the glass
gallery (Next, item 8). Branch `glassHail`; captures in %TEMP%\claude\glassHail-work\shots\
(`before-*`, `after-*`).

**The car glass drawn smashed (rainyYard, hailstorm): one cause, the rain's beads.** In node the
cars' glass was whole (no `windscreen`, no burst side window, none of its glass voxels gone); in
the browser every pane was a milky, glittering web. The beads on the glass (render/glassRain.js) were
a 128-texel texture over its 0.4 m tile: a 1–2 mm bead a texel or two, its tilt clamped at the rim
(0/255), unfiltered at a distance, with a 45% grey wash and a third more cover over every bead. Now
512 texels, each bead's cap tilt smooth to its rim (0.8 there: a ~70° contact angle), the water
feathered over the rim's texel, mipmapped (at a distance the beads' mean: a faint sheen), clear water
(12% lighter at the top, 8% more cover). Cost: the texture painted 5 times a second (~1–3 ms in JS,
5,000 beads at most), 1 MB uploaded with its mips. In hailstorm a golf ball does star a windscreen
within the first half minute (sim/crashGlass.js `hailOnWindscreen`, unchanged): that is the hail's.

**The tree's fixed specks (rainyYard):** the dew beads on the leaves (render/trees.js: a fixed cell
pattern in each leaf's uv, white, glowing at 0.3) were on whenever the air was near saturation, and in
the rain it always is (rh 0.95): fixed white specks over the crowns. In the rain the leaves are now wet
through (a quarter darker, roughness down to ~0.3: the sky's sheen on them), beads only on still leaves
when it is not raining, and nothing glows but hoar frost's crystals; the grass likewise.

**Hail drawn as ice** (render/hail.js): white, milky balls with a darker clear rim, a little lumpy,
their sizes spread under the storm's (`hailShare`: 0.25–1 × hailSize, most smaller; as many stones as
keep the hail's mass, mean mass 0.17 of the biggest's), each at its own terminal velocity, stretched at
most 1.6× (a ball, not a streak); off a hard face half their speed back (concrete, paving, tiles, steel,
glass, planks), skittering on; lying, gathering and melting by the air (`HAIL_MELT`: 0.01 mm of radius a
second per °C, more in the sun), the oldest lying giving way to the falling. The tier's `hail` caps them
(5,000 / 3,500 / 2,200 / 1,200 / 600). Node: 2,500 stones (2,371 lying after 20 s of golf balls) 0.66 ms
a frame (0.26 ms once the lying stones' matrices were kept and copied; 3–5 ms in the headless browser
before that). The rattle was there (audio/sound.js `updateHail`).

**The hail's damage drawn:** the cars' dents (`c.dents`) as a height map over the plan
(render/hailDents.js, 256 × 128 texels, a smooth bowl each), the paint's normal and its clear coat's
tilted by its slope where the paint faces up: a golf ball's 7 mm dent a hand across is too small for the
body's vertices and plain in its reflections. Two bugs on the way: sim/hail.js `carAt` had the yaw's sine
the wrong way (a turned car's footprint mirrored), and sim/cars.js counted a struck car's knocks into
`c.dents` (now `c.knocks`), which the hail's list then could not take. Tiles cracked and panes chipped
but not broken: a starred `crack` decal where it struck, on the roof's slope (sim/hail.js `faceUp`; dark
on tiles, light in glass; render/blood.js); broken ones go as before (their voxels fall, the boards show).

**The light through the glass** (render/glassLight.js): each window's light (48 texels a metre:
float and tempered clear, frosted dimmed and blurred with a glow spilling round it, leaded quarries'
cames dark, stained glass's colours piece by piece, thick glass's caustic lines, a crazed pane milky;
its frame, bars and cames dark; 0 where a pane is broken) projected along the sun onto the floor
behind it, clipped to what the wall's reveal lets through, and laid on the shade the panes now cast
(render/windows.js) as × (1 + gain · L), by the sun's strength; it moves with the sun. A first try
multiplied the opening's own sunlit patch: in the browser that left dark rims where the reveal cut
the patch, and under the stained windows (their voxels let no sun through) only dark colours. Two
new glasses (models/window.js `frosted`, `thick`). The shafts follow the user's correction: seen
only where the air scatters, from what is in it there (`shaftAir`: fog, mist, rain, snow, smoke, a
sandstorm's or a blast's dust, and indoors a room's dust: a weather zone's new `dust`); none in clean
air. Then 6 or 10 additive slices between the glass and the floor (the beam tier), each the window's
light. Node: the gallery's eight windows laid in 0.1–0.5 ms four times a second; a window's texture
5–25 ms once and when a pane breaks. Browser (headless, the gallery): 0.2 ms an update.

**The gallery** (`glassGallery`): a still, dusty hall on a summer morning (10:30) behind the old wall,
its back and end walls and a roof, a dust zone (0.5) in it, a window of each kind (float, tempered,
laminated, frosted, leaded quarries, thick, the stained lancet, the rose); the panes break from 40 s.

**Hurt by glass, a shard as a mirror** (sim/glassHurt.js, each step after the windows): a falling shard
cuts whoever it falls through by ½mv² × its edge (float 1, stained 0.8, a tempered cube 0.15), less what
covers him there (cloth 0.6 J, gloves 3, boots and a helmet 40, plates 100) and the skin's 0.25 J: a cut
bleeds a little, past 2.5 J a wound (sim/wounds.js `glass`); walking over lying shards crunches (an
impact's sound, heard by the others), grinds them, cuts bare soles, and crawling the hands and knees; a
man trained to `mirrorPeek` without a mirror picks up a shard a hand across (`e.mirror = 'shard'`); you
pick one up with E and hold it out at 0.85 m with Z / X (walk/walk.js; what you see is your camera
moved out, not a mirrored image). **As a knife** (the user's addition): short (0.9 m), brittle (it snaps
on a plate 80%, the skull or ribs 30%, an arm 15%), its cut by its size (wounds `shard`), its back edge
cutting a bare hand a third of the stabs unless gloved or wrapped (a man wraps its grip after 4 s with no
one at him); a man without a knife who has learnt knife fighting fights with it (ai/soldier.js
`knifeFight` at `SHARD_REACH`, host.stab → `shardStab`); a man tied up saws through his rope with it (9 s).
Not built: you using a shard as a knife.

**Tests:** test/glassHail.test.js (8: the shard as a knife; the beads' texture; the hail's sizes, speeds, lying, bouncing,
cost; the dent map; dents, cracks on the hailstorm yard; cuts and a shard picked up under the gallery's
window; crunching and cutting underfoot, barefoot, shod and crawling; each glass's light and the shafts
by the air); hail, cars, carCrash, crashDamage, suvParts, carShape, windows, windowEntry, glassSight,
glassDrops, wounds, mirror, senses, melee, takedown, acts, soldier, foliage, trees, pbrLook, qualityTiers, sceneFiles pass.

**Seen in the browser** (headless GPU Chrome; %TEMP%\claude\glassHail-work\shots\): `before-rain-car*`
(the SUV's panes glittering white) and `after-rain-car*` (clear, beaded); `before-rain-tree*` (white specks
over the crown) and `after-rain-tree*` (wet, dark, no specks); `before-hail-*` (rain streaks, a stone or
two) and `after-hail-*`, `after2-hail-*` (white stones falling and lying on the grass and the cars, dents
glinting on the roof and bonnet: `after2-hail-roof-dents`); the gallery `after-gal-*` (the first,
multiplying try: dark rims, dark stained pools) and `after2-gal-*` (each glass its own patch: clear, the
quarries' lattice, the frosted glow, the bullseye's caustics, the stained pools; after the panes break,
the plain sun through the holes). Hail drawn: 1.1 ms a frame at 1,000 stones (low tier) in the headless
browser after the lying stones' matrices were cached (3–5 ms at ~2,000 before); the glass's light 0.2 ms
an update.

**Left:** (done in [DS](#phase-ds--leftovers-of-didq): the sheets round the cars, the player's shard as a knife and a mirror, hail on the side and rear windows, the shafts seen again; still left: a pane's crack decal a starred texture, not a hole) In hailstorm, after a minute or more of golf balls, translucent blue-grey sheets stand round
both cars (`after-hail-cars`, `after2-hail-cars-later`, not at 45 s: `probe-cars-45s`); the only
transparent mesh found near a car was its `car:glass`, and in node the first car loses four of its glass
voxels to stones that fall just outside the footprint `carAt` gives it (they break as plain glass): not
traced to the end. The player's shard shows the camera moved out, not a mirrored image; the player
cannot use a shard as a knife; a pane's crack decal is a starred texture, not a hole; hail does not break
side or rear windows; the shafts were raised once without a second look in the browser. Not reached: the
scene-look leftovers of DJ (the carrier's deck markings, the winter yard's dark shadows at sunrise, the
causeway's square foam, the range's grass grid).

## Phase DP — Climbing that moves like a climber: technique, the planned route, the crag's rock

(Branch `climbTech`; TODO "Next" item 10, the user's request of 2026-12-03: *the Crag's climbing movement is still
not natural*.) The technique studied from climbing coaching sources and written down as the rules the climbers
follow, with the sources, in [docs/engine/people-and-ai.md "Climbing technique"](../engine/people-and-ai.md#climbing-technique-the-rules-the-climbers-follow-aiclimbtechjs-aiclimbplanjs);
then built into them.

**The rules** ([ai/climbTech.js](../../src/ai/climbTech.js)): a hand's grip by the hold, which way it faces from
his body and his skill (`gripFor`: a jug wrapped; an edge open-handed by a beginner, half-crimped, full-crimped
by a strong climber on a small edge, at the crux or pumped; a sloper open-palmed; a pinch; a two- or three-finger
pocket; an undercling palm up; a vertical edge a side-pull or a gaston; a crack a hand jam), each with its
strength and pump in his statics (ai/climb.js contactOf, stepPump) and its frame for drawing (`handFrame`);
each foot's edge (`footEdges`: the inside edge, a backstep on the outside edge with the hip turned in, stemming
across a corner; the drop knee, heel and toe hooks as before) and frame (`footFrame`: the toe on the hold, the
ankle back off it); the flags (`flagOptions`: outside, rear, inside, the leg's weight moving his centre of mass)
tried in his statics where one foot is free, and in the plan where a reach would barn-door; the support
(`supportOf`: his weight's line within his holds, over his feet: a cost in ai/climb.js bodyPosition); a move's
kind by its reach (`moveKind`: static, lock-off, deadpoint, dyno, match, high step, rock-over, foot swap);
fatigue over the climb (`stepTired`).

**The route planned before the climb** ([ai/climbPlan.js](../../src/ai/climbPlan.js), its worker
[ai/climbPlan.worker.js](../../src/ai/climbPlan.worker.js)): a beam search over his stances (three a depth, one
per pair of hand holds first; the limbs by turns, the best few holds that hold him; every limb and hold where
none does), each move's cost by the load on his arms, the grip for his skill, the hold, the move's kind and two
of a kind in a row; rests where he would tire on a good stance, the crux the dearest move. In a worker in the
browser; kept on the rock by lane, level and body. The scene's climbers read it at the foot (looking up the
wall); a squad's man on his first holds. He climbs it (the planned hold and grip each move, a foot off to flag
where the plan says) and reads it again from where he hangs when a hold breaks (`breakHold`), a planned stance
does not hold him, or he is stuck.

**His movement** ([ai/climbAI.js](../../src/ai/climbAI.js)): the weight shift onto the other three before a
reach, then the reach; a deadpoint (a dip, the drive past, the hand caught at the top) and a dyno (the other
hand off a moment); a rest: each arm in turn off its hold, hanging and shaken; slower as he pumps and tires, now
and then a tired foot set down off its spot and put right. Drawn near the camera (render/enemies.js
`CLIMB_NEAR` 16 m) with each hand turned to its grip and each foot to its edge (operator/rig.js `orientBone`),
the knees by the flag or the backstep, the elbows by a gaston or an undercling.

**Shown in the view** ([render/climbRoute.js](../../src/render/climbRoute.js), the toggle
[ui/routeToggle.js](../../src/ui/routeToggle.js) 🧗 Routes in the editor's Scene tools and the Rig's bar; Help
*Climbing routes*): the route as a numbered line over its holds and ghosts of him (rig/animGhost.js, posed by his
own IK) at the stances along it.

**The crag's rock** ([models/climbRock.js](../../src/models/climbRock.js) `relief: 'natural'`): an arête, a
dihedral with a crack up its back, a roof band on the overhang or a bulge, a rest ledge, the rock's swell; holds
by Poisson-disc spacing as the rock's own (new: flakes, underflakes, the shelf), each feature turned with the
relief; the plain rock unchanged. The crag's three rocks are natural now (public/scenes/crag.scene.json
re-exported).

**Cost**: (node, warm) a route read in 2.4–5 s of a worker (1,100–2,800 of his statics); the crag's three
climbers a median 0.12 ms a 0.2 s sim step, p90 9.5 ms, p99 22 ms, at most 39 ms (a move), against the greedy
climb's median 0.06, p90 52, p99 108, at most 159 ms before (it tried every hold in reach each move); his pose
with the grips' and the feet's frames ~7 µs a climber; the grips and feet drawn only within 16 m; the route
view's ghosts built once a route, only with the toggle on.

**Tests:** test/climbTech.test.js (7: grips by hold and skill, the palm into the hold, the feet's frames, move
kinds; a flag that takes weight off his arms, a drop knee on its outside edge; natural rock; a planned route to
the top within his reach and over his support; techniques, flags, drop knees and rests on the crag's routes; a
hold broken on his route; the ghosts' stances); climbTech, climber (the crossing check allows a rear or inside flag on purpose), overhang (the
fall's trigger at 2.85 m: the planned route tops out from lower), climb, climbAI, climbRock, rockClimb,
sceneLook, scenes, sceneFiles, help, animations, throws, rigOverlay pass.

**Seen in the browser**: (headless GPU Chrome; %TEMP%/claude/climbTech-work/shots/) before: `before-seq0-*`, `before-seq2-*` (the cliff's and
the overhang's climber on the old slabs, holds in rows), `before-close-flag`, `-dropknee`, `-heelhook` (no
grip of a hand to see: none was drawn). After: `after-seq0-*`, `after-seq2-*` (the natural faces: the arête,
the corner and its crack), `after2-close-flag` (a rear flag), `after2-close-dropknee`, `after2-close-heelhook`,
`after2-close-crimp` (a full crimp), `after2-close-sloper-or-gaston` (an undercling), `after-route0..2` (the
routes numbered over their holds, ghosts of him along each; 114 skinned ghost meshes in all). The headless page ran
63 ms a frame median (p95 118) with the route view on (no browser baseline taken). In the first run the slab's
climber climbed without his plan: one worker read the three routes one after another and he gave up waiting; now
up to three workers and 12 s at the foot. The close views are crowded by the ghosts (the toggle was on, kept in the
profile); the ghosts are five a route now and the numbers larger: not seen again.

**Left:** (done in [DS](#phase-ds--leftovers-of-didq): the squads' men and your own climb on the planned route, your hands on their grips; the route view seen) The fingers are not bones (each hand turned whole to its grip); lay-backs and stemming arise from
the holds, not chosen as moves of their own; the squad's lanes still found greedily (climbLanes); the player's
own climb (walk/rockClimb.js) does not use the plan or the grips; the shake-out not the G-Tox's below and above
the heart; a route is read in 2–5 s of a worker (a slower machine: longer at the foot); no hold breaks by itself
in the scene (breakHold is there for a story or a test). The hands' grips seen only from behind (the crimp: the hands up, the fingers over the edge), not judged close from the front.

## Phase DO — Films scripted in the editor: the film pane, the script as data

(Branch `filmScript`; docs/TODO.md Next, item 9, the user's request of 2026-12-03: films scripted in the
editor, with a navigation pane.) In docs/engine/editor-and-tools.md, [Films scripted in the editor](../engine/editor-and-tools.md#films-scripted-in-the-editor-the-film-pane-and-the-script-track-plan3-do).

- **The script as data** (src/cinema/filmScript.js): a script track of beats (a length, fades, weather,
  a look, a setup, an early end) whose cues come at a time, after a mark, on an event of the world (the
  Story's events, matched by fields), when a flag is set or someone got there, and do actions: a line,
  a caption, walk, run, stand, board or leave a vehicle, fire, play a clip, spawn or remove an object,
  an effect (explosion, fire, spell), the weather, the time of day, a sound or music cue (audio/cues.js),
  wait until, later, a flag, a mark, or a film's own code by name (a hook). In a scene file it is a
  sequence's `script` beside its camera clips, or a film of places' `scene.film`.
- **One player**: `stepBeat` (each cue once when due, the beat's step, the timers, the waits) is the
  intro's and the office's directors' step now, and src/cinema/scriptPlayer.js plays a sequence's script
  on the place's world while ▶ Play movie cuts its clips (cinema/director.js), the agents it names taken
  by name and given back at the end.
- **The coded films became data**: the intro's and the office raid's beats, cues and shots are their
  scene files' `film` (public/scenes/intro.scene.json, officeMovie.scene.json); introScript.js and
  officeScript.js keep only the hooks the files name (INTRO_HOOKS, OFFICE_HOOKS) and `introScript(film)`,
  `officeScript(film)`. A one-off converter (in the agent's work folder) turned each function of the
  coded scripts into a named hook, and every cue that only said a line, set a caption or a mark (found
  by playing it against a recording stand-in) into data; the intro's talk and lightning became data with
  small hooks. main.js plays a scene's own film (an edited scene its edit). scripts/scenes.mjs export
  keeps a file's film; check compares the rest with the code.
- **Checked against the code**: both films recorded headless before the conversion (every mark with its
  time, every 5 s the cast's positions and the camera) and after: the intro whole (317.2 s) and the office
  raid to its upstairs beat (118.6 s) the same to the hundredth, and its later beats jumped to and played
  on (upstairs 12 s, the car park 30 s, the lab 12 s: the lab steps at ~25 s a second of film in node, so
  the whole raid is not run in one go) the same too (test/filmScript.test.js plays them from the files
  against test/fixtures/filmScriptRef.json, to the night and to the helicopter call). test/officeJump.test.js's
  first test fails at upstairs' "the blows" with the converted script and with the coded one alike.
- **Seen in the browser** (headless, %TEMP%claudeilmScript-workshots): the pane with a script of three
  beats and its lane (1), a beat's form (2), a cue's form (3), the search (4), ＋ Shot from view (5), the
  office raid's film in the pane (6) and playing from its file (7). It caught a quote that broke main.js.
- **The film pane** (src/editor/filmPane.js; 🎬 Movie › 🗂 Film pane): the sequences and clips, the
  cameras (look, draw a path, a key at the playhead), the script's beats and cues, a film's beats, cues
  and shots, in a tree with the help's search (src/ui/navPane.js's words and marks) and folding; a click
  moves the playhead (or plays a film from there), a drag reorders; the form of a beat or a cue below
  (its when, its actions, its look). **＋ Shot from view**, ＋ Beat, ＋ Cue.
- **The script lane** under the clips (editor/cinemaPanel.js): beats as bands, cues as diamonds dragged
  in time; a look per sequence and per clip (src/cinema/filmLook.js: the camera's grades as the names,
  the slot for item 12's drawn styles).

Tests: test/filmScript.test.js (the script track and the looks through the scene file and back; the
player: cues at their times, on an event, after a mark, waits, flags, a walk, an early end; the editing
sums; a film's hooks and event marks; both films' files with every hook; both films from their files
against the coded runs); test/sceneFiles.test.js (a film's file has its film).

**Left:** (done in [DS](#phase-ds--leftovers-of-didq): the pane edits the shots, a place script's walks go round what is in the way, Edit world's playhead previews the script, officeJump's upstairs blows) Much of the two films' working is hooks (setups, fights, rope work), named in the files but
code; the pane does not edit a film's shots; a place script's agents walk straight lines; a ScriptPlayer
does not rewind under Edit world's playhead.

## Phase DQ — The body's anatomy checked against real anatomy

(Branch `anatomy`; TODO "Next" item 13, the user's request of 2026-12-03.) Every bone, vessel, organ and muscle
of the hit anatomy ([sim/anatomy.js](../../src/sim/anatomy.js)) checked against ANSUR II (the men's public data,
the means computed, scaled to the average man's 1.80 m) and the anatomy texts and references (Gray's, Kenhub,
Radiopaedia, published vessel diameters, bone bending tests, TCCC on junctional bleeding); the reference table
with its sources in [docs/engine/people-and-ai.md "Checked against real anatomy"](../engine/people-and-ai.md#checked-against-real-anatomy-the-reference-plan3-dq).

**Wrong, fixed:** the brachial artery ran on the outside of the upper arm (now medial, in the bicipital groove,
to the front of the elbow); the abdomen had no vessels (the abdominal aorta to its bifurcation at L4, the
inferior vena cava, the iliacs); the chest's only bone was the spine (the rib cage, the sternum, the clavicles,
the scapulae, the spinous processes); the lungs and the liver were 14 cm spheres (the lungs ~2 L each, filling
~59 % of the cage's cross-section; the liver 1.5 L under the right ribs, two lobes); the trunk was round, 34 cm
deep (an ellipse, 25 cm: ANSUR II), so every organ was ~5 cm too deep; the head's capsule reached 1.86 m and hung
over the throat; the pelvis's bone was a ring 5 cm thick under the skin (its wings, rami, sockets and sacrum now);
the tibia in the shin's middle (front and medial, under the skin); the lying pose squashed the trunk.

**Added:** the subclavian and axillary arteries and veins, the common femorals at the groin, the carotids' roots,
the brachiocephalics, the pulmonary arteries, the venae cavae, the popliteal artery and vein, the deep femoral,
the femoral and saphenous veins, the brachial and basilic veins, the anterior and posterior tibials, the ulnar,
the vertebrals; the brainstem, the trachea, the stomach, the pancreas, the bladder; the heart on its long axis;
the muscles as volumes (a sector of each segment; the glutes and the psoas as shapes): a wound records the
muscles it crossed (`muscles`), the bones and cartilage (`bones`, `cartilage`), and each one's depth. Each vessel
runs along its way (`run`: its angle and depth where it turns), so the femoral is anteromedial at the groin and
medial down the adductor canal.

**The structures** (`STRUCTURES`, moved and scaled with the segment each belongs to, `structuresOf(B)`): tubes
(polylines with a radius) and ellipsoids. A wound meets them by ray (an ellipsoid's interval, a tube's closest
approach; only those whose box its way crosses; posed once a body and stance), where its way is inside him; an
organ not where its `excl` are (a lung is not where the heart or the liver is). The segments' own bones, vessels
and muscles by centimetre steps, refined to a quarter step where met.

**Bleeding and the drill**: every vessel's rate by its diameter (∝ d² from the femoral's 2.5 L/min at 8 mm, a
vein a tenth); a wound is `junctional` where an artery is cut that no limb tourniquet reaches (the groin's common
femoral, the external iliac, the axillary, the subclavian, the carotid, the trunk's); `physiology.js
tourniquetable`: a tourniquet only on a limb's non-junctional bleed (self-aid and the drill), packing for the rest;
the venae cavae do not clot shut.

**The views** ([render/anatomyVision.js](../../src/render/anatomyVision.js)) draw the model, not a picture of
their own: the x-ray's ribs, sternum, clavicles, scapulae and pelvis from the structures, the trunk's soft tissue
an ellipse; the echo's great vessels, the organs as their ellipsoids (faintly filled, so the lungs and the liver
read as shapes) and each muscle's sector as a shell. Still 2 draws (x-ray) and 5 (echo) a man; ~32 k and ~37 k
triangles near (were ~21 k and ~15 k).

**Cost**: (node, the same machine under load) a rifle round's way through him ~50–60 µs against ~45–50 before
(~1.2×); `hitAt` as before (~40–50 µs for a marched shot); the structures posed once a body and stance.

**Browser check** (headless GPU Chrome, squadRange with `?vision=`): before and after, the x-ray and the echo
front, side, back, the chest close and low side: `%TEMP%\claude\anatomy-work\shots\before-*.png`,
`after-*.png`, `after2-*.png` (after the organs' fill). The x-ray shows the cage, the sternum and clavicles,
the scapulae, the iliac wings; the echo the aorta down to its bifurcation, the subclavians and axillaries to the
brachials on the inside of the arms, the iliacs to the femorals, the lungs and the liver faintly. The figure's
own animated pose and the vision's stance pose do not match exactly (as before).

**Tests:** test/anatomy.test.js (8: the brachial medial, the femoral anteromedial, the popliteal behind the knee;
a frontal round meets a rib or cartilage ~65 % of the time at the midclavicular line and passes between the rest;
the sternum and the clavicle under the skin, the scapula from behind, 12 ribs a side; the organs' volumes, the
lungs most of the cage's cross-section, the liver under the right ribs and from the side; the abdominal aorta
and the vena cava cut by a round through the abdomen; the heart and the kidney at their depths; the armpit and
the groin junctional, packed, the mid-thigh a tourniquet; the muscles a wound crosses); anatomyVision, body,
bodyLayers (the femoral's depth by its run, the steps refined), physiology (the femoral and its neighbours drain
1–2 L in 30 s; the heart shot inside the trunk), glassHail (the men 18 cm from the wall: the trunk is 25 cm
deep, not 34) changed; wounds, casualty, bodyCombat, bodyRagdoll, destruction, intel, takedown, swords, combat,
carCrash, ballistics, suppression, candleHits, comms, dive, retreat, fireSupport, heliHits, magic, soldier,
bodyWeatherFig, sculptFigure, sculptPanel, scenes pass.

**Left:** the diaphragm as a sheet; the heart's chambers; the oesophagus; the spinal cord's own effects (a hit
spine is a fracture, no paralysis); the ribs round tubes, not flat bands; the trunk's back corners (an ellipse
is rounder than a back); he lies on his back only; the bones' thresholds are still the cut's (J), the bending
references documented beside them, not used by a blunt force model; the views' organs faint at a distance.

## Phase DR — A climbing gym in the city, with its people and its bar

(Branch `climbGym`; TODO "Next" item 14, the user's request of 2026-12-03: *a climbing gym in the city … it
replaces the Crag showcase as a scene of its own*.) The details: [docs/engine/world-and-places.md "The climbing
gym"](../engine/world-and-places.md#the-climbing-gym-the-port-city-plan3-dr) and [docs/engine/people-and-ai.md
"The climbing gym's people"](../engine/people-and-ai.md#the-climbing-gyms-people-members-belayers-the-bar-simclimbgymjs-plan3-dr).

**The gym** ([models/climbGym.js](../../src/models/climbGym.js)): a building on the Port city's main avenue (the
car park's south end; its bays under it left out, its footprint a block for the people on foot), 44 × 30 × 14 m,
its glass front lit and its name over the door (BLOC & ROPE); its inside a place of its own (`climbGym`, 0.3 m
voxels), in by its door. Along its back wall the walls to climb: bouldering (a slab, a vertical wall, a 25°
overhang, a 45° cave, a competition wall with volumes) over 0.35 m crash mats, and 12.5 m rope walls (auto-belays,
top ropes, lead on a 16° overhang with quickdraws); a training area (hangboards, a campus board, a system board), the
warm-up mats, benches, chalk buckets, the changing rooms, the desk, the bar and café by the windows, the city beyond
the glass. `?scenario=crag` is now an alias to the gym on a busy evening (its camera from the lobby, walking in by the
door; `?scenario=climbGym` too); the natural crag kept as data for the climbing tests (`CRAG_ROCKS`).

**The walls** ([models/climbRock.js](../../src/models/climbRock.js) `surface: 'gym'`): plywood, set with routes, each
its colour and grade (Font on the boulders, French on the ropes), its holds by its grade and the wall's steepness,
foot chips, marked starts, a top jug; volumes (`relief` type `volume`); each hold carries its route and a climber
keeps to his colour (ai/climbAI.js `allowsOf`, ai/climbPlan.js); not topped out (`'topHold'`: dropped to the mats or
lowered off, ai/climbAI.js `lowerOff`). Drawn ([render/climbGymWall.js](../../src/render/climbGymWall.js)) as painted
plywood with its T-nut grid, coloured resin holds by kind (instanced) chalked on their tops, tape by the starts,
anchors, quickdraws, auto-belays; the ropes as tubes (through the quickdraws he has clipped on lead, idle top ropes
hanging).

**Its people** ([sim/climbGym.js](../../src/sim/climbGym.js)): members from the street (each his own look, street
clothes then climbing clothes and shoes, a chalk bag, a harness for the ropes), the desk, the changing room, the
warm-up, then a session: boulder problems (chalk up, read the route at its foot, climb it on its colour by the
technique rules, drop to the mats or fall onto them when it is near his limit), roped pairs (tie in, the partner
check, lead with the clips, the fall from the last clip caught, lowered off, swap), auto-belays, hangboard and
campus sets, rests on the benches watching and chatting (the story's dialogue); then the bar; then change and leave.
Numbers by the hour (closed at night, packed evenings), at most 22 × the quality's crowd scale. **The bar**: queue,
order, pay at the reader, the bartender making it (the espresso machine, the tap, the fridge), the pick-up end, a
table, drunk, the empties collected on a tray and washed. New clips: stretch, chalkUp, tieIn, belay, hang, campus,
shakeOut, payCard, carryDrink, makeCoffee. **Its sound**: the hall's voices by how full it is, music from its
speakers, the thud on the mats, a quickdraw's clip, the coffee machine, the tap (audio/sound.js, walk/walk.js).

**Drawn** ([render/climbGym.js](../../src/render/climbGym.js)): the hall (floors, walls, the glass front, trusses,
ducts, LED high-bays and a few real lights by the quality), the mats, the rooms, the training area, the bar and its
machines, tables and chairs, the avenue and the buildings over it; the drinks where they are, the people's gear
near the camera, chalk dust puffed from the bags and the climbers' hands.

**Cost** (node, warm, the gym full: 22 people, ~5–6 on the walls): the place's step 7.3 ms empty (its grid 0.3 m: at 0.25 m it was
24.8), full a median 14 ms, a mean 24 ms a 0.2 s step — the climbs ~14 ms (a climber's step a median 0.86 ms; the long
ones his route read again, in a worker in the browser), the rest of the people and the bar ~0.3 ms. In the browser
(headless GPU Chrome, medium) the gym's step 2.6–3.2 ms on average, a frame a median 34 ms, p95 64 (no baseline). Bounded:
at most 22 people × crowdNear, one climber a route, the far climbers stepped every 2nd or 3rd step (`climbLod`), the gear
within 22 m.

**Tests:** test/climbGym.test.js (6: the gym in the city and its door, the crag link; the walls' routes, colours, grades,
volumes, each startable on its colour; the hours; members from the street through the desk, the changing room, the warm-up,
climbs, the ropes, to leaving, at most the cap; the bar end to end; the drawing). Passing: climbGym, portCity, help,
showcaseHost, scenes, sceneFiles, sceneLook, overhang (on `CRAG_ROCKS`), climber, climbAI, climbRock, climbTech, climb,
rockClimb, feast, villageTavern, crowdPaths, crowdAvoid, cityLife, cityBuildings, sculptedArchetypes, animations.
`node scripts/scenes.mjs check`: all 89 files match (crag.scene.json a variant of the Port city now, climbGym.scene.json new).

**Seen in the browser** (headless GPU Chrome, medium; %TEMP%/claude/climbGym-work/shots/): `a1-street` (the gym from across
the avenue: its cladding, the lit glass front, BLOC & ROPE over the door), `a1-hall`, `a2-hall` (the bouldering hall
busy from the lobby: the slab, the vertical wall, the overhang, the cave, the comp wall and its volumes, the mats, the
system board), `a1-ropes` (the rope walls: two on top ropes and their belayers, one leading), `a1-lead`, `a1-lead-close`
(a lead climber, the rope through his quickdraws down to his belayer; his chalk bag), `a2-boulder0` (a boulderer on the
orange route, chalk puffing from his bag; another chalking up), `a1-bar`, `a2-bar` (the queue at the counter, the
menu board, the tap, the fridge), `a1-cafe` (tables by the windows, the avenue beyond), `a1-train` (the training
frame), `a3-seq-000…232` (one member followed through his visit: along the street, checking in, changing, walking to the warm-up, warming up, to a route, chalking up, reading it, climbing it, the top hold, landed on the mats, a rest on a bench, the queue at the bar, ordering, waiting, carrying his flat white to a table, drinking, changing again, out along the street). First load ~4 min (the shaders compiling, headless), then ~40 s.

**Left:** the chalk bag and the harness are drawn at the hips, not cloth on the figure (no harness garment yet); the
holds are resin shapes by kind, not scanned holds; the outside of the gym in the city has no people walking to and from it
(the members appear on the street of its own place); the city through the windows is a backdrop (the city's own buildings
are not drawn from inside); a few real lights; the system board's climbers and the comp wall's volumes not seen close; the
lead climber's rope runs straight between the clips (no slack, no drag); a member's stay (7–17 min) means few leave in the
first minutes; the gym keeps its own evening clock (not the world's time); the receptionist only talks or idles; in one frame of the sequence a climber still showed his street trousers (the cloth of a changed look not always redrawn: not checked further).

## Phase DS — Leftovers of DI–DQ

(Branch `leftovers`; the user's request of 2026-12-03: the built features' leftovers, docs/TODO.md "What the
built features have left" and "Known problems", the phases' "Left" notes. Captures:
%TEMP%/claude/leftovers-work/shots.)

- **Hail (DM).** The blue-grey sheets round the hailstorm's cars after a minute: the rain on a parked car's
  hidden voxels (its shaped body drawn over them) could not soak in and ran off into the floor water of its
  column at that voxel's height (sim/simulation.js groundRunoff → render/puddles.js: a glossy square of water a
  column), squares at the box car's roof, bonnet and boot heights, out round the shaped body (not raycast: the
  instanced squares; found by hiding the view's groups one by one). What is drawn by its own mesh now sheds the
  rain onto the ground under it, and the rain water's field lies on the ground under it
  ([sim/rainPuddles.js](../../src/sim/rainPuddles.js) layout, also before the cars' set is made). Seen in the
  browser at 76 s: none (`h8-cars`). The tempered panes break too: the rear window when a stone lands on its
  band of the roof's plan, a side window where a stone slanted by the wind (a metre down: the wind over its
  terminal speed) meets the side under the roof's edge ([sim/crashGlass.js](../../src/sim/crashGlass.js)
  hailOnTempered: from ~15 J, a golf ball's ~24 J now and then, a tennis ball's often); they burst whole into
  cubes as in a crash, the rear pane cut out of the drawn glass (render/cars.js; `h8-cars-rear`).
- **Your shard (DM).** G with a shard in your hand cuts with it as the agents' knife ([walk/walk.js](../../src/walk/walk.js)
  shardStrike → sim/glassHurt.js shardStab: the cut by its edge, a snap on a bone or a plate, your palm cut
  bare-handed). Held out round a corner (Z / X) it is a real mirror ([render/shardMirror.js](../../src/render/shardMirror.js):
  three's Reflector on a sliver the size of the one you picked up, at arm's length out and ahead, low, in your
  view, tilted so a ray from your eye goes on ahead past the corner; its texels the tier's mirrors'); your head
  stays a hand's breadth out, in cover (`r4-shard-*`). The glass gallery's sun patches and beams seen again
  (`l2-shard-0`, `r4-shard-1`): the patches crisp, the beams faint in its dust.
- **Films (DO).** A place script's walks go round what is in the way: each leg planned with the AI's paths
  (ai/enemies.js EnemyAI.path), straight only where none is found ([cinema/scriptPlayer.js](../../src/cinema/scriptPlayer.js)
  route). Edit world's playhead previews the script (cinema/director.js previewScript: a ScriptPlayer with
  preview on: the cast put and walked to where they are at the playhead, the world still; no rounds, blasts,
  spawns, weather or hooks; rewound when the playhead goes back; put back when the sequence is left). The film
  pane edits a film's shots ([editor/filmPane.js](../../src/editor/filmPane.js): picked, its form (its time or
  the mark it is cut on, key, name, camera, where it stands and what it looks at, lens, look lag); 📷 From
  view; a beat's ＋ Shot from view; 🗑). officeJump's upstairs beat ("the blows"): Hawk one died at 7.6 s under
  "falling masonry" (22 kJ): the guard's rounds into the corridor wall set off sim/collapse.js loadCheck, which
  took the whole office building (its slabs, brick, plaster, glass…) as made of the first voxel it met: its
  walls' rows "crushed" under the slabs. Each row now bears by its own voxels' strength and weighs by their own
  density, each voxel spans by its own stuff; officeJump passes (8/8), and a three-storey building of many
  stuffs is not crushed by a look (test/destruction.test.js).
- **Climbing (DP).** A squad's man reads his route at the foot of his lane (ai/squad.js climbFrom → ai/climbAI.js
  readRoute, kept on the rock, at most SQUAD_READ 8 s, looking up the lane) and climbs it as planned. Your own
  climb ([walk/rockClimb.js](../../src/walk/rockClimb.js)) reads your route from where you get on: shown with
  🧗 Routes (render/climbRoute.js world.playerClimbPlan, no ghosts of you), W goes up it move by move (its limb,
  hold and grip); a move of your own off it, a dyno or a planned stance that does not hold you: read again
  from where you are; each hand on its hold's grip (ai/climbTech.js gripFor). The route view seen in the
  browser (`r4-route0`, `r4-route1`): the ghosts and numbers along it, no climber left waiting at the foot.
- **Snow (DK).** Fresh snow's albedo the visible's ~0.86–0.92 (render/snow.js; 0.93–0.98 clipped flat under a
  high sun), its relief faded scale by scale with its size in pixels (the drifts' 3 m swell kept far off); the
  frozen ground under a terrain's snow frost-grey grit (models/terrain.js), not dark loam.
- **Older looks (DJ).** The carrier deck's markings are a decal ([render/props.js](../../src/render/props.js)
  deckMarks: the lines, the foul line, the spots' rings on a canvas at 16 px a metre, mipmapped, anisotropic,
  a cutout drawn with the deck), the deck's voxels under them its grey: crisp from the overview and close
  (`r5-carrier-1`, `r5-carrier-2`).

**Left:** far snow under a high sun still reads bright and smooth from 90 m (skyValley, `l-a-skyValley-0`:
the view's exposure, not the snow's); the snow's border with the grass in column steps and the slits where the
ground steps more than two voxels not done; the winter yard's "dark brown shadows" at sunrise are the bare
ground under the parked cars (sim/snow.js shelters it: no snow fell there), left as it is; the causeway's square
foam, the range's grass grid (not seen in `l-a-armourRange-*`) and the shore's straight edge in a backwash frame
and coarse swash far off (DL) not reached; the wet boat (DI): not reached: a drying-front gate (the char front
held at the wood still wetter than as built) was tried but in the test's 100 s no plank burns through its
skin (5 % of its fuel), the spread is the skins' drying (3 × the energy wet), and the wet fire stays at ~0.37
of the dry's burning voxels (0.25 of its heat): not changed; the shard's image small at arm's length (as a real
one is).

## Phase DT — One engine: ground marks and dust volumes shared by every scene

(Branch `groundDust`; TODO "One engine for all scenes", the motocross, armourRange and arena/dojoYard
reports of 2026-12-03.) The ground's marks and the dust off it were done one way in one scene and another
way in the next: ruts as round decals per 10 cm cell (cars, the SUV, bikes and the tank alike: the tank's
tracks two strips like a bike's), footprints only in mud (a sprite), the arena's men leaving streaked
"trail" decals, dust as up to 600 point sprites, a dry wheel's roost the same points as mud spray. The
audit and the two modules: [docs/engine/performance-and-rendering.md "One engine: the ground's marks and
the dust off it"](../engine/performance-and-rendering.md#one-engine-the-grounds-marks-and-the-dust-off-it-plan3-dt).

**Done:**
- **One field of marks** (sim/groundMarks.js): 5 cm cells in 3.2 m tiles where something marked the
  ground, kept with the world (height off the ground, water, crush, dust, kind); `stampStrip` (a wheel's
  or a track's patch: pressed to its sinkage, deeper each pass, dug by spin, the pushed soil in berms,
  more to one side in a turn; a tread's pattern: grousers, knobs, chevrons, ribs; braking bumps),
  `footfall` (prints by weight, sole, gait, scuffs; hooves and paws), `stampBody`, `addClod`, `addDust`;
  `stepMarks` weathers it (rain in the ruts, the wind smoothing dry sand, mud prints filling, grass rising).
  sim/groundContact.js reads and writes it for every vehicle (a tank's track pressed whole, its pivot
  turns tearing the ground; a bike one line); men, you and the bigger animals walk it; a thrown man's
  landing dents it.
- **Drawn as relief** (render/groundMarks.js): the tiles near the eye as textures on patches draped on
  the drawn ground, the relief lit per pixel with its sun shadow, damp ruts, loose berms, crushed or torn
  grass, standing water, dust, multiplied into the ground's own texture; prints with their soles' shapes
  worked out in the shader. By tier (MARKS_TIERS).
- **One dust volume** (sim/groundDust.js, render/groundDust.js): a box of cells round the eye (by tier),
  advected by the air (airAt), settling, mixing, laid on the marked ground; wheels, a roost, a blast on
  dry ground, a runner on dry sand raise it; drawn as depth-tested slices, its self-shadow marched
  towards the sun, wisps, forward scattering. Roost clods and stones as debris landing as lumps; wet
  ground throws mud spray instead. sim/senses.js reads it (a man in a plume coughs).

**Costs:** Node (the laptop, profiled and timed): the marks' presses and lookups ~0.4 % of a motocross step (three
bikes) and ~2 % of an armourRange step (the two tanks' whole tracks pressed each frame they move); their
weathering under 0.3 %. The dust's step over its live part (a 20 m plume, `bench`): lowest 1.8 ms × 5 a
second, low 1.7 ms × 6, medium 2.2 ms × 8, high 4.3 ms × 10, ultra 6.5 ms × 12 (9, 10, 18, 43, 78 ms a
second); nothing while no dust is up (no box is made until dust is first raised). The renderers' CPU in
node (motocross at high, three bikes, 25 s): the marks 0.4 ms a frame on average (12 ms the frame a
batch of new tiles is draped), the dust's upload and sun march 0.8 ms.

Headless GPU Chrome on the laptop at high (frames 100–180 ms there whatever is drawn; the load 3–5 min):
motocross 100–115 ms a frame after against 150 ms before, armourRange 133 against 133, suvTrack 183 after
(noise-bound: no slower). Measured in the page: the marks' renderer 1.9–2.9 ms of CPU a frame (100–160
tiles drawn, at most 3 texture uploads), the dust's 2.0–2.7 ms (32 slices), the dust's step 2–8 ms (10 a
second at high). The first round drew 52 slices with a hashed 3D noise per pixel and uploaded 8 tiles a
frame: the page crawled (a capture that never got past its first scene); now a 32³ noise texture, 32
slices, 3 uploads.

**Captures** (headless GPU Chrome, `%TEMP%/claude/groundDust-work/shots`): before1-motocross-*, before1-armourRange-* (pale decal strips, sprite dust) against after3/after5-motocross-* (dark pressed ruts in the ground's own texture, the knobs' lines, the dust a lit volume), after4-armourRange-* (the tank's track a band of torn soil round its lap on the turf), after4-suvTrack-* (two pairs of ruts, the dust drifting off), after1/after3-arena-feet (prints under the blades: on turf they show as the fur laid flat).

**Left:** the dust round a slow or spinning bike reads as a puff more than a trailing plume; the ground's silhouette is not displaced (relief in the shading and the sun's shadow only); dust
laid only where the field has tiles; `SandHaze`, the wind hose's dust, the tank's muzzle and impact puffs
and the bullets' dust puffs are still their own (render/sand.js, render/stirrers.js, render/tankFx.js,
render/impactFx.js); snow keeps its own field (render/snow.js); a dust plume does not shadow the ground.

## Phase DU — One engine: water

(Branch `oneWater`; docs/TODO.md "One engine for all scenes", the armour range's pond, item 15's "Falling into
water", the DL leftovers.) The audit of the dozen water pieces and the shared system are in
[docs/engine/weather-sky-water.md](../engine/weather-sky-water.md) "One engine: the water".

- **One water model** ([sim/waterBody.js](../../src/sim/waterBody.js) `waterBody`): the sea, a lake, a pond, a
  river, a puddle, the rain's sheet and a spill on a floor told apart by size, depth and flow on one code path; a
  vehicle's or a boat's own voxels seen through. The wave field (sim/waterWake.js `waterDepthAt`) now asks it.
- **The armour range's pond**: the field read it through `seaAt`, which stopped at the tank's top voxel, so the
  tank never was "in the water": now its bow wave (0.19 m in node), wake, track sheets and crowns, as any vehicle
  in a ford. The inland sheet (render/waterSurface.js) in quarters of a 1 m voxel (the waves a real height), its
  outline rounded off the voxels' steps (the columns' coverage, cut at a half), a hull standing in it no hole
  (and past the air a vehicle has just left: the column's top not yet lowered); the pond's bank above the water
  its own ground, the mud only at the water (models/terrain.js: a mud ring in metre squares up the whole hollow).
- **Falling into water** (`intoWater`, `startPlunge`, `stepPlunge`, `plungeStep`): the splash and crown by speed
  and size (sim/cetaceans.js `splashAt`), the cavity pressed into the wave field (its rings on every water),
  spray, the air taken down; down by momentum against the drag, back up by Archimedes (a man's body, lungs,
  clothes and kit: in armour to the bed, in a vest high). A thrown man over deep water plunges instead of landing
  on its bed (sim/thrown.js); you, off a height, fall through the air and go in (walk/walk.js); a ragdoll's limbs
  and the shared physics world's bodies get Archimedes and splash going in (physics/forces.js `onEnter`).
- **Bubbles** (render/bubbles.js): rising by size (Clift, Grace & Weber), growing (Boyle), wobbling, the big caps
  breaking up, carried by the current, seen through the refraction, bursting in foam; a scuba diver's breath out.
- **The DL leftovers**: the swash's run-down cut at its ragged front (it was cut only above −0.2 m: a straight
  edge along that contour in a backwash frame); the swash's ground ramped across the waterline (land and water
  smoothed together: the front filled the sand in the waterline's squares); the water's noise without `sin`
  (sin of a large argument loses its digits on the GPU: the foam in squares far out, the causeway's "square
  foam", the swash's lace).

**Costs** (node, the laptop): `waterBody` 0.3 µs a call; the wave field's layout (160², every 4 s or 6 m)
8.8 ms; the field live round the wading tank ~0.8 ms a step on average over its run (nothing before: it never
saw the pond); 800 bubbles 0.47 ms a step (none: nothing). The inland sheet's build (only when the water's
voxels change): armourRange 1.8 → 3.9 ms (252 → 2225 vertices), shakeLand 3.5 → 7.6, rainyYard 4.4 → 4.8,
riverBank 15 → 23 ms. Headless GPU Chrome on the laptop at medium (noise-bound, 50-130 ms a frame whatever is drawn): armourRange with the pond in view 126.6 ms median before, 66.6 after (the tank wading, its waves and splashes now drawn); shakeLand 72.2 before, 66.6 after; seaSpray 71.6 before, 66.6 after; dunes 83.4 after; riverBank and rainyYard 50 after: no slower. (High drew ~1 frame a second on the laptop before as after: not measurable.)

**Tests:** test/oneWater.test.js (the kinds, the tank in the pond, Archimedes, a 5 m fall, the cavity and the
bubbles, a physics world's blocks, a thrown man, a fall through the air, the inland sheet, a diver's breath);
test/sceneLook.test.js (the edge's new aIWE). Run one file at a time, green: waterWake, wading, water, waterLook, waterOptics, bloodWater, rainPuddles, puddleWaves, runoff, seaState, swash, shores, hullSpray, waveSpray, sprayFoam, dive, physics, physicsExtras, rigid, throws, bodyRagdoll, waterShy, waterConservation, waterfall, armourRange, qualityTiers, terrain, terrainMode, terrainTakeover, openWater, shake, mud, sceneLook, scenes, sceneFiles; buoyancy (9 an islet boat's keel) and seaDrawn (1, 2) fail as they did before.

**Captures** (`%TEMP%/claude/oneWater-work/shots`): before1-*, before2-* (armourRange, shakeLand), before3-* (dunes, seaSpray: the base, served from the main checkout) against after1b-armourRange-* (the tank wading: bow wave, spray, crowns; the pond round), after2-dunes-*, after2-seaSpray-view (the foam no longer in squares), after3-*, after5-riverBank-throw* (a man thrown into the stream).

**Left:** the other water lookups (seaLife `waterColumn`, cetaceans `seaAt`, shake `waterAt`, stirrers
`waterSurfaceAt`, physics `waterLevelOfWorld`, walk `waterAt`) to move onto `waterBody`; the wading and the
cetaceans' rings beside the wave field; render/puddles.js (spills) not the shared surface; the swash a little
coarse at grazing views far off (the sea's mesh); wet clothes hanging heavy; a diver's breathing by rate,
effort and depth. A plunge seen in the browser only in node tests (no scene has a man by deep water to throw; riverBank's stream, 0.75 m, splashes as he lands on its bed). Some square patches of water by the wading tank (the voxels' water it moved) left.

## Phase DV — One engine: vehicles, crashes and debris

(Branch `oneVehicles`; TODO "One engine for all scenes", the winterRoad and armourRange reports of
2026-12-03.) Vehicles behaved differently scene by scene: a car on the rigid-body core and the SUV, a
tank or a bike (their own models) never met; what a vehicle broke depended on who rammed it (a car's
three spheres by a clamped "force", the tank's spheres across its bow, its own crushed car's voxels
too); damage between cars took no account of their masses. The audit, the shared path and the fixes:
[docs/engine/vehicles.md "One vehicle physics path"](../engine/vehicles.md#one-vehicle-physics-path-plan3-dv).

**Done:**
- **One collision**: every pair across the two paths through the own models' box test and impulse
  (sim/cars.js `collideCars` with a pair filter after both have stepped; a core car's share to its body
  through `adoptWrites`); a tank driving onto a car leaves it to its crushing rules (`ridden`).
- **One damage between vehicles** (`vehiclesMet`, the core's contacts and the boxes alike): by the Δv
  each felt, the lighter the more (as the wall crash that stops it as hard); the crush, glass, parts and
  people from `crashWatch` as before.
- **One ram into structures** (sim/crush.js `ramStructure`, from every vehicle's `hitSomething` and the
  tank's `tankCrush`): the structure's share of the energy breaks out the face it presses with by each
  voxel's strength (`RAM_WORK`, `RAM_SHARE`), the rest cracks; rigid lumps of up to four voxels (bricks,
  blocks) thrown on clear of their cells, their dust into the shared volume, the load check marked
  (`markDamaged`, sim/collapseMarks.js) so what they held sags and falls. The tank's bending rule stays
  the limit (blocked or not); the work done slows it (F = E / (u dt)); it climbs only what is lower than
  `CLIMB` (1.1 m), the ground or a heap of rubble (landed debris marked `F_BROKEN`), no steeper than
  ~37° for the way it went; what lies on a vehicle is no one's ground (`voxelGround`).
- **winterRoad**: the exhaust's plume strung along the pipe's way in a slow frame (the "explosion at the
  rear": one dense white ball a frame), fainter; the core car's wheels drawn where its tyres meet the
  ground (`wheelLift`: they went into the road as the chassis dipped on its springs); the parapet's end
  breaks at 11 m/s.
- **armourRange**: the crushed car's steering wheel down with its roof (it hung over the flattened
  body); the wall's pieces clear their cells (on the 1 m grid they fell back into them: gone while they
  flew, back when they landed); burnt grass leaves a film of ash at its own mass that cools with its
  surface (a full cell of ash held 1000 °C for days, drawn as lava); the tank's crew under armour is not
  hit by the bricks; a furnished brick house on the tank's lap that it drives through (slowed to a crawl,
  its walls broken out, the roof down, riding over the rubble).
- **Tests**: test/oneVehicles.test.js (two cars head on, a car into an SUV, a car into a parapet, the
  wheels on the road braking, a car crushed under a tank and a wall that stays broken, a tank through a
  light house and stopped by a heavy one).

**Costs:** Node (the laptop, `%TEMP%/claude/oneVehicles-work/bench.mjs`, the whole step at 1/30 s): winterPass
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

## Phase DW — The spell hall

(Branch `spellHall`; docs/TODO.md Next, item 24, the user's request of 2026-12-03: a spell hall, a magician
casting every spell of the skill tree, to inspect each one's look and behaviour.) In docs/engine/people-and-ai.md,
[Magic and telekinesis](../engine/people-and-ai.md#magic-and-telekinesis-aimagicjs-aitelekinesisjs) (the spell hall).

- **The scene** `spellHall` (src/spellHall/spellHallScene.js): a courtyard under an open autumn sky, 36 × 26 m at
  0.25 m voxels: walls of stone, brick, wood and steel along its north side, a small stone house with its plank
  door, a pond 1 m deep (the shared water: sim/waterBody.js; a man thrown in splashes), three straw training dummies
  (models/trainingDummy.js: an oak post, straw in sacking, they burn), three brutes, the magician's two apprentices,
  a dog, a smoking brazier, a wood pile, two trees, a chair, a side table, a vase and a pot (rigid bodies to lift).
  The magician has no tree of his own (every act: every spell, one added later too).
- **The film from the tree** (src/spellHall/spellFilm.js): a film script (PLAN3 DO data: beats, cues, shots, its
  code as named hooks) made when it plays from ai/skills.js's Magic branch, one beat per node in the tree's order
  (24 today, about 5½ minutes): the hall put back (its enter), a caption with the spell, its node id, its tier and
  what it needs, the spell's setup, the cast, a second act, time to watch it work and end; its camera over his
  shoulder at the target, then on it (the weather: the court and the sky, then the hall in it). A film saved with
  the scene keeps its beats and gets the beats of nodes added since (`spellFilm(saved)`). main.js plays it as the
  office raid is played (src/intro/introPlayer.js, `isFilm`), keeping it on the scene for 🎬 Movie › 🗂 Film pane:
  one beat per spell, a click plays from it; `&beat=spell:<node>` too.
- **A rule per spell** (src/spellHall/spellRules.js): its target (a point and a circle, PLAN3 DF; `self`; a way;
  the hour), telekinesis' hold and throw, its setup (`overcast`, `zoneFirst`, `walkBrutes`, `circleApprentices`),
  a second act (`throw`, `toss`), when, how long to watch (a zone: its life at his skill, 0.3 of the branch: about
  10 s), how it is filmed. A spell with no rule (one added later) is cast at the brutes and watched 10 s.
- **The hall put back** (src/spellHall/hallReset.js): a snapshot when the film first takes the hall, restored before
  each spell: the weather settings (a key a spell added since: 0), the spells under way, their gravity, time and
  weather zones, areas, fx, bolts, gust stirrers, the unseen, the ward's canisters; the voxels that were solid (each
  per-voxel array at those cells, where any changed: the burnt straw back), a voxel solid since cleared; the air and
  the columns whole; the rigid bodies' poses and speeds, a piece broken since whole again (its body back, its shards
  and a queued break gone), bodies made since removed; the men (where they stood, whole, not thrown, held, afloat,
  pinned, on fire or unseen) and the dog.
- **The director** (src/spellHall/spellDirector.js `SpellDirector`): the office raid's (the cast by name, put and
  walked, the beats, the shots, jump and playTo), with the hall's cast adopted (all of them on your side: Esc hands
  the hall to you, a peaceful walk), the men a zone has left to it (afloat, pinned; the brutes loose), a man walked
  at his time's rate (a slow zone slows him, a haste quickens him). The magic AI leaves a film's man alone
  (ai/magicAI.js).
- **Fixed on the way:** a man the gravity push threw along the ground glided on a hand's breadth over it for good
  (sim/zoneBodies.js: his landing wanted him within 4 cm of the floor, the move's bump held him at 5 cm), out of the
  place; now he lands as the zone ends.

**Tests:** test/spellHall.test.js (the scene and its targets; the film from the tree: a beat per node, its caption,
its cast, its hooks, a node added later joins, a saved film kept; the whole film played headless: every node's cast
event fires in its own beat, each did its work (a dummy alight, the blink, three unseen, a dispel, every zone came
and went, pinned, afloat, rain, hail); the hall put back as each beat begins: nothing burning, the weather, no zone,
the men on their marks, the chair where it stood, the burnt straw back; a beat jumped to stands on its own). Run one
file at a time, green: spellHall, magic, zoneMagic, gravityZones, timeZones, bodyCombat, filmScript, cinema, help,
showcaseHost, scenes, sceneFiles. `node scripts/scenes.mjs check`: all 90 match.

**Seen in the browser** (headless GPU Chrome, medium; `%TEMP%/claude/spellHall-work/shots/s4-NN-<spell>-a|b.png`, two
frames a spell, jumped to with fire.intro.jump): works — gust (the brazier's smoke blown), telekinesis (the chair in
flight at the wooden wall), blink, invisibility (the three gone), telekinesis on people (the brute into the pond), the
storm wind, fog, a grey sky cleared, rain, hail, dusk, dispel (the pinned brutes freed), weightless, light, heavy (flat
on the ground), lift (three men in the air), well, slow, haste, stasis (the zone round the tossed things). Looks wrong
(listed in docs/TODO.md item 24): the fire bolt's burning straw an overexposed white ball; the ward's mist an
overexposed white mass; the snow a noisy white veil on the ground with few flakes; push hardly moves a man at its edge
and stops him dead when he lands; the robed figures low-poly stand-ins and everyone drawn with a rifle though unarmed.
Found in node: an invisibility circle past 2.5 m costs more than a full focus.

**Left:** the looks above; the film plays on behind the loading screen (it starts with the page: a capture jumps
to its beats); the maple on the court's east side stands bare (its autumn: a greener tree would show the wind); a spell added later is cast at the brutes
until it gets a rule (spellRules.js).

## Phase DX — One engine: bodies that collide, sound that belongs to its scene

(Branch `bodiesSound`; TODO "One engine for all scenes" and "arena and dojoYard (user, 2026-12-03)": the
bodies passing through each other, the sound left playing, the wrong sounds and the silent swords.) The
bodies were kept apart three ways or not at all: the guards by `separate` in ai/enemies.js (a fixed
1.2 m/s nudge, the squads' men skipped, so the arena's knights, samurai and kung-fu fighters walked
into each other), the city's agents by their own pass (src/city/crowd.js `avoidCrowd`), the player
by nothing (he walked through everyone); the steering round others only in the city. The sound had no
owner: the walk-through's SoundScape stopped with the walk, but the radio's context and the speech
(the squads' shouts and radio voices, spoken by the browser and queued) went on into the next scene;
nothing held it when the page was hidden or the showcase paused it. And in the arena the knights
shouted a fire team's drill ("Moving!", "Covering!") and called on the radio ("Alpha, no response"):
`periodMan` read their outfit, which the archetypes do not set on the man; the walk-through gave you a
firefighter's breathing set there; the swords made a stock steel-on-flesh knock, no swing, no clash.
The audit, the shared step and the owner: [docs/engine/people-and-ai.md "Solid bodies"](../engine/people-and-ai.md#solid-bodies-one-step-for-every-body-simbodiesjs-plan3-dx)
and [docs/engine/physics-and-sound.md "The scene's sound"](../engine/physics-and-sound.md#the-scenes-sound-one-owner-its-ambience-from-what-is-in-it-the-blades-plan3-dx).

**Done:**
- **One body step** (sim/bodies.js `stepBodies`, after the AI, the squads, the dogs and the animals
  have moved): every man of `w.enemies` (guards, squads, civilians, the climbing gym's people, the
  feast's), the player (walk/walk.js gives `ai.player` its velocity, mass and `moveBy`), the dogs and
  the animals big enough to be in the way, each a disc with a mass (`manBody`: shoulders 0.27 m, a
  shield +0.13, the kit and armour's kilograms); the overlaps undone by inverse mass, the one driving
  into the other counted heavier by his speed into him (a running man shoves a standing one along),
  never into a wall or off a ledge (the move that is not free goes to the other); one down, seated, at
  his spot or in a routine (`anchor`) is pushed by nobody; meant pairs (a clinch, a sparring pair, a
  man dragging or carrying another, a rider) left close. A hard shove (J = μ·v over `BODIES.stagger`,
  95 N·s) staggers him, over `BODIES.knock` (210 N·s, less braced from behind) knocks him down (the
  melee's knock-down, ai/melee.js `applyMelee`), with the thud (flesh or armour on flesh). A spatial
  hash of 1.2 m, the candidate pairs once, two passes over them: 0.03 ms for 10 bodies, 0.16 ms for 50,
  0.43 ms for 200 packed shoulder to shoulder, 1.6 ms for 500 (Node); in the arena 0.1–0.2 ms a step.
  `enemies.separate` is gone; its state off the world's enumerable keys (a saved game the same).
- **One steering** (`avoidOthers`, the city crowd's velocity obstacles moved here): the city's agents,
  the guards (`ai/enemies.js move`) and the squads' men (`ai/squad.js move`, not in a file) bend off the
  soonest and closest of those near them, all to the same side head on, slower behind one standing in
  the way; the man he goes for (his path's end) is not gone round, so a fight keeps its range (the
  sword's 2 m, the fists'); the city's overlaps through the same kernel (`resolveBodies`), its cars'
  boxes as before.
- **The scene's sound owner** (audio/sceneSound.js `sceneSound`): the SoundScape, the radio's and the
  intro's contexts register with it, each source they start kept till it ends; the speech through it.
  `leave(why)` from main.js `load` (another scene, a restart, Play stopped: the editor's restart) and the
  page's teardown: every source stopped and disconnected, the owned things disposed, the scene's
  contexts closed (the radio's kept, silent), the speech cancelled; `hold`/`release` when the page is
  hidden (visibilitychange) or the showcase pauses the world (`pausePage`). `fire.sceneSound.info()`:
  the audio log.
- **The ambience from what is in the scene** (audio/ambience.js `sceneAmbience`, `sceneKit`): guns,
  radios, engines, period, outdoors, birds, a crowd, read off the world; birds by day outdoors where
  something grows and nothing has fired for 25 s (the forest's songbirds' voices), the murmur of the
  people round you in a street (the feast's chatter voice); the walk-through's kit civilian where every
  man is of a time before radio (no breathing set in the arena, the dojo yard, the docks). `periodMan`
  by the archetype too (the knights, samurai and kung-fu fighters: no radio, their calls in their
  words), `periodShout` (no fire team's drill shouted); a shout not repeated within 5 s nor queued
  behind a voice still waiting.
- **The blades** (audio/blades.js): the swing's whoosh (the Strouhal band f = 0.2·v/d swept with the
  blade's speed, a dipole's power ∝ v⁶: a slow cut a breath, a fast one loud), ai/soldier.js
  `swordFight`/`knifeFight` → the simulation's `swing` → SoundScape `swish`, peaking as it lands; the
  blow by what the edge meets (`targetOf`, `bladeHit` → audio/physics.js `impactSound`: blade on blade
  two steel bars ringing across their width, 260 Hz–2.3 kHz, and the bind's scrape (`bladeScrape`); a
  thrust on a knight's plate a damped clang, on a samurai's lamellar a clack, into a shield a knock,
  into flesh a thud); the impact events carry their shapes, thicknesses and damping
  (`impact(e)` passes them on).

**Tests:** test/bodiesSound.test.js (9: no overlap after 40 passes in a crowd of 60 dropped on 4 m²; a
runner into a standing man pushes him, one shove felt, a wall behind him stops the runner instead;
anchored and meant pairs; armour and shields widen; the steering; the world step on a squad and a
sprint into a man's back knocking him over; a scene's sounds all stopped on leave, held and released;
the arena: no guns, radios or engines, birds, a civilian kit, 25 s of fighting without radio or drill
calls; a sword clash steel on steel with a scrape, plate clangs, flesh thuds, a faster swing louder and
higher, swings and blows in the arena's events). Related files, one at a time: melee 5, swords 4,
squad 11, combat 9, takedown 2, crowdAvoid 3, crowdPaths 2, throws 8, cityLife 9, climbGym 6, animals
17, animalsHerds 22, soundphysics 8, gunSound 4, acoustics 8, pageLife 2, introMovie 7, bodyCombat 11,
squadSkills 3, squadSides 5, dogs 4, feast 7, saveGame 3, archetypes 3, playerView 4, seaSound 2,
smithSound 5, heliSound 9, periodRadio 5: all pass.

**Captures** (headless GPU Chrome at medium, `%TEMP%/claude/bodiesSound-work/shots`; the arena 2–3 min to
load): before-arena-walk, before-arena-fight (the subtitles "Shout: Covering! Moving! Covering!") and
after1-arena-walk, after1-arena-fight ("Man down! Help him!"; the knights shoulder to shoulder, not in
each other); before-dojo, after1-dojo. The audio log (`cap-before.log`, `cap-after1.log`): before, in
the arena the speech queue was "moving!", "covering!", "alpha, no response", "bravo, no response",
… and the SoundScape never sounded a swing; after leaving it for the dojo the speech went on
(`speaking: true` 145 s later, in the climbing gym) and the radio's context ran. After, 24 s by the
fight: 32 swings (`swish`), 58 impacts (24 steel on flesh, 2 steel on steel plate, 1 on lamellar, a
parry with its scrape), footsteps, your own breathing without a mask; leaving the arena: no source
playing, no context open, the speech cancelled (31 utterances), `speaking: false`.

**Left:** the cloth pushed aside by bodies (TODO "Next" item 19's first sub-bullet: a curtain or the
laundry parted by a body) not reached: the laundry is drawn swaying over its voxels, not simulated, so
there is nothing yet for a capsule to push; heavy furniture does not block people (they still walk
through a sofa; light pieces are pushed, sim/furniture.js), their routes do not know it; the bodies are
discs (one capsule seen from above: a man lying down or a horse is one round body, not two); a shove
does not turn a man or throw him as a ragdoll; animals push each other only by their herds' own rules;
the orbit view has no sound of its own (only the speech): the swords are heard walking.

## Phase DY — The spell hall's findings

(Branch `spellFix`; docs/TODO.md Next, item 24's notes: what the spell hall, [DW](#phase-dw--the-spell-hall), showed.)

- **Fire and mist against the scene's light** (render/flames.js, render/smoke.js, render/view.js, render/volume.js):
  the burning dummy was an overexposed white ball ~3 m across and the ward's mist a white mass. One cause: the
  self-lit and the lit-at-a-constant things did not follow the scene's light. A flame's own light is the same at
  noon as at midnight (the view keeps its exposure at 1 by day and opens it at night), and a deep fire's particles
  converge on FLAME_SAT (4) × their colour: white, glowing over the frame; smoke and mist were lit at a fixed 1,
  brighter than a white wall in the sun, over the bloom's knee. Now `sceneWhite(sun, sky)` (a white wall's
  radiance), the flames' gain `flameAdapt` (1 where the scene is as dark as a night: the look as it was; ~0.4 in
  the afternoon sun: orange flames), the fire's glow in the smoke and the volumetric flames by it too, and smoke
  lit as a matt thing (`SMOKE_LIT × sceneWhite`: a sunlit mist a light grey, at night as dark as the night but
  for the fire's glow). And no flame particle wider than 0.4 m (FLAME_MAX_SIZE): on the hall's 0.5 m air grid a
  cell's particle was a metre across; past it more, smaller ones, count × size² kept.
- **Call the snow** (sim/simulation.js, ai/weatherMagic.js, render/snow.js): the veil along the ground was steam:
  at −4 °C over a 16 °C court every wet voxel warmer than the air dried by a rate per voxel (~13 mm of water an
  hour) and the vapour condensed in the cold air. A surface's evaporation is now bounded by what the air carries
  off it (the bulk formula, EVAP_CE × (wind + 0.5) × the vapour at the surface less the air's, per m² of its
  exposed faces): a twentieth. The spell's fall SNOW_FALL 100 mm/h of water (a magic blizzard; it was 6: a few
  flakes and 0.2 mm while watched), at −6 °C; lying snow covers by ~1 cm, half of it at ~4 mm (it wanted ~6 cm: thinner, white specks).
  The hall watches it 10 s longer.
- **Gravity push** (sim/gravity.js, ai/zoneMagic.js, sim/zoneBodies.js): it pulled 25 m/s² at its edge as in its
  middle and its soft edge, inside the circle, faded it out a metre short of the line. Now it falls off as a blast
  spreading (full to PUSH_CORE 0.6 of the circle's radius, then 1/d) and the zone reaches past the circle by half
  its edge. A man coming down out of a zone faster than LAND_ROLL (1.5 m/s) along the ground goes down and rolls
  and slides on as a thrown man (sim/thrown.js), not stopped dead on his feet.
- **Spell circles** (ai/magic.js, walk/walk.js): invisibility costed by area (× (r / r0)², r0 2.5 m, `law: 'area'`);
  every spell's circle capped at what a full focus pays for (`affordR`, `capped`); the wheel says the circle's
  radius, cost, your focus and when it is the widest a full focus pays for.
- **Telekinesis on a man** (ai/telekinesis.js `personHold`): his middle (0.97 m over his feet) on the aim 2.5 m
  out, never with his feet under 1.1 m over the floor he was taken from (it was the bodies' hold, his feet 1.2 m
  under it: aimed at his chest, a hand's breadth off the ground). The hall aims at his chest.
- **The people's weapons and robes** (models/voxelizer.js, models/enemy.js, render/enemies.js `loadoutOf`): a
  guard's loadout was copied into the world only for a squad's man, so every guard (unarmed, an actor, a climber, a
  shotgun's) was drawn and armed with a rifle. Copied now; the figure falls back on his kit's primary. A guard who
  is no soldier with no looks of his own gets his archetype's sculpt (its clothes by patterns), not the plain
  low-poly outfit.
- **The film's start** (src/intro/introPlayer.js): held at its start till the scene is all in (at most 40 s from
  when the loading screen goes: it gives up on the figures after 20 s). The court's maple, bare in autumn: a pine.

**Tests:** test/flameLight.test.js (new), test/magic.test.js (the circles' cap, the man held up), test/spellHall.test.js
(the snow lies and the steam stays low; the push throws the men at its edge, they roll), test/loadout.test.js (a guard's
weapon and the magician's sculpt). Green, one file at a time: spellHall, magic, zoneMagic, gravityZones, timeZones,
bodyCombat, snowLie, snowDrift, edgeSnow, introMovie, introShots, filmScript, furnitureFire, bookfire, boatFire,
pbrLook, qualityTiers, loadout, soldierKit, enemyfigure, scenes, sceneFiles. `node scripts/scenes.mjs check`: all match.

**Seen in the browser** (headless GPU Chrome, medium; before: `%TEMP%/claude/spellFix-work/shots/p1-<spell>-*.png`, after:
`a-<spell>-N.png`, other scenes with the old light and the new: `r-<scene>-old|new.png`): the burning dummy an orange-yellow
flame in its smoke (flameK 0.44 in the afternoon); the ward's mist a light grey; the brute held up with his feet a
metre and more off the court; the push throws all three, the two at the edge 2.5–3 m, the middle one ~20 m, rolling;
no steam veil under the snow (4.4 mm lying, 3.9 kg of steam); everyone bare-handed, the magicians robed by their
sculpt near; grassFire's flames orange under a less blown smoke, foggyForest as it was.

**Left:** past the figures' detail distance (medium: 6 m) a magician is still drawn with the archetype's low-poly
cone of a robe (the cloth by patterns only near: operator/clothFigure.js, LIVE.figDetail), and the film's start
hold ran out (40 s) with the detailed sculpt still pending; the ward's spell-area ring (render/spellAreas.js) is a
white line over the bloom; the snow's new cover (~1 cm) not yet seen in the browser; a flame's core can still
saturate where many overlap in the sun.

## Phase DZ — Engine core: one event queue, separate random streams, per-world IDs

(Branch `simCore`; the [engine audit](../engine/engine-audit.md)'s #2 and #4 and its stability hazards 1, 2, 5, 6, 7
and 9; docs/TODO.md "Engine stability hazards". The page: [the simulation core](../engine/sim-core.md).)

- **One event queue, a cursor per consumer** (sim/events.js): `world.events` is an EventList, an Array that numbers
  each event pushed (beside it, not on it) and bounds itself (past 8192 down to 4096). Every consumer reads
  through `cursor(owner, name, { from }).read(w)`, which keeps the last number it saw: a trim, a stage's splice, a
  `length = 0` or a new world never makes it miss or repeat an event. The ~30 consumers moved onto it (the view,
  enemies, flights, shards and smithy renderers; the sound and its heli events, ambience; the walk, car drive,
  flight, subtitles; the story runner, the films' watchers, the cinema script player; the city's life, riot and
  police; the sim's furniture, ice, snow, cups, kraken, castle court, surveillance, time zones, detail patches);
  the HUD's rows through a cursor (it filtered the whole list every update); the dragon and phoenix stages trim
  through `trimEvents`. `w.events.push` stays the way to emit (or `emit(w, e)`).
- **Separate random streams** (sim/rng.js): the simulation draws from its own seeded stream `simRandom()` (sim/,
  ai/, ship/, city/: 328 sites in 53 files), the renderer, the audio and the UI from the browser's Math.random
  (main.js seeds only the simulation's: `seedSim`). A save keeps the stream as before; a test or a replay no longer
  depends on what was drawn between the steps (the frame rate, the tier). Tests' `seedRandom(n)` seeds the stream
  with the same numbers it gave when it was Math.random and gives Math.random a stream of its own; the headless
  films draw both from their one seeded generator (`simSource`), so they play as before. The ~31 local generator
  copies are one line each over rng.js's `mulberry32`, `parkMiller`, `lcg`, `xorshift32`, `lcgOn`, `mulberryOn`
  (the same numbers, checked), with `hash01`. sim/clouds.js `stormCoreNear` (the renderer's lightning) keeps
  Math.random.
- **Ids** (sim/ids.js): the module counters (a ship's men and tasks, ordnance, helicopters, physics bodies and
  shapes, ape and monkey troops, the giant spider, camera rounds, torpedoes, ropes, city agents) are named
  counters saved in a snapshot's meta and moved past the saved ones on a load: a game loaded into a fresh page
  never gives an id it loaded. Module state across scenes: groundEdit's, quake's and voyages' material-indexed
  caches rebuilt when a material is added (they were sized once); climbGym's `CUR` let go after its step.
- **"0 means auto"**: sim/createSimulation.js read a city interior's floors as `(floorTo ?? floors) - floorFrom`,
  0 or fewer with the editor's defaults written in; models/cityBuilding.js `floorBand` is the one rule now. The
  other readers of the ~25 such params were checked (`> 0` or `||`).
- **One meaning per name**: sim/bodyRagdoll.js `stepThrownBodies` (was a second `stepBodies`), sim/groundEdit.js
  `isGroundTop` (was a second `groundTop`).

**Tests:** test/simCore.test.js (new: a cursor across trims, a clear, a splice, a world swap and places left and
come back to; a scene stepped 60 times the same with the render layers and thousands of Math.random draws between
the steps, or Math.random fixed, and another seed another world; the stream saved and restored; the shared
generators give the local copies' numbers; a save loaded into a fresh page gives ids past the loaded ones; the 70
models with a "0 means auto" param the same with their defaults filled in or left out). One file at a time, green:
simCore, story, saveGame, gameLayer, carGate (its stand-in for CarDrive's constructor now starts the radio's cursor),
groundContact, terrainMode, ballistics, carCrash, commandPost, scenes, sceneFiles, smithy, dragon, phoenix,
introMovie, filmScript, frigateWorld, frigateBattle, helicopter, heliBattle, heliSound, physics, rigid, destruction,
combat, animals, dolphins, climbGym, bodiesSound, oneWater, oneVehicles, groundDust, hail, spellHall, officeLook.
Flaky under the machine's load and green run again alone: destruction (its fragments test is unseeded),
frigateBattle (unseeded), introMovie's costs per beat (night 117 ms a step while other agents' Chrome and tests
held the CPU at 100 %; 30 ms alone). officeMovie and officeJump play the whole office film (~18 min under that
load, over the 900 s timeout, at the base too); the film headless plays the same at the base and here (every beat
at the same film time, done at 284.4 s). No reference re-recorded: the tests seed the simulation's stream with the
numbers it gave as Math.random, and the films draw both from their one generator.

**Cost** (scripts/bench.js, 30 warm + 40 timed steps of 0.2 s, base 19d1caf2 / simCore; the intro's first minute
headless): median ms a step, two runs each interleaved, the machine shared with
other agents' Chrome and tests (60–100 % CPU, so ±30 %): armourRange 128.7, 89.5 / 73.9, 71.0; the city 58.6, 68.7 /
55.0, 61.8; the climbing gym (crag) 16.9, 19.7 / 20.2, 17.2; the intro's first minute (mean) 20.9, 53.4 / 23.2,
38.5. Not slower. The office film headless 1260 s / 1057 s wall for the same 1422 steps.

**Left:** the wall-clock budgets (hazard 11: `Simulation.advance` drops what it cannot step in its budget and steps
a frame's remainder as a short step; sim/patches.js advances the detail patches by milliseconds, and their heat
goes back to the coarse heater): not done; a count budget with the remainder carried changes how the main loop
steps and wants measuring in the browser. Not on the simulation's stream yet: walk/ (the player's own code, per
frame) and rig/. Per-system sub-streams (one per kind of thing, so that adding a rabbit does not change a squad's
draws) not made: one stream for the simulation. Ids are not reset per world (two places alive at once, the films',
share the counters): saved and restored instead.

## Phase EA — Renderer core: one lifecycle, one light rig, chained shader patches, one quality table

(Branch `renderCore`; [docs/engine/engine-audit.md](../engine/engine-audit.md) §1, §3, §10, §15, §16 and the
stability hazards 3, 4, 8, 10.)

- **One lifecycle for the renderers** (render/rendererSet.js, render/view.js `registerRenderers`): the view's
  ~100 renderers registered once in a `RendererSet` (`add(name, r, { setWorld })`, `setWorld(w)`, `dispose()`),
  in the order the 62 hand-written `setWorld` calls had; the ones re-pointed through their update found by
  `renderersOf` and `clear()`ed on a scene change (the kraken's, the apes', the sea's life, the plain figures'
  pool). What the last world drew and the new one does not is freed in one place, whoever built it
  (`gpuOf`/`sweepGpu`: geometries, textures, meshes' buffers; materials kept, their programs shared). `Owned`
  (`own`, `listen`, `every`, `free`) for what a renderer holds off the graph. The lamps share their parts (a
  new box and material per lamp every scene before), catapults, trains and torches free theirs.
  `Simulation.dispose()`; main.js `load()` disposes the old simulation and every place's kept (a scene without
  places kept the last one's `zoneSims` for the session). Two references kept the last world alive: the ground
  marks' ramp cache and the editor's patrol and cinema panels (now weak).
- **One light rig** (render/lightRig.js): per tier a fixed number of point and spot lights (`preset.lights`:
  12/8 on high and ultra, 10/6 medium, 8/4 low, 6/3 lowest; 2–3 with shadows), made at the start, dark when
  unused: the scene's light count never changes, so no lit shader is compiled again for a light. Every dynamic
  light of render/, walk/ and intro/ is a stand-in (`RigPointLight`/`RigSpotLight`: three's fields, a
  standing request while drawn) or a one-off (`requestLight({ pos, color, intensity, range, kind, ttl, fade,
  key })`), given a real light by priority, then by nearness against its reach; the shadow casters get the
  shadowed slots.
- **Shader patches chained** (render/shaderPatch.js `patchShader(material, name, fn)`): all 63
  `onBeforeCompile =` through it; a material's patches all run, in order, and its program key is its own and
  its patches'.
- **One quality table**: the ten tier tables of the modules are sections of render/quality.js's presets
  (`TIER_SECTIONS`, `presetOf(level).apes` …, `tiersOf(key)`).
- **The editor's timers** (editor.life, main.js pageTimers) stopped with the editor and the page.
- **Glass drawn once**: no burst of slivers from a glass event where the simulation threw its own shards (a
  glass table shattered was drawn twice).

**Measured** (headless GPU Chrome on the laptop, medium; captures in %TEMP%/claude/renderCore-work: cap-before.log,
cap-after3.log, cap-perfBefore.log, cap-perfAfter.log). rainyYard, then ten scenes (furnishedHouse, armourRange,
windowEntryNight, forestFloor, glassGallery, seaSpray, spellHall, k9, orchard, dunes) in the same page, then
rainyYard again; `renderer.info` and the JS heap after a GC:

| | geometries | textures | programs | JS heap | lights in the scene |
|---|---|---|---|---|---|
| rainyYard, first | 245 | 44–48 | 91 | 201–203 MB | 21 before, 18 after |
| back after ten scenes, before EA | 1115 | 81 | 218 | 1191 MB | 21 (21–26 on the way) |
| back after ten scenes, after EA | 452 | 82 | 185 | 896 MB | 18 (18, 21 in armourRange: the rig/ tank's own) |

Not yet back to the first: the rest is caches that fill once (figure and creature templates, the textures
the scenes loaded, the programs of the materials met, which are kept on purpose) and things kept off the
scene graph that the sweep cannot see; a second tour to tell a cache from a leak is left. Shader programs
compiled after a scene's first ready frame: furnishedHouse 97 → 98 before, 93 → 93 after (its lamps); the
light count is 18 in every scene (it was 21 to 26). Per frame (the view's render(), CPU, median of 6 s):
rainyYard 37.8 → 34.2 ms, furnishedHouse 33.8 → 32.4 ms, windowEntryNight 64.8 → 77.6 ms (three frames in
6 s both times, the GPU the limit there: not conclusive).

## Phase EB — One engine: one particle system, one fire, one volume pass

(Branch `fireFx`; [docs/engine/engine-audit.md](../engine/engine-audit.md) §5 and §7, the DT and DY leftovers. The APIs:
[docs/engine/performance-and-rendering.md "One engine: one particle system, one fire, one media pass"](../engine/performance-and-rendering.md#one-engine-one-particle-system-one-fire-one-media-pass-plan3-eb).)

- **One particle system** (render/particles.js): the view's one system in its overlay, world coordinates, emitted
  into by every effect (`emit(kind, { pos, vel, count, size, grow, life, color, heat, … })`, the hot path `spawn`);
  the kinds as data (flame, fireball, ember, spark, muzzle; smoke, steam, dust, splash, spray, debris, rain splash,
  snow, blood); each particle written once when born and moved by the GPU (drag towards the air it was born in and
  the scene's wind, its rise or fall, a closed form); two pools of instanced quads under one material (`glow`: the
  emissive kinds, a ring, added and saturating at FLAME_SAT; `lit`: sorted back to front on medium and up); soft
  against the scene's depth where the frame has it; lit by the DY rule (emissive: the blackbody's colour by its
  temperature × the flames' gain; the rest as a matt thing in the sun, the sky and the fire's light, forward
  scattering, the scene's fog); budgets by tier (`TIER_SECTIONS.particles`). Streams (`stream(name, kind)`): the
  particles an owner moves itself (a car's exhaust curling in the air it samples), drawn by the same shader.
- **Moved onto it**: the air grid's flames and sparks (render/flames.js: its own Points), `Puffs` (render/flights.js:
  the jets', helis', frigate's and the tank's fire, smoke and spray, 400–600 sprites each with a material of its own:
  ~2 100 objects, a draw call each puff), the tank's muzzle and impact dust (its 'dust', lit and carried by the wind)
  and a rod's sparks (streaks), a bullet's dust (render/impactFx.js), the laser cutter's and the flares' sparks; as
  streams the cars' exhaust (render/carWinter.js), the wind hose's dust and the jets' mist (render/stirrers.js), the
  meteors' fire (render/natureFx.js). Points/sprites systems: 34 → ~24 (the rest listed in the audit).
- **One fire look** (render/flameLook.js): the constants of DY in one place; the hand-made flames (torches, candles,
  the church's candles, the great hall's jester, the fire bolt's core) by the flames' gain (`adaptFlame`,
  `setFlameGain`): no longer white-hot in the sun. The fire bolt's fire is the system's flames shed along its path,
  embers and a thin smoke, its light the rig's. The ward's ring (render/spellAreas.js) by the same gain: not a white
  line over the bloom by day.
- **One volume pass** (render/media.js `MediaPass`, in the post chain where the fog banks' pass was): one march a pixel
  through the fog banks, the ground's dust (its slices gone), the sand's haze (its layers gone) and the air grid's
  smoke when it is drawn as a volume (its second render of the scene gone), their spans merged in order and the
  tier's steps (`mediaSteps` 48/32/24/16/10) shared by their lengths; lit by the sun through its shadow map and their
  own shadow, the sky, up to 4 of the rig's spot lights in their cones (a beam in the dust and the fog), the fire.
  The clouds stay their own (kilometres up, their own low-resolution temporal pass: the sky behind the media).
- **The motocross dust** (sim/groundDust.js `raiseDust` `trail`, sim/groundContact.js): a wheel's dust laid along
  the way it came that frame and the way its spin throws it, not in one blob: a plume trailing behind a slow or
  spinning bike, not a puff.

**Measured** (headless GPU Chrome on the laptop; `%TEMP%/claude/fireFx-work`: before = the tree at c52fcd49, `cap-b*.log`, after `cap-a*.log`; frame and the view's render() CPU, medians over 5 s):

| scene, tier | frame before → after (ms) | render() CPU before → after (ms) |
|---|---|---|
| grassFire, high | 133 → 84 | 47.2 → 39.9 |
| grassFire, medium | 100 → 83 | 38.2 → 32.2 |
| grassFire, low | 100 → 50 | 34.4 → 20.9 |
| foggyForest, medium | 133 → 117 | 68.3 → 58.6 |
| skyValley (a fog bank: the media pass), medium | 50.2 → 50.0 | 44.0 → 42.2 |
| winterPass (the exhaust), medium | 117 → 83 | 59.8 → 49.9 |
| spellHall, medium | 83.7 → 83.3 | 57.7 → 59.9 (noise: another moment of the film) |

The frames there are 50–130 ms whatever is drawn (the headless GPU on the laptop), so only a large change shows; none got slower. CPU in node (the particles against the old flames, the same fire): 0.11 / 0.09 / 0.06 / 0.05 / 0.02 ms a frame against 0.53 / 0.40 / 0.30 / 0.24 / 0.10 (ultra … lowest); the lit pool's sort ~1 ms on ultra at 5 600, 0.4 ms on medium. A tank's HE strike was 34 sprites (34 draw calls), now 2 draws.

**Tests:** test/fireFx.test.js (new: the kinds, the pools, the sort, the thinning and split, the blackbody, the flames into the one system, streams, the dust's trail, the media pass and the post chain, the flames' gain). Green, one file at a time: fireFx, flameLight, renderCore, qualityTiers, scenes, frigateFx, shipLooks, armourRange, aaaPolish, waterLook, groundDust, render, carShape, carWinter, ballistics, motorcycle, groundContact, sandHaze, church, bodyCombat, inspectThings, tea, bodyWeatherFig, furnitureFire, bookfire, boatFire, perfTiers, drawCalls, frameCost, pbrLook, spellHall, sceneFiles.

**Seen in the browser** (shots `%TEMP%/claude/fireFx-work/shots`, `b*-` before, `a*-` after): grassFire's front (b2/a2-grassFire), foggyForest's forest fire (b2/a2: as orange, less white-yellow), the armour range (b1/a4-armourRange: the far fire, no change; a1-armourRange-1 a flash while the scene was still compiling), skyValley's fog bank drawn by the media pass (a3-skyValley), winterPass's exhaust (b5/a6-winterPass: a lit plume; it came out cyan at dawn under the sky's colour, mended: the sky's light at half its colour), motocross and spellHall without errors (a3).

**Left:** ~24 point systems their owners move are still their own (the audit's list: rain, snowDrift, spray, waveSpray's `SprayCloud`, cetaceans' `SplashPool`, submarine's `Particles`, smoke.js's billboards of the air grid …); the ship's fire at sea a model of its own; jetMesh's afterburner and the phoenix are meshes; the media pass's dust and spot lights not yet seen in the browser (no dust was up in the captures: motocross's bikes idled), nor the furnished house, the feast's fireplace and the fire bolt in flight (the film had passed it); the soft fade only where the frame has a depth texture (high and ultra: their ambient occlusion pass), the hardware's test on medium and below; a flame particle's motion is the closed form from its birth (no longer turned by the air it passes through after it).

## Phase EC — One ground and water lookup

(Branch `lookups`; [docs/engine/engine-audit.md](../engine/engine-audit.md) §6, the DU and DV stragglers. The API:
[docs/engine/sim-core.md "The ground and the water at a point"](../engine/sim-core.md#the-ground-and-the-water-at-a-point-srcsimgroundjs-srcsimwaterbodyjs).)

- **One ground lookup** (sim/ground.js `groundAt(w, x, z, opts)` → `{ y, kind, material, mat, i, owner, rubble,
  water, normal, slope }` or null): one table of rules for what is ground. Natural ground, rubble, a structure's
  floor or roof, a deck, ice that bears the load, a walk body's floor are; a liquid is not (its depth over the
  ground reported, its top the ground with `liquid`), nor the sea (the same), nor a car's or a boat's own voxels
  and what lies on them, a tree's voxels, the plants a man pushes through and tall grass, unless the caller asks
  (`through`). `from`, `depth`, `owners`, `skip`, `solidOnly`, `natural`, `load`, `bodies`, `sea`, `normal`.
  Nothing there is null: each caller says what that means. From the column's top (`colTop`) when the world's
  lists are fresh; ~0.07 µs a call, no cache needed. `waterAt` is the one water body (sim/waterBody.js
  `waterBody`, now with the bed's voxel, `puddles: false`, `openDepth`, and from under the water's top up to it).
- **The callers moved** (ground: 24 lookups of the voxel world's ground → 1, 8 left as their own
  geometry; water: 12 → 1, 4 left): the dragon, the helicopter, the shake, the tornado, the birds, the
  quake, the whirlpool's loose things, the signal flares (no longer the soldiers' floor: a flare lies where it
  falls, on the water too), the ground cover, the editor's outlines and route film, the intro, the spell hall and
  its ward rings, the soldiers' and your floor (the walk bodies' floor for the soldiers too); the sea life's
  water column, the dolphins' sea, the shake's and the stirrers' water, the physics world's buoyancy level
  (physics/forces.js `waterLevelOfWorld` gone), the soldiers' water; the undergrowth's `plantAt` is the
  lookup's. Each keeps its intent by its options (the dragon its feet in the turf, a man on tall grass and on a
  car's roof, a bird on a crown, the flyers over whatever is there).
- **Every vehicle on it** (DV's leftover): the car, the core car, the SUV, the tank and the bikes read their
  wheels' and tracks' ground through `wheelGround(env, x, z, from)` over the one `env.ground` (groundContact
  `groundTop` on `groundAt`; sim/cars.js `voxelGround` on `groundTop`). One rule for nothing under a wheel
  (null: off the edge, a hole deeper than 8 m), where the core car and the bikes stood at y = 0 and the SUV at
  −1e9: each kind keeps where it samples (the SUV's cast, the tank's track ends and climb, the bike's two wheels).
- **Agreement checked** on armourRange, forestFloor, rainyYard and orchard (at its first step, and the armour range again through 130 steps round its moving vehicles): the wheels' ground and the soldiers' floor through the lookup are the old ones at
  every point (5 456 to 226 200 points each).

**Measured** (node, the laptop; `%TEMP%/claude/lookups-work/bench.mjs`, a 60 m meadow with a wall, 0.25 m voxels):
| lookup (µs a call) | before | after |
|---|---|---|
| the cars' voxelGround (a wheel) | 0.09 | 0.10–0.11 |
| the soldiers' floorAt | 0.09–0.10 | 0.08 |
| the dragon's groundAt | 0.12–0.14 | 0.07 |
| the sea life's waterColumn (the reef) | 0.09–0.12 | 0.20 |

The reef's sea life a step (test/seaLife.test.js's cost, 3 runs twice): 0.22–0.79 ms before, 0.41–0.92 ms after: within the noise of the machine under load (the profile has the boids and the air's passes on top, the water lookup not among them).

**Tests:** test/lookups.test.js (new: a fixture of the sea, a pond, a deck, a vehicle, rubble, a tree and ice; the
rules; normal and slope, no NaN; ice that bears; the water body and the ground agree; the cost; the dragon, a bird,
a man, the flyers, the shake, the stirrers, the sea life and the dolphins agree with it). Green, one file at a time:
lookups, dragon, animals, animalsHerds, waterShy, shake, quake, seaLife, dolphins, oneWater, waterWake, wading, dive, seaState, shores, shoreWet, physics, rigid, groundContact, groundDust, oneVehicles, cars, suv, tankCrew, armourRange, motorcycle, riders, boats, boatCrew, bodiesSound, playerView, climbGym, simCore, groundCover, undergrowth, signalFlares, spellHall, introMovie, helicopter, terrain, scenes, sceneFiles (seaLife's cost test, under 1 ms a step, fails now and then under load, before as after; test/ice.test.js fails 2 of 5 on the base too: the pond's first hour of ice and the guards on 12 cm). No recorded reference (test/fixtures) changed.

**Left:** the lookups of their own geometry (sim/runoff.js, sim/bodyRagdoll.js's collider, sim/climbGym.js,
camp/stage.js, ship/frigateWorld.js `floorAt`, ai/rope.js `groundBelow`); your `waterAt` (the drawn waves'
height, a submarine's dry hull), breach's cell test, a ship section's tilted sea (sim/water.js `seaLevelAt`,
outside the water body), render/voxels.js `waterTops` (the mesher's pass); a man and an animal still stand on
tall grass's top where a wheel flattens it, the dragon in the turf (their old intents, by option); the wheels
still climb a tree's thin wood (a willow's fronds) that a man pushes through; the sea's level read as
`w.sea.level` in a few places (sim/wounds.js, sim/rainPuddles.js, sim/buoyancy.js) rather than `seaLevelOf`; `groundTop` itself (a car's belly,
the marks, a boat's keel) still counts what lies on a car as ground where its wheels do not (kept: without it
the armour range's tank took another way through the house); test/seaLife.test.js's school is sensitive to the
order the modules are set up in (sim/seaLife.js imports the water body through sim/cetaceans.js to keep it):
state shared at import, worth finding.

## Phase ED — One way of drawing people

(Branch `peopleDrawn`; [docs/engine/engine-audit.md](../engine/engine-audit.md) §9, DY's leftovers (the magicians' cone of a
robe past 6 m on medium, the film's start hold running out with the detailed sculpt pending), docs/TODO.md's figure look
items. The API: [docs/engine/performance-and-rendering.md "One way of drawing people"](../engine/performance-and-rendering.md#one-way-of-drawing-people-plan3-ed);
the people: [people-and-ai.md "Drawn"](../engine/people-and-ai.md#drawn-one-way-of-drawing-people-renderpeoplejs-plan3-ed).)

- **One figure system** (render/people.js): every renderer that draws a person asks it his level (`people.ask`: 0 the full
  sculpt within `figDetail` among the `figFull` nearest of everyone's people, 1 the full figure on its low meshes within
  `figFar`, 2 the instanced crowd figure past it or past the tier's cap of full figures, `figFull` × 6, the nearest
  winning across all owners), how often he is posed (`people.every`, `due`: the tier's `animRates` by `figDetail`, `figFar`,
  2 × `figFar`, staggered) and what he wears (`dressOf`: his own; his archetype's outfit and sculpt; else the scene's
  casting, `castOf`: soldiers only where the scene is military, seamen in a period scene, anyone else a civilian dressed
  for the day; `dressFigure` on the operator figure, `farDressOf` for the crowd's).
- **The owners moved** (before → after): render/enemies.js (its own far reach and the characters' budget → `splitFar` asks
  people.js, `FIGURE_FAR` is `PEOPLE_FAR`, the full sculpt where both its screen-size rule and the shared level say so, the
  cast civilians dressed); render/cars.js (a default soldier in his kit for every occupant, posed every frame → dressed,
  levelled and posed by distance, moved with the seat between); render/boatCrew.js (the same); render/frigateCrew.js (its own
  18 full figures outside every budget → under the shared cap, its figures' sculpt by the shared level); render/cityLife.js
  and render/submarine.js (their crowds counted with everyone's: `people.stats()`).
- **A robe a robe at every distance** (operator/clothFigure.js): past the detail distance the garments by patterns were
  hidden and the outfit's low-poly pieces shown (the magician's cone); now his loose garments (operator/clothFigure.js `LOOSE`) stay on, baked over the painted low meshes (the close-fitting ones would cost a draw each for nothing: the gym's people). The crowd
  figure's look for the archetypes (render/crowdFigures.js `figureLook`): a robe to the ground with its hood, a knight's
  plate and helm, a samurai's armour, a kung-fu fighter's black.
- **Loading**: the bare body under the patterns sculpted ahead with the figures when the scene's people wear them
  (`prefetchAnat`), the garments' program compiled with the figures' (`warmUp`), the scene not ready till it is in; the
  film's start held past its 40 s while the figures it frames still come (intro/filmHold.js `busyMax` 150 s, main.js
  `figuresBusy`), not when their sculpt has stalled.
- **The look items**: the wrong outfits (a car's or a boat's people drawn as soldiers: now as they are or as the scene
  casts them); a striped shirt (the handspike man's striped cylinder) box-filtered over the pixel (operator/garment.js).

**Measured** (headless GPU Chrome on the laptop, `%TEMP%/claude/peopleDrawn-work`: before = the tree at 79e911e0, `cap-b*.log`, after
`cap-a*.log`; the scene's own camera, 5 s of frames: the frame's median, the view's render() CPU median, the draw calls a frame, all
passes, their mean: medium draws the sun's shadow every other frame, so a frame has two counts):

| scene, tier | draw calls before → after | frame (ms) before → after | render() CPU (ms) before → after |
|---|---|---|---|
| spellHall (editor view, 6 people), medium | 390 → 257 (median) | 66.6 → 83.3 | 44.8 → 30.6 |
| climbGym (23 people), medium | 628 → 669 | 82.8 → 83.3 | 36.7 → 30.9 |
| arena (10 knights, samurai, fighters), medium | 678 → 679 | 83.3 → 83.3 | 39.4 → 34.0 |
| squadClash (12 soldiers), medium | 573 → 583 | 66.8 → 83.2 | 22.5 → 31.4 |
| climbGym (31 people), high | 849 → 872 | 116 → 133 | 27.6 → 37.4 |
| climbGym (23 people), low | 498 → 498 | 49.9 → 50.1 | 17.9 → 15.8 |

The frames on this machine come in steps of a vsync (16.7 ms) and move a step either way between runs of the same tree (spellHall's
before was 50 → 66.6 between two runs), so only the calls and the CPU say much: the same within a few per cent but at high in the gym,
+23 draws (the coats of its members on a cold day kept on past the detail distance, with their shadows then:
those since taken off) and +10 ms of render() CPU in one run. The first version kept every garment far off: the gym drew 507 → 876 calls,
mended by keeping only the loose ones (`LOOSE`). The far views (the camera 12 m behind a person) are not compared: each run's person
stood elsewhere. The magicians past 6 m on medium: the outfit's cone (b3-spellHall-medium-far.png) → their robes
(a4-spellHall-medium-far.png); the bare body in when the scene says ready (`people.anat` true; before, `anat@0.006` still pending).

**Tests:** test/peopleDrawn.test.js (new: the levels and their hysteresis, one cap across the owners, the posing rates by tier, what they wear by the casting, a figure dressed once, the crowd's robe and plate, the film's hold while the figures come, every owner asking people.js); test/clothFigure.test.js (far off: the painted clothes, a robe kept over them). Green, one file at a time: peopleDrawn, clothFigure, drawCalls, perfTiers, qualityTiers, crowdDraw, enemyfigure, frigateCrew, frigateCrewFeet, boatCrew, occupants, climbGym, riders, loadout, soldierKit, sculptedArchetypes, archetypes, playerView, bodyWeatherFig, frameCost, renderCore, introMovie, spellHall, scenes, sceneFiles, introShots; cityLife (its fire-call test) and kitFollow (the pack on a slide) fail as on the tree before.

**Left:** the pools per owner (only the cap, the levels, the rates and the dress shared); render/pilotFigure.js hand-built (its seat, ejection and canopy poses wanted as clips on the operator rig, a flight-suit outfit); your own body (walk/walk.js), the crag's climber (walk/rockClimb.js) and the editors' figures (camp/stage.js, rig/stage.js) their own single figures; the gym's chalk bags and harnesses placed from the sim's pose, not on the figure's bones; the frigate's crew not seen in the browser this time (the `frigate` key opens the Fantasy world's village); near, the magician's sculpt shows a bare chest over his robe's skirt (its dress drapes from the waist, the cloak and hood not drawn); the look items that want work of their own: the faces (doll-like: skin shading, the eyes' wetness and the lids, micro-detail), hair cards poking through helmets and hats (a cut of the groom under the headgear, strand shading), the cloth's slits and the obese chest through the shirt (the drape against the build's layers, sewn seams), first person (the gloves as balls, the hip rifle half off the corner, the pistol barely seen: the viewmodel's own hands and a per-weapon framing).

## Phase EF — One blast, one ray, one projectile

(Branch `blastRays`; [docs/engine/engine-audit.md](../engine/engine-audit.md) §12, §13, the DV straggler (`carBlast` twice),
docs/TODO.md's blast and ray items. The APIs: [docs/engine/physics-and-sound.md "One blast, one ray, one flight"](../engine/physics-and-sound.md#one-blast-one-ray-one-flight-plan3-ef).)

- **One blast law** (sim/blastLaw.js `blastAt(W, r)`): Kingery–Bulmash's surface burst in Swisdak's fits, Hopkinson–Cranz
  scaled: the side-on overpressure and impulse, the dynamic pressure, the wind, the face-on reflection, a body's load
  (side-on plus drag), a free-air burst at half worth; `blastReach`. Before → after: sim/shake.js `overpressure`
  (Sadovsky, 1.8 MPa at Z 1) → the law (1.35 MPa); sim/vessels.js `blastOverpressure` (its own fit) → the law;
  sim/fragments.js `blastImpulse` (300 W^⅓ (1.8 / Z)^1.3) and sim/bodyHarm.js's inline copy → the law's body load (within
  10 % of the old curve from Z 1 to 10; inside Z 1 the old one ran away, the new one is held rising as Z^−1.3).
- **Walls**: `blastReflect` (the image charges of the walls and ceiling round a charge, up to ×4), `blastShadow` (the walls
  between, through the one ray walker: a quarter behind a thin wall, less behind a thick one; it was a flat quarter for
  the push, nothing for a limb torn off), `blastLoad`.
- **One entry** (sim/blast.js `blast(sim, p, E, o)`): every effect once, on the grid or off it. Before → after: `explode`
  (sim/explosions.js: its own tail of consumers) → `blast` (the voxels as `blastVoxels`); `battleBlast` (sim/ordnance.js:
  explode or its own gridless copy, then the boats' men and the cars) → `blast` (the gridless part `battleConsumers`, the
  boats' men `boatSeatsBlast`); the gas cylinder's and the tank's bursts (sim/vessels.js: only the rigid bodies and the
  vehicles' push) → `blast` with `voxels: false` (the men, the ears, the dust, the boats, the cars, the waves now too);
  the tank's HE (sim/tankGun.js) → `blast`; C4 (sim/acts.js: went off as a grenade, with its fragments) → `blast`,
  named and uncased; grenades, rockets, missiles, fuel tanks, boilers, the meteor, spells, the volcano, lightning
  through `explode` → `blast`. A grenade now also damages the cars' parts and the boats' men round it.
- **One `carBlast`** (sim/ordnance.js): physics/carCore.js's (the push's dents) is `blastDents`.
- **One ray walker** (sim/raycast.js `walkCells`, `rayVoxels`): before → after: ai/sight.js `traceVoxels`, sim/wounds.js
  `raySolid` (each its own DDA), `layerAlong` (fifth-voxel samples), audio/acoustics.js `castRay` (its own DDA) and
  `occlusion` (half-voxel samples), physics/voxelCollider.js `rayGrid` (its own DDA) → all on `walkCells`, the samplers
  now exact lengths; `rayVoxels` reports the face, the layers, the thickness, where it comes out, stopped by solids,
  glass, water or a predicate.
- **One flight** (sim/projectiles.js `stepProjectile`): before → after: sim/ordnance.js (its own), sim/explosions.js's
  projectiles (its own), sim/fragments.js (its own midpoint), ship/guns.js `stepBall` (its own), sim/tankGun.js (its own,
  twice), sim/bulletFlight.js (a three-step C_d), sim/launchers.js (its own) → one step: a motor, the drag by shape
  (G1/G7 by a BC, a sphere, an arrow, a length, or a decay), the wind, gravity or a zone's pull.

**Measured** (node, `%TEMP%/claude/blastRays-work/bench.mjs`: a 24 × 6 × 16 m scene at h 0.25, a wall and three men;
the tree before (8b660f83) and after run interleaved, three runs each, the median; the machine shared with another agent's
tests, so ±20 %): a grenade's blast 3.97 → 4.12 ms (the shadow rays, the reflection's five, the cars' and boats' share);
a rifle shot (`shoot`, 2000) 109 → 93 µs; `raySolid` (20 000) 2.15 → 1.93 µs; `traceVoxels` 1.86 → 2.55 µs (a callback a
voxel where it had its own loop). Flights: the frigate's round shot and the rocket pod's range the same to the mm; the
tank's rounds 5 mm off at 1.5 km (the drag's exact step for its exponential one).

**References changed:** the marksman's round (G1 BC 0.45, 830 m/s) at 500 m: 516 → 531 m/s, drop 2.52 → 2.43 m, 5 m/s
of crosswind 0.85 → 0.76 m; at 300 m drift 0.29 → 0.25 m (the G1 table for the old three-step C_d; a ballistics
calculator gives ~520 m/s, ~2.5 m, ~0.75 m). The blast's overpressure at Z 1: 1785 kPa (shake) / 1185 kPa (vessels) →
1354 kPa; the push on a man 0.8 m from a grenade 225 → 247 Pa·s; a limb torn off within 0.54 → 0.58 m.

**Tests:** test/blastRays.test.js (new: the blast law against the table, a wall's shadow and reflection, one carBlast,
the ray walker's reports, a round's drop and drift against a G1 table, the drag laws, a ricochet by its angle). Green,
one file at a time: blastRays, destruction, gasCylinder, combat, bodyCombat, shake, nature, impact, rigid, physicsExtras,
acts, heliBattle, heliHits, oneVehicles, frigate, frigateGunnery, frigateGuns, frigateBattle, frigateUnderWay, retreat,
decompression, windows, dragon, fixes, furniture, hallway, rooms, space, crewsShips, flight, jetflight, armourRange,
groundDust, senses, volcano, military, attachments, catapult, glassHail, hail, throws, bodyRagdoll, anatomy, wounds,
ballistics, tankCrew, simCore, lookups, scenes, sceneFiles, acoustics, physics, glassSight, carSight, soundphysics,
nightSight. acts (the arrow loosed) and destruction (the fragments' wounds) each failed once under load and passed alone;
vehicleWorld (the debris dents a car), temple (a grenade through the front wall) and ice (the pond's growth, the guards'
crossing) fail as on the tree before.

**Left:** the torpedo (sub/torpedo.js: its own column and boats) and rig/stage.js's preview explosion off `blast`; the voxels
still broken by explode's speed rule, not by the law's load against their strength; the eardrums by decibels, not by the
overpressure; the per-kind ray hits (sim/ordnance.js `firstHit`) and a round's water entry (sim/wounds.js `waterEntry`) off
the walker; the ordnance's rounds with a plain decay (no BC), the wind given only to the rifle's curve; a body flung
(audit §20: sim/thrown.js, bodyRagdoll, deckRagdoll) not done.

## Phase EE — One navigation: one grid, profiles, one steering

(Branch `pathfinding`; [docs/engine/engine-audit.md](../engine/engine-audit.md) §8, DX's leftover "steering is still per kind",
docs/TODO.md's navigation items. The API: [docs/engine/sim-core.md "Navigation"](../engine/sim-core.md#navigation-one-search-one-grid-profiles-one-steering-srcsimnavjs-srcsimnavsearchjs).)

- **One search** (sim/navSearch.js `search`, no imports): one binary heap (ties in the order pushed), one A\* (Dijkstra
  with no heuristic), integer nodes in pooled typed arrays or any keys in a Map, partial ends (`closest`), `stop` for a
  Dijkstra that ends on its own rule; `stringPull`.
- **One grid with profiles** (sim/nav.js): the world's walk layers by tiles of 16 × 16 columns (0.5 m, or a voxel on a
  coarser world), built when first asked through `groundAt` (up to 4 floors a column, the headroom over each, the
  water, road, rubble, a deck, a tree, ice, a walk body, a door read as it is when searched; air in a hill's shell no
  floor); the drive layer (ai/carDriver.js's map moved in: `driveGrid`, `planPath` by the vehicle's wading depth, width
  and off-road cost; what broke off and lies there driven over). Profiles: a man, crawling, a dog, a small animal, a
  horse, a car, an SUV, a truck, a tank (half width, headroom, step, drop, slope, wading depth (`wadeDepth`), swims,
  opens doors, the links it climbs: ladders, ropes, windows; what it crushes). `pathTo(w, profile, from, to, opts)`:
  string-pulled, partial when it cannot get there, cached by profile, cells and the grid's version, `replan` kept while
  the world is the same; `addLink` for a ladder, a rope, a window.
- **Kept up to date** from the world's events (sim/events.js: a door opened or shut, a wall down whole, a blast, a breach,
  a tree fallen, debris landed, a window gone, `navChange`) and `w.navDirty` (a gate rammed): the tiles there dropped and
  built again when next asked, the drive layer redone there, the cache cleared. A wall's sagging pieces do not count
  till it is down (with them the armour range's tank found the house's wall open and left its lap through the sapling).
- **The searches moved** (before → after): the guards' `EnemyAI.path` (their own heap) → `walkLattice` (the same 0.4 m
  lattice through the start, its hooks the guards': heat, smoke, plants, water), and by it the film script's walks and
  the patrols; the squad's `route` (its own heap) → `search` on its grid (its parkour links, covers and tactics are the
  squad's); carDriver's `planPath` and `navGrid` (its own heap) → the drive layer; city/streets.js `Heap`, `pedRoute`,
  `fleeField`, `carRoute` → `search` (the class gone; the traffic's `planRoute` is `carRoute`); city/indoor.js's rooms
  (a linear scan) → `search`; the monkeys' Dijkstra (an O(n²) scan) → `search`; the climbing gym's `nodePath` (a linear
  scan) → `search`; the dogs and the animals (the guards' lattice with a man's limits) → `routeStep` by their own profile
  (a mouse under what a dog is not, a deer wading deeper). Not searches, left: ai/climbPlan.js (a beam over a climber's
  stances, sliced across frames, in a worker), ship/crew.js `aloftRoute` (the rigging's segments laid out).
- **One steering** (`steerAlong`: the next point, a corner cut where it sees past it, round the others by sim/bodies.js
  `avoidOthers` at the profile's radius): the dogs' and the animals' ways, a group's members in the editor's preview
  round each other; the guards and the squad keep `steerBodies` (the same `avoidOthers`), the crowd its own corners round
  the cars with the same `avoidOthers`.

**Measured** (node, the laptop under other agents' load; `%TEMP%/claude/pathfinding-work/bench.mjs` and `micro.mjs`: before =
8b660f83, 40 pairs of points within 30 m on the floor, a step done first):

| scene (size, voxel) | walk grid build, all tiles | its memory | a man's way (`pathTo`) | from the cache | an update (a blast, then a way) | drive layer build | a car's way | a guard's lattice way, before → after |
|---|---|---|---|---|---|---|---|---|
| squadClash (40 × 80 m, 0.2) | 21 ms | 0.83 MB | 1.5 ms (311 nodes) | 4 µs | 3.3 ms | 25 → 25 ms | 0.9 → 0.9 ms | 9.4 → 8.1 ms |
| squadRange (36 × 36 m, 0.2) | 16 ms | 0.42 MB | 2.8 ms | 5 µs | 8.7 ms | 15–19 → 24 ms | 0.8–1.6 → 1.1 ms | 6.3–10 → 11.6 ms |
| armourRange (300 × 120 m, 1) | 95 ms | 2.53 MB | 3.1 ms | 4 µs | 1.3 ms | 26 → 27 ms | 0.2 → 0.4 ms | 12.7 → 20.3 ms |
| portCity (240 × 140 m, 1) | 90 ms | 2.25 MB | 26 ms (4 200 nodes) | 11 µs | 1.9 ms | 17–50 → 58–79 ms | 1.0 → 0.8–1.3 ms | 12–37 → 16–28 ms |
| climbGym (49 × 38 m, 0.3) | 17 ms | 0.58 MB | 8.2 ms | 6 µs | 28 ms | 15 → 33 ms | 0.3 → 0.6 ms | 13–25 → 14–34 ms |

The machine's noise is as large as the differences (the same tree's drive layer 17–50 ms on portCity between runs);
in one process, old and new lattice side by side on the same pairs: climbGym 13.8 against 13.5 ms, portCity 24 against
21 ms (after warming). The grid is built a tile at a time as ways are asked (a scene pays for the tiles its agents
walk). A crowd of 50 on a 60 m block of streets (test/pathfinding.test.js): well inside its 3 s budget, the second
asking from the cache. The man's ways where the guards' lattice "reached" a roof's goal end partial now (the lattice
stops under it; its own check counts only x and z).

**Tests:** test/pathfinding.test.js (new: the search on a grid and on string keys, ties, partial; the profiles; each
profile's limits (a doorway, a crawl hole, a ledge up and down); a wall blown open opens a way by the world's event; a
tank through a pond a car goes round, a horse wading; a crowd of 50 within budget and the cache; a ladder link a man
takes and a dog does not; the steering). Green, one file at a time: pathfinding, pathGrid, squad, squadSides,
squadSkills, squadVehicle, routes, armourRange, carGate, cars, winterRoad, portCity, street, crowdPaths, crowdAvoid,
monkeySculpt, climbGym, climbAI, animals, animalsHerds, dogs, dogScent, groups, groupsStage, filmScript, cinemaPath,
patrolPick, patrolDraw, riverPatrols, bodiesSound, windowEntry, retreat, retreatRadio, takedown, dragon, simCore,
lookups, frigateCrew, wading, combat, overhang, scenes, sceneFiles; cityLife (its fire-call test) fails as on the
tree before. No recorded reference (test/fixtures) changed.

**Left:** the squad keeps its own grid round the team (its parkour links, covers and doorways: ai/tactics.js), beside
the guards' lattice: one cell test for both (a squad man at 0.13 m off a wall, a guard at 0.25 m) wants every squad
scene looked at; the long ways of a man on the walk layers while the guards plan near them on the lattice (a hierarchy:
the grid's way, the lattice's leg); the crowd's car corners, the birds' and the whales' steering (3D, in the air and the
water) their own; windows, ladders and ropes as links laid by the scenes that have them (`addLink`: none laid yet); a
tank's crushing as a cost on the drive layer (it drives over rubble; cars and trees are still no way on the map: the
tank's lap goes over them by its waypoints); a hierarchical search for the city-wide ways (portCity's 26 ms a way).

## Phase EH — The smaller merges: clock, wind, engine voices, flung bodies, workers, editor helpers, storage, deterministic steps

(Branch `smallMerges`; [docs/engine/engine-audit.md](../engine/engine-audit.md) §17–§20, §22–§24 and hazard 11, docs/TODO.md's
items of them. The APIs: [sim-core.md](../engine/sim-core.md) (the clock, the wind, the workers, the steps),
[physics-and-sound.md](../engine/physics-and-sound.md#the-vehicles-heard-one-pool-one-engine-voice-audiovehiclevoicesjs-plan3-eh)
(the engine voices), [editor-and-tools.md](../engine/editor-and-tools.md#the-panels-dom-helpers-srcuidomjs-plan3-eh) (the
panels' helpers, the storage).)

- **One clock, day and sun** (sim/clock.js `timeOf(sim | weather)` → hour, day, year, seconds of the year, whether known,
  running and its speed, the sun's direction, elevation and azimuth by the date and the latitude (sim/sky.js), `sunUp`,
  `daylight`, `twilight`; cached per moment; `yearSeconds`, `clockHours`, `hourOfDay`). Before → after: city/life.js and
  rail/trains.js `clockOf` (one copy twice), render/railKit.js `clockOf`, sim/feast.js `hourOf`, city/life.js `hourOf`,
  ai/patrol.js `clockHours`, power.js `sunNow` probing six places, and four fixed days (the animals' 7–19 h, magicAI's
  7–18.5 h, sim/bodyWeather.js's 6–18 h sine, the voyages' `timeOfDay`) → `timeOf`. A snake basks while the sun is up
  (the midnight sun of a polar summer, a short winter day); the sun on a man by its height.
- **One wind at a point** (sim/wind.js `windAt(sim, x, y, z, out, { above, sea, gusts, air })`: the air's grid where it runs
  (sim/airAt.js), else the weather's by height over land (power law ≤ ×1.3) or the sea (log profile), with the weather's
  gusts by time and place; `weatherWind`, `windHeading`, `windProfile`, `gustAt`). Before → after: editor/windMap.js
  `windAt` (the general one, in the editor), sim/waveSpray.js `seaWind`, sim/bulletFlight.js `windVec`,
  sim/airPressure.js `windProfile`, the weather part of carWind and foliage, ~25 vector reads (animals, dogs, flares,
  senses, blood in water, a man's weather, sand, snow drift, clouds, tornado, traffic, voyages, the frigate's anchorage and
  lee, turbines, the view's particles, rain, hail, fur) → wind.js. Blood in water drifted with x and z swapped.
- **One pool for the vehicles heard** (audio/vehicleVoices.js `VehicleVoices`, kinds `CAR_VOICE`, `BOAT_VOICE`,
  `HELI_VOICE`; one engine voice `engineVoice`/`setEngine` with `ENGINES` (the car's four, the outboard): the firing
  pulse, the exhaust's low-pass, the crank's rumble, the intake; one `firingHz`). Before → after: three pools of
  276/235/213 lines, caps 4/3/3 → one pool, one budget of 8 across the kinds (each kind's own max kept); the SoundScape's
  `vehicleVoices`, disposed with it, its sources on the context the scene's sound owner tracks.
- **One pool of workers** (src/ui/workers.js `workers`: `kind`, `run`/`send` by id, `open` for a protocol of its own,
  `warm`, `cancel`, sized `hardwareConcurrency` − 1, 1..8). Before → after: 8 factories (the climb planner up to 3,
  the mesher 2, the holds, the creatures' and the operator's sculpts, the booleans, the scans, the prebuild) → kinds of
  it; render/meshPool.js `MeshPool` over it; main.js cancels the scene's tasks when it changes, all of them when the
  page goes.
- **One set of panel helpers** (src/ui/dom.js `el`, `h`, `mk`, `slider`). Before → after: `el` ×8 in the editor, the
  props-style `el` in 4 of the Rig's panels, 12 DOM `mk` (the other ~20 `mk` the audit counted are local factories of
  meshes and arrays), 8 of 9 `slider` (as one-line adapters keeping their callers) → dom.js.
- **One way into the browser's storage** (src/ui/store.js `openDb`: versioned stores, a full quota told apart (false,
  told once), a private window or none in memory; `prefs`). Before → after: `openKvStore` (the saved games, the
  versions), the model library's `idbBackend`, the bakes' and the PBR cache's openers → `openDb`.
- **Steps independent of the machine** (hazard 11: sim/simulation.js `tick`: fixed steps of 1/60 s × the time scale,
  the remainder carried, at most 4 a frame (8 at a time scale whose steps are the world's dt), a backlog over 0.25 s let
  go; `advance`'s cap a count of steps; `stepWhole`; sim/patches.js by voxel-steps (`PATCH.work`) and whole steps). A
  frame that cannot do its steps defers the detail patches and the prebuild, not the world. The same scene 1.5 s on at
  60 frames a second and at uneven ones: before, its air differed (903 488 against 902 503 in a checksum); now the same
  to the bit.

**Skipped: a body flung** (§20, M): sim/thrown.js (the voxel body), sim/bodyRagdoll.js (the crash's physics ragdoll in its
car's cabin) and ship/deckRagdoll.js (in a ship's frame) are three models with their own worlds; one `fling` with the
ragdoll near and the cheap body far, one landing and tumble and water entry by `intoWater` wants the three worlds
joined and the throws, crash and boarding scenes looked at: a phase of its own.

**Left:** the Rig's and the editor's outliners through ui/navPane.js; rig/clothPanel.js's slider (the cloth's branch);
story/conversationEditor.js's `el` (a third rule); the other localStorage users onto `prefs`; the weather's drift and
the editor's stages (camp, intro, office) still stepped by the frame; scalar reads of `windSpeed` (a storm's threshold)
and the angles (the waves' direction, a ship's head to wind) as they are; sim/foliage.js `dayOf` (its own default day).
Found on the way, not ours: physics/voxelCollider.js:370 `h is not defined` (test/cityPolice.test.js's arrest fails on it).

**Tests:** test/smallMerges.test.js (new: the clock by latitude and date, the midnight sun and the polar night, sunUp
against the sunrise; the wind by height over land and sea, its gusts; the engine voices' budget across two kinds and
the engine's parameters; the worker pool's kinds, size, cancel and failure; the DOM helpers; the storage on a small
IndexedDB in memory (versions, quota, private mode); the fixed steps and a scene stepped at two frame rates). Green,
one file at a time: smallMerges, sky, nightSky, feast, bodyWeather, webs, magic, animals, railTrains, railway, voyages,
climbGym, patrolPick, campIsland, weatherLook, windDrift, attachments, hail, bloodWater, dogs, dogScent, signalFlares,
senses, sand, snowDrift, foliage, airPressure, clouds, cloudsSky, carDynamics, frigateWorld, hullSpray, heliSound,
boatKinds, seaSound, bodiesSound, gunSound, soundphysics, pageLife, cars, meshPool, climbRock, apeFace, objects,
sculptWatch, scenery, climbTech, animEditor, clipEditor, clipTransport, groups, groupsStage, objectsPanel, rigAgents,
rigOverlay, rigParts, sculptPanel, soundtrack, terrain, terrainMode, topBar, filmScript, sceneFiles, groomFigure,
clothFigure, routes, gameLayer, modelImport, objectsImport, story, saveGame, detail, candleHits, simCore, lookups, scenes. cityLife (its fire-call test) and
cityPolice (the arrest: the collider's `h`) fail as on the tree before. No recorded reference (test/fixtures) changed.

## Phase EG — One line simulation: ropes, cables, chains and cloth

(Branch `ropes`; [docs/engine/engine-audit.md](../engine/engine-audit.md) §14, docs/TODO.md's known problem "Rappelling
ropes come straight out of the air", Next items 19 (cloth cut, torn and pushed aside) and 20 (chains, and every kind of
line). The API: [docs/engine/physics-and-sound.md "One line simulation"](../engine/physics-and-sound.md#one-line-simulation-ropes-cables-chains-and-cloth-plan3-eg).)

- **One solver** (sim/lines.js): a net of points held by distance constraints, XPBD in small steps; a line's segments
  and a cloth's columns solved together as chains (a direct tridiagonal solve: a man's weight on a 10 mm rope, a steel
  cable, a 2 m curtain without the stretch a few passes leave); a rope only pulls. **Lines** (`makeLine`) by
  `LINE_KINDS`: manila, hemp, nylon, static and dynamic climbing ropes, Dyneema, the fast rope, steel wire rope and cable,
  steel and iron chain, cord, a washing line, steel wire: d, mass, breaking load, EA, bending (a chain's links: a limit at
  each joint), drag, what cuts it (`CUTS`: a blade parts fibre, nicks steel, leaves a chain; bolt cutters, a cable cutter,
  a grinder, a torch; a round takes strands or half a link), heat (a fibre rope burns through; steel weakens past 300 °C;
  a chain glows). Tension on every segment; past the strength left it parts at its weakest point, the ends whipping
  back with the stored energy (a steel cable dangerously, frayed). Anchors to a point, a voxel that must stay solid, a
  moving thing (a hand, a harness, a helicopter, another net's point), with a strength they let go at. The ground under
  it, the voxels, the bodies' capsules (two-way), the wind (the air grid or the weather by height). **Cloth**
  (`makeCloth`) by `CLOTHS` (cotton, linen, canvas, silk, wool, nylon, polyester, leather, pvc) and wetness: pushed aside
  by bodies, cut along a stroke, holed by a round, shredded by a blast, torn past its strength (a nick runs into a rip),
  off its pegs or rail past theirs, burnt where its voxels burn.
- **In the world**: `world.lines`, `stepLines` after the men on the ropes; near the camera fully, farther at a lower
  rate, far frozen, at rest asleep; a budget a tier (`LINE_TIERS`). Shots go through `roundThroughLines`
  (sim/wounds.js), blasts through `blastLines` (sim/blast.js).
- **The ropes anchored** (ai/ropeLines.js; the user's report): every `world.ropes` entry a line. The rope man kneels and
  ties off to a structure on the roof (ai/ropeTeam.js `anchorFor`: a chimney, a railing, a beam, a vent pipe, a parapet,
  a heavy unit by its material: a sling and a carabiner) or drills a bolt, lays it over an edge protector, throws the
  coil: it falls and runs out by the simulation and hangs from the anchor over the edge, the rest piled at the foot; the
  man on it holds it at his harness (taut above him, slack below; the figure draws the stretch through his hands); left
  hanging, or `pullDown`. The models' rappel ropes come rigged from their eye; the fast ropes swing under the
  helicopter and fall when cut loose; the zipline is a steel cable. Drawn (render/ropes.js) as tubes with their lay
  (three strands, a braid, a kernmantle's sheath, a wire rope's strands), chains as links, cloth as its sheet, the
  rigging (sling, carabiner, bolt, edge protector), the pegs.
- **The users moved.** Before → after: `world.ropes` drawn straight from top to bottom (render/ropes.js) → lines from the
  anchor over the edge; the laundry swaying in a shader with nothing to push it (render/statue.js) → its line and its
  wash as nets (models/clothesline.js `lines`, `cloths`; sim/hangingCloth.js: the sheet folded over the line, a shirt's
  sleeves, the jeans' legs, pegged: the line sags under them), drawn by render/ropes.js (the statue's meshes kept for the
  fire's state and the picking); ship/anchors.js `catenary` → sim/lines.js `elasticCatenary`; ship/rigging.js `sagLine`,
  render/frigateSail.js (the anchor cable falling), render/frigateDamage.js (the grapnel lines), render/rail.js (the
  messenger wire), render/castleCourt.js (the drawbridge's chains), render/floats.js (the moorings) → the static shapes
  (`sagOfTension`, `sagOfSlack`, `sagPoints`, `sagAt`); render/climbRock.js's lead rope straight from the last clip to the
  belayer → its slack in a bight. models/rope.js `span`: any line between two posts.

**Measured** (node; the machine shared with other agents): a 30 m static rope (121 points) 0.13 ms a step; a 1.5 × 1 m
curtain (150 points) 0.2 ms; the garden's washing line and its five pieces of wash (745 points) 1.1 ms a step in a 3 m/s
wind, nothing at rest in still air. In the browser (headless GPU Chrome, medium): the wash and four lines beside it (833
points, all awake in a 6 m/s wind) 3.4 ms a step; windowEntry's two rappel ropes 0.7–1.2 ms. A manila rope of 10 m over
8 m sags 2.655 m (the catenary: 2.654), its tension at the supports within 1 %; under 80 kg nylon stretches 1.86 % (W/EA
1.87 %), steel wire 0.02 %, a dynamic rope 8.1 %.

**Seen** (headless GPU Chrome, medium; `%TEMP%/claude/ropes-work/shots`): windowEntry (after-w2-*: the coil thrown from the
roof falling and running out down the wall; the edge protector at the edge with the rope over it; a man hanging at his
window, the rope taut above him); the garden's laundry in a 6 m/s wind (after-l-laundry-wind, -walk1/2: blown out
from its line, the line sagging between its posts, the pegs; a body walked through the towel; -cut: a blade down the
sheet); a 10 mm steel chain, a steel cable and a manila rope between posts and a rusted iron chain hanging (after-l-chain-*:
the links, the catenaries; a blade did not cut the chain, bolt cutters did: its two halves hang from the posts); the
frigate's rigging (after-g-frigate: as before, its sag now through the shared shapes); the gym (after-g-climbGym: a roped
pair on the wall).
The before tree (acbfe0bb) did not get past "Building the world" in 400 s in this browser, so there are no before
shots: before, the rappel ropes were straight cylinders from the edge to the ground, the wash swayed in a shader.

**Tests:** test/lines.test.js (new: a hanging rope's catenary against the formula and its tension; steel against nylon
and a dynamic rope under 80 kg; a chain not cut by a blade, cut by bolt cutters, broken at a shot link under load; a
cord parting at its breaking load, a steel wire fraying; steel weakened and fibre burnt by heat; an anchored rappel:
thrown, run out, over the edge protector, held at a man's harness, pulled down; a curtain parted by a body and swinging
back, cut by a blade, holed by a round, torn by a pull; the cost; the garden's washing line pushed aside by a man).
Green, one file at a time: lines, ropes, ropeTeam, windowEntry, ropePaths, helicopter, heliPlayer, laundry, clothFigure,
climbGym, climbTech, climbRock, frigate, frigateAnchor, frigateSails, crewsShips, blastRays, bodiesSound, simCore, lookups,
scenes, sceneFiles; `node scripts/scenes.mjs check`: all 90 scene files match the code.

**Left:** sim/clothDrape.js (the clothes on the people) and ship/sails.js (the sails) still their own solvers; the
frigate's rigging lines and a parted one (render/shipWreckage.js) as static shapes in her frame; the climbing ropes
through their quickdraws (a sliding constraint) and the auto-belays' straps; the crane's spreader ropes
(harbour/terminal.js: a pendulum); the helicopter's hoist and tow cables (none yet); a wire rope's kink kept; a chain's
clank and rattle; a pull-through rope for the team; curtains, tent flaps, awnings, banners, flags, tarpaulins and strip
curtains placed in scenes (the solver has them); a hand drawing a curtain aside, the melee's blades and snags calling
`cutAlong` and the tearing.

## Phase EJ — One editor stage

(Branch `editorStages`; [docs/engine/engine-audit.md](../engine/engine-audit.md) §11 and EA's leftover "the editor's
stages keep their own lights"; docs/TODO.md's "Editor stages". The API: [docs/engine/editor-and-tools.md "The editor's
one stage"](../engine/editor-and-tools.md#the-editors-one-stage-srcrenderstagejs-plan3-ej).)

- **One stage** (render/stage.js `editorStage()`): one WebGLRenderer for every editor view that shows one thing on
  its own, made by the first view, freed with the editor (its `life`). One studio that is the world's light by day:
  the key the world's sun (0xfff2dd, 2.2) with its shadow framed per view, the fill the world's hemisphere at its share
  with the image-based light (0.44) and an environment map from the world's sky dome (render/sky.js, the sun 40° up)
  at the world's 0.9, a cool rim; ACES at exposure 1.0 and PCF shadows as the world; render/post.js GRADE's contrast and
  saturation as the picture is copied out. The studio's lights are made once and moved into the scene drawn: no shader
  compiles from one module to the next. A light rig of its own (6 point, 4 spot slots) retargeted to the scene drawn
  (render/lightRig.js `hook: false`, `retarget`). Each view keeps its own 2D canvas (events, captures); the stage
  draws into its own canvas (grown to the largest view) and copies the view's part out; `view.renderer` is the
  shared renderer as the module saw its own (`domElement`, `setSize`, `setAnimationLoop`, `render`, render
  targets), so the modules' code is otherwise unchanged.
- **Moved onto it**: the Rig (rig/stage.js: the figure, the squad, the vehicles and their parts, the dragon, the phoenix,
  the helicopter, the sculpt panel, the animation ghosts; its hemisphere, sun, rim, hand-made environment and exposure
  0.85 gone), Objects (objects/stage.js: sculpt and paint; exposure 1.0, PCFSoft, its three lights), Groups
  (groups/stage.js: 0.9), the camp (camp/stage.js: 0.85; its monitors' render targets lit by the studio), the model
  library (editor/modelLibraryUi.js: its pictures, `renderThumb`, queued through the stage one a frame, before drawn
  with no tone mapping under a hemisphere of 2.4; its object editor's preview a view), the face lab (faces.html) and
  the creature lab (creatures.html: its RoomEnvironment at 0.4 and its 3.2 sun gone; `?sun=` turns the key).
- **The vehicles' lights** (rig/tankMesh.js, rig/rocketTruckMesh.js, rig/vehicleMeshes.js, rig/vehicles.js) and the Rig's
  flash-bang and grenade are `RigPointLight` stand-ins: lit by the stage's rig in the Rig, by the world's in the game
  (render/cars.js draws the same meshes: their real lights there changed the scene's light count, a recompile).
  No `new THREE.PointLight`/`SpotLight` is left in src/ but the rig's own. `RigPointLight.copy` keeps its fields on
  a clone.

**Measured** (headless GPU Chrome on the laptop's integrated GPU, 1400 × 820, medium; rainyYard in the editor; the GPU
process's memory from Windows' "GPU Process Memory" counters, shared, noisy):

| | before (871789d5) | after |
|---|---|---|
| WebGL contexts: the world | 1 | 1 |
| + the Rig | 2 | 2 |
| + Objects | 3 | 2 |
| + the model library's pictures, + Groups | 4, 5 (Groups did not answer in 5 min before) | 2 |
| Objects with a new object (its picture drawn) | 3 | 2 |
| faces.html, creatures.html | 1 each | 1 each |
| drawing buffers (colour + depth, ×4 MSAA) with the Rig and Objects open | 84 MB | 52 MB (20 the world's, 32 the stage's) |
| GPU process memory: the world / + Rig / + library | 804 / 1015 MB / – | 834 / 1043 / 1125 MB |
| frame (rAF mean, p95): the Rig with a figure | 22.2, 35.4 ms | 19.2, 33.4 ms |
| Objects | 17.9, 18.7 ms | 16.7, 16.9 ms |
| faces.html (one hi-detail face, full window) | 22.4, 49.9 ms | 32.9, 50.0 ms (the key's shadow pass of the head: it cast none before) |
| creatures.html (a gorilla) | 16.7 ms (vsync) | 16.7 ms |

The stage after the editor's round: 4 views, 126 pictures drawn, 23 programs, its canvas 1400 × 750.

**Seen** (`%TEMP%/claude/editorStages-work/shots`): the Rig with a soldier (after-rig-human; the before shot timed
out), the car (before-rig-car, after-rig-car: the same car and hit boxes, a shade warmer), the vehicle parts
(before-/after-rig-parts), Objects with a sphere sculpted (before2-sculpt, after2-sculpt: lit from the front left as in
the world, its shadow under it; the facets round a dab show more under the harder PCF key), the model library's pictures
(after-library: 85 drawn through the stage's queue, lit and graded as the world), Groups' fire team (after-groups), the
face lab (before2-faces, after2-faces: the hair no longer blue from the old rim and hemisphere, the brows dark, a shade
warmer), the creature lab (before2-creatures, after2-creatures: the gorilla darker and the grass deeper: the world's sun
and sky, not a room's light). No page errors. rainyYard built and `fire.sceneReady()` ready in the same page.

**Tests:** test/editorStages.test.js (new: two renderers in src/, none in the labs; the stages without lights, exposure,
tone mapping or environment of their own; no three.js point or spot light in src/ but the rig's; the studio's values
read from render/view.js and render/post.js; one rig retargeted between scenes lights only the stand-ins under the scene
drawn, a clone keeps its light; the stage freed with the editor). Green, one file at a time: editorStages, renderCore,
groupsStage, groups, objects, objectsPanel, objectsImport, modelImport, rigAgents, rigOverlay, rigParts, rigobjects,
sculptPanel, sculptFigure, faceSculpt, creatureLooks, dragonrig, phoenixrig, animEditor, clipEditor, topBar, help,
camp, scenes, sceneFiles.

**Left:** the world's AO and bloom are not drawn on the stage (the grade's contrast and saturation are); the quality
tiers do not reach the stage; the Rig's own worlds (rig/heliStage.js, dragonStage.js, phoenixStage.js) are still their
own; in the editor's page `requestLight` one-offs go to the world's rig (the stage lights only stand-ins); the
faceted shading round a fresh sculpt dab shows more under the PCF key than under the old PCFSoft one.

## Phase EI — One material library

(Branch `materials`; [docs/engine/engine-audit.md](../engine/engine-audit.md) §10, the maker of lit materials left
after EA's patch helper; docs/TODO.md's "Materials and shader patches" and the load time's "material variants". The
API: [docs/engine/performance-and-rendering.md "One material library"](../engine/performance-and-rendering.md#one-material-library-plan3-ei).)

- **One library** (render/materials.js): `mat(kind, { color, rough, metal, wet, rain, dirt, wear, vary, emissive, … })`
  returns a shared physically based material, cached by its options, so the same stuff looks the same everywhere.
  `matUnique` makes one of its own for a material changed later. There are 42 kinds: wood (sawn, dark, pale, varnished);
  steel, iron, gunmetal, rust, brass, bronze, copper, gold, silver, pewter, aluminium, chrome; stone, rock, brick,
  concrete, plaster, terracotta; ceramic, glass; plastic (gloss and matte), rubber, paint, car paint (clearcoat), screen;
  fabric, canvas, leather, rope, straw, paper; bone, organic, foliage, soot. Skin stays the figures' own. Colours are
  kept in physical ranges: a metal's colour is its reflectance, never dark; dark gun steel is a coat at 0.6 metalness.
- **One patch** (`mat`, through render/shaderPatch.js): the colour and roughness wander over the surface, wear chips
  through to what is under, dirt collects in blotches and low down, and the surface is wet with its own wetness plus the
  scene's rain on what faces up. The rain now wets the props, vehicles and ships, which it did not before
  (`setMaterialWeather`, render/view.js; dry indoors and in frost). It is all uniforms: every plain kind shares one program.
- **Textures and tiers**: kinds with a PBR library layer (wood, stone, brick, concrete, plaster, iron, steel, cloth,
  leather, rope…) take its baked textures, tinted to the asked colour, in the new `'scaled'` object space of
  render/pbr.js (the object's own metres, so a box scaled into a plank shows its grain at size). render/quality.js
  `materials`: every textured kind on ultra and high, the large surfaces on medium and low, none on lowest; the detail
  (wandering, dirt, wear) off on low and lowest.
- **Moved**: 520 hand-made `MeshStandardMaterial`/`MeshPhysicalMaterial` literals in 124 files fell to 119. Done in four
  batches: furniture and the great hall; vehicles and weapons; ships, the sea, outdoor props and the city; buildings and
  interiors. Per-mesh copies are now shared (the feast's carried dishes, the ropes' lines, the rockets, the loose props).
  A car takes its own copy only when it chars or lights its lamps. The furniture's parts are drawn by what they are made
  of: upholstery in cloth, frames in metal, the rest satin, where all had been one plastic-looking box. Left on purpose:
  creatures, skin and hair, water, snow, ice and the world's surface, the effects that fade per frame, the editor's stages.
- **Measured** (headless GPU Chrome, medium; before → after): the lit materials in the scene fell, armourRange
  329 → 318, rainyYard 80 → 73, furnishedHouse 135 → 105, feast 425 → 219. The median frames are unchanged within noise
  (feast 173 → 165 ms, house 48 → 49, yard 45 → 41, range 64 → 59). The programs are +2 to +4 until the 119 left move
  too. The feast's time inside `render` rose (65 → 85 ms a frame, likely on the GPU) and fell in the house (19 → 7) and
  the yard (17 → 10). The table and the tier sweep are in the API doc. Captures: `%TEMP%\claude\materials-work\shots\before-*.png`, `after-*.png`.
- **Tests**: test/materials.test.js checks one material per kind and options, no duplicates for fifty meshes, a unique
  material and a clone keep the patch, every kind is in physical range, there is one program for the plain kinds, the
  tier's maps and detail work, the shared wetness rises and dries, and the literal count stays under its budget (119).

## Phase EK — One model for a body flung

(Branch `flungBody`; [docs/engine/engine-audit.md](../engine/engine-audit.md) §20 (left out of EH: three models with
their own worlds) and docs/TODO.md's "A body flung". The API: [physics-and-sound.md "A body flung"](../engine/physics-and-sound.md#a-body-flung-simflungjs-plan3-ek).)

- **One way in, one step** (sim/flung.js `fling(sim, m, { v, spin, tilt, from, at, cause, kind, stun, phase, car, seat,
  dv, onGlass, on, ship })`, `stepFlung(sim, dt)` every simulation step, `stepFlungOn(sim, F, dt)` a ship's men): one
  record (`m.thrown`, with `cause` and `tier`). Far from the camera (or none: node, the stages) **the point body**
  (ai/thrown.js `stepThrown` on the voxels, now with his orientation: `tilt` towards where he goes, turning at `spin`,
  on his back or front once he lies; `startFlung` for any flight not a throw's); within 30 m of the camera (at most 4
  at once) **the jointed ragdoll** in the sim's physics world (sim/bodyRagdoll.js `jointsAt`), and always in a confined
  space: a car's cabin (`throwBody`, the cabin a kinematic hull) and a ship's deck (ship/deckRagdoll.js, her frame;
  far off laid down at once). **One hand-off** each way: a point body coming near → the ragdoll posed from his middle,
  tilt and facing at his velocity and spin; the camera gone (42 m) or deep water under him → the point body from the
  pelvis (into the water `startPlunge`, `intoWater`); come to rest → the point body lying.
- **One landing** on any ground (sim/ground.js `groundAt` through trees, plants and grass, ice that bears him: a deck,
  a car's roof, rubble; the ragdoll's own ground the car seen through, as its collider); **one rule of harm**
  (`flungHit`: each impact on the part that takes it is the anatomy's blow (sim/injury.js) and the impact's bruising
  (sim/impact.js), a throw's own landing taken off both; the point body comes down on the part his tilt brings down:
  flat the chest, spread ×0.75; feet first a shin; head first the head; `applyHarm`: his health no more than the
  injuries' ISS leaves, his death told with his injuries); **one getting up** (`standUp`: up, or under 30 health or
  critically injured down 20 s; a crash victim fit enough handed to the same lying record, up after 6 s).
- **Moved onto it**: sim/thrown.js (`stepPointBodies`, was `stepThrownMen`; `thrownImpact` by `flungHit`), the
  blast's throw (sim/bodyHarm.js), the tornado's, the gravity zones' landing roll (sim/zoneBodies.js), telekinesis let
  go (ai/telekinesis.js), the crash's (sim/occupants.js `eject`), the deck's (ship/deckRagdoll.js: its contacts now
  impacts by the same rule, heard where they are in the world). A man's own `m.body` (sim/body.js, `'bare'`) is kept
  while his flung body is drawn and given back when he gets up: before, a crash victim or a seaman lost his. The
  stand-ins while the figures load pose a flung man from his body (`pointBones` for the point body).

**The scenes in node** (the base b1d9892e and the branch, `%TEMP%/claude/flungBody-work/review.mjs`; no camera in node,
so the open scenes run the point body as before):

| scene | before | after |
|---|---|---|
| dojo, 45 s (3 pairs) | throws 6/5/6, ups 6/5/5; the wall hit once; the terrace fall 11.3 hp; health ≥ 64 | the same to the decimal; 16 `flungUp` events |
| suvTrack crash | Δv 17.5 m/s at 15.3; the driver out, at rest after 2.7 s 7 m from the car, dead (aorta torn, skull, spine, femurs) | the same injuries and rest; 1 more impact event (a heard landing) |
| spell hall: the push | brutes thrown 3.0 / 23.4 / 2.5 m, rolled 1.6 / 15.5 / 1.3 m, unhurt | the same |
| spell hall: telekinesis | brute1 flung 22.4 m into the pond, plunged | the same |
| seaBattle boarding (the eye near: deck ragdolls) | prize taken in 293–322 steps, 46–49 dead (two runs), the falls doing nothing | prize in 304–331, 43–57 dead (the battle is not deterministic run to run, before as after); the falls now impacts: a seaman struck down knocks his head on the deck (17–27 concussions, one skull fracture in a run), 21–47 heard |
| armourRange, 90 s | 1 man, none thrown | the same |

The first run of the deck falls counted the deck as `oak` (a rigid surface to the anatomy: 60 pelvis fractures from a
fall where he stood); the planks are `wood` (softened, a longer contact) as the splinters' blows already were.

**In the browser** (headless GPU Chrome, medium; `%TEMP%/claude/flungBody-work/cap.mjs`, shots in `shots/`): the dojo built and `fire.sceneReady()` ready in 138 s, no page errors; over 30 s each thrown man went from the point body to the ragdoll at the release (the camera 8–13 m off: 13–17 of 60 samples jointed, 8–14 point) and back lying, up each bout (42 `flungUp`); the left pair's man off the brick wall, the middle one's terrace fall 17 hp (11 in node's point body), all up again (health ≥ 48). suvTrack ready in 61 s, no page errors: the ram at Δv 17.5 m/s, the driver out through the windscreen as the cabin's ragdoll, over the bonnet to rest 8.2 m from the car after 3.6 s, dead (10 injuries), the camera 54 m off.

**Tests:** test/flungBody.test.js (new: no camera the point body only, up again; near, the ragdoll and back lying, up by
the one rule, his own body back; the hand-off both ways where he was and as fast; at most `FLUNG.joints`; the same blow
the same harm, soft hits nothing, a break-fall no harm, critically hurt he stays down; the hip throw lands him on his
back; into deep water from the ragdoll; a ship's man laid far off, a ragdoll near). Green, one file at a time: throws,
flungBody, bodyRagdoll, carCrash, occupants, crashDamage, suv, suvParts, frigateBoarding, frigateBattle (failed twice
on `0 strikes on their hulls`, then passed twice alone: the base's own sea battle hits 0 or 9 hulls by 220 s in two
runs), frigateCrew, frigateCrewFeet, deck, kraken, krakenPrey, blastRays, bodyCombat, spellHall, magic, zoneMagic,
gravityZones, oneWater, destruction, bodiesSound, melee, nature, simCore, lookups, smallMerges, scenes, sceneFiles. No recorded
reference changed.

**Left:** the kraken's snatched men are their own world-frame ragdolls (held to its arm, let go into the sea); a shove
(DX) is still a knock-back, not a fling; your stand-in (walk/walk.js) flies as the point body only; the point body has
no limbs of its own far off (the render side's limp ragdoll or the stand-in's turned rest pose); a ragdoll flung in the
open meets the voxels as the vehicles do (no plants, no loose things).

## Phase EL — Film looks, drawn styles and lens effects

(Branch `filmLooks`; docs/TODO.md items 12 "film looks and drawn styles" and 29 "camera lens effects". The API:
[editor-and-tools.md "Film looks, drawn styles and lens effects"](../engine/editor-and-tools.md#film-looks-drawn-styles-and-lens-effects-plan3-el);
the help: help.html#editor-filmLooks.)

- **One table of looks** (cinema/filmStyles.js `LOOKS`, `STYLES`): a look is params over the camera's, by name in
  the `look` slot of DO (a film, a sequence, a clip, a beat; cinema/filmLook.js `lookNamed`, `chooseLook`,
  `LOOK_MENU` for the grouped dropdowns): the camera's grades first, then photographic, drawn, technique and lens
  looks. The film stocks are grades (cinema/look.js `GRADES`: a channel mixer, a duotone, a kept hue), so a
  camera can have them too; the rest are passes.
- **The passes** (render/filmStylePass.js, in render/cinePost.js's chain): `StylePass` (one shader a style,
  `#define MODE`, built when first used): old film, VHS, CCTV, heat haze; manga (screentone, speed lines, impact
  frames), anime, comic book, pencil, charcoal, ink and wash, watercolour, oil paint (Kuwahara), pixel art,
  blueprint, toon; tilt-shift. The outlines from the depth (its steps and the normals' creases, rebuilt from it)
  and the colour. `FlarePass`: the sun and the light rig's lit lights, seen or not by a tiny 8×1 pass of depth
  and brightness taps, then glow, starburst or anamorphic streak, ghosts and a halo. `VelocityBlurPass`: motion
  blur along each pixel's motion by the camera, by the shutter (what moves with the camera kept sharp: it matches
  the frame before where it was on the screen).
- **The techniques** (cinema/director.js): a rack focus (`rackFocus`), a dolly zoom (`dollyFocal`, the shot's
  first distance kept), slow motion and speed ramps (`speedAt`: the world's time scale through a clip), a freeze
  frame (the shot's first picture held), a split screen and a picture in picture (another camera drawn into a
  target), wipes and irises (cinema/timeline.js `TRANSITIONS`, the output pass's mix by shape), titles and
  subtitles over the picture.
- **In Play** the game menu's Graphics: a look, lens flare, motion blur, depth of field (focus in the middle)
  over your view (`Director.renderPlay`, ui/settings.js).
- **Tiers** in the one table (render/quality.js `TIER_SECTIONS.filmLooks`): the depth pre-pass, the blurs'
  samples, the depth of field's samples, the motion blur's kind, the flaring lights and their ghosts, the
  inset's resolution.

**Costs per tier** (the same measure as in editor-and-tools.md):

| tier (picture) | the depth | a style pass | lens flare (lights) | velocity blur | history blur | depth of field | split / picture in picture | the whole camera post a frame: neutral · manga · oil paint · lens flare · long shutter |
|---|---|---|---|---|---|---|---|---|
| ultra (1280×720) | the view's own (its ambient occlusion's): 0; else a pre-pass 9.2 | 0.04–0.19 | 0.26 (8) | 0.13 | 0.64 | 0.24 (64) | 78 | 23.8 · 21.0 · 28.3 · 23.2 · 25.1 |
| high (1280×720) | the view's own: 0; else 10.3 | 0.05–0.24 | 0.26 (6) | 0.11 | 0.14 | 0.15 (48) | 47 | 22.4 · 19.7 · 25.1 · 23.3 · 22.4 |
| medium (960×540) | a pre-pass 6.8 | 0.08–0.24 | 0.31 (4) | 0.13 | 0.46 | 0.15 (32) | 29 | 19.1 · 17.5 · 20.2 · 20.2 · 24.4 |
| low (640×360) | a pre-pass 5.9 (the depth of field's only) | 0.04–0.14 | 0.25 (2) | 0.09 | 0.13 | 0.11 (16) | 19 | 14.4 · 11.6 · 16.0 · 13.3 · 15.2 |
| lowest (448×251) | none (unless a look asks the velocity blur: 6.7) | 0.06–0.30 | 0.19 (1) | — | 0.16 | off | off | 4.6 · 3.3 · 4.8 · 3.7 · 9.6 |

(ms, headless Chrome on the laptop's GPU; a pass alone: 8 draws between two pixel reads; the whole post: the median
of the frames in 1.5 s of the running movie, between pixel reads. The passes over the frame are near the timer's
floor; what costs is drawing the scene again: the depth pre-pass, which the camera's depth of field paid on every
tier before, now saved on ultra and high where the view's ambient occlusion has the depth, and the split screen's
or inset's other camera. The camera's chain itself (the depth of field, the bloom's mips, the grade) is most of the
whole; a drawn style without bloom (manga) is cheaper than the neutral look.)

**Tests**: test/filmLooks.test.js (the stocks' colours, the looks by name and chosen over each other, every
look's keys sound and none a camera's own, each style's shader branch, the style settings by tier, the
techniques' sums, wipes in the timeline, the flare's lights and ghosts, the tiers falling, Play's settings).
**The browser** (`?scene=suvTrack`, its movie played with each look laid on its sequence; headless Chrome on the laptop's GPU; no page errors): the film stocks, old film, VHS, CCTV and heat haze, every drawn style, tilt-shift, the flares, the shallow focus, the split screen, the picture in picture, a freeze frame, Academy 4:3, a title and subtitle, an iris; the velocity blur with the tracked car sharp; Play walking with a look, flare, motion blur and depth of field (`%TEMP%/claude/filmLooks-work/shots/s2-*.png` … `s6-*.png`). Two bugs found and fixed there: a clip's look was lost on a tracking camera's cut-away, and the camera's velocity blur smeared the car a tracking shot follows.

Left: the cel shading as a material switch (`patchShader`) rather than the post pass; object motion blur by
velocity (the world's moving things have the history only); emissive surfaces as flare sources; a subject's
speed lines (the camera's only); the split screen's other picture through its own post; a style's parameters
in the forms (the dropdown picks the preset; the numbers by hand in the file).

## Phase EM — Historic battle formations

(Branch `formations`; docs/TODO.md "Next" item 16. The API: [people-and-ai.md "Historic battle formations"](../engine/people-and-ai.md#historic-battle-formations-aiformationsjs-simformationsjs-plan3-em).)

- **The logic, pure** (ai/formations.js, no three.js, no world): six kinds (`DRILLS`: the testudo, the shield wall, the
  phalanx, the pike square, the cantabrian circle, a line of archers), their slots (ranks and files, the square's rings
  facing out, the loop), the men placed by skill (the best in front and on the outer files, the file closers behind,
  the raw inside), the orders (form, advance in step, halt, wheel, close, open, charge, retreat) moving its centre and
  heading at its pace, a gap filled by the next of the file, the front rank relieved every 45 s in action, broken ground
  slowing it and costing a pike block its order; morale (wounds, losses, the din on the shields for the raw, cavalry,
  the flank; raw men break at a higher floor and sooner).
- **Shields by their angle and stuff**, through the one impact model (sim/ballistics.js `resolveImpact`, a new `hide`
  class for a shield's face: crit 15°, ~27° for an arrow): each stance holds its shield (a testudo's roof over the ranks
  in front too); a missile meets the best-facing one: it glances below the critical angle, else it goes through the
  plies (longer the slanter): a war arrow sticks (its point through, harmless under 20 J), a pilum comes through.
  Raw men's shields leave gaps.
- **Pikes and horses**: the hedge's distance on each face that has points (none at a phalanx's flanks and rear); a
  horse that can stop refuses (rears, bolts: ai/riding.js its spook); one carried on (a barded war horse at the gallop,
  one approach in four, less each time it refused) is impaled, its rider thrown over the pikes (sim/flung.js `fling`),
  the pikeman it comes onto knocked down.
- **Horse archers**: the loop out on the side they came from, its near edge 32 m from the target, ridden with the
  target on their left; each shoots as he passes and the next takes his place; drawn out, a feigned retreat shooting back
  (the Parthian shot), then the loop again; at a broken enemy they close.
- **On the world** (sim/formations.js, every step after the animals): the men of a `formation` object (models/formation.js)
  made into a formation once and taken from their own AI (and kept out of the guards' squads: see the cost); its orders on
  a timeline and the drill's answers (a cohort opens, throws its pila, closes and charges; a column galled by horse
  archers goes out after them a while; a line of archers looses volleys); its riders' horses ridden by it (sim/mounts.js
  places the riders: `cav.drill`); arrows and pila the one projectile (a plain arrow: no burning rag; ai/enemies.js
  `hit` → `drillHit`; a man's own formation not hit by its own volleys; the projectile's own `g` now reaches `hit`, it
  did not before); the front strikes within its reach; broken, its men run.
- **The editor**: 👥 Groups' kinds Cohort and Horse, the six shapes, the behaviour Drill (its orders, played in the
  preview), presets (Roman cohort, Pike square, Horse archers) of new agents (Legionary, Pikeman, Horse archer: the
  archetypes `legionary`, `phalangite`, `horseArcher` with their sculpts, kits, outfits); placed, a group in Drill is a
  formation in Play. The skill tree's 13th discipline, **Drill** (close order, the shield wall, the testudo, the pilum,
  pike drill, the pike square, horse archery, command). The Formation object for a scene.
- **Drawn**: the drill's clips (operator/rig.js: shields front, over, high, grounded, side, back, in step; pikes levelled
  and up; the pilum thrown; on horseback the draw to the left and back over the rump), the outfits (galea, lorica,
  scutum; bronze helmet, linothorax, aspis, sarissa; cap and quiver) and the shield and pike held where the stance holds
  them (`setDrillStance`); far off, the far crowd with a shield.
- **The showcase** `battleFormations` (src/scenarios.js; scene file; its card and Help topic): a cohort of 36 veterans
  in testudo advancing on 16 archers' volleys, 49 pikemen in a square against 6 knights, a column of 24 (raw men among
  veterans) galled by 8 horse archers; its film (🎬 Movie: 7 cameras, 9 clips over 92 s, a script track of captions in 5
  beats), opened from the card by `?scene=battleFormations&as=movie`.

**In node** (`%TEMP%/claude/formations-work/run1.mjs`, `run2.mjs`; flat grass, h 0.5):

| fight | what happens |
|---|---|
| testudo (36 veterans) under 16 archers' volleys, 90 s | it advances 0.74 m/s in step under 12 volleys; 117 arrows on its shields: 93 stuck, 24 glanced, 0 through; 8 men down (gaps); at 24 m it opens (60 s), throws its pila, closes and charges (67 s); the archers, charged home, break at ~78 s; the testudo's morale never under 0.95 |
| pike square (49) against 6 knights, 60 s | 12 refusals (reared and bolted), 3 impaled and their riders thrown (3 flung); the square's morale 0.94 → 1.00, nobody lost |
| a column of 24 (mixed) and 8 horse archers on its flank, 100 s | 130 arrows (80 of them back over the rump); the column goes out after them three times (each a feigned retreat), loses men, breaks at ~65 s; the horse archers close |
| a raw column, the same | it breaks at ~18 s; a regular one (browser run 2) held past 70 s |

**The cost** (the showcase's armies full: 133 men in five formations, 8 horse archers, 6 knights): the formations' own
step 0.12–0.37 ms in node, 1.1–1.5 ms in the browser. The first browser run drew 1.3 frames a second: the profiler put
424 ms a frame in "squads AI": every man of the formations had been enlisted by the guards' AI into squads of four (13
squads: ai/enemies.js `enlist`), each looking at every enemy every step. A formation's men are left out of it now: in
node the scene's step went from 535 ms to 41 ms (the knights' one squad, its sight lines through the grass to 139 men,
is most of what is left: ~15 ms).

**In the browser** (headless GPU Chrome on the laptop, medium; `%TEMP%/claude/formations-work/cap-fm*.mjs`, shots in
`shots/`; four sessions, no page errors in any): the place built and `fire.sceneReady()` ready in 212–252 s, its film
(`?scene=battleFormations&as=movie`) in 211–332 s. The frame with the armies full: 1.3 fps (run 1: "squads AI" 424 ms,
render 75 ms) → 4.8 fps once the formations' men were no guards (squads AI 27–37 ms: the knights' one squad; render
85–95 ms) → 7.3 fps on the dry plain (render 41 ms, squads AI 22 ms, the air 5 ms, the formations 2 ms; 2 steps a
frame). Captured: the testudo from the side and from above its roof (front, side, rear and roof shields; arrows stuck),
from the front closing in step; a barded horse rearing before the pike square, an impaled one lying in front of the
levelled points, the pikes from among the front rank; the horse archers drawing to their left as they pass, an arrow
in the air; the film letterboxed with its captions ("Ranks opened, pila thrown; closed again, and the charge"). In the
film's run (the sim's clock): 101 arrows stuck in the testudo's shields and 23 glanced, none through; it opened and
threw at 57 s, charged at 66 s; the square refused 16 times and lost 3 horses to its points; 225 horse archers' arrows
(106 back over the rump), the column going out after them five times. Two static cameras of the film framed empty
ground once the testudo had moved on: they follow a man of the testudo and a horse archer now (not re-captured).

**Tests**: test/formations.test.js (new: the shapes, the Groups' kinds and drill; members by skill; arrows glance,
stick or slip past by the angle, a pilum through, raw gaps; horses refuse a pike line, one carried on is impaled, no
points at a phalanx's flanks; broken ground; the horse archers' loop out of reach, shooting as they pass, the feint and
the Parthian shot, closing on a broken enemy; morale: raw break, veterans hold; the drill's advance, open and close,
wheel, a gap filled, the front relieved; the preview; in the world: a testudo under volleys).

**Left**: fighting from inside a testudo (only its front strikes, and only in a charge); the showcase's plain is flat
(the phalanx losing its order on broken ground is in the tests only); the far crowd carries a shield but no pike; a
shield is the stance's (nothing knocks it aside); horses do not press against the square; the loop meets the world's
edge as a wall; the knights' squad still looks at every man (the sight lines through the grass).

## Phase EN — A voice of his or her own

(Branch `voices`; docs/TODO.md item 17. The API:
[physics-and-sound.md "A voice of his or her own"](../engine/physics-and-sound.md#a-voice-of-his-or-her-own-plan3-en);
the help: help.html#editor-voices.)

- **A voice per human** (audio/voice.js): sex (female ↔ male), pitch (semitones), frame (the vocal tract's
  length: the formants), age (a child, a young adult, an old voice's tremor), breathiness, roughness (a rasp: a
  subharmonic, jitter, shimmer), loudness, speaking rate, the language and the speech voice by name. Kept as only
  what was set (`normalizeVoice`); the rest from the body (`voiceFromBody`: the hips over the shoulders, a full
  beard, the height and the neck, the looks' age, a heavy build) and a stable seed (`voiceOf`: his name, unit and
  place in the squad or group; a voice set for the agent varied a little per member).
- **The Rig's Agent tab** (rig/agentPanel.js): the Voice section for a human: the sliders ("auto" until moved),
  the language and the speech voice from the browser's list, ▶ Speak, ▶ a vocal sound, ↺ back to the body's,
  🎮 My voice (the player's own: ui/settings.js `voice`, main.js `setPlayerVoice`).
- **Saved**: ai/agents.js `voice` (normalizeAgent, agentToMan), models/squad.js (the men's params and the
  enemies built), ai/groupBehaviour.js (a group's members, with their own seed), scene files (the library's agents
  and the squads as they are). Old agents and files: no voice set, the body's.
- **The speech** (audio/radio.js `radioSay`, `shoutSay`, `voiceSay`): an utterance in his voice (`speechFor`:
  the voice named, else one of his language and sex by his seed; the pitch his f0 over the voice's own; his rate
  and loudness; a shout's volume by his distance). A conversation's lines (story/dialogueBox.js: his in his, yours
  in yours) and a word said ashore near you (voyage/ashore.js) are spoken now too.
- **The vocal sounds** (`renderVocal`): a Rosenberg glottal pulse train with jitter, shimmer, tremor and
  aspiration through a cascade of Klatt formant resonators gliding between vowels, by a recipe per sound (shout,
  scream, pain, grunt, cough, pant, laugh, cry, whistle); his state (`applyState`, `vocalState`: out of breath,
  hurt, afraid; through a mask, a helmet, under water, the radio's band) changes the voice and filters it. Pure JS
  into a buffer: the node tests hear what the page plays.
- **In the one SoundScape** (audio/sound.js `vocal`): rendered once per voice, state and take (`VocalCache`, 48),
  placed by `place()` (the distance, the walls, the room's reverb, the voice budget), at most `vocalVoices` at
  once (a quieter one gives way; your own always sounds), the far ones simpler (`vocalLod`: formants and sample
  rate by `voiceDetail` and `voiceNear`, render/quality.js). The old synthesised shout and cough are gone: the
  sim's shouts, light-seen calls, alarms, coughs in gas and dust carry the man's `voice` and `vs`; a round into a
  man (`enemyHit`) his cry of pain; his death (`enemyDown`) his last cry; a heavy blow (`swing`) his grunt.

**Costs** (one render; JS on the laptop, warm; the cache makes a repeat a buffer copy):

| sound | length (s) | near: 3 formants, 16 kHz (ms) | past voiceNear: 2, 11 kHz | past 3×: 1, 8 kHz |
|---|---|---|---|---|
| shout | 0.45 | 0.5 | 0.27 | 0.18 |
| scream | 1.08 | 1.10 | 0.68 | 0.52 |
| pain | 0.48 | 0.53 | 0.34 | 0.23 |
| grunt | 0.26 | 0.22 | 0.23 | 0.11 |
| cough | 0.22–0.8 | 0.34 | 0.21 | 0.16 |
| pant | 1.68 | 1.44 | 1.00 | 0.68 |
| laugh | 0.98 | 0.71 | 0.45 | 0.29 |
| cry | 2.23 | 2.25 | 1.48 | 0.97 |
| whistle | 1.02 | 1.74 | 0.64 | 0.50 |

(Node, the mean of 10 takes after a warm-up. In headless Chrome at the first 22 kHz the same ran 2.4–11 ms near,
1–4.5 ms far: hence 16 kHz near (the formants are under 5 kHz). A call costs one buffer, one source and a gain
besides place()'s panner and filter: at most 6 nodes; a cache hit costs no render. At most `vocalVoices` at once:
8 ultra, 6 high, 5 medium, 4 low, 3 lowest; `voiceDetail` 4 / 3 / 3 / 2 / 2 formants near; `voiceNear` 40 / 30 /
20 / 14 / 8 m.)

**Tests**: test/voices.test.js (11: kept and clamped, from the body, varied per member, every vocal sound heard
and finite, his and hers apart in pitch and the frame in the formants, the state's filters, the LOD and the cache
and the tiers, the speech voice by sex, language and name, saved with the agent through a scene file, the player's
own in the settings, the SoundScape's nodes and its cap). Run besides: agents, rigAgents, settings, sceneFiles,
dialogue, gas, groups, groupsStage, bodiesSound, soundphysics, gunSound, seaSound, qualityTiers, perfTiers,
gameLayer, help, voyageTalk, crewsShips, boardCreak, alarms, animals, quake, senses, squad, wounds.
**The browser**: `?scenario=windowEntry&quality=medium` (headless Chrome, no page errors; the scene ready, its 6 men each their own voice): the shout rendered through an OfflineAudioContext for a man, a woman, a child and an old man (rms 0.18–0.24; pitch 238, 329, 412, 124 Hz), the SoundScape started and a man's shout, a far man's pain and your cough played (3 vocal voices, the scene's sources owned by audio/sceneSound.js), a shout event spoken in his voice, the Rig's Agent panel mounted: 8 sliders, a slider moved and saved to the library, ▶ laugh, ▶ Speak (21 speech voices; Google UK English Male picked for the foot soldier), 🎮 My voice saved to the settings.

Left: the browser's speech has no audio graph (no timbre filter, no 3D, no room; its volume by the distance only);
panting, laughing and crying are made but not yet called by the sim (the walk's breathing apparatus breathes as
before); a voice field in the game menu (set from the Rig).

## Phase EO — Breath bubbles that give a diver away

(Branch `diverBubbles`; docs/TODO.md "Next" item 15. The API: [weather-sky-water.md "Breath bubbles that give a diver away"](../engine/weather-sky-water.md#breath-bubbles-that-give-a-diver-away-plan3-eo).)

On what DU built (sim/waterBody.js's bubbles rising by their size, growing, wobbling, breaking up, carried by the
current, drawn through the refraction; the scuba diver's fixed `exhale`) and the first rule of ai/dive.js and
ai/perception.js (a scuba diver seen by his bubbles from 40 m in daylight): no system of its own.

- **Released by the breathing** (sim/waterBody.js `breathOut`, `BREATH`; ai/swim.js `m.breathOut`, `breathState`;
  walk/walk.js for you): open circuit a whole breath every breath by his rate and effort (12 a minute of ~1 l resting,
  ~26 of ~2.2 l hard), the lungful deeper more air at the surface (Boyle); a held breath's trickle once the urge
  comes and its burst blown out on the way up shallower than 3 m; a rebreather only on a leak, its loop vented on the
  way up, a purge, a bad seal; a man held under by his load the same; your firefighter's cylinder is open circuit too.
  The old `exhale` is the plain case on the same path.
- **The surface patch** (`releaseAir`, `stepBubblePatches`; sim/bubblePatches.js the numbers and pure rules the
  senses share): each release a plume carried by the current, boiling up after depth / 0.45 s as a patch of radius
  0.25 + 0.12·depth + 0.12·√litres; a still diver feeds his, a swimming one leaves a trail; how it shows (its air of
  late, its boil 2 s + 0.4 s a metre after the last feed, the fade); capped at 32 patches and 96 plumes; drawn
  bubbles only within the tier's reach of the eye. The surface hiding it (`surfaceClutter`: rain, wind's waves, a
  current's chop, stirred water). Its burble a noise at the surface (44 dB at 1 m a litre: ~10 m) and a sound close
  by (audio/burble.js). A diver more than 0.8 m under makes no slosh, rings or wake (sim/wading.js).
- **Seen by those looking at the water** (ai/perception.js `noticePatch`, `PATCH_SIGHT`): only in his field of view,
  with a clear line, by its size, how strongly it shows less what the surface hides, the light (night: next to
  nothing; a beam on it), the angle he looks down at it, his alertness; one memory a diver (a trail builds on it).
  `perceive` locates a breathing diver by his bubbles only once his patch is noticed (the squads too: `patchWorld`).
- **The guard** (ai/enemies.js `watchWater`, `PATCH_WATCH`): noticed — a shout, his eyes on it, his team sent or he
  goes to the dry bank nearest it; the trail followed; seen again or alerted, a burst into it within 28 m.
- **Drawn** on the one surface (render/waterOptics.js `wBubblePatch` on the sea and the inland water; render/bubbles.js
  `updatePatches`), by tier (render/quality.js `TIER_SECTIONS.bubbles`).
- **The showcase** `diverBubbles`: a channel ~2.8 m deep through a meadow, two blue scuba divers swimming along it under
  water, a red guard on his round on the north bank.

**In node** (the showcase, `%TEMP%/claude/diverBubbles-work/prof.mjs`, dt 0.2): the divers under on their sets by 5 s,
the first patches at ~10 s (from 2.1 m); the guard, 30 m off, notices one at 13 s (shout, `bubblesSeen`), fires into
the bubbles from 15 s (44 rounds in 50 s; 27 into the water); before the slosh fix he had heard them finning from
30 m at 8 s. Of the scene's ~130 ms a step (the voxel world: solids, collapse, air) the patches and plumes ~0.3 ms
("boats, ships, kraken" lap, where the bubbles step) and the guards' AI with the watch 0.8 ms.

**The cost** (test/diverBubbles.test.js): 32 patches and 96 plumes stepped, 12 guards looking at all of them four times a
second: 0.11 ms a step. A frame: the nearest ≤ 8 patches sorted and uploaded (render/bubbles.js `update` with them: 0.047 ms a frame on average, 0.1 ms at the 95th percentile, in the browser); in the shader 8 slots, each
skipped when empty or more than 1.7 radii off.

**In the browser**: headless GPU Chrome on the laptop, medium (`%TEMP%/claude/diverBubbles-work/cap.mjs`, `sea.mjs`; shots in `shots/`): `?scenario=diverBubbles` built and `fire.sceneReady()` ready in 140 s, no page errors from it; by 16 s the divers under at 2.1 m, 4 patches showing (571 bubbles drawn), the guard noticing one at 13.4 s and firing into the bubbles at 16.6 s. Captured: the patch from above its rings (a-close0..2: the rings spreading, the boil, the bubbles rising under it through the refraction), the bubbles rising from the divers seen under water (a-under, a-guard), the wide view (a-wide); on the sea (`dunes`, b-sea) a patch's froth and rings on the ocean's surface. The first sea load showed the base's own page error (`hasAir is not defined`, render/waveSpray.js: every frame, the sea blank): fixed (the stray line removed), the second load clean.

**Tests**: test/diverBubbles.test.js (new, 10: scuba by rate, effort and depth; the patch's delay, one fed, a trail, its
burble heard at 6 m not 30; a held breath; a rebreather's leak, vent, purge, seal; the surface hiding it; noticed only
looking at it, by size, light, the surface, alertness; located only once noticed; the drawn bubbles' reach, the caps,
the tiers; the cost; the showcase end to end); test/dive.test.js (his breath out handed to the simulation, its burble
no longer his own).

**Left**: the squads' men see a diver by his patch but do not go to the bank or fire into it as a guard does; a round
into the water does not reach the diver (it stops at the surface); the guard team's man in contact may wade in after
the diver (the squad AI's); a dragon, a helicopter's crew see by the patch rule when the diver breathes in the world,
the surveillance cameras not; the patches on a puddle or the rain's sheet are not drawn (no one dives there).

## Phase EP — Example projects in a folder, opened like any project

(Branch `examples`; docs/TODO.md item 18. The API:
[editor-and-tools.md "Projects and scene files"](../engine/editor-and-tools.md#projects-and-scene-files-new-open-save-save-as-bake-plan3-dh-ep);
the help: help.html#editor-files.)

- **A project is a folder** (editor/project.js): `project.json` (`fireSim.project` v1: id, title, description,
  category, thumbnail, `start` { scene, as, walk }, `scenes`, `uses`, `library`, `models`, `bake`, `showcase`),
  its scene file(s) (editor/sceneFile.js, unchanged), `library.json` (its agents, groups, stories, clips and their
  sounds: what a scene file's `library` holds), `models.json` (the imported models its scenes place: the model
  library's file, theirs inside), its bake, its thumbnail. `projectOfFolder` reads a folder's files (a folder
  input's paths or a directory handle's walk; a folder without project.json is a project of its scene files);
  `projectFolderFiles` says what a save writes.
- **The examples are such projects** (`public/examples/<id>/`: 91, one per built-in scene and per old key that is
  a place of a world): `project.json`, `<id>.scene.json` (moved from public/scenes/ with `git mv`: their history
  kept), `thumbnail.svg` (`sceneThumbnail`: the start place from above, its ground, the objects as marks coloured
  by kind; 0.2–26 kB, 167 kB in all), and `index.json` (`fireSim.examples`: the categories in the showcase's
  order and an entry per project for the dialog). A variant (`temple`, `crag`…) holds only its variant file and
  `uses` its base's project: the worlds are not copied. scripts/scenes.mjs `export` writes them from the code
  (the category from the showcase section its card is in, `Other examples` without a card), `check` (and
  `examplesDiffer`) says what differs, a folder no longer an example included; `bake` writes into the
  project's folder (`public/examples/*/*.bake`, ignored by git).
- **File › Open…** (Ctrl+O; the Play panel's 📂 Open…) is the **Open dialog** (editor/openDialog.js): *Examples*:
  a card per project (thumbnail, title, category, description; ▶ Play, 🚶 Walk in, 🎬 Movie, ✎ Edit, or the card
  as it starts), chips by category with their counts, a search; *On this computer*: 📁 Open a project folder…
  (`showDirectoryPicker` read-write, else a `webkitdirectory` input) and 📄 Open a scene file… (as before).
  **Save** writes the project back into its folder (or the scene file it came from), **Save as…** a new project
  folder (else the scene file downloaded), **Export scene file…** the file alone. The Scene picker's *Open example ▸*
  and its *Examples* list, and the Play panel's *Scenario* dropdown, are gone.
- **Links**: `?project=<id>` (`&scene=<id>`, `&as=environment|movie|edit`, `&walk=1`) opens an example project
  (main.js `sceneFileQuery`, at the page's start and in `openPage`); an old `?scene=<id>` resolves to the project
  holding that scene (`findExample`); `?scenario=` still builds from the code. The showcase's cards and the help's
  links are `./?project=…` now (206 links; the films and the links with the code's parameters stay
  `?scenario=`), opened in the showcase's frame (ui/showcaseHost.js takes `?project=` and `?scene=` straight in).

**Repo size**: +0.3 MB of text (the scene files moved, not copied: 91 `project.json` 85 kB, 91 thumbnails
167 kB, the index 48 kB against the old index's 40 kB).

**Tests**: test/projects.test.js (12: the project file read and written back, a folder read, what a save writes,
the thumbnail, every example matching the code with its start scene, thumbnail and base, the categories as the
showcase's, the dialog's filter, old ids resolved, the showcase's and the help's links, the showcase host, the File
menu without scenes and the Open dialog driven, an example opened by an old id with its base from its own project,
a project saved into a folder, opened from it and saved back). Run besides: sceneFiles (12), help (8),
showcaseHost (2), filmScript (9), introMovie (7).
**The browser** (headless GPU Chrome, medium): `?scene=windowEntry` opens the `windowEntry` project (ready in
37 s, no page errors); File › Open's dialog: 90 cards with their thumbnails, 6 category chips; Animals + "ape" →
apeGlade, ▶ Play opened it (ready 20 s later; the File menu titled "Ape glade… (example)", no scene list); the
showcase's K9 card (`./?project=k9&walk=1`) opened in its frame (ready, walking).

Left: the thumbnails are plans drawn from the scene, not rendered pictures (a capture of each example's start to
a PNG would be the next step: `thumbnail.png` is read already); a project of several scenes is read and written
but the editor cannot yet add a scene to one or switch between them (only `?project=<id>&scene=<id>`); a clip's
imported audio stays a data URL in the library (no sound files beside it); the game menu's scene list (the
player's) and the story editor's scene field still list the code's scenes; the films and the parameterised links
are still `?scenario=`.

## Phase EQ — The cars' mirrors and reflections by distance

(Branch `mirrors`; docs/TODO.md "Next" item 21. The API: [performance-and-rendering.md "Reflections by distance, and the cars' mirrors"](../engine/performance-and-rendering.md#reflections-by-distance-and-the-cars-mirrors-plan3-eq).)

On what was there (three's Reflector under the held shard and the surveillance mirrors, the water's own planar mirror,
the crash glass, the glass shards of DM, ai/reflect.js's convex car mirror for the agents, the one quality table and
material library): no system of its own.

- **The mirrors** (sim/carMirrors.js): every car, SUV, van, truck and bus has two door mirrors and (but a truck's cab) the
  inside one, placed by its body (the side window's front foot on the belt, the body's half width there; the SUV's own;
  a bus's on long arms forward of its windscreen), sized by it, aimed for the driver's eye (the normal halving the way
  back to it and the lane alongside), adjustable (±0.35 rad), folding by their motor. The old box on the shaped body and
  the SUV's sphere are gone for them.
- **Broken by physics**: `strikeMirror` by the energy into it (3 J cracked: the crash glass's web from the point struck;
  12 J burst: float glass into `world.shards`, the bigger a hand's breadth, picked up as a mirror or a blade; 30 J the
  housing snapped off, hanging on its cable as a pendulum the car's accelerations swing, torn off at speed; 90 J torn
  off and falling into `world.carParts`); a blow along the car under the snap folds it on its detent. What strikes it,
  each step: a round's way (the `shot` event: 15 J + 3 % of its energy), a blast, a man it is driven into or who runs into
  it, another car's flank; a crash's side impact (sim/crashGlass.js), a frontal's torn-off mirror (sim/crashDeform.js,
  every car now, not the SUV alone); F on foot. The agents see by the mirrors as they are (sim/surveil.js →
  `mirrorSurfaces`: none folded, hanging or burst; a cracked one shows less).
- **Reflections by distance** (render/reflections.js, `TIER_SECTIONS.reflect`): each surface's level each frame by its
  distance, its size on the screen and the tier: grey far, the sky's map, a shared low-resolution cube probe round the
  eye nearer, a real planar reflection close up and big enough (its texels by its size, drawn every 1–16 frames by its
  distance and tier, out to the tier's reach), at most `live` of them and `renders` drawn a frame, the water's mirror
  one of those in the frame it is drawn. The cars' mirrors, the placed flat mirrors (render/surveil.js: their old
  nearest-three-at-build rule gone, SURVEIL_QUALITY's mirror fields with it) and the held shard on it.
- **Drawn** (render/carMirrors.js): the housing in the car's paint on its arm (a rounded shell, the glass just proud of
  it), the inside one a dark frame on its stem; cracked the web over it, burst its backing, hanging on its cable;
  torn-off ones lie as parts (render/suvParts.js). The shaped saloon's front seats drawn where the seats are (their
  head rests stood where the driver's eyes are).
- **Driving** (walk/carDrive.js): V the driver's seat, Z / X / C held a glance at each mirror, I J K L adjust it, M folds.
- **The showcase** `carMirrors`: a car park at dusk, a saloon, the SUV, a van, a truck and a bus, a pond; a rifle on a
  rest shoots a door mirror every 6 s (hanging), a marksman's tears the bus's off (falling).

**In node** (the showcase, dt 1/60): the saloon's right mirror snapped off at 7.4 s, the van's at 13.4 s, the SUV's
left at 19.4 s, the bus's torn off at 11.4 s and lying 4.6 m on; 25 pieces of glass a mirror. `stepCarMirrors` for
the five cars: a few µs a step.

**In the browser** (headless GPU Chrome on the laptop, medium; `%TEMP%/claude/mirrors-work/capC.mjs`, shots in
`shots/`): `?scenario=carMirrors` ready in 16–61 s (the first, cold, 483 s), no page errors; from the saloon's driver's
seat its left mirror at 1.06 m (104 px across) planar at 128 texels, the inside one at 0.68 m (214 px) at 256;
the round's mirror hanging on its cable, the van's cracked (C-eye-L, C-eye-I, C-hanging-R, C-cracked-van-L, C-outside-L,
A-far-carpark-medium). Two faults found and fixed there: the planar ones drawn from inside the frame (the Reflector's
own way) saw the scene as the post-processing's passes left it, the sky alone (now drawn before the frame, as the
water's mirror is); with the water's skip list hidden the paving behind the car went (not hidden now).

**The cost** (from the saloon's driver's seat at its left mirror, the frame's render with a pixel read after it, median
ms; the reflections at each tier's numbers on the same medium frame; `reflections.cost()`):

| tier | median ms | p90 | planar draws a frame | probe faces a frame | their CPU ms a frame |
|---|---|---|---|---|---|
| ultra | 75.3 | 84.1 | 1.0 (256 texels) | 1.07 | 28.8 |
| high | 57.8 | 69.9 | 0.5 (128) | 0.46 | 13.5 |
| medium | 52.8 | 65.9 | 0.33 (128) | 0.15 | 8.6 |
| low | 48.2 | 55.4 | 0 | 0.07 | 0.8 |
| lowest | 46.3 | 53.0 | 0 | 0 | 0 |
| off | 48.2 | 53.7 | 0 | 0 | 0 |

One planar draw is the scene's draw calls again: ~20–29 ms on the laptop's integrated GPU in this scene (its texels
hardly matter), a probe face about as much; hence the hard budget (medium: one live, drawn every 3rd–6th frame; the
probe 2 faces a second). Far off (the whole car park in view, the pond's mirror every other frame): no planar, 65–69 ms
at every tier, the water's mirror the same as before.

**Tests**: test/mirrors.test.js (new, 7: the layout by body, aimed for the driver, adjusted, folded; struck by energy:
cracked, burst into pickable shards, hanging and swinging, torn off at speed, folded on its detent; a round's way, a man
run into, a walker not, another car's flank, a side impact; the levels by distance, the texels, the rates, the budget
with the water; the tiers' order; the system in a frame without a GPU); test/crashDamage.test.js (the torn-off mirror
now the drawn one too), test/glassHail.test.js (the shard without the system), the others below.

**Left**: the windows, the cars' paint, glass and chrome and the polished floors stay on the sky's map (the probe's cube
is there for them: a material's envMap, PMREM'd by three, at a program and a blur per update); no screen-space
reflections; a planar draw lands in one frame (a hitch of ~20 ms on the laptop every few frames on medium: it could be
split, or drawn with fewer things in it once the water's skip list is understood); the convex surveillance mirrors keep
their own cube; a bike's, a tank's and the rocket truck's mirrors; the city's far traffic keeps its boxes; an AI driver
does not glance at his mirrors; an agent's blow does not aim at them; the glass of a fallen housing does not break when
it lands.

## Phase ER — The pass-through spell: a wall made fluid

(Branch `passThrough`; docs/TODO.md "Next" item 23. The API: [people-and-ai.md "The pass-through spell"](../engine/people-and-ai.md#the-pass-through-spell-a-wall-made-fluid-for-a-while-simpassthroughjs-plan3-er).)

On what was there (the voxel world and its walkers' rules, sim/undergrowth.js `passable` and sim/ground.js
`groundAt`; sim/nav.js and its `navChange` events; the spells of ai/magic.js with their costs, cooldowns and
aimed circles; the dispel of ai/zoneMagic.js; the rounds of sim/wounds.js `shoot` and the thrown things of
sim/explosions.js; the material library, F_HIDDEN and the quality table): no system of its own.

- **The spell** (sim/passThrough.js; the node `passThrough`, tier 3 after blink; `SPELLS.passThrough`): cast at a
  wall within 6 m, a doorway 2r wide (r 0.4–1.3) and ~2 m high from his floor through the wall's whole thickness
  (≤ 1.6 m; it must open beyond); on a floor or a ceiling a square. Stone, brick, concrete, wood, earth flow; metal and
  glass refuse it. Its cost by the doorway's area and the wall's thickness (30 for half a metre of brick at r 0.6),
  its time 14 s × (0.6 + 0.8 × skill) × power.
- **One set of fluid cells** (`w.passCells`, null without any): the voxels unchanged (the wall holds its load), the
  walkers' rules reading the set (`passable`: the guards', the squads', the player's solid tests and the nav grid;
  `groundAt` with plants passed: no floor in it); a `navChange` round it when it opens and sets, the nav's tiles
  there built again, so the paths go through it while it is open.
- **Through it**: a body's entries and exits rings on the face (a crown first), the faces pushed in round a body
  crossing them, a walker at 0.32 of his speed (the men, you, the film's walked men); a round loses 1200 J a metre in
  it and goes on from the far side; a thrown thing is slowed (× e^−2.5 t) and goes on; each a ring in and out.
- **Its end**: it sets over 0.8 s, whoever is in it pushed out the nearer side; a dispel breaks it (the nearer of a
  zone and a doorway): set at once, whoever is in it hurt 35.
- **The AI** (ai/magicAI.js): a magician with a way to go (`m.passGoal`) walks it; a wall on the line within his reach
  and the way round long (over 1.6 × the line + 4 m) or none (`pathTo`): he casts and walks through (`goThrough`,
  `planThrough`). A magician who knows dispel breaks an enemy's doorway within 12 m.
- **Drawn** (render/passThrough.js, `TIER_SECTIONS.passFluid`): its voxels hidden, a slab of the wall's own material
  (the library's: its texture) in their place, glassy and a little see-through as it turns fluid, its faces a grid
  moved by a soft ripple and the sim's rings and dents, its edge flowing with a faint band of the spell's colour, a
  slow sheen; it stills as it sets and the voxels come back.
- **The showcase**: the spell hall's beat `spell:passThrough` — the magician in front of the stone wall casts it,
  walks in and out of its far face, a rifle round and a thrown stone go through from the court, it sets again;
  over his shoulder, from the side, from the far side, as it sets. You: U to it, I at a wall.

**In node** (a 40 × 40 m court, h 0.25, 20 men): the cast 2.4 ms (80 cells); `stepMagic` with an area and a man in it
~11 µs a step (0.9 µs without); `groundAt` 0.15 → 0.24 µs a call while an area exists; `passable` +~15 ns; a path
through it 7 ms with its tiles built again.

**In the browser** (headless GPU Chrome on the laptop, medium; `%TEMP%/claude/passThrough-work/cap.mjs`, shots in
`shots/`): `?scenario=spellHall` ready in 58–146 s, the film jumped to `spell:passThrough`: the stone wall's doorway
(0.75 m thick as voxelised: 120 cells) fluid 2 s into the beat, the magician in it at 3 s (a ring and a dent on its
face), out of its far face; the rifle round through it (`passRound: through`, a ring in and out) and the stone; it set
at 10 s of the world's (7 s at the hall's power 0.6), within the beat (final-fluid, final-passing, final-passing2,
final-round, final-stone, final-setting, final-set). The slab: 1,402 vertices on medium, its update ≤ 0.1 ms a frame.
`?scenario=windowEntry` ready in 101–131 s, `?scenario=dunes` in 51–74 s, no page errors. Faults found and fixed
there: the edge band's `pow` of a negative number (NaN on the GPU: the slab drew as nothing); the slab's new program
compiled in the background (render/asyncCompile.js draws nothing transparent till it is in: the doorway stood open
for seconds) — now compiled when a world comes, and the voxels hidden only once it is ready; the beat made long
enough for a world running behind the film's clock (the wall had not set when the next beat put the hall back). Seen:
the doorway reads as the wall itself, its edge a faint flowing line and the man sinking into it; the ripples and the
glassy sheen are faint in stills (the faces move a centimetre or two).

**Tests**: test/passThrough.test.js (new, 6: the node, the player's list, the hall's rule; a brick wall's doorway
through its thickness from his floor, the walkers' rule, no floor in it, a path through it and not round, the drag, it
sets and the way is gone; not metal, not too thick, the cost by width and thickness; a man in it: rings on the face he
went in by, the faces dented, out the far side when it sets unhurt, broken by a dispel: hurt and out the near side; a
round through it (a ring in and out), a stone slowed and on; shut in a room: planThrough's wall and the path out
through it); test/spellHall.test.js (7), magic (12), skills (6), zoneMagic (8), qualityTiers (15), pathfinding (7), sceneFiles (12), projects (12) as they were.

**Left**: no refraction of what is behind it (drawn over the wall's own texture); everyone passes (he cannot choose
whom he lets through); metal refuses it rather than "less well"; a door's leaf is still drawn over a fluid door; a cast
on a floor drops a man through rather than sinking him; magic sensing is the dispel alone; the dogs are not slowed;
no wake drawn inside the slab; the ripples and the sheen are faint (stronger would need the scene behind it: the water's refraction).

## Phase ES — Close combat beyond the blow: disarms, kicks, takedowns, counters

(Branch `closeCombat`; docs/TODO.md "Next" item 22. The API: [people-and-ai.md "Close combat beyond the blow"](../engine/people-and-ai.md#close-combat-beyond-the-blow-disarms-kicks-takedowns-counters-aiclosecombatjs-plan3-es).)

On what was there (ai/melee.js's strikes, clinch and throws with their pairs of clips, ai/takedown.js, the knife fight
of ai/soldier.js, sim/flung.js's one flung body with its anatomy of harm, the skill tree, sim/bodies.js): the moves
beyond the blow, for the men and for you, through the same code.

- **The moves** (ai/closeCombat.js `CLOSE`): disarms (a wrist lock that puts his knife or pistol in your hand, a blow to
  the forearm that drops it, a kick that sends it flying, his pistol stripped from its holster); kicks (a push kick to
  make distance, a stomp on a man down, a weapon on the floor kicked away; the front kick and the roundhouse were
  there); takedowns (a tackle from a run-in, a double-leg close in), the ground (a pin, turning him over onto his
  front) and the counters to each (the sprawl, the hip block against ai/melee.js's throws and sweep, the kick caught
  and the standing leg swept, the wrist escape, the escape from under). Their nodes in the skill tree: grappling
  `takedowns`, `groundControl`, `disarms`, `counters` (tier 4), kung-fu `kickTech`.
- **Who wins**: `base × 2A / (A + D)`: skill (experience's melee, the node learnt or not, the discipline's share),
  strength (weight^0.67, fitness, health, the arms as the anatomy leaves them), and balance: the centre of mass over the
  stance's base against the way the move takes him (a man on one leg mid-kick, leaning into a throw, running in, or
  rocked by a push goes easiest; hurt legs narrow his base); a disarm against his grip. A counter up within 0.45 s of
  the move landing beats it by its own odds and turns it on its maker.
- **In the world** (sim/closeCombat.js): the harm through the guard AI; the blow through the anatomy (sim/flung.js
  `flungHit` on the part it lands on); a man taken down flung as a body with the drive (sim/flung.js `fling`: the point
  body or the ragdoll); the weapon struck or kicked out a loose weapon on the floor (`w.ccLoose`: it falls, slides on
  its friction, stops at a wall; kicked away, picked up and used: `giveTo`, a knife in his hand, a pistol as his
  sidearm); the sound and the news (`impact`, `close` events).
- **The AI** (`pickClose`, `counterFor`; ai/soldier.js handFight and knifeFight): by situation, before ai/melee.js's
  moves: the armed man disarmed, the man down stamped on or pinned and turned over, the man rushing in kept off,
  the run-in tackled, the weapon at his feet kicked away or picked up; his counters before his blocks.
- **You** (walk/walk.js): Shift+G disarm, Shift+V push kick (or the weapon at your feet kicked away), Shift+B tackle /
  double-leg; on a man down V stomp, B pin then turn-over; G / V / B as his move comes counter it; a knife taken stabs
  (G), a pistol taken is your gun (7); E picks one up; his disarm takes yours, his takedown flings you. The controls'
  labels (ui/settings.js), help.html's "Acting and fighting".
- **Clips** (operator/rig.js, 27): wristLock(_d), forearmStrike, kickDisarm, holsterStrip(_d), pushKick, stomp,
  kickAway, tackle(_d), doubleLeg(_d), pin(_d), pinHold, pinned, turnOver(_d), pinnedFront, sprawl, hipBlock, catchKick,
  wristEscape, escape, disarmed, pushed; the Animations panel's *Close combat* group. render/closeCombat.js: the loose
  weapons, the knife or pistol the code has a man hold, the pistol in his holster.
- **The showcase** `fightYard` (and its example project): five fight pairs (models/fightPair.js) in a walled yard: a
  knife, a pistol held at arm's length, a holstered pistol, two kickers, two grapplers (the second 25 kg heavier).

**In node** (the showcase, 120 s): every kind lands: the disarms (the wrist lock, the kick, the holster strip), the
knife taken and used, the pistol taken and held on the other, push kicks, kicks caught, stomps, tackles and
double-legs (some sprawled), pins and turn-overs, the hip block; the close-combat step (`stepClose`: the pairs, the loose weapons, the pins) 0.35 ms a step for the ten men (dt 0.2, the profiler's lap), 0.002 ms in a scene without pairs (the dojo); the whole step 8.4 ms.

**In the browser** (headless GPU Chrome on the laptop, medium; `%TEMP%/claude/closeCombat-work/cap.mjs`, shots in
`shots/`): `?scenario=fightYard` ready in 41–147 s (the first, cold), `?scenario=windowEntry` in 113 s, `?scenario=dunes`
in 97 s, no page errors. The sim frozen on a disarm (the pistol stripped from the holster, in the taker's hand:
f-disarm-holsterStrip), a kick (the front kick out: e-kick-frontKick) and a throw (the tackled man going over as a ragdoll:
f-throw-tackle; the hip throw met by the hip block, then a double-leg: e-throw-hipThrow). The close-combat lap 0.29–0.44 ms
a frame at 12–17 fps (the view's render 27–37 ms). Three faults found and fixed there: a man of a pair (no squad's) kept
his walk's state under his move's clip, and the renderer held a standing walk still (speed 0.001): every move frozen at
its first frame (render/enemies.js: a pair's clips at their own pace); a pair's next move waited for the last to finish
(now each is played from its start, as a squad's); and a man flung as a jointed ragdoll near the camera was drawn
nowhere: the blend of his bones (bodyT) was read under the mark his designed body had already set (f.bodyOf) and came
out NaN, the dojo's and any flung man's too (its own mark now).

**Tests**: test/closeCombat.test.js (new, 10), and melee, combat, swords, skills (the counters a tier-4 node: the
knight's veteran preset still reads as a veteran), flungBody, wounds, animations, throws, takedown, scenes (the fight
pair a model of characters), sceneFiles, projects, officeMovie (8/8 in 226 s): all pass.

**Left**: the clips are keyed by hand, the two men's hands not solved onto each other (the wrist lock's grip, the
pinning hands on his chest); your own moves are the arm's swing in first person, no body of yours kneeling on the man
you pin; a man taking a weapon off the floor goes for one only at his feet (not across the room); the man who
tackles is put on top of the man he drives down, not flung with him; a soldier given a pistol shoots it as his sidearm,
the fight pairs hold it at gunpoint; chokes and the other joint locks, the martial arts' own forms (TODO item 34)
are not here.

## Phase ET — One ladder for a human, faces that live, goosebumps, the first-person hands

(Branch `figureLooks`; docs/TODO.md "Next" items 42, 26, 41 and the known problem "After the round-3 fixes" (first person).
The API: [performance-and-rendering.md "One ladder for a human"](../engine/performance-and-rendering.md#one-ladder-for-a-human-plan3-et);
the people: [people-and-ai.md "One ladder for a human"](../engine/people-and-ai.md#one-ladder-for-a-human-faces-that-live-skin-goosebumps-renderpeoplejs-plan3-et).)

On what was there (the people renderer render/people.js and its levels, PLAN3 ED; the quality table render/quality.js; the
operator's one program and its face rig, operator/garment.js, faceRig.js, faceAnim.js, skinShader.js; the groom
operator/hairGroom.js and the clothes by patterns operator/clothFigure.js; the body's weather sim/bodyWeather.js; the voices
audio/voice.js and the events that carry them; the first-person viewmodel walk/viewModel.js): no system of its own.

- **One ladder** (render/people.js `RUNG`, `rungAllows`, `ladderOf`, `people.close`; quality.js `figureLadder`): four rungs a
  figure, every feature by the same one — 0 close (within `faceNear`, among the tier's `closeN` nearest of everyone's
  people: the face alive, the skin's fine detail and goosebumps, jewellery, the tier's strands and live cloth), 1 near (the
  full sculpt: the face blinks, the skin baked, the hair's shells, the clothes skinned), 2 figure (the low meshes: painted
  face, a cap of hair, baked clothes, a robe or cloak kept), 3 crowd (the instanced figure: the silhouette). Before → after:
  the face, the hair and the cloth each by a reach of their own and no budget → each capped by the rung (`ladderStep`,
  `hairLod`'s and `clothLod`'s tier by `rungAllows`); every figure within `hairNear` with strands, within `clothNear`
  simulated → only the close rung's few. `people.force` puts everyone on one rung (the tools, the browser check).
- **Faces that live** (operator/faceAnim.js, garment.js `uFL`, `uFM`): joy, surprise and disgust by the face's muscles; the
  nostrils flared by effort, anger, fear, disgust; the ears' twitch; tears (crying, tear gas, grit, smoke: the lid's rim wet,
  a wet track down the cheek), red eyes (the same, a blow), the flush (effort and heat; pale with fear), a blind eye (clouded
  over the iris, or scarred: dull, a pale line through the brow and lids, the lid half shut), freckles (`lifeOf`); the gaze on
  what he attends to (`attendOf`: his target, the one he talks to, where he saw you, a noise); the mouth at his voice's pace
  and loudness, his vocal sounds' mouths and faces from the events that carry his voice (render/enemies.js `voiceToFace`).
  Anyone drawn bare under clothes by patterns has eyes of his own to move (they stayed still: `eyes` was the seaman's only).
- **The skin by the rung** (`uSkM.z`; skinShader.js `skinLife`): pores, a scar's and a bruise's relief, goosebumps at the close
  rung; freckles, bruises, scars as colour near; none past. **Bruises** (`bruisesOf`): where he was hurt, fresh to yellowed
  over ten minutes, in the scars' free slots. **Goosebumps** (item 41): his chill (sim/bodyWeather.js `chillOf`, `st.chill`:
  the air as it feels, the wind's chill, wet skin, his warmth) or fear.
- **Jewellery** (`looks.jewellery`: necklace, chain, earrings, studs, rings; rig.js `jewelMeshes`) at the close rung only.
- **The silhouette far off**: the crowd figure keeps his weapon (slung across his back, `FIG_FLAG.weapon`), as it kept the
  helm, the shield, the robe and hood.
- **First person** (walk/viewModel.js): the pistol in one hand at the hip, cupped by the other as it is raised
  (`supportOffset`); its slide, frame and grip rounded, its front serrations, rail, levers and finger grooves; on high and
  ultra your hands, sleeves and rifle sculpted at the finest spacings (rig.js `loadViewModelAssets`, `figureLadder.vmFull`).
- **The showcase** `faceGallery` (models/portrait.js, a sitter: his expressions in turn, his lines in his voice, his looks;
  sim/acts.js 'pose'): ten people on a cold day at the ladder's distances; its card and help topic, the example project.
- **Seen and mended in the browser**: a soldier's boom mic and belt torch on every civilian's face and hip (now with a radio,
  a torch only); a civilian standing in a fighter's guard (the sitters are civilians: at rest); the sitters drawn as soldiers
  on their low meshes (their outfit's colours now); freckles and goosebumps finer than a pixel at arm's length (coarser now,
  their mean a tint where they do not resolve); the blind eye too faint.

**Measured** (headless GPU Chrome on the laptop, `%TEMP%/claude/figureLooks-work`: before = the tree at ac94d71c, `cap-p3before.log`,
after `cap-p3after.log`; the gym's own camera, 20 s settled, 5 s of frames; medium draws the sun's shadow every other frame, so
its calls are given min / max / mean):

| scene, tier | draw calls before → after | frame median (ms) before → after | render() CPU mean (ms) before → after |
|---|---|---|---|
| climbGym (25 people: 22 figures, 3 crowd), medium | 473 / 726 / 596 → 455 / 698 / 575 | 83.4 → 66.8 | 55.3 → 51.1 |
| climbGym (25 people: 18 figures, 7 crowd), low | 437 → 435 / 443 / 440 | 50.2 → 50.1 | 38.6 → 37.4 |
| climbGym (32 people), high (after only: the before run's people were not in yet) | — → 877 (median) | — → 166 | — → 63 |

The gym's people are all past the close rung from its camera: the ladder's own cost there is its step a figure (~0.2 µs)
and nothing else; the draws are fewer by the soldier's mic and belt torch no longer on every civilian. The frame moves in
vsync steps (16.7 ms) between runs of one tree; the CPU says more: the same within the noise. The close rung's own cost
(node): a live face's frame 1.0 µs (1.1 before), `lifeOf` 0.11 µs, `people.close` 0.15 µs; on the GPU its uniforms only
(no program of its own, no draw: the jewellery a few small meshes on the close few). The first-person rifle at the top rung:
107,576 vertices (58,222 at 'game'), one draw as before.

**In the browser** (medium; `cap.mjs`, `cap2.mjs`, shots in `shots/`): `?scenario=faceGallery` ready in 142–222 s, the three
nearest on the close rung (`people.stats().close` 3), the winter coat on the near rung, the rest figures, the far three the
crowd; faces in joy, surprise, fear, pain, anger and disgust, talking (g3-talk-*), tears and red eyes (g3-face1-crying-*), the
scarred blind eye with its lid down (g3-blindEye), goosebumps (chill 0.92 at 2 °C and 4 m/s: g3-goosebumps, and none at the
near rung: g3-goosebumps-nearRung), each rung forced on one sitter (g3-rung0 … rung3), the far row (g3-farRow); first person on
high, the rifle and the pistol at the hip and aimed (g5-fp-*). `?scenario=windowEntry` ready in 34 s, `?scenario=dunes` in
70 s; no page errors in any run.

**Tests**: test/figureLooks.test.js (new, 13: the ladder's rungs, reaches, budgets and caps by tier; the close rung's budget,
its hysteresis, a forced rung, its count; joy, surprise, disgust, the nostrils, the ears, tears, red eyes, a blind eye, the
flush, freckles; the mouth at the voice's pace and loudness, the vocal sounds' mouths and faces; the life off the sim; the
gaze; goosebumps by the chill; the shader's uniforms; a figure on the ladder (the skin's rung, goosebumps, jewellery, the
face, bruises in the slots); jewellery; the pistol in one hand; the sitter; the crowd's weapon). Green, one file at a time: figureLooks (13), faceAnim (13), peopleDrawn (8), clothFigure (8), groomFigure (7), playerView (4), crowdDraw (6), bodyWeather (13), bodyWeatherFig (8), voices (11), qualityTiers (15), perfTiers (4), renderCore (17), sculptedArchetypes (7), occupants (6), frigateCrew (12), animations (2), rigParts (6), rigAgents (9), enemyfigure (1), scenes (6, the sitter among the characters), sceneFiles (12), projects (12), help (8: 57 cards).

**Left**: the live cloth is still sim/clothDrape.js's `LiveCloth`, not on sim/lines.js's solver (its pins are the skin, its
colliders his limbs' capsules; lines.js's bodies are upright cylinders); the far face is the low sculpt's painted one (no
baked texture of his own face); the tongue's own shapes; a blind eye as a sense (sim/senses.js); sweat beads; the fine body
hairs as hairs (a sheen's fuzz); small kit beyond jewellery (buckles, a watch); the strands' budget is the close rung's (no
count of its own); the Rig's Agent tab choosing kit (item 25: the ladder reads the same looks and kit fields); seen in the browser: a civilian in clothes by patterns on the figure rung still has the soldier's low face (the goggles and ear cups are in that sculpt: a bare low set wanted) and a carrier's outline in his painted shirt; with the pistol raised the sleeves fill the lower view (the pistol's eye hold); the cloth's slits by the armpits (PLAN3 ED's); a long-haired groom's cards hang over the face; the walk on high showed a night sky with large bokeh discs over the gallery at 15:00 (not looked into).

## Phase EU — Tyres: squashed, holed, flat, on the rim

(Branch `tyres`; docs/TODO.md "Next" item 36. The API: [vehicles.md "Tyres"](../engine/vehicles.md#tyres-squashed-holed-flat-on-the-rim-plan3-eu).)

On what was there (a flag, `c.flats`, the SUV read as a fixed 7 cm lower, half the grip and a big drag; a car's
'tyres' zone that counted hits into a number nothing read, and a steering pull put on the driver's input by
sim/vehicleParts.js; a bike none): one tyre model, sim/tyres.js, that every wheeled vehicle's own dynamics reads.

- **The air**: each tyre a gauge pressure in its volume by kind (car, SUV, truck, motorcycle, bicycle); a hole lets it
  out as an orifice (choked, then subsonic): a round's two holes ~4 s, a spike strip's hollow spike 10–30 s, glass by
  the cut's size, a nail minutes, a blowout at once, a bicycle's tube several times sooner.
- **What the pressure does**, through each model's own forces (no parallel path): the vertical stiffness (mostly the
  air's) and so the corner's height (the SUV's tyre spring, the core's spring gap, a bike's ground under the wheel), the
  rim on the road at the sidewall's height, the grip, the cornering stiffness, the rolling resistance; one corner's
  drag yaws the car (the SUV per wheel, the axle model by its two wheels' difference), a front one turns the SUV's
  compliant steering; a bike's soft front weaves, its grip the worse tyre's. Run soft at speed it heats and blows out;
  on the rim, sparks on a hard road, the tyre torn off after ~400 m.
- **The hits through the shared paths**: sim/wounds.js `shoot` (`tyreShot` along the round's ray), sim/ordnance.js
  `carHit` (the SUV's corners, a car's 'tyres' zone through sim/vehicleParts.js: holed, a heavy one bursts it; the
  input pull of a flat gone, the dynamics pull now), a crash's broken wheel (the old flag, read), the lying glass
  (sim/windows.js `shardsNear`: the one grid of lying shards, moved there from sim/glassHurt.js, which reads it too;
  the crash glass and the mirrors' shards among them), a spike strip or a nail board (models/spikeStrip.js, no voxels:
  w.tyreHazards; its 'glass' kind lays lying shards).
- **AI drivers** (`tyreDriver`): on a lap they limp on at 6 m/s to the pit (new tyres there); on a drive they pull over
  and stop. You feel it in the same dynamics.
- **Drawn** (render/tyres.js; render/quality.js TIER_SECTIONS.tyres `near`, `sparks`): close up, the wheel's own mesh on
  a copy of its material with the 'tyreDeform' vertex patch (render/shaderPatch.js `copyPatches`, new: a clone keeps the
  original's patches): the part of the round tyre in the ground flattened onto it, the sidewall bulging over it; a
  car's wheel drawn down by its load's squash; past `near`, the shared material (no cost). Sparks into the one particle
  system. The spike strips and nail boards as instances.
- **The showcase** `suvTrack`: a paved tyre test road north of the circuit, a car lapping it over a spike strip under its
  right wheels and back over broken glass; new tyres at its pit each lap. The SUV's lap and crash unchanged (its
  example project re-exported).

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

**Left**: a truck's twin rear and further axles (four tyres a truck; the rocket truck none); the tyre's own folds, tread
squirm and its shadow (the patch is a vertex patch on the wheel's mesh); a bike's tyres drawn squashed only by what they
lost; a shredded tyre not drawn gone; the hiss, the blowout's bang and the rim's grinding as sounds; a wheel changed by
the road; a strip thrown across the road by an officer; each wheel's own slip on the axle model.

## Phase EV — What an agent carries and wears: the Agent tab's kit

(Branch `agentKit`; docs/TODO.md "Next" item 25. The people: [people-and-ai.md "What an agent carries and wears"](../engine/people-and-ai.md#what-an-agent-carries-and-wears-aiagentkitjs-operatorkitgearjs-plan3-ev);
the editor: [editor-and-tools.md "Agents and squads (the Rig)"](../engine/editor-and-tools.md#agents-and-squads-the-rig); the help topics `editor-agentKit` and `armoury`.)

On what was there (the one loadout ai/loadout.js and its weight and mobility; the agents ai/agents.js and their squads and
scene files; the archetypes' outfits operator/rig.js `buildOutfit`; the wounds and armour sim/wounds.js; the one impact model
sim/ballistics.js `resolveImpact` and the formations' shields ai/formations.js; the sword fight ai/soldier.js; the clothes by
patterns operator/clothFigure.js `drapedPiece`; the material library render/materials.js; the ladder render/people.js and the
crowd render/crowdFigures.js; the operator's one program operator/shader.js): no system of its own.

- **The choices** (ai/agentKit.js, pure): hand weapons by group (knives; swords: short, gladius, longsword, two-handed, sabre,
  rapier, katana, wakizashi; hand, battle and war axes; spears with or without a banner, pikes, halberds; the goedendag; maces,
  war hammers; bows, crossbows; pistols, rifles, shotguns), each a **primary** of the one loadout (`PRIMARY`: 15 new ones), the
  hand, a second weapon (`dualOk`), the sheath and whether drawn; shields (round, kite, heater, tower, buckler, riot, scutum,
  aspis) by stuff (wood, hide, iron-rimmed, bronze, steel, polycarbonate) and a painted design or a chosen picture; tools on
  the belt or in the hand; armour layers (gambeson, mail, lamellar, breastplate, plate arms and legs) and their metal; a cloak,
  mantle, surcoat or tabard over them; footwear; a wand or a staff; headgear and masks; accessories; limbs and a crutch. One
  object in the kit, `kit.gear` (`KIT_FIELDS.gear`, kept compact by `normalizeGear`: none chosen, no key: old kits and files
  load as they were); the skin's marks in the looks (`marks`: tattoos, `jewellery` with piercings and a bracelet, `freckles`,
  `bruises`, `blindEye`); scars into the body's skin layer (`scarAt`, the sculpt mode's own). Saved with the agent, his squad's
  men, the Groups and the scene files (round trip in test/agentKit.test.js).
- **What it does** (`applyGear` from ai/loadout.js `applyKit`): its weight through `kitMass` and `mobility` (`gearItems`: a
  crusader in plate over mail with a great helm and a heater ~40 kg more: run < 0.8 ×, stamina drained > 1.3 × sooner); its
  armour by layer and blow class at the zones it covers (`gearZones` → `m.gearArmour`, read by sim/wounds.js `armourStops`
  and the wound's damage; a sword's cut "under the plates" now meets the layers there); headgear (`headPen`, the great helm's
  narrow view `m.fovK`); the shield through the one impact model (`shieldStrike`: a missile from his front by its angle and
  stuff, a new `polymer` class for polycarbonate; a blade he sees coming by its block chance; events `shieldHit`,
  `shieldBlock`); every hand weapon in the sword fight with its own wound (sim/wounds.js `WEAPONS`: 18 new); a crossbow (and a
  bow when known) loosed at range, a dagger, hand axe or spear thrown once (the tree's new kendo nodes `throwBlade`, and
  `dualWield` for more parries with a second blade; the formations' one projectile: `MISSILES.bolt`, `dagger`, `handAxe`,
  `spear`); limbs (`limbEffects` on `paceK` and `mob`: a paralysed leg ×0.38, ×0.55 on a crutch; a dead arm no climbing and a
  one-handed grip, a two-handed weapon ×0.6); tools (a lantern or torch his light, a rope a coil, a crowbar, a pickaxe, a
  shovel: `m.pry`, `m.dig`), a gas mask worn.
- **Drawn** (operator/kitGear.js; OperatorFigure.setLoadout → `wearKitGear`, once per design): procedural: primitives, lathes,
  extruded outlines and tubes in the library's stuffs, canvas textures painted once (a shield's design or picture with its
  wear, riveted mail, a gambeson's quilting, lamellar, the masks); the cloth over the armour cut by its pattern and draped
  over it (`drapedPiece`, as the knight's tabard). Posed over the clip (`kitPose`, undone by `kitUnpose`): a sheathed blade in
  its scabbard until he fights, the left hand on the shield's grip, a dead arm hanging, a weak one sagging, a paralysed leg
  stiff, the crutch upright. His outfit's own covered (`kitCover`: its helm under a hat, its plate under the kit's, its tabard
  under a surcoat, the scutum or staff when he carries another); his hair under a helmet, hood or balaclava. Tattoos: four
  boxes in his bind pose projecting one atlas onto his bare skin in the operator's own program (`TATTOO_ART`, `tattooBox`).
  **Draws**: the pieces merged by material (`mergeByMaterial`) and the bones' into one skinned mesh a stuff (`skinMerge`): the
  examples' mean 20.5 → 11.3 meshes (a crusader's 55 → 17).
- **By the ladder**: the small kit (pouches, flask, radio, buckle, chalk bag, the mask's feathers) close and near only
  (`kitLadder`); jewellery and piercings close only; the helmet, shield, weapon and mantle at every rung, and in the crowd
  (render/crowdFigures.js `kitLook`: the shield, a cloak or mantle as the coat's skirts in its colour, a surcoat's colour, a
  helm's metal, a hat's brim, a hood, a balaclava, mail's and plate's metal). The pose near the camera only.
- **The Rig's Agent tab** (rig/agentKitPanel.js `mountKitSection`, below the voice): the groups above, each folding; each
  choice put on the Rig's figure at once (the stage's `setKit` → `wearKit`; the shared editor stage) and autosaved; 🖼 a picture
  for a shield or a tattoo (scaled to 256 px); + Scar, 🗿 Sculpt…; the weight line and the kit's cost on him (pieces,
  triangles, ms). The Rig now shows his looks' life (freckles, a blind eye, bruises: `lifeOf`) as the world does.
- **The showcase** `armoury` (src/scenarios.js; models/portrait.js `kit`: a sitter kitted as one of `KIT_EXAMPLES`, neutral,
  his civilian clothes' colours far off): twelve sitters and two squads of kitted agents fighting; its card, help topic and
  example project. Agent presets: Crusader, Viking, Two-sword samurai, Riot officer, Miner.
- **Seen and mended in the browser**: the armoury was night by 15:30 (the wizard sitter cast the weather spell: a sitter now
  casts nothing, ai/magicAI.js); the squads killed the sitters (no side carried for an actor: models/voxelizer.js now keeps it;
  the sitters neutral); the civilians' camouflage on their low meshes (their clothes' colours now); the knight's blue tabard
  and box breastplate through the kit's surcoat and plate (covered now).

**Measured** (headless GPU Chrome on the laptop, `%TEMP%/claude/agentKit-work`: cap-A2, cap-B1, cap-C1, cap-D1; shots in
`shots/`):

| what, tier | frame median (ms) | draw calls | triangles |
|---|---|---|---|
| armoury from its camera (20 kitted, all on the figure rung), medium: kit drawn → its meshes hidden | 88.7 → 72.9 | 1052 → 783 | 1.54 M → 1.43 M |
| armoury from 4 m (2 near, 18 figure), medium: kit drawn → hidden | 89.5 → 87.8 | 1059 → 778 | 2.83 M → 2.73 M |
| the same two after the far kit's shadows went (cap-D3, the machine busier: 400–800 MB free), its camera; from 4 m | 99.9 → 83.3; 100.1 → 100 | 887 → 715; 906 → 714 | 1.46 M → 1.39 M; 3.06 M → 2.99 M |
| armoury from its camera, low / medium / high (kit drawn) | 83 / 100 / 153 | — | — |
| the Rig (medium): the figure bare → the Crusader in full kit → the Viking kitted (dual axes, a crutch, a tattoo) | 16.7 → 16.7 → 16.7 (vsync; p90 33 / 33 / 18) | — | — |

The kit's 269 draws over 20 people (13 a man: his merged skinned stuffs, his weapon's, shield's and tools' meshes, and
the shadow pass's) cost ~16 ms a frame from the armoury's camera on the laptop (CPU-bound by draws); since, the far
figures' kit casts no shadow (`kitLadder`): 172 draws for the 20 (8.6 a man), the frame's cost of the kit the same ~16 ms in
the busier run (its frames are vsync and load bound: read the calls). Putting a kit on the Rig's figure: 11–15 ms
(1074 ms the first time a surcoat drapes, 407 ms a cloak). The scene ready in 66–69 s on low and medium, 154 s on high (the
sculpts compiling).

In node (kitbench.mjs, the test's figure): putting a kit on 5–30 ms without cloth over it; a cloak, surcoat or tabard drapes
once per design in 0.4–1.4 s (cached after: the second crusader 14 ms); the pose over the clip 40–130 µs a figure a frame (near
the camera only). The armoury's simulation (simrun.mjs, 70 s): the step's median 0.5–2.8 ms; shields blocked 4 blows, armour
stopped 6–12, 5–9 parries, both raiders threw their axes.

**In the browser** (medium unless said): `?scenario=armoury` ready in 66 s (157 s the first time, the sculpts compiling), no
page errors; the sitters on the figure rung from its camera, the fight behind (armoury-*); the Rig (`?scenario=arena&mode=rig&tab=agent`):
the Crusader picked, his kit section open, the shield's design and colours, a cloak and a nasal helm, the Viking's hand axes
and a paralysed leg with a crutch, a tattoo, freckles and piercings, each on the figure at once and saved to the library
(rig-kit-*); `?scenario=windowEntry` ready, `?scenario=dunes` ready, no page errors.

**Tests**: test/agentKit.test.js (new, 12: the catalogue against the one loadout, the wounds and the missiles; kept compact,
old kits as they were, pictures checked; the weight; armour by layer and blow; the shield by angle and stuff and the block; the
limbs; saved with the agent, in a squad and a scene file; every weapon, shield and tool drawn within its triangles; on the
figure: worn, covered, the ladder, sheathed and drawn, the shield's grip, a dead arm hanging, taken off again, the left hand;
tattoos' boxes and the shader's four; the crowd's silhouette; the Agent tab's section). Green, one file at a time: agentKit (12), agents (3), rigAgents (9), rigOverlay (11: its Agent section now name, kind and notes first, then the voice and the kit; it had not followed the voice), sculptedArchetypes (7), archetypes (3), figureLooks (13), peopleDrawn (8), crowdDraw (6), qualityTiers (15), formations (9), swords (4), closeCombat (10), melee (5), ballistics (9), wounds (4), loadout (12), skills (6), magic (12), zoneMagic (8), acts (5), squadSkills (3), groups (11), groupsStage (5), enemyfigure (1), sceneFiles (12), scenes (6), projects (12), help (8: 59 cards).

**Left**: the hand weapons fight with the sword's two clips (no axe, mace, halberd or crossbow moves of their own: a crossbow
is loosed from the aim clip); the shield's block is a chance, not a body that swings to meet a blow; barefoot and sandals do
not take off a sculpted soldier's boots (the clothes by patterns' own feet do); tattoos project flat at the average man's
spots (a heavy build's skin stands off them; a large one round a thin limb stretches); four scar slots shared with bruises; a
pickaxe or a shovel does not dig yet; a dead arm hangs by its bones (no ragdoll); a cloak's or surcoat's first drape blocks
for up to ~1.4 s (once per design; to prefetch with the scene's figures); the armoury is heavy on the laptop (20 people in
full kit: see the table) and its people are past the detail reach from its camera (the tier's figDetail).

## Phase EW — Settling dust: dust, sand and snow on things, blown off; the altar under the dust

(Branch `dustLayer`; docs/TODO.md "Next" items 44 and 45. The API: [performance-and-rendering.md "Dust, sand and snow settled on things"](../engine/performance-and-rendering.md#dust-sand-and-snow-settled-on-things-plan3-ew).)

On what was there (the dust raised off the ground as a volume, sim/groundDust.js, laid as a mark on the ground's
tiles; the shared snow on the voxels' tops; nothing lying on a floor indoors, an altar, a step): one settled layer,
sim/dustLayer.js, through the shared modules, no parallel system.

- **The layer**: patches over the voxels' tops in an area (the floor, the steps, the dais and an altar's top in one), a
  thickness per cell at the tier's cell (2–8 cm); thicker in a still room and in the corners and along the walls (the
  walls round a cell at its height), thinner under the sky; kinds dust, sand, snow (their bulk, the thickness that hides
  what is under them, the air speed that moves them, how much hangs as a cloud, how far the rest is carried, the rain's
  take, the repose, the melt).
- **What moves it**: air over it faster than its lift speed, at a rate by how much faster (a film always stays): the
  fines lifted into the shared dust volume (`raiseDust`) and as puffs for the shared particles, the rest carried a few
  centimetres down the flow (piling against a step up or a wall, falling off an edge to its foot). The wind and the air
  grid's draughts (sim/wind.js `windAt`; under the sky the weather's at least), a blast (sim/blast.js: its wind by the
  scaled distance), a breath or any jet (`gustDust`: a round jet, 6 r0 / x; the player's ~16 m/s through 1.2 cm lips
  moves dust ~0.7 m off), a foot (sim/groundMarks.js footfall: a print in it, a puff), a hand or a cloth (`wipeDust`:
  the stroke bare, a ridge at its end). Rain washes what is under the sky; snow falls on an open snow patch and melts in
  the warm; a pile steeper than the repose slides. A jet sways the webs in it and thins fresh light snow of the snow
  field.
- **What settles**: a patch's own rate (mm a year), and what the shared dust volume lays where the layer lies
  (`depositLayer`): the cloud blown off the altar settles back on it and round it. The dust volume finds the floor under
  a roof, a vault or the rock over a crypt (it took the column's top: indoors and underground the dust was put "under
  the ground" and dropped).
- **What it hides**: a model's patch can hold things under it (`under`: the share uncovered, an event at half: "A
  treasure map shows under the dust").
- **By level of detail**: close up (the tier's `near`, 2.5–14 m) a patch is a live layer (render/dustLayer.js: strips
  over its tops lifted by the thickness × 3.5, lit by its slope, its opacity by the thickness, one draw a patch, a byte
  a cell uploaded when it changed); far off, and on every surface that faces up outside a patch, the cover is baked into
  the material: a dust/sand/snow mask in the material library's shared patch (render/materials.js `mat`, the option
  `settle`) and the PBR library's (the voxels' surface, the textured meshes), one set of uniforms
  (render/settleCover.js), the nearest four patches' areas taking their own mean cover (none under a live layer).
  A scene that asks has the shared snow's cover on what stands out in it (the voxels keep the snow field's own).
- **The webs** (sim/webs.js, render/webs.js): one torn by a body or a hand loses the half that was pushed; the strands
  left on its anchors hang lower and loose and swing further, drawn 90 s, fading.
- **You** (walk/walk.js): K blows where you look (0.7 s), Shift+K wipes with your hand where you look.
- **The scene** `catacombAltar` (models/dustyAltar.js): a gallery of the catacombs lit by torches into a crypt, three
  steps to a dais, a stone altar, stone candle stands with their candles out, cobwebs in the upper corners, from the
  stands to the back wall, in the corners of the steps and across the gallery's mouth; ~2.4 mm of dust in the crypt
  (0.7 in the gallery), the scene's baked cover 0.78; a treasure map under the dust on the altar (a drawn parchment:
  its coast, hills and woods, a dotted way, a cross, a compass rose). Its showcase card, Help topic and example project.

**Cost** (node, the laptop): a step 0.01–0.6 ms (the settling every 5 s, the reveal; nothing else in still air); a
breath's frame 0.06 ms on lowest to 0.5–1.2 ms on ultra (its cone's cells); the catacomb's two patches 12 000 + 8 700
cells on medium, a step 0.17 ms. 
**In the browser** (headless GPU Chrome on the laptop, medium; `%TEMP%/claude/dustLayer-work/cap.mjs`, `cap2.mjs`,
shots in `shots/`): `?scenario=catacombAltar` ready in 17–51 s, no page errors; the two patches live (77 000
vertices, one draw each), render/dustLayer.js 0.3–0.9 ms of CPU a frame (2 ms the frame a breath's uploads come), a
breath's frame 0.4–1.8 ms, the step 0.07–0.5 ms; the page's frames 535 ms median there (the headless laptop: the
crypt's torches and the media pass, not the layer). The dust on the altar (a-1-dust-on-altar), a breath and its
cloud in the torch's beam (c-2-breath, c-3-cloud-in-beam), nine breaths and the map 47 % shown, the event said
(c-5-map-blown-clear; the hand's strokes: a-5-map-revealed), a web torn by the candle stand (a-6-web-torn), the crypt
from the gallery baked and live (a-7-far-baked, a-8-far-live: the same look, the hand-over unseen).
`?scenario=windowEntry` ready in 23–101 s and `?scenario=dunes` in 36–39 s, no page errors.

**Tests**: test/dustLayer.test.js (new, 15), and groundDust, webs, materials, pbrLook, qualityTiers, renderCore,
windDrift, blastRays, scenes, sceneFiles, projects, help: all pass.

**Left**: patches only over the voxels' tops (a mesh object's own tops, a vehicle, a slope: the baked cover only); no
live snow patch on a mesh (the snow on things is the snow field's on the voxels, baked on meshes); a passing body stirs
it only by its feet; wet dust does not turn to mud; sand patches on a beach's props not placed; the altar not in the
Fantasy world's own catacombs; the map not a thing you can pick up and read.

## Phase EY — Culling: the frustum per pass, empty pools, what the world hides

(Branch `culling`; docs/TODO.md "Next" item 38, the user's question "Are we already using frustum and occlusion
culling?". The API: [performance-and-rendering.md "Culling"](../engine/performance-and-rendering.md#culling-the-frustum-per-pass-empty-pools-and-what-the-world-hides-plan3-ey).)

On what was there (three.js's frustum test per object, switched off by 189 lines in src/, `frustumCulled = false`,
where a shader or the CPU moves what is drawn; no occlusion; render/detailCull.js for the small and far): one
module, render/culling.js, no parallel system.

**Measured first** (the laptop's integrated GPU, headless Chrome on D3D11, 1280 × 720, medium): a frame was
500–1400 draw calls and 0.7–7.7 M triangles over its passes (the eye's, the sun's shadow map, the mirrors), and
in every scene 66–160 visible objects were never culled, ~60 of them pools with nothing in them (brass, tracers,
markers, splashes, a submarine's torpedoes in an armoury): each a program bound and uniforms sent, by every pass.
With figures in the scene the rest were their kit: skinned meshes put on after the figure was made
(92 in the armoury), never culled, drawn by every pass wherever the camera looked.

**The frustum**:

- `cullDynamic`, `cullStatic`, `cullFollow`, `alwaysDrawn` (render/culling.js): an object's own sphere
  (`o.boundingSphere`), right for what moves, so three's test stays on and every pass culls by its own camera
  (out of the eye's view a thing still casts into the sun's map when it stands in the sun's). 39 pools written
  on the CPU moved to `cullDynamic` (blood, brass, the city's people, debris, flares, the lamps' and torches'
  glows, flight trails, floats, flowers, furniture, lasers, litter, markers, puddles, shards, soldiers' tracers,
  spell beams, the terminal's and the trains' instances, tank tracers, hand props …): the sphere round what is
  drawn now, made again only when the buffer was written; empty, or all its instances of no size: no pass draws
  it. 17 declared `alwaysDrawn` with the reason (the sky's dome and moon, the stars, the rain round the camera,
  the sea round the camera, the full-screen passes' quads);
- **never-culled and empty: not drawn** (`skipEmpty`): whatever still switches the test off itself is left out
  of the frame while there is nothing in it, with no bounds needed;
- a figure's kit and the other skinned parts put on him later: culled with him (render/enemies.js
  `cullNewParts`);
- render/detailCull.js reads the object's own sphere where it has one.

**Occlusion**: by the voxel world, on the CPU. The choice, on this GPU: a hierarchical-Z test needs last
frame's depth read back (a stall, or two or three frames late through a buffer) and reprojected, GPU queries
need proxy draws and are a frame or two late as well; both pop at an occluder's edge when the camera moves.
The voxels are the occluders already and are in memory: a few rays a frame per thing through them
(sim/raycast.js `walkCells`) cost 0.1–0.7 ms for 6–82 figures, with no latency: a wall knocked down stops
hiding the same frame. `occludee(group, …)`: figures (render/enemies.js: 1.4 m round the hip bone, grown to
hold a pike or a banner) and vehicles (render/cars.js); `occludeRays` rays to points over the sphere's disc,
other points every frame; only opaque voxels that fill their cell stop a ray, and only with the 3 × 3 round
them on that face opaque too (openings a voxel wider, edges a voxel shorter); hidden after `occludeHold`
frames wholly stopped, shown the frame one ray gets through. A thing wholly outside the eye's frustum is left
out as a group too. **Per camera**: only the eye's draws leave them out (`Scene.onBeforeRender` by the
camera); the shadow pass (wrapped: the hidden switched on again before it, their skeletons updated), the
water's mirror, the reflections and the probe draw them. A hidden figure is posed at the tier's slowest
`animRates` step. The tiers: `occludeRays` 14/12/10/8/8, `occludeHold` 3, `occludeFar` 600–250 m.
`?cull=debug` shows what was culled and why; `?cull=0` is the engine as before.

**Before and after** (medium unless said; the sim run to the same second and frozen, then in one page the
culling on, off (after a warm-up: what was never drawn compiles first), and on again; a frame's draw calls and
triangles over all its passes; the frame's time between two animation frames, and the render's own on the CPU):

| scene (medium) | draw calls | triangles | frame ms | render CPU ms | left out by the eye |
|---|---|---|---|---|---|
| armoury (20 kitted people) | 982 → 600 | 1.72 M → 1.13 M | 75 → 39 | 54 → 32 | 63 empty pools, 2 of 20 people out of view |
| battleFormations (139 men) | 714 → 449 | 1.38 M → 0.77 M | 60 → 29 | 26 → 19 | 65 empty pools, 27 of 82 figures out of view |
| climbGym | 706 → 477 | 1.90 M → 1.34 M | 76 → 39 | 29 → 25 | 65 empty pools, 8 of 24 figures out of view |
| windowEntry (the office block) | 715 → 481 | 0.99 M → 0.70 M | 50 → 23 | 50 → 12 | 67 empty pools, 2 of 6 out of view; behind the block: 6 of 6 hidden |
| dunes | 176 → 125 | 1.09 M → 0.82 M | 61 → 35 | 25 → 11 | 61 empty pools |
| furnishedHouse (an interior) | 281 → 196 | 1.62 M → 1.07 M | 53 → 26 | 26 → 15 | 57 empty pools |
| city | 1438 → 904 | 7.75 M → 5.27 M | 145 → 72 | 49 → 34 | 57 empty pools, the people's instances by their own spheres |
| portCity (the sea's mirror) | 437 → 254 | 3.52 M → 2.15 M | 90 → 47 | 36 → 33 | 74 empty pools |
| fantasy | 636 → 361 | 6.09 M → 3.73 M | 130 → 63 | 85 → 61 | 88 empty pools, 9 of 9 figures out of view |
| suvTrack | 867 → 577 | 0.71 M → 0.49 M | 74 → 38 | 61 → 37 | 65 empty pools |
| windowEntry, high | 742 → 507 | 0.99 M → 0.70 M | 96 → 62 | 44 → 23 | as on medium |
| city, high | 1641 → 1051 | 7.90 M → 5.43 M | 236 → 117 | 212 → 38 | as on medium |

Two loads with `?cull=0` (the engine as before the phase, the same protocol) agree with the "off" column: windowEntry 716 calls, 0.99 M triangles, 45–52 ms a frame, 22–25 ms of render on the CPU; the armoury 983, 1.72 M, 80–90 ms, 73–79 ms. With the sim running and each mode in its own load (the first measurements): the armoury 66 → 46 ms a frame, the battle formations 113 → 83 ms (most of that frame is the simulation of 139 men).

Pixels: the frame with the culling on against the frame with it off differs no more than two frames with it on
the same seconds apart (clouds, water and cloth still move with the sim frozen): the share of the frame's pixels more than 24/255 apart, off against on / on against on: armoury 0.56 % / 0.97 %, battleFormations 0.07 / 0.08, climbGym 1.37 / 1.89, windowEntry 0.05 / 0.04, furnishedHouse 0.08 / 0.06, city 0.16 / 0.09 (0.15 / 0.16 in another run), suvTrack 0.02 / 0.01, portCity 1.81 / 1.76, fantasy 4.50 / 7.08, dunes 19.2 / 4.1 and 10.1 / 17.1 in two runs (the swash runs up and down the sand). The walk round the
office block (`orbit.mjs`: 48 poses at head height, each frame drawn with the occlusion hiding and again with
nothing hidden): up to 6 of 6 men hidden behind the block (10 poses), 267 → 230 calls and 383 k → 210 k
triangles there, 0 pixels of 921 600 different at every one of those poses; 0.1 ms a frame on average.

**Simulation side** (noted, not changed): a hidden figure's cloth and hair (operator/clothFigure.js,
hairGroom.js) and face (faceAnim.js) still step when he is within their reach; the far crowd's instances
(render/crowdFigures.js) are written whether seen or not; a hidden vehicle's wheels, suspension and plume are
still posed; the particle pools' CPU updates do not know the camera. Each could read `userData.occluded` or
the group's `out` flag; none changes what the simulation computes.

**Tests**: test/culling.test.js (new, 9: the pools' spheres and their versions, per-camera culling, the
occluders and their erosion, a window, an edge, the hold and the no-pop rule, the eye's draws only, the tiers'
knobs), and qualityTiers (15), renderCore (17), perfTiers (4), peopleDrawn (8), crowdDraw (6), figureLooks (13),
mirrors (7), waterOptics (10): all pass.

**Left**: ~130 lines still switch the test off themselves (shader-moved meshes: grass, sails, flags, creatures'
skins, webs; the Rig's and the editors' overlays; operator/rig.js was left alone, another branch works in it):
skipped while empty, drawn by every pass otherwise; the world's surface chunks, buildings' props, animals and
the crews of ships are not occludees (a chunk needs a denser test than rays over a sphere, or a depth
pyramid); mesh occluders (a hull, a vehicle) hide nothing; interiors have no cells or portals of their own
(the rays through the walls' voxels do that work for figures); the far crowd is not hidden man by man; the
times above are from a loaded machine and move ±20 % between runs, the calls and triangles do not.

## Phase EX — Cloth cut, torn and drawn aside: curtains, a tent, stalls, banners; the clothes on the one solver

(Branch `clothCut`; docs/TODO.md "Next" item 19. The API: [physics-and-sound.md "Cloth cut, torn and drawn aside"](../engine/physics-and-sound.md#cloth-cut-torn-and-drawn-aside-plan3-ex),
[performance-and-rendering.md "Hanging cloth drawn"](../engine/performance-and-rendering.md#hanging-cloth-drawn-plan3-ex).)

On what EG left (the cloth of the one line simulation, sim/lines.js: parted by bodies, cut along a radius, torn,
off its pegs; only the washing line used it; the clothes on the people and the sails each their own solver):
cloth placed in scenes, used by the fighting and the moving, drawn as cut and torn cloth looks, and the clothes
on the people moved onto the solver. No second system: the nets are sim/lines.js's, drawn by render/ropes.js's
cloth renderer, their tiers in render/quality.js.

- **The solver** (sim/lines.js): capsules (a hand, a forearm, a man's limbs), upright boxes (vehicles; a
  cloth's own still boxes: a tarpaulin's load), snags (a point brushing past one fast is caught, nicked, and
  rips from there when pulled), tethers, a cloth of any mesh (`makeMeshCloth`), a blade's stroke as the surface
  its edge sweeps (`sweepCut`, `strokeThroughLines`: a slit, not a swath), a round's hole kept in the cloth's
  grid (it weakens the threads round it instead of taking the cell), why each constraint went (`N.why`), a
  curtain's rings running along its rail (`slideRings`: drawn aside it stays gathered). A cloth hauled between
  two holds gives at its weakest (`tearBetween`: the hand's grip, the ring or stake, or the cloth: a rip opened
  at the hold across the pull): the solver's own reading of a thread's load is the load that moves its points,
  and a banner hauled to twice its length never ripped. A jolt of one step neither rips cloth nor unpins it (its
  load over two steps does); a cloth just hung settles before anything can rip. A hung cloth's ground is what
  lies under its hem (it lay on its own rail's coarse voxels). Under the sky a cloth feels the weather's wind
  at least (the air grid's was slack near the ground: banners and the flag hung limp), a weave lets a share of
  it through (`porous`), and the push on its face never more than brings it to the air's own speed (light
  cloth in a gale blew up).
- **By distance and budget** (render/quality.js `hangCloth`; `lines`: EG's tiers moved into the one table):
  simulated within `sim` m while the tier's `points` last, swaying past that (not stepped: the renderer moves it
  by the wind), still past `sway` m; taut cloth only while stirred; the solver's small steps and the cloth's
  steps a second a tier; nets that waited out a step's `ms` come forward by their wait; somebody at a cloth
  that only sways has it simulated while there is room.
- **Placed in scenes** (models/clothWorks.js, the editor's "Cloth & canvas"; sim/hangingCloth.js): `curtain` (a
  pair, one, strips, beads: cloth, colour, pattern, fullness in pleats, on posts or a rail alone, what a ring
  holds), `tent` (a ridge tent: one sheet over the ridge pole, staked and guyed with cords of the line
  simulation; a gable; two door flaps), `marketStall` (a striped awning and valance, a cloth across its back, its
  counter and goods, a nail in a post that catches), `banner` (six devices, three feet), `flag` (six designs),
  `tarpaulin` (lashed over crates), `clothWalker`. A cloth says how it is cut and hung: its rows along a profile,
  an outline, pleats between rings, a rail, strips, stakes and lacing with their strengths, slack, what it lies
  over, whether it is a wall.
- **Drawn** (render/hangingCloth.js): what a cut or a tear left of each cell (a slit's two halves, each hanging
  from its side: no width until it is pulled open; corners, flaps), a cut's edge clean and a tear's ragged, loose
  threads close up, a round's holes, looks (a weave with its relief, stripes, a banner's device, a flag's design,
  clear PVC strips, beads), rings and stakes; simulated, swaying or still by distance; nothing uploaded while it
  rests; bounds from the net's box.
- **The fighting** (sim/clothCut.js `bladeStroke`): the sword's cut and thrust (sim/simulation.js slash), the
  knife's stab (the soldiers', the fight pairs', yours), a shard: the swept edge through whatever cloth hangs in
  its way, and through the clothes of the man it lands on.
- **The moving** (`clothAhead`, asked by ai/squad.js, ai/enemies.js and the walkers): at a walk a man's left
  hand takes the curtain where it meets it and carries it aside (the clip `curtainAside`); at a run he barges
  through; a tent's wall he slits from head height to the ground with his blade, standing (`clothSlash`), and
  steps through the slit; without a blade he shoulders it. You: your hand at a walk, your blade with G (a slit
  down from where you look), your bare hands with G (`tugCloth`: off its rings, or ripped); a scene may start
  you with a knife (`walkStart.knife`). A car is a box the cloth is carried by and lies over, its mirrors snags.
- **Walked through**: a hung cloth's own voxels (hidden, a fraction of a millimetre, there for its fire) were a
  wall to the guards, the squads, the navigation and your walk since EG (the wash too); sim/ground.js `plantAt`
  has them pushed aside like leaves.
- **The clothes on the people** (sim/clothDrape.js `LiveCloth`): a net of the solver (its own PBD loop gone):
  the drape's live vertices and the held ones their edges reach, the held ones and the tethers set from the skin
  each step, his limbs the solver's capsules, the cloth from `CLOTHS`. Its look kept: a cloak in still air
  hangs 0.31 m off its bind place (0.33 before), blown back 0.14 m at 4 m/s and 0.27 m at 12 m/s (0.20 and
  0.30 before); a skirt holds its length better (it sagged 0.25 m on its tethers, 0.12 now); a step of a 1274
  vertex cloak 1.2–2.0 ms (1.1–1.7 before, the machine shared). A blade that lands on a man cuts what he wears
  (operator/clothFigure.js `applyClothCuts`): the garments by patterns and the draped pieces of PLAN3 EV's kit
  (a cloak, a mantle, a tabard): the triangles the stroke passed through gone at every level of detail, the
  live net's edges parted.
- **The scene** `clothMarket`: a market street and a camp on a windy evening: three stalls, a pair of curtains
  across the street, a strip curtain and a bead curtain, a ridge tent, three banners, a flag, a tarpaulin, the
  washing line; four men on their rounds (through the curtains, the wash, the beads and the strips, and one
  cutting his way through the tent), two sparring with a knife. 24 cloths, 10 200 points. Its showcase card,
  Help topic and example project.
- Found on the way: test/clothInspect.test.js failed since EG (the wash's mesh, hidden once the line simulation
  draws it, was skipped by the pick): it is what a click finds again.

**The sails** (ship/sails.js) are not moved: left as their own solver, with what moving them takes. A sail is an
8 × 8 grid in the ship's frame, 10 passes a 1/30 s sub-step, its edges pinned by kind (the head along its
yard, a luff along its stay, the gaff), each clew within its sheet's eased length of where the sheet leads
(`tether`), cut fuller than its edges (`fullness`), and loaded by its own law (`loadPanels`: the apparent wind
on each panel, Cn(α) rising to 1.3–1.45, a luffing sail's flutter), which is also the force and moment on the
ship and the loads on her rigging; `press` 0.4 of it shapes the cloth. On sim/lines.js that is: `makeCloth` 8 × 8
with rest lengths × (1 + fullness) and a canvas of 2 kg/m² (`SAIL.canvas`), the pinned edges as function pins
in her frame, the clews with `N.tether` / `N.home` (there since EX), gravity given in her frame (`env.g` is a
number: a vector is needed for a heeled ship), and **a per-point outer force** (`N.force`, to add to the
solver's predict step: not there yet) fed from `loadPanels` × `press` in place of the solver's own drag;
`stepCloth` and `relax` then go, `measure`, `finish`, `flatSail` and the rig stay. The risk is in the
numbers the frigate's tests hold (test/frigateSails.test.js and the ones on her speed and heel: the belly's
depth, the centre of effort, the luffing flutter): the solver's cloth holds its length harder than ten passes
did, so the belly comes from the fullness alone and must be matched again. Then a blade or a round through a
sail is `strokeThroughLines` / `roundThroughLines` in her frame.

**Cost** (node; the laptop, shared with other agents' work: about twice what it does alone). The showcase `clothMarket` (24 cloths, 10 967 points, from its camera; test/clothCut.test.js prints it): the lines' step 3.5 ms on ultra (12 cloths simulated), 1.3 ms on medium (7 simulated, 17 swaying), 0.65 ms on lowest (3 simulated, 20 swaying, 1 still); all of it simulated for its first 1.5 s while it settles. A curtain of 416 points in a 3.6 m/s wind on its own: 0.5 ms a step at 2 small steps, 0.7 at 3, 1.0 at 4 (1.2–2.4 µs a point); in a world (the ground under it, the air's heat, the wind's field) about 2.5 µs a point at 3. EG's rope and garment (test/lines.test.js "cost") step no slower than before: 0.37 and 0.28 ms against 0.39–0.44 and 0.32–0.34 (that test's 1.5 ms bound fails when the machine is busy with other work; it passes alone).

**In the browser** (headless GPU Chrome on the laptop; `%TEMP%/claude/clothCut-work/cap2.mjs`, `loadcheck.mjs`, shots in
`shots/`; four runs of the showcase, what each showed fixed before the next): `?scenario=clothMarket` ready in 39–56 s
(166 s the first, cold), no page errors. On high from the scene's camera (24 cloths, 18 000 triangles): 9 cloths
simulated (3 600 points), 15 swaying; the lines' step 2.5–3.0 ms (2.6–2.8 steps a frame at the page's 75–90 ms frames
there: the headless laptop, the scene's people and shadows), render/hangingCloth.js 1.4–2.0 ms of CPU a frame (11–17
sheets uploaded, their normals). From 60 m (all swaying) 1.0 ms a step and 1.0 ms a frame; from 190 m (all still)
0.13 ms and 0.4 ms (nothing uploaded). By tier from the scene's camera: ultra 4.1 ms a step and 1.7 ms a frame (10
simulated, 4 900 points); medium 2.2 ms and 1.5 ms (3 simulated, 21 swaying); lowest 0.55 ms and 0.7 ms (1 simulated,
19 swaying, 4 still; the page's frame 31 ms). The first run's 4.5–8 ms a step on high (and the step's time overrun
by the cloths a man stood by) is what the tier's rate, the stricter share of the step's time and the bounded touch
were for. The shots: the market (market-overview, market-lowest), a banner and the flag in the breeze and at 8 m/s
(banner-wind, banner-wind-strong, flag-wind, flag-wind-strong: limp in the first run, the air grid's wind being slack
there), a man's left hand drawing the street's curtain aside and the curtain left gathered on its rail
(curtain-drawing, curtain-parted, curtain-left-gathered: drawn 1.00), the soldier slitting the tent's gable with his
knife and the slit after (tent-cutting, tent-cut-through, tent-slit-after, tent-slit-close: 33 threads), a silk banner
hauled till it rips and its ragged edge with its loose threads (tear-pulling, frayed-tear, frayed-tear-close,
frayed-tear-still: 43 threads torn, 136 loose threads drawn; it stretched to twice its length and never ripped until
`tearBetween`), a round's hole (round-holes: seven in the first run's), near, far and very far (lod-near, lod-far,
lod-very-far). `?scenario=windowEntry` ready in 24–42 s and `?scenario=dunes` in 27–56 s, no page errors.

**Tests**: test/clothCut.test.js (new, 10): a stroke is a slit of no width that pulls open; a round's hole; capsules
and a curtain's rings; a vehicle's box and a snag; the levels of detail and the budget; every model hung as cut
with nothing ripping in a wind; a man drawing a curtain aside, cutting through a tent, shouldering a wall; a
sword through a banner and the stroke in the struck man's own frame, a pull that takes a curtain off its rings;
a cloak as a net of the solver, cut; the showcase and its cost a tier. Run one file at a time on the final code: clothCut 10, lines 9, ropes 8, laundry 1, clothInspect 2 (one failed since EG), clothFigure 8, clothPattern 8, undergrowth 6, melee 5, closeCombat 10, swords 4, agentKit 12, figureLooks 13, qualityTiers 15, help 8, scenes 6: all pass; on the code before the last browser fixes also sceneFiles 12, projects 12, squad 11, frigateSails 11, animations 2, rigParts 6, enemyfigure 1 (`node scripts/scenes.mjs check` passes on the final code).

**Left**: the sails (above). A garment ripped by a pull or a snag (cut only; nothing sets a worn cloth's
strength); a piece cut right off a garment falling (it stays within its tether); the first-person arm drawing a
curtain (the hand works, no arm is drawn); the fists and kicks on cloth, arrows and thrown blades through it
(rounds hole it); a tree's branches as snags (the solver takes any snag: no tree model gives them); dogs and
animals drawing nothing aside; a car's driver not slowing for cloth; rain wetting hanging cloth
(`N.wetNow` is there, nothing sets it); the cloth without voxels of its own (the tent, the awning, the flag, the
tarpaulin, strips, beads) does not burn; a far curtain is not drawn coarser (its sheet is the grid at every
distance: only its motion is cheaper); the bead curtain's strands draw no thread between the beads.

## Phase EZ — The cenote: a sinkhole on the island, the sea's water in it, a flooded passage to the sea

(Branch `cenote`; docs/TODO.md "Next" item 48. The API: [weather-sky-water.md "A cenote"](../engine/weather-sky-water.md#a-cenote-modelscenotejs-simcenotejs-plan3-ez).)

On what was there (the island's height field, a thin shell of voxels; the sea as the one water body standing
over any bed lower than its level; the shared plunge, splash, wave field, bubbles; the weather zones' fog in the
one media pass; the eaves' drips; the acts' actors; the sea life), a cenote added to the `island` model
(`cenote: true`), through those modules, no water, weather or people of its own.

- **The place** (models/cenote.js, called by models/island.js as the waterfall is): a table of bare limestone
  (`bedrock`), a shaft 7 m across at the rim that widens under a lip of rock (a bell: the rim overhangs the
  pool, what drips off it falls free), its floor 4.5 m under the sea's level; a stair cut in the rock opposite
  the passage, a voxel a step, from the table down into the water; a passage 3 m wide from the pool's wall, its
  roof 1 m under the sea's level, with a dog-leg (no straight line through it), out under the land to where the
  island's flank goes under the sea, then an open gully in the sea bed to the edge. The rock round the shaft and
  over the passage is solid down to the base (the island is a thin shell elsewhere); the shaft and the passage
  are carved (`custom` carve primitives, rough by a noise). Its record goes into `world.cenotes`
  (models/voxelizer.js).
- **One water**: nothing of the pool is voxels. It is the sea (sim/waterBody.js `waterAt`: kind `sea`, the
  sea's level, the tide's), so the ocean's own surface draws it (render/ocean.js, with a still region:
  `uStill`, a third of the swell, no swash up its walls) and its depth map colours it. Under the land the
  column from above finds rock: `waterAt` with `from` (a man's height: ai/enemies.js) says the sea there
  as it always did; `floodedAt(w, x, z)` (new, sim/waterBody.js) gives the flooded cave's column (its top the
  roof) for the fish (sim/seaLife.js `waterColumn`) and the diver.
- **The weather in it** (sim/cenote.js `stepCenotes`, 10 times a second): the rain on the table within 2.5 m
  of the rim is taken up while the table has room (6 mm), the rest runs to the shaft and pours over the lip at
  its 8 low places (`wx.streams`, l/s each); what the table holds drips out over ~4 minutes from the tips of
  the roots and vines (`w.drips`: drawn by the weather's drips, render/rain.js, as the eaves' melt water is);
  each drop and each pour's foot presses a ring into the one wave field (`pressCavity`, 8 a second at most);
  the walls wet in a shower and dry slowly in the shaft's damp; the mist is a weather zone of its own
  (sim/weatherZones.js) whose fog follows the air's humidity, the wet rock in the sun, the morning's cool and
  the rain.
- **The sun** (`sunInCenote`, by sim/clock.js `timeOf`): the opening's disc carried along the sun's rays
  onto the water and, bent by Snell's law, onto the floor; the share of it that reaches the water is 1 at noon
  (87° up at 20.6° N in June), falls through the morning and is 0 at dusk. Drawn three ways from the same
  geometry: the mist's shafts in the one media pass (render/media.js: a zone with `open` is lit by the sun
  only where its ray comes down through the opening, and by the shadow map where the tier has one; the same
  under the water, fainter); the sun's patch and the caustics gathered in it on the pool's floor
  (render/waterSurface.js `addUnderwater`: `uwCenLit`); the passage dark between its ends (the sky's light
  on its rock cut by the distance to the nearer end; a torch's is not).
- **The jump and the dive** (sim/cenote.js `jumpIn`, `caveDive`: two acts of sim/acts.js, the `actor`
  model's `jumpIn` and `caveDive`): a man runs to the rim and leaps; over the water it is the shared plunge
  (`startPlunge`: he meets the water at ~8.5 m/s, the splash and crown, the cavity and its rings, his air in
  bubbles; stepped with the flung men's), then he swims to the stair and climbs out. A diver in a scuba set
  goes down the stair, under, and along the passage's middle line to the sea and back; his breath is the
  shared `breathOut`, its bubbles gathering on the roof while he is under rock. The player: walking off the
  rim is the walk's own plunge; already under and swimming he swims on in under the passage's roof, his head
  kept below it (walk/walk.js: `water.roof`); before, water full to a ceiling was walked along its floor.
- **Finding the way**: sim/nav.js `pathTo` for a man finds the way from the pool along the passage's floor to
  the sea (410 nodes, ~40 ms) and down the stair; no change to the navigation.
- **Fish**: the island brings three small schools with the cenote (damselfish in the pool and in the passage,
  snappers off the exit; a school's `roam`, new, keeps it to a small water).
- **Drawn** (render/cenote.js): the roots and vines as one mesh (2 376 triangles at its fullest, bounds of
  its own: `cullStatic`), the pours as one more (two crossed ribbons a pour, hidden while nothing runs). No
  `frustumCulled = false`.

**By tier** (render/quality.js `cenote`, in the one table: ultra 3, high 3, medium 2, low 1, lowest 0):

| `cenote` | what hangs | pours | drops in the air | the mist's shafts |
|---|---|---|---|---|
| 0 | 4 in 10 (roots first) | none | none | by the opening's geometry, at the tier's `fogSteps` |
| 1 | 6 in 10 | 3 | 80 | the same (no shadow map on low) |
| 2 | all | 6 | 200 | + the shadow map (the trees' and the vines' shade in them) |
| 3 | all | 8 | 400 | the same, at ultra's `mediaSteps` |

**Cost**: the simulation's step for one cenote 16 µs (10 a second; node, this machine); a frame: one
draw for what hangs, one more while it rains, three uniforms; the shafts are the media pass's march over the
zone's span (a cylinder 10.6 m across), no pass of their own; the caustics and the passage's dark are a
few instructions in the floors' shader, in the cenote's region only. Measured in headless Chrome on the laptop at medium, in the same sessions (a loaded machine: ±20 %): the cenote 54–67 ms a frame dry (one draw of its own, 2 376 triangles), 64.5 ms in a 28 mm/h shower (two draws, 6 pours); dunes 48 ms and windowEntry 53 ms for comparison.

**Checked**: test/cenote.test.js (9: the sinkhole and the pool as the sea's water; the passage flooded, under
rock, joined at both ends, no line of sight through; a man's path through it and down the stair; the sun on
the pool at noon and not at dusk, weaker under cloud; rain's pours, the drips after it, the rings, the mist;
the roots and vines; the jump's splash, cavity and bubbles and the way out; the diver there and back with
fish in the passage; the bounds and the tiers). In the browser (medium): `?scenario=cenote`, `?scenario=windowEntry` and `?scenario=dunes` load with no page errors (the world built, `fire.sceneReady()` ready); shots in %TEMP%/claude/cenote-work/shots/: d-rim.png (from the rim), d-beams.png and d-down.png (the shafts in the mist, the sun's patch on the pool's floor), d-rain.png and d-rain-rim.png (the pours over the lip, the wet walls), d-jump-air.png, d-splash.png, d-splash2.png (the jump), d-passage-to-sea.png and d-passage-to-pool.png (under water in the passage, the light at its end, the fish), d-exit.png and d-exit-above.png (the exit to the sea).

**Left**: the squad AI does not choose the passage by itself (a soldier's planner keeps out of deep water on a
routine move; the diver is an actor on the passage's line, and `pathTo` finds the way for whoever asks); the
swimmer in a squad still moves along the surface line over rock (ai/squad.js `swimMove` has no test for the
rock over a flooded cave); one cenote's sun and passage in the floors' shader (a second one in a scene would be
drawn without its patch and its dark); the water running down the wall itself is the pours over the lip and the
wet look, not a film that flows down the rock's own shape; no drip sound of its own; the passage's dark is by
the distance to its ends, not light traced through the water; the island of the big worlds (the carrier's, the
Fantasy world's) has no cenote yet (the scene is its own: `?scenario=cenote`).

## Phase FA — The dragon breaks walls: a charge, a tail sweep, its fire

(Branch `dragonWalls`; docs/TODO.md "Next" item 28, the user's words "dragon body/tail/fire breath knock walls".
The API: [walk-through-and-creatures.md "It breaks walls"](../engine/walk-through-and-creatures.md#it-breaks-walls-plan3-fa).)

On what was there (the dragon stamped and landed with sim/crush.js `crush`, a radius and a toughness of its
own; a wall in its way it climbed or flew over; its fire lit what burns): the dragon breaks walls by the shared
physics, with no breaking code of its own. One new module, ai/dragonWalls.js, that turns what the dragon does
into an energy and hands it to `ramStructure`, `fling`, the load check and the fire simulation.

- **Its body, a charge**: it runs at the wall (6 √k m/s² to 9 √k m/s, its head down) and gives it its share
  (`RAM_SHARE.dragon` 0.55) of ½ m v² over its chest's face: one `ramStructure`, as a vehicle's. A 9 m dragon
  (3 t, 121 kJ) breaks eight bricks out of a garden wall and is stopped; the 14 m one (11 t, ~700 kJ) goes
  through it, and takes 25 voxels (0.35 m) a blow out of a metre of ashlar its fire had cracked, which holds (two blows in the showcase: a deep breach, not a way through). Through, it goes on
  slower; stopped, it stands dazed up to 1.6 s. It is hurt by what its own body took (1400 k³ J a health
  point: 33–61 of the big one's 3200 a charge), and under half its health it does not ram.
- **Its body, a fall or a landing**: `slam`, the same call pushed straight down (`ramStructure` takes a
  vertical push now: the patch lies flat, what breaks is knocked down and in), from `land()` and `fall()`.
- **Its tail**: it walks up, backs out along the line it came in on until its trunk points away and its
  raised tail has a clear line to the place, winds up and whips through (pose(): `d.tailSwing`,
  `d.tailStraight`, `d.tailLift`). The stroke's ½ I ω² (82 kJ at 9 m, 480 kJ at 14 m) is spent where its
  parts meet what is built (a `ramStructure` each along the way they move) and on the men in its way, struck
  (sim/impact.js) and flung (sim/flung.js `fling`, cause `tail`); it slows by what it spends and stops on
  what it cannot break. In the showcase: 12–19 voxels of merlons and wall top a stroke, the three lookouts
  flung off the wall-walk.
- **Its fire**: on masonry the jet cracks the face (`heatWall`: `w.crack` up to 0.85, less from the middle;
  spall flakes, their dust and sound): it takes that much less to break and bears that much less. On timber
  the fire simulation burns it; the place is watched while it burns (`stepBurns`) and sim/collapse.js now
  counts char: a charred voxel bears and spans less (`COLLAPSE.char` 0.9), so burnt boards, rafters and a
  beam's far end come down by the load check before they are ash.
- **What falls**: the rigid debris and flying voxels `ramStructure` always threw, its dust in the shared dust
  volume, the masonry over a breach by the load check, the thud and shockwave from sim/impact.js. Capped by
  the tier: render/quality.js `debris` (`chunks` rigid lumps at once: 120, 90, 60, 36, 20; `perRam` voxels a
  blow: 320, 240, 160, 100, 60), for every ram (cars and tanks too; high is what it was). The cap is now kept
  inside one blow as well (a blow of 100 lumps went over it).
- **Its choice**: hunting on the ground, blocked or its prey near and out of reach, `planBreach`: prey up on
  a wall its tail reaches: a sweep; a wall between them: timber: its fire; masonry a charge would open: a
  charge; stouter: its fire first, then the charge. Attacking a castle, its route says what to do where:
  `charge`, `sweep`, `burn` (`high`, `long`) at a waypoint; until its last order of the round is done it does
  not turn aside for prey out of its reach. *At the start: route* sends it off at once.
- **The castle** (models/castle.js): its curtain walls' stone can be left unfixed (a breach then comes down by
  its load; towers, gatehouse and keep stay fixed); a timber hoarding on the south wall (put-logs, posts, a
  plate, rafters, an inch of boards, shingles).
- **The showcase** `?scenario=dragonSiege` (*Dragon at the walls*, card and Help topic, the example project):
  the sweep at the lookouts, the fire on the curtain wall, the run-up and two charges, the fire on the hoarding at two places.
- **Culling**: no new meshes (the dragon's own, posed; the hoarding is voxels).

**Costs** (the laptop's integrated GPU, headless Chrome on D3D11, 1280 × 720, medium only; the scene: 0.94 M
cells at 0.35 m; three runs, the machine shared with another agent): the frame 52–63 ms with nothing
happening (the scene's own), 80–86 ms in the seconds after the charge; the simulation's step 8–12 ms mean
before, 15–18 ms in the five seconds after a charge while the debris flies and the load checks run (a single
step up to 120–290 ms when a breach's masonry comes down: the load check's window). The other tiers were not
measured in the browser: what the tier changes is the count (rigid lumps at once, voxels a blow); 11 lumps at
most were aloft at medium (its cap 60). The fire's time lapse (the simulation stepped in half seconds):
80–160 ms a step.

**Browser** (`?scenario=dragonSiege`, medium, the scene held until ready): the sweep at 20 s (17 voxels of
merlons and wall top, the three lookouts flung), the fire on the wall, a charge at 61 s (25 voxels out, the
wall held, the dragon dazed and 49 health down); the hoarding set alight; stepped on, its roof and front came
down burning at the wall's foot twelve minutes after (a look then found the charred timber lying on the
ground hanging, and it fell where it lay at every look, the step at 160 ms: what lies on the ground is held
now, sim/collapse.js). In the last run the second charge met the first one's rubble 3.5 m before the wall,
broke one voxel of it and counted itself through: a charge that breaks through something short of its wall
with most of its energy left now runs on at the wall (in node the second charge takes another 25 voxels out;
not seen again in the browser). The smoke of the fire on the wall hid the charge from the camera beside it;
the breach shows in the wide view after. ?scenario=windowEntry and ?scenario=dunes load (the world built,
sceneReady, no page errors).

**Tests**: test/dragonWalls.test.js (new, 9): a ram pushed down; a charge through a garden wall and stopped by
a stout one (energy, hurt, dazed); the tail's stroke on a pier and the man beside it; the fire's cracks, their
limit, the mark; charred timber's far ends coming down; the plan by what the wall is; a landing against a
fall; the debris tiers; the castle unfixed standing as built and its breach coming down. One file at a time:
dragonWalls 9, dragon 13, dragonair 9, dragonevade 4, destruction 8 (its meteor's wall-clock bound fails while
another run loads the machine), flungBody 8, dustLayer 15, groundDust 10, culling 9, castleCourt 8, help 8,
qualityTiers 15, sceneFiles 12, projects 12, scenes 6, animals 17, fireFx 11, blastRays 5, officeMovie 8.

**Left**: a metre of ashlar is not broken through by two charges of the largest dragon (a breach a voxel or two deep: thinner walls and brick it goes through); timber burns at its real pace (the hoarding came down twelve minutes after it was lit): its fall
is a matter of raising the time scale, not of the first minute; the dragon charges from where it stands (the
route gives it a run-up with a waypoint behind it; hunting, it does not back off first); the tail's stroke is
level or raised, never a blow down on a roof; its first try at a stance often fails and it comes round again
(ten seconds); it walks over the rubble it made rather than shoving it; a timber wall is burnt, never rammed;
the cracks its fire leaves are not drawn on the stone; the castle's towers and gatehouse stay fixed (their
vaults are not voxels, the load check would bring their flat ceilings down); the stamp still breaks by
`crush` (its own radius and toughness), beside the new `slam`.

## Phase FB — Martial arts in the skill tree; the parkour wall moves

(Branch `moves`; docs/TODO.md "Next" items 34 and 46. The API: [people-and-ai.md "The martial arts"](../engine/people-and-ai.md#the-martial-arts-tricking-capoeira-kung-fu-aimartialartsjs-plan3-fb) and ["Parkour wall moves"](../engine/people-and-ai.md#parkour-wall-moves-wall-run-wall-flip-tic-tac-cat-leap-aiwallmovesjs-plan3-fb).)

On what was there, and through it (no second system: the engine audit): the one close-combat table of PLAN3 ES
(ai/closeCombat.js `CLOSE`, its odds, counters and landing, sim/closeCombat.js `landClose`, sim/flung.js, the anatomy),
the skill tree, ai/parkour.js's probes and curve, the fight pairs.

- **Item 34, the martial arts** (ai/martialArts.js `MARTIAL`, spread into `CLOSE`): tricking (tornado kick, 540,
  butterfly kick, 360 hook), capoeira (ginga, aú, esquiva, martelo, armada, meia lua de compasso, rasteira), kung fu
  (horse stance, palm strike, chain punches, side kick, crescent kick, the low spinning sweep, the deflecting block).
  Their nodes: kung-fu `horseStance`, `palmStrikes`, `kungfuBlocks`, `kungfuKicks`, `kungfuSweeps`, `tricking`
  (tier 4); a new discipline `capoeira` (`ginga`, `esquiva`, `au`, `capoeiraKicks`, `rasteira`, `compasso`).
- **Balance and contact**: a spinning kick in the air is the hardest blow (the 540: 22, a roundhouse 14) and for its
  `air` window he stands on nothing (`STANCE.air`: `comOf` / `balanceAgainst`); anything that lands on him then
  puts him down (`midMove`), a sweep is all but sure (0.95), and a miss leaves him open (`res.whiff`) or, short of
  skill, on the floor as a body. The meia lua on its hands is a tripod (`STANCE.low`), the horse stance the widest base
  (a sweep's odds by the base). The esquiva and the tan sao are counters (`COUNTERS_OF`: a move may have several, the
  first a man has learnt goes up), the aú takes him off the line (`evading`, `stepSlide`). A blow lands through
  `landClose`: the foot's speed into the part (`v`: the anatomy's `flungHit`), the man dropped flung as a body.
- **The AI** (`pickMartial` from `pickClose`, so ai/soldier.js handFight and the fight pairs alike): only a man with a
  tree of his own that has the nodes (a soldier with none boxes as before, the same rolls of the dice); the sweep at a
  man mid-kick, the big kicks at a dazed one, the palm through a guard, chain punches close in, a spinning kick cold
  the oftener the poorer his judgement. **You**: Alt+G / Alt+V (Shift too: tricking) / Alt+B (walk/walk.js
  `martialMove`; the labels in ui/settings.js); V and G as counters go under a kick and turn a punch.
- **Item 46, the wall moves** (ai/wallMoves.js): the wall run, the wall flip, the tic-tac, the cat leap. The grip of a
  wall by its material and wet (`GRIP`, `gripOf`; sim/wallMoves.js `wallGrip`: the voxel's material, its moisture, the
  rain); the foot's push (`footPush`: μ × the impulse into the wall, capped by a leg's 3.4 m/s); the run's length from
  the share of his weight the wall carries each step (`planWallRun`: 4.6 m in four steps at 5 m/s on brick, 0.5 m on
  wet steel); the tic-tac's reach (the jump climb's 2.3 m + 0.9·v²/2g), the cat leap's range (the jump's flight to
  where the hands meet the edge). `planWall` finds the move in the voxels (a wall beside him, a gap, a ledge, a wall
  ahead) and gives its geometry, time and odds (level, the physics' margin, the grip); `startWall` / `stepWall` carry
  him along `wallRoot`; a move that fails ends where the foot slips and he falls as a body (`failWall` →
  sim/flung.js). Nodes in the parkour tree: `wallRun` (was there, unused), `wallFlip`, `ticTac`, `catLeap`.
- **Runners and you**: models/wallRunner.js (his move, experience, heading, speed, the wall hosed down), stepped by
  sim/wallMoves.js `stepWallRunners`: the run-up, the plan each step, the move tried or (poor odds, good judgement)
  declined, the way back round with ai/parkour.js's drops and mantle. You: Space at a run (walk/walk.js `wallStart`).
- **Clips** (operator/rig.js, their own sections after the ES clips; the Animations panel's "Martial arts" and "Wall
  moves" groups): 18 for the arts (two loop: `ginga`, `horseStance`), `wallRun` / `wallRunR`, `wallFlip`,
  `ticTac`, `catLeap`. The wall clips are the body round a root the move carries, played over the move's own time.
- **The showcases** `martialYard` (four pairs: tricker and boxer, two capoeiristas, two kung fu men, capoeira against
  kung fu) and `wallCourse` (five lanes: a wall run over a gap, the same on wet steel where the recruit falls, a cat
  leap, a tic-tac, a wall flip), their cards, Help topics and example projects (64 cards). The wall model has steel
  and wood beside brick and concrete.

**Culling** (PLAN3 EY): no new meshes: the fighters and runners are the people's figures (their ladder and their
frustum tests as before), the walls the world's voxels.

**Costs** (node, this machine, per simulation step): the whole step of the martial yard 7.226 ms with its four pairs and 6.271 ms with no people in it (the fight yard of ES, five pairs: 11.992 against 10.566); the parkour course 12.254 ms with its five runners, 12.712 without: the difference is inside the run-to-run spread (some 0.5 ms; medians of three runs of 900 steps at the tests' 0.2 s step). Measured alone: a pick of a move (`pickClose` for a capoeirista) 1.344 µs; a runner's plan of what is ahead (`planWall`: a wall beside him, the gap, the ledge) 0.059 ms, each step of his run-up only. A scene with no fight pair and no runner: one cached flag tested in `stepWallMoves`; a man with no arts in his tree costs `pickClose` nothing (`artNodes` null before any roll).

**Checks**: test/moves.test.js (11: the tree, the clips and the panel; the air window, the tripod and the horse
stance; the miss and the fall, the sweep by balance; the esquiva, the tan sao, the catch, the aú; the AI's choice and
the unchanged soldier; in the world the 540 through the anatomy; the yard; the grip and the push; the plan by skill,
speed, height and grip; the path and the failed move; the course: every move done, the wet wall's falls, each runner
back on his mark); the related suites (closeCombat, melee, throws, takedown, skills, parkour, animations, flungBody,
wounds, scenes, sceneFiles, projects, help, officeMovie); `node scripts/scenes.mjs check`; the browser (headless
Chrome, the GPU, medium quality, no page errors): `?scenario=martialYard` ready in 28–48 s (141 s the first, cold),
`?scenario=wallCourse` in 29–43 s (201 s once, the machine busy), `?scenario=windowEntry` in 158 s, `?scenario=dunes`
in 67 s; pictures at the frame itself (the page's frames stopped, so the clip and the sim are in step): the 540 in the
air, the meia lua on its hands, a palm strike landing, the wall run over the gap, the wall flip upside down, the cat
leap's hang, the tic-tac's, the recruit falling off the wet steel wall.

**Left**: the arts' clips are keyed by hand (no foot planted by IK through a spin, no second man's `_d` clip of
their own: the man hit plays the reactions there were); a chain's blows land as one result; the aú moves only a fight
pair's man and you (a soldier of a squad plays it where he stands); your own moves are the arm's swing in first
person (your aú a roll); no capoeira music, no forms (taolu) as a solo sequence. The wall moves are not links of the
squads' route grid (ai/squad.js: only a course's runners and you do them); the wall run goes straight along a straight
wall (no corner, no run up and over); the cat leap's hands and feet are posed, not solved onto the edge; the flip's
half turn is the path's, the clip's turn its own; a wall is wet by the rain, its own moisture or the runner's
`wet`, not by a hose's water running down it.

## Phase FC — Insects: bees from the hive to the flowers, flies round the herds, the dung and the dead

(Branch `insects`; docs/TODO.md "Next" item 27, the user's words "bees/flies". The API:
[walk-through-and-creatures.md "Bees and flies"](../engine/walk-through-and-creatures.md#bees-and-flies-plan3-fc).)

There were no insects (the flowers, the herds and the dead were there: render/flowers.js, the wildflowers of
sim/groundCover.js, sim/herds.js, the dead animals and men). One simulation module, sim/insects.js, one
renderer, render/insects.js, one sound module, audio/insectSounds.js, and two props.

- **The props**: models/villageProp.js `hive` (one to three straw skeps on a plank bench, coiled straw rope
  bound with bramble, an entrance at each one's foot to +z; voxels of straw that burn) and `dung` (a wet heap,
  lumps and old straw); drawn by render/villageProps.js. An `animal` takes `dead: true` (a carcass on its side).
- **Bees**: a colony at each skep's entrance (40 foragers at most), or without a hive a bumblebee nest at the
  edge of each of the three biggest patches of flowers (6). They go out one after another to the flowers within
  40 m (`world.flowers` on a 4 m grid, a burnt or badly wilted one passed over), cruise a little over the way
  with a weave, feed on the head 1.5–5 s, go on to a flower near it and after 3–8 fly home and in.
- **The day** (`insectWeather`): the season (spring 0.8, summer 1, autumn 0.3, winter 0; `seasonOf` from the
  weather's season or its day and latitude) × the warmth (10–16 °C) × dry (none from 0.4 mm/h) × calm (by
  sim/wind.js `windAt` at the colony: 4.5–8 m/s) × the sun (sim/clock.js `timeOf`: the elevation 0–12°, so fewer
  at dusk, none at night). When it turns, the extra fly home.
- **Flies**: round the cattle (12), horses (9), sheep, deer, boar and the elephant, a dung heap (26 × its
  size) and the dead (12–16, coming in over 90 s): × the season and the warmth (none under 6 °C or in winter) ×
  the heat (to 1.9 at 32 °C). They dart between points round the body's ellipsoid (along its heading) and land
  on it; at night, in rain or a strong wind most sit.
- **Reacting**: a cow or a horse with two or more flies on her hindquarters swats every 1.6–4 s (`a.swat`; the
  tail's swing `a.tailSwish` drawn by render/beasts.js, the tip whipping): the rear flies scatter, one in eight
  killed. A man walking through (from his speed) scatters the flies round a host and lifts the bees off the
  flowers at his feet; a loud noise (`w.noises`) scatters every fly in 25–40 m and sends the bees home. A man
  lingering at a skep's entrance (or hurrying by it, or a blast) rouses the colony: up to six guards circle his
  head and sting (a `sting` event; you: `w.playerHits` weapon `sting`, sim/wounds.js `WEAPONS.sting` 0.02; an
  agent: 0.5 health and a 0.3 s flinch); a bee that stings dies.
- **Its own random stream** (w.insects.rs): the insects never move the simulation's (sim/rng.js), so a scene's
  other draws are the same with them; the state is plain data (no Map or WeakMap in the world: the flowers'
  grid is kept off it).
- **Drawn by distance and tier** (render/quality.js `TIER_SECTIONS.insects`): within `near` (9, 6, 4, 2.5, 0 m)
  whole, a honeybee's banded abdomen and furry thorax, a bumblebee bigger and darker, a fly's red eyes, the wings
  a blur of beats or folded over the back; kept at least ~3 px long (grown up to 3× far in that reach); within
  `mid` (45 … 10 m) a speck of 2–3 px (one draw of points); to `far` (90, 70, 45 m; none on low and lowest) every
  `shimmer`-th a faint flickering speck. Three draws, each culled by `cullDynamic` (render/culling.js; an empty
  pool is drawn by no pass).
- **Heard**: `insectBuzz` four times a second for the nearest only (two bees within 5 m, a hive within 14, a
  host's flies within 9), SoundScape `place`: a bee ~230 Hz, a bumblebee ~150, a hive's detuned hum (higher
  roused), the flies' gliding whine by how many fly; a sting's zip.
- **Budgets**: bees / flies 360/480, 240/320, 140/200, 70/100, 30/45 (ultra … lowest), given to the colonies and
  hosts nearest the eye; none out past `sim` m (120 … 30); `hz` steps a second (30 … 10), a long step cut in
  tenths of a second (four at most).
- **The showcase** `?scenario=beeMeadow` (*Bee meadow*, Animals; card, Help topic, example project): three skeps
  facing a flower meadow and wildflowers, a hedge of trees, a fenced paddock with three cows and two horses, a
  dung heap by the gate, a dead sheep, 27 °C on a July afternoon.

**Costs**: the step (node, the showcase, medium: 120 bees and ~160 flies, dt 0.2 s cut in two) 0.27–0.33 ms
mean, 2–4 ms at most (the once-a-second planning); in the browser the same (`w.insectCost` 0.27–0.33 ms mean).
The drawing (node, three.js only): 0.014 ms a frame on medium, 0.17–0.23 ms on ultra (60 whole insects with
their wings), 0.03 ms on lowest. In headless Chrome (D3D11, 1280 × 720, medium, the laptop) the frame at the
skeps' view was 26–31 ms median with the insects and 30–35 ms with them hidden: within the noise. The other
tiers were not measured in the browser (what they change is the counts and reaches).

**Browser** (`?scenario=beeMeadow`, medium; three runs): the scene ready in 23–90 s, no page errors; after 90 s of
simulation 3 × 40 bees out, 1800 flowers visited, 270 home; 55 flies on the dung heap, 18 a cow, 14 a horse,
21 on the dead sheep; 150 swats. Screenshots (insects-work/shots): a bee close up by the daisies (its banded
body, the wings), two flies on the dung heap, the skeps on their bench, the cows with a swat in mid-stroke,
the far view (with the specks drawn large to show where they are: amber round the skeps, dark over the
paddock). The camera's orbit had a minimum distance: the close-ups needed it lowered. `?scenario=windowEntry`
and `?scenario=dunes` load (the world built, sceneReady, no page errors; no insects there).

**Tests**: test/insects.test.js (new, 9): the props; the season and the day's shares; bees out, on their
flowers and home; none in winter, rain or at night, the rain sending them home; bumblebees without a hive; flies
on the dung, a cow and the dead, more in the heat, sitting in the rain; the swat; a man walking through, a shot,
the guards' stings; the tiers' budgets and the step's cost. One file at a time: insects 9, qualityTiers 15,
culling 9, animals 17, scenes 6, sceneFiles 12, projects 12, help 8.

**Left**: no other insects (butterflies, midges at dusk, wasps, mosquitoes); smoke does not calm a hive; a hive
is not hurt by fire or a blow (its bees go on from where it stood); the sting to you is a hit like a hailstone's
(walk/walk.js says "You are hit"), to an agent a flinch: no swelling, no allergy; flies keep up slowly with a
galloping horse; bees do not drink at water or swarm; at a few metres an insect is a few pixels (as it is in
life): seen best close to.

## Phase FD — One collision rule: what breaks and what is marked, by force and material

(Branch `collisions`; docs/TODO.md "Next" item 47. The API and the map of what decided what before:
[physics-and-sound.md "One collision rule"](../engine/physics-and-sound.md#one-collision-rule-what-breaks-and-what-is-marked-simcontactjs-plan3-fd);
the engine audit's #25.)

On what was there, and through it (no second system): the material library's mechanics (sim/materials.js
`mechanics`: E, hardness, strength, brittleness, density, loss), the rigid world's impacts (physics/world.js
`onImpact`), the ground's marks (sim/groundMarks.js `stampStrip`, `soleSink`), the decals (w.decals), the windows'
shards, the rigid fragments, the dust.

- **sim/contact.js**: the pair table (`pairOf`: friction and bounce, the pairs measured as pairs; the physics' surfaces
  moved here, physics/materials.js re-exports them), the energy of a blow shared by the pair's compliance (a sheet's
  `thin`), each material's way of breaking (`BREAK`: shatter, burst, splinter, crumble, tear, dent, squash) at J per
  kg ÷ the thing's `fragile`, and the marks on the other (an imprint by the ground's own give, a dent, a crack, a
  chip, a scrape, a scorch, blood); `resolveContact`, `applyMarks`, `markGround`, `voxelBlow`.
- **Routed through it**: every impact of the rigid world with a loose thing, a debris chunk or a fragment in it
  (physics/simPhysics.js `contactOutcome`: the gap, a crate dropped broke nothing and marked nothing; now a loose
  thing breaks its own way (`breakLoose`: shards, lumps, splinters, dust), dents (`o.dents`, pressed into its mesh
  by render/loose.js), settles (a sandbag), and marks what it lands on; debris chips what it falls on); a
  fragment's blow on a voxel (`fragmentHit` through `voxelBlow`, the same numbers). Left as they were (each a regime
  of its own, the reasons in the map): the bullets (sim/ballistics.js), the hail, the vehicles' crashes (by Δv),
  the rams through what is built (sim/crush.js `ramStructure`: the rule's `breakJ` hook takes its `breakWork`),
  the tanks, the dragon, the people's blows and landings (sim/impact.js, sim/closeCombat.js, sim/flung.js).
- **Loose things of their own size and stuff** (`o.box`, `o.material`, `o.look`, a `pot`; physics/simPhysics.js
  `looseShape`, render/loose.js), the decals' new kinds `scrape` and `dent` (render/blood.js), shards coloured
  (sim/crashGlass.js `spray`: a pot's terracotta, ice).
- **The showcase** `impactLab` (*Impact lab*; models/impactLab.js, sim/impactLab.js): four floors (grass, mud,
  concrete, a wooden deck), over each a glass pane, a terracotta pot, a brick, a steel plate, a crate, a car door, a
  sandbag and a block of ice let go in turn from 2.5 m, then bricks thrown onto the doors and plates, a steel block
  onto each pane and another skidded across each floor; again every 45 s. Its card (66 cards), Help topic and
  example project.

**Culling** (PLAN3 EY): the lab's things are render/loose.js's meshes (each its own, culled by its geometry's
sphere: a dent only presses it in); the shards are the windows' one pool, the fragments render/debris.js's; the two
new decal kinds are instanced meshes under `cullDynamic` as the other kinds.

**Costs** (node, this machine): `resolveContact` 3.1 µs; in the lab (48 things, 534 k voxels) the rule's own work 32–53
ms over its 91 contacts in 30 s (0.35–0.6 ms a contact, most of it a break's pieces), the whole step 6.7–8.1 ms
against 4.9 ms with the rule off (the pieces' bodies). In the browser (medium) the lab draws at ~32 fps with its
pieces flying.

**Checks**: test/contact.test.js (8); the related suites (rigid, physics, physicsExtras, destruction, impact,
crashDamage, carCrash, glassHail, hail, tyres, dragonWalls, flungBody, closeCombat, groundDust, blastRays,
oneVehicles, help, scenes, sceneFiles, projects, officeMovie); `node scripts/scenes.mjs check`; every src file
through `node --check`; the browser (headless Chrome, the GPU, medium, no page errors): `?scenario=impactLab` ready in 56 s (cold), ~32 fps with its pieces flying, the outcomes as in node (on the concrete the pane, the pot and the ice shattered, the brick burst, the crate splintered, the door dented, the sandbag settled; on the deck the pane and the ice shattered, the crate splintered, the door dented, the pot held; on the grass and the mud all whole and printed until the steel block broke the panes, the thrown bricks bursting on the plates), `?scenario=windowEntry` ready in 167 s, `?scenario=dunes` in 74 s; pictures: the things falling, the four floors after the first and the second act, the concrete, the mud (the prints), the grass (laid flat) and the deck close up.

**Left**: the vehicles' crashes and the people's blows keep their models; no mark on a moving body but a dent (a
scrape on a car's paint, blood on a crate); the decals are the world's (a mark on a thing that then moves stays
where it was); a burst's pieces are hulls of the material's colour, not the thing's shape fractured; the tear is
decided, only cloth (sim/lines.js) tears for real; the bullets and the hail keep their tables; a vehicle driven into
the lab's things (a car over the crate, a tank over the pot) is the tank's and the cars' own rules, not this one's.

## Phase FF — Soft bodies: balloons, a ball, jelly, a water bed, sandbags, fat that jiggles

(Branch `softBodies`; docs/TODO.md "Next" item 30. The API: [physics-and-sound.md "Soft bodies"](../engine/physics-and-sound.md#soft-bodies-closed-skins-in-the-line-solver-simsoftbodiesjs-plan3-ff).)

In the one line simulation (sim/lines.js, PLAN3 EG/EX: no second solver): a soft body is a net of type `soft`, a
closed triangle skin of points with its stretch and bend constraints, stepped by `stepNet` with two constraints of
its own each substep (net.inner) and the rest of the solver's own (the ground, the voxels, the bodies, limbs as
capsules, vehicles as boxes, the wind on its face, cuts, rounds, blasts, heat).

- **sim/softBodies.js**: `SOFT_KINDS` (balloon, ball, beachBall, jelly, waterBed, sandbag: their skin's mass,
  stretch, tear and bend, their content, gas, water, jelly or sand, its over-pressure, the shape match, the yield,
  the drag, what cuts them); `makeSoft` / `addSoft` / `addBuiltSofts` (a model's `built.softs`, through
  models/voxelizer.js). Its **volume** an XPBD constraint (Müller 2007; the gas's compliance V/p, isothermal; water,
  jelly and sand none: pressed here they bulge there); its **shape** matched (Müller 2005, the rotation by Müller
  2016's quaternion iteration) with a **plastic** give past `yield` (a sandbag slumps and stays slumped); its
  **lift** the air it displaces (a helium balloon rises ~2 m/s, tugs its string taut, leans in the gusts:
  sim/wind.js `windAt` with gusts); a **string** of points of the same net under its knot, pinned at its end (a
  post, a hand that moves). Its **burst**: any skin constraint parting while it holds gas (a dart's point:
  `pierceSoft`, a round: sim/lines.js `roundThroughLines` → net.struck, a blade's stroke `sweepCut`, a blast, heat
  past `burstC`, or its skin's tension by Laplace, γ = Δp·r/2, past its strength: blown up too far, squeezed): the
  rip runs, the gas goes, the rags snap back and fall (`softBurst`, the bang's J); others are **holed** and leak
  (`softHoled`: a ball, the water bed, a sandbag's sand); a round through jelly passes. **Contacts**: the bounce and
  friction with the ground from the one collision rule's pair (sim/contact.js `pairOf`: rubber on soil), another
  soft body point by point against its skin (the push shared by the two points' masses), the rigid bodies as
  spheres with their impulse back (physics/simPhysics.js bodies). `jiggle`: fat or muscle as the shape match's
  cheapest rung (one point's spring and damping against the bone's acceleration).
- **sim/lines.js**: the hooks (`N.inner` each substep, the soft body's collisions every substep, its bounce, its
  lift, its own wind, `N.onPart`, a soft branch in `roundThroughLines` and `biteOf`, heavy ones asleep in the wind);
  `stepLines` the level of detail: `SOFT_TIERS` (render/quality.js `softBodies`, one table): simulated within `sim`
  m while the tier's `points` last (the nearest first), past it 'wobble' (not stepped; drawn breathing; a free one
  drifting as one: net.drift), past `wobble` m still; anything done to it steps it. w.lineStats: softs, softSim,
  softWobble, softStill, softPoints, softMs.
- **render/softBodies.js**: the skins drawn with the library's materials (render/materials.js `mat`: latex as
  carPaint's clear coat, rubber, a beach ball's six panels, translucent jelly, vinyl, burlap with uv from the made
  shape), their triangles with a parted edge left out (rags, slits), the strings, the darts and a shot's trace;
  each mesh `cullDynamic` (no `frustumCulled = false`).
- **The showcase** `fairground` (*Fairground: balloons, a ball, jelly, a water bed*; models/fairground.js,
  sim/fairground.js): a balloon seller's bunch on its pole, a darts stall with balloons over its board (darts thrown
  every 3.5 s), the shooting gallery's shot every 11 s, a balloon let go every 16 s (it rises away on the wind), the
  ball dropped, the beach ball kicked, a table of jellies knocked, a water bed in a shop pressed by a hand, sandbags
  dropped onto a pile, a man walking his round with a balloon in his hand. Its card (68 cards), Help topic and
  example project.

**Costs** (node, this machine; a step of 1/60 s, 8 substeps): a balloon (162 points) 0.4–0.5 ms, a ball 0.45–0.6 ms,
a jelly (42) 0.08–0.2 ms, a sandbag (90) 0.3 ms, the water bed (302) 0.85 ms; the fairground (32 soft bodies, ~3300
points) at medium (sub 5, 2400 points simulated, the rest breathing) 2–4.4 ms of soft-body work a step (w.lineStats
softMs), the whole simulation step 6.6–11.6 ms at 1/30. Per tier (render/quality.js softBodies): ultra 9000 points,
sub 10, 45 m; high 4000, sub 7, 30 m; medium 2400, sub 5, 20 m; low 1200, sub 4, 12 m; lowest 500, sub 3, 7 m. A frame
draws each simulated skin's buffer (its normals made again) and nothing for one breathing or still.

**Checks**: test/softBodies.test.js (14); lines, ropes, clothCut, clothFigure, contact, qualityTiers, culling, help, scenes, sceneFiles, projects (one at a time, all pass); `node scripts/scenes.mjs check` (105 match); every src file through `node --check`; the browser (headless Chrome, the GPU, medium, no page errors): `?scenario=fairground` ready in 52 s, 33 soft bodies (22 simulated, 11 breathing, 2432 points, 2.2 ms of soft-body work a step), 40 ms a frame over the whole fair and 53 ms close up with the machine shared with another agent's browser and tests; a dart's burst caught, the ball squashed to 0.75 of its height as it landed; `?scenario=windowEntry` and `?scenario=dunes` ready. (A first run drew no skin: `cullDynamic`'s `attr` is an attribute's name: fixed.)

**Left**: fat and muscle jiggle is the function (`jiggle`), not yet wired onto the figures' bones in operator/rig.js;
the bunch's balloons meet each other point by point but not their strings (they pass through); a soft body's skin
does not collide with itself (pressure keeps most apart; a burst one's rags pass through themselves); the rigid
bodies are spheres to it; the water bed's water does not run out into the world's water (it is only let down); no
children (the man with the balloon is a grown man); a soft body's detail is chosen when it is made, not by the tier
at run time; no soft bodies on vehicles' boxes beyond the line solver's push; sounds for the burst (the event's J is
there) not yet played.

## Phase FE — The animals' days, years and moods

(Branch `animalLife`; docs/TODO.md "Next" items 35 (dogs' and cats' ears and expressions, with the tails and
raised hair by level of detail) and 40 (the animals' daily and yearly life). The API:
[walk-through-and-creatures.md "The animals' days, years and moods"](../engine/walk-through-and-creatures.md#the-animals-days-years-and-moods-plan3-fe).)

Before this the animals had no clock: a deer grazed at midnight as at noon, a dog's tail wagged the same
whether it was barking or cowering, and its ears never moved. Everything new is in one module,
sim/animalLife.js, stepped before the dogs and the animals. It reads the one clock (sim/clock.js `timeOf`), the
one season (sim/insects.js `seasonOf`) and the one list of sounds (`w.noises`). The species keep their own AIs
(sim/animals.js, sim/herds.js, sim/dogs.js), which read what it sets.

- **The day**: `dayParts` (dawn, day, dusk, night by the sun's height), `RHYTHMS` (each species' activity in
  each part: deer at dawn and dusk, wolves at dusk and night, owls, bats and mice at night, songbirds, crows,
  cattle and horses by day, a cat on and off). Under its threshold (each animal a little apart) it sleeps
  (`a.asleep`, lying down with its eyes shut, its senses dulled, woken by a man close, a bang, a fire, a wound,
  its herd's alarm or a wolf). The dawn chorus (`songRate`: three times the song at dawn, none at night), the
  grazing at dawn and dusk (sim/herds.js). With the clock **fixed** only the deep of sleep (activity under 0.15)
  is kept, so the scenes set at 10 am are as they were; no time of day at all: all awake.
- **The year**: `yearOf` (the coat 0..1, the moult); per species the rut (a stag's roar in late September,
  `wildCall` 'roar'), the young (born as a running clock goes through their window: half a herd's hinds or
  sows, and rabbits, one each a year, following their mothers and growing), hibernation (adders, grass snakes,
  bats; a bear's and a hedgehog's rows are ready for them), migration (swallows away October to April),
  `winterGround` (a deer herd or a sounder down to the lowest ground round its range for the winter: `homeOf`).
  The winter coat drawn on every coat through one shared value (render/furShade.js `CREATURE_WX.z`,
  `setCoatSeason`): the beasts' hair and the dogs' and animals' merged fur longer and duller.
- **Wolves** (models/dog.js `start: 'wild'`, `pack`; `wildDogStep`): lying up at the den by day, howling
  together at dusk and night (the leader first, the others a beat apart, each its own pitch), roaming in file,
  hunting the nearest hoofed beast and pulling it down; the herds flee them (`wildThreat`); shy of men.
- **Pets** (`start: 'pet'`; `petDogStep`): round their yard, asleep by their rhythm, to you wagging, barking at
  strangers, going for a cat (which stands at bay: `catAtBay`), cowering after a bang.
- **Moods** (`stepMoods`, within 60 m of an eye; dogs, wolves, cats and their kin, the fox): hearing (each
  sound's level at the ears, 20 dB the least it turns to, 98 dB a fright), fear, anger, joy, alertness and rest
  eased in; the ears (turned to the sound, the near one more; pricked; flat; drooping), the tail (wag, tuck,
  lash, high), the hackles, a cat's arch, the snarl, the eyes.
- **Drawn** (render/dogs.js `poseDogMood`, render/animals.js `poseCatMood`) by distance and tier
  (render/quality.js `TIER_SECTIONS.animalLife`, in LIVE): `mood` (70, 55, 40, 25, 12 m: the ears, tail, head,
  arch), `twitch` (20, 15, 10, 0, 0: the ears' twitches), `hackles` (40, 30, 20, 10, 0: the fur up, by the merged
  fur's new `uFurMood` uniform in render/furGroom.js `groomVertex`: the back and tail's shells longer and not
  hanging), `face` (16, 12, 8, 0, 0: the teeth, the eyes' and pupils' scale), `coat` (the winter coat; off on
  lowest). The ears now pivot at their base (a dog's pricked ear a flattened cone). A wolf's howl pose; the
  asleep head down.
- **Heard** (audio/forestSounds.js `wildCall`): the howl, a tawny owl's hoot, the stag's roar.
- **New species**: owl, bat, swallow (birds; their builds in render/animals.js `BUILDS`).
- **Showcases**: `?project=wolfValley` (*Wolf valley*: late September at dusk, the clock at 120×; deer, a stag,
  four wolves, boar, a fox, songbirds, an owl, bats, swallows, rabbits) and `?project=petYard` (*Pet yard*: two
  pet dogs, three cats, an archer across the lane); cards, Help topics, example projects.

**Costs** (node, `cost.mjs`): the rhythm scan every 0.5 s 0.009 ms (the yard's 5 creatures) to 0.024 ms (the
valley's 36); the moods 0.007–0.008 ms a step. The drawing: a few rotations and scales a creature a frame, the
fur's uniform set only when it changes; no new draw (the teeth one more bone of the merged plain parts). The
tiers change how near it is drawn, not the cost of the simulation.

**Browser** (headless Chrome, D3D11, 1280 × 720, high; the laptop): `?project=petYard` ready in 37 s (warm cache; 206 s cold), `?project=wolfValley` in 70 s, `?scenario=windowEntry` and `?scenario=dunes` (medium) built and ready, no page errors in any. In the yard (the moods read from the page): a sound to a dog's side turned its ears to it (earYaw −1.3, pricked 1) as it barked at the stranger, hackles 0.9, tail high; a cat at bay with a dog at it arched (arch 1), lashing, ears flat, fur up; a pet with you near wagging (wag 1); after a shot the dogs cowering, ears flat, tails tucked (tuck 1). In the valley, the clock set to 18:15: the wolves awake, three howling and one hunting; at 6:18 the deer grazing (graze 1, none asleep); the coat 1 on day 20 and 0 on day 200. Screenshots (animalLife-work/shots): the cat arched at bay with its tail up (cat-arched), the deer in their winter coat (pale, greyer) and their summer coat (brown) (deer-winter-coat, deer-summer-coat), the valley at dusk (valley-overview). Not captured: the dogs close up (the editor's orbit camera would not hold still on a moving dog; its mood numbers are above) and the wolves in the dark wood; after a jump of the date the sky drew black in those shots (the clock set through the page's settings, not the Sky panel). The frame time per tier was not measured in the browser (the drawing adds no draw call; the moods' simulation cost is above).

**Tests**: test/animalLife.test.js (new, 16): the parts of the day; each species' day; the dawn chorus; the year,
its windows, the south; deer lying up at midday, grazing at dawn, the winter coat, the stag's roar; waking to a
shot; hibernation and migration; fawns born and growing; wolves asleep by day, howling at night, hunting at dusk,
the herd fleeing; wolves off from a man; ears to a sound by its side, a bang's fear and tucked tail; a pet
wagging, a barking dog's hackles and lips, a cat at bay arched; a dog at a cat; the fixed clock; the scan's cost;
the tiers. One file at a time: animalLife 16, animals 17, animalsHerds 22, dogs 4, forestCreatures 9, insects 9,
qualityTiers 15, culling 9, dogScent 8, scenes 6, sceneFiles 12, projects 12, help 8.

**Left**: drinking at water and gathering at a place; a bear and a hedgehog (no species yet); birds leave by
vanishing (no flocks gathering to go), no nests, eggs, cubs or chicks; the young are small copies (no fawn's
spots); one winter tint for every coat (no white hare or stoat); the hoofed beasts', the fox's and the small
animals' ears and tails by mood (theirs as before); no eyelids or lips modelled (the eyes scaled, the teeth
shown); no growl, whine or purr; the moods are not culled by what is in view (the 60 m round an eye).

## Phase FG — The sails on the one line solver

Branch `sails`. What PLAN3 EX left ("The sails"): the ships' sails (ship/sails.js, PLAN3 DG) had their own cloth
solver. They are nets of sim/lines.js now; that solver is gone (`stepCloth`, `relax`, the long-range tethers, the
constraint table). Done fast and loose on the user's word: the ship's numbers were not tuned back to the old
ones (they are close, below).

- **sim/lines.js** (two additions): `net.force` (N a point, added in every small step: its owner's outer force;
  such a net does not fall asleep) and `env.gv` (gravity as a vector: a net in a tilted frame); `CLOTHS.sailcloth`.
- **ship/sails.js**: a sail's net is `makeCloth` 8 × 8 in the ship's frame (`makeSailNet`): its head (a jib's luff,
  the gaff) pinned where the rig has it each step, each clew tethered (`net.tether`/`home`) within its sheet's eased
  length of where the sheet leads, its threads' lengths the flat sail between its corners as it is spread now, cut
  full (`shapeNet`: clewed up, reefed or handed down it is the smaller sail; a jib's skewed cells keep their own
  diagonals), gravity her frame's, the wind `loadNet`: the old panel law (Cn(α), friction, the luffing flutter)
  into `net.force` × `SAIL.press`. So it bellies, shakes head to wind, is pressed aback, and flogs with its sheet
  gone (`s.flogging`: the tether let go).
- **The force on the ship is the sailing model's, always** (`flatSail`: the sail as one panel between its corners,
  × what is left of it): the same whether the net is stepped, swaying or not there (test: drive, side, heel and
  speed equal to the last digit over 30 s). Before, a ship near the camera took her force from her cloth's
  panels and a far one from the flat panel.
- **As cloth of the one solver**: a round or a ball holes it (`shotThroughSails`: `roundThroughLines` in her
  frame; the hole kept in the net's grid, the threads of its cell weakened; called by ship/shipDamage.js
  `rigStruck` and for small arms by ship/frigateWorld.js `shipShot` → `roundThroughSails`), a blade slits it
  (`bladeThroughSails`: `sweepCut`), its threads part past their strength (a weak or holed sail in a gale; a sound
  one holds in 36 m/s) and what is gone is the sail's `torn` (it drives that much less: `tornOf`); the other way,
  a sail torn by the ships' own damage model (shot, splitting, flogging, burning: `s.torn`) has its net opened to
  match (`tearTo`: seams from the foot up, then across; burning: burnt away), and a mended one a new net. Rain
  wets it (`s.wet` → `net.wetNow`: heavier).
- **By distance** (render/quality.js `hangCloth`: `sailSim`, `sailSway`, `sailPoints`; ship/frigateSim.js
  `env.tier`, `env.cloth`, `env.clothBudget`): simulated within `sailSim` m while the fleet's `sailPoints` last
  (ship/frigateWorld.js shares them out, the nearest ship first), to `sailSway` m a net laid as it fills and not
  stepped (`fillSail`; the drawing sways it), past it no net.
- **Drawn** by the shared hanging-cloth drawing (render/hangingCloth.js `ClothSheets` under her rig, from
  render/frigateSail.js `drawNets`): cut cells, ragged edges, loose threads, holes; a sail's look (`look.kind
  'sail'`: its cloths and seams, tabling, reef bands and points, corner linings, patches, weathering; four
  variants a kind). A sail with a net is folded out of the one far mesh (`frigate:sails`), which still draws the
  furled, the far and the shot-away ones (one draw call a far ship).
- **Culling**: each sheet by its net's box; `frigate:sails` and `frigate:lines` by `cullDynamic` (no
  `frustumCulled = false` on them any more).

**Her numbers** (node, all plain sail, 120 s; before → after). Far (no cloth): unchanged to the digit (beam reach
12 m/s 7.60 kn heeled 9.3°; 70° 7.03 kn; running 7.32 kn; 18 m/s on the beam 8.83 kn heeled 19.9°). Near (cloth):
she now sails as the far one: beam reach 7.47 → 7.60 kn, heel 8.35 → 9.27°; 70° 6.70 → 7.03 kn; running 7.44 →
7.32 kn; 120° in 8 m/s 6.16 → 6.16 kn; 18 m/s 8.82 → 8.83 kn, heel 18.4 → 19.9°. The main topsail's belly in 12
m/s 3.10 → 3.15 m.

**Cost** (node, the laptop busy with other work). One ship near, a step: 1.40–1.77 ms before, 0.7–1.3 ms after
(her sails alone 0.65–0.8 ms); far 0.04 ms as before. By tier, one ship at 60 m / six in a line 150 m apart: ultra
1.3 / 3.6 ms (42 sails stepped, 42 swaying), high 1.0 / 2.1 (28, 56), medium 0.9 / 1.3 (14, 56, 14 none), low 0.8 /
1.2, lowest 0.6 / 0.9 (7 stepped). Before, every ship within 320 m stepped all her cloth on every tier.

**Tests**: test/frigateSails.test.js 15 (4 new: the nets and the force the same stepped or not, the budget; a
round's hole, a blade's slit, a torn sail drives less, torn far off then seen near, mended; a gale tears a weak
sail and leaves the sound ones whole, rain; furled no net, reefed a smaller one, a sheet gone it flogs, heeled
the cloth hangs by her frame). No old test's numbers were changed.

**In the browser** (headless GPU Chrome on the laptop; `%TEMP%/claude/sails-work/cap.mjs`, shots in `shots/`):
`?scenario=seaBattle` ready in 33–69 s, no page errors; from 70 m on high her 14 sails stepped (her sails' step
0.2–3.7 ms as measured there, the page at 60–70 ms frames), their drawing 0.6–0.85 ms a frame (14 sheets, 1 370
triangles); from 570 m swaying (0.2 ms, nothing stepped); from 1 800 m no nets (0.03 ms); on lowest 7 stepped, 7
swaying, 0.16 ms. Shots: set and drawing, yards squared, holed (ten holes), torn and slit, furled, far.
`?scenario=windowEntry` and `?scenario=dunes` ready, no page errors.

**Left**: a sail's holes go with its net (furled, or far off and back: the tears come again from `s.torn`, the
holes do not); the looks were not judged close up beyond the browser check above; the net is 8 × 8 whatever the tier
(a slit or a tear is 2 m cells coarse); a holed sail far off shows the old shader tears, near its net's (they do
not match hole for hole); burning shows as cells burnt away, no flame or glow on the net (the old mesh's glow is
the far one's); spray does not wet the lower sails (rain does), wetness does not darken a net already drawn; the
men's blades do not call `bladeThroughSails` (it is there and tested); a fore-and-aft sail's clew is tethered
round its centreline lead while the boom follows the flat panel's swing (they can differ by the sheet's ease);
the flags; the other boats' sails (boatKinds) are not nets.

## Phase FH — A human's body designed: skeleton, muscle, fat, posture; fat and muscle that jiggle

(Branch `bodyDesign`; the user, 2026-12-10: "fat and muscle (and being able in editor to design the skeleton, fat,
muscle, cloths, .. of human)"; the part FF left: `jiggle` on the figures. The API:
[people-and-ai.md "Body design"](../engine/people-and-ai.md#body-design-a-human-from-the-skeleton-out-simbodydesignjs-plan3-fh),
[editor-and-tools.md "Body"](../engine/editor-and-tools.md#agents-and-squads-the-rig).)

**What existed** (PLAN3 CL, CM and after; nothing of it made again): the skeleton's eighteen factors and six presets
(sim/body.js; the Rig's Body section, rig/bodyPanel.js), muscle by twelve groups, fat by five regions and the skin
(sim/bodyLayers.js), brushes (sim/bodySculpt.js), the sculpt mode with its Body, Face, Groom, Cloth and Weather tabs
(rig/sculptPanel.js), the x-ray and echo of his own anatomy, clothes by patterns draped on his layers and draped
again when his body changes (operator/clothFigure.js, sim/clothDrape.js), the bakes by distance
(operator/sculptLayers.js), mass, reach, stride and strength (`bodyStats`), the body saved with the agent and
carried into squads, groups and scenes. And `jiggle(J, a, dt)` (sim/softBodies.js), tested, on nobody.

**What this phase adds**:

- **sim/bodyDesign.js** (no data of its own: a design is a body): the ten muscle groups a designer thinks in
  (`MUSCLE_GROUPS` over the twelve; `groupOf` / `setGroup`), the overall build (`buildOf` / `setBuild`: every group
  moved together, their differences kept), `setBodyFat`, `setFatRegion`, `setAge`, `setPosture`; whole designs
  (`DESIGNS`: a thin runner, an athlete, a strongman, a bodybuilder, a heavy man, a tall and a short woman, an old
  man, a teenager; `designBody`); `randomBody(seed, { sex })` within plausible ranges (height σ 3.8 %, the frame σ
  4 %, fat skewed up and higher for women, muscle and fat with the frame, a little posture, a dominant arm); the
  layers' views (`LAYER_VIEWS`, `viewLayers`); the jiggle's lumps (`jiggleSpec`); what the design does in the
  simulation (`bodyPhysics`, `physOf`, `fatOf`).
- **sim/body.js**: `posture` (stoop, the spine's curve, the head forward, a lean) and `asym` (an arm the longer,
  an arm or a leg the thicker), kept only where set (`normalizeBody`; a file without them: neither).
  **sim/bodyLayers.js**: the fat regions are seven (the seat and the thighs split off "hips and seat": their surface
  shares add up to what it was, and a file with the hips' value alone gives all three that value: an older body
  bakes the same shape).
- **Fat and muscle jiggle on the figures** (operator/rig.js, its own section: `jiggleStep`, `jigKick`): eight
  lumps a figure (belly, chest, seat, the two thighs, the two upper arms, the cheeks), each one point on a spring to
  its place on its bone (`jiggle`), driven by that place's acceleration (the bone's world matrix of the last frame
  drawn, differenced twice, softened over 50 ms and held to 40 m/s²), in the bone's frame, with 0.3 of gravity's turn
  (a belly flattens on his back). Each lump's stiffness from the tissue there: fat rides on what is under it as a
  layer in shear, so k ∝ 1/t² (the heavy man's belly 2.2 Hz and 5 cm, the average man's 5.7 Hz and about 1 cm, the
  runner's 13 Hz and a millimetre or two); muscle under it firms it, a tensed body (`fig.tense`, a strike's clip)
  by five; age loosens it and lets it hang (`sag`, a constant on every rung). A blow (`hitFlash`) kicks them.
  **Drawn by the one operator program** (operator/jiggleShader.js: `uJig[8]`, the vertices of each region moved by
  weights worked out in the vertex stage from `aG` and the bind position, as the fat's own domes are laid; no
  attribute, no mesh, no program of its own; the key is operator-v15). **The ladder**: the close rung only
  (render/people.js `rungAllows.jiggle`, render/quality.js `figureLadder.jiggle`: on down to low, off at the
  lowest; the rung's budget closeN); off it nothing is stepped.
- **Posture and asymmetry on the figure**: `postureBends` laid over every clip in the bones' own frames (undone
  before the next frame's clip, as the look and the twist are); the arms' and legs' maps by side (`asymK`).
- **The Rig**: one design block (rig/bodyDesignPanel.js `mountDesignSection`) in the Agent tab's Body section and
  at the top of the sculpt mode's Body tab: Start from (the designs), 🎲 Random / Man / Woman, ↺ Reset, Build, Body
  fat, Age, the folds Muscle by group, Fat by region, Posture · left against right, **Layers shown** (🦴 Skeleton:
  his anatomy's x-ray with his body's meshes hidden; 💪 + Muscle: his own muscle under the least fat, drawn as muscle
  by the skin's shader (`skinView(fig, 2)`); 🧍 + Fat and skin; 👕 + Clothes: `setLayerView`), 👕 Clothes cut for
  this body… (the Cloth tab's pattern editor), and the read-out of what the design does. In the sculpt mode also
  the skeleton's sliders and **✥ Drag bones** (rig/boneHandles.js: sixteen handles on his joints; an elbow, a wrist,
  a knee, an ankle, the neck's and the spine's joints dragged along their bone lengthen it, the crown sizes the
  head, a shoulder or a hip dragged out widens him) and **See him move** (still, walk, run, jump: `setMove`; while
  the mode is open the figure is held in a close-up, `fig.faceCloseUp`, so the ladder gives him its close rung and
  the swing shows as it is designed).
- **In the simulation**: ai/closeCombat.js `strengthOf` (his muscle; his body's mass where no other is said) and
  `comOf` (the base of his stance by wide hips, big feet and a low centre of mass); ai/loadout.js `mobility` (a body
  with layers: his lean mass bears the load and the fat over the average share is carried like kit: the heavy man's
  stamina drains ×1.39); sim/waterBody.js `manVolume({ fat })` (fat 900 kg/m³, the rest 1038: the average man's
  1010 as before; sim/thrown.js and sim/cenote.js pass his); audio/voice.js `voiceFromBody` (a thick-muscled neck
  the larger frame, body fat the rough edge).
- **The showcase** `bodyParade` (*Bodies: fat and muscle that move*; models/portrait.js: a sitter's `body` (a
  design or random), `moves` in turn, the `gym` dress of ai/archetypes.js `dressedAs`: shorts and trainers, a vest
  on a woman): a heavy man, a strongman and a short woman in front, a runner, a tall woman, a bodybuilder and an old
  man behind, random builds farther back, running on the spot, jumping and standing in turn. Its card (71 cards), the
  Help topics `bodyParade` and `editor-bodyDesign`, the example project.

**Costs** (this machine): the jiggle 1.6–1.9 µs a figure a frame in node (eight lumps, test/bodyDesign.test.js; 4–8
with the machine busy). In the browser (headless Chrome, the GPU, medium; `JIGGLE_COST`, the page's timer 0.1 ms, so
a sum over a few hundred steps): 10–14 µs a figure a frame in `bodyParade` (three figures on the close rung: 0.03–0.04 ms a
frame), 54–61 µs in the Rig's sculpt mode on a busier machine (one figure: 0.06 ms a frame); nothing on any other
rung. The Rig's preview: 16.7 ms a frame (60 a second, the display's) on the Agent and Body tabs before and after,
and with the design block open; in the sculpt mode with the heavy man running on his bare body 16.7 ms median, 33 ms
at the 90th percentile (the same with and without the jiggle: the bare body's and the cloth's cost). A slider's
change on the preview (`fig.setBody`: the layers baked on the low meshes, his kit fitted) 8–16 ms. `bodyParade`
(13 people: 5 on the full sculpt, 3 of them close, 5 figures, 3 crowd): 33–50 ms a frame at medium with the machine
shared, as `faceGallery`'s.

**Checks**: test/bodyDesign.test.js (10: the file's fields, the handles, the designs, the random bodies, the views,
the lumps, the simulation's hooks, the figure's jiggle, posture and asymmetry, the ladder and the shader),
test/bodyDesignRig.test.js (3: the design block, the Body section, the sculpt mode's views, a design set, bones
dragged); softBodies, figureLooks, agentKit, rigAgents, agents, sculptedArchetypes, sculptPanel, sculptFigure, body,
bodyLayers, clothFigure, clothPattern, voices, closeCombat, loadout, oneWater, peopleDrawn, qualityTiers, culling,
sceneFiles, scenes, projects, help (one at a time; all pass); rigOverlay 10 of 11 (the Skills overlay's tree is
680 × 685.5 where its test wants 680 × 680: not this phase's files); `node scripts/scenes.mjs check` (108 match;
the armoury's scene exported again: its bodies' two new fat regions); every src file through `node --check`;
the browser (headless Chrome, the GPU, medium, no page errors): `?scenario=bodyParade` ready (world built,
`fire.sceneReady()` ready in 80 s, the bare bodies sculpted), three people on the close rung, each stepped every
frame, the peaks of their swing read from their materials (a heavy man's belly 25 mm running, up to 56 mm landing a jump; a
runner's 2.5 mm; a short woman's chest 20 mm); `?scenario=windowEntry` and `?scenario=dunes` ready; the Rig
(`?mode=rig&tab=body`): the design block in the Body tab, five designs picked and three sliders moved (the figure's
body and the read-out following), each layer view opening the sculpt mode on it (skeleton: his x-ray, his meshes
hidden; muscle: the skin's shader at 2; skin; clothes: his kit back), See him move › Run (the close rung, his lumps
live), two bones dragged by their handles (the thigh 1 → 1.115, the shoulders 1.06 → 1.195), a random body, the mode
closed (his body kept, his kit and skin back). Screenshots: bodyDesign-work/shots (parade2-wide, parade2-front,
parade-medium-heavy, rig-body-tab-design, rig-layers-skeleton, rig-layers-muscle, rig-layers-skin,
rig-layers-clothes, rig-skin-heavy-running, rig-drag-bones-handles). What the first run showed and what was changed
for it: the thighs' swing pushed the skin through the shorts (their cloth is its own mesh): lumps under clothes by
patterns now swing a quarter as far, and a limb's lumps are firmer with a shorter reach; a short woman had her seed's
beard (a woman's body: none); the bare-chested far figures were drawn in their shorts' colour (now their skin's);
on the Agent tab's stage the man stands on the figure rung (the stage's camera is past `figDetail`), so the swing
shows in the sculpt mode, which holds him in a close-up.

**Left**: the clothes by patterns (operator/clothFigure.js: their own program) do not move with the jiggle under
them (a shirt over a swinging belly stays; bare skin, painted clothes and the plate carrier do); the lumps are eight
springs, not a soft skin (no wave across a belly, no flesh pressed by a belt or a chair; the lumps do not collide);
the surface's normals are not turned with the swing; a blow shakes every lump, not the one struck; the crowd rung
(render/crowdFigures.js) has no build at all (one silhouette for every body far off); the anatomy (sim/anatomy.js)
and the ragdoll take no asymmetry and no posture; a leg's length is the same on both sides; the muscle view is the
skin drawn red over his lean bake, not modelled muscles with their tendons; the bones' handles move both sides and
no width of a single bone; `tense` is set by strikes' clips and by hosts, not yet by effort (a lift, a climb);
swimming speed and the cold do not yet read his fat (the plunge does).

## Phase FJ — Trees in detail close up: each kind's bark, moss, fungi, ivy, ants

(Branch `treeDetail`; docs/TODO.md "Next" item 33, the user's words "tree LOD close up (bark, mushrooms, ivy,
ants)". The API: [world-and-places.md "Trees close up"](../engine/world-and-places.md#trees-close-up-plan3-fj);
the ants: [walk-through-and-creatures.md "Bees and flies"](../engine/walk-through-and-creatures.md#bees-and-flies-plan3-fc).)

A tree was the same at every distance: one of five bark families (oak, willow, pine, cherry, bamboo) from the
material library, moss up its foot, its leaf cards. Walking up to a trunk showed no more than standing back did,
and a beech, an oak and a plane shared one bark. Nothing new is a system of its own: the bark is the trees' own
material with a chunk more (render/trees.js `barkMaterial`), the growths' materials are the library's
(render/materials.js `mat`), the roots are drawn with the trunk's own bark shader, the wet is the library's
wetness, the ants are a kind of sim/insects.js, the tiers are one table in render/quality.js.

- **One ladder a tree** (sim/treeDetail.js `rungOf`; render/quality.js `TIER_SECTIONS.treeDetail`): far, past
  `bark` m: as it was. Mid, within `bark` m (70 / 50 / 32 / 16 / 0, ultra … lowest): its kind's bark in the
  material, faded in over the outer third by the fragment's own distance (nothing to pop). Close, within `close`
  m (30 / 22 / 14 / 8 / 0) for the nearest `trees` (28 / 16 / 8 / 4 / 0) trees and pieces of dead wood: its
  growths, each grown in over the outer quarter of `close` (its size × a fade in eighths), and its ants. The
  lowest tier has none of it: the trees as they were.
- **The bark of each kind** (render/barkLook.js; `barkOf(kind)`): eight looks chosen by a uniform in one chunk
  after the library's surface and before the fire's char (so every bark still shares one program, and a burning
  tree chars as before): furrowed (oak, willow), smooth (beech: a silver-grey skin, fine wrinkles across it, dark
  eyes), peeling (birch: white paper, dark lenticels, strips curling off over a tan underlayer, the foot dark and
  rough), plated (pine: dark seams, orange higher up), scaly (spruce, fir), flaking (plane: olive, cream, tan),
  ridged (maple, apple, poplar), fibrous (palms). The pattern is value noise in the world's space (no seam round
  a trunk, true to scale). The relief is the texture's normal, flattened where the look is smooth, with the look's
  own height bumped in within 14 m. A look with a texture of its own makes that kind's trees in a 64 m cell a
  batch of their own (`barkKey`): a beech no longer shares the oaks' draw.
- **Moss, lichen, the rain**: moss on the side facing north (-z) and on the boughs' tops, thicker low down, by
  the kind and the air's humidity, its edge ragged, an algae film round it; lichen as a crust of small grains in
  colonies, grey-green, mustard on the lit side. The rain: the library's wetness (`MAT_GLOBAL.uMatWx`), dark and
  shining, more on the side the wind drives it onto (`barkWeather`) and on what faces up, in streaks down the
  stem; none in frost.
- **What grows on it** (sim/treeDetail.js `treeGrowth`, made when the tree first comes into reach, from its own
  seed, kind and age; kept off the world, so a save does not carry it and a load makes it again the same): roots
  flaring into the ground; bracket fungi in tiers on old and dead wood (banded shelves, a birch's hoof, a
  conifer's red-belted conk) and honey fungus at the foot (render/groundCoverMeshes.js's, by the season); a
  climber, ivy or a creeper, its stems on the bark and its leaves by the season (`climberSeason`); moss cushions
  on the north side; lichen rosettes; mistletoe in the crown; resin on a conifer; rarely a wasp nest; the fallen
  leaves at a broadleaf's foot (`litterSeason`). An ancient oak's are placed over its own buttress roots. Dead
  wood (models/deadWood.js, now recorded in `w.deadWood`): brackets, moss, beetles on a stump, a log, a snag.
- **Drawn** (render/treeDetail.js): instances in a dozen pools shared by every tree in reach, each culled by
  `cullDynamic`; filled again only when the set of trees, a fade, the season or a tree's char changes. The roots
  are bark segments in the trees' own batched bark material (the same look, moss and wet as the stem).
- **Ants and beetles** (sim/insects.js `planAnts`, `antsStep`; render/insects.js): wood ants on a tree's trail
  (from the ground by its foot up the bark), up and down in two lanes at ~3.5 cm/s, stopping now and then;
  beetles wandering on bark and dead wood; only near the eye (`ants` at most a trail: 90 / 64 / 40 / 16 / 0;
  drawn within `antNear` 9 / 7 / 5 / 3 m), by the day (`antWeather`: the season, none under 7 °C, few in rain,
  a quarter at night).
- **Said by the scene**: a `treeGrowth` marker (models/treeGrowth.js) at a tree's foot: ivy, climber, fungi,
  moss, lichen, mistletoe, resin, nest, ants, beetles, dead. The tree record keeps its `seed`.
- **Fire and felling**: no voxel is added or changed (test: the same world with and without markers); a felled
  or fallen tree has no growths, a charring one loses them as its bole chars; the look gives way to the char.
- **The showcase** `oldWood` (*The old wood*): an old oak you start at (fungi, moss, the ants' trail, a nest), an
  ancient oak, an ivy-clad beech and a bare one, birches (one with a polypore), a pine with resin, a spruce, a
  plane, a maple with a creeper, an apple with mistletoe, a snag, a stump and logs; its card and Help topic (72
  cards); public/examples/oldWood.

**Cost** (headless Chrome on the laptop's GPU, 1280 × 720; the machine shared with other agents' runs, so the
frame times are rough: the draws and triangles are exact):

- The old wood (`?scenario=oldWood`, 80 trees, high): the whole frame 174–258 draws and 4.1–6.4 M triangles
  (most of them the grass, the leaf cards and their shadows); with 10–16 trees on the close rung: 39–64 roots,
  43–64 brackets, up to 60 mushrooms, 430–1080 stem pieces, 4200–8500 leaves (16 triangles each), 56–93 moss
  cushions, 32–69 lichen rosettes, 13 ants drawn of 16–33 out. A fill of the pools 3–7 ms here (20–31 ms in the
  first runs and in the great forest: a hitch when the set changes, not a per-frame cost).
- The great forest (`?project=greatForest`, the fantasy world's wood, 303 trees, medium), the feature on, two
  loads: by a trunk 1102 and 1140 draws, 7.11 and 7.15 M triangles; from 30 m off 1370 and 1376 draws, 6.64 and
  6.68 M triangles; 8 trees on the close rung (22 roots, 6 brackets, 2315 stem pieces, 1630 leaves, 26 cushions,
  50 lichen, 89 ants out); the insects' step 0.18–0.25 ms. The frame time of the two loads of the same thing was
  166 and 105 ms by the trunk, 114 and 67 ms from 30 m: the machine's own spread that hour is larger than anything
  this adds, so no per-frame cost in ms can be claimed from them.
- On and off in one page (the switch flipped and the trees' batches made again; the old wood, medium, 8 trees on
  the close rung with 3248 leaves): by the old oak 156 and 153 draws on against 122 off (+31–34: the pools, and
  8 tree batches where there were 3, each drawn by the eye and the sun's map), 4.55 M triangles against 4.42 M
  (+0.13 M); from 40 m off, past the close rung, 167 draws against 147 (the batches alone), the triangles the
  same (3.04 M, 3.08 M). Frame times on / off / on again: 48.7 / 38.8 / 34.5 ms by the oak, 26.0 / 30.5 / 27.4 ms
  far off: inside the run's own spread, no cost that can be told from it. The insects' step 0.11 ms.
- Not measured: the great forest off (the on/off pass timed out in the one session that reached it), the high
  and ultra tiers' frame times against off, and a real walk (the fills' hitch as the set changes).

**Browser**: `?scenario=oldWood` (high) ready in 35–51 s, no page errors in three runs (the bark's shader
compiles: one program more per batched/unbatched bark, as before). Screenshots (treeDetail-work/shots, `b-*` the
second run): far, mid and near views; the old oak's lit side, its mossy north side with the brackets and the
roots, its fungi, the nest; the ancient oak; the ivy-clad beech and the bare one (south, north, wet); the birch,
its polypore and its foot; the pine and its resin; the spruce; the plane; the maple's creeper; the apple's
mistletoe; the snag, the stump, the log; the beech, the oak and the birch in rain. `?scenario=windowEntry` and `?scenario=dunes` (medium) load: the world built, sceneReady, no page errors (26 s and 27 s; no trees there). One session held the browser lock 26 minutes (its page load stalled and the wall-clock watchdog did not fire till the machine came back); one started without the lock by a fault in the lock script and was stopped at once (fixed). `?treeDetail=0` did not take in the one load that tried it (`?project=greatForest…`): the switch was flipped in the page instead (`TREE_DETAIL_SWITCH.on`), which is what the on/off numbers use.

**Tests**: test/treeDetail.test.js (new, 13): every kind's look; which trees share a bark material, the uniforms,
the tier's reach, the weather's side; the tier table; the ladder by distance and its hysteresis; the close set;
a tree's growths by its seed, its kind and a marker (the same when built again); fungi on the old, a nest rare;
dead wood; the seasons; north; the ants (out near the eye, both ways, on their trail, none far off, in winter or
on the lowest tier); the fire's voxels untouched; the old wood's scene. One file at a time: treeDetail 13,
insects 9, trees 3, treekinds 7, foliage 6, forestCreatures 9, pbrLook 8, qualityTiers 15, culling 9,
weatherLook 9, help 8, sceneFiles 12, projects 12, scenes 6 (the marker named there as a record without voxels); materials 6 of 7 (its budget of hand-made materials, 119, is already
passed on the base branch: 123 there and here; none added).

**Left**: the relief is a normal and a bump: no parallax, no displaced bark (close up the trunk is its 16 flat
sides); the look is noise, not scanned bark: good at a few metres, soft at a hand's breadth; the growths do not
burn as things of their own or fall with the tree; ivy stays on the bole (not out along the limbs) and does not
sway; no wasps at the nest; the ants do not react to you, carry nothing and have no mound, and are not hidden as
their tree chars; the roots, the mushrooms and the litter take the ground as level (on a slope they float or
sink); dead wood's own surface is the voxel world's (dark and smooth: only its growths are new); a growth is
placed on the round trunk's 16-sided drawing (8 sides on the low tier: up to a few centimetres off); filling the
pools takes 3–20 ms when the set changes (a walk past many ivy-clad trees could show it); mosses do not grow or
dry over the days; no birds' holes, galls or bark beetles' galleries.

## Phase FI — Culling, second pass: bounds for what a shader moves, the world's batches hidden, the far crowd by camera

(Branch `culling2`; docs/TODO.md "Next" item 38's "Left" after [EY](#phase-ey--culling-the-frustum-per-pass-empty-pools-what-the-world-hides). The API: [performance-and-rendering.md "Culling"](../engine/performance-and-rendering.md#culling-the-frustum-per-pass-empty-pools-and-what-the-world-hides-plan3-ey).)

On what EY left (141 lines in src/ still switching three's frustum test off, `frustumCulled = false`: the meshes a
shader moves, the pools EY's script did not know, the editors' overlays; the occlusion hiding figures and vehicles
only; the simulation-side skips noted, not made): the same module, render/culling.js, no second system.

**The frustum: 116 of the 141 lines gone** (107 culled by bounds of their own, 9 declared `alwaysDrawn`; 5 are
the helpers' own; 20 are in files another branch works in: see Left). Each family looked at for what moves it,
not scripted:

| family | lines | how |
|---|---|---|
| skinned creatures (apes, their fur, monkeys, the beasts' hide and plain parts) | 4 | `cullSkinned`: the sphere round the skeleton's bones as they stand, every frame, grown by the skin's reach from the bones that carry it (from the bind pose, once per geometry: the farthest a vertex is from a bone that weighs on it), by the hair's length (`hair: { attr, k }`: the coat's own attribute) and by twice what the pose moved since the last frame |
| fur shells on rigid parts, the snake, the giant spider and its lair | 10 | the shells: `cullStatic` + 1.7 × the hair's length; the snake's rings, the spider's legs, jaws and eyes, the dew, cocoons and threads: `cullDynamic` (written on the CPU); the lair's silk: its sway and shake as the pad |
| the dragon, the kraken, the phoenix, dolphins, fish | 14 | bodies, crests, wing skins and arms rebuilt on the CPU: `cullDynamic`; the dragon's limb and wing bones are rigid meshes (their geometry's own bounds were right: the line dropped); the kraken's mantle pulses by 3.5 % (`grow`), its water streams by their tops (`attr: 'aTop'`); a feather's flutter, a dolphin's bend, a fish's wag: the pad |
| hanging cloth, ropes, the frigate | 18 | cloth, frayed threads, holes, beads, rope tubes, links and pegs, flags, cables, oars, boats, shot holes, grapnel lines, the yards, lines, blocks, guns and anchors (instanced, moved every frame): `cullDynamic`; the glare of the guns by its size |
| particles and points | 31 | the GPU-moved particles (render/particles.js): the sphere round where each began (`attr: 'a0'`), padded by the pool's reach: the farthest any of them gets in its life by the shader's own motion (velocity, the air's, acceleration, drag: m in still air + m per m/s of wind), kept as they are spawned, made again when some die; impacts by their longest streak; drips, breath, bubbles, steam, spray, snow drift, wave spray, zone effects, ground marks (`attr: 'iPos'`), torpedo tracks (the waves' rise), waterfalls: `cullDynamic` with the sprite's size; the smoke's and the fog banks' points stand still: `cullStatic` |
| instanced pools | 17 | hail, ice, glass shards, loose voxels, the far crowd, office dressing, ground cover (the wind's sway), sand grains and ripple decals, the sand haze (a sheet lifted by the shader: the world's height as the pad), felled trees, sea grass and coral, webs |
| laid or lit on the CPU, or still | 8 | light shafts and patches, spell circles, puddles, the snow's sheet (its geometry's sphere is the world's), the archipelago's ground, a lightning bolt's tubes |
| editor overlays | 5 | the terrain editor's lines and preview, the topographic and wind maps, the squad's paths |

**Always drawn, by rule** (`alwaysDrawn`, 9 more: 26 in all): the first-person view model (on its own layer:
only the eye draws it), the ship's camera probe (its `onBeforeRender` is the point), a stand-in compiled ahead
(never in the scene), the ground dust's slices and the grass fur's patches (laid out round the eye by the
shader or the owner, their heights the shader's), the x-ray's full-screen tint, the environment map's dome,
the stars, the terrain editor's handles (sized in pixels). Empty, they are skipped as every never-culled thing
is (`skipEmpty` now takes the declared ones too).

New in the helpers: `cullSkinned(o, { pad, hair })`, `cullFigure(group)` and `figureCulled(fig, kind)` (a
figure drawn outside render/enemies.js: a ship's crew, a boat's, a car's occupants: each skinned part by its
bones, one look at a skeleton a frame for all the meshes it carries); `cullDynamic`'s `below` (parked points
left out), `grow`, `quads` (an indexed pool of quads: only those the draw range holds), a draw range's start, a
pad its owner changes.

**Occlusion beyond figures and vehicles.**

- **The world's surface** (render/worldSurface.js: the batches of 2 × 2 × 2 chunks, a draw each): `occludeeBox`
  by the batch's own bounding box, `boxHidden`: its 8 corners every look (what comes out from behind a straight
  edge, a ridge line or a wall's end, shows a corner first: the box's outline is convex) and the tier's
  `occludeChunks` rays more (6 on medium: two in three into the box's volume, for a window or a gap narrower
  than the box; the third to its top face or an edge), each counted up to where it enters the box (its own
  voxels never hide it), the occluders eroded as for figures. Shown: looked at one frame in eight; hidden
  after twice the hold of looks with every ray stopped, then looked at every frame and shown the frame one ray
  gets through; never within 3 m. Only the eye's draws leave it out: it still casts into the sun's map and
  stands in the mirrors.
- **Animals** (render/animals.js): `occludee` round each (its fur not moved while hidden).
- **Crews** (render/frigateCrew.js, boatCrew.js): `figureCulled`: hidden behind a quay's sheds; their parts
  culled by their bones (they were never culled at all: operator/rig.js's lines).
- **The far crowd** (render/crowdFigures.js: the city's people, a battle's far ranks, a ship's far crew):
  one instanced mesh for every camera, so by camera: `part()` writes those in the eye's view first (the eye's
  frustum of this frame, render/culling.js `EYE`, set in `beginLod`); the eye's draw takes only them
  (`onBeforeRender`, if the camera is still where they were sorted for), the sun's map and the mirrors all.

**Simulation side** (render-side work only): a hidden figure's face is left as it was (render/enemies.js: no
`setFaceState`, `setLife`, `setLookAt`); a hidden animal's fur is not moved; the far crowd's instances out of
the eye's view cost the eye's pass nothing. Not made: a hidden figure's cloth and hair (they are stepped
inside operator/rig.js, clothFigure.js and hairGroom.js: another branch's files; the hook is
`group.userData.occluded`); a hidden vehicle's wheels are a handful of matrices and its plume rises out from
behind what hides it: left as they are.

**Measured** (the laptop's integrated GPU, headless Chrome on D3D11, 1280 × 720, medium; the branch this
started from, 040a5625, served from an export of it, against this branch; a load each, the sim run to 12 s and
frozen, the default camera; a frame's draw calls and triangles over all its passes, the mean of 60 frames, the
sun's map being drawn every other one; "never culled": the visible objects with three's test off):

| scene (medium) | draw calls | triangles | never culled | hidden behind the world, from the default camera |
|---|---|---|---|---|
| armoury | 505 → 501 | 0.87 M → 0.87 M | 22 → 2 | — |
| battleFormations | 352 → 354 | 0.63 M → 0.55 M | 33 → 1 | 2 batches of 170 |
| climbGym | 254 → (362) | 0.35 M → (0.97 M) | 20 → 0 | — (the second load froze at 137 s of sim, not 12: not the same frame) |
| windowEntry | 360 → 358 | 0.50 M → 0.49 M | 24 → 1 | 1 batch of 34 |
| dunes | 97 → 94 | 0.69 M → 0.69 M | 23 → 3 | 2 batches of 54 |
| furnishedHouse | 155 → 148 | 1.20 M → 1.19 M | 25 → 5 | 5 batches of 46 |
| city | 723 → 723 | 4.01 M → 4.01 M | 28 → 7 | — |
| portCity | 228 → 227 | 1.90 M → 1.90 M | 35 → 7 | — |
| fantasy | 339 → 295 | 3.20 M → 3.02 M | 94 → 16 | — |
| suvTrack | 468 → 481 | 0.37 M → 0.35 M | 23 → 2 | 2 batches of 136 |
| seaBattle | 149 → 148 | 0.93 M → 0.93 M | 41 → 5 | — |
| clothMarket | 217 → 219 | 0.52 M → 0.52 M | 57 → 1 | — |
| fairground | 139 → 140 | 1.31 M → 1.31 M | 23 → 4 | — |
| wolfValley | 297 → 293 | 10.37 M → 10.31 M | 40 → 5 | 5 animals |

**What it says.** From the default cameras the second pass changes little: EY had already stopped drawing the
empty pools, and what is in view is drawn whatever its bounds (fantasy −13 % calls, −6 % triangles; the rest
within ±3 %). What changed is that nothing but the declared few is drawn by a pass that cannot see it: the
never-culled objects fall from 20–94 a scene to 0–16. The gain is where the eye does not see everything, the
walk below. **The frame times are not in the table**: the two sets of loads ran an hour apart on a machine other
agents were loading (a frame 21–92 ms in both, the second set mostly the slower, the armoury 30 → 40 ms with
0.4 ms of culling in it); they do not compare. The culling's own cost, measured in the page: the bounds
0.1–0.3 ms a frame (0.8 ms in fantasy), the occlusion 0.1–0.3 ms where there is little to look at; before its
rays were capped a battlefield's 87 hidden batches cost 13 ms and a valley's herd 3 ms a frame, so every kind
of look is now within a frame's budget of voxels walked (`rayBudget` 25 000, `hidBudget` 12 000, `boxBudget`
6 000: about 0.4–0.7 ms; past it a thing is shown, never left hidden unlooked at). On high, this branch only (the
other's load did not finish): windowEntry 487 calls and 0.69 M triangles, the city 1 027 and 5.43 M (EY's
table had 507 and 0.70 M, 1 051 and 5.43 M for them, by the median).

**The walk-through** (`walk.mjs`: the sim frozen and the view's clock stopped; the eye thrown to a new place and
heading every step, on the ground, on roofs and on the lowest floor inside; each jump made three times from
the same settled pose, twice with all the culling off and once with it on, the first frame after each compared;
then standing still: all on, the bounds only, all off, all off, and back; pixels more than 24/255 apart of
921 600):

| scene | poses | pixels from the occlusion | from the bounds | two like frames | most hidden | calls on / bounds only / all off | triangles |
|---|---|---|---|---|---|---|---|
| windowEntry (the office block) | 16 + 8 | 0 | 0 | 0 | 21 of 34 batches, 6 of 6 men | 197 / 203 / 283 | 0.47 M / 0.49 M / 0.69 M |
| furnishedHouse (inside and out) | 8 | 0 | 0 | 0 | 10 of 46 batches, 2 figures | 97 / 101 / 158 | 0.58 M / 0.60 M / 1.00 M |
| city | 7 | 1 | 1 | 1 | 5 of 170 batches | 363 / 363 / 658 | 3.16 M / 3.16 M / 5.21 M |
| dunes | 4 | 0 | 0 | 0 | 2 of 54 batches | 57 / 57 / 83 | 0.48 M / 0.48 M / 0.60 M |
| clothMarket | 5 | 0 | 0 | 1 | — | 140 / 140 / 245 | 0.51 M / 0.51 M / 0.81 M |
| wolfValley | 4 | 0 | 10, 3 (two poses) | 0 | 1 of 130 batches | 156 / 156 / 258 | 4.75 M / 4.75 M / 9.19 M |
| seaBattle | 3 | 81 | 56 | 72 | — | 132 / 131 / 236 | 0.81 M / 0.81 M / 1.32 M |

("All off" is the engine before EY: every bound's test off, nothing hidden.) The first frame after a jump: never
more than two like jumps with the culling off differ by (the sun's map every other frame, chunks meshed again
as the eye moves: up to 4 744 pixels between two such jumps), but for the city (673 against 168 at one pose,
with nothing hidden and no difference standing still) and wolfValley (4–11 pixels at three poses). The
occlusion over the bounds: −3 … −12 % triangles in the office block and the house, nothing in the open
scenes. The sea's own clock does not stop: seaBattle's numbers are its noise.

**What the walk found on the way**: a room seen through a window stayed hidden (22 311 pixels): the box test
took one in three of a run of Halton's points for each kind of ray, which covers a third of the box; each
kind now has its own run, and the corners are looked at every time.

**Tests**: test/culling.test.js (15, 6 new: a skinned mesh's sphere holds every skinned vertex whatever the
pose; the pools' options; no particle ever farther than its pool's reach, by the shader's own motion; a
batch's box behind a wall, through a window, over it; the batches' turns, the hold, the eye's draws only;
the far crowd by camera), and one at a time: renderCore (17), renderPerf (11), qualityTiers (15), perfTiers (4),
crowdDraw (6), peopleDrawn (8), mirrors (7), waterOptics (10), foliage (6), insects (9), softBodies (14),
clothCut (10), frigateSails (15), fireFx (11), waveSpray (11): all pass; materials 6 of 7 (the count of
hand-made lit materials in src/ is 123 against its budget of 119 on the branch this started from too).

**Left**: 20 lines still switch the test off, in files another branch works in: operator/rig.js (7: the
figure's sling, carrier, rope, beard and skinned parts), operator/clothFigure.js (3), operator/hairGroom.js (2),
operator/kitGear.js (1: a figure's kit) — culled with the figure at run time where render/enemies.js
(`cullNewParts`) or `cullFigure` draws him, so the lines themselves can become `cullSkinned` there — and
rig/animGhost.js, rig/dragon.js, rig/heli.js, rig/motionViz.js, rig/sculptPanel.js (7: the Rig's own
overlays); a hidden figure's cloth and hair still step (the same files); furniture and props are not
occludees (the furniture is nine instanced meshes for the whole world: by instance it would need the far
crowd's sort; a prop is a whole church or village); mesh occluders (a hull, a vehicle) hide nothing; a room
seen through a small opening is found by rays, not by portals: a batch seen through less than a few
hundredths of its outline can stay hidden a few frames (none in the walks measured); the far crowd is sorted
by the frustum only, not hidden man by man behind walls; 10 and 3 pixels at the screen's edge from the bounds
at two poses in wolfValley (a pad too small somewhere among its beasts, trees and ground cover: not found); the
first frame after a jump in the city (673 pixels against 168 between two like jumps, once); the high tier and
the frame times were not measured on a quiet machine; where nothing is ever hidden (an open plain) the
occlusion is cost only (within its budget): `occludeChunks: 0` saves the batches' share.

## Phase FK — Feathers on the birds: cards close up, wet, fluffed, ruffled

(Branch `feathers`; docs/TODO.md "Next" item 32, the user's words "feathers on birds with LOD". The API:
[walk-through-and-creatures.md "Feathers"](../engine/walk-through-and-creatures.md#feathers-plan3-fk).)

A bird was a painted panel at every distance: its body an egg of scallops, each wing two panels (an arm and a
hand) with the flight feathers drawn on them, the tail a fan, all in one shader (render/animals.js
`featherMaterial`). Close up it read as a cut-out. Nothing new is a system of its own: the cards hang on the bird's
own bones (its shoulders, hands, tail and body, posed by `poseBird` as before), the tiers are one table in
render/quality.js, the weather is the shared one on the creature (`a.wx`, sim/bodyWeather.js), the wind is
sim/wind.js `windAt`, the cold is sim/bodyWeather.js `chillOf`, culling is render/culling.js `cullDynamic`, the
phoenix's fire is render/flameLook.js's gain.

- **One ladder a bird** (render/feathers.js `featherRung`, by the distance × √ the bird's length; render/quality.js
  `TIER_SECTIONS.feathers`): close, within `cards` m (34 / 24 / 15 / 8 / 0 for a 1 m bird, ultra … lowest; a
  14 cm songbird's 13 / 9 / 6 / 3 m, an eagle's 31 / 22 / 14 / 7 m) the nearest `birds` (24 / 12 / 6 / 2 / 0)
  wear feather cards; mid, within `shade` m (110 / 80 / 50 / 25 / 0) the panel with the bird's state (`uFx`: wet,
  fluffed, ruffled); far, as it was. `contour` (1 / 1 / 0.6 / 0.3 / 0) is the share of body feathers and down.
- **The cards** (`featherLayout`): each wing's primaries (10; 9 on the songbirds, the starling and the swallow)
  fanned from the wrist to the tip, the outer ones notched (an eagle's and a buzzard's fingers), the primary
  coverts; the secondaries (9–14) and a row of greater coverts over them; three tertials; the tail's 12–14
  feathers fanned by its spread (a swallow's fork and a cock's sickles longer: `B.fork`); the contour feathers in
  rows over the body and the down under them. Hung on the shoulder and the hand, the flight feathers spread and
  fold with the wingbeat (the arm's and the hand's scale on the upstroke); folded they turn to lie along the wing
  as it lies along the back. A card's matrix in its bone's frame is kept while its shape stays (a key of the fold,
  the spread, the scales and the state in 1/40 steps): a frame is one product a card. The panel gives its flight
  feathers and tail to the cards (`uFx.x`). One instanced draw, 24 triangles a card, the outline, barbs, shaft,
  tip, bars, fringe, spot and sheen cut and painted in the fragment.
- **The state** (`featherStep`, pure, `FEATHER_FX`): ruffled by the wind (lifting them on the ground, laid flat in
  flight), kicked by a landing, a hit (`a.hurtT`), a gust (the wind rising > 2.5 m/s a second), the shake;
  preening holds them up. Wet (`a.wx.wet`): darker, glossy, the barbs stuck into strands, drooping. Fluffed in the
  cold (`chillOf` 6 °C warmer than a man's), more asleep, at once sleeked when alarmed; the body rounder.
- **Plumage** (`plumageOf`, `cardColours`): by species (a crow's sheen, a gull's black tips and white spots, a
  pigeon's bars, the eagle's golden nape, the buzzard's and the owl's barred flight feathers, the great tit's and
  the chaffinch's wing bars and white outer tail), by sex (`maleOf`: the hen chaffinch dull olive and buff, a
  female swallow's shorter streamers, a cock's gold hackles and green-black sickles) and the winter (the season's
  coat when built: a starling's white-spotted dress, a gull's streaked head).
- **Poultry**: `chicken` (models/animal.js: hens and a cock, his coat `rooster`; `grounded`: at a fright they
  run off with their wings flapping, sim/animals.js and render/animals.js; a comb and wattles; they roost at
  night, sim/animalLife.js). **Perched** (Animal › Perched: a bird stays on its rock, post or stump until
  frightened; a soaring bird set down rests a minute or two first).
- **The phoenix** (render/phoenix.js): its flame feathers' heat and its glow by the flames' gain (`FLAME_GAIN`,
  `adaptFlame`), blown downwind and fluttering faster in a gust (`windAt`), guttering in rain with steam;
  models/phoenixPerch.js a tame one on a pillar (ai/phoenix.js `f.tame`).
- **The showcase** `aviary` (*The aviary*): a golden eagle on its rock, a buzzard on a post, songbirds by a
  hedge, hens and a cock in a yard, a tawny owl on a stump, crows, pigeons, a flock of starlings, a phoenix on its
  pillar; 4 °C and a breeze (fluffed, ruffled); its card and Help topic (73 cards); public/examples/aviary.

**Cost** (headless Chrome on the laptop's GPU, 1280 × 720, the machine shared with other agents' runs; the draws
and triangles are exact, frame times could not be told from the run's own spread). In the aviary looking over the
yard and the hedge (9 birds within the card reach on high), the cards on and off in one page:

| tier | birds with cards | cards | draws on / off | triangles on / off | feathers' CPU a frame |
|---|---|---|---|---|---|
| ultra | 9 | 2118 | 534 / 532 | 5.80 M / 5.69 M | 0.4–0.6 ms |
| high | 9 | 2118 | 534 / 532 | 5.60 M / 5.49 M | 0.5–0.7 ms |
| medium | 4 | 712 | 470 / 468 | 4.98 M / 4.93 M | 0.7–0.9 ms |
| low | 2 | 302 | 284 / 282 | 3.64 M / 3.61 M | 0.3–0.7 ms |
| lowest | 0 | 0 | 276 / 276 | 3.58 M | ≤ 0.1 ms |

The cards are one draw in the eye's pass and one more pass (+2 draws), 24 triangles a card in each (+51 k /
+101 k triangles at 712 / 2118 cards); no shadow pass (they cast none). Far off (the starlings' flock and the yard
from 40 m) no bird is on the card rung: 0 cards, 13 birds shaded, 0.2 ms. In node, 12 birds on the high tier (2844
cards) take 0.6 ms a frame (1.9 ms before the cards' matrices were kept in their bones' frames).

**Browser**: `?project=aviary` (high) loads, the world built and `sceneReady` ready, no page errors in four runs;
`?scenario=windowEntry` and `?scenario=dunes` (medium) load with no page errors. Screenshots
(feathers-work/shots, `av3-*`, `av4-*`): the eagle perched, gliding from above and below, landing with its wings
up and its primaries fingered, in a gale and in rain; a robin; the hens and the cock (in wind, wet); the owl; the
phoenix (dry and in rain); the flock far off.

**Tests**: test/feathers.test.js (new, 9): the tier table and the ladder; the budget, nearest first; the state
(wind, flight, a landing, a hit, a gust, preening, wet and drying, the cold, alarm, sleep); plumage by species,
sex and winter; the layout for every bird; the cards drawn by the budget in one culled draw, none on the lowest;
the panel's uFx by the rung; the flight feathers spread in flight and stacked sitting; poultry. One file at a
time: feathers 9, animals 17, drawCalls 11, qualityTiers 15, culling 9, animalLife 16, phoenix 7, phoenixrig 7,
forestCreatures 9, insects 9, weatherLook 9, help 8, sceneFiles 12, projects 12, scenes 6.

**Left**: the cards cast no shadow of their own (the panel's body and wings do); no cards on the head and neck
(the panel's scallops there); a feather is a cut card with painted barbs, not separate barbs (no light through a
feather against the sun); no moult, broken or shed feathers (a hit sheds none); the down is seen only where the
contour feathers lift; the wind's strength ruffles them, not its direction (no parting on the windward side); no
preening of a feather through the beak; the bat on a bird's body stays bare; chickens cannot flutter up onto a
perch; the phoenix's flames are its own cards (not the bird cards); the look is stylised, not yet AAA (see the
verdict in the report).

## Phase FM — The MCP assistant: Ollama and MCP clients in the editor

(Branch `mcpAssistant`; docs/TODO.md "Next" item 37, the user's words "MCP to hook Ollama to the engine". The
API and the setup: [editor-and-tools.md "The AI assistant"](../engine/editor-and-tools.md#the-ai-assistant--assistant-ollama-and-mcp-plan3-fm).)

A model asked about what is marked in the editor ("rig this", "make a clip of him climbing", "paint this wall as
old brick", "place a forest here") acts through the editor's own commands, every change previewed and applied as
one undo step. Nothing new is a system of its own: the tools call the editor's `snapshot` / `rebuild` / `select` /
`doUndo`, the Terrain mode's strokes (models/terrainLayer.js `applyStroke` on the terrain's brush layer, the Plant
brush's `FORESTS`), the agents' library (ai/agents.js `normalizeAgent`), the clips' (ai/customAnims.js `newClip`,
`saveAsClip`, `installCustom`), the film script (cinema/filmScript.js), the help (help.html's topics).

- **One table** (src/editor/assistantTools.js, data only): 34 tools, each a name, a title, a description, a JSON
  schema and a kind — `read` (12: getScene, getSelection, describe, listObjectTypes, listAgents, getAgent,
  listMaterials, listClips, getFilmScript, getWeather, screenshot, help), `view` (8: select, setMode, play, pause,
  undo, redo, applyPreview, discardPreview), `edit` (14: placeObject, moveObject, deleteObject, setParams,
  setMaterial, paintTerrain, placeForest, setWeather, setTime, setAgentKit, setAgentBody, setAgentVoice, makeClip,
  editFilmScript). The same table is MCP's tools/list (`mcpTools`, with readOnlyHint) and Ollama's tools
  (`ollamaTools`); arguments are checked against it (`checkArgs`).
- **Preview, apply, undo** (src/editor/assistantApi.js): an edit plans its change on a copy of what it changes (the
  scene as undo keeps it; a library) and returns what would change (a summary, the fields before and after, a
  `previewId`) and a ghost in the view (editor/assistantGhost.js: a cyan box where an object would go, red where one
  would go away, rings where a brush paints); nothing changes. `apply: true`, `applyPreview` or the pane's Apply runs
  the same plan on the real thing between the editor's `snapshot()` and `rebuild()`: one undo step. A library's
  edit (an agent's kit, body or voice; a new clip) is an undo entry of its own on the same stack
  (`Editor.pushUndo({ undo, redo })`; `doUndo` / `doRedo` call it). A refused edit leaves no undo step.
- **The pane** (🤖 Assistant beside ? Help; editor/assistantPane.js): a chat with a local Ollama (127.0.0.1:11434,
  the model from /api/tags), its tool loop in the page (editor/assistantOllama.js `chatLoop`: the system prompt
  with the selection, tool calls done and fed back until it answers), each call and its preview shown with Apply /
  Discard; by default the model only previews, "Apply … without asking" gives it `apply`. Ollama not running: the
  pane says so and how to start it. A base that is not this machine is refused.
- **The bridge** (scripts/mcp-server.mjs, no dependencies): an MCP server over stdio (JSON-RPC 2.0, newline
  delimited: initialize, tools/list, tools/call, resources/list, resources/templates/list, resources/read, ping;
  protocols 2025-11-25 … 2024-11-05) for Claude Code, Claude Desktop or an Ollama MCP client; its calls go to the
  editor page over 127.0.0.1:5245 (server-sent events out, POST replies back: editor/assistantBridge.js), which the
  user connects in the pane with the token the bridge prints. Refused: no token, another host name (DNS
  rebinding), another site's origin; bound to 127.0.0.1 only. `bridgeStatus` says whether a page is connected and
  how to connect it; "Confirm each change" makes a client's `apply: true` wait for the user's Apply. Resources:
  engine://scene, engine://selection, engine://film-script (from the page), engine://help and
  engine://help/{topic} (help.html, read by the bridge).
- **Room for** TODO 43 (annotations read as context: a `read` and an `edit` tool on the scene's notes) and TODO 49 (now [FEAT-4](features-plan.md#open-requests))
  (models from text or photos: `edit` tools on the model library, each step a preview to review).

**Browser** (headless Chrome, `?scenario=windowEntry&mode=edit`): the editor loads with 🤖 Assistant; the pane says
Ollama is not running (none on this machine) and how to start it; the bridge started from node (its own
scripted MCP client over stdio: initialize, tools/list → 35 tools) and the page connected through the pane's
fields; getScene, select, getSelection, placeObject previewed (the ghost in the view, 15 objects still, no undo
step) → applyPreview (16 objects, the crate selected, one undo step) → undo (15, none); the screenshot tool (an
image), engine://selection; a forest's preview ring. `?scenario=windowEntry` and `?scenario=dunes` load with no
page errors (world built, `sceneReady` ready). Screenshots: mcpAssistant-work/shots `ai1`–`ai9`.

**Tests**: test/assistant.test.js (new, 9): the table's schemas; read-only tools change nothing; a preview
changes nothing, applies as one undo step, undo restores; every edit (material, move, params, delete, weather,
time, the brushes on a terrain, a forest with and without one, the film script) and every step undone back to the
start; the libraries' edits (kit, voice, body, a clip) undone and redone; "confirm" from the bridge; the Ollama
loop on a mocked fetch (and Ollama down, a non-local base refused); the MCP server over stdio with a fake page
(and strangers refused: no token, another origin, another host); the help topic. One file at a time: assistant 9,
help 8, projects 12, sceneFiles 12, rigAgents 9, agentKit 12, terrainMode 12, filmScript 9, editorStages 7,
groupsStage 5, culling 16.

**Left**: rigging a model is not a tool ("rig this" sets an agent's kit, body and voice and opens him in the
Rig; the Rig's skeleton fitting is its own); a clip's poses are keyed in the Rig (makeClip makes a copy of a
clip, or a blank one); no tool moves the camera; replies are not streamed; the bridge's Streamable HTTP transport
is not served (stdio only); Ollama not tried live (not installed here: the loop is tested on a mock).

## Phase FL — Water with weight and force: flow that pushes, containers that fill, wheels, a sluice, a hose

(Branch `waterForce`; docs/TODO.md "Next" item 31, the user's words "Water: voxel? > weight, force? (water flow
mechanics, filling of bucket)". The map and the API: [weather-sky-water.md "Water with weight and
force"](../engine/weather-sky-water.md#water-with-weight-and-force-simwaterforcejs-plan3-fl).)

**What there was (the map).** The voxel water (sim/water.js, sim/simulation.js `structure`) is a cellular
automaton: a water voxel has a fill (`fuel`) and moves a cell down or sideways by chance, with no velocity, so it
has no momentum to give. The momentum was elsewhere: the rivers (sim/river.js: v = Q / A at each station), the
whirlpools (sim/stirrers.js), and the rain's and a flood's water on the ground (sim/rainPuddles.js +
sim/runoff.js: a shallow-water sheet on the column grid, the local inertial equations, a discharge per face, so a
real velocity per column), but `waterStirAt` (the one current) read only the first two, and waterBody's
`flow` with it. The bodies in the water (physics/forces.js `buoyancy`: Archimedes over sample points, a linear
drag) were dragged by their own velocity, never by the water's. The mill's wheel (sim/river.js `stepMill`) was
the one mechanism: an undershot wheel's one degree of freedom, the current's drag on its paddles. Containers,
spouts, jets pushing, gates: none (the fountain's drops, sim/zoneWater.js, carried kg and velocity but hit nothing).

**Built (one engine: no new water).**
- The sheet's own current in the one current (`waterStirAt`, capped at twice its wave speed): every floating,
  wading or dragged thing, the blood in the water, the bubbles, waterBody's `flow` and kind (`sheet`) read it.
- `buoyancy({ flow, cd })`: the drag by the velocity relative to the water and the form drag of the part under,
  ½·ρ·Cd·A·|u − v|·(u − v) (kept from overshooting a step); both physics worlds' generators pass `waterFlow(w)`.
- sim/waterForce.js: the laws (`hydrostatic` ½ρgb(d₁² − d₂²), `hingeMoment`, `formDrag`, `sloshOmega`,
  `heldVolume` of a tilted open container); containers (furniture pieces with `holds`: bucket, water butt,
  tipping trough on a HingeJoint with a counterweight) filling from spouts, jets, rain and the water over their
  rim, weighed (the body's mass and its water's weight at its middle, the free surface's shift, the first slosh
  mode), pouring over the lip as a weir; spouts (`w.spouts`: a stream's arc to a container, a wheel's buckets or
  the ground's sheet); the jets' drops giving their momentum to bodies and men (`JET.knock` N held: knocked over by
  sim/flung.js); sluice gates (`w.sluices`: the leaf voxels holding the sheet back, let go by time or latch,
  swinging on their hinge, a flushing gate shutting again and its feed refilling the pond); the flood waking what
  it reaches and a car's lift and drag (`carWater`).
- sim/river.js: an overshot wheel (`kind: 'overshot'`: the weight of the water in its buckets, −g·R·Σ m·cos a)
  and any wheel reading the sheet's surface and current; its load (`damping`) is the work it drives.
- models/waterWorks.js: spout, hoseJet, sluice, waterWheel, tipFrame; furniture pieces crate, bucket, waterButt,
  tipTrough. render/waterForce.js (buckets, butts, the water in them, streams in the waterfall's falling-water
  look, the sluice's leaf), render/waterworks.js (the overshot wheel's buckets and their water).
- The showcase **Water works** (`?scenario=waterWorks`, example project `waterWorks`), test/waterForce.test.js.

**Costs** (node, the showcase 48 × 44 m at 0.25 m): stepWaterForce 0.1–0.4 ms a step (3–4 ms the step a
reservoir is laid); the sheet's flow while the pond surges over the yard ~2.7 ms a step on average (it steps 4
times a second over its wet box); the scene ~13 ms a step against ~12.5 without its water works. Nothing runs in
a scene without spouts, containers, sluices, push jets or water on the ground. No new grid: the sheet is the
existing column field, the tiers' (render/quality.js) water budgets untouched.

**Left.** The voxel water itself still has no velocity (a pond's voxels push nothing; a breach's flooding is
cellular): the moving water that pushes is the sheet, the rivers and the whirlpools. The sheet is 2.5-D: what
spans over a column (a beam, a bridge) is its floor, so a gate's frame has no beam. Containers are furniture
pieces (no voxel tubs); a container floats by its solid parts (its hollow's lift not counted); the water in a
tipped container is drawn level only up to ~55° (then hidden). The wheels are the mills' one degree of freedom,
not hinged bodies in the physics world (the same law, cheaper); no turbine yet; a wheel's power goes nowhere (no
millstones or saws driven). A parked car is shoved (~0.7 m by the showcase's surge), not floated away. Hydrostatic
pressure acts on sluice leaves only (not on a dam's or a hull's voxels: they do not move). The hose's push is by
drops (12 a kg): coarse at the edges of the stream.

## Phase FN — Annotations: notes in the world, for the user and the assistant

(Branch `annotations`; docs/TODO.md "Next" item 43. The design: [assistant-architecture.md](../engine/assistant-architecture.md#spatial-annotations-plan3-fn-built-in-the-engine);
the API: [editor-and-tools.md "Annotations"](../engine/editor-and-tools.md#annotations--note-plan3-fn).)

Notes placed in the world and the editor — pinned to an object, a place on the ground, a part of a rig, a moment
of a clip or the film — with a short text and, if wanted, a sketch, kept with the scene; the assistant (FM) reads
them with what they point at, answers or acts on them, and leaves its own. Nothing new is a system of its own: the
notes are a field of the scene, their edits entries on the editor's undo stack, the assistant's tools rows of its one
table, the pins culled by render/culling.js.

- **The data** (src/editor/annotations.js, no DOM, no three.js): `scene.annotations`, left out while empty (an old
  file loads and saves unchanged). A note `{ id, target { kind, ref, offset, part?, time?, place? }, position, text,
  sketch { strokes [[u, v]…], size }, author user | assistant, status open | question | done, created, updated,
  thread [{ author, text, at }] }`. An object's note names it by a `uid` the note gives its node (kept in the file; a
  duplicate's taken off) with an offset in its frame: it follows the object moved or turned, and stays where it was
  last seen when the object is gone; a terrain note is re-laid on the ground (raised, dug); rig parts by bone or
  region (`RIG_PARTS`); a clip's or the film's moment by ref and time; a world of places' notes by their place.
- **Undo**: `changeNotes(editor, label, fn)`: a copy changed, put in place whole, one entry of its own on the
  editor's stack (`pushUndo`), the world not rebuilt; mixed with the scene's own steps.
- **The editor** (src/editor/annotationsUi.js): 📌 Note in the Scene's tools, a click on an object or the ground; the
  note's panel (text, ✎ Sketch on a pad, status, the thread and a reply, Save, ✔ Done, ✕ Delete, ⌖ Go to); the list
  under Edit world's objects, by status and author, a click flies the camera to it; pins: a sprite of the label (the
  mark, the text, the sketch), 0.45 m + 3 cm a metre away (at most 3 m), hidden past 90 m, faint when the voxel world
  hides it (`rayBlocked`, a few pins a tick, those in the eye's frustum `EYE`), a click opens it.
- **The assistant**: `listAnnotations`, `getAnnotation` (read: the note and what it points at, the object described
  in full, the selection), `addAnnotation`, `replyToAnnotation`, `resolveAnnotation` (edits of the libraries' kind:
  previewed with a ring where it goes, applied as one undo step, authored `assistant`); 39 tools in the table now. The
  open notes near the selection go into the Ollama pane's system prompt; MCP clients read `engine://annotations`
  (the bridge's resource, the page's `listAnnotations`); the server's instructions say to answer or act on the notes
  and leave a done mark or a question.

**Tests**: test/annotations.test.js (8): a note made sound; the scene file's round trip (an old file unchanged); a
note following its object moved and turned, the object gone, the ground under a terrain note, the pins' size; the
edits and filters, the prompt's context; the user's add, edit, resolve and delete each one undo step among a scene's
own, no rebuild; the tools' schemas; the assistant's notes previewed (nothing changed, not even the uid) and applied,
read with what they point at, a reply, a resolve, undo; `engine://annotations` and the tools through the real bridge
and the page's own BridgeClient over a real AssistantApi.

**Browser** (headless Chrome, `?scenario=windowEntry&mode=edit`): 📌 Note and a click on the office block (n1, pinned
by its uid, offset in its frame) and one on the ground (n2, terrain); the list (2 rows), 2 pins; a sketch on n2 and a
click on its pin opens its panel; the block moved 3 m by the assistant's moveObject: its note from x 14.81 to 17.81;
through the page, listAnnotations, getAnnotation, addAnnotation previewed (2 notes still) and applied (3, authored
assistant, on a window), resolveAnnotation, the context for the prompt, undo and redo of the resolve; the scene file
saved, the page reloaded (no notes), the file opened: 3 notes, 3 pins, 3 rows, their statuses kept.
`?scenario=windowEntry` and `?scenario=dunes` load with no page errors (`sceneReady` ready).

## Phase FO — The round-5 look problems: the hands at the aimed pistol, water on the land, the terrain showcase

(Branch `backlogLook`; docs/TODO.md "Known problems", the browser check round 5 of 2026-12-02: first person, water
on the land, the Terrain CW showcase.) Each was looked at again in a headless GPU Chrome before anything was changed,
the same cameras before and after (%TEMP%\claude\backlogLook-work\shots\). Several had been fixed on 2026-12-02 by
the round-5 fixes (fixR5render) without the TODO being struck; what was left, each in the shared code:

- **First person, the pistol aimed** (walk/viewModel.js `ELBOW_PISTOL`, `VM_HOLD`): the elbows were back towards
  the eye and only a little down, so both forearms ran along the line of sight over the hands: the sleeves filled the
  lower third of the view (13 % of it, measured on the sculpted figure in node: `buildViewModel` rasterised), the
  pistol's back a sliver over them. They fall away to the lower corners now (down and out), the pistol at 0.56 m: the
  hands and the grip over a V of sleeves (~8 %). The gloves, both hands at the hip, the pistol's shape and the readout
  low on the left were already right (5f7f7d2e, ET); the same on medium and high (the finer sculpt only on high and
  ultra). test/playerView.test.js.
- **Water on the land** (render/rainPuddles.js): the sheet was one smooth surface already (bc6b774e), but a plain
  filling or draining has its columns wet and dry by turns and drew as squares; `puddleSheet` now also draws a rim of
  the dry columns round the wet (their outer corners on the ground, no water: `cover` 0), the sheet fading out across
  it: one sheet, soft edges. Its light is the shared water look (render/waterOptics.js): with the scene copied behind
  the water (`wRefrOn`), the ground under it bent by Snell's law and dimmed and tinted over the light's path by its
  depth, its own scattered colour where deep, the sky and the scene in it by Fresnel; drawn straight to the screen, the
  same as one blend (its body by its depth, where it had been a dark film half let through at any depth). The earth it
  carries is its turbidity; only near the most a flow carries (RUNOFF.maxConc) is it drawn as wet earth (from a
  quarter of that it had been opaque brown: the water works' surge, a fifth earth by volume, read as mud or gravel);
  its foam in streaks along the flow, not flecks. test/rainPuddles.test.js.
- **The grey see-through V at high tide** (render/waterSurface.js `drownedBySea`): at a spring tide's high water on
  terrainWater the sea's surface stands over the river (3.1 m over its 2.25), and the river's own sheet was drawn
  under it, the channel's V seen through the sea's. Water of the scene's own under the sea's level is left to the sea
  (not a ship's own sea: what floods in a hull is drawn); the sheet is made again as the tide moves by 5 cm.
  test/oneWater.test.js. The low tide's canal between meadows was the shore skirt's (85dffc58): seen, the sea to the
  horizon.
- **The snow peak's dotted band** (render/snow.js `SNOW_LAND`): rows of diamond holes along the steep peak's
  terraces, the rock through them: the snow's quads were joined over steps of two voxels at most on the ground; on the
  land itself (rock, earth, sand, ice: not a tree's wood) over steps of up to four now, the snow on the drawn slope. Not
  over a wall. test/edgeSnow.test.js. (The stair-steps went with the glacier as firn, 39c3f12a; the outlines on the
  crowns with `groundTopAt`, 99ad4946; the patches' edges with the pebbles as gravel, 1acb62a8: all seen.)
- **The volcanic area's grey slabs** (render/pbr.js): its tephra was drawn as the fire's soft grey ash, which is no
  ground layer, so its terraces stood as pale flat slabs round the cone; drawn as gravel now (loose stones on the
  ground's smooth field), dark by its own colour (`TINT_OF_SIM`). The glow from the cracks was 39c3f12a.
  test/terrainCharacter.test.js.

**Costs** (medium, headless GPU Chrome, mean over 40 frames; ms noisy there): the ricochet range in first person 62 →
61 draws, 503 k triangles either way; terrainWater's flood 80 → 81 draws, 1.367 → 1.380 M triangles (+1 %: the rim),
waterWorks' yard 242 → 241 draws, 2.61 → 2.59 M; the Terrain CW showcase's snow peak 209 draws either way, +1.5 k
triangles (0.04 %). No new draw, texture or pass; the sheet's one more vertex attribute.

**Left.** The water works' surge is a mudflow in the simulation (sim/runoff.js erodes the yard's grass to ~20 % earth),
so it is drawn as very muddy water: tan, the sky in it only at a low look. The gloves at the aimed pistol read as smooth
coyote mitts, not fingered hands. On terrainWater a spring tide's high water (3.1 m) drowns the whole plain (2.5–2.75 m):
the scene's land lies under it.

## Phase FP — The backlog verified

(Branch `backlogVerify`; docs/TODO.md "Known problems", "Next" and "Verification". Beside it FO, the look items of round 5.)

The older backlog checked against the code and the browser before new work: what later phases had done struck with where,
what is still open given its status, the features only ever tested in node looked at in headless Chrome (each scene loaded,
the camera placed in the sim's frame, events and probes run from the page, captured), and what was found fixed where the
cause was local or written down as its own item.

- **TODO's known problems:** "One engine for all scenes": the event list (DZ), the renderer lifecycle (EA), the dynamic
  lights (EA; no `PointLight`/`SpotLight` made outside render/lightRig.js), the random numbers (DZ; but sim/treeDetail.js's
  own LCG), the glass shards (EA) and the quality tiers (EA; the metre LODs left) struck; only *Poses and frames* open. The
  headers whose items were all done struck: armourRange (the sand's marks: DT's `trackGround`), arena and dojoYard, the
  stability hazards, dunes, rainyYard; Next 4, 9, 10, 14 and 19.
- **Fixed:**
  - *Waves over a village street* (sim/waveSpray.js `findWaterline`): the sea at the still level was seeded from every
    empty cell at the world's edge, covered or not; in the harbour village a void under the ground reaching the west edge
    was taken for the sea, its sides for faces, their surges over the street ("A wave breaks over you!" in the walk). Seeded
    now only where open to the sky; under a pier or a quay's deck is still joined to the open water.
    test/waveSpray.test.js "a void under the land that reaches the world edge is not the sea" (fails on the old code).
  - *riverPatrol's opening camera* stood in a tree's crown, its leaves filling the view: moved to (63, 8, 58), the camp,
    its fire, the patrol, the river and the jetty in the frame.
- **Seen** (captures in %TEMP%\claude\backlogVerify-work\shots\): winterPass's cars lapping (the exhaust, the van in the
  side wind, the bridge; the hill road still stepped: its cause written in the TODO), winterMorning's yard; the sound
  paths in the walk (a board's creak from `stepOnBoard`, a case's tick from a `brassTick`, the suppressed and the open
  report: the scene's AudioContext running, each mix call made, no errors); squadRange's cases lying on the ground and the
  walls (120 after 25 s, 415 ticks; no magazine dropped yet); Groups: the stage, Place (the panel the group's), Play with
  its men; the great forest's opening view (on the path; no dark band in the fog at medium), its 60 animals; the spider
  forest's web and cocoons, the ape glade's troop; the sea battle at its start and at ×40 (12 minutes in: both ships drawn
  whole, crews, sails); the city's road markings, crossings and gravel roofs; the reef from above; faceGallery's and the
  tavern's faces close up (the crying and the scarred sitters as designed); the smithy.
- **Found, written down** (TODO "Found by the backlog's browser check"): a scene with people rebuilt by an edit draws its
  voxel cubes for 10–30 s while its surface meshes again; the sea battle's opening view (specks a mile apart) and a ship not
  drawn 3.9 km out; faceGallery's sitters' forearms through each other, their shirts' holes (Cloth); a harbour's water is
  the open sea's (the overtopping surge on the village quay).
- **Not reached** (left in the Verification list): sculpting with the bare body and the wheel zoom, the new bikes, Objects'
  import and export, the dog's scent (no scene shows it), voyages and a shipyard repair, the intro at speed, the forest
  floor, hail, the castle's court, the submarine, the feast, the scanned sets close up, the discrete GPU, most of the
  older list.
- **Wanted, noted only:** automated screenshot comparisons and frame-time budgets per scene; a profiler view in the app.

**Tests**: test/waveSpray.test.js (12), test/hullSpray.test.js (11).

**Browser**: every scene above loaded in headless Chrome with no page errors; after the fixes riverPatrol, tavernInside's
walk, `?scenario=windowEntry`, `?scenario=dunes` and seaSpray load with no page errors (`sceneReady` ready).

## Phase FQ — The feathers modelled as the fur is: barbs, shells, light through the vane

(Branch `featherFur`; docs/TODO.md item 32's "To reach AAA", the user's words "to get it to AAA the feathers need to
be somewhat like the fur modelled". The API: [walk-through-and-creatures.md "Feathers"](../engine/walk-through-and-creatures.md#feathers-plan3-fk).)

FK's feather cards were flat, hard-edged painted shapes: no light through them, no shadows, the head bare, the
coverts round discs, the raptor's arm the panel's blocky cells. FQ makes each card a feather the way the fur is
made, on FK's ladder and in FK's one instanced draw; nothing beside the engine: the fur's shading chunks
(render/furShade.js `FUR_FRAG_LIGHT`, `FUR_FRAG_COLOUR`, `CREATURE_WX`), the material from render/materials.js
(`matUnique` + `patchShader`; its shadow a `MeshDepthMaterial` patched the same way), culling by
render/culling.js `cullDynamic`, the tiers in render/quality.js.

- **The barbs** (render/feathers.js `featherCut`, in the fragment and in the shadow's): a rachis (paler, stout on a
  flight feather, narrowing to the tip) with its barbs grown along both vanes as strands slanting tipward at ~45°,
  hooked by their barbules into a closed vane. The vane **splits** open between two barbs (a V from inside the vane
  to its edge) here and there, more where ruffled and after a hit (`featherStep`'s `split`: +0.8 a hit, +0.12 a
  hard landing, zipped again over ~25 s, ~2.5 s while it preens); its edge **frayed** barb by barb; a contour
  feather's root loose down; **the down** all loose curling strands; **wet** barbs stuck into clumps a few to a
  vane (seen at any range), the vane open between them. The barbs are drawn by their size on screen (`fwidth`)
  and only on the nearest birds (`barbDetail`: the nearest `near` card birds within `barbs` m × √ its length,
  faded over the last 30 %); farther, FK's faint streaks.
- **The shape by kind**: a flight feather's narrow leading vane, an outer primary's emargination (stepped in at
  half its length), its trailing vane notched; tail feathers long with near-even vanes; coverts and contour
  feathers narrow at the root (under the row in front) widening to a broad rounded tip, a covert never wider than
  0.6 of its length (no discs); the card arched across (a contour feather cupped most) and bent along, its normal
  with it (4 × 5 quads, 40 triangles).
- **Shells** (the fur's way, render/furGroom.js): on those nearest birds their body, head and neck feathers and the
  down are drawn again `shells` times, each lifted along its normal (to 1.2 % of the bird's length), only the
  barbs' strands and fewer the higher: the plumage has depth at its edges.
- **The light**: the fur's anisotropic highlight along each barb (two lobes) and its scatter; its wet (darker,
  glossier) and snow (`CREATURE_WX.y` on the backs); **light through the vane** by its kind (a flight feather's
  most, the down's least) and its colour (dark, melanin-laden feathers far less, the rachis none), most looking
  into the light: a wing glows against a low sun; **structural colour** (a thin film's by the angle seen:
  `plumageOf` `iri`, `iriHue`, `neckIri`, `neckHue`, `tailIri`): a starling all over with a green neck, a crow's
  blue, a swallow's steel blue, a pigeon's neck, a cock's sickles; each feather a little its own shade; a small
  bird (< 0.32 m) a faint rim of the sky's light against the grass.
- **Shadows**: on high and ultra each feather casts its own (its shape, splits and clumps in the shadow map; the
  shells none).
- **More feathers** (`featherLayout(…, extra)`, the tier's `head`): the median and lesser coverts in rows over the
  arm and the marginal coverts along the hand, the underwing's coverts (face down, their own colour `underC`,
  tucked away folded), the head's small feathers (none over the eyes or the beak's root; a great tit's white
  cheeks and black cap, a robin's orange face; the head under them takes their colours: render/animals.js
  `uHeadC`, `uHeadT`) and the neck's two rings. The arm's panel is shaded by feather, not by a grid of cells, and
  has more steps along its span (8 and 10).
- **The wind's way** (`featherStep` `wdx`, `wdz`, `windK`, in the bird's own frame, eased): it lifts the body
  feathers it gets under (from behind), lays them flat from ahead, leans them over downwind; the down shows where
  it gets under. The cold lifts them less than FK (the fullness of the body shows it).
- **The pool** packs the card birds one after another (FK drew a fixed 260 a bird, empty ones scaled to nothing),
  then the shells: `featherCap` = `birds` × 400 + `near` × `shells` × 220.
- **The ladder** (render/quality.js `feathers`, ultra / high / medium / low / lowest): `head` yes / yes / yes / no /
  no; `barbs` 14 / 9 / 5 / 0 / 0 m (× √ the bird's length); `near` 4 / 3 / 1 / 0 / 0; `shells` 2 / 2 / 1 / 0 / 0;
  `shadows` yes / yes / no / no / no; FK's `cards`, `birds`, `contour`, `shade` as they were.
- **The phoenix's pillar** (models/phoenixPerch.js) is polished marble: sim/materials.js `marble` (white, grey
  veins; like limestone in a fire), render/patterns.js `marble` (clouded, veined, flat relief), not FK's dressed
  limestone blocks that read as brick.

**Cost** (headless Chrome on the laptop's GPU, 1280 × 720, the machine shared with other agents' runs: the draws and
triangles exact, the milliseconds noisy). In the aviary looking over the yard and the hedge (9 birds within the card
reach on ultra and high), the cards on and off in one page (the shells, a pool of their own, stay on in both: they add
40 triangles each, in the eye's pass only):

| tier | card birds | cards | shells (near birds) | draws on / off | triangles on / off |
|---|---|---|---|---|---|
| ultra | 9 | 3412 | 1200 (3) | 412 / 402 | 7.10 M / 5.73 M |
| high | 9 | 3412 | 800 (2) | 414 / 402 | 7.14 M / 5.50 M |
| medium | 4 | 1220 | 122 (1) | 338 / 336 | 4.98 M / 4.88 M |
| low | 2 | 302 | 0 | 152 / 150 | 3.61 M / 3.58 M |
| lowest | 0 | 0 | 0 | 144 / 144 | 3.57 M |

A card is 40 triangles (FK's 24), a bird 150–400 cards with its small feathers: the eye's pass carries 3412 cards in
136 k triangles; on ultra and high the cards also go into every shadow pass (their own shadows), which is most of the
+1.4–1.6 M. Medium and low have no feather shadows: +2 draws, +24–97 k triangles. FK's same view: +2 draws, +101 k
triangles on high. The flock far off: no bird on the card rung, 0 cards. The feathers' CPU a frame (node, 12
buzzards on high / 24 eagles on ultra): 1.4–2.8 / 2.2–4.3 ms by the run, wind or still (FK 0.6 ms for 12 birds); a body feather's lift is rebuilt on its bird's turn every third frame, so a gusty wind does not rebuild them
all each frame. In the browser 0.5–10 ms by the run (the machine loaded).

**The look** (featherFur-work/shots: `b1-*`, `b2-*` before (the base's files served beside, the same page and
cameras), `a1-*` … `a4-*` after; FK's cameras and closer ones): close up the vanes are fibrous now, barb strands
catching the light, split and frayed at their edges, and the eagle's body reads as feathers rather than FK's painted
discs; the head is feathered (a robin's orange face, the eagle's golden nape) instead of a bald painted sphere; seen
from under against the low sun the wing glows warm with its bars showing through, where FK's was a dark silhouette;
the arm's grid of cells is gone under the small coverts; the pillar is marble. **Not AAA yet**: at a metre the
plumage still reads as layers of like cards (rows banded by their lift and shading, a shingled look on the small
birds), with no occlusion between the layers; from above the eagle's small coverts read as rows of planks; a few
feathers at the back of the crown stand out; the iridescence is subtle in the aviary's dusk light; small birds are
still hidden by grass taller than they are.

**Tests**: test/feathers.test.js 15 (FK's 9 and 6 new: the ladder's new rungs and `barbDetail`, `featherCap`; the
small coverts, the underwing coverts face down, the head (none over the eyes) and the neck, coverts never round;
the split and its zipping, the wind's way; the wind parting them by its way; structural colour and light through
by species and place, the underwing's and a tit's head colours; the pool packed with its barbs and shells, the
shadow by the tier, the shader's chunks found in three's colour and depth shaders). One file at a time: feathers
15, animals 17, animalLife 16, phoenix 7, phoenixrig 7, forestCreatures 9, materials 7, qualityTiers 15, culling
16, drawCalls 11, scenes 6, sceneFiles 12, projects 12, worldSurface 16.

**Left**: the plumage as layers of cards (a groomed feather coat, the cards' sizes and directions by feather tract,
occlusion between the layers, would be the next step); the small coverts' plank look from above; the feather shadows
in every shadow pass (a shadow-only pool of the nearest birds' cards would cut most of the +1.4 M triangles); the CPU
of the cards' matrices (the lift in the vertex shader would cut it); no magpie and no mallard (their sheen is ready in
`plumageOf`); no moult, broken or shed feathers; no preening through the beak (it only zips the splits faster); the bat
stays bare; chickens cannot flutter up; small birds in tall grass.

## Phase FR — The MCP test drive: a scene, a person and a team built by an AI client, and their teaser

The user's request: test the MCP on the laptop as an AI agent would: sculpt a human from the simple shapes to a high
resolution body, give it a skeleton, muscle, grooming, cloth and garments; rig it, give it skills, put it in a new
group with similar people and a dog working together, animated; make a teaser movie of it; keep the script and the
movie in the repo; fix what is in the way. And: the terrain and a house built through MCP too, in the movie; the look
taken towards AAA.

**The client** (scripts/mcp-showcase.mjs, its stages scripts/mcp-showcase-stages.mjs): starts scripts/mcp-server.mjs
over stdio as any MCP client does (initialize, tools/list, tools/call) and drives the editor only through its tools;
the page opened (with `--cdp`, a headless Chrome) and connected through the Assistant pane's own fields, as a user
does. Its stages: the land (newScene, a terrain's areas, brushes, forests, the weather), the house (a furnished
farmhouse), the body (the simple shapes, the skeleton's proportions, muscle per group, fat per region, posture, the
brush, the skin), grooming and garments (looks, groom, face, clothes by patterns, kit, voice), the rig and skills,
the team (three people drawn from her family of bodies, a Malinois, a casualty; a group), the team placed at the
house, the work (the film's script and its camera shots), and the teaser recorded. The script and the calls per stage:
docs/showcase/rescue-team-script.md.

**The gaps met, filled as tools** (src/editor/assistantStudio.js, in the one table of src/editor/assistantTools.js;
previewed, one undo step each; test/assistant.test.js): newScene, loadScene, exportScene; newAgent, deleteAgent;
designBody (sim/bodyDesign.js's handles), sculptBody (the sculpt mode's brushes at a bone seen from a side), setAgentLooks
(groom and face merged), listLooks, dressAgent (sim/clothPattern.js templates), setAgentSkills, listSkills; makeGroup,
placeGroup; showAgent (the layers from the simple shapes to dressed, the far and the close rung, shots), setCamera,
listPeople, groundAt; addShot, playMovie; record (WebCodecs VP9 on the movie's own clock, paused for cuts, titles over
it: src/cinema/recorder.js, src/cinema/webmWriter.js a small WebM muxer), wait (until the scene is all in, the camera
orbited or dollied), getRecording.

**The bugs met, fixed**:
- The screenshot tool in the Rig took the paused world's canvas, not the Rig's stage (now the view shown).
- A library edit by a tool did not show on the Rig's figure (the Rig read the library again but kept the figure); then
  every library edit re-made the shown figure, even another agent's (a minute at the full rung: the bridge timed out).
  Now: the changed agent shown again; a body change set live in the open sculpt mode; the others left alone.
- The far rung's meshes swapped onto the sculpt mode's bare body lost its legs (the far rung only on the figure as drawn).
- A film could not cast a dog (cinema/filmScript.js agentNamed: the dogs after the people; sim/dogs.js holds its own
  AI off while the film has it). test/filmScript.test.js.
- The skill tree's closed ring spilt out of its square with a seventeenth discipline (editor/skillTree.js: its circles
  sized to fit). A search-and-rescue discipline (src/ai/skills.js: searching a building, triage, handling a search dog,
  leading a rescue).
- A rescuer made from a soldier kept his plate carrier with no armour in his kit (a soldier's sculpt bakes it over
  him): the client makes her from the civilian.

**Made**: the scene `rescueTeam` (src/scenes/rescueTeam.js, the example and its showcase card: 75 cards); the teaser
(taken out of the repo 2026-12-11; the new teaser is planned in docs/showcase/rescue-team-script.md) public/media/rescue-team-teaser.webm (58.7 s, 1280 × 720, 30 fps, VP8 at 3.5 Mb/s, 21.9 MB, 1761 frames, on the movie's
clock: the Rig's shots drawn at about the real rate, the world's at about 4 frames a second in headless Chrome, a smooth
30 fps either way). The tool table: 39 → 62 tools (and the bridge's bridgeStatus).

**Also fixed on the way**: the Rig's stage a photographer's grey studio (the saturated blue over sand made every
close-up a toy); a new Rig figure wears its own kit's armour; the assistant's ground height over a terrain's shell, not
in its hollow; addShot's cameras blur along their own move (the frames-before blur ghosted the walking cast); playMovie
on the world as it is (restart false: no voxels while its surface meshes again); the recording in VP8 by default.

**The look, honestly**: far from photoreal: docs/TODO.md "The MCP test drive's look, against photoreal" (faces, skin,
hair, garments, the world, per area).

## Phase FS — Areas side by side: walked and driven across, the one next door drawn as if close

(Branch `seamless`; docs/TODO.md Next 52 (now [ENG-13](engine-plan.md#seamless-areas-and-streaming)), "Later: larger worlds streamed in seamlessly"; docs/engine/world-and-places.md
"Areas side by side".)

A world of places (the Port city, the Fantasy world's isle, the lake house and its neighbours) was a set of zones you
went between by a signpost, a hatch or a click, each edge a wall; the area next door was drawn from its stand-in and,
unless the camera was nearly over it, its coarse voxels. Now:

- **The rules in one module** (sim/areas.js): the areas of a scene's zones (in the open, with an origin; not insides),
  which one a point is over, a border crossed once 5 cm past it into the area beside (back the same way: no flicker),
  an edge with an area behind it open, what crosses moved into the next frame (a point; a car with its motion, its
  people, its voxels cleared where it was), the schedule by the camera's distance (drawn in full / coarse / stand-in;
  running at a lower rate / parked), the far areas let go within a memory budget.
- **One table** (render/quality.js `areas`, read through LIVE): per tier how many neighbours are drawn in full and
  within what distance, past what distance only the stand-in, within what distance a built neighbour's simulation runs
  and how often, and the memory built areas may hold.
- **Open edges** (`w.beyond`, main.js `areaBeyond`): the world that runs answers for the ground past its edge
  (sim/ground.js `groundAt`), the cars' collisions (sim/cars.js `hardIn`) and the walk's edge (walk/walk.js `blocked`)
  from the area beside it, built (ahead, in the worker) or kept; one not built yet is asked for and the edge holds
  until it is.
- **Crossing** (main.js `followBorder`, `crossBorder`): on foot or at the wheel, past the border the next area becomes
  the one that runs (`activateZone` keeping the camera in the world), you and your car carried into its frame with
  your motion; its surface as the scenery built it in full taken by the view's (render/worldSurface.js `adopt`), the
  surface of the area left given to the scenery (no meshing again either way). Trains, the frigate and the jet keep
  their own carrying.
- **Drawn as if close** (render/scenery.js): by the schedule, the nearest neighbours within the tier's distance drawn in
  full (their smooth surface, props, trees, torches, doors), however small on the screen; the size ladder as before
  beyond it; past coarseFar the stand-in.
- **Near neighbours run** (main.js `runNeighbours`): a built neighbour within simNear steps simHz times a second (one
  step, one area a frame, not on a frame already over); the others parked as they were left.
- **Memory** (main.js `trimAreas`, once a second): the worlds built ahead get 60 % of the tier's memMB
  (sim/prebuild.js maxBytes: 600 MB on medium, as before); areas left and parked past dropFar are let go, the farthest
  first, while over it (disposed; built again from the scene on a return, what happened there lost); their drawing
  freed with them (render/scenery.js drops an item whose world went).
- **The crossing's own cost** (the change of world is still a change of the view's renderers): timed per part
  (`window.fire.areas.marks`, the view's `setWorldMs`, each renderer's `lastMs`); the island group's heights round the
  area you are walking into sampled ahead a few ms a frame (render/archipelago.js `prepare`, `pump`: 423 ms in the
  frame of the crossing before, 30–48 ms after), the panels made again a frame or two later, one a frame; the island
  group's land not drawn over the area beside drawn in full (`setOther`: it z-fought with its own ground).

**Measured** (headless Chrome on the laptop, medium, under load from the other agents: a normal frame 50–66 ms; the Port
city's harbour ↔ highway border, walked three times): the crossing's own work 679 → 215 ms (the first, its surface not
in yet), 191 and 152 ms (its surface taken as drawn); the worst frame within 1.5 s of a crossing 433, 533 and 333 ms
(the frames after the crossing: the area left's scenery built, the shaders of the next). Of the 152 ms: the view's
setWorld 135 (its trees 47, the sea 32, the island group's mesh 30, the smoke's 6), the stand-ins 16. Memory over the
walk: JS heap 1.05 → 1.21 GB, the two built areas 187 MB of grids, the worlds built ahead 385 MB, nothing dropped (both
within medium's 1000 MB). Not yet within twice a frame: see "Left".

**Found**: the Port city's city stands a metre over the land and the highway (its streets one voxel over its ground
layer, whose top is at the land's level: models/portCoast.js CITY, rail/line.js "the cities' level is a metre over it"),
so on foot or by car the highway ends at a 1 m kerb into the city; written in the TODO, not changed here (the railway's
tracks and stations are laid by that level).

**Left**: the crossing under twice a frame (the view's trees, sea and island group made for the next area ahead, or kept
per area as the surface is; the scenery of the area left built without a long step); the neighbours' people (the far
crowd's rungs for a neighbour's crowd), their water's surface and their lights in full; projectiles in flight carried
across (they stay, and go on at the near rate, in the area they were fired in); a car only when it is a plain car or
another the view draws by its mesh, and none crosses into an area whose ground is not level with it (the city's kerb);
the city's metre; the Fantasy isle's crossings checked in the browser (the gaps bridged, tested in node only).

**Tests**: test/seamless.test.js (9: the areas, a border crossed and the edge holding, a gap bridged, the player's and a
car's hand-over, the ground and the collisions past an open edge, the schedule, the near rate, the memory budget, the
tier table); test/scenery.test.js (the size ladder with the tier's distance kept short).

**Browser** (headless Chrome, medium): portCity (walked across harbour ↔ highway three times), fantasy, carrier, officeMovie, `?scenario=windowEntry` and `?scenario=dunes` (no zones) load with no page errors (`sceneReady` ready). A neighbour's full surface comes in at ~2.5 chunks a second on the loaded laptop (its samples gathered on the page's thread, 4 ms a frame: the highway's 125 chunks in ~50 s), so walking up to a big area quickly you see its coarse level first; shots in %TEMP%/claude/seamless-work/shots/ (c5-*: the crossing, lk1-*: before and after).

## Phase FU — Areas side by side, finished: the crossing made ahead, the neighbour's life, what flies over, the city's kerb

(Branch `seamless2`; docs/TODO.md Next 52 (now [ENG-13](engine-plan.md#seamless-areas-and-streaming)); docs/engine/world-and-places.md "Areas side by side"; performance-and-rendering.md
"Areas side by side". The user: "finish the seamless areas".)

FS left the crossing at 150–215 ms of work and 330–530 ms worst frames, a neighbour's full surface at ~2.5 chunks a second,
a neighbour without its people, water and lights, rounds stopping at the border, the Port city's 1 m kerb. Now:

- **The area you walk into made ahead** (main.js `prepareNext` → render/view.js `prepareWorld`, a few ms a frame while you
  are within 40 m of its border, one part after the other): its props (render/props.js `prepare`: built off the scene by a
  renderer of their own, a prop a step, kept as a place left is), its trees and grass (render/trees.js `make`/`prepare`: a
  tree or a patch of grass a step, into a group off the scene), their programs compiled ahead as this scene draws them
  (`precompile`), its sea (render/ocean.js `prepare`: its mesh from `geoFor`, kept by its size; its depth in buffers of its
  own, a few rows a step, `depthSteps`), the island group's mesh with its heights (render/archipelago.js: its normals a
  frame after its heights, ahead too). setWorld takes what was made; the area left keeps its trees, props and smoke
  points built (keepPlaces), so walking back is no rebuild either. The grass fur's patches are kept by their count
  (render/grassFur.js), the sea's mesh made from typed arrays.
- **An area you are near and not built yet** is asked for first and not let go as small on the screen (main.js
  `prepareNext`, `updateProxies`): its edge holds until it is built.
- **The crossing's frame**: only the places' list in the new frame (main.js `updateProxies(true, light)`; what is to be
  built ahead, each a measured description, the next frame), the surface's shading memo kept across worlds
  (render/worldSurface.js `memo`: ~50 MB made and cleared in the frame before), its chunks hashed against the voxels a share
  a frame (`findDirty`, `hashMs`: the whole harbour at once before, and whenever a world's shape changed).
- **The area left drawn without a long frame** (render/scenery.js): its props a prop a step (`setWorldSteps`), merged one
  a step, its trees and grass a tree or a patch a step.
- **A neighbour's full surface sooner**: a coarse chunk's fine samples sent as they are and made coarse in the mesh worker
  (render/mesher.js `coarseSamples`), the gathering on the page's thread 8 ms a frame near the area, 4 more with room in the
  frame (was 4).
- **A neighbour's life** (render/scenery.js `neighbourLife`, the tier's `people`, `peopleFar`, `lights` in
  render/quality.js `areas`): its people as the far crowd's figures (render/crowdFigures.js, the ladder's last rung; placed
  five times a second), its ponds' and channels' water (render/waterSurface.js InlandWaterRenderer; the sea is the one sea),
  its nearest burning torches and fires lit by the light rig (render/lightRig.js `requestLight`).
- **What flies over the border** (sim/projectiles.js `carryFlying`): an arrow, a bolt, a grenade, a stone, a canister, a
  rocket (sim/explosions.js) or a tank's shell (sim/tankGun.js: its tracer a new shot from the edge) out over an open edge
  goes on in the area beyond, in its frame, with its motion; there it flies at the full rate whatever that area's own
  (main.js `flyNeighbours`: its projectiles and shells stepped, nothing else; an area built ahead it flew into made one that
  can run). Past the edge of the world: gone, as before.
- **The Port city's kerb** (models/portCoast.js `CITY_RAMP`): the highway's last 10 m a voxel higher, level with the city's
  streets (the city's level kept: the railway's stations are laid by it); walked up a ramp of 12 shallow walk boxes before
  them (sim/walkBodies.js, `cityRampBoxes`, from the coast's own window: models/portCoast.js portLand), driven up as the
  slope it is (sim/cars.js smoothGround); the guard rails end before it.

**Measured** (headless Chrome, medium, the laptop loaded by two other agents: a normal frame 50–83 ms; the Port city's
harbour ↔ highway border walked three times, as FS):

| | before (FS, same walk, same day: `base0`) | after (`a2`) |
|---|---|---|
| the crossing's own work | 334, 206, 227 ms | 91, 81, 60 ms |
| of it: the view's setWorld | 305, 173, 207 ms (trees 119/10/71, sea 71/49/61, island group 64/55/43) | 64, 45, 48 ms (trees 14/2/9, sea 1/3/4, island group 10/8/8) |
| of it: the stand-ins | 24–30 ms | 12–34 ms (the list only) |
| the worst frame within 1.5 s | 600, 450, 316 ms | 217, 400, 367 ms |
| a normal frame (median) | 67–83 ms | 50–67 ms |
| JS heap over the walk | 971 → 1264 MB | 979 → 1339 MB |
| areas held / worlds built ahead | 187 MB / 385 MB | 187 MB / 385 MB |

The crossing's own work is down to a third; the worst frame round it is down on the first crossing (600 → 217) but still
2.5–7 × a frame on the next two: the frames after the crossing (a profile of them: the new area's first simulation steps on
the page's thread, the GPU's uploads and a program or two still compiled at once (the shadow pass's), the next area's
surface gathering) — not yet within twice a frame.

**Checked in the browser** (headless, medium): the harbour ↔ highway walk above; walked from the highway up the kerb's
ramp into the city (crossed); the Fantasy isle's village → frigate gap (3 m) walked across and back. The village →
island (2 m) and village → siege (6 m) gaps held: the areas beyond were not built ahead in the worker within 200 s, and
the edge holds until they are. A car over a border was not shown in the browser: the harbour's own car stops at the
terminal gate's barrier before the border, and the test driver's car (spawned without voxels, as the city's traffic)
took no throttle from it (it drives in node). Driving over a border is tested in node only (test/seamless.test.js: the
kerb's slope; FS's hand-over). portCity, fantasy, carrier, `?scenario=windowEntry` and `?scenario=dunes` load with no
page errors.

**Tests**: test/seamless.test.js (14: FS's 9; the area made ahead a step a frame and the area left kept; a coarse chunk made
coarse where it is meshed; the kerb walked and driven; what flies over carried on; a surface's chunks hashed a share a
frame), test/worldSurface.test.js (a test's surface hashed whole each frame), scenery, portCity, renderCore, viewKeep,
qualityTiers.

**Left**: the worst frame round a crossing within twice a frame (the new area's first simulation steps spread or run ahead, the shadow
programs compiled ahead); a neighbour city's residents and traffic (src/city/life.js) drawn; a neighbour's full surface gathered
in a worker (it is still gathered on the page's thread, sooner); a car carried in carries no voxels (drawn by its shaped body,
as FS); what flies from a neighbour back into the area you are in (its edges are open only while it is the one that runs).

## Phase FT — The missing MCP tools, and every script's steps and events through MCP

The user's request: implement the tools the MCP test drive (FR) found missing; and check that the MCP can create,
update and delete scripts and the steps in a script, and the events of a script.

**The missing tools** (src/editor/assistantAuthoring.js, in the one table of src/editor/assistantTools.js; previewed,
one undo step each; test/assistantScripts.test.js):
- *the face brushed*: `sculptFace`: the sculpt mode's brushes (push, pull, smooth, inflate, pinch, flatten, crease) at
  the face's spots (forehead, brows, eyes, nose bridge and tip, nostrils, cheeks, cheekbones, lips, mouth corners,
  chin, jaw, temples, ears) in the head's own frame (it is sculpted turned 0.42 rad: the ray re-aimed until it meets
  the spot), mirrored by the face's spots, and a face preset first; kept in his body's sculpt;
- *the groom painted spot by spot*: `groomBrush`: sim/groom.js GroomDoc's brushes (comb a way, grow, cut, fill, thin,
  clump, curl, straighten, paint a colour, pattern, reset, mask) at the scalp's spots (top, crown, front, hairline,
  back, nape, temples, sides, behind the ears), the brows, the beard's (moustache, chin, jaw, cheeks, neck) or a point
  of his head, in the groom's own space (no figure needed), mirrored;
- *a garment's pattern*: `getGarment` (its panels' points, edges with their length, bulge, pins and seams) and
  `editGarment` (the 👕 Cloth tab's edits as data: set its cloth, colours, print, ease, layer, or a library material;
  movePoint, setBulge, insertPoint, deletePoint; a dart: a wedge taken out of an edge, its legs sewn; sew, unpick, pin,
  live; placePanel, addPanel (a copy, mirrored), removePanel; reset; remove). The cloth is the garment's: no panel has a
  fabric of its own in the model;
- *a clip's poses keyed*: `getClip` and `keyClip` (a bone's rotation in degrees at a time, keys deleted and moved; an
  ease: hold keys either side, as the keys are Catmull-Rom with no ease of their own; the root's keys; events; the
  clip's length, loop, blends);
- *a base sculpt*: `setAgentSculpt` (any of ai/archetypes.js's thirteen sculpts: body, looks, clothes, which of them;
  the archetype) and `newAgent { sculpt }`;
- *groups*: `editGroup` (rename, kind, side, unit, members added, taken out, counted; formation; behaviour and its
  route) and `deleteGroup` (roles are the agents' own: no group field for them);
- *a dog or an animal on the Rig*: `showAgent` shows its stand-in (rig/groomPanel.js openCreatureGroom, now on the
  stage's API as `showCreature`), framed from its side;
- *the material library* (new, render/materialLibrary.js; localStorage `fireSim.materialLibrary`): `makeMaterial` (a
  look kind of render/materials.js, colour, roughness, metal, a procedural pattern of render/pbr.js at a scale, detail
  maps: dirt, wear, moss, relief), `deleteMaterial`, `assignMaterial` (an object's material parameter set to the
  option nearest it and its colour; a terrain's surface, or painted at points; a garment's cloth, colour and print);
  `listMaterials` lists it; `buildMaterial(def)` makes its three.js material.

**Every script, its steps and its events** (src/editor/assistantScripts.js). The scripts the engine has: a sequence's
film script of a place's movie (cinema/filmScript.js), the scene's own film (scene.film: the intro's, the office
raid's), the Story library's stories (story/story.js) and their conversations (story/dialogue.js). (Group behaviours
are fields, not scripts: editGroup; sim/acts.js's acts are code.) Through sixteen tools:
- `listScripts`, `getScript` (the data and its steps flat, each with the ref the other tools take),
  `listScriptEvents` (what it waits on, what it fires, and the words each takes);
- `createScript`, `updateScript`, `deleteScript`;
- `addScriptStep`, `updateScriptStep`, `deleteScriptStep`, `moveScriptStep`: beats, cues (re-sorted by time,
  moved to another beat), actions (their kinds checked); a story's nodes (linked after another on a condition); a
  conversation's lines and replies;
- `setScriptEvent`, `deleteScriptEvent`: a beat's end condition, a cue's trigger (a time or a condition), the marks a
  film sets on the world's events; a story's edges (from, to, when: an event matched, a place reached, a time, a flag,
  an item, a reply said, an object's or a group's state; and what they do: flags, counters, a message, an object
  spawned or removed, a scene loaded, nature…); a reply's condition and effects (flags, attitude, an item);
- `playScript` (a film's script from a beat on the place's world: the movie's cameras when it has clips, else its own
  player with the camera free; the scene's film from a beat, through the intro's player when the scene is a film; a
  story from a node, on the story runner; a conversation opened in its story, from a line), `getScriptState`,
  `fireEvent` (an event into the running world, carrying a place as the world's own do), `chooseReply`.
The film scripts are the scene's (one undo step as any scene edit); the stories the library's (an undo entry of their
own: assistantApi.js's library edits take a tool's arguments now, a story's or a film's).

**The check** (scripts/mcp-script-check.mjs): an MCP client over stdio, as scripts/mcp-showcase.mjs, that drives the
editor page (headless Chrome, windowEntry) through the bridge only; for each kind of script it creates, reads,
updates, reorders, deletes and plays the script, its steps and its events, and checks each through the read tools and
by playing it (a film's flags, captions and marks after a fired explosion; a story moved on by fired events to its
ending, its flags set; a conversation's hidden reply not offered, the other chosen; a beat and a story deleted, undone,
deleted). 60 checks, all passing:

| script | what | create | read | update | delete | reorder | run |
|---|---|---|---|---|---|---|---|
| film | script | ok | ok | ok | ok | — | ok |
| film | step | ok | ok | ok | ok | ok | — |
| film | event | ok | ok | ok | ok | — | — |
| sceneFilm | script | ok | ok | ok | ok | — | ok |
| sceneFilm | step | ok | ok | ok | ok | ok | — |
| sceneFilm | event | ok | ok | ok | ok | — | — |
| story | script | ok | ok | ok | ok | — | ok |
| story | step | ok | ok | ok | ok | ok | — |
| story | event | ok | ok | ok | ok | — | — |
| conversation | script | ok | ok | ok | ok | — | ok |
| conversation | step | ok | ok | ok | ok | ok | — |
| conversation | event | ok | ok | ok | ok | — | — |

With `--authoring` it drives the new authoring tools on the Rig (a dog shown, a face brushed, the groom painted, a
dart, a library material on a garment, a clip keyed, a base sculpt, a group edited and deleted) and saves their
screenshots.

**The bugs met, fixed**: the movie's script player (cinema/scriptPlayer.js) never set the film's marks on the world's
events (script.marks: only the intro's player did); a film's script could not be played from a beat
(`ScriptPlayer.jump`); an event fired by hand without a place broke the view's flash (fireEvent gives it one). The Rig's agent panel (rig/agentPanel.js) kept its old copy of the agent on a library reload, so its next autosave wrote an assistant's edit (a dart) back over; it now takes an agent changed elsewhere (test/rigAgents.test.js). A dart keeps its edge's pin on both parts. The authoring checks (--authoring: a dog on the Rig, a face brushed, the groom painted, a dart, a library material on a garment, a clip keyed, a base sculpt, a group edited and deleted): 8 of 8 passing in the browser.

The tool table: 62 → 90 tools (and the bridge's bridgeStatus).

## FV. three.js r169 → r187 on the WebGL path (`threeUpgrade`; AAA plan A1, decision D1)

**What**: three 0.169.0 → 0.187.0 (package.json, package-lock.json; the same dependency, no new one). The WebGL
renderer is kept (WebGPU/TSL is A15). Every migration note r170–r187 (the wiki's Migration Guide) checked against the code.

**Breaks found and fixed** (by the release that brought them):
- r182 (shadow maps are depth textures compared in hardware; point lights' maps are cube depth maps): render/media.js
  read the sun's map as packed RGBA (`unpackRGBAToDepth(texture2D(map.texture))`): the media pass's sun shadow now reads
  `shadow.map.depthTexture` as a `sampler2DShadow`. render/lightLoops.js (the point lights' loop kept a loop) writes
  the shadowed lights' `getPointShadow` under r187's own guard (`SHADOWMAP_TYPE_PCF || SHADOWMAP_TYPE_BASIC`).
- r184 (three caches the pixel storage state): render/pbr.js's upload of a baked layer set `UNPACK_*` with raw
  `gl.pixelStorei`, leaving three's cache wrong for the next texture upload: it goes through `renderer.state.pixelStorei`.
- r187 (PMREM made with cube render targets): the view's environment target is a `WebGLCubeRenderTarget`, whose
  `clear(renderer)` the renderer set (render/rendererSet.js) called with no renderer on a scene change, so no world was
  built (`Cannot read properties of undefined (reading 'getRenderTarget')`): a render target is not cleared there now.
- r187 (Lambert and Phong lit by `scene.environment`, as the standard materials are; r169 left them out): our Lambert
  materials (the grass, the shore's marram and wrack, small props) are lit by the hemisphere light that stands for the
  sky already, and with the sky's PMREM on top they were drawn near white (the dunes' driftwood and marram).
  render/lightLoops.js `installNoLambertIBL` keeps the environment's diffuse light for the standard materials only
  (also imported by render/stage.js, the Rig's and the editor's stage).
- Deprecations (each a console warning): `THREE.Clock` → `THREE.Timer` (r183: camp/stage.js, rig/stage.js, faces.html);
  `new SMAAPass(w, h)` → `new SMAAPass()` (r175); `iridescenceThicknessRange` → `iridescenceThicknessMinimum/Maximum`
  (r187: render/dragon.js); GLSL `inverseTransformDirection` → `transformDirectionByInverseViewMatrix` (r185:
  operator/shader.js, render/feathers.js, fishLook.js, furShade.js, stirrers.js).
- Not hit: every addon we import is still there (OrbitControls, TransformControls, GLTF/FBX/OBJ/MTL/PLY/STL loaders,
  EffectComposer and its passes, GTAO, SMAA, Reflector, ConvexGeometry, RoundedBox, BufferGeometryUtils); no WebGL1
  paths, no removed encodings, no Sky addon, no RGBELoader, no `copyTextureToTexture3D`, no Multiply/Subtractive
  blending, no `CubeUVReflectionMapping`/`ENVMAP_TYPE_CUBE_UV` in our shaders; `setViewport` only with no target bound.
- A measuring change, not a cost: `renderer.info.render.calls` now counts the shadow pass's draws too (r187 resets
  the counter before the shadow maps, r169 after them): the Rig's and the culling overlay's call counts read higher.
  The draws themselves are the same (windowEntry, counted one by one on both: 248 a frame outside the shadow pass).

**The shader patches**: test/shaderAnchors.test.js scans src/ for every fixed text a shader patch searches for (the
first argument of replace/replaceAll/indexOf/includes/split in the files that patch shaders, a literal or a const
naming one: 365 anchors in 60 files) and requires each to be found in the installed three's ShaderChunk/ShaderLib, or
to be one of our own texts (listed, or written by our code in the same file). Run against r169 and r187 side by side,
every anchor three had is found in the same chunks and programs on r187 (`distanceRGBA` is renamed `distance`, where
`#include <common>` is still found): none lost. It also checks the point lights' loop is replaced and Lambert's
environment light is off.

**Adopted from r170–r187 (WebGL)**, by the upgrade itself: soft PCF shadows (r182: hardware-compared depth, a 5-tap
Vogel disk turned per pixel, `shadow.radius` still its width), the better indirect specular of rough materials and the
cube PMREM (r181, r187), multi-scattering energy compensation for direct light, cube depth maps for point lights;
`Timer`. **On WebGL, not adopted** (not cheap, or another phase's): `LightProbeGridWebGL` (r186: an L2 SH probe grid
the core shaders read; its bake is a cube capture per probe: A4), `SunLight` (r187 addon: a sun with two shadow
cascades, read by WebGLLights; our sun, its fit and the patches that find the directional loop would move to it: A12),
`compileAsync` (render/asyncCompile.js does its own). **WebGPU/TSL only**: the SSR, TRAA, SSGI and screen-space
shadow nodes, clustered lights, the LightMapper (r187, imports `three/webgpu`), VXGI.

**Look and frame** (headless Chrome, the laptop's integrated GPU, 1280×720, medium unless said; the scene's own
starting camera, the sim stopped; frame = median ms of 150 frames; draws = draw calls a frame outside the shadow pass;
light = the mean luminance's change; the frame times swing ±30 % with the other agents' load, so the side-by-side runs
(r169 and r187 one after the other in the same browser, through a proxy serving the pre-upgrade src with r169) are the
ones to read for speed):

| shot | frame r169 → r187 | draws r169 → r187 | light |
|---|---|---|---|
| windowEntry | 27.3 → 27.1 | 249 → 249 | +1.8 % |
| dunes | 31.7 → 20.5 | 66 → 67 | +3.9 % (the waves' line) |
| armoury | 50.4 → 43.9 | 397 → 396 | −2.2 % |
| cenote | 43.9 → 35.3 | 96 → 96 | −1.3 % |
| oldWood | 35.0 → 34.8 | 92 → 91 | +6.3 % (a dark wood: +2 levels; the rain's streaks) |
| aviary | 33.0 → 26.3 | 92 → 92 | +2.8 % |
| rescueTeam | 61.3 → 44.1 | 165 → 168 | +1.4 % |
| portCity | 56.2 → 45.4 | 203 → 203 | +2.5 % |
| campNight (night, point-light shadows) | 101.8 → 99.9 | 1229 → 1228 | −0.7 % |
| the Rig (side by side; alone 11.0 → 6.6) | 12.9 → 15.8 | | +1.0 % |
| the editor, windowEntry (side by side) | 13.9 → 16.0 | 151 → 151 | |
| windowEntry, high (side by side) | 71.3 → 67.5 | 255 → 253 | +2.0 % |
| cenote, high (side by side) | 72.2 → 72.1 | 101 → 112 | +0.8 % |

No shift from a changed default is left: the one found (Lambert's environment light) is undone; what remains is
±2–4 % either way by scene (the better indirect specular of rough materials and the multi-scatter term, a little
brighter on rough ground in low sun) plus the sim's own changes between loads (waves, rain, mist, people). Shader
programs per scene are more (windowEntry high 60 → 85): r187's depth and distance programs and its lights' variants.

**Tests**: test/shaderAnchors.test.js (new, 3); every render/material/shader test file and as many more as time
allowed, one file at a time: 79 files, all passing but two failures that are the same on r169 (seaDrawn: 2 of 4, the
moored launch's drawn sea; village: 1 of 7, the dung prop's bounds).

**Browser** (headless Chrome, medium and high): windowEntry, dunes, armoury, cenote, oldWood, aviary, rescueTeam,
portCity, campNight, windowEntry and cenote on high, the Rig (`rig.html`) and the editor (`?scenario=windowEntry&mode=edit`)
load with no page errors and no shader compile errors (world built, `sceneReady()` ready). The D3D compiler's
"potentially uninitialized variable" warnings in our functions (pbrSampleD, pbrMain, crowdSwing, oDepth, wxRegion) are
as on r169; three's FXAA shader now adds one; r169's "Sample Bias" warning is gone.

**Left**: the D3D compiler's warnings above (our functions' early returns: a later tidy); the probe grid (A4) and the
two-cascade SunLight (A12) on WebGL; the extra shader programs' compile time at load.

**At merge**: package.json and package-lock.json changed (three 0.187.0, `--save-exact`): run `npm install` in the main
repo once.

## Phase FX — TODO split into three plans (`todoPlans`)

(Branch `todoPlans`, docs only; the user's decision of 2026-12-11.) docs/TODO.md (386 lines mixing open requests, long
struck-through entries for finished work, known problems and the long-term list) is split into three plans and a
one-page index:

- [the AAA plan](AAA-plan.md) (the look) keeps its roadmap A0–A15 and decisions D1–D12 and gains
  [section 8](AAA-plan.md#8-backlog-absorbed-from-the-todo), the look notes and look bugs as AAA-1 … AAA-24, each
  mapped to a roadmap step;
- [the engine plan](engine-plan.md) (how it runs) is new: ENG-1 … ENG-25 (the "one engine" leftovers, performance and
  culling, seamless areas — the old item 52 and FU's left — the solvers, the renderer path, saves, stability, the
  tooling);
- [the features plan](features-plan.md) (what you can do) is new: FEAT-1 … FEAT-53 (the open requests 39, 49, 51, 53,
  the MCP and editor gaps with FT's left, FW's library files as a placeholder, showcases, behaviour, the known bugs).

Each item: a stable ID with its old number in brackets, a status, a priority (P1–P3, first guesses for the user) and a
size (S/M/L). The struck-through entries were not copied: each named a phase that is here (checked by grep: every phase
the old list cites has its heading in this file). What finished entries still listed as left was carried into the
plans. [docs/TODO.md](../TODO.md) is now the index (the plans, the naming, a "New requests (not yet sorted)" section);
the list before the split is in git at 9f1b188c. The links to it and to its numbered items across the docs, src and
test comments now point at the plan items or the PLAN3 phases; this file's older mentions of "docs/TODO.md item n" are
left as the record of where a phase came from.

## Phase FW — Library files: the Rig's agents, Groups, Objects and Story open, save, import and export as the scene does

The user's request: "The scene has import/export and examples, but Rig, Groups, Objects and Story still don't work in a
similar way." Before: the Scene had its File menu, the Open dialog with examples, project folders, a file dropped; the
Groups exported and imported JSON (no examples); the Objects exported 3D files and the model library's JSON; the Story
exported and imported one story (its two examples only seeded into an empty library); the Rig's agents had no file at
all.

**One file layer for the four** (src/editor/libraryFiles.js, no DOM: node and the export script use it): an item as
`<name>.agent.json` | `.group.json` | `.object.json` | `.story.json`, `{ format: 'fireSim.item', version: 1, kind, name,
description, <agents|groups|objects|stories>: [the item, or every item], deps }`. `deps` carries what it needs that is
not built in (depsOf): a group's agents (its dog), an agent's custom clips (any clip id of the clip library named in
him) with their disciplines, his archetype's clip adjustments and the 📦 objects he carries, a story's groups (named in
its conditions), its people (talk `with`) and objects (by id or name); an object carries its files (its .glb, photo, or
imported 3D files) base64 inside (the model library's own record: models/modelLibrary.js libraryToJson). Read and
validated (readItemFile: a newer version refused, a scene file sent to the scene, the wrong kind named); older files
migrated: the Groups' Export JSON (its members' agentDef taken out as deps), a bare story, the model library's file, the
Rig's library export (agents with their clips), a project's library.json, a bare agent. Import (clashesOf,
applyImport): a different item of a name taken is a clash, asked: keep both (the file's renamed; its groups and stories
that name it follow), replace (an object keeps its id), skip (yours kept; the default for what it carries); the same
item is no clash; clips merge by id; a group's or story's id taken gets a new one. Thumbnails drawn from the item as SVG
(an agent standing in his clothes' colour, a group's formation from above, a story's graph, an object's shape).

**The same File menu in each module** (src/editor/libraryFileMenu.js, at the top of each module's picker in the top bar,
editor.js): New …, Open… (Ctrl+O in the module), Export “X”… (Ctrl+S), Export all …, Import…. **The Open dialog** is the
scene's (src/editor/openDialog.js, now given a source: the scene's or a kind's) filtered to the kind: Examples (cards,
thumbnails, category chips, search), Yours (the library in this browser, each with ⤓ Export), On this computer (a file
imported). An example opened goes into its library and is selected in its module. A file of these kinds dropped on the
page, in any mode, goes into its library (editor/fileMenu.js openFiles: the Scene's own drop and its *Open a scene
file…* too: a dropped .agent.json goes to the agents). The modules' own buttons go through it (the Groups' Export file,
Export all, Import…; the Story's ⤓ Export, ⤒ Import; the Objects' Object file, Export all objects, Import…): no second
way left. The Rig's animation library export (clips and agents, the animation editor's) stays the clips' file; Import…
reads it.

**The examples per kind**, made from the code by `node scripts/scenes.mjs export` and compared by `check`
(src/editor/libraryExamples.js; public/examples/agents/, groups/, objects/, stories/: each a .<kind>.json, its .svg,
the kind's index.json, format fireSim.itemExamples): 25 agents (the 19 presets of ai/agents.js and the rescue team's
Lena, Tom, Ines, Ravi, Kaya the dog, Jonas), 15 groups (the 13 presets and the rescue team's Rescue team and Casualty,
their agents with them), 5 designed objects (src/objects/examples.js: a pine crate, a steel drum, a traffic cone, a
rubber ball, a clay pot cut by a boolean; their ids and dates fixed so the files do not change), 2 stories (the castle
gate and the riots, their generated ids made stable).

**The assistant's tools** (src/editor/assistantLibrary.js, in the one table): `listExamples { kind, query }`,
`exportItem { kind, name, all }` (read), `openExample { kind, id, onClash }`, `importItem { kind, json, onClash }`
(edits: previewed, applied as one undo step over every library they touch, the objects they bring taken out of the
store again on undo). The tool table: 90 → 94 tools.

**Tests**: test/libraryFiles.test.js (11: a round trip per kind with its deps, clashes, the older files, the wrong
kind, thumbnails, the examples the code's and each opening as its kind, the Story's seeded stories the same as their
examples), test/libraryFileMenu.test.js (6: each module's
File menu, the agents' Open dialog with its examples, chips and search, an example opened and selected, a group
exported and imported the same, a clash asked and kept both, an object's .glb into the store, a story into the Story, a
file dropped on the scene, the four assistant tools with preview, apply and undo).

**In the browser** (headless Chrome, the editor): windowEntry, dunes and the editor (`?scenario=windowEntry&mode=edit`)
loaded, sceneReady, no page errors; in each module its File menu, File › Open… with its examples (agents 25, groups 15,
objects 5, stories 2; every thumbnail loaded; the categories as chips), an example opened (Lena in the Rig, the Rescue
team with its five people and Kaya in Groups, the clay pot in Objects, the castle gate in the Story), exported and
imported again the same (no change). It found one fault, fixed: the Story seeded its two stories with ids generated at
each start, so its castle gate and the example's differed and opening the example made "The castle gate 2": the
examples are now made with stable ids (story/examples.js stableStory), the seeded copy and the file the same (a
library seeded before keeps its old ids: opening the example there asks).

Left:
- An object exported as a folder (its 3D files beside a small .object.json) rather than embedded base64: only embedded
  now (a large imported model makes a large file).
- A project folder's library.json is not split into per-item files; and the Open dialog's *Yours* tab shows the
  browser's library only (no folder of item files).
- The Rig's animation library export (clips + agents) is still its own file in the animation editor; a `.clips.json`
  kind of its own would fold it into this menu.
- A dropped 3D model file (.glb …) in 📦 Objects still goes through its Import/Export section, not the page's drop.
- A renamed object on import: the stories in the file that name it by its *name* are not renamed (by id they are).

## Phase FY — Panes hidden and folding; the story board's menus (`panes`)

(Branch `panes`; the user's requests of 2026-12-11: "Make sure the panes can also be hidden and reinstated, and allow
for folding of groups and hierarchical elements (scenes, objects, world, ..)"; "Story: instead of having the
connect, delete, .. in top, have it as menu on the drawing board and the elements on the board, and also by pressing
eg delete button on keyboard"; and, added during the phase: "check on the groups pane, that one is very slow and
movement in the area is different from the others. And the adding of new members should be by drag & drop".)
How each works: [editor-and-tools.md](../engine/editor-and-tools.md#panes-hidden-and-reinstated-plan3-fy).

- **Panes hidden and reinstated, everywhere** (ui/panes.js, one module for all): every pane has a ✕ that folds it
  to a slim tab at its edge (the tab brings it back) — Edit world's outliner and properties, the Terrain's panel,
  the film pane, the movie's timeline (a tab at the bottom), the Rig's, Groups', Objects' docks, the Story's side
  panel, the Assistant (in every module). The view takes the room (the stages' docks' edges move, the subject is
  framed between the docks that are open). **▦ View** in the top bar lists the module's panes with a tick, **Hide
  all panes** and **Reset layout**; **Tab** hides them all and brings them back (not while typing, no modifier,
  not in Play; no editor key used Tab before). The layout is kept per module (localStorage, in try/catch). The
  Rig's layout rule became the rule of every module (`dockBoxes`, `MODULE_DOCKS`; `rigBoxes` is it with the
  Rig's overlay and sculpt cases); the old « Fold of the Rig's outliner is the ✕ now.
- **Folding in every list and hierarchy** (ui/tree.js): one tree for Edit world's outliner (🌍 World, then the
  ground, people, groups, lights, cameras, places, imported, then the objects by the palette's headings; three or
  more of a kind a branch of their own; what is inside an object under it), the Groups' members (by kind, ×n),
  the Story's storylines (conversations, nodes by kind); folding headings for the top bar's pickers (scenes and
  projects, agents, groups, objects), the + Add palette (the library by category), the Open dialog's examples (by
  category), the Rig's outliner, the Groups' palette; the properties' lil-gui folders kept open or closed per
  kind of object. Fold and unfold all (⊞ ⊟), Alt-click a branch with all below it, the selected item's branches
  open, ↑ ↓ → ← Home End in a focused tree, the folds kept.
- **The Story board's menus** (ui/contextMenu.js, the one context menu; story/boardOps.js the actions): the top
  bar keeps New story, Export, Import and ▶ Run; right-click the board (add a scene, moment, ending or talk there,
  paste, select all, fit, conversations, undo, redo), a node (connect from here, edit, duplicate, copy, set as
  start, ▶ play from here, delete), a choice (edit its condition and effects, reverse, delete); a node's ● handle
  dragged to another node makes a choice; Delete / Backspace, Ctrl+D, Ctrl+A, Ctrl+C / V, Esc, Ctrl+Z / Y (the
  story's undo is new: one step per action). Shift-click selects more than one.
- **The Groups**: *slow* — measured in headless Chrome (1366×768, 20 slider events each): the spacing slider cost
  349 ms an event for the starlings, 42 for the deer, 421 for the fire team, because each event built the preview
  world and its figures anew; now a change that keeps the members moves the figures (`relayout`), the layout
  waits for the next frame, the members' list redraws only when the members change: 11, 16 and 16 ms an event,
  a frame after one 40, 36 and 42 ms (was 366, 52, 444). Idle frames were and are 16.7 ms; nothing is drawn while
  the module is hidden (checked before and after). *The camera* — the Groups' own orbit (damped, its own limits)
  is now the Rig's and the Objects' (render/stageControls.js `stageOrbit`), framed between the docks.
  *Members by drag and drop* — a palette of the library's agents and the species (by kind, searched, icons) whose
  tiles are dragged onto the members' list or the stage (where it lands: the nearest place in the formation); a
  click adds one; dragged out of the list or Delete takes one out; ×n for a big herd; one undo step each. The
  group's data and the MCP's `editGroup` are unchanged.
- **MCP**: `setPanes { module, show, hide, hideAll, reset }`.

Tests: test/panes.test.js (the layout rule for every module's docks at three sizes, folded and not; a pane's ✕,
its tab, kept, Hide all and back, Reset, without storage; Tab and when it is left alone; the View menu; the tree's
folds, Alt, the selected path, fold all, the keys; folding headings; the context menu; the Story board's actions
and their undo; the Groups' members dropped, taken out, ×n, undone). The Rig's, the Groups' and the Objects' layout
tests pass as before (rigAgents, groups, objectsPanel), and topBar, projects, editorStages, story, assistant,
groupsStage. In the browser: a pane hidden to its tab and back in Edit world, the Rig and the Objects; the outliner
folded; the View menu and Tab; the Groups' timings and a member dragged onto the stage; the Story board's menus on
the board, a node and a choice, a node deleted by the Delete key (and Ctrl+Z), a choice dragged from a handle.

What's left: [FEAT-57](features-plan.md) and [FEAT-58](features-plan.md).

## Phase FZ — Objects: views, the join, previewed operations, editing, a material browser; textures and uv (`objectsTools`)

The user's requests on the 📦 Objects module (FEAT-56): "Allow switching to different views such as wireframe,..."; "The
add (join) functionality doesn't seem to work"; "Allow for seeing the impact of the operation before actually applying,
and rather have it's coordinates adapted by mouse placement and changing orientation too"; "you can start from a simple
shape or import, but then again you want to be able to modify it further and the panes don't allow it any more"; "The
materials is a simple, basic selector, but a user would want to see what he's applying"; and, added while it was under
way: "I also haven't found the import/export/applying of textures and multiple material layers and uv coordinates for
objects yet".

**The join** (src/objects/csg.js). Reproduced first, in node and in the browser (worker path): add, subtract and
intersect of boxes, spheres, cylinders, overlapping, touching face to face, half over (coplanar faces), one inside the
other, apart, a rod through a sphere, a torus with a rod. What was wrong: (1) the prefilter (only the faces near the
other's box enter the BSP) built an *empty* tree where one surface came nowhere near the other's box (a box inside a
sphere): an empty tree is all outside, so the inner box's walls were kept inside the sphere (add: volume 0.586 for
0.522; a small box minus a sphere round it: 0.027 left for 0). Now a ray from one of its points, its crossings counted
(`insideMesh`), decides inside or out, and the result is made at once. (2) The result was never watertight: the BSP
splits a face where the other cut it but not its neighbour along the same edge (T-junctions: 1 763 open edges on a
sphere joined to a sphere), and the vertices were welded by rounding (two points either side of a cell's edge stayed
apart): a crack the sculpt pulls open. Now the vertices are welded within the BSP's own tolerance (`weldNear`, a grid
looked at round each cell) and each open edge is split where a vertex lies on it (`closeSeams`; the rim's points a hair
apart snapped): boxes, cylinders, nested and touching shapes come out closed; a sphere's pole against another's leaves a
few sliver edges shared by three faces (under 0.5 %). (3) The Apply button kept saying "Apply: subtract" after Add was
picked (the panel was not drawn again), and the default tool (a 0.6 m sphere at 0.35, 0.35, 0.35) sits mostly inside a
1 m object, so an add showed a small bump: the preview below makes both plain. In the browser an add of the default
sphere on a box went from volume 1.000 to 1.047 and a subtract to 0.935 (the worker), as node's.

**View modes** (src/objects/stageTools.js): shaded, wireframe, shaded + wireframe, x-ray (see-through, its wireframe
over), flat colours per region (a distinct hue each), normals, clay (a matcap), uv checker; a menu over the stage and
**Z then 1–8** (1–3 stay the edit mode's: Z first); remembered (localStorage `fireSim.objects.view`). The materials of
the modes are unlit or Lambert ones (not the lit-material budget's).

**The boolean shown first** (Shape › *Show it first*, on by default): the tool drawn see-through (green add, red
subtract, yellow intersect, its wireframe over) where the mouse is on the object, its up turned to the surface's normal
(*Turned to the surface*), its middle snapped to a step (*Snap*); the result computed live in the worker (`booleanAsync`)
with a coarser tool (detail 0.25) 120 ms after it moves, in full (0.5, as applied) when it rests 650 ms, one at a time,
the latest winning, and drawn in the object's place. A click on the object or **Enter** applies it (the full result
already made is used: no wait), one step of the undo. **G / R / S** give the tool render's TransformControls (as Edit
world's gizmo), **X / Y / Z** one axis, Esc back to following, Esc again off. The tool has a turn (x, y, z in degrees,
three.js's XYZ order) as well as its middle and size; the fields follow the ghost.

**Edit mode** (Edit section; src/objects/meshEdit.js, the operations as plain data, node-tested): vertices, edges or
faces (1 / 2 / 3); a click picks (on the mesh as it is, not the drawn one split at sharp edges), Shift adds, a drag a box
(what faces the view, all in x-ray), Alt+click or a double click a loop (edges: the straightest way on, stopping at a
corner sharper than 40°) or the linked faces; A all, Alt+A none, L linked. The gizmo on what is picked (G / R / S, X /
Y / Z): moved live, applied on release as one step of the undo. **Extrude** (E: walls round the rim, the new faces picked
after), **Inset** (I, each face), **Bevel** (B: an inset whose middle is pushed out; a face's, not an edge's), **Loop
cut** (Ctrl+R: every face cut on the plane through what is picked, square to an axis), **Merge** (M), **Delete** (X),
**Fill holes** (F: each open rim fanned from its middle), **Mirror** (an axis; both halves kept or not); the whole
object moved, turned and scaled; its origin at its base, its middle or what is picked; seams marked for the unwrap.
Twins at one place (a uv seam's) move as one; uv, colours and regions are carried. **The panes after a start or an
import**: every section stopped at `need()` with "Its mesh is not in this browser." when a mesh could not be read, with
nothing to do there; now it says why (the error) and offers *Import its files again…* and *Start from a box*. An
imported model's mesh was already read to sculpt (loadDesign); it is now edited in Edit too (checked in the browser: a
textured .glb imported, 18 faces of its top extruded 0.3 m, its uv and maps kept, closed).

**Looks you can see** (Materials; src/objects/looks.js): a material browser of 46 built-in looks (render/materials.js
kinds and render/pbr.js patterns: oak planks, rusty iron, red brick, ashlar, linen, glass…), the material library's
(FT, "Your library") and one plain look per sim material, each a rendered ball (drawn once by the world's renderer, where
the patterns' textures are baked, into one small render target; else by the editor's stage), with a search and
headings. Hover: shown on the object (the ★ region, or the whole); a click gives it to the ★ region; dragged onto a
region's row or onto the object, to that region. A region keeps its look (`region.look`, `part.look` in its entry) apart
from its sim material (what burns, breaks, conducts); a look picks the sim material it goes with (`simForLook`), which can
be changed after. Drawn with the look in the stage (render/materials.js `matUnique`, untextured there: the patterns'
textures are baked on the world's renderer, a WebGL context of its own) and in the world with its pattern
(render/importedModels.js `withLooks`, render/statue.js's clone keeping it). The stage's `new
THREE.MeshStandardMaterial` per region is gone (one hand-made lit material fewer in src/).

**Textures** (Textures & UV; src/objects/texturePanel.js): the ★ region's slots, base colour, normal, roughness,
metalness, occlusion, emissive: each a thumbnail, *Load…* / *Replace…* an image (PNG, JPG, WebP), ✕; a tint, tiling and
offset. An imported glTF's normal, metallic-roughness (packed, as glTF has it), occlusion and emissive textures, an OBJ's
`norm` / `bump`, `map_Pr`, `map_Pm`, `map_Ke`, `map_ao`, an FBX's decoded maps come into their slots (textures.js
`regionSlotMaps`). Written into the `.glb` (each map embedded; `extras.regionMaps`, `extras.tex` to read them back), named
in the OBJ's `.mtl`, and so in the `.object.json` (its .glb inside). A texture given to an object without uv unwraps it
first (smart).

**UV** (src/objects/uv.js, written here: no library in node_modules, none small enough to vendor): *Unwrap* smart
(charts of faces turning less than 66° from each other and from their chart's first, parted at seams marked in Edit;
each laid flat along its mean normal and packed on shelves into 0..1), box, planar (along an axis, in metres: a tiling
texture repeats a metre), cylinder, sphere; the vertices split where the uv parts (twins at one place: booleans, the
sculpt, subdivision carry it as before). The uv editor: the islands over the ★ region's base colour (or a checker), a
click picks one, a drag moves it, the wheel scales it, ⟳ 90°, flip, fit; each change one step of the undo. The *UV
checker* view shows the stretch on the object.

**Tests**: test/objectsTools.test.js (10: the join's boxes overlapping, touching, coplanar, closed with their volumes;
one inside the other and apart; curved shapes against the whole tree; closeSeams; extrude, inset, bevel; loop cut, loop
select, linked; delete, fill, merge, move, mirror, origin; every unwrap closed and a box's six islands packed without
stretch, an island moved, uv through a boolean; the looks' catalog and search; every map slot, tint and tiling through
the .glb and the .mtl, a look through save and load); test/objectsPanel.test.js (the sections).

**In the browser** (headless Chrome, the editor's Objects): each view mode; the ghost (add and subtract) placed by the
mouse on a box's side and turned, its result live; the join applied (closed: no open edge); a box's top extruded; the
browser's 68 balls; Red brick on a box, then placed in the world with its bricks; a textured .glb imported (its base
colour and normal map in their slots), its top extruded; a cylinder unwrapped (smart: 7 islands) in the uv checker.

Left (FEAT-59, FEAT-60):
- **Material layers** (a region's look as a stack: base + paint, rust, dirt, moss, decal, each a mask painted or
  procedural, blend, opacity): not done.
- **The assistant's tools** for the Objects (setObjectView, editMesh, previewBoolean, importTexture, setMaterialLayers,
  unwrapUV): not done (the assistant's preview / apply / undo for an object's mesh is a target of its own to write).
- The patterns of a look are drawn in the world and on the browser's balls, not on the Objects' stage (another WebGL
  context: the PBR library's textures are baked on the world's); the stage shows the look's kind and colour.
- Edit: edge bevels, a loop cut slid by the mouse, knife, bridge, select by islands of normals; the box select picks a
  vertex behind the object in vertex mode; the edge loop stops at a sharp corner (no quad topology on triangles).
- The ghost's size scales evenly (S on one axis scales it all); a texture's tiling and offset are the region's, not each
  slot's; one uv set (a second only if cheap: not done); the metalness and roughness maps are packed into one glTF image
  only as given (a separate metalness and roughness map: the roughness one is written).
- A sphere's pole against another's leaves a few sliver edges shared by three faces after a join.

## Phase GA — Panes resized and moved; the board's zoom; members moved; the group's first pick (`panes2`)

(Branch `panes2`, from FY's merge: what FY left, [FEAT-57](features-plan.md) and [FEAT-58](features-plan.md).)
How each works: [editor-and-tools.md](../engine/editor-and-tools.md#panes-resized-and-moved-plan3-ga).

- **Panes resized** (ui/panes.js, every module through the one module): a docked pane's inner edge is dragged (the
  gap beside it lights; a hit test over the panes' boxes, `edgeAt`); kept between 180 and 640 px (a bottom pane
  110 px to half the window) and so that the view keeps 360 × 220 px (`fitDocks`: both side docks shrink in
  proportion); a double-click: as it was. Remembered per module (`fireSim.paneLayout`).
- **Panes moved**: the ⠿ beside the ✕ (or the pane's heading) dragged to the left, right or bottom edge, onto another
  pane (the two as tabs) or anywhere (it floats there, kept in the window); drop zones shown while dragging, Esc
  leaves it; a click on the ⠿ is the same as a menu. Two panes on an edge stack (a share each; side by side at the
  bottom). A module left as it was keeps its CSS; a changed edge is placed by `paneLayout` and the stage's root
  gets `--dockL` / `--dockR` / `--dockB`: the Rig's and the Groups' strips, the Rig's read-out, Edit world's palette
  follow; the view is framed between the docks measured (`docksOver`: floating panes frame nothing, a bottom one
  lifts the picture; the Rig's frame uses it too). The movie's timeline goes to the bottom or floats; the Story's
  side panel (a flex child) left, right or floating. **▦ View → Reset layout** puts back places and sizes.
  MCP: `setPanes` takes `dock` and `size`.
- **The Story board's zoom and pan** (story/boardOps.js `fitView`, `zoomView`, `panView`, `nodesInBox`): the wheel
  zooms about the mouse (a trackpad's pinch, Ctrl+wheel, in finer steps), + / − / 0 (fit), a − % + ⤢ box, the
  board's menu; the empty board dragged pans (a click still clears the selection), the middle button or Space
  anywhere, Shift+wheel across; **Shift+drag** on the empty board box-selects (Shift was free there; Shift-click
  on a node still adds it); a minimap once zoomed or panned (click or drag in it). Kept per story. The menus'
  "here", a node dragged and drag-to-connect work at any zoom.
- **Groups: a member moved on the stage**: its figure (picked by its feet or middle on the screen: a flock aloft as a
  herd) dragged onto another's place: the two change places (`swapMembers`, one undo step, the list follows; rings
  at the one taken and where it goes); a click picks it in the list. No formation keeps a member's own offset, so
  a move is a swap. The members' list: right-click (Make the leader, a place forward or back, Undo, Take out).
- **The group's first pick**, measured (headless Chrome, the longest frame from the pick till 4 s after): it is the
  stage's shader programs compiled the first time (the editor stage is its own WebGL context), so it depends on
  Chrome's program cache: warm, the starlings 183 ms, the deer 150–333 ms, the fire team 0.5–0.6 s; half warm
  4.7–5.5 s; an empty profile 60–75 s, before and after alike (FY's 3.9 s was one of these). The figures are now
  made a few a frame (`BUILD_MS`: no frame spends more than ~25 ms making them; the starlings all in by
  0.2–0.6 s, the deer by 0.12–0.23 s), the renderers given one stable view of the preview world (a new one a
  frame had made the men's pool and the apes anew every frame). The background compile (render/asyncCompile.js,
  render/stage.js `compileAsync`) was tried and measured: on a cold cache it moved the stop (59 s, at the pick
  instead of the module's opening) and left the home ring out for ~10 s, so it is opt-in (`?groupsAsync=1`).
- **The context menu elsewhere** (ui/contextMenu.js): Edit world's outliner (an object: Rename, Duplicate, Focus,
  Into the one above, Out, Delete), the Groups' members (above).

Tests: test/panes.test.js (every module at 1280×720, 1366×768, 1920×1080 with its docks at their smallest, largest,
too small and too large, open or folded, with and without a bottom strip: no overlaps, the view keeps its
minimum; `paneLayout` stacked, tabbed, bottom, floating; a pane resized, moved, tabbed, floated, kept, Reset; the
drop zones; the board's view; members swapped, the members' menu), 14 there; topBar 4, story 5, groups 11, groupsStage 5, rigAgents 10, editorStages 7, assistant 14, projects 12, help 8, materials 7; `node scripts/scenes.mjs check`: all 112 example projects and 47 library examples match. In the browser (headless Chrome,
1366×768): Edit world's outliner resized by its edge (the palette after it), moved to the right (stacked with the
properties), to the bottom, the properties floated (in the window), Reset layout; the Rig's properties resized and
its outliner moved to the bottom (the strip above it, the read-out after the left edge); the Groups' members tabbed
with the properties; the Story board zoomed out by the wheel and panned by a drag, a moment added there by the
menu (at the mouse), a choice dragged from a handle, a box selected, + and 0, its side panel floated; the fire
team's medic dragged onto the officer's place (they changed places; undone); the outliner's and the members'
menus; windowEntry, dunes and windowEntry in Edit world loaded with no page errors.

What's left: [FEAT-70](features-plan.md) (stacked panes share an edge equally, no snapping, the Objects' strip and a
bottom dock, keys for moving, Hide / show in the outliner, the film pane's menu, FY's folding leftovers) and
[FEAT-71](features-plan.md) (the Groups' programs ahead: one context or a warmed cache; the starlings' frame cost;
members' own places in a formation).

## Phase GB — No voxel cubes after an edit (`rebuildKeep`)

FEAT-45: placing a group in `dunes` drew the beach as stepped voxel terraces for 10–30 s. Measured first (headless
Chrome on the laptop's GPU, quality medium, Edit world; from the edit to the surface whole again, the frames that drew
the cubes):

| scene, edit | before: cubes for | cube frames | after: cubes | chunks meshed again |
| --- | --- | --- | --- | --- |
| dunes, a group placed (612 chunks) | 20.1 s | 100 | none | 0 |
| dunes, a plain rebuild | 7.7 s | 80 | none | 0 |
| dunes, a crate placed | 8.1 s | 82 | none | 12, done in 1.2 s |
| windowEntry, a group placed (416) | 17.3 s | 20 | none | 0 |
| rescueTeam, a group placed (784) | 37.0 s | 88 | none | 0 (508 before the vegetation fix) |
| portCity, a group placed (405) | 28.5 s | 49 | none | 0 |

What it was: (1) every edit builds the place's world again (main.js `load(scene, false)`: createSimulation, 0.2–1.2 s),
a new world object, and render/worldSurface.js `setWorld` threw the whole surface away: every chunk dirty, `ready`
false, the voxel cubes drawn till the last chunk came back from the two mesh workers, which share the frame with the
figures' loading after a group is placed (frames of 3–9 s). (2) Placing any object re-rolled the forests: the
generated vegetation (voxelizer.js expandVegetation) comes after the scene's own objects and was seeded by its index
there, so one more object gave every tree another shape and leaf fill: a group in rescueTeam changed 154 000 voxels
and 508 of its 784 chunks. (3) The chunk hash held the chunk's detail (lod), never hashed again when the detail changed,
so at the next change of the world's shape anywhere ~75 far chunks were meshed again for nothing (12–45 s on dunes).

What was done:
- **The surface carried over** (render/worldSurface.js `carry`): main.js marks the world built by a restart
  `rebuildOf` the one it replaces; setWorld, for a world of the same frame (`sameFrame`), keeps the chunks and
  batches, drawn as they are, and compares the two worlds (`changedColumns`: material, hidden flag, colour, finish,
  four bytes at a time; the crowns' cover; 7–50 ms): only the chunks within chunkHash's margin of a changed column are
  marked (`markChunks`, a summed-area table), meshed nearest first in the workers; a batch's old mesh is drawn till all
  its chunks are back. Every batch is shaded again from the new world; the hashes are swept after as a check. `ready`
  stays, so no cubes. Not taken (meshed anew as before): another size, a scene opened, a place crossed into.
- **Generated vegetation seeded by its place among it** (voxelizer.js `seedAt`: the build's rng and a crown's leaf
  fill), not by its owner index; BAKE_VERSION 2.
- **The chunk hash without the detail** (`chunkHash`): a change of detail marks the chunk itself.
- Tests (test/viewKeep.test.js): a place built again keeps its meshes and meshes nothing; with a change, only round
  it and the same triangles as a fresh meshing; another size not carried; changedColumns and markChunks; an object
  added leaves the generated forest as it was.

Left (ENG-80, ENG-81, ENG-82):
- An edit still builds the whole world again (0.2–1.2 s in one frame); placing a group, which adds no voxels, need not
  rebuild them at all.
- After a group is placed the frames of the figures' loading are 3–9 s long (seen with or without this change): the
  view stands still meanwhile.
- An object deleted or moved in the list still re-rolls the objects after it (their seeds are their indices).

## Phase GC — The load time and the frame at medium (`perfLoad`)

The load measured by its phases and cut (ENG-6), the frame at medium measured in five scenes and one cause cut (ENG-5).
Measured in headless Chrome on D3D11 at medium on the laptop, shared with other agents (cold: a new profile; warm: the
same profile after a clean close).

**The load, windowEntry** (the loading screen lifted): before 42.5 s cold, 31.1 s warm; after 23.9–24.6 s cold,
20.1–20.2 s warm (before the figures' stand-in, which removes the wait for their program).

What was found and done:
- `fire.loadTimes()` (src/ui/loadTimes.js): the load's phases (modules, world, view, first frame, bake, surface,
  programs, figures, ready).
- Behind the loading screen 35 of the first 45 s went to full frames no one sees: the scene is drawn every 300 ms there
  (`loadDrawMs`, `?loadDraw=0`), the frames between still mesh and check the compiles; the post passes wait for their
  programs (the scene alone into the composer's target meanwhile).
- Programs ordered: the figures' first at a world's first frame, the small ones (stand-ins, shadow depth) first in the
  background compile, the surface's, the sky dome's environment and the fluid wall's (once with the scene's fog: it was
  compiled before the fog, a variant never drawn, ~7 s) ahead of their first use.
- **The figures' program is slow because of its own code**: compiled alone on D3D it takes 48.7 s (51.1 s with three's
  own light loops, 39.7 s without sheen; a plain standard material with the same lights, fog and skinning 0.55 s): the
  camouflage's noise loops, the hash loops and the part-id branches in operator/shader.js. The figures are now drawn by
  a **stand-in** (`makeOperatorLite`: the same skinned body, lit as a standard material, a flat colour per part) while
  their program compiles; the loading screen and `sceneReady` wait for the stand-in only, and the figures switch to
  the full program everywhere when it is ready. A cut inside the program (each noise once for all parts, a5ece400) was
  reverted until its close-ups are compared (ENG-93).
- One loop per kind of light in every lit program (the unshadowed and shadowed spots and points), the lighting model
  once per kind: smaller programs, only ~5% faster to compile on D3D.
- The voxels' pattern atlas (2.2 s at every load) kept in IndexedDB (`?patternCache=0`); the dev server answers
  unchanged files with 304 (etag; pages still `no-store`).
- The loading screen waits for the figures till 20 s after the load began, not 20 s after the bake.

**The frame at medium** (ms a frame; ENG-5):

| Scene | Median | p90 | GPU | Draws | The largest parts |
|---|---|---|---|---|---|
| windowEntry | 28.8 | 48 | 20.2 | 357 | view 17.8, ropes and animals 4.3 |
| dunes | 12 | 87 | 32.5 | 93 | hitches: whole-buffer uploads (`bufferSubData` 4.4 s of 10.3) |
| portCity | 41.8 | 53 | 41.3 | 271 | three's draw 18, the surface's meshing ~10, wave spray 5.5 |
| rescueTeam | 65.2 | 79 | 44.6 | 216 | `structure()` 13, activity scans 12.3, air 7.7, water 7.6 |
| campNight | 65.6 | 115 | 53.7 | 1391 | view 45.4 (draw submission) |

Done: `structure()` gathers the movers in its one look at every solid (looked again only when the lists are made again,
`world.listStamp`): rescueTeam 2.87 → 2.27 ms a step in node, the world the same to the bit after 100 steps.

Not verified in the browser: the stand-in seen and then switched; the other four scenes' loads before and after.
What's left: ENG-90 … ENG-96.

## Phase GD — A tear that widens (`sailTears`)

Branch `sailTears`; FEAT-23 (the user, 2026-12-10): a hole or a slit in a sail, and any loaded cloth, grows under the
wind's load and its own weight, thread by thread from its ends, until it rips right across and the sail blows out;
faster in a gale and in wet or weakened cloth; stopped by a seam, a reef band or the bolt rope. Built on the one line
solver, not on the sails (the API: [physics-and-sound.md "A tear that widens"](../engine/physics-and-sound.md#a-tear-that-widens-plan3-gd),
[vehicles.md "The sails"](../engine/vehicles.md)).

- **sim/lines.js** (every cloth of the solver, grid or mesh: sails, flags, awnings, tents, curtains, clothes; a parachute
  later): `frontOf` (a cloth's tears, threads gone or weakened past `TEAR.seedDmg`, joined in line, and their ends: the
  whole threads beside them in line), `tearFront` (each step, from `heatAndBreak`: at each end the thread's load ×
  1 + 0.5·√(threads gone) against its strength left × the cloth's `tip` share × wet; past it the front runs across the
  thread at 1.2 m/s a unit over, then it parts, ragged), `seamCloth` (seams, hems, reef bands, bolt ropes: stronger and
  `tough` Infinity: never a tear's end), `clothHeld` (what still hangs between its holds; torn across), `CLOTHS[m].tip`
  and `wetTip`, `N.weak` and scorching in `strengthLeft`; `part(N, c, why, front)`.
- **ship/sails.js**: bolt ropes and reef bands (rows where the drawing has them) stop a tear, its seams slow one across
  its cloths (× 1.4); burning weakens its canvas; `s.rent` (what no longer hangs between head and clews: it flogs, ×
  0.25 of its pressure and a hard flutter) off the force on the ship with `s.torn` (src/ship/frigateSim.js); `s.blownOut`
  and the ship's note (src/ship/shipParts.js, which leaves "a holed sail splits" to the far sails); far off its loss stays
  as `s.torn`. A round shot's hole starts a tear in a gale; a musket ball's does not.
- **The men's blades** cut sails (sim/clothCut.js `bladeStroke` through `w.frigates`' nets in each one's frame).
  Hung cloth takes `seams` (sim/hangingCloth.js): the flag and the awning are hemmed (models/clothWorks.js).

**Numbers** (node, test/sailTears.test.js). A 2 m canvas slit 0.5 m across under a load along its foot: 60 kg holds;
torn across in 10.9 s under 220 kg, 1.8 s under 400 kg; under 200 kg 15.2 s dry, 1.6 s wet, 2.5 s 30 % weaker; seams
either side stop it. The frigate's main topsail slit 2 cells across (held still, wind abeam): holds in 12 m/s and 14
dry; wet (0.5) in 14 m/s across in ~15 s; in 22 m/s the tear runs from 2 s, across to the leeches' bolt ropes by 3.7
s, blown out, 21 % of its drive left. A slit down under its lowest reef band runs to the foot and stops at the band and
the foot's rope. **Cost**: the fronts nothing while there is no tear; all fourteen nets of a frigate in 22 m/s, six
slit: 7–16 µs a ship step for the fronts, her step 0.89 → 0.91 ms (1.28 → 1.30 with the machine busier).

**In the browser** (headless GPU Chrome, high; `%TEMP%/claude/sailTears-work/cap.mjs`, shots in `shots/`):
`?scenario=seaBattle` ready in 15–32 s, no page errors; the wind held at 22 m/s, she under way, the main topsail slit 2 cells across: 2
threads at 0–3 s, 4 at 4.5 s, 6 and blown out at 6 s (88 → 26 → 12–21 kN, its rags flogging, the event "the
mainTopsail splits right across and blows out"); the first run took 8–11 s; the fore topsail (old canvas, 0.45) slit
down under its reef band: ran down a cell to the foot's bolt rope and stopped there and at the band. Her sails' step
0.7 ms median, 2.5 at the 90th percentile with four sails slit (1.6–2.3 before the slits; the page's timer is 0.1 ms
and the machine shared). Shots: c-gale-before, c-tear-0s … c-tear-15s (and -close-6s, -close-15s), c-seam-0s, -4s,
-10s, -close, c-torn-sails; a-torn-sails (the first run). `?scenario=windowEntry` (ready 19 s), `?scenario=dunes` (75 s) and `?scenario=windowEntry&mode=edit` (12 s): sceneReady, no page errors (shots s-*).

**Tests**: test/sailTears.test.js (new, 7); frigateSails 15, clothCut 10, lines 9, ropes 8, clothFigure 8, clothPattern 8
(one file at a time, all pass); clothInspect 1 of 2 (its "the post" fails on the base commit too: not this phase's);
every tracked src and scripts file through `node --check`; `node scripts/scenes.mjs check` (112 example projects and 47 library examples match).

**Left**: FEAT-100 (the sail's net finer on better tiers: tears run in 2 m cells; a front part way across a cell not
drawn), FEAT-101 (the other boats' sails and the flags as nets), FEAT-102 (a split sail's halves stay joined by its leech
ropes; no sound of splitting; a garment's pattern seams are not stops; nothing in play loads a worn garment to tearing).
A sail held still in a gale is blown out of its bolt ropes whole by the damage model's over-pressure (650 Pa) before a
tear can run: under way it is not.

## Phase GE — Material layers and the Objects' assistant tools (`objectLayers`)

What FZ left of the user's Objects requests (FEAT-59, FEAT-60): "multiple material layers" on an object, a look's
pattern on the Objects' own stage, the edit tools a modeller expects, and the assistant able to do all of it.

**Material layers** (src/objects/materialLayers.js, layerPanel.js, layerTextures.js, materialLayers.worker.js). A
region's look is a stack: its base (the look, its pattern, or its own base colour map) and up to 8 layers, each a kind
with a preset (paint; rust at the edges; dirt in the cavities, multiplied; moss and dust facing up; a decal; your own),
its colours (the second its grain's), roughness, metal, relief, grain, a blend (normal, multiply, overlay, screen, add)
and an opacity, and a mask: procedural (all over, edge wear, cavities, height, facing up, noise, a decal projected:
disc, square, ring, stripes or an image) with its amount, breakup, softness, noise size, inverted; and painted with the
Objects' brush (🖌 / ⌫, Ctrl swaps; symmetry). The mask reads the mesh: each corner's normal over its smoothing group
and its curvature, the sharp convex and concave edges in a grid (edge wear and cavities are a distance to them, broken
by noise only where the mask has something). The painted dabs are points of the object (`[x, y, z, r, s]`), not of its
vertices: a split, a boolean, an unwrap keep them. The stack is **baked into the region's maps in its uv** (base colour,
a normal from the summed height, glTF's packed roughness + metalness), pure JS in a worker (1024² in ~2 s; a quick 256²
at once while a slider moves or the brush paints, the full size a moment later: 512 at medium, 1024 at high, 2048 at
ultra); the islands' rims spread a few texels. The look's pattern goes into the bake read back from the world's renderer
(below), triplanar in the object's metres. What the stage draws, what the world draws (the `.glb`'s material textures:
render/importedModels.js as any textured object), what GLB and OBJ export (the `.mtl` names the base colour, the normal
and two grey images split from the packed one); the stack is kept with the region (`region.layers`, its entry's part,
the `.glb`'s extras, the `.object.json`). The sim material is apart: a layer changes what it shows, not what burns. The
undo keeps a copy of the stack per step (design.js `cloneMesh`); a slider's drag is one step.

**A look's pattern on the Objects' stage**: the stage is a WebGL context of its own and the patterns are baked into the
world's render targets, so a brick look drew black there. Now the layers a stage material asks for are read back from
the world's renderer as plain bytes (render/pbr.js `pbrLayerPixels`, `pbrEnsure` baking them first) into the stage's
own texture arrays (`pbrContext`, 256² a layer, filled as they are wanted: `pbrContextFill`), and its materials are given
those instead of the world's (`material(name, { context })`); a plain look there no longer asks for the world's arrays.

**FEAT-59's other items** (src/objects/meshEdit.js, stageTools.js, panel.js, texturePanel.js, glb.js):
- **Edge bevels** (Ctrl+B, *Bevel edges*: `bevelEdges`): the sharp edges among the faces picked chamfered d each side
  (each face cut at d, then every vertex near an edge clamped to its chamfer's plane, a few passes: three edges make a
  small corner); closed; a box's twelve edges take 12 d²/2 of its volume (node: 0.02, 0.05, 0.1 m; a cylinder's rims).
- **A loop cut slid by the mouse** (Ctrl+R, *Slide a loop cut*): its plane drawn where the mouse is, along the axis
  (X / Y / Z another), a click cuts, Esc stops.
- **The ghost scaled on one axis**: the gizmo's S on one handle scales that axis only (the tool's `scale`; *Even*).
- **A slot's own tiling** over the region's (`region.tex.slots`): in the stage, the world and the `.glb`.
- **The edge loop across sharp corners**: stuck at a crease, it steps over it square to it (round a box).
- **The knife** (K: two clicks; `knifeCut`: the faces seen between cut along the line as the camera sees it, the
  T-junctions closed) and **Bridge** (`bridgeLoops`: two open rims joined by a band).
- **Separate metalness and roughness maps packed into one glTF image** when written (layerTextures
  `packedRoughMetal` in the page; the separate ones kept in the extras to edit).
- Not done: a second uv set; the sphere-pole sliver edges after a join (FEAT-110, FEAT-111).

**The assistant's tools for the Objects** (FEAT-60; src/editor/assistantObjects.js, the group `objects` of
assistantTools.js): `getObject` (read), `setObjectView` (view: section, view mode, camera), `editMesh` (an Edit
operation on faces picked by `select`: all, facing, a box, a region, numbers; extrude, inset, bevel, bevelEdges, loopCut,
merge, delete, fill, mirror, move, scale, origin, knife, bridge), `previewBoolean` (op, tool, middle, turn, size or one
per axis; the stage's ghost set to it), `importTexture` (a data URL, base64 or a URL into a region's slot; its tint,
tiling, a slot's own), `setMaterialLayers` (the stack whole, add, remove, set), `unwrapUV`. Each edit planned on a copy
of the object's mesh (assistantApi.js target 'object') and shown on the stage in its place (`stage.previewMesh`);
applied, one step of the Objects' undo and of the editor's (the undo tool puts the mesh back).

**Tests**: test/materialLayers.test.js (5), test/objectsEditMore.test.js (5), test/assistantObjects.test.js (3); the
FZ tests as they were (objectsTools 10, objects 13, objectsPanel 3, objectsImport 3), materials 7, libraryFiles 11,
assistant 14, assistantScripts 5, help 8.

**In the browser** (headless Chrome, D3D11, medium and high): rust over blue paint on a steel box (edge wear, a painted
rust patch, the paint erased on top to the steel) in the stage and placed in the world; a red-paint barrel with rust
dabs and grime low down in the stage and the world; Red brick's bricks on the stage; edge bevels, the loop cut's plane
following the mouse and the cut, the knife, a bridge, the loop round a box, the ghost a flat disc, a checker tiled 3 × 3
of its own, the assistant's four layers previewed on the stage then applied, undone, redone; **an MCP client**
(scripts/mcp-script-check.mjs `--only objects`, through scripts/mcp-server.mjs and the page): getObject, setObjectView,
editMesh bevelEdges, previewBoolean previewed then applied, unwrapUV, importTexture, setMaterialLayers, undo: 9 checks
passed, no page error. windowEntry, dunes and windowEntry in Edit world load with no page error.

Left: FEAT-110 … FEAT-113.

## Phase GF — Areas side by side, the rest: the crossing made ahead, the builds off the page, cars over borders

(Branch `seamless3`; [ENG-13](engine-plan.md#seamless-areas-and-streaming); docs/engine/world-and-places.md "Areas side by
side", performance-and-rendering.md "Areas side by side". The user: "finish the seamless areas", ENG-13's list in order.)

**1. The crossing's hitch.** Measured first with FU's walk (the Port city's harbour ↔ highway border walked three
times, headless Chrome on the laptop's GPU, medium) and every frame round a crossing broken down (the main loop's laps,
the GL calls' time, a CPU profile of each long frame: `%TEMP%/claude/seamless3-work` bench.mjs, diag.mjs, fdiag.mjs).
What the frames after a crossing held, and what was done:
- *The new area's first simulation steps* (146 ms the first): the area you walk or drive up to is made one that runs on
  the way (main.js `prepareNext`: once its view is made ahead, createSimulation on the world built ahead) and its first
  step is taken on a frame of its own, whatever the tier's near rate; no neighbour steps in the 2 s after a crossing;
  the area left keeps its air solver's GPU grid while it runs near (it was sent again whole, 50 ms).
- *A program compiled at once* (160–240 ms): render/asyncCompile.js let a material through when its *current* program
  was ready, and a material drawn two ways (a plain mesh and an instanced one) has a program for each, the current one
  the last drawn: now every program of the material must be in. A material disposed and drawn again is forgotten and
  compiled in the background as a new one. The post's precompile takes the full-screen quads' materials too (the media
  march, 0.8 s on D3D the first time the media came on). A flush starts compiles within 10 ms, the rest the next frame.
- *What setWorld still made*: the made-ahead sea depth thrown away by setBathy (26 ms), the cars' shaped bodies and
  their look from the voxels (render/cars.js kept per world, its nearest-voxel search with number keys: 83 ms), the
  trains (render/trains.js: the line's units kept over a change of place: 93 ms), the grass's grid (render/grassFur.js
  kept per world, its meshes and program across worlds), the stand-in of the area left (render/proxies.js: put aside and
  made ahead), the GPU sweep (a few frames later; what the scene draws taken on the way), the menu's water summary
  (once per world), the weather's panel (only for another weather), the coarse level of the area left (shaded a share
  a step), a boat's draft (kept by its params).
- *The area made ahead was the wrong one* on the Fantasy isle (by the camera's gap, and the smithy inside the village):
  now the one you are going to, 3 m ahead of you; the island group was made at the crossing, 430–780 ms.
- *The island group's material made anew* at each crossing (render/archipelago.js), the old one disposed: its program
  was linked again at the first draw after the crossing (90–120 ms); one material now, its uniforms set per zone.
- *A place left took the voyages back* at each of its steps as a neighbour (voyage/voyages.js `idle`): its boats put
  on and taken off the water each time, 170 ms a step.

**Measured** (the laptop shared with other agents; the same day; base = feec0246 in a worktree of its own):

| Port city, harbour ↔ highway, walked | base | after |
|---|---|---|
| the crossing's own work | 100, 92, 65 ms | 26, 14, 11 ms |
| the worst frame within 1.5 s | 268, 304, 268 ms | 106, 90, 106 ms |
| a normal frame (median) | 54, 36, 63 ms | 36, 18, 36 ms (18: the screen's rate; a frame is ~36) |

| Fantasy isle, the gaps walked (gap.mjs: from 1.5 m inside the edge, the area made ahead first) | base | after |
|---|---|---|
| the crossing's own work: village → island, back; → siege, back; → frigate, back | 1269, 1028; 91, 1052; 738, 891 ms | 56, 69; 22, 45; 32, 45 ms |
| the worst frame within 1.5 s | at least the work | 550, 516; 350, 233; 450, 450 ms |
| a frame there before the crossing (median) | 160–640 ms | 50–117 ms (350 after a crossing back) |

The crossing itself is now a frame like the others on the Fantasy isle (the island group's heights and mesh sampled
ahead, faster near the border, and kept for the walk back: they were made in the crossing's frame, 300–480 ms); the
frames after it are not: 3–7 × the frame before (ENG-122).

**2. The Fantasy isle's village → island and → siege gaps.** The cause: **the worker that builds places ahead had not
loaded since 2026-11-19**: ai/agents.js imported operator/animAdjust.js, which imports three, and a bare `three` has no
import map in a worker, so its module graph failed (an error event with no message) and sim/prebuild.js fell back for
good to building every place on the page's thread in idle callbacks: slow, frames of 0.3–1.7 s while a place was
built, and on the Fantasy isle (a dozen places near) the island could wait minutes. The data of the adjustment sets is
now three-free (operator/animSets.js, re-exported by animAdjust.js); test/seamlessAhead.test.js walks the worker's
imports for a bare one. In the browser the worker now builds the isle's places in 0.25–2.6 s each (the island 0.8 s,
the great forest 2.6 s), eight of them in the first 22 s. Also: a worker that fails is tried again (and none to be had
now is waited for) instead of falling back for good; an area you are near is wanted urgently (it may let go of places
only seen, not of another near one, and stays urgent while you are near: prebuild `touch`); one too big for the room
now does not hold up the rest. The village → siege gap's middle is blocked by the siege's timbers over a 2.75 m drop:
crossed further east. **Walked in the browser**: village → island and back, village → siege and back, village →
frigate and back (gap.mjs; shots gap*-village-*.png).

**3. A car over a border in the browser.** Why FU's car "took no throttle": it hit the harbour's edge as a wall and its
engine died ("the front stove in"): the rigid-body core's vehicle collider (physics/vehicleCore.js) made the world's
edges walls whatever lay beyond. Now `beyondSolid`: past an open edge the area beside's voxels (w.beyond), a wall only
where there is none or it is not built; a car driven up to an area not built yet is braked short of it
(walk/carDrive.js `holdEdge`, main.js followBorder) instead of wrecked on its edge. **Driven in the browser**: the
harbour's own truck (car-19, its voxels) through the terminal's gate (raised by radio) and over the border into the
highway at 12 m/s: the crossing's own work 25 ms, its 46 voxels put down in the highway at once (owner 30001) and
driven on at 43 km/h (shot drv8-A-harbour-car-into-highway.png); a car spawned on the highway driven up the kerb's slope
into the city (259 ms of work: the city's view not made ahead in the few seconds it had). The frames while driving into
the highway at 12 m/s were 140–320 ms against 37 (the highway coming in at speed): not within twice a frame.

**4. A neighbour city's residents and traffic** (render/scenery.js `cityLife`): a city's life drawn as the city you
are in draws it far off (render/cityLife.js, a renderer of its own per neighbour, `maxPeople`, `maxCars`), within the
tier's `people` and a new `traffic` (render/quality.js `areas`: ultra 300, high 200, medium 120, low 40, lowest 0),
placed five times a second. A city has its life only once it runs (world.city is made by createSimulation): a
neighbour city built ahead and not yet run (not walked up to: prepareNext makes it run within 40 m) shows none. And a
zone made to run from its description (main.js `zoneDesc`: crossed into, or run as a neighbour) had no city life at
all: zoneDesc did not carry `zone.city`, so a city driven into over a border was empty (shot drv8-C-city-traffic.png);
it carries the zone now (its city, within, exposure; not its railway's commuters). In node a city zone made so has its
300 residents and 92 cars.
It is drawn at the neighbour's coarse level too (its full surface is the last to come in), from a renderer in the
place's own group. **In the browser**: a car stopped on the highway 25 m short of the city (drive3.mjs): the city made
to run on the approach, its life there, drawn with its traffic lights and its cars on its streets (shot
drv10-C-neighbour-city-traffic.png; the same spot before, its life drawn only at the full level, not in yet: none,
drv9-C-…). Not measured: its cost a frame (five placements a second of at most 120 cars and 200 people). A car stopped
there did not climb the kerb's ramp from rest (at speed it drives up it, drv8: into the city, 259 ms of crossing work).

**5. A neighbour's surface gathered in a worker**: not done (ENG-120).

**6. What flies from a neighbour back into the area you are in**: every area's edges are open in its own frame
(main.js `edgesOf`: w.beyond of the area that runs, of the one left and of each one made to run), so an arrow, a
grenade, a shell from a neighbour (stepped at the full rate while it flies: flyNeighbours) goes on into the area you
are in, or into a third. Node only (the hand-over is FU's carryFlying; not shown in the browser).

**7. A car carried into another area carries its voxels** (sim/areas.js `carryCar(…, { voxels })`, `landCarried`): its
voxels' state now (burnt, holed, hot, its fuel) read from the area it leaves and held aboard while it straddles the
border, drawn as itself meanwhile; put into the next area's grid once all of it is over it, under an owner of that
world's (30000 up, w.carOwners: not ground to its own wheels), a body of its own taken up from them at its next step.
In node: test/seamlessAhead.test.js (six voxels aboard, put down once over the next grid, a charred one still
charred and hot); in the browser: the harbour's truck above.

**Tests**: test/seamlessAhead.test.js (new, 13: an area near built ahead however full the budget, kept urgent, the one
you are going to first, one too big not holding the rest up; a disposed material and a material drawn two ways
waiting for their programs; the stand-in made ahead and put aside; the trains kept; the cars' bodies kept per world; a neighbour city within the tier's budget;
a car's voxels carried and put down; the core's collider past an open edge; the worker's imports); seamless 14,
scenery 5, places 8, portCity 7, cars 16, culling 16, qualityTiers 15, worldSurface 16, viewKeep 6, sceneFiles 12,
asyncCompile 8, trails 6, voyages 11, animAdjust 12, animEditor 2, vehiclesCore 6, fantasy 9, carrierHull 3, edgeSnow 4
(one file at a time, all pass);
vehicleWorld 8 of 9 (its "debris … dents a parked car" fails on the base commit too). Every tracked src and scripts file
through `node --check`; `node scripts/scenes.mjs check` (112 example projects and 47 library examples match).

**Browser** (headless, medium): `?scenario=windowEntry` (ready 15 s), `?scenario=dunes` (13 s), portCity (15 s), fantasy (48 s) and
`?scenario=windowEntry&mode=edit` (21 s): sceneReady, no page errors (loadcheck.mjs on the final code; shots loadcheck-*.png).
The walks and drives above: bench.mjs (the Port city's walk), diag.mjs/fdiag.mjs (each frame's parts), gap.mjs (the
Fantasy isle's gaps), drive3.mjs (cars), wprobe2.mjs (the worker), all in `%TEMP%/claude/seamless3-work`, shots in `shots/`.

**Left**: ENG-120 … ENG-126.

## Phase GG — The assistant's tools in Continue, loaded on demand and trimmed (`continueTools`)

(Branch `continueTools`; docs/local-ai-continue.md, docs/engine/assistant-architecture.md, editor-and-tools.md "A small
model". GE added the 📦 Objects' seven tools as a group; the local model in Continue + Ollama has ~20 000 tokens and
every request carries its tools.)

**Continue's config and rules.** `objects` is among the groups in .continue/mcpServers/engine.yaml, docs/local-ai-continue.md
and .continue/rules/project.md, with ready-made `--tools` lines and their sizes: `look,scene,world` (the default) ~4 700,
`look,objects` ~3 700 (object work), `look,objects,materials` ~5 000, `look,scene,objects` ~5 200 (with `bridgeStatus`).
The rule tells the model its list does not change in a chat: a group it lacks, it names and asks the user to add.

**One measure for every group**: the JSON of its tools as `tools/list` sends them, at ~4 characters a token
(`mcpToolTokens`; `node scripts/mcp-server.mjs --sizes`). Continue passes the model ~80 % of it (name, description,
schema; not the titles and hints): `look,scene,world` is ~3 800 there. The old table's numbers were from another
measure and older tools (90 then, 102 now); all re-measured.

**Tools loaded on demand over MCP.** Started with a `--tools` subset, the server also offers `loadTools` and
`unloadTools` (`groups`: an enum of the groups not loaded, or loaded; `loadTools`' description lists each with what it
is for, as the pane's `moreTools`): the groups change while connected, `tools.listChanged` is true, and
`notifications/tools/list_changed` follows the call's answer; the answer gives the groups, tools and tokens now offered.
A tool not offered is refused with the group to load. With all tools (the default) or `--no-load` (`ENGINE_MCP_LOAD=0`)
neither is offered and `listChanged` is false, as before. `bridgeStatus` is always there.

**What Continue does with it: nothing.** Its MCP connection lists the tools once, when it connects
(continuedev/continue main, core/context/mcp/MCPConnection.ts `connectClient`: `listTools` once; "TODO register server
notification handlers" where a handler would go; the CLI's extensions/cli/src/services/MCPService.ts the same: `listTools`
on connect and restart only; checked 2026-12-12, the file last changed 2026-03-21). So engine.yaml passes `--no-load`
(a `loadTools` that did not change its list would only mislead the model), and the way for Continue stays the static
`--tools` line: change it, the server restarts. Clients that re-read the list (Claude Code) can start with `--tools look`.

**Trimmed** (same schemas: types, enums, minimums and maximums, required; the behaviour unchanged, the tests the same):
the 📦 Objects' descriptions and argument texts (defaults in brackets, no prose the enum already says; the layer
grammar of `setMaterialLayers` kept, it is what the schema cannot say), the scripts group's shared arguments (kind, id,
story, the step ref, the condition grammar), and every edit's apply note (in its description and its `apply`).

| tools/list JSON, chars/4 | before | after |
|---|---|---|
| objects (7) | 3 107 | 2 477 |
| scripts (16) | 7 228 | 6 346 |
| look (9) / scene (9) / world (10) | 1 163 / 1 600 / 2 061 | 1 163 / 1 480 / 1 965 |
| files / notes / agents / body | 1 673 / 1 284 / 2 763 / 4 779 | 1 577 / 1 212 / 2 595 / 4 611 |
| animation / groups / materials / movie | 1 112 / 1 337 / 1 458 / 2 547 | 1 064 / 1 241 / 1 386 / 2 499 |
| all (102) | 31 956 | 29 460 |
| look,objects | 4 270 | 3 639 |

**The words.** `pickToolGroups` picks `objects` for twelve object phrasings (bevel, extrude, inset, a loop cut, a boolean
hole, unwrap, a texture into a slot, a decal, edge wear, wireframe, x-ray, the objects module, 📦) and not for eight
others (rain, a jet on a deck, a beard, a cue, the selection, a video, a squad, a tree moved). The 📦 in the pattern
never matched (a `\b` before an emoji needs a word character): now outside it.

**Tests**: test/assistantMcpLoad.test.js (the server over stdio with a fake page: load, the notification after the answer,
a loaded tool called through the page, loading again changes nothing, a wrong group, unload; all tools and `--no-load`
without them; the words; the sizes' ceilings); assistant, assistantObjects, assistantScripts, help as they were.
Tests: assistant 14/14, assistantMcpLoad 4/4, assistantObjects 3/3, assistantScripts 5/5, help 8/8; `node --check` on
the 1 046 tracked src/*.js and scripts/*.mjs.

**An MCP client in the browser** (scripts/mcp-script-check.mjs `--only objects` through scripts/mcp-server.mjs, headless
Chrome on the laptop's GPU, the trimmed tools): the first run failed 2 of 9: `getObject` right after `openExample` said
"its mesh is not read yet" and `setObjectView` the same (the example opened in the module was still reading its mesh;
GE's run had been lucky). editor/assistantObjects.js `docOf` now waits for an object still loading (up to 10 s); the
second run: 9 checks passed, no page error. windowEntry and windowEntry in Edit load with no page error (one 404 for a
resource each, as before).

**Left** (features-plan.md): FEAT-130 (body, agents and movie trimmed the same way), FEAT-131 (Continue and
list_changed), FEAT-132 (the sizes in the model's own tokens), FEAT-133 (the objects words' false friends).

## Phase GH — The tool groups trimmed, measured in a model's tokens, picked better (`toolsTrim`)

(Branch `toolsTrim`; FEAT-130, FEAT-132, FEAT-133. GG trimmed `objects` and the shared arguments of `scripts`;
the other groups still had their long texts, the sizes were an estimate, and the 📦 Objects' words caught world
questions.)

**Trimmed** (FEAT-130): `body`, `agents` and `movie` the way GG trimmed the Objects (shorter descriptions and
argument texts, defaults in brackets, no prose the enum or the range already says, nothing said twice across
tools), then every other group: `look`, `scene`, `world`, `files`, `notes`, `animation`, `groups`, `materials`,
and the shared bits (the agent's name, the object's id, a point, `apply`; an `onClash` shared by openExample and
importItem). The schemas are the same: every tool's names, kinds, titles, types, enums, minimums and maximums and
required were dumped with the descriptions stripped before and after, and compared equal. The behaviour is the
page's and did not change.

| tools/list JSON, chars/4 | before (GG) | after |
|---|---|---|
| body (8) / agents (12) / movie (8) | 4 611 / 2 595 / 2 499 | 3 788 / 2 117 / 2 028 |
| look (9) / scene (9) / world (10) | 1 163 / 1 480 / 1 965 | 1 040 / 1 347 / 1 694 |
| files / notes / animation | 1 577 / 1 212 / 1 064 | 1 310 / 1 048 / 932 |
| groups / materials / objects / scripts | 1 241 / 1 386 / 2 477 / 6 346 | 1 043 / 1 219 / 2 465 / 6 326 |
| all (102) | 29 460 | 26 228 |
| look,scene,world / look,objects | ~4 600 / 3 639 | 4 080 / 3 505 |

`body` without any description at all is ~2 000: the rest of it is its schema (the face's and the groom's spots,
the brushes, the garments' operations). test/assistantMcpLoad.test.js has a ceiling for every group now (GH's
size and a little room), and for `look,objects`, `look,scene,world` and all.

**In the model's own tokens** (FEAT-132): scripts/toolTokens.mjs (also `node scripts/mcp-server.mjs --sizes
--ollama <model> [--base <url>]`) sends each group's tools to a local model as Continue sends them (OpenAI function
tools: name, description, the input schema with `apply`), one token generated, and reads Ollama's
`prompt_eval_count` (or `usage.prompt_tokens` with `--api openai`), less the same request without tools. Each
request starts with a nonce of one length, so Ollama's prompt cache cannot shorten a count. Ollama is not installed
on this machine (nothing on 127.0.0.1:11434), so the real numbers are **not measured**: the script is tested against
a mocked server (test/toolTokens.test.js: the counts, the nonce against a cache, the OpenAI-style endpoint, a model
not found, no server, the mcp-server flag), and docs/local-ai-continue.md has a column waiting for them (FEAT-160).
What Continue passes the model is ~80 % of the chars/4 figure (`look,scene,world`: ~3 250 of ~4 150).

**The words** (FEAT-133): `pickToolGroups`' 📦 Objects words are in two kinds now: the mesh operations' own
(extrude, bevel, inset, loop cut, knife, boolean, uv, unwrap, a decal, edge wear, wireframe, x-ray, vertices, a
normal map, a texture slot, material layers, the objects module, 📦) call for the group; the words it shares with
the world (bridge, layers, rust, texture, thicker, thinner, a hole, faces, edges, a slot, smooth, a seam…) only with
an object's word beside them (the object, a lid, a crate, a box, a barrel, a prop, a model, a handle, its faces…).
"Make the lid thicker" picks it; "build a bridge over the river", "add layers of snow on the roofs", "park a rusty
car by the gate", "change the textures of the wall to brick", "make the wall thicker" do not. The other groups'
false friends fenced the same way: play/pause not before the movie, a script or a clip (world); open not before a
door (files); a question only as "open questions" (notes); looks only as someone's looks (agents); face, coat and
body only as a person's (body: not "face north", "a coat of paint", "a body of water"); units not "units of"
(groups); wood not "woods" (materials); shot not "was shot", camera not a security camera (movie); story not "a
two-story house", steps not "two steps forward" or "steps up to the porch", trigger not "pull the trigger"
(scripts). New words where they were missing: o’clock with a curly apostrophe, patrol and formation, medics.
The pane's `moreTools` stays for a group the words miss. The phrasing test: 64 phrasings over all twelve groups
(each a few that must pick it, a few near misses that must not) and the 37 of the Objects' own list: none wrong;
the old words got 31 of those 101 wrong.

**Tests**: assistant 14/14, assistantObjects 3/3, assistantScripts 5/5, assistantMcpLoad 5/5, toolTokens 3/3 (new),
help 8/8; the tests that call the body, agents and movie tools: bodyDesign 10/10, bodyDesignRig 3/3, rigAgents 10/10,
libraryFileMenu 6/6, projects 12/12, sceneFiles 12/12. `node --check` on the 1 047 tracked src/*.js and scripts/*.mjs.

**An MCP client in the browser** (headless Chrome on the laptop's GPU, scripts/mcp-script-check.mjs through
scripts/mcp-server.mjs over the trimmed tools): the scripts' check with `--authoring` (film, sceneFilm, story,
conversation; newAgent, showAgent, setAgentSculpt, sculptFace, groomBrush, getGarment, editGarment, makeClip, keyClip,
the library material and the group): 68 checks, 0 failed, no page error; `--only objects`: 9 checks, 0 failed, no page
error. windowEntry and windowEntry in Edit load with no page error (one 404 for a resource each, as before). The
movie's tools (addShot, record, wait, playMovie, setCamera, getRecording) are not in that check; their schemas are
unchanged (checked) and assistant.test.js calls addShot and getRecording through a fake page; record, wait,
playMovie and setCamera were last driven in a browser by FR's mcp-showcase.

**Left** (features-plan.md): FEAT-160 (the real counts from Qwen3 Coder), FEAT-161 (the scripts group, the biggest
left), FEAT-162 (the group words in other languages); FEAT-131 (Continue and list_changed) as GG left it.

## Phase GI — The story works with characters and objects: their properties and attitudes (`storyProps`)

**Status: Done.** The user's request: the story editor must let a workflow be scripted from what the
game's objects and characters are now (which character is dead, whom we talked to already…).

- story/story.js: the condition `{ agent: '<name, label or unit>', state: 'dead' | 'alive' | 'alerted' |
  'fled' | 'joined' }` (agentsNamed, agentState: exact name, label or unit first, else part of it; the
  living and the dead, alerted: alerted, investigating or attacking; fled: fleeing or far from home;
  joined: side blue), read from the world each frame (runner.js ctx.agent); `{ met: '<name or unit>' }`
  (metAny): a talk ended with that character, kept on the run as `run.met` from each `talkEnded`
  event's name and unit, with the talk's end kept in the path so replay restores it.
- A choice's action `{ agent, attitude }` (join, pass, alarm, attack): runner.js applies dialogue.js
  applyAttitude to each living character named, its events into the world's (alarm raises it).
- story/dialogue.js: a reply's `when` also takes `{ talked: conversation id }` and `{ met: name or
  unit }` (startTalk copies the run's talked and met; runner.js open passes them, who() adds the
  agent's unit to the events). conversationEditor.js offers both conditions.
- story/storyPage.js: *When* lists *A character* (the character, and dead / alive / alerted / fled /
  joined) and *Talked to a character*; *Then set a character's attitude* (the character, his
  attitude) under the choice's actions; describe() puts them in words on the board.
- editor/assistantScripts.js: the story conditions `agent`, `met`, the reply conditions `met`,
  `talked`, the story actions `agent`, `attitude` (validated and listed as the words the tools take).
- The object condition also takes objects and items by their state: `present`, `burning`,
  `destroyed`, `removed` (taken out of the world by `removeObject`), and `picked up` (a pickup of the
  world: a key, an extinguisher, a hose reel; by its id, type, key or label, part of it too).
  storyPage.js offers them in *It is*; the object field takes a written name or id (with the library's
  names offered).
- Tests: test/storyAgents.test.js (the character states and conditions; met kept, replayed, tested in
  a reply; the attitude action on the living, the dead left alone; the object and item states).
- **The agent statuses, one list** (`story/agentStatus.js`): `statusOf`/`countStatuses`/`AGENT_STATES` define
  `dead`, `down` (wounded down, knocked out till now by `knockedUntil`, thrown, crawling hurt: the same list
  as `ai/closeCombat.js isDown`), `asleep` (a man asleep `anim 'sleep'`/ `cur.kind 'sleep'`, a dog or an
  animal `asleep`, `state/sleeping 'sleep'`), `alerted`, `fled`, `joined`, `alive`. `story.js agentState`/
  `groupState` read them (old group words kept: `down` = dead plus down, `seen` = alerted; new counts
  `dead/down/asleep/alerted/joined/alive`); `storyPage.js` builds both status selects from `AGENT_STATES`;
  the face rig (`operator/faceAnim.js faceStateOf`: the `asleep` expression, lids shut, and a down man's
  pain; no blink, glance, speech or wobble on a still face) and the plain figure (`render/enemies.js
  restPose` lying asleep, `setMood`'s dim blue sleep and dim brown down lights) read them too, with the
  world's time passed (for `knockedUntil`).

## Phase GK — The frames after a group is placed and campNight's draws (`p1Frames`)

Branch `p1Frames`; the two P1 frame items of the [engine plan](engine-plan.md): ENG-81 (frames of 3–16 s after a group
is placed) and ENG-90 (campNight's 1 391 draws). Measured in headless Chrome on D3D11 at medium on the laptop, shared
with another agent (the frame times are noisy; the draws are not).

**ENG-81: what stood the view still.** windowEntry in Edit world, a squad (Fire team, 3 men) placed, every frame for
40 s after:

| | longest frames (ms) | frames over 100 ms (their sum) | drapes on the main thread |
|---|---|---|---|
| before (b28c358f) | 16 356, 15 771, 11 831, 485 | 5 (44.6 s) | 6, 40.1 s |
| the drape in a worker | 1 816, 1 009, 625, 496 | 8 (4.5 s) | none (6 in the worker) |
| and the flesh basis in a worker | 2 672 (the placing frame), 896, 805, 539, 255 | 17 (6.7 s, a busier run) | none |

- **The drape in a worker** (sim/clothDrape.worker.js; operator/clothFigure.js `drapesFor`): a design (his clothes,
  his build, the kit) not yet draped is sent to the `drape` kind of the page's worker pool (ui/workers.js, two at
  most, not cancelled with the scene: a drape is kept by design); every figure of the design waits on the one task
  (`drapesPending()`), wearing his old painted clothes, and takes his garments when it is in (`ClothRig.set` again,
  if he still wants them). The same drapes as on the main thread (to float rounding); on the main thread where there
  are no workers (node, the tests) or the worker fails; inlined in the Rig's one-file build.
- **The flesh basis in a worker** (operator/fleshBasis.worker.js; sculptLayers.js `basisLater`): the first figure with
  a build of his own on a base mesh spent 0.7–1.9 s in `basisOf` (surfaceBasis, smoothDirs); now he wears the average
  body's mesh till the worker's basis is in, then every figure waiting on it takes his bake (`basisPending()`).
- **Left** (a CPU profile of the 9 s after the placing): the placing frame itself (placeGroup's rebuild ~0.46 s,
  ENG-80; the editor's annotations refreshed ~0.47 s), the figures' first build of a groom (~0.6 s), the weapon kind's
  clips baked (~0.45 s), program switches and compiles (~0.55 s).

**ENG-90: campNight's draws.** One frame's draws by owner (main pass and shadow): 1 501 → 1 027. 240 frames at medium:

| | draws a frame | median | p90 | the view's lap | GPU |
|---|---|---|---|---|---|
| before (b28c358f) | 1 415 | 143.2 | 295 | 88.6 | 56.3 |
| after | 959 | 123.0 | 252 | 80.7 | 64.9 |

(In GC, on a quieter machine: 1 391 draws, median 65.6 ms.)
- **The carrier's deck drawn beside you** (render/scenery.js, render/vehicles.js `mergeParts`): its parked jets were
  571 draws (each ~44 parts of its own materials, for the damage of the flight); in a frozen place they stand still, so
  each is merged by how its materials look (render/mergeStatic.js `mergeByMaterial(…, { alike })`, `sameLook`: the
  library's materials alike in program, colour and uniforms are one): 44 → 13 draws a jet, darkened as one by its char.
- **The drone camp** (render/campPower.js): the drones, the jammers, the mast's lattice, the chair and the desk's boxes
  a mesh a material in each node the level of detail hides (63 + 56 into the shadow → 18 + 11); the screens, the lamps,
  the LEDs and the beacon kept as they were. The solar park's rails and posts and every cable: one mesh each.
- **The deck's fittings** (render/props.js `MERGED`): a mast's lattice, a radar's elements (merged within what
  turns), the catapults, the arresting wires, the nets: a mesh a material (the radar array 20 → 6).
- Tests: test/clothDrapeWorker.test.js, test/fleshBasisWorker.test.js (the workers faked on the thread: the painted
  clothes and the average body meanwhile, one task a design, the same result as on the main thread, the fallback),
  test/propsMerge.test.js (the camp 126 → 31 draws, its lit parts kept and switched, its level of detail; the fittings,
  the radar still turning; a jet 44 → 13 draws, darkened by its char; `sameLook`).

**Left**: ENG-81's frames of 0.5–0.9 s (above); ENG-90's draws as listed there (the jets still 13 each, the surface's
chunks, the camp's small props, the figures).

## Order

## Phase GJ — Fabric you can name, skin that takes the light (`p1Look`)

The AAA plan's P1 materials ([AAA-4](AAA-plan.md#people) garments, [AAA-2](AAA-plan.md#people) skin; its steps A3 and
A6 in part), procedural (no textures added, no installs), through the material library.

What was done:
- **The library's sheen** (render/materials.js): `mat(kind, { sheen, sheenRough })`: a MeshPhysicalMaterial with the
  Charlie sheen, its colour the albedo's square root (a dyed fibre's); untextured materials only; part of the cache key.
- **A garment's material is the library's** (operator/clothFigure.js `clothMaterial`): `matUnique('fabric' | 'canvas' |
  'leather', { maps: false, vary: 0, rain: 0, settle: 0, sheen })` with the garment's own patch over the library's (was
  a hand-made MeshStandardMaterial whose sheen was never drawn). The hand-made literal budget (test/materials.test.js)
  was over at 121 after FEAT-177; it is 119 again (this one and the model library preview's).
- **The fabric** (`FABRICS`, `FABRIC_GLSL`): by cloth, a weave (cotton plain, denim twill with gold topstitching, wool
  twill, or knitted in a T-shirt, a scarf, a hood, gloves; canvas, nylon ripstop with its 5.5 mm grid, silk satin,
  leather grain), its relief a bump by the surface gradient in the pattern's metres (Mikkelsen's: no tangents), the
  yarn's streaks along the warp, a soft crumple a few cm across; along every panel edge the cloth turned in (a dark
  fold), the allowance's welt and a row of stitches (`seamNearness`: each vertex's nearness to its panel's border, the
  `aSeam` attribute, shared by the live cloth's mesh). Each part band-limited to the pixel (faded to its mean under ~2
  pixels, so no moiré far off) and off on low and lowest (the library's `detail`); soaked, the
  relief flattens.
- **The skin's light** (operator/shader.js `SKIN_LIGHT`, garment.js `skinSurf`): three's direct diffuse, where the
  surface is skin (`sSSS`), wrapped round the terminator per channel (red the furthest: pre-integrated scattering's
  shape without its table, the red bleed at a shadow's edge), its red lit by the normal before the relief (`sN0`); the
  occlusion warmer on skin. Every rung and tier. At the close rung (the ladder's skin 2: medium and up) pores as small
  pits, larger on the nose and the cheeks, rougher and a little darker in them, and the skin's criss-cross of fine
  lines; too fine to see, the highlight a little broader.

**The cost** (windowEntry at medium, headless Chrome on D3D11, the GPU's time of the frame's renders by timer query,
median of each run's frames; before and after served in turn, four runs each, the laptop shared with another agent):

| View | Before (ms) | After (ms) |
|---|---|---|
| The default view | 20.5, 24.9, 24.3, 23.7 (median 24.0) | 24.9, 23.7, 25.9, 23.3 (median 24.3) |
| 2.3 m from a soldier | 37.5, 40.3, 37.2, 34.8 (median 37.4) | 39.6, 44.9, 37.4, 38.9 (median 39.3) |

A run varies by ±10 %: about +1 % in the default view and up to +5 % close to a man, within the noise. The Rig's
stage (its own renderer, no timer): 6–8 ms of main thread a frame before and after, 33 ms frames (the stage's cap).

Tests: test/fabricSkin.test.js (the sheen, the garment's material and its shader, the seams' nearness, the skin's light
and pores in the operator program); test/materials.test.js (the budget), shaderAnchors, clothFigure, clothPull,
bodyWeatherFig, garment, faceSculpt, bodyDesign, renderPerf green. Browser: windowEntry and its Rig loaded, the dressed
civilian's garments by the library (MeshPhysicalMaterial, `aSeam` on every garment), no shader errors.

What's left: the strain-driven wrinkle normal, CC0 fabric scans for hero close-ups, the boots' shell in the Rig, the
clipping (AAA-9); a dual specular lobe, a screen-space SSS blur on high/ultra, the ears' and nostrils' transmission,
the chest's seam (AAA-2); a timer on the Rig stage's renderer.

## Phase GO — Crews as groups: stations on a moving object, orders as data, members working a machine (`crewGroups`)

Branch `crewGroups`; FEAT-190, FEAT-191 and FEAT-192 of the [features plan](features-plan.md) (the audit of src/ship,
sub, harbour, camp, voyage): a ship's crew is a group of the general mechanism (ai/groups.js), loaded from a group
file, its men at stations in her frame, set to work by orders that are data, working her through her machine's pivots
and controls by their clips' acts. The ship's physics (sails, rigging, guns' ballistics, damage) untouched.

- **Stations on a moving object** (FEAT-190; ai/stations.js): an object names its stations in its own frame through a
  provider (`registerStations(test, list)`; `stationsOf(obj)` cached on it, `stationAt`, `matchStations` by a glob:
  `*` within a dot, `**` across). A formation slot `station:<id or pattern>` is a station (`slotStations`); a member's
  place is the station's through `obj.toWorld` (`stationWorld`, `memberWorld`), so it turns and heels with her
  (`holdStation` walks a man back to his). The frigate's (src/ship/shipStations.js `frigateStations`):
  `gun.<gun>.<role>`, `brace.<line>.<k>`, `line.<line>.<k>`, `yard.<yard>.<k>` (aloft), `capstan.<bar>.<0|1>`,
  `helm.<k>`, `pump.<k>`, `anchor.<id>.<task>`; the submarine's (sub/subCrew.js `subHomeStations`): `home.<role>.<k>`,
  `mess.fore|aft.<k>`. groups.js: a `stations` formation (its slots kept only when given), `behaviour.vessel`
  (frigate, submarine), each placed member's `stationSlot`; crew.js: a man with a station stands by at it (not aloft)
  when idle.
- **Orders as data** (FEAT-191; ai/orders.js): `{ id, order, priority, when, arg, o, claim { role, strict, n, min,
  near }, do, drives { control, by: share | man, rate, ratePerMan, max }, preempt [{ after, below }] }`
  (`normalizeOrder`, `mergeOrders` field by field over the defaults, `pickMembers`: the free by role rank then
  distance, then men off lower orders as the preempt rules allow with time; `driveRate`). crew.js's `CREW_ORDERS`:
  setSail, furl, setAll, furlAll, brace, tack, wear, letGo, weigh, beatToQuarters, fireParty (priority 80; after 3 s
  off anything below 60, after 10 s below 80), carpenter, demo; a group's `behaviour.orders` merged over them, the
  standing ones (`when`: start, underWay, atAnchor, fire, leaks, quarters) posted each second. The tasks claim
  through `crew.pick` and give men up through `onPreempt` (a sail's gang refilled, a gun's crew doubling up, the
  powder boy reassigned). The fire party (shipFire.js: the party only) is claimed by its order, its douse rate the
  order's `ratePerMan`, released when the fire is out; the carpenter (`CarpenterTask`) goes to the lowest leak and
  sets `ship.repairHands`.
- **Members working a machine** (FEAT-192; ai/machineOps.js): a machine is pivots and controls by name
  (`machineOf`, `pivotValue`, `operate`, `drivePivot`); a clip's acts bind to them (`{ act, control, args, with }` or
  `{ act, pivot, set | by }`, `actHandlers`, `actsOf`). The frigate's (src/ship/shipMachine.js `shipMachine`): the
  guns' controls, brace, letGo, weigh; the pivots `capstan.pawls`, `capstan.bars`, `capstan.angle`, `<gun>.lid`,
  `<gun>.run`, `<gun>.elevation`, `<yard>.brace`. The gun drill (crewClips.js `GUN_DRILL_ACTS`: sponge, cartridge, wad,
  shot, ram, prime, aim → elevate, fire) and the capstan (`CAPSTAN_ACTS`) through them, each act logged (by, role,
  clip, u). Short-handed (crewSkills.js `shortHandedK(have, need)` = (need / have)^0.7 in [1, 2.6], in `crewTimeK`):
  a man down, the others double his post and the drill is slower; no powder boy, the cartridge twice as long.
- **The group files** (src/ship/crewGroups.js; exported by scenes.mjs to public/examples/groups, *Ships’ crews* in the
  Groups library): `frigate-crew` (50: gunners, topmen, able seamen, helmsmen, the carpenters, the boys, each at a
  station; her orders) and `gun-crew` (a gun's captain, three hands and a powder boy at `gun.starboard.7`, to quarters
  from the start). Placed (models/agentGroup.js), a group with a vessel is that vessel carrying its crew group
  (groups.js `groupVehicles`; the frigate's `crewGroup` param; frigateWorld.js `crewFromGroup`).
- Tests: test/stations.test.js (5), test/crewOrders.test.js (5: make sail claims the topmen and the set rises only
  while they haul; a fire preempts the sheets), test/crewMachines.test.js (4: the gun crew's drill from clip acts,
  slower with a man down), test/crewGroups.test.js (3: the frigate crew from its file mans its stations under way;
  the gun crew from gun-crew.group.json; the files round-trip through the library), test/groups.test.js (the ship
  crews in the library).

**Left**: FEAT-193 (groups of groups and fleets), FEAT-194 (a dispatch behaviour), FEAT-195 (a day plan), FEAT-196
(paths on a moving deck: crewNav and aloftRoute as group pathing); shipParts reading `ship.repairHands` (the ship's
engine).

## Phase GP — The Rig workbench made real: hit zones, hit it, view, physics (`rigDamage`)

Branch `rigDamage`; five P0 items of the [features plan](features-plan.md): FEAT-172 (the user's hit zones used by
the simulation), FEAT-174 (hit it, for every kind), FEAT-173 (the View switches draw), FEAT-179 (physics and
environment on every rig) and FEAT-170 (one Rig UI). The rig files (FEAT-175, 176, 171) are another branch's.

- **FEAT-172: the zones the simulation uses.** The zone model left the workbench for src/models/hitZones.js (the
  📦 library's words too: blood, oil, fuel, fatal; a zone linked to a bone or a part; `toLibraryZone`). The tables
  are the defaults (src/sim/zoneTables.js `defaultZones`: the human's sim/wounds.js ZONES, the animal's
  models/creatureZones.js, the dragon's and phoenix's, a vehicle's models/vehicleZones.js); `applyItemZones` writes
  the user's into them in place (and back from a snapshot), so every reader (the hit tests, the AI's aim, the
  drawings) uses them; the human's are a multiplier over the table's (src/models/humanZones.js, the anatomy's
  segments to zones). src/sim/itemZones.js keeps them for the simulation: a zone the user added on a human or an
  animal is hit first, a changed zone carries its own hit points (`strikeZone`) and plays its effect once
  (sim/wounds.js `zoneEffect`: bleeding, a fire, slowed, a part broken off, killed); a vehicle's destroyed part
  reports its effect (models/vehicleZones.js `hitPart`). Saved on the item's rig (`hitZones`, what a rig file
  carries) and on its library entry; createSimulation applies them (`applyStoredZones`).
- **FEAT-174 / 173: the bench** (src/rig/rigBench.js), over whatever kind is on the Rig: a force (bullet, arrow,
  shell, blast, a blade, a push), a click on the item (the zone under the cursor) or a zone's Hit; the damage on the
  zone's hit points, the kind's own hit (the dragon's and phoenix's health, a vehicle's parts, a soldier's wounds),
  the effect played (blood, oil or fuel, smoke, fire as sprites; the linked part broken off and thrown; a stagger;
  death), the readout and Reset to whole. The View draws the skeleton (bones, or the tree of named parts), the IK
  ends, the physics boxes (the largest 60) and the added zones, with the object hidden or shown: lines and points,
  no new mesh materials.
- **FEAT-179: the environment.** Land, sea or air; gravity; buoyancy (on the sea a box hull of its size and mass,
  sim/buoyancy.js, Archimedes decides its draft or that it sinks; in the air a lift × its weight); wind and weather
  (sim/wind.js gusts); a push, a push down and a tow; the item moved in a group of its own, put back after. The motor
  boat floats by its own hull now (rig/vehicles.js: `makeBody` with its weight, its hull holed when shot), as the row
  boat did; the workbench's wind goes to it.
- **FEAT-170: one UI.** The dragon's, the phoenix's, the helicopter's, a vehicle's and the parts' own controls are
  moved into the workbench's sections (Animations, Hit zones, Hit it) and put back in their pane when another kind
  comes; opening a non-human kind opens the workbench.
- Tests: test/itemZones.test.js (the defaults for every kind; a car's zones edited and restored; the animal, dragon,
  phoenix; the strike and the library's words; a scene round: a torso at ×0, at ×1.5 with fire, an added pouch that
  kills; stored zones applied), test/rigWorkbench.test.js (the panel's wiring to the stage). In headless Chrome
  (ropes-work/rigdmg-check.mjs): the dragon, a tank, the boat and the car selected, the view drawn, hit by a shell
  and by a click, on a stormy sea.

**Left**: a zone added on the dragon, the phoenix or a vehicle is hit on the Rig but not yet in a scene's own ray
tests; the dragon, the phoenix and the helicopter fly by their own code (not moved by the bench's environment); the
human's own tabs (gear, skills, agent, looks, body) beside the workbench; the Animations section (FEAT-171).

## Order

## Phase GN — The ship on the engine (`shipEngine`)

Branch `shipEngine`; the [engine plan](engine-plan.md)'s ENG-130 … ENG-134 (the ship on the engine): the frigate as an
object of pieces (a wooden hull, cloth sails, hemp lines) whose fire, breaches, flooding, parted lines, torn and burning
sails, rams, groundings and fallen men are the engine's general laws, the ship's code adapting its data to them. Her
behaviour and look kept; each case proved on the engine in test/shipOnEngine.test.js (14 tests). Documented in
[physics and sound: the ship on the engine](../engine/physics-and-sound.md#the-ship-on-the-engine-plan3-gn).

- **ENG-130: the direct duplicates.** The stashed hull's fire under way (src/ship/frigateWorld.js `stepStashFire`, its own
  `STASH_FIRE` gone) is physics/chunkFire.js `stepChunkFire`, which gained hooks for any voxels off the grid (`place`,
  `active`, `gone`, `wet`, `toAir`, the grid's skin, `flameFlux`); a shot's way through her voxels is sim/tankGun.js's
  energy-budget `penetrator` (the tank gun's own penetration uses it too); a ball's skip on the sea is sim/ballistics.js
  `resolveImpact` (a `waterShot` class: a heavy sphere's fixed critical angle, Johnson's, its edge sharp at 7° as the old rule's), with the ball's own seeded
  random so the world's is not drawn on.
- **ENG-131: flooding.** sim/buoyancy.js gained a hold of compartments (`makeHold`, `stepFlood`, `holdWater`: holes,
  openings between parts, pumps, water poured in, each part's free surface level in the world) and settling on the
  bed (`restOnBed`). The frigate's leaks (two sides joined by her well and her gun deck) and her foundering (her ports as
  holes), and the submarine's flooding, are it. (Her hold's open share 0.9 of her cells: at 0.7 it held less than her
  reserve buoyancy and she would not go down.)
- **ENG-132: the rig's lines.** sim/lines.js `RIG_HEMP` (hemp kinds by role, scaled to their breaking load: `PARTS.breakN`
  reads them); near the eye a line so loaded is an engine line hauled by the load (`haulLine`, `pullLine`) and parts
  where the solver's tension passes its breaking load ('overload'); far off the timer as before.
- **ENG-133: a sail's damage is its cloth's.** src/ship/sails.js `tearSail` (a strike, a blast, a split, flogging open its
  net's threads in their tear order; far off a coarse net, not stepped or drawn, kept as the record and widened by
  `tearTo` in a gale), `sailNet`, `readTorn` (`s.torn` read back from the net). The cloth's own fire (sim/lines.js
  `igniteNet`, `stepNetFire`, `netBurnt`: up three times as fast as across, fanned by the wind, threads burnt through,
  burning scraps) is a sail's burning (src/ship/shipParts.js `igniteSail`). A mended sail's net is made anew.
- **ENG-134: collisions, links and ragdolls.** physics/hullContact.js (`ramContact`, `bedContact`: the laws of a ram and of a
  keel on the bed) under src/ship/tactics.js `stepCollisions` and `stepGrounding`; the ragdolls of a moving frame
  (`makeFrameWorld`, `stepFrameWorld`, `settleFrameBody`) and a man held by a moving point (`snatchMan`, `releaseMan`,
  `stepSnatched`) in sim/bodyRagdoll.js, src/ship/deckRagdoll.js adapting them. The engine imports no ship now:
  sim/worldSteps.js (`onWorldStep`, `runWorldSteps`; src/ship/worldSteps.js registers the frigates and the shipyards),
  sim/flung.js `frameFalls`, sim/kraken.js `PREY`, sim/clothCut.js on the sails' nets.
- Tests: test/shipOnEngine.test.js (a stashed oak wall burns and spreads, quenched under the waterline; the penetrator
  stops, breaks and exits; a ball skips at a grazing angle; a breach lowers the freeboard and lists her, the pumps hold a
  small leak, a hull settles on the bed; a sheet parts when the sail's load passes its breaking load; a sail in a gale
  splits far off, at rest not, set burning it burns through; a cloth burns through by its own fire; the ram and bed
  laws; a ram holes the struck ship; rock holes a keel, sand only drags; a frame ragdoll falls and settles, a held man
  is carried; no sim/ or physics/ file imports src/ship).

**Left**: the hulls are not bodies in the shared PhysicsWorld and the grapnels and a fouled stem are not its joints (their
laws are the engine's: ENG-135's one hull); shipFire.js's combustion and its own tearing of a sail (ENG-136);
shipParts.js's `shotThroughLines` still meets her lines by the ship's geometry.

## Order

## Phase GL — The frames after a group is placed, a crossing, and a boat put on the water (`p1Engine`)

Branch `p1Engine`; three P1 frame items of the [engine plan](engine-plan.md): ENG-81 (the frames after a group is
placed, after GK), ENG-121 (the Port city's crossing within twice a frame) and ENG-122 (the Fantasy isle's frames after
a crossing). When and where things are built only: the hair, the clothes and the faces look as they did (the hair's
arrays and the bare body's skin weights checked equal to the old build's). Measured in headless Chrome on D3D11 at
medium on the laptop, shared with up to two other agents (the frame times are noisy).

**ENG-81.** windowEntry in Edit world, a squad (Fire team) placed, every frame for 20 s after:

| | longest frames (ms) | frames over 100 ms (their sum) |
|---|---|---|
| before (e07b140a), three runs | 1 983 / 872 / 660 / 531; 598 / 579 / 454 / 271; 1 001 / 544 / 537 / 535 | 14 (5.6 s); 6 (2.3 s); 10 (4.4 s) |
| after, four runs | 512 / 185 / 148; 478 / 184 / 176; 547 / 256 / 156 / 134; 396 / 209 / 107 | 3 (0.8 s); 4 (0.9 s); 9 (1.7 s); 4 (0.8 s) |

- **A groom's hair made in a worker** (operator/hairBuild.js, three-free: the shells' and the cards' arrays;
  operator/hairBuild.worker.js; hairGroom.js `cachedLater`, `HAIR_WORKER`, `hairPending()`): a groom not yet built is
  sent to the `hair` kind of the page's worker pool (two at most), one task a groom and its looks; the man is bald a few
  frames and takes his hair when it is in, if he still wants it. The same arrays as on the main thread; on the main
  thread where there are no workers (node, the tests); inlined in the Rig's one-file build. Was ~0.36–0.6 s a groom.
- **A weapon kind's clips baked when first played** (operator/rig.js `weaponClips`, `swapClips`, `actionOf`): each clip
  a getter that bakes itself, each action too; the clip playing is baked at once. Was ~0.41 s a kind.
- **The bare body spread over frames** (rig.js `loadAnatAssets`, `skinWeightsLater`): its parts skinned a frame each,
  the body's skin weights a few thousand vertices a frame (the same weights). Was ~0.19 s in one frame.
- **The notes' pins** (editor/annotationsUi.js): a scene without notes made a new empty list each tick, so the outliner
  was refreshed every 120 ms (50–180 ms each); now it is compared by the scene's own list.
- **Left**: the placing frame (the rebuild, ENG-80, ~0.45 s) and a program used before its compile is done
  (`getProgramInfoLog` at its first draw, up to ~0.55 s now and then).

**ENG-121.** portCity, harbour → highway → harbour → highway on foot, the worst frame within 1.5 s of each crossing
(p1e-port, from GF's bench; the medians are the run's, the machine loaded):

| | worst frames (ms) | the run's median frame (ms) |
|---|---|---|
| before (e07b140a) | 717, 629, 664; 699, 572, 516 | 88–90; 71–75 |
| after | 450, 300, 350 | 100–166 |

- **A surface not whole yet in play** (render/worldSurface.js `playSendMs`, render/view.js `inPlay`): after a crossing
  whose area was not made ahead in time (`adopted: false`) the smooth surface was meshed in as many whole jobs as the
  pool took, in one frame (250–370 ms); in play it is gathered 12 ms a frame now, as when it is whole. Behind the
  loading screen it still takes them all.
- **Left** (CPU profiles of the frames after): a program used before its compile is done (`getProgramInfoLog` at its
  first draw: 370 ms in the shadow pass, 330 in the main), GPU uploads (~1 000 `bufferSubData` in one frame). Not yet
  twice a frame.

**ENG-122.** **A float's rest and its first tuning kept** (sim/buoyancy.js `equilibrium`, `tune`; `eqKey`): by the
float's spec (loads, flotation, windage, the water's density) and its state (where, mass, the sea's level, the yaw,
roll and pitch asked for), at most 256; a copy each time. A boat put on the water again (voyage/voyages.js `putFloat`,
the same spec on the same sea) costs nothing: in node 8–27 ms of rest and 34–52 ms of tuning a boat → 0 ms the
second time. Not measured in the browser here (the machine shared); GF's worst frames there were 233–550 ms, the
boats' part 40–150 ms. **Left**: the first time a spec is put on the water, the new area's first draws and figures.

Tests: test/placeFrames.test.js (the hair worker faked on the thread: bald meanwhile, the same arrays, one task a groom,
a cache hit, a looks change; the lazy clips and actions; no outliner refresh a tick; the worker's imports not bare; a
boat's rest kept); groomFigure, groom, faceSculpt, soldierKit, weaponposes, annotations, clipShip, doorsVehicles,
clothFigure, sculptFigure, voyages, meshPool, worldSurface, seamlessAhead green; buoyancy green but for "the islet's red
and blue boats" (keel 0.027 m under the sea), which fails on the base too. Browser: windowEntry with a squad placed and
portCity's three crossings, no page errors but three's D3D warnings.

What's left: the program used before its compile is done (asyncCompile: a program's key changed after its background
compile, or its shadow variant never compiled ahead), the placing frame's rebuild (ENG-80), the crossing's GPU uploads,
a browser run of the Fantasy isle's crossings.

## Order

## Phase GM — Faces at a close-up, the clothes fitted to the sculpted body (`p1Body`)

The AAA plan's P1 figures ([AAA-9](AAA-plan.md#people) cloth through the body, [AAA-1](AAA-plan.md#people) faces; its
steps A3 and A5 in part), procedural (no scans, no installs).

What was done:
- **The drapes fitted to the body as drawn** (sim/clothDrape.js `fitDrapes`, `bodyIndex`): the drape is made on the
  average skeleton against the layers' field (`SC.skinDepth` and the layers' growth), but the body drawn is his bake
  (muscle, fat, the brush sculpt) carried onto his skeleton by its skin, so an obese chest, a woman's hips and seat
  stood through the cloth. Now each design's drapes are fitted to the body mesh: both taken into his build's rest
  space (operator/clothFigure.js `bodyMaps`: rigLayout's bone maps, a vertex of bone i to J'ᵢ + Mᵢ(v − Rᵢ);
  `mapPoints`, `unmapPoints` with each vertex's blended map), each garment pushed out of the mesh to its offset (the
  closest point on the nearest vertex's triangles, a 3 cm grid), the push spread to the cloth round it along the edges
  (`FIT.spread`, four passes), the garment over the ones under it, and where it lies at its offset over the skin
  (within 0.6–2.4 cm of it; live panels excepted) skinned as the skin under it (the body's weights at that triangle's
  barycentre), so the cloth on his chest moves as his chest does and a jacket with the shirt under it; then back to the
  bind pose.
- **When** (`fittedFor`, `ClothRig.fit`): once per design and body mesh (four kept a design), when he is dressed, when
  his body is rebuilt and when his build changes; in the Rig's sculpt mode (the Body tab) to his live copy, once a
  stroke or a slider has rested 0.3 s (its positions' version the key). Before, nothing was fitted there: the heavy
  man's body stood through his jacket at the shoulders, the forearms and the knees (`p1body-bodyB4-cloth-heavyMan-*`
  against `p1body-bodyA7-cloth-heavyMan-*`). About 0.15–0.25 s on the main thread a garment set in the browser (the
  laptop loaded), at a change only; the drape itself stays in the worker. `CLOTH_STATS.fits`, `fitMs`.
- **The eyes' size** (operator/faceRig.js `EYE_SCALE`): the slider scales the eye, its lids and its pit ±8 % (was
  ±14 %: the eyeball 15.4 mm at 1, a doll's; the look of a large or small eye is the lids' opening).
- **The nasolabial fold** (operator/sculpt.js gFace): a soft crease under the cheek's fullness beside it (was a 1.1 mm
  groove 2.7 mm wide, a hard line on a young face); its painted age line (garment.js skinSurf) a soft shade.
- **The lids' shade on the eyeball** (garment.js, the eye's branch): by where this pose's lid edges are (faceRig.js
  lidPoint: the lid, the squint, the sculpt's arcs), the ball's point turned by the gaze as the vertex shader turns
  it: a band under the upper lid, less over the lower, the corners darker (was a shade by height on the ball at rest,
  which turned with the eye).
- **The lips** (skinSurf): deeper towards the line between them, the upper's pale roll along its border, the lower's
  middle wetter.

**The cost** (windowEntry at medium, headless Chrome, the GPU's time of the frame's renders by timer query, median of
each run's frames; before and after served in turn, two runs each, the laptop shared with other agents):

| View | Before (ms) | After (ms) |
|---|---|---|
| The default view | 45.2, 40.3 | 40.8, 41.9 |
| 2.3 m from a soldier | 56.6, 56.0 | 56.8, 56.4 |

Within the noise (the near view +0.5 %): windowEntry's soldiers wear no pattern clothes (no drape, no fit), and the
face's changes are a few instructions in the eye's branch and the skin's.

Tests: test/clothFit.test.js (new: pushed out to the offset and the push spread, the layers kept, the skin's weights
taken near the skin at its offset and blended out, a jacket's too, the bone maps' round trip and the fit in their
space); test/clothFigure.test.js (new: no vertex of a shirt or trousers inside the obese or the woman's body at rest,
fitted again when the build changes); clothDrapeWorker, clothPull, clothPattern, faceAnim, faceSculpt, garment,
fabricSkin, shaderAnchors, materials green. Browser: the Rig (threeTrees) with the heavy man and the tall woman
dressed (shirt, trousers, jacket) and the faces (base, woman, max) at a close-up, no shader errors; windowEntry
loaded.

What's left: posed, the deep creases where the body meets itself (the buttock on the thigh, the armpit in a crouch or
an aim) and the shirt through the jacket in a crouch: a mask of the skin under a garment, a posed pass of the layer
push; the fit in the drape worker if it shows; the woman's long head (the fem deltas); a scanned or high-frequency
face base and detail normals by region (AAA-1).

## Order

## Phase GQ — Retopology and remeshing (`retopo`)

Branch `retopo`; FEAT-144 of the [features plan](features-plan.md) (P1, L): a new surface for a sculpted, scanned or
generated mesh, in the Objects module (Model › Shape › **Remesh**) and by the assistant, in a worker
(objects/remesh.worker.js, `remeshAsync`; on the thread in node). Nothing vendored: every part written here, plain
JS importing nothing bare.

- **Voxel remesh** (objects/voxelRemesh.js): a signed distance on a grid at the voxel size asked (capped at 8 M
  points), its zero by marching cubes (shared edge vertices: welded, closed). Each point within r = √3·h of the
  surface gets its exact distance and a side by the interpolated normal; the outside is a flood from the grid's
  border through the points further than r, and on through the near points in front of a surface whose ways to it
  agree, a few steps from the far ones; what it misses is inside. So open, crossing, inside-out and hollow meshes
  all come out one closed solid: the TRELLIS camel is a hollow skin 1.4 cm thick in places (its parts' walls
  thinner than a voxel), which the first version, signing the near points by their side alone, turned into 1 351
  parts with its legs in crumbs; it is one part now. Symmetric: the grid made symmetric about x = 0, the +x half's
  field mirrored. Regions (and colours) by the nearest face of the original (objects/meshQuery.js `TriGrid`).
- **Quad remesh** (objects/quadRemesh.js): on the original when it is closed, manifold and not over 60 triangles a
  quad asked, else on a voxel copy at half the edge; parts smaller than four squares dropped; the edge L from the
  base's area and the count asked, corrected after rounds 2 and 4. Eight rounds of Botsch–Kobbelt isotropic
  remeshing (split over 1.55 L, collapse under 0.75 L, valence-3 vertices taken out, flips to valence 6, tangential
  smoothing), each vertex put back on the base along its normal onto faces facing its way; meanwhile a 4-RoSy cross
  field (sharp edges over **Sharp edges kept over**, 40°, and the curvature's directions as its prior, smoothed by
  Gauss–Seidel) and, from round 3, each vertex drawn onto the field's lattice (Instant Meshes' position field, the
  neighbours' votes rounded to lattice steps). Then the triangles paired into quads greedily by how square and how
  along the field the pair is, with swaps (an unpaired triangle takes a neighbour whose partner pairs another).
  **All quads**: each polygon split once more (quads only). **Symmetric**: the +x half remeshed with its rim on the
  plane kept as a feature line, mirrored and welded (a polygon lying on the plane dropped with its twin).
- **The original's look carried over** (objects/remesh.js, objects/bake.js): regions per face, a quad's two
  triangles one region; colours per vertex; pieces' faces remapped (`remapPieces`); a new smart uv (angle 50°); the
  normal map (the original's surface in the new one's cotangent frame, three.js's convention) and each slot's image
  (the colour map, rough, metal, ao, emissive) sampled at the closest point of the original, dilated, as
  `remesh_normal.png`, `remesh_<slot>.png`. Default on for quads, a choice for voxels.
- **Decimate** (objects/decimate.js): quadric error edge collapses on the welded places, uv by wedges; planes that
  keep the rims, region borders and uv seams; a pass keeping the uv whole, then one with the seams eased so the count
  is reached; the LOD's levels (objects/lod.js `simplifyMesh`, library.js `saveLod`: each level from the one before)
  by it, vertex clustering only where it cannot reach the count.
- **The UI** (objects/panel.js, objects/stage.js): Method (Quads, Voxel, Decimate), the count or voxel size (the
  faces it will make shown), sharp angle, all quads, normal map, symmetric; **Preview** draws it in the object's
  place with its wire (the quads' edges, light blue), counts and time in the status, nothing changed; **Apply** one
  undo step; Cancel, another object or another section drops it.
- **The assistant**: `remesh` (voxel or decimate) and `quadRemesh` in the one tool table, in the objects group,
  previewed on the stage and applied as the other object edits are (assistantObjects.js).

**Measured** (node, the laptop shared with two other agents; the time with the uv and the bake):

| mesh | operation | faces | quads | closed | time |
|---|---|---|---|---|---|
| TRELLIS camel (imported/camel), 145 830 triangles, not closed | voxel 0.02 m | 66 152 triangles | | yes | 4.6 s |
| | quads 3 000 | 3 221 (5 886 triangles) | 83 % | yes | 5.0 s |
| | quads 3 000, symmetric (across its length: a stress) | 3 156 (5 852 triangles) | 85 % | yes | 13.9 s |
| | quads 8 000 | 7 986 (14 822 triangles) | 86 % | yes | 10.8 s |
| | decimate 20 000 / 4 000 | 20 000 / 4 000 | | (as it came) | 2.6 / 3.1 s |
| sculpted sphere (160 pulls and creases), 52 180 triangles | voxel 0.015 m | 46 300 triangles | | yes | 0.7 s |
| | quads 2 000 | 2 069 (3 900 triangles) | 88 % | yes | 5.4 s |
| | quads 2 000, symmetric | 1 942 | 91 % | yes | 4.1 s |
| | quads 2 000, all quads | 2 160 | 100 % | yes | 3.3 s |
| | decimate 5 000 | 5 000 | | yes | 0.7 s |

In the browser (Chrome, the worker, the camel's 1 k texture baked): the camel's quads 3 000 in 9.1 s, its voxels at
0.02 m in 9.5 s; a sculpted sphere (31 370 triangles) to 1 466 symmetric quads (88 %) in 3.5 s, applied (2 750 triangles) and undone (31 370); no page errors. Screenshots: ropes-work/shots/retopo-camel-before.png, retopo-camel-quad3000.png,
retopo-camel-voxel.png, retopo-camel-quad3000-shaded.png, retopo-sculpt-before.png, retopo-sculpt-quad1500-sym.png.

Tests: test/remesh.test.js (voxel: overlapping parts once, a sheet a slab, a hollow skin one filled part, symmetric,
the camel closed and one part; quads: counts, share, closed, sharp edges, symmetric, all quads; an object's regions,
maps baked into a new uv, pieces; decimate to the target with uv and regions, the LOD by it; the panel's preview,
Apply, undo; the assistant's tools); objects, objectsPanel, objectsTools, objectsEditMore, objectsImport, objectLod,
lod, assistantObjects, assistant, materials green; toolTokens' "objects 7 tools" was already stale (14 before, 16
now). Browser: windowEntry in Objects loaded, no page errors.

**Left**: a source normal map carried into the bake (only its colour and the other slots are); the sharp edges kept
on a voxel base (they are on an input base); the pieces' remap undone with the mesh (the mesh is); the quads' share
at high counts on a generated model (~70–86 %); the voxel size's face estimate from the original's area (high for a
hollow skin); a few dark spots in the camel's baked colour (not looked into).

## Order









M → N → O → P → Q → R → S → T → W → U → V → Y → X → Z → AA → AB → AC → AD → AE → AF → AG → AH → AI → AJ → AK → AL → AM → AN → AO → AP → AQ → AR → AS → AT → AU → AV; then, split by domain, AW → AX → AY → AZ → BA → BB → BC (the frigate), BD (the railway), BE → BF (boats in the waves), BG → BH (animations), BI (the sea battle and its tactics) → BJ (the kraken: sighted and fled from by BI's tactics), BK (voyages), BI → BL (the docks and the shipyard: mending BI's damage) → BM (the intro movie, over all of them) → BN (ballistics and the sea's sounds); BO (the forests' creatures: the giant spider, monkeys, songbirds); BP (the forest floor: ground cover and webs in the trees, the webs drawn anew); BN → BQ (hail, on BN's ballistics); BR (the castle's court and its approach); BS (the submarine); BR → BT (the great hall and the king's feast, in BR's castle); BU (the game layer: saves, menus, gamepad, languages, access, the profiler); then the requests of 2026-11-23, a branch or more each: BV (faces: `faces`, `faces2`), BW (clouds: `clouds`), BX (shores and dunes: `dunes`, `water2`, `water3`, `water4`), BY (water-shy animals, apes, fish: `creatures3`, `creatures4`, `creatures5`), BZ and CA (the dog's scent; the soldiers' window entry, blocked ways, laser marks, flares: `soldiers2`), CB → CC (senses by mirrors and glass, the light; then the cameras as a sense: `surveil`, `nightSight`), CD (creaking wood: `creak`), CE (exhaust and the car in winter, shaped car bodies: `winterCar`, `cars2`), CF (the quality audit: `qualityAudit`), CA + CC + CD + CE → CG (the office raid film over them: `officeMovie`, `office2`), CE → CH (the road, the weather and the wind on a car, the user's later request: `carDynamics`); CI (the night's light and the fixes after the browser check `verify7`: `night2`, `water2`–`water4`, `office2`; the tests steadied under load: `fixTests6`, `fixTests7`); then the requests of 2026-11-27, a branch or more each: CJ (the top bar: `editorUx`), CK (the Rig around named agents: `rigAgents`), CL (editing any animation: `animEdit2`, `animEdit3`), CM (sculpting: `sculptBody`, `sculptSkin`, `sculptLook`, then `sculptFur`), CN (the terrain take-over: `terrainTake`), CO (gravity and time zones: `zones`, `zonesFix`), CP (the winter look: `winterRoad`, `winterLook`), CQ (riders and bikes: `riders`, `bikeLook`, `kitFix`), CR (the office look and the film light: `officeLook`, `filmLight`), CS (Groups: `groups`), CT (Objects: `objects`), CU (the night sky: `nightSky`), CV (weapons as things, attachments, the sniper, the view, the follow cam: `weapons`); then the requests of 2026-11-30: CW (the Terrain editor, more: `terrainEditor2`, part 1 of 3), CX (water on the land and the sea by its floor: `terrainWater`, part 2 of 3), CY (vibration and pressure waves: `terrainShake`, part 3 of 3); then the requests of 2026-12-01: CZ (nature's forces: `natureForces`), DA (rigged vehicles and doors, getting in and out by a clip, a clip's soundtrack: `rigVehicles`), DB (sculpted faces: `sculptFaces`), DD (moving through water and blood in it: `waterFx`), DC (forces, damage and destruction: `destruction`), DE (clouds, the wind on the map, bamboo: `weatherLook`), DF (spells, bodies, senses: `bodyCombat`), DG (crews, groups, ship damage: `crewsShips`), DH (scene files: `sceneFiles`), DJ (scene looks: `sceneLook`), DI (open points: `openFixes`), DK (skyValley: `skyValley`), DL (water and sand: `waterSand`), DN (help: `helpPages`), DM (glass and hail: `glassHail`), DP (climbing: `climbTech`), DO (films: `filmScript`), DQ (anatomy: `anatomy`), DR (climbing gym: `climbGym`), DS (leftovers: `leftovers`), DT (ground and dust: `groundDust`), DU (water: `oneWater`), DV (vehicles: `oneVehicles`), DW (spell hall: `spellHall`), DX (bodies and sound: `bodiesSound`), DY (spell fixes: `spellFix`), DZ (sim core: `simCore`), EA (render core: `renderCore`), EB (fire and particles: `fireFx`), EC (lookups: `lookups`), ED (people drawn: `peopleDrawn`), EF (blasts and rays: `blastRays`), EE (navigation: `pathfinding`), EH (small merges: `smallMerges`), EG (ropes and cloth: `ropes`), EJ (editor stages: `editorStages`), EI (materials: `materials`), EK (flung bodies: `flungBody`), EL (film looks: `filmLooks`), EM (formations: `formations`), EN (voices: `voices`), EO (diver bubbles: `diverBubbles`), EP (example projects: `examples`), EQ (mirrors and reflections: `mirrors`), ER (pass-through spell: `passThrough`), ES (close combat: `closeCombat`), ET (figure looks: `figureLooks`), EU (tyres: `tyres`), EV (agent kit: `agentKit`), EW (settling dust: `dustLayer`), EY (culling: `culling`), EX (cloth cut and torn: `clothCut`), EZ (cenote: `cenote`), FA (the dragon breaks walls: `dragonWalls`), FB (martial arts and wall moves: `moves`), FC (insects: `insects`), FD (one collision rule: `collisions`), FF (soft bodies: `softBodies`), FE (animal moods and seasons: `animalLife`), FH (body design: `bodyDesign`), FI (culling, second pass: `culling2`), FK (feathers: `feathers`), FL (water with weight and force: `waterForce`), FO (the round-5 look problems: `backlogLook`), FP (the backlog verified: `backlogVerify`), FQ (feathers like the fur: `featherFur`), FR (the MCP test drive and teaser: `mcpShowcase`), FS (seamless areas: `seamless`). (The voyages were called BI, then BJ, in their own branch before the merges: the letters now are BI the sea battle, BJ the kraken, BK the voyages, BL the docks, BM the intro. In their own branches the forest floor, the castle's court and the submarine were each called BN, hail BO, the feast FEAST and the game layer GL: they are BP, BR, BS, BQ, BT and BU now.), FG (sails on the line solver: `sails`), FJ (trees in detail: `treeDetail`), FM (the MCP assistant: `mcpAssistant`), FN (annotations: `annotations`), FU (seamless areas finished: `seamless2`), FT (the missing MCP tools and script CRUD: `mcpTools`), FV (three.js r187: `threeUpgrade`), FX (the TODO split into three plans: `todoPlans`), FW (library files like scenes: `libraryFiles`), FY (panes hidden and folding; the story board's menus: `panes`), FZ (Objects: views, the join, previewed operations, editing, a material browser: `objectsTools`), GA (panes resized and moved; the board's zoom; members moved; the group's first pick: `panes2`), GB (no voxel cubes after an edit: `rebuildKeep`), GC (the load time and the frame at medium: `perfLoad`), GD (a tear that widens: `sailTears`), GE (material layers and the Objects' assistant tools: `objectLayers`), GF (seamless areas, the rest: `seamless3`), GG (the assistant's tools in Continue, loaded on demand and trimmed: `continueTools`), GH (the tool groups trimmed, measured in a model's tokens, picked better: `toolsTrim`), GK (the frames after a group is placed and campNight's draws: `p1Frames`), GJ (fabric you can name, skin that takes the light: `p1Look`), GO (crews as groups: `crewGroups`), GN (the ship on the engine: `shipEngine`), GL (the frames after a group is placed, a crossing, and a boat put on the water: `p1Engine`), GM (faces at a close-up, the clothes fitted to the sculpted body: `p1Body`), GP (the Rig workbench made real: `rigDamage`), GQ (retopology and remeshing: `retopo`), GR (the rigs as files: `rigFiles`), GT (wet, mud, stains and sand on skin, cloth and hair: `wetTraces`), GS (P0 objects: parts and species: `p0Objects`), GZ (buildings, props, trees and machines from their files: `filesProps`), GV (forces from a rig's animation: `rigForces`), GU (worn gear as the library's objects: `wornGear`), GU (worn gear as the library's objects: `wornGear`), HB (ragdolls from the rig file: `rigRagdoll`), GX (the vehicles and aircraft from their files: `filesVehicles`), GU (worn gear as the library's objects: `wornGear`), HA (digits, muscles and the LOD per joint: `rigDetail`), GW (the ships and the sea from their files: `filesShips`), GY (the creatures from their files: `filesCreatures`), GX (the vehicles and aircraft from their files: `filesVehicles`), HE (scenes from their files: `scenesSource`), HD (a piece of one figure worn by another: `garmentTransfer`), HC (the library's objects named and in folders: `libraryLayout`)

Since 2026-11-18 the work is split by domain (editor; modelling; scenery and storytelling; rigging and
animation; simulation and AI; rendering), an agent each in its own branch, merged here, then a
testing agent and a documentation agent. N builds on the species of M; O works on any vegetation, but is best seen in M's
rainforest. Each phase ends with the engine docs ([docs/engine](../engine/README.md)),
the three plans (indexed by [docs/TODO.md](../TODO.md)), the showcase page updated, and the node tests green.

## Phase GR — The rigs as files (`rigFiles`)

Branch `rigFiles`: the per-item rigs stop being JS code in src and become rig files the editor opens, changes and
saves, each attached to its 📦 library object (public/library/objects/<id>/); the code in src/rig is their driver.
[Features plan](features-plan.md): FEAT-178 (b) done; FEAT-171, FEAT-175, FEAT-176 in progress; [engine
plan](engine-plan.md) ENG-128.

- **The files.** public/examples/rigs/<name>.rig.json, one format for all (the rig events' own, `fireSim.rigEvents`
  v1: `rigs: { id: { id, label, object, driver, animations, events, … the driver's tables } }`, `defaults` shared):
  `dragon` (its acts: ground, evade), `phoenix` (acts, sliders, weapons), `heli` (acts: guns up, crash parts; the
  ground targets), `vehicles` (the Rig stage's names, cameras, the jet's flight), `parts` (the moving parts of the car,
  SUV, van, tank, helicopter, boat, jet and the world's doors and gate: their pivots, limits, seats and boarding clips,
  the open times), `suv`, `tank`, `rocket-truck`, `motorcycle` (their meshes' joints; the bikes' LOD and looks),
  `vehicle` (the car's, tank's and row boat's interactions), `doors` (the castle gate, drawbridge, portcullis, glass and
  sliding doors and their rules), `beasts` (the animals' gaits, act times, legs), `cranes` (the ship-to-shore crane and
  the straddle carrier), `film-camera` (its head's joints, moves, subjects and clips); the door, horse, ninja, health
  crate and power-up examples as before. Every object they name is in the library (test/rigFiles.test.js).
- **The loader and drivers.** src/rig/rigFiles.js bundles them (JSON imports, as the intro's scene file), reads and
  checks a file (`readRigFile`), writes it as the examples are written (`rigFileText`), keeps a file saved in the
  editor in this browser (`keepRigFile`, fireSim.rigFiles: read in place of the built-in from the next load,
  `forgetRigFile` the built-in again), finds an item's or an object's rig (`rigFileOfItem`, `rigsOfObject`) and lays
  the editor's changes over a file (`withRigEdits`). rig/dragonStage.js, phoenixStage.js, heliStage.js, vehicles.js,
  rigParts.js, doors.js, vehicleInteractions.js, rigEvents.js (its examples), beastClips.js, bikeKit.js and the
  suv, tank, motorcycle and rocket truck meshes read their tables from it; the behaviour is the same (the tests
  dragonrig, phoenixrig, doorsVehicles, vehiclesCore, heliHits, rigWorkbench, rigPickups, rigParts, worldEditor,
  ninja, cars, riders, suvParts, bikeLook pass unchanged).
- **Joints (FEAT-176).** A rig's joints (axis, hinge or slide, a drive — a path in the vehicle's state, the first one
  there —, scale, offset, limits, pivot) are compiled once and posed by one allocation-free loop (`compileJoints`,
  `jointsPose`: 600 joints a frame in 0.015 ms, a crane in 0.09 µs): the bikes' steering, wheels, cranks and pedals,
  the rocket truck's turntable and cradle; the SUV's doors, bonnet and tailgate (their spans and hinge scales), the
  tank's turret and gun pivots, rates and recoil are the file's.
- **The terminal's machines.** src/harbour/terminal.js reads the crane's and the carrier's machine values from
  cranes.rig.json and moves a crane by its rig's joints (an op names the joint it drives: gantry x, trolley tz, hoist
  ys, each with its own motion); render/terminal.js poses each crane and carrier by the same joints from the
  scheduler's state (the instances placed from the joints' nodes) instead of from the state itself.
- **The film camera.** cinema/rig.js's moves and subjects are film-camera.rig.json's; its clips (dolly in and out,
  truck, crane up, orbit, follow, track) are a move and its settings (`cameraClipParams`); the baked camera object's
  head stands on the file's pan pivot.
- **Walk: operating an object by its file.** src/walk/rigOperate.js: the world's placed library objects with a rig
  (initRigObjects), the nearest within reach; E plays what its events say (the door's handle and leaf, the agent's
  own), its result on you (the health crate: +25, it goes when picked up); a door of rig/doors.js by its rules (the
  glass door's key). Their animations run on with the walk (`o.pose[target].u`, 0..1), nothing when none plays.
- **The editor.** The 🎬 Rig events pane opens a rig file (each of its rigs an item to edit), saves the item back into
  its file (kept in this browser and downloaded), imports one from this computer and resets to the built-in. The
  workbench (FEAT-171): the Animations section is the same for every kind — the item's animations, each with ▶ and a
  transport (play, stop, scrub, speed, loop) run by the stage, its acts from its file (the dragon's, the phoenix's,
  the helicopter's) played on the stage, its rig file loaded and saved. Skeleton & IK (FEAT-175, rig/rigSkeleton.js):
  bones added, renamed, parented, deleted, their pivot, axis, hinge or slide and limits; IK chains to a bone; seeded
  from the file's joints or the entry's pivots, saved on the rig and into the file as its joints.
- **FEAT-178 (b).** Opening an example (File › Open…) just opens it: one of its name already in the library is
  opened as it is (editor/libraryFileMenu.js openExample: no clash asked, nothing renamed or copied).
- Tests: test/rigFiles.test.js (the files read, bundled, their objects there, the text round-trips; the drivers'
  tables are the files'; a kept file read in place of the built-in; joints driven and timed; the skeleton edited and
  back to joints; the terminal and the camera; the workbench's file, acts, transport and skeleton; the Rig events
  pane's open, save, import, reset; a door, a crate and the glass door operated walking), test/libraryFileMenu.test.js
  (an example opened twice: no dialog, yours kept).

**Left**: a renderer that moves a placed object's pieces by `o.pose` (the walk plays the animations; the voxel object
does not yet move its pieces in the world); the car's, jet's, helicopter's, boats' and frigates' pivots still in their
mesh code; recording an animation from motion capture in the workbench, and the dragon's keys on a timeline; weights
painted on a skinned mesh; the assistant's tools for rig files (getRigEvents / editRigEvents work on the browser's
items, not yet on the files).

## Phase GT — Wet, mud, stains and sand on skin, cloth and hair (`wetTraces`)

Branch `wetTraces`: a figure's surface keeps what touched it, where it touched — water, mud, blood, oil, fuel, wine,
paint, sand — on his skin, his clothes, his hair and his glasses, by the LOD. [Features plan](features-plan.md):
FEAT-197 in progress (P0).

- **The trace map (sim/traceMap.js).** A chart of his body in the bind pose: each of the 18 regions (operator/bodyWeatherFig.js's)
  unwrapped round its axis into a tile of one atlas (the head the largest; the trunk's front and back halves each its own,
  at twice the detail). Four layers on the same chart: **skin** (a film that runs fast), **cloth** (it soaks in and
  spreads along the weave, dries slowly, the stain stays), **hair** (soaks a little, drips from the ends) and **hard**
  (glasses: beads and runs, nothing soaks in, a film where they dried). Per texel: wet, mud, sand, a flowing amount, the
  stain's amount, colour, dryness and fluid. Which layer a point is on: his coverage (the regions his clothes cover, his
  hair, beard, glasses). Only the texels in use are stepped, at 10 Hz: runs go downhill (straight down first) and across
  tiles and layers (the chin to the collar, a lens's rim to the cheek and off as a drip, the hair's ends to the skin),
  cloth wicks along the weave, everything dries by the air (warmth, wind, humidity), mud cakes, sand sticks only to what
  is wet or muddy and falls off as it dries. `splat`, `throwFluid` (drops through a body proxy: capped cylinders, the
  head's ellipsoid, the glasses' shell), `rain` (the side facing it), `wash` (below a water line: wading), `clear`.
  Fluids: water, rain, puddle, mud, sand, blood, oil, fuel, wine, paint (each its colour, runniness, soak, drying and
  stain). Throws as they are done (`THROWS`): wineInFace, mudFall, bloodSpatter, bucket, sandKick, puddleStep.
  `regions()` folds a map back into the per-region masks; `encode` writes an RGBA8 texture (2N × 4N), dirty texels only.
- **On his materials (operator/traceFig.js).** One small texture a near figure, uploaded only when the map changed. His
  skin's program (operator/skinShader.js wxSurf) reads it on his skin and painted clothes (wet darker and glossier,
  stains in their colour, sand grains) and on the sculpted sunglasses (ids 7 and 5: beads with a glint, a film); garments
  (operator/clothFigure.js) take its colour, cling by its wet in the vertex stage and weigh more (LiveCloth's mass by
  `traceWet`); the hair's shells and cards (operator/hairGroom.js) are wet per vertex, clumping, darker, swinging less and
  drying from the roots, stained and sandy (the fur chunk's `furWetL`). Clear **glasses** are face gear now
  (ai/agentKit.js FACEGEAR `glasses`, drawn by operator/kitGear.js where the sunglasses are, `traceGlass`: the hard layer
  on them). The middle distance: a stain as a region's tint (bodyWeather's `stain`, uWxS); far: nothing new.
- **By the LOD and the quality (render/traceFx.js).** The nearest figures get maps (`traceTiers`: near within
  `traceNear`, at most `traceMax`; a close-up always), of `traceN` texels a side (render/quality.js: ultra 128 / 12 m /
  8, high 128 / 8 m / 6, medium 64 / 5 m / 3, low 32 / 3 m / 2, lowest none). Fed by throws queued on a figure
  (`e.splats`), rain, wading, mud and sand underfoot; drips fall from where runs leave him. A figure going off folds his
  map into his masks and his map is freed.
- **The Splat tool.** The Rig workbench's Hit it section has a Splat row: a fluid or a preset throw, how much, how wide,
  paint's colour, Throw (or a click on him), time × (0, 1, 10, 60), Reset; a readout of what is on him where. The
  assistant's `splat` tool (the body group) does the same and returns the readout.
- **The wine in the face (the user's acceptance case).** Example scene `wineInFace` (a man in clear glasses and a shirt,
  the throw replayed every 40 s, washed clean first: models/portrait.js `splat`, `glasses`); test/wineInFace.test.js
  checks the fringe wet, beads on the lenses with nothing soaked in, drips off the glasses, red runs below the chin, the
  shirt's stain spreading and drying darker, the region tint.
- Tests: test/traceMap.test.js (the chart round trip and tiles, layers, soak and spread, runs and drips, drying and
  washing, mud and sand, rain and wading, cost and encode, the fold to masks, the LOD tiers, the proxy),
  test/wineInFace.test.js.

**Left**: animals' fur and feathers' own maps; objects' cloth (sails, tents, flags); the hair frizzing as it dries, snow
on hair; the Splat tool on the Objects editor's library objects (it works on the Rig's figure); drips coloured by their
fluid; a figure's coverage rebuilt when garments come after his map.

## Phase GS — P0 objects: parts and species (`p0Objects`)

Branch `p0Objects`; P0 items of the [features plan](features-plan.md): FEAT-181 (a model split into parts to prepare it
for rigging) done, FEAT-199 (levels of detail defined up front) done, and FEAT-180 (animal species as presets of the real
groom) done.

- **FEAT-181: from an object to a rigged item to a group** (objects/rigPrep.js, pure; the Objects outliner's Pieces
  and **Rig from its parts**). Separating: **⋔** by a piece splits it into its connected parts (`separatePiece`,
  numbered the way they spread: the frigate's Guns into 36 guns, her Masts and bowsprit into 17 sections, her yards
  and sails each), **Separate plant** a plant of one merged mesh by its shape (`separatePlant`: the trunk followed
  up from the ground slice by slice, each slice's points near the axis of the one below, until its radius passes
  1.45× the median below: the crown; the crown in six fronds by direction, the sectors turned where the fewest
  triangles are cut). The TRELLIS palm (148 726 triangles, one connected surface: its fronds fused, so no frond
  comes apart by connection) gives a trunk of 2 993 faces to 0.51 m and six fronds, in 0.17 s in node, 1.7 s in
  Chrome. What each part is (objects/partPhysics.js `PART_USES`, a piece's `rig.use`, else `useOfPart` by its
  name first, then its role and tags): rigid, pivot, cloth, line, bend, flutter, hang, garment, gear; new roles
  chassis, turret, gun, rudder, yard, line (a spring body), garment (cloth), gear; a **character** kind. The four
  cases: (a) a boat — sails cloth, cords lines, cannons on pivots; (b) a tree — trunk, leaves, fruit; (c) a pirate —
  garments worn, gear held; (d) a car — wheels on pivots, the chassis rigid. **Prepare rig** (`prepareRig`): the
  skeleton (rig/rigSkeleton.js) — a root at its base; chains up what bends with an IK chain (a mast's sections
  stacked); a bone at each pivot by what it is (a wheel about its thinnest way, a turret at its ring about y, a gun at
  its trunnions elevating about the level line across the barrel, a rudder at its fore edge, a yard braced) on the
  part it stands on (the tank's gun on its turret, as the hand-made tank.rig.json has it, about the same axis); a
  bone for each frond from the trunk's tip; cloth pinned to the nearest bone above it (each of the frigate's sails
  to its yard), a line's ends tied; every bone driven by `pose.<bone>` (`jointsPose`); `standingRigging` adds two
  shrouds and a stay a mast. **Save rig file**: GR's format (`rigFileOfObject`: skeleton, joints, parts' rig,
  animations by what it has), kept in this browser (`rigsOfObject` reads kept files too) and downloaded; the Rig's
  Skeleton & IK edits it. **Make group**: the new group kind **Rigged objects** (ai/groups.js: members
  `{ object, rig: 'file#rig', count }`, placed in their formation's slots as `imported` objects by
  `groupVehicles`; the spacing up to 200 m for them). Examples: public/examples/rigs/palm-tree.rig.json (the palm's,
  11 bones) and the **Palm grove** group (five palms). Nothing of it runs each frame.
- Tests: test/rigPrep.test.js (the uses of the four cases; a car of one region separated into five; the palm by its
  shape; **the acceptance**: the palm through the Objects panel's buttons — Separate plant, a use per piece, Prepare
  rig, Save rig file, the skeleton edited (a bone's limits, a bone added, an IK chain) and back as joints that the
  drivers compile and pose, Make group, the group's three palms placed; the tank: turret about y, gun on it about z
  as tank.rig.json; the frigate: 36 guns each a pivot that elevates, her sails cloth pinned to yards, her flags cloth,
  her rudder, 9 shrouds and stays tied to bones, the masts' IK, the file laid over by `withRigEdits`, a squadron
  spaced by her length; the group kind; the palm's example file); test/groups.test.js (fourteen presets).
  objects, objectsPanel, assistantObjects, libraryFiles, rigFiles, rigWorkbench, materials green; objectMotion's two
  failures are as they were before (FEAT-165's mapping by a rule and painted weights). In Chrome
  (ropes-work/p0obj-rig.mjs): the palm, the tank and the frigate taken through the buttons (the frigate: 86 bones,
  47 pivots, 12 cloth, 9 lines, 13 IK chains), the three files kept and listed in the Rig, a scene (dunes) loaded;
  no page errors.

- **FEAT-199: levels of detail defined up front** (objects/lod.js, objects/lodMake.js, objects/library.js; the
  Objects outliner's **Levels** and the LOD tab). Each level keeps its recipe in the entry and the file: `method`
  (`LOD_METHODS`: decimate { ratio of the level it is made from }, quad remesh { faces }, voxel remesh { voxel } —
  none given: about 40 % of the faces it is made from —, billboard { planes: crossed cards }, hand-made, an imported
  file), `params`, `from`, `drop` (connected bits under this share of its size dropped), `materials` (at most this many,
  the rest merged into the nearest in colour), `locked`, `stale`; an older entry reads as decimate at its old ratios
  (`normalizeLodSpec`). `saveLod` makes the levels by their recipes, `remakeLod` after an edit of the full mesh (the
  unlocked made again, the locked kept and marked stale: the panel's `invalidateLod` no longer drops them; the remake
  runs a moment after the save, not while it is being changed), `saveLevelMesh` a level edited by hand (locked),
  `importLevelFile` one from a file, `setLevelRecipe` one recipe changed. The outliner's Levels node: LOD 0 (full),
  LOD 1, …, each its faces, method, screen size, an eye (shown on the stage) and a lock; picked, a level is the mesh
  being edited (its own undo; saved to its file). The LOD tab: method, source, parameters, dropped bits, materials,
  lock, screen size, Edit it, Import a file…, + Level, Make again. The library objects' levels are code
  (objects/exampleLevels.js): the oak and the poplar (decimate 40 %, then 30 % of that with bits dropped and four
  materials, then cards) and the village house (two decimated levels); `node scripts/codeObjects.mjs --check` checks
  their files. **Size**: the three add 1.1 MB; DEFAULT_LEVELS for all 285 example objects would add about 33 MB to
  their 74 MB of full meshes (the giant spider 2.0 MB, the motorcycle 1.7 MB), so they are listed a few at a time; the
  ten Poly Haven scans cannot be made in node (their textures need a browser). Fixed on the way: the stage's LOD
  preview read an undefined `store` (no level was ever shown). Nothing of it runs each frame.
- Tests: test/lodRecipes.test.js (old entries and the recipes' limits; the makers: bits dropped, materials merged, a
  billboard; saveLod by recipes, remakeLod after the full mesh grew: the unlocked follow it, the locked one stale and
  its file kept, unlocked again, a voxel recipe; a level by hand and from a .glb; the panel: the Levels node, a level
  edited as the mesh and saved as hand-made, the full mesh's edit remaking LOD 2 and marking LOD 1 stale, a recipe
  changed in the LOD tab, + Level). objectLod, lod, objectsPanel, objects, materials green. In Chrome
  (ropes-work/p0obj-lod.mjs): the oak's four levels listed, the billboard shown by the eye, LOD 1 edited as the mesh
  and back, LOD 2 made a voxel remesh (1 000 faces), LOD 1 locked, the full mesh stretched: LOD 2 and 3 made again,
  LOD 1 stale, in 3.4 s with the save; a scene (dunes) loaded; no page errors.

- **FEAT-180: animal species as presets of the groom** (sim/groomPresets.js; the Groom tab on an animal). Each
  species and coat is a groom in a file, public/examples/grooms/species.groom.json (`fireSim.groomPresets` v1,
  41 presets of 27 species: each region's coat colour at its root and tip, its markings as pattern and patCol; made
  once from the colours the workbench mapped in code, which are gone from it: rig/rigWorkbench.js
  `speciesGroomPreset` reads the file). In Groom on an animal: **Use the preset** (its regions into the groom, to
  brush over), **Save as species preset** (`keepGroomPreset`, this browser) and **Forget**; render/animals.js draws a
  kept preset on every animal of that species and coat without a groom of its own (`groomPresetOf` each frame: two
  map lookups, about 30 ns an animal; the coat re-groomed only when the preset changes), `groomPresetsFile` writes
  the project's file with the kept ones over it. scripts/scenes.mjs knows public/examples/grooms/ (hand-written,
  like rigs/).
- Tests: test/groomPresets.test.js (the file: every species and coat, its markings; the workbench reads it; kept,
  read again from storage, forgotten, written as a file; the renderer: a kept preset's stripes on the ginger cat, the
  one with its own groom kept, forgotten back to the coat, no re-groom a frame; Groom's buttons: use, save, forget).
  groomFigure, rigWorkbench, libraryFiles, materials green. In Chrome (ropes-work/p0obj-groom.mjs): the wildlife
  scene, a preset kept for its agouti rabbits: all seven drawn with it (markings stripes), forgotten: back to the
  coat; no page errors.

**Left**: the parts' rig is data the drivers do not play yet (the cloth and line parts are not handed to the cloth
and rope solvers, a placed object's pieces are not moved by its pose: GR's left renderer); a fruit found by shape
on a merged mesh (the palm has none; a fruit is a piece said to hang); the fronds of a fused crown are sectors, not
each frond; a pirate taken through it (the cases are tested by name, the pirate model is FEAT-198's). FEAT-199: the
billboard is plain coloured cards, not a baked impostor picture; the rest of the library's objects have no levels
yet (their size, above); FEAT-199 (e), the same levels for FEAT-197's detail and FEAT-198's small gear. FEAT-180:
the world's animals are drawn by their coat shaders until a preset is kept (the groom's six patterns only come near
the shaders' markings, a tiger's, a zebra's: a preset for every species drawn by default wants that look matched
first); the hoofed beasts, the fox, the apes and monkeys have no groom yet (their coats in render/beasts.js and
render/apes.js); a species as a rigged object example is not made; the kept presets are this browser's until
written into the file.

- **Second pass** (after the first close-ups): cloth wicks without making water (down most, across less, up least),
  soaks till full and lets the rest run on down in streaks (a texel's hold varies by its column: channels), the pigment
  carried with the water, a darker edge left; a drop falling off him lands on what is below (the chin's onto the collar
  and shirt front) and runs on, drawn in its fluid's colour; high quality's maps 128 a side, only the changed rows
  uploaded (two steps before a frame add their rows; a whole upload waiting stays whole), a Reset writing only what had
  something on it; the lookups warped by a coherent noise (no texel blocks); hair and beard read the skin under them
  (the forehead's wine wets the fringe, the chin's the beard), wet hair hangs more, a stain shows on dark hair, the
  beard covered by his groom; mud on cloth a pale crust once dry, coarser and brighter sand grains; the wine throw
  square to his face. The Rig's Splat run in the browser (blood, mud and sand on the Foot soldier: hits, the readout,
  the map uploaded).

**Left**: animals' fur and feathers' own maps; objects' cloth (sails, tents, flags) and the Splat tool on the Objects
editor's library objects (it works on the Rig's figure); the hair frizzing as it dries, snow on hair; a figure's
coverage rebuilt when garments come after his map.

## Phase GV — Forces from a rig's animation (`rigForces`)

Branch `rigForces`: where an animation pushes on something, its rig file says so and the physics handles it, instead
of each creature or machine coding its push by hand. [Features plan](features-plan.md): FEAT-201 in progress (P0).
The API: [physics-and-sound.md](../engine/physics-and-sound.md#forces-from-a-rigs-animation-simrigforcesjs-plan3-gv-feat-201).

- **The format** (a rig of a `fireSim.rigEvents` v1 file): `contacts` (on a bone, a hit zone or a joint, `u` along a
  chain, an offset; a shape: box, sphere, disc, capsule, patch; its area, else its shape's face; the mass behind a
  strike, its friction, its stuff; scaled with the rig) and `forces` (per clip: push, pull and grip tracks keyed t:N in
  a direction; strikes keyed t:m/s, the moment each lands; a ram, the rig's own body at its speed and the share of it
  that goes into what it meets; a joint motor at keyed rad/s with its maximum torque at its arm, and the parts it
  swings). `contacts` and `forces` are among the editor's keys (`RIG_EDIT_KEYS`): saved with the file.
- **The engine** (sim/rigForces.js, pure): compiled once (typed keys, the contacts at the rig's scale), sampled each
  step into kept samples (nothing allocated), the pressure the force over the contact's area; the other body answers
  by its mass and friction (held within μN, slid, lifted), a stuff by its crushing strength, a motor against its load
  (stalled when the load's torque is over its maximum: an arm is held back by a heavy container), a strike through
  the one impact model (ballistics.js `resolveImpact`); `stepRigForces` poses each contact, finds what it touches and
  applies the answer through the caller's world. Measured: 2.6 µs a step for a 24-track clip (0.1 µs a track).
  Where it lands in the simulation (sim/rigForceSinks.js): `rigRam`, one `ramStructure` over the contact's face (the
  destruction of DC), and `rigBlow`, a blow through the anatomy (`flungHit`) by the contact's mass.
- **The Rig**: Hit it › Forces plays a force clip against a test object (a crate, a container, a man, a brick wall,
  a steel plate: rig/rigForcesBench.js), the arrows on the stage at the contacts (their length the force, their colour
  the pressure: rig/rigBench.js `drawForces`), the object moved by its answer, each force, its pressure and the
  answer read out; the contacts and the clip's tracks edited there and saved into the rig file. The Rig's human has a
  rig file now (fighter.rig.json; merged into human.rig.json with GU's attach points: one file for the human figure).
- **Moved onto the files**: the dragon's walls (ai/dragonWalls.js: its chest's charge, its belly's slam, its tail's
  sweep — a motor at its root swinging six contacts — and the kg behind a blow on a man, from dragon.rig.json; the
  physical constants gone from the code) and the close combat's strikes and kicks (sim/closeCombat.js `landClose`: each
  blow by its limb's contact in fighter.rig.json (now human.rig.json), the hand-coded masses gone; the file's strike clips carry each move's
  moment and speed, checked against the martial arts' tables). Tests: test/rigForces.test.js, against
  test/fixtures/rigForcesGolden.json recorded from the old code in the same scenes (a charge through a garden wall, one
  stopped by a metre of concrete, a sweep with two men, three slams, 18 strikes and kicks: what broke, the cracks, the
  hurt, the injuries with their kN): the same.

**Left** (by their domains, on this mechanism): the kraken's grip and pull (sim/kraken.js, `filesShips`), the cranes'
and carriers' lifts (harbour/terminal.js, `filesProps`), a vehicle's push (`filesVehicles`); the martial arts' speeds
read from the file by the AI (they are checked against it now); a contact's pressure as a tear load on sails, cloth
and skins (GN, FF).

## Phase GU — Worn gear as the library's objects (`wornGear`)

Branch `wornGear`; [features plan](features-plan.md): FEAT-198 in progress (P0). What a figure wears on his head and
face and his small things are 📦 library objects, one copy: an edit in Objects is what he wears.

- **Attach points in the human's rig file** (public/examples/rigs/human.rig.json `rigs.human.attach`; rig/attachPoints.js,
  rig/rigFiles.js: the bench item `human`, `attach` one of `RIG_EDIT_KEYS`). Head, eyes, face, ears, neck, chest, back,
  belt, hips, each wrist, hand and finger, thighs, feet: a bone of operator/rig.js (or the sculpted head's frame
  `headFrame`, so glasses sit on a woman's or a child's face), an offset and a turn. The workbench's Skeleton & IK lists
  them for the human (bone, offset, turn): an edit moves what every figure wears there at once (stage `onAttach` →
  kitGear `useAttachPoints`) and 💾 Save the rig file keeps it.
- **Kit items name library objects** (ai/agentKit.js `KIT_OBJECTS`, `kitObject`): the hat, cap and nasal helm (their
  recipes moved from kitGear's primitives into src/objects/kit/headgear.js, in the head point's frame, with a decimated
  level: objects/exampleLevels.js), clear, sun and reading glasses at the eyes, a watch at the left wrist, rings at the
  fingers, a necklace at the neck, earrings at the ears (src/objects/kit/worn.js; written into public/library/objects/ by
  scripts/codeObjects.mjs). operator/wornObjects.js reads the library's file (the level asked; the code recipe while it
  loads) and tells when a new revision comes; operator/kitGear.js `wearObject` puts it at its point (`pointMatrix`),
  merged by material with the rest and skinned into one mesh per material per figure (`skinMerge`), those buffers
  shared by figures dressed alike (`SHARED`: kit, head frame, revisions, points). kitLadder (small things at the close
  and near rungs) and kitCover (a helm hides a hat) as they were. `gear.worn`: any object at any point (`normalizeWorn`,
  up to 8).
- **The sunglasses out of the sculpted head** (operator/sculpt.js): the soldier's eyes his own; his head marked
  `soldierFace` wears kit/headgear/sunglasses by default (`wearDefaultFace`), *None* in the kit's Face leaves him bare-faced.
  The clear glasses still read the traces (`traceGlass`, FEAT-197: test/wineInFace.test.js green).
- **Wearing any object in the Rig**: an object of the Rig's Objects list dragged onto a man (or 🧥 Wear) asks the point
  (the nearest to the drop, else its `worn:` tag's) and goes into his kit (rig/stage.js `chooseWornPoint`,
  `wearObjectOn`); the Agent tab's Kit › Worn objects lists them (point, ✕) and adds any.
- **Weight and protection from the parts** (`objectStats`: mass from the parts' material and volume, `solidMass`; a head
  object's metal armour parts set `m.headStop`, read by sim/wounds.js `headPen`; glasses `m.eyesShielded`), the tables
  the defaults.
- Tests: test/wornGear.test.js (the points and their file, the objects in the library and the lens in the trace
  proxy, compact gear and stats, placement and ladder and shared buffers, worn objects saved and read back, the hat's
  edit re-worn, the default sunglasses, a point moved in the workbench), faceAnim (the soldier's head with eyes), agentKit,
  loadout, wineInFace, traceMap, rigFiles, rigWorkbench, kitObjects, soldierKit, faceSculpt, projectLibrary, materials,
  drawCalls, libraryFiles green.

- **Cost** (measured before and after on the same machine: a count in node of a figure's kit meshes by rung, and
  Chrome at medium). A soldier with no gear: +2 draw calls at the close and near rungs (the sunglasses' frame and lens,
  once in his sculpt), none farther. A figure in a hat, glasses, a watch, a ring, a necklace and earrings: 11 near
  (each object's materials: before, 5 for what the tables drew), **2 beyond the near rung** (the hat's level; before
  3); four figures dressed alike share their buffers (11 geometries for four, before 20), dressing one more 5.6 ms
  (before 10.5; the first of a kind 39 ms, the objects built once). windowEntry (the squad) in Chrome: the frame's GPU
  16.8 ms (before 16.6), CPU 17.9 (18.0), draw calls up to 480 (480); near the squad 376 calls (373), GPU 55.8 ms
  (59.2). faceGallery (portraits to the far crowd): GPU 288 ms against 279 in headless Chrome (its frame is the
  hair's and faces' and was not changed here), calls up to 214 (195: the first run caught the figures still swapping).

**Left**: weapons, shields, armour layers, cloaks, the great helm, the military helmet, the gas mask, tools, the belt
and pouches are still kitGear's procedural pieces (their library objects exist: the same `wearObject` path next); the
looks' jewellery (operator/rig.js `jewelMeshes`) still apart from the worn rings and necklace; worn objects are rigid on
one bone (a necklace does not drape, a hat is not fitted to the hair); the cap's tint by the over-garment's colour and
the nasal helm's metal colour are the objects' own colours now; the crowd's far look (render/crowdFigures.js `kitLook`)
reads the kit's tables, not the objects.

## Phase GZ — Buildings, props, trees and machines from their files (`filesProps`)

Branch `filesProps`; FEAT-200 (P0, the files are the source) for this domain, in progress.

- **The files read by the world** (render/fileModels.js): `fileModel(id)` reads an object of the 📦 library
  (public/library/objects/<id>/: entry.json, object.glb, its levels) once, its .glb (objects/glb.js' form: one mesh, a
  primitive a region) read as plain arrays without three.js' loader, so node (tests, scripts) reads it as the browser
  does; `pieceGeometry(model, pieces, { level, at, only, except })` one geometry of its pieces in their colours per
  vertex, about a joint's origin, a region a level dropped (the turbine's thin rotor at lod2) taken from the level
  before; `cachedPieceGeometry` shared by every drawing; `levelFor`.
- **Moved to their files**: the terminal's **STS crane** (Portal + Boom as the instanced portal, Trolley about its
  joint) and **straddle carrier** (Frame + Cab) in render/terminal.js: the same three instanced meshes, posed by
  cranes.rig.json's joints as before; the rig gives each machine's `origin` (its own origin, between its rails, in its
  object's frame). The camp's **wind turbine** (render/campPower.js): Tower, Nacelle on the entry's yaw pivot, Rotor
  on its rotor pivot, at the drawing's level of detail (the file's lod1 and lod2, shared), scaled to the hub height;
  its foundation the sim's voxels. The camp's **radio mast**: the file's Mast piece, its red region the beacon that
  blinks. Deleted: models/port.js' `bare` variants and the prims geometry builder of render/terminal.js, the turbine's
  blades, nacelle and tower built in code, the mast's lattice of struts, and their bake recipes (objects/bakedModels.js);
  their copies in public/examples/objects (the library folder is the source; still in 📦 Objects).
- **The check checks files** (objects/fileCheck.js, scripts/codeObjects.mjs `--check`): an object no code makes is
  checked as a file — its entry reads and is its folder's, its files are there, its main file a mesh, its pieces'
  regions real, its rig's pivots move pieces or parts it has, each level's file a mesh, it is in the index; the write
  leaves it as it is. Now 288 objects match their code and 6 are files.
- **Costs** (headless Chrome, medium quality, 1280×720; before = plan-humans-world at 23330387):
- **harbour**, the same page with the old and the new drawing code swapped in (one session): 199 draw calls both;
    the terminal's triangles 5 856 → 6 660 (the file's crane 848 triangles a crane against the prims' 568; the
    trolley 24 against 36: its cab's glass pane is not in the file); 1.509 → 1.510 M triangles a frame. The bench
    runs (load, then 240 frames) varied more between sessions than between the codes: before 38.9 s load, 199
    calls, 66.5 ms median frame (the machine shared with other agents); after 40.9 / 42.7 s, 171 calls, 50.3 /
    66.6 ms. The files add two fetches (the crane's and the carrier's, 0.3 MB with their levels).
  - **campIsland**: 854 → 848 draw calls (the turbine 9 meshes → 3, its mast's struts one mesh as before + the
    beacon), 2.111 M triangles both; frame median 133.1 → 116.6 ms, load 80.1 → 89.3 / 77.3 s (the machine's load
    swings it more than this). Far off, the turbine at lod2 is 104 triangles (the old one kept ~510 till level 2 hid
    its door and vane).
  - **windowEntry&mode=objects**: the Objects module opens (the elephant, its levels), no page errors.
  - Node: test/fileModels.test.js reads and makes a crane's geometry in ~12 ms, the turbine's three levels in ~45 ms.
- **The hoists on FEAT-201** (after merging GV): cranes.rig.json's crane has the clips hoistEmpty (2.2 m/s) and
  hoistLoaded (1.2 m/s), the carrier hoist (0.45 m/s), each a motor track on the hoist joint (drum arm 0.5 m,
  maxTorque 368 kN·m: 65 t under the spreader; 221 kN·m: 40 t); harbour/terminal.js hoistSpeed asks answerMotor with
  the box's kg (4 to 28 t, boxKg, drawn from its number, not the terminal's random numbers) and the spreader's: a box
  over it stalls under the hook (hoistStalled). The hand-coded vLoad, vEmpty and carrier hoist speed are gone.
  test/terminalLiftsGolden.mjs recorded an hour of the old code (every minute: the cranes' joints, the carriers'
  hoists and places, the stats); test/terminalLifts.test.js matches it exactly and stalls 80 t boxes.
- Tests: test/fileModels.test.js (read, levels, pieces by region; the crane put in the machine frame by its rig; the
  carrier; the turbine drawn: tower on its plinth, the yaw bearing at the hub, the rotor at lod2, another hub height;
  a broken entry caught), test/slideJoint.test.js and test/bakedObjects.test.js read the carrier and the turbine from
  their files.
- **Small props, the straight swap** (after the merge, the coordinator's order): the crane trolley's glass pane back in
  its file (scripts/objectFileEdit.mjs: a file edited in node as the Objects editor does, its levels remade); the
  **tea cup** (render/tea.js: its porcelain and saucer one shared geometry from props/tea-cup, its tea's surface the
  file's tea region moved by the level); the **loose drum and crate** (render/loose.js: props/containers/loose-drum and
  props/containers/loose-crate, one shared geometry each scaled to the thing's size; the impact lab's box crate still its own
  dentable box); the **security cameras** (render/surveil.js: props/city/cctv's Body, Lens and LED and a Hood region
  added for a hardened one, props/city/cctv-dome's Dome, Base and LED, each at its file's new head pivot, in the code's
  looks: housing or armour, glass, the LED lit); the **designed examples** (objects/examples.js: crate, drum, cone, ball, pot, the five doors, the
  street lamp, the traffic light, the health crate and power cell) are files only now. Their files fixed where the
  code's save had guessed wrong: the street lamp's Hood was fabric tagged light and garment (now steel), the doors'
  leaves cotton (now wood or glass). Their descriptions moved into their entries (`notes`). The Open dialog's
  examples for 📦 Objects now list every object whose file is the source (editor/libraryExamples.js reads them from
  the library), so the crane, the turbine, the mast, the tea cup and the others' camel and palm tree are listed again.
  Now 268 objects match their code and 26 are files. Browser (props): armourRange (its stacked crates and drums),
  heliBattle (the tea cup) and windowEntry&mode=objects load with no page or shader errors. Tests: test/fileModels.test.js (the tea cup, the loose things),
  pieceLights, doorsVehicles, rigPickups and worldEditor read the files (scripts/objectFileEdit.mjs readObjectFile).
- **Lamps, alarms and traffic lights** (after merging plan-humans-world): the flood light's head (render/lamps.js:
  props/lights/flood-light-pole's Head and Lens, put level in the file at a new head pivot: the code aims it), the siren's
  Box and Beacon and the bell's Dome, Box and Beacon (props/city/alarm-siren, props/city/alarm-bell, regions named, head
  pivots), the gate camera from props/city/cctv; their four recipes gone. The city's traffic lights (render/cityLife.js)
  are props/signs/traffic-signal: pole, back board, housing and visors one instanced draw in the file's colours, each of
  its three lamps one instanced draw lit or dim by the junction (the old drawing was a pole and one coloured box),
  facing the cars that come in; its builder in objects/codeObjects.js gone. Now 257 objects match their code and 37
  are files.
- **Costs of the small props** (headless Chrome, medium, 1280×720; one session with the five renderers as they were
  (tea, loose, surveil, lamps, cityLife at their commits' parents), one with the files; the machine shared, its frame
  times swing ±20 % between sessions): draw calls (max a frame) city 832 → 835 (the signal's three lamps), surveilPost
  360 → 383, armourRange 559 → 548, heliBattle 1067 → 1067; GPU median ms city 61.9 → 59.7, surveilPost 25.7 → 27.5,
  armourRange 22.7 → 25.3, heliBattle 35.0 → 33.4; geometries city 538 → 547, surveilPost 763 → 769. Load (wall
  to ready) varied with the machine (city 86.6 → 57.7 s, armourRange 33.6 → 52.0 s). surveilPost loads with no page
  errors (its flood light and beam drawn).

**Left** (why each is not a straight swap): the **trees and plants** are the sim's trees (sim segments that burn,
break and fall, render/trees.js drawing them per segment, batched, swaying, with leaf cards); a file per kind is one
fixed tree, so the swap needs the kind's file to carry its skeleton (bones the sim grows its segments from) and the
renderer to instance the file's levels per kind with per-tree scale and turn — its own phase, measured on the forests
before the tree code goes. The **voxel buildings** (church, temple, mill, smithy, office block, garage, greenhouse,
shed, veranda, deck) are the sim's voxels (models/*.js prims, carved); the file's cells are coarser (0.23 m), so the
sim needs to build from the file's mesh at the world's voxel size first (models/imported.js does it at the file's
cell). The **village and city kits** are parametric (sizes, storeys, seeds): a file is one variant (and the village
house's and cottage's pieces point past their regions: their files need making again). **Furniture** is the sim's
rigid parts (sim/furniture.js), so its files need their parts' physics read by the sim. The **solar park** draws its
panels one instance each (the sim kills them one by one): the file is a whole row. Lamps, CCTV, traffic lights and
the other props: small heads aimed by the sim, next.

## Phase HB — Ragdolls from the rig file (`rigRagdoll`)

Branch `rigRagdoll`: a ragdoll is the rig file's, for any rigged thing, instead of a spec built in code per kind.
[Features plan](features-plan.md): FEAT-203 in progress (P0). The API:
[physics-and-sound.md](../engine/physics-and-sound.md#ragdolls-physicsragdolljs-operatorragdolljs).

- **The format**: a rig's `ragdoll` section: per part on one bone its body (capsule `a`, `b`, `radius`; a box plate
  `half`, `center`; a ball), the bone's `rest`, its mass share, its `parent` and the joint to it (ball: `at`, `axis`,
  `cone`, `twist`; hinge: `at`, `axis`, `lower`, `upper`) and `drag` (a plate's area against the air); the section's
  `mass` at k = 1, `ageMass`, friction, damping, `root`; `limbs`, `chains` and `wings` for a pose drawn from points.
  Lengths scale with k, the mass by k³ and age. `ragdoll` is among the editor's keys (`RIG_EDIT_KEYS`).
- **One loader** (physics/ragdoll.js): `ragdollSpec(section, { k, age, lod })`, `rigRagdoll(name, …)` (cached),
  `limpRigs()`; the plates' air drag in `createRagdoll`; `ragdollPose` (a pose drawn from points, in) and
  `Ragdoll.read` (the generic read-back: bones, chains' points and rolls, limbs, wings' fold and droop).
- **Moved**: the dragon's spec (physics/dragonRagdoll.js) into dragon.rig.json, the human's (`humanRagdollSpec`) into
  human.rig.json (a new `ragdoll` key after `events`; the files' other keys untouched, FEAT-201's contacts and forces
  kept), both deleted from the code; ai/dragon.js `goLimp` / `limpPose`, operator/ragdoll.js and sim/bodyRagdoll.js
  read the files. The golden (test/ragdollGolden.mjs, recorded from the old code first): the 9 m dragon shot down
  and killed on the ground, and the man's fall, bit for bit the same (masses, joints, start, crash step, the pose
  after); a 13 m ancient and a 6 m young dragon within 1.6 and 3.4 cm (rolls 0.003 and 0.06 rad): the k-scaled
  numbers' last digit, grown by the contacts. The numbers are kept at full precision in the files: rounded to 12
  digits the 9 m dragon's tail ended 55 cm elsewhere after its crash.
- **Any rigged creature**: horse.rig.json's ragdoll (13 bodies, 500 kg): it falls in a heap, its joints hold, knees and
  hocks bend their way (test/ragdollRig.test.js). The phoenix burns to ash and has none.
- **The Rig**: the ragdoll edited under Physics & environment (each part's body, size, mass share, parent, joint and
  limits; its mass), its bodies and joints' cones and hinge arcs in View › Physics parts (rig/ragdollView.js), and
  🫠 Go limp (the panel's head and the section): the human's bones follow it, the dragon from its spine, head and fold,
  a stand-in by its species' file (the horse).
- **By the LOD**: `lod: 'far'` makes each limb one capsule (the human 7 bodies, not 11; the dragon 18, not 22; the
  horse 9); render/enemies.js gives it to a man who dies beyond 45 m (`RAGDOLLS_FROM_FILES.farLod`).
- **Measured** (node, the same machine, old and new runs interleaved): the dragon's fall 8.5–9.6 ms a physics step
  before, 6.7–8.8 after; 20 men falling 21–51 ms before, 21–33 after (the same bodies: noise of a loaded machine);
  20 men far off 4.4–5.8 ms against 9.0–27 near (about half). Chrome (headless, medium): dragonSiege loads in
  20.5 s, the frame's GPU 29.6 ms standing, 30.5 while the 14 m dragon (22 bodies, 12 986 kg) falls limp, calls up to
  761; windowEntry 24.4 s, GPU 21.5 / 20.6 ms, calls up to 459.

**Left**: the vehicles' and boats' cores (physics/carCore.js, heliCore.js, boatCore.js) still build their body shapes
in code (with FEAT-200's `filesVehicles`, `filesShips`); the sim's animals (sim/animals.js) do not yet go limp when
killed (the horse's file is ready; their drawing has no bones to take the ragdoll's); the dragon's LOD (the sim has
no camera); the joints' axes and rest points are edited as numbers, not dragged on the stage.

## Phase GX — The vehicles and aircraft from their files (`filesVehicles`)

Branch `filesVehicles`; the vehicles' and aircraft's domain of FEAT-200 (the files are the source: no models built in
code), and FEAT-176's pivots of the jet out of its mesh code. See [vehicles](../engine/vehicles.md#drawn-from-their-files-plan3-gx-feat-200).

- **A library object drawn from its files** (render/objectFiles.js): read once (main.js reads every file the
  world's renderers draw from, `drawsFrom`, before a scene opens), each region of the glb its own compact geometry
  shared by every copy (never disposed by one; a crash's dent clones only its own), its look (the render/materials.js
  kind and options the builder drew it with: render/materials.js tags its materials, the bake keeps them, `looks`;
  and the builder's own frame, `frame: 'own'`). `objectModel(id)`: its pivots as nodes nested by their parents, its
  pieces under them, a mesh per region per level made when that level is first wanted, `lodAt` by its size on the
  screen (FEAT-199), a level whose materials were merged drawn whole; a paint tinted from the colour it was made in.
- **The jet** (render/jetMesh.js, public/examples/rigs/jet.rig.json): vehicles/air/jet-detailed re-baked once with its
  flaps, its canopy hinge and its eight rockets as pieces and pivots, then its builder deleted (render/jetMesh.js
  draws the file: 94 lines from 229). The canopy and the flaps are the rig's joints (FEAT-176: the Rig's canopy
  hinge is the file's pivot); its parts, gear, racks, paint and anchors (flame, glow, pilot) the rig file's; the
  flame a code effect. 3504 triangles in 42 regions near (the builder's 3480 in 58 meshes), 1430 and 458 farther.
- **The rocket truck** (rig/rocketTruckMesh.js, rocket-truck.rig.json): vehicles/military/rocket-truck re-baked with its
  looks, the cradle on the turntable, the six tubes as pieces; the tubes drawn in the rig's `emptied` look once
  fired, the flash at its anchor; its levels.
- **The tank** (rig/tankMesh.js, tank.rig.json): vehicles/military/tank (a crude box model in codeObjects.js) replaced by
  the tank the world draws: hull, turret and gun on their pivots, 18 wheels on theirs, the track; its hit zones.
  The running shoes stay an instanced code effect near; farther, the file's still track and no shoes posed.
- **Deleted**: the jet's, the rocket truck's and the tank's builders, codeObjects.js' crude jet, tank, helicopter
  and catapult, their bake recipes. objects/fileObjects.js lists the objects whose files are their source;
  `scripts/codeObjects.mjs --check` checks those as files with the rest no code makes (objects/fileCheck.js, GZ's)
  instead of comparing them with code. objects/vehicleParts.js moved to sim/vehicleGear.js.
- **One reader** (after the merge of GZ): render/objectFiles.js reads through render/fileModels.js `fileModel` (its
  regions' looks added to `readGlbMesh`) and only makes them ready to draw rigged (its regions' geometries, pivots,
  pieces, levels); objects/fileObjects.js keeps the recipes and the examples' copy, its own check folded into
  fileCheck.js.
- **Measured** (Chrome, quality medium, the same machine shared with five other agents; before: the branch point):

  | scene | load s | GPU ms | CPU ms | frame ms (median) | draw calls (most) | programs | geometries |
  |---|---|---|---|---|---|---|---|
  | carrier (16 parked jets, one flying) | 31.6 → 36.3 | 31.1 → 31.1 | 60.4 → 76.9 | 66.6 → 83.2 | 1332 → 1067 | 80 → 80 | 1070 → 279 |
  | armourRange (tanks, the rocket truck) | 45.1 → 45.2 | 24.2 → 21.4 | 78.1 → 56.5 | 83.3 → 66.5 | 614 → 547 | 98 → 98 | 555 → 547 |
  | tankDuel (before at night, after by day) | 73.3 → 50.8 | 67.6 → 54.6 | 129.8 → 99.3 | 133.3 → 100 | 651 → 565 | 98 → 94 | 1038 → 1006 |
  | windowEntry&mode=objects | 23.2 → 9.5 | – | 6.5 → 6.9 | 16.7 → 16.7 | – | 6 → 6 | 2 → 2 |

  The draw calls and the geometries fell where the converted vehicles are (the carrier's jets: 1070 → 279 geometries,
  one shared set a level; −265 draws); the GPU time held or fell. The carrier's CPU and frame times rose in a run that
  shared the machine with an object check of this branch (its GPU time the same); heliBattleCamp (no vehicle of this
  phase) went 149.9 → 166.5 ms in the same load. No page or shader errors (the scenes above and windowEntry&mode=rig).
- **The rams on the forces engine** (FEAT-201, after the merge of GV): the car's ram into a wall and the tank's, at
  speed and its tracks' push through what gives, are vehicle.rig.json's and tank.rig.json's contacts and force clips
  (sim/vehicleForces.js; sim/cars.js `rammed`, sim/tankCrush.js), the same results as the hand-coded numbers in four
  scenes (test/vehicleForcesGolden.mjs recorded them first; test/vehicleForces.test.js). They land through
  sim/rigRam.js `rigRam` (the dragon's path, re-exported by sim/rigForceSinks.js), its own module so sim/cars.js and
  sim/tankCrush.js reach it without the import cycle through sim/flung.js; it passes `skip` (a vehicle's own voxels).
- **The carrier measured again, quietly** (before and after back to back, alternating): before 87.1 / 92.5 / 91.4 ms
  CPU, 83.7 / 99.9 / 99.9 ms frame; after the first conversion 89.5 / 97.5 CPU, 99.9 / 100 frame — a rise of a few ms
  CPU. The cause: render/jetMesh.js `shadeJetPart` walked each part's pieces (every level's meshes) and reset their
  colours every frame for every jet. Now its meshes are found once (again when a level is built) and its materials
  touched only when its damage changes: after 74.0 / 73.3 ms CPU, 83.2 / 83.2 ms frame (GPU 30–32 ms throughout;
  draw calls 1332 → 1067, geometries 1070 → 279).
- **The bake keeps uv and textures**: objects/bakedObjects.js `looks` keeps each mesh's uv and the builder's own
  texture (a DataTexture given as its map; its bump when the same), `bakedTextures` writes it as the region's map (a
  PNG in the glb, its rows turned over for glTF), the look says `map: 'own'` (`bumpMap: 'own'`). The shared reader
  gives a level its `uv` and a region its `image`; render/objectFiles.js decodes it once (`createImageBitmap`) and
  puts it where the look says. objects/glb.js keeps an image once when the same bytes come again (a level's regions
  read back with their own copies: the helicopter's lod1 1.34 MB → 0.62 MB); models/meshTools.js leaves a .glb's
  images out of three.js' loader in node (no image decoder there; the regions' maps are read from the bytes).
- **The helicopter** (render/heliMesh.js, heli.rig.json `heliMesh`): vehicles/air/helicopter-detailed re-baked with its
  looks, uv and the panels' texture (1024 × 512, its bump from it), the main rotor, its four blades (each its flap
  about its own chord), the boom, the tail rotor on it and the two sliding doors as pivots (the doors a slide); the
  stub and torn end as pieces. The rig's joints drive them (`rotorAngle`, `tailAngle`, `droop`, `doors.L/R`,
  FEAT-176); the falling boom and a flying blade are the file with only those pieces shown. The blur discs, the door
  guns and an armed one's weapons stay engine effects. Its levels keep their pieces (no merged materials), so its
  rotors turn and its blades hide at every distance: 15398 triangles in 41 regions near (the builder's 15630 in
  101 meshes, its discs and guns among them), 6045 and 1811 farther. Its builder (the loft, the panels' texture, the parts' shapes, 846 → 354
  lines) and its bake recipe deleted; the quality tier no longer rebuilds it (its detail is its levels).
  heliBattle (four helicopters over the carrier, its jets), before and after back to back on a shared machine: frame
  116.5 → 101.5 ms, CPU 104.3 → 103.3 ms, GPU 35.0 → 36.2 ms, draw calls (most) 1331 → 1067, geometries 1070 → 278,
  load 40.1 → 54.9 s (the machine busy with other agents' browsers: a second pair could not run); no page or shader errors.
- **The car and the station objects** (vehicles/road/car, buildings/station): their crude builders in codeObjects.js deleted,
  their files the source (objects/fileObjects.js); the car's wheel pivots fixed in its file (each turns its rim and
  tyre: they named a `Wheels` piece it has not, objects/fileCheck.js' warning). The tests that built them
  (partPhysicsBodies, worldEditor, extractedPieces) read the files.
- **The plain car, the jeep, the truck and the cart** (rig/vehicleMeshes.js buildCarMesh, car.rig.json `carPlain`): one
  file, vehicles/road/plain-car, baked once from the builder at models/car.js' defaults with its pieces split out (body,
  glasshouse, roof, seats, fuel tank, bumpers, headlights, tail lights, doors on their hinges, four wheels each a spin in a
  steer, the roof gun MG and HMG, the electric pack), then the builder's boxes deleted. The sizes are the rig's: each piece
  stretched to the car's length and width, the cabin to its height above the belt, the pivots placed along it and kept
  at its sides, the wheels and the gun their own size (against the boxes at 4.2, 4.4 × 1.9 × 1.9, 5.5 × 2.2 × 2 and
  2.8 × 1.6 × 1.1 m: every look's bounds within 4 cm at the jeep's size, the engine block under the bonnet 23 cm off at
  the cart's). Paint, glass, seats and doors as before, the gun now drawn as a gun. A crash's fold divides a file
  region's triangles where the blows reach (render/crashDamage.js `splitLong`): fewer triangles than the boxes' cells.
  Draws: 31 meshes a car (the builder's 47).
- **The luxury SUV** (rig/suvMesh.js, suv.rig.json): vehicles/road/luxury-suv baked once from its builder with its pieces and
  pivots (the four doors, the bonnet and the tailgate on their hinges, each wheel a spin in a steer with its calliper),
  then the loft and the builder deleted (387 → 130 lines); its paint, glass, mirrors and debris the rig's. Against the
  builder: every look's bounds the same (0 mm), the same 24,634 triangles, 47 meshes instead of 120. What comes off it,
  and off a plain car (its bumpers, its headlights), is drawn from the file's pieces (render/objectFiles.js
  `pieceDebris`), no longer a slab of its size. Side by side with the builders' (a page of their own: the four plain cars,
  the jeep with its gun, the SUV with a door and the bonnet open) the same look, but for the jeep's gun (drawn now, not
  a painted box over the roof). Tests: suvParts 6, crashDamage 7, mirrors 7, carSeat 6, bodyRagdoll 8, cars 16, rigParts 6,
  rigStandIn 9, rigFiles 9, oneVehicles 7, inspectVehicles 6.
- **The shaped cars** (render/carShape.js, shaped-cars.rig.json): each family (vehicles/road/sedan at the default car's 4.2 m,
  vehicles/road/suv, vehicles/road/van, vehicles/road/truck) baked once with its looks (the clear-coated paint, vertex coloured paint and
  trim; glass; trim with the seats and dash; head and tail lamps; each wheel a spin in a steer), the builder's coarser
  bodies (`carBody` 1 and 0) kept as its hand-made levels, then the builder deleted (353 → 269 lines, its geometry code
  gone). A car of another size gets its family's file fitted along the family's lines (sim/carShape.js shapeFor, which
  the sim keeps for the winter's panes, the windscreen and the seats). Against the builder at 15 sizes the scenes use:
  0 mm at the file's size; glass within 3 cm (mostly under 5 mm); paint median 0.4–1.8 cm, 95th percentile 2–8 cm,
  the worst points the trucks' raked nose corners (0.2 m) and the 11 m truck's front arch (0.36 m, under its cab: past
  the family's range); the seats within 2–6 cm (the rear bench of a tall jeep 16 cm). The triangles per tier the same
  (sedan 5,980 / 4,916 / 3,476). Side by side (a page of their own: the four families at scene sizes, a lit and a rimed
  car, a van at tier 1) the same look; the van's cab roof now flush (the builder's showed a notch at the bulkhead).
  Tests: carShape 6, bakedObjects 9, rigFiles 9, officeJump's van cab.
- **Tests**: officeJump 8 (the helicopter from its file), objectFiles (new, 6), vehicleForces (new, 2), oneVehicles 7, carGate 7, rigForces 11, extractedPieces 6, worldEditor 16, propsMerge 3, flight 9, rigParts 6, rigFiles 9, rigPrep 7, military 4, routes 5,
  oneVehicles 7, rigStandIn 9, bakedObjects 9, partPhysicsBodies 6, sceneryPolish 8, rigobjects 7.

**Left**: the city traffic's instanced bodies (render/carBodies.js), the motorcycle and the bicycle, the train cars and the station, the drone, the spaceship
and the catapult the world draws.

## Phase HA — Digits, muscles and the LOD per joint (`rigDetail`)

Branch `rigDetail`: the human's hands, feet and muscles up close, and nothing of them farther off; all of it the rig
file's, so a rig with other digits gets the same. [Features plan](features-plan.md): FEAT-202 (P0). The API:
[people-and-ai.md](../engine/people-and-ai.md#digits-muscles-that-work-and-the-lod-per-joint-operatorfiguredetailjs-rigrigdetailjs-plan3-ha-feat-202),
the Rig: [editor-and-tools.md](../engine/editor-and-tools.md#rig-files-every-items-rig-as-a-file-plan3-gr-feat-171-175-176).

- **The format** (rig/rigDetail.js, pure): a rig's `digits` (joints on a parent bone, an axis, limits, a thumb's or a
  toe's), `chains` (the digits posed together, `whole`: the rung down to which the pose is baked whole), `poses` (a curl
  per digit, or a grip round a radius), `muscles` (the joint, its maximum torque, the bulge's and veins' slots, the
  face's strain) and `bones`, each with a `lod`; in `RIG_EDIT_KEYS`. human.rig.json has them from the sculpted hands
  (scripts/rigDigits.mjs, `--check`): 12 digits, 32 joints, 7 poses, 9 muscles, 22 bones. `poseCurl` maps a pose to
  whatever digits a rig has (tested on a three-fingered, two-thumbed rig and a six-joint tentacle).
- **The figure** (operator/figureDetail.js `detailStep`, from operator/rig.js `update`): close: digit bones made once
  under the hands and feet, his meshes on a shared skin with them (22 + 32 bones), the pose (the rifle's grip, a fist,
  a climber's crimp, `fig.handPose`), the toes bent at the ball on tiptoe, the muscles loaded by the joint torque
  (segments, what the hands carry, the ground, FEAT-201's clip forces, `fig.loads`): `uMus` bulges them
  (operator/jiggleShader.js), `uVn` raises the veins (skinShader.js), FH's lumps harden, the face strains past 0.6.
  Near: the hand pose baked into the hands' mesh once a pose, no bones, nothing a frame. Figure and crowd: nothing.
  The quality's `figureLadder.digits` / `.muscles` only lower it (lowest: the whole pose only; low: no muscle work).
- **The Rig**: View › Forces (arrows with N and pressure, what acts on him now) and View › LOD (bones, digit joints
  and muscles coloured by rung, a legend, the rung from the bench camera's distance or forced: LOD preview);
  Skeleton & IK › Level of detail (each bone's, digit's, chain's, muscle's `lod`, saved in the file); Hit it › Forces'
  arrows labelled. The assistant: `getRigDetail`, `editRigDetail` (setLod, setPose).
- **Cost** (Chrome headless at medium/high on this laptop; "off" is `figureLadder.digits 0, muscles 0` at run time on
  the same build). node: `detailStep` 8.5 µs a figure for the digits, the muscles ~45 µs unthrottled, now stepped 15
  times a second. The Rig, one figure: close 0.61 ms a frame (skinned bones 240, off 176), near 0.037 ms (176 bones:
  the baked hands, no bones added), figure and crowd 0 (132 bones, the low meshes); draw calls and triangles the same
  on and off at every rung. windowEntry (the squad, the game's view): no figure on the close rung, 0 ms, GPU 20.9 ms
  on / 21.3 off, bones 792 both. bodyParade (four on the close rung): 0.95 ms a frame for the four, GPU 221.4 / 221.0
  ms, bones 1248 / 1056. climbGym and dunes: 0 ms (none close), GPU and calls within noise.
- **Checked in the browser**: the rifle grip, fist, point, pinch and open hands, the near rung's baked fist, toes on
  tiptoe (−0.75 rad) and the ground's answer moving to the ball, a 25 kg load in the right hand (biceps 1.0, the neck
  0.85, the face's strain), View › Forces and LOD at close, near (6.7 m) and forced rungs; no page or shader errors.
  Fixed on the way: the Rig holds its frame (dt 0), so the detail settles at once there; a forced rung wins over a
  close-up; the figure's own detail given back when the preview is let go.
- Tests: test/rigDetail.test.js (10), rigFiles, rigWorkbench, bodyDesign, bodyDesignRig, rigForces, faceAnim,
  assistant, qualityTiers, qualityGovernor, peopleDrawn green.

**Left**: the soldier's feet are in boots (the toes bend inside them: bare feet show it on a barefoot look); the
muscles' bulge shows on bare arms, legs and neck only (under sleeves the cloth hides it); the fingers' contacts for
FEAT-201 (a punch's knuckles, a grip's force) are still the hand's one contact; IK for the fingers on an arbitrary
handle is by the pose's grip radius, not a solve against the object's mesh; the crowd rung of the Rig's figure is its
figure rung (the crowd is drawn by its own owner); other rigs (the creatures', machines') get the tables when their
domains add them.

## Phase GW — The ships and the sea from their files (`filesShips`)

Branch `filesShips`, the ships-and-sea domain of [FEAT-200](features-plan.md) (P0, in progress): no models built in
code; the game draws and moves the 📦 library object and its rig file, the file is what the user edits, and the check
checks the files. Started with the kraken.

- **The kraken from its file.** Its body and eyes are its library object's (public/library/objects/creatures/fantasy/kraken:
  object.glb, lod1.glb, lod2.glb), placed by a new rig file, public/examples/rigs/kraken.rig.json (bundled in
  rig/rigFiles.js): `frame`, where its body's own frame (x its side, y its back, z head to mantle's end, a unit its
  mantle's length) lies in the object; `parts`, the regions that are its body, eyes and arms; `body`, its mantle's
  length, its arms' length and radii, the points of an arm and its mass, which sim/kraken.js `KRAKEN` now reads.
  render/kraken.js `krakenModel()` loads it once for every kraken (render/fileModels.js `fileModel`, the shared loader since the merge of GZ; at first objects/seaFiles.js: in a page its own 📦 library's
  copy when the user edited it there, newer than the project's, else the project's; in node the repository's) and
  finds what the skin's shader reads from the places (aS, aUp, aSkin; each eye's own frame, aEye). Its levels are the
  file's: near object.glb, mid lod1, far lod2 (its eyes dropped there: lod1's kept). Until it is loaded no kraken is
  drawn. Its arms are simulated chains, so their shape stays the simulation's (drawn round its points, sized by the
  rig file's body); the suckers' cups are an instanced detail of the arms.
- **The same look.** The file was baked once more at the film's own detail (its body 72 × 48, its eyes 20: it was
  32 × 24 and 10), then the code was deleted: objects/krakenObject.js, and render/kraken.js's `bodyGeometry`,
  `eyeGeometry`, `bodyPoint`, `PROFILE`, `EYE`. Checked against the deleted code in node: every vertex of the old
  near body found in the file's at 0 m, its aS and aUp the same; in the browser the close-ups match (shots
  ships-before2-kraken-close.png, ships-after2-kraken-close.png in ropes-work/shots).
- **The check checks files.** At first objects/seaFiles.js listed the objects whose files are the source and
  checked them; folded since into GZ's objects/fileCheck.js `checkObjectFiles` (every object of the index no code
  makes), which now also checks a rig file naming the object: its parts' regions in the main file, its frame a
  matrix, its weight the rig file's. objects/seaFiles.js is gone (render/fileModels.js loads, objects/fileCheck.js
  checks), and as GZ did the Open dialog's example copy (public/examples/objects/kraken.object.json) is dropped:
  the library's object is the one.
- **Its grip from its rig file (FEAT-201).** After the merge of GV the kraken's hand-coded forces moved onto
  kraken.rig.json: contacts `sucker` (an arm's grip, its friction), `bulk` (its weight on her rail), `squeeze` (a
  hull arm stoving her planks in); clips `grip` (2 MN), `gripMast` (0.55 MN), `drag` (5 MN): pull tracks with the
  spring's `stiffness` 6e5 N/m and `damping` 0.25; `crush` (the bulk's push rising over 5 s to 1.2 MN, a squeeze
  strike every 2 s ± 0.3); `dragLean` (1.5 MN). sim/kraken.js compiles them once (sim/rigForces.js) and lands them as
  before; KRAKEN lost Tmax, Tmast, k, crackEvery, crushE, crushHole, Tdrag and lean. The old code's results were
  recorded first (test/krakenForcesGolden.mjs → test/fixtures/krakenForcesGolden.json, as rigForcesGolden.mjs does):
  the forces exactly (each cap, the spring, the lean's rise, every squeeze's energy and hole), the frigate's and the
  rowing boat's fights step for step: each on a seeded stream (sim/rng.js `seedRandom(1)` … `restore()`; simRandom()
  is otherwise seeded from Math.random as its module loads, which is why the first recording drifted from run to
  run), re-recorded from the old sim/kraken.js (two runs, the same bytes) and equal to the new code's exactly: every
  25 steps the kraken's state, place and arms' pulls, her roll, the cracks.
- **Ready once its file is in.** main.js `figuresStatus` asks the renderers for their files (render/kraken.js and
  render/cetaceans.js `filesReady(world)`: none in the world, or loaded, or unreadable) through
  render/sceneReady.js `sceneStatus`'s new `files`; a kraken scene's start no longer races its 0.35 MB file.
- **The dolphins and the whale from their files.** Their library objects (creatures/sea/dolphin, creatures/sea/whale) were
  baked once more with each fin a region of its own (Body, Dorsal fin, Flippers, Fluke; Pectoral L, R), then the
  lofting code was deleted: render/cetaceans.js `PROFILES`, `bodyGeometry`, `finGeometry`, `dolphinGeometry`,
  `whaleGeometry`, `humpbackPec` and their helpers (about 280 lines), and objects/bakedObjects.js's `cetacean`
  recipe. A new rig file, public/examples/rigs/cetaceans.rig.json (rigs `dolphin`, `whale`): `frame` (the body's own
  frame, 1 long, nose at +0.5, in the object), `parts` (body, fins, pale fins), `fins` (each fin's shade on its top
  and its underside, its own up `n`, `mirror` for the flippers, the pectorals' place along the body `s`) and
  `pecs` (the whale's pectoral pivots and their rest turn). render/cetaceans.js `cetaceanLook(kind)` reads them and
  finds what the skin's shader reads: aS from the place, aPart from the region, aUp round the body from its rings
  (each ring's axis where it is widest) and on a fin from its points paired across it; a decimated level takes
  level 0's nearest. Against the deleted code: every point of the new near meshes found among the old at 0 m, aS
  and aPart the same, aUp the same on the dolphin's body and on every fin but at 2 + 3 tips (≤ 0.3), the humpback's
  head off by up to 0.19 on 168 points of its knobs (its rings' widest points moved by them). The whale's far
  meshes are now its file's levels (lod1 past 120 m, lod2 past 300 m) instead of a coarser lofting. The Open
  dialog's example copies (dolphin, humpback-whale .object.json and .svg) dropped, as for the kraken.
  Cost (the reef, headless GPU Chrome, medium, before served from the unchanged renderer at plan-humans-world
  f23da5e4, after from this branch, back to back under the other agents' load): 244 → 243 calls, 870 k → 853 k
  triangles, frame median 66.9 → 66.7 ms, the renderer's update 0.1 ms both; load to ready 30.6 → 35.3 s (noise:
  the two files are 0.36 MB together, fetched once, and the scene waits on them). Staged side by side over the
  water, the whale and a dolphin look the same (shots sea-before2-whale-close.png, sea-after2-whale-close.png in
  ropes-work/shots); the whale's fluke tip catches a little more sheen (the baked file's normals: 165 of its fins'
  714 points turn more than 18° from the lofted ones, at their welded edges and tips).

- **The torpedo from its file.** The world's torpedo (render/submarine.js `torpedoGeometry`: the lathe of its body,
  the warhead's ogive, the tail cone, two crossed fins) baked once into vehicles/military/torpedo (regions Body and Fins, its
  hit zones and buoyancy kept), replacing the separate code design that had been the library's (codeObjects.js
  `torpedo`, a warhead, motor and propeller of blocks the world never drew): the library has one torpedo, the one
  the submarines fire and rack. Both builders deleted; it is listed in objects/fileObjects.js FILE_OBJECT_RECIPES
  (its file the source). `torpedoLook` reads it once (centred, faceted as it always was: each triangle its own
  normal) for the running and the racked torpedoes (instanced, the same grey steel, no new material; drawn empty
  till it is in, the scene waiting on it). Checked against the deleted code: its 472 triangles the same, each one's
  normal the same.
  Measured in the submarine scene (before from the main checkout, after from this branch): frame median 33.3 → 33.3 ms, draw calls 173 → 172, triangles 716k → 640k (the drop is not the torpedo, whose 472 triangles are unchanged; the two checkouts differ in other domains' work), load 17.3 → 17.6 s, no page errors. Measured again on one tree (this branch with only render/submarine.js put back as it was before the torpedo's file, then as it is, each run checked to be served from this tree): frame median 33.4 → 33.4 ms, P90 50 → 50 ms, draw calls 172 → 172, triangles 722k → 658k, load 22.9 → 24.2 s (noise), the shots the same. The triangles' drop came again with only that file changed, so it is not the other domains'; the torpedo's own 472 a piece cannot make 64k of it (12 racked, at most 32 running): not yet explained, likely what the scene has running at the moment it is sampled (to look into with the submarine's own conversion).
- **The frigate's golden, before she moves.** test/frigateDrawingGolden.mjs recorded from the old code (two runs, the
  same bytes): GN's sea battle on the seeded stream, every 100 steps each frigate's place, roll and damage (her holes
  and where, marks, water, each sail's tear, each mast's hits), and her drawing's state (shot holes and stove-in
  planks placed on her planking facing out, a sail torn, shot away and mended, a mast lost, draw calls and triangles
  per level). test/frigateDrawingGolden.test.js compares the battle exactly and the drawing by what it does (holes
  within 0.12 m, no more draw calls, no more than a tenth more triangles).
- **The frigate's gun, bower anchor and capstan from their files.** render/frigate.js no longer builds them
  (buildGuns' barrel lathe and carriage, buildAnchors' iron and stock, buildCapstan's drum, whelps, head, hoops,
  cable turns, bars, pawls and rim: deleted, and objects/bakedModels.js's recipes that baked them from it):
  ships/parts/ship-gun, ships/parts/bower-anchor and ships/parts/capstan are their own source (objects/fileObjects.js), read
  once for every frigate (`frigateParts`), each piece in the frame the drawing moves it in, from the files' rigs:
  the barrel about its trunnions (the gun's `elevation` pivot), the carriage under them (the trunnions where the
  layout has them on it, so frigateLayout's guns still place and scale them: WP-2's `layout` untouched), the
  anchor from its ring (a `ring` pivot, re-baked once from the old code for it), the capstan about its axis (re-baked
  once so its iron hoops are a region of their own, not merged into the oak; the pawls and their rim named). The
  barrels, carriages, anchors and stocks stay instanced (the same instance tints, the carriage's paint the file's
  vertex colours); the capstan's drum, hoops and bars three meshes as before (the bars one mesh, its tint the file's);
  the pawls and rim merged with what stands still. Till the files are in the meshes are empty and fitted on the next
  frame (`fitParts`); every material is made with the drawing (meshes made after the files came in drew white in the
  browser: their geometry is swapped onto the drawing's own, the still parts' materials kept across merges); the
  page asks for the files as the module loads; the scene waits for them (render/props.js `filesReady`).
  Checked against the old code drawing both (the old from the main checkout): every triangle in the same place in her
  frame, the same counts (guns 40 608, anchors 1 656, capstan 1 824, what stands still 8 304), the same draw calls
  per level (59, 51, 44); the normals the files' (the library's 35° crease: the muzzle's face and the carriage's
  edges flat where the old lathes smoothed across them). The golden passes (the battle exact; the drawing's holes,
  sails, tears, mast lost, calls and triangles); test/shipLooks.test.js checks the pieces' triangles and frames,
  the late fit and that no material is made late. Shots before and after (the capstan, a gun, the bow anchor, the
  ship from the quay: the same).
  Cost (headless GPU Chrome, medium, before from the main checkout and after from this branch, one after the other
  under the other agents' load): the frigate scene 389 → 397 calls and 1.74 → 1.78 M triangles (its crew and LOD
  vary run to run: 385 to 397 over three after-runs; the drawing itself the same in node), frame median 116.7 →
  116.4 ms, load 38.5 → 36.4 s; the sea battle 149 → 149 calls, 931 955 triangles both, 33.3 → 16.9 ms median, load
  47.2 → 27.1 s (the machine's load). The files fetched: 0.2 MB.
- **Her fittings from their files.** The port lids, the wheel and its stands, the rudder and tiller, the gun deck's
  and the stern's lanterns, the figurehead and the launch on the booms: seven files of the library, each baked once
  from the old code and its builder deleted (render/frigate.js buildGuns' lid, buildHelm, buildLanterns;
  render/frigateHull.js's lion and the launch's shell, strakes, transom, thwarts and oars): ships/parts/port-lid (its
  `hinge` pivot at its head), ships/parts/ship-wheel (`wheel`), ships/parts/rudder (`rudder`, about its stock),
  ships/parts/gun-deck-lantern, ships/parts/stern-lantern (`mount`: its centre; the quarters' smaller lanterns are it scaled,
  its bracket a region laid from the taffrail to each), ships/parts/figurehead (`mount` on the knee of the head) and
  ships/boats/launch (`mount` on its keel at the chocks). The lids, wheel, rudder and lanterns as before
  (instanced lids, the wheel's and rudder's meshes turning on their groups, the lanterns' frames with what stands
  still and their glass one mesh), every material made with the drawing; the lion and the launch's regions parts
  of her hull as they were (they char and burn with the voxels under them; render/frigateDamage.js lifts the launch
  off her booms by its parts' names), `buildFrigateHull(L, seed, P)` given the shapes (none: built without them).
  In a page her drawing is made before the files are in: her hull is built bare and built again with them once
  (FrigateDrawing.rebuildHull, over the same voxels with the bare hull's materials: none made late; the first shots
  after the change showed neither the lion nor the launch, the tests having had the files in before building her).
  The booms and chocks, the lanterns' light and the lion's place stay the layout's. Checked against the old code
  drawing both: the same triangles (lids 1 560, wheel 2 784, rudder 188, glass 200, what stands still 8 304, the
  lion 940, the launch 3 744), every one within a centimetre of where it was (the quarters' lanterns' rods a little
  thinner, scaled with them; their brackets laid again), the same draw calls per level (59, 51, 44). Two things
  differ: the lion's lumps were random by each ship's seed, now every frigate has the file's (seed 1's); the launch's
  thwarts share one tint (they had one each, drawn from the hull's stream, which now draws less: the planks' random
  tints after it are drawn anew, the same spread). The golden passes; test/shipLooks.test.js and
  test/frigateSeaDamage.test.js (the launch off her booms) read the fittings. Cost (the frigate scene, headless GPU
  Chrome, before from the main checkout then after from this branch, each run checked to be served from its own tree):
  load 37.5 → 32.3 s, 384 → 400 calls, 1 770 498 → 1 769 307 triangles, frame median 133 → 150 ms, P90 216 → 200 ms
  (the frame times noise under the machine's load; the calls a few more: the launch's strakes a hull group of their own,
  fine detail, the rest the crew and shadows moving between the two runs); the shots of the capstan, gun, anchor, helm,
  stern lanterns, lion, launch and lids the same.
- **The boats' objects from their files.** The library's rowing boat, motor boat, sailing dinghy and canoe
  (objects/codeObjects.js `boat()`, deleted) and the detailed rowing boat (objects/bakedObjects.js `rowBoatDetailed`,
  deleted) are their files (ships/boats/rowboat, ships/boats/motorboat, ships/boats/sailing-dinghy, ships/boats/canoe,
  ships/boats/rowboat-detailed, since removed as a duplicate: objects/fileObjects.js); the files as the builders last made them (`codeObjects.mjs --check`
  matched them before the builders went), their examples given their levels.
- **The world's boats' fittings from their files** (render/rowBoatMesh.js): the oars, the rowlocks, the outboard, the
  canoe's paddle and the dinghy's mast, boom and tiller are five files (ships/parts/oar with its `rowlock` and `dip` pivots,
  ships/parts/rowlock, ships/parts/outboard-motor with `tilt`, `steer` and `propeller`, ships/parts/canoe-paddle from its `grip`,
  ships/parts/dinghy-spars with `mast`, `boom` and `tiller`), baked once from the old code and its boxes, cylinders and
  tori deleted. Each boat stretches them to its size: the oar laid along the thwarts turned flat and as long as half
  the boat, the outboard's shaft as deep as its transom with the propeller at its foot, the mast and boom to its rig.
  The hull, stripe, strake, transom, floorboards and thwarts stay drawn from the shape the boat floats by
  (sim/buoyancy.js rowBoatHull, thwartsOf): their format goes with the frigate's hull (WP-2 `layout`). The colours are
  the boat's params as before (the per-instance tints on the hull's own materials). A boat drawn before the files are in
  gets them as they come (its meshes and materials made with it), and the scene waits for them (render/floats.js
  `filesReady`). Checked against the old code for every kind and the scenes' odd sizes (rowing boat, 3.4 m with two
  thwarts, motor boat, the 6 m launch, dinghy, canoe): the same triangles (3 459 to 3 671 a boat), every vertex within
  0.7 mm; 1 to 5 fewer meshes a boat (the oar's shaft and blade one, the outboard's shaft and handle one). In the
  browser (Fantasy world, before from the main checkout, after from this branch, each checked to be its own server):
  391 calls (393 before), 1.77 M triangles (1.75 M: the crew and the sea's moving parts), frame P90 166.7 → 166.6 ms;
  the outboard and the oars drawn, none white. Tests: boatKinds 7 (the fittings: drawn as they come, the shaft, the
  mast), inspectVehicles 6 (its oar picked: its file's).
- **The scene's readiness never goes back.** In ?scenario=frigate `sceneReady()` said ready, then not, then ready
  again (a capture taken just after READY read ready:false). Watched every 100 ms from the page's start till 25 s after
  it first said ready (ropes-work/ready-probe.mjs, every material drawn for the first time after that listed): it went
  back five times, each time with new programs compiling (render/asyncCompile.js counts a program in when it is drawn,
  and the scene ready only with none new for 1.5 s). Three causes, three fixes:
  - the meshes drawn empty till their file is in (the frigate's guns, anchors, capstan, wheel, rudder, lanterns; the
    boats' oars, rowlocks, outboard, paddle, spars) were culled by their empty bounds, their programs never drawn: they
    compiled when their shapes came in, after the scene had said it was ready. Now never culled meanwhile
    (render/fileWait.js `waitingForFile`, `unwaiting`), and render/props.js `filesReady` waits for every frigate's parts
    to be fitted (her hull built again with them), not only read;
  - the colossus's stand-in beyond its area (render/proxies.js `statueStandIn`) was made again every few seconds, each
    time with two new materials (rock, ashlar): new programs to asyncCompile, never let go either. Now one pair for
    every stand-in;
  - what is first drawn later (the insects coming out, trees coming into view, a few shader materials) compiles then:
    main.js `sceneReady` now stays ready once it has been for a world (`readyNow`: as it is this moment).
  Before: five drops; after the first two fixes two (the insects, trees and shader materials), none of them the ships'.
- **No geometry stored once per variant** (the user's rule). The library's frigate, pirate frigate and generic ship
  (objects/examples.js, objects/shipObject.js `shipMesh({ nation })`) were one hull and rig three times: the same 9 077
  points (to the last bit), the same 317 772-byte buffer, only the ensign's 768 triangles split otherwise among its
  colours and the pennant's colour (Spain, the pirates, Britain). Kept: ships/ships/frigate; ships/ships/pirate-frigate and
  ships/ships/hull removed (no scene, story or rig used them; the world's frigates take their flags from
  ship/nations.js). The rowing boat was twice too: ships/boats/rowboat-detailed (render/rowBoatMesh.js at its defaults,
  nothing used it, the world draws its boats from their hull and the fitting files) removed; ships/boats/rowboat (rigged,
  the vehicle rigs' boat) kept. Sizes (object.glb and its levels): the frigates 531 260 + 529 516 + 529 416 B →
  531 260 B; the rowing boats 57 756 + 151 368 B → 57 756 B; 1.21 MB less in all. To come back as looks of the one
  frigate when the library has looks for an object (with the train's parts): the other nations' flags (a pattern
  over the ensign's triangles, not a colour per region). The motor boat, dinghy and canoe are the same hull function
  at other sizes and with other fittings (a transomless canoe): kept, ~55-61 KB each.

**Cost** (headless GPU Chrome, medium, the same machine under the other agents' load, before and after one after the
other): the kraken's own drawing the same, 4 calls and 127 344 → 127 264 triangles near (the file's eyes have no
degenerate pole triangles), its update 0.8 → 1.1 ms (noise: the code that runs a frame is the same); the kraken
scene 161 → 160 calls, frame median 49.7 → 50 ms; krakenStorm 130 → 131 calls, 50 → 67 ms median (the machine's
load: the kraken's own part is unchanged); seaBattle (no kraken) 147 → 146 calls, 33.4 → 33.3 ms. Load to ready:
kraken 31.2 → 18.9 s, krakenStorm 15.8 → 16.1 s, seaBattle 12.5 → 18.7 s (noise of the shared machine; the kraken's
file is 0.35 MB, fetched once). The library: creatures/fantasy/kraken 320 KB → 575 KB (object.glb 347 KB, its levels 163 and
66 KB).

Tests: test/riggedObjects.test.js (the kraken from its file: regions, skin, its rig the one fitted to its vertices,
its tips on its arms; its skin weights), test/kraken.test.js, test/krakenPrey.test.js, test/creatureLooks.test.js,
test/sprayFoam.test.js, test/rigFiles.test.js (kraken.rig.json read and bundled), test/materials.test.js;
test/waterLook.test.js has one failure that is not this branch's (it reads render/view.js's source for the intro's
kept docks).

**Left** (this domain): the frigates and the pirate frigate beyond their gun, anchor and capstan (render/frigate.js,
frigateHull.js, frigateSail.js, frigateDamage.js, models/frigate.js, objects/shipObject.js: the hull's ~4 400
planking and fitting parts lofted on the layout over voxels that char, each bound to its own; the rig's merged spars
and instanced lines, blocks and deadeyes; the sails' cloth; the flags; the hull's format (per-part ranges bound to
voxels) to be decided with WP-2's `layout`; the library's ships/ships/frigate is a separate 9 000-triangle bake of shipObject.js, not what the world draws (375 000)); the row boat, canoe, motor boat, sailing
dinghy and launch (render/rowBoatMesh.js: per-scene sizes and colours, to become a file and its tints), the
submarine (its file's rig pivots name parts it lacks: objects/fileCheck.js), the shipyard and docks.


## Phase GY — The creatures from their files (`filesCreatures`)

Branch `filesCreatures`; the creatures' part of FEAT-200 (P0: the files are the source, no models built in code), in
progress: the hoofed beasts and the fox done, the rest of the creatures left (below).

- **A creature's figure as a file** (objects/figureFile.js): `figure.glb` beside the 📦 library object, a glTF 2.0
  binary any reader opens — the skeleton as nodes (each bone's rest from its parent), a skinned mesh a variant (its key
  in its extras), every attribute as the renderer reads it (POSITION, NORMAL, COLOR_0, JOINTS_0, WEIGHTS_0 and its own:
  `aHair` → `_AHAIR`, `aPlain` → `_APLAIN`, their three.js names kept), floats as they were (the look the same to the
  bit); an array several variants share written once and read back as one typed array (one upload); the renderer's
  data in the scene's extras (`fireSim.creatureFigure`). Read with no DOM; in node from the project's folder at once,
  in the browser from the 📦 library (a copy the user saved) else the project's folder. `checkFigure`: it reads, its
  default is a variant, every variant's geometries are there, attributes as long as the positions, triangles inside,
  weights summing to 1 on bones of the skeleton.
- **The hoofed beasts and the fox drawn from their files** (render/beasts.js): horse (4 coats × no tack, saddle, a
  knight's barding), red deer and boar (hind, stag or tusker), cattle (3 coats), sheep (2 coats × ewe, ram), the
  fox, the elephant (with or without the howdah): 26 variants in 7 files (`public/library/objects/example-<species>/figure.glb`,
  0.55–1.26 MB each, 5.8 MB in all). The lofting, the coat's painting, the tack and the antlers' building (about
  1 100 lines, and the BODIES tables) are deleted; the materials (the fur in shells, the plain parts) and the posing
  are kept, their look by species from the file (shells, density, roughness, sheen, curl, bump, the legs' fold). Checked
  against the code it replaces before it was deleted: the geometry, the bones, the seats and the poses (walk, graze,
  lie, run) of all 44 variants asked for (a nonsense coat, a cow asked to be saddled: the nearest variant) the same to
  the bit. A variant's geometry is shared by every animal of it as before (each its own skeleton); two draws a beast;
  its levels are its shells, as before.
- **Read when needed**: render/animals.js asks for the figure of every beast species in the world at once and draws an
  animal when its figure has come (a frame or two at the scene's start); the Rig's stand-in, its groom panel and
  objects/creatures.js `creatureMesh` wait for it. A read that failed (a fetch under load) is asked for again after 5 s.
- **The library objects are the beasts the world draws**: creatures/animals/horse … creatures/animals/elephant were bar models written by
  code (codeObjects.js `quadruped` and its seven recipes, deleted); their mesh is now the figure's default variant at
  rest, made once from it (13–20 k triangles; regions by the bone the vertices follow: body, neck, head, legs, tail,
  trunk, and the plain parts), its colours by vertex, the four-legged skeleton fitted to it, pieces, part physics, head,
  body and leg zones, its levels (FEAT-199); the figure listed in its entry and the index, so it goes with the object.
  No code makes them: the library's index has them, and their item examples (public/examples/objects) are
  exported from their files, as GZ's designed examples are.
- **On the shared loader** (after merging GZ): a page reads a figure through render/fileModels.js `fileBytes` (the
  page's 📦 copy when the user edited the object there after the project's was saved, else the project's; node reads
  the disk at once), and `node scripts/codeObjects.mjs --check` checks the beasts as files with objects/fileCheck.js
  `checkObjectFiles`, which now checks a creature's figure.glb too (`checkFigure`): 281 objects match their code, 13
  are files (whole). The branch's own loader (objects/creatureFiles.js) folded in and deleted.
- **The boar's gore on FEAT-201** (after merging GV): its reach (0.9 m ahead at its size), the margin (0.4 m), the harm
  (28), the man's stun (1.2 s) and the zone of a hit on you (legs) were numbers in sim/herds.js; now beasts.rig.json's
  `tusks` contact (a capsule on the head, 30 kg of bone) and its `gore` clip (a strike track), compiled by
  sim/rigForces.js into herds.js `GORE`. test/beastForcesGolden.mjs recorded the old code first (seeded: a boar
  come on at close quarters by you, by you at 1.3 its size, and by a hunter: the charge and gore events, your hits,
  his health 100 → 72 and his stun) into test/fixtures/beastForcesGolden.json; test/beastForces.test.js matches it
  exactly and checks the numbers are the file's. The other beasts have no hand-coded forces (they flee, kick no one).
- **Measured** (Chrome, headless GPU, quality medium, the machine shared with other agents: ropes-work/gy-ab.mjs, the
  pasture scene, 48 animals, the code-built beasts.js and the file-read one in one page, two sessions, each code first once (a page's second run pays: its heap doubles and its load is longer, whichever code):

  | run (session, order)     | load   | frame median / p90 | CPU median | GPU median | draw calls max | geometries | heap    |
  |--------------------------|--------|--------------------|------------|------------|----------------|------------|---------|
  | code, 1st (old → new)    | 92.7 s | 199.8 / 233.2 ms   | 186.5 ms   | 62.8 ms    | 582            | 792        | 1631 MB |
  | files, 2nd (old → new)   | 158.8 s| 199.9 / 249.8 ms   | 195.1 ms   | 64.7 ms    | 583            | 788        | 3196 MB |
  | files, 1st (new → old)   | 49.5 s | 133.2 / 183.1 ms   | 123.1 ms   | 55.1 ms    | 579            | 808        | 1663 MB |
  | code, 2nd (new → old)    | 74.3 s | 149.9 / 199.7 ms   | 145.8 ms   | 58.9 ms    | 568            | 806        | 3227 MB |

  The draws, the geometries and the heap the same (within a run's noise: the herds' animals in and out of view), the
  frame no worse; every beast drawn (7 horses, 7 deer, 5 cattle, 12 sheep, the elephant, the fox: counted in the
  page); the look the same (shots gy-ab-old-*, gy-ab-new-*). In the page a figure comes in ~94 ms (the sheep's, 744 KB:
  fetched) and is parsed in ~3 ms.
  In node: the 44 variants built in 2 424 ms from code, 102 ms from the files (read and parsed).
- Tests: test/beastFigures.test.js (new: a figure written and read back to the bit, an array shared; every species'
  file whole with its variants and listed in its entry with its levels, checked as files by fileCheck, a broken figure caught; the renderer's geometry the file's, shared
  by a variant, the nearest variant for one it has not; posed finite); test/beastForces.test.js (new, 2); animalsHerds (its step-cost bound once over under the shared machine's load, green on the rerun), rigForces, rigFiles, fileModels, creatureKeys, creatureZones,
  objectCreatures, riggedGlb, rigStandIn, drawCalls, creatureLooks, bakedObjects, materials green. objectMotion's two
  FEAT-165 failures (a plant's mapping, painted weights) are as they were before this branch (rigFit and wind, not
  touched). In Chrome: the pasture and wildlife scenes with no page errors (shots gy-creatures-after-pasture,
  -wildlife); windowEntry&mode=objects opens creatures/animals/horse (13 716 triangles, 7 regions, its rig quadruped, its files object,
  figure, lod1, lod2; its levels 5 485 and 1 637) and creatures/animals/elephant (13 816, 8 regions); the Rig's stand-in horse
  built from its figure (13 716 triangles), no page errors.

**Left** (the creatures still built in code, each needing its own file form): the dogs and wolves (render/dogs.js) and
the cats, rabbit, squirrel, mouse (render/animals.js) — bodies of parts whose primitives are built at each animal's
size, the fur's shells sized with them: their file wants the parts' tree with its transforms and fur parameters, at a
unit size scaled on the root without changing the fur's look; the birds (their wings and feathers, render/feathers.js);
the snakes (a tube rebuilt each frame along where it lies: a file holds its rings' profile, not a mesh); the apes and
monkeys (sculpted at the quality tier's grid in a worker: files a tier and a level each, MBs); the giant spider (its
parts instanced and posed by its IK); the dragon (its tube round the spine rebuilt on the CPU each frame) and the
phoenix (models/phoenixPerch.js). Their library objects are still made from their code (bakedObjects.js `creature`,
`giantSpider`, `primate`; codeObjects.js `bird`, `dragon`, `phoenix`, `dogFace`). The dragon's walls are FEAT-201's (GV). A user's edit of a beast's object.glb in the Objects module does not reach
its figure (the figure is the source; the object's mesh made from it).

**Left**: the helicopter (render/heliMesh.js: its paint is a procedural texture with a bump map, the bake keeps no
UVs or textures yet; its blur discs, weapons and sliding doors), the shaped cars (render/carShape.js, their paint,
winter and crash looks), the SUV (rig/suvMesh.js and its parts torn off), the plain car and the jeep (their pivots
still in their mesh code), the motorcycle and the bicycle, the train cars and the station, the drone, the spaceship
and the catapult the world draws; the crude vehicles/road/car and buildings/station builders (tests build them).

## Phase HE — Scenes from their files (`scenesSource`)

Branch `scenesSource` (WP-S0 of [code-to-files.md](code-to-files.md)): the scene files are what runs, the films'
code is generic script actions. [Features plan](features-plan.md): FEAT-205 in progress (P0). The API:
[editor-and-tools.md](../engine/editor-and-tools.md) (the files are the source; the film script's actions and spots).

- **The files are the source**: src/editor/sceneKeys.js `sceneFiles()` / `pageScenes()` read
  public/examples/scenes/index.json and the scene folders (async, each file read once; a variant lifted on its base,
  `liftPlaces`); main.js boots `?scenario=`, the story's scenes, a movie, a page and a save from them; the editor's
  story scenes from the index; scripts/bench, headless, profile and trace from scripts/sceneFiles.mjs `sceneOf`; the
  intro, office and spell-hall stages import their scene files. The helpers (`cloneScene`, `zoneScene`, `placeOrigin`,
  `surroundingsOf`, `placeBoxes`, `SCENARIO_ALIASES`, `resolveKey`, `openKey`) moved to editor/sceneKeys.js, the
  weathers to src/data/weathers.json; src/scenarios.js re-exports them.
- **`scenes.mjs check`** validates the files (the index, each project, scene, variant and zone, every object's type,
  the flags, stray folders, the library kinds) and reports the drift from the code as warnings; `drift` is the old
  check.
- **The films' hooks as actions** (cinema/filmScript.js): `pose`, `kill`, `strike`, `vessel` (placed aboard or beside,
  sailed, crew drilled, ordered), `damage`, `creature` (the kraken), `rig` (a control, a signal), the lightning effect,
  the `{ vessel, is }` condition, and spots (`aboard`, `near`, `car`, `between`; `set`, `add`, `or`) for points and
  shots; cinema/vesselActions.js holds the ship helpers (moved from intro/introMovie.js). 37 intro and 44 office hooks
  are data now (code hooks 70 → 47 and 98 → 54). Held to golden recordings made from the old code first
  (test/filmGolden.mjs: 14 beats, the log, cast, camera and ships every 5 s): all the same.
- **One film path**: cinema/films.js `filmOf(scene)` (intro, office raid, spell hall: script, director, end title) in
  main.js; cinema/filmStage.js `makeFilmStage` / `runFilm` under introStage.js and officeStage.js.
- **Measured** (Chrome, quality medium, the machine shared; load s wall to ready, GPU ms median, draw calls most;
  before from the branch point f23da5e4, interleaved where marked *):

  | scene | load s | GPU ms | draw calls |
  |---|---|---|---|
  | windowEntry | 23.6 → 17.5 | 19.5 → 19.6 | 450 → 448 |
  | dunes | 28.0 → 20.2 | 30.5 → 35.9 | 100 → 100 |
  | carrier | 33.6 → 39.6 | 31.2 → 31.6 | 1067 → 1067 |
  | fantasy * | 77.7 → 61.6 | 70.3 → 88.1 | 307 → 297 |
  | portCity | 108.9 → 33.2 | – → 36.8 | – → 205 |
  | smithyplace | 17.5 → 14.0 | – → 20.0 | – → 136 |
  | surveilPost | 33.7 → 17.8 | – → 22.8 | – → 358 |
  | intro * | 46.8 → 33.3 | 108.5 → 43.1 | 489 → 516 |
  | officeMovie * | 60.7 → 69.6 | 64.8 → 68.6 | 651 → 651 |
  | spellHall * | 43.5 → 21.2 | 40.4 → 53.9 | 169 → 169 |
  | rescueTeam * | 33.2 → 38.2 | 49.3 → 46.8 | 258 → 263 |
  | tankDuel * | 24.7 → 41.0 | 52.1 → 54.4 | 567 → 640 |
  | heliTreeFall * | 45.4 → 62.3 | 18.2 → 17.7 | 381 → 381 |
  | dunes, edit / objects / story / groups / rig | 32.3 / 9.8 / 9.0 / 279 / 28.4 → 19.6 / 5.6 / 6.0 / 7.2 / 36.8 | 34.1 → 33.4 (edit) | 102 → 102 |

  No page or shader errors after (one shader error in a before run of the intro, at the branch point). The loads swing
  ±20 s with the other agents' work; the films' GPU time follows where the film is when measured (the intro's two
  pairs: 104 → 271 and 108.5 → 43.1). The tank duel's draw calls follow its random time of day.
- **Tests**: sceneKeys (new, 6), filmGolden (new, 14), filmActions (new, 5), filmScript 10, sceneFiles 12, places 10,
  fantasy 9, destruction 8, officeMovie 8, projects 13; introMovie 6/7 and spellHall 5/7, failing the same at the
  branch point.

**Left** (for the scenes-out work): `SCENARIOS` and the place builders still in code (the files written from them,
`drift` compares); the intro's remaining hooks (the docks' and the yard's setups, `enter`s, the far-side shots,
the kraken's first cue) and the office raid's (the fights, the rope work); the spell hall not on filmStage; the
directors not merged into cinema/; the flag checks in assistantScripts.js and sceneFile.js; the library's agents,
groups and stories examples still generated from code (validated as files); the tests still import scenarios.js;
page scenes (camp.html) and the world's land as data (FEAT-205 (c), (d)).

## Phase HD — A piece of one figure worn by another (`garmentTransfer`)

Branch `garmentTransfer`: a piece of a figure split in 📦 Objects (his hat, jacket, boots) is saved as an object tagged
as a garment, and another figure wears it: a hat rigid at his head's point, a jacket, trousers or boots fitted to his
body as cloth and skinned to his bones. [Features plan](features-plan.md): FEAT-204 (P0). The API:
[people-and-ai.md](../engine/people-and-ai.md#garments-of-other-figures-a-piece-worn-by-another-feat-204-plan3-hd).

- **The pirate** (src/objects/kit/figures.js, `creatures/humans/pirate` in the library by scripts/codeObjects.mjs): a figure as
  a picture makes one (one standing shell, arms hanging out, no skeleton), 1.86 m, in pieces: Head, Hands, Hat (a
  tricorne), Jacket (a long coat with sleeves), Shirt collar, Belt, Trousers, Boots; with its two levels of detail.
- **Tagged** (objects/garmentTag.js, pure): `GARMENT_KINDS` (headwear, eyewear, top, shirt, vest, cloak, dress,
  trousers, skirt, footwear, handwear, belt, scarf: what each covers, rigid or cloth, its layer, slot, stand-off and
  ease); the kind proposed from the piece's name (`NAME_RULES`: a waistcoat is a vest before a coat is a top), else its
  place on the figure (`kindByPlace`: its box against his); `garmentTagFor`, `normalizeGarment` (kept on the entry by
  models/modelLibrary.js `normalizeEntry`), `findGarment` ("the pirate's hat": the name, kind, piece and its figure's
  name). objects/library.js `promotePiece(store, id, piece, { garment })`: the child tagged (`garment`, its kind), the
  source figure's box and arms kept on it (`garment.source`), its levels of detail made (`GARMENT_LEVELS`).
- **Fitted** (sim/garmentFit.js, pure, node): the source figure's bones guessed from his box (`sourceFrame`: height,
  arms' angle from the width), each vertex taken bone by bone from his pose to the soldier's bind pose (the
  rifle-holding one: `mapPoint` over `SOURCE_SEGMENTS`, the blend kept to the bones that meet), each connected part of
  the mesh kept to the bones it is mostly near (`allowedBones`: a sleeve to its arm, a coat's side not pulled onto the
  arm by it), then fitted to his skin (sim/clothDrape.js `bodyDistance`): pushed out where it sinks in, taken in to
  its ease where it stood off his old body, the hem left loose; smoothed; skin weights from the body
  (`weightsAt`; boots' soles wholly the feet's); its edges and bends for the cloth (`fitGarment` → a drape the
  cloth's `LiveCloth`, `applyClothCuts` take). `rigidFit`: a hat in the head point's frame, his head's place on it
  kept, lifted off a crown it would sink into. `splitFitted`: back into the object's parts (its materials).
- **Worn** (operator/garmentWear.js): `kit.gear.garments` [{ object, name }] (ai/agentKit.js `normalizeGarments`,
  `MAX_GARMENTS` 8, weight 0.6 kg each); operator/kitGear.js `wearKitGear` wears them after the worn objects: rigid
  ones at their point (`put`), cloth ones one SkinnedMesh per part on his skeleton with the fabric shader
  (operator/clothFigure.js `clothMaterial`: weave, his weather, the traces' stains of FEAT-197 by `K.traceMats`); the
  fits cached (24, by object, revision, level and what he wears under), shared between men like the kit's buffers.
  `garmentFrame` each frame: what they replace hidden (the soldier's carrier under a top, his helmet under a hat, his
  pattern-cut clothes of the same slot), his wet and snow carried onto them. By the LOD ladder: near the object's own
  file, far its coarsest level (`kitLadder`'s K.near / K.far). Limp (FEAT-203): skinned to his bones, they fall with
  him.
- **His own clothes cut where covered** (the user's review of the after-shot: his tan boot toes showed through the
  pirate's boots): not a stand-off. garmentWear.js `coverOf` measures the fitted garments' height range on his bind
  pose each wear; operator/shader.js `coverCut` discards there, on his skinned meshes only (`vSk`: a mesh hung on a
  bone, his pack, rifle and helmet, is in the bone's frame and is not cut): under footwear's top his own boots and
  feet, within trousers' range his legs' own cloth (not skin), within a top's range his uniform's cloth. Bind-pose
  height, so it holds walking, crouched and limp; the far rung's lite shader shares the uniforms; cleared when the
  garment comes off. Close-ups at the feet from the front, side and back and limp, the cut held off (before) and on.
- **On and off** (ai/agentKit.js `KIT_ITEMS`, `kitItemOf`, `setKitItem`): his glasses (the FEAT-198 library object,
  `gear.face` 'none'), his backpack (`kit.pack` 'none', the one he had kept in `gear.packWas`), his headset and his
  scarf (`gear.headset` / `gear.scarf` false). The headset's ear cups and the shemagh are baked in his sculpt, so off
  they are drawn bare: operator/rig.js `setBare` swaps his head and body meshes for the seaman's bare ones at his
  sculpt level (`BARE.load`: loadSailorAssets, sculpted once, shared), his far meshes too, his muscle bake and beard
  made for them; the boom mic goes with the headset. The Rig: Agent › Kit › 🕶 On him, a toggle each; the assistant:
  `kitItem { name, item, on }` ("take off his glasses", "drop the backpack"; without `on` toggled). The Rig's
  autosave no longer writes an agent's old kit back over the assistant's edit when two come in a row
  (rig/agentPanel.js: an edit taken by `reload` is not saved over by the select that follows).
- **The editor**: 📦 Objects › Pieces › **👕** saves a piece as a garment; the object's panel shows its kind and fit
  (changeable). The Rig: drop it on him (the chooser says 👕 Wear), or Agent › Kit › **👕 Garments of other
  figures** (add, ✕ off). The assistant: `promotePiece { garment: 'auto' | kind }`, `wearGarment { name, object,
  remove }` (groups agents and body): "give the soldier the pirate's hat".
- **Tests**: test/garmentTransfer.test.js (7: the tags, the source frame, the jacket's fit and its sleeves round his
  bent arms, the boots, the breeches down into the boots' tops, the hat, the pirate saved in pieces with its levels,
  the soldier wearing the four, the assistant).
- **Measured** (Chrome headless, the Rig at high, a machine shared with other agents' runs): the soldier before and
  after wearing the three: visible meshes 216 → 218, skinned 9 → 11, materials 58 → 61 (the jacket's and boots'
  fabric, one a part and level drawn, made by clothFigure.js's `clothMaterial`), shader programs 17 → 19, triangles 1.36 M → 1.13 M (his
  plate carrier and helmet hidden under them); the frame (CPU, median) 34 ms before, 9–24 ms after: the noise of the
  shared machine, as nothing runs per frame but `garmentFrame`'s few uniforms. Fitting: the jacket (2 054
  vertices) 0.15–0.32 s, the boots (1 064) 0.09 s, once a build and level, then shared (`GARMENT_STATS.shared`);
  in node the jacket 0.36 s. The src's material count unchanged. Saved and loaded again: the agent's kit
  (`fireSim.agents`) keeps the three, worn again after a reload. Screenshots: ropes-work/shots/hd-hd*-objects-pirate,
  -objects-jacket-garment, -soldier-before, -soldier-after, -soldier-after-upper, -soldier-after-back, -soldier-limp,
  -soldier-reloaded.
**Left**: the fit's body is the average man's (`bodyDistance`), not the wearer's sculpted shape; a garment is cloth
skinned to his bones, not simulated close up (LiveCloth is ready for it); his own clothes are cut by height bands (a
garment much lower on one side cuts by its whole range); the pack is his kit's sculpted pack, not a library object
(its drop, pick-up, the dive's stowage and the antenna hang on it); the headset off takes his sculpted stubble with it
(the bare head is shaven; a looks beard stays); a figure from a picture is read as standing straight (a sitting or turned one
is not); a rigid garment other than headwear and eyewear (a breastplate) has no point of its own yet.

## Phase HC — The library's objects named and in folders (`libraryLayout`)

Branch `libraryLayout`. The 📦 Objects library was ~300 flat folders named `example-<thing>` beside
public/examples' copies of them; now it is in folders by kind, each object's id its path, and the move is a script that
is run again after each merge.

- **The layout** (public/library/layout.json, the one source): the folders and their names, two deep at most —
  vehicles (road, military, air, rail, two-wheel, siege), ships (ships, boats, parts), creatures (animals, birds, sea,
  insects, fantasy, humans), buildings (and parts: doors, gates, walls, the window, the fence), furniture, props
  (lights, signs, containers, village, city, range, pickups; a few loose), machines (harbour, energy, comms), nature
  (trees, plants, rocks; the webs loose), kit (weapons, shields, armour, garments, headgear, jewellery, tools), scans,
  imported (the user's own: the camel, the palm) — and every old id with its id now (294). Names are plain: the
  village's barrel is props/village/barrel, a tree nature/trees/oak, a scan scans/barrel.
- **The script** (scripts/libraryLayout.mjs; `--dry`, `--check`): an object at the top it does not know is placed by its
  entry's tags (`folderFor`) and added to the layout; the old folders moved (git mv; one whose new folder is there
  already lays its files over it); the old ids rewritten (a whole id only) in src, scripts, test, docs and public
  (rig files, groups, entries), the examples' indexes given their files' sizes again, each entry's id its path, the
  index's ids, src/objects/libraryAliases.js written; public/examples/objects removed. A second run does nothing.
  Run once here: 294 moved, 1062 ids in 363 files.
- **Old ids still work** (src/objects/libraryIds.js `resolveObjectId`): models/modelLibrary.js `getEntry`,
  render/fileModels.js `fileModel`, editor/modelStore.js `get`/`files`, editor/sceneFile.js `readSceneFile`
  (`renameObjectIds` over the file), rig/rigFiles.js `rigsOfObject`; a browser's 📦 store with objects under old ids
  has them moved to the new ids, as edited (objects/projectLibrary.js `migrateOldIds`, ModelStore `renameId`).
- **Code names objects by name**: what built an id from a prefix (the animals, dogs, monkeys, village props, trees,
  city buildings, containers, furniture, armour, helmets, tools; the rig and stage lookups) calls `libraryId(name)`.
  Ids with slashes in URLs and on disk: `objectPath`, scripts/devObjects.mjs `safeId`.
- **Opening objects**: File › Open (and 📦 Objects' picker, the same dialog) shows the objects as a tree — a heading
  per top folder, folding its sub-folders' headings, a chip per top folder (editor/openDialog.js).
- **public/examples/objects dropped** (577 files, 7.3 MB): each .object.json was the library entry copied whole,
  pointing at the library's own .glb, and only for the code-made objects; two lists to keep in step, and a conflict on
  every parallel merge. The Open dialog's Examples for objects are the library itself (editor/libraryFileMenu.js
  `libraryIndex`; one opened is its entry as a file, its files named by url, as before); scripts/scenes.mjs no longer
  writes them and its check says the folder is not an example.
- Checks: `node scripts/codeObjects.mjs --check` (288 match the code, 6 files), `node scripts/scenes.mjs check`
  (115 projects, 46 library examples). Tests: test/libraryLayout.test.js (the tree, the ids, the loaders by an old id,
  a browser's store moved, the script's rewrite and placing, nothing left to do); the tests that read
  public/examples/objects read the library.
- Browser (medium, 1280×720; before = 1ed16d99, after = 489b8b2b): draw calls / triangles the same — harbour 199 /
  1.51M, campIsland 848 / 2.11M, wineInFace 42 / 444k, the Rig 0 (its own view); windowEntry 363 → 371 is the rappel
  caught later (ropes down, windows open). Loads: windowEntry 12.8 → 22.9 s, harbour 14.1 → 30.6, campIsland
  36.9 → 32.7, wineInFace 26.5 → 19.1, the Rig 271 → 184 (a shared machine: noise both ways). Frame medians on vsync
  steps (33/50/67 ms) as loaded. No page or shader errors. Open: 11 top folders, 294 cards, Vehicles' chip → its 6
  sub-folders, the SUV opened as `vehicles/road/suv`; a browser with 292 old ids kept had them moved on load.
