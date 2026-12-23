# Dropped in the rewrite of the rendering, weather and world docs (WP-K, 2026-12-23)

The rewrite of `docs/engine/performance-and-rendering.md`, `weather-sky-water.md` and `world-and-places.md`
(now `docs/engine/rendering/`, `weather/` and `world/`), and the condensing of `engine-audit.md` and
`open-source-tools.md`, dropped the items below. They were history, or no longer true. Each item is still in git
history (the files as they were before commit "WP-K4"), and most are in the [PLAN3](../PLAN3.md) phase named.

## Performance and rendering (now docs/engine/rendering/)

- **Sleeping blocks and the heat step:**
  - The "All awake vs with sleeping blocks" table.
  - The great forest's quiet step going from ~360 to ~85–135 ms.
  - The old wake reach (5³ blocks per smoke wisp) and the refresh of all blocks every 50th step.
  - The V8 on-stack-replacement story behind the rewrite of the scans. The rule is kept.
  - The grenade in squad range: its simulation share fell from 15–25 ms to 4–5 ms.
- **GPU solvers:** the CPU-only "Where the time went" profile table. Its gist is kept: the air is 22–44 % of a step.
- **Surface and bake:**
  - The round-5 fix notes (2026-12-02) and the DJ lessons story. They are kept as current facts (DJ).
  - The PBR bake before caching: 39 layers, 78 programs, 60–240 s at load (AV).
  - "Three added layers no longer bake the other 39 again". Kept as per-layer keys.
- **The forest and the scene looks:**
  - The forest's "before" numbers: 5.4 M triangles, bark tubes, twigs at 25 m, meshing times (AV).
  - The terraces' "was 0.43 voxels off, margin 4, hash 3" (AV).
  - Why the fog banks were off for a while (AV).
  - The story of the steam's white sheet. Kept as a rule.
- **Draw calls and culling:** the before counts (village 3 300 calls / 140 ms, doors 6 600 → 42, great forest
  650 → 10, creature and door mesh counts) and the frame table's before rows. Culling's ~190 `frustumCulled = false`
  sites, the armoury's 92 skinned meshes, and FI's before-the-caps 13 ms / 3 ms (EY, FI).
- **Lights and the image:**
  - The riot's shader-compile stutter story.
  - The city fire's 7500-strength light ("now 9 where it was 150") and the grey plume note of 2026-12-10 (FP).
  - The steady-image story. Kept as rules (DK).
- **Ground marks, settled cover, hanging cloth:**
  - DT's "Where it was" column, the first round's 52 slices and 8 uploads, and headless motocross 150 → 100–115 ms (DT).
  - The browser-run stories, shot names and `%TEMP%` script paths of hanging cloth (EX) and settled cover (EW).
- **The renderer core:**
  - EA's GPU-resource numbers (geometries 1115 → 452).
  - The `setWorld` fixes of the lamps, catapults, trains and torches.
  - The struck-out line "the editor's stages keep their own" (EJ).
- **Materials and effects:**
  - EI's before/after material table and the feast by tier.
  - "520 literals in 124 files". The 119 left is kept (EI).
  - EB's "fire drawn 7 ways, smoke 5 ways, ~34 Points systems" and the before values (EB).
- **People:**
  - ED's eight-pool story, its measured table with `%TEMP%` paths, and the first version that kept every garment
    (507 → 876 calls) (ED).
  - ET's "each feature had a reach of its own" (ET).
- **Areas side by side:** the FS/FU/GF before/after tables. The after numbers are kept. Dropped:
  - setWorld 305 → 64 ms, archipelago 423 → 30–48 ms.
  - The prebuild worker broken since 2026-11-19.
  - The 160–240 ms compile of a material drawn two ways.
  - The island group relink of 90–120 ms and the media precompile of 0.8 s.
- **three.js:** FV's "it was 0.169.0", the r-version tags on each change, and "Lambert grass near white on r169" (FV).
- **Known limits:**
  - The "Before" columns of the perfThermo, cpuFrame and perfTiers tables, and cpuFrame's "what went" percentages.
  - "Tried and reverted: GPU air left on CPU while late".
  - The GPU air's 29 MB re-send bug (fixed).
  - The darkFog overlay story with its luminance numbers.
  - The AV frame table's before/after columns.
- **Load time and tests:**
  - The 2026-11-24 sculpt-wait story, the "2–2.5 minutes" before figure, and the black/white stand-in first try.
  - Why the catacomb-guard and dolphin tests flaked (DI).
  - "Moved from docs/TODO.md on 2026-11-28".

## Weather, sky and water (now docs/engine/weather/)

- **Snow (DK, FO):**
  - Look bugs fixed and gone: dark bands on voxel stairs before `groundRamps`, and the pass road drawn as snow before
    `edgeRing`.
  - Metre-square snow, the shelter mosaic and the sheet over the crowns before `spreadSnow`.
  - Snow a metre over a smoothed hilltop before `drawBed`.
  - Diamond holes on terraces before `SNOW_LAND`.
  - Square flakes and the gust that moved every flake at once.
- **The sky:**
  - The blood moon as a plain red disc, and the aurora's hard edge and bars (DE, DK).
  - Clouds: the long first step, the honeycomb, the single-scale noise cells, and the interleaved-gradient stipple
    (BW, DE).
  - The limit "a blue-noise jitter would fix it". Out of date: blue noise is in the code.
