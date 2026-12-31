# The scripts: what each is for and how to run it

The node scripts beside the engine (not part of it: nothing in src/ imports them). `scripts/` holds what is run
**today**: the dev server, the checks, the runners and measurers, the assistant's helpers, the plan and docs tools.
`tools/authoring/` holds the authoring tools that write committed library or scene files from data or old code, run
only when those files are to be made again.

## The rule: one-off generators are not kept

A script that converts something once (code-built models into library files, scenes out of code, a format change) is
run, its output committed, and the script **deleted** in the same piece of work: the committed files are the source
from then on, and git keeps the script (`git show <sha>:scripts/<name>.mjs`). Comments that named it say where the
file came from, as `git e0001b44:scripts/makeCampFiles.mjs`. A test never imports a generator to check its output: it
checks the files themselves (their entries, parameters, triangles, voxels at two sizes).

A generator stays only if it is a real authoring tool (its input is data or code that is still edited, and the files
must be made again when it changes); then it lives in `tools/authoring/`, not `scripts/`.

The make*.mjs scripts of the code-to-files work (FEAT-177, FEAT-200, FEAT-205) were retired that way on 2026-12-23
(WP-SCRIPTS): 27 deleted with their recipes (scripts/renderFiles/) and scripts/scenesOut/ (they are at git e0001b44), their files committed long before; two moved, with the prim files' shared code, to
`tools/authoring/` (below).

## tools/authoring/

