# What the engine supports

The engine **as it is now**, by subsystem: what it does, how to use it, its files and its limits. This is the engine's
index; the map of all the documentation is [docs/README.md](../README.md), the overview the project's
[README](../../README.md). Which phase built what, and what was tried, is in [the plans' history](../plans/history/README.md)
and in git. What is still missing is in [the plan](../plans/PLAN.md): one list by focus area (code to files, people, creatures,
vehicles, world, simulation, the AAA look, performance, the editor, the assistant, making a game, showcases, tests) and
priority. Where the engine stands now, where the plan takes it and next to which tools, with the scenes that show each capability: [positioning.md](../positioning.md).

## The subsystems, one folder each

Each subsystem has a folder of pages, one subject per file of readable size, describing it as it is now. The old
single pages (right column) are kept as indexes: every old section heading is still there, pointing to where its
content is now, so old links and code comments still land.

| Subsystem | Its subjects | The old page, now an index |
|---|---|---|
| [The editor](editor/editor.md) (`editor/`) | the editor and its modules and modes, [Play](editor/play.md), [projects and files](editor/projects-and-files.md), [the Objects module](editor/objects-editor.md) and [rigging an object](editor/objects-rigging.md), [the Rig](editor/rig.md) and [rig files](editor/rig-files.md), [the animation editors](editor/animation-editor.md), [Groups](editor/groups.md) and [the group behaviour graph](editor/group-behaviour-graph.md), [Story](editor/story.md), [game logic](editor/game-logic.md), [films](editor/films.md), [Terrain](editor/terrain-tools.md), [the assistant](editor/assistant.md), [annotations](editor/annotations.md), [the model library](editor/model-library.md), [vehicle parts](editor/vehicle-parts.md), [internals](editor/editor-internals.md) | [editor-and-tools.md](editor-and-tools.md) |
| [People](people/README.md) (`people/`) | bodies, anatomy, hair and faces, clothes and kit, skills and gear, senses, combat and weapons, squad tactics, climbing and ropes, magic, battle formations, the city's crowds | [people-and-ai.md](people-and-ai.md) |
| [Creatures](creatures/README.md) (`creatures/`) and [the walk-through](walk-through.md) | the land animals, sea creatures, the dragon and the phoenix, the animals' lives; walking through a scene as a firefighter | [walk-through-and-creatures.md](walk-through-and-creatures.md) |
| [Vehicles](vehicles.md) (`vehicles/`) | [vehicle physics](vehicles/vehicle-physics.md), [cars and bikes](vehicles/cars.md), [aircraft](vehicles/aircraft.md), [armour](vehicles/armour.md), [the people in a vehicle](vehicles/people-in-vehicles.md), [the railway](vehicles/rail.md), [the frigate](vehicles/frigate.md), [her crew and voyages](vehicles/ship-crew-and-voyages.md), [the sea battle](vehicles/sea-battle.md), [the submarine](vehicles/submarine.md) | [vehicles.md](vehicles.md) |
| [Physics](physics-and-sound.md) (`physics/`) | [rigid bodies](physics/rigid-bodies.md), [impacts and quakes](physics/impacts-and-quakes.md), [ballistics and blasts](physics/ballistics-and-blasts.md), [destruction](physics/destruction.md), [floating](physics/floating.md), [lines, cloth and soft bodies](physics/lines-cloth-and-soft-bodies.md), [cables](physics/cables.md), [gravity and time zones](physics/gravity-and-time-zones.md), [forces from a rig](physics/rig-forces.md) | [physics-and-sound.md](physics-and-sound.md) |
| [Sound](physics-and-sound.md) (`sound/`) | [sound from the physics](sound/physics-sounds.md), [the scene's sound and the voices](sound/scene-and-voices.md) | [physics-and-sound.md](physics-and-sound.md) |
| [Rendering and performance](rendering/README.md) (`rendering/`) | voxels and performance, the GPU solvers, the renderer core (and shapes from library files), materials, lighting, quality tiers, culling, particles, reflections, the people drawn, scene looks, costs and limits | [performance-and-rendering.md](performance-and-rendering.md) |
| [Weather, sky and water](weather/README.md) (`weather/`) | the sky and clouds, snow, ice and hail, trees, lightning and the volcano, water on the land, the water engine, the sea and shore, waves and spray, sea life, nature's forces | [weather-sky-water.md](weather-sky-water.md) |
| [The world](world/README.md) (`world/`) | places and zones, models (and models read from their files), terrain and vegetation, the Fantasy world, the Port city, the carrier world | [world-and-places.md](world-and-places.md) |

## The other pages

| Page | What it covers |
|---|---|
| [Known limitations](known-limitations.md) | Limits by design or by a technical ceiling (the teeth strip's slots, the WebGPU skin mask, …): what happens and why, so they are not asked again |
| [The AI assistant, motion capture and model generation: architecture](assistant-architecture.md) | How the editor's assistant (Ollama, the MCP bridge), spatial annotations, motion capture from video and 3D models from a photo or text fit together, with diagrams; its tools by group and size, what it authors, and its planned tools; and which open-source parts they use (MediaPipe, TRELLIS.2, UniRig) and why |
| [The walkthrough: one scene from map to trailer](walkthrough-architecture.md) | The editor's tools as one workflow, with diagrams: terrain from a map, buildings from floor plans, a 3D model split into parts, voice, lip sync, motion, hair and cloth, then the final scene, film cameras and a trailer outline; today's tools (water paths, layouts with parameters, rig files, groups, game logic) and where the routing editor, sea routes and the strategy map slot in; each stage names its mode, code, assistant tool and outside helper |
| [GPU offload: rented GPU servers](gpu-offload.md) | Offloading heavy work (Qwen coding model, TRELLIS.2) to a rented GPU server such as Thunder Compute: opt-in settings in Continue and the editor, the Thunder MCP server, SSH tunnel vs https, safety and cost checks |
| [Fire, air and materials](fire-and-air.md) | How the physics works: materials, heat, drying, pyrolysis, burning, melting, collapse, smoke and steam; the air grid and its pressure solve (wind through doorways, candles in a draught); tear gas and smoke; the model's limitations |
| [The simulation core](sim-core.md) | What every part shares, done one way: the world's events read through a cursor per consumer (sim/events.js); the simulation's own random stream apart from the renderer's and the audio's, and the seeded generators for placement (sim/rng.js); id counters saved with a game (sim/ids.js); parameters where 0 means "auto"; one meaning per name |
| [Open-source tools: what they could bring, and how to integrate them](open-source-tools.md) | LATO.2, AutoRemesher, QuadriFlow, Flecs ECS, Jolt Physics, Lua scripting, Gaussian Splat Lite and Kimodo: what each is, its licence, what it could bring to the engine, its limits, and the steps to integrate it. Also the 2026-12-21 check of Humanoit, Voicebox, AC9 Cloth Sim, Mesh2Hair and Foil, with a recommendation for each: embed, use as a local service, or only add the feature in our editor (written from the projects' own pages; none was installed or tested) |
| [Multiplayer: PurrNet Cheetah evaluated](net/cheetah-evaluation.md) | PurrNet's Cheetah (MIT, deterministic rollback netcode with a Three.js/Vite package) checked against FEAT-154: what it is, why it does not fit our plain-JS voxel simulation (its compiled simulation subset and own physics, a 70 MB toolchain, its relay), the recommendation (not adopted; WebRTC data channels with a WebSocket fallback, host-authoritative, prediction for the local player) and the ideas taken from it |
| [Floor plans and map areas as 3D content](floorplan-and-map-tools.md) | Tools for a 3D house from a floor plan (PlanTo3D, CAD-BLENDER-UNREAL-auto-flat, Floorplan CAD, PlanForge) and for a map area as terrain with buildings (three-map-terrain, map2threejs, ilu, meshcity and others); licences, inputs, outputs, and how to expose them as tools the editor's assistant and MCP clients can call |
| [The scripts](scripts.md) | What each script in scripts/ and tools/authoring/ is for and how to run it (the dev server, the checks, the runners, the assistant's helpers, the authoring tools), and the rule: a one-off generator is run, its output committed and the script deleted |
| [Free asset sources](free-asset-sources.md) | External free 3D, 2D and audio assets (Kenney, NVIDIA SimReady and others): licences, formats, where to get them and how to bring them into the engine as GLB/STL/voxel objects |
| [Engine audit: one system for each thing](engine-audit.md) | The audit of 2026-12-04 behind "one engine for all scenes": each thing the engine does (ground marks, water, vehicles, bodies, sound, particles, navigation, materials…), where it was done more than one way, and the merge that made it one; what is left is in [the engine plan](../plans/PLAN.md) |
| [The showcase audit: what each scene still builds in code](files/showcase-audit.md) | Every showcase scene and scenario (FEAT-482, 2026-12-31): what each still builds from code instead of files (objects, rigs, scenes, data), each generator left in src/models and elsewhere with its port and size or the reason it stays, and every link to open for the lead's run (loads, plays, frame rate, faults) |
| [Where the code lives: the src/ layout](src-layout.md) | The target layout of src/ by subsystem (engine code by what it does, content in files), the file-by-file table for the folders named after one place or thing (ship, sub, voyage, rail, walk, city, camp, data, groups…), the duplicates to merge, and the order of the move ([FEAT-234](../plans/PLAN.md#feat-234)) |
| [A photo to a 3D model, a video to a clip](local-3d-generation.md) | The two local features that run without an NVIDIA GPU: a 3D model from a photo or text, and an animation clip from a video; their setup and limits |
| [Lip reading, lip sync and face capture](lip-sync-and-lip-reading-tools.md) | Tools for capturing a film's lip, eye and head motion onto a head model, and for reading speech from a silent video |

## Not yet described here

The features built in [PLAN2](../plans/history/PLAN2.md) phases A–I that the pages above do not cover yet
(the crag climber, the temple as an object of objects, trees through the seasons, rain on
everything, glass and windows, weather zones, flood lights, alarms (the gravity and time zones are in [physics/gravity-and-time-zones.md](physics/gravity-and-time-zones.md)),
the human acts (C4, sitting, bound hands, the laser cutter, the spear, the bow), the catapult) are
described for now by their plan sections and shown on the showcase page (`showcase.html`, a card
per scene with its links and how to try it). The SUV and its crash, the military vehicles (the
armour range) and the furnished house (PLAN2 K) are described in the subsystem pages above.

## Project layout

```
src/sim/        simulation (no dependencies): materials, world grid, solid + air physics, weather, the kraken (kraken.js)
src/physics/    rigid bodies (no three.js): shapes, contacts, solver, joints, CCD, sleeping, ragdolls, vehicle adapters
src/sim/gpu/    the air model as WebGPU compute (kernels, layout, emulation); sim/solverBackend.js picks CPU / GPU
src/models/     parameterised models and the voxeliser
src/render/     three.js rendering: voxels or smooth surfaces, flames/sparks, particle or
                volumetric smoke/steam, rain, extinguisher spray, debris, view
src/ai/         people and creatures: senses, path finding, squads, skills, tactics, the dragon
src/player/     the player: the walk-through (firefighter), flying the jet and the helicopter, driving, rowing, riding, climbing (player/view/: views)
src/audio/      procedural sound, synthesised from physics (physics.js: modes, flows, propagation)
src/editor/     the editor: Play / Edit world / Rig / Terrain (Story in src/story), outliner, gizmo, palette, scene library, terrain areas
src/operator/   the human figure: the operator rig, its sculpt and shader, ragdoll, driving poses, squad view
src/rig/        the character stage (stage.js: soldiers and the dragon; the editor's Rig mode; agentPanel.js, overlays.js)
src/editor/camp/   the drone operations camp stage (stage.js; opened from the editor); src/editor/groups/ the Groups panel and stage
src/vehicles/   one folder per vehicle, all that is its own (no three.js): ship/ the frigate (layout, sails, rigging, anchors, decks, under
                way, fire, machines, parts, damage, the cannon); sub/ the submarine (layout, sim, world, the torpedo); train/ train
                dynamics, the train, boarding; core/ what every vehicle shares (deck ragdolls, boarding clips)
src/world/      the world's systems (no three.js): gen/city/ the generated city (layout, floor plans, furniture, streets);
                transport/ the one route and service model (routes.js, schedule.js, service.js: world/transport.md);
                transport/<system>/ what the vehicles run on, network + service + passengers: rail/ (line, route, plan, timetable,
                trains, riders), sea/ (route, voyages, ships, ashore, spots, the shipyard), port/ (the terminal),
                air/ (airports' layouts, flights' phases, the runway's bookings: world/transport.md);
                life/ (residents' life, crowds, traffic, police, riots)
src/ai/commanders/  the sea battle, the sailing master, naval tactics, the sub's captain, the pursuit; src/ai/crews/ the crews and their clips
src/physics/floating/  the frigate's and the submarine's hulls in the sea; src/people/kit/ outfits read from the library; src/files/ the project's files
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
