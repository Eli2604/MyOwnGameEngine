# The world drawn: smooth, textured surfaces over the voxels

The voxels stay the simulation; what is drawn over them is a mesh (*Graphics › World surface*: **smooth**, the
default, or **cubes**, the voxels as they are, render/voxels.js). This file covers the meshing, how the simulation
shows on it, the PBR material library and its bake. The per-scene looks (forest, city, carrier …) are in
[scene-looks.md](scene-looks.md); the frame's light and post-processing in [lighting-and-frame.md](lighting-and-frame.md);
the hand-made meshes' materials in [materials.md](materials.md).

PLAN3 phases: [AV, the AAA look](../../plans/history/plan3-m-az.md#phase-av--the-aaa-look-on-the-other-scenes),
[DJ, scene looks fixed](../../plans/history/plan3-da-dn.md#phase-dj--scene-looks-fixed-after-the-round-5-check),
[GB, no cubes after an edit](../../plans/history/plan3-ga-gq.md#phase-gb--no-voxel-cubes-after-an-edit-rebuildkeep).

## Meshing

render/mesher.js, render/worldSurface.js:

- Per 16³ chunk, surface nets on the voxels' occupancy, the vertex placed by the material.
  - **Soil, sand, grass, rock**: on a density blurred over 5³ voxels, its gradient the normal. A smooth vertex is then
    moved off its cell along the blurred density's gradient onto that density's own surface, up to `RELAX`
    (1.25 voxels): what the cell held as ledges becomes the slope (a staircase of 2-voxel steps ends 0.08 voxels off
    its slope).
  - **Masonry, timber, roofs**: dual contouring with the normals of a 3³ blur, snapped to the axis on a face or a box's
    edge, so walls keep their corners and ridges while a roof's voxel staircase becomes its plane; normals split at
    creases over 35°.
  - **The ground's terraces as ramps** (earth, sand, grass, shingle; not rock, not concrete): its upward vertices laid
    onto a height field blurred over 17×17 columns whose columns lie on the ramp of their terrace, from the edge one
    voxel down to the one up (`groundRamp` columns each way, a quality tier's). Which materials:
    `sim/groundRamp.js RAMPED_NAMES`, the wheels' rule too (`sim/cars.js smoothGround`), so a car drives on the
    ground it is drawn on. A terrain's **paving and asphalt** are concrete voxels laid as ground (`sim/world.js
    F_GROUND`, set by `world/gen/terrain/terrain.js` for a surface marked `laid`): their samples carry `LAID_GROUND`
    (`render/mesher.js`; ids < 128) and are ramped and smooth as earth, so a road up a hill is a ramp, not 0.25 m
    steps; a kerb, a slab, a floor (concrete not the terrain's) keep their shape (FEAT-48).
  - **Glass and other materials that must keep their edges**: the triangle's own face voxel decides its material
    (`fmat`, `paneByFace`), not the majority of its corners (a pane would spread past its frame). A pane's edge
    against its wall is placed by the corners' weights alone, not the brick's relief.
- The margin round a chunk is 5 voxels and its occupancy hash reads 5 round it, so chunks meshed apart still meet.
- A chunk is meshed again only when the occupancy hash of its voxels changes (burnt away, broken, built), nearest the
  camera first, within the quality's ms a frame (`meshMs`). The cubes are drawn until the whole surface has been
  meshed once. Eight chunks are one draw call (a 32³ batch).
- Far chunks (beyond the quality's `lodNear`) are meshed at 2-voxel samples, overlapping their neighbours by one
  coarse sample so no crack shows, and laid on the fine ground's height (`snapToGround`, a hair under it) so the far
  ground does not rise ([lighting-and-frame.md](lighting-and-frame.md#a-steady-image-under-a-moving-camera)).
- The meshing runs in workers; a worker's job is gathered over frames within the meshing's budget (`chunkJobSteps`;
  a chunk's samples with their margin for the ramps are ~170 000 voxels, ~800 000 for a coarse one).
- **Water**: the water's own voxels are left out of the surface (`WorldSurface.waterTop`, as render/voxels.js does):
  what the refraction sees is whatever is opaque under the water, so the bed must be the bed. The water sheet's edge
  is seen through to the bank (`aIWE`) so its square steps do not stand over the smoothed slope.

## An edit keeps the surface

PLAN3 GB. An edit in the editor (an object or a group placed, undo and redo, the assistant's apply, a terrain change
that builds the scene again) builds the place's world again (main.js `load(scene, false)`, which marks the new world
`rebuildOf` the old one). `WorldSurface.carry` keeps the old world's chunks and batches, drawn as they are, and
compares the two worlds' voxels (`changedColumns`: material, hidden flag, colour, finish, four bytes at a time, and the
crowns' cover; the dunes' 20 M voxels in tens of ms). Only the chunks within the chunk hash's margin of a changed
column are meshed again (`markChunks`), nearest the camera first, each batch's old mesh drawn till all its chunks are
back; every batch is shaded again from the new world and the chunk hashes swept after as a check. `ready` stays: no
voxel cubes after an edit. A world of another size, or one without `rebuildOf` (a scene opened, a place crossed into),
is meshed anew.

## The simulation on it

Per vertex, from the voxels round it (render/voxels.js `shadeVoxel`): a colour multiplier of the texture (scorching,
soot, wet, foam, paint against the material's own colour), char (the char texture blended over it), wetness (a sheen,
water in the hollows first; not on a sward: `wetFrom` on grass), and the glow of hot material (lava glows from its
cracks, its crust dark: `GLOW_CRUST_GLSL`); the thermal view as before. A hidden voxel (drawn by its own mesh: a placed
library object, a car, a door's leaf) is left out of it: the surface is not there, and the turf under a park's shrub took
the shrub's leaves' colour in the shape of its bottom voxels (WP-PARKS4).

**Hidden voxels and the cubes.** The voxel cubes (render/voxels.js) take a hidden neighbour as open, as the smooth
surface does: the face against it is drawn. Taken for solid, the turf under a placed object's bottom voxels and the
soil under it were never drawn, and the lawn showed the sky through holes the shape of the object's footprint
(WP-PARKS4; test/parkObjects.test.js).

**The land round the box.** With land drawn round the box (render/view.js `layGround`: render/edgeGround.js, the far
land of render/farLand.js), `WorldSurface.setLandAround(true)`: a sample past the box's sides is its edge column's
ground (soil, grass, sand, gravel, rock, or what is laid as ground), so the surface runs out level to the side and ends
there, under the land's ring at its height. Read as empty, the ground was rounded off a voxel in from the edge, and a
ground one voxel thick (the page's small ground while a scene file opens) showed the sky through the gap under the
ring: the box a sunken plot with sky-blue edges (WP-PARKS4). Without land round it (a sea, a room, a box in the void)
the box is closed as before.

Only chunks with an awake block (sim/activity.js) are shaded again; the cubes alike. A chunk meshed again has its own
batch shaded with it, and a sweep of the awake ones goes on over frames within `shadeMs` (3 ms) a frame, where it left
off. The surface's shading memo is kept across a place crossing and its chunks hashed a share a frame.

Indoors, under a roof (render/worldSurface.js `roofShare`, render/pbr.js `PBR_ROOF_GLSL`), the sky's light comes in
grey-warm and less of it.

## The material library (render/pbr.js, render/pbrBake.js)

42 procedural materials: stone ashlar and rubble, brick, plaster, planks, beams, bark, soil, grass, sand, wet sand,
gravel, cobbles, moss, thatch, roof tiles, shingles, iron, steel, glass, cloth, rock, concrete, the water's edge, char,
ash, clay, rope, net, leather, burlap, straw, wrought iron, algae; for the forest leaf litter, needle litter and pine
bark (`barkPine`); for the city asphalt and paving; for the carrier and rooms non-skid, painted steel and floor tiles.

- Each is a GLSL function of its tile baked once on the GPU into two texture arrays (albedo + height; normal +
  roughness + metalness).
- Sampled triplanar, hex-tiled where the pattern has no courses (no repeat shows), with a large-scale variation, and
  weathered: dirt in crevices (the texture's hollows, the mesh's occlusion) and near the ground, moss on what faces up.
- A triangle between materials blends its corners' layers by their height maps (`pbrHB`, FEAT-335): a corner's
  weight^4 × 2^(16 × (the layer's height there + its bias)), the higher winning over a narrow band: sand settles in
  the cracks of the stones, grass stands over earth (the biases: src/files/rules/horizon.json `heightBlend`;
  render/groundBlend.js `heightBlendWeights` is the twin for tests). Glass against its wall keeps its crisp edge.
- Parallax occlusion on paths and paving (`pbrPom`, FEAT-335): on the top projection of the layers in
  horizon.json `pom.layers` (paving, cobbles, gravel), the eye's ray stepped down the layer's height map
  (`uPbrPomN` steps: 16 on ultra, 10 on high, none below, `setPBRQuality` by the tier's name) through the hex tap
  that shows most (`pbrHexO`), refined between the last two steps; its depth the layer's relief over its tile;
  faded out where a texel is under a pixel. The voxel surface and the library's world-space meshes (`pbrEye`).
- On steep faces the projections are weighted by the face's own normal where the smoothed normal leans far from it
  (`pbrWN`), so a riser is not textured from above into streaks.
- `material(name, opts)` gives the same surfaces to modelled meshes (the API is at the top of render/pbr.js); the
  hand-made props use [materials.js](materials.md), which samples these layers.
- The bake's programs are compiled in parallel and its loops kept as loops (the D3D compiler would unroll them into a
  27 s compile). three does not make an array render target's mip levels, so pbr.js makes them; its uploads set the
  pixel storage through `renderer.state.pixelStorei` (three caches it).

### Scanned materials (render/pbrScans.js, assets/textures/)

The main layers are photo-scanned CC0 sets instead of their procedural functions: rock, stone rubble and ashlar, oak
and pine bark, leaf and needle litter, soil, grass, sand, wet sand, planks, plaster, brick, concrete, asphalt, cobbles,
paving, rusty iron, canvas (cloth), burlap, roof tiles, gravel, rope (Poly Haven; the rope ambientCG). 24 sets, 18 MB.

- `scripts/fetch-textures.mjs` fetches them and packs each into `albedo.jpg` (1024²), `nh.jpg` (the normal's xy + the
  height, 1024²) and `arm.jpg` (occlusion, roughness, metalness, 512²); `manifest.json` gives each its source, its real
  size (the tile, in metres) and its mean albedo; README.md and LICENSE list the sources (all CC0).
- At the bake one shared program copies a scan into its layer of the arrays: the albedo matched to the layer's mean
  colour (a voxel's paint is measured against it; 30 % of the scan's own hue kept), the scan's occlusion half in the
  albedo; the hex tiling and large-scale variation break up the repeat.
- A layer's `flat` takes a scan's blotches over a few tenths of its tile out; its `calm` draws its light and dark in
  toward its mean with its relief and normal (concrete: flat 1, calm 0.6).
- A set missing (no file, no server) falls back to the procedural layer; `?scans=0` draws the procedural library only.

### Finishes

A prim's `finish` (sim/world.js `setFinish`, render/worldSurface.js): what a voxel's surface is drawn as over what it
is made of: a concrete wall rendered and painted is `finish: 'plaster'`. A per-voxel byte made only in a world that
uses one. models/voxelizer.js mode `'finish'` (with a material only its cells) sets a finish over what is there and
nothing else (no material, no state changed): the furnished house's plastered brick and ceilings, its oak floor
(`timberPlanks`) and `floorTiles` (glazed 0.3 m tiles in grout).

### The bake, lazily and cached

render/pbr.js `pbrWant`, `pbrTick`, `PBR_BAKE`:

- Only the layers a scene shows are baked, as they are asked for (`material()` asks for its layer, the voxel surface
  for each chunk's), a few seconds' batch at a time from render/view.js's frame; a layer not baked yet shows its mean
  colour. The copy programs and the scans' images are made and fetched at the start, while the scene loads.
- A procedural layer, once baked, is read back and kept in IndexedDB (`fire-pbr`), keyed per layer
  (`bakeSourceOf`: the shared code and the layer's own function, the size and the layer's numbers): the next load
  uploads it and compiles nothing; adding a layer does not re-bake the others.
- A texture size down (a quality switch) is copied from the bigger arrays' mips; one up is baked in the background
  while the old arrays are drawn (`pbrSwitchPlan`).

## Limits

- The library's materials are one program per variant (two-sided, instanced, vertex colours, transparent: 5–10 a
  scene, ~3 s each on D3D, the voxel surface ~7 s); merging the variants would need three's program key changed
  ([costs-and-limits.md](costs-and-limits.md#the-load-time)).
- The material bake (pbr.js `bakePBR`) compiles its programs when first drawn, behind the loading screen.
