# Hair zones: where hair grows, painted

Where a person's hair grows is painted with a brush, not fixed by a formula. This covers a beard, a moustache, a goatee,
sideburns, the brows, the scalp's hairline and the short body hair on the chest, arms, armpits, legs, back and hands.
Each zone also has its own properties (length, density, clump, curl, lie, thickness, root darkening, colours). The same
brush works in the Rig, in 📦 Objects (any piece of a library object) and for the assistant. Hair that hangs (strands
and cards that move with the head and the wind) and the short body hair drawn by the skin's shader grow from the same
masks.

This page is the overview. The details sit in the sections it links to, in
[hair and faces](hair-and-faces.md) and [the body](body.md). Items FEAT-417 to FEAT-422; how it was planned and built
stage by stage is in [the history](../../plans/history/hair-growth-brushes.md). The limits are in
[known limitations](../known-limitations.md#hair-zones-feat-417-to-feat-422).

## What a zone is

A **zone** is one hair system: where it grows (its **mask**) and what grows there (its properties). A person's zones
are kept in his groom, `looks.groom.zones`; an object's in its groom entry's `zones`. `sim/groom.js normalizeGroom`
cleans them through `sim/hairMask.js normalizeZones`. A zone has a **base**, the generator that draws it:

| Base | Frame (cell) | Drawn by |
|---|---|---|
| `scalp` | head-local rest metres (3 mm) | the scalp's strands, clump cards, cap and short guides |
| `beard` | head-local (3 mm) | the beard's cards and shells (beard, moustache, goatee, sideburns, any face zone) |
| `brows` | head-local (3 mm) | the brows' cards |
| `body` | the figure's bind pose (8 mm) | the skin's body-hair paint and the body hair cards |
| `coat` | a creature's rest frame | an animal's coat ([one brush set for people and animals](hair-and-faces.md#one-brush-set-for-people-and-animals-the-head-tag-as-skin-wp-furbrush)) |

The frames and cells are in `src/files/rules/hairMask.json frames`; an object's zones use the object's own frame, each
with its own cell `h` (`objectHair.json cell`).

- **Built-in zones** (`hairMask.json builtIn`): `scalp`, `brows` and `beard` keep their formula (`scalpMask`,
  `browMask`, `ictBeardMask`) as the default. Their fields stay in `groom.regions`, so the zone holds only its mask. The
  body's built-in zones (`body`, `arms`, `chest`, `armpits`, `legs`, `back`, `hands`) default to the body hair's
  formulas and hold their own length, density, turn and colours.
- **Zones of the user's own** (any other name, at most `hairMask.json maxZones`) have no default: they grow only where
  they are painted, with their own fields over their base's.
- **Grow** at a point is `clamp(default + mask, 0, 1)` (`zoneGrow`). The mask is a signed delta: + grows, − bares.
  **Nothing painted changes nothing**: `growFn` gives the formula back as it is, and every generator then runs its old
  code, so its arrays are the same byte for byte.
- **Never on** the lips, the eyelids, the nostrils and the eyeballs (`hairMask.json exclude`, `excludedAt`,
  `eyeballAt`): painting there can only take hair away.

## The mask (FEAT-417)

`HairMask` (`src/sim/hairMask.js`, pure, no three.js) is a sparse grid of signed bytes in the zone's frame, sampled
trilinearly.

- **Strokes as data**: `{ pts, n, r, strength, falloff, op, depth, tube }`, made into dabs by `strokeDabs`. The ops are
  **grow**, **shave** and **erase** (back to the default, not bare). Each cell takes the most any dab of one stroke
  gives it, so a stroke does not build up. A dab is a disc under the brush where the normal is known and a ball without.
  A body limb can take a `tube`, a shell round the bone. Strokes mirror by the frame's x. One undo step per stroke.
- **Saved** as base64 runs, packed since WP-CROWDHAIR (version 2, lossless; a man's body masks on a coarser grid). A
  zone made from a preset is saved as a reference (`{ base, preset, amt, own? }`: `RefMask`, `asRef`), so a crowd of
  people shares one mask per preset ([the crowd's face and body hair](hair-and-faces.md#the-crowds-face-and-body-hair-by-reference-packed-by-quality-tier-wp-crowdhair)).
- **The keys**: the zones go into `groomKey` only when there are some, so an old groom's key is unchanged. The scalp
  zone's mask goes into `resolveGroom`'s `seedKey`: a painted hairline grows the guides anew, and the guides edited by
  hand are found again by their roots.

The format in full: [where hair grows, painted](hair-and-faces.md#where-hair-grows-painted-hair-zones-feat-417).

## The presets

Named areas in `hairMask.json presets` (`HAIR_PRESETS`), each a set of shapes made into a mask the way a stroke is:

- **Face**: goatee, soulPatch, chinstrap, sideburns, muttonChops, horseshoe, pencilMoustache, cheeks, neck.
- **Scalp**: recede, widowsPeak, lowHairline, undercut, shavedNape.
- **Brows**: unibrow, browSlitL/R.
- **Body**: chest, belly, back, shoulders, armpits, armpitL/R, upperArms, forearms, arms, armL/R, thighs, shins, legs,
  legL/R, handsBack.

A zone filled from a preset takes the preset's properties. The panel offers them as a starting mask, the assistant names
them, and the crowd draws them by weight.

## Hair that hangs, grown from a zone (FEAT-418)

The masks are read on the CPU when the hair's arrays are built. No shader changes for them, and no new mesh or draw.
The hook is `src/operator/hairZones.js`, with its numbers in `src/files/rules/hairZones.json`.

- **The face** (`paintedZones(G, base)`, `builtInGrow`, `ownGrow`): the beard's cards (`hairCards.js
  beardCardArrays`) grow one system per zone. Each system is rooted by its own grow and takes its counts from the beard's
  level table × its area against the full beard's. `mergeBeards` merges them level by level into one geometry: **one
  draw**, each level a prefix. The ICT head's beard shells (`ictBeardArrays`), the brows (`browCardArrays`) and the
  sculpted head's shells (`hairBuild.js faceRegions`, `shellArrays`, `zoneRegion`) take, at each point, the system
  growing most there (`strongestAt`). See [the face's hair grown from its zones](hair-and-faces.md#the-faces-hair-grown-from-its-zones-feat-418-stage-2a).
- **The scalp** (`scalpZoneSrc`): one wrapped src feeds every scalp generator (`strandArrays`, `clumpCardArrays`,
  `scalpCapArrays`, `shortGuideArrays`, the sculpted head's shells). The cap and the hair follow the same mask, so a
  receding hairline has neither cap nor roots there. An own zone wins a tie with the built-in scalp. The counts scale by
  the painted area (`scalpShare`). Only the close levels (`scalp.rootLevel`) look each root up. See
  [the scalp grown from its zones](hair-and-faces.md#the-scalp-grown-from-its-zones-feat-418-stage-2b).
- **Its properties**: `len`, `dens`, `clump`, `curl` and `lie` act as a groom region's do. `thick` scales the cards'
  width and `rootDark` darkens the roots' colour (`rootShade`). Both are baked into the attributes on the CPU, so WebGL
  and WebGPU draw them with no shader change. Since WP-FURBRUSH the built-in scalp, beard and brows have their own
  `thick` and `rootDark` too.
- **Longer face hair**: a beard zone's own length is 0–8 cm (`hairMask.json bases.beard.len`). Longer beards,
  moustaches and brows are grown with guide strands in 🧵 Strands
  ([face hair made longer with strands](hair-and-faces.md#face-hair-made-longer-with-strands-beards-moustaches-brows-wp-beardgroom)),
  and a long beard swings on chains of its own
  ([WP-HAIRCHAINS](hair-and-faces.md#a-fringe-a-bobs-sides-a-bun-and-a-long-beard-swinging-wp-hairchains)).

## Short body hair from the same mask (FEAT-420)

The body zones (base `body`, bind frame) are baked into one small texture laid out as the trace map's chart
(`sim/traceMap.js TR_CHART`). This is `src/operator/bodyHairMask.js` (pure), with its numbers in `bodyHair.json mask`:

- **256 × 128 RGBA8**: R the density's shape, G the armpits' patch, B the length, A the lie's turn in the skin's plane.
- **One shared default** (`defaultChart`): the old formulas baked at each texel's point (`chartPoints`), equal to
  `bhDensityAt` within a byte. A figure gets his own texture (`bakeChart`) only when his body zones change the chart
  (`bodyZonesKey`). `operator/bodyHairMaskFig.js bodyHairChartOn` hangs the right one on him at every rung.
- **The shader** reads it once, as the sampler `uBhM`, in `render/bodySkin.js bodyHair` (WebGL) and `render/tslBody.js
  bodyHairNode` (WebGPU). The chest, belly, back, armpit and limb formulas are gone from both programs. The region's
  amount (sex, age, growth: `sim/bodyHair.js bodyHairAmounts`) still multiplies it. The backs of the hands keep `bhHand`
  × the hands' tiles.
- **The cards** (`operator/bodyHairCards.js`, `chartDensity`) read the same chart bilinearly. None grow where a zone is
  shaved, and their length and lie follow the zone.

In full: [body hair where it is painted](body.md#body-hair-where-it-is-painted-feat-420).

### In the cold and wet (FEAT-421)

The chill that raises the goose bumps (`uSkM.w`: `sim/bodyWeather.js chillOf`/`chillStep`, or fear), less the region's
wet, raises the body hair too. It is 0 past the near rung, so it is detail by distance.

- **On the paint**: the strands are shorter along the lie, with more relief and fuzz (`bodyHair.json look.cold`). Wet
  plasters them flat (`look.cold.wetStretch`).
- **On the cards**: `uBhUp` turns each hair about its root towards `cards.coldTilt`. Each card is as wet as its own group
  (trunk, arms, legs, hands: `uBhWet`, `cardLayY`, `bhWetGroup`).
- **Both paths**, with no new vertex output. human.html `&cold[=0..1]`.

The head hair, the beard and the brows are not raised. In full: [body hair in the cold and wet](body.md#body-hair-in-the-cold-and-wet-feat-421).

## One brush, one panel (FEAT-419)

The brush is the groom's: the same ring, radius (`[` `]`), strength, falloff, mirror (on by default) and undo. It has
two kinds of its own, **🌱 Grow here** and **🪒 Shave**; Shift with either is **erase**. Each frame picks the point under
the mouse its own way:

- the head's zones: `rig/headBrush.js headPointAt` (the ICT head, else the sculpted head);
- the body's: the sculpt's pick (bind pose);
- an object's: the 📦 stage's pick;
- a creature's: its rest frame.

The groom's **hold mask** is separate: it protects cells from the other groom brushes and does not say where hair grows.

- **In the Rig** (`src/rig/hairZonePanel.js hairZoneBlock`, rules `hairZonePanel.json`): the **🌱 Where it grows**
  block sits in the ✂ Groom tab. It has the zones list (built-in and his own; Fill from a preset, ＋ New zone, rename,
  ✕, ↺ Zone default) and each zone's properties (length, density in strands per cm² by `strandsPerCm2`, clump, curl,
  lie, thickness, root darkness, turn, colours, flow). While the tool is on, the mask shows as points on his skin
  (green grown, red shaved). The 😀 Face tab's **🧔 Where hair grows** opens it on the beard. Strokes save into his looks
  as they end. See [painting where hair grows in the Rig](hair-and-faces.md#painting-where-hair-grows-in-the-rig-feat-419)
  and [the Rig](../editor/rig.md).
- **One undo history** across every groom step, and shaved hair that falls: [at the barber](hair-and-faces.md#at-the-barber-shaved-hair-falls-one-undo-history-wp-barber).
- **Animals** (dogs, cats, the fox, the hoofed beasts, the dog head object) get the same block on their coat:
  [one brush set for people and animals](hair-and-faces.md#one-brush-set-for-people-and-animals-the-head-tag-as-skin-wp-furbrush).

### On library objects (FEAT-422)

Any piece of a library object can grow hair, not only a hair piece. An object's groom keeps its zones in its own frame.
`objects/hairGroom.js objectHairFaces` gives each triangle the system growing most there (above `objectHair.json
minGrow`). A hair piece's whole piece is its built-in zone's default, and a zone of its own grows by its mask with its
own fields. A hair piece with nothing painted draws exactly as before. `objectHairOf` is what the 📦 stage and a placed
model (`render/importedModels.js`) draw.

The panel is **📦 Objects › Hair's 🌱 block** (`objects/panel.js drawHairZones`), with or without a hair piece: the zone,
🌱 and 🪒 on the stage's pick, size, strength, mirror (x, y, z, off), undo, redo, clear and a zone's own properties. A
zone grows only on the pieces its brush touched, never on the mouth, lips or lids (`objectHair.json bareSkin`). See
[Objects › Hair and Head](../editor/objects-editor.md#hair-and-head).

### The assistant

- `paintHair` paints a zone at presets, named spots or points, with shave, erase and mirror. `setHairZone` makes a zone,
  sets its properties, clears it or removes it. Both are in `editor/assistantTools.js`, the `body` group, and act through
  `editor/assistantAuthoring.js`.
- `listLooks` lists `hairZones`: the built-in zones, bases, ranges and presets.
- `paintObjectHair` (the `objectParts` group) paints a zone on a library object at named spots of a piece
  (`objectHair.json spots`: top, crown, chin, upperLip, jawL/R, cheekL/R, browL/R, nape…) or at points in its frame.

### human.html

- `&hairZone=<preset>[:shave|:grow],…` paints presets into his groom, for example `goatee`, `sideburns`, `cheeks:shave`,
  `recede` (with `&hair=short`), `chest:shave` and `armL:shave`.
- `&beard=<style>` sets his beard and `&cold[=0..1]` his chill.
- The bench reaches the zones through `faceLab.hairZones { set, paint, get }`.

## Budgets

- **The figure's fragment program** stays under 88 000 characters with at most 8 samplers of its own
  (`test/bodyFix.test.js`). The body-hair mask is one of them (`uBhM`). It replaced the formulas, so the program got
  shorter, and the cold costs one variable and three factors.
- **WebGPU**: no new vertex output (the cold rides in `vCard.z`) and no new uniform buffer (`test/gpuVaryings.test.js`).
- **Draws**: the face zones are one beard geometry, and the scalp's strands, cards and cap one geometry each, with the
  levels as prefixes. Painting adds no draw.
- **Saved size**: a goatee is about 2.8 kB and a chest about 11 kB unpacked. A preset by reference is a few bytes.
- **Rebuilds** while painting: the hair is grown again by the groom's key when a stroke ends (the Rig), or at most every
  `objectHair.json redrawMs` on an object. The body chart's bake takes a few tens of ms.

## Files and tests

**Files:** `src/sim/hairMask.js`, `src/files/rules/hairMask.json`, `src/sim/groom.js`, `src/operator/hairZones.js`,
`src/files/rules/hairZones.json`, `src/operator/hairCards.js`, `src/operator/hairStrands.js`, `src/operator/hairBuild.js`,
`src/operator/hairGroom.js`, `src/operator/bodyHairMask.js`, `src/operator/bodyHairMaskFig.js`,
`src/operator/bodyHairCards.js`, `src/operator/bodyHairFig.js`, `src/operator/hairCardMaterial.js`, `src/render/bodySkin.js`,
`src/render/tslBody.js`, `src/render/tslLook.js`, `src/files/rules/bodyHair.json`, `src/rig/hairZonePanel.js`,
`src/files/rules/hairZonePanel.json`, `src/rig/groomPanel.js`, `src/objects/hairGroom.js`, `src/objects/panel.js`,
`src/files/rules/objectHair.json`, `src/editor/assistantTools.js`, `src/editor/assistantAuthoring.js`,
`src/editor/assistantObjects.js`, `human.html`.

**Tests:** test/hairMask.test.js, test/hairZones.test.js, test/hairScalpZones.test.js, test/hairZonePanel.test.js,
test/bodyHairMask.test.js, test/bodyHairCold.test.js, test/objectHairZones.test.js, test/assistantObjects.test.js.
