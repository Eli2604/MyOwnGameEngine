# Leftover work plan

Taken from the user's list of leftovers after the work just finished (2026-12-19), on branch
`plan-humans-world` at 73239398. This page tracks **what is left** to fix, clean up and implement.
Items keep their feature IDs where they belong to one (FEAT-200, FEAT-205, FEAT-208…). When an item
is done, tick its box and add the commit or a short note.

Status key: `[ ]` open · `[~]` in progress · `[x]` done.

## 1. Failing and flaky tests (first)

Checked again 2026-12-19: 2 fail consistently (heliTreeFall rocket, lines cost); krakenPrey arms passed this run; buoyancy, seaDrawn, seaLife passed.

- [ ] `test/heliTreeFall.test.js` — the rocket test: still failing (0 branches snapped). Story decision open (PLAN3 HJ).
      Cause: known since HJ (PLAN3 HJ says so): the helicopter hovers at 20 m over an 11 m oak, so the man starts
      about 10 m above the crown and his fall misses every limb by more than his 0.65 m reach (closest 1.32 m).
      The story's choice (where he falls, the tree, what a hard landing breaks) is open; the blades' assertion is
      the second open point.
- [x] `test/buoyancy.test.js` — passed on the 2026-12-19 run.
      Observed: its mooring has a floor only 0.10 m under the water (`bottom` 2.48, water 2.58), so the hull sits
      almost on the bed; the draft is 0.027 m against a 0.03 m lower bound. Needs the mooring's depth or the scene's
      sea bed settled, not a wider bound.
- [x] `test/seaDrawn.test.js` (2) — passed on the 2026-12-19 run.
      Cause: the test dates from 2026-11-20 (3bdbb692), before the shore waves (CX/DL, 2026-12-01). `heightAt` now blends
      the shore wave in water shallower than 0.15 L0 (~16 m; the scene's sea bed is 7-9.6 m deep), so it no longer equals
      the open-sea `waveHeight`; the motor launch heels to 91° at 12.6 s when it reaches the shoaling surf. Decide whether
      the test or the launch's route is to change.
- [x] `test/seaLife.test.js` — passed on the 2026-12-19 run.
- [~] `test/krakenPrey.test.js` — flaky: passed this run, failed earlier; arms margin 1.12 m vs 1.0 m bound.
- [ ] `test/lines.test.js` — cost test flaky: 1.9 ms vs 1.5 ms budget; sometimes passes.

## 2. FEAT-200 — objects and models to files

- [x] Per-model extraction plan: `docs/plans/history/model-extraction.md` (logic held, where it fits in rigging/group/tools/engine, order, blockers). First model extracted 2026-12-20: the climbing gym's hall and exterior as library files (`buildings/climb-gym-hall`, `buildings/climb-gym-exterior`; `scripts/makeClimbGymFile.mjs --check`); `render/climbGym.js` draws them from the files and keeps only the lights, drinks, gear and chalk dust.

- [~] Port, rowing boat, catacombs and furniture pieces as files. (Started 2026-12-19: scoped only; no code changed yet. `node scripts/codeObjects.mjs --check` still passes: 57 match the code, 720 are files. Each of the four needs work the current file form does not cover yet; notes below.)
      - **Port** (`src/models/port.js`, 408 lines): 10 models left, each its own parametric builder with a seed and layout maths — `containerBlock` (bays, rows, tiers, fill, twenty, rowGap, bayGap, reefer, seed), `containerShip`, `crashBarrier`, `lightMast`, `railWagons`, `roadBridge`, `shipStowage`, `signGantry`, `straddleCarrier`, `terminalBuilding`, `terminalGate`. Drawn/placed by `render/terminal.js` and the port scenes; two baked recipes (`container-20`, `container-40`) in `src/objects/bakedModels.js`. Needs: a maker per kind, its pieces stored once and laid by `src/rig/rigLayout.js` (`=expr`, `when`, scale), seeded variation turned into parameters or layout, voxels from the pieces' meshes (`models/meshVoxels.js`), the terminal to draw the files, then the builders deleted. Spec: separate the seed-free geometry from the per-seed choices first; the container block and the gantry crane are the two with the most layout maths.
      - **stsCrane: done 2026-12-19.** Its numbers are its rig file's `tuning` (cranes.rig.json stsCrane: gauge, span, height, outreach, backreach, clear, travel, lock, unlock, maxTiers, spreaderKg; the `machine` copy is gone) and `harbour/terminal.js` reads them there. Its object file `machines/harbour/sts-crane` is made from its parameters by `scripts/makeCraneFile.mjs` (`--check` holds its 988 triangles, regions, pieces and rig to the stored file; `--gauge=…` writes a crane at other numbers): the old builder at REV `393c072e`, its rig tuning's shape numbers and the pose parameters; the trolley cab's glass pane as the file had it. The code builder `stsCrane` is deleted from `models/port.js` (and from `PORT_MODELS`, the editor's palette and the scenes test): the file is the source. Left for the crane: its pose parameters' list (trolley, lift, load, liftFloor, colour, seed) is the maker's defaults, not yet the file's `params`; the editor's parameter panel does not read a file's parameters yet.
      - **Rowing boat** (`src/models/rowBoat.js`, 329 lines): 36 params; the hull shape (`rowBoatHull` in `src/sim/buoyancy.js`) is what it floats by, and `render/rowBoatMesh.js` draws the shell, stripe, transom, floorboards and thwarts from it in code (oars, rowlocks, outboard, paddle and spars are already library files from GW). Blocked on the hull file format agreed with the frigate (FEAT-200 "the boats' hulls: their format with the frigate's"): offsets tables as FEAT-206 R3. Also `tools/authoring/lands/island.js` and others call `placeRowBoat` for the islet boats.
      - **Catacombs** (`src/models/catacombs.js`, 329 lines): 13 params (cellsX, cellsZ, cell, width, ossuary, height, ceiling, masonry, torchSpacing, entranceOpen, seed, exitTo, phoenix). The seeded `rng()` picks chambers, ossuary stretches, niches, torches and doors; it returns `prims` plus gameplay data (heaters, spawn, plaques, barrels, portals, ignite, phoenix). Not a fixed shape and not only geometry: the layout rules do not yet express the seeded picks, and the points belong in the rig/layout points (FEAT-206 R3). Needs a decision: fixed example file(s) at one seed, or layout rules for the seeded parts.
      - **Furniture pieces** (`src/models/furniturePieces.js`, 397 lines): 36 kinds (`PIECE_KINDS`); each piece is rigid-body data (`parts` boxes with material, colour, fill, round; `seats`, `bed`, `light`, `breaks`, `items`), not a mesh. 11 of them already have library files (`furniture/chair` … `furniture/table-lamp`, `src/objects/fileObjects.js`). The simulation (`src/sim/furniture.js`), `src/world/gen/city/furnish.js`, `src/models/buildingFile.js` (`buildingFurniture`), `voxelizer.js` and `voyage.js` read the catalogue synchronously at build time, everywhere; `render/furniture.js` draws the boxes. Needs the synchronous file reader that the kit data also waits for (FEAT-200: "a way for the simulation to read files without waiting") and a per-kind file carrying the body data, not only the drawn mesh.
