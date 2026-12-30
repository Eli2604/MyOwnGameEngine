# Failing tests (main at 903df07f, 2026-12-10)

## Result: run again on main at 8eb7b33c8, 2026-12-28

Each command below was run one by one. **All 15 failing tests now pass** (14 items; item 8 ran four times, all passed). No code
change was needed; the later merges fixed them. Results:

| # | Test | Result | Time |
|---|---|---|---|
| 1 | materials: no hand-made lit materials | pass | 3.2 s |
| 2 | village: every model over its voxels | pass | 1.0 s |
| 3 | acts: a spear and a bow | pass | 0.2 s |
| 4 | kitFollow: crouched, prone, vaults | pass | 0.1 s |
| 5 | ice: 1 mm after an hour; 12 cm walked on | pass (5 tests) | 6.1 s |
| 6 | vehicleWorld: debris dents a car | pass | 0.5 s |
| 7 | cityLife: fleeing a fire | pass | 0.03 s |
| 8 | seaLife: a school of fish (x4) | pass 4 of 4 | 0.25 s each |
| 9 | temple: a grenade through the wall | pass | 2.2 s |
| 10 | buoyancy: red and blue boats | pass | 5.7 s |
| 11 | seaDrawn: the sea under the launches | pass (4 tests) | 4.3 s |
| 12 | riots: the police vans get in | pass (6 tests) | 20.0 s |
| 13 | frigateBattle: shot hits a hull | pass (6 tests) | 15.0 s |
| 14 | saveGame: a loaded game does not drift | pass (3 tests) | 1.6 s |

## Full suite: run on main at 8eb7b33c8, 2026-12-28

Command: `npm test` (`node --test "test/**/*.test.js"`). It ran for 11 min 54 s (714205 ms) and exited with code 1.

Totals: 5607 tests, 5588 pass, 17 fail, 2 skipped, 0 cancelled, 0 todo.

### The 8 real failures

Each one failed again when run alone. Most come from work not yet committed (the new `src/vendor/threejs-tree-gen/` folder, the new `cable` model, the changed shader rule).

| # | Test file | Test | Message |
|---|---|---|---|
| 1 | test/assistantMcpLoad.test.js | the groups' sizes | `terrain 3704 (under 3667)` |
| 2 | test/credits.test.js | the vendor licences | `src/vendor/threejs-tree-gen/LICENSE` not in `assets/CREDITS.md` |
| 3 | test/credits.test.js | the credits are current | credits not regenerated; run `node scripts/credits.mjs` |
| 4 | test/credits.test.js | a vendored NOTICE is permissive | `src/vendor/threejs-tree-gen/src/studies/NOTICE.md` is not permissive |
| 5 | test/docLinks.test.js | every link lands | 2 bad anchors in `docs/engine/open-source-tools.md` (`#proc-threetree`, `#comfyui`); 5 `docs/library/*.md` files missing (colombia, countries, michigan, conifers, field-references) |
| 6 | test/renderCore.test.js | the shader patch rule | `grass.js`, `leaf-opacity.js`, `skin-motion.js`, `tree.js`, `wind.js` set `onBeforeCompile =` (the rule wants `??=` or the helper) |
| 7 | test/scenes.test.js | every model builds voxels | `cable produced voxels` (line 177/180; the default `cable` params build no voxels) |
| 8 | test/webgpuPath.test.js | the WebGL path draws as before | `webglMaterialsSnap.mjs` snapshot differs (16 pass, 1 fail in that file) |

### The 3 cost tests that fail only under load

Each one passes when run alone. The full suite runs many files at once, so the timings go over their budgets.

| # | Test file | Test | Message | Alone |
|---|---|---|---|---|
| 1 | test/apes.test.js | the cost: a troop a step | `0.3254 ms a step for a troop of 10 near the eye` | pass |
| 2 | test/frigateCrew.test.js | the cost: a crew of 60 | worst step 36.76 ms | pass |
| 3 | test/voxelFlow.test.js | the cost: the flood's steps | 2.10 ms a step (budget 2.00) | pass |

6 other failures in the first run were transient (`fleck` a TypeError in `src/operator/clothFigure.js`, from a file that changed during the run). They pass now.

### The 2 skipped tests

Both are in test/gpuAir.test.js. They skip because Node had no WebGPU:

| # | Test | Why it skipped |
|---|---|---|
| 1 | real GPU: the WGSL kernels match the CPU air step | `no WebGPU in node (npm i --no-save webgpu)` |
| 2 | real GPU: a whole simulation runs with the air on the GPU | `no WebGPU in node (npm i --no-save webgpu)` |

The text below is kept as the record of 2026-12-10.

---

15 failures, all already failing before the water-flood commit. Every command here is one Continue may run without asking (npm run …, git log): set its terminal tool to Automatic. Ordered roughly easiest first.
Use one per chat: type `/fix-test` and paste one block below.

---

## 1. materials: lit-material budget
- Run: `npm run test:file -- --test-name-pattern=no.hand-made.lit test/materials.test.js`
- Error: `123 hand-made lit materials in src/ (the budget 119: render/materials.js mat() instead)`
- Test: test/materials.test.js:122. Counts `new THREE.MeshStandardMaterial(` / `MeshPhysicalMaterial(` in src/ outside materials.js.
- The 4 materials added since the budget was set (commit b63140c4) are these. Replace each `new THREE.MeshStandardMaterial({...})` with a `mat(kind, {...})` call, importing `mat` from `./materials.js` where the file does not yet. mat() takes `color`, `rough` (= roughness), `metal` (= metalness), `side`, `transparent`, `opacity`, `depthWrite`, `vertexColors`:
  - src/render/cenote.js:184 `hm` (hanging roots and vines) → `mat('organic', { vertexColors: true, rough: 0.9, metal: 0, side: THREE.DoubleSide })`
  - src/render/dogs.js:173 the `teeth` material → `mat('bone', { color: 0xe8e0cc, rough: 0.4 })`
  - src/render/insects.js:88 `body` → `mat('organic', { vertexColors: true, rough: 0.7, metal: 0 })`
  - src/render/insects.js:92 `wingMat` → `mat('organic', { color: 0xdde6ee, rough: 0.15, metal: 0, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false })`
