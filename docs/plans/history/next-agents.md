# Next agents: the work decided on 2026-12-23

The work packages below were decided by the user on 2026-12-23, after the round that merged 16 agents
(FEAT-143/152/165/166/169/170/171/175/176/178/179/197/198/201/202/203/204/205/206/208, the Ollama orchestrator MCP)
and the user's ivy and route-network work into main. Each package is meant for **one agent in its own git worktree**.
They can run in parallel. Run them from any PC with this repository: nothing here depends on the machine that wrote it.

Items are tracked in the [features plan](features-plan.md) by their `FEAT-n`; what is done goes under its phase in
the newest PLAN3 history file (`docs/plans/history/plan3-*.md`, see [the history index](README.md); PLAN3.md
itself is now only a map of the phases). When a package is finished, tick it here (`[x]`) with its merge commit.

## How to run a round

1. **Start from main**, pulled. Create one worktree and branch per package (`git worktree add ../MOGE-wp-<n> -b wp-<n>`).
   Create worktrees **one at a time**: two `git worktree add` at once can fail half-way. If one fails, remove the half-made
   worktree (`git worktree remove -f -f`) and its branch (`git branch -D`), then retry.
2. **node_modules**: a fresh worktree has none. Either `npm ci` in it, or make a junction to the main checkout's
   (`cmd /c mklink /J node_modules ..\MyOwnGameEngine\node_modules`). Before removing a worktree, remove the junction
   first with `cmd /c rmdir node_modules`; never delete recursively through a junction.
3. **Give each agent** its package text below, plus the rules in "Rules for every agent".
4. **Merge** each finished branch into an integration branch (`git merge --no-ff`) in its own worktree. Run the tests
   there, fix what the merges broke, and only then merge the integration branch into main with `--no-ff` and push.
5. **Tests**: `npm test` (that is `node --test "test/**/*.test.js"`), plus `node scripts/codeObjects.mjs --check` and
   `node scripts/scenes.mjs check`. Compare against main: a failure that also fails on main is not the round's. On
   2026-12-23 main has known failures:
   - the route-network tests (`test/routeNet.test.js` 70–84) and the assistant tool-group tests (the user's route
     work in progress: `waypointProps`, `listWaypointProps`, `bakeWaypointProps`, `bakeRouteProps`,
     `proceduralPropsAtWaypoint` are in no tool group, and the read-only check sees `_routeNet` written into the scene);
   - `objectParts` over its tool budget (3446 > 3150);
   - `assistantScripts:64`, `frigateDrawingGolden`, the helicopter crash story (60), `renderCore` (no `src/intro`).
   - `scenes` and `vehiclePerf` are timing-sensitive: rerun them alone before calling them failures.

## Rules for every agent

- Plain ES modules on three.js r187, built with Vite. Read [docs/engine/README.md](../../engine/README.md) first.
- **Line endings**: JS and JSON are CRLF on disk and LF in git (autocrlf). `docs/plans/history/features-plan.md` and
  `docs/plans/history/code-to-files.md` are `-text` files stored with LF. Edit with tools that keep a file's endings; never `sed -i`.
- Shaders are patched only through `patchShader(m, name, fn)` in `src/render/shaderPatch.js` (a test forbids
  `onBeforeCompile =`).
- The assistant's tool table has a size budget per group (`test/assistantMcpLoad.test.js`); a new tool goes into a group,
  and its descriptions are kept short.
- Objects, rigs, figures and scenes are **files** (`public/library/objects/`, `public/examples/rigs/`, …), not code
  ([code-to-files](code-to-files.md)). Rig tuning uses grouped keys `'<group>.<key>'`, read with `tuned()` in
  `src/rig/rigTuning.js`.
- Don't touch files outside the package's scope when it can be avoided; say in the report which shared files you edited.
- Every package ends with: its tests passing, the features plan updated (status, and the counts in its header line),
  and a short report: what was done, what is left, and any question for the user.

## The packages

### WP-A · Rig fixes and the Rig's rain (FEAT-169, small fixes)  · P1 · M · merged 4fc52b9e
- [x] **Flags in the world**: the frigate's flags always stream aft, because `flagWind` stays at its default
  (`src/render/frigate.js` ~1455). Set it from the world's wind, as `src/render/rigShipWeather.js` (~235) does in the Rig.
- [x] **"mapped: plant" on non-plants**: the Rig lists the Forge, the Beehive, the Hand cart, the Dung heap and fence posts
  as plants. Fix the detection (`mappedInRig` in `src/rig/objects.js`, the motion map in `src/objects/motionMap.js`) so
  only plants get the wind's motion map.
- [x] **The palm shows twice** in the Rig (motion map and "rigged by its own skeleton"). Decided: **a plant is shown only
  by its motion map**. A skeleton entry stays only for things that are not motion-mapped.