| tool | what it writes | run it |
|---|---|---|
| `primFiles.mjs` | the `generated/<model>/<hash>` library files of the code models that laid prims (the castle, catacombs, frigate, hallway, military base, sea colossus …: [models from their files](world/models.md#models-from-their-files-primmodel)), from each model's old builder in git; its `MAKERS` table holds each model's revision and extra cases (they were a `scripts/make<Model>Files.mjs` each) | `node tools/authoring/primFiles.mjs <name …> [--check]`; only for a parameter set no scene had (the model warns `no file for these parameters`) or to compare a file with its old builder |
| `ictHead.mjs` | the ICT-FaceKit head (`public/library/objects/anatomy/heads/ict-face/`: neutral, expression shapes, identity modes, the default man's look and the face sliders' modes) from the ICT Face Model Light at a pinned commit ([the head of real proportions](people/hair-and-faces.md#the-head-of-real-proportions-ict-facekit)) | `node tools/authoring/ictHead.mjs [--cache <dir>] [--modes 32]` after changing the fit, the look or the sliders |
| `makeBuildingFiles.mjs` | the buildings modelled part by part (garage, greenhouse, mill, smithy, temple, church, deck, the village houses, the docks, the furnished house, the office block, the scenes' houses by the house generator), from the designs in it and in `src/models/*Design.js` | `node tools/authoring/makeBuildingFiles.mjs [id …]` after changing a design |
| `makeChurchParts.mjs` | the church's drawn parts (`buildings/parts/church/stonework`, `glass`, `furnishings`, `timber`: FEAT-491 stage 1) from render/church.js at its REV, read from git, for buildings/church's drawing spec; optimised with their triangles in order ([shapes from library files](rendering/renderer-core.md#shapes-from-library-files)) | `node tools/authoring/makeChurchParts.mjs` after changing the church's spec; `--check`: the files are the code's |
| `makeCastleParts.mjs` | the castle court's and great hall's drawn parts (`buildings/parts/castle/court-<key>`, `hall-<key>`: FEAT-491 stage 2), a file a parameter set the scenes place (and the models' defaults), from render/castleCourt.js and greatHall.js at its REV, read from git ([shapes from library files](rendering/renderer-core.md#shapes-from-library-files)) | `node tools/authoring/makeCastleParts.mjs` after a scene places a court or hall with new numbers (the place warns `no drawn parts`); `--check`: the files are the code's, one for every set |
| `makeOfficeParts.mjs` | the office's drawn fittings (`buildings/parts/office/office-<key>`: FEAT-491 stage 4), a file a parameter set the scenes place (and the model's defaults), from render/officeDress.js at its REV, read from git | `node tools/authoring/makeOfficeParts.mjs` after a scene places an office with new numbers (it warns `no drawn fittings`); `--check`: the files are the code's |
| `makeCampParts.mjs` | the drone camp's kit of drawn housings (`buildings/parts/camp/kit`: FEAT-491 stage 5) from render/campPower.js at its REV, read from git, its arrangement the entry's drawing | `node tools/authoring/makeCampParts.mjs`; `--check`: the kit is the code's |
| `makeCampDesk.mjs` | the camp page's desk (with the tactical map's board and post), monitor housing, operator's chair and sandbag (`buildings/parts/camp/desk`, `desk-monitor`, `desk-chair`, `sandbag`: FEAT-492, WP-PAGESCENES2) from editor/camp/stage.js's boxes at its REV, their looks the material library's in the old colours and roughness | `node tools/authoring/makeCampDesk.mjs`; `--check`: the files are the drawing's |
| `makeCity.mjs` | the city's building files and each city place of the scenes (layout, streets, buildings, furniture) from its seed and `src/files/rules/cityRules.json` ([port city](world/port-city.md)); the files written small (objects/glbCompact.js), only those that changed (a piece on the disk is its shape already; a set the same as on the disk left with its picture); `compact` makes the files on the disk small without making them again (FEAT-220) | `node tools/authoring/makeCity.mjs buildings`, then `… scene`, after changing the generator or its rules |
| `makeBoatFiles.mjs` | the small boats' objects (FEAT-276): `ships/boats/rowboat`, `motorboat`, `sailing-dinghy`, `canoe`, from the boat the world draws (`render/rowBoatMesh.js`, each kind's `BOAT_PRESETS`), the hull a closed solid, the pieces, pivots and hit zones placed again, the levels at fewer stations; its numbers in `tools/authoring/boatFiles.json` ([floating](physics/floating.md#kinds-of-boat)) | `node tools/authoring/makeBoatFiles.mjs [id …]` after changing the boats' builder or that file (then the pictures: `node scripts/objectThumbs.mjs --only <ids>`) |
| `makeTransitFiles.mjs` | the transport service's objects (WP-TR2, own geometry): the tram's section (`vehicles/rail/tram`), the ferry (`ships/ships/ferry`), the departure board (`props/signs/departure-board`); their numbers in `public/examples/rigs/transit.rig.json` ([routes, stations and services](world/transport.md)) | `node tools/authoring/makeTransitFiles.mjs [id …]` after changing a design |
| `landMaps.mjs` | the lands' heightmaps (`public/library/lands/<land>.land.json` and its `.heights.bin`: FEAT-205 (c)) from the land's height function (tools/authoring/lands/dragonIsle.js `LANDS.dragonIsle.drawn`, the one its places' voxels are made of), sampled over its box; its numbers in `tools/authoring/landMaps.json` ([the land as a heightmap](world/fantasy-world.md#the-land-as-a-heightmap)) | `node tools/authoring/landMaps.mjs [land …] [--check]` after changing the land's function or that file |
| `landFiles.mjs` | the lands' land files (`public/library/lands/generated/<model>/<hash>-h<cm>.land.json` and `.land.bin`, their `index.json`: FEAT-200 stage 7) from the lands' generators (`tools/authoring/lands/`: island, campIsland, beach, seaRocks, wreckCoast, the dragon isle's fantasyLand), for each scene's placement, the sets the tests build and each land's defaults; each file checked as it is written (laid again, the same prims) ([land files](world/models.md#land-files-the-lands-are-files-too)) | `node tools/authoring/landFiles.mjs [model …]` after changing a generator or for a set of parameters no scene had (the editor says *needs a bake*); `--list` the cases |

Why these stay: their inputs are live (the design modules are tested and shared with the editor's house generator;
the city generator and its rules are edited), and nothing in the editor or the assistant writes the same files. The
prim files' tool is the only way to make a file for a new parameter set of those models.

## scripts/

**The dev server and the build**

| script | for | run |
|---|---|---|
| `serve.mjs` | the app without a bundler; with `--dev-save` the editor's saves (objects, scenes, clips, the face's emotions) go to the repo | `npm run serve` |
| `devObjects.mjs`, `devRules.mjs`, `clipData.mjs`, `mcpFiles.mjs`, `sceneFiles.mjs`, `objectFileEdit.mjs` | node helpers the server, scripts and tests use: the library on disk, a rules file's part the editors write (`POST /__dev/rules`: the face's emotions, WP-FACEEDIT; the wounds' numbers and the factions, WP-WOUNDSAVE), the shipped clips, the MCP server's files, the scene files read in node, a library object edited as its file | (imported) |
| `build-rig-artifact.mjs` | the editor as one self-contained HTML file | `npm run build:rig` |

**Checks (run before a push)**

| script | checks | run |
|---|---|---|
| `codeObjects.mjs` | every 📦 library object whole, the index | `node scripts/codeObjects.mjs --check` |
| `optimizeModels.mjs` | the library's .glb files optimised (reindexed, quantised, the missing lower rungs made; [the model pipeline](rendering/model-pipeline.md)) | `node scripts/optimizeModels.mjs --check` |
| `scenes.mjs` | the example projects against the scene files (also `export`, `bake`, `list`) | `node scripts/scenes.mjs check` |
| `libraryLayout.mjs` | the library's folders as `public/library/layout.json` says | `node scripts/libraryLayout.mjs --check` |
| `checkDocLinks.mjs` | every relative link and anchor in README.md and docs/ | `node scripts/checkDocLinks.mjs --quiet` |
| `skeletonFrames.mjs` | the rig files' bones in their parent's frame (and the converter; test/skeletonFrames.test.js) | `node scripts/skeletonFrames.mjs --check` |
| `rigDigits.mjs` | the human rig file's digits where the sculpt puts them (writes them without `--check`) | `node scripts/rigDigits.mjs --check` |

**Runners and measurers**

| script | for | run |
|---|---|---|
| `headless.js` | scenarios run without rendering, what happens over time | `npm run headless [scenario] [seconds]` |
| `lookBench.mjs` | the look bench: every fixed shot at every quality tier into bench/<date>-<label>/, compared in tools/lookBench.html ([the look bench](rendering/look-bench.md)) | `node scripts/lookBench.mjs --label before-A3` (`--dry`: the links only) |
| `bench.js` | a scenario's steps timed | `node scripts/bench.js <scenario> [warm] [steps] [dt]` |
| `profile.js` | a scene's step split by pass | `node scripts/profile.js [scene]` |
| `trace.js` | voxels of some materials near a point over time | `node scripts/trace.js <scene> <mats> [seconds]` |

**The assistant and local AI**

| script | for | run |
|---|---|---|
| `mcp-server.mjs` | the engine's MCP server over stdio | `node scripts/mcp-server.mjs` |
| `mcp-showcase.mjs`, `mcp-showcase-stages.mjs` | the MCP test drive: a whole scene built through the server | `node scripts/mcp-showcase.mjs [--stages …]` |
| `mcp-script-check.mjs` | every kind of script made, changed and played through the server | `node scripts/mcp-script-check.mjs` |
| `toolTokens.mjs` | the tool groups' sizes in a model's tokens | `node scripts/toolTokens.mjs` |
| `intent-router.mjs`, `agent-status.mjs`, `ctx.mjs` | the local agents' intent router, status and bounded source views | `npm run intent-route`, `npm run agent-status`, `npm run ctx` |
| `trellis.mjs`, `matte.mjs` | the local 3D model server, the matte service | `npm run trellis`, `npm run matte` |
| `floorplan.mjs`, `mapArea.mjs`, `worldHelper.mjs` | the local helper for the floor plan and world map tools | `npm run floorplan`, `npm run map` |

**Assets and data (authoring, run when the source changes)**

| script | writes | run |
|---|---|---|
| `credits.mjs` | assets/CREDITS.md: every CC0 or permissive source, from the licence files, manifests and library entries ([the credits](rendering/look-bench.md#the-credits)) | `node scripts/credits.mjs` after adding an asset with its licence (`--check`) |
| `fetch-textures.mjs` | the CC0 PBR texture sets into assets/textures/ (refuses a source that is not CC0) | `node scripts/fetch-textures.mjs [layer …]` |
| `vendorScans.mjs` | the CC0 Poly Haven scans into the library | `node scripts/vendorScans.mjs` |
| `mirror-assets.mjs` | a copy of the Poly Haven assets for a page that cannot reach it | `node scripts/mirror-assets.mjs <dir>` |
| `buildStarCatalogue.mjs` | src/sim/starCatalogue.js from the Yale Bright Star Catalogue | `node scripts/buildStarCatalogue.mjs <bsc5.json>` |
| `bakeWornGear.mjs` | the worn gear's library objects: the garments draped from the kit's patterns, the helmet and pack from his sculpt, the rest from the code that drew it (masks, footwear, scabbard, crutch, banner, the crossbow's string, the looks' jewellery) | `node scripts/bakeWornGear.mjs [name …]` |
| `bakeHeadJewellery.mjs` | the jewellery library's objects (kit/jewellery/<model>: earrings, ear, nose, brow and lip piercings, rings, necklaces, bracelets, arm bands) from src/files/rules/headJewellery.json (FEAT-368) | `node scripts/bakeHeadJewellery.mjs [id …]` |
| `bakeFigureParts.mjs` | the human figure's sculpted parts as files (WP-RIGFAST, FEAT-372): operator/sculpt.js's parts at game and low, one .glb each in public/library/objects/creatures/humans/human/sculpt/ ([humans](people/humans-and-archetypes.md#the-sculpt-baked-to-files)); `--check` sculpts them again and compares (test/figureSculptFiles.test.js checks low and the faces) | `node scripts/bakeFigureParts.mjs [--only face,anat] [--lod low] [--check]` |
| `figureLoadTimes.mjs` | where a figure's load ("sculpting…") spends its time (WP-SCULPTCACHE, FEAT-453): two opens of the seaman's assets and the bare body, the second reading what the first kept in the figure cache (a store in memory for IndexedDB), each step's time (`figureCache.js loadStats`) and whether the second's arrays are the first's to the bit ([the build kept between opens](people/humans-and-archetypes.md#the-build-kept-between-opens)); the ICT head, the digit skin, the hair and the drapes (WP-SCULPTCACHE2) are built after the assets, timed in the page (human.html `faceLab.times.settled`) | `node scripts/figureLoadTimes.mjs [--lod low] [--figure] [--no-cache]` |
| `fetchAnatomy.mjs` | the anatomy view's parts (WP-ANATOMY, FEAT-439): BodyParts3D's bones and muscles (CC BY 4.0, local-only) downloaded (resumable) into the git-ignored local-assets/anatomy/, picked, cut to a close and a mid rung (objects/decimate.js; src/files/rules/anatomy.json), written as index.json, close.bin, mid.bin and LICENSE.txt ([the anatomy view](people/anatomy-view.md)) | `node scripts/fetchAnatomy.mjs [--sample N] [--fetch-only] [--out dir]` |
| `bakeIctFar.mjs` | the ICT head's far rung (WP-NOSCULPTHEAD, FEAT-373): its default man decimated (src/files/rules/ictFar.json), its ids, uv, lips' outline and the painted cap of hair baked, into public/library/objects/anatomy/heads/ict-face/far/rung.json and rung.bin ([the far rung](people/hair-and-faces.md#the-far-rung-wp-nosculpthead)) | `node scripts/bakeIctFar.mjs [--dry]` |
| `clips.mjs` | the shipped animations (list, merge, remove) | `node scripts/clips.mjs list` |
| `motionDb.mjs` | the motion database from our clips (src/files/rules/motionMatching.json → src/files/motionDb.json; FEAT-340) | `node scripts/motionDb.mjs` (`--check`) |
| `creatureFigures/` | the creatures' figure files made from their old builders and the checks against them (its README); `lib.mjs oldModule` (an old source file from git, imported) is shared with `tools/authoring/primFiles.mjs` and test/renderFiles.test.js | see its README |

**The plan and the source layout**

| script | for | run |
|---|---|---|
| `planSync.mjs`, `planSync.data.mjs`, `planSync.header.md` | docs/plans/PLAN.md built from its data | `node scripts/planSync.mjs` |
| `planChecks.data.mjs` | the user checks: each item's browser checks (link, steps, question, state), listed in PLAN.md's User checks by `planSync.mjs`; a package writes its checks here | `node scripts/planSync.mjs` |

Candidates to look at again: `bakeWornGear.mjs`, `rigDigits.mjs`, `buildStarCatalogue.mjs`, `vendorScans.mjs` and
`creatureFigures/` are authoring tools by this rule and could move to `tools/authoring/`; `skeletonFrames.mjs`'s
conversion is done (its `--check` and test remain).
