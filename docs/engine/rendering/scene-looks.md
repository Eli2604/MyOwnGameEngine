# Scene looks: the forest, the city, the carrier and the rest

How particular worlds are dressed on top of the [world surface](world-surface.md): the forest floor and trees, the
city's streets, the carrier's steel, the tank field's tree lines. None of it is a draw call or a program of its own
unless said: the surface's layers are one shader. PLAN3 phases:
[AV](../../plans/history/plan3-m-az.md#phase-av--the-aaa-look-on-the-other-scenes),
[DJ](../../plans/history/plan3-da-dn.md#phase-dj--scene-looks-fixed-after-the-round-5-check). Trees close up (bark, moss, ivy, ants):
[world-and-places.md "Trees close up"](../world/terrain-and-vegetation.md#trees-close-up).

## The forest (any world with trees)

- **The floor under the crowns** (render/forestFloor.js): each column's crown overhead (its leaf and needle voxels,
  blurred over ~1.5 m) turns the soil and grass drawn there into leaf litter (fallen leaves over humus, twigs) or
  needle litter (whichever crown is over it), in patches with a ragged edge, and the rocks' tops there mossy. The
  grass's tufts and blades are left out where the litter covers the ground and shortened at its edge. The surface
  takes the layer per vertex, so the height blend joins litter to grass and soil.
- **The bark** (render/trees.js) is the library's (the oak's furrows, the willow's greyer and finer, the pine's plates:
  `barkPine`), triplanar on the tree's position at rest (the wind does not make it swim), moss and damp up the foot of
  the trunk. The oak's bark is pale with grey-lit ridges, soft grey-green lichen crusts and shallow cross cracks. The
  simulation's char puts the char's surface over it (its ridges first) and its heat embers in the cracks (in the
  bloom). A trunk's shaded side is filled by light bounced off the ground and through the leaves (`BARK_FILL_GLSL`:
  the hemisphere's colours, so it follows day and night).
- **The trunks' shape**: segments are 8-sided open tubes (16 triangles); close by (within `BARK_ROUND_M`, 8 m, of a
  batch's bounds) a batch's bark is drawn with 16 sides, the same instances in the same draw (`TreeBatch.lodSides`;
  off on low and lowest: `roundBark`). Each segment tapers to the radius of the segment carrying on from its top
  (`segTapers`, carried per instance in `aLeafS`, `BARK_TAPER` in the shader), so a wider segment never ends in a step.
  An instance's normal is taken by the inverse transpose.
- **The leaf cards**: drawn at 512 texels, each leaf shaded from its stalk to its tip, its midrib and veins, the ones
  behind darker (the pine's needles in pairs along their twigs); their normals bent out from the crown's middle, so a
  crown has a sunny and a shaded side; the sun through them from behind (after the shadow: only the outer leaves), a
  little wrapped round (both per kind: `leafLook`; a pine's dense crown bends less). Twigs go from 15 m, inside the
  crowns where the cards hide them.
- **Trees batched**: the trees of one kind in a 64 m cell are one instanced draw for the bark and one for the leaves
  ([draw-calls-and-culling.md](draw-calls-and-culling.md#draw-calls-what-a-frame-costs-the-cpu)). Shaded from their
  voxels twice a second close by, every 2 s to 80 m, every 5 s beyond; trees and grass upload only what changed.
- **The crowns' shadow** goes by tier and within the shadow map (`leafShadow`), with a tenth of hysteresis.
- The great forest's wide view (Intel UHD, every pass): 3.7–4.7 M triangles a frame on high, ultra and medium, 2.7 M on
  low; ~560 draws on high, ~455 on low. Its first meshing gets 120 ms a frame (the smooth surface replaces the cubes
  after ~100 s at load there).

## Steam that thins as it spreads

render/smoke.js `steamDepth`, the particles and render/volume.js alike: the visible part of steam is the vapour beyond
what the air can still take up, the ambient counted as never above 88 % humidity, less a little depth in every cell (a
thin trace has evaporated): a plume shows near its source and thins out as it spreads, even in humid river air. Its
particles are drawn as wisps: thinned by a drifting noise over the world, each squashed along its own angle, a cell of
steam never more than about half opaque.

## The fog banks

render/weatherZones.js writes the fog banks' uniforms; they are marched by the one media pass
([particles-fire-media.md](particles-fire-media.md#one-media-pass-rendermediajs)), after the flames and before the
bloom: along each pixel's ray, through each zone with fog (its soft outline), thick at the ground and thinning with the
height over it (the world's ground under it: its columns' tops under the trees, not their crowns; gone above the bank's
height), broken by slow drifting noise; `fogSteps` steps (12 ultra, 8 high, 6 medium, 4 low). On by default
(`GROUND_FOG.on`). The pass blends over the frame without clearing it first. It fades with depth and height and closes
round you as you walk in. Without post-processing (lowest) the banks are drawn as points cut off by the ground.

## The city (`?scenario=city`)

The streets are concrete voxels by colour (library/models/cityStreets.json).

- Two layers, `asphalt` (the binder round its aggregate's stones, hairline cracks, patched repairs, oil stains) and
  `paving` (0.5 m slabs, gritty joints, chipped edges, a cracked one, old gum, stains). render/worldSurface.js
  `streetLayer` draws concrete laid dark as asphalt (carriageways, car parks), pale and warm lying flat at street level
  as paving (pavements, platforms, the forecourt), soil coloured green as grass (the lawns); walls, slabs and roofs stay
  concrete.
- Glass is dark and part metallic (`m` 0.6): a window mirrors the sky.
- Decals from its voxels (render/decals.js `voxelDecals`): under every window a sill the grime streaks from, over it an
  opening's head for the soot, the eaves' longer run under every wall's top over 3 m.
- Road markings (render/cityMarks.js) are decals, not voxels (the grid is a metre; a line is 12 cm): from the streets
  the traffic drives by (src/world/gen/city/streets.js, `world.city.S`), the centre line (dashed on a street, double on an
  avenue), the lines between lanes going the same way, the edge lines, a stop line at each junction and a zebra at
  each crossing; thin quads just over the road, one mesh, one draw call, worn white paint (a noise in the alpha).
- Entrance canopies (render/cityProps.js): over every block's main entrance (where models/cityBuilding.js leaves its
  voxel slab out), a slab 1.4 m out at 2.8 m on two tie rods, a painted fascia: two instanced draws for all of them.
  Props meant to read as painted are matt (a metal fascia at dusk mirrors the dusk).

## The carrier and the rooms

- The flight deck (deckSteel) is the `nonSkid` layer: a dark grey coat with grit rolled in, the plates' welded seams
  under it, tyre streaks and fuel stains, worn paler in patches; the painted markings keep their voxels' colours (tint
  weight 0.9).
- The island, the bulkheads, deckheads and pipes below are `paintedSteel` (2 × 1 m plates, welded seams, rust weeping
  down from a few points, chipped paint: the voxel's colour the paint's), the passageways' decks non-skid, and the hull
  drawn round the slice (render/hull.js) in the same painted steel, its bands' colours from its vertices.
- The camp: its doors, water tanks and gate post painted steel.
- The furnished house: brick plastered inside, plaster ceilings, an oak floor and floor tiles (finishes, see
  [world-surface.md](world-surface.md#finishes)).

## The armour range and the tank field

- Grass (moist, green) either side of the firing lane in the ground's own layer (library/models/road.json,
  `inGround`: no step, nothing raised into a line of fire), the lane itself beaten earth from the firing point to the
  berm, the meadow round it (`view.edge: 'grass'`).
- **Tree lines** (render/edgeTrees.js; a scene's `view.edgeTrees`): at metre voxels a tree is a few leaf voxels, so
  trees stand past the field's long sides on its edge ground, in clumps with gaps, drawn and never simulated: each kind
  (oak, birch) grown once in a small world of its own at 0.25 m and drawn by render/trees.js, its bark segments and
  leaf cards copied to every spot (turned, scaled about its foot) into one TreeBatch a kind: two draws a kind, four
  with the shadow, whatever their number; the wind and the season as the forest's. Fewer on the low tiers (`cover`).

## Water, sea and other fixes

- Undersea grounds are dressed with kelp and sea-grass blades and coral heads (render/underseaDressing.js); the
  camera's murk under a lake's or lagoon's water (render/submarine.js `cameraWater`, run with or without submarines).
- The orbit camera is kept out of the sea's surface (render/view.js `keepEyeOutOfSea`).
- A charge under water draws no fireball or flash (sim/explosions.js).
- The snow's mesh reaches the box's edge (render/snow.js).
- The crag is drawn with the rock's relief and the library's rock (render/climbRock.js `rockRelief`).
- Glacier ice is drawn as firn (matt, relaxed as ground) and pebbles as gravel.
- Mist puffs are capped at 0.8 (under the bloom's threshold: hundreds lit at the sun's 1.2 became one glowing blob).

## Limits

- Several of these looks (the carrier, the finishes without voxels, the camp, the armour range, the tree lines, the
  canopies) were node-tested but not all checked in a browser when they were made.
- The scenes' openings: the great forest's opening camera sits inside a tree crown; `riverPatrol`'s faces away from
  the camp ([PLAN3 AK](../../plans/history/plan3-m-az.md#phase-ak--river-patrols-in-the-great-forest)).