- [x] **The torpedo's seeker** reads `fov` from its munition file (70°) instead of the tuned `homeCone` of 0.61 rad.
- [x] **Rain in the Rig (FEAT-169)**: rain on the sails, deck and rigging, using the wet traces of FEAT-197
  (`src/sim/surfaceTrace.js`, `src/render/surfaceTraceFx.js`), wet sails heavier and darker. Then mark FEAT-169 done.

### WP-B · Flyers in physics (FEAT-179 follow-ups, FEAT-178)  · P1 · M · merged b6188848
Decided:
- [x] **In the air, flyers ignore buoyancy**: lift comes from the flight model, so a typed buoyancy of 0 can't drop a flyer
  (`src/sim/flightEnv.js`, `src/rig/flyerEnv.js`).
- [x] **One source of mass: the rig file.** Hits use the rig file's flight mass (the dragon 3000 kg × k³, the helicopter's
  own 7000 kg), not the stage's per-kind table (dragon 900 kg). Remove the duplicate table or make it read the file.
- [x] **The camera follows a flyer that is blown away** (the stage camera, FEAT-178); then drop the stage-edge drift limit
  (dragon 40 m, phoenix 20 m, helicopter 120 m).

### WP-C · Skeleton frames made uniform (FEAT-175 follow-up)  · P1 · M · merged cea86597
**The problem, explained.** A skeleton stores, for each bone, where it is and how it is turned. That can be written in two
ways:
- **object frame**: every bone's place is measured from the object's own origin (as if all bones were loose in the
  object). The rigPrep and palm skeletons are written this way;
- **parent frame**: every bone's place is measured from its parent bone (the hand from the forearm, the forearm from the
  upper arm). The joint lists (`joints`) and three.js bones work this way.

Both describe the same skeleton, but a reader must know which one a file uses. Today a `frame` field says which, and
`jointsFromSkeleton` doesn't convert between the two, so a skeleton in the object frame read as joints comes out wrong.

**Decided: make it uniform.**
- [x] Use one convention everywhere: the **parent frame** (what three.js bones and the joint lists already use).
- [x] Convert every skeleton in the rig files (`public/examples/rigs/*.rig.json`, the palm, the bat, the rigPrep
  output) to the parent frame once, with a script that checks the world positions before and after are the same.
- [x] rigPrep writes the parent frame from now on. Drop the `frame` field and its two code paths; a loader may still
  accept an old object-frame file and convert it on load (with a test).

