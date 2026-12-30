# Dust, sand and snow settled on things (PLAN3 EW)

One settled layer for every scene, on top of the [ground's dust](ground-marks-and-dust.md): what lies on every surface
that faces up, how it is moved, and how it is drawn by distance. PLAN3
[EW](../../plans/history/plan3-eo-ez.md#phase-ew--settling-dust-dust-sand-and-snow-on-things-blown-off-the-altar-under-the-dust).

## The layer: sim/dustLayer.js

`w.dustLayer` = `{ patches, cover, puffs, … }`. A **patch** is a heightfield over the voxels' tops in an area (between
two heights: the floor, the steps, the dais, an altar's top all in one), per cell the top it lies on (`base`, NaN where
none), its thickness `t` in mm, `open` (under the sky) and `still` (sheltered: walls round it at its height make the
corners hold more, an open one less). Kinds (`LAYER_KINDS`): dust (500 kg/m³ loose, hides what is under it at ~0.12 mm,
moves at 0.9 m/s over it), sand (4.5 m/s), snow (3.2 m/s, melts). Its grid is the tier's cell.

```js
addDustCover(w, { min: [x0, z0], max: [x1, z1], y0, y1, mm: 2.4, kind: 'dust', color, rate /* mm a year */, under: [{ label, min, max }] });
setSettleCover(w, { kind: 'dust', amount: 0.75, color });   // the scene's baked cover
gustDust(w, { p, dir, speed: 16, r0: 0.012, reach: 1.2, dt });   // a jet of air: a breath, a fan, a draught
wipeDust(w, p, dir, { r: 0.07, len: 0.3, cloth });              // a hand or a cloth
stepOnDust(w, x, y, z, yaw, speed);                              // a foot (sim/groundMarks.js footfall calls it)
blastDustLayer(w, p, E);                                         // a blast's wind (sim/blast.js calls it)
depositLayer(w, x, y, z, mm, half);                              // settling out of the air (sim/groundDust.js calls it)
dustRay(w, o, d, reach); layerAt(w, x, y, z); uncovered(patch, k); dustLayerStats(w);
```

- **What moves it**: air faster than the kind's lift speed over a cell takes it off at a rate by how much faster (a film
  of 8 µm always stays): the fines (a few per cent: more the faster) lifted into the shared dust volume (`raiseDust`, by
  bins of half a metre) and queued as `puffs` for the particles, the rest carried a few centimetres down the flow and laid
  again: against a step up or a wall it piles, off an edge it falls to the foot of it. Sources of air: the wind and the
  air grid's draughts over a patch (sim/wind.js `windAt` at nine points, twice a second; under the sky the weather's at
  least), a breath (a round jet: `u = U0 · 6 r0 / x` past six radii, spreading 0.11 x; the player's ~16 m/s through
  1.2 cm lips moves dust ~0.7 m off), a blast (its wind by the scaled distance: ~18 m/s a metre off a grenade), a foot (the
  sole's ellipse pressed to 40 %, pushed to its rim, a puff off it, more running), a hand (the stroke bare, a ridge at its
  end). Rain washes what is under the sky; snow falls on an open snow patch and melts in the warm; a pile steeper than
  the kind's repose slides. A jet sways the webs in it and thins fresh light snow of the shared snow field (sim/snow.js).
- **What settles**: the patch's own rate (mm a year, laid every few seconds: centuries of it are its laid thickness), and
  whatever the shared dust volume lays where it lies (`depositLayer`): a cloud blown off the altar settles back on it and
  round it.
- **What it hides** (`under`): the share uncovered (cells thinner than 0.7 of the opaque thickness); at half, a
  `dustRevealed` event (the HUD: "A treasure map shows under the dust"; the walk says it once).
- **The models' covers** (`dustCovers`, `settle` in a model's build: library/models/dustyAltar.json) are queued by
  models/voxelizer.js and laid when the world is whole (`layPending`).

## Drawn by distance (render/dustLayer.js, render/settleCover.js)

- **Live, close up**: within the tier's `near` a patch is one draw: strips of quads over its cells' tops (a step's riser
  left bare: the voxels' own face), each vertex lifted by the thickness there × 3.5 (a wiped edge is a step you see), its
  normal from the thickness's slope, its opacity `1 − e^(−t / opaque)` with a grain of its own (a cleared spot shows the
  stone or the map under it). The thickness is a byte a cell (√ coded to 8 mm) uploaded when the patch changed. Over the
  last quarter of `near` it fades out.
- **Baked, far off**: a mask in the shared patches of the material library (render/materials.js: the option `settle`,
  default 1; 0 for glass, a mirror, a screen and what glows) and the PBR library (render/pbr.js: the voxels' surface and
  the textured meshes), one set of uniforms (`SETTLE_UNIFORMS`, `setSettleUniforms`) for all: the cover's colour and
  amount on what faces up (a film on steep faces, none under), its grain; within the nearest four patches' areas the
  voxels take the patch's own mean cover, and none under its live layer. A scene that asks (`fromSnow`) has the shared
  snow's cover (sim/snow.js `totals`) on what stands out in it (× a material's `rain`); the voxels' snow stays the snow
  field's own. Not by default: a car's snow is sim/carWinter.js's (its warm bonnet).
- **The cloud**: the puffs as the shared particles' dust (a few a puff, 3.5 cm growing ×7, 3–6.5 s), the rest in the
  shared dust volume (render/groundDust.js, the media pass: lit by the torches' fire light and a torch's spot); the
  beams' scatter (render/lightBeams.js `beamScatter` dust) from the dust in the air at and ahead of the eye.

| Level | Cell | Steps/s | Live within | Cells a patch at most | Puff particles a frame |
|---|---|---|---|---|---|
| ultra | 2 cm | 20 | 14 m | 160 000 | 60 |
| high | 2.5 cm | 15 | 10 m | 100 000 | 40 |
| medium | 3.5 cm | 12 | 7 m | 50 000 | 24 |
| low | 5 cm | 8 | 4.5 m | 20 000 | 12 |
| lowest | 8 cm | 5 | 2.5 m | 6 000 | 6 |

## Costs

Node, the laptop (test/dustLayer.test.js: a 5.6 m room with a block, one patch): a step (still air, no rain: the
settling every 5 s, the reveal) 0.01–0.6 ms; a breath's frame (its cone's cells) 0.06 ms on lowest (4 800 cells),
0.12–0.65 on medium (25 000), 0.5–1.2 on high and ultra (49 000–77 000). The catacomb scene's two patches: 12 000 + 8 700
cells on medium, a step 0.17 ms. In the browser (`?scenario=catacombAltar`, medium): render/dustLayer.js 0.3–0.9 ms of
CPU a frame (2 ms the frame a breath's uploads come), a breath's frame 0.4–1.8 ms, the step 0.07–0.5 ms; the baked and
live looks match at the hand-over.
