# Engine audit: one system for each thing (2026-12-04)

The TODO's "One engine for all scenes" (now [the engine plan](../plans/engine-plan.md#one-engine)) asks for every thing the engine does to be done one way, so
that a fix in one place reaches every scene. PLAN3 DT (ground marks and dust), DU (water), DV
(vehicles, crashes, ramming) and DX (bodies and the scene's sound) merged four of them. This page is
the audit of the rest of `src/` (~900 files) on `plan-humans-world` at 2a9d3c37: what is still done
in more than one place, which piece is the best, what it costs the scenes, and how to make it one.
No code was changed by the audit. Each line names a file and the function or line it was found at;
the counts are from greps over `src/` and are approximate.

Priority: **P1** user-visible in many scenes or a stability risk (leaks, stalls, lost events,
non-determinism); **P2** visible in some scenes, or a large source of drift between scenes;
**P3** code health (a fix has to be made several times); **P4** tidy-up. Effort: **S** a day or
two, **M** a week, **L** more (a phase of its own).

## Summary

| # | System | Separate implementations | Priority | Effort |
|---|---|---|---|---|
| 1 | [Dynamic lights](#1-dynamic-lights-p1-m) | ~28 files make their own `PointLight`/`SpotLight`; 3 light pools (view's torches, lamps, flashlights) and sim/lights.js's list | P1 | M — **done (EA)** |
| 2 | [The world's event list](#2-the-worlds-event-list-p1-s) | ~~1 list, ~15 consumers each with its own cursor and reset rule; never trimmed in a scene, spliced by two stages~~ Done (DZ: sim/events.js) | P1 | S |
| 3 | [Renderer lifecycle](#3-renderer-lifecycle-on-a-scene-change-p1-m) | 118 renderers built by hand in render/view.js, 62 `setWorld` calls written out, 35 of 205 render modules with `dispose()` | P1 | M — **done (EA)** |
| 4 | [Random numbers](#4-random-numbers-p1-m) | ~~1 seeded global stream shared by sim, render and audio (~800 `Math.random()` calls); ~35 local PRNG copies~~ Done (DZ: sim/rng.js `simRandom`) | P1 | M |
| 5 | [Fire, smoke and particles drawn](#5-fire-smoke-and-particles-drawn-p1-l) | ~34 `THREE.Points` systems in ~30 files; fire drawn 7 ways, smoke 5 ways, splashes 3 pools | P1 | L — **done (EB)**, but the point systems its owners still move on the CPU (below) |
| 6 | ["What is at this point": ground and water lookups](#6-what-is-at-this-point-ground-and-water-lookups-p1-m) | ~20 ground-height functions, ~10 water-level functions | P1 | M — **done (EC)**: sim/ground.js `groundAt`, `waterAt` the water body |
| 7 | [Participating media (volumes)](#7-participating-media-volumes-p2-l) | 5 separate ray-marched volumes: smoke, ground dust, fog banks, clouds, lamp beams | P2 | L — **done (EB)**: one pass (a march, not froxels); the clouds apart |
| 8 | [Path finding](#8-path-finding-p2-l) | ~~10 searches (A*, Dijkstra) over 8 graphs; two walk grids for men~~ Done (EE: sim/nav.js, one search, one grid with profiles) | P2 | L |
| 9 | [People drawn](#9-people-drawn-p2-m) | 8 owners of `OperatorFigure`, 5 of `CrowdFigures`, a hand-built pilot | P2 | M — **done (ED)**, but the pilot and the single figures of the walk and the editors (below) |
| 10 | [Materials and shader patches](#10-materials-and-shader-patches-p2-l) | ~495 ad-hoc `MeshStandardMaterial`s in 120 files vs the PBR library in 23; 65 `onBeforeCompile` assignments, 7 chained | P2 | L — patches **done (EA)**, the one maker **done (EI)**: render/materials.js `mat`; 119 literals left (creatures, skin, water, effects) |
| 11 | [Editor stages](#11-editor-stages-p2-l) | ~~5 extra WebGLRenderers with their own lights and exposure (rig, camp, groups, objects, model library)~~ Done (EJ: render/stage.js, one shared renderer and studio) | P2 | L |
| 12 | [Blast physics](#12-blast-physics-p2-m) | ~~3 overpressure/impulse fits (+1 inline copy), ~12 blast entry points~~ Done (EF: sim/blast.js `blast`, sim/blastLaw.js `blastAt`) | P2 | M |
| 13 | [Rays and projectiles](#13-rays-through-the-voxels-and-projectiles-p2-m) | ~~4 voxel DDAs; ~7 projectile integrators~~ Done (EF: sim/raycast.js `walkCells`, sim/projectiles.js `stepProjectile`); per-kind ray hits | P2 | M |
| 14 | [Ropes, cables and sag](#14-ropes-cables-and-sag-p2-m) | ~~6 catenary/sag copies; `world.ropes` drawn straight~~ Done (EG: sim/lines.js, one line simulation for ropes, cables, chains and cloth); the frigate's rigging lines as static shapes | P2 | M |
| 15 | [Glass shards](#15-glass-shards-p2-s) | 2 shard renderers for one break | P2 | S — **done (EA)** |
| 16 | [Quality tiers](#16-quality-tiers-outside-renderqualityjs-p2-s) | 10 tier tables outside render/quality.js | P2 | S — **done (EA)**, but the metre LODs |
| 17 | [Clock, day and sun](#17-clock-day-and-sun-p3-s) | ~~3 `clockOf`, `hourOf`, a fixed 7–19 day, `sunNow` probing 6 places~~ Done (EH: sim/clock.js `timeOf`) | P3 | S |
| 18 | [Wind at a point](#18-wind-at-a-point-p3-s) | ~~~89 direct reads of `windSpeed`/`windDir`; 6 wind functions, the general one in editor/~~ Done (EH: sim/wind.js `windAt`) | P3 | S |
| 19 | [Vehicle engine voices](#19-vehicle-engine-voices-p3-s) | ~~3 near-copies (boat, car, heli voices)~~ Done (EH: audio/vehicleVoices.js) | P3 | S |
| 20 | [A body flung](#20-a-body-flung-p3-m) | ~~3 flight models (sim/thrown.js, bodyRagdoll throwBody, deckRagdoll)~~ Done (EK: sim/flung.js) | P3 | M |
| 21 | [Poses and frames](#21-poses-and-frames-p3-m) | ~10 per-kind `xToWorld`/`worldToX`/`xRot` | P3 | M |
| 22 | [Worker pools](#22-worker-pools-p3-s) | ~~8 worker factories, each its own pool~~ Done (EH: ui/workers.js) | P3 | S |
| 23 | [Editor panel helpers](#23-editor-panel-helpers-p3-s) | ~~`el()` ×8, `mk()` ×32, `slider()` ×9~~ Done (EH: ui/dom.js); `navPane` used by 2 | P3 | S |
| 24 | [Browser storage](#24-browser-storage-p4-s) | ~~5 IndexedDB openers~~ Done (EH: ui/store.js) | P4 | S |
| 25 | [Collisions: what breaks, what is marked](#25-collisions-what-breaks-what-is-marked-p2-m) | ~~~15 places deciding breakage and marks; the rigid bodies' impacts only heard~~ Done (FD: sim/contact.js, one rule; the bullets, the hail, the vehicles' crashes and the people's blows keep their own) | P2 | M |

Stragglers of the four merges already done: [below](#stragglers-of-dt-du-dv-dx). Stability hazards
found on the way: [below](#stability-hazards).

**Do first** (by what the user sees and what breaks): 2 (events: S, removes a class of "the
effect/sound did not happen" bugs and a slow leak), 3 (renderer lifecycle: GPU memory and stale
state on every scene change), 1 (lights: the shader recompiles that freeze a scene's start, the
muzzle flash done four ways), 4 (random: determinism of saves, replays and tests), 6 (ground and
water lookups: things standing on different grounds in the same place). 5 and 7 are the biggest wins
for the AAA look but are L; start them once 1–4 give them a stable base.

---

## 1. Dynamic lights (P1, M)

**Implementations**
- render/view.js:292 `fireLight` (the fire's light), :297 a pool of torch lights ("the nearest few
  get one"), :478 `flashLight` (explosions, muzzle).
- render/lamps.js:94 `pool()` spot lights for flood lights, made "the first time a world has lamps".
- render/flashlights.js:20 `FlashlightPool` (3 spots, made once).
- walk/walk.js:175 `lamp`, :187 `flashLamp` (your torch), :1347 the view-model's muzzle light.
- Muzzle and blast lights each its own: render/blood.js:135 `flash`, render/tankFx.js:61,
  render/enemies.js:463 (flash-bang), render/soldierFx.js:212/310, render/laser.js:15.
- Scene pieces each their own: render/smithy.js, greatHall.js, phoenix.js, dragon.js, spellFx.js,
  natureFx.js, campPower.js:346, climbGym.js:428 (intensity 60), catapult.js:67, furniture.js:56,
  frigate.js:1282 `lanternLight`, frigateSail.js, rail.js, railTrain.js, submarine.js (2),
  intro/introPlayer.js.
- sim/lights.js: the light *list* the agents see by (`w.lightPts`, fires, heaters, lamps, muzzle
  flashes, headlights, lit windows): already the one model of "where light is", but the renderer
  does not draw from it.
- render/lightLoops.js keeps the shader size down, render/lightningFlash.js the lightning.

**What differs / best.** The pools (flashlights, lamps) are right: a fixed number of lights made once,
so the lit shaders never recompile, given each frame to the nearest. The rest add a light when their
thing appears. three.js compiles a program per light count, so a light added after the first frame
recompiles every lit material (seconds on D3D: docs/engine/performance-and-rendering.md). sim/lights.js
already lists every emitter with its intensity and size.

**Risk.** A hitch the first time a scene shows lamps, a climbing gym, the camp's power or a lantern;
the muzzle flash looks different from the player's rifle, a soldier's, a tank's; lights over the
budget silently stack (16 point lights in the dock: lightLoops.js). TODO: "The load time 35–50 s"
(the material variants), "The kraken is a flat stand-in for seconds" (programs compiled late).

**One module: render/lightRig.js.**
```
const L = lightRig(scene, { point: N, spot: M, shadowed: K })   // made once, per quality tier
L.emit({ p, color, I, range, kind, key, until })                 // a short flash (muzzle, blast)
L.want(key, { p, dir?, cone?, color, I, range, shadow? })         // a steady light this frame
L.update(camera, w)                                                // nearest/brightest get real lights;
                                                                   // the rest a cheap stand-in (lamps.js's pool on the ground)
```
Fed from sim/lights.js `w.lightPts` (fires, heaters, lamps, windows, muzzle flashes) plus the
renderers' own emits. **Migration:** make the pool sizes a quality-tier entry; move flashlights.js
and lamps.js onto it (they are already pools); then the muzzle/blast flashes (blood, tankFx,
enemies, view.flashLight, walk); then the scene pieces; finally drop every `new THREE.PointLight`
outside it (a lint check).

**Done (PLAN3 EA, branch `renderCore`).** render/lightRig.js `LightRig`: per tier a fixed number of point and
spot lights (a few with shadows) made at the start, dark when unused; `RigPointLight`/`RigSpotLight`
stand-ins (three's fields, a standing request while drawn) replace every `new THREE.PointLight`/`SpotLight`
in render/, walk/ and intro/ (a node test checks), `requestLight({ pos, color, intensity, range, kind, ttl,
fade, key })` for one-offs; ranked by priority, then nearness against reach; the shadow casters into the
shadowed slots. The pools (flashlights, lamps, torches) and the muzzle and blast flashes are requests
now, each still with its own envelope (one shared muzzle-flash look is left). Not fed from sim/lights.js
yet; ~~the editor's stages (rig/: the tank's and rocket truck's flash, the stage's lights) keep their own.~~
Done (EJ, branch `editorStages`): the stages are lit by the one editor stage's studio and its own light rig
(render/stage.js); the tank's and rocket truck's flash, the jet's afterburner and a wreck's fire are stand-ins.
API: [performance-and-rendering.md](performance-and-rendering.md#the-renderer-core-one-lifecycle-one-light-rig-chained-shader-patches-plan3-ea).

## 2. The world's event list (P1, S)

**Done** ([PLAN3 DZ](../plans/PLAN3.md#phase-dz--engine-core-one-event-queue-separate-random-streams-per-world-ids), branch `simCore`):
sim/events.js, an EventList with a cursor per consumer ([the simulation core](sim-core.md#the-worlds-events-srcsimeventsjs));
every consumer below moved onto it, the stages' splices through `trimEvents`. What follows is the audit as it was.

**Implementations.** `world.events` (sim/world.js:169) is an array every part of the sim pushes to
(`{ type, pos, time, ... }`). Each consumer keeps an index into it: render/view.js:2069
`seenEvents`, render/enemies.js:769/820, render/flights.js:204, render/shards.js:43,
render/smithy.js:414, audio/sound.js:557 (`seenEvents`, reset only in `start()`), :838 (heli
events), walk/flight.js:124/667, walk/walk.js:3210, main.js:1030 `eventRows` (filters the whole list
every HUD update), and more by time (story runner, comms).

**What differs.** Nothing in a scene trims the list (grows for the whole session). The rig's dragon
and phoenix stages splice it (rig/dragonStage.js:156, rig/phoenixStage.js:144), rig/stage.js:3502
and rig/heliStage.js:130 empty it; only shards.js and smithy.js notice a shorter list. Reset on a
scene change is per consumer (view resets, enemies sets to the new length, sound.js only on start).

**Risk.** Events missed after a splice or a world swap (a blast with no flash, no sound, no shards;
the TODO's fixed "Groups preview throws every frame at `world.events.length`" was this list); a slow
memory and CPU leak in long sessions (HUD filtering).

**One module: sim/events.js.**
```
const bus = eventBus(w, { keep: 512 })   // a ring: seq numbers, never an index into an array
bus.push(ev)                             // ev.seq = ++bus.seq
const cur = bus.cursor()                 // per consumer; cur.next() yields what it has not seen,
                                         // knows when the world changed (bus.id) and starts again
bus.since(seq) / bus.recent(s)           // for the HUD and the story runner
```
**Migration:** add the bus with `w.events` as a getter over the ring (old readers keep working);
move the ~15 readers onto cursors; make the stages use the same bus; drop the splices.

## 3. Renderer lifecycle on a scene change (P1, M)

**Implementations.** render/view.js constructs 118 renderers in its constructor and calls 62
`setWorld(world)` by hand in `setWorld` (:689); the others are re-pointed through `update(dt, w)`
or not at all. Each `setWorld` cleans up in its own way: render/lamps.js:113 removes its groups and
builds a new `BoxGeometry` + new `MeshStandardMaterial` per lamp without disposing the old ones;
render/catapult.js:34, render/trains.js:26, render/torches.js:97 remove without dispose;
render/terminal.js:144 and render/litter.js:25 keep everything. Only 35 of the 205 render modules
have a `dispose()`. main.js:509 `load()` builds a new simulation and releases only the air solver
(`sim?.airSolver.release()`).

**Risk.** GPU memory (geometry, materials, their programs) grows with every scene visited; a renderer
added to view.js but forgotten in `setWorld` keeps the last scene's state (stale event cursors,
items); the showcase hopping from scene to scene is where it shows (slower each scene, a context lost
on the laptop).

**One module: a renderer contract in render/view.js (render/rendererSet.js).**
```
class RendererSet { add(r, { order }) ; setWorld(w) ; update(dt, w, cam) ; dispose() }
// every renderer: { setWorld(w), update(dt, w, cam), dispose(), stats?() }
// setWorld = dispose what the last world built (a per-renderer `owned` list of geometries,
// materials, textures: ownGeo()/ownMat() helpers) + build for w
```
**Migration:** add `own()` helpers and a check in the node tests (build a world, set another,
count live geometries: `renderer.info.memory`); put the 118 renderers in the set; fix the leaking
`setWorld`s found (lamps, catapult, trains, torches first); a sim `dispose()` for what a simulation
holds (workers, GPU air, intervals).

**Done (PLAN3 EA).** render/rendererSet.js `RendererSet` (`add(name, r, { setWorld })`, `setWorld(w)`,
`dispose()`), `Owned` (`own`, `listen`, `every`, `free`), `gpuOf`/`sweepGpu` (what the last world drew and
the new one does not: geometries, textures, meshes' buffers freed at every scene change, whoever built
them); view.js `registerRenderers` in the old order, the rest found by `renderersOf` and reset with
`clear()`; lamps share their parts, catapults, trains and torches free theirs; `Simulation.dispose()` (its
air's GPU buffers; the workers are module pools) for the old simulation and its places'. Two references
that kept the last world alive dropped (groundMarks' ramps, the editor's patrol and cinema panels).
Measured in PLAN3 EA.

## 4. Random numbers (P1, M)

**Done** ([PLAN3 DZ](../plans/PLAN3.md#phase-dz--engine-core-one-event-queue-separate-random-streams-per-world-ids), branch `simCore`):
the simulation draws from its own stream `simRandom()` (sim/, ai/, ship/, city/: 328 sites), render and audio from
the browser's Math.random; the local copies are one line each over sim/rng.js's generators, giving the same numbers
([the simulation core](sim-core.md#random-numbers-srcsimrngjs)). Left: walk/ (the player's own code, per frame) and rig/.
What follows is the audit as it was.

**Implementations.** sim/rng.js replaces `Math.random` globally with a seeded sfc32 (main.js:85
`seedRandom(...)`, saved with a snapshot: sim/snapshot.js:676). `Math.random()` is then called
~230 times in sim/, ~60 in ai/, ~390 in render/, ~130 in audio/, ~60 in walk/: render and audio draw
from the same stream as the simulation. Beside it ~35 local generators: `rng(seed)` in
ai/crewSkills.js:145, ai/flight.js:58, ai/helicopter.js:224, city/layout.js:50,
harbour/terminal.js:47, models/animal.js:140, models/climbRock.js:70, models/furniturePieces.js:36,
models/vegetation.js:87, render/giantSpider.js:50, render/patterns.js:175, render/villageKit.js:21,
render/webs.js:31, ship/crew.js:90, ship/shipyard.js:93, sim/apes.js:61, sim/giantSpider.js:105,
sim/groundCover.js:54, sim/monkeys.js:59, sim/ordnance.js:59, sim/seaLife.js:109; `mulberry` in
render/castleCourt.js:762 and render/frigateDamage.js:177; `rngOf` ai/groups.js:172,
sim/climbGym.js:202; `rand(M)` sim/groundContact.js:219, sim/groundMarks.js:159; `makeRng`
physics/math.js:275; `rng32` audio/acoustics.js:91; `seeded` intro/introMovie.js:60; `rand`
operator/hairGroom.js:226, render/church.js:43.

**Risk.** A saved game or a test plays on differently by the frame rate and the quality tier (every
spark and grain drawn takes a number from the sim's stream). TODO: "Tests that fail under load or on
some seeds" (fixed one by one; the cause stays). Unseeded behaviour can creep back in (render code
that runs inside a sim step).

**One module: sim/rng.js, grown.**
```
rngStream(name, seed?)   // a named, seeded stream: 'sim' (saved), 'fx' (render, never saved),
                         // 'audio', or per thing: stream(`crew:${id}`)
hash01(...ints)          // the stateless hash for placement (models, scatter)
```
`Math.random` left as the browser's own (render and audio by default), the sim made to call
`sim.rand()` (several already do: sim/fragments.js:147). **Migration:** add the streams; move sim/
and ai/ `Math.random()` to `sim.rand()` (grep-able); replace the local `rng(seed)` copies with
`rngStream`/`hash01` (one generator, one test); keep the snapshot saving the 'sim' stream.

## 5. Fire, smoke and particles drawn (P1, L)

**Implementations.**
- Fire from the simulation: render/flames.js `FlameRenderer` (the air grid's flames), drawn in the
  overlay pass, and render/volume.js (flames as emission in the ray-marched volume).
- Fire as sprites: render/flights.js:28 `Puffs` ('fire' | 'smoke' | 'spray'), used by
  render/frigateSail.js:314/338 (a gun's flash, a fire aboard at sea), render/shipWreckage.js:143 (a
  burning sail), render/helis.js:61, render/tankFx.js, render/carWinter.js (exhaust), rig/vehicles.js.
- Fire as its own meshes: render/torches.js (torch and candle flames), render/church.js:1393 (its
  candles' flames), render/greatHall.js (the jester's flame), render/jetMesh.js:213 (afterburner
  cones), render/phoenix.js, render/vehicles.js `it.flame`.
- A ship's fire at sea is a separate fire model (ship/shipFire.js `F.fires`) from the voxel fire.
- Smoke: render/volume.js (volumetric), render/smoke.js (billboards from the air grid), `Puffs`
  smoke, render/sand.js:459 `SandHaze`, render/natureFx.js (ash, comet), render/stirrers.js (the
  wind hose's dust), render/submarine.js:943 `Particles`.
- Particles in general (`new THREE.Points`): ~34 in ~30 files (blood, bodyDrips, breath, bubbles,
  carWinter, castleCourt, cetaceans, climbGym, flames, frigateSail, groundMarks, laser, natureFx,
  nightSky, rain ×2, shards, smoke, snowDrift, soldierFx, spray, stirrers ×2, submarine, tea, view,
  waterworks, waveSpray, weatherZones, webs, zoneFx, walk/flight.js …). Splashes: the shared
  `SprayCloud` (sim/waveSpray.js, ~10 users) beside render/cetaceans.js:503 `SplashPool` and
  render/submarine.js `Particles`. render/softPoints.js (round soft sprites) is used by 2.

**What differs / best.** The simulation's fire and smoke (flames.js + volume.js, from the air grid)
are the real thing: they move with the wind, heat, light and smoke the scene. `Puffs` is a cheap
pool with fixed colours, unlit, outside the air grid. The hand-made flames each animate and colour
their own way.

**Risk.** A fire on a ship at sea, on a heli, on a car, on a wall torch, on a candle look like
four different fires; their smoke does not drift with the scene's wind field or darken the light;
a fix to fire's colour (render/colors.js `blackbody`) reaches only one. TODO: "the river camp's
smoke a large white cloud", "the volcanic area is a glow sprite", motocross "reads as added
particles" (fixed for dust by DT), DV left "the exhaust's plume … a trail of soft sprites".

**One module: render/fx/ (a particle core + emitters) and a "source" API for fire.**
```
fx.pool(kind, { max, material: 'soft' | 'spark' | 'streak' | 'drop', lit, tier })
fx.emit(kind, p, v, { size, life, color, heat })      // one GPU-instanced pool per material
fire.source({ p, size, fuel, owner })                  // a small fire the sim does not grid
                                                       // (torch, candle, ship at sea, burning wreck):
                                                       // drawn by flames.js's shader, its smoke into
                                                       // the volume (7), its light into lightRig (1)
```
**Migration:** factor `Puffs` + `SplashPool` + submarine `Particles` + impactFx's `Batch` into the
pool (one shader set: soft, lit, by quality tier); move the ship/heli/jet/wreck fires to
`fire.source`; then torches/church candles onto the same flame shader; the smoke sprites into the
volume when 7 lands.

**Done (EB, branch `fireFx`):** render/particles.js, one system (a GPU-moved `glow` ring and a sorted `lit` pool,
one material; kinds as data; soft, lit by the DY rule, tiered: docs/engine/performance-and-rendering.md "One
engine: one particle system, one fire, one media pass"). Onto it: render/flames.js (its Points), `Puffs` (the
jets', helis', frigate's, tank's ~2 100 sprites), tankFx's dust and sparks, impactFx's dust, the fire bolt, the
laser's and the flares' sparks; as streams (moved by their owner, drawn by it) carWinter's exhaust, the stirrers'
two point systems, natureFx's meteor fire. One fire look: render/flameLook.js (the constants, `adaptFlame` for
the torches, candles, the church's candles, the jester, the fire bolt's core). **Left:** ~24 point systems
still their own (blood, bodyDrips, breath, bubbles, castleCourt, cetaceans' `SplashPool`, climbGym, frigate's
glare, groundMarks' spray, rain ×2, shards, smoke.js (the air grid's billboards), snowDrift, spray, submarine's
`Particles`, tea, waterworks, waveSpray's `SprayCloud`, weatherZones' points, webs' glints, zoneFx, walk/flight;
the stars are the sky's); jetMesh's afterburner cones and the phoenix's feathers are meshes; the ship's fire at
sea (ship/shipFire.js) is still a model of its own.

## 6. "What is at this point": ground and water lookups (P1, M)

**Implementations (ground height).** ai/dragon.js:116 `groundAt` (with the sea), ai/helicopter.js:1876
`groundY` (colTop + sea), sim/shake.js:197 `groundY` (the same, a copy), sim/tornado.js:100
`groundAt` (colTop, ground materials only), sim/animals.js:1209 `groundAt` (voxel scan down),
sim/giantSpider.js:285, sim/groundCover.js:122, sim/runoff.js:88, sim/suvDynamics.js:185,
sim/tankDynamics.js:55 `ground`, sim/bikeDynamics.js:112, sim/groundContact.js:231 `groundTop`
(owners skipped: the most complete), :268 `surfaceAt`, sim/groundEdit.js:40 `groundTop` (another
of the same name), sim/quake.js:378 and sim/bodyRagdoll.js:436 `groundUnder`, sim/stirrers.js:384,
sim/signalFlares.js:108 (tries `ai.floorAt`, then `sim.groundAt`), sim/walkBodies.js:80
`bodyFloorAt`, ship/frigateWorld.js:262 `floorAt`, sim/climbGym.js:138 `floorAt`,
spellHall/spellDirector.js:38 `floorAt`, intro/introMovie.js:86 `groundY` (a full column scan),
ai/rope.js:138 `groundBelow`, camp/stage.js:143, editor/terrainPanel.js:28 `groundTopAt`.
**(Water level):** see the DU stragglers below (~10 more).

**What differs.** Some count the sea as ground, some not; some skip liquid voxels, some skip the
voxels a car owns (`w.carOwners`), some stop at the first solid from the top (a tree crown, a roof),
some from a given height; some return `null` outside the world, some 0, some the sea level; walk
bodies (trains, stations) are seen by one.

**Risk.** Things standing on different grounds at one spot: a flare on a car roof, a dragon landing
on a crown, a spider on water, a body falling through a train floor; the DU fix (the wave field read
the pond through `seaAt`, stopped at the tank's top voxel) was this kind of bug.

**One module: sim/ground.js.**
```
groundAt(w, x, z, { from = top, solidOnly, skipOwners, skipLiquid, bodies = true }) // → { y, mat, owner, normal }
surfaceAt(w, x, z, from)   // ground or water, whichever is higher: { y, water, depth }
```
built on `w.colTop`, `groundContact.groundTop`'s owner rules, `walkBodies`, and sim/waterBody.js
for the water. **Migration:** write it with a test table of the cases above; switch the copies one
by one (each keeps its option set), removing the local ones.

**Done (EC, branch `lookups`;** [docs/engine/sim-core.md "The ground and the water at a point"](sim-core.md#the-ground-and-the-water-at-a-point-srcsimgroundjs-srcsimwaterbodyjs)**):**
sim/ground.js `groundAt(w, x, z, { from, depth, through, owners, skip, solidOnly, natural, liquid, ice,
load, bodies, sea, normal })` → `{ y, kind, material, mat, i, owner, rubble, water, normal, slope }` or
null, its rules in one table (the sea and liquids reported as `water` unless `liquid`; the cars', the
boats' and the trees' voxels, the plants and tall grass seen through unless asked; rubble, ice that
bears, a walk body's floor counted); `waterAt` is sim/waterBody.js `waterBody`. Moved onto it: the
dragon's `groundAt`, the helicopter's and the shake's `groundY` (`surfaceY`), the tornado's, the birds',
the ground cover's, the editor's `groundTopAt` and the route film's, the quake's `groundUnder`, the
whirlpool's `groundUnder`, the flares' (no longer the soldiers' floor), the intro's `groundY`, the spell
hall's `floorAt` and its ward rings', the soldiers' and your `floorAt` (the walk bodies' floor now for
the soldiers too), `groundContact.groundTop` and the cars' `voxelGround` (one, the other on it), the
vehicles' contact (`wheelGround`, below); the undergrowth's `plantAt` moved into it. Left as their own,
not a lookup of the voxel world's ground: sim/runoff.js (its roughness by its own tops), sim/bodyRagdoll.js
(the collider's grid), sim/climbGym.js (the gym's mats), camp/stage.js (the drones' height map),
ship/frigateWorld.js `floorAt` (a ship's sea bed, the land of the places round her past the grid),
ai/rope.js `groundBelow` (bisection against any `solid`, a world without voxels too), the giant spider
(it asks the soldiers' `floorAt`), sim/tankDynamics.js `heap` (what a tank climbs, not a height).

## 7. Participating media (volumes) (P2, L)

**Implementations.** render/volume.js (smoke, steam, flames from the air grid, ray-marched to the
depth buffer), render/groundDust.js `GroundDustRenderer` (the dust volume, its own 3D textures),
render/weatherZones.js (`GroundFogPass`, fog banks), render/clouds.js (the cloud layer marched),
render/lightBeams.js + lamps.js (a beam seen in fog, smoke and dust by sampling `smokeIn`),
render/waterOptics.js (under water). Plus the scene's `FogExp2` (render/view.js:1051).

**What differs.** Each marches its own medium against the depth buffer; none sees the others (dust in
front of smoke, a fog bank's light on the dust); only volume.js has self-shadowing from the sun;
DT left "a dust plume does not shadow the ground". Five full-screen passes where one would do.

**Risk.** Seams and order errors where two meet (a dust plume through smoke, a lamp beam in a fog
bank); five passes' cost on the laptop (TODO "30 fps at medium is not reached").

**One module: render/media.js**, a froxel (view-frustum voxel) grid each source writes into
(extinction, scattering albedo, emission), lit once by the sun's shadow map and the light rig, then
integrated in one pass; each of the five becomes a writer. **Migration:** start with ground dust and
fog banks (simplest); then volume.js's smoke; clouds stay a separate far layer but read the froxels'
transmittance.

**Done (EB, branch `fireFx`):** render/media.js `MediaPass`, one march a pixel in the post chain (where the fog
banks' pass was) through the fog banks, the ground's dust, the sand's haze and the air grid's smoke, over their
spans merged in order, the tier's steps shared by their lengths; lit by the sun through its shadow map, the sky,
the rig's spot lights and the fire. A march, not a froxel grid: the media are a few boxes along a ray, and a
froxel grid's 3D textures and its own pass would cost the laptop more than the march over their spans. The
clouds stay apart (kilometres up, their own low-resolution temporal pass; they are the sky behind the media).
The beams' cones stay for clear air. Without the post-processing (none of the tiers now) the old passes remain.

## 8. Path finding (P2, L)

**Implementations.** ai/enemies.js:139 `EnemyAI.path` (A* on a 0.4 m floor grid, hazards, doors),
ai/squad.js:740 `route` (A* on its own grid built at :540, cheaper along walls, links for parkour),
ai/carDriver.js:292 `planPath` (A* on `navGrid`, gates, wading), city/streets.js:328 `Heap` +
`pedRoute`/`carRoute` (graph of the streets), city/indoor.js:103 `roomPath`, city/traffic.js:102
`planRoute`, sim/monkeys.js:164 `route` (Dijkstra, O(n²) scan), sim/climbGym.js:163 `nodePath`,
ai/climbPlan.js:227 `planRoute`, ship/crew.js:293 `aloftRoute`. Steering each its own:
ai/groupBehaviour.js:122, sim/animals.js:1643, sim/cetaceans.js:300, city/crowd.js:301 `steer`
(sim/bodies.js `steerBodies` is shared by enemies and squad since DX). cinema/scriptPlayer.js walks
by `EnemyAI.path`.

**What differs.** Three binary heaps written out (squad, carDriver, enemies) and one class (streets);
the guards and the squad walk different grids with different costs (a squad man and a guard take
different ways round the same wall); animals have no path, only steering.

**Risk.** A fix to how men go round furniture (DX left: "heavy furniture does not block people …
their routes do not know it") has to be made in two grids; TODO "AI and tools: a general navigation
mesh for walkers and vehicles".

**One module: ai/nav/** — `search(graph, a, b, { cost, heuristic, maxNodes })` (one heap, one A*);
graphs: `walkGrid(w, { agent })` (one for men: the squad's wall cost and links + the guards'
hazards), `driveGrid` (carDriver's), `streetGraph`, `nodeGraph` (climb gyms, monkeys' trees, a
ship's rigging). **Migration:** the search first (S, no behaviour change, tests); then one walk grid
for enemies and squad (L, test every squad scene).

**Done (EE, branch `pathfinding`;** [docs/engine/sim-core.md "Navigation"](sim-core.md#navigation-one-search-one-grid-profiles-one-steering-srcsimnavjs-srcsimnavsearchjs)**):**
one A* (sim/navSearch.js `search`, one heap) for the guards' lattice (sim/nav.js `walkLattice`), the squad's grid, the
drive layer (carDriver's map moved into sim/nav.js), the streets (`Heap` gone), a building's rooms, the monkeys' trees and
the climbing gym; one world grid (sim/nav.js: walk layers by tiles through `groundAt`, the drive layer) with profiles
from a man crawling to a tank, kept up to date by the world's events, `pathTo` with a cache and string pulling; one
steering (`steerAlong`) for the dogs, the animals and a group's members. ai/climbPlan.js (a beam over stances) and
ship/crew.js `aloftRoute` (laid-out segments) are no searches. Left: the squad's own grid beside the guards' lattice
(PLAN3 EE "Left").

## 9. People drawn (P2, M)

**Implementations.** `new OperatorFigure` in render/enemies.js (through render/figurePool.js
`FigurePool`, LOD by render/lod.js budgets), render/cars.js (occupants), render/boatCrew.js,
render/frigateCrew.js, walk/walk.js (your body), walk/rockClimb.js, camp/stage.js, rig/stage.js;
`new CrowdFigures` (far, instanced) in render/enemies.js, render/cityLife.js, render/frigateCrew.js,
render/submarine.js; render/pilotFigure.js is a hand-built figure of primitives; render/bareFigure.js
strips kit; IK: operator/rig.js:4699 `limbIK`, render/riderIK.js, render/enemies.js:1438 `climbIK`,
ai/customAnims.js:189 `snapIK`.

**What differs.** Each owner keeps its own pool, its own LOD rule and budget (the frigate's crew and
the boat crews are outside `lod.budgets.character`), its own choice of outfit.

**Risk.** Too many full figures when crews and soldiers meet (the budget is per owner); the wrong look
for the scene: TODO "The wrong people for the scene: soldiers in full kit on the sofa, in the winter
car, on the crag; the seamen's bare feet are boot shapes"; a fix to a figure's LOD or its feet made
once per owner.

**One module: render/people.js** — every drawn person registered with `{ agent, role, outfit, seat?,
frame? }`; one pool of full figures by `lod.budgets.character` across all owners, the crowd figures
past it; the outfit from the scene's casting (one rule: soldiers only where the scene is military).
**Migration:** move cars' occupants and boat crews into FigurePool; then the frigate crew; the pilot
onto the operator rig (a flight-suit outfit).

**Done (ED, branch `peopleDrawn`):** render/people.js, asked by every owner that draws people: one level a
person (`people.ask`: 0 the full sculpt within `figDetail` among the `figFull` nearest of all owners, 1 the full
figure on its low meshes within `figFar`, 2 the crowd past it or past the tier's cap of full figures, `figFull` × 6,
the nearest winning across the owners), one posing rate by distance (`people.every`, `due`: `animRates`), one
source of what they wear (`dressOf`: his own, his archetype's outfit and sculpt, else the scene's casting `castOf`:
soldiers only where the scene is military; `dressFigure`, `farDressOf`). Moved onto it: render/enemies.js
(`splitFar`, `FIGURE_FAR` is `PEOPLE_FAR`), render/cars.js and render/boatCrew.js (dressed, levelled, posed by
it; not a default soldier any more), render/frigateCrew.js (its full figures under the shared cap), render/cityLife.js
and render/submarine.js (their crowds counted). A figure in clothes by patterns keeps them, baked, past the detail
distance where they make his silhouette (operator/clothFigure.js `LOOSE`: a robe, a coat, a cloak, a hood over the
painted low meshes; the bare body sculpted ahead, `prefetchAnat`). **Left:** the pools
are still per owner (enemies' `FigurePool`; the crews', the cars' and the boats' maps), only the cap and the levels
shared; render/pilotFigure.js is still hand-built (it wants the seat, ejection and canopy poses as clips); the walk's
your body (walk/walk.js), the crag's climber (walk/rockClimb.js) and the editors' single figures (camp/stage.js,
rig/stage.js) build their own `OperatorFigure` (one figure each, no LOD to share).

## 10. Materials and shader patches (P2, L)

**Implementations.** render/pbr.js (the material library: textures by quality tier, hex tiling,
triplanar, wet, weathering decals from render/decals.js `DecalMap`) used by 23 files; ~495
`new THREE.MeshStandardMaterial(` in 120 files tuned by hand; 41 files draw their own `CanvasTexture`s.
Shader patches: 65 `onBeforeCompile =` assignments; only 7 keep the one before (render/glassRain.js:106,
hailDents.js:62, edgeGround.js:106, frigate.js:147, frigateDamage.js:345, submarine.js:58,
villageDrawing.js:76). Wetness in four places (pbr.js, surface.js, worldSurface.js, kraken.js:660).

**Risk.** Rain wets the PBR library's surfaces but not a hand-made material; a quality tier changes
textures only for the library; a material given two patches loses the first silently; every
hand-made material is its own program (TODO "The load time: … the material variants").

**One module:** grow render/pbr.js into the only maker of lit materials (`mat(kind, { color, rough,
metal, wear })`, cached by key) and add render/shaderPatch.js `patch(material, name, fn)` (chained,
with `customProgramCacheKey` composed). **Migration:** the patch helper first (S); then the scene
pieces material by material (the props, vehicles, ships first: they are seen in the rain).

**The patch helper done (PLAN3 EA):** render/shaderPatch.js `patchShader(material, name, fn)`; every
`onBeforeCompile =` in src/ goes through it (a node test checks); the seven hand-made chains and the two
that called the library's patch themselves (officeDress, the trees' bark) are its chain now. The one
maker of lit materials is left.

**Done (PLAN3 EI, branch `materials`):** render/materials.js `mat(kind, opts)` is the one maker of lit materials made
by hand: 42 kinds (wood to chrome, stone to glass, plastic, rubber, paint, fabric, leather…) in physical ranges, shared
and cached by their options (`matUnique` for one changed later), the PBR library's textures where the tier has them
(render/quality.js `materials`), and one patch (`mat`) for the wandering colour, the dirt, the wear and the wetness:
the rain now wets the props, vehicles and ships as it wets the voxel surface. 520 hand-made literals in 124 files to
119 (creatures, skin, water, snow, the surface, effects, the editor's stages: their own shaders). The programs fall only
once those move too (a library material and a hand-made one alike are two programs); the measurements in
[performance: one material library](performance-and-rendering.md#one-material-library-plan3-ei).

## 11. Editor stages (P2, L)

**Implementations.** rig/stage.js (3,773 lines: its own renderer :585, ACES exposure 0.85, hemisphere
+ sun + rim lights :625, its own world and events, its own `explode` :1107), camp/stage.js:117 (0.85),
groups/stage.js:85 (0.9), objects/stage.js:72 (1.0), editor/modelLibraryUi.js; none imports
render/quality.js, post.js or sky.js. rig/heliStage.js, dragonStage.js, phoenixStage.js run their own
worlds inside the rig.

**Risk.** A figure, an object, a group looks different in its editor than in the game (exposure,
lights, no post, no sky); bugs fixed in render/view.js (shadows, tone mapping) stay in the stages;
the stages' worlds drift from the sim's (their event handling: hazard 2).

**One module:** one `View` with a "stage" preset (a small ground, a studio sky, the same post and
quality) that each editor module mounts. **Migration:** objects and groups stages first (small);
the rig last.

**Done (EJ, branch `editorStages`;** [docs/engine/editor/editor-internals.md "The editor's one stage"](editor/editor-internals.md#the-editors-one-stage-srcrenderstagejs)**):**
not a `View` (its hundred renderers and a world are not what a preview needs) but render/stage.js: one
WebGLRenderer for every editor view (the Rig with its vehicles, dragon, phoenix, helicopter, sculpt panel and
animation ghosts; Objects; Groups; the camp; the model library's pictures, queued, and its object editor; the
face and creature labs), one studio that is the world's light by day (its sun as the key, its hemisphere's
share and an environment map from its sky dome as the fill, a rim), the world's tone mapping and exposure
(1.0), its grade's contrast and saturation, PCF shadows, and a light rig moved from scene to scene. Each view
keeps its own 2D canvas; the stage draws into its own and copies the view's part out. Left: the world's AO
and bloom are not drawn on the stage; the stages' worlds (rig/heliStage.js, dragonStage.js, phoenixStage.js)
still their own; the quality tiers do not reach the stage (one setting: the studio's).

## 12. Blast physics (P2, M)

**Implementations.** Overpressure and impulse: sim/shake.js:113 `overpressure(W, r)` (Pa, a
Kinney-style fit), sim/vessels.js:239 `blastOverpressure(E, r)` (kPa, another fit: ~0.66× shake's at
Z = 1, ~0.8× at Z = 5), sim/fragments.js:69 `blastImpulse(E, d)`, re-derived inline in
sim/bodyHarm.js:308/320. Radii in sim/explosions.js:41–56 by their own cube-root rules. Entry points:
sim/explosions.js:32 `explode`, sim/ordnance.js:728 `battleBlast` (calls explode, shakeBlast,
blastVehicles, boatBlast), :697 `fragBlast`, :589 `carBlast`, sim/tankGun.js:342 `detonate`,
sub/torpedo.js:272 `detonate` (boatBlast only), ship/frigateWorld.js:1181 `shipBlast`,
ship/shipParts.js:570 `blastAboard`, sim/boats.js:949 `boatBlast`, physics/vehicleCore.js:415
`blastVehicles`, physics/carCore.js:102 `carBlast`, rig/stage.js:1107 `explode`.

**Risk.** The same charge hurts a man, a gas cylinder and a boat by different laws; a torpedo shakes
nothing on land, a ship's blast throws no men ashore; a blast tuned in one path is untuned in the next.

**One module: sim/blast.js** — `blastAt(E, r) → { dP, impulse, wind }` (one fit, one test against the
tables), `blast(sim, p, E, { medium: 'air' | 'water', owner })` doing every effect once (voxels,
bodies, vehicles, boats, shake, sound, light). **Migration:** the formulas first (S); then route the
entry points through `blast()`.

**Done (EF, branch `blastRays`;** [docs/engine/physics-and-sound.md "One blast"](physics-and-sound.md#one-blast-simblastjs-simblastlawjs)**):**
one law, sim/blastLaw.js `blastAt(W, r)` (Kingery–Bulmash's surface burst in Swisdak's fits: the side-on
overpressure and impulse, the dynamic pressure, the wind, the reflection, a body's load; a free-air burst),
read by shake's `overpressure`, vessels' `blastOverpressure`, fragments' `blastImpulse` and bodyHarm's sever
(its inline copy gone); the walls round a charge (`blastReflect`) and between it and a man (`blastShadow`).
One entry, sim/blast.js `blast(sim, p, E, o)`: `explode` and `battleBlast` are it; the gas cylinder's
bursts, the tank's HE, C4, the fuel tanks, the boilers, the meteor, the spells, the volcano and lightning
go through it, on the grid or off it, every consumer once (the cars by the one `carBlast`: carCore's is
`blastDents`, the push's). Left: the torpedo (its own column and boats), rig/stage.js's preview; the
voxels still broken by explode's speed rule, not by the load against their strength.

## 13. Rays through the voxels and projectiles (P2, M)

**Implementations.** Voxel walkers (Amanatides–Woo DDA): ai/sight.js:11 `traceVoxels` (5 users),
sim/wounds.js:236 (the rifle's hitscan, its own), audio/acoustics.js (its own), physics/voxelCollider.js:349
(its own). Ray hits per kind: sim/ordnance.js:264 `firstHit` (`heliRayHit`, `carRayHit`,
`boatRayHit`). Flight integrators: sim/ordnance.js (rounds, rockets; shared by tankGun), ship/guns.js
(round shot), sim/catapult.js, sim/thrown.js, ai/thrown.js, ai/artillery.js, sim/launchers.js,
sim/bulletFlight.js (the rifle's curve applied to a hitscan).

**One module: sim/rays.js** (`traceVoxels` the one DDA, `rayWorld(w, from, dir, L, { kinds })` the
voxel + every body kind) and sim/flight.js (`stepProjectile(g, dt, { drag, wind, gravity })`, a
round, a ball, a stone, a grenade by its spec). **Migration:** move wounds and acoustics onto
`traceVoxels` (tests: the thin roof at a slant); then the integrators.

**Done (EF, branch `blastRays`;** [docs/engine/physics-and-sound.md "One ray walker", "One flight"](physics-and-sound.md#one-ray-walker-simraycastjs)**):**
sim/raycast.js `walkCells`, the one walk, under ai/sight.js `traceVoxels`, sim/wounds.js `raySolid` and
`layerAlong` (exact lengths, were samples), audio/acoustics.js `castRay` and `occlusion` (exact lengths),
physics/voxelCollider.js `rayGrid`; `rayVoxels` with its options (what stops it, the face, the layers, the
thickness, where it comes out). sim/projectiles.js `stepProjectile` (a motor, the drag by shape: G1/G7 by a
BC, a sphere, an arrow, a length, or a decay; the wind; gravity or a zone's pull) under sim/ordnance.js,
sim/explosions.js's projectiles, sim/fragments.js, ship/guns.js, sim/tankGun.js, sim/bulletFlight.js (now
G1), sim/launchers.js. Left: the per-kind ray hits (`firstHit`), a round's water entry sampled
(wounds `waterEntry`), sim/catapult.js (its arm only; its bolt flies as an arrow), ai/artillery.js
(a closed form), the thrown men (§20).

## 14. Ropes, cables and sag (P2, M)

**Implementations.** ship/anchors.js:54 `catenary`, ship/rigging.js:120 `sagLine`,
render/frigateDamage.js:567 (grapnel lines), render/frigateSail.js:22 (anchor cable), render/rail.js:248
(the messenger wire), render/crashDamage.js:529 `sagOf`; `world.ropes` (ai/rope.js, ai/ropeTeam.js,
models/rope.js, the helicopter's) drawn as straight lines top to bottom (render/ropes.js);
render/laundry.js sways in a shader; sim/clothDrape.js (cloth on a body) and ship/sails.js (sails)
are the two cloth solvers.

**Risk.** TODO "Rappelling ropes come straight out of the air … the rope must be real and anchored";
DX left "the laundry is drawn swaying … nothing yet for a capsule to push".

**One module: sim/rope.js** — a rope as a chain of points (PBD/verlet) between anchors, its length,
mass and load; a static catenary for the long, still ones; drawn by one tube renderer.
**Migration:** the catenary helper first (S: the six copies); then `world.ropes` as real ropes with
anchors (the rappel TODO item).

**Done (EG, branch `ropes`;** [docs/engine/physics-and-sound.md "One line simulation"](physics-and-sound.md#one-line-simulation-ropes-cables-chains-and-cloth-plan3-eg)**):**
sim/lines.js (not sim/rope.js: ai/rope.js is the men on the ropes), one XPBD solver in small steps for every
line (`makeLine`: fibre ropes, steel wire rope, chains, cords and wire by `LINE_KINDS`; tension, breaking,
cutting by `CUTS`, heat, anchors, the ground, voxels, bodies, wind) and the hanging cloth (`makeCloth`: the
same solver on a grid, `CLOTHS`), its chains solved directly; `world.lines` stepped by `stepLines` within a
budget by tier. `world.ropes` are anchored lines (ai/ropeLines.js), drawn as tubes with their lay
(render/ropes.js). The static shapes (`catenaryPoints`, `sagPoints`, `sagAt`, `sagOfTension`, `sagOfSlack`,
`elasticCatenary`) under ship/anchors.js `catenary`, ship/rigging.js `sagLine`, render/frigateDamage.js (the
grapnel lines), render/frigateSail.js (the anchor cable), render/rail.js (the messenger wire),
render/castleCourt.js, render/floats.js, render/climbRock.js. render/crashDamage.js `sagOf` is a car body's
sag, not a line's: left. The laundry is cloth of the solver now (sim/hangingCloth.js: two-way with the
bodies). Left: sim/clothDrape.js (cloth on a body) and ship/sails.js (sails) are still their own solvers; the
frigate's rigging lines (and a parted one, render/shipWreckage.js) as static shapes in her frame; the climbing
ropes routed through their quickdraws (a sliding constraint), the crane's spreader ropes (harbour/terminal.js:
a pendulum), the helicopter's hoist and the tow cables (none yet).

**Done (EX, branch `clothCut`):** the clothes on the people are nets of sim/lines.js (`makeMeshCloth`;
sim/clothDrape.js `LiveCloth` wraps one: its own solver is gone; his limbs are the solver's capsules), so a
blade cuts them as it cuts a curtain. Hanging cloth is placed in scenes (models/clothWorks.js) and drawn by
one renderer (render/hangingCloth.js, from render/ropes.js). The line and cloth tiers are in the one table
(render/quality.js `lines`, `hangCloth`). The sails are on it too (PLAN3 FG: ship/sails.js nets with the wind as `net.force` and gravity
as `env.gv`, their own solver gone): **there is one cloth solver**. Left: the drape's one-off settling when a garment is first made (`drapeGarment`:
seams, layers, the body's field) is sim/clothDrape.js's own passes.

## 15. Glass shards (P2, S)

**Implementations.** render/shards.js `ShardRenderer` (up to 600 points, its own `Math.random`
physics, from every `'glass'` event: sim/simulation.js:1831 `glassNoise`, sim/furniture.js:348/964/969),
and render/windows.js:283 `drawShards(w.shards)` (the sim's shards: sim/windows.js:106,
sim/crashGlass.js:78, sim/furniture.js:332; hurt and picked up by sim/glassHurt.js).

**Risk.** A pane or a glass piece of furniture that breaks is likely drawn twice (the sim's shards
and a burst of points that do not hurt and cannot be picked up; to check in the browser).

**Fix:** drop the event burst where the sim makes shards (keep it only for glass with no shards of its
own, or have those push to `w.shards` too); one renderer.

**Done (PLAN3 EA).** Only the furniture's glass was drawn twice (sim/furniture.js pushes `w.shards` and a
`glass` event; a window's break emits no event): render/shards.js `simShardsAt` skips the burst where the
simulation's shards were just thrown; voxel glass (glassNoise) keeps its burst, having no shards of its own.

## 16. Quality tiers outside render/quality.js (P2, S)

**Implementations.** render/apes.js:41 `APE_TIERS`, render/monkeys.js:30 `MONKEY_TIERS`,
render/seaLife.js:43 `FISH_TIERS`, render/nightSky.js:35 `SKY_TIERS`, render/groundMarks.js:27
`MARKS_TIERS`, render/groundDust.js:16, sim/groundDust.js:43 `DUST_TIERS`, render/commandWall.js:26,
render/brass.js:13/14 `BRASS_CAP`, `MAG_CAP`; render/quality.js has `QUALITY_PRESETS` and `FX_TIERS`.
Distances in metres in some (apes' `lod: [10, 30]`, seaLife `far`) where render/lod.js measures
size on the screen.

**Risk.** The Graphics menu and the auto governor (`autoStep`) cannot see these; a new tier (DS's 2K
textures, a "lowest") has to be added in eleven places; LOD by metres ignores a long lens.

**Fix:** each table becomes a section of `QUALITY_PRESETS` (`preset.apes`, `preset.marks` …) read
through `presetOf(level)`; metre LODs onto lod.js screen sizes.

**Done (PLAN3 EA)** but for the metre LODs: render/quality.js `TIER_SECTIONS` (apes, monkeys, fish, sky,
marks, dustDraw, dust, commandWall, brass, mags, fx) are sections of every preset (`presetOf(level).apes`),
the old names views of them (`APE_TIERS = tiersOf('apes')`); and `lights`, the light rig's counts.

## 17. Clock, day and sun (P3, S)

city/life.js:208 and rail/trains.js:152 `clockOf` (the same code twice), render/railKit.js:234
`clockOf` (another rule: `rail.clock ?? city.t ?? startHour`), sim/feast.js:85 `hourOf`,
sim/animals.js:1199 `sunUp` (fixed 7–19 h: birds roost at seven in a polar summer and wake at night in
winter), sim/power.js:100 `sunNow` (looks for the sun in six places: `sim.sky.sunDir`,
`sim.sky.sun.dir`, … `W.sunDir`). The sky's real model is sim/sky.js (`sunPosition`, `sunTimes`).
**Fix:** sim/clock.js: `clock(sim) → { t, day, hour, sunDir, sunUp, dusk }` from sim/sky.js, cached
per step; the copies call it. **Done (EH, `smallMerges`):** sim/clock.js `timeOf(sim | weather)` →
`{ hour, day, year, t, known, running, speed, sunDir, elevation, azimuth, sunUp, daylight, twilight }`
(cached per weather and moment), `yearSeconds`, `clockHours` (from ai/patrol.js), `hourOfDay`; every
copy above calls it, and three more fixed days found on the way (ai/magicAI.js 7–18.5 h,
sim/bodyWeather.js's 6–18 h sine, the voyages' `timeOfDay`). See [sim-core.md](sim-core.md#the-clock-the-day-and-the-sun-srcsimclockjs).

## 18. Wind at a point (P3, S)

~89 direct reads of `weather.windSpeed`/`windDir` (sim, ai, render, ship); sim/airAt.js `airAt` (the
air grid), editor/windMap.js:50 `windAt` (the grid where it has it, else the weather by height: the
general function, in the editor), sim/waveSpray.js:820 `seaWind` (log profile over the sea),
sim/bulletFlight.js:37 `windVec`, sim/carWind.js:59 `windAtCar`, sim/foliage.js (low over the ground).
The direction convention agrees today. **Fix:** move `windAt` to sim/wind.js with the height profile
(land or sea roughness) and gusts; the copies call it; a fire's draught, a bullet's drift and a
flag then feel the same wind. **Done (EH, `smallMerges`):** sim/wind.js `windAt(sim, x, y, z, out, { above,
sea, gusts, air })` (airAt where the air runs, else the weather by height over land or sea, gusts by time and
place), `weatherWind`, `windHeading`, `windProfile` (from airPressure), `gustAt`; windMap's `windAt`, `seaWind`,
`windVec` gone, carWind's and foliage's weather part on it, ~25 vector reads moved (sim/bloodWater.js had x and z
swapped). Scalar reads of `windSpeed` (a storm's threshold) and the angles (waves, a ship's head to wind) stay.
See [sim-core.md](sim-core.md#the-wind-at-a-point-srcsimwindjs).

## 19. Vehicle engine voices (P3, S)

audio/boatVoices.js, audio/carVoices.js, audio/heliVoices.js: the same pool (nearest N, HRTF panner,
Doppler, occlusion, `noiseTo` layers), 235/276/213 lines, ~260 lines differing in a crude diff, caps
3/4/3 each (`MAX_*_VOICES`) on top of sound.js's `MAX_VOICES = 28`. **Fix:** audio/vehicleVoices.js
(the pool; a kind's synthesis passed in), one cap across kinds. **Done (EH, `smallMerges`):**
audio/vehicleVoices.js `VehicleVoices` (one pool, `MAX_VEHICLE_VOICES` 8 across the kinds, each kind's own
max kept), `engineVoice`/`setEngine` with `ENGINES` (the car's four, the outboard), one `firingHz`; the
three files are kinds (`CAR_VOICE`, `BOAT_VOICE`, `HELI_VOICE`). See
[physics-and-sound.md](physics-and-sound.md#the-vehicles-heard-one-pool-one-engine-voice-audiovehiclevoicesjs-plan3-eh).

## 20. A body flung (P3, M)

sim/thrown.js (a man thrown by a blow or a blast, sim/bodyHarm.js:207 `blastThrow`: a body stepped on
the voxels, drawn limp), sim/bodyRagdoll.js (a crash victim: an articulated ragdoll in the physics
world, `throwBody`), ship/deckRagdoll.js (men aboard). All three draw with physics/ragdoll.js.
TODO "a hip-thrown man flies upright while the figures load". DX left "a shove does not … throw him as
a ragdoll". **Fix:** one `fling(sim, e, J)` over bodyRagdoll's physics ragdoll (the voxel step kept
as its fallback without the physics world). **Not in EH** (`smallMerges` did the other small merges): three
models with their own worlds (the voxels, a car's cabin in the physics world, a ship's frame); a phase of its own.
**Done (EK, `flungBody`):** sim/flung.js `fling(sim, m, o)` and `stepFlung`: one record (`m.thrown`), the point
body (ai/thrown.js, now with his orientation) far from the camera, the jointed ragdoll (sim/bodyRagdoll.js `jointsAt`)
within 30 m of it and always in a car's cabin or on a ship's deck (ship/deckRagdoll.js in her frame); one hand-off
each way (the camera, deep water, at rest); one landing on `groundAt`; one rule of harm (`flungHit`: the anatomy's
blow on the part and the impact's bruising, a throw's own landing off both); one getting up (`standUp`); a man's own
`m.body` kept while he is flung. See [physics-and-sound.md](physics-and-sound.md#a-body-flung-simflungjs-plan3-ek).
Left: the kraken's snatched men are still their own world-frame ragdolls (held, then let go into the sea); a shove
(DX) is still a knock-back, not a fling.

## 21. Poses and frames (P3, M)

sim/carPhysics.js:1018 `carRot` / :1026 `carToWorld`, sim/ordnance.js:379 `carToLocal`,
physics/heliCore.js:38 `heliRot`, ai/helicopter.js:251 `heliToWorld`/`heliToLocal`,
sim/bikeDynamics.js:408/422/467 `bikeToWorld`/`bikeFrame`/`worldToBike`, ship/hullDynamics.js:151/161,
sub/subDynamics.js:220/229, sim/boatCrew.js:44 `boatFrame`, ai/phoenix.js:64; physics/math.js has the
quaternions (`qmul`, `qrot`). Each kind its Euler order. DV left "the own models meet the core cars
as boxes". **Fix:** a `Pose { p, q }` from physics/math.js on every vehicle record
(`toWorld(pose, l)`, `toLocal(pose, w)`), the kinds' angles derived from it.

## 22. Worker pools (P3, S)

ai/climbPlan.js:289 `PLAN_WORKER` (its own pool of up to 3), models/climbHolds.js:18,
objects/csg.js:353, objects/scan.js:11, operator/rig.js:3755, render/meshPool.js:92 (`MeshPool`, 2),
render/sculptClient.js:15, sim/prebuild.js:214. 8 `new Worker`, 5 `terminate()`. **Fix:** one pool
(`workers.run(module, msg, transfer)`, sized by `hardwareConcurrency`, terminated on page hide), so
the mesher, the climb planner and the prebuild do not each take all cores. **Done (EH, `smallMerges`):**
src/ui/workers.js `workers` (`kind`, `run`/`send` by id, `open` for the sculpt's and the prebuild's own
protocols, `cancel` on a scene change and the page gone), sized hardwareConcurrency − 1; the eight
factories are its kinds (render/meshPool.js `MeshPool` over it). See [sim-core.md](sim-core.md#the-pages-workers-srcuiworkersjs).

## 23. Editor panel helpers (P3, S)

`const el = (tag, attrs, ...kids)` in 8 editor files (cinemaPanel, editor, fileMenu, filmPane,
modelLibraryUi, patrolPanel, terrainMode, terrainPanel); `mk()` in 32 files; `slider()` in 9
(editor/animEditor.js, clipEditor.js, groups/panel.js, objects/panel.js, rig/clothPanel, facePanel,
groomPanel, sculptPanel, weatherPanel); ui/navPane.js (the tree with search) used by the showcase,
the help and the film pane only. **Fix:** ui/controls.js (`el`, `row`, `slider`, `check`, `select`)
and the rig's and editor's pane lists through `createNavPane`. **Done (EH, `smallMerges`), but the pane
lists:** src/ui/dom.js `el`, `h` (props), `mk`, `slider`; the 8 `el`, 4 props-style `el`, 12 DOM `mk` (the
other ~20 `mk` are local factories of meshes and arrays, not DOM) and 8 of 9 `slider` on it (clothPanel left to
the cloth's branch). The outliners through `createNavPane` not done (a UI change to see in the browser). See
[editor/editor-internals.md](editor/editor-internals.md#the-panels-dom-helpers-srcuidomjs).

## 24. Browser storage (P4, S)

IndexedDB opened by editor/fileMenu.js:58, editor/modelStore.js:36 `idbBackend`, render/pbr.js:520
(the texture cache), rig/stage.js:505, ui/saveStore.js:106 `openKvStore` (the general one), and
editor/versions.js; ~17 files use `localStorage`, not all inside try/catch (editor/editor.js:63/70).
**Fix:** everything through `openKvStore`; one `prefs` helper for localStorage. **Done (EH, `smallMerges`):**
src/ui/store.js `openDb` (versioned stores, the quota told apart, a private window or none in memory) under
`openKvStore`, the model library, the bakes and the PBR cache; `prefs` for localStorage (editor.js's reads
were already guarded; the other localStorage users not moved). See
[editor/editor-internals.md](editor/editor-internals.md#browser-storage-srcuistorejs).

---

## 25. Collisions: what breaks, what is marked (P2, M)

**Implementations** (before PLAN3 FD): the rigid contacts' friction and bounce (physics/materials.js); the rigid
impacts only heard (physics/simPhysics.js `impactEvent`: a crate dropped broke nothing and marked nothing); a
fragment on a voxel (`fragmentHit`: glass > 5 J, brittle > 20 J); a weight on what is built (sim/crush.js `crush`);
the rams (`ramStructure`, `breakWork`, `RAM_SHARE`); bullets (sim/ballistics.js `resolveImpact`); hail (`hailStrike`);
the cars' crashes (sim/suvParts.js, crashDeform, crashGlass); tanks (sim/tankCrush.js); people's blows and landings
(sim/impact.js, sim/closeCombat.js, sim/flung.js); the ground's marks (sim/groundMarks.js); decals (sim/wounds.js).

**Done (PLAN3 FD, branch `collisions`):** sim/contact.js, the one rule for things: the pair's friction and bounce (the
physics reads it), the energy shared by compliance, each material's way of breaking (`BREAK`), the marks on the other
(imprints through the ground's marks, the rest as decals); the rigid world's impacts go through it
(`contactOutcome`), a fragment's voxel blow (`voxelBlow`). The map of what decides what, and what was left as it
was and why: [physics-and-sound.md](physics-and-sound.md#one-collision-rule-what-breaks-and-what-is-marked-simcontactjs-plan3-fd).

## Stragglers of DT, DU, DV, DX

What the four merges left, checked again on 2a9d3c37:
- **DT (marks and dust):** still their own: render/sand.js:459 `SandHaze`, render/stirrers.js (the
  wind hose's dust, 2 point systems), render/tankFx.js (muzzle and impact puffs through `Puffs`),
  render/impactFx.js:73 `Batch` (bullet dust), render/snow.js (its own field), render/snowDrift.js;
  also not listed in DT: render/natureFx.js (a quake's and a meteor's dust), render/carWinter.js
  (exhaust as `Puffs`). They belong in 5 and 7 above. **EB:** SandHaze into the media pass; the stirrers' dust,
  the tank's puffs, impactFx's dust, natureFx's meteor fire and carWinter's exhaust onto the particle system;
  a wheel's dust laid along its way (a trailing plume). Still their own: render/snow.js, render/snowDrift.js.
- ~~**DU (water):** sim/waterBody.js is imported by only 6 files. Still separate: sim/seaLife.js:59
  `waterColumn`, sim/cetaceans.js:67 `seaAt`, sim/shake.js:172 `waterAt`, sim/stirrers.js:178
  `waterSurfaceAt`, physics/forces.js:48 `waterLevelOfWorld`, walk's `waterAt`; and, not in DU's list,
  sim/breach.js:100 `waterAt`, sim/waterShy.js:25 `depthAt`, sim/waterWake.js:106 `waterDepthAt`,
  sim/water.js:321 `seaLevelAt`, render/voxels.js:193 `waterTops`.~~ Done (EC, `lookups`): `waterColumn`,
  `seaAt` and the soldiers' `waterAt` are waterBody's (its bed voxel `i`, `puddles: false`, `openDepth`;
  from under the water's top it reads up to it); physics/forces.js `waterLevelOfWorld` gone for waterBody's
  `waterLevel` (a point under a deck: the water round it); the shake's `waterAt` and the stirrers'
  `waterSurfaceAt` (under the car's import chain, which cannot import waterBody's splashes) from groundAt's
  `water`/`liquid` (the same rules); `waterShy.depthAt` and `waterDepthAt` were already on them. Left: your
  `waterAt` (walk/walk.js: the drawn waves' height and a submarine's dry hull), breach's `waterAt` (is this
  cell water, not a level), `seaLevelAt` (a ship section's own tilted sea, outside waterBody by DU's choice;
  the soldiers keep reading it round her hull), `waterTops` (the mesher's pass over the grid). Splashes outside `SprayCloud`:
  render/cetaceans.js:503 `SplashPool`, render/submarine.js `Particles`; render/puddles.js.
- **DV (vehicles):** ~~each kind's own ground model (sim/suvDynamics.js:185, tankDynamics.js:55,
  bikeDynamics.js:112, carPhysics.js)~~ (done, EC: every kind reads its wheels' and tracks' ground through
  sim/ground.js `wheelGround` over the one `env.ground` (groundContact `groundTop` on `groundAt`), one rule for
  "nothing under a wheel": null, where the core car and the bikes stood at 0 and the SUV at −1e9; each kind
  keeps where it samples: the SUV's cast, the tank's track ends and climb, the bike's two wheels), poses per kind (21), ~~blasts per kind (12: `carBlast` twice:
  physics/carCore.js:102 and sim/ordnance.js:589)~~ (done, EF: one `carBlast`, sim/ordnance.js, from sim/blast.js;
  carCore's is `blastDents`, the push's dents), ray hits per kind (13), ~~three engine voice pools (19)~~ (done, EH: one pool).
- **DX (bodies and sound):** steering still per kind (ai/groupBehaviour.js:122, sim/animals.js:1643,
  sim/cetaceans.js:300, city/crowd.js:301); `stepBodies` is the name of two different functions
  (sim/bodies.js, the body step; sim/bodyRagdoll.js:290, the thrown ragdolls); audio contexts still
  made in three places (audio/sound.js:140, audio/radio.js:50/98, audio/introSound.js:75), each
  registered with sceneSound but mixed apart (no shared master, limiter or occlusion).

## Stability hazards

1. ~~**`world.events` is never trimmed** in a scene (sim/world.js:169; only stages and carWinter's own
   list are): it grows for the session, and main.js:1030 `eventRows` filters all of it every HUD update.~~
   Done (DZ): bounded (8192 → 4096), the HUD through a cursor.
2. ~~**Event cursors break when the list shrinks or the world changes**: rig/dragonStage.js:156 and
   rig/phoenixStage.js:144 splice it, rig/stage.js:3502 and rig/heliStage.js:130 empty it; of ~15
   consumers only render/shards.js:43 and render/smithy.js:414 reset; audio/sound.js:557's
   `seenEvents` is reset only in `start()`. Missed flashes, sounds, shards (see 2).~~ Done (DZ): sim/events.js cursors.
3. ~~**GPU memory leaks on a scene change**~~ (fixed, EA: §3): render/lamps.js:113 builds a new geometry and material per
   lamp each `setWorld` and only removes the old groups; catapult.js:34, trains.js:26, torches.js:97
   remove without `dispose()`; 35 of 205 render modules have a dispose. main.js:509 `load()` does not
   dispose the previous simulation (only `airSolver.release()`).
4. ~~**Lights added after the first frame recompile every lit shader**~~ (fixed, EA: §1) (render/lamps.js `pool()` on the
   first world with lamps, climbGym.js:428, campPower.js:346, furniture.js:56, frigate.js:1282,
   walk/walk.js:1347): a freeze of seconds on D3D when such a scene or object first shows.
5. ~~**Render and audio draw from the simulation's seeded stream** (main.js:85 installs it as
   `Math.random`): a save or a test does not replay the same by frame rate and quality tier.~~ Done (DZ): `simRandom`.
6. ~~**"0 means auto" parameters read with `??`** (the SUV mass 0 bug's pattern): sim/createSimulation.js:111
   `(P.floorTo ?? P.floors) - (P.floorFrom ?? 0)` with models/cityBuilding.js's `floorTo` 0 meaning "its
   top" gives a city interior of 0 or fewer floors when a zone's building sets `floorFrom` (main.js
   fills every param with its default); 25 params in models/ use 0 for "auto/none" (car `batteryKWh`,
   furniturePiece `width`, metalBar `flameRadius`, villageHouse `pitch`, island `pondRadiusZ`,
   seaLife `podSize` …): each reader should be checked for `> 0 ?` rather than `??`. A shared
   `param(p, name, auto)` would make it one rule.~~ Done (DZ): the city interior through models/cityBuilding.js
   `floorBand`; the other readers checked (`> 0` or `||`), and a test builds every model with its defaults filled in
   and left out (the same, no NaN).
7. ~~**Module-level id counters** not reset per scene and not in the snapshot: ship/crew.js:394
   `MAN_ID`, :1038 `TASK_ID`, sim/ordnance.js:96 `NEXT`, ai/helicopter.js:378 `NEXT` (`heli${n}`),
   physics/body.js:26 `BODY_ID`, physics/shapes.js:24: after a saved game is loaded into a fresh page,
   new ids start again at 1 and can equal loaded ones. Other module state kept across scenes:
   sim/climbGym.js:561 `CUR`, sim/groundEdit.js:17 `GROUND`/`LOOSE`, sim/clouds.js:203 `MAP`,
   ship/battle.js:131 `LAY`, ship/crew.js:114 `NAV`, audio/radio.js:9 `ctx` (58 files have
   module-level `let`).~~ Done (DZ): sim/ids.js, the counters saved with a game and moved past the loaded ones;
   groundEdit's, quake's and voyages' material caches rebuilt when a material is added, climbGym's `CUR` let go;
   `MAP`, `LAY`, `NAV` are tables of constants (kept).
8. ~~**Shader patches overwrite each other**~~ (fixed, EA: §10): 65 `onBeforeCompile =` assignments, 7 chain the previous
   one (10): a material patched twice silently loses the first patch.
9. ~~**Two functions named `stepBodies`** (sim/bodies.js, sim/bodyRagdoll.js:290) and two `groundTop`
   (sim/groundContact.js:231, sim/groundEdit.js:40) with different meanings: an import from the wrong
   file type-checks and runs.~~ Done (DZ): sim/bodyRagdoll.js `stepThrownBodies`, sim/groundEdit.js `isGroundTop`.
10. ~~**Intervals never cleared**~~ (fixed, EA: the editor's `life`, main.js `pageTimers`): editor/editor.js:326 (`showScene` every 700 ms), editor/cinemaPanel.js:135,
    editor/patrolPanel.js:171, main.js:892 (7 `setInterval`, 3 `clearInterval`): app-lifetime today,
    leaks if a panel is ever rebuilt.
11. ~~**Wall-clock budgets in the step**: sim/simulation.js:295 `advance(simSeconds, budgetMs = 25)`
    stops when out of time, so on a slow machine the world runs slower than real time (by design; the
    sim stays deterministic per step), and sim/patches.js:86 advances detail patches by `budgetMs`
    (their result depends on the machine).~~ Done (EH): `Simulation.tick` (fixed steps, the remainder
    carried, a cap by count; a capped frame defers the patches and the prebuild), `advance`'s cap a count,
    the patches by voxel-steps and whole steps ([sim-core.md](sim-core.md#steps-independent-of-the-machine-simulationtick-the-detail-patches-work)).
