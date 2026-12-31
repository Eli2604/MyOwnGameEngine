# Weather and harm on the body

What the world does to a man's (and an animal's) body: the weather and the ground making him wet, muddy,
snowed on and sweaty, traces of what touched him up close, his weapon's kick, fragments and falling
masonry, and what can happen to a body (burning, crushed, thrown, severed, the senses dulled).
Siblings: [body.md](body.md), [hair-and-faces.md](hair-and-faces.md), [clothes-and-kit.md](clothes-and-kit.md),
[magic.md](magic.md) (invisibility and aimed spells), [combat-and-weapons.md](combat-and-weapons.md).

## Weather on body, hair, fur and clothes

Simulated, not painted: each figure's 18 regions (operator/sculptLayers.js `WX_REGIONS`; head, neck, chest,
belly, back, seat, upper arms, forearms, hands, thighs, shins, feet) × wet, mud, snow, sweat are stepped from
the scene's weather (sim/weather.js) and the world at him. Everything reads them: his skin
(operator/skinShader.js `wxSurf`), his hair (operator/hairGroom.js), his clothes by patterns
(operator/clothFigure.js), a dog's or an animal's fur (render/furGroom.js).

### The model

`stepBodyWeather(st, env, act, dt)` (sim/bodyWeather.js, pure, no three.js):
- **Rain**: each region catches drops by its share facing up over their fall and its side by how much of
  their slant comes at it (`catchOf`: rain falls ~6.5 m/s, snow ~1 m/s, the wind carries them aslant, so the
  windward side soaks first), times how open the sky is along that slant (`skyOpen`: up from his head to
  14 m; a roof stops it, leaves let ~a quarter less through each voxel, rain is driven in under the eaves
  from the windward side). 2 mm/h soaks his shoulders in about five minutes; under a roof he stays dry.
- **Water**: wading wets him up to the water line (its height on him by his stance: kneeling the same water
  reaches higher; swimming, all of him). The line's **mark** stays on him (`line`, `lineWet`: drawn crisp on
  skin and clothes) while it dries; mud and snow under it are washed off.
- **Splashes**: a puddle run through (boots, and running, the shins), a car going fast through a puddle or
  mud within 4 m (his side facing it, low), a wave breaking on him (`w.waveImpacts`).
- **Drying**: by the vapour deficit at his surface (a few degrees over the air: body warmth), the wind
  (× 1 + 0.32 · m/s) and the sun (× 1 + W/m² / 500); little in the rain; boots and seat slower, skin faster.
  Warm, dry, windy, sunny: dry in minutes; cool and damp: most of an hour.
- **Mud and dirt** (`groundDirt`): sim/mud.js mud, sand (sim/sand.js; wet sand sticks three times as much),
  dust on dry soil, ash on a dry day, fresh blood on the floor (sim/wounds.js decals), mixed with the ground
  voxel's colour. Where: boots walking (by distance and stickiness), shins running or in deep mud, knees
  kneeling, seat sitting, front and hands crawling, a side and the front when he falls, the back lying.
  One colour per man (`mudCol`, mixed by amount); fresh it is wet and dark, drying it pales and cracks
  (`mudDry`), caked dry it flakes off (most of it in an hour or two); washed off wading and slowly by rain
  (upward-facing first).
- **Snow**: settles on what faces up (head, shoulders, top of the back, a pack's or helmet's top) when it
  falls and the air is below ~1.5 °C; melts into wet in warmth and sun (and slowly from body warmth); shaken
  off running; walked into the boots and up the shins in lying snow (sim/snow.js depth). **Rime** (`frost`)
  on beard and brows below −5 °C, thawing above −1 °C.
- **Sweat**: body heat (`heat`) rises with effort (pace, carrying, climbing, fighting: `activityOf` from his
  clip and speed) and with the air's heat and sun, falls at rest; sweat on back, chest, armpits, brow and
  neck; dries at rest.
- **Wind**: the air's wind at him (sim/airAt.js where the air grid runs: sheltered by walls and round
  corners; otherwise the weather's; none indoors) with its gusts (`wind`), and a lean into it past 7 m/s
  (`lean`, up to 0.2 rad, standing or walking).
- **Drips** (`drip`, drops a second: soaked, in rain, just out of water) and breath rate (`breath`, by heat).
- **Creatures** (`stepCreatureWeather`): one value each of wet, snow, mud (clotting the coat: wet, clumped,
  darker), and a **shake-off** when leaving the water soaked or heavy with snow: a second and a bit, most of the wet
  and nearly all the snow off.

### On the figure

- `applyBodyWeather` (operator/bodyWeatherFig.js): the skin masks' uniform and extras `uWxE` (mud colour and
  dryness, water-line height and wetness, rime), written only when his weather has stepped or the figure is
  another man's (80 floats). Mud is drawn by the masks in its own colour.
