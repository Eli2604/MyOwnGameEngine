# To do: what is still missing

This is the one list of what the engine still lacks: the plan items not built yet, the known
shortfalls of what was built, and the open topics. What the engine does support is described in
[docs/engine](engine/README.md). Strike or move an item when it is decided or done.

## Open plan items

From [PLAN2](plans/PLAN2.md) (phases A–I are built):

- **J — the harbour**: an island with a container terminal after Antwerp's, alive with cranes
  and straddle carriers. [PLAN2 phase J](plans/PLAN2.md#phase-j--the-harbour)
- **K — the house furnished**: furniture and design objects as physics bodies that fall, slide,
  break and burn. [PLAN2 phase K](plans/PLAN2.md#phase-k--the-house-furnished)
- **L — models from real 3D files**: an object editor mapping an object to a glTF/OBJ file, and
  a model library with search and previews. [PLAN2 phase L](plans/PLAN2.md#phase-l--models-from-real-3d-files)

From [PLAN3](plans/PLAN3.md):


- **Z — birds and other animals**: rigged birds (flocks lifting off), deer, boar, fox, horse,
  cattle, sheep; their senses and their fear. [PLAN3 phase Z](plans/PLAN3.md#phase-z--birds-and-other-animals)

- **AA — story**: a Story mode: the storylines as a graph of scenes, events and the player's
  choices, run in Play. [PLAN3 phase AA](plans/PLAN3.md#phase-aa--story-the-storylines-as-a-graph)
- **AB — a sandy beach, and the sand in the wind**: a beach on an island; dry sand blown by the
  wind past its threshold, not when wet. [PLAN3 phase AB](plans/PLAN3.md#phase-ab--a-sandy-beach-and-the-sand-in-the-wind)
- **AC — throws with ragdoll physics**: the man thrown hits a wall and bounces back hurt, falls over
  a ledge, lands and gets up. [PLAN3 phase AC](plans/PLAN3.md#phase-ac--throws-with-ragdoll-physics)
- **AD — water that refracts and reflects**: puddles, pools, the sea by the Fresnel equations and
  Snell's law, as the glass. [PLAN3 phase AD](plans/PLAN3.md#phase-ad--water-that-refracts-and-reflects-by-its-physics)
- **AE — motorcycles, and driving as a skill**: a rigged motorcycle; bicycles, cars, motorcycles as
  skills (vault onto a bike, shoot from it). [PLAN3 phase AE](plans/PLAN3.md#phase-ae--motorcycles-and-driving-as-a-skill)
- The crag's overhang: the climber drawn going up it still clips the rock with his shoulders (the
  figure's lean is not taken: render/enemies.js climbIK); standing at its foot and abseiling are clear.
- Wire cutters: a squad cutting a way through barbed wire when there is no way round (PLAN3 Y).

Steps [PLAN1](plans/PLAN1.md) left for later (all its phases are built):

- Gas: kicking or throwing a canister back, and the AI's "throw it back" for elite humans.
  [PLAN1 §2](plans/PLAN1.md#2-gas-grenades-spreading-gradually-pushed-by-wind-and-ventilation-ml)
- Archetypes: sculpted variants instead of the accessory layer on the soldier figure.
  [PLAN1 §3](plans/PLAN1.md#3-soldier-becomes-human-archetypes-and-a-skill-tree-xl-split-into-3a3d)
- The ambush's tells beyond the glint and the moving bush (birds).
  [PLAN1 §4](plans/PLAN1.md#4-squad-skill-tree-and-the-ambush-l)
- Climbing: the top-rope catch on a fall; climb edges in the AI's route planning, so a squad
  with climbers can take a cliff (see also *Climbing* under *Known limits* below).
  [PLAN1 §5](plans/PLAN1.md#5-third-person-realistic-rock-climbing-xl)
- Command intel: the command's orders to linked squads (see also *Intel board* below).
  [PLAN1 §7](plans/PLAN1.md#7-a-headset-with-a-camera-under-the-helmet-constantly-linked-to-command-intel-ml)
- The SUV: real jointed suspension arms (computed suspension for now).
  [PLAN1 §11](plans/PLAN1.md#11-an-suv-built-from-sub-objects-physically-driven-coming-apart-when-hit-xl)

## Known shortfalls

- Weather zones change rain, fog, wind and temperature; the air grid itself keeps the world's
  wind (a zone's wind acts on trees and litter only).
- A guard team answers an alarm by its commander's careful investigation (slow); there is no
  "all men run to the alarm" mode.
- The flood light pool lights only the 6 lamps nearest the eye with real spot lights.
- Tank AI driving (an AI crew driving the tank) is not done; tanks fire by themselves only at a
  fixed target (`fireEvery`).
- The full test suite runs about 35–40 min; the tests that fail now and then are listed under
  *Verification* below.

## In progress

- Grid solvers (heat, air, smoke, water) on the GPU with WebGPU compute, CPU path kept as fallback.
- Shared general physics: one rigid-body core for vehicles, debris, props and ragdolls.
- Room acoustics: echo and reverb from the size of a space and what is in it.

## Verification

- Tests that fail now and then (random draws or timing under a loaded machine; each passes on its
  own): squad against squad (squadSides "two squads engage"), catacomb guards closing doors
  (fixes), a squad's drawn patrol (patrolDraw), hand-to-hand moves (melee), and the vehicle cost
  budget (vehiclePerf, a wall-clock ratio). Seed their random draws and make the timing ones
  measure work, not wall-clock time.
- Look at the recent features in a real browser: poses, sounds, film cameras, sailing, driving,
  the gate, the smithy. Most are covered by node tests only.
- Automated screenshot comparisons and frame-time budgets per scene.
- A profiler view in the app (time per solver per step).

## Scale and rendering

- Larger worlds streamed in seamlessly (levels of detail, occlusion culling) instead of separate
  places built on arrival.
- Global illumination, better shadows, temporal anti-aliasing, reflections.
- Volumetric smoke, steam and fog instead of particles.
- Authored physically based art (textures, materials) instead of simple shapes.

## Animation

- Motion-captured clips and smooth blending between motions.
- Full-body inverse kinematics: feet on uneven ground, hands on grips, oars, the steering wheel.
- Ragdolls (depends on the shared physics) and facial animation.

## Audio

- Recorded samples next to the synthesised sounds.
- Sound muffled through walls and doors (occlusion), mixing groups, a better 3D positioning model.

## AI and tools

- A general navigation mesh for walkers and vehicles.
- A behaviour-tree editor and a debug view of AI decisions.
- Asset browser, visual scripting, scene version history, full undo.

## Game layer

- Save and load a game in progress.
- Gamepad support.
- Pause, settings and loading menus.
- Multiplayer.
- Localisation and accessibility options.
- The film recorder's download on the shared page (the page needs the downloads capability).

## Platforms

- Mobile tuning; consoles are out of reach for a browser app.

## Vehicles on the shared physics engine: what is left

- Boats and the helicopter are still carried by their own models (velocity tracking); the
  HullBuoyancy / RotorForce force generators are unused by them. Jets (walk/flight.js) are not
  bodies in the shared world.
- People are bodies only for the cars (near a moving car, this frame); a helicopter or a boat
  does not meet them.
- A helicopter's step costs ~1.5–2× its old model's (~0.2 ms more per simulated second: the
  carried body's bookkeeping; the old model is tiny); cars and boats are at or under 1.3×.

## Known limits of features already built

- X-ray / echo vision draws the anatomy's simple pose per stance (standing, crouched, lying): the
  arms hang at the sides even when the figure holds its rifle up. Drive it from the figure's
  animated bones instead.

- Blue and red soldiers look the same; you can shoot blue soldiers.
- The smith follows a fixed routine and cannot be hurt by fire.
- Cars: no gearbox creep at idle; collisions treat the body as a box; hitting the player gives a
  fixed hit; enemies lose sight of you while you drive or row.
- Ruts are flat marks (except in snow) and are not saved with the scene; ice never breaks under a car.
- Boats cannot run up a beach; the wake does not move the water surface.
- Film cameras: one track only; a dissolve needs touching clips; framing ignores roll.
- The gate: sentries walk straight to the barrier; no driver gets out to open an unmanned gate;
  ordinary doors are not managed gates.
- Intel board (ai/intel.js): drones (squad.intel) report a point, not a hostile, and are not on the board yet; the command post's monitor wall (render-to-texture from each headcam) and its orders to linked teams are not built.
- Climbing (ai/climbAI.js): the squad's strategies do not yet seek the top of a rock (high ground, a flank up a cliff); a man takes a climb only when a route he is given ends up there. Hold extraction (models/climbRock.js) takes ~2.7 s per 4×6 m face on the main thread: move it to a worker.
- Magic (ai/magic.js): the squad AI does not cast yet (a magician fights with his staff); no cast clips or spell effects drawn (a fire bolt is seen only by the fire it lights); telekinesis on people (its skill node) is not built.
