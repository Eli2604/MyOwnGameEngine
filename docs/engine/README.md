# What the engine supports

The engine **as it is now**, by subsystem: what it does, how to use it, its files and its limits. This is the engine's
index; the map of all the documentation is [docs/README.md](../README.md), the overview the project's
[README](../../README.md). Which phase built what, and what was tried, is in [the plans' history](../plans/history/README.md)
and in git. What is still missing is in [the plans](../plans/README.md), mainly three: [the AAA plan](../plans/AAA-plan.md) (the look: what stands between it and AAA, and the open
data and tools to close it), [the engine plan](../plans/engine-plan.md) (how it runs) and
[the features plan](../plans/features-plan.md) (what you can do, and the known bugs). Where the engine stands next to Blender, Godot and Jolt: [positioning.md](../positioning.md).

## The subsystems, one folder each

The large pages below are being split, one subject per file of readable size, into a folder per subsystem (the
documentation round WP-K of [the next agents](../plans/next-agents.md)). Until each folder lands, its subject is still
in the page it comes from:

| Folder | Its subjects | Comes from |
|---|---|---|
| `editor/` | the editor and its modes, the Objects editor, the Rig, the terrain tools, the assistant | [editor-and-tools.md](editor-and-tools.md) |
| `people/` | bodies, clothes, animation, behaviour, senses, skills, weapons, tactics | [people-and-ai.md](people-and-ai.md) |
| `creatures/` | the walk-through, the guards, the dragon and every animal | [walk-through-and-creatures.md](walk-through-and-creatures.md) |
| `vehicles/` | cars, bikes, aircraft, trains, the frigate and boats | [vehicles.md](vehicles.md) |
| `physics/` | impacts, rigid bodies, floating, ragdolls, the collision rule | [physics-and-sound.md](physics-and-sound.md) |
| `sound/` | sound synthesised from the physics, a scene's sound | [physics-and-sound.md](physics-and-sound.md) |
| `rendering/` | performance, the world drawn, quality tiers, culling, shader compiles | [performance-and-rendering.md](performance-and-rendering.md) |
| `weather/` | the sky, clouds, weather, water and the sea | [weather-sky-water.md](weather-sky-water.md) |
| `world/` | places, zones, models, terrain, the scene file format | [world-and-places.md](world-and-places.md) |

## The pages

| Page | What it covers |
|---|---|
| [The editor, the panels and the tools](editor-and-tools.md) | Running it; the editor's Play, Edit world, Rig, Story and Terrain modes; film cameras and the in-game movie; drawn tracks (patrols with hold till a time and a halt, routes, boats); the scenarios, panels (simulation, weather, view), tools and deep links of Play; the game menu; agents and squads (the Rig's Agent tab, every kind of agent, the skill tree and the animations in overlays beside the figure, swords in both hands; the animation editor and new animations of your own placed in the skill tree); models from real 3D files (the model library, the object editor); Story (the storylines) and conversations with agents; Terrain (the ground from above); the intro movie (`?scenario=intro`, src/intro/: the docks, the voyage, the storm, the pirates, the kraken, the wreck); the office raid, the second film (`?scenario=officeMovie`, src/office/) |
| [The AI assistant, motion capture and model generation: architecture](assistant-architecture.md) | How the editor's assistant (Ollama, the MCP bridge), spatial annotations, motion capture from video and 3D models from a photo or text fit together, with diagrams, and which open-source parts they use (MediaPipe, TRELLIS.2, UniRig) and why |
| [The walkthrough: one scene from map to trailer](walkthrough-architecture.md) | The editor's tools as one workflow, with diagrams: terrain from a map, buildings from floor plans, a 3D model split into parts, voice, lip sync, motion, hair and cloth, then the final scene, film cameras and a trailer outline; each stage names its mode, code, assistant tool and outside helper |
| [GPU offload: rented GPU servers](gpu-offload.md) | Offloading heavy work (Qwen coding model, TRELLIS.2) to a rented GPU server such as Thunder Compute: opt-in settings in Continue and the editor, the Thunder MCP server, SSH tunnel vs https, safety and cost checks |
| [Fire, air and materials](fire-and-air.md) | How the physics works: materials, heat, drying, pyrolysis, burning, melting, collapse, smoke and steam; the air grid and its pressure solve (wind through doorways, candles in a draught); tear gas and smoke; the model's limitations |
| [Impacts, rigid bodies, floating and sound](physics-and-sound.md) | Force, damage and shockwaves; blasts and the ground; sound synthesised from the physics; floating by Archimedes (boats, the carrier; an open boat's stability, the water aboard sloshing, buoyancy tanks); the rigid-body engine in the voxel world; furniture as bodies (falling, pushed, breaking, burning, its fire spreading by radiation and the hot layer); wooden floors that creak (sim/boards.js); ragdolls (a man thrown alive drawn where the sim has his body; thrown out of a car, a ragdoll in the sim); gravity and time zones (what floats, is pinned, slowed, frozen; bullets crawling through a slow zone; fire frozen in stasis); [one collision rule](physics-and-sound.md#one-collision-rule-what-breaks-and-what-is-marked-simcontactjs-plan3-fd) (what breaks and how, what is marked, the pair's bounce and friction, by force and material; the map of what decided it before); [forces from a rig's animation](physics-and-sound.md#forces-from-a-rigs-animation-simrigforcesjs-plan3-gv-feat-201) (contacts and force clips in the rig file: pressure, the other body's answer by its mass and friction, a motor against its load) |
| [Weather, sky and water](weather-sky-water.md) | The sky by date and time, seasons, snow and ice; clouds as a lit volume and their shadows; trees and grass in the wind; lightning; breath, dew and frost; the waterfall, river and mill; the volcano; the sea and storms; the island group; sea life (plants, fish schools and their bait balls, sharks, octopuses); the beach and wind-blown sand; sand banks, the swash and dunes; the night's light (the eye adapted, beams in the air); waves breaking on what stands in the sea, and their spray; the waves on the boats (hull spray, slamming, green water aboard); reflection and refraction; water with weight and force (the current pushing what is in it, containers filling and tipping, spouts, hoses, sluice gates, overshot wheels) |
| [The world: places, zones, models and terrain](world-and-places.md) | A world of places and zones; the islands, catacombs, carrier and server room; scanned objects and ready-made assets; laundry on the line; every model and its parameters; terrain; objects of objects; adding a model; the temple; the sea colossus and the causeway out to it; the scene file format; the drone operations camp; the Port city world; the city: its layout, its buildings, their insides; the railway to Eastgate (the line, stations and train, walk bodies); the river patrol base and the sea life as models; the docks and the shipyard (the frigate's quay, the slip, the yard) |
| [Vehicles](vehicles.md) | The helicopter (crew, door guns, fast-rope, coming down) and flying it; driving a car (the road, the weather and the wind under it; exhaust and the car in winter, shaped bodies); the jet and space; the luxury SUV; the armour range (the tank's turret and gun, its rounds' ballistics and impacts, the rocket truck, the naval launcher); two wheels: the motorcycle and the bicycle; the people in a vehicle (getting in round the car, seated at the wheel; a crash: the car crushed, its parts torn off, its glass; the people's injuries, thrown out through the windscreen as a ragdoll); the railway's trains (routes, dynamics, signals, the level crossing, the timetable and boards, people boarding and riding, you on board and in the cab); the frigate (her layout contract, voxels and modelled drawing; under sail: sails, rigging, hull, anchors and capstan, guns, getting under way, the sailing master, under way with the places following her; her crew and their orders); boats on voyages and the frigates on routes; the sea battle (flags, the lookout, the captain, damage) and its tactics (running, abandoning ship, ramming, grapnels and boarding, pirates, running aground, fleeing a monster, a director's orders); the shipyard that mends a damaged ship; the vehicles on the rigid-body engine |
| [The walk-through, enemies and creatures](walk-through-and-creatures.md) | Walking through as a firefighter (controls, tools, mask, health, sound); the undergrowth, trails in the grass, wading and mud; climbing an overhang; the guards; hyper-focus; the dragon; the phoenix; working dogs (what fades a scent); cats, squirrels and rabbits; mice, snakes and birds; predators and what scares them off; animals fleeing fire, smoke and noise; water-shy animals, apes and sculpted monkeys; dolphins and whales; the kraken |
| [People and AI](people-and-ai.md) | The operator rig and fire teams; faces that move; anatomy, x-ray and echo vision; takedowns, diversions, peeking; the squad's skill tree; the ambush; radios; magic and telekinesis; rock climbing; the headset camera and intel board; senses (reflections, glass and the light; security cameras and their power); expertise, weapons, hand-to-hand and throws as bodies (ragdolls), gear; team tactics; river patrols (day trips, a patrol dog, a boat); ropes; window entry, a blocked way, laser marks and flares; the retreat; wire on walls; the city's life (residents and traffic, sitting and sleeping on the furniture); the city's police, crime and riots, and the story "Riots in the streets"; boarding at sea (the melee on a deck); voyages' crews ashore (landing, camp, the tavern) and their clothes (seamen, villagers of the age) |
| [Performance and rendering](performance-and-rendering.md) | Why voxels; computing only what is active (sleeping blocks, the air over its awake cells, the heat step's whole-grid scans made cheaper, measuring with scripts/bench.js); the grid solvers on the GPU (WebGPU); the world drawn (smooth textured surfaces over the voxels, the procedural material library, the light and post-processing, the quality presets and the tiers every feature has; the great forest's floor, bark and leaves, the city's asphalt, paving and decals); adaptive quality; fine detail close up; the voxel size; many people (full figures within a budget, the far crowd instanced); shader compiles (lights and shadows fixed from the start, the figures compiled ahead); a fire's light in a big place |
| [The simulation core](sim-core.md) | What every part shares, done one way: the world's events read through a cursor per consumer (sim/events.js); the simulation's own random stream apart from the renderer's and the audio's, and the seeded generators for placement (sim/rng.js); id counters saved with a game (sim/ids.js); parameters where 0 means "auto"; one meaning per name |
| [Open-source tools: what they could bring, and how to integrate them](open-source-tools.md) | LATO.2, AutoRemesher, QuadriFlow, Flecs ECS, Jolt Physics, Lua scripting, Gaussian Splat Lite and Kimodo: what each is, its licence, what it could bring to the engine, its limits, and the steps to integrate it. Also the 2026-12-21 check of Humanoit, Voicebox, AC9 Cloth Sim, Mesh2Hair and Foil, with a recommendation for each: embed, use as a local service, or only add the feature in our editor (written from the projects' own pages; none was installed or tested) |
| [Floor plans and map areas as 3D content](floorplan-and-map-tools.md) | Tools for a 3D house from a floor plan (PlanTo3D, CAD-BLENDER-UNREAL-auto-flat, Floorplan CAD, PlanForge) and for a map area as terrain with buildings (three-map-terrain, map2threejs, ilu, meshcity and others); licences, inputs, outputs, and how to expose them as tools the editor's assistant and MCP clients can call |
| [Free asset sources](free-asset-sources.md) | External free 3D, 2D and audio assets (Kenney, NVIDIA SimReady and others): licences, formats, where to get them and how to bring them into the engine as GLB/STL/voxel objects |
| [Engine audit: one system for each thing](engine-audit.md) | The audit of 2026-12-04 behind "one engine for all scenes": each thing the engine does (ground marks, water, vehicles, bodies, sound, particles, navigation, materials…), where it was done more than one way, and the merge that made it one; what is left is in [the engine plan](../plans/engine-plan.md) |
| [A photo to a 3D model, a video to a clip](local-3d-generation.md) | The two local features that run without an NVIDIA GPU: a 3D model from a photo or text, and an animation clip from a video; their setup and limits |
| [Lip reading, lip sync and face capture](lip-sync-and-lip-reading-tools.md) | Tools for capturing a film's lip, eye and head motion onto a head model, and for reading speech from a silent video |

## Not yet described here

The features built in [PLAN2](../plans/PLAN2.md) phases A–I that the pages above do not cover yet
(the crag climber, the temple as an object of objects, trees through the seasons, rain on
everything, glass and windows, weather zones, flood lights, alarms (the gravity and time zones are in [physics-and-sound.md](physics-and-sound.md#gravity-and-time-zones-simgravityjs-simtimezonesjs)),
the human acts (C4, sitting, bound hands, the laser cutter, the spear, the bow), the catapult) are
described for now by their plan sections and shown on the showcase page (`showcase.html`, a card
per scene with its links and how to try it). The SUV and its crash, the military vehicles (the
armour range) and the furnished house (PLAN2 K) are described in the pages above.

## Project layout

```
src/sim/        simulation (no dependencies): materials, world grid, solid + air physics, weather, the kraken (kraken.js)
src/physics/    rigid bodies (no three.js): shapes, contacts, solver, joints, CCD, sleeping, ragdolls, vehicle adapters
src/sim/gpu/    the air model as WebGPU compute (kernels, layout, emulation); sim/solverBackend.js picks CPU / GPU
src/models/     parameterised models and the voxeliser
src/render/     three.js rendering: voxels or smooth surfaces, flames/sparks, particle or
                volumetric smoke/steam, rain, extinguisher spray, debris, view
src/ai/         people and creatures: senses, path finding, squads, skills, tactics, the dragon
src/walk/       the player: the walk-through (firefighter), flying the jet and the helicopter, driving, rowing, climbing
src/audio/      procedural sound, synthesised from physics (physics.js: modes, flows, propagation)
src/editor/     the editor: Play / Edit world / Rig / Terrain (Story in src/story), outliner, gizmo, palette, scene library, terrain areas
src/operator/   the human figure: the operator rig, its sculpt and shader, ragdoll, driving poses, squad view
src/rig/        the character stage (stage.js: soldiers and the dragon; the editor's Rig mode; agentPanel.js, overlays.js)
src/camp/       the drone operations camp stage (stage.js; opened from the editor)
src/city/       the city (no three.js): its layout, floor plans, furniture, streets, traffic and residents' life
src/rail/       the railway (no three.js but train.js, which re-exports the drawn train): the line, routes, train dynamics, signals, timetable, riders, walk bodies aboard
src/ship/       the frigate (no three.js): her layout, sails, rigging, hull, anchors, guns, crew and their clips, the sailing master,
                under way (frigateWorld.js, frigateDecks.js); the sea battle (battle.js, tactics.js, shipDamage.js, shipParts.js: piece by piece, nations.js);
                the shipyard (shipyard.js: the shipwrights who mend her)
src/voyage/     voyages (no three.js): routes planned by sea, boats from harbour to harbour, the crews ashore (camp, tavern),
                their clothes (dress.js), the frigates on routes (ships.js)
src/intro/      the intro movie: its scene (Wreck Point), script and director, the node stage and the browser's player
src/office/     the office raid film: its world (the motorway, the office and lab), script, director, the node stage and the browser's film
src/story/      the Story mode: storylines, conversations with agents, the dialogue box, the runner in Play
src/cinema/     film cameras and the movie: lenses, depth of field, the look, keyframes, moves,
                shot list (pure), and the director that plays it (render/cinePost.js: effects)
src/ui/         menu helpers (what is relevant in a menu), settings, overlays, the frigate's orders panel
src/main.js     app, controls panel, HUD, tools, zones
public/examples/scenes/  the built-in scenes, as files (src/scenarios.js was removed in PLAN3 HE)
src/*.js        the big scenes and worlds: fantasyWorld.js, portCity.js
scripts/        headless runner, profiler and tracing helpers, bench.js (a scenario's step times)
test/           node:test suites
```
