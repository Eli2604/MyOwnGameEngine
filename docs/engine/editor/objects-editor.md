# The 📦 Objects module: designing, importing and editing objects

The **📦 Objects** module is where the library's objects are made and edited: sculpted from a primitive or a
voxel block, cut and joined with booleans, painted, imported from 3D files, scans and photos, given parts,
physics, levels of detail and a rig, and exported. Its objects are **named** and used everywhere: placed in Edit
world, carried and worn in the Rig, named by the Story. Part of the [editor documentation](../editor-and-tools.md).
Rigging an object (its parts, the motion map, the rigged `.glb`) is in [objects-rigging.md](objects-rigging.md);
the model library overlay of Edit world and the object editor for an import in [model-library.md](model-library.md).

The user's words: *"for designing new objects, import, export of objects via sculpting or images/pointcloud to 3d;
which can be given a name and used throughout the world editor then."*

## What an object is

An object is a library entry (`objects/modelLibrary.js`) whose `source` says how it came:

- **designed**: sculpted from a primitive or a voxel block, cut and joined with booleans, painted;
- **scan**: a photogrammetry mesh or a point cloud meshed in the browser;
- **photo**: a photo made into a relief, or its silhouette extruded or lathed;
- **imported**: a 3D file as it came (glTF / GLB, OBJ, FBX, STL, PLY).

A designed object (a scan, a photo too) is kept as a `.glb` the module writes itself (`objects/glb.js`: a
primitive per region, its sim material in the material's `extras`, the photo as its texture and kept beside it).
The world draws it as any imported model and builds its voxels from its shape; its mesh is read back to sculpt
more (`objects/library.js` `loadDesign`).

An **imported file can be sculpted too**: its parts become regions, each keeping its colour map and its uv
(`objects/textures.js`: a glTF material's image, an OBJ's `map_Kd`, a file of the name the texture gives, else the
image the loader decoded; a glTF's v turned to run up the image). The uv is carried through sculpting (each vertex
keeps its uv, a split edge's twins their own), booleans and joins, and kept in the `.glb` written (a texture per
region, `extras.regionMap`). It becomes designed but stays listed under *Imported files* (`design.imported`: the
file it came from).

**Sharp edges.** The object is sculpted welded (one vertex where faces meet) but drawn with its normals split at
edges sharper than its **crease angle** (Model › Sharp edges, or the context menu's *Set sharp-edge angle…*;
35° by default, 0–180, 180 smooth everywhere; kept as `design.crease`; `objects/design.js` `CREASE_DEFAULT`,
`creasedMesh`: each corner takes the faces round its place turning less than the angle from its own,
area-weighted; a corner whose normal differs gets a vertex of its own). So a box's faces are flat and a boolean's
rim clean, on the stage, in the `.glb` and OBJ written and in the placed object. Read back to sculpt, the twins are
welded again (`weldExact`: where they agree in place, uv, colour and base).

**Pieces** (`objects/pieces.js`): a piece is a named part of an object that is not a library object of its own:
its triangles those of its `regions` and/or `faces`, with its own sim material, physics (`phys`) and tags
(`gear`, `garment`, …). Kept on the entry as `pieces` (none: one piece per region). A piece can be made an object of
its own (*Make an object of it*: `promotePiece`), saved as a garment (*Save it as a garment*, below), separated into
its connected parts, and a library object pulled in as a piece (`absorbObject`); an imported or generated model is
proposed a split from its regions' names, materials and shape (`proposePieces`: cloth, beard, eyes, knife …).
A head, face, skull or jaw is tagged skin by region, `skin` and `skin:head`, beside `creature part`; a mouth `skin:mouth`,
lips `skin:lips`, a nostril or snout `skin:nose`, an eyelid `skin:lids` (WP-FURBRUSH, the user's 649; an old file's
`head` tag reads as `skin`, `skin:head`); eyes `eyes` and teeth `teeth`
(`PIECE_TAGS`: on the piece from its own name, never on the object, nor on a piece that only took the object's name
hint), so the Head section finds them (`objects/headFace.js` `headKindOfPiece` reads the tag first). The proposal
says what work each piece starts (`objects/pieceWork.js`: styling and animation, and where: a head's face and
speech in §Head, a hair piece's groom in §Hair, a garment to save, a moving part of the rig in *Prepare rig*), in
*Propose split*'s line and each piece's tooltip; the assistant's `proposePieceSplit` gives it as `work`.
A region can also be split off as a submodel (*Create submodel from region*, *Split all regions*:
`objects/library.js` `splitObject`).

**Looks** (`objects/objectLooks.js`): an object may have looks (the frigate's flags: `entry.looks`, her parts' maps
a look's files) or variants (a dog's breed, the cat's species cat/tiger/leopard/lion, an ape's build:
`FIGURE_VARIANTS`). Either is named `'<id>#<look>'` where it is placed (`ships/ships/frigate#britain`).

## The library in folders

The project's library is `public/library/objects/<category>/[<subcategory>/]<name>/` (`entry.json`, its main
`.glb`, its levels), each object's id its path there (`vehicles/road/suv`, `kit/headgear/hat`, `nature/trees/oak`,
`creatures/animals/dog-shepherd`), two deep at most (the pieces a folder's objects are laid from one deeper, in a
`parts/`: `buildings/city/parts`, `props/village/parts`). The categories: vehicles (road, military, air, rail,
two-wheel, siege), ships (ships, boats, parts), creatures (animals, birds, sea, insects, fantasy, humans),
buildings (and parts: doors, gates, walls), furniture, props (lights, signs, containers, village, city, range,
pickups), machines (harbour, energy, comms), nature (trees, plants, rocks), kit (weapons, shields, armour,
garments, headgear, jewellery, tools), scans and imported (the user's own). `public/library/objects/index.json`
lists them; the editor loads them lazily (`objects/projectLibrary.js`): at start only the index and the entries
newer than this browser's copy, 8 at a time and made known to the world at once (one rebuild of a scene waiting for
its models, not one per entry); an object's `.glb` is fetched the first time it is needed (placed, opened, edited,
named by an example) through `objects/modelStore.js` `files` (one request shared, then kept in IndexedDB; a newer
entry drops the old files). On a fresh profile the editor is up in about 8 s and 0.1–3 MB is fetched at start.

