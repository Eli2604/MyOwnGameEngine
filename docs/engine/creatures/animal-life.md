# Animal life

What runs over and through all the animals: the insects (bees, flies, ants and beetles), each creature's day, year and
moods (sleep, seasons, young, wolves and pets, ears and tails), and the birds' feathers. The animals themselves are in
[land-animals.md](land-animals.md); the phoenix in [dragon-and-phoenix.md](dragon-and-phoenix.md).

## Bees and flies

sim/insects.js, stepped after the animals (sim/simulation.js `stepInsects`).

- **Bees**: a colony at each entrance of a hive (library/models/villageProp.json `kind: 'hive'`: one to three skeps on a bench,
  entrances to its +z), or without one a bumblebee nest by each of the three biggest patches of flowers. Up to 40
  foragers a skep go out one after another to the flowers within 40 m (`world.flowers`, planted beds and wildflowers,
  on a 4 m grid; a burnt or badly wilted one passed over), feed on each for 1.5–5 s, move to a flower near it, and
  after 3–8 fly home and in (`w.insects.visits`, `homecomings`).
- **The day** (`insectWeather(sim, p)`): the share out is the season's (spring 0.8, summer 1, autumn 0.3, winter 0;
  `seasonOf` from the weather's season or its day and latitude) × the warmth (none under 10 °C, all from 16 °C) × dry
  (none from 0.4 mm/h) × calm (sim/wind.js `windAt` at the colony: all under 4.5 m/s, none from 8) × the sun
  (sim/clock.js `timeOf`: none under the horizon, all from 12° up). Those out when it turns fly home.
- **Flies**: round cattle (12), horses (9), sheep, deer and boar (fewer), a dung heap (`kind: 'dung'`, 26 × its size)
  and the dead (an animal, a dog or a man: 12–16, coming in over the first 90 s; `animal` objects take `dead: true`
  for a carcass). × the season and the warmth (none in winter or under 6 °C) × the heat (up to 1.9 at 32 °C). At
  night, in rain or a strong wind most sit on what they are round. Each darts from one point round the body to the
  next (the body's ellipsoid along its heading) and lands on it now and then.
- **Reacting**: a cow or a horse with flies on her hindquarters swats with her tail every 1.6–4 s (`a.swat`;
  `a.tailSwish` is the tail's swing, drawn by render/beasts.js): those at the rear scatter, one in eight killed. A man
  (or you) walking through scatters the flies round a host and lifts the bees off the flowers at his feet. A loud noise
  (`w.noises`: a shot, a blast) scatters every fly within 25–40 m, sends the bees home and rouses a hive near it.
  Lingering within 2 m of a hive's entrance (faster for haste, more within a metre) rouses it too: up to six guards fly
  at the nearest man's head and sting (a `sting` event; you: `w.playerHits` weapon `sting`, sim/wounds.js 0.02; an
  agent: 0.5 health and a 0.3 s flinch); a bee that stings dies.
- **Ants and beetles on the bark** (sim/treeDetail.js): wood ants run a tree's trail (`treeGrowth(t).trail`: from a
  nest in the ground by its foot, over the litter and up the bark towards the crown) up and down in two lanes at
  ~3.5 cm/s, each stopping now and then; beetles wander slowly on the bark of a tree or a piece of dead wood
  (`w.insects.ants`; a beetle has `beetle: 1`). Only on the trees and dead wood near the eye (render/quality.js
  `TIER_SECTIONS.treeDetail`: within twice `antNear`, the nearest `trees`, `ants` at most on a trail: 90 / 64 / 40 /
  16 / 0), by the day (sim/insects.js `antWeather`: summer 1, spring 0.7, autumn 0.55, winter 0; none under 7 °C, few
  in rain, a quarter at night); a felled or burnt tree has none. Drawn whole within `antNear` m (9 / 7 / 5 / 3), laid on
  the bark along their way, never under ~3 px.
- **Shapes**: one file, `public/library/objects/creatures/animals/insects/figure.glb`: a geometry a kind (honeybee,
  house fly, wood ant, ground beetle, coloured by vertex) and the wing; render/insects.js instances them once it is read
  (the scene waits: `filesReady`).
- **Drawn** (render/insects.js, by the tier: render/quality.js `TIER_SECTIONS.insects`): within `near` m whole (a
  honeybee's banded abdomen and furry thorax, a bumblebee bigger and darker, a fly's grey thorax and red eyes), wings
  beating (a new place each frame: the blur) or folded over the back when it sits; within `mid` a speck (one draw of
  points, 1–3 px); past it to `far` every `shimmer`-th one faint. Three draws at most, each culled by `cullDynamic`.
- **Heard** (audio/insectSounds.js through SoundScape `place`): a bee going by (~230 Hz; a bumblebee ~150), a hive's
  hum (higher and louder roused), the flies' whine by how many fly, a sting's zip: `insectBuzz` events four times a
  second for the nearest only (a bee within 5 m, a hive 14, flies 9).
