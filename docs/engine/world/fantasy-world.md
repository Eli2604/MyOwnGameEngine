# The Fantasy world: the temple, the sea colossus, the docks, the castle and its hall

The scene `fantasy` (public/examples/scenes/fantasy/) is a world of places on an isle and its coast
(tools/authoring/lands/dragonIsle.js: the land's height function and its features): the harbour village, the dragon island
(church, volcano, waterfall), the castle, the fog valley's forest, the siege field, the docks with the frigate, the
great forest and the sea colossus. Signposts, roads and waystones join them ([places and zones](places-and-zones.md)).
This page covers the built places; the village's and the forest's life are in [people-and-ai.md](../people-and-ai.md),
the frigate in [vehicles.md](../vehicles.md), the forest floor in
[terrain and vegetation](terrain-and-vegetation.md#the-forest-floor).

## The land as a heightmap

The land's ground beyond a place's voxels is a file (FEAT-205 (c), WP-LANDDATA): the dragon isle's heights above the
sea every 0.5 m over x −136…364, z −138…298 (1001 × 873 points; public/library/lands/dragonIsle.land.json, its
heights in dragonIsle.heights.bin: whole centimetres as differences, deflated, 378 kB), read at start by
`src/files/landMaps.js` (`landMap('dragonIsle')` → `height(x, z)`, bilinear between the points, −90 m outside).
Three things sample it, none the height function any more:

- **the sea** round the places (world/gen/terrain/archipelago.js, `spec.lands`): the ocean floor and the land drawn round the
  place you are in;
- **the frigate's bed** off her place's grid (vehicles/ship/frigateWorld.js `landOf`, `landBed`, `landRock`: her
  prop's `land` names the map);
- **the voyages' depths** (world/transport/sea/voyages.js `sceneVoyages`: the scene's `voyageLand`).

The places' own voxels are still laid from the height function (tools/authoring/lands/dragonIsle.js `fantasyLand`, the island's
`land`): the map is that function's ground sampled, made by `node tools/authoring/landMaps.mjs` (its box, cell, floor
and step in tools/authoring/landMaps.json; `--check` says whether the files are as the function makes them). Run it
after changing the land's function. On smooth ground the map is within a few millimetres of the function (99 % of
points within 4 cm); at an upright face (the quay's wall, the castle's ditch, the sawpit) it leans over half a metre.
A land with no map yet is drawn by its function (the Port city's coast, `LANDS.portCoast`: FEAT-269).

## The temple

models/temple.js, scene `temple`: an object of objects ([models](models.md#objects-of-objects)). The temple's shell
(podium, walls, doors, columns, roof, altar) is its own model; what is in it are existing objects, as its children
(`templeObject(params, at)`): candles on the altar and in the wall niches (library/models/candle.json), candelabras either side
of the altar and down the nave (library/models/candelabra.json), braziers inside the great door (models/brazier.js: its shape
the file props/lights/bronze-brazier, its legs and bowl laid for its height and radius, its fire at the file's heater
point), spider webs in the corners and across the back openings (library/models/spiderWeb.json). Any of them can be moved,
removed or changed in the editor like any other object.

## The sea colossus

Off the great forest's west coast, where the open sea is to the west and the swell rolls in from it (the world's wind
blows towards +x), a headland runs out from the coast (tools/authoring/lands/dragonIsle.js `colossusGround`): a low point with a
beach at its tip, and from there a spur of the land under the sea, its back sinking from the beach to the bed round a
rock about 95 m out. On the rock the **colossus** (library/models/seaColossus.json): a hooded stone giant in a long robe, its
right arm raised with a torch whose bowl burns (a heater with its light: a beacon over the sea), its left hand on a
sword standing point down before it. The rock is weathered stone (a pale crust of barnacles round the waterline, weed
under it, dark where the waves wash); on it a dressed pedestal with a ledge round the giant's feet, a landing on the
landward side a quarter metre over the still sea and steps up from it. The giant is sandstone, weathered grey-green
and stained at its hem: it takes heat and soot, cracks and spalls, and pieces broken off it fall (only its lowest layer
is held). The rock and the pedestal stand in the sea: the waves break on them
([weather-sky-water.md](../weather/waves-and-spray.md#waves-breaking-on-what-stands-in-the-sea)).

The way out: a **waystone** on the beach (`waystone`, in library/models/seaColossus.json with `causeway`: a carved standing stone with a fire on it; where you come
ashore in the place, facing the giant), and from it the **causeway**, blocks of stone along the
spur to the landing, their tops a quarter metre under the still sea (every fourth one a quarter over it, dry), stone
posts along its seaward side. You wade it ankle deep; step off it and the water is two to seven metres deep (you
swim); the guards' path finding walks it (it wades water up to 0.6 m) and climbs the steps.

| | |
|---|---|
| Place | `colossus` (`?scenario=colossus`), signposts to and from the great forest's west edge |
| Box | origin −40, −6.35, 113 (world); 124 × 44 × 34 m; 0.5 m voxels (248 × 88 × 68 cells, ~77k solids) |
| The giant | centre at world x −24, z 130; its crown about 28 m and its torch about 33 m over the sea (41 m over the sea floor); facing the shore (+x) |
| The rock | radius about 9.5 m (footprint world x −33…−14, z 120…140; the landing on to x −10), its top 1–2.25 m over the sea; the pedestal radius 6.5 m, its ledge 3.25 m over the sea |
| The sea there | 7.5 m deep round the rock; the spur 0 m at the beach (x 70) sinking to 6–7 m at the rock, deeper either side |
| The causeway | world x −10.5 (the landing) to 70 (the beach) along z 130, 3 m wide, its top 0.25 m under the still sea |
| Its weather | the world's, the wind 9 m/s (a swell of about 2 m) |
| Cost | built in about 0.6 s, about 45 ms a step (node, CPU) |

The place's frame puts the sea's level half a voxel up (9.25 m over its floor), so that the causeway's top and the
landing are whole voxels; its objects' frame starts a voxel up from the place's floor, as every place's does (their
`sea` is 8.75 m). Its camera (`view.target`) frames the giant from the north-east, low over the sea.
Phase: [PLAN3 AS](../../plans/history/plan3-m-az.md#phase-as--the-sea-colossus-and-waves-breaking-with-spray).

## The docks and the shipyard

The frigate lies **alongside a stone quay** (public/library/models/docks.json, world/gen/port/docksLayout.js, world/gen/building/docksDesign.js, render/docks.js: its drawing the library parts buildings/parts/docks/docks-<key> and kit, FEAT-491;
`?scenario=frigate`), and behind the quay is a **shipyard** whose shipwrights mend a ship that comes in damaged
([vehicles: the shipyard](../vehicles/ship-crew-and-voyages.md#the-shipyard-a-damaged-ship-mended)).

**The ground** is the land's (tools/authoring/lands/dragonIsle.js `DOCKS`, in the height function `docksGround`): a level flat
51 × 15 m at 1.25 m over the sea (a whole voxel of the place's 0.25 m), built out over the shoal north of her berth with
upright sides: its south face (world z 86) is the berth's wall, in over 6 m of water, her starboard side 2.4 m off it
(her own boat is on her booms while she lies alongside; the brow serves her entry port). A **causeway** (level on top,
a bank down to the shoal either side) joins its east end to the village's shore, and the **road** (`DOCKS.road`, one of
the land's `ROADS`: gravel) runs from the west end of the village square down it, in at the yard's gate and west along
the quay. A signpost at either end (E) takes you between the village and the docks. The frigate's place
(`FRIGATE`: 53 × 15 × 31 m, origin [14, −2.85, 70]) holds them. The land's `paved` (a land may have one) says what the
ground is made of: the quay's fill (grey sand-and-gravel voxels: not rock to a ship's keel, so a ship that touches the
quay is not wrecked on it; the flagstones are drawn over them) on the apron, trodden earth in the yard; the **sawpit**
is a metre of the yard's ground left out.

**What stands on it** (one layout, `docksLayout()`, read by the voxels, the drawing and the yard's people; its frame:
x along the quay from its west end, z across it from the berth's face, y up from the sea):

| | |
|---|---|
| the quay | ashlar walls with a coping, a flagged apron, eight stone bollards with their rings, rope fenders down the face, boat steps at the west end (the yard's launch at their foot), lanterns on posts, sheers leaning out over the water with their tackle and windlass, a post crane with its jib and winch |
| the slip | ground ways running down into the water at the west end, keel blocks, and on them a **hull in frame**: keel and keelson, the curved stem, the sternpost and transom, seventeen frames of futtocks, ribbands, cross spalls, the first strakes of plank aft, shores under her bilges, scaffolding with a stage either side and a ladder, chips under her |
| the yard | the sawpit (lined with boards, a log on its sills, the kerf sawn part way, sawdust), stacks of plank on stickers, squared baulks and spars, the steam box on trestles with its brick furnace and boiler, two pitch pots on their fires, a rope walk (an open shed 23 m long: the strands on their bearers, the wheel, the top's sledge, a coil of new rope), a workshop (a bench along the back wall, tools on a rail, a grindstone) |
| beside them (objects of their own) | the harbour office (a village house) on the quay's east end, the yard's forge (the village's forge prop), casks, cases and sacks landed on the apron |

It is **drawn** as the village's props are (render/villageDrawing.js: PBR materials of the library, merged per
material, the repeated pieces instanced: coping stones, flagstones, bollards, fenders, keel blocks, planks, wall
boards): **28 draw calls, ~28 000 triangles** for all of it (built in ~0.1 s). Its **voxels** (hidden under the
drawing) are what you walk on and into and what burns: the brow, the hull's keel and frames, the timber stacks, the
workshop's walls and posts, the steam box, the bollards. The **brow** is a slab of voxels from the quay up onto her
rail at the entry port (7 m over the sea, 32°) and three steps down inboard to her gangway: a walker goes up it a voxel
at a time. What comes and goes with a ship is drawn by render/shipyardDrawing.js (the brow and her four hawsers to the
bollards while one lies alongside; a repair's stages, sheers and new mast; the hand cart; the launch): each a small
merged piece, ≤ 30 draw calls and < 6 000 triangles with all of them out.

**Where things are** (the place's frame, metres; `sim.world.shipyard.spots` gives them; the world's are these plus the
place's origin [14, −2.85, 70]):

| spot | place frame (x, y, z) | what |
|---|---|---|
| `captain` | 30.2, 7.0, 13.4 | her captain, standing on the quay at the foot of the brow with his papers, facing east (the way the road comes in) |
| `browFoot` / `browTop` | 29.0, 7.0, 12.2 / 23.5, 12.75, 19.3 | the brow: its foot on the quay, its head on her rail |
| `gate` | 51.7, 7.0, 9.9 | where the road from the village comes onto the quay |
| `master` / `guest` | 41.7, 7.0, 5.9 / 41.6, 7.0, 7.2 | the master shipwright before his workshop; where the captain stands to talk to him |
| `slip` | 15.1, 7.0, 5.7 | the hull on the stocks (its middle) |
| `berth` | 25.1, 5.75, 24.1 | the frigate's midships at the sea's level (her bow east) |
| `camera` → `cameraTarget` | 43.1, 8.7, 13.8 → 23.1, 14.75, 24.1 | a camera on the quay at eye height, east of the brow, looking west at her |

The quay's top is y 7.0 in the place's frame (the sea 5.75); west is −x, north −z. From `camera` you look west along the
quay: the brow and the captain in the foreground, her hull and rig to the left, the yard to the right, a sun setting in
the west ahead.

**Cost**: the place is 1.58 M cells with ~136 000 solid voxels (the quay's ground a half-metre shell; her hold's fill a
0.75 m shell, hollow within). A step of the place (`node scripts/bench.js frigate 50 40 0.2`, best of three on a loaded
machine): ~24 ms. Nearly all of the place sleeps (98 % of its blocks); what a step costs is the passes that look at
every solid and every air cell to find what is awake (sim/activity.js: ~12 ms of it) and the air's, structure's and
water's own passes: memory traffic, by the count of solids and cells. The bench puts a camera in the place, as the app
has (without one, a frigate cruising far off had her sails stepped as cloth). The yard's people cost 0.05–0.15 ms a
step ([vehicles](../vehicles/ship-crew-and-voyages.md#the-shipyard-a-damaged-ship-mended)).

**Getting under way from the quay** (src/vehicles/ship/frigateWorld.js): a ship alongside has an `F.anchorage` (the yard gives
it: 70 m off the berth, room to swing). The sailing master's turn round the bay first warps her off the quay sideways to
it, her heading kept (`F.demo.phase` 'warpOff'), lets go and makes sail from there, and comes to anchor there again;
warped home she is towed to the anchorage, her head brought to her berth's heading, and hauled in sideways
(`F.warpIn`), or straight in sideways when she is within 14 m and nearly on her heading.

**What comes and goes**: the brow's voxels are taken up when she leaves the quay and put back when she lies there
again; the hull on the stocks gets on over time (planked, launched down the ways, afloat, towed off; a new keel laid and
framed: its voxels and its drawing with it); an order brings a ship in to the quay by herself (`yard.bringIn`).
Tests: test/shipyard.test.js. Phase: [PLAN3 BL](../../plans/history/plan3-ba-bz.md#phase-bl--the-docks-and-the-shipyard).

## The castle: its court and its approach

The castle (library/models/castle.json; `?scenario=fantasy&zone=castle`, and the scenes `castleCourt`, `castleBridge`,
`castleFountain`, `castleAvenue`) stands **turned to face north** (the model has its gate to its own −x), its gate up
a **spur** of its hill that runs north to the coast (tools/authoring/lands/dragonIsle.js `CASTLE_APPROACH`, in the height function
`castleApproach`: level at the hilltop's height near the castle, falling gently to its north end, its sides steep).
Its place (`CASTLE`) is 32 × 23 × 47 m; the hill's top r 16.5; the castle 26 m across its frame, its foundations 6 m
(its corners stand off the hilltop). The road from the village goes round the hill's west flank, onto the spur's
north end and up it.

**The approach**: the road runs up the spur between **eight Japanese cherries in bloom** (`CHERRY_AVENUE`; the tree
kind `sakura`, held in bloom: below) to a **ditch** cut across the spur in front of the gate (the ground's own, 3.4 m
deep, `CASTLE_APPROACH.ditch`; its faces lined with coursed masonry), and over it the **drawbridge** (5 m of oak deck
hinged at the gatehouse's sill), raised and let down on two chains by a **windlass** in the gate passage.

**The court** (library/models/castleCourt.json, in the castle's frame, placed with it): at the courtyard's middle a **pond** (a
basin lined with stone, so nothing seeps into the hill; a kerb of curved coping with a rounded nosing; flagstones round
it), full of the simulation's water; beside it a carved **fountain wall** (a moulded plinth, coursed ashlar, pilasters,
a cornice and a gabled coping, a scallop-shell niche and two rosettes) with three **lion heads** jetting arcs of water
into it; and by it the **ancient oak** (the kind `ancientOak`: below), its hollow towards the water.

| | |
|---|---|
| the pond's water (sim/castleCourt.js) | voxel water: it ripples (sim/wading.js rings where the jets come down), puts fires out, the hose fills it. The jets: each spout pours its rate on a ballistic arc (`jetPath`), its pump drawing the same from the pond, the water in the air for its flight. The level is kept without a voxel appearing or going (the surface stays flat: the inland water renderer draws whole voxels): what comes in or goes out moves the mass of the top layer, levelled across it at once. A **spring** behind the wall tops up what the pond loses (a fire boiling it); its **weir** takes what rain and the hose add (and run-off voxels standing on it). `pondBudget` accounts for every kg: the pond, in flight, soaked into its lining, in from the spring, out over the weir |
| the drawbridge (sim/castleCourt.js) | down, its deck is **voxels in the grid** (a door, `drawbridge deck`, locked to all but its windlass: you walk and drive on it, it chars and burns); up, it stands **across the gate's mouth** (the door `drawbridge raised`: it shuts the way as a door shut does); moving (`RAISE_T` 9 s), it is a **walk body turning on its hinge** (sim/walkBodies.js, its rotation `R`, as the frigate's decks are): you stand on it, it lifts you, it stops you. Raised and lowered by **E at the windlass** (player/walk.js), a story's edge (`action: { drawbridge: 'up' / 'down' / 'toggle' }`, story/runner.js; its event `drawbridge` to wait for), the director (`fire.view.cinema.drawbridge(up)`), and the **guards on an alarm** (an alarm sounding or a guard's shout within 60 m, a fit guard within 45 m of the windlass: after 3 s, up it goes). Burnt through (its deck's voxels mostly gone), it is gone. Its log and `w.events` ('raising:hand', 'up', 'alarm:guards', 'burnt'); the windlass's pawl, the chains and the hinge's creak, the thud at the top or down (audio/sound.js `drawbridge`) |
| the drawing (render/castleCourt.js) | the masonry and carving modelled over their voxels and tied to them (render/villageDrawing.js: they char, soot and go as they do): the coping, the pond's lining and floor seen through the water, the flags, the fountain wall, its lion heads (a rayed mane, brow, eyes, muzzle, the open mouth and a verdigris bronze pipe), the ditch's revetments, the windlass's frames. Over them: the jets (a stream along each arc, spray shed from it, the splash and a churned patch where it lands), lily pads and two water lilies; the drawbridge turned on its hinge (planks on stringers, edge timbers, iron straps and nails, the end beam's eye plates, the hinge knuckles; charred as its voxels char), its chains from the eye plates up into the gatehouse (wound in as it rises, slack resting), the windlass's wheel turning; the oak's hollow. The fountain is heard near it (a patter over a burble, audio/sound.js) |

### The trees of the court

models/tree.js, sim/treeKinds.js, render/trees.js, sim/foliage.js:

- `ancientOak` (a form of its own): a massive short bole (radius ~1 m, leaning and twisting), flared into seven roots
  running out over the ground and into it, **hollow** (a cavity up its heart, open on one side, its floor punk: the dry
  rotten heartwood where a fire in an old oak starts, and where it is lit), huge limbs reaching out low and wide from
  the top of the bole (kinked and twisting, the lowest sagging), two leaders, a dead stag's-head limb over the crown,
  every limb branching twice into heavy leaf clusters. Oak wood: it burns where it stands. Drawn as an oak (the bark
  material `bark` by name; moss up its foot); its hollow by render/castleCourt.js (`t.hollow`). Close up it gets the
  [tree detail](terrain-and-vegetation.md#trees-close-up).
- `sakura` (Japanese cherry): a short dark trunk, limbs spreading into a flat-topped vase; drawn as its own family
  (`render: 'sakura'`): darker, redder bark, its cards **cherry blossom** (five-petalled flowers notched at the tip,
  darker eyes and stamens, young leaves among them). Its calendar (sim/foliage.js `PHENOLOGY.sakura`): in flower before
  it leafs. The tree's `bloom` (0..1; −1 by the calendar) **holds it in bloom** whatever the date (`heldBloom`): its
  petals already lying round it when the world starts, and drifting down from it all the time (more in a gust), lying
  on the grass and the road, whirled up again by the wind (the litter). The avenue's are held in bloom.

Tests: test/castleCourt.test.js (the pond's level and budget, the weir, the spring; the bridge by hand, story, director
and guards, burnt; the oak's form, the cherry held in bloom; the castle in the Fantasy world; no NaN).
Phase: [PLAN3 BR](../../plans/history/plan3-ba-bz.md#phase-br--the-castles-court-and-its-approach).

## The great hall and the king's feast

Along the inside of the castle's back wall, from the gatehouse to the keep, stands the **great hall**
(public/library/models/greatHall.json, in the castle's frame; on its own in `?scenario=feast`, a quick scene of just the hall).

| | |
|---|---|
| the hall | 11.4 × 7.6 m inside, stone walls 6 m to the wall plate, a steep shingled roof; tall lancets in its front wall and through the curtain wall behind (leaded glass, the night beyond), a door to the courtyard by the dais end; a **great fireplace** in its west end (a chimney breast, the hearth, its flue up through the roof: the woodpile in it is lit, its smoke goes up the flue); a raised **dais** at the east end with the **high table** (a white cloth) and the **throne** under a cloth of estate and its canopy; two **long tables** down the hall with a bench each (the guests on the wall's side, facing the open floor where the jester plays); **tapestries** (fabric voxels: they burn) and **banners** from the purlins |
| its light | two iron **chandeliers** of eight candles, candles in candlesticks on every table, four **torches** in sconces: the fire simulation's candles and torches (heaters with their light: drawn by render/torches.js, the nearest lighting the hall), the fire in the hearth |
| drawn (render/greatHall.js) | ashlar wall faces round the openings, a string course and a plinth, a flagged floor; the **hammer-beam roof** (principals, hammer beams on stone corbels with curved braces, hammer posts, arch braces to the collars, purlins, the ridge, rafters and boards); the fireplace's hooded chimney piece, fire-back and firedogs; the tables on trestles, benches, the dais's boards, the throne (a tall carved back with a gable, gilded finials, a crimson cushion); woven tapestries (a millefleur field with a stag and hounds, a lion on a shield, a border of leaves); the feast on the tables (roasts, fowl, pies, bread, goblets). The furniture and the tapestries are tied to their voxels: they char as those char, glow burning, and are gone once burnt |

**The feast** (sim/feast.js): it starts **at dusk** (the sky's clock from 18:30 to 01:30), by a story's edge
(`action: { feast: 'start' | 'stop' }`; its events `feast`, `jesterAct`, `fireBreath` to wait for) or
`setFeast(w, 'start')`. The hall fills with people of the world (civilians, their AI held off: `actTask 'feast'`):
**the king** on his throne (`royal`: a long robe, an ermine mantle, a gold chain, a crown over a velvet cap), four
**nobles** at the high table, lords, ladies and **knights** down the benches (`gentleman`, `period`, `knight` outfits;
plain data, `FEAST_DRESS`), two **servants** carrying dishes and jugs from the door down the aisle to each guest in turn
and pouring, two **minstrels** by the fireplace (a lute, a tabor). The guests eat, drink and talk (the voyages' tavern
clips), clap and laugh after each of the jester's acts, and flinch from a great flame near them (`applaudSit`,
`laughSit`, `flinchSit`, the king's `kingSit`; `carryDish`, `pourWine`, `playLute`, `playDrum`: operator/rig.js).

**The jester's fire show** (`JESTER_ACTS`, looped, 34 s): a bow; **juggling** three lit torches (a cascade: each torch
a small real flame, a heater of the fire simulation that moves with it on its arc); **fire breathing** twice (a jet of
real flame, 120 kW, 2.4 m up and out from his mouth: it heats the air, and what burns within it catches: a tapestry too
near is set alight); spinning **fire poi** (two flaming heads on their chains, each a heater); a bow. His clips:
`juggle`, `fireBreath`, `poi`, `jesterBow`; his `jester` outfit: motley halved in two colours, a three-pointed cap with
bells, a dagged collar, pointed belled shoes. Drawn: the torches, the poi's chains and heads, the breath's billowing
flame, a warm light on him. Heard (audio/sound.js): the hall's chatter, the minstrels' tune, the applause, the breath's
roar.

**Camera spots** (`?scenario=feast&cam=…&look=…`, the hall's frame; the scene file has them as cameras): the hall from
the fireplace end (4.5, 3.2, 6.6 → 13, 1.6, 6.6), the jester (9.6, 1.9, 8.9 → 6.9, 1.6, 6.6), the king (9.4, 2.0, 6.6 →
13.4, 1.8, 6.6), the fireplace (7.5, 2.2, 8.4 → 2.4, 1.2, 6.6), the roof (8.5, 1.8, 5.2 → 8, 7.5, 6.6).

Tests: test/feast.test.js (the hall in the castle; the feast at dusk; a story starts and stops it; the torches carry
real fire; the breath lights a tapestry within reach; flinches; no NaN).
Phase: [PLAN3 BT](../../plans/history/plan3-ba-bz.md#phase-bt--the-kings-feast-and-the-jesters-fire-show).

## Limits

- **Read from their files**: the colossus, causeway and waystone, the castle, its court, the crypt chapel and the
  catapult's frame lay their voxels from library files made from their old builders (models/primFile.js `primModel`:
  [models from their files](models.md#models-from-their-files-primmodel)). Only the parameter sets the scenes use
  (and the defaults) have files: another set that shapes one (a castle's hoarding of another length, say) lays nothing till
  `node tools/authoring/primFiles.mjs <model>` makes it (the editor shows it: *Its file* in the object's Parameters).
- **Model files** (WP-MODELFILES, 2026-12-30): the catacombs, the catapult (its crew, brazier and the record sim/catapult.js
  works it by) and the church (its crypt's stairs, torches and drawing) have no code of their own: their parameters and
  behaviour hooks are public/library/models/<model>.json ([model files](models.md#model-files-the-definition-is-a-file-too)).
- **The sea colossus**: its figure is a smooth mesh over its hidden voxels: soot, heat and spalling on it do not show
  (its voxels still take them).
- **The docks and the shipyard**: the quay was seen in the browser once (at sunset: her hull alongside, the brow, the
  captain, the crane, casks and cases), but the yard at work, a repair and the hull on the stocks getting on never (node
  tests only); the shipwrights and the captain give way to each other and to you but are the yard's own figures on its
  ways (not the voxel walkers, not hurt by fire or shot); a repair puts her voxels back, but a part of her hull's
  drawing gone with them is not drawn again; you hear the captain's talk with the master in the dialogue box but cannot
  answer; one ship in hand at a time; only frigates; the far stand-in shows the apron and the coats as colours only;
  from the village the docks are the frigate's place's stand-in (a place draws its own scenery); the place costs
  ~24 ms a step in node (the passes over every air cell of its 1.58 M cells).
- **The castle's court and approach**: not yet seen in the browser (every drawn piece is built and stepped only in
  node). The castle's walls, towers and keep are drawn as the smooth voxel surface, not modelled masonry like the
  court's pond, fountain wall and ditch. On an alarm the guard who raises the drawbridge is not seen walking to the
  windlass (a fit guard within 45 m is enough). The pond's level is kept by moving its top layer's mass: a bucket or a
  fire does not show as a lower level. The bridge and the portcullis are worked apart; cars only drive on the bridge
  when it is fully down (moving, it is a walk body only).
- **The king's feast**: not yet tuned in the browser (the clips, the shots, the hall's light). The servants walk
  straight lines through the hall (not the voxels' paths); a servant's dish and jug, the minstrels' lute and tabor and
  the jester's torches are drawn at the figure, not held in its hands. The guests stay seated through a fire in the hall
  (they flinch, they do not flee). The king's and the knights' dress is plain data (`FEAST_DRESS`), to be unified with
  the king on his war elephant and its knights.
