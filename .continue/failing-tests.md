# Failing tests (main at 903df07f, 2026-12-10)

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
