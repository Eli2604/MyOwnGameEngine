# To do: the index of the three plans

> **History.** This list was split on 2026-12-11 into the [features](plans/features-plan.md), [AAA](plans/AAA-plan.md) and [engine](plans/engine-plan.md) plans and is kept as the index it became; it is indexed in [the plans' history](plans/history/README.md). What is planned now: [the plans index](plans/README.md).

Where the engine stands next to Blender, Godot and Jolt: [positioning.md](positioning.md) (its items are in the features plan).

What is still open lives in three plans (split from this file on 2026-12-11, PLAN3 FX):

| plan | what it holds | items |
|---|---|---|
| [The AAA plan](plans/AAA-plan.md) | **The look**: people (faces, skin, hair, cloth), fur and feathers, foliage and trees, terrain, water, light, shadows, sky, post-processing. Its roadmap A0–A15 and the decisions D1–D12 the user is asked for; the look notes and look bugs in [section 8](plans/AAA-plan.md#8-backlog-absorbed-from-the-todo), each mapped to a roadmap step. | AAA-1 … AAA-24 |
| [The engine plan](plans/engine-plan.md) | **How it runs**: the "one engine" leftovers, performance and culling, seamless areas and streaming, the GPU solvers and the shared physics cores, the three.js/WebGPU path, scene files and saves, stability, the test and verification tooling. | ENG-1 … ENG-126 |
| [The features plan](plans/features-plan.md) | **What you can do**: the open requests, the MCP assistant's and the editor's gaps, library files, showcases, the behaviour still missing from what is built, and the [known bugs](plans/features-plan.md#known-bugs). | FEAT-1 … FEAT-213 |

**How items are named and prioritised.** Each item has a stable ID (`AAA-n`, `ENG-n`, `FEAT-n`) that does not change
when items move or are done; its old number here is kept in brackets ("FEAT-2 (was TODO 51)"; the list before the
split is in git at 9f1b188c). Each has a status (open, in progress, or done with its PLAN3 phase), a priority (P0 critical, P1 next,
P2 soon, P3 later) and a size (S a day's agent run, M two to three, L a week or more). When an item is done, mark it done with its phase in its plan and record the work in [PLAN3](plans/PLAN3.md);
drop it from the plan at the next tidy-up.

The leftovers after the work just finished (2026-12-19): [the leftover work plan](plans/leftover-plan.md).

**What is done** is recorded under its phase in [PLAN3](plans/PLAN3.md) (and the older [PLAN1](plans/PLAN1.md),
[PLAN2](plans/PLAN2.md)); what the engine does, and each part's *Known limits*, in [docs/engine](engine/README.md).

## New requests (not yet sorted)

Put a new request here (dated, in the user's words) until it is given an ID in one of the three plans.

- 2026-12-22 (P0) The deer animation issue (as in ... scene): the rigged animation looks like two overlapping deer.
- 2026-12-22 (P0) The arrow shooting animation (see pet yard): the bow isn't taken and the cord isn't spanned, etc.
- 2026-12-22 (P0) Tree growth seems capped in height and sometimes leads to floating trees (as in wildlife scene).
- 2026-12-22 (P0) Trail logic is not unified across scenes: in the freezing morning scene the driver and cars leave snow-packed footprints that look like a trail but are not ground marks; in motocross dust roosts look like trails. Make all moving entities stamp ground marks consistently.
