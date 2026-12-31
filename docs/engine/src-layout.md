# Where the code lives: the src/ layout (target)

The target layout of src/ by subsystem, and the file-by-file table of where each file of today's "area" folders goes. Agreed with the user on 2026-12-23 (from a read-only audit of plan-humans-world @ 3ae5b2ac); the work is [FEAT-234](../plans/PLAN.md#feat-234). As files move, this page is updated: a row moved is ticked in its table's last column (where it is now); a row whose split or merge is done is gone.

Legend: **E** generic engine code (where it goes) · **C** content of one thing (what file it becomes; what generic code stays) · **M** mixed (how to split) · **D** duplicate (of what; merge how).
File kinds used: *scene* (public/examples/scenes), *rig* (public/examples/rigs/*.rig.json: `tuning`, `layout`, `events`/routines, `munitions`, proposed `controls`, `orders`, `machine`), *object* (public/library/objects/<id>/entry.json), *agent* / *group* / *story* (public/examples/agents|groups|stories). Two small additions proposed: a scene `services` section (lines, stops, timetables) and a library `rules/` folder (city rules, furnishing rules, factions, film styles, weathers).

## 0. What the audit found (short)

- 790 files in src (render 254 and models 178 not detailed). The "area" folders hold ~37.6k lines: ship 13.5k, walk 8.6k, city 7.9k, sub 2.7k, voyage 2.5k, rail 2.4k (+ harbour 1.05k, being moved now; camp 0.66k).
- They are not all content. Roughly: **city/** is mostly a generic seeded city generator + urban life (rules already in files/rules/cityRules.json); **walk/** is the player controller (generic) with seven duplicate ride controllers and a jet flight model inside it; **ship/** is a generic sailing-vessel stack (sails, rigging, anchors, guns, crew, hull dynamics) welded to one frigate (frigateLayout, sailDemo, shipyard, nations); **sub/** is the same pattern for one submarine, half-copying ship/; **voyage/** and **rail/** are two scheduled-service engines (plus city/traffic's buses: a third) with one scene's routes, timetables and dialogue baked in; **camp/** is one page; **groups/** is an editor module.
- A plug-in pattern already exists and works: `sim/worldSteps.js onWorldStep(slot, name, fn)` (ENG-134; vehicles/ship/register.js registers the frigates/yards), `rig/rigTuning.js tuned('kind#rig')` (55 files read numbers from rig files), `rig/rigLayout.js`, `rig/munitions.js`, filmScript action registration. The proposal uses those, it does not invent new mechanisms.
- Layering leaks found: `world/transport/rail/plan.js` imports `public/examples/scenes/portCity/railway.json` at module load (engine imports a scene); `world/transport/sea/voyages.js` imports `LANDS` from models/fantasyIsland.js (fixed by WP-LANDDATA: the land's heightmap through files/landMaps.js); `world/transport/rail/line.js` imports models/portCoast.js constants (fixed by WP-LANDDATA: the line is the scene's, files/railLines.js); `world/gen/city/layout.js` imports world/transport/rail/plan.js; `sim/lines.js` imports render/quality.js; `sim/cloth.js` imports models/clothesline.js (fixed by WP-MODELFILES6B: a garment's pieces sim/laundry.js); `sim/kraken.js PREY` is monkey-patched by vehicles/ship/register.js; `sub/*` imports ship/ internals (hullDynamics mulv, frigateWorld floorAt, nations, battle.visibility); `cinema/films.js` imports two scene files by path.

## 1. Target layout (by subsystem; mirrors docs/engine's sections)

```
src/
  app/        main.js (split: boot, scene load, play menu), skyGui.js, stageFonts.js, style.css
  files/      readers of every data kind (runtime never imports editor/): scenes, rigs, library objects,
              agents/groups/stories, project, rules/ (new); sceneFile, sceneKeys, project (✓ WP-EDITORSPLIT), libraryFiles (✓ WP-EDITORSPLIT2); what
              project, objects/library*, fileObjects, figureFile/Cache, rig/rigFiles, rigItems, render/objectFiles do
  sim/        the voxel simulation core (simulation, createSimulation, world, materials, rng, ids, clock, events,
              snapshot, bake, prebuild, worldSteps, gpu/, raycast, areas, contact, impact, blast*, explosions,
              collapse, fragments, ballistics, projectiles, …)
    sim/env/  fields and nature: air*, gas, oxygen, vacuum, stirrers, water*, runoff, puddles, ice, snow*, sand,
              mud, dust*, ground*, foliage, trees*, undergrowth, trails, weather*, wind*, clouds, sky, nightSky,
              stars, aurora, eclipses, lightning, hail, seaState, swells, waveSpray, waterWake, hullSpray, tornado,
              quake, tsunami, volcano, meteors, geothermal, gravity, timeZones
  physics/    rigid bodies (as now) + floating/ (ONE hull-in-water model: cells from hull lines, foils, tanks)
  vehicles/   one folder a vehicle, holding all that is that vehicle's own (its sim, layout, parts, damage, weapons):
              ship/ (the frigate: frigate*.js, rigging, sails, anchors, fire, machine, parts, stations, damage, cannon,
              register) · sub/ (layout, sim, world, torpedo) · train/ (dynamics, train, trainData, aboard) · next
              (SL-1c, table in §4): car/ · tank/ · bike/ · boat/ · heli/ · jet/
              core/ only what every vehicle shares (boardClip; aboard, stations, fire, damage: FEAT-245; later the vehicle world, adapters,
              occupants, controls, decks-as-walk-boxes, gear, forces, mirrors; weapons/ for a gun mounted on several
              vehicles: tank gun, mounted guns, rockets, launchers, if they are not one vehicle's)
              — each vehicle = its rig file + these components
  (no top-level weapons/: a vehicle's gun is the vehicle's (ship/cannon.js, sub/torpedo.js); what people carry is
   people/kit/ (weapons in hand, the bow, flares) with the objects in the library's kit/weapons; munitions' numbers
   are in the rigs (`munitions`); ordnance, blasts, brass, the catapult stay sim/ or their venue)
  people/     body/ (anatomy, body*, wounds, harm, physiology, groom, cloth, garmentFit, senses)
              figure/ (today's operator/: rig, sculpt, face, hair, garments, shaders)
              kit/ (loadout, agentKit, attachments, weapons-in-hand, recoil, sway, flashlight; outfits.js: outfits
                    read from the library's kit/outfits/ objects — the first file here, SL-1b)
              skills/ (skills, squadSkills, training, experience, archetypes, human, agents)
  ai/         behaviour only: perception/, combat/, squad/, movement/, magic/, crews/ (stations, machineOps,
              crewSkills, ONE vessel/vehicle crew), commanders/ (ONE captain AI: ship, sub, heli, tank, jets;
              sailing master; car driver; pursuit)
  creatures/  animals, herds, dogs, apes, monkeys, insects, fish, sea life, cetaceans, kraken, spider, dragon*,
              phoenix (behaviour + their sim; numbers in their rigs)
  world/      gen/city/ (generator),
              transport/<system>/ what the vehicles run on, the same shape for each system: its network (line, route,
                plan), its service (timetable, runs) and its passengers —
                rail/ (line, route, plan, timetable, trains, riders) · sea/ (route, voyages, ships, ashore, spots,
                shipyard) · port/ (terminal: the container terminal) · air/ (airports and flights);
                routes/ the shared route and service model and the road traffic (WP-TRAFFIC2): routes.js (the one
                route record), routing.js (the routing pane's model), schedule.js, service.js, cityBus.js; flow.js,
                flowSpec.js, turnAt.js, densityScale.js (traffic on the routes), traffic.js (the city's own cars on
                that model), roadTrafficHook.js (the pane's road traffic)
              life/ (population, crowd, emergency services), venues/ (place routines until rig routines
              carry them), fixtures (doors, gates, windows, alarms, lights, power, furniture, surveil)
  player/     today's walk/: walker, arms, view/, ONE seat controller, climb, interact
  story/      story engine, dialogue, templates (lines with {vars}), talk-near
  cinema/     film engine (content out)
  logic/ audio/ ui/ render/ models/ objects/ rig/   as now, minus what moves (below)
  editor/     + groups/ (src/groups), objects/ (Objects module UI), rig/ (Rig module UI), story/ (Story UI)
```

**Why vehicles/ and world/transport/ (the user's review, 2026-12-23, SL-1b).** A vehicle is a thing that moves (the frigate, the
submarine, the train, a car); a transport system is what vehicles run on and the service run on it (the railway: its line,
routes, timetable and riders; the sea: its routes, voyages and the yard). So the train is under vehicles/train/ and the
railway under world/transport/rail/; the ship under vehicles/ship/ and her voyages under world/transport/sea/. SL-1 had
split them by kind (vehicles/water, vehicles/rail, world/routes, world/services: a catch-all of timetables, the
shipyard, the terminal and clothes); now each vehicle's files are in one folder and each system's in one folder.
**For the sea-route feature** (voyages drawn as polylines over the sea in the terrain editor, as railways are): rail/line.js
+ rail/route.js and sea/route.js are the two halves of one thing — a polyline route over the world with stops, legs
and a speed limit, drawn in the terrain editor and saved in the scene. A shared world/transport/core/ (a route graph:
polylines, stops, legs, the editor's drawing and its scene key; and the one service engine of SL-C: timetable, runs,
passengers) is the obvious next piece; rail/ and sea/ then keep only what differs (track, signals and blocks; the
sea's planner round the land and the weather). Built by WP-TR (FEAT-236 SR2, FEAT-238 RT1–RT2) at the top of
world/transport/, then (WP-TRAFFIC2, the user 2026-12-23: "traffic.js and roadTrafficHook.js seem to more logically fit
underneath a src/world/transport/routes where also the routes, routing and schedule and service js files would fit")
in world/transport/routes/: routes.js (the one route record, its stops, snapping), routing.js, schedule.js (lines,
schedules, keepToTime), service.js (the runtime), cityBus.js (the city's bus on a timetable), and the road traffic
(flow.js, flowSpec.js, turnAt.js, densityScale.js, roadTrafficHook.js, traffic.js: the city's cars); rail/timetable.js
and sea/voyages.js read their departures and keep to time through it ([routes, stations and services](world/transport.md));
air/, rail/, sea/ and port/ are the systems that use the routes. The move: scripts/moves/traffic2-routes.json.

Rules the layout enforces (a test can check them): `sim/`, `physics/` import nothing from render/, models/, editor/, ui/ or a content path; `files/` is the only module that knows public/ paths; `src/main.js` imports nothing from editor/, with no exception (the user's rule, 2026-12-30): the scenes by key and their file formats are `files/sceneKeys.js`, `files/sceneFile.js`, `files/project.js`, and the Editor (Play / Edit world / Rig) is loaded by `import('./editor/editor.js')` (WP-EDITORSPLIT); a game page (`<html data-game>`) or `?play=1` loads no editor/ module at all: Play's own scene opening, scene list, mode bar and movie director are `ui/playShell.js`'s, and on `?play=1` the editor is loaded the first time it is asked for (another mode, File › Open, a project file in the link: main.js openEditor; WP-EDITORSPLIT2, test/gameEntry.test.js); no runtime module imports editor/ either (the 19 exceptions went with WP-EDITORSPLIT2: the model library's store `objects/modelStore.js`, the Rig's panels `rig/animations.js`, `rig/animEditor.js`, `rig/clipEditor.js`, `rig/skillTree.js`, `rig/soundtrackPanel.js`, the helper servers' settings `ui/helperConfig.js`, the library files `files/libraryFiles.js`; 📦 Objects' pictures given by the editor, objects/stage.js `renderThumb`); no engine module names one scene, ship, place or person; content reaches the engine only through files and registries (worldSteps, film actions, rig events).

Names kept on purpose: `sim/`, `ai/`, `render/`, `models/`, `rig/`, `objects/` stay (sim has 396 test importers, render 211, models 202, ai 194, rig 103); things move *out* of them rather than renaming them.

## 2. File-by-file table

### ship/ (13.5k) → vehicles/ship, ai/crews, ai/commanders, physics/floating, world/transport/sea
| file | cls | to / how | now (SL-1: moved whole) |
|---|---|---|---|
| anchors.js | E | vehicles/ship/anchors.js (any vessel; numbers already rig `tuning`) | ✓ vehicles/ship/anchors.js |
| battle.js | M+D | aim/lay/visibility/captainOrder → ai/commanders/captain.js, merged with sub/subCaptain (sonar = a sensor plug-in), ai/heliCombat, ai/tankCrew's fire control; BATTLE stays rig `tuning` | ✓ ai/commanders/battle.js |
| crew.js (2584) | M+D | generic crew on a moving deck (tasks, drills, deck nav) → ai/crews/vesselCrew.js on ai/stations + ai/machineOps; merge sub/subCrew, sim/boatCrew; CREW_ORDERS → rig `orders`; pirateLook → agent file | ✓ ai/crews/crew.js |
| crewClips.js | C | CREW_CLIPS, GUN_DRILL_ACTS, CAPSTAN_ACTS → frigate.rig.json routines/clips (+ human clip library); actsBetween → ai/machineOps | ✓ ai/crews/crewClips.js |
| crewGroups.js | C | SHIP_AGENTS, SHIP_CREW_GROUPS → public/examples/groups + agents; crewFromGroup → ai/groups | ✓ ai/crews/crewGroups.js |
| deckRagdoll.js | D | bodies falling on a moving deck: merge with sim/flung + sim/walkBodies → vehicles/core/decks.js | ✓ vehicles/core/deckRagdoll.js; FEAT-245: vehicles/core/aboard.js (the people aboard a moving vehicle: falling, flung; a kind of vehicle's frame by `aboardFrame`), the frigate's decks, rails, stem and stern as its boxes in vehicles/ship/aboard.js |
| frigateDecks.js | C+D | deck outlines → rig `layout.decks`; deckBoxes = sub/subLayout subDeckBoxes = rail/trainData carColliders → one vehicles/core/decks.js walkBoxesOf(layout) | ✓ vehicles/ship/frigateDecks.js |
| frigateLayout.js (996) | C | masts, yards, sails, rigging, pins, guns, capstan, anchors, decks, hatches, crewStations → frigate.rig.json `layout` (generated once by a script, then the file is the source, as makeCraneFile did); halfBreadth/stemX/railY readers → vehicles/water/hullLines.js (D with sub/subLayout lines(), models/carrierLines, physics/rigCore hullPoints, render/frigateHull) | ✓ vehicles/ship/frigateLayout.js |
| frigatePilot.js | E | ai/commanders/sailingMaster.js (any square-rigger); shares a route-follow contract with ai/carDriver and services | ✓ ai/commanders/sailingMaster.js |
| frigateSim.js | M | `class Frigate` → vehicles/water/vessel.js: a vessel assembled from rig components (hull, sails, anchors, guns, tanks); LOD, FLAG_AT → rig | ✓ vehicles/ship/frigateSim.js |
| frigateWorld.js (1485) | M | vessel-in-world (step, add, hits, holes, stash fire, rays) → vehicles/water/vesselWorld.js (merge sub/subWorld); sailDemo, toQuay, berthAtOnce, warpToBerth demos → scene routine / film actions; landOf/floorAt → world queries | ✓ vehicles/ship/frigateWorld.js |
| guns.js | E+D | vehicles/ship/cannon.js (muzzle-loader drill, ball); munition numbers → rig `munitions`; shares weapons/mountedGun with sim/tankGun | ✓ vehicles/ship/cannon.js |
| hullDynamics.js | D | merge with sub/subDynamics + the cell part of sim/buoyancy → physics/floating/hull.js (cells from hull lines, foils list from rig: rudder, planes, keel) | ✓ physics/floating/hullDynamics.js |
| nations.js | C+D | NATIONS → library rules/factions.json (flags, colours, friends); merge ai/sides, ai/vehicleSides → one ai/sides.js reading it | ✓ ai/nations.js; FEAT-243: src/files/rules/factions.json (nations, flags, the armies' sides, relations) read by ai/factions.js, ai/nations.js and ai/sides.js (still under files/rules/, not public/library/rules/) |
| rigging.js, sails.js | E | vehicles/ship/rigging.js, sails.js (sim/lines cloth); sim/boats' own sail model should use sails.js (D, small) | ✓ vehicles/ship/rigging.js, vehicles/ship/sails.js |
| shipDamage.js | M+D | damage state/repair → vehicles/core/damage.js merged with sim/vehicleParts (piece damage); MARKS → rig | ✓ vehicles/ship/damage.js; FEAT-245: vehicles/core/damage.js (any vehicle's soundness, holes, flooding, pumps, repairs, marks; a kind's own parts by `damageKind`; sim/vehicleParts' piece damage merged in), the ship's use in vehicles/ship/damage.js (round shot through her hull, splinters, rudder, rig, masts and sails, her hold and foundering) |
| shipFire.js | E | vehicles/ship/fire.js (or sim fire on moving bodies) | ✓ vehicles/ship/fire.js; FEAT-245: vehicles/core/fire.js (any vehicle's fire aboard: started, spreading, fought, burning her), the ship's use in vehicles/ship/fire.js (burning wads, her rigging, her magazine) |
| shipMachine.js | C | the frigate's control bindings → rig `machine`; code stays ai/machineOps | ✓ vehicles/ship/machine.js |
| shipParts.js | M | PARTS, LOAD_STD → rig; mast loads, cut lines, igniteSail → vehicles/water/parts.js | ✓ vehicles/ship/parts.js |
| shipStations.js | C | → rig `layout.stations` (ai/stations already a generic provider) | ✓ vehicles/ship/stations.js; FEAT-245: vehicles/core/stations.js (any vehicle's stations from her layout: `vehicleStations`, `layoutPosts`), the frigate's (gun crews, lines, capstan, helm, pumps, anchors) in vehicles/ship/stations.js, the sub's through it (ai/crews/subCrew.js) |
| shipyard.js (1454) | M | generic repair job (tasks per damage kind, gang, tools) → world/services/repairYard.js; SHIP_SPOTS, SLIP, TOOLS, SHIRTS → docks rig/scene; captain↔master lines → story conversation | ✓ world/transport/sea/shipyard.js |
| tactics.js (1071) | M | ram, board, abandon, ground, flee → ai/commanders/naval.js; boarding melee via ai/combat (D: placeFighters); SWORD, BOATS, BOAT_STROKE → rig/agent | ✓ ai/commanders/naval.js |
| worldSteps.js | E | stays the vessel module's registration (vehicles/ship/register.js); PREY patching → kraken reads a generic vessel interface | ✓ vehicles/ship/register.js |
| yardTalk.js | D | talk-near UI → story/talkNear.js (same as voyage/crewTalk crewNear + dialogueBox) | ✓ story/yardTalk.js |

### sub/ (2.7k) → vehicles/sub (its torpedo too), ai/crews, ai/commanders, physics/floating
| file | cls | to / how | now (SL-1: moved whole) |
|---|---|---|---|
| subCaptain.js | D | → ai/commanders/captain.js (sonar sensor) | ✓ ai/commanders/subCaptain.js |
| subCrew.js | D | → ai/crews/vesselCrew.js | ✓ ai/crews/subCrew.js |
| subDynamics.js | D | → physics/floating/hull.js (submerged mode) | ✓ physics/floating/subDynamics.js |
| subLayout.js | C | SUB dims, decks, compartments, ladders, hatches, tubes, periscopes → submarine.rig.json `layout` (lines already there); insideHull/outerHalf → hullLines.js; subDeckBoxes → vehicles/core/decks.js | ✓ vehicles/sub/layout.js |
| subSim.js | M | ballast/trim/flooding → vehicles/water/submersible.js (a vessel component; uses buoyancy makeHold) | ✓ vehicles/sub/sim.js |
| subWorld.js | D | → vehicles/water/vesselWorld.js | ✓ vehicles/sub/world.js |
| torpedo.js | E+D | vehicles/sub/torpedo.js; guidance shared with sim/ordnance missiles → weapons/guided.js | ✓ vehicles/sub/torpedo.js |

### voyage/ (2.5k) → world/transport/sea, story, people/kit (+ the library)
| file | cls | to / how | now (SL-1: moved whole) |
|---|---|---|---|
| voyages.js | M+D | the service engine (stops, legs, phases, berths, crews) → world/services/service.js, the same engine as rail/trains+timetable and city/traffic buses; VOYAGE consts → scene `services`; `LANDS` import → scene | ✓ world/transport/sea/voyages.js |
| route.js | E+D | sea route planner → world/transport/sea/route.js on sim/navSearch (D: its own grid A*) and the routeNet model | ✓ world/transport/sea/route.js |
| ships.js | M | ship routes → services (vessel kind); SHIP_NAV → rig | ✓ world/transport/sea/ships.js |
| ashore.js (962) | M | crew at a stop (camp, tavern, cook, eat, douse) → world/services/stopActivities.js; PERIOD, ASHORE, CREW_KIT → agent/group files; openChat lines → story | ✓ world/transport/sea/ashore.js |
| crewTalk.js | C | conversation built in code → a story conversation template file ({next}, {when}, {fare}); filler → story/templates.js; crewNear → story/talkNear.js | ✓ story/crewTalk.js |
| dress.js | C+D | seamanOutfit → agent file outfit (D with city/crowd OUTFITS, operator/garment period outfits) | ✓ deleted (SL-1b): the library object kit/outfits/seaman (its garments: kit/garments/shirt, trousers, scarf, kit/headgear/cap, hat; the colours a seed picks), read by people/kit/outfits.js; the same seamanOutfit(seed, o) |
| spots.js | E | world/transport/sea/spots.js | ✓ world/transport/sea/spots.js |

### rail/ (2.4k) → vehicles/train, world/transport/rail, scene data
| file | cls | to / how | now (SL-1: moved whole) |
|---|---|---|---|
| dynamics.js | E | vehicles/train/dynamics.js (already tuned('train#emu')) | ✓ vehicles/train/dynamics.js |
| trainData.js, train.js | C | cars, seats, doors, colliders → train.rig.json `layout`; readers → vehicles/rail; colliders → vehicles/core/decks.js | ✓ vehicles/train/trainData.js, vehicles/train/train.js |
| aboard.js | E | vehicles/train/aboard.js (walk bodies on a moving car) | ✓ vehicles/train/aboard.js |
| plan.js | C | imports the Port City scene's railway.json at load → the scene loader passes it; stationPlan → world/gen | ✓ world/transport/rail/plan.js |
| line.js | M | imports models/portCoast constants; STATIONS → scene; track geometry → world/routes/track.js | ✓ world/transport/rail/line.js |
| route.js | M | ROUTES east/west hard-coded → scene `services.rail`; overlap/limit → world/routes | ✓ world/transport/rail/route.js |
| timetable.js | M | DAY_DEPS, SETS, PLATFORM, trainNo 6400… → scene `services` timetable; engine → world/transport/rail/timetable.js (shared with voyages, buses) | ✓ world/transport/rail/timetable.js |
| trains.js | M | block reservation, run profiles → world/services/rail.js; RAIL consts, LINE_PLACES {'city','railway','city2'} → scene | ✓ world/transport/rail/trains.js |
| riders.js | D | passengers → world/services/passengers.js (with city/life bus riders, voyage passenger) | ✓ world/transport/rail/riders.js |

### walk/ (8.6k) → player/, vehicles/
| file | cls | to / how | now (SL-1: moved whole) |
|---|---|---|---|
| walk.js (3836) | M | split into player/walker.js (move, body, water, senses), player/interact.js (interact, boards), player/combat.js (strike, melee, gun), player/magic.js (spells: SPELL_ORDER → skill-tree file), player/camera.js (third view, follow) | ✓ player/walk.js |
| carDrive, bikeRide, boatRow, heliFlight, horseRide, subHelm, trainRide | D | seven seat controllers → ONE player/seat.js (board/leave, HUD, key map → `vehicle.controls{}`) + a ~50-line controls adapter per vehicle kind living in vehicles/<kind>/ | ✓ player/carDrive.js, player/bikeRide.js, player/boatRow.js, player/heliFlight.js, player/horseRide.js, player/subHelm.js, player/trainRide.js |
| rideHud.js | M | RIDES keysets → each vehicle's rig `controls`; HUD themes → ui settings; code → ui/rideHud.js | ✓ player/rideHud.js |
| flight.js (1045) | M | jet flight model, damage, space docking → vehicles/air/jet.js (V_LIFT, THRUST, PARTS → jet.rig.json); rockets → weapons/rockets.js; control → player/seat | ✓ player/flight.js |
| boardClip.js | D | → vehicles/core/boarding.js with sim/boarding.js | ✓ vehicles/core/boardClip.js |
| rigOperate.js | E | player/interact.js | ✓ player/rigOperate.js |
| rockClimb.js | E | player/climb.js (FALL_* → human rig) | ✓ player/climb.js |
| arms.js, scopeView.js, viewMode.js | E | player/arms.js, player/view/ | ✓ player/arms.js, player/view/scopeView.js, player/view/viewMode.js |
| viewModel.js | M | E → player/view/viewModel.js; VM_POINTS, ELBOW, SUPPORT, TRIGGER per weapon kind → the kit objects' attach points | ✓ player/view/viewModel.js |

### city/ (7.9k) → world/gen/city, world/life
| file | cls | to / how | now (SL-1: moved whole) |
|---|---|---|---|
| layout.js, plan.js, streets.js, indoor.js, cityPlace.js, cityMake.js | E | world/gen/city/ (seeded generator; rules from files/rules/cityRules.json → files/rules); streets' lane graph D with models/routeNet → a routeNet kind | ✓ world/gen/city/layout.js, world/gen/city/plan.js, world/gen/city/streets.js, world/gen/city/indoor.js, world/gen/city/cityPlace.js, world/gen/city/cityMake.js |
| furnish.js | M | room→furniture rules → rules/furnishing.json; placement code stays | ✓ world/gen/city/furnish.js; its pieces a file since WP-CITYFILES1 (public/library/tables/room-pieces.json, files/roomPieces.js; FEAT-489 stage 1), its rooms' recipes since WP-CITYFILES2 (public/library/tables/room-layouts.json, files/roomLayouts.js; stage 2): the packer |
| cityRig.js | D | building doors on hinges → rig/rigParts (with sim/doors, rig/doors) | ✓ world/gen/city/cityRig.js |
| (models/cityFiles.js's API) | E | world/gen/city (the city's buildings' files: a scene's, read before it is built; the simulation imports it, not models/) | ✓ world/gen/city/cityFiles.js (WP-CITYFILES4, FEAT-489 stage 4); models/cityFiles.js the model file's makers |
| life.js (1705) | M | population/day plans → world/life/population.js; LIFE, BUS, CIVIL_KIT, day-plan schedules by age → role/agent files | ✓ world/life/life.js |
| crowd.js | E | world/life/crowd.js; OUTFITS → agent files | ✓ world/life/crowd.js |
| traffic.js | E+D | world/transport/routes/traffic.js; CAR_KINDS → vehicle rigs; buses and dispatch → world/services; driveCar ↔ ai/carDriver (D) | ✓ world/transport/routes/traffic.js |
| police.js, riot.js | M | generic emergency dispatch → world/life/emergency.js; POLICE, RIOT, SHUTTER → role/group files; CRIME_WORDS → story strings | ✓ world/life/police.js, world/life/riot.js |
| pursuit.js | E | ai/commanders/pursuit.js (PURSUIT → police car rig) | ✓ ai/commanders/pursuit.js |

### the other "area" folders
| file | cls | to / how | now (SL-1: moved whole) |
|---|---|---|---|
| harbour/terminal.js → world/transport/port/terminal.js | C | done by WP-O (its data in the Port city's file and cranes.rig.json; the behaviour only, src/harbour/ deleted) | ✓ world/transport/port/terminal.js (a working yard, next to the repair yard) |
| editor/camp/stage.js | C | the Military camp page (CSS in code, drone desk) → a scene file + the drone sim as a registered module; monitor desk D with sim/surveil monitor wall and render/commandWall → one ui/monitorWall | ✓ editor/camp/stage.js |
| editor/groups/panel.js, stage.js | E | editor/groups/ | ✓ editor/groups/panel.js, editor/groups/stage.js |
| files/rules/cityRules.json, weathers.json | C | → public/library/rules/ (read through files/) | ✓ files/rules/cityRules.json, files/rules/weathers.json |
| files/clips.js | C | → public/library/clips.json (scripts/serve.mjs --dev-save, clips.mjs, clipData.mjs write this path) | ✓ files/clips.js |
| files/publicFiles.js | E | files/ (the reader of public/ JSON) | ✓ files/publicFiles.js |
| files/creatureCoats.js | E | files/ (the creatures' coats, each species' groom presets, read from their 📦 entries: FEAT-275) | ✓ files/creatureCoats.js |
| files/exampleItems.js | E | files/ (the library examples of a kind read by their index: the group presets, the ships' crews, the example stories; FEAT-205) | ✓ files/exampleItems.js |
| files/modelFiles.js | E | files/ (the model files, public/library/models/<model>.json: a model's label, parameters and hooks, read before its importers run: top-level await; FEAT-200 WP-MODELFILES) | ✓ files/modelFiles.js (models/fileModel.js makes them models) |
| files/simFiles.js | E | files/ (the files the simulation reads while it builds a world, in before its importers run: top-level await; FEAT-226) | ✓ files/simFiles.js: public/library/tables/furniture-pieces.json, kit.json, room-pieces.json (files/roomPieces.js, WP-CITYFILES1), room-layouts.json (files/roomLayouts.js, WP-CITYFILES2) |
| models/furniturePieces.js | C | files/ (its pieces a file: public/library/tables/furniture-pieces.json; FEAT-226, FEAT-200 (e)) | ✓ files/furniturePieces.js (sim/furniture.js no longer imports models/) |

### cinema/ (30 files)
| file | cls | to / how |
|---|---|---|
| director, filmDirector, filmScript, filmPlayer, filmStage, filmHold, filmLook, timeline, keyframes, sequence, lens, look, path, rig, aim, followCam, recorder, webmWriter, scriptPlayer, filmRuns | E | stay; path.js shares world/routes' curve |
| cameraGizmo.js | E | editor/ |
| worldActions.js, vesselActions.js | E | action plug-ins; move each next to its subsystem (vehicles/water/filmActions.js…), registered as now |
| films.js | M | kind registry importing intro/office scene files → scene `film.kind`, loaded through files/ |
| filmKinds.js | E | stays: which scenes play a film, the one check (sceneFile.js, assistantScripts.js, films.js; FEAT-205) |
| filmStyles.js | M | style presets → rules/filmStyles.json |
| routeFilm.js | E | stays |
| hallReset.js | D | snapshot/restore of a place → sim/snapshot.js (a partial snapshot) |

### story/ (10)
dialogue, story, runner, agentStatus, objectActions, boardOps: **E** (story/). dialogueBox: **E** ui. storyPage, conversationEditor: **E** → editor/story/. examples.js: **E** ✓ (FEAT-205: the stories are their files, public/examples/stories/, read through files/exampleItems.js; the code source deleted). New: story/templates.js, story/talkNear.js (from yardTalk, crewTalk).

### operator/ (34) → people/figure/
All **E** (human figure pipeline) except: rig.js (9273) **M** — skeleton/skin/clip player stay; the procedural clip library and preset figures ('gentleman', period outfits) → clip/agent files; garment.js **C** (period outfits drawn in code → garment objects, FEAT-204); kitGear.js (1689) **M** (draws kit from library files; leftover built-in gear → objects); wornGear.js **C** (helmet/pack: already files, delete the code path); squadviz.js → render/debug/; shader/skinShader/jiggleShader → people/figure/shaders/.

### ai/ (95) → ai/ subfolders, people/, creatures/, vehicles/, weapons/
- **E, regroup only**: perception, sight, glass, reflect, comms → ai/perception/; melee, closeCombat, martialArts, evade, thrown, takedown, friendlyFire, soldier, enemies → ai/combat/ (pair with sim/closeCombat, sim/thrown, sim/flung: same folder, logic+world halves); squad, tactics, strategy, retreat, retreatRadio, fireSupport, ambush, casualty, darken, blockedWay, intel, orders, groups, groupBehaviour, groupMorale, formations, patrol, zoneTactics → ai/squad/; climb, climbAI, climbPlan(+worker), climbTech, parkour, wallMoves, rope, ropeLines, ropeTeam, topRope, windowEntry, swim, dive, wireCut, peek → ai/movement/; magic, magicAI, bookMagic, weatherMagic, zoneMagic, telekinesis → ai/magic/.
- **people/**: skills, squadSkills, training, experience, archetypes, human, agents → people/skills/; loadout, agentKit (31 tables: the kit catalogue → objects; FEAT-226: its 28 data tables are public/library/tables/kit.json, read through files/simFiles.js, the objects' entries still to come), attachments, weapons, weaponState, recoil, sway, flashlight, laserMark → people/kit/; customAnims, customReg, crowdGait → people/figure/.
- **crews/commanders**: stations, machineOps, crewSkills, tankCrew, squadVehicle, vehicles (adapter) → ai/crews/; carDriver, flight (jet formation), heliCombat → ai/commanders/; mountedGuns, heliArms, artillery → weapons/.
- **M**: helicopter.js (1834) — flight model → vehicles/air/helicopter.js, pilot/missions → ai/commanders/heliPilot.js (D with physics/heliCore + physics/vehicles RotorForce).
- **creatures/**: dragon, dragonAir, dragonEvade, dragonWalls, phoenix (numbers already tuned).
- **D**: sides, vehicleSides (+ ship/nations) → one ai/sides.js; formations ↔ sim/formations (logic/world halves: co-locate).

### sim/ (235) → sim/, sim/env/, people/, creatures/, vehicles/, weapons/, world/
- **sim/ core (E, stays)**: simulation, createSimulation, world, materials, rng, ids, clock, events, snapshot, bake, prebuild(+worker), profile, worldSteps, solverBackend, gpu/, raycast, areas, focus, contact, impact, impactLab?(C, below), shake, collapse(+Marks), fragments, crush, blast, blastLaw, explosions, ballistics, projectiles, bulletFlight, reaction, passThrough, lines, cloth, softBodies, movingBody, rigForces, rigForceSinks, rigRam, surfaceTrace, traceMap, patches, bubblePatches, crashGlass, glassDrops, glassHurt, itemZones, zoneTables, zoneBodies, zoneWater, zoneModelled, walkBodies, flung, nav, navSearch (→ world/routes).
- **sim/env/ (E)**: air, airAt, airPressure, gas, oxygen, vacuum, stirrers, breach, water, waterBody, waterForce, waterShy, wading, openWater, runoff, rainPuddles, ice, roadIce, snow, snowDrift, sand, mud, dustLayer, groundDust, ground, groundContact, groundCover, groundEdit, groundMarks, foliage, trees, treeDetail, undergrowth, trails, weather, weatherZones, wind, windShelter, flameWind, clouds, sky, nightSky, starCatalogue, aurora, eclipses, lightning, hail, seaState, swells, waveSpray, waterWake, hullSpray, bloodWater, tornado, quake, tsunami, volcano, meteors, geothermal, nature, gravity, timeZones, fireAudio(→audio).
- **people/body/ (E)**: anatomy, body, bodies, bodyAir, bodyDesign, bodyHarm, bodyLayers, bodyRagdoll, bodySculpt, bodyWeather, faceSculpt, groom, groomPresets(✓ FEAT-275: the coats in the creatures' entries, read through files/creatureCoats.js; no import of public/ or models/), clothCut, clothDrape(+worker), clothPattern, hangingCloth, garmentFit, injury, physiology, wounds, senses, fear, brass(→weapons).
- **creatures/ (E)**: animals, animalLife, herds, dogs, companions, mounts, apes, monkeys, insects, webs, fishSchool, seaLife, cetaceans, swarmThreats, forestLife, kraken (C-ish: one creature; PREY plug-in), giantSpider (C-ish: one creature of one forest).
- **vehicles/ (E/D)**: cars, carPhysics, carBody, carShape, carWind, carWinter, carWipers, carMirrors, exhaust, suvDynamics, suvParts, tyres, bikeDynamics, tankDynamics, tankTurret, tankCrush, crashDeform, vehicleGear, vehicleParts, vehicleForces → vehicles/land|core; boats, buoyancy (cells → physics/floating), boatSeaway, boatPatrol, boatCrew(→ai/crews), occupants, boarding, boards → vehicles/water|core; flightEnv, ejection, jetDamage → vehicles/air. **D**: carPhysics (axle) vs suvDynamics (multibody) vs physics/carCore vs physics/vehicles RaycastVehicle vs physics/suspension — one land-vehicle model with LODs (later package).
- **weapons/ (E)**: tankGun, ordnance, launchers, signalFlares, catapult, camRound, laserCutter, gunRest(C → rig routine), vessels.js (pressure vessels: sim core, name only).
- **world/ fixtures (E)**: doors, windows, alarms, lights, power, batteries, furniture, surveil, gates, activity, acts, castleCourt?…
- **C, place routines** (each one place/venue; their numbers already rig `tuning`): castleCourt, climbGym, climbers, cenote, fairground, feast, smithy, impactLab, tea, gunRest, catapult, formations(world half) → world/venues/ now; later the rig's events/routines (needs the missing rig actions: move/seat an agent, light/heat a thing) and delete.
- inspectThings, inspectVehicles → editor/inspect/ (UI text); dogs/apes etc. renderers already in render/.

### rig/ (75)
- **runtime (E, stays rig/)**: rigFiles (→ files/), rigItems (→ files/), rigTuning, rigLayout, rigEvents, rigRoutines, rigParts, rigSkeleton, skinWeights, rigDetail, attachPoints, kindPoints (a kind's points its code works out, named by model files: WP-MODELFILES2), pieceAnim, pieceLights, vfx, vfxTrail (FEAT-365), vfxStage and vfxWorld (FEAT-365 WP-LIGHTPAINT2: the effects drawn on the men in Play and films too, render/enemies.js), doors (D with sim/doors, city/cityRig), munitions (→ weapons/), objects, vehicleInteractions, beastClips, creatureHitZones, partsRig, layout.js (layout rule) .
- **editor UI (E → editor/rig/)**: stage.js (5416), every *Panel.js, rigBench, rigForcesBench, rigWorkbench, benchOverlays, overlays, animGhost, layoutGizmos, rigLayoutEdit, boneHandles, weightPaint, soleView, multiFrame, motionViz, clipHistory, clipTransport, ragdollView, standIn, creatureStandIns, flyerEnv, heli/heliStage, dragon/dragonStage, phoenix/phoenixStage, rigWind, faceMocapRun, videoMocap(Run); and the Rig's panels that came from editor/ (animations, animEditor, clipEditor, skillTree, soundtrackPanel: WP-EDITORSPLIT2, so that no runtime module imports editor/ meanwhile).
- **C (meshes in code)**: suvMesh, tankMesh, rocketTruckMesh, motorcycleMesh, bikeKit, vehicleMeshes, vehicles.js → vehicle object files (code-to-files WP-L), drawing glue → render/vehicles/.

### objects/ (76)
- **E** asset pipeline stays: design, meshBuild, meshEdit, meshQuery, csg(+worker), decimate, remesh(+worker), quadRemesh, voxelRemesh, uv, weld, bake, lod, lodMake, materialLayers(+worker), layerTextures, looks, objectLooks, textures, animTexture, pieces, primsObject, procedural, modifiers, motionMap, motionEdit, partPhysics, partMaterials, rigFit, humanFit, rigPrep, riggedGlb, mappedSkin, hairGroom, headFace, garmentTag, glb, scan, pointCloud(+worker), photo, photoPose, generate, splatTool, carry, carryProps, rigProps, wind, sculptMesh, objectLayers, mcTables.
- **→ files/**: library, libraryIds, libraryAliases (generated), projectLibrary, fileObjects, fileCheck, figureFile, figureCache.
- **→ editor/objects/**: panel.js (3093), stage.js, stageTools, layerPanel, texturePanel, modifierPanel.
- **C (lists of objects in code)**: kit/index.js (KIT_EXAMPLES: ids + notes), examples.js, exampleLevels.js, bakedObjects.js, codeObjects.js, scanObjects.js, creatures.js, shipObject.js. The library is already a folder tree with entry.json and public/library/layout.json: the picker should scan the folder and read name/notes/category/levels from each entry.json. The answer to "why kit/index.js?": it is only a picker order + notes list left from the bake; nothing needs it once notes and category live in the entries. shipObject.js (bakes the frigate from code) goes once frigate.rig.json `layout` + the object file are the source.

### editor/ (54), ui/ (32), logic/ (7), audio/ (27), physics/ (25)
- editor: all **E**. Move sceneFile, sceneKeys, libraryFiles, project → files/ (runtime uses them: the scene boot must not import editor/). ✓ files/sceneFile.js, files/sceneKeys.js, files/project.js (WP-EDITORSPLIT, 2026-12-30); files/libraryFiles.js (WP-EDITORSPLIT2, 2026-12-31). main.js imports nothing from editor/: the Editor is loaded with `import('./editor/editor.js')` (test/srcLayout.test.js checks main.js has no static import of editor/ and allows only that dynamic one). libraryExamples.js **C** (makes example files from code: delete when examples are files only). vehiclePage.js reads rideHud → follows rig `controls`.
- ui: **E**. frigateOrders.js **C** → generic ui/vehicleOrders.js reading the rig's `orders` (keys, labels, order ids). menuRelevance.js **M** (knows "Dragon folder", "jet flights": should read from the scene's registered modules). showcaseHost/showcaseWarm **E** (app/).
- logic: **E**, stays.
- audio: **E**; introSound.js **E** (the intro's and office's beds and one-shots are their scene files' `film.sound` since FEAT-492, WP-PAGESCENES), seaVoices/smithSound/forestSounds/insectSounds **E** per sound source (fine).
- physics: **E**; shipCore.js **M** (the carrier's hull body: generic static hull from hull lines → physics/floating; carrierLines → carrier rig/object); suspension.js names "the SUV" but is generic; vehicleCore, vehicles, carCore, boatCore, heliCore, peopleCore, rigCore → vehicles/core|land|water|air (they are vehicle adapters on the physics, not physics).

### render/ (254) and models/ (178), characterised only
- **render/**: three.js drawing, grouped by subsystem in name only. Generic: view, stage, stageControls, materials, materialLibrary, pbr*, post, cinePost, quality*, culling, lod, mesher(+worker), voxels, surface, ocean*, water*, sky, clouds, particles, decals, flames, smoke, rain, snow, figurePool, meshPool, objectFiles, fileModels… Content (one kind or place drawn in code): frigate, frigateHull, frigateSail, frigateCrew, frigateDamage, shipyardDrawing, docks, terminal, kraken, dragon, phoenix, submarine, spaceship, church, greatHall, cryptVault, ossuary, cenote, climbGym(+Wall), smithy, tea, castleCourt, volcano, villageHouse, villageKit, villageProps, campPower, waterworks, commandWall, railKit, railTrain, cityProps, reefMeshes, underseaDressing … — the code-to-files plan (SL-L: 164 files still make THREE geometry) already covers turning them into object files. Proposal: subfolders render/{core,env,people,creatures,vehicles,world,fx,debug} in the mechanical move; content renderers shrink as their object files land.
- **models/**: scene-object builders (voxels + props): since WP-MODELFILES8 (FEAT-200 stage 8, round 420, 2026-12-31) **the models and the model machinery only**. The machinery: voxelizer, composite, index, util, fileModel (a model from its model file, public/library/models/<model>.json, read by files/modelFiles.js; its hooks as data), entryModel, recordModel, shapeModel, landModel, layoutModel, primFile, generatedFiles, buildingFile, meshVoxels, meshTools, modelGenerators (the house's generator, loaded only when a file is made), wheelDrawn, groupExpand and importedObject (makers the model files name), officeBlockFile (the office block's frame its model file names). The models still code, each with its reason ([the inventory](../plans/history/code-to-files.md#stage-8-the-not-models-to-their-folders-round-420-wp-modelfiles8)): tree, treeGrowth, treeObjects, treeFoot, crownForm, vegetation and climbRock (the user's decision 2026-12-19: trees, plants and the climbing rock stay procedural), rope, cable and curve (swept along the placement's own path), carrier, villageProp, cityBuilding, surveillance, landingStage and portCoast (cityBuilding a model file since WP-CITYFILES3, FEAT-489 stage 3: models/cityFiles.js holds the makers its file names; the city's API world/gen/city/cityFiles.js since WP-CITYFILES4, FEAT-489 stage 4). **Moved out by WP-MODELFILES8** (57 modules; their importers rewritten, behaviour unchanged): the terrain engine and its brushes and characters to world/gen/terrain/ (terrain, terrainLayer, terrainCharacter, terrainHeightmap, terrainRebuild, groundTakeover, surfacePaint, swarmPaint, ivyPaint, dunePaint, dunes, reef, waterPaths, pathStructures, homeSetups, archipelago); the building designs and plans to world/gen/building/ (buildingDesign, houseGenerator, houseParams, furnishedHouseDesign, officeBlockDesign, officeBlockPlan, villageHouseDesign, villageHousePlan, docksDesign, furniture) and the city's to world/gen/city/ (cityBuildingDesign, cityBuildingIds, citySaved); the docks' plan to world/gen/port/docksLayout.js; the routes to world/transport/routes/ (routeNet, transitRoutes); the hit zones' and the trees' kinds tables to sim/ (hitZones, humanZones, creatureZones, vehicleZones, treeKinds: their tables src/files/rules/*.json) with a light's hours (sim/lightWhen.js); an object's light pieces in the world to rig/pieceLightWorld.js; the lights' aim and keys, the dog's head and the climbing holds to render/ (lightAim, lightAnim, dogHead, climbHolds and its worker); teeth and tongues to people/body/ (teethSet, tongueSet); the carrier's hull lines to physics/floating/carrierLines.js; the cable tools' shared core, an object's own lines, its coatings and the model library to objects/ (cablePick, cableShapes, cableSources, curveMath, objectLines, coatings, modelLibrary), the cable's data to files/cableData.js, the cable commands to editor/cableCommands.js; the temple's dressing (an authoring helper) to tools/authoring/templeObject.js. 22 srcLayout exceptions went with them (the sim's on the zones, lights, teeth, tongues and tree kinds; physics/shipCore's; world/life and traffic on routeNet; the shipyard on the docks' plan). Gone since WP-MODELFILES stage 1 (2026-12-30): catacombs, church and catapult (model files: public/library/models/), cenote (a terrain feature: world/gen/terrain/cenote.js, its numbers files/rules/cenote.json); since stage 2 (WP-MODELFILES2): castle, castleCourt, cryptChapel, dustyAltar, fairground, frigate, hallway, riverCamp, seaColossus (with causeway and waystone), shipSection, spaceship, waterWorks (its ten structures) and the baked halves of carrier (carrierBelow), militaryBase (hqBuilding, barracks, helipad, guardPost) and surveillance (guardedOffice), all model files; stages 3 to 7: the entry models, the record placements, the small props and places, the vehicles, port, docks and cloth works and the lands as model and land files ([the 2026-12-30 inventory](../plans/history/code-to-files.md#inventory-of-srcmodels-2026-12-30-wp-modelfiles)).

## 3. Data that leaves code (by target file kind)

| kind | what | from |
|---|---|---|
| rig `layout` | frigate masts/yards/sails/rigging/pins/guns/capstan/anchors/decks/hatches/stations; submarine decks/compartments/ladders/hatches/tubes/periscopes; train cars/seats/doors/colliders; jet PARTS | ship/frigateLayout, frigateDecks, shipStations; sub/subLayout; rail/trainData; walk/flight |
| rig `tuning` | jet V_LIFT/THRUST/DRAG…; LOD, FLAG_AT; SHIP_NAV; PURSUIT; FALL_*; SLIP | walk/flight, ship/frigateSim, voyage/ships, city/pursuit, walk/rockClimb, ship/shipyard |
| rig routines/clips | CREW_CLIPS, GUN_DRILL_ACTS, CAPSTAN_ACTS; sailDemo/berth demos; place routines (castleCourt, climbGym, cenote, fairground, feast, smithy, impactLab, tea, gunRest, catapult) | ship/crewClips, frigateWorld; sim/* venues |
| rig `controls` (new section) | keysets and HUD theme per vehicle (RIDES) | walk/rideHud |
| rig `orders` / `machine` (new sections) | CREW_ORDERS + the order panel's keys; control bindings | ship/crew, ui/frigateOrders, ship/shipMachine |
| rig `munitions` | the cannon's ball, the jet's rockets | ship/guns, walk/flight |
| scene `services` (new section) | voyages, stops, LANDS; rail ROUTES, DAY_DEPS, SETS, PLATFORM, train numbers, LINE_PLACES, STATIONS; bus lines | voyage/voyages, rail/*, city/traffic |
| scene film | ~~spell hall beats/rules~~ (done, FEAT-244); film kind; intro/office sound | films, audio/introSound |
| scene (whole) | the Military camp page | camp/stage |
| agent / group files | SHIP_AGENTS, SHIP_CREW_GROUPS, pirateLook, seamanOutfit, OUTFITS, CIVIL_KIT, CREW_KIT, PERIOD/ASHORE crew behaviour, police/riot roles (POLICE, RIOT), resident roles & day plans (LIFE, BUS.like) | ship/crewGroups, crew; voyage/dress, ashore; city/crowd, life, police, riot |
| story files (conversation templates) | crew talk, yard talk, captain↔shipwright lines, ashore chat, CRIME_WORDS, the gate story | voyage/crewTalk, ashore; ship/yardTalk, shipyard; city/police; story/examples |
| library rules/ (new folder) | city rules, weathers, furnishing rules, factions (NATIONS), film styles, skill tree / spell order | data/*, city/furnish, ship/nations, cinema/filmStyles, ai/skills DISCIPLINES, walk SPELL_ORDER |
| library objects | kit tables in ai/agentKit (31), leftover kitGear, garment period outfits, vehicle meshes in rig/*Mesh.js, viewModel per-weapon points | ai, operator, rig, walk |
| library clips | files/clips.js | data/ |
| (deleted, folder scan) | KIT_EXAMPLES, examples.js, exampleLevels, bakedObjects, codeObjects, scanObjects, creatures lists | objects/* |

## 4. Order of work (packages; S < 1 day, M 1–3 days, L > 3 days)

**Wave 0 — serial, one agent, everything else merged first (a freeze of a day):**
- **SL-0 tooling (S)**: scripts/moveModule.mjs (with the plans in scripts/moves/: removed 2026-12-30, in git history before then, once every move was applied) — `git mv` + rewrite every specifier that resolves to the moved file in src/, test/, scripts/, *.html (static `import`, `import()`, `new URL('./x.worker.js', import.meta.url)`, `with { type: 'json' }`, `<script src>`, string literals like `'src/editor/groups/stage.js'` in tests), plus path mentions in code comments and docs/ (best effort, report the rest). A test `test/srcLayout.test.js` for the layering rules in §1 (starts as a list of known exceptions that only shrinks).
- **SL-1 the mechanical move (M)**: every pure move of §2 with no code change (groups → editor/groups; Objects/Rig/Story UI → editor/*; ai/ subfolders; sim/env; people/ (operator → people/figure, body files); creatures/; vehicles/ (physics adapters, sim vehicle files, ship/sub/rail files as they are, into vehicles/water|rail); weapons/; world/ (city → world/gen/city + world/life, voyage + rail services → world/services); player/ (walk); files/; app/). One commit per folder, `node --check` all of src, the full test suite once (one agent on the machine), one scene loaded in the browser. After SL-1, the remaining packages touch disjoint folders.
  - *Done 2026-12-23 (WP-SL)*: **SL-0** — `node scripts/moveModule.mjs [--dry [--diff]] (<from> <to> | --plan scripts/moves/<x>.json) [--skip <file>]` (`git mv`, then every reference rewritten: imports, `import()`, workers, JSON imports, `src/…` strings and comments, bare `<folder>/<file>.js` mentions as help.html and the rig files' `driver` fields write them, public/ JSON; it lists what it can't map: a mention of a split folder, a relative path built in a template); `--rewrite-only` for moves already done (a branch merged later: rerun on it), `--docs` for docs/ and the root *.md. The moves are files: scripts/moves/sl1-*.json. `test/srcLayout.test.js` checks §1's rules on the imports (sim/ and physics/ draw nothing; physics/ below vehicles/ and world/; the runtime never imports editor/; only files/ imports public/; vehicles/, world/ (not gen/), player/ import no models/; weapons/ left the rule with the folder in SL-1b) against test/fixtures/srcLayout.exceptions.json (only shrinks; `SRC_LAYOUT_WRITE=1 node test/srcLayout.test.js` after a move renames a listed file), and that no place folder is left under src/.
  - *Done 2026-12-23 (WP-SL)*: **SL-1, first part** — the area folders moved, each file whole to the target folder of its main part (the tables' last column above): groups, ship, sub, voyage, rail, walk, city, camp, data. No behaviour change; an M or D row's split or merge is still its package's (SL-A … SL-O). Known leaks kept as srcLayout exceptions: world/transport/rail/plan.js imports the Port city's railway.json; vehicles/ship/frigateWorld.js and world/transport/sea/voyages.js import models/fantasyIsland (LANDS); world/transport/rail/line.js imports models/portCoast; world/transport/sea/shipyard.js models/docks; physics/floating/hullDynamics.js and subDynamics.js read the frigate's and the submarine's layouts. Not an import (listed in the test's comment): sim/kraken.js PREY patched by vehicles/ship/register.js; the sub files using the frigate's internals.
  - *Done 2026-12-23 (WP-SL1B)*: **SL-1b, the user's review of SL-1** — one folder a vehicle and one a transport system
    (§1): vehicles/water → vehicles/ship (frigate*.js, rigging, sails, anchors, register; shipFire, shipMachine,
    shipParts, shipStations → fire, machine, parts, stations.js; vehicles/core/shipDamage → ship/damage.js;
    weapons/cannon → ship/cannon.js) and vehicles/sub (subLayout, subSim, subWorld → layout, sim, world.js;
    weapons/torpedo → sub/torpedo.js); vehicles/rail → vehicles/train; world/routes, world/services and
    world/gen/railPlan → world/transport/rail (railLine → line, railRoute → route, railPlan → plan; timetable, trains,
    riders), world/transport/sea (sea → route; voyages, ships, ashore, spots, shipyard), world/transport/port
    (terminal); src/weapons/, vehicles/water, vehicles/rail, world/routes, world/services gone; vehicles/core keeps
    boardClip and deckRagdoll (FEAT-245: renamed aboard.js; the frigate, the kraken and sim/flung use it). physics/floating/hullDynamics and
    subDynamics stay in physics: they are the floating model SL-A makes ONE hull-in-water model of (their reading of
    the frigate's and the sub's layouts is a listed exception). dress.js → the library object kit/outfits/seaman read
    by people/kit/outfits.js. Plans: scripts/moves/sl1b-{ship,sub,train,transport}.json.
  - **SL-1c, the other vehicles (S/M; after WP-MARKS, which edits tyres and cars)** — the user asked where the car's
    code went (fog lights, braking …): it never moved, it is still spread over the layers. One folder a vehicle as for
    the ship; sim/, physics/ (the adapters), ai/ (the vehicle's own driver), player/ (its seat) move; render/, rig/,
    models/ and audio/ stay in their layers (three.js, the stage, the scene builders, sound: the layering keeps
    vehicles/ free of them) and get a vehicles/ subfolder each later (render/vehicles/<vehicle>/ with the render/
    subfolders package):

    | vehicle | → vehicles/<vehicle>/ (sim, physics, ai, player) | stay in their layer (render, rig, models, audio) |
    |---|---|---|
    | car/ (the car and the SUV) | sim/carPhysics (→ dynamics.js: braking, ABS, gears), carBody, carShape, carWind, carWinter, carWipers, carMirrors, cars (→ world.js), suvDynamics, suvParts; physics/carCore (→ core.js); ai/carDriver (→ driver.js); player/carDrive (→ drive.js) | render/cars (lamps, fog lights, brake lights), carBodies, carShape, carWinter, carMirrors, suvParts, lamps, lightBeams; rig/suvMesh; models/car, suv; audio/carSound, carVoices |
    | tank/ | sim/tankDynamics, tankTurret, tankGun (→ gun.js), tankCrush; ai/tankCrew (→ crew.js, until SL-I) | render/tankFx; rig/tankMesh; models/tank |
    | bike/ | sim/bikeDynamics; player/bikeRide | rig/motorcycleMesh, bikeKit; models/motorcycle |
    | boat/ (rowing and motor boats) | sim/boats, boatSeaway, boatCrew (→ crew.js), boatPatrol; physics/boatCore; player/boatRow | render/rowBoatMesh, boatCrew; models/rowBoat; audio/boatSound, boatVoices |
    | heli/ | physics/heliCore; ai/helicopter (→ pilot.js; the flight model apart: SL-M), heliArms (→ guns.js), heliCombat; player/heliFlight | render/helis, heliMesh; rig/heli, heliStage; models/helicopter; audio/heliSound, heliVoices |
    | jet/ | sim/jetDamage, flightEnv; ai/flight (→ flight.js, the flight of jets); player/flight (the jet's flight model: SL-B) | render/flights, jetMesh; models/jetFlight |
    | core/ (shared) | sim/vehicleForces, vehicleGear, vehicleParts (FEAT-245: merged into vehicles/core/damage.js, with the ship's damage), tyres (→ tyres.js; WP-MARKS's marks stay render/), inspectVehicles; physics/vehicleCore, vehicles (→ adapters.js); ai/vehicles, vehicleSides, squadVehicle | render/vehicles, pickVehicles, tyres; rig/vehicles, vehicleMeshes, vehicleInteractions, rocketTruckMesh; models/vehicleZones, rocketTruck; audio/vehicleVoices |

    The tyres' sim (sim/tyres.js) and the car's lamps are WP-MARKS's and the car's; move them only when no branch edits
    them, with a plan scripts/moves/sl1c-<vehicle>.json each.
  - *Left of SL-1*: operator/ → people/figure/; sim/ → sim/env/, people/body/, creatures/, vehicles/, weapons/, world/ (fixtures, venues); ai/ → its subfolders, people/skills/, people/kit/, creatures/; the physics adapters (vehicleCore, vehicles, carCore, boatCore, heliCore, peopleCore, rigCore) → vehicles/; the editor UI out of rig/ and objects/ (editor/rig/, editor/objects/, editor/story/, cinema/cameraGizmo); files/ (sceneFile, sceneKeys, project ✓ WP-EDITORSPLIT; libraryFiles ✓ WP-EDITORSPLIT2); objects/library*, fileObjects, figureFile/Cache; rig/rigFiles, rigItems; render/objectFiles); app/ (main.js, skyGui, stageFonts, style.css, ui/showcaseHost/Warm); render/ subfolders. Then the docs pass over docs/ (`--docs --rewrite-only` with every plan).

**Wave 1 — parallel worktrees (disjoint folders):**
- **SL-A floating hulls (M/L)**: physics/floating/hull.js from ship/hullDynamics + sub/subDynamics + buoyancy cells + shipCore; hullLines.js one reader. Tests: hull/sub/boat floating tests compared before/after.
- **SL-B player seat + jet (L)**: player/seat.js replaces the seven ride controllers; rig `controls` sections; vehicles/air/jet.js out of walk/flight; walk.js split.
- **SL-C services + routes (L)**: world/transport/ (one service engine for voyages, trains, buses; timetable; passengers; stop activities), scene `services` for Port City rail and the fantasy voyages, rail/plan's scene import removed, one route graph in world/transport/core/ on navSearch/routeNet (rail lines and sea routes drawn alike in the terrain editor).
- **SL-D sides + rules files (S)**: rules/ folder, factions, cityRules, weathers, filmStyles, clips.json (scripts/serve.mjs dev-save path, clips.mjs, clipData.mjs).
- **SL-E library listing by folder (S/M)** — done 2026-12-23 by WP-O (kit/index.js and the code lists gone):: drop kit/index.js and the other example lists; picker scans entries (the user's question).
- **SL-F cinema content (M)**: films.js → scene `film.kind`; spell hall to its scene film; hallReset → partial sim/snapshot.
- **SL-G camp page → scene (M)** + one ui/monitorWall (camp desk, surveil wall, commandWall).

**Wave 2 — parallel, after wave 1 merges:**
- **SL-H vessels (L)**: vehicles/water/vessel.js + vesselWorld (frigate and submarine as rigs of components); frigateLayout/subLayout → rig `layout` by a generator script, file the source; demos → routines/film actions; kraken PREY via the vessel interface. Needs SL-A.
- **SL-I crews and commanders (L)**: ai/crews/vesselCrew (ship crew, sub crew, boat crew, tank crew on stations/machineOps), crewClips/crewGroups/shipStations/shipMachine → rig/group files; ai/commanders/captain (ship battle, sub captain, heli combat, tank fire control), naval tactics, sailing master, pursuit. Same agent as SL-H or right after it (both touch vehicles/water).
- **SL-J dialogue to stories (M)**: story/templates + talkNear; crewTalk, yardTalk, shipyard talk, ashore chat, CRIME_WORDS, gateStory. After SL-C (ashore) and SL-H (shipyard).
- **SL-K city roles (M)**: population roles, police/riot/resident behaviour → role/agent/group files; world/life/emergency generic. After SL-C (life.js bus part).
- **SL-L weapons (M)**: vehicles/core/weapons/ mounted gun + guided (cannon, tank gun, mounted guns, heli arms, ordnance, torpedo, rockets), all from rig munitions.
- **SL-M helicopter split (M)**: flight model → vehicles/air, pilot → ai/commanders; one rotor model with heliCore/RotorForce.

**Wave 3 — later, larger:**
- **SL-N place routines (L, several S–M slices)**: venues (castleCourt, climbGym, cenote, fairground, feast, smithy, impactLab, tea, gunRest, catapult; shipyard's routine part) → rig events/routines. Blocked on the rig actions code-to-files.md lists as missing (move/seat an agent, light/heat a thing).
- **SL-O land vehicle model (L)**: carPhysics vs suvDynamics vs carCore vs RaycastVehicle vs suspension vs tank/bike → one model with levels of detail. Highest behavioural risk; last.
- Running alongside all of them: code-to-files WP-L (render geometry → object files) and the models/ scene builders → scene files; these unblock the "C" rows that read models/ exports.

Sizes sum to about 6–8 weeks of agent work; waves 1 and 2 run 4–6 worktrees each.

## 5. Risks

- **Import churn**: tests import deep paths heavily (610 test files: sim 396 importers, render 211, models 202, ai 194, editor 107, rig 103, operator 82). Any move without the codemod breaks hundreds of tests; SL-1 must be one scripted, reviewed pass while no other branch is open, or every open branch conflicts (the harbour move and other WPs in flight now: merge them first).
- **Non-import references** the codemod must catch: 15 `new URL('./….worker.js', import.meta.url)` workers (+ ui/workers.js pool); dynamic `import('../groups/stage.js')`, `import('../camp/stage.js')` in editor/editor.js; HTML entry points (index.html, help.html, showcase.html, _preview.html, plus rig.html, camp.html, human.html, creatures.html); test string lists (test/editorStages.test.js STAGES); JSON imports `with { type: 'json' }`; scripts that write into src (scripts/serve.mjs --dev-save → src/files/clips.js; clips.mjs, clipData.mjs); scripts/scenes.mjs, codeObjects.mjs, makeCraneFile.mjs import src paths.
- **Side-effect registration order**: vehicles/ship/register.js is imported by models/index.js where models/frigate.js stood (the frigate is a model file since WP-MODELFILES2; it also registers her points for model files, rig/kindPoints.js); filmScript actions are registered by `import './worldActions.js'` / `'./vesselActions.js'` in cinema/films.js; deckRagdoll registers with sim/flung on import. Moving or merging must keep these imports (or a registry index), or steps silently stop running — tests may not notice; a scene must be loaded in the browser (memory: check before push).
- **Editor deep imports**: the editor reaches into rig/stage.js, objects/panel.js, ai/*, sim/*, render/* directly; moving the UI to editor/* and readers to files/ reverses some dependencies (runtime → files/, not editor/). Expect circular-import surprises in ES modules (TDZ errors at load, not at test time).
- **Behaviour drift in merges (D rows)**: the floating-hull, crew, captain and land-vehicle merges change numbers; keep golden runs (headless film digests, cinema/filmRuns; hull/boat tests) before/after, and keep the per-kind tuning in rigs so the merged code reproduces each kind.
- **Saves and files**: sim/snapshot stores the object graph; renamed classes or fields (Frigate → Vessel) break old saves — version the snapshot or keep the field names. Rig/scene/story files referenced by id are unaffected by moves.
- **Docs**: 255 path mentions in docs/ (frigate.md 17, city-and-crowds.md 25, ship-crew-and-voyages.md 23, …) and thousands of path mentions in code comments; the codemod rewrites what it can, and docs/engine gets a one-page source map.
- **Machine load**: full suites and headless Chrome one agent at a time (memory: agent load limits); the waves must queue their test runs.
