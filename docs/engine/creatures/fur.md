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
shape: the sun's map is too coarse there for a fur's fringe). The coat's own shade (render/furShade.js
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
**Limits:** a beast's groom is its kind's coat's, not the animal's own (the template is shared); the merged
creatures take the rules' flow, not their entry's.
