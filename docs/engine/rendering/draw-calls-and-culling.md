# Draw calls and culling

What a frame costs the CPU, how the engine keeps the draw calls down (batched trees, merged creatures and doors, frozen
matrices), and the culling: right bounds so three's frustum test stays on, empty pools skipped, and occlusion by the
voxel world. PLAN3 [EY](../../plans/history/plan3-eo-ez.md#phase-ey--culling-the-frustum-per-pass-empty-pools-what-the-world-hides),
[FI](../../plans/history/plan3-fa-fn.md#phase-fi--culling-second-pass-bounds-for-what-a-shader-moves-the-worlds-batches-hidden-the-far-crowd-by-camera).

## Draw calls: what a frame costs the CPU

On integrated graphics through ANGLE (Intel UHD, D3D11) every draw call costs ~40–70 µs of CPU (three.js's uniforms
and state, the driver), whatever its size. So:

- **Trees** (render/trees.js `TreeBatch`): the trees of one kind in a 64 m cell are one instanced draw for the bark and
  one for the leaves, each instance carrying its tree's foot and height (the wind) and its cards' scale. Each tree keeps
  its own instanced meshes off the scene as the record its shading and level of detail write to (and render/pick.js
  picks on); the batch copies them in only when one has changed, writing only what differs. Leaf detail by distance in
  steps of √2 (`leafShare`), so a batch is packed again only when a tree changes step. A felled tree leaves its batch.
  Trees are shaded each on its own beat; a place you are not in (render/scenery.js) is shaded once.
- **Animals** (render/animals.js `mergeCreature`; render/dogs.js uses it too): a creature's parts stay in its hierarchy,
  posed as before, but are bones (not drawn): one skinned mesh for all its fur (every shell of it one instanced draw;
  each part's fur length, pattern and strands by vertex), one for a bird's feathers, one for its plain parts (colours,
  roughness, glow by vertex), one for the small parts given up far off; one skeleton. A cat is 2 draws, a bird 4.
  Culled by a sphere round the creature; out of view it is neither posed nor its matrices updated. Shells by distance:
  8, 4, 2 (`SHELL_LOD`); no shadow from mice, from birds beyond 12 m, from anything beyond 30 m.
- **Doors** (render/doors.js): a door's parts are merged by material (render/mergeStatic.js `mergeByMaterial`), a plank
  door's planks one material (tones in the vertex colours, the grain in the UVs), and the shut ones are drawn together
  per 96 m cell and kind of material. A door that opens, chars or loses its glass leaves its batch and is drawn by
  itself; its own meshes, kept on a layer no camera draws (`HIDDEN_LAYER`), are what a click finds.
- **A place you are not in** (render/scenery.js): its props merged by material (all but what turns), its trees batched
  and shaded once, its matrices frozen (its group moved only when its offset changes).
- **Ambient occlusion from the scene's own depth** (render/post.js): GTAO reads the depth texture of the composer's
  target (normals reconstructed), instead of drawing the scene (and the sun's shadow) a second time.
- **The water's mirror leaves out what does not show in it** (`view.mirrorSkip`): animals, doors, litter, blood, marks,
  flowers, debris, furniture, windows, what is under the water. Never a light: the mirror is drawn with the frame's
  lights, or three looks every material's program up again.
- **The world surface's shading** (render/worldSurface.js) is no draw call but CPU: a chunk meshed again has its own
  batch shaded with it, the sweep of awake ones goes on over frames within `shadeMs` (3 ms); trees and grass upload
  only what changed.
- **Matrices** (render/view.js `skipHiddenMatrices`, `lazyMatrices`): the scene, the root and a renderer's group while
  it stands still are not composed every frame; what is hidden directly in a renderer's group (unused pools, an animal
  out of view) is not updated at all while hidden, and all of it again the frame it is shown. A matrix set by hand must
  be flagged (`matrixWorldNeedsUpdate`) as three asks: nothing above it forces it any more.
- **Uploads**: the flames', spray's and smoke's pools upload only their live range (render/uploadRange.js).
- **Trains** (render/railTrain.js): a car's door leaves merged while its doors are shut (a four-car train 148 draws).
- **campNight's camp and carrier**: the carrier deck's jets drawn beside you, the drone camp, the solar park's rails,
  the cables and the deck's fittings merged by material: 1 415 → 959 draws a frame (−32 %), the view's lap 88.6 →
  80.7 ms on the shared laptop. Still separate there: the deck's jets (~13 draws each), the camp's small props, the
  surface's chunks, sea life and the figures.

The view's frame alone at 1280×720 on Intel UHD (median, fastest in brackets):

| Scene | draw calls high | ms high | draw calls low | ms low |
| --- | --- | --- | --- | --- |
| Village street (22, 5.2, 8) | 479 | 63 (21) | 300 | 24 (12) |
| City street (a resident's place) | 315 | 52 (22) | 197 | 24 (13) |
| Great forest (its view) | 636 | 141 (103) | 380 | 50 (35) |

The great forest is held by its triangles (the leaf cards) and the simulation, not its draw calls.

### Measuring draw calls

The view's debug hook (`window.__fs.view`): `renderer.info.render.calls` after `view.render(...)` with `info.autoReset`
off (it counts the shadow pass's draws too); per renderer by wrapping `renderer.renderBufferDirect` and climbing each
drawn object's parents to the view's renderer that owns it. `?cull=debug` shows the culling's share.

Tests: test/drawCalls.test.js (a creature merged into a few draws, every skinned vertex where its part puts it, inside
its bounds; the animals drawn for the world's list, shells and shadows by distance; dogs; trees batched per kind and
cell, packed as they change, a felled one alone; doors merged and batched, one that opens or chars alone; the far
people, who is drawn far, nobody missing, the hysteresis).

## Culling: the frustum per pass, empty pools, and what the world hides (PLAN3 EY)

One module, render/culling.js; render/view.js calls it once before a frame's draws (`culling.update`) and once after
(`culling.finish`). Three things.

### 1. Bounds that are right, so three's frustum test stays on

three tests every drawn object's bounding sphere against the camera of the pass in hand (the eye's, the sun's shadow
camera, a mirror's, the water's reflection). The helpers give an object a sphere of its own (`o.boundingSphere`, which
three reads before the geometry's), so every pass culls it by its own camera: out of the eye's view it still casts into
the sun's map if it stands in the sun's.

| call | for | the sphere |
|---|---|---|
| `cullDynamic(o, { pad, attr })` | a pool written on the CPU: an instanced mesh, points, lines, a ribbon | round what is drawn now: the instances' places (those of no size left out) and the geometry's radius × the largest scale; else the `attr` (default `position`) over the draw range or the instance count; made again only when that buffer was written (its `version`) or the count changed. Nothing in it: an empty sphere, no pass draws it |
| `cullStatic(o, pad)` | a still mesh a shader moves | the geometry's (an instanced mesh's: its instances'), once, + `pad` m (the most the shader moves a vertex) |
| `cullFollow(o, anchor, r, at)` | a skinned thing | r m round `anchor` (an Object3D), every frame |
| `cullSkinned(o, { pad, hair })` | a skinned mesh by its skeleton | round its bones as they stand, every frame (one look at a skeleton for all its meshes); grown by the skin's reach from the bones (from the bind pose, once per geometry), by `hair: { attr, k }` (a coat's length attribute × k), `pad`, and twice what the pose moved since the last frame. Just made, or shown again by its owner: drawn that frame whatever the camera |
| `cullFigure(group)`, `figureCulled(fig, kind)` | a figure drawn outside render/enemies.js (a ship's crew, a boat's, a car's occupants) | every never-culled skinned part under it by `cullSkinned`; `figureCulled` makes him an occludee too (1.4 m round his hips) |
| `alwaysDrawn(o, why)` | what every pass must draw | none: the test stays off, `userData.alwaysDrawn` says why (the sky's dome, the stars, the moon, the rain round the camera, the sea round the camera, a full-screen quad, the view model, the ground dust's slices and the grass fur's patches round the eye, a camera probe, the editor's pixel-sized handles: 26 in all) |

`cullDynamic`'s options: `below` (places under this height are parked: left out), `grow` (× the radius: a shape the
shader swells by a share of itself), `quads` (an indexed pool of quads in a row: only those the draw range holds), a
draw range that does not start at 0, and a `pad` its owner changes as it goes (`o.userData.cullDyn.pad`). **The
particles** (render/particles.js) are moved by their vertex shader from where each began, so their pool's sphere is
round those places (`attr: 'a0'`) and its pad is the pool's reach: the farthest any of them gets in its life by the
shader's own motion, noted as each is spawned (`Pool.reach`), made again when some die. The same for impacts.

**What a shader moves** gets its rest bounds and the most the shader moves a vertex as the pad: the fur's shells 1.7 ×
the hair's length, a web 1.5 m of sway, ground cover 0.6 m, the sand haze the world's height, a torpedo's track the
waves' rise, the kraken's mantle 6 % of itself. Nothing in render/ switches the test off itself:
`grep -rn "frustumCulled = false" src` finds the helpers and ~20 lines in operator/ and rig/.

### 2. Never-culled things with nothing in them are not drawn

`skipEmpty`, no bounds needed: an instanced mesh of count 0, an instanced geometry of none, an empty draw range. The list
of the scene's never-culled leaves is looked up again every second; the empty ones are hidden for the frame and put back
after it.

A figure's skinned parts put on after it was made (its kit, a beard, a coat's skirts: operator/rig.js and kitGear.js make
them never culled) are culled with him by the figure's own sphere (render/enemies.js `cullNewParts`, called twice a second
through the occludee's `upkeep`).

### 3. Occlusion by the voxel world

What stands wholly behind a wall, a floor or a hill as the eye sees it is left out of the eye's draws. The occluders are
the world's voxels themselves, walked on the CPU (sim/raycast.js `walkCells`): no depth read back from the GPU, no frame
of latency, nothing reprojected, and a wall knocked down stops hiding the frame it goes. `occludee(group, { anchor |
center, radius, kind, pad, upkeep })` registers a thing by a sphere (a figure: 1.4 m round his hip bone, grown to hold
what he holds; a vehicle: `occludeeOf`, the sphere of its body as built); each frame `occludeRays` rays go from the eye
to points over the sphere's disc (the first to its centre, the rest on a spiral that turns every frame):

- only a voxel that fills its cell and is not seen through stops a ray (`opaqueVoxel`: stone, brick, concrete, soil,
  sand, planks, steel …; not glass, foliage, a door's voxels, a thin part (`dens` < 1), a mesh's stand-in (`F_HIDDEN`),
  anything falling or liquid), and only where the 3 × 3 voxels of the face the ray came in by are all such
  (`occludingFace`): the occluders are eroded, never the occludee;
- a ray counts only up to the sphere's near side;
- hidden only after `occludeHold` (3) frames in a row with every ray stopped, shown again the frame one ray gets through;
  within 1 m, past `occludeFar`, or with the eye inside a solid: shown;
- its sphere is grown by twice what it moved since the last frame.

A thing wholly outside the eye's frustum by the same sphere is left out of the eye's draws as a group too.

**The world's surface** (a draw per batch of 2 × 2 × 2 chunks) is hidden by box: `occludeeBox(mesh, box)`,
`boxHidden`. A look at a batch is its 8 corners and the tier's `occludeChunks` rays more (two in three into the box's
volume, evenly over what the eye sees of it; the third to its top face or along an edge), each counted up to where it
enters the box. A shown batch is looked at one frame in eight; hidden after twice the hold of such looks; then every
frame, and shown the frame one ray gets through; never within 3 m of the eye. **Animals** (render/animals.js) and
**crews** (render/frigateCrew.js, boatCrew.js: `figureCulled`) are occludees as figures are.

**The far crowd by camera** (render/crowdFigures.js): `part()` writes those in the eye's view first (render/culling.js
`EYE`, set by `eyeView` in the view's `beginLod`); the eye's draw takes only them (`mesh.onBeforeRender`: the count, if
the camera is still where they were sorted for; else all), the sun's map and every other camera all of them.

**Per camera.** Hidden things are switched off only for the draws by the eye's camera (`Scene.onBeforeRender` knows the
camera): the water's mirror, the planar reflections, the probe and any other camera draw them as before, and the shadow
pass of the eye's own draw too (`renderer.shadowMap.render` is wrapped: the hidden are switched on again before it, their
skeletons brought up to date). Outside the draws nothing is changed: an owner's `visible` is its own.

