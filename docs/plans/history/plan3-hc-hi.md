# Plan 3, phases HC–HI (history)

*History: this is part of [Plan 3](../PLAN3.md), split by phase group; the index of all phases is in [the history](README.md).*
*Before: [Plan 3, phases GR–HB](plan3-gr-hb.md). After: [Plan 3, phases HG–HO](plan3-hg-ho.md).*

## Phase HE — Scenes from their files (`scenesSource`)

Branch `scenesSource` (WP-S0 of [code-to-files.md](code-to-files.md)): the scene files are what runs, the films'
code is generic script actions. [Features plan](features-plan.md): FEAT-205 in progress (P0). The API:
[editor-and-tools.md](../../engine/editor-and-tools.md) (the files are the source; the film script's actions and spots).

- **The files are the source**: src/editor/sceneKeys.js `sceneFiles()` / `pageScenes()` read
  public/examples/scenes/index.json and the scene folders (async, each file read once; a variant lifted on its base,
  `liftPlaces`); main.js boots `?scenario=`, the story's scenes, a movie, a page and a save from them; the editor's
  story scenes from the index; scripts/bench, headless, profile and trace from scripts/sceneFiles.mjs `sceneOf`; the
  intro, office and spell-hall stages import their scene files. The helpers (`cloneScene`, `zoneScene`, `placeOrigin`,
  `surroundingsOf`, `placeBoxes`, `SCENARIO_ALIASES`, `resolveKey`, `openKey`) moved to editor/sceneKeys.js, the
  weathers to src/files/rules/weathers.json; src/scenarios.js re-exported them until (e)(2) below deleted it.
- **`scenes.mjs check`** validates the files (the index, each project, scene, variant and zone, every object's type,
  the flags, stray folders, the library kinds) and reports the drift from the code as warnings; `drift` is the old
  check.
- **The films' hooks as actions** (cinema/filmScript.js): `pose`, `kill`, `strike`, `vessel` (placed aboard or beside,
  sailed, crew drilled, ordered), `damage`, `creature` (the kraken), `rig` (a control, a signal), the lightning effect,
  the `{ vessel, is }` condition, and spots (`aboard`, `near`, `car`, `between`; `set`, `add`, `or`) for points and
  shots; cinema/vesselActions.js holds the ship helpers (moved from intro/introMovie.js). 37 intro and 44 office hooks
  are data now (code hooks 70 → 47 and 98 → 54). Held to golden recordings made from the old code first
  (test/filmGolden.mjs: 14 beats, the log, cast, camera and ships every 5 s): all the same.
- **One film path**: cinema/films.js `filmOf(scene)` (intro, office raid, spell hall: script, director, end title) in
  main.js; cinema/filmStage.js `makeFilmStage` / `runFilm` under introStage.js and officeStage.js.
- **Measured** (Chrome, quality medium, the machine shared; load s wall to ready, GPU ms median, draw calls most;
  before from the branch point f23da5e4, interleaved where marked *):

  | scene | load s | GPU ms | draw calls |
  |---|---|---|---|
  | windowEntry | 23.6 → 17.5 | 19.5 → 19.6 | 450 → 448 |
  | dunes | 28.0 → 20.2 | 30.5 → 35.9 | 100 → 100 |
  | carrier | 33.6 → 39.6 | 31.2 → 31.6 | 1067 → 1067 |
  | fantasy * | 77.7 → 61.6 | 70.3 → 88.1 | 307 → 297 |
  | portCity | 108.9 → 33.2 | – → 36.8 | – → 205 |
  | smithyplace | 17.5 → 14.0 | – → 20.0 | – → 136 |
  | surveilPost | 33.7 → 17.8 | – → 22.8 | – → 358 |
  | intro * | 46.8 → 33.3 | 108.5 → 43.1 | 489 → 516 |
  | officeMovie * | 60.7 → 69.6 | 64.8 → 68.6 | 651 → 651 |
  | spellHall * | 43.5 → 21.2 | 40.4 → 53.9 | 169 → 169 |
  | rescueTeam * | 33.2 → 38.2 | 49.3 → 46.8 | 258 → 263 |
  | tankDuel * | 24.7 → 41.0 | 52.1 → 54.4 | 567 → 640 |
  | heliTreeFall * | 45.4 → 62.3 | 18.2 → 17.7 | 381 → 381 |
  | dunes, edit / objects / story / groups / rig | 32.3 / 9.8 / 9.0 / 279 / 28.4 → 19.6 / 5.6 / 6.0 / 7.2 / 36.8 | 34.1 → 33.4 (edit) | 102 → 102 |

  No page or shader errors after (one shader error in a before run of the intro, at the branch point). The loads swing
  ±20 s with the other agents' work; the films' GPU time follows where the film is when measured (the intro's two
  pairs: 104 → 271 and 108.5 → 43.1). The tank duel's draw calls follow its random time of day.
- **Tests**: sceneKeys (new, 6), filmGolden (new, 14), filmActions (new, 5), filmScript 10, sceneFiles 12, places 10,
  fantasy 9, destruction 8, officeMovie 8, projects 13; introMovie 6/7 and spellHall 5/7, failing the same at the
  branch point.
- **The place builders deleted** ((d), leaf scenes first; each compared before it went with
  scripts/scenesOut/cmpSceneFiles.mjs: the scene as data, and the world it builds (its objects, its voxels per
  material, the world's lists: vessels, doors, people, trees, …), the builder's against the file's; `REV=<commit>`
  takes the builders as they were there): first rescueTeam, heliTreeFall, surveilPost, smithyplace and heliBattle
  (src/scenes/rescueTeam.js, src/scenes/heliTreeFall.js, src/surveilScene.js, src/smithyPlace.js, src/heliBattle.js);
  then src/scenarios.js's table reads every scene from its file (`SCENE_KEYS`, editor/sceneKeys.js `diskScene`, node
  only; 1957 → 101 lines: what is left are the helpers and the crag's and the feast's camera data), and what it called
  went: src/campIsland.js, src/fantasyWorld.js, src/portCity.js, and the builders of the intro's, the office raid's
  and the spell hall's worlds (intro/introScene.js `introScene`, `wreckPlace`; office/officeScene.js `officeScene`,
  `officeBlockWindows`; spellHall/spellHallScene.js `spellHallScene`: what is left there are the places' names and
  the positions their films use). All 77 scenes the same as data; the worlds built (node, a place each):

  | scene (place) | objects | voxels (materials) | lists |
  |---|---|---|---|
  | rescueTeam | 8 | 458 638 (21) | trees 48, people 5, a dog, furniture 169 |
  | heliTreeFall | 3 | 61 762 (4) | a tree, a man, a helicopter |
  | surveilPost | 23 | 50 637 (10) | people 7, doors 6, cameras 5, lamps 6 |
  | smithyplace | 1 | 71 996 (10) | the smithy |
  | heliBattle (deck) | 28 | 113 707 (12) | vessels 19, vehicles 16, helicopters 4 |
  | carrier (deck / camp) | 24 / 50 | 113 707 (12) / 117 909 (21) | camp: people 6, doors 5, wires 7, lamps 5 |
  | fantasy (village) | 46 | 92 735 (21) | people 7, animals 36, doors 4, furniture 23 |
  | portCity (harbour) | 22 | 82 402 (12) | vessels 2 |
  | intro (frigate / wreck) | 13 / 7 | 135 515 (19) / 191 757 (5) | animals 5 / 6 |
  | officeMovie (motorway / office) | 69 / 79 | 70 761 (13) / 86 266 (12) | office: people 13, windows 37, cameras 6 |
  | spellHall | 25 | 97 551 (23) | people 6, a dog, furniture 4 |
  | feast | 2 | 21 768 (7) | heaters 31 |

  The page opened them from their files already (nothing it loads changed but comments, and the three film modules
  lost their builders). Loaded in Chrome after (quality medium, ready in s, the machine shared with the tests):
  surveilPost 12, smithyplace 7, rescueTeam 28, heliTreeFall 39, heliBattle 66, metalBars 11, intro 49, officeMovie 44,
  spellHall 90, portCity 31, campIsland 79, carrier 103; no page or shader errors. The Port city and the camp island
  say ready with `files: false` (their building files still loading), as before: readiness was not touched. The tests
  read the files: the landmarks some check the worlds by
  went to test/campIslandFrame.mjs and test/fantasyFrame.mjs (the numbers the builders placed them by), the Port
  city's gym spot and Eastgate's seed into their tests; the voyages' and the cruise's routes are the file's.
  introMovie 7/7 and spellHall 7/7 now (their films are in the table with the scene, as the page has them).
  Tests after, one file at a time, all passing: unbundled 2, campIsland 11, carGate 7, sand 7, gasCylinder 9,
  castleCourt 8, sceneryPolish 8, frigate 10, temple 6, climbGym 6, cityBuildings 10, portCity 7, carrierObject 8,
  sceneFiles 12, projects 13, sceneKeys 6, feast 7, overhang 5, street 4, treekinds 7, filmActions 5, filmScript 10,
  seaStatue 6, flight 9, voyages 11, riverPatrols 4, railway 8, fantasy 9, introMovie 7, officeMovie 8, spellHall 7,
  places 10, introShots 4, officeJump 8, periodRadio 5, destruction 8, surveil 8, smithy 9, nightLight 9, officeLook 7,
  heliBattle 11; heliTreeFall 2/3 (its rocket test, failing before).

**The user's check, (e) of FEAT-205 (2026-12-18)**: four of its points done, one at a time, each its own commit.
- **(e)(2) src/scenarios.js deleted**: its importers (128 test files, three scripts) read the scene files: the tests
  through test/scenes.js (SCENARIOS, SCENE_KEYS, openScenario, resolveScenario: each scene of its own read from its
  file, editor/sceneKeys.js `diskSceneKeys`/`diskSceneTable`, in the examples' index's order) or editor/sceneKeys.js
  (the helpers); scripts/scenes.mjs `export` writes the files as they read (no table in code: `drift` compares the
  files with what export would write). Its data: the lake house's weathers were src/files/rules/weathers.json already; the
  feast's camera spots its file's `view.shots`; the crag's natural rock test/fixtures/cragRocks.scene.json.
- **(e)(7) test/surveil seeded**: the guard at the monitors ran on the simulation's stream seeded from Math.random at
  load (failing about 2 in 5). Seeded (test/seed.js); over TEST_SEED 1-18 the contact is never the guard at the
  monitors; on 3 of 18 the yard's patrol (a torch among them) is seen past the building's east side at 41 m in the 4th
  second, a contact as it should be: the test checks who the contact is, and none with its own seed.
