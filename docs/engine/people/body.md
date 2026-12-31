# The body: skeleton, flesh, sculpting and design

A human's body is data kept with the agent (`body`): the skeleton's proportions, posture and left/right
asymmetry (sim/body.js), muscle, fat and skin (sim/bodyLayers.js) and a brush sculpt (sim/bodySculpt.js).
sim/bodyDesign.js reads and writes it by a designer's handles and says what follows in the simulation. The same
body drives the figure, its anatomy ([anatomy.md](anatomy.md)), mobility, climbing, swimming and close combat.
Archetypes' builds: [humans-and-archetypes.md](humans-and-archetypes.md#sculpted-for-the-role); clothes over the
body: [clothes-and-kit.md](clothes-and-kit.md); weather on the skin: [weather-and-harm.md](weather-and-harm.md).

## Skeleton proportions

Each bone's length and width, kept with the agent (ai/agents.js `body`) and carried into scenes and Play
(public/library/models/squad.json men, the world's man `e.body`, models/voxelizer.js). Null is the average man (1.80 m, 80 kg).
- **Fields** (`BODY_FIELDS`, factors of the average man's): head size; neck length and width; chest (thoracic spine)
  and waist (lumbar) lengths; torso width; shoulder and hip width; each arm and leg bone's length and width; hand
  and foot size.
- **Presets** (`BODY_PRESETS`): average, tall and lean (1.98 m), short and stocky (1.60 m), heavy (120 kg), woman
  (1.69 m), teenager (1.61 m). The heavy man and the woman bring their muscle and fat too (`presetBody`,
  `PRESET_FLESH`: the sim/bodyLayers.js `LAYER_PRESETS` of the same name), so his clothes and plate carrier, baked
  over his muscle and fat, show the build (belly 4 cm out, bust 2.7 cm; the bones alone barely read dressed); the
  other presets keep his layers. His brush sculpt is kept.
- **Height is the result**: `stature(B)` adds the bones up, feet to crown; no field scales the whole.
- **What follows** (`bodyStats`): mass (each segment's share by its volume), reach, the height he reaches, stride,
  strength (the limbs' cross-section; with layers, his muscle: see [muscle, fat and skin](#muscle-fat-and-skin)).
  - Mobility (ai/loadout.js `mobility(total, { build })`, `applyKit` from `m.body`): his mass carries the load, his
    stride sets walk, run and sprint (by the square root, as the Froude number has it), his reach the jump climb,
    his legs the vault.
  - Rock climbing (ai/climb.js `climbDims`, `newClimber(H, start, { body })`): arm reach, legs, shoulders and hips
    decide which holds he reaches and where his body hangs.
- **The layout** (`layout(nodes, B, ground)`): a tree of joints, each with its bone's map (along its axis by the
  length, across by the width); a child joint is the parent's mapped joint plus the parent's map of the offset (the
  shoulders' own width); the whole put back on his feet. The figure and the anatomy both use it.
- **The anatomy follows** (sim/anatomy.js `segmentsOf(B)`, cached per body): every segment's axis where his bones
  put it, its radius, bone (radius, fracture energy by the cross-section, the spine behind the axis), vessels (round
  the axis as a fraction of the radius) and organs (moved and scaled with their segment). `posed`, `hitAt`,
  `pathThrough` and the wound records use the man's own; crouched and lying he folds at his own knees and hips. So
  a round at 1.45 m goes through a tall man's heart and a short man's skull. X-ray and echo draw each body's own
  (`figure(mode, stance, body)`; `anatomyGroups` for a figure to wear on its bones).

### On the figure

`OperatorFigure.setBody` (operator/rig.js; render/enemies.js per man; pooled figures take each man's):
- The bones are moved to his joints, and the shared sculpt is bound to them through each bone's map in the
  skeleton's inverses (`v' = J' + M (v − J)`). The same meshes, material and shader skin onto any body: nothing
  re-sculpted, no program compiled. Meshes bound later (a beard, a coat's skirts) keep his inverses (bound with an
  identity bind matrix).
- The clips are the average man's. Each frame `fitPose` fits them to him: his hips drop by his legs' length (the
  feet planted where the clip has them, on the ground); the weapon is placed with his shoulders; each hand reaches
  its grip (or, free, swings with his arm's length); each foot is put back when thigh and shin are of different
  proportions (two-bone IK in the parent's frame, the end bone turned as the clip has it). It is undone at the start
  of the next frame, as the twist and look are. Bone transforms only, nothing allocated: about 2–5 µs a man a frame
  (node).
- **On uneven ground** (AAA-23 stage 1): after the fit and A10's foot locking, near figures on the tiers that do
  have each foot put on the ground under it (a slope, a step, a kerb, a rock), its sole turned to it within the
  ankle's range, the hips lowered to the lower foot, the knees bent within theirs, the pelvis rolled and the back
  leant over the feet (operator/groundIK.js; numbers src/files/rules/groundIK.json, ranges his rig file's: [the
  animation editors: feet on uneven ground](../editor/animation-editor.md#feet-on-uneven-ground)). Undone at the start
  of the next frame with the rest.
- **His hands on what they touch** (AAA-23 stage 2): an action sets a contact for a hand (`e.handTouch`: at the bar
  his left forearm on the counter, opening a door his right palm on it at the handle; sim/handContacts.js) and his
  palm is put on it, the arm bent within the elbow's and the wrist's ranges, the chest turned a little towards it,
  eased on and off (operator/handReach.js; numbers src/files/rules/handReach.json: [the animation editors: hands on
  what they touch](../editor/animation-editor.md#hands-on-what-they-touch)).
- **Idle on what is near him** (AAA-23, WP-REACH): a railing, a wall, a bar top or a table's edge, a ladder tagged in its
  object's data (entry.json `holds`; a ship's rail from her layout) and found near him: leaning on the rail with both
  hands, a hand on the wall or the bar, both hands round a ladder's sides at his chest, within his arms' reach and
  ranges, kept there as he breathes, let go smoothly; close by only (his rung of the people's ladder), the clip as it
  is far off (sim/handHolds.js: [hand holds and idle reach](../editor/animation-editor.md#hand-holds-and-idle-reach)).
- What hangs on his bones moves with them (`fitBody`): the pack, the belt's kit, the sheath, the hats, helmet and
  goggles (scaled with his head); his hit zones (`ZONES`) on his bones' new lengths and widths. Re-fitted after
  `setLooks`, `setLoadout`, `setOutfit` and the weapon setters.
- `showAnatomy('xray' | 'echo' | 'off')`: his own anatomy on his bones, following every clip
  ([anatomy.md](anatomy.md#x-ray-and-echo-vision)).

**Use:** the Rig's Body tab (rig/bodyPanel.js: the fields and presets) or an agent preset.

**Files:** `src/sim/body.js` (`BODY_FIELDS`, `BODY_PRESETS`, `PRESET_FLESH`, `presetBody`, `stature`, `bodyStats`,
`layout`, `normalizeBody`), `src/operator/rig.js` (`setBody`, `fitPose`, `fitBody`), `src/rig/bodyPanel.js`,
`src/ai/loadout.js`, `src/ai/climb.js`

**Tests:** test/body.test.js (height from the bones, the presets, the anatomy inside the body for the extremes, a hit
meeting different structures in a tall and a short man, feet on the ground and hands on the grips across clips, the
bind, the x-ray on the figure, save and load through the library into a squad and Play, the climber's reach).

History: [PLAN3 phase CM](../../plans/history/plan3-ca-cz.md#phase-cm--sculpting-agents-body-fur-and-cloth-in-the-rig)

## Muscle, fat and skin

Kept in his body (`B.layers`, `B.sculpt`: sim/body.js `normalizeBody`), so it goes wherever the skeleton goes: the
agent, the squad's men, the world's man `e.body`, his figure and his anatomy (the brush sculpt alone changes neither
anatomy nor mass).
- **Muscle** (`MUSCLES`): neck, deltoids, chest, biceps, triceps, forearms, back (lats, traps), core, glutes, quads,
  hamstrings, calves; each a volume (−1 wasted .. +1 a bodybuilder's) and a definition (the muscle's edges pressed in
  and its middle fuller, as far as his leanness lets it).
- **Fat**: body fat (4–45 %, the average man 18 %) and where it sits: belly, hips, buttocks, thighs, chest, arms, face
  and chin. (A file with only the old combined "hips and seat" value gives that value to hips, buttocks and
  thighs.)
- **Skin**: veins and tendons (by default by his leanness and muscle), age, up to four scars (segments in the bind
  pose).
- **Presets** (`LAYER_PRESETS`): average (18 %), skinny (8 %), lean (10 %), athletic (11 %), bodybuilder (6 %), heavy
  (30 %), obese (40 %), old (22 %), woman (26 %; also sets her skeleton, sim/body.js's woman, in the Rig). Null is the
  average man.

### The surface

- Each vertex of the shared sculpt gets its share of every muscle and fat region once (`surfaceWeights`, by its
  region and place along a limb from rig.js skinWeights' `aG`, its height and facing; the biceps on the inside of
  the elbow's bend whatever pose the bind holds the arms in): `surfaceBasis`, shared by every body. A body's
  displacement along the normal (normals evened over the mesh, `smoothDirs`: a navel does not fold in) is those
  shares × his values (`surfaceValues`, `surfaceOffset`).
- **The shares are the muscles' forms** (1 at a belly's middle, 0 at its edges and in its tendons): the pectorals a
  fan from the sternum to the arm, the lower edge a shelf rising to the armpit, the serratus' fingers under it; the
  deltoid a cap narrowing to its insertion; the biceps a belly with its tendon to the elbow, the brachialis beside
  it; the triceps' horseshoe; the forearm full below the elbow, tapering into the wrist's tendons; the lats the
  back's V, the trapezius' diamond; the abs' blocks (three tendinous lines across, the linea alba down the middle)
  and the obliques; the glutes' domes; the quads (rectus, the outer sweep, the teardrop over the knee, the
  adductors), the hamstrings parting at the knee; the calf's two heads (the inner lower), the soleus, the tibialis.
- Fat: the belly (lowest in front, out to the flanks), hips, seat and outer thighs, the chest (a woman's breasts:
  that region up to 3×), the backs of the arms, the cheeks and under the chin.
- A volume of 1 moves a belly's middle by its `thick` (2.6–3.4 cm for the big groups). Each preset has a silhouette
  of its own (test/sculptFigure.test.js *the builds*).

### The anatomy and the stats follow

- sim/anatomy.js `withTissue`, `tissueAt`: each segment's radius grows or shrinks by his muscle and fat over the
  average man's there (`tissueOf`); the vessels stay where they run round the bone (half the muscle's growth over
  them), so the depth from his skin to an artery is his.
- `pathThrough` reports `depths` (how deep under his skin each bone, vessel and organ was met) and `tissue` (the fat
  and muscle over the segment it went in at); the wound records keep both. A fragment that reaches a skinny man's
  femoral artery stops short of an obese man's.
- **Mass and strength** (`layersStats` in body.js `bodyStats`): lean mass by the muscle, fat by his fraction; mobility
  and the climber see them.

**Files:** `src/sim/bodyLayers.js` (`MUSCLES`, `LAYER_PRESETS`, `surfaceWeights`, `surfaceBasis`, `surfaceValues`,
`surfaceOffset`, `layersStats`), `src/sim/anatomy.js` (`withTissue`, `tissueAt`, `tissueOf`)

History: [PLAN3 phase CM](../../plans/history/plan3-ca-cz.md#phase-cm--sculpting-agents-body-fur-and-cloth-in-the-rig),
[PLAN3 phase FH](../../plans/history/plan3-fa-fn.md#phase-fh--a-humans-body-designed-skeleton-muscle-fat-posture-fat-and-muscle-that-jiggle)

## The bare body and the clothes over it

- **The bare body** (operator/sculpt.js `anat`, `handsBare`; operator/rig.js `loadAnatAssets`): the man under his
  clothes, sculpted as a base mesh for sculpting: the ribcage, clavicles and the trapezius' slope, the pectorals'
  plates, the lats and shoulder blades, the spine's ridges, rectus and obliques, the navel, the glutes; deltoids,
  biceps, brachialis, triceps, the elbow, the forearm's muscles; the quads, adductors and hamstrings, the knee and its
  cap, the calf's heads, the tibialis, the ankle's bones, a bare foot with toes; dark briefs (drawn by the mesh's uv,
  skinShader.js); his bare head (faceBare) and bare hands (no gloves, cuffs or knuckle pads).
- Torso, arms and legs are one closed mesh (labels 6 and 7 the legs, skinned as the legs' mesh), at the person's
  spacing, sculpted in workers when the sculpt mode first opens (a few seconds), never in the game.
- **His clothes sit over it**: every garment vertex (the person, the legs, the plate carrier) knows how far it is out
  from the bare body's skin (`skinDepth`, worked out as it is sculpted: geometry `userData.skinDepth`) and reads his
  sculpt and his muscles' shares there (sim/bodySculpt.js `anchorsOf`), so the clothes follow the body he was
  sculpted as.
- **The ICT head on the bare body** (behind its switch): its neck's foot is pulled inside the trunk's profile at the
  shoulders, so no gap shows where the head meets the body ([the head of real proportions](hair-and-faces.md#the-head-of-real-proportions-ict-facekit)).

**Files:** `src/operator/sculpt.js`, `src/operator/rig.js` (`loadAnatAssets`), `src/sim/bodySculpt.js` (`anchorsOf`)

## Brush sculpting

sim/bodySculpt.js: offsets on the base body in the bind pose, kept in a sparse lattice (6 mm cells, bricks of 8³
while edited), so they belong to places on the body, not to one mesh's vertices: the bare body, the clothes over it
and the near and coarse meshes take the same sculpt, and it skins with every clip and the bone maps.
- A dab at the default radius (4 cm) and strength (0.5) moves the middle ~4 mm.
- Layers (named, strength 0..2), a mask (invertible), symmetry (`mirrorHit`), undo and redo by stroke (`SculptDoc`).
- The brushes (`SculptSession`) work on the displayed mesh's vertices (neighbours for smooth, the plane under the
  brush for flatten and pinch, the held vertices for grab) and write each vertex's change into the active layer's
  cells by the trilinear weights.
- **Saved sparse, quantized and delta-coded** (`encodeField`, version 2; `decodeField` also reads version 1): the
  touched cells as rows along x (a start and a length each), the offsets at the layer's own step as the change from
  the cell before in the row, Rice-coded, base64: ~1.4 characters a cell (a stroke's 2,000 cells ~3 kB).
- Saved in the body as `B.sculpt = { layers: [{ name, k, d }] }` (`d` the encoded field).

**Files:** `src/sim/bodySculpt.js` (`SculptDoc`, `SculptSession`, `encodeField`, `decodeField`, `mirrorHit`)

## The flesh on the figure

operator/sculptLayers.js; `OperatorFigure.setBody` calls `fleshFigure`, `setDetail` calls `fleshDetail`:
- His design (`fleshKey`) is baked once into his own copy of the body's meshes (person and plate carrier):
  positions (Float32) and normals (bytes); every other attribute, the index, the material and the program shared.
  Near the camera the full meshes' bake, further off the coarse ('low') one; shared by every figure of the design;
  within `FLESH_BUDGET` (12 near, 64 coarse designs), past it the average body. Nothing of it runs per frame.
- Cost (node, measured with scripts/sculptCost.mjs: removed 2026-12-30, in git history before then): one near design 2.45 MB and ~60 ms to bake (163 k vertices); a coarse one
  ~0.2 MB and ~8 ms (13.7 k). 4 agents (all near): 9.8 MB; 20 (4 near): 13.1 MB; 100 of their own designs (4 near,
  64 coarse kept, the rest the average body): 22.8 MB. A frame's update per man is the same as the plain figure's.

### Skin detail

operator/skinShader.js: uniforms of his material in the operator's one shared program (operator/shader.js): veins on
the forearms, the backs of the hands and the neck; tendons; age; scars; the sculpt view (`skinView`: his clothes
drawn as his skin when he is sculpted clothed); the bare body's briefs.
  His age on the skin, the face and the body, and the skin by region: [age-and-skin.md](age-and-skin.md).
  The skin's own texture is garment.js `skinSurf`'s at the close rung, all over the body and the hands: pores (~0.9 mm
  cells, pits a little rougher and darker), a fine criss-cross of lines, each faded where finer than the pixel (WebGPU:
  render/tslSkin.js `skinBase`); the hands get their wrinkles, creases and lines on top of it ([the hand's skin close
  up](#the-hands-skin-close-up)).
- **Veins** are the superficial veins where anatomy runs them, raised (a rounded rise ~5 mm wide, ~1 mm high in the
  bump, bluish), as strong as his leanness and muscle show them: the cephalic up the forearm's thumb side and the
  biceps' outer edge, the basilic up the little finger's side, the median cubital across the elbow's front, the
  median vein up the forearm, a lean man's branch across it, the back of the hand's arch and its veins, the external
  jugular down the neck's side (behind the jaw to the collarbone; the anatomy's jugular runs deep under it).
- Each vein runs in its bone's own frame (`VEIN_FRAMES`, `HAND_FRAMES`: rows of the uniform `uHH` since WP-HANDSKIN, no longer constants in the program's text), so it stays on the
  arm whatever its muscle; on the forearm the cephalic and basilic wind round to its back towards the wrist, and a
  vein runs up the back's middle (a pronated forearm, the rifle's hold, shows its back).

### Scars on the body (FEAT-462)

The user's: "allow scars to appear not only on head but also belly, chest, knees, legs, arms" (WP-BODYSCARS). A scar on
the body is kept in his looks (`looks.bodyScars`, sim/bodyScars.js `normalizeBodyScars`; src/files/rules/bodyScars.json),
up to four, each:
- **in a zone**: chest, belly, back, upper arm, forearm, thigh, knee, shin (left and right): each zone an axis in the bind
  pose (a limb's bone, the trunk's line) and its skin's distance from it; a point's zone is the axis it lies nearest round
  (`bodyZoneOf`; the knee preferred where the thigh and shin meet, the trunk's back half the back);
- **placed**: `x`, `y`, `z` a point on his skin in the bind pose (where it was clicked; or the zone's own spot, `bodyScarAt`);
- **sized and turned**: `len`, `w` (m); `rot` degrees about the skin's normal, 0 round the limb (across the trunk,
  toward his left on his front), 90 along it;
- **aged** as the face's: `age` 0 fresh (red, glossy, a little raised) .. 1 old (pale, a little sunken).

Drawn in his body's skin, in the four scar slots of his material (operator/skinShader.js `uScA`, `uScB`; on WebGPU
render/tslBody.js `scarMark`, the same maths): operator/sculptLayers.js `bodyScarsOn` puts his body layer's own scars
(the sculpt mode's two clicks, `body.layers.skin.scars`) first, then these, each a segment and its width; the slot's
fourth value is its freshness (`scarFresh`: the rules' `fresh` at age 0 .. `old` at 1). The shader's line already
went from a wound's wet red (freshness 1) to the healed pale raised line (0); since WP-BODYSCARS a freshness below 0 is
an old scar, paler and sunken (`(1.-2.*l+min(l,0.)*20.)` in the relief, 14 characters: the figure's fragment 87 948 →
87 962 of 88 000, inlined 161 815 → 161 829 of 162 000; the program's key `operator-v26`). Its relief is drawn at the
close rung only (`uSkM.z`), its colour wherever the skin's detail is drawn: detail by distance as the wounds'.
- **On the skin**: the segment's ends are wrapped round the zone's axis at the skin's distance there and the line pushed
  out to lie as near the skin at its middle as at its ends; across a narrow limb (the forearm, the shin) it is
  shortened so that gap stays under `sag` × its width (a 8 cm scar round a forearm is drawn ~3 cm; along it, all 8).
  Where his body was built fatter or thinner since it was laid, its middle is moved to his skin (the nearest vertex of
  his body's mesh, operator/hitMarksFig.js `onSkin`, once per list and body).
- **The slots are shared**: four in all, his body layer's scars, then these, then his wounds (sim/hitMarks.js
  `woundSlots`), then his bruises. A wound takes the last scar's slot while it shows (operator/rig.js `showBruises`;
  the scar is put back when the wound goes), a bruise only a free one. A fifth scar is not laid (`bodyScarAdd`: "at
  most 4").
- **Placed**: human.html's scars tab (on every Focus on, the head's Where: head by default, the body's, hands' and feet's
  Where: body): 🎯 Click on him to lay a scar (each still click on his body, its zone by where), the length, width,
  turn and age sliders the next scar's and, a scar picked in the list, that one's; ✕ one, ✕ all; `&bodyScars=belly:0.2;kneeL`
  (a zone's own spot and its age) or `x,y,z,len,rot,age[,w]` (a bind-pose point), `faceLab.bodyScars(list)`,
  `faceLab.bodyScarAt(x, y)`. The Rig's Agent tab, Looks › Skin: a zone, its size and age, + Scar (its own spot), ✕ each.
- **Saved** with his looks the one way looks are saved: the agent (ai/agents.js keeps `looks.bodyScars` made whole), and
  human.html's 💾 Save to agent with his face and groom (ai/agentLooksSave.js). A face's scars (`looks.face.scars`) and
  the body layer's (`body.layers.skin.scars`) load as they were.

Limits: [known-limitations.md](../known-limitations.md#people).

### Weather masks

`skinMasks(fig)`: 18 regions (head, neck, chest, belly, back, seat, each upper arm, forearm, hand, thigh, shin, foot)
× wet, mud, snow, sweat, a uniform array (no texture): `set(region, channel, v)`, `each`, `clear`, `mud(M)`. Wet
darkens and glosses, snow settles on what faces up, sweat glosses skin and darkens cloth. The world's mud (sim/mud.js,
render/enemies.js) goes through `mud()`; once the weather on him steps, his masks are its, with `uWxE` (the mud's
colour and dryness, the water line, the rime): [weather on the body](weather-and-harm.md#weather-on-body-hair-fur-and-clothes).

**Files:** `src/operator/sculptLayers.js` (`fleshFigure`, `fleshDetail`, `FLESH_BUDGET`, `skinMasks`,
`startSculpt`), `src/operator/skinShader.js`, `src/operator/shader.js`

## The sculpt mode

The Rig's **🗿 Sculpt…** (Body tab; rig/sculptPanel.js):
- Opens on his clothed meshes and moves onto the bare body when it is in (`ready`). Everything on his bones but his
  body's meshes is hidden by render layers (kit, weapons, pouches, holster, sling, the belt's kit, a beard's shell);
  🎒 Kit shows them; 👕 Clothes shows him dressed over the body as sculpted (and brushes through them).
- The brush is painted on his skin under the mouse (radius, falloff; warm for the brushes, blue for the mask) and
  each dab shows as it is made. **View**: front, side, back, ⛶ frame him (F), ⌖ the last place brushed (Shift+F);
  the wheel zooms.
- It edits a live copy (`startSculpt(fig, B, { anat })`): on the bare body (its meshes in the person's place, the
  legs' mesh hidden), the brushes' vertices moved in place and uploaded by range; `skinPositions` and `pickMeshes`
  find the brush on his posed meshes on the CPU (any clip, any body) and take it back to the bind pose.

**Files:** `src/rig/sculptPanel.js`, `src/operator/sculptLayers.js` (`startSculpt`)

**Tests:** test/bodyLayers.test.js (the layers on the surface and in the anatomy, a hit's depths in a heavy and a lean
man, the codec, the brushes, symmetry, masks, layers, undo, save and load into a squad), test/sculptFigure.test.js
(the bake, offsets through five clips and two skeletons, the budget and the memory of 4, 20 and 100 agents, the
weather masks, the sculpt mode's live copy; *the bare body*: one closed skin mesh, the clothes' skin depths, a
sculpted chest the shirt follows; *the builds*: the presets' silhouettes, the pectorals' shelf, the abs' blocks),
test/sculptPanel.test.js (the bare body, the kit hidden, the views, the cursor).

History: [PLAN3 phase CM](../../plans/history/plan3-ca-cz.md#phase-cm--sculpting-agents-body-fur-and-cloth-in-the-rig)

## Body design

A design **is** a body (sim/body.js: the skeleton's factors, `posture`, `asym`; `layers`: muscle, fat, skin;
`sculpt`), kept with the agent (`body`), so squads, groups, scene files and Play carry it, and a file without the
newer fields loads unchanged. sim/bodyDesign.js is the one place that reads and writes those layers by a designer's
handles and says what follows from them; the Rig's Body section is its panel
([editor: Agents and squads (the Rig)](../editor/rig.md)).
- **Handles**: `MUSCLE_GROUPS` (neck, shoulders, chest, back, arms, forearms, abs, glutes, thighs, calves: each one or
  two of the twelve `MUSCLES`), `groupOf(B, g)` / `setGroup(B, g, { v, d })`; `buildOf` / `setBuild(B, v)` (every group
  by the same amount, their differences kept); `setBodyFat`, `setFatRegion` (belly, hips, buttocks, thighs, chest,
  arms, face and neck), `setAge`, `setPosture(B, key, v)` (a posture's or an asymmetry's field). Each returns a
  normalized body (null: the average man).
- **Posture** (`POSTURE_FIELDS`: stoop 0..1, sway −1..1 the lower back's hollow, head 0..1 carried forward, lean
  −1..1) and **left against right** (`ASYM_FIELDS`: arm ±8 % length, armW ±20 %, legW ±15 % width), kept only where
  set. On the figure `postureBends` (operator/rig.js) bends the spine, chest, neck and head in their own frames over
  every clip (undone before the next frame's); the arms' and legs' maps take `asymK(B, key, side)`.
- **Whole designs** (`DESIGNS`, `designBody(key, keep)`): runner, athlete, strongman, builder, heavyMan, tallWoman,
  shortWoman, oldMan, teenager: a skeleton preset with factors over it, muscle and fat, a posture. Their keys differ
  from the skeleton's and the layers' presets.
- **A random body** (`randomBody(seed, { sex, keep })`): the same for the same seed; the long bones by one length
  factor (σ 3.8 %), the legs against the trunk a little, the widths by a frame factor (σ 4 %), fat skewed up (a man's
  about 10–32 %, a woman's 18–38 %), muscle −0.5..0.8, both rising with the frame, each group a little its own, a
  little posture, a dominant arm. 300 seeds: 1.45–2.05 m, BMI 15.5–42.
- **The layers shown** (`LAYER_VIEWS`: skeleton, muscle, skin, clothes; `viewLayers(view, L)`: 'muscle' is his own
  muscle under the least fat, every definition shown; a view only, nothing kept).

**Use:** the Rig's Body tab; in a scene a sitter (public/library/models/portrait.json) takes `body` (a design's key or `random`),
`moves` (clips in turn, on the spot) and the `gym` dress (ai/archetypes.js `dressedAs('gym', k, { top })`: shorts and
trainers); the showcase `bodyParade` sets seven designs and some random builds side by side.

**Files:** `src/sim/bodyDesign.js` (`MUSCLE_GROUPS`, `DESIGNS`, `designBody`, `randomBody`, `LAYER_VIEWS`,
`viewLayers`, `JIG_LUMPS`, `jiggleSpec`, `bodyPhysics`, `physOf`, `physicsText`), `src/sim/body.js` (`POSTURE_FIELDS`,
`ASYM_FIELDS`, `asymK`), `public/library/models/portrait.json` (`src/sim/portrait.js`), `public/examples/scenes/bodyParade/`

**Tests:** test/bodyDesign.test.js

**Limits:** the crowd rung has no build; no posture in the anatomy or
the ragdoll.

History: [PLAN3 phase FH](../../plans/history/plan3-fa-fn.md#phase-fh--a-humans-body-designed-skeleton-muscle-fat-posture-fat-and-muscle-that-jiggle)

## Bodies sculpted (FEAT-379)

Stage 1 of the user's body sculpting (2026-12-25, WP-BODYSCULPT): a female and a male body, fat and muscle as two
settings shaping the build, and the bones and veins showing through the skin as they let them. Numbers:
src/files/rules/bodySculpt.json (the bodies, fatness, muscle) and src/files/rules/skinRelief.json (the relief).
- **The female and the male body** (sim/bodyDesign.js `SEX_BODIES`, `sexBody(sex, { fatness, muscle, keep })`): her
  skeleton the woman's preset with narrower shoulders (×0.87) and torso, wider hips (×1.1), a slighter neck and arms
  (1.69 m from her bones); his the average man's with broader shoulders (×1.04), torso and neck, narrower hips (1.80 m).
  Each at its own fatness and muscle, her muscle slighter at the neck, shoulders and back by group. His brush sculpt,
  posture and asymmetry are kept. `sexOf(B)` is 'female' for a woman's skeleton.
- **Fatness** (`setFatness(B, f)`, `fatnessOf`; 0 lean, 0.5 the sex's average, 1 fat): his body fat and each region's
  share, linear between three points, going where his sex puts it. On a man the belly and the love handles (the
  flanks) come first; on a woman the hips, seat, thighs and breasts (the chest region up to 3×).
- **Muscle** (`setMuscle(B, m)`, `muscleOf`; 0 wasted, 0.5 the average, 1 a bodybuilder): every muscle's volume and
  definition, with his sex's offsets by group. Deltoids, pecs, lats, abs, biceps and triceps, forearms, glutes, quads,
  hamstrings and calves grow where [the surface](#the-surface) has their forms.
- **Applied after the baked base**: the build is the layers' bake over the figure's sculpted parts (operator/
  sculptLayers.js; [the flesh on the figure](#the-flesh-on-the-figure)), so operator/sculpt.js and the baked parts are
  unchanged. His clothes are draped over the body as it is ([the bare body and the clothes over it](#the-bare-body-and-the-clothes-over-it)).
- **A person's looks** (sim/personLooks.js `personOf`): every person by seed has her or his body, with the fatness and
  muscle drawn in the rules' `person` ranges (a stream of its own, so the face and the rest stay as they were).
- **Every agent his own body** (FEAT-349, WP-PERSONBODY): `personOf` also draws his height (`person.height`, 0.955..1.045:
  a factor on his long bones, each by its share in `person.heightOn`: the spine and limbs in full, the neck 0.6, the hands
  and feet 0.8, the head 0.3; sim/bodyDesign.js `sexBody { height, neck }`) and his neck's length (`person.neck`,
  0.88..1.14, the 🗿 Body tab's `neck`), from a stream of their own, and returns the four numbers as `build`. The figures
  drawn for agents with no body of their own wear it (render/enemies.js `driveOperator`, render/people.js `dressFigure`:
  `agentBodyOf(e, looks)`), by the face's seed (his looks' seed, else his id or name); a man's unless his looks say a
  woman's (`looks.person`: his person's sex; `face.fem`, the female head). A body he has (his file's, the Rig's, a ragdoll's)
  wins. **The cost**: each of the four is snapped to the nearest of `person.classes` (fatness 0.3, 0.5, 0.7; muscle 0.38,
  0.62; height 0.965, 1, 1.035; neck 0.92, 1.08: `classBody`), so a crowd shares 6 bakes of the muscle and fat a sex
  (operator/sculptLayers.js, keyed by the layers) and 6 skeletons (his bones' places and the bind's inverses: no bake);
  his body hair's growth stays his own (the skin's, no bake); a class with a growth is one object, so `setBody` runs once a man (when he is first drawn, or his looks change), never a
  frame. His clothes' fit (operator/clothFigure.js `fittedFor`, near only) is kept per body mesh and skeleton, so two men
  of one bake on two skeletons keep theirs. Men 1.73 to 1.87 m, women 1.63 to 1.75 m (the neck's length in it); the ranges are within
  what the clothes and the kit are fitted to (test/figureOnePiece.test.js: every example group's man on his own build,
  the ceilings as they were). Tests: test/personLooks.test.js.
- **Body hair** ([body hair and wet skin](#body-hair-and-wet-skin-feat-379-stage-2)): painted on the skin at every rung, and
  close up short hairs of their own over it ([body hair as cards](#body-hair-as-cards), WP-BODYHAIR, round 246).

### The bones and veins through the skin

render/skinRelief.js is one module for the body and the hands (WP-HANDSCULPT, FEAT-378, reuses it with lines of its
own). The relief is detail on the skin: a height for the bump and a tint for the veins, drawn over the build's shape.
- **How much shows** (`reliefAmounts(L, { effort, heat })` → bones, ribs, hips, veins, each 0..1). Each group shows
  between a fat at which it starts and one at which it shows fully, and never more with more fat. Muscle volume covers
  the ribs, a wasted man's bones show, definition and muscle raise the veins. Age thins the skin, and effort and heat
  fill the veins (cut by the fat too).
- **Where** (`RELIEF_FEATURES`, the rules' `features`): lines in the bind pose, mirrored to both sides:
  - bones: the clavicles with the hollow above them, the jugular notch, the sternum, the acromion, C7, the shoulder
    blade's spine and inner edge;
  - ribs: the lower ribs (6–10) on the flanks, the costal margin, the spine;
  - hips: the hip bone's point (ASIS), the iliac crest, the groin's line;
  - veins: the lower belly's, the flank's, the cephalic by the chest, the great saphenous up the inner leg.

  Each line is a ridge or a hollow of a half-width round its segment, measured across the way the skin faces there
  (its axis), on its region of the body and only on that side. The arms' and neck's veins stay skinShader.js's own;
  their strength is now the larger of their old value and the relief's (unless his layers set it).
- **Drawn on both paths** from the same list. On WebGL `reliefGLSL` builds `bodyRelief` in the operator's program
  (skinShader.js `skinDetail`, uniform `uSkR`). On WebGPU render/tslLook.js `skinReliefNode` builds the same in TSL,
  and render/tslMaterials.js `figureSurface` passes the height to the figure's relief (render/tslSkin.js `bumpNormal`) (the normal bent from
  `surfaceNormalView()`). `reliefAt` is the same in JS.
- **Set on the figure** by `fleshFigure` from his body, only when his body has layers (the average man shows none, as
  before). `reliefOn(fig, { effort, heat })` (operator/sculptLayers.js) sets the effort and heat on him.

**Use:**
- The Rig's Body section (rig/bodyDesignPanel.js): ♀ Female, ♂ Male, Fatness and Muscle above the build and body fat.
  The same block is in the sculpt mode's Body tab.
- human.html: `&body=female|male&fatness=0..1&muscle=0..1&dress=gym&effort=0..1&heat=0..1`, or `faceLab.body({ … })`
  live. With `gym` he is bare-chested in shorts (a woman wears a vest), so the build and the relief show.

**Tests:** test/bodySculpt.test.js:
- the two bodies' proportions, fat and muscle, a woman's voice, the settings read back, people by seed;
- fatness and muscle on the bare body baked: belly, love handles, hips, seat, chest, arms, thighs, calves and neck
  grow monotonically, her bust;
- the relief never more with fat, muscle, age, effort and heat;
- every line within its width of the near bare body's skin;
- the shader's declarations, the uniform on the figure.

The WGSL is built by test/webgpuSkin.test.js.

**Stage 1's look fixed** (the lead's shot, human.html?body=male&dress=gym&fatness=0.1&muscle=0.9: grey-green balloon upper
arms with a ragged seam at the forearms, pecs hanging like breasts, stripes over the ribs). The causes:
- **The outfit's painted clothes on the bare body.** human.html's man wears the period outfit, painted on the old
  clothed meshes (operator/garment.js, uniform `uGOn`). Dressed for the gym, his garments by patterns put him on the
  bare body (operator/clothFigure.js `bareOn`), but `uGOn` stayed on: the garment shader paints a skin vertex of the
  arms and legs (never the trunk) as the outfit's sleeves and breeches. Now `paintedOn(fig, false)` turns it off on
  the bare body and `bareOff` puts it back; `setGarment` keeps it off while he is bare.
- **Overlapping muscles summed in full.** sim/bodyLayers.js `surfaceOffset` added every muscle's share: the deltoid's
  cap over the triceps put a muscled man's upper arm 3.4 cm out, the traps over the lats 3.6 cm. Now the fullest
  muscle there moves the skin in full and the others at `surface.overlap` (src/files/rules/bodySculpt.json, 0.35).
  The definition is the deepest groove and the highest edge there, not a groove for every muscle's edge.
  The deltoid's volume at 1 is 2.6 cm (was 3).
- **The pecs.** Their dome sat low on the plate with a sharp lower edge, and the plate stood 3.2 cm out at volume 1.
  Now it is a flatter plate (2.2 cm), its lower edge a softer fold. The lats stay off the front (the armpit's fold
  faces sideways there).
- **The ribs' lines** are lower (×0.6), and a muscled man's muscle covers them more (ribs muscle −0.6).

## Body hair and wet skin (FEAT-379 stage 2)

The user asked for "body arms, breast, oksel (armpit), .. hairgrowth" and "wet body due to sweat, or rain/water shower which
drips off". Both are detail on the skin's shader: no geometry, no material of their own. render/bodySkin.js has the GLSL
(the operator's program, operator/skinShader.js), render/tslBody.js the same in TSL (render/tslMaterials.js
`figureSurface`). Both read src/files/rules/bodyHair.json and bodyWet.json.

### Body hair

- **How much** (sim/bodyHair.js `bodyHairAmounts({ sex, years, growth })`): a density 0..1 for the arms, the chest
  (with the line down the belly), the armpits, the legs and the back. It is the sex's full density × the growth
  setting × the share grown by age (none before puberty), the chest and back later in life (`late`).
- **The growth** (0 none or shaved, 1 full) is kept with the body, in its layers' skin (`layers.skin.hair`), so the
  Rig saves it in the agent's file. With none set, the sex's own (`growth`: a man's 0.75, a woman's 0.15).
  `setBodyHair(B, g)`, `growthOf(B)`. A crowd's people draw it by chance in `person`'s range for their sex
  (sim/personLooks.js, a stream of its own).
- **Drawn** (`bodyHair`, uniforms `uBH` = arms, chest, armpits, legs and `uBH2` = back, growth; set by
  operator/sculptLayers.js `applySkin`): a density by region in the bind pose (the forearms most, fading at the wrist;
  the chest's band and the belly's line; the armpits' patch, curled; the shins more than the thighs; the upper back; the
  backs of the hands and the fingers' first segments, [the backs of the hands](#the-backs-of-the-hands)).
  Near, strands: a noise stretched along the hair's lie (down the limb, down the trunk) in the head hair's colour,
  a little darker. Far, the tint they leave (faded where finer than the pixel). Rougher, with a fuzzy sheen. Wet
  (its region's wet or sweat) the strands clump into fewer, darker, glossier locks. None under the briefs or on the face
  (the beard is the groom's). The groom's body shells (the sculpt mode, operator/hairGroom.js) stay for close up.

### Body hair as cards

WP-BODYHAIR (round 246, 2026-12-30): at the close rung the painted hair gets short hairs of its own over it, a few
millimetres to ~2 cm, one card a hair. operator/bodyHairCards.js makes the arrays (pure), operator/bodyHairFig.js the mesh;
numbers in src/files/rules/bodyHair.json `cards`. Tests: test/bodyHairCards.test.js.
- **The same maps as the paint**: the roots on the bare skin (aId 1, below the head) by the painted hair's own density
  (`bhDensityAt`: render/bodySkin.js `bhDensity` in JS, the same regions, the figure's `uBH`/`uBH2` amounts and the
  briefs' mark), a triangle by its density-weighted area. As many as that area × `perM2`, at most the largest budget, in
  one random order. Each root's own density is at least `min` too (a triangle is taken by its middle's; a place in it
  with none, on a patch's edge, is drawn again, up to `tries` times: WP-HANDBACKS, so no root lands on the side of a
  finger by the palm). The colour is the head hair's × the paint's `dark`, the tip a little lighter.
- **Lying along the skin** (`bhLie`): down the upper arm to the elbow and down the forearm to the hand (the bones' axes,
  operator/skinShader.js `VEIN_FRAMES`), down the trunk, the back and the legs, the chest's a little outward (`chestOut`).
  Each is turned in the skin's plane by up to `spread`; the armpits' are curled along their length (`curl`). It rises off the
  skin by `tilt` at the root and curves back to lie on it at the tip, following the skin's curvature along the hair (from
  its triangle's normals), so a hair across a limb stays on it. Shorter when the growth is low (`growthLen`).
- **Skinned with the body**: each hair as its root's triangle (its corners' weights by the root's place, the four
  largest), bound to his skeleton as his body is, so it follows every pose.
- **Both paths, no material of its own**: each card is the hair cards' single strand down a thin card
  (operator/hairCardMaterial.js, `aLay.z` 2, as the brows' and the flyaways'), the material library's organic patched as
  `hairCards:card`; on WebGPU its port draws it (render/tslLook.js `hairCardNode`). Wet as his wettest region (`uFurWx`).
- **The cost**: shown only at the close rung (operator/rig.js `ladderStep`), on his detailed body, within `near` (3 m) of
  the camera and with no outfit painted on his body (operator/garment.js `uGOn`); hidden, not drawn, otherwise. The count
  is the tier's `budget` by render/quality.js `figureLadder.hairCards` (none on lowest and low, 1500 on medium, 3000 on
  high, 5000 on ultra): a prefix of the cards, built once for the largest. Roots his garments by patterns cover are left out
  (operator/clothFigure.js `skinCover`, `skinCovered`). The index is rebuilt only when the budget or the cover changes;
  the cards themselves when his body's geometry, his hair's amounts or his hair colour change. 5000 cards of 2 segments
  are 30 000 vertices and 20 000 triangles in one draw.
- **Not yet**: no shadow of their own (a fraction of a millimetre wide); the kit's rigid gear is not checked (the hairs
  lie within ~2 mm of the skin, under it). The backs of the hands: [the backs of the hands](#the-backs-of-the-hands).
  Where it grows is painted since FEAT-420 ([body hair where it is painted](#body-hair-where-it-is-painted-feat-420)), and
  it rises in the cold since FEAT-421 ([body hair in the cold and wet](#body-hair-in-the-cold-and-wet-feat-421)); the
  overview is [hair zones](hair-zones.md).

### The backs of the hands

WP-HANDBACKS (round 271, 2026-12-30): the backs of the hands and the backs of the fingers' first segments have body hair,
in the paint and in the cards. Numbers in src/files/rules/bodyHair.json `look.hands`, `cards.len.hands` and `cards.hands`.
Tests: test/handBacks.test.js.
- **The bones it lies over** (operator/skinShader.js `HAND_HAIR_SEGS`, from the bare hands' sculpt, sculpt.js handsBare, in
  figure space): per hand the four metacarpals (from by the wrist to the knuckles), the four fingers' first phalanges and
  the thumb's first phalanx, each with its start, its way, its length, its radius and its back (the metacarpals': away from
  the palm) and its share. A metacarpal's span runs from a little before it (towards the wrist) to past its knuckle
  (`meta`), so one window serves every bone. The WebGL program reads them from one uniform array (`uHH`, 54 vec4s,
  `HAND_HAIR_UNIFORM`, shared by every figure's material), not as constants in its text: the figure's fragment program
  is held under its size budget (test/bodyFix.test.js), and `bhHand` is one short loop over both hands' 18 bones.
- **How much** (render/bodySkin.js `bhHand`; in JS operator/bodyHairCards.js `bhHandAt`): a point on a hand (part 4) takes
  the nearest of both hands' bones. Its density is the bone's share (`share` over the metacarpals, `fingers` on the first
  phalanges, `thumb` of that on the thumb's) by where it is along the bone (`along`: on a metacarpal in from the wrist and
  fading over the knuckle; on a first phalanx none on the knuckle, gone before the next joint), × how far it faces the bone's back (`facing`) and is on the bone's own skin (`reach` × its radius). All of it ×
  the forearms' amount `uBH.x`, so it goes by sex, age and growth as the forearms do. The palm, the fingers' sides and
  their further segments have none.
- **Its lie** is the nearest bone's way: from the wrist towards the knuckles on the back of the hand, down the finger on
  its first segment. The paint's strands are drawn out along it; the cards lie along it.
- **Both paths**: the GLSL's `bhDensity` calls `bhHand` on the hands; render/tslBody.js ports it (`handHair`, inside an
  `If` on the hands, so the rest of the skin does not pay for it). No normals of its own: the strands' height goes into the
  figure's relief as the body's does (on WebGPU bent from surfaceNormalView()).
- **The cards** (operator/bodyHairFig.js): a mesh of their own on his hands' mesh (`fig.lod` 'person' 3), built from its
  geometry and bound to its skeleton. At the close rung that is his digit bones (operator/figureDetail.js), so the hairs
  bend with his fingers. They are built again when the hands' geometry changes (shaped for his hands, put on the digit
  bones, a whole hand's pose baked). They take at most `cards.hands` (15 %) of the tier's budget, the body the rest.
  Their length `cards.len.hands` (4 to 9 mm). Gloves (not the bare skin's id) have none.
- **Not yet**: the paint's bones are the sculpt's, so on a hand shaped with longer fingers the first phalanges' hair stops
  a little short of their joint; on a hand whose pose is baked (the near rung's whole hand) the paint is placed by the bind
  pose's bones, not the baked fingers'.

### Body hair where it is painted (FEAT-420)

WP-HAIRZONE4 (round 313, 2026-12-30; part of [hair zones](hair-zones.md#short-body-hair-from-the-same-mask-feat-420)):
the body zones painted with 🌱 Grow here and 🪒 Shave (the Rig's ✂ Groom tab, [painting where hair grows](hair-and-faces.md#painting-where-hair-grows-in-the-rig-feat-419)),
the assistant's `paintHair` and `setHairZone`, or human.html `&hairZone=chest:shave` say where the short body hair grows,
how long it is and which way it lies, in the paint and in the cards. Numbers in src/files/rules/bodyHair.json `mask`. Tests:
test/bodyHairMask.test.js.
- **One small texture** (operator/bodyHairMask.js, pure): 256 × 128 RGBA8 laid out as the trace map's chart
  (sim/traceMap.js `TR_CHART`: each weather region a tile, unwrapped round its axis in the bind pose; 32 texels a cell, about
  8 mm on the chest, 1 cm on the arms). R the density's shape, G the armpits' patch (also how curled), B the length (128 as
  before; a zone's `len` over `lenRef`, at most twice), A the lie's turn in the skin's plane (128 none; a zone's `turn` −1..1
  × `turn` rad).
- **Each texel's point** (`chartPoints`, once, about 0.1 s): its region's axis at v, turned to u round it; on the trunk and the
  upper arms found on the bare body's field (operator/sculpt.js `skinDepth`, which has no hands) along that ray; elsewhere the
  region's cylinder (the limbs' look goes by t along the limb alone). Each tile's part and t (the upper arm t = v, the forearm
  1 + v; the thigh, shin and foot each their share).
- **The default** (`defaultChart`, shared by every figure with nothing painted): the formulas the shader had
  (operator/bodyHairCards.js `bhDensityAt` at amounts 1, the armpits left out) baked at each texel's point, within a byte;
  G the armpits' patch where the formulas had it; the hands' tiles 1 (the shader keeps `bhHand`, × R).
- **Painted** (`bakeChart(zones)`, a few tens of ms): the groom's body zones (base body: `body`, `arms`, `chest`, `armpits`,
  `legs`, `back`, `hands` and the user's own), each mask (bind frame, 8 mm) sampled along the texel's ray (`reach`: a fat or
  thin man's skin is off the default body's) and its value of most weight kept. A built-in zone's mask is its delta over the
  default (the armpits' on G, the rest on R); a zone of the user's own grows by its mask × its density, the most of it and the
  default. A built-in zone's length and turn on its tiles (`zones`; `body` all; `armpits` where G is over `pitLeast`), an own
  zone's where it is painted.
- **The shader** (render/bodySkin.js `bodyHair`, render/tslBody.js `bodyHairNode`): one texture read (the sampler `uBhM`,
  level 0) at the region the trunk's height and side give (every trunk point inside its own tile), else wxRegion's;
  the density R × the region's amount (the trunk's front the chest's, its back the back's; the arms none past the wrist; the
  legs; on the hands `bhHand`'s share × the arms'), the armpits' G × `uBH.z`; the strands drawn out further the longer it is;
  the lie turned about the chart axis's normal. The chest's band, the belly's line, the back, the armpits and the limbs'
  formulas are gone from both programs (the GLSL's body hair 1972 → 1783 characters, the sampler's declaration 24 more):
  `test/bodyFix.test.js` holds the figure's fragment under its budget. 7 of the figure's 8 samplers.
- **Each figure's** (operator/bodyHairMaskFig.js `bodyHairChartOn`, from operator/bodyHairFig.js `stepBodyHair` every frame at
  every rung: a new material starts with the default, operator/shader.js): his looks' groom's zones compared first; his own
  texture when his body zones change the chart, baked again when they change, freed with him; the default otherwise.
- **The cards** (operator/bodyHairCards.js, `o.density`): on his own chart the roots, their length and their lie's turn are
  the chart's (`chartDensity`, the shader's sums on the CPU: the same texel, bilinear), so none grow where a zone is shaved;
  built again when his chart changes. Nothing painted: the formulas, as before, card for card.
- **Its limits** (a zone painted where his region's amount is 0, the trunk's side strip, one body-hair colour, the bake on
  the page's thread): [known limitations](../known-limitations.md#hair-zones-feat-417-to-feat-422).

### Body hair in the cold and wet (FEAT-421)

WP-HAIRCOLD (round 370, 2026-12-30; part of [hair zones](hair-zones.md#in-the-cold-and-wet-feat-421)):
the chill that raises his goose bumps raises his body hair too, and wet plasters it flat. Numbers in
src/files/rules/bodyHair.json `look.cold` and `cards.coldTilt`. Tests: test/bodyHairCold.test.js. human.html `&cold[=0..1]`
holds every figure's chill (render/bodyWetLab.js `cold`; with `&bodyWet` to see it cancelled).
- **The raise**: his material's `uSkM.w`, the goose bumps (operator/rig.js `applyLadder`: his body weather's chill,
  sim/bodyWeather.js `chillOf`/`chillStep`, from 0.25 to full at 0.7, or fear), less the wet of the region:
  `max(0, chill − wet)`. It is 0 past the near rung (the skin's rung under 2), so by distance: far, nothing; near, the paint;
  close, the paint and the cards.
- **The paint** (render/bodySkin.js `bodyHair`, render/tslBody.js `bodyHairNode`, the same numbers: `HAIR_COLD`): the
  strands' stretch along the lie falls from `look.stretch` to `look.cold.stretch` at full raise (a raised hair seen end-on:
  short dashes, not lines), their relief × `look.cold.height`, the fuzz at grazing angles × `look.cold.sheen` (WebGL only:
  the WebGPU port has no skin sheen). Wet the stretch rises to `look.cold.wetStretch` (plastered flat), on top of the clumped,
  darker, glossier wet it had. About 50 characters in the figure's fragment (`test/bodyFix.test.js`: 87 948 of 88 000).
- **The cards** (operator/hairCardMaterial.js, render/tslLook.js `hairCardNode`): each body hair card's `aLay.y` carries its
  wet group (0 trunk, 1 arms, 2 legs, 3 hands: operator/bodyHairCards.js `bhWetGroup`, as skinShader.js `wxRegion`'s
  regions) and its length (× 10, the fraction: `cardLayY`). The material's `uBhWet` holds the four groups' wet (each the
  wettest of its regions, sweat × 0.8: `groupWet`), so a card is as wet as its own part of him (before: all as his wettest
  region); on WebGL it joins the trace's wet (`vTrW.x`, the fragment's `furWetL`), on WebGPU it rides in `vCard.z` (no new
  vertex output). `uBhUp` (x the goose bumps, y `coldTilt − tilt`) turns each single strand about its root, off the skin, by
  y × max(0, x − its wet), before skinning. operator/bodyHairFig.js `bodyHairWeather` sets both every frame; the head's hair,
  the beard and the brows keep 0 (the cold raises only the body's short hair).
- **Its limits** (four wet groups, not left and right; the lift by the mean tilt; the cold's sheen WebGL only):
  [known limitations](../known-limitations.md#hair-zones-feat-417-to-feat-422).

### Wet skin

Built on the body weather (sim/bodyWeather.js: per region wet and sweat, rain from above and the wind's side, drying by
the air, sweat by effort and heat). sim/bodyWet.js adds, stepped in `stepBodyWeather`:
- **A shower** (`env.shower`, mm/h as the rain, no sky needed): water from above on what faces up most, a little on the
  sides from the spray (`showerOn`).
- **The water running down** (`runoff`): what a region holds over `hold` runs on by the rules' `flow` (the head to the
  neck and the chin, the chest to the belly and the thighs, the upper arm to the forearm and the elbow, the hand to the
  fingertips), the sweat over `sweat.run` too (nothing runs off below the water he stands in). Where it leaves him it drips: `st.dripAt` (drops a second at the chin,
  each elbow, each hand's fingertips) raises `st.drip`, and render/bodyWeatherFx.js `dripsFrom` drops them from his
  bones there (the fingertips a hand's length past the wrist).
- **Drying** is the body weather's own, so it dries over time as before.
- **The look** (`wetSkin`, from skinShader.js `wxSurf` on the skin; the same in TSL): darker and glossier (`look.base`),
  the sweat in beads once over `look.bead.from` (cells of jittered drops, each a glossy dome), the rain's beads on skin
  wet under the hold, and the water over the hold in rivulets (thin stripes down the trunk and legs, along the limb on
  the arms). The body hair clumps.
- **The rivulets run** (WP-RIVULETS, round 310, the user's answer 379f): close up the rivulets flow down the skin, on both
  paths. sim/bodyWet.js `rivuletFlow` keeps a phase for each region (metres run along its lie): the speed is
  `rivulets.speed` at full wet (`look.run.full`), `least` of it where the rivulets start (`look.run.from`), times
  gravity's share along the lie, so the water runs downhill in world space (a raised forearm's towards the elbow, the
  trunk's down while he stands, little along a level arm). operator/bodyWeatherFig.js `rivuletsOnFigure`, called each
  frame from the figure's update (operator/rig.js), turns each region's bind-pose lie by its bone (`rivulets.lie`: the
  body's up, or the arm's upper or lower bone) and writes the phases into the material's `uRv` (5 vec4: 18 regions,
  then the gate at `uRv[4].z`). The shader (`wetSkin`; `wetSkinNode` in TSL, its rows in the weather's one
  uniform array) moves the stripes a little (`look.run.trail`) and the gaps between the drops by the whole phase
  (`look.run.gap`: a coarser noise that changes as it runs, with fewer gaps the wetter the skin), so gaps appear
  and travel rather than the streaks scrolling as one. **Level of detail:** they run only on the people's ladder's
  rungs up to `rivulets.maxRung` (0: the close rung). Beyond it the phases are held and the gate is 0, so the shader
  draws the still rivulets of before. The phase wraps at `rivulets.wrap` m to keep the noise precise. Fragment stage
  only: no vertex output added. (WP-GPUVEINS) The arm mesh's band past the wrist (part 1, t ≥ 2) is wet as the hand's
  region but drawn along the forearm's lie, so it has its own phase (sim/bodyWet.js `RIV_WRIST` + side: `uRv[5].x` his
  left, `.y` his right; `uRv` 6 vec4 now): run by the hand's wet along the forearm's bone's slope (bodyWet.json
  `rivulets.wrist`), so its rivulets run the way the forearm's do, not the hand's; both paths (bodySkin.js `wetSkin`:
  the region 10 + side on the arm's part read at 20 + side; tslBody.js `wetSkinNode` the same).
- **On WebGPU** the region's wet and sweat come from `uWx` as one array (`vec4s`: one uniform buffer), indexed by
  `wxRegionNode` (skinShader.js `wxRegion` in TSL); the heights go into the figure's relief (render/tslSkin.js `bumpNormal`), the normal bent from
  `surfaceNormalView()`.
- **Effort and heat from the game**: render/bodyWeatherFx.js puts each man's exertion and body heat on his relief
  (`reliefOn`) in steps of skinRelief.json `liveStep`, so his veins fill as he works in the heat.

**Use:**
- The Rig's Body section: **Body hair** (0..1) under Fatness and Muscle.
- human.html: `&bodyHair=0..1`, `&bodyWet=0..1`, `&sweat=0..1`, `&shower` (or `=mm/h`), with `&effort`, `&heat`
  (render/bodyWetLab.js; `faceLab.bodyHair(v)`, `faceLab.bodyWet({ wet, sweat, shower, effort, heat })`). With
  `&dress=gym` the body shows.
- human.html `&arm=sneeze` (WP-TONGUESNEEZE, FEAT-457): Body expressions' 🤧 Sneeze into the elbow, played once: the
  sneeze on his face, his writing hand's arm (right; `&handed=left` the left, FEAT-468) up with its crook before his face
  and back down (humanPose.json `arms.sneezeR`, `arms.sneezeL`;
  [the sneeze](hair-and-faces.md#sticking-out-the-tongue-and-a-sneeze-feat-457)).
- human.html `&arm=raise|raiseL|raiseR|down` (WP-HUMANPOSE, round 315; the controls tab's arm buttons,
  `faceLab.arm(id)`, null the clip's arms): his arms held so the rivulets' way can be seen, e.g.
  `human.html?n=1&body=male&dress=gym&quality=high&dist=0.9&pitch=-5&bodyWet=1&arm=raise`: the upper arms about
  level, ahead of him and out to the sides, and the forearms rising before him (the hands over the elbows), so the
  forearms' water runs towards the elbows (not the surrender's arms out sideways with the forearms straight up: from the
  figure's rest, the forearm across in front of him, that needs the shoulder past its 90° twist, and the IK then swung the
  elbow up over the shoulder; ahead of him the twist stays 15° or more within it); `raiseL`,
  `raiseR` one arm (the other the clip's); `down` both hanging nearly straight, the water to the fingers. Each hand is
  put by the climbers' IK within the human joint ranges (operator/rig.js `setIKPose({ hands, elbow, limits: true })`:
  operator/jointLimits.js `hingeIK`, the elbow bent about its own hinge within its range, the shoulder's swing and twist
  within the ragdoll's joints of human.rig.json widened by its `joint.shoulder` tuning); the targets from his shoulders
  in his arm's length (src/files/rules/humanPose.json `arms`; ui/humanPose.js `armIK`), set again each frame so a turned
  figure keeps the pose. Tests: test/humanPose.test.js (each pose within the ranges, the forearm's slope).

**Tests:** test/bodySculpt2.test.js: the amounts by sex, age and growth; the growth saved with the body, the Rig's
slider and human.html; a crowd's growth by chance; a shower wetting from above, running down, dripping off the chin,
elbows and fingertips, and drying; the runoff's flow; sweat in beads; the drops from the sites' bones; the GLSL and the
uniforms; the figure's uniforms from his body; the WGSL within the uniform buffers' limit. test/rivulets.test.js: the rivulets running downhill over
time (down the trunk, towards the elbow on a raised forearm), nothing moving beyond the rung threshold, the speeds from
the rules and the wet, the figure's bones turning the lies, both paths' code. The lead's shot: the gym's bare
man's arms his skin (the painted outfit off), nothing covering them; a muscled man's arm, pecs and traps within a
bodybuilder's, no shelf; the woman and the fat man.

**The arms' own veins on WebGPU** (WP-GPUMARKS): skinShader.js `skinDetail`'s arm veins and the external jugular in TSL
(render/tslBody.js `skinVeinsNode`: the same frames, widths and gates, the same `uSkL`, `uVn` and gate), their height in the
pores' relief ([the head on WebGPU](../rendering/renderer-core.md#the-head-and-the-sky-on-webgpu)); test/webgpuMarks.test.js.
(WP-GPUVEINS) The ICT head's material on WebGPU draws the jugular too (`skinVeinsNode` `head: true`), as WebGL's head,
whose program is the body's, always did: the WebGPU head turned shows the vein down the neck's side on a lean man.

**Left:** a hand not sculpted's veins, the tendons and the age's blotches on WebGPU; short hair cards for the body hair
close up (the groom's shells are the sculpt mode's only); the browser checks.

## The lean muscled body fixed (FEAT-379 WP-BODYFIX)

The lead's Edge shot of a lean, muscled man in the gym outfit (`/human.html?n=1&body=male&dress=gym&dist=2.2&pitch=-5&fatness=0.1&muscle=0.9`)
still showed one upper arm a balloon, the pecs two round low masses like breasts, red streaks over the collarbones, chest,
elbow and side, ragged elbows, no body hair and 56 → 34 FPS. The shape numbers are in src/files/rules/bodySculpt.json
`shape`, the skin's in skinRelief.json and bodyHair.json.

- **The upper arm.** The bake was symmetric on both sides; the left arm in the boxer's guard points at the camera, so its
  deltoid is seen end on. The arm deltoid's cap also wrapped the armpit's front fold, so the posed shoulder folded through
  itself (84–172 crossing triangles, none on the average man). sim/bodyLayers.js `surfaceWeights`: the arm's deltoid fades
  out down the arm (`shape.deltoid.arm`) and off the armpit's front (`shape.deltoid.armpit`). The upper arm's most is now
  1.8 cm (was 2.2), the shoulder's crossings 2–15.
- **The pecs.** The lean man's chest fat (negative) made a 1.5 cm trench under the plate, the shelf a breast's crease, and
  the plate's lower edge sat at 1.25 m. Now the plate's lower edge follows `shape.pec` (higher at the middle, its lower fade
  soft, no fuller bottom), the chest's groove at `pec.groove`, and a lean chest's fat flattened (`shape.leanChest`, capped
  and × k). At x 9 cm the plate is now 1.7 cm out at y 1.34 and 1 cm under it (was −1.5 cm): a flat, wide plate.
- **The red streaks.** The bones', veins' and tendons' relief went only into the bumped normal; the red light under the skin
  (lit by `sN0`, operator/shader.js) kept the flat normal, so each ridge's side away from the light stayed red while green and
  blue fell. Now skinDetail adds them to `shM` as well, and `sN0` is bumped by `shM × 1.4 × redFollow` (skinRelief.json).
  The relief's heights in the bump are × `bump` (0.5): a ridge a few millimetres wide reads softer under the skin. Across the
  clavicle the red's saturation at a 50° light is 0.57 (flat skin 0.52, before 0.80). The relief's tint stays bluish.
- **The elbows.** More muscle folded the bent elbow's inside through itself. A crease by the bone frame
  (`shape.crease`: along the arm `t`, the bend's side `c`) lets the biceps, forearm and arm fat off there.
- **Body hair.** It reached the figure (a man's arms 0.6, chest 0.41), but at 2.2 m it is the far tint, which darkened the
  forearm by 13%. bodyHair.json `look.far` is 0.6 (was 0.3), broken up by a patch noise (`look.patch`), and the strands'
  noise is skipped where they are wholly faded.
- **The skin program.** Measured with test/helpers/glStandIn.mjs (the active fragment text, a shadowed directional light):
  before the night 75,683 chars and 0 relief calls; after WP-BODYSCULPT2 85,997 chars with the relief unrolled into 30 calls
  of `rlSeg`. render/skinRelief.js `reliefGLSL` is now one loop over const tables (the features sorted by region, the region
  picking its range, a bounding sphere skipping far ones; `uOpN` keeps the loop rolled): 2 calls, 86,423 chars, 6 samplers.
  The pixel shader no longer evaluates every feature of every region.
  The 2026-12-26 round's merges (WP-SKIN7, WP-NECK2, WP-PERSONBODY) took it to 87,558, over the 87,500 budget; WP-FIX11
  wrote the tables laid into it (the traces' chart, the head's and the hands' frames) in their fewest characters
  (render/shaderPatch.js `glslNum` / `glslVec`: the same values) and dropped the hands' copy of `rgb24`: 86,409.

**Tests:** test/bodyFix.test.js (the bake per side and the posed arm's area, the shoulder's and elbow's crossings, the pec's
profile, the red's saturation across the clavicle and the shader's `shM`, the body hair's far darkening, the relief loop and
its tables against `reliefAt`, the program's size and samplers); test/sculptFigure.test.js's pec edge lower.

**Left:** the browser checks (the lead's shot, FPS and the compile time in Edge).

## How the body bends at its joints (FEAT-494)

Linear skinning (three's own: a vertex's bones' matrices summed by its weights) loses volume where those bones turn
apart: a forearm twisted half a turn collapses to a line at the wrist (the candy wrapper), a bent elbow or knee pinches
thin. The human figure's close and near rungs are skinned with dual quaternions instead (operator/dqSkin.js, written
from Kavan et al., "Geometric skinning with approximate dual quaternion blending", 2008).

- **The blend.** Each bone's matrix is split into its turn (its columns orthonormalised) and the stretch left over;
  the turns and shifts are blended as unit dual quaternions, each flipped to the first influence's side first (q and
  -q are the same turn: summed they would cancel), and normalised: a blend of rigid moves stays rigid, the limb keeps
  its radius. The stretch is blended linearly before it (exact for one bone whatever its scale, plain dual
  quaternions where nothing is scaled; the figure's bones are not scaled today). Normals and tangents are turned by
  the blended turn.
- **Mixed with linear.** Pure dual quaternions round a bent joint out a little; each vertex is drawn as the two mixed:
  `blend` 0.8, a joint's own share where its corrective reaches (the wrist 1: all twist).
- **Correctives.** For the shoulders, elbows, wrists, hips and knees, each frame: the joint's bend (the child bone's
  rest direction turned by its turn relative to its parent) and the way it bends. A vertex weighted to both bones of
  a joint (4 × w_child × w_parent, 1 at an even blend) moves along its rest normal before skinning, by how far the
  joint is bent of its `full`: in on the crease side (`inner`, so the two sides meet instead of passing through each
  other), out on the far side (`outer`: the elbow's point, the kneecap). Nothing baked: it reads the vertex's weights.
- **Twist (WP-DQGPU).** The rig has no twist bones; the twist is spread along the limb by the weights instead. For
  each joint with a `twist` in the rules, its child bone is a segment (from this joint to the next) and each frame
  `jointTwist` takes the twist part of a swing-twist split about the segment's rest direction: of `end` the end
  bone's turn about the segment (the hand's about the forearm, the foot's about the shin), of `own` the segment's
  own about its parent (the upper arm's about the chest, the thigh's about the hips). A vertex's influence of that
  bone is turned about the segment's line by the twist × the share at its place t along it (`root` at the joint,
  `tip` at the next; `own` less the whole turn, holding the skin near the shoulder or hip back): a 180° wrist turns
  the mid forearm by 90° and the elbow by none, the radius kept. Before the blend, on the CPU, GLSL (`dqTwist`) and
  TSL alike, so linear and dual quaternion both use the turned matrices.
- **Where the numbers live.** In the skeleton's bone texture after the bones (made with room by `dqRoom`, written by
  `writeSkinState` each time the skeleton updates): the switch, the blend, a bone→joint table and four texels a joint
  (`JOINT_TEXELS`: its bend and amount; its corrective's numbers and parent; its segment's start and the twist's α; the
  segment's direction over its length and the twist's β; the turn at t is α + β·t).
  `dqSkeleton(skel, on)` makes a skeleton carry it: his own (operator/rig.js) and the close rung's skeleton with the
  digit bones (operator/figureDetail.js: his hands and feet at the wrist and ankle; the digits' own joints linear).
  So every program skinned to his skeleton reads the same (his body, his ICT head, his garments and cloth, his body
  hair, his shadow's depth materials and his garments' (`dqShadow`), the hair cards' shadow (render/cardShadows.js
  hairCardDepth), his stand-in while his program compiles (operator/shader.js makeOperatorLite), the velocity pass
  through its previous bones: render/velocity.js `dq_pre`, `dq_post`) and so does every CPU skinning of his (`skinPoint`, `skinVertexAt`: his cloth's anchors and live
  garments; three's `getVertexPosition` for every skinned mesh whose skeleton carries the state: hair roots, kit
  fitting, the brushes; `skinMatrix` for a hit undone to the bind pose, operator/traceFig.js, the corrective's few mm
  left out). A skeleton without the state is skinned linearly, to the bit.
- **The switch.** `rungAllows(rung).dq` (render/people.js): the close and near rungs where the tier's
  `figureLadder.dq` (render/quality.js: ultra, high and medium 1; low and lowest 0); the far rung's meshes and the
  instanced crowd keep linear skinning. One program for both: the header's switch, not a variant.
- **On WebGPU (WP-DQGPU).** render/tslSkinDQ.js: the same blend, twist and correctives in TSL, reading the bones and
  the state from the same bone texture (three's own WebGPU skinning reads the bones from a uniform array sized to the
  bones and cannot see the texels after them). three's `NodeMaterial.setupPosition` is patched once (imported by
  render/tslMaterials.js) to call it in place of three's skinning where the mesh's skeleton carries the state
  (`skel.dqJoints`); every other skinned mesh keeps three's. Being the prototype's it also serves three's shadow pass
  and every per-material wrapper of setupPosition. Last frame's position for the TAA's velocity from three's
  `previousBoneTexture` (a whole copy of the texture, the state with it). test/dqSkinGpu.test.js evaluates the built
  WGSL against `skinPoint` within 1e-4.
- **The numbers:** src/files/rules/skinning.json (`blend`, each kind of joint's `blend`, `full`, `inner`, `outer`; the
  `figure` table: each joint's kind, parent bone, child bone and the bone at the child's end).
- **Cost:** per vertex about 4 bone texel fetches more for the table, a header fetch, and per influence a
  Gram-Schmidt, a matrix-to-quaternion and a 3×3 product (~150 ALU each, ~600-700 a vertex with the corrective), off
  behind one branch when the switch is off; nothing per pixel. On the CPU a skeleton's 10 joints and 22 bones' turns
  once a frame; a cloth vertex ~3× linear's work.
  The twist: per influence of a segment bone a table read, two texels, a sin and cos and a 4×4 product (~60 ALU).
  The stand-in's vertex stage ~8.6 k characters inlined with it (src/files/rules/shaderCompile.json standIn).
- **Left:** the finger joints (linear; the digits' skeleton is blended but has no correctives or twist); the hair cards'
  shadow on WebGPU offsets its cards' width by three's linear skinning of the direction (tslLook.js skinnedDirection),
  the point itself skinned by the port.

## Fat and muscle that jiggle

What is soft on a body swings against its bones (operator/rig.js `jiggleStep`, sim/softBodies.js `jiggle`).
- `jiggleSpec(B, { tense })` gives a body's eight lumps (`JIG_LUMPS`: belly on the spine, chest, the seat on the
  hips, each thigh, each upper arm, the cheeks on the head), each `{ t, k, c, max, sag }` from the tissue there.
- `t` is his fat at that region (the region's average thickness × his body fat over the average × the region's
  share) plus the loose part of the muscle under it. The tissue rides on what is under it as a layer in shear:
  stiffness falls with thickness and mass rises, so **k ∝ 1/t²** (`kRef (ref / t)²`, held to 190–6500 1/s²:
  2.2–13 Hz), damping ratio 0.3, reach `0.55 t` (5 cm at most). Muscle under it firms it, a tensed body by five; age
  loosens it by a third and lets it hang (`sag`).

| | belly t | k (1/s²) | reach | running, the peak |
|---|---|---|---|---|
| thin runner (8 %) | 1.2 cm | 6500 | 0.7 cm | 1–3 mm |
| average man (18 %) | 4.1 cm | 1277 | 2.3 cm | about 1 cm |
| heavy man (34 %) | 12 cm | 190 | 5 cm | 2.5–4 cm |

- A limb's lumps (thighs, upper arms) are firmer for their thickness and reach less far (`kRef` 900, `reach` 0.3 and
  0.35 of the tissue): bound round the bone, and the limb's own swing is fast.
- **Under clothes by patterns** they swing whole, and the garments swing with them (FEAT-24:
  [the soft skin under them](clothes-and-kit.md#the-soft-skin-under-them)): each garment fitted to his bare body takes
  the lumps of the body's surface nearest it. Where his garments do not follow (not yet fitted, far) what they cover
  swings a quarter as far (a shirt: belly, chest, arms; trousers, breeches, a skirt, a coat, a robe: seat and thighs),
  and as far (`softSkin.json` `follow.underLive`, 0.25) while a garment is simulated live close up.

**On the figure** (`OperatorFigure.jiggleStep(dt)`, called from `update` after the ladder's step): each lump's place
in the world (its bone's matrix of the last frame drawn × its offset on the bone) differenced twice gives its
acceleration, softened over 50 ms (a keyframe's kink is no hammer blow) and held to 40 m/s², turned into the bone's
frame, with 0.3 of gravity's turn from where it hangs standing (on his back a belly flattens, bent over it hangs).
`jiggle(lump, a, dt)` steps the spring (120 Hz substeps), and the offset goes into his material's `uJig` (8 × vec4;
`uJig[0].w` the switch). `fig.tense` (0..1; a strike's clip gives 0.5) stiffens every lump; `jigKick(dir, dv)` (called
by `hitFlash`: a blow) gives them a speed. `JIGGLE_COST` adds up the figures stepped and the ms.

**Drawn** by the one operator program (operator/jiggleShader.js `JIGGLE_VERT`, after the garment's vertex code): the
vertices of each region moved by the lump's offset times a weight worked out there from `aG` (the region and the place
along a limb), the bind position and the normal, as the fat's own domes are laid (sim/bodyLayers.js
`surfaceWeights`); only on the body's own materials (skin, camouflage, trousers, the carrier, webbing, the beard). No
attribute, no mesh and no program of its own; with the switch off it is one branch a vertex.

**The ladder** (render/people.js): the **close rung only** (`rungAllows(…).jiggle`: the tier's `figureLadder.jiggle`,
1 from ultra to low, 0 at the lowest; the rung's budget `closeN` 8/5/3/2/1 from ultra to lowest). On the near, figure
and crowd rungs nothing is stepped and the uniform holds age's sag alone, written once: they keep the silhouette the
muscle and fat bake gives them (the full bake near, the coarse one on the low meshes). Cost: 1.6–1.9 µs a figure a
frame in node; 10–60 µs in the browser, 0.03–0.06 ms a frame for the figures on the rung.

### The flesh pressed

A tight waistband and a seat press his flesh (FEAT-24, WP-JIGGLE; `OperatorFigure.pressStep(dt)` after `jiggleStep`,
the numbers in `src/files/rules/softSkin.json`, sim/softSkin.js): his material's `uPress` (2 × vec4), drawn by
operator/jiggleShader.js `PRESS_VERT` after the jiggle, along the bind normal, on the body's own materials.
- **The band**: the tightest garment with a waistband among his clothes by patterns (trousers, cargo trousers,
  breeches, a skirt, an apron's tie: `band.garments`, each with how tight), while they are fitted to his bare body;
  its middle 1.8 cm under the garment's top edge (`bandOf`). It presses in by 0.22 of the soft tissue at his belly
  (`jiggleSpec`'s `t`; 12 mm at most), the flesh out above and below it by 0.7 of that in a dome 3.5 cm wide: his
  trunk and the top of his legs. The heavy man's 12 mm in and 8 mm out; the lean man's 3 mm. His garments on him take
  the same press (`CLOTH_SOFT_VERT`), so the bulge does not come through his shirt.
- **The seat**: a clip that sits him (`sit.clips`: sitChair, eatSit, sitGround, eatGround, the boat's, the car's, the
  desk's, the king's) flattens his buttocks and the backs of his thighs (what faces back in the bind pose) in by 0.45
  of the tissue there (3 cm at most), the flesh out at their sides by 0.45 of that, eased in and out over 0.25 s.
- Every rung (8 numbers a frame, under a microsecond); with neither, one branch a vertex.

**Files:** `src/sim/bodyDesign.js` (`JIG_LUMPS`, `jiggleSpec`), `src/sim/softBodies.js` (`jiggle`), `src/sim/softSkin.js`,
`src/files/rules/softSkin.json`,
`src/operator/rig.js` (`jiggleStep`, `jigKick`, `JIGGLE_COST`, `pressStep`), `src/operator/jiggleShader.js`, `src/render/people.js`,
`src/render/quality.js` (`figureLadder`)

**Tests:** test/bodyDesign.test.js, test/softSkin.test.js

**Limits:** the live cloth close up does not follow the lumps (what it covers swings a quarter as far); the seat is a
press by the clip, not the seat's own plane (a chair's height or a saddle's shape not read); one band (a belt and a
strap, the kit's belt and the carrier's straps press nothing); no flesh pressed by a hand or another body.

History: [PLAN3 phase FH](../../plans/history/plan3-fa-fn.md#phase-fh--a-humans-body-designed-skeleton-muscle-fat-posture-fat-and-muscle-that-jiggle)

## Digits, working muscles and the LOD per joint

The fingers, the toes and the muscles are the **rig file's**, not code: a rig's `digits`, `chains`, `poses`,
`muscles` and `bones` (public/examples/rigs/human.rig.json, written by scripts/rigDigits.mjs from the sculpted hands;
`node scripts/rigDigits.mjs --check` says whether the file still matches). An alien with three fingers and two
thumbs, or a tentacle of six joints, is a rig file with other digits; nothing in the engine counts to five.

- `digits`: `{ id: { parent (a bone), joints: [{ name, at, axis, min, max }], thumb?, toe?, lod } }`. The human's: five
  fingers a hand (three joints each, the thumb's base its own joint: 30) and a toe joint a foot at the ball (2).
- **How a finger bends** (WP-HANDS3, FEAT-284; the user, 2026-12-25: "the fingers are messed up (unreal way of how they
  are bended)"): each joint turns on its **own hinge** (a digit's `axes`, rigDetail.js `digitHinges`, written by
  scripts/rigDigits.mjs): the digit's axis laid square to that joint's bone, along the knuckles' line; a joint bent more
  than 0.5 rad as sculpted (the thumb's last) on its own bones' hinge. One axis for the whole digit turned the right
  index (sculpted along the trigger 28° out of the hand's plane) round a cone: relaxed it twisted 39° between its joints
  and a fist spread the fingertips 11 cm across against the knuckles' 7.5. Its trigger path is now straight past the
  trigger (its corner bent the last joint 11° sideways), and it has a knuckle's side swing (`axis2`, as a thumb's
  opposition, set by a pose's `oppose.indexR`: 0.483 rad brings it in line with the others in every pose; the rifle's
  grip as sculpted). A man's **ranges** a joint (the digit's `min` / `max`): a finger's knuckle (MCP) 0–90°, its
  middle joint (PIP) 0–100°, its last (DIP) 0–80°, none past straight; the thumb's base −20–45°, its knuckle 0–60°, its
  last 0–80°. The last joint **follows** the middle one (`couple` 0.67, poseCurl) but in a grip (wrapped on what it
  holds) or a pose with `uncouple` (the crimp: its last joints straight). The fingers **converge**: each knuckle's hinge
  turned in the palm's plane by `converge` (index 0.03, middle 0.07, ring 0.12, little 0.17 rad) toward the thumb's
  root, so a fist's fingertips close in a row toward the wrist's thumb side (6.6 → 5.9 cm across on the left). The right
  fist's index curls a little less (1.2 / 1.2 rad) and its thumb lies beside it (the sculpted thumb sits where the
  index, brought in line, closes). test/fingerHinges.test.js walks every pose, the grips by radius, the rifle's grip and
  grips solved on a handle: each hinge square to its bone and along the knuckles' line, every joint within its range,
  the last joint coupled, no twist between a finger's joints, no finger into its neighbour, the tips in order.
- `chains`: `{ handR: { digits: [...], lod: 'close', whole: 'near' } }`: a chain's `whole` is the rung down to which its
  pose is still shown, baked into the mesh as a whole (no bones); the feet have none (no toes at near).
- `poses`: `{ open, relaxed, fist, grip, pinch, point, crimp }`, each a curl per digit (0 straight, 1 the joint's
  limit), an `oppose` per thumb (rad about the thumb's `axis2`, its root's second axis: the metacarpal swung across
  the palm, `poseOppose`; FEAT-284: with one hinge the thumb could only fold in its own plane, through the index or the
  middle finger in a fist and missing the index tip by 4.7 cm in a pinch; the fist now lays it over the fingers' middle
  joints, the pinch brings its tip to the index's, per side `thumbR` / `thumbL` where the hands' binds differ; the Rig
  workbench's skeleton section has a **Hand poses** row per pose, a number per opposing thumb: rig/rigDetail.js
  `setPoseOppose(rig, pose, key, rad)`, clamped to `OPPOSE_RANGE`, 0 removing it) or
  `grip: true, radius`: closed round a handle of that radius (`gripCurl`: each joint bent until the segment
  meets the cylinder; a held object's rig file may give its own radius). `poseCurl(rig, pose, digitId)`. The hand at rest is `relaxed`: the
  fingers curled a little more from the index to the little finger, the thumb by the index (FEAT-254).
- `muscles`: `{ bicepsR: { joint, maxTorque, strength, slot, vein?, face?, lod } }`: the load is the joint's torque over
  its maximum (`jointTorque(joint, parts, g, forces)`, `muscleLoad`), from the segments' masses as posed, what the hands
  carry, the ground's answer and the clip's force tracks (FEAT-201); the human's nine: biceps (60 N·m), forearms (14),
  quads (220), calves (90), the neck (25, it strains the face).
- `bones`: a `lod` per skeleton bone (the human's 22 all `crowd`: always there).

`lod` is the lowest rung it is on at (close, near, figure, crowd); `effectiveLod(lod, cap)`, `lodOn(lod, rung, cap)`,
`detailAt(rig, rung, caps)` say what is on. **The quality can only lower it**: `figureLadder.digits` (2: every joint at
close and the pose whole at near; 1: the whole pose only; 0: none; 2 from ultra to low, 1 at the lowest) and
`figureLadder.muscles` (1 ultra to medium, 0 at low and the lowest).

### On the figure

`detailStep(fig, dt)`, from `update` after `jiggleStep`; `fig.rung` from the ladder:

| rung | what he has | per frame |
|---|---|---|
| close | the digit bones (made once, children of the hand and foot bones; his meshes swap to a shared skin with the digit bones' weights and a skeleton of 22 + 32), the pose (`handPoseOf`: `fig.handPose`, the climbing hold's `crimp`, a fist unarmed or in a fight, the rifle's grip), the toes bent at the ball when the foot is pitched on it, the muscles working | the joints posed, the torque of 9 muscles |
| near | the hands' pose baked into the hands' mesh once per pose (cached per mesh and pose), 22 bones, no toes, no muscles | nothing (a key compared) |
| figure, crowd | the skeleton's own bones | nothing |

- **The bare hands** (FEAT-284, WP-HANDS2; operator/sculpt.js `buildHand`, `bareHandOf`, `gHandBare`, chunk
  `handsBare`; operator/rig.js `sculptedBareHands`): every bare-handed figure (the sailor, the faces page, the Rig's
  agents without gloves, the crews) wore the soldier's gloves recoloured (`bareHands`, now only a fallback): the
  fingers melted into each other round the rifle's grip, all four 3.8 / 3.6 / 3.1 cm, the glove's knuckle pad (id 12)
  a tan plank across them, at the glove's 3.5 mm spacing. Now each digit is a **chain** laid on the path the grip gives
  it at a man's proportions (`DIGIT_LEN`, joint to joint, the last to the fingertip: index 4.0 / 2.5 / 2.1, middle
  4.5 / 2.9 / 2.2, ring 4.2 / 2.8 / 2.2, little 3.4 / 2.1 / 2.0 cm; each joint placed where the path is that far from
  the last, `chainOn`), and those chains are the digit bones (scripts/rigDigits.mjs), the gloves' fingers and the bare
  hand's alike. The bare hand: the palm (the metacarpals fanned from the wrist to the knuckles, the palm's pad, the ball
  of the thumb, the heel under the little finger, the knuckles' heads, the wrist) blended into one; each digit tapered
  capsules on its own bones (`DIGIT_R`: 1.9 cm across at a finger's root, 1.3 at its tip) blended into the palm only
  (the min of palm-with-each-digit: two digits never melt into each other however close they lie), a nail on each last
  phalanx. **A finger's shape** (WP-HANDS3, FEAT-284; sculpt.js `FS`, `sdFinger`): no tube: wider across than deep
  (`acr`, the depth `back` of it), its back round with a knuckle's bump at each joint's root (`knuck`, `knuckW`) and
  two creases across it (`crease`), its palm side flattened (a superellipse, `flat`) with a pad under each phalanx
  (`padd`) and the tip's pulp (`padF`); the nail bed set into the tip (the skin grooved round it, `nailGroove`, the
  nail raised `nailUp` over it, not a cap on it); a web between neighbouring fingers from their knuckles (`web` of the
  first phalanx, `webR`), the palm `palmT` thick. Sculpted in two boxes, one round each hand
  (`polygonizeBoxes`), at `LOD[lod].handsBare` (full 1.6, game 2.4, far 3.6, low 9 mm: ~47 k triangles at game, the
  gloves 35 k). Its geometry says `userData.digitsRigid`: past the knuckle a vertex is wholly its segment's bone
  (behind a joint's pivot the bone before's; the thumb's first knuckle blended, the ball of the thumb round it no sphere
  on its pivot), the knuckles' blend kept and smoothed, the rigid vertices kept from the smoothing, the webs stretched
  rather than folded. Its occlusion (baked curled round the grip it was sculpted in) lightened (`BARE_HAND_AO`).
  **The wrist** (WP-HANDS3): the hand bone's pivot is the sculpt's wrist, ~8 cm from the middle finger's knuckle (`P.wff`;
  it was 4.9: the palm short), the palm, the glove's palm and the heel of the hand reaching back to it. The elbows stay
  solved for the old wrist (`P.WRc`, `P.WLc`) and the forearms' flesh and sleeves end where they did, so the drapes,
  the cuffs and the welded seams are unchanged; the forearm 24–26 cm. The thumb's base joint stays where it was
  (scripts/rigDigits.mjs measures the digits from `Hd.Wc`). Everything held in the hand bone's frame moved with the
  pivot: the rig's attach points and knuckle contacts (human.rig.json), carry.js's hand sockets, the bow's wrist
  (rig.js `BOW_WRIST`), the first-person cuffs (player/view/viewModel.js). The soldier's gloved fingers are still
  sculpted blended round the grip (left).
- **The skin close up** (WP-HANDS3; src/files/rules/skin.json `spotFade`, makeup.json `freckles.spot` / `edge`): the
  skin's thresholded patterns (the criss-cross of lines and the pores in garment.js `skinSurf`, the goosebumps in
  skinShader.js, the freckles in faceMakeup.js) were faded to their mean by their cells' size, but a spot or line is
  several times finer than its cell: at 0.6–1.4 m each pixel caught a spot or missed it, a red speckle on the forearm
  (the relief lights the green and blue, not the red). Each now fades by its spots' size (`spotFade`: lines ×3, pores
  ×2.5, goosebumps ×2; freckles ×2.2) and a freckle's edge widens to `edge` pixels (test/handsAAA.test.js: each
  pattern's speckle, its shimmer past what a pixel's own average shimmers, under 0.003 at 0.6, 1 and 1.4 m on 1080 and
  2160 lines).
- **The hands' skin with the digit bones** (`fineSkin`, FEAT-284; human.rig.json tuning group `digitSkin`): a hand
  vertex goes to its nearest finger segment wholly within `reach` × the segment's radius + `pad`, fading to the hand's
  out to `fade` ×; no end past a fingertip (the tip's rounded end and a bent joint's outer corner follow the finger:
  they stayed on the hand bone and stretched back to the grip, "a crippled man" on human.html at dist 1); a finger's
  skin begins `before` of its first segment behind its knuckle. At a joint the skin is split by the plane halving the
  joint's bend, blended over `band` × the finger's radius × its bend (WP-HANDS3): split at the pivot the back of each
  joint folded inside out as the finger straightened, and the thumb's nail lay half on the bone before: the black nail. The triangles joining two digits (the gloved sculpt
  blends the thumb's tip into the finger it rests on, and the fingers side by side) are folded (`apartDigits`, a vertex
  a digit's own past `apart` of its bones), the weights smoothed `smooth` passes over the mesh. The right index's
  joints are placed along its straight trigger finger at the other fingers' proportions (scripts/rigDigits.mjs: 3.7 /
  3.5 / 3.0 cm; they were the sculpt's 6.5 / 1.85 / 1.85). A fist at game lod: the worst 1 % of the hand's edges ×24.5
  → ×2.0 of their sculpted length, the worst ×73 → under ×9 (test/handFingers.test.js: the digits' proportions against
  a man's, the rig file against the sculpt, skin only on the bare hands, no triangle joining two digits past the web
  line, a finger's vertices on its own bones, no finger's posed skin inside another digit in a fist, relaxed, open,
  point or pinch, the thumb's opposition, the hand's size, the joints' bends and the stretch at the close and the near
  rung).
- **human.html** `&hands=guard|rest|<pose>` (`faceLab.hands(name)`): unarmed he idles in a boxer's guard, the fists
  25-41 cm before his chest at his chin's height: at `dist=1` they are much nearer the camera than his face and look
  oversized; `rest` stands him empty-handed (the hands down, relaxed), a pose name holds it in the guard.
- **Working muscles**: `uMus` (3 × vec4, operator/jiggleShader.js: the biceps, forearms, quads, calves and the neck
  bulging along their bone, `uMus[2].w` the switch, one branch a vertex when off) and `uVn` (operator/skinShader.js:
  the veins of the arms, the neck and the hands up with the strain); `fig.musTense` hardens the jiggle's lumps over
  them; the neck's and the arms' strain over 0.6 gives the face `vocalExpr = { expr: 'strain' }`.
- `forcesNow(fig)` lists what acts on him now (his clip's force tracks, the ground under each foot or the ball of it,
  what each hand carries or holds him by, `fig.loads`) for the Rig's View › Forces; `detailStats(fig)` what he has on;
  `DETAIL_COST` adds up the figures stepped and the ms, the skins and bakes made, the mesh grips solved.
- **In the Rig** time is held (the frame shown: dt 0): the digits, toes and muscles settle at once there.

### A grip on the held thing's mesh

What a hand holds (the knife in his right hand, a carried object in one or both; `heldObject(fig, s)`) closes its
fingers on its own mesh, not on a radius: `gripOnMesh(rig, ids, points)` takes the object's vertices within a hand's
span of the palm, in the rig's bind frame (the hand bone's, his body's map undone), and closes each digit from its
`open` pose toward its `fist` (`solveGrip`: all its joints together; a bone stops where its flesh, the joint's `r`,
meets a point, the joints past it keep closing and wrap on; nothing met: a fist). Solved once when it is put in the
hand (the real knife: 2–4 ms in the browser, ~9 ms the first time) and again only when it moves in the hand (a
centimetre, a few degrees); its pose `mesh:<s>:<hash>` is shared by every figure with the same grip, and the near rung
bakes it as any pose. A carried object with `solve: false` keeps its radius.

The solve is warmed while the page loads (operator/figureDetail.js `warmGripSoon` → `warmGripSolve`: run a few
times on a made-up handle when the page is idle, in a browser only, once), so the JIT and the rig's tables are ready
and the first grip in play has no hitch (it was ~230 ms); its time is added to `DETAIL_COST.warmMs`. Test:
test/gripWarm.test.js.

### The fingers' contacts

A contact of the rig file (FEAT-201) with `digits` and `u` acts on those digits' joints (0 their roots, 1 their tips),
on the bones up close and where they are on the hand farther off.
- `knucklesR`, `knucklesL` (index and middle knuckles, a 45 × 22 mm patch, 3 kg behind it) land the chain punch (its
  strike track's contact; sim/closeCombat.js `moveContact` takes the move's own contact for the blow).
- `gripR`, `gripL` give a grip's friction (μ 0.6) and a pad's area: `gripForces(rig, ids, kg, { mu, hook, squeeze,
  touching })` is the force each digit holds with (Σ N = m g / μ, the thumb against the fingers together, the middle
  finger most; hanging from a crimp the fingers take his weight, the thumb none). `forcesNow` lists each digit's `grip`
  force (internal: it holds the thing, it does not push him) where it touches; the forearm's load counts them (a 2 cm
  lever a finger).

### The other kinds' digits

The same tables, in each kind's own rig file (FEAT-202, WP-DIGITS, 2026-12-26): written by `node
scripts/kindDigits.mjs` (`--check` says whether the files still match) from each kind's figure (the parts' places of
the dog's, the cat's and the crow's figure.glb, the horse's skinned bones) and src/files/rules/kindDigits.json (how
many toes, their joints, lengths, ranges, the lods, the poses, the muscles). A bone of these tables also carries its
`at` (m, the figure's frame at its unit size), so the Rig's **View › LOD** draws a kind whose meshes do not name their
bones (rig/rigBench.js `lodOfFile`: a bone or a digit's joint not found by name at its file's place). The far rungs
drop the digit bones as the human's do (`detailAt`: no digit joint at the figure or the crowd rung on any kind).

| kind (rig file) | digits | close | near | figure, crowd |
|---|---|---|---|---|
| dog (animals.rig.json `dog`, the shepherd's figure) | four toes a paw (two joints and the claw's tip; counted from the inside, 2 to 5), a dewclaw high inside each fore leg; poses stand, dig, curl; shoulders, haunches, the neck and the jaw (25 N·m) | 34 digit joints, 6 muscles | the paws posed whole | 19 bones at the figure rung (no ears), 12 in a crowd (the trunk, the legs, the tail's root) |
| big cat (animals.rig.json `parted`, the cat figure at its unit: a tiger's shoulder; the house cat and the leopard the same shape smaller) | four toes a paw of three joints, the last the claw's: sheathed (bent up, −1 rad) standing, out (+0.4) in `claws`, `knead`, `curl`; a dewclaw of two joints on each fore leg; the jaw 450 N·m, the haunches 900 | 52 joints, 6 muscles | the paws whole | 20, 13 |
| bird (animals.rig.json `bird`, the crow's figure) | four toes a foot as the figure lays them (three forward of three joints, the hallux back of two); each wing's alula, major and minor digit at the wrist; poses stand, perch (`grip`: the toes closed round a branch of 8 mm), spread, land; the pectorals, the upstroke's muscles, the feet's perching lock | 30 joints, 6 muscles | the wing digits only (8 joints), the feet whole | the wings posed whole at the figure rung; 5 bones in a crowd |
| horse (horse.rig.json) | one digit a leg below the fetlock (its bone 3): the fetlock, the pastern and the coffin joint, the pastern sloped forward, the hoof's toe on the ground; poses stand (the fetlock let down), lift (folded back in the stride), tip (a hind leg resting); the shoulders 1200, the haunches 2500, the gaskins, the neck | 12 joints, 7 muscles | the hooves' joints still (12) | the hooves posed whole at the figure rung; 24 bones in a crowd (no ears, jaw, tail's end) |
| alien (alien.rig.json, a new kind) | three long fingers of four joints (index, middle, outer) and an opposable thumb of two (`axis2`) a hand, two toes a foot; poses open, relaxed, fist, grip, pinch (the thumb to the middle finger), point; slender muscles | 36 joints, 7 muscles | the hands whole | the 18 bones |
| robot (robot.rig.json, a new kind) | a three-jaw gripper a hand: the jaws 120° apart round the wrist's axis, a pivot and a finger joint each, closing on the axis; poses open, closed (the tips together), grip, pinch; its actuators as muscles (stall torques, no bulge), run out to the figure rung | 12 joints, 8 actuators | the grippers whole | the grippers whole at the figure rung |

The alien and the robot have no figure yet: their skeleton is laid out by the rules (a 1.35 m and a 1.75 m humanoid on
the human's bone names, the arms hanging) and the Rig shows them as a marker (its Object list: Creatures › Alien,
Machines & props › Robot; `rig.html?pick=rig:alien`). The creatures' own code poses these tables up close (below);
the alien and the robot have no figure to pose yet (left).

Test: test/kindDigits.test.js.

### The creatures' digits posed up close

FEAT-202, WP-CREATUREDIGITS (2026-12-30): the dogs', the big cats', the birds' and the hoofed beasts' own code
(render/dogs.js, render/animals.js, render/beasts.js) poses the digits of their rig files' tables by the rung, with the
tools the human's fingers use (rig/rigDetail.js `poseCurl`, `lodOn`; the quality's `figureLadder.digits` can only lower
it), and skins their meshes to them: render/creatureDigits.js, its numbers src/files/rules/creatureDigits.json.

| kind | the bones | the skin | up close (live) | near | figure, crowd |
|---|---|---|---|---|---|
| dog (`animals#dog`), big cats (`animals#parted`: cat, tiger, leopard, lion) | a chain a toe under its paw's mesh, a dewclaw under the lower leg's (`layQuadDigits`: each leg's places matched to its rig file's by its top and lower leg) | the paw's vertices within `skin.reach` × the toe's r of a toe's bone on it, blended with the bone before across each joint's plane (two bones a vertex: mergeCreature's `userData.digitSkin`, the bone's inverse its place in the paw at rest); the dewclaw has no shape of its own (its bones posed, no vertex) | by the stride's phase (its gait's offsets, as the legs are swung): the toes spread under the weight (`quad.<kind>.spread`, the outer ones most), pushed off at the end of the stance (`push`, bent up), curled as the paw swings forward (`swing`); an act's pose (`anims`): a dog asleep curled, a cat's claws out to pounce, jump, snarl or bite, curled asleep | the paws held at the stand pose (set once) | at their bind |
| bird (`animals#bird`) | a chain a toe under its own toe mesh (each foot matched by its side); the alula a bone under the hand's first ray; the major digit's joints the feather rays nearest their places (one turn added to the wingbeat's flex); the minor fused beside it (posed, no vertices) | each toe mesh on its toe's bones; the hand panel's leading edge from the wrist out to `bird.alulaU` of its span on the alula's bone | toes: standing `stand`, perched (`a.perch`) the `perch` grip, `tuck` in the air, `land` landing and afloat, a foot closed by `walkClose` as its step lifts it; wings in the air: `spread` on the downstroke, swept toward `stand` by `upstroke` on the upstroke, `land` landing; on the ground at their bind (the folded wing is folded by its arm and panel) | the wings' digits still live (their lod is near), the feet held at stand | at their bind |
| horse, deer, cattle, sheep, goat, boar (`horse#horse`; `hoof.species`; WP-ANIMALTOOLS the last four, their figures' legs the horse's bones) | the pastern and the coffin joint a leg, bones under its bone 3 (the fetlock, the gait's own) at the table's places scaled by its cannon against the horse's; added after the figure's bones, out of `F.b` (`hoofDigitTemplate`, once a hide and its bones' places) | the hide and the hooves on bone 3 shared with them across each joint's plane (`hoof.band`) | on the ground the stand pose and the weight through the stance (`hoof.load`: the pastern let down, the coffin against it), toward `lift` as the leg folds, a horse dozing on its right hind's toe (`tip`), lying folded; at contact the pastern and coffin turn the hoof back level against the leg's pitch (`flat`, `pastern` its share) | live too (the hooves' lod is near) | at their bind |

The rung by the distance from the eye: `rungs.<kind>` (close, near, figure; m × the tier's `creatureLod`, as the
animals' other rungs); no eye (a test, the far rungs): `noEye`. A chain is held whole (its pose set once, nothing a
frame) only nearer than `wholeFarthest` (near); farther every bone is at its bind, as the meshes were made: the far
rungs draw what they drew and do nothing more a frame than compare a key (`digitsActive`; the skeleton's few added
bones are multiplied with the others). A digit follows its target at `rate` (dt 0, the Rig's held frame: at once).

**Cost**: up close the dog's 34 joints, the big cat's 52, the bird's 30 (its toes and wings), the horse's 8 bones
(12 joints, the fetlocks its own) set a frame (`DIGIT_COST`); nothing far off. No shader changed, no material added.

**Files:** `src/render/creatureDigits.js` (`layPartDigits`, `layQuadDigits`, `layBirdDigits`, `hoofDigitTemplate`,
`beastDigitState`, `creatureRung`, `digitsActive`, `stepDigits`, `quadWant`, `birdWant`, `hoofWant`),
`src/render/animals.js` (`mergeCreature`'s `digitSkin`, `poseAnimalDigits`), `src/render/dogs.js` (`poseDogDigits`),
`src/render/beasts.js` (`hoofDigits`, `legCycle`'s `F.legF`, `F.legS`), `src/files/rules/creatureDigits.json`.

**Tests:** test/creatureDigits.test.js. The alien's and the robot's figures and the dragon's wing (its fingers are its
own rays, folded and spread by render/dragon.js `wingShape`; dragon.rig.json has no digits) are left.

**Cost**: in node 8.5 µs a figure for the digits, the muscles stepped 15 times a second; in headless Chrome on the
laptop 0.61 ms a frame for a figure at close (240 skinned bones against 176 off), 0.037 ms at near (no bones added: the
baked hands), nothing at figure and crowd; four figures close in bodyParade 0.95 ms, the GPU unchanged; the squad in
windowEntry at the game's view has none close: 0 ms. Draw calls and triangles are the same on and off.

**Files:** `src/operator/figureDetail.js` (`detailStep`, `handPoseOf`, `forcesNow`, `detailStats`, `DETAIL_COST`),
`src/rig/rigDetail.js` (`poseCurl`, `gripCurl`, `jointTorque`, `muscleLoad`, `effectiveLod`, `lodOn`, `detailAt`,
`gripOnMesh`, `solveGrip`, `gripForces`), `public/examples/rigs/human.rig.json`, `scripts/rigDigits.mjs`,
`scripts/kindDigits.mjs`, `src/files/rules/kindDigits.json` (the other kinds': animals.rig.json, horse.rig.json,
alien.rig.json, robot.rig.json),
`src/operator/jiggleShader.js` (`uMus`), `src/operator/skinShader.js` (`uVn`)

**Tests:** test/rigDetail.test.js, test/kindDigits.test.js

History: [PLAN3 phase HA](../../plans/history/plan3-gr-hb.md#phase-ha--digits-muscles-and-the-lod-per-joint-rigdetail)

## Hands sculpted

His hands' own shape and nails (FEAT-378, WP-HANDSCULPT), saved in the agent file: their anatomy with his body
(`body.hands`), their styling in his looks (`looks.hands`; [body against looks](#body-against-looks), WP-HANDSPLIT;
sim/handShape.js `normalizeHands`; numbers in src/files/rules/hands.json), laid over the baked bare hands (sculpt.js
`handsBare`, baked by WP-RIGFAST) after the bake: sculpt.js is not touched, nothing is re-sculpted.

- **Fingers**: each finger's length (×0.8–1.25) and thickness (×0.75–1.4): `fingers.all`, a role (`index`: both hands,
  mirrored) or one digit by its id (`indexL`); an id over its role over all. The hands' mesh is moved in its bind pose
  along each digit's chain (operator/handSculpt.js `shapedHands`): each bone longer by the length, the knuckle kept; the
  flesh round it wider by the thickness, fading in over the first bone's first third; a vertex between two digits (the
  webs) moved by both, weighed by its distance to each, so nothing tears. The digit bones follow (`shapedRig`: a copy
  of his rig file's digits with his joints and radii; figureDetail.js `detailStep` plays it), so the hand poses and
  grips close as before: a grip's curl is worked from the bones' lengths (rig/rigDetail.js `gripCurl`, WP-ARMS2's grip
  radius), and a pose's curl of a long finger is eased (`clearPalm`) where its flesh would lie deeper in the palm than
  the sculpt's own finger's (in practice a longer finger's fist lies further out: nothing eased).
- **Nails**: their length past the nail's end (0–20 mm; 0 trimmed as sculpted) and shape (rounded, square, pointed).
  Every bare hands' mesh has its nails marked (`markNails`: the uv's x .3 on a nail's footprint, its slot 1..10 in
  the uv's y); a length adds a plate on each nail past the fingertip in its shape's outline, curved across as the nail
  is and drooping a little, rigid on the last bone (figureDetail.js `fineSkin` reads its `userData.digitOwn`).
- **Polish**: `polish: { colour, gloss, nails: { <role | id | L | R>: { colour, gloss } | 'none' } }`: on all nails, a
  hand or one nail. Drawn by the skin's own program on the nails' marks (operator/handShader.js `nailSurf`; uniform
  `uNl`): a bare nail pinker over its bed, its free edge pale and glossier than the skin; a polish its colour and gloss.
  No new material: the hands' skin region of the figure's own.
- **Fat** (0 lean … 1 plump; neutral 0.4 the sculpt's): the body's (WP-HANDLOD, the user's answers 705, 706: no fat of
  the hand's own; [one fat, age and stiffness](#one-fat-age-and-stiffness)): his body's fat (`layers.fat.total`) read as
  the hand's (hands.json `fat.fromBody`) inflates or thins the hand along its normals (faded out at the wrist; in steps
  of `fat.fromBody.step` 0.1, sim/handShape.js `withBodyFat`, so a crowd shares few designs) and sets the relief.
  What shows through the back of the hand (render/skinRelief.js `reliefOf`, shared with the body: src/files/rules/
  skinRelief.json) rises as the fat goes down, with the body's skin's age and as its skin is looser: the knuckles' bones (a rise lean, a dimple plump), the
  extensor tendons from the wrist to the knuckles, the veins (the back of the hand's network); live, warmth (the hand's
  sweat) and effort (its muscles' load, `uVn`) raise the veins and tendons (operator/handShader.js `handSkin`,
  uniform `uHd`; skinShader.js `skinDetail` leaves the hands to it then).

- **Gloves over them** (WP-HANDS3): the soldier's gloved hands (and a `gloves` shell, drawn as them: operator/
  clothFigure.js) are shaped for his hands as the bare ones are (`glovedHands`: a hands' mesh with the glove's id 4):
  moved along each digit by its length, round its bones by its thickness, taken over the knuckle (a thick-fingered,
  big-knuckled design shows through the leather; the bare flesh keeps its knuckle), out along the normals by the hand's
  fat (a wider palm); each fingertip carried out along its last bone where the glove's own room past the bone's end is
  short of the flesh there and his long nails with a clearance (hands.json `glove`: knuckle, fleshPast, nailClear,
  stretchFrom), so nothing pokes through; no nail plates on a glove. His digit bones are shaped with the gloves as with
  bare hands (figureDetail.js `detailStep` shapes them by the design of the mesh he wears: `handsMesh` → `h`).

One mesh a design (`shapeKey`: fingers to 0.01, nails to 0.5 mm, fat to 0.05) and hands' mesh (bare or gloves), shared by
every figure with those hands, at most `cache.budget` (24) at once, those being made counted: past it the least recently
worn one not worn for `cache.idleMs` (2 s) is let go (its own buffers freed, those it shares with the sculpt's kept) for
the new design; none such, the figure keeps the sculpt's hands and the sculpt's bones with them (mesh and bones always
agree) until one is (`handCacheInfo()`, `HAND_COST.refused`, `evicted`). A design takes ~130 ms the first time: where
there are workers it is made in one (operator/handShape.worker.js, one of the page's pool, ui/workers.js kind `hands`;
the figure wears the sculpt's hands meanwhile), else on the page's thread (node, the tests); both run the same arrays
(operator/handShapeBuild.js `shapeHandArrays`: the moved positions and the long nails' plates; handSculpt.js assembles
the geometry over the sculpt's buffers). A crowd's hands by chance (sim/personLooks.js `personOf`, `crowdHands`: hands.json `crowd`): one of
four finger types, polish by sex's chance, long nails with some of it; the fat left to the body.

**Where**: the Rig's Agent tab (rig/handsPanel.js): the Body pane's Hands section under the skeleton, his anatomy (a
finger on both hands or one, its length and thickness; no fat slider: a note that fat, age and the skin's stiffness are
his body's); the Looks pane's Hands section, his styling (the nails' length and shape; the polish on all nails, a hand or
the finger picked). human.html: `&fingerLen=1.15&fingerThick=0.9&nails=6&nailShape=pointed&polish=%23b0122a&gloss=0.8`
(the hands' fat: `&fatness`, the body's; an old link's `&handFat` is ignored), `faceLab.handLooks({ … })` live.

**WebGPU**: render/tslHand.js `handSurface` (the same uniforms and rules: the nails, the polish, the veins, tendons and
knuckles as a height on the surface's own normal, render/tslSkin.js `bumpNormal` with `surfaceNormalView`). The gloves
are the same shaped mesh on either backend; the nails, polish and relief are the bare skin's alone (none drawn on a glove).

### The hand's skin close up

The user (2026-12-30): "hands and body should be texturized, hands do have knuckles with wrinkles and inside the palm has
lines etc." (WP-HANDSKIN, round 320). At the close rung only (hands.json `lod.skin` 0: operator/handSculpt.js `handState`
sets `uHd.w` 2 there, 1 at the near rung, 0 further out; and only where the skin's fine detail is on, `uSkM.z` 0 or 3),
faded by the pixel's footprint (`aF`), the hand's skin gets its fine relief (operator/handShader.js `handFine`, called
first in `handSkin` so the palm's side is reached; numbers in hands.json `skin`):

- **The knuckles' wrinkles**: a band of grooves (about a millimetre apart, ±3 mm) across the back of each finger joint,
  wavering a little and bowed towards the finger's sides: the middle joints' the strongest, the last joints' and the
  knuckles' (the fingers' bases) fewer, the thumb's two; deeper with the skin's age (`uSkL.z`). They are static: the
  fragment has no finger's bend, so they do not stretch flatter as the finger bends.
- **The fingers' flexion creases** on the palm's side: the base crease past the knuckle, a double crease at the middle
  joint, one at the last joint, the thumb's.
- **The palm's lines** in the palm's own frame (u across it, v along it): the heart line (the distal transverse
  crease), the head line (the proximal one), the life line (the thenar crease round the ball of the thumb) and the
  wrist's crease, each a curve through three points with its strength.
- **The pores and the skin's grain** were already there on the hands as on the whole body at the close rung: garment.js
  `skinSurf`'s pores (~0.9 mm cells) and fine criss-cross of lines (render/tslSkin.js `skinBase` on WebGPU), and the
  age's fine crepe (skinShader.js `skinDetail`). **The fine hair** on the backs of the hands and the fingers' first
  segments is [the backs of the hands](#the-backs-of-the-hands)' (WP-HANDBACKS: the paint's `bhHand` and the cards).

Each is laid on the hand's bones in the bind pose (`HAND_FINE`: the fingers' first phalanges, the thumb's, the second
phalanges; per bone its start and end joint, `JOINT_KINDS` prox, thumb, mid: hands.json `skin.joints`), measured along the
bone from the joint, across it (faded to its sides) and out of its back (the wrinkles) or its palm side (the creases). The
bones, palms, joints' numbers and lines go to the program as rows of the uniform `uHH` after the hair's 54
(`HAND_FINE_ROWS`, `HAND_FINE_AT`; operator/skinShader.js `HAND_BONE_UNIFORM`), with the hands' frames and the arms'
vein frames (`ARM_ROWS_AT`, read by `armVeins`, `handVeins` and render/bodySkin.js `bsLie`), which left the program's
text for it: the figure's fragment is about 90 characters shorter than before (test/bodyFix.test.js test 6). `handFineAt`
is the same in JS (no pixel fade, no jitter). **WebGPU**: render/tslHand.js `tsl_handFine` (one WGSL function, worked only
where it is on: an If), the same rules and bones as constants, its height into the relief on `surfaceNormalView`.
Tests: test/handSkin.test.js.

### Body against looks

The user (2026-12-30): "keep difference between body variations and look variations" (WP-HANDSPLIT):

- **Body variations** (anatomy; `body.hands = { fingers }`, sim/body.js `normalizeBody` keeps it with his
  proportions, layers and sculpt, so it follows his build): the fingers' length and thickness. The hand's fat and the
  knuckles', bones', tendons' and veins' relief follow his body's fat, age and skin's stiffness (WP-HANDLOD: no hand fat
  of its own; an old `body.hands.fat` is read and dropped). Edited in the Body pane; kept through a preset or design picked (`presetBody`, `designBody`,
  `sexBody` keep it).
- **Look variations** (styling; `looks.hands = { nails, polish }`): the nails' length and shape, the polish's colour
  and gloss. Edited in the Looks pane.
- **Drawn merged** (operator/handSculpt.js `handState`, sim/handShape.js `mergeHands`): the anatomy his looks'
  own where they have any (an old save not loaded through `normalizeAgent`, faces.html's `faceLab.handLooks`), else
  his body's, else the person his looks take (`personOfLooks`: its `build.hands`; a man with no body of his own, as
  the Rig draws him, or a body of his own without hands); the styling his looks'. A man's own polish no longer takes his
  person's finger type away (it did while both lived in the looks). A body that says nothing but his hands (`handsOnly`: a man with no body of
  his own whose fingers were set) counts as none: he wears his person's class body (or his sculpt's) with those hands
  (`ownBody`, `withHands`: render/enemies.js, render/people.js, public/library/models/squad.json, rig/stage.js `looksOn`).
- **Old saves**: `normalizeAgent` moves the anatomy of an old `looks.hands` into `body.hands` (`splitHands`;
  a body's own hands win), so it draws the same; an old hand fat (in either) is read without error and dropped
  (WP-HANDLOD): such a hand now draws by his body's fat.
- **The head skin's stiffness** (WP-HEADCLOTH4, the user's answer 488: "stiffness is skin related, hence body related and
  not look"): `body.headSkin = { stiffness }` (sim/headCloth.js `normalizeHeadSkin`), a body variation; an old
  `looks.headSkin` moved there; a body of only it counts as none of his own, as the hands' (`handsOnly`, `withHands`).
  [The skin like cloth](hair-and-faces.md#the-skin-like-cloth-pulled-shaken-a-dogs-head-feat-377).
- **Crowds** (sim/personLooks.js `personOf`): the hands' type (the fingers) drawn from the same stream as before, kept
  with the person's body (`build.hands`, on its class body: `classBody`), the nails and polish with the looks.
- **By the rung** (hands.json `lod`, `handLod`): close up (rungs 0 close and 1 near) his own design (the shaped mesh
  and bones: the fingers, long nails, the body's fat) and the relief through the skin, at the close rung the skin's fine relief
  too ([the hand's skin close up](#the-hands-skin-close-up)); farther (2 figure, 3 crowd) the shared
  sculpt's hands and no relief (uHd off), so no ~130 ms design is made for a figure nobody sees closely. The polish (a
  uniform) is kept at every rung.
- **Gloves** are gear on the hand: they take his anatomy as the bare hands do (`glovedHands`, shaped by the same
  design: the fingers' length and thickness, the body's fat), the long nails only as room under the fingertips; the
  nails and polish are hidden (the glove is no skin: `nailSurf`, `handSkin` run on the skin's region only).

### One fat, age and stiffness

The user (2026-12-30, answers 705, 706: "just use fat, age and stiffness across the entire human"; WP-HANDLOD): the hands
have no sliders of their own for these. operator/handSculpt.js `handState` takes:

- **fat**: his body's `layers.fat.total`, read as a hand's (hands.json `fat.fromBody`): the design's mesh inflated or
  thinned by it (`withBodyFat`, in steps of 0.1: no design at the average man's) and the relief by it;
- **age**: his body's skin's (`layers.skin.age`, the one the body's relief and the hand's fine wrinkles, `uSkL.z`, use),
  else his looks' age where his body sets none;
- **stiffness**: his skin's (`body.headSkin.stiffness`, sim/headCloth.js `skinStiffOf`, 1 the default): its looseness
  (log2(1 / stiffness) / `hands.looseSpan`, −1 taut … 1 loose) raises the veins, tendons and knuckles a little
  (skinRelief.json `hands` `loose` weights); at the default nothing changes.

An old save's hand fat (`body.hands.fat` or `looks.hands.fat`) is read without error and ignored; the Rig's Body pane
has no hand fat slider; human.html's `&handFat` is gone (`&fatness` sets the body's). Tests: test/handLod.test.js.

### Hands by detail level

The user (2026-12-30, answer 701): the hands, like the head and the feet, go by the detail level alone; the Graphics
"Feet and hands" switch is gone (ui/settings.js drops an old save's `graphics.bodyIK`; ui/gameMenu.js, main.js,
operator/groundIK.js no longer have it). Where the hands reach what they touch (operator/handReach.js `handsOnRung`),
where his own hands' design and relief are drawn (hands.json `lod`) and where the feet are put on the ground all go by
his rung. How far the close rungs reach is the tier's (answer 702: render/quality.js `figureLadder.close`, a step of
src/files/rules/groundIK.json `lod.close`, as the body hair's card budget is by `figureLadder.hairCards`): people's
hands and feet the nearest 2 of 4 rungs on medium and high, 3 on ultra, the close rung only on low and lowest; beasts'
feet within 30 m on medium (50 on ultra, 40 high, 22 low, 15 lowest), dogs' and small animals' paws within 12 m (20,
16, 9, 6). [Feet on uneven ground](../editor/animation-editor.md#feet-on-uneven-ground).

**Files:** `src/sim/handShape.js`, `src/operator/handSculpt.js`, `src/operator/handShader.js`,
`src/render/tslHand.js`, `src/rig/handsPanel.js`, `src/files/rules/hands.json`, `src/files/rules/skinRelief.json`

**Tests:** test/handSculpt.test.js, test/handGloves.test.js, test/handSplit.test.js, test/handSkin.test.js, test/handLod.test.js

## Measurements: the ruler and the tape (FEAT-514)

The user (2026-12-31): "sizing of body parts, having a length scale next to figure and measurement tool for waist,
head circumference etc." (WP-MEASURE, [FEAT-514](../../plans/PLAN.md#feat-514)). An editor tool, in the Rig and in
human.html; never drawn in the game or Play.

**The ruler** (📏): a length scale standing on the floor beside him (`src/files/rules/measure.json` `ruler.at`, in his
frame: it walks with him), a mark every cm, a longer one every 5, labelled every 10 cm; feet and inches on its other
side (labelled at each foot and every 6″); its top a little over his height, a line across at his height with it
written in cm and in feet and inches. The Rig's **View › Show › 📏 Ruler**, human.html's **📏 Ruler**, `&ruler=1`.

**The measurements** (📏 Measure: the Rig's **View › Show › 📏 Measure…**, human.html's **📏 Measure**, `&measure=1`
or `&measure=<key>` to draw one): read from his body **at rest** (`operator/measureFig.js`) on **the measuring body**
(`measureKit`: the operator's coarse body, legs, face and hands, without his kit, and an ICT head; made once a page,
the panel says *Measuring…* till then), his body's numbers (`fig.body`) on it, his muscle and fat baked in as his figure
draws them (`sculptLayers.js bakeBody`), each vertex put where his skeleton's layout takes it by its skin weights
(`rig.js rigLayout`), whatever clip he plays; the clothes' depth over the skin (`userData.skinDepth`, the depth the
sculpt is read at) taken off, so the tape is on the bare body. The same surface for every tool (`measureOn`): the Rig's
and human.html's panel, the sizing, the assistant, node and the tests read one body the same way, whichever meshes the
figure shows (WP-MEASURE2: human.html's figure, the seaman's set with bare feet and no ICT head, or dressed by patterns
the anatomical body under the garments, had read an ankle of 3.6 cm and a neck of 28 cm for the woman node read 20 and
34: the bare feet are the boots shrink-wrapped onto the skin still carrying the boots' depths, taken in a second time).
The panel's words follow the body's sex (his / her). `sim/measure.js` (pure; its levels and numbers in `measure.json`):

- **A girth**: the section of the parts skinned to the level's bones (the arms' triangles are not the chest's) cut by a
  plane across the level's axis (two joints, or the vertical), the tape's path round it: the perimeter of the section's
  convex hull, as a tape bridges the hollows. Its level a fraction of those vertices' extent along the axis (or of the
  two joints' span), or the narrowest (the waist, the neck) or widest (the hips, the chest, the head, the thigh, the
  calf) over a range of it; the head's and the neck's planes tilted, lower in front (over the brow; under the jaw).
  Head circumference, neck, chest, under-bust (a woman's), waist (narrowest), hips (widest), upper arm, wrist, thigh,
  calf, ankle; the limbs his right's.
- **A length**: height (the top of his body over the floor), shoulder width (the shoulder joints and the acromions'
  reach), arm (shoulder to wrist along his bones, straight whatever the pose), inside leg (the crotch: the lowest of his
  trunk between the legs), back length (the nape to the waist's level), head length and breadth (the head's tape's
  section front to back and side to side), hand length (the wrist to the farthest fingertip), foot length (heel to toe).

The panel lists them in cm and inches; a click on one draws it on him (a loop for a girth, a line for a length), each
point on the bone nearest it at rest (`anchorOf`) so it moves with him as his clip plays. **✚ Free tape**: two clicks
on his skin (any of his skinned meshes), the straight distance between them, its ends kept on his nearest bones.

**Sizing by measurements**: a target typed beside a measurement (cm), then **⇢ Size to these** (or `&size=waist:80,headCirc:57`):
his body's sliders moved to reach them (`solveSizing`): each measurement has its knob (`measure.json solve.knobs`: the
height by the long bones as `sexBody` grows him, the head circumference by the head's size, the shoulders, the arm, the
hand and foot by their bones, the neck, chest (the torso's width), hips, upper arm, wrist, thigh and calf by their widths,
the waist by his fatness); all the targets' knobs are moved together by a damped Gauss–Newton step (they pull on each
other: fatness fills the hips as well as the waist), a knob at the end of its range held there and the others solved
without it. Solved on the measuring body, the one the panel reads (`sizeBody` still solves on one mesh and sets right on
another, for a caller with two). A target out of reach
(a waist under what no fat at all gives him) gives the nearest body, and the panel says how far off each is. His body
is set through the page's own setter (the Rig's Agent tab's: the sliders follow, his clothes drape again as for any
change of body).

**The assistant**: `designBody { measurements: { waist: 80, headCirc: 57, height: 175 } }` sizes him the same way (on the
coarse meshes and an ICT head of its own, `measureFig.js measureKit`; in node read from the files), after the other
fields given; `designBody { measure: true }` (or any measurements) gives his measurements (cm) in its result; `listLooks`
lists them (`measurements`: the keys, which can be given, ANSUR II's averages).

**The average man and woman** (`sexBody('male')`, `sexBody('female')`; cm, on the full meshes the Rig shows close up; the panel's measuring
body's coarse ones within about 1–3 cm: the woman's neck 33.9, ankle 19.8, waist 73.2, hips 108.0), against ANSUR II's means (the US Army's 2012 survey, Gordon et al. 2014; test/measure.test.js holds
each within the normal range kept in `measure.json reference`):

| | head | neck | chest | under-bust | waist | hips | upper arm | wrist | thigh | calf | ankle |
|---|---|---|---|---|---|---|---|---|---|---|---|
| man | 57.9 (57) | 38.7 (40) | 109.3 (104) | – | 84.2 (89) | 93.0 (102) | 35.0 (33) | 17.1 (17.5) | 56.5 (60) | 37.3 (39) | 22.4 (24) |
| woman | 54.8 (55) | 33.6 (33) | 93.2 (94) | 83.6 (80) | 73.4 (79) | 108.7 (102) | 27.4 (29) | 14.8 (15.2) | 66.6 (60) | 32.5 (37) | 20.5 (22) |

| | height | shoulders | arm | inside leg | back | head length | head breadth | hand | foot |
|---|---|---|---|---|---|---|---|---|---|
| man | 175.9 (176) | 41.7 (41) | 61.2 (61) | 82.6 (83) | 47.2 (47) | 19.2 (20) | 17.2 (15.5) | 20.0 (19.5) | 26.4 (27) |
| woman | 164.8 (163) | 34.4 (36.5) | 56.0 (56) | 74.6 (77) | 42.0 (42) | 18.4 (19) | 16.1 (14.9) | 17.7 (18) | 23.2 (24.5) |

Limits: [known limitations › Body measurements](../known-limitations.md#people).

**Files:** `src/sim/measure.js` (`restSurface`, `girthAt`, `girthOf`, `lengthOf`, `measureBody`, `solveSizing`,
`sizeBody`, `rulerMarks`), `src/files/rules/measure.json`, `src/operator/measureFig.js` (`measureFigure`,
`measureFigureAt`, `measureOn`, `figureMeasurer`, `measureAssets`, `assetsMeasurer`, `measureKit`, `measureKitNow`, `anchorOf`), `src/rig/measurePanel.js`
(`mountMeasure`, `buildRuler`, `measureFromQuery`, `words`), `src/rig/stage.js` (View › Show), `human.html`,
`src/editor/assistantStudio.js` (`designBody`, `listLooks`); test/measure.test.js.

## What a design does in the simulation

`bodyPhysics(B)` → `{ stature, mass, fat, fatKg, leanKg, volume, density, lift, floats, strength, muscleK, carryKg,
fatLoad, staminaK, comH, stability, bmi }`; `physOf(B)` caches it by the body's object; `physicsText(B)` is the Rig's
read-out. Where the engine reads it:

| what | where | how |
|---|---|---|
| strength | ai/closeCombat.js `strengthOf` | × `muscleK` (his muscle: sim/bodyLayers.js `layersStats`), his body's mass where no `bodyKg` or `mass` is given |
| balance | ai/closeCombat.js `comOf` | the base of his stance × `stability` (√(hips × foot) × the average centre of mass's height over his; 0.75–1.3) |
| fatigue | ai/loadout.js `mobility` | a body with layers: his lean mass at the average man's fat (`carryKg`) bears the load, the fat over that share (`fatLoad`) is carried like kit: the drain, the speeds and the climb follow |
| floating | sim/waterBody.js `manVolume({ fat })`, `startPlunge({ fat })` | his tissue's volume by fat 900 kg/m³ and the rest 1038 (so 18 % gives 1010, the density of an undescribed body); sim/thrown.js and sim/cenote.js pass `fatOf(m)` |
| the voice | audio/voice.js `voiceFromBody` | a thick-muscled neck the larger frame; body fat past 24 % the rough edge |
| the kit's fit, his clothes | operator/rig.js `fitBody`, operator/clothFigure.js | what hangs on his bones moves with them; his clothes are draped again on his layers |

A body without layers, posture or asymmetry reads everywhere as the average man's proportions give it.

**Files:** `src/sim/bodyDesign.js` (`bodyPhysics`, `physOf`, `physicsText`), `src/ai/closeCombat.js`,
`src/ai/loadout.js`, `src/sim/waterBody.js`, `src/audio/voice.js`

History: [PLAN3 phase FH](../../plans/history/plan3-fa-fn.md#phase-fh--a-humans-body-designed-skeleton-muscle-fat-posture-fat-and-muscle-that-jiggle)
