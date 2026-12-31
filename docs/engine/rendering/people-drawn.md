# People drawn: one decider, full figures within a budget, the far crowd instanced, one ladder

How the engine draws many people: render/people.js decides for every renderer that draws people what level each person
is drawn at and what features (face, hair, cloth, skin) he gets; full figures are built within a budget and pooled; far
people are one instanced human. What it means for the people themselves:
[people: drawn](../people/hair-and-faces.md#one-way-of-drawing-people) and
[people: one ladder for a human](../people/hair-and-faces.md#one-ladder-for-a-human).
PLAN3 [ED](../../plans/history/plan3-ea-en.md#phase-ed--one-way-of-drawing-people),
[ET](../../plans/history/plan3-eo-ez.md#phase-et--one-ladder-for-a-human-faces-that-live-goosebumps-the-first-person-hands); the audit's
[§9](../engine-audit.md#9-people-drawn-p2-m).

## One way of drawing people (render/people.js)

The soldiers' and townsfolk's renderer (render/enemies.js), a car's occupants (render/cars.js), the boats' crews
(render/boatCrew.js), the frigate's and the yard's seamen (render/frigateCrew.js), the city's far crowd
(render/cityLife.js) and the submarine's crew all ask one decider, under one cap:

```js
import { people, LEVEL, dressOf, dressFigure, farDressOf, castOf, peopleTier, PEOPLE_FAR } from './people.js';
const lv = people.ask('cars', who, d, { crowd: false, state }); // 0 DETAIL, 1 FIGURE, 2 CROWD
if (people.due(state, d)) pose(); else place();                  // the tier's animRates by distance, staggered
dressFigure(fig, who, world);                                    // his own, his archetype's, else the scene's casting
crowd.add(x, y, z, yaw, figureLook(farDressOf(who, world)));     // the same clothes far off
people.count('city', LEVEL.CROWD, n);                            // drawn without asking: counted
people.stats();                                                  // last frame: { cap, detail, figure, crowd, owners }
```

| level | what is drawn | where (the tier: render/quality.js) |
|---|---|---|
| 0 `DETAIL` | the full figure, its full sculpt, small gear, cloth live close up (`cloth`, `clothNear`) | within `figDetail` (12 % hysteresis), among the `figFull` nearest of all owners' people |
| 1 `FIGURE` | the full figure on its 'low' meshes (painted clothes), his loose garments by patterns (a robe, a coat, a cloak, a hood) baked over them | within `figFar` (`PEOPLE_FAR` in/out, render/qualityApply.js), under the cap |
| 2 `CROWD` | the instanced low-poly human (render/crowdFigures.js) in his clothes' colours and silhouette | farther, or past the cap: `figFull` × 6 full figures across the owners, the nearest win |

- An owner with no far form (`crowd: false`: a driver, a man in a boat, a soldier with his rifle) is never 2 and takes
  his place under the cap first.
- **Posing**: `animEvery(d)` = `animRates[k]`, k by the bands `figDetail`, `figFar`, 2 × `figFar`. render/enemies.js keeps
  its own screen-size rule (render/lod.js `FIGURE_LOD`) for the rate and the shadow, its full sculpt only where both say
  so.
- **Dressing** (`dressOf`, cached per person): `own` (his outfit, or looks with clothes), `archetype` (a non-soldier
  archetype's outfit and sculpt), `soldier` (a squad's or a side's man, the player, anyone armed, or anyone in a military
  scene: `castOf(world).military`, or `world.casting`), `seaman` (a scene before 1900: `world.era`), `civilian`
  (ai/archetypes.js `dressedAs`, home or winter by the ambient). Far off only the loose garments (`LOOSE`) are kept.
- **Loading**: the bare body under clothes by patterns is sculpted with the soldier's when the scene's people wear them
  (operator/clothFigure.js `prefetchAnat`); the garments' program is compiled in render/enemies.js `warmUp` with the
  figures'; main.js `figuresStatus` is not ready till it is in (`people.anat`); a film's start is held up to 150 s
  (intro/filmHold.js `busyMax`) while the figures' sculpt still moves on (`figuresBusy`), not past 40 s when it stalls.

## Full figures within a budget, the far crowd instanced

A full figure (operator/rig.js `OperatorFigure`: skinned meshes bound to a skeleton of its own, its parts and gear, a
mixer with an action for every clip, its outfit's pieces) is costly to build. So (render/enemies.js,
render/figurePool.js, render/crowdFigures.js):

- **The far people** (the city's residents, its officers, a riot's crowd and riot police, a battle's far ranks, a
  ship's far crew) are **one instanced low-poly human** (a head, a torso, two arms, two legs, the feet; ~400 triangles)
  for all of them. Each instance carries its look (`figureLook`: the shirt, the trousers, the skin, what is on the head:
  hair, a police cap, a riot helmet, a rioter's hood; a riot shield on the left arm; the helm, the robe and hood, a
  weapon slung across the back: `FIG_FLAG.weapon`), taken from the outfit as the full figure is dressed (the same sRGB
  colours, the same height), its yaw, and a phase and stride rate: the walk is in the vertex shader, nothing stepped on
  the CPU. Down (knocked down, dead) it lies on its back. Up to 1500 in a city. Those in the eye's view are written
  first and the eye's draw takes only them ([culling](draw-calls-and-culling.md#3-occlusion-by-the-voxel-world)).
- **Full figures within a budget** (`FigurePool`, `FIGURE_BUILD`): at most 3 built a frame, and none more once that
  frame's builds have taken 6 ms (at least one a frame), the nearest first. Those still waiting are drawn as the
  instanced human meanwhile (`standIns`), in their outfit and at their size. A new figure's first dressing (his looks,
  what he carries and his body put on: render/enemies.js `dressOperator`, his body baked, his hair, hands and garments
  made) is done as he is built and counted in those 6 ms (`assign`'s `first`; WP-FANTASYLOAD): the Fantasy village's nine
  were built three a frame and then all dressed in the same frames.
- **Pooled**: a person who leaves (out of the detail range, back to the far crowd) gives his figure back, hidden; the
  next one with the same loadout (armed or bare-handed) takes it, made over as new (`resetFigure`), before anything is
  built. One that cannot be made over (its rifle dropped) is disposed of.
- **The near figures' level of detail** (`FIGURE_LOD`, by their size on the screen): the full meshes within ~6 m (at
  most `lod.budgets.character`), the 'low' meshes without small gear to ~18 m, the animation every 2nd, 4th, 8th frame
  further off, no shadow when tiny, not drawn out of view.
- **Beyond ~25 m the people of a city or a crowd are the far crowd too** (`FIGURE_FAR`, render/enemies.js `splitFar`):
  a person of the world further than that is drawn as the instanced human, his full figure given back to the pool;
  soldiers (their rifles, their kit), and anyone held, aboard, burning or luring, stay full.
- **Culling**: figures and crews are occludees; their late-added parts are culled with them
  ([draw-calls-and-culling.md](draw-calls-and-culling.md)).

Tests: test/crowdDraw.test.js (the far people one instance each in their outfit's colours and walk phases; the far
figure matching the full one; the build budget, the nearest first; pooled figures reused and made over);
test/drawCalls.test.js (who is drawn far, nobody missing, the hysteresis).

## One ladder for a human (PLAN3 ET)

render/people.js gives each figure one rung a frame and every feature (face, hair, cloth, skin, jewellery) reads it:

```js
import { people, RUNG, rungAllows, ladderOf, peopleTier } from './people.js';
people.close(who, d, reach)      // the close rung: within reach (faceNear), among the tier's figureLadder.closeN nearest
rungAllows(RUNG.NEAR)            // { face: 1, skin: 1, jewel: false, hair: ≤ 1, cloth: 0, silhouette: true }
ladderOf(LIVE)                   // the table below for the tier
people.force = RUNG.FIGURE       // every figure on one rung (the tools, the browser check); null: by distance
people.stats().close             // how many had the close rung last frame
```

`OperatorFigure.ladderStep()` (operator/rig.js, in `updateFace`) takes his rung (`this.rung`, `this.rungAllows`); the
face's level is capped by it, operator/hairGroom.js and operator/clothFigure.js cap their tiers by it, `applyLadder`
writes the skin's rung (`uSkM.z`), the goosebumps (`uSkM.w`), the bruises and the jewellery's visibility. No program of
its own: the face's life is two more vec4 uniforms of the one operator program (`uFL`, `uFM`), the skin's a uniform's two
free lanes.

FEAT-347 added a third, `uFE` (the blush, the static age-wrinkle amount), and an array `uTD` (35 vec4s) for crying's tears
close up: the trails' nodes and the beads of [the tear simulation](../people/hair-and-faces.md#crying-blushing-frowning-feat-347)
(operator/faceTears.js), stepped only at the close rung (a few dozen sub-steps a frame for a crying face, nothing
otherwise); the fragment loops over them only on the face's pixels while the header's count is set, so mid and far
heads cost nothing new (the painted track as before). The drops falling off the chin are the body drips' points
(render/bodyDrips.js).

FEAT-350 added `uMK` (23 vec4s, the fragment's only): [make-up and marks](../people/hair-and-faces.md#make-up-and-marks-feat-350)'s
header (mascara, smudge, blush, eyeshadow, lipstick and their colours, the freckles' amount, density, size and seed) and a
slot a pimple or wart (its place on his ICT head at rest and its radius). The colours cost a few instructions on the
face where set; the spots' loop runs only at the fine-detail rung on the ICT head and stops at the first empty slot.

| tier | close: reach, budget | near: reach, budget | figure: reach, cap | the close rung's hair, cloth, skin | jewellery | the close head |
|---|---|---|---|---|---|---|
| ultra | 9 m, 8 | 18 m, 10 | 40 m, 60 | strands and all the cards (3), cloth 3 within 10 m, fine skin | yes | refined: 135 k triangles |
| high | 5.5 m, 5 | 10 m, 6 | 30 m, 36 | strands and 60 % of the cards (2), cloth 2 within 7 m, fine skin | yes | refined: 135 k triangles |
| medium | 4 m, 3 | 6 m, 4 | 23 m, 24 | shells (1), cloth 1 within 4 m, fine skin | yes | as it is: 50.8 k triangles |
| low | 3 m, 2 | 5 m, 3 | 18 m, 18 | painted (0), skinned, the skin's colours only | yes | as it is |
| lowest | 2 m, 1 | 4 m, 2 | 14 m, 12 | painted, skinned, the skin's colours only | no | as it is |

- **The near rung** everywhere: the face blinks (to `faceFar`), the skin's colours baked (freckles, bruises, scars), the
  hair's shells at most, the clothes skinned.
- **The figure rung**: the painted face, a painted cap of hair, the clothes baked; the head the ICT head's far rung
  (WP-NOSCULPTHEAD: decimated to 3 999 triangles, its look and cap baked, in place of the old sculpted head's low mesh;
  [the far rung](../people/hair-and-faces.md#the-far-rung-wp-nosculpthead)).
- **The crowd**: the colours and the silhouette.
- **Folds, hems and soles at every rung the garments are drawn on** (FEAT-477, WP-GARMENTS2; garments.json `folds.tiers`: 1
  down to medium, 0.7 on low, 0 on lowest): the folds at his bent joints, the rolled hems, a boot's sole; the 'low' hands'
  fingers apart by a groove baked into their occlusion ([folds at the joints](../people/clothes-and-kit.md#folds-at-the-joints-rolled-hems-soles-feat-477-wp-garments2)).
- **Your first-person hands and rifle** at the top rung (`figureLadder.vmFull`, high and ultra): sculpted at the 'full'
  spacings (operator/rig.js `loadViewModelAssets`, a few seconds of the workers' once).
- **Fat and muscle swinging** (PLAN3 [FH](../../plans/history/plan3-fa-fn.md#phase-fh--a-humans-body-designed-skeleton-muscle-fat-posture-fat-and-muscle-that-jiggle);
  `figureLadder.jiggle`: 1 down to low, 0 at the lowest) are the close rung's: eight springs a figure (operator/rig.js
  `jiggleStep`, about 2 µs a figure a frame; `JIGGLE_COST`), their offsets one uniform of the one operator program; the
  other rungs keep his build's silhouette.
- **Joints that keep their volume** (FEAT-477; `figureLadder.dq`: 1 on ultra, high and
  medium, 0 on low and lowest) at the close and near rungs: dual-quaternion skinning mixed with linear and the main
  joints' correctives ([how the body bends](../people/body.md#how-the-body-bends-at-its-joints-feat-477)); the far rung,
  the crowd and the WebGPU path keep linear skinning. A switch in his bone texture, not a program per tier.
- **The close head refined** (FEAT-477 WP-DISPLACE; `figureLadder.subdiv`: 1 on ultra and high, 0 on medium, low and
  lowest): his own moving ICT head at the close rung is subdivided once on the CPU (the modified butterfly: 27.2 k → 69.4 k
  vertices, 50.8 k → 135 k triangles), so the ears, nostrils, lips, lids and jaw no longer show the mesh's edges close up
  ([the close head refined](../people/hair-and-faces.md#the-close-head-refined-wp-displace)). The near rung's shared copy and
  the far rung keep their meshes. Medium is 0 until a good GPU's numbers say otherwise.
- **The teeth close up** ([FEAT-233](../../plans/PLAN.md#feat-233) T2; `figureLadder.teeth`: 1 on ultra, high and medium, 0
  on low and lowest) are the close rung's: a mesh a tooth and the gums from his teeth set, in the head's own mesh (2176
  triangles, opened by the vertex shader; [teeth close up](../people/hair-and-faces.md#teeth-close-up)); elsewhere the
  painted strip.

## Costs

Node, the laptop: a live face's frame 1.0 µs, `lifeOf` 0.11 µs, `people.close` 0.15 µs; the close rung's budget holds
the strands, the live cloth and the fine skin to the nearest few. In the browser the draw calls and the view's CPU are
within a few per cent of the per-renderer drawing it replaced (PLAN3 ED has the table; ET for the ladder). A full
figure is ~20 draws (one skinned mesh per figure would be ~3: not done).
