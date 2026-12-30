# Hair growth brushes: the plan and how it was built

**Finished** (2026-12-30): all six stages are built. How hair zones work **now** is on the engine page
[hair zones: where hair grows, painted](../../engine/people/hair-zones.md); its limits are in
[known limitations](../../engine/known-limitations.md#hair-zones-feat-417-to-feat-422); what is left (the browser
checks) is in each item's **Left** in [the plan](../PLAN.md#feat-417). This page keeps the plan's history: what
existed before, the gaps, the stages and what each delivered, the risks and the open questions with their defaults.
Its design section became the engine page.

The user, 2026-12-30: the editor and the assistant should be able to

1. **paint where hair grows** on an object (a head's scalp, the chin, the upper lip…) with a brush, as a beard, a
   moustache, the scalp's or the brows' hair, and set that hair's own properties (length, how many strands, colour,
   the root's colour, curl, thickness…): real strands or cards that hang, move with the wind and the head;
2. **paint short body hair** (armpits, chest, arms, legs) with the same brush, drawn by the skin's shader alone (no
   simulated strands, not moved by the wind): it stands up in the cold (goose bumps) and lies flat, darker and
   clumped when wet.

This was the plan (WP-HAIRBRUSHPLAN, 2026-12-30): what existed, the gaps, the design and the stages. Its items are
[FEAT-417 to FEAT-422](../PLAN.md#feat-417).

## What existed before

### Hair that hangs: the groom, its brushes and its masks

| What | Where | What it did then |
|---|---|---|
| The groom | `src/sim/groom.js` (`GroomDoc`, `resolveGroom`, `groomAt`) | Per region (a man: `scalp`, `brows`, `beard`, `body`) the fields `len`, `dens`, `clump`, `curl`, `lie`, `root`, `tip`, `pattern`. Per place a sparse grid of 12 mm cells over the bind pose, 12 byte channels (length, density, clump, curl, the comb's lean, the paint's colour and weight, the pattern's weight), saved sparse in base64 in `looks.groom`. |
| Its brushes | `GROOM_BRUSHES`: comb, grow, cut, fill, thin, clump, curl, straighten, paint, pattern, reset; a **hold mask** (paint, erase, invert, clear) | Radius, strength, falloff (`GROOM_FALLOFFS`), mirror (`operator/hairGroom.js mirrorGroomHit`: the head's own frame), undo and redo by stroke. |
| The Rig's ✂ Groom tab | `src/rig/groomPanel.js` (`groomTab`), in the sculpt mode | The brushes on his bare head and body, the style (hairstyle, beard), each region's fields, wet, snow and wind previews; saved in his looks. Also opened on a dog's or an animal's stand-in, and in 📦 Objects on a hair piece. |
| Where each region grows | `operator/hairStrands.js` `scalpMask` (the hairline by angle round the head, `hairStyles.json hairline`), `ictBeardMask` (the beard's top line, the lips' ellipse, the ears, under the jaw; a style's `zone`: the moustache's, `hairBuild.js beardZone`), `hairBuild.js browMask`, `faceRig.js beardMask` (the sculpted head), `hairBuild.js bodyRegions` (the body's shells by bone) | **Formulas, not paint.** The groom's `fill` and `thin` scale the density only inside them (`beardCardArrays` skips a triangle whose mask is under 0.02, and `groomAt`'s density is clamped against the region's), so a goatee, a chinstrap or sideburns alone cannot be made; the beard's own **Left** note says so. |
| The beard | `operator/hairCards.js` `beardCardArrays`, `beardFollow`, `beardFlow` (WP-BEARD, FEAT-357) | Cards and single strands rooted on the ICT head's own triangles by area × density × the mask's edge, the face's flow, the lips' clearance, each card on its triangle so it follows the jaw; levels by tier (a full beard 1600 cards + 420 strands on ultra); styles clean, stubble, short, full, moustache. On the sculpted head: shells. |
| The scalp's hair | `hairStrands.js strandArrays`, `hairCards.js clumpCardArrays`, `scalpCapArrays` (WP-HAIR, WP-HAIR2, WP-HAIR3) | Guides grown inside `scalpMask` on the ICT head (or the sculpted head's scalp id 19), strands and clump cards round them, the opaque cap; long hair on chains that follow the head. |
| The brows | `hairCards.js browCardArrays` (WP-BROWFIX, WP-BROWFIX2) | One card a hair inside `browMask`, hung on the skin vertex nearest its root. |
| Guides edited by hand | `sim/hairGuideEdits.js`, `operator/hairGuideOverlay.js`, `rig/strandEditTab.js` (WP-HAIRSTRAND, WP-HAIRSTRAND2) | Move, lengthen, clump radius, thickness (× width), cross-section, mirrored edits; short hair's guides; saved as `groom.guides`, found again by their roots. |
| The hair's self-shadow | `render/hairOpacity.js` (WP-HAIRSHADOW) | The deep opacity map of the nearest hair on high and ultra; the beard casts too. |
| The assistant | `editor/assistantTools.js` `groomBrush` (strokes at named spots: `editor/assistantAuthoring.js GROOM_SPOTS`: the scalp's, `browL/R`, `moustache`, `chin`, `jawL/R`, `cheekL/R`, `neck`; or a head-local point), `setAgentLooks { groom: { regions } }` (whole regions' fields), `listLooks` | Brushes the existing fields; cannot make hair grow where the region's formula says none grows. |
| Library objects | `objects/hairGroom.js` (FEAT-212), `operator/objectGroom.js`; 📦 Objects › Hair | A **hair piece** (by its role, tag or name: hair, beard, moustache, brow, mane, fur…) becomes a groom on the piece's own triangles (shells, ribbon cards past 5 cm), the Rig's brushes on it. An object with no hair piece (a statue's bare head, a bust) cannot grow hair; a piece cannot be partly hairy. |
| Creatures | `render/furGroom.js`, `sim/kindGroom.js` (WP-GROOM2), `render/tslBeastShell.js`, `render/tslApeShell.js`, coats' cards (`sim/coatCards.js`) | Their whole skin carries the coat; the groom's `fill`/`thin` brushes already say where it is dense or bare. The dog head preset (`models/dogHead.js`, FEAT-377) wears the apes' coat (`render/apes.js`), not groomable. |

### Short body hair: the skin's shader

| What | Where | What it did then |
|---|---|---|
| How much | `sim/bodyHair.js bodyHairAmounts` (`src/files/rules/bodyHair.json`) | Five numbers (arms, chest, armpits, legs, back) by sex × age × one **growth** slider (`layers.skin.hair`: the Rig's Body › Body hair, human.html `&bodyHair`); uniforms `uBH`, `uBH2`. |
| Where | `render/bodySkin.js bhDensity` (GLSL, its numbers from `bodyHair.json look`), `bhHand` over the uniform array `uHH` (`operator/skinShader.js HAND_HAIR_UNIFORM`, WP-HANDBACKS); `render/tslBody.js` (WebGPU); `operator/bodyHairCards.js bhDensityAt`, `bhHandAt` (the same in JS) | **Formulas**: the chest's band and the belly's line, the armpits' disc, the forearm fading at the wrist, the shins over the thighs, the upper back, the backs of the hands and the fingers' first segments. Nothing can be painted: a shaved chest with hair left on the belly, a hairy shoulder, one arm shaved cannot be made. |
| Close up | `operator/bodyHairCards.js`, `operator/bodyHairFig.js` (WP-BODYHAIR) | One card a hair at the close rung (budget 1500/3000/5000 by tier, within 3 m), rooted by the same density, lying along the skin (`bhLie`), skinned to its root's triangle. |
| Wet | `bodySkin.js bodyHair` (`uWx` per weather region: clumped, darker, glossier, its relief flatter), `bodyHairFig.js` (the cards take his **wettest** region: `uFurWx.x`) | Wet works on the paint per region; the cards are all as wet as his wettest region. |
| Cold | `operator/skinShader.js skinLife` (goose bumps by `uSkM.w`: `sim/bodyWeather.js chillOf`/`chillStep`, or fear) | The follicles raised as bumps, the skin paler and bluish, a little fuzz in the sheen. **The body hair itself does not rise**: `bodyHair` does not read the chill, and the cards keep their `tilt`. |
| Sweat | `operator/garment.js SWEAT_UNIFORM` (the user's, 2026-12-29), the body weather's sweat per region | Counted as wet by `bodyHair` (`max(wet, sweat × 0.8)`). |

### Brushes that paint a mask on a mesh and keep it

| Brush | Where | Space it is kept in |
|---|---|---|
| The groom's | `sim/groom.js GroomDoc.dab` | A sparse 3D grid (12 mm) over the bind pose (an object's: its own frame, `objectGroomCell`). |
| The sculpt's mask | `sim/bodySculpt.js`, the sculpt mode | Per vertex of the sculpt. |
| The Face tab's "On his head" | `rig/headBrush.js headPointAt` (the ICT head, else the sculpted head in the head's frame), `sim/faceMakeup.js brushFace`, `BRUSH_TOOLS` (make-up regions, pimples, warts, WP-SCARBRUSH's scar, erase) | Head-local rest metres (x his left, y up from the eyes' line, z forward), the same on the ICT and the sculpted head; clicks, not strokes. |
| Vertex paint | `objects/vertexPaint.js` (WP-MODKIT1/2) | Strokes `[x, y, z, radius, strength, channel, op]` in the library object's frame, weights made per vertex where drawn. |
| Material layers | `objects/materialLayers.js addStroke` | A layer's mask in the region's uv, baked into its maps. |
| The trace maps | `sim/traceMap.js` (FEAT-197): `TR_CHART`, `chartOf(p, r)`, `chartPoint(r, u, v)`; `operator/traceFig.js` (`uTr`, `trUV` in GLSL), `render/tslWeather.js` (WebGPU) | The figure's own chart: each weather region a tile, unwrapped round its axis in the bind pose; the same texel on the CPU and the GPU. |

### The budgets the shader side must keep

- **The figure's fragment program** under 88 500 characters (`test/bodyFix.test.js` 6.: raised to 88 500 for the
  user's sweat; little room left) and at most **8 samplers** of its own (now `uTr`, `uSt`, `uPreInt`, `uTatTex`,
  `uScA`, `uScN`: six).
- **The 780M's 16 texture units** with three's own (the environment, the LUT, the bones) and the lights' shadow maps
  (`test/textureUnits.test.js`, `render/textureUnits.js fitLightCounts`): a unit more on the figure can mean one shadow
  less at some tier.
- **WebGPU**: the figure at most 14 vertex outputs (`test/gpuVaryings.test.js`, 16 less two kept free); its uniforms
  within the uniform buffer's limit (`test/bodySculpt2.test.js`).

### Which objects a brush could work on

- **The human figure** (ICT head, sculpted head, bare body): yes, by the groom (head-local and bind-pose frames).
- **Dogs and animals in the world**: their coat everywhere; where it is dense or bare is the groom's density brush
  already (fill, thin). A **new** growth mask adds nothing there but an erase ("shave a patch").
- **Library objects** (a statue, a bust, a toy): only through a hair piece today. With a mask in the object's own
  frame, any piece can grow hair (stage 6).
- **The dog head preset** (human.html, FEAT-377): drawn in the apes' coat, not by a groom; not covered here.

## The gaps

**Request 1 (hair that hangs):**
1. Where a region grows is a formula (`scalpMask`, `ictBeardMask`, `browMask`); no brush can add skin to it or take
   skin from it, and there is no region of the user's own (a goatee, sideburns, a soul patch, a chest tuft as long hair).
2. The properties are per region but not all the user asks for: no **thickness** of the hair (the guides' `w` is per
   clump, by hand), no **root colour darkening** of its own (the cards darken the root by a fixed rule), no strand count
   shown as strands per cm².
3. Library objects grow hair only on a hair piece, all of it.
4. The assistant brushes fields at spots but cannot paint "a goatee" or "shave the cheeks".

**Request 2 (short body hair):**
1. Where it grows is a formula with five amounts; nothing is painted, no per-zone length, colour or direction.
2. The cold does not raise it (only the skin's bumps and a sheen); the cards keep their tilt in the cold.
3. The cards are as wet as his wettest region, not their own region.
4. No room in the fragment program for more formulas: what is added must replace GLSL, not add to it.

## The stages

Each stage is one agent package, in this order. Bench shots are the lead's; the user checks go to
`scripts/planChecks.data.mjs`.

| # | Item | Size | Area | What it builds | Its tests | The lead's shots |
|---|---|---|---|---|---|---|
| 1 | [FEAT-417](../PLAN.md#feat-417) | M | people | `sim/hairMask.js`, `files/rules/hairMask.json` (cells, presets, exclusions), `groom.zones` in `normalizeGroom`/`resolveGroom` (keys), saved in the looks and the agent's file; the assistant's `paintHair`, `setHairZone`, `listLooks` (data only). | new test/hairMask.test.js (dab, falloff, mirror, undo, encode round trip, presets, keys: an empty mask changes no key), test/groom.test.js, test/assistant.test.js, test/assistantMcpLoad.test.js | none (no drawing yet) |
| 2 | [FEAT-418](../PLAN.md#feat-418) | L | people | The face zones and the scalp grown from their masks: `beardCardArrays`, `ictBeardArrays`, `strandArrays`, `scalpCapArrays`, `browCardArrays`, the sculpted head's shells; levels by area; one draw; `thick`, `rootDark` on both paths; human.html `&hairZone=`. | new test/hairZones.test.js (a goatee's roots inside its mask, none on the cheeks; shaved cheeks; a receding hairline's guides; nothing painted = the same arrays as now, byte for byte), test/hairCards.test.js, test/hairStrands.test.js, test/ictHair.test.js, test/hairStrand2.test.js, test/gpuVaryings.test.js | human.html `?quality=high&head=ict&dist=0.6&hairZone=goatee` and `=sideburns`, front and three-quarter; `&hair=short&hairZone=recede`; rig-face unchanged |
| 3 | [FEAT-419](../PLAN.md#feat-419) | M | editor | The brush and the panel in the Rig: 🌱 Grow here and 🪒 Shave in the ✂ Groom tab, the zones list and properties, the mask shown, mirror, falloff, undo; the 😀 Face tab's 🧔 entry. | new test/hairZonePanel.test.js (a stroke on the head grows the zone, mirrored; undo; saved with the agent), test/groomFigure.test.js, test/rigTuningMoved.test.js | the Rig on a man: a goatee painted by hand, mirrored |
| 4 | [FEAT-420](../PLAN.md#feat-420) | M | people | Body hair from the painted mask: the chart texture and its bake (`operator/bodyHairMask.js`), `bhDensity` reading it on WebGL and WebGPU (the formulas removed), the cards reading it; per-zone length and lie; the body zones in the panel and `paintHair`. | new test/bodyHairMask.test.js (the default bake equals `bhDensityAt` within a byte at the texels' points; a shaved chest has no cards there), test/bodyFix.test.js (shorter), test/textureUnits.test.js, test/gpuVaryings.test.js, test/bodySculpt2.test.js, test/bodyHairCards.test.js, test/handBacks.test.js | human.html `&dress=gym&bodyHair=1` unchanged against today; `&bodyHairZone=chestShaved` and one arm shaved |
| 5 | [FEAT-421](../PLAN.md#feat-421) | S | people | Body hair in the cold and wet: raised by the chill (paint and cards), plastered wet, the cards' own region's wet; WebGPU. | new test/bodyHairCold.test.js (the GLSL and the TSL read the chill; the cards' tilt by `uBhUp`; a card's region's wet), test/bodyFix.test.js, test/bodySculpt2.test.js | human.html `&dress=gym&bodyHair=1&cold=1` (needs a lab switch: the chill set) close on the forearm; `&bodyWet=1` the same arm |
| 6 | [FEAT-422](../PLAN.md#feat-422) | M | editor | Hair grown on any library object: zones in the object's frame, `objects/hairGroom.js` on any piece, 📦 Objects › Hair's 🌱 block, `paintObjectHair`. | new test/objectHairZones.test.js (a bust with no hair piece grows a painted beard; a hair piece unchanged), test/assistantObjects.test.js | 📦 Objects: a statue's head with a painted beard |

### What stage 1 delivered (WP-HAIRZONE1, round 288, 2026-12-30)

- `src/sim/hairMask.js` and `src/files/rules/hairMask.json` as designed above, with these choices: a stroke's cells
  take the most any of its dabs gives (no build-up within a stroke); three ops, **grow**, **shave** and **erase** (back to
  the default, not bare); a dab is a disc ±1.8 cells thick when the normal is known, a ball without; the body's limbs
  painted by a **tube** stroke (a shell round the bone); presets' points are near the skin, so their discs are thicker
  (`brush.presetDepth`).
- The encoding is runs (a run of one value, or a byte a cell) rather than the groom's per-cell keys: a goatee ~2.8 kB,
  a sideburn pair ~1.9 kB, a chest ~11 kB, both legs ~40 kB (the tubes' shells are thick; a tighter shell is a stage 4 job,
  when the chart texture shows where the skin is).
- `groom.zones` in `normalizeGroom` (old saves unchanged), `groomKey` (only when there are zones), `resolveGroom`'s
  `zones` and `seedKey` (the scalp's mask); an object's groom keeps its zones in its own frame.
- `growFn(zone, formula)` is the generators' hook: the formula itself back while nothing is painted. The generators are
  not changed yet.
- The assistant's `paintHair`, `setHairZone` and `listLooks`' `hairZones`; the `body` group's words learn moustache,
  goatee, sideburns, armpits, shave.
- [Hair zones in the engine docs](../../engine/people/hair-and-faces.md#where-hair-grows-painted-hair-zones-feat-417).

### What stage 2a delivered (WP-HAIRZONE2A, round 292, 2026-12-30)

Stage 2 was split: **2a the face** (this), **2b the scalp** (`strandArrays`, `scalpCapArrays`, `shortGuideArrays`, a
receding hairline: a later package, on the same hook).

- `src/operator/hairZones.js` (the hook the generators read: `paintedZones(G, base)`, `builtInGrow`, `ownGrow`,
  `strongestAt`, `rootShade`, `zoneRegion`, `ownZoneNames`) and `src/files/rules/hairZones.json` (the least grow, the
  zones' seeds, the root shade's gamma, the lab's beard). `sim/hairMask.js` unchanged.
- The beard's cards (`beardCardArrays`), the ICT head's beard shells (`ictBeardArrays`), the brows (`browCardArrays`) and
  the sculpted head's shells (`faceRegions(geo, X, G)`, `shellArrays`) grown from the masks: the built-in zone's delta
  over its formula, the user's zones by their masks with their own fields. Choices:
  - the beard's cards: **one system a zone**, each its counts by its area against the full beard's, merged level by
    level into one geometry (`mergeBeards`): one draw, a prefix a level; the beard's own cards first, so adding a
    goatee leaves them as they were;
  - the shells and the brows: each point the system **growing most** there takes it (its fields);
  - `thick` and `rootDark` baked into the cards' attributes on the CPU (`aSide`'s width, the roots' colour), so both
    paths draw them with no shader change (no fragment code, no varying); a zone that sets neither looks as the beard;
  - the brows' count a side stays the level's (the hairs spread over what is painted; a side painted bare entirely
    has its hairs collapsed to nothing);
  - a built-in that does not grow (a clean face's beard) is not in the running on the sculpted head, so a goatee is its own
    region there; `ictShellDrop` drops the user's face zones with their base.
- Nothing painted: every generator runs its old code: the same arrays byte for byte (test/hairZones.test.js).
- human.html `&hairZone=<preset>[:shave|:grow],…`, `&beard=<style>`, `faceLab.hairZones`.
- [The face's hair grown from its zones in the engine docs](../../engine/people/hair-and-faces.md#the-faces-hair-grown-from-its-zones-feat-418-stage-2a).

### What stage 2b delivered (WP-HAIRZONE2B, round 312, 2026-12-30)

The scalp, on the same hook: `strandArrays`, `scalpCapArrays` (and the cap under `clumpCardArrays`), `shortGuideArrays`,
the sculpted head's `faceRegions` and the old locks' `cardArrays`.

- `hairZones.js scalpZoneSrc(src, G)` wraps the src every scalp generator reads (its `tri` and `mask` the scalp's grow,
  `zones` which system grows where); nothing painted: the src itself, every array byte for byte (an empty paint layer, a
  zone of his own with no mask). The generators pick triangles and the cap's opacity from the one wrapped src, so the
  cap and the strands follow the same mask at every level: a receding hairline has no cap and no roots there.
- Choices:
  - the user's zones of base scalp grow with their own fields (`len`, `dens`, colours, `thick`, `rootDark`), each
    triangle the system growing most; **an own zone wins a tie** over the built-in scalp (else a zone painted inside the
    hairline could never take it: the built-in grows 1 there);
  - the counts (strands, short cards a layer, short guides) × the painted area's share against the unpainted scalp's
    (`scalpShare`, held within `hairZones.json scalp.share`);
  - **level of detail** (the user's rule): the far levels use the triangles' pick and the cap; cards drawn only from
    `scalp.rootLevel` (3) on and the fine strands beside their guides look their own roots up (`rootLeast` = the cap's clear
    edge). The strands, cards and cap stay one geometry each: no draw added.
  - `hairGroom.js` srcs say which vertices are skin (`skin(i)`): an own zone grows on no eye or tooth.
- Not covered: the painted rung's skin hairline (`tslFigure.js`'s formula; the shaders were another package's);
  the crowd's looks.
- human.html `&hair=short&hairZone=recede` (the presets were stage 1's).
- [The scalp grown from its zones in the engine docs](../../engine/people/hair-and-faces.md#the-scalp-grown-from-its-zones-feat-418-stage-2b).

### What stage 3 delivered (WP-HAIRZONE3, round 293, 2026-12-30)

- `src/rig/hairZonePanel.js` (`hairZoneBlock`, `zoneOverlay`) and `src/files/rules/hairZonePanel.json`: the 🌱 Where it
  grows block in the ✂ Groom tab, 🌱 Grow here and 🪒 Shave in its brush row, the 😀 Face tab's 🧔 Where hair grows opening
  it on the beard. Choices: Shift with either brush is **erase** (back to the default, not bare); one history for every
  zone's strokes; the radius's range by frame (head 2–40 mm, body 1–20 cm); a preset is "Fill from a preset" (into its own
  zone, made with its properties), separate from ＋ New zone (empty, named, a base).
- The point: the head's zones by `headPointAt` (as planned), the body's by the sculpt's pick (bind frame; the body hair
  drawn from them is stage 4). Objects' zones (stage 6) not here.
- The mask shown as points on the skin (`render/softPoints.js`, no figure material): the head's by the head bone, the
  body's by each point's nearest bone (a preview: a cell between two bones follows one).
- Saved as each stroke ends through his looks (`looks.groom.zones`): his hair is grown again by the groom's key (the
  zones are in it). The Groom tab's own brushes keep the zones: its saved groom carries them and `HairRig.live` resolves
  them (they were dropped before while brushing).
- [Painting where hair grows in the Rig](../../engine/people/hair-and-faces.md#painting-where-hair-grows-in-the-rig-feat-419),
  [the Rig's Groom tab](../../engine/editor/rig.md).

### What stage 4 delivered (WP-HAIRZONE4, round 313, 2026-12-30)

Body hair grown where it is painted, in the paint and in the cards, on WebGL and WebGPU.

- `operator/bodyHairMask.js` (pure) bakes the chart: 256 × 128 RGBA8 in the trace map's `TR_CHART` layout (R the
  density's shape, G the armpits' patch, B the length, A the lie's turn); numbers in `files/rules/bodyHair.json mask`.
  `operator/bodyHairMaskFig.js` makes it a texture and hangs it on the figure (`stepBodyHair`, every rung).
- Choices:
  - **each texel's point** found once on the bare default body's field (`sculpt.js skinDepth`) along the ray from its
    region's axis (trunk, upper arms), the region's cylinder elsewhere (the hands too: the field has none); a painted mask sampled along that ray within
    `reach` (a fat man's skin is off the default's);
  - **one default texture, shared**: the formulas at amounts 1 (armpits on G), equal to `bhDensityAt` within a byte at the
    texels; a figure gets his own texture only when his body zones change the chart (`bodyZonesKey`), baked on the page's
    thread (a few tens of ms; no worker);
  - **the region's amount still multiplies** (sex, age, growth): a zone painted where his amount is 0 shows nothing;
  - the shader's formulas (chest band, belly line, back, armpits, limbs) are gone from both programs: the body-hair GLSL
    1972 → 1783 characters (+24 for `uniform sampler2D uBhM`); the trunk's region by height and side (every point in its
    own tile); the WebGPU chart rows from the weather's rows, no new uniform buffer;
  - the lie's turn only through the chart (A), about the chart axis's normal; the length draws the strands out;
  - **the cards** read the same chart (`chartDensity`, bilinear); nothing painted: the formulas, card for card.
- Not covered: per-zone colour; the side strip (|z| < 3 cm) blends the chest's and back's amounts the formulas' way.
- The lead's shots: human.html `?dress=gym&bodyHair=1` unchanged against today; `&hairZone=chest:shave` and
  `&hairZone=armL:shave` (the plan's `&bodyHairZone=` is the stage-1 `&hairZone=` switch).
- [Body hair where it is painted in the engine docs](../../engine/people/body.md#body-hair-where-it-is-painted-feat-420).

### What stage 5 delivered (WP-HAIRCOLD, round 370, 2026-12-30)

Body hair raised by the chill and plastered flat when wet, in the paint and the cards, on WebGL and WebGPU.

- The raise: the goose bumps' `uSkM.w` less the region's wet (`max(0, chill − wet)`); 0 past the near rung, so by distance.
- The paint (`bodySkin.js bodyHair`, `tslBody.js bodyHairNode`): the stretch along the lie to `look.cold.stretch`, the relief
  × `look.cold.height`, the fuzz × `look.cold.sheen` (WebGL only) at full raise; wet the stretch to `look.cold.wetStretch`.
  The fragment program +52 characters (87 948 of 88 000; inlined 161 815 of 162 000): stage 4's savings were spent by
  later packages, so the cold was kept to one variable and three factors, no formulas.
- The cards: each card's wet group and length in its `aLay.y` (`bodyHairCards.js cardLayY`), the material's `uBhWet` (four
  groups: trunk, arms, legs, hands) and `uBhUp` (the raise, `cards.coldTilt − cards.tilt`); the hair turned about its root
  before skinning. No new vertex output on either path (WebGL: the trace's wet varying; WebGPU: `vCard.z`).
- Choices: four wet groups, not left and right (one vec4); the head hair, beard and brows not raised (open question 5's
  default); a lab switch `&cold[=0..1]` in human.html.
- [Body hair in the cold and wet in the engine docs](../../engine/people/body.md#body-hair-in-the-cold-and-wet-feat-421).

### What stage 6 delivered (WP-HAIRZONE6, round 294, 2026-12-30)

- **Zones in the object's frame**: an object's groom keeps its zones (`objects/hairGroom.js normalizeObjectGroom` cleans
  them as an object's), each with its own mask cell `h` (a new zone's: the object's size / `objectHair.json
  cell.perSpan`, no coarser than the brush's radius × `cell.perRadius`, 2–20 mm).
- **Grown on any piece**: `objectHairFaces(entry, pieces, mesh, G)` with painted zones gives each triangle the hair
  system growing most there over `minGrow` (each hair piece's region, its whole piece the default and its zone's paint
  over it; a built-in region painted with no piece, its fields the groom region's and a painted beard the full beard's;
  each zone of the user's own, its own fields over its base's). The shells' density × the grow at each corner (a soft
  edge), the cards' at their root; a zone of its own's `thick` widens its locks and `rootDark` darkens its root.
  **With nothing painted the old path is taken whole**: a hair piece's arrays are the same, byte for byte (also with a
  zone made but not painted). `objectHairOf` is what the 📦 stage and a placed model (`render/importedModels.js`) draw.
- **📦 Objects › Hair's 🌱 block** (`objects/panel.js drawHairZones`, shown with or without a hair piece): the zone
  (built-in or ＋ New zone by kind), 🌱 Grow here and 🪒 Shave on the stage's existing pick (`groomPick`, each dab a disc
  on the surface, one stroke a cell's most), size, strength, mirror (x, y, z, off), undo and redo, clear, and a zone
  of its own's length, thickness, root darkening and colours. Saved with the object; the brushes' groom tab keeps the
  zones when it saves.
- **The assistant's `paintObjectHair`** (the `objectParts` group, +536 tokens): a zone painted, shaved or erased at
  named spots of a piece or the whole object (`objectHair.json spots`: top, crown, front, back, chin, upperLip, jawL/R,
  cheekL/R, browL/R, nape…) or at points in its frame; a zone of its own's properties; one undo step.
- Numbers: `src/files/rules/objectHair.json`. Docs: [Objects › Hair and Head](../../engine/editor/objects-editor.md#hair-and-head).
  Tests: test/objectHairZones.test.js, test/assistantObjects.test.js.
- **Left**: no brush ring is drawn for the 🌱 brush on the stage (its size is the slider's); the mask is not shown tinted
  on the object while painting; built-in scalp, beard and brows zones take their length and colours from the groom's
  regions (a zone of its own has its own).

## Risks

- **The fragment budget** (88 500): stage 4 must remove the formulas in the same package that adds the texture read;
  if the bake does not match today's look closely enough to drop them, stage 5's cold has no room. Mitigation: stage 4
  measures the program's length first and reports it.
- **A texture unit more** (7 of 8 samplers; the 780M's 16 with shadows): the fallback is the trace map's spare band
  (no sampler), at the price of far figures keeping the default mask.
- **The default bake's edges**: 8 mm texels soften the chest band's and the belly line's edges; the shots of the gym
  man must look the same. Mitigation: bilinear read and the bake at the formulas' own points.
- **Regrowing the scalp's guides** when a hairline is painted moves every guide (a new seed); the user's guide edits
  are found again by their roots (12 mm), those on shaved skin dropped.
- **Rebuild time** while painting: the beard's cards 13–37 ms a build, the strands 95–160 ms: a stroke redraws at most
  every 120 ms (the groom's rule), the strands only when the stroke ends.
- **The sculpted head** draws only shells: a painted face zone there is shells (no cards) until the sculpted head
  gets cards.

## Open questions (with the default taken)

1. **Can hair be painted anywhere on the head?** Default: anywhere on the skin but the lips, the eyelids and the
   nostrils (hard excluded).
2. **Long face hair (a hanging beard past 8 cm)?** Default: capped at 8 cm in these stages; a hanging beard on guides
   and chains is a later item.
3. **Body hair's colour per zone?** Default: one body-hair colour for the paint (the head hair's, darker, or the looks'
   override); per-zone colours only on the cards.
4. **The groom's `body` region (the sculpt mode's body shells by bone)**: Default: kept, reading the same body masks,
   so the shells and the paint agree; retiring them is a later cleanup.
5. **Does the cold raise the head hair and the beard?** Default: no (only the body's short hair and the fuzz).
6. **Creatures and the dog head preset**: Default: creatures keep the groom's density brush (fill and thin already say
   where the coat is); the dog head preset is not covered.
7. **Mask resolution**: Default: 3 mm on the head, 8 mm on the body (a 256 × 128 chart texture), the object's groom
   cell on objects.
8. **The crowd**: Default: `personLooks.json` gains the face presets (goatee, chinstrap, sideburns) by weight in
   stage 2, so the streets show them.

**What became of them**: long face hair (question 2) grows with guide strands and swings on chains (WP-BEARDGROOM,
WP-HAIRCHAINS); the creatures and the dog head (question 6) got the same 🌱 block (WP-FURBRUSH); the crowd (question 8)
draws the face and body presets by reference (WP-CROWDHAIR); the eyeballs joined the excluded places (question 1,
WP-BEARDGROOM). The other questions were built as their defaults.
