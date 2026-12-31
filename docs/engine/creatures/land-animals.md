# Land animals

The animals of the world on land: working dogs, cats and small game, mice, snakes and birds, the hoofed animals and
the fox, elephants and eagles, mounted knights, predators, the forests' giant spider, monkeys and songbirds, and the
apes. Their days, seasons, moods, insects and feathers are in [animal-life.md](animal-life.md); the dragon and the
phoenix in [dragon-and-phoenix.md](dragon-and-phoenix.md); dolphins, whales and the kraken in
[sea-creatures.md](sea-creatures.md); fish and sharks in [Sea life](../weather/sea-life.md#sea-life).

## Bodies, rigs and files

Every creature's body is a file beside its library object; no code builds them. Three kinds of figure:

- **A body of parts** (dogs, cats, squirrel, rabbit, mouse, birds, snakes, bats; render/partFigures.js): each part's
  geometry once at a unit size (a dog's withers 0.62 m), the part tree, places, turns and materials in the glTF
  scene's extras; a variant per breed, coat or sex, drawn × its size. The library keeps one object per *shape*, not
  per breed: `creatures/animals/dog-shepherd` (shepherd, Malinois, husky — its tail curled by carriage, not shape —
  and grey wolf), `creatures/animals/dog-labrador` (its drop ears its one own part); `creatures/animals/cat` (house cat,
  tiger, leopard — coats and sizes their own — and the lion with his mane); `squirrel`, `rabbit`, `mouse` (a variant
  where the coat changes the shape or its plain parts' colours, e.g. a red squirrel's ear tufts); each bird under
  `creatures/birds/<species>`, and `creatures/animals/adder`, `grass-snake`, `bat`. A snake's figure holds its rings,
  skinned on a bone at each ring (render/animals.js `skinSnake`), the bones set along its track each frame
  (`poseSnake`). Feathers' and scales' looks are the shaders'.
- **A skinned hide** (the hoofed animals, fox, elephant; render/beasts.js): `public/library/objects/creatures/animals/<species>/figure.glb`,
  a glTF binary with the skeleton as nodes and one mesh per variant (`hide|<coat>|<male 0/1>|<tack>` and
  `plain|…`) skinned to it, its own attributes kept as the renderer reads them (`_AHAIR`, `_APLAIN`); what the
  variants share (the hide's shape) is written once; its look (shells, density, roughness, sheen, curl, bump, the
  legs' fold) in the scene's extras. The object's own mesh (object.glb and its levels) is the figure's default
  variant at rest, so the Objects module opens the creature the world draws.
- **Their library objects are rigged too** (entry.json `rig`, a `quadruped`: objects/rigFit.js), so one placed from
  📦 or opened in the Rig walks as an animal with its object.glb as its body (render/fittedBeast.js: the mesh skinned to
  the rig by where each point is, `rigWeights`). That rig is in object.glb's frame (centred on x and z, its feet at 0),
  not the figure's: the hoofed ones' and the fox's were left in their figures' frame (the deer's 17 cm ahead, the
  horse's 32 cm), so their legs swung ahead of the mesh's and the points out of their reach stayed with the chest
  and hips: walking, it looked like two deer drawn over each other (FEAT-215, fixed 2026-12-23: the rigs moved onto
  their meshes, `rigOffMesh` checks it).
- **Fitted beasts that walk as their own kind** (FEAT-215, WP-BEASTFIT, 2026-12-25; see
  [below](#fitted-beasts-moving-as-their-own-kind)): the fit's feet under the legs, not an elephant's trunk tip; a
  placed boar or elephant moving as a boar or an elephant, not as the sheep or cow its rig was `like`.
- **Sculpt prims** (apes and monkeys; see [Water-shy animals, apes, sculpted monkeys](#water-shy-animals-apes-sculpted-monkeys)).

Loading: a page asks for the figures of every species in its world at once and draws each when its figure has come
(a frame or two); the scene waits for them (`filesReady`). Node reads them at once. A page reads a figure through the
shared loader (render/fileModels.js `fileBytes`: the page's 📦 copy when the user edited it there, else the
project's). The library index lists them; no recipe makes them.

**Gait numbers are rig-file tuning**, shown in the Rig workbench's Tuning table and read live (rig/rigTuning.js
`tuned`): `public/examples/rigs/animals.rig.json` — `dog` (speeds it walks, trots and gallops from, the legs' phases,
strides and swings, the tail's wag), `parted` (cats and small ones), `bird` (wingbeat), `hoofed`; primates.rig.json
(apes' and monkeys' duty, reach, head turn); phoenix.rig.json (its head); giant-spider.rig.json (the spider's gait).
The posing stays code, driven each frame by the sim.

### Fitted beasts moving as their own kind

The fit (objects/rigFit.js `fitQuadruped`) finds a four-legged mesh's feet among its points near the ground. Those
points are taken in pieces (touching cells of a grid seen from above, 2 % of its length: `feetOnly`), and a piece
under a fifth of the biggest's points is not a foot: an elephant's trunk tip resting on the ground (about 50 points to
a sole's 600), a tail's or an ear's. Each foot is then the middle of its sole's extent, not the mean of its points (an
elephant's sole is densest at its toes, which pulled the mean 17-20 cm ahead of its leg), and the chest and hips stand
over the feet's middles. Before, the elephant's fore feet were fitted ahead of its legs, and the backs of its fore
legs went with its chest: about 1.3 % of its edges tore walking. The other animals' fits move by under 1 cm (the
rabbit's hind feet 2.5 cm); the elephant's rig was fitted again (rev 3 kept).

A rig's `like` (the animal it moves as: `RIG_LIKE`) can now be a **boar**, an **elephant**, a **goat** or a **fox** as
well as a horse, deer, cow or sheep. The 📦 Wild boar and 📦 Elephant are rigged `like` themselves, and a creature made an object takes its
own kind (objects/creatures.js `creatureLike`). The Objects pane's *Creature motion*
and the assistant's `rigModel` offer them too. Their gaits are their own numbers in the rig file
(`animals.rig.json` hoofed, grouped by species, read through sim/hoofGait.js `gaitValue`; every other species
uses the shared ones):

- **The elephant**: a short stride for its height (0.85 shoulder heights walking, 1.1 at its amble), its legs swinging
  little and folding little (`walkFold` 0.35, `ambleFold` 0.45: pillars), a foot down two thirds of the stride.
  It walks up to 3.5 m/s and **ambles** above that: smooth, its body dipping a little twice a stride
  (`ambleBob`, `ambleNod`), with no bound and no rocking. Before, the amble was drawn as a gallop: its body
  bounced 13 cm, which tore its shoulders' skin.
- **The boar**: a short quick trot (1.1 shoulder heights against a sheep's 1.55: about 40 % more strides a second
  at the same speed), its legs folding less, and its head carried low on the move (`boar.moveHead`: the neck and
  the head pitched down, except in a charge).

- **The goat** (WP-BEASTGAIT): short quick steps (`goat.walkStride` 0.8 and `goat.trotStride` 1.15 shoulder heights
  against a sheep's 1 and 1.55), its feet lifted clear, its head carried up. Its fast gait is a **bound**, not a canter
  and a gallop: the hind pair lands nearly together, then the fore pair half a stride later (`goat.phases.bound`,
  `goat.boundStride`, `goat.boundLift`: its body thrown up more than at a gallop). Its speeds are in
  `src/files/rules/goat.json` (`gaits`: walk, trot, bound, run). Up a slope steeper than its `boundUp` (0.35 rise over
  run) it bounds even at a walking pace: sim/animals.js `move` keeps each step's rise (`a.upSlope`) and `gaitOf` reads
  it, so its prints and its drawn legs agree. It still leaps up onto rocks by its `jump`.
- **The fox** (WP-BEASTGAIT): a long, level trot, its everyday gait (`fox.trotStride` 2.1 shoulder heights, its body
  barely bobbing, `fox.trotBob`; the diagonal pairs together), and a **rotary** gallop like a dog's (left hind, right
  hind, right fore, left fore: `fox.phases.gallop`; the deer's gallop is transverse). Its head is carried low and
  forward (`fox.moveHead`) and its brush held out behind it (`fox.moveTail`: its root, middle and tip; `fox.trotTail`,
  `fox.canterTail`, `fox.gallopTail` on top, the root's lift kept under 0.3 rad: past that the fitted fox's bushy tail
  tore from its rump, 1.06 % of its edges at a canter). Its canter is its own too, gentler than the hoofed's
  (`fox.canterSwing` 0.4, `fox.canterFold` 0.9), and its gallop reaches as the hoofed's do (swing 0.6, fold 1.2). A 📦 Red fox placed with its body moves as a fox (render/animals.js now gives a fox its
  fitted body as it does the hoofed).

A species' own phases (`<species>.phases`, by gait) are read through sim/hoofGait.js `gaitPhases`; the walk's and
trot's body bob, the trot's, canter's and gallop's tail lift and the gallop's and bound's throw are file numbers too (`walkBob`,
`trotBob`, `trotTail`, `canterTail`, `gallopTail`, `gallopLift`, `boundLift`: the values the code had inline, so the other species
are unchanged). The 📦 Goat and 📦 Red fox are rigged `like` themselves now.

These numbers also apply to the species' own figures (the fantasy world's war elephants, the forest's sounders, the
pasture's goats and the woods' foxes).

**A fitted elephant's trunk** (WP-BEASTGAIT): a rig `like` an elephant gets four bones down its trunk (`trunk0` …
`trunk3`, objects/rigFit.js `fitTrunk`, its numbers in `src/files/rules/trunkFit.json`): the trunk is the mesh's points
ahead of the fore feet, near the middle line and below the jaw; its tip the lowest of them (the same small piece
`feetOnly` keeps from the feet), kept as the rig's `trunkTip`. The bones sit at even heights from the jaw to the tip,
each at the middle of the trunk there (near the one below it, so the tusks and the chin do not pull it). Its skin
weights take only the points close to the trunk's line, ahead and below its root and out of the fore legs' reach
(`rigWeights`). render/beasts.js `swingTrunk` poses it: on the move a wave down it with the stride
(`elephant.trunkSwing`, `trunkSway`, `trunkLag`, keeping `trunkCurlMove` of its curl), at rest curled a little towards
the mouth (`elephant.trunkCurl`, more at the tip) and swaying slowly (`trunkRate`). The 📦 Elephant's rig has its
trunk now (its other bones as they were). There is no trunk IK for a fitted elephant (reaching down to graze, raised
to trumpet: the drawn elephant's `poseTrunk` does that; out of scope).

**Use:** `node scripts/codeObjects.mjs --check` checks the files (objects/fileCheck.js `checkObjectFiles`: the
entry, its models and levels; `checkFigure`: the figure reads, every variant's geometries are there and skinned
whole, all in the index; `checkSculptPrims` for sculpt figures; `rigOffMesh`: a four-legged rig on its object's mesh,
not shifted off it). test/beastRigFrame.test.js: the placed deer and the other beasts walk with their skin whole
(under 0.7 % of edges stretched past twice their length, the elephant included). The elephant's feet are under its
legs (within 5 cm of each leg's column at the shin) and its trunk tip is not a foot. The boar's and the elephant's
gaits differ from a sheep's and a cow's (stride, cadence, head height, knee fold, the body's bounce).
test/beastGait.test.js: the goat's and the fox's gait numbers are the file's and not the sheep's and the deer's; the
fox's trot moves its diagonals together and its gallop is rotary; the goat's bound moves its pairs, also up a slope;
the elephant's trunk has four bones whose weights take its tip and none of its feet, curled at rest and swinging
walking, its skin whole; the sheep's and the deer's gaits as they were.
**Files:** `render/partFigures.js` (bodies of parts), `render/animals.js` (`PARTS_FIGURES`, `partsFigureOf`),
`render/beasts.js` (hides), `objects/figureFile.js` (the figure format), `objects/fileCheck.js`,
`render/fileModels.js`, `rig/rigTuning.js`, `public/examples/rigs/*.rig.json`, `public/library/objects/creatures/`.
History: [PLAN3 phase GY](../../plans/history/plan3-gr-hb.md#phase-gy--the-creatures-from-their-files-filescreatures),
[PLAN3 phase HM](../../plans/history/plan3-hg-ho.md#phase-hm--creatures-posed-through-their-rigs-not-code-creaturerigs)

## Working dogs

A dog (public/library/models/dog.json: German shepherd, Malinois, Labrador, husky; its size, its side) is a creature of its own
(sim/dogs.js), drawn in fur (render/dogs.js: shells over a body of parts, the coat's pattern by breed, public/library/models/dog.json
`BREEDS`; drawn at its breed's withers × its size, its fur as long). Gaits by speed: walk, trot, gallop. Acts: sit,
lie, sniff with its nose to the ground, bark, bite and hold, pant after a run (its pant's jaw, breath and depth from the
dog's tongue set: [tongue sets](../people/hair-and-faces.md#tongue-sets)).

- **Senses**: smell above all. Everyone leaves scent (`w.scent`: a crumb every ~0.6 m, `SCENT_EVERY`, fading over
  half an hour, `SCENT_LIFE` 1800 s) and gives it off into the air, which the wind carries: downwind of you a dog has
  you from tens of metres, upwind only close. Hearing better than a man's; sight poorer.
- **Skills** (0..1): *tracking* (follows your trail to you, out of sight, over grass and stone alike), *hunting* (runs
  you down at a gallop, bites and holds: you are slowed and hurt till it is called off), *guarding* (barks at what it
  hears or smells), *search* (sweeps an area; finding someone it sits facing them and barks).
- **With its squad** (its `unit`): walks at its handler's side; when the squad loses the man it was after, the dog is
  put on his track from where he was last seen; when the squad searches a place, it searches round it; at a contact a
  hunting dog is sent; what it finds becomes the squad's (an investigation, the threat moved there). Its barks are not
  news to its own side.
- <a id="dog-dying"></a>**Shot, and dying** (WP-DOGLIMP, AAA-23): a round meets a dog's body (sim/wounds.js `shoot`: a
  sphere of `dogHit.r` × its withers round `dogHit.y` × its withers over its feet, sim/dogs.js `dogHitBody`; a
  soldier's own round passes his own side's dog) and takes a beast's damage off its health (sim/dogs.js `hurtDog`;
  dead at 0, the killing blow kept: `d.killHit`, where it came from and its damage). Killed in play it goes limp as a
  beast does ([dying](#dying): render/beastLimp.js, the animals' one shared with the dogs' renderer, render/view.js
  `DogRenderer.shareLimp`): on the dog's ragdoll (animals.rig.json `dog`, WP-RAGDOLL5) at its breed's withers × its
  size, at once from the pose it was in (a dog has no death clip: `species.dog.clipDelay` 0), pushed the blow's way;
  its parts (the body, neck, head, the tail's root, each leg's upper and lower part) follow the ragdoll's bodies by the
  parted map, its ears, jaw and the rest of its tail keep their pose; come to rest it is frozen. The cap `max` counts
  the limp dogs and beasts together; a dog past it, beyond `range` m, or dead when its scene began lies on its side as
  before. Numbers: src/files/rules/beastLimp.json. Test: test/dogLimp.test.js.
- Wild wolves and pet dogs (`start: 'wild'` / `'pet'`) are in [animal-life.md](animal-life.md#the-animals-days-years-and-moods).

### What fades a scent

Each crumb fades by the ground it lies on (`SCENT_GROUND`: mud, standing and running water fastest); rain washes all
of it (`SCENT_RAIN`); flowers and tar (the `pitch` material, or a scene's `w.tarAt`) mask it; smoke at the dog's nose
covers everything (`SCENT_SMOKE`). Where the trail is lost the dog casts round ahead on dry ground (`castAhead`) to pick
it up beyond: across a stream, on the far bank. The airborne cone swings with the wind and is torn thin by its gusts
(`smellRange`'s `air`; gustiness measured in `w.scentAir`).

Since FEAT-338 this scent logic is the tracking core's (`sim/tracking.js`), and any agent can use it. Its numbers are in
`src/files/rules/tracking.json` (`scent`, `cast`), with the same values as before. A dog's *tracking* skill is its
scent skill there. Men read scent through the skill tree's Tracking discipline, weakly. See
[senses-and-intel.md](../people/senses-and-intel.md#tracking-following-anothers-path). The beasts' scent in the air
(`sim/animals.js` `smellRange`) is the core's `airReach` × the species' nose.

Its gaits' speeds (walk 1.4, trot 3.6, gallop 9 m/s) and the speeds its legs change gait at are the dog's rig file's
(`animals.rig.json` `dog`: `speed.*`, `walkFrom`, `trotFrom`, `gallopFrom`; `sim/dogs.js` `GAITS`, FEAT-305).

**Use:** a Dog object (breed, size, side, `unit`, `handler`, skills, `start`); `?scenario=k9`, `?scenario=petYard`.
**Files:** `public/library/models/dog.json`, `sim/dogs.js`, `render/dogs.js`.
History: [PLAN3 phase BZ](../../plans/history/plan3-ba-bz.md#phase-bz--the-dogs-scent-what-fades-it)

## Cats, squirrels and rabbits

An animal (public/library/models/animal.json: house cat, tiger, leopard, lion, red or grey squirrel, rabbit; its coat, how many, the
range they wander in; a big cat's *Hunts*) is a creature as the dog is (sim/animals.js), drawn in shell fur
(render/animals.js: the coat's pattern in the fragment shader — a tabby's stripes, a tiger's broken black stripes and
white belly, a leopard's rosettes, a lion's mane; a squirrel's bushy tail curled over its back, a rabbit's long ears
and white scut).

- **Gaits by speed** (`gaitOf`): a cat walks, trots and runs in bounds (the spine flexing); a squirrel bounds; a
  rabbit hops and runs.
- **Acts**: a cat stalks (low and slow), crouches (rear wiggling), pounces, jumps onto something low (a crate, a
  wall's top) and sits or lies there, grooms (paw to face), flicks its tail; a squirrel sits up on its haunches to eat
  and climbs; a rabbit grazes, sits up with its ears up, thumps, freezes flat.
- **Senses**: sight, hearing (footsteps and voices in the world's noises) and smell with the wind (`smellRange`, as
  a dog's, by its species' nose).
- **Fear of you**: noticed, it watches (a rabbit sits up, thumps, freezes); close, it flees its own way: a rabbit
  zigzags to cover under a tree and freezes there; a squirrel runs to the nearest tree, up the trunk and out along a
  branch, sits there till you have gone, then comes down head first; a house cat keeps its distance or hides crouched
  behind a trunk. A shot, an explosion or a roar scatters them all.
- **A big cat set to hunt** picks the nearest man and stalks him, circling round to downwind of him, charges from
  close (with a roar), pounces and bites: you are hit and held; an agent hurt and held. What scares it off:
  [Predators](#predators-and-what-scares-them-off).

**Use:** `?scenario=wildlife&walk=1` (*Wildlife*: a meadow by a copse with rabbits, squirrels, two cats on a crate
and a wall, a tiger at the far end that hunts you).
**Files:** `public/library/models/animal.json`, `sim/animals.js`, `render/animals.js`.

### A face close up (WP-ANIMALHEADS)

FEAT-470 stage 1, round 403 (the user's answer 885: every animal close up as the dog; the lead's shot of the cat's head in
the Rig, `/?mode=rig&pick=sp:cat&closeUp=animalHead`: the nose a shiny brown ball, the eyes flat green discs with black
dots, the fur stippled). A creature's face close up is one code for every creature of parts (render/creatureFace.js;
render/animals.js `buildParted`, the dogs' renderer switches its rung too) and each species only its data
(src/files/rules/creatureFace.json `species`). Stage 1 gives the house cat its data; stage 2 the others
([every species' face](#every-species-face-wp-animalheads2)); a species not named keeps its face as it was.

- **The head and muzzle** (`shapeCreatureFace`, as it is built, before the face's short fur): a part of the figure that is
  an ellipsoid is remade finer (its `segments`), so its outline and what is shaped on it hold close up. The muzzle gets
  two whisker pads (bulges at `pads.at`, `r`, `out`), a philtrum (a groove down its middle) and a flatter front. The
  ears' fronts are drawn in the pale part with their fur `ears.len` × longer (their inner fur).
- **The nose leather** (`closeCreatureFace`, after the nose's leather): the nose's sphere shaped as a cat's leather. It
  is wide at the top and tilted back, narrowing to its tip over the philtrum, with two comma nostrils pushed in, a dark
  nostril inside each, and the notch under it. Matte: the cat's roughness in fur.json `nose.species` (0.45 → 0.68). Its
  far twin keeps the plain ball.
- **The eyes**: each eye's ball remade with the iris a flat disc set back under the limbus (`recess`). Its colours come
  from the figure's eye colour: a radial grain of fibres, a lighter inner ring and a darker limbal ring (a texture made
  once per colour). A clear cornea is domed over it (`dome`): black, its reflection added, so the highlight and the sky
  sit on a bulge in front of an iris with real depth under it. On WebGL and WebGPU alike: plain materials, no shader of
  their own.
- **The pupil** is the figure's own, posed by the cat's mood (wide in fear, shut asleep). It is now a child of its eye (it
  closes with the eye) and a lens on the iris: a vertical slit (`pupil` 'slit', `w`, `h`) or round. Its width follows
  the light at the eyes (`creatureFaceLight`): the people's tools (operator/eyeAim.js `eyeLuxAt`, operator/eyeLife.js
  `pupilMm`) give the pupil's diameter for that light, mapped on the species' widths (`light.wide`: bright, dark) and eased
  by `light.tau`. The Rig's stand-in has no world light: its pupil is the base width.
- **Whiskers** in rows on the pads (`whiskers.rows`), tapered, fanned, drooping and swept back; **the lips'** dark line
  down the philtrum and out under the pads.

Detail by distance: the shapes are the creature's at every rung (cheap). The close eyes, the corneas, the nostrils, the
lips and the whiskers are drawn at the close rungs only (`lodMax` 1: render/animals.js `animalLod`, close and near).
Merged (render/animals.js `mergeCreature`: `F.faceParts` each material a draw of its own, `F.faceDraws`) those draws are
hidden past them and the eyes' plain twins (the figure's own balls) are drawn with the plain parts. Not merged, the
eyes' geometry and material are swapped. A merged cat draws four more draws close up (eyes, corneas, whiskers, the lips
and nostrils). Its fur close up: [the fur close up without stipple or hatching](fur.md#no-stipple-no-hatching-close-up-wp-animalheads).

Limits: [known limitations](../known-limitations.md). **Files:** `render/creatureFace.js`, `render/animals.js`
(`buildParted`, `mergeCreature`, `poseCatMood`), `render/dogs.js`, `src/files/rules/creatureFace.json`,
`src/files/rules/fur.json` (`nose.species.cat`); test/animalHeads.test.js.

### Every species' face (WP-ANIMALHEADS2)

FEAT-470 stage 2, round 404: every other species its face data, one family at a time, by the same code; the code grew
only where a figure asked for it. Close-up in the Rig: `/?mode=rig&pick=sp:<species>&closeUp=animalHead`.

- **The dogs** (render/dogs.js, `dog` and each breed's `dog:<breed>`, an entry over the dog's object by object): their
  head remade finer, their nose a dog's leather (broad, comma nostrils at its sides, the groove down its middle, the
  pebbled leather of before kept), eyes with the iris in the breed's colour (the figure's eyes are dark balls: a
  shepherd's brown, a malinois' amber-brown, a labrador's dark, a husky's blue, a wolf's amber) under a cornea and a
  ROUND pupil made (the figure has none), whiskers and the lips on its muzzle as it is (a tapered shape, not an
  ellipsoid: kept, its surface read from its points).
- **The big cats** (the lion, the tiger, the leopard: the cat's figure, each its own entry, not an alias of the cat's; the
  user's question 905): ROUND pupils (the figure's own, posed by the mood, now larger all round and never past the iris:
  `pupilScale`), broader muzzles and whisker pads with four rows of longer whiskers, a broader nose leather, matte
  (fur.json `nose.species` 0.42 → 0.6).
- **The squirrel, the rabbit and the mouse**: their eyes found (the figure names none: its two glowing balls), turned out
  to the sides of the head (`eye.aim`), dark brown irises (`eye.colour`) with large round pupils made; the squirrel's
  and the rabbit's muzzles with pads and a cleft, a rodent's nose and a rabbit's slit nostrils, long whiskers; the mouse
  has no muzzle of its own: its whiskers on its head's front (`whiskers.on` 'head').
- **The hoofed animals and the fox** (render/beasts.js: one skinned hide, its plain parts one skinned geometry): their face
  found once per template (`beastFaceTemplate`): the eyes the highest pair of balls mirrored across the head bone (a
  goat's and a fox's figure's pupil on them gives the way they look), the nostrils the front-most pair below them (a
  horse's, a cow's), else the nose the front-most piece in the middle. Those pieces are moved onto bones of their own
  under the head (`face:eyeL` and so on), put at nothing close up, and the close face drawn on the head bone
  (`beastCreatureFace`): each eye an iris under a cornea with its pupil made, a lying BAR (the horse's large eye; a
  goat's and a sheep's squarer, `square`) or the fox's upright SLIT, by the light at the brighter eye; the nostrils soft
  flared slits (a dark slit and a soft rim in the skin's colour, fuller at its outer side) where the plain ones were, or
  on the nose (a deer's, a goat's, a sheep's, the fox's); the muzzle's hair on the hide round the lips (`whiskers.beast`).
- **Whiskers** off-white for every coat (the user's question 906).

Detail by distance as stage 1: the close eyes, corneas, pupils made, nostrils and hair at the close rungs only (`lodMax`);
a beast's through its `setLod` (its plain eyes' and nostrils' bones at nothing there, its own scale past it); the made
pupils' and beasts' geometry made once per template. A merged dog or small animal draws four more draws close up (the
eyes, the corneas, the whiskers, one dark for its nostrils, lips and pupils); a beast eleven (its
close parts each a mesh, not merged). Plain materials: WebGL and WebGPU alike, no program keys changed. Stage 3 (the apes, the birds, the boar, the elephant, a beast drawn from its own rigged
library body): [the last families' faces](#the-last-families-faces-wp-animalheads3).

Limits: [known limitations](../known-limitations.md). **Files:** `render/creatureFace.js` (`faceRules`, `ellipsoidOf`,
`pupilScale`, `beastFaceTemplate`, `beastCreatureFace`), `render/beasts.js` (`template`, `buildBeast`),
`render/dogs.js`, `render/animals.js` (`poseCatMood`), `src/files/rules/creatureFace.json`, `src/files/rules/fur.json`;
test/animalHeads2.test.js.

### The last families' faces (WP-ANIMALHEADS3)

FEAT-470 stage 3, round 424 (the user: every animal's head close up as good as the dog's): the birds, the boar, the
elephant, a beast drawn from its own rigged library body and the sculpted apes and monkeys, by the same code
(render/creatureFace.js) and data (src/files/rules/creatureFace.json); the code grew only where a family needed a part of
its own. Close-ups: `/?mode=rig&pick=sp:<species>&closeUp=animalHead` (the birds, the boar, the elephant),
`/?mode=rig&pick=cr:<gorilla|chimpanzee|macaque|capuchin|langur>` (the primates' stand-ins, drawn by their own renderers).

- **The birds** (render/animals.js `buildBird`; entries `bird` and `raptor` that the species lie over by `as`): the eyes
  found as before, or (a songbird's, a swallow's: black, not glowing) as the larger of a mirrored pair of plain balls with
  the figure's pupils by them; each eye an iris (the figure's colour: a gull's pale yellow, a pigeon's orange, an
  eagle's golden brown; else the species' dark brown) under a cornea, turned out to the side of the head by its `aim`
  (an owl's more forward). Its pupil is the figure's own dark ball, taken as the lens on the iris (`eye.findPupils`), ROUND,
  its width by the light at its eyes (the figure does not pose it). Round the cornea **an eye ring** (`eye.ring`: dark;
  a gull's orange-red orbital ring, a chicken's red skin, a pigeon's grey-pink), and over its front corner, towards the
  beak, **a nictitating membrane**: a pale bluish veil seen through, its edge bowed (`eye.membrane`). On the beak (the
  plain part in the head's middle, longest along it) **the nares**, a dark slit each side near its base (`beak.nares`),
  and on a hawk, an eagle, a buzzard, an owl and a pigeon **the cere**, a soft band over its base (`beak.cere`: yellow,
  grey, a pigeon's white wattle), the nares in it. **A bird of prey's brow ridge** (`brow`: the eagle, the buzzard), a
  shelf over each eye in its plumage's base colour that shades it. The bat (a bird to the renderer) has its eyes only.
- **The boar**: its eyes found on its plain parts as a hoofed animal's, a dark brown iris with a lying oval BAR pupil
  (`square` 2.2), its plain nostrils in its disc moved onto face bones and its close ones drawn in the disc's face
  (`nostrils.facing`: the way that plain part faces), a rim in the disc's pink-grey; the muzzle's bristles.
- **The elephant**: its small eyes an amber-brown iris with a round pupil; its nostrils at the end of its trunk
  (`nostrils.bone` 'trunk3': beastFaceTemplate finds the hide's end of that bone, the way the chain runs, its radius and
  colour), two ovals side by side in the tip's face, on the trunk's last bone so they go where the trunk goes.
- **A beast drawn from its own rigged library body** (render/fittedBeast.js `skinParts`: a placed 📦 boar, horse,
  elephant, fox, deer, goat): its face found on its mesh as on a drawn beast's plain parts (the mesh's triangles welded
  where points share a place, an object's eyes being two half balls; its neck's and head's points ahead of its chest
  taken as its head's, rigWeights weighting a fitted head by nearness), those points moved onto face bones under its head
  (at nothing close up), its close face drawn there by its species' entry (the one it moves as). A mesh without such
  pieces (one made from a photo, its eyes in its texture: a camel) has none.
- **The apes and the monkeys** (render/apes.js, render/monkeys.js; `ape`, `gorilla`, `chimpanzee`, `macaque`,
  `capuchin`, `langur`; `sculptCreatureFace`): human-like eyes, a ball over the sculpt's painted eyeball (`eye.size`
  × its radius) with a smaller iris (the figure's colour) set back under a cornea and **its white** past it
  (`eye.sclera`: a chimpanzee's light brown, a gorilla's darker), a ROUND pupil made, its width by the light. Each eye
  is on a follower of its eye's bone (its gaze as the face moves it), the painted eyeball's bone at nothing close up; the
  lids close over it as before (the cornea stays under them). **The nostrils** are found on the sculpted nose (its prims'
  field, `nostrils.at` from the mouth's middle, looked for along `dir`): dark slits in its underside; **the lips** a soft
  rim along each lip on its own bone (the upper on lipUp, the lower on lipLo), so they part, purse and bare the teeth with
  the face.

Detail by distance as before: all of it at the close rungs only (`lodMax`; a primate's at its two finer sculpt levels).
A merged bird draws five to seven more draws close up (its irises, corneas, rings, membranes, nares; a cere; a brow); a
boar or an elephant eleven or ten meshes, a fitted beast as a drawn one; an ape or a monkey ten (two eyes, two corneas,
two pupils, two nostrils, two lips). Plain materials (the membrane a plain one seen through): WebGL and WebGPU alike, no
program keys changed. Limits: [known limitations](../known-limitations.md). **Files:** `render/creatureFace.js`
(`eyeRims`, `birdBeak`, `birdBrows`, `sculptCreatureFace`, `sculptFaceFollow`, `beastFaceTemplate`'s tip),
`render/animals.js` (`buildBird`), `render/apes.js`, `render/monkeys.js`, `render/fittedBeast.js` (`skinParts`,
`faceProbe`), `src/files/rules/creatureFace.json`; test/animalHeads3.test.js.

### The eyes before the skin (WP-ANIMALEYES)

FEAT-470, round 428 (the lead's close-up shots at the close rung: a tiger's eyes under a dark band like a mask with only
thin yellow crescents at its edges; a horse's only a thin dark crescent on the side of its head; an eagle's near eye
right but a yellow crescent sticking out of its head's side). One cause for the eyes: a figure's eye ball is mostly
sunk in its head, only a cap showing, about as wide as the limbus, and the close eye set its iris back under the limbus
(`eye.recess`), so the iris lay behind the head's (or the hide's) skin and the fur over it. Measured along the eye's
axis at the iris's middle (× the eye's radius r): the tiger's head surface at 0.44 r out from the ball's middle, its
limbus at 0.39 r, its iris at 0.21 r; the horse's hide at 0.41 r, its limbus at 0.28 r, its iris at 0.16 r (the cap
that showed was its dark rim); the cat, the lion, the leopard, the rabbit, the deer, the cattle, the goat, the sheep, the
fox, the boar and the elephant alike. The birds' eyes stand out of their heads (0.16 r), the dogs' and the squirrel's at
their surface or before it: unchanged.

- **The close eye moved out** (render/creatureFace.js `eyeOut`, `surfaceOut`, `trisNear`): the head's own surface (a
  parted creature's head parts but its eyes, pupils and close parts; a skinned beast's hide triangles on its head bone,
  beastFaceTemplate `hide.tris`) found by rays down the eye's axis at its middle and round it at `fit.eyeRing` × the
  limbus (`fit.eyeRays` of them); the surface there the middle's or, further out, the ring's mean (a cat's head side is
  oblique to its eyes, which look ahead: the iris's inner edge stays under the skin there, as the figure's own ball's
  did). The ball, cornea, pupil, ring and membrane moved out along the axis by what the iris lacks of `fit.eyeClear` × r
  before it, at most `fit.eyeMost` × r: the tiger's and the lion's by 0.28 r (5.6 and 6.1 mm), the horse's 0.29 r
  (7.5 mm), the cat's 0.32 r (2 mm), the deer's, the goat's and the sheep's about 0.3 r, the rabbit's 0.2 r, the
  elephant's 0.14 r, the boar's 0.09 r; the birds, the dogs, the squirrel and the mouse not at all. The eye's plain
  twin (drawn past the close rungs) stays where it was.
- **A slit pupil no wider than its iris**: a pupil's width is held by `eye.max` × the limbus, none named the limbus
  itself (the house cat's slit, opened by the dark and fright, could grow past its ball; now `max` 0.9).
- **A bird's cere and nares on its beak where it is out of the feathers** (`birdBeak`): the beak's surface found by
  slices across it (its triangles, not an ellipsoid from its box's middle: an eagle's beak is a low cone of two rings, and
  the cere laid on it from there stood out of the head's sides, 6.4 cm wide on an 11.6 cm head); its base sits in the
  head's feathers (an eagle's first third), so the cere and nares are put on the part out of them (`wOn`), the cere
  reaching `fit.beakTuck` back under them, their sizes × the beak's half width where it comes out (the eagle's cere now
  3.7 cm wide, hugging the beak; its nares, buried before, now seen). An owl's beak (as long as it is wide) is its beak,
  not the small hook at its tip.

Tests (test/animalHeads3.test.js): at the close rung every eyed species' pupil (its iris's middle) and cornea before the
head's surface along the eye's axis, its pupil smaller than its iris however wide it opens, nothing dark of the eye wider
than its ball (merged, as the Rig's stand-in and the world draw it), the eye ring on the eye's axis and round it; a
bird's nares out of its head's feathers, its cere no wider than its beak. Close-ups:
`/?mode=rig&pick=sp:<species>&closeUp=animalHead`; the primates `/?mode=rig&pick=cr:<gorilla|chimpanzee|macaque|capuchin|langur>&closeUp=animalHead`
(before, a `cr:` pick was undone by the Rig's selection kept in this browser once the stage was up, editor/editor.js
`urlRigKind`; the stage frames a creature's region at its bones, rig/stage.js `frameCreatureCloseUp`).
**Files:** `render/creatureFace.js`, `src/files/rules/creatureFace.json` (`fit`, the cat's `eye.max`),
`editor/editor.js`, `rig/stage.js`; test/animalHeads3.test.js.

### Close-up links (WP-RIGCLOSEUP)

FEAT-470, round 432 (the lead's shots after WP-ANIMALEYES). Three things seen on the close-up links:

- **`?pick=sp:horse&closeUp=animalHead` showed the whole horse** on the workbench item "horse" with its hit-zone boxes
  and bone markers. The cause: since WP-ANIMALEYES the editor puts no selection of its own over a `?pick=`
  (rig/rigItems.js `rigAskedByUrl`, which editor/editor.js `urlRigKind` reads), so the horse stays on its own rig item,
  horse.rig.json's (a breed's or a species' pick that is a rig's own entry pins the workbench on it: rig/rigItems.js
  `ITEM_PICK`, `dog:shepherd` → dog, `sp:horse` → horse). The stage gave that item a machine's kind (rig/stage.js
  `kindOfItem`: 'parts'), which has no animal close-up row, and `?closeUp=` waited for an animal's workbench in vain.
  Before, the editor's selection put over the pick had let that pin go by chance. Now such an item has its stand-in's
  kind (`rigItemStandInKind`: horse → animal, dog → dog), so the close-up opens on the workbench as for every other
  species (which have no rig item of their own and use the animal's).
- **`?pick=cr:gorilla&closeUp=animalHead` had the outlines over its face** (hit-zone boxes, joint markers, the green
  bounds box). A creature's workbench item is its rig file's (the apes', a creature's layout with no close-up row),
  so the stage frames its region itself (`frameCreatureCloseUp`) and the workbench never said to hide the outlines.
  Now the stage keeps them hidden while the camera is on that region (`creatureQuiet`), unless Damage on click is on,
  the workbench's ✏ Outlines is pressed or a section of rigLayout.json `closeUp.outlines.backFor` (the hit zones, Hit
  damage, Skeleton & IK, View) is opened. Damage on click also brings the outlines back in a person's or an animal's
  close-up (where to click is seen).
- **The clip timeline and the Force box along the bottom** (the hidden soldier's "Force · idle"): out of an animal's
  or a creature's close-up (the stage root's `closeUpOn` class while a region is framed, with `standin`); Whole brings
  them back. A person's close-up keeps them.

Close-ups to check: `/?mode=rig&pick=sp:<horse|deer|cattle|goat|sheep|fox|boar|elephant|tiger|eagle>&closeUp=animalHead`,
`/?mode=rig&pick=dog:shepherd&closeUp=animalHead`, `/?mode=rig&pick=cr:gorilla&closeUp=animalHead`. **Files:**
`rig/rigItems.js` (`rigItemStandInKind`, `closeUpRouteOf`, `rigAskedByUrl`), `rig/stage.js`, `editor/editor.js`;
test/rigCloseUpUrl.test.js.

### Brow whiskers, the pupils by the mood, a bird's blink (WP-ANIMALFACE2)

FEAT-470's left, round 450. Three things a face does close up, by the same code (`render/creatureFace.js`) and its data
(`src/files/rules/creatureFace.json`):

- **The brow whiskers** (the supraorbital vibrissae) of the cat, the lion, the tiger, the leopard, the dogs (every breed,
  by `as`), the fox, the rabbit, the squirrel and the mouse (`species.<sp>.browWhiskers`): a short row of long hairs over
  each eye, drawn as the muzzle's whiskers (tapered tubes in their colour). Each hair's root is on the head's own surface
  at the brow's height (`at[1]` × the eye's radius over its middle), where a ray out to the side and forward meets it (a
  figure's eye ball bulges out of its head, so the skin straight over its middle lies inside the ball); it leans up and
  out (`dir`), fanned along the row (`spread`), arched back and drooping a little to its tip, `len` × the eye's radius
  long. On a hoofed beast's or the fox's skinned head they are found on its hide, once for its template. **The closest rung
  only** (`lodMax` 0): their own material (`userData.faceLod`), so merged they are their own draw, hidden at the near rung
  where the muzzle whiskers still show (`creatureFaceLod`).
- **The pupils by the mood**, × their width by the light: `moodPupil` by the species' pupil kind (`mood.pupil.slit |
  round | bar`, an `eye.mood` over it): 1 + the strongest of fear, alertness, anger and joy each × its own, + rest × its
  own (calm narrows them), within [min, max] and never past the iris. A cat's slit opens to a near disc in fright (as
  before: 1 + 3.5 × the stronger of fear and 0.4 × alertness), a dog's or a big cat's round pupil less, a goat's or a
  horse's bar a little. The mood: the creature's own (sim/animalLife.js `c.mood`: the dogs, the cats, the fox), else read
  off what it does (`moodOf`, `mood.state`: afraid fleeing or scared, alert, angry charging, excited at a run, calm lying,
  sitting or grazing, at rest asleep); an ape's or a monkey's expression (render/apeFace.js `apeFaceState`) as a mood
  (`mood.expressions`). The cat's own pupils are posed by it (render/animals.js `poseCatMood`); the made ones (a dog's, a
  big cat's, a hoofed beast's) and a bird's are eased (`creatureFaceMood`, `mood.tau`) and scaled with the light
  (`creatureFaceLight`), while the close face is drawn.
- **A bird's nictitating membrane sweeps across its eye as it blinks** (`eye.membrane.blink`: every 2.5 to 7 s, 0.28 s
  across and back): from where it rests folded in the eye's front corner (towards the beak) its edge, bowed as at rest,
  goes over the cornea to its back edge and returns (`membraneFill`: its rows' points spread from the edge to the limbus
  on the cornea's dome, its normals the dome's). Its vertices are rewritten for the frames of a blink, in its share of the
  merged face draw (`F.faceMerged`, render/animals.js `mergeCreature`) or its own geometry; asleep or dead it rests. The
  bat has none.

The Rig's stand-in plays its close face live as the world does (rig/standIn.js `animalPoser`'s `face`: the pupils by the
light and the mood, a bird's blink), and `?mood=fear|calm|alert|anger|joy` shows a mood (`benchMood`, the rules'
`mood.bench` presets). Close-ups: `/?mode=rig&pick=sp:cat&closeUp=animalHead` (brow whiskers),
`…&mood=fear` against `…&mood=calm` (the pupils), `/?mode=rig&pick=sp:crow&closeUp=animalHead` (a blink every few
seconds). **Files:** `render/creatureFace.js` (`browWhiskersGeometry`, `moodOf`, `moodPupil`, `creatureFaceMood`,
`creatureFaceBlink`, `membraneFill`), `render/animals.js`, `render/dogs.js`, `render/apes.js`, `render/monkeys.js`,
`rig/standIn.js`, `src/files/rules/creatureFace.json` (`mood`, `browWhiskers`, `eye.membrane.blink`);
test/animalFace2.test.js.

## Mice, snakes and birds

More species of the animal, with their own bodies, gaits and fears (sim/animals.js, render/animals.js):

- **Mice** (house mouse, wood mouse; in fur): keep to the walls and under cover, scurry in darts and freeze between
  them, sniff, sit up to wash their faces; frightened, they run for their nest (where they were set down) and stay in
  it till it is quiet.
- **Snakes** (adder, grass snake): a smooth tube of rings along the spine, skinned on a bone a ring and set each
  frame from where the body lies; scales and pattern in the fragment shader (a viper's zigzag and flank spots, a grass
  snake's black bars, yellow collar and chequered belly). They slither by a wave travelling back down the body as fast
  as the snake goes forward (`slither()`: sweep wider, beat quicker the faster it goes, so the body runs along its own
  track); they bask stretched out on warm stones and lie coiled. They feel a man's footsteps and slither off into
  cover; an adder a man comes too close to coils, rises with its head in an S and strikes (you: hit and slowed,
  `w.playerBitten`; an agent: hurt), but never follows him. Alert or standing its ground it tastes the air: its forked
  tongue flicks out and in by the snake's tongue set's flick (its time, pause and the tines' flicker:
  [tongue sets](../people/hair-and-faces.md#tongue-sets)).
- **Birds** (crow, gull, pigeon, buzzard; in feathers: the body an egg of small scallops, each wing an arm and a
  hand, the coverts in rows, the flight feathers' tips rounded and a crow's or buzzard's hand fingered, the underside
  seen from below; a gull's black wing tips, a pigeon's bars and green neck, a buzzard's dark wrist): they walk (a
  crow hops), peck, preen, perch on walls, roofs and branches; take off beating hard, flap, glide, land flaring with
  the tail spread and legs reaching; a buzzard soars in banked circles high up. A flock (the birds of one object)
  lifts off together at a shot or a man close, wheels round and settles elsewhere; now and then it moves on by itself.
  Feathers close up: [Feathers](animal-life.md#feathers); their eyes, eye rings, membranes, nares and ceres close up:
  [the last families' faces](#the-last-families-faces-wp-animalheads3).
- **Cost**: far from the eye (`w.eye`: you or the camera) an animal thinks less often (every 2nd to 16th step, its
  time saved up; a bird in the air glides on between); the drawing builds a creature only once it comes within sight,
  its fur in fewer shells and without a shadow farther off, and none at all beyond its kind's distance (a mouse 30 m,
  a bird 140 m).

**Use:** *Wildlife* (mice along the wall, an adder on its stone, a grass snake, pigeons, crows, a buzzard). The
*Fantasy world* (`?scenario=fantasy`): cats, pigeons, crows and gulls in the village, mice in its houses and the
smithy, crows and pigeons at the castle, squirrels and rabbits in the forests, a tiger and grass snakes in the great
forest's rainforest by the river, adders on warm stones, buzzards over the mountains.
**Files:** `public/library/models/animal.json`, `sim/animals.js`, `render/animals.js`.

## Deer, wild boar, a fox, horses, cattle and sheep

The hoofed animals and the fox (public/library/models/animal.json kinds `ungulate` and `fox`): red deer (the first of a herd a stag
with antlers, *Males*), wild boar (a tusker), the red fox, horses (bay, chestnut, dapple grey, black; *Saddled*),
cattle (Holstein, Hereford, a brown cow), sheep (white or black-faced; a ram with curled horns), goats (Saanen,
chamoisée, Toggenburg, black; a billy with longer horns and beard: [goats](#goats)).

- **Bodies** (render/beasts.js): skin over a skeleton. The torso and neck one surface lofted through cross-sections
  (width, depth over and under its line, squareness) from the buttock along the back to the withers and up the crest;
  the head another (poll, jowls, face, muzzle); each leg a tube through its stations (forearm and gaskin muscle, knee,
  hock's point, slim cannon, fetlock, pastern) into a hoof (whole or cloven) or a fox's paw; cupped ears; the tail.
  Each vertex weighted to its bones (two near a joint, the top of a leg to the body). Coat colours laid on by place
  (a deer's pale rump patch and belly and darker neck; a horse's black points, mane and tail, blaze and socks; a
  Hereford's white face; a fox's white bib, black stockings and white brush tip; a sheep's face), a Holstein's patches
  and a dapple grey's dapples in the shader; fur in shells (sleek on a horse, bristly with a dorsal crest on a boar,
  curly clumps of lumpy wool on a sheep, long streaks in a mane and tail). A bare hide (an elephant's: its groom in its
  library entry all shorter than the hoofed rig's `bareBelow`, rigs/animals.rig.json) has no shells at any distance, only
  the hide itself (FEAT-322, render/beasts.js `coatIsBare`); near the camera guard-hair cards over the shells, by region from the species' coat in its library entry (FEAT-334, [the guard-hair cards](../people/hair-and-faces.md#grooming-hair-and-a-creatures-coat)), and none on a bare hide; the shells by the kind's groom in its entry (each region's length, density, tip and the way it lies: [fur](fur.md#each-kinds-groom), WP-FUR). The plain parts are one more draw: hooves,
  eyes, noses (nostrils, a cow's wet nose, a boar's disc), antlers (beam and tines), horns, a ram's spiral, tusks, a
  horse's saddle cloth, saddle, girth, stirrups, bridle, bit and reins.
- **Look**: a physical coat with a sheen (short hair catching the light along it), a bump from the muscle's swell, the
  coat's lie and, on a sleek coat, veins (a height field in the shader, its normal from screen derivatives); a mane's
  and tail's long hair stirring as it moves; never quite still standing (weight shifting, head and neck moving).
- **Cost**: each species' geometry read once per coat, sex and tack and shared (each animal its own skeleton): two
  draws a creature, fewer shells and no shadow far off, none past 240 m (a fox 110 m).
- **Gaits** (`gaitOf`): walk (four beats), trot (diagonal pairs), canter (three beats, rocking), gallop (rotary; the
  spine flexing on a deer, fox, boar; a moment of suspension), the fore knee and hind hock folding as each leg swings.
- **Acts**: grazing (head down, chewing, a step at a time), rooting (a boar), looking up, alert (head high, ears
  forward; a hind stamps, a deer's tail goes up, a horse snorts), lying with legs folded under (cattle chewing the
  cud), a horse dozing on three legs, a stag's bellow, a boar's charge (head low) and its tusks, a horse rearing; a
  fox stalking low, its mousing jump, sitting, curled up asleep, eating.
- **Herds** (sim/herds.js): the animals of one object graze together a step at a time, mostly towards a point in their
  range the herd drifts to, back to the others when one strays (`herdR`), a body's length apart. One frightened alarms
  the rest, who take flight a beat later the farther off they are; they flee together (away from the fright, along the
  herd's heading) at a gallop while it is close, then canter, trot, and at `fleeTo` stop and look back. Deer flee far
  and early; sheep bunch; cattle and horses only move off when you are close. They step round what is in the way and
  veer when stuck (no path search: a herd in flight costs ~14 µs an animal a step). Their fears: people (sight, smell
  with the wind, hearing), a shot or blast, fire and smoke, a wound. A noise that comes again and again from one place
  (the siege field's catapult) they grow used to: after the third, past 8 m, they only look up.
- **A boar charges** when cornered (its ways off blocked, or stuck in flight with you close), when come on suddenly at
  close quarters, or when wounded with a man near: at a gallop, head low; its tusks hit you (`w.playerHits`, `'gore'`)
  or hurt a man and knock him down a moment; then it runs on. Soldiers who see it coming shoot (sim/animals.js
  `defendAgainst`). The gore is the beasts' rig file's (public/examples/rigs/beasts.rig.json: the `tusks` contact on
  the head, 0.9 m ahead at its size; the `gore` clip's strike track: margin 0.4 m, harm 28, the man's stun 1.2 s, a
  hit on your legs), compiled by sim/rigForces.js into sim/herds.js `GORE`; test/beastForces.test.js holds it to
  test/fixtures/beastForcesGolden.json.
- **The fox** is shy: it slips off to cover from people. It hunts mice and rabbits: patrols its range at a trot,
  stops, listens head cocked; on a mouse it stalks low to ~2.5 m and makes its mousing jump onto it from above (the
  mouse may hear it and dart into its nest); a rabbit it stalks to ~8 m and rushes (the rabbit bolts zigzagging for
  cover). Caught prey is killed and eaten (`animalCaught`); fed, the fox rests. Mice and rabbits keep away from a fox
  about (one stalking them they notice only close, by chance).
- **Riding a horse** (ai/riding.js, player/horseRide.js): E by a saddled horse and you are up; W/S a gait up or down
  (halt, walk, trot, canter, gallop), A/D the reins (tighter the slower, on the spot at a halt), V your eyes or from
  behind, E get down on its near side. It follows the ground and refuses what it cannot step up; a shot, a blast or a
  fire close spooks it (rears and bolts a moment), and one who has not learnt to ride (Skills › Vehicles › Riding a
  horse) may be thrown. A man rides only if he has learnt to (`mayRideHorse`).

- **On a slope or a bank** (AAA-23 stage 1): near ones (their nearest level) have each hoof put on the ground under
  it, the body (pelvis and chest) pitched up or down the slope by the fore and hind feet's ground and lowered to it,
  the head kept up by half of that, each leg reaching its hoof (rig/beastGround.js; numbers src/files/rules/groundIK.json
  `beasts`; [the animation editors: feet on uneven ground](../editor/animation-editor.md#feet-on-uneven-ground)).
  Stage 2: each leg joint within its range (since WP-ANIM3, round 295, each kind's own rig file's `jointRanges`, an
  entry beside each joint: [each kind's joint ranges with its joints](../editor/animation-editor.md#each-kinds-joint-ranges-with-its-joints);
  a leg that must be shorter folded as its gait folds it first); the dogs, cats, big cats, rabbits, squirrels and
  mice with their paws on the ground too, each leg of two parts bent in its own plane within its own rig's ranges
  (rig/beastGround.js `groundParted`). All of them only at the close rungs of detail (groundIK.json `lod`: [by the rung
  of detail](../editor/animation-editor.md#by-the-rung-of-detail)).

- <a id="dying"></a>**Dying** (WP-BEASTLIMP, AAA-23): a beast killed in play goes limp on its own ragdoll (its rig
  file's, [the beasts' ragdolls](../physics/rigid-bodies.md#the-beasts-ragdolls); render/beastLimp.js, as a man goes
  limp when he dies: operator/ragdoll.js). Its death clip plays its first frames on its feet (`clipDelay` s), then the
  ragdoll is built from the pose its bones are in and pushed by the blow (sim/fear.js `hurtAnimal` keeps it:
  `a.killHit`, where it came from and its damage; its upper parts nudged the same way so it goes over); one hit hard
  (`hardHit`: a head shot, a blast) goes limp at once from the pose it was in alive. Each of its skinned bones (the
  horse, deer, cattle, sheep, goat, boar, fox, elephant) or a cat's, a big cat's, a rabbit's or a squirrel's parts follows the ragdoll body the rules' `maps`
  give it, held to it as it was at the hand-over (no pop); the jaw, ears, hooves and the tail's tip keep their pose on
  their parent. Come to rest (every part slower than `settle.speed` for `settle.time` s, or `settle.maxAge` s) it is
  frozen: it holds still where it lies and its bodies leave the physics world. No more than `max` limp at once (one
  waiting in its clip counts); the next, one beyond `range` m, one dead when its scene began, a fitted body of the
  library and a beast with no rig file (a mouse) keep the death clip on its side as before. The tiger, the leopard, the
  lion, the rabbit and the squirrel go limp on their own ragdolls since WP-RAGDOLL6 (rigs/tiger, leopard, lion, rabbit,
  squirrel .rig.json; [the beasts' ragdolls](../physics/rigid-bodies.md#the-beasts-ragdolls)).
  The ragdolls lie on the world's voxels and its ground (VoxelGridCollider.fromWorld, as the dead men's); the sim's
  record does not move (a.p stays where it fell). Numbers: src/files/rules/beastLimp.json. Test: test/beastLimp.test.js.
  The working dogs go limp the same way under the same `max` ([working dogs: shot, and dying](#dog-dying), WP-DOGLIMP).

**Use:** `?scenario=pasture&walk=1` (*Pasture*: all of them and a saddled horse by the gate); *Wildlife* has a fox.
Fantasy world: two saddled horses at the village square's west end, cattle and sheep on the siege field, red deer in
the great forest's broadleaf woods and on its alpine meadow, a sounder of boar by the river, foxes in its clearings.
**Files:** `public/library/models/animal.json`, `sim/herds.js`, `sim/animals.js`, `render/beasts.js`, `sim/rigForces.js`,
`ai/riding.js`, `player/horseRide.js`, `rig/beastGround.js`, `render/beastLimp.js`.
**Limits:** you are not drawn in the saddle (the view from behind shows the horse alone); agents do not ride by
themselves (only mounted [cavalry](#knights-on-horses-the-king-on-his-elephant), which start mounted).
History: [PLAN3 phase Z](../../plans/history/plan3-m-az.md#phase-z--birds-and-other-animals)

### Goats

WP-GOAT (AAA-10): a herd of goats, *Animal › Species › goat* (the first a billy, the rest nannies; *Males*). Their
numbers are in `src/files/rules/goat.json`: the species (0.7 m at the withers, 55 kg, its gaits, senses and herd; it
jumps up 1.5 m and leaps down off a height as a cat does), its breeds' coats and its days in the herd.

- **Breeds** (by seed, or *Coat*): Saanen (white, a pink nose), chamoisée (bay with a black dorsal stripe, belly, legs
  and face), Toggenburg (fawn, white stripes down the face, a white muzzle and white socks), black. Their markings are
  the coat's `marks` in the rules file, laid on its hide by place when its body was made.
- **Body**: its figure `public/library/objects/creatures/animals/goat/figure.glb`, a variant each breed and sex,
  drawn as the other hoofed beasts are (render/beasts.js). It was made by
  `scripts/creatureFigures/makeGoat.mjs` from `scripts/creatureFigures/bodies/goat.body.json`, with the hoofed beasts'
  old lofting builder from git. The body is lean and deep-bellied, with slim legs and cloven hooves, a long straight
  face and lateral ears. Its eyes are amber with a level slit pupil, and its tail is carried up. Both sexes have short
  ridged horns swept back (a billy's longer). The beard is long hair on its jaw (a billy's longer), stirring as it
  moves and chewing with the jaw.
- **Coat** ([fur](fur.md#each-kinds-groom)): coarse guard hair in locks. Each coat's groom is in its library entry:
  3.5 cm on the trunk, longest along the spine (the mane region, 4.5 cm) and in the skirt under the belly; short on
  the legs and the face. The tail's hair is carried up (groomFlow). The guard-hair cards and the shells read it.
- **Its days** (sim/herds.js `goatAct`): it grazes, but browses as much. To browse it walks up to a shrub's or a
  tree's lowest twig in reach (`browseSpot`: within 8 m), faces it and puts its head up into it, chewing. For a twig
  out of reach it rears up on its hind legs, its fore legs folded and its hind feet where they stood (`a.rear`). It
  climbs onto something higher near it (`climbSpot`: a rock, a wall's top, a ledge, 0.35–3 m up within 9 m), leaping
  up what is in the way, and stands up there to look out a while; it leaps down when the herd moves on. Frightened, the
  herd flees together as the others do.
- **Poses**: the browse and the rear are the hoofed rig's tuning (`public/examples/rigs/animals.rig.json` hoofed:
  `browse`, `browseUp`, `browseRear`, `browseLift`, `browseBack`, `browseFore`, `browseHind`; its graze `graze.goat`).
- **Library**: `creatures/animals/goat` (its mesh at rest, two levels, a fitted four-legged rig on its own gait (`like`
  goat, FEAT-215: walk, trot, bound; see [fitted beasts](#fitted-beasts-moving-as-their-own-kind)),
  pieces, hit zones, its coats and groomFlow), made once by `scripts/creatureFigures/goatObject.mjs`. Its feet for
  its prints are in `src/files/rules/beastTracks.json` (`scripts/beastFeet.mjs`).

**Use:** *Pasture*: five goats by the two boulders at the wood's west end. They browse the wood's edge and climb the
boulders.
**Files:** `src/files/rules/goat.json`, `public/library/models/animal.json`, `sim/herds.js`, `render/beasts.js`,
`scripts/creatureFigures/makeGoat.mjs`, `scripts/creatureFigures/goatObject.mjs`. **Tests:** `test/goat.test.js`.
**Limits:** a goat's breed is its coat (no mixed coats, no polled or long-haired breeds). Its groom is its breed's (a
billy's coat no longer than a nanny's). It browses twigs, not the leaves of a crown it cannot reach, and does not
rear against a trunk. Climbing finds a top by looking round, not by a path up a cliff: it leaps up only what is at
most its jump at a time.

## Elephants and eagles

- **The war elephant** (species `elephant`, a forest elephant's build, as Hannibal's): 2.8 m at the shoulder, its back
  sloping to the rump, a deep sagging barrel, pillar legs with toenails, a short neck, the great domed head, tusks; its
  skin a net of creases (colour and bump, deeper across the legs and trunk), nearly bare. Its **trunk** is a chain of
  four bones posed by inverse kinematics (cyclic coordinate descent in the trunk's plane): down to the grass and up to
  its mouth as it feeds, raised and out when it trumpets or charges, otherwise hanging and swinging. Its **ears** fan
  slowly, spread wide when alert, trumpeting or charging, lie back in flight. It walks and **ambles** (`gaitOf`: never
  a trot or gallop); its herd grazes, dozes standing; alarmed it trumpets (`w.events` `trumpet`: audio/sound.js
  trumpet, a brassy blare rising and breaking). Fire panics it.
- **The golden eagle** (species `eagle`, a bird): soars on thermals in wide circles high up, perches on high rocks and
  dead trees, keeps to its eyrie (*Nest*: a ring and bed of sticks where it is set). Soaring it looks for prey
  (`eaglePrey`): a rabbit in the open within 60 m, or over water now and then a fish at the top; it **stoops** (wings
  half folded, 2.4 × its cruising speed) and takes it (the rabbit may see it coming and bolt for cover; then it pulls
  up), eats a rabbit where it took it (leaving it if a man comes near), rises with a fish; fed, it does not hunt for a
  few minutes.

**Use:** Fantasy world: golden eagles over the great forest's peaks and the temple's mountain; war elephants in the
king's procession (below).
**Files:** `public/library/models/animal.json`, `sim/animals.js`, `sim/herds.js`, `render/beasts.js`, `render/animals.js`, `audio/sound.js`.

## Knights on horses, the king on his elephant

A *Cavalry* object (public/library/models/cavalry.json); sim/mounts.js rides them every step.

- **Knights** (archetype `knight`: great helm, plate, surcoat; the riding skill) on **barded horses** (a caparison in
  their colours to the knees with a gold hem, a steel chanfron; render/beasts.js), each with his **lance** and
  **shield** on his horse's frame (bones of their own: the lance carried upright, couched level in a charge). A knight
  is drawn in the saddle in his riding clips (operator/rig.js `horseClipPose`: *horseRide*, reins low over the
  withers; *horseLance*, leaning in, the lance under his right arm; *horseSword*, a cut from the saddle); far off,
  seated. His own AI (ai/enemies.js) leaves him be while he rides.
- **The king and his archers in a war elephant's howdah**: a red caparison with a gold hem, the howdah a timber tower
  with a gold-crenellated rail and a canopy on four poles, held on by girths; the king (archetype `king`: a gilt crown
  with points and a ruby, a crimson robe to the ground with an ermine collar, gilt armour) and his archers stand at its
  four places, turned and carried with it.
- **A group** (one object's) rides its **route**: knights in a column of twos, elephants in single file, each keeping
  its place behind the one ahead (hurrying when behind, waiting when ahead). A foe near (men of another *Side*; you, if
  *Hostile*) and it **charges**: knights at a gallop, lances couched from 45 m; the lance strikes (a man badly hurt and
  knocked down, you hit; the lance broken), on past him, about, and at him with the sword from the saddle, alongside.
  Elephants at their amble, **trampling** who is under their front, the archers in the howdahs loosing at him.
- **Fear**: a shot within 25 m or a fire near makes a horse shy (rears and bolts a moment) and it may **throw its
  rider** (one who has learnt to ride 12 %, one who has not half the time): he is down beside it, hurt and stunned,
  then fights on foot (his own AI: a knight with his sword); the horse runs loose, an animal of its herd again. A noise
  repeated from one place (a catapult) they grow used to. A fire near a war elephant panics it: it runs **amok** at its
  amble, swerving, trumpeting, trampling friend and foe, its riders clinging on, for 20–30 s.
- A rider killed falls off. Cost: twelve mounts in a charge ~1–2 ms a step.

**Use:** *Pasture*; Fantasy world: the king's procession up and down the village square on the castle road (two war
elephants, the king and archers in the first's howdah, two knights riding escort), a patrol of knights on the siege
field.
**Files:** `public/library/models/cavalry.json`, `sim/mounts.js`, `render/beasts.js`, `operator/rig.js`, `ai/enemies.js`.
**Limits:** you are not drawn in the saddle; agents do not mount by themselves (they start mounted); a cavalry group's
route is not turned with its object.

## Tack on animals (FEAT-461)

A dog wears a **collar**, a **leash** and a **harness**. A horse wears a **saddle** (its pad, seat, flaps, girth,
stirrup leathers and irons), a **bridle** with its bit, **reins** and **saddlebags**. They use the people's kit tools:

- **What it wears** is its kit's gear (ai/agentKit.js `normalizeGear`): `tack` (a list: collar, leash, saddle, bridle,
  reins), `lead` (auto, hand, post, loose), and its `cloth` (the harness) and `bags` (the saddlebags) as before. The
  tables are in public/library/tables/kit.json (`animalTack`, `animalLeads`). A lead without its collar or harness and
  reins without a bridle are not drawn. A saddle makes a horse rideable (`a.tack`, ai/riding.js).
- **Where you set it:** the 🦴 Rig, Gear & loadout of a dog or horse agent (the *Tack* group: checkboxes and where the
  lead goes; saved with the agent, carried by the creature it becomes: ai/agents.js `tackOwn`, sim/companions.js). A
  placed *Dog* or *Animal* object has the *Tack* params `kit` (words: "collar, leash", "saddle bridle reins
  saddlebags") and `lead`; *post* places a wooden post in front of it (src/files/rules/animalTack.json `post`). In 📦
  Objects a horse or dog creature entry has a *Tack* row (its entry's `wears.tack`); *+ Place* puts the animal down
  wearing what is ticked. The assistant sets it with `setAgentKit` (`kit.gear.tack`, `kit.gear.lead`).
- **The objects** are 📦 library objects made from numbers (scripts/bakeAnimalTack.mjs, CC0): `kit/tack/dog-collar`,
  `kit/tack/dog-harness`, `kit/tack/dog-leash`, `kit/tack/horse-saddle`, `kit/tack/horse-bridle`,
  `kit/tack/horse-reins`, `kit/tack/saddlebags` (kit.json `kitObjects.tack`, `animalCloth`, `animalBags`). Each strap is
  a sheet laid on the body where rays meet its skin. Each piece is named for its bone ("Collar @neck", "Reins
  @head~neck2~neck~chest"); "(small)" pieces (buckles, rings, the tag) are on the close level only. An edit in 📦 Objects
  is worn at once (operator/wornObjects.js).
- **Fitted and moving with it** (render/animalTack.js): on a dog, skinned to its parts' nodes (body, neck, head),
  scaled by its breed's withers and size, and grown round the neck or chest by the breed's build and fur
  (animalTack.json `kinds.dog`). On a horse, skinned to its figure's bones, a piece on several bones blended by
  distance. The old saddled horse variant of the figure is no longer used for horses; the kit draws it (an old
  scene's `tack: true` horse wears saddle, bridle and reins).
- **The lead and the reins are lines** of the one line simulation (sim/animalTack.js, sim/lines.js; drawn by
  render/ropes.js). A dog's lead runs from its collar's ring to its handler's hand. Past `letGo` m the hand lets go
  (the event `leadSlipped`), the lead trails, and it is clipped on again when the dog is back at heel. Ridden, each
  rein runs from its bit ring to the rider's hand on its side, held `lines.reins.hold` m from the bit, the bight
  hanging between his hands. Tied, to the post. A tied animal stays within reach of its post. The lines are made within
  `lines.sim.within` m of the eye. Further off, or with nobody holding them, the lead hangs from the collar and the
  reins rest on the neck as part of the object.
- **A horse led on foot** (WP-TACKREINS): a horse following its handler (a man's companion: sim/companions.js) with
  its lead `auto` or `hand` has its reins off its neck, their middle in his hand on its side, and walks at his
  right (`kinds.horse.ledSide`: he leads it from its left, as a horse is led; a dog keeps its heel on his left) at his
  shoulder (`lines.reins.led`: lat m out, back m behind, × its size; sim/animals.js `followStep` with
  sim/animalTack.js `ledOffset`) instead of a big beast's wider heel. `loose` keeps the reins on its neck.
- **The posed hands by rung** (WP-TACKREINS, `hand.posed`): a man who holds a lead or reins (`m.tackHold`, set by
  the simulation) drawn at his figure's close rung has his posed hands put on him each frame (render/enemies.js →
  render/animalTack.js `publishHands`: his hand bones as his clip and riding IK pose them, `grip` m on past the wrist;
  `m.handPose`). The lines hang from them while they are fresh (`stale` s). Further off: the reins go to the fixed
  point above the withers (`anchors.horse.hands`, `handGap` m apart), a lead to the rules' hand estimate.
- **A Dog placed with its lead** (WP-TACKREINS, `seek`): a dog with a leash, its lead `auto` or `hand`, at heel with
  no squad and no handler (a Dog from 📦 Objects' *+ Place* or the Scene with its default params) is taken by the
  nearest living man of its side within `seek.near` m (on foot, not another leashed dog's handler): it starts at his
  heel, its lead in his hand (sim/animalTack.js `seekHandler`). With no one near at its first look its lead is tied to
  the nearest post within `seek.postNear` m (another creature's post, or `world.tiePosts`); with none, it trails. A
  man of its side who comes near later takes it, untied.
- **Detail by distance** (animalTack.json `lod`): the close rung draws the full object with its small pieces, nearer
  and far rungs the lod1 level; past each item's `far` m (× its size) it is not drawn; shadows from the close and near
  rungs only. No Graphics switch.
- **Cattle and goats** (WP-TACK3): cattle wear a collar, a lead, the saddle (a pack saddle: cattle are not ridden),
  the bridle, the reins and the saddlebags; a goat a collar, a lead and the saddlebags (kit.json `animalTack` kinds,
  `kitObjects.animalBags`; their 📦 entries' `wears.tack`; a placed *Animal* of these species takes its `kit` and
  `lead`: animalTack.json `placed`). They wear the horse's objects, each vertex moved once onto their own body
  (`kinds.<kind>.like`), and a collar of their own, `kit/tack/beast-collar` (made on the horse's neck by
  scripts/bakeAnimalTack.mjs `beastCollar`, its ring under the throat: `anchors.horse.collarRing`). **The fit is by
  the species' own body measures** (sim/animalTack.js `fitPoint`, render/animalTack.js): each species' spine chain
  (its figure's bones hips, body, chest, neck, neck2, head and its muzzle) and its hide's cross-sections along each link
  (5 stations, 16 angles), measured by rays at its figure's trunk in its bind pose by `node scripts/measureTackFit.mjs`
  into src/files/rules/animalTackFit.json (generated; animalTack.json `fit` holds its numbers). A point on the horse
  keeps its link, how far along it and its angle round it; its height over the hide is kept in metres up to `fit.keep`
  (a strap's gap and thickness) and scaled by the two hides' ratio beyond it (a stirrup's drop) and under the skin (the
  bit through the mouth). Their anchors (the bit's rings, the collar's ring, the withers) and drape are the horse's
  fitted the same way (`kindAnchors`, `kindDrape`). Their lead is a lead rope (`lines.leadRope`, `kinds.<kind>.line`)
  from the collar's ring, held, tied or trailing as a dog's, slipped past `letGo`; led, they walk at their kind's
  `led` place by the handler (`ledSide`). Another hoofed species is added by a kind entry and a run of the script.
- **Every dog breed** (WP-TACK3): a breed without its own neck and chest numbers (`kinds.dog.breeds`) is fitted by its
  build, its kg over its withers cubed against the shepherd's (`kinds.dog.build`: sim/animalTack.js `breedFit`).
- **The lines draped over the body** (WP-TACK3, animalTack.json `drape`): a lead or the reins no longer pass through
  the animal. Each creature's line carries its body's proxy, a few capsules of its own (a dog: its back and neck; a
  horse: its barrel, neck and face; cattle and goats the horse's fitted to them), on `net.capsules`: sim/lines.js
  `stepNet` pushes every free point out of each, every substep, as it does a man's limbs for cloth. Only the line's own
  creature's capsules are tested (two or three per line, a line only within `lines.sim.within` m of the eye), so it
  stays cheap. Where the renderer has drawn the creature, the capsules follow its posed bones (`e.tackDrape`, put on
  it by render/animalTack.js while a line is drawn); elsewhere they are at its rest pose (sim/animalTack.js
  `drapeOf`). The head is left out: the bit's rings and the collar's ring are outside every capsule.

**Files:** `src/sim/animalTack.js`, `src/render/animalTack.js`, `src/files/rules/animalTack.json`,
`src/files/rules/animalTackFit.json`, `scripts/bakeAnimalTack.mjs`, `scripts/measureTackFit.mjs`,
`public/library/tables/kit.json`, `test/animalTack.test.js`, `test/animalTackReins.test.js` (the led horse, the
rider's hands, the placed dog), `test/animalTack3.test.js` (cattle, goats, the breeds, the drape).
**Limits:** see [known limitations](../known-limitations.md#animal-tack-feat-461).

### A knight's horse cloth (FEAT-465)

A knight's horse wears a cloth over the kit's saddle, bridle and reins: the **barding** (a cloth trapper to its
knees) or the **caparison** (a long cloth over its neck, its scalloped hem near the ground). Both are kit cloth like
the saddlebags: kit.json `animalCloth.barding` and `animalCloth.caparison`, their objects in `kitObjects.animalCloth`
(marked `heraldic`).

- **The objects** `kit/tack/horse-barding` and `kit/tack/horse-caparison` are made from numbers by
  scripts/bakeAnimalTack.mjs (CC0; animalTack.json `bake.horseBarding`, `bake.horseCaparison`). Each is one sheet,
  drawn on both sides (the library's fabric). It hangs from a line along the spine, a ring round the neck and the croup,
  with a slit for the tail. Each column runs down the skin to where the body is widest and then straight down to the
  hem, flaring a little. The saddle, girth, bridle, reins and bags lie over it.
- **Its colours and device** (sim/animalTack.js `tackHeraldry`, animalTack.json `heraldry`): the horse's own gear
  first (`clothColour` the field, `clothColour2` the charge, `clothDevice`), then its rider's (his kit's `overColour`,
  his tabard's or surcoat's colours and print: ai/archetypes.js `SCULPTS`), then its unit's side (`e.cav.side`), then
  the default. It is drawn as a repeated tile: the field, the device (cross, saltire, pale, fess, chevron, roundel or
  plain) and a band along the hem (render/animalTack.js `heraldryTexture`).
- **Detail by rung** (animalTack.json `lod`): at the close rung, within `lod.cloth.within` m and for at most
  `lod.cloth.max` horses, the cloth is **simulated**. It uses the cloth the people's clothes use (sim/clothDrape.js
  `LiveCloth` on the one line simulation). Its points below `liveFrom` move with the horse's motion and the wind,
  tethered to where its bones carry them; the horse's barrel, neck and upper legs are its capsules. Elsewhere at the
  close and near rungs the **baked drape** (object.glb) is skinned to the bones; far, the **lighter mesh** (lod1.glb).
  Shadows come from the close and near rungs. No Graphics switch.
- **Old scenes:** a knight's barded horse (`tack: 'barding'`, public/library/models/cavalry.json) wears the saddle, bridle, reins and
  barding by default (animalTack.json `old.barding`), as old saddled horses got the saddle. The figure's baked
  barding variant is no longer used for horses. The knight's lance and shield on the horse's frame are still taken from
  it, alone (render/beasts.js `knightArms`). Other species keep their figure's variants (the elephant's howdah).
- **Where you set it:** the 🦴 Rig's *Tack* group of a horse (Barding, Caparison, and its field, charge and device),
  the *Cavalry* object's *Horse cloth* (barding or caparison), the *Animal* object's `kit` words ("saddle bridle reins
  caparison"), and the 📦 Objects *Tack* row of the horse (its entry's `wears.cloth`). The assistant sets it through
  `setAgentKit` (`kit.gear.cloth`, `clothColour`, `clothColour2`, `clothDevice`).

**Files:** `src/sim/animalTack.js`, `src/render/animalTack.js`, `src/render/beasts.js`,
`src/files/rules/animalTack.json`, `scripts/bakeAnimalTack.mjs`, `test/animalTack2.test.js`.

## An animal tied to a person: on a leash or running free (FEAT-481)

The user (2026-12-31): "animal linked to person (option to either have it on the leash or freely running around the
person)". A man's companion (a dog first, any creature that walks) has a **link** to him: `heel` (at his side, as
before), `leash` or `free`. The link is a setting on the companion (ai/agents.js `normalizeCompanion`: `{ pick, side,
link, length?, radius? }`), carried by the creature spawned with him (sim/companions.js `companionCreature`: `link`,
`linkLength`, `linkRadius`; a dog's tack for it, sim/animalLink.js `linkGear`: a collar and the leash in his hand, or a
collar and no lead). Its behaviour is sim/animalLink.js `linkStep`, taken by a dog at heel (sim/dogs.js) and by an
animal following him (sim/animals.js `followStep`); its numbers are src/files/rules/animalLink.json.

- **On a leash.** It walks at his pace a little ahead at his side (`leash.lat`, `ahead`), closing on that spot at
  `follow` × the gap over his pace. Now and then it stops to sniff or stands a moment (`sniff.every`, `pause.every`,
  their durations `for`) until the lead pulls taut for `give` s, then trots after him; it sits when he has stood
  `sitAfter` s. It is never farther from his hand than the lead's length (`leash.length`, or the link's own within
  `lengthMin`..`lengthMax`): past it, the lead pulls it along (`leashGap`, `e.leashTaut`). The lead is drawn as a line
  of the one line simulation from the collar's ring to his hand (a dog's: its tack's, sim/animalTack.js, at the link's
  length; another creature's: sim/animalLink.js `stepLinkLines`, from its neck), drawn by render/ropes.js like every
  rope and cable. His hand holds it through the contact hook (sim/handContacts.js `touchHand`, kind `leash` in
  src/files/rules/handReach.json: the fist closed round the strap), at his side and drawn out towards the collar and
  down as the lead pulls taut (`hold.armOut`, `drop`, from `pullFrom` of its length): his arm follows the pull.
- **Free.** It ranges ahead of him while he walks (`free.ahead`, up to `spread` either side of his way), noses about
  there, and now and then comes back to his side (`back`). Past `turnAt` of its radius (`free.radius`, or the link's
  own) it runs back to him; when he has stood `comeAfter` s, or he calls it (`callAnimal`), it comes to his heel and
  sits; sat a while (`getUp`), it gets up to nose about near him.
- **Where you set it:** the 🦴 Rig's Agent › Companion, *With him* ([a companion at heel](../editor/rig.md#a-companion-at-heel));
  a 👥 group's member, its own animal ([groups](../editor/groups.md#a-group)); a placed person in the scene editor (the
  *Enemies* object's *Animal* params: `animal`, `animalLink`, `animalLength`, `animalRadius`; ai/animalLink.js
  `personAnimal`); the city's dog walkers ([parks](../people/city-and-crowds.md#parks-in-the-made-city-feat-479)).
- **Detail by distance:** the lead is simulated near the eye only (animalTack.json `lines.sim`), the hand drawn onto it
  at the close rungs (operator/handReach.js `lod`); the link's behaviour runs at every distance.

**Files:** `src/sim/animalLink.js`, `src/ai/animalLink.js`, `src/world/life/dogWalkers.js`,
`src/files/rules/animalLink.json`, `test/leash.test.js`. Limits: [known limitations](../known-limitations.md#an-animal-tied-to-a-person-feat-481).

## An animal as a group's vehicle: the elephant's howdah (FEAT-480)

The user (2026-12-31): "For the grouping also allow adding an animal as a vehicle for the people (eg. elephant with many
people on it in a "saddle")". A group of the [👥 Groups editor](../editor/groups.md#a-group) can ride animals as its
vehicle: an **elephant with a howdah** (a mahout on its neck and six riders on two benches) or **saddled horses** (a rider
each).

- **The howdah** is a 📦 library object, `kit/tack/elephant-howdah` (kit.json `animalTack.howdah`: kinds elephant,
  `rides`, `seats`; `kitObjects.tack.howdah`), made from numbers like the rest of the tack by scripts/bakeAnimalTack.mjs
  (`elephantHowdah`, CC0; src/files/rules/animalTack.json `bake.elephantHowdah`). In the elephant's figure's bind pose:
  its red quilt over the back (fitted by rays, blended over the hips, body and chest bones), two rope girths round the
  belly that hold it on, the wooden skids and floor, two benches across it with their cushions and back boards, the rail
  round it, the gilt canopy posts and the cloth roof (all rigid on the body bone), the mahout's neck pad and the rope
  round the neck his feet go under (on the chest and neck). Two levels as the other tack (its small pieces none). It is
  worn like any tack: an elephant agent's *Tack* in the Rig, a placed *Animal*'s `kit` ("howdah"), and the elephant a
  group rides wears it. The cavalry's war elephants (library/models/cavalry.json) keep their old baked howdah.
- **Its seats** are anchors on the elephant's bones (src/files/rules/animalTack.json `anchors.elephant`): `mahout` on
  the chest bone over the neck pad, `seat1` to `seat6` on the body bone over the two benches (front left, middle, right;
  back left, middle, right). Each frame the elephant is drawn, render/animalTack.js puts each anchor where its bones carry
  it, in the elephant's own frame (`e.tackLocal`): the riders rise and fall and sway with its walk and amble, and stay on
  it however it has moved since. Where it is not drawn (far off, a test, the server) the anchor's rest place
  (sim/animalRide.js `seatAnchor`).
- **How they sit** (src/files/rules/animalRide.json `seats`, `sit`, `astride`; sim/animalRide.js): the mahout astride
  its neck, his hips on the anchor, his feet down either side behind its ears (`astride.stirrup`, `knee`: the same IK as
  a horse's rider, sim/mounts.js `astrideOn(a, m)`, render/enemies.js `mountIK`), in his riding clip; the six seated on
  the benches in the passenger clip (`carSit`), their feet on the howdah's floor (`sit.drop` under the bench).
- **The group** (ai/groupRide.js): `behaviour.ride: { animal, count, seats? }` (only written where given). The animals
  are the rules' `animals` (elephant: species, coat, tack, seats, the most a group rides, health, kg). Its men fill the
  seats in order (the first of each animal its driver, the mahout), or as picked in the editor (`seats[i]`: the man on
  seat i, one seat each); the men left over walk. Placed in a scene, models/groupExpand.js puts the animals a few metres
  behind the group's place (`move.back`), each wearing its tack, and each seated man's record `rides` its animal
  (`seat` his seat); as the world is made sim/mounts.js seats them (`seatRiders`).
- **It goes** (sim/mounts.js, a mounted group of kind `ride`): the first animal along the group's route (its drawn patrol
  path, in the group's own frame, turned as it was placed), the others in file behind it (`move.gap`) or, for a line
  formation, abreast (`move.abreast`); it never charges (`move.charge`), though a fire still panics an elephant. The
  men on foot follow their leader.
- **In the editor**: the Behaviour section's *Ridden animal* (every squad, patrol and crew; not a drill or a ship's crew):
  the animal (none, the elephant with its howdah, saddled horses), how many, and a field per seat with the member on it
  (*In order* back to the default). Saved with the group, exported and placed with it.
- **In the scenes**: the pasture (`?project=pasture`) has seven travellers riding an elephant round by the old wall below the cattle
  (x 14–30, z 68–76: kept more than the deer's flight distance, 35 m, from their ground; WP-SUITEFIX2 moved it there from
  between the cattle and the deer, where the herd bolted to the pasture's far corner at the first step); the
  movie scene (scripts/movieScene.mjs) casts the *Elephant ride* group (src/files/rules/movieScene.groups.json) on a ring
  round the town.
- Tests: test/animalRide.test.js (the object and its bones, the seats on its back turned and moved with it, the seats
  following its posed body bone, the seats given out, a group's elephant ridden along a straight and a turned route with
  every rider on his seat, the editor's field saved and read back); test/pastureRiders.test.js. Limits:
  [known limitations](../known-limitations.md#an-animal-as-a-groups-vehicle-feat-480).

## Predators, and what scares them off

A tiger, leopard or lion set to hunt (and a shark in the sea: [Sea life](../weather/sea-life.md#sea-life)) goes for
agents (soldiers, guards, civilians: hurt through the same damage path as a round) and for you, **unless something
scares it off** (sim/fear.js). What frightens it is weighed against its **courage** (its species', bolder the hungrier,
less the more it is hurt: `courageOf`):

| threat (`predatorThreat`) | weight |
| --- | --- |
| fire near it (a flame, a burning area: the air grid's flames sampled round it) | 2.6 at 3 m, nothing past 12 m |
| a torch carried (its prey's, anyone's; your fire torch going) | 2.4 at 3 m, nothing past 15 m |
| a shot or a blast, by its loudness at the animal ((dB − 95) / 20) | a rifle at 20 m ~1.8, at 150 m ~0.9 |
| a wound just taken | 1.5 and more the worse it is hurt |
| a man shouting (Z in the walk-through; a soldier without a gun) | 0.7; 1.2 if its prey stands his ground |
| men together round its prey | 0.3 for each one more |

A tiger at moderate hunger (courage ~1.3) turns from a torch at about 8 m, from a rifle shot within ~60 m, from a
burning woodpile by its prey; a shout alone does not turn it. Turned, it **lets go, backs off facing the threat,
snarling** (a growl; teeth bared, a paw up: render/animals.js `snarl`), then circles off at ~22 m; when all has been
quiet a while (6 s) it **comes on again from where it has got round to** (another side), up to three times. A threat
far over its courage, or a bad wound, sends it off at a run, and it leaves that man be a while. **Soldiers who see it
coming** (charging, or close) take a moment, then shoot at it (a round can hit it: sim/wounds.js, its health down); a
flame trooper waves his torch; the rest shout (`defendAgainst`).

**Files:** `sim/fear.js`, `sim/animals.js`, `sim/wounds.js`, `render/animals.js`; tests: test/predators.test.js.

## Animals flee fire, smoke and noise

Every animal flees **fire** (a flame source, a burning area, a torch carried) and **thick smoke** (from upwind of it)
as it flees a man, each its own way (a squirrel up a tree, a rabbit zigzagging to cover, a mouse into its nest, a snake
into cover, a house cat bolting, a flock lifting off), and a **shot or a blast** scatters them; they stay away while it
lasts and come out again when it is quiet (`envNow`, five times a second). Fish scatter too
([Sea life](../weather/sea-life.md#sea-life)).

**Files:** `sim/animals.js`, `sim/fear.js`; tests: test/predators.test.js (a tiger attacks a standing man; turns from a
torch and comes again from another side once it is out; from a gunshot; from a burning area; a soldier shoots it; small
animals flee a fire and come out again).

## The forests' creatures: the giant spider, monkeys, songbirds

The Fantasy world's forests have their own life (sim/forestLife.js, stepped after the animals).

**Use:** `?scenario=spiderForest` (a small stand of pines and oaks with all of it, quick to build); the fog valley
`?scenario=foggyForest`; the Fantasy world.

### The giant spider

library/models/giantSpider.json places it; sim/giantSpider.js; render/giantSpider.js. It lives in the fog valley's forest: a
hunting orb-weaver with legs spanning 3.4 m (`span`), its lair a huge orb web strung between the two pines at the
stand's east end (2.5 × 4 m, from a hand's breadth over the ground to ~4 m up), its prey hanging wrapped in it
(`cocoons`).

- **Its body** is a point with a frame (forward, back, side) on what it stands on: the ground, a trunk (`w.trees`: its
  axis and radius at the height; back out from the bark, head up climbing, head down resting), its web (a plane
  between two trunks), its dragline (hanging head down, paying the line out), or the air (a leap, a drop, a fall). It
  goes from one to another by routes (over the ground to a trunk's foot, up the trunk, onto the web at its side, over
  the web).
- **Its legs**: eight, each coxa, femur, patella-tibia and metatarsus-tarsus. Each foot has its place (its rest spot in
  the body frame, led by the body's speed, put onto what it stands on: ground, bark, the web's plane); a foot too far
  from its place steps, lifted along its back, when its neighbours stand (an alternating tetrapod gait falls out of
  it); the joints by inverse kinematics (the ankle over the foot, the knee up, a two-bone chain between). A foot put
  down taps (on bark, silk or soil). Hanging or in the air the legs are drawn in, the front pair reaching; dead they
  curl in under it.
- **What it does**: waits at its web's hub, head down. Anything that walks into the web sticks (you, a soldier, a deer,
  a monkey climbing through; a man tears free after a few seconds): it feels the web shake and **rushes** over it. Off
  the web it **feels** things moving on the ground (9 m) and **sees** what is close (10 m): it **stalks** (low and
  slow, then a rush and a pounce) or, from its web, goes up the trunk nearest its prey's way and waits (**ambush**); as
  the prey comes under it, it **drops** on its thread onto it. It **bites** (venom: you slowed for 12 s and hurt; a
  soldier paralysed and hurt; an animal killed), **wraps** its victim in silk (2.6 s) and **drags** the cocoon back up
  to its web and hangs it there (you: carried in the silk, "THE SPIDER HAS YOU", then devoured). After a catch it rests
  ~50 s.
- **Its fears**: fire (a flame or burning area within 7.5 m, a torch within 5.5 m), and shots, blasts and wounds when
  they outweigh its nerve (sim/fear.js `predatorThreat` against its courage, hunger and wounds): it lets go of what it
  holds, hisses, gets down and runs, and keeps away ~14 s after it is gone. Air hotter than 140 °C at its body burns it.
- **It can be killed**: rounds hit it (`w.bigBeasts`: sim/wounds.js), 240 hp (~8 rifle rounds); it falls from its web
  or tree and lands on its back, legs curling up. Soldiers it comes for (or who see it close) shoot, wave torches or
  shout (`defendAgainst`).
- **Drawn**: the carapace (a low dome, the head raised, the fovea and striations) and swollen abdomen (the folium: a
  dark leaf with pale chevrons, scalloped edge; spinnerets), hairy (seven shells, strands by a hash, a velvet sheen);
  the legs as rigid instanced segments placed from the solved joints, bristling with spines, banded pale at the
  joints; eight glossy eyes that catch the light (faint eyeshine at night); chelicerae and fangs (opened to bite). The
  web as silk ribbons lit as fibres (bright where a thread meets the light at a right angle to the eye): frame,
  radials, capture spiral, the hub's mesh, a zigzag stabilimentum, guy lines to the trunks, crowns and ground, a tangle
  of barrier threads; it shakes where something is caught; dew in damp air; holes where something tore through. The
  cocoons: lumpy spindles of wound silk on threads; its dragline.

### Monkeys

library/models/monkeys.json (a troop); sim/monkeys.js; render/monkeys.js. Macaques in the fog forest's pines, capuchins in the
great forest's rainforest, langurs in its broadleaf woods.

- **The canopy**: per troop, once, a graph of the trees round its home: each tree's foot, the points up its trunk where
  its boughs leave it, a sitting place out along each bough; boughs of two trees linked within a leap (4.6 m, ±2.2 m up
  or down) or touching; the feet on the ground. A monkey goes node to node (Dijkstra by time): **climbing** a trunk
  hand over hand, **walking** or running a bough or the ground on all fours, **leaping** a gap on a ballistic arc, or
  (capuchins, langurs) **swinging**: hanging under the bough, a swing, let go and across.
- **Its day**: sits, eats fruit (hand to mouth), grooms the one beside it (a pair: one picking through the other's
  fur), calls (a contact coo), moves on through the crowns; now and then the troop comes down to forage round a
  tree's foot.
- **Its fears** (the troop looks round four times a second): a man close on the ground (9 m; up high a third of that),
  a shot or a blast, the giant spider hunting near (sitting in its web it is only watched), a big cat, fire: an alarm
  call (harsh barks) and all go up to the highest boughs (or a tree away from it) and watch till it is calm (16 s).
- **Curious**: stand still 4–14 m off and the boldest young one comes down to the bough nearest you (or the ground) and
  sits looking at you.
- **Drawn** (render/monkeys.js): sculpted as the great apes are (see
  [Water-shy animals, apes, sculpted monkeys](#water-shy-animals-apes-sculpted-monkeys)), over the apes' skeleton and a
  tail of five bones, posed by aims (render/monkeyPose.js: palms flat on the bough, feet planted as it walks, hand over
  hand up a trunk, the tail held in its arch). Coat in shells over the skin (render/apes.js `coatMaterial`, finer
  strands), colours by build (a macaque's olive-brown with a pink face and sitting pads; a capuchin's dark coat, cream
  face, throat and shoulders under a dark cap; a langur's grey with black face, hands and feet); face, palms and soles
  bare. Its face moves (render/apeFace.js: blinks, brows, lips, threat and calls, by distance and tier). Three levels of
  detail by `MONKEY_TIERS`; two draws a monkey near (its skin; its shells, instanced, over the coarsest level); the
  nearest `CAP` (24) drawn. Poses from the sim's anim and phase: walk, run (a bound), climb, leap, hang, sit, eat,
  groom, groomed, call, alert, dead.

### Songbirds

The animal's `songbird` (robin, great tit, chaffinch): small flocks in both forests' crowns, landing nearly always up
in a tree, flitting to another crown every 15–40 s, flushing at a shot or a man close. They **sing** at ease
(sim/forestLife.js: a `birdSong` event every 4–11 s from each one perched or on the ground within 70 m of the eye; three
times as often at dawn, none at night: [the day](animal-life.md#the-animals-days-years-and-moods)), quiet while they
watch you, a burst of alarm calls as they flush.

### Sound, cost and tests

- **Sound** (audio/forestSounds.js, from their events): the spider's taps (a tick on bark, a soft tick on silk, a pat on
  the ground), its chitter (fast dry clicks), hiss, bite, landing; the songs (a robin's warbling phrase, a great tit's
  "tea-cher", a chaffinch's descending trill and flourish; "tik" alarm calls); the monkeys' coos and alarm barks.
- **Cost** (node, `w.forestCost`): the spider's step (mind and legs at 30 Hz) ~0.17 ms a 1/60 s frame on average (rare
  spikes to ~25–30 ms while it drags: garbage collection); a troop of six ~0.06 ms (thinking a quarter or a sixteenth of
  the steps far off); the spider forest's whole forest-life step ~0.5 ms on average for a 0.2 s step. Drawn: the spider
  ~88,000 triangles near in ~13 draws (seven shells, the legs' baked shells and spines; four shells mid, the skin only
  far, hidden past 150 m; the web past 90 m, its dew only within 26 m).
- **Tests**: test/forestCreatures.test.js (the web between two trunks, its cocoons; it walks on its legs and climbs a
  tree; something walks into its web: rush, bite, venom, wrap, hung; an ambush from above on a soldier; it flees a torch
  and calms again; shot dead, it falls, legs curled; a troop moves between the trees and flees up them; the Fantasy
  forests have them; no NaN, drawn, cost bounded).

**Files:** `sim/forestLife.js`, `library/models/giantSpider.json`, `sim/giantSpider.js`, `render/giantSpider.js`,
`library/models/monkeys.json`, `sim/monkeys.js`, `render/monkeys.js`, `audio/forestSounds.js`.
**Limits:** the monkeys steal nothing (you carry no small items); the giant spider walks straight over the ground (no
path round rocks or walls), its feet find only the ground, the trunk it is on and its web (not branches), and it does
not leap from tree to tree; its web does not catch arrows or burn, and a cocoon cannot be cut open; a person caught and
hung in the web is devoured with no way out but someone shooting or burning it off them before; the bird and monkey
sounds are simple syntheses. The spider's look, its legs' poses, the web's silk shading, the monkeys' skinned bodies and
poses and the songbirds' coats are checked only in node (finite buffers, draw counts), not yet by eye in a browser:
tune them on first sight.
History: [PLAN3 phase BO](../../plans/history/plan3-ba-bz.md#phase-bo--the-forests-creatures-a-giant-spider-monkeys-songbirds)

## Water-shy animals, apes, sculpted monkeys

**Use:** `?scenario=apeGlade`, `?scenario=riverBank`, and the lab page `creatures.html` (the apes, the monkeys, a fish
school and its bait ball: `hunt=1`). The lab's two stages are files (FEAT-492, WP-PAGESCENES): public/library/stages/
creatureStudio.stage.json (the apes' and monkeys' ground, sky, fog, lens and each show's row) and fishReef.stage.json
(the reef's terrain and sea life as a scene file has them, the sea's murk, the sand, the hunt's circle), the URL's numbers
their `params` (src/files/pageStages.js `stageParams`), their backdrop put in by render/pageStage.js.

- **Afraid of water** (sim/waterShy.js): a species' `waterShy` depth (a paddle at most) bounds its range: its goals and
  ways stay dry; at the edge it stops, looks over, calls and goes along the bank; in flight it runs along the bank, not
  through it. Cats, lions, leopards, rabbits, squirrels, mice, sheep, monkeys on the ground and the apes are water-shy;
  deer, dogs and horses swim. `riverBank` stages it: a man walking the meadow drives sheep, rabbits, a cat and macaques
  to a stream, and none goes in.
- **Apes** (sim/apes.js; the `apes` object): gorillas and chimpanzees as a troop behind a silverback. He feeds a while
  and moves on, knuckle-walking; the troop follows and settles round him (sitting and feeding, carrying stems off,
  grooming, the young up a tree and down). Come close and he puts himself between you and them: rises, hoots, beats his
  chest, throws a torn-up branch, charges and stops short, slapping the ground; a shot sends the troop off, him last.
- **Sculpted bodies** (render/sculpt.js, render/apeAnatomy.js, render/apePose.js, render/apes.js; the monkeys on the
  same machinery: render/monkeyAnatomy.js, monkeyPose.js, monkeys.js — macaque, capuchin, langur, a five-bone tail):
  muscles, hands with fingers, a face with a mouth cut along its line and teeth (from a teeth set, `anatomy/teeth/ape`
  unless the variant names another: [creatures' teeth](../people/hair-and-faces.md#creatures-teeth-and-tongues)), eyes open on the iris (close up a human-like eye with its white, nostrils and lips over them:
  [the last families' faces](#the-last-families-faces-wp-animalheads3)); the coat as
  shells with a sheen against the light (render/apes.js `coatMaterial`). The sculpts are built in a worker
  (render/creatureSculpt.worker.js), coarsest first; the nearest built level stands in meanwhile. Detail by the tier
  (render/monkeys.js `MONKEY_TIERS`, from render/quality.js; distances × `creatureLod`).
- **The figure files hold sculpt prims**, not meshes: the prims a mesher melts (render/sculpt.js: ellipsoids and
  capsules, each with its blend, colour, fur, bareness and bone). The apes' and monkeys' `figure.glb`
  (creatures/animals/gorilla-silverback: silverback, blackback, female, young; chimpanzee: chimpanzee,
  chimpanzeeFemale, chimpanzeeYoung; monkey-macaque, -capuchin, -langur) has no geometry: `data.kind` `'sculpt'`,
  `data.bones`, and per variant a build `{ build (its numbers and colours), rest, prims, face }`. The anatomy modules
  keep the skeleton and read the rest (`apeVariant`, `monkeyVariant`); the worker is sent the variant with the ask and
  meshes it at the tier's grid. The scene waits for the figures (ApeRenderer, MonkeyRenderer `filesReady`). A build
  opens as an object by its variant: `creatures/animals/gorilla-silverback#female`,
  `creatures/animals/chimpanzee#chimpanzeeYoung`. objects/fileCheck.js `checkSculptPrims` checks such a figure (known
  prim types, bones among `data.bones`, finite numbers). Made by scripts/creatureFigures/makePrimates.mjs, held to the
  reference shapes by scripts/creatureFigures/cmpPrimates.mjs (removed 2026-12-30, in git history before then).

**Files:** `sim/waterShy.js`, `sim/apes.js`, `render/sculpt.js`, `render/apeAnatomy.js`, `render/apePose.js`,
`render/apes.js`, `render/monkeyAnatomy.js`, `render/monkeyPose.js`, `render/monkeys.js`,
`render/creatureSculpt.worker.js`, `scripts/creatureFigures/`.
History: [PLAN3 phase BY](../../plans/history/plan3-ba-bz.md#phase-by--water-shy-animals-apes-schools-of-fish),
[PLAN3 phase GY](../../plans/history/plan3-gr-hb.md#phase-gy--the-creatures-from-their-files-filescreatures)

## Riders seated as the world is made

Riders are linked to their mounts and placed in their saddles and howdahs when the simulation is made (sim/mounts.js
`seatRiders`), so the Edit world (not stepped) shows them riding (FEAT-297). A ridden mount is drawn as far as its rider.

## Riders astride

A man in a saddle sits astride it (FEAT-321): his hip joints' middle over the saddle, his feet in its stirrups down
either side by the horse's girth, his knees bent out round its barrel, clear of its body (its ragdoll's capsules in
rigs/horse.rig.json). The seat is the mount's rig's tuning, group *seat* (rigs/horse.rig.json: `seat.hips`,
`seat.stirrup` across and ahead at size 1 and its height under his hips, `seat.knee` the knee's way, `seat.thigh`
the stand-ins' thighs, `seat.clear` the tests' least gap); sim/mounts.js `astrideOn` gives it in the world, and
render/enemies.js puts his figure on it by IK over his riding clip (`mountIK`: in Play and in the Edit world alike).
His stand-ins sit astride too: the far crowd's figure with its legs apart round the barrel (render/crowdFigures.js,
add's `splay`) and the plain guard, not seated with their legs through the horse. An elephant has no saddle in its
rig: its king and archers stand in the howdah, over its back. A rider is drawn at the rungs a walker is at the same
distance (render/people.js): his full sculpt close up, his low figure farther off, never the far crowd (a rider has
no far form). Tests: test/rideAstride.test.js.
