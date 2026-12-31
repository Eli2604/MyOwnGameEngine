# Age on every part, and skin by region

How a person's age reaches his face, neck, body, hands and feet, and how his skin is set by region and age so that it
does not look like plastic (FEAT-455, WP-AGESKIN). The body's skin detail (veins, tendons, scars) is in
[body.md](body.md#skin-detail); the face's wrinkles and the ICT head in [hair-and-faces.md](hair-and-faces.md).

## One age for every part

The stored age is a share of the adult line (sim/ageYears.js: 0 at 18 years, 1 at 85, up to ~1.97 at 150). A person
has it in two places: his looks (`looks.age`, the Face tab and human.html's slider) and his body's skin
(`body.layers.skin.age`, the Body tab). sim/ageLook.js reads one of them for every part: `storedAgeOf(looks, body)`
takes the body's skin age where it is set, else the looks' age.

Before, the body's skin read only the body's own age, so the face's and human.html's age left the skin, the neck, the
face's skin and the feet unchanged; only the hair's grey (the looks' age) and the hands' relief (it fell back to the
looks' age) followed it.

src/files/rules/ageLook.json holds curves of `[years, amount]` knots, each 0 for a young adult:

| Curve | What it drives | Where |
|---|---|---|
| `skin` | The skin's age (`uSkL.z`): blotches, crepe, drier skin, the joints darker, the cheeks redder, less oil | operator/sculptLayers.js `applyAge` (body, neck, feet and the ICT head through the same uniforms), operator/handSculpt.js (the hands' relief) |
| `face` | The face's sliders: thinner lips, the corners down, hooded lids, thinner brows and lashes, the neck's cords; the brows' hair thinner | sim/ageLook.js `ageFace` in operator/rig.js `applyFace`; `browThinOf` in sim/groom.js |
| `shape` | The body: fat to the belly, hips and face, less on the arms, thighs and buttocks; less muscle and definition | sim/ageLook.js `ageBody` |
| `posture` | A stoop and the head forward | `ageBody` through sim/bodyDesign.js `setPosture` |

The face's sag and wrinkles were already by age (headShape.json `age`, faceWrinkles.js); they now come with the rest.

### Using it

- `fig.setLooks({ ...looks, age })` sets the skin, the face and the body's shape. One code path for everyone
  ([FEAT-468](../../plans/PLAN.md#feat-468), WP-PEOPLEREAL, the user's 812): the Rig, an agent's looks, the crowd and
  human.html's slider all go through `bodyAtAge(givenBody, looks)` (sim/ageLook.js), called by
  `OperatorFigure.bodyAt` (operator/rig.js) from `setLooks` and `setBody`. The figure keeps the body it was given
  (`fig.bodyGiven`) and draws the aged one (`fig.body`), so a younger age goes back.
- **Cached, shared by a crowd**: the shape is taken at the rules' `body.stepYears` (5: ageLook.json), so 73 and 76
  share one aged body object, and one flesh bake. The skin's age stays exact. A body with its own skin age (one saved
  aged, or `ageBody` by hand) is taken as aged already, never aged twice; a young age (no shape, no stoop) leaves the
  body as given. The body is built at every rung as before; nothing new is drawn, so detail by rung is the body's own.
- human.html: `&age=<years>` on the address; the right pane's Age slider is in years (it moves the skin and face live
  while dragged, the figure's `ageHold` keeping the shape, and reshapes the body through the same path when let go).

## Skin by region

src/files/rules/skinLook.json, written into the GLSL by render/skinLook.js and ported to WebGPU from the same numbers
(render/tslSkin.js `skinLookBase`, `skinLookFace`; render/tslFigure.js, render/tslFace.js, render/tslMaterials.js).

What made the skin plastic: one specular level everywhere (three's dielectric F0 0.04, above skin's ~0.028) at one
roughness, nothing drier on the cheeks or oilier on the T-zone, the pores and fine lines faded out past ~0.15 m with
nothing between them and the 2 cm mottling, no darker skin under the eyes or at the elbows and knees, and a
per-pixel hash speckle.

What it does now:

- **Oil**: the skin's specular × 0.72 everywhere (direct light: skinA6.js `specularBRDF*=sOil`; the environment:
  shader.js `indirectSpecular*=…*sOil`; WebGPU: tslSkin.js `skinDirect`, `skinIndirect`), more on the forehead, nose
  and chin, less with age.
- **Face regions**: eight mirrored ellipses (forehead, nose, chin, cheeks, under the eyes, the nose's wings, ears,
  temples), each with an oil, dry, red and dark weight. Dry is rougher, oil smoother, dark darkens under the eyes
  (more with age), red is the flush's map (the seed's flush, effort, heat and age redden it). On WebGL the regions are
  a uniform array (`uSkG`), not program text.
- **Breakup**: the roughness broken at a ~4 mm scale that still shows at 0.5-4 m, from skinShade 2 (the low tier) on.
- **Mottle**: the colour uneven at the hand's scale on every tier.
- **Joints**: the elbows and knees rougher and darker, more with age.

`faceRegionsAt(h)`, `jointAt(rg, t)` and `oilAt(w, age)` give the same values in JS (test/ageSkin.test.js).

## Old age that reads as old (WP-AGESKIN2)

The lead's shots at 75 after WP-AGESKIN: grey hair, thinner brows, forehead lines and faint crow's feet, pores and less
shine, but the face still read young: almost no jowls, nasolabial folds, eye bags or drooping lids, the lips barely
thinner, no age spots, shallow lines. Stage 2 adds an **old** ramp that is 0 at 45 years and under, so 20 and 45 stay as
they were:

- **The face's shape** (ageLook.json `curves.old`, 0 to 50 years, and `old`: sliders added by sim/ageLook.js `ageFace`
  over the face curve's): more sagging (headShape.json `sag`, now six pulls: the jowls down and out over the jaw's line,
  the eye bags fuller, the cheek's pad down and forward beside the nasolabial fold, the skin under the chin; its age's own
  `k` 0.8 → 0.9), a softer jaw (`doubleChin`), hooded lids and a narrower opening, lower brows, thinner lips with the
  corners down, the lips' upright lines deeper and the lips drier and paler (`lipLines`, `lipChapped`).
- **The lines** (face.json `wrinkles.old`, by the skin's old ramp kO): the forehead's, the crow's feet's and the folds'
  rest weights up, the relief deeper (`deeper`), the forehead's furrows wider (`sharp` less), the crow's feet reaching in
  under the eyes over the eye bags (`crowX`, `crowDown`, `crowH`; the eyes' clearing still keeps them off the lids).
- **The skin** (skinLook.json `old`; kO = smoothstep(`old.ramp`, his skin's age)): age spots (sparse brown patches, every
  skin part), the colour more uneven (`mottle.old`), the under-eye and the temples darker (`face.dark.old`), the thin skin
  (the regions' `thin` weight: the temples, under the eyes; the backs of the hands) paler and bluish.

The plastic look at 1.5 and 4 m: the 4 mm roughness breakup (WP-AGESKIN) is finer than a pixel at 4 m, so the highlight
read as one even sheet there. The specular's strength (the oil) is now broken at ~3 cm too (skinLook.json
`breakup.oil`: one value noise, every tier), so the sheen varies over the face at 4 m.

`oldOf(kA)` and `thinAt(h)` (render/skinLook.js) give the ramp and the thin weight in JS; `wrinkleMasks`,
`wrinkleWeights` and `wrinkleLines` (operator/faceWrinkles.js) take kO as their last argument (0: as before). The WebGPU
port reads the same numbers (render/tslSkin.js `skinLookBase`, `skinLookFace`; render/tslFace.js's wrinkles).

## Wrinkles as creases, the hairline without speckle (WP-AGESKIN3)

The lead's shot at 75 and 0.5 m after WP-AGESKIN2: the forehead's lines and the crow's feet were even, parallel stripes,
red and bluish-white like a striped band; the grey hairline a salt-and-pepper speckle. The age spots and uneven tone read
right and are kept.

**Why the stripes were red and bluish-white.** The skin's light lights the red channel by the normal before the fine
relief (operator/shader.js `sN0`, from `shM`: the light under the skin blurs the pores away) and green and blue by the
normal after it (`sh`). The wrinkles' relief went into `sh` only, so on each line the side turned from the light lost its
green and blue but kept its red (a red stripe) and the side turned to it gained them (a bluish-white one). WP-BODYFIX had
fixed the same fault for the bones and veins (skinRelief.json `redFollow`). WP-AGESKIN2's `old` weights made the lines deep
enough to show it. And the lines were one cosine: evenly spaced, parallel copies.

What a line is now (operator/faceWrinkles.js, face.json `wrinkles`; WebGPU render/tslFace.js, its red share into
tslMaterials.js `n0`):

- **Shading, not paint**: its relief in the red's normal too (`crease.redFollow` 0.8 of it: a little softer in red, as the
  light under the skin rounds it); its cross-section a fold with a low lit ridge each side (`crease.ridge`, `wide`); the
  colour darker only in the fold and only a little (`dark` 0.18 → 0.09); the specular less in the fold (`crease.spec`: its
  occlusion, on `sOil`).
- **Varied** at the close and near rungs (uSkM.z not 1; the far rung keeps the regular lines and none of the variation): a warp of
  sines bends the forehead's lines and the crow's feet (`vary.warp`, `bend`: the spacing and the curve vary), and each line has
  its own wave along it, its rate and phase from a hash of the line (`vary.lenF`, `len`): broken lines of their own lengths
  and depths. Sines and a hash, not value noise, and one crease call a pixel (the forehead's above, the crow's feet's below):
  the figure's program inlined is at FXC's ceiling (shaderCompile.json `maxInlined`, test/figureCompile.test.js).
- **The crow's feet fan** out from the eye's outer corner (`fan.c`, `rays`, `sharp`, `lenF`), a gap level with the corner
  (`phase`) and fading in from 9 to 14 mm out (`r0`), so none lies on the lids or the squint's skin by the corner; where they reach in under the
  eye (the old mask, `old.crowX`) they are shallower (`fan.under`): fine, short lines.

The weights by age and expression are as before, so 20 and 45 keep their faint lines; they are drawn by the same crease.
JS mirrors: `crease`, `wrinkleMasks(…, vary)`, `wrinkleLines(…, vary)`, `wrinkleShade`.

**The hairline**: human.html's WebGL frame has MSAA, so the hair cards' edge was alpha to coverage, which the GPU dithers
over a fixed pattern at partial coverage. The coverage is sharpened to its own pixel first (hairCards.json
`alpha.edge.crisp`); see [hair-and-faces.md](hair-and-faces.md) ("The hairline without speckle").

## Soft hair again, the crow's feet as fine creases (WP-HAIRSOFT)

The lead's shot at 75 and 0.5 m after WP-AGESKIN3 (WebGL): the hairline's speckle gone and the forehead's creases reading
well (kept), but the short grey hair hard, chunky, opaque white shards with jagged outlines and dark gaps of scalp between
them, and the crow's feet still a comb: a row of short, parallel, evenly long dark strokes.

**The hair**: see [hair-and-faces.md](hair-and-faces.md) ("Soft strands again"): a card's coverage ramp is at least
`alpha.edge.crisp.soft` wide, and the cap under short hair is shaded as the hair's roots (`cap.open`).

**The crow's feet** (face.json `wrinkles.fan.old`; operator/faceWrinkles.js `wrinkleMasks`, `WRINKLE_GLSL`; WebGPU
render/tslFace.js): by the skin's old ramp `kO` (0 at 45 and under, so 20 and 45 are as before), the angle's scale is
`rays × (1 − kO × (fewer + curve × r))`, r the distance from the eye's corner:

- **fewer** rays (×0.7 at the corner) and **finer** (`sharp` + `old.sharp` × kO: the profile's power 6 → 16);
- **curving apart**: further out the rays are further apart, so the upper ones bend up towards the temple and the lower
  ones down onto the cheek (`curve` 1/m);
- **each its own length**: the noise along a ray slower (`lenF` 160 → `old.lenF` 55 by kO), so a ray's stretch of it
  differs from its neighbour's: one fades out near the corner, the next reaches far, another starts out from it (a break),
  and their depths differ. No branching as such (see the limits).
- **mostly shading**: the colour as every line's (`wrinkles.dark`, slight).

The figure's program has no room to spare (the fragment at 87 874 of 88 000 characters; inlined 161 741 of 162 000), so the
room was made first without changing what is drawn: the eyes' clearing (`wc`) multiplied once over the lines' sum rather
than into each mask, the corner's distance (`wr`) and the frown's and procerus's depth fade (`zF`) each worked out once.
After it: 87 896 and 161 763.

## Folds by the expression's action units (WP-FACEFOLDS)

FEAT-463 stage 2 with FEAT-287, after the reference bust (its skin's fold strength driven each frame per side by FACS-like
weights): the expression's lines deepen with the face's **action units**, each side its own, and fade at rest to the age's
own lines.

- **The action units** (operator/faceWrinkles.js `foldAUs`, face.json `wrinkles.folds.shapes`): at the close rung from his
  own ICT head's expression shapes as mixed (the pose's rows, the emotions', speech: everything that moves his face), each
  the largest of its shapes × a factor, `_L` on his left (head-local x > 0) and `_R` on his right: **inner** and **outer**
  brow raisers (AU1, AU2), the **brow lowerer** (AU4), the **cheek raiser** with the squint (AU6), the **smile** (AU12), the
  **upper lip** raised (AU10) and the **nose wrinkler** (AU9). At the near rung (the shared still copy of the head) from the
  pose (`poseAUs`: both sides alike, as before); past `folds.rung` (1: the near rung) none: only the age's lines.
- **The lines they drive** (`foldWeights`, three vec4s in the head's `uWrk`: his left, his right, the middle): the
  forehead's lines by the outer brow raiser on each side and the inner in the middle (and the inner bows them up, the
  worried omega); the frown's "11" and the procerus by the brow lowerer (the larger side); the crow's feet by the cheek
  raiser and the smile; the nasolabial fold by the smile, the upper lip and the nose wrinkler; and the **nose's lines**
  across the bridge's sides (the "bunny lines", face.json `wrinkles.nose`: a patch on each side of the bridge, lines
  falling outwards) by that side's nose wrinkler, the procerus a little too.
- **Worked out on the CPU** (operator/rig.js `updateFace`, every frame, 12 numbers a figure): the shader reads no pose of
  its own for the lines any more (uFB, uFG, the A6 splice that took the larger of the pose's and the shapes'), so the
  per-side weights cost the figure's program nothing: its WebGL fragment **87 972 → 87 796** characters of 88 000
  (test/bodyFix.test.js), the Rig's program **95 895 → 95 719** characters and **161 852 → 161 697** inlined of 162 000
  (test/figureCompile.test.js), with the nose's lines added. No new texture read, no vertex output (WebGPU's figure
  outputs as they were). WebGPU's head (render/tslFace.js) reads the same three vec4s (`U4At('uWrk', i)`).

Tests: test/faceFolds.test.js.

### Folds that read as skin (WP-FACEFOLDS2)

The lead's shots (human.html `?expr=disgust` and `?expr=frown`, `&dist=0.5&age=70`, WebGL2) showed the folds working but not
reading as skin. Three fixes, the same on WebGL (operator/faceWrinkles.js) and WebGPU (render/tslFace.js):

- **The nose's lines** were a dense, even hatching (a cosine at 2.5 mm over the whole bridge). Now a few creases: a crease's
  cross-section (`wrinkles.crease`, the one the forehead's and the crow's feet's lines have) about every 3.7 mm
  (`nose.freq` 270 cycles a metre), level over the bridge and curving down outwards (`nose.bow`: y + bow × x²), 2 to 4 a
  side within the patch (`nose.c`, `nose.r`), each with its own breaks and depth along it at the close and near rungs
  (`vary.len`, `nose.lenF`) and bent by the warp (uneven spacing).
- **The crow's feet** on his right were stair-stepped, blocky bands. Cause: no line had a fade for its own pixel size.
  The old crow's feet's power (6 + 10 at 75) made them thinner than a pixel at 0.5 m, and a sub-pixel crease, its relief
  turned into a normal from the 2 × 2 pixels' derivatives (shader.js `bumpN`), steps from block to block. The fixed
  `aF(300)` fade only began further away. The side that lit at a grazing angle showed it. The warp of sines (`vary`) was
  also by x, so the two sides had different patterns. Now the crease (`wkC`, TSL `fold`) takes its phase's rate g (cycles
  a metre: the forehead's freq, the crow's feet's rays over the distance from the eye's corner, the nose's freq, each plus
  `crease.warpRate`). With d = gFw × g, its power is at most `crease.aa[0]` / d² (no crease thinner than its pixel), and
  its depth fades out from d = `aa[1]` to `aa[2]`. The warp is by |x| off the forehead, so both sides are alike; the
  forehead keeps x, so it has no kink in its middle.
- **The frown's "11"** were long, even, straight bars. Now each is deepest in its middle and fades to both ends (a
  Gaussian along it, `frown.len`), bowed out at both ends (`frown.bow`: )( ), `frown.w` its width. **The procerus** was one
  hard dark bar across the nose's top. Now it is a band of the nose's soft creases: full within `procerus.h` / 2 of its
  y, gone at `h`, shorter sideways (`procerus.halfX`).

One crease a pixel still: the program has one `wkC` call, now in three parts (the forehead above `fore.y0` − 1.5 mm; the
crow's feet out past the middle of the gap between the nose's patch and their mask; the nose's and the procerus's lines in
the middle below), and the frown's lines are Gaussians as before. Sizes: the WebGL fragment **87 796 → 87 945** characters
of 88 000 (test/bodyFix.test.js); the Rig's program **95 719 → 95 868** characters and **161 697 → 161 813** inlined of
162 000 (test/figureCompile.test.js). No new texture read, no new vertex output.

The program's cache key is `operator-v29`. Tests: test/faceFolds.test.js (the WP-FACEFOLDS2 tests), test/ageSkin.test.js.

## Old age at rest, as in the photos (WP-AGESKIN4)

The user's check (827) at 75: "still looks quite young". The lead's shot (human.html?dist=0.9&age=75): a smooth face with
faint forehead lines, no folds at rest, no bags, jowls or hooded lids, full pink lips, an even skin with a few blotchy
patches. The user's two reference photos (a man of about 75 and one of 85 or more) were described and built from in general
terms. The figure's fragment program has no room (87 945 of 88 000 characters), so **the shape is in the geometry** and the
lines and tone are in the rules' numbers:

- **The old face's shape** (headShape.json `aged`, 12 pulls, built into the ICT head at rest and so into its near and far
  rungs: operator/ictHead.js ictRest, operator/ictFar.js farShape): the temples and the cheeks under the cheekbones hollow;
  **the nasolabial fold as relief**, a groove from the nose's wing to past the mouth's corner with the cheek's pad bulging
  over it beside it; **the marionette lines**, a groove from the mouth's corner down towards the jaw, with the jowl beside
  them; the upper lids **hooded** (the skin above the crease moved down over it) and the brows' tails lower; the eye bags
  fuller with a hollow under them (the tear trough); the eyes reading a little sunken by the hollows round them (the eyeballs never moved: test/headShape.test.js); the nose longer
  and larger, its tip down; the ears larger and longer. Its value comes from a new curve, ageLook.json `curves.aged` (0 up
  to 55 years, 0.65 at 75, 0.88 at 85, 1 at 95), through `ageFace` (the rules' `aged` section), so 85 and over read older
  than 75 while `sag` is already at its full 1 by 75. `"sculpted": false` keeps it out of the sculpted head's uniform (sim/headShape.js HS_KEYS) and vertex
  program (only the fallback before the ICT head is read; ~4 100 characters of vertex text it would have cost).
- **The old sliders stronger** (ageLook.json `old`): hood 0.35 → 0.5, brow height −0.2 → −0.3, lips −0.35/−0.3 → −0.45/−0.4,
  the mouth's corners −0.25 → −0.4.
- **The lines at rest** (face.json `wrinkles.old`): forehead 0.45 → 0.9, crow's feet 0.55 → 0.8, nasolabial 0.5 → 0.9, depth
  `deeper` 1.4 → 2.4: deep furrows and folds at rest, not only in expressions.
- **The skin** (skinLook.json): the mottling finer, softer and fainter (`mottle` f 9 → 14, e 0.35-0.85 → 0.2-0.9, k 0.5 → 0.4,
  old 0.8 → 0.5) and the age spots smaller, fewer and lighter (`old.spots` f 30 → 60, e 0.68 → 0.7, a lighter brown): an even,
  natural unevenness, not patches; the ~1 cm age blotches of skinDetail fainter (operator/skinShader.js, render/tslBody.js:
  .45 → .25) and its crepe coarser (.00005 → .00008); ruddier (`face.red.age` 0.8 → 1.2: the cheeks', the nose's and the ears'
  red map) and darker under the eyes (`face.dark.age` 0.15 → 0.3, so it goes on darkening to 90; `old` 0.3 → 0.45).
- **The brows** (ageLook.json `brows`; sim/ageLook.js `browAgeOf`, sim/groom.js, operator/hairCards.js browCardArrays): by
  the old curve longer (× 1.3) and a share (12 %) of long stray hairs, 1.8 × as long and turned up to 0.5 rad off the brow's
  line. The random draws for the strays happen only where there are some, so a younger man's brows are the same cards. The
  scalp hair is untouched.
- **The light through the skin** (the user's answer 813, skin.json `sss.strength`): × 0.82 (0.48, 0.41, 0.28 → 0.39, 0.34,
  0.23), against the plastic look (the post-process SSS on high and ultra, WebGL and WebGPU).
- **The nose's and the procerus's lines** (the lead's shots after WP-FACEFOLDS2: a small patch of hard, stacked short
  dashes with bright edges, like a stencil): softer creases by numbers only (face.json `wrinkles.nose`: sharp 5 → 3, freq
  270 → 200, weight 0.9 → 0.6, procerus 0.5 → 0.35, the patch a little smaller so they fade before its edge;
  `brows.procerus`: h 0.0055 → 0.0065, a longer fade; down 0.7 → 0.5).

20 and 45 are unchanged: the aged curve is 0 to 55 years and the old one to 50, and the skin's old ramp kO is 0 at 45. The
fragment program after it: **87 945 → 87 942** characters (test/bodyFix.test.js), the Rig's **95 868 → 95 865** and **161 813 →
161 810** inlined (test/figureCompile.test.js); the vertex stage as before (32 959). The cache key is `operator-v30`.
`browAgeOf(a)` (sim/ageLook.js) gives the brows' age in JS. Tests: test/ageSkin.test.js (the WP-AGESKIN4 tests).

## Spots, not discs; creases, not stripes; 90 older than 75 (WP-AGESKIN5)

The lead's shots after WP-AGESKIN4 (human.html?dist=0.9&age=75 and &age=90, WebGL2, the default man) showed three faults.

**Large orange-tan discs** 2-3 cm across, hard-edged, on the nose's bridge, the cheeks, temples, forehead, chin and the backs
of the hands, like dabs of make-up. **Cause: the age spots** (skinLook.json `old.spots`, render/skinLook.js
SKIN_LOOK_COMMON). They were a value noise at 60 cells a metre, cut over a narrow band (0.7 to 0.8). Where that noise passes
0.75 it makes blobs about 0.9 of a cell across (~1.5 cm), and neighbouring high corners merge into 2-3 cm. The band was
only 0.1 of the noise wide, so the edges were hard, and every blob reached the full tint (blue × 0.6, which reads orange).
Under them were skinDetail's ~1 cm age blotches (operator/skinShader.js), also hard-edged and orange. The mottle (7 cm,
faint) was not the cause. Now:

- **Age spots as solar lentigines**: 150 cells a metre (cells of 6.7 mm: spots ~3-7 mm, the largest ~1 cm, about 0.18 a
  cm², some 50 on a face). The band is wide (`e[0] − more × kO` to `e[1]`: 0.73 to 0.95 at 75), so the edges are soft and
  most spots are light; only a few reach the full tint. The tint is browner and less orange (0.8, 0.72, 0.66). More and
  larger with age: the band's foot goes lower by `more` × kO (0.70 at 90).
- **By distance**: the spots' noise is band-limited to the pixel (shader.js `vA`): where its cells are under ~3 pixels it
  goes to its mean, below the band, so there are no spots from ~2 m off, the same at every rung. The close rungs show them.
- **skinDetail's blotches** are now a fine, low-contrast mottling: soft (smoothstep .62-.8 → .4-.9) and a neutral brown
  (.82, .7, .58 → .9, .86, .82), at most ~4 % darker. WebGPU: render/tslBody.js, the same numbers.

The spots are on every skin part alike (the face's sun-exposed regions are not favoured: see the limits).

**The forehead's lines read as painted red-brown stripes.** WP-AGESKIN3 put a line's relief in the red's normal at
`crease.redFollow` 0.8. With WP-AGESKIN4's deep old lines (`deeper` 2.4), the fifth the red did not see was enough to show
again. On each line's side turned from the light the green and blue darkened by the relief but the red did not: a red band.
The fold's own darkening (`dark` 0.09 × up to ~1.4) added a brown band. Now `redFollow` is 1 and `dark` 0.05: the line is
its relief's shading (a darker groove with a lit lip, the same in every channel), with only a faint darkening in the groove.
The light under the skin still softens it (shader.js sSSS's wrap, the post-process SSS). WebGPU reads the same numbers
(render/tslFace.js `WRINKLE_RED`, `W.dark`).

**90 looked like 75.** The skin's old ramp kO (smoothstep(0.3, 0.85) of the skin curve, 0.85 at 75) was full by 75, and
everything old in the skin and the lines followed it: the spots, the mottle, the under-eye's darkness, the thin skin, the
forehead's, crow's feet's and nasolabial lines' rest weights and depth. `sag` is also full by 75. Now:

- **The ramp ends later**: ageLook.json's skin curve is 0.78 at 75 (was 0.85) and skinLook.json `old.ramp` [0.3, 1], so kO
  is ~0.77 at 75 and 1 at 90. 45 and under is still 0 (the skin curve's 0.25 there is under 0.3).
- **Everything kO drives × 1.3**, so 75 reads as before and 90 about 30 % older. face.json `wrinkles.old`: fore 1.18, crow
  1.04, naso 1.18, deeper 3.1, sharp 6.5. `fan.old`: fewer 0.35, curve 8, sharp 12, lenF 30. skinLook.json: mottle.old
  0.65, thin's tints, face.dark.old 0.62, face.red.age 1.3 (for the lower skin age at 75). At 90 the forehead's relief at
  rest is ~1.5 × 75's (the weight and the depth; the face's age `ag` rises too). The skin under the eyes is darker (0.92
  against 0.71 over its base), and there are more spots, darker. The crow's feet's reach under the eye (crowX, crowDown,
  crowH) was raised less than × 1.3, so they never come in over the nose's side: 75's are a little shorter.
- **The old face's shape on past 75**: headShape.json `aged` × 1.25 in every pull, and ageLook.json's aged curve ÷ 1.25 up
  to 75 (0.52 at 75, 0.8 at 85, 1 at 95). 75 is as before (0.65 of the old full shape); 90 is ~1.13 of it (was 0.94). That
  gives deeper hollows, the folds and marionette lines, heavier hooded lids, fuller bags over deeper tear troughs, more
  jowl, a longer nose. The thinner lips and hooded lids of the sliders (ageLook.json `old`, by the old curve) already rise
  from 75 to 90. The baked figure parts are unchanged (`aged` is not sculpted: scripts/bakeFigureParts.mjs wrote the same
  parts).

20 and 45 are unchanged (kO, the old curve and the aged curve are all 0 there). Sizes: the WebGL fragment **87 942 → 87 953**
characters of 88 000 (test/bodyFix.test.js); the Rig's **95 865 → 95 876** characters and **161 810 → 161 936** inlined of
162 000 (test/figureCompile.test.js: the band-limited spots inline `vA`'s fade). The vertex stage and WebGPU's vertex
outputs are as before. The cache key is `operator-v31`. Tests: test/ageSkin.test.js (the WP-AGESKIN5 tests).

## Brows of hairs, soft folds, a feathered hairline (WP-BROWHAIRS)

Round 423, [FEAT-455](../../plans/PLAN.md#feat-455). The lead's close-ups after WP-AGESKIN5 and WP-HAIRLINE
(human.html `?expr=frown&dist=0.5&age=70`, `?dist=0.9&age=75` and `&age=90`): the ageing reads, but three things looked fake.

**The brows were flat painted arcs.** The brows were already single-hair cards at the close rung on high and ultra
(operator/hairCards.js `browCardArrays`, hung on the skin's vertices so they follow the brow raise and the frown). But the
skin's painted band under them (operator/garment.js skinSurf: the brows' colour mixed in at .55 to 1 of it) was as dark as
the hairs, so at 0.5 m the hairs vanished into a stroke. Now:

- **The paint by distance** (operator/browPaint.js `browPaintUnder`): while his brow cards are drawn, his ICT head's own
  material reads its brows coloured (`uFX[8].z` 1) in a colour `hairCards.json brows.under` (0.3) of the way from his skin's
  colour to the brows'. The band is a faint shade under the hairs. No shader code and no new uniform: these are the face
  sculpt's own brow colour slots, written each frame while the cards show (rig.js `applyFace` sets them again when his face
  changes). Further away (no cards: the near rung's shared head, the far rung, medium and lower) the band is his face's own,
  the full tint. WebGPU paints no brows on the skin (render/gpuPath.json notPorted): there the cards were already the brows.
- **Thinner with age**: the drawn count × `browShare` (the groom's brows' density, thinned by ageLook.json `brows.thin`,
  over the full brows' × `brows.thinFull` 0.9): every card to 45, 86 % at 70, 76 % at 90. The cards are a random prefix, so
  fewer means sparser, not shorter.
- **Greyer, salt and pepper**: ageLook.json `brows.grey` × the old curve (0.32 at 70, 0.45 at 90) of the hairs take
  `greyCol` (a pale grey). The rest keep the groom's brows' colour (already greying by age).
- **A few long wiry hairs**: the old man's strays (WP-AGESKIN4's `stray`, `strayLen`) are wiry (`hairCards.json brows.wiry`):
  × 1.35 as thick, tilted 0.35 rad more and up to 2.2 mm more off the skin, curling to a side (`curl` × their length × t²),
  most of them pale.

The random draws for the grey and the wiry curl are taken only where there is grey or a stray, so a young man's brows are the
same cards as before.

**The forehead's and the frown's lines read as cut grooves.** Each forehead line's cross-section is c^sharp with a low ridge
each side (face.json `wrinkles.crease`). At `fore.sharp` 10 − `old.sharp` 6.5 × kO it was a groove 1.4 to 1.9 mm wide at half
its depth and 1 to 2 mm deep at rest (× 1.4 in the bump), with walls of 55° to 65°: a thin dark wall and a thin lit one, a
cut. The data are now tuned; the shape code is unchanged:

- `fore.sharp` 10 → 3, `old.sharp` 6.5 → 1.6: 2 to 3 mm wide at half depth, the profile near a sine between the lines. Each
  fold is a rounded roll lit on its upper side and shaded softly below. The groove is a soft dip.
- `old.fore` 1.18 → 0.7 (75's rest weight 0.9 → 0.54): about 0.65 of the depth, walls of 25° to 45° at 75 to 90. The depth
  still rises with age (kO and `deeper`; 90 is ~1.5 × 75's relief) and with the brow raise (`fore.brows`).
- The frown's "11" (`frown.w`) 1.2 → 2 mm: a gaussian groove whose walls are 0.6 of their old slope.

WebGL and WebGPU read the same numbers (render/tslFace.js `fold`). The fragment is **87 953 → 87 948** characters of 88 000 and
the Rig's **95 876 → 95 871**, **161 936 → 161 931** inlined (only shorter literals). The cache key stays `operator-v31`.

**The hairline was a straight cut.** WP-HAIRLINE's band was 11.5 mm, with a ± 2 mm unevenness at 45 cycles a metre (a 22 mm
wave). Over a 2 to 3 cm stretch of forehead that reads as a smooth line. Now (`hairCards.json strands._4`):

- **Feathered over ~18 mm**: `hairline.band` and `capUnder.band` [−3.5, 14] mm. The strands' and the cap's density and the
  strands' length fall off together. Lone hairs reach a little further out (`front` −7.5 mm, `lone` 0.2).
- **A more irregular line**: `noise` ± 3.5 mm at 32 cycles a metre, the strands' finer noise 1.8 mm and the cap's
  `capUnder.noise` [2, 0.7] mm.
- **By age**: the temple corners recede further (`recede.mm` 6 → 9 mm). The middle comes forward as they go
  (`recede.peak`: 4 mm × the same years' ramp × a bump round the front of 0.16 rad, operator/hairline.js `peakOf`), a widow's
  peak, about 3.6 mm at 75.
- **Fine vellus hairs in front** (`hairline.vellus`, operator/scalpStrands.js `vellusTris`): every 20th strand of each level's
  prefix is rooted on the bare skin from 13 mm in front of the line to the line. That is the forehead and temples: at most
  1.5 rad round the head and at least 3 cm up, never the brows or the sideburns. They are kept denser towards the line
  (`floor` + (1 − `floor`) × the band), 1.5 to 4.5 mm long along their nearest guide's lie, × 0.4 as fine, and pale
  (0.45 of the way to `paleCol`). They lie 0.3 mm over the skin (`lift`) and at most 0.6 mm more (`out`). Their highlights'
  share is 0.4 (`aLay.w`, which is also how the tests tell them apart). There are ~380 at ultra.

All of this is detail by distance with no Graphics switch. The brow hairs, the strands and the vellus hairs are the close
rung's (high and ultra for the brows; the strands from medium). Further away the painted brows and the cards and shells are as
before. Nothing in the figure parts is sculpted from these (scripts/bakeFigureParts.mjs not needed). **Tests:**
test/hairStrandsLine.test.js (the WP-BROWHAIRS test; the band 12-20 mm), test/hairStrandsClose.test.js (the vellus hairs left
out of the over-the-cap checks), test/ageSkin.test.js (75's forehead weight 0.54). **Bench shots that change:** human.html
`?expr=frown&dist=0.5&age=70`, `?dist=0.9&age=75`, `&age=90`, `?age=75&dist=0.5`, `?expr=disgust&dist=0.5`, on WebGL2 (the
brows, the folds, the hairline) and WebGPU (the folds, the hairline, the brows' grey and wiry hairs), high and ultra; the
forehead's folds at every rung and age (wider, softer, a young man's raised brows too); past 1.6 m the hairline as before.

## The aged body everywhere, its bakes kept whole (WP-FIXPEOPLE)

Since FEAT-468 (WP-PEOPLEREAL) a figure whose looks carry an age is drawn with that age's body (sim/ageLook.js bodyAtAge), so
almost every person is drawn on a flesh bake of his meshes (operator/sculptLayers.js makeBaked; userData.fleshOf its base).
Code that assumed the average man's meshes broke in four places; fixed where the behaviour was wrong:

- **A bake keeps what its base says of itself.** makeBaked copies the base's userData (then fleshOf): an aged man's hands lost
  digitsRigid and digitOwn on the bake, so operator/handSculpt.js handsMesh did not shape them for his hands and
  figureDetail.js fineSkin did not skin them to his digit bones (his nails on the finger's middle bone, dark close up; the
  backs of the joints folded inside out). Now his hands are shaped on his bake (the bake is the shaped mesh's shapedFrom).
- **A figure gone lets go of his bakes.** OperatorFigure.dispose calls sculptLayers.js fleshRelease: before, a disposed figure
  held his bakes for good, so past FLESH_BUDGET designs ever made (every age step of every build counts) each new figure was
  drawn on the average body's meshes and his ICT neck no longer covered his own.
- **The collar's ring fit within reach both ways** (sim/clothDrape.js ringFit): a collar vertex is moved only to a face of
  the neck within garments.json ring.reach of it, inward as well as outward. An old heavy man's thinner neck under a
  person's head left the ring's axis (its vertices' centre) by the neck's side: the ray crossed only the neck's near side
  and the collar went 4 cm in.
- **His bare set under his clothes** (operator/rig.js setBare, operator/clothFigure.js bareOn): a blank person's kit takes
  his shemagh off, and when the seaman's bare set came in after his garments, it replaced the bare body under them (his
  armour 5 cm off his heavy body). Now it becomes the base the bare body is put over again; bareOn builds his set over his
  own (a prototype, not a copy of its own keys), so a bare set's inherited meshes (his weapons, his kit) stay. setBare
  then settles his cloth at once (cloth.update(0), as a new ClothRig does): bareOn's retake leaves the cloth's mode unset
  till its next update, and the bare set comes in between frames, so one frame was drawn with his garments neither far
  nor baked (WP-RUNGSTEADY: test/rungSteady.test.js, the testudo's Legionary far → - → far).

**Tests:** test/handFingers, kitFix2, neckSeam (its figures disposed after each is measured), garmentJoins, armouryDress.
Two stale expectations brought up to date: test/fabricSkin.test.js (the skin's declaration `float sSSS,sOil;`, WP-AGESKIN)
and render/tslFace.js FACE_GLSL_NUMBERS.flushMix (the age term from skinLook.js SKIN_LOOK_FLUSH_AGE, as garment.js writes
it: skinLook.json face.red.age 0.8 → 1.3 in WP-AGESKIN4/5). **Bench shots that may change:** an old person's hands close
up (shaped, the nails pale), the armoury's crusaders (the plate on their bodies), an old heavy man's collar.

## The skin's colour from its pigments (WP-SKINTONE, FEAT-477 point 7)

A figure's skin colour is no longer a fixed RGB per tone. It is worked out from three pigments: melanin, blood
(haemoglobin) and carotene. The light model is a two-layer Kubelka–Munk model, after Donner & Jensen 2006 ("A Spectral
BSSRDF for Shading Human Skin") and Jimenez et al. 2010 ("A Practical Appearance Model for Dynamic Facial Color"): an
epidermis slab (melanin, its eumelanin share rising with the amount, carotene, a baseline) over a semi-infinite dermis
(blood, oxygenated or not). The published spectra are cited in `src/render/skinPigment.js` (Prahl's haemoglobin, Jacques'
melanin and baseline fits, CIE 1931 by the Wyman–Sloan–Shirley fit, D65). The colour is computed at load into a small
lookup table (32 melanin × 16 blood, an oxygenated block and a deoxygenated one; half float).

- **Tones.** skin.json `pigment.tones` gives each of light, medium, tan and dark its melanin, blood and carotene. Each
  lands within ΔE 2 of the swatch it replaces (test/skinTone.test.js). His face seed's flush (garment.js `faceOf` face2.z)
  scales his rest blood by ± `ruddy`/2.
- **Blood by region and state.** A low-res blood map (skin.json `pigment.map`: 10 head-local gaussians: cheeks, nose,
  nose tip, nose wings, ears, lips, chin, forehead, under the eyes, neck) gives each region its rest blood and its share of
  each state. The states: blushing (`uFE.x`, as before: the old blush number keeps its meaning), exertion/heat (stamina and
  an emotion's flush), cold (his body's chill: pale, blue lips, a red nose tip), fear (pallor) and anger. `FaceAnim.H`
  eases each over skin.json `pigment.states` rise/fall (`bloodStep`). Flushes add oxygenated blood (`global.flushOxy`).
- **WebGL.** The colour is worked out per vertex (`skinA6.js PIG_VERT`: the map loop, two table reads, `vPig`). The
  fragment reads `t=vPig`, and the old blush, flush and pale blends are gone (the figure's fragment 787 characters shorter).
- **WebGPU.** The same maths runs per pixel (`tslSkin.js pigmentColor`), because the vertex stage's outputs are full.
- **Scatter follows melanin.** The deep (red) share of the diffusion profile is scaled by the dermis's light under the
  epidermis, relative to medium (`deepRatio`, clamped to `scatter.kMin..kMax`). This sets each figure's pre-integrated
  table (8 melanin steps, one table read as before; `skinA6.js preIntTexture(mel)`) and the SSS pass's kernel strength
  per channel (`skinSSS.js sssToneScale`, the nearest figure's melanin; the same in tslSkinSSS.js).
- **Below the high tier** (no SSS pass, uA6.z 0) the pre-integrated row's curvature is floored at
  `preIntegrated.noSss` (40), so the diffuse still carries the scatter's colour, not grey.
- **Light through thin parts** (ears, nose wings) is tinted by his pigments (`transmitCoef`: the colour through
  `thin[0]`..`thin[1]` mm of his skin) and packed into vCurv.yzw.
- A ray-cast thickness bake (`skinA6.js bakeThinRay`) is written but not used at load: about 3–6 s against about 1 s for
  the vertex search, for a small change in the ears.

**Files:** src/render/skinPigment.js (new), src/files/rules/skin.json (`pigment`, `preIntegrated.noSss`,
`transmission.path`), src/operator/skinA6.js, garment.js, rig.js, faceAnim.js, shader.js, src/render/tslSkin.js,
tslMaterials.js, tslFigure.js, tslFace.js, skinSSS.js, tslSkinSSS.js, skinLook.js. **Tests:** test/skinTone.test.js (new),
skinA6, faceFix (blushing now by the pigment model), gpuVaryings, gpuNeckHair, wgpu3c, ageSkin, skin8.

**Known gaps:** blushing is more physical but subtler (on a light cheek green down about 25 %, red down too; on a dark one
it is barely visible). Pressure blanching is not done. The SSS kernel's melanin is the nearest figure's, not per pixel.

## Old age on the finished head (WP-AGEING, FEAT-483)

The user (2026-12-31), looking at an old head after FEAT-477's skin maps, subdivision and light: the wrinkles round the eyes
and on the forehead too strong; the skin overall not wrinkled enough; the sagging round the eyes missing.

- **Fewer creases** (face.json `wrinkles.old`): the forehead's rest weight `fore` 0.7 → 0.35 and the crow's feet's `crow`
  1.04 → 0.55. At 90 the forehead's rest relief is ~0.62 of before and the crow's feet's ~0.62, at 70 ~0.65. The depth every
  line shares (`deeper`), the nasolabial fold and the expressions' share (a raised brow, a smile, a squint) are unchanged.
  20 and 45 are as before (kO 0). No shader change: the numbers are literals of WRINKLE_GLSL and render/tslFace.js.
- **A fine crêpe all over** (skin.json `detail.crepe`, the regions' `q`; operator/skinA6.js `a6Map`'s fourth argument, WebGPU
  render/tslSkin.js `skinMap`'s `e`): where the micro-detail map is on (the close rung, skinShade 3), a third read of the same
  map, finer across than along (the tiles a metre × `stretch` [0.8 on x and z, 1.9 on y]: the furrows' cells drawn out into
  fine crossing creases, ~0.5 mm apart and ~1.3 mm long on the face), added to the map's height, cavity and roughness by the
  region's `q` × smoothstep(`age`) of his skin's age uSkL.z. That is 0 to 45 years, ~0.05 at 50, ~0.65 at 70 and 1 at 90.
  It is strongest on the neck and the rest of the head (`base` 1.4), the body with the backs of the hands (`body` 1.2) and the
  cheeks (0.9), and weakest on the forehead (0.45) and the nose (0.25). The read is skipped where the weight is 0, so a young
  man's skin costs what it did. `crepeAt(region, kA)` gives the weight in JS.
- **Sagging as shape** (headShape.json `ageSag`, `sculpted: false`; its value from ageLook.json `curves.ageSag`: 0 to 45 years,
  0.1 at 50, 0.55 at 70, 1 at 90, through sim/ageLook.js `ageFace`): eight pulls built into the ICT head's rest with `aged`.
  They are the upper lid's hood (the skin over the crease down and forward over the lid, more to the outside), the lid's outer
  third and the brow's tail down over the corner, the outer corner dropping, the bags forward over a tear trough and the
  lid-cheek junction, the jowls down and out, and the jaw's line softer. At 90 its own share is ~3 mm down at the hood, ~1.2 mm
  at the outer corner, ~1 mm down and ~1.2 mm forward at the bag, ~0.8 mm back in the trough and ~2.4 mm down at the jowl.
  The lids' margins move under 0.3 mm, so WP-EYES2's band under the lid (drawn from the lid's own model) still meets the lid.
  The eyeballs never move. The lashes move with the same pulls and the brow cards ride on the skin's vertices.
  Being in the rest head, it reaches every rung: the close copy refined by the butterfly's stencils (operator/headSubdiv.js;
  its originals are the unsubdivided head's, its new vertices their stencils), the near rung's shared copy and the far rung
  (operator/ictFar.js farShape). The expressions add their deltas on top as before. The sculpted head's vertex program and the
  baked figure parts are unchanged.

Sizes: the WebGL fragment 98 053 → 98 201 characters and inlined 166 313 → 166 888 (test/figureCompile.test.js; ceilings 99 200
and 168 000, not raised); the vertex stage is unchanged. Tests: test/ageing.test.js (new), test/ageSkin.test.js (75's forehead
and crow's feet weights 0.27 and 0.42), test/skinMaps.test.js (a6Tri's vec3 scale, the crêpe read).

## Limits

See [known limitations](../known-limitations.md#age-and-skin-feat-455).
