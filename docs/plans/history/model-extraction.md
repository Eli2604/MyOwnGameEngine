# Model extraction from code: remaining work (2026-12-20)

This page lists the models still built in code (FEAT-200) and, for each, what logic it holds and
where that logic should fit after extraction: rigging (rig file tuning, events, layout points),
group (scene/group placement), tools (maker scripts, editor params, voxelizer, file reader),
or engine (stays in code). It is the working order for "extract the models from code one by one".

Status key: `[ ]` open · `[~]` in progress · `[x]` done.

## How a model is extracted (the 3 steps)

1. The sim/build reads the object file (params from the file; per-placement seed/scale through the
   file's params or rig layout).
2. The renderer draws the file with `render/objectFiles.js` (`objectModel`, `pieceGeometry`).
3. The old builder is deleted from `src/models/`.

A model's sim data (prims, ignite, heaters, portals, seats, spawn, barrels, tyre hazards, holds,
SDF, cloth) does not move into the file as mesh data; it stays in code or moves to the rig
(events, layout points). Geometry only moves.

## Where logic fits

- **Rigging** (`src/rig/rigFiles.js`, `rigTuning.js`, `rigLayout.js`, `rigRoutines.js`):
  constant tables → `tuning`; behaviour (portal moves a man, seat holds him, heater burns) →
  rig events (triggers + actions); named points (ignite, seats, portals, spawn, heaters, lookouts,
  mill wheel, hull offsets) → layout points (R3). Munitions (R5) for ship/tank guns.
- **Group** (`models/composite.js` `group`/`place`, village props one file per kind with layout,
  creature stand-ins): scene placement and formation; per-placement seed variety becomes a few
  parameters in the scene (HN).
- **Tools**: maker scripts (`scripts/makeCraneFile.mjs` pattern) compute geometry once and store
  the file; the editor's parameter panel and the assistant read params from the file (not
  `MODELS[type].params`); the voxelizer turns a file's mesh into voxels; a synchronous file
  reader (still missing) lets the sim read files at build time (furniture pieces, kit data).
- **Engine** (stays): sim stepping, walk, voyage, rail runtime, city runtime, cinema, film.

## 1. The four big ones (start here)

- [ ] **Port** (`src/models/port.js`, 408 lines): 10 models left — `containerBlock` (bays, rows,
  tiers, fill, twenty, rowGap, bayGap, reefer, seed), `containerShip`, `crashBarrier`,
  `lightMast`, `railWagons`, `roadBridge`, `shipStowage`, `signGantry`, `straddleCarrier`,
  `terminalBuilding`, `terminalGate`. Each its own parametric builder with seed and layout maths.
  Drawn/placed by `render/terminal.js`. Two baked recipes (`container-20`, `container-40`).
  Fit: geometry → maker per kind + stored pieces laid by `rigLayout.js`; seeded variation → params
  or layout; voxels from pieces' meshes (`meshVoxels.js`); terminal draws the files. The crane is
  done (`machines/harbour/sts-crane`, `makeCraneFile.mjs --check`). Blocker: container block and
  gantry have the most layout maths; needs the terminal to draw files.
- [ ] **Rowing boat** (`src/models/rowBoat.js`, 329 lines): 36 params. Hull shape
  (`rowBoatHull` in `src/sim/buoyancy.js`) is what it floats by; `render/rowBoatMesh.js` draws
  the shell, stripe, transom, floorboards, thwarts from it in code (oars, rowlocks, outboard,
  paddle, spars already files). Fit: hull format must agree with the frigate's (FEAT-200 "boats'
  hulls: their format with the frigate's"): offsets tables as FEAT-206 R3. Also `tools/authoring/lands/island.js`
  and others call `placeRowBoat`. Blocker: hull file format not agreed.
- [ ] **Catacombs** (`src/models/catacombs.js`, 329 lines): 13 params (cellsX, cellsZ, cell,
  width, ossuary, height, ceiling, masonry, torchSpacing, entranceOpen, seed, exitTo, phoenix).
  Seeded `rng()` picks chambers, ossuary stretches, niches, torches, doors; returns `prims` plus
  gameplay data (heaters, spawn, plaques, barrels, portals, ignite, phoenix). Fit: layout rules for
  the seeded parts, or fixed example files at one seed; the points belong in rig layout points
  (FEAT-206 R3). Behaviour (portal moves a man, heater burns) → rig events. Blocker: decision
  fixed file(s) vs seeded layout rules.
