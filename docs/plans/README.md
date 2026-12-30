# The plans

**[The plan](PLAN.md)** is the one list of what is left to do (since 2026-12-23): by focus area, each item with its
priority (P0–P3) and size, the open part only. It also says how a round of agents runs and the rules every agent
follows, what is parked and the decisions taken. Item ids are stable: `FEAT-n` (new items take the next number),
`ENG-n` (how the engine runs), `AAA-n` (the look); `PLAN.md#feat-123` links to one.

How the engine works **today** is not here but in [the engine docs](../engine/README.md); the map of all the
documentation is [docs/README.md](../README.md).

| Page | What it holds |
|---|---|
| [The plan](PLAN.md) | What is left, by focus area and priority; how a round runs; parked items; decisions. |
| [User checks](PLAN.md#user-checks) | The checks that need a person (motion and looks by eye, the editor by hand, the GPU's numbers), with their items in `scripts/planChecks.data.mjs`; the waiting ones numbered in the plan, the answers in [the done items](history/done-items.md#user-checks-passed-and-failed). The old tests for tonight (retired 2026-12-24) and the 2026-12-23 automatic run: [history](history/test-tonight-2026-12-23.md). |
| [The done items](history/done-items.md) | Every item done (or the done part of one), with the engine page that describes it now and its history. |
| [The plans' history](history/README.md) | The old plans as they were written, and Plan 3's phases M–HO with a one-line result each. |
| [PLAN3](PLAN3.md) | The map of Plan 3's phases into [history/](history/README.md) (kept: many links cite its phase anchors). |

**Merged into the plan on 2026-12-23** (the full text of each is in [the history](history/README.md); the short pages
that pointed there from the old paths were removed the same evening): the features plan, the engine plan, the AAA plan (its gap analysis, asset pipeline, licence table and
knowledge sources are kept there as reference), the leftover plan, model extraction, code to files, the next agents'
round, the old TODO list, and Plan 1 and Plan 2 (done). What was dropped as obsolete in the merge:
[dropped-plans.md](history/dropped-plans.md).

**Finished topic plans** (moved to [the history](history/README.md#finished-topic-plans) once built): the hair growth
brushes (FEAT-417 to FEAT-422, finished 2026-12-30: [its history](history/hair-growth-brushes.md); how it works now:
[hair zones](../engine/people/hair-zones.md)).

Related pages outside this folder: [positioning](../positioning.md) (where the engine stands next to Blender, Godot
and Jolt; its items are in the plan).
