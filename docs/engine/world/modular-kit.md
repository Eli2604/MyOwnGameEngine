# The modular kit and vertex paint

[FEAT-367](../../plans/PLAN.md#feat-367) stage 1 (WP-MODKIT1). The AAA way of building streets from a few pieces:

- the pieces of a **modular kit** share one tiling texture set;
- each placed copy is made different by **colour painted on its vertices**, which blends in moss, dirt, damp, soot
  and damage over the base.

Part of [the world](README.md). The brush is in Edit world ([the editor](../editor/editor.md)). The looks come from the
material layers of [📦 Objects](../editor/objects-editor.md#materials).

## The kit

Five library objects, written by `tools/authoring/makeModularKit.mjs` (then `node scripts/optimizeModels.mjs --only
<ids>`). Their numbers are in `src/files/rules/vertexPaint.json` `kit`.

| Id | What it is |
|---|---|
| `buildings/modular/stone-wall` | 2 m long, 3 m high, 30 cm thick, a plinth band at its foot |
| `buildings/modular/stone-corner` | a 42 cm square column, 3 m high, for the grid point where two walls meet |
| `buildings/modular/stone-trim` | a string course or cornice, 2 m long, standing 8 cm out from the wall each side |
| `buildings/modular/stone-window` | the wall with a 90 cm opening, a stone sill standing out, an oak frame with a mullion, a pane |
| `buildings/modular/stone-floor` | a 2 × 2 m floor tile, 20 cm thick |

- **One tiling look.** Every stone part has the material browser's *Ashlar stone*: the PBR library's `stoneAshlar`,
  the CC0 scan in `assets/textures/stoneAshlar`. It is tiled in the object's own metres (render/pbr.js `'scaled'`),
  so walls set side by side carry on from each other. The frame is *Oak planks* and the pane *Glass*. No new material.
- **Faces cut small.** Each face is cut into quads of at most 25 cm (`kit.step`), so the paint has vertices to sit
  on.
- **On a grid.** The pieces are tagged `modular`. Moved with the gizmo in Edit world, such a piece snaps to 1 m
  (`kit.snap`) and quarter turns (`kit.turn`): `objects/vertexPaint.js` `kitSnapOf`, `snapRecord`, used by
  editor/editor.js `placeGizmo` and `applyGizmo`. The snap holds for a top-level object only, not one inside
  another. Other objects are placed freely, as before.

## Vertex paint

A copy's paint is kept with the scene's copy of the object (the node's `vpaint`). It is never written to the library's
shared mesh, so two copies of one wall look different.

```js
node.vpaint = { rules: true, seed: 1234, layers: ['moss', 'dirt', 'damp', 'damage'], strokes: [[x, y, z, r, s, ch, op], …] }
```

- **Four layers** (RGBA): moss, dirt, damp and soot by default (`channels`). A copy may swap one for damage
  (`layers`).
- **Each look is a material layers preset with what differs** (`looks`):
  - moss is the moss preset;
  - dirt is the dirt preset (multiply);
  - damp is the dirt preset, a lighter multiply and glossy;
  - soot is the dust preset, near black;
  - damage is the custom preset, pale fresh stone.

  Each has a noise size, a contrast and a soft edge.
- **Strokes** are kept in the library object's own frame, so they outlive a scale and a level of detail. op 0 paints
  (a negative strength erases), op 1 softens, op 2 fills a channel; a fill drops that channel's earlier strokes. At most
  `brush.maxStrokes`.
- **The weights** are made where the mesh is drawn (render/statue.js `build` → render/vertexPaintShader.js
  `paintMeshes`, at each level of detail) and become each mesh's `aPaint` attribute (4 bytes a vertex). See-through
  materials (the pane) are left out.
- **Drawn** by the material's `vpaint` patch on WebGL. Each layer's cover is its weight with its edge moved by a noise
  height in the object's frame (`layerCover`): painted full is full, unpainted is bare, and in between the noise breaks
  the edge up. Its colour has a grain between two colours. Its roughness and metalness come with it. **On WebGPU** the
  same uniforms are read by render/tslVertexPaint.js, laid over whichever port draws the base (`tsl:mat`, `tsl:pbr`,
  or its own `tsl:vpaint`; [the WebGPU path](../rendering/renderer-core.md#the-webgpu-path)).

### The rules (✦ By rules)

`objects/vertexPaint.js` `vertexWeights`, the numbers in `rules`:

- **damp** rises low on faces turned sideways, up to `damp.height` (± its jitter, its top edge broken by noise);
- **moss** grows on faces turned up, on the shaded side (turned away from `moss.sunFrom`, the south, +z; the copy's
  turn is taken into account) and under overhangs;
- **soot and grime** gather under overhangs and on faces turned down. An overhang is the object's own triangles over
  the point (`overhangs`: a trim, a sill) and the world's voxels over it (another piece's eaves: `voxelsAbove` in
  render/vertexPaintShader.js);
- **dirt** splashes near the ground and lies on low faces turned up;
- **damage** is not set by rule: it is painted.

**Seeded.** A copy's own seed, or else one made from where it stands, jitters every height and amount and moves the
noise. So a street of the same piece looks different, and a copy left where it is keeps its look.

### The brush in Edit world

To open it: right-click a placed library object in the outliner and pick **🎨 Vertex paint…**, or use the button in
its properties (editor/vertexPaintBrush.js, modelled on the coating brush). A bar over the view has:

- the four channels; a list that swaps the picked channel for another kind;
- **🖌 Paint**, **⌫ Erase** (Ctrl while painting does the same), **≈ Soften**;
- **▣ Fill** and **□ Clear** for the picked channel;
- **Size** and **Strength**;
- **✦ By rules**, and **🎲** for another seed;
- **✦ Every copy**: the rules on every copy of this object in the scene, each by where it stands;
- **✓ Done**.

Each stroke is one undo step, and the scene is built again.

## Stage 2: relief, height blend, occlusion, pieces

[FEAT-367](../../plans/PLAN.md#feat-367) stage 2's first part (WP-MODKIT2). The numbers are in
`src/files/rules/vertexPaint.json`: each look's `relief`, `reliefGrain` and `heightBlend`, and `rules.occlusion` with
each rule's `occlusion`.

- **Relief.** Each layer has a height where it covers: `relief` (m) plus its grain's bumps (`reliefGrain`, by its grain
  noise). Moss stands about 4 mm proud with a bumpy top; damage is chipped about 12 mm in; dirt barely; damp and soot
  none. The heights are laid over each other by each layer's cover (`reliefHeight` in objects/vertexPaint.js is the
  formula). The slope of that height on the screen bends the normal:
  - on WebGL, `vpBump` (three's perturbNormalArb), after all four layers and outside any branch, because it uses
    derivatives;
  - on WebGPU, tslSkin.js `bumpNormal` on the port's own normal (the PBR port's), else `surfaceNormalView()`, never
    `normalView`. A material with a normal map of its own and no PBR port (three draws its map) keeps the map and has no
    relief there.

  Only the normal changes: no parallax, and the shadows don't see the relief.
- **The base's own height in the blend.** Each layer's edge is moved by the base texture's height too: the PBR set's
  `pbr.h` (0..1) on WebGL, the PBR port's `s.h` on WebGPU, and ½ (no shift) on a material without one. The shift is
  set by `heightBlend`, as `layerCover(w, h, contrast, soft, bh, heightBlend)` does in JS:
  - negative values reach the low parts first: moss, dirt and damp creep along the ashlar's mortar joints and pits;
  - a positive value reaches the high parts first: damage chips the stones' arrises.

  As before, a weight of 0 stays bare and 1 stays full.
- **The shade baked.** The rules' shade now includes a baked occlusion (`occlusion` in objects/vertexPaint.js). From
  each vertex, lifted off its face, `rays` cosine-spread rays go out over its hemisphere up to `reach`. They test:
  - the object's own triangles, bucketed in a grid;
  - the world's voxels round the copy (`voxelsAlong` in render/vertexPaintShader.js): the ground, the next piece, but
    never the copy's own voxels.

  A hit at t blocks `1 − falloff × t / reach`, and the mean over the rays is how shut in the vertex is. Vertices with
  the same place and normal are worked out once. Moss, soot and dirt each take their `occlusion` share of it, so the
  inside angle where a wall meets a corner or a floor gathers more than the open face.
- **Broken-off pieces keep their paint.** render/statue.js keeps each mesh's weights and its vertices' own positions.
  A piece (`piece`) copies them to its `aPaint` and `aVpO` attributes. Its material shares the whole's uniforms
  (`withVertexPaint(m, null, { uniforms, piece: true })`). Its noise reads `aVpO`, so the moss's edge and the chips
  are where they were on the wall. The piece patch's text is its own function (`vpPatchPiece`), so it never shares a
  program with the whole (render/shaderPatch.js keys a program by its patches' sources).

## Edge decals and seams

[FEAT-366](../../plans/PLAN.md#feat-366) (WP-EDGEKIT). Every stone part of the kit carries an edge-decal layer
(*Chipped stone*: chips, a bevel's highlight and dents on the arrises, grime in the inside corners), the window's frame
*Worn edges (wood)*; the numbers are in `src/files/rules/edgeDecals.json` `library`, and makeModularKit.mjs puts them
on the pieces it writes. In a scene, the joints where placed pieces meet get a seam strip (render/kitSeams.js): two
walls end to end, a trim on a wall's top, a wall on a floor tile. See
[edge decals](../rendering/materials.md#edge-decals). A wall run into a corner column gets no seam there.

## Files

- `src/objects/vertexPaint.js`: the data, the rules, the strokes, the kit's grid. Pure.
- `src/render/vertexPaintShader.js`: the GLSL patch, `paintMeshes`.
- `src/render/tslVertexPaint.js`: the WebGPU port.
- `src/editor/vertexPaintBrush.js`: the brush.
- `src/files/rules/vertexPaint.json`: the numbers.
- `tools/authoring/makeModularKit.mjs`: writes the kit.
- `test/vertexPaint.test.js`, `test/modkit2.test.js` (stage 2).
- Touched: render/statue.js (calls `paintMeshes`), models/voxelizer.js (hands `vpaint` to the drawing),
  render/tslMaterials.js and gpuPath.json (the port), editor/editor.js (the menu, the button, the grid snap).

## Limits (stage 2)

- The scene is rebuilt after each stroke: there is no live preview while dragging (the dabs are marked on the
  surface).
- The brush paints only a placed library object (an `imported` one). Code-built buildings (the city, the voxel houses)
  and the 📦 Objects editor's own stage have no vertex paint yet.
- The relief is a normal only: no parallax, no self-shadow (WP-MODKIT2).
- The baked occlusion places the layers; it does not darken the indirect light.
- The kit has no roof, stair, door, or trim-sheet texture (one trim sheet for mouldings).
- Edge decals hiding the seams are FEAT-366.