- [ ] **Furniture pieces** (`src/models/furniturePieces.js`, 397 lines): 36 kinds
  (`PIECE_KINDS`); each piece is rigid-body data (parts boxes with material, colour, fill, round;
  seats, bed, light, breaks, items), not a mesh. 11 already have files (`furniture/chair` …
  `furniture/table-lamp`). Fit: a per-kind file carrying body data (not only the drawn mesh); the
  sim reads them synchronously (needs the synchronous file reader); `src/sim/furniture.js`,
  `src/world/gen/city/furnish.js`, `src/models/buildingFile.js` (`buildingFurniture`), `voxelizer.js`,
  `voyage.js` read the catalogue synchronously at build time. Blocker: synchronous file reader.

## 2. Furniture and loose props (geometry in code; sim uses prims/burn/break)

chair, couch, fence, brazier, candle, candelabra, window, clothesline, woodPile, crate, sideTable,
gasCylinder, metalBar, torch, deadWood, boulder, rope, spiderWeb, spikeStrip, trainingDummy,
rangeTarget, gunRest, alarm, floodLight, phoenixPerch, wall, furniture, livingRoom.

Done 2026-12-22: brazier (props/lights/bronze-brazier with its pieces and parameters, models/brazier.js reads it:
scripts/makeBrazierFile.mjs; PLAN3 HN 8) — the pattern for the rest of this list.

Fit: geometry → object files (most already are files: dead-log, dead-stump, boulder, burner,
candle, metal-bar, gas-cylinder, spike-strip, range-target, range-target-wood, gun-rest,
training-dummy, clothesline, curtain, window, wall-segment, wall-razor, wood-pile, side-table).
Sim data (ignite, heaters, tyre hazards, holds, SDF, cloth shape) stays in code or moves to rig
events/layout. Renderers draw the files (`render/torches.js`, `render/tyres.js`, `render/windows.js`,
etc.). Blocker: per-domain renderers still draw from code builders; seed variation (boulder seed,
tree seed) needs params or layout.

## 3. Street and place models (world/place data, mostly SCENE)

castle, hallway, cryptChapel, greatHall, castleCourt, cenote, fairground, droneCamp,
riverCamp, militaryBase, solarPark, waterWorks, surveillance, spaceship, islandFall, campIsland.

Fit: these are places/worlds, not objects. Their geometry is FEAT-200 (files), but their layout
and behaviour belong to scenes (FEAT-205) and rigs (FEAT-206): named points (doors, seats,
heaters, lookouts) → rig layout; behaviour (drawbridge, gate) → rig events. Blocker: scenes still
made from code for several; land height functions stay in models/ for E.

