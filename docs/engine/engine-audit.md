# Engine audit: one system for each thing (2026-12-04)

The plan's "One engine for all scenes" ([the plan: simulation and physics](../plans/PLAN.md#area-sim)) asks for every
thing the engine does to be done one way, so that a fix in one place reaches every scene. PLAN3 DT (ground marks and
dust), DU (water), DV (vehicles, crashes, ramming) and DX (bodies and the scene's sound) merged four of them. This page
is the audit of the rest of `src/` (~900 files, `plan-humans-world` at 2a9d3c37): what was done in more than one place,
the one system that now does it, and what is left. Most items are done; each section gives **Found** (what the audit
saw), **Now** (the one system today) and **Left**. The full audit text, with every file and line it found, is in git
(this file before WP-K) and in the PLAN3 phase linked from each section.

Priority: **P1** user-visible in many scenes or a stability risk (leaks, stalls, lost events, non-determinism);
**P2** visible in some scenes, or a large source of drift between scenes; **P3** code health (a fix has to be made
several times); **P4** tidy-up. Effort: **S** a day or two, **M** a week, **L** more (a phase of its own).

## Summary

| # | System | Found | Priority | Effort / state |
|---|---|---|---|---|
| 1 | [Dynamic lights](#1-dynamic-lights-p1-m) | ~28 files made their own lights; 3 pools | P1 | M — **done (EA)** |
| 2 | [The world's event list](#2-the-worlds-event-list-p1-s) | 1 list, ~15 consumers with own cursors, never trimmed | P1 | S — **done (DZ)**: sim/events.js |
| 3 | [Renderer lifecycle](#3-renderer-lifecycle-on-a-scene-change-p1-m) | 118 renderers by hand, 35 of 205 with `dispose()` | P1 | M — **done (EA)** |
| 4 | [Random numbers](#4-random-numbers-p1-m) | one seeded stream shared by sim, render, audio; ~35 local PRNGs | P1 | M — **done (DZ)**: `simRandom` |
| 5 | [Fire, smoke and particles drawn](#5-fire-smoke-and-particles-drawn-p1-l) | ~34 `THREE.Points` systems; fire 7 ways, smoke 5 | P1 | L — **done (EB)**, ~24 point systems left |
| 6 | ["What is at this point"](#6-what-is-at-this-point-ground-and-water-lookups-p1-m) | ~20 ground-height, ~10 water-level functions | P1 | M — **done (EC)**: `groundAt`, `waterBody` |
| 7 | [Participating media](#7-participating-media-volumes-p2-l) | 5 separate ray-marched volumes | P2 | L — **done (EB)**: one pass; clouds apart |
| 8 | [Path finding](#8-path-finding-p2-l) | 10 searches over 8 graphs | P2 | L — **done (EE)**: sim/nav.js |
| 9 | [People drawn](#9-people-drawn-p2-m) | 8 owners of `OperatorFigure`, 5 of `CrowdFigures` | P2 | M — **done (ED)**, pools per owner left |
| 10 | [Materials and shader patches](#10-materials-and-shader-patches-p2-l) | ~495 hand-made materials; 65 `onBeforeCompile`, 7 chained | P2 | L — **done (EA, EI)**; 119 literals left |
| 11 | [Editor stages](#11-editor-stages-p2-l) | 5 extra WebGLRenderers | P2 | L — **done (EJ)**: render/stage.js |
| 12 | [Blast physics](#12-blast-physics-p2-m) | 3 fits (+1 inline), ~12 entry points | P2 | M — **done (EF)**: sim/blast.js |
| 13 | [Rays and projectiles](#13-rays-through-the-voxels-and-projectiles-p2-m) | 4 voxel DDAs, ~7 integrators | P2 | M — **done (EF)**; per-kind ray hits left |
| 14 | [Ropes, cables and sag](#14-ropes-cables-and-sag-p2-m) | 6 sag copies; ropes drawn straight | P2 | M — **done (EG, EX, FG)**: sim/lines.js |
| 15 | [Glass shards](#15-glass-shards-p2-s) | 2 shard renderers for one break | P2 | S — **done (EA)** |
| 16 | [Quality tiers](#16-quality-tiers-outside-renderqualityjs-p2-s) | 10 tier tables outside render/quality.js | P2 | S — **done (EA)**, but the metre LODs |
| 17 | [Clock, day and sun](#17-clock-day-and-sun-p3-s) | 3 `clockOf`, fixed days, `sunNow` probing 6 places | P3 | S — **done (EH)**: sim/clock.js |
| 18 | [Wind at a point](#18-wind-at-a-point-p3-s) | ~89 direct reads, 6 wind functions | P3 | S — **done (EH)**: sim/wind.js |
| 19 | [Vehicle engine voices](#19-vehicle-engine-voices-p3-s) | 3 near-copies | P3 | S — **done (EH)** |
| 20 | [A body flung](#20-a-body-flung-p3-m) | 3 flight models | P3 | M — **done (EK)**: sim/flung.js |
| 21 | [Poses and frames](#21-poses-and-frames-p3-m) | ~10 per-kind `xToWorld`/`worldToX`/`xRot` | P3 | M — **open** |
| 22 | [Worker pools](#22-worker-pools-p3-s) | 8 worker factories | P3 | S — **done (EH)**: ui/workers.js |
| 23 | [Editor panel helpers](#23-editor-panel-helpers-p3-s) | `el()` ×8, `mk()` ×32, `slider()` ×9 | P3 | S — **done (EH)**: ui/dom.js; `navPane` left |
| 24 | [Browser storage](#24-browser-storage-p4-s) | 5 IndexedDB openers | P4 | S — **done (EH)**: ui/store.js |
| 25 | [Collisions](#25-collisions-what-breaks-what-is-marked-p2-m) | ~15 places deciding breakage and marks | P2 | M — **done (FD)**: sim/contact.js |

| 26 | [Frigate rigging and masts on common physics](#26-frigate-rigging-and-masts-on-common-physics-p1-l) | frigate uses its own rigging and mast logic; ropes are static shapes, masts break by custom numbers | P1 | L — **open**: frigate rigging on sim/lines.js, masts on sim/failure.js |

Stragglers of the four earlier merges: [below](#stragglers-of-dt-du-dv-dx). Stability hazards found on the way:
[below](#stability-hazards) (all fixed).

---

## 1. Dynamic lights (P1, M)

**Found.** ~28 files made their own `PointLight`/`SpotLight` (muzzle and blast flashes in blood, tankFx, enemies,
soldierFx, laser, walk; scene pieces such as the smithy, great hall, climbing gym, camp power, frigate lantern) beside
three pools (the view's torches, lamps, flashlights). three.js compiles a program per light count, so a light added
after the first frame recompiled every lit material (seconds on D3D). sim/lights.js already listed every emitter.

**Now** ([PLAN3 EA](../plans/history/plan3-ea-en.md#phase-ea--renderer-core-one-lifecycle-one-light-rig-chained-shader-patches-one-quality-table)).
render/lightRig.js `LightRig`: per tier a fixed number of point and spot lights (a few with shadows), made at the start,
dark when unused. `RigPointLight`/`RigSpotLight` stand-ins (three's fields, a standing request while drawn) replace every
`new THREE.PointLight`/`SpotLight` in render/, walk/ and intro/ (a node test checks); `requestLight({ pos, color,
intensity, range, kind, ttl, fade, key })` for one-offs. Ranked by priority, then nearness against reach; shadow casters
into the shadowed slots. The pools (flashlights, lamps, torches) and the muzzle and blast flashes are requests. The
editor's stages are lit by the one stage's studio and its own light rig (EJ, render/stage.js); the tank's and rocket
truck's flash, the jet's afterburner and a wreck's fire are stand-ins there. API:
[rendering/renderer-core.md](rendering/renderer-core.md#the-light-rig-renderlightrigjs).

**Left.** One shared muzzle-flash look (each flash keeps its own envelope); the rig is not fed from sim/lights.js.

## 2. The world's event list (P1, S)

**Found.** `world.events`, an array every part of the sim pushed to, read by ~15 consumers each with its own index and
reset rule; never trimmed in a scene (the HUD filtered all of it on every update); the rig's dragon and phoenix stages
spliced it, others emptied it, so events were missed after a splice or a world swap.

**Now** ([PLAN3 DZ](../plans/history/plan3-do-dz.md#phase-dz--engine-core-one-event-queue-separate-random-streams-per-world-ids)).
sim/events.js, an EventList with a cursor per consumer ([the simulation core](sim-core.md#the-worlds-events-srcsimeventsjs));
every consumer moved onto it, the stages' splices through `trimEvents`; the list is bounded (see hazards 1 and 2).

## 3. Renderer lifecycle on a scene change (P1, M)

**Found.** render/view.js built 118 renderers by hand and called 62 `setWorld` by hand; each cleaned up its own way
(lamps rebuilt geometry and materials per `setWorld` without disposing, catapults, trains and torches removed without
dispose); only 35 of 205 render modules had `dispose()`; `load()` released only the air solver. GPU memory grew with
every scene visited.

**Now** ([PLAN3 EA](../plans/history/plan3-ea-en.md#phase-ea--renderer-core-one-lifecycle-one-light-rig-chained-shader-patches-one-quality-table)).
render/rendererSet.js `RendererSet` (`add(name, r, { setWorld })`, `setWorld(w)`, `dispose()`), `Owned` (`own`,
`listen`, `every`, `free`), `gpuOf`/`sweepGpu` (what the last world drew and the new one does not is freed at every
scene change, whoever built it). view.js `registerRenderers` in the old order, the rest found by `renderersOf` and reset
with `clear()`; lamps share their parts; catapults, trains and torches free theirs; `Simulation.dispose()` (its air's
GPU buffers; the workers are module pools) for the old simulation and its places'. Two references that kept the last
world alive were dropped (groundMarks' ramps, the editor's patrol and cinema panels). See
[rendering/renderer-core.md](rendering/renderer-core.md#the-renderers-lifecycle-renderrenderersetjs).

## 4. Random numbers (P1, M)

**Found.** sim/rng.js replaced `Math.random` globally with a seeded sfc32 saved with a snapshot, so render (~390 calls)
and audio (~130) drew from the simulation's stream: a save or test played on differently by frame rate and tier.
Beside it ~35 local generators (`rng(seed)`, `mulberry`, `rngOf`, `makeRng`, `rng32`, `seeded`, `rand`).

**Now** ([PLAN3 DZ](../plans/history/plan3-do-dz.md#phase-dz--engine-core-one-event-queue-separate-random-streams-per-world-ids)).
The simulation draws from its own stream `simRandom()` (sim/, ai/, ship/, city/: 328 sites); render and audio use the
browser's `Math.random`; the local copies are one line each over sim/rng.js's generators, giving the same numbers
([the simulation core](sim-core.md#random-numbers-srcsimrngjs)).

**Left.** walk/ (the player's own code, per frame) and rig/.

## 5. Fire, smoke and particles drawn (P1, L)

**Found.** Fire from the air grid (render/flames.js, render/volume.js) beside fire as sprites (render/flights.js
`Puffs`: frigate, wreckage, helis, tank, car exhaust) and as hand-made meshes (torches, church candles, the jester,
jet afterburner cones, the phoenix); a ship's fire at sea its own model (vehicles/ship/fire.js). ~34 `THREE.Points` systems
in ~30 files; splashes in `SprayCloud`, cetaceans' `SplashPool` and the submarine's `Particles`. Fires looked like
different fires, their smoke did not drift with the scene's wind, and a colour fix reached one.

**Now** ([PLAN3 EB](../plans/history/plan3-ea-en.md#phase-eb--one-engine-one-particle-system-one-fire-one-volume-pass)).
render/particles.js, one system (a GPU-moved `glow` ring and a sorted `lit` pool, one material; kinds as data; soft,
lit, tiered). On it: render/flames.js (its Points), `Puffs` (the jets', helis', frigate's, tank's ~2 100 sprites),
tankFx's dust and sparks, impactFx's dust, the fire bolt, the laser's and flares' sparks; as streams (moved by their
owner) carWinter's exhaust, the stirrers' two point systems, natureFx's meteor fire. One fire look: render/flameLook.js
(the constants; `adaptFlame` for torches, candles, the church's candles, the jester, the fire bolt's core). See
[rendering/particles-fire-media.md](rendering/particles-fire-media.md).

**Left.** ~24 point systems still their own (blood, bodyDrips, breath, bubbles, castleCourt, cetaceans' `SplashPool`,
climbGym, the frigate's glare, groundMarks' spray, rain ×2, shards, smoke.js (the air grid's billboards), snowDrift,
spray, the submarine's `Particles`, tea, waterworks, waveSpray's `SprayCloud`, weatherZones' points, webs' glints,
zoneFx, walk/flight; the stars are the sky's); jetMesh's afterburner cones and the phoenix's feathers are meshes; the
ship's fire at sea (vehicles/ship/fire.js) is still a model of its own.

## 6. "What is at this point": ground and water lookups (P1, M)

**Found.** ~20 ground-height functions (`groundAt`, `groundY`, `groundTop` ×2, `floorAt` ×4, `groundUnder`,
`surfaceAt` …) and ~10 water-level ones. Some counted the sea as ground, some skipped liquids or the cars' voxels, some
stopped at a tree crown, and they returned `null`, 0 or the sea level outside the world: things stood on different
grounds at one spot.

**Now** ([PLAN3 EC](../plans/history/plan3-ea-en.md#phase-ec--one-ground-and-water-lookup);
[sim-core.md](sim-core.md#the-ground-and-the-water-at-a-point-srcsimgroundjs-srcsimwaterbodyjs)).
sim/ground.js `groundAt(w, x, z, { from, depth, through, owners, skip, solidOnly, natural, liquid, ice, load, bodies,
sea, normal })` → `{ y, kind, material, mat, i, owner, rubble, water, normal, slope }` or null, its rules in one table
(the sea and liquids reported as `water` unless `liquid`; the cars', boats' and trees' voxels, plants and tall grass seen
through unless asked; rubble, ice that bears, a walk body's floor counted). `waterAt` is sim/waterBody.js `waterBody`.
On it: the dragon, the helicopter and the shake (`surfaceY`), the tornado, the birds, the ground cover, the editor's
`groundTopAt` and the route film, the quake's and the whirlpool's `groundUnder`, the flares, the intro, the spell hall
and its ward rings, the soldiers' and your `floorAt`, `groundContact.groundTop` and the cars' `voxelGround`, the
vehicles' contact (`wheelGround`); the undergrowth's `plantAt` moved into it.

**Left (by design, not lookups of the voxel world's ground).** sim/runoff.js (its own tops), sim/bodyRagdoll.js (the
collider's grid), sim/climbGym.js (the gym's mats), editor/camp/stage.js (the drones' height map), vehicles/ship/frigateWorld.js
`floorAt` (a ship's sea bed and the land past the grid), ai/rope.js `groundBelow` (bisection against any `solid`),
the giant spider (asks the soldiers' `floorAt`), sim/tankDynamics.js `heap` (what a tank climbs).

## 7. Participating media (volumes) (P2, L)

**Found.** Five separate ray-marched media (render/volume.js smoke, render/groundDust.js, render/weatherZones.js fog
banks, render/clouds.js, render/lightBeams.js beams) plus `FogExp2`; none saw the others (order errors where they met),
only volume.js self-shadowed, five full-screen passes. The audit proposed a froxel grid.

**Now** ([PLAN3 EB](../plans/history/plan3-ea-en.md#phase-eb--one-engine-one-particle-system-one-fire-one-volume-pass)).
render/media.js `MediaPass`, one march a pixel in the post chain through the fog banks, the ground's dust, the sand's
haze and the air grid's smoke, their spans merged in order, the tier's steps shared by length; lit by the sun through
its shadow map, the sky, the rig's spot lights and the fire. A march, not a froxel grid: the media are a few boxes along
a ray, and a froxel grid's 3D textures and pass would cost the laptop more. See
[rendering/particles-fire-media.md](rendering/particles-fire-media.md#one-media-pass-rendermediajs).

**Left.** The clouds stay apart (kilometres up, their own low-resolution temporal pass, the sky behind the media); the
beams' cones stay for clear air; without post-processing (no tier today) the old passes remain.

## 8. Path finding (P2, L)

**Found.** 10 searches (A*, Dijkstra) over 8 graphs: the guards' 0.4 m floor grid, the squad's own grid, carDriver's
`navGrid`, the streets, a building's rooms, traffic, the monkeys (an O(n²) Dijkstra), the climbing gym; three binary
heaps written out; a squad man and a guard took different ways round the same wall; steering per kind.

**Now** ([PLAN3 EE](../plans/history/plan3-ea-en.md#phase-ee--one-navigation-one-grid-profiles-one-steering);
[sim-core.md](sim-core.md#navigation-one-search-one-grid-profiles-one-steering-srcsimnavjs-srcsimnavsearchjs)).
One A* (sim/navSearch.js `search`, one heap) for the guards' lattice (sim/nav.js `walkLattice`), the squad's grid, the
drive layer (carDriver's map moved into sim/nav.js), the streets (`Heap` gone), a building's rooms, the monkeys' trees
and the climbing gym. One world grid (sim/nav.js: walk layers by tiles through `groundAt`, the drive layer) with
profiles from a man crawling to a tank, kept up to date by the world's events; `pathTo` with a cache and string
pulling; one steering, `steerAlong` (PLAN3 EE names the dogs, the animals and a group's members; in src/ today only
ai/groupBehaviour.js imports it). ai/climbPlan.js (a beam over
stances) and ai/crews/crew.js `aloftRoute` (laid-out segments) are not searches.

**Left.** The squad's own grid beside the guards' lattice (PLAN3 EE "Left").

## 9. People drawn (P2, M)

**Found.** `OperatorFigure` built by 8 owners (enemies through `FigurePool`, cars' occupants, boat crews, the frigate's
crew, the walk, the crag, the camp and rig stages), `CrowdFigures` by 4, a hand-built pilot; each with its own pool, LOD
rule, budget and outfit choice: too many full figures when crews and soldiers met, soldiers in full kit on the sofa.

**Now** ([PLAN3 ED](../plans/history/plan3-ea-en.md#phase-ed--one-way-of-drawing-people);
[rendering/people-drawn.md](rendering/people-drawn.md#one-way-of-drawing-people-renderpeoplejs)).
render/people.js, asked by every owner that draws people: one level a person (`people.ask`: 0 the full sculpt within
`figDetail` among the `figFull` nearest of all owners, 1 the full figure on its low meshes within `figFar`, 2 the crowd
past it or past the tier's cap of full figures, `figFull` × 6, the nearest winning across owners); one posing rate by
distance (`people.every`, `due`: `animRates`); one source of what they wear (`dressOf`: his own, his archetype's outfit
and sculpt, else the scene's casting `castOf`: soldiers only where the scene is military; `dressFigure`, `farDressOf`).
On it: render/enemies.js (`splitFar`, `FIGURE_FAR` is `PEOPLE_FAR`), render/cars.js and render/boatCrew.js (dressed,
levelled, posed by it), render/frigateCrew.js (its full figures under the shared cap), render/cityLife.js and
render/submarine.js (their crowds counted). A figure in pattern clothes keeps them, baked, past the detail distance
where they make his silhouette (operator/clothFigure.js `LOOSE`: robe, coat, cloak, hood; the bare body sculpted ahead,
`prefetchAnat`).

**Left.** The pools are still per owner (enemies' `FigurePool`; the crews', cars' and boats' maps), only the cap and
levels shared; render/pilotFigure.js draws the library's creatures/humans/jet-pilot but poses him in code (it wants seat, ejection and canopy poses as clips); your body
(player/walk.js), the crag's climber (player/climb.js) and the editors' single figures (editor/camp/stage.js, rig/stage.js)
build their own `OperatorFigure` (one figure each, no LOD to share).

## 10. Materials and shader patches (P2, L)

**Found.** render/pbr.js (the PBR library) used by 23 files beside ~495 hand-tuned `MeshStandardMaterial`s in 120 files
and 41 files drawing their own `CanvasTexture`s; 65 `onBeforeCompile =` assignments of which only 7 kept the previous
one; wetness in four places. Rain wet only the library's surfaces, and a material patched twice silently lost the first.

**Now.** Patches ([PLAN3 EA](../plans/history/plan3-ea-en.md#phase-ea--renderer-core-one-lifecycle-one-light-rig-chained-shader-patches-one-quality-table)):
render/shaderPatch.js `patchShader(material, name, fn)`; every `onBeforeCompile =` in src/ goes through it (a node test
checks); the seven hand-made chains and the two that called the library's patch themselves (officeDress, the trees'
bark) are its chain now. Materials ([PLAN3 EI](../plans/history/plan3-ea-en.md#phase-ei--one-material-library);
[rendering/materials.md](rendering/materials.md)): render/materials.js `mat(kind, opts)`, the one maker of hand-made
lit materials: 42 kinds (wood to chrome, stone to glass, plastic, rubber, paint, fabric, leather …) in physical ranges,
shared and cached by their options (`matUnique` for one changed later), the PBR library's textures where the tier has
them (render/quality.js `materials`), and one patch for the wandering colour, dirt, wear and wetness: rain wets the
props, vehicles and ships as it wets the voxel surface.

**Left.** 119 literals (creatures, skin, water, snow, the surface, effects, the editor's stages: their own shaders).
The program count falls only once those move too.

## 11. Editor stages (P2, L)

**Found.** Five extra WebGLRenderers with their own lights and exposure (rig/stage.js with its own world and `explode`,
camp, groups, objects, the model library); none used render/quality.js, post.js or sky.js, so things looked different in
their editor than in the game.

**Now** ([PLAN3 EJ](../plans/history/plan3-ea-en.md#phase-ej--one-editor-stage);
[editor-and-tools.md](editor/editor-internals.md#the-editors-one-stage-srcrenderstagejs)).
Not a `View` (its hundred renderers and a world are not what a preview needs) but render/stage.js: one WebGLRenderer for
every editor view (the Rig with its vehicles, dragon, phoenix, helicopter, sculpt panel and animation ghosts; Objects;
Groups; the camp; the model library's pictures, queued, and its object editor; the face and creature labs); one studio
that is the world's light by day (its sun as the key, its hemisphere's share and an environment map from its sky dome
as the fill, a rim); the world's tone mapping and exposure (1.0), its grade's contrast and saturation, PCF shadows, and a
light rig moved from scene to scene. Each view keeps its own 2D canvas; the stage draws into its own and copies the
view's part out.

**Left.** The world's AO and bloom are not drawn on the stage; the stages' worlds (rig/heliStage.js, dragonStage.js,
phoenixStage.js) are still their own; the quality tiers do not reach the stage (one setting: the studio's).

## 12. Blast physics (P2, M)

**Found.** Three overpressure/impulse fits that disagreed (sim/shake.js `overpressure`, sim/vessels.js
`blastOverpressure` at ~0.66–0.8× of it, sim/fragments.js `blastImpulse`) plus an inline copy in sim/bodyHarm.js, radii
by their own rules, ~12 blast entry points (explode, battleBlast, fragBlast, carBlast ×2, the tank's and torpedo's
`detonate`, shipBlast, blastAboard, boatBlast, blastVehicles, the rig's explode): one charge hurt a man, a cylinder and a
boat by different laws.

**Now** ([PLAN3 EF](../plans/history/plan3-ea-en.md#phase-ef--one-blast-one-ray-one-projectile);
[physics-and-sound.md](physics/ballistics-and-blasts.md#one-blast-simblastjs-simblastlawjs)).
One law, sim/blastLaw.js `blastAt(W, r)` (Kingery–Bulmash surface burst in Swisdak's fits: side-on overpressure and
impulse, dynamic pressure, wind, reflection, a body's load; a free-air burst), read by shake's `overpressure`, vessels'
`blastOverpressure`, fragments' `blastImpulse` and bodyHarm's sever; the walls round a charge (`blastReflect`) and
between it and a man (`blastShadow`). One entry, sim/blast.js `blast(sim, p, E, o)`: `explode` and `battleBlast` are
it; the gas cylinder's bursts, the tank's HE, C4, fuel tanks, boilers, the meteor, the spells, the volcano and lightning
go through it, every consumer once (the cars by the one `carBlast`; carCore's is `blastDents`).

**Left.** The torpedo (its own water column and boats) and rig/stage.js's preview; voxels are still broken by
explode's speed rule, not by the load against their strength.

## 13. Rays through the voxels and projectiles (P2, M)

**Found.** Four voxel DDAs (ai/sight.js `traceVoxels`, the rifle's hitscan in sim/wounds.js, audio/acoustics.js,
physics/voxelCollider.js), ray hits per kind (sim/ordnance.js `firstHit`), and ~7 flight integrators (ordnance, the
ship's round shot, catapult, two thrown models, artillery, launchers, bullet flight).

**Now** ([PLAN3 EF](../plans/history/plan3-ea-en.md#phase-ef--one-blast-one-ray-one-projectile);
[physics-and-sound.md](physics/ballistics-and-blasts.md#one-ray-walker-simraycastjs)).
sim/raycast.js `walkCells`, the one walk, under ai/sight.js `traceVoxels`, sim/wounds.js `raySolid` and `layerAlong`
(exact lengths), audio/acoustics.js `castRay` and `occlusion` (exact lengths), physics/voxelCollider.js `rayGrid`;
`rayVoxels` with its options (what stops it, the face, the layers, the thickness, where it comes out).
sim/projectiles.js `stepProjectile` (a motor; drag by shape: G1/G7 by a BC, a sphere, an arrow, a length, or a decay;
wind; gravity or a zone's pull) under sim/ordnance.js, sim/explosions.js's projectiles, sim/fragments.js, vehicles/ship/cannon.js,
sim/tankGun.js, sim/bulletFlight.js (G1), sim/launchers.js.

**Left.** The per-kind ray hits (`firstHit`); a round's water entry is sampled (wounds `waterEntry`); sim/catapult.js
(its arm only; its bolt flies as an arrow); ai/artillery.js (a closed form); the thrown men (§20).

## 14. Ropes, cables and sag (P2, M)

**Found.** Six catenary/sag copies (vehicles/ship/anchors.js `catenary`, vehicles/ship/rigging.js `sagLine`, the frigate's grapnel lines
and anchor cable, the railway's messenger wire, crashDamage's `sagOf`); `world.ropes` drawn as straight lines (rappel
ropes came out of the air); laundry swaying in a shader; two cloth solvers (sim/clothDrape.js, vehicles/ship/sails.js).

**Now** ([PLAN3 EG](../plans/history/plan3-ea-en.md#phase-eg--one-line-simulation-ropes-cables-chains-and-cloth),
[EX](../plans/history/plan3-eo-ez.md#phase-ex--cloth-cut-torn-and-drawn-aside-curtains-a-tent-stalls-banners-the-clothes-on-the-one-solver),
[FG](../plans/history/plan3-fa-fn.md#phase-fg--the-sails-on-the-one-line-solver);
[physics-and-sound.md](physics/lines-cloth-and-soft-bodies.md#one-line-simulation-ropes-cables-chains-and-cloth)).
sim/lines.js (not sim/rope.js: ai/rope.js is the men on the ropes), one XPBD solver in small steps for every line
(`makeLine`: fibre ropes, steel wire, chains, cords and wire by `LINE_KINDS`; tension, breaking, cutting by `CUTS`,
heat, anchors, ground, voxels, bodies, wind) and for cloth (`makeCloth` on a grid, `CLOTHS`; `makeMeshCloth` for
clothes), its chains solved directly; `world.lines` stepped by `stepLines` within a budget by tier (render/quality.js
`lines`, `hangCloth`). `world.ropes` are anchored lines (ai/ropeLines.js), drawn as tubes with their lay
(render/ropes.js). The static shapes (`catenaryPoints`, `sagPoints`, `sagAt`, `sagOfTension`, `sagOfSlack`,
`elasticCatenary`) are under vehicles/ship/anchors.js, vehicles/ship/rigging.js, the frigate's grapnel lines and anchor cable, the
messenger wire, render/castleCourt.js, render/floats.js and render/climbRock.js. The laundry is cloth of the solver
(sim/hangingCloth.js, two-way with bodies); hanging cloth is placed by the cloth works' model files (library/models/curtain.json, tent.json …) and drawn by
render/hangingCloth.js. The clothes on people are nets of the solver (sim/clothDrape.js `LiveCloth` wraps one; his limbs
are its capsules), so a blade cuts them as it cuts a curtain. The sails are nets too (vehicles/ship/sails.js, the wind as
`net.force`, gravity as `env.gv`): **there is one cloth solver**.

**Left.** The drape's one-off settling when a garment is first made (`drapeGarment`: seams, layers, the body's field)
is sim/clothDrape.js's own; the frigate's rigging lines (and a parted one, render/shipWreckage.js) are static shapes in
her frame; the climbing ropes through their quickdraws (a sliding constraint), the crane's spreader ropes
(world/transport/port/terminal.js, a pendulum), the helicopter's hoist and tow cables (none yet). render/crashDamage.js `sagOf` is a
car body's sag, not a line's.

## 15. Glass shards (P2, S)

**Found.** render/shards.js `ShardRenderer` (a burst of up to 600 points from every `'glass'` event) beside
render/windows.js `drawShards(w.shards)` (the simulation's shards, which hurt and can be picked up): a break could be
drawn twice.

**Now** ([PLAN3 EA](../plans/history/plan3-ea-en.md#phase-ea--renderer-core-one-lifecycle-one-light-rig-chained-shader-patches-one-quality-table)).
Only the furniture's glass was drawn twice (sim/furniture.js pushes `w.shards` and a `glass` event; a window's break
emits no event): render/shards.js `simShardsAt` skips the burst where the simulation's shards were just thrown; voxel
glass (`glassNoise`) keeps its burst, having no shards of its own.

## 16. Quality tiers outside render/quality.js (P2, S)

**Found.** Ten tier tables outside render/quality.js (`APE_TIERS`, `MONKEY_TIERS`, `FISH_TIERS`, `SKY_TIERS`,
`MARKS_TIERS`, the dust's two, commandWall, `BRASS_CAP`, `MAG_CAP`), invisible to the Graphics menu and the governor;
some LODs in metres where render/lod.js measures size on screen.

**Now** ([PLAN3 EA](../plans/history/plan3-ea-en.md#phase-ea--renderer-core-one-lifecycle-one-light-rig-chained-shader-patches-one-quality-table);
[rendering/quality-tiers.md](rendering/quality-tiers.md#one-quality-table)).
render/quality.js `TIER_SECTIONS` (apes, monkeys, fish, sky, marks, dustDraw, dust, commandWall, brass, mags, fx) are
sections of every preset (`presetOf(level).apes`), the old names views of them (`APE_TIERS = tiersOf('apes')`); and
`lights`, the light rig's counts.

**Left.** The metre LODs (apes' `lod: [10, 30]`, seaLife's `far`) are not on lod.js's screen sizes: a long lens is
ignored.

## 17. Clock, day and sun (P3, S)

**Found.** `clockOf` twice in the same code (world/life/life.js, world/transport/rail/trains.js) and once with another rule
(render/railKit.js), sim/feast.js `hourOf`, sim/animals.js `sunUp` on a fixed 7–19 h day (birds roosting at seven in a
polar summer), sim/power.js `sunNow` probing six places for the sun; the real model is sim/sky.js.

**Now** ([PLAN3 EH](../plans/history/plan3-ea-en.md#phase-eh--the-smaller-merges-clock-wind-engine-voices-flung-bodies-workers-editor-helpers-storage-deterministic-steps);
[sim-core.md](sim-core.md#the-clock-the-day-and-the-sun-srcsimclockjs)).
sim/clock.js `timeOf(sim | weather)` → `{ hour, day, year, t, known, running, speed, sunDir, elevation, azimuth, sunUp,
daylight, twilight }` (cached per weather and moment), `yearSeconds`, `clockHours` (from ai/patrol.js), `hourOfDay`;
every copy calls it, and three more fixed days were moved (ai/magicAI.js 7–18.5 h, sim/bodyWeather.js's 6–18 h sine,
the voyages' `timeOfDay`).

## 18. Wind at a point (P3, S)

**Found.** ~89 direct reads of `weather.windSpeed`/`windDir`; six wind functions (sim/airAt.js `airAt`, the editor's
`windAt` — the general one, in editor/ —, `seaWind`, `windVec`, `windAtCar`, foliage's own).

**Now** ([PLAN3 EH](../plans/history/plan3-ea-en.md#phase-eh--the-smaller-merges-clock-wind-engine-voices-flung-bodies-workers-editor-helpers-storage-deterministic-steps);
[sim-core.md](sim-core.md#the-wind-at-a-point-srcsimwindjs)).
sim/wind.js `windAt(sim, x, y, z, out, { above, sea, gusts, air })` (`airAt` where the air runs, else the weather by
height over land or sea, gusts by time and place), `weatherWind`, `windHeading`, `windProfile`, `gustAt`. windMap's
`windAt`, `seaWind` and `windVec` are gone; carWind's and foliage's weather part are on it; ~25 vector reads moved
(sim/bloodWater.js had x and z swapped).

**Left (by design).** Scalar reads of `windSpeed` (a storm's threshold) and the angles (waves, a ship's head to wind).

## 19. Vehicle engine voices (P3, S)

**Found.** audio/boatVoices.js, carVoices.js, heliVoices.js: the same pool (nearest N, HRTF panner, Doppler, occlusion,
`noiseTo` layers) three times, with caps 3/4/3 on top of sound.js's `MAX_VOICES = 28`.

**Now** ([PLAN3 EH](../plans/history/plan3-ea-en.md#phase-eh--the-smaller-merges-clock-wind-engine-voices-flung-bodies-workers-editor-helpers-storage-deterministic-steps);
[physics-and-sound.md](sound/scene-and-voices.md#the-vehicles-heard-one-pool-one-engine-voice-audiovehiclevoicesjs)).
audio/vehicleVoices.js `VehicleVoices` (one pool, `MAX_VEHICLE_VOICES` 8 across the kinds, each kind's own max kept),
`engineVoice`/`setEngine` with `ENGINES` (the car's four, the outboard), one `firingHz`; the three files are kinds
(`CAR_VOICE`, `BOAT_VOICE`, `HELI_VOICE`).

## 20. A body flung (P3, M)

**Found.** Three flight models with their own worlds: sim/thrown.js (a man thrown by a blow or blast, stepped on the
voxels), sim/bodyRagdoll.js `throwBody` (a crash victim, a ragdoll in the physics world), vehicles/core/aboard.js (men
aboard), all drawn with physics/ragdoll.js.

**Now** ([PLAN3 EK](../plans/history/plan3-ea-en.md#phase-ek--one-model-for-a-body-flung);
[physics-and-sound.md](physics/destruction.md#a-body-flung-simflungjs)).
sim/flung.js `fling(sim, m, o)` and `stepFlung`: one record (`m.thrown`); the point body (ai/thrown.js, with his
orientation) far from the camera, the jointed ragdoll (sim/bodyRagdoll.js `jointsAt`) within 30 m of it and always in a
car's cabin or on a ship's deck (vehicles/core/aboard.js in her frame); one hand-off each way (the camera, deep water, at
rest); one landing on `groundAt`; one rule of harm (`flungHit`); one getting up (`standUp`); a man's own `m.body` kept
while he is flung.

**Left.** The kraken's snatched men are still their own world-frame ragdolls; a shove (DX) is still a knock-back, not a
fling.

## 21. Poses and frames (P3, M)

**Open.** Each vehicle kind has its own frame helpers and Euler order: sim/carPhysics.js `carRot`/`carToWorld`,
sim/ordnance.js `carToLocal`, physics/heliCore.js `heliRot`, ai/helicopter.js `heliToWorld`/`heliToLocal`,
sim/bikeDynamics.js `bikeToWorld`/`bikeFrame`/`worldToBike`, physics/floating/hullDynamics.js, physics/floating/subDynamics.js,
sim/boatCrew.js `boatFrame`, ai/phoenix.js; physics/math.js has the quaternions (`qmul`, `qrot`). DV left "the own
models meet the core cars as boxes".

**Fix.** A `Pose { p, q }` from physics/math.js on every vehicle record (`toWorld(pose, l)`, `toLocal(pose, w)`), the
kinds' angles derived from it.

## 22. Worker pools (P3, S)

**Found.** Eight worker factories, each its own pool (the climb planner, climb holds, CSG, scan, the operator rig,
`MeshPool`, the sculpt client, the prebuild); 8 `new Worker`, 5 `terminate()`; each could take all cores.

**Now** ([PLAN3 EH](../plans/history/plan3-ea-en.md#phase-eh--the-smaller-merges-clock-wind-engine-voices-flung-bodies-workers-editor-helpers-storage-deterministic-steps);
[sim-core.md](sim-core.md#the-pages-workers-srcuiworkersjs)).
src/ui/workers.js `workers` (`kind`, `run`/`send` by id, `open` for the sculpt's and the prebuild's own protocols,
`cancel` on a scene change and when the page goes), sized `hardwareConcurrency` − 1; the eight factories are its kinds
(render/meshPool.js `MeshPool` over it).

## 23. Editor panel helpers (P3, S)

**Found.** `el()` in 8 editor files, `mk()` in 32, `slider()` in 9; ui/navPane.js (the tree with search) used by the
showcase, the help and the film pane only.

**Now** ([PLAN3 EH](../plans/history/plan3-ea-en.md#phase-eh--the-smaller-merges-clock-wind-engine-voices-flung-bodies-workers-editor-helpers-storage-deterministic-steps);
[editor-and-tools.md](editor/editor-internals.md#the-panels-dom-helpers-srcuidomjs)).
src/ui/dom.js `el`, `h` (props), `mk`, `slider`; the 8 `el`, 4 props-style `el`, 12 DOM `mk` (the other ~20 `mk` are
local factories of meshes and arrays, not DOM) and 8 of 9 `slider` are on it.

**Left.** clothPanel's `slider`; the rig's and editor's outliners through `createNavPane` (a UI change to check in the
browser).

## 24. Browser storage (P4, S)

**Found.** IndexedDB opened in five places (fileMenu, modelStore, the PBR texture cache, rig/stage.js,
ui/saveStore.js `openKvStore`, plus editor/versions.js); ~17 files used `localStorage`, not all guarded.

**Now** ([PLAN3 EH](../plans/history/plan3-ea-en.md#phase-eh--the-smaller-merges-clock-wind-engine-voices-flung-bodies-workers-editor-helpers-storage-deterministic-steps);
[editor-and-tools.md](editor/editor-internals.md#browser-storage-srcuistorejs)).
src/ui/store.js `openDb` (versioned stores, the quota told apart, a private window or none in memory) under
`openKvStore`, the model library, the bakes and the PBR cache; `prefs` for localStorage.

**Left.** The other localStorage users are not moved to `prefs` (editor.js's reads were already guarded).

---

## 25. Collisions: what breaks, what is marked (P2, M)

**Found** (before PLAN3 FD). Breakage and marks decided in ~15 places: the rigid contacts' friction and bounce
(physics/materials.js); rigid impacts only heard (physics/simPhysics.js `impactEvent`: a dropped crate broke and marked
nothing); a fragment on a voxel (`fragmentHit`: glass > 5 J, brittle > 20 J); sim/crush.js `crush`; the rams
(`ramStructure`, `breakWork`, `RAM_SHARE`); bullets (sim/ballistics.js `resolveImpact`); hail (`hailStrike`); the cars'
crashes (sim/suvParts.js, crashDeform, crashGlass); tanks (sim/tankCrush.js); people's blows and landings (sim/impact.js,
sim/closeCombat.js, sim/flung.js); ground marks (sim/groundMarks.js); decals (sim/wounds.js).

**Now** ([PLAN3 FD](../plans/history/plan3-fa-fn.md#phase-fd--one-collision-rule-what-breaks-and-what-is-marked-by-force-and-material);
[physics-and-sound.md](physics/destruction.md#one-collision-rule-what-breaks-and-what-is-marked-simcontactjs)).
sim/contact.js, the one rule for things: the pair's friction and bounce (the physics reads it), the energy shared by
compliance, each material's way of breaking (`BREAK`), the marks on the other (imprints through the ground's marks, the
rest as decals); the rigid world's impacts go through it (`contactOutcome`), and a fragment's voxel blow (`voxelBlow`).

**Left.** The bullets, the hail, the vehicles' crashes and the people's blows keep their own rules (the map of what was
left and why is in physics-and-sound.md).

## 26. Frigate rigging and masts on common physics (P1, L)

**Found.** The frigate (`src/vehicles/ship/`) does not use the common rope/cable or physics systems:
- Her standing and running rigging (shrouds, stays, sheets, braces, halyards, etc.) is defined as static line segments in
  `src/vehicles/ship/frigateLayout.js` (`buildRigging`) and drawn with catenary sag by `sagLine` in
  `src/vehicles/ship/rigging.js`. These are static shapes in the ship's frame, not dynamic lines of `sim/lines.js`.
  `sim/lines.js` is used only near the camera (overload/parting via `haulLine`/`pullLine`) and for the sails' cloth nets.
- Her masts break by custom logic in `src/vehicles/ship/parts.js` (`mastLoads`, `dropMast`, `PARTS.mastM`, `PARTS.topM`,
  `PARTS.mastT`) with hardcoded strength values. This does not use the common failure rule (`sim/failure.js`) or common
  physics (rigid bodies, contacts, `sim/contact.js`).
- Her ropes are not editor cable objects (`src/models/cable*.js`); they are ship-specific data.

**Geometry (checked).** The rigging endpoints are hooked at real positions: mast hounds, tops, crosstrees and yards
(`from`), hull chainplates/deadeyes at the channels (`to`), and deck pin rails / fife rails (via `running()`). Standing
rigging terminates at chainplates and mast hounds; running rigging terminates at pin rails. So the attachment points are
sound; only the simulation of the lines and masts is ship-specific.

**Now.** Nothing merged yet; the frigate keeps her own rigging and mast logic. (Audit §14 already lists "the frigate's
rigging lines … are static shapes in her frame" as left.)

**Left / to do.**
1. Move the frigate's standing and running rigging onto `sim/lines.js` dynamic lines (they already use it near the
   camera for overload), so tension, breaking, cutting and sag come from one solver. Touches `rigging.js`, `parts.js`,
   `frigateSim.js` and `render/frigate.js`.
2. Replace `mastLoads`/`dropMast` and `PARTS.mastM`/`topM`/`mastT` with the common failure rule (`sim/failure.js`) for
   wood, so a mast shears when its bending load exceeds the material's tensile strength. Touches `parts.js`.
3. Verify in the editor: open `?project=frigate`, check that shrouds/stays terminate at hull chainplates and mast
   hounds, and that a mast breaks under overload.

**Priority note.** High priority (P1): the frigate is a flagship scene; her rigging and masts should share the engine's
one line simulation and one failure rule so fixes reach her. Effort L (a phase of its own).

## Stragglers of DT, DU, DV, DX

What the four earlier merges left, checked on 2a9d3c37, with what has happened since:
- **DT (marks and dust;** [PLAN3 DT](../plans/history/plan3-do-dz.md#phase-dt--one-engine-ground-marks-and-dust-volumes-shared-by-every-scene)**).**
  Found apart: render/sand.js `SandHaze`, the stirrers' dust, the tank's puffs, impactFx's `Batch`, render/snow.js,
  render/snowDrift.js, natureFx's dust and meteor, carWinter's exhaust. **EB moved** SandHaze into the media pass; the
  stirrers' dust, the tank's puffs, impactFx's dust, natureFx's meteor fire and carWinter's exhaust onto the particle
  system; a wheel's dust laid along its way. **Left:** render/snow.js, render/snowDrift.js.
- **DU (water;** [PLAN3 DU](../plans/history/plan3-do-dz.md#phase-du--one-engine-water)**).** Found: sim/waterBody.js imported by
  6 files, ~11 own water lookups. **EC moved** sim/seaLife.js `waterColumn`, sim/cetaceans.js `seaAt` and the soldiers'
  `waterAt` onto waterBody (its bed voxel `i`, `puddles: false`, `openDepth`; from under the water's top it reads up to
  it); physics/forces.js `waterLevelOfWorld` is gone for waterBody's `waterLevel`; the shake's `waterAt` and the
  stirrers' `waterSurfaceAt` (under the car's import chain, which cannot import waterBody's splashes) read groundAt's
  `water`/`liquid` (the same rules); `waterShy.depthAt` and `waterDepthAt` were already on them. **Left:** your
  `waterAt` (player/walk.js: the drawn waves' height and a submarine's dry hull), breach's `waterAt` (is this cell water,
  not a level), sim/water.js `seaLevelAt` (a ship section's own tilted sea, outside waterBody by DU's choice; the
  soldiers read it round her hull), render/voxels.js `waterTops` (the mesher's pass). Splashes outside `SprayCloud`:
  cetaceans' `SplashPool`, the submarine's `Particles`; render/puddles.js.
- **DV (vehicles;** [PLAN3 DV](../plans/history/plan3-do-dz.md#phase-dv--one-engine-vehicles-crashes-and-debris)**).** Each kind's
  own ground model: **done (EC)**, every kind reads its wheels' and tracks' ground through sim/ground.js `wheelGround`
  over the one `env.ground`, one rule for "nothing under a wheel" (null), each kind keeping where it samples (the SUV's
  cast, the tank's track ends and climb, the bike's two wheels). Blasts per kind: **done (EF)**, one `carBlast`. Engine
  voice pools: **done (EH)**. **Left:** poses per kind (§21), ray hits per kind (§13).
- **DX (bodies and sound;** [PLAN3 DX](../plans/history/plan3-do-dz.md#phase-dx--one-engine-bodies-that-collide-sound-that-belongs-to-its-scene)**).**
  Steering per kind: **partly done (EE)**: sim/nav.js `steerAlong`, used today by ai/groupBehaviour.js (a group's
  members); sim/animals.js, sim/cetaceans.js and world/life/crowd.js `steer` do not import it (code checked 2026-12-23). Two
  `stepBodies`: **done (DZ)**, see hazard 9. **Left:** the steering above; audio contexts made in three places (audio/sound.js,
  audio/radio.js, audio/introSound.js), each registered with sceneSound but mixed apart (no shared master, limiter or
  occlusion).

## Stability hazards

All eleven are fixed; kept as a list of what to guard against.

1. **`world.events` never trimmed** in a scene, the HUD filtering all of it every update. Fixed (DZ): bounded
   (8192 → 4096), the HUD through a cursor.
2. **Event cursors broke when the list shrank or the world changed** (stages splicing or emptying it; few consumers
   reset). Fixed (DZ): sim/events.js cursors.
3. **GPU memory leaked on a scene change** (lamps rebuilt per `setWorld`, removes without `dispose()`, the old
   simulation not disposed). Fixed (EA, §3).
4. **Lights added after the first frame recompiled every lit shader** (seconds on D3D). Fixed (EA, §1).
5. **Render and audio drew from the simulation's seeded stream**, so a save or test did not replay the same by frame
   rate and tier. Fixed (DZ): `simRandom`.
6. **"0 means auto" parameters read with `??`** (the SUV mass 0 bug's pattern: a city interior of 0 floors when a
   zone's building set `floorFrom`; 25 params in models/ use 0 for auto/none). Fixed (DZ): the city interior through
   models/cityBuilding.js `floorBand`; the other readers checked (`> 0` or `||`); a test builds every model with its
   defaults filled in and left out (the same, no NaN).
7. **Module-level id counters** not reset per scene and not saved (`MAN_ID`, `TASK_ID`, ordnance's and the
   helicopter's `NEXT`, `BODY_ID`, shapes'), so ids after loading a save could equal loaded ones; other module state kept
   across scenes. Fixed (DZ): sim/ids.js, counters saved with a game and moved past the loaded ones; groundEdit's,
   quake's and voyages' material caches rebuilt when a material is added; climbGym's `CUR` let go; `MAP`, `LAY`, `NAV`
   are tables of constants (kept).
8. **Shader patches overwrote each other** (65 `onBeforeCompile =`, 7 chained). Fixed (EA, §10): `patchShader`.
9. **Two functions named `stepBodies`** and two `groundTop` with different meanings. Fixed (DZ):
   sim/bodyRagdoll.js `stepThrownBodies`, sim/groundEdit.js `isGroundTop`.
10. **Intervals never cleared** (the editor's `showScene` every 700 ms, the cinema and patrol panels, main.js: 7
    `setInterval`, 3 `clearInterval`). Fixed (EA): the editor's `life`, main.js `pageTimers`.
11. **Wall-clock budgets in the step** (`advance(simSeconds, budgetMs = 25)` stopping when out of time; detail patches
    advanced by `budgetMs`, so their result depended on the machine). Fixed (EH): `Simulation.tick` (fixed steps, the
    remainder carried, a cap by count; a capped frame defers the patches and the prebuild), `advance`'s cap a count, the
    patches by voxel-steps and whole steps
    ([sim-core.md](sim-core.md#steps-independent-of-the-machine-simulationtick-the-detail-patches-work)).
