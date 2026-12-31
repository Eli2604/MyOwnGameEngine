# The model library: models from real 3D files

Edit world's overlay for 3D files: import glTF / GLB, OBJ, FBX, STL or PLY models, set them up in the **object
editor** (size, up axis, pivot, collision, each part's sim material, weight) and place them in the world, where they
burn, melt and break as voxels under their mesh. The same objects are made, sculpted, scanned and exported in the
[📦 Objects module](objects-editor.md) (**📦 Objects…** and a card's **📦** open it there). Part of the [editor
documentation](../editor-and-tools.md).

## The library overlay

Edit world › **+ Add › 📦 Model library (3D files)…** (`editor/modelLibraryUi.js`): a grid of pictures of your
imported models and of the project's own (every model in `models/index.js`, drawn as its voxels the first time it is
shown and kept). Search by name, tag or a part's material; filter by source (imported, project models). **Place**
puts one in the world: click where it goes, as with the palette. An imported model is a scene object of type
`imported`, its params the library id (and a scale).

**Import**: drop files on the library, or **⤒ Import 3D files…**: a `.glb`; a `.gltf` with its `.bin` and textures;
an `.obj` with its `.mtl` (and textures); an `.fbx`, `.stl` or `.ply` (a PLY of points only is a point cloud: 📦
Objects meshes it), picked or dropped together. They are read with three.js's loaders (`models/meshTools.js`
`parseModel`: the files the model names are found among those given) and the original files kept in the browser's
IndexedDB (`objects/modelStore.js`; localStorage is too small). A picture (256 × 192, the whole model framed: `editor/objectThumb.js`) is rendered by the editor's one
stage (`render/stage.js`: its studio light, the world's exposure and grade), queued one a frame, and kept with the
entry ([the library objects' pictures](projects-and-files.md#the-library-objects-pictures)). A model taller than 30 m is taken to be in centimetres. A rigged `.glb` written by this engine is read back
with its rig ([objects-rigging.md](objects-rigging.md#the-rigged-glb-export-and-import)).

**Export library** writes the whole library as one JSON file (`fireSim.modelLibrary`, version 1): the entries with
their original files inside as base64; **Import library…** reads one back (an entry of the same id is replaced).
### Online sources

The **Online sources** pane under the grid (FEAT-336, `editor/onlineSourcesUi.js`) searches the free asset
sites and imports a pick. Each source's licence, API and terms: [free asset sources](../free-asset-sources.md).

- **The controls:** a source (Poly Haven, ambientCG, Sketchfab, BlendKit, Blend Swap, Fab, CGTrader, Mixamo, Agora, Kenney, Quaternius, FreePBR),
  a type (models, textures, HDRIs: what the source has), a search box, and **all licences**. Unticked, only what
  may be imported is asked for; ticked, the rest is shown too, greyed out with the reason. Then a grid of results
  with their pictures, licences (green: importable; red: not) and authors, a link to each one's page, and
  **Import**.
- **The licence gate:** only CC0 is imported (`src/files/rules/assetSources.json` `allowedLicences`). The
  repo is redistributed and has no credits screen.
- **What the sources ask:** Sketchfab's results show their author and licence, and the pane says "Models
  provided by Sketchfab"; Poly Haven's says "Powered by Poly Haven".
- **Keys:** Sketchfab (for downloads), BlendKit (optional) and Blend Swap (for everything) need the user's own key
  or token. It is pasted into the field the source shows and kept in this browser's localStorage only. It is
  sent only to that source, through the dev server's proxy (`scripts/assetProxy.mjs`).
- **A model** is fetched through the proxy and made one GLB: a glTF is packed with its .bin and maps; an FBX or
  OBJ is read by three's loaders and written by GLTFExporter; a .blend goes through Blender if the dev server was
  started with `BLENDER=<path>`, else it is refused with that message.
  - It goes into this browser's library at once, so it can be placed.
  - The dev server writes it into the repo: `public/library/objects/<category>/<source>-<id>/`. The category is
    the small field on the card, default `imported`. The folder gets `object.glb`, `LICENSE.txt`, and
    `entry.json` with `design`: the source, id, URL, author, licence and date.
  - `assets/CREDITS.md` is written again, and `scripts/optimizeModels.mjs --only <id>` runs when the branch has it.
- **A texture** (Poly Haven, ambientCG) is packed as the material library's sets are (`albedo.jpg`, `nh.jpg`,
  `arm.jpg`, its mean colour) into `assets/textures/imported/<source>-<id>/`. With a layer name in the card's
  field (rock, brick…), it replaces that layer of the material library and is used at the next bake.
- **An HDRI** goes to `assets/hdri/`, listed in its manifest.
- **A pack zip** (Kenney, Quaternius; downloaded by the user in their browser) is dropped on the library, or opened
  with the source chosen. Its models are listed with checkboxes, one per name in the best format (GLB, glTF,
  FBX, OBJ) with the files it needs, and the chosen ones are imported as above with the licence CC0 and the
  pack's name.
- **FreePBR** is a link only: its terms (non-commercial, no redistribution) do not fit the repo.
- **Fab, CGTrader, Mixamo and the Agora community** (FEAT-369) come in **local-only** (the user's decision,
  2026-12-25: their licences forbid redistributing the files). Fab is searched (models, textures, animations);
  its **↗ Open + import** opens the listing and fills the import form. The other three show **↗ Open …** and
  how to get the file. The form under the bar asks the name, author, page URL and licence (the source's: Royalty
  Free or Editorial, Mixamo, Agora, CC-BY or Standard), says what it will be (🔒 local-only, or refused with why:
  Editorial is news use only), and **⤒ Pick or drop the file** takes the GLB/glTF, FBX, OBJ or zip downloaded on the
  site (FBX and OBJ made a GLB; a zip's models each). The model goes into this browser's library with a 🔒
  local-only badge and tag, and with `npm run dev` into the git-ignored `local-assets/<source>-<id>/` with its
  `LICENSE.txt`. It is left out of **Export library**, of Save to the project and of every build. A Mixamo or
  Agora animation becomes a clip in the Rig instead ([the animation editor](animation-editor.md#a-bvh-or-fbx-file-rigbvhimportjs-rigskeletonmotionjs)).
  See [free asset sources](../free-asset-sources.md#fab).
- **Writing into the repo** needs `npm run dev`, or `npm run serve -- --dev-save`. Otherwise the pane says so,
  and models go into the browser's library only.

## The object editor

Opens on a new import, from the library's **Edit**, or from a placed model's **✎ Edit the model (object editor)**.
Its preview is a view of the editor's one stage.

- a 3D preview to orbit, on a grid of 10 cm (1 m under a big model), its size, triangles and cells;
- **scale**, or its **real height** in metres (the scale follows); the file's **up axis** (y, z, x or their
  negatives: many programs make models z up) and **quarter turns** about x, y and z; its **pivot**: its base's
  centre, or the file's origin;
- **collision**: what holds it in the world, shown over the model (the model see-through): a **box**, its **convex
  hull**, or **voxelised** from the mesh at a voxel size you choose (at most 64 cells along its longest side): its
  surface and what it closes in, each cell the part it came from;
- each **part** (a mesh, or a material of one) and its sim **material** (wood, oak, pine, plastic, rubber,
  upholstery, fabric, cotton, polyester, paper, wax, steel, aluminium, copper, brass, glass, ceramic, stone,
  sandstone, concrete, brick, plaster): what burns, chars, melts, shatters or conducts. Guessed from the parts' and
  their materials' names (glass, steel, chrome, wood, oak, cushion, tyre…; a file's oak or pine is cut wood, the
  sim's oak and pine are living trees), then a metallic finish (steel), a see-through one (glass), then the colour
  (brown: wood; near black: rubber; grey: stone; bright: plastic). Pointing at a part's row lights it up;
- its **weight** (kg, optional: else its parts are solid of their materials), its **name** and **tags**. **Save to
  library**, or **Save and place in the world**.

## In the world

`public/library/models/imported.json`: the object is hidden voxels of its parts' materials over its shape, its mesh drawn over them by
`render/statue.js` as a scanned object is (`public/library/models/scannedProp.json`): it burns, chars, glows, melts, breaks and flies
apart with its voxels, piece by piece. Voxelised, each part keeps its own material (a stool's wooden seat burns, its
steel leg does not); a part thinner than the world's voxels still fills the voxel it is in. A box or a hull is of the
material most of it is. A weight spreads over its voxels as their density. **Burning at start** lights it at its
lowest cell of a part that burns. The library's entries are made known to the world when the page opens
(`objects/modelLibrary.js` `registerEntries`); a scene with imported objects is built again when they come in, or when
one changes in the object editor. A file's own metals are drawn at most 0.4 metallic (`models/meshTools.js`: without
an environment to reflect, a full metal would draw black).

**Saved with the scene** by library id (and, for 📦 Objects, a copy of its shape: see
[objects-editor.md](objects-editor.md#objects-used-everywhere)). Opened where that model is not in the library
(another browser, an entry deleted), a magenta and black **missing-model cube** stands in its place, the outliner and
its properties saying so; import the model or the library file and it is back.

## The entry

`objects/modelLibrary.js`: id, name, tags, source, its files' names and the one read, its transform (scale or height,
up, quarter turns, pivot), collision (mode, cell), parts (name, colour, material), weight, picture, and its
**shape**, made from the mesh in its own frame (y up, metres, the pivot at the origin): its bounds, the cells (each a
part's number + 1, run-length coded, base64) and the convex hull as planes. `public/library/models/imported.json` builds the object
from that shape without the mesh, so scenes with imported models build in node too. 📦 Objects adds its own fields
(design, regions, pieces, lod, rig, motion …).

## Files

`src/editor/modelLibraryUi.js` (overlay and object editor), `src/objects/modelStore.js` (IndexedDB),
`src/objects/modelLibrary.js` (entries, `searchLibrary`, `PART_MATERIALS`, `COLLISION_MODES`, `UP_AXES`,
`registerEntries`), `src/models/meshTools.js` (`parseModel`, `computeShape`, `voxelizeTriangles`),
`src/models/importedObject.js` (`public/library/models/imported.json`), `public/library/models/scannedProp.json`, `src/render/statue.js`, `src/render/stage.js`.
Tests: `test/assetSources.test.js` (the online sources: adapters, gate, proxy, zip, import; no network) and `test/modelImport.test.js` (reads the fixtures in `test/fixtures`: `chair.glb`, `post.obj` and `post.mtl`, made by
`test/fixtures/makeModelFixtures.mjs`).

## Limits

- Online sources: CC0 only; Blend Swap's answers and Sketchfab's download with an API token are not checked
  against a real account yet ([free asset sources](../free-asset-sources.md)).
- A box or a hull collision is all of the one material most of the model is (voxelised keeps each part's).
- A model is one object: its parts do not come apart as objects of their own, only as its voxels' pieces.
- Its shape is at most 64 cells along its longest side.
- An OBJ's textures (`.mtl` maps) load after its picture is rendered.

## History

- [PLAN2 phase L — models from real 3D files](../../plans/history/PLAN2.md#phase-l--models-from-real-3d-files).
- The 📦 Objects module that grew from it: see [objects-editor.md](objects-editor.md#history).
