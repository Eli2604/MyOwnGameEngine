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

## Vertex paint over a material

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
