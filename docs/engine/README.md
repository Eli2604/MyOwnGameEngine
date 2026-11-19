# What the engine supports

The detailed description of the engine, by topic. These pages were the project's README; the
[README](../../README.md) now gives the overview, and [docs/TODO.md](../TODO.md) what is still
missing.

| Page | What it covers |
|---|---|
| [The editor, the panels and the tools](editor-and-tools.md) | Running it; the editor's Play, Edit world, Rig, Story and Terrain modes; film cameras and the in-game movie; drawn tracks (patrols with hold till a time and a halt, routes, boats); the scenarios, panels (simulation, weather, view), tools and deep links of Play; the game menu; agents and squads; models from real 3D files (the model library, the object editor); Story (the storylines) and conversations with agents; Terrain (the ground from above) |
| [Fire, air and materials](fire-and-air.md) | How the physics works: materials, heat, drying, pyrolysis, burning, melting, collapse, smoke and steam; the air grid and its pressure solve (wind through doorways, candles in a draught); tear gas and smoke; the model's limitations |
| [Impacts, rigid bodies, floating and sound](physics-and-sound.md) | Force, damage and shockwaves; blasts and the ground; sound synthesised from the physics; floating by Archimedes (boats, the carrier); the rigid-body engine in the voxel world; ragdolls (a man thrown alive drawn where the sim has his body) |
| [Weather, sky and water](weather-sky-water.md) | The sky by date and time, seasons, snow and ice; trees and grass in the wind; lightning; breath, dew and frost; the waterfall, river and mill; the volcano; the sea and storms; the island group; sea life (plants, fish schools, sharks, octopuses); the beach and wind-blown sand; reflection and refraction |
| [The world: places, zones, models and terrain](world-and-places.md) | A world of places and zones; the islands, catacombs, carrier and server room; scanned objects and ready-made assets; laundry on the line; every model and its parameters; terrain; objects of objects; adding a model; the temple; the scene file format; the drone operations camp; the Port city world; the city: its layout, its buildings, their insides; the river patrol base and the sea life as models |
| [Vehicles](vehicles.md) | The helicopter (crew, door guns, fast-rope, coming down) and flying it; driving a car; the jet and space; the luxury SUV; two wheels: the motorcycle and the bicycle; the people in a vehicle (getting in round the car, seated at the wheel, a crash: what it does to the car and to them, thrown out through the windscreen); the vehicles on the rigid-body engine |
| [The walk-through, enemies and creatures](walk-through-and-creatures.md) | Walking through as a firefighter (controls, tools, mask, health, sound); the undergrowth, trails in the grass, wading and mud; climbing an overhang; the guards; hyper-focus; the dragon; the phoenix; working dogs; cats, squirrels and rabbits; mice, snakes and birds; predators and what scares them off; animals fleeing fire, smoke and noise |
| [People and AI](people-and-ai.md) | The operator rig and fire teams; anatomy, x-ray and echo vision; takedowns, diversions, peeking; the squad's skill tree; the ambush; radios; magic and telekinesis; rock climbing; the headset camera and intel board; senses; expertise, weapons, hand-to-hand and throws as bodies (ragdolls), gear; team tactics; river patrols (day trips, a patrol dog, a boat); ropes; the retreat; wire on walls; the city's life (residents and traffic); the city's police, crime and riots, and the story "Riots in the streets" |
| [Performance and rendering](performance-and-rendering.md) | Why voxels; computing only what is active; the grid solvers on the GPU (WebGPU); adaptive quality; fine detail close up; the voxel size; many people (full figures within a budget, the far crowd instanced); shader compiles (lights and shadows fixed from the start); a fire's light in a big place |

## Not yet described here

The features built in [PLAN2](../plans/PLAN2.md) phases A–I (the test track and the SUV's body,
the crag climber, the temple as an object of objects, trees through the seasons, rain on
everything, glass and windows, clouds and weather zones, flood lights, alarms and gravity zones,
the human acts (C4, sitting, bound hands, the laser cutter, the spear, the bow), the catapult and
the military vehicles) are described for now by their plan sections and shown on the showcase
page (`showcase.html`, a card per feature with its link and how to try it).

## Project layout

```
src/sim/        simulation (no dependencies): materials, world grid, solid + air physics, weather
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
src/rig/        the character stage (stage.js: soldiers and the dragon; the editor's Rig mode)
src/camp/       the drone operations camp stage (stage.js; opened from the editor)
src/city/       the city (no three.js): its layout, floor plans, furniture, streets, traffic and residents' life
src/story/      the Story mode: storylines, conversations with agents, the dialogue box, the runner in Play
src/cinema/     film cameras and the movie: lenses, depth of field, the look, keyframes, moves,
                shot list (pure), and the director that plays it (render/cinePost.js: effects)
src/ui/         menu helpers (what is relevant in a menu)
src/main.js     app, controls panel, HUD, tools, zones
src/scenarios.js  built-in scenes
src/*.js        the big scenes and worlds: campIsland.js, fantasyWorld.js, heliBattle.js, portCity.js, smithyPlace.js
scripts/        headless runner, profiler and tracing helpers
test/           node:test suites
```