`public/library/layout.json` is the one source of the folders, their names, and every old id (the flat
`example-<thing>` ones, a user's own with its random end) with its id now. `node scripts/libraryLayout.mjs`
(`--dry`, `--check`) places every object by it (one it does not know, by its entry's tags: `folderFor`), moves the
folders (git mv), rewrites the old ids in the repo's text files, the entries and the index, and writes
`src/objects/libraryAliases.js`. It does nothing when all is in place, so run it again after a merge that brings
objects or ids of the old kind.

`src/objects/libraryIds.js`: `resolveObjectId` (an old id → its id now), `libraryId(name)` (code names an object
by its plain name: `libraryId('hat')`), `renameObjectIds` (a scene file's), `objectFolder`, `folderLabel`
(Vehicles › Road), `objectPath`. An old id still works everywhere: the registry (`objects/modelLibrary.js`
`getEntry`), the files (`render/fileModels.js` `fileModel`), this browser's library (`objects/modelStore.js` `get`,
`files`; `objects/projectLibrary.js` `migrateOldIds` moves objects kept under an old id before the project's are
loaded), a scene file (`files/sceneFile.js` `readSceneFile`) and the rig files (`rig/rigFiles.js`
`rigsOfObject`).

File › **Open…** shows the objects as a tree: a heading per top folder, folding its sub-folders' headings, a chip
per top folder (`editor/openDialog.js`); its *Examples* are the project's library itself
(`editor/libraryFileMenu.js` `libraryIndex`: an object opened from there is its entry as a file, its `.glb` named
by url).

### The files are the source

No code builds the library's objects, and no code lists them: each is its folder, edited in the Objects module
and saved to the project; `public/library/objects/index.json` lists them all, and each `entry.json` says what it is:
its name, category, tags and `notes` (what Objects says of it). `objects/examples.js` `OBJECT_EXAMPLES` is that index
read (`objects/fileObjects.js` `readObjectIndex`, `readObjectFiles`, `readObjectDesign`); the 📦 Objects picker orders
them by their folder's heading, then by name (`objects/library.js` `objectMenu`). Left in code: `objects/scanObjects.js`
`SCANS`, which Poly Haven model (and node) is which scan's folder, for the loader (render/assets.js) and the script
that packs them (the entries carry the same in `design.polyhaven`).

The world reads an object's files with `render/fileModels.js` without three.js' loader, so node reads them too:
`fileModel(id)` (its entry, its `.glb` and levels), `pieceGeometry(model, pieces, { level, at, only, except })` (its
pieces' triangles with colours per vertex, about a joint; a region a level dropped taken from the level before),
`cachedPieceGeometry` (shared by every drawing), `levelFor`. `render/objectFiles.js` draws them rigged.

`node scripts/codeObjects.mjs` checks every object of the index and takes one whose folder is gone out of it;
`--check` exits 1 if an object is not whole (`objects/fileCheck.js`
`checkObjectFiles`: its entry reads, its files are there, its main file a mesh, its pieces' regions and its rig's
parts real, a four-legged rig on its mesh (`rigOffMesh`: its bones on average where a fit to the mesh puts them,
within 2 % of its length; FEAT-215), each level's file a mesh, listed in the index; a part named as a plant's is not of wood or skin; for the
kraken, the rig file that names it finds its body and eyes, its frame a matrix, its weight the rig file's).

The inventory: `codeObjects --check` finds every file matching the code (782 files), so every object the Objects
list shows is a file and every rig the Rig lists is a rig file. The last pieces moved to files were the Rig's motor
launch (`ships/boats/motor-launch`, named by boats.rig.json `motorBoat`), the swarms' shapes (one figure file,
`creatures/animals/swarms`) and the drone camp's bastions, tents and small pieces (`props/military/hesco-bastion`,
`tent-command`, `tent-crew`, `ops-desk`, `launch-pad`, `mast-foot`, `jammer-case`, `power-panel`, `lamp-pole`,
`sandbag-wall`, made by `git e0001b44:scripts/makeCampFiles.mjs [--check]`, laid by the camp's layout file `props/military/drone-camp` (FEAT-485; its model library/models/droneCamp.json) and drawn instanced by
`render/villageDrawing.js`: [the camp island](../world/carrier-world.md#the-camp-island)).

Two more kinds of file are made from code that used to draw or lay them, each by a script whose `--check` holds the
file to the old code: what the renderers drew (the city's and routes' props, the bus stops, the guard, the jet pilot,
the ossuary's bones, the crew's tools, the helicopter's weapons, the railway's sleepers; `git e0001b44:scripts/makeRenderFiles.mjs`,
read by `render/fileShapes.js`: [shapes from library files](../rendering/renderer-core.md#shapes-from-library-files)),
and the places and big things whose models laid prims (the catacombs, the castle, the frigate, the water works …:
`generated/<model>/…`, made by `tools/authoring/primFiles.mjs <model>`, read by `models/primFile.js`
`primModel`: [models from their files](../world/models.md#models-from-their-files-primmodel), which also lists what is
not converted and why). What is left in code is listed in [code to files](../../plans/PLAN.md#area-files). What each showcase scene still builds in code, scene by scene, with the port of each generator: [the showcase audit](../files/showcase-audit.md) (FEAT-482).

### A file's parameters

An object file may keep the parameters it was made with (FEAT-227; the user's decision of 2026-12-19: geometry from
parameters is computed once, by the editor or a maker, and stored as an object file that keeps their values): its entry's
`params`, `{ <name>: { value, min, max, step, label, options, color, role } }`. `objects/fileParams.js` reads them for the
editor's panel (a placed 📦 object's properties: the folder **Its file’s parameters**, `editor/fileParamsPanel.js`) and
the assistant (`describe` lists them with their role, `setParams` sets the pose and place ones); an object made in code
keeps its `MODELS[type].params`. A parameter's `role`:

- **shape**: its value is the file's; a new value is a new file (`shapeFile`: the entry with that value, its own id, the same
  values the same id, `design: { from: 'params', of, params }`), written to this browser's library and the project, the
  placement naming it. Only a file laid from its parameters (a layout's "=…") changes there; a mesh its maker made
  (tools/authoring) shows the value greyed: its maker makes the new file.
- **pose**: moves its pieces (`posePieces` → a matrix per piece): `slide: [x, y, z]` (`per` metres a unit, a number or
  "=…" of the file's values) or `pivot: '<rig pivot>'` (turned about the entry's `rig.pivots` one, its parts) or
  `turn: { at, axis }`, `pieces` the ones it moves; listed outer to inner. Its value is the placement's,
  `node.params.fileParams` in the scene.
- **place**: the placement's (a seed, a layout file's size laid where it stands: the bronze brazier's); the default
  for a file with a layout, else shape.

The ship-to-shore crane (`machines/harbour/sts-crane`) has its maker's parameters: gauge, span, height, outreach,
backreach, the spreader's lowest height, its load and colour (shape), and the boom raised about its hinge, the trolley
along the boom and the spreader on its ropes (pose). Left: the placed object's drawing (`render/statue.js`) does not move
its pieces by the pose yet.

## Creatures as objects

File › **Open…** › *yours* (and the picker's **🐾 Creatures: dogs, animals, a human…**) lists, after your objects
and read-only, every dog breed, animal species and a human under *Creatures: dogs / animals / people*
(`editor/libraryFileMenu.js` `objectCreatures`, `creatureCard`; `src/objects/creatures.js`), the same ones the Rig and
the Groups pick from.

**Open** on a dog or an animal makes it an object of yours once (`saveCreatureObject`): its figure as the world
builds it (`render/dogs.js` `buildDog`, `render/animals.js` `buildAnimal`, at rest; fur shells and hidden parts
left out) baked into a designed `.glb` under the heading *Creatures* (`design.creature`: its pick), feet at 0, head
towards +z, the figure's parts as regions (Body, Neck, Head, Leg LF…, Tail; skin, teeth and claws bone). A
four-legged one is also **rigged** (`objects/rigFit.js` `fitQuadruped`, moving as a horse, cattle, a sheep or, for
a dog, a cat, a fox, a hare, a deer: `creatureLike`), so placed it is an animal with this body. It is then an
object like any other. Opened again, the object made from it opens (the card says *Made an object: …*); **＋ New
copy** makes another; **↗ Open in 🦴 Rig** opens it on its stand-in (`rig/objects.js` `rigTargetForCreature`). A
human's figure needs the Rig's sculpt assets (`operator/rig.js`), so his card opens the Rig.

A creature object's properties start with the **🦴 Anatomy view** (WP-ANATOMY2, `ui/anatomyGroup.js`), as a person's in
the Rig and human.html: a toggle, then Skin, X-ray and Frame. There is no anatomy data for an animal yet (BodyParts3D is
a human body), so its Muscles and Skeleton are off and the group says so; its skin and the x-ray fade its mesh (or its
look's variant) the same way. See [the anatomy view](../people/anatomy-view.md#the-editors-rig-and-objects).

## The picker

**📦 Objects: *name* ▾** in the top bar (after the Groups; `editor/editor.js` `objectsMenu`): a search (name,
tags, heading, a part's material), the objects under their headings (Designed, Scans and point clouds, From
photos, Imported files, or an entry's own *Heading* from Physics), **+ New object…** (its name, then a primitive,
a voxel block, a 3D file, a scan or a photo: `objects/panel.js` `openNewObject`), **⧉ Duplicate** (Ctrl+D: the object whole, its
files, pieces and lines, built-in ones into your library: [Duplicate](projects-and-files.md#duplicate-one-way-everywhere-wp-duplicate)), **Rename…**,
**Delete…** and **+ Place**. The object picked is kept for the next visit (`fireEditor.object`) and shown in the
bar. Edit world's model library overlay has **📦 Objects…** and a **📦** on each of your models (it opens there).
`?mode=objects` opens the module on the object kept.

## The stage

`src/objects/stage.js` (view, brush, gizmos; `objects/stageTools.js` the view modes and cut tools), panels
`src/objects/panel.js`, by the editor's layout rule: the object, its size and faces, its **regions** (the one
painted ★), pieces and levels in the left dock (the outliner), the section's panel in the right dock (properties),
the view between: the object on a floor with a 10 cm grid. Creating and combining objects (*New primitive*,
*Import…*, *Add shape*, *Combine / Subtract / Intersect with selected* library objects, *Subdivide mesh*, *Resize
whole object*, regions and hit zones added, split or removed) are in the outliner's and the canvas's context menus.

The bar's tabs (`OBJECT_TABS`): **Model** (its steps Model · Edit · Sculpt · Modifiers), **Materials · Hair ·
Head · Textures & UV · Physics · LOD · Import/Export · Place**.

**View** (a menu over the stage, or **Z** then **1–8**; remembered in `fireSim.objects.view`): shaded, wireframe,
shaded + wireframe, x-ray, flat colours per region, normals, clay (a matcap), uv checker.

**Mouse and keys**: the left button sculpts or paints on the object (Sculpt, Materials), picks in Edit; a left drag
off it turns the view, the right pans, the middle and the wheel zoom; Shift smooths, Ctrl turns push into pull
(mask into unmask, inflate into pinch); Ctrl+Z / Ctrl+Y undo and redo. The brush is a ring on the surface (its
mirror fainter). Every change is saved a moment later (its `.glb`, its shape, its picture; `rev` bumped so the
world's drawn mesh is read again). The view draws at the screen's pixel ratio (up to 2) and is resized with its box
(a ResizeObserver). A module's stage is mounted once however many ask for it while it loads (`editor.js` `stage`).

### Model: shape, booleans, remesh

- **Start again** from a **box, sphere, cylinder, cone, torus, capsule or plane** (1 m, welded, enough faces to
  sculpt) or a **voxel block** (8 × 8 × 8 faces a side). **Subdivide all**, **Sharp edges** (the crease angle), its
  height.
- **Booleans**: add, subtract or intersect another primitive of a size, its middle at x, y, z, or another library
  object (*Combine / Subtract / Intersect with selected*). `objects/csg.js`: a BSP of both meshes' polygons after
  Evan Wallace's csg.js; a cut's walls are a region of their own. Only the faces near the other's box enter the BSP
  (a 7 840-face sphere is cut in 43 ms, a 45 696-face one in 158 ms); the clipping is iterative. Where a surface
  comes nowhere near the other's box a ray decides inside or out (`insideMesh`). The result is welded within the
  BSP's tolerance (`weldNear`) and its T-junctions split (`closeSeams`): watertight. It runs in a worker
  (`objects/csg.worker.js`, `booleanAsync`) with its progress in the status; if the object changes meanwhile, the
  edit is kept and the boolean dropped.
- **The tool**: its middle, a turn (x, y, z °) and a size. With **Show it first** it is a ghost (green add, red
  subtract, yellow intersect) that follows the mouse on the surface, turned to it (grid snap), its result computed
  live in the worker (coarser while it moves) and drawn in the object's place; a click or Enter applies it (one
  undo step); G / R / S its gizmo (X / Y / Z), S then X, Y or Z scales one axis only (*Even* puts it back), Esc.
- **Remesh** (`objects/remesh.js`, in a worker: `objects/remesh.worker.js`, `remeshAsync`; nearest-surface queries
  `objects/meshQuery.js`): a new surface for a sculpted, scanned or generated mesh, by **Method**:
  - **Voxel** (`objects/voxelRemesh.js`) at a voxel size (m; the faces it will make shown): a signed distance on a
    grid, its zero by marching cubes: closed and welded whatever came in (open, crossing, inside out, hollow; only
    the outer skin kept, filled). Regions and colours from the nearest original face; a new smart uv; **Bake a
    normal map** keeps the original's detail.
  - **Quads** (`objects/quadRemesh.js`) at a face count: isotropic remeshing with a 4-way cross field along the sharp
    edges (**Sharp edges kept over**) and the curvature, then triangles paired into quads (about 80–90 % quads;
    **All quads** splits each once more). **Symmetric**: the +x half remeshed and mirrored. Regions, colours and
    pieces carried over; a new uv with the original's look baked into it (`objects/bake.js`: the normal map by
    default, and each slot's image).
  - **Decimate** (`objects/decimate.js`) to a face count: quadric edge collapses, uv seams and region borders kept.

  **Preview** shows it in place with its wire (light blue: the quads' edges), the counts and time in the status;
  **Apply** makes it the object's mesh, one undo step (the pieces' faces remapped); **Cancel**, another object or
  another section drops it.

### Edit

`objects/meshEdit.js` (the operations as plain data): vertices, edges, faces (**1 / 2 / 3**), picked by a click
(Shift adds), a box, a loop (Alt+click, a double click); the gizmo (**G / R / S**, **X / Y / Z**) on what is picked,
live, one undo step on release. Operations: extrude (**E**), inset (**I**), bevel (**B**: a face's), loop cut
(**Ctrl+R**: slid by the mouse along an axis, X / Y / Z another, a click cuts, Esc stops: stageTools `startCut`),
merge (**M**), delete (**X**), fill holes (**F**), mirror (both halves or not), **Bevel edges** (**Ctrl+B**: the
sharp edges, turning 30° or more, among the faces picked or all, chamfered the distance each side; three edges
meeting make a small corner: `bevelEdges`), the **knife** (**K**: two clicks; the faces seen between them cut along
the line as the camera sees it: `knifeCut`), **Bridge** (two open rims joined by a band of faces: `bridgeLoops`),
the edge loop that goes on across a sharp corner (`edgeLoop` `across`); the whole object moved, turned, scaled; its
origin; seams marked for the smart unwrap. Each a new mesh through `MeshSculpt.replace`: one undo step, uv,
colours and regions carried. A section with no mesh says why and offers *Import its files again…* and *Start from a
box*.

### Sculpt

The body's brushes (push, pull, smooth, inflate, pinch, flatten, crease, grab: one move for both,
`sim/bodySculpt.js` `brushMove`), their falloffs, radius and strength, symmetry across x, a mask (painted,
inverted, cleared), undo / redo by stroke (`objects/sculptMesh.js` `MeshSculpt`). Where a stroke stretches faces,
their long edges are split (`objects/design.js` `splitLongEdges`, on by default), and before a dab the faces under
it are made fine enough for the brush (`refineUnder`: edges longer than a quarter of the radius split, not below a
quarter of the mesh's own edge; not while a mask is painted), so a coarse mesh dents smoothly.

**Sculpt layers** (`objects/objectLayers.js`, as the body's sculpt has them): **+ Layers** makes the surface so far
the base; up to 8 (`MAX_OBJECT_LAYERS`) named layers, each a strength (0 off, 1 as sculpted, 2); a stroke goes into
the ★ layer (or the base); **+ Layer**, ✕ remove, rename, **Fold into the base**; every step undoable. Each layer
is a sparse lattice of offsets (`Field`, `encodeField`, `SculptDoc` from `sim/bodySculpt.js`) over the object's
frame (a cell about half the mean edge), so split faces and subdivision keep the layers. Kept as `design.layers`
and the base as a `_BASE` attribute in the `.glb`; booleans, a new start, Subdivide all and a new height fold them
into the base (undo brings them back).

### Modifiers

The modifier stack (`objects/modifiers.js`, panel `objects/modifierPanel.js`; FEAT-143): an object's operations
kept as a list, not done to its mesh. The mesh edited and sculpted is the **base**; what is shown, saved for the
world and made into LOD levels is the base with each modifier that is on applied in turn (`evaluateStack`; a
boolean or a remesh may run in a worker; results cached by `meshKey`). Kinds: **mirror, array, bevel, boolean** (a
primitive, or a library object: a live tool, read again when it changes), **subdivide** (Loop or plain),
**solidify, decimate, remesh** (voxel), **displace** (noise, ridges, waves, or its own texture), **smooth, weld**.
Each listed, added, reordered, turned on or off, its values edited, **applied** into the base (`applyModifier`) or
taken out (`editStack`: add, set, remove, move, toggle; the assistant uses the same). Kept in `design.modifiers`;
the base is saved as `base.glb` beside `object.glb`. A modifier that fails is passed over (its step says why).
The sections that pick the mesh's own faces (Edit, Sculpt, Materials, Hair, Head, Textures & UV: `BASE_SECTIONS`)
show the base, the others the result.

Every stack edit is a step of the Objects' own undo (`objects/panel.js` `recordStack`): an add, a value, a toggle, a
move or a removal is undone and redone; an apply is one step with its mesh, so undo brings back the mesh and the
applied modifiers together; the assistant's change is one step with its mesh. The stage frames the base and the
stack's result together (`objects/modifierPanel.js` `stackFraming`): a long array stays on screen, framed again only
when the result grows out of the view. Tests: `test/modifiers.test.js`.

### Materials

Its regions, each a name, a colour, a **look** and a sim material (wood, steel, glass, …: what burns, breaks,
conducts); **+ Region**, **🖌 Paint** the ★ region with the brush, **Fill all**. A region is a part of the object in
the world (its voxels of that material).

The **material browser** (`objects/looks.js`): the built-in looks (`render/materials.js` kinds, `render/pbr.js`
patterns), the material library's, one plain look per sim material, each a ball rendered once by the world's
renderer and kept; a search and headings. Hover shows it on the object (the ★ region or all), a click gives it to
the ★ region, a drag onto a region's row or onto the object to that region (one undo step). A region keeps its look
(`region.look`; `part.look` in the entry) apart from its sim material; a look picks the sim material it goes with
(`simForLook`). The stage is another WebGL context than the world's: the pattern layers it uses are read back from
the world's renderer as bytes (`render/pbr.js` `pbrLayerPixels`) into the stage's own texture arrays
(`pbrContext`; `material(name, { context })`). In the world: `render/importedModels.js` `withLooks`.

**Material layers** (`objects/materialLayers.js`, `objects/layerPanel.js`, `objects/layerTextures.js`, worker
`objects/materialLayers.worker.js`): the ★ region's look as a **stack**: its base (the look, its pattern, or its own
base colour map) and up to 8 layers over it, each **paint, rust, dirt, moss, dust, a decal or your own** (a preset
each: rust at the edges, dirt in the cavities, moss and dust on what faces up), with its colours (a second for its
grain), roughness, metal, relief (mm), grain, a **blend** (normal, multiply, overlay, screen, add) and an
**opacity**; ☑ on, ▲ ▼, ✕, a thumbnail each.

- Its **mask**: procedural (all over; **edge wear**: near sharp convex edges and where the surface curves out, its
  width; **cavities**: concave edges and hollows; **height** band; **facing up** band; **noise**; a **decal**
  projected: a disc, square, ring, stripes or an image, placed by a click) with its amount, breakup (noise on its
  edge), softness, noise size, inverted, another noise; and **painted** with the brush (🖌 paints, ⌫ erases, Ctrl
  swaps them; radius, strength, symmetry). Dabs are kept as points of the object (`[x, y, z, radius, strength]`), so
  they outlive a stroke that splits faces, a boolean, an unwrap.
- The stack is **baked into the region's maps** in its uv (base colour, normal from the height, roughness +
  metalness packed as glTF has them) in a worker (`bakeRegion`; the object unwrapped first if it has no uv): a quick
  bake (256) at once while a slider moves or the brush paints, the full one (the quality's texture size: 512 at
  medium, 1024 at high, 2048 at ultra) a moment later; every change one undo step. The bake is what the stage and
  the world draw and what GLB and OBJ export (the OBJ's `.mtl` names base colour, normal and grey roughness and
  metalness images); the stack is kept with the region (`region.layers`: the entry's part, the `.glb`'s extras, the
  `.object.json`). The region's **sim material stays as it was**: a layer changes what it shows, not what burns.

#### Edge decals

**Edge decals** (FEAT-366; `objects/edgeDecals.js`, `objects/edgeDecalPanel.js`, `render/edgeDecals.js`, numbers in
`src/files/rules/edgeDecals.json`; [how they are made and drawn](../rendering/materials.md#edge-decals)): a layer kind
of the stack, **+ Layer: Edge decals**. It is not baked into the region's maps (it needs no uv): it lays thin strips
along the region's sharp edges, drawn over the surface: chipped paint, a bevel's highlight and dents on the convex
edges, grime in the concave ones. Its fields: **sharper than (°)**, **convex** and **concave**, **density** and **Other
edges** (another seeded choice), the strips' **widths** (mm), the **pattern length** along the edge, the convex edges'
**mix** of chipped paint, bevel highlight and dents; its colour tints them, its opacity fades them; a line says how many
edges of the region get one. **🖌 Add strips** / **⌫ Take away**: drag along the edges and the brush gives the edges
under it a strip (or takes it away, Ctrl swaps them), over what the rule chose; **Clear painted** leaves the rule's.
Kept, undone and saved as the other layers (the part's `layers`, the `.glb`'s extras); in the world the strips are
drawn close up only, by the quality.

Material layers are the library object's own (every copy). A **placed copy** gets its own moss, dirt, damp and soot
painted on its vertices in Edit world (🎨 Vertex paint, the same layers' presets): [the modular kit and vertex
paint](../world/modular-kit.md#vertex-paint).

#### Coatings

**Coatings** (FEAT-309, FEAT-326; `objects/coatingPanel.js`, `objects/coatings.js`, numbers in
`src/files/rules/coatings.json`): **🌿 Ivy** and **🪨 Boulders** are brushes of this editor, not of the Terrain
mode (the user: *"brushes in the object editor on objects which kind of applies a procedural material with specific
code behind it to make the climbing work"*). Materials › Coatings: 🌿 Ivy, 🪨 Boulders, ⌫ Erase, the brush's size,
and per coating a line (its dabs, its climbable wall patches or its boulders) with ✕ to take it off. A stroke is one
step of the undo.

**A brush over part of the object, not the whole object** (FEAT-326; the user: *"It's really a brush that we can
use to go over the area of the object to apply it to a certain surface."*): each stroke stamps the brush's
footprint (a disc of the **Brush size** radius, its own, not the sculpt brush's; at most a quarter of the object's
size, the rules' `brush.objects`) on the surface under the cursor, and the coating is only there: its look, its
climb faces, its leaves and its boulders. Nothing is grown over the rest of the object.

- **The look**: a material layer of the region painted (above), made from a built-in look of the material browser
  (the rules' `look`: ivy **Moss**, boulders **Rock**; no material of its own), masked to the dabs painted (a dab paints only the side it was put on, not through a thin wall: the coat's
  normals in `objects/materialLayers.js` `strokeGrid`). The layer
  carries `coat: { kind, seed, n }`, the dabs' normals beside its mask's strokes; the object is unwrapped first if
  it has no uv (as the first layer is).
- **The behaviour**, kept in the entry as `coatings` (`[{ kind, seed, dabs: [[x, y, z, nx, ny, nz, r]] }]`, made
  from the layers when it is saved: `coatingsFromRegions`; the scene's copy of a small object carries it too) and
  read when the object is built (`public/library/models/imported.json` → `coatingBuild`), so every copy has it:
  - ivy: **climbable**. The dabs on near-vertical faces are grouped by the way they face and their plane
    (`wallPatches`); each group's dabs are laid on a grid of the wall (`climb.cell` m: a cell is painted when its
    middle is inside a dab's disc) and the painted cells are cut into filled rectangles (`bestRect`, the largest
    first, `climb.maxFaces` at most): a rectangle at least 0.8 m wide and 1.2 m high becomes a climb face (`models/climbRock.js`
    `rockSpec`, easy, `coating: 'ivy'`, a little out from the wall) in `world.climbRocks`: its holds are found
    by the existing hold interface (`extractHolds`, `ai/climbAI.js` `holdsOf`, `climbLanes`, the squads'
    climb links); `render/climbRock.js` draws no rock for it (the wall is the object's own). Two strokes apart on a
    wall are two faces, not one over the wall between them. The ivy itself (`ivyGrowth`, the rules' `ivy.growth`):
    a stem along each run of a stroke's dabs and leaves scattered in each dab's disc, at most one per `step` m cell,
    handed to the world as the built object's `ivy` (`world.ivy`, drawn by `render/ivy.js`); none off the dabs.
  - boulders: **collision and cover**. Along the dabs, a boulder (`library/models/boulder.json`'s lumps, a rock of the
    rules) every `every` m, where it was painted: on a painted top; against a wall painted low down (within
    `footReach` m of the foot) on the ground in front of it; higher up a wall, set into the wall at the dab. Stone
    voxels of the placed object.
- **In Edit world** (FEAT-326): right-click a placed object › **🌿 Ivy brush on it…** / **🪨 Boulders brush on it…**
  makes the brush work on it right there (`editor/coatBrush.js`): a bar over the view with the same row (🌿 Ivy,
  🪨 Boulders, ⌫ Erase, Brush size: `coatBrushRow`; the rules' `brush.world`), the ring the brush's footprint on
  the object under the cursor, a mark per dab; a press off the object still turns the view. When the stroke ends,
  its dabs are put in the object's frame and kept with the scene's copy of the object (its `coatings`:
  `coatStroke`), one undo step, and the scene is built again (the voxelizer adds them: `withCoatings`). This works on
  an object built in code (a house generator, a wall) as on a library object's copy; Esc or ✓ Done stops it.
  **📦 Coat it in Objects (every copy)…** (a library object) opens it here with the 🌿 Ivy brush
  (`coatInObjects`, the panel's `startCoating`): coatings painted here are the entry's, so every copy has them.
  The old fallback (ivy grown all round the object's box, boulders all round its foot: `objectBrush`) is gone.
- What was painted before (a place's `surfacePaint` ivy strokes, boulder objects, a terrain's ivy and its climb
  faces) loads and builds as it did.

### Hair and Head

- **Hair** (`objects/hairGroom.js`, FEAT-212): a hair piece (physics role `hair`, tag `hair`, or its name: hair,
  beard, moustache, brow, mane, fur, whisker, eyelash) turned into a groom the Rig's brushes edit (`sim/groom.js`):
  comb, grow, cut, clamp, curl, paint, on the object's own mesh. Its region: beard → `beard`, brow → `brows`, else
  `scalp`. Kept on the entry as `groom`; drawn in the world by `operator/objectGroom.js` (shells and cards; hair past
  5 cm hangs as ribbon cards).
- **🌱 Where hair grows, painted on any piece** (FEAT-422, WP-HAIRZONE6; the Hair section, with or without a hair
  piece): the groom's `zones` ([hair zones](../people/hair-and-faces.md#where-hair-grows-painted-hair-zones-feat-417))
  as masks in the object's own frame, so a statue's chin or a bust with no hair piece grows a beard. The block: the
  zone (the built-in scalp, beard, brows: a hair piece's whole piece is its default, its fields the groom region's;
  or **＋ New zone** of its own, by kind: beard, head hair, brows, short body hair), **🌱 Grow here** and **🪒 Shave**
  (drag on the object: the stage's pick, each dab a disc on the surface; a stroke does not build up over itself),
  size (by default × the object's size), strength, mirror (across x, y, z or off), ↶ Undo, ↷ Redo, ↺ Clear, and a
  zone of its own's length (mm), thickness (× the locks' width), root darkening and root and tip colours.
  `objects/hairGroom.js`: `objectHairFaces(entry, pieces, mesh, G)` gives each triangle the zone growing most there
  (its default plus its paint, over `objectHair.json minGrow`), the shells and cards read its fields and its grow (the
  density × the grow, a soft edge); `objectHairOf` is what the stage and a placed model draw. A hair piece with
  nothing painted draws exactly as before. A new zone's cell: the object's size / `cell.perSpan`, no coarser than the
  brush's radius × `cell.perRadius`. The assistant's `paintObjectHair` paints the same, at named spots of a piece
  or the object (`objectHair.json spots`: top, crown, front, chin, upperLip, jawL/R, cheekL/R, browL/R, nape…) or at
  points. A zone grows only on the pieces its brush was on (WP-FURBRUSH, the user's 700: each dab's piece kept in
  the zone's `pieces`), and never on the mouth, the lips or the lids (`objectHair.json bareSkin`). The built-in
  zones keep their own thickness and root darkness. Numbers: `src/files/rules/objectHair.json`.
- **Head** (`objects/headFace.js`, FEAT-213): a head piece (role `body` with a head/face/skull/eye/teeth name, tag
  `skin` (its `skin:head` piece first; an old `head` tag the same) or `face`, or its name) as a face: morph targets (when the mesh has them) and a simple jaw, lids and eyes rig
  computed from the piece's shape; the stage plays a stored lip-sync track or a recorded speech line on it (visemes
  from `operator/faceAnim.js`). Kept on the entry as `headFace`. The Head section (`objects/panel.js`) lists the
  piece and its morph targets (or says the simple rig is used), has an **Expression** choice (calm, joy, surprise,
  anger, fear, pain, shout, disgust, asleep, dead and every other emotion of the table, `sim/faceEmotions.js`
  `emotionNames`: WP-LIPSYNC2; kept as `headFace.expression`, calm by default, shown on the ARKit morph targets with the mouth) and a **Speech line** with *Say it*.
- **Speech from a recording** (the Head section, WP-LIPAUDIO): pick a WAV (any file the browser decodes; a Voicebox
  line saved as a WAV the same), optionally type its words, **▶ Preview** (its sound and the mouth once on the stage),
  **Save with the object**. The sound is read in the browser, no program installed (`audio/lipAudio.js`): frames of
  25 ms → loudness and four bands → Rhubarb Lip Sync's mouth shapes (A–H, X) → viseme keys; with words, their spelling
  timed over the voiced spans. Kept as `headFace.audioTrack` (`{ dur, keys: [{ t, v, amp }], text, src }`, keys only,
  not the sound), it plays in place of the speech line on the stage and in the world. A head with morph targets moves
  `jawOpen` and the mouth shapes (funnel, press, roll); one with none turns its jaw's vertices (a `jaw` piece whole,
  else the head piece's under the mouth: `objects/headFace.js` `jawVertices`). Numbers:
  `src/files/rules/lipAudio.json`. More: [lip sync from a recording](../lip-sync-and-lip-reading-tools.md#7-lip-sync-from-a-recording-wp-lipaudio).
  Since WP-LIPSYNC2 the take keeps **its sound** too (a file of the object, `speech-<name>.wav`, in the project with it),
  its words (the captions, the lip reading) and an **Emotion** over the line (the emotion keys) beside the Expression,
  which lists every emotion of the table. Where both a recording and a speech line are stored, the recording drives the
  mouth. ▶ Preview of a saved take plays its sound. The assistant's `lipSyncFromAudio` does the same. More:
  [speech kept with the rigged object](../lip-sync-and-lip-reading-tools.md#8-speech-kept-with-the-rigged-object-wp-lipsync2).

### Textures & UV

`objects/texturePanel.js`, `objects/uv.js`: the ★ region's slots: base colour (`region.map`), normal, roughness,
metalness, occlusion, emissive (`region.maps`), each from an image or kept from an imported glTF / OBJ / FBX
(`textures.js` `regionSlotMaps`), with its tint, tiling and offset (`region.tex`), and a slot's own tiling over the
region's (`region.tex.slots`: a detail normal map tiled finer than the base colour). A separate roughness and
metalness map is **packed into one glTF image** when written (green and blue: `layerTextures.packedRoughMetal`; the
separate ones kept in the extras to edit). Written into the `.glb` (embedded; `extras.regionMaps`, `extras.tex`)
and named in the OBJ's `.mtl` (`norm`, `map_Pr`, `map_Pm`, `map_Ke`, `map_ao`).

**Unwrap**: smart (charts by angle and marked seams, laid flat, packed in 0..1), box, planar, cylinder, sphere;
vertices split where the uv parts. The **uv editor**: the islands over the base colour, picked, dragged, scaled,
turned, flipped (each one undo step). Written here, no library.

### Physics

Name, tags, heading; its **kind** (`objects/partPhysics.js` `OBJECT_KINDS`: thing, plant, vehicle, building,
creature, character); collision (a box, its hull, voxels and their size), weight; its shape in cells. Each part
(region or piece) gets a **role** (a plant's trunk, leaves, fruit; a vehicle's body, wheel, glass, door, engine, fuel
tank …; *Guess region roles from names*: `roleOfName`) that gives its defaults; its **body type** (`BODY_TYPES`:
rigid, soft, cloth, glass, fluid, spring), its wind response (none, bend, flutter), stiffness, and what a hit there
does (`HIT_KINDS`: as its material, armour, weak spot, vital) with its effect (`HIT_EFFECTS`: blood, oil, fuel,
fire, smoke, break, slow, fatal). **Hit zones** (box, sphere or cylinder: `HIT_ZONE_SHAPES`) are added, moved and
scaled with a gizmo, and Push it's *◎ Push the selected hit zone* tests one. **How it moves** (`objects/motionEdit.js`): rigged as an animal
or swaying in the wind (`objects/wind.js`), and the motion map: see [objects-rigging.md](objects-rigging.md).
**Splat** (`objects/splatTool.js`, FEAT-197): water, mud, sand, blood, oil, fuel, wine, paint, snow, rain or a bucket
thrown at the object and watched as it soaks, runs, spreads, dries and washes off (`sim/surfaceTrace.js` on the
object's uv, on a stand-in so the object itself is untouched; time × 0, 1, 10, 60). The assistant's `splat` with
`object` (a name, an id, or `open`) opens it here and throws from a side at its middle (`throwAt(null, side)`), its
`wait` passed at once (`advance`), and answers with the readout.

#### The groups fold, Push it, forces in the view (FEAT-382)

Physics is a list of groups, each heading folding what follows it
(`ui/tree.js` `foldHeadings`, kept in this browser under `objects.physics`): *Name and tags*, *Object type*,
*Collision and weight*, then the selection's own (*Hit zones*, *Mesh groups and their behaviour* or *Rig and motion*),
and three test groups of their own, shown whatever is selected:

- **👆 Push it** (`objects/forceElements.js` `pushOfClick`, `pushOfDrag`): **👆 Click to push: on/off** arms it;
  then a click on the object pushes it there at once, around the click (its radius) or the whole part clicked, into
  the surface from the camera or along an axis, with the force set (N). A drag from the point pushes along the drag,
  harder the longer it is (`dragNPerMetre`). The impact shows: an arrow ending at the point and a ring there, fading
  (`objects/forceStage.js`), and the mesh dented for a moment (`push.mPerN`, at most `push.maxShift` m). *↻ Push
  again* repeats the last; *◎ Push the selected hit zone* pushes a zone. Its numbers: `files/rules/objectForces.json`.
- **💦 Splat it**: **💦 Click to throw: on/off** (its state on it: each click on the object throws there), **🎯 Throw
  at the middle**, **🧽 Clean it** and **↩ End the test** (the stand-in goes, the object shown as it is), each with its
  tooltip. One click tool at a time: arming the throw disarms the push and the other way round.
- **🌬 Forces in the view**: *＋ 🌬 Wind*, *＋ 🌀 Fan*, *＋ 💥 Blast*, *＋ 🧲 Gravity well* (`objectForces.json`
  `types`) place an element beside the object, aimed at its middle: its body and its force arrow drawn in the view,
  in its colour while on and grey while off. The gizmo turns its arrow (⟳ Turn), sizes it (⤢ Size: its size is its
  strength) or moves it (✥ Move); **a click on the element in the view turns it on or off**. Those on push the object
  while Physics is open: a wind and a fan by the world's wind jet (`sim/stirrers.js` `jetWind`, its pressure
  ½ρv²C`d`), a blast by its overpressure (`sim/blastLaw.js` `blastAt`), a well pulling in; each vertex moved by
  the pressures summed (`field.shiftPerPa` of the object's size per Pa, at most `field.maxShare`), times its part's
  flexibility. The elements are **kept for this session**, per object, not saved with the object (the editor keeps
  no test setups; Splat it's settings are per session too).

#### 🔌 Lines and sails (WP-OBJCABLE, FEAT-450)

Cables are not only for scenes: an object has **its own lines and sails**, tied to its parts (the frigate's hull,
masts and yards linked by her shrouds, stays and sheets, her sails laced to their yards). Physics › *🔌 Lines and
sails* holds the tool (`objects/objCableTool.js`); its picking is the scene's 🔌 Cable tool's shared core
(`objects/cablePick.js`, see [cables](../physics/cables.md#an-objects-own-lines-and-sails-wp-objcable)).

- **🔌 Lines: on/off** arms it (one click tool at a time: it disarms Push it and Splat it). *Click to* picks the mode:
  - **🔌 Tie a line**: click a part of the object, then another: a line between them, each end on the part's
    surface where it was clicked (its piece's id and the point, in the object's frame). More clicks add nodes, each
    tied where it is; **Enter** or a **double click** finishes, **Backspace** removes the last node, **Esc** cancels
    (a second Esc turns the tool off). A click by a sail's foot corner ties the line to its clew: that line is the
    sail's sheet. The point under the cursor and the next segment are previewed.
  - **⛵ Hang a sail on a part**: click a part (a yard): a cloth sail laced along its longest level side, just under
    it, its foot *Drop* m below. Then tie its clews down with lines from its foot corners.
  - **📐 Lay a line along edges** (WP-CABLES3, FEAT-397): click an edge of the mesh: a line along that edge alone, its
    chain (on through its straightest next edge, to an end or a sharp turn) or its loop, tied at each vertex to the
    part clicked. *Every edge* takes the edges between faces that do not bend too (a grid); else only where the
    faces bend more than the feature angle (`files/rules/cableShapes.json` `edges`).
  - **〰 Hang a line** (FEAT-398): click a part (or several), then **Enter** or a double click: from one part a line
    hanging *its drop* down to a free end (*its length* longer coils the rest at its foot with *coiled*); from several,
    a line hanging between them in its catenary, *slack* a share of each span (`entry.lines[k].hang`).
  - **🪝 Hooks on a line** (FEAT-407): click on a line: a hook there (a node put in): *tied there*, *a load* of kg, or
    *free*; click a hook: it is taken off (the node put in for it goes with it). A line hanging off the mesh is found
    by the pointer's ray.
- **Kind** (rope, stay, shroud, sheet, chain, wire: `files/rules/objectLines.json` `kinds`, each a rope of the line
  solver), **Slack** (a share of its length; −1 its kind's) and **Diameter** (0: its kind's) are the new line's.
- **All lines at once** (FEAT-403, with two lines or more): *All lines* or *the picked one's kind*, a kind, a diameter
  (0: its kind's) and a slack (−1: its kind's), **Apply**: one save (`objects/objectLines.js` `editObjectLines`).
- The list below: each line (pick it to light it in the view; change its kind; ✕ removes it) and each sail (✕ removes
  it and its sheets). The object's lines are drawn over it in their kind's colour, its sails as see-through cloth.
- **Saved with the object** (`entry.lines`, `entry.sails`: `objects/objectLines.js`); an object without them is as
  it was. **Placed in a scene**, every copy has them (`public/library/models/imported.json`): its lines on the rope solver and its
  sails cloth on the line simulation in Play, their ends tied to the parts where they were drawn
  (`sim/hangingCloth.js` `addBuiltNets`). A sail that stands for a part of the mesh (`replaces`: the frigate's
  *Fore sails*) hides that part where the cloth hangs and leaves it out of the object's voxels.
- A line's node may carry a **hook** (`{ type: 'free' | 'load', load }`: not tied, or a weight on it; none: tied there)
  and a line a **hang** (`{ slack, length, coil }`), laid by the same shapes as a scene cable's
  (`objects/cableShapes.js` `hangLayout`, `insertAt`): the Scene editor's 🔌 Cable tool and this tool share them.
- Far off they cost little (`objectLines.json` `lod`): past `solveWithin` m a line or sail is not stepped, past
  `stripBeyond` m a line is drawn as a flat strip facing the eye (`render/ropes.js` `drawStrip`), not a tube.

The library's **frigate** (`ships/ships/frigate`) is rigged so (`objects/shipObject.js` `frigateRigging`): every
mast's shrouds, futtock shrouds, backstays and stays and the bowsprit's bobstays and shrouds (133 lines from her
layout, `vehicles/ship/frigateLayout.js`), the fore course, topsail and topgallant as cloth on the fore yards, and
their six sheets.

#### Sculpt this head (FEAT-383)

**🗿 Sculpt this head**: a head preset selected (`anatomy/heads/<id>`, `objects/headPreset.js`) shows
the button at the top of every section's panel; it opens the Rig in sculpt mode on it,
`?mode=rig&sculpt=head&head=<id>` (`objects/panel.js` `sculptLinkOf`; the Rig's Head tab is WP-RIGPANES'). A body or
hand preset gets 🗿 Sculpt this body / hand (`?mode=rig&sculpt=body|hands&preset=<id>`) once `anatomy/bodies/` or
`anatomy/hands/` exist (none yet).

From the **Head** section with no head preset selected, **🗿 Sculpt a person’s head in detail** opens the same
Rig sculpt mode on the 🙂 Head tab (wearing `anatomy/heads/male`): the Head section itself rigs an imported head
piece to speak (morphs, jaw, lids), while a person's head is sculpted in the Rig (`headSculptWay` in objects/panel.js).

### LOD (levels of detail)

`objects/lod.js`, `objects/lodMake.js`: an object keeps simpler mesh files (`lod1.glb`, `lod2.glb`, …) with
`entry.lod = { thresholds, levels }`; each threshold is the screen size in pixels of the object's radius where that
level takes over. The world renderer (`render/statue.js` `applyLod`, `render/lod.js` `pickLevel`) loads a level when
needed and switches by screen size. Collision, shape, hit zones, pieces, rig and physics stay those of the full
model.

Each level keeps its **recipe**: `method` (`LOD_METHODS`: decimate { ratio of the level it is made from }, quad
remesh { faces }, voxel remesh { voxel m }, billboard { planes: crossed cards }, hand-made, an imported file),
`params`, `from` (the level it is made from, 0 the full mesh), `drop` (connected bits smaller than this share of
its size dropped: buttons, straps), `materials` (at most this many, the rest merged into the nearest in colour),
`locked` and `stale`; an older entry reads as decimate at its old ratios (`normalizeLodSpec`). **Generate** makes
two levels by quadric decimation (about 50 % and 20 % of the faces, regions and uv kept; vertex clustering where it
cannot reach the count).

API (`objects/library.js`): `saveLod(store, id, { levels | count, thresholds, remake })`, `remakeLod` after an edit
of the full mesh (unlocked levels made again, locked ones kept and marked stale), `saveLevelMesh` (a level given by
hand), `importLevelFile`, `setLevelRecipe`; `makeLevelMesh` in `lodMake.js`.

In the outliner a **Levels** node lists LOD 0 (full), LOD 1, …: faces, method, screen size, an eye (shown on the
stage) and a lock; picking a level makes it the mesh being edited (its own undo; saved to its file as hand-made,
locked). The LOD tab sets each level's method, parameters, source, dropped bits, materials, lock, screen size,
**Edit it**, **Import a file…**, **+ Level**, **Make again**, and **Preview**. An edit of the full mesh does not
drop the levels: once saved, they are made again a moment later. The library objects' levels are defined in
`objects/exampleLevels.js` (`EXAMPLE_LEVELS`), made and checked by `node scripts/codeObjects.mjs [--check]`.
Library files carry the entry's LOD data and files.

### Import/Export

**⤒ Import…** opens a dialog of its own (objects/panel.js `openImport`: the 3D files, a point cloud, a photo), shut
when the import is done; the panel's section keeps the button and the exports. The **New** dialog is compact (the
overlay's `compact` option: as high as its content, only its place remembered) (FEAT-256).

- **3D files** (glTF / GLB with its .bin and textures, OBJ with its .mtl, FBX, STL, PLY: `models/meshTools.js` with
  three.js's loaders); photogrammetry meshes from Meshroom, RealityCapture or Polycam come in this way, textured.
- **A point cloud** (PLY of points, XYZ / TXT / PTS / CSV, LAS 1.0–1.4 uncompressed; **LAZ is refused**) meshed in a
  worker (`objects/pointCloud.worker.js`, `objects/scan.js`, `objects/pointCloud.js`) with its progress: at most 2 M
  points (every k-th), thinned to one a half cell, normals from neighbours turned to agree (Hoppe), a signed distance
  on a grid of *Detail* cells (32–192) along its longest side, marching cubes, specks under 2 % dropped, decimated
  past 120 000 faces, coloured from the nearest points.
- **A photo** (`objects/photo.js`, nothing uploaded): a **relief panel** or a **closed relief slab** from its depth,
  by **Depth Anything V2 Small** (Apache-2.0) run in the browser by **transformers.js 3.0.2** (Apache-2.0), fetched
  from jsDelivr / Hugging Face on first use, pinned (the model at commit
  `4472b7362082ad9968fee890ca0f1e5aca36b93d`), cached by the browser; where it cannot load, a **luminance relief**
  (bright = near) and the status says why. Or its **silhouette** (the background the border's colour or a click on
  the preview, a tolerance; the biggest piece, holes filled; marching squares, simplified) **extruded** to a
  thickness or **lathed** round its upright axis (each row's half width its radius, smoothed down the rows; the
  photo wrapped so each side shows it as seen from the front, its colours bled past the subject's edge:
  `bleedSubject`). A person in a photo, and 3D generation from images, are in
  [local-3d-generation.md](../local-3d-generation.md) (`objects/generate.js`, `objects/photoPose.js`,
  `objects/humanFit.js`).
- **A full 3D model** from a photo (TRELLIS.2) asks **Then**: *Find what it shows* (a person, an animal or an object:
  Physics › What the picture shows), or *Just the object* (FEAT-495: kept as it came, nothing looked at, sculpted,
  dressed or rigged; Physics › What the picture shows › **🔍 Find what it shows**, *Make it*, *🧍 Rig as a person* and
  the sculpt brushes each on demand).
- **⤒ Open a picture run…** (FEAT-495): a run of `scripts/personFromPicture.mjs` opened to fix it by hand: its
  `step05-regions.glb` (or `edits/edited.glb`) with its `fix.json` and `state.json`. The shell comes in with a piece
  a region (skin, hair, each garment, shoes); paint, split, merge, rename (a piece's name says what it is: "skirt",
  "gown", "heeled sandals"), sculpt and rig it as any object; Physics › **Picture run** says where the run stopped and
  what to fix, holds what it shows, height, sex, age and the garments (kind, cut, length, colour; a gown's or a skirt's
  top, silhouette, slit, train and bodice, a heeled shoe's or a sandal's heel: WP-GOWN2), and **💾 Save for the
  script** writes `edits/edited.glb` (a region a piece) and `edits/edits.json` (with its person rig) into the run's
  folder (the dev server's `/__dev/picture-run`; else downloaded), then `--from <step>` carries on:
  [fixed by hand](../local-3d-generation.md#fixed-by-hand-at-any-step-and-just-the-object-feat-495-wp-gown).
- **Export** the object as **GLB**, **OBJ** (+ .mtl, its photo, its regions' maps) or **STL** (normals split at the
  crease angle in GLB and OBJ; STL's are flat by nature), as downloads; an imported one's original files; the whole
  library as JSON and back (the library bundle: every object and its entry in one file). A rigged object also has
  **⤓ Export rigged .glb**: [objects-rigging.md](objects-rigging.md#the-rigged-glb-export-and-import).

### Place

Into the scene where Edit world's view looks.

## Objects used everywhere

- **Edit world**: *+ Add › From 📦 Objects* (or *Place*, or *+ Place* in the picker) puts it in the scene as an
  `imported` object of its library id (`public/library/models/imported.json` `importedParams`): its name and, when its shape's cells
  are small (under 48 000 characters: `EMBED_MAX`), a **copy of what builds it** (shape, parts, collision, weight:
  `params.def`). Its properties have **📦 Open in Objects**.
- **Saved scenes** keep the id, the name and the copy. Opened where the library does not have it, the copy stands
  in (its voxels shown, no mesh: `render/statue.js`; the outliner says "(its copy)"); without a copy, the magenta and
  black **missing-object cube**, the outliner and properties naming it ("Missing: Strongbox").
- **The Rig, carried**: *Gear & loadout › Props from 📦 Objects* lists what the selected man carries and the
  library's objects (heading, size, materials; a click opens one in the module, **✋ Carry** gives it to him). Each
  carried object (up to 4; `objects/carryProps.js`) has its socket (**right hand, left hand, on the back, on the
  belt**: the hand bone, the chest, the hips), its **grip** (**one hand**; **two hands**: before his chest, each hand
  on its side; **over the shoulder**: on the chest at the right shoulder, the right hand on its front end), an
  offset (m), a turn (°) and a size. Drawn from its library mesh (`objects/carry.js` `carryOn`; on the chest it
  follows his bent back with the kit, `operator/kitFollow.js`), the grip laid over the clip each frame after the pose
  (`carryPose`, a two-bone reach; `operator/rig.js` calls it after the kit). In two hands or over the shoulder his
  long gun is slung on his back first (`slingWeapon`). Saved with the agent (`ai/agents.js` `props`), handed to his
  man in a squad (`public/library/models/squad.json`) and carried in the world by his full figure (`render/enemies.js`).
- **The Rig, worn**: drag an object from that list onto a man on the stage (or **🧥 Wear**): a chooser asks at which
  **attach point** (the one nearest the drop, else the point its `worn:<point>` tag names: `kit/headgear/glasses`
  `worn:eyes`, `kit/jewellery/watch` `worn:wristL`); it goes into his kit's worn objects (`kit.gear.worn`: object,
  point, offset, turn, size; up to 8), on him at once and saved with the agent. The Agent tab's Kit › **Worn
  objects** lists them (the point changed, ✕ off) and adds any library object at a point; Head and face › **Face**
  has *Auto* (his own), *None (bare-faced)*, clear, sun and reading glasses.
- **A figure's piece as a garment**: the **👕** of a piece (or *Save it as a garment*) saves it as its own object
  tagged as a garment (`objects/garmentTag.js`: its kind by its name or place: a hat headwear, a jacket a top, boots
  footwear; the panel's 👕 Garment row changes the kind and the fit), with its levels. Dropped on a man in the Rig the
  chooser says **👕 Wear**, and he wears it fitted to his body ([people-and-ai.md, *Garments of other
  figures*](../people/clothes-and-kit.md#garments-of-other-figures)).
- **The Story**: a choice's condition **An object (📦 Objects) or an item**: `{ object: 'Strongbox', state:
  'present' | 'burning' | 'destroyed' | 'removed' | 'picked up' }` (`story/story.js` `objectState`, fed by
  `story/runner.js`: the placed objects of that name, their voxels, those alight; destroyed when under half are left;
  removed when taken out of the world; and the world's pickups — a key, an extinguisher, a hose reel — by id, type,
  key or label). Its actions (`story/objectActions.js`; on a choice: *Then put an object there*, *…at x, y, z* (or
  *player*), *…turned*, *…its tag*, *Then take objects out*): `{ spawnObject: id or name, at: [x, y, z] | [x, z] |
  'player', rot, tag }` builds it in the running world as Edit world places it (numbered after the scene's own
  objects, so the condition sees it; `render/props.js` draws props that come later), `{ removeObject: id, name or
  tag }` clears its voxels and hides its mesh; events `objectSpawned`, `objectRemoved`, `objectMissing`.
- **The assistant** has tools for the Objects module (`editor/assistantTools.js`: edit operations, the modifier
  stack, material layers …): see [assistant.md](assistant.md).

## Files

- Module: `src/objects/panel.js` (sections, outliner, properties), `src/objects/stage.js`, `src/objects/stageTools.js`,
  `src/editor/editor.js` (`objectsMenu`, `stage`), `src/editor/topBar.js`.
- Mesh and editing: `objects/design.js`, `objects/sculptMesh.js`, `objects/meshEdit.js`, `objects/objectLayers.js`,
  `objects/csg.js` (+ `.worker.js`), `objects/remesh.js` (+ `.worker.js`), `objects/voxelRemesh.js`,
  `objects/quadRemesh.js`, `objects/decimate.js`, `objects/bake.js`, `objects/meshQuery.js`, `objects/weld.js`,
  `objects/mcTables.js`, `objects/modifiers.js`, `objects/modifierPanel.js`, `objects/meshBuild.js`.
- Looks and textures: `objects/looks.js`, `objects/objectLooks.js`, `objects/materialLayers.js` (+ `.worker.js`),
  `objects/coatingPanel.js` and `objects/coatings.js` (the coatings), `objects/edgeDecals.js` and `objects/edgeDecalPanel.js` (edge decals), `objects/layerPanel.js`, `objects/layerTextures.js`, `objects/texturePanel.js`, `objects/uv.js`,
  `objects/textures.js`.
- Parts and physics: `objects/pieces.js`, `objects/partPhysics.js`, `objects/partMaterials.js`, `objects/wind.js`,
  `objects/motionEdit.js`, `objects/splatTool.js`, `objects/objCableTool.js` and `objects/objectLines.js` (🔌 Lines and sails), `objects/forceElements.js` and `objects/forceStage.js` (Push it, forces in the view), `objects/hairGroom.js`, `objects/headFace.js`, `objects/garmentTag.js`.
- Import: `models/meshTools.js`, `objects/scan.js`, `objects/pointCloud.js` (+ `.worker.js`), `objects/photo.js`.
- Library and files: `objects/library.js`, `objects/glb.js`, `objects/lod.js`, `objects/lodMake.js`,
  `objects/exampleLevels.js`, `objects/examples.js`, `objects/fileObjects.js`,
  `objects/scanObjects.js`, `objects/fileCheck.js`, `objects/libraryIds.js`,
  `objects/libraryAliases.js`, `objects/projectLibrary.js`, `objects/creatures.js`, `objects/modelStore.js`,
  `objects/modelLibrary.js`, `public/library/models/imported.json`, `render/fileModels.js`, `render/objectFiles.js`, `render/statue.js`,
  `render/lod.js`, `render/importedModels.js`.
- Carrying and wearing: `objects/carryProps.js`, `objects/carry.js`, `operator/kitFollow.js`.
- Story: `story/story.js`, `story/runner.js`, `story/objectActions.js`.
- Data: `public/library/objects/` (and `index.json`), `public/library/layout.json`.
- Scripts: `scripts/codeObjects.mjs [--check]`, `scripts/libraryLayout.mjs [--dry|--check]`.
- Tests: `test/objects.test.js` (primitives, library operations, picker, every brush, symmetry, mask, split faces,
  undo, region painting, booleans by volume and with the box prefilter, GLB/OBJ/STL round trips, crease splits, sculpt
  layers, point clouds, silhouettes, depth fallback, placing, copies, the missing sign, the Story's condition),
  `test/objectsImport.test.js` (STL, PLY, FBX from `test/fixtures`, made by `test/fixtures/makeObjectFixtures.mjs`;
  point clouds from PLY, XYZ, LAS, LAZ refused; a textured `.glb` made sculptable), `test/objectsPanel.test.js` (with
  `test/fakeDom.js`: sections, the module lifecycle, booleans, autosave, regions, exports, Place, layers, crease, the
  layout at 1280×720 and 1920×1080), `test/materialLayers.test.js`, `test/objectsEditMore.test.js` (edge bevels, knife,
  bridge, edge loops, slot tiling, packed roughness/metalness, ghost sized on one axis), `test/assistantObjects.test.js`,
  `test/topBar.test.js`, `test/kitFollow.test.js`, `test/story.test.js`, `test/coatings.test.js` (a coating's
  layer, saved with the entry, an ivy-coated wall's holds and lane, a boulders coating's stone; FEAT-326: a stroke
  over part of a wall coats only that part, its holds, ivy and boulders there; a stroke on a code-built wall in a
  scene kept with the scene and covering only the stroke), `test/objectForces.test.js` (FEAT-382: the folding
  groups, the throw's buttons, a push by a click and a drag, the force elements; FEAT-383: 🗿 Sculpt this head),
  `test/objCable.test.js` (WP-OBJCABLE: a line tied between two parts, saved and read back, every placed copy's,
  its ends tied in the solver's steps, a sail laced to its yard, old objects unchanged, the frigate rigged).

## Limits

- A placed object is one object: its parts do not come apart as objects of their own, only as its voxels' pieces.
- A box or hull collision is all of the one material most of the model is (voxelised keeps each part's); the shape
  is at most 64 cells along its longest side.
- Placed rigs other than four legs (octopus, pivots) stay still objects in the world; their moves play in the Rig.
- LAZ point clouds are refused (no decompressor); a point cloud is capped at 2 M points.
- The photo's depth model needs the network on first use; without it the luminance relief is a rough stand-in.
- An object's own lines and sails are tied where they were drawn: see [known limitations](../known-limitations.md#the-editors-tools).

## History

- Objects module, views, booleans previewed, material browser, textures and uv: [PLAN3 FZ](../../plans/history/plan3-fo-fz.md#phase-fz--objects-views-the-join-previewed-operations-editing-a-material-browser-textures-and-uv-objectstools).
- Material layers, edge bevels, knife, bridge, the assistant's Objects tools: [PLAN3 GE](../../plans/history/plan3-ga-gq.md#phase-ge--material-layers-and-the-objects-assistant-tools-objectlayers).
- Remesh and LOD by decimation: [PLAN3 GQ](../../plans/history/plan3-ga-gq.md#phase-gq--retopology-and-remeshing-retopo).
- LOD recipes, parts for rigging: [PLAN3 GS](../../plans/history/plan3-gr-hb.md#phase-gs--p0-objects-parts-and-species-p0objects).
- Objects from their files: [PLAN3 GX](../../plans/history/plan3-gr-hb.md#phase-gx--the-vehicles-and-aircraft-from-their-files-filesvehicles), [GY](../../plans/history/plan3-gr-hb.md#phase-gy--the-creatures-from-their-files-filescreatures), [GZ](../../plans/history/plan3-gr-hb.md#phase-gz--buildings-props-trees-and-machines-from-their-files-filesprops), [HN](../../plans/history/plan3-hg-ho.md#phase-hn--the-kit-and-the-code-made-objects-from-their-files-kitfiles).
- The library in folders: [PLAN3 HC](../../plans/history/plan3-hc-hi.md#phase-hc--the-librarys-objects-named-and-in-folders-librarylayout).
- Worn gear: [PLAN3 GU](../../plans/history/plan3-gr-hb.md#phase-gu--worn-gear-as-the-librarys-objects-worngear); garments from a piece: [PLAN3 HD](../../plans/history/plan3-hc-hi.md#phase-hd--a-piece-of-one-figure-worn-by-another-garmenttransfer).
- The look picker: [PLAN3 HL](../../plans/history/plan3-hg-ho.md#phase-hl--the-editors-views-draw-the-textured-looks-the-objects-look-picker-editorlooks); Splat: [PLAN3 GT](../../plans/history/plan3-gr-hb.md#phase-gt--wet-mud-stains-and-sand-on-skin-cloth-and-hair-wettraces).
- Library files (an object as a file): [PLAN3 FW](../../plans/history/plan3-fo-fz.md#phase-fw--library-files-the-rigs-agents-groups-objects-and-story-open-save-import-and-export-as-the-scene-does).
- What is left: the modifiers' [FEAT-229](../../plans/PLAN.md#feat-229), hair [FEAT-212](../../plans/PLAN.md#feat-212), head [FEAT-213](../../plans/PLAN.md#feat-213).
- Physics' groups folding, Push it by a click, forces in the view, 🗿 Sculpt this head: [FEAT-382](../../plans/PLAN.md#feat-382), [FEAT-383](../../plans/PLAN.md#feat-383).
