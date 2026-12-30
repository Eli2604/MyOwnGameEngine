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

- `fig.setLooks({ ...looks, age })` sets the skin and the face. The body's shape follows only where a caller applies
  `ageBody(baseBody, age)` (it changes the meshes, which costs a sculpt): human.html's `lab.age(years)` does this.
- human.html: `&age=<years>` on the address; the right pane's Age slider is in years (it moves the looks live while
  dragged and sets the body when let go).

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

## Limits

See [known limitations](../known-limitations.md#age-and-skin-feat-455).