- **(e)(10) the scanned statue's solid cells**: src/models/data/gothicStatue.js is the `solid` of the statue's library
  object (public/library/objects/scans/gothic-statue/entry.json), read by models/buildingFile.js (`objectEntry`, an
  entry without its mesh; `loadObjectEntries` in the page with the buildings' files). Its build compared: equal.
- **(e)(4) the films, part**: their constants are their scene files': the office raid's places, the van's lane and
  marks, the guards' posts and arms (`officeMovie` of its file; OFFICE, GUARDS… derived in office/officeScript.js);
  the spell hall's marks and cast (`spellHall`, read by spellHall/spellRules.js HALL); the intro's places and the
  night's sea (`intro`), Wreck Point's strike and beach from its place's coast object (intro/introScript.js WRECK).
  The weathers that were constants too (RAIN_WEATHER, HALL_WEATHER, DOCK_WEATHER) were the files' already, unused.
  officeScene.js, spellHallScene.js, introScene.js, officeFilm.js and spellHallFilm.js deleted (the players' options
  are cinema/films.js's). 15 of the office raid's hooks that were only a condition or a point are data in its film
  (Conds: `{ after, wait }`, `{ arrived }`, `{ saw }` and a new `{ past: s }`, more than s into the beat; Spots: `car`,
  `near`, `between` with set/add/or). The spell hall plays on cinema/filmStage.js (a scene of one place; runFilm's
  `only`, `substep`, `build`). Compared, the films play the same: each run headless to its end and its log, its
  cast's places and captions hashed, before and after: office 72d7a278f94f (beats motorway 0, arrival 32.2, heliCall
  62.4, roof 79, upstairs 118.6, carPark 162.6, lab 208.4, end 284.4), spell hall bdd0fc2031bc (30 beats, end 394.6),
  intro 1b504382264b (dock 0, departure 78.4, night 112.6, pirates 146.8, kraken 193.2, wreck 261.4, morning 289,
  end 313.2), the same hashes. (A first try with `{ time: 9 }` for the code's `bt > 9` cued a line 0.2 s early: hence
  `past`.)

**The rest of (e), second run (2026-12-19)**:
- **(e)(4) the films all data, one director**: the intro's and the office raid's films name no hook. Their enters,
  steps, cues, conditions and shot points are generic actions, conditions and spots: cinema/vesselActions.js (a
  vessel's `berth: 'atOnce'`, `underWay`, `atSea`, `offStage`, `approach`, `place` at her anchorage, aboard another or
  at a point, `sail` from the anchorage, `helm`, `stop`, `clothOff`, `unforce`, `target: 'kraken'`; `creature` clear
  and submerge; `yard` (the shipyard's captain reset, speaking, up the brow) and the `yard` spot (`facing`, `local`);
  `farSide`; the `apart` condition, `wreckedHull`), cinema/worldActions.js (the office raid's: drive, car, adopt,
  stations, embark/disembark, heli, heliTeam, ropeEntry, floorboard, blocked, shatter, laser, strafe, power, charge,
  push, knock, smash, gas, flare, down, watch; and `clock` (a named time, its condition `{ clock, beat, at | over }`),
  `weatherRamp`, `black`, `drop`, `handOver`; spots agent, flare, ground, cast (`live`); the `cctv` shot), filmScript
  (`if`, a Spot where a put or walk goes or faces). One director, cinema/filmDirector.js (the three merged), set by each
  film's `director` (its places, its ships, its clock, the spell hall's `magic`, its seed); cinema/filmRuns.js plays
  them headless (makeIntroStage/runIntro, makeOfficeStage/runOffice, makeSpellStage/runSpellHall); the player
  (cinema/filmPlayer.js), the hold, the spell hall's film, rules, actions and reset in cinema/. src/intro, src/office
  and src/spellHall deleted; test/introFrame.mjs and test/officeFrame.mjs give the tests the films' places and marks
  from the files. Hashed before and after (each run headless to its end: its log, its cast's places, its captions):
  office 72d7a278f94f (end 284.4), spell hall bdd0fc2031bc (394.6), intro 1b504382264b (313.2): the same.
- **(e)(5) the railway's numbers in files**: public/examples/scenes/portCity/railway.json (the plan: TRACK, STATION,
  a station's plan along x, RAILWAY_LEN, RIVER, BRIDGE, RIDGE, CROSSING, the bed's profile; the line: its stations'
  names and ids, speeds, stop and signal offsets, its cars; the train: TRAIN) read by world/transport/rail/plan.js, line.js and
  trainData.js; public/examples/scenes/portCity/coast.json (the levels, the places' frames, the quay, the yard's
  blocks, the spur, the highway's section and interchange, the ramp to the city, the kinds of ground and their
  materials) read by models/portCoast.js. The simulation, the track geometry and the surface functions stay code.
  Compared before and after: the line, the train for 1-4 cars (colliders, seats, doors, bays) and the city, railway,
  city2, harbour and highway places as built (voxels per material, objects, walk bodies, seats, doors, the world's
  arrays): the same.
- **(e)(1) the groom presets**: public/library/grooms/species.groom.json (out of the examples; scenes.mjs's kinds
  without grooms/), read by sim/groomPresets.js.

**Left**: the flag checks in assistantScripts.js and sceneFile.js; the library's agents, groups and stories examples
still generated from code; the world's land as data (`LANDS`, tools/authoring/lands/dragonIsle.js: FEAT-205 (c), E); the sub's
and the frigate's layouts ((e)(3)); the Port city places' frames both in coast.json and in the scene's zones (the
city's height 29 there, 32 in coast.json); page scenes (camp.html, editor/camp/stage.js: G).

**The spell hall's acts as a generic action (2026-12-22, branch of agent filesLeft, f8a52ff7).** The last film that named
hooks: cinema/spellFilm.js SPELL_HOOKS (reset, prep, cast, then, handOver) are now SPELL_OPS behind one registered script
action `{ act: 'spell', op, spell?, then?, at?, yaw? }` (filmScript.js registerFilmActions; ACTIONS.spell for the film
pane); the hand-over is data (`[{ act: 'spell', op: 'handOver', at: [x, 24], yaw }]`); a film saved with the old hooks is
read as the actions (spellFilm unhook). No scene file and no generated film has a hook now (test/spellHall,
test/filmActions). Played through headless (test/spellHall's 42 s run: every node cast, the hand-over at the end) and
in the browser (spellHall ready in 174 s under SwiftShader). FEAT-205 (b) is done: the "other hooks" (enters, steps,
fights, ropes; the intro's docks, yard and kraken) listed as left in the item's status were already data in HE
(cinema/vesselActions.js, worldActions.js); src/intro, src/office and src/spellHall are gone. The hook mechanism stays
for a user's own film.

## Phase HD — A piece of one figure worn by another (`garmentTransfer`)

Branch `garmentTransfer`: a piece of a figure split in 📦 Objects (his hat, jacket, boots) is saved as an object tagged
as a garment, and another figure wears it: a hat rigid at his head's point, a jacket, trousers or boots fitted to his
body as cloth and skinned to his bones. [Features plan](features-plan.md): FEAT-204 (P0). The API:
[people-and-ai.md](../../engine/people/clothes-and-kit.md#garments-of-other-figures).

- **The pirate** (src/objects/kit/figures.js, `creatures/humans/pirate` in the library by scripts/codeObjects.mjs): a figure as
  a picture makes one (one standing shell, arms hanging out, no skeleton), 1.86 m, in pieces: Head, Hands, Hat (a
  tricorne), Jacket (a long coat with sleeves), Shirt collar, Belt, Trousers, Boots; with its two levels of detail.
- **Tagged** (objects/garmentTag.js, pure): `GARMENT_KINDS` (headwear, eyewear, top, shirt, vest, cloak, dress,
  trousers, skirt, footwear, handwear, belt, scarf: what each covers, rigid or cloth, its layer, slot, stand-off and
  ease); the kind proposed from the piece's name (`NAME_RULES`: a waistcoat is a vest before a coat is a top), else its
  place on the figure (`kindByPlace`: its box against his); `garmentTagFor`, `normalizeGarment` (kept on the entry by
  models/modelLibrary.js `normalizeEntry`), `findGarment` ("the pirate's hat": the name, kind, piece and its figure's
  name). objects/library.js `promotePiece(store, id, piece, { garment })`: the child tagged (`garment`, its kind), the
  source figure's box and arms kept on it (`garment.source`), its levels of detail made (`GARMENT_LEVELS`).
- **Fitted** (sim/garmentFit.js, pure, node): the source figure's bones guessed from his box (`sourceFrame`: height,
  arms' angle from the width), each vertex taken bone by bone from his pose to the soldier's bind pose (the
  rifle-holding one: `mapPoint` over `SOURCE_SEGMENTS`, the blend kept to the bones that meet), each connected part of
  the mesh kept to the bones it is mostly near (`allowedBones`: a sleeve to its arm, a coat's side not pulled onto the
  arm by it), then fitted to his skin (sim/clothDrape.js `bodyDistance`): pushed out where it sinks in, taken in to
  its ease where it stood off his old body, the hem left loose; smoothed; skin weights from the body
  (`weightsAt`; boots' soles wholly the feet's); its edges and bends for the cloth (`fitGarment` → a drape the
  cloth's `LiveCloth`, `applyClothCuts` take). `rigidFit`: a hat in the head point's frame, his head's place on it
  kept, lifted off a crown it would sink into. `splitFitted`: back into the object's parts (its materials).
- **Worn** (operator/garmentWear.js): `kit.gear.garments` [{ object, name }] (ai/agentKit.js `normalizeGarments`,
  `MAX_GARMENTS` 8, weight 0.6 kg each); operator/kitGear.js `wearKitGear` wears them after the worn objects: rigid
  ones at their point (`put`), cloth ones one SkinnedMesh per part on his skeleton with the fabric shader
  (operator/clothFigure.js `clothMaterial`: weave, his weather, the traces' stains of FEAT-197 by `K.traceMats`); the
  fits cached (24, by object, revision, level and what he wears under), shared between men like the kit's buffers.
  `garmentFrame` each frame: what they replace hidden (the soldier's carrier under a top, his helmet under a hat, his
  pattern-cut clothes of the same slot), his wet and snow carried onto them. By the LOD ladder: near the object's own
  file, far its coarsest level (`kitLadder`'s K.near / K.far). Limp (FEAT-203): skinned to his bones, they fall with
  him.
- **His own clothes cut where covered** (the user's review of the after-shot: his tan boot toes showed through the
  pirate's boots): not a stand-off. garmentWear.js `coverOf` measures the fitted garments' height range on his bind
  pose each wear; operator/shader.js `coverCut` discards there, on his skinned meshes only (`vSk`: a mesh hung on a
  bone, his pack, rifle and helmet, is in the bone's frame and is not cut): under footwear's top his own boots and
  feet, within trousers' range his legs' own cloth (not skin), within a top's range his uniform's cloth. Bind-pose
  height, so it holds walking, crouched and limp; the far rung's lite shader shares the uniforms; cleared when the
  garment comes off. Close-ups at the feet from the front, side and back and limp, the cut held off (before) and on.
- **On and off** (ai/agentKit.js `KIT_ITEMS`, `kitItemOf`, `setKitItem`): his glasses (the FEAT-198 library object,
  `gear.face` 'none'), his backpack (`kit.pack` 'none', the one he had kept in `gear.packWas`), his headset and his
  scarf (`gear.headset` / `gear.scarf` false). The headset's ear cups and the shemagh are baked in his sculpt, so off
  they are drawn bare: operator/rig.js `setBare` swaps his head and body meshes for the seaman's bare ones at his
  sculpt level (`BARE.load`: loadSailorAssets, sculpted once, shared), his far meshes too, his muscle bake and beard
  made for them; the boom mic goes with the headset. The Rig: Agent › Kit › 🕶 On him, a toggle each; the assistant:
  `kitItem { name, item, on }` ("take off his glasses", "drop the backpack"; without `on` toggled). The Rig's
  autosave no longer writes an agent's old kit back over the assistant's edit when two come in a row
  (rig/agentPanel.js: an edit taken by `reload` is not saved over by the select that follows).
- **The editor**: 📦 Objects › Pieces › **👕** saves a piece as a garment; the object's panel shows its kind and fit
  (changeable). The Rig: drop it on him (the chooser says 👕 Wear), or Agent › Kit › **👕 Garments of other
  figures** (add, ✕ off). The assistant: `promotePiece { garment: 'auto' | kind }`, `wearGarment { name, object,
  remove }` (groups agents and body): "give the soldier the pirate's hat".
- **Tests**: test/garmentTransfer.test.js (7: the tags, the source frame, the jacket's fit and its sleeves round his
  bent arms, the boots, the breeches down into the boots' tops, the hat, the pirate saved in pieces with its levels,
  the soldier wearing the four, the assistant).
- **Measured** (Chrome headless, the Rig at high, a machine shared with other agents' runs): the soldier before and
  after wearing the three: visible meshes 216 → 218, skinned 9 → 11, materials 58 → 61 (the jacket's and boots'
  fabric, one a part and level drawn, made by clothFigure.js's `clothMaterial`), shader programs 17 → 19, triangles 1.36 M → 1.13 M (his
  plate carrier and helmet hidden under them); the frame (CPU, median) 34 ms before, 9–24 ms after: the noise of the
  shared machine, as nothing runs per frame but `garmentFrame`'s few uniforms. Fitting: the jacket (2 054
  vertices) 0.15–0.32 s, the boots (1 064) 0.09 s, once a build and level, then shared (`GARMENT_STATS.shared`);
  in node the jacket 0.36 s. The src's material count unchanged. Saved and loaded again: the agent's kit
  (`fireSim.agents`) keeps the three, worn again after a reload. Screenshots: ropes-work/shots/hd-hd*-objects-pirate,
  -objects-jacket-garment, -soldier-before, -soldier-after, -soldier-after-upper, -soldier-after-back, -soldier-limp,
  -soldier-reloaded.
**Done next** (`garmentTransfer`, part 2): the fit is made on **his sculpted shape** (his flesh's muscle and fat
layers, `growOf`, and his proportions by his skeleton) and made again when it changes (`garmentFrame` → 'refit',
kitLadder dresses him again; not mid-stroke); the fit's **loose cloth is simulated close up** (operator/garmentWear.js
`stepGarments`: a LiveCloth per part at the close rung within the quality's cloth tier, `clothLod`, skinned past it).
Tested: test/garmentTransfer.test.js (the jacket's front over his belly 0.170 → 0.217 m on an obese body; the live
cloth shown at rung 0 and finite, hidden at rung 2). **Left**: his own clothes are cut by height bands (a
garment much lower on one side cuts by its whole range); the pack is his kit's sculpted pack, not a library object
(its drop, pick-up, the dive's stowage and the antenna hang on it; it is sculpted with his body's atlas and shader); the headset off takes his sculpted stubble with it
(the bare head is shaven; a looks beard stays); a figure from a picture is read as standing straight (a sitting or turned one
is not); a rigid garment other than headwear and eyewear (a breastplate) has no point of its own yet.

## Phase HC — The library's objects named and in folders (`libraryLayout`)

Branch `libraryLayout`. The 📦 Objects library was ~300 flat folders named `example-<thing>` beside
public/examples' copies of them; now it is in folders by kind, each object's id its path, and the move is a script that
is run again after each merge.

- **The layout** (public/library/layout.json, the one source): the folders and their names, two deep at most —
  vehicles (road, military, air, rail, two-wheel, siege), ships (ships, boats, parts), creatures (animals, birds, sea,
  insects, fantasy, humans), buildings (and parts: doors, gates, walls, the window, the fence), furniture, props
  (lights, signs, containers, village, city, range, pickups; a few loose), machines (harbour, energy, comms), nature
  (trees, plants, rocks; the webs loose), kit (weapons, shields, armour, garments, headgear, jewellery, tools), scans,
  imported (the user's own: the camel, the palm) — and every old id with its id now (294). Names are plain: the
  village's barrel is props/village/barrel, a tree nature/trees/oak, a scan scans/barrel.
- **The script** (scripts/libraryLayout.mjs; `--dry`, `--check`): an object at the top it does not know is placed by its
  entry's tags (`folderFor`) and added to the layout; the old folders moved (git mv; one whose new folder is there
  already lays its files over it); the old ids rewritten (a whole id only) in src, scripts, test, docs and public
  (rig files, groups, entries), the examples' indexes given their files' sizes again, each entry's id its path, the
  index's ids, src/objects/libraryAliases.js written; public/examples/objects removed. A second run does nothing.
  Run once here: 294 moved, 1062 ids in 363 files.
- **Old ids still work** (src/objects/libraryIds.js `resolveObjectId`): models/modelLibrary.js `getEntry`,
  render/fileModels.js `fileModel`, objects/modelStore.js `get`/`files`, editor/sceneFile.js `readSceneFile`
  (`renameObjectIds` over the file), rig/rigFiles.js `rigsOfObject`; a browser's 📦 store with objects under old ids
  has them moved to the new ids, as edited (objects/projectLibrary.js `migrateOldIds`, ModelStore `renameId`).
- **Code names objects by name**: what built an id from a prefix (the animals, dogs, monkeys, village props, trees,
  city buildings, containers, furniture, armour, helmets, tools; the rig and stage lookups) calls `libraryId(name)`.
  Ids with slashes in URLs and on disk: `objectPath`, scripts/devObjects.mjs `safeId`.
- **Opening objects**: File › Open (and 📦 Objects' picker, the same dialog) shows the objects as a tree — a heading
  per top folder, folding its sub-folders' headings, a chip per top folder (editor/openDialog.js).
- **public/examples/objects dropped** (577 files, 7.3 MB): each .object.json was the library entry copied whole,
  pointing at the library's own .glb, and only for the code-made objects; two lists to keep in step, and a conflict on
  every parallel merge. The Open dialog's Examples for objects are the library itself (editor/libraryFileMenu.js
  `libraryIndex`; one opened is its entry as a file, its files named by url, as before); scripts/scenes.mjs no longer
  writes them and its check says the folder is not an example.
- Checks: `node scripts/codeObjects.mjs --check` (288 match the code, 6 files), `node scripts/scenes.mjs check`
  (115 projects, 46 library examples). Tests: test/libraryLayout.test.js (the tree, the ids, the loaders by an old id,
  a browser's store moved, the script's rewrite and placing, nothing left to do); the tests that read
  public/examples/objects read the library.
- Browser (medium, 1280×720; before = 1ed16d99, after = 489b8b2b): draw calls / triangles the same — harbour 199 /
  1.51M, campIsland 848 / 2.11M, wineInFace 42 / 444k, the Rig 0 (its own view); windowEntry 363 → 371 is the rappel
  caught later (ropes down, windows open). Loads: windowEntry 12.8 → 22.9 s, harbour 14.1 → 30.6, campIsland
  36.9 → 32.7, wineInFace 26.5 → 19.1, the Rig 271 → 184 (a shared machine: noise both ways). Frame medians on vsync
  steps (33/50/67 ms) as loaded. No page or shader errors. Open: 11 top folders, 294 cards, Vehicles' chip → its 6
  sub-folders, the SUV opened as `vehicles/road/suv`; a browser with 292 old ids kept had them moved on load.

## Phase HH — A kind's numbers, layout and routines in its rig file (`rigTuning`)

FEAT-206, work package WP-R0 of [code-to-files.md](code-to-files.md) (engine gaps R1–R5). The engine pieces that let the
domains move a kind's constant tables, its layout and its routines out of the code into its rig file
(public/examples/rigs/*.rig.json); the domains then move theirs (WP-2 … WP-5). Proven on tea.js `TEA` and the gun rest
(R1) and the train's parts (R3). Nothing per kind in the engine.

**R2, discovery (done).** The rig files are no longer imported by src/rig/rigFiles.js: public/examples/rigs/index.json
(`{ kind: 'fireSim.rigIndex', version: 1, files: [name], items: { itemId: 'file#rig' } }`) lists them, in the editor's
order, and the Rig workbench's items (what was `ITEM_RIG_FILES` in code). `loadRigFiles()` reads them (node from the
disk, the page and its module workers by fetch, from the page's base: `servedBase` strips a worker's /src/… or
/assets/…), awaited at the module's end so every importer has them; a file that will not read is left out with a
warning. A new kind is a file and a line in the index, no code. A rig is named by data: `rigRef('file#rig' | 'file' |
{ file, rig, driver })`; a scene object names its own (`rig`, `driver` on the object), else its model's default
(`MODELS[type].rig`): `sceneObjectRig(obj, model)`, handed to the model's build as `ctx.rig` (models/voxelizer.js
placeObject). Drivers by name: `registerRigDriver(name, impl)`, `rigDriver(rig)`. Tests: test/rigIndex.test.js
(the index lists the folder and nothing is imported; a bad index refused; the worker's base; references, a scene
object's and a model's rig, drivers; the rig reaching a build), test/rigFiles.test.js.

**R1, tuning (done).** A rig's `tuning`: `{ key: { value, unit, min, max, step, note } }` (or `key: value`), a number
kept within its range, any JSON value (a word, a list, a table) read as it is. src/rig/rigTuning.js: `tuningOf(rig,
defaults)` (the defaults with the file's values over them), `tuned(ref, defaults)` (the same kept live: `retune`
sets the driver's table again in place), `setTuningValue`, `checkTuning`, `tuningRows`. `tuning`, `layout` and
`munitions` are in `RIG_EDIT_KEYS`. The Rig workbench has a **Tuning** section: the item's rig file's table (key,
value, unit, range, note), an edit clamped, live on the drivers at once (`onTuning` too), saved with 💾 Save the rig
file, ↺ the file's values again. Moved: sim/tea.js `TEA` → public/examples/rigs/tea.rig.json (and the cup's wall,
infrared taken, the fall and blast that break it, numbers that were inline); the gun rest's muzzle height, muzzle
offset, first-shot delay and range → gun-rest.rig.json (models/gunRest.js names its kind's rig, `rig:
'gun-rest#gunRest'`; a scene object's own rig overrides what it names; the built entity carries its `tune`).
Golden tests (test/rigTuning.test.js, seeded): the cup in a room, a frost and by a fire, and the losses, and the
range's first rounds (the strikes' stuff, outcome and point) the same to 1e-9 as with the numbers in code (recorded
at e258a3bc).

**R3, layout (done).** A rig's `layout` (src/rig/rigLayout.js; the format in
[editor-and-tools.md](../../engine/editor/rig-files.md#layout-where-things-are-on-it)): named `frames`
(nested), typed `points` (station, mount, hatch, ladder, door, portal, seat, spawn, ignite, heater, lookout, axle …:
any word, the entry's other fields carried as data, e.g. a heater's power, an axle's physics), `boxes` (walk boxes),
`spaces` (compartments, tanks, a floor plan's rooms), offset `tables` (a hull's half-breadths by station and
waterline, sampled bilinearly) and `parts`: parts placed by a table, `{ id, object, into, frame, at, rot, scale,
turn, mirror, flip, repeat, when, show }`, repeat by count and spacing, a list of offsets, from..to, or a grid (bays ×
storeys, a count "$storeys" from the context); conditions are 'flag', '!flag' or the film script's (`holdsCond`).
One mechanism for the buildings too (decided 2026-12-17: a building is its parts placed by this table; the
parametric house an editor generator that writes such a file): the building files' own table (`[{ id, at, rot,
scale, part }]`, models/buildingFile.js) reads as parts (`readParts`: object id, into part), and what the
builders return beyond their shapes (a mill's axle and its physics, a deck's lookouts, the smithy's spawn, a
temple's heaters, ignite points, a city building's seats, portals, spawn, furniture spots and floor plan) are typed
points and spaces. Each placed thing comes out with its matrix (three.js order), position, rotation, scale and which
copy it is (`i`, `mirror`, `flip`). The proof: the train (render/railTrain.js) is put together from
public/examples/rigs/train.rig.json's table (the body with its pieces shown by what the car is, a cab at either end,
turned at the back, the pantograph, the door leaves: two doorways, mirrored across the car, flipped for the other
leaf); golden: all 290 meshes, lights and leaves (shut and open) where the code put them (test/rigLayout.test.js).

**R3, the layout edited (done).** By hand: the Rig workbench's **Layout** section (its parts, points by type, frames,
boxes and spaces; repeat, mirror, flip and conditions; the context its conditions read), drawn over the model on the
stage while it is open (rig/layoutGizmos.js: frames as axes, points as icons, boxes and spaces as wire boxes, parts
as their placed copies), picked with a click and moved or turned with the Rig's gizmo, Delete removes; one undo step
a change, live, saved into the rig file. By the assistant: a **layout** group of two tools, `getRigLayout` and
`editRigLayout` (addPart, movePart, removePart, setRepeat, placeAlong, addPoint, movePoint, removePoint, setItem),
on a rig or a building's library object, with words for places (a room's name, bow, port, south …): "put a window
every 2 m along the south wall on both storeys" is one `placeAlong`, "a seat at the bow" an `addPoint` near the bow,
"an ignite point in the kitchen" one near the kitchen (629 tokens for the group). A layout's optional `bounds` gives
its sides (the train's: its body's). Tests: test/rigLayoutEdit.test.js (the operations; the words; each tool on the
train and on a building; the workbench round trip: shown, a part added and moved, repeat, a point, undone, redone,
saved, read again by a new workbench; the gizmos: drawn, picked, a drag written back in its frame, deleted).

## Phase HI — The buildings from their files, part by part (`filesBuildings`)

FEAT-200, package V of [code-to-files.md](code-to-files.md) ("T, V", decided 2026-12-17). A building is parts, each its
own sim material at its real thickness, voxelized per part (models/meshVoxels.js, models/buildingFile.js); its
repeated pieces (a window's pane and frame members, a curtain, a door leaf, a timber) stored once and placed by its rig
layout (FEAT-206 R3, src/rig/rigLayout.js: frames, parts with repeat and mirror, points, spaces); its named points
(ignite, doors, later seats, portals, spawn, heaters, lookouts, the mill's axle) and its floor plan (`room` spaces) in
that layout, no field of their own. Order: (1) the house generator, the scenes' houses as files, the tests; (2) mill,
smithy, temple; (3) deck, church, village house; then the docks and shipyard (the ships agent's: the village kit's
per-piece tints and the timber's char binding kept; the launch, the sheers, the spar and the cart as files; moorings,
bollards and the brow's foot as layout points); (4) office block, furnished house, city buildings (their repeated
windows and floors stored once).

**1. The house generator (done).** models/house.js builds nothing: a house is a file
(public/library/objects/buildings/houses/<name>/) written by models/houseGenerator.js from the 18 parameters it had
(option c). The parts: Slab (15 cm concrete), Walls (the wall's material and thickness, laid as the fewest boxes round
their windows and doors: buildingDesign.js `wall`/`plate`), Gable walls, Floor boards (2.2 cm) on Floor joists (pine
5 × 15 cm a 40 cm, trimmed at the stairwell), Stairs, Ceiling joists and Attic boards, Rafters (pine 5 × 15 cm a
60 cm: one layout entry, repeated along the roof and mirrored to the other slope), Roof boards (2.2 cm), Roof covering
(tiles 2.4 cm, shingles 1.2 cm, steel 0.6 mm; `cover`), Fascia and soffits, Gutter (a U of the gutter's wall),
Chimney; Window glass (buildings/parts/pane, 6 mm), Window frames (buildings/parts/frame-wood | frame-upvc |
frame-aluminium: 6 cm members, the profile's solid share deep), Curtains (buildings/parts/curtain, 3 mm, on a rail
15 cm off the wall), Front door / Back door (buildings/parts/door-leaf, tagged `door:<name>`: a door of the world);
its windows one layout entry per wall and piece (repeat along the wall at its windows and up the storeys that have
that row, in the wall's frame); its furniture a code model laid in by the layout (`{ model: 'livingRoom' | 'bedroom'
| 'bed', room }`, models/furniture.js, until furniture files exist); its fire's start the layout point `fire`
(`ignite`: the sofa's seat); its rooms `room` spaces; its doors `door` points. The shared maker
(models/buildingDesign.js: Building, box, hexa, prism, gable, plate, wall; bakeBuilding) is scripts/makeBuildingFiles.mjs's,
which writes the scenes' houses (`SCENE_HOUSES`: house, timber-house, garden-house, range-house, cottage) and the
pieces. The editor's House panel ("House (writes its file)") shows the parameters read from the file's entry
(`generator: { model: 'house', params }`); a change writes the file of the new ones (`generateHouse`: its id the hash
of the parameters, buildings/houses/house-<hash>; /__dev/objects) and the scene names it. The assistant's
`buildHouse` (the generate group: 1520 → 1801 tokens, ceiling 2400; picked by "build/make/design … house") writes one:
"build a two-storey brick house with 3 windows a side" → `buildHouse { storeys: 2, wallMaterial: 'brick',
windowsPerSide: 3 }` → `placeObject { type: 'house', params: { file } }`. The page reads every buildings/houses/* file
of the library's index before a scene is built (loadBuildingFiles); node reads one when first asked, and
`houseFileFor(params)` keeps a generated one in memory (the tests' houses).

The engine, on the way: meshVoxels takes a face on a voxel's middle for the near face only (a 20 cm wall on a 10 cm
grid is 2 voxels, was 3 where its faces fell on voxel middles); each part's shares scaled to its mesh's volume (a
sloped sheet was counted in every voxel it crossed); a shared voxel's density the layers' weight over its own
material's (boards under tiles weigh as boards); a ray on a quad's shared diagonal moved off it. buildingFile: the
layout read through rigLayout's layoutParts (degrees, frames, repeat, mirror; the old array read as parts), a
mirrored copy's triangles turned, a piece placed by its middle (the bake stands a piece on its base: the tiled shed's
timbers stood half their own height too high: its studs 1.15 m, its plates 2.5 cm, its rafters 5 cm along
their depth; now where the table says), `door:<name>` tags, the furniture models, `buildingIgnite`. modelLibrary keeps an R3 layout and
the `generator` in an entry. bakeBuilding refuses a building whose box is not centred across and standing at 0 (its
layout would be off after the bake).

Results (group 1, the houses). Masses from the parts' mesh volumes (the default house, 7 × 5 m, two storeys, brick
0.25 m, tiles): brick 11.3 m³ (+1.75 the gables) ≈ 21.2 t, concrete slab 4.5 m³ ≈ 6.9 t (before: brick 22.9 t,
concrete 7.2 t), tiles 1.08 m³ ≈ 2.5 t (before 1.3 t: the old shell was a voxel layer, real clay tiles of a 60 m²
roof are 2–3 t), floors and roof boards wood 0.66 t + pine joists and rafters 0.55 t (before 1.06 t together);
34.5 t whole (a real two-storey brick house of this size: 30–50 t). The scenes' houses: timber-house 21.2 t,
garden-house 48.8 t, range-house 42.5 t, cottage 25.1 t. Fire (scratchpad burn: 14 × 9 × 12 m, the file's fire point,
seeded, 180 s, voxels alight at 30/60/120/180 s): the default house at h 0.1 167/178/299/284 before, 198/351/242/224
after; the range house 110/93/83/78 → 143/126/113/110; the timber house (h 0.15) 120/215/157/169 → 144/226/217/328 (its
walls real planks, it burns faster). On the way the default house's fire had died (119/90/71/63): not the thin parts
(a voxel's share sets its fuel, its burning per exposed face is a full voxel's, sim/simulation.js; nothing gates its
ignition on its share) but the curtains: the back wall's frame is turned 180°, its curtain hung on the window's
other side, off the sofa (the code's hung over it, the sofa's flames ran up it to the ceiling and across the room to
the armchair and the bookshelf), and 15 cm clear of the wall none was held: they fell at the first step. Now drawn to
the lower x or z whatever the wall's frame (as the code's) and `anchored` on their rail. Also the fire point at the
code's height (the seat + 5 cm: 0.35 m over the slab, was 0.4), and the joists and rafters dried timber
(buildingFile's tag `moisture:0.12`: the timber piece's pine is a living tree's, 0.45). Cost per step: the same as the
code's house, measured back to back (alternating, 30 s of fire: 129/122/103 before, 130/154/99 after, the machine
shared; without a fire 16 → 14 ms); over 180 s it follows the fire's size (88 → 147 ms with the fire twice as big at
60 s). The 120 ms of the first measure was the dying fire's run while other agents ran, not the parts: the house has
fewer voxels than the code's (45.7k against 46.8k), as many awake blocks (6161 against 5911 at 60 s) and as much
churn (2333 against 1720 geometry changes in 40 s).
vehicleForcesGolden rewritten: brick house rammed 80 → 56, built 222 → 125 voxels, its crack 11.8 → 2.0 m; concrete
house built 508 → 426 (its walls of real thickness on the 1 m grid, the slab under them not a voxel row, the roof not a
2.2 t shell); over the car and through the wall: built 94 → 95. The tank through the light brick house rode 3.9 m high
on its window frames, curtains and sofa heaped at the back wall: now what gives under it is crushed
(sim/tankCrush.js `crushable`: cloth, foam, paper, glass whatever their size, wood and plastic and rubble of anything
(a roof's 4 cm tiles heaped as 1 m voxels) by breaksInBending at their share's thickness; not rammed at its bow; cleared in its footprint up to its hull's height each crush tick) and never ridden on
(tankDynamics ground's `firm`, heap, its hull's collision: `hullGives`, also rubble low enough for its tracks); on
rigid ground its belly is not high-centred (sim/groundContact.js: on a 1 m grid the 15 cm slab is a 1 m step, and on
its edge it stalled in the house). It rides 1.3 m high (2.8 before HI): the test's bound back to 0.97 + 2 CLIMB + 0.3,
far under the roof stair (8.75). On the armour range the driving tank now breaks its way through the range house's
walls (~3 s at a crawl) where it rode over them 3.6 m high: its lap test runs 44 s (was 40) to the sapling. With the lap
3 s later the driving tank crossed the firing lane behind the bunker (x 110, z 40) as an HE round burst on it: a track
thrown (sim/vehicleParts.js), it slewed to a stop for good on the meadow (armourRange "as a driver sees it": 11.4 s
still). The range's own sector fire (sim/launchers.js) now holds a check fire (`rangeClear`): no shot while another
vehicle is within 6 m of the line of fire out past the target, or 20 m of the point of aim, now or in 2 s (lineClear
looked along the line only). Sizes: house.js 11.0 KB of code → houseGenerator.js 21.9 KB + buildingDesign.js
9.7 KB (shared with every building to come); each house file 77–84 KB (object.glb 31 KB, levels 16 + 5 KB), each
piece 7.7–8.2 KB. Screenshots: ropes-work/shots/hi-hiBefore-carHouse(-burn).png, hi-hiAfter2-carHouse(-burn).png.

On the way (the village's, found by the rig agent): the baked cottage had lost its thatch, ridge roll and bark (the
village house's ridge sag undefined made their points NaN: models/villageHouse.js housePlan now 0.04 by default) and
the stone house its tiles and roof timbers (its recipe's roof 'tile', not 'tiles'); their entries' pieces then named
regions shifted by the lost ones (the cottage's thatch on its table). Both baked again; objects/fileCheck.js now
reports a piece whose region bears another piece's name (codeObjects --check).

**2. Mill, smithy, temple (done).** Their files are their source (scripts/makeBuildingFiles.mjs); models/mill.js,
smithy.js and temple.js build nothing of the building, and their code-baked recipes are gone (objects/bakedModels.js).
- **The mill** (buildings/mill): rubble walls (45 cm) to 1.8 m, timbering above (its tag `density:0.5`), a footing
  down into the bank (`fill`: only where the bank is lower), a roof of 3 cm boards under 2 cm shingles (`cover`), a
  loft floor, the hurst (`density:0.4`), the stones, the hopper, the sacks. Its wheel is on its pivot as the world
  draws it (render/waterworks.js), not voxels (tag `drawn`). The axle (`hidden`) and the race wall are pieces
  (buildings/parts/axle, buildings/parts/rubble), placed for the scene's ctx (`high`: the axle at 0.6 m, else
  0.4; `race`). Its points: the wheel at 0.4 and at 0.6 (type `axle`, with the wheel's radius, width, paddles and
  cd, which models/mill.js reads), `ignite` on the sacks, and `origin`. The mill is made about its floor's middle
  (its footing below it), and buildingFile gives its prims and points back in that frame. The axleHeight parameter
  is now 0.4 or 0.6: the size parameters are gone, since no scene set them.
- **The smithy** (buildings/smithy): its boxes on the 4 cm cells as before (a cell's faces at the half cell). Its
  point is `spawn`; the fire pot's charcoal (how full, how hot) and the smith's stations stay the scene's.
- **The temple**: two files, one per voxel size its walls are made for, since its walls (3 h and 6 h, at least
  0.6 and 1.2 m) close the air grid. buildings/temple is the fantasy isle's (14 × 9 × 6 m, h 0.4);
  buildings/temple-hall is the tests' (10 × 6 × 4 m, door 3 m, a niche a side, h 0.2). The model takes the file
  whose sizes the scene asks for (models/temple.js TEMPLE_FILES, templeFileFor). The doors are tagged
  `door:great door` and `door:back door`, and which stand open is the scene's (ctx `open`). The braziers stand at
  its `heater` points (templeObject reads them). Its scenes place it with faces on voxel middles: its solids and
  openings are a tenth of a voxel bigger each way, so a 1.2 m wall is six voxels as before, not five. Without that
  the draught test fell to 16 of 24 candles out. The altar cloth (2 cm) is a `cover`.
- New in buildingFile: `ctx` (layout `when`, a cache per ctx), the `origin` point, the tags `fill`, `hidden`,
  `drawn` and `density:<share>`, and buildingPoints(id, type, ctx). New in buildingDesign: `cylinder`, `hollow` (a
  box round box holes) and standBuilding.
- **Voxels, old builder against file.**
  - Mill (h 0.2): the same, with the shingles one 2 cm layer instead of two h-thick ones (550 vs 1000). Its wheel's
    point is the same.
  - Smithy (h 0.04): every material's count the same (66 964).
  - Temple hall (h 0.2): 62 666 vs 62 658.
  - Fantasy temple (h 0.4): 22 312 vs 22 400, with the door leaf 2 voxels (its max(2 h, 0.2)) rather than 3.
- **Burns** (seed 7, burning voxels at 10/30/60/120 s): the mill's sacks 135/108/94/59 (old) vs 136/115/102/70
  (file), and only the sacks burn in both. The smithy's forge coal 130/126/124 both (to 60 s).
- **Tests**, each file alone, all pass: waterfall 6, smithy 9, smithSound 5, webs 4, fantasy 9, bakedObjects 9,
  buildingFiles 4, objectFiles 6, fileModels 11. temple passes 5 of 6. Its grenade test ("the side wall: through
  after two grenades") fails at e82aaec8 too, before these files, and with the old builder, so it is not the files.
  Its hall is now the tests' file (niches 1, not 0).

**3. Deck, church, the village house (done).** Their files are their source (scripts/makeBuildingFiles.mjs);
models/deck.js and church.js build nothing of the building, and their code-baked recipes are gone.
- **The deck** (buildings/deck): made for the squad range's voxels of 0.2 m (its faces between voxels' middles as the
  code snapped them): a 30 cm concrete slab 3 m up on pillars, the solid flight of stairs, 12 mm glass rails (each
  pane in the middle of the line of voxels the code's voxel-thick box filled). Its points: six `lookout` (the world's
  lookouts) and `stairs` (stairsFoot, stairsHead); `origin`. Its size parameters are gone (no scene set them).
- **The church** (buildings/church): made for the dragon isle's voxels of 0.4 m, its ragged tops the code's random
  draws as the island's third object made them. Its walls are made with their openings (hollow, the code's carves as
  holes; the apse a face at a time round its windows; the rose a square round its circle), a tenth of a voxel bigger
  as the temple's. Stained glass 2 cm panes in the outer voxel of each window, 4 cm of slates (`cover`) on the roofs'
  slopes and the apse's half pyramid, the timbers and poles their real sections (were voxel-thick cylinders of 60 %),
  the scaffold decks 5 cm planks, the partition 4 cm boards, the torches real (on a line of voxels' middles, 0.8 m
  out from the middle, was 0.95: a torch's few centimetres made no voxel off it). Its points: `drawing` (render/
  church.js's whole spec, in its maker's frame: windows, beams, boards, where its parts' voxels are), `portal` (the
  crypt's stairs; the scene's `crypt` names the zone), two `heater` (the torches), `origin`. The crypt's stairwell is
  always in the file (only the island places a church). Its seed and wall height parameters are gone.
- New in buildingFile: the tag `carve` (air: what the world has there is cleared before the building is laid, never
  its own parts: the church's rooms and stairwell cut into the hill, as the code's carves did). New in buildingDesign:
  `mesh` (any closed geometry, its triangles turned outward).
- **Voxels, old builder against file.**
  - Deck (h 0.2, the scene's place): every material the same (concrete 4238, glass 875); its slab's lower half voxel
    is 30 cm real now, not 40 (concrete mass 3664 vs 4238 voxel-units), the glass the same (53 vs 52).
  - Church (the island zone, its own voxels): ashlar 9864 vs 9803, glass 581 vs 556 (mass 28 vs 556: panes), tiles
    870 vs 1026 (mass 129 vs 1026: 16 t of slates, was 131 t), hidden wood 1405 vs 1833 (mass 362 vs 968). The extra
    ashlar is meshVoxels's thin-part rule at slanted edges (the apse's window jambs, the diagonal buttresses, the rose):
    a jamb's short run along a ray takes the voxel its middle is in. Its drawing's spec the same (14 windows, 322
    beams, rounded to 0.1 mm).
- **Burns** (seed 7, h 0.4): neither spreads: lit at the partition 9/9/9/9 both; at the tower's scaffold 8 (old) vs 4
  (file), the poles' real 13 cm in 40 cm voxels.
- **Sizes**: the church 2.9 → 1.5 MB (its entry 52 → 269 KB with its drawing), the deck 834 → 116 KB.
- **Tests**, each file alone, all pass: deck 2 (its sizes now the file's), church 3, inspectThings 8, lookout 2,
  bakedObjects 9, buildingFiles 4, objectFiles 6, fileModels 11, places 10, fantasy 9, frigateBattle 6.
- **The village house** (buildings/village/square-tiles, square-thatch, square-shingles, square-timber, harbour-office,
  range-farmhouse, spell-hall-house; buildings/stone-house and buildings/cottage, their code-baked recipes gone): one
  file per house a scene places (models/villageHouse.js VILLAGE_HOUSES: the seven parameter sets the scenes gave the old
  builder, and the library's two), made by models/villageHouseDesign.js from the plan (`housePlan`) and the drawing
  (render/villageHouse.js buildHouse, still the generator). The scenes name the file (`params.file`); its parameters
  are gone from the model.
  - The drawing in the file: its parts grouped into the file's parts by name and palette key ("Wall (stone)", "Post
    (oak)": 255 regions is a mesh's most, a house has some 500 parts), each part's triangles in order; its tint, name,
    detail, follow and bind in the `drawing` point's `pieces` (the decals' marks with them). The clay tiles,
    shingles, ridge tiles and ridge boards stored once (buildings/parts/village/pantile, board, ridge-tile) and placed by
    the layout's parts, one entry each ({ object, inst, at, rot, scale, tint }; placed by its middle).
  - Its voxels from the same parts: each palette key a sim material (models/villageHouseDesign.js LOOK_MATERIAL: stone,
    ashlar, plaster, oak, board → wood, tile → tiles, shingle → shingles, thatch and straw → twigs, iron → steel …); the
    walls, timbers, infill, gables, panes, frames, sills, the chimney and the furniture voxelized as drawn (tag
    `hidden`); the shutters, flower boxes, gutters, pots, thatch's coat, fine detail and what follows another part
    drawn only (`drawn`). The flags (10 cm, anchored), floor boards (5 and 3 cm), roof boards (4 cm) and the covering
    (tiles 3 cm, shingles 1.5 cm, thatch 36 cm: `cover`) and the door (4.5 cm, `door:front door`) are voxels only.
  - render/villageDrawing.js rebuilds a house's parts from its file (models/buildingFile.js buildingDrawing,
    render/villageKit.js partsFromDrawing: normals creased at 36°) and ties them to its voxels as before (charring,
    burning away, falling). The drawing's plan is now the voxels' (params.seed): the old drawing's seed was
    params.seed × 7 + owner × 13 for the plan too, so its door and chimney could stand elsewhere than the voxels'; its
    tints are seed × 7's.
  - Drawing, file against buildHouse: every house the same part count (240–2111), the same instances by shape, positions
    exact, tints within 5e-5, instance matrices within 5e-5 (about the piece's middle), the same marks.
  - Voxels (h 0.25, old builder against file; the material counts): the square's tiled house stone 1855 vs 1623,
    ashlar 0 vs 132, oak 415 vs 774, plaster 325 vs 547, wood 1617 vs 815 (the floors and roof boards real, not
    voxel-thick shells), tiles 613 vs 575, glass 94 vs 36 (a 1 cm pane, not a voxel-thick one through the wall), straw
    21 vs 10; 4940 vs 4512 in all. The others alike (thatched 4331 vs 4081, twigs 1173 vs 1419; stone-house 7347 vs 6484;
    cottage 4323 vs 4084).
  - Burn (h 0.25, seed 7, the straw bed lit; voxels alight at 10/30/60/120 s): 9/12/21/28 old, 9/14/15/23 file (the
    bed and then the bed's and the floor's wood).
  - Sizes: stone-house 6.4 → 2.0 MB, cottage 0.97 → 1.12 MB (its thatch's panels and its voxel parts), the scenes'
    houses 0.95–1.7 MB each (their entries 200–420 KB with the instances and the drawing table), the three pieces 52 KB.
  - Tests, each file alone, all pass: village 7 (its houses the files), pbrLook 8, bakedObjects 9, buildingFiles 4,
    objectFiles 6, fileModels 11, fantasy 9, villageTavern 2, shipyard 10, worldSurface 16.

**4. The docks (done).** The quay's points and the pieces the yard draws are files (scripts/makeBuildingFiles.mjs,
models/docksDesign.js); the brow, a stage, the hull on the stocks and the hawsers stay parametric (render/docks.js
buildDockPiece: their sizes the yard's).
- **The storage loop generalised** (models/villageHouseDesign.js `storeParts`): a Parts list (render/villageKit.js)
  stored part by part, grouped by name, palette key, voxels or not and `when`; the voxel rule the house's (a part is
  voxels of its key's sim material, `hidden`, unless it is fine detail, follows another or is named drawn-only:
  `drawn`). `partsDesign` makes a piece's file of it (its `origin` and `drawing` points). The village houses' layouts
  come out the same (all nine compared).
- **The pieces** (models/docks.js DOCK_PIECE_FILES; render/shipyardDrawing.js piece: `new VillageDrawing(pr, null,
  { parts: partsFromDrawing(buildingDrawing(id, ctx)) })`): buildings/docks/spar (len 14: its bark voxels, its hoops and
  sling drawn), buildings/docks/cart (its body wood voxels; its load, planks, pitch kettle and oakum `when: planks`, the
  canvas `when: canvas`: buildingDrawing draws a piece only when the ctx holds its `when`, the others' `follow`
  renumbered), buildings/docks/sheers (h 13: the legs bark voxels, the tackle drawn). The library's
  ships/boats/dock-launch and the 9 m sheer legs stayed baked recipes of buildDockPiece: their output was
  unchanged, so `codeObjects --check` found them matching (since GW: the launch a file the yard draws, the 9 m sheer
  legs removed as a duplicate of buildings/docks/sheers, their old id an alias of it).
- **The quay** (buildings/docks/quay, models/docks.js DOCKS_FILE): its eight bollards (stone, its mesh) and R3 points:
  `bollard` ×8, `mooring` ×4 (a hawser's shore end on its bollard, 0.45 m up, and `ship`: the point of her frame it is
  made fast to; were render/shipyardDrawing.js MOORINGS), `brow` (the brow's foot), in the frames `quay` (its top at the
  west end of its face, "$level") and `berth` ("$shipX" along it). docksLayout reads them (`docksPoints`) for the
  scene's level and berth: `bollards`, `moorings` (new), `brow.foot` and the yard's node B0.
- **Compared** (scratchpad hi5/cmpLayout.mjs, cmpPieces.mjs): docksLayout the same JSON as before for the defaults,
  level 2 / shipX 30 and level 0.7 / shipX 15.3. The pieces' drawings against buildDockPiece: spar 3 parts 536
  triangles, sheers 3 / 336, the loaded cart 6 / 1168, the empty cart 2 / 856; the same parts, names, follows and
  boxes, positions within 2.4e-7 m, tints within 5e-5, the same draw calls (3, 3, 5, 2).
- **Voxels and burns**: the docks model's voxels the same (h 0.25: 21 648, every material's count the same: pine 587,
  wood 1168, oak 1829, brick 80, steel 16, stone 48). Lit at the plank stack (seed 7): 22/22/22/22 burning at
  10/30/60/120 s, old and new. The pieces as buildings (h 0.1): the spar 2722 bark voxels (2.7 m³: a 14 m pole of
  30–20 cm), the sheers 1071 bark, the cart 318 wood; the cart lit on its bed: 32 alight at 10 to 120 s.
- **Sizes**: quay 38 KB (entry 7.8 KB), spar 51 KB, sheers 44 KB, cart 123 KB (its .glb 57 KB with its load).
- **Tests**, each file alone, all pass: docksFiles 3 (new: the quay's points for two levels and berths, the pieces
  against buildDockPiece with the cart's load by ctx, their voxels' materials), shipyard 10, buildingFiles 4,
  objectFiles 6, fileModels 11, village 7.

**5. Group 5 (done).** The furnished house and the office block are files; the city buildings are files from a generator (below).
- **The furnished house** (buildings/furnished-house, models/furnishedHouseDesign.js; models/furnishedHouse.js builds
  nothing of the house): its parts at their real thickness where the code's were voxel layers at a share: a 10 cm
  concrete slab, 30 cm brick walls round their windows and the front door (`hollow`: no carves; their outer faces
  1 mm out, so that where they fall on voxels' middles, as on the rescue scene's 25 cm grid, a wall is two voxels as
  the code's was: one voxel thick, its inner plaster was drawn on its outside too), the first floor 3 cm
  boards on pine joists 5 × 15 cm a 40 cm (dried, `moisture:0.12`) with a 1.2 cm plaster ceiling under them (was a
  finish on the boards' voxels), the stairwell through it, a 20 cm concrete roof, 15 cm plaster partitions round their
  doors and the kitchen's arch, sixteen stairs, a 4 cm rail, 6 mm panes in the walls' middles on 5 cm stone sills, the
  kitchen's units (their shares the code's: `density:0.3`, 0.15, 0.1), 1 cm rugs; its finishes parts tagged
  `finish:plaster | timberPlanks | floorTiles`, 10 cm into what they finish as the code's (on the scenes' 10 cm grid
  that face's voxels, never the room's air; a sheet a few cm deep fell into the room's air on the walls' lower side,
  where the near-face rule gives the wall's last voxel to the other side).
- buildingFile: a finish part finishes only its own material's voxels (the code's `fin(…, 'plaster', 'brick')`: a
  pane in the wall is not plastered).
- **Its furniture as model parts**: its layout's parts `{ model: 'piece', kind, at, yaw (°), o, when: 'furnished' }`
  (50 entries; models/buildingFile.js `buildingFurniture(id, ctx)`: each a models/furniturePieces.js piece placed as a
  body with what stands on it), its options from the ctx: "$books", "$lamps", "$seed", "$seed+1" (the shelves'
  seeds). The model passes { furnished, books, lamps, seed }; 169 bodies, 10 seats, 1 bed as before. Its fire's start
  the `ignite` point (the sofa's seat, foam and fabric, 8 kW); its rooms `room` spaces (living, kitchen, hall,
  bedroom, study); the front door a `door` point.
- buildingFile: a finish tag's name read in the library's case (`finish:timberplanks` → timberPlanks: a part's tags
  are lower case, render/worldSurface.js looks the layer up by its name).
- **Voxels** (h 0.1, old code against file; count, then the voxels' summed share): concrete 25 279 vs 24 728, brick
  53 034 vs 61 893 (53 275: the outer row of the walls whose faces fall on middles, the part's shares scaled to its
  volume, 0.86 a voxel), stone 845 vs 494 (243: the sills' real 0.24 m³), glass 4056 (243) vs 1872 (112: 13 panes
  of 1.44 m² × 6 mm), plaster 8640 vs 13 577 (7098, with the ceiling board), wood 22 760 (12 258) vs 13 386 (8768) and
  pine 3196 (1982: the joists), steel 1323 (154) vs 1080 (123), fabric 700 (70) vs 624 (62); finishes plaster 30 144 vs
  23 219 (the first floor's ceiling now plaster itself), timberPlanks 4050 vs 3996, floorTiles 3075 vs 2960.
  h 0.25 (the rescue scene): 12 516 vs 13 397 voxels (brick 5658 vs 5766, its walls two voxels as before).
- **Burn** (h 0.1, seed 7, the sofa lit; alight at 10/30/60/120/180 s): old 0/65/61/48/35, file 0/53/65/47/33 (the
  sofa's fabric in both, a voxel of charcoal from 120 s).
- **Size**: 277 KB (object.glb 158 KB, its levels 66 + 14 KB, its entry 38 KB with the furniture table); models/furnishedHouse.js 9.8 → 2.6 KB (its maker, models/furnishedHouseDesign.js, 11.6 KB).
- **Tests**, each file alone: furnishedHouseFile 2 (new), aaaScenes 13 (its ceiling line now the plaster board under
  the joists, the boards over them), furniture 10, extractedPieces 6. heliTreeFall fails 3 of 3 here and on
  plan-humans-world at f35b1d92 alike (its helicopter scene: `crew` of undefined), not the house.
- **The office block** (buildings/office-block, models/officeBlockDesign.js; models/officeBlock.js builds nothing of
  it): its parts at their real thickness: a 25 cm ground slab, the precast outer walls 25 cm of concrete (a hollow
  round the main entrance and the lab's door: no carves) painted inside by a `finish:plaster` part of the same shape
  (were concrete voxels with their own finish), the upper floor a 33 cm slab, 5 × 15 cm battens a 40 cm and 22 mm
  boards (were a 25 cm layer of solid wood), the roof a 25 cm slab and a 25 cm build-up at 0.3 its share, the
  partitions 15 cm of plaster (were 25 cm) with concrete lintels plastered over their doors, the lab's steel door
  5 cm at 0.12 (a sheet door's 47 kg/m²), the three ceiling grilles 3 cm at 0.3 (were a 25 cm box at a random 0.55
  fill), the fume hood's cabinet 2 mm sheet (hidden, as before), the plant room's casing 3 mm (was a solid steel
  block), the hatch an upstand and a lid. Its furniture 63 layout parts `{ model: 'piece', …, when: 'furnished' }`
  (146 bodies as before). The window objects stay the scene's (they cut their own openings).
- **Its points, read from the file**: the vents (`vent` ×3), the doors (`door`: `labDoor` with `door: 'Lab door'`,
  `locked`, `style: 'security'`; `entrance`; 14 inner `opening`s), the windows (`window` ×37: width, height,
  heading), the lab office's `desk`; its 15 rooms `room` spaces; the hood, the plant room and the hatch `boxes`.
  OFFICE_BLOCK keeps its plan's sizes and reads its rooms, vents, labDoor, entrance, desk and windows from the file
  (getters; the plan's until the file is read: the browser builds its scenario list, the office scene's windows with
  it, before it reads the files), doorsOf() its openings; the dress's params from them and its boxes; the script's
  vents read when first wanted. test/officeBlockFile.test.js holds the file's points to the plan's.
- buildingFile: a part's `door:<name>` tag finds its `door` point of that name (any case): the world's door is that
  point's `door` (its case: the scripts find 'Lab door'), `locked`, `key`, `style`.
- **Voxels** (old code against file; count, then the summed share), h 0.25 (the office scene's): concrete 36 156 vs
  28 783 (24 905: the old box prims made the 25 cm walls two voxels where their faces fall on the grid's lines, the
  file one), plaster 6354 vs 6120 (3708), steel 1613 vs 889 (18), wood 5225 vs 5170 (830); finish plaster 14 040 vs
  7279 (the walls one voxel thick); the lab door 90 vs 36 voxels, locked, 'security' both. h 0.1: concrete 479 172 vs
  481 954 (389 177), plaster 115 584 vs 38 490, steel 21 573 vs 5937 (277), wood 95 175 vs 39 715 (12 972); finish
  plaster 137 106 vs 112 354. Furniture 146 bodies both.
- **Burn** (h 0.25, seed 7, unfurnished, an office's floor upstairs lit; alight at 10/30/60/120/180/240 s): 8 kW:
  old 0/0/0/0, file 6/6/6/6; 40 kW: old 0 throughout (its 25 cm of solid wood never caught), file 16/16/16/18/18/18
  (the boards).
- **The film**: officeMovie's beats the same to the tenth of a second as on plan-humans-world (motorway 0, arrival
  32.2, heliCall 62.4, roof 79, upstairs 118.6, carPark 162.6, lab 208.4, end 284).
- **Size**: 230 KB (object.glb 156 KB, its levels 42 + 15 KB, its entry 55 KB with its points and furniture table);
  was the code model baked to a 2.0 MB .glb (its voxels meshed: objects/bakedModels.js, its recipe removed).
- **Tests**, each file alone: officeBlockFile 2 (new), officeLook 7, officeMovie 8.

**The city buildings** (HI, FEAT-200). models/cityBuildingDesign.js writes one file per parameter set (kind, width,
depth, floors, storey height, mixed; the id `buildings/city/<kind>-<W>x<D>-<F>x<H>[-mixed]-<hash of the plan>`), its
repeated modules stored once as pieces and placed by the layout: a facade per storey kind (the outer walls round the
windows and doors, the street door's panel tagged `door:`), the slab (whole, or round the stair core when inside), the
roof (parapet, felt and plant, or the house's gable, tiles and gable walls, in the frame `roof`), the inside per storey
kind (party walls, partitions, the core round its doors), the stair and the top rail; the windows as rows of the
library's pane and frame members (`repeat {axis, at}`), curtains, inner door leaves (`buildings/parts/door-leaf`,
tagged `doors`: buildingPrims cuts that part into one door per door point carrying a `leaf`, with its name and `open`)
and the rooms as spaces in the storeys' frames `f<k>`. The storeys, the band (floorFrom/floorTo) and the detail are
the context: `f<k>`/`t<k>`/`y<k>`, `inside`, `coarse` (shell on a grid of 0.5 m or more: whole slabs, no core),
`fine` (h 0.3 or less: the canopy), `roofed`; `ctx.colors` gives the walls' and curtains' colours per building.
models/cityBuilding.js builds only from the file (the code fabric deleted, below: "The Port city from its files");
the portals, spawn and the city summary stay code, the furniture is the file's data where the scene stores it.
scripts/makeCity.mjs writes the sets; the page reads a scene's city files before it builds the scene.
- **The sets written**: shop 10x8 one storey, house 8x8 two, apartments 14x10 three (the baked examples' and the
  tests'): 29 objects, 1.1 MB. A three-storey block makes 11 files, about 408 KB, in 0.3-0.6 s. The baked examples
  rebuilt from them: city-apartments object.glb 1279 to 858 KB, city-house 1333 to 1056, city-shop 699 to 497.
- **Voxels** (code against file, seed 1; count, then the summed share in brackets for the main materials):
  apartments shell h 1: 986 vs 844 (concrete 437 both; brick 423 vs 355); shell h 0.25: 23 993 vs 20 639 (concrete
  11 069 both; brick 11 897 vs 8662); full h 0.2: 61 642 vs 54 534 (concrete 18 434 vs 18 112, brick 24 830 vs 20 559,
  plaster 6786 vs 5664, wood 1844 vs 1299); house full h 0.2: 25 996 vs 20 826 (wood 2265 vs 935: the code's 25 cm
  slabs and boxes two voxels where the file's are one, as in the office); house shell h 1: 511 vs 493; shop full:
  18 670 vs 16 902; offices (20x14, five storeys, mixed) band 2-4 full: 55 032 vs 51 509. Doors (count, open) the
  same in all: apartments 39/26, house 7/6, shop 3/2, offices 10/2; furniture and seats the same (151/25, 27/4,
  56/24).
- **Burn** (house, h 0.2, its sofa lit, 8 kW for 30 s; alight at 10/30/60/120 s): code 32/130/83/34, file
  12/71/55/36 (the code's sofa stood 0.2 m higher on its two-voxel slab).
- **Browser**: a scene of the three sets ready in 11 s; portCity drawn (world true) with the city files read.
- **Tests**, each file alone: cityBuildingFile 4 (new: the pieces shared; doors, furniture and seats code against
  file; an offices band; a house shell on a 1 m grid), cityBuildings 10, buildingFiles 4, docksFiles 5,
  furnishedHouseFile 2, officeBlockFile 2, portCity 7.
- **Open** (at the time; the Port city's sets since written, below): the `box` detail stays code;
  curtains one colour per building; the aluminium frames lose their voxels to the panes (shop and offices: no
  aluminium); the roof felt is absent where it shares the slab's voxel. test/unbundled.test.js fails on
  getBuiltinModule here as on plan-humans-world (not this work).

**The Port city from its files** (HI, FEAT-205 (e) 8 and 9; commits f6a97adf, 354471d2, b9794394).
- **Every set a file, the pieces shared.** `node scripts/makeCity.mjs buildings` writes the library's three sets, the
  model's default and every cityBuilding of the Port city's file: 52 sets, 344 pieces, 396 files, 15.8 MB (the
  insides' .glb about 7.7 MB, the mains 2.9 MB written on one line). A piece is stored once for all sets, by its
  shape: `buildings/city/parts/<name>-<hash>` (a hash of its parts' names, materials, colours, tags and vertices
  about its middle), so two sets with the same stair, slab, roof, facade or inside share it; the windows one piece per
  size (glass and frames), placed by `repeat`. The files of sets nothing places are removed. Each building of the
  scene names its file (`file`). models/cityBuilding.js lost its code fabric (walls, windows, doors, slabs, stairs,
  roofs, curtains); the `box` detail is the shell. Without its file node throws (write it), the page warns, makes it
  in memory and rebuilds the scene.
- **The rules a data file.** src/files/rules/cityRules.json: the roads, the grid, the blocks, the civic buildings, the kinds,
  the buildings' sizes and floors, the plans' sizes (walls, corridor, core, treads), the streets (crossings, kerbs,
  the lights' cycle), the walls' materials and palettes; read by layout.js, plan.js, streets.js and
  cityBuildingDesign.js (the same city as before for seeds 1, 2, 3, 9 and the Port city's).
- **The generated city in the scene's file.** `node scripts/makeCity.mjs scene` (src/world/gen/city/cityMake.js cityOfZone,
  the generator as a tool: the page loads none of it) makes the city and Eastgate again from their seeds and writes
  their layout (`city.layout`: the crowd, traffic, police, riot, pursuit and life read it), the streets' layout
  (cityStreets `layout`: roads, car parks, parks, stations), the buildings and their files, and each inside's
  furniture where it stands (furnish.js furnishData: `[[piece, ...args], quarter, x, z]` per room, the ignition
  point; furnishFrom lays them without packing; numbers to 1e-4), and the insides as places. The people's plans come
  from the files (cityBuilding.js cityPlanOf, given to indoor.js by createSimulation). Opened from the file nothing is
  generated: plan.js GENERATOR_RUNS stays 0 (layouts, plans, rooms). The scene file 737 705 to 2 253 948 bytes (the
  furniture 1.48 MB of it, in the building's child place and in the lifted place: both copies kept as before).
- **Compared** (test/cityFromFile.test.js): the generator's zones equal the file's (city 64 insides, Eastgate 62);
  built from the file and from the generator the same: the city 239 059 voxels, 88 doors, 160 seats, 65 portals;
  city-b20 239 982 voxels, 48 doors, 281 furniture, 65 seats, 2 portals; per material and spawn the same; the people
  (homes, jobs, schools, where they start) the same, the 122 plans from the files equal floorPlan's. Code fabric
  against file (before the delete): city-b0 (a house) 27 897 to 23 471 voxels (plaster 1996 to 0: the 0.2 m
  partitions miss the voxel middles at h 0.2; wood 2720 to 988), city-b20 257 196 to 239 982, the city 244 067 to
  239 059; doors, furniture, seats, portals and spawn the same.
- **The terminal** (src/harbour/terminal.js): its only places of its own were the carriers' lanes (TERMINAL.lanes:
  the apron lane z 82, the yard front 66.5, the queue z 90, the turns x 36, 184, 230, 236, the queue's places and
  entry): now the harbour's `terminal.lanes` in the file; the cranes, ship, blocks and ground were the file's. The
  same run (two calls of 48 moves in 56.2 and 56.3 min, the carriers 55.6 km).
- **Readiness and load.** The page reads the scene's city files before it builds (main.js load, the prebuild worker);
  sceneReady's `files` waits for them. Browser (session.sh loadcheck, ready): portCity (the harbour) 17 s before, 18 s
  after; the city 38 s before, 33 s after (files true); city-b20 17 s. Node: the city zone built warm 500 ms (code)
  against 820 ms (files), its first build 1342 against 468 ms.
- **Tests**, each file alone: cityFromFile 3 (new), cityBuildingFile 6, cityBuildings 10, cityLife 9, cityPolice 5,
  cityPursuit 2, crowdPaths 2, buildingFiles 4, portCity 7, portTerminal 4, simCore 6, unbundled 2.
- **Open**: the house's 0.2 m partitions lost at h 0.2; a building from its file builds about 1.6 times slower warm
  than the code did; the furniture's data stored twice (1.48 MB); the harbour's `files` is false at ready (not the
  city's files: another kind's); a city or building placed in the editor still runs the generator (the editor path:
  cityStreets without its `layout`, a cityBuilding without `furniture`).

**For FEAT-210: how much of a building's load is its inside** (HI, measured in node; not implemented). World build
and mean step, furnished against not: the furnished house at h 0.1, 416 against 394 ms, 34.4 against 32.5 ms a step
(169 bodies; its voxels the same, 137 650: the furniture is bodies, not voxels); the office at h 0.25, 235 against
221 ms, 21.1 against 17.0 ms a step (146 bodies). The city apartments at h 0.2, full against shell: the model 57
against 18 ms, the world 264 against 183 ms, 53 261 against 35 994 voxels. In the files the inside is little: the
furnished house's furniture 4 KB of its 271 KB, the office's 7 KB of 266 KB, the city apartments' inside 62 of its
172 layout parts and 10 KB of an 80 KB entry. The Fantasy world's buildings have no inside in their files: its five
village houses and the stone house carry 700-1760 piece placements each (entries 107-677 KB, .glb 0.36-0.83 MB) and
build in 126-145 ms each, all exterior detail; with its 331 trees and 63 animals the inside is not where that world's
load is. So lazy insides would save about 5-25 % of a building's build and up to a fifth of a step where furniture is
many bodies; the bigger saving is the exterior's piece count (merged or level-of-detail pieces). Not measured: the
render side (the furniture's meshes and draw calls), which wants a browser breakdown before FEAT-210 decides.

**R4, routines (done).** A rig's events gained the triggers `clock` (at an hour), `timer` (every, after), `near`
(a kind within r) and `threshold` (a value above or below), a condition `if` and actions `do`, `once`
(rig/rigEvents.js keeps them; rig/rigRoutines.js plays them: `rigRoutine`, `stepRoutine`). The conditions and actions
are the film script's (`holdsCond`, `runActions`, `ACTIONS`), with the rig's own registered there (`emit` a signal,
`set` a control, `state`, `throw`, `act`: start an act sequence): one set for films and rigs. The format in
[editor-and-tools.md](../../engine/editor/rig-files.md#routines-what-it-does-by-itself). The proof: the gun
rest's timer is its rig file's `fire` event (every "$every" after "$firstShot", throw a round), sim/gunRest.js only
the driver that fires; golden (test/rigRoutines.test.js, seeded): its first rounds and strikes as before.

**R5, munitions (done).** A rig file's `munitions` section: a round, shell, rocket, missile, torpedo or bomb
(calibre, mass, v0, drag with a cd-by-Mach table, penetration by range, warhead and fuse, motor, seeker) and its
reader (src/rig/munitions.js: `munition('file#rig/id')`, `munitionsOf`, `allMunitions`, `checkMunition`, drag
and penetration from the data); the format in
[editor-and-tools.md](../../engine/editor/rig-files.md#munitions-what-it-fires-as-data). The kind and its
reader only: the example is the gun rest's rifle round; sim/ballistics.js, the tank's gun, the helicopter's arms
and the torpedoes keep their tables until their domains move them (WP-2, WP-3). Tests: test/munitions.test.js.

**WP-2 … WP-5, the domains' tables into their rigs (in part, 2026-12-23).** The engine on the way: tuning groups
(rig/rigTuning.js: a key `'<group>.<key>'`, read with `tuned(ref, defaults, { group })`, `retune` keeping each
group's table; `groupKey`, `tuningGroups`), so one rig holds a kind's several tables; a key with a dot is read only
by its group. Moved, each table read from its file the same to the bit as the code's (JSON keeps a double exactly;
test/rigTuningMoved.test.js against test/fixtures/rigTuningMoved.json, the values recorded from the code before the
move), notes and units from the code's comments, `min: 0` on the magnitudes:
- **WP-2, the sea.** frigate.rig.json `frigate`: gun (vehicles/ship/cannon.js GUN), sail (sails.js SAIL), hull
  (hullDynamics.js HULL_DYN), damage (shipDamage.js DAMAGE), fire (shipFire.js SHIPFIRE), battle (battle.js BATTLE),
  tactics (tactics.js TACTICS), anchor (anchors.js ANCHOR), crew (crew.js CREW), rigging (rigging.js RIG), yard
  (shipyard.js YARD): 154 keys. submarine.rig.json `submarine`: sim (vehicles/sub/sim.js SUB_SIM), dyn (subDynamics.js
  SUB_DYN; its planes' and rudder's places stay code, read from the layout), captain (subCaptain.js CAPTAIN), torpedo
  (vehicles/sub/torpedo.js TORPEDO's run: accel, arm, turn, climb, homeCone, start, trailEvery); **the torpedo a munition** (R5:
  submarine.rig.json munitions.torpedo: 53 cm, 1.5 t, 7.2 m, 11 m/s out of the tube, 20 m/s for 4.5 km, 280 kg TNT,
  an acoustic seeker of 450 m), TORPEDO's length, radius, speed, range, homeRange and E read from it
  (`torpedoOfMunition`). kraken.rig.json `kraken`: sim/kraken.js KRAKEN (its size, arms, radii and mass stay its
  file's body and chains). train.rig.json `emu`: vehicles/train/dynamics.js EMU.
- **WP-3, the land.** The train's EMU (above), and (second pass, 2026-12-23) the vehicles' tables, each on its own
  rig's tuning beside its joints, `core` and `flight` (untouched): tank.rig.json `tank` (44 keys): drive (sim/
  tankDynamics.js TANK), crush (sim/tankCrush.js: snapR, blockR, carRoof, climb), armour (sim/tankGun.js ARMOUR: by
  the face struck), crew and targets (ai/tankCrew.js CREW and its target weights, now `CREW_TARGETS`), watch (sim/
  launchers.js WATCH, the fire control's sector watch) and range (its `DANGER`, now `RANGE_DANGER`: a range's check
  fire). heli.rig.json `heli` (63): heli (ai/helicopter.js HELI; `heliMass` reads its mass), combat (ai/heliCombat.js
  COMBAT) and targets (its W_KIND, now `KIND_WEIGHT`). motorcycle.rig.json `motorcycle` (53): motorcycle and bicycle
  (sim/bikeDynamics.js BIKES; the bicycle's `engine: null` the code's default, a file value cannot be null) and ride
  (`RIDE`: FOOT_V, MOUNT_T, VAULT_SETTLE, STAND_ROLL, FOOT_ROLL, DOWN_ROLL). rocket-truck.rig.json `rocketTruck`: pod
  (sim/launchers.js POD, 6). New files, in the index: naval-launcher.rig.json `navalLauncher` (NAVAL, 5) and
  catapult.rig.json `catapult` (sim/catapult.js CATAPULT, 6; the arm's length, springs and release angle stay the
  placed one's parameters). Scalars the module exported keep their names (the file's values at load: CLIMB, SNAP_R,
  FOOT_V …) for their callers; the module's own uses read the live table (`CRUSH.climb`, `RIDE.footV`). Left in WP-3:
  the rounds, rockets and missiles as munitions (R5: sim/tankGun.js ROUNDS and ai/heliArms.js ROUNDS, ROCKETS,
  MISSILES, FLARE, ARMAMENTS: their drag is a lumped k (1/m) or 1/s, not a cd and an area, so they move with a reader
  that gives the same flight, not by copying), the door gun's, mounts' and seats' places (functions of the side:
  layout), the SUV and the small tools.
- **WP-4, creatures.** dragon.rig.json `dragon`: plan (ai/dragon.js PLAN), wing (WING), snatch (ai/dragonAir.js
  SNATCH), blows (BLOWS), walls (ai/dragonWalls.js WALLS; its sweep's numbers stay its forces' clip). phoenix.rig.json:
  ai (ai/phoenix.js PHOENIX: its flight and perch heights, speed, keep, ash and rebirth times, health; the code reads
  PHOENIX.* where it had seven constants). **The volcano's wake a routine** (R4): volcano.rig.json (new, in the index):
  a `near` event on a `dragon` within "$trigger" (the placed one's trigger distance), `moving: true` (the driver's
  near counts one on the move only, as before), once, `do: act erupt`; sim/volcano.js plays it by rigRoutine and only
  erupts; its lava's heat, blast, column, bombs and roar its tuning. test/volcano.test.js as before.
- **WP-5, places.** The drawbridge's numbers (sim/castleCourt.js: the windlass's time, the alarm's and the guard's
  reach, the delay, how long a shout and an alarm hold it) on doors.rig.json `drawbridge`'s tuning; the feast
  (feast.rig.json, new): its hours (from, to), the jester's acts and the fire breath (sim/feast.js FEAST; the show's
  length `showT()` from the file as it is now). The old export names stay (the file's values at load) for their callers.
  Second pass (2026-12-23), each a new rig file in the index: smithy.rig.json `smithy` (29: forge, heats, contact, work
  (its routine's WORK, WALK, BLOW, HEAT_BLOWS, STROKE, now `SMITH_WORK`), danger (SMITH_HEAT); what he makes, WEAPONS,
  and the physical constants stay code), cenote.rig.json `cenote` (12: sim/cenote.js CENOTE_WX, its weather),
  climb-gym.rig.json `climbGym` (24: gym (GYM), drinks (DRINKS), day (DRINK_MIX and BUSY, now `GYM_DAY`: `busyAt`
  reads it live)). The impact lab, the fairground and the camp stage have no table to move: the lab's numbers are its
  placed parameters, the fairground's are inline in its routine (retie after 5 / 8 s, the darts' spread: routines,
  below), the stage is a page.
Tests: test/rigTuningMoved.test.js (7: each table the code's; groups; a grouped live edit reaching its group only;
every rig file's tuning checks clean; the torpedo munition; the volcano's routine; the drawbridge and the feast, edited
live and back). The suites of what moved pass as before (340 tests of the ships, sub, kraken, rail and rig suites; the
dragon, phoenix, volcano, feast and castle court suites), but frigateDrawingGolden's draw-call count (60 against 59),
which fails the same on the base. WP-4's species tables were moved before (GY, HM: the animals, dogs, primates, spider,
sea creatures, the phoenix's head); with the dragon's, the phoenix's AI and the volcano WP-4 is done. The second pass
(WP-3's vehicles, WP-5's smithy, cenote and climbing gym) the same way: its tables recorded into the fixture from the
code first (a commit of its own; the module-private ones, DANGER, W, W_KIND, BLOCK_R, the smithy's pace, DRINK_MIX and
BUSY, from their literals), then moved: 64 tables in the fixture, each the code's to the bit; test/rigTuningMoved.test.js
9 (+ the land: groups, a live edit of the tank's drive and crush and of the bicycle and riding reaching their tables
and not the crew's or the motorcycle's, the bicycle's engine kept null; + the places: the gym's day edited live, busyAt
from the file). The suites of what moved pass (the tank crew, motorcycle, riders, bike look, catapult, helicopter,
heli hits, player, sound, battle, the rig files, index, tuning and workbench, armour range, military, fire support,
squad vehicle, smithy, smith sound, cenote, climbing gym, …: 132 + 24 + 271 + 44 tests) but what fails the same on the
pre-move code: heliTreeFall's "a branch snapped on his way down", vehicleWorld's debris dent (0.059), seamlessAhead's
bare "three" in the prebuild worker, vehicleForces' golden (and the pre-move code fails tyres' spike strip and
vehiclePerf's timing besides). Left: WP-3's munitions (above), the SUV and small tools; the rest of WP-2 (nations, the
sub's SUB layout sizes, crew clips and drills as orders, the shipyard's routine); WP-5's fairground numbers (inline in
its routine) and the smithy's WEAPONS; and the routines beyond the volcano's (the feast's hours as clock events, the
alarm as a rig event); the Rig workbench shows a group's keys with their group's name (no group headers yet), and the
volcano, the feast, the catapult, the naval launcher, the smithy, the cenote and the climbing gym have no workbench item
of their own (their tuning is edited in their files).
