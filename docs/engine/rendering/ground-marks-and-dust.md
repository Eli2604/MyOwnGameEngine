# One engine: the ground's marks and the dust off it (PLAN3 DT)

Every scene's ruts, tracks, prints and crushed grass are one field (sim/groundMarks.js, drawn by
render/groundMarks.js), and dust raised off the ground is one volume carried by the air (sim/groundDust.js, drawn by
render/groundDust.js through the media pass). PLAN3
[DT](../../plans/history/plan3-do-dz.md#phase-dt--one-engine-ground-marks-and-dust-volumes-shared-by-every-scene); the
[plan's "One engine"](../../plans/PLAN.md#area-sim). The settled layer on things is
[settled-cover.md](settled-cover.md).

## Who does what

| What | Done by |
|---|---|
| Ruts, berms, the water in them | **sim/groundMarks.js**, the one field (5 cm cells in 3.2 m tiles), drawn as relief |
| A tank's tracks | a track's whole run pressed with its grousers, pivot turns tearing it (`trackGround`) |
| A bike's track | one line, the tyre's width, its knobs |
| A boat's keel furrow | `stampStrip` |
| Everything that moves | **`stampMark(w, o)`**, the one stamp ([below](#one-stamp-for-everything-that-moves)): feet, hooves, paws, tyres, tracks, a keel, a body, a slide, a clod's scuff; the surface decides the mark |
| What a rigged thing presses into the ground | **the contact image** ([below](#the-contact-image-feat-246)): its parts at the ground (feet, hooves, a cart's wheels, a ball, a crate's base, a body) drawn into one image seen from below (pressure, traction, slip, motion), applied by the surface's rules; feet, bodies and slides go through it |
| Footprints | `footfall` prints on any soft ground and in snow, one list (`w.groundMarks.prints`; sim/mud.js keeps only the squelch) |
| Trodden grass | prints (grass laid flat in the sole's shape) and the field's crush; sim/trails.js the blades' own lean, kept for the guards who follow a trail |
| Grass torn to soil by wheels | sim/groundContact.js `wearGrass` (a voxel to soil); the field's crush and the berm's soil colour over it |
| Snow tracks and footprints | the same stamp: the snow field (sim/snow.js, drawn by render/snow.js) packed where each boot, hoof, paw, tyre and track comes down, a foot's print kept with the others on the packed snow; the marks field's relief skips where snow lies |
| Craters, fissures, scour | sim/groundEdit.js (whole voxel columns): the large scale; the marks are the fine scale on top |
| Dust off wheels, blasts, runners | **sim/groundDust.js**, a volume advected by the air, settling; render/groundDust.js |
| A spinning wheel's roost | an effect: dry, clods and stones as debris (they fly and land and are gone; a big one landing hard scuffs the ground through the stamp) and the grit as dust; wet, the mud spray (points, gone at the ground) |
| A blast's dust | impact.js flakes (`w.debris` dust ring), and off dry loose ground a cloud into the volume; sim/senses.js reads the volume (a bike's plume makes a man cough); the render-only puffs (render/tankFx.js, render/impactFx.js) left |
| Blowing sand | render/sand.js grains and `SandHaze` (the haze marched in the media pass) |
| A wind hose's dust | render/stirrers.js points |

## The ground's marks: sim/groundMarks.js

`w.groundMarks` (made when first needed, kept with the world: plain typed arrays, the save takes it as it is): `tiles`
(a Map of 64 × 64 cells of 5 cm; per cell `dh` the height off the ground as it was, in 0.1 mm, − pressed, + a berm;
`water` standing in it; `crush` 0..255 grass laid flat, ground scuffed, a wet tyre's mark on tarmac; `dust` laid on it;
`kind` the ground; `y0` its top), `prints` (each foot, boot, hoof, paw: place, heading, side, sole, depth, heel, toe,
scuff), and the wheels' `spray` and a boat's `wake`.

- **A vehicle** needs nothing of its own: sim/cars.js `groundWork` (every car, SUV, truck, bike and tank) presses each
  wheel's patch over the frame (`stampStrip`: to its Bekker sinkage on fresh ground, `add` deeper each pass, `dig` by its
  spin, the pressed soil heaped in berms beside it by the ground's looseness) with its tread (`treadOf(spec)`:
  `spec.tread`, else a tank's `grouser`, a trail bike's `knobby`, a bicycle's, an off-roader's `allTerrain`, a road
  tyre's `road`); braking hard it ripples the rut (braking bumps, growing lap on lap). A tank's track is pressed whole
  (rear point to front), and turning on the spot its ends tear the ground and heap it on the outside of each end's sweep.
- **A walker**: `footfall(w, st, p, dir, dist, dt, { weight, sole, speed, crawl, fight, legs, gauge })` each step
  (sim/simulation.js for every man, player/walk.js for you, sim/animals.js for the bigger beasts on four legs: hooves and
  paws): a print a stride, left and right, its depth by his weight on the sole's area into the ground (Bekker: dry sand
  ~2.5 cm, firm soil 2 mm, soaked mud several cm; grass a crushed print; rock, tarmac none; snow: the snow field packed in the
  sole's shape and the print kept on it), through `stampMark`, the heel deepest walking, the toe running; scuffed and the ground churned where he turns or fights
  (`fight` 1: the arena's swordsmen); a runner on dry sand kicks a little dust. It also calls the settled cover's
  `stepOnDust`.
- **A body**: `stampBody(w, { x, z, yaw, weight, impact })` (sim/thrown.js: a thrown man's landing; a fallen man on snow, once).
- **Anything else**: `stampMark(w, { kind: 'scuff', ax, az, bx, bz, r, ... })` (a blow's print on the ground,
  a clod's landing); `stampStrip(w, o)` is the press under it (a sledge, a log dragged, a crater's rim).
- **Read**: `rutAt` (the depth, 15 cm mean: physics), `markAt`, `marksStats`.
- **Weathering**, `stepMarks` once a second (an eighth of the tiles each time): the rain gathers in the hollows (off ~3×
  their area) and soaks away at ~1 mm/h; the rain softens marks in soil and sand over hours; dry sand in a wind over
  6 m/s is smoothed within minutes (prints too); mud prints fill in over half an hour; crushed grass rises over two
  hours; a wet tyre's mark on tarmac dries in a minute.

**Drawn** by render/groundMarks.js: each tile near the eye a 64² half-float texture on a patch draped over the drawn
ground (its voxel steps on their ramps, `rampAt`); the shader works the relief out per pixel (the height's slope lit by
the sun, its shadow across the rut a few steps towards the sun, the inside of a deep rut darker, lumps of worked soil),
darkens the pressed damp soil, lightens the loose heaped soil, lays grass flat or tears it to soil, drowns the relief in
standing water, pales where dust lies, and **multiplies the ground under it by that** (the ground's own texture shows
through). Prints: an instance each, the sole's shape worked out in the shader (a boot's chevron lugs, a shoe's, a bare
foot's toes and arch, a hoof's rim and frog, a paw's pads; mirrored left and right; the rim pushed up round it; smeared
where he turned), lit the same way. At most 3 tile uploads a frame.

| Level | Field drawn to | Tiles at most | Prints at most | Sun-shadow steps | Clods of worked soil |
|---|---|---|---|---|---|
| ultra | 75 m | 240 | 4000 | 6 | yes |
| high | 55 m | 160 | 3000 | 5 | yes |
| medium | 40 m | 100 | 1800 | 4 | yes |
| low | 28 m | 56 | 900 | 2 | no |
| lowest | 18 m | 28 | 350 | 0 | no |

## One stamp for everything that moves

FEAT-218 (the user, 2026-12-22: in the freezing morning the driver and the cars left snow pressed as a trail that was
not the ground's marks; in motocross the roosts lay as trails). Every mover marks the ground through
**`stampMark(w, o)`** (sim/groundMarks.js), and the surface under it decides the mark, the same in every scene:

| Surface | The mark |
|---|---|
| snow | packed: the snow field (sim/snow.js) thinner and denser where the sole, hoof, paw, tyre or track came down (to ~230 + p/80 kg/m³, at most 550; a tyre to its sinkage, dug by its spin); a foot's print kept as a print on the packed snow |
| mud, soil | a print or a rut pressed to its Bekker sinkage, deeper each pass, the soil heaped in berms |
| sand | a print or a rut, loose (wide berms), smoothed by a wind over 6 m/s |
| grass | laid flat (the field's crush, the print's), pressed where it gives; torn to soil by spinning wheels (`wearGrass`) |
| a wet road | a tyre's dark line, dry in a minute |
| dry tarmac, rock, ice, water | nothing (a keel's furrow under shallow water is pressed) |

`o.kind`: `foot`, `hoof`, `paw` (a print a stride: `footfall` / `trackFeet` decide when a foot comes down),
`tyre`, `skid` (a car sliding sideways), `track` (a tank's whole run), `keel`, `slide` (a body dragged),
`body`, `scuff`. `o.by` says who (`person`, `player`, `dog`, `ape`, the animal's species, `dragon`, `car`,
`moto`, `bicycle`, `tank`, `boat`, `roost`, `contact`): `marksStats(w).stamps` and `.stampsBy` count them.

| Mover | Calls |
|---|---|
| people (sim/simulation.js `menInPlants`), you (player/walk.js) | `footfall` → `stampMark` foot → the contact image; sliding: `stampMark` slide → the image |
| animals (sim/animals.js), dogs, apes | `trackFeet` → `footfall` → `stampMark` hoof / paw → the image (a mount with its riders' weight) |
| a cart, a ball, a crate, a rider (sim/traceRigs.js scenes) | their parts and links → `shareLoads` → the image |
| the dragon (ai/dragon.js) | `stampMark` paw, all four feet at a heavy step |
| cars, SUVs, trucks, bikes, motos (sim/groundContact.js `deform`) | `stampMark` tyre (skid sliding) per wheel's patch, on snow too |
| tanks | `stampMark` track, each side's whole run, a pivot's two halves |
| a boat aground | `stampMark` keel |
| a roost's clod, a blow on the ground (sim/contact.js) | `stampMark` scuff |

Gone (they made trails of their own): sim/snow.js pressed the snow under every man, beast, dog, ape and dragon each
frame (a continuous band, not prints); sim/snowDrift.js `packUnderCars` pressed two discs under each moving car's
middle (not under its wheels); sim/groundContact.js `packSnow` (now `packSnowStrip` under the stamp); sim/mud.js's
own `w.footprints` list (drawn by nothing); the roost's clods lying as lumps (`addClod`) in a line behind each wheel.

Cost (node, the laptop): a foot's stamp ~10–60 µs (soil, with its print and the field's press), on snow ~5–20 µs, a
tyre's patch ~25–70 µs (the spread: the machine's load between runs); a print ~390 B, a field tile 48 KB (64² cells × 12 B). The prints are capped at 4000 in the
sim and drawn by the quality ladder (350 at lowest to 4000 at ultra, the table above); the snow's packing is the snow
field's own cells (no extra memory). test/groundMarksOne.test.js.

## The contact image (FEAT-246)

The user, 2026-12-24: all rigged animations leave traces, not only feet and boots: a horse pulling a cart (the cart's
wheels leave ruts), a man playing with a football (the ball leaves a trail), a man pushing a crate (the crate's drag
mark, and his boots deeper for the weight); one image that keeps the weight and the rest, the soil level seen from
below, applied to snow, dust, mud … by the engine.

**sim/contactImage.js**: an image of `size` texels a side of `cell` m (64 × 5 cm: the field's cell, so a texel is a
field cell), framed on the world's grid round what it draws. Per texel: **p** the pressure (Pa: the part's share of the
weight over its area), **tr** the traction (Pa: the horizontal stress it puts into the ground), **slip** (m/s: planted
~0, a rolling wheel ~0, a sliding crate its speed), **vx, vz** its motion, **part** which part pressed hardest. A part
(a contact) is a shape (`ellipse` or `box`: a sole, a crate's base, a wheel's patch; `disc`: a hoof, a ball's patch;
`capsule`: a slide; `points`: a model's own vertices at the ground) with its load, traction, bias (to the heel or the
toe), slip and motion, and a print (a sole's, a hoof's, a paw's) kept with the others.

**The loads** (`shareLoads(bodies, links)`): each body's weight (and what it carries) over its parts on the ground;
links hand weight and force on: **carry** (a rider's weight onto his horse), **hitch** (a cart's tongue weight onto
the horse, its rolling resistance pulled through the hooves), **push** (a crate's sliding friction pushed through the
man's planted boots, his load to his toes), **pull**. A sliding part's friction is the shear it puts into the ground
under it too. The traction adds to the pressure that compacts the ground (`tractionK`: slip sinkage), so a man pushing
a crate presses deeper.

**Applied** (sim/groundMarks.js `applyContactImage`, the numbers `surfaces` in the file):

| Surface | Per texel |
|---|---|
| snow | each snow cell under it packed to rhoMax − (rhoMax − rhoFresh)·exp(−p/p0) where it is less dense (a ball ~110 kg/m³, a boot ~390, a hoof or a tyre ~540; pressed again as hard, no deeper); where a sole, a hoof or a paw lands (a part with a print), its top `skin` (3 cm) pressed further, from the density it has towards `skinMax` by 1 − exp(−p/pSkin): firm snow still takes a print (a boot ~4 mm on settled snow of 450 kg/m³, ~6 mm on snow it packed itself; a hoof ~4 mm on 540), fresh powder a deep one (~8 cm in 10 cm), a trodden path packs a little more each time; a ball, a wheel, a crate pack only what is softer than their pressure packs (`snowPress`, sim/contactImage.js, the Rig's bed the same); a sliding part ploughs a share ahead |
| soil, mud, sand, grass, ash | pressed to Bekker's sinkage of its pressure over the part's width (deeper only where pressed harder); what is pressed, × the ground's looseness, heaped round the footprint, more ahead of a sliding part |
| grass | laid flat by the pressure |
| a wet road | a moving part's dark mark |
| dry loose ground | dust off a part that slides or kicks off |

Prints: a part with a sole leaves its print as it lands, deepened while it stays on it (`part.printRec`).
A walk stepped outside the AI's (a driver walking to his car and round it as he clears its glass, sim/occupants.js
`walkFeet`) calls `footfall` itself: the step's men are watched moving for their feet only after the AI moves them
(Simulation `menInPlants`), so such a walk left no print (the winter morning's driver, 2026-12-24; test/snowPrintsScene.test.js).
`pressFoot` (every foot, hoof and paw through `footfall`), `slideMark` and `stampBody` draw their part into the
image and apply it. **Tyres and tracks** (FEAT-258, the user 2026-12-24: one system for every trace) are parts of the image too:
`stripMark` draws a stretch of a tyre, a skidding tyre or a track as a capsule part (`stripPart`: its pressure from
contact.json `strips`, rolling unless it slips past planted) on a 128² scratch image, and `applyContactImage` presses
it by the strip's own terramechanics kept as they were (`stripDepth`: Bekker with slip, the tread's pattern × the
ground's hold, dig, braking bumps; the ruts and the sinkage): the dug soil heaped in berms either side (`stripBerms`),
snow packed under it and dug by slip, grass crushed, a wet road's mark, through shallow water. Cars' and tanks'
dynamics (sim/groundContact.js) are not touched: the hook is the stamp. A keel's furrow and a scuff keep `stampStrip`.

**The numbers** are files, not code: **public/library/ground/contact.json** (the cell and size, the band a part
still touches within, planted and rolling, the load's tractionK, toeShift, runPeak, heelStrike, crr by surface, the
surfaces' rules, the Rig's soils, its bed's size, which items get no ground). The rigs' parts at the ground are their
rig files' `ground` block (rigs/human.rig.json: his soles on his foot bones, `at` their middle, a boot's print;
rigs/horse.rig.json: four hooves; with a gait: stride, duty, the limbs' phases); a body's mass its rig file's
(`ragdoll.mass`) or its library entry's `kg`.

**Carts, balls and crates in the world** (FEAT-258, sim/groundProps.js; the user 2026-12-24): real things, each a
library object with its rig file (public/examples/rigs/ground-props.rig.json: `cart` on props/village/cart,
`football` on props/ball, `crate` on props/containers/crate: their mass, parts at the ground and tuning there, the
Rig's Machines & props). A **cart** hitched to a horse (`hitch`: the horse's key) follows its tongue as a trailer, its
load (cargo + its own mass) on its two wheels and its tongue weight and rolling resistance on the horse's hooves
(`shareLoads` hitch link): its ruts, the hooves deeper. A **ball** a man walking into dribbles on, **E** kicks
(**Shift+E** hard, lofted), rolls and slows by its surface's resistance, bounces off walls: its trail. It is a
body on the rigid-body core (its rig's `core`, the world's one PhysicsWorld: [one rigid-body core](../physics/rigid-bodies.md#stage-1-the-football-on-the-core-wp-rigid1)), and soft: it squashes at a bounce, a kick and under
a foot and springs back with a little wobble, drawn so ([the football as a soft body](../physics/rigid-bodies.md#the-football-as-a-soft-body-wp-ball)). A **crate** a
man walks into he pushes; **E** takes hold and drags it (again: lets go), too heavy past the man's `strength`: its
drag band, his boots deeper by the friction pushed through them (`groundLoadOf`). Placed by the scene object
`groundProp` (public/library/models/groundProp.json: `what` cart, ball or crate; a cart comes with its horse walking a round of
`round` m); drawn by render/groundProps.js from the library object (the cart's wheels turning, the ball rolling).
Example: **tracesYard** (a mud yard: the cart going round, a ball, a crate and a crate too heavy).

**The world's own carts and crates as these props** (FEAT-246, WP-PROPTRACE, 2026-12-26): a scene's village cart
(library/models/villageProp.json `kind` cart) with `moves` 'hitched' is the cart prop on its own object (props/village/cart, the
rig's), hitched to a horse walking a round of `round` m across its place (0: the horse stands in its shafts); a scene's
wooden crate (library/models/crate.json) with `moves` 'pushed' is the crate prop scaled to its `size` (addGroundProp `scale`: its
base, its side where a man pushes it and its own mass by its volume — the rig's base its side —, drawn at that scale;
`cargo` what is in it, −1 the rig's). Both then have no voxels (a moving crate neither burns nor breaks); without
`moves` they are voxels as before. public/library/models/groundProp.json `groundPropSpec` builds the prop for all three. Example:
**petYard** (the farm cart round the mud patch, its ruts and the horse's prints; a football by the mud; a crate of
0.8 m with 100 kg in it to push; its two crates the cats sleep on stay voxels). test/propTraces.test.js.

**Scenes of things moving together** (sim/traceRigs.js, **public/library/ground/traces.json**; the cart, the ball and
the crate their rig files' masses and parts): `horseCart` (a horse
pulling a cart with 250 kg in it: the hooves' prints, the cart's two ruts, the snow between the wheels untouched),
`football` (a man chasing and kicking a ball: its trail in fresh powder, shallower than his boots), `crate` (a man
pushing a 120 kg crate: its drag band, his boots on his toes and deeper), `rider` (a man on a horse: deeper hoof
prints). `loadTraceScene(name, at)`, `stepTraceScene(w, scn, dt)`: kinematic (the leader walks on, the cart
follows its hitch, the crate is ahead of the man, the ball rolls and slows by its surface's resistance). A ridden mount
in the world carries its riders' weight in its hoof prints (sim/animals.js).

**The Rig's View › Ground** (rig/groundView.js): a bed of snow, dust, mud, sand, grass or wet ground under the thing on
the stage, its depth set, its traces drawn live as its clips play, by the same image and rules; or one of the scenes
above played on it with stand-ins ([the Rig › View](../editor/rig.md#view)). The assistant sets it with
`setRigGround` (FEAT-258, editor/assistantGround.js).

Cost (node, the laptop): a horse and cart step in snow (6 parts, the image drawn and applied) ~25–35 µs; a walker's
`footfall` ~3–9 µs a call (a print a stride); the image 64² texels × 22 B (90 KB, one shared), a scene's 128² (360 KB).
The Rig's ground view ~25 µs a frame for a man (his soles read, the bed pressed), its grid of 128² (or 224²) vertices
drawn again at most 20 times a second. test/groundTraces.test.js, test/groundView.test.js.

## The dust off the ground: sim/groundDust.js

`w.groundDust`: a box of cells kept round the eye (`setDustFocus`, render/view.js each frame), its size by the tier
(`setDustTier`): per cell the dust's density (kg/m³) and its colour (the ground's, paler). Stepped 5 to 12 times a
second by the tier, over the live part only: carried by the air there (sim/airAt.js: the weather's wind with its log
profile, or the air grid's own velocity where it is stirred: a rotor's wash, a fire's draught), settling at 6 cm/s (the
hanging fraction), the coarser grains falling out over ~10 s, mixed by the surface layer's eddies; what reaches the
ground is laid on the marked ground (`addDust`) and on the settled cover (`depositLayer`), what leaves the box is let go.
Its optical depth 600 m²/kg (mineral dust). Indoors it finds the floor under a roof, a vault or the rock over a crypt
(the highest top under the eye, or under where the dust was raised), so a crypt's dust stays in the crypt. No box is
made until dust is first raised.

- **Raise dust**: `raiseDust(w, p, kg, { color, v, r })`. The wheels do it (groundContact `deform`: dry soil, gravel,
  sand, ash, by speed, slide and spin; a tank ×4, a bike ×1.6), a blast on dry loose ground (sim/impact.js), a runner on
  dry sand (footfall), a clod landing hard, dust blown off the settled cover.
- **A roost**: `roost(w, { x, y, z, fx, fz, v, m3, color, kind })`: clods and stones as debris (sim/vessels.js flies
  them with their own little drag; landed, they are gone: an effect leaves no trail of its own, a big one landing hard
  scuffs the ground through `stampMark`), the grit as dust.
- `dustAt(w, p)` (sim/senses.js: a man in a plume's dust), `dustStats(w)`.

**Drawn** by render/groundDust.js: the density and colour in a 3D texture, the sunlight reaching each cell through the
dust towards the sun marched on the CPU (its self-shadow); marched by the one media pass
([particles-fire-media.md](particles-fire-media.md#one-media-pass-rendermediajs)), per pixel a 32³ tiling noise texture
drifting with the wind eroding the cells into wisps, faded at the box's walls, forward scattering (a plume against the
sun glows), the sky's light, the rig's spot lights in it.

| Level | Cell | Box (cells) | Box (m) | Steps/s | Slices | Sun steps | Uploads/s |
|---|---|---|---|---|---|---|---|
| ultra | 0.5 m | 88 × 22 × 88 | 44 × 11 × 44 | 12 | 48 | 16 | 15 |
| high | 0.6 m | 72 × 19 × 72 | 43 × 11 × 43 | 10 | 32 | 12 | 12 |
| medium | 0.75 m | 50 × 15 × 50 | 38 × 11 × 38 | 8 | 22 | 10 | 10 |
| low | 0.9 m | 38 × 12 × 38 | 34 × 11 × 34 | 6 | 14 | 6 | 6 |
| lowest | 1.2 m | 24 × 9 × 24 | 29 × 11 × 29 | 5 | 8 | 4 | 5 |

(Slices: the steps when the dust was drawn as slices of its own; in the media pass the tier's `mediaSteps` are shared.)

## Costs

Node (the laptop): the marks' presses and lookups ~0.4 % of a motocross step (three bikes) and ~2 % of an armourRange
step (the two tanks' whole tracks pressed each frame they move); their weathering under 0.3 %. The dust's step over its
live part (a 20 m plume): lowest 1.8 ms × 5 a second, low 1.7 ms × 6, medium 2.2 ms × 8, high 4.3 ms × 10, ultra 6.5 ms
× 12; nothing while no dust is up. The renderers' CPU (motocross at high, three bikes): the marks 0.4 ms a frame on
average (12 ms the frame a batch of new tiles is draped), the dust's upload and sun march 0.8 ms. In the page: the
marks' renderer 1.9–2.9 ms of CPU a frame (100–160 tiles drawn), the dust's 2.0–2.7 ms, the dust's step 2–8 ms.

## Limits

- The dust round a slow or spinning bike reads as a puff round it more than a plume trailing behind (the trail thins
  fast: more of it should hang and be carried).
- The ground itself is not displaced: the marks are relief in the shading and a sun shadow; the silhouette of a deep rut
  or a berm is still the flat ground's.
- Dust is laid only on the field's tiles (the tracks, the paths), not where no mark is.
- Still their own: the blowing sand's grains (render/sand.js), a wind hose's dust (render/stirrers.js), the tank's muzzle
  and impact puffs (render/tankFx.js) and the bullets' dust (render/impactFx.js); a wet road's spray and the water's
  (the sea, puddles) are the water's.
- Snow's relief is its own field's cells (0.1–0.2 m): a print's sharp sole is the print drawn on it, at the packed snow's
  height. Fresh snow falling over it hides it under the new surface; it is not taken out of the list until it weathers.
- sim/trails.js (the grass blades' lean, read by the guards) is still written by the people and you only, per frame,
  not through the stamp; the beasts' and the wheels' passing does not lean the blades.
- The contact image (FEAT-246): a scene's village cart and wooden crate move (and leave traces) only with `moves` set
  (petYard, tracesYard); the others stay voxels and press nothing. The village's stacked crates (villageProp crate), the
  docks' hand cart and the loose crates (looseProps) are not props. A moving crate has no voxels: it does not burn or
  break, and a cat does not sleep on it.
  The vehicles' tyres and tracks keep their own strip press. The scenes' motion is kinematic (no physics pulls the
  cart). Snow on settled snow (180 kg/m³) takes nothing from a part under ~8 kPa (a ball, a crate): only fresh powder.

## Hoof prints, four feet

A four-legged beast's feet fall in the order of src/files/rules/beastTracks.json (left hind, left fore, right hind, right
fore), each its own print at the gauge and the offset along the body given there, its pace from its stride; a biped's two
(FEAT-278). Each print faces the way the foot moved (they all faced north before).

### Under the hoof, as it lands (FEAT-323)

The hoofed (render/beasts.js BEAST_SPECIES: the horse, the deer, cattle, sheep, the boar, the fox and the elephant) print
where their drawn hooves land and when, not by a guess of their stride (the user: "a few cm's off and sometimes appear
before the foot presses the ground"):

- **One stride's phase.** The simulation keeps it (a.gaitPh, sim/hoofGait.js hoofSteps: moved on by its speed over its
  gait's stride, the rig file's `<gait>Stride` × the figure's scale × its size) and render/beasts.js poseBeast draws the
  legs by it, with the same swing (sim/hoofGait.js legSwing, legTurn: the legs' phases, duty and swing of
  public/examples/rigs/animals.rig.json `hoofed`, live).
- **Its feet from its figure.** src/files/rules/beastTracks.json `beasts`: each leg's hip, its hoof's bone and the
  sole's middle (from the hoof's lowest vertices), read off the figure file by `node scripts/beastFeet.mjs` (`--check`:
  whether the file is still as the figures are; test/hoofPrints.test.js checks it too).
- **When it lands.** In its time down (0 to the duty) the hoof has landed once its bone is within `hoof.landAt` (4 %) of
  its leg of its height upright (sim/hoofGait.js contactOn). From then to the duty rig/beastClips.js footLock holds it
  there (poseBeast tells it, F.down; a clip of its own goes back to the lowest-point rule), the hoof flat on the ground,
  and the print is made there in that frame (sim/groundMarks.js trackHooves: the body where it was then in the step,
  turned by its yaw, × its size). Its feet are stamped after the mounted have moved (sim/animals.js stepFeet), so a
  ridden horse's prints are where it is drawn.
- footLock's held place was in the figure's frame but went on by metres: a beast of size ≠ 1 drifted off its planted
  feet by (size − 1) × the way it went. Fixed (its run divided by its size).

**Limit.** In every hoofed gait the stride is longer than the legs sweep while down (the horse's walk: 0.99 m gone in a
stance against 0.6 m of sweep; an elephant's 1.74 m against 0.9 m), so for about the second half of each stance the leg
no longer reaches its planted hoof and the hoof is drawn short of its print, sliding back up to ~10 cm (horse, walk) to
~18 cm (elephant, amble) before it lifts. The print and the hoof agree from the landing while the leg reaches it
(within 1–2 cm). Making the feet stay planted all through needs the gaits' numbers changed (a shorter stride: quicker
steps; or a longer swing with the body lowered): a look decision.
