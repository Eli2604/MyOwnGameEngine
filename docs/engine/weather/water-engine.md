# The water engine: one model, one interaction layer, one surface

Every water in the engine (the sea, lakes, ponds, rivers, the rain's water on the ground, water spilled on a
floor) goes through one model (`sim/waterBody.js`), one wave field round the eye for what moves through it, one
way of going in (splash, cavity, bubbles, plunge), and one surface shader by tier with reflection and
refraction. This page describes those shared parts, the wakes and splashes, blood in the water and the breath
bubbles that give a diver away. The sea's waves are in [the sea and the shore](sea-and-shore.md), water with
force in [water with weight and force](water-force.md).

History: [PLAN3 DD](../../plans/history/plan3-da-dn.md#phase-dd--moving-through-water-and-blood-in-it-bow-waves-wakes-splashes-a-red-cloud-carried-downstream),
[DU](../../plans/history/plan3-do-dz.md#phase-du--one-engine-water),
[EO](../../plans/history/plan3-eo-ez.md#phase-eo--breath-bubbles-that-give-a-diver-away),
[FO](../../plans/history/plan3-fo-fz.md#phase-fo--the-round-5-look-problems-the-hands-at-the-aimed-pistol-water-on-the-land-the-terrain-showcase);
the goal: [the plan: simulation and physics](../../plans/PLAN.md#area-sim).

## The pieces

| Piece | What it does | Scenes |
|---|---|---|
| render/waterOptics.js | the optics of natural water as GLSL (`WATER_GLSL` absorption, scattering, turbidity, caustics, glint, Fresnel; `WATER_SURFACE_GLSL` reflection and refraction; `WAKE_GLSL` the wave field's height and slope, the blood): the one shader | every water |
| render/caustics.js, render/tslCaustics.js | the caustics on every lit material: the net under a water's level (the swells' on the open sea), the sun mirrored off the water onto what is just over it, a window of water cells round the eye ([caustics.md](../rendering/caustics.md), FEAT-370); the water's own net hands over to them where they reach | every lit material |
| render/waterSurface.js | `WATER_UNIFORMS` (the sun, the weather's water, the wake and blood textures, the rings, the mirror); `addUnderwater` (floors seen through the sea); `InlandWaterRenderer` (ponds, lakes, canals, rivers' voxel water, subdivided to ~0.25 m: below) | every scene with voxel water |
| render/ocean.js, render/oceanShore.js | the sea: Gerstner waves by the sea state, the shore's wave (shoaling, refraction, breaking), the swash up the sand | the sea scenes |
| render/rainPuddles.js, render/puddleWaves.js | the rain's water on the ground as a sheet; near the eye its ripples as a GPU wave field (the wake field's scale below 0.25 m) | rainy scenes |
| render/puddles.js | water spilled on floors (sim/water.js `w.runoff`: hoses, sprinklers, a breach) as flat blue instanced quads, not the shared shader | fire scenes |
| render/waterMirror.js | the planar mirror and the copy of the scene behind the water (refraction), one level a frame, by tier | every water |
| render/waterFx.js | uploads the wake field and the blood tiles as textures | every water |
| render/waveSpray.js (+ sim/waveSpray.js, sim/hullSpray.js) | spray as a lit volume of soft billboards: waves on rocks and walls, a boat's bow, a vehicle's sheet off its wheels, a runner's feet | the sea, fords |
| render/cetaceans.js (+ sim/cetaceans.js `splashAt`) | the crown of drops, the foam, the rings, the sound of a body hitting the water: the splash of everything going in (`intoWater`) | every water |
| render/spray.js | the extinguishers' and hoses' jets (points): a jet, not a water body | fire scenes |
| render/waterworks.js (+ sim/river.js) | the waterfall's sheet, its mist, the river's flow, the wheels; the river's current is the model's flow (`waterBody(...).flow`) | island, mill |
| render/shore.js | marram, wrack and shells on a beach (not water) | dunes |
| sim/seaState.js | the sea by its floor, the wind and the moon: the waves of the model's `sea` kind | the sea |
| sim/rainPuddles.js, sim/runoff.js, sim/openWater.js | the rain's water on the ground, its run-off and rills, evaporation: the model's `puddle` and `sheet` kinds | rain, the valley |
| sim/waterWake.js | the wave field round the eye (bow waves, wakes, splashes of men, cars, tanks, boats); its `waterDepthAt` an adapter of the model, so it finds the water under a hull | every water |
| sim/bloodWater.js | blood in the water, carried and spread, through the same field and textures | every water |
| sim/wading.js | the forces on a man wading, his rings (`w.wadeRings`, 16 a frame) and his strides' splashes | every water |
| sim/tankCrush.js | a tank's bow: its own rings and a body splash and the water's drag; its waves and sheets come from the shared layer | armour range |
| physics/forces.js `buoyancy` | Archimedes over a body's sample points, the water's drag; `onEnter`: a body meeting the water falls in through `intoWater`; a world's `level()` is `waterLevel` of the model | everywhere |

## The model: sim/waterBody.js

`waterBody(w, x, z, { flow, own, from })` → `{ kind, surface, bed, depth, flow [vx, vz], open, mat }` or null
(also exported as `waterAt`). One code path for every water; the kinds differ by size, depth and flow:

- `sea` (at the sea's level, `open` past the world's edge, deepening outwards);
- `lake` (standing, deeper than `LAKE_DEPTH` 3 m), `pond`;
- `river` (the same column running faster than `RIVER_FLOW` 0.15 m/s: sim/river.js, a whirlpool);
- `puddle` and `sheet` (the rain's water on the ground, sim/rainPuddles.js);
- `spill` (water on a floor, sim/water.js `w.runoff`).

A vehicle's or a boat's own voxels in a column are seen through (`own`: `w.carOwners`, the floats'), and where a
hull stands where the water was the level round it (within ~4 m) is taken: a tank wading a pond is in the pond.
`flow: false` skips the current (the wave field's layout, 25 600 reads every 4 s). `floodedAt(w, x, z)` answers
under the land (a cave: [the cenote](land-water.md#a-cenote)). sim/seaLife.js and sim/cetaceans.js ask it;
`waterForces`, `immersed`, `manVolume`, `waterLevel` are its physics helpers.

## Moving through water

[sim/waterWake.js](../../../src/sim/waterWake.js), [render/waterFx.js](../../../src/render/waterFx.js).

- **One wave field round the eye** (`w.wake`): 160² cells of 0.25 m (40 m across) where the camera looks
  (`w.wakeFocus`, set by render/waterFx.js; in node round the first body moving in the water), holding the
  surface's rise η over whatever water lies there: a pond's or a river's voxels, the run-off's sheet
  (sim/rainPuddles.js), the sea (`waterDepthAt`, through the model). It steps shallow water's linear wave
  equation η_tt = c²∇²η − γη_t with c = √(g·min(h, 0.26 m)) by the depth there: the shallows slow the waves (they
  bend towards the bank), a sheet a centimetre deep damps them in tenths of a second. A bank is a wall (the wave
  turned back) whose water is damped: a little of a wave comes back off it, most dies on it. The field's edges
  are a sponge. It follows the eye (whole cells, the waves kept) when it moves 6 m, reads its depths again every
  4 s.
- **The bodies** (`wakeBody`, `stepWaterFx`): a man wading, running or swimming (from sim/wading.js `wade`, so the
  agents and you: `manInWater`; running through a puddle too), a car, truck or tank in a ford (w.cars), a boat
  under way (w.floats). Each step the water in front of it is held up to its **bow wave**, a share of the
  stagnation head V²/2g (`bowWave`: 0.28 for a blunt body, 0.4 of that for a boat's fine bow), no more than 0.6
  of the depth nor its own height, and the water behind it drawn down (the stern's trough), over its beam and
  length; the faster, the harder it is held (its shape moves on at V). The armour range's tank in its pond: a
  bow wave of 0.19 m in node, the sheets off its tracks, the crowns.
- **The wake**: faster than the waves (V > c) the waves it sheds fall behind it in a V of half angle asin(c/V),
  narrower the faster and the shallower: a runner at 4 m/s in 0.4 m of water ~24–28°, at 6 m/s ~18°; in 0.1 m
  ~15°. Slower, rings run out ahead of it (a walk). (`wakeHalfAngle` has Havelock's angle for reference:
  Kelvin's 19.47° in deep water, opening to 90° as V/√(gh) nears 1, asin(√(gh)/V) past it.)
- **Splashes** by speed: a runner's feet at each stride (`legSplash`: none at a walk under 1.3 m/s; the crown's
  strength, the mass and the speed it is thrown up at growing with V, most at shin depth, less ankle deep, his
  legs pushing through waist deep); a swimmer's arm at each stroke (`armSplash`); a sheet of spray off each side
  of a vehicle's wheels or tracks (`wheelSheet`: ρ·width·depth·V a second, a share thrown up at ~0.55 V and out
  at 0.35 V; a track wider than a tyre). Into the existing pools: the splashes' crowns (w.splashFx,
  render/cetaceans.js) and the spray (w.waveImpacts 'splash', render/waveSpray.js). The wading rings
  (w.wadeRings) and the slosh are drawn beside the field.
- **Drawn**: the field as a float texture (uWWake, uWWakeBox) uploaded when it has stepped; every water's
  vertices rise by it (a real height: render/waterSurface.js's ponds and rivers, render/rainPuddles.js's sheet,
  render/ocean.js's sea near the eye) and its slope tilts their normals (`wWakeSlope`; both it and the blood are
  read in the vertex shader, WAKE_GLSL `wWakeVary`, and handed on as a varying, so the fragment shaders, near
  their 16 texture units, take none more), so the mirror, the refraction and the glint all bend with it.
- **Costs**: nothing while nobody moves in the water (a body standing still makes no field; the field stops
  stepping 6 s after the last one moved and is let go after 30). Live, ~0.25–0.3 ms a step (node,
  test/waterWake.test.js), ~0.4 MB; its depths read again ~5 ms (every 4 s or 6 m of the eye).

## Big bodies moving the sea (FEAT-265)

[sim/seaDisplace.js](../../../src/sim/seaDisplace.js), numbers in
[files/rules/seaDisplace.json](../../../src/files/rules/seaDisplace.json); test/seaDisplace.test.js.

Anything big that goes into, out of or through the sea's surface moves the same water simulation, by its
volume and its speed, not by what it is. A body is a few balls `[x, y, z, r]` (`seaBody(w, b, dt)`: the
kraken's head, middle and mantle; a ship going down, balls along her keel; a boat sinking):

- **The near field** (`wakeSource`): a ball through the surface pushes out the water it takes the place of,
  Q = dV/dt (its submerged volume's change, `capVolume`), onto a ring round its section (`sectionRadius`):
  going in, the sea bulges round it; coming out, the water runs in under it. A ball under the surface rising
  lifts a dome over it (`domeHeight`: dome × v²/2g, less the deeper its top, at most a share of its radius);
  sinking, a hole is drawn down after it. Let go, the wave equation makes them rings; the hole over a sunk body
  fills from the sides and rings out. While a big body is near (radius ≥ `field.big`), the field takes a
  coarser cell (`wakeCellFor`: the window at least `span` × its radius; 0.25 → 0.5, 1 or 2 m), deep water's
  wave speed and the waves' own loss going with it (`wakeScaleOf`), and goes back to 0.25 m `keep` s after.
- **The swell** (what floats rides, sim/swells.js; far off drawn by render/ocean.js `setSwells`): a body's
  `swell` object kept as the dome over it coming up (the kraken's `K.swell`).
- **White water, columns, rings**: the boil over it nearing the surface, the columns and the rings
  (sim/cetaceans.js `splashAt`) and the crack of it where it breaks through or goes under.
- **Run-off**: the skin that comes out of the sea carries a film (`runoff.film` m: 2πr per metre risen, each
  ball) that runs off it over `drain` s: sheets falling off round its waterline (spray parcels `runoff: true`,
  render/waveSpray.js), white where they fall, dripping on after it stops rising.
- **A slender part** (`partWater`, `partWake`: the kraken's arms): spray lifted off it coming up, a wall of spray,
  rings and foam slapped down, white water round it standing in it; its points push the field too (a segment's
  breadth × its way down).
- **Going down for good** (`air`: `stepSeaBodies` presses in the frigates foundered, `D.sunk`, and the boats
  sunk): her air bubbling up after her (sim/waterBody.js `releaseAir`: plumes, the patches they boil up in), the
  water swirling where she went (`w.seaSwirls`, a Lamb–Oseen vortex in sim/stirrers.js `waterStirAt`: what floats
  is carried round; none for a body under `sink.swirlMin` m), white water going round on it.

## No sea inside an open hull (FEAT-320)

[sim/hullMask.js](../../../src/sim/hullMask.js), render/waterOptics.js `DRY_GLSL`, render/waterFx.js `setDry`;
test/hullMask.test.js. A boat dipping on the waves has the sea's surface above its bottom boards; that surface
is cut away inside every hull near the eye by the same path for every boat and ship: the hull's own shape
(`hull.half(x, y)`, the shape sim/buoyancy.js floats it by) sampled into a mask (`hullMask`: 12 stations × 4
heights, the heights closer low where the bilge turns, a vec4 a station), the nearest `max` hulls within
`range` m (the floats, the boats a crew took to, the frigates), the world into each one's frame; the sea's and
inland water's fragment shaders discard a fragment in a dry inside (`wDry`: uniforms only, no texture). Water
comes in only where it is let in: holed or green water, the water aboard's level (`wetLevel`) shows the sea
inside up to there; swamped, sunk or past `swamp` of its inside full, no mask.

## Blood in the water

[sim/bloodWater.js](../../../src/sim/bloodWater.js).

- **In**: a drop of blood (sim/wounds.js, not wine or oil) falling into a pond, a river, the sea or a puddle; a
  wounded man's wound under the water (wading, swimming, a body in it) bleeds straight into it
  (`bleedIntoWater`, 12 ml a drop).
- **The field** (`w.bloodWater`): tiles of 16² cells of 0.5 m (8 m), made where the blood is and goes, let go
  where it has thinned away: nothing at all with no blood about. Each cell holds the blood over its square metre
  (l/m², mixed down through the water).
- **Carried and spread** every 0.2 s (finite volumes, so none is made or lost on the way; sub-steps under the
  Courant and diffusion limits): by the water's current (a river's, sim/river.js; a whirlpool's; on open water a
  drift of 3 % of the wind), by its eddies (K = 0.01 + 0.15·|u|·h + 0.06·Hs m²/s: a still pond spreads a cloud a
  metre or so in a minute, a river ten times that), never onto the land (a bank holds it). A river at 0.8 m/s
  carries 2 l 32 m downstream in 40 s, ~4 m across.
- **Fading**: its red cells settle and it breaks down (900 s); a tile whose blood is everywhere under 10 µl/m² is
  let go.
- **Its colour** (render/waterOptics.js `wBloodTint`, from a 128² texture of 0.5 m round the eye laid four times
  a second while there is any): haemoglobin takes the green and blue out of the light going down and back up
  (whole blood ~200, 28 000, 15 000 /m in red, green, blue, by the blood over each square metre), its cells
  scatter a dark red back: pink where thin, dark red where thick, on the ponds' and rivers' body and the bed seen
  through them, the sea's colour and the floor through it, the puddles.
- **Costs**: ~0.7 ms a step (every 0.2 s) for a cloud of 13 tiles carried down a river (node), up to ~4 ms when
  its tiles' water is read again (every 3 s).
- **Tests**: [test/bloodWater.test.js](../../../test/bloodWater.test.js) (a cloud in a still pond spreading,
  thinning, all kept until it fades, held by the banks, gone in the end; a river carrying it downstream at its
  speed and spreading it more; a wounded man in the water and a drop falling in; wine not; nothing without
  blood), [test/waterWake.test.js](../../../test/waterWake.test.js) (the V's angle by speed and depth near
  asin(c/V), Havelock's; the bow wave by speed and depth, the trough; a ring reflecting a little off a bank;
  splashes by speed; a man running through a ford: his bow wave, his wake to the side, his feet splashing, a walk
  none; a car's sheets and bow wave; no field on dry land, let go when idle).

## Going into the water: one interaction layer

- **Falling in** (`intoWater(w, { p, v, L, mass, air, flat })`): the splash and crown by the speed down and the
  size (sim/cetaceans.js `splashAt`: S = v·L^¾·flat, its ring, foam and sound); the cavity (`cavityOf`: about the
  body's size wide, 0.3·L·√Fr + 0.2·L deep, Fr = v²/gL, no deeper than the water) pressed into the wave field as
  a hole with its rim (`pressCavity`), which the field closes and sends out as rings on every water drawn; a
  sheet of spray off a hard flat entry; the air taken down (its own, and ~4 % of the cavity's volume trapped as
  it closes) as bubbles. Entries within 1 m and 0.25 s are one splash (a ragdoll's limbs, a crate's corners).
- **Down and back up** (`plungeStep`, `startPlunge`, `stepPlunge`): gravity, Archimedes' lift by the share of the
  body under (its height against the surface), the drag ½·ρ·Cd·A·|v|·v (semi-implicit), the water dragged along
  (added mass, half its volume's), at the surface a heave damping. A man's volume (`manVolume`): his body at
  1010 kg/m³, a breath held (4 l), the air in his clothes (3 l), his kit's own lift (ai/dive.js `buoyancy` less
  the lungs': armour and a pack below 0, a life vest +15 kg). In his clothes he goes down a metre or two from a
  5 m fall and comes up afloat with ~90 % of him under; in armour he sinks to the bed; in a vest he floats
  higher. The air in his clothes seeps out as he goes down.
- **Bubbles** (`w.bubbles`, `bubbleBurst`, `stepBubbles`; drawn by render/bubbles.js): up to 800, each rising at
  its terminal speed by its size (`bubbleRise`, Clift, Grace & Weber: ~0.1 m/s at 1 mm, ~0.25–0.3 for 2–15 mm
  wobbling ellipsoids, 0.71·√(g·d) for the caps), growing as the pressure falls (Boyle), zigzagging, bursting at
  the surface (a fleck of foam into `w.splashFoam`), the big caps breaking up, carried by the current where they
  were let go; a scuba diver's breath out a burst every few seconds (`exhale`). Drawn as opaque points before the
  water, so the water's refraction shows them through the surface, bent and tinted as the bed is.
- **Who goes in**:
  - a man thrown (a blast, a throw: sim/thrown.js) over water deep enough (`PLUNGE.minDepth` 0.9 m) plunges
    (`m.plunge`, `stepPlunges`), his feet under his middle, until the swimming takes him (he is wet:
    `m.gearWet`); into shallower water he lands on its bed, with the splash; water is no floor to a thrown man
    (sim/thrown.js `thrownHost`);
  - you, walking or falling off a height (more than a metre) into deep water, fall through the air, go in with
    the splash and come back up (player/walk.js);
  - a ragdoll's limbs (sim/bodyRagdoll.js) and the debris, crates and vehicles of the shared physics world
    (physics/simPhysics.js) get Archimedes and the drag and splash going in (`waterForces`, `bodyEnters`).

## The surface: one renderer, by tier

The sea (render/ocean.js), the inland water (render/waterSurface.js `InlandWaterRenderer`) and the rain's water
(render/rainPuddles.js) all draw with the one optics (render/waterOptics.js) and read the one wave field and the
blood; the reflection and refraction by tier (render/waterMirror.js `WATER_REFLECTIONS`, render/quality.js). The
inland sheet:

- each voxel column's water in S × S quads, S = h / 0.25 (4 on a 1 m world, 2 at 0.5 m, 1 at 0.25), fewer when
  more than 48 000 quads would be drawn: the wave field's bow waves, wakes and rings (0.25 m cells) are a real
  height at its vertices;
- its outline rounded off the voxels' steps: each corner's coverage (the share of the four columns round it that
  are water at its level), bilinear across the quads; the water ends where it is a half (`vIWE > 1` discarded),
  so a stair of columns along a slanting bank is drawn as the slant, a convex corner cut round; the bank's
  columns at its level or higher carry the sheet where the outline crosses them, under their ground; the edge
  fades into the scene behind it where the refraction is on;
- a vehicle or a boat standing in it seen through (the water under and round the hull, not a hole), and past the
  air a vehicle has just left (its column's top not yet lowered);
- a pond's bank above the water is the ground it was dug in (world/gen/terrain/terrain.js: the 'water' surface's mud only up
  to max(0.3 m, 0.6 of a voxel) over its level);
- water of the scene's own under the sea's level is the sea's (`drownedBySea`: a river's mouth, a plain's channel
  at a spring tide's high water): not drawn, the sea's surface is (render/ocean.js finds the bed under it). A
  ship's own sea (its hull's box) keeps what floods in it; the sheet is made again as the tide moves by 5 cm.

### The pond (AAA-6)

A pond is the inland sheet's still water in a hollow of the ground: its columns off every water path
(render/waterSurface.js `onWaterPath`: not in a river's, a stream's or a race's channel). Over it the sheet does
four things more than over a river (numbers: src/files/rules/horizon.json `pond`):

- **Its outline is the ground's.** The sheet is carried on under its bank for `bankReach` (1.25 m): the bank's
  columns of earth, grass, sand or mud (sim/groundRamp.js `RAMPED_M`, or laid as ground) whose ground stands at the
  water's level or a voxel over it, ring by ring (`pondBank`), counted as its water for the outline. The ground's
  smooth surface (render/mesher.js: its height field blurred over the columns) hides it where it rises over the
  water, so the shore is where the two meet. Ended at its own columns, the sheet's outline was the voxels' coverage
  (a digitised ellipse cut at its corners: an octagon at a glancing look), and the dip of the smoothed bank under its
  edge showed as a dark band, the sheet over it as a lifted slab.
- **It sits at its level.** The terrain's water level rounds up to a whole voxel, and the bank's ledge of columns as
  high stood flush with it (the shore drawn where the two met within millimetres, along the voxels' rows). Where the
  water's voxels are not drawn (Water reflections *sky* or *planar*; render/view.js sets `seeThrough`), the pond's
  sheet lies `sink` (0.4) of a voxel under its top voxel's top; its depth less by as much.
- **Under a tree's crown.** A crown reaching over the water (`canopy`: leaves, needles, twigs) is not its surface:
  `topUnderCanopy` looks under it, for the sheet and for render/voxels.js `waterTops` (the water there was drawn as
  voxels, an opaque slab with a dark side: the teaser-pond's near-left wedge).
- **Its murk.** Its water has a turbidity of at least `murk` (0.3: silt and plankton), per vertex (`aIWM`, 0 on every
  other water): the bed is seen in the shallows and goes into the water's own brown-green over the depth, which runs
  smoothly from 0 at the shore. The brown blotches across it were the bed's mud (the *waterEdge* layer,
  render/pbrBake.js) with its pools of standing water cut at one level of its noise: hard patches of mirror
  reflecting the sky between patches of lit mud, seen through the water. Their edges are soft now, and the murk
  hides them past the shallows.

Round its shore a terrain area can go over into what lies round it in patches (`feather`, m: world/gen/terrain/terrain.js
`featherIn`, horizon.json `areaFeather`): the rescue team's pond has a wet mud margin running out into the grass over
its outer 1.2 m, a bay to the north-west, a little roughness in its bed and bank, and stones and sedge on three banks
(areas with surface *keep* and their stones and grass tufts). Tests: [test/pond.test.js](../../../test/pond.test.js)
(the outline: no straight side over 1.6 m, ≥ 50 sides within 3 cm, no turn over 40° in ~1 m; the sheet at or under
its bank on every ray from the middle; its depth smooth from the shore; the sea's material and uniforms as they were,
no pond's murk on a river). Left: the WebGPU path (render/tslMaterials.js) does not have the pond's murk (`aIWM`) nor
its sink yet.

The water's value noise is hashed without `sin` (render/ocean.js `oHash`, oceanShore.js `swHash`,
waterOptics.js `wHash`, puddleWaves.js, waveSpray.js): sin of a large argument loses its digits on the GPU and
draws the foam in squares far from the origin.

## Reflection and refraction

Water's surface works as the glass does (render/windows.js), with water's own index, n = 1.333
(render/waterOptics.js `fresnel`, `apparentDepth`; `WATER_SURFACE_GLSL` in the shaders).

- **Fresnel**: the share reflected by the full Fresnel equations (the mean of the s- and p-polarised
  reflectances), ~2 % looking straight down, ~6 % at 60°, a third at 80°, all of it at a grazing look; the rest
  goes into the water. Shallow water is clear seen from above and a mirror seen low across it. From under the
  water the surface mirrors everything past the critical angle (48.6°).
- **Reflection of the scene** (render/waterMirror.js): the scene drawn again from the camera mirrored in the
  water's level, at half resolution, with nothing below that level drawn (the near plane made the water's plane:
  oblique clipping). One level a frame, shared: the sea when there is one, else the pond, river or puddles that
  fill most of the view, and every water within ~0.6 m of it (a puddle a little higher looks it up where its line
  of sight meets that level); others mirror the sky's colour. The ripples (the wind's, the rain's rings, the
  rings of someone wading) swing the reflected ray by their slope.
- **Refraction**: as the first water is drawn, the scene drawn so far (the bed, the banks, the legs of whoever
  wades, the stones) is copied, colour and depth; the water looks it up where the ray bent by Snell's law
  reaches the bed. The bed looks nearer than it is (depth/1.333 looking down, depth·cosθi/(n·cosθt) at a slant)
  and shifts with every ripple. Ponds and rivers then dim and tint it over the light's path down to it and back
  up (the sun's ray and the line of sight, both bent steeper in the water), lay the caustics on it, and scatter
  the water's own colour in front; under a pond's surface its water voxels are not drawn, the bed is. The sea's
  floor is tinted for its depth already (addUnderwater) and is only bent. Something nearer than the water at the
  point looked up (a leg in front) is not taken for the bed. Puddles are a few centimetres deep: the bend is less
  than a pixel, the ground under them is drawn as it is. Where the bent ray's point falls off the copy (the
  water at the screen's bottom edge looking down to a bed below it), the point is mirrored back in across that
  edge (`wRefrUv`, `refrUv` in JS; FEAT-344): each pixel reads its own place a little inside, the bed's
  continuation. It was clamped axis by axis, which read the copy's edge row for every such pixel and drew vertical
  streaks up the water's bottom ~40 px.
- **Cost**: the mirror only covers the part of the screen the water does (the mirrored camera's view narrowed to
  it), is not drawn when no water is in view, and does not draw the shadows again; the copy is a blit. The
  refraction is taken where the scene is drawn into a texture in linear light (with ambient occlusion or
  volumetric smoke: full quality); drawn straight to the screen (lower quality steps), the water shows its own
  colour over its bed.
- **Settings**: Graphics › **Water reflections**: *off* (the sky's colour, nothing seen through), *sky only*
  (the refraction), *planar* (both; the default).
- **A NaN under the water draws it black**: the water shows the copy as it is, so a surface whose light comes out
  NaN under the water (unseen on the screen, the water covers it) draws the water black. The voxel surface blends
  a triangle's layers by weights up to 5^32 at a pane's corner, and water's layer is glass: the bed against the
  water is such a triangle. Their normals' sum is scaled by the weights' total before it is normalized, else its
  squared length passes the float's range (render/pbr.js pbrMain). To debug a black water: read the copy
  (WaterMirror.behind) for NaN before the water's shader.

## Breath bubbles that give a diver away

The air a man lets go under water as he breathes, risen to the surface as a patch of foam rings that those
looking at the water may notice. Built on the bubbles above (sim/waterBody.js: no system of its own), the one
surface's shader and the one perception. Showcase: `?scenario=diverBubbles` (src/scenarios.js;
public/scenes/diverBubbles.scene.json): a channel ~2.8 m deep through a meadow, two blue scuba divers swimming
along it under water from its west end, a red guard on his round on the north bank.

- **What he lets go** (`breathOut(w, st, p, dt, o)`, `BREATH`): o `{ kind, effort (0..1.5), depth, surface,
  rising, held, leak, seal, purge }`, the same for an agent (ai/swim.js sets `m.breathOut` each step under water,
  `breathState`; the simulation lets it out: sim/simulation.js) and for you (player/walk.js):
  - *open circuit* (a scuba set; your firefighter's cylinder too): his whole breath every breath, 12 a minute of
    ~1 l resting, ~26 of ~2.2 l working hard; the same lungful deeper holds (1 + d/10.33) times the air
    (`surfaceLitres`): a bigger boil, a wider patch;
  - *a held breath*: nothing until the urge (40 % of his breath used), then a trickle (~0.035 l/s, more working),
    and a burst of ~1.8 l blown out on his way up shallower than 3 m (to breathe in at once);
  - *a rebreather*: nothing, but for a leak (`m.diveGas.leak` 0..1: 0.1 l/s at 1), its loop (6 l) vented as it
    expands on the way up (6·Δd/(10.33 + d) l), a purge (`m.purge`: half the loop at once) and a puff past a bad
    seal (`kit.badSeal`) each breath;
  - a man held under by his load holds his breath the same way, his last air going as he drowns.
- **Its plume and the patch** (`releaseAir`, `stepBubblePatches`; the numbers and the pure rules in
  sim/bubblePatches.js, which the senses read too: `PATCH`, `patchRadius`, `patchShow`, `surfaceClutter`,
  `patchOf`): each release rises as a plume carried by the current (`w.bubblePlumes`, at most 96), its big
  bubbles leading at `PATCH.rise` 0.45 m/s, and boils up after depth / rise s (6 s from 2.7 m) as a patch
  (`w.bubblePatches`, at most 32: the oldest dropped) of radius 0.25 + 0.12·depth + 0.12·√litres m; a plume of
  the same man surfacing within 0.9 of a live patch's radius feeds it (a still diver keeps one boiling), else it
  starts a new one (a swimming diver leaves a trail of them). A patch shows by its air of late (`amt`, decaying
  over 2.5 s; full at 2.5 l) and boils 2 s + 0.4 s a metre of depth after its last feed (the small bubbles
  straggling), then fades in 2 s. Near the eye (`w.bubbleLod.near`, the quality tier's) the release is drawn as
  bubbles too (`bubbleBurst`); farther, only its plume.
- **The surface hides it** (`surfaceClutter`, once a second for each patch, `P.hide` 0..1): the rain's rings (all
  but gone at 8 mm/h), the wind's waves and whitecaps (from 3 m/s: a sea's sooner than a pond's), a current's
  chop (from 0.4 m/s), stirred water; each takes its share of what is left.
- **Its burble**: a noise at the patch on the surface (ai/perception.js `emitSound`, kind `bubbles`, `BUBBLE_DB`
  44 dB at 1 m for a litre, +10·log10 litres; once each 2 s a patch): heard ~10 m off, not across the water. A
  guard's own side's burble is nothing to look into. A diver more than 0.8 m under makes no rings, wake or slosh
  up there (sim/wading.js): his bubbles are what gives him away.
- **Seen by those looking at the water** (ai/perception.js `noticePatch(obs, P, dt, ctx)`, `PATCH_SIGHT`): only
  in his field of view (`viewFactor`: behind him, never), with a clear line to it (the bank, a wall), within 40 m
  × the light (`lightK`: the naked eye at night next to nothing; a torch's beam on it, night vision) × √ how
  strongly it shows (less what the surface hides) × its size (√(r/0.6), at most 1.6) × the angle he looks down at
  it (from a tower more of it than from the bank); noticed over a moment as anything is (`noticeRate`), 1.8×
  faster for an alert man (alerted, investigating, searching, engaged). One memory a maker (`obs.patchAware`): a
  trail of patches builds on what he has noticed. A man under water with a breathing world (`target.breathOut`,
  your `bubbleSrc`) is located by his bubbles (`perceive`, `BUBBLE_RANGE`) only once his patch is noticed; the
  squads' sight asks it the same way (`patchWorld`).
- **What the guard does** (ai/enemies.js `watchWater`, four times a second, `PATCH_WATCH`): a patch noticed of
  anyone not on his side (yours: hostile to the guards; a red guard's own divers: nothing): a shout and
  `bubblesSeen`, his eyes kept on it (`e.lookAt`), his team sent (`investigate`) or he goes himself to the dry
  bank nearest it (`bankNear`); the trail followed (the diver's newest patch; a new bank once it moved 4 m); seen
  again while he watches, or alerted already, a burst into it from within 28 m, aimed 1.5 m under its middle
  (`fireAt`); forgotten 15 s after his last patch. `w.bubbleLog` keeps what was noticed and fired at.
- **Drawn on the one surface** (render/waterOptics.js `wBubblePatch`, on the sea and the inland water alike;
  uniforms `uWBubble`, `uWBubbleT` set by render/bubbles.js `updatePatches`): the middle domed by the upwelling and
  white where it boils hardest, rings of froth carried out and thinning, flecks popping over it, its slope on the
  surface's normal; the nearest within the tier's reach, `TIER_SECTIONS.bubbles` (render/quality.js): ultra 8
  patches to 260 m, 3 rings, drawn bubbles within 80 m; high 8 / 200 m / 3 / 60 m; medium 6 / 140 m / 2 / 40 m;
  low 4 / 90 m / 1 / 25 m; lowest 2 / 60 m / a plain fleck / 15 m. You see the same patches the guards do.
- **The cost** (test/diverBubbles.test.js): 32 patches and 96 plumes stepped with 12 guards looking at them four
  times a second: 0.11 ms a step in node; the showcase's guards' AI with the watch 0.8 ms a step; the patches'
  upload a frame 0.05 ms (0.1 at the 95th percentile) (8 slots in the shader, skipped when empty).

## Limits

- **Water lookups**: sim/shake.js `waterAt`, sim/stirrers.js `waterSurfaceAt` and player/walk.js's own lookup are
  still their own (they agree on still water; only the model sees through a hull and knows the kinds): to move
  onto `waterBody` one at a time.
- **Rings**: three ring systems beside the wave field: the wading rings (`w.wadeRings`), the cetaceans'
  (`w.splashRings`) and the shake's tremble; a tank's own bow rings (sim/tankCrush.js, the vehicles' file) beside
  its wake.
- render/puddles.js (water spilled on floors) still flat blue quads, not the shared surface.
- **The wave field** has no dispersion, so a fast body's V narrows with its speed (asin(c/V)) instead of keeping
  Kelvin's 19.5° in deep water, and a slow one in deep water sheds rings, not Kelvin's fan; it covers 40 m round
  the eye only (a boat's wake further off is its white water); the waves do not move floating things, nor the
  blood.
- **The blood** is one layer through the water's depth (no cloud sinking or rising, no plume under the surface
  seen from below the water); it does not go into the run-off's flow (a puddle's blood stays where it went in) nor
  out of the world's edge; past 96 tiles (~6 000 m²) a cloud spreads no further and new blood elsewhere is not
  added.
- **Breath bubbles**: the squads' men watching the water see a diver by his patch but do not go to the bank or
  fire into it as a guard does; a round into the water does not reach the diver under it; the patch's burble is
  a sound you do not hear in the editor's preview (only the walk-through plays it: audio/burble.js); the
  surveillance cameras ask `perceive` without the world (a diver's bubbles there to be seen as before); a patch on
  a puddle or the rain's sheet is not drawn (no one dives there).
- The squad's men knocked into the water by other means than a throw (a fall off a deck, a slip) settle to the
  swimming level without a plunge.