- Example of a mat() call: src/render/brass.js:57. Read only those lines (read_file, then look at the lines named), not whole files. Do not run `git show` or `git log -S` for this. Do not raise the budget.
- Then rerun the test, and also `npm run test:file -- test/materials.test.js` (the whole file).

## 2. village: dung prop mesh bounds
- Run: `npm run test:file -- --test-name-pattern=village:.every.model test/village.test.js`
- Error: `villageProp dung: axis 1 mesh -0.55..1.04 vs voxels 0.25..1.00`
- Test: test/village.test.js:59 (line 77). The drawn dung heap reaches below and above its voxels (axis 1 = height).
- Look at: src/models/villageProp.js (the dung voxels), src/render/villageProps.js (the dung mesh).

## 3. acts: the bow does not loose an arrow
- Run: `npm run test:file -- --test-name-pattern=a.spear.and.a.bow test/acts.test.js`
- Error: `an arrow loosed` (test/acts.test.js:139)
- Look at: src/sim/acts.js (the bow / arrow part), src/ai/skills.js.

## 4. kitFollow: pack drifts on the slide
- Run: `npm run test:file -- --test-name-pattern=crouched,.prone test/kitFollow.test.js`
- Error: `slide: no further off than rigid (0.6 / 1.2 / 1.5 cm, rigid 0.0 / 0.0 / 2.1 cm)` (line 140)
- Look at: src/operator/kitFollow.js. Read the test lines 134-145 first to see how "off" and "rigid" are measured.

## 5. ice: grows too slowly (two tests)
- Run: `npm run test:file -- test/ice.test.js`
- Errors: `1.0 mm after an hour` (line 57) and `12 cm: they walk on it` (line 101)
- Look at: src/sim/ice.js. Fix the first test first; the second may follow from it.

## 6. vehicleWorld: debris barely dents the car
- Run: `npm run test:file -- --test-name-pattern=debris:.a.chunk test/vehicleWorld.test.js`
- Error: `dented (0.059)` (line 107)
- Look at: src/sim/cars.js, src/sim/carPhysics.js (damage from debris hits), src/sim/explosions.js.

## 7. cityLife: a resident's work slot missing
- Run: `npm run test:file -- --test-name-pattern=fleeing.a.fire test/cityLife.test.js`
- Error: `Ivan Costa: work (08:31–12:01)` with actual `undefined` (line 217)
- Look at: src/city/life.js (daily schedules). Read test lines 210-225 first.

## 8. seaLife: fish school (flaky)
- Run it 4 times: `npm run test:file -- --test-name-pattern=school.of.fish test/seaLife.test.js`
- Error (sometimes): `scattered (spread 1.15)` (line 146). Passes about half the time.
- Look at: the test's random seed (does it seed?) and the school logic in src/sim/seaLife.js. Goal: make it deterministic, not just loosen it.

## 9. temple: one grenade too few for the side wall
- Run: `npm run test:file -- --test-name-pattern=temple:.a.grenade test/temple.test.js`
- Error: `the side wall: through after two grenades (after one: false)` (line 143)
- Look at: src/models/temple.js (wall thickness/material), src/sim/explosions.js.

## 10. buoyancy: the boat's keel sits under the sea
- Run: `npm run test:file -- --test-name-pattern=red.and.blue.boats test/buoyancy.test.js`
- Error: `Boat: to the lake island: keel 0.027 m under the sea` (line 218)
- Look at: src/sim/buoyancy.js, src/models/rowBoat.js, the boat in src/scenarios.js (search "to the lake island").

## 11. seaDrawn: drawn sea under the launches (two tests)
- Run: `npm run test:file -- test/seaDrawn.test.js` (slow, ~15 s)
- Errors: `Moored launch at (42.4, 64.2): the drawn sea -0.65 m, the weather's 0.05 m` (line 60) and `Motor launch heeled to 91°` (line 77)
- Look at: src/render/ocean.js (the drawn sea height), src/sim/boats.js. Fix the first; the capsized launch is likely the same cause.

## 12. riots: the police vans never arrive
- Run: `npm run test:file -- test/riots.test.js` (~7 s)
- Error: `the vans in` (line 70)
- Look at: src/city/riot.js, src/sim/cars.js (vans driving in).

## 13. frigateBattle: no shot hits a hull
- Run: `npm run test:file -- test/frigateBattle.test.js` (slow, ~30 s)
- Error: `0 strikes on their hulls` (line 60)
- Look at: src/ship/battle.js (aiming, firing), src/ship/shipDamage.js (hit detection).

## 14. saveGame: a loaded game drifts from the original (hardest)
- Run: `npm run test:file -- test/saveGame.test.js` (~7 s)
- Error: graph entry #179 differs, an insects object (colonies, bees, flies, scanT ...) between the saved-and-loaded game and the original.
- Look at: src/sim/snapshot.js, and src/sim/insects.js (the bees and flies; it arrived in commit 03e1846f). Something in it is not saved, or uses Math.random / time outside the seeded rng (src/sim/rng.js).
