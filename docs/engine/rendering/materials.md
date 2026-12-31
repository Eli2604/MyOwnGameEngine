# One material library (PLAN3 EI)

Every lit surface made by hand (props, vehicles, buildings, ships, weapons, furniture) takes its material from
render/materials.js by what it is made of. The same stuff then looks the same everywhere, takes the rain, dirt and wear
the same way, and costs one material per set of options rather than one per mesh. PLAN3
[EI](../../plans/history/plan3-ea-en.md#phase-ei--one-material-library); the audit's §10 ([engine-audit.md](../engine-audit.md)). The
voxel world's surface has its own library, render/pbr.js ([world-surface.md](world-surface.md#the-material-library-renderpbrjs-renderpbrbakejs)),
whose layers this one samples.

```js
import { mat, matUnique } from './render/materials.js';
mat('wood');                                          // shared and cached: every caller with the same options gets this one
mat('paint', { color: 0x2b4a6b, wear: 0.4 });         // painted steel, chipped down to the metal
mat('glass', { opacity: 0.3, side: THREE.DoubleSide });
mat('ceramic', { emissive: 0xfff2d0, emissiveIntensity: 2 });   // a lamp's lens
matUnique('paint', { color });                        // one of its own, for a material changed later (same program)
```

## The kinds

`MATERIAL_KINDS`: wood, woodDark, woodPale, varnish; steel, iron, gunmetal, rust, brass, bronze, copper, gold, silver,
pewter, aluminium, chrome; stone, rock, brick, concrete, plaster, terracotta; ceramic, glass; plastic, plasticMatte,
rubber, paint, carPaint (clearcoat), screen; fabric, canvas, leather, rope, straw, paper; bone, organic, foliage, soot.
Skin is the figures' own. Each kind has a base colour, roughness and metalness in physical ranges (a test checks them),
the PBR library layer that textures it (render/pbr.js), how porous it is (darker when wet), and what wear shows (paint
shows bare steel, wood paler wood, leather paler leather).

## Options

- `color` (clamped to the physical range: a dielectric between charcoal 0.03 and fresh snow 0.92 sRGB, a metal no darker
  than about 0.45, because a metal's colour is its reflectance; dark gun steel is `gunmetal`, a coat at 0.6 metalness),
  `rough`, `metal`;
- `wet` (wet of its own), `rain` (how much the scene's rain reaches it; 0 under cover), `settle` (how much of the
  scene's settled cover it takes: [settled-cover.md](settled-cover.md); default 1, 0 for glass, a mirror, a screen and
  what glows);
- `dirt`, `wear`, `vary`, `emissive`, `emissiveIntensity`, `maps` (false: never textured), `scale`;
- any other MeshStandardMaterial field (`side`, `transparent`, `opacity`, `map`, `vertexColors`, `polygonOffset`, …) is
  passed on and is part of the cache key.

## Shared, so never changed

A `mat()` material is drawn by every caller with the same options. Use `matUnique` for one whose colour, emissive,
opacity or map changes later, or that gets a patch of its own (a car charring, lamps switching on, a sign's canvas, rain
beads on a windscreen). A shared material's `dispose()` does nothing; `releaseMaterials()` frees them all. Its `clone()`
is a `matUnique`, which keeps the patch (three's clone drops it). render/cars.js swaps in a car's own copy of a shared
material only when that car chars or lights its lamps.

## One shader patch

`'mat'`, through `patchShader` ([renderer-core.md](renderer-core.md#shader-patches-chained-rendershaderpatchjs)): the
colour and roughness wander over the surface in the object's own metres (a flat colour reads as plastic); wear chips
through to what is under; dirt collects in blotches and on what faces sideways and down; wetness is the material's own
plus the scene's rain on what faces up and out, streaked (rougher surfaces go glossy, porous ones darker). All of it is
in uniforms (`uMatA`, `uMatB` and `uMatUnder` per material, `uMatWx` shared), so the plain kinds share one program (a
test checks it); the textured, transparent and clearcoat variants have one each. The settled cover's mask is in the same
patch (`SETTLE_UNIFORMS`).

- **The rain** (`setMaterialWeather`, render/view.js each frame): the scene's wetness follows the rain (6 mm/h and more
  soaks it) in about half a minute and dries over minutes. It is zero indoors (`world.indoor`) and below 0.5 °C.
- **Textured kinds** take the PBR library's layer, tinted to the asked colour and roughness, in render/pbr.js's
  `'scaled'` space: the object's own frame in its metres, so a box scaled into a plank shows the grain at its real size,
  and the pattern moves with a moving object.

## Tiers

render/quality.js `materials`, one row of the table: `maps` 2 on ultra and high (every kind with a layer is textured:
steel, cloth, leather, rope, varnish too), 1 on medium and low (the large surfaces: wood, stone, brick, concrete,
plaster, iron, rust), 0 on lowest; `detail` (the wandering colour, dirt and wear) on from medium up. The texture size is
the PBR library's `tex`. Maps are chosen when a material is made (a scene's build); detail switches at once.

`materialStats()`: `{ made, shared, hits, unique, cached, kinds }`.

## Edge decals

FEAT-366 (AAA). Code: `src/objects/edgeDecals.js` (the strips, the seams, the atlas: pure JS), `src/render/edgeDecals.js`
(drawn), `src/objects/edgeDecalPanel.js` (the Objects' fields); numbers: `src/files/rules/edgeDecals.json`; test:
`test/edgeDecals.test.js`.

Thin strips laid along a mesh's sharp edges and along the seams where two placed pieces meet, drawing a decal atlas
over the surface: hard edges look worn and bevelled and modular pieces' joints are hidden, without more geometry.

- **The strips** (`edgeStrips`): every edge between two faces turning more than the rule's angle (35°) is convex or
  concave (`meshEdges`: vertices at one point as one). A strip is six vertices: each face's rim (the strip's width in
  from the edge, never more than 45 % of the face's own width there) and the edge's line, all lifted a hair (1.5 mm)
  off the surface (the rims along their face's normal, the line along the faces' bisector), four triangles facing out.
  uv: u along the edge in metres over the pattern's length (`tile`, 0.6 m), started at a seeded place; v across the
  atlas cell (one rim, the edge at its middle, the other rim). An edge longer than `maxSeg` (1.2 m) is cut in pieces,
  each its own cell.
- **The rule** (`selectEdges`): sharper than its angle, convex and/or concave, a density (the share kept, seeded by the
  edge's place: the same edges each time), no shorter than `minLength`. Concave edges are **grime**; convex ones
  **chipped paint**, a **bevel highlight** or **dents** by the rule's mix (seeded). The brush's dabs over it: a + dab
  gives the edges within its radius a strip, a − dab takes theirs away, in order.
- **The atlas** (`edgeAtlas`): made by script from the file's numbers, no image painted by hand: 256 px along the
  edge (tiling), one 64 px cell a kind (chips, bevel, grime, dents, seam) with a padding against bleeding. Per texel
  its colour and alpha (value noise tiling along the edge: ragged flakes off the edge with the bare under-colour at
  their core; a soft rounded highlight; a ragged dark line; round dents; a thin joint line), a height whose slopes make
  the normal map, roughness and metalness packed as glTF's.
- **Drawn** (`render/edgeDecals.js`): an object's strips **merged into one mesh** (`EdgeDecals`), the library's paint
  material (`matUnique('paint')`, no rain or cover of its own) with the atlas's maps, blended over the surface (no depth
  write, a polygon offset towards the eye), each vertex's colour the layer's tint and opacity. **Near only**: three's
  renderer updates it as a level of detail (`isLOD`): shown while the eye is within the tier's `far` of its nearest
  point, and the material fades the last part of that distance away (the patch `edgeDecals:fade`). Tiers
  (`TIER_SECTIONS.edgeDecals`): ultra 45 m, high 30 m, medium 15 m, off on low and lowest.
- **Where**: an object's region with an **Edge decals** layer ([the Objects editor](../editor/objects-editor.md#edge-decals));
  in the world each library object's mesh whose material is that part's (render/importedModels.js; the full mesh, not
  an LOD level: the lighter levels have the wear baked into their maps, [detail by rung](#detail-by-rung)); the **seams** of the buildings' trim ([trim and windows](../world/models.md#trim-and-windows)).
- **Seams** (`seamStrips`): pieces in one frame; an edge of one lying on the other's surface (within 4 mm). End to end
  (a face of each in one plane: two wall pieces, a jamb under the frame's head, a frame against the opening's reveal) a
  flat strip across the joint; one standing on the other's face (a frame on the wall) a strip folded into the corner,
  half up its side, half on the wall. The far side must lie on the other piece, so nothing is laid over an opening;
  pieces of one group (`group`) have none between them. `boxPiece` makes a box a piece. Each piece's triangles are
  sorted by facing first and an edge outside the other's box is not tried, so pieces cut into many quads (the modular
  kit's) cost little.
- **Buried edges**: an edge one of whose faces lies back to back against another face of the same mesh (a wall of
  several boxes whose faces are cut at other steps: the kit's window piece) gets no strip by the rule (`buried` in
  `meshEdges`); the brush can still give it one.
- **The library's own** (WP-EDGEKIT): the crates, barrels and the modular kit's pieces carry an edge-decal layer in
  their entries. Which part gets which look is in the file's `library` (`objects`: an id's parts by the start of their
  name; `looks`: the layer's name, tint, opacity and rule): worn wood on the crates' boards, the village crate's battens,
  the village barrel's heads and the window's frame; chipped paint on the steel drum; worn iron on the village barrel's
  hoops; scuffed edges on the health crate; chipped stone on every stone part of the kit. `node
  tools/authoring/addEdgeDecals.mjs [id …]` writes them (the parts' earlier edge-decal layers replaced, their rev
  raised so their pictures are baked again); tools/authoring/makeModularKit.mjs puts them on the kit it makes.
  `libraryEdgeLook(id, part)` reads the file. Left out: the scanned barrel (its texture has its own wear) and voxel
  parts (every voxel's step would be an edge).
- **A scene's kit seams** (`render/kitSeams.js`, WP-EDGEKIT): each placed piece tagged `modular` (the kit,
  [the modular kit](../world/modular-kit.md)) tells `KitSeams` when its full mesh is in (render/statue.js `onBuilt`;
  render/props.js keeps one `KitSeams` a place, beside its props). The file's `kitSeams.delay` (250 ms) after the last
  one, every piece's mesh is taken in the props' frame (see-through parts left out) and `seamStrips` lays the joints:
  two walls end to end a flat strip across the joint (the plinths' too), a trim on a wall's top or a wall standing on a
  floor tile one folded into the corner. The strips are cut into squares of `kitSeams.cell` (8 m, `splitStrips`), each
  its own `EdgeDecals`, drawn near only by the tier; tinted `kitSeams.color` at `kitSeams.opacity`.

Limits: in the world, a part's strips are its own mesh's edges (a glb's region is its own primitive: the edges where two
regions meet have no strip); seams are found between box-like pieces, not across a whole scene's objects (only the
kit's pieces); the trim's seams are one mesh for the world, faded by distance, not cut. A wall run into a corner column
(its end inside the column) meets it along no edge of either, so no seam is laid there. A kit piece blown apart keeps
its seams and its edge strips until the scene is built again. Library objects drawn from their files by
render/objectFiles.js (the ground props' crate, the vehicles) have no edge decals: only the library objects placed in a
scene (render/importedModels.js, render/statue.js) and the Objects stage do.
## Detail by rung

A library object's lighter rungs (its ladder's lod1, lod2 …) draw the maps baked from its full mesh ([the model pipeline](model-pipeline.md#detail-baked-into-the-lighter-rungs), FEAT-464) by a patch on a clone of the rung's own material, `lodBake` (`render/lodDetail.js`; WebGPU: `render/tslLodBake.js`, `gpuPath.json`'s `tsl:lodbake`). The look is by the rung's place in the ladder (`lodBake.json look.rungs`), not by a Graphics switch:

| Rung | What it draws |
|---|---|
| The first lighter rung (nearest) | parallax occlusion over the baked height (`look.rungs[0].steps` at most; fewer as the atlas's texel shrinks on the screen, `look.pom.fade`, none past it), the baked normal, AO and the worn edges' colour and roughness |
| Mid rungs | the baked normal map, AO and the worn edges |
| The last rung, a billboard | the baked colour and normal (a billboard's cut out by its cover) |

The full mesh draws as before (its edge decals as strips, near only). Live decals (blood, bullet marks, the city's marks) are their own meshes, over whatever rung is drawn. Drawn where the library's objects are: placed in a scene (`render/importedModels.js`) and drawn from their files (`render/objectFiles.js`: a rung's material a clone per rung, shared by its copies).

**Walls by distance**: the walls' brick and ashlar (`pbr.js`, the city's and village's walls, `lodBake.json walls.layers`) are marched on their side projection too, `walls.steps` up close fading to none between `walls.near` and `walls.far` (`groundBlend.js wallPomFade`): layered brick near, a flat wall with its bricks drawn mid, a brick wall far. The crypt's procedural stone (`render/patterns.js`) fades its parallax between `patterns.near` and `patterns.far`. The stage: `?scenario=lodBake` (a brick wall, a building and the worn crate at 4, 18 and 60 m).

A placed copy's vertex paint (FEAT-367) is a second patch, `vpaint`, on that copy's own material (render/vertexPaintShader.js):
four layers from the material layers' presets blended by the mesh's `aPaint` weights over whatever the material draws.
See [the modular kit and vertex paint](../world/modular-kit.md#vertex-paint).

## What is not in the library

On purpose: the creatures' coats and bodies (animals, dragon, apes, spider, dogs, the sea's life, the kraken), the
figures' skin and hair, water, snow, ice and the world's surface (their own shaders), the effects that fade per frame,
the editor's stages and panels. About 119 hand-made `MeshStandardMaterial`/`MeshPhysicalMaterial` literals are left in
src/; a test keeps the count under its budget.

## Costs and limits

- The lit materials in a scene drop by up to half (the feast: no material per carried dish, cup and cloth); frame times
  are unchanged within noise (PLAN3 EI has the table).
- The program count does not drop yet: a library material and a hand-made one alike are two programs (the library's
  patch is part of the key), so it falls only once the remaining literals move too.
- The patch costs GPU time per pixel on busy scenes (the feast's tables and cloth): `detail` off (low) is the knob to
  turn on a slower machine.
