# Plan 3, phases EO–EZ (history)

*History: this is part of [Plan 3](../PLAN3.md), split by phase group; the index of all phases is in [the history](README.md).*
*Before: [Plan 3, phases EA–EN](plan3-ea-en.md). After: [Plan 3, phases FA–FN](plan3-fa-fn.md).*

## Phase EO — Breath bubbles that give a diver away

(Branch `diverBubbles`; docs/TODO.md "Next" item 15. The API: [weather-sky-water.md "Breath bubbles that give a diver away"](../../engine/weather-sky-water.md#breath-bubbles-that-give-a-diver-away-plan3-eo).)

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
[editor-and-tools.md "Projects and scene files"](../../engine/editor-and-tools.md#projects-and-scene-files-new-open-save-save-as-bake-plan3-dh-ep);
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

(Branch `mirrors`; docs/TODO.md "Next" item 21. The API: [performance-and-rendering.md "Reflections by distance, and the cars' mirrors"](../../engine/performance-and-rendering.md#reflections-by-distance-and-the-cars-mirrors-plan3-eq).)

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

(Branch `passThrough`; docs/TODO.md "Next" item 23. The API: [people-and-ai.md "The pass-through spell"](../../engine/people-and-ai.md#the-pass-through-spell-a-wall-made-fluid-for-a-while-simpassthroughjs-plan3-er).)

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

(Branch `closeCombat`; docs/TODO.md "Next" item 22. The API: [people-and-ai.md "Close combat beyond the blow"](../../engine/people-and-ai.md#close-combat-beyond-the-blow-disarms-kicks-takedowns-counters-aiclosecombatjs-plan3-es).)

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
The API: [performance-and-rendering.md "One ladder for a human"](../../engine/performance-and-rendering.md#one-ladder-for-a-human-plan3-et);
the people: [people-and-ai.md "One ladder for a human"](../../engine/people-and-ai.md#one-ladder-for-a-human-faces-that-live-skin-goosebumps-renderpeoplejs-plan3-et).)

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

(Branch `tyres`; docs/TODO.md "Next" item 36. The API: [vehicles.md "Tyres"](../../engine/vehicles.md#tyres-squashed-holed-flat-on-the-rim-plan3-eu).)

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

(Branch `agentKit`; docs/TODO.md "Next" item 25. The people: [people-and-ai.md "What an agent carries and wears"](../../engine/people-and-ai.md#what-an-agent-carries-and-wears-aiagentkitjs-operatorkitgearjs-plan3-ev);
the editor: [editor-and-tools.md "Agents and squads (the Rig)"](../../engine/editor-and-tools.md#agents-and-squads-the-rig); the help topics `editor-agentKit` and `armoury`.)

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

(Branch `dustLayer`; docs/TODO.md "Next" items 44 and 45. The API: [performance-and-rendering.md "Dust, sand and snow settled on things"](../../engine/performance-and-rendering.md#dust-sand-and-snow-settled-on-things-plan3-ew).)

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
culling?". The API: [performance-and-rendering.md "Culling"](../../engine/performance-and-rendering.md#culling-the-frustum-per-pass-empty-pools-and-what-the-world-hides-plan3-ey).)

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

(Branch `clothCut`; docs/TODO.md "Next" item 19. The API: [physics-and-sound.md "Cloth cut, torn and drawn aside"](../../engine/physics-and-sound.md#cloth-cut-torn-and-drawn-aside-plan3-ex),
[performance-and-rendering.md "Hanging cloth drawn"](../../engine/performance-and-rendering.md#hanging-cloth-drawn-plan3-ex).)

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

(Branch `cenote`; docs/TODO.md "Next" item 48. The API: [weather-sky-water.md "A cenote"](../../engine/weather-sky-water.md#a-cenote-modelscenotejs-simcenotejs-plan3-ez).)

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