### WP-D · Worn gear as library objects (FEAT-198, FEAT-204)  · P1 · L · merged c0cc6b83
Decided: all three become library objects, worn through FEAT-204's garment fit.
- [x] **Cloaks and hoods** (today pattern cloth made in code).
- [x] **The military helmet** (today part of the soldier's sculpt).
- [x] **The soldier's pack**, with what hangs on it (today his sculpted pack).

The cloth still simulates where it did. The figures look the same before and after (compare screenshots).

### WP-E · Coded content to files: what is left (code-to-files, FEAT-208)  · P1 · M · merged 231cd308
- [x] **The drone camp**: decided, **modelled replacements**. New library objects for the bastions and tents that look like
  the real thing (better than the smoothed voxels of the boxes today), then the camp built from them.
- [x] **The Rig's motor launch** into a rig and figure file, like the other boats (`public/examples/rigs/boats.rig.json`).
- [x] **Swarm shapes** (butterflies, dragonflies, midges, moths, fish schools: triangles made in `src/render/swarms.js`)
  into figure files, read by the swarm renderer.
- [x] Update the inventory of what is still built in code in PLAN3 phase HN.

### WP-F · The Rig workbench: every rig in it (FEAT-170, FEAT-206)  · P1 · M · merged 72819406
Decided:
- [x] **Group headers**: grouped tuning shows under one header per group, not as flat dotted names (`rudder.turnRate`).
- [x] **A workbench item for every rig file**, including the volcano, the feast, the naval launcher, the catapult, the
  smithy, the cenote and the climb gym. Each gets the same sections as the others (FEAT-170).

### WP-G · Game logic in a sandbox (FEAT-152)  · P1 · M · merged 1747c4c9
- [x] Decided: **scripts run in a Web Worker with a time limit**, so an endless loop never freezes the editor. A script
  that runs out of time is stopped and reported (`src/logic/scriptHost.js`, `src/logic/logicRunner.js`).
- [x] An editor panel for the scene's rules and scripts (missing today).
- [x] Check the combined assistant tool limit (raised to 43800 for the logic tools) is still met.

### WP-H · Editor gaps (FEAT-143, FEAT-166, FEAT-202)  · P1 · M · merged 49bd7428
- [x] **Modifier stack, undo**: stack edits go into the Objects editor's own undo; undo brings back a removed or applied
  modifier (`src/objects/modifiers.js`, `src/objects/modifierPanel.js`).
- [x] **Modifier stack, framing**: the camera frames the result after the stack, so a long array stays on screen.
- [x] **Person from a picture**: the auto-rig (MediaPipe pose from its CDN) runs **only on a button** ("Rig from the
  photo"), never by itself on import (`src/objects/photoPose.js`).
- [x] **Finger grip**: warm up the first mesh solve while the page loads, so play has no 232 ms hitch on the first grip.

### WP-I · The Ollama orchestrator MCP  · P2 · S · merged 0fef07e9 (Python tests left for the stronger PC)
In `ollama-manage-mcp/` (Python, fastmcp; tests in `ollama-manage-mcp/tests/`). Decided:
- [x] **A default model per plan and per chunk**, used by `chunk_run` before the server's `OLLAMA_MODEL`.
- [x] **Clearing fields**: an explicit `null` clears `notes` and other text fields (empty still means "not given").
- [x] Keep `plan_accept`, the `proposed` status and integer plan and chunk ids.

### WP-J · The reef (FEAT-207)  · P1 · M · merged b624eaa5
- [x] The reef work held back for the user's terrain edits; those are now in main (`src/world/gen/terrain/terrainLayer.js`,
  `src/world/gen/terrain/terrain.js`, `src/editor/terrainMode.js` with the ivy and swarm brushes). Read the item in the
  features plan and build it on top of them.

### WP-K · The documentation rewritten and restructured  · P1 · L · merged 9a48b794 (five agents: K1 editor, K2 people and creatures, K3 vehicles and physics, K4 rendering, weather and world, K5 history, entry points and the link checker)
The documentation has grown by appending: `docs/plans/PLAN3.md` is 1.2 MB, `docs/engine/editor-and-tools.md` 335 kB,
`people-and-ai.md` 327 kB, `vehicles.md` 270 kB. Finding how a thing works today means reading its history.
- [x] **Separate what is from what happened.** (wp-k1–k4) The engine docs (`docs/engine/`) describe the engine **as it is now**:
  per subsystem, what it does, how to use it, its files and its limits. The history (which phase did what, what was
  tried) stays in PLAN3 and in git, linked rather than repeated.
- [x] **One subject per file, of readable size** (wp-k1–k4: every engine page now under 60 kB; the old pages kept as indexes of their old headings) (aim under ~60 kB). Split the large engine docs by subsystem (for example
  `editor-and-tools.md` into the editor, the Objects editor, the Rig, the terrain tools, the assistant; `people-and-ai.md`
  into bodies, clothes, animation, behaviour). Keep anchors that other docs and code comments link to, or redirect them.
- [x] **PLAN3 split by year-half or by phase group** (wp-k5) into `docs/plans/history/`, with an index of phases and their
  one-line results.
- [x] **One entry point** (wp-k5): `docs/README.md` maps the documentation (start here, engine, plans, local AI, showcase);
  `README.md` at the root points to it. The plans folder gets an index of the active plans (features, AAA, engine,
  this file) and marks the old ones (PLAN1, PLAN2, TODO) as history.
- [x] Check every relative link after the move (wp-k5: `node scripts/checkDocLinks.mjs`, run by `test/docLinks.test.js`) (a script that resolves all `](…)` links and anchors) and fix the broken
  ones. Code comments that cite a doc section keep working.
- [x] No content is lost: the rewrite moves and condenses. What it drops as out of date is listed in its report (and in
  `docs/plans/history/dropped-*.md`, indexed in the history).

### WP-L · What is still made in code, into files (code-to-files, FEAT-208)  · P1 · L
Started 2026-12-23 on the user's question "when will the remaining ones be converted" (WP-E's inventory in
[code-to-files](code-to-files.md): 80 src/models files and 164 src/render files still make geometry). No duplicates: one
library object reused wherever the same kind of thing is made.
- [ ] **src/models**, biggest first (catacombs, carrier, waterWorks, hallway, spaceship, …), and the drone camp's small
  pieces (desk, pads, mast, jammers, panel, lamp poles, sandbags) — the wp-e agent.
- [ ] **src/render** geometry, biggest first (routeProps, cityProps, church, enemies, …) — the wp-l agent.

## Parked (waiting for the user)

- **FEAT-1, the teaser**: parked by the user.
- **The body point-picking bug**: waiting for the steps to reproduce it.

## Small decisions taken (no work needed)

- The brazier's legs may scale with the bowl.
- Swarm density stays in groups per 100 m².
- "Belt with pouches" is now "Belt"; the aspis shows its file's own rim and boss.
- Small Ollama models (1b) give weak plan proposals; use qwen3-coder for `plan_propose`.
