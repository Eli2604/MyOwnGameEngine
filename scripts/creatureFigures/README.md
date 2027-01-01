# Creature figures: made from the code they replaced, and checked against it

FEAT-200 (PLAN3 GY) turned the creatures built by code into figures of parts (`figure.glb` beside each 📦 library
object, read by src/render/partFigures.js; the format is src/objects/figureFile.js). These scripts made those files
and checked the new readers against the old builders, so a figure can be made again (a fix in an old builder, a new
attribute) and a reader change checked.

The comparison scripts (`cmp*.mjs`) were removed on 2026-12-30: every figure had been checked against its old builder. They are in git history before that date; the rows below still describe them. The `make*.mjs` scripts stay, to make a figure again.

The old builders are deleted from src/. `lib.mjs oldModule(rev, path)` takes one from git at the revision before its
deletion and writes it under `old/<rev>/` (git-ignored), its relative imports pointed at the repo's files as they are
now. Each script names its revision (`REV=` overrides it).

| script | what | old code at |
|---|---|---|
| `capture.mjs` | the capture: a build at size 1 and 2 → a variant (its node tree, places ∝ size, materials as descriptions, handles; a length growing with the size kept as `{ l: [at 0, per unit] }`); geometries shared by content; `write` makes the glb | – |
| `makeBirds.mjs <outDir> [species…]` | a bird's figure a species, a variant a coat and sex | `c380a42c^` render/animals.js |
| `makeSnakes.mjs <outDir>` | the adder's and grass snake's | `c380a42c^` |
| `makePhoenix.mjs <out.glb>` | the phoenix (its feathers' seeds from `mulberry32(20261217)`: the file the same each run) | `fe62ce64^` render/phoenix.js |
| `cmpBirds.mjs <species…>` | birds and snakes: every coat (and a nonsense one), both sexes, three sizes, eleven acts | `c380a42c^` |
| `cmpAnimals.mjs <species…>` | cats, squirrel, rabbit, mouse: every coat, three sizes, nine acts | `c7ab3e65^` |
| `cmpDogs.mjs` | every breed, three sizes, five acts | `c7ab3e65^` render/dogs.js (+ animals.js) |
| `cmpPhoenix.mjs` | four acts, the feathers' seeds, the wing tips | `fe62ce64^` |
| `makeSpider.mjs <out.glb>` | the giant spider: each part's geometry once (carapace, abdomen, chelicera, fang, eye, the four leg segments near and far, the cocoon), the eyes' places and segments' profiles in its data | `af7ba84b` render/giantSpider.js |
| `cmpSpider.mjs` | the spider from its figure: near, mid, far, fangs, wrapping, dead, legs moved; every instance's every vertex (to the bit) | `af7ba84b` |
| `makePrimates.mjs <outDir>` | the apes' and monkeys' figures as sculpt prims (a file a species, a variant a build: its numbers, rest, prims, face); the mesher meshes them | `0a7d1c00` render/apeAnatomy.js, monkeyAnatomy.js |
| `cmpPrimates.mjs [--quick]` | every ape and monkey build sculpted from its figure against the old anatomy at five grids (1, 1.6, 2.2, 4.2, 8.4): every array of the sculpt and the rest to the bit | `0a7d1c00` (+ creatureSculpt.js) |
| `makeDragon.mjs <outDir>` | the dragon's figure: its head, feet, legs and wings captured from the old renderer at k = 1 and 2 (a part once, at size 1), the body's fixed tables (rings, uv, shade, line, glow, radius, fins, crest) and the wings' membrane | `0a7d1c00` render/dragon.js |
| `cmpDragon.mjs` | a bronze dragon on the ground and a koi one in the air (k 0.956), 24 poses through the sim, every mesh's world vertices, colours, uv (where a map reads them), glow and triangles against the old renderer; a tooth's corners as sets; poseBody's time | `0a7d1c00` render/dragon.js |
| `makeFish.mjs <out.glb>` | the fishes' figure: a variant a species at each quality tier's detail, its mesh as drawn (position, normal, aFish, triangles); the shapes' numbers in its data | `0a7d1c00` render/fishLook.js |
| `cmpFish.mjs` | every species and detail (and one it has not) from the figure against the old loft, to the bit; the skins' shaders | `0a7d1c00` |
| `makeKraken.mjs <out.glb>` / `cmpKraken.mjs` | the kraken's sucker cup (its lathe, colours by vertex) / against the old one, to the bit | `eb394ad9` render/kraken.js |
| `makeGroundCover.mjs <outDir> [--install]` / `--check` | not creatures (PLAN3 HN): the mushrooms, grass tufts and wild flowers of the ground cover and the web's garden spider, a geometry a kind beside nature/plants/mushrooms, grass-tufts, flower-bed and nature/spider-web-orb (render/coverFigures.js reads them) / each against the old builders, to the bit | `1fe886e9` render/groundCoverMeshes.js |
| `makeInsects.mjs <out.glb>` / `cmpInsects.mjs` | the insects: the bee, fly, ant, beetle and wing geometries as drawn / the file's and the renderer's against the old builders, to the bit | `eb394ad9` render/insects.js |
| `poseGolden.mjs [rev] \| --write \| --dump f \| --spider f` | the creatures posed with their rig files' tuning (animals, dogs, apes, monkeys, phoenix; the spider through its sim) against the code at rev, or written as test/fixtures/poseGolden.json | `eb394ad9` |
| `seaGolden.mjs [rev] \| --write` | the sea life's poses (a reef stepped 40 frames: every mesh, instance, aSwim, wag) against the renderer at rev, or written as test/fixtures/seaPoseGolden.json | rev (HEAD) render/seaLife.js |
| `cmpOctopus.mjs [rev]` | the octopuses' arms drawn instanced (HK) against a mesh a segment: each segment's world matrix per arm and frame (float32: ~1e-7) | `eb394ad9` |
| `makeSeaCreatures.mjs <out.glb>` / `cmpSeaCreatures.mjs` | the octopus's parts, the shark, the jellyfish's bell and tentacles, the crab and the ray: the old renderer's own geometries (built over a reef) / against the renderer now, every attribute and triangle to the bit | `d6cc48a5` render/seaLife.js |
| `makeGoat.mjs <out.glb>` | the goat (WP-GOAT): a body the hoofed beasts' old builder never had, made with it (its numbers `bodies/goat.body.json`, its breeds src/files/rules/goat.json; what the builder did not know of a goat put into its copy: the coat by place, horns, beard, eyes), a variant each breed and sex | `4059a4220^` render/beasts.js |
| `goatObject.mjs [figure.glb]` | the goat's library object from its figure (creatures/animals/goat: its mesh at rest, levels, rig, pieces, hit zones, its coats' groom and groomFlow), as GY's figureObjects.js beastObject made the others' | – |
| `makeSeabirds.mjs <outDir> [--install]` | the gentoo penguin and the upland goose (WP-SEABIRDS): bodies the old bird builder never had, made with it (its copy taught their bodies: a spindle, flippers, necks, a goose's bill and nail, a penguin's ridge and crown band, webbed feet; numbers `bodies/seabirds.body.json`), a variant each coat and sex; `--install` puts each beside its object | `c380a42c^` render/animals.js |
| `seabirdObject.mjs` | (from makeSeabirds --install) the penguin's and the goose's library objects from their figures: standing, baked as object.glb, its levels, pivots, pieces and hit zones | – |
| `installFigure.mjs <id> <glb> [notes]` | copy a figure beside its object, list it in entry.json and index.json (as a module: its parts' sim materials too) | – |

The compares put every mesh's every world vertex, then its material's numbers (colour, fur length, part, scale,
density, pattern, feathers' description, shadow), side by side and fail past 1e-5; they print the worst difference
(6e-8 m or less today).

Run from the repo's root, one at a time (each builds hundreds of creatures):

    node scripts/creatureFigures/makeBirds.mjs ../tmp/birds crow
    node scripts/creatureFigures/cmpBirds.mjs crow gull adder
    node scripts/creatureFigures/installFigure.mjs creatures/birds/crow ../tmp/birds/crow.glb

then `node scripts/libraryLayout.mjs --check` and `node scripts/codeObjects.mjs --check`.
