# Plan 3, phases EA–EN (history)

*History: this is part of [Plan 3](../PLAN3.md), split by phase group; the index of all phases is in [the history](README.md).*
*Before: [Plan 3, phases DO–DZ](plan3-do-dz.md). After: [Plan 3, phases EO–EZ](plan3-eo-ez.md).*

## Phase EA — Renderer core: one lifecycle, one light rig, chained shader patches, one quality table

(Branch `renderCore`; [docs/engine/engine-audit.md](../../engine/engine-audit.md) §1, §3, §10, §15, §16 and the
stability hazards 3, 4, 8, 10.)

- **One lifecycle for the renderers** (render/rendererSet.js, render/view.js `registerRenderers`): the view's
  ~100 renderers registered once in a `RendererSet` (`add(name, r, { setWorld })`, `setWorld(w)`, `dispose()`),
  in the order the 62 hand-written `setWorld` calls had; the ones re-pointed through their update found by
  `renderersOf` and `clear()`ed on a scene change (the kraken's, the apes', the sea's life, the plain figures'
  pool). What the last world drew and the new one does not is freed in one place, whoever built it
  (`gpuOf`/`sweepGpu`: geometries, textures, meshes' buffers; materials kept, their programs shared). `Owned`
  (`own`, `listen`, `every`, `free`) for what a renderer holds off the graph. The lamps share their parts (a
  new box and material per lamp every scene before), catapults, trains and torches free theirs.
  `Simulation.dispose()`; main.js `load()` disposes the old simulation and every place's kept (a scene without
  places kept the last one's `zoneSims` for the session). Two references kept the last world alive: the ground
  marks' ramp cache and the editor's patrol and cinema panels (now weak).
- **One light rig** (render/lightRig.js): per tier a fixed number of point and spot lights (`preset.lights`:
  12/8 on high and ultra, 10/6 medium, 8/4 low, 6/3 lowest; 2–3 with shadows), made at the start, dark when
  unused: the scene's light count never changes, so no lit shader is compiled again for a light. Every dynamic
  light of render/, walk/ and intro/ is a stand-in (`RigPointLight`/`RigSpotLight`: three's fields, a
  standing request while drawn) or a one-off (`requestLight({ pos, color, intensity, range, kind, ttl, fade,
  key })`), given a real light by priority, then by nearness against its reach; the shadow casters get the
  shadowed slots.
- **Shader patches chained** (render/shaderPatch.js `patchShader(material, name, fn)`): all 63
  `onBeforeCompile =` through it; a material's patches all run, in order, and its program key is its own and
  its patches'.
- **One quality table**: the ten tier tables of the modules are sections of render/quality.js's presets
  (`TIER_SECTIONS`, `presetOf(level).apes` …, `tiersOf(key)`).
- **The editor's timers** (editor.life, main.js pageTimers) stopped with the editor and the page.
- **Glass drawn once**: no burst of slivers from a glass event where the simulation threw its own shards (a
  glass table shattered was drawn twice).

**Measured** (headless GPU Chrome on the laptop, medium; captures in %TEMP%/claude/renderCore-work: cap-before.log,
cap-after3.log, cap-perfBefore.log, cap-perfAfter.log). rainyYard, then ten scenes (furnishedHouse, armourRange,
windowEntryNight, forestFloor, glassGallery, seaSpray, spellHall, k9, orchard, dunes) in the same page, then
rainyYard again; `renderer.info` and the JS heap after a GC:

| | geometries | textures | programs | JS heap | lights in the scene |
|---|---|---|---|---|---|
| rainyYard, first | 245 | 44–48 | 91 | 201–203 MB | 21 before, 18 after |
| back after ten scenes, before EA | 1115 | 81 | 218 | 1191 MB | 21 (21–26 on the way) |
| back after ten scenes, after EA | 452 | 82 | 185 | 896 MB | 18 (18, 21 in armourRange: the rig/ tank's own) |

Not yet back to the first: the rest is caches that fill once (figure and creature templates, the textures
the scenes loaded, the programs of the materials met, which are kept on purpose) and things kept off the
scene graph that the sweep cannot see; a second tour to tell a cache from a leak is left. Shader programs
compiled after a scene's first ready frame: furnishedHouse 97 → 98 before, 93 → 93 after (its lamps); the
light count is 18 in every scene (it was 21 to 26). Per frame (the view's render(), CPU, median of 6 s):
rainyYard 37.8 → 34.2 ms, furnishedHouse 33.8 → 32.4 ms, windowEntryNight 64.8 → 77.6 ms (three frames in
6 s both times, the GPU the limit there: not conclusive).

## Phase EB — One engine: one particle system, one fire, one volume pass

(Branch `fireFx`; [docs/engine/engine-audit.md](../../engine/engine-audit.md) §5 and §7, the DT and DY leftovers. The APIs:
[docs/engine/performance-and-rendering.md "One engine: one particle system, one fire, one media pass"](../../engine/performance-and-rendering.md#one-engine-one-particle-system-one-fire-one-media-pass-plan3-eb).)

- **One particle system** (render/particles.js): the view's one system in its overlay, world coordinates, emitted
  into by every effect (`emit(kind, { pos, vel, count, size, grow, life, color, heat, … })`, the hot path `spawn`);
  the kinds as data (flame, fireball, ember, spark, muzzle; smoke, steam, dust, splash, spray, debris, rain splash,
  snow, blood); each particle written once when born and moved by the GPU (drag towards the air it was born in and
  the scene's wind, its rise or fall, a closed form); two pools of instanced quads under one material (`glow`: the
  emissive kinds, a ring, added and saturating at FLAME_SAT; `lit`: sorted back to front on medium and up); soft
  against the scene's depth where the frame has it; lit by the DY rule (emissive: the blackbody's colour by its
  temperature × the flames' gain; the rest as a matt thing in the sun, the sky and the fire's light, forward
  scattering, the scene's fog); budgets by tier (`TIER_SECTIONS.particles`). Streams (`stream(name, kind)`): the
  particles an owner moves itself (a car's exhaust curling in the air it samples), drawn by the same shader.
- **Moved onto it**: the air grid's flames and sparks (render/flames.js: its own Points), `Puffs` (render/flights.js:
  the jets', helis', frigate's and the tank's fire, smoke and spray, 400–600 sprites each with a material of its own:
  ~2 100 objects, a draw call each puff), the tank's muzzle and impact dust (its 'dust', lit and carried by the wind)
  and a rod's sparks (streaks), a bullet's dust (render/impactFx.js), the laser cutter's and the flares' sparks; as
  streams the cars' exhaust (render/carWinter.js), the wind hose's dust and the jets' mist (render/stirrers.js), the
  meteors' fire (render/natureFx.js). Points/sprites systems: 34 → ~24 (the rest listed in the audit).
- **One fire look** (render/flameLook.js): the constants of DY in one place; the hand-made flames (torches, candles,
  the church's candles, the great hall's jester, the fire bolt's core) by the flames' gain (`adaptFlame`,
  `setFlameGain`): no longer white-hot in the sun. The fire bolt's fire is the system's flames shed along its path,
  embers and a thin smoke, its light the rig's. The ward's ring (render/spellAreas.js) by the same gain: not a white
  line over the bloom by day.
- **One volume pass** (render/media.js `MediaPass`, in the post chain where the fog banks' pass was): one march a pixel
  through the fog banks, the ground's dust (its slices gone), the sand's haze (its layers gone) and the air grid's
  smoke when it is drawn as a volume (its second render of the scene gone), their spans merged in order and the
  tier's steps (`mediaSteps` 48/32/24/16/10) shared by their lengths; lit by the sun through its shadow map and their
  own shadow, the sky, up to 4 of the rig's spot lights in their cones (a beam in the dust and the fog), the fire.
  The clouds stay their own (kilometres up, their own low-resolution temporal pass: the sky behind the media).
- **The motocross dust** (sim/groundDust.js `raiseDust` `trail`, sim/groundContact.js): a wheel's dust laid along
  the way it came that frame and the way its spin throws it, not in one blob: a plume trailing behind a slow or
  spinning bike, not a puff.

**Measured** (headless GPU Chrome on the laptop; `%TEMP%/claude/fireFx-work`: before = the tree at c52fcd49, `cap-b*.log`, after `cap-a*.log`; frame and the view's render() CPU, medians over 5 s):

| scene, tier | frame before → after (ms) | render() CPU before → after (ms) |
|---|---|---|
| grassFire, high | 133 → 84 | 47.2 → 39.9 |
| grassFire, medium | 100 → 83 | 38.2 → 32.2 |
| grassFire, low | 100 → 50 | 34.4 → 20.9 |
| foggyForest, medium | 133 → 117 | 68.3 → 58.6 |
| skyValley (a fog bank: the media pass), medium | 50.2 → 50.0 | 44.0 → 42.2 |
| winterPass (the exhaust), medium | 117 → 83 | 59.8 → 49.9 |
| spellHall, medium | 83.7 → 83.3 | 57.7 → 59.9 (noise: another moment of the film) |

The frames there are 50–130 ms whatever is drawn (the headless GPU on the laptop), so only a large change shows; none got slower. CPU in node (the particles against the old flames, the same fire): 0.11 / 0.09 / 0.06 / 0.05 / 0.02 ms a frame against 0.53 / 0.40 / 0.30 / 0.24 / 0.10 (ultra … lowest); the lit pool's sort ~1 ms on ultra at 5 600, 0.4 ms on medium. A tank's HE strike was 34 sprites (34 draw calls), now 2 draws.

**Tests:** test/fireFx.test.js (new: the kinds, the pools, the sort, the thinning and split, the blackbody, the flames into the one system, streams, the dust's trail, the media pass and the post chain, the flames' gain). Green, one file at a time: fireFx, flameLight, renderCore, qualityTiers, scenes, frigateFx, shipLooks, armourRange, aaaPolish, waterLook, groundDust, render, carShape, carWinter, ballistics, motorcycle, groundContact, sandHaze, church, bodyCombat, inspectThings, tea, bodyWeatherFig, furnitureFire, bookfire, boatFire, perfTiers, drawCalls, frameCost, pbrLook, spellHall, sceneFiles.

**Seen in the browser** (shots `%TEMP%/claude/fireFx-work/shots`, `b*-` before, `a*-` after): grassFire's front (b2/a2-grassFire), foggyForest's forest fire (b2/a2: as orange, less white-yellow), the armour range (b1/a4-armourRange: the far fire, no change; a1-armourRange-1 a flash while the scene was still compiling), skyValley's fog bank drawn by the media pass (a3-skyValley), winterPass's exhaust (b5/a6-winterPass: a lit plume; it came out cyan at dawn under the sky's colour, mended: the sky's light at half its colour), motocross and spellHall without errors (a3).

**Left:** ~24 point systems their owners move are still their own (the audit's list: rain, snowDrift, spray, waveSpray's `SprayCloud`, cetaceans' `SplashPool`, submarine's `Particles`, smoke.js's billboards of the air grid …); the ship's fire at sea a model of its own; jetMesh's afterburner and the phoenix are meshes; the media pass's dust and spot lights not yet seen in the browser (no dust was up in the captures: motocross's bikes idled), nor the furnished house, the feast's fireplace and the fire bolt in flight (the film had passed it); the soft fade only where the frame has a depth texture (high and ultra: their ambient occlusion pass), the hardware's test on medium and below; a flame particle's motion is the closed form from its birth (no longer turned by the air it passes through after it).

## Phase EC — One ground and water lookup

(Branch `lookups`; [docs/engine/engine-audit.md](../../engine/engine-audit.md) §6, the DU and DV stragglers. The API:
[docs/engine/sim-core.md "The ground and the water at a point"](../../engine/sim-core.md#the-ground-and-the-water-at-a-point-srcsimgroundjs-srcsimwaterbodyjs).)

- **One ground lookup** (sim/ground.js `groundAt(w, x, z, opts)` → `{ y, kind, material, mat, i, owner, rubble,
  water, normal, slope }` or null): one table of rules for what is ground. Natural ground, rubble, a structure's
  floor or roof, a deck, ice that bears the load, a walk body's floor are; a liquid is not (its depth over the
  ground reported, its top the ground with `liquid`), nor the sea (the same), nor a car's or a boat's own voxels
  and what lies on them, a tree's voxels, the plants a man pushes through and tall grass, unless the caller asks
  (`through`). `from`, `depth`, `owners`, `skip`, `solidOnly`, `natural`, `load`, `bodies`, `sea`, `normal`.
  Nothing there is null: each caller says what that means. From the column's top (`colTop`) when the world's
  lists are fresh; ~0.07 µs a call, no cache needed. `waterAt` is the one water body (sim/waterBody.js
  `waterBody`, now with the bed's voxel, `puddles: false`, `openDepth`, and from under the water's top up to it).
- **The callers moved** (ground: 24 lookups of the voxel world's ground → 1, 8 left as their own
  geometry; water: 12 → 1, 4 left): the dragon, the helicopter, the shake, the tornado, the birds, the
  quake, the whirlpool's loose things, the signal flares (no longer the soldiers' floor: a flare lies where it
  falls, on the water too), the ground cover, the editor's outlines and route film, the intro, the spell hall and
  its ward rings, the soldiers' and your floor (the walk bodies' floor for the soldiers too); the sea life's
  water column, the dolphins' sea, the shake's and the stirrers' water, the physics world's buoyancy level
  (physics/forces.js `waterLevelOfWorld` gone), the soldiers' water; the undergrowth's `plantAt` is the
  lookup's. Each keeps its intent by its options (the dragon its feet in the turf, a man on tall grass and on a
  car's roof, a bird on a crown, the flyers over whatever is there).
- **Every vehicle on it** (DV's leftover): the car, the core car, the SUV, the tank and the bikes read their
  wheels' and tracks' ground through `wheelGround(env, x, z, from)` over the one `env.ground` (groundContact
  `groundTop` on `groundAt`; sim/cars.js `voxelGround` on `groundTop`). One rule for nothing under a wheel
  (null: off the edge, a hole deeper than 8 m), where the core car and the bikes stood at y = 0 and the SUV at
  −1e9: each kind keeps where it samples (the SUV's cast, the tank's track ends and climb, the bike's two wheels).
- **Agreement checked** on armourRange, forestFloor, rainyYard and orchard (at its first step, and the armour range again through 130 steps round its moving vehicles): the wheels' ground and the soldiers' floor through the lookup are the old ones at
  every point (5 456 to 226 200 points each).

**Measured** (node, the laptop; `%TEMP%/claude/lookups-work/bench.mjs`, a 60 m meadow with a wall, 0.25 m voxels):
| lookup (µs a call) | before | after |
|---|---|---|
| the cars' voxelGround (a wheel) | 0.09 | 0.10–0.11 |
| the soldiers' floorAt | 0.09–0.10 | 0.08 |
| the dragon's groundAt | 0.12–0.14 | 0.07 |
| the sea life's waterColumn (the reef) | 0.09–0.12 | 0.20 |

The reef's sea life a step (test/seaLife.test.js's cost, 3 runs twice): 0.22–0.79 ms before, 0.41–0.92 ms after: within the noise of the machine under load (the profile has the boids and the air's passes on top, the water lookup not among them).

**Tests:** test/lookups.test.js (new: a fixture of the sea, a pond, a deck, a vehicle, rubble, a tree and ice; the
rules; normal and slope, no NaN; ice that bears; the water body and the ground agree; the cost; the dragon, a bird,
a man, the flyers, the shake, the stirrers, the sea life and the dolphins agree with it). Green, one file at a time:
lookups, dragon, animals, animalsHerds, waterShy, shake, quake, seaLife, dolphins, oneWater, waterWake, wading, dive, seaState, shores, shoreWet, physics, rigid, groundContact, groundDust, oneVehicles, cars, suv, tankCrew, armourRange, motorcycle, riders, boats, boatCrew, bodiesSound, playerView, climbGym, simCore, groundCover, undergrowth, signalFlares, spellHall, introMovie, helicopter, terrain, scenes, sceneFiles (seaLife's cost test, under 1 ms a step, fails now and then under load, before as after; test/ice.test.js fails 2 of 5 on the base too: the pond's first hour of ice and the guards on 12 cm). No recorded reference (test/fixtures) changed.

**Left:** the lookups of their own geometry (sim/runoff.js, sim/bodyRagdoll.js's collider, sim/climbGym.js,
camp/stage.js, ship/frigateWorld.js `floorAt`, ai/rope.js `groundBelow`); your `waterAt` (the drawn waves'
height, a submarine's dry hull), breach's cell test, a ship section's tilted sea (sim/water.js `seaLevelAt`,
outside the water body), render/voxels.js `waterTops` (the mesher's pass); a man and an animal still stand on
tall grass's top where a wheel flattens it, the dragon in the turf (their old intents, by option); the wheels
still climb a tree's thin wood (a willow's fronds) that a man pushes through; the sea's level read as
`w.sea.level` in a few places (sim/wounds.js, sim/rainPuddles.js, sim/buoyancy.js) rather than `seaLevelOf`; `groundTop` itself (a car's belly,
the marks, a boat's keel) still counts what lies on a car as ground where its wheels do not (kept: without it
the armour range's tank took another way through the house); test/seaLife.test.js's school is sensitive to the
order the modules are set up in (sim/seaLife.js imports the water body through sim/cetaceans.js to keep it):
state shared at import, worth finding.

## Phase ED — One way of drawing people

(Branch `peopleDrawn`; [docs/engine/engine-audit.md](../../engine/engine-audit.md) §9, DY's leftovers (the magicians' cone of a
robe past 6 m on medium, the film's start hold running out with the detailed sculpt pending), docs/TODO.md's figure look
items. The API: [docs/engine/performance-and-rendering.md "One way of drawing people"](../../engine/performance-and-rendering.md#one-way-of-drawing-people-plan3-ed);
the people: [people-and-ai.md "Drawn"](../../engine/people-and-ai.md#drawn-one-way-of-drawing-people-renderpeoplejs-plan3-ed).)

- **One figure system** (render/people.js): every renderer that draws a person asks it his level (`people.ask`: 0 the full
  sculpt within `figDetail` among the `figFull` nearest of everyone's people, 1 the full figure on its low meshes within
  `figFar`, 2 the instanced crowd figure past it or past the tier's cap of full figures, `figFull` × 6, the nearest
  winning across all owners), how often he is posed (`people.every`, `due`: the tier's `animRates` by `figDetail`, `figFar`,
  2 × `figFar`, staggered) and what he wears (`dressOf`: his own; his archetype's outfit and sculpt; else the scene's
  casting, `castOf`: soldiers only where the scene is military, seamen in a period scene, anyone else a civilian dressed
  for the day; `dressFigure` on the operator figure, `farDressOf` for the crowd's).
- **The owners moved** (before → after): render/enemies.js (its own far reach and the characters' budget → `splitFar` asks
  people.js, `FIGURE_FAR` is `PEOPLE_FAR`, the full sculpt where both its screen-size rule and the shared level say so, the
  cast civilians dressed); render/cars.js (a default soldier in his kit for every occupant, posed every frame → dressed,
  levelled and posed by distance, moved with the seat between); render/boatCrew.js (the same); render/frigateCrew.js (its own
  18 full figures outside every budget → under the shared cap, its figures' sculpt by the shared level); render/cityLife.js
  and render/submarine.js (their crowds counted with everyone's: `people.stats()`).
- **A robe a robe at every distance** (operator/clothFigure.js): past the detail distance the garments by patterns were
  hidden and the outfit's low-poly pieces shown (the magician's cone); now his loose garments (operator/clothFigure.js `LOOSE`) stay on, baked over the painted low meshes (the close-fitting ones would cost a draw each for nothing: the gym's people). The crowd
  figure's look for the archetypes (render/crowdFigures.js `figureLook`): a robe to the ground with its hood, a knight's
  plate and helm, a samurai's armour, a kung-fu fighter's black.
- **Loading**: the bare body under the patterns sculpted ahead with the figures when the scene's people wear them
  (`prefetchAnat`), the garments' program compiled with the figures' (`warmUp`), the scene not ready till it is in; the
  film's start held past its 40 s while the figures it frames still come (intro/filmHold.js `busyMax` 150 s, main.js
  `figuresBusy`), not when their sculpt has stalled.
- **The look items**: the wrong outfits (a car's or a boat's people drawn as soldiers: now as they are or as the scene
  casts them); a striped shirt (the handspike man's striped cylinder) box-filtered over the pixel (operator/garment.js).

**Measured** (headless GPU Chrome on the laptop, `%TEMP%/claude/peopleDrawn-work`: before = the tree at 79e911e0, `cap-b*.log`, after
`cap-a*.log`; the scene's own camera, 5 s of frames: the frame's median, the view's render() CPU median, the draw calls a frame, all
passes, their mean: medium draws the sun's shadow every other frame, so a frame has two counts):

| scene, tier | draw calls before → after | frame (ms) before → after | render() CPU (ms) before → after |
|---|---|---|---|
| spellHall (editor view, 6 people), medium | 390 → 257 (median) | 66.6 → 83.3 | 44.8 → 30.6 |
| climbGym (23 people), medium | 628 → 669 | 82.8 → 83.3 | 36.7 → 30.9 |
| arena (10 knights, samurai, fighters), medium | 678 → 679 | 83.3 → 83.3 | 39.4 → 34.0 |
| squadClash (12 soldiers), medium | 573 → 583 | 66.8 → 83.2 | 22.5 → 31.4 |
| climbGym (31 people), high | 849 → 872 | 116 → 133 | 27.6 → 37.4 |
| climbGym (23 people), low | 498 → 498 | 49.9 → 50.1 | 17.9 → 15.8 |

The frames on this machine come in steps of a vsync (16.7 ms) and move a step either way between runs of the same tree (spellHall's
before was 50 → 66.6 between two runs), so only the calls and the CPU say much: the same within a few per cent but at high in the gym,
+23 draws (the coats of its members on a cold day kept on past the detail distance, with their shadows then:
those since taken off) and +10 ms of render() CPU in one run. The first version kept every garment far off: the gym drew 507 → 876 calls,
mended by keeping only the loose ones (`LOOSE`). The far views (the camera 12 m behind a person) are not compared: each run's person
stood elsewhere. The magicians past 6 m on medium: the outfit's cone (b3-spellHall-medium-far.png) → their robes
(a4-spellHall-medium-far.png); the bare body in when the scene says ready (`people.anat` true; before, `anat@0.006` still pending).

**Tests:** test/peopleDrawn.test.js (new: the levels and their hysteresis, one cap across the owners, the posing rates by tier, what they wear by the casting, a figure dressed once, the crowd's robe and plate, the film's hold while the figures come, every owner asking people.js); test/clothFigure.test.js (far off: the painted clothes, a robe kept over them). Green, one file at a time: peopleDrawn, clothFigure, drawCalls, perfTiers, qualityTiers, crowdDraw, enemyfigure, frigateCrew, frigateCrewFeet, boatCrew, occupants, climbGym, riders, loadout, soldierKit, sculptedArchetypes, archetypes, playerView, bodyWeatherFig, frameCost, renderCore, introMovie, spellHall, scenes, sceneFiles, introShots; cityLife (its fire-call test) and kitFollow (the pack on a slide) fail as on the tree before.

**Left:** the pools per owner (only the cap, the levels, the rates and the dress shared); render/pilotFigure.js hand-built (its seat, ejection and canopy poses wanted as clips on the operator rig, a flight-suit outfit); your own body (walk/walk.js), the crag's climber (walk/rockClimb.js) and the editors' figures (camp/stage.js, rig/stage.js) their own single figures; the gym's chalk bags and harnesses placed from the sim's pose, not on the figure's bones; the frigate's crew not seen in the browser this time (the `frigate` key opens the Fantasy world's village); near, the magician's sculpt shows a bare chest over his robe's skirt (its dress drapes from the waist, the cloak and hood not drawn); the look items that want work of their own: the faces (doll-like: skin shading, the eyes' wetness and the lids, micro-detail), hair cards poking through helmets and hats (a cut of the groom under the headgear, strand shading), the cloth's slits and the obese chest through the shirt (the drape against the build's layers, sewn seams), first person (the gloves as balls, the hip rifle half off the corner, the pistol barely seen: the viewmodel's own hands and a per-weapon framing).

## Phase EF — One blast, one ray, one projectile

(Branch `blastRays`; [docs/engine/engine-audit.md](../../engine/engine-audit.md) §12, §13, the DV straggler (`carBlast` twice),
docs/TODO.md's blast and ray items. The APIs: [docs/engine/physics-and-sound.md "One blast, one ray, one flight"](../../engine/physics-and-sound.md#one-blast-one-ray-one-flight-plan3-ef).)

- **One blast law** (sim/blastLaw.js `blastAt(W, r)`): Kingery–Bulmash's surface burst in Swisdak's fits, Hopkinson–Cranz
  scaled: the side-on overpressure and impulse, the dynamic pressure, the wind, the face-on reflection, a body's load
  (side-on plus drag), a free-air burst at half worth; `blastReach`. Before → after: sim/shake.js `overpressure`
  (Sadovsky, 1.8 MPa at Z 1) → the law (1.35 MPa); sim/vessels.js `blastOverpressure` (its own fit) → the law;
  sim/fragments.js `blastImpulse` (300 W^⅓ (1.8 / Z)^1.3) and sim/bodyHarm.js's inline copy → the law's body load (within
  10 % of the old curve from Z 1 to 10; inside Z 1 the old one ran away, the new one is held rising as Z^−1.3).
- **Walls**: `blastReflect` (the image charges of the walls and ceiling round a charge, up to ×4), `blastShadow` (the walls
  between, through the one ray walker: a quarter behind a thin wall, less behind a thick one; it was a flat quarter for
  the push, nothing for a limb torn off), `blastLoad`.
- **One entry** (sim/blast.js `blast(sim, p, E, o)`): every effect once, on the grid or off it. Before → after: `explode`
  (sim/explosions.js: its own tail of consumers) → `blast` (the voxels as `blastVoxels`); `battleBlast` (sim/ordnance.js:
  explode or its own gridless copy, then the boats' men and the cars) → `blast` (the gridless part `battleConsumers`, the
  boats' men `boatSeatsBlast`); the gas cylinder's and the tank's bursts (sim/vessels.js: only the rigid bodies and the
  vehicles' push) → `blast` with `voxels: false` (the men, the ears, the dust, the boats, the cars, the waves now too);
  the tank's HE (sim/tankGun.js) → `blast`; C4 (sim/acts.js: went off as a grenade, with its fragments) → `blast`,
  named and uncased; grenades, rockets, missiles, fuel tanks, boilers, the meteor, spells, the volcano, lightning
  through `explode` → `blast`. A grenade now also damages the cars' parts and the boats' men round it.
- **One `carBlast`** (sim/ordnance.js): physics/carCore.js's (the push's dents) is `blastDents`.
- **One ray walker** (sim/raycast.js `walkCells`, `rayVoxels`): before → after: ai/sight.js `traceVoxels`, sim/wounds.js
  `raySolid` (each its own DDA), `layerAlong` (fifth-voxel samples), audio/acoustics.js `castRay` (its own DDA) and
  `occlusion` (half-voxel samples), physics/voxelCollider.js `rayGrid` (its own DDA) → all on `walkCells`, the samplers
  now exact lengths; `rayVoxels` reports the face, the layers, the thickness, where it comes out, stopped by solids,
  glass, water or a predicate.
- **One flight** (sim/projectiles.js `stepProjectile`): before → after: sim/ordnance.js (its own), sim/explosions.js's
  projectiles (its own), sim/fragments.js (its own midpoint), ship/guns.js `stepBall` (its own), sim/tankGun.js (its own,
  twice), sim/bulletFlight.js (a three-step C_d), sim/launchers.js (its own) → one step: a motor, the drag by shape
  (G1/G7 by a BC, a sphere, an arrow, a length, or a decay), the wind, gravity or a zone's pull.

**Measured** (node, `%TEMP%/claude/blastRays-work/bench.mjs`: a 24 × 6 × 16 m scene at h 0.25, a wall and three men;
the tree before (8b660f83) and after run interleaved, three runs each, the median; the machine shared with another agent's
tests, so ±20 %): a grenade's blast 3.97 → 4.12 ms (the shadow rays, the reflection's five, the cars' and boats' share);
a rifle shot (`shoot`, 2000) 109 → 93 µs; `raySolid` (20 000) 2.15 → 1.93 µs; `traceVoxels` 1.86 → 2.55 µs (a callback a
voxel where it had its own loop). Flights: the frigate's round shot and the rocket pod's range the same to the mm; the
tank's rounds 5 mm off at 1.5 km (the drag's exact step for its exponential one).

**References changed:** the marksman's round (G1 BC 0.45, 830 m/s) at 500 m: 516 → 531 m/s, drop 2.52 → 2.43 m, 5 m/s
of crosswind 0.85 → 0.76 m; at 300 m drift 0.29 → 0.25 m (the G1 table for the old three-step C_d; a ballistics
calculator gives ~520 m/s, ~2.5 m, ~0.75 m). The blast's overpressure at Z 1: 1785 kPa (shake) / 1185 kPa (vessels) →
1354 kPa; the push on a man 0.8 m from a grenade 225 → 247 Pa·s; a limb torn off within 0.54 → 0.58 m.

**Tests:** test/blastRays.test.js (new: the blast law against the table, a wall's shadow and reflection, one carBlast,
the ray walker's reports, a round's drop and drift against a G1 table, the drag laws, a ricochet by its angle). Green,
one file at a time: blastRays, destruction, gasCylinder, combat, bodyCombat, shake, nature, impact, rigid, physicsExtras,
acts, heliBattle, heliHits, oneVehicles, frigate, frigateGunnery, frigateGuns, frigateBattle, frigateUnderWay, retreat,
decompression, windows, dragon, fixes, furniture, hallway, rooms, space, crewsShips, flight, jetflight, armourRange,
groundDust, senses, volcano, military, attachments, catapult, glassHail, hail, throws, bodyRagdoll, anatomy, wounds,
ballistics, tankCrew, simCore, lookups, scenes, sceneFiles, acoustics, physics, glassSight, carSight, soundphysics,
nightSight. acts (the arrow loosed) and destruction (the fragments' wounds) each failed once under load and passed alone;
vehicleWorld (the debris dents a car), temple (a grenade through the front wall) and ice (the pond's growth, the guards'
crossing) fail as on the tree before.

**Left:** the torpedo (sub/torpedo.js: its own column and boats) and rig/stage.js's preview explosion off `blast`; the voxels
still broken by explode's speed rule, not by the law's load against their strength; the eardrums by decibels, not by the
overpressure; the per-kind ray hits (sim/ordnance.js `firstHit`) and a round's water entry (sim/wounds.js `waterEntry`) off
the walker; the ordnance's rounds with a plain decay (no BC), the wind given only to the rifle's curve; a body flung
(audit §20: sim/thrown.js, bodyRagdoll, deckRagdoll) not done.

## Phase EE — One navigation: one grid, profiles, one steering

(Branch `pathfinding`; [docs/engine/engine-audit.md](../../engine/engine-audit.md) §8, DX's leftover "steering is still per kind",
docs/TODO.md's navigation items. The API: [docs/engine/sim-core.md "Navigation"](../../engine/sim-core.md#navigation-one-search-one-grid-profiles-one-steering-srcsimnavjs-srcsimnavsearchjs).)

- **One search** (sim/navSearch.js `search`, no imports): one binary heap (ties in the order pushed), one A\* (Dijkstra
  with no heuristic), integer nodes in pooled typed arrays or any keys in a Map, partial ends (`closest`), `stop` for a
  Dijkstra that ends on its own rule; `stringPull`.
- **One grid with profiles** (sim/nav.js): the world's walk layers by tiles of 16 × 16 columns (0.5 m, or a voxel on a
  coarser world), built when first asked through `groundAt` (up to 4 floors a column, the headroom over each, the
  water, road, rubble, a deck, a tree, ice, a walk body, a door read as it is when searched; air in a hill's shell no
  floor); the drive layer (ai/carDriver.js's map moved in: `driveGrid`, `planPath` by the vehicle's wading depth, width
  and off-road cost; what broke off and lies there driven over). Profiles: a man, crawling, a dog, a small animal, a
  horse, a car, an SUV, a truck, a tank (half width, headroom, step, drop, slope, wading depth (`wadeDepth`), swims,
  opens doors, the links it climbs: ladders, ropes, windows; what it crushes). `pathTo(w, profile, from, to, opts)`:
  string-pulled, partial when it cannot get there, cached by profile, cells and the grid's version, `replan` kept while
  the world is the same; `addLink` for a ladder, a rope, a window.
- **Kept up to date** from the world's events (sim/events.js: a door opened or shut, a wall down whole, a blast, a breach,
  a tree fallen, debris landed, a window gone, `navChange`) and `w.navDirty` (a gate rammed): the tiles there dropped and
  built again when next asked, the drive layer redone there, the cache cleared. A wall's sagging pieces do not count
  till it is down (with them the armour range's tank found the house's wall open and left its lap through the sapling).
- **The searches moved** (before → after): the guards' `EnemyAI.path` (their own heap) → `walkLattice` (the same 0.4 m
  lattice through the start, its hooks the guards': heat, smoke, plants, water), and by it the film script's walks and
  the patrols; the squad's `route` (its own heap) → `search` on its grid (its parkour links, covers and tactics are the
  squad's); carDriver's `planPath` and `navGrid` (its own heap) → the drive layer; city/streets.js `Heap`, `pedRoute`,
  `fleeField`, `carRoute` → `search` (the class gone; the traffic's `planRoute` is `carRoute`); city/indoor.js's rooms
  (a linear scan) → `search`; the monkeys' Dijkstra (an O(n²) scan) → `search`; the climbing gym's `nodePath` (a linear
  scan) → `search`; the dogs and the animals (the guards' lattice with a man's limits) → `routeStep` by their own profile
  (a mouse under what a dog is not, a deer wading deeper). Not searches, left: ai/climbPlan.js (a beam over a climber's
  stances, sliced across frames, in a worker), ship/crew.js `aloftRoute` (the rigging's segments laid out).
- **One steering** (`steerAlong`: the next point, a corner cut where it sees past it, round the others by sim/bodies.js
  `avoidOthers` at the profile's radius): the dogs' and the animals' ways, a group's members in the editor's preview
  round each other; the guards and the squad keep `steerBodies` (the same `avoidOthers`), the crowd its own corners round
  the cars with the same `avoidOthers`.

**Measured** (node, the laptop under other agents' load; `%TEMP%/claude/pathfinding-work/bench.mjs` and `micro.mjs`: before =
8b660f83, 40 pairs of points within 30 m on the floor, a step done first):

| scene (size, voxel) | walk grid build, all tiles | its memory | a man's way (`pathTo`) | from the cache | an update (a blast, then a way) | drive layer build | a car's way | a guard's lattice way, before → after |
|---|---|---|---|---|---|---|---|---|
| squadClash (40 × 80 m, 0.2) | 21 ms | 0.83 MB | 1.5 ms (311 nodes) | 4 µs | 3.3 ms | 25 → 25 ms | 0.9 → 0.9 ms | 9.4 → 8.1 ms |
| squadRange (36 × 36 m, 0.2) | 16 ms | 0.42 MB | 2.8 ms | 5 µs | 8.7 ms | 15–19 → 24 ms | 0.8–1.6 → 1.1 ms | 6.3–10 → 11.6 ms |
| armourRange (300 × 120 m, 1) | 95 ms | 2.53 MB | 3.1 ms | 4 µs | 1.3 ms | 26 → 27 ms | 0.2 → 0.4 ms | 12.7 → 20.3 ms |
| portCity (240 × 140 m, 1) | 90 ms | 2.25 MB | 26 ms (4 200 nodes) | 11 µs | 1.9 ms | 17–50 → 58–79 ms | 1.0 → 0.8–1.3 ms | 12–37 → 16–28 ms |
| climbGym (49 × 38 m, 0.3) | 17 ms | 0.58 MB | 8.2 ms | 6 µs | 28 ms | 15 → 33 ms | 0.3 → 0.6 ms | 13–25 → 14–34 ms |

The machine's noise is as large as the differences (the same tree's drive layer 17–50 ms on portCity between runs);
in one process, old and new lattice side by side on the same pairs: climbGym 13.8 against 13.5 ms, portCity 24 against
21 ms (after warming). The grid is built a tile at a time as ways are asked (a scene pays for the tiles its agents
walk). A crowd of 50 on a 60 m block of streets (test/pathfinding.test.js): well inside its 3 s budget, the second
asking from the cache. The man's ways where the guards' lattice "reached" a roof's goal end partial now (the lattice
stops under it; its own check counts only x and z).

**Tests:** test/pathfinding.test.js (new: the search on a grid and on string keys, ties, partial; the profiles; each
profile's limits (a doorway, a crawl hole, a ledge up and down); a wall blown open opens a way by the world's event; a
tank through a pond a car goes round, a horse wading; a crowd of 50 within budget and the cache; a ladder link a man
takes and a dog does not; the steering). Green, one file at a time: pathfinding, pathGrid, squad, squadSides,
squadSkills, squadVehicle, routes, armourRange, carGate, cars, winterRoad, portCity, street, crowdPaths, crowdAvoid,
monkeySculpt, climbGym, climbAI, animals, animalsHerds, dogs, dogScent, groups, groupsStage, filmScript, cinemaPath,
patrolPick, patrolDraw, riverPatrols, bodiesSound, windowEntry, retreat, retreatRadio, takedown, dragon, simCore,
lookups, frigateCrew, wading, combat, overhang, scenes, sceneFiles; cityLife (its fire-call test) fails as on the
tree before. No recorded reference (test/fixtures) changed.

**Left:** the squad keeps its own grid round the team (its parkour links, covers and doorways: ai/tactics.js), beside
the guards' lattice: one cell test for both (a squad man at 0.13 m off a wall, a guard at 0.25 m) wants every squad
scene looked at; the long ways of a man on the walk layers while the guards plan near them on the lattice (a hierarchy:
the grid's way, the lattice's leg); the crowd's car corners, the birds' and the whales' steering (3D, in the air and the
water) their own; windows, ladders and ropes as links laid by the scenes that have them (`addLink`: none laid yet); a
tank's crushing as a cost on the drive layer (it drives over rubble; cars and trees are still no way on the map: the
tank's lap goes over them by its waypoints); a hierarchical search for the city-wide ways (portCity's 26 ms a way).

## Phase EH — The smaller merges: clock, wind, engine voices, flung bodies, workers, editor helpers, storage, deterministic steps

(Branch `smallMerges`; [docs/engine/engine-audit.md](../../engine/engine-audit.md) §17–§20, §22–§24 and hazard 11, docs/TODO.md's
items of them. The APIs: [sim-core.md](../../engine/sim-core.md) (the clock, the wind, the workers, the steps),
[physics-and-sound.md](../../engine/physics-and-sound.md#the-vehicles-heard-one-pool-one-engine-voice-audiovehiclevoicesjs-plan3-eh)
(the engine voices), [editor-and-tools.md](../../engine/editor-and-tools.md#the-panels-dom-helpers-srcuidomjs-plan3-eh) (the
panels' helpers, the storage).)

- **One clock, day and sun** (sim/clock.js `timeOf(sim | weather)` → hour, day, year, seconds of the year, whether known,
  running and its speed, the sun's direction, elevation and azimuth by the date and the latitude (sim/sky.js), `sunUp`,
  `daylight`, `twilight`; cached per moment; `yearSeconds`, `clockHours`, `hourOfDay`). Before → after: city/life.js and
  rail/trains.js `clockOf` (one copy twice), render/railKit.js `clockOf`, sim/feast.js `hourOf`, city/life.js `hourOf`,
  ai/patrol.js `clockHours`, power.js `sunNow` probing six places, and four fixed days (the animals' 7–19 h, magicAI's
  7–18.5 h, sim/bodyWeather.js's 6–18 h sine, the voyages' `timeOfDay`) → `timeOf`. A snake basks while the sun is up
  (the midnight sun of a polar summer, a short winter day); the sun on a man by its height.
- **One wind at a point** (sim/wind.js `windAt(sim, x, y, z, out, { above, sea, gusts, air })`: the air's grid where it runs
  (sim/airAt.js), else the weather's by height over land (power law ≤ ×1.3) or the sea (log profile), with the weather's
  gusts by time and place; `weatherWind`, `windHeading`, `windProfile`, `gustAt`). Before → after: editor/windMap.js
  `windAt` (the general one, in the editor), sim/waveSpray.js `seaWind`, sim/bulletFlight.js `windVec`,
  sim/airPressure.js `windProfile`, the weather part of carWind and foliage, ~25 vector reads (animals, dogs, flares,
  senses, blood in water, a man's weather, sand, snow drift, clouds, tornado, traffic, voyages, the frigate's anchorage and
  lee, turbines, the view's particles, rain, hail, fur) → wind.js. Blood in water drifted with x and z swapped.
- **One pool for the vehicles heard** (audio/vehicleVoices.js `VehicleVoices`, kinds `CAR_VOICE`, `BOAT_VOICE`,
  `HELI_VOICE`; one engine voice `engineVoice`/`setEngine` with `ENGINES` (the car's four, the outboard): the firing
  pulse, the exhaust's low-pass, the crank's rumble, the intake; one `firingHz`). Before → after: three pools of
  276/235/213 lines, caps 4/3/3 → one pool, one budget of 8 across the kinds (each kind's own max kept); the SoundScape's
  `vehicleVoices`, disposed with it, its sources on the context the scene's sound owner tracks.
- **One pool of workers** (src/ui/workers.js `workers`: `kind`, `run`/`send` by id, `open` for a protocol of its own,
  `warm`, `cancel`, sized `hardwareConcurrency` − 1, 1..8). Before → after: 8 factories (the climb planner up to 3,
  the mesher 2, the holds, the creatures' and the operator's sculpts, the booleans, the scans, the prebuild) → kinds of
  it; render/meshPool.js `MeshPool` over it; main.js cancels the scene's tasks when it changes, all of them when the
  page goes.
- **One set of panel helpers** (src/ui/dom.js `el`, `h`, `mk`, `slider`). Before → after: `el` ×8 in the editor, the
  props-style `el` in 4 of the Rig's panels, 12 DOM `mk` (the other ~20 `mk` the audit counted are local factories of
  meshes and arrays), 8 of 9 `slider` (as one-line adapters keeping their callers) → dom.js.
- **One way into the browser's storage** (src/ui/store.js `openDb`: versioned stores, a full quota told apart (false,
  told once), a private window or none in memory; `prefs`). Before → after: `openKvStore` (the saved games, the
  versions), the model library's `idbBackend`, the bakes' and the PBR cache's openers → `openDb`.
- **Steps independent of the machine** (hazard 11: sim/simulation.js `tick`: fixed steps of 1/60 s × the time scale,
  the remainder carried, at most 4 a frame (8 at a time scale whose steps are the world's dt), a backlog over 0.25 s let
  go; `advance`'s cap a count of steps; `stepWhole`; sim/patches.js by voxel-steps (`PATCH.work`) and whole steps). A
  frame that cannot do its steps defers the detail patches and the prebuild, not the world. The same scene 1.5 s on at
  60 frames a second and at uneven ones: before, its air differed (903 488 against 902 503 in a checksum); now the same
  to the bit.

**Skipped: a body flung** (§20, M): sim/thrown.js (the voxel body), sim/bodyRagdoll.js (the crash's physics ragdoll in its
car's cabin) and ship/deckRagdoll.js (in a ship's frame) are three models with their own worlds; one `fling` with the
ragdoll near and the cheap body far, one landing and tumble and water entry by `intoWater` wants the three worlds
joined and the throws, crash and boarding scenes looked at: a phase of its own.

**Left:** the Rig's and the editor's outliners through ui/navPane.js; rig/clothPanel.js's slider (the cloth's branch);
story/conversationEditor.js's `el` (a third rule); the other localStorage users onto `prefs`; the weather's drift and
the editor's stages (camp, intro, office) still stepped by the frame; scalar reads of `windSpeed` (a storm's threshold)
and the angles (the waves' direction, a ship's head to wind) as they are; sim/foliage.js `dayOf` (its own default day).
Found on the way, not ours: physics/voxelCollider.js:370 `h is not defined` (test/cityPolice.test.js's arrest fails on it).

**Tests:** test/smallMerges.test.js (new: the clock by latitude and date, the midnight sun and the polar night, sunUp
against the sunrise; the wind by height over land and sea, its gusts; the engine voices' budget across two kinds and
the engine's parameters; the worker pool's kinds, size, cancel and failure; the DOM helpers; the storage on a small
IndexedDB in memory (versions, quota, private mode); the fixed steps and a scene stepped at two frame rates). Green,
one file at a time: smallMerges, sky, nightSky, feast, bodyWeather, webs, magic, animals, railTrains, railway, voyages,
climbGym, patrolPick, campIsland, weatherLook, windDrift, attachments, hail, bloodWater, dogs, dogScent, signalFlares,
senses, sand, snowDrift, foliage, airPressure, clouds, cloudsSky, carDynamics, frigateWorld, hullSpray, heliSound,
boatKinds, seaSound, bodiesSound, gunSound, soundphysics, pageLife, cars, meshPool, climbRock, apeFace, objects,
sculptWatch, scenery, climbTech, animEditor, clipEditor, clipTransport, groups, groupsStage, objectsPanel, rigAgents,
rigOverlay, rigParts, sculptPanel, soundtrack, terrain, terrainMode, topBar, filmScript, sceneFiles, groomFigure,
clothFigure, routes, gameLayer, modelImport, objectsImport, story, saveGame, detail, candleHits, simCore, lookups, scenes. cityLife (its fire-call test) and
cityPolice (the arrest: the collider's `h`) fail as on the tree before. No recorded reference (test/fixtures) changed.

## Phase EG — One line simulation: ropes, cables, chains and cloth

(Branch `ropes`; [docs/engine/engine-audit.md](../../engine/engine-audit.md) §14, docs/TODO.md's known problem "Rappelling
ropes come straight out of the air", Next items 19 (cloth cut, torn and pushed aside) and 20 (chains, and every kind of
line). The API: [docs/engine/physics-and-sound.md "One line simulation"](../../engine/physics-and-sound.md#one-line-simulation-ropes-cables-chains-and-cloth-plan3-eg).)

- **One solver** (sim/lines.js): a net of points held by distance constraints, XPBD in small steps; a line's segments
  and a cloth's columns solved together as chains (a direct tridiagonal solve: a man's weight on a 10 mm rope, a steel
  cable, a 2 m curtain without the stretch a few passes leave); a rope only pulls. **Lines** (`makeLine`) by
  `LINE_KINDS`: manila, hemp, nylon, static and dynamic climbing ropes, Dyneema, the fast rope, steel wire rope and cable,
  steel and iron chain, cord, a washing line, steel wire: d, mass, breaking load, EA, bending (a chain's links: a limit at
  each joint), drag, what cuts it (`CUTS`: a blade parts fibre, nicks steel, leaves a chain; bolt cutters, a cable cutter,
  a grinder, a torch; a round takes strands or half a link), heat (a fibre rope burns through; steel weakens past 300 °C;
  a chain glows). Tension on every segment; past the strength left it parts at its weakest point, the ends whipping
  back with the stored energy (a steel cable dangerously, frayed). Anchors to a point, a voxel that must stay solid, a
  moving thing (a hand, a harness, a helicopter, another net's point), with a strength they let go at. The ground under
  it, the voxels, the bodies' capsules (two-way), the wind (the air grid or the weather by height). **Cloth**
  (`makeCloth`) by `CLOTHS` (cotton, linen, canvas, silk, wool, nylon, polyester, leather, pvc) and wetness: pushed aside
  by bodies, cut along a stroke, holed by a round, shredded by a blast, torn past its strength (a nick runs into a rip),
  off its pegs or rail past theirs, burnt where its voxels burn.
- **In the world**: `world.lines`, `stepLines` after the men on the ropes; near the camera fully, farther at a lower
  rate, far frozen, at rest asleep; a budget a tier (`LINE_TIERS`). Shots go through `roundThroughLines`
  (sim/wounds.js), blasts through `blastLines` (sim/blast.js).
- **The ropes anchored** (ai/ropeLines.js; the user's report): every `world.ropes` entry a line. The rope man kneels and
  ties off to a structure on the roof (ai/ropeTeam.js `anchorFor`: a chimney, a railing, a beam, a vent pipe, a parapet,
  a heavy unit by its material: a sling and a carabiner) or drills a bolt, lays it over an edge protector, throws the
  coil: it falls and runs out by the simulation and hangs from the anchor over the edge, the rest piled at the foot; the
  man on it holds it at his harness (taut above him, slack below; the figure draws the stretch through his hands); left
  hanging, or `pullDown`. The models' rappel ropes come rigged from their eye; the fast ropes swing under the
  helicopter and fall when cut loose; the zipline is a steel cable. Drawn (render/ropes.js) as tubes with their lay
  (three strands, a braid, a kernmantle's sheath, a wire rope's strands), chains as links, cloth as its sheet, the
  rigging (sling, carabiner, bolt, edge protector), the pegs.
- **The users moved.** Before → after: `world.ropes` drawn straight from top to bottom (render/ropes.js) → lines from the
  anchor over the edge; the laundry swaying in a shader with nothing to push it (render/statue.js) → its line and its
  wash as nets (models/clothesline.js `lines`, `cloths`; sim/hangingCloth.js: the sheet folded over the line, a shirt's
  sleeves, the jeans' legs, pegged: the line sags under them), drawn by render/ropes.js (the statue's meshes kept for the
  fire's state and the picking); ship/anchors.js `catenary` → sim/lines.js `elasticCatenary`; ship/rigging.js `sagLine`,
  render/frigateSail.js (the anchor cable falling), render/frigateDamage.js (the grapnel lines), render/rail.js (the
  messenger wire), render/castleCourt.js (the drawbridge's chains), render/floats.js (the moorings) → the static shapes
  (`sagOfTension`, `sagOfSlack`, `sagPoints`, `sagAt`); render/climbRock.js's lead rope straight from the last clip to the
  belayer → its slack in a bight. models/rope.js `span`: any line between two posts.

**Measured** (node; the machine shared with other agents): a 30 m static rope (121 points) 0.13 ms a step; a 1.5 × 1 m
curtain (150 points) 0.2 ms; the garden's washing line and its five pieces of wash (745 points) 1.1 ms a step in a 3 m/s
wind, nothing at rest in still air. In the browser (headless GPU Chrome, medium): the wash and four lines beside it (833
points, all awake in a 6 m/s wind) 3.4 ms a step; windowEntry's two rappel ropes 0.7–1.2 ms. A manila rope of 10 m over
8 m sags 2.655 m (the catenary: 2.654), its tension at the supports within 1 %; under 80 kg nylon stretches 1.86 % (W/EA
1.87 %), steel wire 0.02 %, a dynamic rope 8.1 %.

**Seen** (headless GPU Chrome, medium; `%TEMP%/claude/ropes-work/shots`): windowEntry (after-w2-*: the coil thrown from the
roof falling and running out down the wall; the edge protector at the edge with the rope over it; a man hanging at his
window, the rope taut above him); the garden's laundry in a 6 m/s wind (after-l-laundry-wind, -walk1/2: blown out
from its line, the line sagging between its posts, the pegs; a body walked through the towel; -cut: a blade down the
sheet); a 10 mm steel chain, a steel cable and a manila rope between posts and a rusted iron chain hanging (after-l-chain-*:
the links, the catenaries; a blade did not cut the chain, bolt cutters did: its two halves hang from the posts); the
frigate's rigging (after-g-frigate: as before, its sag now through the shared shapes); the gym (after-g-climbGym: a roped
pair on the wall).
The before tree (acbfe0bb) did not get past "Building the world" in 400 s in this browser, so there are no before
shots: before, the rappel ropes were straight cylinders from the edge to the ground, the wash swayed in a shader.

**Tests:** test/lines.test.js (new: a hanging rope's catenary against the formula and its tension; steel against nylon
and a dynamic rope under 80 kg; a chain not cut by a blade, cut by bolt cutters, broken at a shot link under load; a
cord parting at its breaking load, a steel wire fraying; steel weakened and fibre burnt by heat; an anchored rappel:
thrown, run out, over the edge protector, held at a man's harness, pulled down; a curtain parted by a body and swinging
back, cut by a blade, holed by a round, torn by a pull; the cost; the garden's washing line pushed aside by a man).
Green, one file at a time: lines, ropes, ropeTeam, windowEntry, ropePaths, helicopter, heliPlayer, laundry, clothFigure,
climbGym, climbTech, climbRock, frigate, frigateAnchor, frigateSails, crewsShips, blastRays, bodiesSound, simCore, lookups,
scenes, sceneFiles; `node scripts/scenes.mjs check`: all 90 scene files match the code.

**Left:** sim/clothDrape.js (the clothes on the people) and ship/sails.js (the sails) still their own solvers; the
frigate's rigging lines and a parted one (render/shipWreckage.js) as static shapes in her frame; the climbing ropes
through their quickdraws (a sliding constraint) and the auto-belays' straps; the crane's spreader ropes
(harbour/terminal.js: a pendulum); the helicopter's hoist and tow cables (none yet); a wire rope's kink kept; a chain's
clank and rattle; a pull-through rope for the team; curtains, tent flaps, awnings, banners, flags, tarpaulins and strip
curtains placed in scenes (the solver has them); a hand drawing a curtain aside, the melee's blades and snags calling
`cutAlong` and the tearing.

## Phase EJ — One editor stage

(Branch `editorStages`; [docs/engine/engine-audit.md](../../engine/engine-audit.md) §11 and EA's leftover "the editor's
stages keep their own lights"; docs/TODO.md's "Editor stages". The API: [docs/engine/editor-and-tools.md "The editor's
one stage"](../../engine/editor-and-tools.md#the-editors-one-stage-srcrenderstagejs-plan3-ej).)

- **One stage** (render/stage.js `editorStage()`): one WebGLRenderer for every editor view that shows one thing on
  its own, made by the first view, freed with the editor (its `life`). One studio that is the world's light by day:
  the key the world's sun (0xfff2dd, 2.2) with its shadow framed per view, the fill the world's hemisphere at its share
  with the image-based light (0.44) and an environment map from the world's sky dome (render/sky.js, the sun 40° up)
  at the world's 0.9, a cool rim; ACES at exposure 1.0 and PCF shadows as the world; render/post.js GRADE's contrast and
  saturation as the picture is copied out. The studio's lights are made once and moved into the scene drawn: no shader
  compiles from one module to the next. A light rig of its own (6 point, 4 spot slots) retargeted to the scene drawn
  (render/lightRig.js `hook: false`, `retarget`). Each view keeps its own 2D canvas (events, captures); the stage
  draws into its own canvas (grown to the largest view) and copies the view's part out; `view.renderer` is the
  shared renderer as the module saw its own (`domElement`, `setSize`, `setAnimationLoop`, `render`, render
  targets), so the modules' code is otherwise unchanged.
- **Moved onto it**: the Rig (rig/stage.js: the figure, the squad, the vehicles and their parts, the dragon, the phoenix,
  the helicopter, the sculpt panel, the animation ghosts; its hemisphere, sun, rim, hand-made environment and exposure
  0.85 gone), Objects (objects/stage.js: sculpt and paint; exposure 1.0, PCFSoft, its three lights), Groups
  (groups/stage.js: 0.9), the camp (camp/stage.js: 0.85; its monitors' render targets lit by the studio), the model
  library (editor/modelLibraryUi.js: its pictures, `renderThumb`, queued through the stage one a frame, before drawn
  with no tone mapping under a hemisphere of 2.4; its object editor's preview a view), the face lab (faces.html) and
  the creature lab (creatures.html: its RoomEnvironment at 0.4 and its 3.2 sun gone; `?sun=` turns the key).
- **The vehicles' lights** (rig/tankMesh.js, rig/rocketTruckMesh.js, rig/vehicleMeshes.js, rig/vehicles.js) and the Rig's
  flash-bang and grenade are `RigPointLight` stand-ins: lit by the stage's rig in the Rig, by the world's in the game
  (render/cars.js draws the same meshes: their real lights there changed the scene's light count, a recompile).
  No `new THREE.PointLight`/`SpotLight` is left in src/ but the rig's own. `RigPointLight.copy` keeps its fields on
  a clone.

**Measured** (headless GPU Chrome on the laptop's integrated GPU, 1400 × 820, medium; rainyYard in the editor; the GPU
process's memory from Windows' "GPU Process Memory" counters, shared, noisy):

| | before (871789d5) | after |
|---|---|---|
| WebGL contexts: the world | 1 | 1 |
| + the Rig | 2 | 2 |
| + Objects | 3 | 2 |
| + the model library's pictures, + Groups | 4, 5 (Groups did not answer in 5 min before) | 2 |
| Objects with a new object (its picture drawn) | 3 | 2 |
| faces.html, creatures.html | 1 each | 1 each |
| drawing buffers (colour + depth, ×4 MSAA) with the Rig and Objects open | 84 MB | 52 MB (20 the world's, 32 the stage's) |
| GPU process memory: the world / + Rig / + library | 804 / 1015 MB / – | 834 / 1043 / 1125 MB |
| frame (rAF mean, p95): the Rig with a figure | 22.2, 35.4 ms | 19.2, 33.4 ms |
| Objects | 17.9, 18.7 ms | 16.7, 16.9 ms |
| faces.html (one hi-detail face, full window) | 22.4, 49.9 ms | 32.9, 50.0 ms (the key's shadow pass of the head: it cast none before) |
| creatures.html (a gorilla) | 16.7 ms (vsync) | 16.7 ms |

The stage after the editor's round: 4 views, 126 pictures drawn, 23 programs, its canvas 1400 × 750.

**Seen** (`%TEMP%/claude/editorStages-work/shots`): the Rig with a soldier (after-rig-human; the before shot timed
out), the car (before-rig-car, after-rig-car: the same car and hit boxes, a shade warmer), the vehicle parts
(before-/after-rig-parts), Objects with a sphere sculpted (before2-sculpt, after2-sculpt: lit from the front left as in
the world, its shadow under it; the facets round a dab show more under the harder PCF key), the model library's pictures
(after-library: 85 drawn through the stage's queue, lit and graded as the world), Groups' fire team (after-groups), the
face lab (before2-faces, after2-faces: the hair no longer blue from the old rim and hemisphere, the brows dark, a shade
warmer), the creature lab (before2-creatures, after2-creatures: the gorilla darker and the grass deeper: the world's sun
and sky, not a room's light). No page errors. rainyYard built and `fire.sceneReady()` ready in the same page.

**Tests:** test/editorStages.test.js (new: two renderers in src/, none in the labs; the stages without lights, exposure,
tone mapping or environment of their own; no three.js point or spot light in src/ but the rig's; the studio's values
read from render/view.js and render/post.js; one rig retargeted between scenes lights only the stand-ins under the scene
drawn, a clone keeps its light; the stage freed with the editor). Green, one file at a time: editorStages, renderCore,
groupsStage, groups, objects, objectsPanel, objectsImport, modelImport, rigAgents, rigOverlay, rigParts, rigobjects,
sculptPanel, sculptFigure, faceSculpt, creatureLooks, dragonrig, phoenixrig, animEditor, clipEditor, topBar, help,
camp, scenes, sceneFiles.

**Left:** the world's AO and bloom are not drawn on the stage (the grade's contrast and saturation are); the quality
tiers do not reach the stage; the Rig's own worlds (rig/heliStage.js, dragonStage.js, phoenixStage.js) are still their
own; in the editor's page `requestLight` one-offs go to the world's rig (the stage lights only stand-ins); the
faceted shading round a fresh sculpt dab shows more under the PCF key than under the old PCFSoft one.

## Phase EI — One material library

(Branch `materials`; [docs/engine/engine-audit.md](../../engine/engine-audit.md) §10, the maker of lit materials left
after EA's patch helper; docs/TODO.md's "Materials and shader patches" and the load time's "material variants". The
API: [docs/engine/performance-and-rendering.md "One material library"](../../engine/performance-and-rendering.md#one-material-library-plan3-ei).)

- **One library** (render/materials.js): `mat(kind, { color, rough, metal, wet, rain, dirt, wear, vary, emissive, … })`
  returns a shared physically based material, cached by its options, so the same stuff looks the same everywhere.
  `matUnique` makes one of its own for a material changed later. There are 42 kinds: wood (sawn, dark, pale, varnished);
  steel, iron, gunmetal, rust, brass, bronze, copper, gold, silver, pewter, aluminium, chrome; stone, rock, brick,
  concrete, plaster, terracotta; ceramic, glass; plastic (gloss and matte), rubber, paint, car paint (clearcoat), screen;
  fabric, canvas, leather, rope, straw, paper; bone, organic, foliage, soot. Skin stays the figures' own. Colours are
  kept in physical ranges: a metal's colour is its reflectance, never dark; dark gun steel is a coat at 0.6 metalness.
- **One patch** (`mat`, through render/shaderPatch.js): the colour and roughness wander over the surface, wear chips
  through to what is under, dirt collects in blotches and low down, and the surface is wet with its own wetness plus the
  scene's rain on what faces up. The rain now wets the props, vehicles and ships, which it did not before
  (`setMaterialWeather`, render/view.js; dry indoors and in frost). It is all uniforms: every plain kind shares one program.
- **Textures and tiers**: kinds with a PBR library layer (wood, stone, brick, concrete, plaster, iron, steel, cloth,
  leather, rope…) take its baked textures, tinted to the asked colour, in the new `'scaled'` object space of
  render/pbr.js (the object's own metres, so a box scaled into a plank shows its grain at size). render/quality.js
  `materials`: every textured kind on ultra and high, the large surfaces on medium and low, none on lowest; the detail
  (wandering, dirt, wear) off on low and lowest.
- **Moved**: 520 hand-made `MeshStandardMaterial`/`MeshPhysicalMaterial` literals in 124 files fell to 119. Done in four
  batches: furniture and the great hall; vehicles and weapons; ships, the sea, outdoor props and the city; buildings and
  interiors. Per-mesh copies are now shared (the feast's carried dishes, the ropes' lines, the rockets, the loose props).
  A car takes its own copy only when it chars or lights its lamps. The furniture's parts are drawn by what they are made
  of: upholstery in cloth, frames in metal, the rest satin, where all had been one plastic-looking box. Left on purpose:
  creatures, skin and hair, water, snow, ice and the world's surface, the effects that fade per frame, the editor's stages.
- **Measured** (headless GPU Chrome, medium; before → after): the lit materials in the scene fell, armourRange
  329 → 318, rainyYard 80 → 73, furnishedHouse 135 → 105, feast 425 → 219. The median frames are unchanged within noise
  (feast 173 → 165 ms, house 48 → 49, yard 45 → 41, range 64 → 59). The programs are +2 to +4 until the 119 left move
  too. The feast's time inside `render` rose (65 → 85 ms a frame, likely on the GPU) and fell in the house (19 → 7) and
  the yard (17 → 10). The table and the tier sweep are in the API doc. Captures: `%TEMP%\claude\materials-work\shots\before-*.png`, `after-*.png`.
- **Tests**: test/materials.test.js checks one material per kind and options, no duplicates for fifty meshes, a unique
  material and a clone keep the patch, every kind is in physical range, there is one program for the plain kinds, the
  tier's maps and detail work, the shared wetness rises and dries, and the literal count stays under its budget (119).

## Phase EK — One model for a body flung

(Branch `flungBody`; [docs/engine/engine-audit.md](../../engine/engine-audit.md) §20 (left out of EH: three models with
their own worlds) and docs/TODO.md's "A body flung". The API: [physics-and-sound.md "A body flung"](../../engine/physics-and-sound.md#a-body-flung-simflungjs-plan3-ek).)

- **One way in, one step** (sim/flung.js `fling(sim, m, { v, spin, tilt, from, at, cause, kind, stun, phase, car, seat,
  dv, onGlass, on, ship })`, `stepFlung(sim, dt)` every simulation step, `stepFlungOn(sim, F, dt)` a ship's men): one
  record (`m.thrown`, with `cause` and `tier`). Far from the camera (or none: node, the stages) **the point body**
  (ai/thrown.js `stepThrown` on the voxels, now with his orientation: `tilt` towards where he goes, turning at `spin`,
  on his back or front once he lies; `startFlung` for any flight not a throw's); within 30 m of the camera (at most 4
  at once) **the jointed ragdoll** in the sim's physics world (sim/bodyRagdoll.js `jointsAt`), and always in a confined
  space: a car's cabin (`throwBody`, the cabin a kinematic hull) and a ship's deck (ship/deckRagdoll.js, her frame;
  far off laid down at once). **One hand-off** each way: a point body coming near → the ragdoll posed from his middle,
  tilt and facing at his velocity and spin; the camera gone (42 m) or deep water under him → the point body from the
  pelvis (into the water `startPlunge`, `intoWater`); come to rest → the point body lying.
- **One landing** on any ground (sim/ground.js `groundAt` through trees, plants and grass, ice that bears him: a deck,
  a car's roof, rubble; the ragdoll's own ground the car seen through, as its collider); **one rule of harm**
  (`flungHit`: each impact on the part that takes it is the anatomy's blow (sim/injury.js) and the impact's bruising
  (sim/impact.js), a throw's own landing taken off both; the point body comes down on the part his tilt brings down:
  flat the chest, spread ×0.75; feet first a shin; head first the head; `applyHarm`: his health no more than the
  injuries' ISS leaves, his death told with his injuries); **one getting up** (`standUp`: up, or under 30 health or
  critically injured down 20 s; a crash victim fit enough handed to the same lying record, up after 6 s).
- **Moved onto it**: sim/thrown.js (`stepPointBodies`, was `stepThrownMen`; `thrownImpact` by `flungHit`), the
  blast's throw (sim/bodyHarm.js), the tornado's, the gravity zones' landing roll (sim/zoneBodies.js), telekinesis let
  go (ai/telekinesis.js), the crash's (sim/occupants.js `eject`), the deck's (ship/deckRagdoll.js: its contacts now
  impacts by the same rule, heard where they are in the world). A man's own `m.body` (sim/body.js, `'bare'`) is kept
  while his flung body is drawn and given back when he gets up: before, a crash victim or a seaman lost his. The
  stand-ins while the figures load pose a flung man from his body (`pointBones` for the point body).

**The scenes in node** (the base b1d9892e and the branch, `%TEMP%/claude/flungBody-work/review.mjs`; no camera in node,
so the open scenes run the point body as before):

| scene | before | after |
|---|---|---|
| dojo, 45 s (3 pairs) | throws 6/5/6, ups 6/5/5; the wall hit once; the terrace fall 11.3 hp; health ≥ 64 | the same to the decimal; 16 `flungUp` events |
| suvTrack crash | Δv 17.5 m/s at 15.3; the driver out, at rest after 2.7 s 7 m from the car, dead (aorta torn, skull, spine, femurs) | the same injuries and rest; 1 more impact event (a heard landing) |
| spell hall: the push | brutes thrown 3.0 / 23.4 / 2.5 m, rolled 1.6 / 15.5 / 1.3 m, unhurt | the same |
| spell hall: telekinesis | brute1 flung 22.4 m into the pond, plunged | the same |
| seaBattle boarding (the eye near: deck ragdolls) | prize taken in 293–322 steps, 46–49 dead (two runs), the falls doing nothing | prize in 304–331, 43–57 dead (the battle is not deterministic run to run, before as after); the falls now impacts: a seaman struck down knocks his head on the deck (17–27 concussions, one skull fracture in a run), 21–47 heard |
| armourRange, 90 s | 1 man, none thrown | the same |

The first run of the deck falls counted the deck as `oak` (a rigid surface to the anatomy: 60 pelvis fractures from a
fall where he stood); the planks are `wood` (softened, a longer contact) as the splinters' blows already were.

**In the browser** (headless GPU Chrome, medium; `%TEMP%/claude/flungBody-work/cap.mjs`, shots in `shots/`): the dojo built and `fire.sceneReady()` ready in 138 s, no page errors; over 30 s each thrown man went from the point body to the ragdoll at the release (the camera 8–13 m off: 13–17 of 60 samples jointed, 8–14 point) and back lying, up each bout (42 `flungUp`); the left pair's man off the brick wall, the middle one's terrace fall 17 hp (11 in node's point body), all up again (health ≥ 48). suvTrack ready in 61 s, no page errors: the ram at Δv 17.5 m/s, the driver out through the windscreen as the cabin's ragdoll, over the bonnet to rest 8.2 m from the car after 3.6 s, dead (10 injuries), the camera 54 m off.

**Tests:** test/flungBody.test.js (new: no camera the point body only, up again; near, the ragdoll and back lying, up by
the one rule, his own body back; the hand-off both ways where he was and as fast; at most `FLUNG.joints`; the same blow
the same harm, soft hits nothing, a break-fall no harm, critically hurt he stays down; the hip throw lands him on his
back; into deep water from the ragdoll; a ship's man laid far off, a ragdoll near). Green, one file at a time: throws,
flungBody, bodyRagdoll, carCrash, occupants, crashDamage, suv, suvParts, frigateBoarding, frigateBattle (failed twice
on `0 strikes on their hulls`, then passed twice alone: the base's own sea battle hits 0 or 9 hulls by 220 s in two
runs), frigateCrew, frigateCrewFeet, deck, kraken, krakenPrey, blastRays, bodyCombat, spellHall, magic, zoneMagic,
gravityZones, oneWater, destruction, bodiesSound, melee, nature, simCore, lookups, smallMerges, scenes, sceneFiles. No recorded
reference changed.

**Left:** the kraken's snatched men are their own world-frame ragdolls (held to its arm, let go into the sea); a shove
(DX) is still a knock-back, not a fling; your stand-in (walk/walk.js) flies as the point body only; the point body has
no limbs of its own far off (the render side's limp ragdoll or the stand-in's turned rest pose); a ragdoll flung in the
open meets the voxels as the vehicles do (no plants, no loose things).

## Phase EL — Film looks, drawn styles and lens effects

(Branch `filmLooks`; docs/TODO.md items 12 "film looks and drawn styles" and 29 "camera lens effects". The API:
[editor-and-tools.md "Film looks, drawn styles and lens effects"](../../engine/editor-and-tools.md#film-looks-drawn-styles-and-lens-effects-plan3-el);
the help: help.html#editor-filmLooks.)

- **One table of looks** (cinema/filmStyles.js `LOOKS`, `STYLES`): a look is params over the camera's, by name in
  the `look` slot of DO (a film, a sequence, a clip, a beat; cinema/filmLook.js `lookNamed`, `chooseLook`,
  `LOOK_MENU` for the grouped dropdowns): the camera's grades first, then photographic, drawn, technique and lens
  looks. The film stocks are grades (cinema/look.js `GRADES`: a channel mixer, a duotone, a kept hue), so a
  camera can have them too; the rest are passes.
- **The passes** (render/filmStylePass.js, in render/cinePost.js's chain): `StylePass` (one shader a style,
  `#define MODE`, built when first used): old film, VHS, CCTV, heat haze; manga (screentone, speed lines, impact
  frames), anime, comic book, pencil, charcoal, ink and wash, watercolour, oil paint (Kuwahara), pixel art,
  blueprint, toon; tilt-shift. The outlines from the depth (its steps and the normals' creases, rebuilt from it)
  and the colour. `FlarePass`: the sun and the light rig's lit lights, seen or not by a tiny 8×1 pass of depth
  and brightness taps, then glow, starburst or anamorphic streak, ghosts and a halo. `VelocityBlurPass`: motion
  blur along each pixel's motion by the camera, by the shutter (what moves with the camera kept sharp: it matches
  the frame before where it was on the screen).
- **The techniques** (cinema/director.js): a rack focus (`rackFocus`), a dolly zoom (`dollyFocal`, the shot's
  first distance kept), slow motion and speed ramps (`speedAt`: the world's time scale through a clip), a freeze
  frame (the shot's first picture held), a split screen and a picture in picture (another camera drawn into a
  target), wipes and irises (cinema/timeline.js `TRANSITIONS`, the output pass's mix by shape), titles and
  subtitles over the picture.
- **In Play** the game menu's Graphics: a look, lens flare, motion blur, depth of field (focus in the middle)
  over your view (`Director.renderPlay`, ui/settings.js).
- **Tiers** in the one table (render/quality.js `TIER_SECTIONS.filmLooks`): the depth pre-pass, the blurs'
  samples, the depth of field's samples, the motion blur's kind, the flaring lights and their ghosts, the
  inset's resolution.

**Costs per tier** (the same measure as in editor-and-tools.md):

| tier (picture) | the depth | a style pass | lens flare (lights) | velocity blur | history blur | depth of field | split / picture in picture | the whole camera post a frame: neutral · manga · oil paint · lens flare · long shutter |
|---|---|---|---|---|---|---|---|---|
| ultra (1280×720) | the view's own (its ambient occlusion's): 0; else a pre-pass 9.2 | 0.04–0.19 | 0.26 (8) | 0.13 | 0.64 | 0.24 (64) | 78 | 23.8 · 21.0 · 28.3 · 23.2 · 25.1 |
| high (1280×720) | the view's own: 0; else 10.3 | 0.05–0.24 | 0.26 (6) | 0.11 | 0.14 | 0.15 (48) | 47 | 22.4 · 19.7 · 25.1 · 23.3 · 22.4 |
| medium (960×540) | a pre-pass 6.8 | 0.08–0.24 | 0.31 (4) | 0.13 | 0.46 | 0.15 (32) | 29 | 19.1 · 17.5 · 20.2 · 20.2 · 24.4 |
| low (640×360) | a pre-pass 5.9 (the depth of field's only) | 0.04–0.14 | 0.25 (2) | 0.09 | 0.13 | 0.11 (16) | 19 | 14.4 · 11.6 · 16.0 · 13.3 · 15.2 |
| lowest (448×251) | none (unless a look asks the velocity blur: 6.7) | 0.06–0.30 | 0.19 (1) | — | 0.16 | off | off | 4.6 · 3.3 · 4.8 · 3.7 · 9.6 |

(ms, headless Chrome on the laptop's GPU; a pass alone: 8 draws between two pixel reads; the whole post: the median
of the frames in 1.5 s of the running movie, between pixel reads. The passes over the frame are near the timer's
floor; what costs is drawing the scene again: the depth pre-pass, which the camera's depth of field paid on every
tier before, now saved on ultra and high where the view's ambient occlusion has the depth, and the split screen's
or inset's other camera. The camera's chain itself (the depth of field, the bloom's mips, the grade) is most of the
whole; a drawn style without bloom (manga) is cheaper than the neutral look.)

**Tests**: test/filmLooks.test.js (the stocks' colours, the looks by name and chosen over each other, every
look's keys sound and none a camera's own, each style's shader branch, the style settings by tier, the
techniques' sums, wipes in the timeline, the flare's lights and ghosts, the tiers falling, Play's settings).
**The browser** (`?scene=suvTrack`, its movie played with each look laid on its sequence; headless Chrome on the laptop's GPU; no page errors): the film stocks, old film, VHS, CCTV and heat haze, every drawn style, tilt-shift, the flares, the shallow focus, the split screen, the picture in picture, a freeze frame, Academy 4:3, a title and subtitle, an iris; the velocity blur with the tracked car sharp; Play walking with a look, flare, motion blur and depth of field (`%TEMP%/claude/filmLooks-work/shots/s2-*.png` … `s6-*.png`). Two bugs found and fixed there: a clip's look was lost on a tracking camera's cut-away, and the camera's velocity blur smeared the car a tracking shot follows.

Left: the cel shading as a material switch (`patchShader`) rather than the post pass; object motion blur by
velocity (the world's moving things have the history only); emissive surfaces as flare sources; a subject's
speed lines (the camera's only); the split screen's other picture through its own post; a style's parameters
in the forms (the dropdown picks the preset; the numbers by hand in the file).

## Phase EM — Historic battle formations

(Branch `formations`; docs/TODO.md "Next" item 16. The API: [people-and-ai.md "Historic battle formations"](../../engine/people-and-ai.md#historic-battle-formations-aiformationsjs-simformationsjs-plan3-em).)

- **The logic, pure** (ai/formations.js, no three.js, no world): six kinds (`DRILLS`: the testudo, the shield wall, the
  phalanx, the pike square, the cantabrian circle, a line of archers), their slots (ranks and files, the square's rings
  facing out, the loop), the men placed by skill (the best in front and on the outer files, the file closers behind,
  the raw inside), the orders (form, advance in step, halt, wheel, close, open, charge, retreat) moving its centre and
  heading at its pace, a gap filled by the next of the file, the front rank relieved every 45 s in action, broken ground
  slowing it and costing a pike block its order; morale (wounds, losses, the din on the shields for the raw, cavalry,
  the flank; raw men break at a higher floor and sooner).
- **Shields by their angle and stuff**, through the one impact model (sim/ballistics.js `resolveImpact`, a new `hide`
  class for a shield's face: crit 15°, ~27° for an arrow): each stance holds its shield (a testudo's roof over the ranks
  in front too); a missile meets the best-facing one: it glances below the critical angle, else it goes through the
  plies (longer the slanter): a war arrow sticks (its point through, harmless under 20 J), a pilum comes through.
  Raw men's shields leave gaps.
- **Pikes and horses**: the hedge's distance on each face that has points (none at a phalanx's flanks and rear); a
  horse that can stop refuses (rears, bolts: ai/riding.js its spook); one carried on (a barded war horse at the gallop,
  one approach in four, less each time it refused) is impaled, its rider thrown over the pikes (sim/flung.js `fling`),
  the pikeman it comes onto knocked down.
- **Horse archers**: the loop out on the side they came from, its near edge 32 m from the target, ridden with the
  target on their left; each shoots as he passes and the next takes his place; drawn out, a feigned retreat shooting back
  (the Parthian shot), then the loop again; at a broken enemy they close.
- **On the world** (sim/formations.js, every step after the animals): the men of a `formation` object (models/formation.js)
  made into a formation once and taken from their own AI (and kept out of the guards' squads: see the cost); its orders on
  a timeline and the drill's answers (a cohort opens, throws its pila, closes and charges; a column galled by horse
  archers goes out after them a while; a line of archers looses volleys); its riders' horses ridden by it (sim/mounts.js
  places the riders: `cav.drill`); arrows and pila the one projectile (a plain arrow: no burning rag; ai/enemies.js
  `hit` → `drillHit`; a man's own formation not hit by its own volleys; the projectile's own `g` now reaches `hit`, it
  did not before); the front strikes within its reach; broken, its men run.
- **The editor**: 👥 Groups' kinds Cohort and Horse, the six shapes, the behaviour Drill (its orders, played in the
  preview), presets (Roman cohort, Pike square, Horse archers) of new agents (Legionary, Pikeman, Horse archer: the
  archetypes `legionary`, `phalangite`, `horseArcher` with their sculpts, kits, outfits); placed, a group in Drill is a
  formation in Play. The skill tree's 13th discipline, **Drill** (close order, the shield wall, the testudo, the pilum,
  pike drill, the pike square, horse archery, command). The Formation object for a scene.
- **Drawn**: the drill's clips (operator/rig.js: shields front, over, high, grounded, side, back, in step; pikes levelled
  and up; the pilum thrown; on horseback the draw to the left and back over the rump), the outfits (galea, lorica,
  scutum; bronze helmet, linothorax, aspis, sarissa; cap and quiver) and the shield and pike held where the stance holds
  them (`setDrillStance`); far off, the far crowd with a shield.
- **The showcase** `battleFormations` (src/scenarios.js; scene file; its card and Help topic): a cohort of 36 veterans
  in testudo advancing on 16 archers' volleys, 49 pikemen in a square against 6 knights, a column of 24 (raw men among
  veterans) galled by 8 horse archers; its film (🎬 Movie: 7 cameras, 9 clips over 92 s, a script track of captions in 5
  beats), opened from the card by `?scene=battleFormations&as=movie`.

**In node** (`%TEMP%/claude/formations-work/run1.mjs`, `run2.mjs`; flat grass, h 0.5):

| fight | what happens |
|---|---|
| testudo (36 veterans) under 16 archers' volleys, 90 s | it advances 0.74 m/s in step under 12 volleys; 117 arrows on its shields: 93 stuck, 24 glanced, 0 through; 8 men down (gaps); at 24 m it opens (60 s), throws its pila, closes and charges (67 s); the archers, charged home, break at ~78 s; the testudo's morale never under 0.95 |
| pike square (49) against 6 knights, 60 s | 12 refusals (reared and bolted), 3 impaled and their riders thrown (3 flung); the square's morale 0.94 → 1.00, nobody lost |
| a column of 24 (mixed) and 8 horse archers on its flank, 100 s | 130 arrows (80 of them back over the rump); the column goes out after them three times (each a feigned retreat), loses men, breaks at ~65 s; the horse archers close |
| a raw column, the same | it breaks at ~18 s; a regular one (browser run 2) held past 70 s |

**The cost** (the showcase's armies full: 133 men in five formations, 8 horse archers, 6 knights): the formations' own
step 0.12–0.37 ms in node, 1.1–1.5 ms in the browser. The first browser run drew 1.3 frames a second: the profiler put
424 ms a frame in "squads AI": every man of the formations had been enlisted by the guards' AI into squads of four (13
squads: ai/enemies.js `enlist`), each looking at every enemy every step. A formation's men are left out of it now: in
node the scene's step went from 535 ms to 41 ms (the knights' one squad, its sight lines through the grass to 139 men,
is most of what is left: ~15 ms).

**In the browser** (headless GPU Chrome on the laptop, medium; `%TEMP%/claude/formations-work/cap-fm*.mjs`, shots in
`shots/`; four sessions, no page errors in any): the place built and `fire.sceneReady()` ready in 212–252 s, its film
(`?scene=battleFormations&as=movie`) in 211–332 s. The frame with the armies full: 1.3 fps (run 1: "squads AI" 424 ms,
render 75 ms) → 4.8 fps once the formations' men were no guards (squads AI 27–37 ms: the knights' one squad; render
85–95 ms) → 7.3 fps on the dry plain (render 41 ms, squads AI 22 ms, the air 5 ms, the formations 2 ms; 2 steps a
frame). Captured: the testudo from the side and from above its roof (front, side, rear and roof shields; arrows stuck),
from the front closing in step; a barded horse rearing before the pike square, an impaled one lying in front of the
levelled points, the pikes from among the front rank; the horse archers drawing to their left as they pass, an arrow
in the air; the film letterboxed with its captions ("Ranks opened, pila thrown; closed again, and the charge"). In the
film's run (the sim's clock): 101 arrows stuck in the testudo's shields and 23 glanced, none through; it opened and
threw at 57 s, charged at 66 s; the square refused 16 times and lost 3 horses to its points; 225 horse archers' arrows
(106 back over the rump), the column going out after them five times. Two static cameras of the film framed empty
ground once the testudo had moved on: they follow a man of the testudo and a horse archer now (not re-captured).

**Tests**: test/formations.test.js (new: the shapes, the Groups' kinds and drill; members by skill; arrows glance,
stick or slip past by the angle, a pilum through, raw gaps; horses refuse a pike line, one carried on is impaled, no
points at a phalanx's flanks; broken ground; the horse archers' loop out of reach, shooting as they pass, the feint and
the Parthian shot, closing on a broken enemy; morale: raw break, veterans hold; the drill's advance, open and close,
wheel, a gap filled, the front relieved; the preview; in the world: a testudo under volleys).

**Left**: fighting from inside a testudo (only its front strikes, and only in a charge); the showcase's plain is flat
(the phalanx losing its order on broken ground is in the tests only); the far crowd carries a shield but no pike; a
shield is the stance's (nothing knocks it aside); horses do not press against the square; the loop meets the world's
edge as a wall; the knights' squad still looks at every man (the sight lines through the grass).

## Phase EN — A voice of his or her own

(Branch `voices`; docs/TODO.md item 17. The API:
[physics-and-sound.md "A voice of his or her own"](../../engine/physics-and-sound.md#a-voice-of-his-or-her-own-plan3-en);
the help: help.html#editor-voices.)

- **A voice per human** (audio/voice.js): sex (female ↔ male), pitch (semitones), frame (the vocal tract's
  length: the formants), age (a child, a young adult, an old voice's tremor), breathiness, roughness (a rasp: a
  subharmonic, jitter, shimmer), loudness, speaking rate, the language and the speech voice by name. Kept as only
  what was set (`normalizeVoice`); the rest from the body (`voiceFromBody`: the hips over the shoulders, a full
  beard, the height and the neck, the looks' age, a heavy build) and a stable seed (`voiceOf`: his name, unit and
  place in the squad or group; a voice set for the agent varied a little per member).
- **The Rig's Agent tab** (rig/agentPanel.js): the Voice section for a human: the sliders ("auto" until moved),
  the language and the speech voice from the browser's list, ▶ Speak, ▶ a vocal sound, ↺ back to the body's,
  🎮 My voice (the player's own: ui/settings.js `voice`, main.js `setPlayerVoice`).
- **Saved**: ai/agents.js `voice` (normalizeAgent, agentToMan), models/squad.js (the men's params and the
  enemies built), ai/groupBehaviour.js (a group's members, with their own seed), scene files (the library's agents
  and the squads as they are). Old agents and files: no voice set, the body's.
- **The speech** (audio/radio.js `radioSay`, `shoutSay`, `voiceSay`): an utterance in his voice (`speechFor`:
  the voice named, else one of his language and sex by his seed; the pitch his f0 over the voice's own; his rate
  and loudness; a shout's volume by his distance). A conversation's lines (story/dialogueBox.js: his in his, yours
  in yours) and a word said ashore near you (voyage/ashore.js) are spoken now too.
- **The vocal sounds** (`renderVocal`): a Rosenberg glottal pulse train with jitter, shimmer, tremor and
  aspiration through a cascade of Klatt formant resonators gliding between vowels, by a recipe per sound (shout,
  scream, pain, grunt, cough, pant, laugh, cry, whistle); his state (`applyState`, `vocalState`: out of breath,
  hurt, afraid; through a mask, a helmet, under water, the radio's band) changes the voice and filters it. Pure JS
  into a buffer: the node tests hear what the page plays.
- **In the one SoundScape** (audio/sound.js `vocal`): rendered once per voice, state and take (`VocalCache`, 48),
  placed by `place()` (the distance, the walls, the room's reverb, the voice budget), at most `vocalVoices` at
  once (a quieter one gives way; your own always sounds), the far ones simpler (`vocalLod`: formants and sample
  rate by `voiceDetail` and `voiceNear`, render/quality.js). The old synthesised shout and cough are gone: the
  sim's shouts, light-seen calls, alarms, coughs in gas and dust carry the man's `voice` and `vs`; a round into a
  man (`enemyHit`) his cry of pain; his death (`enemyDown`) his last cry; a heavy blow (`swing`) his grunt.

**Costs** (one render; JS on the laptop, warm; the cache makes a repeat a buffer copy):

| sound | length (s) | near: 3 formants, 16 kHz (ms) | past voiceNear: 2, 11 kHz | past 3×: 1, 8 kHz |
|---|---|---|---|---|
| shout | 0.45 | 0.5 | 0.27 | 0.18 |
| scream | 1.08 | 1.10 | 0.68 | 0.52 |
| pain | 0.48 | 0.53 | 0.34 | 0.23 |
| grunt | 0.26 | 0.22 | 0.23 | 0.11 |
| cough | 0.22–0.8 | 0.34 | 0.21 | 0.16 |
| pant | 1.68 | 1.44 | 1.00 | 0.68 |
| laugh | 0.98 | 0.71 | 0.45 | 0.29 |
| cry | 2.23 | 2.25 | 1.48 | 0.97 |
| whistle | 1.02 | 1.74 | 0.64 | 0.50 |

(Node, the mean of 10 takes after a warm-up. In headless Chrome at the first 22 kHz the same ran 2.4–11 ms near,
1–4.5 ms far: hence 16 kHz near (the formants are under 5 kHz). A call costs one buffer, one source and a gain
besides place()'s panner and filter: at most 6 nodes; a cache hit costs no render. At most `vocalVoices` at once:
8 ultra, 6 high, 5 medium, 4 low, 3 lowest; `voiceDetail` 4 / 3 / 3 / 2 / 2 formants near; `voiceNear` 40 / 30 /
20 / 14 / 8 m.)

**Tests**: test/voices.test.js (11: kept and clamped, from the body, varied per member, every vocal sound heard
and finite, his and hers apart in pitch and the frame in the formants, the state's filters, the LOD and the cache
and the tiers, the speech voice by sex, language and name, saved with the agent through a scene file, the player's
own in the settings, the SoundScape's nodes and its cap). Run besides: agents, rigAgents, settings, sceneFiles,
dialogue, gas, groups, groupsStage, bodiesSound, soundphysics, gunSound, seaSound, qualityTiers, perfTiers,
gameLayer, help, voyageTalk, crewsShips, boardCreak, alarms, animals, quake, senses, squad, wounds.
**The browser**: `?scenario=windowEntry&quality=medium` (headless Chrome, no page errors; the scene ready, its 6 men each their own voice): the shout rendered through an OfflineAudioContext for a man, a woman, a child and an old man (rms 0.18–0.24; pitch 238, 329, 412, 124 Hz), the SoundScape started and a man's shout, a far man's pain and your cough played (3 vocal voices, the scene's sources owned by audio/sceneSound.js), a shout event spoken in his voice, the Rig's Agent panel mounted: 8 sliders, a slider moved and saved to the library, ▶ laugh, ▶ Speak (21 speech voices; Google UK English Male picked for the foot soldier), 🎮 My voice saved to the settings.

Left: the browser's speech has no audio graph (no timbre filter, no 3D, no room; its volume by the distance only);
panting, laughing and crying are made but not yet called by the sim (the walk's breathing apparatus breathes as
before); a voice field in the game menu (set from the Rig).