**The ladder.** `group.userData.occluded` tells the owner: a hidden figure is posed at the tier's slowest `animRates`
step, as one out of view is (render/enemies.js `lodBefore`). The x-ray and echo visions switch the occlusion off.

**Budgets.** Every kind of look is within a frame's budget of voxels walked (`Culling.rayBudget` 25 000 for figures,
vehicles and animals, `hidBudget` 12 000 for the hidden batches, `boxBudget` 6 000 for the shown ones: about 0.4–0.7 ms):
past it a thing is shown, never left hidden unlooked at.

### Knobs and tools

render/quality.js: `occludeRays` (14 ultra, 12 high, 10 medium, 8 low and lowest; 0: off), `occludeChunks` (8, 8, 6, 6,
6; 0: no batch hidden), `occludeHold` (3), `occludeFar` (600 … 250 m).

- `?cull=debug`: an overlay with what was culled and why (bounds made, by their bones, and their ms; empty pools skipped;
  groups out of view; hidden behind the world by kind (figure, vehicle, animal, crew, chunk); the world's batches in and
  out of view, hidden, looked at; voxels walked, ms). `fire.view.culling.stats` the same as numbers.
- `?cull=0`: no culling (to measure against); `?cull=frustum`: no occlusion. `culling.dryRun = true`: everything worked
  out, nothing hidden (the checks).