- **Wet things:** dew drawn white on the crowns, and glass beads that looked like smashed panes (DM).
- **Hail:**
  - "Read as rain before" (DM).
  - Limits now out of date: it falls straight down (it slants with the wind now), its dents are not drawn
    (render/hailDents.js draws them), no tile shards, not seen in a browser (BQ, DM).
- **Water on the land and the shore:**
  - Puddles in column squares, the strip ladder before `puddleSheet`, and the water works' surge drawn as earth
    (DL, FO, FL).
  - The swash's 12 % `shoalFactor` floor, the low-tide "canal", and the straight run-down edge at −0.2 m (DL, DU).
  - "As before" in the fetch text (CX).
- **The water engine (DU):**
  - The audit table's "overlap, and now" history. It is now a table of current roles.
  - The inland sheet's grey plane at high tide, the pond's square mud ring, and the sin-hash square foam (FO, DU).
  - The black-water NaN commit 5594fb70 and the branch `blackWater`. The debugging tip is kept.
  - A "Left" bullet saying seaLife, cetaceans and physics/forces were not on waterBody. Out of date: they are.
- **Other:**
  - The branch name `diverBubbles` (EO).
  - The TankDuel night-fix story (CI).
  - The ships' foam history (water2, water3).
  - DD's aside on the wading rings.
  - "Moved from docs/TODO.md on 2026-11-28".

## The world and its places (now docs/engine/world/)

- **The old zones model:** edges were walls, you crossed by a signpost, a hatch or a click, and the neighbours were
  coarse voxels (FS).
- **Crossing numbers:**
  - FS's crossings (215/191/152 ms, worst frame 333–533 ms, 680 ms) and its "Known" list, which FU and GF fixed (FS, FU).
  - FU's before/after crossings. Kept as the ranges 60–90 ms and 217–400 ms worst frame (FU).
  - FU's browser-check notes (FU, GF).
- **The prebuild worker and GF's timings:**
  - Why the prebuild worker stopped loading on 2026-11-19. The rule "the worker imports no bare `three`" is kept (GF).
  - GF's timing causes: the material relinked in 90–120 ms, the island group resampled in 330–480 ms, program
    compiles of 160–240 ms (GF).
- **Re-serialised interiors and re-rolled forests:**
  - Interiors re-serialised every second (commits 903df07f, 30ece278).
  - The re-rolled forests: 508 of 784 chunks meshed again (GB).
- **Fixes and notes now gone:**
  - The history of the tephra and grey-slab look fixes (FO).
  - The cloth pick's old click-through.
  - The notes on the lake-house's old scene names.
- **The docks:** the frigate place's move (origin z 84 → 70), the costs before and after, the old anchor swing, and
  the bench without a camera (BL).
- **The castle:** widened (origin z 23 → 8), and its timber hall removed (BR, BT).
- **The Port city:**
  - The empty city under `npm run serve` (`import.meta.glob`). The test that checks for it is kept (AH).
  - The harbour bench's 31.9 ms. Kept as ~30 ms (AH).
  - The PLAN2 K furniture remark.
  - "Ropes are tubes now" and "the Crag was a scene of its own" (DR).
- **Source references that no longer exist:**
  - `GYM_AT` (src/portCity.js).
  - `FEAST_SHOTS`, `CRAG_ROCKS` (src/scenarios.js).
  - `CASTLE_TURN` (src/fantasyWorld.js) (HE).
- "Moved from docs/TODO.md on 2026-11-28".

## Engine audit (condensed in place)

- **File:line implementation lists:** condensed to counts and names (EA, DZ, EB, EC, EE, ED, EI, EJ, EF, EG, EX, FG,
  EH, EK).
- **Superseded proposals:**
  - The proposed module sketches and migration plans that the "Done" texts replace: eventBus, rngStream, fx.pool,
    groundAt, RendererSet, lightRig, blast, rays, ropes.
  - The froxel media plan, the `ai/nav/` plan, the `render/people.js` plan, the `mat()`/`patch()` plan and the editor
    stage "View preset" plan.
- **Audit history:**
  - "What follows is the audit as it was" in §2 and §4 (DZ).
  - The Risk paragraphs that quoted old TODO items.
  - The "Do first" order: all of it is done.
  - §20's note on smallMerges.
- **Branch names:** `renderCore`, `fireFx`, `lookups`, `peopleDrawn`, `pathfinding`, `materials`, `editorStages`,
  `blastRays`, `ropes`, `clothCut`, `smallMerges`, `flungBody`, `collisions`, `simCore`.
- **Fixed items:**
  - The struck-out wording and file:line details of the fixed stability hazards.
  - The struck-out DU/DV straggler texts, including the list of 11 water lookups.
  - "520 literals in 124 files" (EI).
- **Corrected:** "Done (EE)" claimed the dogs and animals steer along nav paths. Only `ai/groupBehaviour.js` uses
  `steerAlong` today; §8 now says "partly done".

## Open-source tools (condensed in place)

- **Repeats merged:**
  - "LATO.2 (again)" and "Modly (again)" are merged into their first entries. One-line pointers are kept.
  - The repeat rows for TRELLIS.2, Hunyuan3D 2.1, UniRig, HY-Motion and Modly in the ten-repo table.
  - The Godot table's licence column: all five are MIT.
- **Notes trimmed:**
  - Notes repeated under the tables ("GPL stays outside", "not tested on real photos", "Kimodo stays preferred").
  - The "checked on" and "posts" story lines.
- **Shortened:** the Blender add-on Input/Output/Fit/Limits lists and the integration step lists. No step or fact
  was removed.
