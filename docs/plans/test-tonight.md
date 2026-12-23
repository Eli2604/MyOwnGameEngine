# Tests for tonight (the stronger PC, 2026-12-23)

The checks this round left for a faster machine: the full suite, the Python tests and the browser checks that were
seen in node only. Part of [FEAT-231](PLAN.md#feat-231) (the round's browser checks); when a check passes, strike it
from FEAT-231 (scripts/planSync.data.mjs EXTRA) and rebuild the plan (`node scripts/planSync.mjs`). A failure goes into
[PLAN.md](PLAN.md) as an item, or into [FEAT-219](PLAN.md#feat-219) if it also fails on main.

Start the page server first: `npm run serve` (node scripts/serve.mjs, port 5173). Every URL below is on
`http://localhost:5173/`. The agents' own browser notes are in their reports; ask the coordinator for one if a check
below is unclear.

## 1. The full suite

- `npm test` (that is `node --test "test/**/*.test.js"`), on main after the round's merges. Then
  `node scripts/codeObjects.mjs --check`, `node scripts/scenes.mjs check`, `node scripts/libraryLayout.mjs --check`
  and `node scripts/checkDocLinks.mjs`.
- **Flaky, rerun alone** before calling them failures (`npm run test:file -- test/<name>.test.js`): `lines`,
  `krakenPrey`, `seaLife` (the swarms' scatter), `scenes`, `vehiclePerf`.
- **Known failures on main** (not the round's): see [FEAT-219](PLAN.md#feat-219): `heliTreeFall` (the rocket test),
  the route-network tests (`routeNet` 70–84) and the assistant tool-group tests, `objectParts` over its tool budget,
  `assistantScripts:64`, `frigateDrawingGolden`, the helicopter crash story, `renderCore` (no `src/intro`).
- The **maker checks** of the models now read from their files (WP-E): each `node scripts/make<Model>Files.mjs --check`
  (catacombs, carrierBelow, hallway, spaceship, seaColossus, militaryBase, waterWorks, cryptChapel, shipSection,
  fairground, guardedOffice, castle, riverCamp, dustyAltar, frigate, catapult, castleCourt), `makeCampFiles.mjs
  --check` and `makeRenderFiles.mjs --check`: 0 voxels differ (the castle's scenes up to 3 % of two roofs' boards).

## 2. The Python tests

The Ollama orchestrator (no Python on the laptop), in `ollama-manage-mcp/`:
`.venv\Scripts\python.exe -m unittest discover -s tests -v`.

## 3. Per package: its tests and its browser checks

Run each package's tests one file at a time (`npm run test:file -- <file>`), then its browser checks.

### Faces close up (FEAT-233 T1, T3, T4+T5)

Tests: `test/teethSet.test.js`, `test/faceTongue.test.js`, `test/closeEye.test.js`, `test/faceAnim.test.js`,
`test/faceSculpt.test.js`. See [hair and faces](../engine/people/hair-and-faces.md).

- `faces.html?quality=ultra&yaw=0&dist=0.35&cy=0.03`: the close eye: lash cards, the tear line, the caruncle, the
  eyeball's soft shade under the lids.
- The same at `quality=medium`: no lash cards, no tear line (the tier's people numbers, as the game's view sets them).
- Add `&eyes=2` to both: the eye's second detail level.
- `faces.html?quality=ultra&yaw=0&jaw=0.8&teeth=pirate&tongue=0,0.6&dist=0.45&cy=-0.02`: the mouth open, the pirate's
  teeth set (fillings, a gap), the tongue out and up.
- `faces.html?expr=surprise`, then in the console `faceLab.pose({ ... })` with the lids and the squint: a held pose
  lets the lips' press and rolls go; the lids follow the pose.
- On `quality=high`, from `dist=0.35` out to `dist=3`: the lashes must not shimmer as they get small.

### Models from their files (WP-E) and the render files (WP-L)

Tests: `test/primFiles.test.js`, `test/campFiles.test.js`, `test/renderFiles.test.js`, `test/fileModels.test.js`.
See [models from their files](../engine/world/models.md#models-from-their-files-primmodel) and
[shapes from library files](../engine/rendering/renderer-core.md#shapes-from-library-files).

Each scene below should look as before and report ready (`fire.sceneReady()` in the console):

- `?scenario=fantasy` (the castle, the court, the crypt chapel, the colossus, causeway and waystone)
- `?scenario=catacombAltar` (the dusty altar, the catacombs)
- `?scenario=waterWorks` (the spout, hose jet, sluice, wheel and tip frame; the water still pours and turns)
- `?scenario=fairground` (its soft bodies)
- `?scenario=surveilPost` (the guarded office)
- `?scenario=carrier` (the lower decks, the ship section, the spaceship)
- `?scenario=intro` (the film)
- `?scenario=dragonSiege` (the castle, the catapult beside its brazier)
- `?scenario=droneCamp` and `camp.html`: the camp's desk, pads, mast foot, jammers, panel, lamp poles and sandbags as
  files. **The tent-size check** (the user: "to be verified later"; FEAT-200): the command tent 6 × 5 m, the crew
  tent 5 × 3.6 m, walls 1.9 m, and the crew tents' new places inside the bastion ring, clear of the power panel and
  floodlights.
- The guard, the bus stops, the heli missile, the catapult bolt, the loose gas cylinder and dummy, the railway sleepers
  (`?scenario=railway`) drawn from their files.

### Scenes ready with their files (WP-M, FEAT-223)

Tests: `test/seaLife.test.js`, `test/partFigures.test.js`. See [the loading screen](../engine/editor/play.md#the-loading-screen).

- `?scenario=fantasy`: `fire.sceneReady()` reaches `files: true` with its insects and monkeys; while waiting,
  `filesWaiting` names the terms and `filesPending` what they wait on. (The reef and the harbour were checked.)

### No code lists, kit presets, the terminal (WP-O)

Tests: `test/kitObjects.test.js`, `test/agentKit.test.js`, `test/objectsPanel.test.js`, `test/libraryLayout.test.js`,
`test/portTerminal.test.js`, `test/terminalLifts.test.js`. See [clothes and kit](../engine/people/clothes-and-kit.md)
and [Port City](../engine/world/port-city.md).

- `?scenario=armoury`: the 16 kit presets in the portrait's *Kitted as*, each worn right.
- The 📦 Objects list: every entry with its notes (read from its `entry.json`).
- `?scenario=portCity&deploy=harbour`: the container terminal: the cranes lift, the carriers run, a vessel berths.

### A group's home as a place in the world (WP-P, FEAT-232)

Tests: `test/placeAreas.test.js`, `test/groupsStage.test.js`, `test/worldEditor.test.js`. See
[groups](../engine/editor/groups.md#a-place-in-the-world-home-and-patrol-areas).

- Edit world, a squad's or guard post's Patrol folder: the **Home** picker lists the scene's areas; **◩ New place**
  draws one; the linked place shows as a green outline; undo takes it back.
- Terrain mode › ◩ Areas › **+ Place**: an area that changes nothing of the ground.
- The Groups editor's **Home** section: "round it" or a place in the world; ▶ Preview takes a world home.

### The game logic node graph (FEAT-152)

Test: `test/nodeGraph.test.js`, `test/logic.test.js`. See [game logic](../engine/editor/game-logic.md): the Game logic
pane's rule graph (drag, wire, the palette); an endless loop shown stopped while the game goes on.

### The rest of FEAT-231

The reef's draw calls and GPU ms with its fish, above and below, and the swarms scattering (`?scenario=reef`); the wet
traces' third pass; the creature stand-in's name in the Rig's side panel (`rig.html`); the worn garments and gear of
WP-D against screenshots of before; the Rig's flyer camera.

## 4. Added in the afternoon (2026-12-23)

- **WP-W, weapons and shields in rig files:** test/gearRigs.test.js, agentKit, wounds, formations, ballistics, munitions, rigIndex; armoury (shields still block, axe throws), the range (the rifle 910 m/s), the Rig editor: Object list › Weapons (a rifle's tuning, a shield's numbers, Shield materials; edit a shield's cover, save, reload).
- **WP-W1, water paths (FEAT-235 W1):** test/waterPaths.test.js, water, terrain, terrainMode, riverBank, waterfall; in a scene with a Terrain: 〰 River, lay a stream (4 m, 0.8 m deep, 2 m³/s), change kind and lining, give a waypoint its own width, drag a handle, its own level with a fall; in Edit world put loose crates and a rock in it and Play (crates drift, fetch up on the rock and slide round it, white water; a 200 kg drum grounds in shallow water); undo, save and reload; on Port City (a taken-over ground) a path updates in place.
- **WP-T2, teeth close up:** test/faceTeeth.test.js; faces.html?quality=ultra&jaw=0.8&teeth=pirate|vampire|ogre&dist=0.3&cy=-0.045, the ogre shut (&teeth=ogre&dist=0.35&yaw=25), &teethClose=0 (the strip), quality=low (the strip). Look to tune: the ogre's tusks long and thin; the mouth's inside still mostly black at jaw 0.8; the switch from the strip (a pop?); the figures' shader compile time (operator-v21).
- **Seen, not from today:** in fantasy's opening view the shore by the jetty shows as voxel steps and the middle house as coarse voxels (as at 7e93bf9d this morning; smooth on Dec 17): find what changed between Dec 17 and today. The green boat by the jetty stands tilted (so on Dec 17 too).

### Tongue sets and creatures' teeth (WP-T69, FEAT-233 T9 + T6)

- Tests: `tongueSet` (9), plus `faceTeeth`, `faceTongue`, `faceAnim`, `teethSet`, `apeSculpt`, `apeFace`, `headFace`, `dogs`, `dragon`, `animals`, `assistantMcpLoad` (43795 of 43800).
- faces.html (checked here 2026-12-23 at ultra, no shader errors): `?quality=high&tongueSet=snake&tongueMotion=flick`, `?tongueSet=chameleon&tongueMotion=shot`, `?tongueSet=dog&tongueMotion=pant`, `?tongueSet=lizard&tongueMotion=flick`, `?tongueMotion=lick`, `?tongueMotion=curl`. Do not add `jaw=` or `tongue=` with `tongueMotion`: a held pose wins. In the console: `faceLab.tongueSet('frog'); faceLab.tongueMotion('shot')`.
- Seen here: the snake's static tongue (`?jaw=0.6&tongue=0,1&tongueSet=snake`) comes out thin and near black but at the lip's corner, its fork not seen. Check it from the front and tune.
- Rig › Face tab › Teeth: the Tongue set picker, then speak a line.
- Creatures: a snake when alerted (flick), a dog after a run (pant), the dragon in its lair (flick, purple tongue), apes and monkeys close up (teeth as before).

### Water structures on paths (WP-W2, FEAT-235 W2)

- Tests: `waterStructures` (7), `primFiles`, `waterPaths`, `waterForce`, `brazierFile`, `rigLayout`, `libraryFiles`, `libraryLayout` (the structures' files are the source: their maker, `git e0001b44:scripts/makeWaterStructures.mjs`, was retired by WP-SCRIPTS and has no `--check` now; `waterStructures` checks the files).
- `?scenario=waterWorks`: the pond, yard, flume, both wheels with their races, pumps, pipes, tip frame as before; the gate still surges and recloses.
- Terrain mode › 〰 River: lay a channel, pick a waypoint, + Structure at this waypoint for each kind (sluice gate, weir, water wheel, lock, culvert): on the bed, across the flow, at the channel's width, listed in the panel. Drag the waypoint and change the width: they move and refit; Ctrl+Z / Ctrl+Y.
- Edit world: + Add a Weir near a path: it snaps; drag away: it lets go.
- 📦 Objects › Props › Water works: 10 entries. Save and reload a scene with a gate on a path: still linked.
- Seen here 2026-12-23 (loads, files ready, no errors): the pond looked mostly drained with water spread outside its wall at 150 s. Compare with the scene at 9ff267ef (before W2) at the same time: the gate surge, or the reservoir's walls or sill changed.
- Known: a structure on a path is not yet driven by the path's water (W3).

### The area folders moved (WP-SL, FEAT-234 SL-0 and SL-1 first part)

- `npx vite build` first: it could not run here (esbuild `spawn EPERM` in this sandbox). Any unresolved import from the move shows there.
- Tests: `srcLayout` (4), then the moved areas' tests one file at a time (groups, frigate*, ship*, sub*, voyage*, rail*, walk*, city*, data, editorStages).
- Known, the same on the commit before the move: `cityPolice` (0/1), `cityPursuit` ("by the police: parked"), `riots` ("the vans in").
- `frigateTactics`: fails about half the time ("his side stove in" or "the prize taken"); the boarding run differs run to run on the base too (likely sim/lines.js:1938, the sails' cloth limited by wall-clock time). Run it 3 times alone; if it still flips, make that limit step-based in tests.
- Timing-sensitive under load, pass alone: `shipyard`, `rigFiles`.
- `camp.test` needs the vendor/drones submodule checked out.
- Browser: portCity, frigate, railway, submarine loaded here after the move (see the coordinator's note in the commit); also try the walk-through (the player's walk, the car, the boat, the heli) and the Groups panel.

### The deer drawn twice (WP-DEER, FEAT-215)

- Tests: `beastRigFrame` (3), `beastFigures`, `riggedGlb`, `objectMotion`, `objectMotionRig`, `riggedObjects`, `skinWeights`, `creatureStandIns`, `objectCreatures`; `node scripts/codeObjects.mjs --check` now runs `rigOffMesh`.
- Browser (not checked here): `?project=pasture` (or any open ground), Edit world › 📦 Red deer placed, then walk, trot, gallop: one deer, whole legs moving. The same with 📦 Horse (the worst shift, 32 cm). Or open Red deer in the 🦴 Rig and play its gait. A browser that cached the old entries picks up rev 3; if it still looks doubled, the old copy is in the browser's object store.
- Known: the elephant still tears about 1.3 % of its edges (its fitted front feet); a placed boar walks as a sheep, an elephant as cattle.

### The archer's bow (WP-BOW, FEAT-216)

- Tests: `archery` (3), `acts`, `agentKit`, `animations`, `gearRigs`, `munitions`, `ballistics`, `formations`, `rigFiles`, `rigTuning`, `animAdjust`, `customAnims`, `clipOverride`.
- Seen here (`?scenario=petYard`, the archer at x 34, z 29.5; `fire.state.timeScale` cut to 0.8 to follow it): the bow on his back, taken over the shoulder, the arrow nocked toward the target, the string starting a V to the hand. Not seen: the string hand reaching the anchor under the jaw (the full draw). Watch a full cycle closely and tune `bowDrawPose` in operator/rig.js if the draw stays short; check the handle in the left fist, the bow on the back, the side-on turn.
- Also: Rig › Animate `bowTake` and `bowDraw` with a bow; a volley line (bows on their backs between volleys); horse archers (`horseBow`).

### Trees on the ground and to their height (WP-TREES, FEAT-217)

- Tests: `treeFoot` (4), `vegetation`, `trees`, `treekinds`, `treeDetail`, `terrain`, `terrainRebuild`, `terrainMode`, `terrainTakeover`, `groundCover`, `heliTreeFall`. Known, the same before: `seamlessAhead` (a bare `three` import in a worker), `sceneryPolish` pasture "10:horse near its ground", `saveGame` "save, load, step".
- Seen here: `?project=wildlife`: trunks on the ground, crowns round. Still to see: `sim.world.treeRoom` in the console (`{ asked: 10, top: 17, cut: false }`), 30 s with nothing falling; `?project=pasture` (trees cut at 16.5 m now, none floating); Terrain mode Lower/Raise under an 'auto' tree (apeGlade, riverBank).
- Cost to watch: the wildlife world 10 → 17 m tall, sim step ~2.85 → ~3.7 ms, +76 MB.

### The path's water drives its structures (WP-W3, FEAT-235 W3)

- Tests: `pathReaches` (7), `waterStructures`, `waterPaths`, `waterForce`, `water`, `riverBank`, `waterfall`, `terrain`, `terrainMode`, `terrainRebuild`, `waterConservation`, `waterFlood`, `runoff`, `rainPuddles`, `fireSupport`; `scenes` for waterWorks.
- Seen here at 30 s: the pond full, the raised strip with its head race and tail race and both wheels. Still to see over 2 minutes: the undershot wheel ~4 rpm, the overshot ~9 rpm, the gate bursting at 25 kN and reclosing about every 2 minutes, the pump, trough and hoses; the frame time against before (node: ~36 ms a step against 19–28 for the old scene).
- Terrain editor: a gate (openAt 20) and a weir on a path, a lock with `cycle` 10 on a stepped path: water rising in layers behind the gate, the jet when it opens, the lock's gates in turn.
- Core change to look at: `sim/simulation.js structure()` now updates the air's view of solids at most 5 times a second when voxels slide.

### One ground-marks system (WP-MARKS, FEAT-218)

- Tests: `groundMarksOne` (7), `groundContact`, `groundDust`, `mud`, `contact`, `snowDrift`, `carWinter`, `detail`, `dustLayer`, `edgeSnow`, `trails`, `armourRange`, `dragon`, `animalLife`, `motorcycle`.
- Seen here: winterMorning loads clean (no band along the cars), motocross loads (158 s). Still to see: in winterMorning the driver walking round the car leaves boot prints a stride apart, sitting on the packed snow (not floating, not sunk, not dark smudges); a driving car packs snow only under its wheels; motocross: no line of lumps behind the bikes, ruts and tread kept; armourRange's tracks; a dog's and a horse's prints in mud and snow.

### The one-off scripts retired (WP-SCRIPTS)

- Tests: `renderFiles` (10 of 11: "the railway's sleepers and clips" fails since the src/rail move: it loads the old render/rail.js from git b624eaa5, which imports `../rail/line.js`; point it at the new path or drop that case), `waterStructures`, `primFiles`, `brazierFile`, `campFiles`, `cityBuildingFile`, `cityBuildings`, `cityFromFile`, `docksFiles`, `hallway`, `frigate`.
- `node tools/authoring/primFiles.mjs catacombs --check` (0 % difference expected); `docs/engine/scripts.md` lists every script.

### One folder per vehicle, one per transport system (WP-SL1B, FEAT-234 after the user's review)

- `npx vite build` first (EPERM here): any unresolved import from the moves shows there.
- Tests: `srcLayout`, `outfits` (the seaman's outfit object gives the old outfit for every seed), `voyages`, `voyageTalk`, `submarine`, `kraken`, `krakenPrey`, every `frigate*` and `ship*`, `shipyard`, `portTerminal`, `terminalLifts`, `railway`, `railTrains`, `railRiders`, the `crew*` files, the `rig*` files, `scenes`, `introShots`, `sailTears`, `stations`, `flungBody`, `docksFiles`, `boatCrew`, `peopleDrawn`, `figureLooks`, `cityLife`. Not run here: the golden scripts `frigateDrawingGolden`, `krakenForcesGolden`, `terminalLiftsGolden` (paths rewritten). `frigateTactics` flips about half the time (known).
- Seen here: frigate (194 s, a cold shader cache), submarine, railway, fantasy: loaded, files ready, no errors. Still to see: a frigate sailing and firing (the cannon from vehicles/ship), the sub firing a torpedo, a train boarding, the Fantasy world's boats on their voyages with their crews dressed (the outfit object).

### The architecture pages, positioning and the showcase (WP-DOCS)

- showcase.html: the updated cards (faces with ?teeth=pirate|vampire, ?tongueSet=snake|dog|chameleon with ?tongueMotion=flick|pant|shot; waterWorks; petYard; wildlife; motocross; winterMorning) and the six new ones (terrainWater, forestFloor, diverBubbles, timeLab, heliTreeFall, carMirrors): every link opens its scene; the new cards have no How-to (no help.html topic yet).
- Read docs/engine/assistant-architecture.md, walkthrough-architecture.md and docs/positioning.md once for anything wrong.

### The ninja's blowpipe (WP-BLOW, FEAT-240)

- Tests: blowpipe (8), archery, acts, skills, archetypes, agentKit, munitions, ballistics, rigFiles, rigIndex, gearRigs, libraryLayout, objectFiles, assistantMcpLoad, srcLayout, ninja, worldEditor, rigPickups, rigWorkbenchItems, kitFollow.
- Rig workbench › Weapons › Blowpipe (darts): play blowTake and blowShot: the right hand over the right shoulder, the pipe into both hands, the mouthpiece at the lips, the tube level ahead.
- A scene with an Actor on Act blowpipe: a dart about every few seconds (nothing draws the dart yet: sim.world.darts and the dart events in the console).
- A ninja near an unaware guard 8–15 m off: he blows before throwing shuriken; the guard lies down asleep about 4 s after the hit.
- Press K with the blowpipe rig on the user agent; watch the console for errors from the new imports in operator/rig.js and sim/simulation.js.

### Forces from a rig: the arts' timings, tears, the flyers in the world (WP-F201, FEAT-201)

- Tests: martialTimings, rigTear, flyerLift, rigForces, closeCombat, moves, bodyDesign, storyAgents, flightEnv, krakenForces, softBodies, and the dragon, phoenix and helicopter tests (with the full suite: `sim/simulation.js` now steps `stepFlyerLift`).
- Rig workbench › the human › Hit it › Forces: `sideKick` against A cotton sheet (it tears, 8.0 kN/m round the foot; the box drawn red), against A sail (it holds), `shove` against A balloon (it bursts).
- A scene with a dragon or a helicopter in the air: set the weather's wind to 30+ m/s: it is blown off downwind (no stage edge holds it), at 10 m/s it holds its line; a phoenix in a breeze. The console free of errors from sim/flyerLift.js.
- Close combat with a kung-fu or capoeira fighter: the kicks land as before (their moment and speed now read from human.rig.json); edit `sideKick` in the Rig (Forces › its key), save the rig file, and a fighter's side kick follows it on the next page load.

### Sails, cloth and skins tearing in the world (WP-TEAR, FEAT-201)

The user's check before FEAT-201 closes.

- Tests: sailTearWorld (9: the storm, the sea battle), rigTear, sailTears, frigateSails, frigateBattle, frigateTactics, frigateBoarding, frigateSeaDamage, kraken, krakenForces (its golden: the kinds now include `sailTorn`), rigTuningMoved (the three new `sail.*` keys in its fixture), closeCombat, softBodies.
- **The storm**: `http://localhost:5173/?scenario=krakenStorm` (night, 21 m/s, rain; the pirate frigate under all plain sail). Within the first seconds, with the camera near her (the cloth is simulated near the eye): her fore and main topsails and main topgallant split at their middles, and the tears run across the cloths to the bolt ropes; the sail blows out and its rags flog. The ship's log/events say "splits right across and blows out". Her courses, the jibs and staysails hold. Then the kraken comes up and its arms climb her masts: where an arm hauls across a sail, it tears (the event "the kraken's arm tears through her canvas"). Look for: no sail torn before the wind's first seconds; the tears in the drawing where the cloth parted (not a shader pattern far off); she slows as her sails go.
- **The sea battle**: `http://localhost:5173/?scenario=seaBattle` (8 m/s: no sail splits by the wind). Follow one ship once they engage (a few minutes in): a ball through a sail leaves a hole where it went through, and the threads round it part; a ship firing at the rig (a pirate or the French, or a captain ordered to `dismast`) fires chain shot. Look for: holes at the place the ball crossed the cloth (not always at the sail's foot); torn sails drawing less; a ram (if one rams) tears the sail its jib boom drives into.
- **Reefed holds**: in the storm scene, reef a topsail to half from the console as the page opens (`world.frigates[0].ship.sails.mainTopsail.setTarget = 0.5`, the world as the console exposes it): that sail does not split. (The Rig workbench's ship weather has no gust: no sail splits there.)
- **A missed blow into cloth**: place two fighters (a fight pair) beside hanging laundry (`?scenario=laundry`, add them in the editor): a missed kick that goes into a sheet tears it (the close-combat event "– into the cloth: it tears"). The console free of errors from sim/closeCombat.js.
- Save the game in the storm after a sail split, load it: the sail as torn as it was.
- **The intro film** (`http://localhost:5173/?scenario=intro`, FEAT-241 (3) and (4)): in the night beat our ship's square sails fill from aft (not aback: she was braced for the departure's wind before); the topsails split in the gale. Close on a sail: aback it lies against its mast, not through it; a torn piece falls on her deck or hangs down her side, not through her hull. Still left: the pirates' yards stay braced for the wind they had while their crew's brace order waits behind beat-to-quarters (a few seconds aback in the pirates' and kraken beats).