- [ ] Audit of src/models (2026-12-19): 171 files. 25 read their files already (buildingFile, voxelizer, meshVoxels,
      modelLibrary, index, buildingDesign, villageHouseDesign/villageHouse, cityBuilding/Design, officeBlock/Design,
      furnishedHouse/Design, house/Generator, smithy, temple, church, mill, deck, docks, villageProp, carrier, port (in
      part), statue). 22 hold no geometry (terrain tools, zones, hitZones, util, furniturePieces data, …). About 120
      still build prims or meshes in code. Those of a kind's shape are FEAT-200 work (one maker each, held to the old
      builder, the builder deleted); the others are not: helpers stay; trees, plants and the climbing rock stay
      procedural (user's decision; revised 2026-12-19: the trees, the hedges and the climbing boulder are objects the
      editor sprays in a scene, so they are object library files, not code — done, see the src/objects audit below;
      their old builders in models/tree.js, climbRock.js still draw the world's terrain until that is converted); the land and terrain (terrain.js, fantasyIsland.js LANDS, portCoast.js, archipelago,
      dunes, island, beach, reef, seaRocks, wreckCoast) are FEAT-205 E world data, not objects. Checked, still geometry
      in code: furniture and loose props (chair, couch, fence, brazier, candle, candelabra, window, clothesline,
      woodPile, crate, sideTable, gasCylinder, metalBar, torch, deadWood, boulder, rope, spiderWeb, spikeStrip,
      trainingDummy, rangeTarget, gunRest, alarm, floodLight, phoenixPerch, wall, furniture, livingRoom); street and
      place models (castle, hallway, cryptChapel, greatHall, castleCourt, cenote, fairground, droneCamp,
      riverCamp, militaryBase, solarPark, waterWorks, surveillance, spaceship, islandFall, campIsland); vehicles and
      ships (car, tank, motorcycle, rocketTruck, frigate, shipSection, navalLauncher, seaColossus, clothWorks,
      catapult); the four big ones above (port, rowBoat, catacombs, furniturePieces). The scan objects and the files'
      own pieces are already files.
