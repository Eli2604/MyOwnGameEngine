# Terrain, the forest floor and trees close up

The ground of a place (`terrain`: areas, surfaces, characters, a ground taken over from a scene), what grows on it
(ground cover and webs) and the trees seen close (bark, moss, fungi, ivy, ants). The Terrain mode's brushes and tools
that edit all of this are in [editor-and-tools.md](../editor/terrain-tools.md); the
tree models and kinds are in [models](models.md#models-and-their-parameters).

## Terrain

`terrain` (world/gen/terrain/terrain.js, edited with editor/terrainPanel.js) is the ground of a place: a bed of ground `base`
metres thick over the world's ground layer, of one surface, and on it a list of **areas** in `params.areas`, saved
with the scene like any parameter (its surfaces, an area's fields, a new terrain's areas, its parameters and the builder's
numbers: src/files/rules/terrain.json; the vegetation's mixes, forests, fields and scatter numbers: vegetation.json; the
trees' numbers: trees.json, their label and parameters the model file public/library/models/tree.json: FEAT-490, the
[models page](models.md#the-generators-kept-in-code-thin-model-files)):

```jsonc
{ "type": "terrain", "x": 15, "z": 15, "params": { "width": 30, "depth": 30, "base": 1, "surface": "grass",
  "areas": [
    { "name": "Hill", "shape": "ellipse", "x": -6, "z": -5, "width": 12, "depth": 9, "rotation": 0,
      "height": 3, "mode": "add", "slope": 4.5, "profile": "smooth", "noise": 0.3, "surface": "grass" },
    { "name": "Pond", "shape": "ellipse", "x": 6, "z": 5, "width": 7.5, "depth": 5.5,
      "height": -1.2, "slope": 2, "surface": "water", "level": -0.2 },
    { "name": "Lava field", "shape": "polygon", "x": 0, "z": 8, "points": [[-3, -2], [3, -2], [0, 3]],
      "height": -0.6, "slope": 0.5, "surface": "lava", "level": -0.2 }
  ] } }
```

- **Footprint**: `rectangle` (width × depth), `ellipse` (across x and z), `polygon` (`points`, [x, z] in metres in the
  area's frame); `x`, `z` in the terrain's frame (from its centre), `rotation` in degrees.
- **Height**: `height` metres; `mode` `add` raises a hill or a plateau (+) or digs a pit or a lake bed (−) on the
  ground as the areas before left it, `level` flattens the ground at `height` above the base (a terrace, a pad). The
  flanks lie inside the footprint: `slope` metres wide (0: a cliff), `profile` smooth, linear or dome; `noise` metres
  of roughness. A pit goes down to the world's ground layer at most.
- **Ragged edge**: `feather` metres (0: none): within it of the outline the area's surface lies in patches (a noise
  of ~0.9 m and ~0.35 m patches against how far in it is: world/gen/terrain/terrain.js `featherIn`, src/files/rules/horizon.json
  `areaFeather`), so a pond's wet mud goes over into the grass in patches, not along a line; its height as it is.
- **Surface**: `grass` (a turf of grass on soil; `moisture` dry < 0.15 kg/kg, green > 0.6; `tall` metres of tall grass
  over it: real grass fuel, a fire runs over it, and its blades are drawn), `soil`, `mud`, `sand`, `gravel`, `rock`,
  `volcanic` (basalt), `ash` (volcanic ash and cinders on basalt), `snow` (`snow` metres of the snow field,
  sim/snow.js, on frozen soil: it lies, settles, is trodden and melts like snow that fell), `water` (a mud bed filled
  with water to `level` metres above the base: a lake, a pond), `lava` (a basalt bed filled to its level with molten
  basalt at 1180 °C: it glows, flows, sets what it touches alight and crusts over as it cools), or `keep` (only the
  height changes).
- **More grounds**: `whiteSand` (coral sand), `blackSand` (volcanic, on basalt), `pebbles` (shingle: granular, laid
  unanchored, loose), `desert` (desert sand with `dunes` metres of transverse dunes built by the wind towards
  `duneDir`°: a gentle windward rise, a steep lee), `beach` (sand falling `beachDrop` metres across its depth to its +z
  side, water to its `level`), under water `seagrass` (blades on sand), `kelp` (stipes on rock up to 40 cm under the
  surface, a column in eight), `coral` (a reef of coral in five colours, coral heads on it), `seaweed` (low weed on
  rock), `hotSpring` (a sinter rim, water at 70 °C held hot), `glacier` (glacier ice under snow that never melts),
  `hotGround` (steaming tephra on basalt at 160 °C). Each is a material of its own (sim/materials.js: whiteSand,
  blackSand, desertSand, pebbles, coral, seaweed, kelp, seagrass, glacierIce, sinter; appended, so older ids keep their
  meaning) with its look (render/pbr.js) and its behaviour: the sands blow by their grain (sim/sand.js `SANDS`:
  Bagnold's threshold ∝ √((ρs − ρ) d): the desert's at the least wind, the black basalt grains at the most; a drift is
  laid in its own sand), pebbles are loose, coral is hard and brittle, the sea plants do not burn, the sands, pebbles,
  coral and sinter count as ground for wheels, blasts, crushing and the take-over.
- **Stacking**: areas apply in their order; heights add up (or level what is there), the last surface covering a spot
  wins. `enabled: false` leaves one out.
- **Character** (`character`, world/gen/terrain/terrainCharacter.js), applied after the areas and the brushes (the brushes'
  painted cells are left as painted):
  - `volcanic`: a heat field over it (`heat` °C the hottest, in patches ~4 m across, falling to its edge with its
    slope): ≥ 1050 °C the ground sinks into a pool of lava (molten basalt, held molten), ≥ 250 °C bare basalt, cooler
    ash and cinders and black sand; `vents` steam vents per 100 m² where it is over 80 °C. The ground is laid at its
    heat and held there (geothermal, below); no volcano object is needed.
  - `eternalSnow`: above the snow line (`snowLine` m over the base, ragged by ± 40 cm) snow `snow` m deep that never
    melts below that depth (`world.snowKeep0` → the snow field's `keep`, sim/snow.js); `glacier` m higher, glacier ice
    under it.
  - `boulders`: `boulders` per 100 m² (library/models/boulder.json), sizes round `boulderSize` spread by `boulderSpread` (a heavy
    tail of big ones), scattered when the scene is built (voxelizer.js `expandVegetation`).
  - `reef`: a reef under water only (its bed, crest, slope, coral, sea grass, kelp and its sea life;
    [editor-and-tools.md](../editor/terrain-tools.md#a-reef-painted-under-water)).
  - Also in world/gen/terrain/terrainCharacter.js `CHARACTERS`: `dune` (rows shaped by the wind: a blow-out, paths, marram
    grass), `snow` and `avalanche` (a snow-covered area with an avalanche potential), `lava` / `lavaStream` (a stream
    of molten lava). Their options are in the Terrain panel and the model's params.
- **Geothermal** (sim/geothermal.js, the terrain's `geothermal` built into `world.geothermal`, one set per terrain):
  vents (~30 kW and 10 g/s of steam each into the air), hot ground in ~2 m tiles (its top three voxels held at their
  heat: it melts snow on it, rain does not cool it; ~8 W/m²K into the air), hot springs (their water held at 70 °C,
  ~1.5 kW/m² and 0.6 g/s/m² of steam into the air), lava pools (held at 1180 °C, molten). A vent or a spring keeps its
  air block awake.
- **Generated vegetation stays as it was when the scene is edited**: the trees, shrubs and boulders
  `expandVegetation` scatters come after the scene's own objects; each is seeded (its shape, a crown's leaf fill) by
  its place among them (`seedAt`), not by its index after the objects, so placing or deleting an object does not
  re-roll the forests (sim/bake.js `BAKE_VERSION` 2;
  [PLAN3 GB](../../plans/history/plan3-ga-gq.md#phase-gb--no-voxel-cubes-after-an-edit-rebuildkeep)).

**How it is voxelised**: a height field laid as columns (the voxelizer's `columns` shape): under the hills only a shell
of ground (`shell` metres; the rest hollow), down at least to the lowest neighbour's top so no gap shows at a step. Its **paving** and **asphalt** (concrete
voxels, `laid` in `SURFACES`) are marked as laid ground (`sim/world.js F_GROUND`): drawn and driven as ramps
over their voxel terraces as earth is, a road up a hill not stepped ([world-surface.md](../rendering/world-surface.md), FEAT-48).
Objects on it stand on its surface with y *auto*. Burning at start lights its grass nearest its centre. Two ground
materials: **mud** (wet soil: heavy, ~2.2 kJ/(kg·K), it holds water) and **tephra** (volcanic ash and cinders: porous
basalt, ~1.1 t/m³, insulating, it melts as basalt does; drawn as loose dark cinders on the ground's smooth field,
render/pbr.js gravel with its own colour, `TINT_OF_SIM`).

Phases: [PLAN3 CW](../../plans/history/plan3-ca-cz.md#phase-cw--the-terrain-editor-more-a-topographic-map-weather-areas-with-a-character-forests-grounds),
[FO](../../plans/history/plan3-fo-fz.md#phase-fo--the-round-5-look-problems-the-hands-at-the-aimed-pistol-water-on-the-land-the-terrain-showcase).

### A taken-over ground

The Terrain mode's *Take over this ground* (world/gen/terrain/groundTakeover.js;
[editor-and-tools.md](../editor/terrain-tools.md)) turns the ground a scene built in code
laid into a terrain with a `params.heightmap` (world/gen/terrain/terrainHeightmap.js):

```jsonc
"heightmap": { "cell": 0.25, "nx": 212, "nz": 124, "x0": -26.5, "z0": -15.5,
  "top": "4,0*20,1,…", "depth": "6*30,…", "s": "0*12,2*40,…", "fl": "0*26288",
  "palette": [{ "surface": "grass", "top": "grass", "moisture": 0.2, "layers": [
    { "m": "grass", "n": 1, "color": [0.32, 0.42, 0.2], "v": 0.06 },
    { "m": "soil", "n": 0, "color": [0.3, 0.24, 0.16], "v": 0.06 }] }, …] }
```

Per node (`cell` metres apart from `x0`, `z0` in the terrain's frame, on the voxel columns' centres): `top` the
ground's top in cells (saved as the step from its left neighbour), `depth` how deep its column goes, `s` its kind of
ground (1 + its palette entry; 0: no ground there: a building's footprint, the sea), `fl` the water standing on it
(cells); each run-length coded text. A palette entry's `layers` run from the top down (`n` cells thick; the last,
`n` 0, to the column's bottom), each with the colour and colour variation the generator gave it.

The terrain's field starts from it (no ground where it has none) instead of the flat bed; its areas and brush layer
apply over it as on any terrain, and a cell an area or a brush paints takes that surface's own materials. Its columns
go as deep as the generator's did where the ground is as it was (else the usual shell), and are laid into empty cells
only. The scene builds it after its other objects (models/voxelizer.js: they stand where they stood), the generator's
ground stripped first by the same rule that sampled it, and before the vegetation its areas and brushes planted.
Between nodes (built at another voxel size) the heights are bilinear.

## The land to the horizon

FEAT-335 (the AAA roadmap's [A11](../../plans/history/AAA-plan.md)). Round a scene's box the land goes on to the haze
as a ring of terrain (render/farLand.js `farLand`, drawn by render/view.js `layGround` with the edge ground's
material, render/edgeGround.js `edgeMaterial`, fading to the fog's colour): it was a flat plane at one level.

- **Its heights**: the ground's top at every column round the box's edge, read through what stands on it (a tree's
  trunk, a wall: only the stuffs listed in `farLand.ground`), as one loop (`edgeLoop`); the ring's first row lies on
  the edge at those heights (2 cm under: no step, no gap), holds them for `hold` m, then eases to the loop smoothed
  over `smooth` m, and the land's relief grows in over `grow` m: two noises whose height is the world's own relief
  (`worldRelief`: the standard deviation of its ground's tops, × `amp`, between `ampMin` and `ampMax` m). A flat
  pasture stays a gently rolling field; a hilly place rolls on as hills. Never over the box's top (eased in under it
  over `knee` m: a hill rounds off, not a flat cut).
- **Where it is**: every point of it is outside the box or on its edge (rounded corners, arcs of `corner` points); it
  never covers the place you play in. It reaches `reach` × the box's diagonal (at least `minReach` m), the same at
  every tier.
- **No pop**: built once with the world, no level of detail switched while you move; a tier switch lays it again at
  that tier's density (`rows` out, `side` points along a side), never further or nearer. ultra 8 640 triangles,
  high 5 184, medium 2 664, low 1 296, lowest 576 (`farLandCost`; budgets in horizon.json).
- The trees a scene plants past its edge (`view.edgeTrees`, render/edgeTrees.js) stand on its heights
  (`heightAt`). A scene with no ground along its edge keeps the flat ring (`edgeRing`); a coast keeps its shore's
  skirt (`shoreSkirt`) and the ocean.

Numbers: src/files/rules/horizon.json `farLand`. test/horizon.test.js: the ring continues the edge without a step
and stays under the world's top; it never covers the box; its costs per tier under the budgets.

### Ground layers where they meet

Where two ground materials meet on the smooth surface, a triangle's corners' layers are blended by their height maps
(render/pbr.js `pbrHB`; render/groundBlend.js `heightBlendWeights` is its twin): a corner's weight^4 ×
2^(16 × (its layer's height there + the layer's bias)). The higher wins over a narrow band instead of a fade from
corner to corner: sand (bias −0.2) settles in the cracks of cobbles and rubble and shows on them only where they are
low, grass (+0.18) stands over earth, moss and leaf litter over soil. The height maps are the material library's
(the scanned sets' own, assets/textures `nh.jpg`; the procedural layers' baked height). Biases and the sharpness:
horizon.json `heightBlend`. See [world-surface.md](../rendering/world-surface.md#the-material-library-renderpbrjs-renderpbrbakejs).

### Paths and paving: parallax

The layers of paths and paving (paving, cobbles, gravel: horizon.json `pom.layers`) get parallax occlusion on what
faces up on high (10 steps) and ultra (16), none below (`pom.steps`): the joints sink, the stones stand
(render/pbr.js `pbrPom`). See [world-surface.md](../rendering/world-surface.md#the-material-library-renderpbrjs-renderpbrbakejs).

### Snow on the terrain up close

A terrain's snow (its `snow` surfaces, snowfields, eternal snow) is drawn as the lying snow is: close up a detail
layer by the tier (grain, the wind's ripples, sastrugi, lumps and hollows, glints), fading by distance to a calm
macro variation, blue in the shade, wet and greyer where it melts, grey near paved ground and traffic, thin over
the ground's rises with the grass showing through, its own smooth edge where its cover ends and over the
terraces' higher steps (FEAT-362, AAA-16). Its per-tier costs and numbers:
[snow up close](../weather/snow-ice-and-hail.md#snow-that-holds-up-close-feat-362).

## The forest floor

Any vegetation setting (an area's of a terrain, a `vegetation` patch, the Terrain mode's Plant brush;
models/vegetation.js) can also put down **ground cover** and **webs**, each by its own density, in any mix
(`?scenario=forestFloor`):

| Field | What |
|---|---|
| `mushrooms` | clusters a m² (where they suit, below); `mushroomKind` `mixed` (each where it grows) or one of fly agaric, porcini, chanterelle, honey fungus, fairy-ring champignon, bracket |
| `grassTufts` | tufts a m²: tussocks (some blades dead and straw), seed heads (nodding panicles on culms), sedge (broad arching blades, a brown spike), blue fescue |
| `flowers` with `flowerColor: 'wildflowers'` | daisies, poppies, cornflowers, buttercups, bluebells, clover, foxgloves (the other colours are the plain flower bed) |
| `deadWood` | fallen logs and stumps a 100 m² (model `deadWood`, editor group *Nature*: dry, rotting wood, mossy by its `decay`; it burns) |
| `webs` | spider webs a 100 m², hung in the setting's trees and shrubs |
| `ecology` | 0..1: how strictly each keeps to where it grows (0: wherever its candidate fell) |

The scatter makes one hidden `groundCover` object of candidates (x, z, kind of plant, seed) and fairy rings; once the
scene is built (models/voxelizer.js buildScene → `placeGroundCover`, sim/groundCover.js) each is kept by its
**ecology**:

- **Shade**: per ground column, how much crown is over it (its leaf and needle voxels, blurred over ~1.5 m:
  1 − e^(−metres of crown / 1.2)), and how much of it is a conifer's.
- **Mushrooms** keep to the damp shade (kept with 0.12 + 1.15 × shade), to the dead wood and its edge: on a log or
  stump honey fungus in clusters or brackets on its side (where the ground falls away), beside it honey fungus or
  chanterelles; under conifers fly agaric and porcini, under broadleaves chanterelles and porcini; in the open the
  champignon, and the fairy rings (one in ~150 m², 0.8–2.4 m across, a mushroom every ~22 cm with gaps) only where it
  is open. Each kept candidate is a cluster (fly agaric 1–3, porcini 1–2, chanterelle 2–5, honey 4–9), a quarter of
  them young buttons.
- **Flowers** keep to the sun ((1 − shade)^2.2), bluebells and foxgloves to the half-shade at a wood's edge; they grow
  in drifts of one to three.
- **Grass** thins in the shade (1.05 − 1.1 × shade), sedge where it is shadier, tussocks and seed heads in the open.
- Not on rock, sand, water or a tree; all stand on the ground column's top.

`world.mushrooms`, `world.grassTufts` (`[{ p, k, s, yaw, wilt, gone }]`) and `world.flowers` (with a kind `k`). Each
heat step (a quarter of them in turn) what stands in air over 55 °C wilts (`wilt` 0..1: it droops and browns), over
200 °C it burns (`gone`).

**Drawn** (render/groundCover.js, render/coverFigures.js; the meshes are library files: figure.glb in
nature/plants/mushrooms, grass-tufts and flower-bed): each kind one instanced mesh of a small detailed model at its
real size, its colours in its vertices (the fly agaric's red cap flecked with white warts, white gills, ring and bulb;
the porcini's brown bun and netted stem; the chanterelle's wavy apricot funnel; the bracket's bands), so a forest
floor is at most 17 draw calls (only the kinds near). Culled by distance: 8 m cells, refilled when the camera has
moved 1.5 m (mushrooms to 30 m, grass 40 m, flowers 45 m, the last 15 % shrinking away); grass and flowers move in the
trees' wind.

**Webs in the trees** (sim/groundCover.js `placeForestWebs`): an orb web (a cobweb tangle sometimes near the ground)
by a branch, a trunk or a shrub's stems of a tree in the setting's box, its hub 0.15–2.9 m over the tree's foot (where
you walk into it), its plane upright through the branch it hangs from. It is anchored on the branches as they are
drawn (the trees' skeletons, not their voxels), the ground, a log or a stone: rays in its plane, as sim/webs.js does on
voxels, three anchors or more round it; its hub clear of every branch, none on top of another. A garden spider sits at
the hub of four in ten. Otherwise these are the webs of [Spider webs](../fire-and-air.md): they sway in the air, bead
with dew, burn in hot gas and tear when someone walks through them (sim/undergrowth.js `brushThrough`, for the player
and every walker). `bigWeb({ p, n, radius })` (sim/groundCover.js) makes a web of any size (a giant spider's) for
`world.webs`.

In the Fantasy world: the forest in the fog valley has a fallen pine and a stump, mushrooms in the needles and on the
dead wood, grass tufts and webs in the pines' dead lower branches, beaded in the fog; the great forest's bands have
dead wood, mushrooms, grass tufts and webs (wildflowers in the broadleaf woods' clearings, grass up on the alpine
meadow).

Phase: [PLAN3 BP](../../plans/history/plan3-ba-bz.md#phase-bp--the-forest-floor-mushrooms-grass-wildflowers-and-webs-in-the-trees).

## A corn field

[FEAT-473](../../plans/PLAN.md#feat-473), WP-CORNFIELD. Try it: `?project=cornField` (*Corn field*: a guard walks his
route across it, two horses wander in; `&walk=1` to go in yourself). The numbers: src/files/rules/crowns.json `corn`,
next to the grass's.

**Sown as ground cover.** Any vegetation setting (a vegetation patch, a terrain's area, the Terrain mode's Plant brush,
whose *Forests* folder has a 🌽 *Corn field* button; the Terrain panel's *Corn field* area) has `corn` (stalks a m²; a
field 7–9) and `cornRowAngle` (the rows' way, ° from north–south). models/vegetation.js `sowRows` puts them in rows
`rowSpacing` (76 cm) apart, jittered, their leaves turned across the row, as the ground cover's candidates of type 3
(`[x, z, 3, seed, yaw]`). Once the scene is built sim/groundCover.js `placeGroundCover` stands each on the ground's top
(soil, grass or mud) and sim/crops.js `plantCrops` makes them one field, `world.crops`: typed arrays per stalk (its
foot, height 2–2.5 m, yaw, its lean and its way, its break: `snap` height and `fall`, the passes and strain on it), a
grid of 1 m cells and a cover grid of the standing ones. The save (sim/snapshot.js) takes it as it takes the ground's
marks: a trail stays.

**Broken along the trail.** What goes through it reaches it the way it reaches the ground: every part in the one contact
image (sim/groundMarks.js `stampContacts` → sim/crops.js `cropContacts`, FEAT-246), so a man's boots, a horse's hooves,
a dog's paws, a car's tyres and a tank's tracks (FEAT-258), a body falling, a slide, a cart's wheels all count. Each part
stands for its maker's body (`classes`, by its `by`; an animal by its weight): a print for the stride behind it, a
wheel's patch for itself, widened to the class's half-width `r` (a man 0.3 m, a horse ~0.45, a vehicle's wheel 0.6: a
swath), `margin` m more less and less. One pass (one maker within `passGap` s) puts `push` × its share ×
√(its pace over a walk's, past easing) on each stalk; passes add up. At `break.at` it snaps at the class's height and its
top falls the way the maker went, parted outwards, as far as till its tip lies on the ground; short of it, it is bent and
keeps a share of the lean. Broken it stays broken; each later pass lays it flatter and lower, and the edges of a path
used again give way too. Creeping through (slower than `ease`) breaks nothing. A broken stalk snaps audibly (twigSnap:
the world's noises, so a guard hears it, and the listener's `w.plantEvents`).

**A walker in it** (sim/undergrowth.js `brushThrough`, the player's and every agent's): the standing stalks within
`slow.r` slow him (× 1 − `perStalk` each, at least `min`; on a broken trail few are left standing), count for the
rustle (`sound.leaves` leaves each: audio/physics.js leafRustle) and push his bend (`w.bends`) aside, which the near
stalks part round. **Hidden**: ai/perception.js multiplies what a guard sees by sim/crops.js `cropSight`, e^−τ along the
line of sight below the standing stalks' tops (`hide`: per stalk a m², in 0.5 m cells): a few metres in a man is lost to
sight, more of him shows down his own trail, nothing hides him from above the tops.

**Drawn** (render/cornField.js inside render/groundCover.js, by the grass tufts' rungs, render/coverLod.js; the tier's
`corn.tiers`): near, every stalk in full (a stem, twelve leaves alternating, arching and drooping with a raised midrib
and wavy edges, the lowest two dry; one or two ears in husks with silk; the tassel; three shapes, ~450–500 triangles),
swaying and parting round the walkers, casting the sun's shadow on the better tiers; further, a share of them as card
stalks (32 triangles), swaying; past that, the field as canopy cards a `farCell` (1.5 m) cell, as tall as its standing
stalks and lower where they are broken. A broken stalk is its stub (its torn top pale) and its top lying from the
break, paler. The sway is a shear of each stalk about its foot by the trees' wind (render/trees.js windU), its gusts
rolling across the field, worked out each frame for the near and middle rungs: all in the instances' matrices, so
WebGL and WebGPU draw it alike, with the material library's foliage.

Tests: test/cornField.test.js. Limits: [known limitations](../known-limitations.md#corn-field-feat-473).

## Trees close up

Try it: `?project=oldWood` (*The old wood*; `&walk=1` starts you at the ancient oak). A tree has one level-of-detail
ladder, by its distance from the eye and the tier (render/quality.js `TIER_SECTIONS.treeDetail`; sim/treeDetail.js
`rungOf`):

| Rung | Within | What |
|---|---|---|
| far | past `bark` m | the tree with its family's bark and its leaf cards |
| mid | `bark` m (70 / 50 / 32 / 16 / 0, ultra … lowest), fading in over the outer third | its kind's own bark, moss, lichen and the rain's wet, in the trees' own material (render/barkLook.js) |
| close | `close` m (30 / 22 / 14 / 8 / 0), the nearest `trees` (28 / 16 / 8 / 4 / 0) trees and pieces of dead wood | what grows and lives on it (render/treeDetail.js; the ants and beetles: sim/insects.js) |

- **The bark of each kind** (`barkOf(kind)`, `BARK_LOOKS`): furrowed (oak, ancient oak, willow), smooth (beech, kapok,
  fig: a silver-grey skin, fine wrinkles across it, dark eyes), peeling (birch: white paper, dark lenticels, strips
  curling off over a tan underlayer, the foot dark and rough), plated (pine, larch: dark seams, orange higher up the
  stem), scaly (spruce, fir, juniper), flaking (plane: patches of olive, cream and tan), ridged (maple, apple, poplar),
  fibrous (palms: the family's own). The look is a chunk in the bark's shader (`BARK_LOOK_GLSL`, after the material
  library's surface and before the fire's char), chosen by a uniform, so every bark still shares one program; a look
  with a texture of its own (`barkPbr`) makes the trees of that kind in a 64 m cell a batch of their own (`barkKey`).
  Past `bark` m the chunk is skipped whole.
- **Moss, lichen, wet**: moss on the side facing north (−z: sim/clock.js has +z south) and on the boughs' tops,
  thicker low down, by the kind (`moss`) and the air's humidity; an algae film round it; lichen in crusts, grey-green,
  yellow on the lit side. The rain is the material library's wetness (render/materials.js `MAT_GLOBAL.uMatWx`): dark
  and shining, more on the side the wind drives it onto (`barkWeather`: against sim/wind.js `windDir`) and on what
  faces up, in streaks down the stem; none when it freezes.
- **What grows on a tree** (`treeGrowth(t, w)`): made once, when the tree first comes into reach, from its own seed
  (`treeSeed`: models/tree.js's seed, its kind, where it stands), its kind's bark and its age (its height against its
  kind's full height), so it is the same tree every time: roots flaring into the ground; bracket fungi in tiers on old
  and dead wood (banded shelves on the broadleaves, a pale hoof on a birch, a red-belted conk on a conifer) and honey
  fungus round the foot (autumn mostly); a climber, ivy (evergreen) or a creeper (crimson in autumn, bare in winter:
  `climberSeason`); moss cushions on the north side; lichen rosettes; mistletoe in the crown (apple, poplar, maple);
  resin on a conifer; rarely a wasp nest; fallen leaves at a broadleaf's foot (`litterSeason`: autumn); an ants' trail
  and beetles.
- **Dead wood** (library/models/deadWood.json; `w.deadWood`, `deadWoodGrowth`): a stump, a log and a snag (a `stump` some metres
  long) carry brackets on their damp side, moss cushions and beetles.
- **Saying what a tree carries**: a `treeGrowth` object (library/models/treeGrowth.json, *Tree growth*) put within 1.5 m of a
  tree's foot: `ivy`, `climber` (ivy | creeper), `fungi`, `moss`, `lichen`, `mistletoe`, `resin`, `nest`, `ants`,
  `beetles` (−1: by the tree's seed; 0 none; up to 1) and `dead` (a dying tree: fungi and beetles as on dead wood). It
  has no voxels. (The editor's ivy brush paints ivy on any surface: [editor-and-tools.md](../editor-and-tools.md).)
- **Drawing** (render/treeDetail.js `TreeDetailRenderer`): instances in a few pools shared by every tree in reach
  (roots a bark kind, three kinds of bracket, mushrooms, stems, leaves, moss, lichen, mistletoe, resin, nests), each
  culled by `cullDynamic`; the materials are the library's (render/materials.js `mat`), the shapes one library kit
  (`nature/parts/trees/kit`, tools/authoring/makeTreeParts.mjs; FEAT-491: where each grows stays the tree's own). A tree coming into reach grows
  its things in over the outer quarter of `close` (`closeSet`: a fade in eighths); the pools are filled again only when
  the set of trees, a fade, the season or a tree's char changes. `ivy` (4500 / 3000 / 1600 / 500) caps a tree's
  climber leaves, `litter` its fallen leaves; `shadows` (ultra, high): the roots, brackets and mistletoe cast.
- **Fire and felling**: nothing here touches the tree's voxels (the fire reads those; a marker makes none). A tree
  that is felled or has fallen has no growths; as its bole chars the soft things shrivel and go and the fungi blacken;
  the bark's look gives way to the char.
- **To measure against**: `TREE_DETAIL_SWITCH.on = false` (sim/treeDetail.js), then `setBarkTier(name)` and
  `view.trees.setWorld(world)`: the trees without the look, growths and ants. `?treeDetail=0` sets it at load.

Tests: test/treeDetail.test.js. Phase:
[PLAN3 FJ](../../plans/history/plan3-fa-fn.md#phase-fj--trees-in-detail-close-up-each-kinds-bark-moss-fungi-ivy-ants).

## A tree's height and its foot

- **Its height**: a vegetation setting's trees grow with their `treeAge` towards their kind's full height
  (sim/treeKinds.js `GROWTH` / `grownSize`: an oak 25 m, a spruce or beech 35 m, a kapok 45 m, a jungle giant
  50 m); a `tree`'s own `height` goes to 60 m (it stopped at 16 m), its crown radius to 20 m, its trunk's to 2.5 m.
  The world's top is the limit of what of a tree is simulated. So that as much of it as can be is, the world is
  built taller for its trees (models/voxelizer.js `treeRoom`, `TREE_ROOM`): to the
  tallest tree's top (its foot: its numeric `y`, or for `'auto'` the terrains' surface under it; the trees inside
  composite objects too, by their records in the world, under a parent put down `'auto'` on the ground under it; a ground
  built in code, or taken over from one, not counted: the taken-over world stays the generator's voxel for voxel) and `pad` 1 m
  over it, at most to `maxTop` 64 m and `maxAdd` 2.5 M voxels more than the scene asked for (each voxel, air
  too, is ~95 bytes of the world's fields: ~240 MB). The scene's own `world.size` is left as it is (the built
  world's `size` is the taller one); `world.treeRoom` says `{ asked, top, need, cut }` (`cut`: a tree still past
  the top). `"fitTrees": false` in a scene's `world` keeps its size.
- **Past the world's top** (FEAT-295; the pasture's wood, planes and birches to 21 m in a world of 12 m raised to 16.25
  by the budget, every crown cut flat at one height: "the terrain procedural generated ones seem to be capped in height
  still"): a crown past the top is drawn there, not cut. models/voxelizer.js `overTop`: the voxels a tree's leaf
  primitives would fill above the top (their test and fill share as below it) kept on its record, `world.trees[].over`
  (`[x, y, z, …]` voxel places, `y ≥ ny`; `overMat`, `overColor`); its wood there is drawn from its skeleton as
  before (its voxels at the top anchored, `anchorCutTrees`). render/treeOver.js `overLeaves`: each tied to a voxel
  of its crown (its column's highest leaf, or the nearest column's within 4, else its highest leaf; a crown wholly past
  the top: its highest wood), whose state it takes: it burns, chars and falls with it; render/trees.js draws a leaf card
  set at each, shuffled in with the others (far off the crown thins evenly), its season's colour by its own key. A
  Terrain-mode stroke moves them with the tree (models/treeFoot.js). Rather this than raising every scene's world (a
  voxel of air is ~95 bytes).
- **Its foot** (`y: 'auto'`, models/voxelizer.js `placeObject`): the first ground under the sky in its trunk's
  column, past other trees' voxels and water, down to the world's ground layer (y 0); a tree: the lowest of the
  columns its trunk covers (its `trunkRadius`; models/treeFoot.js `footGround`), at most `TREE_FOOT.maxSink`
  0.75 m under its middle's (at a cliff's edge it does not drop down the cliff), so that on a slope its downhill side
  stands on the ground (it stood a voxel or two up); a stroke sets it down by the same (`groundUnder(…, r)`,
  `world.trees[].footR`). (That layer was not looked at:
  a tree under another's crown on a scene's flat ground found only the crown and stood on its underside, metres up:
  the wildlife scene's copse.)
- **The ground changed under it** (a Terrain-mode stroke laid in part, world/gen/terrain/terrainRebuild.js `regroundTerrain`;
  models/treeFoot.js): the scene's own trees put down with `'auto'` whose trunk stands in the stroke's columns are
  taken up before the ground is laid again and put down after on the ground as it is now, by whole voxels (their
  voxels with their whole state, their skeleton, their origin; a new tree record, so what grows on it is made again
  where it stands): as a whole rebuild puts them. One with no ground left under it at all is taken away. The trees
  drawn again (`view.trees.setWorld`) only when one moved. In the running world a tree whose ground is blasted or
  dug away lets go and falls (sim/simulation.js `checkSupport`). Nothing is looked at while nothing changes.

Tests: test/treeFoot.test.js (FEAT-217), test/treeHeights.test.js (FEAT-295: the scattered trees in their species'
ranges, a crown past the top drawn to its full height, composite trees counted, a trunk on a steep slope).

## Grass clumps, crowns from their branch graphs, far trees as impostors

AAA roadmap A9 ([FEAT-333](../../plans/PLAN.md#feat-333), WP-CROWNS). The numbers: src/files/rules/crowns.json.

- **Grass clumps** (render/crowns.js `grassClump`; render/trees.js `buildGrass`): the ground is cut in cells
  `clumpCell` (0.8 m) across; each is one clump whose tufts share a height (× 0.7–1.3), a lean (up to 0.32 rad, its
  way) and a colour against the ground's (value 0.84–1.12, yellower by up to 0.16, ± 0.04 bluer), each tuft varied
  by `tuftJitter` about them. The ground's moisture (the grass voxel's `moist`, the terrain's dry < 0.15, green
  > 0.6) dries a clump towards straw (`dry.colour`, up to `dry.share`) and shortens it (× `dry.height`); the season
  it is built in sets its height and adds yellow. By tier (`grass.tiers`): the blades in one tuft (ultra 16, high
  14, medium 12 as before, low 8, lowest 6; 4 triangles a blade, one tuft a grass voxel) and the variety (× the
  ranges; 1, 1, 1, 0.7, 0.5). The tier is set by render/view.js setQuality (`setCrownTier`) and taken when the grass
  is built.
- **Crowns from the branch graph** (render/crowns.js `twigsOf`, `nearestTwig`, `placeOnTwig`; render/trees.js
  `build`): a tree's leaf cards stay tied to its leaf voxels (they burn, fall and turn with them), but each stands on
  the twig nearest its voxel (a twig: a branch of its skeleton that carries no other, or thinner than `twigRadius`;
  not the trunk or dead wood): `cluster` of the way out from the twig towards the voxel, at most `reach` m from it,
  slid along it by up to `along` m. So a crown is clusters along its branches with sky between them and a ragged
  edge, not the round fill of its leaf balls. Each kind's numbers over the default (`crowns.kinds`): `leafSize` (×
  the card), `density` (× the cards a voxel), `cluster`, `reach`, `along`, `value` (a card's brightness range) and
  `warm` (± red against blue: its hue range; `cardTint`). Palms, bananas, ferns and bamboo keep their cards on their
  voxels (`cluster` 1: their fronds' and sprays' voxels already lie along them); willows and shrubs nearly so.
- **The leaf pictures**: the families' procedural canvases (render/trees.js `leafTexture`), as before: no scan came
  in (decision A9: CC0 scans or procedural; a scan would come through scripts/fetch-textures.mjs from Poly Haven or
  ambientCG, its licence in assets/textures/manifest.json, which scripts/credits.mjs lists).
- **Octahedral impostors** (render/impostors.js; after Ryan Brucks's *Octahedral Impostors*, 2018): each kind of
  `impostor.kinds` (oak, birch, maple, plane, beech, poplar, willow, apple, pine, spruce, fir, larch) in three age
  classes (by its height against its kind's full height, sim/treeKinds.js GROWTH: young ≤ 0.45, grown ≤ 0.8,
  old) is baked from its near rung into one atlas of 12 × 12 views over the upper hemisphere (hemi-octahedral,
  128 px a view): `node scripts/bakeImpostors.mjs` opens tools/impostorBake.html in a headless browser (as
  scripts/objectThumbs.mjs does), grows the tree in a world of its own, draws it with render/trees.js lit by an even
  white (its albedo) and writes assets/impostors/<kind>-<age>.webp and manifest.json (`--dry` lists them). Past the
  tier's distance (`impostor.tiers`: ultra 260, high 190, medium 130, low 85, lowest 55 m, as it counts on the
  screen; back a tenth nearer) a tree of a baked kind at least `minHeight` 4 m tall is one quad facing the camera
  (`ImpostorField`: one instanced draw an atlas), its picture the three frames nearest the view blended
  (`impostorFrames`), turned by a yaw of its own; its batch draws none of its bark and cards (`TreeBatch.pack`). The
  impostor's material is the material library's `foliage` (`matUnique`) with the atlas laid on by a shader patch
  (`impostor`). A kind with no atlas (before the bake) keeps its cards however far, as before.
- **What a forest costs** (render/forestCost.js `forestCost`): its trees' triangles and draws at a tier from a
  camera, estimated from the scene's tree objects (each grown as the voxelizer grows it: its skeleton's segments,
  its leaf primitives' volume in voxels × its kind's cards), with the shadow pass and the impostors; not culled by
  the view (an upper bound). Pasture from the bench's camera (`budget`, test/crowns.test.js):

  | Tier | Draws | Triangles | Trees on impostors | Budget |
  |---|---|---|---|---|
  | ultra | 32 | 1.14 M (1.34 M before AAA-8) | 0 | 48 / 1.7 M |
  | high | 32 | 0.77 M (0.88 M) | 0 | 48 / 1.15 M |
  | medium | 32 | 0.56 M (0.63 M) | 0 | 48 / 0.8 M |
  | low | 21 | 0.27 M (0.27 M without the impostors) | 10 of 90 | 32 / 0.28 M |
  | lowest | 12 | 0.05 M (0.27 M without) | 45 of 90 | 32 / 0.12 M |

  (On low the impostors save little now: the ten trees past 85 m are still in their fade band, cards and impostor both.)

Tests: test/crowns.test.js.

## Crowns that hold up: size, shape, clumps, levels (AAA-8)

AAA-8 ([PLAN](../../plans/PLAN.md#aaa-8), WP-CROWNS): the broadleaf forest's crowns were one size and shape: a
band of big round leaf balls at the ends of the limbs, 40–80 % up the tree (a beech of 27 m leafy from 11 to 21 m,
an oak's crown a flat disc at 6–9 m of 12): lollipops and mushrooms, and trunks with a tuft from afar. The numbers:
src/files/rules/crowns.json `form` and `light`; the code: models/crownForm.js (plain numbers, no three.js).

- **Each tree its own size** (models/vegetation.js `scatter`, crownForm.js `scatterSize`): a scattered tree's height
  × 0.84–1.14 and its crown radius × 0.72–1.22 over its age's size (`form.scatter`), by its own seed (the scatter
  draws nothing more, so the forest stands where it stood). A scene's own trees keep the sizes it gives.
- **Its own shape and lean** (`shapeOf`, by its seed and its age: its height against its kind's full height): the
  tree leans up to `lean` rad its own way about its foot (its trunk, limbs and leaves together: `leanPoints`); its
  crown's middle off the stem by up to `shift` × its radius, mostly the way it leans (grown towards the light); its
  crown `aspect` × taller or broader, its base `base` × higher or lower. A young tree's crown taller than wide and
  close; an old one broad, with bigger clumps and more holes (`form.age`). The kinds varied: `form.kinds` (the
  broadleaves, birch, poplar and the conifers; the conifers only lean, narrow or widen and start their crowns higher
  or lower; palms, willows, bamboo, ferns, shrubs and the ancient oak as before).
- **Clumps with sky between them** (`crownClumps`; models/tree.js `clumped`; the clump kinds: oak, maple, plane,
  beech, apple, fig, kapok, jungle giant, sakura): the crown's envelope (its kind's shape from its crown base to the
  top) is filled with clumps of foliage on its outer shell (from `shellIn` 0.4 of its radius out), each of radius
  `size` 0.3 × the crown's (0.6–2.2 m, each × 0.75–1.3), at least `spacing` 1.3 × their radii apart, as many as
  `cover` × the shell's volume holds (6–44), one near the top, `gap` 12 % (× the age's) left out as holes through
  the crown. The bole forks a little under the lowest clumps into its limbs (the tree's `branches`); each clump goes
  to the limb nearest its way round the stem (those over the stem to a leader); each limb reaches `limbReach` 0.72
  of the way to its clumps' middle, bent once; a branch runs from the limb into each clump, two or three twigs out of
  it away from the stem, a leaf ball on each twig's end and one at the clump's middle. The leaf cards then stand on
  those twigs (render/crowns.js `placeOnTwig`, above), so a crown close up is lumps of leaves on visible limbs with
  the sky and the branches between them, from the fork to the top. (A beech of 27 m: leafy from 8.4 m to the top;
  rays across an oak, beech, maple or plane crown: 13–32 % through sky, against 0–8 % before for the beech, maple and
  plane.)
- **The crown shading itself** (render/crowns.js `crownBox`, `crownShade`; render/trees.js `build`): each leaf card's
  colour × `light.aoMin` 0.55 at the crown's middle up to 1 from `aoInner` 0.3 of the way out (the crown an
  ellipsoid round its leaves), and up to `under` 0.22 less on its underside, laid into its colour once when the tree
  is built (no cost a frame). With the light through the leaves seen against the sun and their normals bent out from
  the crown's middle (`light.families`: `trans`, `bend` per drawn family; they were in the code): the inside of a
  crown and its underside in its own shade, its sunny side bright, its edge glowing against the sun.
- **The clumps in the wind** (render/trees.js `CLUMP_WIND_GLSL`, in the leaf cards' wind before the flutter): the
  cards whose middles share a cell of `light.wind.cell` 1.4 m sway together, each cell on its own beat
  (`freq` 1.3 rad/s), by up to `amp` 0.05 m × the wind's strength, more towards the top: the clumps move apart,
  over the tree's own sway and its branches' (three levels: tree, clump, leaf). Since AAA-12 the twigs and small
  branches take the same sway (a smooth field: [Trees close up (AAA-12)](#trees-close-up-aaa-12)).
- **Its levels by tier** (render/forestCost.js `crownLevels`): near, every card (render/quality.js `leafNear`); mid,
  fewer and bigger cards out to the impostor's switch (render/trees.js `leafShare`: down to an eighth); far, the
  impostor, which now **dissolves in** over the tree's cards from the switch out to `impostor.fade` 0.12 × it
  further (render/impostors.js `impostorFade`: an even dither, in `fadeSteps` 8 steps; the instance's `aFade`),
  the cards going only once it is whole: no pop. The impostors' hysteresis as before.

  | Tier | All cards within | Fewer cards | Impostor dissolving in | Draws | Triangles (pasture) | Trees with cards / on impostors |
  |---|---|---|---|---|---|---|
  | ultra | 40 m | 40–260 m (down to 1/8) | 260–291 m | 32 | 1.14 M | 90 / 0 |
  | high | 28 m | 28–190 m | 190–213 m | 32 | 0.77 M | 90 / 0 |
  | medium | 20 m | 20–130 m | 130–146 m | 32 | 0.56 M | 90 / 0 |
  | low | 14 m | 14–85 m | 85–95 m | 21 | 0.27 M | 89 / 10 (9 in the band) |
  | lowest | 10 m | 10–55 m | 55–62 m | 12 | 0.05 M | 45 / 45 |

  A clump-built tree of pasture's has about as many leaf voxels as before (an oak ~4.1 k, against 3.8 k) and a few
  segments fewer or more (~112–120, against 111–125): its cost per tree as before; the forest's less, its crowns
  more open. (Pasture's camera, the shadow pass included; render/forestCost.js, an upper bound.)

Tests: test/crownForm.test.js (the kinds' numbers; sizes varied within a forest; shapes and leans by the seed;
clumps apart with sky between them, the limbs reaching into them and the trunk forking; deterministic per seed; the
lean; the crown's shade; the levels per tier and the fade; a tree in the band drawn as both), test/crowns.test.js
(the budget).

### Far trees as baked, lit impostors (WP-IMPOSTORS)

AAA-8's Left (plan round 258): the impostors were one albedo atlas a kind and age class, lit by an even white in the
bake and drawn as a flat picture on the foliage material (its normal a guess facing the camera). Now (the numbers:
src/files/rules/crowns.json `impostor`; the code: render/impostors.js, tools/impostorBake.js,
scripts/bakeImpostors.mjs):

- **The bake** (`node scripts/bakeImpostors.mjs --gpu`, run by hand: it starts headless Edge or Chrome as
  scripts/objectThumbs.mjs does, opens tools/impostorBake.html and calls `window.impostorBake.bake(entry)` for each
  kind and age class of `bakePlan`; `--only oak-grown,pine-old` for some, `--dry` to list the files). The tree is
  grown and drawn by its near rung (render/trees.js: every leaf card, its kind's own leaf card by `leafCard(t)`,
  WP-TREES3; its crown's shade; no wind) and pictured from frames × frames directions over the upper hemisphere
  (hemi-octahedral) for each of `bakeSets` (12 × 12 and 8 × 8 frames of 128 px), twice, by one shader patch on the
  tree's own materials (`impostorBake`, so the instancing and the cards' alpha are as drawn):
  - `<kind>-<age>-f<frames>.webp`: its **albedo** (the materials' colour after their patches, not lit), its cover in
    alpha;
  - `<kind>-<age>-f<frames>-n.webp`: its **normal** in the tree's frame, octahedral over the whole sphere
    (`octEncode`) in red and green, its **depth** towards the eye against the tree's middle in blue (0.5 ± half the
    quad's size), its cover in alpha.

  assets/impostors/manifest.json becomes version 2: per atlas its `sizeK`, `centreK` and `sets` [{ frames, cell,
  albedo, normal }]. A key baked again has its version 1 file (`<kind>-<age>.webp`) removed.
- **Per tier** (`tierAtlas`): the frames and the texture size drawn (ultra and high 12 frames at 1536 px, medium 8 at
  1024, low 8 at 768, lowest 8 at 512; a bigger atlas is scaled down as it loads); the switch distance as before
  (`tiers`). `pickSet` takes the tier's frames, else the nearest baked (a lit set first). A new tier lets go of the
  field's meshes and pictures and loads its own.
- **Drawn** (`ImpostorField`): past the crowns' far level one instanced quad a tree, the three frames nearest the view
  blended (`impostorFrames`, the vertex shader's twin), dissolving in over its cards as before (`impostorFade`). A set
  with its normal-depth picture is **lit by its baked normal** (turned by the tree's yaw into the world, the
  material's own sun, sky and shadows: `IMP_LIT`) with its albedo as baked; each pixel's **depth** moved onto the
  crown's surface (`IMP_DEPTH`, `depthOffset`), so it meets the ground, its neighbours and its own dissolving cards
  there. The quad's top **sways** down the trees' wind (render/trees.js `windU`: `sway` [0.04 × its size, 0.9 rad/s]
  in its gusts, each tree on its own beat), as the trees' own lean.
- **The fallback** (`readManifest`, `ImpostorField.has`): no manifest, an atlas not usable, or its pictures not loaded
  yet or not found: the tree keeps its cards however far (the far level unchanged); an atlas of version 1 drawn as
  before (unlit). The pictures are asked for when a tree first passes its switch; until both are in, its cards.

Tests: test/impostors.test.js (the frame picking, the normals' code, the rules per tier, the manifest of version 1 and
2, the set a tier takes, the bake's files and manifest, the fallback with no manifest or a picture missing, an atlas of
version 1 unlit, the sway's uniforms, a new tier).

## Trees close up (AAA-12)

AAA-12 ([PLAN](../../plans/PLAN.md#aaa-12), WP-TREES2): walking up to a trunk, its bark was the texture's normal and
a bump on 16 flat sides, its growths stayed where the tree had stood when it was felled, the ivy kept to the bole,
the litter and the roots took the ground as level and the mosses never changed. The numbers:
src/files/rules/treeClose.json; the code: render/barkLook.js, sim/treeDetail.js, render/treeDetail.js,
sim/mossLife.js, render/trees.js.

- **Each kind's scanned bark** (`scans`; scripts/fetch-textures.mjs, assets/textures/<layer>/, the sources in the
  manifest and assets/CREDITS.md, CC0): an oak's fissured bark (Poly Haven's jolcham oak), a beech's smooth grey
  (ambientCG Bark005), a birch's pale bark (Bark009), a pine's plates (barkPine), a plane's flakes (bark_platanus), a
  maple's ridges (trident_maple_bark), a spruce's thin scales (ambientCG Bark014, a fir's: since WP-TREES3 its own, not
  the pine's; the fir and the juniper, the same look, take it too), each 1K at its real size. Within `scans.reach` m (26 / 18 / 12 / 6 / 0, ultra
  … lowest; fading in over its outer 30 %) its albedo, normal and height take over the look by its `mix` (a
  birch's 0.55: its lenticels and peeling paper still the look's), projected round the trunk by the two level
  projections; the moss, the lichen, the wet and the char over it as before. Loaded once in a browser
  (`barkScan(look)`); without them the look is procedural, as before.
- **Parallax occlusion on the nearest trees** (`pom`; BARK_LOOK_GLSL): within `pom.reach` m (9 / 7 / 5 / 3 / 0) the
  eye's ray is marched into the bark (`pom.steps` 16 / 12 / 8 / 6, refined between the last two, as the terrain's
  paths are: render/pbr.js pbrPom), into the scan's height where it is in, else into the look's own relief
  (`tdRelief`: an oak's deep vertical furrows broken across into blocks, a birch's smooth bands with sunken
  lenticels and its peeled strips, a pine's plates between deep seams, a spruce's scales, a plane's flakes, a maple's
  ridges, a palm's fibres). Each look's depth `pom.depth` (an oak's 28 mm, a pine's 22, a maple's 14, a birch's 5, a
  beech's 2.5); the pattern is read where the ray meets the bark, the furrows' walls bumped into the normal and their
  bottoms darker (`cavity`). `barkRelief(kind)`, `barkPom(tier)`.
- **The growths go with the tree** (sim/treeDetail.js `growthLife`, `fallPlace`; render/treeDetail.js): each growth
  knows the segment of the tree it is on (`si`): it goes as that part's bark chars (gone by `growths.charGone`
  0.45, a bracket blackening by `darken`), so a burning tree's ivy and moss go from the flames up. A felled tree
  (sim/trees.js `t.fall`): its growths above the cut (ivy, its leaves, moss cushions, lichen, brackets, mistletoe,
  resin, a nest) go with its trunk, swung about the cut: while it topples (2.5 s) as far over as the drawn tree is
  (render/trees.js `fallK`; render/treeDetail.js `fallMatrixK`: the pools filled again every frame until it
  lies, WP-TREES3), then lying with it; those below stay on its stump, its roots, mushrooms and fallen leaves on the
  ground.
- **Ivy out along the limbs** (`limbChains`, `onSeg`; `ivyLimbs`): a climber that reaches a limb's fork runs out
  along it (up to `maxLimbs` 6 limbs, `share` 0.8 × its cover of those it reaches, `reach` 0.75 × its cover of a
  limb's length), on its top and sides (within `spread` 1.1 rad of its top), its leaves off it; limbs thinner than
  `minR` 4.5 cm are left bare.
- **On the ground's slope** (`groundAt`, `groundNormal`; `ground`): the fallen leaves, the roots' ends, the
  mushrooms and the ants' run across the ground sit on the ground where each is (the four nearest voxel columns'
  tops blended, read from `scanUp` 2.5 m over the foot down; no tree's voxels, no water), each leaf lying along the
  slope (read over `normalSpan` 1 m either way), the roots `rootSink` 12 cm into it: on a bank they neither float
  nor sink. With no world (a tool, a test) the ground is level at the foot, as before.
- **The mosses over the days** (sim/mossLife.js `mossStep`, `stepMoss` once a second after the foliage; `moss`):
  each tree its own since WP-TREES3 (below), the world's (`w.moss`, the open air's) for dead wood and a tree with none
  yet: its water rises towards the weather's wetness (rain over `rainFull` 2 mm/h, or the
  air's humidity over `humidStart` 0.7) in `wetHours` 3 h and dries in `dryHours` 30 h (frozen, it holds); its
  cover grows by `growPerDay` 0.04 while the water is over `growWet` and shrinks by `shrinkPerDay` 0.015 while
  under `dryWet`, between `min` 0.25 and `max` 1.6. The bark's moss is × the cover and browner as it dries
  (`uBarkMoss`); the cushions grow and shrink with it and brown as they dry.
- **Each tree's own moss, by its shade and side** (WP-TREES3; sim/mossLife.js `treeShade`, `treeMoss`, `mossSide`;
  `moss.tree`): `t.moss` { cover, water, shade, side, wx, wz } on the tree's record, so it is in a save (sim/snapshot.js
  writes the record as it is) and restored with the world. Its `shade` (0 .. 1) is the canopy over its foot (a crown
  `canopyOver` 1.1 × its height or taller reaching over it: deeper nearer that tree's stem; `canopy` 0.75 of it) and
  its neighbours (within `reach` 9 m, each by its height against its own and nearer counting more, `neighboursFull`
  6 a full share; `neighbours` 0.55), read again whenever the world's trees change in number. In the open .. full
  shade the moss dries in `dryOpen` 0.7 .. `dryShade` 1.8 × `dryHours`, grows at `growOpen` 0.6 .. `growShade`
  1.4 × `growPerDay`, goes up to `maxOpen` 0.65 .. 1 × `max` and starts at `startOpen` 0.7 .. `startShade` 1.3 ×
  the start cover: a lone tree in a meadow keeps little, the middle of a copse is green. Its side, where on the bole
  it sits (`mossSide`): the north (`sideNorth`), the side facing its neighbours (`sideNeighbours` 0.7, their
  shade) and the weather side (`sideWeather` 0.8: where the rain has come from, following the wind's rain in
  `weatherDays` 20). The trees are stepped a slice a second (`slices` 10, each by the time since its last). The
  bark takes it per tree (render/trees.js `treeMossVec`: a batch's `aMoss` per instance, a lone tree's
  `uTreeMoss`; the roots' pool the same; taken again every `renderEvery` 2 s, written only where it changed;
  barkLook.js `vTreeMoss`: its cover, water and side over the world's `uBarkMoss` and the north); the cushions
  by the tree's own cover and water.
- **Photo leaves** (scripts/fetchLeaves.mjs; assets/textures/leaves/, CC0 ambientCG leaf sets: LeafSet016 an oak's,
  LeafSet022 the willow's, LeafSet019 a pine's needles): each family's card composed from the scanned leaves as the
  drawn one was (the broadleaves' clusters at the twigs' ends over their twigs, the willow's pairs down its strands,
  the pine's sprays), grey (the cards are tinted per voxel and season); render/trees.js `leafTex` swaps the drawn
  card for it once it loads (`LEAF_SCANS`). The sakura's blossom, bamboo and grass keep their drawn cards.
- **A birch's, a beech's and a maple's own leaves** (WP-TREES3; `leafCards`; render/trees.js `leafCard(t)`): each
  of the three its own card from its own CC0 ambientCG set, composed by scripts/fetchLeaves.mjs as the families'
  are: the birch's small toothed leaves (LeafSet001) down drooping twigs on the willow's tall card (the birch is
  drawn as that family), the beech's wavy-edged leaves (LeafSet006) in two flat ranks along zigzag twigs, the maple's
  palmate leaves (LeafSet010) fanned at the twigs' ends. The card's shape, light and sway stay the family's; the
  trees batch by their card too. Any other kind keeps its family's card.
- **Twigs sway with their clumps** (render/trees.js `CLUMP_HEAD` tdClump, `clumpSway` its twin): the clumps' beats
  are blended between the eight cells round a point, one smooth field: a leaf card by its middle and the bark by each
  of its points move alike, so the twigs and small branches carry their leaves and the leaves never slide off them;
  the sway grows out from the trunk and up from the crown's foot (`CLUMP_REACH`), so the bole and the roots stay put.
- **Placed trees stand exactly as placed** (the user, 2026-12-25: what someone places stays exact, what is
  procedural is known to vary): the tree's `varied` param (0 by default) leaves a placed tree its kind's form at
  rest (no seeded lean, crown shape or offset: models/tree.js); a forest's scatter (models/vegetation.js) and a
  city's street trees (world/gen/city/cityPlace.js) set it to 1.

Tests: test/trees3.test.js (WP-TREES3: the three kinds' own cards and their sources, the spruce's own scan, a
tree's shade and side among neighbours and under a crown, its moss over the days by its shade, the weather side,
the moss in a save, the bark's per-tree moss, the growths' fall matrix while toppling), test/treeClose.test.js (the relief by species and tier; each growth on its segment, gone as it chars; a
felled tree's growths lying with its trunk; ivy on the limbs' bark; the litter, roots, mushrooms and ants on a
slope within a tolerance; the mosses over simulated days; the scans and leaf cards in the repo with their sources;
the clumps' field continuous, the bole still), test/crownForm.test.js (a placed tree at rest, a scattered one
varied).

## Limits

- **Trees close up** (AAA-12): checked in node only, not seen in a browser (the bench's shots: the lead's). The
  WebGPU path has none of it (no scans, no parallax, no twig sway, no own leaf cards, no tree's own moss). Only the
  birch, the beech and the maple have their own leaf cards (a plane, a poplar, an apple: the oak's; the conifers the
  pine's sprays). Past the scan's reach a spruce's base is still the library's pine bark, tinted, under its scale
  look. A tree's shade is from the trees only (not walls, cliffs or a building's shadow) and is read when the trees
  change in number, not as a neighbour's crown burns away. While a felled tree topples the close pools are filled
  every frame (its growths with it). The scan's projection is the two level ones (a limb
  leaning far over takes it stretched). No wasps at the nest, the ants do not react or carry and have no mound,
  the sea plants are not swaying cards (AAA-12's left).
- **Crowns that hold up** (AAA-8): checked in node only, not yet seen in a browser (the bench's shots: the lead's).
  The WebGPU path (render/tslLook.js) has neither the clumps' sway nor the impostor's fade (its trees as on WebGL
  before). The impostors bake one tree (seed 1) a kind and age
  class, so a far forest is less varied than a near one (each turned by its own yaw). A tree's crown shading is laid
  in when it is built: a crown thinned by fire or the autumn keeps the shade it had.
- **Grass clumps, crowns, impostors** (FEAT-333): checked in node only; the lit impostors (WP-IMPOSTORS) not baked yet
  (they need a browser: `node scripts/bakeImpostors.mjs --gpu`; until then the atlases of version 1, unlit). A tier change reaches the grass when the place is next built. The fine
  blades close by (render/grassFur.js) and the ground cover's tufts (render/groundCover.js) are not varied by clump.
  The impostors cast no shadow of their own (the depth pass would draw the plain quad); those of version 1 are lit
  with one normal (towards the camera, tilted up), the baked sets by their normals. The frames are blended without
  the depth's parallax correction (a frame's picture not shifted by its depth towards the view), and the baked sets' light,
  depth and sway are WebGL only (the WebGPU path: left); one tree's shape (seed 1) stands for every tree of its
  kind and age class (turned by its own yaw). The leaf pictures of the oak, willow and pine families are scanned (AAA-12); the sakura's, bamboo's and grass's drawn.
- **The forest floor**: the ground cover is not trampled (only the webs tear when walked through); the mushrooms and
  flowers do not burn as fuel (they wilt and vanish in the heat, the fire is the voxels'); no dew on the mushrooms and
  flowers themselves; the shade is the crowns' at the start (a crown burnt away does not move the mushrooms); webs are
  not rebuilt by their spiders after tearing; the scenery seen from afar (render/scenery.js) leaves the ground cover
  out; the great forest's webs and wildflowers have only been checked in node, not seen in the browser.
- **The land to the horizon** (FEAT-335): its relief is two noises scaled by the world's own, not the world's
  generator run on past the box (a terrain's areas end at its edge); no trees on it unless the scene plants edge trees
  (far trees as impostors: WP-CROWNS, A9); no water on it (a lake at the edge is filled in as land); checked in node
  only, not yet seen in a browser.
- **Trees close up**: `?treeDetail=0` did not take together with `?project=…` in the one load that tried it.
- **A tree's height and its foot**: the world raised for its trees within its budget only (a 400 × 400 m world at
  0.25 m, 2.56 M columns, gains not one layer; the wildlife scene 10 → 17 m, the pasture 12 → 16.25 m): past that the
  crown is drawn, not simulated (FEAT-295): its leaves there do not burn on their own, catch no rain or snow of their
  own, are not shaken by a blast's voxels, and cast a shadow only where the sun's shadow map reaches; its wood there is
  the skeleton's bark only. Trees on a ground built in code (or taken over from one) are not counted by `treeRoom`
  (drawn past the top all the same). On tall grass voxels a tree may stand on the grass. A tree put down at a numeric
  `y` stays there when the ground under it changes. Checked in node only (FEAT-217, FEAT-295).
