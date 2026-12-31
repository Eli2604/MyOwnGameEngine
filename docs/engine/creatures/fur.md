# Fur

How the creatures' coats are drawn: the shells, the guard-hair cards over them, each kind's groom, the fur's
shadow and the wet highlight. The human hair is in [hair and faces](../people/hair-and-faces.md); the brushes
that groom a coat are in [grooming hair and a creature's coat](../people/hair-and-faces.md#grooming-hair-and-a-creatures-coat).
Numbers: `src/files/rules/fur.json` (this page), `src/files/rules/coats.json` (the cards' rungs),
`src/files/rules/shadows.json` (which tiers cast the cards' and the fur's shadow).

## Fur that holds up (WP-FUR)

AAA-10's fur half (the AAA roadmap's A14 nature step). Four things were wrong:

| Was | Now |
|---|---|
| A groomed dog's coat looked patchy, with shaggy pale columns on its legs | The legs' hair 0.3 of the body's (was 0.5), its colour the flank's with 6 % of the belly's (was 30 %) in the body's shade, its locks barely clumped; the merged coat's locks half as big and less pulled; every coat's strands lie along the body by region (the legs' down the leg), the cards on a leg too (they stood back off it) |
| The hair and fur cast no shadow of their own | On high and ultra the shells cast as drawn (out along the groom's length and lean, dithered by how far out); an ape's and a monkey's hair, which cast none, casts there too; below those tiers the body's own shape. The skin under the strands darker at the root (the hoofed beasts', the others had it), the strands deep in the coat on its side away from the sun darker |
| Hoofed beasts, the fox, apes and monkeys had no groom of their own | Each kind's groom in its library entry: per region its length, density, clump, curl, lie, the colours at the root and the tip, a pattern (a boar's tipped bristles), and its `groomFlow` (the way the coat lies); their shells draw it (the cards already did) |
| The wet highlight could glare on a beard | The wet gloss 1 + 2 × wet capped at 1.6 (was up to 3), on every hair and coat (a beard's, a man's hair cards', the WebGPU port's) |

### Each kind's groom

A creature's coat is its library entry's (`public/library/objects/creatures/animals/<kind>/entry.json`):

- `coats.<coat>.groom.regions`: trunk, leg, head, tail, muzzle, mane, pale; each `len` (m), `dens`, `clump`,
  `curl`, `lie` (0 straight out, 1 flat along the flow), `root` and `tip` colours, `pattern`. The guard-hair cards
  read them (sim/coatCards.js) and, now, the shells.
- `groomFlow`: the way the coat lies by region in the creature's rest frame (+z its nose, +y up), over the defaults in
  `fur.json` `flow` (the body back to the tail, the legs down, the head back over the poll, the mane down the neck).

The hide's shells (render/beasts.js: horse, cattle, sheep, goat, deer, boar, fox) and the apes' and monkeys' hair
(render/apes.js, render/monkeys.js: chimpanzee, gorilla, capuchin, langur, macaque) take per vertex
(sim/kindGroom.js `hideGroom`):

- the **length**: the region's groom length over the mean of its body file's own hair there (the variation within a
  region the body's: a horse's short face, its longer neck), kept within `hide.lenMin`..`lenMax`; the body's own long
  hair (a mane, a tail: `aHair.z` over `hide.long`) as it is;
- the **density**: strands left out where it is thin;
- the **tip**: the groom's tip over its root by luminance (within `hide.tipMin`..`tipMax`; a tipped coat darker);
- the **flow**: the outer shells slide along the region's flow on the surface × its lie × `hide.lean`.

The dogs and the other merged creatures (cats, squirrels, rabbits) take the flow through their comb (render/furGroom.js
`applyCreatureGroom`: the brushes' comb plus the flow × lie). Their breed's or species' base groom (sim/groom.js
`groomBase`) has each region's length and clump from `fur.json` `parts`.

The tests (test/fur.test.js) hold every listed kind to a groom of its own (`kindGroomGaps`: trunk, legs and head
each with a length, a density and colours, and a flow). The goat's coat (WP-GOAT) is coarse guard hair in locks:
[goats](land-animals.md#goats).

### The fur's shadow

render/furShadow.js: a coat's shell mesh gets a depth material placed as its colour pass places its shells
(`furShellDepth`); a shell past the skin dithered at `shadow.opacity` × (1 − how far out)^`shadow.fade` (the PCF and
the near cascade's PCSS average the dither into a soft, furry edge). The switch is the cards' (render/cardShadows.js
`setCardShadows`, the tier's `cards`): on high and ultra the shells', below them three's own depth (the body's
shape: the sun's map is too coarse there for a fur's fringe). The WebGPU path casts the same shapes by the ports' own
shadow nodes (WP-COATSHADOW: [shadows](../rendering/shadows.md#the-coats-furs-and-feathers-shadow-on-webgpu-wp-coatshadow)). The coat's own shade (render/furShade.js
`furSelfShadow`, after the lights): the direct light on a strand deep in the coat on its side away from the sun down to
`shadow.self`, and on the hoofed beasts the skin under resolved strands to `shadow.contact` at the root.

### Cost per tier

| Tier | Shells (dogs, cats / hoofed / apes / monkeys, nearest) | Coat cards (a creature / a frame) | The fur's shadow | Contact and self-shadow |
|---|---|---|---|---|
| ultra | 8 / 4–10 / 12 / 8 | 1600 / 9000 | the shells as drawn, dithered (each furred creature's shell mesh one more depth draw's fragments; apes and monkeys one more draw each) | in the shading (a few ALU a fragment) |
| high | 8 / 4–10 / 9 / 6 | 1100 / 4500 | as ultra | as ultra |
| medium | 8 / 4–10 / 6 / 4 | 500 / 1000 | the body's shape (no extra cost) | as ultra |
| low | 8 / 4–10 / 4 / 3 | none | the body's shape | as ultra |
| lowest | 8 / 4–10 / 2 / 2 | none | the body's shape | as ultra |

Farther off every kind draws fewer shells (the hoofed beasts half, then the hide alone past their middle level; the
dogs and cats fewer by `creatureLod`), the cards only near (`coats.json`). The hoofed beasts' shell counts are their
body files' (horse and cattle 4, deer 5, goat 6, boar 8, fox 9, sheep 10). The groom arrays are built once a kind's template
(shared by every animal of it), not a frame.

**Files:** `sim/kindGroom.js`, `render/furShadow.js`, `render/furShade.js`, `render/furGroom.js`,
`render/beasts.js`, `render/apes.js`, `render/monkeys.js`, `render/dogs.js`, `render/coatCards.js`,
`src/files/rules/fur.json`.
**Bench shots:** `pasture` (the hoofed beasts), `coats` (the wolves), the `teaser-*` shots with the rescue team's dog.
**Limits:** an animal's own groom is drawn over its kind's coat on the hoofed beasts and the fox only (WP-GROOM2,
below); the merged creatures take the rules' flow, not their entry's.

## A beast's own groom over its kind's coat (WP-GROOM2)

AAA-10's Left: a hoofed beast's or a fox's shells drew its kind's coat alone (the template's groom arrays, shared by
every animal of its kind), and its coat cards took the animal's own groom *instead of* its kind's coat (an own groom
that set only a longer trunk lost the coat's colours everywhere). Now both draw one groom:

- **By default its kind's coat**: its library entry's `coats.<coat>.groom` and `groomFlow`, as WP-FUR drew them.
- **Its own over it, field by field** (sim/kindGroom.js `beastGroom`): the animal's own groom (`a.groom`: a scene's
  animal params' `groom`, an agent's `animal.groom`, the Rig's brushes) sets only the fields it has: per region
  `len`, `dens`, `clump`, `curl`, `lie`, `root`, `tip`, `pattern`, `patCol`; its `flow` by region over the kind's
  `groomFlow` (sim/groom.js `normalizeGroom` keeps an animal's `flow`, or `groomFlow` by its entry's name); the
  brushes' grid its own where it has one, else the kind's. So a breed or one animal can differ (a shaggier trunk, pale
  socks, its hair lying another way) and keep everything else of its kind's coat.

| Example own groom | What it changes |
|---|---|
| `{ regions: { trunk: { len: 0.008 } } }` on a bay horse | its body's hair longer (2.5 × the coat's); its colours, lie and the legs', face's and mane's hair the bay coat's |
| `{ regions: { leg: { tip: '#f0e8d8' } } }` | the legs' tips pale (socks); nothing else |
| `{ flow: { trunk: [0, 1, 0] } }` | the body's hair leaning up, not back; its lengths and colours the coat's |

**The shells** (render/beasts.js `setBeastGroom`, at build and whenever `a.groom` changes, render/animals.js): no own
fields, the template's levels (shared, as before). With own fields, its hide's three levels as geometries of their own
that share every attribute of the template's (the hide, the skin, the shells' instances, the index) but `aKindG` and
`aKindF`, made from the merged groom by `hideGroom`. One set an own groom's key (`ownGroomKey`: its regions' fields and
its flow, not the brushes' grid, which the hide's shells do not read): every animal of a kind, coat and variant with the
same own fields shares it. The template keeps `fur.json` `own.cache` sets (24); past it the oldest leaves the cache, its
animals keeping theirs (never disposed: the attributes are the template's). render/coatTraceFx.js gives an own set's
levels the kind's coat-map texels too.

**The cards** (render/coatCards.js `creatureRegions(…, { overKind: true })` for a beast; `buildBeastCards` with its own
flow): the same merged regions; made again (`dropCoatCards`) when its groom changes. The dogs and the other merged
creatures keep their own groom instead of the coat (their coat shaders draw markings the groom's only come near, see
sim/groomPresets.js); the apes and monkeys draw their kind's coat (no own groom on them yet).

**Renderers:** WebGL draws the merged groom on the shells and the cards. On WebGPU the coat cards are ported
(`tsl:coat`) and read the same card geometry, so the merged regions; the hoofed beasts' and the fox's hide shells are
ported too (`tsl:beast`, WP-BEASTSHELL: [below](#the-hides-shells-on-webgpu-wp-beastshell)) and read the own set's
`aKindG` and `aKindF` as WebGL does; the apes' (`apes:144`) are not ported yet (three's node material of the same kind
there, no strands: gpuPath.json).

**The shipped animals:** none carries a groom of its own (the scenes' animals, the agents' `animal`: null), so every
shipped horse, cow, sheep, goat, deer, boar and fox looks as before; no bench shot should change.

**Files:** `sim/kindGroom.js` (`beastGroom`, `ownGroomKey`, `GROOM_FIELDS`), `sim/groom.js`, `render/beasts.js`,
`render/animals.js`, `render/coatCards.js`, `render/coatTraceFx.js`, `src/files/rules/fur.json` (`own`);
test/groom2.test.js.

## The hide's shells on WebGPU (WP-BEASTSHELL)

The hoofed beasts' and the fox's hide shells (render/beasts.js `hideMaterial`, 'beasts:1257') are drawn on the WebGPU
path by their TSL port, render/tslBeastShell.js `beastShellNode` (gpuPath.json `ported` tsl:beast), no longer as three's
plain node material (their colour, no strands). It mirrors the GLSL and reads the same uniforms (`userData.U`) and
attributes, so on WebGPU as on WebGL:

- **the groom**: each region's length (`aKindG.x`, the shells' length), density (`aKindG.y`, strands thinned) and tip
  (`aKindG.z`, the tips' shade) and its lie on the flow (`aKindF`, the shells' lean: `fur.json` `hide.lean`), the
  kind's coat's or an animal's own over it ([WP-GROOM2](#a-beasts-own-groom-over-its-kinds-coat-wp-groom2): its own
  levels' attributes, the same material); a region's clump, curl, pattern and patCol are drawn by the coat cards
  (`tsl:coat`), on both paths, not by the hide's shells;
- **the strands**: cut out of each shell by the look's density and curl, a mane's and long hair's cells drawn down,
  finer than a pixel no outer shells; a Holstein's patches, a dapple grey's dapples, an elephant's creases; each
  strand its own shade, the root darker; the bump on the surface's own normal;
- **the coat's map** (FEAT-197) at the vertex on a near one's own copy: stain, mud, sand, wet, snow;
- **the weather**: the season's coat longer and duller, wet darker and smoother, snow on what faces up; the coat's own
  shade (`shadow.self`, `shadow.contact`) by each directional light. The wet highlight's cap (`wet.max`) is the
  lobes' and the hide has none on either path: its wet is the roughness (0.3) and the darkening.

The numbers both paths read: `fur.json` `hideShell` (the winter coat's length, the droop, the sway, the strands'
stretch, cut and fineness, the strand's and the root's shade, the bump's scale); the GLSL draws as before. Its own
shadow shape on WebGPU since WP-COATSHADOW ([shadows](../rendering/shadows.md#the-coats-furs-and-feathers-shadow-on-webgpu-wp-coatshadow)). The apes' and monkeys' coat is ported since
([below](#the-apes-and-monkeys-coat-on-webgpu-wp-apeshell)), its helpers shared with this one.

**Files:** `render/tslBeastShell.js`, `render/tslFur.js` (its helpers shared), `render/tslMaterials.js`,
`render/beasts.js` (its numbers from the rules), `src/files/rules/gpuPath.json`, `src/files/rules/fur.json`
(`hideShell`); test/beastShellGpu.test.js. The WebGPU page: [the hoofed beasts' hide shells on
WebGPU](../rendering/renderer-core.md#the-hoofed-beasts-hide-shells-on-webgpu).

## The apes' and monkeys' coat on WebGPU (WP-APESHELL)

The apes' and monkeys' coat (render/apes.js `coatMaterial`, 'apes:144': one material for a gorilla's, a chimpanzee's,
a capuchin's, langur's and macaque's skin and its shells of hair, render/monkeys.js and render/dogHead.js too) is drawn
on the WebGPU path by its TSL port, render/tslApeShell.js `apeShellNode` (gpuPath.json `ported` tsl:ape), no longer
as three's plain node material (their colour, no strands, no eyes). It mirrors the GLSL and reads the same uniforms
(`userData.U`: `uDensity`, `uCoatWx`) and attributes (`aShell`, `aHair`, `aKindG`, `aKindF`), so on WebGPU as on WebGL:

- **the groom**: its kind's (render/apes.js `groomSculptFur`, sim/kindGroom.js `hideGroom`): each region's length
  (`aKindG.x`, the shells' length over the sculpt's own hair), density (`aKindG.y`, strands thinned) and tip
  (`aKindG.z`), its lie on the flow (`aKindF` × `fur.json` `hide.lean`); no hair where the sculpt is bare. A region's
  clump, curl, pattern and patCol are the coat cards' (`tsl:coat`) on both paths;
- **the hair**: in tufts (as fine as strands close to, each a lock of them further off: the cell doubled to stay over a
  pixel), each strand a thin cone cut out of its cell, the shorter ones ending below the outer shells, each its own
  shade lighter to its tip, evening out under a pixel; the hair's sheen (the physical material's) by its colour;
- **the skin**: the roots darker under the hair, bare skin leathery with fine creases across (on the surface's own
  normal, `surfaceNormalView`), an eye's pupil, iris and white, the roughness by class (an eye glassy, the mouth wet,
  the teeth dull, bare skin, hair matt);
- **the coat's map** (FEAT-243) at the vertex on a near one's own copy (render/coatTraceFx.js): stain, mud, sand, wet,
  snow; **the weather**: the season's coat duller, wet darker and smoother, snow on what faces up; the coat's own shade
  (`shadow.self`, no contact) by each directional light.

What it shares with the hoofed beasts' port (render/tslBeastShell.js, exported for it): the coat map's varyings
(`coatMapVaryings`), the bump on the surface's own normal (`bumpOn`), coatWeather and coatLook (`coatWeatherLook`)
and the light with the coat's own shade (`coatShadeLit`); and tslFur.js's hash and value noise (`fh`, `vn`).
WebGPU's limits: two vec4 varyings of its own (two more with the coat's map); nine vertex buffers (ten with the map's
`aCtUv`), packed by render/gpuVertexBuffers.js where over the device's; one texture (the coat's map, on a near one's
copy only).

The numbers: `fur.json` `apeShell` (the bare channel's classes, the shells' offset, the tufts, the strands' length,
cone, grain and shade, the skin's roots, the eye, the creases, the roughness by class, the sheen); the GLSL keeps its
text as it was (the WebGL goldens unchanged: test/apeShellGpu.test.js reads its lines against these values), its
sheen (render/apes.js `COAT_SHEEN`) read from there. Its own shadow shape on WebGPU since WP-COATSHADOW
([shadows](../rendering/shadows.md#the-coats-furs-and-feathers-shadow-on-webgpu-wp-coatshadow)). Left: an ape's or a monkey's own groom.

**Files:** `render/tslApeShell.js`, `render/tslBeastShell.js` (the shared helpers), `render/tslFur.js`,
`render/tslMaterials.js`, `render/apes.js` (`COAT_SHEEN` from the rules), `src/files/rules/gpuPath.json`,
`src/files/rules/fur.json` (`apeShell`); test/apeShellGpu.test.js. The WebGPU page: [the apes' and monkeys' coat
on WebGPU](../rendering/renderer-core.md#the-apes-and-monkeys-coat-on-webgpu).

## The fur close up (WP-HUMANLABFIX)

The lead's shot of human.html's dog under the head focus (round 357, FEAT-454): its coat blocky and square at that range,
and the head's shells (27 mm on a shepherd) over its eyes. Both fixed in the shells every coated creature shares
(render/furClose.js; the numbers `fur.json` `close` and `face`):

- **Round, tapered strands at the close rungs.** A shell's strand was a cell of the surface (4.5 mm on a dog), cut square
  where it ends: a column of squares close to. Now a pixel nearer than `close.near` (1.6 m), whose finer cell
  (`close.fine` × the coat's density) is over `close.px[1]` pixels, draws round strands: each a ball about a point
  jittered in its cell, sliced by the shell, its radius tapering to its tip (`taper`: a point, no square end), its rim
  dithered away (`soft`: a soft edge, smoothed by the TAA and the MSAA as an alpha would be, no sorting). Past
  `close.far` (2.6 m), or with the fine cell under `close.px[0]` pixels, the strands are the old cells, unchanged
  (cheap; the far goldens as they were); between, each pixel takes one or the other by a dither. By the pixel's own distance
  and size, so no Graphics switch: the detail rises as the camera closes in. In the dogs' shells (render/dogs.js, part by
  part and merged), the animals' (render/animals.js: cats, tigers, leopards, lions, squirrels, rabbits, mice) and the hoofed
  beasts' and the fox's hide shells (render/beasts.js), and their WebGPU ports (render/tslFur.js `furShellNode`,
  render/tslBeastShell.js); the apes' coat had its cone strands already.
- **The fur short round the eyes, the muzzle and the nose** (`shortFaceFur`, as a creature is built: render/dogs.js
  `buildDog`, render/animals.js's parted animals): each furred part's vertices carry their own share of the fur's length
  (`aFurK`), at its shortest (`face.min`) within `face.eye[0]` × an eye's radius of it and within `face.nose[0]` × the
  eyes' distance to the nose (the front-most fur near the eyes), full past `eye[1]` and `nose[1]`. The shells over the
  eyes lie flat: the eyes and the nose show. The merged fur (render/animals.js `mergeCreature`) takes it into its length
  (`aFurA.x`) and keeps it (`groomRest.face`): no coat card where the fur is shorter than `face.card`
  (render/coatCards.js `buildMergedCards`), so the cards do not stand over the eyes either.

WebGPU: the non-merged shells read `aFurK` (one vertex buffer more); the close cut uses the view position and the
screen's pixel, no varying of its own; its port is render/tslFur.js `furCloseTsl` (furClose.js is the WebGL path's too, which loads
no TSL). **Files:** `render/furClose.js`, `render/dogs.js`, `render/animals.js`,
`render/beasts.js`, `render/tslFur.js`, `render/tslBeastShell.js`, `render/coatCards.js`, `src/files/rules/fur.json`
(`close`, `face`); test/furClose.test.js.

## The fur that reads as fur close up (WP-FURCLOSE2)

The lead's shot after WP-HUMANLABFIX (round 360, FEAT-454; human.html?head=dog under the head focus, about 1.1 m, WebGL): the
eyes and the nose showed, but the coat still read as a mosaic of dithered square cells, its outline stair-stepped with no
fringe of hairs against the background. What made it so, and what each now does (render/furClose.js, render/coatCards.js;
the numbers `fur.json` `close` and `fringe`), for every shell coat: the dogs', the cats', the big cats', the small animals',
the hoofed beasts' and the fox's, on WebGL and WebGPU:

- **The rung chosen pixel by pixel.** The close strands and the old square cells were interleaved by a still per-pixel
  dither between `close.near` and `close.far` and between `close.px[0]` and `px[1]`: at 1.1 m the fine cell is about two
  pixels, so the whole head sat in that band, a speckle of both cuts. Now each old cell (a whole strand's place) takes one
  rung or the other by its own hash, and likewise the fine strands or the old cell's one round strand; the fine cells are
  a whole number of the old ones (`close.fine` 2), so no strand is cut straight by a neighbour's choice.
- **The undercoat a flat colour a cell.** The first shell (never cut) was shaded by each 4.5 mm cell's hash: a square
  mosaic seen between the strands. At the close rung it is a soft mottle (`close.mottle`, a smooth noise) in the strands'
  shade (`close.ao[0]`).
- **Hard edges with no alpha to coverage and a still dither.** Each strand's coverage is worked out from its distance over
  the pixel's size (at least `close.soft` of its radius), its last `close.tip` of length fading: where the target being drawn
  into has samples (the editor stage's MSAA target on high and ultra, an antialiased canvas) it is the fragment's alpha with
  alpha to coverage (`furCloseMaterial`: the material's `alphaToCoverage`, the shared `uFcAa` set before each draw,
  `furCloseAa`, as the hair cards' `cardMsaa`); elsewhere it is cut against a dither that moves each frame under the TAA
  (VEL_OUT), whose history resolves it into a soft edge. The WebGPU path has no MSAA: a still dither there (render/tslFur.js
  `furCloseTsl`, an opaque cut-out).
- **No strand shading.** Each strand from `close.ao[0]` at its root to 1 at `ao[1]` of the shells (root occlusion), darker to
  its rim by `close.round` (a round strand, not a flat disc). The parted coats (human.html's dog, render/dogs.js `buildDog`
  unmerged; the parted animals) now have the merged coat's highlight along the strand too (render/furShade.js
  FUR_FRAG_LIGHT, its tangent the shells' own way: `close.kk`); on WebGPU `furLit` with that way carried to the view.
- **Too few shells for the outline.** Every coat's shells are built with `close.shells.between` more between each two
  (`shellPlaces`: the first n where they were, so the far rungs draw what they drew), all of them drawn within
  `close.shells.near` of the eye (`shellsAt`: render/dogs.js DogRenderer, render/animals.js AnimalRenderer; the hoofed
  beasts a fourth level of their hide's, `F.setClose`): a dog's 8 become 15, a horse's 4 become 7, close up only.
- **No fringe against the background.** Fins (render/coatCards.js `coatFinGeometry`): a strip of strands standing out of each
  edge of the furred surface, `fringe.len` × the fur's length, rooted `fringe.rise` into the coat and leaning `fringe.lean`
  along its way, its strands `fringe.spacing` apart. They are drawn with the coat cards' material (a fin's `aCu.z` over
  1.5), which shows a fin only where the surface turns away from the eye (1 − |n·v| over `fringe.sil`) and within
  `fringe.near`, gone by `fringe.far`; the mesh hidden past it (no cost further off), no shadow of its own. A merged dog's or
  animal's fins come with its coat cards (`buildMergedCards`: skinned on its skeleton, its fur material's colour by part,
  `userData.finColour`, and the groom's paint; the way its cards lie); a hoofed beast's or a fox's over its hide's edges,
  shared by its template as its cards (`buildBeastCards`); human.html's parted dog its parts' own (`buildPartFins`, their
  colours again with the coat's: `recolourPartFins`). The rung (`CoatCardRung`) shows them with the cards within
  `fringe.far`.
- **The cards' strands hard and flat.** The coat cards' strands (and the fins') are soft the same way (their coverage
  across by their width over the pixel, `fringe.soft` at least, and along to the tip), darker at the root (`fringe.ao`) and
  lit along the strand (two lobes, `fringe.kk`, along the card's direction on the screen); on WebGPU render/tslLook.js
  `coatCardNode` (cut against a still dither, the lobes in its light).

By the pixel's own distance and size and by the creature's distance, so no Graphics switch: the detail rises as the camera
closes in, the far rungs as they were. The program keys bumped (`dog-fur-v4`, `dog-fur-merged-v5`, `animal-fur-v3`,
`animal-fur-merged-v5`, `beast-hide-v7`, `coat-card-v2`). Limits: [known limitations](../known-limitations.md).
**Files:** `render/furClose.js`, `render/coatCards.js`, `render/dogs.js`, `render/animals.js`, `render/beasts.js`,
`render/tslFur.js`, `render/tslBeastShell.js`, `render/tslLook.js`, `ui/humanLabCreature.js`, `human.html`,
`src/files/rules/fur.json` (`close`, `fringe`); test/furClose2.test.js.

## The fringe combed with the coat and the short coat (WP-FURCLOSE3)

The lead's shot after WP-FURCLOSE2 (round 362, FEAT-454; human.html?head=dog under the head focus, about 1.1 m, WebGL): the
mosaic was gone and the coat read as fur, but the outline's fringe stood straight out like static (pale, near white, stiff
and long: a halo of bristles), and the muzzle read as a grey cylinder with a grid on it. What made each so, and what each
now does (the numbers `fur.json` `fringe`, `short` and `nose`), for every coat with fins and shells: the dogs', the cats',
the big cats', the small animals', the hoofed beasts' and the fox's, on WebGL and WebGPU, at the close rung only:

- **The fringe stood out along the normal.** A fin's strands went out from the edge along its normal leaning a little to
  the coat's way (fringe.lean 0.6 of a way that was itself mostly the normal: the parted dog's was the normal drooping).
  Now (render/coatCards.js `finWay`) the coat's way is laid on the surface (its part along the normal taken out) and
  rises off it by `fringe.lift` only: combed with the groom, down and back. The parted dog's fins (`buildPartFins`) take
  the coat's way by their part (`fur.json` `flow`: the trunk's back to the tail, the legs' down, the head's over the poll,
  the muzzle's back from the nose) turned from the creature's rest frame into each part's own; a merged creature's and a
  hide's their cards' way as before, now laid on the surface.
- **Pale and stiff.** A fin at the outline is seen edge on: its normal (the surface's there) at right angles to the view,
  so its grazing sheen and the sky's reflection lit it near white, and its highlight along the strand was the cards'.
  Now its shading normal is turned towards the eye by `fringe.face` and its highlight × `fringe.shine`: it takes the coat's
  colour there (the shells' under it, by part and normal, as before), darker at the root (`fringe.ao`).
- **Long and thick.** `fringe.len` 1 → 0.55 of the fur's length, rooted deeper (`rise`), its strands closer
  (`spacing`) and thinner (`width` × the cards'), their last `fringe.tip` fading out (soft tips). Still only where the
  surface turns away from the eye (`sil`), within `near`, gone by `far`.
- **The muzzle's grid.** The cause: short strands seen end on. The muzzle's fur is a quarter of the body's and shorter
  still near the nose (`face`: down to 12 %, about 1.3 mm on a shepherd), so its shells lie on top of each other and
  barely droop; each strand, a round dot in its cell on a lattice with little jitter (`close.jitter`) aligned with the
  part's axes, shows end on as a dot, each cell its own shade: rows and columns of dots down a cylinder, a grid; the dark
  mask, under the highlight along the strand on every dot, read grey. Not the undercoat's mottle (a smooth noise since WP-FURCLOSE2) and not a UV
  problem (the shells use the part's position, no UVs). Now **the short coat** (render/furClose.js `furCloseGlsl`'s L,
  render/tslFur.js `furCloseTsl`'s port; `fur.json` `short`): where the fur there (each shader's own length: the parted
  coats' uFur × aFurK, the merged coats' groomed length, a hide's hair) is under `short.len[0]` the close rung draws a fine
  grain (two octaves of smooth noise at `short.grain` × the coat's density, about 1.1 mm cells on a dog), each shell covering
  where the grain is over its threshold (`short.cover`, nearly all of it at the root, a few tufts at the tips), soft by
  the pixel, the strand's shade the grain's, the root's shade by the shell: dense short fur that follows the muzzle's shape,
  no lattice. Over `len[1]` the round strands as they were; between, by a smooth noise (no squares). A groom's thinning
  goes by the grain's cells there (no square holes). With these numbers it is a dog's muzzle and round its eyes, a cat's
  legs, a mouse, and a horse's, a deer's and a cow's sleek coat; not a shepherd's or a cat's body.
- **The nose a plain dark sphere.** It shared the eyes' plain dark material. Now (render/dogs.js `noseLeather`, as the dog
  is built) the library's leather (render/materials.js `'leather'`: its pebbled cells and creases, the oil glossier in
  patches) in the same colour, at `nose.scale` × the layer's tile (cells about 1.4 mm), `nose.rough`: a slight sheen.
  The textured leather is the tiers' with the PBR library's maps on cloth and leather (render/quality.js `materials.maps`
  2); below, a plain leather of that colour and roughness. WP-ANIMALTOOLS (FEAT-466, the triage's 832): the same code
  (render/noseLeather.js `noseLeather(F, species)`) gives the cats', the big cats' and the small animals' (squirrel, rabbit,
  mouse) noses their leather as they are built (render/animals.js `buildParted`), each species' `nose.species` scale and
  rough over the dog's (a cat's cells finer, a mouse's finest); its nose the front-most plain part of its head that is not
  an eye, a pupil, its tongue or teeth (`findNose`). A species not named keeps its plain nose.
  WP-ANIMALFIX (FEAT-466, the user's rule: detail by distance): the leather is drawn at the close rungs only
  (`nose.lodMax` 1: the creatures' rungs, render/animals.js `animalLod`, close and near; the dogs' the same). It was one
  draw of its own a merged creature at every rung, crowds of small animals included. `noseLeather` keeps the nose's plain
  material on a twin of it (`F.noseFar`, a child of the nose, never drawn unmerged); merged (render/animals.js
  `mergeCreature`) the twin goes with the plain parts (no draw of its own) and the leather is its own draw (`F.noseMesh`).
  `noseLeatherLod(F, rung)` (the animals' and the dogs' renderers, each rung change): up to `lodMax` the leather drawn and
  the twin's bone at nothing; past it the leather's draw hidden and the twin at its scale (a draw fewer far off). Unmerged:
  the nose's material swapped. A Rig stand-in is at rung 0 (the leather).

The far rungs as they were (the far goldens unchanged): the short coat is in the close rung's branch, and the fins are
drawn only within `fringe.far`. The program keys bumped (`dog-fur-v5`, `dog-fur-merged-v6`, `animal-fur-v4`,
`animal-fur-merged-v6`, `beast-hide-v8`, `coat-card-v3`); the WebGPU ports are node graphs (no key). WebGPU: the fur's
length rides in a varying's free component (the parted shells' vB.w, a merged dog's vE.x; a merged animal's vFurA.x ×
vGroom.x, a hide's vHair.x), no new varying; the fins' normal from `surfaceNormalView()`. Limits: [known
limitations](../known-limitations.md). **Files:** `render/coatCards.js`, `render/furClose.js`, `render/dogs.js`,
`render/animals.js`, `render/beasts.js`, `render/tslFur.js`, `render/tslBeastShell.js`, `render/tslLook.js`
(`coatCardNode`), `src/files/rules/fur.json` (`fringe`, `short`, `nose`); test/furClose3.test.js.

## The cats' stripes to the outline, the hide lit along the strand (WP-ONELOOK)

FEAT-469, round 399 (the user's rules: one look, each tier visibly different). Two gaps between the coats closed, on
WebGL and WebGPU alike, with no Graphics switch.

**A cat's stripes and spots on its cards and fins.** A tabby's mackerel stripes, a tiger's stripes and a leopard's
rosettes were drawn by the shells only. The guard-hair cards and the fringe's fins over them took the coat's plain
colour, so the pattern stopped short of the outline. Now the pattern is one function, `coatStripe` and `coatBelly` in
render/furShade.js `COAT_PATTERN_GLSL` (ported as render/tslLook.js `coatStripeTsl`, `coatBellyTsl`). Three things call
it:

- the merged and parted shells (render/animals.js `furMaterial`, render/tslFur.js `furShellNode`);
- the cards over a merged cat;
- the fins along its outline.

The card material for a cat is `coatCardMaterial(10 + pattern, stripe colour)` (render/coatCards.js `catPatternOf`). Its
cards' and fins' vertices carry the shells' own inputs as `aCq`: the part plus 10 × its axis, the part's normal's y, its
scale and its offset along the body. The pattern is read at the card's own place in its part's frame, the shells' frame,
and stays off the pale belly. So a tiger's stripes run on through its cards and fins to the silhouette. The dogs have no
pattern, so their cards and fins are as before (no `aCq`). The hoofed beasts' Holstein patches and dapples were on
their cards and fins already. The WebGPU port reads `aCq` only on a cat's material: one varying more there, within the
16 the tests check. Program keys: `animal-fur-v5`, `animal-fur-merged-v7`, `coat-card-v4`.

**The hoofed beasts' and the fox's shells lit along the strand.** Their hide (render/beasts.js `hideMaterial`, WebGPU
render/tslBeastShell.js) now gets the other coats' highlight: furShade.js `FUR_FRAG_LIGHT`'s two Kajiya-Kay lobes and the
backlight through the strands (tslGroom.js `furLit` on WebGPU). The hide's sheen is kept. The numbers are per species in
fur.json `hideKK`:

- a horse's sleek coat: sharp and bright;
- deer, cattle, goat and boar: in between;
- a sheep's wool: barely a lobe, but its backlit fuzz;
- the fox: like the dogs';
- the elephant's bare hide: none.

The strand's way is the shells' own: out along the normal and the kind's flow (`fur.json hide.lean`), skinned (GLSL
`furVertTan`). On WebGPU it is packed with the groom's tip into one varying and carried to the view through the surface's
own map (tslGroom.js `strandTangent`), so there are no more varyings. Its wet, sharper and glossier highlight is the
weather's (`uCoatWx`) or the near one's own coat map, capped as every coat's (fur.json `wet`).

Detail by distance: where the strands resolve, close up, the lobes are full. Where they are finer than a pixel (the coat
seen whole, further off), they drop to `hideKK.far` (35 %). Program key `beast-hide-v9`.

Limits: [known limitations](../known-limitations.md). **Files:** `render/furShade.js` (`COAT_PATTERN_GLSL`,
`furFragLight`), `render/animals.js`, `render/coatCards.js`, `render/beasts.js`, `render/tslLook.js`, `render/tslFur.js`,
`render/tslBeastShell.js`, `src/files/rules/fur.json` (`hideKK`); test/oneLook.test.js.

## No stipple, no hatching close up (WP-ANIMALHEADS)

FEAT-470 stage 1, round 403 (the lead's shots: the cat's head stippled in the Rig's head close-up; the horse's neck and
shoulder, `/?mode=rig&pick=sp:horse&closeUp=animalBody&quality=high`, a stippled, pixel-stepped hatching and hard white
curved lines, there before WP-ONELOOK too). The causes found, and what changed, on WebGL and WebGPU alike, by the
rung and the pixel (no Graphics switch):

- **Strands and grain finer than a pixel drawn as a fraction.** The close rung's round strands and the short coat's
  grain give each pixel a coverage. Where a strand's cell or the grain's is under a pixel, that coverage is a fraction
  everywhere (about a half). Alpha to coverage draws that as its fixed pattern (a hatching on the stage's MSAA target);
  the dither draws it as a stipple. A horse's body framed whole is at that size. Now an old (coarse) cell under
  `close.minPx` pixels takes the far cut: its outer shells go as it gets finer, an even, sleek coat with no fraction.
  Where the short coat's grain is under `short.minPx` pixels its shells up to `short.solid` of the fur are drawn whole
  (the grain only their shade) and those over it go. Between, each old cell goes one way or the other by its hash, as
  the rungs do. render/furClose.js `furCloseGlsl`, render/tslFur.js `furCloseTsl`.
- **Short strands seen end on.** At the cat's head close-up a strand's cell is several pixels. Its strands stood out of
  the skin (the comb's lean only half its height), so seen from the front each was a dot. Now at the close rung a merged
  coat's shells slide further along its comb by `close.lie` × the comb (the coat's flow on the skin): its strands lie
  along the coat as streaks. It acts fully where the fur is under `close.lieLen[0]` m and not at all over `lieLen[1]`
  (long fur hangs in locks as it did). It acts within `close.near` of the creature, and not at all past `close.far`.
  render/furGroom.js `groomOffset` (the shadow's depth too), render/tslFur.js.
- **The hide's relief by the screen derivative of its height.** A sleek coat's bump had three parts: the muscle's swell;
  the coat's lie (0.0012 m at 140 cells a metre); and veins (0.0009 m over a crest 0.04 of the noise wide). It was × 60
  and tilted the normal by `dFdx` of the height. That derivative is one value each 2 × 2 pixels (the steps), and its
  slopes of 5 to 20 lit every vein's crest as a hard white line and the lie as a hatching. Now the relief's slope is
  worked out in the hide's rest frame (a value noise with its own derivative, `vnD`). It is carried to the screen by
  the rest point's derivatives, which are smooth across a triangle, and capped (`hideShell.relief`: `swell`, `lie`,
  `vein`, `aa`, `slopeMax`). The lie is 30 times lower and the veins broader and lower. render/beasts.js `RELIEF_GLSL`,
  render/tslBeastShell.js `vnD`, `reliefGrad`. The elephant's creases are as they were.
- **The highlight stepped where a shell goes.** Where the strands are finer than a pixel the outer shells go one by one
  along curves. The highlight along the strand, × the shell's height, stepped at each: a lit line. Now its height is the
  tips' there (`hideKK.even`).

Program keys: `animal-fur-v6`, `animal-fur-merged-v8`, `dog-fur-v6`, `dog-fur-merged-v7`, `beast-hide-v10`,
`fur-depth-*-v2`. The dogs' coats take the same cut and lie (one code), so their close shots change a little too.
Limits: [known limitations](../known-limitations.md). **Files:** `render/furClose.js`, `render/furGroom.js`,
`render/tslFur.js`, `render/beasts.js`, `render/tslBeastShell.js`, `src/files/rules/fur.json` (`close.minPx`, `close.lie`,
`close.lieLen`, `short.minPx`, `short.solid`, `hideShell.relief`, `hideKK.even`); test/animalHeads.test.js.
