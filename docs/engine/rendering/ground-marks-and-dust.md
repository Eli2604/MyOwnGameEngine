# One engine: the ground's marks and the dust off it (PLAN3 DT)

Every scene's ruts, tracks, prints and crushed grass are one field (sim/groundMarks.js, drawn by
render/groundMarks.js), and dust raised off the ground is one volume carried by the air (sim/groundDust.js, drawn by
render/groundDust.js through the media pass). PLAN3
[DT](../../plans/history/plan3-do-dz.md#phase-dt--one-engine-ground-marks-and-dust-volumes-shared-by-every-scene); the
[engine plan's "One engine"](../../plans/engine-plan.md#one-engine). The settled layer on things is
[settled-cover.md](settled-cover.md).

## Who does what

| What | Done by |
|---|---|
| Ruts, berms, the water in them | **sim/groundMarks.js**, the one field (5 cm cells in 3.2 m tiles), drawn as relief |
| A tank's tracks | a track's whole run pressed with its grousers, pivot turns tearing it (`trackGround`) |
| A bike's track | one line, the tyre's width, its knobs |
| A boat's keel furrow | `stampStrip` |
| Footprints | `footfall` prints on any soft ground (sim/mud.js's `w.footprints` list kept for its own use) |
| Trodden grass | prints (grass laid flat in the sole's shape) and the field's crush; sim/trails.js kept for the guards who follow a trail |
| Grass torn to soil by wheels | sim/groundContact.js `wearGrass` (a voxel to soil); the field's crush and the berm's soil colour over it |
| Snow tracks and footprints | sim/snow.js's own field, render/snow.js; the marks field skips where snow lies |
| Craters, fissures, scour | sim/groundEdit.js (whole voxel columns): the large scale; the marks are the fine scale on top |
| Dust off wheels, blasts, runners | **sim/groundDust.js**, a volume advected by the air, settling; render/groundDust.js |
| A spinning wheel's roost | dry: clods and stones as debris (they fly, land, lie as lumps) and the grit as dust; wet: the mud spray |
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
  (sim/simulation.js for every man, walk/walk.js for you, sim/animals.js for the bigger beasts on four legs: hooves and
  paws): a print a stride, left and right, its depth by his weight on the sole's area into the ground (Bekker: dry sand
  ~2.5 cm, firm soil 2 mm, soaked mud several cm; grass a crushed print; rock, tarmac, snow none, the snow's own field
  presses snow), the heel deepest walking, the toe running; scuffed and the ground churned where he turns or fights
  (`fight` 1: the arena's swordsmen); a runner on dry sand kicks a little dust. It also calls the settled cover's
  `stepOnDust`.
- **A body**: `stampBody(w, { x, z, yaw, weight, impact })` (sim/thrown.js: a thrown man's landing).
- **Anything else**: `stampStrip(w, o)` (a sledge, a log dragged, a crater's rim) and `addClod`.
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
  them with their own little drag; landed, `addClod` leaves a lump), the grit as dust.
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
  and impact puffs (render/tankFx.js) and the bullets' dust (render/impactFx.js); snow keeps its own field
  (render/snow.js) and the prints in it are its cells; a wet road's spray and the water's (the sea, puddles) are the
  water's.
