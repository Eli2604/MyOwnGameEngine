# The showcase audit: what each scene still builds in code (FEAT-482, 2026-12-31)

The user (2026-12-31), as before about the catacombs, the church, the cenote and the catapult that were still code in
src/models and not scenes: go through every showcase scene and find what each one still builds in code instead of
files (objects, rigs, scenes, data). The user's rule (2026-12-30): **"Generators kept in code: should be really good
reason because most can be ported to object, rig, etc."** This page is that run's code half (WP-SCENEAUDIT, round 454):
one row per scene, one section per generator, the ports put in the plan. The earlier stages it follows are FEAT-200's
Code to files stages ([code to files](../../plans/history/code-to-files.md#inventory-of-srcmodels-2026-12-30-wp-modelfiles),
[model files](../world/models.md#model-files-the-definition-is-a-file-too)). Nothing is ported here: audit and plan only.

The columns *loads*, *plays*, *frame rate* and *faults* are the lead's: the lead opens every link below in the browser
(medium and high) and fills them in.

## How it was found

- **The scenes**: every entry of public/examples/scenes/index.json (what `?project=<id>` and `?scenario=<id>` open: both
  go through files/sceneKeys.js `sceneFiles().open`, the table of scenes in code is gone since FEAT-205), read from its
  file. A variant (a `base` and an `at`) is read as its base's place: the objects of that zone.
- **The showcase**: every card of showcase.html and every link on it (`?project=`, `?scenario=`, the pages human.html,
  creatures.html, rig.html, camp.html, test/pages/clouds.html and the editor's modes).
- **What is code**: each object's `type` looked up in src/models/index.js `MODELS`. A model file
  (public/library/models/<model>.json, read by models/fileModel.js) or a library file is a file; a model whose `build` is
  a module of src/models (or src/world/gen) is code. Then, by reading: what render/ draws over a place from code, the
  pages whose scene is set up in inline JS, the films' tables in code, and worlds copied from file to file.
- **Counts**: 135 entries in the index: 86 scenes of their own (two of them page scenes: droneCamp opens camp.html,
  rigTest rig.html) and 49 variants (places of the Fantasy world, the carrier world, the Port city and the helicopter
  battle). showcase.html has 82 cards; they link 93 of the 135 ids (42 are not on the showcase: the carrier and its
  variants, the castle's camera spots, harbour, city2, the tavern, tankDuel, region, airfield, campHome …), plus 7
  human.html links, 2 creatures.html links, the clouds test page and 7 editor links.
- **Every id resolves**: each `?project=` and `?scenario=` id the showcase links is in the index; no scene file places
  an object type the registry does not know (campHome's `graze`, `patrol` … are a group's layers, not objects).
- **One broken link found and fixed**: creatures.html?show=fish (the Ape glade card's fish school) placed a
  `reefCoast` object, a code model removed in PLAN3 HG, so the page threw *Unknown model type 'reefCoast'*. It now
  places a terrain of `reefTerrain(...)`'s params (world/gen/terrain/reef.js), as the sea life's tests do.

## What is left, in short

- **35 entries build from files only** (the squad yards, the fight yards, the portraits, the cloth market, the
  fairground, the impact lab, the catacomb altar, the dunes, the sea spray, the carrier's hallways …).
- **The others build from 14 code generators** (G1–G14 below) and four kinds of other code (C1–C4). By how many of the
  135 entries use them: the trees 59, the terrain 35, the signposts and landing stage 34 (model files since WP-AUDITPORT5, round 465), the place drawings in render/
  29, the vegetation 14, the village props 12 (a model file since WP-AUDITPORT5), the Port city's coast 12, the city buildings 10, the climbing rock 8, the
  file buildings registered in code 7 (model files since WP-AUDITPORT5), the drone camp 5, the films' sound tables 3, the copied worlds 3, the carrier 2
  and the surveillance kit 2 (both model files since WP-AUDITPORT1, round 457), the tree growth 1 (a model file since WP-AUDITPORT5), the page scenes 2 (and the pages outside the index: creatures.html,

  29, the vegetation 14, the village props 12 (a model file since WP-AUDITPORT5), the Port city's coast 12 (a model file and a heightmap since WP-AUDITPORT3, round 460), the city buildings 10, the climbing rock 8, the
  file buildings registered in code 7 (model files since WP-AUDITPORT5), the drone camp 5, the films' sound tables 3, the copied worlds 3, the carrier 2,
  the surveillance kit 2, the tree growth 1 (a model file since WP-AUDITPORT5), the page scenes 2 (and the pages outside the index: creatures.html,
  human.html, test/pages/clouds.html).
- **Ported by stage** (each a plan item, P0: the showcase scenes need them): the surveillance kit
  ([FEAT-483](../../plans/PLAN.md#feat-483), M), the small code models: signpost, landing stage, tree growth, the four
  file buildings, rope ([FEAT-484](../../plans/PLAN.md#feat-484), M), the drone camp ([FEAT-485](../../plans/PLAN.md#feat-485),
  M), the village props ([FEAT-486](../../plans/PLAN.md#feat-486), M), the carrier ([FEAT-487](../../plans/PLAN.md#feat-487),
  S), the Port city's coast ([FEAT-488](../../plans/PLAN.md#feat-488), M), the city buildings
  ([FEAT-489](../../plans/history/done-items.md#feat-489), L), the kept generators' parameters and numbers: trees, vegetation, the
  climbing rock, the terrain's tables ([FEAT-490](../../plans/PLAN.md#feat-490), M), the place drawings in render/
  ([FEAT-491](../../plans/history/done-items.md#feat-491), L), the page scenes and the films' tables
  ([FEAT-492](../../plans/PLAN.md#feat-492), M), the copied worlds ([FEAT-493](../../plans/PLAN.md#feat-493), M). Each is
  also a stage line (h) in [FEAT-200](../../plans/PLAN.md#feat-200)'s left.
- **Kept in code, with the reason** (no port proposed): the terrain's builder itself (it is the interpreter of the
  scene's terrain data: areas, brush layer, height map), the cable and the curve (data objects: their points are the
  scene's, the line simulation draws them), the composite's group and place, the city's builder from its layout data
  (world/gen/city/cityPlace.js, streets: the layout is the scene's data), and the model runner's machinery
  (fileModel, buildingFile, entryModel, recordModel, shapeModel, landModel, primFile, voxelizer). The behaviour modules
  (world/life, world/transport, sim/, ai/) are engine code, not content: they read their numbers from rules and rig
  files already where the earlier stages moved them; their remaining in-code numbers are the engine audit's, not a
  scene's.

## Scene by scene

G = a generator of src/models or src/world/gen (sections below); C = other code. The port column names the plan item.
A variant opens its base world at a place: its row is that place's.

| Scene (showcase card) | How it opens | Code it still builds from | Port | Loads | Plays | Frame rate | Faults |
|---|---|---|---|---|---|---|---|
| armourRange (card armourRange) | `?project=armourRange` | G1 trees; G4 terrain | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| ricochet (card ricochet) | `?project=ricochet` | G3 vegetation | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| winterMorning (card winterMorning) | `?project=winterMorning` | G1 trees; G13 file buildings in code | FEAT-484, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| suvTrack (card suvTrack) | `?project=suvTrack` | G4 terrain | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| winterPass (card winterPass) | `?project=winterPass` | G1 trees; G4 terrain | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| motocross (card motocross) | `?project=motocross` | G4 terrain | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| squadRange (card squadRange) | `?project=squadRange` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| surveilPost (card surveilPost) | `?project=surveilPost` | none: files only (G12 the surveillance kit model files since WP-AUDITPORT1) | FEAT-483 done on its branch | lead's run | lead's run | lead's run | lead's run |
| squadClash (card squadRange) | `?project=squadClash` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| actsYard (card actsYard) | `?project=actsYard` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| furnishedHouse (card furnishedHouse) | `?project=furnishedHouse` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| rescueTeam (card rescueTeam) | `?project=rescueTeam` | G4 terrain | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| windowEntry (card windowEntry) | `?project=windowEntry` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| windowEntryNight (card windowEntry) | `?project=windowEntryNight` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| ambushValley (card ambushValley) | `?project=ambushValley` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| battleFormations (card battleFormations) | `?project=battleFormations` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| arena (card arena) | `?project=arena` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| dojo (card dojo) | `?project=dojo` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| fightYard (card fightYard) | `?project=fightYard` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| martialYard (card martialYard) | `?project=martialYard` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| wallCourse (card wallCourse) | `?project=wallCourse` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| faceGallery (card faceGallery) | `?project=faceGallery` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| bodyParade (card bodyParade) | `?project=bodyParade` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| wineInFace (card wineInFace) | `?project=wineInFace` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| armoury (card armoury) | `?project=armoury` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| riverPatrol (card riverPatrol) | `?project=riverPatrol` (fantasy at greatForest) | G1 trees; G6 signpost / landingStage; C1 drawn by render/treeDetail.js | FEAT-484, FEAT-490, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| crag (card crag) | `?project=crag` (portCity at climbGym) | G10 climbRock | FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| k9 (card k9) | `?project=k9` | G3 vegetation | FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| wildlife (card wildlife) | `?project=wildlife` | G1 trees; G3 vegetation | FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| pasture (card pasture) | `?project=pasture` | G1 trees; G3 vegetation | FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| beeMeadow (card beeMeadow) | `?project=beeMeadow` | G3 vegetation; G5 villageProp | FEAT-486, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| aviary (card aviary) | `?project=aviary` | G1 trees; G3 vegetation; G5 villageProp | FEAT-486, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| oldWood (card oldWood) | `?project=oldWood` | G1 trees; G2 treeGrowth; G3 vegetation; C1 drawn by render/treeDetail.js | FEAT-484, FEAT-490, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| wolfValley (card wolfValley) | `?project=wolfValley` | G3 vegetation; G4 terrain | FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| petYard (card petYard) | `?project=petYard` | G4 terrain; G5 villageProp | FEAT-486, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| reef (card reef) | `?project=reef` | G1 trees; G4 terrain | FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| apeGlade (card apeGlade) | `?project=apeGlade` | G1 trees; G4 terrain | FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| riverBank (card riverBank) | `?project=riverBank` | G1 trees; G4 terrain | FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| greatForest (card pasture) | `?project=greatForest` (fantasy at greatForest) | G1 trees; G6 signpost / landingStage; C1 drawn by render/treeDetail.js | FEAT-484, FEAT-490, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| fantasy (card fantasy) | `?project=fantasy` | G1 trees; G3 vegetation; G5 villageProp; G6 signpost / landingStage; C1 drawn by the place drawings of its zones (the church's from library parts since FEAT-491 stage 1) | FEAT-484, FEAT-486, FEAT-490, FEAT-491 (the church done on its branch) | lead's run | lead's run | lead's run | lead's run |
| portCity (card portCity) | `?project=portCity` | G1 trees; G4 terrain; G6 signpost / landingStage; G9 cityBuilding; G10 climbRock; (G11 the coast: a model file and a heightmap since WP-AUDITPORT3) | FEAT-484, FEAT-488 done on its branch, FEAT-489, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| gravityLab (card gravityLab) | `?project=gravityLab` | G1 trees | FEAT-490 | lead's run | lead's run | lead's run | lead's run |

| riverPatrol (card riverPatrol) | `?project=riverPatrol` (fantasy at greatForest) | G1 trees; G6 signpost / landingStage; C1 drawn by render/treeDetail.js | FEAT-484, FEAT-490 done on its branch, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| crag (card crag) | `?project=crag` (portCity at climbGym) | G10 climbRock | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| k9 (card k9) | `?project=k9` | G3 vegetation | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| wildlife (card wildlife) | `?project=wildlife` | G1 trees; G3 vegetation | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| pasture (card pasture) | `?project=pasture` | G1 trees; G3 vegetation | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| beeMeadow (card beeMeadow) | `?project=beeMeadow` | G3 vegetation; G5 villageProp | FEAT-486, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| aviary (card aviary) | `?project=aviary` | G1 trees; G3 vegetation; G5 villageProp | FEAT-486, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| oldWood (card oldWood) | `?project=oldWood` | G1 trees; G2 treeGrowth; G3 vegetation; C1 drawn by render/treeDetail.js | FEAT-484, FEAT-490 done on its branch, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| wolfValley (card wolfValley) | `?project=wolfValley` | G3 vegetation; G4 terrain | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| petYard (card petYard) | `?project=petYard` | G4 terrain; G5 villageProp | FEAT-486, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| reef (card reef) | `?project=reef` | G1 trees; G4 terrain | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| apeGlade (card apeGlade) | `?project=apeGlade` | G1 trees; G4 terrain | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| riverBank (card riverBank) | `?project=riverBank` | G1 trees; G4 terrain | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| greatForest (card pasture) | `?project=greatForest` (fantasy at greatForest) | G1 trees; G6 signpost / landingStage; C1 drawn by render/treeDetail.js | FEAT-484, FEAT-490 done on its branch, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| fantasy (card fantasy) | `?project=fantasy` | G1 trees; G3 vegetation; G5 villageProp; G6 signpost / landingStage; C1 drawn by the place drawings of its zones (the church's from library parts since FEAT-491 stage 1) | FEAT-484, FEAT-486, FEAT-490 done on its branch, FEAT-491 (the church done on its branch) | lead's run | lead's run | lead's run | lead's run |
| portCity (card portCity) | `?project=portCity` | G1 trees; G4 terrain; G6 signpost / landingStage; G9 cityBuilding; G10 climbRock; G11 portLand | FEAT-484, FEAT-488, FEAT-489, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| gravityLab (card gravityLab) | `?project=gravityLab` | G1 trees | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| glassGallery (card glassGallery) | `?project=glassGallery` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| seaSpray (card seaSpray) | `?project=seaSpray` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| seaBattle (card seaBattle) | `?project=seaBattle` | C1 drawn by render/frigate*.js | FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| spiderForest (card spiderForest) | `?project=spiderForest` | G1 trees | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| kraken (card kraken) | `?project=kraken` | C1 drawn by render/frigate*.js | FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| krakenStorm (card kraken) | `?project=krakenStorm` | C1 drawn by render/frigate*.js | FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| submarine (card submarine) | `?project=submarine` | C1 drawn by render/frigate*.js | FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| dragonSiege (card dragonSiege) | `?project=dragonSiege` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| impactLab (card impactLab) | `?project=impactLab` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| fairground (card fairground) | `?project=fairground` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| clothMarket (card clothMarket) | `?project=clothMarket` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| intro (card intro) | `?project=intro` | G1 trees; G3 vegetation; G5 villageProp; G6 signpost / landingStage; C1 drawn by the place drawings of its zones; (C4 a world on the Fantasy world since WP-VARIANTPLACES: its base and its patch); C3 film sound tables (audio/introSound.js) | FEAT-484, FEAT-486, FEAT-490, FEAT-491, FEAT-492, FEAT-493 done on its branch | lead's run | lead's run | lead's run | lead's run |
| officeMovie (card officeMovie) | `?project=officeMovie` | G1 trees; (G12 the surveillance kit model files since WP-AUDITPORT1); C1 drawn by render/officeDress.js; C3 film sound tables (audio/introSound.js OFFICE_AMBIENCE) | FEAT-483 done on its branch; FEAT-490, FEAT-491, FEAT-492 | lead's run | lead's run | lead's run | lead's run |
| spellHall (card spellHall) | `?project=spellHall` | G1 trees; G4 terrain; C3 film sound tables (audio/introSound.js) | FEAT-490, FEAT-492 | lead's run | lead's run | lead's run | lead's run |

| intro (card intro) | `?project=intro` | G1 trees; G3 vegetation; G5 villageProp; G6 signpost / landingStage; C1 drawn by the place drawings of its zones; (C4 a world on the Fantasy world since WP-VARIANTPLACES: its base and its patch); C3 film sound tables (audio/introSound.js) | FEAT-484, FEAT-486, FEAT-490 done on its branch, FEAT-491, FEAT-492, FEAT-493 done on its branch | lead's run | lead's run | lead's run | lead's run |

| intro (card intro) | `?project=intro` | G1 trees; G3 vegetation; G5 villageProp; G6 signpost / landingStage; C1 drawn by the place drawings of its zones (the church's from library parts since FEAT-491 stage 1); C4 a copy of the Fantasy world; C3 film sound tables (audio/introSound.js) | FEAT-484, FEAT-486, FEAT-490, FEAT-491 (the church done on its branch), FEAT-492, FEAT-493 | lead's run | lead's run | lead's run | lead's run |
| officeMovie (card officeMovie) | `?project=officeMovie` | G1 trees; (G12 the surveillance kit model files since WP-AUDITPORT1); C1 drawn by render/officeDress.js; C3 film sound tables (audio/introSound.js OFFICE_AMBIENCE) | FEAT-483 done on its branch; FEAT-490, FEAT-491, FEAT-492 | lead's run | lead's run | lead's run | lead's run |
| spellHall (card spellHall) | `?project=spellHall` | G1 trees; G4 terrain; C3 film sound tables (audio/introSound.js) | FEAT-490, FEAT-492 | lead's run | lead's run | lead's run | lead's run |

| intro (card intro) | `?project=intro` | G1 trees; G3 vegetation; G5 villageProp; G6 signpost / landingStage; C1 drawn by the place drawings of its zones (the church's from library parts since FEAT-491 stage 1); C4 a copy of the Fantasy world; C3 film sound tables (audio/introSound.js) | FEAT-484, FEAT-486, FEAT-490 done on its branch, FEAT-491 (the church done on its branch), FEAT-492, FEAT-493 | lead's run | lead's run | lead's run | lead's run |
| officeMovie (card officeMovie) | `?project=officeMovie` | G1 trees; G12 surveillance kit; C1 drawn by render/officeDress.js; C3 film sound tables (audio/introSound.js OFFICE_AMBIENCE) | FEAT-483, FEAT-490 done on its branch, FEAT-491, FEAT-492 | lead's run | lead's run | lead's run | lead's run |
| spellHall (card spellHall) | `?project=spellHall` | G1 trees; G4 terrain; C3 film sound tables (audio/introSound.js) | FEAT-490 done on its branch, FEAT-492 | lead's run | lead's run | lead's run | lead's run |
| feast (card fantasy) | `?project=feast` | C1 drawn by render/greatHall.js (from library parts since FEAT-491 stage 2) | FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| carMirrors (card carMirrors) | `?project=carMirrors` | G4 terrain | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| heliTreeFall (card heliTreeFall) | `?project=heliTreeFall` | G1 trees | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| timeLab (card timeLab) | `?project=timeLab` | G1 trees | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| catacombs (card fantasy) | `?project=catacombs` (fantasy at catacombs) | C1 drawn by render/ossuary.js | FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| foggyForest (card spiderForest) | `?project=foggyForest` (fantasy at forest) | G1 trees; G3 vegetation; G6 signpost / landingStage | FEAT-484, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| temple (card temple) | `?project=temple` (fantasy at temple) | G6 signpost / landingStage | FEAT-484 | lead's run | lead's run | lead's run | lead's run |
| catapult (card catapult) | `?project=catapult` (fantasy at siege) | G6 signpost / landingStage | FEAT-484 | lead's run | lead's run | lead's run | lead's run |
| colossus (card colossus) | `?project=colossus` (fantasy at colossus) | G6 signpost / landingStage | FEAT-484 | lead's run | lead's run | lead's run | lead's run |
| frigate (card fantasy) | `?project=frigate` (fantasy at frigate) | G5 villageProp; G6 signpost / landingStage; C1 drawn by render/frigate*.js, render/docks.js | FEAT-484, FEAT-486, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| metalBars (card fantasy) | `?project=metalBars` (fantasy at smithy) | G6 signpost / landingStage | FEAT-484 | lead's run | lead's run | lead's run | lead's run |
| castleAvenue (card fantasy) | `?project=castleAvenue` (fantasy at castle) | G1 trees; G6 signpost / landingStage; C1 drawn by render/castleCourt.js, render/greatHall.js (from library parts since FEAT-491 stage 2) | FEAT-484, FEAT-490, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| castleBridge (card fantasy) | `?project=castleBridge` (fantasy at castle) | G1 trees; G6 signpost / landingStage; C1 drawn by render/castleCourt.js, render/greatHall.js (from library parts since FEAT-491 stage 2) | FEAT-484, FEAT-490, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| castleCourt (card fantasy) | `?project=castleCourt` (fantasy at castle) | G1 trees; G6 signpost / landingStage; C1 drawn by render/castleCourt.js, render/greatHall.js (from library parts since FEAT-491 stage 2) | FEAT-484, FEAT-490, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| castleFountain (card fantasy) | `?project=castleFountain` (fantasy at castle) | G1 trees; G6 signpost / landingStage; C1 drawn by render/castleCourt.js, render/greatHall.js (from library parts since FEAT-491 stage 2) | FEAT-484, FEAT-490, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| tavern (card fantasy) | `?project=tavern` (fantasy at village) | G1 trees; G5 villageProp; G6 signpost / landingStage; C1 drawn from their files (buildings/village/*; their generator out of src/ since FEAT-491 stage 3) | FEAT-484, FEAT-486, FEAT-490, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| tavernInside (card fantasy) | `?project=tavernInside` (fantasy at village) | G1 trees; G5 villageProp; G6 signpost / landingStage; C1 drawn from their files (buildings/village/*; their generator out of src/ since FEAT-491 stage 3) | FEAT-484, FEAT-486, FEAT-490, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| campIsland (card campIsland) | `?project=campIsland` (carrier at camp) | G1 trees; G7 droneCamp; C1 drawn by render/campPower.js | FEAT-485, FEAT-490, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| campNight (card campNight) | `?project=campNight` (carrier at camp) | G1 trees; G7 droneCamp; C1 drawn by render/campPower.js | FEAT-485, FEAT-490, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| harbour (card portCity) | `?project=harbour` (portCity at harbour) | G4 terrain; G6 signpost / landingStage; (G11 the coast: a model file and a heightmap since WP-AUDITPORT3) | FEAT-484, FEAT-488 done on its branch, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| highway (card portCity) | `?project=highway` (portCity at highway) | G4 terrain; G6 signpost / landingStage; (G11 the coast: a model file and a heightmap since WP-AUDITPORT3) | FEAT-484, FEAT-488 done on its branch, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| city (card railway) | `?project=city` (portCity at city) | G1 trees; G4 terrain; G6 signpost / landingStage; G9 cityBuilding; G10 climbRock; (G11 the coast: a model file and a heightmap since WP-AUDITPORT3) | FEAT-484, FEAT-488 done on its branch, FEAT-489, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| railway (card railway) | `?project=railway` (portCity at railway) | G4 terrain; G6 signpost / landingStage; (G11 the coast: a model file and a heightmap since WP-AUDITPORT3) | FEAT-484, FEAT-488 done on its branch, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| city2 (card portCity) | `?project=city2` (portCity at city2) | G1 trees; G4 terrain; G6 signpost / landingStage; G9 cityBuilding; (G11 the coast: a model file and a heightmap since WP-AUDITPORT3) | FEAT-484, FEAT-488 done on its branch, FEAT-489, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| eastgate (card railway) | `?project=eastgate` (portCity at city2) | G1 trees; G4 terrain; G6 signpost / landingStage; G9 cityBuilding; (G11 the coast: a model file and a heightmap since WP-AUDITPORT3) | FEAT-484, FEAT-488 done on its branch, FEAT-489, FEAT-490 | lead's run | lead's run | lead's run | lead's run |

| campIsland (card campIsland) | `?project=campIsland` (carrier at camp) | G1 trees; C1 drawn by render/campPower.js (the camp a file since FEAT-485) | FEAT-490, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| campNight (card campNight) | `?project=campNight` (carrier at camp) | G1 trees; C1 drawn by render/campPower.js (the camp a file since FEAT-485) | FEAT-490, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| harbour (card portCity) | `?project=harbour` (portCity at harbour) | G4 terrain; G6 signpost / landingStage; G11 portLand | FEAT-484, FEAT-488, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| highway (card portCity) | `?project=highway` (portCity at highway) | G4 terrain; G6 signpost / landingStage; G11 portLand | FEAT-484, FEAT-488, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| city (card railway) | `?project=city` (portCity at city) | G1 trees; G4 terrain; G6 signpost / landingStage; G9 cityBuilding; G10 climbRock; G11 portLand | FEAT-484, FEAT-488, FEAT-489, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| railway (card railway) | `?project=railway` (portCity at railway) | G4 terrain; G6 signpost / landingStage; G11 portLand | FEAT-484, FEAT-488, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| city2 (card portCity) | `?project=city2` (portCity at city2) | G1 trees; G4 terrain; G6 signpost / landingStage; G9 cityBuilding; G11 portLand | FEAT-484, FEAT-488, FEAT-489, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| eastgate (card railway) | `?project=eastgate` (portCity at city2) | G1 trees; G4 terrain; G6 signpost / landingStage; G9 cityBuilding; G11 portLand | FEAT-484, FEAT-488, FEAT-489, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| climbGym (card portCity) | `?project=climbGym` (portCity at climbGym) | G10 climbRock | FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| castle (card fantasy) | `?project=castle` (fantasy at castle) | G1 trees; G6 signpost / landingStage; C1 drawn by render/castleCourt.js, render/greatHall.js (from library parts since FEAT-491 stage 2) | FEAT-484, FEAT-490, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| greatForestTrunks (card greatForest) | `?project=greatForestTrunks` (fantasy at greatForest) | G1 trees; G6 signpost / landingStage; C1 drawn by render/treeDetail.js | FEAT-484, FEAT-490, FEAT-491 | lead's run | lead's run | lead's run | lead's run |

| castleAvenue (card fantasy) | `?project=castleAvenue` (fantasy at castle) | G1 trees; G6 signpost / landingStage; C1 drawn by render/castleCourt.js, render/greatHall.js (from library parts since FEAT-491 stage 2) | FEAT-484, FEAT-490 done on its branch, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| castleBridge (card fantasy) | `?project=castleBridge` (fantasy at castle) | G1 trees; G6 signpost / landingStage; C1 drawn by render/castleCourt.js, render/greatHall.js (from library parts since FEAT-491 stage 2) | FEAT-484, FEAT-490 done on its branch, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| castleCourt (card fantasy) | `?project=castleCourt` (fantasy at castle) | G1 trees; G6 signpost / landingStage; C1 drawn by render/castleCourt.js, render/greatHall.js (from library parts since FEAT-491 stage 2) | FEAT-484, FEAT-490 done on its branch, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| castleFountain (card fantasy) | `?project=castleFountain` (fantasy at castle) | G1 trees; G6 signpost / landingStage; C1 drawn by render/castleCourt.js, render/greatHall.js (from library parts since FEAT-491 stage 2) | FEAT-484, FEAT-490 done on its branch, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| tavern (card fantasy) | `?project=tavern` (fantasy at village) | G1 trees; G5 villageProp; G6 signpost / landingStage; C1 drawn from their files (buildings/village/*; their generator out of src/ since FEAT-491 stage 3) | FEAT-484, FEAT-486, FEAT-490 done on its branch, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| tavernInside (card fantasy) | `?project=tavernInside` (fantasy at village) | G1 trees; G5 villageProp; G6 signpost / landingStage; C1 drawn from their files (buildings/village/*; their generator out of src/ since FEAT-491 stage 3) | FEAT-484, FEAT-486, FEAT-490 done on its branch, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| campIsland (card campIsland) | `?project=campIsland` (carrier at camp) | G1 trees; G7 droneCamp; C1 drawn by render/campPower.js | FEAT-485, FEAT-490 done on its branch, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| campNight (card campNight) | `?project=campNight` (carrier at camp) | G1 trees; G7 droneCamp; C1 drawn by render/campPower.js | FEAT-485, FEAT-490 done on its branch, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| harbour (card portCity) | `?project=harbour` (portCity at harbour) | G4 terrain; G6 signpost / landingStage; G11 portLand | FEAT-484, FEAT-488, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| highway (card portCity) | `?project=highway` (portCity at highway) | G4 terrain; G6 signpost / landingStage; G11 portLand | FEAT-484, FEAT-488, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| city (card railway) | `?project=city` (portCity at city) | G1 trees; G4 terrain; G6 signpost / landingStage; G9 cityBuilding; G10 climbRock; G11 portLand | FEAT-484, FEAT-488, FEAT-489, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| railway (card railway) | `?project=railway` (portCity at railway) | G4 terrain; G6 signpost / landingStage; G11 portLand | FEAT-484, FEAT-488, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| city2 (card portCity) | `?project=city2` (portCity at city2) | G1 trees; G4 terrain; G6 signpost / landingStage; G9 cityBuilding; G11 portLand | FEAT-484, FEAT-488, FEAT-489, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| eastgate (card railway) | `?project=eastgate` (portCity at city2) | G1 trees; G4 terrain; G6 signpost / landingStage; G9 cityBuilding; G11 portLand | FEAT-484, FEAT-488, FEAT-489, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| climbGym (card portCity) | `?project=climbGym` (portCity at climbGym) | G10 climbRock | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| castle (card fantasy) | `?project=castle` (fantasy at castle) | G1 trees; G6 signpost / landingStage; C1 drawn by render/castleCourt.js, render/greatHall.js (from library parts since FEAT-491 stage 2) | FEAT-484, FEAT-490 done on its branch, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| greatForestTrunks (card greatForest) | `?project=greatForestTrunks` (fantasy at greatForest) | G1 trees; G6 signpost / landingStage; C1 drawn by render/treeDetail.js | FEAT-484, FEAT-490 done on its branch, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| frigateGunDeck (card frigate) | `?project=frigateGunDeck` (fantasy at frigate) | G5 villageProp; G6 signpost / landingStage; C1 drawn by render/frigate*.js, render/docks.js | FEAT-484, FEAT-486, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| frigateUpperDeck (card frigate) | `?project=frigateUpperDeck` (fantasy at frigate) | G5 villageProp; G6 signpost / landingStage; C1 drawn by render/frigate*.js, render/docks.js | FEAT-484, FEAT-486, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| frigateQuay (card frigate) | `?project=frigateQuay` (fantasy at frigate) | G5 villageProp; G6 signpost / landingStage; C1 drawn by render/frigate*.js, render/docks.js | FEAT-484, FEAT-486, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| frigateShipyard (card frigate) | `?project=frigateShipyard` (fantasy at frigate) | G5 villageProp; G6 signpost / landingStage; C1 drawn by render/frigate*.js, render/docks.js | FEAT-484, FEAT-486, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| cityStation (card railway) | `?project=cityStation` (portCity at city) | G1 trees; G4 terrain; G6 signpost / landingStage; G9 cityBuilding; G10 climbRock; (G11 the coast: a model file and a heightmap since WP-AUDITPORT3) | FEAT-484, FEAT-488 done on its branch, FEAT-489, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| cityTrain (card railway) | `?project=cityTrain` (portCity at city) | G1 trees; G4 terrain; G6 signpost / landingStage; G9 cityBuilding; G10 climbRock; (G11 the coast: a model file and a heightmap since WP-AUDITPORT3) | FEAT-484, FEAT-488 done on its branch, FEAT-489, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| cityAvenue (card city) | `?project=cityAvenue` (portCity at city) | G1 trees; G4 terrain; G6 signpost / landingStage; G9 cityBuilding; G10 climbRock; (G11 the coast: a model file and a heightmap since WP-AUDITPORT3) | FEAT-484, FEAT-488 done on its branch, FEAT-489, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| cityNight (card city) | `?project=cityNight` (portCity at city) | G1 trees; G4 terrain; G6 signpost / landingStage; G9 cityBuilding; G10 climbRock; (G11 the coast: a model file and a heightmap since WP-AUDITPORT3) | FEAT-484, FEAT-488 done on its branch, FEAT-489, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| railwayLine (card railway) | `?project=railwayLine` (portCity at railway) | G4 terrain; G6 signpost / landingStage; (G11 the coast: a model file and a heightmap since WP-AUDITPORT3) | FEAT-484, FEAT-488 done on its branch, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| hailstorm (card hailstorm) | `?project=hailstorm` | G1 trees; G13 file buildings in code | FEAT-484, FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| skyValley (card skyValley) | `?project=skyValley` | G1 trees; G4 terrain | FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| rainyYard (card rainyYard) | `?project=rainyYard` | G1 trees; G4 terrain | FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| orchard (card orchard) | `?project=orchard` | G1 trees | FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| waterWorks (card waterWorks) | `?project=waterWorks` | G3 vegetation; G4 terrain | FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| dunes (card dunes) | `?project=dunes` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| catacombAltar (card catacombAltar) | `?project=catacombAltar` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| cenote (card cenote) | `?project=cenote` | G1 trees | FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| diverBubbles (card diverBubbles) | `?project=diverBubbles` | G4 terrain | FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| forestFloor (card forestFloor) | `?project=forestFloor` | G1 trees; G3 vegetation | FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| terrainWater (card terrainWater) | `?project=terrainWater` | G4 terrain | FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| carrier | `?project=carrier` | G1 trees; G7 droneCamp; (G8 the carrier model files since WP-AUDITPORT1); G13 file buildings in code; C1 drawn by the place drawings of its zones | FEAT-484, FEAT-485, FEAT-487 done on its branch, FEAT-490, FEAT-491 | lead's run | lead's run | lead's run | lead's run |

| carrier | `?project=carrier` | G1 trees; G8 carrier; G13 file buildings in code; C1 drawn by the place drawings of its zones (the camp a file since FEAT-485) | FEAT-484, FEAT-487, FEAT-490, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| tankDuel | `?project=tankDuel` | G4 terrain | FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| shakeLand | `?project=shakeLand` | G1 trees; G4 terrain | FEAT-490 | lead's run | lead's run | lead's run | lead's run |

| cityStation (card railway) | `?project=cityStation` (portCity at city) | G1 trees; G4 terrain; G6 signpost / landingStage; G9 cityBuilding; G10 climbRock; G11 portLand | FEAT-484, FEAT-488, FEAT-489, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| cityTrain (card railway) | `?project=cityTrain` (portCity at city) | G1 trees; G4 terrain; G6 signpost / landingStage; G9 cityBuilding; G10 climbRock; G11 portLand | FEAT-484, FEAT-488, FEAT-489, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| cityAvenue (card city) | `?project=cityAvenue` (portCity at city) | G1 trees; G4 terrain; G6 signpost / landingStage; G9 cityBuilding; G10 climbRock; G11 portLand | FEAT-484, FEAT-488, FEAT-489, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| cityNight (card city) | `?project=cityNight` (portCity at city) | G1 trees; G4 terrain; G6 signpost / landingStage; G9 cityBuilding; G10 climbRock; G11 portLand | FEAT-484, FEAT-488, FEAT-489, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| railwayLine (card railway) | `?project=railwayLine` (portCity at railway) | G4 terrain; G6 signpost / landingStage; G11 portLand | FEAT-484, FEAT-488, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| hailstorm (card hailstorm) | `?project=hailstorm` | G1 trees; G13 file buildings in code | FEAT-484, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| skyValley (card skyValley) | `?project=skyValley` | G1 trees; G4 terrain | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| rainyYard (card rainyYard) | `?project=rainyYard` | G1 trees; G4 terrain | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| orchard (card orchard) | `?project=orchard` | G1 trees | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| waterWorks (card waterWorks) | `?project=waterWorks` | G3 vegetation; G4 terrain | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| dunes (card dunes) | `?project=dunes` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| catacombAltar (card catacombAltar) | `?project=catacombAltar` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| cenote (card cenote) | `?project=cenote` | G1 trees | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| diverBubbles (card diverBubbles) | `?project=diverBubbles` | G4 terrain | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| forestFloor (card forestFloor) | `?project=forestFloor` | G1 trees; G3 vegetation | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| terrainWater (card terrainWater) | `?project=terrainWater` | G4 terrain | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| carrier | `?project=carrier` | G1 trees; G7 droneCamp; G8 carrier; G13 file buildings in code; C1 drawn by the place drawings of its zones | FEAT-484, FEAT-485, FEAT-487, FEAT-490 done on its branch, FEAT-491 | lead's run | lead's run | lead's run | lead's run |
| tankDuel | `?project=tankDuel` | G4 terrain | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| shakeLand | `?project=shakeLand` | G1 trees; G4 terrain | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| shakeSea | `?project=shakeSea` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| secureVehicle | `?project=secureVehicle` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| droneCamp | `/camp.html` (a page scene) | C2 page scene: camp.html, editor/camp/stage.js (its HESCO ring the camp's layout file since FEAT-485; its desk, monitors, chair and sandbags library objects since WP-PAGESCENES2, done on its branch) | FEAT-492 | lead's run | lead's run | lead's run | lead's run |

| droneCamp | `/camp.html` (a page scene) | C2 page scene: camp.html, editor/camp/stage.js (a second builder of the camp beside G7; its desk, chair and sandbags boxes in code: after WP-AUDITPORT2) | FEAT-492 | lead's run | lead's run | lead's run | lead's run |
| rigTest | `/rig.html` (a page scene) | none: the Rig editor's own page (rig.html), its stage the editor's | – (an editor page, not a scene) | lead's run | lead's run | lead's run | lead's run |
| smithyplace | `?project=smithyplace` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| heliBattle | `?project=heliBattle` | G1 trees; G7 droneCamp; (G8 the carrier model files since WP-AUDITPORT1); G13 file buildings in code; C1 drawn by the place drawings of its zones; (C4 a world on the carrier world since WP-VARIANTPLACES: its base and its patch) | FEAT-484, FEAT-485, FEAT-487 done on its branch, FEAT-490, FEAT-491, FEAT-493 done on its branch | lead's run | lead's run | lead's run | lead's run |

| heliBattle | `?project=heliBattle` | G1 trees; G8 carrier; G13 file buildings in code; C1 drawn by the place drawings of its zones; (C4 a world on the carrier world since WP-VARIANTPLACES: its base and its patch) (the camp a file since FEAT-485) | FEAT-484, FEAT-487, FEAT-490, FEAT-491, FEAT-493 done on its branch | lead's run | lead's run | lead's run | lead's run |
| airfield | `?project=airfield` | G4 terrain | FEAT-490 | lead's run | lead's run | lead's run | lead's run |
| region | `?project=region` | G1 trees; G4 terrain; G9 cityBuilding; (C4 a world on the Port city since WP-VARIANTPLACES: its two cities renamed and moved in its patch) | FEAT-489, FEAT-490, FEAT-493 done on its branch | lead's run | lead's run | lead's run | lead's run |

| heliBattle | `?project=heliBattle` | G1 trees; G7 droneCamp; G8 carrier; G13 file buildings in code; C1 drawn by the place drawings of its zones; (C4 a world on the carrier world since WP-VARIANTPLACES: its base and its patch) | FEAT-484, FEAT-485, FEAT-487, FEAT-490 done on its branch, FEAT-491, FEAT-493 done on its branch | lead's run | lead's run | lead's run | lead's run |
| airfield | `?project=airfield` | G4 terrain | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| region | `?project=region` | G1 trees; G4 terrain; G9 cityBuilding; (C4 a world on the Port city since WP-VARIANTPLACES: its two cities renamed and moved in its patch) | FEAT-489, FEAT-490 done on its branch, FEAT-493 done on its branch | lead's run | lead's run | lead's run | lead's run |
| tracesYard | `?project=tracesYard` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| cornField | `?project=cornField` | G3 vegetation | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| breakWalls | `?project=breakWalls` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| breakThrough | `?project=breakThrough` | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| dragonWash | `?project=dragonWash` | G4 terrain | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| campHome | `?project=campHome` | G1 trees; G4 terrain | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| lodBake | `?project=lodBake` | G9 cityBuilding | FEAT-489 | lead's run | lead's run | lead's run | lead's run |
| teaGarden | `?project=teaGarden` (carrier at lake) | G1 trees; G13 file buildings in code | FEAT-484, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| laundry | `?project=laundry` (carrier at garden) | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| winterTea | `?project=winterTea` (carrier at lake) | G1 trees; G13 file buildings in code | FEAT-484, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| grassFire | `?project=grassFire` (carrier at meadow) | G1 trees | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| threeTrees | `?project=threeTrees` (carrier at trees) | G1 trees | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| carHouse | `?project=carHouse` (carrier at carHouse) | G1 trees | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| neighbourhood | `?project=neighbourhood` (carrier at dryGarden) | G1 trees | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| rainyHouse | `?project=rainyHouse` (carrier at lake) | G1 trees; G13 file buildings in code | FEAT-484, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| tankRupture | `?project=tankRupture` (carrier at carHouse) | G1 trees | FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |
| hallwaySprinklers | `?project=hallwaySprinklers` (carrier at headquarters) | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| gasCylinders | `?project=gasCylinders` (carrier at below) | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| hallway | `?project=hallway` (carrier at below) | none: files only | – | lead's run | lead's run | lead's run | lead's run |
| heliBattleCamp | `?project=heliBattleCamp` (heliBattle at camp) | G1 trees (the camp a file since FEAT-485) | FEAT-490 | lead's run | lead's run | lead's run | lead's run |

| heliBattleCamp | `?project=heliBattleCamp` (heliBattle at camp) | G1 trees; G7 droneCamp | FEAT-485, FEAT-490 done on its branch | lead's run | lead's run | lead's run | lead's run |

### The pages the showcase links outside the index

| Page (showcase card) | How it opens | Code it still builds from | Port | Loads | Plays | Frame rate | Faults |
|---|---|---|---|---|---|---|---|
| creatures.html (apeGlade) | `/creatures.html`, `/creatures.html?show=fish&hunt=1` | none since WP-PAGESCENES (done on its branch): its two stages files (public/library/stages/creatureStudio, fishReef.stage.json), the URL's numbers their params | FEAT-492 | lead's run | lead's run | lead's run | lead's run |
| human.html (faces) | `/human.html` and its 6 links | a lab (its panels inline JS), its figure from the kit's files; its stage's defaults a rules file since WP-PAGESCENES (src/files/rules/humanStage.json) | FEAT-492 (its stage's defaults only) | lead's run | lead's run | lead's run | lead's run |
| test/pages/clouds.html (skyValley) | `/test/pages/clouds.html` | a test page; its sky, ground, blocks, lens and lights a file since WP-PAGESCENES (public/library/stages/cloudsSky.stage.json); its light's scaling the view's rule since WP-PAGESCENES2 (render/skyLight.js, done on its branch) | FEAT-492 | lead's run | lead's run | lead's run | lead's run |
| rig.html (editor-rig) | `/rig.html?tab=skills` | none: the Rig editor | – | lead's run | lead's run | lead's run | lead's run |
| the editor's modes (editor-*) | `/?mode=edit`, `/?mode=story`, `/?mode=terrain`, `/?mode=rig&tab=agent`, `/?mode=rig&tab=anim` | none: the editor | – | lead's run | lead's run | lead's run | lead's run |

## The generators, one by one

Size: S under a day, M one to three days, L more (the sizes of [code to files](../../plans/history/code-to-files.md#inventory-size-s--3)).

### G1 The trees (models/tree.js, treeObjects.js, crownForm.js, treeFoot.js)

- **Makes**: every tree, procedurally from its kind (sim/treeKinds.js) and its seed: trunk, limbs, twigs, leaf
  clusters, their fuel; treeObjects.js the palette's `oakTree`, `pineTree` … (the kind fixed); crownForm the forest's
  crowns; treeFoot the foot and its roots.
- **Used by** 59 entries: the Fantasy world (its great forest 303 trees), the Port city's cities, the carrier world,
  the orchard, the forest floor, the old wood, the cenote, the spider forest, most outdoor yards.
- **Port**: the user decided trees stay procedural (2026-12-19). What can still be a file: the parameter list and label
  of the tree and of each kind (a thin model file: the parameters, its `about`, its build a named maker, as recordModel's
  makers), and the generator's numbers: tree.js has some 470 decimal constants outside rules files (crownForm already
  reads src/files/rules/crowns.json): to a rules file (trees.json), the generator reading them.
  [FEAT-490](../../plans/PLAN.md#feat-490), M (with G3, G4, G10).
- **Kept in code, the reason**: the branching itself (a recursive growth from a seed, a different tree a seed; the
  user's decision), not its numbers.
- **Done on its branch** (WP-AUDITPORT4, round 461, 2026-12-31): library/models/tree.json a thin model file (its label and
  parameters, the kinds by `optionsFrom: treeKinds`, its build the maker `treeBuild` of models/tree.js called with the
  build's context, `@buildCtx`); the palette's kinds (treeObjects.js) take their knobs from it; tree.js's 461 numbers in
  src/files/rules/trees.json (by form: `form`, `pine`, `willow`, `oak`, `clumped`, `branching` with `excurrent`,
  `decurrent`, `buttress`, `lianas`, `palm`, `bamboo`, `ancientOak`), read once at its load. Every kind at four sizes, two
  seeds and four voxel sizes built as before, to the bit; its build as fast (test/auditPort4.test.js: [the stage](../../plans/history/code-to-files.md#the-kept-generators-as-thin-model-files-their-numbers-in-rules-files-round-461-wp-auditport4)).

### G2 The tree's growth marker (models/treeGrowth.js)

- **Makes**: a marker with no voxels at a tree's foot that says what that tree carries close up (ivy, fungi, moss,
  lichen, mistletoe, resin, a nest, ants, beetles): `{ prims: [], treeGrowth: params }`.
- **Used by**: oldWood (9).
- **Port**: a model file of `records` (stage 4's shape), its one emit the placement's parameters (`{ "@params": true }`).
  [FEAT-484](../../plans/PLAN.md#feat-484), S.
- **Done on its branch** (WP-AUDITPORT5, round 465): library/models/treeGrowth.json; models/treeGrowth.js deleted
  (test/auditPort5.test.js: the same record).

### G3 Vegetation (models/vegetation.js)

- **Makes**: trees by kind or mix, shrubs, flowers and stones scattered over an outline on a jittered grid (each tree
  an object of its own), and the terrain's areas' vegetation fields (expandVegetation, at the scene's build).
- **Used by** 14: ricochet, k9, wildlife, pasture, beeMeadow, aviary, oldWood, wolfValley, the Fantasy world's forest,
  waterWorks, forestFloor, cornField.
- **Port**: the scatter stays an engine step (it expands a placement into objects as the setups do), but its tables are
  code: VEG_MIXES, SHRUB_MIXES, FORESTS, the flower and stone tables (some 100 decimals): to a rules file
  (vegetation.json); its parameter list a thin model file as G1's. [FEAT-490](../../plans/PLAN.md#feat-490), S.
- **Done on its branch** (WP-AUDITPORT4, round 461): library/models/vegetation.json the patch's model file (its shape,
  width, depth and the vegetation fields as the parameter set `vegetation`, its trees a temperate mix by the set's
  `values`); src/files/rules/vegetation.json the mixes, the undergrowth's mixes, the forests, the crop fields, the flowers'
  colours, the fields (`fields`, the editor's knobs a terrain area shares) and the scatter's numbers (`scatter`: the grid,
  the streams, the dead wood, the fairy rings, the flowers). The scatter stays an engine step. Every mix, forest, field
  and colour scattered as before ([the stage](../../plans/history/code-to-files.md#the-kept-generators-as-thin-model-files-their-numbers-in-rules-files-round-461-wp-auditport4)).

### G4 The terrain (world/gen/terrain/terrain.js, the `terrain` model)

- **Makes**: a place's ground from its areas (hills, pits, levels, surfaces, water, lava), its brush layer and height
  map, its characters (reef, dunes, ivy, swarms, water paths), voxelised as columns.
- **Used by** 35 (every scene with shaped ground; the Port city's places since their coast was baked into terrains).
- **Kept in code, the reason**: it is the interpreter of the terrain's data, which is the scene's (params.areas,
  params.layer, the height map): not a generator of content of its own. **Port of what is left**: its tables
  (SURFACES, the profiles, the defaults) to a rules file. [FEAT-490](../../plans/PLAN.md#feat-490), S.
- **Done on its branch** (WP-AUDITPORT4, round 461): src/files/rules/terrain.json its surfaces, the coral's colours, the
  Place area, an area's fields (`area`, the characters' and the vegetation's where its markers stand), a new terrain's
  areas, its label and parameters (`model`) and the builder's numbers (the roughness, the field's, the grass's colour,
  the columns', the swarms', the marram's). The model stays code (it interprets the scene's data; its `create` and
  `ground`), reading them. A terrain of every surface built as before ([the stage](../../plans/history/code-to-files.md#the-kept-generators-as-thin-model-files-their-numbers-in-rules-files-round-461-wp-auditport4)).

### G5 The village props (models/villageProp.js)

- **Makes**: thirteen kinds of one type (barrel, crate, cart, well, fence, woodpile, sacks, lantern, stall, forge, hive,
  dung, cobbles); each but the cobbles its library file laid by its kind's parameters; the cobbles drawn along a way; a
  hitched cart a moving prop of the sim.
- **Used by** 12: the Fantasy world (21) and its frigate's quay, the intro, beeMeadow, aviary, petYard.
- **Why it was kept** (stage 3): one type of three builds; a model file a kind would change every scene's type.
- **Port**: one model file `villageProp` with an `entry` shape whose file is named by the kind (`idParam`, the house's
  way), its parameters clamped (`clamp`) and shown by kind (`when`), the cobbles a branch with no voxels (`records`,
  drawn), the hitched cart a branch building `groundProp` (`@build`). No scene changes type. The kind tables the tests
  read (PROP_KINDS, VILLAGE_PROP_FILES, VILLAGE_PROP_PARAMS) read from the file. [FEAT-486](../../plans/PLAN.md#feat-486), M.
- **Done on its branch** (WP-AUDITPORT5, round 465): library/models/villageProp.json, one `entry` model file: its file
  named by its kind (`idOf` "props/village/${kind}", not `idParam`: the kind is not the file's id), its kinds' parameters
  the file's `kinds` read by `@clamped` from the parameters given (one `clamp` range a parameter could not give each
  kind its own count), the fence's bays a `derive`; `bare` (no file) for the cobbles, a kind with no file and the
  hitched cart (`@build` groundProp). models/villageProp.js deleted; the tests read the kinds from the model file. The
  same build for every kind, parameter and placement (test/auditPort5.test.js).

### G6 The signpost and the landing stage (models/landingStage.js)

- **Makes**: a signpost (two boxes and a road portal to another place) and a wooden landing stage with a rowing boat
  moored at its end and its walk-in spot.
- **Used by** 34: every place of the Fantasy world and the intro (20 signposts), the Port city's places (8).
- **Port**: two model files of `shapes`: the signpost's boxes and its `portalsTo`; the landing stage's planks and piles
  as repeats along its length, the boat `@build: rowBoat` (the boats are model files since stage 6b), its portal and
  spawn as emits. Their colours from the library's wood. [FEAT-484](../../plans/PLAN.md#feat-484), S.
- **Done on its branch** (WP-AUDITPORT5, round 465): library/models/signpost.json and landingStage.json (shapes); the boat
  by the maker `placeRowBoat` rather than `@build: rowBoat` (the boat's build moved to the stage's end, its custom hull
  test moved with it and its prims tied to the stage's float, which `@build` does not do); the colours kept as the code
  had them (the same build to the bit). models/landingStage.js deleted (test/auditPort5.test.js: all 34 scenes'
  placements).

### G7 The drone camp (models/droneCamp.js; and editor/camp/stage.js)

- **Makes**: the HESCO ring round any radius with a gap at the gate's bearing, the tents, the operations desk, pads,
  mast, jammers, panel, lamp poles and sandbags (each a library file), laid by its parameters as a layout made in memory.
- **Used by** 5: the carrier world's camp (carrier, heliBattle, campIsland, campNight, heliBattleCamp); and the camp
  page (camp.html) builds the same camp again from its scene file's `camp` data (C2).
- **Why it was kept** (stage 3): a layout's repeats are linear; the ring is polar with a gap.
- **Port**: the setup files already say a ring (public/library/setups/: an item's `ring { r, n, from, span }`,
  world/gen/terrain/homeSetups.js). Give rig/rigLayout.js the same polar repeat (a radius, a count or a cell size, a
  start and a span) and the camp is a model file with a `layout` shape over its pieces' files, its spots sums of the
  radius and the gate (as the docks'); the camp page then reads that file for its props, one camp for both.
  [FEAT-485](../../plans/PLAN.md#feat-485), M.
- **Done on its branch** (WP-AUDITPORT2, round 459, 2026-12-31): rig/rigLayout.js has the ring (a repeat
  `{ ring: { r, count | spacing, from, span, gap: { at, width | arc }, face } }`, the set-up files' angles; homeSetups.js
  reads its rings through it, one reading), a part laid `on` a type of point, "{n}" in a part's name and a condition on a
  sum (`{ param: '=…', above }`) ([rig files](../editor/rig-files.md#layout-where-things-are-on-it)). The camp is the layout file
  library/objects/props/military/drone-camp (its parameters radius, gate, gateGap, drones, jammers and kit; its spots its
  points) under the model file library/models/droneCamp.json (its loads and the drawn things its hooks emit from the
  points); models/droneCamp.js and src/files/rules/droneCamp.json are gone; render/villageDrawing.js draws the same file
  for the placement's context. The camp page lays its HESCO ring from the same file (its scene file's `camp.ring`: the
  file and its parameters, the kit off). Proved the same as the code it replaced, read from git
  (test/auditPort2.test.js): the placements for radii 5 to 30 m, seven gates, every count of drones and jammers; the
  build's prims (their voxels sampled), loads and props for the scenes' placements and more; the drawing's instances; the
  page's cells. Nothing of it is left in code. Left: the lead's shots (camp.html, campIsland, campNight, heliBattleCamp).

### G8 The carrier (models/carrier.js)

- **Makes**: the flight deck (its file ships/ships/carrier-deck laid with a helipad count; its props, marks, sea,
  spawn, the hatch's and the boat's portals, all read from the file's points) and the carrier (a composite whose
  children are the deck, below deck and its places).
- **Used by** 2 (carrier, heliBattle) and every variant of the carrier world opens it.
- **Port**: the flight deck is an `entry` model file (stage 3's shape: the file, a `ctx` of the helipads, `portalsTo`
  from the file's points, `when` on the marks); the carrier a model file with `children` (stage 4b's camera and group
  have them). [FEAT-487](../../plans/PLAN.md#feat-487), S.
- **Done on its branch** (WP-AUDITPORT1, round 457, 2026-12-31): library/models/carrierDeck.json an `entry` model file
  (`shape.ctx` the spots' count; its drawing point `deck` read by `@filePoint`, its props kept by the count with the new
  entry value `@shown`, the portals by `hatchTo` and `boatTo`), library/models/carrier.json a model file of the deck's
  build (`@build`, `paramsFrom`) with its `children`; models/carrier.js deleted, nothing left in code. The same as the
  code for every case compared (test/auditPort1.test.js: [the stage](../../plans/history/code-to-files.md#the-showcase-audits-ports-the-surveillance-kit-and-the-carrier-round-457-wp-auditport1)).

### G9 The city buildings (library/models/cityBuilding.json, models/cityFiles.js, world/gen/city/cityFiles.js; was models/cityBuilding.js)

- **Makes**: a building of the city (flats, offices, a shop, a terrace, a school, a hospital, a police or fire station):
  its fabric its file's (cityBuildingDesign writes one a parameter set), then in code: each room furnished by its kind
  and the seed (world/gen/city/furnish.js: hundreds of pieces), the portals and stairs between bands of floors, a file
  made in memory for a set the library lacks; and the city's API (cityPlanOf, floorBand, loadCityFiles, cityBuildingsOf).
- **Used by** 10: the Port city and its city and Eastgate (248 placements), the region (332), lodBake.
- **Why it was kept** (stage 3): a generator of what is in it, and the city's API.
- **Port**: the furnishing is the part that is content: rooms by kind as layout files (a bedroom, a kitchen, an office
  floor … each a layout of library furniture with parameters for its size, as the furnished house's rooms), picked by
  the room's kind and seed, written by tools/authoring/makeCity.mjs for the scenes' buildings; the model a file of an
  `entry` shape over the building's file, its portals and stairs `emit`s from its plan's points, its band of floors a
  `ctx`; the city's API stays engine code beside it (world/gen/city), the model no longer holding it. Its labels,
  curtain colours and portal offsets to a rules file first. [FEAT-489](../../plans/history/done-items.md#feat-489), L.
- **Done on its branch, stage 1** (WP-CITYFILES1, round 470): the pieces the rooms are furnished with (31: the sofa,
  beds, desks, shelves, counters, the bath … all but the chair and the armchair, which are the chair model file's) are
  public/library/tables/room-pieces.json, read by src/files/roomPieces.js; furnish.js keeps the rooms' recipes and the
  packer. The scenes' furnished city buildings (342 in portCity, parkCity and the region's files) place their stored
  `furniture` from the file. Every piece and every stored
  room the same as the code made it, as voxels and as bodies, and every kind of building furnished from its plan the
  same (test/cityFiles1.test.js, against furnish.js at 903960510). Its fabric (facades, slabs, insides, stairs,
  windows) was a building file already (cityBuildingDesign, tools/authoring/makeCity.mjs; the labels, curtain colours
  and portal offsets src/files/rules/cityBuilding.json since WP-MODELFILES8). **Left** (stages 2 to 4): (2) the rooms'
  recipes by kind as room layout files of these pieces (which pieces a living room, bedroom, office … gets and the
  walls it prefers, its colours' lists), furnish.js the packer reading them; (3) the model a file of an `entry` shape
  over the building's file (its band of floors a `ctx`, its portals and stairs `emit`s from its plan's points, its
  furniture a hook), models/cityBuilding.js deleted; (4) the city's API (cityPlanOf, floorBand, loadCityFiles,
  cityBuildingsOf, cityFilesReady) to world/gen/city.
- **Done on its branch, stage 2** (WP-CITYFILES2, round 473): the rooms' recipes by kind (17 kinds: which pieces, the
  walls each prefers, the tables, the desks' grid and the beds' row, where a living room's fire starts) and the lists
  they pick from by the seed (SOFAS, RUGS, the shops' goods) are public/library/tables/room-layouts.json, read by
  src/files/roomLayouts.js; world/gen/city/furnish.js is the packer that runs a kind's steps. Every room of the 8 kinds
  of building (five sizes, four seeds) and of every scene's furnished city building furnished the same, as voxels and
  as bodies, their stored rooms placed the same (test/cityFiles2.test.js, against furnish.js at 52acb9be3). **Left**
  (stages 3 and 4): (3) the model a file of an `entry` shape over the building's file: its band of floors a `ctx`,
  its portals and stairs `emit`s from its plan's points, its furniture a hook calling the packer on the room layouts
  (or its stored `furniture`), the made-in-memory file for a set the library lacks a hook too; models/cityBuilding.js
  deleted; (4) the city's API (cityPlanOf, floorBand, furnitureOf, loadCityFiles, cityBuildingsOf, cityFilesOf,
  cityFilesReady, cityFiles.onMade) to world/gen/city, its importers (main.js, cityMake, citySaved, the prebuild
  worker, the editor) repointed; then G9 is files and the packer only.
- **Done on its branch, stage 3** (WP-CITYFILES3, round 477): the model is public/library/models/cityBuilding.json, an
  `entry` model file over the building's file: its band of floors the file's `ctx` (`f<k>`, `y<k>`, `t<k>`, its detail
  and colours), its doors' and stairs' portals and its spawn `emit`s from its plan's entrance and stair core, its
  numbers src/files/rules/cityBuilding.json's and cityRules.json's; its file's id, a missing file, its walls' colour and
  its furniture (the packer on the room layouts, or its stored `furniture`) makers it names, models/cityFiles.js's, with
  the city's API; models/cityBuilding.js deleted. Every scene's city building (portCity, parkCity, region) and fresh ones
  of the 8 kinds built the same, a sample voxelized the same (test/cityFiles3.test.js, against models/cityBuilding.js at
  26c3ec9b1: [the stage](../../plans/history/code-to-files.md#the-showcase-audits-ports-the-city-building-a-model-file-round-477-wp-cityfiles3)).
  **Left** (stage 4): the city's API (models/cityFiles.js) to world/gen/city, its importers repointed.
- **Done on its branch, stage 4** (WP-CITYFILES4, round 479): the city's API (floorBand, furnitureOf, cityFileIdOf,
  cityFileOf, cityFileRead, cityPlanOf, cityBuildingsOf, cityFilesOf, cityFilesReady, loadCityFiles, cityFiles.onMade,
  MODEL_DEFAULTS, fileCtx) is src/world/gen/city/cityFiles.js; main.js, the simulation (its two srcLayout exceptions
  dropped), cityMake, citySaved, makeCity.mjs, makeRegion.mjs and the tests import it there; models/cityFiles.js keeps
  the makers the model file names. G9 is files and the packer only: FEAT-489 done
  ([the stage](../../plans/history/code-to-files.md#the-showcase-audits-ports-the-citys-api-beside-its-generator-round-479-wp-cityfiles4)).

### G10 The climbing rock (models/climbRock.js)

- **Makes**: a climbable rock face as a signed distance field (a leaning slab, arêtes, dihedrals, roofs, bulges, ledges)
  and its holds found from it.
- **Used by** 8: the Port city's climbing gym (9 placements: crag, climbGym, city, portCity …).
- **Kept in code, the reason**: the user's decision (2026-12-19: the climbing rock stays procedural) and an SDF with
  hold extraction is no shape a file can say. **Port of what is left**: its parameter list a thin model file (G1's way)
  and its 400 decimal constants to a rules file (climbRock.json). [FEAT-490](../../plans/PLAN.md#feat-490), M (with G1).
- **Done on its branch** (WP-AUDITPORT4, round 461): library/models/climbRock.json a thin model file (its kinds and grades
  by `optionsFrom`, its build the maker `climbRockBuild`); src/files/rules/climbRock.json its tables (kinds, grades, a
  gym's hold colours, grades and route mixes, the sit start, the holds' grip) and its 331 numbers by step (`rockSpec`,
  `gymRoutes`, `naturalRock`, `featureShape` by feature, `rockSDF`, `extractHolds` …). 112 rocks (their spec, bounds and
  field) and the holds of four as before ([the stage](../../plans/history/code-to-files.md#the-kept-generators-as-thin-model-files-their-numbers-in-rules-files-round-461-wp-auditport4)).

### G11 The Port city's coast (models/portCoast.js `portLand`)

- **Makes**: one surface function for the coast (the quay, the yard, the highway, the slip roads, the rail's bed) that
  laid the places' ground; since WP-PORTCITY2 their ground is baked into terrains (world/gen/port/coastBake.js) and the
  `portLand` objects are `seaOnly` (the sea's level and the ramp's walk boxes); its function still draws the far land
  round the places (LANDS.portCoast, world/gen/terrain/archipelago.js) and its constants (HW, HARBOUR, HIGHWAY, CROSS,
  SLIP, SEA_Y) are read by coastBake, render/rail.js and the archipelago.
- **Used by** 12: the Port city and its variants (harbour, highway, city, city2, eastgate, railway, railwayLine,
  cityStation, cityTrain, cityAvenue, cityNight).
- **Port**: the `seaOnly` coast a model file of `records` (the sea, the walk boxes); the far land a land file (stage 7's
  way: tools/authoring/landFiles.mjs bakes portCoast's heights); the constants read from coast.json by their readers;
  portCoast.js then an authoring tool (tools/authoring/lands/). [FEAT-488](../../plans/PLAN.md#feat-488), M.
- **Done on its branch** (WP-AUDITPORT3, round 460, 2026-12-31): library/models/portLand.json a model file of `records`
  (the sea's level, the ramp's walk boxes worked out in its hooks from the coast file's numbers, `@rule` coast); the far
  land the heightmap library/lands/portCoast.land.json (src/files/landMaps.js's format, the dragon isle's: a grid every
  metre, 34 kB, made by tools/authoring/landMaps.mjs from the surface function), which the archipelago and the railway's
  fences read; every constant read from coast.json through src/files/coastFile.js (coastBake, render/rail.js,
  world/transport/rail/line.js placeTracks, models/shapeModel.js, the model file); models/portCoast.js deleted, its
  surface function and voxel coast the authoring tool's (tools/authoring/lands/portCoast.js: makePortFiles.mjs terrain
  and landMaps.mjs). Nothing of it left in the engine's code. The same as the code for every case compared
  (test/auditPort3.test.js: [the stage](../../plans/history/code-to-files.md#the-showcase-audits-ports-the-port-citys-coast-round-460-wp-auditport3)).

### G12 The surveillance kit (models/surveillance.js)

- **Makes**: the security camera (cctv: fixed, pan or dome; its housing, mount, aim, cabling), the power cabinet, the
  server rack, the monitor wall and the mirror: their prims and records (guardedOffice is a model file since stage 2).
- **Used by** 2: surveilPost and officeMovie (6 cameras, 2 cabinets, a rack, a monitor wall, 3 mirrors).
- **Port**: five model files of `shapes` (stage 5's way: boxes and cylinders by the parameters, the records `emit`ted,
  the aim by the `lampDir` maker already in models/lightAim.js); the kinds' and hardening tables (CAMERA_KINDS,
  HARDENING_NAMES, MIRROR_KINDS) to a rules file the sim and the editor read. [FEAT-483](../../plans/PLAN.md#feat-483), M.
- **Done on its branch** (WP-AUDITPORT1, round 457, 2026-12-31): library/models/cctv.json, powerCabinet.json,
  serverRack.json, monitorWall.json and mirror.json model files of shapes (the aim `@make` `lampDir`); the kinds' tables
  src/files/rules/surveillance.json (the options' lists `cameraKinds`, `hardenings`, `mirrorKinds`); models/surveillance.js
  deleted, nothing left in code (its unread OFFICE plan in guardedOffice.json's about). The same as the code for every case
  compared (test/auditPort1.test.js: [the stage](../../plans/history/code-to-files.md#the-showcase-audits-ports-the-surveillance-kit-and-the-carrier-round-457-wp-auditport1)).

### G13 The file buildings registered in code (models/index.js `fileBuilding`)

- **Makes**: the veranda, the greenhouse, the tiled shed and the garage: library files (buildings/*) whose label is a
  string in models/index.js.
- **Used by** 7: winterMorning (garage), hailstorm (greenhouse, tiled shed), the carrier world's lake (veranda).
- **Port**: four `entry` model files (stage 3's shape, one line each). [FEAT-484](../../plans/PLAN.md#feat-484), S.
- **Done on its branch** (WP-AUDITPORT5, round 465): library/models/veranda.json, greenhouse.json, tiledShed.json,
  garage.json; their fire and lights `@ignite`, `@lights`; models/buildingFile.js `fileBuilding` deleted.

### G14 The rope (models/rope.js)

- **Makes**: a fast rope from a gantry, a zipline between two poles, a rappel anchor (with a tower), a line between two
  posts: the posts' prims and the world's rope or line.
- **Used by**: no scene file; the editor's palette and the squads' training (ai/rope.js).
- **Port**: a model file of `shapes` (its posts and beam by kind, its rope a record). [FEAT-484](../../plans/PLAN.md#feat-484), S.
- **Done on its branch** (WP-AUDITPORT5, round 465): library/models/rope.json; models/rope.js deleted.

### Kept in code: the machinery and the data objects

- **cable, curve** (models/cable.js, curve.js): their content is the scene's data (each strand's points, the curve's
  control points); the code turns it into lines for the simulation. No port.
- **group, place** (models/composite.js), **building** (models/buildingFile.js), the model runner and its makers
  (fileModel, entryModel, recordModel, shapeModel, landModel, layoutModel, primFile, generatedFiles, groupExpand,
  importedObject, meshTools, meshVoxels, voxelizer, wheelDrawn, officeBlockFile, modelGenerators): the engine that
  reads the files. No port.
- **The city's builder** (world/gen/city: cityPlace, layout, streets, furnish's picking, plan): it lays a city from
  its layout data, which is the scene's (zone.city.layout: its seed, roads, blocks); the parks WP-PARKS1 adds go
  there as data and rules. The furnishing's content moves to files with G9.

## The other code

### C1 The place drawings in render/

What render/ draws over a place's voxels from code, by place: the church's tracery, stained glass and its light
(render/church.js, 1621 lines: the Fantasy world's island), the ossuary's arrangement of its bones (render/ossuary.js:
the catacombs; the bones themselves a library file), the castle's court and its great hall (render/castleCourt.js,
greatHall.js: the castle, feast), the village houses' timber and plaster (render/villageHouse.js: the village; files since FEAT-200 HI, the generator out of src/ since stage 3), the
office's finishes (render/officeDress.js: officeMovie), the camp's lit and moving things (render/campPower.js), the
trees' close-up growth (render/treeDetail.js: oldWood, the great forest), the frigate's hull, sails, crew and damage
(render/frigate*.js: every frigate scene) and the docks (render/docks.js, shipyardDrawing.js). FEAT-200 (c) and (d)
list most of them; some are "left as code by choice" there (masts, radars, nets, doors' hardware, torches).

- **Port**: their fixed geometry (tracery, trims, panels, mouldings) as library parts drawn by render/fileShapes.js,
  as WP-L did for the ossuary's bones and the city's props; what follows the sim (light through the glass, the sails'
  cloth, the camp's power, damage) stays the renderer's. A stage per place, the church first (the most geometry).
  [FEAT-491](../../plans/history/done-items.md#feat-491), L.
- **Done on its branch: the church** (stage 1, WP-PLACEPARTS1, round 468, 2026-12-31): render/church.js's fixed geometry
  is four library parts, `buildings/parts/church/stonework`, `glass`, `furnishings` and `timber` (made by
  tools/authoring/makeChurchParts.mjs from the old code read from git, a piece a drawn part and material), drawn through
  render/fileShapes.js; it keeps the glass's painting and the sun through it, the painted stone and wood, the flames, the
  parts' voxels (1621 lines to about 1070; test/placeParts1.test.js: the same meshes within 0.3 mm and 0.4°).
  [Shapes from library files](../rendering/renderer-core.md#shapes-from-library-files).
- **Done on its branch: the castle's court and great hall** (stage 2, WP-PLACEPARTS2, round 471, 2026-12-31): their
  fixed shapes are library parts a parameter set, `buildings/parts/castle/court-<key>` and `hall-<key>` (four files:
  the Fantasy world's court and hall, the feast's hall on its own, the court's defaults), made by
  tools/authoring/makeCastleParts.mjs from the old code read from git; what follows the sim stays the renderers' (the
  court's jets and splashes, the bridge's turn and chains, the trees' hollows; the hall's paintings, the banners' sway,
  the charring and burning, the jester's fire). render/castleCourt.js 770 lines to about 530, greatHall.js 717 to
  about 490; test/placeParts2.test.js: the same objects within 0.3 mm. A parameter set no scene placed has no file till
  the maker runs (the place draws what follows the sim only and warns).
- **Done on its branch: the village houses** (stage 3, WP-PLACEPARTS3, round 474, 2026-12-31): they were drawn from
  their files already (FEAT-200 HI: buildings/village/* a file a house kind, the roofs' pieces buildings/parts/village/*;
  render/villageDrawing.js only follows the voxels); the generator they were made from, render/villageHouse.js, left
  src/ and is read from git by tools/authoring/makeVillageHouses.mjs, which remakes them and holds them to it
  (`--check`; test/placeParts3.test.js: the stored layout to the bit, the drawing mesh by mesh).
- **Done on its branch: the office's fittings and the camp's housings** (stages 4 and 5, WP-PLACEPARTS4, round 476,
  2026-12-31): render/officeDress.js's cills, coping, entrance, lab door frame, fume hood, architraves and doors' leaves
  are `buildings/parts/office/office-<key>` (a file a parameter set, tools/authoring/makeOfficeParts.mjs), its tiles
  (snapped to their voxels) and light panels its own; render/campPower.js's monitors, chair, map stand, lamp heads,
  jammers' whips and lights and the park's status light are one kit, `buildings/parts/camp/kit`
  (tools/authoring/makeCampParts.mjs), its arrangement the kit's drawing, the power, lights, rotor and cables its own
  (the turbine, panels, drones and mast were files already). test/placeParts4.test.js: the same objects within 1 mm.
- **Done on its branch: the docks** (stage 7 of the plan's numbering, (8) below; WP-PLACEPARTS5, round 478,
  2026-12-31): render/docks.js's fixed drawing (the quay, its coping, flags, bollards, fenders, steps and lanterns, the
  sheers and crane, the slip's ways, blocks and scaffolding, the sawpit, timber, steam box, pitch pots, rope walk and
  workshop) is `buildings/parts/docks/docks-<key>` (a file a parameter set: its parts list the entry's drawing) and the
  kit of shapes it repeats, `buildings/parts/docks/kit` (tools/authoring/makeDocksParts.mjs, `--check`); the hull on
  the stocks stays code (framed and planked as the yard gets on), and render/shipyardDrawing.js had nothing fixed of its
  own left (its brow, spar, cart, sheers, stage, hawser and launch were FEAT-200's files; a stage of another size is
  made to it). render/docks.js 616 lines to about 380; test/placeParts5.test.js: the same objects and parts within 1 mm.
- **Done on its branch: the trees' close-up kit** (stage 6 of the plan's numbering, (6) below; WP-PLACEPARTS7, round
  481, 2026-12-31): render/treeDetail.js's fixed shapes (the three brackets, the climber's stem piece, the ivy leaf, the
  moss cushion, the lichen rosette, the mistletoe ball, the resin drop, the wasp nest) are one kit,
  `nature/parts/trees/kit` (tools/authoring/makeTreeParts.mjs, `--check`), instanced as before. **Kept in code, the
  reason**: where each one grows and how big (sim/treeDetail.js treeGrowth, from each tree's seed, trunk line, limbs and
  the ground's slope), how many the season and the tier give, the fade-in, the moss's cover and dryness over the days,
  the charring and a felled tree's fall: all of it follows each tree's own growth and the sim, and the trees stay
  procedural (the user's decision, G1). The roots are the tree's own bark (render/trees.js), the honey fungus the
  mushrooms' file already. render/treeDetail.js 705 lines to about 560; test/placeParts7.test.js: a wood of five kinds
  at two seeds, every season, the same objects (each instance's matrix and tint, each shape within 0.1 mm).
- **The next stages**, each a package: (6) the trees' close-up growth: done (above); (7) the frigate
  (render/frigate*.js: the hull's fixed fittings, guns, boats and deck furniture as parts; its sails' cloth, rigging
  under load, crew and damage its own; L, in two packages); (8) the docks and shipyard: done (above). Also left of the church: its painted textures (stone, vault, oak, the glass, the rosette)

- **Done on its branch: the frigate's hull** (stage 6a of two, WP-PLACEPARTS6, round 480, 2026-12-31): her guns, lids,
  anchors, capstan, wheel, rudder, lanterns, lion and launch were FEAT-200's files already; render/frigateHull.js's
  hull (the shell and its skin, the stern and galleries, the bow, the decks, the fittings, the gun deck's furniture,
  the booms, the keel and stem: 4 342 parts) is `ships/parts/frigate/hull` (what every seed draws alike, its parts list
  the entry's drawing), `ships/parts/frigate/kit` (the shapes it repeats) and `ships/parts/frigate/hull-<key>` a
  seed (its carvings and tints), made by tools/authoring/makeFrigateParts.mjs from the old code read from git
  (`--check`); her shape for the sim stays her layout's, `hullPoint` and the lower hull's grid code. render/frigateHull.js
  1039 lines to about 380; test/placeParts6.test.js: the same parts and objects within 1 mm, for seeds 1, 2, 3 and 5.
- **Done on its branch: the frigate's rig** (stage 6b, WP-PLACEPARTS8, round 486, 2026-12-31): render/frigate.js's still
  spars (masts, hoops, caps, trucks, tops, crosstrees, bowsprit, jib boom, cap, gammoning, spritsail yard, martingale:
  162 parts; a stump a mast) are `ships/parts/frigate/rig`, the shapes repeated (the yards' spar, block, deadeye, the
  launch's oar from frigateSail.js, the shot hole and stove-in planking from frigateDamage.js)
  `ships/parts/frigate/rig-kit`, made by tools/authoring/makeFrigateRig.mjs from the old code read from git
  (`--check`); frigateCrew.js had nothing fixed left (its tools kit/tools/ship-tools already, its staves rods sized to
  them); kept in code with the reason: the sails' cloth, the lines, the flags, the spars' places, the crew's poses, the
  holes' places, fire, and THREE's primitives sized by a number; test/placeParts8.test.js: her drawing the old one
  object by object and part by part for seeds 1, 2, 3 and 5, and with a mast lost.
- **The next stages**, each a package: (6) the trees' close-up growth (render/treeDetail.js: trees stay procedural by the
  user's decision, so only its fixed bark and branch kit, if any; S, or kept with that reason); (7) the frigate
  (render/frigate*.js: the hull and the rig done (above)); (8) the docks and shipyard: done (above). Also left of the church: its painted textures (stone, vault, oak, the glass, the rosette)
  as image files, and the windows' layout (the lights' outlines the glass is painted and lit over) as data of its file.

### C2 Page scenes in inline JS, and the films' tables

- **creatures.html**: its two stages (the apes' and monkeys' studio, the fish school over a reef) are set up in inline
  JS with hand-made materials (a ground plane, a sand plane); port: two scene files (a studio scene and a reef scene,
  public/examples/scenes/) the page opens through the editor's stage, its URL numbers their parameters.
- **camp.html** (droneCamp): its camp is data (the scene file's `camp`, FEAT-205); its HESCO ring is the drone camp's
  layout file since FEAT-485 (G7, WP-AUDITPORT2: `camp.ring`, the file and its parameters); its tents are the scene's
  placements of library objects; its desk, chair and sandbags were still boxes in code with hand-made materials
  (library objects since WP-PAGESCENES2).
- **test/pages/clouds.html**: a test page with its sky in inline JS; port: a scene file of the sky valley's weather.
- **human.html**: the human lab (a tool page, not a scene): only its stage's defaults (light, ground, camera) to a rules
  file; the figure is the kit's files already.
- **The films' sounds**: audio/introSound.js INTRO_AMBIENCE and OFFICE_AMBIENCE (the beds and one-shots of each beat)
  are tables in code; port: into each scene file's `film` (data, as the shots and beats are since FEAT-205).
- [FEAT-492](../../plans/PLAN.md#feat-492), M. **Done on its branch** (WP-PAGESCENES, round 463, 2026-12-31): creatures.html's
  stages and the clouds page's sky are page stage files (public/library/stages/creatureStudio, fishReef, cloudsSky.stage.json,
  format `fireSim.pageStage`, read by src/files/pageStages.js, the URL's numbers their `params`, the backdrop put in by
  render/pageStage.js; not example scenes: [known limitations](../known-limitations.md#the-page-stages-feat-492-wp-pagescenes));
  human.html's stage defaults src/files/rules/humanStage.json; the intro's and the office raid's ambience their scene files'
  `film.sound` (cinema/films.js filmSound), audio/introSound.js holds no table. Each as the old code had it
  (test/pageScenes.test.js, the old pages read from git). **Done on its branch** (WP-PAGESCENES2, round 487, 2026-12-31):
  camp.html's desk (with the tactical map's board and post), its monitors' housings, the operator's chair and the
  sandbags are library objects (buildings/parts/camp/desk, desk-monitor, desk-chair, sandbag; made by
  tools/authoring/makeCampDesk.mjs from the old boxes, their looks the material library's), placed by
  editor/camp/stage.js from the scene file's `camp.objects` and `camp.sandbags` (its object, perRow, step); the films'
  event sounds their scene files' `film.sound.events` (an event type → a one-shot, or one by a field of the event:
  audio/introSound.js `eventSound`; the intro's and the kraken's, the office raid's and the spell hall's), the switches
  gone; the clouds page's light the world view's rule (render/skyLight.js `skyLight`, `skyLightDir`, `skyLightColor`,
  its numbers src/files/rules/skyLight.json; render/view.js applySky reads it too), the page's night its stage file's
  `light.night`. Each as the old code (test/pageScenes2.test.js). **Left:** the lead's shots and listen; the camp page
  on the camp's model file (with G7); what stays: [known limitations](../known-limitations.md#the-page-stages-feat-492-wp-pagescenes).

### C3 (folded into C2)

The films' tables are C2's last point; the films themselves (intro, officeMovie, spellHall, kraken) are their scene
files' `film` data played by the one director (cinema/filmDirector.js), their actions generic (cinema/worldActions.js,
vesselActions.js): no port beyond the sounds.

### C4 Worlds copied from file to file

Not code, but the user's rule of no duplicates: three scene files carried a copy of another world. **Done on its branch
(WP-VARIANTPLACES, round 466):** each is a world on its base now, `base` and `patch` (files/scenePatch.js: its places,
objects and settings added, taken away or changed; [projects and files](../editor/projects-and-files.md)), opening exactly
as the copy did (test/variantPlaces.test.js reads the copies from git): the intro on fantasy (264 → 63 kB), heliBattle on
carrier (48 → 8 kB), region on portCity (2.1 MB → 720 kB). What follows is how they were.

- **intro**: its scene file holds the whole Fantasy world (its eleven places, 331 trees, 64 animals …) plus the wreck
  coast and its film, a second copy of fantasy.scene.json kept in step by hand.
- **heliBattle**: the whole carrier world plus its helicopters.
- **region**: the Port city's two cities (their 248 buildings and trees) plus Saltmere, the airports and the country.
- **Port**: a variant that adds places: `base` + `at` today opens a base at one of its places; a variant's own `zones`
  (added places: the wreck, the helicopters' attack) and objects merged into a base place (the helicopters) would make
  intro a variant of fantasy, heliBattle one of carrier, region one over the Port city's cities.
  [FEAT-493](../../plans/PLAN.md#feat-493), M.

## Every link to open (the lead's run)

On the integration server; one per line: each scene by its id (the 135 of the index: the two page scenes by their
page), then the showcase's other links (its `&walk=1`, `&as=`, `?scenario=` with parameters, the pages and the editor's
modes). Fill the table's last four columns from it.

```text
http://localhost:5174/showcase.html
http://localhost:5174/?project=armourRange
http://localhost:5174/?project=ricochet
http://localhost:5174/?project=winterMorning
http://localhost:5174/?project=suvTrack
http://localhost:5174/?project=winterPass
http://localhost:5174/?project=motocross
http://localhost:5174/?project=squadRange
http://localhost:5174/?project=surveilPost
http://localhost:5174/?project=squadClash
http://localhost:5174/?project=actsYard
http://localhost:5174/?project=furnishedHouse
http://localhost:5174/?project=rescueTeam
http://localhost:5174/?project=windowEntry
http://localhost:5174/?project=windowEntryNight
http://localhost:5174/?project=ambushValley
http://localhost:5174/?project=battleFormations
http://localhost:5174/?project=arena
http://localhost:5174/?project=dojo
http://localhost:5174/?project=fightYard
http://localhost:5174/?project=martialYard
http://localhost:5174/?project=wallCourse
http://localhost:5174/?project=faceGallery
http://localhost:5174/?project=bodyParade
http://localhost:5174/?project=wineInFace
http://localhost:5174/?project=armoury
http://localhost:5174/?project=riverPatrol
http://localhost:5174/?project=crag
http://localhost:5174/?project=k9
http://localhost:5174/?project=wildlife
http://localhost:5174/?project=pasture
http://localhost:5174/?project=beeMeadow
http://localhost:5174/?project=aviary
http://localhost:5174/?project=oldWood
http://localhost:5174/?project=wolfValley
http://localhost:5174/?project=petYard
http://localhost:5174/?project=reef
http://localhost:5174/?project=apeGlade
http://localhost:5174/?project=riverBank
http://localhost:5174/?project=greatForest
http://localhost:5174/?project=fantasy
http://localhost:5174/?project=portCity
http://localhost:5174/?project=gravityLab
http://localhost:5174/?project=glassGallery
http://localhost:5174/?project=seaSpray
http://localhost:5174/?project=seaBattle
http://localhost:5174/?project=spiderForest
http://localhost:5174/?project=kraken
http://localhost:5174/?project=krakenStorm
http://localhost:5174/?project=submarine
http://localhost:5174/?project=dragonSiege
http://localhost:5174/?project=impactLab
http://localhost:5174/?project=fairground
http://localhost:5174/?project=clothMarket
http://localhost:5174/?project=intro
http://localhost:5174/?project=officeMovie
http://localhost:5174/?project=spellHall
http://localhost:5174/?project=feast
http://localhost:5174/?project=carMirrors
http://localhost:5174/?project=heliTreeFall
http://localhost:5174/?project=timeLab
http://localhost:5174/?project=catacombs
http://localhost:5174/?project=foggyForest
http://localhost:5174/?project=temple
http://localhost:5174/?project=catapult
http://localhost:5174/?project=colossus
http://localhost:5174/?project=frigate
http://localhost:5174/?project=metalBars
http://localhost:5174/?project=castleAvenue
http://localhost:5174/?project=castleBridge
http://localhost:5174/?project=castleCourt
http://localhost:5174/?project=castleFountain
http://localhost:5174/?project=tavern
http://localhost:5174/?project=tavernInside
http://localhost:5174/?project=campIsland
http://localhost:5174/?project=campNight
http://localhost:5174/?project=harbour
http://localhost:5174/?project=highway
http://localhost:5174/?project=city
http://localhost:5174/?project=railway
http://localhost:5174/?project=city2
http://localhost:5174/?project=eastgate
http://localhost:5174/?project=climbGym
http://localhost:5174/?project=castle
http://localhost:5174/?project=greatForestTrunks
http://localhost:5174/?project=frigateGunDeck
http://localhost:5174/?project=frigateUpperDeck
http://localhost:5174/?project=frigateQuay
http://localhost:5174/?project=frigateShipyard
http://localhost:5174/?project=cityStation
http://localhost:5174/?project=cityTrain
http://localhost:5174/?project=cityAvenue
http://localhost:5174/?project=cityNight
http://localhost:5174/?project=railwayLine
http://localhost:5174/?project=hailstorm
http://localhost:5174/?project=skyValley
http://localhost:5174/?project=rainyYard
http://localhost:5174/?project=orchard
http://localhost:5174/?project=waterWorks
http://localhost:5174/?project=dunes
http://localhost:5174/?project=catacombAltar
http://localhost:5174/?project=cenote
http://localhost:5174/?project=diverBubbles
http://localhost:5174/?project=forestFloor
http://localhost:5174/?project=terrainWater
http://localhost:5174/?project=carrier
http://localhost:5174/?project=tankDuel
http://localhost:5174/?project=shakeLand
http://localhost:5174/?project=shakeSea
http://localhost:5174/?project=secureVehicle
http://localhost:5174/camp.html
http://localhost:5174/rig.html
http://localhost:5174/?project=smithyplace
http://localhost:5174/?project=heliBattle
http://localhost:5174/?project=airfield
http://localhost:5174/?project=region
http://localhost:5174/?project=tracesYard
http://localhost:5174/?project=cornField
http://localhost:5174/?project=breakWalls
http://localhost:5174/?project=breakThrough
http://localhost:5174/?project=dragonWash
http://localhost:5174/?project=campHome
http://localhost:5174/?project=lodBake
http://localhost:5174/?project=teaGarden
http://localhost:5174/?project=laundry
http://localhost:5174/?project=winterTea
http://localhost:5174/?project=grassFire
http://localhost:5174/?project=threeTrees
http://localhost:5174/?project=carHouse
http://localhost:5174/?project=neighbourhood
http://localhost:5174/?project=rainyHouse
http://localhost:5174/?project=tankRupture
http://localhost:5174/?project=hallwaySprinklers
http://localhost:5174/?project=gasCylinders
http://localhost:5174/?project=hallway
http://localhost:5174/?project=heliBattleCamp
http://localhost:5174/?project=suvTrack&walk=1
http://localhost:5174/?project=suvTrack&as=edit
http://localhost:5174/?project=motocross&walk=1
http://localhost:5174/?project=armourRange&walk=1
http://localhost:5174/?project=ricochet&walk=1
http://localhost:5174/?project=winterMorning&walk=1
http://localhost:5174/?project=winterPass&walk=1
http://localhost:5174/?project=crag&walk=1
http://localhost:5174/?project=arena&walk=1
http://localhost:5174/?project=battleFormations&as=movie
http://localhost:5174/?project=battleFormations&walk=1
http://localhost:5174/?project=faceGallery&walk=1
http://localhost:5174/?project=bodyParade&walk=1
http://localhost:5174/?project=wineInFace&walk=1
http://localhost:5174/?project=armoury&walk=1
http://localhost:5174/?project=dojo&walk=1
http://localhost:5174/?project=fightYard&walk=1
http://localhost:5174/?project=martialYard&walk=1
http://localhost:5174/?project=wallCourse&walk=1
http://localhost:5174/?project=squadRange&walk=1
http://localhost:5174/?project=actsYard&walk=1
http://localhost:5174/?project=furnishedHouse&walk=1
http://localhost:5174/?project=riverPatrol&walk=1
http://localhost:5174/?project=windowEntry&walk=1
http://localhost:5174/?project=surveilPost&walk=1
http://localhost:5174/human.html
http://localhost:5174/human.html?hair=beard
http://localhost:5174/human.html?quality=ultra&jaw=0.8&teeth=pirate
http://localhost:5174/human.html?quality=ultra&jaw=0.8&teeth=vampire
http://localhost:5174/human.html?tongueSet=snake&tongueMotion=flick
http://localhost:5174/human.html?tongueSet=dog&tongueMotion=pant
http://localhost:5174/human.html?tongueSet=chameleon&tongueMotion=shot
http://localhost:5174/?project=k9&walk=1
http://localhost:5174/?project=wildlife&walk=1
http://localhost:5174/?project=pasture&walk=1
http://localhost:5174/?project=beeMeadow&walk=1
http://localhost:5174/?project=oldWood&walk=1
http://localhost:5174/?project=aviary&walk=1
http://localhost:5174/?project=wolfValley&walk=1
http://localhost:5174/?project=petYard&walk=1
http://localhost:5174/?project=reef&walk=1
http://localhost:5174/?project=apeGlade&walk=1
http://localhost:5174/creatures.html
http://localhost:5174/creatures.html?show=fish&hunt=1
http://localhost:5174/?project=riverBank&walk=1
http://localhost:5174/?project=fantasy&walk=1
http://localhost:5174/?project=temple&walk=1
http://localhost:5174/?project=catapult&walk=1
http://localhost:5174/?project=dragonSiege&walk=1
http://localhost:5174/?project=impactLab&walk=1
http://localhost:5174/?project=fairground&walk=1
http://localhost:5174/?project=greatForest&walk=1
http://localhost:5174/?project=spiderForest&walk=1
http://localhost:5174/?project=colossus&walk=1
http://localhost:5174/?project=frigate&walk=1
http://localhost:5174/?scenario=intro
http://localhost:5174/?scenario=intro&beat=kraken
http://localhost:5174/?scenario=intro&beat=morning
http://localhost:5174/?scenario=officeMovie
http://localhost:5174/?scenario=spellHall
http://localhost:5174/?scenario=spellHall&beat=spell:telekinesisPerson
http://localhost:5174/?scenario=spellHall&beat=spell:weightless
http://localhost:5174/?project=submarine&walk=1
http://localhost:5174/?scenario=seaSpray&wind=12&cam=50,12,52&look=40,9,68
http://localhost:5174/?scenario=seaSpray&wind=20&cam=50,12,52&look=40,9,68
http://localhost:5174/?scenario=seaSpray&wind=1&cam=50,12,52&look=40,9,68
http://localhost:5174/?project=seaSpray&walk=1
http://localhost:5174/?scenario=portCity&deploy=harbour
http://localhost:5174/?scenario=city&walk=1&at=200,2.1,8.5,100,0
http://localhost:5174/?project=city&walk=1
http://localhost:5174/?scenario=city&walk=1&riot=60
http://localhost:5174/?scenario=campIsland&walk=1&dryGale=1&at=52,4.1,79.5,180
http://localhost:5174/?project=campNight&walk=1
http://localhost:5174/?project=glassGallery&walk=1
http://localhost:5174/?project=gravityLab&walk=1
http://localhost:5174/?project=timeLab&walk=1
http://localhost:5174/?project=heliTreeFall&walk=1
http://localhost:5174/?project=carMirrors&walk=1
http://localhost:5174/?project=clothMarket&walk=1
http://localhost:5174/?project=hailstorm&walk=1
http://localhost:5174/?project=orchard&walk=1
http://localhost:5174/?project=rainyYard&walk=1
http://localhost:5174/?scenario=rainyYard&walk=1&advance=900
http://localhost:5174/?project=skyValley&walk=1
http://localhost:5174/test/pages/clouds.html
http://localhost:5174/?project=dunes&walk=1
http://localhost:5174/?project=catacombAltar&walk=1
http://localhost:5174/?project=cenote&walk=1
http://localhost:5174/?project=waterWorks&walk=1
http://localhost:5174/?project=terrainWater&walk=1
http://localhost:5174/?project=forestFloor&walk=1
http://localhost:5174/?project=diverBubbles&walk=1
http://localhost:5174/?project=suvTrack&as=movie
http://localhost:5174/?mode=rig&tab=agent
http://localhost:5174/rig.html?tab=skills
http://localhost:5174/?mode=rig&tab=anim
http://localhost:5174/?mode=edit
http://localhost:5174/?mode=story
http://localhost:5174/?mode=terrain
```
