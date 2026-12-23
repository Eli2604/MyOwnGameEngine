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
they are listed in [performance: known limits](docs/engine/performance-and-rendering.md#known-limits).

The next round of agent work, decided and ready to run (one worktree per package): [docs/plans/next-agents.md](docs/plans/next-agents.md).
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
| `src/walk/` | the player: walking, flying, driving, rowing, climbing |
| `src/audio/` | procedural sound synthesised from the physics |
| `src/editor/` | the editor: Play / Edit world / Rig, outliner, palette, terrain areas, panels |
| `src/rig/` | the character and vehicle stage (the editor's Rig mode) |
| `src/cinema/` | film cameras and the in-game movie |
| `src/camp/` | the drone operations camp stage |
| `src/main.js` | the app (panels, HUD, tools, zones); the built-in scenes are files in `public/examples/scenes/` |
| `scripts/`, `test/` | the dev server, headless runner and profiler; the node:test suites |

The full layout is in [docs/engine](docs/engine/README.md#project-layout).

## What the engine supports

The detailed documentation, by topic, is in [docs/engine](docs/engine/README.md):

- [The editor, the panels and the tools](docs/engine/editor-and-tools.md): Play, Edit world and Rig; film cameras; scenarios, weather and view panels; the tools and deep links.
- [Fire, air and materials](docs/engine/fire-and-air.md): heat, burning, melting and collapse; smoke and steam; the air grid and its pressure solve; gas; the model's limits.
- [Impacts, rigid bodies, floating and sound](docs/engine/physics-and-sound.md): damage and blasts; sound from the physics; Archimedes; the rigid-body engine and ragdolls.
- [Weather, sky and water](docs/engine/weather-sky-water.md): sun and moon by the date, seasons, snow and ice, lightning, rivers and the mill, the volcano, the sea and storms.
- [The world: places, zones, models and terrain](docs/engine/world-and-places.md): places and zones, every model and its parameters, terrain, objects of objects, the scene file format, the drone camp.
- [Vehicles](docs/engine/vehicles.md): the helicopter, cars, the jet and space, the SUV, the vehicles on the physics engine.
- [The walk-through, enemies and creatures](docs/engine/walk-through-and-creatures.md): the firefighter on foot, the guards, the dragon, the phoenix.
- [People and AI](docs/engine/people-and-ai.md): soldiers and fire teams, anatomy, senses, skills, weapons, tactics, magic, climbing, ropes.
- [Performance and rendering](docs/engine/performance-and-rendering.md): why voxels, computing only what is active, the GPU solvers, quality and detail.

The latest additions (rain, glass, clouds and weather zones, flood lights, alarms, gravity
zones, new human acts, the catapult, the military vehicles) are described by their sections in
[PLAN2](docs/plans/PLAN2.md) and shown on the showcase page.

## What is still missing

Where the engine stands next to Blender, Godot and Jolt, and what we do about it: [docs/positioning.md](docs/positioning.md).

What is still open is in three plans, indexed by [docs/plans](docs/plans/README.md):

- [the AAA plan](docs/plans/AAA-plan.md): the look (people, fur and feathers, foliage, terrain, water, light,
  shadows, sky, post-processing), its roadmap A0–A15, the decisions it needs, and the look notes as AAA-n items;
- [the engine plan](docs/plans/engine-plan.md): how it runs (the "one engine" leftovers, performance, seamless
  areas and streaming, the GPU solvers, the renderer path, saves, the test tooling), as ENG-n items;
- [the features plan](docs/plans/features-plan.md): what you can do (the open requests, the editor's and the
  assistant's gaps, showcases, missing behaviour, the known bugs), as FEAT-n items.

What was planned and built before (PLAN1, PLAN2, and PLAN3's phases M–HO with a one-line result each) is in
[the plans' history](docs/plans/history/README.md).