- **Budgets**: bees / flies at once 360/480, 240/320, 140/200, 70/100, 30/45 (ultra … lowest), to the colonies and
  hosts nearest the eye first; past `sim` m (120 … 30) none out; at most `hz` steps a second (30 … 10), a long step cut
  in tenths. `w.insectCost` `{ last, mean, max }` ms.

**Use:** `?scenario=beeMeadow` (*Bee meadow*: three straw skeps, a flower meadow, cattle, horses, a dung heap, a dead
sheep); `?project=oldWood` for the ants and beetles. Props: a village prop of `kind: 'hive'` or `'dung'`; an animal with
`dead: true`.
**Files:** `sim/insects.js`, `sim/treeDetail.js`, `render/insects.js`, `audio/insectSounds.js`,
`library/models/villageProp.json`, `render/quality.js` (`insects`, `treeDetail`); tests: test/insects.test.js (the props; the
season and the day's shares; bees out, on their flowers and home; none in winter, rain or at night, rain sending them
home; bumblebees without a hive; flies on the dung, a cow and the dead, more in the heat, sitting in the rain; the swat;
a man through them, a shot, the guards' stings; the tiers' budgets and the step's cost).
History: [PLAN3 phase FC](../../plans/history/plan3-fa-fn.md#phase-fc--insects-bees-from-the-hive-to-the-flowers-flies-round-the-herds-the-dung-and-the-dead),
[PLAN3 phase FJ](../../plans/history/plan3-fa-fn.md#phase-fj--trees-in-detail-close-up-each-kinds-bark-moss-fungi-ivy-ants)

## The animals' days, years and moods

One module, `sim/animalLife.js`, stepped before the dogs and the animals (sim/simulation.js), answers for every
creature of `w.animals` and `w.dogs`: is it my time to sleep, graze, hunt or sing; what season is it for me; how do I
feel. It asks the one clock (sim/clock.js `timeOf`) and the one season (sim/insects.js `seasonOf`).

- **The day**: `dayParts(timeOf(sim))` gives dawn, day, dusk and night as weights 0..1 by the sun's height (twilight
  from about 13° below the horizon to 10° above it, morning or evening by the hour). `RHYTHMS[key]` (by species, or
  `wolf` / `dog` for a breed) gives how active the species is in each part; `activityOf(R, P)` combines them. Under its
  rhythm's `sleep` threshold (± its own share, by its seed) a creature sleeps (`c.asleep`): sim/animals.js lies it down
  (`SLEEP_ANIM`: a bird on its perch, a snake coiled), its senses dulled. A man within 0.4 × its alert distance, a loud
  noise, a fire, a wound, its herd's alarm or a hunting wolf wakes it (`wake`), and it stays up for `WAKE_STAY` (60 s).
  With the clock **fixed**, only the deepest sleep is kept (activity under `DEEP_SLEEP`, 0.15), so a scene set at 10 am
  stays awake. A weather with no time of day keeps every creature awake. `songRate` gives the dawn chorus
  (sim/forestLife.js: songbirds sing three times as often at dawn and not at all at night).
- **The year**: `yearOf(sim)` returns `{ day, season, coat, moult }`. `coat` runs from 0 (summer) to 1 (full winter
  coat); the south is shifted half a year. Each species' windows are days of the year, wrapping over the new year
  (`inWindow`):
  - `rut` (sim/herds.js: a stag roars far more often, a `wildCall` `'roar'` event);
  - `young` (while the clock runs through it, half the females of a herd or of the rabbits have one young each a year,
    pushed into `w.animals` and into the herd, `a.young` and `a.mother`; the young keeps to its mother and grows over
    its first year);
  - `hibernate` and `away` (`c.dormant`: not drawn and not thinking; adders, grass snakes and bats hibernate, swallows
    migrate; `bear` and `hedgehog` have rows in the table but no species yet);
  - `roost` (a bat in its roost by day);
  - `winterGround`: in winter the herd's home is the lowest ground round its range (`homeOf`, found once per herd).
- **Winter coats**: `w.coatSeason` is drawn on every coat through `CREATURE_WX.z` (render/furShade.js `setCoatSeason`,
  set by the view each frame): fur longer and duller (the beasts' shells, the dogs' and animals' merged fur in
  render/furGroom.js); not on the lowest tier.
- **Wolves** (`wildDogStep`; a dog with `start: 'wild'`, grouped by its `pack` param, sim/animalLife.js `packOf`): they
  lie up round their den by day. At dusk and through the night the leader starts a howl the pack joins, a beat apart
  (`wildCall` `'howl'`, 100 dB, heard by every creature's ears). They roam the range at a trot in file behind the
  leader and hunt the nearest hoofed beast within 1.6 × 70 m, galloping it down from 30 m; a bite held for 5 s brings it
  down. Herds flee a hunting wolf (`wildThreat`, in sim/herds.js). Wolves keep away from any man within 28 m. A man riding one of the herd's own kind (a knight on his horse past the horses) is let come near: he is fled only within
  the species' `riderFleeAt` (horse 4 m, src/files/rules/species.json), where any other man is fled at `fleeAt`.
- **Pets** (`petDogStep`; `start: 'pet'`): a pet wanders its yard (`range`), sleeps by its rhythm, comes to you
  wagging, barks at a stranger it senses, and goes for a cat it sees, barking, for up to 10 s (then leaves cats alone
  for 30 s). A cat with an awake dog within 3.5 m stands at bay (`catAtBay`: side-on, arched, `'snarl'`, hissing). A
  bang over 98 dB at its ears sends the pet cowering in its corner.
- **Moods** (`stepMoods`, `moodStep`; dogs, wolves, cats and their kin, the fox, within `MOOD_NEAR` 60 m of an eye):
  each new noise of `w.noises` is levelled at the creature's ears (`levelAt`: its dB less 20 log10 of the distance).
  The loudest of the last moments, if over 20 dB, is kept (`mood.heard`); one over 98 dB is a fright. Its state gives
  fear, anger, joy, alertness and rest (eased in at about 5 a second), and from those come the ears (`earYaw` towards
  the sound, `prick`, `flat`, `droop`), the tail (`wag`, `tuck`, `lash`, `high`; `mood.tail` names the strongest),
  `hackles`, `arch` (a cat at bay), `snarl` (the lips) and `eyes` (0 shut .. 1 wide).
- **Drawn** by distance and tier (render/quality.js `TIER_SECTIONS.animalLife`: `mood`, `twitch`, `hackles`, `face` in
  metres, `coat`; e.g. medium 40 / 10 / 20 / 8). render/dogs.js `poseDogMood` turns the ears (pivoting at their base; a
  pricked ear a flattened cone), turns the head to the sound, sets the tail by mood, draws the teeth the lips draw back
  from, scales the eyes, and raises the fur along the neck, back and tail (`setFurMood` → the merged fur's `uFurMood`,
  render/furGroom.js). render/animals.js `poseCatMood` does the same for a cat: ears flattened out to the sides, a
  lashing tail, the arched back (loins raised, legs stiff, side-on), the tail arched up and bushed (`uFurMood.y`), the
  pupils wide in fear. The asleep lie with the head down and the eyes shut. A wolf's `howl` is a pose of its own.
- **Heard** (audio/forestSounds.js `wildCall`): a howl (a long gliding note, rising, held with a waver, falling; each
  wolf at its own pitch), a tawny owl's hoot, a stag's roar.
- **Species for the night and the year** (public/library/models/animal.json; drawn by the bird builds of render/animals.js): `owl`
  (tawny), `bat` (noctule), `swallow`.

**Use:** `?project=wolfValley` (the clock at 120×, late September at dusk), `?project=petYard`. A Dog object's
`start` (`'wild'` with a `pack` name, `'pet'` with a `range`); the scene's weather clock and season drive the rest.
**Files:** `sim/animalLife.js`, `sim/clock.js`, `sim/insects.js` (`seasonOf`), `sim/herds.js`, `sim/animals.js`,
`render/dogs.js`, `render/animals.js`, `render/furShade.js`, `render/furGroom.js`, `audio/forestSounds.js`.
History: [PLAN3 phase FE](../../plans/history/plan3-fa-fn.md#phase-fe--the-animals-days-years-and-moods)

## Feathers

A bird's face close up (its eyes' iris under a cornea, its round pupils by the light, its eye ring, its nictitating
membrane, its beak's nares and cere, a bird of prey's brow ridge: WP-ANIMALHEADS3) is the creatures' one face code's:
[the last families' faces](land-animals.md#the-last-families-faces-wp-animalheads3).

The birds of render/animals.js (songbirds, the starling, crows, gulls, pigeons, the buzzard and the golden eagle, the
tawny owl, the swallow, chickens) wear their feathers by one ladder a bird, render/feathers.js, over the bird's own build
(its bones: shoulders, hands, tail, body). Nothing is a system of its own: the tiers are one table (render/quality.js
`TIER_SECTIONS.feathers`), the weather is the shared one on the creature (`a.wx`, sim/bodyWeather.js), the wind is
sim/wind.js `windAt`, the cold `chillOf`, culling render/culling.js `cullDynamic`. The feathers are modelled and shaded
as the fur is (render/furShade.js, render/furGroom.js).

### The ladder

`featherRung(d, L, T)`, by the distance × √ the bird's length (a songbird's cards start nearer than an eagle's):

- **Close**, within `cards` m (34 / 24 / 15 / 8 / 0 for a 1 m bird, ultra … lowest), the nearest `birds`
  (24 / 12 / 6 / 2 / 0: `pickCardBirds`) get **feather cards**.
- **Mid**, within `shade` m (110 / 80 / 50 / 25 / 0): the wing's panel and the body keep their painted feathers
  (render/animals.js `featherMaterial`) with the bird's state on them (`uFx`: wet darker and glossy with clumped
  streaks, fluffed softer, ruffled mottled).
- **Far**: `animalLod` (no eyes or toes, no shadow).

### The cards

`featherLayout`, `FeatherRenderer`:

- **Wings**: the primaries (10; 9 on the small birds) fanned from the wrist to the tip, the outer ones emarginated (an
  eagle's and a buzzard's fingers), the primary coverts; the secondaries (9–14) along the arm and a row of greater
  coverts over their roots; the tertials at the shoulder. With the tier's `head` (`featherLayout(…, extra)`): the
  median and lesser coverts in rows over the arm's leading part, the marginal coverts along the hand, the underwing's
  coverts (face down, their own colour `underC`; tucked away folded), the head's small feathers (none over the eyes or
  the beak's root; a great tit's white cheeks and black cap, a robin's orange face) and the neck's two rings. The panel
  under them is shaded by feather. **The neck's rings** (WP-FEATHERS2, `neckFeather`, `neckOf`): the rings' top
  feathers used to be rooted inside the head's egg and, flared up and back, stood out through the back of the crown;
  now none is rooted inside the head (its root moved back along its way to just outside the egg, under the crown's rear
  row, shortened by as much; none where under half is left: an owl's big head has fewer), and each is laid down the
  neck to the body's shoulder (its way `dir0`, to the body's surface ~0.8 × its length behind the ring), never rising.
- **Tail**: 12–14 feathers fanned by its spread (`tail.scale.x`: wide as it lands or soars); a swallow's fork and a
  cock's sickles (`B.fork`).
- **Body**: contour feathers in overlapping rows over the egg of the body (`contour`: 1 / 1 / 0.6 / 0.3 of them by the
  tier) and the down under them, shown where they lift.
- **Each its own** (WP-FEATHERS2, `jitterCards`; sim/featherCoat.js `featherJitter`; ranges in
  `src/files/rules/coats.json` `feathers.jitter` by the card's key, `cardKey`: its tract, or tertials, small, under,
  head, neck, down): each feather's lift (0..its range: up only), yaw, length (its width half as much) and shade (± of
  its colours) by the bird's seed and its place, so the rows of coverts and of the body no longer line up as planks or
  shingles; and each vane's normal tilted ± `tilt` rad by its seed (the shader's), so no two catch the light alike.
- **Motion**: each card hangs on its bone, so the flight feathers spread and fold with the wingbeat (the arm's and
  hand's own scale on the upstroke); folded they turn to lie stacked along the wing as it lies along the back. A card's
  matrix in its bone's frame is kept while the fold, spread, scales and state stay (in 1/40 steps): a frame is one
  product a card. The wing's panel gives up its flight feathers and the tail to the cards (`uFx.x`) and keeps its lesser
  coverts.
- **Shape by kind** (`featherCut`, in the fragment; the shadow's too): a rachis (paler, stout on a flight feather,
  narrowing to the tip) with barbs along both vanes as strands slanting tipward at ~45°, hooked into a closed vane; a
  flight feather's narrow leading vane, an outer primary's emargination (the vane stepped in at half its length), the
  trailing vane notched on the outermost; tail feathers long with near-even vanes; coverts rounded and never wider than
  0.6 of their length; contour feathers broad and rounded, a contour feather's root loose down (plumulaceous); the down
  all loose curling strands. The card is arched across (a contour feather cupped most) and bent down along, its normal
  with it. Markings: the tip, bars, a pale fringe or a spot.
- **Wear**: the vane **splits** between two barbs (a V from inside out to the edge) here and there, more where ruffled
  and after a hit (`featherStep`'s `split`: +0.8 a hit, +0.12 a hard landing, zipped up again over ~25 s, ~2.5 s while
  it preens); the edge **frayed** barb by barb; **wet** barbs stick into clumps a few to a vane (seen at any range) and
  the vane opens between them. Barbs drawn by their size on screen (`fwidth`) and only on the nearest birds
  (`barbDetail`: the nearest `near` card birds within `barbs` m × √ its length, faded over the last 30 %); farther,
  faint streaks.
- **Shells** (the fur's way, render/furGroom.js): on those nearest birds the body, head and neck feathers and the down
  are drawn again `shells` times, each lifted along its normal (to 1.2 % of the bird's length), only the barbs' strands
  and fewer the higher: the plumage has depth at its edges.
- **Light**: the fur's anisotropic highlight along each barb (two lobes) and its scatter (`FUR_FRAG_LIGHT`), its wet and
  snow (`FUR_FRAG_COLOUR`: snow on the backs from `CREATURE_WX.y`); **light through the vane** (the sun behind: a wing
  glows against the sky; a flight feather most, the down least; dark melanin-laden feathers far less; the rachis none);
  **structural colour** (`iri`, `hue`: a thin film's colour by the viewing angle; `plumageOf` `iri`, `iriHue`,
  `neckIri`, `neckHue`, `tailIri`): a starling all over with a green neck, a crow's blue, a swallow's steel blue, a
  pigeon's neck, a cock's sickles. Where on the bird a film shows and how strong are in `coats.json`
  `feathers.iridescence` (WP-FEATHERS2): `where` × by the card's key (most on the head, the neck, the back and the
  coverts, less on the flight feathers, 0.3 under the wing, none on the down); `spec` and `base` the sun's highlight
  and broad sheen (FQ's 0.22 and 0.05, the highlight a little more), `sky` the film in the sky's and the ambient's light
  (`irradiance`: at dusk and in the shade, where the sun's alone showed none, the aviary's dusk), `darken` how much the
  pigment gives way to it (`uFeatherIri`). A small bird (< 0.32 m) a faint rim of the sky's light, so it reads against grass.
- **Shadows**: on high and ultra (`shadows`) each feather casts its own (`customDepthMaterial`: the same shape, splits
  and clumps; the shells cast none).
- **Pools**: the card birds packed one after another (no empty slots drawn) in one instanced draw (24 triangles a card,
  ~150–250 a bird, double-sided) that casts the shadow; the shells in a second (`featherShells`: no shadow), drawn only
  while some bird has them (`featherCap`: `birds` × 400 cards, `near` × `shells` × 220 shells).

render/quality.js `feathers`: `head` true / true / true / false / false, `barbs` 14 / 9 / 5 / 0 / 0 m, `near`
4 / 3 / 1 / 0 / 0, `shells` 2 / 2 / 1 / 0 / 0, `shadows` on ultra and high (with `cards`, `birds`, `shade`,
`contour` above).

### Tracts and occlusion

The plumage is laid by **tract** (FEAT-334, WP-COATS; src/sim/featherCoat.js, numbers in `src/files/rules/coats.json`
`feathers`): the back, the breast, the wing coverts, the primaries, the secondaries and the tail. Each tract's count,
length, width, colour and barring are in the bird's 📦 library entry (`featherTracts`; a coat of its own under
`byCoat`, the great tit's and chaffinch's, the rooster's), read with the coats (files/creatureCoats.js,
sim/groomPresets.js `featherTractsOf`); a bird without them keeps the default layout. `featherLayout` scales its rows
by the tracts' counts, tags each card with its tract (`tractOfCard`) and tints it by the tract's colour against the
default plumage.

- **Layers**: primaries and tail 0, secondaries, breast and the underwing's 1, coverts and tertials 2, the small coverts
  2.5, back, head and neck 3 (`layers`). A feather is lifted by its layer, and its **cover** is how much of it the
  layers above cover (`samples` along it, `reach`, `k`, at most `max`): the lower layers darker where covered (a
  folded primary under the tertials and the coverts most).
- **The wing's bones**: the flight feathers follow the arm and the hand as they fold (`armFold`, `handFold`), so the
  cover is worked out for the spread and the folded wing once a bird (`cardOcclusion`) and blended by the fold every
  frame into the card's `aMore.z`; the shells too.
- **The occlusion drawn** (WP-FEATHERS2, AAA-11's "no occlusion between the layers"; `feathers.ao`): FEAT-334 darkened
  each card evenly by its row's mean cover, which banded the body's rows and left the small coverts and the head bare.
  Now each card has (1) **an ambient by its depth in the stack** (sim/featherCoat.js `featherAmbient`: `perDepth` for
  each layer over its key's, the top's none, the down `down`; on the wing and the tail plus `tableK` × the fold's cover
  above; the body's back blended into its breast round the flank by its up, so no row and no line along the side is
  darker than another; at most `max`) and (2) **a contact shade at its root** (the shader's, `contactShade` in
  numbers): the part of each feather under the one in front (`contact.cover` of its length by its key: a body feather's
  0.55, a covert's 0.45, a primary's 0.3) darkened by `k`, the edge soft (`soft`) and scalloped by the round tips over
  it (`scallop`: covered further at its edges than its middle). So every feather's root lies in the shade of the one over
  it and its tip is lit: the plumage reads as layers of overlapping feathers, not cards. Packed in `aMore.z` (the
  cover × 100 whole, the ambient its fraction: `packOcclusion`).

### The state

`featherStep` (pure; `F.feather`; numbers in `FEATHER_FX`):

- **Ruffled** by the wind where it stands (lifting them on the ground, laid flat by the airflow in flight), kicked by
  force: a landing (air to ground), a hit (`a.hurtT`), a gust (the wind rising faster than 2.5 m/s a second), the shake;
  preening holds them ruffled. **The wind's way** (`wdx`, `wdz`, `windK`: the wind in the bird's own frame, eased): it
  lifts the body feathers it gets under (blowing from their tips to their roots: from behind), lays them flat from
  ahead and leans them over downwind; the down shows where it gets under them.
- **Wet** from the shared weather (`a.wx.wet`): darker, shining, the barbs stuck into strands (gaps cut between them),
  drooping.
- **Fluffed** in the cold (`chillOf` from ~6 °C warmer than a man feels it, less in flight), more asleep (`a.asleep`),
  sleeked at once when alarmed; the body rounder by it.

### Plumage

`plumageOf(species, coat, coat's colours, { male, winter })`, `cardColours`: by the coat (render/animals.js `COATS`)
and what the feathers wear on it: a crow's gloss, a gull's black wing tips with white spots, a pigeon's black bars, the
golden eagle's golden nape and pale fringes, the buzzard's and the owl's barred flight feathers, a robin's, a great
tit's (white wing bar and outer tail), a chaffinch's; by sex (`maleOf`: `a.male`, else by its seed): the hen chaffinch
dull olive and buff, a female swallow's shorter streamers, a cock's gold hackles and green-black sickles; the winter by
the season's coat (`CREATURE_WX.z` when it is built): a starling's white-spotted dress, a gull's streaked head.

### Poultry and perched birds

- **Poultry** (public/library/models/animal.json `chicken`: hens and a cock, the first of a flock `male` and in his own coat):
  `grounded`: at a fright or a man close they run off (sim/animals.js), wings half open and flapping (render/animals.js),
  never flying off; a comb and wattles (his bigger); they roost at night (sim/animalLife.js `RHYTHMS.chicken`).
- **Perched** (Animal › Perched): a bird set on a rock, a post or a stump stays there preening and looking round until
  something frightens it; a soaring bird set down (`aloft: 'no'`) rests a minute or two before it goes up.
- **The phoenix** (render/phoenix.js): its flame feathers' heat and glow by the flames' gain against the scene's light
  (render/flameLook.js `FLAME_GAIN`, `adaptFlame`), blown downwind and fluttering faster in a gust (`windAt`), guttering
  in rain with steam off its back. `phoenixPerch` (library/models/phoenixPerch.json): a tame one on a stone pillar
  (ai/phoenix.js `f.tame`: no gate, it stays). See [dragon-and-phoenix.md](dragon-and-phoenix.md).
- **The grass round the small birds** (WP-FEATHERS2; `feathers.grass`): a bird on the ground no longer hidden by
  grass taller than it is: the close grass (render/grassFur.js, `uBirds`) is parted and laid down round the nearest
  `count` birds of at most `maxLength` m within `near` m of the eye (`birdNests`: not flying, not perched), over
  `reach` × its length (fully within `inner` of that), by `press`, as a man pushing through parts it. The least
  invasive of the ways (their foraging and their landing spots as they were; nothing in the sim changed).

### The magpie, the mallard, perches, the moult and shed feathers

WP-BIRDS3 (AAA-11's Left; numbers in `src/files/rules/birds.json` and `src/files/rules/coats.json` `feathers.moult`,
`feathers.shed`; tests `test/birds3.test.js`):

- **Two more kinds** (public/library/models/animal.json SPECIES and COATS, read from birds.json `species`, `coats`): a **magpie** (a pair;
  hops, perches in trees) and a **mallard** (drakes and ducks: `maleShare` makes every other one of a flock a drake in
  the drake's coat). Each is drawn on another species' figure (`figure`: render/animals.js `buildBird`, `birdFigureId`):
  the magpie on the crow's corvid body, the mallard on the gull's web-footed one, scaled to its own length; its beak,
  legs and eyes recoloured from the figure's to its own coat's (`figureRecolour`; `recolour` names more: the gull's red
  bill spot); its own `build` over the figure's (the magpie's long graduated tail: `tail`, `tailW`, a negative `fork`;
  its tail's mesh drawn as long, `F.tailK`). Their coats are coats of the crow's and the gull's 📦 entries, named by
  their species, each with its own `featherTracts` (files/creatureCoats.js reads a coat's tracts for its species).
- **Their plumage** (render/feathers.js `plumageOf`, `cardColours`): the magpie black and white, its wings' film blue
  (`wingIri`, `wingHue`), its tail's green-bronze (`tailIri`, `tailHue`), its scapulars white (`smallC`: the small
  coverts over the folded wing), white beneath its flight feathers. The drake's whole head and neck green-sheened
  (`headIri`, `headHue`), a chestnut breast, grey flanks; the speculum on the secondaries blue-purple, sheened and
  white-tipped (`spec`, `specTip`, `specIri`, `specHue`); the duck mottled brown with buff fringes and the same
  speculum. The other birds' colours as they were (the new keys only where a plumage sets them).
- **Afloat** (`swims`; birds.json `swim`): a mallard on water (sim/stirrers.js `waterSurfaceAt` over no ground) floats,
  its feet `draft` under the surface, bobbing (sim/birdLife.js `floatY`, sim/animals.js `floatOn`: `a.swimming`); drawn
  low in the water, level, its legs tucked and paddling as it goes (render/animals.js `poseBird`); its flock settles
  on water `waterShare` of the time (`birdSite` → `waterSite`, `memberSpot` on the same water), landing on it (the
  flight's ground over water is its surface). On the rescue team's pond (`?project=rescueTeam`, four at 43, 41: the
  `teaser-pond` bench).
- **Chickens up onto a perch** (`perchHop`; sim/birdLife.js `perchSpot`, `downSpot`, `flutterLeap`, `flutterAt`;
  sim/animals.js `flutterStep`): a grounded bird at rest, in its looking-round turns (`chance`; at dusk, as it gets
  sleepy, most turns: `roostBelow`, `roostChance`, to roost), looks round on rings within `reach` for a raised top
  `minUp`..`maxUp` over its feet (a fence's rail, a crate, a woodpile, a wall's top) and flutters up onto it along an
  arc, wings beating (`takeoff`) then flaring to land; perched (`a.perch` 'roost') it preens and looks round, and after
  `stay` s flutters down again now and then (`downChance`), or at once at a fright, away from it. The aviary's hens
  have a crate and a woodpile by their fences.
- **The moult** (sim/featherMoult.js `moultProgress`, `moultLength`; render/feathers.js `moultCards`): once a year in its
  window (`window`: the species' own or the default; each bird `spread` days apart by its share; sim/animalLife.js sets
  `c.moultK`, an animal object's `moult` param sets it: none, early, mid, late). The flight feathers drop in sequence
  (the primaries from the wrist out, the secondaries from the wrist in, the tail from the centre out; both wings alike),
  each gone for `gap` of it and then a pin feather growing in over `grow`; a duck's all at once (`simultaneous`); the
  body's, the head's and the coverts' patchy (`share` out at any time, each for `patch`). A dropped card is not drawn
  (`c.gone`), a growing one shorter and narrower; the down kept.
- **Feathers shed by a hit** (`shed`; sim/featherMoult.js `shedBurst`, `shedCount`, `stepShed`; render/feathers.js
  `looseFeathers`): a bird whose `hurtT` changes within `near` m of the eye throws off a burst (`count`, more by its
  mass, `dead` when it dies) of its own body feathers and coverts, coloured as its cards; each damped by the air, falling
  at `fall` m/s, rocking (`swing`, `hz`) and drifting downwind (`drift`), then lying flat where it came down for
  `life` s and fading. Drawn as loose cards after the birds' in the cards' pool (`cap` more room in it).
- **Preening through a feather** (`preen`; sim/birdLife.js `preenStroke`): the head turned round to the folded wing,
  the beak drawn along one feather from its root to its tip in a stroke (the neck turning further round, the head lower,
  nibbling), then the next feather along the row; the wing changing every `turn` strokes. The feather it is on (a
  tertial or an inner secondary on that side: render/feathers.js `preenCard`) lifted from its root and drawn out.

**Use:** `?project=aviary` (the magpies by the oak, the hens' crate and woodpile), `?project=pasture` (a pair of magpies
by the oaks at 86, 34), `?project=rescueTeam` (the mallards on the pond).

### The Gentoo penguin and the upland goose

WP-FALKLANDS2 (FEAT-475; numbers in `src/files/rules/birds.json` `species.penguin`, `species.goose`; tests
`test/falklandBirds.test.js`), the Falklands' birds of the [movie scene](../world/movie-scene.md):

- **The penguin** (`grounded`, `noPerch`: it never flies nor hops onto a perch; `swims`, `waterShare` 0.35: its colony
  is on the water a third of the time; flees away; gaits walk, trot, a waddling run), its coat `gentoo` (black back,
  white front, the white band over the crown, an orange bill and feet: render/feathers.js `plumageOf`).
- **The upland goose** (flies, swims, `waterShare` 0.3): the gander white-headed and barred grey (`uplandGander`, every
  other one of a flock: `maleShare`), the goose rufous-brown with black barring (`uplandGoose`); both with the white
  forewing, the black primaries and the dark green speculum (`plumageOf`: `covert`, `flight`, `spec`).
- **Library entries** `creatures/birds/penguin` and `creatures/birds/goose` (their coats and feather tracts, source
  designed, files/coatColours.js and creatureCoats.js read them). GROUP_SPECIES has both (`flies` false for a grounded
  bird: the penguin's and the chicken's groups keep to the ground).

#### Their bodies (WP-SEABIRDS)

Until round 521 both were drawn on the gull's figure (a penguin's flippers folded gull wings, the gull's face). Now each
has its own (numbers in `scripts/creatureFigures/bodies/seabirds.body.json` for the shapes and `src/files/rules/birds.json`
`species.penguin`, `species.goose` for the moves; tests `test/seabirds.test.js`):

- **The figure**: `figure.glb` beside each library object (birds.json `entry`: render/animals.js `birdFigureId`), made by
  `node scripts/creatureFigures/makeSeabirds.mjs <outDir> --install` with the birds' old builder (as makeBirds.mjs makes
  the others; its copy taught the new parts there), a variant each coat and sex. The same bird system draws it: its
  plumage, feather cards, close face (creatureFace.json `penguin`, `goose`: a gentoo's pale eye ring), digits and LOD.
  `--install` also bakes each standing as its mesh (`object.glb`, its levels, head, wing and tail pivots, pieces and hit
  zones: scripts/creatureFigures/seabirdObject.mjs).
- **The penguin**: an upright spindle (`body`, `egg` drawn in at both ends), a stout neck (`neck`: a tube to the
  head), its head longer than a gull's, a slender orange bill with its dark ridge (`ridge`), the white band over its
  crown from eye to eye (`patches`), its legs set far back (`hipAt`) and its body's height from them (its feet on the
  ground upright), webbed feet (`webs`). Its **flippers** (`flipper`): the wing's two panels flat and short, stiff (one
  turn at the shoulder, render/animals.js `poseFlipper`), drawn by its coat's pattern 14 (render/animals.js
  `featherMaterial`: black outside with a white trailing edge, white inside with a dark tip and leading edge, small
  scale-like feathers, no flight feathers or their tips); no feather cards on them (render/feathers.js `featherLayout`)
  nor on its sleek head (`headCards`: its band the figure's own), no alula or digits (render/creatureDigits.js).
- **The goose**: a heavy body, a long neck (the head at its end, `headAt`; poseBird puts the head there, not at the
  others' 0.05, 0.05), a short broad flat bill (`bill`) with the hard nail on its tip (`nail`), a broad wing of its own
  (`arm`, `hand`, `tipK`) with the full feathering of the other birds' (primaries, secondaries with the speculum,
  coverts), drawn by its coats' pattern 15 (the forewing white, the flight feathers dark; the head and neck its coat's
  mane, the breast and flanks finely barred), webbed feet.
- **The penguin's moves** (render/animals.js `poseSeabird`): standing, its flippers hanging a little out (`flipper.hang`);
  the **waddle** (`waddle`: short steps, the body rocked from foot to foot about the way it faces, lifted at each step,
  its flippers out and swinging; leaning forward running); pecking, a **bow** from its stand, its feet kept down
  (`peck.bow`); a **belly slide** when it runs (`slide.share` of a colony by its seed: on its belly, its flippers
  pushing, its feet kicking, its head up); in the water at rest afloat, and swimming a **dive** (`dive`: level, under the
  surface `depth` × its length at most, porpoising up to it and down, its flippers beating up and down as wings, swept
  back, its feet trailing).
- **The goose's moves**: its waddle (`waddle`, the neck pumped), **grazing** (`peck`: the long neck down to the grass,
  the bill to it), afloat as the mallard, and in flight its neck stretched out ahead (`flightNeck`), its wingbeat slow
  (`flap` 3.2 a second) and deep (`sweep`: × the wing's sweep, sim/animals.js `wingbeat`).
- **By distance** (`fineRung`, render/animals.js `animalLod`'s rung): the finer moves at the close rung only (the
  waddling foot's toes lifted and the head held level against the rock, the flippers turned through their stroke under
  water and as it walks); farther the plain moves; at the far rung its small parts (eyes, toes, webs, the bill's ridge and
  nail, the crown's band) are not drawn (`F.details`), its feathers the far rungs' as every bird's.

**Use:** the movie scene's mock (`node scripts/movieScene.mjs --mock`): a penguin colony on the shore, geese on the
pasture.

**Use (the feathers):** `?project=aviary` (*The aviary*; its phoenix stands on polished marble, sim/materials.js `marble`,
render/patterns.js: clouded white with grey veins). Debug: `fire.view.animals.featherStats`
(`{ birds, cards, shells, near, shaded, ms }`).
**Files:** `render/feathers.js`, `sim/featherCoat.js`, `sim/featherMoult.js`, `sim/birdLife.js`, `files/rules/coats.json` (`feathers`), `files/rules/birds.json`, `render/grassFur.js`, `render/animals.js`, `render/furShade.js`, `render/furGroom.js`, `render/quality.js`
(`feathers`), `sim/bodyWeather.js`, `sim/wind.js`, `render/culling.js`, `render/phoenix.js`, `library/models/phoenixPerch.json`.
History: [PLAN3 phase FK](../../plans/history/plan3-fa-fn.md#phase-fk--feathers-on-the-birds-cards-close-up-wet-fluffed-ruffled),
[PLAN3 phase FQ](../../plans/history/plan3-fo-fz.md#phase-fq--the-feathers-modelled-as-the-fur-is-barbs-shells-light-through-the-vane),
WP-FEATHERS2, WP-BIRDS3 ([AAA-11](../../plans/PLAN.md#aaa-11))
