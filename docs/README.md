# The documentation

The map of the documentation: where to start, and where each kind of page lives.

## Start here

- [The project's README](../README.md): what the engine is, how to run it (`npm run serve`), the tests, the source folders.
- In the running app, `showcase.html` is a tour of every feature (a card each, with what you will see) and `help.html`
  the help (the controls, the editor's modes, how to try each card; **F1** opens it anywhere).
- [Where the engine stands](positioning.md): next to Blender, Godot and Jolt, Unity and Unreal, and what we do about it.

## The engine: how it works now

[docs/engine/](engine/README.md) describes the engine **as it is now**, per subsystem: what it does, how to use it, its
files and its limits. Its index lists every page and the project layout. Start with the
[simulation core](engine/sim-core.md) (what every part shares) and the subsystem you are working on. History (which
phase built what, what was tried) is in the plans' history and in git, linked from there rather than repeated.

The subsystems, a folder each: [the editor](engine/editor/editor.md), [people](engine/people/README.md),
[creatures](engine/creatures/README.md) and [the walk-through](engine/walk-through.md), [vehicles](engine/vehicles.md),
[physics and sound](engine/physics-and-sound.md), [rendering](engine/rendering/README.md),
[weather, sky and water](engine/weather/README.md), [the world](engine/world/README.md), plus
[fire and air](engine/fire-and-air.md) and [the simulation core](engine/sim-core.md). What the rewrite of 2026-12-23
dropped as out of date is listed in [the history](plans/history/README.md#what-the-rewrite-dropped).

## The plans: what is next, and what was done

[docs/plans/](plans/README.md) indexes the active plans: [the features plan](plans/features-plan.md) (`FEAT-n`, the main
to-do list), [the AAA plan](plans/AAA-plan.md) (`AAA-n`, the look), [the engine plan](plans/engine-plan.md) (`ENG-n`, how
it runs), the working lists ([code to files](plans/code-to-files.md), [model extraction](plans/model-extraction.md),
[leftovers](plans/leftover-plan.md)) and [the next agents' round](plans/next-agents.md).
[The history](plans/history/README.md) holds Plan 1, Plan 2, Plan 3 (phases M–HO, by phase group, with an index of every
phase and its one-line result) and the old [TODO](TODO.md).

## Local AI and outside tools

- [Fixing tests with a local AI](local-ai-continue.md): Continue and Ollama in VS Code, set up to run, read, edit and
  rerun a failing test.
- [The Ollama benchmark](local-ai-benchmark.md): the script, its results and the best performance settings.
- [GPU offload](engine/gpu-offload.md): heavy work (a Qwen coding model, TRELLIS.2) on a rented GPU server.
- [The assistant's architecture](engine/assistant-architecture.md): the editor's assistant (Ollama, the MCP bridge),
  annotations, motion capture and model generation, and how they fit together.
- [3D models generated locally](engine/local-3d-generation.md), [lip sync and lip reading](engine/lip-sync-and-lip-reading-tools.md),
  [floor plans and map areas](engine/floorplan-and-map-tools.md), [free asset sources](engine/free-asset-sources.md) and
  [open-source tools](engine/open-source-tools.md): what outside tools could bring and how they are wired in.

## Showcase

- [Search and rescue at the farmhouse](showcase/rescue-team-script.md): the MCP test drive's script, a whole scene built
  by an AI client through the engine's MCP server; its captures are in [showcase/shots/](showcase/shots/).
- [The walkthrough: one scene from map to trailer](engine/walkthrough-architecture.md): the editor's tools as one
  workflow, stage by stage.

## Checking the links

`node scripts/checkDocLinks.mjs` resolves every relative link and `#anchor` in these pages and the doc links cited in
code comments under `src/`, and lists the broken ones (`test/docLinks.test.js` runs it).