- [ ] The 18 voxel models as files (inside the audit above).
- [ ] Small fixed objects as files: containers, candle, spike strip, window, clothesline, drone desk, jammer (inside
      the audit above).
- [x] The bronze brazier (models/brazier.js) a file with its parameters: props/lights/bronze-brazier, its legs and
      bowl laid by its layout for height and radius, its heater point; scripts/makeBrazierFile.mjs `--check`; the
      builder's prims deleted (2026-12-22, PLAN3 HN 8).
- [x] Audit of src/objects (done 2026-12-19): every one of the 241 example recipes is a file now. The 57 made by code
      were held to their stored files first (`codeObjects.mjs --check`: all 57 matched), then their recipes `file: true`
      went into objects/fileObjects.js FILE_OBJECT_RECIPES and the code recipes went: `objects/bakedModels.js` deleted,
      BAKED_RECIPES cut from `objects/bakedObjects.js` (bakeObject stays for buildingDesign). `codeObjects.mjs --check`
      now: 0 match the code, 777 are files (whole). The 57: `ships/ships/frigate` (her flags her looks; objects/
      shipObject.js stays only for tests), 28 nature objects (25 trees, 2 hedges, the climbing boulder; user's decision:
      the editor sprays them in a scene, so files — the recipes still built them from models/tree.js, treeKinds.js,
      climbRock.js), 28 props/buildings (dead log, dead stump, boulder, gas burner, candle, metal bar, gas cylinder,
      spike strip, the two range targets, gun rest, training dummy, film camera, side table, clothesline, curtain,
      garden fountain, window, the two wall segments, wood pile, city shop/house/apartments, operator desk, jammer, the
      two containers). Left: the world still draws those trees/props with its old builders (models/*.js, render/*), so
      their source code is not deleted yet. Survey 2026-12-19: the old builders are not only drawing; the simulation
      uses their prims and functions (voxels and burn/break data from models/crate.js, woodPile.js; cloth from
      clothesline.js garmentShape; tyre hazards and holds from spikeStrip.js, climbRock.js; SDF faces from climbRock;
      tree shape, bark, fire and wind from tree.js; ship layout and rig from frigate.js). The file has one fixed shape,
      the world's placements have parameters and seeds. So a domain moves in steps: (1) the sim/build reads the object
      file (params from the file, per-placement scale/seed through the file's params or rig layout), (2) the renderer
      draws the file with render/objectFiles.js objectModel/pieceGeometry, (3) the old builder is deleted. Order by
      size: frigate, trees (with tree detail and fire), hedges, climbing boulder (AI holds stay from the file's mesh or a
      hold list), then the small props; `objects/creatures.js` is not a recipe (its cards build a user object from
      a creature's figure); the 45 creature folders are files. Left for creatures: posing and rigs (FEAT-208).
- [ ] Carrier: the jet, and the area below its deck (stay in code).
- [ ] Village: the landing and cobbles (stay in code).
- [ ] Kit: shields, armour, footwear, helmets, scabbard, belt and harness.
- [ ] The swords the rig draws.
- [ ] Kit data figures use: first needs a way for the simulation to read files without waiting.
- [ ] Render geometry sweep: 156 of 248 render files still build shapes in code.
- [x] Village prop placements: remove the `seed` the 48 placements no longer use. (2026-12-19: removed from aviary 2,
      beeMeadow 3, petYard 1, fantasy 21, intro 21; the files read the same otherwise.)
- [ ] Fire behaviour: compare more than the crate.

## 3. Decisions recorded

- [x] Trees, plants and the climbing rock stay procedural (user's decision, 2026-12-19). The climbing
      rock and its gym walls are a generated region of the library object `nature/rocks/climb-rock`
      (part `object / Rock`, `gen: { kind: 'climbFace' }`, src/objects/procedural.js; 2026-12-20), not
      coded geometry in a renderer; the gym is placed by the scene files.
- [x] Behaviour of furniture, catacombs and boats goes through the rig (user's decision, 2026-12-19): a portal that
      moves a man, a seat that holds him, a heater that burns while lit, are rig events (triggers and actions), not model
      code. A locked gate is part story script (the key check cue) and part rig (the gate's opening animation). Missing:
      actions that move or seat an agent and that light or heat a thing, and the rig points for portal, seat and heater.
      Geometry from parameters: the editor computes it and stores the result as an object file; the engine loads the file
      (user's decision, 2026-12-19).
- [ ] The climbing rock becomes a surface tool in the editor (not started).

## 4. FEAT-205 — scenes from files

- [ ] The Fantasy island's land as data.
- [ ] The submarine and frigate layouts.
- [ ] Two leftover flag checks.
- [ ] Port City's place frames are stored twice; the height disagrees (29 vs 32) — make one source.

## 5. City

- [ ] The city's building files total 15.8 MB — reduce.
- [ ] Port City's scene file grew to 2.25 MB because each building's furniture is stored twice.
- [ ] City zones build 1.6× slower from files once cached.
- [ ] The houses' 0.2 m inner walls are lost at that voxel size.
- [ ] A city placed in the editor still runs the generator.

## 6. Creatures (FEAT-208)

- [x] Insects and fish schools as painted terrain regions (part d). (2026-12-23: the Terrain mode's 🦋 Swarm brush, models/swarmPaint.js, render/swarms.js; PLAN3 HM 16. Left: an assistant tool for it; fireflies.)
- [ ] The kraken's shadow does not follow the curl squeeze.
- [x] A creature's stand-in in the Rig still shows "Soldier 1" in the side panel. (2026-12-19: rig/stage.js syncStandIn sets the row: the stand-in's name from its agent or CREATURE_STAND_INS label, state 'stand-in'; back to the soldier when the stand-in is cleared. Not viewed in a browser.)
- [ ] Readiness: the reef and the harbour report ready before all their files are in.

## 7. Features plan status to check

- [x] FEAT-206: marked open, but the rig-tuning work (HH) did most of it — check the status. (Checked 2026-12-19:
      HH did the engine pieces — R1 `tuning`, R2 the rig index, R3 `layout`; the domains' tables and layouts are still in
      code, and R4 (richer events) and R5 (munitions) are not started. Status in features-plan.md set to in progress,
      citing HH.)
- [~] P0: 14 in progress, 7 done, none open. See features-plan.md for the list.
- [~] P1: 5 open (FEAT-1, 166, 169, 143, 152); 2 in progress (FEAT-165, 207); 9 done.
- [ ] P3 parked: FEAT-209 (church fire and torches at a coarse voxel size), FEAT-210 (Fantasy world's load time: 34–187 s, needs a breakdown).
- [ ] P2/P3 long tail (about 35 items, P2 listed in the features plan).

## 8. Vehicles: HUD layout and button mappings editor (open)

- [x] Add a new top-bar module `vehicles` ("🚗 Vehicles") in `src/editor/topBar.js` (MODULES entry, moduleOf mapping) and wire it in `src/editor/editor.js` (STAGE_MODES, mountStage, setMode, buildUi, showVehicleSelection, setVehicle, vehiclesMenu, toggleMenu).
- [x] New stage page `src/editor/vehiclePage.js`: list vehicles grouped (Land/Water/Air), edit HUD layout (align, bottom, size, colours) with a live preview, edit button mappings (per-vehicle actions with key capture and swap), persisted in `localStorage` under `fireSim.rideLayouts`.
- [x] Finish the second-pass ride edits: `makeHud(theme, this.keyset)` and `keys = remapKeys(this.keyset, keys)` at the top of each ride's `update` (carDrive.js done; bikeRide.js, boatRow.js, heliFlight.js, flight.js, horseRide.js, subHelm.js still need it), plus `keysetLine`/`rideKeyName` usage and `makeHud('air','chute')` in flight.js eject.
- [x] Update `test/topBar.test.js` and `test/groups.test.js` module lists to include `vehicles`.
- [ ] Add a ride-layout test.
- [ ] Car direction-indicator and fog lights (added 2026-12-21): verify in browser; consider auto-cancel of indicators, separate front/rear fog toggles, and beams for fog lights.

## 9. Player weapons HUD (requirements to implement)

- [ ] Show the player's current weapon and its remaining ammunition on the HUD (rifle, pistol, etc.).
- [ ] Show a weapon list and allow switching weapons from the HUD (keys 1..n and on-screen buttons).
- [ ] Show reload state and ammo count for each weapon carried.
- [ ] Add a HUD layout editor entry for the player (align, bottom, size, colours) like vehicles, persisted in `localStorage` under `fireSim.playerHud`.
- [ ] Editor page lists weapons, maps keys per weapon, and previews the HUD.
- [ ] Rides and walk mode read the mapped keys and the HUD style.
