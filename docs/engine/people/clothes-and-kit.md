# Clothes and kit

What a person wears and carries: garments cut from flat patterns and draped on his sculpted body, the kit chosen in the
Rig's Agent tab (weapons, shields, armour, tools, marks), worn library objects at attach points, and garments taken from
another figure. The body under them is in [body.md](body.md), hair and faces in [hair-and-faces.md](hair-and-faces.md),
the ladder that decides what is drawn at which distance in
[hair-and-faces.md: one ladder](hair-and-faces.md#one-ladder-for-a-human), how the kit fights in
[combat-and-weapons.md](combat-and-weapons.md) and [skills-and-gear.md](skills-and-gear.md).

## Clothes by patterns

The sculpting tool's fourth layer: garments made as a tailor makes them, from flat panels sewn round the body, draped on
his bare sculpted body and drawn by tier and distance. They replace the clothes painted on the soldier's body; whoever has
no pattern (the crowd, the period figures, a far man) keeps the painted clothes.

### The pattern

sim/clothPattern.js, kept in his looks (`looks.cloth`: { v: 1, g: [garments] }; ai/agents.js `normalizeAgent` keeps it
compact). A garment is panels and seams.
- **A panel**: its outline as points (u across, v down, metres), each edge's curve by a bulge (its handle: the middle
  pushed off the chord), named edges (neck, shL, ahL, side, hem, cuff, waist, cf…); where it goes (`part`: torso, neck,
  head, an arm, a leg), its angle round the part (`at`: 0 front, π back; an arm's 0 its top), how far down (`y`) and the
  angle it covers (`span`); pinned edges (held on him: a waistband, a collar, a cloak's neck); whether it moves live (a
  skirt, a cape, a coat's tails, a scarf's end, an apron).
- **A seam** joins two edges along their lengths (`[panel, edge, panel, edge]`), their direction the nearer pairing of
  their ends when placed; an edge a little longer than its partner (a sleeve's cap) eases in.
- **Per garment**: material (`CLOTH_MATERIALS`: cotton, wool, leather, canvas, denim, silk, nylon: stretch, bend, weight,
  friction, roughness, sheen, thickness), colour, print and its colour (plain, stripes, check, camo, dots, herringbone, a
  cross), fit (`ease`: × 1 + ease across, −10 % tight to +50 % loose), thickness (mm), layer (0 next to the skin: a shirt
  1, a jacket or smock 2, a coat 3, a cloak, tabard or apron 4, a scarf 5).
- **Templates** (`CLOTH_TEMPLATES`, the average man's measures in the held-rifle bind pose): T-shirt, shirt (long sleeves,
  collar, cuffs), jacket, coat to the knee, combat smock (camo), trousers, cargo trousers (pinned side pockets), breeches
  to the knee, skirt, dress, waistcoat, period coat (cut away in front, turned cuffs), cloak or cape, hood, tabard, apron,
  scarf; boots and gloves as shells. A **gown**, a **corset** and a skirt given a style are cut to it (FEAT-495,
  WP-GOWN2: `gownStyle`, `gownMade`: strapless, straps or sleeves; fitted, flared or mermaid; hip to floor; a slit, a
  train, a corset's waist), **heeled shoes** and **sandals** are feet shells with a heel (`heelOf`, `heelPose`):
  [a gown from a picture](../local-3d-generation.md#a-gown-a-skirt-heels-and-long-wavy-hair-side-views-and-backgrounds-feat-495-wp-gown2).
- **Saved compact** (`encodeCloth`): a template's panels and seams left out where unchanged (a T-shirt, cargo trousers
  and boots: ~100 characters), an edited outline in mm (an edited shirt ~1.9 kB).

### The drape

sim/clothDrape.js, pure JS (node, a worker, the page):
- *The body*: the bare anatomical body's distance field (operator/sculpt.js `SC.skinDepth`), sampled lazily into a 1.5 cm
  grid once (3 MB when all of it is asked for), his head an ellipsoid; grown by his muscle and fat exactly as his body's
  bake grows his skin (`growOf`: sim/bodyLayers.js `surfaceWeights` and `surfaceOffset` at the skin point under the cloth:
  a heavy man's belly, a bodybuilder's quads; cached by place).
- *Cut* (`panelMesh`): a 2.5 cm square grid over the outline, cells with a corner inside kept, outside corners put on the
  outline, close ones welded; each border vertex knows its edge and how far along it is, each corner exact.
- *Placed* (`placePanel`): wrapped round its part (the torso an ellipse; an arm along shoulder → elbow → wrist, a leg
  from the waist to the ankle, their frames carried down them), its width over its span, each vertex taken out from the
  part's axis to where it first leaves the body (the shoulder's top, not the arm beyond it; a bodice's top rays tilted up
  over the shoulders).
- *Sewn and settled* (`drapeGarment`): position-based, 70 steps of 12 passes: edge lengths as cut (stretch held by the
  material, compression soft so it folds), bending across each inner edge (the material's bend), seams drawn together
  (eased in over the first third), pinned edges held where they were put, a bodice's shoulder seams held once closed (it
  hangs from them), each vertex of a pinned or hung panel never further from its anchor than the cloth between them
  (long-range attachments), strain kept under 12 % a step, gravity by weight, the body pushed out of with friction. Layers
  sit each over the ones under it (half its thickness plus the thicknesses under it, a gap each: `layerOffsets`) and are
  pushed out over the garments under them (each vertex in front of the nearest vertex under it by its own thickness,
  along that one's normal: a shirt over the trousers' waist); trousers are put on first (layer 0), a shirt over them.
- *Skinned* (`weightsAt`) by where each vertex is, whatever panel it is in, so a seam's two sides move together: the
  trunk by height, an arm by its place from shoulder to wrist (blended into the trunk round the armhole), a leg from hip
  to ankle; a skirt's and a coat's tails half with the thighs.
- *Boots*: a tube swept down each leg from the shaft's top to the toe, drawn in onto the bare foot, a sole under it;
  *gloves*: his gloved hands (the soldier's).
- Cost: a T-shirt 1.4 k vertices in ~0.3 s, trousers 2 k in ~0.3 s, a coat 3.1 k in ~0.5 s (node); once per design and
  build, shared by every figure of the same.
- *Off the page's thread*: the drape runs in a worker (sim/clothDrape.worker.js), as does the flesh basis the figures'
  bodies are baked with (operator/fleshBasis.worker.js), so a group placed in a scene no longer stalls the page while
  its garments are draped: in windowEntry with a squad placed the longest frames went from 16.4 / 15.8 / 11.8 s to
  2.7 / 0.9 / 0.8 s, the drape's ~40 s on the main thread to none.
- *Fitted to the body as drawn* (`fitDrapes`, operator/clothFigure.js `ClothRig.fit`): the drape, made on the average
  skeleton, is fitted to his sculpted body when the garments are built and again when the build changes (in the Rig's
  sculpt mode once a stroke rests). Both are taken into the build's rest space, each garment pushed out of the
  sculpted mesh to its offset (the push spread to the cloth round it, layered over the garments under it), skinned
  near the skin as the skin under it (a jacket moves with the shirt under it), then back to the bind pose. At rest no
  garment vertex is inside the body on the obese, heavy, woman, bodybuilder and average builds.

### On the figure

operator/clothFigure.js `ClothRig` (`OperatorFigure.setLooks` → `attachCloth`; `fig.cloth`):
- *His bare body under them*: the anatomical body (operator/rig.js `loadAnatAssets`, made once in workers when the first
  clothed man is seen; until then his painted clothes) in place of his person's meshes near the camera (`fig.A` swapped,
  `clothBase` the original), his flesh baked on it; the soldier's legs' mesh (trousers and boots) not drawn. Far off his bare
  body's low sculpt and every garment, baked ([in one piece](#in-one-piece-and-across-the-rungs)).
- *Baked* most of the time: each garment a skinned mesh bound with his body's inverses (the bone maps carry it), nothing
  per frame.
- *Live close up* (sim/clothDrape.js `clothLod`, quality.js `cloth`, `clothNear`): the panels marked live are simulated on
  the CPU against capsules of his posed limbs (`bodyCapsules`), with the wind (`FUR_WIND`) and his motion; a plain mesh
  draws them in the skinned one's place. Ultra 8 iterations, 2 sub-steps, within 10 m; high 5 within 7 m; medium 3 within
  4 m; low and lowest never. `LiveCloth` (interface `step(dt, skinned, capsules, wind, opts)` → `pos`) holds a net of the
  one line simulation (sim/lines.js `makeMeshCloth`, `stepNet`; `LiveCloth.net`): the drape's live vertices and the held
  ones their edges reach (the rest skinned on the CPU where his skin carries it), what is live tethered by
  0.35 m × live; the tier's `iters` × `sub` as 2–6 small steps; the wind's pull by its speed (0.3 of it at 12 m/s),
  sheltered by him.
- *Kit over cloth*: his plate carrier pushed out round his torso by what he wears under it (`kitCap`: the thicknesses and
  gaps of the torso's garments, less the soldier's shirt; the carrier's geometry cached per amount), his pack back by as
  much; the clothes under the carrier held within that of his skin by the drape (`kit`).
- *Weather*: each garment reads his weather masks (operator/sculptLayers.js `skinMasks`) over the regions it covers, each
  point by its own region (its strongest bone and bind-pose place: `aWxR`, `aBind`; his own arrays, nothing copied). Wet
  darkens it (× 0.55), glosses it, makes live cloth heavier and pulls the cloth in towards his skin (clinging by how far it
  stood off), to the water line; snow lies white on what faces up; mud in the ground's colour drying paler; sweat's dark
  patches spread from the back's middle, the chest's middle and the armpits
  ([weather on the body](weather-and-harm.md#weather-on-body-hair-fur-and-clothes)).
- *Material* (`clothMaterial`): the material library's (render/materials.js `matUnique`, its cloth's kind: leather,
  canvas or fabric) with its `sheen` option (the fibres' Charlie sheen tinted by the albedo), the print drawn in the
  pattern's own coordinates (it follows the cut), the material's roughness; both sides drawn. Over it a procedural
  fabric by cloth (`FABRICS`: plain cotton, denim twill with gold topstitching, wool twill or knit, canvas, nylon
  ripstop, silk satin, leather grain): the weave's relief as a bump in the pattern's metres, the yarn's streaks, a soft
  crumple, and a fold and welt along every panel edge with a row of stitches (`seamNearness`), each band-limited to
  the pixel and off on low/lowest.
- *Fabric scans* (AAA A3, WP-GARMENTS; `src/files/rules/garments.json` `scans`): each fabric's CC0 scan from the
  material library's sets (assets/textures/: `fabricCotton` Poly Haven stretch_poplin, `fabricDenim` denim_fabric_04,
  `fabricWool` poly_wool_herringbone, `fabricKnit` knitted_fleece, `fabricNylon` bi_stretch, `fabricSilk`
  crepe_satin, `fabricLeather` leather_white, `fabricSheer` crepe_georgette; canvas the library's `burlap`; fetched by
  scripts/fetch-textures.mjs, 5.4 MB, credited in assets/CREDITS.md) drawn in the pattern's metres at its real size
  (~0.27 m a tile) in place of the procedural weave: its light and dark over its mean (the garment keeps its colour)
  and its normal's slope; the crumple, the seams and the stitching stay procedural. Loaded once a set
  (`fabricScan`, render/pbrScans.js `loadScans`), shared by every garment of the fabric; the procedural weave meanwhile,
  in node, with `?scans=0`. Medium and up (the library's detail); low and lowest neither. Cost: two texture reads a
  fragment, fewer instructions than the procedural weave it replaces; GPU memory ~5.6 MB a set (albedo and nh, mips).
  `fabricScansLoading()` counts the sets still coming; `dressedNow(fig)` says whether a figure is dressed as he will be
  drawn (no garments, or all in: drapes made, his bare body under them, drawn, not his painted clothes, the scans in):
  the look bench waits for it before a Rig close-up (WP-BENCHFIX2: the rig-garment shot had been taken while Ines's
  drapes were still in the worker, her painted outfit and no garment).
- *Wrinkles from the strain* (`garments.json` `wrinkle`): each drape vertex's squeeze (sim/clothDrape.js
  `clothStrain`: the pattern's metres to the drape's, the least stretch and its way, or a pull the other way) in the
  attribute `aStr`; the shader lays ridges across that way, their spacing by the cloth's stiffness (1.2 cm for silk to
  4 cm for leather), wandering, in and out along their length, faded under ~2 pixels, off on low/lowest. Baked, the
  drape's own (made once a design, under a millisecond); live, taken again from where the simulated cloth lies every
  0.25 s (`liveStrain`): the posed creases where the cloth is simulated. A shell (the boots) has none.
- *Sheer cloths* (`garments.json` `sheer`): voile, organza, chiffon and gauze (sim/clothPattern.js `CLOTH_MATERIALS`,
  `clothOpen`; in the Rig's cloth picker and the assistant's), each with its openness: the material blended over what is
  under it (his skin, the garments under it), `open ^ (1 / cos)` of the light through it (opaque edge on), more when
  wet. His skin is not cut under a sheer cloth. Light through the weave (the cloth lit from behind) is not drawn.

### The soft skin under them

The garments fitted to his bare body (AAA-9's fit, above) follow the flesh under them (FEAT-24, WP-JIGGLE; the numbers in
`src/files/rules/softSkin.json`; the body's side: [the flesh pressed](body.md#the-flesh-pressed)).
- **The jiggle**: the fit keeps where each garment vertex lies over his body (sim/clothDrape.js `fitDrapes` `near`: its
  nearest triangle and barycentrics, how far out); operator/jiggleShader.js `clothSoftAttrs` blends the body's own lump
  weights there (`lumpWeights`: the shader's, from the body mesh's `aG`, bind position and normal) into two lumps a
  vertex (the attribute `aJig`: their weights and indices), faded out over 5 cm past the garment's offset from the skin
  (`follow.reach`) and where it is live; about 1 ms for 2000 vertices, once a fit. The cloth's vertex stage
  (`CLOTH_SOFT_VERT`, skinned only) moves it by the figure's own `uJig`: along his skin by its cloth's bend (`soft` 1
  for a cloth of no bend, `stiff` 0.55 for leather; `uFol`), out of it whole (nothing of the flesh through it). So the
  lumps under them swing whole (`follow.underCloth`; a quarter before).
- **The press**: a tight waistband (trousers, breeches, a skirt, an apron's tie: `band.garments`; ClothRig `band`)
  presses his flesh in under it with the bulge above and below, by the soft tissue at his belly; a clip that sits him
  flattens his buttocks and the backs of his thighs, the flesh out at their sides. His garments lying on him take the
  same press (the attribute `aPr`: the band's share, the seat's in and out, from the body's `pressWeights`), so the
  bulge over the band stays under his shirt.
- ClothRig `follows`: 0 (not fitted, far), `'live'` (a garment simulated close up), 1; operator/rig.js `jiggleStep`
  reads it for how far the lumps under his garments swing.

**Limits:** the live cloth close up (a skirt, a cape, the pulled cloth) is simulated where it is and does not follow
the lumps or the press; the kit's garments (`drapedPiece`: a mantle, a tabard over armour) are not fitted, and do not
follow; one band (the tightest garment's), no belt by pattern, no strap; the seat a press by the clip, not the seat's
plane; the WebGPU path's cloth (render/tslMaterials.js) has no vertex stage of its own (neither).

### In one piece and across the rungs

WP-FIT (FEAT-257, FEAT-262), every figure that wears patterns:
- *His skin under what covers it*: the drapes say what they cover (sim/clothDrape.js `coverOfDrapes`: the longest run
  of each leg, the trunk and each arm covered all round, by 2 cm bands and 12 bearings, gaps to 8 bands bridged, less a
  3 cm margin; the feet under boots); the operator shader drops the bare skin there (`uSkinCover`, `uSkinCover2`, as the
  library garments' `coverCut`), so no foot comes through a boot (clothFigure.js `skinCover`, `coverNow`; numbers in
  human.rig.json `cover.*`). The kit-wearer's cap (`kit`) pulls only the torso's and neck's panels in, not the sleeves.
- *Built from scratch*: a soldier with no clothes of his own wears his sculpt's (ai/archetypes.js SCULPTS, by his role),
  not the painted soldier's boots, headset and gloves (render/people.js `dressOf`, render/enemies.js `driveOperator`).
- *The same at every rung*: his far figure is his bare low body and all his garments (
  [one ladder](hair-and-faces.md#one-ladder-for-a-human)).
- *The switch*: live cloth handed to the baked eases from where the simulation left it over `cloth.out` (0.4 s); baked to
  live starts from the drape. A man on a ragdoll has his cloth stepped after his bones are posed (operator/ragdoll.js
  `applyBones` → `cloth.late()`), against the floor (`cloth.floor`) and held at his skin where he lies on it
  (`cloth.press`): a dead man's cloak lies on him when the camera comes close.
- *No flicker while things settle*: the rungs' cut-offs are planned from this frame's own asks (render/people.js `plan`)
  before a figure picks his rung, and the cloth is told at once when his meshes switch (`setDetail` → `cloth.update(0)`).
- *The joins* (AAA-9, A3; `garments.json` `skinMask`, sim/clothDrape.js `joinCover`): a covered run stops short where
  two limbs meet (trousers' legs fail all round at the crotch, a sleeve under the armhole), so the skin of the join was
  drawn and a deep posed crease (a buttock on the thigh in a crouch, the armpit in an aim) came through the cloth. Where
  the trunk is covered over the join, the leg's skin is cut up to the trunk's top and the arm's from the shoulder; along
  an arm a bend half covered for up to 12 bands (`armGap`) counts as covered (a shirt over trousers stood off the inside
  of the elbow: its whole upper arm was drawn). The same spans the shader reads: nothing per frame, every rung that cuts.
- *The boots* (A3): the shell drawn onto his build's feet and calves (opts.L, as the patterns'), its place in metres
  round and down (the leather's grain at its size), its edges kept so the fit (`fitDrapes`) takes it too: pushed out of
  his sculpted feet as drawn (the Rig's sculpt) and skinned as his skin, against his body only (not over the trousers).
  A low shoe's top under the ankle (a sandal, `h` 0.05) is not folded over: its shell's path went up from its top to
  the ankle's ring and back down, and his calf was drawn through the fold (WP-FIT3; the pikeman 372 skin vertices
  through → 18).
- *The sleeves round the bent forearm* (WP-FIT3; `garments.json` `fall`, sim/clothDrape.js `drapeGarment`): the bind
  pose's forearm is bent forward; a sleeve falling free under gravity moved up to 4 cm a step, its bending (held flat
  as cut) straightened it at the elbow, and the body pushed it out only every other pass: the smock's sleeve slid
  off the forearm and hung 20 cm under it, so the drape's cover stopped at the elbow and the forearm's skin came
  through by 3 cm. A sleeve past the elbow (`fall.parts`, from `fall.from` along its pattern; its cuff whole) now steps at most `maxStep` (8 mm), bend at `bend` (0.15) of the
  material's, and are pushed out of the body every pass; its own seams close from the first step (not in the old
  drape, `weld: false`, the baked kit garments match). Its upper half is draped as before, so what lies over it at the
  armhole (a waistcoat) is undisturbed. The sniper's 562 skin vertices through → 4, the rifleman's 422 → 11, the foot
  soldiers' 286 → 0; their cover runs to the wrist.
- *The kit on his body as drawn* (WP-FIT3; operator/kitFit.js `fitKit`, `src/files/rules/kitFit.json`; ClothRig
  `kitNow`): the rigid pieces on his trunk's, legs' and head's bones and the kit garments skinned to his bones were
  placed for the average man and went into the sculpted builds by up to 4 cm (the knife's leg strap round the right
  thigh, the rope coil across the chest, the linothorax and the lorica: 1.1–6.5 % of their vertices). Fitted to his
  body, garments and ICT head where they are drawn when his garments are fitted (and whenever the pieces change): a
  piece that goes round him (his surface's normals under it point every way) laid on him as a garment is (a copy of
  its geometry, each vertex out by the most any vertex within `conform` of it lacks; a skinned one through its skin
  to its bind pose); any other pushed out whole (its place), at most `maxMove`. Put back when he is no longer bare
  (`unfitKit`). Weapons and held props are not moved (`skip`; the drill's scutum, aspis and sarissa are named
  `shield` and `pike` for it). Now 0–0.45 %, to 2.4 cm. His hair and beard are measured apart (they were most of the
  "kit inside" before): 0–1.6 %, to 3.9 cm, not fitted here. (WP-FIT5: that figure was his ICT head itself counted as hair,
  [laid on his clothes](#his-hair-on-his-clothes-his-kit-with-no-garments-wp-fit5) since.)
- Tests: test/figureOnePiece.test.js, test/figureRungs.test.js, test/clothRungs.test.js, test/rungSteady.test.js,
  test/garmentsA3.test.js.

### Folds at the joints, rolled hems, soles (FEAT-494, WP-GARMENTS2)

At a full figure's distance (3 to 5 m) his clothes read as body paint: no folds where the cloth bunches, no thickness at
the collar, cuffs and hems, the painted soldier's boots on black slabs, his hands mitts. The close rung's simulated cloth
folds by itself; these are for every rung his garments are drawn on (baked near, far, live), numbers in
`src/files/rules/garments.json` `folds`, `hem`, `sole` and `hands.json` `grooves`:

- **Folds at the bent joints** (operator/clothFolds.js): each frame ClothRig `foldsNow` takes the bends of his elbows,
  knees, hips (trunk to thigh) and waist from his bones (`jointBends`: the angle between the joint's two segments, 0
  straight; ~2 µs a figure) and each joint's depth (`foldDepth`: 0 up to `from`°, full at `full`°), into his garments'
  `uFoldA`, `uFoldB`. Each drape vertex has its joint, weight, side and phase (`foldAttributes`, the attribute `aFold`,
  once a drape): the joint by its strongest bone and its distance along its own segment (`reach`), the concave side of the
  bend all the folds and the convex side `convex` of them, the phase along the limb aslant (`slant`). The vertex stage puffs
  the cloth out where it bunches (`puff` m, along its normal, never in: it stands off his skin by its thickness at rest and
  bent); the fragment lays ridges round the limb every `wave` m as a bump and darkens their valleys (`ao`), faded to their
  mean darkening under ~2 pixels, so far off a bent elbow still reads darker inside. The trousers' break over the boot is a
  joint of its own, constant (`break`). The quality's share: `tiers` (a uniform; 0 on lowest).
- **Rolled hems**: a garment's open edges (its panels' border edges that are no seam: hems, cuffs, collar, waistband,
  openings; `hemNearness`, the attribute `aHem`) turned back in a lip: the edge stood out by `lift` + its thickness ×
  `liftK`, the lip's roll over `width` m as a bump with a groove under it, the cloth's inside seen past the edge darker
  (`inside`): the thickness read at the cuff, not a painted line.
- **Soles**: a boot shell's lowest `sole.height` in a rubber's colour with the welt's groove over it, the laces' rungs up
  its front at near range (`uSole`). The painted soldier's soles (operator/sculpt.js gLegs: id 5, his kit's black polymer,
  1.8 cm swollen into a near-black slab under each boot by the low mesh's spacing) are drawn as his boot (operator/rig.js
  `soleAsBoot`: id 11 under the sole's height, once a geometry) whose branch gives them the same band (operator/shader.js
  `SOLE_GLSL`); no sculpt changed, so no part baked again.
- **Fingers apart on the coarse hands** (operator/handGrooves.js `fingerGrooves`): the 'low' hand meshes (0.9 to 1.1 cm,
  the figure rung past ~6 m) ran the fingers together; once a mesh the occlusion (aAO) is darkened between two fingers of
  the same hand (by the digits' lines of the human's rig), on the fingers past the knuckle. A finer mesh (under `coarse`)
  is left alone.
- **Material**: the camouflage and every print are drawn in the pattern's own metres (they follow the cloth and its folds,
  not his skin); the fabric scans tile at their real size (`scans.scale` 1, ~0.27 m a tile) with the fibres' sheen.
- **WebGPU** (render/tslCloth.js): the fragment's part (the ridges, the hems' lips and grooves, the sole and laces; the
  fold's amount per pixel from the attributes, its bump after the specular AA); the puff and the edge's lift, a vertex
  stage, are not on that path (src/files/rules/gpuPath.json `notPorted`).
- **Limits**: the folds are a bump and an outward puff, not new geometry; pockets and flaps keep the relief they had
  (operator/clothFasten.js); the near rung's relaxed curl of the hands is the near rung's whole-hand bake as before, the
  far rung's hands keep their bind pose (the rifle grip's curl); the stage's shadow under the feet is its key light's map
  (no contact shadow on the bench's stage).
- Tests: test/garmentFolds.test.js.

### Outfits as files

Every outfit is a 📦 library object (WP-KITS, FEAT-274): a data-only entry
`public/library/objects/kit/outfits/<name>/entry.json` (the soldier, civilian, knight, king, magician, kung fu, samurai,
ninja, legionary, phalangite, horse archer, police, riot police, rioter, seaman, pirate, period, gentleman, royal,
jester), its `outfit` block what it is made of: cloth garments by patterns on the bare body (`wear`: each its slot,
its template, its library garment, its colour, `$key` one of the outfit's `colours`; `if` worn only when the figure's
outfit has that field), the kit's objects (`gear`, `gearIf`: a great helm, plate, a staff, a hat), the drill's props
(`props`: the scutum, the aspis and sarissa), what it still lacks (`wants`: library objects not made yet) and its
`look` (the fields it is worn with when asked for by its id alone: `dressFor`, [FEAT-361](#the-pirate-and-the-sailors-kit-feat-361)). A new
outfit is a new entry, no code. src/people/kit/outfits.js reads them at start (every kit/outfits/ entry of the
library's index) and `outfitDress(outfit)` turns a figure's outfit into what it wears; operator/rig.js `setOutfit`
drapes those garments (`wearOutfitCloth`: operator/clothFigure.js `attachCloth`, unless his looks have clothes of
their own) and wears that gear under his own (`withOutfitGear`: his kit's own pieces win). The code that drew the
outfits (`buildOutfit`, the painted tabards, hats, breastplates, skirts) is gone; far off the figure is still painted
in its outfit's colours (`setGarment`).

**What a creature can wear**: a creature's entry lists the outfits it can wear (`outfits`: their entry ids; the human,
`creatures/humans/human`, a data-only entry of the bare body, every outfit; `creatureOutfits(entry)` → their ids), an
animal's the animal gear it takes (`wears: { cloth, bags }`, the agent's `ANIMAL_CLOTH` and `ANIMAL_BAGS`: the dogs, the
horse, the elephant). An agent is a creature with an outfit (or garments of his own), his gear and his head.

### The blank person (WP-BLANKBODY)

The user (2026-12-30, answer 359), after the soldier's sheathed knife showed at the pirate's hip: "instead of starting
from the soldier, have a 'blank' body, neck,.. so entire human to start from for pirate, soldier,... so this issue
should never be the case." Every person is now built from one **blank person**, the soldier one of them
([FEAT-274](../../plans/PLAN.md#feat-274)).

- **The data**: src/files/rules/blankPerson.json. `agent` names the library agent that is the blank person,
  public/examples/agents/blank-person.agent.json (a preset, first of the humans): his body, neck, head, hands and feet
  with the body's and the face's defaults (`body` and `sculpt` none, no face of his own), a plain undyed base layer
  (a T-shirt and trousers, barefoot: without any garment the figure is drawn as the soldier's painted body, the bare body
  comes with garments, operator/clothFigure.js `bareOn`), two skills (swim, jump) and the kit `{ "base": "person" }`.
  `kits` are what a kit starts from for the fields it leaves out: `person` nothing at all (no weapon, holster, knife,
  helmet, pack, radio, IFAK or water; his headset, shemagh and sunglasses off), `soldier` a rifleman's reference load
  (ai/loadout.js `BASE_KIT`, in code before). `parts` lists the figure's own pieces that are the soldier's kit.
- **A kit's base** (ai/loadout.js `KIT_FIELDS.base`, `KIT_BASES`, `fullKit`): `person` or `soldier`; none named is the
  soldier's, as every old file's was, so old agents, squads and scenes load and draw as before. The blank person's gear
  lies under a kit's own (`fullKit` merges it). The Rig's Loadout panel shows it first ("Starts from"); choosing one
  makes the kit again from it.
- **The agents**: every human of the library that is no soldier names `"base": "person"` in his kit (the pirate, the
  civilian, the knight, the samurai, the legionary, the pikeman, the horse archer, the WP-KITS agents, the rescue team);
  the soldiers (the foot soldier, the guard, the medic, the officer, the rifleman, the sniper) name none. The groups' and
  the rescue team scene's copies of them the same.
- **The figure** (operator/rig.js): the soldier's webbing (the thigh holster, the knife in its sheath, the flash-bang and
  the torch on his belt) is the soldier's. `setLoadout` keeps `kitBase` and sets `beltOff` for a kit that starts from
  the blank person as `setOutfit` does under any outfit but the soldier's; the sheath now goes with the knife (it stayed
  on every kit without a knife: setLoadout never took it off, and setOutfit's soldier branch put it back on whatever he
  carried); the knife's visibility in its sheath is set where it goes back in (`holdKnife`), not every frame (the
  WP-KITFIX2 workaround); the per-frame flash-bang on the belt and an outfit's headset mic follow `beltOff` too.
  (WP-REBASE: `beltOff` is gone, the getter `webbing` in its place; the knight's, king's and samurai's kits start from
  the blank person: [below](#built-from-the-blank-person-with-his-own-kit-wp-rebase).)
- **The editors' new person**: ai/agents.js `BLANK_PERSON` (`blankPerson(over)` a copy); `newAgent` makes a blank human
  a copy of him (it was the soldier DEFAULT, kit null: a full rifleman's load), `templatesFor`'s "Blank" is him (not
  offered again as a preset); the Rig's + New agent starts from the blank (rig/agentPanel.js, it was the foot soldier);
  the assistant's newAgent the same.

What looks different: the pirate, the civilian, the villager-like agents and every other non-soldier agent drawn in the
Rig or the world in the soldier's outfit (his archetype the soldier's) lose the soldier's empty knife sheath and webbing
on the right thigh, the IFAK with its red cross at the back of the belt, the canteen on the left hip and a pistol's
thigh holster box (their own pistol stays at the hip); kits that leave out `medkit` and `water` no longer carry them
(lighter by the IFAK, a litre of water and the rifleman's spare magazines: a little faster; no tourniquet of their own).
Tests: test/blankBody.test.js.

### Built from the blank person with his own kit (WP-REBASE)

The user (2026-12-30, answer to 713-716), to the defaults that the knight's, king's and samurai's kits keep the
`beltOff` workaround, the pirate his soldier's pistol at the hip, and the crews, civilians and old saves the soldier's
base: "no, these should be modelled from the general human with their own jewelry, weapons, cloth, hair, etc."
([FEAT-274](../../plans/PLAN.md#feat-274)). Stage 1: the soldier, the knight, the king, the samurai and the pirate.

- **The archetypes' kits** (ai/archetypes.js): the knight's, the king's and the samurai's kits name `base: 'person'`, so
  what they leave out is the blank person's nothing, not a rifleman's load (an IFAK, a canteen, spare magazines, a torch,
  the headset and sunglasses) hidden under the outfit. Their belts are their own: the knight's and the king's outfit's
  belt (kit/garments/belt), the samurai none but his own clothes. Their skills, extra nodes, styles, weapons and clips are
  as they were; their `knife` stays in their kit (their own, below). The soldier's kit starts from the soldier's: his
  load, his webbing, his helmet and pack are his own kit.
- **No `beltOff`** (operator/rig.js): the getter `webbing` says whether the soldier's webbing (the thigh holster, the
  knife in its sheath on his thigh, the flash-bang and the torch on his belt) is drawn: on a kit that starts from the
  soldier's, worn as a soldier. `setOutfit` hides a kit's belt pieces under another outfit only for a kit that still
  starts from the soldier's (the crews' and civilians', stage 2); a kit from the blank person shows what it carries.
- **A knife of his own** (operator/kitGear.js `wearKitGear`, public/library/tables/kit.json `ownKnife`): a kit from the
  blank person with a knife wears the library's dagger (kit/weapons/dagger) in its scabbard (kit/weapons/scabbard, at a
  dagger's length) at his right hip, black lacquer beside a katana (`lacquerWith`: the samurai's tanto); the knight's
  longsword's scabbard stays at his left. While the knife is in his hand the dagger's blade is out of its scabbard
  (`holdKnife`; `kitGear.ownKnife`).
- **A pistol of his own** (ai/agentKit.js `PISTOLS`, `HOLSTERS`; kit.json `pistols`, `holsters`; the kit's gear
  `pistol`, `holster`, kept by `normalizeGear` only when not the default): on a kit from the blank person,
  `OperatorFigure.setPistolLook` draws the pistol's library object in place of the 9 mm (in the pistol's own frame,
  rifle-local: `RL_BASIS`), in his holster and in his hand; `setLoadout` hangs his holster's object where the pistol
  rides at his right hip (`holstered()`, `loParts.ownHolster`). The soldier's thigh holster box stays the soldier's.
  The Rig's Kit panel offers both under the hand weapons when his kit is the blank person's with a pistol.
- **The pirate** (public/examples/agents/pirate.agent.json): his flintlock (`gear.pistol: 'flintlock'`) in a leather
  holster on his belt (`gear.holster: 'belt'`), his sabre, belt, earrings and cocked hat; his archetype still the
  soldier's for his skills and clips.
- **New library objects**, made by scripts/bakeWornGear.mjs from numbers (`node scripts/bakeWornGear.mjs flintlock
  holster`): kit/weapons/flintlock (walnut stock, steel barrel, the lock, brass guard, butt cap and muzzle ring, the
  ramrod) and kit/tools/holster (the leather pocket, its welt, a brass tip, the belt loop), both authored in the pistol's
  frame (x along the barrel, y up, the grip where the 9 mm's is).
- **The look bench**: rig-soldier, rig-knight, rig-samurai and rig-pirate (src/files/rules/lookBench.json; the pirate
  from his right, his holster).

Old saves without a base read as the blank person with their archetype's kit, or as the soldier: [stage 3](#stage-3-old-saves).
Limits accepted:
[known limitations](../known-limitations.md#people). Tests: test/rebase.test.js.

#### Stage 2: the other archetypes, the crews, the civilians, the squads' uniforms

The same answer, for everyone else (round 329 stage 2). What the AI reads of each (skills, clips, the load's weight, the
first aid it carries) is as it was; how he is drawn is the blank person and his own kit.

- **The other archetypes** (ai/archetypes.js): the magician's, kung-fu fighter's, ninja's, legionary's, pikeman's and
  horse archer's kits name `base: 'person'` and the IFAK and the litre of water a rifleman's base had left in them
  (`medkit: 'ifak'`, `water: 1`), so their weight (ai/loadout.js kitMass) and their first aid (sim/physiology.js
  medsOf) are what they were; no soldier's headset, shemagh or sunglasses (the blank person's gear). Their skills,
  extra nodes, styles and weapons unchanged.
- **Everyone who is no fighter** carries the blank person's everyday kit (src/files/rules/blankPerson.json `everyday`:
  `base: 'person'`, nothing in his hands, his IFAK and water, every fighting field named so a kit read as it is says
  the same): the city's civilians (ai/archetypes.js and world/life/life.js `CIVIL_KIT`: the crowd, the travellers, the
  trains' riders, a person dressed for the day), the voyages' and the tavern's seamen (world/transport/sea/ashore.js
  `CREW_KIT`), the feast's guests (sim/feast.js), the climbing gym's people (sim/climbGym.js). Their load was a
  soldier's base with the fighting fields off; the same weight and first aid.
- **The police** (world/life/police.js): the blank person with an officer's kit, his pistol in the black polymer duty
  holster on his belt (`gear.holster: 'duty'`, kit/tools/duty-holster: [the police's duty kit](#the-polices-duty-kit-feat-436);
  it was the pirate's leather holster until WP-KITPIC), his IFAK and water; the riot police's helmet and armour stay
  in their kit for the AI (what stops a hit), drawn as the riot outfit's own helmet, gas mask and shield.
- **The frigate's and the guns' crews**: the seamen of public/examples/groups/frigate-crew.group.json and
  gun-crew.group.json (the gunner, topman, able seaman, helmsman, carpenter, ship's boy; ai/crews/crewGroups.js
  SHIP_AGENTS) had kit null, a rifleman's load (the gunner's a machine gun) for any man of them deployed outside a
  crew; their kit is now the blank person's with a seaman's knife (his own, in its scabbard at his belt), his IFAK and
  water. A frigate's crew (ai/crews/crewGroups.js crewFromGroup) reads their name, role, level and tree, never a kit:
  its AI is unchanged. The figures the frigate draws (render/frigateCrew.js) and a boat's boatmen and the faces page's
  sitters (render/bareFigure.js `stripKit`) wear the blank person's kit (`setLoadout`), not the soldier's with its
  pieces hidden one by one.
- **setOutfit hides nothing any more** (operator/rig.js): its block that hid the soldier's carrier, helmet, pack, belt
  kit, carbine, pistol and headset mic under any other outfit is gone. `setLoadout` draws a kit as it says and knows
  his outfit (`ownOutfit`: an outfit of his own, not the soldier's): there the outfit's own pieces stand for his
  helmet, armour and pack (his loadout's numbers stay the AI's: what stops a hit, what he carries) and his IFAK and
  water are carried in it, not in the soldier's olive pouches; the soldier's webbing (`webbing`) only on a soldier. When
  he goes into an outfit of his own or back into the soldier's, `setOutfit` puts his kit on again (`kitGivenNow`); a
  figure given no kit yet (dressed by an outfit alone) is given the blank person's with what he holds. A kit that still
  starts from the soldier's under an outfit of its own (an old save's soldier in a scene's outfit, your own figure in the riot
  police's gear) is worn as the blank person's with what he holds (ai/loadout.js `asPerson`: his primary and what is
  fitted to it, a pistol at his hip, his own gear; the soldier's load left out), and his own again when he is back in
  the soldier's outfit. A helmet an outfit's gear wears as its own (the riot police's) stays on through it.
- **An outfit's gear under a 'none' of his** (people/kit/outfits.js `withOutfitGear`): a kit's `'none'` is no piece, so
  the outfit's stays (the blank person's face 'none', the soldier's sunglasses off, had taken the riot police's gas mask
  off a kit from the blank person).
- **A squad's soldiers' uniform as garments** (ai/friendlyFire.js `sideUniform`, src/files/rules/sideUniforms.json):
  a squad's or a side's soldier without looks of his own was his sculpt's garments with his side's colour painted over
  the soldier's uniform; now his sculpt's uniform garments (the smock and cargo trousers, the officer's jacket and
  trousers) are cut in his side's colour, mixed into their own (`amount` 0.6, the camouflage's dark patches
  `amount2` 0.4): a blue-grey for blue, a rust brown for red, an olive for green (render/people.js dressNow). The far
  crowd takes its colours from the same garments (render/crowdFigures.js garmentLook); his own far meshes keep the
  side's colour painted (`teamLooks`). Looks of his own, a neutral side: as they were.

What looks different: the archetypes' men of a squad or a formation (the testudo, the pike square, the horse archers,
the arena's kung-fu fighters, the spell hall's magician) without a kit of their own lose the soldier's ear defenders and
shemagh under their outfit (the blank person's bare head); the city's civilians, the travellers and riders, the
seamen ashore, the feast's guests and the climbers the same; the patrol officer's pistol rides in a holster on
his belt (it was the soldier's black thigh holster box; the leather one then, the duty holster since WP-KITPIC); a squad's soldiers' smocks and trousers close up are in their
side's colour. Bench links for before and after: [the user checks](../../plans/PLAN.md#user-checks) (WP-REBASE2).
Tests: test/rebase2.test.js.

#### Stage 3: old saves

The last of the same answer (round 329 stage 3): an old save's people, their kits naming no base, read as the blank
person wearing the kit their archetype names, or as the soldier they are, drawn as before or better.

- **One migration** (ai/oldKits.js `fromOldKit`; its rules src/files/rules/oldKits.json): every load path that reads
  people goes through it. ai/agents.js `normalizeAgent` (agent files, a group's members' copies, a project's library,
  the browser's agents, presets and groups: files/libraryFiles.js readItemFile, ai/groups.js normalizeGroup,
  loadLibrary, loadUserPresets) reads each agent through it before his old looks (ai/oldLooks.js);
  files/sceneFile.js `readSceneFile` reads every person record of a scene through it (`rebasePeople`: a squad's men, an
  agent placed, a group's members, the file's library; the editor's File › Open, the examples, scripts/scenes.mjs).
  Pure: no three.js, no DOM, the record given never changed.
- **What he is read as**: a kit that names a base (blankPerson.json kits) is new and left as it is (the same object). An
  old one:
  - an old crewman (the frigate's and the guns' seamen by role, the ship's gunner by name when his kit was null) is the
    blank person with the seaman's kit of stage 2 (`templates.crew`); an old pirate the blank person with stage 1's
    flintlock in its leather holster (`templates.pirate`), his own fields over them;
  - a man deployed as an archetype built from the blank person (the knight, king, samurai, magician … ninja: their kit's
    `base: 'person'`) is `base: 'person'` with his own fields; his archetype's kit fills the rest, as stages 1 and 2;
  - a man deployed as a soldier, in the soldier's outfit, holding a firearm or wearing the soldier's helmet, plates or
    pack (a field left out the soldier's base's: a rifle, a helmet …) is the soldier, `base: 'soldier'` by name, his
    own fields kept: his kit made whole is what it was;
  - anyone else (the old pirate, civilian, climber or reveller deployed as a soldier for his skills; a man in an outfit
    of his own) is the blank person with his own fields and what the rifleman's base gave him that he still needs
    (`keep`: what he holds and its magazines; under an outfit of his own his IFAK and water, carried unseen in it); his
    pistol in a holster of his own (`holster`, the leather belt holster), not the soldier's thigh box.
- **Once**: the kit it changed carries the migration's version (`"v": 1`, `versionKey`); a kit with a base, or that
  version, is never decided again (a soldier later edited bare stays a soldier). Read twice, the same.
- **The old figure flags gone**: `beltOff` and hidden pieces (`drop`: hide, hidden, hiddenParts, hidePieces) on the record
  or its kit are dropped; the figure draws a kit as it says (operator/rig.js setLoadout, `webbing`), so a knight that
  relied on beltOff has his own belt and dagger and no soldier's webbing.
- **What cannot be read** (not an object, a kit that is not one, a base or an archetype that is none) loads as the blank
  person (normalizeAgent: the library's blank-person; a scene's man: his kit the blank person's) with a console warning
  (`[old save] …`), never a throw.
- **The shipped examples in the new form**: the six soldiers' agent files (foot soldier, guard, medic, officer,
  rifleman, sniper), the fire team's, guard patrol's, jeep crew's and sniper team's copies of them name
  `"base": "soldier"`; the armoury's knights, halberdier, standard-bearer, vikings, raiders and militiaman and the spell
  hall's magicians and brutes name `"base": "person"`, each with `"v": 1`, as `itemExamples()` (editor/libraryExamples.js)
  and readSceneFile now write them.

What looks different: an old save's pirate, civilian, climber and the like (deployed as a soldier, in no outfit of their
own) lose the soldier's webbing, IFAK and canteen, as the library's did with WP-BLANKBODY; an old pirate gets his
flintlock and leather holster; an old knight, samurai or magician is drawn as the library's are since stages 1 and 2;
an old seaman's knife hangs in its scabbard at his belt; an old soldier as before. Limits accepted:
[known limitations](../known-limitations.md#people). Tests: test/rebase3.test.js.

### Dressed from a picture (WP-PICPERSON)

A person made from a picture (FEAT-166; the user's answer 717, 2026-12-30) is the blank person above, shaped by the
picture and dressed in the library's garments matched to it: src/objects/pictureSubject.js `dressPerson` reads the
picture's regions between the Pose Landmarker's points (the trunk, the arms, the legs, the feet, between the thighs and
the shins) and makes each garment a cloth template of this section in the picture's colour, with its length (to the
hips, knees or ankles), its cut (its ease: tight, fitted, loose) and the library garment it is (kit/garments/shirt,
tunic, dress, trousers, boots; src/files/rules/pictureSubject.json `dress.templates`, as the outfits wear them). His
kit is the blank person's. See [a person shaped and dressed by the picture](../local-3d-generation.md#a-person-the-blank-person-shaped-and-dressed-by-the-picture).
A woman or a man of an age read from the picture's face (FEAT-437, WP-KITPIC): [his sex and age](../local-3d-generation.md#his-sex-and-age-read-from-the-face).

### A person whose body is a picture's shell (WP-SHELLCLOTH)

FEAT-472: a person whose body is a 📦 object rigged as a person (a picture's TRELLIS shell, one mesh with its clothes
painted on; the library's pirate) wears this section's pattern garments and his kit like anyone. His agent is a human
with `looks.shell` (the object's entry id); his clothes are his `looks.cloth`, his kit his `kit.gear`, changed in the
same Looks and Gear panels and by the same assistant tools. The garments are draped on the average body, carried onto
the shell bone by bone and fitted to it as the collider (src/objects/shellCloth.js; src/files/rules/shellCloth.json),
the shell's painted clothes sunk under them, a painted piece the kit replaces (a hat) hidden, his hat and belt fitted
over them; close up a coat's tails are live, past that baked (`clothLod`, as every person). Drawn in the Rig on the
shell (rig/standIn.js, render/shellCloth.js), and in the world too (WP-SHELLWORLD): the people's renderer puts his
dressed shell on the figure every man has and turns its bones as that figure's each frame (render/shellFigure.js), so
he walks, idles and acts as anyone, the figure's own body, clothes and kit hidden, what he holds carried onto the shell;
on the figure rung his shell's far version (its LOD level), past it the crowd figure in his clothes' colours. Example:
**Pirate (from a picture)** in the Rig's library, and walking in the cloth market (`clothMarket`). See
[the shell itself, dressed in cloth](../local-3d-generation.md#the-shell-itself-dressed-in-cloth---shell-wp-shellcloth)
and [the shell in the world](../local-3d-generation.md#the-shell-in-the-world-and-kept-in-the-library-wp-shellworld);
limits: [known limitations](../known-limitations.md#people).

### The police's duty kit (FEAT-436)

WP-KITPIC (round 366): the patrol officer's 9 mm sat in the pirate's leather holster. Two library objects made by
scripts/bakeWornGear.mjs from numbers (CC0; `node scripts/bakeWornGear.mjs duty-holster duty-belt`):

- **kit/tools/duty-holster**: a black moulded polymer duty holster, its Shell over the 9 mm's slide and frame, the
  Trigger guard cover, the Muzzle end, the Retention hood over the rear of the slide and the thumb's Retention lever, the
  Drop mount on the side to his body. In the pistol's own frame as the leather holster (x along the barrel, y up),
  kit.json `holsters.duty`; `setLoadout` hangs it where the pistol rides at his right hip (`loParts.ownHolster`).
- **kit/tools/duty-belt**: the black nylon duty belt round his hips over his clothes, its Buckle and four Keepers, the
  Cuff case behind on his right, the Radio pouch on his left hip with the Radio's top and antenna out of it, the Torch
  pouch at his left front with the Torch's head out of it; each piece fitted `@hips` in the bind pose (worn as the
  leather belt is: kit.json `accessories.dutyBelt`, `kitObjects.acc.dutyBelt` at `body`; small kit, the buckle and the
  keepers, close up only).

Who wears them: the city's patrol officers (world/life/police.js: `gear.holster: 'duty'`) and the police outfit's
gear (kit/outfits/police `acc: ['dutyBelt']`, in place of the leather belt); the riot police outfit
(kit/outfits/riot-police) and the library's riot officer (public/examples/agents/riot-officer.agent.json) wear the duty
belt (their kit has no pistol, so no holster). The Rig's Kit panel lists the holster under the hand weapons with the
others, the belt under the accessories. Limits: [known limitations](../known-limitations.md#people).

### Cut cloth

A blade that lands on him cuts what he wears: sim/clothCut.js `bladeStroke` leaves the stroke in his own frame
(`e.clothCuts`); `applyClothCuts(fig, e)` (operator/clothFigure.js, called from render/enemies.js when `e.clothCutN`
changes) takes it into every pattern garment (`LiveCloth.cut` on the drape's bind pose) and every draped piece on him (a
kit's cloak or mantle, a tabard, an apron): the triangles the stroke passed through are removed from the baked, far and
live mesh (a geometry of the figure's own, the drape's attributes shared), and the net's edges it crossed are parted, so
close up the cloth either side of the gash moves free.

### Cloth in his way

sim/clothCut.js `clothAhead` (operator/rig.js, section "cloth in his way"), asked as he moves (ai/squad.js `move` through
`host.clothAhead`, ai/enemies.js `move`, the walkers of the cloth works' model files (library/models/curtain.json, tent.json …) `clothWalker`), answers with the share of
his pace he keeps and, when he acts on it, `m.clothAct` and `m.clothClip`. The clips:
- `curtainAside` (1.25 s, walking): the left hand off the weapon, out ahead at shoulder height, swept out to his left with
  the forearm upright, his chest and eyes after it;
- `clothSlash` (1.25 s): the knife in above his head and drawn down to the ground as he drops into his knees, the free
  hand on the canvas beside the cut.

render/enemies.js plays `clothClip` while `clothAct` runs, for a guard, a squad's man or a walker. The times are
`CLOTH_CLIPS` (rig) and `CLOTH_ACT` (sim), kept equal.

**Use:** the Rig's sculpt mode, **👕 Cloth** tab (rig/clothPanel.js, beside 🗿 Body and ✂ Groom): his garments in the
order he puts them on (▲ ▼, ✕; ＋ a template; the soldier's set: combat smock, cargo trousers, boots, gloves); per garment
its name, material, colour, print and print colour, fit, thickness, layer (a shell its shaft); its pattern laid flat on a
canvas: points as square handles and curves as round ones (dragged), a point added on an edge (double-click) or removed
(Alt+click), seams in a colour of their own on both edges, sewn by clicking two edges (✂ Sew), unpicked (Unpick), an edge
pinned (📌 Pin), a panel live or still, back to its template (↺). Every change is draped again on him (at most every
400 ms) and saved into his looks (the agent's: 💾 Save agent); a whole set at once (`replace`). On the Body and Groom tabs
his garments are put away (the bare body to sculpt); 👕 Clothes shows them.

**Cost** (node, test/clothFigure.test.js, medium tier): a frame's update of a man in a shirt, cargo trousers and boots,
baked, is the same as a man in painted clothes (0.06 against 0.09 ms: noise); far (low meshes) nothing; a live coat's
tails within 4 m ~1.1 ms a frame (CPU skinning of 3.1 k vertices and three passes). Memory: the drapes' geometry once per
design (shirt, cargo trousers and boots ~6 k vertices, ~0.5 MB), the field's grid 3 MB at most. The painted clothes
(operator/garment.js, on the skinned body) cost ~25 % more GPU time per covered pixel than the figure drawn without them
(figure lab, five figures filling the frame: ~57 → ~71 ms on the shared machine), with half the draw calls (81 against
172).

The test compares like with like (WP-CLOTHCOST, round 375): the plain man has no hair, so the dressed one is given
`hair: 'none'`. `setLooks` had given him the looks' default bun, and since WP-HAIRCHAINS its knot swings on a chain of its
own. That cost is the hair's (docs/engine/people/hair-and-faces.md), and it pushed the test over its limit. The limit
(`baked < plain × 1.25 + 0.05` ms) is unchanged. Measured on 2026-12-30 (six runs): plain 0.131-0.162 ms, baked 0.184-0.228
ms. The rest of the dressed man's frame, above the plain one: his kit refitted to his body (`kitNow`, ~10 µs, which walks
his figure for its pieces every `kitFit.every` frames) and his bare body's hair under the clothes (~5 µs).

**Files:** `src/sim/clothPattern.js` (patterns, materials, templates, encoding), `src/sim/clothDrape.js` (drape, LOD,
capsules, `LiveCloth`), `src/sim/lines.js` (the net solver), `src/sim/clothCut.js` (cuts, cloth ahead),
`src/operator/clothFigure.js` (`ClothRig`, `drapedPiece`, `LOOSE`, `applyClothCuts`), `src/operator/kitFit.js` (the kit fitted to his body), `src/rig/clothPanel.js` (the Cloth
tab), `src/people/kit/outfits.js` (the outfits' files), `src/operator/rig.js` (`setOutfit`, `wearOutfitCloth`, the cloth clips).
**Tests:** test/clothPattern.test.js (templates cut and sewn, a closed garment, settled without passing through the body
on three builds, a heavier build stretching the same pattern, materials' drape, live cloth LOD, tether and wind, save and
load, the kit's cap), test/clothFigure.test.js (garments on the bare body and painted clothes far off, two builds, a cape
live in the wind, saved with the agent, the carrier over the cloth, period garments and the tabard, the Cloth tab, the
cost per frame).

**Limits:**
- Posed, a deep crease where the body meets itself is cut at the joins under one closed cloth (above); where no cloth
  runs over the join (a crop top over low trousers, a sleeveless top's armhole) the skin can still come through, and a
  garment can still pass through another in a crease. Baked cloth's wrinkles are the drape's at rest (live cloth's
  follow the pose). In sculpt mode the gloves are his bare hands.
- A garment is not ripped by a pull or a snag; a piece cut right off does not fall (it stays within its tether).
- The period figures without patterns (operator/garment.js: clothes drawn on the skinned body, faces painted) are still
  the soldier's sculpt underneath: a seaman's or gentleman's legs keep a trace of the combat trousers' thigh pockets and
  knee pads, his feet the boots shrink-wrapped onto the bare feet (operator/rig.js `bareFeet`; shoes and bare feet painted
  on them); the shoulders are the soldier's (broad, padded); the coat's skirts are one skinned shell (no cloth
  simulation: in a deep crouch or a stride a thigh can show through); folds are bump only; hats, kerchiefs and a woman's
  shawl are rigid pieces on the bones; eyes are real at the full and game spacings, painted on the far and low sculpts.
  A bare-body sculpt of its own (no pockets, no boots, a civilian's neck and shoulders) would remove these.

### Materials, fastenings and worn objects: what there is (FEAT-408 to FEAT-411)

Checked against the request of 2026-12-28. `CLOTH_MATERIALS` (sim/clothPattern.js) has the woven and knitted cloths
(cotton, wool, leather, canvas, denim, silk, nylon), the four sheer cloths (voile, organza, chiffon, gauze: the skin and
the garments under them show through, garments.json `sheer`), **glitter**, **faux fur** (hair, fuzzles) and the hair-like
**mohair** and **angora** (see [cloths beyond the weaves by tier and distance](#cloths-beyond-the-weaves-by-tier-and-distance)). Glitter
sparkles: its flecks are sequin facets, each turned a little of its own way, and each glints where the light off it
reaches the eye by the sun's way (read from the scene's directional light as each mesh draws, in view space) and by the
view's; fixed in the pattern's metres, faded under ~2 px, dull on some flecks (operator/clothFigure.js `clothMaterial`,
garments.json `glitter`: `gain`, `fleck` m (4 mm: a sequin's size), `tilt`, `sharp`). Close up (0.55 m) on the Rig's Cloth tab the flecks read as sequins and another set of them glints as the camera turns (docs/showcase/gl3-a-crop.jpg). The coat in faux fur, close up, has the pile's clumps and its rim (docs/showcase/fur1-a-crop.jpg).
Faux fur has a real pile: clumps of hair that lean each their own way, a rim of fuzz where the cloth turns away, and it darkens and mats where it is wet. The pile is a strand pattern in the pattern's metres, fading under ~2 px (operator/clothFigure.js clothMaterial, garments.json fur: hair, clump, rim, wet, dark, tip). It can also be worn as trim, not only as a whole garment: the `hoodTrim` and `cuffTrim` templates (sim/clothPattern.js) are faux-fur bands for a hood's face opening and a cuff.
- *Hood, pockets, buttons, zip*: the hood is a template (`hood`, two halves sewn over the crown). FEAT-409 (WP-FASTEN)
  adds a zip, buttons, snaps, a hood's drawstring and pockets as parts of the pattern, opened or shut by the look's own
  fields: see [fastenings and pockets](#fastenings-and-pockets). A buckle is FEAT-411's (the belt).
- *The library*: a sofa exists (furniture/sofa and furniture/couch: baked foam cushions, no soft bodies), a towel only as
  the bathroom's box on a rail and the clothesline's cloth; no folded towel, no hanger, no towel over a hanger
  (FEAT-410).
- *At the waist and on the hand*: a belt is a kit object (kit/garments/belt, the A belt at his hips) and a wristwatch,
  rings a necklace and earrings are kit objects (kit/jewellery/*, the watch at the left wrist); by pattern there is no
  belt and no strap (the band's press is the tightest garment's only), and no garment is fitted to the hand's palm and
  fingers. FEAT-411 adds the belt and strap as the garment's own band, and the watch, rings and gloves fitted to the hand.

History: [PLAN3 phase CM](../../plans/history/plan3-ca-cz.md#phase-cm--sculpting-agents-body-fur-and-cloth-in-the-rig),
[PLAN3 phase EX](../../plans/history/plan3-eo-ez.md#phase-ex--cloth-cut-torn-and-drawn-aside-curtains-a-tent-stalls-banners-the-clothes-on-the-one-solver)

### Cloths beyond the weaves by tier and distance

FEAT-408, WP-CLOTHMAT (round 367). The numbers are in src/files/rules/clothKinds.json; operator/clothPile.js applies
them each frame from operator/clothFigure.js `ClothRig.update`, by the quality tier (`LIVE.name`) and the figure's
equivalent distance. There is no Graphics switch.

**Worn library garments too** (FEAT-469, WP-ONELOOK, round 399). A garment from the 📦 library worn on a figure
(kit/garments and the rest, operator/garmentWear.js: not through the cloth rig) goes through the same code path:
`garmentFrame` hands each cloth part's near level (or its only level) to `clothKindsFrame` every frame (`K.kinds`). So a
sequinned dress from the library glints by the tier and distance with its dust, and a faux-fur, mohair or angora piece
grows its pile's shells close up. The look is the same as a pattern garment of that cloth, tier for tier. Its far level
gets neither; past the figure rung the near level is hidden, and its shells go with it. While the Rig's sculpt mode
hides his kit, or while a loose part is simulated close up, there are no shells either. They come off with the garment
(`unwearGarments`).

- **Hair-like cloths.** Mohair and angora are cloths in `CLOTH_MATERIALS`, made from clothKinds.json `hairy.cloths`
  (the same pattern as the sheer cloths). Each has a knit fabric, the knit scan and a pile in the fragment. The pile
  is the faux fur's `uFur` path with the cloth's own numbers (clothFigure.js `pileLook`): short, fine, low-contrast
  fibres and a wide rim (the halo) where the cloth turns away. Both paths draw it (WebGPU: render/tslCloth.js).
- **Glitter by tier.** `uGlt2.x` is the share of sequins that glint, picked by a hash of each sequin's cell.
  `uGlt2.y` is the gain of the **glitter dust**: finer flecks between the sequins (`uGlt2.z` × their size), tilted further
  and sharper (`uGlt3`), with only a share of them glinting (`uGlt2.w`). The dust fades under ~2 px, like the sequins.
  Ultra: every sequin plus the full dust. High: 85 % of the sequins, less dust. Medium: 60 %, no dust. Low: 35 %.
  Lowest: the satin's sheen only. The sequins fade from `rungs.glitterNear` (8 m) to none at `glitterFar` (30 m).
  Where nothing sets `uGlt2` (node), every sequin glints and there is no dust: the look before. A worn library garment
  sets it (WP-ONELOOK).
- **The pile's shells.** Faux fur, mohair and angora get the people's and animals' shared fur shells close up:
  operator/hairGroom.js `shellMaterial`, the same program as the scalp and body hair, ported to WebGPU as
  `tsl:shells`. The garment's own triangles are drawn again further out (operator/clothPile.js `pileGeometry`). It
  shares the garment's position, normal, skin and index (a blade's cut follows) and adds the groom's fields:
  - length, density, clump and curl by cloth (clothKinds.json `pile`);
  - the comb, down the garment and wandering a little;
  - the root darkened as the fur brush's zones do it (operator/hairZones.js `rootShade`), the tip lighter;
  - the Kajiya-Kay lobes by cloth;
  - the garment's wet;
  - a share of the hair spring's sway.

  The shells are drawn only on his close meshes, while the garment's skinned mesh is drawn, within the tier's
  `near` (ultra 3 m, high 2.5, medium 1.6; none on low and lowest). The count is the tier's (8, 6, 3) × the cloth's
  share (faux fur all, mohair and angora half, at least two), stepping down over the last 30 % of that range.
- **The pile's shadow** (FEAT-469, WP-PILELOOK, round 406; the user's answer 900). On the tiers whose hair and coat cards
  cast theirs (shadows.json tiers' `cards`: high and ultra) the pile's shells cast as drawn, on a pattern garment and a
  worn library garment alike, on WebGL and WebGPU. It is the fur shells' own depth material (render/furShadow.js
  `furShellDepth`, and its switch with the cards' tier) given the pile's offset (operator/clothPile.js `pileDepth`: the
  colour pass's, without the trace map's frizz) and two additions there: `cover`, the cloth's strand share (`dens`)
  times the fur's opacity, and `keep`, which leaves shells out of the pass. Only every ceil(drawn ÷
  clothKinds.json `pileShadow.shells`)-th shell from the innermost casts (at most 3; the rest collapse in the vertex
  stage, so they cost no fragments). On WebGPU its port does the same (render/tslGroom.js `pileCast`: the
  castShadowPositionNode and the shadow pass's dither, tslLook.js `shellShadow` with its cover). There is a shadow only
  where the shells are drawn (the tier's `near`, his close meshes), and no shadow on medium and below. The hair's own
  shells still cast none.
- **Library examples** (WP-PILELOOK; the user's answer 901). Two ordinary library garments show these looks without
  changing a cloth in Objects: `kit/garments/fur-mantle` (the mantle's pattern in faux fur) and
  `kit/garments/sequin-dress` (the pattern clothes' dress template in glitter cloth). Both are draped on the bind pose
  as the kit's cloth is (scripts/bakeWornGear.mjs `CLOTH`: `template`, `mat`, `col`), with their cloth in the
  entry's `garment.cloth`.
- **Where the cloths are chosen.** The Rig's 👕 Cloth picker and the assistant (`listLooks`, `dressAgent`) read the
  table. A worn library object's garment tag (objects/garmentTag.js) accepts every cloth of the table and reads
  glitter (sequin, glitter, lamé), faux fur (fur, shearling, plush), mohair and angora from a piece's name.

Limits: [known limitations](../known-limitations.md).

### Fastenings and pockets

FEAT-409, WP-FASTEN (round 371). The numbers are in src/files/rules/fastenings.json. The pattern's side is
sim/clothFasten.js (pure, no three.js); the pieces drawn on the drape are operator/clothFasten.js, called each frame from
operator/clothFigure.js `ClothRig.update`.

**What it costs a frame** (WP-CLOTHCOST, round 375). A garment with no fastening and no pockets in its pattern
(`hasFasten`, kept per garment until its pattern, kind, fastening or pockets change) is skipped: nothing made, nothing to
hide. Past the mid rung nothing is drawn, and only the pieces made before are hidden. Over the baked drape the pieces
are a skinned mesh, made once per rung and drape, so a frame only sets what is visible. On the live cloth they are placed
again only when the cloth moved (its positions' `version`, which each step's write bumps), and only once a frame: when
the step waits for a ragdoll's late pose, `late()` places them and `update` does not.

**In the look.** A garment has three fields of its own, saved with it as every other field (sim/clothPattern.js
`encodeCloth`; an outfit's `wear` entry, the assistant's `dressAgent` and the Rig take them):

- `fasten`: one of its template's `fastens.kinds`. The shirt: buttons, snaps. The jacket: zip, buttons, snaps. The
  coat: buttons, zip. The combat smock: zip, snaps, buttons. The waistcoat: buttons, snaps. The trousers and cargo
  trousers: a zip or buttons at the fly. The breeches: buttons at the fly. The hood: a drawstring.
- `open`: 0 shut to 1 open, from the top down. Buttons and snaps go by whole buttons (the template's `count`); a zip
  by `split.openStep`.
- `pockets`: patch, welt, flap or none, on the template's pocket spots. The shirt has a chest pocket; the jacket and the
  coat hip pockets; the smock chest and hip pockets; the waistcoat two small ones; the trousers back pockets; the cargo
  trousers thigh and back pockets.

A garment without them is cut as it always was, so no saved look and no outfit changes unless it asks.

**The pattern.** With a fastening on the front (`line: 'front'`), the front panel is cut in two at its middle
(`splitAtCentre`). The curves crossing the middle (the neckline, the hem) are cut exactly (de Casteljau) and their
bulges read back. The halves are `frontL` (his left, u > 0) and `frontR`, each marked `half`. sim/clothDrape.js
`placePanel` places a row of a half by twice its reach from the middle, so a half lies where the whole did. The two
are joined up the middle by the closure: `fz` where it is shut (sewn to the other half's `fz`) and `fo` where it is
open (not sewn, an opening for `sewn()`). The open part runs from the top down to `open` × its length (buttons: to
between the last undone button and the next).

Where it is open, the halves are cut back from the middle: `split.part.top` at the top, eased in over `part.reach` of
opening, and `part.hem` at the hem once it is open all the way. The drape lets the two sides part and the cloth either
side follows them. The collar's front is cut in two with it and parted where the top is open.

The trousers' fly (`line: 'fly'`) is the top `fly.len` of the centre front seam, cut out of `cf`
(`splitEdgeByV`). It is shut (`fz`, sewn) or open (`fo`) from the waist down; the crotch's curve stays `cf`.

**Pockets.** A patch pocket is a panel on its spot, placed on its host panel as the host is placed. It is sewn
(pinned) on three sides, its top is the opening, and its `lift` stands it `pocket.lift` m out over the cloth under it:
sim/clothDrape.js `drapeGarment` offsets each vertex by its panel's lift as well as the garment's own. A flap is a
panel sewn along its top over the opening, lifted further, with a button at its bottom. A welt has no panel: its two lips
and the dark slit are drawn on the host. Each pocket is at least `pocket.reach` deep, so a hand goes in:
`pocketReach` gives its opening on the pattern, and `pocketPlaces(it)` gives it on the drape (bind pose, its normal
and its way across). The cargo trousers keep their two pinned side panels unless the garment asks for pockets; then
those panels make way for the pockets asked for (`none` takes them off).

**The pieces.** `fastenItems(g, T)` lists what is drawn, in the pattern's metres:
- a zip's teeth (both sides' interleaved down the shut part, each side its own up the open part), its tapes and slider
  (where the shut part ends; at the top when it is all shut, at the bottom of the right side when it is all open);
- buttons on the seam where shut; where open, on the right half in from its edge, with their buttonholes on the left;
- snaps and, where open, their sockets;
- a hood's two cord ends with their aglets;
- a welt's lips;
- a flap's button.

operator/clothFasten.js `fastenHardware` stands each piece on the drape where its pattern says. `locate` finds the
drape triangle holding its (panel, u, v); a piece more than 12 mm off the cloth is not drawn, such as a tucked shirt's
buttons under his waistband. Each piece is turned with the cloth there (its normal; its way along from the triangle's map
of uv to place) and skinned as the cloth under it (its triangle's bones by the weights, the four most). The metal pieces
(teeth, slider, snaps) and the rest (tape, buttons, holes, lips, cords) are two groups of one mesh, coloured by vertex,
in the material library's `steel` and `plastic` (render/materials.js `mat`). There is no shader change on either path.

**By distance.** There is no Graphics switch (`rungs`; the tier scales the distances):
- within `close` (1.6 m on medium): every tooth, the buttons round with their thread holes, the buttonholes, the
  slider's pull;
- within `mid` (5 m): the zip's tapes and slider, the buttons as plain eight-sided discs, the welts and the cords;
- further off, and on his far meshes: none. The cloth's own seam line (`aSeam`) still draws the closure.

Over the baked drape the pieces are a skinned mesh, made once a rung and a drape. While the garment is simulated close up
(its live cloth) they are placed again on the live mesh's own places and normals each frame. They cast shadows at the
close and mid rungs (`rungs.shadow`, round 507); further off there are none to cast.

**Where.** The Rig's 👕 Cloth tab has Fastening, Open (or Undone) and Pockets for a garment whose template has them
(rig/clothPanel.js `api.fasten`; sim/clothPattern.js `refasten` cuts the template's pattern again, and keeps a pattern
edited by hand as it is). The assistant's `dressAgent` takes `fasten`, `open` and `pockets` per garment. In the
outfits' files: the police shirt is buttoned
with a patch pocket; the rioter's jacket zip is half open, his hood has its drawstring and his trousers a zip fly and back
welts; the riot police jacket is zipped shut. The pirate's tucked shirt has none: cut in two halves it moved the trousers
under his sash enough to fail test/kitFix.test.js and kitFix2's sash checks (see known limitations).

#### Buckles, the library garments' own, the look's encoding (round 507)

WP-FASTEN, round 507.

**A buckle where a template asks.** The waistband and the baldric have `fastens: { kinds: ['buckle'], line: 'band' }`.
Nothing is cut for it. sim/clothFasten.js `bandAt` puts it on its band: at the template's `at` (u, v) on its panel
(`panel`, the band if none). Its way runs across the band (the waistband's front), or along the strap where
`way: 'strap'` (the baldric, on his chest down to his left hip). operator/clothFasten.js draws it at both rungs, the
prong close up only (round 510 below: how it is drawn now). A
buckle and a drawstring are `fixed`: never undone from the top, so `open` stays 0 and the Cloth tab shows no Open
slider for them. The pirate's baldric has its buckle in his outfit's file.

**How the buckle is drawn (round 510).** WP-FASTEN2, after the lead's shot of the pirate's chest
(`/human.html?n=1&outfit=pirate&dist=1&cy=-0.3`): the buckle had been flat, pale mint bars, wider than the strap, floating
across it, its frame in two halves. Two causes:

- **The split frame.** The four flat bars, 3.5 mm thick, lay on the drape's own surface. The strap is not drawn there:
  the cloth's vertex stage stands its open edges out in a lip (garments.json `hem`: lift + thickness × liftK, 5 mm on
  the 2.5 mm leather, by aHem²). The baldric is only a few vertices wide, so its edge rows covered the bars where they
  crossed the strap. The frame was also a fixed 7.5 cm across a 6.4 cm strap, so its sides floated past the edges.
- **The flat material.** It was the zip's steel: metalness 1, its colour a vertex colour (the sRGB rules colour read as
  linear, so paler), and every bar a box whose top was one flat face (one reflection, no shading). It was also skinned
  linearly while the cloth under it is skinned by dual quaternions.

Now (fastenings.json `buckle`; operator/clothFasten.js `buckleParts`, `buckleMaterial`, `drawnLift`):

- one closed frame, a rounded rectangle of round bar, sized to the band it is on (sim/clothFasten.js `bandAt` gives
  the band's width `w` across its way): its inside the width + `margin` each side, its length `aspect` × its width;
- a centre bar across its middle, and close up the prong from it to the far bar;
- every point of it is its own anchor on the cloth, so it follows the strap's curve and normal. A point past the
  strap's edge is placed from the nearest point on it;
- it stands on the strap as drawn: the hem's lip there (`drawnLift`) + `clear`;
- the strap's tail (its leather, `tail`) comes up from under the centre bar, under the far bar and out to a point past
  it, held by a keeper;
- the metal is the material library's kind by template (`metal`: brass on the baldric, steel by default) in its own
  colour, roughness and metalness, with no vertex colour. It is lit by the scene as the kit's other metal, and skinned
  and shadowed as the cloth is (operator/dqSkin.js);
- detail by distance: the round bar's sides, corner segments and straight pieces by rung, the prong close up only, and
  nothing past the mid rung.

test/buckleLook.test.js checks it.

**The library garments' own.** An outfit's `wear` entry worn as a library garment (`object`: kit/garments/shirt,
kit/garments/tunic for the jacket, smock and coat, kit/garments/trousers for the trousers and cargo trousers)
with no `fasten` of its own gets its garment's fastening, shut (fastenings.json `library`; people/kit/outfits.js
`outfitDress`, sim/clothFasten.js `libraryFasten`). This applies only to outfits whose entry has one of
`library.tags` (modern) or the default's own tags. A tucked shirt is skipped
(`skipTucked`). Shut, the front's halves are sewn where the whole was, so the closed look is as it was; the buttons,
teeth and fly are drawn close up. So:

- the soldier's smock and cargo trousers are zipped, and so are the riot police's cargo trousers and the police's
  trousers;
- the breeches get none: their fly cut moved the gentleman's coat over his waistcoat (test/kitFix2.test.js);
- the legionary's, phalangite's, samurai's and kung-fu fighter's shirts have none (not modern).

Pockets are not given by default, since they would change the look; the cargo's pinned side panels stay its pockets.

**The figure's own over them.** The figure's outfit can carry
`fasten: { <template or slot>: { fasten, open, pockets } }` over both (`fasten: 'none'` takes one off). human.html
takes it from `&fasten=<t>:<fasten>:<open>:<pockets>,…` (ui/humanLabUx.js `fastenOf`, `outfitFor`;
`faceLab.fasten(text)`). For example:

- `human.html?outfit=riot-police&fasten=jacket:zip:1`: his jacket unzipped;
- `human.html?outfit=police&fasten=shirt:buttons:0.29`: two of seven buttons undone;
- `human.html?outfit=soldier&fasten=cargo:::flap,smock:::patch`: flap pockets on his cargo trousers, patch pockets on
  his smock.

**The encoding.** A buckle is saved as any fastening (`fasten: 'buckle'`, no `open`). A garment's template seams are
still saved (`s`) even when unchanged (see known limitations).

Tests: test/clothFasten.test.js, test/fastenDefaults.test.js. Limits: [known limitations](../known-limitations.md).

### The user's cloth findings (FEAT-353)

The user's browser check of `faces.html?quality=high&head=ict&dist=1` (2026-12-25; WP-CLOTHFIX), a man in the period
outfit: the shoulder seams open on his skin, the skin at the collar, skin through the back, the breeches through the
white shirt at the front; then, at `&dist=1.4&hands=open&pitch=-20`, a moiré of zigzag and chevron bands over the
sailor's shirt and glossy streaks on its front. The causes and what changed:
- *The seams welded* (sim/clothDrape.js `weldSeams`, `weldSeamSkin`): a bodice's shoulder seams were held (pinned) at 40 %
  of the steps before they had closed, and the closing passes skip pinned vertices, so they stayed 1-1.8 cm open; and
  only a seam's two ends shared their skinning, so posed the armholes parted up to 4.4 cm. Now the seams are closed
  before they are held; after the drape each pair's taking side (`seamTakes`) is put on the other side's edge, the kept
  side halfway, alternating with the push out of his body; and both sides are skinned as one (the kept side half its
  own and half its partner's, the taking side its partner's). Border edges longer than 1.2 grid cells are split
  (`panelMesh`), so a sparse neckline's chord no longer cuts into the throat. Posed, the seams are now under 1 cm
  apart. (`weld: false`: the old drape, which the baked kit garments still match.)
- *Tucked in* (a garment's `tuck`; sim/clothPattern.js `layered`, sim/clothDrape.js `legsWaist`, `tuckedPanels`;
  garments.json `tuck`): the 1780s shirt hung untucked over the breeches, its tail 28 cm down over the seat and thighs,
  skinned by the hips while the breeches followed the thighs, so the breeches came up to 1.35 cm through it. The
  1780s outfits (period, gentleman, seaman, pirate) now tuck the shirt: it is put on before the leg garments, its torso
  panels cut off `tuck.below` under their waist, and their waistband (pinned too) pushed over it; it keeps the offset it
  would have untucked, so the cuffs still cover the wrists.
- *A cloth over a cloth skinned as it* (garments.json `over`): an untucked garment's vertices near a garment under it
  (`near` to `reach`) take that garment's skinning (its `k` nearest vertices of the same part: trunk and legs, each arm),
  so a shirt tail over trousers follows the thighs with them (`fit.overUnder`).
- *The collar round the ICT neck* (operator/clothFigure.js `bodyWithNeck`): the collar was fitted to the bare body's
  neck, which the ICT head's neck covers and is up to 1.5 cm wider than (3.6 cm at the throat), so his skin came through
  the collar all round. The fit now uses the body with the ICT neck's skin joined in (the bare neck's triangles inside
  it dropped). And close up the figure's digit-skinned copy (render/figureDetail.js) was not the bare body the fit
  knew, so nothing was refitted there; it is now known by its shared positions.
- *The moiré and the glossy streaks* (operator/clothFigure.js `FABRIC_GLSL`): the strain wrinkles were one wave along the
  squeeze's way d with the phase 2π q·d / L. Where d turns over the garment its gradient is d + q·∇d, q up to a panel's
  metre, so the ridges packed 5-35 times tighter than their spacing on one triangle in ten (the shirt: median 1×, 90th
  percentile 5.7×, max 35×), past the pixel and past their fade (fw / L): the zigzag and chevron bands, and glossy
  streaks where those ridges caught the light. Now they are four waves of fixed ways (0, 45, 90 and 135 degrees), each
  exactly L apart and so faded right, blended by how near the squeeze's way is to each. The fabric's scan was faded by
  its mips only, but a mip's averaged normal still turns the light where its threads are under a pixel: its relief,
  and its light and dark down to a third, now fade by the pixel's footprint against its finest detail (garments.json
  `scans.fine`), with anisotropic filtering (`scans.aniso`). The highlight is widened by how much the bent normal turns
  within a pixel (Kaplanyan and Hoffman's specular anti-aliasing; garments.json `specAA`), and the fine mottle is faded
  too.

Tested in node (test/garmentJoins.test.js); not yet seen in a browser (bench shots rig-garment, rig-kit; human.html).

### The pirate and the sailor's kit (FEAT-361)

The user's browser check of `faces.html?quality=high&head=ict&dist=2.2&outfit=pirate` (2026-12-25; WP-KITFIX): "&pirate
results in sailor being drawn?!", the red scarf flickering inside the shirt and hanging down his front like a tie, a
black bar through his right thigh, the tucked shirt's waist a hard, jagged cut. The causes and what changed:
- *The outfit by its id alone* (people/kit/outfits.js `dressFor`, an outfit's `look`): human.html set
  `{ id: 'pirate' }`, and the pirate's file wears its waistcoat, boots and hat only when the figure's outfit asks for
  them (`if`), so he wore the shirt, the trousers and his sash, which was the neck scarf's template: the seaman's look.
  (`&outfit=seaman` found nothing: that outfit's id is `sailor`.) An outfit's file now has a `look`, the fields it is
  worn with when asked for by its id alone (the pirate: the waistcoat, sea boots, the cocked hat; the villager: the
  waistcoat and a felt hat; the gentleman: the tricorne); `dressFor(id, seed, o)` gives the seed's choices, then the
  look, then `o` (a null field leaves the look's off: a crew's `pirateLook` keeps its own). `outfitEntry` also finds
  an outfit by its folder's name. human.html dresses `&outfit=` by `dressFor`.
- *The neckerchief* (sim/clothPattern.js `scarf`): its wrap lay at the collar's own offset, and the layers' push
  (`layerPush`) goes by the nearest vertex under it, whose plane let the collar's 2.5 cm faces stand out between their
  vertices through the wrap: the two crossed and flickered. Its 50 cm tail hung down his front to the waist. It is now
  a neckerchief knotted at the throat: the wrap round the neck over the collar's foot, two short ends (about 14 cm, not
  simulated), and it is held clear of the faces under it (sim/clothDrape.js `clearOver`: each garment under it by its
  own nearest face, the most of their pushes, a few passes; `garments.json` `clear.gap`: 4 mm), in the drape and again
  in the fit round the body as drawn (`fitDrapes`, the ICT neck in it; the drape keeps `clear`).
- *The sash* (`sash`): the pirate's sash is a band round his waist over the trousers' waistband, knotted at his left
  hip with two ends hanging there; its band's middle put at the waist of what he wears on his legs (a template's
  `atWaist`, sim/clothDrape.js `atWaist`), held 4 mm clear of the shirt and the trousers.
- *The black bar*: the soldier's torch. setOutfit hid it with the rest of his belt, but `holdTorch` put it back on his
  hip every frame (by `hasTorch`), standing 1.5 cm into the pirate's loose trousers at the thigh as he walked. Under any
  outfit but the soldier's his belt's kit stays off (`beltOff`).
- *The waist* (`waistband`; `garments.json` `tuck.hold`, `tuck.ramp`, `tuck.free`, `clear.tucked`): a waistband over the
  tucked shirt (the seaman's, the villager's and the gentleman's files wear one in the breeches' colour, 4.5 cm, at their
  waist, 3 mm clear of the shirt); the shirt's tail is held within 3 mm of its offset from his skin from 4 cm under that
  waist down (a loose shirt hung straight from his shoulder blades had stood 3.7 cm off the small of his back, out over
  the trousers' seat), free above it, so it stands off a little over the band (bloused); and the trousers are held 2 mm
  clear of the shirt's faces they cover.

Tests: test/kitFix.test.js (the four outfits each different, the look and a crew's own fields; the kerchief's short
ends and every garment over the faces under it, in the drape and on the faces page's figure round the ICT neck, posed;
the shirt held in under the trousers and bloused over the band; nothing hung from his hips or thighs in a thigh's
capsule or under the trousers over the walk and the run). Not yet seen in a browser (human.html at dist 2.2, the four
outfits, front and `&yaw=180`).

**Limits:** a woman's shawl (the villager's `shawl`) is the neckerchief's template. (The pirate's bandana, baldric and
earring and the seat's crossing back panels: [WP-PIRATEKIT](#the-pirates-bandana-baldric-and-earring-wp-piratekit).)

### The pirate's waistcoat, sash and hat (WP-KITFIX2)

The lead's browser shots after WP-KITFIX (`human.html?quality=high&head=ict&dist=2.2&outfit=pirate&pitch=-5&hands=rest`,
front and `&yaw=180`, 2026-12-25): the waistcoat like corrugated plastic, the shirt through it in patches front and
back and in a large patch below the sash at his back, holes in the sash, the "cocked hat" a flat black disc like a
sombrero, a dark round knob at his back right hip. The causes and what changed:
- *The corrugated plastic*: the waistcoat template is of silk (bend 0.03, rough 0.35, full sheen), so its strain
  wrinkles (the four fixed-way waves, WP-CLOTHFIX) were ridged 1.3 cm apart at full depth over the whole of it, and
  glossy. The mesh itself has no ripples (2.5 cm a vertex). The pirate's and the villager's waistcoats are
  of wool now (an outfit's `wear` entry `"mat": "wool"`; the gentleman keeps his brocade silk), and a fitted, lined
  garment's ridges are 0.3 as deep and 2.5 times as far apart (`garments.json` `wrinkle.fitted`, by template;
  operator/clothFigure.js clothMaterial): soft folds where it bends.
- *The shirt and the trousers through the waistcoat* (sim/clothDrape.js; `garments.json` `clear`): the
  waistcoat had no gap over what is under it (`clear.gap.waistcoat`: 4 mm now). Then:
  - `clearOver` took each garment under it by its own nearest face only; where the loose trousers' two back panels
    cross at the seat's centre seam that was the one under, and the waistcoat stayed behind the one over it: the large
    patch below the sash. Now every face it lies behind within reach counts (`clear.cross`), and a face's front is the
    side the cloth over it faces (the drape's body normal; in the fit its own faces'), not its vertices' normals,
    which a crumpled fold had turned in.
  - The shirt's sleeve cap and front stood out between the waistcoat's coarser vertices at the armholes. `clearUnder`
    now also pulls what is under the waistcoat, the coat and the sash (`clear.under`, by template) gap behind their
    faces: inside a face, or on an edge it shares, or at its border straight under it (`clear.edge`, a cosine), not
    beside it (a sleeve out through an armhole). Each garment further under goes `clear.layer` (3 mm) deeper, so a
    shirt tucked into breeches stays behind them; a seam's two sides are pulled as the side pulled less (the shirt's
    body pulled in at the armhole and not its sleeve had parted their seam 3.3 cm); the collar is not pulled under the
    waistcoat (`clear.stands`: pulled, it went into the ICT neck), nor the waistband's pinned band (`clear.pinned`: it
    sank into the tucked shirt); and in the fit nothing is pulled closer than `clear.floor` (4 mm) to his body.
  - Posed, the waistcoat's 2.5 cm faces spanned the arm's share from a quarter to nine tenths at the armholes while
    the shirt under them kept the body's own: linear blend skinning bent them 1-1.4 cm off each other as he lowered
    his arms from the bind pose. Now its skin is smoothed along its edges (`clear.smooth`, passes), it is skinned as
    what is under it further out (`clear.over`: near 2 cm, reach 4.5 cm), and what is under it within 1.5 cm of its
    faces takes its skin there, of the same part only (`skinUnder`, `clear.skin`): the two move as one (from further
    off, the shirt so skinned left his body and his skin showed through it). (A finer
    waistcoat grid, 1.6 cm, was tried and dropped: the shirt came through elsewhere instead.)
- *The holes in the sash*: the same, the sash over the waistcoat (its gap, `clearUnder`, `skinUnder`). The neckerchief
  does not hold what is under it this way: its gap and `clearOver` keep it over the collar as before.
- *The gentleman's coat*: holding his waistcoat off his shirt brought it out through his coat (about 20 rays before,
  100-230 then); the coat has its own gap now (`clear.gap.periodCoat`, 4 mm), so the same rules hold the waistcoat
  behind it.
- *The hat*: the outfits' "tricorne" and "cocked" hats were the kit's felt hat (kit/headgear/hat, its brim flat all
  round, 36 cm across). The 📦 library's **kit/headgear/tricorne** is the cocked hat (scripts/bakeWornGear.mjs
  `tricorne`: its round crown, its brim turned up on three sides into walls, a point over his brow and two behind his
  ears, a band; black felt), the kit's headgear `tricorne` (public/library/tables/kit.json); the pirate's, the
  gentleman's and the seaman's `cocked` hats are it; the villager keeps the felt hat. Crowds draw it as before (the
  tri flag).
- *The knob*: nothing on his hips or thighs is drawn in node (the hidden soldier's kit only); the one thing there is the
  soldier's combat knife sheathed on his right thigh, its grip at his back right hip at the sash's height. setOutfit
  hides it (`beltOff`), but setLoadout showed it again by the kit's flag, as holdTorch had the torch; it is kept off
  now in both (and was each frame while sheathed under an outfit: since WP-BLANKBODY where it goes back in, holdKnife,
  [the blank person](#the-blank-person-wp-blankbody)).

Tests: test/kitFix2.test.js (the waistcoats' wool and soft ridges; clearOver through a fold and crossing faces,
clearUnder, skinUnder, smoothSkin; the tricorne's points and walls; on the faces page's pirate posed, rays along the
view from the front and the back, 4 mm apart: the shirt through the waistcoat on about 15 of them at the front (68
before), none at the back, the trousers on none (38 at the front and 247 at the back before), nothing through the sash;
his tricorne's point over his brow; no knife; the villager, the gentleman and the seaman the same way, at most 24 rays a
pair). test/kitFix.test.js's check of the sash over the cloth under it reads, of faces as near as the nearest within 4
mm, the one it lies furthest over (where the trousers' two front panels cross at the fly, the sash 1 cm in front of
both was read 12 mm in the turned-in one under). Not yet seen in a browser.

**Limits:** the layering is sensitive: a millimetre in `clear` moves the counts by tens of rays one way or the other,
and they moved with what was draped before in the same run (the field grid's first samples: fixed by WP-FIT4, below),
so the thresholds keep a margin. Left: the pirate's shirt at the top of his right armhole level with the waistcoat (0-1 mm, about 2.4 cm²: it
may flicker there); the gentleman's waistcoat and shirt through his coat in small patches by his armpits, behind his
hanging arms; the knob is found by reasoning, not
seen (the lead's shot after this shows whether it is gone).

### The layers the same on every run (WP-FIT4)

test/kitFix2.test.js run on its own failed: the gentleman's waistcoat through his coat at the right armpit on 44-51 rays
(the ceiling 24), and it passed only after other figures had been draped in the same process. The causes and what changed:
- *Cold and warm drapes differed* (sim/clothDrape.js `node`): the body's field is sampled lazily into a Float32Array
  grid, and `GRID[o] = v = skinDepth(…)` gave the first call for a cell the double and every later call the float32
  the grid keeps. A drape on a cold grid so parted from the same drape on a warm one by about 1e-8 m at first, and the
  settling (70 steps of position-based constraints) grew that into millimetres: the gentleman's shirt drape cold and
  warm 2.6 µm apart after one garment, the layers at his armholes by tens of rays after the fit and the pose. The value
  is the float32 the first time too; `resetField()` lets a test start from a cold grid.
- *The pose differed run to run*: `play` starts a looping clip at a random time, so his chest and head moved by a few
  mm between runs (the counts by several rays). The test plays the idle from its start (`restart: true`).
- *The layers at the armholes, the same now on every run, were not held*: cold, his shirt came through the waistcoat
  by his left armhole on 50 rays and through the coat's right sleeve in his armpit on 80. Three causes, each in the fit's
  skin:
  - the coat's skin was not smoothed as the waistcoat's (`garments.json` `clear.smooth.periodCoat`: 8 passes now), so
    its armholes' faces spanned the arm's share from a third to four fifths and bent off what lay under them;
  - the trunk's cloth under a sleeve kept the chest's skin while the sleeve over it went in with the arm as he lowered
    it (`clear.trunkUnderSleeve`: it takes the sleeve's skin there, `skinUnder`; a sleeve under the trunk's cloth still
    keeps the arm's);
  - the trunk's cloth was skinned to the forearm where it lay by it (`weightsAt`: the bind pose's forearm is bent
    forward over his belly; the coat's front was a quarter the forearm's and went off with it, posed): the trunk's cloth
    takes the arm's weights by the upper arm only.

*The sleeves broken at the elbow* (WP-HUMANWORDS, FEAT-454; the lead's shots of human.html: the pirate's right sleeve at
the elbow in pale and dark shards, the woman's vest torn beside her bust, where her hanging sleeve's elbow lies): the
garments are fitted in the bind pose, its elbows bent (the held rifle), and each sleeve vertex took the skin nearest it,
the upper arm's or the forearm's, across the crease; as the arm straightened the faces between two such vertices turned
over (23 of 153 faces round the pirate's right elbow turned in towards its bones, 9 in the bind pose). The sleeved
garments' skin is smoothed along their edges as the waistcoat's is (`garments.json` `clear.smooth`: shirt, tshirt,
jacket, coat, smock 12 passes), and the smoothing evens out the arms' share only (`clear.smoothBones`; sim/clothDrape.js
`smoothSkin(E, n, si, sw, passes, only)`): the rest of each vertex's weight keeps its own split of the trunk, so the chest
and spine under a woman's bust, smoothed up from the waistcoat's hem, no longer lag her bust as she moves. Standing, the
pirate's elbows now turn in no more faces than the drape's own folds (7 and 5), the woman's none (test/sleeveElbow.test.js).

Cold and warm alike (the test alone, after test/kitFix.test.js in one process, after other figures): the gentleman's
waistcoat through his coat on 6 rays from the front and 4 from behind, his shirt through either on 0 (cold before: 9, 50
and 80; 44-51 for the waistcoat in the lead's runs); the villager's shirt through his waistcoat on 5, the seaman's
through his scarf on 2, the pirate's nothing. Checked against the drape's sensitivity: with the sleeves' `fall.maxStep`
at 0, 7 or 9 mm, or `clear.skin` at 12 or 18 mm, at most 13 rays a pair (before: up to 107 for a 1 mm change).

Tests: test/kitFix2.test.js (a drape the same on a cold grid and a warm one; the faces page's figures from the idle's
start).

**Limits:** the layering is still a matter of skins agreeing: a garment far off what is under it (over 1.5 cm,
`clear.skin`) is not held by it, and a pose far from the idle (arms raised) is not checked.

### His hair on his clothes, his kit with no garments (WP-FIT5)

FEAT-257's left after WP-FIT3, measured again and fitted (operator/kitFit.js, `src/files/rules/kitFit.json` `hair`,
`ictBones`, `bare`):
- *What "his hair and beard through his collar, 0–1.6 %, to 3.9 cm" was*: test/figureOnePiece.test.js counted every mesh
  with a body part's id as hair, and his ICT head is one: its neck in his body's and his collar, against a surface that
  had no ICT head in it (it read `f.ictHead.mesh`; the ICT head is his mesh `fig.ictMesh`, and the kit's fit,
  ClothRig `kitNow`, had read the same nothing). The example groups' men wear short hair: against their garments, 0.
- *Long hair and a full beard over a collar* (the faces page's figure, the ICT head, the gentleman's, the seaman's and the
  pirate's outfits, as he stands): 4.7–9.6 % of the long hair's cards' vertices and 3.8–9.4 % of the beard's lay more
  than 1 cm inside his shirt, waistcoat or kerchief, to 4 cm: the chains' colliders are the average man's collar and
  torso (hairStyles.json `collide.worn`), not his garments as fitted. `fitHair` (from ClothRig `hairNow`, while he is
  bare under them and at the rungs up to `hair.rung`, near) lays the cards of `hair.kinds` (the long hair's clump and
  cards, the short hair's strands, the beard's cards) on his garments as drawn: each vertex more than `gap` inside a
  garment (over its face: its nearest vertex off its open edges within `reach`, the hair within `tangent` across its
  normal, so hair above a collar's top is not under it) out along its normal, the hair round it within `conform` by the
  push tapering to none (on a grid of `cell`: a strand bends over the collar, its neighbours with it), `passes` times
  (out of the shirt, a strand may lie under the waistcoat), measured at every `stride`-th vertex. The push goes back
  through each vertex's skin to its bind pose; a geometry of its own with its positions pushed, its other attributes the
  hair cache's; the beard's cards (whose positions follow his face each frame) pushed in place, the push added after
  `beardFollow` (operator/hairGroom.js `beardCardsAt`). Put back when his garments come off (`unfitHair`). After: at
  most 0.06 % of the long hair's (to 3.4 cm, a strand at two layers' edges) and 0.01 % of the beard's.
- *The officer's shirt and the rifleman's smock "at the chest"* (12 and 19 vertices of skin through, to 1.2 cm): the
  collar's back over his body's neck cap, which lies 0–7 mm inside his ICT neck, drawn over it: not seen. The measure
  leaves out his body's skin inside his ICT head now: 0 each. The rifleman's and the pikeman's forearms (WP-FIT3's 11 and
  18) were already 0. Left: the pikeman's neck under the collar's back (9, 1.3 cm) and the sniper's elbow (15, 0.6 cm).
- *His kit with no clothes by patterns* (`kitBare`, from operator/rig.js each frame while he is near): the fit ran only in
  his ClothRig, with his bare body under garments; a man in his painted clothes, or bare with nothing over him (rig.js
  `setBare`), kept his pieces where they were placed for the average man. The pikeman's linothorax and the horse
  archer's lorica on their bare bodies: 2.1 and 2.4 % of their vertices inside, to 3.9 cm → 0.
- *His ICT head in the kit's fit*: now a surface (`fig.ictMesh`), but only its vertices skinned to his neck and head
  (`ictBones`): the foot of its neck is skinned as his chest and lies inside it, and a necklace's chain nearest it was
  read as out of him. Of the surfaces, a vertex takes the one it is deepest in (each surface's nearest apart), and a
  piece laid on him (a strap, a coil, the lorica) is laid again from where it lies, up to `passes` times: the knife's
  leg strap 1.6 → 1.1 cm at most, the medic's 1.4 → 0.

Tests: test/hairOnCloth.test.js (the three outfits before and after, fitted again, the beard after his face moves, by
rung, put back), test/figureOnePiece.test.js (the skin under the ICT head left out, the hair against his garments, the kit
on a bare body with no garments).

### The knob was his hand (WP-KITFIX3)

The lead's shots after WP-KITFIX2 (the same page, `&yaw=180` and the front): the dark round knob, 4-5 cm, still at his
right hip past his elbow, and the fingertips of a hand dark from the front. Found in node by listing every visible mesh of
the faces page's pirate posed, with its world box, and rays along the view from behind over his hips: nothing of the kit
is drawn there (the knife was hidden by WP-KITFIX2); the knob is **his right hand** on his hip, the inside of its curl
seen past his side between his arm and the waistcoat (about 3 × 4 cm at x ≈ −0.23 m, y ≈ 1.10 m), drawn near black.
His bare hands (sculpt.js `handsBare`) carry the occlusion of the rifle grip's curl they are sculpted round; the sailor's
own bare hands have it lightened (rig.js `BARE_HAND_AO`, 0.5), but a clothed man wears the bare body's
(clothFigure: `loadAnatAssets`' hands), which kept it raw: down to 0.08 inside the curl, the fingertips 0.74 on average,
their nails (of the skin, id 1) dark. `loadAnatAssets` lightens it the same way now (least 0.54; the fingertips about
0.87). Nothing else hidden or removed.

Tests: test/kitFix2.test.js (the clothed man's hands' occlusion as the bare sailor's; from behind, rays 1.5 cm apart over
a box at each hip hit only his body, his hands and his outfit's cloth, his hand there at 0.5 or lighter; the fingertips'
nails of the skin, their occlusion 0.85 or lighter on average, none under 0.5). Not yet seen in a browser.

### The pirate's bandana, baldric and earring (WP-PIRATEKIT)

FEAT-361's left work (round 440): the pirate's bandana, baldric and earring were not in his look (a crew's pirates wore a
full hood, the kit's waist belt and the kit's two hoops by their own fields), and the trousers' two back panels crossed at
the seat's centre seam. What `human.html?outfit=pirate` wears now (public/library/objects/kit/outfits/pirate/entry.json
`look`: hat `bandana`, `baldric`, `earring`; a crew's `pirateLook` fields over it as before, `hat=tricorne` his cocked
hat):

- **The bandana** (sim/clothPattern.js template `bandana`; garments.json `headCloth`): a head cloth by pattern, two crown
  panels sewn along the middle of his crown and down the back of his head, their hem from above his ears to the knot
  pinned snug on his head, the front hem free at his hairline; the knot and its two tails one panel at the back of his
  head, the knot standing 6 mm out over the cloth (`lift`), the tails hanging apart behind his neck, live (the wind and
  his motion) at the close rung only, drawn with his near cloth only (far off: the painted clothes). Turned with his
  head as the bind pose has it (`yaw` 0.42 rad: the head's frame is turned toward his left there). It is **snug**
  (`headCloth.snug`, sim/clothDrape.js `layerOffsets`): at its own thickness off his skin, not over every layer of his
  trunk (stacked, it had stood 3 cm off his crown). **Fitted to his ICT head** by his seed and build: with a garment on
  his head, the body his garments are fitted to (operator/clothFigure.js `bodyWithNeck`, its `head` kind) has the ICT
  head's whole skin over its neck foot and leaves the bare body's own head out over `neckFit.head.from` (1.6 m), so
  sim/clothDrape.js `fitDrapes` pushes the cloth out of the head he is drawn with, through his build's bone maps.
  **His scalp's hair** is not drawn under it (`headCloth.hidesHair`; ClothRig `hidesHair` while the cloth is drawn,
  operator/rig.js calls operator/kitGear.js `clothHair` after his hair's update: its cards, the clump and the close
  rung's strands off; his brows and beard kept; shown again by the hair's own level of detail once the cloth is off).
- **The baldric** (template `baldric`, leather, layer 4, snug): a 6.4 cm strip over his right shoulder, across his chest
  and his back to his left hip, its front and back sewn over the shoulder (the edge named `shR`: held there as a
  bodice's shoulders are) and at his left side, where a sword's scabbard hangs (operator/kitGear.js `SHEATH_AT.hip`);
  held 4 mm over the shirt, the waistcoat and the sash by their faces (`clear.gap.baldric`). Fitted by build as every
  pattern garment. The outfit's `baldric` condition wears it (it was the kit's waist belt, `acc: belt`).
- **The earring**: the head jewellery library's large gold hoop (FEAT-368, `ear-hoop-large`) at his left lobe. An
  outfit's `gearIf` entry may carry `jewellery` (people/kit/outfits.js `outfitDress` → `jewellery`); operator/rig.js
  `jewelList` wears it with his looks' own: the outfit's piece in its own places, a piece of his of the same kind kept at
  its other points (his studs: the right one), an old kind's object of that kind left off. Drawn at the close rung only
  with the rest of his jewellery, snapped to his own ICT lobe (operator/headJewels.js).
- **The seat** (sim/clothDrape.js `seatSides`; garments.json `seat`): every pair of trousers' back panels had settled
  crossing at the seat's centre seam, the one over the other (the plain trousers by 4-5 cm, the pirate's loose pair, ease
  0.3, by up to 7 cm): the panels are placed round each leg wider than the leg is from his middle. Now, once every garment
  is draped (`drapeCloth`'s last move) and again at the end of the fit to his body (`fitDrapes`), each vertex of the two
  back panels behind him and past the seam's line at its height is put back on it, 1.5 mm on its own side and no nearer
  him than the seam is there (the fold stands at the seam, not in the cleft of his seat); a pair crossing by no more than
  `least` (4 mm) is left as it was.

Tests: test/pirateKit.test.js (the look; the patterns sewn and snug; the bandana draped on his head (none of it in it,
90 % within 12 mm, over his crown, its front at his hairline, the knot behind his head and its tails hanging behind, one
to each side); the baldric from his right shoulder to his left hip over the waistcoat and the sash; no vertex of the back
panels past the seam, the pirate's, the seaman's, the villager's, the gentleman's; on the faces page's pirate the bandana
clear of his ICT head at rest, his hair hidden under it and back once it is off, the hoop in his jewellery list), and
test/kitFix.test.js, test/kitFix2.test.js, test/outfitFiles.test.js updated for the look. Not yet seen in a browser
(human.html?outfit=pirate, front and `&yaw=180`, near and far). Limits:
[known limitations](../known-limitations.md#people).

### The bandana fitted down, his hair and his hoop (WP-PIRATEKIT2)

The lead's shots of WP-PIRATEKIT (round 443: `human.html?quality=high&head=ict&dist=1.2&outfit=pirate`, front and
`&yaw=180`): the bandana only a red rim at his hairline and above his ears with his crown bare, from behind no bandana, no
knot and his hair, no baldric on his back, no gold hoop from either side, the shirt's collar edge jagged at the back of his
neck. What was found and done:

- **The hoop under a hidden parent.** The head's frame (operator/rig.js `headFrame`, where the head jewellery, a dive mask
  and a head camera are put) was itself the boom mic's part (`parts.mic`), hidden whenever he has no radio: every piece on
  it went with it, the pirate's hoop (and every earring of a man without a radio) among them. The mic and its foam are a
  group of their own in the frame now (render/bareFigure.js and render/frigateCrew.js find their meshes inside it).
- **His hair from behind.** operator/kitGear.js `clothHair` left his scalp's shells drawn (only the cards, the clump and the
  close rung's strands went): where the strands were not on, the shells stood through the snug cloth. His face's shells (on
  the ICT head his scalp's: its beard and brows are grown by the head itself) are hidden too, his beard's own kept. And
  operator/clothFigure.js `hidesHair` goes by the mode the bandana is drawn in (baked or live), not by which of its two
  meshes shows that frame: a refit (his ICT head in, a new build) drops the live mesh and the plain one stayed hidden till
  the next step, so his hair came back for a frame.
- **Fitted down onto his head.** sim/clothDrape.js `hugHead` (in `fitDrapes`, after the push out of him; garments.json
  `headCloth.hug`): each vertex of the bandana's crown panels that does not hang live brought in to its own offset and
  `gap` off the skin of the head he is drawn with (his ICT head, `bodyWithNeck`'s head kind), by at most `most`; the knot
  moved whole so its top stands its `lift` over the cloth, its tails then kept out of him. It had been draped on the
  drape's ellipsoid and only pushed out: on the bench's man (the page's one figure, his ICT head the larger default) its
  crown stood up to 3.4 cm off and its knot 4 cm behind his head; now its crown is 3-6 mm off his skin.

In node the drape and the fit covered his crown and the back of his head before as after (every crown vertex of his ICT
head behind the hairline under it, none of it in him), and the baldric lay over the waistcoat, the shirt and the sash on
his chest and back, bind and posed: the bare crown and the back without the bandana or the baldric are not reproduced
there. If the shots still show them: `faceLab.fig.cloth.mode` and `faceLab.fig.cloth.stats()` at that moment (`painted`:
his clothes by patterns not on him; the jagged collar would then be the painted body's).

Tests: test/pirateKit.test.js (human.html's bench man: his crown covered, 90 % of it within 8 mm and none past 15 mm, the
knot within 2 cm of the back of his head; drawn, his scalp's hair hidden; the baldric's faces over his chest and back with
nothing of what is under it over them, bind and posed; the hoop in his drawn jewellery at the close rung, every parent of
it shown, the mic its own group). Not yet seen in a browser.

### The bandana low on his forehead, the baldric on his chest (WP-PIRATEKIT3)

The lead's front shot after WP-PIRATEKIT2 (round 448: `human.html?quality=high&head=ict&dist=1.2&outfit=pirate`; from
behind it was right): (1) from the front only a red band over the top of his crown, his forehead and the front half of his
crown bare skin; (2) the baldric not seen on his chest, only the waistcoat's front. What was found and done:

- **The bandana's cut.** Its two crown panels (sim/clothPattern.js `bandana`) had a front edge from the top of his crown
  slanting back to his temples, so over the middle of his forehead it began 5 cm over his brows (on the ICT head, the
  front hem at 9.6 cm over the eyes' line, his brows at 4.5). The outline is in the rules now (garments.json
  `headCloth.bandana.crown`: `pts`, `edges`, `pin`, `seams`): the panels are sewn down the middle of his forehead too
  (`face`), and the hem runs from the knot over his ear (`hem`) and across his forehead (`brow`), both held snug (pinned);
  fitted to the ICT head its front hem lies about 3 cm over his brows' line in the middle, dropping toward his temples (still over
  1 cm over the ends of his brows). The hug (`hugHead`) moves each vertex on its own, which had parted the seams into cracks: the seams
  are welded again after it (`weldSeams`) and what that drew into him put back out to its offset.
- **The baldric on his chest.** In node it lies over the waistcoat on his chest posed, in the page's guard and with his
  hands at rest (every face of its front over his chest with nothing of the waistcoat, the shirt or the sash over it). The
  page's figure with no `&hands` holds a boxer's guard: from the shot's camera (dist 1.2, framed on his head) his fists
  and forearms are before his chest and cover most of where the baldric crosses it (in node about 37 of the 54 faces of it
  in that frame; with `&hands=rest` none). One real fault was found under it: the soft skin's follow (FEAT-24,
  operator/jiggleShader.js `clothSoftAttrs`) fades out past a garment's own offset, and the snug baldric's offset is its
  own thickness, so over the waistcoat it followed the lumps and the band's press about half as much as the waistcoat
  under it (at his waist 5-10 % against 40-50 %): close up, a lump swinging out or the band's bulge brought the waistcoat
  through it. A garment now follows at least as much as the nearest vertex of the garments fitted under it
  (sim/clothDrape.js `followOver`, in `fitDrapes`; softSkin.json `follow.over`).

Tests: test/pirateKit.test.js (the page's man, his ICT head: the bandana's front hem over the middle of his forehead 1-4
cm over his brows' landmarks, none of it within 8 mm of their line, his forehead over its hem covered; the baldric's
chest faces with none of the waistcoat, the shirt or the sash over them, posed in the guard and at rest, and with the band
pressing its most and every lump swung 5 cm forward; `followOver` alone). The drape on the sculpted head (no ICT head)
stands up to 2.6 cm off his forehead, being cut for the ICT head's: that test's bound is 14 mm for 90 % of it now. Not yet
seen in a browser.

### The collar and the kerchief fitted to any neck (WP-NECKFIT)

WP-PERSONFIX (FEAT-291) found the faces page's collar and kerchief passing or failing by one vertex as the neck's lengths
(`head.neckOwn*`, `head.seamKeep*` in the rig file) moved a millimetre: the collar's count over the ICT neck at 20 against
a bound of more than 20 (test/garmentJoins.test.js), the kerchief 2 vertices within 1.5 mm of the shirt against a limit
of 1 (test/kitFix.test.js), and seed 5 already over it. Measured on the faces page's figure by seed (3, 5, 7, 9, 11) and
build (the average man, the heavy preset, the woman's), what was wrong and what changed (sim/clothDrape.js, the fit to his
body as drawn, `fitDrapes`):
- *The collar 1-2 cm inside the ICT neck on some seeds* (up to 11 of its 33 measured vertices): the body it is fitted to
  (operator/clothFigure.js `bodyWithNeck`) leaves out the faces of the bare body's own neck inside the ICT one, but its
  vertices stayed in the fit's search grid (`bodyIndex`); the nearest to the collar was one of them, on no face, and read
  the collar as outside, unpushed. A vertex on no triangle is not in the grid now.
- *The collar fitted to no neck*: the drape wraps it round the average man's neck and the fit only pushed out what lay in
  his, so it stood 1-3 cm off the ICT neck in places. `ringFit` (garments.json `ring`) measures each of its vertices
  along the level ray from the ring's own axis (its vertices' centre by height) to his skin, and puts it `ring.collar`
  (6 mm) off his skin by the normal there, by its height in its panel (its top all the way, none of the lower half
  sewn to the neckline, `ring.foot`).
- *The collar's front turned down at his throat lies in two layers* whose faces faced both ways, and the kerchief's knot
  over them was read inside the lower one. It is drawn two-sided, so each of a collar's faces is turned to face out from
  the neck (`turnOut`), not one lying near level (`ring.turn`) nor a sliver (`ring.sliver`), whose way a millimetre of
  his pose turns.
- *The kerchief pushed into the collar and the shirt*: `clearOver` took a face's front from the kerchief's own way out,
  which at its edges (turned down over the shoulder, curled under at the throat) lay across the faces under it: it now
  goes by the faces' own normals where that way is within `clear.facing` of across them, and the wrap's way is its way
  out from the neck. The wrap is put at least its gap over the garments under it and his body along the same level rays,
  over a window of heights round each vertex (`ring.window`, `ring.rays`: the collar's two layers below its knot).
- *The kerchief crossed the collar as he stood*: skinned as his body where it was near it and as the drape's neck
  elsewhere, while the collar under it took the ICT throat's head weights. The whole kerchief is skinned as the faces it
  lies over now, within `ring.blend` of the nearest (posed, the two move as one).

Measured after (the tests' own measures): the faces page's collar 0 of 53 vertices in his neck at rest; as he stands, on
the three builds by seeds 3, 5, 7 and 11, at most 2 of 53 (the bound 8 %, 4); the kerchief nowhere within 1.5 mm of the
shirt on those 12 figures, its least 6.9 mm (before: 1 to 3 within it, down to 5 mm inside; on 60 figures, seeds 1-20,
one vertex on one figure, the woman's seed 13); with any of `head.neckOwn`, `neckOwnFade`, `neckOwnFront`,
`seamKeepFront` moved a millimetre either way both tests still pass. The collar's count over the neck is taken over its
faces and the edges between them (garmentJoins' `over`, `open`): the ICT neck is a fine, uneven mesh of 3 mm faces, and
half the collar's vertices were nearest an edge or a corner of one and left out; only the neck's open edges are.

Tests: test/garmentJoins.test.js (the collar round the neck as he stands on the heavy man, the woman and the average man
by seeds 3, 5, 11), test/kitFix.test.js (the seaman's kerchief over the collar and the shirt on the same nine).

**Limits:** a pose far from the idle (his head turned or bowed) is not checked; the collar's front is still the drape's
turned-down one, only its faces turned; a garment's collar other than `neck` panels (a coat's lapels) is not fitted this way.

## What an agent carries and wears

Chosen in the Rig's Agent tab under **Kit** (rig/agentKitPanel.js; [editor: the Agent tab](../editor/rig.md)),
kept where his kit and looks already go, drawn by the one figure and acting through the existing systems: **no parallel
system** ([engine audit](../engine-audit.md)).

### Where it is kept

His kit (ai/loadout.js) has a field `gear` (`KIT_FIELDS.gear`, an object: ai/agentKit.js `normalizeGear` keeps only what
was chosen, no key for none, so an old kit, agent or scene file loads unchanged): the hand, a second weapon, the sheath
and whether drawn, a spear's banner, the shield (kind, stuff, two colours, a design or a picture as a data URL of at most
`MAX_IMAGE`), tools (belt or hand), armour layers and their metal, what is worn over them and its colour, footwear, a wand
or a staff and where, headgear, a mask, accessories, limbs and a crutch.
- The hand weapons are **primaries** of the one loadout (`PRIMARY`: dagger, short sword, two-handed sword, sabre, rapier,
  wakizashi, hand axe, battle axe, war axe, spear with a banner, halberd, goedendag, mace, war hammer, crossbow, besides
  the longsword, katana, gladius, machete, spear, pike, bow and the firearms).
- His looks keep the skin's marks: `marks` (tattoos: up to four, `normalizeMarks`), `jewellery` (with a bracelet and nose,
  brow and lip piercings), `freckles`, `bruises`, `blindEye`; scars on the body (FEAT-462: `bodyScars`, a zone, its
  size and age, sim/bodyScars.js `bodyScarAt`: [scars on the body](body.md#scars-on-the-body-feat-462)); the sculpt mode's
  scars still go into his body's skin layer (`body.layers.skin.scars`, sim/bodyLayers.js).
- So it goes with the agent into the library, a squad's men (`agentToMan`, public/library/models/squad.json `squadMen`), the Groups, the
  scene files and the world's man.

### The older looks as garments and kit (WP-OLDLOOKS)

FEAT-273, round 223. The older clothing looks of an agent were fields of his looks drawn by code of their own: a colour
over the soldier's camouflage (`looks.outfit`, `outfitAmount`: the shader's `uCloth`), chains across his chest
(`looks.chains`: 23 torus links on his chest bone) and a rope coil over his shoulder (`looks.ropes`: one torus). They
are real garments and objects now, and the fields and that code are gone:
- **A clothing colour** → a shirt and trousers by patterns in that colour (`looks.cloth`: the templates `shirt` and
  `trousers`, the library's kit/garments/shirt and trousers), when the colour was asked for at `outfit.min` (0.5) or
  more on a man deployed as a soldier with no clothes by patterns of his own. Below that, on another archetype (a
  knight's tabard keeps its colours) or over clothes of his own it is dropped: his garments say his colours. Every
  example that had one (the civilian, Jonas, Ines, Lena, Ravi, Tom, the medic, the officer, the sniper, the knight;
  their groups and the rescue team's scene) already wore its own garments, the colour only tinting the painted body
  under them, so their figures are unchanged.
- **The chains** → the kit's mail (`kit.gear.armour` `'mail'`, kit/armour/mail: the hauberk in his metal with its
  rings, its coif left off under a helm), added to his own armour layers, or, when he has none of his own, to what his
  outfit wears (people/kit/outfits.js `outfitEntry`: the knight's breastplate, plate arms and legs), since his own
  layers stand in for his outfit's. The knight: mail, breastplate, plate arms, plate legs. It weighs and protects as
  the kit's mail does (ai/agentKit.js `ARMOUR_LAYERS.mail`).
- **The rope** → a rope coil worn as kit (`kit.gear.tools` `{ id: 'rope', at: 'belt' }`, kit/tools/rope: slung across
  his chest, operator/kitGear.js; he carries a coil, `m.ropes`). The rifleman, and the sniper team's.
- **The move** (ai/oldLooks.js `fromOldLooks`; its rules src/files/rules/oldLooks.json): ai/agents.js `normalizeAgent`
  reads every agent through it first, so an old file or a library entry in the browser loads in its new clothes; the
  example agents, groups and scenes were moved by it (and the agents' fixture, test/fixtures/agentPresetsMoved.json).
- **What stays**: the shader's `uCloth` for an outfit's own cloth and a side's colour over the camouflage
  (ai/friendlyFire.js `teamLooks`: `team`, `teamAmount`, no longer `outfit`); the period garment and the forearms'
  tattoos (`looks.garment`, `looks.tattoos`) are still older looks, shown in the Rig with ✕ Take off. The Rig's list of
  what he wears names his tools with their objects (rig/rigReferences.js `wearsOf`); the Open dialog's picture of an
  agent takes his outermost garment's colour (files/libraryFiles.js).
- **Tests**: test/oldLooks.test.js (the move's cases; no example file carrying the old fields; no code reading them; the
  knight's mail over his plate, the rifleman's coil, the objects there); test/rigLooksMoved.test.js, rigOverlay,
  rigAgents, agents, friendlyFire, agentPresetsMoved brought to it; the fit tests (figureOnePiece, kitFix, kitFix2,
  garmentJoins, clothFigure, armouryDress, outfitFiles) as before.

### What it does

ai/loadout.js `applyKit` → ai/agentKit.js `applyGear`; numbers in the tables of ai/agentKit.js.
- **Weight**: `kitMass` lists every piece (`gearItems`): a shield by its kind and stuff (a heater 3.5 kg in wood, a tower
  shield 11, iron-rimmed × 1.25), a gambeson 3.5 kg, mail 10, a breastplate 7, plate arms 4.5, plate legs 6, a great helm
  3, tools and accessories, a second weapon, boots for footwear (barefoot lighter than the uniform's boots); so `mobility`
  and the paces: a knight in full plate over mail with a helm and a shield carries ~40 kg more, runs at < 0.8 × and tires
  > 1.3 × sooner (test/agentKit.test.js).
- **Protection**: each armour layer stops blows by class (`WEAPON_CLASS`: cut, pierce, blunt, arrow, pistol, rifle,
  fragment) at the zones it covers; `gearZones` makes them one armour level of zones (`m.gearArmour`: the chance a blow of
  a kind gets through every layer there, and the damage of one that does), read by sim/wounds.js `armourStops` before the
  loadout's own and by `wound`'s damage. A sword's cut meets the layers that cover its zone (mail on the arms and legs).
  Headgear by `HEADGEAR.stop` (`headPen`); the great helm narrows his view (`m.fovK` 0.45). Mail turns a cut (0.9), not a
  hammer's blow (0.1); a breastplate turns a pistol round half the time, a rifle's hardly.
- **The shield** (`m.shield`; `shieldStrike`): held before his left side. A missile from his front (more on the left) at a
  zone it covers meets it through the one impact model (sim/ballistics.js `resolveImpact`, as the formations' shields
  do): its face (wood, hide, bronze, steel, polycarbonate: class `polymer`) and plies, longer the slanter; a glance,
  stuck, or through with what is left (damage scaled by it). A steel shield stops a pistol round, not a rifle's; a riot
  shield a stone, not a bullet; a hide-faced kite shield an arrow. A blade he sees coming is blocked by its `block`
  chance (his skill), with the shield's sound (audio/blades.js 'shield'). Events `shieldHit` { outcome }, `shieldBlock`.
- **The weapons**: each hand weapon fights as the swords do (ai/soldier.js `swordFight`), its wound by its kind
  (sim/wounds.js `WEAPONS`: an axe chops, a mace's and a hammer's blows get through plate more, a bolt is a harder arrow).
  A crossbow, or a bow when he knows it, looses at range (the formations' one projectile, sim/formations.js `loose`:
  `MISSILES.bolt`); his tree's **throwing a blade** (kendo `throwBlade`) throws a dagger, a hand axe or a spear once from
  4–14 m (`MISSILES.dagger`, `handAxe`, `spear`), then he fights with the weapon in his other hand or his fists; **two
  weapons at once** (`dualWield`) adds to his parries with a second blade.
- **Their numbers are their rig files'** (WP-W, the user's choice): each hand weapon and each shield is a rig on its 📦
  kit object (public/examples/rigs/blades, axes, polearms, maces, bows, firearms, shields .rig.json; driver
  ai/gearRigs.js, `gear: weapon | sidearm | launcher | shield | shieldMaterials`). A weapon's tuning is how he holds it (group,
  hands, dual, throw; a firearm's zero), its munitions what it fires or throws (the rifle's round, the bow's arrow, the
  crossbow's bolt, the sling's stone, the gladius's pilum, a dagger, a shuriken, a hand axe, a spear thrown: v0, mass,
  calibre, a firearm's energy and G1 bc); a shield's tuning its shape, size, kg, cover, block, boss and material; the
  materials' rig their face, plies, kg factor and colour. `HAND_WEAPONS`, `SHIELD_KINDS`, `SHIELD_MATS`, sim/wounds.js
  `BALLISTICS`, ai/formations.js `MISSILES` and `SHIELDS`, sim/bulletFlight.js `ROUNDS` and the shield strike's
  missiles read them (no code table); the Rig's Tuning edits them live (the Object list's Weapons group).
- **The loadout's numbers are theirs too** (WP-LOADOUT, FEAT-200 (a)): a weapon rig's tuning group `loadout.*` holds
  what the loadout carries (ai/loadout.js `PRIMARY`, `SIDEARM`; ai/soldier.js `ARMS`): `kg` (every firearm's empty, with
  its optic: with the magazine in it, its mass in his hands, ai/weapons.js `HANDLING` and ai/recoil.js `GUNS`, one number,
  WP-SIDEARM; every blade, axe, polearm, mace, the bow and the crossbow), `magRounds`, `magKg`, `mags` (the default spares), `sideMags` (the pistol's as a sidearm), `burst` (the
  AI's) and `reload` (× a magazine change: the shotgun, the pistol); one number serves both tables (a magazine's rounds
  are `PRIMARY.mag.rounds` and `ARMS.size` alike). Its group `wound.*` is what it does to a man (sim/wounds.js `WEAPONS`:
  dmg, pen, penHelmet, bleed) under its id, or its `woundKind` (the bow's are the arrow's, the crossbow's the bolt's); the
  hits that are no weapon's (the knife, fists, hail, glass, a sting, a shard, fragments) are
  src/files/rules/woundKinds.json's. The loadout's secondary, the compact 9 mm carbine across his back, is a rig of its own,
  firearms.rig.json `secondary` (`gear: sidearm`: not a hand weapon of the Agent tab; its zero, loadout, wound and its
  round `secondary`, whose flight sim/bulletFlight.js `ROUNDS.secondary` and whose report, ricochets and hits
  sim/wounds.js `BALLISTICS.secondary` read, its wound `WEAPONS.secondary`: not in `GEAR_MUNITIONS`, the hand weapons'
  own, but read with them by `gearMunition` and `firedMunitions`; WP-SIDEARM; an older file's `woundKind: carbine` on it
  is read as `secondary`). Each table is filled from the rigs at start and again when the Rig's Tuning edits one (rig/rigTuning.js
  `onRetune`, as rig/munitions.js `onRemunition`; ai/gearRigs.js `onGearRetune`): the same objects, the next shot, hit
  or load reads the edit. The values are the code's, to the bit (test/rigTuningMoved.test.js, test/loadoutRigs.test.js).
- **Limbs** (`limbEffects`): a paralysed leg × 0.38 his pace (× 0.55 on a crutch), a weak one × 0.85; a dead arm takes his
  climbing and his two-handed grip (a two-handed weapon strikes × 0.6); both legs: he crawls. Applied on `m.paceK` and
  `m.mob`, so every AI that moves him by them follows.
- **Tools** (each a group of public/examples/rigs/tools.rig.json's tuning: label, kg, use, long; live): a lantern or a torch is his light (`m.light`), a rope a coil (`m.ropes`), a crowbar a way through (`m.pry`),
  a pickaxe or a shovel sets `m.dig`, a gas mask worn `m.maskOn`; a wand's or a staff's focus (`m.spellFocus`).

### How it is drawn

operator/kitGear.js; `OperatorFigure.setLoadout` calls `wearKitGear` once per design.
- **From the kit's library objects**: the hand weapons (`weaponModel`, `WEAPON_OBJECTS`: each weapon rig's `object`, a banner spear's `drawnFrom` the spear's, none for those with `drawnBy: figure`: the longsword, katana, bow, pistol and rifle; the crossbow's
  string a piece of its file, drawn through the shot by operator/crossbowRig.js, a banner spear's banner its own object, kit/weapons/banner, its cloth in the gear's colour), the shields (`shieldModel`, `SHIELD_OBJECTS`:
  `kit/shields/<kind>`, the face painted by `shieldTexture` with its design or the chosen picture over its field, scuffs
  and a darker rim; the riot shield clear polycarbonate; the rim iron or rawhide), the armour, headgear, the gas mask, the
  tools and the wands (`toolModel`, `wandModel`) are each their 📦 object's file (public/library/objects/kit/…, drawn by
  render/objectFiles.js with the shared materials; see [worn objects](#worn-objects-at-attach-points)). The longsword,
  katana, gladius, machete and bow are drawn by the figure itself (`OperatorFigure.setSword`), the firearms by
  `setPrimary`.
- Weapons hang in the grip's frame (the left hand the right's mirror: `gripFrame`); the shield before his left side on
  the chest, his left hand on its grip (`kitPose`: the arm's two bones to it); the armour on his bones (breastplate, mail
  hauberk and coif, plate's pauldrons, couters, vambraces, cuisses, poleyns, greaves and sabatons).
- A cloak, a mantle, a surcoat, a tabard and a hood are cut by a pattern (sim/clothPattern.js) and draped over the armour
  (operator/clothFigure.js `drapedPiece`, as the knight's tabard is); since WP-D they are library garments (see
  [worn objects](#worn-objects-at-attach-points)).
- A blade sheathed by choice rides in its scabbard until he fights (the sword clips): kit/weapons/scabbard, made for a
  longsword, its sheath stretched to the blade's length and its chape moved to the end (a katana's and a wakizashi's
  black); a dead arm hangs, a weak one sags, a paralysed leg is held stiff at the knee, the crutch (kit/tools/crutch)
  upright under his hand, its handle in his palm (where the wrist pivot was before WP-HANDS3: sculpt.js `WRc`, `WLc`)
  (`kitPose`, over the clip and undone before the next: `kitUnpose`). `GEAR_OBJECTS` names the
  scabbard, the crutch and the banner.
- What the kit has of its own hides his outfit's (`kitCover`: the knight's helm under a hat, the legionary's scutum when
  he carries another shield, the magician's staff); his hair goes under a helmet, a hood or a balaclava (`kitHair`).
- **Tattoos** (`tattooArt`): each a box in his bind pose at its spot (`SPOT_GEO`: the limb's axis, its radius, the side
  it faces), its picture one slot of an atlas, projected by the operator's own program onto his bare skin only
  (operator/shader.js `TATTOO_ART`: four boxes, one texture; nothing under his clothes). Piercings and a bracelet are
  his looks' jewellery, library objects (`wearJewellery`).

**By the ladder** (render/people.js `RUNG`): the small kit (pouches, a flask, a radio, the belt's buckle, a chalk bag, the
mask's feathers) at the close and near rungs only (`kitLadder`, from `applyLadder`); jewellery and piercings at the close
rung (his looks' jewellery: [worn objects](#worn-objects-at-attach-points)); the helmet, shield, weapon, a mantle or cloak at every rung the figure draws, and in the crowd far off
(render/crowdFigures.js `kitLook`: his shield, a cloak or mantle as the coat's skirts in its colour, a surcoat's colour, a
helm's metal or a hat's brim, a hood, a balaclava's dark head, the metal of mail or plate; his weapon). The kit's pose
(shield grip, a dead arm) is done near the camera only (`fig.detail`); far off only the blade's place.

**No kits: the kitted people are agents** (WP-KITS, FEAT-274). The kit presets (public/examples/kits/) are gone as a
kind: each is an agent of `public/examples/agents/` built from scratch (his own body and head, his clothes as cloth
garments, his loadout and gear; none of the soldier's headset, scarf or sunglasses): the crusader, viking, two-sword
samurai, halberdier, Flemish militiaman, crossbowman, riot officer, miner, wizard, veteran, carnival reveller, shaman,
raider, standard-bearer, climber, ninja. The figures baked with their clothes (📦 creatures/humans guard, pirate, jet
pilot) are agents built the same way (`guard`, `pirate`, `jet-pilot`); their models stay as a reference, their entries
naming the agent (`agent`). An old file that names a kit still loads: src/files/rules/kitAgents.json maps each kit id
to its agent, ai/kitAgents.js `exampleAgent(ref)` finds an example agent by id, name or old kit id.

**The showcase** `armoury` (its scene file; public/library/models/portrait.json `agent`: a sitter as one of the example agents, an old
file's `kit` read as its agent): twelve sitters kitted differently and two squads of kitted agents fighting (crusaders, a halberdier, a standard-bearer against
Vikings, axe-throwing raiders and a Flemish militiaman). In node over 70 s: shields blocked 4 blows, armour stopped 8, 4
parries, both raiders threw their axes, 2 men died; the step's median 2.8 ms.

**API:** ai/agentKit.js `HAND_WEAPONS`, `WEAPON_GROUPS`, `dualOk`, `SHIELD_KINDS`, `SHIELD_MATS`, `DESIGNS`, `TOOLS`,
`ARMOUR_LAYERS`, `ARMOUR_METALS`, `OVER`, `FOOTWEAR`, `WANDS`, `HEADGEAR`, `FACEGEAR`, `ACCESSORIES`, `LIMBS`, `MARK_SPOTS`,
`SPOT_GEO`, `TATTOOS`, `JEWELLERY`, `normalizeGear`, `normalizeMarks`, `gearItems`, `gearZones`, `headPen`, `limbEffects`,
`applyGear`, `shieldStrike`, `scarAt`; ai/gearRigs.js `HAND_WEAPONS_RIGS`, `SHIELD_RIGS`, `SHIELD_MAT_RIGS`, `GEAR_MUNITIONS`, `gearMunition`, `munitionE`, `SIDEARM_RIGS`, `SIDEARM_MUNITIONS`, `GEAR_WOUNDS`, `GEAR_LOADOUTS`, `gearRef`, `gearLoadout`, `onGearRetune`; rig/rigTuning.js `onRetune`; ai/kitAgents.js `KIT_AGENTS`, `exampleAgent`, `AGENT_EXAMPLE_IDS`; people/kit/outfits.js `outfitDress`, `withOutfitGear`, `creatureOutfits`; operator/kitGear.js `wearKitGear`, `removeKitGear`, `kitPose`,
`kitUnpose`, `kitLadder`, `kitCover`, `kitHair`, `tattooArt`, `tattooBox`, `weaponModel`, `shieldModel`, `shieldTexture`,
`toolModel`, `wandModel`, `gripFrame`; render/crowdFigures.js `kitLook`.
**Files:** `src/ai/agentKit.js` (choices, tables, effects), `src/ai/loadout.js` (`gear` in the kit, `applyKit`),
`src/operator/kitGear.js` (drawing, pose, ladder), `src/rig/agentKitPanel.js` (the Kit panel), `src/sim/wounds.js`
(armour, `headPen`, `WEAPONS`), `src/ai/gearRigs.js` and the rig files above (the numbers), `src/files/rules/woundKinds.json` (the wounds no weapon's). **Tests:** test/agentKit.test.js, test/gearRigs.test.js, test/loadoutRigs.test.js.

**Limits:**
- The hand weapons fight with the sword's two clips (a cut, a thrust: an axe and a mace swing as a sword does; a halberd
  and a pike are thrust as a spear); a thrown blade is the arrow's projectile (it does not tumble, it is gone after); the
  crossbow is held as a sword and loosed from the aim clip.
- The shield is the chest's (it does not swing out to meet a blow; its block is a chance), and the left hand reaches for
  its grip over whatever the clip does with it; what the right hand holds is kept clear of it ([below](#weapons-held-clear-and-by-their-grips)).
- Barefoot and sandals do not take off a sculpted soldier's boots (the pattern clothes' bare feet do).
- Tattoos project flat (a large one round a thin limb stretches at its sides) and the spots are the average man's (a heavy
  build's skin stands a little off them); the scars' slots are four (shared with bruises).
- A dead arm hangs by its bones only (no ragdoll); nothing digs with a pickaxe or shovel (`m.dig` is only a hook).

History: [PLAN3 phase EV](../../plans/history/plan3-eo-ez.md#phase-ev--what-an-agent-carries-and-wears-the-agent-tabs-kit),
[PLAN3 phase HN](../../plans/history/plan3-hg-ho.md#phase-hn--the-kit-and-the-code-made-objects-from-their-files-kitfiles)

### Weapons held: clear and by their grips

Over the kit's pose, each frame near the camera (`fig.detail`), operator/heldItems.js puts what he holds where a man
holds it ([FEAT-271](../../plans/PLAN.md#feat-271), WP-ARMS):

- **Never through his shield or his body** (`clearHeld`): the shield's board is taken from its own vertices (a grid of
  its outline and thickness, a dished or curved board as it is), his body is the human rig file's ragdoll capsules
  (public/examples/rigs/human.rig.json `ragdoll.parts`). A point of the weapon in the board, past it on a line through
  it, or in his legs or head, is turned out: the arm at the wrist (within its limit), else at the shoulder, about the way
  the points in the way push it, the least turn that clears it. With a shield on his left arm the weapon hand is held off
  to his right of the clip's two-handed place, its point leaning out (`SHIELD_SIDE`): beside the shield, not across it.
  A second hand weapon with a shield hangs on his belt (kitGear.js `OFF_BELT`). Over every armed clip of the armoury's
  people and the groups with shields, the worst point through: 24.5 cm before, 1.6 cm after (test/heldClear.test.js).
- **A long shaft by its rig file's grips** (`gripShafts`; public/examples/rigs/polearms.rig.json, tuning group `grip`,
  for the spear, banner spear, pike, halberd, goedendag and the staff): `grip.main` where the main hand closes,
  `grip.off` where the other hand closes fighting, `grip.across` the shaft across the fist (not along the forearm as a
  knife's grip), `grip.stand*` upright at his side standing (`standOff`: the other hand on it too, the staff),
  `grip.march*` pitched forward under the forearm on the march, `grip.fightX` the shaft moved out to the main hand's side
  fighting (the hands spread along it, slid until both reach). Crouched, the carry heights drop with his shoulder.
- **The wrists within a man's limits**: `ragdoll.wrists` in human.rig.json (swing 1.2 rad, twist 1.75 rad); a twist over
  is taken by the forearm (the hand stays on its grip), a bend over brought back. A firearm's left hand under the
  fore-end aiming was bent 1.4–2.0 rad by its clip: `easeWrists` moves the elbow round to where the forearm runs as the
  hand points. test/heldGrips.test.js: hands within 1.5 cm of their grip points through the clips, the wrists within
  their limits, the stock 11.4 cm from the shoulder's joint aiming.
- **The fingers wrapped to each grip** ([WP-ARMS2](../../plans/PLAN.md#feat-271)): each held thing's rig has a top-level
  `grip: { radius, fore? }` (m: a dagger 0.012, a sabre 0.014, a mace 0.016, a goedendag 0.02, a kite shield's strap
  0.012, a pistol 0.015, the crutch 0.014 …); `gripOf(kind)` finds it by the rig's id or its 📦 object, `heldGripRadius`
  for what each hand holds now (the left hand on a gun its `fore`: `gunGrip`), and operator/figureDetail.js
  `handPoseOf` gives the hand `grip:<radius>`: rig/rigDetail.js curls each finger round that radius within its joints'
  limits. The firearms' grip points, carry and aim are the firearms rig file's `hold.*` too
  ([Combat › how each weapon is held](combat-and-weapons.md#how-each-weapon-is-held)).
- **A swing meeting another man's shield stops at it** (`stopAtShields`, `SHIELD_STOP`, in fight mode): a blade, axe or
  mace point that goes into the face of a shield borne by another man within `reach` (3 m) is turned back about the
  striker's shoulder, else elbow, else wrist, until it rests on the face (`squeeze`: 2 cm at most into it). The hit is
  registered once per stroke (`keep` s): on the bearer (`fig.shieldHits`, a load on his left hand against the face,
  the striker's hand the reaction: `fig.loads`, read by figureDetail's `forcesNow`), and through the sim's combat path
  as an `impact` event (audio/blades.js `bladeHit`, target 'shield', kind 'block') and a `shieldBlock` event. His own
  shield still turns his weapon aside (above). The duel's worst point into the shield: 85.6 cm before, ≤ 2.5 cm after
  (test/arms2.test.js).
- **The veteran's crutch and pistol in two hands**: a crutch goes in the left hand when he holds a primary in the right and
  his left arm is not dead (operator/kitGear.js); the veteran's left arm is weak, not paralysed (his agent file). The
  crutch is a tools rig (`tools#crutch`, its grip 0.014).

**API:** operator/heldItems.js `clearHeld`, `easeWrists`, `gripShafts`, `gripSpec`, `gripMode`, `shaftGrip`,
`heldPoints`, `shieldShape`, `shieldDepth`, `bodyCapsules`, `wristSwing`, `clampWrist`, `WRISTS`,
`HELD_CLEAR`, `SHIELD_SIDE`, `gripOf`, `gunGrip`, `heldGripRadius`, `stopAtShields`, `SHIELD_STOP`.
**Tests:** test/heldClear.test.js, test/heldGrips.test.js, test/arms2.test.js.

**Limits:** a striker's blow on a shield stops at its face, but the bearer's arm does not give with it (the load is drawn,
not a pose); the rifle and carbine keep their sculpted grip, not wrapped by radius; `heldPoints` samples a 5 mm grid
(the clearing costs about twice the 1 cm grid's).

## Worn objects at attach points

What he wears on his head and face, his small things and most of his kit are **📦 library objects, one copy**: an edit in
Objects is what every figure wears (a new revision of the entry: the wearers dressed again, `onWornReady`).

- **Attach points** (public/examples/rigs/human.rig.json `rigs.human.attach`; rig/attachPoints.js): head, eyes, face,
  ears, neck, chest, back, belt, hips, wristL/R, handL/R, fingerL/R, thighL/R, footL/R, each `{ label, bone, at [m],
  rot [°] }`, the bone one of operator/rig.js `BONES` or `headFrame` (the sculpted head's frame: x his left, y up, z
  forward, scaled with his head: a woman's, a child's). Edited in the Rig's Skeleton & IK
  ([editor](../editor/rig-files.md)).
- **Kit items as objects** (ai/agentKit.js `KIT_OBJECTS`):
  - head: `hat` → kit/headgear/hat, `cap` → kit/headgear/cap, `nasal` → kit/headgear/nasal-helm, `greatHelm` →
    kit/headgear/great-helm (at `head`);
  - face: `glasses` → kit/headgear/glasses (clear), `sunglasses` → kit/headgear/sunglasses, `reading` →
    kit/headgear/reading-glasses (at `eyes`, small);
  - mask: `gasMask` → kit/headgear/gas-mask (at `face`; the soldier's `setMask` by `pointObject`); the face's
    `balaclava` → kit/headgear/balaclava, `carnival` → kit/headgear/carnival-mask (its gilt feathers small),
    `ritual` → kit/headgear/ritual-mask (fitted on the head's frame, `at: 'body'`; a mask's face painted by the kit on
    the file's uv, `maskTexture`: the carnival's in his kit's colour);
  - footwear (`feet`, fitted on his legs): `riding` → kit/garments/riding-boots (a shaft on each shin), `climbing` →
    kit/garments/climbing-shoes, `sandals` → kit/garments/sandals (its straps small);
  - armour (`at: 'body'`): kit/armour/gambeson, mail, lamellar, breastplate, plate-arms, plate-legs;
  - accessories: `belt` → kit/garments/belt, `harness` → kit/tools/harness, `chalkBag` → kit/tools/chalk-bag (at
    `body`); `watch` → kit/jewellery/watch (`wristL`), `ringL`, `ringR` → kit/jewellery/ring (`fingerL/R`), `necklace` →
    kit/jewellery/necklace (`neck`), `earrings` → kit/jewellery/earrings (`ears`) (small);
  - shields: `SHIELD_OBJECTS` (kit/shields/*: the face painted with his device, the rim his metal);
  - his looks' jewellery (`jewel`: looks.jewellery, not the kit): `necklace`, `earrings`, `ring` and `ringR` the kit's own
    objects at its points (one copy), `chain` → kit/jewellery/chain, `studs` → kit/jewellery/studs, `bracelet` →
    kit/jewellery/bracelet, `nose`, `brow`, `lip` → kit/jewellery/nose-ring, brow-bar, lip-ring (fitted); drawn by
    operator/kitGear.js `wearJewellery` (`OperatorFigure.setJewellery`; `jewelParts`, which rig.js `jewelMeshes` returns)
    on his bones, their metal parts in his looks' metal (gold, silver), the ring's stone its own; at the close rung only,
    put on again when an object of it comes in or is edited.
  - Each object's file is its source (`public/library/objects/kit/<id>/`: entry.json, with its name, category, tags
    and notes, object.glb and its levels); no code lists them: the library's index.json does, objects/examples.js
    reads it, the 📦 Objects picker orders them by folder heading then name; `scripts/codeObjects.mjs --check` checks the files.
- **Fitted objects** (`at: 'body'`): each piece named `"<label> @<bone>"` in bind space (`@headFrame`: the head's frame),
  `" (small)"` at the close rungs only (kitGear.js `wornPiece`); the kit's look applied at wear time (`armourDress`: mail
  rings, quilt, lamellae, plates of his metal; the coif off under a helm). Blackened lamellar (the samurai's): the
  lacquer's tones painted in the plates and the red lacing on them, the material white (WP-DESIGNTHUMBS4: the map times
  the near black lacquer was one black slab on his chest).
  WP-PICFIX: the tones were still near black (one dark slab with a thin lacing line); the look is now in the kit table
  (`public/library/tables/kit.json` `lamellarLook`: tones, lacing band and cords), and an outfit's gear may give
  `lacquer` and `lacing` (`normalizeGear`; `$key` from the outfit's colours, `outfitDress`): the samurai's red lacquer
  and gold lacing as his crowd figure has them; iron lamellar the same braid on steel.
- **Any object** worn at any point: `gear.worn` [{ object, at, name, offset, rot, scale }] (`normalizeWorn`, at most
  `MAX_WORN` 8).
- **Drawn** (operator/kitGear.js `wearObject`, operator/wornObjects.js `wornParts`): the object's meshes (the library's
  version, an edit in Objects included; else its file in the project's library, read as it is; the level asked:
  `wornFarLevel` its coarsest non-billboard one for far off) put on the point's bone (`pointMatrix`), merged by material
  with the rest of his kit and skinned into **one SkinnedMesh per material** (`skinMerge`). The merged buffers are shared
  by every figure dressed alike (keyed by the kit, his head's frame, the objects' revisions and the points: `SHARED`), so
  a squad in the same kit uploads them once. Glasses' lenses take the traces (`traceGlass`: `fig.glasses`, the hard layer
  on the lens).
- **The soldier's sunglasses**: his sculpted head has eyes of its own (operator/sculpt.js); the head marked `soldierFace`
  wears kit/headgear/sunglasses as an object by default (`DEFAULT_FACE`, `wearDefaultFace`, `fig.faceWorn`) unless his kit
  says a face (`Face` *None* bare-faced, or other glasses), a gas mask or a helm that hides the face.
- **By the ladder**: small worn things (glasses, a watch, rings, a necklace, earrings, the default sunglasses) at the close
  and near rungs only (`kitLadder`, `K.small`); a hat or a helm at every rung (its far level beyond the near).
- **Weight and protection from the parts** (ai/agentKit.js `objectStats`, operator/wornObjects.js `wornStats`): the
  object's mass from its parts' material and volume (objects/modelLibrary.js `solidMass`) or the entry's `kg`; a head
  object with metal armour parts stops by its stuff (`STUFF_STOP`: `m.headStop`, read by sim/wounds.js `headPen`), glasses
  shield his eyes (`m.eyesShielded`); the tables (`HEADGEAR`, `ACCESSORIES`) are the defaults when the object says
  nothing.
- **The kit's cloth and the hood** are library garments too: the cloak, mantle, surcoat and tabard
  (kit/garments/cloak, mantle, surcoat, tabard) and the hood (kit/headgear/hood), each its pattern draped on the bind
  pose and baked by `scripts/bakeWornGear.mjs`, then worn through the garment fit
  ([Garments of other figures](#garments-of-other-figures)) over his armour in his kit's colour, their loose cloth live
  close up. Over a breastplate each is its own garment draped over the plate (kit/garments/*-over-plate).
- **The military helmet and the pack** (kit/headgear/military-helmet, kit/tools/backpack: operator/wornGear.js) are
  library objects holding his sculpt at the four spacings the figures are sculpted at (object.glb and lod1–3), a region
  per material of his shader so he draws them with his own shader; what hangs on the pack (the radio's antenna, the rope
  coil, the bedroll, the manpack) are its pieces.
- **Baked from the code that drew them** (`scripts/bakeWornGear.mjs`: the cloth and hood, the helmet and pack (WP-D); the
  balaclava, masks, footwear, scabbard, crutch, banner, the crossbow's string and the looks' small jewellery (WP-F198),
  each mesh in its piece with the render/materials.js look it was drawn with, objects/bakedObjects.js): nothing a figure
  wears is built in code; kitGear.js makes no geometry. The shapes are the code's to 0.2 mm (test/wornGearRest.test.js
  against test/wornGearRestGolden.json, recorded from that code before it was deleted).

**Cost** (a count in node of a figure's kit meshes by rung, and Chrome at medium): a soldier with no gear +2 draw calls at
the close and near rungs (the sunglasses' frame and lens), none farther. A figure in a hat, glasses, a watch, a ring, a
necklace and earrings: 11 draws near (each object's materials), 2 beyond the near rung (the hat's level); four figures
dressed alike share their buffers (11 geometries for four); dressing one more 5.6 ms (the first of a kind 39 ms, the
objects built once). windowEntry (the squad) in Chrome: GPU 16.8 ms, CPU 17.9 ms, up to 480 draw calls; near the squad 376
calls, GPU 55.8 ms. faceGallery (portraits to the far crowd): GPU 288 ms in headless Chrome (its frame is the hair's and
faces'), up to 214 calls.

**API:** rig/attachPoints.js `ATTACH_BONES`, `ATTACH_KEYS`, `attachPoints`, `setAttachPoint`, `nearestPoint`,
`normalizeAttachPoints`; ai/agentKit.js `KIT_OBJECTS`, `kitObject`, `normalizeWorn`, `objectStats`, `OBJECT_INFO`,
`DEFAULT_FACE`; operator/kitGear.js `kitAttachPoints`, `useAttachPoints`, `pointMatrix`, `wearDefaultFace`, `wornPiece`,
`pointObject`, `SHIELD_OBJECTS`, `GEAR_OBJECTS`, `jewelParts`, `wearJewellery`; operator/wornObjects.js `wornParts`, `wornFarLevel`, `wornStats`, `onWornReady`,
`setWornLoader`.
**Files:** `src/rig/attachPoints.js`, `src/operator/wornObjects.js`, `src/operator/kitGear.js`, `public/library/objects/kit/`
(the kit objects, listed by `public/library/objects/index.json`), `public/examples/rigs/human.rig.json`.
**Tests:** test/wornGear.test.js, test/kitWornObjects.test.js (bounds against test/kitWornGolden.json),
test/wornGearRest.test.js (the balaclava, masks, footwear, scabbard, crutch, banner, string and jewellery against
test/wornGearRestGolden.json).

**Limits:**
- The looks' necklace, earrings and rings are the kit's objects (a pendant and a ring's stone the code's had not), a
  centimetre at most from where the code put them; the ritual mask's wood shows plain where no canvas paints it (node).
- A spear's banner is **live cloth** (FEAT-243, operator/bannerCloth.js): a net of the one line simulation
  (sim/lines.js `makeCloth`, `stepNet`) laid over the banner's sheet as its file has it, its hoist (the edge by the
  pole) pinned down the pole as the man carries it; it hangs limp in still air, flies out in the wind where he stands
  (his `windLocal`, else the view's) and swings as he runs and turns; laid again after a jump (a cut). The file's own
  mesh (its swallowtail) is kept, each vertex moved bilinear in the net's points (its own copy of the geometry).
  Stepped by the figure each frame he holds it (operator/rig.js `bannerStep`). Its numbers in polearms.rig.json
  (`banner.*`: the cloth, the net's spacing, damping, steps, the wind's and the gusts' share, the little wave it is
  laid with, the jump that lays it again). Not torn or burnt yet (the world's hanging cloth is). (The crossbow's string
  is drawn through the shot: [the crossbow's string](combat-and-weapons.md#the-crossbows-string), WP-XBOW.)
- The outfits' hard pieces not made yet (each outfit's `wants`: a crown, a kabuto, a galea, a headband, a jester's cap
  with bells, a quiver) are left off; the drill's scutum, aspis and sarissa are still made in code
  (operator/rig.js `makeDrillProps`).
- A worn object is placed rigid on one bone (a necklace does not drape).
- The cap and the nasal helm draw their object's own colours (not tinted by the over-garment's colour or the armour
  metal).

History: [PLAN3 phase GU](../../plans/history/plan3-gr-hb.md#phase-gu--worn-gear-as-the-librarys-objects-worngear),
[PLAN3 phase HN](../../plans/history/plan3-hg-ho.md#phase-hn--the-kit-and-the-code-made-objects-from-their-files-kitfiles)

### Jewellery as a library (FEAT-368)

Earrings, ear, nose, brow and lip piercings, and (the user's addition) rings on any finger, necklaces, bracelets and
upper-arm bands, as a library of worn objects like the garments: many models a kind, each a 📦 library object
`kit/jewellery/<id>` made by a script from numbers in a file (no hand-made material: the material library's gold,
silver, steel, brass and bronze; its ceramic and glass in a colour for the stones, as it has no gems). The kit's single
objects (`necklace`, `chain`, `bracelet`, `ring`, `ringR`, `earrings`, `studs`, `nose`, `brow`, `lip`) stay by their old
ids, each in its kind's list beside the new models; the watch stays a kit accessory.

| kind | models (library ids `kit/jewellery/…`) | where |
| --- | --- | --- |
| earrings | `ear-stud-ball`, `ear-stud-gem`, `ear-stud-pearl`, `ear-hoop-small`, `ear-hoop-large`, `ear-drop`, `ear-dangle`, `ear-cuff` (and the kit's `earrings`, `studs`) | both lobes (the cuff: the ears' back rims) |
| ear | `helix-ring`, `industrial-bar` | his left ear's upper rim, its top |
| nose | `nose-stud`, `nose-hoop`, `septum-ring` (and `nose`) | his left nostril's wing, the septum |
| brow | `brow-barbell`, `brow-ring` (and `brow`) | his left brow's outer end |
| lip | `lip-hoop`, `lip-stud` (and `lip`) | the lower lip's left side, under its middle (a labret) |
| finger | `ring-band`, `ring-signet`, `ring-stone`, `ring-stack`, `ring-thumb` (and `ring`, `ringR`) | any finger's first or second segment, either hand (`<digit><L\|R><1\|2>`: `ringL1`, `indexR2`, `thumbR1`, …) |
| neck | `neck-chain`, `neck-pendant`, `neck-choker`, `neck-beads`, `neck-torc` (and `necklace`, `chain`) | round the neck's base (the choker: the throat) |
| wrist | `wrist-chain`, `wrist-bangle`, `wrist-bangles`, `wrist-cuff`, `wrist-beads` (and `bracelet`) | either wrist (`wristL`, `wristR`) |
| arm | `arm-band`, `arm-coil` | either upper arm (`upperArmL`, `upperArmR`) |
| haircrown, hairband, hairclip, hairtie | `hair-tiara`, `hair-diadem`; `hairband-plain`, `hairband-tortoise`, `hairband-velvet`; `hair-clip-barrette`, `hair-clip-pearl`, `hair-pins`; `hair-scrunchie`, `hair-tie-elastic` | in the hair (FEAT-459): on the crown, at the hair's points (`clipSideL/R`, `clipBack`, `pinTempleL/R`), round the tied hair: [hair accessories](hair-and-faces.md#hair-accessories-a-tiara-a-hairband-clips-a-hair-tie-feat-459) |

- **The numbers** (src/files/rules/headJewellery.json): the **points** on the head (head-local: the head's frame, the
  figure's `headFrame`), each a place on the ICT head's skin and one on the sculpted head, the way it stands out and its
  up (a mirrored point: `<name>L` and `<name>R`); the **bodyPoints** (the neck's two on the chest's and the neck's bones,
  a wrist and an upper arm a share along the limb's bone, a finger's segments from the human rig file's digit joints,
  and the finger's radius the rings are baked at); the **models**, each its kind, name, points, metal, kg and pieces in
  its point's frame (ball, ring, bar, gem, disc, chain, a loop of links, beads); the **legacy** (the kit's old ids, each
  its kind and points); the **kinds**' lists (a body kind also its points to choose from); the **crowd**'s weights.
- **The objects**: `node scripts/bakeHeadJewellery.mjs [id …]` bakes each model (sim/headJewellery.js `jewelPieces`: a
  region a part, Metal or the stone; a chain's links and a necklace's beads drawn coarse) into its entry.json and
  object.glb and the library's index (tagged `worn:head` or `worn:body`, `jewel:<kind>`). A new model is a few lines in
  the rules and a run of the script; its picture comes from the thumbnailer (`node scripts/objectThumbs.mjs --only
  kit/jewellery/<id>`).
- **On a figure** (operator/headJewels.js, through operator/kitGear.js `jewelParts` and `wearJewellery`):
  - *the head*: each model at each of its points on his head's frame; on the ICT head the point snapped to his own
    head's nearest skin vertex at rest (`snapPoint`: another face's lobe or nose), and following that vertex as his face
    moves (`followHeadJewels`, after the head's shapes are mixed: a lip ring with the lip); before his own ICT head is built
    (its files not read yet) at the point's place on the old sculpted head's frame (WP-NOSCULPTHEAD: that head is never drawn). Again when his head's shape changes (operator/rig.js `jewelHead`).
  - *the body* (`bodyPointFrame`): a necklace on the chest's bone, a bracelet on the forearm's by the hand, a band on the
    upper arm's, each along its limb; a ring at its finger segment's middle, sized to the finger, on the hand's bone, and
    at the close rung moved onto that finger's own joint bone (operator/figureDetail.js's digits) so it bends with the
    finger (`followFingerJewels`, after the detail's step; back on the hand when the digits go).
  - Its metal: the entry's own (`id:metal`), else his looks' `metal` (gold, silver, steel, brass, bronze), else the
    model's. Drawn at the close rung with the rest of his jewellery, no shadow. Over or under his clothes: see
    [Worn over the clothes or under them](#worn-over-the-clothes-or-under-them-wp-jewel3).
- **His list** (`looks.jewellery`): the models by id beside the old kinds; an entry `id`, `id@point` (at another of its
  kind's points: `ring-signet@indexR1`, `wrist-cuff@wristR`) or `id:metal`; one model a kind's place (its kind and
  points: the last given wins; sim/headJewellery.js `normalizeJewellery`, `withJewel(list, kind, id, point)`,
  ai/agents.js `normalizeAgent`).
- **A crowd**: sim/personLooks.js gives a pierced figure one model of its piercing kind (earrings, studs, nose, brow,
  lip: the rules' `crowd` weights), and each body kind by its chance for his sex (src/files/rules/personLooks.json
  `marks.jewellery`: rings, necklaces, bracelets, arm bands; a ring or bracelet at one of its `at` points), each from a
  stream of its own (the rest of his looks as they were).

**Use:** the Rig's 😀 Face tab, 🎬 Face test, **💍 Head jewellery** (a model of each kind or none; for rings, bracelets
and arm bands a *where* list first: the finger's segment, the side; the metal) and the Agent tab's **💍 Jewellery and
accessories** (the same pickers under the old kinds; rig/headJewelPanel.js `jewelPickers`). human.html: the **💍
Jewellery…** list (a model on every figure at its own place, in place of its kind's; None takes them all off), or the
query `jewels=ear-drop,nose-stud,neck-pendant,ring-signet@indexR1&metal=silver`. The assistant: `setAgentLooks { looks:
{ jewellery: ['ear-hoop-large', 'nose-stud:gold', 'ring-band@ringL1', 'wrist-cuff@wristR'], metal: 'silver' } }`
(listLooks `jewellery` lists the models by kind and the body kinds' points).

**Files:** `src/files/rules/headJewellery.json`, `src/sim/headJewellery.js`, `src/operator/headJewels.js`,
`src/operator/kitGear.js`, `src/operator/rig.js`, `scripts/bakeHeadJewellery.mjs`, `src/rig/headJewelPanel.js`,
`src/rig/agentKitPanel.js`, `src/rig/faceTest.js`, `src/sim/personLooks.js`, `src/files/rules/personLooks.json`,
`human.html`.
**Tests:** test/headJewellery.test.js, test/jewelsUnder.test.js, test/jewel3.test.js.

#### Several rings at once (WP-JEWEL3)

The user's answer 339: one model a kind's *place*, and a ring's place is its finger's segment, so a person wears a
different ring on each finger and several on one hand: `['ring-band@indexL1', 'ring-signet@middleL1', 'ring-stone@ringL1',
'ring-thumb@thumbR1']` (the model's own place may be left out: `ring-stone` is at `ringL1`). Each is drawn on its own
finger's bone. A second ring given for the same segment takes the first one's place; the second segment (`indexL2`) is
another place. The pickers (rig/headJewelPanel.js, in the face lab and the Agent tab) list the rings worn under the
Rings select, each with its finger: a click picks its finger in the *where* list, ✕ takes it off; the *where* list opens on
the first finger with a ring. The assistant's listLooks says the same (one entry a finger).

#### Worn over the clothes or under them (WP-JEWEL3)

The user's answer 341: "a necklace is mostly worn over it, so how do you differentiate?" Each necklace, bracelet and arm
band is worn **over** his clothes or **under** them (tucked), as its entry says (`neck-pendant~under`,
`wrist-cuff@wristR:silver~over`, `chain~under` for the kit's old chain), else its kind's way (src/files/rules/
headJewellery.json `layers.kinds`):

| kind | its way | so |
| --- | --- | --- |
| neck (necklaces, pendants, chains, the choker) | over | on the shirt's surface at the chest and the collar, never hidden by it |
| wrist (bracelets) | under | hidden in a long sleeve; a short or rolled sleeve (its cover ending before the wrist) shows it; `~over` lays it on the sleeve |
| arm (upper-arm bands) | under | as a bracelet |
| finger (rings) | none | always shown, hidden in gloves |
| the head's pieces | none | hidden under a helmet or hood (the ears') and a mask (the face's) |

- **Under** (operator/kitGear.js `jewelsUnder`): hidden where his garments by patterns cover his skin (sim/clothDrape.js
  `coverOfDrapes`, the rules' `bodyPoints.under`), as before.
- **Over**: never hidden by his garments; laid on their outer surface (operator/headJewels.js `overLift`). His garments'
  drapes (their still vertices in his bind pose; not a sheer cloth, not one a blade cut) are sampled round the piece's axis
  (the neck's up, a limb's length) at `bins` bearings, within `band` of the piece's span along it at that bearing
  (where the cloth's surface crosses it: a shoulder sloping away below a necklace is not in its way) and no farther than
  `reach` out from it; each such vertex's outer face is the drape's middle plus
  half its cloth's thickness (the garment's own, else sim/clothPattern.js `CLOTH_MATERIALS`) and `clear` more. The piece
  (sim/headJewellery.js `jewelProfile`: its radius at each bearing) is widened about its axis by the most any bearing
  needs and, for a necklace, moved forward or back (up to `move.across`) and up (`move.along`), in `step`s, where that
  moves it least (it lies on the chest in front and the collar behind, and rises onto the cloth over the shoulders rather
  than spreading): `liftOver` → `{ s, d, h }`. A library model is widened across its own frame
  (its chain's links a little flatter, not thicker); the kit's old objects all round about the point. Needing more than
  `max` (a coat buttoned up over a choker) hides it. Worked out again only when his cover or drapes change.
- **His list**: `jewelEntry` reads the layer (only where given, for a kind that has one: an old save's entries read as they
  did and are written back the same); `jewelLayer(entry)` its layer or its kind's; `withJewelLayer(list, kind, point,
  layer)` sets it ('' its kind's way); `withJewel` keeps the layer when another model takes the place.
- **Use**: the pickers' *worn* select under Necklaces, Bracelets and Arm bands (Its kind's way, Over the clothes, Under the
  clothes (tucked)) for the piece shown; the assistant: `setAgentLooks { looks: { jewellery: ['neck-pendant~under',
  'wrist-cuff@wristR~over'] } }` (listLooks `jewellery.layers` the kinds' ways). human.html has no layer control yet
  (its `jewels=` passes entries through as given).

**Files:** `src/files/rules/headJewellery.json` (`layers`), `src/sim/headJewellery.js`, `src/operator/headJewels.js`,
`src/operator/kitGear.js`, `src/rig/headJewelPanel.js`, `src/rig/agentKitPanel.js`, `src/editor/assistantStudio.js`.
**Tests:** test/jewel3.test.js.

## Bandages (FEAT-435)

The user (2026-12-30): "make bandages for fingers, head, body and also allow this to be used for crowds, and through the
editor". A bandage is drawn wrapped round the body where it sits, fitted to his body as built and skinned to his bones
(WP-BANDAGE). The numbers are in src/files/rules/bandages.json; the pure part (the entries, the fit, the band's mesh, the
blood) in src/sim/bandages.js; the drawing in src/operator/bandages.js.

### The kinds

| kind | where | drawn as |
| --- | --- | --- |
| `plaster`, `finger` | a finger's segment (`at: 'indexR2'`, any of the 30) | a plaster (one turn, skin-coloured) or a gauze wrap of turns, fitted to his hand's own flesh there, on that segment's bone, following the finger as it bends |
| `hand`, `wrist` | his left or right hand (`side`) | a wrap round the palm (its flat hull), a wrap round the wrist |
| `forearm`, `upperArm`, `thigh`, `shin` | along the limb's bone (`at` 0..1) | a wrap of turns round the limb, as thick as his own skin there |
| `torso` | round the chest or belly (`at` the height in metres, bind pose) | a wrap round the body |
| `forehead`, `eye`, `chin` | the head (`eye` sided) | round the forehead; tilted over one eye; under the chin and over the crown |
| `pad` | a point on his skin (`p`, `n` in the bind pose) | a gauze pad, puffed, laid on the skin there |
| `sling` | his left or right arm | over his clothes: a cradle of cloth under the forearm, open on top, and one strap from its wrist end up his front, round the back of his neck and down to its elbow end |

An entry: `{ kind, side?, at?, p?, n?, width?, turns?, state?, blood?, layer?, w? }`, width and turns clamped to the kind's
range (its default left out), at most `max` (12) on a person. Kept in his looks (`looks.bandages`), so it is saved with
the person by the shared save path (the agent's file, 💾 Save to the project) and read back by ai/agents.js
normalizeAgent.

### Fitted, skinned, by rung

- **Fitted to his shape:** each ring of a wrap takes the convex hull of his own skin's vertices round the band's axis
  (`fit.bear` bearings up close, `bearFar` far, his fat and sculpt included, `fit.cap` the farthest skin it takes), plus
  `clear` over it. Each vertex is skinned with the weights of the nearest skin vertex (a spatial grid), so it bends with
  him; a finger's band is a rigid mesh on its digit bone. A head wrap follows his ICT head's rest shape when he has one.
- **Faces out** (WP-BANDAGE2): a band's triangles are wound so their front faces look away from its axis; the library's
  fabric is one-sided, and wound the other way only the inside of the far half was drawn, hidden behind the head or
  finger it wraps (the lead's shot: no forehead or finger wrap at all).
- **The head he wears** (WP-BANDAGE2): a head wrap is fitted to the ICT head's skin (the face and the back of the head and
  neck: not the eyes, teeth or lashes) of the head he wears now: his own, the near rung's shared copy, or the far rung's
  decimated head; it is made again when that changes (the ICT head's arrival, a far/near switch). Before any ICT head is
  there it is fitted to his body's skin meanwhile. Where hair grows on that skin (operator/hairStrands.js `scalpMask`)
  the skin is lifted out along its normal by `fit.hairLift` first, so the band lies over his hair round the back and
  sides and close on his bare forehead in front. The forehead's `centre` and `axis` put its front just above the brows
  and below his hairline on the ICT head (its old numbers put it on his crown, under his hair).
- **A finger's wrap on his drawn finger** (WP-BANDAGE2): fitted to the hull of his hands' own mesh round the segment
  (within `fit.fingerCap` × the digit's radius, so not the next finger; the digit's radius where his hands are not
  made), with his own digits where the close rung has shaped them (longer, thicker fingers: operator/handSculpt.js
  shapedRig), made again when they or his hands' mesh change. It goes through his body's map on his hand exactly as his
  hand's skin does (its bone's inverse: rig.js setBody), on the digit bone at the close rung, and at the near rung in the
  hand's baked pose (operator/figureDetail.js `wholeDigitMatrix`: the same matrix that moved the skin), so it stays on
  the curled finger.
- **The sling** (WP-BANDAGE2): always over his clothes (its kind's `layer: 'over'`). Its cradle is a trough (sim/
  bandages.js `troughArrays`): `arc` degrees of a turn under the forearm (the way down in the bind pose, which the
  sling's pose keeps), `loose` over his sleeve's hull, sagging `sag` m at its middle, with an outer and an inner face
  (seen from above) and rims. Its strap is one ribbon (`ribbonArrays`: an outer and an inner face each with its own
  vertices, so its normals do not cancel; the old ribbon's did, and it drew dark grey) from the cradle's wrist end up to
  his neck on the other side, round the back of his neck over his collar (the neck's loop fitted round his neck and
  collar), and down his front on the sling's side to the elbow end. Each point down his front is pushed out from his
  trunk's axis till it is `strap.clear` over his trunk's skin and his clothes there (not his sleeves: `armClear`).
  The cradle and the strap are skinned: the cradle to his forearm, the loop to his neck and chest, each hanging length
  blended from its top to the cradle's end.
- **Under or over his clothes:** a bandage on the skin under a garment is hidden where the garment covers it (its cover);
  `layer: 'over'` fits it to the garment's drape instead (a bandage over the sleeve).
- **By distance, no Graphics switch** (`ladder`): up close (rung 0) the turns' overlapping edges (`detail.ridge`), the
  ends' lip and a code-made weave picture (`detail.weave`, no file; the sling's finer, its kind's `tile`) as the
  fabric's colour and its relief (three's bumpMap, `detail.bumpScale`) with the cloth's soft rim (the library's sheen,
  `detail.sheen`); near and at figure distance a plain band of colour;
  in the crowd nothing. Small kinds (plaster, finger) go one rung sooner.
- **States** (`states`): clean, bloodied, dirty and wet, each the material library's fabric with its colour, dirt and wet
  (no material of its own). Bloodied is a vertex colour spreading from the wound under it (`blood`: fresh at the wound
  to dried at its edge, a ragged edge by noise), as far as its `blood` 0..1.
- WebGL and WebGPU alike: separate small meshes, nothing added to the figure's skin shader.

### Placed in the editor and by the assistant

- **The Rig:** the Agent tab's Looks has 🩹 Bandages (rig/bandagePanel.js): the kind, the side, the finger and its
  segment, width and turns, the state and its blood, Over clothes; ➕ Put on, 🎯 Click where it goes (the next click on
  the figure on the stage puts it there: a limb's `at`, the torso's height, a pad's point, a finger's segment), each one's
  state and ✕, ✕ All off. The same block is in the workbench's 🎯 Hit tool beside the wound tuning, for a human.
- **human.html:** the right pane's 🩹 bandages tab (the same block, click on him to place), and the query
  `?bandages=finger@indexR2,forehead,torso:bloodied,sling@R` (a token `kind[@at][:state]`); `&arm=slingL|slingR` holds
  the arm in a sling's pose (src/files/rules/humanPose.json).
- **The assistant:** `bandage { name?, add: [entries], remove: 'all' | index, wounded? }` on a human of the library
  (editor/assistantBandages.js; the body group).

### Crowds

A person's `looks.wounded` (or the scene's `world.casting.wounded`) names a preset of personLooks.json `bandages`
(`none`, `everyday`, `battle`, `fieldHospital`) or a share 0..1 (with the `shareFrom` preset's where and how much,
`battle`): that share of the crowd gets `count` bandages each,
where and in what state by the preset's weights, by his seed (a stream of its own, so nothing else of his looks changes).
The default is `none`: nobody is bandaged unasked.

### Put on in the game

The simulation's bandaging (sim/physiology.js `bandaged`, a medic or self-aid in ai/casualty.js) draws a bandage over
that wound (render/bodyWeatherFx.js bandagedOn → sim/bandages.js simBandages): the kind by the wound's anatomy segment
(`fromSeg`), bloodied by its bleeding (`sim.blood`, `bleedFull`), over his clothes. The other way: a bandage put on in
the editor over a wound (`covers`, a pad within `padReach`) marks that wound bandaged, so it bleeds less.

## Garments of other figures

A figure split into pieces in 📦 Objects (the pirate as a picture makes him: `creatures/humans/pirate`, a file of
the library like every object) gives his hat, jacket and boots to another: each piece saved as an object
**tagged as a garment** (📦 Objects › Pieces › 👕, or the assistant's `promotePiece { garment: 'auto' }`), then worn by a
human of the Rig (`kit.gear.garments`).

- **The tag** (objects/garmentTag.js `garmentTagFor`, on the entry as `garment`): its kind (`GARMENT_KINDS`: headwear,
  eyewear, top, shirt, vest, cloak, dress, trousers, skirt, footwear, handwear, belt, scarf), proposed from its name, else
  its place on the figure, the user's to change (the object's panel: 👕 Garment, kind and fit); what it covers, rigid or
  cloth, its layer and slot; the source figure's box and arms (`garment.source`), from which it is fitted.
- **Rigid** (headwear, eyewear: sim/garmentFit.js `rigidFit`): at the head's attach point, where it sat on the source's
  head, lifted off the wearer's crown if it would sink in.
- **Cloth** (the rest: `fitGarment`): taken bone by bone from the source figure's pose (his bones guessed from his box:
  `sourceFrame`) to the wearer's bind pose, a sleeve kept to its arm; fitted to the skin (pushed out, taken in to its
  ease, the hem loose), smoothed; weighted to his bones from the body (`weightsAt`: what the arm's bones moved, its
  sleeves, skinned as a sleeve, by its arm; the rest as the trunk's cloth, which never takes the forearm's weights: the
  pirate's sleeves had kept his chest's from the elbow down and the cuff stayed by his belly as he raised his arm,
  WP-FIX11); drawn as SkinnedMeshes on his
  skeleton with the fabric shader (operator/clothFigure.js `clothMaterial`), so it bends with his arms, crouches, walks
  and falls limp with him. Fits are cached and shared between men wearing the same.
- **His own shape, cloth close up**: the fit is made on the body he is sculpted as (his muscle and fat layers, `growOf`;
  his proportions by his skeleton) and made again when that changes (`garmentFrame` returns 'refit', `kitLadder` dresses
  him again); the fit's loose cloth (a coat's skirts) is a `LiveCloth` at the close rung within the quality's cloth tier
  (`stepGarments`, sim/clothDrape.js `clothLod`), skinned past it.
- **What it replaces** (operator/garmentWear.js `garmentFrame`): a top hides the soldier's plate carrier, headwear his
  helmet, any garment his pattern-cut clothes of the same slot (`garmentSlot`, `slotOfTemplate`).
- **His own clothes cut where covered** (operator/shader.js `coverCut`, set by garmentWear.js `coverOf` / `setCover`):
  each wear measures the fitted garments' height range on his bind pose; his own figure's material discards there, on his
  skinned meshes only (a mesh hung on a bone, his pack, rifle or helmet, is not cut): under footwear's top his own boots
  and feet (no toe or sole shows through), within trousers' range his legs' own cloth (not his skin), within a top's range
  his uniform's cloth. It uses his bind-pose height (`vObj`), so it holds when he walks, crouches and falls limp; the far
  rung's lite material shares the same uniforms; taking a garment off clears it.
- **On and off** (ai/agentKit.js `KIT_ITEMS`, `kitItemOf`, `setKitItem`): his glasses (a library object at his eyes:
  `gear.face` 'none' off), his backpack (`kit.pack` 'none' off; the one he had kept in `gear.packWas` and put back on),
  his headset and his scarf (`gear.headset` / `gear.scarf` false: baked in his sculpt, so off, his head and body are drawn
  bare: operator/rig.js `setBare` swaps his head and body meshes for the seaman's bare ones at his sculpt level,
  `BARE.load`, sculpted once and shared, his far meshes too; the boom mic goes with the headset; the bare head is shaven,
  so his sculpted stubble goes with it).
- **His weather and traces**: the garments' cloth takes his wet and snow by the regions it covers, and the stains, mud
  and sand of traces (`K.traceMats`: traceFig.js `materialsOf`).
- **By the ladder**: near, the object's own file; far, its coarsest level (its LOD made when saved: `GARMENT_LEVELS`).
- **The kit's own garments go the same way**: his cloak, mantle, surcoat, tabard and hood are library garments made on
  the bind pose, worn through this fit (see [Worn objects](#worn-objects-at-attach-points)); his pack is a library
  object (kit/tools/backpack) and his military helmet a library object worn as a rigid garment.

**Use:** the Rig (drop it on him: the chooser's 👕 Wear; Agent › Kit › 👕 Garments of other figures; Agent › Kit › 🕶 On
him, a toggle per item); the assistant: `wearGarment { name, object, remove }` ("give the soldier the pirate's hat"),
`kitItem { name, item, on }` ("take off his glasses", "drop the backpack"; without `on` toggled). Saved in the agent's kit
(his file, the library) and worn again when he is loaded; at most `MAX_GARMENTS` 8, 0.6 kg each in his load.

**API:** objects/garmentTag.js `GARMENT_KINDS`, `garmentTagFor`, `normalizeGarment`, `kindByPlace`, `findGarment`,
`garmentSlot`, `slotOfTemplate`; sim/garmentFit.js `sourceFrame`, `mapPoint`, `fitGarment`, `rigidFit`, `splitFitted`;
operator/garmentWear.js `wearGarment`, `garmentFrame`, `unwearGarments`, `GARMENT_STATS`, `clearGarmentFits`;
ai/agentKit.js `normalizeGarments`, `MAX_GARMENTS`, `KIT_ITEMS`, `kitItemOf`, `setKitItem`; operator/rig.js `setBare`,
`BARE`; objects/library.js `promotePiece` (`garment`), `figureBox`.
**Files:** `src/objects/garmentTag.js`, `src/sim/garmentFit.js`, `src/operator/garmentWear.js`, `src/objects/library.js`,
`public/library/objects/creatures/humans/pirate/` (the pirate).
**Tests:** test/garmentTransfer.test.js.

**Limits:**
- His own clothes are cut by height bands (a garment lower or higher on one side than the other cuts by its range).
- The headset and the shemagh come off as his head and body drawn bare, not as objects of their own.
- The source figure is read as standing straight.

History: [PLAN3 phase HD](../../plans/history/plan3-hc-hi.md#phase-hd--a-piece-of-one-figure-worn-by-another-garmenttransfer)