### Costs

The laptop's integrated GPU, 1280 × 720, medium (the tables are in PLAN3 EY and FI): the bounds 0.1–0.3 ms a frame (0.8 ms
in fantasy), the occlusion 0.1–0.7 ms; a frame's draw calls −29 … −43 % and its triangles −25 … −44 % against no culling,
mostly the empty pools, the pools of instances of no size and the kit out of view no longer drawn by three passes. The
never-culled visible objects are 0–16 a scene. Walking through the office block and the furnished house the occlusion
takes 3–12 % of the triangles off what the bounds leave, with no pixel different from the frame with all culling off.

### Limits

- ~20 lines in operator/rig.js, clothFigure.js, hairGroom.js, kitGear.js and rig/ still switch the test off themselves
  (a figure's own parts, culled with him at run time; the Rig's overlays).
- A hidden figure's cloth and hair still step (the hook is `group.userData.occluded`).
- Furniture (nine instanced meshes for a whole world) and props (a church, a village) are not occludees; mesh occluders
  (a ship's hull, a vehicle) hide nothing.
- Interiors have no cells or portals: a batch seen through a very small opening is found by rays, so one seen by less
  than a few hundredths of its outline can stay hidden a few frames.
- The far crowd is sorted by the eye's frustum, not hidden man by man.
- Two poses in wolfValley showed 10 and 3 pixels different from the bounds; not found yet.
