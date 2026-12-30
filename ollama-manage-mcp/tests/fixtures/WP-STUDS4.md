# Test plan: WP-STUDS4 (round 245, FEAT-363)

Written by the package agent; run by a local agent, which fills in **Results**; verified by the lead.

## Where
- Worktree: `c:/Users/eli_v/Documents/VS Code Projects/MyOwnGameEngine/.claude/worktrees/agent-ad959f0c92b387e70`
- Branch: `worktree-agent-ad959f0c92b387e70` at commit `902580d8f` (on integrate-dec24 `f45468e5e`)
- Setup: node_modules is a junction to main's; nothing else. Use Git Bash; run from the worktree's root.

## What changed
- src/sim/failure.js: `WALL_SPAN_STEPS`, `wallSpanCode`, `wallSpanOf`, `wallSpanTurned` (a two-skin cell's axis and outer faces in one Uint16).
- src/sim/world.js: `world.wallSpan` (null until used), kept by `setVoxel` (option `wallSpan`), `clearVoxel`, `moveVoxel`.
- src/sim/movingBody.js: `lift` clears `wallSpan` (a lump does not carry it).
- src/models/meshVoxels.js: `claimGrid` records a stud partition's thin spans across x/z per cell; a cell with two (both skins) gets a span; the prim's `wallSpanAt`.
- src/models/voxelizer.js: `wallSpanAt` → `setVoxel({ wallSpan })`, turned by the object's rotation (`wallSpanTurned`).
- src/models/buildingFile.js: `unshift` shifts `wallSpanAt` like `studAt`.
- src/render/thinVoxels.js: `thinCell` draws a span cell from outer face to outer face; `thinCode` returns a span code (>= `THIN_SPAN` 256); a lone stud voxel (x/z tie) thin across the axis whose neighbours are not solid.
- src/render/worldSurface.js: the fine samples' thin arrays Uint16Array (were Uint8Array) so span codes fit.
- test/studs4.test.js (new, 9 tests); docs/engine/physics/destruction.md; scripts/planSync.data.mjs, planChecks.data.mjs, docs/plans/PLAN.md.

## What to test
1. A 15 cm stud partition at h 0.25: both skins in one cell, `world.wallSpan` set across x with faces ~0.2 / 0.8 of the cell; its fill still both skins (dens ~0.1) and still a sheet (rule unchanged).
2. `thinCell` on such a cell: slab ~15 cm thick (not 12.5/25 mm), centred; `thinCode` a span code; the fine mesh's faces at 8 ± ~0.31 cells; a coarse cell folds it into a span (lo ~3/32, hi ~13/32).
3. WorldSurface `thinAt` / `coarseThinAt` return span codes for it.
4. A 10 cm grid: skins in separate cells, no span, `thinCode` < 256 (as before).
5. Turned 90°: span across z, same thickness; 45°: none.
6. `wallSpan` moved / cleared with its voxel; a world without stud walls has `wallSpan === null`.
7. A lone stud voxel column between two skins along z: `thinCell` axis 2 (was 0).
8. Unchanged: studs2/studs3 (single-skin codes and coarse spans), failure.test.js thinCell checks, buildingFiles (meshParts), worldSurface/meshPool/seamless (worker path now gets a Uint16Array `sub.thin`).

## How to test
Run each from the worktree's root, one at a time, and keep each command's last 30 lines.

```
node --test test/studs4.test.js
node --test test/studs3.test.js
node --test test/studs2.test.js
node --test test/failure.test.js
node --test test/buildingFiles.test.js
node --test test/worldSurface.test.js
node --test test/meshPool.test.js
node --test test/seamless.test.js
node --test test/srcLayout.test.js test/rigTuningMoved.test.js test/assistantMcpLoad.test.js test/planChecks.test.js
node scripts/checkDocLinks.mjs
```

## How to verify
| Command | Expected | If it fails, look at |
|---|---|---|
| `node --test test/studs4.test.js` | `ℹ pass 9`, `ℹ fail 0` | "a 25 cm grid" fails with no span: models/meshVoxels.js `claimGrid` `keep` / the `span` loop (key decode, `who[idx] !== q + 1`), or the prim's `wallSpanAt` not reaching models/voxelizer.js `setVoxel`. Faces off: `wallSpanCode` rounding. "instanced": render/thinVoxels.js `thinCell` `sp` branch. "smooth": `thinCode` span branch / render/mesher.js `thinFace`. "world surface": render/worldSurface.js `thinAt`, `coarseThinAt`. "turned": `wallSpanTurned` (R layout: world = R · local, `R[3b + a]`). "lone stud": `thinCell` tie block. If the test's own geometry is at fault (e.g. the skins land in two cells at h 0.25 or dens off by a few %), note the actual numbers: the lead fixes the test. |
| `node --test test/studs3.test.js` | `ℹ pass 6`, `ℹ fail 0` | coarse spans: render/mesher.js unchanged; a failure in the worldSurface far-chunk test points at the Uint16 `thin` in render/worldSurface.js `chunkJobSteps` |
| `node --test test/studs2.test.js` | `ℹ pass 5`, `ℹ fail 0` | `thinCode` byte path (must be unchanged for single skins); stud-voxel tie change in `thinCell` if a stud voxel's drawing is asserted |
| `node --test test/failure.test.js` | all pass, `ℹ fail 0` (28+) | `thinCell` (the plan search moved into an `else`) |
| `node --test test/buildingFiles.test.js` | all pass | models/meshVoxels.js `claimGrid` (thin-span counting unchanged for non-stud parts) |
| `node --test test/worldSurface.test.js` | all pass | render/worldSurface.js (thin arrays now Uint16Array) |
| `node --test test/meshPool.test.js` | all pass | render/meshPool.js transfers `sub.thin.buffer` (now 16-bit) |
| `node --test test/seamless.test.js` | all pass | world surface chunk jobs |
| layout/tuning/mcp/planChecks line | all pass, `ℹ fail 0` | srcLayout: layering (render imports sim/failure.js; models import sim/failure.js: allowed); planChecks: the new WP-STUDS4 entry in scripts/planChecks.data.mjs |
| `node scripts/checkDocLinks.mjs` | `0 broken` | the FEAT-363 link in scripts/planSync.data.mjs, docs/engine/physics/destruction.md |

Timing tests can fail under load: rerun such a file alone before counting it.

Not covered by node tests (for the lead's shots): `/?scenario=city` through a broken outer wall, near and from >60 m, both Surface: Smooth and Cubes; `/?scenario=furnishedHouse` (10 cm: the lone stud voxels now thin along the wall, so a WebGL golden of the furnished house's inside, if any, may change slightly).

## Results (filled in by the local agent)
| Command | Pass / fail | Counts or the key output line |
|---|---|---|
| | | |

Notes (failures' messages, anything odd):