- [x] **climbGym** (done 2026-12-20): its geometry is library files, `buildings/climb-gym-hall`
  (the hall inside: Hall, Mats, Rooms, Training, Bar, City, Lights pieces) and
  `buildings/climb-gym-exterior` (Cladding, Glass front, Sign), made by `scripts/makeClimbGymFile.mjs`
  from the old `render/climbGym.js` drawing and drawn from the files (`render/climbGym.js`
  `ClimbGymDrawing` keeps only the real lights, the drinks, the climbers' gear and the chalk dust).
  The scene places the gym and its walls (portCity.scene.json zone `climbGym`, `climbGym.scene.json`);
  the old coded place builder (`gymPlace`, `wallAt` in `models/climbGym.js`) is deleted.
  Left as procedural by the user's decision: the climbing rock and its gym walls
  (`render/climbRock.js`, `render/climbGymWall.js`), and the route overlay (`render/climbRoute.js`).
  A procedural region is part of a library object file now (`src/objects/procedural.js`): a part's
  `gen: { kind }` tells the drawer (`render/objectFiles.js` `objectModel`) to let the generator make
  that region instead of drawing its stored mesh. `nature/rocks/climb-rock` part `object / Rock` has
  `gen: { kind: 'climbFace' }` and the rock's `params`; both a natural rock and a gym's wall
  (`surface: 'gym'`) are that one file, placed with their own params. `render/climbRock.js`
  registers the generator `climbFace` and draws every rock from the file.

## 4. Vehicles and ships (geometry + rig tables)

car, tank, motorcycle, rocketTruck, frigate, shipSection, navalLauncher, seaColossus, clothWorks,
catapult.

Fit: geometry → object files (jet, carrier deck already files; frigate file exists but world still
draws from `models/frigate.js` + `render/frigate.js`). Behaviour tables (TORPEDO, SUB_SIM, TANK,
BIKES, SPIDER, …) → rig `tuning` (R1); rigs discovered from files (R2); hull offsets tables →
layout (R3). Frigate splits three ways: layout/tuning → rig, hull/drawing → library object,
sim stays engine. Catapult frame is a VoxelShell over its voxels. Blocker: frigate animated
drawing API is the test contract (`test/frigate.test.js`); full conversion needs a rewrite.

## 5. Creatures (geometry + tuning + posing)

giantSpider, monkeys, apes, dogs, cetaceans, herds, dragon, phoenix.

Fit: geometry → files (done: 45 creature folders, CC0 scans). Tuning tables → rig `tuning`.
Posing/rigs still code (FEAT-208). Insects and fish schools as painted terrain regions (part d)
not started. Creature stand-in label fixed (`rig/stage.js`). Blocker: posing and rigs.

## 6. Land and terrain (stays engine/world data, FEAT-205 E)

terrain.js, fantasyIsland.js LANDS, portCoast, archipelago, dunes, island, beach, reef,
seaRocks, wreckCoast.

Fit: these are world data, not objects. LANDS height functions become a scene heightmap that sea,
ship and voyage code sample (E). The railway's constants are files already. Blocker: engine imports
of scene constants (LANDS, portCoast, rail/plan, docks, LAKESIDE_WINTER).

## 7. Voxel buildings (V)

mill, smithy, temple, church, deck, village house, furnished house, office block, city buildings
(already files made by `scripts/makeBuildingFiles.mjs`).

Fit: each part (roof, rafters, frame, infill, floors, windows, doors, chimney, stairs) its own
sim material, voxelized per part; repeated pieces stored once and placed by a layout table (R3).
Named points (ignite, seats, portals, spawn, heaters, lookouts, mill wheel) → rig layout, not a
separate field. Parametric house (models/house.js) becomes a generator in the editor (option c).
Blocker: mill, smithy, temple next (PLAN3 HI).

## 8. The 18 voxel models

(inside the audit above; geometry in code turned into voxels.)

Fit: same as voxel buildings — files + voxelizer. Blocker: per-model conversion.

## 9. Small fixed objects (already files)

containers, candle, spike strip, window, clothesline, drone desk, jammer.

Fit: geometry → files (done). Sim data (tyre hazards, holds, SDF, ignite, heaters) stays in code
or moves to rig. Renderers draw files. Blocker: renderers still use builders.

## Extraction order (one by one)

1. Furniture and loose props (pure geometry, files exist): chair, couch, fence, brazier, candle,
   candelabra, window, clothesline, woodPile, crate, sideTable, gasCylinder, metalBar, torch,
   deadWood, boulder, rope, spiderWeb, spikeStrip, trainingDummy, rangeTarget, gunRest, alarm,
   floodLight, phoenixPerch, wall, livingRoom. (Start with the ones whose renderers are simplest.)
2. Voxel buildings next: mill, smithy, temple (PLAN3 HI), then church, deck, village house,
   furnished house, office block, city buildings.
3. Vehicles: car, tank (owns R5), motorcycle, rocketTruck, navalLauncher, catapult (frame already
   VoxelShell), seaColossus, clothWorks.
4. Ships: frigate (last; needs animated drawing rewrite), shipSection, rowBoat (needs hull format).
5. The big four: port, catacombs, furniturePieces (needs sync reader), rowBoat.
6. Creatures: posing/rigs (FEAT-208); insects/fish regions (part d).
7. Land/terrain: heightmap (FEAT-205 E).

## What stays in code (not extracted)

- Engine: sim stepping, walk, voyage, rail runtime, city runtime, cinema, film directors.
- Helpers: `models/util.js`, `meshTools.js`, `meshVoxels.js`, `modelLibrary.js`, `index.js`.
- Terrain tools, zones, hitZones.
- `models/furniturePieces.js` data stays until the sync reader exists (then per-kind files).

## Blockers

- Synchronous file reader for the sim (furniture pieces, kit data).
- Hull file format agreed with the frigate (rowing boat).
- Seeded layout rules or fixed example files (catacombs).
- Per-placement parameter/seed system for files (crane pose params not yet in file `params`;
  editor parameter panel does not read file params).
- Animated drawing API rewrite (frigate).
- Renderers still draw from code builders (per domain).

## This session (2026-12-20)

One model was extracted: the climbing gym's hall and exterior (`buildings/climb-gym-hall`,
`buildings/climb-gym-exterior`; `scripts/makeClimbGymFile.mjs` with `--check`; section 3). Its walls
and the climbing rocks stay procedural, as a generated region of the library object
`nature/rocks/climb-rock` (`src/objects/procedural.js`; the entry's part `gen: { kind: 'climbFace' }`
and `params`); the gym is placed by the scene files, not by code. The other
conversions need per-model maker scripts plus renderer and sim changes that are scoped but not
executed. This document records the remaining work, the logic each model holds, where it fits
(rigging, group, tools, engine), and the order. The next ones follow the crane pattern
(`scripts/makeCraneFile.mjs`), each with a `--check` that holds it to the stored file.
