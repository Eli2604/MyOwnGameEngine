# Dropped in the vehicles and physics-and-sound rewrite (WP-K3, 2026-12-23)

`docs/engine/vehicles.md` and `docs/engine/physics-and-sound.md` were split into
`docs/engine/vehicles/`, `docs/engine/physics/` and `docs/engine/sound/`, describing the engine as it
is now. This lists what was left out as history or out of date, and what was found false against
the code. The full old text is in git: `git show 54cea4c8:docs/engine/vehicles.md` and
`git show 54cea4c8:docs/engine/physics-and-sound.md`.

## Found false against the code (corrected in the new files)

- `src/fantasyWorld.js` (its VOYAGES, HARBOURS, SHIP_ROUTES, landX/landZ) no longer exists (deleted in
  2f968ea3); the data is in `public/examples/scenes/fantasy/fantasy.scene.json` (`voyages`, `shipRoutes`).
- `src/intro/introPlayer.js` does not exist; the intro sound is played by `src/cinema/filmPlayer.js`.
- "Not yet: you using a shard as a knife": `player/walk.js` `shardStrike` does it.
- Shipyard limit "torn sails and lost masts are not drawn": `render/frigateDamage.js` and `setMastLost` draw them.
- "A chunk's fire pauses while it flies": `physics/chunkFire.js` burns chunks in flight.
- Rigid bodies switched on "through SIM_OPTIONS.rigidBodies in sim/createSimulation.js": `main.js` sets it.
- `markDamaged` lives in `sim/collapseMarks.js` (re-exported by `sim/collapse.js`).
- `dismountPose` is in `render/riderIK.js`, not `render/enemies.js`.
- Bike far build "half the spokes, thicker": it has no spokes (the rig file's second level); old vertex counts dropped.
- The tank's numbers (traverse, elevation, sector, lay, armour) now live in `public/examples/rigs/tank.rig.json`.
- `physics/dragonRagdoll.js` is gone (specs are files now).
- "Showcase clothMarket" exists only in `test/clothCut.test.js`, not as a scene.

## Left out as history (one line each)

Vehicles:
- Road ice: the 2026-11-27 browser check that found the wet road reading dry.
- Exhaust and winter: the driver 0.3 m under the floor (fixed 2026-12-01); the old five-lobed plume rim, mist 0.16 / 883 puffs; the 11 m/s plume anecdote; winterPass's parked car with no snow after 80 s.
- Shaped bodies: the roof floating as a plate, the dark-blue slab and dark-blue box bugs; the snow drift's 40 cm.
- SUV: the NaN story when mass was 0.
- Crash watch: the 10 m/s ram counted as 4, the van read as a 3400 m/s crash, every car losing 7 m/s; the wall of held air.
- A guard standing up through the roof; the tank sinking 0.2 m; the tank's first-shot 365-514 ms history.
- Riders: the old 56° lean and 90° head, hands off by 17 cm; the bike look reports ("crude boxes", "flat discs"); the first kit-on-the-back attempt.
- Tyres: the cost/browser-capture paragraph (scripts in %TEMP%, shot names, ready times) and the list of passing tests.
- Ships: the place size before the docks; the 3 s hull binding; "before, each place's sea was its own" (heave, roll, rebuild hitch); the seaway fixes' before-figures; the 38 ms battle cost at the old berth; the dated browser checks (2026-11-30, round 5); the sea-spray floor-map history.
- Vehicle physics: the old 1/300 s model; the before cost ratios (~2.8x, 1.45x, 4-11x); the 2026-12-03 audit intro and its "what differed" bugs; "What was wrong where, and why" (lava ash, floating steering wheel, driver killed by bricks, pieces vanishing on the 1 m grid); before step times (winterPass, armourRange, profile); the captures paragraph; the deleted code builders and "(was objects/vehicleParts.js)" asides.
- FEAT/ENG/PLAN3 tags inside the text (each file now links its PLAN3 phases under History).

Physics and sound:
- The pre-EF bullet drag coefficients; the bullet cam placed before the step; brass stepping through the ground; the magazine drawn standing up.
- The user's quote in Forces (2026-12-01); the old fragment impulse formula; the tank sinking and bellying.
- Most of the meteor stall trace (page frozen ~20 s, ~300 impact sounds at once); the current caps are kept.
- Glass: the first try at the opening's lit patch.
- Scene sound: "The audit (before)" paragraph; vehicle voices' three near-copies with line counts.
- Ray walker's old sample steps; "flyRound (now G1)"; "was stepThrownMen".
- Cloth: "its own solver is gone", the banner that never ripped, the old lines.test.js cost numbers.
- The collision rule's "the gap" before; the fountain draining in under a minute; smoke over the camera at 6 m/s; "same per step as before (PLAN3 CO)"; "recorded from the old numbers".
