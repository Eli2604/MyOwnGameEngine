# Hair and faces

A person's hair, beard and body hair, an animal's coat, his face (its rig, its animation and its sculpt), and the one
module every renderer asks how to draw a person and at which rung of the ladder. The body under them is in
[body.md](body.md), the clothes over them in [clothes-and-kit.md](clothes-and-kit.md), the weather on hair and fur in
[weather-and-harm.md](weather-and-harm.md).

## Grooming: hair and a creature's coat

The sculpting tool's third layer: a man's hair, beard, brows and body hair, a dog's and an animal's coat, groomed with
brushes and drawn by tier and distance.

**The groom** (sim/groom.js), kept with the agent and compact: a man's in his looks (`looks.groom`), a dog's in
`dog.groom`, an animal's in `animal.groom` (ai/agents.js `normalizeAgent` cleans it; it goes into squads, `agentToMan`,
and with the dogs' and animals' scene params into the world: public/library/models/dog.json, public/library/models/animal.json). Null is the base alone.
- **The style base** (`groomBase`): a man's hairstyle and beard from his looks (`HAIR_STYLES`: none, short, long,
  ponytail, beard; `BEARD_STYLES`: clean, stubble, full; brows, body hair), his hair's colour, grey at the tips with age;
  a dog's breed (each part's length from public/library/models/dog.json `BREEDS`' fur as render/dogs.js builds it, the tail by its kind);
  an animal's species and coat (a lion's mane).
- **Per region** (a man: scalp, brows, beard, body; a creature: trunk, leg, head, tail, muzzle, mane, pale): length,
  density, clump, curl, lie (straight out .. flat along the comb), the colour at root and tip (null: the coat's own), a
  pattern (spots, stripes, brindle, saddle, tipped) and its colour. Only what differs from the base is kept.
- **Per place**: the brushes' sparse grid over the bind (rest) pose (12 mm cells on a man; by its size on a creature),
  12 byte channels (length as log2, density, clump, curl, the comb's lean, the paint's colour and weight, the pattern's
  weight), sampled trilinearly so any mesh over the body reads it (`groomAt`). Saved sparse: each cell's key
  delta-coded, only its non-zero channels, base64 (~10 characters a cell; a 100-cell stroke ~1 kB).

**Brushes** (`GROOM_BRUSHES`, `GroomDoc`): comb (strands laid along the stroke on the surface; a dab writes the cells of
a disc under the brush, not a ball), grow and cut, fill and thin, clump, curl and straighten, paint (a colour), pattern
(the region's markings), reset; the mask (paint, erase, invert, clear); radius, strength, falloff; symmetry (a man's head
mirrored in its own frame, since the head is sculpted turned to its aim: operator/hairGroom.js `mirrorGroomHit`). Undo
and redo by stroke.

**A man's hair drawn** (operator/hairGroom.js `HairRig`, attached by `OperatorFigure.setLooks`; `fig.hair`):
- **Shells** over the skin where hair grows: the face mesh's scalp (id 19), the beard (faceRig.js `beardMask`), the brows'
  arch (`browMask`, where garment.js paints them), and on the bare body (sculpt mode) body hair by bone (chest, forearms,
  shins). One instanced draw of the hair-bearing triangles, the short layer up to 3 cm (`SHELL_MAX`; longer hangs as
  cards). Each strand is a surface cell laid along the comb (as long as the strand, ~1.6 mm across), waved by curl, drawn
  into locks by clump, thinning to its tip, coloured root to tip; the skin's painted hair (shader.js id 19, garment.js's
  beard and brows) is the root under them.
- **Cards** for what grows long (long hair, a ponytail, anything grown past 6 cm): locks as ribbons from scalp roots,
  laid along the comb then hanging under gravity round an ellipsoid of the head and a column of neck and torso, waved by
  curl; a ponytail gathered at its tie and hanging from it. 720 locks long, 420 a ponytail, in one random order: drawn as
  a prefix (the LOD), wider when fewer.
- **By tier and distance** (sim/groom.js `hairLod`, `HAIR_LOD`; render/quality.js `hair`, `hairNear`): within `hairNear`
  strands mode: ultra 12 shells and every card (hairNear 6 m), high 8 shells and 60 % of the cards (4 m); out to
  2.5 × hairNear shells mode (6 shells and ~1/3 of the cards on ultra/high; medium 4 shells and a quarter of the cards,
  within 7.5 m: two draws at most); beyond, and on low and lowest, the painted hair alone (long hair keeps an eighth of its
  cards for its silhouette). Distance is from the camera that draws his body (once a frame).
- Shells and cards are skinned to his skeleton like his face (bound with his body's inverses through the bone maps). The
  geometry is cached per face mesh and groom (16 a mesh, shared by every man of the same looks); cards are built only
  when first drawn.

**Hair that hangs as hair** (FEAT-289, WP-HAIR; operator/hairStrands.js, its numbers in
`src/files/rules/hairStyles.json`). The styles that hang, **long** (loose, centre parting), **longWoman** (to the shoulder
blades, side parting), **bob** (to the chin), **curly** (ringlets to the shoulders) and **ponytail** (tied back), are
many fine cards, not the groom's wide locks ("a neanderthaler with straw on his head"):
- 1800–3000 cards a head, 2.2–2.6 mm wide at the root and 0.8–1.2 at the tip, 3 or 4 strands drawn on each (each its own
  length, thinning to its tip); in locks (a guide and 6–8 cards drawn in to it towards the tips, `clump`), a curl about
  the lock's line (`curl.amp`, `wave` turns a metre); each card's length ± `lenJitter`.
- **Grown on the head he wears**: on the ICT head, its own skin within a hairline (`scalpMask`: the hairline's height by
  the angle round the head, a gap round each ear), not the sculpted head's cards moved radially onto it; on the
  sculpted head, its scalp (id 19). Kept with the ICT rest head (`R.hairStrands`, freed with it).
- **Over the skull**: a field of the head's own radius by direction (`skullField`, 64 × 32 bins, holes filled, each the
  largest of its neighbours: the skin never between two bins); each card in its layer (`layers`: the crown's on top,
  the nape's underneath, a few mm apart), so the hair is close on the head, not a helmet round it.
- **Off the face**: the front's cards swept to the sides (`fringe`), and in front of the cheeks below the brows kept to
  the face's sides (`collide.face`).
- **On the body** (FEAT-289 (2)): the ragdoll's capsules (public/examples/rigs/human.rig.json `ragdoll.parts`: the torso,
  the upper arms, the neck: each × its `collide.parts` scale, `collide.pad` off them; since WP-HAIR3 the torso fitted to
  the back, [below](#hair-that-follows-the-head-and-tied-styles-wp-hair3)): every point of a card is pushed out of them
  (and the skull and the face's guard again, three passes), so it rests on the shoulders and back. Below
  `collide.skullBelow` the ICT head's neck is not the skull (its foot flares into the shoulders).
- **Skinned** above the nape to the head above `skin.head`, the chest below `skin.chest`, the neck between (figure height
  in bind); below the nape to the chains that follow the head (WP-HAIR3, [below](#hair-that-follows-the-head-and-tied-styles-wp-hair3)).
- A **tied** style goes over the scalp to its tie (`tie`, head-local) and hangs from it; a bun and an updo coil on theirs,
  braids are plaited from a tie a side (WP-HAIR3).
- Chosen as any hairstyle (looks `hair`; the Groom tab and the Agent's Looks list them; sim/groom.js `HAIR_STYLES` reads
  their base from the file; sim/personLooks.js picks among them by `personLooks.json` `hair`: a woman longWoman,
  ponytail, bob, curly, long, short, and since WP-HAIR3 a bun, braids or an updo).

**The beard on the ICT head** (FEAT-289 (3)): shells over the ICT head's own vertices where it grows
(`ictBeardMask`, head-local at rest: below its top line by |x| (the moustache under the nose, the cheeks, the
sideburns), out of the lips' ellipse (`beard.lips`: its middle, half width, heights above and below the mouth's line, a
`clear` gap), in front of the sideburn's line by the ears (`beard.ears`), down under the jaw line by `neck.under`), its
geometry sharing the drawn head's positions and normals, so it opens with the jaw and moves with every shape. By the
lips a hair is at most 0.7 of its way to them; none on them. The sculpted head's beard is left out of the shells moved
onto the ICT head (`withoutBeard`), and its jaw shell (rig.js `beardMesh`) is hidden while the ICT head shows.

**Sharp strands** (FEAT-284 (2)): the cards' and the shells' strands are drawn by how much of the pixel they cover
(`alphaToCoverage` with the renderer's MSAA): sharp edges close up, thinner (not a flat slab, not shimmering) when finer
than a pixel. A render target without samples draws a fragment where its coverage is over 2 %.

**Cost** (node, 2026-12-24): a style's cards 95–160 ms to build the first time a head and a look meet (on the main
thread), 1800 × 30 to 3000 × 34 vertices (long: 2600 cards, 78 k vertices, ~6 MB of attributes), drawn as a prefix
by the level of detail as before (high 60 %); the beard's fields 0.8 MB a rest head and groom, its triangles 3154.

**Dogs' and animals' coats** (render/furGroom.js): their merged fur (render/animals.js `mergeCreature`, one instanced draw
of every shell) keeps each vertex's place in the creature's rest frame, its part and the part's frame;
`applyCreatureGroom` sets per vertex the length (× the part's own: 1 where the breed's coat is kept), density, clump,
curl, the comb's lean (in the part's frame), paint and markings (`uMarkKind`; colour the region's or the coat's).
DogRenderer and AnimalRenderer apply `d.groom` / `a.groom` when it changes (an empty groom draws the plain coat). The
hoofed beasts and the fox (render/beasts.js, skinned, shared per species) and the apes and monkeys (render/apes.js) keep
their own coats (weather only).

**Guard-hair cards over the shells** (FEAT-334, WP-COATS; src/sim/coatCards.js, src/render/coatCards.js, the numbers in
`src/files/rules/coats.json`): every furred creature (the beasts, the merged dogs, cats and fox, the apes and monkeys)
keeps its shells, and the nearest few get one more draw of cards over them: each card 4 vertices and 2 triangles, a few
strands cut out of it, rooted on a skin vertex and skinned to its bone, laid along the comb (`leanDir`) and lifted off
the skin. Its region (trunk, leg, head, tail, muzzle, mane, pale) comes from its bone (`regions.bones`, patterns) or its
part; the region's groom from the creature's coat in its library entry gives the length, how many (density × √length) and
the root and tip colours, its markings (spots, stripes, brindle, saddle, tipped; a Holstein's patches and a dapple grey's
dapples in the card's shader). A region shorter than `card.minLen` (2 mm) has none, so a bare hide (the elephant) has
no cards. The rungs by distance × √size: **near** (within `near` m) the cards, **mid** (to `mid` m) the shells alone,
**far** the far level's coat baked into the body's colour (the hide's colour, the fewest shells): no cards.
- Per tier (`tiers`: near m, mid m, creatures carded, cards a creature, budget a frame): ultra 10, 34, 8, 1600, 9000;
  high 8, 28, 5, 1100, 4500; medium 5, 20, 2, 500, 1000; low and lowest none. The budget is shared out by renderer
  (`share`: animals 0.5, dogs 0.3, apes 0.12, monkeys 0.08), each creature's cards by its coat's length against
  `refLength` (never under `minShare`). One draw a carded creature; the geometry is built once a creature and drawn
  as a prefix (cards in random order).
- The material `coatCards:card` (the material library's organic, vertex colours, double-sided), one per pattern.
- The birds' feathers share the file (`feathers`): the tracts' layers and cover, and since WP-FEATHERS2 the occlusion
  drawn on each feather (`ao`: an ambient by its depth in the stack, a contact shade at its root under the one in
  front), each feather's own lift, yaw, length and shade (`jitter`), the film's sheen (`iridescence`) and the grass
  parted round the small birds (`grass`): [animal-life.md › Feathers](../creatures/animal-life.md#tracts-and-occlusion).

**Species presets** (sim/groomPresets.js): each species and coat a groom as data in its creature's 📦 library entry
(FEAT-275: public/library/objects/creatures/<group>/<name>/entry.json, `species` and `coats: { <coat>: { species?, label,
colours?, groom } }`; 51 coats in 33 entries (the dogs', apes' and monkeys' entries since FEAT-334), the coat's colours at each region's root and tip, markings as pattern and `patCol`).
**The coat shaders' colours** (public/library/models/animal.json `COATS`: base, stripe, belly, pattern; mane, tail; a bird's beak, legs,
eye; linear) are in the same entries since WP-COATS2, beside the groom: `coats.<coat>.colours` (41 coats in 26 entries),
read at load through `src/files/coatColours.js` (the entries imported, not fetched: the renderers read `COATS` as they
draw; a test, test/coats2.test.js, keeps every entry with colours in its list and the colours as the code had them).
Where no entry has a coat's colours its rules file's stand: the goats' breeds (goat.json), the magpie, the mallard and
the cock (birds.json; the chickens' entry has the hen's coat only). An entry's save keeps them (objects/modelLibrary.js
`normalizeCoats`; the Rig's Save as species preset, `entryWithCoat`, keeps a coat's other fields).
The leopard has no object of its own: its coat is the tiger's entry's second (`species: "leopard"` on the coat; the
tiger's model is tagged leopard). `files/creatureCoats.js` reads every creatures/ entry of the library's index once
(async, cached: `loadSpeciesPresets()`); the presets' calls answer from what is read.
- The Groom tab on an animal: **Use the preset** (its regions into the groom, to brush over), **Save as species preset**
  (`keepGroomPreset`, kept in this browser, and written into the creature's entry: `saveCoatToEntry`, this browser's
  library then the dev server's object save, as 📦 Objects' Save to project) and **Forget**.
- 📦 Objects shows a creature's coats as its looks (the **Coat** row, objects/objectLooks.js `objectCoats`): picked,
  the stage draws the animal in that coat with its groom's own fur (WP-COATS2, objects/coatPreview.js): the world's
  renderers (render/animals.js for the animals and birds, render/dogs.js for a dog's breed, render/apes.js for an
  ape) draw one member standing on the turntable, the mesh hidden meanwhile, its shells and guard-hair cards by the
  stage camera's distance as at that rung in the world (`animalLod`, `CoatCardRung`, `shellsAt`); framed once drawn.
  A coat no renderer draws (the monkeys') still tints the mesh's parts with the coat's root colours. **Place** puts the
  animal of the coat's species in it.
- AnimalRenderer draws a kept preset on every animal of that species and coat without a groom of its own
  (`groomPresetOf`: two map lookups an animal a frame, ~30 ns); with none kept the coat shaders draw the coat (the
  groom's six patterns only approximate their markings).
- The Rig workbench's **Apply coat preset** (`speciesGroomPreset`) reads the same data.

**Shading** (render/furShade.js, shared): an anisotropic highlight along the strand in two lobes (Kajiya-Kay, the second
shifted to the root and tinted, as in Marschner) per directional light, and backlight scatter at the tips.

**Wind and motion**: `FUR_WIND` (the wind at the figures; `setFurWind`) and one spring per figure (`FurSpring`: the
wind less the head's or creature's velocity, damped; it swings on when he stops) bend shells and cards by the square of
the distance along the strand; each lock flutters with the wind's strength.

**Weather**: a man's hair reads his head's weather mask (operator/sculptLayers.js `skinMasks`: the head's wet and
snow); a creature's fur `d.wx` / `a.wx` ({ wet, snow }) or `creatureWeather(F, wet, snow)`; the shared coats
`setCreatureWeather` (`CREATURE_WX`). Wet clumps and flattens the strands (a quarter shorter, more droop), darkens
(× 0.55) and glosses them (highlight 3× as strong and sharper); snow sits white on the up-facing strands' outer shells
(sim/groom.js `wetGroom` uses the same numbers). Driven by [the weather on the body](weather-and-harm.md#weather-on-body-hair-fur-and-clothes):
his hair the wettest of his head, the face's lower half (the beard) and a sweating brow; rime (`uFurRime`, hard frost)
whitens the tips whichever way they face; each figure's spring takes its own wind (`windLocal`).

**Use:** the Rig's sculpt mode, **✂ Groom** tab (rig/groomPanel.js, beside 🗿 Body): brushes on his head and body (picked
on the skin under the hair, in whatever pose he holds), his style (hairstyle, beard), each region's fields, a preview of
wet, snow and wind. Each stroke is drawn at once (hair rebuilt at most every 120 ms during a stroke) and saved into his
looks (the agent's, via agentPanel `setGroom`). For a dog's or animal's agent, **✂ Groom…** in its Looks opens the same
tab on a stand-in of its kind on the stage (`openCreatureGroom`: built and merged as the world builds it, standing;
picked in its rest frame, `pickCreature`), its breed or coat the base, saved with it. The first time sculpt mode opens,
his bare body is built in workers (a few seconds): "Preparing the body…" with a spinner over the stage and in the panel,
the figure hidden meanwhile.

**Cost** (node, the 'game' meshes): a man's shells 1.7 MB of geometry once per look (17 k vertices: scalp, beard,
brows); long hair's cards 1.4 MB (720 locks × 22 vertices), a ponytail's 0.8 MB; 80–160 ms to build the first time a
look is drawn (a second man of the same looks < 1 ms, cached); per frame 2–6 µs a man (level, spring, mask). At medium at
most two draws for his hair. A dog's groom applies in ~2 ms; its fur +72 kB of attributes and 81 kB of rest data, still
one draw.

**Files:** `src/sim/groom.js` (the groom, brushes, LOD), `src/sim/groomPresets.js` (species presets),
`src/operator/hairGroom.js` (a man's shells and cards), `src/operator/hairStrands.js` and `src/files/rules/hairStyles.json`
(the styles that hang as strands, the ICT head's beard), `src/render/furGroom.js` (creature coats), `src/render/furShade.js`
(strand shading), `src/rig/groomPanel.js` (the Groom tab), `src/files/creatureCoats.js` (the coats in the creatures' entries), `src/sim/coatCards.js` and `src/render/coatCards.js` (guard-hair cards).
**Tests:** test/groom.test.js (brush fields, symmetry, undo, save/load with the agent, LOD by tier and distance, a breed's
default coat, wet), test/groomFigure.test.js (hairstyles on the figure, LOD and draws at medium, a combed and cut groom,
the wind spring and head mask, dog and animal coats from their groom, the sculpt mode's waiting state and Groom tab, a dog
groomed on a stand-in), test/hairStrands.test.js (each style's cards rooted on the ICT scalp, none through the head, the
face or the body's capsules, how each hangs; the ICT beard's regions, the lips' clearance, the ears), test/ictHair.test.js,
test/hairFollow.test.js (WP-HAIR3: the fitted colliders and the collar, the chains, their skin, the head turned and shaken,
the tied styles, on the figure).
History: [PLAN3 phase CM](../../plans/history/plan3-ca-cz.md#phase-cm--sculpting-agents-body-fur-and-cloth-in-the-rig),
[PLAN3 phase GS](../../plans/history/plan3-gr-hb.md#phase-gs--p0-objects-parts-and-species-p0objects)

### Hair cards from the groom (FEAT-342)

The AAA roadmap's step A7 ([the plan](../../plans/history/AAA-plan.md)). The bench's rig-face (Ines: long hair,
bare-headed, framed close, high) showed the hair as a see-through brownish haze of thin lines round the head, on the
scalp a dithered, patchy cap that read as bald with fuzz, and the brows as painted dark bands.

**What there was** (2026-12-24, before):

| A7 asks for | Before FEAT-342 |
|---|---|
| Strands | No strand geometry. The styles that hang were 1800–3000 **fine cards** (2.2–2.6 mm wide, 3–4 procedural strands drawn on each, `hairStrands.js`): a few strands a card over a lot of empty card, so close up a haze of thin lines with the head between them |
| Cards | The groom's **locks** (`hairBuild.js` cardArrays, 720 ribbons of 14 procedural strands) for long hair grown with the brushes; the fine cards above for the styles |
| Dithering | The **shells** (4–12 instanced layers over the scalp, `shellMaterial`) cut each strand cell out with `discard` (a hash a cell): the patchy, dithered cap; nothing opaque under them but the skin's painted scalp. Alpha to coverage on both (FEAT-284), and without samples a fragment drawn wherever its coverage was over 2 % |
| The groom's guides | The **lock guides** inside `strandArrays` (one path a lock, walked over the skull field and the body's capsules, 6–8 fine cards drawn in to each): used only to place the fine cards, never drawn |
| Shading | `furShade.js` FUR_FRAG_LIGHT: two Kajiya-Kay lobes (a shifted normal, not an angle), the backlight scatter; no self-shadow |
| Brows, lashes | Brows: the skin's painted band and the groom's brow shells (a few mm, fuzz); lashes: already cards on the ICT head (`ictHead.js` lash cards, FEAT-233/254) |

**What it is now** (`src/operator/hairCards.js`, pure; `src/operator/hairCardMaterial.js`, the material; numbers in
`src/files/rules/hairCards.json`; the step by tier in render/quality.js `figureLadder.hairCards`):
- **Cards from the guides**: each lock guide (`strandArrays(…, { guides: true })`) becomes 1–3 ribbons along its path,
  as wide as the lock (`card.width` 1.4 cm at the root, narrower to the tip by the style's clump), facing out from the
  head (across the clump), each moved across its lock (`spread`) and curled round its line (`curlK` × the style's curl),
  **layered**: the first at the guide's own layer, the second nearer the scalp, the third over them as the outer shell
  (`layerStep` 4 mm), kept off the skull and the body as the guides are. One geometry for every level: the index is the
  cap, then each guide's first card, its second, its third, and a level draws a prefix. A tied style (a guide a card)
  keeps every so many guides (`maxGuides` 450).
- **The scalp's cap** (the dense scalp layer): the scalp's own triangles where the groom has hair (≥ `cap.minLen`),
  lifted 1.2 mm off the skin, opaque inside the hairline (`cap.edge` on the scalp mask: soft at it), strands combed along
  it about a millimetre apart, in the hair's root colour: no skin shows through where hair grows. Every style with
  scalp hair has it (short hair: the cap under its shells).
- **The strand atlas** (`bakeStrandAtlas`): 8 card pictures of 22 strands each, drawn from strands (each its own length,
  width root to tip, a sideways wave and drift, drawn in at the tip, fading at it) into a 256 × 512 RGBA8 picture: R the
  coverage, G the depth of the front strand, B where along it, A its id. Made once at load in JS (20 ms, 512 kB, mipmapped
  on the GPU; deterministic): no file in the repo, no asset licence. Alpha × (1 + `mipBoost` × its mip level) so the
  strands do not thin away far off.
- **Two lobes** (Marschner-style, per directional light): R (white, shifted `shiftR` −4° towards the root, `betaR`) and
  TRT (tinted by the hair's colour, shifted `shiftTRT` +6° towards the tip, twice as wide), Gaussians in the longitudinal
  half angle along the strand's tangent; R by cos(φ/2) round the strand, TRT towards the light's side; the library's own
  direct specular removed; the backlight scatter kept. Wet sharpens them (as before).
- **The light through and between the strands** (WP-HAIRSCATTER, FEAT-494; `hairCards.json` `scatter`; `hairLobes` is
  the shader's JS twin, `test/hairScatter.test.js`). On the cards, the cap, the flyaways, the brows and the close rung's
  strands (one material), WebGL and WebGPU (`tslLook.js` `hairCardNode`) alike. Per directional light:
  - **TT**, the light once through the strand, forward (Marschner; azimuth after Karis 2016): strength `tt`, tinted by
    the hair's linear colour to `ttTint`, shifted −`shiftR`/2, `ttWidth` × `betaR` wide, its azimuth
    exp(−`ttAzim` (1 + cos φ)) normalised round the strand: strongest straight from behind (the rim against the sun).
    It replaces the old backlight scatter (`shade.scatter`), so the light from behind is not counted twice.
  - **Dual scattering**, cheap (Zinke, Yuksel, Weber, Keyser 2008): the strand's forward albedo a_f = `fwd` × the TT
    tint (at most 0.8) and backward a_b (the TRT's energy) per channel. Local backscatter A_b = a_b a_f² / (1 − a_f²) ×
    (1 + a_b² / (1 − a_f²)²) × `db` on the back half of the azimuth. Global: the strands the light crossed,
    n = −ln(self-shadow) × `strands` (the deep opacity map where it is on, else the layers' self-shadow), the light
    arriving by forward scattering `df` × a_f^n less the direct light already counted, scattered round the strand with
    the lobes widened by `spread`² × n. Fair hair comes out 3–5 × lighter inside the volume and warm; black and dark
    brown hair are unchanged within ~1 % (a_f near 0).
  - **Energy**: per channel R + (TT + TRT + backscatter) ≤ 1 (each lobe's azimuth integral × its strength); where the
    transmitted ones would pass 1 − R they are scaled down together, one scale for the three channels (the hue kept).
    With R's strength at 0.5 that costs fair hair ~20–28 % of its TRT peak in the key light. The card's Lambert diffuse
    (`shade.diffuse`) is outside this budget, as before.
  - **Tiers**: `scatter.tiers` by the tier's `figureLadder.hairCards` (0 and 1, lowest and low: off; medium, high, ultra:
    on), read each frame through a uniform (`uHcMs2.w`): one program on every tier. Off is the old shading exactly
    (WebGL skips the block on the uniform; WebGPU mixes by it, so it computes the terms there anyway).
  - **Cost**: ~60 ALU ops and two `pow`s (vec3) and one `log` more a light a hair pixel where on (WebGL: a uniform branch,
    nothing where off); no texture, no pass, no memory.
- **Self-shadow**: a fragment's depth in the hair (its card's layer, and behind the atlas's front strand) in strands of
  opacity (`self.layer`, `self.strand`), less where the light reaches the hair's outside (the card's outward normal
  towards the light, `self.lit`): exp(−depth) on the direct light; the indirect light darker in the inner layers (`ao`).
- **Edges**: alpha to coverage where the target has samples (the editor stage's 4× MSAA HDR target on high and ultra
  since WP-SKIN, an antialiased canvas: `cardMsaa`, checked before each draw), else a still dither (interleaved gradient
  noise) against the alpha. TAA (FEAT-339) is not needed for it; its reactive mask can be added later.
- **Brow cards** (`browCardArrays`, on the ICT head): 240 (high) or 280 (ultra) a side (WP-BROWFIX2; WP-BROWFIX's 340 on ultra; were 70 and 110), rooted in the brows' arch on the
  ICT head's own skin (`browMask`), laid up at the inner end, out along the brow and down at its tail, 6–9.5 mm, tilted
  off the skin and curving back to it; each vertex hung on the skin vertex nearest its root (anchor + offset, as
  MakeHuman's are) and skinned as it, so they follow his identity and his brows' shapes. Drawn at the close rung on high
  and ultra over the painted band (the band stays as their roots' shade). **WP-BROWFIX** (FEAT-291, round 186): each card
  is one hair, 0.45 mm wide at the root tapering to 0.2 mm (`brows.width`), drawn with the flyaways' single-strand branch
  (`aLay` z 2: one strand down the card's middle, soft across, its tip fading) on the outer layer (`aLay` x 1: no hair's
  self-shadow or darkened root on a sparse layer over the skin; `BROW_LAY`). Before, each card took a slot of the strand
  atlas: a lock of 64 strands squeezed into a card ~1 mm wide (3 px at half a metre), whose alpha the mip boost made
  solid, shaded as the inside of a head of hair (self-shadow, dark roots, the R lobe's white glints). The lead's shot
  showed grey-blue blocky flakes. Their colour is the groom's brows (his hair's, the root 15 % darker, grey with age),
  or his face's own brow colour (`looks.face.brows`, `browTint`) where set: the painted band and the shells use the
  same colour. One brow system is drawn: the cards; the moved shells leave the brows out (`ictShellDrop`); MakeHuman's
  CC0 brows (`mhBrowsLashes.js`) only with human.html `brows=mh`, which takes the groom's brows away (dens 0).
  **WP-BROWFIX2** (FEAT-291, round 191; the lead's shot at `human.html?quality=ultra&dist=0.35`: each brow's inner end a
  square block, one brow light brown and grey and the other near black, heavy with spikes at both ends). The causes:
  - *The square ends*: the painted band under the cards began with a hard `step` at |x| 11 mm (garment.js `skinSurf`), a
    straight edge the full height of the band; and the cards' roots were taken only from triangles whose every corner was
    in the mask (≥ 0.25), so on the ICT head's ~3.5 mm triangles the inner end stopped on a row of triangles. Now the band
    fades in over `face.json browPaint.inner` (9.5–19 mm), and the roots follow a soft density (`browDensity`: the arch
    × a ramp up from the inner end, `brows.inner` 9.5–21 mm, × fewer at the tail, `brows.tail` and `tailDens`): a
    triangle by its area, a root kept by the density at it (none under 0.02).
  - *Two colours*: the cards are one colour (one tint for the mesh) and their normals mirror (the skin's; a test checks
    both sides). But every hair of a brow lies the same way, so with the key light to one side the two lobes (R, white,
    and TRT) lit along every hair of one brow and along none of the other: on a dark brown (linear ~0.04) the lit brow
    read grey and light brown, the other its bare colour, near black. A single strand now takes a share of both lobes,
    `aLay.w` (the flyaways 1, the brows `brows.spec` 0.3; WebGL `hcSpecK`, WebGPU `tsl_hcSpecK`), and each hair is
    turned in the skin's plane by up to `brows.spread` (0.3 rad), so what highlight there is breaks up over both brows.
  - *Heavy, spiky ends*: straight hairs tilted off the root's tangent plane stood off the brow ridge and the temple as
    they curve away under them, and the old direction jitter was a random 3D vector (some hairs ~20° off the skin). Now
    each point of a hair is laid over the plane of the skin's nearest vertex at most `lift + rise` (0.4 + 0.8 mm) high,
    the tilt jitter is `tiltJitter` and lower at both ends, the hairs at the very inner end `innerLen` (35 %) shorter;
    the roots spaced (no two of a side nearer than `brows.gap` × their spacing where they are, ~0.6 mm on ultra: random
    roots clumped, some 0.01 mm apart; the gap scales with the density so it pushes none out to the soft ends); ultra 280
    a side, not 340.
- **One material**: the material library's `organic` (`matUnique`, patched as `hairCards:card`): no hand-made lit
  material (test/materials.test.js's budget unchanged). The wind, the weather and the trace map (`traceFig.js` binds it)
  as on the old cards.

**By tier** (as FEAT-342 left it; WP-HAIR2 moved these levels up one and gave low its own: [below](#hair-that-holds-up-wp-hair2)) (`figureLadder.hairCards`; drawn where the groom's level of detail draws strands, level 1 at most in its
shells' reach, none painted; numbers for Ines's long hair, 371 guides, 14 segments a card):

| Tier | Level | Cards a guide | Cards | Triangles | Brows | Fine strands over them | Draws (close) |
|---|---|---|---|---|---|---|---|
| ultra | 3 | 3 | 1113 + the cap | 33.8 k (cap 2.7 k) | 280 a side | 35 % (910 cards) | shells, cards, strands, brows |
| high | 2 | 2 | 742 + the cap | 23.4 k | 240 a side | none | shells, cards, brows |
| medium | 1 | 1 (× 1.45 wide) | 371 + the cap | 13 k | none | none | shells, cards (2) |
| low, lowest | 0 | — | the hair as before (painted, long hair's eighth of fine cards) | | | | |

The far rungs keep the cheap shell: past the strands' reach (hairNear) high and ultra draw level 1; past the shells'
reach the painted scalp and long hair's silhouette cards. **Cost** (node): the cards and cap 50–110 ms to build the first
time a head and a look meet (curly, 22 segments: 110 ms), 2.9–6.4 MB of attributes; the brows 12 ms and 1760 vertices
for 110 a side (WP-BROWFIX2's 280 a side on ultra: 4480 vertices, 3.4 k triangles, ~25 ms with the spacing and the skin planes); per pixel one atlas fetch and two Gaussians a light.

**Bench** (rig-face, rig-garment, every tier): ultra and high should show full, opaque hair with layers and a sheen that
slides along the strands (R) and a warmer one under it (TRT), darker inside, no scalp showing through, brows as hairs;
medium a single layer of wider cards over the cap, no brow cards; low and lowest unchanged. On rig-garment the long
hair lies over the shoulders as cards.

**Left**: strands as geometry on ultra (a share of the fine strand cards stands for them); the far-face bake does not
read the cards; the shadow pass does not draw hair (as before); MakeHuman's Hair 01 is not used (our groom's guides
instead); TAA's reactive mask for the cards (FEAT-339's); the lashes kept as they were (already cards).

**Files:** `src/operator/hairCards.js`, `src/operator/hairCardMaterial.js`, `src/files/rules/hairCards.json`,
`src/operator/hairGroom.js` (`ensureClump`, `fitBrows`, the level in `update`), `src/operator/hairStrands.js`
(`guides`), `src/operator/traceFig.js`, `src/render/quality.js` (`figureLadder.hairCards`). **Tests:**
test/hairCards.test.js (the levels and the tier table, the cards from the guides, the cap over the scalp, the atlas, the
brow cards, the material), test/groomFigure.test.js, test/ictHair.test.js.

### Hair that holds up (WP-HAIR2)

FEAT-342's second pass ([AAA-10](../../plans/PLAN.md#aaa-10)). The user, 2026-12-25: "the strands of hair are far from
AAA!". On the bench rig-face high showed Ines's long hair as a smooth brown helmet with a soft, blurry edge, a lighter
band of fuzzy cards over the crown and the parting, a ragged hairline, no locks, no flyaways, and a few straight
lines sticking out at the sides. Low showed sparse, see-through, comb-like cards. human.html's man had a painted cap.

**Why it read as a helmet** (the audit, against the code):

| Seen | Cause |
|---|---|
| A smooth helmet, no locks | The atlas was 32 texels across a picture: 22 evenly spread strands, magnified over a 1.4 cm card (≈ 0.44 mm a texel), so close up a soft blur. Every card had the same value (the card's id was unused in the colour) and the strands' own shade varied by ±16 %. Two or three layers of ~60 % coverage stacked to an even opaque shell |
| The crown band | The card's "out" vector squashed its height (`y × 0.25`, meant for the hanging lengths), so over the crown the ribbons stood on edge as fins. Seen from above they showed as thin, noisy lines lit edge-on. Behind them was the cap's 1 mm stripes |
| The fuzz and the soft edge | The post target the TAA reads has no samples, so the cards used the dither, a **still** one (interleaved gradient noise on the pixel). The TAA cannot average a pattern that is the same each frame. The cards also wrote no reactive value of their own |
| A ragged hairline | The cap's opacity was a ramp per scalp vertex, so the edge followed the triangles |
| Light from inside | The material is double-sided: a back face's normal was flipped inwards, so it was lit as from inside the hair |
| One smooth highlight | The R and TRT lobes were shifted the same for every strand and card |
| Low's combs | Low has no strands or shells (`hair: 0`), so it drew the painted scalp and long hair's eighth of fine 3–4-strand cards |
| The man's painted cap | A style without guides (short) got the cap alone: stripes on the scalp |

**What it is now** (`src/operator/hairCards.js`, `src/operator/hairCardMaterial.js`, `src/render/tslLook.js`
hairCardNode, numbers in `src/files/rules/hairCards.json`):
- **The atlas** (`bakeStrandAtlas`) is 1024 × 512 (2 MB, ~90 ms at load), 16 pictures of 64 strands each. Each picture
  holds 3–5 **locks** (`atlas.clumps`), kept off its sides (`edge`). Each lock has its own shade (`lockShade`, in the
  id channel) and depth. Each strand belongs to one lock and is drawn in to the lock's middle towards the tip
  (`clump`), so the gaps between locks open towards the tips. The last 6 pictures are **curly** (`atlas.curly`): their
  strands wave in step with their lock (a ringlet's zigzag, 4.5 texels over 5–8 waves).
- **Value and highlights**: each card has its own value (`shade.cardVary` ±16 %: lock against lock) and each strand
  its own (`strandVary`, with the lock's shade in it). The roots are darker (`rootDark`). The R and TRT lobes are
  shifted along the strand by the strand's and the card's id (`shiftJitter`), so the highlight breaks up.
- **The crown**: the ribbon faces radially out over the skull and out from the head's axis below it. The crown's cards
  lie flat (test: 85 % or more face out from the skull).
- **Curly styles** (`isCurly`, the style's `cards.curl.amp` ≥ `curly.amp`): the curly pictures, narrower cards
  (`curly.widthK`), the full curl round the lock's line (`curly.curlK`), and the ribbon **twisting** with the curl's
  turn (a corkscrew, not a flat ribbon). Their lighting normal stays the outward one.
- **Flyaways** (`fly`): about 5 % of a pass's guides get a single stray hair. It leaves its lock part way down
  (`from`) and drifts out from the head and to one side (`out`, 6–22 mm by its tip), 3–9 cm long, on a 0.7 mm card
  (aLay.z 2) with one strand down its middle. Each pass has its own, drawn on high and ultra (`levels.fly`).
- **The hairline**: the cap's edge is broken into hairs. Each of its 1 mm strands has its own threshold on the scalp
  mask (`alpha.hairline` ±0.3), so hairs of different lengths run into the skin. Where the stripes are finer than a
  pixel they fade to their mean.
- **The normal**: the card's outward normal on both faces (`HAIR_CARD_NORMAL`).
- **The alpha with the TAA**: where the velocity is written (`VEL_OUT`, the TAA on), the dither moves each frame
  (IGN offset by `uHcFrame` × 5.588) and the cards write a low reactive value (`alpha.reactive` 0.12). The history
  averages the moving pattern into soft strand edges. Alpha to coverage where the target has samples is as before.
- **Low's own level** (`levels.1`, `solid`): a card a guide, 1.6× wide, its coverage cut hard (`alpha.solid` 0.3–0.48)
  into opaque locks with strand-cut edges, no dither. Drawn on the low tier within hairNear × `lowNear` (5 m), past
  that the painted hair. The tiers moved up one: ultra 4, high 3, medium 2, low 1, lowest 0 (`far`: at most level 2
  in the shells' reach).
- **Short hair as cards** (`short`, `scalpCapArrays`): a style without guides (short, and the beard look's hair) gets
  short cards over the cap, one layer a pass (as many layers as the level's cards a guide). There are 900 a layer,
  rooted area-weighted on the scalp. Each lies away from the crown's whorl (`whorl`), or along the groom's comb where
  brushed. It rises off the skin by `tilt` × (1 − lie) and curves back down. Its length is the groom's (±30 %), and
  each layer is further out (`lift`). Stubble (shorter than `minLen`, 8 mm) keeps the cap alone.

**Every style**: long, longWoman, bob, curly and ponytail get cards from their guides, flyaways and the new atlas;
curly gets its curly pictures and twisting cards; short and the beard look get short cards. test/hairCards.test.js
builds each one.

| Style | Before | Now |
|---|---|---|
| long, longWoman | a helmet: even cards, one value, crown fins | locks of their own value, gaps at the tips, broken highlights, flyaways, flat crown |
| bob | the same, ending at the chin | the same, locks ending at the chin |
| curly | flat ribbons waving round the lock | twisting ringlets from the curly pictures, narrower |
| ponytail | the tail's cards a guide each, even | locks in the tail, flyaways off it |
| short, beard look's hair | a painted cap of stripes | 1–3 layers of 900 short cards lying back from the crown over the cap |
| beard | shells | shells (cards for beards left; done in [FEAT-357](#beards-that-hold-up-feat-357)) |

**By tier** (Ines's long hair: 371 guides, 14 segments a card; short hair: 900 cards a layer, 3 segments):

| Tier | Level | Long hair | Flyaways | Short hair | Edges |
|---|---|---|---|---|---|
| ultra | 4 | 1113 cards + cap (≈ 36 k triangles) + 20 % fine strand cards | ~63 | 3 × 900 (16 k triangles) | coverage or the moving dither |
| high | 3 | 742 + cap (≈ 25 k) | ~49 | 2 × 900 | the same |
| medium | 2 | 371 × 1.45 wide + cap | none | 900 | the same |
| low | 1 | 371 × 1.6 wide, opaque, + cap, within 5 m | none | 900 | cut hard, no dither |
| lowest | 0 | painted | — | painted | — |

Building takes 30 ms (short) to 115 ms (curly) in node the first time a head and a look meet. Per pixel it is one
atlas fetch and two Gaussians a light, as before.

**The WebGPU path** (`hairCardNode`) is in step: per card and strand value, darker roots, the highlight's shift,
flyaways, the hairline in hairs, and low's hard cut. Its dither stays still (no TAA on that path). Its normal is the
one three's node path gives.

**Bench, before and after** (the lead shoots):
- **rig-face high**: before, a smooth helmet, a fuzzy crown band and a ragged hairline. After: locks of different
  values with darker gaps towards the tips, strands visible in them, a few curved flyaways, the crown flat, the hairline
  in hairs, a broken highlight along the strands, edges settling soft when still.
- **rig-face low**: before, see-through combs with stair steps at the parting. After: fewer, wider, opaque locks with
  strand-cut edges over the cap.
- **rig-face ultra**: as high, with a third layer, more flyaways and the fine strands over them.
- **teaser-team**: the team is in the shells' reach, so level 2 (as old level 1) with the new atlas and values. A
  little more texture in their hair, nothing else.
- **coats**: unchanged (coatCards.js is apart).
- **human.html** (the man): short strands lying back over a dark cap, the outline broken.

**The edge without sparkle** (WP-AGESKIN2; `hairCards.json alpha.edge`): the lead's shots showed a noisy, sparkly,
aliased edge where the fringe's cards meet the forehead and the temples and along the hairline, on grey and on brown
hair, on both paths. Four causes, four fixes, the same on WebGL (`hairCardMaterial.js`) and WebGPU (`hairCardNode`):

| Cause | Fix |
|---|---|
| Each strand's own highlight shift (the atlas's id, `shiftJitter`) flipping from pixel to pixel where the strands are finer than a pixel | the id faded to the lock's mean as the atlas's texels a pixel go from `fade[0]` to `fade[1]` |
| A strand's faint edge (low coverage) lit as a whole strand: every surviving fragment carried the full highlight | the highlights × smoothstep(`spec`) of the fragment's own coverage |
| The lobes as sharp where the strand turns within a pixel (WebGPU's tangent comes from the screen's derivatives, noisy at a card's edge) | specular anti-aliasing: β widened to sqrt(β² + (`aa` × |fwidth(T)|)²) |
| Without the TAA (WebGPU, or the TAA off) the still dither's lone pixels at partial coverage | the coverage sharpened by smoothstep(`sharp`) before the dither (with the TAA the moving dither is averaged as before) |

**The hairline without speckle** (WP-AGESKIN3; `hairCards.json alpha.edge.crisp`): after WP-AGESKIN2 the lead's WebGL shot
at 0.5 m still showed the grey hair's edge at the forehead and temples as a salt-and-pepper of single pixels. human.html's
default WebGL frame has MSAA (the stage's canvas is antialiased; on high and ultra the skin SSS draws into a 4-sample
target), so the cards went through alpha to coverage with their coverage as it was, and the GPU (D3D through ANGLE)
dithers a partial coverage over a fixed screen pattern of samples and pixels: every faint strand and every partly covered
patch of the fringe a still speckle, which no TAA averages. The coverage is now sharpened to its own pixel first
("sharpened alpha to coverage"): `clamp((a − mid) / max(fwidth(a) × px, 1e-4) + 0.5, 0, 1)`, so a pixel is wholly in or
out of a strand except across the strand's edge, where the samples antialias it. It is applied with MSAA always and,
without MSAA, where there is no TAA (before the still dither, which then works on the edges only; the WebGPU port,
`hairCardNode`, the same). Brown and grey hair take the same path (the grey is the groom's colour, sim/groom.js); grey
showed it more against the skin. A side effect: the mixed hair-and-skin pixels at the hairline now mark the skin SSS's
mask (render/skinSSS.js, the skin's alpha below 0) as one surface or the other coherently, not pixel by pixel.

**Soft strands again** (WP-HAIRSOFT; `hairCards.json alpha.edge.crisp.soft`, `cap.open`): the lead's shot after it (75 at
0.5 m, WebGL) had no speckle, but short grey hair read as hard, chunky, opaque white shards with jagged outlines and dark
gaps of scalp between them. Sharpened whole, every partly covered pixel *inside* a card (where the strands are finer than
a pixel and the atlas's mips average them) went all in or all out at `mid`. Two changes, both paths
(hairCardMaterial.js, tslLook.js `hairCardNode`):

- A card's ramp is at least `soft` (0.5) of alpha wide: `clamp((a − mid) / max(fwidth(a) × px, soft) + 0.5, 0, 1)`
  (`uHcAlpha.z`). Where a strand's own edge is resolved (its alpha changing faster than `soft` a pixel) the ramp is the
  pixel's, as before; inside a card the coverage stays partly covered (see-through strands), and a faint edge, under
  `mid − soft / 2` (0.1), is still empty, so the faint strands' speckle stays away. The cap (its broken hairline) and the
  single strands (flyaways, brows: `aLay.z` 1 and 2) keep the pixel's ramp.
- **The cap under short hair** was shaded as the innermost layer under a full head of long hair (the self-shadow's layer
  and strand terms, the indirect × `self.ao`) in the roots' darker colour: a dark hole between short cards. Now its layer
  (`aLay.x`) is `cap.open.layer` under hair of `open.len[0]` (3 cm) or shorter, none from `open.len[1]` (12 cm), and its
  colour is drawn from the root towards the tip by `tint` × that share (operator/hairCards.js `capOpen`, `capInto`):
  the gaps read as the hair's roots. Long hair's cap is as before.

**The scalp hair whole close up** (WP-SCALPHAIR, FEAT-289; `hairCards.json cap.spec`, `cap.stripes`, `short.edge`): the
lead's shot of `human.html?dress=gym&dist=0.6` (the default man, short hair, medium's level 2: the cap, one layer of short
cards and the shells) showed the hair as separate flakes with a pale scalp between them and a speckled hairline, and the
same head with `&cold=1&bodyHair=1` darker and fuller. What it was, against the code:

| Seen | Cause | Now |
|---|---|---|
| A pale scalp between the flakes | The cap took the strands' two highlights whole (`hcSpecK` 1) on one smooth surface, each of its strands the same shift: its R lobe, white and ~10 × the dark hair's diffuse, lay as a broad even sheen over the crown, between the cards a pale shiny patch. The cap itself is opaque over the whole scalp (measured on the ICT head: 513 of 545 cm² at ≥ 0.8) | its share of the highlights `cap.spec` (0.15: it is the roots under the cards), each of its strands its own shift (`hcSid` the stripe's hash), both paths (`uHcAlpha.w`; tslLook.js `alphaI.w`) |
| A speckled, ragged hairline | the cap's edge cut into 1.1 mm stripes (4–5 pixels at 0.6 m), each its own threshold: a comb of square teeth; the short cards rooted at the hairline as long and wide as the crown's, a wall of flakes over the bare forehead | the cap's strands `cap.stripes` 2200 a metre (~0.45 mm, 2 pixels at 0.6 m; fading to their mean further off, as before); the short cards rooted towards the hairline shorter (× `edgeLen` 0.4) and narrower (× `edgeWidth` 0.55) by the scalp mask at the root (`short.edge` 0.3–0.98: on the ICT head the cards within about a centimetre of the hairline), no extra random draw |
| Different hair on two loads, and with `&cold=1&bodyHair=1` | not the seed (`cardSeed` is the style base's groom key, no body zones) nor the cache (keptOnIct's key has the groom's key, regions, zones, guides, seed, style, bones and the head's inputs; hairW's the whole worker job): the shot was taken at `faceLab.ready`, the fourth frame, while "sculpting…" still showed. The shells come from the hair worker or, on a later open, the figure cache, so the fourth frame had them or not by how fast that answered: without them the cap and one layer of cards, with them darker and fuller | `faceLab.ready` is set once the figure has settled (`faceLab.times.settled`: his head on, no hair or drape being made, his clothes on) and two frames drawn since, at most `&readyWait` s (60) after the fourth frame; `faceLab.settled` says which; `faceLab.times.ready` is still the fourth frame's time |

The program's key changes with the patch (hairCardMaterial.js, a line in it); the hair cards are not in
test/fixtures/webglMaterials.json. The cached hair (figure cache 'hairIct') builds afresh: hairCards.js and its rules are in its
code's hash. **Tests:** test/scalpHair.test.js.

**Soft hair, not dither and flakes** (WP-SCALPHAIR2, FEAT-289; `hairCards.json alpha.blend`, `cap.fine`, `cap.spec`,
`shade.trtTint`): the lead's shots after WP-SCALPHAIR (`human.html?dress=gym&dist=0.6` and `?age=75&dist=0.5`, WebGL2,
ANGLE on D3D11, Radeon 780M, medium) looked the same: the hairline a band of dark (grey hair: white) single-pixel speckle,
the cards a grainy dither, the crown pale tan flakes with dark gaps. What it was, against the code:

| Seen | Cause | Now |
|---|---|---|
| Speckle at the hairline and the fringe, grain inside the cards | The editor stage (render/stage.js, human.html's renderer) draws to its antialiased canvas with no TAA (no velocity hook: `hcTaa` 0). So the cards' coverage went to alpha to coverage, which D3D11 through ANGLE resolves over a fixed screen pattern (without MSAA the still dither, `hcIgn`, does the same): every partly covered pixel a lone dark or light one, whatever came before it. WP-AGESKIN3 sharpened the coverage (the speckle moved to the cap's hairline and the small cards), WP-HAIRSOFT softened a card's inside again (the grain came back inside) | On WebGL2 where the TAA does not write the velocity (`blendsEdges`: the stage, the labs, the game with its TAA off) each draw of the hair cards, the cap, the brows, the beard's and body hair's cards, the shells and the fine strand cards is alpha-blended by its coverage (`edgeDraw`: src alpha over, alpha to coverage off, set in the mesh's onBeforeRender, which three runs before the draw's state; no program change), the cards' coverage as it is (`uHcMsaa` 2: no sharpening, no dither). Drawn after everything opaque (`renderOrder` `alpha.blend.order`: the cards with the cap first in their index, then the shells over them), the depth written. With the TAA writing the velocity, as before; WebGPU keeps its still dither |
| The cap's hairline a comb of single pixels | Its strands (`cap.stripes` 2200 a metre, ~1.4 pixels at 0.6 m) each kept its own threshold, value and highlight shift until under ~0.6 pixels a strand (`1.6 − fwidth`): at 0.6 m each pixel its own random cut | Those fade by the pixels a strand covers, none at `cap.fine[0]` (1.5), whole from `cap.fine[1]` (4): further off a soft edge by the scalp mask (the cards draw the hairs), from ~0.35 m in the hair-by-hair edge (both paths) |
| Pale tan flakes on the crown, dark gaps | The TRT lobe was tinted by the square root of the hair's colour: a dark brown (linear ~0.05) gave ~0.22, about 20 × its diffuse in the key light, on every card facing it (a card's strands one tangent: the whole card lit, a plate); the cap between took 0.15 of the highlights | The TRT tinted by the colour itself (`shade.trtTint` 1: through the strand and back, absorbed twice): a dark brown's sheen dark brown, a grey's ~30 % less; the cap's share `cap.spec` 0.3, the cards and the cap near one value (both paths) |

The hair card program's key changes with its patch (a line in it); not in test/fixtures/webglMaterials.json; the shells'
program is unchanged (only its draw state). Bench shots that change: every WebGL2 stage close-up of hair (human.html, the
Rig's face test, the rig close-ups): softer edges, darker dark hair. **Tests:** test/scalpHair2.test.js. Limits:
[known-limitations](../known-limitations.md) (the blended hair's order).

**Strands from the guides, edges by MSAA** (WP-HAIRSTRANDS, round 386; [FEAT-463](../../plans/PLAN.md#feat-463) stage 1
with [FEAT-289](../../plans/PLAN.md#feat-289); `src/operator/scalpStrands.js`, `hairCards.json strands`): what a reference
web bust does (real instanced strands from guides, a hash cut along the strand resolved by 4× MSAA, no blending, no TAA, the
skin dark under the hair), done for the close-up short hair. After WP-SCALPHAIR2 the crown's plates were gone but the
silhouette and the hairline stayed a band of single-pixel speckle; a third try that faded the shells' cells to their mean gave
flat shingles and a plastic helmet and was not merged.

*Was there MSAA?* (the code, as it was):

| Path | What draws the frame | Samples |
|---|---|---|
| WebGL2, low and medium | `render/stage.js:93` `new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })`, drawn straight to that canvas (`stage.js:341` `r.render(scene, camera)`) | the canvas's (antialias): yes |
| WebGL2, high and ultra | the skin SSS's target (`render/skinSSS.js:238` `samples: 4`), then its output pass to the canvas | 4: yes |
| WebGPU, low and medium | `render/gpuPath.js:105` `new W.WebGPURenderer({ canvas, antialias: params.antialias ?? true, … })` (`stage.js:632` passes `antialias: true`) | 4 on the canvas: yes |
| WebGPU, high and ultra | the skin SSS's scene pass, `render/tslSkinSSS.js` `pass(scene, camera, { samples: 0 })` | **none** |

So on WebGL2 (the lead's shots) the frame had MSAA: the speckle was not missing samples but what the hair asked of them. The
cards' partial coverage through alpha to coverage, which D3D11 through ANGLE resolves over a fixed screen pattern
(WP-AGESKIN3, WP-SCALPHAIR2), and per-pixel hashes (the cap's strands, the shells' cells) a pixel or so wide. Blending
(WP-SCALPHAIR2) hid the pattern but not the per-pixel hashes at the edge. `hairCardMaterial.js cardMsaa` reads the samples
right (the target's `samples`, else the context's `antialias`). human.html's view is drawn at `pixelRatio: 1` (human.html
301): on a screen of higher density the browser scales it up (soft, not speckle). On WebGPU the close-ups on high and ultra
had no MSAA at all: now `skin.json sss.stageSamples` (4) on both paths' SSS frames (WebGPU's depth texture is then
multisampled; three reads it by `textureLoad`).

*What is drawn now* at the close rung (within `strands.near`, 1.6 m of the reference view; the hair cards' levels 2-4, so
medium too, whose groom is at shells there) for short hair on his ICT head (`HairRig.ensureScalpStrands`, `strandsWanted`):
- **Strands** (`scalpStrandArrays`): each rooted on the scalp where short hair grows (`hairCards.js shortTris`,
  area-weighted by the groom's density), following its nearest short guide (`hairBuild.js shortGuideArrays`, the strands'
  editor's edits in them): the guide's shape from its own root, its tip pulled to the guide's line (`clump` ×
  t^`clumpPow`: the strands round a guide a clump), as long as the groom is there (± `lenJitter`, shorter towards the
  hairline by `short.edge`), waved sideways (`wave`), a share standing off (`stray`), a share darker (`dark`). Colours the
  groom's root and tip, the roots darker (`shade.rootDark`), its value by its seed (`shade.cardVary`); the roots deep in the
  self-shadow (`layer`). One ribbon a strand, turned 45° between the scalp and its side (alternating: seen face-on from
  outside and at the silhouette), its lighting normal the outward one, its tangent cross(normal, side) along the strand.
  Kept off the skull and over the cap (`lift` 1.5 mm over the cap's 1.2).
- **Drawn opaque** (`hairCardMaterial.js` strand branch, aLay.z 3; `tslLook.js hairCardNode` the same by selects):
  across the ribbon the alpha is 1, the tip thinned by a hash cut along the strand's own length (`tip`: from 0.6 of it, 28
  cuts), never a screen-space dither; `strandDraw` draws it unblended and without alpha to coverage, so its edges are
  the triangles' own, resolved by the frame's samples. Its width is floored to `minPx` (0.8) pixels of the reference view
  each frame (`strandWidthK`, the material's `uCardW`): the samples always see a strand.
- **Shadows**: by the cards' depth material (`render/cardShadows.js hairCardDepth`, a strand whole) and in the deep
  opacity map (`hairDomCaster`); on WebGPU by the port's `castShadowPositionNode`.
- **The scalp under it dark**: the cap (the scalp's own triangles lifted 1.2 mm, its opacity the groom's density inside the
  hairline) darkened by `cover` (0.55; WP-HAIRSTRANDS2: 0.15, the cap drawn as the strands' mass, below) × that opacity, and its share of the highlights with it (`uHcStrand.w`, set only
  while the strands are drawn): no pale scalp between the strands. In the hair material, not the skin's program (bodyFix is
  at its limit): the skin past the cap (a forehead under a fringe) is darkened by the strands' shadows only.
- **What it replaces there**: the short cards (the clump drawn to its cap only) and the scalp's shells (`shells[0]`; the
  beard's own shells and cards stay). Further off, the cards and shells as before (detail by distance, no switch).
- **The blend** (WP-SCALPHAIR2) is kept for what still has a partial coverage (the cap's hairline, the brows', beard's and body
  hair's cards, the farther rungs' cards and shells): there it is the only way past ANGLE's pattern. It does not touch the
  strands: they never blend and draw first (`HAIR_ORDER.strands` 0, before the cap's 1 and the shells' 2), the blended cap
  depth-tested behind them.

| Level | Strands (260 guides) | Triangles | Draws |
|---|---|---|---|
| medium (2) | 14 a guide: 3640 | 29 k | 1 + its shadow (the short cards' and shells' draws gone) |
| high (3) | 22: 5720 | 46 k | the same, and the deep opacity map |
| ultra (4) | 30: 7800 | 62 k | the same |

Built on this thread the first time a head and a groom meet (~20-40 ms estimated: a nearest-guide search over 260 roots a
strand), kept with the ICT rest head and between opens (figure cache 'hairIct', its sources with `scalpStrands.js`). Per
pixel: the card's shading with one hash, no texture read. The programs: the hair card program's key changes (a line in its
patch); not in test/fixtures/webglMaterials.json. **Tests:** test/hairStrandsClose.test.js. Limits:
[known-limitations](../known-limitations.md) (long hair keeps its cards at the close rung; the skin past the cap).

**Bench shots that change**: every close-up of short hair on the stage within 1.6 m (human.html `?dress=gym&dist=0.6`,
`?age=75&dist=0.5`, the Rig's face test, rig-face): the crown and the hairline as strands over a dark cap, on WebGL2 and
WebGPU, any tier from medium; on WebGPU high and ultra the whole close-up now antialiased (the SSS frame's MSAA).

**Hair, not a black cap** (WP-HAIRSTRANDS2, round 401; [FEAT-463](../../plans/PLAN.md#feat-463); `hairCards.json strands`
`capUnder`, `hairline`, `cover`). The lead's shots after WP-FACEFOLDS (human.html `?expr=frown&dist=0.5&age=70`,
`?expr=disgust`, WebGL2, the default man's short dark hair) showed the hair as a flat black sheet, a helmet, with a hard
jagged edge across the forehead and temples and a few pale strands standing out of it. The causes:
- *The black sheet was the cap.* At 0.5 m the strands (3640-7800, a root floored to 0.8 px) cover about half to one layer of
  the scalp, so most of the hair seen is the cap under them, and the cap was shaded as the innermost roots: the roots'
  colour × (1 − `shade.rootDark`) × (1 − `cover` 0.55 × its opacity), the deepest self-shadow (its depth 0, so
  `self.strand` on top of its layer) and its highlights × 0.45 of an already small share: a dark brown came to ~0.007
  albedo, unlit: black. Grey at 70 is mixed evenly into the groom's colours (`sim/groom.js`: the tips 0.34, the roots 0.22
  of the way to grey), but against the black only the strands at the silhouette, the strays and those catching the R lobe
  showed it: a few pale strands.
- *The hard, jagged edge* was the cap's: its opacity is the scalp mask per vertex through a ±0.12 step, and its per-strand
  threshold fades out where its stripes are finer than a pixel (`cap.fine`: all of 0.5 m), so its outline followed the ICT
  head's triangles. The strands began only at triangles whose mask is over 0.3 (the short cards' rule), cut along whole
  triangles too: a band of bare black cap at the forehead and temples.

Now, only where the strands are drawn (the close rung: `uHcStrand.z` 1, set with `.w` by `HairRig`; further the cap as
before), the cap is their mass (`hairCardMaterial.js` cap branch; `tslLook.js hairCardNode` by selects, no new vertex output):
- its colour the strands' from root towards tip (`capUnder.tip` 0.5; the cap's `aTip` is now the groom's tip, its
  `aRoot` as before), darkened only by `cover` 0.15 × its opacity;
- shaded as a strand `capUnder.depth` (0.6) of the way out (the self-shadow and the indirect's ambient occlusion), with
  `capUnder.spec` (0.6) of the two highlights along its comb: the light runs along the mass as along the strands. On WebGPU
  the cap's tangent comes from the screen derivatives of its comb's stripes (square to them), not the card's v (0 all over
  the cap: it had no tangent);
- its edge at `capUnder.mid` ± `capUnder.noise` × a two-octave value noise on its own place (`hcVN`, `capUnder.scale`
  150 and 410 cycles a metre: ~7 and ~2.4 mm), over a ramp of ± `capUnder.soft`: uneven, not the triangles', and soft where
  it is blended (WebGL2's stage: the skin shows through).
- The strands are rooted from triangles whose mask is over `hairline.from` (0.12), each root kept where a draw is under
  smoothstep(`edge`, its mask + (noise − 0.5) × `hairline.noise`) (`scalpStrands.js hairlineKeep`, `edgeNoise` at
  `hairline.scale` 140 cycles a metre), else drawn again (up to `tries`: the count kept), and narrower towards the edge
  (× `hairline.width` at `edge[0]`): fine strands thinning out unevenly over the skin. Strays fewer and nearer (2 %, 3 mm).
Cost: the cap's fragments two value noises (16 hashes) at the close rung; no new uniform (`uHcStrand.z` was free), no new
vertex output. The hair card program's key changes (a line in its patch). **Tests:** test/hairStrandsEdge.test.js,
test/hairStrandsClose.test.js. **Bench shots that change:** human.html `?expr=frown&dist=0.5&age=70`, `?expr=disgust&dist=0.5`,
`?age=75&dist=0.5`, `?dress=gym&dist=0.6`, on WebGL2 and WebGPU, medium to ultra: the short hair the hair's own colour with
a sheen along it, grey evenly through it at 70, the hairline and temples soft and thinning; past 1.6 m unchanged.

**The hairline in metres** (WP-HAIRLINE, round 409; [FEAT-463](../../plans/PLAN.md#feat-463); `hairCards.json strands`
`hairline`, `capUnder`, `hug`; `operator/hairline.js`). The lead's shots after WP-HAIRSTRANDS2 (human.html
`?expr=frown&dist=0.5&age=70`, `?dist=0.9&age=75`, `&age=90`, WebGL2's blended stage) still showed the hairline over the
forehead and temples as a clean, hard-cut curve (no thinning band, no lone hairs, no skin through it), and a fringe of
long straight strands standing out round the cap's outline at the temples and sides. The causes:
- *The edge was ~1.3 mm wide.* The scalp mask goes from 0 to 1 over ±8 mm of height (`hairStyles.json hairline.soft`), the
  cap's opacity is that mask through `cap.edge` (~5 mm), and the close cap's edge was that opacity again through
  ± `capUnder.soft` round `capUnder.mid`: ~1.3 mm of height, interpolated between the ICT head's vertices ~6 mm apart at the
  hairline. Its noise (± 0.175 of the opacity) moved it by ~0.5 mm. At 0.5 to 1 m (0.6 to 1.2 mm a pixel) a hard line along
  the triangles; on the paths that sharpen the coverage (WebGPU's dither, WebGL's alpha to coverage) any ramp is cut at
  `crisp.mid` anyway. Blending did take effect; there was nothing to blend.
- *The strands stood on the skull field.* They were kept off `hairStrands.js skullField` (each bin the furthest vertex of it
  and its neighbours'), which stands 7-9 mm over the skin at the temples and sides (1-3 mm on the crown): their roots were
  pushed out there and their tips stood 9-11 mm over the skin, a sparse fringe floating outside the cap's outline (not the
  strays, nor the cards: the short cards are not drawn at the close rung).

Now:
- `hairlineDist(h, m, o)`: metres inside the hairline (+ inside): the built-in line's height over the point divided by the
  line's slope round the head (square to it at the temples' corner), a painted grow's own distance where lower (a bald patch,
  round the ears), the temple corners moved back by age (`hairline.recede`: `mm` × smoothstep(`years`) round `az`; the
  groom keeps the man's stored age, `resolveGroom`'s `age`), and a coarse value noise (± `hairline.noise` m at
  `hairline.scale` cycles a metre: small peaks along it). The same for the cap's vertices and the strands' roots.
- The cap's vertices carry it in `aCard.x` (the along-the-card slot the cap never used: no new vertex output). Under the
  strands (`uHcStrand.z` 1) its coverage is smoothstep(`capUnder.band`, that + two finer noises, `capUnder.noise` m at
  `capUnder.scale`), broken into streaks along its comb (`capUnder.streak`: a value noise squeezed across the comb, each
  streak its own threshold within ± `soft`), faded to the plain ramp where a streak covers under `px` pixels (detail by
  distance): on the blended stage it fades to the skin over ~12 mm, on the sharpened paths it thins out in short streaks
  along the hair, not along a line. `hairCardMaterial.js` and `tslLook.js hairCardNode` alike.
- The strands are rooted area-weighted over the triangles from the grow `hairline.from` (`shortTris`'s `flat`: not weighed by
  the mask as well), none in front of `hairline.front`, each kept by `lone` + (1 − `lone`) × smoothstep(`band`, its distance
  + a finer noise), shorter (× `len`) and finer (× `width`) towards `band[0]`: at ultra ~10 lone hairs in front, a ramp of
  roots over ~8 mm (`scalpStrands.js hairlineKeep`, `hairlineIn`).
- `hug`: each strand's points are held between the skin (the head's own radius by direction, `skullField(…, 0)` without
  the neighbours' growth, less its error at the root, the root lifted along its normal over the cap) and `out` [at the band,
  inside] m over it (+ `stray` m at a stray's tip): the tips ~3-5 mm over the skin, lying with the hair's flow close to the
  head. `strands.lift` 1.5 → 1.8 mm (the roots ~0.5 mm over the cap, not pushed out to the skull field).
Cost: the close cap's fragments three value noises (24 hashes, was two); building, one more radius field a head (one pass
over its vertices). **Tests:** test/hairStrandsLine.test.js, test/hairStrandsClose.test.js (none far over the cap).
**Bench shots that change:** human.html `?expr=frown&dist=0.5&age=70`, `?dist=0.9&age=75`, `&age=90`,
`?expr=disgust&dist=0.5`, `?dress=gym&dist=0.6` on WebGL2 and WebGPU, medium to ultra: the hairline a band thinning out with
a few lone hairs, the temples' strands on the head, the temple corners back a little at 75 and 90; past 1.6 m unchanged.

**The hairline feathered, the brows of hairs** (WP-BROWHAIRS, round 423; [FEAT-455](../../plans/PLAN.md#feat-455)). The lead
still saw a straight cut where the hair stops, and painted brows. Now the band is ~18 mm (`hairline.band`, `capUnder.band`
[−3.5, 14] mm) with a more irregular line (± 3.5 mm at 32 cycles a metre). The temple corners recede up to 9 mm by age and
the middle comes forward by up to 4 mm (`recede.peak`, `hairline.js peakOf`: a widow's peak). Every 20th strand of each
prefix is a fine, short, pale vellus hair on the bare skin up to 13 mm in front of the line (`hairline.vellus`,
`scalpStrands.js vellusTris`; `aLay.w` 0.4 marks them). While the brow cards are drawn, the skin's painted brow band under
them is a faint shade (`operator/browPaint.js`: the ICT head's own brow colour slots of `uFX`, no shader code). An old man's
brows are fewer, salt and pepper, with wiry strays (`hairCards.json brows.wiry`, ageLook.json `brows.grey`). In full:
[brows of hairs, soft folds, a feathered hairline](age-and-skin.md#brows-of-hairs-soft-folds-a-feathered-hairline-wp-browhairs).

#### The vellus hairs and the brows' strays not black specks (WP-HAIRSPECKS)

Round 425 ([FEAT-455](../../plans/PLAN.md#feat-455)). The lead's shots after WP-BROWHAIRS (human.html
`?expr=frown&dist=0.5&age=70&quality=ultra`, `?dist=0.9&age=90&quality=ultra`, WebGL2) showed three faults, each with its own cause:
- **The vellus hairs were near-black specks.** They were shaded as scalp roots. Their layer was the roots' 0.15: the self-shadow
  `exp(-1.1 × (1 − lit × 0.5))` on the direct light, the indirect × `self.ao` 0.5. The shader took `shade.rootDark` off their
  roots, a share took `dark.k`, and their colour was only 45 % of the way to a mid brown. Together that is ~5 × darker than the
  skin round them. Now a vellus hair is the outer layer (`hairline.vellus.layer` 1), never of the darker share nor a painted
  zone's root shade, and the shader leaves its root as it is (`rootDark` only where `aLay.w` is 1, WebGL and WebGPU). Its colour
  is `pale` 0.85 of the way to `paleCol` (a light skin), or to his own skin × `skinLift` where his ICT head has one
  (`scalpStrands.js vellusSkin`, applied by `hairGroom.js` to a geometry of his own that shares the other attributes). It is
  thinner (`width` 0.3: about a quarter of a pixel at 0.5 m, the MSAA samples' share, so almost see-through) and lies flatter
  (`lift` 0.2 mm, `out` 0.4 mm).
- **The brows' wiry strays were black dashes.** They stand up to 3 mm off the skin and are about a pixel wide. In the depth
  buffer that is a step the screen's AO (GTAO, its normals from the depth, a 0.45 m radius) reads as a deep crease, on the hair
  and round it. The brow cards lie on the skin and are spared. The brows now draw without writing the depth (`onBeforeRender`
  turns the shared material's `depthWrite` off and `onAfterRender` puts it back). The AO under them is now the skin's, so the
  strays are lit like the brow cards.
- **A dark strip behind the hairline.** The cap under the strands is their dark mass: the roots' colour × (1 − `rootDark`),
  darker by the cover, its self-shadow at `capUnder.depth`, an inner layer. Across `capUnder.band` only its coverage faded, so
  where the strands thin out (their coverage lags their density: they are shorter and finer there too) that dark mass showed
  through. Now that darkening fades with the coverage (`hcOpen` = 1 − the ramp: the colour, the cover, the depth, the layer and
  the AO). In the band the cap is the hair's own colour over the skin. Both paths (`hairCardMaterial.js`, `tslLook.js`).
- **The fringe's tips in a line** (at 90). A strand combed forward over the hairline is shortened (its shape from the root) so
  its tip comes forward of its root by no more than `hairline.over`: 2 mm for a root at `band[0]`, 20 mm from `band[1]`, less
  by up to `overJitter` 0.6 of that by the strand's seed (`scalpStrands.js overhangK`). The tips then feather with the roots.
  Strands combed back are not touched.

Data and the hair material only: the skin program is untouched (operator-v31 kept). **Tests:** test/hairStrandsLine.test.js
(the WP-HAIRSPECKS tests), test/hairStrandsClose.test.js, test/hairStrandsEdge.test.js. **Bench shots that change:** human.html
`?expr=frown&dist=0.5&age=70`, `?dist=0.9&age=75`, `&age=90`, `?expr=disgust&dist=0.5` on high and ultra, WebGL2 and WebGPU
(the vellus hairs pale and faint, the band behind the hairline lighter, the fringe's tips feathered; the brows' strays on WebGL2
with the AO on). Past 1.6 m nothing changes.

**Left**: strands as line geometry on ultra (the fine strand cards, 20 %, stand for them); beards as cards (done:
[FEAT-357](#beards-that-hold-up-feat-357)); the far-face bake does not read the cards; on the WebGPU path, the moving dither and the outward normal on
back faces.

**Files:** `src/operator/hairCards.js`, `src/operator/hairCardMaterial.js`, `src/operator/scalpStrands.js` (WP-HAIRSTRANDS), `src/operator/hairline.js` (WP-HAIRLINE), `src/operator/hairGroom.js` (the level by
distance on low, `uHcSolid`), `src/render/tslLook.js`, `src/render/quality.js` (`figureLadder.hairCards`),
`src/files/rules/hairCards.json`. **Tests:** test/hairCards.test.js (the levels, every style, the crown, short hair,
the atlas's locks and curls, the material), test/groomFigure.test.js (low's opaque cards), test/ictHair.test.js.

### Beards that hold up (FEAT-357)

The user, 2026-12-25: "no try to make AAA now". The head's hair became cards with WP-HAIR2; the beard was still
shells over the ICT head's skin (`hairStrands.js ictBeardArrays`), its line on the cheeks and the neck a shell's outline
4 mm soft, and the wet highlight on hair cards could still reach about 3.2 × the dry one.

**What it is now** (`src/operator/hairCards.js` `beardCardArrays`, `beardFollow`, `beardFlow`; `src/operator/hairGroom.js`
`ensureBeardCards`, `beardCardsAt`; numbers in `src/files/rules/hairCards.json` `beard` and `hairStyles.json` `beard`):
- **The styles** (`hairStyles.json beard.styles`, `sim/groom.js BEARD_STYLES`): clean, stubble, short (8 mm), full
  (2 cm) and a **moustache** (1.3 cm, `zone: moustache`: only the upper lip between the corners, a little lower at
  them, `beard.moustache`; `hairBuild.js beardZone`, the sculpted head's shells too). The editor's Beard choice, the
  face test's, the assistant's `setAgentLooks` and the crowd (`personLooks.json beard`: short 1.5, moustache 1 by
  weight) offer them. Since WP-MOUSTACHE the moustache is a groom of its own with its styles (handlebar, walrus, horseshoe,
  Fu Manchu, chevron, pencil; the old one is plain): [below](#the-moustache-a-groom-of-its-own-wp-moustache).
- **Cards and strands from the groom**: rooted on the ICT head's own skin where the beard grows (`ictBeardMask`, the
  style's zone), area-weighted by the density, resampled where the groom is brushed thin; each a lock from the strand
  atlas (`beard.width` 4.8 → 2 mm, 3 segments), so the beard gets WP-HAIR2's look as it is: locks and per-strand value,
  darker roots, broken R/TRT highlights, the TAA-aware dither, the ragged tips. On high and ultra single strands on thin
  cards (aLay.z 2, `strandWidth` 0.6 mm) over them. The beard's shells stay under the cards as a layer of density.
- **The face's flow** (`beardFlow`, `beard.flow`): down; outward at the jaw from the chin's sides (`out`, by |x| over
  `outFrom`); forward under the jaw (`under`); the moustache outward from the philtrum (`moOut`). Each card rises off the
  skin by `tilt` × (1 − lie) and curves back to it (`droop`), less over the jaw's edge (`flare`: the beard's volume
  there, not hugging the jaw). The groom's comb where brushed; the curl a sideways wave.
- **By the lips**: a hair is no longer than 0.7 × its room to the lips (`lipDistance`), so none lies over the lower lip
  and an open mouth stays open; the moustache may hang `lipOver` (2.5 mm) over the upper lip (it moves with that lip).
- **The soft line** (`hairStyles.json beard.edge`): the mask falls off across the line on the cheeks and under the jaw
  over `band` (14 mm, 0.6 of it inside; under the nose only the 4 mm soft width, the moustache's top stays crisp). Out to
  it the density goes as mask^`pow` (1.6) and the length to `lenMin` (0.4): fewer and shorter hairs, for the shells and
  the cards. Test: the band holds under half the hairs a square metre of the inside, at under 0.8 their length.
- **With the jaw and the lips**: each card is hung on its root's triangle (its corners and barycentre) with its vertices,
  side and normal in that triangle's frame. `beardFollow` puts it on the head as drawn now (its identity, the expression
  shapes of speech and of faceLife.json's emotions) when the drawn positions change, so the roots stay on the skin and
  the cards turn with it (the chin's hairs turn when the jaw opens). Skinned as the triangle's nearest corner.
- **Stubble**: its shells and the painted stubble as before; close up on high and ultra 1.5 × the counts of very short
  cards (1.6 → 0.7 mm wide, 0.8–1.3 × its 2.5 mm).
- **The wet highlight capped** (`shade.wetMax` 1.6, `hairCardMaterial.js cardWetPeak`): wet, the R lobe narrows (1 +
  wet) and its gloss rises (`fur.json wet`, at most 1.6), so its peak reached 3.2 × the dry one; each lobe's peak is now
  at most `wetMax` × the dry one, for the beard's cards and the head hair's alike, on WebGL and WebGPU.
- **The WebGPU path**: the cards share the head hair's material, so `tslLook.js hairCardNode` draws them; its lobes
  carry the same cap.

**By tier** (a full beard, 268 cm² of skin with the neck; a short beard the same counts; a moustache ~5 % of them; the
shells, 3038 triangles × their layers, under the cards wherever they are drawn):

| Tier | Level | Full or short beard | Moustache | Stubble | Draws |
|---|---|---|---|---|---|
| ultra | 4 | 1600 cards + 420 strands (16 k vertices, 12 k triangles) | 84 + 22 | 2400 short cards (14 k triangles) | +1 |
| high | 3 | 1100 + 260 (11 k vertices, 8 k triangles) | 58 + 14 | 1650 | +1 |
| medium | 2 | 520 cards (3 k triangles) | 27 | none (shells) | +1 |
| low | 1 | 340 opaque cards within hairNear × lowNear | 18 | none | +1 |
| lowest | 0 | painted | none | painted | 0 |

Building them takes 13–37 ms in node the first time a rest head and a groom meet (kept with the rest head). Following
the head costs about 0.5–0.9 ms a frame on the CPU for a talking full beard on ultra (the drawn cards only; nothing when
the face is still).

**Bench shots that should change**: rig-face only if its figure has a beard (Ines has none: unchanged). Shots with
bearded men near: teaser-team (if one of the team has a beard, level 2 at their distance: 520 cards over the shells),
and crowds with `personLooks` people (a few more short beards and moustaches, drawn as before at their distance).
human.html with Beard set (`?quality=high&head=ict&dist=1`): a full beard as locks with a soft line on the cheeks and
neck, the moustache over the lip, following the mouth.

Beards beyond the styles (a goatee, a chinstrap, sideburns) are painted as zones: [hair zones](hair-zones.md)
(FEAT-417 to FEAT-422). **Left**: the far-face bake does not read the cards; the moustache's own paint on the far head (it has
none: tiny there).

**Files:** `src/operator/hairCards.js`, `src/operator/hairGroom.js`, `src/operator/hairStrands.js` (`ictBeardMask`
edge and zone, `beardEdge`), `src/operator/hairBuild.js` (`beardZone`), `src/operator/hairCardMaterial.js`
(`cardWetPeak`), `src/render/tslLook.js`, `src/sim/groom.js`, `src/files/rules/hairCards.json`,
`src/files/rules/hairStyles.json`, `src/files/rules/personLooks.json`, `src/ai/agents.js`, `src/operator/garment.js`
(a short beard painted far), `src/audio/voice.js`. **Tests:** test/hairCards.test.js (every style, the flow, the
edge, the jaw and the smile, the levels, the wet cap), test/ictHair.test.js (on the figure), test/faceTest.test.js.

### Hair that follows the head, and tied styles (WP-HAIR3)

FEAT-289's rest. The hair that hangs was skinned to the head, neck and chest by height with no simulation, so as he turned
his head the hair under the nape was a blend of a turned and an unturned copy: it shrank towards the neck and sheared over
the shoulders (a card's segments there stretched by about half at a 70° turn). The torso's round capsule held the hair ~3 cm
off his flat back, a coat's collar was not in its way, and there was no bun, braid or updo.

**Chains** (`src/operator/hairChains.js`, numbers in `src/files/rules/hairStyles.json` `sim`): the hair below the nape
(`sim.rootY`, figure m) rides a ring of `sim.chains` (12) light chains round the neck (`sim.axis`), each `sim.links` (5)
links down to the lowest tip of the style's guides.
- **Built from the guides** (`chainRest`, in `strandArrays` once the guides are grown and edited): each chain's point at
  each level is the mean of where the guides cross that height near its angle round the neck; a chain no guide crosses
  hangs straight down and carries no hair. Each point has its own pad: how much nearer the body the guides about it lie
  than it does, plus `sim.spread` for the cards round them, so the hair under a chain stays out of the body when the chain
  does. Every point is out of the colliders by that pad at rest, so at rest nothing moves. A bun or an updo, or anything
  that does not hang `sim.minDrop` below the nape, has no chains.
- **The skin** (`chainSkin`): above the nape as before (head, neck, chest by height); below it at most four links: the
  two chains either side of the vertex's angle round the neck, the two links either side of its height, the head's share
  fading in over `sim.band` under the nape. The links' bones follow the figure's own in a skeleton of their own (his bones
  first, then chains × links): a card mesh without chains (short hair, a bun, an updo) stays on his own skeleton and costs
  nothing a frame (no bones, no colliders read or moved: the chains' colliders are built only when chains step); a mesh
  already on chains whose geometry loses them keeps its bone count with links that stay still and weigh nothing; no
  shader changes. Long hair's chains cost about 0.04-0.05 ms a frame close up (node, test/clothFigure's walking man).
- **Each frame** (`HairRig.chainStep`, `HairChainSim.step`): the head's turn is taken against his chest; each link turned
  with the chest and by shares of the head's twist about the chest's vertical (`sim.twist`, root to tip) and of the rest of
  its swing (`sim.follow`); each root rides the head; the lower points drawn towards where his chest carries their rest
  points (`sim.anchor`: the hair resting on his back and shoulders); that pose pushed out of the colliders. Then by the
  level of detail (`sim.modes` by the groom's mode): **dyn** (close, strands mode) each link's point eased towards the pose
  (`sim.stiff`, never more than `sim.lag` behind: the hair a moment after his head), **settle** (shells mode) the pose,
  **rigid** (painted far off) the pose without the colliders, every `sim.every` frames. Then each link is kept within
  `sim.stretch` of its length and pushed out of the colliders (all of them at once, their pushes summed: in the crease
  between an arm and the torso one after the other flipped it from side to side). A link's bone is at its point, turned by
  its base turn and the shortest arc to where it points now.
- What did not work, kept for the next one: a verlet's speed swung the links over the shoulders frame by frame; a hard
  length from the link above put a link deep in an arm, either side of its axis by turns, and it jumped; a pose taken
  against the figure rather than his chest put the hair of a figure standing with his chest turned 17° (the idle) into
  his shoulder. Each is a numbered test (`test/hairFollow.test.js`).
- **Measured** (node, 2026-12-26; the ICT head, long hair): a 70° turn stretched the cards' segments under the nape by
  67 % skinned by height, 9 % on the chains (on the figure, his idle pose, 52 % against 14 %); points more than 2 mm in
  his body or arms (of 2267 sampled) turned left 42 against 41, right 9 against 59, looking up 110 against 154, down 19
  against 41, at rest 45 against 37 (his idle arms under the hair over his shoulders); the head shaken
  for ten seconds: no link moves more than 2 cm in a frame. A figure's step ~40 µs close up (dyn), ~11 µs far off (rigid,
  every third frame), nothing where no card mesh is drawn.

**Colliders** (`bodyColliders`, `wornColliders`): the ragdoll's parts as before, but `collide.fit` gives a part its own
shape: the torso on the chest bone, an elliptic section 0.2 m across and 0.12 m deep (`rx`, `rz`) from 1.05 to 1.36 m,
its caps `ry` 0.135 m high, within 1.2 cm behind his back from 1.14 to 1.42 m (the round capsule was ~3 cm off it). Every
collider is on its bone and moved with it each frame. **What he wears** (`collide.worn` by garment template, read from his
clothes, `fig.cloth`): a coat, a jacket, a smock or a shirt adds its collar (an open elliptic cylinder on the chest round
the neck's foot, as high as the pattern's collar: 7 cm a coat's) and the torso thicker by the cloth (`torso`, m).

**Tied styles** (`hairStyles.json` styles, `hairStrands.js tiedWalk`): over the scalp to the tie, then
- **bun**: low on the back of the head (`tie`), the hair coiled round it on a dome (`knot`: its radius `r`, its middle
  `out` off the tie along `axis`, each guide on its own latitude `lat`, at most `turns`);
- **updo**: a high tie, coiled as the bun is, its middle carried down `roll` along `rollDir` as it winds (a twist);
- **braids**: a tie a side behind the ears (`ties`, the nearer by the root's side), each plaited: three strands round a
  shared axis that hangs from the tie under gravity, kept off the body by the plait's width (`braid`: `w` its half width,
  `pitch` a turn, `taper` to its end, `end` its plaited share, then a loose tuft `tuft`).
They are styles like the others: the Groom tab and the Agent's Looks list them, human.html takes `&hair=bun|braids|updo`,
a woman may get them (`personLooks.json`), the scalp's shells are combed to their ties (hairBuild.js `combOf`), and the
strands' editor edits their guides.

**Bench shots**: those with long hair turned change: the hair under the nape follows the head and lies closer on the back.
`human.html?hair=longWoman&neck=1.2,0,0&yaw=150&dist=0.9`, `&neck=-1.2,0,0`, `&neck=0,0.5,0` (looking up); with a coat
`&outfit=…`; the tied styles `&hair=bun&yaw=160`, `&hair=updo&yaw=200`, `&hair=braids&yaw=150&dist=1.2`.

**Left**: (the figure's own motion and the wind swing the chains since WP-HAIRSWING, [below](#hair-that-swings-and-blows-in-the-wind-wp-hairswing)); the hair above the nape stays on the head bone; the colliders are capsules and cylinders (in the crease where
the arm meets the torso a chain can be wedged up to ~1 cm into one); the tied styles' looks need the user's eye (the knot's
coil, the plait's crossing). (The strands' editor's overlay now rides the chains too: WP-HAIRSTRAND2 below.)

**Files:** `src/operator/hairChains.js`, `src/operator/hairStrands.js` (`tiedWalk`, `braidAxis`, the chains),
`src/operator/hairCards.js` (the clump cards' skin), `src/operator/hairGroom.js` (`chainBind`, `chainRig`, `chainStep`,
`chainColliders`), `src/operator/hairBuild.js` (`combOf`), `src/files/rules/hairStyles.json` (`sim`, `collide.fit`,
`collide.worn`, the styles), `src/files/rules/personLooks.json`, `src/ai/agents.js`. **Tests:** test/hairFollow.test.js.

**On an aged or built body (WP-AGEBIND, FEAT-468).** A body with muscle, fat or age is drawn from a flesh bake
(`operator/sculptLayers.js` makeBaked) whose normals are bytes (-127..127, normalized). The shells' lie
(`hairBuild.js` shellArrays: the normal blended with the comb) makes each normal unit first; read raw, the normal
outweighed the comb and the short hair stood straight out of every aged head (since WP-PEOPLEREAL ages the body of
every seeded person past middle age). The hair worker is told the normals are normalized (`normalN`). The hair and the
garments are bound to his own skeleton and inverses, so the age's reshape (rig.js bodyAt, which writes the inverses in
place) carries them with the body. The cloth's frame (`clothFigure.js` update) takes a mesh's flesh bake as
the mesh (`userData.fleshOf`): compared raw, an aged figure bare under his clothes took his meshes again every frame. **Tests:** test/groomFigure.test.js, test/clothFigure.test.js.

### Hair that swings and blows in the wind (WP-HAIRSWING)

FEAT-289, the user's answer 483 ("hair swing when walking, running, jumping (rigging) and wind (physics)"). The chains of
WP-HAIR3 followed his head and chest in his figure's frame, not the world: walking, running or jumping the hair hung as
if he stood still, and only the shader's bend (`uFlow`, furShade.js `FurSpring`: the wind less his head's speed, not kept
out of the body) moved it in the wind.

**The swing** (`src/sim/hairSwing.js`, pure, numbers in `src/files/rules/hairSwing.json`): each link's point is a free
point in the world, a damped spring towards where his pose puts it (the WP-HAIR3 pose above: head, chest, anchor, the
colliders), carried into the world by his figure's matrix. Nothing else acts on it but the air: gravity is in the pose
already, so his body's acceleration is what swings it.
- **Walking** the step's bob and sway shake the pose: the tips lag and swing at the step's period; **running** the bob is
  larger and the air through the hair (the wind less the point's own speed) streams it back; **a jump**: in the air the
  pose falls with him and the free points do not, so the hair lifts off its rest (up to `max`), landing throws it down
  and it settles in a few swings; **a turn** swings it out (the tips furthest from the axis lag most).
- **The wind** (the same as his cloth's: render/bodyWeatherFx.js `windLocal` where he stands, else the view's
  `FUR_WIND`; its gusts as the cloth's swell, `wind.gust`, and a flutter a chain, `wind.flutter`): a quadratic drag on
  the air through the point, at most `wind.max`; × `wind.shelter` under a hat, a hood or a helmet (`kitGear.coverHead`, his
  own helmet shown). **Wet** hair (his head's wet, as the hair's shader reads it) stiffer, more damped, less blown and
  swinging less far (`wet`).
- **By style** (`styles`, `default` for the rest): `k` and `c` root to tip (the tip's natural frequency √k / 2π: about
  0.75 Hz a ponytail, 0.85 loose long hair), `drag`, `max` (the furthest a point swings from its pose, m). A ponytail
  looser and longer swinging, braids heavier and less blown, a bob short and stiff.
- **Kept as hair**: in his frame each swung point is held within `max` of its pose, then no longer than the pose's link from
  the link above and no shorter than `slack` of it (the swing turns the chain and may bunch it, as in a jump's flight; it
  never stretches it: a hanging chain held at its length would not rise). Too long, a link is shortened along the pose's
  link only, its swing across it kept: drawn straight back to the link above, a run's 6 cm bob (more than a link) pulled
  the swung links in every step and the speed taken from that move threw away the stream behind him (running streamed it
  back 7 mm, less than walking's 10). Then the WP-HAIR3 pass keeps it within `sim.stretch`
  and out of the colliders (head, neck, shoulders, a worn collar; the colliders looked for round the swung chain, four
  passes); the world point is moved to where the link ended and its speed changed by that move (no push back into the
  body next step). A pose point that jumps more than `teleport` m in a step (a cut, a teleport) starts again there.
- **By detail level** (`lod`): the chains' mode (`sim.modes` by the groom's mode) by `lod.modes`, then the distance:
  **chain** (dyn, within `chainDist` 6 m) every link sprung; **sway** (settle, or close past 6 m, within `swayDist` 20 m)
  one spring for all of his hair at the mean of the chains' tips, each link moved by its share (`lod.share` root to tip)
  of its last offset, then the colliders as before; **none** past (or rigid): WP-HAIR3's chains alone, the swing's state
  dropped (a figure coming back near starts from his pose). A change of level starts again from the pose.
- **The shader's bend** on the cards while their chains swing: × `flowOnChains` (0.4: the chains carry the rest, kept out
  of the body); the shells keep it whole. **Short hair, stubble and beards** have no chains: the shader's sway alone
  (FurSpring, as before; no shader change).

`HairRig.swingEnv` gathers what swings it (his figure's world matrix, the wind, his style, wet, shelter, the level);
`HairChainSim.step(dt, head, chest, cols, mode, env)` takes it; without `env` the chains are WP-HAIR3's exactly (its
tests unchanged). `stats().chains` reports each rig's `swing` level and `swingSteps`.

**Bench shots**: none of the still shots change (a still figure in still air: the swing is at rest). The lead's shots: a
woman with a ponytail or long hair running and jumping in `?scene=bodyParade`, walking close by in a city scene, and in
a windy scene (`?scene=winterPass`).

**Left**: no hair-to-hair collision between the chains. (The hair above the nape, a fringe, the bob's sides, a bun or an
updo, swings on locks of its own since WP-HAIRCHAINS, [below](#a-fringe-a-bobs-sides-a-bun-and-a-long-beard-swinging-wp-hairchains).)

**On human.html** (WP-HUMANPOSE, round 315): `&wind=<m/s>[,<heading>[,<gust 0..1>]]` sets the view's wind
(render/furShade.js `setFurWind`, the `FUR_WIND` the swing reads where no weather gives him his own `windLocal`), e.g.
`human.html?quality=high&hair=long&wind=6&yaw=60&dist=0.9`. The heading is the way it blows, degrees about his up: 0 from
his face to his back, 90 (the default) from his right to his left, across the view, 180 from behind; the gust as the
weather's (0..1). The defaults, the slider's top (20 m/s) and its step are src/files/rules/humanPose.json `wind`
(ui/humanPose.js `windOf`, `windVector`). The controls tab's **Wind** slider and its heading slider set it live
(`faceLab.wind(speed, heading, gust)`). Tests: test/humanPose.test.js.

### The world's wind on human.html (WP-HAIRWIND)

Round 330, FEAT-374, the user's answer 726. human.html's wind is the scenes' wind, from the same function, so the page and the
game do not part. `&wind=<m/s>[,<heading>[,<gusts 0..1>]]` (comma-separated: `&wind=8,270`, `&wind=12,90,1`):

- **speed** m/s, 0 to the rules' top (humanPose.json `wind.max`, 20);
- **heading** the way it blows about his up, as before: 0 from his face to his back, 90 (the default) from his right to his
  left, 180 from behind, 270 from his left. It is the weather's `windDir` less 90° (the world's 0 blows towards +x, 90
  towards +z; he faces +z): ui/humanWind.js `windDirOf`;
- **gusts** the weather's gustiness: 0 none, 0.5 (the default) a steady weather's, 1 a changeable one's.

Each frame ui/humanWind.js makes the weather of it (`pageWeather`: windSpeed, windDir, gusts) and blows it through
sim/wind.js `figureWind`: the weather's 2 m wind × its gusts there and then (`gustAt`, the model the scenes' flags,
flames, sails and bullets have) and the gust share (`gustShare`, 0..1: the swell his hair's chains, its spring and his
cloth take, sim/bodyWeather.js's for the scenes' men). That goes on the view's wind (render/furShade.js `FUR_WIND`), which
everything on him reads where no weather gives him his own `windLocal`:

- his hair's **chains** (long hair, a ponytail, braids, a fringe, a bob, a bun: sim/hairSwing.js through hairGroom.js `swingEnv`);
- his hair's **shells and cards**, the shader's sway of **short hair and stubble** (his groom's `FurSpring` into `uFlow`);
- his **beard** (its cards share the clumps' material and its `uFlow`; a long beard its chains);
- his **body hair**'s cards (new: operator/bodyHairFig.js `bodyHairFlow`, their own `FurSpring` in his frame; each card's
  bend weight its length × bodyHair.json `cards.wind`, before this none);
- his **clothes** (operator/clothFigure.js, garmentWear.js: the live cloth's wind).

The scenes' men are blown the same way: render/bodyWeatherFx.js puts the weather's gusts (`gustAt` at his feet at the world's
time) on his `windLocal` each frame (`windOnFigure`'s new factor; not on the air grid's own wind, which has its own), and
sampleEnv's gust share is `gustShare`'s. A weather without its own `gusts` blows as it always did (± 15 %, ± 30 % changeable).
The gusts' numbers are src/files/rules/wind.json (`gusts`: amp, steady, changeable, the two waves; `share`); the page's
sliders' in humanPose.json `wind` (max, step, headingStep, gustStep). Still air (speed 0) is all zero: nothing moves.

The controls tab's **Wind** group (`windGroup`) has three sliders, Speed, Direction and Gusts (data-id `faceWind`,
`faceWindHeading`, `faceWindGust`), and a read-out; `faceLab.wind(speed, heading, gusts)` and `faceLab.windState.at` ([x, y, z,
share] now). Tests: test/hairWind.test.js (the parse, the sliders, the chains, the spring, the body hair, the cloth, still air,
the page's wind against sim/wind.js `windAt` at 2 m with its gusts).

**Bench shots**: none of the still ones (still air by default). The lead's: `human.html?quality=high&hair=long&beard=full&wind=0`
and `…&wind=12`.

**Left**: see [known limitations](../known-limitations.md#people) (the page's wind is the same everywhere on him; stubble
painted on the skin at the far rungs does not sway).

**Files:** `src/sim/hairSwing.js`, `src/files/rules/hairSwing.json`, `src/operator/hairChains.js` (`swingFor`, `step`),
`src/operator/hairGroom.js` (`swingEnv`, `chainStep`, the cards' `uFlow`). **Tests:** test/hairSwing.test.js.

### Hair strands edited by hand (FEAT-374)

The user, 2026-12-25: "hair strands, allow to make strands longer, change the polyshape,.." and "hair strands and
emotions via view as overlay so these can be tweaked". The styles that hang as strands (long, longWoman, bob, curly,
ponytail) grow a few hundred **guide strands** (`hairStrands.js strandArrays`: the locks' guides, ~370 for long hair;
the strands and the clump cards of `hairCards.js` are drawn round them). Those guides can now be picked and tweaked
over the head, and the edits are kept with the groom.

**What the user can do** (in the Rig's Groom tab, its 🧵 Strands block, and in human.html, its 🧵 Strands button):
- **See the guides as an overlay** on his head: a line for each guide, drawn over the hair, following the head as it
  moves (the head bone's skinning, as the cards' scalp). Only the guides whose roots face the camera are drawn
  (`overlay.frontOnly`). The picked guide is yellow, its clump orange, edited guides green. The picked guide's points
  are shown as handles.
- **Move** (✥): grab any point of a guide and drag it. It moves in the plane facing the camera. The points after it
  move as much (`drag.tail`) and the points between the root and it move by their share of the way (^ `drag.head`).
  The root stays where it is. This is how the polyline is changed.
- **Lengthen** (↕): drag a guide out along its own line and it gets as much longer; drag it in and it gets shorter.
  ＋ Longer and － Shorter change it by a fifth.
- **Clumps**: the **Clump** radius (mm, `clump.radius`: 0 to 50, 12 by default) edits the guides whose roots are
  within it together with the picked one. Each is weighted by its distance (1 at the middle, `edgeW` at the edge).
- **Thickness** (× the cards' width, `width` 0.25 to 4) and **Cross-section** of the picked clump:
  - **flat**: the cards along the head, as grown;
  - **round**: every other card of the lock turned 90° across the first, so the lock reads round from every side
    (`widthK` 0.7);
  - **ribbon**: a wider band (`widthK` 1.4) twisting 1.5 turns from root to tip.
  The lighting normal stays the outward one.
- ↺ Reset (the picked clump), ↺ All, and ↶ / ↷ undo and redo.
- **Saved with the groom, one way on both pages** (WP-FACEEDIT, see [saved one way](#saved-one-way-on-both-pages-wp-faceedit)):
  in the Rig, in his looks' `groom.guides` (saved into the agent as each drag or button ends, like the brushes). In
  human.html, **💾 Save to agent** saves his groom and his face into a person of the Rig's library the same way, and
  **📂 From agent** reads one back. `faceLab.strands` exposes `{ tab, groom(), load(g), save(name), fromAgent(name),
  touch(), agent, exportFile() }`.

**How it is kept** (`src/sim/hairGuideEdits.js`, numbers in `src/files/rules/hairGuideEdit.json`): `groom.guides` is a
list of edits, each `{ at (its guide's root, head-local m), k (× length), w (× width), x (section), off ([[dx, dy, dz]]
each point moved, head-local) }`. Numbers are rounded to 0.1 mm. The root's offset is always 0 and empty edits are
dropped (`normalizeGuideEdits`, read by `sim/groom.js normalizeGroom`).
- **Matching edits to guides**: an edit finds its guide again by its root (`matchGuideEdits`). The nearest pairs within
  `match` (12 mm) are taken first, and each guide and each edit is used once. The same guides grown again find their
  own edits exactly. Guides grown on the other head (ICT or sculpted) get the nearest edit.
- **The guides' seed is the style base's alone**: `resolveGroom`'s `seedKey` (`groomKey` without the stored groom).
  Brushing or editing the groom therefore grows the same guides again. Before this, a groom with brushed cells or
  region fields reseeded its strands; for a groom stored with neither, the seed is the same as before.
  - `shapeKey` (no edits) keys the shells and the ICT head's brow and beard caches, so an edit does not rebuild them.
  - `key` (with the edits) keys the strands and the clump cards.
- **Applying edits** (`applyGuideEdits`, in `strandArrays` right after the guides are grown, before any card): each
  edited guide is lengthened (each step × k, its shape kept), its points are moved, and every point is kept off the
  skull, face and body by the guides' own `collide`. Its width (`wK`) and section are set, and its points before the
  edit are kept (`raw`, `rawLen`, `base`) for the overlay. The randoms are drawn as before, so a guide that is not
  edited stays as it was (test: every other guide's points are identical).
- **Both kinds of card follow**: the strands (`strandArrays`) and the clump cards (`clumpCardArrays`) read the edited
  guide's points and length, × its width and its section's `widthK`, turned by `sectionTurn`. A tied style's clump
  cards use every so-many guides (`maxGuides`), so an edit on a skipped guide shows only in the strands.

**The overlay** (`src/operator/hairGuideOverlay.js`, `HairGuideOverlay`): it reads the guides from
`HairRig.guideSet()` (as grown on the head he wears now, with the edits). Drawing is one `LineSegments` with vertex
colours plus instanced octahedron handles a few pixels across. Both use unlit basic materials, so no new lit material.
- **Picking**: the guide point nearest the pointer's ray, within `pick.angle` (or `minPx` pixels).
- **Dragging**: the pointer's step on the camera-facing plane is taken back to the bind pose and turned into the head's
  frame (`toHeadDir`). While dragging, only the overlay shows the edit; when the drag ends,
  `HairRig.setGuides(edits)` (human.html) or the Groom tab's live groom (the Rig) grows the hair again.
- **Pointer routing**: in the Rig, a pick on a guide takes the pointer from the brush (`groomTab.down`). In human.html
  it takes it from the orbit (a capture-phase listener). The editor UI is `src/rig/strandEditTab.js` (`strandEditTab`,
  `mountStrandPanel`).

**Bench shots**: none change; nothing is edited unless the user does it. `human.html?hair=long&dist=0.9&yaw=150` with
🧵 Strands: the guides over the back of the head. Drag one down: its lock hangs lower; round or ribbon on a clump.

**Left**: mirrored edits, short hair's guides and the overlay on the neck were done by WP-HAIRSTRAND2 (below); the
emotions' overlay (FEAT-375) is a package of its own.

**Files:** `src/sim/hairGuideEdits.js`, `src/files/rules/hairGuideEdit.json`, `src/sim/groom.js`,
`src/operator/hairStrands.js`, `src/operator/hairCards.js`, `src/operator/hairGroom.js` (`guideSet`, `setGuides`, the
keys), `src/operator/hairGuideOverlay.js`, `src/rig/strandEditTab.js`, `src/rig/groomPanel.js`,
`src/rig/sculptPanel.js`, `human.html`. **Tests:** test/hairStrandEdit.test.js (the edits cleaned and matched, dragged
and lengthened, every other guide as grown, the strands and the clump cards following, the overlay's pick, drag and
undo, the Groom tab's strands).

### The strands' overlay on the neck, mirrored edits, short hair's guides (WP-HAIRSTRAND2)

FEAT-374's rest (round 233).

**The overlay skinned as the cards are** (`HairGuideOverlay.skin`, each `follow`): it was one group on the head bone, so
long hair over a turned neck was drawn as if the neck were straight, off the hair. Now each guide point is skinned on the
CPU with the cards' own weights (`hairChains.js`):
- above the nape: `heightSkin` (head, neck, chest by height);
- below it, where the card mesh drawn now hangs on chains (the clump or strand mesh whose skeleton is his bones and the
  links, `geometry.userData.chains`): `chainSkin` on those links;
- otherwise by height on his own skeleton.

The weights are worked out again only when the guides or the rig change (`skinKey`). The bones' matrices are read once a
frame: three's own, the bone's world times its bind's inverse. The line's points and the handles are written in world space,
so the group stays where the scene is. This runs only while the overlay is shown: a figure nobody edits does nothing more a
frame (no shader or skeleton changes; clothFigure's per-frame test unchanged).
- A drag takes the pointer's step back to the bind by the picked point's own blended skinning (`pointMatrix`): a point
  low on the chains moves in its links' frame, one on the crown in the head's.
- The roots' facing test (`frontOnly`) still uses the head's turn (the roots are on the scalp).

**Mirrored edits** (`sim/hairGuideEdits.js` `mirrorOf`, `mirrorClump`, `mirrorDir`; `hairGuideEdit.json` `mirror`):
with the editor's **⇋ Mirror** switch on (`overlay.setMirror`, off at first: `mirror.on`), every edit is made on the
picked clump and on its partners across the head's middle too.
- A guide's partner is the one whose root is nearest its own mirrored in the head's frame (head-local x negated; the
  head's own frame, not the figure's, which is turned in the bind) within `mirror.match` (20 mm). A guide within
  `mirror.centre` (4 mm) of the middle has none.
- Moves and pulls are mirrored (x the other way). Thickness, cross-section, a step longer or shorter and reset apply to
  the partners as they are. The partners are drawn in the clump's colour and kept when facing away.
- The Groom tab's 🧵 Strands and human.html share the switch (`rig/strandEditTab.js`).

**Short hair's guides** (`operator/hairBuild.js` `shortGuideArrays`, `guideField`; `hairGuideEdit.json` `short`):
a style that does not hang as strands (short, beard: drawn as shells, plus cards where brushed past 6 cm) now has guides.
- `HairRig.guideSet` grows `short.count` (260) of them on the scalp of the head he wears (ICT or sculpted), seeded as
  the strands are. Each has `short.segs` (4) steps along the shells' own way (the style's comb leaned by the brushes',
  standing out by 1 - lie) and is as long as the shells (`SHELL_MAX`, 3 cm, at most).
- Their edits are kept in `groom.guides` like any others and found again by their roots.
- The shells and the brushed cards read them (`guideField`): within `short.reach` (30 mm) of an edited root, weighed
  by a smooth bump, the hair is longer by k, denser by w (1 at most), and combed towards the moved tip (`short.comb`).
  Short hair lengthened past 6 cm grows cards there.
- For those styles the edits go into the shells' cache key (`resolveGroom` `shapeKey`). For the styles that hang as
  strands they still move the guides alone and leave the shells' key as it was.
- Cross-section does nothing on short hair (no cards round its guides).

**Faces.html**: `&strands=1` opens the 🧵 Strands panel when his hair is made, `&mirror=1` turns its mirror on and
`&strandPick=N` picks guide N (`lab.strands.open({ mirror, pick })`).

**Bench shots**: none change (the overlay is the editor's). For the lead:
`human.html?quality=high&head=ict&hair=longWoman&neck=1.2,0,0&yaw=150&dist=0.9&strands=1` shows the lines on the hair
over the turned neck. `human.html?quality=high&head=ict&hair=long&dist=0.9&yaw=180&strands=1&mirror=1&strandPick=40`
shows the picked guide and its mirrored partners. `&hair=short&strands=1` shows short hair's guides.

**Left**:
- The roots' facing test is by the head alone.
- A drag while the chains swing (close up, 'dyn') takes the links' pose at the press.
- Short hair's shells stop at 3 cm (longer only where cards grow, past 6 cm).
- The looks need the lead's shots and the user's eye.

**Files:** `src/operator/hairGuideOverlay.js`, `src/sim/hairGuideEdits.js`, `src/operator/hairBuild.js`,
`src/operator/hairGroom.js` (`guideSet`), `src/sim/groom.js` (`resolveGroom`), `src/rig/strandEditTab.js`,
`src/files/rules/hairGuideEdit.json`, `human.html`. **Tests:** test/hairStrand2.test.js.

### Where hair grows, painted: hair zones (FEAT-417)

WP-HAIRZONE1, round 288: the zones' data. The overview of hair zones (the hair grown from them, the body hair, the
brush, the budgets) is [hair zones](hair-zones.md); this section is the mask's format in full.

A **zone** is one hair system: where it grows (its mask) and what grows there. The zones are kept in the groom,
`looks.groom.zones` (an object's `groom.zones`), cleaned by `sim/groom.js normalizeGroom` (`sim/hairMask.js
normalizeZones`):

```json
{ "beard":  { "base": "beard", "mask": "<b64>" },
  "goatee": { "base": "beard", "label": "Goatee", "preset": "goatee", "mask": "<b64>", "len": 0.02, "dens": 0.95,
              "clump": 0.35, "curl": 0.2, "lie": 0.7, "thick": 1.2, "rootDark": 0.2, "root": "#2a1a10", "tip": "#4a3020",
              "flow": "beard" },
  "chest":  { "base": "body", "mask": "<b64>", "len": 0.016, "turn": 0.2 } }
```

- **Built-in zones** (`hairMask.json builtIn`): `scalp`, `brows`, `beard` keep their formula (`scalpMask`,
  `browMask`, `ictBeardMask`) as the default and their fields in `groom.regions`: the zone holds only its mask;
  `body`, `arms`, `chest`, `armpits`, `legs`, `back`, `hands` (the body hair, `bhDensity`) hold their mask, length,
  density, turn and colours. A zone of the user's own (any other name) has a `base` (the generator: `scalp`, `beard`,
  `brows`, `body`) and no default.
- **The mask** (`HairMask`): a sparse grid of signed bytes in the zone's frame: `head` (head-local rest m, 3 mm cells),
  `bind` (the bind pose, 8 mm), `object` (the object's own; its cell kept as `h`). grow(p) = clamp(default(p) +
  mask(p), 0, 1) (`zoneGrow`); nothing painted: the default itself (`growFn` gives the formula back as it is). On the
  head the lips, the eyelids, the nostrils and the eyeballs (`hairMask.json exclude`; the eyeballs WP-BEARDGROOM) can only lose hair.
- **Strokes as data**: `{ pts, n, r, strength, falloff, op: grow | shave | erase, depth, tube }`; each cell takes the most
  any dab of one stroke gives it (no build-up within a stroke), a disc under the brush where the normal is known (a ball
  without; a shell round a limb with `tube`), mirrored by the frame's x, one undo step a stroke.
- **Saved** as base64 of runs over consecutive cells (a run of one value or a byte a cell): a goatee ~2.8 kB, a chest
  ~11 kB, both legs ~40 kB. Since WP-CROWDHAIR they are packed (version 2), and a zone made from a preset is kept as the
  preset's reference: [the crowd's face and body hair](#the-crowds-face-and-body-hair-by-reference-packed-by-quality-tier-wp-crowdhair).
- **Presets** (`hairMask.json presets`, `HAIR_PRESETS`): goatee, soulPatch, chinstrap, sideburns, muttonChops,
  horseshoe, pencilMoustache, cheeks, neck (face); recede, widowsPeak, lowHairline, undercut, shavedNape (scalp); unibrow,
  browSlitL/R (brows); chest, belly, back, shoulders, armpits, armpitL/R, upperArms, forearms, arms, armL/R, thighs,
  shins, legs, legL/R, handsBack (body). A new zone from a preset takes its properties.
- **The keys**: the zones go into `groomKey` only when there are some (an old groom's key as before); the scalp zone's
  mask into `resolveGroom`'s `seedKey` (a painted hairline grows the guides anew).
- **The assistant**: `paintHair` (a preset, a spot or a point; shave, erase; mirrored) and `setHairZone` (made, its
  properties, cleared, removed); `listLooks` lists `hairZones` (built-in zones, bases, ranges, presets).

The hair drawn from the zones: [the face's](#the-faces-hair-grown-from-its-zones-feat-418-stage-2a),
[the scalp's](#the-scalp-grown-from-its-zones-feat-418-stage-2b), [the body's](body.md#body-hair-where-it-is-painted-feat-420),
[an object's](../editor/objects-editor.md#hair-and-head).

**Files:** `src/sim/hairMask.js`, `src/files/rules/hairMask.json`, `src/sim/groom.js`, `src/editor/assistantAuthoring.js`
(`paintHair`, `setHairZone`). **Tests:** test/hairMask.test.js, test/assistantScripts.test.js.

### Painting where hair grows in the Rig (FEAT-419)

WP-HAIRZONE3, round 293 ([hair zones](hair-zones.md#one-brush-one-panel-feat-419)): the zones painted by hand in the
Rig's sculpt mode. The panel edits the zones; the hair is grown again from them by the groom's key.

- **Where**: the ✂ Groom tab (`rig/groomPanel.js`): **🌱 Grow here** and **🪒 Shave** in its brush row and the **🌱 Where it
  grows** block (`rig/hairZonePanel.js hairZoneBlock`); the 😀 Face tab's brush row has **🧔 Where hair grows**, which opens
  the Groom tab with 🌱 on the beard's zone (`hairZonePanel.json faceZone`).
- **The point under the mouse**: a head zone (scalp, brows, beard, a face zone of his own) by `rig/headBrush.js
  headPointAt` (the ICT head's rest, else the sculpted head in the head's frame: head-local metres, as the Face tab's
  brush); a body zone by the sculpt's pick (the bind pose).
- **The stroke**: dabs along the pointer's path (a new one past `brush.step` × the radius), each a
  `sim/hairMask.js strokeDabs` segment into the zone's `HairMask` (each cell the most the stroke gives it), mirrored by
  his x in the zone's frame when **Mirror (X)** is on (the default); Shift with either brush is **erase** (back to the
  default). One undo step a stroke, in the groom's one history with every other groom step (WP-BARBER, below: ↶ ↷, Ctrl+Z,
  Ctrl+Y on the Groom tab).
- **The mask shown**: the zone's painted cells as points (`render/softPoints.js` on a `PointsMaterial`: an overlay, not a
  material of his), green grown and red shaved, their alpha by how much, lifted 1.5 mm off the skin; the head's follow his
  head bone, the body's each its nearest bone. Shown while the tool is on and on the Groom tab only.
- **The zones**: the built-in ones (scalp, brows, beard: their length, density and colours are the Region's; the body's
  seven) and his own (★): **Fill from a preset** paints a preset into its zone (made with the preset's properties when not
  there), **＋ New zone** (a name, made a free one, and its base), rename, ✕, **↺ Zone default** (its mask cleared, one
  undo step). A zone of his own (and a body one) shows length (mm under 10 cm), density with strands a cm²
  (`strandsPerCm2`), clump, curl, lie, thickness, root darkness, the turn (body), root and tip colours and the flow
  (beard: its own or the comb's); **↺ Its base's hair** takes them off.
- **Saved**: as each stroke or slider ends the zones go into his groom (`looks.groom.zones`, cleaned by
  `normalizeGroom`), so his hair is grown again by the groom's key and the agent keeps them (💾 Save agent). The Groom
  tab's own brushes keep the zones (its saved groom has them; `HairRig.live` resolves them too).
- **Numbers**: `src/files/rules/hairZonePanel.json` (the radius's range by frame, the step, [ and ]'s factor, the
  overlay's colours, alpha, size and lift, the ring's colours, the length's units, the Face tab's zone) and
  `hairMask.json` (the brush's defaults, the properties' ranges, the presets).

**Files:** `src/rig/hairZonePanel.js`, `src/files/rules/hairZonePanel.json`, `src/rig/groomPanel.js`,
`src/rig/sculptPanel.js`, `src/rig/facePanel.js`, `src/operator/hairGroom.js` (`live`). **Tests:**
test/hairZonePanel.test.js.

### The face's hair grown from its zones (FEAT-418 stage 2a)

WP-HAIRZONE2A, round 292: the beard, a moustache, a goatee, sideburns and the brows grow where their zones are painted.
The masks are read on the CPU when the arrays are built: no shader changed, nothing new on the figure's programs (WebGL
and WebGPU alike draw the same attributes).

- **The hook** (`src/operator/hairZones.js`): `paintedZones(G, base)` gives a groom's zones of one base that have something
  painted: the base's own zone (`beard`, `brows`; `scalp` for stage 2b) as a delta over its formula
  (`builtInGrow`), and the user's zones of that base (`ownGrow`: the mask alone) with their fields as a groom region
  (`zoneFields`) and their look (`thick`, `rootDark`). Nothing painted: `null`, and every generator runs its old code,
  so its arrays are the same byte for byte (a zone with fields but no mask paints nothing).
- **The beard's cards** (`hairCards.js beardCardArrays`): one hair system each: the beard (its formula and its style's
  zone, the beard zone's delta over it: cheeks shaved, the neck grown) and every user's zone of base beard (a goatee,
  sideburns, a chinstrap), each rooted by its own grow, its counts the level table's × its area against the full
  beard's (as a style's), its own seed (`hairZones.json seedStep`). `mergeBeards` puts them in one geometry level by
  level, so each level is still a prefix: **one draw**. A zone's `flow: 'comb'` lays it by the shells' comb instead of
  the face's flow.
- **Its properties**: `len`, `dens`, `clump`, `curl`, `lie` as a region's; `thick` × the cards' width (`aSide`);
  `rootDark` baked into the roots' colour (`rootShade`: ((1 − rootDark) / (1 − hairCards.json shade.rootDark)) ^
  (1 / `rootGamma`), so a zone that sets none looks as the beard does).
- **The ICT head's beard shells** (`hairStrands.js ictBeardArrays`): each vertex the system growing most there (its fields,
  its root shade).
- **The brows** (`browCardArrays`): the brows' zone's delta over `browDensity` (joined brows, a slit shaved) and the
  user's brow zones; each root takes the fields of the system growing most there; the count a side stays the level's.
- **The sculpted head's shells** (`hairBuild.js faceRegions(geo, X, G)`): a user's zone is a region of its name
  (`shellArrays` reads its fields through `zoneRegion`); a built-in that does not grow (a clean face's beard) is not in the
  running. `hairGroom.js ictShellDrop` drops the user's face zones with their base from the shells the ICT head grows
  itself.
- **human.html** `&hairZone=<preset>[:shave|:grow],…` (presets painted into his groom's zones: `goatee`, `sideburns`,
  `cheeks:shave` the beard's cheeks shaved, `unibrow`…; a shave of the beard's own zone on a clean face gives him
  `hairZones.json lab.beardFor` first) and `&beard=<style>`; `faceLab.hairZones { set(list, beard), paint(zone, strokes,
  opts), get() }`.

The beard painted under the shells on the skin (`garment.js beardM`, a formula in the fragment) keeps the formula:
[known limitations](../known-limitations.md#hair-zones-feat-417-to-feat-422). The crowd's face presets:
[the crowd's face and body hair](#the-crowds-face-and-body-hair-by-reference-packed-by-quality-tier-wp-crowdhair).

**Files:** `src/operator/hairZones.js`, `src/files/rules/hairZones.json`, `src/operator/hairCards.js`,
`src/operator/hairStrands.js`, `src/operator/hairBuild.js`, `src/operator/hairGroom.js`, `human.html`. **Tests:**
test/hairZones.test.js.

### The scalp grown from its zones (FEAT-418 stage 2b)

WP-HAIRZONE2B, round 312: the scalp's hair grows where its zones are painted: a receding hairline, a widow's peak, a
lower hairline, an undercut or the nape shaved, and the user's own zones of base `scalp` (a crest of another length).
As in stage 2a the masks are read on the CPU when the arrays are built: no shader changed, no new mesh, the same draws.

- **One src for every scalp generator** (`hairZones.js scalpZoneSrc(src, G)`): the strands (`hairStrands.js
  strandArrays`), the clump cards and the cap (`hairCards.js clumpCardArrays`, `scalpCapArrays`), short hair's cards
  and the editor's short guides (`hairBuild.js shortGuideArrays`) all read the head through a src (`hairGroom.js ictSrc`,
  `sculptSrc`: its `tri(a, b, c)`, `mask(i)` and, new, `skin(i)`). Painted, the src is wrapped: `tri` and `mask` become
  the scalp's grow (the built-in scalp's formula, src's own hairline, with its painted delta; each own zone by its mask
  alone) and `zones` says which system grows most on a triangle or at a vertex (an own zone wins a tie: painted over the
  scalp, it is his there). Nothing painted (no mask, an empty one): the src itself, so every array is the same byte for
  byte.
- **The cap and the hair follow the same mask**: every generator picks its triangles by the wrapped `tri` (the least of
  the three vertices' grow, as the hairline always was), and the cap's opacity at its edge is the wrapped `mask`. A
  patch painted away has neither cap nor roots: no bald cap under strands, no strands from a painted-out cap.
- **Each system its own fields**: a triangle's guides, cards and cap vertices take the fields of the system growing most
  there (`len`, `dens`, colours); an own zone's `thick` × its cards' width, `rootDark` into its roots' colour
  (`rootShade`, as the beard's zones).
- **The counts by area** (`scalpShare`): the strands' cards, short hair's cards a layer and the editor's short guides ×
  the painted scalp's area (× grow × density) against the unpainted one's, held within `hairZones.json scalp.share`: a
  receding hairline has fewer, a crest on a bald head a few.
- **Level of detail** (`hairZones.json scalp.rootLevel`, `rootLeast`): the far levels (the clump cards' first pass, short
  hair's first layer) draw the triangles' pick and the cap; a card drawn only at the close levels (the second and third
  passes, from level 3) and every fine strand beside its guide (the close rung's) looks its own root up in the mask and is
  not drawn where its system grows less than `rootLeast` (= the cap's clear edge). One geometry a mesh, a prefix a level,
  as before: no draw added.
- **The sculpted head's shells** (`faceRegions`): its scalp (id 19) the scalp zone's delta over 1, a skin vertex the
  scalp's after the brows' and the beard's (a lower hairline), own scalp zones regions of their names (`zoneRegion` reads
  base scalp too). The old long locks (`cardArrays`) skip triangles the scalp's own zone painted bare.
- **human.html** `&hair=short&hairZone=recede` (and `widowsPeak`, `lowHairline`, `undercut`, `shavedNape`).

The painted rung (past the shells' reach) draws the skin's painted hairline (`tslFigure.js`, the fragment's formula) and
keeps it ([known limitations](../known-limitations.md#hair-zones-feat-417-to-feat-422)); the crowd's looks have no scalp
zones.

**Files:** `src/operator/hairZones.js`, `src/files/rules/hairZones.json`, `src/operator/hairStrands.js`,
`src/operator/hairCards.js`, `src/operator/hairBuild.js`, `src/operator/hairGroom.js`, `human.html`. **Tests:**
test/hairScalpZones.test.js.

### Face hair made longer with strands: beards, moustaches, brows (WP-BEARDGROOM)

FEAT-374, round 322; the user's answers 653-654 (2026-12-30): "hair can be painted anywhere on the head except the lips,
eyelids, nostrils and the eyeballs" and "we paint it, and then, as with hair on the scalp, you can make it longer with
strands; same for eyebrows etc." The face's hair is painted first (its zones, above), then grown longer, combed and thickened
with guide strands in 🧵 Strands, as the scalp's are. It is the same pipeline: the same overlay, the same edits in the
groom's `guides`, the same cards.

**Never on the eyeballs**: `hairMask.json exclude.eyeballs` (an ellipsoid round each eye, mirrored in x) joins the lips,
the eyelids and the nostrils. Painting there can only take hair away (`sim/hairMask.js excludedAt`, `eyeballAt`). The beard's
cards (`beardSystem`) and the face's guides (`faceRoots`) skip any root in an eyeball.

**The face's guides** (`src/operator/hairCards.js faceGuideArrays`, numbers in `hairGuideEdit.json face`; on the ICT head):
- **The beard**: the beard's formula with its style's zone and painted delta, and the user's zones of base beard (a goatee,
  sideburns, a moustache). Roots are picked by area × grow, `beard.perM2` of the grow-weighted area (6 to 140; a full beard
  about 100, a moustache a few), no two nearer than `gap` × their spacing. Each is laid as its cards are (`beardFlow`, or the
  comb for a zone whose flow is `comb`, off the skin by 1 − lie), as long as its system's hair there, in `segs` (6) steps.
- **The brows**: `brows.count` (9) a side where the brows' density (`browDensity`, their painted delta, the user's brow
  zones) is at least `brows.min`, laid along the brow (up at the inner end, out, down at the tail).
- `HairRig.guideSet` puts them after the scalp's (`{ guides, face: how many }`). Each guide has its zone as `face`
  (`'beard'` or `'brows'`), its own `collide` (the neck and the chest) and, for the beard, its own `grow(k)`.

**The edits** (`src/sim/hairGuideEdits.js`): kept in the same `groom.guides` list, each tagged `z: 'beard' | 'brows'`.
- An edit is matched, clumped and mirrored only among the guides of its own zone (`guideZone`; the scalp's have none). So a
  sideburn's edit never lands on the temple's hair, and a clump on the chin takes no scalp guides.
- k runs in `face.len` (0.3 to 40), past the painted 8 cm cap. The scalp's stay in `len` (0.3 to 3).
- The scalp's shells read the scalp's edits alone (`hairBuild.js guideField`). `resolveGroom` keys the face's edits apart
  (`faceEditKey`): the beard's and the brows' cards are made again for them (`beardCardsOnIct`, `browsOnIct`), the scalp's
  strands, cards and shells are not. A groom without face edits is keyed exactly as before.

**What the edits do to the cards** (`faceEditField`: the edits within `reach`, 16 mm, of a root, each weighed 1 at its root
to 0 at the reach):
- **Longer** (× k, `long.max` 45 cm at most), **thicker** (× w, the cards' width), **combed** towards the moved tip (`comb`).
- **A beard that hangs** (`faceHang`): a beard hair lengthened past `long.from` (3 cm) turns from its way off the skin to
  gravity as it passes `long.bend` (1 to 7 cm, by `hang` 0.9). The guides' moved tip pulls every step. It is kept off the neck
  (`long.neck`, a cylinder under the jaw) and the chest (`long.caps`: the torso's collider, `hairStyles.json collide`). The
  guide lengthened in the overlay grows the same way (its `grow(k)`), so the line drawn is where the cards hang.
- **Following the head**: each card still hangs on its root's triangle (`beardFollow`), so it turns with the jaw and the
  lips at the chin. Along the hair, from `long.skin` (3 to 10 cm), its vertices go over to their rest place moved with the
  root (`B.hang`, `B.root0`) and are skinned by height to the head, the neck and the chest (`hairGroom.js hangSkin`,
  `hairChains.js heightSkin`, as the long hair's cards). A long beard follows the chin and then the neck and the chest when
  he bows or turns his head.
- **The brows**: longer (`brows.max` 6 cm at most), thicker and combed. They stay laid on the skin (the brow cards' own cap
  over it).
- A beard with any edit is drawn in `long.segs` (8) steps a card instead of 3. A beard without edits is byte for byte as
  before (test: the brows and the beard unchanged by other zones' edits).
- The colour and the cross-section of an edit do nothing on the face's cards.

**Detail by distance**: the long beard and the groomed brows are the beard's and the brows' cards: drawn where those are
(the beard's cards at levels 1 to 4, the close rungs; the brows' at the close rung on high and ultra). Further away the
painted hair and the beard's shells stay as they are (8 cm at most).

**The editor** (`rig/strandEditTab.js`, the Rig's ✂ Groom 🧵 Strands and human.html's 🧵 Strands): **Show** picks whose guides
are drawn and picked (All, Scalp, Beard, Brows: `HairGuideOverlay.setOnly`). The readout names a beard or a brow strand.
Move, Lengthen, the clump, ⇋ Mirror, ＋ Longer, thickness, reset and undo work as on the scalp. Saved with the groom (into the
agent, as the scalp's edits).

**human.html**: `&beardLong=k` and `&browLong=k` make every beard guide (its painted zones' too) or every brow guide k ×
longer (`faceLab.strands.lengthenZone(zone, k)`). `&strands=1&strandZone=beard` opens the panel on the beard's guides.

**Bench shots**: none change (nothing is edited unless the user does it). For the lead:
`human.html?quality=high&head=ict&beard=full&beardLong=12&dist=0.6` (a long beard hanging over the chest),
`…&beardLong=12&yaw=60&neck=0.5,0,0` (it follows the bowed neck), `…&beard=full&strands=1&strandZone=beard&dist=0.6` (the
beard's guides), `…&browLong=3&dist=0.4` (long brows).

**Left**: the sculpted head has no face guides (its beard is shells); the far-face bake and the painted far rung keep the
painted length; a long beard swings on locks of its own since WP-HAIRCHAINS ([below](#a-fringe-a-bobs-sides-a-bun-and-a-long-beard-swinging-wp-hairchains)); the colour and the

**Left**: the sculpted head (his hair's scaffold, never drawn: WP-NOSCULPTHEAD) has no face guides; the far-face bake and the painted far rung keep the
painted length; a long beard does not swing on chains (it hangs at rest and follows the bones); the colour and the
cross-section of an edit are the scalp's only.

**Files:** `src/operator/hairCards.js` (`faceGuideArrays`, `faceHang`, `hangCollide`, `beardSystem`, `mergeBeards`,
`beardFollow`, `browCardArrays`), `src/sim/hairGuideEdits.js`, `src/sim/hairMask.js` (`eyeballAt`), `src/sim/groom.js`
(`faceEditKey`), `src/operator/hairBuild.js` (`guideField`), `src/operator/hairGroom.js` (`guideSet`, `hangSkin`, the keys),
`src/operator/hairGuideOverlay.js` (`setOnly`, `zones`), `src/rig/strandEditTab.js` (Show, `lengthenZone`),
`src/files/rules/hairGuideEdit.json` (`face`), `src/files/rules/hairMask.json` (`exclude.eyeballs`), `human.html`. **Tests:**
test/beardGroom.test.js, test/hairMask.test.js.

### The moustache a groom of its own (WP-MOUSTACHE)

FEAT-513, round 496; the user, 2026-12-31: "is our current implementation of moustache similar to short scalp or beard hair?
... the mustache can get long too, as scalp and beard with strands", then "moustache: as it's making all the regions uniform
basically: P0". Until now the moustache was the beard's short painted cards in its zone (1.3 cm, at most `lipOver` 2.5 mm over
the upper lip), lengthened only as part of the beard's guides. Now every hair region works alike: the scalp, the beard, the
brows and the moustache each have their guides in 🧵 Strands, their edits, their cards and strands, their far look.

**The styles** (`src/files/rules/hairStyles.json moustache.styles`, `sim/groom.js MOUSTACHE_STYLES`): plain (the old one),
pencil (a thin short line over the lip), chevron (thick, over the upper lip), walrus (hanging over the mouth), handlebar (its
waxed ends swept out and curled up), horseshoe (down past the mouth's corners to the jaw) and Fu Manchu (long thin tails from
the corners, the middle short). Each is its region's base (len, dens, clump, curl, lie), its zone (over the moustache's: its
half width, its low edge by |x|, a pencil's `band`, a horseshoe's `bars`) and its shape: `over` (hangs over the lips), `droop`
over `bend` (its way turning to gravity), `out` and `rise` (swept outward, combed level), `curl` (the tip turned up and round
from `from` of its length), `wax` (stiff), `lenBy` (its length by |x|: a handlebar's ends, a Fu Manchu's tails), `cardsK`.
- **Picked as looks**: `looks.moustache` (none: as before). The Rig's ✂ Groom and the face test (`groomPanel.js humanBases`:
  Moustache beside Beard), human.html's 🧔 beard & moustache tab (a select beside the beard slider), the assistant's
  `setAgentLooks { looks: { moustache } }` (`listLooks` groom.moustacheStyles; `groom.regions.moustache` its fields), the crowd
  (`personLooks.json moustache`: a man with the moustache beard his style by weight, a stream of its own; plain adds nothing).
  `normalizeAgent` keeps a known style only.
- **Alone or with a beard** (`groomBase`): with a clean face (or the old moustache beard) the beard region *is* the moustache
  (zone `moustache:<style>`, `hairBuild.js beardZone`, `moustacheStyleOf`), so its shells, its paint far off and its cards are
  the beard's machinery as the old moustache's were. With a beard that grows (stubble, short, full) it is a region of its own
  (`groom.regions.moustache`, kept by `normalizeGroom`) and the beard's cards and guides leave its zone to it
  (`beardSystem`'s `cut`). The old `beard: 'moustache'` is the plain style alone, its cards byte for byte as before.

**Its guides** (`hairCards.js faceGuideArrays`, `moustacheSystems`; numbers in `hairGuideEdit.json face.moustache`): its own
roots on its zone (`perM2` of its grow-weighted area, 10 to 48, `gap`), each laid as its cards (the face's flow outward from
the philtrum) and then by its style (`moustachePath`), as long as its hair there × `lenBy` (one that does not hang over the
lips no longer than its room to them, as before). Tagged `face: 'moustache'`; its edits are `z: 'moustache'`
(`hairGuideEdit.json face.zones`), matched, clumped and mirrored among its own guides, lengthened in the face's range
(0.3 to 40 ×). Each grows longer its style's way (`grow(k)`: a walrus hangs further, a handlebar's curl rolls further).

**In 🧵 Strands** (`rig/strandEditTab.js`): Show › Moustache; Move, Lengthen, the clump, ⇋ Mirror, thickness, comb (a moved
tip), reset and undo as for the beard; the readout names a moustache strand. Saved with the groom into the agent (human.html
keeps the style with it: `looks()` moustache). `lengthenZone(zone, k, to)`: with `to` (m) every guide of the zone made that
long.

**Over the lips, never through them** (`mouthGuard`, `lipFront`, `moustacheFollow`; numbers in `moustache.guard`): the lips'
vertices (rest `lipDistance` under 0, in front of `lipsZ`) are binned by x (2.5 mm); each bin keeps its front (the most
forward z) and its height. A moustache point past `skip` (3 mm) along its hair over a bin's height (or `below` under it) is
held `pad` (1.2 mm) in front of the front of its bin and both neighbours: in its guide's path, on its cards as built, and
each time the face moves (`beardFollow` calls `moustacheFollow` with the lips as drawn: the jaw open, chewing, a smile, joy,
surprise, the speech visemes' funnel and pucker). The teeth and the inside of the mouth are behind the lips, so the hair stays
out of them. Each card is rooted on its upper-lip triangle (`beardFollow`), so it moves with the upper lip.
- **Waxed ends keep their curl**: a style with `wax` ≥ 0.5 (the handlebar) has no hang: its cards turn with the upper lip's
  skin and keep their shape. **Loose tails swing**: a walrus's and a Fu Manchu's hairs past `face.long.skin` hang (`B.hang`),
  are skinned on down to the neck and chest by height and swing on the beard's locks (WP-HAIRCHAINS `beardLockGroups`).

**Detail by distance** (the user's rule; no Graphics switch): the moustache's cards and strands are merged into the beard's one
geometry, a prefix a level (`mergeBeards`): close up (levels 3, 4: high, ultra) cards and single strands, near (1, 2) cards
only, far (level 0) the painted short look: the beard region's shells and the skin's paint (the moustache alone paints its own
zone). Its code is CPU only (the cards' geometry and its follow): no shader term, so the figure's close, near and far programs
(`shaderCompile.json`) and their budgets are as they were.

| a full beard and | cards (ultra) | of them the moustache's | steps a card |
|---|---|---|---|
| none | 2020 | (its upper lip in the beard's) | 3 |
| plain | ~2050 | ~106 | 3 |
| walrus | ~2065 | ~160 | 8 |
| horseshoe | ~2127 | ~467 | 8 |

Building a moustache's cards takes about 16–32 ms in node (alone), its guides 12–30 ms; its follow as the face moves reads
the lips' 1.2 k vertices and its own cards (a fraction of a ms).

**For the lead** (bench shots: none change unless a figure has `looks.moustache`; crowds with the moustache beard may now show
a style): `human.html?quality=high&head=ict&moustache=handlebar&dist=0.5`, `…&moustache=walrus&dist=0.5&expr=joy`,
`…&moustache=fuManchu&dist=0.7&neck=1.2,0,0` (the tails swing), `…&beard=full&moustache=horseshoe&dist=0.6`,
`…&moustache=walrus&moustacheLong=6&dist=0.5&say=hello` (a long one while speaking),
`…&moustache=chevron&strands=1&strandZone=moustache&dist=0.5` (its guides), far: `…&moustache=walrus&dist=8`.

**Files:** `src/operator/hairCards.js` (`moustacheShape`, `moustacheLenBy`, `moustachePath`, `lipVertices`, `lipFront`,
`mouthGuard`, `moustacheFollow`, `moustacheSystems`, `beardCardArrays`, `beardSystem`, `mergeBeards`), `src/operator/hairBuild.js`
(`beardZone`, `moustacheStyleOf`), `src/sim/groom.js` (`MOUSTACHE_STYLES`, `moustacheOf`, `groomBase`, `groomKey`),
`src/operator/hairGroom.js`, `src/rig/strandEditTab.js`, `src/rig/groomPanel.js`, `src/rig/faceTest.js`, `src/ai/agents.js`,
`src/sim/personLooks.js`, `src/editor/assistantTools.js`, `src/editor/assistantStudio.js`, `human.html`,
`src/files/rules/hairStyles.json` (`moustache`), `src/files/rules/hairGuideEdit.json` (`face.moustache`),
`src/files/rules/personLooks.json` (`moustache`). **Tests:** test/moustache.test.js, test/beardGroom.test.js. Limits:
[known limitations](../known-limitations.md#the-moustache-a-groom-of-its-own-feat-513-wp-moustache).

### At the barber: shaved hair falls, one undo history (WP-BARBER)

FEAT-419, round 326; the user's answers 668, 669, 684, 685 and 699 (2026-12-30): "shaving makes the hair fall off as if
someone is actually at a barber" and "we can groom in multiple steps and go back one step at a time (beard, scalp, then
shave, then dye, then undo the dye; not go back to the beginning and redo three steps)". All of it is in the Rig's ✂ Groom
tab (`rig/groomPanel.js`).

**One undo/redo history** (`src/sim/groomHistory.js GroomHistory`). A step is the groom as it is after it (a snapshot: the
groom as saved, `normalizeGroom`'s, and the style base: the hairstyle, the beard, the hair's colour) and a label. These are steps:
- a groom brush's stroke (comb, grow, ✂ cut, fill, ▢ thin, clump, curl, 🎨 paint, pattern, reset);
- a zone's stroke (🌱 Grow here, 🪒 Shave, Shift's erase);
- a zone made, renamed, cleared, removed or filled from a preset, and its properties;
- a region's slider or colour, and ↺ Region as the base;
- the hairstyle, the beard and the hair's colour (a dye);
- the strands' edits (🧵 Strands);
- an animal's species preset used.

A step that changes nothing is no step (a click beside him, an erase over nothing). **Ctrl+Z** puts back the groom as it was
before the last step, whichever block made it. The dye is undone, the shave before it kept. **Ctrl+Y** or **Ctrl+Shift+Z** does
it again. A new step drops the steps undone. The groom's ↶ ↷, the 🌱 block's and 🧵 Strands' are the same history. The
read-out under them says how many steps back and forward and which step ↶ takes (its title too). Putting a step back
loads each part in place:
- `GroomDoc.load` (the grid);
- `hairZoneBlock.load` (each zone's mask decoded into the HairMask it had, so what holds it sees the change);
- `strandEditTab.load` (the overlay's edits);
- the style base through `env.setBase` (the Rig's: `baseOf` reads it unset as unset);
- then one save.

The blocks' own histories (`GroomDoc.undo`, `HairMask.undo`, `HairGuideOverlay.undo`) stay for the places that use them alone
(an object's 🌱 Hair section, the face lab's 🧵 Strands panel). At most `barber.json history.max` (100) steps back.

**The cut hair falls off him** (`src/operator/hairClippings.js HairClippings`, `src/sim/hairClippings.js ClipSim`):
- **Which brushes drop hair**: each dab of 🪒 Shave, and of the groom brushes in `clippings.brushes` (✂ Cut, ▢ Thin), drops the
  hair drawn under the brush. These are his hair meshes' vertices (`hairMeshes`: the shells, the cards, the clump cards, the
  beard's and the brows' cards) within the radius and `reach` of the brush, in each mesh's own frame (its bind matrix's
  inverse; a head zone's point by `fromHead`), found through a grid cached by the geometry (the draw range's vertices only).
- **How many**: `share` of them at strength ½ and up, at most `perDab` a dab, each vertex once a stroke, mirrored when the brush is.
- **Each clipping**: a stick of two points where the vertex is drawn now (skinned), its colour the card's tip (`aTip`, else
  his hair's or the zone's colour), its length the zone's hair × `lenShare` within `len` (2 mm to 6 cm).
- **How it moves**: Verlet. Gravity against the air's `drag` (a hair falls slowly), with a `flutter`. It is pushed out of his
  hair's colliders (`HairRig.chainColliders`: the head, the torso padded by what he wears, the collar, the upper arms). It
  slides off them with `friction` (the speed into the surface taken off), lands on his floor (his frame's y = `floor`), lies
  there for `life` s, fades over the last `fade` s, and is gone. At most `max` at once; the oldest go first.
- **How it is drawn**: `THREE.LineSegments` under his group with a stock `LineBasicMaterial` (vertex colours with alpha),
  stepped in its own `onBeforeRender` only while some are alive.
- **Detail by distance**: nothing falls when the camera is further than `clippings.maxDist` (3 m) from the brush (the close
  rungs), and where his hair is not drawn as meshes (the painted rung) there is nothing to cut. Nothing is added to the
  figure's programs (vertex outputs and the bodyFix fragment unchanged).

**His hair not made again for nothing** (the user's 669, `HairRig.drawKey`, `unchanged`): `set` and `live` make his
meshes again only when what they are made from changed. That is the groom's keys with the body zones left out (his body
hair is `bodyHairFig.js`'s, keyed there), the style, his face as sculpted, the body hair's switch, the meshes it hangs on,
the brows' tint, and set or live. A brush stroke still open is always drawn. The Groom tab draws a man's hair once at a
stroke's end (by the save: his looks), not twice. A stroke that changed nothing neither saves nor draws. The sculpt mode
makes his hair again only when the body hair's switch changes.

**The brush ring** (the user's 699): wherever the pointer is on him on the Groom tab, the ring's band is at least `ring.px`
(2.5 px) wide on screen, with a disc inside it tinted by the brush (`ring.fill`). It is shown again where it was as the radius
changes ([ and ], the slider). The 🌱 zone's mask stays shown as points while its tool is on. Shift with a hair brush is
still erase, back to the zone's default (684).

**Numbers**: `src/files/rules/barber.json` (history, clippings, ring).

**Bench shots**: none change (nothing falls or is undone unless the user brushes). For the lead: the Rig, a bearded man,
🗿 Sculpt…, ✂ Groom, the camera at his face. 🪒 Shave down a cheek: clippings fall over the chest to the floor. Ctrl+Z,
Ctrl+Y over a beard, scalp, shave and dye sequence.

**Files:** `src/sim/groomHistory.js`, `src/sim/hairClippings.js`, `src/operator/hairClippings.js`, `src/rig/groomPanel.js`,
`src/rig/hairZonePanel.js`, `src/rig/strandEditTab.js`, `src/rig/sculptPanel.js`, `src/sim/groom.js` (`GroomDoc.load`),
`src/operator/hairGroom.js` (`drawKey`, `unchanged`), `src/files/rules/barber.json`. **Tests:** test/groomHistory.test.js,
test/hairClippings.test.js, test/hairZonePanel.test.js, test/groomFigure.test.js.

### A fringe, a bob's sides, a bun and a long beard swinging (WP-HAIRCHAINS)

FEAT-374, round 333; the lead's triage of the user's 728-730 (2026-12-30). Until now only the hair hanging below the nape
swung, on the ring's chains ([above](#hair-that-swings-and-blows-in-the-wind-wp-hairswing)). A fringe, a bob's sides, a bun,
an updo and a long beard (WP-BEARDGROOM's cards past 3 cm) moved only by the shader's bend and followed the head rigidly.
Now they swing on short chains of their own, the **locks**. At the close rungs they swing with the head's motion, the wind and
gravity, as long hair does, and the colliders keep them off the face, the neck, the chest and the shoulders. Farther away they
keep the shader's bend.

**The locks** (`src/operator/hairChains.js`, numbers in `src/files/rules/hairStyles.json` `locks`). Each lock is a chain of
`links` (4) links. Its root rides the head; its links are posed and swung as the ring's are (`HairChainSim`, the swing of
WP-HAIRSWING). Each class has its own `sim` numbers (`locks.classes`) and its own swing (`hairSwing.json styles`):
- **fringe and lock** (`scalpLockGroups`): the scalp's guides that do not reach the ring. These are the guides whose lowest
  point is above `sim.rootY − sim.minDrop`, or every guide when the style's `sim.ring` is false (the bob). A guide counts if it
  is at least `minLen` long and its tip hangs `minDrop` below its point at `from` of its length; the root's share stays on the
  head. Guides are binned by their root's angle round the head (`bins` 12). A bin of `minGuides` makes a lock: the mean of
  their paths from that point to the tip. A bin within `fringeArc` of the front is a fringe (its own stiffer, shorter swing);
  the others are locks and swing as the style does (a bob's).
- **knot** (`knotGroup`): a bun's or an updo's coil is one chain from its tie, through the coil's middle and past it by
  `knot.past` × its radius (an updo's roll included). It is stiff and heavy, so it barely moves. A tied style has no other
  locks.
- **beard** (`beardLockGroups`): a long beard's cards whose tip hangs (WP-BEARDGROOM's `hang` ≥ `beard.hang`), binned by
  their root's head-local x across the chin (`beard.bins` 5). Each lock runs from where its cards start to hang. Its tip rests
  a little on the chest (`anchor`).
- **At rest** (`lockRest`): each point is kept out of the colliders by its own pad (how much nearer the body its guides lie,
  + `sim.spread`), as the ring's are, so at rest nothing moves (the cards are as built).
- **The colliders**: the body's (the torso, the upper arms, the ragdoll's neck capsule, a worn collar), plus two of the locks'
  own (`locks.colliders`, head-local through the head's frame: `headColliders`). These are an elliptic section round the skull
  and face on the head bone, and the neck under the chin (an open cylinder, WP-BEARDGROOM's `face.long.neck`) on the neck bone.

**The skin** (`lockSkin`, `hairSkin`). A card vertex is skinned to its two nearest locks within `reach` (`knot.reach`,
`beard.reach` for those). The two are blended by distance, and each share fades in over `band` from the lock's root and out by
the distance. On a lock the vertex takes the two links either side of where it lies along it. The rest stays as before (by
height: head, neck, chest; the ring's chains below the nape). The beard's hanging vertices (`hangSkin`) go to its locks the same
way, and their root part still follows the jaw's triangle (`beardFollow`).

**The bones**. A scalp rig has his bones, the ring's 60 (`RING_BONES`) and always `locks.max` (16) × 4 locks' bones
(`LOCK_BONES`), so a rig's bone count never changes when its hair is grown again. A bob or a bun now gets a rig: before, it had
no chains and stayed on his skeleton. Only the bones a chain moves are put under the rig's group (WP-CLOTHCOST). The still
ones (the ring's, for a style without one, and the locks' past its own) stay in the skeleton with their identity matrices
and no weight, so no world-matrix pass of his figure works them out or walks past them. Before this, a bun's one 4-link knot
carried 124 bones into every such pass, several a frame. The step's colliders are moved into ones kept from the last step
(`hairChains.js movedColliderInto`, `HairRig.stepColliders`), and the head's and chest's skinning matrices go into kept
arrays, so a step makes nothing new. `chainColliders()` still returns new ones to whoever keeps them (the clippings, the
tests). A long beard has its own rig: his bones and `locks.beardMax` (6) × 4 (`BEARD_BONES`). The
mesh's skinning is three's own; no shader change, so the figure's vertex outputs and fragment are as they were. The scalp's
strands' overlay rides its locks too (`hairGuideOverlay.js skinRig`).

**How far, by the tier** (`render/quality.js figureLadder.hairSwing`, a step of `hairSwing.json lod.steps`, read by
`sim/hairSwing.js swingReach`). Within `chain` m every link of the ring and the locks is sprung. Within `sway` m one spring sways
them all. Past that the hair has no swing (the pose alone) and the shader's bend.

| tier | step | swings fully within | sways cheaply within |
|---|---|---|---|
| ultra | 4 | 9 m | 30 m |
| high | 3 | 7.5 m | 25 m |
| medium | 2 | 6 m | 20 m |
| low | 1 | 3 m | 12 m |
| lowest | 0 | none | 8 m |

The distance decides: the shells' rung (`settle`) now swings fully within reach too (`lod.modes.settle` is `chain`). Before,
medium, which never draws the strands, only swayed. The painted rung has none. Close up a lock's step costs about as much as a
ring chain's (a few µs a lock).

**Bench shots**: none of the still shots change (a still head in still air: every lock at rest). For the lead, by tier
(`&quality=`):
- a bob turning its head, close: `human.html?quality=high&hair=bob&yaw=60&dist=0.9&neck=1.2,0,0` (turned) and `&neck=0,-0.5,0` (looking down); far
  (`&dist=8`, then `&dist=25`);
- a long beard bowing: `human.html?quality=high&head=ict&beard=full&beardLong=12&dist=0.6&neck=0,-0.5,0` (looking down), `&neck=1.2,0,0` (turned);
- in the wind: `…&wind=8,90,0.6`;
- a bun: `&hair=bun&yaw=160&neck=1.2,0,0`.

**Files:** `src/operator/hairChains.js` (`scalpLockGroups`, `knotGroup`, `beardLockGroups`, `lockRest`, `lockSkin`,
`hairSkin`, `lockSims`, `headColliders`), `src/operator/hairStrands.js` (`scalpLocks`), `src/operator/hairCards.js` (the clump
cards' `locks`), `src/operator/hairGroom.js` (`chainRig`, `chainStep`, `headCols`, `bindColliders`, `hangSkin`, the beard's rig),
`src/operator/hairGuideOverlay.js`, `src/sim/hairSwing.js` (`swingReach`, `swingLevel`), `src/render/quality.js`
(`figureLadder.hairSwing`), `src/files/rules/hairStyles.json` (`locks`, the bob's `sim.ring`), `src/files/rules/hairSwing.json`
(`styles` fringe, knot, beard; `lod.steps`). **Tests:** test/hairLocks.test.js, test/hairSwing.test.js, test/hairFollow.test.js.
**Limits:** [known limitations](../known-limitations.md).

### Hair accessories: a tiara, a hairband, clips, a hair tie (FEAT-459)

WP-HAIRACC, round 391; the user's additional features (2026-12-30). Jewellery and accessories worn in the hair: a diadem or
a tiara on the crown sitting on long hair with the hair under it pressed, not through it; a hairband; clips and pins; a
scrunchie or an elastic round a ponytail, a bun or each braid. They are models of the jewellery library
([jewellery as a library](clothes-and-kit.md#jewellery-as-a-library-feat-368)), chosen and saved as the rest of his
jewellery (looks.jewellery: human.html's 💍 jewelry tab, the Rig's face lab and Agent tab, `&jewels=`, the assistant's
setAgentLooks and listLooks), and held by his hair's own groom.

**The models** (src/files/rules/headJewellery.json, kinds `haircrown`, `hairband`, `hairclip`, `hairtie`; baked by
scripts/bakeHeadJewellery.mjs, CC0, our own): `hair-tiara`, `hair-diadem` (a circlet), `hairband-plain`,
`hairband-tortoise`, `hairband-velvet` (30 mm wide), `hair-clip-barrette`, `hair-clip-pearl`, `hair-pins` (a pair),
`hair-scrunchie`, `hair-tie-elastic`. Their non-metal parts are stones of the material library's plastic, fabric and rubber
(black plastic, tortoiseshell, red velvet, black satin, black elastic); a piece's `part` may say stone over its type's
(a hairband's ring). A model's `hair` says how it sits:
- **band** (a tiara, a diadem, a hairband): a plane of the head's frame (src/files/rules/hairAccessories.json `bands`: its
  middle `c`, normal `n`, the way to its arc's middle `u`, its `arc` and width `w`; fitted against the ICT head so its ends
  are above or behind the ears). Made round its middle with its inner side at `R0`; worn, it is bent to his own skull
  (operator/headJewels.js: `bandFit`, in `fit.rows` rows across its width at `fit.bins` angles, the skull's distance from
  the band's middle in its plane; each vertex's distance set to that plus the press's gap and clear), once a rest head.
- **patch** (clips, pins) `{ len, w }`: at a hair point (`points`: above the ear either side, at the back across, above the
  temple either side; a clip a place, several at once), out from the head's middle to his skull plus `press.clipGap` and
  `press.clear`, laid along the hair there.
- **tie** `{ R0 }`: a ring round where the style ties the hair (`ties`: a ponytail's tie moved down its tail, a bun's or an
  updo's tie out along its knot's axis, each braid's end), scaled across to the hair's radius there.

**The hair pressed** (operator/hairStrands.js `strandArrays`, sim/hairAccessories.js `hairPress`). His groom takes the
press of what he wears in his hair (`pressGroom`: G.press, its key after the groom's shape key, so the cards, strands,
shells and kept builds are made again when it changes; the strands' seed is not, so the same guides grow). The hair's own
collide, which every guide point, clump card and strand passes through, holds a point under a band's or a clip's line
(within its half width of the plane and inside its arc) to the skull plus `press.gap` (a clip's `clipGap`), rising by
`rise` over `soft` past its edges; a point more than `reach` out from the skull is not held. Round a tie, a point within
its ring's width is drawn in to its radius. The band is drawn at the skull's distance in its plane plus the gap and
`clear`, so the pressed hair lies inside it. The scalp's shells (hairBuild.js `shellArrays`, the near rung's cover) grow
no longer than the gap under a band or a clip. No shader changes: the figure's vertex outputs and the skin's fragment are
as they were.

**Held by the hair** (operator/hairGroom.js `placeTies`, `tieDraw`). The tie places come with the hair's arrays
(`userData.ties`: the place at the bind, its frame, its radius and the hair's skin there: `hairSkin` by the chains and
locks). Each frame the tie's mesh is hung under the hair's mesh and drawn at its place's skin: the bones there blended by
their weights as the cards' vertices are, so a ponytail's tie rides the head, a bun's its knot's lock, a braid's its
chain as the braid swings. Loose hair has no tie place: the tie is not drawn.

**By rung** (`hairAccessories.json` `lod.rung`, render/people.js RUNG): drawn at the close and near rungs, none past them
(the painted cap; operator/kitGear.js `setHair`); the earrings and the rest of his jewellery stay the close rung's.
Under a helmet, a hood or a coif they are hidden (`jewelsUnder`). The press is in the hair's geometry, at every rung its
cards and strands are drawn.

**Bench shots** (the lead's): `human.html?hair=longWoman&jewels=hair-tiara&dist=0.6&yaw=20` (and `&yaw=160` behind),
`&jewels=hair-diadem`, `&jewels=hairband-plain`, `&jewels=hairband-velvet&yaw=90`,
`&jewels=hair-clip-barrette,hair-pins@pinTempleR&yaw=-70`, `human.html?hair=ponytail&jewels=hair-scrunchie&yaw=160&dist=0.8`,
`&hair=bun&jewels=hair-tie-elastic&yaw=160`, `&hair=braids&jewels=hair-scrunchie&yaw=150&dist=1.2`; turned
(`&neck=1.2,0,0`) to see a braid's tie ride its chain. None of the existing shots changes (nothing worn in the hair: the
same hair).

**Files:** `src/sim/hairAccessories.js`, `src/files/rules/hairAccessories.json`, `src/files/rules/headJewellery.json`,
`src/sim/headJewellery.js` (the hair points' labels, a piece's part), `src/operator/headJewels.js` (`hairAccParts`,
`bentGeometry`), `src/operator/hairStrands.js` (the press in collide, `tiePlaces`), `src/operator/hairCards.js`,
`src/operator/hairBuild.js` (the shells), `src/operator/hairGroom.js` (`pressGroom` on set and live, `placeTies`),
`src/operator/kitGear.js` (`setHair`, `shownOf`), `src/operator/rig.js` (`setJewellery`, `applyLadder`),
`scripts/bakeHeadJewellery.mjs`, `human.html` (the clip's place). **Tests:** test/hairAccessories.test.js,
test/headJewellery.test.js. **Limits:** [known limitations](../known-limitations.md#people).

### One brush set for people and animals; the head tag as skin (WP-FURBRUSH)

FEAT-377 and FEAT-419, round 325; the user's answers 657 ("make uniform"), 649, 693, 698 and 700 (2026-12-30).

**Animals get the people's hair brushes.** This covers the dogs, cats and the fox (the merged coats), the horses and the other
hoofed beasts (the skinned hide), and the dog head object. The Groom tab on an animal (`rig/groomPanel.js openCreatureGroom`) and
the dog head's ✂ Groom panel (`ui/headClothLab.js`) hold the same 🌱 block (`rig/hairZonePanel.js`, env.kind `creature`).
It has 🌱 Grow here, 🪒 Shave with falling clippings, the groom brushes (length, fill, ▢ thin…), the same ring, overlay and
one undo history (`sim/groomHistory.js`).
- **The zones** (`sim/hairMask.js normalizeZones(Z, { creature: true })`, kept by `normalizeGroom` for a dog or an animal) are
  masks in the creature's rest frame (`hairMask.json frames.coat`: x its left, y up, z its nose; its cell
  `creature.dogHead.cell` on the dog head, else the groom's). There are two kinds:
  - **The built-in coat** (`creature.builtIn`): the coat as its kind has it is the default. 🪒 Shave takes it away, 🌱 puts it
    back. Where it grows g, its length is × g^`grow.lenPow` and its density × min(1, g × `grow.densGain`). A light shave
    shortens it; a full one leaves the skin bare.
  - **＋ New zone of its own** (base `coat`: a longer ruff, a clipped patch, another colour): where it grows and beats the
    coat, its own length, density, clump, curl, lie and colours.
- **How the zones are read** (`src/sim/coatZones.js`: `coatZones`, `coatAt`, `coatField`): at each vertex's rest point.
  - The merged coats: `render/furGroom.js applyCreatureGroom`, aGroom.
  - The beasts' hide: `render/beasts.js` → `sim/kindGroom.js hideGroom`, aKindG. The zones are part of `ownGroomKey`.
  - The guard-hair cards: `render/coatCards.js`; a card where the coat grows under `creature.cardGrow` is dropped.
  - The dog head: `render/dogHead.js groomDogHead`, aHair, aKindG and colour. A zone of its own does not grow where the
    head is bare (its nose, its eyes: `creature.dogHead.bare`).
- **Clippings on an animal**: 🪒 Shave sprays `barber.json clippings.coat.perDab` clippings under the brush
  (`HairClippings.spray`; the coat's colour, its length). They fall to the creature's floor (the `floor` option), kept off
  its body since WP-APEFUR (below).
- **The dog head's groom** is a draft in this browser (localStorage `moge.dogHeadGroom`) until it is saved into its entry
  (WP-APEFUR, below); the ✂ Groom panel's pointer goes to the brush, and Pull pulls only when ticked.

**The built-in scalp, brows and beard** (693, 698) now have the own zones' look. Their **thickness** (`thick`) and **root
darkness** (`rootDark`) are kept on the zone (`hairMask.json builtInLook`) and baked the way an own zone's are: the beard's and
brows' cards (`operator/hairCards.js`) and the shells' root shade (`operator/hairBuild.js`), with or without a painted mask.
Their other properties (length, fill, clump, curl, lie, colours) are their groom region's. The 🌱 block shows every slider for them:
a region field goes to the region (`env.setRegion`), a look field to the zone. The assistant's `setHairZone` takes the same
split, and `paintObjectHair` takes `thick` and `rootDark` on a built-in.

**The head tag is skin, by region** (649): an object's piece that was tagged `head` is `skin` with its region, `skin:head`.
The face's parts keep their own regions: `skin:mouth`, `skin:lips`, `skin:nose` (a nostril, a snout), `skin:lids` (an eyelid);
see `objects/pieces.js SKIN_REGIONS`, `skinRegionOf`. An old file's `head` tag reads as `skin`, `skin:head`
(`normalizePiece`). The head hint (`objects/headFace.js headKindOfPiece`, `headPiecesOf`: the skin:head piece before a face
part) and the object's hair (`objects/hairGroom.js`) read the skin's region. No hair grows on the mouth, the lips or the lids
(`objectHair.json bareSkin`).

**An object's brush paints the piece under it** (700): each dab's hit carries the piece of its triangle (`objects/stage.js
rayHit` `tri`, through the geometry's region order; `objects/panel.js`). The zone keeps those pieces (`pieces`, at most
`hairMask.json objectPieces`), and it grows on their triangles alone, not on a neighbouring piece's.

**Detail by distance**: nothing new. The coats' rungs read the same attributes; clippings only within `clippings.maxDist`.

**Numbers**: `src/files/rules/hairMask.json` (frames.coat, bases.coat, creature, builtInLook, objectPieces),
`hairZonePanel.json` (brush.radius.coat, creatureZone), `barber.json` (clippings.coat), `objectHair.json` (bareSkin).

**Bench shots**: none change (only a brushed coat or zone draws differently).

**Files:** `src/sim/coatZones.js`, `src/sim/hairMask.js`, `src/sim/groom.js`, `src/sim/kindGroom.js`, `src/render/furGroom.js`,
`src/render/beasts.js`, `src/render/coatCards.js`, `src/render/dogHead.js`, `src/ui/headClothLab.js`, `src/rig/groomPanel.js`,
`src/rig/hairZonePanel.js`, `src/operator/hairClippings.js`, `src/operator/hairZones.js`, `src/operator/hairCards.js`,
`src/operator/hairBuild.js`, `src/objects/pieces.js`, `src/objects/headFace.js`, `src/objects/hairGroom.js`,
`src/objects/stage.js`, `src/objects/design.js`, `src/objects/panel.js`. **Tests:** test/furBrush.test.js,
test/headFace.test.js, test/assistantObjects.test.js.

### The apes' fur in the coat zones, clippings on the body, the dog head's groom in its entry (WP-APEFUR)

FEAT-377, round 442: the three things WP-FURBRUSH left.

**The apes' and monkeys' sculpted fur reads the coat zones** (`render/apes.js groomSculptFur`, render/monkeys.js the same).
Their coat is shells over a sculpt, not merged fur or a hide, but it now takes the zones every other creature's coat takes
(`sim/coatZones.js`), at each vertex's rest point in the sculpt's own frame (x its left, y up, z its nose):
- **Its species' coat** (`coats.<species>.groom.zones` in its creature's 📦 entry, or this browser's kept preset): read on the
  template, so every ape of the species wears it; made again when the coat changes (a new kept preset, a save into the entry).
- **An ape's own groom** (`m.groom` on the world's ape or monkey: its regions and flow over its kind's, field by field,
  `sim/kindGroom.js beastGroom`; its zones instead of its kind's): shells of its own sharing the template's skin, kept on the
  template by its key (`ownGroomKey`, rules fur.json `own.cache` of them).
- **What a zone does**: the built-in coat shaved or grown back (length × g^lenPow, density × min(1, g × densGain)); a zone of
  its own its length and density where it wins, and now its **colours**: `sim/kindGroom.js hideGroom` returns `paint` (its
  root, linear, × how much it wins) and its tip's shade, and the ape's shells and coat cards take the sculpt's colours under
  that paint. The weather (wet, snow, mud through its coat's map, render/coatTraceFx.js) lies on it as before.
- **The coat cards** (`render/coatCards.js buildSculptCards`) are made for the zones it is drawn with (one set a template for
  each): no card where its coat is shaved, the zone's colours; a figure's cards are made again when its zones change.
- **In the Rig**: the stand-in of an ape or a monkey (`?pick=cr:gorilla`) has **✂ Groom its coat…** in its Looks pane
  (`?groomCoat=1` opens it): the same tab as a dog's (`rig/groomPanel.js openPrimateGroom`: the 🌱 block, 🪒 Shave, the brushes,
  one history), brushed on its sculpt's rest (`render/furGroom.js pickCreature`), drawn as the stand-in's own groom, and
  **⭐ Keep as species preset** writes it into its creature's entry (`saveCoatToEntry`: `coats.<species>.groom` with its zones).

**A creature's clippings are kept off its body** (`operator/hairClippings.js bodyColliders`; `HairClippings` option `body`).
When the first clipping falls, its meshes (`env.clipBody()`: a dog's or an animal's skinned meshes, a beast's hide, an ape's
skin, the dog head's mesh) are fitted with rounded boxes: one a bone round the vertices it carries most, in its pose then
(`sim/hairClippings.js fitCollider`: its axes the points' spread, its radii the share `q` of them inside, × `scale`); a mesh
with no bones (the dog head) in `clusters` of its vertices (`clusterPoints`). Each frame they move with their bones (or the
mesh) since then, and the clippings are pushed out of them (`pad` off: the coat's depth) as a man's are out of his colliders:
sprayed inside the body they come out of it, falling on its back they slide and come to rest there or fall on to the floor.
Fitted again when its meshes change (another level of detail).

**The dog head's groom is saved into its entry** (`objects/animalHead.js saveAnimalHeadGroom`, `entryWithHeadGroom`): its
`animalHead.groom` (an older entry's top-level `groom` read the same and taken off), written by the dev server's object save
(POST /__dev/objects, scripts/devObjects.mjs; its picture and files kept). The ✂ Groom panel (ui/headClothLab.js) keeps each change
as a draft in this browser at once, and **💾 Save to its entry** (or closing the panel with changes unsaved) writes it there; once
written the draft is dropped, so a reload reads the entry's groom and it ships with the object.

**Detail by distance**: the zones change what the coat's rungs already read (no new rung work); the clippings and their
colliders only within `clippings.maxDist` of the brush (the close rungs).

**Numbers**: `src/files/rules/barber.json` (`clippings.coat.collide`: q, scale, minPoints, maxPoints, clusters, pad);
`hairMask.json` (`frames.coat`, `creature`); `fur.json` (`own.cache`).

**Bench shots**: none change by themselves (no shipped coat has zones yet); a gorilla or macaque with a zone painted shows it.

**Files:** `src/render/apes.js`, `src/render/monkeys.js`, `src/render/coatCards.js`, `src/render/furGroom.js`,
`src/sim/kindGroom.js`, `src/sim/hairClippings.js`, `src/operator/hairClippings.js`, `src/rig/groomPanel.js`,
`src/rig/creatureStandIns.js`, `src/rig/stage.js`, `src/objects/animalHead.js`, `src/ui/headClothLab.js`.
**Tests:** test/apeFur.test.js.

### The crowd's face and body hair: by reference, packed, by quality tier (WP-CROWDHAIR)

FEAT-419, round 328; the user's answers 659 and 667 (2026-12-30).

People in the crowd now get the face and body hair presets: a goatee, sideburns, a chinstrap, a hairy chest, legs or arms.
Nobody keeps his own copy of a preset's mask: everyone points at one shared mask.

**Presets by reference** (`src/sim/hairMask.js`). A zone made from a preset is saved as `{ base, preset, amt, own? }`. A person
keeps only these three things:
- the preset's id;
- its amount (0..1, on `hairMask.json ref.amtStep` steps);
- his own changes (`own`: a packed signed delta, only if he painted over the preset).

The rest works like this:
- `presetMask(name)` paints the preset's mask once, at its frame's packed cell, and every zone that names it shares it.
- `zoneMask` gives a `RefMask` view: it reads the preset's mask × the amount, plus his changes. It copies nothing to read.
  `full()` builds the whole mask once, only for the Rig's overlay or a box.
- Two people with the same preset and amount share one view. Their body hair chart is also shared (see below).
- In the Rig, the 🌱 block paints on the whole mask (`zoneFullMask`) and saves it as a mask. `normalizeZones` then turns it
  back into the reference plus his changes. A mask written over a reference always wins. 🪒 erase still goes back to the
  default.
- A built-in zone can be a reference too, but only to a preset of that zone (`chest` ← chest or belly, `beard` ← cheeks or
  neck).

**Old saves still load.** A full mask that names its preset (the Rig's *Fill from a preset*, the assistant's `paintHair`) is
converted on load (`asRef`). It becomes the reference plus the cell-by-cell difference, when that gives the same mask back
exactly and is smaller. Otherwise the mask is kept whole. A zone with no preset keeps its mask, packed.

**Packed masks** (`HairMask.encode`, version 2, lossless; `hairMask.json pack`):
- the cells' box, then runs along a scan of that box: one value, a byte a cell, or nibble steps;
- the shortest of three axis orders is kept;
- version 1 texts still load.

A man's **body** masks are kept on a grid twice as coarse (16 mm, `pack.coarse.bind`). The body hair's chart and cards read
them at that size anyway. Each coarse cell takes the strongest of the fine cells round it, rounded the same way on both sides,
so a mirrored mask stays mirrored. Head masks keep their 3 mm cell, so a moustache's edge stays sharp.

**The crowd's draw** (`src/sim/crowdHair.js crowdZones`, `src/files/rules/crowdHair.json draw`; `sim/personLooks.js personOf`
on a stream of its own, so the rest of each person is drawn as before):
- **Face:** 40 % of the men get one face preset, chosen from a table for their beard style, at amount 0.6–1.
- **Body:** 55 % get 1–2 body presets (chest, belly, back, shoulders, arms, forearms, legs, hands), at amount 0.35–0.9, plus
  up to 0.2 more with age.
- **Women** ([FEAT-468](../../plans/PLAN.md#feat-468), the user's 817): 45 % get 1–2 light body presets (forearms most,
  armpits, shins), at amount 0.1–0.3, plus up to 0.05 with age (`draw.woman.body`); no face presets.
- **Hair accessories** (FEAT-468, the user's 873; `src/files/rules/hairAccessories.json crowd`, `personOf` on a stream of
  its own): now and then a crowd person wears a hair tie, clips, a hairband or (rarely) a diadem. Each kind has a chance by
  sex, the hair styles it fits (a tie only on a ponytail, a bun, braids or an updo; a band or clips on hair long enough) and
  an age range; the model is drawn by headJewellery.json `crowd` weights; one piece on the crown at most. They go into
  `looks.jewellery` and are drawn as any hair accessory: close and near rungs only.

`personLooks` marks looks whose groom comes from the person (`personGroom`). A groom of his own (the Rig's, a saved agent's) is
never cut by the tier.

**By quality tier** (`render/quality.js TIER_SECTIONS.crowdHair`, `LIVE.crowdHair`; `crowdHair.json tiers`).
`operator/rig.js setLooks` runs `crowdHairLooks`. It puts each person of the crowd in a class, by a hash of his own seed:
- **cards**: everything. His face zones' cards (with his beard's) and his body cards rooted by his chart, within `cardsNear`
  and at the close rung.
- **painted**: his body zones baked into his skin's chart, within `paintNear`. His face zones are drawn as shells, with no
  zone cards. His body cards follow the formulas, not his chart.
- **tint**: his drawn zones are dropped and nothing is made for them. He looks as before: the colour his beard style and his
  body hair amounts give.

| tier | cards | at least painted | cardsNear | paintNear |
|------|------:|-----------------:|----------:|----------:|
| ultra | 100 % | 100 % | 6 m | 40 m |
| high | 60 % | 100 % | 4 m | 25 m |
| medium | 25 % | 70 % | 3 m | 15 m |
| low | 0 | 35 % | — | 8 m |
| lowest | 0 | 0 | — | — |

**Detail by distance**: no new Graphics switch. Past `paintNear`, a crowd person's skin reads the shared default chart
(`operator/bodyHairMaskFig.js bodyHairChartOn(fig, d)`). His zones' cards appear only within `cardsNear` (`cardsShown`:
`operator/hairGroom.js` for the beard's cards, `operator/bodyHairFig.js` for the body's). The existing ladder adds the rest:
strands and cards at the close rung, shells near, paint far.

**Charts shared**: `bodyHairMaskFig.js` keeps baked charts by what they are baked from (`bodyZonesKey`: for a reference, its
preset, amount and changes). Everyone with the same body zones holds one chart and one texture (counted, `sharedCharts()`).
The last figure to let go frees it.

**Animals**: animals use the same brushes as people (WP-FURBRUSH). Their coat zones' masks are packed the same way. No coat
preset exists yet, so no animal zone is a reference.

**Size and time, before and after** (node, this machine, 2026-12-30). "Before" means the same hair kept as each person's own
full mask (version 1), as the Rig saved it:

| | before | after |
|---|---:|---:|
| a goatee, saved | 2.7 kB | 55 B (reference); 2.3 kB as a packed mask of its own |
| a chest, saved | 11 kB | 52 B; 1.7 kB packed (16 mm) |
| both legs, saved | 40 kB | 50 B; 2.3 kB packed (16 mm) |
| a goatee with a small stroke of his own | 2.8 kB | ~110 B (reference + 56 B of changes) |
| a person of the crowd with hair (average of 76 in 200) | 18.7 kB | 120 B |
| a crowd of 200, saved | 1.42 MB | 9.2 kB |
| a crowd of 200, mask cells in memory (one copy each) | 2.75 M cells (~150 MB in Maps) | 34 k cells (the presets once, ~2 MB) |
| a crowd of 200, body hair charts (62 people with body zones) | 62 bakes × ~43 ms = 2.7 s, 62 × 128 kB = 7.9 MB | 15 shared charts: 0.65 s, 1.9 MB (ultra); none on lowest |
| a preset's mask made | — | goatee 4 ms, chest 20 ms, both legs 100 ms, once a session |

At low, a person in the crowd costs nothing for his face and body hair unless he is among the painted 35 % and within 8 m.
At lowest, nobody's costs anything.

**Bench shots**: crowds with men up close (`?bench=pasture`, Port City's streets, the crowd benches) change on every tier above
lowest. Some men show a goatee, sideburns or a chinstrap, and a hairy chest, arms or legs where the skin shows. Fewer show them
at the lower tiers. human.html's default man is unchanged (his looks `person: false`). `&who=N` shows one of the 48 people
with his drawn hair at the page's `&quality=` (e.g. `human.html?who=3&quality=ultra&dist=0.9`).

**Files:** `src/sim/hairMask.js`, `src/files/rules/hairMask.json` (pack, ref), `src/sim/crowdHair.js`,
`src/files/rules/crowdHair.json`, `src/sim/personLooks.js`, `src/render/quality.js`, `src/operator/rig.js` (setLooks),
`src/operator/hairGroom.js`, `src/operator/bodyHairFig.js`, `src/operator/bodyHairMaskFig.js`, `src/operator/bodyHairMask.js`,
`src/operator/hairZones.js`, `src/operator/hairBuild.js`, `src/sim/coatZones.js`, `src/sim/groom.js`,
`src/rig/hairZonePanel.js`, `src/objects/hairGroom.js`. **Tests:** test/crowdHair.test.js (and test/hairMask.test.js,
test/hairZonePanel.test.js, test/assistantScripts.test.js for the references).

## Faces that move

The face rig and its animation (operator/faceRig.js, operator/faceAnim.js). The lab page `human.html` (its FPS, frame ms,
triangles and draw calls in the top right corner: ui/perfReadout.js, FEAT-293) shows a sailor and a
soldier close up (`hair=beard`, `clay=1|2`, `cy=`; `quality=ultra|high|...` the tier's numbers for people as the game's
view sets them, none given: medium's; `eyes=2|1` the close eye forced; `jaw=0.8`, `teeth=pirate`, `tongue=up,out` the mouth
held open with a teeth set; `tongueSet=snake&tongueMotion=flick` a tongue set and one of its motions looped;
`faceLab.pose({ jaw, tUp, tOut, press, ... })` lets the lips' press and rolls go unless given, so a held jaw opens the
lips; `faceLab.teeth(id)`, `faceLab.tongueSet(id)`, `faceLab.tongueMotion(name)`). The view is orbited with the mouse (drag round and up and down, the wheel nearer or further,
a double click back to the start) and the figure turned by the **Turn** slider (`turn=`, `pitch=`; `faceLab.view`,
`faceLab.turn(deg)`); further out it looks lower, at his chest and middle (FEAT-254).

- **The rig.** At the sculpt's full and game spacings the head has an orbit's hollow and a pit for each eye; a bare head
  gets eyeballs (turned by the gaze), lids (patches of a sphere placed by the vertex shader, shutting edge to edge at any
  spacing) and lashes. Every head's skin is cut along the mouth line, with the lips' rims, the mouth's inside and two rows
  of teeth, and a tongue on the mouth's floor; below the line the skin turns with the jaw. Brows, mouth corners and lips
  move by smooth fields. All of it runs in the figures' vertex shader from twelve numbers (`uFA`, `uFB`, `uFG`) and,
  close up, six more for the tongue and the lips (`uFT`, `uFR`: FEAT-233 T3): no morph targets, no extra bones, no
  memory per figure. The soldier's sculpted head has eyes of its own under his worn sunglasses
  ([worn objects](clothes-and-kit.md#worn-objects-at-attach-points)); the far and low sculpts keep the painted face. A beard
  is a shell over the jaw's own skin (faceRig.js `beardShell`), moved by the rig.
- **The animation.** Blinks and glances; a look target (eyes first, the head part of the way: `OperatorFigure.setLookAt`);
  lips from a line's text (visemes from its spelling, timed to its duration: `say`); expressions from the agent's state
  (`faceStateOf`; the full list in [faces that live](#faces-that-live)). The dialogue box's speaker and the intro's yard
  captain speak their lines.
- **Level of detail** by tier (render/quality.js `faceNear` / `faceFar`: 9 / 18 m on ultra, 5.5 / 10 high, 4 / 6
  medium, 3 / 5 low, 2 / 3.5 lowest): within faceNear all of it, out to faceFar blinks only, beyond it still. A long lens
  brings a face near; `faceCloseUp` forces it; capped by his rung of [the ladder](#one-ladder-for-a-human) (close rung
  alive, near rung blinking, below still). The logic costs ~1.6 µs a face a frame animated (the tongue and the lips' own
  channels added ~0.3 µs: 1.1 → 1.4 µs in a bench of means), 0.3 µs blinking; a rigged head is ~590 vertices more, and
  the tongue 144 (full sculpt) or 84 (game).
- Apes and monkeys have faces of their own on the same animation (render/apeFace.js: brows, lids, lips, corners; the
  display's bared teeth, the pant-hoot).

### The mouth, the teeth and the lashes today

Checked 2026-12-23 (the plan for more: [FEAT-233](../../plans/PLAN.md#feat-233); the tools:
[lip sync tools](../lip-sync-and-lip-reading-tools.md#6-the-mouths-insides-teeth-tongue-lashes-checked-2026-12-23)).

- **Lashes:** 64 upper and 20 lower thin wedges an eye, moved with the lid (operator/faceRig.js); at the close rung on
  high and ultra, lash cards in their place ([the close eye](#the-close-eye-lash-cards-tear-line-caruncle-occlusion)).
- **Lips:** the skin is cut along the mouth line with an inner rim; sliders set width, fullness, the cupid's bow, the
  corners and the colour (sim/faceSculpt.js). The colour is a painted mask in the skin shader, not a piece of its own.
  Besides the jaw, the width (pursed .. spread), the upper lip and the corners, close up they have their own channels
  (FEAT-233 T3, faceRig.js `lipChannels`): **funnel** (forward and apart in a ring: oo, w, o, sh), **press** (thinner,
  towards the line, and the lower lip kept up with the upper whatever the jaw: m, b, p; ARKit `mouthPress`, `mouthClose`),
  and each lip **rolled in** (`mouthRollUpper` / `Lower`; the lower one up to the upper teeth: f, v). Anger and strain
  press the lips; the apes' hoot is a funnel.
- **The mouth's inside:** a half-ellipsoid, dark red-brown: its occlusion by depth (0.8 at the lips to 0.3 at the back,
  `mouthAO`), its colour likewise (`MOUTH_IN`, `mouthInside` in garment.js), a little of the light through the lips; gums close up only ([teeth close up](#teeth-close-up)).
- **Tongue** (FEAT-233 T3): a small closed lens on the inside's floor, its root behind the back wall, its tip behind
  the lower teeth (faceRig.js `addTongue`, the mouth's own id and material: no new material, no morph targets). It turns
  with the jaw and has four shapes from two numbers (`uFT.x`, `uFT.y`): **up** (the tip to the ridge behind the upper
  teeth, let go of the jaw as it rises: t, d, n, l, s), **out** (forward past the teeth, narrower: th, ARKit
  `tongueOut`), **back** (drawn back, its back bunched up: k, g, ng), and down at rest. Shaded wet pink, darker towards
  its root.
- **Teeth:** two curved strips (the upper fixed to the skull, the lower turning with the jaw), ten teeth a row painted on
  them with a shade, gaps, a mask of missing teeth and a mask of gold ones, from his **teeth set** (below) and the
  sliders. Close up (the close rung on ultra, high and medium) a mesh a tooth and the gums take over from them
  ([teeth close up](#teeth-close-up)): fillings, chips, fangs, tusks, tilt, wear and the arch are drawn there.
- **Lip sync:** 16 visemes (k and g now their own, `K`) and the expressions move the jaw, the mouth's width, the upper
  lip, the tongue and the lips' funnel, press and roll (operator/faceAnim.js `VISEMES`, `mouthAt`). A captured face
  (ARKit blendshapes: MediaPipe, the editor's lip-sync tracks) maps onto the same pose (`faceFromArkit`): `jawOpen`,
  `mouthFunnel`, `mouthPucker`, `mouthStretch`, `mouthSmile`/`Frown`, `mouthUpperUp`, `mouthPress`, `mouthClose`,
  `mouthRollUpper`/`Lower`, `tongueOut`, the brows, blinks, squints and the gaze; a figure plays one with
  `OperatorFigure.setFaceCapture(blendshapes)` a frame or `playFaceTrack(frames)`. No ARKit shape raises the tongue's
  tip, and MediaPipe never gives `tongueOut`: from a video the tongue stays down. All of it only within faceNear
  (level 2); blinking and still faces keep the tongue and the lips at rest.
- **Objects' heads** ([FEAT-213](../../plans/PLAN.md#feat-213)): a teeth piece is found by its name; a simple jaw and
  eyes, no lashes, lip mask or mouth inside; the head names a teeth and a tongue set (`headFace.teeth`, `headFace.tongue`:
  [creatures' teeth and tongues](#creatures-teeth-and-tongues)). **Creatures** draw their teeth and gums in their own
  code (render/creatureSculpt.js), laid out from a teeth set since T6.
- **Tongues:** a face names its **tongue set** (FEAT-233 T9: a human's, a snake's forked one, a dog's, a chameleon's
  sticky club…), which shapes and colours the T3 tongue and times its own motions (a flick, a pant, a lick, a shot, a
  curl): [tongue sets](#tongue-sets). The creatures' tongues are their own meshes; their motions read their sets.
- All of the mouth is built only on the full and game sculpts, and animated within faceNear: new close detail belongs there.

### The close eye: lash cards, tear line, caruncle, occlusion

[FEAT-233](../../plans/PLAN.md#feat-233) T4+T5 (2026-12-23). What a close-up of the eye has in a AAA face besides the ball and
the lids, at the **close rung** on the **high and ultra** tiers only (render/quality.js `figureLadder.eyes` 2; medium and
below 1: the wedges; the near rung and past it 0: no lashes, as before). operator/rig.js `updateFace` sets the pose's
`G[3]` (`uFG.w`) to 2 there; the vertex shader opens the parts at 2 and folds them to a point or a line on the lid's edge
below it, so a face drawn at any other tier or rung draws nothing of them.

- **Lash cards** (`EYE_PART` 8..11): curved ribbons along each lid's edge (`FC.CARD` 21 columns on the upper lid, 11 on
  the lower, `CARD_T` 4 rows out along the lash; the upper lid two layers deep, the second fanned up), placed by the
  vertex shader from the lid's edge as the wedges are (`lashCardAt`: out from the lid, curling up or down, longest
  mid-lid), so they blink, squint and widen with it. The strands are drawn on the card in its fragment (garment.js): a
  strand every 1/46 of the lid's u (1/18 on the lower), each its own length (0.55..1 of the card) and lean, tapering to
  its tip, its edge by the pixel's footprint (`fwidth`) and alpha-tested against a screen dither (`discard`), so a lash
  thinner than a pixel thins out instead of flickering. Both faces drawn. The groom's cards (sim/groom.js,
  objects/hairGroom.js) were not reused: they are a mesh and material of their own, laid once over a hair piece; the
  lashes must follow the lid in the head's own vertex shader.
- **Tear line** (12..13): a wet strip from the lower lid's edge in onto the eyeball (~0.4 mm high seen from the front,
  wider with tears: `uFL.z`), pink by the lid, clear by the ball, glossy; reddened with red eyes.
- **Caruncle** (14..15): the inner corner's moist pink, between the lids' edges over the first ~15 % of the lid by the
  nose; it closes with them.
- **Eye-occlusion shell**: drawn on the eyeball's own shading (garment.js, id 23), not as a mesh over it: a shell is
  blended, so it needs a transparent material and a draw of its own (the budget is 118 materials of 119). At 2, a
  softer, wider shade under both lids' edges and into the corners than the shade every tier has, the ball's sharp
  reflections dulled there and a little colour taken out, from the lids' edges as this pose has them.
- **The face sculpt**: the lashes' length and curl move the wedges and the cards; density sets the cards' strands.
- **Cost** (measured 2026-12-23, `test/closeEye.test.js`): 532 vertices and 1312 triangles more a rigged head (cards
  1200, both faces; tear line 64; caruncle 48), in the head's own mesh: no draw call, no material, no uniform more;
  laid folded, so the shadow pass draws nothing of them. Opened only at the close rung on high and ultra (at most 5 or 8
  faces at once); elsewhere their vertices run the vertex shader and their triangles have no area. The logic: one
  comparison a face a frame (`updateFace` ~2 µs a face either way: medium 1.9–2.8 µs, high 1.7–2.4 µs, within the
  noise). The fragment cost is the cards' few pixels round each eye and their `fwidth`.
- **Not done here**: the stand-in shown while the figure's program compiles (shader.js `makeOperatorLite`) draws the
  opened cards as plain skin for that moment. Not yet checked in a browser (human.html close-ups at ultra, high, medium).

**Files:** `src/operator/faceRig.js` (the rig in the vertex shader; the close eye: `EYE_PART`, `lidPartPoint`,
`lashCardAt`), `src/operator/faceAnim.js` (blinks, gaze, speech, expressions, LOD), `src/render/apeFace.js`.
History: [PLAN3 phase BV](../../plans/history/plan3-ba-bz.md#phase-bv--faces-that-move)

### Teeth sets

A mouth's teeth as data ([FEAT-233](../../plans/PLAN.md#feat-233) T1, `src/people/body/teethSet.js`): a 📦 library object of
data only, `public/library/objects/anatomy/teeth/<id>/entry.json` (`main: null`, no files, its `teethSet`), so every
mouth is one base with changes.

- **Shipped:** `human-adult` (the base, all 32 slots), `pirate` (amalgam and gold fillings, a gold canine, four gone, a
  chip, a stump, stained), `gap-toothed`, `old` (worn, several gone, receded gums), `vampire` (upper fangs), `ogre`
  (lower tusks, an underbite, wide arch), `ape` (a human-adult's under another name: the apes' and monkeys' own,
  [creatures' teeth](#creatures-teeth-and-tongues)).
- **Schema** (`teethSet` v1): `base`, `arch {width, depth, bite}` (m; a negative bite an underbite), `gum {colour,
  recede}`, `shade` (#rrggbb), `wear` and `gap` (0..1), `slots[32]`: `i` (0..15 the upper row from his right third
  molar to his left, 16..31 the lower, also from his right), `row`, `class` (incisor, canine, premolar, molar, fang,
  tusk, peg), `state` (present, missing, gold, filled, broken, stump, fang, tusk), `size`, `len`, `tilt`, `colour`,
  `filling` (amalgam, gold), `chip`.
- **`from`:** a set names the set it extends and lists only the slots, and only the fields, that differ. A slot that
  repeats its from's is an error, so there is no duplicated data. A base (no `from`) lists all 32 slots. `resolveTeethSet`
  lays the chain (it reports a loop, a missing set and bad fields); the defaults fill the rest (a fang 1.6 long, a
  tusk 2.5).
- **A face names one:** `looks.face.teeth = 'anatomy/teeth/pirate'` (or `'pirate'`). The face sculpt's teeth sliders
  and `missing` override the set when given (`faceTeeth`). The `pirate` (Old salt) and `aged` (Weathered) presets name
  the `pirate` and `old` sets: same shade, gaps and missing teeth as their old sliders, plus the pirate's gold canine.
- **Today's strip** (`stripOfSet`): its 20 teeth are slots 3..12 and 19..28. A missing tooth or a stump is dark, a gold
  one gold (uFX[12].w, a bit a tooth, metal in garment.js). The shade is the set's colour on the white-to-stained
  line, the size is the strip teeth's mean, and the gap is the set's. Fillings, chips, fangs, tusks, tilt, wear, the
  gums and the arch are not on the strip: they are drawn close up ([teeth close up](#teeth-close-up)).
- **For T2's shader:** `packTeethState(set)`: 32 RGBA float texels, one a slot. r is state + 8 × class, g the colour
  as 0xrrggbb, b wear, a filling (1 amalgam, 2 gold) + chip × 0.99.
- **Read:** node reads the entry from the disk. The browser fetches it and its chain on first use
  (`loadTeethSet`); the figure applies the face again once it is read (`OperatorFigure.applyFace`).
- **Use:** the **😀 Face** tab's 🦷 Teeth group has a *Teeth set* picker (it clears the teeth sliders and toggles; the
  toggles show the set's missing teeth). The assistant has `sculptFace { teeth }` and `setAgentLooks { looks: { face:
  { teeth } } }`; `listLooks` lists the sets.
- **Still to do:** a tooth chart and `makeTeethSet` (T7). Creatures' and objects' heads read the sets (T6, done):
  [creatures' teeth and tongues](#creatures-teeth-and-tongues).

**Files:** `src/people/body/teethSet.js` (load, resolve, validate, pack), `public/library/objects/anatomy/teeth/`,
`src/sim/faceSculpt.js` (`faceTeeth`), `src/operator/garment.js` (the strip's gold).
**Tests:** test/teethSet.test.js (the shipped sets, from chains, validation, the state texture, the strip, a face
naming a set), test/sculptPanel.test.js (the picker), test/assistantScripts.test.js (`sculptFace { teeth }`).

### Teeth close up

[FEAT-233](../../plans/PLAN.md#feat-233) T2 (`src/operator/faceTeeth.js`): at the close rung a mesh a tooth along the
dental arch and the gums, drawn from the face's teeth set. Beyond it the painted strip stays.

- **Where:** the close rung (faceNear, the tier's closeN nearest) on **ultra, high and medium** (`figureLadder.teeth` 1;
  low and lowest 0: the strip). The lab forces it with `human.html?teethClose=1|0`.
- **The mesh:** in the head's own mesh (id 22, the teeth's material and draw: no new material, no draw call), built on the
  full and game sculpts: 32 teeth (8 columns round, 4 rings and a cap: 56 triangles each) and a gum band a row (25 × 5):
  **1434 vertices, 2176 triangles** a head (+4.8 % of the game sculpt's vertices). Laid folded (no area: nothing drawn,
  no shadow), so one mesh serves every set; the vertex shader shapes and opens it.
- **The set as uniforms** (`teethUniforms`; each figure's material its own, as `uFX`): `uTE` (36 vec4s, both shaders: a
  slot's state + 8 × class, colour, thickness, filling + chip, as `packTeethState`; the arch, wear, the gum's colour and
  recede) and `uTP` (32 vec4s, the vertex shader's: a slot's place on the arch, half width, length, tilt). Uniforms, not
  a texture: no sampler, no upload a frame (three compares them; they change on a new face and while fading). Packed on
  `applyFace` (~15 µs); a face that names no set, or whose set is not read yet, gets a human's.
- **The arch:** a parabola a row from the set's width and depth; the lower row a little narrower, behind the upper by
  the bite (an underbite's ahead by half of it, at most 1 mm: the chin's skin is in front of it). The teeth laid from the middle by their widths (by class, × size; the row scaled to
  the arch), the set's gaps between them; a missing tooth keeps its place (a gap) and is folded. The upper incisors'
  edge sits 3.5 mm under the mouth's line (under the upper lip's edge, so they show in an open mouth), the lower ones'
  1 mm over it behind them (the overbite); their fronts 1 mm ahead of the strip's, so the switch hardly moves them. The
  gums' outer side leans in towards the roots; every set's teeth and gums stay 1 mm inside the skin, the jaw shut or
  open (a tusk's crown excepted: it is meant to stand out).
- **A tooth by class:** an incisor a chisel (thin at its edge), a canine and a fang pointed (a fang longer, a little
  inward), a premolar and a molar with a dipped top, a tusk a cone that runs forward out of its slot and bends up (the ogre's lower tusks: by the mouth's corners, in front
  of the upper lip when shut, about 2 cm of them seen, shut or open),
  a peg small. Length by class × `len` (worn shorter by `wear`), leant out by class and `tilt`; broken: the tip cut on a
  slant by `chip`; a stump just out of the gum. The upper row and gum with the skull, the lower with the jaw; the face
  sculpt's teeth size scales them as it scales the strip.
- **Enamel** (garment.js, the operator's surface): the set's or the tooth's own colour, warmer at the neck, a translucent
  cool biting edge (the incisors' most), worn edges yellower, a wet highlight, a little light under it, darker towards
  the back of the mouth; fillings a metal mask on a molar's or premolar's top, on the others' front (amalgam dark, gold);
  a gold crown all metal; a break's face rough. **Gums:** the set's colour, wet, darker towards the back; recede moves
  their edge towards the roots. Both get a little of the light through the lips, as the mouth's inside does.
- **The switch:** a dithered cross-fade over 0.3 s (uTE[33].w, `OperatorFigure.updateFace`): the strip dithered out as
  the teeth come in, then folded; at once in a lab or a held close-up.
- **Cost:** CPU a compare and an add a frame a figure (~0.005 µs); the vertex shader ~5 evaluations of the tooth's shape
  a tooth vertex (its normal by differences) on the close faces only (folded faces skip it); the fragments the mouth's.

**Files:** `src/operator/faceTeeth.js` (layout, uniforms, mesh, GLSL), `src/operator/faceRig.js` (`addFaceParts`,
`deformHead`, `FACE_VERT`), `src/operator/garment.js` (enamel, gums, the strip's fade), `src/operator/shader.js` (the
uniforms), `src/operator/rig.js` (`applyFace`, `updateFace`), `src/render/quality.js` and `src/render/people.js`
(`figureLadder.teeth`, `rungAllows().teeth`). **Tests:** test/faceTeeth.test.js (the mesh folded and opened, the arch,
classes and states, the uniforms against `packTeethState`, the rows with the skull and jaw, the tiers; every set inside
the skin at jaw 0, 0.8 and 1, the mouth's inside too; the ogre's tusks over 10 mm seen by the mouth's corners; the
inside's front dark red, not black (`mouthInside`, the shader's numbers); the upper edge 3.5 mm under the upper lip and the lower edge at the
lower lip's top with the jaw open).

### Tongue sets

A tongue as data ([FEAT-233](../../plans/PLAN.md#feat-233) T9, `src/people/body/tongueSet.js`), as the teeth sets are: a 📦
library object of data only, `public/library/objects/anatomy/tongues/<id>/entry.json` (its `tongueSet`), one base with
changes.

- **Shipped:** `human` (the base: today's T3 tongue, round; a lick and a curl), `snake` (3 × long, thin, forked 0.4 deep,
  near black; a quick flick, 0.16 s, the tines flickering), `lizard` (from the snake: shorter, a shallow fork, pink;
  a slower flick), `dragon` (from the snake: 4 × long, the dragon's purple; its flick 0.6 s), `dog` (from the human:
  long and flat, pink; a pant, a quick lick), `chameleon` (from the human: 8 × long, a sticky club; the shot), `frog`
  (from the chameleon: shorter, wider; a quicker shot).
- **Schema** (`tongueSet` v1): `base`, `shape { length, width, thickness }` (× a human's; length is its reach out of the
  mouth: at rest every tongue lies in the mouth, a long one folded back), `shape.tip` (round, pointed, forked, club),
  `shape.fork` (0..0.6 of its length split), `colour` (#rrggbb), `wet` (0..1, its gloss), `rest { out, up }`, and
  `motions { <name>: { …timing } }`:
  - **flick**: out and in on a half sine in `dur` s to `out` of its reach, then `pause`; a forked tip's tines apart and
    wagging (`flicker`, at `rate` Hz); the jaw at least `jaw`.
  - **pant**: out over the lower teeth and hanging down (`out`, `down`), in and out by `depth` with each breath of
    `period` s, the jaw with it; it loops.
  - **lick**: the tip up (`up`) and swept from one corner of the mouth to the other (`sweep`) over `dur`.
  - **shot**: a chameleon's: out to its full reach in `fire` s (fast at first, as from a spring), held `hold`, pulled
    back over `back`.
  - **curl**: the tip up and back over `dur`.
- **`from`:** a set names the set it extends and gives only what differs (a shape's or rest's field, the colour, the
  wetness, a motion's fields). A field that repeats its from's is an error; a base gives every field.
  `resolveTongueSet` lays the chain (a loop, a missing set and bad fields reported); a set without a motion plays it
  by the motion's defaults.
- **A face names one:** `looks.face.tongue = 'anatomy/tongues/snake'` (or `'snake'`). **Use:** the **😀 Face** tab's
  🦷 Teeth group has a *Tongue set* picker beside the teeth's; the assistant's `sculptFace { tongue }` and
  `setAgentLooks { looks: { face: { tongue } } }`; `listLooks` lists the sets.
- **The shape on a figure:** packed into the teeth's uniform (`packTongue` → `uTE[36]`, `uTE[37]`: length − 1, width − 1,
  thickness − 1, the tip's code + the fork; the colour as 0xrrggbb and the wetness; all 0 a human's, so a face with no
  set draws the tongue as before). The vertex shader widens, thins and tips the T3 tongue (a fork split back from the tip
  by its depth, the tines a little apart; a club a bulb behind the tip; a point narrowed) and, as it goes out, carries a
  long tongue's rest of its length out after it; the fragment its colour and gloss. The speech visemes are as before.
- **Its motions:** `OperatorFigure.tongueMotion('lick')` (or `'flick'`, `'pant'`, `'shot'`, `'curl'`; `{ loop: true }`;
  `null` stops), timed by his set (`FaceAnim.tongueMotion`, `tongueMotionAt`): the tongue out past speech's, its tip up
  or down, to the side (`uFR.z`) and a forked tip's flicker (`uFR.w`: the two lips' channels T3 left free), the jaw
  opened at least as it needs. Close up only (the face's level 2), as speech is; further out it waits.
- **Cost** (measured 2026-12-23, test/tongueSet.test.js): no vertex, material, draw call or uniform more than the
  two vec4s of `uTE` (36 → 38); a face's frame 0.67 µs → 0.83 µs of logic with a motion playing (`FaceAnim.update`, a
  bench of means; none playing: unchanged); the shape a few multiplies on the tongue's 144 (or 84) vertices, skipped
  for a human's (all 0).

**Files:** `src/people/body/tongueSet.js` (read, resolve, validate, the motions, `packTongue`),
`public/library/objects/anatomy/tongues/`, `src/operator/faceRig.js` (`tongueShape`, `tongueAt`, `FACE_VERT`),
`src/operator/faceTeeth.js` (`TONGUE_TE`), `src/operator/garment.js` (the colour), `src/operator/faceAnim.js`
(`tongueMotion`), `src/operator/rig.js` (`applyFace`, `tongueMotion`). **Tests:** test/tongueSet.test.js.

### Creatures' teeth and tongues

[FEAT-233](../../plans/PLAN.md#feat-233) T6: the creatures and objects' heads on the same sets as the humans'.

- **Apes' and monkeys' teeth** (render/creatureSculpt.js `faceParts`): 12 a row, each a slot of a teeth set
  (`creatureSlot`: the incisors 7, 8 and 6, 9, the canines 5 and 10, the cheek teeth 4..2 and 11..13, +16 below; the
  third molars not drawn). Each tooth's class shapes it (a canine, fang or tusk long and pointed, a premolar or molar low
  and square), its `len` × the figure's own length (`T.canine`, `T.len`), its `size` × its width; missing not drawn (its
  gum kept), a stump short, a broken one shorter by its chip; its colour (its own, gold's or the set's shade) tints the
  ivory by its ratio to a human-adult's. The figures name `anatomy/teeth/ape` (`CREATURE_TEETH`) unless their variant's
  `face.teeth.set` names another; `sculptData` resolves it for the worker (not read yet: today's teeth). The default
  sets give today's teeth exactly (test/tongueSet.test.js).
- **Creatures' tongues** (their own meshes in their figures): the **snake** (render/animals.js) flicks by the snake's
  set's flick whenever it tastes the air (alert, or standing its ground: sim/animals.js `a.tongue`), its reach and the
  tines' wag by the curve; the **dog** (render/dogs.js) pants after a run by the dog's set's pant (its jaw, breath and
  depth: as before); the **dragon** (ai/dragon.js) flicks by its set's flick (as before) and its tongue's material takes
  the set's colour and wetness (`CREATURE_TONGUES`, `creatureTongueAt`). Not read yet in the browser: the motion's
  defaults for the first moment.
- **Objects' heads** (src/objects/headFace.js): `headFace.teeth` and `headFace.tongue` name sets; `resolveObjectHead`
  gives them resolved (`teethSet`, `tongueSet`) for the Objects stage.
- **Not yet:** a horse, a big cat or a dog's teeth from a set (theirs are meshes in their figures, not built in code);
  the creatures' tongue meshes' shapes from their sets (only the motions, and the dragon's colour); a chameleon or
  frog creature (the sets are there for one).

## The head of real proportions (ICT-FaceKit)

AAA-1 step A5 (WP-HEAD, WP-HEADP): a head of real proportions in place of the sculpted one, every figure's default
since FEAT-248 (2026-12-24), his only head since WP-NOSCULPTHEAD (FEAT-373, 2026-12-30: the user, after side-by-side
shots, "remove the old sculpted head"; [its far rung](#the-far-rung-wp-nosculpthead) where the sculpted head was drawn).

- **The source:** the ICT Face Model Light (USC Institute for Creative Technologies, github.com/USC-ICT/ICT-FaceKit,
  MIT; its licence in `LICENSE.txt` beside the files). Not a scan of one person: a neutral, 53 expression shapes
  (ARKit-style names) and 100 identity modes from light-stage scans.
- **The files:** `public/library/objects/anatomy/heads/ict-face/` (head.json, head.bin 5.9 MB, LICENSE.txt,
  entry.json): 25 959 vertices, 50 996 triangles (face, back of the head and neck, mouth and eye sockets, gums and
  tongue, 32 teeth, the eyeballs, the lashes), 55 expression shapes as sparse deltas with their normals' deltas, 32
  identity modes. Written by `node tools/authoring/ictHead.mjs [--cache <dir>]` (fetches the OBJs at a pinned commit
  into a cache outside the repo, about 45 s).
- **The fit:** a sphere fitted to each sclera puts the eyeballs' middles on the rig's eyes (FC.E), the eyes' spacing
  sets the scale; below the eyes the face is stretched a little in y so the mouth's line lands on FC.MY. The neck
  is turned with the body (`neckTurn`), and its foot is pulled inside the bare trunk's profile (`fitNeckToBody`,
  the trunk's radius per centimetre and angle), so there is no gap at the shoulders. The head is whole above a **jaw
  line** (`jawLine`: under the chin at the front, under the ears at the back): above it the head's turn and the head
  bone's skin are whole, below it the neck turns to the body's frame and its skin goes to the neck and chest bones
  (FEAT-254: the turn and the skin had begun at a flat height through the chin, so the chin was sheared and moved with
  the neck: "the chin deformed at dist=3"). The jaw line, the twist's and the skin's lengths are human.rig.json's
  tuning, group `head`.
- **The controls on its shapes** (`ictWeights`): jaw → jawOpen; lids → eyeBlink / eyeWide; squint → eyeSquint and
  cheekSquint; the brows → browInnerUp, browDown, browOuterUp; the corners → mouthSmile / mouthFrown; the upper lip →
  mouthUpperUp and noseSneer; wide → mouthStretch / mouthPucker; press → mouthPress and mouthClose; funnel, rolls; the
  gaze → the eyeLook shapes on the lids (the eyeballs turned by the vertex shader as before). A captured face by its
  ARKit names: `ictWeightsFromArkit`. Visemes and expressions reach it through the same face pose.
- **Identity:** the default man's look is a fit of the modes to a list of moves (LOOK_TARGETS: a strong brow ridge,
  high cheekbones, deep-set eyes, lean cheeks, a defined jaw and chin, a muscular neck). Seven face sliders move it
  through the modes (nose length, jaw, chin, ears, ears out, forehead, face width; also `setAgentLooks` face) by the
  mapping in `src/files/rules/faceIdentity.json` ([below](#the-face-sliders-behind-the-identity)); the
  four other nose sliders and the cheekbones stay the shader's fields (the modes explain too little of them).
- **Drawn:** a skinned mesh in the figure, with a sibling of the operator material (same program key, no new program
  to compile; its vertices marked `aG.x` 3.25 so the shader leaves the sculpted face's moves off them: FEAT-286, they
  share the body's face uniforms again, so the tongue and the mouth's light reach both). At the close rung his
  own copy, its shapes mixed on the CPU by delta (about 0.17 ms a frame when the face moves, nothing when still); at
  the near rung a **still copy shared** by every figure of the same face and body (`ictRest`: built once, the
  mouth's inside, gums and teeth left out of its index), so there is no pop between the rungs; his own freed
  `head.ownKeep` s after he leaves the close rung. His far meshes wear [its far rung](#the-far-rung-wp-nosculpthead)
  (WP-NOSCULPTHEAD; the sculpted head before it).
- **Every figure's head** (FEAT-248; WP-NOSCULPTHEAD the only one: human.rig.json's `head.model` gone). Every
  OperatorFigure wears it (the scenes, the Groups editor, the Agent tab, the Rig): the files are fetched once by the
  first figure that wants them; until they are in, its far rung. `figure.setHeadModel(kind)` attaches his own copy at
  once whatever kind says; an old save's, scene's or link's `sculpted` (`human.html?head=sculpted`,
  `rig.html?head=sculpted`, humanHeads.json's alias) gets the ICT head, read without error.
- **Hair, brows and beard on it** (FEAT-254): the groom's shells and cards grow on the sculpted head's skin; on the
  ICT head they are moved onto its skull (`skullWarp`, `fittedHair`: per direction from the head's middle the
  difference of the two skulls' radii, holes filled, blurred, at most `skull.max`), kept with the rest head and
  freed with it; back as grown when the sculpted head shows (operator/hairGroom.js `fitIct`). The beard, and the
  brows where a level draws brow cards (FEAT-342), are left out of the moved shells (`ictShellDrop`): the ICT head grows
  them on its own skin ([FEAT-352](#the-users-face-findings-feat-352)).
- **Lashes** (FEAT-254, FEAT-283): lash cards (`ictLashes`: 64 upper and 16 lower a lid, tapered, two-sided, curling
  up or down and ahead of the lid), each rooted on the lid's margin: the face part's open edge round the eye
  (`openEdge`), and there the lid's front lip, the skin vertex furthest forward at the lash's angle no further out than
  the margin plus `lash.band` (FEAT-352: rooted on the skin nearest the eye's middle, half the upper lashes grew from the
  lid's fold 3 to 7 mm above, a second row), `lash.lift` out from it (they stood up to 9 mm off the skin on the source's
  strips: "floating over the skin") and following that vertex's identity modes and expression deltas, so a blink takes
  them with the lid. The lower ones fewer, shorter and finer (`lash.lowerLen`, `lash.lowerWidth`: they read as
  mascara). The source's strips (a painted band) are no longer drawn (`lash.strip` 0). Their numbers: tuning group
  `lash`. MakeHuman's CC0 eyes, brows and lashes are not vendored: these and the groom's brows stand for them.
- **Still where it should be** (FEAT-283): the scans' shapes pulled the ears with the face (a smile, the jaw: up to 2.4
  mm); on the ears their deltas are cut to `head.earMove` (0.2: now at most 0.6 mm in a shape, 0.1-0.5 mm in the
  expressions). The cheeks' jiggle (operator/jiggleShader.js uJig[7]) lay in bind space, the head turned in it, so the
  nose tip and one ear were in its band and shook as he moved: on the ICT head it is now in the head's frame, on the
  cheeks only (`cheekJiggle`, tuning group `cheek`). The nose moves only by its own shapes (a sneer, the lips' funnel:
  up to 2.6 mm).
- **The neck on the body** (FEAT-285): the ICT neck's foot flares into the trapezius, and above the body's top it stood
  out behind it by up to 4.2 cm ("from behind you see it's put on the body"). `fitNeckToBody` now also pulls the
  neck in to the body's rim (its outline `head.neckRim` below its top) for `head.neckBlend` above the top, eased back
  to the head's own shape: at most 0.8 cm past the rim, never inside it (no gap).
- **Joined on every figure** (FEAT-307, "the head gets stitched weird on some agents"): the seam measured on every body
  the engine draws under it (test/neckSeam.test.js): the seaman's bare body and its builds, a woman's and the people's
  looks by seed, the soldier's with his shemagh, the bare body under clothes (every outfit's wearer: the climbers, the
  city's people, the armoury's men). Three faults, three fixes:
  - **Its foot skinned as the body** (`seamSkin`): the neck's foot was three quarters the neck bone's where the body's
    rim is the chest's, so on any build but the average man's (the bones' maps: a woman's neckW 0.8, a heavy man's 1.25)
    the two were 0.4-0.8 cm apart at rest, and on every figure 0.8-1.4 cm when he nodded or turned his head. Below the
    body's top (by angle: higher where the body goes on up round the neck) each vertex of the foot now takes the body's
    nearest vertex's weights, eased back to its own over `head.seamSkin` above it (the head bone's own share kept: the
    chin whole). Now under 0.1 cm at rest and under 0.05 cm as he moves.
  - **Fitted to the body he is drawn with** (operator/rig.js `ictBody`): his build's bake of muscle and fat (a woman's,
    a heavy man's, the armoury's), not his assets' unbaked body (a woman soldier's foot came 1 cm through his shoulders).
  - **The bare body's own neck covered**: the body under clothes (operator/rig.js `loadAnatAssets`) has a neck to 1.56 m;
    it showed through the head's behind and at the sides, 2-7 cm above the shoulders (to 1.54 m behind), and it was
    rigid with the chest (3-4 cm through the head's neck as he turned). The head's neck now covers it up to
    `head.coverUp` (`head.cover` outside its skin, the body's skin only, material id 1: a shirt's or a shemagh's collar is
    left over the neck; not where it is `head.coverMax` wider: the trapezius, which meets the neck at the sides, 1.52 m),
    and that neck is skinned up the neck and under the skull as the face's neck is (tuning group `anatNeck`).
  - Left (WP-GYM3, tried and not taken): at the sides the bare body's trapezius rises to the neck (1.48 m at 19 cm from
    its axis, 1.52 m at 9 cm), so the head's neck goes into it there up to 1.52-1.53 m where in front and behind it meets
    the body's top (1.475 m). Covering the trapezius with the head's neck (`head.coverMax` 0.11-0.14 at the sides) closes
    that seam on every body (no body skin above the neck at the sides), but the neck then lies over the trapezius as a
    skirt 2 mm out of it (2.1-2.7 cm past the body's rim over its top: the stand FEAT-285 took away) and the seam held
    worse when he turns (a woman's 0.64 → 1.04 cm, past the 1 cm bound). Lowering the trapezius by the neck instead is
    the sculpt's (operator/sculpt.js, a rebake, the clothed figures' fit): left for a pass of its own with the lead's
    shots.
  - Over the body's top the neck stands out past the rim by at most `head.neckSlope` of its height there (an older man's
    neck flared 2.7 cm past it 2 cm up; now 0.45 cm), only below the jaw line (the chin's underside, 3-5 cm over the top
    in front, had been pulled in with it).
- **The mouth inside** (FEAT-286): the ICT gums and tongue are one mesh with no shape that puts the tongue out; its
  tongue (`ictTongue`: the vertices in `ictTongue`'s box of src/files/rules/face.json) is moved on the CPU by the rig's
  tongue and its sets (`ictTongueOn`), kept `clear` over the lower lip as the mesh has it (0 mm through it; human tip
  11.7 cm ahead of the head's middle, snake 15.5, dragon 17.4). The sculpted head's tongue is lifted over its lower lip
  too (`tongueLift`, face.json `tongue`: it went 3.5 mm through it, a snake's 5.7, a dragon's 6.6). Inside, the ICT
  mouth, gums and teeth are dimmed by depth (`ictMouthAO`, face.json `mouthLight.ictAO`) instead of black throughout,
  and the sculpted mouth's normals turn towards the opening (`mouthNormal`). Every vertex the tongue moves by at least
  `ictTongue.shade` (0.05) of its move is drawn as the tongue (`ictAttributes`; WP-DESIGNTHUMBS4: at 0.5 the box's faded
  edge, drawn as the mouth's dark inside, hung out over the lower lip beside a long tongue, the dog's dark marks).
  WP-PICFIX: the box also held the upper gums behind the upper teeth, which moved out with the tongue in front of the
  upper lip near the mouth's corners (the dog's dark marks again, every set's too); the mask is now times the vertex's
  share of the jaw's opening (`jawShares`, face.json `ictTongue.jaw` [0.05, 0.2]: the upper gums none), the move times
  the mask squared (`edge` 2: the faded edge stays nearer home), and a tongue vertex under the upper lip is kept `clear`
  below its underside (`ictTongueOn`, per 2 mm across the mouth).
- **Painted at rest** (FEAT-287, FEAT-288): the skin's painting (the lips' colour, the brows, the wrinkles: garment.js
  skinSurf) reads the ICT head's place at rest (its geometry's `aRest`, shader.js `vObj`), so it moves with the skin:
  in a hoot the lips went 2 cm out and half their colour stayed behind. The **wrinkles** (operator/faceWrinkles.js,
  face.json `wrinkles`): the forehead's lines, the crow's feet, the nasolabial folds and the frown, each a mask at rest
  kept off the eyes and lids (`eyeClear`) and a weight from its expression (the brows up, a smile and the squint, the
  upper lip, the brows down), faint at rest by age: the forehead at rest a quarter of what it was (FEAT-290). Since
  WP-FACEFOLDS (FEAT-463 stage 2) those weights are the face's action units, each side its own, from his own ICT head's
  shapes at the close rung, plus the nose wrinkler's lines across the bridge: [folds by the expression's action
  units](age-and-skin.md#folds-by-the-expressions-action-units-wp-facefolds).
- **A person's head** (FEAT-290): the scans' head is mirror-symmetric to the vertex. A figure with a looks seed or
  name wears one of `irregular.variants` irregular heads (`ictIrregular`: a few smooth lumps and flats on the skull,
  less on the face, none by the eyes or the mouth; the nose a little to one side, one ear higher and further out):
  0.37 mm out of mirror on average, 2.3 mm at most. A figure without either keeps the plain head (shared).
- **Every figure a person** (FEAT-291; src/sim/personLooks.js, src/files/rules/personLooks.json): his seed picks one
  of 48 people: man or woman (a woman's body preset and head), a head preset, the face sliders, 12 ICT identity modes,
  a hair style of those that exist, its colour, a beard, skin, age, freckles, piercings and a tattoo by chance; what his
  looks set themselves wins. human.html gives each figure one when n > 1 (`&who=17`: the people by hand). See
  [every figure a person by default](#every-figure-a-person-by-default-wp-person2) below.
- **The face at rest** (FEAT-254): still but for its blinks, one slow breath and a small saccade now and then (the
  idle clip's head no longer turns to and fro; no restless wobble, no ear twitch at rest): human.rig.json tuning,
  groups `face` (faceAnim.js `FACE_REST`) and `idle` (rig.js `IDLE`).
- **Not yet:** the teeth sets' shapes on its mouth; the near copy does not blink or put its tongue out; the hair's fit
  is radial (a long fringe over a very different brow is moved as a whole); MakeHuman's brows, lashes, eyes and teeth on
  a figure's looks (only human.html wears them: [below](#makehumans-brows-and-lashes-to-compare)). MakeHuman's eyes and teeth:
  [below](#makehumans-eyes-and-teeth-feat-337). Long hair, a woman's styles and
  the beard grow on the ICT head's own skin since WP-HAIR ([hair that hangs as hair](#grooming-hair-and-a-creatures-coat)).

### Every figure a person by default (WP-PERSON2)

Round 206 ([FEAT-291](../../plans/PLAN.md#feat-291)). Since then every figure drawn with looks is a person
(sim/personLooks.js `personLooks`, called by operator/rig.js `setLooks`); before, only `looks.person: true` was.

- **On and off:** any looks take a person (`personOn`); `looks.person: false` keeps the looks as they are (the
  benches: human.html's single man, the tests of the sculpt's own hands, face and presets); `looks.person: 17` is that
  one of the 48 people whatever his seed. A figure with no looks at all (`setLooks(null)`) stays bare.
- **His sex:** `looksSex`: `looks.sex`; a woman's head (`heads.woman`) or `face.fem` a woman; a man's head or a beard other
  than clean a man (a library agent: normalizeAgent fills `beard: 'stubble'`, so the Rig's agents stay men, their faces
  a person's); else his person's draw (half women). A body of his own settles it: render/enemies.js, render/people.js
  and rig/stage.js pass `bodySex(body)` as `looks.sex`; the frigate's crew are men. With no body of his own the world
  draws his person's class body (`agentBodyOf`); the Rig puts a woman's class body under a woman's head
  (rig/stage.js `looksOn`).
- **Moles and scars:** by the person's seed (a stream of its own; `personLooks.json` `marks.moles`, `marks.scars`):
  1 to 3 moles (a radius, how dark, raised on some) in the cheeks, lip, chin, forehead, temples, nose; 1 or 2 old scars
  (more men than women, more with age) on the brow, cheek, chin, lip, forehead, nose. Both are WP-JEWEL's
  [scars on the face](#scars-on-the-face-feat-368): `looks.face.scars` and `looks.face.moles`, drawn in the make-up
  uniform's scar slots on the close ICT head (operator/faceMakeup.js); a mole is a point in a slot (its age slot
  1 + dark: a round brown spot, its third slot's w its raise; `faceScars.json` `moles`). No material of its own; the
  figure's fragment program 197 characters longer (86 606).
- **The scalp's stubble:** by the seed and sex (`personLooks.json` `scalp`): a shaved head (hair none: 75 % of men ×
  (1 − 0.7 × age), 80 % of women) gets a scalp groom of 1.2 to 3.5 mm (the shells alone, under the cards' `cap.minLen`);
  short hair cut close (35 % of men, 15 % of women) 4.2 to 7.5 mm (the cap, no short cards: under `short.minLen`).
  It is `looks.groom.regions.scalp`; his own groom wins.
- **The Agent tab's Looks · Head:** a Person picker (rig/agentPanel.js, rig/rigReferences.js `personChoices`,
  `pickPerson`): by his name (the default), none, or one of the 48 (each labelled: sex, hair, skin, age, marks), and
  🎲 Another person. A picked person writes its sex, skin, hair, colour, beard and age into his looks (the library's
  defaults would hide them) and `looks.person` its number (its face, marks, stubble); the Head list shows the person.
- **Found by WP-PERSON2, fixed by WP-PERSONFIX (round 209):**
  - *The neck seam with a person's head.* The ICT identity (his head preset, `face.ident`, the sliders' modes) moves
    the neck too: its radius at the foot from 4.7 to 17 cm. The neck's fit to the body was tuned on the default man's,
    so with persons on the bare body under clothes showed through: the armoury's knight drifted 1.15 cm from the head's
    neck as he nodded (0.79 as placed), a climber's and Port City's to 1.6 cm, and a thin neck left the heavy knights'
    own neck uncovered in front and behind (the body's skin over the head's to 1.536 m; `head.coverMax` stops the
    cover at 2.5 cm, for the trapezius). Now (operator/ictHead.js `ictNeckToDefault`, on any head fitted to a body)
    the neck below the jaw line goes to the default head's: his own at the jaw line (`head.neckOwn`, 5 mm more in
    front: `head.neckOwnFront`, the throat his collar lies on), the default's 2 cm further down (`head.neckOwnFade`);
    the region moves (neck muscles, Adam's apple) go on after. At the neck's foot (`seamSkin`) the head bone's share
    is kept only as the chin's (`head.seamKeep` 0.5 to 0.9) at the sides and behind; a smaller share 3 cm under the jaw
    line held the head's neck where the bare body's own neck has none. In front (`head.seamKeepFront`) it is kept as
    before: the kerchief's knot is skinned to the throat. test/neckSeam.test.js runs the scene rows with their persons
    again, plus six men on the knights' heavy build and six women on a woman's, and the scene men as placed: drift
    0.56-0.72 cm (bound 1), no body skin over the head's in front or behind.
    The fit is close to its bounds: the faces page's collar and kerchief (test/garmentJoins.test.js,
    test/kitFix.test.js) pass or fail by one vertex as these lengths move by a millimetre, and seed 5's kerchief already
    failed before. The garments' fit to the neck is the next thing to make sturdy.
  - *A longer finger's nail.* The nail was where his shaped mesh has it, on the last bone: the mesh and the bones are
    lengthened together (operator/handSculpt.js). The test read it at the sculpt's frame, which a 1.06 × index finger's
    nail had moved 2 mm past. `nailsOf(h)` gives the nails' frames carried along his fingers; test/handFingers.test.js
    runs with seed 7's person again (all ten nails wholly on their last bone).
  - *Jewellery under clothes.* Every crowd person wears his own jewellery since WP-PERSON2. test/figureOnePiece.test.js
    found the sniper team's kit 11-20 % inside them: a neck chain 4 cm inside the smock, a wrist cuff in its sleeve, a ring
    inside a glove. Now a piece his clothes or kit cover is not drawn (operator/kitGear.js `jewelsUnder`, each frame,
    cheap when nothing changed; `headJewellery.json` `bodyPoints.under`): a chain or necklace under the garments'
    cover of his trunk, a bracelet or armband under a sleeve, a ring on a gloved hand, an ear's piece under a helmet, hood
    or coif, a face's under a balaclava or a mask (test/jewelsUnder.test.js). The head's pieces already snap to his own
    ICT head at rest.

Code and tests: `src/sim/personLooks.js`, `src/sim/faceScars.js`, `src/operator/faceMakeup.js`, `src/rig/stage.js`,
`src/rig/rigReferences.js`, `src/rig/agentPanel.js`, `test/personDefault.test.js`.

### Head presets

FEAT-248: a realistic head to start from, chosen from six: **male** (the default man's own look), **female**,
**older**, **younger**, **broader**, **leaner**. Each a 📦 library object of data only
(`public/library/objects/anatomy/heads/<id>/entry.json`, its `headPreset`: the 32 identity coefficients, its fit),
written by `node tools/authoring/headPresets.mjs`: a base (the default man's look, the scans' mean, or half the look)
and moves at named places (the woman: a flatter brow ridge, a narrower jaw with its angle higher, a smaller chin and
nose, fuller lips, a slimmer neck; older: jowls down, hooded lids, a longer nose, looser under the chin; …), the modes
fitted to them within the scans' variance. A face names one (`looks.face.head`, objects/headPreset.js); the face sliders
lie on top of it (`ictCoeffs`). Chosen in the Agent tab's **Looks · Head**, the sculpt mode's 😀 Face **Head**, and by
the assistant (`setAgentLooks { looks: { face: { head: 'female' } } }`; `listLooks` names them).

A preset may bring a matching body (FEAT-268 (3)): its `headPreset.body` names a build (sim/bodyLayers.js
`LAYER_PRESETS`, its skeleton with it); the woman's head brings the woman's body. Chosen in the sculpt mode's 😀 Face
**Head**, the body is started from that build as the 🗿 Body tab's **Start from** would (his scars and brush sculpt
kept), and stays adjustable there; the assistant's `setAgentLooks` gives it with the head (said in its summary;
`designBody` adjusts it after; `listLooks` lists each preset's body). Choosing the same head again leaves the body as it is.

### MakeHuman's brows and lashes, to compare

FEAT-268 (1): beside the head's own lashes (its lash cards) and brows (his groomed brows), MakeHuman's CC0
`eyebrow001` and `eyelashes02` fitted to the ICT head, chosen in human.html with `brows=own|mh` and `lashes=own|mh`
(own the default) so the two can be compared. Their files as MakeHuman ships them (`.obj`, `.png`, `.mhmat`, `.mhclo`)
with their licence in `public/library/objects/anatomy/heads/ict-face/mh/` (`LICENSE.txt`: CC0 1.0, from MakeHuman's
system assets pack). `node tools/authoring/mhBrowsLashes.mjs` fits them (its numbers `mh/fit.json`: the unit, each
set's scale, offset, the brows' lift off the skin, how far an anchor is looked for, the material's alpha test, tint and
roughness) into `mh/fitted.json`: the MakeHuman eyes found from its lash rings and set on the ICT head's own lid strips;
the brows moved with the eyes and laid on the skin; per vertex the ICT skin vertex it hangs on and its offset.
`src/operator/mhBrowsLashes.js` draws each set as a mesh beside the figure's ICT head, on his skeleton, each vertex
skinned as its anchor and placed at the anchor's place as drawn now plus its offset: they follow his head's identity,
expressions and blinks; drawn with the texture's alpha (the asset's own material, two-sided, no shadow). With
`lashes=mh` the head is read with `lashes: 'off'` (`parseIctHead`: neither its cards nor the source's strips); with
`brows=mh` his groomed brows are not grown (the skin's painted brow line stays under them). Only human.html wears them
for now: a figure's looks do not name a set yet.

**Files:** `src/operator/ictHead.js`, `src/operator/rig.js` (`setHeadModel`, `ictStep`), `src/operator/shader.js`
(`makeOperatorHeadMaterial`), `src/operator/hairGroom.js` (`fitIct`), `src/objects/headPreset.js`,
`tools/authoring/ictHead.mjs`, `tools/authoring/headPresets.mjs`, `test/ictHead.test.js`, `test/ictHeadDefault.test.js`,
`test/ictHair.test.js`, `test/headPresets.test.js`, `test/faceRest.test.js`; FEAT-268: `src/operator/mhBrowsLashes.js`,
`tools/authoring/mhBrowsLashes.mjs`, `test/mhBrowsLashes.test.js`; WP-FACE: `src/operator/faceWrinkles.js`,
`src/operator/jiggleShader.js` (`cheekJiggle`), `src/sim/personLooks.js`, `src/files/rules/face.json`,
`src/files/rules/personLooks.json`, `test/faceFaults.test.js`, `test/personLooks.test.js`

### The far rung (WP-NOSCULPTHEAD)

The user's answer 559 (2026-12-30), after the side-by-side shots: "remove the old sculpted head". Up close it looked much
worse, and with one figure it was no faster. Where a figure still drew it (his low meshes past the near rung, i.e. the
figure rung; a game figure before the ICT head's files are read), he now wears the ICT head's own far rung
(`src/operator/ictFar.js`):

- **The bake** (`node scripts/bakeIctFar.mjs [--dry]`, numbers in `src/files/rules/ictFar.json`): the face, the back of
  the head and neck, the eye sockets and the eyeballs of the default man's head (the mouth's inside, gums, teeth and lash
  strips left out: unseen there), decimated to `faces` triangles by objects/decimate.js's half-edge collapses (no new
  positions: each vertex one of the head's own, its index kept), the skin's vertices first; their ids, uv, occlusion and
  the lips' outline (`ictLipLoops`) as the head's; the painted cap of hair taken over from the old sculpted head's scalp
  (each skin vertex its nearest sculpted vertex's id 19: `cap.id` 19, `cap.v` 0.998, under the lash cards' 0.999).
  `public/library/objects/anatomy/heads/ict-face/far/rung.json` and `rung.bin` (101 kB).
- **Built for a figure** (`ictFarRest`), as the near copy is: his identity once the ICT files are in (preset,
  `face.ident`, sliders, region moves, the irregular variant: over the whole head, then the rung's vertices picked), the
  neck's foot fitted to the body he is drawn with (his low meshes), skinned to his skeleton (`ictSkin`, `seamSkin`),
  normals, curvature and thinness (`bakeSkin`); the near copy's attributes, so the same program and vertex outputs
  (WebGL and WebGPU). Shared by every figure of the same face, body and cap; freed with its last wearer. His own
  identity's built at most `build.perFrame` a frame across all figures, the default man's meanwhile; before the files are
  read the default man's (the bake's shape). Bald (`cap.bald`: his looks' hair none) another head without the cap.
- **On the figure** (operator/rig.js `farStep`, from `ictStep`): past the near rung (`detail` false) and while the ICT
  files are not in, the ICT mesh draws the far head; his own moving copy is freed after `head.ownKeep` s as at the near
  rung, the near copy put by (`ictNearKept`: his hair fits to the head he wears, operator/hairGroom.js `ictRest`, so
  none while the far rung is drawn; it is painted there) and let go after `head.ownKeep` s. The old sculpted head's mesh
  (`A.person[2]`) is never drawn: it stays as his hair's, brows' and beard's scaffold ([a limit](../known-limitations.md#people)).
  The sculpted jaw's beard shell (rig.js `beardGeometry`) is gone: his groom grows the beard on the ICT head.
- **human.html** `&far=1`: every figure on the figure rung (the read-out says 'ICT head (far rung)').

| Where | Before (the sculpted head) | After (the ICT head) |
|---|---|---|
| Close rung (his own copy) | hidden; 72 444 triangles (soldier) / 60 796 (bare) built at 'game' | 50 996 triangles, 1 draw (unchanged) |
| Near rung (the shared still copy) | hidden | 32 328 triangles, 1 draw (unchanged) |
| Figure rung (his low meshes) | 6 496 (soldier) / 5 392 (bare) triangles, 1 draw | 3 999 triangles, 2 041 vertices, 1 draw |
| Before the ICT files are read | the sculpted head (72 444 / 60 796 close, 6 496 / 5 392 far), 1 draw | the far rung, 3 999 triangles, 1 draw |
| The crowd (render/crowdFigures.js) | its own instanced low-poly human (~400 triangles), no sculpted head | unchanged |

The shadow pass the same (the ICT mesh casts it; the hidden sculpted mesh none). Memory: a far head per face and body
(about 150 kB) where the sculpted low head was one mesh shared by all; the 100 kB bake read once.

Tests: `test/ictFar.test.js`, `test/ictHeadDefault.test.js`, `test/ictHead.test.js`, `test/ictHair.test.js`,
`test/headClothGame.test.js`, `test/humanPage.test.js`.

### The close head refined (WP-DISPLACE)

FEAT-494 point 8. Next to MetaHuman-class heads, the silhouettes of the ICT head's ears, nostrils, lips, lids and jaw
showed the mesh's edges close up. Its vertices are about 4 mm apart (the skin's edges 3.9 mm on average, up to 2.5 cm
low on the neck). WebGL2 has no tessellation shaders, and three r187's WebGPU path has none either, so the mesh is
refined once on the CPU (`src/operator/headSubdiv.js`).

- **The scheme:** the modified butterfly (Zorin, Schröder, Sweldens 1996), written from the paper. It is
  interpolating: every original vertex stays where it is and keeps its index, and one new vertex goes on each edge,
  each triangle split in four. For an edge between two vertices of valence 6 the 8-point butterfly; where one end has
  another valence, that end's ring rule (the mean of both where both do); along a boundary the 4-point rule, so the
  boundary stays sharp and its new vertices lie on its own curve. Each new vertex is a fixed mix (a stencil) of the
  originals, so the scheme is linear.
- **What is refined** (`ICT_SUBDIV_PARTS`): the face, the head and neck, the mouth's inside and the eye sockets. They
  are one manifold, and its only boundary is the neck's foot (54 edges, 108 after). The gums, teeth, eyeballs, lashes
  and lash cards are kept as they are; none of them shares an edge with the refined part, so there are no T-joins.
  27 239 vertices become 69 368, and 50 756 triangles become 134 960. The new vertices sit 0.18 mm off their edge's
  middle on average, 0.8 mm at the 99th percentile, and up to 2.9 mm on the neck's long edges.
- **The attributes** (`refinedGeometry`): position and `aRest` by the stencils. The normal is the mean of the edge's
  ends, normalised. `aUV`, `aAO`, `aCurv` (skinA6.js `bakeSkin`'s curvature and thinness) and `aG` (the lips' loops) are
  the ends' mean, which is what the coarse triangle interpolated at that point. `aId` is the lower-numbered end's, never
  a mean of two ids. The skin weights are half each end's influences, the four strongest kept and renormalised. The
  first 27 239 entries of every attribute are the originals' exactly.
- **When:** at the close rung on ultra and high (`figureLadder.subdiv` 1, render/people.js `rungAllows`); medium, low
  and lowest 0, and the near rung's shared copy and the far rung never. Only his own moving copy is refined (IctHead
  `subdiv`, operator/rig.js `attachIct`); a tier change makes his own copy again. The stencils are built once a page
  (`ictSubdiv`, kept on the head's data: about 0.3 s on the laptop, 7.5 MB). The refined rest is built once per rest
  head and shared by the figures that wear it refined (`ictSubdivRest`: about 80 ms, 8 MB against the rest's 2.8 MB;
  his own position and normal 1.7 MB against 0.65 MB).
- **The expressions:** they are mixed on the originals as before (IctHead `mix`). An expression's deltas on the new
  vertices (`ictSubdivDelta`: its sparse deltas through the stencils, normals half each end's) are made the first
  time it is mixed, at most one a call (all 55 would take ~0.8 s and 20 MB; a face uses a few), and mixed with the
  originals'. Because the scheme is linear, this gives the refined shape exactly.
- **Everything else that moves his originals** (the neck's correctives, the skin as cloth, a swelling, an expression
  whose deltas are not made yet): `IctHead.refine` (called in `pose` and once a frame in rig.js `updateFace`, after the
  correctives) compares the originals with its reference and moves the new vertices of those that moved, by the
  reverse stencils. Every 600th time it rebuilds all the new vertices from the originals, so float error does not
  build up. A talking face costs about 1.9 ms a frame on the laptop's CPU against 0.4 ms unrefined (noisy numbers: the
  machine was loaded).
- **What reads the head by vertex index** stays valid, because the originals keep their indices and places: the lash
  cards' roots and the mascara, the hair, beard and brows grown on the rest head (the rest head itself is not refined),
  the face marks and swellings, the head jewellery and the braces, MakeHuman's brows, lashes, eyes and teeth
  (`setHide`'s index is refined too), the neck's correctives and the skin as cloth. The tears' heightfield reads every
  `aRest` vertex, so it gets more samples. The velocity pass's `velPrevPos` follows the geometry's size. The shadow
  passes and the dual-quaternion skinning read the same attributes on more vertices. No shader changed: WebGL and
  WebGPU draw the same geometry.
- **The rung change:** at the close rung's edge he keeps his own copy, refined, for `head.ownKeep` s, then he swaps to
  the near rung's shared copy, as before. The silhouette moves by the new vertices' bulge only: 0.2 mm on average,
  under a millimetre almost everywhere.
- **Displacement from the micro-detail map: not done, measured invisible.** The map's height (`skin.json` `detail`) is
  0.12 to 0.24 mm a unit. Low-passed to what vertices 2 mm apart can hold (waves of 4 mm and longer), the first octave
  keeps 0.9–1.7 µm rms (at most 5 µm), the second 0.8–4 µm rms (at most 13 µm on the nose). One pixel at 30 cm on a
  1080p screen is about 260 µm, so moving the vertices by it would shift the silhouette by under a twentieth of a
  pixel. The fragment shader already shades with the whole map. So the vertex stage does not read it.
- **A shape displacement where the silhouette matters** (the lips' border, the nostrils' rim, the ear's helix, the
  lids' margin): not added. The butterfly already curves those edges, and no cheap data-driven sharpening was found
  that does not risk the lips or lids going through each other or through the eyeballs.
- **Not yet:** the hands (their own mesh, operator/handSculpt.js) are not refined. Medium's setting waits for a good
  GPU's numbers. The refined copy is not kept in the figure cache (`ict` builder): it is built at runtime from the rest.

Tests: `test/headSubdiv.test.js` (closed where the original is, the neck foot's vertices unmoved, the originals first,
weights, the expressions and a corrective followed, the switch off exactly today's mesh, the budget).

### A5 against the code (FEAT-337)

The AAA roadmap's step A5 ([the plan](../../plans/history/AAA-plan.md)) checked against what the code does (2026-12-24):

| A5 asks for | Before FEAT-337 | FEAT-337 |
|---|---|---|
| The ICT head on our rig | Done (WP-HEAD, WP-HEADP): fitted, skinned, every figure's default, shared near copy | Kept |
| Identity modes behind the face sliders, the assistant's `setAgentLooks` face | 7 of 11 sliders through the modes, their combinations inside head.json; the assistant only set the values | One rules file (`faceIdentity.json`): which slider moves which modes, by how much, a limit; the head and the assistant read it |
| 100 identity modes | 32 kept (ictHead.mjs `--modes 32`, 5.9 MB) | Kept at 32 (the first 32 carry most of the scans' spread; WP-HEADID: 100 would be ~18 MB to load and ~14 ms instead of 4.5 to shape each new face's rest head, for modes the sliders do not use) |
| The 53 shapes as the face's life | The pose drove 40 of them through code (`ictWeights`); visemes, emotions and the blink's timing in code | One table (`faceLife.json`): the pose's rows, the visemes' and emotions' own shapes (the lower lip, the shrugs, dimples, cheek raise, jaw forward: 13 more of the shapes), the blink's timing and shapes; a sad face |
| MakeHuman CC0 brows and lashes | Done (WP-ANS, human.html `brows=mh`, `lashes=mh`) | Kept |
| MakeHuman CC0 eyes and teeth | Not vendored (the ICT head's own eyeballs and teeth) | Fetched at a pinned commit and a pinned pack, fitted; WP-HEADID: on a figure's looks (`face.mhEyes`, `face.mhTeeth`; human.html `mhEyes=1`, `mhTeeth=1`), the teeth painted from his looks, the iris his ([below](#makehumans-eyes-and-teeth-feat-337)) |
| The nose's width, bridge and tip, the cheekbones | The shader's fields (the identity modes explain too little of them) | WP-HEADID: the head's own shape modes, `headShape.json` `sliders` ([below](#the-nose-and-the-cheekbones-as-shape-modes)) |
| A far-face bake | None (the far meshes kept the sculpted head; WP-NOSCULPTHEAD: [its far rung](#the-far-rung-wp-nosculpthead) since) | `scripts/farFaceBake.mjs`: each head preset's look baked in node to a 64 px picture; WP-FARFACE: each person's own face baked on the page and drawn by his far head, one program for all ([below](#each-persons-far-head-wears-his-own-bake-wp-farface)) |

### The face sliders behind the identity

`src/files/rules/faceIdentity.json` (written by `node tools/authoring/faceIdentity.mjs` from the head's own fit,
head.json `sliders`; tune a slider's `gain` or a mode's weight by hand): per face slider its `fit` (how much of the
slider's field on the sculpted head the modes explain), `gain` and `modes` (`{ "<mode>": weight }` at the slider's +1, in
the scans' standard deviations; `null`: the head's shape modes move it instead, as for the nose's width, bridge and tip
and the cheekbones: [below](#the-nose-and-the-cheekbones-as-shape-modes)), and `limit`: no identity coefficient past 3 standard deviations whatever the preset, his own identity
(`face.ident`) and the sliders add (no caricature). `src/sim/faceIdentity.js` reads it: `ictCoeffs` (the head),
the assistant's `listLooks` (`face.identity`: the sliders it carries, their modes and fit, the limit) and
`setAgentLooks` (its summary says what each slider set does to the head: "the head's identity: jaw 0.4 (27 modes)").
`slidersFromIdentity` goes back from a move of the identity to the slider values (least squares).

### The nose and the cheekbones as shape modes

FEAT-337 (WP-HEADID): the four face sliders the identity modes explain too little of (`faceIdentity.json` `modes` null:
`noseWidth`, `noseBridge`, `noseTip`, `cheekbones`) are moved on the ICT head by its own geometry, not by the shader's
field (which was made for the sculpted head: on the ICT head the nose tip's field moved the underside of the nose, the
ICT tip being 3 cm further forward). Their pulls are in `src/files/rules/headShape.json` `sliders`, the same kind as the
region sliders' ([below](#heads-that-differ-feat-349)): the nose's wings apart about the nose's middle (`noseWidth`, from
the nose tip), the bridge forward (`noseBridge`, from the bridge), the tip up and forward (`noseTip`), the cheekbones out,
up and forward (`cheekbones`, both sides), each a few mm at ±1, as the fields were. Their value is the slider's
`faceValue` (a woman's deltas in, as the field had it). `operator/ictHead.js` `ictShapeValues` adds them to the region
values, so the shared rest head carries them (built once per face; nothing per frame) and its key has them
(`ictShapeKey`); `ictCarries` says they are carried, so rig.js zeroes their slots in the ICT head's uniforms. The
sculpted head (never drawn since WP-NOSCULPTHEAD: his hair's scaffold) keeps the fields. The eyeballs, teeth and gums are not moved.

### The face's life on its 53 shapes

One table, `src/files/rules/faceLife.json`, read by `operator/faceAnim.js` (what the face does) and
`operator/faceShapes.js` (the ICT shapes' weights for it: `ictWeights`):

- **pose**: each shape's weight from the face's pose channels (the jaw, each lid, the width, the brows, the corners, the
  upper lip, the squint, the gaze, the funnel, press and rolls): a sum of channel × factor plus a bias, or the least of
  two (`mouthClose`); `sides` for the _L and _R pair;
- **visemes**: the mouth's 17 shapes of speech (`mouth`: the channels; `w`: how long it is held) and `shapes`, the
  ICT shapes the channels do not reach, crossfaded between the two visemes the mouth is between (`mouthAt`'s `va`,
  `vb`, `u`);
- **emotions**: the expressions (calm, strain, fear, pain, anger, shout, dead, asleep, joy, surprise, disgust, **sad**
  (the inner brows up, the corners down, the chin raised), **crying**, **embarrassed**, **worried**, **frown** (FEAT-347) and the apes' threat, hoot, alert, content): their
  `pose`, `life` (the nostrils' flare, the flush; FEAT-347 the tears, the red eyes, the blush) and `shapes` (joy the cheeks raised and dimples, disgust and pain the
  nose's sneer, fear the mouth stretched, anger the jaw forward), each by its share of the face as it eases in and out
  (`FaceAnim.ew`);
- **blink**: its timing (closing 70 ms, shut 35 ms, opening 130 ms; a double blink by chance; sooner in fear and pain;
  how often at rest stays human.rig.json's tuning, group `face`) and the shapes at its height besides the lids (a
  little cheek squint and brow down).

### MakeHuman's eyes and teeth (FEAT-337)

Beside its brows and lashes ([above](#makehumans-brows-and-lashes-to-compare)), in the same folder
(`public/library/objects/anatomy/heads/ict-face/mh/`, CC0: `LICENSE.txt`, listed by `node scripts/credits.mjs`):
the high-poly eyes with their brown material and texture (`eyes-high-poly.obj`, `eyes-brown.mhmat`,
`eyes-brown.png`: github.com/makehumancommunity/makehuman at commit a8bc2d54, makehuman/data/eyes/) and
`teeth_base.obj`, `teeth.mhmat` (read by HTTP ranges out of MakeHuman's 280 MB system assets pack, each file's CRC-32
pinned). `node tools/authoring/mhEyesTeeth.mjs [--fetch]` fetches them and fits them into `mh/eyesTeeth.json` (its
numbers `mh/fit.json` `eyes`, `teeth`):

- **the eyes**: the stray small parts left out, each eye (an eyeball and a cornea over it) moved so the sphere fitted to
  it has the ICT eyeball's middle and radius; kept as offsets from that middle, turned by his gaze as the shader turns
  the head's own (`operator/mhEyesTeeth.js` `eyeVertices`); the cornea's front within 1 mm of the ICT eyeball's;
- **the teeth**: MakeHuman's gums left out (the ICT head keeps its own), the 32 teeth's box onto the ICT teeth's, then
  each tooth matched to the nearest ICT tooth and moved onto its middle, each vertex hung on that tooth's vertices
  (the lower row goes with the jaw); behind each lip at rest and with the jaw open (test/headA5.test.js).

**On a figure's looks** (WP-HEADID): `looks.face.mhEyes`, `looks.face.mhTeeth` (true; `normalizeFace` keeps them, a whole
face preset keeps them, the assistant's `listLooks` names them under `face.makeHuman`). rig.js each frame
(`wearMhEyesTeeth`): the sets read once, made on his own ICT head (the close rung), his own copy drawn without the head's
own eyeballs or teeth (`IctHead.setHide`: only his copy's index; the near rung's shared copy keeps its own, and
MakeHuman's are not drawn there); none asked for: dropped, his own back.

- **The teeth painted from his looks** (`mhTeethPaint`, a colour a vertex on the library's material): each tooth's colour
  his teeth set's own (a slot's stain), a gold crown (the set's, `headShape.json` `mhTeeth.gold`), else the shade
  (`teethShade` over his set's: `teethShadeRgb`, as the strip and the close-up); the missing ones (the face's `missing`,
  the set's, his seed's: `sim/teethVary.js toothMoves`, as the head's own) folded onto their anchors; the gaps
  (`teethGap`, his set's): each tooth narrowed along the arch about its middle by `teethGap` × `mhTeeth.gap`
  (`mhTeethPlace`). A person (`looks.person`) brings his drawn shade, missing teeth and gaps.
- **The iris his** (`mhIrisShader`, on the eyes' own material after `mhEyeShader`): within the iris the texture's colour
  by his iris colour (the face's `iris`, else his seed's: `garment.js IRIS_GLSL`, the head's own eyes' one function)
  times the texture's brightness over its mean (`skin.json mhEye.irisLum`, measured from eyes-brown.png): the fibres and
  the pupil kept.

human.html `mhEyes=1`, `mhTeeth=1` sets them on each figure's looks (with `person=1` or `n=4` each a person's teeth;
`teeth=pirate` that set's gold, stained and missing teeth). **Left:** the WebGPU path's port of the
iris (render/tslLook.js eyeNode keeps the texture's brown); a tooth turned or tipped by `toothMoves` moves MakeHuman's
with its anchors but does not turn its shape; no person draws them by default (looks only).

### Heads that differ (FEAT-349)

The shape a head's identity modes do not reach, as region moves of the ICT head at rest, one table:
`src/files/rules/headShape.json` (`src/sim/headShape.js`). Each field is a slider of the **😀 Face** tab (its group, label
and range in the rules; `FACE_FIELDS` takes them in, so `normalizeFace`, the agents' looks and the assistant keep them)
and a list of pulls: a gaussian round a point (head-local metres; `from` an eyeball's middle or a landmark: `chin`,
`noseTip`, `bridge`) that moves, scales or turns the skin, the eye sockets and the lashes by the slider's value; `mirror`
on both sides, `anti` the sides opposite, `seg` a ridge (the neck's muscles), `eyes` the eyeballs too, rigidly.
`operator/ictHead.js ictHeadShape` applies them in `ictRest` after the identity and before the irregular head
(FEAT-290), so the shared rest head carries them: built once per face (a few ms), **nothing per frame and nothing at
the near or far rungs** beyond the shared copy. The rest key and `ictFaceKey` include `shapeKey(face, ctx)`.
- **Eyes**: `eyeWidth`, `eyeOpening` (the opening's height), `epicanthic` (the fold over the inner corner; the **East
  Asian eyes** part preset: the fold, a lower opening, the outer corner up, a partial monolid). No lid or socket vertex
  within `eyeKeep` of an eyeball's middle comes nearer it than it was, so the ball never pokes through.
- **Face**: `browRidge`, `noseHook` (a bump on the bridge, the tip down), `chinPoint` (narrow, out and down),
  `doubleChin` (the fat under the jaw), `earAngle` (the ear's top back or forward), `earHeight`, `sag` (jowls, bags under
  the eyes, the cheeks' fat, under the chin). The nose's width and length, the ears' size and how far out, the chin and
  the jaw were sliders already (the identity modes carry length, jaw, chin and the ears: [below](#the-face-sliders-behind-the-identity)).
- **🦒 Neck**: `neckMuscles` (the sternocleidomastoids standing out, from behind the ear to the breastbone) and
  `adamsApple`. The neck's length is the body's `neck` (the 🗿 Body tab, sim/body.js); an agent's is drawn by his seed with
  his height and build since WP-PERSONBODY ([every agent his own body](body.md#bodies-sculpted-feat-379)).
- **⚖ Asymmetry**: `asym` (an amount: each of the sides below drawn from his seed, `looks.seed` or `face.asymSeed`, within
  ±amount wherever his face sets none) and the sides' own: `asymEye`, `asymBrow`, `asymMouth`, `asymNose`, `asymJaw`,
  `asymEar` (−1 his right, +1 his left).
- **Age**: `looks.age` (the Face tab's Skin and age) past `age.from` adds `sag` (up to `age.k` at 1) on top of his own;
  the wrinkles' depth by age is the skin's `ag` (garment.js skinSurf: his age plus the `lines` slider), the one input
  `faceWrinkles.js wrinkleWeights(B, G, ag)` takes.
- **Teeth**: `teethShade` −1 bleached (the old pure white) .. **0 the natural off-white, every head's default** .. 1
  stained (`teeth` in the rules: three sRGB colours, mixed in linear light by the strip, garment.js `teethShadeGlsl`, and
  the close-up, faceTeeth.js `teethShadeRgb`); the library's human-adult set is the natural shade, `shadeOf` puts any
  set's colour on the nearer line.
- **Presets**: **Witch** (a hooked, long nose, a pointed chin, deep lines, sagging, crooked by her seed, stained teeth)
  and **Ogre** (a heavy brow ridge, a wide jaw and face, big ears and nose, small eyes, a thick neck and double chin):
  made-up fantasy types.
- **Agents** (sim/personLooks.js, `personLooks.json shape`): each slider drawn in its range (a man's or a woman's: the
  Adam's apple and the neck's muscles more on men, the brow ridge heavier), a little asymmetry for everyone, the teeth's
  shade by his age (`base + age × age + sd × a normal draw`); drawn from a stream of their own, so the rest of a seed's
  person is as it was.
- **The sculpted head** (WP-PERSONBODY; never drawn since WP-NOSCULPTHEAD, its mesh his hair's scaffold): the same
  pulls in its vertex shader, written from the rules once (`sculptedShapeGlsl`: each pull its numbers, operator/garment.js
  after the face's own shape; the ICT head, built with them at rest, left out). His values in one uniform of his material,
  `uHS` (`headShapeUniforms`, 5 vec4s in `HS_KEYS`' order, set by rig.js `applyFace`: his age's sag and his seed's asymmetry
  with them), so every figure keeps the one program. Its frame is the ICT head's (the eyes' middles within a millimetre);
  its own landmarks (chin, nose tip, bridge) in `headShape.json sculpted.anchors`; the moves faded out down the neck
  (`sculpted.fade`) so the head's mesh stays joined to the body's. An eyeball (and the far meshes' painted eyes) moved whole,
  as its middle is; the lids' keep (no lid nearer the ball) is the ICT head's only. `sculptedShape` is the same on the CPU.
- **Left**: the gaze turns an ICT eyeball moved by `asymEye` about its old middle (≤ 2.2 mm; the sculpted head's turns
  about its new one); on the sculpted head the hair's shells and what is placed by the CPU (faceRig.js `faceShape`) do not
  follow the region moves; the WebGPU path's sculpted head takes none of the face's shape (as before).

**Files:** `src/files/rules/headShape.json`, `src/sim/headShape.js`, `src/operator/ictHead.js` (`ictHeadShape`,
`ictShapeSpec`), `src/sim/faceSculpt.js`, `src/rig/facePanel.js`, `src/operator/garment.js` (`uHS`), `src/operator/shader.js`. **Tests:** test/headShape.test.js.

### The head turned on the neck (FEAT-351)

The head turns up and down (pitch), sideways (yaw) and tilts (roll) on the neck, in the Rig and on agents, from one
table: `src/files/rules/neckTurn.json` (`src/sim/neckTurn.js`). Angles in radians: yaw + to his left, pitch + up,
roll + his left ear to his left shoulder.
- **Limits** (`limits`): the cervical spine's range of motion, the head and neck together: rotation about 80° each way,
  extension 60°, flexion 50°, side bend 45°. Every turn is clamped to them (`clampTurn`).
- **The split** (`headShare`): the neck bone takes the rest of each angle, the head its share (the top of the neck,
  atlanto-axial and atlanto-occipital, carries about half the turn, a third of the nod, little of the tilt).
  operator/rig.js `turnHead` bends the neck by its share and the head by what makes the two the whole turn (two turns'
  angles do not add), over the clip, eased (`look.ease`). With the neck bone turning too, the ICT neck's skin (weighted
  to the neck bone down its length, ictHead.js `ictSkin`) twists along the neck instead of only under the jaw.
- **A look** (`look`): an agent looking at a point (`setLookAt`: render/enemies.js, the gaze by perception) turns the head
  and neck by `look.share` of the angle to it, no further than `look.max` (a comfortable look, not the end of the
  range); the eyes take the rest (faceAnim.js `lookAt`, WP-EYES2's aim). It runs from the face's rung `look.level` up
  (1: the near rung too, bones only; it was the close rung only, with a fixed 0.7 / 0.4 rad).
- **Held** (`setHeadPose([yaw, pitch, roll])` or `{ yaw, pitch, roll }`, null to let go): laid over the look and the
  clip, within the limits: the Rig's sliders, a scene's or an agent's script. `headTurnNow()` reads the head's turn on
  the chest back from the bones (the clip's, the look's and his posture's together).
- **The neck answering** (`correct`; operator/neckBend.js `NeckBend`): corrective moves on the close head's own copy
  (the ICT head at the close rung; the near rung's shared still copy and the far meshes get nothing new), on the CPU,
  driven by `headTurnNow()` and worked again only when it moves by more than `correct.step` (about 3600 vertices,
  7500 triangles: about 1.3 ms when it does, warm, in node). Each corrective is a drive (yaw or roll by its size, on the side turned `away` from or
  `toward`; `pitchUp`, `pitchDown`), a curve, and pulls in headShape.json's terms (a gaussian round a point or a
  `seg` ridge, head-local metres, his left side's, mirrored):
  - the **sternocleidomastoid** stands out on the side turned from (and a little on both looking up, and on the side
    tilted from), scaled by the head's `neckMuscles` (FEAT-349): `base + k × neckMuscles`;
  - the **skin folds** on the side turned to (oblique creases and a roll between them) and tilted to (level creases);
  - **looking down**: a crease under the chin, the skin below it bunched forward, a second fold lower on the throat;
  - **looking up**: the throat pulled in and tight under the chin, the back of the neck folded;
  - the **Adam's apple** up and out looking up, down and in looking down, to the side turned from; scaled by `adamsApple`.
  The moves are head-local, turned to the figure's space by each vertex's frame down the neck (ictHead.js
  `neckFrameOf`); the normals change by how the moved triangles' normals changed, so the rest's are kept exactly. The
  region ends above the neck's foot (`region.seamGap` over `NECK_FOOT.top`, eased in over `seamFade`): the foot is
  skinned as the body it goes into (`seamSkin`), so **the seam stays closed at every turn**. The face's shapes (IctHead
  `mix`) keep them through a return to rest (`reapply`); a new face builds them again.
- **The Rig**: the 😀 Face tab's **Head turn**: yaw, pitch and roll sliders within the limits and **↺ Straight** (a
  preview, not saved in his looks; let go when the tab closes).
- **In the figure's own program** (WP-NECK2; `shade` in the rules, operator/neckShade.js): no program of its own and
  no uniform of its own (the Rig's program ceilings, WP-RIGLOAD), about 1.4 k characters in the vertex stage and 0.75 k
  in the fragment's. operator/rig.js `updateFace` writes the turn's drives (sim/neckTurn.js `neckShadeOf`: the yaw's,
  and the pitch's in thousandths with the roll's beside it in one number, the rest exactly 0) into FaceAnim `E[2]`,
  `E[3]`, the material's `uFE.z`, `uFE.w`, every frame from the near rung up (0 at the far rung: none of it runs).
  The same maths in JS for the tests: `sculptNeckMove`, `neckCrease`, `trapMove`.
  - **The sculpted head's neck** (the old head, never drawn since WP-NOSCULPTHEAD; the ICT head has its own above): moved along its normal
    in the vertex stage (garment.js FACE_SHAPE, ids 1 and 2, not the ICT's): the sternocleidomastoid standing out on the
    side turned and tilted from (a ridge by direction about the neck from behind the ear to the breastbone; on both
    sides looking up), a crease under the chin and the skin bunched below it looking down, the throat pulled in looking
    up; none under the skull or down in the body (`sculpted.top`, `foot`); its normal by the move's slope (worked at
    two points `e` beside it).
  - **The creases in the skin** (`crease`, the fragment's skinSurf, every head and the body's neck): lines the skin
    folds into, darker and let in (the skin's relief, `sh`): on the side turned and tilted to (oblique by the yaw's share,
    level for a tilt), two under the chin looking down, one at the nape looking up. Driven by the drives, not the moved
    mesh, so the ICT head's geometric folds and these lines go together.
  - **The trapezius** (`trapezius`, the body's top between the neck and the shoulder, bind space): out a little on the
    side tilted to (the skin bunched), in on the side tilted from (stretched), out on the side turned from (the upper
    trapezius turns the head the other way), on both looking up; its normal with it.
- **What is smooth at the vertex** (WP-GPUNECKHAIR): the creases' band down the neck, the side's drive, the fold's |x|
  window and the chin's and nape's x and z windows are worked out once a vertex (neckShade.js `NECK_CREASE_VERT`, into
  `vNk`: the fold's amount, its lines' phase, the chin's (+) or the nape's (-) amount, head-local y). The fragment draws
  only the lines (`NECK_CREASE_GLSL`, 0.75 k → 0.3 k characters, no `headL`). The phase and y are affine in the bind
  place on a side, so they are exact between the vertices. The rest fades over 1 cm or more, so a triangle carries it
  (sim/neckTurn.js `neckCreaseAmps`, `neckCreaseAt`: the same as `neckCrease`, tested).
- **On WebGPU** (WP-GPUNECKHAIR): the creases split the same way (render/tslBody.js `neckCreaseAmps` in the vertex stage,
  `neckCreaseNode` per pixel) and packed into the spare components of the figure's own varyings (vG's zw, vObj's w): no
  vertex output of its own (the body 11, as before). The vertex stage's moves before skinning (`neckMoveNode`, put in
  by tslFace.js `withMouthLight`): the sculpted head's neck along its normal, its normal by the move's slope (the same
  `nkF`), and the trapezius out or in along its normal. The ICT head's correctives are the CPU's on both paths. The TAA's
  velocity there does not carry the move (three skins the previous frame's place from the geometry's own); held, the
  move is a millimetre or two.
- **Left**: the shoulders themselves (no shoulder bones) do not shrug; a clip's own neck and head angles drive the correctives too, so a pose that bends the neck hard shows
  them. human.html `&neck=yaw,pitch,roll` (radians) holds every figure's head turned.

**Files:** `src/files/rules/neckTurn.json`, `src/sim/neckTurn.js`, `src/operator/neckBend.js`, `src/operator/rig.js`
(`turnHead`, `setHeadPose`, `headTurnNow`, `updateFace`), `src/operator/ictHead.js` (`neckFrameOf`, IctHead's
`neckBend`), `src/rig/facePanel.js`, `src/operator/neckShade.js`, `src/operator/garment.js` (its lines). **Tests:** test/neckTurn.test.js.

### The face test in the editor (FEAT-354)

The user, 2026-12-25: everything the face lab (faces.html) tests, on the character in the editor, in one place, with the
camera up at the face. The Rig's sculpt mode, 😀 Face tab, first block **🎬 Face test** (rig/faceTest.js, made by
rig/sculptPanel.js, drawn by rig/facePanel.js), on whichever man is selected: the Rig's own figure or an agent opened
from the editor. Its numbers: `src/files/rules/faceTest.json`.

| | human.html (the lab) | the Face tab before | the face test |
| --- | --- | --- | --- |
| Expressions | every faceLife.json one | ten (calm … frown) | every one, at an amount (0 .. 1.5), held or played once |
| Speech | a typed line, lip-sync | one fixed line | a line picked or typed, lip-sync in the expression's voice (or one chosen), heard |
| Hair | `&hair` at load | the ✂ Groom tab | style (every one), beard, colour, on him at once |
| The view | orbit, Turn, `&dist`, `&pitch` | ⌖ Face | 🎥 Up front (lit), Front, ¾, Profile, ↩ Back; `dist`, `pitch` |
| Head turn | – | yaw, pitch, roll | linked (its sliders stay where they are) |
| Eyes | `&look` | – | gaze, focus distance, at the camera, his own; Light × and the read-out (lux, pupil) |
| Quality | `&quality`, `&eyes`, `&teethClose` | – | Quality (people): the tier's LIVE numbers |
| Head model | `&head=ict` (an old `sculpted` the same: WP-NOSCULPTHEAD), `&far=1` the far rung | the head preset | the Rig's `&head` |
| Teeth and tongue | `&jaw`, `&teeth`, `&tongueSet`, `&tongueMotion` | teeth and tongue sets | the tongue's motions; the sets below |
| Lashes and brows sets | `&lashes=mh`, `&brows=mh` | – | – (the lab's comparison) |
| FPS | the corner read-out | – | in the read-out |
| Shape, age, asymmetry, make-up | – | the groups | linked: each block opened from the test |

- **The camera up front** (`faceFrame`, pure): the face's middle (the head bone + `frame.lift`) seen at the distance that
  shows `frame.half` above and below it and `frame.halfW` each side in the view's field and shape (or `dist`), from his
  front turned by the view's angle (`frame.views`, + toward his left) and raised by `pitch`; a directional fill light
  from the camera (`fill`) while framed: the eyes count it, so the pupils narrow a little. ↩ Back puts the camera back.
- **An expression's amount**: operator/faceAnim.js `setState(name, amount)` (operator/rig.js `setFaceState(s, amount)`):
  its pose, its shapes' share (FaceAnim `ew`) and its life (tears, red, flush, blush, the flare) scaled from calm's; 1 as
  faceLife.json has it, at most 1.5. Agents and the films keep 1.
- **Speech**: the line said by the figure (rig.js `say` with the resolved voice's rate and loudness: the lips' pace and
  the jaw's opening) and heard through the browser's speech (audio/speechLines.js `speakLine`); the voice the
  expression's by `speech.voices` (crying and sad: sad; shout: shouting; embarrassed: whispering …).
- **Hair**: rig/groomPanel.js `humanBases`, the Groom tab's own list (sim/groom.js HAIR_STYLES: none, short and every
  hairStyles.json style), set in his looks at once.
- **Eyes and light**: the gaze a point at the focus distance before his eyes (rig.js `setLookAt`: the pupils narrow near,
  the eyes converge: [the eyes](eyes.md)); **Light ×** scales the stage's lights (the ones operator/eyeAim.js counts),
  put back on close.
- **human.html stays the lab** (a page with one figure and no editor, quick to load, for the bench shots and the user's
  checks such as `human.html?quality=high&head=ict&dist=1`: every URL parameter kept). It uses the same code: its
  expression buttons are the face test's list (`FACE_TEST_EXPRESSIONS`), its line the first of `speech.lines`, and
  **↗ In the editor** opens the face test with its query (`?mode=rig&faceTest=1&quality=…&head=…&dist=…`; rig/stage.js
  hands it to `fromQuery`).

**Files:** `src/files/rules/faceTest.json`, `src/rig/faceTest.js`, `src/rig/facePanel.js` (the hook),
`src/rig/sculptPanel.js`, `src/rig/stage.js` (`?faceTest`), `src/operator/faceAnim.js` (`setState`'s amount,
`lifeScaled`), `human.html`. **Tests:** test/faceTest.test.js.

### The head's settings by editor and agent (FEAT-355)

The user's answers of 2026-12-25 to the head round's questions: each a setting of the person's (his face in his looks, his
agent's file) set in the Rig's 😀 Face tab or by an agent, with a good default.

- **The head dragged** (the Face tab's Head turn block and the face test): **✋ Turn by dragging**: a drag across the head
  turns it, up and down nods it (`sim/neckTurn.js dragTurn`: `drag.radPerPx` per pixel, within the neck's limits, the roll
  kept), writing the Head turn sliders (`faceTab.setTurn`: the same pose a slider sends to `setHeadPose`); **↕ Up/down by
  dragging**: the head dragged up or down in the plane facing the camera, the Body tab's **neck length** by the metres it
  moved (`dragNeck`: `drag.neckMetres` 0.13 m, the average man's neck, at a factor of 1; within the slider's range), set as
  that slider sets it (rig/sculptPanel.js `setDesign`). One source of truth: the drag writes the sliders' values.
- **Age in years** (`src/files/rules/ageYears.json`, `src/sim/ageYears.js`): the looks keep 0..1 (the grey hair, the
  wrinkles, the sagging, the teeth's shade read it), every slider and read-out shows years, 18 at 0 to 85 at 1 (FEAT-360:
  the sliders run 0 to 150 years, [the editor as the face lab](#the-editor-as-the-face-lab-feat-360)):
  the Face tab's Skin and age, the Body tab's skin age, the design's age, the Rig's Looks read-out (`38 years`), the
  assistant's `listLooks`, `getAgent`, `setAgentLooks` and `designBody` (years; an input of 1 or less read as the old
  share).
- **The iris per person**: `face.iris` (the Face tab's swatches or any colour, an agent's `setAgentLooks { face: { iris } }`,
  his file's looks) wins over his seed's person (sim/personLooks.js keeps his face's own); none set, the crowd's seeded
  palette ([the eyes](eyes.md), eyes.json `iris.seed`: 40 % brown and so on).
- **The pupil's size per person** (`face.pupilRatio`, eyes.json `pupilRatio`): the pupil's diameter as a share of the iris
  at the base light, 0.15 .. 0.7; none: the eye's own (the ICT eye's 0.341, MakeHuman's texture drawn to it, its own pupil
  `mhPupil` 0.36 unchanged). The light and the focus still widen and narrow it: the uniform's pupil is the light's mm ×
  ratio / 0.341 (operator/eyeLife.js `step`'s `scale`, operator/eyeAim.js at every rung); the read-out's mm is the light's.
- **His look limits** (`face.turn: { yaw, up, down }`, neckTurn.json `look.person`'s ranges): how far his head and neck
  turn to what he looks at; none: `look.max` (1.0 rad sideways, 0.45 up, 0.55 down; FEAT-360: his kind's, from its rig file). The Face tab's *How far he turns his
  head to look* and ✕ The usual; an agent's file; whole-face presets keep them (and his iris and pupil).
- **The head follows the focus**: what he attends to (operator/faceAnim.js `attendOf`): a point he is told
  (`e.lookAt`), a person he is told to look at, followed as he moves (`e.lookAtWho`), the camera (`e.lookAtCam`), his aim's
  target, the one he talks to, where he last saw you, a noise he investigates, **where he walks to** within
  `look.walk.within` 12 m. render/enemies.js asks it from the head's rung (`look.level`: the near rung's bones too, the
  close rung's eyes). operator/rig.js `turnHead` (the angle measured from the head as this frame's pose has it, its
  matrix made current first, the turns as they stand taken off for the eyes; WP-FIX7): the eyes at once (they lead), the head and neck eased to their share
  within his own reach (`lookSplit`), and past the neck's reach (the angle beyond `max.yaw / share.yaw` or `max.yaw +
  body.eyes`, the sooner) the chest and spine turn too, `body.share` of it, at most `body.max`, eased slower
  (`body.ease`), split `spine` 0.4, `chest` 0.6 (`LookFollow` the same in one pure stepper). The assistant's **lookAt**
  { who, at (a person or camera) | id (an object) | point, off }: a person in the running world, else the Rig's human
  (a point or the camera).
- **Make-up and marks by a brush on the head** (the Make-up and marks group's **🖌 On his head**; makeup.json `brush`,
  sim/faceMakeup.js `brushFace`, rig/headBrush.js): a click (or paint, a dab every `space` m) on his realistic head is cast
  onto its surface as drawn (posed, skinned, his expression on it) and taken to the same triangle's place on his head at
  rest (head-local m, `restPointOf`): a make-up inside its region (`regions`: mascara and the smudge round the eyes,
  blush on the cheeks' apples, eyeshadow on the upper lid, lipstick on the lips, freckles over the nose and cheeks; mirrored)
  raised by `step` × the brush's strength, the very value its slider writes; elsewhere nothing (and said why); a
  **pimple** or a **wart** put there (`face.marks` with its depth `z`: snapped to the skin nearest that place, the side
  of a cheek or under the jaw, not the front-most as a mark placed by hand from the front is); **⌫ Erase** the
  hand-placed mark nearest within `erase`. The sliders stay.
- **The sitter's expressions** (public/library/models/portrait.json `PORTRAIT_EXPRESSIONS`): every faceLife.json emotion, read from it
  (crying, embarrassed, worried, frown, tired, sad and the rest), its label listing them: it cannot drift again.
- **The face test** (the lead's shot of `?mode=rig&faceTest=1&quality=high&head=ict` with the Rig's Soldier 1):
  **Up front** framed the whole head and neck (0.3 m tall about the head bone); it now frames the face's middle
  (faceTest.json `frame.middle`, a point of the head: operator/rig.js `headPoint`) at `half` 0.1 m, so the brow to the
  chin fills about three quarters of the height. The Rig's overlays (the collision boxes, the hit areas, the bone lines,
  the IK handles, the selection ring) are hidden while the face is framed (rig/stage.js `setCleanView`, the bench shot's)
  and put back on ↩ Back or close. The Hairstyle list showed `short` on a figure with no looks at all (drawn with no hair):
  it shows `none` there now (rig/groomPanel.js `humanBases(looks, fig)`), and a style his looks name but not drawn is made on
  opening. The jagged edge round the neck's foot: not the cloth (the Face tab draws no garments, only the Cloth and Weather
  tabs or 👕 Clothes do); the ICT neck's fit to the sculpt mode's bare body (its own neck, the cover's 1 cm × 32-bin profile)
  is where to look; left for the lead's shot (the Body tab and the Face tab side by side), not changed here (FEAT-360
  measured it in node: not found there).

**Files:** `src/files/rules/ageYears.json`, `src/sim/ageYears.js`, `src/files/rules/neckTurn.json` (`look.body`,
`look.person`, `look.walk`, `drag`), `src/sim/neckTurn.js`, `src/files/rules/eyes.json` (`pupilRatio`),
`src/sim/faceSculpt.js` (`pupilRatio`, `turn`, `pupilScaleOf`), `src/operator/eyeLife.js`, `src/operator/eyeAim.js`,
`src/operator/rig.js` (`turnHead`, `headPoint`), `src/operator/faceAnim.js` (`attendOf`), `src/render/enemies.js`,
`src/files/rules/makeup.json` (`brush`), `src/sim/faceMakeup.js` (`brushFace`, the marks' `z`), `src/operator/faceMakeup.js`
(`snapSpots`), `src/rig/headBrush.js`, `src/rig/facePanel.js`, `src/rig/sculptPanel.js`, `src/rig/faceTest.js`,
`src/files/rules/faceTest.json`, `src/rig/stage.js`, `src/rig/groomPanel.js`, `src/rig/bodyDesignPanel.js`,
`src/rig/rigReferences.js`, `public/library/models/portrait.json` (`src/sim/portrait.js`), `src/editor/assistantStudio.js` (`lookAt`), `src/editor/assistantTools.js`.
**Tests:** test/headEdit.test.js, test/assistant.test.js (`lookAt`).

### The editor as the face lab (FEAT-360)

The user's answers of 2026-12-25 on the face test and the head's settings: human.html stays a showcase; the quick lab is
the editor.

- **🙂 Face in the world editor** (editor/editor.js `focusFace`, `faceBack`; editor/focusFrame.js `peopleOf`): an agent's
  object selected, its menu's 🙂 Face frames his face as the face test's 🎥 Up front does (rig/faceTest.js `faceFrame`,
  faceTest.json `frame`: the face's middle on his head, from his front), his figure as the view draws it (render/enemies.js's
  pool); ↩ Back from the face puts the camera where it was. A man too far to be drawn yet is framed whole (⌖ Focus) instead.
  In the Rig the face test does it for the man selected, as before. human.html keeps its ↗ In the editor.
- **💡 The test light** (the face test's block; faceTest.json `lamp`): a directional light of its own that exists only
  while it is on, round his face (**Around**: degrees from his front, + toward his left; **Height**: degrees up), dimmed
  (**Strength**) and warmed or cooled (**Colour (K)**, 1800 to 10000 K: `kelvinRgb`, a black body's colour), its handle (a
  light helper) drawn where it shines from, `lamp.dist` from his face's middle. The eyes count it (operator/eyeAim.js):
  the pupils answer, and the skin's light and the wet sheen with it. The stage's own lights: Light ×, as before.
  `&lamp=around,height,strength,kelvin` from a page.
- **💧 Wet hair, beard and skin** (sim/headWet.js; faceTest.json `wet`): his body weather's head regions (`wet.regions`:
  head and neck) wet to the slider's value (operator/bodyWeatherFig.js applyBodyWeather): the hair and beard darker,
  clumped and hanging with the wet highlight (operator/hairGroom.js and the hair cards read his head's mask; their gloss
  capped by their own rules, as WP-FUR and WP-BEARD did), the face's skin's wet sheen. It **dries** by the scenes' own
  model (sim/bodyWeather.js stepBodyWeather, in `wet.env`'s mild air: soaked to dry in about four minutes) at
  **Drying ×** real time (`wet.speed`: 10 at the start). human.html shows it (**Wet** and its *dries* box, `&wet=0.9`,
  `faceLab.wet(v)`). **An animal**: the Rig's ✂ Groom tab on a dog or an animal has its **Wet** fur drying too
  (`dryFur`: the same air's rate × `wet.creature.dry`; render/furGroom.js creatureWeather: darker, glossier, the gloss
  capped by fur.json `wet`), **🚿 Soaked**; the showcase `?mode=rig&groomDog=labrador&wet=0.9`.
- **The head's turn by the kind** (sim/neckTurn.js `kindLookMax`, `lookMaxOf(face, R, kind, species)`): how far the head
  and neck turn to what he looks at comes from the kind's rig file, its tuning's `look` group: a human's `look.yaw` 1.0,
  `look.up` 0.45, `look.down` 0.55 rad in public/examples/rigs/human.rig.json (neckTurn.json's `look.max` is read from
  there; no numbers in the code); the animals' in animals.rig.json (a dog's, a cat's, the hoofed beasts', a bird's, with a
  species' own over it in `look.species`: an owl's 2.36 rad, about 135° each way; a bird looking round at rest turns its
  head `look.glance` of it, render/animals.js). A fantasy creature's kind sets its own the same way. A person's own
  `face.turn` (FEAT-355) over his kind's. The look target is clamped to them (`lookSplit`).
- **A small turn, then he steps round** (the user: "there is a small turn he can make this way, but after that he has to
  move"): past the head's reach the chest and spine twist (`look.body`: `share` of the angle past `from`) no further than
  the kind's `look.twist` (a human's 0.3 rad); a target 60° off is the head and neck and a little chest. Past the head's,
  the twist's and the eyes' comfortable turn together (`lookReach`), for `look.step.hold` s, a standing agent steps round
  to face it (`stepRound`, ai/enemies.js for the guard AI's men: his heading turned at `look.step.rate` rad/s until within
  `settle`; the view plays the walk's steps on the spot while `e.stepTurn` is set, render/enemies.js); then the head and
  eyes settle within their limits. Walking, his path's heading wins. (A squad's men: their squad AI's heading.)
- **Age 0 to 150 years** (ageYears.json, sim/ageYears.js): every slider and read-out runs 0 to 150 years; the stored
  share stays on the adult line (0 at 18, 1 at 85, so every agent's file and every reader keep their meaning), below 0 for
  a child and up to 1.97 at 150 (ai/agents.js LOOKS.age's range, the body's skin age up to it). The face: a child's has no
  lines, no grey, no sag (as an 18-year-old's); past 85 the lines go on deepening (faceWrinkles.js `wrinkleAge` and the
  skin shader: face.json `wrinkles.age.over` a unit past 1, to `max` 1.5), the sagging on to its most (headShape.json
  `age`). **The body below 18**: unchanged, an adult's (the sculpt has no child's body: its factors stop at 0.75-0.8 of the
  average man's, and its proportions are an adult's); `childOf(a)` says how much a child for when it has one. An
  assistant's age of 1 or less is still read as the old share.
- **The jagged neck edge** (FEAT-355's 9d): looked for in node: the neck's foot's fit to the bare body (fitNeckToBody, the
  1 cm × 32 profile read by nearest bin) measured ring by ring round the neck on the sailor's and the bare body; reading
  the profile smoothly (`near`) changed the roughness by under 0.1 mm on average, and the largest steps are the mesh's
  own rows where the trapezius flares at the sides, not the fit. Not changed; left for the lead's shot (the Body tab and
  the Face tab side by side, the sculpt mode's bare body).

**Files:** `src/rig/faceTest.js` (`lamp`, `wet`, `dry`, `kelvinRgb`), `src/files/rules/faceTest.json` (`lamp`, `wet`),
`src/sim/headWet.js`, `src/rig/groomPanel.js` (`dry`), `src/rig/stage.js` (`?groomDog`), `human.html`, `src/editor/editor.js`
(`focusFace`, `faceBack`), `src/editor/focusFrame.js` (`peopleOf`), `src/sim/neckTurn.js` (`kindLook`, `kindLookMax`,
`lookReach`, `stepRound`), `src/files/rules/neckTurn.json` (`look.body`, `look.step`), `public/examples/rigs/human.rig.json` and
`animals.rig.json` (tuning `look.*`), `src/ai/enemies.js`, `src/render/enemies.js`, `src/render/animals.js`,
`src/files/rules/ageYears.json`, `src/sim/ageYears.js`, `src/ai/agents.js`, `src/sim/bodyDesign.js`, `src/sim/bodyLayers.js`,
`src/operator/faceWrinkles.js`, `src/operator/garment.js`, `src/files/rules/face.json` (`wrinkles.age`).
**Tests:** test/faceLab.test.js, test/headEdit.test.js.

### Make-up and marks (FEAT-350)

Layers on the face's skin, one table: `src/files/rules/makeup.json` (`src/sim/faceMakeup.js`, the shader's chunks
`src/operator/faceMakeup.js`). Each is a slider of the **😀 Face** tab's **💄 Make-up and marks** group (`FACE_FIELDS`
takes them in, `FACE_COLOURS` their colours, so `normalizeFace`, the looks and the assistant keep them), saved in
`looks.face`. No new material: the figure's one program reads one uniform array, `uMK` (the header's five vec4s, then a
slot a pimple or wart), shared by his body's material and his ICT head's; `rig.js applyFace` writes it
(`faceMakeup.js applyMakeup`).
- **Mascara** (`mascara`): the lashes darker and fuller. His ICT head's lash cards are made wider (× 1 + `widen`) and a
  little longer (`lengthen`) **at rest** (`ictHead.js ictRest`, the rest key's `lashKey`: built once per face, nothing per
  frame) and drawn near-black and a little glossier (garment.js, id 19 with aUV.y 1); the sculpted head's close lash cards'
  strands wider (`cardWiden`) and darker, its painted lashes a wider band (`painted`); MakeHuman's lashes (human.html
  `lashes=mh`) tinted darker with a lower alpha test (`mh`). `lidSmudge`: a soft dark line along the lids' rims.
- **Blush** (`blush`, `blushColor`): the make-up's colour on the cheeks' apples, apart from the emotional blush
  (FEAT-347's `uFE.x`, which reddens by the blood under the skin and comes and goes); **eyeshadow** (`eyeshadow`,
  `shadowColor`: the upper lid up to under the brow); **lipstick** (`lipstick`, `lipstickColor`, `lipGloss` matte ..
  glossy: over the lips' own mask). Colours at every rung (a few instructions, skipped at 0).
- **Freckles**: `freckles` an amount over his looks' own (`looks.freckles`, the larger drawn), `freckleDensity` and
  `freckleSize` (−1..1, 0 as they were), their pattern by his seed: over the nose and cheeks (skinSurf) and the
  shoulders, upper back, chest and arms (skinShader.js skinLife). Where they do not resolve, their mean tint.
- **Pimples** (`pimples` how many of the kind's `max`, `pimpleSize`): small raised bumps with a red halo, a shiny top
  and on some a whitehead; **warts** (`warts`, `wartSize`, `wartTint` skin-coloured .. brown): flat-topped mounds,
  bumpy and rough. Placed by seed in the kind's regions (forehead, chin, cheeks, nose; `face.markSeed`, else his looks'
  seed: **🎲 New places**), or **by hand** (`face.marks`: `[{ k: 'wart' | 'pimple', x, y, s }]`, head-local metres across
  and up, its size 0..1: the tab's *Place a mark by hand* and ✕ each), counted in the slider's number. Each is snapped
  to the front-most skin vertex of his head at rest (`snapSpots`) and drawn in the skin's colour, relief (`sh`) and
  roughness **at the close rung only** (the skin's fine detail, `cr`, on the ICT head): nothing at the near and far rungs.
- **Presets**: the **Witch** has warts (brownish), the **Ogre** big ones and a few pimples.
- **Agents** (sim/personLooks.js, `personLooks.json makeup`: `drawMakeup` from a stream of its own, so the rest of a
  seed's person is as it was): each make-up by its chance for his sex (most often women's mascara, lipstick, blush), its
  colour by weight; pimples more often young (`chance × (1 − fall × age)`), warts more often old (`chance + rise × age`);
  the freckles' density and size where he has freckles.
- **Left**: the far rung ([WP-NOSCULPTHEAD](#the-far-rung-wp-nosculpthead)) gets the colours but no bumps; a mark placed by hand is put
  by its place seen from the front (the front-most skin there), not clicked on the head.

**Files:** `src/files/rules/makeup.json`, `src/sim/faceMakeup.js`, `src/operator/faceMakeup.js`, `src/operator/garment.js`
(the named spots), `src/operator/skinShader.js` (the body's freckles), `src/operator/ictHead.js` (`ictRest`),
`src/operator/mhBrowsLashes.js`, `src/sim/faceSculpt.js`, `src/rig/facePanel.js`, `src/sim/personLooks.js`.
**Tests:** test/faceMakeup.test.js.

### Scars on the face (FEAT-368)

(Moles share these slots since WP-PERSON2, and a person's seed draws both: [every figure a person by
default](#every-figure-a-person-by-default-wp-person2).)

A face's own scars, kept in `looks.face.scars` (sim/faceScars.js `normalizeFaceScars`, kept by `normalizeFace` through
sim/faceMakeup.js `normalizeMakeup`), up to six, each:
- **placed**: `x`, `y` head-local metres (x his left, y up from the eyes' line); `z` where it was clicked (else the
  front-most skin there);
- **sized**: `len` its length, `w` its width (m);
- **oriented**: `rot` degrees in the face's plane (0 across toward his left, 90 up);
- **aged**: `age` 0 a fresh wound (red, raised, moist, a red halo round it) through healing pink to 1 an old scar (pale
  silver, a little sunken, smooth and shiny).

Drawn on the close ICT head as the skin's fine detail, the same rung and head as the pimples and warts: the figure's `uMK`
uniform has three slots a scar after the spots (`MK_SCAR`: its ends and middle snapped to his head at rest, its width and
age; sim/faceScars.js `snapScars`), and the skin shader's `mkScars` (operator/faceMakeup.js `MK_FN`, called from
`MK_SPOTS`) draws a line along them that narrows at its ends: its colour, roughness and relief (`sh`: raised fresh,
dented old: the normal follows). The **body's scars** (sim/bodyLayers.js `skin.scars`, the figure's bind space) whose both
ends lie on the head (the rules' `body` box) are taken into the head's frame and drawn the same way, as old scars
(`bodyScarsOnFace`). On the WebGPU path the same (WP-GPUMARKS: render/tslFace.js `faceSurface` reads the same slots and
rules, the moles too: [the head on WebGPU](../rendering/renderer-core.md#the-head-and-the-sky-on-webgpu)); the body's own scars
there (`uScA`) are not yet. Scars on the rest of the body (belly, chest, back, arms, thighs, knees, shins; FEAT-462):
[scars on the body](body.md#scars-on-the-body-feat-462); human.html's scars tab chooses Where: head (these) or body.

**Use:** the Rig's 😀 Face tab, 🎬 Face test, **Scars on the face**: **+ Add a scar** (down the left cheek), then each
scar's sliders (across, up, length, width, turn, age) and **✕ Remove** (rig/headJewelPanel.js `scarEditor`). human.html:
the **Scar** slider (a scar down every face's left cheek at that age; the far left none), or the query
`scars=x,y,len,rot,age[,w];…`. The assistant: `setAgentLooks { looks: { face: { scars: [{ x, y, len, rot, age }] } } }`
(listLooks `faceScars` gives the ranges).

**A scar by a click on the head** (WP-SCARBRUSH): the Face tab's 🖌 brush (the brush of [the head's
settings](#the-heads-settings-by-editor-and-agent-feat-355)) has a **〰 Scar** tool. Picked, it shows its own four sliders
(length, width, turn: 0 across, 90 up, and age), their starting values and steps in faceScars.json `brush`; each click
on his head lays one scar there (sim/faceMakeup.js `brushFace` → sim/faceScars.js `scarAdd`), its depth `z` kept so
it snaps to the skin where it was clicked (a cheek's side, under the jaw), up to six. The click finds his **ICT head** as
drawn (posed, its expression on it: rig/headBrush.js `headPointOf`, its place on the same triangle at rest); with no ICT
head shown, the **sculpted head**: the sculpt's own pick (a bind-space point) taken into the head's frame (operator/sculpt.js
`P.H`, sim/faceScars.js `headLocal`) and kept inside the head's box (`inHeadBox`; rig/headBrush.js `headPointAt`). The
marks are drawn on the realistic head only, so one laid on the sculpted head is saved and said to show close up. **⌫ Erase**
takes the hand-placed mark nearest first, else the scar whose line passes within `brush.erase` of the click
(`scarNear`). Each scar is saved in his looks at once, listed by the face test's Scars on the face, and drawn on WebGL and
WebGPU alike: nothing new in the shaders, the same `uMK` slots. human.html: `lab.scarAt(x, y, { len, w, rot, age })` lays
one at a screen point on the nearest figure's ICT head (for the bench).

**Files:** `src/files/rules/faceScars.json`, `src/sim/faceScars.js`, `src/operator/faceMakeup.js`, `src/sim/faceMakeup.js`
(`MK_SCAR`, `MK_N`, `brushFace`), `src/rig/headJewelPanel.js`, `src/rig/faceTest.js`, `src/rig/facePanel.js`,
`src/rig/headBrush.js`, `src/rig/sculptPanel.js`, `human.html`.
**Tests:** test/headJewellery.test.js, test/faceMakeup.test.js, test/scarBrush.test.js.

### The lips' lines and cracks, chapped in the cold (FEAT-373)

The lips have a texture of their own on the close rung (the skin's fine detail): their **upright lines**, and some of those
lines **fine cracks**, a piece of the lip each. The cracks **open as the lips stretch** and close as they relax: the stretch
is the face's pose itself, worked out in the shader from the uniforms that move the face (`uFA` the jaw and a wide mouth or a
pucker, `uFB` the corners' smile, `uFT` the funnel's pout; sim/lipCracks.js `lipStretch` the same sum), so a smile, a
shout or a pout opens them with no work a frame. **Chapped lips**: the more chapped, the more of the lines are cracks, open
wider and deeper (their raw red inside), the lips paler and rougher, dry flakes lifting off them; **moist** (licked, lip
balm) glossier and the flakes laid down.

How chapped comes from the weather a person is out in, over time (sim/lipCracks.js `lipWeatherStep`, stepped with his body
weather: sim/bodyWeather.js `st.lips`): out of doors the cold, the dry air and the wind drive it (`lipWant`: the cold makes
the dry air and the wind bite) towards that level over `build` s (about 40 minutes to most of it); indoors (or under a roof
out of the wind) it heals over `heal` s; out of doors in mild weather more slowly still. A lick (`tongueMotion('lick')`)
wets them, drying off in a minute or two (faster in the wind and the dry air, slower indoors) and in the cold wind leaves
them a little more chapped. The figure's make-up uniform `uMK` has a slot for them (`MK_LIP`, the header's last:
lines, chapped, moist; sim/faceMakeup.js), his face's settings laid over his exposure (operator/faceMakeup.js `applyLips`,
called with his make-up and whenever his body weather steps: operator/bodyWeatherFig.js).

Both renderers: the GLSL chunk `MK_LIP_TEX` in the skin (operator/faceMakeup.js, after the lipstick in garment.js skinSurf)
and its port in render/tslFace.js (`lipTexture`), reading the same rules. Its relief goes on the skin's normal as the pores'
do (on WebGPU from `surfaceNormalView()`, tslLook.js).

**The lips' outline on the ICT head** (WP-LIPS3): where the lips' colour, the lipstick, their lines, cracks and chapping
lie is traced from the ICT head's own lips, not the ellipse round the mouth (the sculpted head keeps the ellipse). Its mesh's
lips are concentric loops of 74 vertices round the mouth: loop 0 the skin's vertices on the mouth part, out to loop 14 (the
source's own lips block of vertex numbers), the philtrum and the chin from loop 15. operator/ictHead.js `ictLipLoops` counts
each skin vertex's loop by the mesh's edges and bakes how many loops past the lips' border it is into the head's `aG.y`
(`ictRest`; no new attribute: the WebGPU draw's vertex buffers as before). The border's loop is `upper` on the upper lip
(at labrale superius, the upper lip's most forward point, with its cupid's bow as the loops run) and `lower` on the lower
lip, blended across the mouth's line (src/files/rules/face.json `ictLips.outline`). The mask is `1 - smoothstep(-soft,
soft, aG.y)` (garment.js `ICT_LIP_GLSL`, render/tslFace.js `tsl_lipOutline`, `ictLipOf` in JS): soft over about 0.6 mm at
the vermilion border. Being each vertex's own, the face's shapes carry it as the mouth opens, smiles or pouts. The lines and
cracks read how far across a lip a point is from it too (`1 + aG.y / across`: 0 at the lips' meeting, 1 at the border), so
they reach the lower lip's border, where the ellipse stopped short of it. Test: test/lipOutline.test.js.

**Settings** (the Face tab's 👄 Mouth group; saved in `looks.face`): **Lip lines and cracks** (-1 smooth .. +1 twice the
rules'), **Chapped lips** (over the weather's), **Lip balm** (the weather's chapping kept off by its share, the lips
glossier), and **Chapped by the weather** (`lipAuto: false` leaves the weather off his lips). The 🎬 Face test's **👄 Lips**:
**🥶 An hour in the cold**, **🏠 An hour indoors**, **👅 Lick**. human.html: `lab.lips({ lines, chapped, balm, auto })`,
`lab.cold(hours, { T, RH, wind, indoor })`, `lab.lick()`; the query's `lipLines`, `chapped`, `balm`, `cold=<hours>` (with
`coldT`, `coldRH`, `coldWind`), `indoors=<hours>` after it, `lick=1`; the stretch by `expr=` or `jaw=`.

**Files:** `src/files/rules/lips.json`, `src/sim/lipCracks.js`, `src/operator/faceMakeup.js`, `src/sim/faceMakeup.js`
(`MK_LIP`), `src/render/tslFace.js`, `src/sim/bodyWeather.js`. **Tests:** test/mouth.test.js, test/webgpuHead.test.js.

### Teeth that differ: crooked, uneven, missing, braces (FEAT-376)

The ICT head's own 32 teeth each turned about its upright axis, shifted along the arch (away from the middle: a gap) or out
of it (or in), tipped (its tip out), longer or shorter (its crown, from the gum line), bigger or smaller, or **missing**
(folded into its root: no triangle drawn), on the head at rest (operator/ictHead.js `ictRest`: after its shape, before the
figure's space; the moving head's shapes move them as before, the jaw the lower row). A tooth's numbers (sim/teethVary.js
`toothMoves`) come from:
- his **teeth set**'s slot (people/body/teethSet.js: `turn`, `along`, `out` -1..1 new, with `tilt`, `len`, `size` and the
  state `missing` or `stump`, which until now only the painted strip and the sculpted head's close-up read). New sets:
  `anatomy/teeth/crowded` (front teeth turned and overlapping, the upper left canine high and out) and
  `anatomy/teeth/missing-front` (the upper right central incisor gone, its neighbour drifted into the gap); the
  gap-toothed set's two front teeth now apart;
- his face's **Crooked teeth** and **Uneven teeth** sliders: each tooth's own randoms by his seed (incisors most, molars
  least: the rules' class weights);
- **his own** per tooth (`looks.face.teethEach: { <slot 0..31>: { turn, along, out, tilt, len } }`, each -1..1);
- his face's missing teeth (`missing`, the strip's 20 front teeth, over the set's there), and (WP-HUMANTEETH) the 12
  molars behind them (`missingBack`, by the set's slot: 0..2, 13..18, 29..31), so **every one of the 32 can be missing**
  through his face; either list, when given, stands in place of the set's there (`[]`: every one there).

What 1 means (degrees, millimetres) is in `src/files/rules/teethVary.json` `slot`. A head with all its teeth as they grow
shares the plain rest head; the moves are in its key (and the face's: `ictFaceKey`), so a set read later builds it again.
**The sculpted head's close-up teeth** (WP-TEETH3, round 241; operator/faceTeeth.js) turned, shifted along the arch and out
of it, tipped and longer or shorter the same way: the set's slots' `turn`, `along`, `out` (× the rules' `slot`) and his
face's own (`teethUniforms`'s `over.moves`: sim/teethVary.js `toothMoves(face, ctx, null)`, his seed's crooked and uneven
teeth and `teethEach`; operator/rig.js `applyFace` passes them). Along moves the tooth's middle on the arch (`cx`), tilt and
len its frame and crown; turn and out ride in the slot's first uniform number over its state and class (state + 8 × class +
64 × (turn's byte + 256 × out's byte), each a signed byte of ± `sculpt.turnMax` rad and `sculpt.outMax` m: 0 as before, so
a plain set's uniforms are exactly what they were). The vertex shader reads them back (`teethP`: the tooth's base moved out
of the arch, its frame turned about the upright axis); no uniform added. The baked parts are rebaked (only their code key
changes).

**The painted strip's missing teeth** (WP-TEETH3): the ICT head's teeth are painted on the strip's ten slots a row, and its
three molars each side used to share the end slot (0, 9) with the second premolar, so one missing premolar darkened four
teeth. Now each molar lies a band past the ten (ictHead.js `ictAttributes`): it takes the end slot's shade but not its
missing or gold (garment.js: `ow`), so a missing tooth darkens only itself. The WebGPU path reads the strip the same way
(WP-TEETH4: render/tslFace.js `teethStripMarks`, its `own` the GLSL's `ow`; no uniform added): each of the 32 teeth on
WebGL's slot, the molars on none (test/teeth4.test.js).

**Every tooth missing** (WP-HUMANTEETH, round 316): the face's `missing` covered only the strip's 20 front teeth; a molar
went only with a teeth set. The painted strip's masks are one float each (`uFX` 7.x missing, 12.w gold: exact up to 24 bits)
and it paints only the ten teeth a row (its molars a band past them that keep the end slot's shade, above), so the strip
keeps its 20. The molars go by the ICT head's per-tooth folding instead: `looks.face.missingBack` (sim/faceSculpt.js
`BACK_SLOTS`, `backMissing`, `missingSlots`, `withToothMissing`) is read by sim/teethVary.js `toothMoves` (their `gone`),
so `applyToothMoves` folds the tooth into its root on the head at rest (the rest head's key has it); the sculpted head's
close-up teeth fold it too (operator/faceTeeth.js `teethUniforms`'s `over.missingBack`, operator/rig.js `applyFace`), and
MakeHuman's teeth (`mhTeeth`) by the same moves. Per the level of detail, that is the close rung only, where the molars can
be seen; further out the strip shows the front 20 as before. No GLSL or WebGPU change: both paths' strips are as they were
(test/teeth4.test.js), so a missing premolar or molar leaves its neighbours' colour. The teeth presets clear `missingBack`
with `missing`; a new teeth set clears both.

**The 🦷 Teeth group, one builder** (WP-HUMANTEETH): src/rig/teethGroup.js `teethControls(env)` builds the whole group: the
teeth set and tongue set, the sliders (shade, size, gaps, crooked, uneven), the missing teeth as two rows of 16 from his
right (▮ a front tooth, ▪ a molar, · missing; the set's shown until one is toggled), the presets, braces and the tooth picked
(from the list or a click on it in his open mouth) turned, shifted, tipped, longer or shorter, missing or put back. The Rig's
😀 Face tab (rig/facePanel.js) and human.html's 🦷 teeth tab ([below](#the-human-labs-teeth-tab-wp-humanteeth)) both call it.

**Dental braces** (`looks.face.braces`: a style of the rules' `braces.styles`: steel, gold, clear ceramic brackets on a
steel wire): a bracket on the front of each present tooth from the first molars to the first molars (sim/teethVary.js
`braceAnchors`: the tooth's front vertex nearest the bracket's height, its face's way turned with the tooth) and a wire
through the brackets a row: one mesh in his head's frame (operator/teethBraces.js), its brackets and wire in the material
library's kinds (no hand-made material), each vertex following its tooth's vertex as the face moves (as the head jewellery
follows the skin); drawn only on his own moving ICT head (the close rung) where his rung shows jewellery.

**The close-up teeth on WebGPU** (WP-GPUTEETH2, round 323; the user's questions 600 and 604): on WebGL the painted strip and
the close-up teeth (operator/faceTeeth.js: a mesh a tooth and the gums, id 22 with aUV.x > 1.5) cross-fade by a screen
dither as `uTE[33].w` goes 0 .. 1 over `TC.FADE` s (operator/rig.js `updateFace`, the same uniform on both paths): a
strip pixel is cut where w > 0 and w > the dither, a close-up one where w ≤ it. The WebGPU path did neither: the figure's
vertex shader is not ported, so the close-up parts stayed as baked (folded, no area) and the strip stayed whole, a pop
where WebGL fades. Now render/tslTeeth.js ports the three pieces on the figure's material (render/tslMaterials.js
`figureSurface`, the vertex hook `withMouthLight`'s): `teethFadeNode` (the cut, from the drawn material's `uTE[33]`:
one vec4 in the object group, no buffer), `teethPlaceNode` (faceTeeth.js `teethP` and `teethN` before skinning, on a
sculpted head's close-up parts where w > 0: `uTE` and `uTP` one uniform array) and `teethCloseSurface` (the enamel and
gums, `TEETH_FRAG_SURF` but its light under the surface). The dither is WebGL's (WebGPU's pixel rows count from the top:
the same pattern, mirrored). A close-up part's pixel where the teeth do not show (w 0: every far rung, and the ICT head,
whose own `uTE` is all 0) is cut, so no region-22 part is ever drawn unplaced on WebGPU. The sculpted head's other face
moves (its jaw, the teeth's size slider) are not on this path (gpuPath.json `notPorted`): its close-up teeth sit at rest
with the rest of that head. No vertex output added (the figure stays within 14). The large pale shape at the right of the
open mouth in the lead's WebGPU shot (`&mouthDbg=id`: region 22) was not found in the ICT head's geometry (its 32 teeth all
in place, no teeth triangle shared with another part, the same on both paths); the cut above removes any unplaced
close-up part, and the test plan's `&mouthDbg=id` shot says whether it is gone.
Its surface is chosen by `select(close-up tooth, the teeth's, the body's)`; a select of a long value is an if/else in WGSL,
which put the body's own look (the hand's fine fade `tsl_handFine`, the smoothstep of `fwidth` fades, the veins' `tsl_bsVn`)
inside the else branch, once per select: derivatives in non-uniform control flow, which WebGPU's uniformity rule forbids
(test/wgpu3e.test.js). WP-GPUDERIV works the body's colour, roughness, metalness, emission and height out first, at the
fragment's top (`figureSurface`'s `pre`: properties `tsl_tb0..4`), and the selects read those: the derivatives in uniform
control flow, each once (the body's WGSL fragment 362 519 -> 293 794 characters), the look unchanged on both paths.

**Set by:** the Face tab's 🦷 Teeth group: **Presets** (Straight, Crowded, Gap-toothed, Missing front tooth, Braces),
**Braces** (a style or none), the sliders, and **A tooth of his own**: a tooth picked (upper or lower, his right first) and
its turn, along, out, tipped, shorter .. longer, **· Missing** or **▮ Put it back** (the front 20; a molar's missing is its
set's), **↺ This tooth**. WP-TEETH3: any of the 32 picked from the list or **by a click on it in his open mouth** (the Rig's
😀 Face tab with no brush or drag armed; rig/headBrush.js `toothPickOf`: a ray onto his ICT head as drawn, the hit triangle's
tooth, sim/teethVary.js `toothOfTriangle`; facePanel.js `pickTooth`). The assistant: `listLooks` names the braces' styles
and a tooth's own moves and the teeth presets (`face.braces`, `face.teethVary`). A crowd's people by
chance and age (personLooks.json `teeth`: crooked and uneven teeth worse as they age, braces for the young, missing teeth more
often older; sim/teethVary.js `drawTeeth`). human.html: `lab.teethLook({ preset, braces, crooked, uneven, each })`; the
query's `teethPreset` (straight, crowded, gapToothed, missingFront, braces), `braces` (steel, gold, clear), `crooked`,
`uneven`, `tooth=<slot>:<turn>,<along>,<out>,<tilt>,<len>;…`, `missing=<strip 0..19>,…`; a click on a tooth picks it
(`faceLab.pickTooth(x, y)`, the corner says which).

**Files:** `src/files/rules/teethVary.json`, `src/sim/teethVary.js`, `src/operator/teethBraces.js`,
`src/operator/ictHead.js`, `src/people/body/teethSet.js`, `src/rig/facePanel.js`, `src/sim/personLooks.js`, `human.html`,
`src/operator/faceTeeth.js`, `src/operator/garment.js`, `src/rig/headBrush.js`, `src/rig/sculptPanel.js`,
`src/editor/assistantStudio.js`, `src/render/tslTeeth.js`.
**Tests:** test/mouth.test.js, test/teethSet.test.js, test/teeth3.test.js, test/gpuTeeth2.test.js.

### Emotions edited: new emotions, the face's points dragged (FEAT-375)

The user: "emotions, allow adding new emotions and move the different face locations" and "… emotions via view as
overlay so these can be tweaked". There is one table of emotions: faceLife.json's `emotions` (each a `pose` of the
face's channels, its `life` and its ICT `shapes`). New and tweaked ones are merged into it at load from
**`src/files/rules/faceEmotions.json`** (its `emotions`, in the same format, with an optional `voice`: the speech
emotion the face test speaks it with, faceTest.json `speech.voices`). The ones this browser keeps (localStorage, the
file's `kept` key) are merged after them, until they are exported into the file. A new name is a new emotion. A
built-in name is that emotion tweaked: the pose given is used whole, and its life and shapes are kept unless given.
**↺ Revert** puts it back as faceLife.json has it. Every reader takes them by name, as it takes the built-in ones:

- a person's or a crowd's expression (`e.expression`, faceAnim.js `expressionOf`, `setFaceState(name)`);
- the face's shapes (operator/faceShapes.js);
- the face test's and human.html's buttons (`FACE_TEST_EXPRESSIONS`, kept live);
- the portrait;
- the assistant.

The logic is in **sim/faceEmotions.js** (pure). operator/faceAnim.js listens (`onEmotionChange`) and keeps
`EXPRESSIONS` and `FACE_LIFE` in step. A pose changes in place, so a face that shows the emotion follows each edit at
once. If an emotion is taken away while a face shows it, that face eases to calm.

**The handles** (the file's `handles`): the face's control points, head-local metres in the ICT head's frame. They are
the inner and outer brow, the upper lid, the cheek, the mouth's corner (one of each on both sides; on those, x means
out from the middle), the upper lip, the chin and the jaw's side. For each one the file says what a drag along x and y
moves, as `[name, units per metre]`:

- **Pose** (yellow handles) moves a channel of the emotion being edited: a brow up (`browIn`, `browOut`), the lid down
  (`lid`), the cheek up (`squint`), a corner up (`corner`) and out (`wide`), the upper lip (`lipUp`), the chin down
  (`jaw`).
- **Move points** (blue handles) moves that part of the face at rest instead, through the face's own sliders
  (sim/faceSculpt.js): `browHeight`, `browGap`, `eyeHeight`, `eyeSpacing`, `cheekbones`, `corners`, `mouthWidth`,
  `upperLip`, `chin` and jaw width. These are kept in the face's `looks.face`: with the agent in the Rig, with the figures
  in human.html.

By default, dragging a handle on either side moves both sides: the channel has no side. This holds for every emotion,
including one that already has sides (WP-FACEEDIT). Only with the switch **One side only** on does a handle move its own
side (see [one side alone](#one-side-alone-sided-channels-wp-emote2) below). Each handle is drawn where its part has moved
to. A drag on the screen is turned into the head's frame at the handle
(`screenToHead`, from what 1 cm along the head's x and y covers on the screen), so the face can be dragged from any
angle.

**The overlay** (ui/faceOverlay.js) draws points, and lines through points, over a 3D view as SVG every frame,
and hands back a drag in pixels. It knows nothing of faces, so a hair guide's polyline can use it too. It writes to the page only what
changed since the last frame (a handle's place, size, colour or label; the SVG's place and size), so a still face costs
no DOM work, and an update asked for inside an update is ignored (WP-FIX9).

**The editor** (rig/emotionEditor.js) is in two places: human.html's **✎ Emotions** (`&emote=1&emotion=<name>&emoteMode=rest`,
`faceLab.emotions`) and the Rig's 😀 Face tab, in the 🎬 Face test under its Expressions (with the stage's canvas). It
has:

- a list to pick the emotion to edit (it is shown on the face);
- **＋ New** by name, made from the one shown (its pose, life, shapes and voice) and shown at once;
- **✥ Handles**, **Pose** and **Move points**;
- a slider for each channel, for the fine numbers;
- **↺ Revert**;
- **💾 Save to the project** (WP-FACEEDIT), which writes the emotions made and tweaked into
  `src/files/rules/faceEmotions.json` through the dev server. The game ships with that file, so every person, crowd and
  assistant then has the emotions by name;
- **⇩ Export**, an extra, which hands over faceEmotions.json as a download.

**The assistant** (editor/assistantEmotions.js, the `emotions` group): `listEmotions` lists every emotion with its pose
and the channels' ranges (one emotion by name in full). `defineEmotion` makes a new emotion from another one with
channels set, or tweaks a built-in one (`remove`: the new one goes, or the built-in one comes back). Both work
immediately and keep their changes in this browser; `save: true` also writes them into the project's file, as the
editor's 💾 Save to the project does. `defineEmotion` edits both sides unless the call says `side: 'left'` or
`'right'` (his left or right): then each channel given that has sides is set on that side only (`<channel>L` or
`R`), and the jaw, funnel and gaze, which have none, on both (the answer's `bothSides`). A side's own channel
(`cornerL`, …) is taken only with its side named (WP-FACEEDIT).

#### One side alone: sided channels (WP-EMOTE2)

A pose's channels can have a side of their own: `<channel>L` (his left) and `<channel>R` (his right) are added on
that side only, over the channel both sides have. A smirk is `cornerL`; one raised brow is `browInL` and `browOutL`.
The channels that have sides are those whose ICT shapes come in pairs: `browIn`, `browOut`, `corner`, `wide`,
`lipUp`, `squint`, `press` and `lid` (faceEmotions.json `sided`; a side's range -2..2, the sum then clamped
by each shape). The jaw, the funnel and the gaze have no sides.

- **On the ICT head only.** operator/faceShapes.js `sidedOf` adds each emotion's sides by its share of the face (`ew`,
  eased as the expression is and scaled by its amount) into the paired pose rows (`browInnerUp_L`, `mouthSmile_R`, …).
  The lid's side fades under a blink. A captured face keeps its own sides. The face's shader uniforms (the forehead's
  lines, the sculpted head) stay symmetric.
- **Nothing changes for an emotion without sides**: the pose rows are computed as before.
  test/emotionSided.test.js compares every built-in emotion's face arrays and its 55 ICT weights with
  test/fixtures/emotionWeightsGolden.json, made before the change.
- **Shipped**: `smirk` (his left corner up, its cheek raised) and `skeptical` (his left brow up, the right one down,
  that eye narrowed), in faceEmotions.json's `emotions` (human.html `&expr=smirk`, `&expr=skeptical`).
- **In the editor**, the switch **One side only** (off by default) makes a dragged handle move its side's own channel.
  The sides' sliders show with it on, or when the emotion has sides. Picking another emotion or ↺ Revert leave the
  switch as the user set it (WP-FACEEDIT; human.html `&oneSide=1`, or `&emoteMirror=0` as before).

#### An emotion's life and shapes edited (WP-EMOTE2)

The editor edits all of the emotion picked, not only its pose. Each change is saved as that emotion: a built-in one
becomes a tweak, kept in this browser and saved with 💾 Save to the project. **↺ Revert** puts back the built-in one whole.

- **Life**: sliders for `flare`, `flush`, `tears`, `red` and `blush`, in the ranges in faceEmotions.json `life`.
  operator/faceAnim.js `FACE_LIFE` follows each change.
- **Ease**: how fast a face goes to the emotion (1/s, the share of the way covered each second). It is an emotion's
  own `ease`, else `life.ease.of` for its name (pain, fear, shout and surprise: 11, as was in code), else
  `life.ease.default` (5). `faceAnim.js` reads it through `easeOf`.
- **Shapes**: a slider for each of its own ICT shapes. **＋ Shape** adds one from faceEmotions.json `shapeNames`: a
  pair's name moves both sides, `_L` or `_R` moves one. A shape set to 0 is taken away.

#### Saved one way on both pages (WP-FACEEDIT)

The user's answers 384 and 387 ("make uniform", 2026-12-30): strand edits and emotions are saved as the editor's other
saves are, on human.html and in the Rig alike. A download is only an extra.

- **A person's own edits go into the agent.** In the Rig, his groom (with its strand edits) and his face (the points
  Move points moved, `looks.face`) are kept in the agent edited, in the Rig's library in this browser (the Agent tab's
  autosave). human.html does the same through ai/agentLooksSave.js. In 🧵 Strands, pick a person of the library or name a
  new one (made from the blank person), then **💾 Save to agent**. From then on every strand edit and every point moved
  is kept in him at once. **📂 From agent** puts a person's groom and face on the figure and binds him;
  `human.html?agent=<name>` does this at start. An edit made on either page is read back on the other. ⇩ Export and
  📂 Import of `groom.json` remain as extras.
- **What is made for the whole project goes into its file.** Emotions are shared by every person, so the editor's 💾 Save
  to the project writes them into `src/files/rules/faceEmotions.json`. It uses files/rulesToProject.js and the dev
  server's `POST /__dev/rules` (scripts/devRules.mjs), as 📦 Objects (`/__dev/objects`) and the Rig's animations
  (`/__dev/clips`) are saved. The server replaces only the `emotions` key and leaves the rest of the file (ranges,
  handles) as it is on disk. It writes the file in its own layout (`formatRules`), CRLF, and only from this machine.
  It runs on `npm run dev`, or `npm run serve -- --dev-save`. Until saved, the emotions are kept in this browser as
  before; without a dev server the editor says so. The assistant's `defineEmotion` with `save: true` writes the
  same way. WP-WOUNDSAVE made it every rules file's way: the wounds' numbers (hitMarks.json: the Rig's ▸ Wounds, the
  assistant's `tuneHitMarks` save) and the factions (factions.json: the Story's Factions pane) are saved the same way;
  a file's keys can go in one post (`{ file, parts }`), and a file can keep its own layout (devRules.mjs `LAYOUT`:
  hitMarks.json's lines kept, factions.json as JSON with one space). WP-SAVEUNIFORM made it every block's one way
  ([one way to save everywhere](../editor/projects-and-files.md#saving-to-the-project-one-way-everywhere-wp-saveuniform)):
  the same 💾 Save to the project and ⇩ Export (ui/projectSave.js), nothing downloaded by itself.
- **One side only on request** (the user's answer 389): see the editor's switch and the assistant's `side` above.

test/faceEdit.test.js.

### Emotions keyed over time (WP-EMOKEYS)

The user's answer 558 (2026-12-30): "when creating a movie or via the game we can key the emotions not?" Before, a face
showed only the expression its owner's state gave (faceAnim.js `expressionOf`: dead, hurt, shouting, afraid, firing …),
or one set by hand in the face test. Now an emotion can be keyed for a while.

- **A feel** (sim/emotionKeys.js, pure): an emotion of the table by name (anger, smirk, one of your own), its `amount`
  (0 to 1.5, 1 as written), `for` (s), `side` and its eases. It wins over the state's face while it lasts. It eases in
  over `easeIn` s, holds, and eases out over `easeOut` s back to the state's face. The numbers are in
  `src/files/rules/emotionKeys.json`: `easeIn` 0.4, `easeOut` 0.6, `hold` 2 (when no `for` is given), the amount's
  default and range, and `follow` (how fast the pose follows the keyed weight). A dead or sleeping face stays as it is.
- **side**: `left` or `right` shows an emotion that has a side of its own (smirk, skeptical: their `<k>L`, `<k>R`
  channels and `_L`, `_R` shapes) on that side. Written on the other side, it is mirrored (FaceAnim's `ewFlip`, read by
  operator/faceShapes.js `sidedOf`). An emotion without sides ignores it.
- **Where it comes from:**
  - a film's script: `{ act: 'feel', who, emotion, amount, for, side }` ([films](../editor/films.md));
  - a Rig clip's emotion keys: `clip.emotions: [{ u, emotion, amount, for, side }]` ([animation
    editor](../editor/animation-editor.md)), set by hand on the clip timeline's emotion lane (WP-EMOLANE:
    [the emotion lane](../editor/animation-editor.md#the-emotion-lane-wp-emolane)), by the assistant or in the file;
  - a game rule's or script's world action: `{ agent: 'Bob', feel: 'anger', for: 3 }` ([game logic](../editor/game-logic.md));
  - by hand: `OperatorFigure.feel(name, amount, { for, side })`, on the face's own clock.
- **On the face** (operator/faceAnim.js): a man's `e.feel` (timed on his world's clock) comes through `faceStateOf`'s
  `feel` into `setState`. A clip's keys come through `setFeel` each frame. `feel()` is the by-hand way. The pose
  is the state's expression at (1 − w) and the keyed one at w. So are the shares of the face (`ew`: the ICT shapes) and
  the life (flare, flush, tears, red, blush).
- **Level of detail:** the keyed emotion shows where the expression does: the face's level 2, close up. Further out the
  face is still, as before. render/enemies.js reads `faceStateOf` only for a face above level 0. The Rig samples a
  clip's keys only at level 2. A far face costs nothing new.

test/emotionKeys.test.js; the lane: test/emotionLane.test.js.

### The human lab's heads: generic, male, female, dog (WP-HUMANPAGE)

The user, 2026-12-30: "Rename faces.html to human.html and allow choosing a male or female head, besides dogs head and
current one size fits all head so we can see and test it." The lab is **human.html** (FEAT-354); **faces.html** is a
tiny page that forwards there with the same query and hash (`location.replace`), so old links, bookmarks and notes keep
working. The **Head** select first in its top bar (and `&head=`; `faceLab.humanHead(id)` live, → a Promise) picks:

| Choice | What it sets |
|---|---|
| 🙂 One size fits all (`generic`, the default) | today's head: the ICT head on the bench's man, no body of his own (`&head=ict` means it too) |
| 👨 Male (`male`) | the man's body (sim/bodyDesign.js `sexBody('male')`), the head preset `anatomy/heads/male` (`looks.face.head`), `looks.sex` man, short hair |
| 👩 Female (`female`) | the woman's body (`sexBody('female')`: its preset a woman's, so the ICT head's woman's deltas), the head preset `anatomy/heads/female`, `looks.sex` woman, a bob unless `&hair` |
| 🐕 Dog (`dog`) | the dog's head (its library object, `anatomy/animal-heads/dog`, below) in place of the figures, its skin as cloth (`&clothHead=dog` means it too) |
| (`sculpted`, an old link's) | the one size fits all head (an alias since WP-NOSCULPTHEAD: the old sculpted head removed) |

The choices and their numbers are rules (src/files/rules/humanHeads.json; src/ui/humanHeads.js `humanHeadOf(qs)`,
`headLooks`). Each is laid over the figure's own body and looks as they were made (`fig.headBase`), so switching back
to the one size fits all head gives him back as he was; the query's own `&body`, `&fatness`, `&muscle`, `&dress` go over
the choice, and with people (`&person=1` or `n` > 1) the choice's sex draws them (unless `&sex`), their own hair kept. The
head preset is read before the figures are made, the dog's object before the first frame, so a bench shot has them.
↗ In the editor passes `head` on only where the Rig reads it (a preset's name, `ict`; an old `sculpted` gives the ICT head).
**Tests:** test/humanPage.test.js.

**Wind and the arms** (WP-HUMANPOSE, round 315): `&wind=<m/s>[,<heading>[,<gust>]]` blows his hair on its chains
([the swing's wind](#hair-that-swings-and-blows-in-the-wind-wp-hairswing)); `&arm=raise|raiseL|raiseR|down` holds his
arms in a pose within the joints' ranges, for the wet skin's rivulets ([body: the rivulets](body.md#wet-skin)).
Both are in the controls tab (the Wind slider, the arm buttons) and on `faceLab` (`wind`, `arm`); human.html's usage
text says them as it says `&neck=yaw,pitch,roll`.

The lab's right pane has tabs by **Focus on** ([below](#the-human-labs-labels-feet-and-body-panes-wp-humanlabux)): on the
head **emotions**, **👁 eyes**, **🧔 beard & moustache**, **jewelry**, **scars**, **🦷 teeth** (below), **🩹 bandages**,
**controls** and **actions**; on the hands, body or feet that focus's own tab and **controls**.

### The human lab's teeth tab (WP-HUMANTEETH)

The user, 2026-12-30: "Extend the human.html to have a teeth group where you can arrange and define teeth". The **🦷 teeth**
tab of human.html's right pane is the Rig's 😀 Face tab's 🦷 Teeth group, built by the same function (src/rig/teethGroup.js
`teethControls`, [above](#teeth-that-differ-crooked-uneven-missing-braces-feat-376)), with a **😮 Open his mouth** button (his
jaw held at 0.8; `faceLab.teethTab.open(jaw | null)`). What it sets (the group's keys, `TEETH_FACE_KEYS`: the teeth and
tongue sets, `missing`, `missingBack`, `teethEach`, `braces` and the teeth's sliders) is given to every figure on the
page at once, his other looks kept (`withTeethOf`), and, as the strand and emotion edits are (WP-FACEEDIT), kept when let go
in the person of the Rig's library the page is bound to (`&agent=<name>`, or 🧵 Strands' 💾 Save to agent:
`lab.strands.touch()`). A click on a tooth in his open mouth (the Rig's pick on the ICT head's teeth, WP-TEETH3:
rig/headBrush.js `toothPickOf`) opens the tab on that tooth (`faceLab.teethTab.pick(slot)`, `faceLab.teethTab.tooth`).
**Tests:** test/humanTeeth.test.js (the shared builder in both places, a molar folded on the ICT head, the page's wiring).

### The human lab's labels, feet and body panes (WP-HUMANLABUX)

The user's check, 2026-12-30: "give the selection box for focus area a label: 'focus on'; the selectionbox with wounded,...
in it doesn't do a thing and is unclear what it is for. The vocal is also unclear. Feet pane should allow us to switch
between different footwear, or barefooted. Body pane similar", and "teeth: fix the UI, align properly". Numbers and lists
in src/files/rules/humanLabUx.json; src/ui/humanLabUx.js.

- **Labels.** Every select of the top bar and the focus select has a visible label with its hint as its tooltip
  (`labelled(key, controls, { hint })`): **Focus on:** (head, hands, body, feet: what the camera frames and the right
  pane edits), **Head:** (WP-HUMANPAGE's head choice, "one size fits all" its first), **Vocal sound:** and **His face
  answers:** (each with a one-line hint shown under it).
- **Vocal sound** (WP-FACELIFE's `faceLab.vocal`): a sound in his voice synthesised (audio/voice.js `renderVocal`:
  shout, scream, pain, grunt, cough, pant, laugh, cry, whistle), played through WebAudio and tapped, his mouth moving by
  its loudness and bands. It always played; it was unclear because the menu read "🔊 Vocal…" and emptied itself after a
  pick. Now the sound picked stays shown and **▶** plays it again.
- **His face answers** (the box with "wounded"; WP-FACELIFE's `faceLab.answer`): the look his face takes toward whom he
  faces, as in the game (operator/faceAnswer.js `answerOf` on a made-up meeting: an enemy with his courage high or low,
  a friend, a friend down, his own wound, a beast). Nothing was unhooked: the menu read "🧑‍🤝‍🧑 Faces… (none)" with no
  word of what it did, nothing told what it gave, and the game's amounts are small on the bench (a friend's smile 0.3).
  Now each case is in words, the expression it gives is shown by it (`→ pain`, `→ calm`), an answer is shown at least
  at `answer.minShown` (0.8; `answerAmount`), and the choice is kept in the address (`&answer=`).
- **Feet pane** (Focus on: feet): his footwear, the kit's (public/library/tables/kit.json `footwear`, ai/agentKit.js
  `FOOTWEAR`, worn by operator/kitGear.js `wearKitGear` as the Rig's Gear & loadout 🥾 Footwear wears it): his
  outfit's own shoes, bare feet, sandals, climbing shoes, riding boots (`feet.menu`; combat boots are the soldier's own,
  nothing to put on). All but his outfit's own take the outfit's shoes off (`feet.shoesOff`: its cloth garments of slot
  `feet` left out by people/kit/outfits.js `outfitDress` when the outfit is `barefoot`, and the shoes and stockings
  painted far off, operator/garment.js `garmentOf`). `&feet=<id>`, `faceLab.feet(id)`.
- **Body pane** (Focus on: body): his clothes, the page's default (the villager of the 1780s, `body.default`), any of
  the library's outfits (kit/outfits, `dressFor` by his seed; the soldier's left out: setOutfit's "as he was"), or
  **Bare** (the blank person's bare body: `setOutfit({ id: 'bare' })`, no garments, his looks' own clothes kept aside to
  put back). The anatomy group under it. `&outfit=<id>`, `&bare=1`, `faceLab.outfit(id | 'bare')`.
- **The 🦷 teeth tab lined up**: the shared rows (ui/dom.js `slider`: `label.sl`, its label, range and read-out; a
  select's `label.sl.ag`) in one grid in human.html's right pane (92 px labels, the range, a 40 px read-out), as the
  Rig's (rig/stage.js `.rigst label.sl`); a tooth's own rows with short labels (Turned, Along arch, Out / in, Tipped,
  Length), their meaning in the tooltip; the scars tab built from the same row.
- **The pane's groups** (the user's second check: "controls stays for all focus selections in the pane"): the tabs by
  Focus on (rules `pane`, `paneTabs(focus)`): the head's nine; any other focus its own tab (✋ hands: the rings and the
  nails; 🧍 body: the clothes and the anatomy; 🦶 feet: the footwear) and **controls**, which stays on every focus.
  **🧔 beard & moustache** a tab of its own, the head's only (from controls). **👁 eyes**: the retina's colour and the
  eyebrows (from controls), the glasses (from jewelry: the kit's face gear) and the brow piercing (from jewelry).
  **emotions** in two parts: **Facial expressions** (the expressions, the speech) and **Body expressions** (Raise both,
  Raise left, Raise right, Arms down, the slings and ↺ Clip's arms, from controls; `faceLab.arm`, `&arm=`).
  **jewelry** keeps the ear, nose, lip, neck, wrist and arm pieces: the rings are set on the hands (one place,
  `looks.jewellery` finger), the braces on the 🦷 teeth tab (`face.braces`, as `&braces=` and `faceLab.teethLook`
  have them). Nothing a setting writes changed: old addresses and saved people load as before, into the new places.
- **The dog** (the user: "the dog only shows when dog and beast are both selected; pressing strands at the dog we still get
  those of the human"): the **Head:** select is the one creature control (the skin-as-cloth lab's own human/dog select is
  not shown). The dog's library object is read the first time it is chosen; till then the man stayed on the stage with
  nothing said, so it looked as if a second choice (the answer's "beast") brought it. Now the select says **⏳ loading…**
  till the dog is shown (**⚠ not read** if it fails) and `&head=` is kept in the address. While the dog is shown the
  actions tab's **✂ strands (the dog's coat)** and `&strands=1` open the dog's groom tab (rig/groomPanel.js `groomTab`,
  kind dog: the people's brushes on its coat's zones, ui/headClothLab.js; `faceLab.openStrands()`) and his hair's strand
  panel is hidden.
- **The pane follows the creature** (the user: "we also had emotions for animals, and the pane isn't updated so we can't
  see them, nor can we change the hair colour, retina"): with 🐕 Dog the game's whole dog stands in the man's place
  (src/ui/humanLabCreature.js `labCreature`: render/dogs.js `buildDog` of the rules' breed, framed by its head), its
  moods drawn as the game draws them (`poseDogMood`: the ears pricked, flat or drooping, the eyes, the lips off the teeth,
  the tail, the hackles; sim/animalLife.js's mood fields). **emotions** lists the dog's **Facial expressions** (calm,
  alert, joy, fear, anger, sleepy) and **Body expressions** (still, wag, tail high, tail tucked, hackles up, cower)
  (rules `creature.face`, `creature.body`); **👁 eyes** sets its eye colour; **controls**' Hair colour sets its coat
  (`coatOf`: its back, belly and mask from one colour). The head as cloth (its skin pulled and shaken, its coat
  groomed) shows instead of the whole dog while the **actions** tab or its groom is open (`faceLab.headCloth.hideHead`).
  The man's own tabs (beard & moustache, jewelry, scars, teeth, bandages) are hidden while the dog is shown
  (`pane.dogHide`); back to a human head, every tab and the man come back. `faceLab.creature` { show, face, body, coat,
  eyes, state }.
  **One colour for both** (WP-ANIMALTOOLS, FEAT-466, the triage's 807): the coat and eye colours are kept in one place
  (`faceLab.dogLooks`, ui/humanLabCreature.js `dogLooks`: { get, set({ coat, eyes }), on(fn) }), which the whole dog and the
  close-up head both follow: the head's coat and eyes (render/dogHead.js `tintDogHead`: its coat's vertices by 1 − their
  bare, its eyes' those nearest the sculpt's eye colour, each the colour × its own shade against the built one, under its
  groom) take the colour set while the whole dog is shown, and the other way round.

**Tests:** test/humanLabUx.test.js.

### The human lab's top bar, the dog framed and its coat close up (WP-HUMANLABFIX)

**Her words or his** (WP-HUMANWORDS, round 502, FEAT-454): every word the page shows follows the figure's sex: its
labels ("Her face answers"), hints, panes (the speech panel's "Keep with her", the body expressions, the eyes' Sight),
tooltips and what it writes later (src/ui/humanLabUx.js `followSex` over the page, a MutationObserver; `sexWords` by
`humanLabUx.json` `words`: he, his, him, himself as she, her, herself, whole words, the case as written; typed text left).
The sex is the first figure's body's (sim/bodyDesign.js `sexOf`; none: its looks' sex), read again when the Head or
`faceLab.body` changes it. A man's words are the page's own; the &-parameters keep their names.

The lead's shots after WP-HUMANLABUX (round 357, FEAT-454):

- **The top bar in one column.** `Focus on:` was a box of its own at a fixed place (left 8 px, top 76 px), drawn over
  the face-answer row and its hint. Now every control of the top left flows in human.html's `#bar`, one column: **Head**,
  **Focus on**, **Vocal sound** and **His face answers**, each hint under its control; never wider than the room left of
  the right pane (`calc(100vw - 330px)`, at most 520 px), never taller than the window (it scrolls), so nothing overlaps
  at any width. Its height is kept in `--barH` for the panel opened under it (the dog's groom panel).
- **The dog framed by its own size.** Under the head focus the dog was framed at the man's head distance (0.62 m), its
  head filling the view. Now src/ui/humanLabCreature.js `framing(focus, camera)` frames it by its own bounds
  (`frameBounds`: the distance at which the box takes `fill` of the view's height or width, plus half its depth): Focus
  on head its head with its ears and muzzle (`creature.frame.head`, fill 0.55, about 1.1 m), any other focus its whole
  body (`creature.frame.body`, fill 0.8, turned 55° to see it from the side, about 2.9 m). Set when the dog comes or the
  focus changes (the wheel and the drag free after it, a double click back to it); the man's own view back when it goes;
  `&dist=` and `&yaw=` given are kept.
- **Its coat close up** (every coated creature's: [the fur close up](../creatures/fur.md#the-fur-close-up-wp-humanlabfix)):
  round strands tapering to a point with a soft rim at the close rungs, the old cells far off; the fur short round its
  eyes, muzzle and nose.

### The skin like cloth: pulled, shaken, a dog's head (FEAT-377)

The head's soft skin (the cheeks, the jowls under them, the lips, the soft under the chin, the neck's folds) is a layer of
cloth over the skull with a stiffness (sim/headCloth.js): the head's skin vertices gathered on a grid of 13 to 14 mm, a
node at each cell's mean; each node held to its place on the skull by a spring, and to its neighbours by the skin's
stretch. How tightly it is held is how loose the skin is there (`looseAt`: the preset's ellipsoids in the head's own
frame, the largest of a base and each region's looseness × (1 − q²); held fast at the pins: the neck's foot, the nose):
over the skull ~32 Hz and critically damped (it hardly moves), in the loosest jowls ~2.4 Hz with a damping ratio of 0.12
(it swings past and settles). The nodes live in the world: their anchors are the head's matrix each frame (eased across
the substeps), so a head that turns leaves the loose skin behind, it overshoots and settles; gravity is felt as the head
tips from upright (as modelled upright it hangs as modelled). The skull's spring and its damping are integrated implicitly
(a node's own: stable however stiff), the stretch explicitly, in steps of 1/240 s. A vertex moves by its nearest four
nodes (a gaussian, the weights summing to one: the skin moved whole moves its vertices whole).

- **The pull**: the node nearest the point grabbed and those within 12 mm of it drawn to where the mouse drags it, never
  further than 6 cm from the skull; let go, it springs back by its stiffness.
- **The stiffness** (× every spring, 0.25 .. 4): the stiffer, the less it gives to a pull and the less it swings.
- **On the ICT head** (operator/headClothFig.js `HeadClothOnFigure`, his own moving copy at the close rung): its face and
  its head and neck move (not the eyes, teeth, gums or the mouth's inside), the offsets turned to the figure's space by
  each vertex's frame down the neck (as the neck's correctives), none at the neck's foot (the seam with the body stays
  closed), its normals by how the moved triangles' normals changed; written incrementally into the positions the face's
  shapes are mixed into, so the expressions, the tongue and the neck's correctives stay theirs (IctHead.mix puts its
  moves back after a reset). ~1200 nodes, ~11 k vertices, ~2.5 ms a frame on the CPU.
- **The dog's head** (render/dogHead.js): a 📦 library object (`anatomy/animal-heads/dog`, below), its skin's
  behaviour a preset of its own (headCloth.json `presets.dog`): its skull and muzzle sculpted of masses (render/sculpt.js:
  the cranium, stop, brows, cheeks, the muzzle and lower jaw, the flews hanging over the jaw with dark edges, the nose's
  leather with its nostrils, the eyes, the dropped ears, the neck and the dewlap), drawn in the apes' coat
  (render/apes.js `coatMaterial`: the skin and eight shells of hair in one draw; no new material): the nose dark and wet
  (glossy as an eye), the lips' edges dark and bare, a black mask over fawn. Its flews, ears and dewlap are the loosest
  skin, so a shake throws them (up to the 6 cm cap) and they flap and settle; its crown hardly moves.
- **The shake** (the preset's: the human's 0.3 rad at 3.2 Hz for 1.4 s about his up, the dog's 0.45 rad at 4 Hz for
  1.6 s about the neck's axis), eased in and out: on the ICT head over his head bone after his clip, the dog's head about
  its neck.

**The dog's head as a library object** (WP-HUMANPAGE; the user, 2026-12-30: "use a dog head object, library we can use.
Even when low poly this allows us later to update it"): its mesh is
`public/library/objects/anatomy/animal-heads/dog/entry.json` (src/objects/animalHead.js reads it, as the head presets are
read: node from the disk, the browser by fetch when the dog is first shown), its `animalHead`:

- `cloth`: the rules' preset its skin behaves by (headCloth.json `presets.dog`: the nodes' grid, the loose regions and
  pins, the shake, its pivot and place; the preset names its object back, `object`);
- `sculpt`: the low-poly head shipped: its masses (`prims`), `colours`, `size`, `sculptCell`, the coat's `shells`;
- `model`: a .glb of the object's folder (listed in its `files`) drawn instead, with no change of code: its first mesh,
  head-local metres (x his left, y up, z forward, the origin the skull's middle, as the cloth's regions are), its vertex
  colours (`COLOR_0`) the coat's, its `_FUR` (m) and `_BARE` (0..1, over 1.5 wet) attributes the hair's, else the
  entry's `fur` and `bare` (render/dogHead.js `dogHeadMesh`);
- `clothOver`: the preset's fields a model needs otherwise (its own `regions`, `pins` where its flews and ears sit).

`dogHeadSpec()` lays the object's mesh over the rules' preset, `loadDogHead()` reads the object (and its model) and builds
it, `buildDogHead(spec)` as before. Its picture: the library's thumbnailer (none baked).

**In the head editor** (human.html, ui/headClothLab.js): shift-drag on the head pulls the skin (or tick **🤏 Pull** for a
plain drag), **Stiffness**, **🫨 Shake**; the head is chosen in the page's **Head** select (🐕 Dog: the figures hidden
once the dog's object is read and shown; see [the human lab's heads](#the-human-labs-heads-generic-male-female-dog-wp-humanpage)).
The query: `head=dog` (or the older `clothHead=dog`), `skinStiff=<×>`, `skinShake=1|loop` (once at the start, or every 3 s),
`skinPull=x,y,z,dx,dy,dz` (a head-local point held pulled by that much); `faceLab.headCloth: { preset(id) (→ a Promise: the dog's object
read), stiffness(s), shake(), pull(p, d), letGo(), state() }`. The editor steps its figures' cloth itself (`headClothOf(f, { manual: true })`),
so their own update leaves it alone.

**On the game's figures and in the Rig** (WP-HEADCLOTH2; operator/headClothFig.js `figureSkinCloth`, called from
operator/rig.js `updateFace` right after his ICT head's expression is mixed): every figure wearing his own moving ICT
head at the close rung (render/people.js `RUNG.CLOSE`: the tier's closeN nearest within its reach, or held in a
close-up) has the skin as cloth, his own (`fig.headCloth`, made the first time; bound again when his head is rebuilt).
Cheap by the ladder (the rules' `game`, headCloth.json):

- **A budget of figures a frame** (`game.budget`, 2): past it the figures asking take turns, each stepped every
  ceil(asking ÷ budget) frames with the time since its last step (capped at 0.1 s), so the cost stays ~2 × 2.5 ms
  however many are close. One held in a close-up (`faceCloseUp`: the Rig's sculpt mode) is stepped every frame and not
  counted. `SKIN_CLOTH_FRAME` keeps this frame's and last frame's counts (asking, stepped, slept, waiting, held).
- **Asleep when still** (`game.sleep`): once its fastest node has stayed under 2 mm/s for 20 frames and his head has
  moved no more than 0.5 mm (at a head's radius) since its last step, it is neither stepped nor written; its sag under
  gravity is kept; a pull, a shake or the head moving wakes it.
- **Off the close rung** (the near rung's head is a still copy shared by every figure of his face; the far rungs draw the
  sculpted head): its moves come off his head and the net is put back on the skull, to start again at rest when he comes
  close. A figure on the sculpted head, or one that never reached the close rung, pays a property read; nothing is
  compiled (the moves are written into the head's positions on the CPU: the figure's programs are the same).

In the Rig, the sculpt mode (rig/sculptPanel.js) holds him in a close-up, so on its **😀 Face** tab (the 🎬 face test's
turns and expressions) and its **🙂 Head** tab (Stiffness, 🫨 Shake: `headClothOf(fig)`) his own update steps it every
frame; the Head tab no longer runs a loop of its own.

**Pulled in the Rig, kept off the teeth** (WP-HEADCLOTH3; rig/skinPull.js, sim/headCloth.js `teethKeepOut`, `setKeepOut`):

- **The pull in the Rig**: shift-drag on a figure's face (whatever tool is on), or a plain drag with **✋ Pull the cloth**
  on where none of his garments is nearer the mouse, grabs his skin there and draws it on a plane facing the camera; let
  go, it springs back. It is taken in the window's capture phase, before the view's orbit and the Rig's own clicks, so a
  pull's events never reach them (the orbit is off while it pulls) and every other event reaches them as before: the
  right-click's Hit it menu, the workbench's aim, the stage's picks. His face is held close up (`faceCloseUp`: his own
  moving ICT head, stepped every frame, past the budget) from the grab until the skin has settled after it is let go (at
  most `pull.rig.settle`, 3 s), then put back as it was; a figure off the close rung when grabbed is grabbed when his own
  head comes (at most `pull.rig.wait`, 1 s). Nobody pulling, it costs three listeners that return at once. The query
  `skinPull=x,y,z,dx,dy,dz` holds the first figure's head-local point pulled by that much (the bench's shot), as
  human.html's; `window.__rigSkinPull: { pullAt(fig, p, d), letGo(), state() }`.
- **Off the teeth**: the lips' and cheeks' nodes (at least `teeth.minLoose` loose, the preset's `teeth`) are kept out of
  an upright elliptic cylinder whose front half wraps the dental arch, read off his own head's teeth (their head-local
  points: the middle at the last molars and mid-height, the half-axes the arch's half width, half height and depth, padded
  by `teeth.pad`; `teeth.fallback` for a mesh without teeth). Each substep a node inside is put back out along the arch's
  radius, never deeper in than it sits at rest (so nothing moves at rest), its speed into the teeth taken off: a lip pulled
  in stops in front of them, and does not pass them as it springs back. A few dozen nodes, in the step that runs anyway.

**The stiffness with the body, a pull tool, lip off lip up close** (WP-HEADCLOTH4; the user's answers 392, 486, 488 and
489, 2026-12-30):

- **The stiffness is the body's** ("stiffness is skin related, hence body related and not look"): saved as
  `body.headSkin = { stiffness }` (sim/headCloth.js `normalizeHeadSkin`: within `stiffness.min` .. `max`, 3 decimals, no
  key at the default; sim/body.js `normalizeBody` keeps it, `presetBody`, `designBody`, the Body pane keep it through a
  preset or design). His figure's skin takes it from his body (operator/headClothFig.js `HeadClothOnFigure.bodyStiff`,
  read again whenever his body's changes). A body saying nothing but it (or his hands) counts as none of his own: he
  wears his person's class body with it (`handsOnly`, `withHands(B, hands, headSkin)`). Set in the Rig's 🙂 Head tab
  (🫨 Skin as cloth: on his skin as the slider moves, committed with his body as it is let go: rig/sculptPanel.js) and in
  human.html (the Stiffness sliders: each figure's `setBody` as it is let go, read back when the page opens; the
  dog's head keeps its own). Old saves: `normalizeAgent` moves an old `looks.headSkin` (or `looks.skinStiffness`) to
  `body.headSkin`, a body's own winning; a save without it loads as it was. The shake's numbers (amplitude, frequency,
  time) are the head's motion, not the skin's, and stay the preset's rules.
- **🤏 Pull the skin** ("in rig too as tool, similar to forces, cloth pinch"): a toggle in the Rig beside ✋ Pull the
  cloth (the animations pane) and in the 🙂 Head tab's 🫨 block (the same tool): on, a plain drag on a figure's face pulls
  his skin even where a garment of his is nearer (rig/skinPull.js `skinTool`); shift-drag still does with any tool. A
  figure without his own ICT head close up is told so.
- **Lip off lip, at the closest rung** ("do it based on LOD"; headCloth.json `collide`, `presets.human.lips`): the lips
  are two sheets: inside the lips' box a vertex is the upper lip's above the mouth's line, the lower's below (the line
  read off his head's landmarks lipTop, lipBottom, cornerL, cornerR: `mouthLineOf`; `lips.line` without them;
  `lipSides`), each cell's upper and lower vertices gathered into nodes of their own, a vertex bound to its own lip's
  nodes, no stretch from lip to lip (`cut`), a pull taking one lip. Each upper node is paired with the lower nodes within
  `reach` × cell across (`setLips`); each substep, while a pair is still across from each other, the upper is kept at
  least `squash` × its rest height over the lower (pushed apart half each along the head's up, their closing speed taken
  off; `iterations` passes), then the teeth's keep-out. Both run only where `collideAt(rung)` (rung ≤ `collide.rung`,
  0: the close rung, the closest; held in a close-up or pulled counts as it): `figureSkinCloth(fig, dt, on, rung)` from
  operator/rig.js `updateFace` with his ladder's rung; further out `C.collide` is off and no collision work is done
  (`C.collided` counts the substeps that did it). The head editor's heads always collide.

**The teeth's keep-out follows the jaw** (WP-TEETHJAW; the user's answer 575, 2026-12-30): with the mouth open a lip
pulled hard stays in front of the teeth where they are now, and is not pushed off teeth that have gone.

- **Two rows** (`teethRowsKeepOut`; headCloth.json `presets.human.teeth.jaw`): on the ICT head the upper row's keep-out
  and the lower's are apart, each the same elliptic cylinder as before read off its own row (the head's data marks each
  tooth's row; `jaw.row` the lower's). The nodes kept off are still those near the whole set's cylinder; each is kept out
  of both. The upper row stays with the skull. The fallback keep-out (a mesh without teeth) is one cylinder with no jaw.
- **The lower row on the jaw** (`jawFit`, `setJaw`, `jawPose`): the jaw's expression shapes (`jaw.shapes`: jawOpen,
  jawForward, jawLeft, jawRight: the ones that move the lower teeth) are each fitted once, when the cloth is bound, as an
  affine move of the lower teeth (least squares; a jaw's move is rigid, so the fit is within a tenth of a millimetre),
  and each node's move by each shape is taken (the mean of its vertices'). Each frame the figure's own shape weights
  (`IctHead.weights`, the face's pose as mixed: the 🦷 tab's 😮 Open his mouth, `&jaw=`, speech, the emotions) give the
  jaw's matrix (identity + Σ weight × move) and its inverse; the keep-out is not built again. A node is tested where the
  mesh has it (rest + its shapes' move + its cloth offset); against the lower row it is taken into the jaw's frame by the
  inverse, pushed out there, and the push brought back by the matrix. The floors move with the pose: a node is never
  pushed out of where the open mouth itself puts it (the least of its rest's and the pose's), so nothing moves at rest
  with the mouth open either. A weight changed by less than `jaw.still` is no change: no work.
- **At the close rung only**: `jawPose` does nothing where `C.collide` is off (past `collide.rung`); the jaw shut, it is
  exactly the two rows at rest. The pull grabs the node where the mesh shows it (`grabNode`, `pullTo`,
  `SkinCloth.grabbedAt` add the jaw's move), so an open mouth's lip is taken where it is seen.

**The skin off itself wherever it can fold** (WP-SKINCOLLIDE; the lead's triage of 760, 2026-12-30): a cheek pulled over
the nose goes round it, not through; the lids stay off each other and over the eyes; the chin and jaw stay off the neck;
the ears stay off the head; the lips as before.

- **The regions that can meet** (headCloth.json `presets.human.self.regions`, mirrored as the looseness's): the cheeks,
  the nose, the lids, the lips, the chin and jaw, the neck's front, the ears and the head beside them. Their nodes (about
  450 of the ICT head's 1180) take part (sim/headCloth.js `setSelf`); the rest of the scalp and the back of the neck do
  not.
- **A pair kept apart**: two taking-part nodes are kept at least min(`thickness`, their rest distance × `squash`) apart
  (thickness 10.5 mm: about the grid's half diagonal, so a node cannot slip between four others); `stiffness` of the
  overlap put right a pass, `iterations` passes; each moved by its share of the two's looseness (at least `minShare`),
  so the pinned nose stays and the cheek goes over it; their speed toward each other taken off. Not paired: the upper
  lip with the lower (the lips' own, as before), and nodes within `skip` × cell of each other at rest: neighbours on the
  skin, which its stretch holds, unless they face each other across a fold (the line between them within `across` of
  both their rest normals, `nodeNormals` from the head's triangles: the ear's back and the head, the lids, the nostrils).
- **The eyes** (`self.eyes`): each eyeball a sphere read off the head's eye part (`eyeKeepOut`: its box's middle, its
  largest half-extent + `pad`; `fallback` without one); the taking-part nodes are never deeper in it than at rest (a lid
  or a cheek pulled up stays over the eye; `slack`: what a node may sink before it is pushed).
- **A cheap broad phase**: each substep only the moving nodes (off their place on the skull by more than `wake`) ask a
  spatial hash of the taking-part nodes (cells of `thickness` × (1 + `margin`), counted into a table, 27 cells a
  question) for those near them; the still ones are in it to be met. A still or settled skin does no pair or eye work
  (at rest no pair is within its floor). A hard pull over the nose costs a few tenths of a millisecond a frame more.
- **At the close rung only**: in `stepHeadCloth` with the lips' and the teeth's (`C.collide`: rung ≤ `collide.rung`),
  after the lips and before the teeth's keep-out (unchanged, last). The dog's head has its own regions (the flews, the
  ears against the cheeks, the dewlap against the neck) and no eyes of its own to keep off.

**Not yet:** the near rung's shared still copy and the far meshes none (a moving skin there would need his own copy, the
close rung's cost); the sculpted head none; the dog's head a preset of its own, not
the dogs' figure (render/dogs.js); the skin against itself node against node in its regions (see
[known limitations](../known-limitations.md#people): between two nodes the skin's vertices may still touch); the
teeth's keep-out two upright cylinders round the rows (not each tooth's shape: a lip pressed between two missing teeth stops
at the arch); on WebGPU the dog's coat is drawn as the apes' are.

**Files:** `src/files/rules/headCloth.json`, `src/sim/headCloth.js`, `src/operator/headClothFig.js`,
`src/render/dogHead.js`, `src/ui/headClothLab.js`, `src/operator/ictHead.js` (the mix's reapply), `human.html`,
`src/operator/rig.js` (updateFace's call), `src/rig/sculptPanel.js`, `src/rig/headSculpt.js`, `src/rig/skinPull.js`,
`src/rig/stage.js`, `src/sim/body.js` (`body.headSkin`), `src/ai/agents.js` (old saves).
**Tests:** test/headCloth.test.js, test/headClothGame.test.js (the budget's turns, a figure's skin swinging, asleep,
off at the near rung; the sculpted head and a lab's own paying nothing), test/headClothRig.test.js, test/headCloth4.test.js
(the stiffness with the body, old saves, the Rig's 🤏 tool, a hard pull keeping lip off lip and off the teeth at the close
rung, no collision work further out), test/teethJaw.test.js (WP-TEETHJAW: the rows apart, the jaw's matrix against the
shapes, the jaw opened by 0.8 and the lower lip pulled hard down and in kept in front of the lower teeth where they are,
the jaw shut as before, no jaw work past the close rung), test/skinCollide.test.js (WP-SKINCOLLIDE: the regions and
their numbers, a fold of each kind kept apart and passing without it, a hard pull of the cheek over the nose, the eyes,
neighbours left to the stretch, no pair work at rest or past the close rung, a figure's own eyes).

### The user's face findings (FEAT-352)

The user's browser check of `faces.html?quality=high&head=ict&dist=1` with the head round merged (2026-12-25), each
cause and its fix:

- **Lashes doubled above the eye.** `ictLashes` rooted each lash on the lid skin nearest the eye's middle in 3D; the
  lid's fold, set back over the eyeball, is nearer that middle than the margin's front lip, so about half the upper
  lashes grew from 1 to 4 mm above the margin (up to 11 mm over the eye's middle): a second row over the first. They are
  now rooted on the margin itself (the face part's open edge round the eye, `openEdge`; the front lip within
  `lash.band` of it, picked within at least `lash.arc` rad of the lash's angle). Not mascara, not the shape sliders.
- **Brows shown twice.** On the ICT head three things drew brows: the skin's painted brow line and the brow cards
  (FEAT-342, both rooted by `browMask` on the ICT head's own skin) and the groom's brow shells grown on the sculpted
  head and moved onto the ICT skull (`fittedHair`): the radial warp keeps a direction, and the ICT forehead puts the
  sculpted head's brow line about 6 mm higher, a second pair. The shells now leave out the brows where a level grows
  brow cards (`hairGroom.js ictShellDrop`, as the beard was): at high and ultra the painted line and the cards, at
  medium the painted line. It predates this round (FEAT-342); MakeHuman's brows (`brows=mh`) were already one set.
- **Two flickering black boxes by an eye.** At high and ultra the editor stage draws the frame into a half-float target
  and blurs the skin's pixels across and then down (render/skinSSS.js, up to `sss.maxPx` 72 px). One skin pixel that is
  not a number, or beyond a half float (Inf), is spread by the two blurs into a rectangle the kernel's size, black once
  tone mapped, changing as the pixel does (the eye's glossy, moving inner corner and wet margin are the likely spot). The
  blur now takes each colour through `sssOk`: NaN as 0, at most `sss.clamp` (256, linear; a highlight past it is white
  either way). The values the round added are guarded too: `EyeLife.step` keeps its pupil, aim, tiredness and red
  numbers whatever it is given; `snapSpots` leaves out a spot that is not a number or of no size; `TearSim.pack` a
  node or drop that is not a number.
- **Hardly any blushing when embarrassed.** human.html's button reaches the uniform (`setFaceState('embarrassed')` →
  `FaceAnim.E[0]` → `uFE.x`, shared by the ICT head's material; over 0.7 within 6 s). The blush itself was weak: green
  and blue 12 % down at the cheeks' middle. face.json `blush` now `tint` (1.08, 0.66, 0.64) × `amount` 0.8 (about
  27 % on a light or medium skin) and `dark`: the amount × 0.45 on the darkest skins (their linear luminance up to 0.06)
  rising to × 1 at 0.4 (`garment.js blushMul`, the shader the same): a dark skin shows it, less (about 12 %).
  (WP-SKINTONE: superseded. The blush is now blood in the pigment model, its colour from the table: see
  [the skin's colour from its pigments](age-and-skin.md#the-skins-colour-from-its-pigments-wp-skintone-feat-494-point-7);
  `blushMul` is kept as a helper but no longer drawn.)

**Files:** `src/operator/ictHead.js` (`ictLashes`, `openEdge`), `public/examples/rigs/human.rig.json` (`lash.band`),
`src/operator/hairGroom.js` (`ictShellDrop`), `src/render/skinSSS.js`, `src/files/rules/skin.json` (`sss.clamp`),
`src/operator/eyeLife.js`, `src/operator/faceMakeup.js`, `src/operator/faceTears.js`, `src/operator/garment.js`
(`blushMul`), `src/files/rules/face.json` (`blush`). **Tests:** test/faceFix.test.js.

**On the WebGPU path** (WP-HEADGPU, FEAT-332): this round's head (tears, blushing, the wrinkles, the eyes of FEAT-348,
make-up, the teeth's shade) is drawn there too, in TSL from the same uniforms and rules (render/tslFace.js); what is still
left (the scene mirrored on the cornea, the lids' shade on the ball, the painted brows and beard) is listed in
[the renderer's WebGPU section](../rendering/renderer-core.md#the-head-and-the-sky-on-webgpu).

### The far-face bake

`node scripts/farFaceBake.mjs [--only female,older] [--dry]`: each head preset's ICT head (and the default man's look),
shaped by its identity, seen from the front and drawn in node (no browser): its shape's light, the eyes, lips and
brows at its landmarks on a neutral skin, into a 64 × 64 picture (`public/library/objects/anatomy/heads/ict-face/far/
<preset>.png`, `far.json`: the window drawn, the skin); its numbers `src/files/rules/farFace.json`. The drawing is the
figure's own (`src/operator/farFace.js faceRaster`): the presets' pictures are what it gave before.

#### Each person's far head wears his own bake (WP-FARFACE)

Round 488 ([FEAT-337](../../plans/PLAN.md#feat-337)): past the near rung (his far meshes, [the far rung](#the-far-rung-wp-nosculpthead))
his head draws **his own face's picture**, baked on the page from the far head he wears:

- **The picture** (`src/operator/farFace.js`): his far head's own vertices (the far rung's 3 773 face, neck and eye
  triangles, his identity, sliders, region moves: `ictFar.js farShape`), seen from the front as the presets' bake, his eyes,
  lips and brows painted at **his** landmarks (`faceMarks`, from his whole head when his far head is built), his brows in his
  hair's colour; no light baked in (`runtime.light`: the far mesh is lit as it is drawn), no occlusion; drawn `runtime.sub`
  (2) times finer and averaged. Kept as a **ratio over the neutral skin** (rgb: the linear colour / `skin` / 2; alpha its
  cover), so the shader multiplies **his own skin** by it: his tone, blush, weather and marks stay his, the features darker
  or redder where the picture is. A 64 × 64 texture (16 kB, mipmapped).
- **One a face** (`farFaceFor`, `farFaceKey`): keyed by his far head's identity (`ictFar.js ictFarWho`: the identity
  coefficients, the shape modes, the irregular variant, his preset) and his brows' colour. Identical faces share one picture
  (on any body), a different face has its own; freed with its last wearer. A figure keeps his while he is nearer (he comes back
  to it); the default man's far head (his own identity's not built yet, or before the ICT files are read) has none.
- **Off the frame's critical path** (`pumpFarFaces`): each picture a generator drawing `runtime.chunk` (300) triangles a
  step; the queue pumped once a frame for `runtime.msPerFrame` (1.5) ms (rig.js `farFaceStep`, from `farStep`). A bake costs
  ~8 ms warm in node in ~14 steps of 0.3–1.4 ms (the cold first one ~20 ms, steps up to ~5 ms while the JIT warms;
  test/farFace.test.js logs it), where the old estimate was ~46 ms on the whole head at 3×. Until it is done his far head
  draws without it (weight 0).
- **Read by the far head's material** (`shader.js makeOperatorFarHeadMaterial`): a sibling of his head's material
  (the same uniform holders) with one more sampler (`uFarT`) and two vec4s (`uFarB`: the window; `uFarW`: the weight
  `runtime.weight` 0.8, the front fade `runtime.front` head-local z 0–3.5 cm, so the sides and the ears take none of the
  front view). **One program for every figure's far head** (its key `operator-far-v3`, its own text since WP-OPCOMPILE: [the figure's far program](../rendering/renderer-core.md#the-figures-far-program-wp-opcompile)): each person's picture is a uniform,
  not a program. On his face's skin only (id 1, aG.x 3.25), at head-local x, y in the window (`headL` of the bind point),
  read by its gradients from the surface's (`gOx`, `gOy`: no gradient operation in a branch). rig.js `ictMeshOn(geo, far)`
  puts the far material on the ICT mesh at the far rung and the head's own back at the near and close rungs.
- **WebGPU** (`render/tslMaterials.js farFaceNode`, in `figureSurface`'s head branch when `userData.farFace`): the same
  factor on the colour, the picture a live texture of `uFarT`; the normals as the head's (`surfaceNormalView()`), none of
  its own.
- **Detail by distance**: the close and near rungs draw the face procedurally in full (his own or the shared ICT head,
  the head's material); the far rung his baked picture over the far head's painted face. No Graphics switch.

| | Before | After |
|---|---|---|
| Programs | body = head (`operator-v32`) | the same, plus one far head program (`operator-far-v3`, the far rung's paths only) for every figure |
| Per person | nothing at the far rung | one 64 × 64 texture per distinct face (shared by identical faces) |
| CPU | none | ~8 ms a new face, spread over frames at ≤ 1.5 ms a frame |

Limits: [known limitations › people](../known-limitations.md#people).
Tests: `test/farFace.test.js` (two faces two pictures, the same face one, steps, the far material samples it on WebGL and
WebGPU, the program count does not grow per person), `test/headA5.test.js`, `test/ictFar.test.js`, `test/mouthGpu.test.js`.
Use: `human.html?n=4&person=1&far=1` (four people on the far rung, each his own face); a city's people far off,
`?scenario=city`.

**Files (FEAT-337):** `src/files/rules/faceIdentity.json`, `src/sim/faceIdentity.js`, `tools/authoring/faceIdentity.mjs`,
`src/files/rules/faceLife.json`, `src/operator/faceShapes.js`, `src/operator/mhEyesTeeth.js`,
`tools/authoring/mhEyesTeeth.mjs`, `scripts/farFaceBake.mjs`, `src/files/rules/farFace.json`, `test/headA5.test.js`;
WP-HEADID: `src/files/rules/headShape.json` (`sliders`, `mhTeeth`), `src/sim/headShape.js` (`SLIDER_SHAPE_KEYS`),
`src/operator/ictHead.js` (`ictShapeValues`, `ictShapeKey`, `ictCarries`, `IctHead.setHide`), `src/operator/mhEyesTeeth.js`
(`mhTeethPaint`, `mhTeethPlace`, `mhIrisShader`, `wearMhEyesTeeth`), `src/operator/garment.js` (`IRIS_GLSL`),
`src/files/rules/skin.json` (`mhEye.irisLum`, `irisEdge`), `src/sim/faceSculpt.js`, `test/headId.test.js`; WP-FARFACE:
`src/operator/farFace.js`, `src/files/rules/farFace.json` (`runtime`), `src/operator/ictFar.js` (`ictFarWho`, `faceKey`,
`faceSrc`), `src/operator/shader.js` (`makeOperatorFarHeadMaterial`, `FAR_FACE_GLSL`), `src/operator/rig.js` (`farFaceStep`,
`ictMeshOn`), `src/render/tslMaterials.js` (`farFaceNode`), `scripts/farFaceBake.mjs`, `test/farFace.test.js`

## Face sculpt

Sliders, presets and the body's brushes in the sculpt mode's **😀 Face** tab (sim/faceSculpt.js, rig/facePanel.js), kept in
his looks (`looks.face`, only what differs from the base face; ai/agents.js `normalizeAgent` cleans it; it goes into
squads with his looks, `agentToMan`).

**What it holds** (`FACE_FIELDS`, each −1..1 or 0..1, 0 the base face):
- **Eyes**: iris colour (null: his seed's, garment.js `faceOf`), pupil, sclera yellowed and bloodshot, limbal ring; the
  eyes' size, spacing, height, tilt; upper and lower lid arc, a hood, a monolid; the lashes' length, curl and density
  (`lashLen`, `lashCurl`, `lashDens`, uFX slot 13: length and curl move the lashes at every tier, density the close eye's
  cards: [the close eye](#the-close-eye-lash-cards-tear-line-caruncle-occlusion)).
- **Mouth**: width, upper and lower lip fullness, cupid's bow, corners, lip colour.
- **Teeth**: a teeth set (`teeth`, [above](#teeth-sets)), and over it shade (bleached, natural, stained: [FEAT-349](#heads-that-differ-feat-349)), size, gaps, and which
  of the twenty are missing (0..9 the upper row from his right, 10..19 the lower).
- **Brows**: arch, angle (a peak at the outer third), thickness, height, the gap between them, colour (null: his hair's).
- **The rest**: nose (length, width, bridge, tip), cheekbones, jaw, chin, ears (size, out), forehead, face width, age
  lines over his age's; and **fem**, the woman's head.
- **FEAT-349** ([heads that differ](#heads-that-differ-feat-349)): the eyes' opening and fold, brow ridge, hooked nose, pointed
  and double chin, the ears' angle and height, sagging, the neck, asymmetry; the witch and the ogre.
- **Presets** (`FACE_PRESETS`): whole faces (the woman's head, delicate, rugged, broad, narrow and long, weathered, an old
  salt; colours kept) and parts laid over his face (almond, round, hooded, monolid eyes; straight, arched, angled brows).

**Drawn by one uniform array, one program** (`faceUniforms` → the operator material's `uFX`, 13 vec4s, `FX_N`): no mesh,
no morph target and no program per man; the figure sets it (`OperatorFigure.applyFace`, from `setLooks` and `setBody`).
- Vertex shader (operator/faceRig.js): the eyes moved and scaled about their middles (`eyeMove`: eyeball, lids, lashes
  and a far head's painted eye all the way; the skin round them less, out to 3.4 cm, so the pit follows); the lids' arcs
  and a monolid's fuller lid in `lidPoint`; teeth longer from their roots; then the face's shape (`faceShape`,
  `FACE_SHAPE_GLSL`: smooth fields round each feature from the rest position; at the mouth line both lips alike, so a
  shut mouth stays shut). The same maths runs in JS for the tests and the hair.
- Fragment shader (operator/garment.js): the iris (fibres from the pupil, the collarette, crypts, a warm ring round the
  pupil, the limbal ring; fine detail only where it resolves, `aF`: full near, plain far), pupil size, sclera tint and
  veins; a far head's painted eye in the same colours; lip colour and painted shape (width, fullness, bow); teeth shade,
  gaps, a missing tooth as the mouth's dark; the brows' line (`browY`), thickness, gap and colour; age lines.
- **With the animation**: the pose (`uFA`, `uFB`, `uFG`: jaw, blinks, gaze, brows, lips by speech, expressions) moves the
  head first, the sculpt's fields after; teeth show only when the jaw opens (speech, fear, a shout). The face's LOD
  applies (rig near, painted far, faceAnim.js by distance); the sculpt's fields apply at every spacing.
- **The woman's head** (fem): a woman's body (sim/body.js preset 'woman', the Rig's Woman build) gets it unless her face
  says otherwise (`fem: 0` keeps a man's head): her proportions as deltas over the sliders (`FEM`: narrower jaw, smaller
  chin, smaller nose with an upturned tip, fuller lips and a bow, higher cheekbones, larger eyes, higher, thinner, more
  arched brows, a narrower face, a rounder forehead, smaller ears) and a softer brow ridge and rounder jaw angle in the
  shader.
- **His hair follows** (operator/hairGroom.js): the groom's shells are moved by the same fields (`shellGeometry` with the
  figure's `faceFX`: brows, beard and hairline stay on his skin), the brows' region by the sculpted line
  (`browMask(x, y, z, X)`) and colour; cached by the face's key (`faceKey`), rebuilt when it changes.

**Tuned for the close-up**, so the sliders do not read as a caricature: the eyes' size slider scales the eye, its
lids and pit by ±8 % (operator/faceRig.js `EYE_SCALE`; a large or small eye reads from the lids' opening and arcs);
the nasolabial fold is a soft crease under the cheek's fullness, its painted line a soft shade; the lids' shade on the
eyeball follows where this pose's lid edges are (lid, squint, the sculpt's arcs) and turns with the gaze; the lips
are deeper towards the line between them, the upper with a pale roll at its border, the lower's middle wetter.

**Use:** the Rig's sculpt mode, **😀 Face** tab (rig/facePanel.js, beside 🗿 Body): his face framed close when it opens;
presets; groups (👁 Eyes with iris swatches and any colour, 👄 Mouth, 🦷 Teeth with a toggle per tooth, 〰 Brows, 👃 the
rest); a preview (🗣 a line said: lips and teeth; the expressions; ⌖ the face); the body's brushes on his head
(sim/bodySculpt.js, as on 🗿 Body). Each slider shows at once (uniforms only) and is saved into his looks when it ends
(agentPanel `setGroom` carries `face`).

**Cost**: 208 bytes of uniforms a figure; the vertex shader's fields ~60 ALU on head vertices only (skipped when the
sliders are 0); a saved face is tens of bytes (`{"eyeSize":0.5,"iris":"#6a5a8c"}`).

**Files:** `src/sim/faceSculpt.js` (fields, presets, uniforms), `src/rig/facePanel.js` (the Face tab),
`src/operator/faceRig.js` (vertex shader), `src/operator/garment.js` (fragment shader).
**Tests:** test/faceSculpt.test.js (the compact face, its slots, sliders moving the face where they should, iris colour,
teeth hidden shut and seen open, a sculpted and the woman's face, animation on a sculpted face, the brows' mask, saving
with the agent), test/sculptPanel.test.js *the 😀 Face tab* (live and saved, the iris, a tooth out, presets, brushes,
speech, a woman's build giving her head).
History: [PLAN3 phase DB](../../plans/history/plan3-da-dn.md#phase-db--sculpted-faces-eyes-mouth-teeth-brows-the-womans-head)

## One way of drawing people

Every renderer that draws a person asks one module (render/people.js) the same three things, so a robe, a seaman's bare
feet or a civilian's coat look the same whoever draws him, and one budget holds when a crew and a riot meet (API and
costs: [performance: one way of drawing people](../rendering/people-drawn.md#one-way-of-drawing-people-renderpeoplejs)).

- **Which level** (`people.ask(owner, who, d, { crowd, state })`): 0 his full sculpt (within the tier's `figDetail` and
  among its `figFull` nearest of everyone's people), 1 the full figure on its low meshes (within `figFar`: `PEOPLE_FAR`;
  render/enemies.js `FIGURE_FAR` is the same object), 2 the instanced crowd figure (farther, or past the tier's cap of full
  figures, `figFull × 6`, the nearest winning across all owners). An owner with no far form (a driver, a man in a boat)
  gets 0 or 1 and counts against the cap.
- **How often he is posed** (`people.every(d)`, `people.due(state, d)`): the tier's `animRates` by `figDetail`, `figFar`,
  2 × `figFar`, staggered; between posings a seated man is only moved with his seat.
- **What he wears** (`dressOf(who, world)`): his own outfit or looks with clothes; else his archetype's outfit and sculpt
  (a magician's robe, a knight's tabard: ai/archetypes.js `SCULPTS`); else the scene's casting (`castOf`: a military
  scene's soldier; a 1780s scene's seaman; anyone else unarmed a civilian dressed for the day by ai/archetypes.js
  `dressedAs`, a coat and a scarf under 5 °C). `dressFigure` puts it on an operator figure (the soldier's kit off when he
  is no soldier); `farDressOf` gives the crowd figure the same (render/crowdFigures.js `figureLook`: a robe to the ground
  with its hood, a knight's plate and helm, a samurai's armour, a kung-fu fighter's black).

**Owners**: render/enemies.js (the world's people: soldiers, townsfolk, the gym's, the spell hall's, the knights; owner
`enemies`), render/cars.js (occupants not in the world: `cars`), render/boatCrew.js (`boats`), render/frigateCrew.js (the
frigate's `crew`, the yard's `yard`), render/cityLife.js (the city's far crowd, counted: `city`), render/submarine.js (her
crew, counted: `submarine`).

**Pattern clothes far off.** Past the detail distance a figure is the same man (WP-FIT, FEAT-262): his bare body
at the low sculpt (`loadAnat({ lod: 'low' })`, `fig.A.lo.clothLo`) and every garment he wears, baked (no per-frame work;
the cloth mode `far`), not the soldier's painted low meshes with the loose garments over them, which changed his
shape and clothes at the switch (a knight 2.4 cm, a samurai's hakama up to 20 cm; now 0.1 cm mean, test/figureRungs.test.js).
It costs a draw and a shadow per garment at the figure rung; the crowd rung beyond is unchanged. The bare body is sculpted ahead with the scene's figures when anyone wears patterns (`prefetchAnat`;
render/enemies.js `anatNeeded`), the garments' program compiled with the figures' (`warmUp`), and the scene is not ready
until it is in (main.js `figuresStatus`: `people.anat`).

**Use:** `fire.people.stats()` in the page gives last frame's levels per owner and the cap; the tier's `figDetail`,
`figFull`, `figFar`, `animRates` in render/quality.js.
**Files:** `src/render/people.js` (levels, posing rate, dress), `src/render/crowdFigures.js` (crowd figure looks),
`src/ai/archetypes.js` (`SCULPTS`, `dressedAs`).
History: [PLAN3 phase ED](../../plans/history/plan3-ea-en.md#phase-ed--one-way-of-drawing-people)

## One ladder for a human

The further a person is from the camera, the less of him is drawn and simulated, **rung by rung, every feature by the
same rung** (render/people.js `RUNG`, `ladderOf`; API and costs:
[performance: the ladder](../rendering/people-drawn.md#one-ladder-for-a-human-plan3-et)).

| rung | who | his face | his skin | his hair | his clothes, his mantle | jewellery, small kit |
|---|---|---|---|---|---|---|
| 0 close | within `faceNear` and among the tier's `figureLadder.closeN` nearest of everyone's people (`people.close`) | alive: expressions by its muscles, the gaze on what he attends to, saccades, blinks, the lids, the mouth with his voice, the nostrils and ears, tears, red eyes; on high and ultra the close eye (lash cards, tear line, caruncle, occlusion) | fine: pores, freckles, bruises and scars in relief, goosebumps | the tier's (`hair`: strands and cards) | the tier's (`cloth`: simulated within `clothNear`) | drawn |
| 1 near | his full sculpt (`people.ask` 0: `figDetail`, `figFull`) | blinks only | baked: freckles, bruises, scars as colour | the shells | skinned (the baked drape on his bones) | not drawn |
| 2 figure | his low meshes (`people.ask` 1: `figFar`) | painted | none | a painted cap | baked (a robe, a cloak kept: `LOOSE`) | not drawn |
| 3 crowd | the instanced crowd figure (`people.ask` 2) | — | — | — | the colours | — |

`figureLadder.closeN` by tier: ultra 8, high 5, medium 3, low 2, lowest 1.

The **silhouette** stays at every rung: the helmet, the shield, the weapon, the mantle (the crowd figure's helm and
plate, its shield, a robe to the ground with its hood, his weapon slung across his back: render/crowdFigures.js
`FIG_FLAG.weapon`, `armedLook`). **Per-agent kit**: what the ladder draws of him is what he wears and carries (his
looks' `jewellery`, his kit's helmet and weapon, his outfit's cloak), so the Rig's Agent tab's choices come through the
same fields ([what an agent carries and wears](clothes-and-kit.md#what-an-agent-carries-and-wears): small kit close and
near; shield, helm, weapon and mantle at every rung).

### Faces that live

His face (operator/faceAnim.js, operator/faceRig.js, the one operator program: operator/garment.js):
- **Expressions** (`EXPRESSIONS`, `expressionOf`, `faceStateOf`): calm, strain (effort), fear, pain, anger, shout, dead,
  **joy** (corners up and back, cheeks raised under the eyes: a true smile), **surprise** (brows up, lids wide, jaw
  dropped), **disgust** (upper lip raised, nose wrinkled, corners down). From his state: hit or in pain, shouting, under
  fire or fleeing (a shot passed close), startled (`e.startleAt`), disgusted (`e.disgust`), in a fight, straining
  (firing, carrying, climbing), glad (`e.mood` 'joy', laughing, cheering); or the one a scene sets (`e.expression`).
- **His life besides the pose** (`lifeOf(e, time)`, `OperatorFigure.setLife`; two more uniforms, `uFL`, `uFM`):
  - **nostrils** flared by effort, anger, fear and disgust (with each hard breath); **ears** twitching now and then (a
    surprise holds them up);
  - **tears** (crying, tear gas `e.gasK`, grit `e.dull.eyes`, smoke: the lower lid's rim wet and a wet, glossy track from
    the inner corner down beside the nose); **red eyes** (the same, or a blow to the head: whites and lid rims reddened);
  - the **flush** of effort and heat (his body's warmth, sim/bodyWeather.js `heat`; pale with fear);
  - a **blind eye** (looks' `blindEye` 'left' | 'right' | 'both'; `blindKind` 'clouded': milky over iris and pupil, or
    'scarred': dull, a pale raised line through brow and lids);
  - **freckles** (`looks.freckles` 0..1: over the nose and cheeks, the shoulders and arms; their density, size and an
    amount of the face's own: [make-up and marks](#make-up-and-marks-feat-350)).
- **The gaze by what he attends to** (`attendOf(e, cam, speaking)`): what he is told to look at, his target, the one he
  talks to, where he last saw you while he hunts you, where a noise drew him; else you while he speaks.
- **The mouth with his voice**: a line at his voice's pace (`speak(text, dur, voice)`: its rate, the jaw opened by its
  loudness); his vocal sounds each with its mouth and face (`vocal(kind, dur)`: shout, scream, pain, grunt, cough,
  panting, laugh, crying, whistle; `VOCAL_FACE`), from the events that carry his voice (render/enemies.js `voiceToFace`:
  the man whose voice it is, nearest the sound, at the close rung).
- Anyone drawn bare under pattern clothes has eyes of his own to move.

### Crying, blushing, frowning (FEAT-347)

Three emotions the head lacked, each a state the Rig, the films' scripts and agents drive (`setFaceState(name)`,
`e.expression`, or the agent's fields through `faceStateOf`), with its numbers in rules files:

| State | From | What the face does |
|---|---|---|
| `crying` | `e.crying`, `e.mood` 'crying', a sob (`anim` cry, sob), the `cry` vocal | sad's pose deeper (inner brows up, corners down, chin raised, lips stretched); tears 1, eyes and lids red 0.8, a little blush; the face's restless wobble |
| `sad` | `e.mood` 'sad', `e.sad` | the eyes well (tears 0.3: a drop now and then), a little red; the eyes down |
| `embarrassed` | `e.embarrassed`, `e.mood` 'embarrassed', `e.blush` (0..1, life only) | blushing (1), a pressed small smile, the eyes down (`lookY`) |
| `worried` | `e.worried`, `e.mood` 'worried' | the inner brows up and drawn together (the ICT `browDown` shape with `browInnerUp`): the forehead's middle lined and bowed up, the frown's lines |
| `frown` | `e.frowning`, `e.mood` 'frown' | the brows drawn down (as anger, without its mouth): the corrugator's upright lines, the procerus across the nose's root |

The emotions' `life` in `src/files/rules/faceLife.json` now carries `tears`, `red` and `blush` besides `flare` and
`flush`; `lookY` in a pose turns the eyes down or up. The Rig's Face tab previews each (sad, crying, embarrassed,
worried, frown beside calm, fear, anger, pain, shout).

**Crying** (operator/faceTears.js, face.json `tears`). Each eye's lake fills while he cries (`FaceAnim` `L[2]`) and
spills a drop at the inner corner or along the lower lid's rim (a bead shows it welling). The drop runs down the face by
gravity along its surface: his own ICT head's skin at rest as a heightfield in the head's frame (`heightfieldOf`), the
world's down taken into the head's frame each frame, so a tilted head sends the tears sideways. A drop too small for the
slope sticks (a bead that dries); it loses volume to its trail; it follows an earlier wet trail it meets (real tears take
the same path again) and two drops that meet run on as one. Under the jaw or the chin (the surface facing down below the
mouth, or the jaw's edge) it hangs a moment and falls: one of the engine's drops (render/bodyDrips.js, through
`fig.tearOut` and `drainTears`: the scene's in render/bodyWeatherFx.js, the Rig stage's own). The trails shine, a
little darker, and dry over `trail.dry` s. Close rung only (rig.js `updateFace` at level 2); mid and far heads keep
the painted track (`uFL.z`), at no new cost. The eyes' wetness and red for the eye's own shader are named:
`FaceAnim.eyeWet`, `FaceAnim.lidRed` (the lid rims are reddened on the skin by `uFL.w`, as before).

**Blushing** (face.json `blush`; `FaceAnim` `E[0]`, uniform `uFE.x`). The blood under the skin: the cheeks most, then
the ears, the nose, a little of the neck and throat (below the jaw, on the body's skin or the head's), a multiply by the
haemoglobin's tint, the amount less on a darker skin (`blush.dark`, FEAT-352: it was too weak to see). The skin model (skinA6) has no haemoglobin map, so it is this tint on
the skin's colour, beside effort's flush (`uFM.z`). It rises over `rise` s, fades over `fall` s and comes and goes by
`wave` every `period` s while it lasts.

**Frowning** (operator/faceWrinkles.js, face.json `wrinkles.brows`): the brow action units each line the forehead their
own way. The frontalis: the inner brows raised (AU1, `B[0] > 0`) line its middle and bow its lines up there (the worried
omega, `arch`), the outer (AU2, `B[1] > 0`) its sides, each a `spread` of the other's. The corrugator (AU4, the brows
drawn down: `B[0] < 0`, or the ICT head's `browDown` shape through `uWrk.w`): the frown's upright lines, a second pair
leaning out beside the first. The procerus: short level lines across the nose's root.

**Age's wrinkles** (the input WP-FACESHAPE's age writes): `ageWrinkles` 0..1 (`setLife({ ageWrinkles })`, an agent's
`looks.ageWrinkles` through `lifeOf`; `FaceAnim` `E[1]`, `uFE.y`) is added to the age the wrinkles read
(`wrinkleAge`: his looks' age past 0.35 and the sculpt's own) and deepens each line by `wrinkles.age.deeper`.

### Sticking out the tongue, and a sneeze (FEAT-457)

Three emotions the user asked for (WP-TONGUESNEEZE, round 381), in the one table (`src/files/rules/faceLife.json`
emotions), so every reader takes them by name: human.html's Facial expressions buttons (`&expr=tongue`), the Rig's
face test, a man's `e.expression`, a film's or game script's `feel`, a clip's emotion keys, the assistant's
`listEmotions` (`once: true` for the sneeze; in full its tongue, head and keys). The animals' emotions are not touched.

| Emotion | What the face does |
|---|---|
| `tongue` | sticking out the tongue: the jaw dropped (0.5), the lower lip down, the brows a little up; the tongue out over the lower lip, its tip down (`tongue`: out 1.6, up -0.35) |
| `teasing` | the same played: the eyes squeezed (squint 0.85, the lids half down), a grin round the tongue, the cheeks raised, the tongue a little to his left (side 0.25), the head tilted (`head`: roll 0.2 rad, his left ear to his left shoulder) |
| `sneeze` | played once and back (`once`): the build-up (0 to 1.12 s: the eyes narrowing, the nostrils flaring, the brows up, the mouth opening on the breath in, the head drawn back up to 0.28 rad, the trunk a little back), the sneeze (1.28 s: the eyes shut, the nose wrinkled, the mouth open, the head thrown forward 0.38 rad, the trunk forward 0.28 rad; its sound, the sneeze's own, started at 0.7 s so its burst falls at about 1.25 s), the recovery (to 2.8 s: the eyes a little red, the face back to what it was) |

- **The tongue** an emotion holds out (`tongue`: `out`, `up`, `side`; ranges in faceEmotions.json `tongue`) is laid
  over speech's and a tongue motion's by the emotion's share of the face (`FaceAnim.T`, `R`). `out` past 1 reaches on
  out of the mouth (the sculpted head's tongue and the ICT head's, faceRig.js `tongueAt`: its tip forward about 28 mm
  a unit, the ICT tongue kept over the lower lip, `ictTongueOn`). No shader changed. Detail by distance: the tongue
  is drawn close up only (the face's level 2, the close rung's ICT head); further out the jaw and the face's pose show it.
- **The head** an emotion turns (`head`: [yaw, pitch, roll] rad, faceEmotions.json `head.range`) is laid over his look
  by its share (`FaceAnim.head`, operator/rig.js `turnHead`: not eased again, within the neck's limits), close up.
- **A time-based emotion** (`once`: its keys `t`, the pose's channels, `life`, `shapes`, `head`, `lean`; `dur`;
  `sound`; faceLife.json `once` its follow, fade, the trunk's lean shares) is played once over whatever the face shows
  (`FaceAnim.playOnce(name, amount)`) and the face goes back to it: `setFaceState('sneeze')` (by name: when none of it
  plays), a man's state as it comes (`e.expression`, his `feel`), `feel('sneeze')`, a clip's key; its keys eased one
  to the next (smoothstep), its shapes added by its weight (operator/faceShapes.js `actS`, `actW`). Its face close up
  (level 2), its head and the trunk's lean (`FaceAnim.lean`: the spine and the chest about his side, as the wind's
  lean) from the blinking level (1) up, nothing further out (level 0 lets it go). Its sound is a cue
  (`FaceAnim.takeCue()` → `{ vocal }`): human.html plays it (`faceLab.sound(kind)`), and in a scene render/enemies.js
  plays it at his distance's speech volume (unplaced: see [known limitations](../known-limitations.md)).
- **The sneeze's own sound** ([FEAT-468](../../plans/PLAN.md#feat-468), WP-PEOPLEREAL, the user's 856; audio/voice.js
  `sneeze`, a vocal recipe): two short breaths in ("ah, ah"), the burst (a noise "tsh" ~0.55 s in) and a voiced "choo"
  falling off; about 0.9 s. faceLife.json `sneeze.once.sound` starts it at 0.7 s.
- **Sneeze into the elbow** (human.html's Body expressions 🤧, `&arm=sneeze`, `faceLab.arm('sneezeR')`;
  src/files/rules/humanPose.json `arms.sneezeR`): the sneeze on the face, the right arm brought up by the IK (the forearm
  across in front of his face, the crook of the elbow before his mouth and nose) from 0.55 s, the head turned into it,
  held through the sneeze and let down from 2.15 s; then the arms and head as they were (ui/humanPose.js `armOnce`,
  `armOnceAt`: the IK's `w.hands` over the clip's arm, `armOnceHead`).
- **By his handedness** (FEAT-468, the user's 856): the elbow is his writing hand's. `handedArm(id, fig)`
  (ui/humanPose.js) swaps an arm for its mirror (humanPose.json `handed`: `sneezeR` → `sneezeL`) for a left-hander:
  `fig.handed` ('L' or 'R'), else his kit's `gear.hand` ('left'), else right. human.html: `&arm=sneeze&handed=left`,
  `faceLab.handed('left')`.

### The face answering

WP-FACELIFE (AAA-1, 2026-12-30): four ways the face at the close-up answers what goes on around him. The numbers are in
`src/files/rules/faceAnswer.json` and `src/files/rules/eyes.json` (`pupil.emotion`). The logic is in
`src/operator/faceAnswer.js`, `src/operator/eyeLife.js` (`pupilArousal`) and `src/audio/voiceTap.js`.

- **Pupils that answer.** The light at his eyes and the focus already set the pupil (FEAT-348: bright light narrows it,
  dark widens it, eased: narrowing in 0.3 s, widening in 2.5 s). Now fear, anger, pain, a fright (surprise), a shout,
  strain, crying and worry widen it as well. Each emotion's share of the face (`FaceAnim.ew`, eased as the expression
  is) times its mm (`pupil.emotion.mm`) is added to what the light asks for. The sum is at most `max` mm and the pupil
  stays within `min..max`. It widens by `tau` (0.7 s) while aroused. The look slider (`face.pupilRatio`) scales the
  result as before. Both heads draw the pupil from the same uniform (`uEyP`, operator/eyeShade.js `eyPupilK`; WebGPU:
  render/tslFace.js). The ICT head's baked 55 shapes are the 53 ARKit-style ones plus `cheekRaiser_L/R`. None of them
  moves the pupil (tools/authoring/ictHead.mjs `EXPRESSIONS`), so the ICT eye's pupil is the shader's, driven the same way.
- **A sad face that reads.** `sad` (faceLife.json) is clearer: the inner brows higher (0.92) and the outer ones lower,
  the corners further down (-0.82), the lids heavier (0.38, more with the eyes down), the lips pressed a little. On the
  ICT head, the chin raised more (`mouthShrugLower` 0.45), the frown deeper and the brows drawn together a little
  (`browDown`). `crying` stays the deeper version. test/fixtures/emotionWeightsGolden.json has sad's entries computed
  again; every other emotion is unchanged.
- **The mouth from the voice's sound.** While his voice plays through WebAudio, an AnalyserNode taps it before the
  distance's gain (`tapVoice`): the SoundScape's vocal sounds (audio/sound.js `vocal`, keyed by his voice's object, the
  one render/enemies.js `voiceToFace` gives his face), human.html's vocal sounds and sound files. Each frame his face
  (level 2 only) reads the loudness (RMS dB between `floor` and `ceil`) and four bands' shares (`soundFeatures`). It
  eases them (`easeSound`: up in 25 ms, down in 90 ms) and weighs each viseme by how near the shares are to its own
  centre (`soundMouth`). The jaw opens with the loudness, and the visemes' channels are blended. On the ICT head the two
  weightiest visemes' own shapes are crossfaded. If a line's spelling is going too, the jaw is 70 % the sound's and the
  other channels 35 % (`blendMouth`, `blend`). The sound alone moves the mouth when there is no spelling, and the
  spelling alone when there is no sound. The browser's speech synthesis (the spoken lines) has no audio graph, so those
  lines are still lip-synced from their spelling.
- **A recorded line's track** (WP-LIPAUDIO). The same features read offline from a WAV (`audio/lipAudio.js`
  `lipTrackFromAudio`) give a track of viseme keys that needs no sound to play: `figure.say(track)` (`FaceAnim.speak`
  plays a `{ dur, keys }` as it is, once; each key's `amp` sets its jaw). See
  [lip sync from a recording](../lip-sync-and-lip-reading-tools.md#7-lip-sync-from-a-recording-wp-lipaudio).
- **A person's speech kept with him** (WP-LIPSYNC2). human.html's face tab (emotions) has 🗣 Speech from a recording:
  a recording, its words, an emotion over the line, previewed on every figure with its sound and kept with the person
  bound as `agent.speech` (its sound, words, mouth keys, emotion track; `ui/speechLab.js`). See
  [speech kept with the rigged object](../lip-sync-and-lip-reading-tools.md#8-speech-kept-with-the-rigged-object-wp-lipsync2).
- **Expressions toward whom he faces.** `answerOf(e)` reads the one he faces: whom he is told to look at
  (`lookAtWho`), talks to (`talkingTo`), aims at (`aimAt`) or targets (`target`), within `near` m. The file's rules are
  read in order and the first that holds wins:
  - his own wounds (`e.wounds`, bleeding, pain over `painMin`): pain 0.55;
  - a beast: fear 0.9;
  - an enemy (ai/sides.js `hostile`): anger at his courage (`e.courage`, else from ai/experience.js `nerveOf` and his
    aggression) at or over 0.5, else fear, 0.75;
  - one of his own down or dead: sad 0.85;
  - a friend: joy 0.3, a slight smile.

  `faceStateOf` carries it as `answer`. `expressionOf` shows it only where nothing stronger holds (dead, asleep, hurt,
  shouting, fire coming in, surprise, disgust, a fight, strain, crying, a mood). It eases in, and back to calm, by
  `toward.ease` (1.6 /s).

On human.html: `&vocal=laugh` (and the 🔊 menu) plays a vocal sound in a voice through WebAudio, his mouth following its
sound. `&spell=0` uses the sound alone. `faceLab.hearFile(url, text)` does the same with a sound file. `&answer=hostile|coward|friend|friendDown|wounded|beast`
(and the 🧑‍🤝‍🧑 menu) shows his answer to a made-up meeting. With `&expr=fear` the read-out's pupil mm is larger than
with `&expr=calm` under the same light.

### Skin and goosebumps

His skin by the rung (`uSkM.z`: 1 none, 2 baked colours, 3 the fine detail; 0, unset, all of it): pores, a scar's and a
bruise's relief and goosebumps at the close rung only.

Light on skin (operator/shader.js, every rung and tier, a few instructions a light): where the surface is skin the
direct diffuse is wrapped round the terminator per channel, red the furthest (the shape of pre-integrated scattering
without its table), its red lit by the normal before the relief, and the ambient occlusion is warmer on skin. At the
close rung the pores are small pits (larger on the nose and cheeks, rougher and darker in them) with the skin's
criss-cross of fine lines, the highlight broader where they are too fine to see. A6 replaced the wrap with a
pre-integrated table and added two specular lobes, pores by region and the separable SSS: [skin and eyes](#skin-and-eyes-feat-341).
- **Bruises** (`bruisesOf`: where he was hurt, `e.wounds` by zone, fresh from his last hit and yellowing over ten
  minutes; his looks' `bruises`) use the scars' free slots (a width < 0: a soft blotch, red-purple to yellow-green by
  age). The slots are four, shared with scars. Close combat's black eye and split lip use the same slots (FEAT-476):
  [marks on the face](weather-and-harm.md#marks-on-the-face).
- **Goosebumps**: his chill (sim/bodyWeather.js `chillOf`, `st.chill`: the air as it feels on him, wind chill and wet
  skin colder, less his warmth, eased over half a minute) or fear raise the follicles on his bare trunk, arms and legs in
  small bumps, the skin paler and bluish, the fine hairs up (a little fuzz in the sheen); close rung only.

### Skin and eyes (FEAT-341)

The AAA roadmap's step A6 ([the plan](../../plans/history/AAA-plan.md)), on the ICT head and the figure's skin, in the
operator's one program (no new material: `src/operator/skinA6.js` splices its chunks into `operator/shader.js`'s and
`operator/garment.js`'s at named anchors, and a missing anchor throws in `test/skinA6.test.js`). Its numbers:
`src/files/rules/skin.json`; its switches by tier: render/quality.js `figureLadder` `skinShade`, `eyeShade`, `sss`,
read at run time through one shared uniform (`uA6`: a tier change is a number, never a shader). Procedural only (the
plan's decision D4: no Lee Perry-Smith scan; the separable SSS written from the paper, no code of its authors').

**The audit (2026-12-24), before A6:**

| A6 asks for | Before FEAT-341 | FEAT-341 |
|---|---|---|
| Pre-integrated diffuse | The GJ wrap (shader.js `SKIN_LIGHT`): the direct diffuse wrapped round the terminator per channel, red the furthest, red lit by the normal before the relief; no table, no curvature | A table made in JS from the skin's diffusion profile (Penner: by N.L and curvature, 64 × 32, 8 KB), each ICT head vertex's curvature baked from the mesh (`aCurv`, 1/m; 14/m on a mesh without it); red still the normal before the relief. The wrap kept at `skinShade` 0 |
| Dual-lobe specular | One GGX lobe | Two on skin: the skin's roughness × 0.78 and × 1.45, mixed 82/18 |
| Region detail normals (pores) | Procedural pits all over (1100 cells a metre) and larger ones on the nose and cheeks, the skin's criss-cross of fine lines, at the close rung | Kept, and pores by region at the close rung: forehead, cheeks, nose, chin, each its share of fine (1700/m) and coarse (950/m) pits from a 3D cell pattern and its depth; faded where finer than the pixel |
| Wrinkle maps by expression | Done (FEAT-287, FEAT-290, `operator/faceWrinkles.js`): forehead, crow's feet, nasolabial, frown; by the pose's brows, corners, upper lip and squint, faint at rest by age | By the face's action units per side (WP-FACEFOLDS, `foldAUs`, `foldWeights`: at the close rung his own ICT head's shapes as mixed, the brow raisers, the brow lowerer, the cheek raiser, the smile, the upper lip and the nose wrinkler, each side its own; the nose wrinkler's lines across the bridge): [folds by the action units](age-and-skin.md#folds-by-the-expressions-action-units-wp-facefolds) |
| Separable SSS on high and ultra | None | `render/skinSSS.js`: two passes after the scene (across, then down), in the game view's chain (inserted from render/view.js, render/post.js untouched) and in the editor stage's frame (render/stage.js: the Rig, the bench's rig shots, the labs; the scene then drawn into a linear multisampled target and tone mapped by three's output pass; human.html too, drawn by the editor stage's view), the skin's pixels taken NaN as 0 and at most `sss.clamp` (FEAT-352: one bad pixel was spread into a black box), the skin's pixels marked in the alpha by the program while the pass is on, its kernel from the profile (17 taps high, 25 ultra), a neighbour off the skin or deeper than 8 mm not taken |
| The eye | The eyeball (`eyeSurf`): iris fibres, collarette, crypts, a limbal ring, the sclera's veins; the lids' shade on the ball (every tier) and the eye-occlusion shell, tear line and caruncle at the close eye (high and ultra, close rung); one roughness (0.06); no refraction | `eyeShade` 1: the cornea's sharp highlight over the iris (0.03) and the sclera's broader (0.11), the limbal ring darker as the eye turns away; 2: the iris refracted through the cornea (a parallax by the view's angle, 2.2 mm deep at its middle, none at its edge, mapped to uv by the surface's own derivatives), the lids' occlusion on the ball's reflections at every rung, a wet line along the lower lid; (WP-EYES2, FEAT-494, medium and up) the key light on it: the sclera's scattering, the iris's caustic, the lashes' shadow ([the eyes](eyes.md#the-key-light-on-the-eye-wp-eyes2-feat-494-point-6)) |
| MakeHuman's eyes | Their texture's cornea patch drawn opaque over the iris (a clear shell in MakeHuman) | Their own material patched (`mhEyeShader`): the cornea shell left out, the iris refracted and the cornea's highlight as the head's own eyes' |

**By tier** (`figureLadder`):

| tier | skinShade | eyeShade | sss | what it adds | its cost (estimated; measured on the GPU by the lead) |
|---|---|---|---|---|---|
| ultra | 3 | 2 | 25 | all of it; SSS 25 taps | two full-screen passes (a pixel off the skin one tap each; a skin pixel 25), ~0.6–1 ms at 1440p with a face filling the frame |
| high | 3 | 2 | 17 | all of it; SSS 17 taps | the same, 17 taps: ~0.4–0.7 ms at 1080p close up |
| medium | 3 | 2 | 0 | pre-integrated, two lobes, pores by region, the eye's refraction; no SSS | a table lookup (two taps) and one GGX more a light a skin pixel; two 8-tap cell patterns a face pixel at the close rung; a few derivatives an eye pixel |
| low | 2 | 1 | 0 | pre-integrated, two lobes; the eye's highlight and ring | as medium without the pores and the refraction (the close rung's skin is colours only at low) |
| lowest | 1 | 0 | 0 | pre-integrated only | a table lookup a light a skin pixel (the wrap's cost, about) |

The program grows by the A6 functions and, per light, the second lobe and the table's two taps: its compile on D3D
(ANGLE) is the thing to watch (it was ~40–50 s from a cold cache; the program key is now `operator-v26`: WP-SIGHT's haze and arcus on the eyeball).

**The bench** (rig-face, Ines bare-headed, every tier): ultra and high softer skin at the shadow's edge and under the
nose, the light's red bleed at the jaw and ears, pores by region on the forehead, nose and cheeks, a sharper highlight on
the eyes with the iris seen through the cornea, a wet line on the lower lids; medium the same without the SSS's softness
(the shadow's edge from the table only); low the table and two lobes (no pores at its close rung, the eyes' highlight
and ring); lowest the table alone, nearly as before.

**The highlight, the light through the ears, the body's curvature (WP-SKIN7, 2026-12-26):**

- **The highlight kept out of the blur.** The SSS used to blur the skin's light as drawn, its specular too: the
  highlight went soft and the skin looked waxy. Now, while the pass is on, the program writes into a skin pixel's alpha
  minus its specular's share of its colour (`A6_MASK`: by luminance, `totalSpecular` over the colour, at least
  `sss.specMin`, at most 1; a NaN gives the least). The across blur takes each skin pixel's colour × (1 − share), so the
  highlight is not spread; the down blur is drawn with a blend, `out = blurred − frame × frame's alpha`, i.e. the blurred
  diffuse plus the share × the pixel's own colour, sharp, read from the frame where it still is. There is no specular
  target, no third draw, and no second program: both blurs are the same material, blended both ways (across as one/zero),
  only the blend's factors change between them (three's program key depends on whether a material is normal-blended, not
  on its factors). The share's hue is the pixel's own (one number a pixel goes through the alpha), its brightness the
  specular's. Off the skin the down blur discards, so the frame's own alpha is kept as it was. In the editor stage's
  multisampled frame a silhouette pixel with a strong highlight can count as skin while one of its samples is not; that
  sample then gets the blur less its own colour × its alpha (tone mapping clamps it; seen as a faint dark sample on such
  edges, if at all).
- **Light through the thin parts** (`skin.json transmission`). Each vertex's thinness is baked from the mesh
  (`bakeThin`): the distance to the nearest vertex of the same part behind it (against its normal, within a cone) whose
  normal faces the other way, such as the ear's back or a nostril's inside; 1 at 4 mm or less, 0 at 14 mm or more.
  Vertices of another part (the eyes, lashes and teeth behind the lids and lips) do not count. In the light, per direct
  light on skin at every tier: thinness × max(V·−(L + N·0.35), 0)³ × 1.4 × a red tint (1, 0.24, 0.1), added to the
  diffuse's light, then tinted by the skin's albedo and blurred by the SSS. The light is the shadowed one: a thin part's
  own shadow is within the map's bias, and the head's shadow keeps the lids and lips (thin over the eye and the mouth)
  from glowing with the sun behind him. On the ICT head the ear's helix and lobe are thin (the concha lies against the
  skull: not), and a little of the nostrils' wings (the mesh has shallow nostrils). 27 cells of 14 mm a vertex: 7–40 ms
  a mesh in node, once a sculpt.
- **The body's own curvature.** His own meshes (the bare body, the clothed body, the legs, the sculpted face, the hands:
  rig.js `geometryOf`, `SKIN_PARTS`) bake their curvature and thinness (`bakeSkin`) as the ICT head does, once a
  sculpt (`d.skinA6`), instead of taking the 14/m fallback: the fingers, the ears and the knuckles are curved more and
  scatter more, the trunk less. Garments in those meshes are baked too but never read (they are not skin).
- `aCurv` is now two numbers a vertex (curvature, thinness): `attribute vec2 aCurv`. A mesh with one number a vertex
  still works (its thinness reads 0).
- **The table's row at the vertex** (WP-GPUNECKHAIR): the curvature's row in the pre-integrated table (the fallback for
  a mesh without it, clamped, scaled to the texel centres) is worked out once a vertex (skinA6.js `A6_VERT`,
  `a6CurvRow`; vCurv.x carries the row) and not again in each light's `a6PreInt`. The bake is within 0.5..`cMax`
  already, so the row is linear in it between the vertices: the same look. The kit writes the fallback's row
  (`A6_CURV0`). WebGPU the same (render/tslSkin.js `curvRow` in the figure's packed varying, `preInt` by the row).
- **Cost.** The figure's program grows by 432 characters (fragment +434: `a6Tr`, the call in the light, the mask's share;
  vertex −2), about 0.2 % of its ~200 k; the SSS program by 153. No program added (`test/rigPrograms.test.js` within its
  ceilings). Per frame: the blend on the down blur's skin pixels; per light a skin pixel a normalize, a dot and a pow.

**Not done here:** the stand-in shown while the program compiles draws none of it; the WebGPU path
(`render/tslMaterials.js`) had none of it (since: the light, both lobes and the light through by WP-WGPU3C, render/tslSkin.js;
the SSS by WP-SKIN8, below); the transmission's look and the highlight's sharpness are not yet seen on the
bench (human.html close-ups, an ear against a back light).

**Files:** `src/operator/skinA6.js`, `src/render/skinSSS.js`, `src/files/rules/skin.json`, `test/skinA6.test.js`; touched
(WP-SKIN7 too: `rig.js` `geometryOf`, `ictHead.js` `bakeSkin`):
`src/operator/shader.js` (the splices, `aCurv`, the uniforms), `src/operator/ictHead.js` (the curvature bake, the
wrinkles' weights), `src/operator/rig.js` (`ictMeshOn`: the head's `uWrk`), `src/operator/mhEyesTeeth.js`,
`src/render/view.js` (`installSkinSSS`), `src/render/stage.js` (`draw`: `stageSkinSSS`), `src/render/quality.js` (`figureLadder`).

**The eyes' own life** (FEAT-348: the pupil by the light and the focus, vergence, a lazy eye, tiredness, the iris by
seed, the cornea's scene reflection, the inner corner): [eyes.md](eyes.md).

### The SSS on WebGPU and the chest's seam (WP-SKIN8)

AAA-2's last items (round 252, 2026-12-30). Its audit: the dual specular lobe was in on both paths (WebGL operator/skinA6.js
`SPEC_A6`, FEAT-341; WebGPU render/tslSkin.js `skinDirect`, WP-WGPU3C: the skin's roughness × `specular.lobe0` 0.78 and ×
`lobe1` 1.45, mixed 82/18; kept as tuned, not the 0.3/0.6 of the brief), and so was the light through the thin parts (WebGL
`a6Tr`, WP-SKIN7; WebGPU `transmit`, the same `transmission` numbers and the same baked thinness, `aCurv.y`: the ears' helix and
lobe, the nostrils' wings, the lids, the webs between the fingers). Left were the SSS on WebGPU and the chest's seam.

- **The SSS on WebGPU** (`src/render/tslSkinSSS.js`): render/skinSSS.js's blur on three's node chain, its kernel
  (`sssKernel`) and `skin.json sss` numbers, on the tiers whose `figureLadder.sss` has a kernel (high 17, ultra 25; none on
  medium, low, lowest). The scene's pass gets one output more, `skinSpec` (half float, cleared to 0): the figure's node
  material (render/tslMaterials.js sets `userData.skinSSS`) writes its specular light (three's `totalSpecular`, both lobes
  and the indirect's) and its skin mask; every other material 0. Then three passes: *prep* (a tap a pixel: the colour less
  the specular, at most `sss.clamp`, and the skin's depth, -1 off it), *across* into a target of its own and *down* inline,
  each the kernel's taps only where the middle is skin, a neighbour off the skin or deeper than `sss.follow` giving the
  middle's colour; out the blurred diffuse plus the specular, sharp (the highlight kept out of the blur, as WebGL's
  WP-SKIN7). In the game view's chain (render/nodePost.js: after the scene, before the specular occlusion, the SSR, the fog
  and the TAA; drawn into a target when the SSR follows, which samples it) and in the editor stage on WebGPU (render/stage.js
  `skinSSSDraw`: human.html, the Rig, the bench's rig shots; a `RenderPipeline` of its own, the scene pass, the blur, the
  renderer's tone mapping; only while the canvas is the view's size, else drawn plain as before). Its cost: two half-float
  targets the frame's size and one MRT output; a pixel off the skin three taps, a skin pixel 1 + 2 × the kernel. The
  figure's own program gains no uniform and no texture (test/webgpuUniformLimit.test.js); each blur's fragment three
  small uniforms. Not as WebGL: a hair card drawn over the skin writes 0 to `skinSpec` (no blend on that output), so a
  half-covered pixel under a card's edge is left sharp; the NaN guard is a clamp (WGSL has no isnan).
- **The chest's seam** (`src/operator/skinSeam.js` `seamShade`, `skin.json seam`): the ICT head's neck goes into the body at
  the neck's foot. Both meshes' skin is drawn by the same function (garment.js `skinSurf`; the same tone, noise on the same
  rest places, the same roughness), but each mesh baked its own inputs: the head's normals from its own triangles (the foot
  upright where the chest slopes forward and the trapezius up), its curvature at its open edge (a boundary's curvature high:
  the table's red brighter along the line) and one occlusion for the whole skin where the body's is baked. That drew a soft
  line across the upper chest and shoulders. Now, where the head is built on a body (ictHead.js `ictRest`, after its
  bake), each head skin vertex at or below the body's top there (by angle, as `seamSkin`: higher where the body goes on up
  round the neck) takes the nearest body skin vertex's (aId 1) normal, curvature, thinness and occlusion, eased to none
  `seam.band` (3 cm) above the top and whole within `seam.reach × seam.near` of the body, none at `reach` (3 cm); a body
  normal facing away (`seam.facing`) not taken. Never near the body's own neck where the head covers it (the bare body
  under clothes: skin over `seam.neckOver` above the top within `seam.neckR` of the neck's axis): no seam is seen there, and
  the neck's cover is measured along the head's normals (test/neckSeam.test.js: the armoury knight's covered neck went
  2.64 cm through the head's in a nod with the normals eased there). Only normals, aCurv and aAO change; never a position,
  a skin weight or the index. The body gives them through rig.js `ictSpec` (`seamOf`: its normal, aCurv,
  aAO). The expression shapes add their normals' deltas to these rest normals (`IctHead.mix`), so they hold as he talks;
  both drawing paths read the same geometry. Once a head and body (the rest head is shared per identity and body).

**Files:** `src/render/tslSkinSSS.js`, `src/operator/skinSeam.js`, `src/files/rules/skin.json` (`seam`), `test/skin8.test.js`;
touched: `src/render/nodePost.js` (the `sss` step, `passPlan`), `src/render/tslMaterials.js` (the figure's `userData.skinSSS`),
`src/render/stage.js` (`skinSSSDraw`, the WebGPU modules' load), `src/operator/ictHead.js` (`ictRest`), `src/operator/rig.js`
(`ictSpec`, `seamOf`).

### The skin's micro-detail map (WP-SKINMAPS, FEAT-494)

Next to MetaHuman-class heads the skin read as smooth: its shader read no texture map at all. The pores were
procedural cells and noise, and the ICT head's vertices are about 6 mm apart. This package puts a real map under the
existing shading. The pre-integrated diffuse, the two lobes, the wrinkles and the SSS are unchanged.

**The map.** `assets/textures/skinDetail/detail.png` is 1024², RGB and linear, and it tiles both ways. Its channels:
r the height (0.5 is the mean; pores and furrows lie below it), g the cavity (how far a texel lies below the texels
round it), b the change in roughness. The map is baked, not fetched. A search on 2026-12-31 found no human skin set
under plain CC0:

- ShareTextures' "Human Skin" sets are under a "custom CC0-based license". It forbids "asset redistribution … as part
  of collections" without written permission and "automated downloads". So the sets are not vendored.
- Poly Haven and ambientCG have no skin set.

`node scripts/bakeSkinDetail.mjs` models the skin's surface and bakes it into the map. The model has the furrows
round small plateaus in two sizes, wavy, each groove with its own depth and width. It has one pore in most cells of a
32-cell grid, each pore a small, elongated pit with its own size, depth and angle. It also has a fine grain and a
faint large swell. The bake is CC0 (the folder's own LICENSE). It is listed in `assets/CREDITS.md`. One tile is
32 pores across: about 2 cm at the face's scale.

**In the shader** (`operator/skinA6.js`: `a6Tri`, `a6Map`, `a6Face`). The map is projected three ways on the skin at
rest: `vObj`, the bind pose, or for the ICT head its rest position. So the pattern moves with the skin and does not
swim. The three projections are blended by the normal at rest. That is a new varying, `vNr`, set in A6's vertex
chunk; the kit's program sets it too. The reads use `textureGrad` with the derivatives of `vObj` that `surf()` takes
before its branches, because a gradient operation inside a branch broke the D3D compile once (WP-FIGCOMPILE).

The map's effects:

- its height goes into `sh`, the bump the rest of the skin's relief uses;
- its cavity darkens the colour a little and lessens the specular (`sOil`);
- its b channel changes the roughness.

A second, larger octave (`octave`: × 0.383, offset) is mixed in by each region's share, so the tiling does not show.
It also gives the larger pores on the nose.

On the face the regions are the pores' own ellipses (forehead, cheeks, nose, chin; `a6Rw` is now shared with
`a6Pores`). Each region has its own scale, depth and octave share. The rest of the head (temples, ears, the head's
neck) takes the `base` numbers, and the lips are left out. The body's bare skin takes `body`. The hands share `body`:
there is no hand region of its own yet. All the numbers are in `src/files/rules/skin.json` `detail`.

**When it is on.** `uA6.w` holds the map's octaves. It is 0 unless skinShade is 3 and the map has loaded. It is 1 on
medium (no SSS pass) and 2 on high and ultra. Per figure, the map shows at the close rung only (`uSkM.z`, the pores'
`cr`). Per pixel, it fades where its pores are finer than the pixel (`aF(s × fade)`). Where the map is on, the
procedural pores step aside: `a6Pores` and skinSurf's body pores, nose pores and cheek pores. Where it is off (low
tiers, other rungs, before the load, node) every new path sits behind `uA6.w > .5`, so the program gives the old
result exactly. The procedural pores stay as the fallback.

**WebGPU.** `render/tslSkin.js` has `skinMap` and `faceMap`, the same reads through TSL's `texture().grad()` and
`normalGeometry`. `tslFace.js` calls `faceMap` after `regionPores`, and `tslFigure.js` calls `skinMap` on the body's
bare skin. The procedural pores step aside there too. The rest point's screen derivatives the reads use (`tsl_pgOx`,
`tsl_pgOy` in tslFigure.js, `tsl_fgOx`, `tsl_fgOy` in tslFace.js, with the face's eye-refraction `tsl_dp1`..`tsl_du2`)
are declared and then assigned at the fragment's top, before any branch (WP-WGSLDERIV): a TSL variable that is never
assigned is only its value and is written where it is first read, which put their `dpdx` inside the skin's branch, and
WGSL allows derivatives only in uniform control flow. The values are the same; `test/wgpu3f.test.js` checks the head's
WGSL for any derivative or implicit-gradient read under a branch.

**The cost.** The map adds one sampler, `uSkD`: the figure's program goes from 7 to 8 samplers (its own: 5 to 6 with
three's environment, dfgLUT and bones; within `textureUnits.json` heaviestOwn 11). It adds three reads a skin pixel,
six with the second octave, and only at the close rung. The fragment's text grows by about 930 characters: the size
budget in `test/bodyFix.test.js`, `ageSkin.test.js` and `handSkin.test.js` goes from 88 000 to 89 000.

**Not done.**

- The pores do not deepen or stretch with the expression. The wrinkles' weights (`uWrk`) are per fold, not per
  region, so a cheap tie-in was not found.
- There is only the 1K file: no 2K rung by tier.
- The MakeHuman skins' colour transfer is not done. The route: MakeHuman's Skins 01/02 are CC0 diffuse maps on
  MakeHuman's uv. The ICT head has a MakeHuman fit (the head folder's `mh/fit.json`, `operator/mhEyesTeeth.js`). Bake
  offline, per ICT vertex: the MakeHuman uv at the fitted point, the skin's low-pass colour there, divided by its mean.
  That gives a 512² tint on a planar head projection (the ICT head has no skin uv), multiplied into the tone so that
  every skin colour keeps working.
- `skinDetailMap()` returns the texture's handle. WP-DISPLACE measured its height at the refined head's vertex spacing and
  found it invisible there, so the vertex stage does not read it ([the close head refined](#the-close-head-refined-wp-displace)).

**Files:** `scripts/bakeSkinDetail.mjs`, `assets/textures/skinDetail/` (detail.png, LICENSE), `src/operator/skinA6.js`,
`src/files/rules/skin.json` (`detail`), `src/render/tslSkin.js`, `src/render/tslFace.js`, `src/render/tslFigure.js`,
`src/operator/shader.js` (the kit's `vNr`), `test/skinMaps.test.js`.

### Jewellery and the sitter

- **Jewellery** (`looks.jewellery`: necklace, chain, earrings, studs, ring, ringR, a bracelet, nose, brow and lip
  piercings; `looks.metal` gold or silver): 📦 library objects on his bones (the kit's own necklace, earrings and ring; a
  chain, studs, a bracelet and the piercings their own: operator/kitGear.js `wearJewellery`), their metal his looks',
  drawn at the close rung only, no shadow ([worn objects](clothes-and-kit.md#worn-objects-at-attach-points)); and the head
  jewellery library's models (FEAT-368: many earrings, ear, nose, brow and lip piercings, on the ICT head's skin; rings
  on any finger's segment that bend with it, necklaces, bracelets and arm bands; `looks.metal` also steel, brass or bronze: [jewellery as a library](clothes-and-kit.md#jewellery-as-a-library-feat-368)).
- **A sitter** (public/library/models/portrait.json, the `portrait` object; sim/acts.js's 'pose' act): a man who stands for his portrait,
  facing where he is told, going through his expressions in turn, saying his lines in his own voice (events: heard, and
  seen on his lips), with freckles, jewellery, a blind eye, bruises, crying. The showcase `faceGallery` sets sitters out
  at the ladder's distances on a cold day.

**Use:** looks fields (`freckles`, `blindEye`, `blindKind`, `bruises`, `jewellery`, `metal`) in the Rig's Agent tab;
`e.expression`, `e.mood`, `e.startleAt`, `e.disgust` from scenes and AI; the showcase `faceGallery`; tier field
`figureLadder` in render/quality.js.
**Files:** `src/render/people.js` (`RUNG`, the ladder), `src/operator/faceAnim.js` (expressions, life, gaze, voice),
`src/operator/garment.js` (skin, tears, goosebumps in the fragment shader), `src/sim/bodyWeather.js` (`heat`,
`chillOf`), `src/operator/kitGear.js` (`wearJewellery`), `public/library/models/portrait.json` (`src/sim/portrait.js`) (the sitter).
History: [PLAN3 phase ET](../../plans/history/plan3-eo-ez.md#phase-et--one-ladder-for-a-human-faces-that-live-goosebumps-the-first-person-hands),
[PLAN3 phase EN](../../plans/history/plan3-ea-en.md#phase-en--a-voice-of-his-or-her-own)