- `windOnFigure`: his own wind (`windLocal`, used by his hair spring and live cloth instead of the view's)
  and his lean eased in, swaying with the gusts (operator/rig.js `windLean`: spine and chest bent over his
  clip).
- The look: wet skin darker and glossier; hair and fur clumped, flattened, darker, glossier; cloth darker,
  glossier, heavier and clinging; mud caked in the ground's colour, paler and cracked dry; snow white on what
  faces up; rime pale on beard and brows; sweat a sheen on skin and dark patches in cloth.

### In the scenes

render/bodyWeatherFx.js runs from render/view.js after people and animals are posed, for every man of
`w.enemies` (soldiers, a city's people, voyage crews), every dog and animal.
- Stepped **4 times a second** (`BW.rate`, sim/bodyWeather.js), each figure at its own phase (a hundred men
  ≈ seven steps a frame); figureless far-crowd stand-ins once a second. The world is sampled only then
  (`sampleEnv`: sky over him, air at him, water at his feet via sim/wading.js, puddle, ground dirt, splashes).
- **Near the camera only** (within 14 m, `BW.drawNear`): drops falling from hands, chin, forearms and chest
  (render/bodyDrips.js: one draw of points, at most 900 alive), a dog's shake-off flinging a ring of drops
  and its body twisting about its length; breath in the cold (render/breath.js) at his effort's rate.
  Further off only the masks' colours.
- Shared coats (apes, hoofed beasts: `setCreatureWeather`) take the animals' average weather.

**Use:** the Rig's **🌧 Weather** tab (rig/weatherPanel.js), the sculpt mode's fifth tab beside 🗿 Body,
✂ Groom and 👕 Cloth in the left dock: rain, snow, wind and direction, temperature, humidity, sun, the ground
(hard, mud, sand, dust, snow, blood: how much), the water he stands in, what he does (stand, walk, run,
crawl, kneel, carry, climb), time speed ×1 to ×120; ▶ Run / ⏸ Pause, ↺ Dry and clean, 👕 Dressed (clothes
on, their weather too). Presets: soaked in the rain, after wading, a muddy crossing, a blizzard in a hard
frost, a hot run. A read-out shows each channel's maximum, his heat, rime, water line and lean. Rain and
snow fall round him, drops run off, breath shows in the cold, wind moves hair and live cloth.
In scenes it is automatic from the scene's weather.

**Cost** (node, this laptop): a step 4 µs, sampling the world 1.6 µs; the driver per frame 4 men
≤ 0.015 ms, 20 men ≤ 0.045 ms, 100 men 0.08–0.15 ms warm. GPU: the masks' branch only where a figure has
weather, one uniform lookup more per garment point. Memory: 80 floats a figure, drops 900 × 14 floats.

**Files:** `src/sim/bodyWeather.js` (model, `BW`), `src/operator/bodyWeatherFig.js` (figure),
`src/render/bodyWeatherFx.js` (scene driver), `src/render/bodyDrips.js` (drops), `src/render/breath.js`,
`src/rig/weatherPanel.js` (Rig tab). Tests: `test/bodyWeatherFig.test.js`.

History: [PLAN3 phase CM](../../plans/history/plan3-ca-cz.md#phase-cm--sculpting-agents-body-fur-and-cloth-in-the-rig)

## Traces up close

The masks above are one value per region. A near figure also has a **trace map**: what touched him, where
(wet, mud, stains, sand).

- **The chart** (sim/traceMap.js `TR_CHART`; the same numbers in GLSL: operator/traceFig.js `TRACE_GLSL`):
  each of the 18 regions unwrapped round its axis in the bind pose into a tile of one atlas (the head 4 × 2
  cells of an 8 × 4 grid; the trunk's front and back halves their own tiles). `chartOf(p, r)` /
  `chartPoint(r, u, v)` convert between a point and its texel. Four layers: skin, cloth (regions his clothes
  cover), hair (scalp and beard), hard (glasses). A texel holds wet, mud, sand, flowing amount, stain amount,
  colour, dryness and fluid.
- **The model** (`TraceMap`, pure): `splat`, `throwFluid` (drops through a proxy of his body: capped
  cylinders, the head's ellipsoid, the glasses' shell), `rain`, `wash` (wading), `clear`, `step(dt)` at
  10 Hz over texels in use only. Fluid runs downhill and across tiles and layers (chin → collar, a lens's rim
  → cheek and off as a drip, hair ends → skin); cloth soaks and wicks; beads and a film on the hard layer;
  drying by the air; mud cakes; sand sticks only where wet or muddy. `regions()` folds the map back into the
  masks (and `stain`, the middle distance's tint) when he leaves trace range; `encode` writes the texture
  (RGBA8, 2N × 4N), dirty texels only. Presets: `THROWS`.
- **On him** (operator/traceFig.js `attachTraces`, `stepTraces`, `splatFigure`, `traceGlass`): read by the
  skin's program, garments (colour, cling, weight: `traceWet` into LiveCloth's mass), the hair (per vertex:
  wet locks, drying from the roots) and his kit's clear glasses (ai/agentKit.js FACEGEAR `glasses`).
- **Runs, wicking, drips**: cloth wicks without making water (down most, across less, up least) and soaks
  till full, the rest running on in streaks (a texel's hold varies by its column). A drop off him lands on
  what is below (`proxyHit` straight down: the chin's onto the collar) and is drawn in its fluid's colour
  (render/bodyDrips.js); `map.dripN` and TraceFx `stats.drips` count them. Lookups (`trUV`) are warped by
  coherent noise a little over a texel: no blocky texels, soft edges. Hair and beard read the skin under
  them too.
- **Snow on him** (the map's extras block: `snow` lays flakes on what faces up; `step` melts it on skin at once,
  on cloth and hair above freezing, and slides it off what is steep): drawn where it lies on his skin and painted
  clothes (operator/skinShader.js `wxSurf`: `tsn`), on his garments (operator/clothFigure.js: `clSn`) and on his
  hair; at middle distance the masks' one value per region draws it.
- **Who gets one** (render/traceFx.js `TraceFx`, run from render/bodyWeatherFx.js; tiers by
  `traceTiers` in sim/traceMap.js): by distance and the quality's `traceN` / `traceNear` / `traceMax`
  (render/quality.js):

  | quality | texels (N) | within | figures |
  |---|---|---|---|
  | ultra | 128 | 12 m | 8 |
  | high | 128 | 8 m | 6 |
  | medium | 64 | 5 m | 3 |
  | low | 32 | 3 m | 2 |
  | lowest | none | | |

  A close-up (`e.closeUp`: the portrait's throw) always gets one. Fed by `e.splats` (a preset or a throw),
  rain, wading, mud and sand underfoot.

### Animals' coats

The dogs, the groomed animals (cats, cows, rabbits …), the hoofed beasts (horses, deer, foxes, boars …), the apes and
monkeys and the birds near the camera get a map of their **coat** (FEAT-197), stepped by
the same rules (`SurfaceTrace`, the hair layer's: it soaks a little, runs to the ends and drips, frizzes as it dries):

- **The layout** (sim/surfaceTrace.js `pointLayout`): the coat's points (a merged fur's rest vertices, furGroom's
  `groomRest`; a bird's merged feathers and body as posed) gathered into cells, as many as the N × N map holds; a
  texel a cell (its points' middle and normal), its neighbours the cells round it. The texels are not next to
  each other in the map (`L.free`): runs go by the neighbours only, and the shader reads the map **by vertex**.
- **The model** (sim/coatTrace.js): `coatMap`; `startCoat` (it comes close as its one value had it: wet all over,
  snow on its back, mud low); `feedCoat` (rain and snow on what faces them; wading: soaked below the water line;
  the mud it picked up, its one value's gain, splatted on its legs and belly; sand on sand; the shake-off);
  `foldCoat` (its wet, the snow on its back and the mud on its legs back into its one value when freed).
- **On it** (render/coatTraceFx.js `attachCoat`, `stepCoat`, `detachCoat`, `coatAt`): each fur vertex gets its
  texel (`aCtUv`); render/furGroom.js reads the map in the vertex stage (`uCt`, `uCtOn`): wet clumps, darkens and
  glosses the strands, mud clots them (dark wet, pale and caked dry), sand's grains, a stain in its colour, snow
  where it lies (`furWetL`, `furSnowL` into render/furShade.js). While it has a map its one value is not drawn
  (`updateCreatureFur`). The hoofed beasts' hide (render/beasts.js, one material and geometry a kind): its rest
  vertices the coat's points, their texels one attribute of the kind's geometry (the same for each of them), and a
  near one its own copy of the material while it has a map (`coatWeather(shell, 'uCtOn.x')` turns the kind's one
  value off, `coatLook` draws the map). A bird's feather cards (render/feathers.js `cardTrace`) each take the texel
  under their root, the fur's channels (WP-FEATHERS, 2026-12-26): its wet (the mud clotting it as wet does), mud (dark
  wet, pale and caked dry, flaking in patches), sand's grains, its stain in its colour (darker as it dries) and the snow
  lying there, in one more instanced attribute (`aTrace`: mud, sand, snow, the stain packed in one float, `packStain`);
  the numbers in rules coats.json `feathers.trace`. Off the map a card takes the bird's own one value (its wet, its
  snow; its mud and stains only by a map). Mud on one wing shows on that wing's cards only, snow on its back
  (test/featherTrace.test.js).
- **Shedding by covering** (WP-FEATHERMUD, 2026-12-30; sim/coatShed.js, numbers in rules coverings.json): a
  creature's covering, `coveringOf` its species (its own `covering` if it names one, else by its name in the rules:
  the bat furred; else a bird's feathers, a bird that swims (the mallard) waterfowl; dogs, beasts, apes fur), set on
  its weather (`st.covering`, render/bodyWeatherFx.js). `shedOf` its rates: `dry` × the drying, `soak` × the water
  taken up (rain, wading: a duck afloat is not soaked through, its preen oil), `flake` × the mud's flaking and
  washing, `preen` and `stain`: a second, the share of the mud and of a stain lost whatever the wet (preening, the
  vane's smooth surface). Both its one value (`stepCreatureWeather`) and its map (`feedCoat` sets `map.shed`, read by
  sim/traceMap.js `stepOnce`) go by it: feathers lose mud, wet and stains faster than fur, a waterfowl's water
  fastest. Fur's entry (1, 1, 1, 0, 0) is the old behaviour, unchanged (test/featherMud.test.js).
- **Who gets one** (`CoatTraceFx`, run from render/bodyWeatherFx.js with the creatures' weather): the same tiers as
  the men's (`traceTiers`: the quality's near distance and count), 48 texels a side (64 at high and up);
  `a.splats` (`{ fluid, amount, from, at }` in the world) throws at it; drops fall off where it runs off.
- **The apes and monkeys** (FEAT-243; render/apes.js `coatMaterial`, their skin and hair shells, one material a
  kind; their one value stepped as the animals' are, `w.apes`, `w.monkeys` in render/bodyWeatherFx.js): the points
  of one level of the kind's rest skin (the first mapped: the same layout for each of them, `T.ctSrc`, `T.ctKey`),
  each level's skin and hair its texels by the nearest cell (`apeTexels`, again when its level changes), and a near
  one its own copy of the coat while it has a map (`F.coatMat`; `dressFur` keeps it on the hair). The skin is
  sculpted in a T-pose: a throw at it (and `coatAt`) goes through the bone it hits, its skinning undone
  (`apeToRest`), so mud thrown at a hanging arm lands on that arm.

**Use:** throw presets `THROWS`; `e.splats` on a man, `a.splats` on a dog, animal or bird; the wineInFace scene
(wine thrown in the face of a man in glasses); the assistant's `splat` (the Rig's human; `animal`: a creature
stand-in's coat, rig/creatureSplat.js, FEAT-243; or `object`: a library object in 📦 Objects, as its Splat it).

**Cost** (browser, quality high, N 128, the wineInFace scene, one figure): 0.3–1.1 ms a frame while the wine
runs (300–1500 texels in use), 0 once settled; the map's step 0.2–0.7 ms; 4–6 ms on the frame of the throw
itself; uploads only changed rows (about 75 of 512, ~75 KB, per step at 10 Hz at most). Middle distance: one
uniform array (18 vec4) a figure; far: nothing.

**Files:** `src/sim/traceMap.js` (model, chart, tiers), `src/operator/traceFig.js` (on the figure),
`src/render/traceFx.js` (who gets one); the coats `src/sim/coatTrace.js`, `src/sim/coatShed.js`, `src/render/coatTraceFx.js`. Tests:
`test/traceMap.test.js`, `test/wineInFace.test.js`, `test/coatTrace.test.js`, `test/featherMud.test.js`, `test/splatObject.test.js`.

History: [PLAN3 phase GT](../../plans/history/plan3-gr-hb.md#phase-gt--wet-mud-stains-and-sand-on-skin-cloth-and-hair-wettraces) (FEAT-197)

<a id="a-hit-marks-him"></a>

### A hit marks him

FEAT-273 (WP-WOUNDS, round 225). A hit that got through (sim/wounds.js `wound`) or the Rig's 💥 Hit on a person leaves a
mark where it struck (sim/hitMarks.js, kept on him: `e.hitMarks`, at most `max`), in his bind pose, so it stays on him
however he moves. The numbers are in src/files/rules/hitMarks.json.

- **By the weapon.** Each weapon makes one type of mark: rounds, arrows, bolts and fragments a **puncture** (a small round
  hole); knives, daggers, rapiers, spears and pikes a **stab** (a short slit); swords, axes, glass and a shuriken a
  **cut** (a line along the blow's way over the skin; a blow straight in a level slit); fists, maces, war hammers and
  hail a **bruise**. A sting, fire and water leave none (burns: later). The Rig's forces count as the weapons in `rig`
  (fist, knife, rifle bullet, tank shell as a fragment).
- **By the force.** The size is the type's × the weapon's `size` (a pistol's hole smaller than a machine gun's, a
  war axe's cut longer than a knife's) × √(damage factor) within `force`. The damage factor is the weapon's dmg × what got
  through the armour or shield; on the Rig it is the zone's multiplier × how hard the blow was aimed.
- **Where.** In the simulation, the segment struck (sim/anatomy.js `hitAt`: t along it, which side) as he stands,
  on his chart's surface (sim/traceMap.js), whatever his stance (lying, crouching). On the Rig, the zone's point along
  the blow onto his skinned meshes (rig/stage.js `markRigHit`, operator/traceFig.js `bindOfHit`).
- **On his skin** (operator/hitMarksFig.js): the wounds go in his material's scar slots (operator/skinShader.js
  `uScA`, `uScB`), after his own scars and before his bruises (operator/rig.js `showBruises`), snapped to his
  mesh's surface. A wound is `uScB.w` > 0, its freshness: 1 is open, wet, dark red and sunken; it closes to the scar's pale
  line as it heals. A bruise is the blotch the bruises already use, yellowing over its `healS`. The newest wounds win the
  four slots.
- **The blood** goes on his trace map ([Traces up close](#traces-up-close), `FLUIDS.blood`): fresh red that runs and
  drips, drying darker. It goes on his skin, and also on the garment over it where there is one, spreading wider in the
  weave. A mark painted on a map made after it (he came near again) is as dry as its age makes it (`TraceMap.splat`'s
  `dry`). While he bleeds (`e.bleed`), fresh blood is added at his newest open wound. Further off, each mark tints its
  region's stain in his weather masks (`mid.tint`).
- **His clothes:** a puncture, stab or cut holes every garment over it (operator/clothFigure.js `uHoA`, `uHoB`,
  `uHoN`, four per garment). The hole is discarded along its line across his surface, its edge frayed and dark. A cut or
  stab makes a tear along the wound.
- **How long.** A mark stays until it heals (its type's `healS`: days of the world's time) or until the marks are
  cleared (the Rig's ↺ Reset hits and splats: `healMarks`). Wading over it washes its blood off (`washMarks`), so it is not
  painted again on his next map. The wound stays.
- **Cost.** Only a figure whose one has marks, or that showed some, is looked at (render/bodyWeatherFx.js, the Rig's
  Splat step). A figure never hit pays nothing. In the skin's program it is one more mix in the scars' loop; in the
  garment's, a loop over four holes that stops at the first empty one.
- **Set live** (WP-WOUNDTUNE, the user's answer 531): the types' sizes (the hole on the skin, the length, the hole and
  tear in the cloth, a bruise's radius, the blood put there), each weapon's `size`, the blood's colour (`paint.col`,
  sRGB; it was the fluid's own, `FLUIDS.blood.col`, and is still that red) and how it soaks into cloth are set in the
  Rig's Test physics › 💥 Hit › [▸ Wounds](../editor/rig.md#wounds-the-hit-marks-numbers) and by the assistant's
  `tuneHitMarks`. sim/hitMarks.js changes the rules in place (`setHitMarkValue`, ranges in `tune.fields`), keeps the
  edits in the browser (`tune.store`, read when a page opens). 💾 Save to project writes them into the file through the
  dev server (WP-WOUNDSAVE: `hitMarksToSave`, then `hitMarksSaved` marks them written); with no dev server the file is
  handed over instead (`hitMarksFileText`). A mark keeps its
  damage factor (`dmg`), so the marks already shown take new sizes at their next look (`retuneMarks`, when
  `hitMarksTuneV` moved). The blood already on the map stays as painted. The wound's own wet red in the skin's
  program is still its constant.

**Left:** an exit wound on the far side; burns (fire); the ICT head's own skin (a hit on the head marks the body's head
only); the WebGPU path's skin and garments (the slots and holes are WebGL's); rain washing the blood off the marks
(only wading does now); the far crowd's stand-ins (render/enemies.js guards keep their stain spheres).

<a id="marks-on-the-face"></a>

### Marks on the face

FEAT-476 (WP-FACEMARKS, round 436). Close combat leaves three temporary marks on the face: a **nosebleed**, a **split lip**
and a **black eye** (sim/faceMarks.js; drawn by operator/faceMarksFig.js). The numbers are in
src/files/rules/faceMarks.json.

- **What sets one.** An unblocked blow to the head: a punch, a head kick or chain punches (ai/melee.js `applyMelee`,
  sim/closeCombat.js `landClose`), or a fall on the face (sim/flung.js `flungHit`: his head onto the ground, not crown
  first, while he is held face down or flung the way he faces). Each move has its spots (`blows.moves`): a jab
  lands mostly on the nose, a hook on the eye, an uppercut on the mouth or the nose. A move with elbow or butt in its
  name counts as an elbow or a head butt. The nose gives a nosebleed, the mouth a split lip, the eye a black eye. The force
  is the move's damage × the square root of the striker's strength. A mark needs its kind's `min`; the chance rises from
  `base` at the min to 1 at `full`, and so does the severity. A blow draws from its own random stream, so a fight plays
  out as it did before. The same kind on the same side again takes the newer time and the higher severity.
- **Kept on him** as `e.faceMarks` (`{ kind, side, sev, t }`, by the world's time). His looks can hold their own as
  `looks.faceMarks` (`{ kind, side, sev, age }`, age 0 just hit .. 1 healed); the Rig and human.html set these, and
  they are saved with the look. `faceMarksToLooks` turns the sim's marks into the look's form. `faceMarksOf` gives both
  together, each with its seconds since the blow and its age. The sim's mark wins when both have the same kind and side.
- **By time** (`markStage`), each kind with its own `healS`:
  - a nosebleed bleeds for `flow.bleedS` (more for a harder blow), dries darker over `dryS` and fades from `fade.from`
    of its heal (an hour and a half);
  - a split lip's cut is open and wet, then closes over two days (`cut.closeS`); its blood at the corner of the mouth
    is gone in hours;
  - a black eye starts dark red-purple, turns purple by a third of its ten days and yellow-green after that (the bruise
    colours the skin already has). Its lids swell for the first day or so, then the swelling goes down.
  - Each kind's swelling rises over `rise`, stays full to `peak` and is gone by `end`.
- **Drawn up close only, with no new skin shader code** (the skin program is nearly full):
  - the black eye is a bruise in the skin's scar slots round the eye socket. The split lip is a wound there (its
    freshness): a thin split, 0.8 mm half width with a soft edge and 6 mm long (WP-FACEMARKS2: at 1.7 mm it read as a
    red rectangle). While the lip swells (`splitLip.tint.min`), a small bruise slot round the cut darkens it a little
    (`tint`: its radius grows with the swelling, its colour dark red-purple). operator/rig.js `showBruises` puts them
    after his wounds and before his bruises, the tint last; they take the scars' slots as wounds do. They show at
    rungs ≤ `lod.slots` (the close and near ones) and not further out;
  - the swelling (the black eye's puffy lids, the split lip, the nose) moves his own moving ICT head. These are pulls as
    in sim/headShape.js, applied on the CPU when the swelling has moved a twentieth (`FaceSwell`); `IctHead.mix` puts them
    back after a reset to rest. This is the close rung only: the near rung's shared still head has none;
  - the black eye's lid is partly shut by its swelling (`lid.max`: operator/faceAnim.js `droop`, `setSwellLids`);
  - the blood goes on his trace map (`FLUIDS.blood`), so only the near figures that have one show it. The nosebleed is
    a streak from the nostril over the upper lip, the lips and down the chin; the split lip's is on the cut and at the
    corner of the mouth. The blood is painted as it is (`TraceMap.paint`, WP-FACEMARKS2), not thrown: each kind's
    `blood.stain` × the point's share × the stage's blood × (`paint.sevBase` + the rest × sev), every `paint.step` m
    along the nosebleed's path to its reach (`paint.reachMin` + the rest × sev: to the chin when heavy). Its colour is
    `paint.fresh`, a bright arterial red, going to `paint.dried` as the stage dries (operator/faceMarksFig.js
    `stageColour`; the drops too). The skin multiplies the trace's stain over its own colour (operator/traceFig.js
    `trStain`: the stain's linear colour × the skin's × 2.6, a third of it the colour itself), so a stain's linear red has
    to be near the skin's own to read red and not darken the skin: the wounds' blood colour (sRGB 0.48, ~0.2 linear) read
    dark maroon here; 0.7 (~0.45 linear) takes only the skin's green and blue (WP-FACEMARKS3). It is painted with a soft
    brush (`paint.soft`: a bell of σ soft × the radius, at least `paint.minTexels` texels each way) with no random share
    per texel (`paint.grain` 0), so the bilinear-filtered map shows a smooth streak and not its texels' blocks; its liquid
    is a film up to `paint.flow` (not added up where the spots overlap), a wet sheen with no texel-wide runs. The painted texels are kept as dry as the stage says
    every `paint.hold` s (`TraceMap.keepDry`): the map's own drying (`FLUIDS.blood.dryS`, 90 s for a thin film) would
    brown a fresh nosebleed in a minute and a half. While it flows, a little liquid (`paint.flow`) runs on from the
    streak. (WP-FACEMARKS had thrown splats: their stain was ~0.15, a faint dark line.) While a nosebleed flows, new
    drops come at the nostril (every `flow.every` s at full flow, × (1 + lean × `flow.lean`) as his head leans forward).
    When the stage moves a step the old blood is wiped (`TraceMap.wipe`) and faded off around it (`TraceMap.fade`: its
    runs), and painted again at its stage. That is why the Rig's age slider shows it fresh, dried and gone. In
    human.html the map is `lod.traceN` (256) a side: at 128 the face's texel is about 1.1 cm across and the trickle a
    smear.
  - The rules' points are head-local (the default ICT head's). Each is snapped to the nearest skin vertex of his own
    head at rest, so they follow his face's shape.
- **Set by hand:** in the Rig's Agent tab, Looks › 🩹 Skin, each kind has an on/off switch, a side, how bad it is and its
  age (the slider shows it heal). In human.html: `&faceMarks=blackEye:L:0.05,nosebleed:R:0.01,splitLip:R:0.02`
  (`kind[:side][:age][:sev]`), or `faceLab.faceMarks(list | text)`.
- **Cost.** A figure with no marks pays nothing. The slots are written again only when his marks change, or when he
  crosses `lod.slots`. The swelling costs one pass over the face's skin (about 11 k vertices) per twentieth of change.
  The blood is a few dozen painted spots per step of its stage, its texels kept as dry as the stage twice a second,
  plus a drop every few seconds while a nosebleed flows.

Limits: [known limitations](../known-limitations.md#people) (Marks on the face).

`test/hitMarks.test.js`, `test/woundTune.test.js`.

## Recoil, fragments and falling masonry

- **His weapon's kick** (ai/recoil.js `riseFor`, `shotReaction`; sim/reaction.js): each round's momentum
  plus its gases' (I = m v + m_c · 1500 m/s; 6.3 N·s a 5.56 mm round, 9.5 a 7.62) goes into the gun (I / M),
  his shoulder and arms (I / (M + 6 kg); on a bipod his body, 40 kg) and him (I / (M + 85 kg)). The muzzle
  rise is one rule for the AI and for you: the weapon's own aimed, 1/0.6 of it at the hip, 0.35 on a bipod;
  the AI's climb (`stepClimb`) takes it whole, your view `VIEW_SHARE` of it. `m.recoilPush` (m/s of his
  shoulder, eased off in ~0.1 s) and `m.recoilImpulse` are kept on the man. A mounted gun's gunner
  (ai/mountedGuns.js) takes 30 % of each round in his grips: `m.recoilLean` (rad), eased off in 0.25 s.
- **Fragments** (sim/fragments.js; [physics-and-sound.md](../physics/destruction.md#fragments-simfragmentsjs)):
  a grenade's, shell's or rocket's pieces wound him where they go in, by the anatomy (sim/wounds.js `wound`,
  kind `fragment`: `e.woundList` has the segment and the vessels and organs on its path); a piece's damage is
  its energy over a rifle round's; a wall between him and the burst stops them. The blast's impulse and the
  pieces' momentum over his mass stagger him (Δv 0.6 m/s) or knock him down (1.5: a grenade within ~1 m).
  Lying down he presents a fifth of his standing area.
- **Falling masonry** (sim/collapse.js;
  [physics-and-sound.md](../physics/destruction.md#walls-that-fall-under-their-own-weight-simcollapsejs)):
  a piece of wall coming down on him hurts him by its energy where it lands by his zones (the head 1.6×) and
  knocks him down by its momentum (`e.crushWounds`, event `crushed`). Rubble lying in his room buries him
  (`e.buried`, `e.pinned`, `e.down`): he cannot move, its weight hurts him slowly. A friend of his side within
  1.6 m digs him out a piece every 0.7 s (`f.digging`); `digOut(sim, e, n)` for anyone else; free, he gets
  up (event `dugOut`).

**Files:** `src/ai/recoil.js`, `src/sim/reaction.js`, `src/ai/mountedGuns.js`, `src/sim/fragments.js`,
`src/sim/collapse.js`, `src/sim/wounds.js`.

History: [PLAN3 phase DC](../../plans/history/plan3-da-dn.md#phase-dc--forces-damage-and-destruction-action-and-reaction-fragments-that-hit-walls-that-fall-tanks-that-crush)

## What can happen to a body

All in sim/bodyHarm.js (`stepBodyHarm`, for every man of the world), drawn by render/bodyHarmFx.js (LOD by
distance).

### Burning

What puts `e.onFire` on him (flames over 0.3 at his knees, caught at 2 a second, checked every 0.25 s; a
fire arrow; the dragon; a fire bolt's burst) sets his clothes alight on a region (`e.burn`, per region of the
18: `r` the flames, `fuel` the clothes left, `char`, `pre` the heat building in the cloth next to it;
`BURN`, `setOnFire`, `IGNITE_AT`). `stepBurn`:
- Flames grow on cloth (on bare skin to a third) and spread up ×2.2, round ×1, down ×0.5, ×1.6 when he runs;
  harm 9 /s with all of him alight.
- He **panics** (runs where he faces, turning off walls, shouting) for 1.2 s (elite) to 4.5 s (a recruit, a
  civilian), then **stops, drops and rolls** (rollLeft / rollRight in turn, 1.6 m a roll; nothing grows while
  he rolls, 0.45 of each region's flames off a second), and gets up once out (`getUp`).
- Water (wading over 0.6 m, swimming) or a downpour over 20 mm/h puts him out. A dead or downed man burns
  where he is till his clothes are gone.
- While alight his AI is off (`e.bodyCtl`: guards' and squads' AI leave him be).
- Drawn: the char as a soot crust through his weather masks' mud channel (sim/bodyWeather.js `act.char`,
  black-brown where it burnt); flames per region alight.

### Crushed

`crushBody` (from sim/collapse.js): each piece of falling masonry adds to `e.crushed.zones` (its energy over
1500 J, `CRUSH.full`); his figure's bones there are squashed across the blow (the head flattened, the chest
pressed in, a shin or forearm flattened; the bones beyond scaled back). A skull past 600 J or a chest past
1400 J kills; blood is pressed out under him.

### Thrown by a blast

`blastThrow` (from sim/fragments.js's push on him: the blast's impulse over his area plus his fragments'
momentum): past 2.2 m/s he flies as a thrown body (sim/thrown.js kind `'blast'`: out along the push, up by
0.45 of it, at most 14 m/s; hits walls, drops, rolls, hurt by what he meets; drawn limp as a ragdoll).
A grenade throws only whoever is on it; a 3 MJ charge a metre off throws him.

### Severed

`sever`, `trySever`, `blastSever`; `PARTS`: the head (at the neck), an arm (at the shoulder), a forearm, a
hand, a leg (at the hip), a lower leg.
- A sword's cut (sim/simulation.js slash: the neck, an upper arm, a forearm, a thigh) takes it off by
  `severChance` = clamp((E − 0.6 F) / 1.2 F): E the blade's cut (`CUT_J`: machete 120, longsword and sword
  130, katana 140, axe 170 J) × his hand (elite 1.3, recruit 0.85); F the bone's fracture energy (forearm
  160, upper arm 220, neck 200 × 0.6, thigh 600: never).
- A blast tears a limb off by its impulse at the limb (past 380 Pa·s, surely by 1030; the head a quarter as
  likely; two limbs at most).
- Then: `e.severed` (segments gone: sim/anatomy.js `posed` leaves them out, so a shot where the arm was finds
  nothing), `e.cuts` (the bone folded on his figure; the cut's anatomy by `cutOf`: segment radius, bone,
  marrow, fat), a wound of type `'amputation'`, the stump bleeding its artery (thigh 6 health/s, arm 3.5,
  forearm 1.8). An arm off and he cannot fire; a leg off and he crawls; the head off and he is dead.
- The part goes into `w.bodyParts` (24 at most, `MAX_PARTS`): thrown along the cut or the blast, tumbling,
  bouncing off ground and walls, rolling to rest; it bleeds from its cut end for 6 s and leaves a pool.
- Drawn: a limb in his clothes' colour with the hand or boot, the head with its hair; at the cut a disc of the
  anatomy (skin, fat, muscle in bundles, the bone's ivory ring and marrow; radius and ulna, tibia and fibula;
  the neck's spine, windpipe and carotids). On his figure the bone is scaled to nothing at its joint with the
  same cut disc on the stump; restored when the pool hands the figure on.

### The senses dulled

sim/senses.js (`DULL`); `e.dulled` is made when something first dulls him and dropped when it has worn off.
You (player/walk.js `this.dulled`) follow the same rules.
- **Flash** (`flashAt`; the flashbang, sim/explosions.js `flashbang`, which also keeps its stun): whoever has
  it in sight is blinded up to 5 s, by how he faces it (in front all of it, the side 0.35, behind 0.08) and
  its distance (nothing at 14 m); blinded he sees 3 m.
- **Bang** (`bangAt`: every explosion and the flashbang): level at his ears (`earDb`: dB at 1 m − 20 log₁₀ d −
  walls between, ai/perception.js `wallLoss`; ear protection −25 dB). Over 140 dB deafens him 0.6 s per dB
  (a grenade at 3 m ~15 s, at 30 m ~3 s; at most 30 s), hearing down to ×0.06. Over 158 dB he is dizzy
  0.6 s per dB (a grenade within ~2 m): sways, stumbles now and then, aim off.
- **Dust** (`dustCloud`: a blast on sand, soil, ash or tephra, by the ground's dustiness `DUSTY`; growing
  over 2.2 s to 3.2× the blast's radius, carried by the wind, thinning and settling in ~14 s. `stormDust`:
  the blowing sand of sim/sand.js where he stands, or a gale over dry sand). Checked four times a second
  (staggered): grit in his eyes (cleared in 3.5 s out of it; goggles `kit.goggles` or his mask keep it out),
  a cough every 1.2–3 s over 0.25 (heard at 62 dB: it gives him away).
- **Effects** (`stepDulledState`, read through `dulledK(e)`): `sightK` (sight range ×; ai/perception.js
  `senses`), `hearK` (hearing range ×), `aim` (radians added to his shots: squads' fire in
  sim/simulation.js, guards' `fireAt` in ai/enemies.js), `sway` and `stumble` (dizzy).
- **You** (player/walk.js `stepSenses`, `bangOnMe`): the flash's white lingers as blindness and clears blurred
  (the visor overlay and render/post.js's senses pass); dust a sandy haze and blur; dizzy, the picture doubled
  and the view rolling and wandering (your aim with it); deafened, the world muffled (audio/sound.js: master
  low-pass down to 400 Hz) and a ringing near 4 kHz fading as hearing returns; you cough in dust (guards
  hear it).

Invisibility and spells aimed at a place with a radius: see [magic.md](magic.md#invisibility) and
[magic.md](magic.md#spells-aimed-at-a-place).

**Cost** (node, 40 men; laptop under load): idle 6–45 µs a simulation step (the catch-fire lookups only),
busy 80–370 µs (10 men burning, 10 blinded, a dust cloud, 6 parts flying).

**Files:** `src/sim/bodyHarm.js` (burn, crush, blast throw, sever), `src/render/bodyHarmFx.js` (flames,
parts, cuts), `src/sim/senses.js` (flash, bang, dust), `src/player/walk.js` (your senses),
`src/render/post.js` (senses pass), `src/audio/sound.js` (muffle, ringing).

**Limits:**
- A severed part is a simple limb in his clothes' colour, not his figure's own skinned mesh cut off.
- A crushed part is squashed by its bones, not dented by the blow.
- The burning man's roll is the side roll on flat ground.
- The dust cloud is not drawn of its own (the blast's puffs are what shows); a sandstorm's dust is the sand's
  flux where he stands.
- The AI does not shield its eyes from a flash or put goggles on in a storm.

History: [PLAN3 phase DF](../../plans/history/plan3-da-dn.md#phase-df--spells-aimed-and-unseen-what-can-happen-to-a-body-the-senses-dulled)
