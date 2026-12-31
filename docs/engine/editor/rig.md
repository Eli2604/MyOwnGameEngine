# The Rig: agents, creatures and every rigged item

The Rig is the editor's mode for one item at a time on its own stage: a named agent of the library (a soldier, a
knight, a medic…), a dog or an animal, a vehicle, the dragon, the phoenix, the helicopter, a boat, a parts rig such as
the tank, or a rigged 📦 object such as the palm or the kraken. Every item is worked in the same pane, the **🧩 Rig
workbench**; an agent adds its own sections (Agent, Looks, Body, Skills, Gear & loadout). What an item's rig *is*
(its tables, joints, tuning, layout, routines, munitions) is data in a rig file: see [Rig files](rig-files.md).
Back to [the editor's documentation index](../editor-and-tools.md).

## Opening an item: the picker

**Light** (under Object; WP-FACELIGHT, FEAT-358): the stage's light. *Game sky* (the default) is the game's sun, sky and
rim, so a figure looks as he does in the game; *Studio* is a three-point studio set (a warm key, a soft fill beside the
camera, a rim, a neutral grey shade and the studio HDRI's soft light; src/files/rules/studioLights.json) for looking at
a face. It is the editor's stage's, so the other stage views take it too. `?light=studio` opens in it. See
[lighting-and-frame.md](../rendering/lighting-and-frame.md#scene-lights-and-the-studios-lights). On high and ultra a
figure close to the camera (within 4 m and the close rung) also gets the key's own close shadow map round his head
([shadows.md](../rendering/shadows.md#the-figures-close-map-wp-facelight)).

The top bar's `🦴 Rig: <name> ▾` (editor/editor.js `rigMenu`) has the File section:

- **New agent…** (rig/agentPanel.js `openNewAgent`): its name, then its kind and what it starts from. A human starts from
  the blank person (Blank: body, head, hands and feet, a plain base layer, no kit; WP-BLANKBODY,
  [the blank person](../people/clothes-and-kit.md#the-blank-person-wp-blankbody)).
- **Open…**: the agent library by kind, searchable; after it the other rig objects (a squad, the dragon, the phoenix, a
  car, a jet, a boat, the helicopter…), every dog breed, species and stand-in vehicle, and the rigged objects of
  📦 Objects (editor/libraryFileMenu.js `rigOthers`, `openRig`).
- **Export**, **Import** (of agents).

The **rig file** of what is on the stage is not here (FEAT-381; FEAT-314 had it in this picker): it is the second row's
**📁 Import/Export**, as 📦 Objects keeps its import and export there (see [The workbench](#the-workbench-one-way-for-every-kind)).

**⧉ Duplicate** (Ctrl+D, and in the 🦴 Rig ▾ picker: the agent whole, his looks, kit, clips, voice, groom and bandages;
[Duplicate](projects-and-files.md#duplicate-one-way-everywhere-wp-duplicate)), **✎ Rename…** and **🗑 Delete…** of the agent shown head the Rig's second row. The library is seeded
once with the presets (ai/agents.js `ensureLibrary`, `AGENT_PRESETS`); a preset deleted is not put back. The presets
are files (FEAT-205, WP-F205b): the agents' examples in public/examples/agents/ whose index item says `"preset": true`
(the foot soldier, the sniper … Rex, the alley cat, the jeep), read at start (files/exampleItems.js); the Agent tab's
**New** offers them as `Preset: …` templates. Edit one in its file (or open it with File › Open › Examples, change it
in the Agent tab and save it over its file); `node scripts/scenes.mjs check` reads them. Edit world's
dogs, animals, SUVs, tanks and motorbikes open the Rig on theirs (rig/objects.js `STAND_IN_TYPES`: the library's agent
like it, else the thing as it is); **Shift+R** in Edit world opens the Rig.

Picking an agent loads its whole definition onto the Rig's figure (rig/stage.js `applyAgent`): what he is deployed as,
his role and experience, his kit, his skill tree, his looks (a period garment too), his body and sculpt, his clips as
adjusted for him and the clips added to his tree. The agent picked is kept for the next visit (`fireSim.rigAgent`),
shown in the bar, and is what Edit world's **From the Rig** places where you click: one guard (public/library/models/enemy.json
`agent`) with his name, tree, gear, looks, body and clips.

The Rig opens **held**: the figure stands at its clip's first frame until ▶ is pressed or a clip is picked; nothing
plays by itself.

The Rig opens **at once** (WP-RIGFAST, [FEAT-372](../../plans/PLAN.md#feat-372)): the man's body, legs, head and hands are read
from their baked files ([the sculpt baked to files](../people/humans-and-archetypes.md#the-sculpt-baked-to-files)), not
sculpted, and shown; his kit is read only as he shows it (rig/stage.js `loadOperatorBody` with no kit, then each figure's
`askKit`): an agent without armour never reads the carrier, one bare-headed the helmet, one unarmed the carbine; put
them on and each comes in its place. The progress box (body, legs, head, hands) shows only if that takes more than
0.3 s (a part with no file of the current sculpt's code, sculpted). `stage.ready` resolves once the kit the men show is
in too. To time it: open `index.html?mode=rig` with the browser's network panel or `performance.now()` at the
figure's first frame: the default soldier is up in about a second (11 MB read in tens of ms; the rest is assembly: skin weights
and the clips, 0.5–1 s), where it was 5–8 s of sculpting in workers before that; `&sculptLive=1` shows the old way for comparison.

### Opening without the shader wait

The Rig's stage compiles its shader programs **in the background** (WP-RIGLOAD, [FEAT-372](../../plans/PLAN.md#feat-372)). The
lead's timing of `?mode=rig` on D3D11 (ANGLE, a Radeon 780M) had the page frozen 148 of 150 s in three's first query of each
new program (`getProgramInfoLog`, its shader error check, which waits till the driver has compiled and linked it); the worst
was the figure's own program (operator/shader.js, ~217 k characters, ~82 s), and it was compiled **twice**: skinned for his
body, and unskinned for what hangs on a bone (his rifle, magazine, carbine, helmet and pack). Now:

- **The scene compiled off the page's thread.** rig/stage.js hands its scene to the editor stage's background compile
  (render/stage.js `compileAsync`, [render/asyncCompile.js](../rendering/renderer-core.md)): a mesh whose program is not in yet
  is not drawn with it; a plain stand-in of its colour is drawn instead (the figure his own lit stand-in, operator/shader.js
  `makeOperatorLite`), and the program compiles on the driver's threads (KHR_parallel_shader_compile) while the frames go on.
  Panels, the orbit and the picker work from the first frame; the figure turns from his stand-in to himself when his program
  is in. The frame counter shows `· N compiling` meanwhile. `stage.compiling` (the stats: pending, compiled, the slowest by
  material) and `stage.compileIdle(ms)`; the look bench's Rig shots wait for it (ui/lookBench.js). `&rigAsync=0`: as three
  does, each program when first drawn, the page waiting (to compare).
- **One figure program, not two.** The Rig's figures draw their rigid parts as rigid skinned meshes (operator/rigidSkin.js,
  `OperatorFigure(A, { rigidSkin: true })`): each part's skeleton is the mesh itself, so every vertex stays where it is in
  its own frame wherever the part hangs or is thrown, and the parts share one skinned program (since WP-SHADERCOST his kit's own
  small one, operator/shader.js `makeOperatorKitMaterial`: [the figure's programs](../rendering/renderer-core.md#the-figures-programs-what-they-cost-to-compile-wp-shadercost); his stand-in's,
  and the shadow pass's skinned depth program). Their weight on bone 1 is negative (2, -1: the same matrix twice), the mark
  the figure's vertex stage reads so his clothes' cover never cuts them. The world's figures are unchanged (their culling
  treats skinned meshes as the body).
- **The shader error check by the rules** (src/files/rules/shaderCompile.json `checkShaderErrors`, render/shaderChecks.js):
  on under the dev server and in the tests, off in a built page; `&shaderChecks=0` or `1` for one visit. Off alone does
  not end the wait (three then reads the program's uniforms there, which wait the same): the background compile does.
- **Counted without a GPU.** render/programVariants.js keys each mesh's program as three would (material kind, its own key
  and patches, skinned, morphs, vertex colours, side, the physical lobes it has on); test/rigPrograms.test.js keeps the
  default soldier at the Rig's open under the rules' ceilings (`rig.maxFigurePrograms`, `rig.maxFigurePhysical`: two, his body's and his kit's).
  In a page, `__rigPrograms()` lists what the stage's scene asks for now.

The physical lobes three compiles in only when above 0 (sheen, clearcoat, iridescence, transmission): the figure has sheen
(his cloth's rim) and nothing else; render/materials.js makes a physical material only for car paint and the cloths with
sheen. What is left on the page's thread at the open: the studio's environment map (the sky dome and three's PMREM programs,
~0.3 s) and the skin SSS pass's small programs.

### The figure's program compiled in less time

WP-FIGCOMPILE ([FEAT-372](../../plans/PLAN.md#feat-372)): with the background compile the page goes on, but the figure stays
his stand-in till his one program is linked, ~82 s on the lead's D3D11 (ANGLE, Radeon 780M). D3D's HLSL compiler (FXC, behind
ANGLE) writes every function out at each call, unrolls what it can, flattens a branch that holds a gradient operation
(`dFdx`, `dFdy`, `fwidth`, a texture read at an implicit level), and fails a loop ANGLE marks `[loop]` when a gradient
operation sits in it behind an if (errors X3531 / X4014): ANGLE then compiles the whole program **again** without its marks.
His program had three such loops (the point and spot lights' loops, render/lightLoops.js, each light reading the skin's
pre-integrated table with `texture`; the tattoos' loop) and gradient operations in 19 branches. Now, all with the same
numbers:

- **The skin's pre-integrated table** (operator/skinA6.js `a6PreInt`) and **the trace map** (operator/traceFig.js `trA`,
  `trB`, `trX`) read with `textureLod(…, 0.)`: neither has mips, so the same texels.
- **The derivatives taken once**, in `surf()` before its branches (operator/shader.js `gOx`, `gOy`: vObj's; `gPx`, `gPy`: the
  view position's; `gUx`, `gUy`: vUV's; `gFw` from gOx, gOy as `fwidth` is): the eye's iris through the cornea (`a6EyeUV`)
  uses them; the close eye's lash cards (garment.js) take su's `fwidth` by the chain rule from vUV's (the same to first
  order); a tattoo is read with `textureGrad` by the box's turn of vObj's (its uv is affine in vObj: the same mip).
- **three's PCF shadow taps** in his program at the map's one level (`textureLod` on the shadow sampler; operator/shader.js
  `lodShadowTaps`, on the chunk as it is when he compiles, after the near cascades' install).
- **The value noise without an array**: each of its eight corners' hashes added by its trilinear weight, not kept in a
  `float c[8]` read after (an indexed local array D3D keeps in slow indexable registers, in each of ~120 inlined copies).
- **Two GGX calls a light, not three**: the skin's first lobe and the single lobe one call with its roughness chosen, the
  second lobe only where there are two (skinA6.js `SPEC_A6`).

Counted without a GPU (test/figureCompile.test.js, test/helpers/programStats.mjs `programStats`: the program as the Rig
compiles it, the studio's two directional, six point and four spot lights, the lights' loops and the caustics; ceilings
in src/files/rules/shaderCompile.json `figure`):

| the fragment stage | before | after |
| --- | --- | --- |
| characters (comments and blank space out) | 94,332 | 94,514 |
| inlined (main() with every call written out) | 174,729 | 160,285 |
| calls inlined | 984 | 918 |
| gradient operations (inlined) | 47 | 17 |
| gradient operations under a loop | 3 | 0 |
| ifs around a gradient operation | 19 | 0 |
| indexed local arrays | 121 | 1 (three's spot shadow array) |
| BRDF_GGX copies (6 RE_Direct copies) | 18 | 12 |

The vertex stage is unchanged (31,353 characters, no loops). The test without the studio's lights (test/bodyFix.test.js:
one directional light) 86,409 → 86,591 characters. What is left as it was: six copies of the lighting model (each
directional light written out with its caustics' mirrored light, render/caustics.js; the point and spot lights one loop
each), the surface's chain of branches by part.

## Agents

Named agents (ai/agents.js) are of a kind (`KINDS`): human, dog, animal, vehicle (and rigged objects and creatures on
stand-ins). Each human has his own skill tree, gear, hair, clothes, skin and build.

### Saving: autosave

Every change, in the Rig's sections or on the figure (his tree, gear, body, the clips added to his tree, a clip
adjusted), is written to the agent in the library a moment later. The Agent section shows **● Saving…**, then
**✓ Saved: "Knight"** (or ⚠ when the browser will not keep it). Only the man the agent was loaded on is saved to it (in
a squad, another man selected is not). A figure that is no agent of the library says so and offers **💾 Keep as a new
agent**.

**⭐ Save as preset** (FEAT-247 (2); the Agent section's row, rig/agentPanel.js): the agent as he is now kept as a
preset of yours (ai/agents.js `saveAsPreset`, in this browser: `fireSim.agents.presets`); **New agent…** offers it
as "Preset: Name (yours)" next to the file's presets (`templatesFor`, `u:Name`). A preset of the file saved again
becomes "Name (mine)", the file's left as it is.

### A companion at heel

Agent › **Companion (at heel)**: a dog breed, a species, or a dog or animal agent of the library, on his left or right
(ai/agents.js `normalizeCompanion`). The Rig walks it beside him (rig/standIn.js `heelStep`). In the world it comes
with him wherever he is placed: From the Rig (public/library/models/enemy.json `agent`), a squad of agents (public/library/models/squad.json) and a
👥 group's man (public/library/models/agentGroup.json) carry it as `companion` (ai/agents.js `companionSpec`: a breed or species as it
is; a library agent from the library, else from the copy kept in him, `companion.agentDef`, which groups and From the
Rig copy in so the scene stands without the library: `withCompanionDef`, ai/groups.js `withAgentDefs`).
models/voxelizer.js `placeObject` spawns it with him (sim/companions.js `companionCreature`):

- a **dog** is a working dog (sim/dogs.js) with him as its `handler`, at heel on his side (`heelSide`); in his squad
  (`unit`) it takes the squad's orders as its dogs do (track, search, hunt, back to heel), and sits when he stops;
- an **animal** (sim/animals.js `followStep`, `a.handler`) follows him at its spot (further out for a big beast:
  `heelOffset`, a horse led a body's width off) at a pace for how far it is (a bird flies to catch up), faces his way,
  a cat sits when he has stood a moment.

*With him* (FEAT-481): at heel, **on a leash** (from his hand) or **running free** about him (`companion.link`; its
lead's length or range the rules' unless set: src/files/rules/animalLink.json): [an animal tied to a
person](../creatures/land-animals.md#an-animal-tied-to-a-person-on-a-leash-or-running-free-feat-481).

Neither sleeps on the way nor joins a herd or flock of its kind. One heel spot serves all of them, in the world and
in the Rig (sim/companions.js `heelSpot`).

## An agent's own sections

Per kind (rig/agentPanel.js `sectionsFor`): a human has **Agent · Looks · Body · Skills · Gear & loadout**, plus his
**Clips** (shown as the workbench's Animations) and **Hit zones** (the workbench's Hit zones). Every other kind (dog,
animal, vehicle, a rigged object, a creature) has the same list without Body. In the workbench they sit in the
navigation's groups with the shared sections (Agent and Skills under The item, Body under Skeleton & IK, Gear & loadout
and Looks under Wears & looks: rig/rigWorkbench.js `OWN_SECTIONS`, `ownSections`, `rigNav`), drawn dashed.

### Agent

Name (renamed in the library), kind, notes; the autosave's state; a human's **Voice**; the companion (above);
**👥 New group with it…** (in the editor: a new squad in the 👥 Groups module with this agent its first member; outside
the editor the older 🪖 Squad designer overlay, rig/agentPanel.js `squadDesigner`). A non-human has **🎬 Its clips**.

### Looks

The Rig is about rigging and animation (FEAT-273): a person's looks are made where the thing is made, and the Looks
section only shows them, each with the button to where it is made (rig/rigReferences.js `wearsOf`, `headOf`; the
texts in src/files/rules/rigLayout.json `text`):

- **Wears**: what he is deployed as wears, then each piece of his kit (headgear, face gear, armour, the cloth over it,
  footwear, accessories, the objects and garments worn) with **📦 Open in Objects** (its cloth, colour and pattern are
  the 📦 object's: in the editor `selectObject`); **🎒 Choose in Gear & loadout** to choose and fit them. His older
  looks' clothing still in his looks (a period garment, the forearms' tattoos: rigLayout.json `looks.wears`) is kept and
  still drawn as before (render/enemies.js `setLooks`, `outfitFor`), shown here with **✕ Take off** (`oldLooksOff`):
  no longer edited as loose fields. The clothing colour over the camouflage, the chains and the rope are garments and kit
  now ([the older looks as garments and kit](../people/clothes-and-kit.md#the-older-looks-as-garments-and-kit-wp-oldlooks)),
  listed with the rest (the mail, the rope coil each with its 📦 object; his tools too, `kit/tools/<id>`).
- **Head**: his head preset, face, hair, hair colour, beard, skin, age and groom as set (rigLayout.json `looks.head`),
  with **😀 Face…** (the sculpt mode's Face tab: the head preset, the face, and now **Skin and age**; its Preview row
  shows each expression, among them FEAT-347's **sad**, **crying** (the tears run and fall), **embarrassed** (blushing),
  **worried** and **frown** (the brows' lines): [Crying, blushing, frowning](../people/hair-and-faces.md#crying-blushing-frowning-feat-347)) and **✂ Groom…**
  (the Groom tab: hairstyle, beard and now **hair colour** as its style). Saved in his looks as before (the agent
  panel's `setGroom` takes the head's looks).
  The Face tab's groups (FEAT-349, [heads that differ](../people/hair-and-faces.md#heads-that-differ-feat-349)): the eyes'
  opening and epicanthic fold, a brow ridge, hooked nose, pointed and double chin, the ears' angle and height, sagging,
  **🦒 Neck** (muscles, Adam's apple), **⚖ Asymmetry** (an amount by seed, each side's own), the teeth bleached ..
  natural .. stained; presets Witch, Ogre and East Asian eyes. **💄 Make-up and marks** (FEAT-350,
  [make-up and marks](../people/hair-and-faces.md#make-up-and-marks-feat-350)): mascara and its smudge, blush, eyeshadow,
  lipstick and gloss with their colours; freckles (amount, density, size); pimples and warts (how many, size, the warts'
  tint), 🎲 their places drawn again, or one placed by hand (kind, across, up, size) and each ✕ removed.
  Its **Head turn** (FEAT-351, [the head turned on the neck](../people/hair-and-faces.md#the-head-turned-on-the-neck-feat-351)):
  yaw, pitch and roll sliders within the neck's limits and **↺ Straight**, the neck's muscles, folds and Adam's apple
  answering close up; a preview, not saved.
  Its first block, **🎬 Face test** (FEAT-354, [the face test in the editor](../people/hair-and-faces.md#the-face-test-in-the-editor-feat-354)):
  the whole face tested on the man selected (the Rig's figure or an agent opened from the editor), the camera up front:
  **🎥 Up front** (the face framed close, a soft fill light from the camera; Front, ¾ left, Profile, ¾ right) and
  **↩ Back**; every expression (faceLife.json's: calm … frown, tired) at an **Amount**, **Hold** or **Play once**; a line
  picked or typed, **▶ Say** with lip-sync in the expression's voice (or one chosen), heard; the hairstyle (every one,
  the strand styles of hairStyles.json among them), beard and hair colour on him at once; the gaze, the focus distance,
  **👁 At the camera**, **↺ His own**; **Light ×** (the stage's lights, to see the pupils answer) with a read-out (lux at
  his eyes, the pupil in mm, his face's level, fps); **Quality (people)**: the tier's close detail (high and ultra the
  close eye and teeth); the tongue's motions; and links down the tab to the head turn, the presets, skin and age and each
  group. Everything put back as the mode closes. Opened from a page with `?mode=rig&faceTest=1` (with human.html's
  `quality`, `dist`, `pitch`, `expr`, `say`, `hair`; and `view`, `amount`, `focus`, `light`, `beard`).
  The head's settings by editor and agent (FEAT-355, [the head's settings](../people/hair-and-faces.md#the-heads-settings-by-editor-and-agent-feat-355)):
  **✋ Turn by dragging** (his head dragged on the stage: across turns it, up and down nods it; the Head turn sliders
  follow) and **↕ Up/down by dragging** (his head dragged up or down: the 🗿 Body tab's **neck length**, the same value its
  slider writes), in the Head turn block and the face test; **How far he turns his head to look** (sideways, up, down:
  his own, kept in his face; ✕ the usual 1.0, 0.45, 0.55 rad); the eyes' **Pupil: share of the iris** (✕ his eye's own);
  every age in **years** (the Face tab's, the Body tab's skin age, the design's, the Looks' read-out; kept 0..1); and
  **🖌 On his head** in Make-up and marks: mascara, smudge, blush, eyeshadow, lipstick, freckles clicked or painted where
  they go, a pimple or a wart put where clicked (on his realistic head's surface, as the sculpt brush), ⌫ Erase; the
  sliders as before. The face test's **🎥 Up front** frames the face (brow to chin about three quarters of the height)
  and hides the Rig's overlays (boxes, hit areas, bone lines, IK handles, the ring) until ↩ Back; its Hairstyle shows
  the style he wears (none on a figure with no looks).
  The editor as the face lab (FEAT-360, [the editor as the face lab](../people/hair-and-faces.md#the-editor-as-the-face-lab-feat-360)):
  the face test's **💡 Test light** (**💡 On**, then **Around** and **Height** round his face, **Strength**, **Colour (K)**
  1800-10000 K; its handle drawn where it shines from; only while on, gone on close; the stage's own lights still by
  Light ×) and **💧 Wet** (his hair, beard and face's skin wet, **dries** over time at **Drying ×**, **🚿 Soaked**,
  **Dry**); in the world editor an agent's object's menu has **🙂 Face** (his face framed as Up front frames it) and
  **↩ Back from the face**. Ages run **0 to 150 years**. An animal's ✂ Groom tab: its **Wet** fur **dries** over time
  (**Drying ×**, **🚿 Soaked**); `?mode=rig&groomDog=labrador&wet=0.9` opens a wet dog's Groom tab (the showcase).
  `&lamp=around,height,strength,kelvin` and `&wet=0..1` set the face test's light and wet from a page.
  **Where hair grows, painted** (FEAT-419, [painting where hair grows in the Rig](../people/hair-and-faces.md#painting-where-hair-grows-in-the-rig-feat-419)):
  the ✂ Groom tab's brush row has **🌱 Grow here** and **🪒 Shave** beside the groom's brushes, and a **🌱 Where it grows**
  block: the zone brushed (scalp, brows, beard, his own zones ★, the body's), **Fill from a preset** (goatee, chinstrap,
  sideburns, a receding hairline…), **＋ New zone** (a name and its base: beard, scalp, brows, body), rename and ✕, **↺ Zone
  default**; the brush's radius ([ and ]), strength, falloff, **Mirror (X)** (on) and **Show the mask** (the painted cells
  as green and red points on his skin while the tool is on); ↶ ↷ by stroke (Ctrl+Z, Ctrl+Y); Shift with either brush: back
  to the zone's default. A zone of his own has its length (mm or cm), density (and strands a cm²), clump, curl, lie,
  thickness, root darkness, root and tip colours and flow; the scalp's, brows' and beard's fields stay their Region's. The
  😀 Face tab's brush row has **🧔 Where hair grows**: the Groom tab opened with 🌱 on the beard. Saved in his looks
  (`groom.zones`) as each stroke ends, with the agent.
- the kit's look part (rig/agentKitPanel.js `mountKitSection`, part `'looks'`): **🩹 Skin** — freckles, bruises by
  zone, a blind eye (`freckles`, `bruises`, `blindEye`, shown through operator/faceAnim.js `lifeOf` as in the world);
  the face's marks of close combat (FEAT-476: a nosebleed, a split lip, a black eye; each on or off, its side, how bad,
  its age from just hit to healed: `looks.faceMarks`, [marks on the face](../people/weather-and-harm.md#marks-on-the-face));
  **+ Scar** at a spot and size (ai/agentKit.js `scarAt`: a segment in his body's skin layer,
  `body.layers.skin.scars`, the sculpt mode's own), ✕ to clear, 🗿 Sculpt…; tattoos (his looks' `marks`, up to four:
  a spot, a design or a picture, its size, turn and ink); **🦿 Limbs** — each arm and leg sound, weak or paralysed, a
  crutch, and what it leaves him (`limbEffects`).

Every example agent (public/examples/agents/) loads with the same looks in its data (test/rigLooksMoved.test.js).

A dog's looks: breed (build, coat), size, markings. An animal's: species, coat, size, markings. A vehicle's: type and
paint.

### Body

rig/bodyPanel.js `mountBodySection`, sim/body.js: his skeleton's proportions. A preset to start from (average, tall
and lean, short and stocky, heavy, woman, teenager), then each bone's length and width on its own slider (in cm where
it is a length), live on the figure; his height (the bones' lengths added up), mass, reach and stride read out.
**🦴 X-ray** and **🫀 Echo** draw his own anatomy on the stage's figures, on their bones (operator/rig.js
`showAnatomy`). **↺ Average** puts his bones back (muscle, fat and sculpt kept).

**The design** (rig/bodyDesignPanel.js `mountDesignSection`, sim/bodyDesign.js; above the bones, and the same block at
the top of the sculpt mode's Body tab):

- **Start from** a whole design: a thin runner, an athlete, a strongman, a bodybuilder, a heavy man, a tall and a short
  woman, an old man, a teenager; **🎲 Random** (within plausible ranges; 🎲 Man, 🎲 Woman); **↺ Reset** (the average
  man, his brush sculpt kept).
- **Build** (every muscle together), **Body fat**, **Age**; folds for **Muscle by group** (neck, shoulders, chest, back,
  arms, forearms, abs, glutes, thighs, calves: volume and definition), **Fat by region** (belly, hips, buttocks,
  thighs, chest, arms, face and neck) and **Posture · left against right** (stoop, spine curve, head forward, lean;
  arm length, arm width, leg width).
- **Layers shown**: 🦴 Skeleton, 💪 + Muscle, 🧍 + Fat and skin, 👕 + Clothes (a view opens the sculpt mode on it).
  **👕 Clothes cut for this body…** opens the Cloth tab's pattern editor; his clothes are draped again as the body
  changes (operator/rig.js `setBody` → `cloth.set`).
- The read-out: height, mass (lean and fat), BMI, strength, the stamina's drain, balance and the centre of mass's
  height, floats or sinks, how much of him swings, the voice his body gives. Each change is on the figure at once and
  saved with the agent.

### The sculpt mode (🗿 Sculpt…)

rig/sculptPanel.js `openSculpt`. The selected man framed large, his kit off (his realistic ICT head and its eyes, teeth,
brows and lashes are his, not his kit: the 😀 Face… view shows his face; while his kit is hidden his worn garments cut
nothing away from him, `fig.kitHidden`: WP-RIGFIX5) and his clothes drawn as skin, his clip held
where it is (⏸ Hold pose: sculpt in any pose; 🎒 Kit and 👕 Clothes bring them back), the panel in the left dock:

- **Brushes** (sim/bodySculpt.js): Pull, Push, Smooth, Inflate, Pinch, Flatten, Crease, Grab; 🖌 Mask and 🧽 Unmask.
  Radius (`[` `]`), strength, falloff (smooth, linear, sharp, constant), Symmetry (X: trunk, head and legs across his
  middle; an arm onto the other arm by its own frame). A ring on his skin under the mouse; a stroke where he is hit,
  beside him the camera turns as usual.
- **Mask** shown in blue (⇄ Invert, ✕ Clear). **Layers**: each named, strength 0..2, the radio picks the brushed one,
  ＋ Layer, ✕. **↶ Undo / ↷ Redo** (Ctrl+Z, Ctrl+Y) by stroke and by layer step.
- **Muscle** per group (volume −1..+1 and definition), **Fat** (body fat 4–45 % and where it sits), **Skin** (veins
  and tendons, by default from his leanness and muscle; age; ✚ Scar: click its two ends on him), build presets (lean,
  athletic, bodybuilder, skinny, heavy, obese, old).
- **See into him**: 🦴 X-ray, 🫀 Echo (vessels and organs with muscle and fat as shells), Skin.
- **Weather on his skin**: the wet, mud, snow and sweat masks previewed.
- **Layer view** (`rigSculpt.setLayerView(view)`): the skeleton view draws the x-ray with his meshes hidden; the muscle
  view draws his muscle under the least fat (a view only). **Skeleton** folds out the bones' sliders.
- **✥ Drag bones** (rig/boneHandles.js): sixteen handles on his joints. An elbow, wrist, knee or ankle dragged along its
  bone lengthens it; the neck's and spine's joints the same for the trunk; the crown sizes the head; a shoulder or hip
  dragged out widens him (both sides). Script: `rigSculpt.handles.drag(id, [dx, dy, dz])`.
- **See him move** (⏸ Still, 🚶 Walk, 🏃 Run, ⤒ Jump; `rigSculpt.setMove(clip)`): the swing of his fat and muscle as
  designed. While the mode is open he is held in a close-up (`fig.faceCloseUp`).
- The read-out: height, mass, fat, strength, veins, the sculpt's saved bytes. Each stroke or slider sets `layers` and
  `sculpt` on him; the autosave keeps it.

#### The 🙂 Head tab: from 📦 Objects › Heads to sculpting the head

FEAT-383, rig/headSculpt.js. The head's tools, which were spread over the Face and Groom tabs and human.html, in one tab
of the sculpt mode, each module mounted as it is:

- **Face: preset, shape, lips, teeth, 🎬 test and ✎ emotions, 💍 jewellery, scars** (open at first): the Face tab's
  whole panel (rig/facePanel.js: the head preset, the face's shape sliders, lips with their cracks (sim/lipCracks.js),
  teeth (sim/teethVary.js), the 🎬 face test with ✎ Emotions (rig/faceTest.js, rig/emotionEditor.js), jewellery and
  scars). The head dragged and the brushes on his head work here as on the Face tab.
- **🧵 Hair strands**: the Groom tab's strands overlay (rig/strandEditTab.js), shown when unfolded; drag a strand's
  point on the stage.
- **🫨 Skin as cloth**: his realistic head's soft skin (operator/headClothFig.js `HeadClothOnFigure`, as human.html's
  lab has it): how stiff, 🫨 Shake. Only on the realistic (ICT) head; it says so otherwise.
- **💾 Save as preset**: the head's numbers now (its preset's identity with the face's shape sliders on it:
  operator/ictHead.js `ictCoeffs`) written as a head preset: over the one he wears (a shipped one, male, female and
  the others, only with **over it** ticked), or **💾 As new** under `anatomy/heads/<name>`. Through the library's save
  path: this browser's 📦 library, then the project's (objects/projectLibrary.js `saveToProject`); the picker has it at
  once (objects/headPreset.js `registerHeadPreset`) and he wears it, its sliders folded into it.

**The way in**: `?mode=rig&sculpt=head&head=<preset id>` (`anatomy/heads/female` or `female`; 📦 Objects › Heads'
button links to it): the Rig opens on its man wearing that head preset, in the sculpt mode on the 🙂 Head tab, framed on
his head (rig/stage.js reads it with `headSculptQuery` once the men are in).

### Skills

Who he is deployed as, his tree in a few lines, **🌳 Open skill tree**; a dog's tracking, hunting, guarding and search;
an animal's instincts (its species': sight, hearing, nose, alert and flee distances, speed, bite); a vehicle's crew
seats (ai/crewSkills.js `vehiclePosts`).

**The skill tree** (rig/overlays.js `openSkillsOverlay`) is an overlay over the stage (ui/overlay.js
`openOverlay({ host })`) in the left dock, the properties still on the right and the figure framed live between them
(rig/stage.js `viewFrame`); ✕ or Esc closes it. A discipline clicked opens; a skill clicked is selected and its card
shows (`mountNodeCard`):

- **Learn** / **✓ Learnt: forget** (a double click does it too);
- **▶ Show its animations**: its clips played on him one after another; ▶ on each alone;
- **+ Add animation**: any clip (built-ins by group, custom clips) put on this skill, for him (saved with the agent:
  `nodeClips`) or, ticked, **for all agents of his kind** (`fireSim.nodeClips`); he then knows it through that skill
  (ai/skills.js `knows`; the card says "added to Firearms"), in the Rig and in the world (`agentToMan`);
- **＋ New animation…**: the clip editor's New animation stacked over the tree (← Back), the new clip put on this skill;
- **✕** takes an added clip off.

### Gear & loadout

A human's kit (rig/agentKitPanel.js `mountKitSection`, part `'gear'`; help topic `editor-agentKit`): what he carries
and wears, each choice optional, put on the figure at once (the stage's `setKit` → `wearKit` →
OperatorFigure.setLoadout → operator/kitGear.js `wearKitGear`) and autosaved. Its groups fold (open state kept while the
Rig lives):

- **⚔ Hand weapons**: the weapon by group (knives, swords, axes, polearms, maces and hammers, bows, firearms:
  ai/agentKit.js `HAND_WEAPONS`, each a primary of ai/loadout.js), the hand, a second weapon for the other hand
  (`dualOk`: two of a one-handed kind, katana and wakizashi, sword and dagger), where a blade is sheathed (left hip,
  across the back, right thigh) and whether it is drawn, a spear's banner colour; a line on what his tree lets him do
  with it (throwBlade, dualWield; a two-handed weapon with a dead arm). The field shows the weapon in his hands: the
  stage's kit is his with the primary his loadout draws (rig/heldWeapon.js `heldKit`: a squad member's kit or one the
  Gear tab's primary changed named another), every primary of the kit is a choice (the flame gun under Other), and the
  section is drawn again whenever his kit changes on the stage (WP-RIGFIX5).
- **🛡 Shield**: kind (`SHIELD_KINDS`), stuff (`SHIELD_MATS`), design (`DESIGNS`) in two colours, **🖼 A picture…** (scaled
  to 256 px, PNG or JPEG under `MAX_IMAGE` = 120 000 bytes, kept in the gear as a data URL), its kg and block chance.
- **🥋 Armour and clothing**: the layers as worn (`ARMOUR_LAYERS`) and their metal; a cloak, mantle, surcoat or tabard
  over them and its colour; the loadout's vest; **👕 Garments by pattern…** opens the Looks tab's clothes by pattern.
- **🕶 On him (on and off)**, **⛑ Head and face**, **🎒 Worn objects** (any object from 📦 Objects, hung on an attach
  point: see [Rig files › attach points](rig-files.md#attach-points-the-human)), **👕 Garments of other figures**,
  **🥾 Footwear** (kind; the sole's length, width, tread and groove depth), **🔨 Equipment** (each tool on the belt or in
  the hand), **🪄 Wand or staff** (hand, belt or back), **💍 Jewellery and accessories** (necklace, chain, earrings,
  studs, rings, a bracelet, nose, brow and lip piercings, their metal; belt, pouches, chalk bag, harness).
- The weight of it all and what it does (ai/loadout.js `loadSummary`), and its cost (the stage's `kitStats`: pieces,
  triangles, ms to make).
- **Attachments** (rig/attachPanel.js): what is fitted to his primary — optic (red dot, scope), muzzle (suppressor),
  under the barrel (foregrip, the 40 mm launcher and its rounds), bipod, light, laser. What does not fit the gun is
  greyed out; the scope on a marksman rifle and the bipod want the marksman branch of his tree. Kept in his kit,
  weighed in the loadout, drawn on his weapon (operator/attachMeshes.js); a line says what it does (the report's dB,
  the rise, the zoom levels, weight and length).

A dog's or an animal's Gear & loadout (part `'animal'`): **🧣 Cloth** over its back (`ANIMAL_CLOTH`: a blanket, a dog
coat, a harness) and its colour, and **🎒 Bags** (`ANIMAL_BAGS`: saddle bags, a pack, pouches). A vehicle has none.

### Clips (the animations)

The 🎬 Animations overlay (rig/overlays.js `openAnimsOverlay`) opens like the skill tree: cards in groups
(rig/animations.js `animationGroups`: moving, weapons, close combat, blades and bows, ropes, water, vehicles…); a
click plays one on the figure. A clip his kind, skills or gear rule out is greyed with the reason on its card ("needs a
sword"). A dog, an animal and a vehicle have clips of their own (`DOG_CLIPS`, `ANIMAL_CLIPS`, `VEHICLE_CLIPS`); a hoofed beast's and a rigged object's: stand, gaits, graze, alert, lie, jump, rear. Editing a clip is
the [animation editor](animation-editor.md)'s.

A human's Clips also hold the obstacle, Apply to all, **Damage on click**, **✋ Pull the cloth** and **✏️ Edit the
clip**. A creature's Clips have their own transport along the bottom: the clip, ⏮ ▶/⏸, its time scrubbed (held
there), ×0.25..×2 and 🦴 Keys….

**✋ Pull the cloth** (operator/clothFigure.js `setPull`, `grab`, `drag`, `letGo`; sim/clothDrape.js `LiveCloth { all }`,
`hold`, `release`, `nearest`): his clothes by pattern are simulated close up, every garment (all but its pinned edges
and the shoes), whatever the quality. What he wears of his kit (the foot soldier's jacket and trousers, which hide his
pattern clothes of the same slot) is pulled the same way (WP-RIGFIX5: operator/garmentWear.js `setGarmentPull`,
`garmentGrab`, `garmentDrag`, `garmentLetGo`: every cloth part live while the pull is on, its loose cloth only after). Drag a garment and it follows the hand, no further than its tether to his skin,
the cloth round it pulled along; let go and it falls back (a fitted garment eases back, a cape swings). The clothes
keep moving while the transport holds his pose. With no garments cut by pattern it says where to add them (Agent ›
Looks › 👕 Garments by pattern…).

**His face's skin pulled** (FEAT-377, WP-HEADCLOTH3; rig/skinPull.js `mountSkinPull`): shift-drag on a figure's face (any
tool), or a plain drag with ✋ Pull the cloth on where no garment is nearer, pulls his skin as cloth (his own ICT head's,
operator/headClothFig.js; the head's bounding sphere made again for each grab, WP-RIGFIX5: three kept the one of its first
ray cast, from another rung or pose) and lets it spring back; it is taken before the orbit and the clicks (the window's capture
phase), so the right-click's Hit it and the physics tools see every other event as before. His face is held close up
until it settles. The lips and cheeks stay in front of his teeth ([the skin like cloth](../people/hair-and-faces.md#the-skin-like-cloth-pulled-shaken-a-dogs-head-feat-377)).
**🤏 Pull the skin** (WP-HEADCLOTH4, beside ✋ Pull the cloth; the 🙂 Head tab's 🫨 block has the same toggle): on, a
plain drag on his face pulls his skin even where a garment is nearer (`skinTool`); let go, it springs back. The upper lip
stays off the lower and both off his teeth at the close rung (none further out). His skin's stiffness is his body's
(`body.headSkin`), set in the Head tab and saved with his body.

### An agent's hit zones

While the section is open the zones are drawn on the figure: coloured volumes on his bones over his body
(operator/rig.js `showZones`, no depth test since they sit mostly inside it), the one picked brighter; a click on him
picks one; their list is in the left dock. Each zone's radius, length and multiplier are edited there. A dragon's,
phoenix's, helicopter's or vehicle's hit parts are shown the same way.

A dog's or an animal's zones are sim/creatureZones.js's on its bones (rig/creatureHitZones.js: the head ×3, the
heart and lungs ×2.2, the neck, belly, haunch, legs and tail), following its pose; a click on one, or in the list,
tells what a round there does. The simulation uses the same table (sim/wounds.js: a round meeting an animal takes its
zone's ×; a leg hit makes it limp, slower).

## Stand-ins: dogs, animals, vehicles and rigged objects

A dog, an animal or a vehicle is shown on a **stand-in** of its own (rig/standIn.js): the men hidden, the camera on it,
its figure as the world builds it (render/dogs.js, render/animals.js, a fitted library body such as the camel;
rig/vehicleMeshes.js, suvMesh.js, tankMesh.js, motorcycleMesh.js). Its clips play on it on the spot (gaits on a
treadmill at their speed, a vehicle's wheels and body), ▶ / ⏸.

The rigged objects of 📦 Objects (a camel made from a photo) are in the Rig's Object drop-down
(rig/objects.js `rigTargetForEntry`) on a stand-in with their own skinned body. An object rigged **as an octopus** or
**on pivots** (the kraken, the frigates) is listed too (*rigged as an octopus* / *rigged on pivots: a ship…*,
rig/objects.js `rigListLabel`) and opens on a stand-in of kind `'rigged'` (render/riggedObject.js
`buildRiggedFigure`: its bones from the rig, its mesh skinned to them, shown about 3.6 m across so a ship fits). Its
Animations are its `RIG_CLIPS` (rig/animations.js: *The octopus* or *Its moving parts*), played by code
(`poseRigged`: the arms stirring, swimming up, the front arms reaching and curling, the leading arm rearing and lashing
down; the rudder and wheel, yards braced, guns elevated, the capstan turning); its Skills say what it is rigged as, its
bones, IK chains and pivots.

Every object on the stage turns, pans and zooms with the same buttons.

### 🦴 Keys: any creature's moves by keys and IK

rig/beastClips.js, rig/beastClipPanel.js. A dog or animal on a stand-in (a camel, a horse, a cat, a shepherd) has
**🦴 Bones** (its skeleton drawn over it) and **🦴 Keys…** beside ▶ Play.

- Its bones are whatever its figure has (`bonesOf`: a skinned beast's skeleton, or a jointed figure's body, neck, head,
  jaw, legs and tail); its IK handles are found from them (`ikHandles`: each foot on its leg, the head on its neck,
  the tail's tip, the body; a rigged object's own chains `F.chains`, e.g. each octopus arm and its mantle; a skeleton
  named `<chain><i>_<k>`, each such chain).
- Start from any of its moves baked into keys (`bakeClip`: a gait over one stride, an act over its own time, a key
  every 0.1 s), or from it standing. Drag an orange ball (its chain follows by CCD, `ikChain`), the green one (its
  body), or click a bone line to turn it: every change keys the frame shown.
- The timeline: the frame slider, its keys, ◀ ▶, ▶ play, + Key / ✕ Key, its length, looped or once.
- **💾 Save** under one of its moves' ids plays the keys in place of the built-in move, in the Rig and in the world
  (render/animals.js `poseAnimal`, render/dogs.js `poseDog` read `clipOf`); a new id is a move of its own. **↺ Built-in
  again** removes it. Kept in this browser (`fireSim.beastClips`) by its body's entry, its species or its breed.
- **Plays (when saved)** (rig/beastClips.js `playClip`): *Replaces its move* (default), *Layered over it* (each bone
  turned toward the keys by the **Weight**) or *Added on top* (the keys' change from the first key × the weight: a nod,
  a breath over any gait). *By the stride's phase* (a looped gait's default) samples it at the built-in move's stride
  phase (`F.phase` × its length, advanced by distance covered), so a gait baked at one speed keeps its footing at any
  speed; *by the time* (an act's default) at the world's time. A moving creature (act `move`) plays the clip saved under
  its gait's id (`F.gait`: walk, trot…). On the stage the clip being edited shows its keys as they are; a saved one plays
  over the built-in move as in the world.
- **The dragon** (its **🦴 Keys…**: its acts and `wingbeat`) and **the snakes** are keyed the same way over what drives
  them: their spines are set from the trail (render/dragon.js, render/animals.js), so a clip there is *layered* or
  *added*; the dragon's wingbeat plays on its wing bones by its `flapPhase`. On the stage the dragon is drawn as its
  skeleton with its neck, tail and wings as IK chains (rig/dragon.js `dragonChains`).
- **Feet planted**: over any gait (the built-in move or a clip by keys) a foot-lock IK layer holds each foot where it
  touched down while the body goes on, the leg's chain reaching it, and lets go as the gait lifts it or the body turns
  or stops (rig/beastClips.js `footLock`, called by render/animals.js; off for snakes, birds and far creatures). The
  horse's and the dog's feet slide a few hundredths of their speed instead of over a third.
- Other creatures are skinned on skeletons too and keyable the same way: the giant spider's legs
  (render/giantSpider.js), the sea's octopus and the shark down its spine (render/seaLife.js), and the kraken's arms
  as chains of its rig file (see [Sea creatures › Drawn](../creatures/sea-creatures.md#drawn)); the apes and monkeys
  take a clip by keys over their solve, layered or added.

## The workbench: one way for every kind

**🧩 Rig workbench** (rig/rigWorkbenchPanel.js; rig/rigBench.js draws and plays it on the stage) is spread over the
editor's places as the other editors are (FEAT-381; rig/rigWorkbench.js `sectionPlace`, the places in
src/files/rules/rigLayout.json `left`, `subnav`, `panes`, `menu`, `groups`; WP-RIGLAYOUT: see
[Layout](#layout-the-left-pane-the-sub-navigations-panes-the-right-pane)):

- **The left pane** (the outliner, under what is on the stage: `mountRigWorkbenchPanel({ left })`): **🎬 Animations**
  and **🎯 Hit zones**, each a fold (both open at first; `leftSections`).
- **The sub navigation** (the top bar's second row: `{ subnav }`): **📁 Import/Export** (the rig file), **⚛ Physics**
  (Test physics) and **🌍 Environment**: each opens its section in the right pane (`subnavSections`); then the panes
  **📦 Objects**, **✏️ Clip**, **〰 Flow** and **⚡ Events**, each a pane of its own (`paneSections`).
- **The top bar's View menu**: what was the workbench's View button (`viewMenu`: what is drawn of it, Follow, the LOD
  preview, the ground under it), beside the Rig's own Overlays, Show and Anatomy.
- **The right pane** (the properties, `{ dock }`), open all the time under the selection: **The item** (Agent · Skills
  · Tuning · Munitions · Layout) · **Skeleton & IK** (Skeleton & IK · Body) · **Wears & looks** (Gear & loadout ·
  Looks: references to where they are made). A person's has **🔍 Close-up** under its tabs: a region (face, head,
  body, hands, feet) framed, its Looks, Gear & loadout, Skeleton & IK, Body and Tuning settings only
  ([Close-ups by region](#close-ups-by-region-wp-riglayout2)).

(Before FEAT-381 every section was a tab of the right pane, and Animations held the rig file and the clips' own
buttons as well: FEAT-314 and FEAT-315 had moved some of it; FEAT-381 did the rest.)

One layout per kind of item (`rigLayoutOf`: a person, an animal, a creature, a vehicle, a machine or object, a plant)
shows only what applies: a person and an animal have no Layout or Munitions, a creature no Layout, a plant no
skeleton or hits; a kind not listed is a machine. The same order for every kind. The workbench follows what is on the stage
(rig/stage.js `benchItem`: `human`, `dog`, `animal`, `dragon`, `phoenix`, `helicopter`, `car`, `jet`, `boat`,
`rowBoat`, the parts rig's kind, or a 📦 entry's id) and opens by itself for every kind that is not a person. A
kind's own controls sit under the shared sections (stage.js `ownPaneFor`): speed, flight, crew and the parts' clips
under Animations; the table's sliders under Hit zones; the weapon, damage on click, revive or repair, the last hit and
the parts' damage under Test physics. They return to their pane when another section or kind comes. The acts stay in the
outliner's Acts list, the same for every kind. A section opened by the stage itself (🌳 Skills…) opens in the workbench
(`sectionOfAgentPane`; `agentPaneOf` maps the other way).

Every rig of every rig file is a workbench item (rig/rigItems.js): the folder's index (public/examples/rigs/index.json
`items`, 120 rigs of 56 files) names one item per rig, and test/rigWorkbenchItems.test.js holds every rig file to an
item. The Rig's Object list and the Open dialog's cards are built from the same list (`rigObjectList`), each rig once:
the Rig's own kinds and the stand-in picks carry their rig, every other rig (the volcano, the feast, the smithy, the
cenote, the catapult, the doors, the cranes …) sits in the group of what it is (places & routines, vehicles, weapons,
doors & gates, machines & props, creatures). Every pick opens one way (`rigPickTarget`): its own kind, a stand-in of
its kind, its 📦 object rigged, or else a stand-in of its own (its object drawn from its file, or a marker). The
Tuning section shows the rig file's numbers under one foldable header per group (rig/rigTuning.js `tuningSections`).
A rig whose joints carry its object's pieces (`joints.<id>.pieces`; FEAT-243: the container crane's gantry, boom,
trolley and hoist in cranes.rig.json) stands as its object drawn with those joints (render/objectFiles.js
`objectModel(id, { joints })`), even when its 📦 entry has pivots of its own; its animations with `keys` (`{ joint:
[[s, value]] }`: a slide's offset from where the object has the piece, m; a turn's angle, rad) are its clips in the
Animations list and play on its pieces (rig/jointPieces.js `jointPoser`); 'At rest' holds it as its file has it.

**A turn's axis** is `'x' | 'y' | 'z'` or a vector (`[-1, 0, 0]`; rig/jointPieces.js and render/riggedObject.js
both take it). The container crane's boom turns about −x (its boom reaches out to +z): its key growing raises
its tip, as test/craneBoomKey.test.js checks (FEAT-268 (7)).

**The assistant reads and sets these numbers** (FEAT-247 (3), the tuning group; rig/rigTuningTools.js):
`getRigTuning` (a rig by its item id, `file#rig` or file, the workbench's item by default; a group or a search) and
`setRigTuning` (`key`, `value`, or `values`, or `reset`): written as the Rig events' edits are (the rigEvents
library), the live tables retuned at once.

### Animations

In the left pane (FEAT-381): one list of the item's clips (▶ plays it, a click on its name shows its name, target and
clip to edit, ✕), with **＋ New animation** and **🎬 Open clips…** at its head, then the transport (play, stop, scrub,
speed, loop) and its acts (played on the stage). The outliner's own 🎬 Clips… button and the clip editor's
+ New animation are this one now. A person's own clips' pane (his Clips: the playing clip, ✏️ Edit) sits under it.

- **＋ New animation**: a person's opens his clip form beside him (rig/stage.js `openNew`: blank, a duplicate, a
  recording of a clip, 🎥 a video, a BVH or FBX file); once made it is added to this list. Any other kind's opens the
  form here (FEAT-314): start from **Blank**, **A copy of one of its clips**, or **🎥 Recorded from
  motion capture**: a video or GIF of a person (whole body in view), its name, the pose model (lite, full, heavy),
  mirror, ⏺ Record. Tracked by MediaPipe (rig/videoMocapRun.js), retargeted onto his skeleton (rig/videoMocap.js), made
  his clip (stage.js `createFromVideo`, as + New animation › From a video does) and put in its clips. Only for a
  person's skeleton; the others have the option greyed and say why (`mocapWhyNot`). (Before, recording was a row of
  its own under the clips.) Or **🦴 From a BVH or FBX file** (FEAT-340; FEAT-369: an FBX or GLB too, a Mixamo skeleton by its bone map, rig/skeletonMotion.js, its clip local-only): a .bvh the user brings, its joints found by name
  and retargeted by the same code as the video (rig/bvhImport.js, stage.js `createFromBvh`), in place or with its
  travel kept: [the animation editors › A BVH or FBX file](animation-editor.md#a-bvh-or-fbx-file-rigbvhimportjs-rigskeletonmotionjs).
- **Objects with it** (FEAT-316): other 📦 library objects on the bench, animated with it in its clips: a man and a
  crate he picks up; the sub navigation's 📦 Objects pane (WP-RIGLAYOUT). See [Objects with it](#objects-with-it-a-man-picking-up-a-crate).
- **👣 Footprints** (FEAT-314): the traces it leaves as its clips play (View › Ground's bed of soil, below), switched on
  here and in the top bar's View › Show › 👣 Footprints; where it cannot (in the air, on the sea) it says why.
- **📏 Ruler and 📏 Measure…** (FEAT-514, WP-MEASURE): the top bar's View › Show: a length scale beside the man (cm, feet
  and inches, its top at his height; `&ruler=1`) and the Measure panel (his girths and lengths read from his body at
  rest, drawn on him; a free tape; his body sized to measurements typed in, the Agent tab's sliders following;
  `&measure=1`, `&measure=waist`, `&size=waist:80`): [the body › Measurements](../people/body.md#measurements-the-ruler-and-the-tape-feat-514).
- **🦴 Keys & IK**: the dragon's, phoenix's, a dog's or an animal's bones on a timeline (rig/beastClipPanel.js, above),
  its saved clips listed and opened on the timeline (`api.open`). A person's: the sub navigation's ✏️ Clip pane (the
  clip shown, at the frame shown) and his own clips in the clip editor. A vehicle's moving parts are its joints (Skeleton & IK, `keysWhyNot`).

### Objects on the stage: picked, moved, taken off, in his way

WP-RIGFIX5 (FEAT-445), rig/stageObjects.js `stageObjects` (the stage), rig/stageObstacles.js (pure), the numbers in
src/files/rules/rigObstacles.json. The force test's object (Hit it › Forces) and the 📦 objects on the bench (below):

- **Picked** by a click on it (a drag still turns the view): a ✕ chip over it with its name; the force test's object gets
  the stage's move gizmo (along the ground), a bench object the workbench's own ✥ (rig/benchPropsWire.js). A click on
  nothing lets it go.
- **Taken off** by ✕ or Delete (Backspace too; not while typing): the force test stopped, a bench object off the bench.
- **In his way**: a box no higher than `stepUp` he stands on (his root on its top, his feet put on it by the feet's IK
  through `fig.groundProbe`); a taller one pushes his root out of its footprint grown by `bodyR`. A palm within
  `handReach` of a face, or in it, is laid on that face (`fig.handTouch`, kind `table` on the top, `wall` on a side:
  operator/handReach.js). While there is one, the stage's figure is fitted at the close range (`fig.motionNear`).

### Objects with it: a man picking up a crate

FEAT-316, rig/benchProps.js (pure), rig/benchPropsStage.js (the stage), the rules in src/files/rules/rigLayout.json
`benchProps`. In the sub navigation's 📦 Objects pane (WP-RIGLAYOUT; under the clips before): a 📦 library object picked and **＋ Add object** puts it on the bench beside the item
(at most six; in front of him by default), its **grip points** on its two sides at 60 % of its height (by its shape's
box). Each object's row: where it is (x, y, z in m, turned about up), **◆ Key** (its transform keyed in the clip at the
transport's time: as typed, or as it is drawn now), the carrier (**hands**: between both hands; one hand, the chest, the
hips), **✊ Grab** (from this time it is attached to the carrier where it is then and follows it) and **✋ Release**
(let go: it stays where it was, or goes on to its keys after). Its keys and events are listed under it (click: the
transport to there; ⇧-click: removed).

On the stage the objects are drawn in the item's frame and posed at the transport's time each frame (`propPose`); while
held, and from 0.3 s before the grab to 0.3 s after the release, his hands are put on its grip points over the clip
(`gripTargets`, objects/carry.js `armTo`). A grab made at a time the clip has not yet passed while playing uses his
hands as they are now; played once through, scrubbing reads them back. Saved with the rig and in its rig file
(`benchProps`, `propTracks`: { clip: { object: { keys, events } } }). Test: test/rigBenchProps.test.js (a pick-up clip:
the crate on the floor, then on his hands between grab and release, then left where he put it down).

**On the stage** (WP-BENCHOBJ, rig/benchPropsWire.js: the stage's side, kept out of rig/stage.js): **✥** on an object's
row puts a gizmo on it (benchPropsStage `handle`): drag it and it is put there, or keyed at the transport's time once
the clip keys it (`propMoved`); ✥ again turns it, a third time takes the gizmo off. Its **grip points** are a row of
their own: L and R typed (m, in its own frame), or ✥ by each: its ball (rigLayout.json `benchProps.ballColours`) with
the gizmo, dragged where the hand goes (`setGrip`); **↺** puts them back on its sides by its shape.

**His clip** (a person's): one of his own clips (🎬 Clips, ai/customAnims.js) picked for the objects' clip: it plays
on him with them (the clip's target the agent, its length his clip's), held at the workbench transport's time when it
plays or is scrubbed. **✊ At his reach** sets the grab at the moment his clip brings his hands nearest its grip points,
read from the clip without playing it through (rig/benchClips.js `grabMoment`: his own clip's hand keys,
`ownClipCarrier`; any other clip sampled on a copy of his skeleton, `sampledCarrier`); the status says how near
(`benchProps.reachTol`). The stage reads the carriers in that order too: as recorded when the clip passed, else from
his clip, else his bones now.

**In the world** (rig/benchPlay.js, rig/benchPlayWorld.js, render/benchPlayDraw.js): any placed 📦 object a rig's bench
names can be played on by a man of the world (`startObjectPlay(w, m, { object })`, the film action
`{ act: 'benchPlay', who, object, anim? }`): he is stood where the clip's start has the object on the placed one
(`benchAnchor`), his clip on (`m.anim`), the object lifted out of the world (story/objectActions.js
`removeObjectsAt`) and drawn in his frame as on the bench (his hands on its grips), and when the clip is through it is
put back where it was left, standing on what is under it (`spawnObject`; a `benchPlayDone` event). The plays are
stepped with the people's figures (render/enemies.js). Test: test/rigBenchObjects.test.js.

**From the editor, as a task, by the assistant** (WP-PROPPLAY, editor/benchPlayMenu.js, rig/benchPlayWorld.js
`benchPlayTask`): in ✏ Edit world a right-click on a person's row in the outliner has **🎬 Play clip with its objects…**:
a second menu lists the clips keyed with objects he can play on the placed ones (the clip's name · the object (its
distance), the nearest first; `benchPlayChoices`); one picked, the world plays (▶ Play, the scene from its start) and he
is set to it as a task of his: an act of sim/acts.js (`startAct` 'benchPlay'), he walks to where the clip starts
(farther than `benchProps.walkNear`; given up after `walkMax` s: put there), then plays it. The assistant's
**playBenchClip** { who, object?, anim?, walk? } (the world group) does the same on a person of the running world (no
object: what he can play); the film action takes `walk: true` for it. While he plays it his `actTask` is
'benchPlay', so his own AI holds off him (ai/enemies.js, ai/squad.js: no moves, no fire of his own), and when it is
through he is given back what he was at (an `actTask` he had, a city walker's or the film's, else the AI's again); a
man busy with an act of his own (sitting, bound) is refused. **The put-down** stands the object on what is under the
place it was let go (`putDownAt`: the ground's top at or below its base, looked for from `benchProps.putAbove` m over
it, sim/groundContact.js `groundTop`): on a table under it, not on the roof over it, nor in the air where his hands
were; no voxels there: the column's top. Test: test/rigPropPlay.test.js.

### Events

In the sub navigation's ⚡ Events pane (WP-RIGLAYOUT; the left pane's before, FEAT-381). What starts an animation (start, press, enterArea, signal, and the routine triggers): rig/rigEvents.js, the
🎬 Rig events pane. The format is the rig file's `events`: see [Routines](rig-files.md#routines-what-it-does-by-itself).

### Hit zones

In the left pane (FEAT-381): **＋ Zone**, then one row per zone (its name, ×, hit points, a bar); a click picks it (lit
on the stage: rig/rigBench.js `setHover`) and shows its fields (name, multiplier, hp, effect and amount, the part or
bone it is linked to, centre, size). **A right-click** on a zone, in the list or on the figure on the stage (rig/stage.js
`benchPick`), opens its menu (ui/contextMenu.js; its items in src/files/rules/rigLayout.json `zoneMenu`): **💥 Hit
it**, **➡ Push**, **💦 Splat** (where it takes one), **🫠 Go limp** (where it has a ragdoll), as a click on the zone
with that tool in Test physics would (`zoneAct`), then ✎ Edit it and ✕ Remove.

One zone format (sim/hitZones.js): id, name, box or sphere, centre and size in the item's frame, multiplier, hit
points, effect (bleed, leak of oil or fuel, fire, smoke, break, slow, kill) with its amount, and the bone or part it
is linked to. An item's zones are seeded from the simulation's fixed table (sim/zoneTables.js `defaultZones`:
sim/humanZones.js, sim/creatureZones.js, ai/dragon.js `DRAGON_ZONES`, ai/phoenix.js `PHOENIX_ZONES`,
sim/vehicleZones.js), else from its 📦 entry.

Every change is saved with the item, on its rig definition (`fireSim.rigEvents`: `rigs[item].hitZones`, what its rig
file carries) and on its 📦 entry, and is in force at once: `applyItemZones` writes the zones into the live table
(multiplier, hit points, a box moved or resized, a zone added as a new part, one removed gone; null restores the
table). A scene's start applies the saved ones (sim/createSimulation.js `applyStoredZones`). A person's wounds
(sim/wounds.js `wound`) take the user's × over the table's and a changed zone's effect when its hit points run out
(sim/itemZones.js `strikeZone`; `zoneEffect`: blood thrown and bleeding, clothes alight, slowed, an arm useless, dead;
a `zoneEffect` event). A zone the user added to a person or an animal is hit first (`extraZoneAt`, in its frame).

### View

The top bar's View menu (FEAT-381: the workbench's View button is gone; its options are the menu's groups
**Rig: what is drawn of it**, **Rig: LOD preview** and, with the ground traces on, **Rig: the ground under it**).
Switches, any mix, for every kind: the **object** (its meshes; off draws only the rest), its **skeleton** (its bones;
the dragon's spine; a kind without bones its parts' tree), its **hit zones** (the kind's own drawing and the added
zones), its **IK handles**, its **physics parts** (each part's box; a ragdoll's bodies and joints: rig/ragdollView.js),
and, off by default, **Forces**, **LOD** (see [Rig files › digits and LOD](rig-files.md#digits-muscles-and-the-lod-per-joint))
and **👣 Ground traces (footprints)**.
The **LOD** view draws a creature's or a new kind's bones and digit joints at its rig file's places when its meshes do
not name them (the dog's, the cat's, the bird's toes, the horse's hooves, the alien's fingers, the robot's grippers:
[the other kinds' digits](../people/body.md#the-other-kinds-digits)). `rig.html?pick=<a value of the Object list>`
(e.g. `rig:dogBreeds`, `rig:partedAnimals`, `rig:birds`, `sp:horse`, `rig:alien`, `rig:robot`) opens the Rig on that pick.

**Zones (hit areas)** and the top bar's **View › Show › Hit areas** are one switch, the item's (FEAT-317): on, the
figure's own zones are drawn over him (operator/rig.js `figureZoneMeshes`: a see-through capsule per zone on its bone;
a dog's or an animal's balls on its bones: rig/creatureHitZones.js) and the zones its own drawing does not know (a
tank's, a rigged object's, a zone the user added) as one see-through mesh per zone in its frame (rig/zoneOverlay.js).
Before, the menu's flag was put back off each time the workbench's view was applied again (an overlay switched, the
item synced), and Overlays › Boxes off hid them as well, so the soldier's never showed (test/rigHitAreas.test.js).

**Ground** (FEAT-246, rig/groundView.js): a bed of soil under what is on the stage, its traces drawn live as its clips
play: **Ground** picks the soil (snow, dust, mud, sand, grass, wet ground) and its depth (the snow's height, the mud's
…; the ranges in public/library/ground/contact.json `soils`); **Traces of** picks what leaves them: the thing on the
stage, or one of the scenes of things moving together (a horse pulling a cart, a man and his football, a man pushing a
crate, a rider: public/library/ground/traces.json, their bodies as stand-ins). Its parts at the ground come from the
model, by no list of kinds: its rig file's `ground` contacts (a man's soles on his foot bones), else its bones' ends
within the band, and its meshes' own vertices within the band (a wheel rolls when it turns about a level axis as fast
as it goes; a crate slides); its weight (the stage's mass) shared over them, the same contact image and surfaces' rules
as the world ([the contact image](../rendering/ground-marks-and-dust.md#the-contact-image-feat-246)). The stage's floor
is lowered under a soil bed while it shows. Not offered for sky or underwater motions: in the air, on the sea or in
space, a fish, a whale, a boat (contact.json `noGround`), and hidden while a flyer is airborne (the dragon walking
leaves its prints). The soil and depth are kept with the item. The assistant sets them (FEAT-258): `setRigGround {
soil, depth, scene, item, show }` (editor/assistantGround.js, its own tool group `ground`): on the open Rig through
the panel, else on the item kept in this browser; refused, with why, for what swims or flies.

**View › Overlays** (FEAT-255, the top bar's View menu, rig/viewToggles.js): what is drawn over the figure switched off
so he can be seen: **Boxes** (the physics parts above; the hit areas are their own switch), **IK handles** (the IK
targets, the clip editors' hand and foot balls: not picked while hidden), **Bones** (the skeleton's lines), **Ghosts**
(the clip as made over him, the onion skins) and **Motion paths**. An overlay off is off whatever the item's own View
says; on, the item's choice stands. All on until the user switches one off; the choice is kept for him (localStorage
`rig.overlays`).

**Follow**: the camera keeps its offset to the item as it moves (the dragon's, phoenix's and helicopter's own Follow
pressed with it). Whatever is on the stage, the view goes out as far as it is big and goes (stage.js `viewFit`): the
orbit's limit at least 300 m, 40× its size and twice how far it went; the far plane and fog kept beyond it.

A flyer (the dragon, the phoenix, the helicopter) that the environment blows, pushes or tows off is followed by the
stage's camera, Follow on or not, till it is all but still again (rig/flyerEnv.js `chaseFlyer`); no stage edge holds
it back. **↺ Reset** or a revive brings it home: its drift is undone (sim/flightEnv.js `bringHome`, `jumpedHome`) and
the camera glides back with it.

<a id="hit-it"></a>

### Test physics

The sub navigation's **⚛ Physics** (FEAT-381). A zone's right-click menu does its tools at once (see
[Hit zones](#hit-zones)). FEAT-315: one pane for trying physics on the item, apart from the [Environment](#environment) (rig/testPhysics.js; the
tools and numbers in src/files/rules/rigLayout.json `testPhysics`). Pick a tool: **💥 Hit**, **➡ Push**, **💦 Splat**,
**🫠 Go limp** or **🧲 Force clip**; then on the stage point at the item: the hit zone under the cursor is lit (a
see-through mesh of its size at its place: rig/rigBench.js `setHover`). **Click** to use the tool there; **drag** from
it to aim: an arrow comes into the point along the drag (in the view plane) and its length is how hard (a full
220 px drag is full strength; `gesture`, `dragDirection`, `testAction`). A hit pushes along the arrow, 0.5× to 2× the
weapon's blow; a push is up to 6 m/s; a splat is thrown from the side the drag comes from, more the longer it is; going
limp falls from the pose and the drag pushes it as it falls. The camera does not orbit while aiming; a drag off the
item still orbits. Hit's weapon, the splat's what (fluid, preset), the force clip's choice and the ragdoll show with
their tool. **▸ Advanced** has the old fields as numbers: each zone's 💥, the splat's how much and how wide and Throw,
a push along +x or down, the tow, the force clips and the ragdoll.

A weapon or force (fist, knife, rifle bullet, tank shell, fire, water), then a click on the item (the zone nearest the
ray: stage.js `benchPick`) or a zone's 💥. The kind's own hit runs (the soldier's damage and fall, the dragon's wound
and blood, a vehicle part's damage, fire, flat tyre or sinking, the helicopter's parts) and the zone's effect plays
where the zone is (rig/rigBench.js: blood, oil or fuel running, fire with smoke, smoke, a linked part broken off and
falling, a stagger, death); the blow pushes it; the readout gives what was hit, the damage, the hit points before and
after and what followed. On a person the blow also marks him where it struck (FEAT-273, WP-WOUNDS:
[A hit marks him](../people/weather-and-harm.md#a-hit-marks-him)): a bullet leaves a puncture, the knife a stab, the fist a
bruise, the shell a fragment's wound. The blood goes on his skin and on the shirt over it, drying darker at the Splat's
speed, and the shirt is holed. With 💥 Hit on a person, **▸ Wounds** (WP-WOUNDTUNE, FEAT-273; [below](#wounds-the-hit-marks-numbers)) sets the marks' sizes and the blood's colour live. **↺ Reset hits and splats** (FEAT-273; the one reset of Test physics): the item as it started: its
zones and hp whole, the kind's own reset (the soldier up and whole where he stood, his helmet back; the dragon revived
and its blood washed off the ground; a vehicle repaired; a stand-in back to what it played before the first hit), out of
a limp ragdoll, broken parts back, the effects out, the blows' push undone, and the Splat's trace map and drips washed
off. (Before, the Splat's own "Reset to clean" only washed the splats and left the hits: test/rigResetAfterHits.test.js.)

- **Splat** (on the human): a fluid (water, rain, puddle, mud, sand, blood, oil, fuel, wine, paint) or a throw as it is
  done (wineInFace, mudFall, bloodSpatter, bucket, sandKick, puddleStep), how much, how wide, the paint's colour; Throw,
  or a click on him (taken back to his bind pose: operator/traceFig.js `bindOfHit`); time × 0, 1, 10 or 60 (washed off by
  Test physics' ↺ Reset hits and splats); a readout each second of what is on him where (wet, mud, sand, stains by region and layer). His trace map
  (sim/traceMap.js) is drawn on his skin, clothes, hair and glasses as it soaks, runs, spreads and dries. The
  assistant's `splat` tool does the same (stage.js `__rigSplat`).
  **On a creature stand-in** (FEAT-243: a dog, an animal, a hoofed beast, a bird, an ape, a monkey): the throw goes
  into its coat's own trace map (rig/creatureSplat.js `CreatureSplat`, render/coatTraceFx.js), as the world gives a
  near one: Throw hits its middle from its left; a preset is the man's scaled to it (its direction, at its height's
  share of his); a click throws at the point clicked from the camera's side. The same speed, drips, readout
  (sim/surfaceTrace.js `surfaceReadout`) and Reset. The assistant: `splat { animal }` (its agent's name, or a breed,
  species or creature type; `open`: the one on the stage), a side (front, back, left, right, top).
- **Forces**: a clip played against a test object: see [Rig files › forces](rig-files.md#forces).

<a id="wounds-the-hit-marks-numbers"></a>

#### Wounds: the hit marks' numbers

WP-WOUNDTUNE (FEAT-273; the user's answer 531, 2026-12-30: "can we adjust in the editor and via agent?"). With 💥 Hit on a
person, **▸ Wounds** opens the numbers of [A hit marks him](../people/weather-and-harm.md#a-hit-marks-him)
(src/files/rules/hitMarks.json; rig/woundTune.js `woundTuneBlock`, sim/hitMarks.js). Pick a weapon (it starts on the
force chosen: the bullet is the rifle); a line says its mark at a full blow (*rifle: a puncture …; on the skin a hole
4.5 mm; in the cloth a hole 7 mm*). Its rows are its type's (shared by every weapon of that type: a rifle's are the
machine gun's and the pistol's): the hole or width on the skin, the length, the hole and the tear in the cloth, a
bruise's radius, the blood put there (amount, spread, spots along a cut), and the weapon's own **size** (× its type's).
Under them the blood's **colour** (a colour picker: on his skin, on his clothes and in the tint further off; it still dries
to the fluid's darker brown) and how much more and how much wider it soaks into cloth. Lengths are shown in mm, kept in
their ranges (`tune.fields`).

A change plays at once: the next 💥 Hit uses it, and the marks already on him take their new sizes at their next look
(operator/hitMarksFig.js: sim/hitMarks.js `retuneMarks`, their skin slots and the holes in his clothes again). The blood
already painted stays as it was. The numbers are kept in this browser (`fireSim.hitMarks`, read when a page opens, in
the game too). **💾 Save to the project** writes them into src/files/rules/hitMarks.json (WP-WOUNDSAVE, the user's "make
uniform": every rules file the editors change is saved the same way, as the emotions and the factions are). It goes
through the dev server (files/rulesToProject.js `saveWoundsToProject`, `POST /__dev/rules`, scripts/devRules.mjs:
`npm run dev`, or `npm run serve -- --dev-save`), which replaces only the file's `types`, `size` and `paint` and keeps
each of their lines as the file has them (a weapon's size new to the file gets a line of its own). Once saved, the
edits count as the file's (nothing more kept in this browser; ↺ comes back to them). With no dev server (a built game)
it says so (run `npm run dev`) and the numbers stay kept in this browser: nothing is downloaded by itself
([one way to save everywhere](projects-and-files.md#saving-to-the-project-one-way-everywhere-wp-saveuniform));
**⇩ Export** beside it hands hitMarks.json over, to put in src/files/rules/. A save the server refuses (a value out
of place) is said so and stays kept in this browser. **↺ File's values** drops the edits. The assistant sets the same
numbers: `tuneHitMarks { weapon, values: { "puncture.hole": 0.008, "size.rifle": 1.2 }, colour: "#6a0a0a", reset, save }`
(editor/assistantWounds.js; a weapon's path, `rifle.width`, is its type's; `save: true` writes the project's file the
same way, or answers `notSaved` when there is no dev server), and the open block redraws. `test/woundTune.test.js`.

### Skeleton & IK

Made simpler (FEAT-381), the common things first:

1. **↺ Reset**: its bones, limits and IK as its rig file has them (the changes made here dropped), beside the counts.
2. **Pick a bone** (a select of its bones): whether it turns or slides, about which axis, and its limits **from** and
   **to** (degrees for a turn, metres for a slide), its drive.
3. **IK per limb**: one checkbox per limb's end (the bones at the end of a chain): on, the end follows a handle on the
   stage and the bones above it bend to reach it.

The rest is folded: **▸ All bones** (the full table: name, parent, pivot; ＋ Bone; the IK chains as lists; the pivot
clips), the **Weights** block (only where the item has a weights brush), **▸ Attach points**, **▸ Level of detail**,
**▸ Hands**. All saved into the rig file; see [Rig files › skeleton, weights](rig-files.md#skeleton-ik-and-weights).

<a id="physics--environment"></a>

### Environment

The sub navigation's **🌍 Environment** (FEAT-381). Where it is (land, sea, air, space, custom), gravity, buoyancy (on the sea the water's density, in the air its lift ×
its weight), wind, drag, the weather and a steady force (FEAT-315: the push, the tow, a hit and going limp are tried in
[Test physics](#test-physics)). rig/rigBench.js moves the item's root (in a group of its own, its animation going on inside):

- on the sea a hull of its size and mass floats by Archimedes (sim/buoyancy.js `makeBody`, `stepBody`, the weather's
  waves); the motor boat and the rowing boat float so on the stage's sea (rig/vehicles.js `boat`), the wind on their
  side;
- on land it stands on the ground under gravity and friction;
- in the air its lift holds it near where it flies, and the wind (sim/wind.js `gustAt`) and blows move it off.

The dragon, the phoenix and the helicopter fly by their own code, so the bench moves them in their own simulations
(rig/flyerEnv.js, sim/flightEnv.js): their lift from their rig files' wingbeat or rotor clip against the gravity and
air set here (more gravity than their wings give, or a lower lift share, and they sink; in space no lift and no wind, a
push kept), the wind and gusts against what their flight holds (a storm blows them off their line, as far as it takes
them; the camera follows, see [View](#view)), a push, a hit,
a tow; on the ground their feet's or skids' friction. The readout gives offset, speed, roll, pitch, the wind and, afloat,
the draft; for flyers how it flies (holds its line, blown, sinks, down; the lift it needs and gives). View › Forces draws
each wing's or the rotor's lift through the beat, the wind on it and its weight. The world's own dragons, phoenixes
and helicopters fly in the same physics, with the world's wind ([Forces from a rig › the flyers' lift](../physics/rig-forces.md#the-flyers-lift)).

Aloft a flyer ignores the environment's buoyancy: its lift is its flight model's, so a buoyancy of 0 does not drop it
(sim/flightEnv.js `flightAir`). Its mass has one source, the rig file's flight mass (the dragon's scaled by its size,
the helicopter's with its load), used for hits, weight and wind; the stage's per-kind mass table no longer lists the
flyers.

### Tuning, Munitions and Layout

**What Layout does** (the user asked, FEAT-381): it is where things are on the item, in its rig file: frames, typed
points (seats, doors, hatches, ladders, stations, mounts, spawns…), walk boxes, spaces and placed parts. Game code reads
it: the frigate's stations and guns, the train car's doors and seats, a building's rooms, the submarine's decks. A
point's type is a word for that code; in the Rig itself a point is only a marker. A **seat** was only an icon (the
"image in the camera space"), so adding one seemed to do nothing. Now a seat point is drawn as a see-through seated
person at its place and turn (rig/layoutGizmos.js; rig/rigLayoutEdit.js `seatSegments`), in its **pose** (a select
on the seat's row: sitting, driving, riding astride, crew seat; the body's sizes, angles and colour in
src/files/rules/rigLayout.json `seat`), so its height, facing and room show at once. The pose is saved on the point
(`pose`) for the code that puts someone there. The section's header and its note say this.

The rig file's numbers, what it fires and its layout, edited by hand: see
[Rig files › tuning](rig-files.md#tuning-a-kinds-numbers), [Rig files › munitions](rig-files.md#munitions-what-it-fires-as-data)
(each munition's calibre, mass, v0, drag, motor and game numbers as inputs, live like the tuning: the frigate's round
shot, the launchers' rocket and missile, the artillery's shells, the tank's rounds, the helicopter's rounds, rockets and
missiles and the rounds' recoil; the helicopter's armament presets and the pintle guns' bursts are its Tuning's
`armament.*` and `pintle.*`, FEAT-206 WP-MUN2) and [Rig files › layout](rig-files.md#layout-where-things-are-on-it).

## Exporting a figure: ⤓ .glb

A rigged object of 📦 Objects on its stand-in: **⤓ Export rigged .glb (with its moves)** beside 🦴 Keys, as the Objects
module exports it. A human: **⤓ .glb** under the list of men, for the man selected (operator/figureGlb.js
`writeFigureGlb`). His file holds his skinned body, carrier and sling on his skeleton (operator/rig.js `BONES`: 22
bones, root … footL, with the weapon, mag, bag and drone bones), his helmet, pack and weapons on their bones, and his
clips as glTF animations (those his agent may play), each **sampled as a figure plays it** (`fig.play`, held a frame at
a time by `setPhase`, `update`: his weapon's style and the clips' adjustments included) at 30 fps over its length, on a
figure of his own (the same assets and loadout, so the stage's is untouched). Written by three.js's GLTFExporter (skin,
inverse binds, animations), a few clips at a time with the page drawn between: all his ~300 clips are about 12 MB of
keys. Not in the file: his body's fit to his own proportions (sim/body.js: the clips are the average man's) and what
the world lays over them (aim, IK to a ledge).

## VFX: particle effects and light painting

The **✨ VFX** button in the outliner opens the VFX pane (src/rig/vfxPanel.js): particle effect shaders made from presets
(fire, smoke, sparks, magic, rain, snow, dust, heal, explosion, 🖌 light painting, portal; src/rig/vfx.js), previewed live in
a small canvas, their settings, and an animation pane that keys them over time. The library is kept in this browser
(localStorage `ownvfx.v1`); the assistant's `listVfx`, `setVfx` and `keyVfx` edit the same library.

**On the stage** (FEAT-365): an effect **fixed to** a bone of the figure (a hand, the head, a foot, the gun: *Bone: handR*;
☝ Fingertip puts it at his fingers' tips) or a **held prop's tip** (📦 the object in his hand, a torch, a sparkler, a
light stick) with an offset in metres, saved with the effect (`attach: { bone | prop, offset }`). A prop's tip is read
from **the 📦 object in that hand** (Gear & loadout › Props from 📦 Objects; objects/carry.js): from its file, a node
named *tip*, *lens*, *flame*, *muzzle*… or a `tip: [x, y, z]` in a node's extras; else from its bounds, the far end of
its longest axis from his grip. **An object of the Rig's bench** (rig/benchPropsStage.js, WP-BENCHTIP) counts too while
his hands hold it (between its grab and its release, by that hand or both): its tip read the same way, its bounds' far
end from that hand's grip point, so a prop swung in a bench clip paints its trail; before the grab and after the release
it is not in his hand. Only while that hand is empty is it a fixed point in the hand's frame (the rules';
*held*: his palm). The pane says which one it is on the selected man. It is drawn on the Rig's
stage on the selected figure (src/rig/vfxStage.js) and follows his animation: the transport's preview, its play, and a
film or a still taken of the stage (the recorder and the pictures read the stage's canvas). Its keys are sampled at the
transport's time.

Its **light trail** (src/rig/vfxTrail.js): a ribbon facing the camera through where the attachment went, kept as a long
exposure would. Its settings: painting on or off (keyed off: the pen lifted, a new stroke when it is on again), lifetime
(s; 0: kept until cleared), width, glow (its colour times this into the HDR, so the bloom picks it up), opacity, the fade's
curve, its colour (at the head, recorded with each point: a keyed colour change paints on in the new colour) and its colour
at the end of its life (kept until cleared: at its oldest point), fade *age* (fading as it ages) or *none* (as bright till
it goes), and **Dark stage** (the stage's lights, environment and background dimmed while it paints, as they were after).
It is drawn additively with its own small shader, no other material; its points are decimated by distance and angle (a
point on a straight every few cm, at a turn sooner), at most a few thousand (the oldest dropped); a jump (a cut, the clip
back at its start) starts a new stroke. ＋ Add key keys the trail too (on, width, glow, opacity, colours).

**🖌 Light painting** sets the effect up at once: on his right fingertip, a soft white glow, a cyan trail kept until
cleared with no fade, glow 4, the stage dark. Play a clip: the trail draws the hand's path; pause and take the picture
(or record a film while it paints). **🧹 Clear trails** starts again. Its numbers (the props' tips, the fingertips, the
trail's ranges and the preset's values, the decimation, how dark the stage goes): src/files/rules/lightPaint.json.

The assistant: `setVfx` with `attach` ({ bone | prop, offset }; false: off the stage), `trail` ({ … }; true: the
defaults; false: none) or `lightPaint: true`; `keyVfx` with `trail` ({ on, width, glow, opacity, colour, colour2 }).
**In Play and films** (WP-LIGHTPAINT2): an effect fixed on him can also go on the men in the world, in Play and in a
film's world scene (src/rig/vfxWorld.js, stepped by render/enemies.js after their figures are posed): *Everyone* (an
effect on a held prop: everyone holding a 📦 object in that hand), or the men **named** (the selected man's name is
offered; an agent's name as the Rig and the squads give it; `world: { all } | { names }`). Each man has his own
particles and trail at his bone or his object's tip, keyed on his own clock from when it came on him. A man hidden or
farther than *far* from the camera lifts the pen; a man gone takes his effects with him. At most a few men at once; the
world is never dimmed (*Dark stage* is the Rig's stage only). 🧹 Clear trails clears the world's too. The numbers:
lightPaint.json `heldTip` and `world`.

The assistant: `setVfx` with `world` ({ all: true } or { names: [...] }; false: the Rig's stage only) and the prop
*held*. A bench clip played in the world (render/benchPlayDraw.js) gives its object's tip to his effects there too. Limits:
on the Rig's stage the selected man only; an object he carries wins over a bench object in the same hand.

## Layout: the left pane, the sub navigation's panes, the right pane

WP-RIGLAYOUT stage 1 (FEAT-446, the user's Rig check 2026-12-30). Nothing was taken away; each part moved where the
user asked:

| Where | What |
| --- | --- |
| Left pane (the outliner) | 🎬 Animations (its clips, ＋ New animation, 🎬 Open clips…, the transport, acts, 🦴 Keys & IK; a person's Clips: Obstacle, Apply to all, Damage on click) and 🎯 Hit zones (the list, right-click: Hit it, Push, Splat, Go limp; the zone sliders). |
| Sub navigation, first the sections | 📁 Import/Export, ⚛ Physics, 🌍 Environment: each opens in the right pane (FEAT-381). |
| Sub navigation, then the panes | 📦 Objects (Objects with it: the crate he picks up), ✏️ Clip (the clip editor), 〰 Flow (the flow of the moves: trails, onion, strobe), ⚡ Events (what starts an animation). Each is a pane of its own. |
| Right pane, its head | 🤚 Physics: 🫠 Go limp, ✋ Pull the cloth, 🤏 Pull the skin, ➡ Apply force (⚛ Physics' ➡ Push tool chosen and its section opened). |
| Right pane, under its tabs | 🎯 Hit damage: what the last hit on one of its zones did (Test physics' 💥, a zone's right-click Hit it), and a person's Damage on click with its read-out. |
| Right pane, under 🎯 Hit damage | 🦴 Anatomy view (WP-ANATOMY2): a toggle on the selected agent, then Skin, Muscles, Skeleton, X-ray and Frame (the whole body or a region framed for any height); an animal's stand-in gets its skin and x-ray only. A group of its own (ui/anatomyGroup.js, `o.anatomyGroup`): [the anatomy view](../people/anatomy-view.md#the-editors-rig-and-objects). |
| Right pane, the tabs | The item, Skeleton & IK, Wears & looks (stage 2 moves Looks, Gear & loadout, Skeleton & IK and Tuning into a close-up of their region). |

| Right pane, the tabs | The item, Skeleton & IK, Wears & looks: each section whole, as before. |
| Right pane, 🔍 Close-up (stage 2) | Whole · 😀 Face · 🙂 Head · 🧍 Body · ✋ Hands · 🦶 Feet: a region frames the camera on it and shows only its settings of Looks, Gear & loadout, Skeleton & IK, Body and Tuning (see [Close-ups by region](#close-ups-by-region-wp-riglayout2)). |

- **The panes** (rig/rigSubPanes.js): a button in the sub navigation opens one and lights while it is open; the button
  again, its **✕ Close** or **Esc** (the pane used last; not while typing in a field) closes it. Each is registered
  with the editor's panes (ui/panes.js): ⠿ docks it left, right or at the bottom, or floats it; its inner edge resizes
  it; the panes' own ✕ folds it to a tab. Which are open is kept in this browser (`fireSim.rigPanes`) and they open
  again on the next visit. A pane its item's kind does not have (✏️ Clip and 〰 Flow are a person's) is hidden while
  that item is on the stage and comes back with a person. Opening ⚡ Events from the assistant or the stage
  (`openSection('events')`) opens its pane.
- **✏️ Clip** is one timeline: the keys, then the 🔊 soundtrack's lane under them (sounds and music at their times,
  rig/soundtrackPanel.js), then his 😀 emotions with his 🎙 voice beside them, then bones, root and IK
  (rig/clipEditor.js `o.after`). His voice (pitch, timbre, rasp, the speech voice and its language, ▶ Speak, 🎮 My
  voice) is still saved on him (the agent's `voice`, as before: a save does not change); the Agent item keeps a note
  and a **🎙 Voice…** button that opens the Clip pane.
- Sizes and defaults: src/files/rules/rigLayout.json `panes` (each pane's width, where the first opens: top and right,
  each next one cascaded, its height at most a share of the window) and `physicsGroup` (its label and tools).
- The panel's API (rig/rigWorkbenchPanel.js): `openPane(id, on)`, `closePane(id)`, `togglePane(id)`, `paneOpen(id)`,
  `paneEl(id)`, `applyForce()`; the stage gives it `paneHost`, `paneBody(id)` (the clip editor, the flow),
  `physicsTools()` (his cloth and skin switches) and `hitReadout()` (Damage on click and its read-out).

### Close-ups by region (WP-RIGLAYOUT2)

FEAT-446 stage 2 (the user's Rig check 2026-12-30: "most of Looks belongs in close-up editing by region, like human.html's
Focus on; Gear & loadout too (jewellery, footwear, head and face), Skeleton & IK and the item's tuning"). A person's right
pane has, under its tabs, **🔍 Close-up: Whole · 😀 Face · 🙂 Head · 🧍 Body · ✋ Hands · 🦶 Feet** (rig/closeUp.js; its
rules src/files/rules/rigLayout.json `closeUp`):

- **A region picked** frames the stage's camera on it (rig/stage.js `frameCloseUp`, rig/closeUp.js `closeUpFrame`): the
  face's middle as the face test has it (operator/rig.js `headPoint`), the head bone, the chest and hips, both hands, both
  feet; far enough that the region's `half` and `halfW` metres show at the view's field of view (both hands or both feet
  in view however far apart: `spread`), turned `yaw` and raised `pitch` degrees from his front. The camera's near plane
  comes in with it (`near` × the distance, at most `nearDefault`, the stage's 5 cm). The camera where it was is kept.
- **The right pane** then shows that region's settings only: **Looks**, **Gear & loadout**, **Skeleton & IK**, **Body** and
  **Tuning**, one under the other, each under its header (rig/rigWorkbenchPanel.js `closeUpBlock`). The Face's: his head
  preset and face, skin, age, beard, the person, 😀 Face…, ✂ Groom…, glasses and masks, face jewellery, the face's tuning
  (lashes, cheeks, the look). The Head's: hair and its colour, the groom, headgear, the head and neck's bones and tuning.
  The Body's: what he is deployed as, armour and clothing, garments, worn objects, skin and tattoos, limbs, bandages, his
  proportions, the trunk's and limbs' bones and tuning. The Hands': the weapon, the shield, tools and wand, rings and
  bracelets, nails and polish, his hands' fingers and fat, the hands' bones, poses and digits. The Feet's: footwear and its
  sole, the feet's bones and the gait's tuning. The kit groups of the region open unfolded.
- **Whole** shows every section by its tab as before and puts the camera back where it was. **A tab** clicked shows that
  section whole (the camera stays); a section no close-up holds opened from the stage (🌳 Skills…) does too.
- **Nothing is lost.** The rules name each part's regions (`keys`: `kit:<group>` a Gear & loadout or Looks group,
  rig/agentKitPanel.js; `head:<row>` a Looks head row; `wear:<slot>` a Looks wears row, rig/rigReferences.js `wearsOf`'s
  `slot`; `tag:<id>` a block rig/agentPanel.js marks `data-closeup`; `css:<selector>`); a part no key names shows in every
  region. Skeleton & IK's and Tuning's rows go by their name's class (`classes`: a bone, attach point, digit, muscle or
  tuning group sorted by its start: face, hands, feet, head, else body; rig/closeUp.js `nameClass`, `filterNames`). The
  agent's panes are hidden by CSS (`closeUpCss`), so they keep it when they draw themselves again on a change.
- **Old saves and links** load as they did: nothing saved changed. `?mode=rig&closeUp=face|head|body|hands|feet` opens the
  Rig on that close-up (for the bench shots).
- **Its API**: the panel's `setCloseUp(region)`, `closeUp` (the region now), `closeUpRow()`, `closeUpBlock()`; the stage's
  `onCloseUp(region)`. The row keeps a spot (`data-id="wbAnatomySpot"`, filled by `o.anatomyToggle()`) for the anatomy
  view's switch (WP-ANATOMY2).
- Close-ups are a person's and an animal's (`only`); a creature, a vehicle or an object keeps its tabs as before.

**An animal's close-ups** (WP-ANIMALTOOLS, FEAT-466; the user's rule "animals use the same tools and brushes as people",
the triage's 814; rigLayout.json `closeUp.creature`): a dog's, a cat's, a horse's (any animal on its stand-in) right pane
has **🔍 Close-up: Whole · 🐾 Head · 🐎 Body · 🐾 Front paws · 🐾 Hind paws**. Each frames the stage's camera at its own
bones by their names (rig/stage.js `frameCreatureCloseUp`, rig/beastClips.js `bonesOf`, rig/closeUp.js
`creatureCloseUpPoints`: the head and jaw; the body, chest and hips; the legs' lowest bones, a part-built one's `LFlow`, a
skinned beast's `LF3`, let down toward the ground by `drop` so the paw or hoof is in the middle), its `half`, `halfW` and
`lift` × its shoulder height (`perSize`: a mouse's paws and a horse's hooves framed alike; `closeUpOpts`). The right
pane shows its own: Skeleton & IK's and Tuning's rows by the creature's `classes` (face: jaw, tongue, nose, eye, look;
head: head, ear, neck, horn; paws: the legs (`LF`, `RH` …), paw, hoof, toe, dewclaw, stride, gait; else body), Looks' and
Gear's parts by its `keys` (its tack in the head and body, its cloth and bags in the body, ✂ Groom in every region). A
person's region asked for an animal is its alias (`aliases`: `?mode=rig&pick=dog:shepherd&closeUp=head` its head,
`&closeUp=feet` its hind paws; `?pick=sp:horse&closeUp=hindPaws`); the URL waits for its stand-in.

**Close-ups nearer than the orbit's metre** (WP-ANIMALFIX, FEAT-466; the lead's shot: `?mode=rig&pick=sp:cat&closeUp=animalHead`
showed Head lit and the whole cat): the stage's orbit holds the camera at least its `minDistance` (1 m) off its target and
pushed every close-up nearer than that back to it (a cat's head wants ~0.25 m, a dog's ~0.55 m, a person's face ~0.37 m).
In a close-up the orbit's least distance is `orbitIn` × the close-up's distance (rig/closeUp.js `closeUpOrbitMin`; at
most the stage's own, so the wheel still zooms in a little), put back with the near plane for Whole (rig/stage.js
`putCloseUp`, `dropCloseUp`). A stand-in built again (its kit or groom changed, or built after the URL's region was
applied) is framed on the region the row says, not left on the whole of it; the close-up of the one before is left first.
`?closeUp=` waits up to `urlWaitS` (60 s) for the workbench and the stand-in. The maths of an animal's close-up is pure:
rig/closeUp.js `creatureCloseUpFrame(named, R, { ground, front, size, fov, aspect })`.

**The outlines in a close-up** (WP-RIGCLOSE, FEAT-446 stage 3; rigLayout.json `closeUp.outlines`, rig/closeUp.js
`closeUpOutlines`): the lead's shots of `?mode=rig&closeUp=face` and `&closeUp=body` showed the Rig's outlines (the green
collision boxes, the ragdoll's orange bodies and red joints, the cyan bones, the IK handles, the hit areas) over the
region: the face could hardly be seen. In a close-up of a region in `hideIn` (face, head, body, hands, feet) the stage
draws none of them (rig/stage.js `setCloseQuiet`, `overlaysNow`: View › Overlays masked while it lasts, kept as the user
set them; rig/rigBench.js leaves out the extra zones' meshes too). **✏ Outlines** in the close-up row brings them back; so
does opening a section of `backFor` (the left pane's 🎯 Hit zones, ⚛ Test physics, Skeleton & IK, View) or editing a
Skeleton & IK row in the close-up, until another region is picked. **Whole** is as it was: as View › Overlays says. The
panel's `outlinesShown()`, `setOutlines(on)`; the stage's `onOutlines(shown)`.

**The legs' seam and the arms at the shoulder** (WP-RIGCLOSE): with the outlines gone, the cause was the skin weights
(operator/rig.js `skinRange`): each vertex was weighed by its sculpted group and the nearer of a limb's two bone segments,
so where the group or the segment changed the weights jumped in one edge: the bare body's trunk (all hips) against its
legs (all thigh) round the seat and the groin, the left leg against the right at the crotch, the upper arm against the
forearm in a bent elbow's crease, the chest against three quarters arm round the shoulder (the clothed body's too). A
step, a run or a crouch stretched that one edge up to 60 times (the legs looked stitched on at the hips, the arm torn
from the shoulder). Now a limb's place along it blends its two segments' readings (`limbAlong`), the trunk's skin round a
shoulder takes the arm's weights as the arm's own skin there does (`armWeights`), the legs' weights blend across the
crotch's middle, and the bare body's weights (one closed mesh) are smoothed across what seams are left
(`smoothSkinSeams`; not the clothed meshes: their pockets and straps are pieces of their own and came off the cloth under
them). The numbers: human.rig.json tuning, group `skinSeam`. Posed in a crouch, the bare body's worst edge went from 62
to 7 times its length, the legs' from 10 to 3, the clothed body's from 2.8 to 1.3. The cached weights' builder is
version 2 (operator/figureCache.js: built again once). test/rigClose.test.js.

**The Face view's near plane** (rig/faceTest.js `frame`): the face test's 🎥 Up front brings the camera's near plane in to a
fifth of its distance while framed (as Edit world's 🙂 Face does) and puts it back on ↩ Back; the Rig's 5 cm plane cut what
came closer to the lens at the shorter distances and in profile. What else the Face view hid (his head as kit, his
garments' cover cut while hidden) WP-RIGFIX5 fixed; see [known limitations](../known-limitations.md#the-editors-tools).

**The foot soldier** (checked for stage 2): his box (the force test's crate) is no longer put on the stage on open and the
stage's objects are picked, moved, deleted and solid; ✋ Pull the cloth and 🤏 Pull the skin work on him; Gear & loadout's
Weapon shows the gun he holds. All WP-RIGFIX5's ([objects on the stage](#objects-on-the-stage-picked-moved-taken-off-in-his-way)).

## Panes, overlays, dialogs

- The clip transport and the Force box under the view are panes (ui/panes.js: ⠿ to move them to an edge or float,
  ✕ to fold). The docked overlays (🎬 Animations, the skill tree, the clip editors) move by their header and resize by
  their corner, kept per kind (ui/overlay.js, localStorage `fireSim.overlayBox`; double-click the header to reset).
- The editor asks in its own small dialogs (ui/dialogs.js `askText`, `askConfirm`: Enter / Esc, a red button for a
  delete), never the browser's prompt / confirm / alert; every module's messages show in one place, bottom middle
  (`notify`; a problem in red, `fail`).
- In Edit world, as in 📦 Objects, G moves the gizmo and R turns it (W and T still do).

## Files

| Path | What |
|------|------|
| src/editor/editor.js (`rigMenu`), src/editor/libraryFileMenu.js | the 🦴 Rig picker |
| src/rig/rigFileMenu.js | the rig file's load, save, export, import, revert (the sub navigation's 📁 Import/Export) |
| src/ai/agents.js | the agent library, kinds, presets, companions |
| src/rig/stage.js | the Rig's stage: `applyAgent`, `benchItem`, `ownPaneFor`, `viewFit`, `benchPick`, `createFromVideo`, the .glb export |
| src/rig/agentPanel.js | the agent's own sections (`sectionsFor`), New agent, squad designer |
| src/rig/rigReferences.js, src/files/rules/rigLayout.json | Looks as references (`wearsOf`, `headOf`, `oldLooksOff`); the workbench's groups and layouts per kind (`rigNav`) |
| src/rig/agentKitPanel.js, src/ai/agentKit.js, src/ai/loadout.js, src/operator/kitGear.js | the kit (Gear & loadout, Looks' skin and limbs) |
| src/rig/attachPanel.js, src/operator/attachMeshes.js | weapon attachments |
| src/rig/bodyPanel.js, src/rig/bodyDesignPanel.js, src/sim/body.js, src/sim/bodyDesign.js | Body and its design |
| src/rig/sculptPanel.js, src/sim/bodySculpt.js, src/rig/boneHandles.js | the sculpt mode |
| src/rig/headSculpt.js | the sculpt mode's 🙂 Head tab, 💾 Save as preset, `?sculpt=head` (FEAT-383) |
| src/rig/rigLayoutEdit.js, src/rig/layoutGizmos.js | the Layout section; a seat drawn as a seated person |
| src/rig/overlays.js, src/ui/overlay.js, src/rig/animations.js | the skill tree and animations overlays |
| src/rig/standIn.js, src/rig/objects.js, src/render/riggedObject.js | stand-ins, rigged objects |
| src/rig/beastClips.js, src/rig/beastClipPanel.js, src/rig/dragon.js | 🦴 Keys for creatures and the dragon |
| src/rig/creatureHitZones.js, src/sim/creatureZones.js, src/sim/hitZones.js, src/sim/zoneTables.js, src/sim/itemZones.js | hit zones |
| src/rig/rigWorkbench.js, src/rig/rigWorkbenchPanel.js, src/rig/rigBench.js, src/rig/benchOverlays.js, src/rig/ragdollView.js | the workbench (its left pane, sub navigation, View menu groups and right pane: `sectionPlace`) |
| src/rig/closeUp.js | the right pane's close-ups by region: the regions, the parts each shows, the camera's frame (rigLayout.json `closeUp`) |
| src/rig/videoMocap.js, src/rig/videoMocapRun.js | motion capture from video |
| src/rig/flyerEnv.js, src/sim/flightEnv.js, src/sim/buoyancy.js | Environment |
| src/rig/testPhysics.js | Test physics: the tools, a gesture on the stage as a zone, a direction and a strength |
| src/rig/zoneOverlay.js | the hit areas drawn, one mesh per zone |
| src/rig/benchProps.js, src/rig/benchPropsStage.js | objects with it on the bench, keyed, grabbed and released |
| src/rig/stageObjects.js, src/rig/stageObstacles.js, src/files/rules/rigObstacles.json | the stage's objects picked, moved, taken off and in his way |
| src/rig/heldWeapon.js | the Weapon field's weapon in his hands |
| src/rig/benchPlay.js, src/rig/benchPlayWorld.js, src/editor/benchPlayMenu.js | a clip with its objects played in the world: from a film, the outliner's menu, a man's task, the assistant |
| src/operator/traceFig.js, src/sim/traceMap.js | Splat |
| src/operator/clothFigure.js, src/operator/garmentWear.js, src/sim/clothDrape.js | ✋ Pull the cloth |
| src/rig/skinPull.js, src/operator/headClothFig.js, src/sim/headCloth.js | his face's skin pulled (shift-drag) |
| src/operator/figureGlb.js | ⤓ .glb |
| src/sim/companions.js, src/sim/dogs.js, src/sim/animals.js | companions in the world |
| src/ui/dialogs.js, src/ui/panes.js | dialogs, messages, panes |

## Limits

- Undo: the Rig's panels have no undo of their own, except the clip edits (rig/clipHistory.js: see the
  [animation editor](animation-editor.md)), the sculpt mode (by stroke) and the Layout section (one step per change).
- Motion capture is for a person's skeleton only.
- Objects with it (FEAT-316): the editor's 🎬 Play clip with its objects… is in Edit world's outliner only (it plays
  the world from its start); a man walks to the clip's start in a straight line (sim/acts.js), not by the paths; the
  put-down reads the ground under the object's middle only, not its whole footprint.
- Objects on the stage (WP-RIGFIX5): see [known limitations](../known-limitations.md#the-editors-tools).
- The exported .glb has the average man's clips (not fitted to his proportions) and none of the world's aim or IK.
- Creature clips by keys (`fireSim.beastClips`) and rig file edits are kept in this browser until a rig file is saved
  into public/examples/rigs/.
- Rigged vehicle parts and getting in and out have their own limits: see the
  [animation editor's vehicle parts](animation-editor.md).

## History

- [Phase CM](../../plans/history/plan3-ca-cz.md#phase-cm--sculpting-agents-body-fur-and-cloth-in-the-rig): sculpting in the Rig.
- [Phase CV](../../plans/history/plan3-ca-cz.md#phase-cv--weapons-as-things-attachments-the-sniper-first-or-third-person-a-follow-camera): weapon attachments.
- [Phase EV](../../plans/history/plan3-eo-ez.md#phase-ev--what-an-agent-carries-and-wears-the-agent-tabs-kit): the kit.
- [Phase FH](../../plans/history/plan3-fa-fn.md#phase-fh--a-humans-body-designed-skeleton-muscle-fat-posture-fat-and-muscle-that-jiggle): the body design.
- [Phase GP](../../plans/history/plan3-ga-gq.md#phase-gp--the-rig-workbench-made-real-hit-zones-hit-it-view-physics-rigdamage): the workbench's hit zones, Hit it, View, physics (FEAT-170, 172, 173, 174, 178, 179).
- [Phase GT](../../plans/history/plan3-gr-hb.md#phase-gt--wet-mud-stains-and-sand-on-skin-cloth-and-hair-wettraces): Splat.
- [Phase HD](../../plans/history/plan3-hc-hi.md#phase-hd--a-piece-of-one-figure-worn-by-another-garmenttransfer): garments of other figures.
- [Phase HM](../../plans/history/plan3-hg-ho.md#phase-hm--creatures-posed-through-their-rigs-not-code-creaturerigs): creature clips layered or added (FEAT-208).
- The rig files themselves: see [Rig files › History](rig-files.md#history).

## Turning into a car's door

A getting-in clip's `approachTurn` (rad/s, parts.rig.json) is how fast the walker turns to the door: his heading eased into
the clip, the walk's turns rate-limited (sim/boarding.js, sim/occupants.js), no spinning round in a frame (FEAT-299).

### Into a car step by step (FEAT-328)

The car's, SUV's and van's `getIn` and `getOut` clips (parts.rig.json) are in named phases, and at a shaped car's door
(sim/carDoors.js) his hand, feet and hips go on the car's own points by them (sim/carEntry.js `entryPlan`,
`sampleEntry`; the figure's IK over a plain stance, `carStep`: render/enemies.js `carEntryIK`):

| Phase (in) | What he does | On the car's points |
| --- | --- | --- |
| `reach` | the near hand out to the outside handle | both feet planted outside, beyond the door's sweep |
| `open` | the hand on the handle swings the door open | the door's angle from where the hand is (`doorFromHand`) |
| `step` | steps into the opening, the inner foot first, the hand off the handle onto the door frame | each foot planted between its steps |
| `leg1` | the leg nearest the seat over the sill into the footwell, his hips down then in | the other foot planted outside |
| `sit` | his hips onto the seat's edge, his head ducked under the frame | both feet planted |
| `leg2` | the other leg over the sill in, his hips across onto the seat, his other hand to the wheel or his lap | the first foot planted |
| `close` | the outer hand to the inside handle, the door pulled shut by it | seated |
| `settle` | the hands to the wheel (a driver) or the lap: his own seated clip takes over | |

Getting out plays the same backwards, its own timings: `reach` (to the inside handle), `open` (pushed open), `leg2`
(the outer leg out), `stand`, `leg1` (the other leg out), `step` (out of the opening), `close` (pushed shut by the
outside handle), `release`. He takes the seat when the door is shut (`seatAt`), so the car does not drive off with it
open. The phases' times are the clips'; the reach and body numbers are `defaults.carEntry` (a rig's `entry` over them:
the van opens its doors less): how far the door is opened, where he stands, his stride, the sill's clearance, his hips
on the seat's edge, the duck under the frame, the hands' places. The door is opened no further than his hand reaches
its inside handle seated; a sliding door his hand holds while it is in reach, and the rest of its run (forward past
him, out of his reach) is its own as a real one's (WP-PORTGETIN, `sim/carEntry.js slideRun`): his pull ends at the speed
that carries it on, slowing by `defaults.carEntry.slideRun.drag` (1.5 m/s²) to the latch at `slideRun.latch` (0.5 m/s),
latched by the clip's end (the van's rear doors: let go at 0.23 of their run at ~1.07 m/s, 0.38 s on their own). A vehicle
without a door of a shaped body (the SUV of parts, a tank's crew by the car's clip) plays the clips' plain tracks
(`@door`, `person`, `hand`, `poses`) over the same phases. test/carEntry.test.js holds each phase's hand, feet and hips
against the handle, sill, footwell and seat for every family, side and seat, the door following the hand, the planted
feet, and nothing through the door, the sill, the pillars, the roof or the seat.
