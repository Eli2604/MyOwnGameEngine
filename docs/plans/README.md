# The plans

What is planned, what is being worked on, and what was done. Item IDs are stable: `FEAT-n` (what you can do),
`AAA-n` (the look), `ENG-n` (how the engine runs). How the engine works **today** is not here but in
[the engine docs](../engine/README.md); the map of all the documentation is [docs/README.md](../README.md).

## Active plans

| Plan | What it holds |
|---|---|
| [The features plan](features-plan.md) | **What you can do**: the open requests, the editor's and the assistant's gaps, the library files, the showcases, missing behaviour and the known bugs, as `FEAT-n` items with priority and status; its header line has the counts. The main to-do list. |
| [The AAA plan](AAA-plan.md) | **The look**: what stands between the engine and an AAA look (people, fur and feathers, foliage, terrain, water, light, shadows, sky, post-processing), the open data and tools to close it, its roadmap A0–A15 and decisions, as `AAA-n` items. |
| [The engine plan](engine-plan.md) | **How it runs**: the "one engine" leftovers, performance and culling, seamless areas and streaming, the GPU solvers, the renderer path, saves and the test tooling, as `ENG-n` items. |
| [Code that should be files](code-to-files.md) | The audit of `src/` (2026-12-17): which code is a kind's behaviour (a rig file), a world (a scene file) or geometry (a library object), and the plan to move it (FEAT-205, FEAT-206). |
| [Model extraction](model-extraction.md) | The models still built in code (FEAT-200) and, for each, where its logic goes after extraction; the working order. |
| [The leftover plan](leftover-plan.md) | The user's leftovers after the work of 2026-12-19: failing tests, clean-ups and small features, ticked as done. |
| [The next agents](next-agents.md) | The current round of agent work (decided 2026-12-23): its packages, one agent each in its own worktree, and the rules every agent follows. |

How they relate: the features, AAA and engine plans hold the items; the next-agents page picks a round of them for
agents to build; code-to-files, model-extraction and the leftover plan are working lists for particular threads.
When an item is built, its plan marks it done and the work is recorded in git (and, for the phases up to HO, in the
history below).

## History

[The plans' history](history/README.md) indexes what was planned and built before, kept as it was written:

- [Plan 1](PLAN1.md) and [Plan 2](PLAN2.md) (phases A–L), both done;
- [Plan 3](PLAN3.md), phases M–HO (2026), split by phase group into [history/](history/README.md), with every phase
  and its one-line result;
- [the old TODO list](../TODO.md), split on 2026-12-11 into the features, AAA and engine plans.

Related pages outside this folder: [positioning](../positioning.md) (where the engine stands next to Blender, Godot
and Jolt; its items are in the features plan).
