# The model pipeline

The library's models made smaller and faster to draw in plain JS, with nothing installed ([FEAT-330](../../plans/PLAN.md#feat-330), the [AAA plan](../../plans/history/AAA-plan.md)'s step A8). The decisions behind it: no KTX2 or Basis (no encoder without installs, none vendored); model optimisation done in JS; textures at 1K in the repo, 2K and 4K only where a quality tier needs them, as WebP where the browser decodes it.

| Part | Where |
|---|---|
| The numbers (tolerances, cache size, the rungs' recipe, texture sizes) | `src/files/rules/modelPipeline.json` |
| Reindexing, vertex-cache order, quantisation, the check | `src/objects/meshOpt.js` |
| The simplifier for the lower rungs | `src/objects/decimate.js` (by `objects/lod.js simplifyMesh` and `objects/lodMake.js`) |
| The script over the library | `scripts/optimizeModels.mjs` |
| Reading the files back | `src/objects/glbRead.js readGlbMesh` (the world, the sim's prebuild), `src/models/meshTools.js parseModel` (three.js's GLTFLoader: the editor) |
| Texture rungs by tier | `src/render/pbrScans.js scanRung` |
| The last run's numbers | [model-pipeline-report.json](model-pipeline-report.json) |
| The rungs' baked maps (normal, height + AO + roughness, colour) | `src/objects/lodBake.js`, its numbers `src/files/rules/lodBake.json`; drawn by `src/render/lodDetail.js` (WebGL) and `src/render/tslLodBake.js` (WebGPU) |
| Tests | `test/modelPipeline.test.js`, `test/lodBake.test.js` |

## What the script does

```
node scripts/optimizeModels.mjs                 every object: rungs made where missing, every file optimised, the report written
node scripts/optimizeModels.mjs --dry           what it would do, measured; nothing written
node scripts/optimizeModels.mjs --only a,b      those objects only
node scripts/optimizeModels.mjs --check         exit 1 where a file it can take is not optimised, or a rung is missing
node scripts/optimizeModels.mjs --no-rungs      no detail ladders made
node scripts/optimizeModels.mjs --bake          also each code-made ladder made again with its rungs' maps baked (FEAT-464)
node scripts/optimizeModels.mjs --no-bake       ladders made without their maps
```

For each object of `public/library/objects/`:

1. **Its detail ladder, where it has none.** An object of the engine's own files with at least `rungs.minTriangles` (5000) triangles and no `lod` in its entry gets the library's usual ladder: lod1 decimated to 0.4, lod2 to 0.3 of that (small parts dropped, at most 3 materials), at 80 and 20 (the entry's thresholds). It is made the way the Objects editor makes one (`objects/library.js saveLod` in a store in memory), so the editor can make it again from its recipe. The simplifier is a quadric edge collapse (Garland and Heckbert) that keeps uv seams, region borders and open rims on their lines; where it cannot get near the target (loose bits), vertex clustering.
2. **Each .glb it can take is optimised** (`meshOpt.js optimizeGlb`): the engine's own files (`objects/glb.js writeGlb`: one mesh, a primitive a region, their points shared), unskinned. Imported files of other tools (the CC0 scans, the TRELLIS palm) and the creature figures (`figure.glb`, read by their own reader) are left as they are; so are the human figure's sculpted parts (`creatures/humans/human/sculpt/*.glb`, [baked by scripts/bakeFigureParts.mjs](../people/humans-and-archetypes.md#the-sculpt-baked-to-files)): no entry lists them and their attributes are their own (the sculpt's ids, occlusion, labels and skin depth), so their vertex order (the skin weights, the face rig's vertex runs) and their floats stay exactly the sculpt's.
   - **Quantised** (glTF's `KHR_mesh_quantization`, which three.js's loader reads): positions as 16-bit normalized integers inside the mesh's bounding cube, the cube's centre and half side put on its node as a translation and a uniform scale (uniform, so normals need nothing); normals 8-bit (16 where 8 would turn one by more than 1.5°); uv inside [0, 1] and colours 16-bit. Kept float: positions where a 16-bit step would move a point more than 0.5 mm (an object over ~65 m across), and in a file with a region thinner than 5 mm (a steel door, a sheet roof: the voxel world fills such a sheet as a share of a voxel by its thickness, and a step could move its faces across a voxel's middle); uv or colours out of [0, 1].
   - **Deduplicated**: vertices that are now the same in every attribute merged.
   - **Reindexed**: each primitive's triangles in vertex-cache order (Tipsify, a 16-entry cache), then the vertices in the order they are first used; indices 16-bit where they fit. Every triangle is kept, with its winding.
     - **Except** where the object's drawing takes its main file's triangles in runs (a layout point's `pieces`, each the next `n` triangles of its group: the village's houses and props, the docks' pieces, the dock launch; `models/buildingFile.js buildingDrawing`, `meshOpt.js drawnInRuns`): there the triangles stay in their order (`optimizeGlb(bytes, rules, { keepOrder: true })`, marked `extras.optimized.keepOrder`), else each piece would get other pieces' triangles (a post of a house its whole frame). `--check` names such a file optimised without it. The 28 the first run reordered were restored from before it and optimised again (WP-FIX5).
   - **Checked** before it is written (`meshOpt.js verifyOptimized`): read back by `readGlbMesh`, the same regions with as many triangles, the same triangles (mapped), each point within the step, each normal within 2°, uv and colours within 1e-4. A file that fails is kept as it was.
   - **Marked** (`asset.extras.optimized`), so a second run leaves it and `--check` knows it.
3. **Its entry** gets the files' new sizes and the levels' vertex counts; its `rev` and `savedAt` are kept (it looks the same: no new picture). The library's index lists new rung files.

## Reading them back

`readGlbMesh` turns quantised and strided attributes back into floats and applies the node's dequantising move, so everything that reads the library through it (the world's drawing, `render/fileModels.js`; the sim's prebuild; the worn gear; the tests) gets the same arrays as before, within the step. `parseModel` (three.js's GLTFLoader, the Objects editor and the levels made from a file) bakes the move into the points and turns the attributes to floats again, so the editor sees what it saw. A file the editor saves again is written by `writeGlb` as before (floats); `--check` then names it and the script optimises it again.

A 16-bit point within half a step of a millimetre is read as on it (`readGlbMesh`, WP-FIX5): the engine's own files are mostly made on the millimetre (a wall from 2.15 to 2.25 m), and a face exactly on a voxel's middle moved by the step either way had the voxel world fill walls a voxel thicker (the furnished house: 6627 voxels more, its nightstands pushed off the wall). Such points now come back exactly as they were; a point off the millimetre moves at most one step.

## Detail baked into the lighter rungs

A lighter rung keeps the full mesh's look in maps baked from it ([FEAT-464](../../plans/PLAN.md#feat-464), `objects/lodBake.js`; its numbers in `src/files/rules/lodBake.json`). When this script makes a ladder (`bake.onMake`), or makes one again with `--bake` (`objects/library.js saveLod`'s `bake` option), each made rung gets (the Objects editor's own ladders are not baked: a bake takes 20–40 s an object, and a ladder made again there drops its maps until `--bake` runs again):

- **An atlas** of its own on a second uv (`uv1`, written as glTF's `TEXCOORD_1`; its first uv, the tiled maps' and the looks', is kept): the rung unwrapped 'smart' (`objects/uv.js`), its charts at one scale (`uvScale`: metres a uv unit).
- **Three PNGs beside its .glb** (`lod1.normal.png`, `lod1.orh.png`, `lod1.color.png`), `bake.size` per rung (512 the first, 256 after; a billboard's 256): for each texel a ray from the rung's surface along its normal, from `cageOffset` out to `rayDistance` past it (shares of the object's size), sphere-traced to the full mesh (no cage mesh of its own); else the nearest point.
  - **normal**: the full mesh's normal in the rung's tangent space (three.js's frame without tangents, as `objects/bake.js`);
  - **orh**: R its ambient occlusion (`ao`: rays over the hemisphere), G its roughness (the worn edges' where they are), B its height over the rung (0.5 on it, ±`cageOffset`);
  - **color**: its colour (the region's colour × the vertex colour; its image map where one is decoded, in a browser), A the edge decals' wear (the part's **Edge decals** layers, [materials](materials.md#edge-decals), their strips' atlas baked in: colour, roughness and relief). A billboard's: its card seen head on, A its cover (cut out).
- **Its level's record** (`lod.levels[k].bake`: `{ size, normal, orh, color, uvScale, height, cutout? }`), the files in the entry and the index.

`--bake` makes each code-made ladder again (its recipes and thresholds; a ladder with a locked level, made by hand or imported, is kept as it is) with its maps; `--only a,b --bake` bakes those again even when they have them. It takes about 20–40 s an object. The baked maps are not part of the thumbnail (it is the full mesh's). How the rungs draw them: [materials, detail by rung](materials.md#detail-by-rung).

The scanned PBR sets (`assets/textures/<layer>/`) are 1K in the repo (albedo, normal and height), 512 for the occlusion, roughness and metalness map, as JPEG. `pbrScans.js loadScans(names, { size })` takes the tier's texture size (`render/quality.js` `tex`, the size the material arrays are baked at) and `scanRung` picks each map's file: a larger rung listed in the manifest under the layer's `rungs` (`{ "2048": { "albedo": "albedo-2k.webp" } }`) when the tier asks for at least that size, a WebP one only where the browser decodes it; else the 1K file. No set has a larger rung yet, so every tier reads the 1K files as before.

No image is re-encoded: the repo has no WebP or JPEG encoder in plain JS (the thumbnails are made by a browser). The plan for 2K/4K and WebP: fetch the set again at that size (`scripts/fetch-textures.mjs`), encode it in a browser page (`canvas.toBlob('image/webp')`, as the thumbnails are), write it as `<map>-2k.webp` beside the 1K files and list it in the manifest; only for the tiers that bake at that size (ultra's `tex` is 1024 today: raising it is a separate look decision). The textures inside the library's .glb files are kept as they are.

## The numbers of the first run (2026-12-24)

| | Before | After |
|---|---|---|
| .glb files the pipeline took | 1813 of 1867 | |
| Their size | 286.6 MB | 181.7 MB |
| Triangles | 6 911 839 | 6 911 839 (every one kept) |
| Vertices | 6 948 093 | 6 121 577 |
| Cache misses a triangle (16 entries) | 1.79 | 1.08 |
| Rungs made | | 70 files for 35 objects, 24.5 MB, 1 743 130 triangles |
| The library's folder in all | 337.3 MB | 251.8 MB |

Reading every model of the library from bytes (`readGlbMesh`, node) takes ~0.3 s for all of them, against ~0.1 s for the float files: the decoding costs ~0.1 ms a file, against 80 MB less to fetch. The world draws the same arrays (floats, on the GPU as before).
