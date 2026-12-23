# My own game engine

**Live worlds. Built with AI. Played anywhere.**
*Where the world simulates itself, and AI builds it with you: in your browser, at the best your hardware can give.*

A browser-based game engine and world editor, built around a physically inspired simulation
(fire, heat, water, weather, destruction) on parameterisable 3D models.
Objects are built from voxels of real materials. Heat conducts through them, they
dry, melt, pyrolyse, ignite, burn, char and collapse. Flames, hot gas and radiation
spread the fire to neighbouring objects. Smoke and steam depend on the material,
on how hot it is compared with its surroundings, and on the weather (wind, rain,
fog, humidity).

Around the fire it has grown into a world: islands, a carrier, a Fantasy world of places, the
weather and the sky, water and the sea, vehicles you drive and fly, and people (soldiers,
guards, a dragon) with senses, skills and squad tactics, all on one voxel simulation with an
editor to build scenes in.

Built with [three.js](https://threejs.org) and [lil-gui](https://lil-gui.georgealways.com). The simulation core
(`src/sim`) has no dependencies and also runs headless in Node.

**The documentation starts at [docs/README.md](docs/README.md)**: the engine as it is now ([docs/engine](docs/engine/README.md)),
the plans and their history ([docs/plans](docs/plans/README.md)), the local AI setup and the showcase.

## Running it

```bash
npm install
npm run serve      # the app without a bundler: http://localhost:5173/
```

Then open:

- **<http://localhost:5173/>**: the editor and the world (Play, Edit world, Rig).
- **<http://localhost:5173/showcase.html>**: a tour of every feature, a card for each with what you
  will see and its links. Start here to see what the engine does.
- **<http://localhost:5173/help.html>**: the help: the controls (from your key bindings), the
  editor's modes, and how to try each showcase card. **F1** opens it over the showcase, the editor
  and the game, on the page for where you are.

`npm run serve` (`scripts/serve.mjs`) serves the source as it is, with an import map for `three`
and `lil-gui`; nothing is built. Where Vite can run, `npm run dev` does the same with a bundler,
and `npm run build` makes a static build in `dist/` (relative paths, works on GitHub Pages).
`npm run headless -- campfire 600` runs a scenario without rendering and prints what happens.
Deep links open a scene directly, e.g. `?scenario=catacombs` (a scene of `public/examples/scenes/`).

## Tests

```bash
npm test                                # all: the physics, scene, AI and vehicle suites (node:test)
npm run test:file -- test/gas.test.js   # one suite (node --test, the arguments passed on)
git submodule update --init             # once: vendor/drones, which test/camp.test.js needs
```

The full suite takes about 35–40 minutes. A few tests fail now and then under a loaded machine;
they are listed in [performance: known limits](docs/engine/rendering/costs-and-limits.md#known-limits).

What is left to do, and how a round of agent work runs (one worktree per package): [docs/plans/PLAN.md](docs/plans/PLAN.md).
Fixing failing tests with a local model (Continue + Ollama in VS Code): [docs/local-ai-continue.md](docs/local-ai-continue.md).
The Ollama benchmark script, its results and the best performance settings: [docs/local-ai-benchmark.md](docs/local-ai-benchmark.md).
Offloading Qwen or TRELLIS.2 to a rented GPU server (Thunder Compute and others): [docs/engine/gpu-offload.md](docs/engine/gpu-offload.md).

## The source

| Folder | What is in it |
|---|---|
| `src/sim/` | the simulation (no dependencies): materials, the world grid, solid and air physics, weather, water, fire; `src/sim/gpu/` the air model as WebGPU compute |
| `src/physics/` | rigid bodies (no three.js): shapes, contacts, joints, ragdolls, the vehicles' cores |
| `src/models/` | parameterised models (houses, trees, vehicles, places, terrain...) and the voxeliser |
| `src/render/` | three.js rendering: voxels or smooth surfaces, flames, smoke, sky, sea, trees, effects |
| `src/ai/` | people and creatures: senses, path finding, squads, skills, tactics, the dragon |
| `src/operator/` | the human figure: the operator rig, its sculpt, ragdoll and poses |
| `src/player/` | the player: walking, flying, driving, rowing, riding, climbing; `player/view/` the views and the scope |
| `src/vehicles/` | one folder per vehicle, all that is its own: `ship/` (the frigate: layout, sails, rigging, anchors, damage, the cannon), `sub/` (the submarine and its torpedo), `train/`; `core/` what every vehicle shares |
| `src/world/` | the world's systems: `gen/city/` (the generated city), `transport/<system>/` what the vehicles run on (`rail/`: the line, routes, timetable, trains, riders; `sea/`: the sea routes, voyages, ships, the shipyard; `port/`: the container terminal), `life/` (crowds, traffic, police) |
| `src/people/`, `src/story/`, `src/files/` | people's kit (`people/kit/outfits.js`: outfits from the library); Story mode and conversations; reading the project's files (`files/publicFiles.js`) |
| `src/audio/` | procedural sound synthesised from the physics |
| `src/editor/` | the editor: Play / Edit world / Rig, outliner, palette, terrain areas, panels |
| `src/rig/` | the character and vehicle stage (the editor's Rig mode) |
| `src/cinema/` | film cameras and the in-game movie |
| `src/editor/camp/` | the drone operations camp stage |
| `src/main.js` | the app (panels, HUD, tools, zones); the built-in scenes are files in `public/examples/scenes/` |
| `scripts/`, `test/` | the dev server, headless runner and profiler; the node:test suites |

The full layout is in [docs/engine](docs/engine/README.md#project-layout).

## What the engine supports

The detailed documentation, by topic, is in [docs/engine](docs/engine/README.md):

- [The editor](docs/engine/editor/editor.md) (`docs/engine/editor/`): the modules and modes (Play, Edit world, the Rig, Objects, Groups, Story, Terrain), films, the assistant, projects and files.
- [Fire, air and materials](docs/engine/fire-and-air.md): heat, burning, melting and collapse; smoke and steam; the air grid and its pressure solve; gas; the model's limits.
- [Physics and sound](docs/engine/physics-and-sound.md) (`physics/`, `sound/`): rigid bodies, impacts, blasts and ballistics, destruction, floating, lines and cloth; sound from the physics, the scene's sound and voices.
- [Weather, sky and water](docs/engine/weather/README.md) (`weather/`): the sky and clouds, seasons, snow, ice and hail, lightning, water on the land, the sea and storms, sea life, nature's forces.
- [The world](docs/engine/world/README.md) (`world/`): places and zones, every model, terrain and vegetation, the Fantasy world, the Port city, the carrier.
- [Vehicles](docs/engine/vehicles.md) (`vehicles/`): cars and bikes, aircraft, armour, the railway, the frigate and the sea battle, the submarine, the people in a vehicle.
- [Creatures](docs/engine/creatures/README.md) (`creatures/`) and [the walk-through](docs/engine/walk-through.md): the animals, the dragon and the phoenix; the firefighter on foot.
- [People](docs/engine/people/README.md) (`people/`): bodies, anatomy, faces, clothes and kit, senses, skills, weapons, tactics, magic, climbing, the city's crowds.
- [Rendering and performance](docs/engine/rendering/README.md) (`rendering/`): why voxels, computing only what is active, the GPU solvers, materials and light, quality tiers and culling.

The latest additions (rain, glass, clouds and weather zones, flood lights, alarms, gravity
zones, new human acts, the catapult, the military vehicles) are described by their sections in
[PLAN2](docs/plans/history/PLAN2.md) and shown on the showcase page.

## What is still missing

Where the engine stands next to Blender, Godot and Jolt, and what we do about it: [docs/positioning.md](docs/positioning.md).

What is still open is in **one plan**, [docs/plans/PLAN.md](docs/plans/PLAN.md): by focus area (code to files,
people, creatures, vehicles, world, simulation, the AAA look and its roadmap A0–A15, performance, the editor, the
assistant and outside tools, making a game, showcases, tests), each item (FEAT-n, ENG-n, AAA-n) with its priority and
size, plus what is parked and the decisions taken.

What is done is in [the done items](docs/plans/history/done-items.md); what was planned and built before (PLAN1, PLAN2,
PLAN3's phases M–HO, and the old features, engine and AAA plans) is in [the plans' history](docs/plans/history/README.md).
