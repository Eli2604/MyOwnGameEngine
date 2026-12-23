# Hanging cloth drawn (PLAN3 EX)

render/hangingCloth.js `ClothSheets`, owned by render/ropes.js, which hands it every cloth of `world.lines`
(`ropes.update(camera, { wind, t })`, `ropes.setTier(preset.hangCloth)`). Curtains, tents, stalls, banners, flags,
washing. The simulation (cutting, tearing, drawing aside) and what is hung:
[physics-and-sound.md "Cloth cut, torn and drawn aside"](../physics/lines-cloth-and-soft-bodies.md#cloth-cut-torn-and-drawn-aside).
PLAN3 [EX](../../plans/history/plan3-eo-ez.md#phase-ex--cloth-cut-torn-and-drawn-aside-curtains-a-tent-stalls-banners-the-clothes-on-the-one-solver).

## What is drawn

- **The sheet**: one mesh a cloth (its grid's points; `mat('fabric' | 'canvas' | 'leather' | 'plastic', …)`,
  two-sided). Whole cells as two triangles. A cell a cut or a tear went through is drawn as what is left of it
  (`cellSides`): with its left and right sides, two halves each hanging from its side, their free edge carried on by the
  cloth beside it (a point half a cell out along the line from the neighbour: a slit has no width until it is pulled
  open); with two sides that meet, a corner; with one, a flap; with three, whole (a nick). Burnt cells are gone. A cloth
  cut to an outline (a gable, a swallowtail) draws the cells its edge crosses as their corner (a slope, not stairs); a
  strip curtain's strips meet without a gap and fray nothing. A cut's free edge is set back by 0–5 % of a cell at each
  point (clean), a tear's by 0–34 % (ragged).
- **Loose threads** (within the tier's `fray` m: 14 / 9 / 6 / 3 / 0): one a free edge point of a cut, three of a tear
  (2–7 cm, hanging), as line segments in the cloth's colour, lighter; 900 a cloth at most.
- **Holes**: a round's hole is two small marks (either side of the cloth) with a dark middle and broken threads at its
  rim, placed in its cell each frame (the tier's `holes` a cloth: 48 / 32 / 24 / 12 / 6).
- **Looks** (`N.look.kind`): plain (a weave drawn once: over-and-under crossings, slubs; its relief a normal map),
  stripes / bands (a period a texture, in metres), a banner's device and hem, a flag's design, canvas, a tarpaulin
  (matte plastic), strips (clear PVC: transparent, no shadow), beads (an instanced bead a point, two colours down each
  strand). Silk, nylon, polyester, PVC and leather smoother; wet darker.
- **By distance** (`N.lod`): `sim`: its points as they are when it moved (not uploaded again while it rests), its normals
  every `normals`-th frame (1 / 1 / 2 / 3 / 4); `sway`: moved along its normals by the wind's speed (up to 7 cm), more
  the farther from where it is held (the hops to its nearest pin, worked out when it is rebuilt), every other frame;
  `still`: uploaded once.
- **Its hardware**: the rings it hangs by and the stakes it is pegged with, instanced (placed again only when they
  moved); the pegs of the wash.
- **Bounds**: each sheet's bounding sphere and box are its net's (`boxOf`), kept as it moves (the meshes are
  `frustumCulled = false`, as the lines').

## Costs

Headless GPU Chrome on the laptop, `?scenario=clothMarket` (24 cloths, 18 000 triangles), from the scene's camera:

| Tier | Simulated | Swaying | Lines' step | render/hangingCloth.js CPU a frame |
|---|---|---|---|---|
| ultra | 10 (4 900 points) | | 4.1 ms | 1.7 ms |
| high | 9 (3 600 points) | 15 | 2.5–3.0 ms | 1.4–2.0 ms (11–17 sheets uploaded) |
| medium | 3 | 21 | 2.2 ms | 1.5 ms |
| lowest | 1 | 19 (4 still) | 0.55 ms | 0.7 ms |

On high from 60 m (all swaying) 1.0 ms a step and 1.0 ms a frame; from 190 m (all still) 0.13 ms and 0.4 ms (nothing
uploaded). The scene is ready in 39–56 s.

## Checking it

`?scenario=clothMarket` shows the market, a banner and a flag in the breeze, a curtain drawn aside and left gathered, a
tent's gable slit with a knife, a silk banner torn with its loose threads, a round's holes, and the cloths near, far and
very far. `?scenario=windowEntry` and `?scenario=dunes` also carry cloth.
