# Plan 3, phases FA–FN (history)

*History: this is part of [Plan 3](../PLAN3.md), split by phase group; the index of all phases is in [the history](README.md).*
*Before: [Plan 3, phases EO–EZ](plan3-eo-ez.md). After: [Plan 3, phases FO–FZ](plan3-fo-fz.md).*

## Phase FA — The dragon breaks walls: a charge, a tail sweep, its fire

(Branch `dragonWalls`; docs/TODO.md "Next" item 28, the user's words "dragon body/tail/fire breath knock walls".
The API: [walk-through-and-creatures.md "It breaks walls"](../../engine/walk-through-and-creatures.md#it-breaks-walls-plan3-fa).)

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

(Branch `moves`; docs/TODO.md "Next" items 34 and 46. The API: [people-and-ai.md "The martial arts"](../../engine/people-and-ai.md#the-martial-arts-tricking-capoeira-kung-fu-aimartialartsjs-plan3-fb) and ["Parkour wall moves"](../../engine/people-and-ai.md#parkour-wall-moves-wall-run-wall-flip-tic-tac-cat-leap-aiwallmovesjs-plan3-fb).)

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
[walk-through-and-creatures.md "Bees and flies"](../../engine/walk-through-and-creatures.md#bees-and-flies-plan3-fc).)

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
[physics-and-sound.md "One collision rule"](../../engine/physics-and-sound.md#one-collision-rule-what-breaks-and-what-is-marked-simcontactjs-plan3-fd);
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

(Branch `softBodies`; docs/TODO.md "Next" item 30. The API: [physics-and-sound.md "Soft bodies"](../../engine/physics-and-sound.md#soft-bodies-closed-skins-in-the-line-solver-simsoftbodiesjs-plan3-ff).)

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
[walk-through-and-creatures.md "The animals' days, years and moods"](../../engine/walk-through-and-creatures.md#the-animals-days-years-and-moods-plan3-fe).)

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
[people-and-ai.md "Body design"](../../engine/people-and-ai.md#body-design-a-human-from-the-skeleton-out-simbodydesignjs-plan3-fh),
[editor-and-tools.md "Body"](../../engine/editor-and-tools.md#agents-and-squads-the-rig).)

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
ants)". The API: [world-and-places.md "Trees close up"](../../engine/world-and-places.md#trees-close-up-plan3-fj);
the ants: [walk-through-and-creatures.md "Bees and flies"](../../engine/walk-through-and-creatures.md#bees-and-flies-plan3-fc).)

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

(Branch `culling2`; docs/TODO.md "Next" item 38's "Left" after [EY](plan3-eo-ez.md#phase-ey--culling-the-frustum-per-pass-empty-pools-what-the-world-hides). The API: [performance-and-rendering.md "Culling"](../../engine/performance-and-rendering.md#culling-the-frustum-per-pass-empty-pools-and-what-the-world-hides-plan3-ey).)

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
[walk-through-and-creatures.md "Feathers"](../../engine/walk-through-and-creatures.md#feathers-plan3-fk).)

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
API and the setup: [editor-and-tools.md "The AI assistant"](../../engine/editor-and-tools.md#the-ai-assistant--assistant-ollama-and-mcp-plan3-fm).)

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
- **Room for** TODO 43 (annotations read as context: a `read` and an `edit` tool on the scene's notes) and TODO 49 (now [FEAT-4](../features-plan.md#open-requests))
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
force"](../../engine/weather-sky-water.md#water-with-weight-and-force-simwaterforcejs-plan3-fl).)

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

(Branch `annotations`; docs/TODO.md "Next" item 43. The design: [assistant-architecture.md](../../engine/assistant-architecture.md#spatial-annotations-plan3-fn-built-in-the-engine);
the API: [editor-and-tools.md "Annotations"](../../engine/editor-and-tools.md#annotations--note-plan3-fn).)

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
