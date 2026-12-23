# Plan 3, phases GR–HB (history)

*History: this is part of [Plan 3](../PLAN3.md), split by phase group; the index of all phases is in [the history](README.md).*
*Before: [Plan 3, phases GA–GQ](plan3-ga-gq.md). After: [Plan 3, phases HC–HI](plan3-hc-hi.md).*

## Phase GR — The rigs as files (`rigFiles`)

Branch `rigFiles`: the per-item rigs stop being JS code in src and become rig files the editor opens, changes and
saves, each attached to its 📦 library object (public/library/objects/<id>/); the code in src/rig is their driver.
[Features plan](../features-plan.md): FEAT-178 (b) done; FEAT-171, FEAT-175, FEAT-176 in progress; [engine
plan](../engine-plan.md) ENG-128.

- **The files.** public/examples/rigs/<name>.rig.json, one format for all (the rig events' own, `fireSim.rigEvents`
  v1: `rigs: { id: { id, label, object, driver, animations, events, … the driver's tables } }`, `defaults` shared):
  `dragon` (its acts: ground, evade), `phoenix` (acts, sliders, weapons), `heli` (acts: guns up, crash parts; the
  ground targets), `vehicles` (the Rig stage's names, cameras, the jet's flight), `parts` (the moving parts of the car,
  SUV, van, tank, helicopter, boat, jet and the world's doors and gate: their pivots, limits, seats and boarding clips,
  the open times), `suv`, `tank`, `rocket-truck`, `motorcycle` (their meshes' joints; the bikes' LOD and looks),
  `vehicle` (the car's, tank's and row boat's interactions), `doors` (the castle gate, drawbridge, portcullis, glass and
  sliding doors and their rules), `beasts` (the animals' gaits, act times, legs), `cranes` (the ship-to-shore crane and
  the straddle carrier), `film-camera` (its head's joints, moves, subjects and clips); the door, horse, ninja, health
  crate and power-up examples as before. Every object they name is in the library (test/rigFiles.test.js).
- **The loader and drivers.** src/rig/rigFiles.js bundles them (JSON imports, as the intro's scene file), reads and
  checks a file (`readRigFile`), writes it as the examples are written (`rigFileText`), keeps a file saved in the
  editor in this browser (`keepRigFile`, fireSim.rigFiles: read in place of the built-in from the next load,
  `forgetRigFile` the built-in again), finds an item's or an object's rig (`rigFileOfItem`, `rigsOfObject`) and lays
  the editor's changes over a file (`withRigEdits`). rig/dragonStage.js, phoenixStage.js, heliStage.js, vehicles.js,
  rigParts.js, doors.js, vehicleInteractions.js, rigEvents.js (its examples), beastClips.js, bikeKit.js and the
  suv, tank, motorcycle and rocket truck meshes read their tables from it; the behaviour is the same (the tests
  dragonrig, phoenixrig, doorsVehicles, vehiclesCore, heliHits, rigWorkbench, rigPickups, rigParts, worldEditor,
  ninja, cars, riders, suvParts, bikeLook pass unchanged).
- **Joints (FEAT-176).** A rig's joints (axis, hinge or slide, a drive — a path in the vehicle's state, the first one
  there —, scale, offset, limits, pivot) are compiled once and posed by one allocation-free loop (`compileJoints`,
  `jointsPose`: 600 joints a frame in 0.015 ms, a crane in 0.09 µs): the bikes' steering, wheels, cranks and pedals,
  the rocket truck's turntable and cradle; the SUV's doors, bonnet and tailgate (their spans and hinge scales), the
  tank's turret and gun pivots, rates and recoil are the file's.
- **The terminal's machines.** src/harbour/terminal.js reads the crane's and the carrier's machine values from
  cranes.rig.json and moves a crane by its rig's joints (an op names the joint it drives: gantry x, trolley tz, hoist
  ys, each with its own motion); render/terminal.js poses each crane and carrier by the same joints from the
  scheduler's state (the instances placed from the joints' nodes) instead of from the state itself.
- **The film camera.** cinema/rig.js's moves and subjects are film-camera.rig.json's; its clips (dolly in and out,
  truck, crane up, orbit, follow, track) are a move and its settings (`cameraClipParams`); the baked camera object's
  head stands on the file's pan pivot.
- **Walk: operating an object by its file.** src/walk/rigOperate.js: the world's placed library objects with a rig
  (initRigObjects), the nearest within reach; E plays what its events say (the door's handle and leaf, the agent's
  own), its result on you (the health crate: +25, it goes when picked up); a door of rig/doors.js by its rules (the
  glass door's key). Their animations run on with the walk (`o.pose[target].u`, 0..1), nothing when none plays.
- **The editor.** The 🎬 Rig events pane opens a rig file (each of its rigs an item to edit), saves the item back into
  its file (kept in this browser and downloaded), imports one from this computer and resets to the built-in. The
  workbench (FEAT-171): the Animations section is the same for every kind — the item's animations, each with ▶ and a
  transport (play, stop, scrub, speed, loop) run by the stage, its acts from its file (the dragon's, the phoenix's,
  the helicopter's) played on the stage, its rig file loaded and saved. Skeleton & IK (FEAT-175, rig/rigSkeleton.js):
  bones added, renamed, parented, deleted, their pivot, axis, hinge or slide and limits; IK chains to a bone; seeded
  from the file's joints or the entry's pivots, saved on the rig and into the file as its joints.
- **FEAT-178 (b).** Opening an example (File › Open…) just opens it: one of its name already in the library is
  opened as it is (editor/libraryFileMenu.js openExample: no clash asked, nothing renamed or copied).
- Tests: test/rigFiles.test.js (the files read, bundled, their objects there, the text round-trips; the drivers'
  tables are the files'; a kept file read in place of the built-in; joints driven and timed; the skeleton edited and
  back to joints; the terminal and the camera; the workbench's file, acts, transport and skeleton; the Rig events
  pane's open, save, import, reset; a door, a crate and the glass door operated walking), test/libraryFileMenu.test.js
  (an example opened twice: no dialog, yours kept).

- **Weights painted (FEAT-175).** src/rig/skinWeights.js: a skeleton's bones as segments (`boneSegments`, its
  pivots in the object's frame — `skeleton.frame: 'object'`, as rigPrep's — or each in its parent's, as joints are),
  weights by nearness (`autoWeights`), a brush (`paintWeights`: add, subtract, smooth, normalize; smooth, linear or
  constant falloff), the heat colours, and the weights in the rig file (`weights`: `encodeWeights` /
  `decodeWeights`, the mesh's distinct points as int16 and four bones and weights a point, base64; read back by the
  nearest point, so a mesh re-exported with its vertices in another order keeps them). A library object whose rig file
  has a `skeleton` is a skinned figure in the Rig (render/riggedObject.js kind `skeleton`: one skin over its meshes,
  `poseJoints`, `setSkeleton`), its clips the file's (`clips: { id: { label, len, keys: [{ t, pose }] } }`,
  objects/rigFit.js `sampleSkeletonClip`). Skeleton & IK has a **Weights** block (rig/weightPaint.js on the stage,
  `globalThis.__rigWeights`): 🖌 Paint with a bone, mode, radius and strength on the figure (the orbit held while
  painting), heat view, normalize, by nearness, and 💾 keep the weights into the rig file (`weights` now a rig edit key).
- **The bat (FEAT-175).** public/examples/rigs/bat.rig.json (creatures/animals/bat, driver render/riggedObject.js):
  11 bones — body, head, tail, each wing's shoulder (sweep), arm (flap), elbow and hand (with its tip) —, IK chains
  wingL, wingR and look, clips stand, spread, flap (0.6 s), glide, fold, its weights painted by nearness and the brush
  (717 points). The Rig lists it "rigged by its own skeleton (11 bones)"; its wings move and are animated. The palm
  tree's skeleton (rigPrep) is listed the same way.
- **The car, the boats and the frigate's joints (FEAT-176).** car.rig.json's wheels (spin `scale -1`, the rear's
  steer `drive: steerRear`): rig/vehicleMeshes.js buildCarMesh and buildBoatMesh return `joints` and `pose(state)`,
  render/cars.js, cityLife.js and the Rig's vehicles pose by them (the jeep is the plain car). boats.rig.json (new):
  `motorBoat` (the outboard's steer and prop) and `rowBoat` (the oars' sweep and dip, the boom, the tiller, the
  outboard and prop; render/rowBoatMesh.js reads them). frigate.rig.json `joints`: the wheel, capstan, rudder (its
  stock line the axis, ±35°), eight yards braced, boom, gaff (0.8 of the boom), guns' elevation — render/frigate.js
  `jointValue` maps the sim's value through each joint (the instanced yards and guns take the value, not
  `jointsPose`), the wheel and capstan stand at their pivots. test/rigCore.test.js.

**Left**: a renderer that moves a placed object's pieces by `o.pose` (the walk plays the animations; the voxel object
does not yet move its pieces in the world); the canoe's paddle (several axes) and the row boat's oar dip curve still in code (its numbers the
file's); recording an animation from motion capture in the workbench, and the dragon's keys on a timeline; the
assistant's tools for rig files (getRigEvents / editRigEvents work on the browser's
items, not yet on the files).

## Phase GT — Wet, mud, stains and sand on skin, cloth and hair (`wetTraces`)

Branch `wetTraces`: a figure's surface keeps what touched it, where it touched — water, mud, blood, oil, fuel, wine,
paint, sand — on his skin, his clothes, his hair and his glasses, by the LOD. [Features plan](../features-plan.md):
FEAT-197 in progress (P0).

- **The trace map (sim/traceMap.js).** A chart of his body in the bind pose: each of the 18 regions (operator/bodyWeatherFig.js's)
  unwrapped round its axis into a tile of one atlas (the head the largest; the trunk's front and back halves each its own,
  at twice the detail). Four layers on the same chart: **skin** (a film that runs fast), **cloth** (it soaks in and
  spreads along the weave, dries slowly, the stain stays), **hair** (soaks a little, drips from the ends) and **hard**
  (glasses: beads and runs, nothing soaks in, a film where they dried). Per texel: wet, mud, sand, a flowing amount, the
  stain's amount, colour, dryness and fluid. Which layer a point is on: his coverage (the regions his clothes cover, his
  hair, beard, glasses). Only the texels in use are stepped, at 10 Hz: runs go downhill (straight down first) and across
  tiles and layers (the chin to the collar, a lens's rim to the cheek and off as a drip, the hair's ends to the skin),
  cloth wicks along the weave, everything dries by the air (warmth, wind, humidity), mud cakes, sand sticks only to what
  is wet or muddy and falls off as it dries. `splat`, `throwFluid` (drops through a body proxy: capped cylinders, the
  head's ellipsoid, the glasses' shell), `rain` (the side facing it), `wash` (below a water line: wading), `clear`.
  Fluids: water, rain, puddle, mud, sand, blood, oil, fuel, wine, paint (each its colour, runniness, soak, drying and
  stain). Throws as they are done (`THROWS`): wineInFace, mudFall, bloodSpatter, bucket, sandKick, puddleStep.
  `regions()` folds a map back into the per-region masks; `encode` writes an RGBA8 texture (2N × 4N), dirty texels only.
- **On his materials (operator/traceFig.js).** One small texture a near figure, uploaded only when the map changed. His
  skin's program (operator/skinShader.js wxSurf) reads it on his skin and painted clothes (wet darker and glossier,
  stains in their colour, sand grains) and on the sculpted sunglasses (ids 7 and 5: beads with a glint, a film); garments
  (operator/clothFigure.js) take its colour, cling by its wet in the vertex stage and weigh more (LiveCloth's mass by
  `traceWet`); the hair's shells and cards (operator/hairGroom.js) are wet per vertex, clumping, darker, swinging less and
  drying from the roots, stained and sandy (the fur chunk's `furWetL`). Clear **glasses** are face gear now
  (ai/agentKit.js FACEGEAR `glasses`, drawn by operator/kitGear.js where the sunglasses are, `traceGlass`: the hard layer
  on them). The middle distance: a stain as a region's tint (bodyWeather's `stain`, uWxS); far: nothing new.
- **By the LOD and the quality (render/traceFx.js).** The nearest figures get maps (`traceTiers`: near within
  `traceNear`, at most `traceMax`; a close-up always), of `traceN` texels a side (render/quality.js: ultra 128 / 12 m /
  8, high 128 / 8 m / 6, medium 64 / 5 m / 3, low 32 / 3 m / 2, lowest none). Fed by throws queued on a figure
  (`e.splats`), rain, wading, mud and sand underfoot; drips fall from where runs leave him. A figure going off folds his
  map into his masks and his map is freed.
- **The Splat tool.** The Rig workbench's Hit it section has a Splat row: a fluid or a preset throw, how much, how wide,
  paint's colour, Throw (or a click on him), time × (0, 1, 10, 60), Reset; a readout of what is on him where. The
  assistant's `splat` tool (the body group) does the same and returns the readout.
- **The wine in the face (the user's acceptance case).** Example scene `wineInFace` (a man in clear glasses and a shirt,
  the throw replayed every 40 s, washed clean first: models/portrait.js `splat`, `glasses`); test/wineInFace.test.js
  checks the fringe wet, beads on the lenses with nothing soaked in, drips off the glasses, red runs below the chin, the
  shirt's stain spreading and drying darker, the region tint.
- **Third pass: objects' cloth, the Splat tool on objects, snow and frizz.** sim/surfaceTrace.js: the same map on an
  object's own texture space (one layer block: cloth, hard, skin or fur) — `gridLayout` over a hanging cloth's grid
  (sim/lines.js nets: sails, tents, awnings, flags, banners, the wash), `meshLayout` from a mesh's uv (its seams joined
  where they meet on the surface; a uv laid over itself counted: `overlap`), `relink` by which way is down now (a
  sheet's run follows its shape; nothing lower: off a sheet's edge a drip, inside it a pool), rain and snow on whichever
  side of a sheet faces them, `wetMass` (a cloth's points heavier by their wet × its soak: CLOTH_SOAK; given back dry
  when the map goes). operator/surfaceTraceFig.js puts it on a clone of the mesh's material (wet darker, cloth less
  glossy and a hard surface glossier, stains, mud dark wet and pale and cracked caked, sand grains, snow).
  render/surfaceTraceFx.js: the near cloths by the LOD (within twice traceNear, the nearest traceMax + 1; 48 or 64 texels
  a side; none at lowest), fed by their weather (sampleEnv at the sheet: rain, snow, the air's drying), relinked every
  second, `net.splats` thrown at them; the world's cloths (render/ropes.js) and the frigate's sails
  (render/frigateSail.js). **The Splat tool on library objects** (objects/splatTool.js, Physics › Splat it): what
  (every fluid, snow, a bucket, rain for 10 s), how much, how wide, paint's colour, the surface (by its material, or
  hard, cloth, skin, fur), click to throw or at its middle, time × 0 / 1 / 10 / 60, Reset, Off, a readout; a stand-in
  in the object's place shows it (its own uv, or a smart unwrap for the test when its uv is missing or repeats): the
  object itself untouched. On figures: **snow** lying on what faces up (`snow()`, a `snow` fluid: a snowball), sliding
  off what is steep, melting into the wet (skin at once, the rest above freezing), drawn on his hair's strands where it
  lies; **frizz**: hair that dried after a wetting stands up and apart, duller, lying down again in an hour or when wet
  again; the texture one block taller (2N × 5N: the extras, snow and frizz: TRACE_GLSL trX); a **splash** (a wave on
  him, a car through a puddle: bodyWeather's env.splash) thrown at his map from its side; his **coverage looked at again**
  every second (a garment put on after his map: its layer comes, one taken off takes its stains with it: `recover`);
  **mud flaking in patches** (each texel's cake at its own pace).
- Tests: test/traceMap.test.js (the chart round trip and tiles, layers, soak and spread, runs and drips, drying and
  washing, mud and sand, rain and wading, cost and encode, the fold to masks, the LOD tiers, the proxy),
  test/wineInFace.test.js, test/surfaceTrace.test.js (a sheet's runs, soak, drying and stain; rain on either side, a
  pool, a tilted board's drips; a net's map and its wet mass; a mesh's uv, seams and overlap; snow, frizz, coverage),
  test/surfaceTraceFx.test.js (the material's patch and uploads; the near cloths' maps, mass and freeing).

**Left**: animals' fur and feathers' own maps (their coats take one wet and snow value: render/furGroom.js); the
assistant's `splat` on a library object (the Objects' Splat tool does it by hand); snow drawn on skin and clothes
from the map (their region masks show it); a browser check of the third pass (sheets, the Objects' Splat, frizz and
snow on hair: checked in node only).

## Phase GS — P0 objects: parts and species (`p0Objects`)

Branch `p0Objects`; P0 items of the [features plan](../features-plan.md): FEAT-181 (a model split into parts to prepare it
for rigging) done, FEAT-199 (levels of detail defined up front) done, and FEAT-180 (animal species as presets of the real
groom) done.

- **FEAT-181: from an object to a rigged item to a group** (objects/rigPrep.js, pure; the Objects outliner's Pieces
  and **Rig from its parts**). Separating: **⋔** by a piece splits it into its connected parts (`separatePiece`,
  numbered the way they spread: the frigate's Guns into 36 guns, her Masts and bowsprit into 17 sections, her yards
  and sails each), **Separate plant** a plant of one merged mesh by its shape (`separatePlant`: the trunk followed
  up from the ground slice by slice, each slice's points near the axis of the one below, until its radius passes
  1.45× the median below: the crown; the crown in six fronds by direction, the sectors turned where the fewest
  triangles are cut). The TRELLIS palm (148 726 triangles, one connected surface: its fronds fused, so no frond
  comes apart by connection) gives a trunk of 2 993 faces to 0.51 m and six fronds, in 0.17 s in node, 1.7 s in
  Chrome. What each part is (objects/partPhysics.js `PART_USES`, a piece's `rig.use`, else `useOfPart` by its
  name first, then its role and tags): rigid, pivot, cloth, line, bend, flutter, hang, garment, gear; new roles
  chassis, turret, gun, rudder, yard, line (a spring body), garment (cloth), gear; a **character** kind. The four
  cases: (a) a boat — sails cloth, cords lines, cannons on pivots; (b) a tree — trunk, leaves, fruit; (c) a pirate —
  garments worn, gear held; (d) a car — wheels on pivots, the chassis rigid. **Prepare rig** (`prepareRig`): the
  skeleton (rig/rigSkeleton.js) — a root at its base; chains up what bends with an IK chain (a mast's sections
  stacked); a bone at each pivot by what it is (a wheel about its thinnest way, a turret at its ring about y, a gun at
  its trunnions elevating about the level line across the barrel, a rudder at its fore edge, a yard braced) on the
  part it stands on (the tank's gun on its turret, as the hand-made tank.rig.json has it, about the same axis); a
  bone for each frond from the trunk's tip; cloth pinned to the nearest bone above it (each of the frigate's sails
  to its yard), a line's ends tied; every bone driven by `pose.<bone>` (`jointsPose`); `standingRigging` adds two
  shrouds and a stay a mast. **Save rig file**: GR's format (`rigFileOfObject`: skeleton, joints, parts' rig,
  animations by what it has), kept in this browser (`rigsOfObject` reads kept files too) and downloaded; the Rig's
  Skeleton & IK edits it. **Make group**: the new group kind **Rigged objects** (ai/groups.js: members
  `{ object, rig: 'file#rig', count }`, placed in their formation's slots as `imported` objects by
  `groupVehicles`; the spacing up to 200 m for them). Examples: public/examples/rigs/palm-tree.rig.json (the palm's,
  11 bones) and the **Palm grove** group (five palms). Nothing of it runs each frame.
- Tests: test/rigPrep.test.js (the uses of the four cases; a car of one region separated into five; the palm by its
  shape; **the acceptance**: the palm through the Objects panel's buttons — Separate plant, a use per piece, Prepare
  rig, Save rig file, the skeleton edited (a bone's limits, a bone added, an IK chain) and back as joints that the
  drivers compile and pose, Make group, the group's three palms placed; the tank: turret about y, gun on it about z
  as tank.rig.json; the frigate: 36 guns each a pivot that elevates, her sails cloth pinned to yards, her flags cloth,
  her rudder, 9 shrouds and stays tied to bones, the masts' IK, the file laid over by `withRigEdits`, a squadron
  spaced by her length; the group kind; the palm's example file); test/groups.test.js (fourteen presets).
  objects, objectsPanel, assistantObjects, libraryFiles, rigFiles, rigWorkbench, materials green; objectMotion's two
  failures are as they were before (FEAT-165's mapping by a rule and painted weights). In Chrome
  (ropes-work/p0obj-rig.mjs): the palm, the tank and the frigate taken through the buttons (the frigate: 86 bones,
  47 pivots, 12 cloth, 9 lines, 13 IK chains), the three files kept and listed in the Rig, a scene (dunes) loaded;
  no page errors.

- **FEAT-199: levels of detail defined up front** (objects/lod.js, objects/lodMake.js, objects/library.js; the
  Objects outliner's **Levels** and the LOD tab). Each level keeps its recipe in the entry and the file: `method`
  (`LOD_METHODS`: decimate { ratio of the level it is made from }, quad remesh { faces }, voxel remesh { voxel } —
  none given: about 40 % of the faces it is made from —, billboard { planes: crossed cards }, hand-made, an imported
  file), `params`, `from`, `drop` (connected bits under this share of its size dropped), `materials` (at most this many,
  the rest merged into the nearest in colour), `locked`, `stale`; an older entry reads as decimate at its old ratios
  (`normalizeLodSpec`). `saveLod` makes the levels by their recipes, `remakeLod` after an edit of the full mesh (the
  unlocked made again, the locked kept and marked stale: the panel's `invalidateLod` no longer drops them; the remake
  runs a moment after the save, not while it is being changed), `saveLevelMesh` a level edited by hand (locked),
  `importLevelFile` one from a file, `setLevelRecipe` one recipe changed. The outliner's Levels node: LOD 0 (full),
  LOD 1, …, each its faces, method, screen size, an eye (shown on the stage) and a lock; picked, a level is the mesh
  being edited (its own undo; saved to its file). The LOD tab: method, source, parameters, dropped bits, materials,
  lock, screen size, Edit it, Import a file…, + Level, Make again. The library objects' levels are code
  (objects/exampleLevels.js): the oak and the poplar (decimate 40 %, then 30 % of that with bits dropped and four
  materials, then cards) and the village house (two decimated levels); `node scripts/codeObjects.mjs --check` checks
  their files. **Size**: the three add 1.1 MB; DEFAULT_LEVELS for all 285 example objects would add about 33 MB to
  their 74 MB of full meshes (the giant spider 2.0 MB, the motorcycle 1.7 MB), so they are listed a few at a time; the
  ten Poly Haven scans cannot be made in node (their textures need a browser). Fixed on the way: the stage's LOD
  preview read an undefined `store` (no level was ever shown). Nothing of it runs each frame.
- Tests: test/lodRecipes.test.js (old entries and the recipes' limits; the makers: bits dropped, materials merged, a
  billboard; saveLod by recipes, remakeLod after the full mesh grew: the unlocked follow it, the locked one stale and
  its file kept, unlocked again, a voxel recipe; a level by hand and from a .glb; the panel: the Levels node, a level
  edited as the mesh and saved as hand-made, the full mesh's edit remaking LOD 2 and marking LOD 1 stale, a recipe
  changed in the LOD tab, + Level). objectLod, lod, objectsPanel, objects, materials green. In Chrome
  (ropes-work/p0obj-lod.mjs): the oak's four levels listed, the billboard shown by the eye, LOD 1 edited as the mesh
  and back, LOD 2 made a voxel remesh (1 000 faces), LOD 1 locked, the full mesh stretched: LOD 2 and 3 made again,
  LOD 1 stale, in 3.4 s with the save; a scene (dunes) loaded; no page errors.

- **FEAT-180: animal species as presets of the groom** (sim/groomPresets.js; the Groom tab on an animal). Each
  species and coat is a groom in a file, public/examples/grooms/species.groom.json (`fireSim.groomPresets` v1,
  41 presets of 27 species: each region's coat colour at its root and tip, its markings as pattern and patCol; made
  once from the colours the workbench mapped in code, which are gone from it: rig/rigWorkbench.js
  `speciesGroomPreset` reads the file). In Groom on an animal: **Use the preset** (its regions into the groom, to
  brush over), **Save as species preset** (`keepGroomPreset`, this browser) and **Forget**; render/animals.js draws a
  kept preset on every animal of that species and coat without a groom of its own (`groomPresetOf` each frame: two
  map lookups, about 30 ns an animal; the coat re-groomed only when the preset changes), `groomPresetsFile` writes
  the project's file with the kept ones over it. scripts/scenes.mjs knows public/examples/grooms/ (hand-written,
  like rigs/).
- Tests: test/groomPresets.test.js (the file: every species and coat, its markings; the workbench reads it; kept,
  read again from storage, forgotten, written as a file; the renderer: a kept preset's stripes on the ginger cat, the
  one with its own groom kept, forgotten back to the coat, no re-groom a frame; Groom's buttons: use, save, forget).
  groomFigure, rigWorkbench, libraryFiles, materials green. In Chrome (ropes-work/p0obj-groom.mjs): the wildlife
  scene, a preset kept for its agouti rabbits: all seven drawn with it (markings stripes), forgotten: back to the
  coat; no page errors.

**Left**: the parts' rig is data the drivers do not play yet (the cloth and line parts are not handed to the cloth
and rope solvers, a placed object's pieces are not moved by its pose: GR's left renderer); a fruit found by shape
on a merged mesh (the palm has none; a fruit is a piece said to hang); the fronds of a fused crown are sectors, not
each frond; a pirate taken through it (the cases are tested by name, the pirate model is FEAT-198's). FEAT-199: the
billboard is plain coloured cards, not a baked impostor picture; the rest of the library's objects have no levels
yet (their size, above); FEAT-199 (e), the same levels for FEAT-197's detail and FEAT-198's small gear. FEAT-180:
the world's animals are drawn by their coat shaders until a preset is kept (the groom's six patterns only come near
the shaders' markings, a tiger's, a zebra's: a preset for every species drawn by default wants that look matched
first); the hoofed beasts, the fox, the apes and monkeys have no groom yet (their coats in render/beasts.js and
render/apes.js); a species as a rigged object example is not made; the kept presets are this browser's until
written into the file.

- **Second pass** (after the first close-ups): cloth wicks without making water (down most, across less, up least),
  soaks till full and lets the rest run on down in streaks (a texel's hold varies by its column: channels), the pigment
  carried with the water, a darker edge left; a drop falling off him lands on what is below (the chin's onto the collar
  and shirt front) and runs on, drawn in its fluid's colour; high quality's maps 128 a side, only the changed rows
  uploaded (two steps before a frame add their rows; a whole upload waiting stays whole), a Reset writing only what had
  something on it; the lookups warped by a coherent noise (no texel blocks); hair and beard read the skin under them
  (the forehead's wine wets the fringe, the chin's the beard), wet hair hangs more, a stain shows on dark hair, the
  beard covered by his groom; mud on cloth a pale crust once dry, coarser and brighter sand grains; the wine throw
  square to his face. The Rig's Splat run in the browser (blood, mud and sand on the Foot soldier: hits, the readout,
  the map uploaded).

**Left**: see the phase's own list above (third pass: objects' cloth, the Objects' Splat, snow, frizz and coverage done).

## Phase GV — Forces from a rig's animation (`rigForces`)

Branch `rigForces`: where an animation pushes on something, its rig file says so and the physics handles it, instead
of each creature or machine coding its push by hand. [Features plan](../features-plan.md): FEAT-201 in progress (P0).
The API: [physics-and-sound.md](../../engine/physics-and-sound.md#forces-from-a-rigs-animation-simrigforcesjs-plan3-gv-feat-201).

- **The format** (a rig of a `fireSim.rigEvents` v1 file): `contacts` (on a bone, a hit zone or a joint, `u` along a
  chain, an offset; a shape: box, sphere, disc, capsule, patch; its area, else its shape's face; the mass behind a
  strike, its friction, its stuff; scaled with the rig) and `forces` (per clip: push, pull and grip tracks keyed t:N in
  a direction; strikes keyed t:m/s, the moment each lands; a ram, the rig's own body at its speed and the share of it
  that goes into what it meets; a joint motor at keyed rad/s with its maximum torque at its arm, and the parts it
  swings). `contacts` and `forces` are among the editor's keys (`RIG_EDIT_KEYS`): saved with the file.
- **The engine** (sim/rigForces.js, pure): compiled once (typed keys, the contacts at the rig's scale), sampled each
  step into kept samples (nothing allocated), the pressure the force over the contact's area; the other body answers
  by its mass and friction (held within μN, slid, lifted), a stuff by its crushing strength, a motor against its load
  (stalled when the load's torque is over its maximum: an arm is held back by a heavy container), a strike through
  the one impact model (ballistics.js `resolveImpact`); `stepRigForces` poses each contact, finds what it touches and
  applies the answer through the caller's world. Measured: 2.6 µs a step for a 24-track clip (0.1 µs a track).
  Where it lands in the simulation (sim/rigForceSinks.js): `rigRam`, one `ramStructure` over the contact's face (the
  destruction of DC), and `rigBlow`, a blow through the anatomy (`flungHit`) by the contact's mass.
- **The Rig**: Hit it › Forces plays a force clip against a test object (a crate, a container, a man, a brick wall,
  a steel plate: rig/rigForcesBench.js), the arrows on the stage at the contacts (their length the force, their colour
  the pressure: rig/rigBench.js `drawForces`), the object moved by its answer, each force, its pressure and the
  answer read out; the contacts and the clip's tracks edited there and saved into the rig file. The Rig's human has a
  rig file now (fighter.rig.json; merged into human.rig.json with GU's attach points: one file for the human figure).
- **Moved onto the files**: the dragon's walls (ai/dragonWalls.js: its chest's charge, its belly's slam, its tail's
  sweep — a motor at its root swinging six contacts — and the kg behind a blow on a man, from dragon.rig.json; the
  physical constants gone from the code) and the close combat's strikes and kicks (sim/closeCombat.js `landClose`: each
  blow by its limb's contact in fighter.rig.json (now human.rig.json), the hand-coded masses gone; the file's strike clips carry each move's
  moment and speed, checked against the martial arts' tables). Tests: test/rigForces.test.js, against
  test/fixtures/rigForcesGolden.json recorded from the old code in the same scenes (a charge through a garden wall, one
  stopped by a metre of concrete, a sweep with two men, three slams, 18 strikes and kicks: what broke, the cracks, the
  hurt, the injuries with their kN): the same.

**The flyers' lift** (FEAT-179 with FEAT-201, 2026-12-22): a `lift` track kind (`FORCE_KINDS`) and a `flight` block in
the rig files of the dragon (each wing 11.5 m², a wingbeat 0.6 → 1.9 → 0.25 of its half-weight; 3000 kg × k³, up to
1.4 × its weight, a line held against 20 m/s), the phoenix (7 kg, up to 2 ×, 12 m/s) and the helicopter (`heli`: the
rotor's disc, its own load's mass, up to 1.5 ×, 21 m/s, × its rotor's speed²). sim/flightEnv.js (pure) plays the clip by
the flyer's own beat's phase and moves it by the environment's drift: its lift against the gravity and the air, the wind
with its gusts, the steady force, a push, a hit, a tow, the drag, its flight answering within its authority, its feet's
friction on the ground, the stage's edge. rig/flyerEnv.js gives the bench each stage's point, ground, phase and power
and moves it in its own simulation (rig/rigBench.js `stepFlight`, `flightForces` for View › Forces; the readout says
how it flies). Their world code is not touched. test/flightEnv.test.js (7: the files, the beat, calm and heavy, the
wind, a push / space / a tow, the ground, the three stages stepped beside their untouched twins); in headless Edge the
dragon, the phoenix and the helicopter on the Rig: held in calm air, blown off by a storm, sinking under 25 m/s²,
shoved by a push, their lift arrows drawn.

**Left** (by their domains, on this mechanism): the kraken's grip and pull (sim/kraken.js, `filesShips`; done in GW), the cranes'
and carriers' lifts (harbour/terminal.js, `filesProps`), a vehicle's push (`filesVehicles`); the martial arts' speeds
read from the file by the AI (they are checked against it now); a contact's pressure as a tear load on sails, cloth
and skins (GN, FF).

## Phase GU — Worn gear as the library's objects (`wornGear`)

Branch `wornGear`; [features plan](../features-plan.md): FEAT-198 in progress (P0). What a figure wears on his head and
face and his small things are 📦 library objects, one copy: an edit in Objects is what he wears.

- **Attach points in the human's rig file** (public/examples/rigs/human.rig.json `rigs.human.attach`; rig/attachPoints.js,
  rig/rigFiles.js: the bench item `human`, `attach` one of `RIG_EDIT_KEYS`). Head, eyes, face, ears, neck, chest, back,
  belt, hips, each wrist, hand and finger, thighs, feet: a bone of operator/rig.js (or the sculpted head's frame
  `headFrame`, so glasses sit on a woman's or a child's face), an offset and a turn. The workbench's Skeleton & IK lists
  them for the human (bone, offset, turn): an edit moves what every figure wears there at once (stage `onAttach` →
  kitGear `useAttachPoints`) and 💾 Save the rig file keeps it.
- **Kit items name library objects** (ai/agentKit.js `KIT_OBJECTS`, `kitObject`): the hat, cap and nasal helm (their
  recipes moved from kitGear's primitives into src/objects/kit/headgear.js, in the head point's frame, with a decimated
  level: objects/exampleLevels.js), clear, sun and reading glasses at the eyes, a watch at the left wrist, rings at the
  fingers, a necklace at the neck, earrings at the ears (src/objects/kit/worn.js; written into public/library/objects/ by
  scripts/codeObjects.mjs). operator/wornObjects.js reads the library's file (the level asked; the code recipe while it
  loads) and tells when a new revision comes; operator/kitGear.js `wearObject` puts it at its point (`pointMatrix`),
  merged by material with the rest and skinned into one mesh per material per figure (`skinMerge`), those buffers
  shared by figures dressed alike (`SHARED`: kit, head frame, revisions, points). kitLadder (small things at the close
  and near rungs) and kitCover (a helm hides a hat) as they were. `gear.worn`: any object at any point (`normalizeWorn`,
  up to 8).
- **The sunglasses out of the sculpted head** (operator/sculpt.js): the soldier's eyes his own; his head marked
  `soldierFace` wears kit/headgear/sunglasses by default (`wearDefaultFace`), *None* in the kit's Face leaves him bare-faced.
  The clear glasses still read the traces (`traceGlass`, FEAT-197: test/wineInFace.test.js green).
- **Wearing any object in the Rig**: an object of the Rig's Objects list dragged onto a man (or 🧥 Wear) asks the point
  (the nearest to the drop, else its `worn:` tag's) and goes into his kit (rig/stage.js `chooseWornPoint`,
  `wearObjectOn`); the Agent tab's Kit › Worn objects lists them (point, ✕) and adds any.
- **Weight and protection from the parts** (`objectStats`: mass from the parts' material and volume, `solidMass`; a head
  object's metal armour parts set `m.headStop`, read by sim/wounds.js `headPen`; glasses `m.eyesShielded`), the tables
  the defaults.
- Tests: test/wornGear.test.js (the points and their file, the objects in the library and the lens in the trace
  proxy, compact gear and stats, placement and ladder and shared buffers, worn objects saved and read back, the hat's
  edit re-worn, the default sunglasses, a point moved in the workbench), faceAnim (the soldier's head with eyes), agentKit,
  loadout, wineInFace, traceMap, rigFiles, rigWorkbench, kitObjects, soldierKit, faceSculpt, projectLibrary, materials,
  drawCalls, libraryFiles green.

- **Cost** (measured before and after on the same machine: a count in node of a figure's kit meshes by rung, and
  Chrome at medium). A soldier with no gear: +2 draw calls at the close and near rungs (the sunglasses' frame and lens,
  once in his sculpt), none farther. A figure in a hat, glasses, a watch, a ring, a necklace and earrings: 11 near
  (each object's materials: before, 5 for what the tables drew), **2 beyond the near rung** (the hat's level; before
  3); four figures dressed alike share their buffers (11 geometries for four, before 20), dressing one more 5.6 ms
  (before 10.5; the first of a kind 39 ms, the objects built once). windowEntry (the squad) in Chrome: the frame's GPU
  16.8 ms (before 16.6), CPU 17.9 (18.0), draw calls up to 480 (480); near the squad 376 calls (373), GPU 55.8 ms
  (59.2). faceGallery (portraits to the far crowd): GPU 288 ms against 279 in headless Chrome (its frame is the
  hair's and faces' and was not changed here), calls up to 214 (195: the first run caught the figures still swapping).

**Done next** (`wornGear`, part 2): the **shields** (kit/shields/*: their face painted with his device or colour, the
rim his kit's metal, at the hand; `SHIELD_OBJECTS`), the **armour layers** (ai/agentKit.js `KIT_OBJECTS.armour`:
kit/armour/gambeson, -mail with its coif, -lamellar, -breastplate, -plate-arms, -plate-legs), the **great helm**
(kit/headgear/great-helm at the head), the **gas mask** (kit/headgear/gas-mask at the face, the soldier's `setMask`
too: kitGear.js `pointObject`), the **belt, harness and chalk bag** (kit/garments/belt, kit/tools/harness,
-chalk-bag) are library objects worn by `wearObject`, one copy. The armour is **fitted**: an entry worn `at: 'body'`
whose pieces are named `"<label> @<bone>"` (bind space; `@headFrame` the head's frame) and `" (small)"` for the
close rungs only (`wornPiece`); the kit dresses it at wear time (`armourDress`: the mail's rings, the quilt, the
lamellae, the plates his metal), the coif off under a helm, the gambeson's thickness kept. Their files baked from the
old code, so he looks as before: test/kitWornObjects.test.js compares every piece's bounds and triangles with the
old code's (test/kitWornGolden.json: 54 pieces, equal), an edit of the breastplate in Objects re-dresses the wearer,
and a real figure's pieces are skinned to his bones and shared. **Left**: cloaks, mantles, surcoats, tabards and
hoods (pattern cloth, `clothPiece`: FEAT-204's garment fit could take library cloaks), the military helmet (the
soldier's sculpt), the balaclava, carnival and ritual masks, riding, climbing and sandal footwear, the scabbard, the
crutch, the banner's cloth and the crossbow's string are still code; the aspis's iron rim boss is the file's; the
looks' jewellery (operator/rig.js `jewelMeshes`) still apart from the worn rings and necklace; worn objects are rigid on
one bone (a necklace does not drape, a hat is not fitted to the hair); the cap's tint by the over-garment's colour and
the nasal helm's metal colour are the objects' own colours now; the crowd's far look (render/crowdFigures.js `kitLook`)
reads the kit's tables, not the objects.

## Phase GZ — Buildings, props, trees and machines from their files (`filesProps`)

Branch `filesProps`; FEAT-200 (P0, the files are the source) for this domain, in progress.

- **The files read by the world** (render/fileModels.js): `fileModel(id)` reads an object of the 📦 library
  (public/library/objects/<id>/: entry.json, object.glb, its levels) once, its .glb (objects/glb.js' form: one mesh, a
  primitive a region) read as plain arrays without three.js' loader, so node (tests, scripts) reads it as the browser
  does; `pieceGeometry(model, pieces, { level, at, only, except })` one geometry of its pieces in their colours per
  vertex, about a joint's origin, a region a level dropped (the turbine's thin rotor at lod2) taken from the level
  before; `cachedPieceGeometry` shared by every drawing; `levelFor`.
- **Moved to their files**: the terminal's **STS crane** (Portal + Boom as the instanced portal, Trolley about its
  joint) and **straddle carrier** (Frame + Cab) in render/terminal.js: the same three instanced meshes, posed by
  cranes.rig.json's joints as before; the rig gives each machine's `origin` (its own origin, between its rails, in its
  object's frame). The camp's **wind turbine** (render/campPower.js): Tower, Nacelle on the entry's yaw pivot, Rotor
  on its rotor pivot, at the drawing's level of detail (the file's lod1 and lod2, shared), scaled to the hub height;
  its foundation the sim's voxels. The camp's **radio mast**: the file's Mast piece, its red region the beacon that
  blinks. Deleted: models/port.js' `bare` variants and the prims geometry builder of render/terminal.js, the turbine's
  blades, nacelle and tower built in code, the mast's lattice of struts, and their bake recipes (objects/bakedModels.js);
  their copies in public/examples/objects (the library folder is the source; still in 📦 Objects).
- **The check checks files** (objects/fileCheck.js, scripts/codeObjects.mjs `--check`): an object no code makes is
  checked as a file — its entry reads and is its folder's, its files are there, its main file a mesh, its pieces'
  regions real, its rig's pivots move pieces or parts it has, each level's file a mesh, it is in the index; the write
  leaves it as it is. Now 288 objects match their code and 6 are files.
- **Costs** (headless Chrome, medium quality, 1280×720; before = plan-humans-world at 23330387):
- **harbour**, the same page with the old and the new drawing code swapped in (one session): 199 draw calls both;
    the terminal's triangles 5 856 → 6 660 (the file's crane 848 triangles a crane against the prims' 568; the
    trolley 24 against 36: its cab's glass pane is not in the file); 1.509 → 1.510 M triangles a frame. The bench
    runs (load, then 240 frames) varied more between sessions than between the codes: before 38.9 s load, 199
    calls, 66.5 ms median frame (the machine shared with other agents); after 40.9 / 42.7 s, 171 calls, 50.3 /
    66.6 ms. The files add two fetches (the crane's and the carrier's, 0.3 MB with their levels).
  - **campIsland**: 854 → 848 draw calls (the turbine 9 meshes → 3, its mast's struts one mesh as before + the
    beacon), 2.111 M triangles both; frame median 133.1 → 116.6 ms, load 80.1 → 89.3 / 77.3 s (the machine's load
    swings it more than this). Far off, the turbine at lod2 is 104 triangles (the old one kept ~510 till level 2 hid
    its door and vane).
  - **windowEntry&mode=objects**: the Objects module opens (the elephant, its levels), no page errors.
  - Node: test/fileModels.test.js reads and makes a crane's geometry in ~12 ms, the turbine's three levels in ~45 ms.
- **The hoists on FEAT-201** (after merging GV): cranes.rig.json's crane has the clips hoistEmpty (2.2 m/s) and
  hoistLoaded (1.2 m/s), the carrier hoist (0.45 m/s), each a motor track on the hoist joint (drum arm 0.5 m,
  maxTorque 368 kN·m: 65 t under the spreader; 221 kN·m: 40 t); harbour/terminal.js hoistSpeed asks answerMotor with
  the box's kg (4 to 28 t, boxKg, drawn from its number, not the terminal's random numbers) and the spreader's: a box
  over it stalls under the hook (hoistStalled). The hand-coded vLoad, vEmpty and carrier hoist speed are gone.
  test/terminalLiftsGolden.mjs recorded an hour of the old code (every minute: the cranes' joints, the carriers'
  hoists and places, the stats); test/terminalLifts.test.js matches it exactly and stalls 80 t boxes.
- Tests: test/fileModels.test.js (read, levels, pieces by region; the crane put in the machine frame by its rig; the
  carrier; the turbine drawn: tower on its plinth, the yaw bearing at the hub, the rotor at lod2, another hub height;
  a broken entry caught), test/slideJoint.test.js and test/bakedObjects.test.js read the carrier and the turbine from
  their files.
- **Small props, the straight swap** (after the merge, the coordinator's order): the crane trolley's glass pane back in
  its file (scripts/objectFileEdit.mjs: a file edited in node as the Objects editor does, its levels remade); the
  **tea cup** (render/tea.js: its porcelain and saucer one shared geometry from props/tea-cup, its tea's surface the
  file's tea region moved by the level); the **loose drum and crate** (render/loose.js: props/containers/loose-drum and
  props/containers/loose-crate, one shared geometry each scaled to the thing's size; the impact lab's box crate still its own
  dentable box); the **security cameras** (render/surveil.js: props/city/cctv's Body, Lens and LED and a Hood region
  added for a hardened one, props/city/cctv-dome's Dome, Base and LED, each at its file's new head pivot, in the code's
  looks: housing or armour, glass, the LED lit); the **designed examples** (objects/examples.js: crate, drum, cone, ball, pot, the five doors, the
  street lamp, the traffic light, the health crate and power cell) are files only now. Their files fixed where the
  code's save had guessed wrong: the street lamp's Hood was fabric tagged light and garment (now steel), the doors'
  leaves cotton (now wood or glass). Their descriptions moved into their entries (`notes`). The Open dialog's
  examples for 📦 Objects now list every object whose file is the source (editor/libraryExamples.js reads them from
  the library), so the crane, the turbine, the mast, the tea cup and the others' camel and palm tree are listed again.
  Now 268 objects match their code and 26 are files. Browser (props): armourRange (its stacked crates and drums),
  heliBattle (the tea cup) and windowEntry&mode=objects load with no page or shader errors. Tests: test/fileModels.test.js (the tea cup, the loose things),
  pieceLights, doorsVehicles, rigPickups and worldEditor read the files (scripts/objectFileEdit.mjs readObjectFile).
- **Lamps, alarms and traffic lights** (after merging plan-humans-world): the flood light's head (render/lamps.js:
  props/lights/flood-light-pole's Head and Lens, put level in the file at a new head pivot: the code aims it), the siren's
  Box and Beacon and the bell's Dome, Box and Beacon (props/city/alarm-siren, props/city/alarm-bell, regions named, head
  pivots), the gate camera from props/city/cctv; their four recipes gone. The city's traffic lights (render/cityLife.js)
  are props/signs/traffic-signal: pole, back board, housing and visors one instanced draw in the file's colours, each of
  its three lamps one instanced draw lit or dim by the junction (the old drawing was a pole and one coloured box),
  facing the cars that come in; its builder in objects/codeObjects.js gone. Now 257 objects match their code and 37
  are files.
- **Costs of the small props** (headless Chrome, medium, 1280×720; one session with the five renderers as they were
  (tea, loose, surveil, lamps, cityLife at their commits' parents), one with the files; the machine shared, its frame
  times swing ±20 % between sessions): draw calls (max a frame) city 832 → 835 (the signal's three lamps), surveilPost
  360 → 383, armourRange 559 → 548, heliBattle 1067 → 1067; GPU median ms city 61.9 → 59.7, surveilPost 25.7 → 27.5,
  armourRange 22.7 → 25.3, heliBattle 35.0 → 33.4; geometries city 538 → 547, surveilPost 763 → 769. Load (wall
  to ready) varied with the machine (city 86.6 → 57.7 s, armourRange 33.6 → 52.0 s). surveilPost loads with no page
  errors (its flood light and beam drawn).

**Left** (why each is not a straight swap): the **trees and plants** are the sim's trees (sim segments that burn,
break and fall, render/trees.js drawing them per segment, batched, swaying, with leaf cards); a file per kind is one
fixed tree, so the swap needs the kind's file to carry its skeleton (bones the sim grows its segments from) and the
renderer to instance the file's levels per kind with per-tree scale and turn — its own phase, measured on the forests
before the tree code goes. The **voxel buildings** (church, temple, mill, smithy, office block, garage, greenhouse,
shed, veranda, deck) are the sim's voxels (models/*.js prims, carved); the file's cells are coarser (0.23 m), so the
sim needs to build from the file's mesh at the world's voxel size first (models/imported.js does it at the file's
cell). The **village and city kits** are parametric (sizes, storeys, seeds): a file is one variant (and the village
house's and cottage's pieces point past their regions: their files need making again). **Furniture** is the sim's
rigid parts (sim/furniture.js), so its files need their parts' physics read by the sim. The **solar park** draws its
panels one instance each (the sim kills them one by one): the file is a whole row. Lamps, CCTV, traffic lights and
the other props: small heads aimed by the sim, next.

## Phase HB — Ragdolls from the rig file (`rigRagdoll`)

Branch `rigRagdoll`: a ragdoll is the rig file's, for any rigged thing, instead of a spec built in code per kind.
[Features plan](../features-plan.md): FEAT-203 in progress (P0). The API:
[physics-and-sound.md](../../engine/physics-and-sound.md#ragdolls-physicsragdolljs-operatorragdolljs).

- **The format**: a rig's `ragdoll` section: per part on one bone its body (capsule `a`, `b`, `radius`; a box plate
  `half`, `center`; a ball), the bone's `rest`, its mass share, its `parent` and the joint to it (ball: `at`, `axis`,
  `cone`, `twist`; hinge: `at`, `axis`, `lower`, `upper`) and `drag` (a plate's area against the air); the section's
  `mass` at k = 1, `ageMass`, friction, damping, `root`; `limbs`, `chains` and `wings` for a pose drawn from points.
  Lengths scale with k, the mass by k³ and age. `ragdoll` is among the editor's keys (`RIG_EDIT_KEYS`).
- **One loader** (physics/ragdoll.js): `ragdollSpec(section, { k, age, lod })`, `rigRagdoll(name, …)` (cached),
  `limpRigs()`; the plates' air drag in `createRagdoll`; `ragdollPose` (a pose drawn from points, in) and
  `Ragdoll.read` (the generic read-back: bones, chains' points and rolls, limbs, wings' fold and droop).
- **Moved**: the dragon's spec (physics/dragonRagdoll.js) into dragon.rig.json, the human's (`humanRagdollSpec`) into
  human.rig.json (a new `ragdoll` key after `events`; the files' other keys untouched, FEAT-201's contacts and forces
  kept), both deleted from the code; ai/dragon.js `goLimp` / `limpPose`, operator/ragdoll.js and sim/bodyRagdoll.js
  read the files. The golden (test/ragdollGolden.mjs, recorded from the old code first): the 9 m dragon shot down
  and killed on the ground, and the man's fall, bit for bit the same (masses, joints, start, crash step, the pose
  after); a 13 m ancient and a 6 m young dragon within 1.6 and 3.4 cm (rolls 0.003 and 0.06 rad): the k-scaled
  numbers' last digit, grown by the contacts. The numbers are kept at full precision in the files: rounded to 12
  digits the 9 m dragon's tail ended 55 cm elsewhere after its crash.
- **Any rigged creature**: horse.rig.json's ragdoll (13 bodies, 500 kg): it falls in a heap, its joints hold, knees and
  hocks bend their way (test/ragdollRig.test.js). The phoenix burns to ash and has none.
- **The Rig**: the ragdoll edited under Physics & environment (each part's body, size, mass share, parent, joint and
  limits; its mass), its bodies and joints' cones and hinge arcs in View › Physics parts (rig/ragdollView.js), and
  🫠 Go limp (the panel's head and the section): the human's bones follow it, the dragon from its spine, head and fold,
  a stand-in by its species' file (the horse).
- **By the LOD**: `lod: 'far'` makes each limb one capsule (the human 7 bodies, not 11; the dragon 18, not 22; the
  horse 9); render/enemies.js gives it to a man who dies beyond 45 m (`RAGDOLLS_FROM_FILES.farLod`).
- **Measured** (node, the same machine, old and new runs interleaved): the dragon's fall 8.5–9.6 ms a physics step
  before, 6.7–8.8 after; 20 men falling 21–51 ms before, 21–33 after (the same bodies: noise of a loaded machine);
  20 men far off 4.4–5.8 ms against 9.0–27 near (about half). Chrome (headless, medium): dragonSiege loads in
  20.5 s, the frame's GPU 29.6 ms standing, 30.5 while the 14 m dragon (22 bodies, 12 986 kg) falls limp, calls up to
  761; windowEntry 24.4 s, GPU 21.5 / 20.6 ms, calls up to 459.

- **The vehicles' and boats' cores (FEAT-203).** src/physics/rigCore.js: a rig's `core` (`coreOfRig`, `needCore`) makes
  the body's shape — `chassis` (the convex hull of the car's voxels: inset, top share, bevels), `hull` (a boat's
  stations and depths, `hullPoints`), `compound` (boxes, capsules, spheres) — its body options (material, damping,
  gravity scale, mass, centre of mass, inertia box, sleep) and its surface (friction, restitution, rolling resistance,
  buoyant). car.rig.json carPlain (and its suspension's hz and zeta), heli.rig.json heliMesh, boats.rig.json's
  defaults; physics/carCore.js, heliCore.js and boatCore.js build from them (`CAR_CORE`, `HELI_CORE`, `BOAT_CORE`): the
  same shapes, masses and inertia as the code's before (test/rigCore.test.js golden).

**Left**: the sim's animals (sim/animals.js) do not yet go limp when
killed (the horse's file is ready; their drawing has no bones to take the ragdoll's); the dragon's LOD (the sim has
no camera); the joints' axes and rest points are edited as numbers, not dragged on the stage.

## Phase GX — The vehicles and aircraft from their files (`filesVehicles`)

Branch `filesVehicles`; the vehicles' and aircraft's domain of FEAT-200 (the files are the source: no models built in
code), and FEAT-176's pivots of the jet out of its mesh code. See [vehicles](../../engine/vehicles.md#drawn-from-their-files-plan3-gx-feat-200).

- **A library object drawn from its files** (render/objectFiles.js): read once (main.js reads every file the
  world's renderers draw from, `drawsFrom`, before a scene opens), each region of the glb its own compact geometry
  shared by every copy (never disposed by one; a crash's dent clones only its own), its look (the render/materials.js
  kind and options the builder drew it with: render/materials.js tags its materials, the bake keeps them, `looks`;
  and the builder's own frame, `frame: 'own'`). `objectModel(id)`: its pivots as nodes nested by their parents, its
  pieces under them, a mesh per region per level made when that level is first wanted, `lodAt` by its size on the
  screen (FEAT-199), a level whose materials were merged drawn whole; a paint tinted from the colour it was made in.
- **The jet** (render/jetMesh.js, public/examples/rigs/jet.rig.json): vehicles/air/jet-detailed re-baked once with its
  flaps, its canopy hinge and its eight rockets as pieces and pivots, then its builder deleted (render/jetMesh.js
  draws the file: 94 lines from 229). The canopy and the flaps are the rig's joints (FEAT-176: the Rig's canopy
  hinge is the file's pivot); its parts, gear, racks, paint and anchors (flame, glow, pilot) the rig file's; the
  flame a code effect. 3504 triangles in 42 regions near (the builder's 3480 in 58 meshes), 1430 and 458 farther.
- **The rocket truck** (rig/rocketTruckMesh.js, rocket-truck.rig.json): vehicles/military/rocket-truck re-baked with its
  looks, the cradle on the turntable, the six tubes as pieces; the tubes drawn in the rig's `emptied` look once
  fired, the flash at its anchor; its levels.
- **The tank** (rig/tankMesh.js, tank.rig.json): vehicles/military/tank (a crude box model in codeObjects.js) replaced by
  the tank the world draws: hull, turret and gun on their pivots, 18 wheels on theirs, the track; its hit zones.
  The running shoes stay an instanced code effect near; farther, the file's still track and no shoes posed.
- **Deleted**: the jet's, the rocket truck's and the tank's builders, codeObjects.js' crude jet, tank, helicopter
  and catapult, their bake recipes. objects/fileObjects.js lists the objects whose files are their source;
  `scripts/codeObjects.mjs --check` checks those as files with the rest no code makes (objects/fileCheck.js, GZ's)
  instead of comparing them with code. objects/vehicleParts.js moved to sim/vehicleGear.js.
- **One reader** (after the merge of GZ): render/objectFiles.js reads through render/fileModels.js `fileModel` (its
  regions' looks added to `readGlbMesh`) and only makes them ready to draw rigged (its regions' geometries, pivots,
  pieces, levels); objects/fileObjects.js keeps the recipes and the examples' copy, its own check folded into
  fileCheck.js.
- **Measured** (Chrome, quality medium, the same machine shared with five other agents; before: the branch point):

  | scene | load s | GPU ms | CPU ms | frame ms (median) | draw calls (most) | programs | geometries |
  |---|---|---|---|---|---|---|---|
  | carrier (16 parked jets, one flying) | 31.6 → 36.3 | 31.1 → 31.1 | 60.4 → 76.9 | 66.6 → 83.2 | 1332 → 1067 | 80 → 80 | 1070 → 279 |
  | armourRange (tanks, the rocket truck) | 45.1 → 45.2 | 24.2 → 21.4 | 78.1 → 56.5 | 83.3 → 66.5 | 614 → 547 | 98 → 98 | 555 → 547 |
  | tankDuel (before at night, after by day) | 73.3 → 50.8 | 67.6 → 54.6 | 129.8 → 99.3 | 133.3 → 100 | 651 → 565 | 98 → 94 | 1038 → 1006 |
  | windowEntry&mode=objects | 23.2 → 9.5 | – | 6.5 → 6.9 | 16.7 → 16.7 | – | 6 → 6 | 2 → 2 |

  The draw calls and the geometries fell where the converted vehicles are (the carrier's jets: 1070 → 279 geometries,
  one shared set a level; −265 draws); the GPU time held or fell. The carrier's CPU and frame times rose in a run that
  shared the machine with an object check of this branch (its GPU time the same); heliBattleCamp (no vehicle of this
  phase) went 149.9 → 166.5 ms in the same load. No page or shader errors (the scenes above and windowEntry&mode=rig).
- **The rams on the forces engine** (FEAT-201, after the merge of GV): the car's ram into a wall and the tank's, at
  speed and its tracks' push through what gives, are vehicle.rig.json's and tank.rig.json's contacts and force clips
  (sim/vehicleForces.js; sim/cars.js `rammed`, sim/tankCrush.js), the same results as the hand-coded numbers in four
  scenes (test/vehicleForcesGolden.mjs recorded them first; test/vehicleForces.test.js). They land through
  sim/rigRam.js `rigRam` (the dragon's path, re-exported by sim/rigForceSinks.js), its own module so sim/cars.js and
  sim/tankCrush.js reach it without the import cycle through sim/flung.js; it passes `skip` (a vehicle's own voxels).
- **The carrier measured again, quietly** (before and after back to back, alternating): before 87.1 / 92.5 / 91.4 ms
  CPU, 83.7 / 99.9 / 99.9 ms frame; after the first conversion 89.5 / 97.5 CPU, 99.9 / 100 frame — a rise of a few ms
  CPU. The cause: render/jetMesh.js `shadeJetPart` walked each part's pieces (every level's meshes) and reset their
  colours every frame for every jet. Now its meshes are found once (again when a level is built) and its materials
  touched only when its damage changes: after 74.0 / 73.3 ms CPU, 83.2 / 83.2 ms frame (GPU 30–32 ms throughout;
  draw calls 1332 → 1067, geometries 1070 → 279).
- **The bake keeps uv and textures**: objects/bakedObjects.js `looks` keeps each mesh's uv and the builder's own
  texture (a DataTexture given as its map; its bump when the same), `bakedTextures` writes it as the region's map (a
  PNG in the glb, its rows turned over for glTF), the look says `map: 'own'` (`bumpMap: 'own'`). The shared reader
  gives a level its `uv` and a region its `image`; render/objectFiles.js decodes it once (`createImageBitmap`) and
  puts it where the look says. objects/glb.js keeps an image once when the same bytes come again (a level's regions
  read back with their own copies: the helicopter's lod1 1.34 MB → 0.62 MB); models/meshTools.js leaves a .glb's
  images out of three.js' loader in node (no image decoder there; the regions' maps are read from the bytes).
- **The helicopter** (render/heliMesh.js, heli.rig.json `heliMesh`): vehicles/air/helicopter-detailed re-baked with its
  looks, uv and the panels' texture (1024 × 512, its bump from it), the main rotor, its four blades (each its flap
  about its own chord), the boom, the tail rotor on it and the two sliding doors as pivots (the doors a slide); the
  stub and torn end as pieces. The rig's joints drive them (`rotorAngle`, `tailAngle`, `droop`, `doors.L/R`,
  FEAT-176); the falling boom and a flying blade are the file with only those pieces shown. The blur discs, the door
  guns and an armed one's weapons stay engine effects. Its levels keep their pieces (no merged materials), so its
  rotors turn and its blades hide at every distance: 15398 triangles in 41 regions near (the builder's 15630 in
  101 meshes, its discs and guns among them), 6045 and 1811 farther. Its builder (the loft, the panels' texture, the parts' shapes, 846 → 354
  lines) and its bake recipe deleted; the quality tier no longer rebuilds it (its detail is its levels).
  heliBattle (four helicopters over the carrier, its jets), before and after back to back on a shared machine: frame
  116.5 → 101.5 ms, CPU 104.3 → 103.3 ms, GPU 35.0 → 36.2 ms, draw calls (most) 1331 → 1067, geometries 1070 → 278,
  load 40.1 → 54.9 s (the machine busy with other agents' browsers: a second pair could not run); no page or shader errors.
  Re-measured alone at the end of GX (its helicopter in both, the train, spaceship and catapult after): GPU 28.8 → 28.7 ms,
  frame 83.4 → 83.5 ms, draw calls (most) 1067 → 1067, geometries 279 → 281, load 34.1 → 33.6 s.
- **The car and the station objects** (vehicles/road/car, buildings/station): their crude builders in codeObjects.js deleted,
  their files the source (objects/fileObjects.js); the car's wheel pivots fixed in its file (each turns its rim and
  tyre: they named a `Wheels` piece it has not, objects/fileCheck.js' warning). The tests that built them
  (partPhysicsBodies, worldEditor, extractedPieces) read the files.
- **The plain car, the jeep, the truck and the cart** (rig/vehicleMeshes.js buildCarMesh, car.rig.json `carPlain`): one
  file, vehicles/road/plain-car, baked once from the builder at models/car.js' defaults with its pieces split out (body,
  glasshouse, roof, seats, fuel tank, bumpers, headlights, tail lights, doors on their hinges, four wheels each a spin in a
  steer, the roof gun MG and HMG, the electric pack), then the builder's boxes deleted. The sizes are the rig's: each piece
  stretched to the car's length and width, the cabin to its height above the belt, the pivots placed along it and kept
  at its sides, the wheels and the gun their own size (against the boxes at 4.2, 4.4 × 1.9 × 1.9, 5.5 × 2.2 × 2 and
  2.8 × 1.6 × 1.1 m: every look's bounds within 4 cm at the jeep's size, the engine block under the bonnet 23 cm off at
  the cart's). Paint, glass, seats and doors as before, the gun now drawn as a gun. A crash's fold divides a file
  region's triangles where the blows reach (render/crashDamage.js `splitLong`): fewer triangles than the boxes' cells.
  Draws: 31 meshes a car (the builder's 47).
- **The luxury SUV** (rig/suvMesh.js, suv.rig.json): vehicles/road/luxury-suv baked once from its builder with its pieces and
  pivots (the four doors, the bonnet and the tailgate on their hinges, each wheel a spin in a steer with its calliper),
  then the loft and the builder deleted (387 → 130 lines); its paint, glass, mirrors and debris the rig's. Against the
  builder: every look's bounds the same (0 mm), the same 24,634 triangles, 47 meshes instead of 120. What comes off it,
  and off a plain car (its bumpers, its headlights), is drawn from the file's pieces (render/objectFiles.js
  `pieceDebris`), no longer a slab of its size. Side by side with the builders' (a page of their own: the four plain cars,
  the jeep with its gun, the SUV with a door and the bonnet open) the same look, but for the jeep's gun (drawn now, not
  a painted box over the roof). Tests: suvParts 6, crashDamage 7, mirrors 7, carSeat 6, bodyRagdoll 8, cars 16, rigParts 6,
  rigStandIn 9, rigFiles 9, oneVehicles 7, inspectVehicles 6.
- **The shaped cars** (render/carShape.js, shaped-cars.rig.json): each family (vehicles/road/sedan at the default car's 4.2 m,
  vehicles/road/suv, vehicles/road/van, vehicles/road/truck) baked once with its looks (the clear-coated paint, vertex coloured paint and
  trim; glass; trim with the seats and dash; head and tail lamps; each wheel a spin in a steer), the builder's coarser
  bodies (`carBody` 1 and 0) kept as its hand-made levels, then the builder deleted (353 → 269 lines, its geometry code
  gone). A car of another size gets its family's file fitted along the family's lines (sim/carShape.js shapeFor, which
  the sim keeps for the winter's panes, the windscreen and the seats). Against the builder at 15 sizes the scenes use:
  0 mm at the file's size; glass within 3 cm (mostly under 5 mm); paint median 0.4–1.8 cm, 95th percentile 2–8 cm,
  the worst points the trucks' raked nose corners (0.2 m); a truck whose front arch would reach behind its cab (the 11 m
  one of scenarios.js) drawn from a long truck's file of its own (vehicles/road/long-truck, 11 m, family `truck`: a family's file
  picked by the order of its lines, then the nearest length; the arches and seats give way where they would cross the
  body's lines): exact at 11 m, 10–12 m within 17 cm, its glass exact; the seats within 2–6 cm (the rear bench of a tall jeep 16 cm). The triangles per tier the same
  (sedan 5,980 / 4,916 / 3,476). Side by side (a page of their own: the four families at scene sizes, a lit and a rimed
  car, a van at tier 1) the same look; the van's cab roof now flush (the builder's showed a notch at the bulkhead).
  Tests: carShape 6, bakedObjects 9, rigFiles 9, officeJump's van cab.
- **Tests**: officeJump 8 (the helicopter from its file), objectFiles (new, 6), vehicleForces (new, 2), oneVehicles 7, carGate 7, rigForces 11, extractedPieces 6, worldEditor 16, propsMerge 3, flight 9, rigParts 6, rigFiles 9, rigPrep 7, military 4, routes 5,
  oneVehicles 7, rigStandIn 9, bakedObjects 9, partPhysicsBodies 6, sceneryPolish 8, rigobjects 7.

- **The motorcycle and the bicycle** (rig/motorcycleMesh.js, motorcycle.rig.json `objects`): vehicles/two-wheel/motorcycle and
  vehicles/two-wheel/bicycle re-baked with their pieces (frame, steering, wheels, stand; the bicycle's cranks and pedals) and pivots,
  each region's look (colour, roughness, metal, mud, clear coat, the lamp's light: `look.bike`) laid into its vertices for
  the bikes' one shared material; rig/bikeKit.js keeps only that material (its parts and shapes deleted). The same
  triangles (motorcycle 62,784 / 50,812 / 17,256) and bounds, the area-weighted looks the same; bikeLook counts
  triangles (the file's welded vertices are fewer).
- **The train** (render/railTrain.js): a car is drawn from its parts' files: the car body (vehicles/rail/train-car-body), a
  cab end (vehicles/rail/train-cab, at the back turned 180°), the pantograph (vehicles/rail/train-pantograph) and the door leaf
  (vehicles/rail/train-door, mirrored for the other leaf and side); a small table in the code (`carLayout`) says which a car
  has and hides the body's gangway or roof units where they stand (for the rig's `layout`, FEAT-206). The files for each
  place in a train (-front, -middle, -pantograph, -back, -back-pantograph) are gone; vehicles/rail/train-car (a car alone) stays.
  Against the builder: the same bounds and draws; triangles +0.4 to 0.7 % (the body's sides cut where a cab meets them);
  the train's files 3.2 MB in all. The railway's textured materials (render/pbr.js) are kept in a file as its
  regions' looks (`look.pbr` and its options; render/objectFiles.js draws them so, shared). Against the builder (1 to 4
  cars, shut and open): every point on the builder's, the same draws (148 for four cars shut, 108 with shadows) and
  triangles (51,400). The destination display and the saloon's lamp stay the code's.
- **The drones**: the camp's quadcopter (render/campPower.js, vehicles/air/drone re-baked with its looks and its status light
  as the piece Light, one material a camp switched with its power) and the operator's kit (operator/rig.js:
  vehicles/air/drone-fpv with its four props on pivots, props/fpv-goggles, props/drone-controller); their builders
  deleted. Bounds the same; the camp 28 draws and 1,862 triangles, as before.
- **The world's catapult** (render/catapult.js): vehicles/siege/catapult-arm (beam, cup and axle, made for a 4 m arm: each
  catapult's beam fitted to its length, its cup moved to its end), vehicles/siege/catapult-bolt (shaft, head and the tow, one
  material lit for all of it) and vehicles/siege/catapult-torch (its flame a glow of the fire's). Against the builder at 2.5, 4
  and 7 m: bounds the same, 28 draws and 1,068 triangles.
- **The city traffic** (render/carBodies.js, render/cityLife.js): vehicles/road/city-sedan, -van and -bus, each its Paint, Glass
  and Detail pieces with their colours in their vertices, drawn instanced as before (the InstancedMeshes get their
  shapes once the files are read); the lofting deleted. Every point on the builder's, the same triangles.
- **Their normals**: a file's normals are split at its crease (35° unless its design says): the builders' rounded
  parts (6–10-sided cylinders, the bolt's tow) came out faceted. Each object here got the crease that best matches the
  builder's normals (61°, the goggles 75°): mean deviation from 4–27° down to 0.6–5°.
- **The spaceship** (render/spaceship.js): drawn from vehicles/air/spaceship over her hidden voxels; her file made on the
  voxels her place makes (objects/boxShell.js at the bake, then deleted with the recipe), each triangle dropped and its
  voxels shown once one of them is gone or charred (a breach, the cable fire). Her doors stay render/doors.js's. Against her voxels (the scene from outside, medium): the frame’s triangles 441k → 245k, draws 140 → 154 before her inside stopped throwing shadows (21 meshes, 7 cast; ~140 now); her file 0.9 MB.
- **The other voxel vehicles**: the car, the motorcycle and bicycle, the tank and the rocket truck are hidden under their
  files already (sim/cars.js restamp, render/cars.js showShaped) and shown as voxels only while they burn or once most of
  them is gone. The catapult's frame and wheels (vehicles/siege/catapult-frame, render/catapult.js; the pile of bolts drawn as bolts)
  is drawn over its hidden voxels the same way (render/voxelShell.js). Left as voxels: the drone camp's bastions, tents,
  desk and pads (a file of its boxes was tried and dropped: the world draws those voxels smoothed and textured at the
  island's voxel size, the boxes looked worse; it waits for modelled bastions and tents), the catapult's brazier
  (models/brazier.js, the props'; its coals are the fire's look) and the railway bridge's concrete deck and abutments (the
  railway's ground; the bridge prop draws the rest). The station is GZ's.

**Left**: the drone camp’s bastions and tents (above: modelled ones wanted); the brazier and the railway bridge’s concrete are the props’ and the railway’s.

## Phase HA — Digits, muscles and the LOD per joint (`rigDetail`)

Branch `rigDetail`: the human's hands, feet and muscles up close, and nothing of them farther off; all of it the rig
file's, so a rig with other digits gets the same. [Features plan](../features-plan.md): FEAT-202 (P0). The API:
[people-and-ai.md](../../engine/people-and-ai.md#digits-muscles-that-work-and-the-lod-per-joint-operatorfiguredetailjs-rigrigdetailjs-plan3-ha-feat-202),
the Rig: [editor-and-tools.md](../../engine/editor-and-tools.md#rig-files-every-items-rig-as-a-file-plan3-gr-feat-171-175-176).

- **The format** (rig/rigDetail.js, pure): a rig's `digits` (joints on a parent bone, an axis, limits, a thumb's or a
  toe's), `chains` (the digits posed together, `whole`: the rung down to which the pose is baked whole), `poses` (a curl
  per digit, or a grip round a radius), `muscles` (the joint, its maximum torque, the bulge's and veins' slots, the
  face's strain) and `bones`, each with a `lod`; in `RIG_EDIT_KEYS`. human.rig.json has them from the sculpted hands
  (scripts/rigDigits.mjs, `--check`): 12 digits, 32 joints, 7 poses, 9 muscles, 22 bones. `poseCurl` maps a pose to
  whatever digits a rig has (tested on a three-fingered, two-thumbed rig and a six-joint tentacle).
- **The figure** (operator/figureDetail.js `detailStep`, from operator/rig.js `update`): close: digit bones made once
  under the hands and feet, his meshes on a shared skin with them (22 + 32 bones), the pose (the rifle's grip, a fist,
  a climber's crimp, `fig.handPose`), the toes bent at the ball on tiptoe, the muscles loaded by the joint torque
  (segments, what the hands carry, the ground, FEAT-201's clip forces, `fig.loads`): `uMus` bulges them
  (operator/jiggleShader.js), `uVn` raises the veins (skinShader.js), FH's lumps harden, the face strains past 0.6.
  Near: the hand pose baked into the hands' mesh once a pose, no bones, nothing a frame. Figure and crowd: nothing.
  The quality's `figureLadder.digits` / `.muscles` only lower it (lowest: the whole pose only; low: no muscle work).
- **The Rig**: View › Forces (arrows with N and pressure, what acts on him now) and View › LOD (bones, digit joints
  and muscles coloured by rung, a legend, the rung from the bench camera's distance or forced: LOD preview);
  Skeleton & IK › Level of detail (each bone's, digit's, chain's, muscle's `lod`, saved in the file); Hit it › Forces'
  arrows labelled. The assistant: `getRigDetail`, `editRigDetail` (setLod, setPose).
- **Cost** (Chrome headless at medium/high on this laptop; "off" is `figureLadder.digits 0, muscles 0` at run time on
  the same build). node: `detailStep` 8.5 µs a figure for the digits, the muscles ~45 µs unthrottled, now stepped 15
  times a second. The Rig, one figure: close 0.61 ms a frame (skinned bones 240, off 176), near 0.037 ms (176 bones:
  the baked hands, no bones added), figure and crowd 0 (132 bones, the low meshes); draw calls and triangles the same
  on and off at every rung. windowEntry (the squad, the game's view): no figure on the close rung, 0 ms, GPU 20.9 ms
  on / 21.3 off, bones 792 both. bodyParade (four on the close rung): 0.95 ms a frame for the four, GPU 221.4 / 221.0
  ms, bones 1248 / 1056. climbGym and dunes: 0 ms (none close), GPU and calls within noise.
- **Checked in the browser**: the rifle grip, fist, point, pinch and open hands, the near rung's baked fist, toes on
  tiptoe (−0.75 rad) and the ground's answer moving to the ball, a 25 kg load in the right hand (biceps 1.0, the neck
  0.85, the face's strain), View › Forces and LOD at close, near (6.7 m) and forced rungs; no page or shader errors.
  Fixed on the way: the Rig holds its frame (dt 0), so the detail settles at once there; a forced rung wins over a
  close-up; the figure's own detail given back when the preview is let go.
- Tests: test/rigDetail.test.js (10), rigFiles, rigWorkbench, bodyDesign, bodyDesignRig, rigForces, faceAnim,
  assistant, qualityTiers, qualityGovernor, peopleDrawn green.

- **A grip on the held thing's mesh** (rig/rigDetail.js `digitPoints`, `solveGrip`, `gripOnMesh`; figureDetail.js
  `heldObject`, `meshGripPose`): the knife in his hand and a carried object close his fingers on their own mesh: its
  points near the palm in the bind frame, each digit from `open` toward `fist`, a bone stopping where its flesh meets
  it and the joints past it wrapping on. Once when it is put in the hand, again only when it moves there; the pose
  `mesh:<s>:<hash>` shared, baked at near. The real knife: 3.7 ms once in Edge headless (a cold page's first ~230 ms:
  the JIT and the page loading), 9 ms in node; the knife now wins his right hand over the rifle's grip.
- **The fingers' contacts** (FEAT-201): a contact with `digits` and `u` acts on their joints; human.rig.json's
  `knucklesR`/`L` (the chain punch's strike track lands on them, 5.7 cm ahead of the wrist; sim/closeCombat.js
  `moveContact` takes a move's own contact) and `gripR`/`L` (μ 0.6, a pad's disc). `gripForces`: the load over the
  friction, the thumb against the fingers, hanging from a crimp the fingers take it all; forcesNow lists each digit's
  grip (internal) where it touches, into the mesh; the forearm works with them (the knife: 4 N a finger, 16 N the thumb).
- Checked in Edge headless (the Rig, ?rigDebug): the knife held on its mesh at close (32 digit joints, 54 bones), grip
  forces in View › Forces' list, the chain punch's three strikes on the knuckles; no page errors. Tests:
  test/rigDetail.test.js (13: + the mesh grip on a handle and a claw, the grip forces, the knife and the knuckles on a
  figure), rigForces (the chain punch's contact).

**Left**: the soldier's feet are in boots (the toes bend inside them: bare feet show it on a barefoot look, the
shaman's); the muscles' bulge shows on bare arms, legs and neck only (under sleeves the cloth hides it); the mesh grip
closes the fingers on what is held where the hand holds it (it does not move the hand or the object to a better hold);
the crowd rung of the Rig's figure is its figure rung (the crowd is drawn by its own owner); other rigs (the creatures',
machines') get the tables when their domains add them (FEAT-208's creatures).

## Phase GW — The ships and the sea from their files (`filesShips`)

Branch `filesShips`, the ships-and-sea domain of [FEAT-200](../features-plan.md) (P0, in progress): no models built in
code; the game draws and moves the 📦 library object and its rig file, the file is what the user edits, and the check
checks the files. Started with the kraken.

- **The kraken from its file.** Its body and eyes are its library object's (public/library/objects/creatures/fantasy/kraken:
  object.glb, lod1.glb, lod2.glb), placed by a new rig file, public/examples/rigs/kraken.rig.json (bundled in
  rig/rigFiles.js): `frame`, where its body's own frame (x its side, y its back, z head to mantle's end, a unit its
  mantle's length) lies in the object; `parts`, the regions that are its body, eyes and arms; `body`, its mantle's
  length, its arms' length and radii, the points of an arm and its mass, which sim/kraken.js `KRAKEN` now reads.
  render/kraken.js `krakenModel()` loads it once for every kraken (render/fileModels.js `fileModel`, the shared loader since the merge of GZ; at first objects/seaFiles.js: in a page its own 📦 library's
  copy when the user edited it there, newer than the project's, else the project's; in node the repository's) and
  finds what the skin's shader reads from the places (aS, aUp, aSkin; each eye's own frame, aEye). Its levels are the
  file's: near object.glb, mid lod1, far lod2 (its eyes dropped there: lod1's kept). Until it is loaded no kraken is
  drawn. Its arms are simulated chains, so their shape stays the simulation's (drawn round its points, sized by the
  rig file's body); the suckers' cups are an instanced detail of the arms.
- **The same look.** The file was baked once more at the film's own detail (its body 72 × 48, its eyes 20: it was
  32 × 24 and 10), then the code was deleted: objects/krakenObject.js, and render/kraken.js's `bodyGeometry`,
  `eyeGeometry`, `bodyPoint`, `PROFILE`, `EYE`. Checked against the deleted code in node: every vertex of the old
  near body found in the file's at 0 m, its aS and aUp the same; in the browser the close-ups match (shots
  ships-before2-kraken-close.png, ships-after2-kraken-close.png in ropes-work/shots).
- **The check checks files.** At first objects/seaFiles.js listed the objects whose files are the source and
  checked them; folded since into GZ's objects/fileCheck.js `checkObjectFiles` (every object of the index no code
  makes), which now also checks a rig file naming the object: its parts' regions in the main file, its frame a
  matrix, its weight the rig file's. objects/seaFiles.js is gone (render/fileModels.js loads, objects/fileCheck.js
  checks), and as GZ did the Open dialog's example copy (public/examples/objects/kraken.object.json) is dropped:
  the library's object is the one.
- **Its grip from its rig file (FEAT-201).** After the merge of GV the kraken's hand-coded forces moved onto
  kraken.rig.json: contacts `sucker` (an arm's grip, its friction), `bulk` (its weight on her rail), `squeeze` (a
  hull arm stoving her planks in); clips `grip` (2 MN), `gripMast` (0.55 MN), `drag` (5 MN): pull tracks with the
  spring's `stiffness` 6e5 N/m and `damping` 0.25; `crush` (the bulk's push rising over 5 s to 1.2 MN, a squeeze
  strike every 2 s ± 0.3); `dragLean` (1.5 MN). sim/kraken.js compiles them once (sim/rigForces.js) and lands them as
  before; KRAKEN lost Tmax, Tmast, k, crackEvery, crushE, crushHole, Tdrag and lean. The old code's results were
  recorded first (test/krakenForcesGolden.mjs → test/fixtures/krakenForcesGolden.json, as rigForcesGolden.mjs does):
  the forces exactly (each cap, the spring, the lean's rise, every squeeze's energy and hole), the frigate's and the
  rowing boat's fights step for step: each on a seeded stream (sim/rng.js `seedRandom(1)` … `restore()`; simRandom()
  is otherwise seeded from Math.random as its module loads, which is why the first recording drifted from run to
  run), re-recorded from the old sim/kraken.js (two runs, the same bytes) and equal to the new code's exactly: every
  25 steps the kraken's state, place and arms' pulls, her roll, the cracks.
- **Ready once its file is in.** main.js `figuresStatus` asks the renderers for their files (render/kraken.js and
  render/cetaceans.js `filesReady(world)`: none in the world, or loaded, or unreadable) through
  render/sceneReady.js `sceneStatus`'s new `files`; a kraken scene's start no longer races its 0.35 MB file.
- **The dolphins and the whale from their files.** Their library objects (creatures/sea/dolphin, creatures/sea/whale) were
  baked once more with each fin a region of its own (Body, Dorsal fin, Flippers, Fluke; Pectoral L, R), then the
  lofting code was deleted: render/cetaceans.js `PROFILES`, `bodyGeometry`, `finGeometry`, `dolphinGeometry`,
  `whaleGeometry`, `humpbackPec` and their helpers (about 280 lines), and objects/bakedObjects.js's `cetacean`
  recipe. A new rig file, public/examples/rigs/cetaceans.rig.json (rigs `dolphin`, `whale`): `frame` (the body's own
  frame, 1 long, nose at +0.5, in the object), `parts` (body, fins, pale fins), `fins` (each fin's shade on its top
  and its underside, its own up `n`, `mirror` for the flippers, the pectorals' place along the body `s`) and
  `pecs` (the whale's pectoral pivots and their rest turn). render/cetaceans.js `cetaceanLook(kind)` reads them and
  finds what the skin's shader reads: aS from the place, aPart from the region, aUp round the body from its rings
  (each ring's axis where it is widest) and on a fin from its points paired across it; a decimated level takes
  level 0's nearest. Against the deleted code: every point of the new near meshes found among the old at 0 m, aS
  and aPart the same, aUp the same on the dolphin's body and on every fin but at 2 + 3 tips (≤ 0.3), the humpback's
  head off by up to 0.19 on 168 points of its knobs (its rings' widest points moved by them). The whale's far
  meshes are now its file's levels (lod1 past 120 m, lod2 past 300 m) instead of a coarser lofting. The Open
  dialog's example copies (dolphin, humpback-whale .object.json and .svg) dropped, as for the kraken.
  Cost (the reef, headless GPU Chrome, medium, before served from the unchanged renderer at plan-humans-world
  f23da5e4, after from this branch, back to back under the other agents' load): 244 → 243 calls, 870 k → 853 k
  triangles, frame median 66.9 → 66.7 ms, the renderer's update 0.1 ms both; load to ready 30.6 → 35.3 s (noise:
  the two files are 0.36 MB together, fetched once, and the scene waits on them). Staged side by side over the
  water, the whale and a dolphin look the same (shots sea-before2-whale-close.png, sea-after2-whale-close.png in
  ropes-work/shots); the whale's fluke tip catches a little more sheen (the baked file's normals: 165 of its fins'
  714 points turn more than 18° from the lofted ones, at their welded edges and tips).

- **The torpedo from its file.** The world's torpedo (render/submarine.js `torpedoGeometry`: the lathe of its body,
  the warhead's ogive, the tail cone, two crossed fins) baked once into vehicles/military/torpedo (regions Body and Fins, its
  hit zones and buoyancy kept), replacing the separate code design that had been the library's (codeObjects.js
  `torpedo`, a warhead, motor and propeller of blocks the world never drew): the library has one torpedo, the one
  the submarines fire and rack. Both builders deleted; it is listed in objects/fileObjects.js FILE_OBJECT_RECIPES
  (its file the source). `torpedoLook` reads it once (centred, faceted as it always was: each triangle its own
  normal) for the running and the racked torpedoes (instanced, the same grey steel, no new material; drawn empty
  till it is in, the scene waiting on it). Checked against the deleted code: its 472 triangles the same, each one's
  normal the same.
  Measured in the submarine scene (before from the main checkout, after from this branch): frame median 33.3 → 33.3 ms, draw calls 173 → 172, triangles 716k → 640k (the drop is not the torpedo, whose 472 triangles are unchanged; the two checkouts differ in other domains' work), load 17.3 → 17.6 s, no page errors. Measured again on one tree (this branch with only render/submarine.js put back as it was before the torpedo's file, then as it is, each run checked to be served from this tree): frame median 33.4 → 33.4 ms, P90 50 → 50 ms, draw calls 172 → 172, triangles 722k → 658k, load 22.9 → 24.2 s (noise), the shots the same. The triangles' drop came again with only that file changed, so it is not the other domains'; the torpedo's own 472 a piece cannot make 64k of it (12 racked, at most 32 running): explained since: the sun's shadow map (below, the submarine).
- **The frigate's golden, before she moves.** test/frigateDrawingGolden.mjs recorded from the old code (two runs, the
  same bytes): GN's sea battle on the seeded stream, every 100 steps each frigate's place, roll and damage (her holes
  and where, marks, water, each sail's tear, each mast's hits), and her drawing's state (shot holes and stove-in
  planks placed on her planking facing out, a sail torn, shot away and mended, a mast lost, draw calls and triangles
  per level). test/frigateDrawingGolden.test.js compares the battle exactly and the drawing by what it does (holes
  within 0.12 m, no more draw calls, no more than a tenth more triangles).
- **The frigate's gun, bower anchor and capstan from their files.** render/frigate.js no longer builds them
  (buildGuns' barrel lathe and carriage, buildAnchors' iron and stock, buildCapstan's drum, whelps, head, hoops,
  cable turns, bars, pawls and rim: deleted, and objects/bakedModels.js's recipes that baked them from it):
  ships/parts/ship-gun, ships/parts/bower-anchor and ships/parts/capstan are their own source (objects/fileObjects.js), read
  once for every frigate (`frigateParts`), each piece in the frame the drawing moves it in, from the files' rigs:
  the barrel about its trunnions (the gun's `elevation` pivot), the carriage under them (the trunnions where the
  layout has them on it, so frigateLayout's guns still place and scale them: WP-2's `layout` untouched), the
  anchor from its ring (a `ring` pivot, re-baked once from the old code for it), the capstan about its axis (re-baked
  once so its iron hoops are a region of their own, not merged into the oak; the pawls and their rim named). The
  barrels, carriages, anchors and stocks stay instanced (the same instance tints, the carriage's paint the file's
  vertex colours); the capstan's drum, hoops and bars three meshes as before (the bars one mesh, its tint the file's);
  the pawls and rim merged with what stands still. Till the files are in the meshes are empty and fitted on the next
  frame (`fitParts`); every material is made with the drawing (meshes made after the files came in drew white in the
  browser: their geometry is swapped onto the drawing's own, the still parts' materials kept across merges); the
  page asks for the files as the module loads; the scene waits for them (render/props.js `filesReady`).
  Checked against the old code drawing both (the old from the main checkout): every triangle in the same place in her
  frame, the same counts (guns 40 608, anchors 1 656, capstan 1 824, what stands still 8 304), the same draw calls
  per level (59, 51, 44); the normals the files' (the library's 35° crease: the muzzle's face and the carriage's
  edges flat where the old lathes smoothed across them). The golden passes (the battle exact; the drawing's holes,
  sails, tears, mast lost, calls and triangles); test/shipLooks.test.js checks the pieces' triangles and frames,
  the late fit and that no material is made late. Shots before and after (the capstan, a gun, the bow anchor, the
  ship from the quay: the same).
  Cost (headless GPU Chrome, medium, before from the main checkout and after from this branch, one after the other
  under the other agents' load): the frigate scene 389 → 397 calls and 1.74 → 1.78 M triangles (its crew and LOD
  vary run to run: 385 to 397 over three after-runs; the drawing itself the same in node), frame median 116.7 →
  116.4 ms, load 38.5 → 36.4 s; the sea battle 149 → 149 calls, 931 955 triangles both, 33.3 → 16.9 ms median, load
  47.2 → 27.1 s (the machine's load). The files fetched: 0.2 MB.
- **Her fittings from their files.** The port lids, the wheel and its stands, the rudder and tiller, the gun deck's
  and the stern's lanterns, the figurehead and the launch on the booms: seven files of the library, each baked once
  from the old code and its builder deleted (render/frigate.js buildGuns' lid, buildHelm, buildLanterns;
  render/frigateHull.js's lion and the launch's shell, strakes, transom, thwarts and oars): ships/parts/port-lid (its
  `hinge` pivot at its head), ships/parts/ship-wheel (`wheel`), ships/parts/rudder (`rudder`, about its stock),
  ships/parts/gun-deck-lantern, ships/parts/stern-lantern (`mount`: its centre; the quarters' smaller lanterns are it scaled,
  its bracket a region laid from the taffrail to each), ships/parts/figurehead (`mount` on the knee of the head) and
  ships/boats/launch (`mount` on its keel at the chocks). The lids, wheel, rudder and lanterns as before
  (instanced lids, the wheel's and rudder's meshes turning on their groups, the lanterns' frames with what stands
  still and their glass one mesh), every material made with the drawing; the lion and the launch's regions parts
  of her hull as they were (they char and burn with the voxels under them; render/frigateDamage.js lifts the launch
  off her booms by its parts' names), `buildFrigateHull(L, seed, P)` given the shapes (none: built without them).
  In a page her drawing is made before the files are in: her hull is built bare and built again with them once
  (FrigateDrawing.rebuildHull, over the same voxels with the bare hull's materials: none made late; the first shots
  after the change showed neither the lion nor the launch, the tests having had the files in before building her).
  The booms and chocks, the lanterns' light and the lion's place stay the layout's. Checked against the old code
  drawing both: the same triangles (lids 1 560, wheel 2 784, rudder 188, glass 200, what stands still 8 304, the
  lion 940, the launch 3 744), every one within a centimetre of where it was (the quarters' lanterns' rods a little
  thinner, scaled with them; their brackets laid again), the same draw calls per level (59, 51, 44). Two things
  differ: the lion's lumps were random by each ship's seed, now every frigate has the file's (seed 1's); the launch's
  thwarts share one tint (they had one each, drawn from the hull's stream, which now draws less: the planks' random
  tints after it are drawn anew, the same spread). The golden passes; test/shipLooks.test.js and
  test/frigateSeaDamage.test.js (the launch off her booms) read the fittings. Cost (the frigate scene, headless GPU
  Chrome, before from the main checkout then after from this branch, each run checked to be served from its own tree):
  load 37.5 → 32.3 s, 384 → 400 calls, 1 770 498 → 1 769 307 triangles, frame median 133 → 150 ms, P90 216 → 200 ms
  (the frame times noise under the machine's load; the calls a few more: the launch's strakes a hull group of their own,
  fine detail, the rest the crew and shadows moving between the two runs); the shots of the capstan, gun, anchor, helm,
  stern lanterns, lion, launch and lids the same.
- **The boats' objects from their files.** The library's rowing boat, motor boat, sailing dinghy and canoe
  (objects/codeObjects.js `boat()`, deleted) and the detailed rowing boat (objects/bakedObjects.js `rowBoatDetailed`,
  deleted) are their files (ships/boats/rowboat, ships/boats/motorboat, ships/boats/sailing-dinghy, ships/boats/canoe,
  ships/boats/rowboat-detailed, since removed as a duplicate: objects/fileObjects.js); the files as the builders last made them (`codeObjects.mjs --check`
  matched them before the builders went), their examples given their levels.
- **The world's boats' fittings from their files** (render/rowBoatMesh.js): the oars, the rowlocks, the outboard, the
  canoe's paddle and the dinghy's mast, boom and tiller are five files (ships/parts/oar with its `rowlock` and `dip` pivots,
  ships/parts/rowlock, ships/parts/outboard-motor with `tilt`, `steer` and `propeller`, ships/parts/canoe-paddle from its `grip`,
  ships/parts/dinghy-spars with `mast`, `boom` and `tiller`), baked once from the old code and its boxes, cylinders and
  tori deleted. Each boat stretches them to its size: the oar laid along the thwarts turned flat and as long as half
  the boat, the outboard's shaft as deep as its transom with the propeller at its foot, the mast and boom to its rig.
  The hull, stripe, strake, transom, floorboards and thwarts stay drawn from the shape the boat floats by
  (sim/buoyancy.js rowBoatHull, thwartsOf): their format goes with the frigate's hull (WP-2 `layout`). The colours are
  the boat's params as before (the per-instance tints on the hull's own materials). A boat drawn before the files are in
  gets them as they come (its meshes and materials made with it), and the scene waits for them (render/floats.js
  `filesReady`). Checked against the old code for every kind and the scenes' odd sizes (rowing boat, 3.4 m with two
  thwarts, motor boat, the 6 m launch, dinghy, canoe): the same triangles (3 459 to 3 671 a boat), every vertex within
  0.7 mm; 1 to 5 fewer meshes a boat (the oar's shaft and blade one, the outboard's shaft and handle one). In the
  browser (Fantasy world, before from the main checkout, after from this branch, each checked to be its own server):
  391 calls (393 before), 1.77 M triangles (1.75 M: the crew and the sea's moving parts), frame P90 166.7 → 166.6 ms;
  the outboard and the oars drawn, none white. Tests: boatKinds 7 (the fittings: drawn as they come, the shaft, the
  mast), inspectVehicles 6 (its oar picked: its file's).
- **The scene's readiness never goes back.** In ?scenario=frigate `sceneReady()` said ready, then not, then ready
  again (a capture taken just after READY read ready:false). Watched every 100 ms from the page's start till 25 s after
  it first said ready (ropes-work/ready-probe.mjs, every material drawn for the first time after that listed): it went
  back five times, each time with new programs compiling (render/asyncCompile.js counts a program in when it is drawn,
  and the scene ready only with none new for 1.5 s). Three causes, three fixes:
  - the meshes drawn empty till their file is in (the frigate's guns, anchors, capstan, wheel, rudder, lanterns; the
    boats' oars, rowlocks, outboard, paddle, spars) were culled by their empty bounds, their programs never drawn: they
    compiled when their shapes came in, after the scene had said it was ready. Now never culled meanwhile
    (render/fileWait.js `waitingForFile`, `unwaiting`), and render/props.js `filesReady` waits for every frigate's parts
    to be fitted (her hull built again with them), not only read;
  - the colossus's stand-in beyond its area (render/proxies.js `statueStandIn`) was made again every few seconds, each
    time with two new materials (rock, ashlar): new programs to asyncCompile, never let go either. Now one pair for
    every stand-in;
  - what is first drawn later (the insects coming out, trees coming into view, a few shader materials) compiles then:
    main.js `sceneReady` now stays ready once it has been for a world (`readyNow`: as it is this moment).
  Before: five drops; after the first two fixes two (the insects, trees and shader materials), none of them the ships'.
- **No geometry stored once per variant** (the user's rule). The library's frigate, pirate frigate and generic ship
  (objects/examples.js, objects/shipObject.js `shipMesh({ nation })`) were one hull and rig three times: the same 9 077
  points (to the last bit), the same 317 772-byte buffer, only the ensign's 768 triangles split otherwise among its
  colours and the pennant's colour (Spain, the pirates, Britain). Kept: ships/ships/frigate; ships/ships/pirate-frigate and
  ships/ships/hull removed (no scene, story or rig used them; the world's frigates take their flags from
  ship/nations.js). The rowing boat was twice too: ships/boats/rowboat-detailed (render/rowBoatMesh.js at its defaults,
  nothing used it, the world draws its boats from their hull and the fitting files) removed; ships/boats/rowboat (rigged,
  the vehicle rigs' boat) kept. Sizes (object.glb and its levels): the frigates 531 260 + 529 516 + 529 416 B →
  531 260 B; the rowing boats 57 756 + 151 368 B → 57 756 B; 1.21 MB less in all. To come back as looks of the one
  frigate when the library has looks for an object (with the train's parts): the other nations' flags (a pattern
  over the ensign's triangles, not a colour per region). The motor boat, dinghy and canoe are the same hull function
  at other sizes and with other fittings (a transomless canoe): kept, ~55-61 KB each.
- **The submarine against her file; the torpedo's triangles explained; the spray's program with the scene's.**
  The 722k → 658k triangles of the torpedo's A/B were not the torpedo: counted per object at the moment the bench
  samples (ropes-work/sub-tris.mjs, every draw of a frame by its object and pass), the code-built torpedo and the
  file's give the same frame, 769 004 triangles both, the torpedoes 944 (two running) and the racked 4 248 (nine).
  What moves the number is the sun's shadow map: on medium it is drawn again at most every second frame
  (quality.js `shadowEvery: 2`, view.js `shadowUpdate`, and not when nothing moved), and a frame that draws it
  draws ~110 000 triangles more (664 257 without it, five seconds on); the bench's mean over 120 frames is
  as much the share of frames that drew the shadow as the scene. The submarine's file (ships/ships/submarine): its
  pivots are where the drawing turns its planes, rudder, screws and hatches, all by one shift (0.075, 5, 0: the bake
  stands her on her keel); its screws were not in it (the bake left out what was named like /crew/, and s-crew is),
  their pivots naming no part: the skip now whole names, the file baked again (object.glb 889 744 → 898 460 B), a test
  that every pivot of the ships' files names a part the file has. (Six props of another domain's, the alarm bell and siren, the two flood lights and the two cameras, have
  pivots naming a piece, not a part: as the format has it, objects/fileCheck.js; the test takes a piece too.) The hull spray's points
  (render/waveSpray.js) are drawn empty, not culled, the first frame they are in the scene: their program compiled
  with the scene's, not at the first spray ~10 s after the scene said ready (test/frigateFx.test.js).
- **The submarine's moving parts from her file.** ships/ships/submarine is now a file of its own (objects/fileObjects.js;
  its bake from the drawing, objects/bakedModels.js `submarine`, deleted: the drawing now reads it). render/submarine.js
  `subParts` takes from it the bow and stern planes, the rudder, the two screws and the three hatches' lids, each
  about its pivot (`pieceGeometry` at the pivot's `at`), and the fixed fins ahead of the stern planes from a stern
  plane's foil (centred, 1.6 m by 0.9 of its span: what foilGeometry made them); `foilGeometry`, `propGeometry` and
  the lids' cylinders deleted. The same pattern as the frigate's fittings: the meshes made empty with their materials
  (none made later), the file asked for as the module loads, the parts fitted when it is in, drawn unculled till then
  (fileWait.js), the scene ready once it is (`SubmarineFx.filesReady`), the shared shapes not disposed with a
  drawing. The same triangles (80 a plane or the rudder, 84 a screw, 72 a lid) and each part's box where the file has
  it to 1 mm (test/shipLooks.test.js). In the browser (submarine scene, medium): ready, no page errors; 660 607
  triangles in a frame without the shadow pass, 780 944 with it (769 004 before, the scene at another moment); the bow
  plane, the hatches, periscopes and ensign as they were. Her bubbles, spray, torpedoes and tracks (first drawn 4 to
  22 s after the scene said ready) are drawn once, empty, their first frame, as the hull spray is (fileWait.js
  `drawnFirstFrame`, which render/waveSpray.js now uses too). Her scene said ready ~3 s in with nothing of hers drawn
  (ropes-work/ready-probe.mjs, what the world had at that moment: no submarines yet): her sim is made from her prop at the
  first step (sub/subWorld.js stepSubs), her drawing the frame after, and before any frame was drawn the programs' idle
  is true; the latch kept that early ready. Now `SubmarineFx.filesReady` waits while a submarine prop has no sim or a
  sim no drawing, and main.js `sceneReady` is not ready before the view has drawn the world twice (`drawn`). Left of her: the hull (170 stations, the holes torpedoes and
  shells make, the water's colour over what is under the sea), the casing, sail and fittings, the tubes' doors, the
  periscopes, her inside and crew, all still this code's; their format with the frigate hull's.
- **WP-2: the frigate's hull lines as offset tables (FEAT-206 R3).** public/examples/rigs/frigate.rig.json (its rig
  `frigate`, the library's ships/ships/frigate) holds her lines as `layout.tables`: stemX and sternX by waterline (0.1 m),
  railY by station (0.1 m), halfBreadth by the share of the way from the stern to the stem (96 stations, closer at the
  ends) and the waterline (0.2 m; closer under 3 m to the keel), to the millimetre; 80 KB, a number row a line.
  ship/frigateLayout.js reads them (rig/rigLayout.js offsetTable) where its formulas were (stemX, sternX, railY,
  halfBreadth; transomShare and sectionShare gone), its ~130 callers as they were. The tables against the formulas:
  the stem and stern to 0.9 mm, the rail to 1.5 mm, the half-breadth at the same share of her length 0.6 mm at the median,
  4.4 mm at p99, 2 cm at most (one corner low on the transom). On a 0.5 m grid 12 of her 21 979 cells change inside or
  out (62 on 0.25 m): enough that the two step-for-step goldens of a sea fight (test/frigateDrawingGolden, GN's battle;
  test/krakenForces, the frigate taken) go another way; they are recorded again from the tables (a commit of their own),
  the drawing's outcome test passing as it was. A copy of a rig file kept in the browser under her name (📦 Objects saves
  a rig for the Frigate object as frigate) is read only if it has her lines, else the shipped file's. In the browser
  (frigate scene, medium): her hull, ports and wales as they were, ready, no page errors.
  The tables changed her library object by millimetres; it is made again (codeObjects) in a commit of its own.
- **WP-2: the submarine's lines as offset tables (FEAT-206 R3).** public/examples/rigs/submarine.rig.json (its rig
  `submarine`, the library's ships/ships/submarine): the outer hull as its beam, top and keel by station (503 stations,
  closer at the ends) and one section shape scaled to them (`section`, by the share of the way from the axis to the top
  or keel; its stations where the drawing's angles fall); the pressure hull's radius, the casing's half-width and
  sheer, the sail's half-width; 34 KB. sub/subLayout.js reads them where its formulas were (outerHalf, outerTop,
  outerBottom, hullFull, pressureR, casingHalf, casingY, sailHalf; new: sectionShare, hullYAt), so her cells and
  tanks, decks and walk boxes go through them; render/submarine.js draws her hull from them. Against the formulas:
  the half-breadth 0.06 mm at the median, 0.5 mm at p99, 6 mm at p999 (a few cm only at the very top and keel edge,
  where the section turns vertical); the drawn hull 0.2 mm at p99, 0.9 mm at most; no cell of hers changes (0 of
  7 888). The same rule as the frigate's for a copy kept in the browser under her name. Her insides stay this code's.
- **The intro's wreck beat (from the kraken's, or after it in the film): fixed.** Not the sails (ENG-133 only
  changed what came before it): sim/hullSpray.js takes each side segment's speed from its last place, so placeShip's
  105 m jump read as a hull going hundreds of m/s, and its slams gave her a 20 m/s blow to leeward in one step. She
  ended 46 m off and never struck. Now a segment moved more than 40 m/s since the last step begins again (any jump:
  a film's, a scene's, a boat put somewhere), and placeShip drops her spray state. She runs onto the strike and
  grounds, and the beat ends wrecked.
  The intro's film reference (test/fixtures/filmScriptRef.json) recorded again for both (the tables and the wreck fix
  each move it by centimetres): the same 40 marks in order, the wreck sooner (end 317.2 -> 312 s).
- **The frigate's flags as looks of her one file (FEAT-200's '<id>#<look>').** The library's ships/ships/frigate: her
  ensign and pennant a part each with its cloth's uv (was: a part per colour, so another flag was other geometry);
  entry.looks { default: spain, variants: spain, britain, france, netherlands, pirates }, each its parts' maps: PNGs of
  hers drawn from ship/nations.js (flag-<nation>-ensign.png 96 by 64, -pennant.png 128 by 8; 98 to 468 B each); her
  default's also in her .glb (the Objects module and a placed frigate show it). objects/shipObject.js frigateObject;
  objects/meshBuild.js carries uv; objects/examples.js keeps a recipe's own files; models/modelLibrary.js keeps
  entry.looks. render/importedModels.js draws 'ships/ships/frigate#britain' with that look's images on those parts
  (where a level has no uv, its colour). objects/fileCheck.js checkObjectLooks (codeObjects --check, every object with
  looks): its default one of them, each look's maps on parts it has, each image a PNG among its files and there.
  object.glb 331 -> 404 KB (her uv), no material added. Not yet: the Objects panel picking a look.

- **The ships at the docks from their files** (after HI put the quay on its file). The frigate's side of it is her
  rig file's: frigate.rig.json layout.points `headLine`, `foreSpring`, `afterSpring`, `sternLine` (where her
  hawsers are made fast on her) and `browHead` (the brow's head on her rail at the entry port), read by
  ship/frigateLayout.js `frigatePoints`. The quay file's `mooring` points name her points (they were coordinates);
  models/docks.js docksPoints resolves them (a mooring's `line`, its `ship` point), docksLayout lays the brow from
  the quay's foot to her browHead (was [shipX − 1.6, 7, shipZ − 4.83] in the code) and frames the hull on the stocks
  on the quay file's new offset table `slipFrames` (each frame's x, heel height, half-breadth and depth: the
  frigate hull's format, where a formula was). docksLayout against the code before it: the same numbers for four
  levels and berths, 8.9e-16 m at most (the frames' heights). The hawsers run from the bollards' mooring points to
  hers (render/shipyardDrawing.js), each a hawser file stretched.
- **The brow, a stage, a hawser and the launch from files.** The brow is one file for any length (the user's rule:
  no geometry per variant): buildings/docks/brow holds its shapes once, each a unit long along its own axis (the
  stringers, a deck plank, a cleat, a stanchion, the upper and lower man-ropes, a step, the steps' side, the
  trestle's leg and cap; render/docks.js browShapes), and render/docks.js `layBrow` lays them to its length (a cleat
  every 0.36 m, a stanchion every ~1.9 m, the steps down inboard, a trestle at the quay's edge). Against the old
  code at four levels and berths (1.25/8, 2/9.5, 0.7/6.8, 3/12): the same 6 parts, 1 132 to 1 436 triangles, every
  vertex within 1.9e-6 m, tints within 5e-5. buildings/docks/stage (made for her gangway: its drop 6.15 m and lead
  in 1.54 m hers; another size is made to it, buildDockPiece), buildings/docks/hawser (a unit long) and the yard's
  launch drawn from theirs (render/shipyardDrawing.js pieceParts): 272, 12 and 332 triangles, the same as the code's
  (vertices within 3e-8 m). The hull on the stocks stays framed and planked in code (render/docks.js slipHull), as
  the frigate's hull is drawn from her tables. Sizes (object.glb): brow 15 KB, stage 17 KB, hawser 2 KB, launch 19 KB.
- **The last baked recipes of this domain are files.** ships/boats/dock-launch is now a file (its recipe left
  objects/bakedObjects.js BAKED_RECIPES; written by scripts/makeBuildingFiles.mjs from models/docksDesign.js, a boat
  of the library still: kind vehicle, its sea physics; its hull drawn only, its faces both ways as made) and the yard
  draws it. The harbour machines' dock sheers were buildings/docks/sheers at 9 m instead of 13: removed as a duplicate, their
  old id an alias of buildings/docks/sheers (public/library/layout.json). models/buildingDesign.js bakeBuilding
  carries a piece's kind and physics.
- **The submarine all from her file.** ships/ships/submarine baked once more from the drawing, a region by the look
  each piece is drawn with: Hull (the 170 stations × 56 over her waterline, with the casing's sides and the sail),
  Bottom, Deck, Holes, Steel, Dark, Brass, Hatch rims, Staff; the tubes' outer doors (`tubeDoor1..5`) and the
  periscopes (`periscope1..2`: tube, head, window) on pivots of their own beside the planes, rudder, screws and
  hatches; her inside (Inside shell, tower, paint, plate, grey, brass, steel, dial, cloth, wood, machine, green, red,
  pipeR, pipeG, black, dark, lampLit). render/submarine.js reads them (subParts: still, inside, scopes, doors; the
  file's frame less its bake's shift, from the bow plane's pivot; normals creased at 50°) and builds none of it:
  buildHullGeometry, buildCasing, buildSail, buildFittings, the inside's shapes, fitting() and Collect deleted
  (~500 lines). The inside is made when first near once her file is in; her lamps' points from her layout; the
  jumping wires' lines, the fins (a stern plane's foil), the ensign's cloth and the reloads as before. Against the
  old code: 102 352 triangles both, every corner within 2.3e-6 m (hull 5 252 + bottom 15 240, inside 79 876 …);
  four fewer draw calls outside (the rims and the staff with the dark fittings), one fewer inside (shell and tower).
  Her damage is her sim's (leaks, flooding, crush; their bubbles drawn by SubmarineFx): the drawing never cut holes
  in her, and the sim is untouched (test/submarine 11 pass). Sizes: object.glb 898 460 → 3 663 868 B, lod1 454 092 →
  1 997 180 B, lod2 71 680 → 523 364 B (her inside is in them now; the page loads her levels with her: 1.4 → 6.2 MB).
- **Measured** (headless GPU Chrome, medium, hk-cost2 means, before from the main checkout at f0aabe43 then after
  from this branch, back to back): submarine calls 159 → 147.7 (quartiles 129/189 → 121/176), triangles 678 618 →
  677 526, GPU 74.1 → 80.4 ms, load 31.7 → 33.5 s; frigate (the docks) calls 392.9 → 358.4, triangles 2.36 M → 1.94 M
  (her crew and LOD move between runs), GPU 111.8 → 85.8 ms, load 156 → 164 s (the machine's load). Loaded in the
  browser (loadcheck): submarine and frigate ready, no page errors, the brow, hawsers and the slip hull drawn.
  Tests, each file alone: docksFiles 5 (2 new), shipyard 10, buildingFiles 4, objectFiles 6, fileModels 11,
  shipLooks 19 (1 new), submarine 11, waterLook 15; codeObjects --check (176 match, 178 files whole), scenes check,
  libraryLayout --check.
**Cost** (headless GPU Chrome, medium, the same machine under the other agents' load, before and after one after the
other): the kraken's own drawing the same, 4 calls and 127 344 → 127 264 triangles near (the file's eyes have no
degenerate pole triangles), its update 0.8 → 1.1 ms (noise: the code that runs a frame is the same); the kraken
scene 161 → 160 calls, frame median 49.7 → 50 ms; krakenStorm 130 → 131 calls, 50 → 67 ms median (the machine's
load: the kraken's own part is unchanged); seaBattle (no kraken) 147 → 146 calls, 33.4 → 33.3 ms. Load to ready:
kraken 31.2 → 18.9 s, krakenStorm 15.8 → 16.1 s, seaBattle 12.5 → 18.7 s (noise of the shared machine; the kraken's
file is 0.35 MB, fetched once). The library: creatures/fantasy/kraken 320 KB → 575 KB (object.glb 347 KB, its levels 163 and
66 KB).

Tests: test/riggedObjects.test.js (the kraken from its file: regions, skin, its rig the one fitted to its vertices,
its tips on its arms; its skin weights), test/kraken.test.js, test/krakenPrey.test.js, test/creatureLooks.test.js,
test/sprayFoam.test.js, test/rigFiles.test.js (kraken.rig.json read and bundled), test/materials.test.js;
test/waterLook.test.js has one failure that is not this branch's (it reads render/view.js's source for the intro's
kept docks).

**Left** (this domain): the frigates and the pirate frigate beyond their gun, anchor and capstan (render/frigate.js,
frigateHull.js, frigateSail.js, frigateDamage.js, models/frigate.js, objects/shipObject.js: the hull's ~4 400
planking and fitting parts lofted on the layout over voxels that char, each bound to its own; the rig's merged spars
and instanced lines, blocks and deadeyes; the sails' cloth; the flags; the hull's format (per-part ranges bound to
voxels) to be decided with WP-2's `layout`; the library's ships/ships/frigate is a separate 9 000-triangle bake of shipObject.js, not what the world draws (375 000)); the row boat, canoe, motor boat, sailing
dinghy and launch (render/rowBoatMesh.js: per-scene sizes and colours, to become a file and its tints), the hull on the stocks (framed and planked in code on the
quay file's table, as the frigate's hull from hers). The submarine's hull, casing, sail, fittings, inside, doors and
periscopes are her file's (above); her crew stays the instanced figures.


## Phase GY — The creatures from their files (`filesCreatures`)

Branch `filesCreatures`; the creatures' part of FEAT-200 (P0: the files are the source, no models built in code), in
progress: the hoofed beasts and the fox done, the rest of the creatures left (below).

- **A creature's figure as a file** (objects/figureFile.js): `figure.glb` beside the 📦 library object, a glTF 2.0
  binary any reader opens — the skeleton as nodes (each bone's rest from its parent), a skinned mesh a variant (its key
  in its extras), every attribute as the renderer reads it (POSITION, NORMAL, COLOR_0, JOINTS_0, WEIGHTS_0 and its own:
  `aHair` → `_AHAIR`, `aPlain` → `_APLAIN`, their three.js names kept), floats as they were (the look the same to the
  bit); an array several variants share written once and read back as one typed array (one upload); the renderer's
  data in the scene's extras (`fireSim.creatureFigure`). Read with no DOM; in node from the project's folder at once,
  in the browser from the 📦 library (a copy the user saved) else the project's folder. `checkFigure`: it reads, its
  default is a variant, every variant's geometries are there, attributes as long as the positions, triangles inside,
  weights summing to 1 on bones of the skeleton.
- **The hoofed beasts and the fox drawn from their files** (render/beasts.js): horse (4 coats × no tack, saddle, a
  knight's barding), red deer and boar (hind, stag or tusker), cattle (3 coats), sheep (2 coats × ewe, ram), the
  fox, the elephant (with or without the howdah): 26 variants in 7 files (`public/library/objects/example-<species>/figure.glb`,
  0.55–1.26 MB each, 5.8 MB in all). The lofting, the coat's painting, the tack and the antlers' building (about
  1 100 lines, and the BODIES tables) are deleted; the materials (the fur in shells, the plain parts) and the posing
  are kept, their look by species from the file (shells, density, roughness, sheen, curl, bump, the legs' fold). Checked
  against the code it replaces before it was deleted: the geometry, the bones, the seats and the poses (walk, graze,
  lie, run) of all 44 variants asked for (a nonsense coat, a cow asked to be saddled: the nearest variant) the same to
  the bit. A variant's geometry is shared by every animal of it as before (each its own skeleton); two draws a beast;
  its levels are its shells, as before.
- **Read when needed**: render/animals.js asks for the figure of every beast species in the world at once and draws an
  animal when its figure has come (a frame or two at the scene's start); the Rig's stand-in, its groom panel and
  objects/creatures.js `creatureMesh` wait for it. A read that failed (a fetch under load) is asked for again after 5 s.
- **The library objects are the beasts the world draws**: creatures/animals/horse … creatures/animals/elephant were bar models written by
  code (codeObjects.js `quadruped` and its seven recipes, deleted); their mesh is now the figure's default variant at
  rest, made once from it (13–20 k triangles; regions by the bone the vertices follow: body, neck, head, legs, tail,
  trunk, and the plain parts), its colours by vertex, the four-legged skeleton fitted to it, pieces, part physics, head,
  body and leg zones, its levels (FEAT-199); the figure listed in its entry and the index, so it goes with the object.
  No code makes them: the library's index has them, and their item examples (public/examples/objects) are
  exported from their files, as GZ's designed examples are.
- **On the shared loader** (after merging GZ): a page reads a figure through render/fileModels.js `fileBytes` (the
  page's 📦 copy when the user edited the object there after the project's was saved, else the project's; node reads
  the disk at once), and `node scripts/codeObjects.mjs --check` checks the beasts as files with objects/fileCheck.js
  `checkObjectFiles`, which now checks a creature's figure.glb too (`checkFigure`): 281 objects match their code, 13
  are files (whole). The branch's own loader (objects/creatureFiles.js) folded in and deleted.
- **The boar's gore on FEAT-201** (after merging GV): its reach (0.9 m ahead at its size), the margin (0.4 m), the harm
  (28), the man's stun (1.2 s) and the zone of a hit on you (legs) were numbers in sim/herds.js; now beasts.rig.json's
  `tusks` contact (a capsule on the head, 30 kg of bone) and its `gore` clip (a strike track), compiled by
  sim/rigForces.js into herds.js `GORE`. test/beastForcesGolden.mjs recorded the old code first (seeded: a boar
  come on at close quarters by you, by you at 1.3 its size, and by a hunter: the charge and gore events, your hits,
  his health 100 → 72 and his stun) into test/fixtures/beastForcesGolden.json; test/beastForces.test.js matches it
  exactly and checks the numbers are the file's. The other beasts have no hand-coded forces (they flee, kick no one).
- **Measured** (Chrome, headless GPU, quality medium, the machine shared with other agents: ropes-work/gy-ab.mjs, the
  pasture scene, 48 animals, the code-built beasts.js and the file-read one in one page, two sessions, each code first once (a page's second run pays: its heap doubles and its load is longer, whichever code):

  | run (session, order)     | load   | frame median / p90 | CPU median | GPU median | draw calls max | geometries | heap    |
  |--------------------------|--------|--------------------|------------|------------|----------------|------------|---------|
  | code, 1st (old → new)    | 92.7 s | 199.8 / 233.2 ms   | 186.5 ms   | 62.8 ms    | 582            | 792        | 1631 MB |
  | files, 2nd (old → new)   | 158.8 s| 199.9 / 249.8 ms   | 195.1 ms   | 64.7 ms    | 583            | 788        | 3196 MB |
  | files, 1st (new → old)   | 49.5 s | 133.2 / 183.1 ms   | 123.1 ms   | 55.1 ms    | 579            | 808        | 1663 MB |
  | code, 2nd (new → old)    | 74.3 s | 149.9 / 199.7 ms   | 145.8 ms   | 58.9 ms    | 568            | 806        | 3227 MB |

  The draws, the geometries and the heap the same (within a run's noise: the herds' animals in and out of view), the
  frame no worse; every beast drawn (7 horses, 7 deer, 5 cattle, 12 sheep, the elephant, the fox: counted in the
  page); the look the same (shots gy-ab-old-*, gy-ab-new-*). In the page a figure comes in ~94 ms (the sheep's, 744 KB:
  fetched) and is parsed in ~3 ms.
  In node: the 44 variants built in 2 424 ms from code, 102 ms from the files (read and parsed).
- Tests: test/beastFigures.test.js (new: a figure written and read back to the bit, an array shared; every species'
  file whole with its variants and listed in its entry with its levels, checked as files by fileCheck, a broken figure caught; the renderer's geometry the file's, shared
  by a variant, the nearest variant for one it has not; posed finite); test/beastForces.test.js (new, 2); animalsHerds (its step-cost bound once over under the shared machine's load, green on the rerun), rigForces, rigFiles, fileModels, creatureKeys, creatureZones,
  objectCreatures, riggedGlb, rigStandIn, drawCalls, creatureLooks, bakedObjects, materials green. objectMotion's two
  FEAT-165 failures (a plant's mapping, painted weights) are as they were before this branch (rigFit and wind, not
  touched). In Chrome: the pasture and wildlife scenes with no page errors (shots gy-creatures-after-pasture,
  -wildlife); windowEntry&mode=objects opens creatures/animals/horse (13 716 triangles, 7 regions, its rig quadruped, its files object,
  figure, lod1, lod2; its levels 5 485 and 1 637) and creatures/animals/elephant (13 816, 8 regions); the Rig's stand-in horse
  built from its figure (13 716 triangles), no page errors.

### GY, part 2 (`filesCreatures2`): the creatures of parts, one mesh a shape

The user's rule for every conversion: no geometry stored once per variant or position. A breed or a coat is a look
(its materials, its colours), not a copy of the mesh; a separate file only where the shape really differs.

- **A body of parts as a file** (render/partFigures.js): the dogs, the cats, the squirrel, the rabbit and the mouse
  were trees of primitives (ellipsoids, tapered cylinders, cones) built at each animal's size. Their figure.glb (the
  GY figure format, objects/figureFile.js) keeps each part's geometry once at the unit size (a dog's withers of 0.62 m,
  a cat's shoulder, a small one's size 1) and, per variant, its tree in the scene's extras: each node's parent, place
  (× the size), turn, scale, its geometry and material; the materials as what they are (a fur's part, length,
  density, pattern axis and offset; a plain colour; a library material); the figure's handles (body, neck, head, the
  legs' upper and lower parts, the tail's pieces, ears, eyes: the nodes its poses turn) and the numbers the poses read
  (a leg's length × the size). A length that grows with the size is kept as [at 0, per unit] (the fur as long on a
  big dog as on a small one, a squirrel's tail fur growing with it). Geometries the same in two variants are written
  once. Read as the beasts' are (node at once; a page asks for every creature's figure in its world, draws one when
  its figure has come; the scene waits: DogRenderer and AnimalRenderer `filesReady`).
- **The dogs** (render/dogs.js `buildDog`): one figure (creatures/animals/dog-shepherd/figure.glb, 95.5 KB), a variant a breed: the
  shepherd, the Malinois, the husky (its tail curled: the carriage, not the shape) and the grey wolf are one shape, the
  Labrador's drop ear its one part of its own (21 geometries for all five). Drawn at its withers × its size; its coat
  and fur its breed's look (models/dog.js BREEDS). The husky's, Malinois's and wolf's objects deleted from the library (each
  the shepherd's mesh at another scale, 3 969 vertices each); creatures/animals/dog-shepherd and -labrador kept (their shapes).
- **The cats and the small furred ones** (render/animals.js `buildParted`, `PARTS_FIGURES`): creatures/animals/cat/figure.glb
  every cat's (the house cat; the tiger and the leopard one shape, their coats and sizes their own; the lion his mane:
  31 geometries, 134.5 KB), creatures/animals/squirrel (a red one's ear tufts its variant), -rabbit, -mouse; a variant a species
  and coat where the coat changes the shape or its plain parts' colours (a house cat's eyes), and one for a coat it has
  not. The leopard's object deleted (the tiger's shape at 0.65 of its size). Their old ids (the husky's, the Malinois's, the wolf's and
  the leopard's, flat and HC) name the figure and its variant now (layout.json: `creatures/animals/dog-shepherd#husky`,
  `creatures/animals/cat#leopard`; objects/libraryIds.js `objectVariant`): an old save's placed husky opens as a husky
  (render/importedModels.js: the object of a variant built from its figure, objects/creatures.js creatureMesh).
- **Checked against the code it replaces**, before it was deleted: every breed at three sizes in five acts, every cat,
  squirrel, rabbit and mouse in each coat (and a coat it has not) at three sizes in nine acts: every part's every
  vertex where the old code put it within 6e-8 m, its material's colour, fur length, part, scale, density and pattern
  the same, its shadow and its shells.
- **Sizes** (the library's folders, every file): the dogs 1 974 KB (five objects) → 918 KB (two and the figure); the cats
  and small ones 2 014 KB → 1 905 KB (the leopard gone, four figures added: 134.5, 41, 49, 42 KB).
- **The birds and the snakes** (render/animals.js `buildBird`, `buildSnake`, `partsFigureOf`): a figure a species (each
  species' parts their own shape: none of their 142 geometries the same as another's), a variant a coat and sex (a
  cock's comb and sickles, a swallow's streamers); the feathers' look (render/feathers.js plumageOf) by its sex and the
  season, a feather part a description (its part, length [a, b], span, fold). A snake's figure its rings (their topology
  and uv; where they lie written each frame), its eyes and tongue. codeObjects.js `bird` (the crow, gull, pigeon,
  buzzard and eagle's stand-ins) and bakedObjects.js `creature` deleted: those objects are files now. Checked as the
  others: every bird in each coat, male and female, at three sizes in eleven acts, every vertex within 6e-8 m.
  Sizes: the thirteen folders 1 338 KB → 1 914 KB (thirteen figures, 22 to 65 KB, added; no copy to delete).
- **The phoenix** (render/phoenix.js `build`, `PHOENIX_FIGURE`): creatures/fantasy/phoenix/figure.glb (67.8 KB, 27
  geometries): its body, beak, eyes and legs, its 70 feathers of fire (a feather's shape once a length and width,
  each feather its place, turn and seed: the flicker's phase, made by a seeded generator in place of Math.random, the
  file the same each time it is made), the heap of ash a variant. Its light, glow and flames the renderer's.
  codeObjects.js `phoenix` deleted (its object a file). The same as the old build within 5e-10 m in four acts.
- **The parts' sim materials**: a creature's eyes glass (not skin), teeth bone; fur and hide skin (the sim has no fur);
  a bird's feathered parts cotton (they burn as down does), its bare legs skin, its beak, eyes and toes bone.

### GY, part 3 (`filesCreatures3`): the scripts, the giant spider

- **The figure scripts in the repo** (scripts/creatureFigures, its README): the capture, make and compare scripts of
  part 2; an old builder taken from git at the revision before its deletion (`lib.mjs oldModule`), so a figure can be
  made again (the birds', snakes' and phoenix's come out byte for byte) and a reader checked against the old code.
  Found by cmpAnimals: a fur's pattern scale kept as `{ l: [a, b] }` reached the cats' and small ones' fur shader as an
  object (render/partFigures.js `lin` reads it now).
- **The giant spider** (render/giantSpider.js, `SPIDER_FIGURE`): creatures/fantasy/giant-spider/figure.glb (646 KB, 14
  geometries) holds each part once — the carapace, the abdomen, a chelicera, a fang, an eye, each kind of leg segment
  (coxa, femur, tibia, metatarsus; near and far, their aV, aJ, aShell) and the cocoon; in its data the eyes' places and
  the segments' profiles. The renderer instances each segment over the 8 legs and the palps, placed by the sim's IK
  each frame as before; the scene waits for the figure (filesReady). The lofts, the segments' building and
  bakedObjects.js `giantSpider` deleted: its object.glb (4.1 MB, one mesh of 34 leg-segment pieces on pivots: the
  object format merges its pieces, so they cannot be instances there) is a file now. Checked against the old renderer
  (cmpSpider: near, mid and far, fangs shut and open, wrapping, dead, legs moved; 24 poses): every instance's every
  vertex the same to the bit. Its parts' sim materials: the fangs bone, the eyes glass, the rest skin.

### GY, part 4 (`filesCreatures4`): the apes and monkeys as sculpt prims

- **A figure may hold its shape as sculpt prims** (as well as meshes): the masses a mesher melts and meshes
  (render/sculpt.js: ellipsoids and capsules, each its blend, colour, fur, bareness and bone), so a creature sculpted at
  each quality tier's grid keeps one small file, not a mesh a tier and level (~40 MB). Its `data.kind` is 'sculpt',
  `data.bones` the skeleton's names, no geometry; a variant a build: `{ build (its numbers and colours), rest, prims,
  face }`. objects/fileCheck.js `checkSculptPrims` checks one (known prim types, bones among data.bones, every number
  finite; `codeObjects.mjs --check` runs it on every such figure).
- **The apes and monkeys from their files**: creatures/animals/gorilla-silverback/figure.glb (silverback, blackback,
  female, young: 100.8 KB), chimpanzee (chimpanzee, chimpanzeeFemale, chimpanzeeYoung: 77.5 KB), monkey-macaque,
  -capuchin, -langur (24.6, 25.2, 24.6 KB): 252.8 KB in all, written by scripts/creatureFigures/makePrimates.mjs from the
  code that built them. render/apeAnatomy.js and monkeyAnatomy.js keep the skeletons (BONES, BI, MBONES, the tail),
  buildOf and monkeyBuild; BUILDS, MONKEY_BUILDS, the joints, faceJoints and the prims' building (about 330 lines) are
  deleted: restOf, faceOf, primsOf, monkeyRest, monkeyFace, monkeyPrims read the figure's variant (objects/figureCache.js,
  no three.js: the worker imports the anatomy). render/creatureSculpt.js apeSculpt / monkeySculpt take the variant
  (`data`), and sculptClient.js requestSculpt sends it in the worker's message; ApeRenderer and MonkeyRenderer wait for
  the figures (`filesReady`, in main.js sceneReady's files) and draw once they are read. A build opens as an object by
  its variant (render/importedModels.js: `creatures/animals/gorilla-silverback#female`, `creatures/animals/chimpanzee#chimpanzeeYoung`,
  sculpted at the library object's grid; no old ids needed them). bakedObjects.js `primate` and its five recipes deleted:
  their object.glb, levels and entries are files now (code objects 188 made, 132 files).
- **Checked against the code it replaces** (scripts/creatureFigures/cmpPrimates.mjs, the anatomy at 0a7d1c00): all seven
  ape builds and three monkeys at five grids (k 1, 1.6, 2.2, 4.2, 8.4), every array of the sculpt (positions, normals,
  triangles, weights, colours, fur, bareness), the rest and the build's numbers: 67 checks, the same to the bit.
- **Measured** (Chrome, quality medium, the machine shared; ropes-work loadcheck, apeGlade twice a session, the
  sessions interleaved before / after): the load to ready 28, 20, 21, 19 s before (plan-humans-world 0a7d1c00), 19, 14,
  19, 22 s after (median 20.5 → 19 s): no slower. The figures read in the page a few seconds after the world (8 apes of
  8 drawn, their faces on), no page errors; petYard as before.
- **The dog of pieces** ("Dog (feelings)", creatures/animals/dog): codeObjects.js `dogFace` (its MeshBuild boxes and
  ellipsoids) and its recipe deleted: the object is its file (object.glb, lod1, lod2 as they were). The file's mesh read
  back is the builder's to the bit (positions, triangles, regions). objects/fileObjects.js `readObjectDesign(id)` reads an
  object's file as its design mesh (objects/library.js loadDesign over its folder): the Rig's multi-frame overlay
  (rig/overlayPanel.js) reads the dog so (its clips once it is read, `ready()`), and test/pieceAnim.test.js and
  multiFrame.test.js take it from there instead of building it (code objects 187 made, 133 files).
- Tests: apeSculpt (a new one: every build a variant of its figure, the prims checked, a broken one caught, the sculpt
  the data it is given), monkeySculpt, coatLook, apeFace, apes, bakedObjects (the apes and monkeys as files),
  partFigures (an ape's build opened by its variant id), creatureLooks, fileModels, forestCreatures, objectFiles,
  riggedObjects, waterShy, materials, renderCore, projects, libraryLayout green; scenes' "every model builds voxels"
  fails on `light` as on plan-humans-world before this branch.

- **The dragon from its file**: creatures/fantasy/dragon/figure.glb (291.8 KB, 64 geometries; written by
  scripts/creatureFigures/makeDragon.mjs from render/dragon.js at 0a7d1c00, each part captured at k = 1 and 2 so a size
  scales it): the head (its loft, jaw with its two materials, teeth, tongue, gills, brows, nostrils, eyes, horns), the
  four feet, the legs' segments (their length along y kept: the pose stretches them, `ga`), the wings' bones, rays and
  thumb, and the membrane's triangles, uv and shade. The body's fixed data are tables in the figure: the ring's corners,
  belly, uv, shade and lateral line, the throat's glow, the radius and the fins along the spine, the crest's place and
  colour recipe; the colours are made from the palette (PALETTES) at load. render/dragon.js keeps the posing (poseBody,
  poseLeg, poseWing: the CPU tube round the spine each frame) and the materials: taperTube, toothGeometry, loft,
  segmentGeometry, buildHead, buildFoot gone (1152 → 871 lines). render/partFigures.js buildParts: `share` (a geometry
  made once for a build: the teeth), a node's `ga` (the axes its geometry grows on; its normals turned by the scale's
  inverse, as the old segment's cylinder normals were made at its size) and a part of several materials (`m` a list,
  `gr` its groups). DragonRenderer waits for the file (`filesReady`, in main.js sceneReady's files). codeObjects.js
  `dragon` and its recipe deleted: the library object (object.glb, lod1, lod2) is a file (code objects 186 made, 134
  files).
- **Checked against the code it replaces** (scripts/creatureFigures/cmpDragon.mjs): a bronze dragon on the ground
  (k 1) and a koi one in the air (k 0.956), 24 poses stepped by the sim (fire breathed at the 9th): every mesh's world
  vertices, colours, glow, triangles and uv (where a map reads them): worst difference 1.7e-6 m (float32). A tooth's
  corners are compared as a set: earcut's diagonals for its flat sides follow the rounding at the size, and the old koi's
  lower teeth came out short of triangles (area 7.278e-3 for k² × k = 1's 8.108e-3 = 7.404e-3; the figure's keep the
  whole blade). A tooth's and the tongue's uv (no map reads them) are left out.
- **poseBody's time** (node, 4000 calls after 200, three runs each, the machine shared): old 565, 492, 498 µs, new 308,
  438, 487 µs: no slower (the radius and fins a table lookup instead of bodyRadius and its sums).

### GY, part 5 (`filesCreatures5`): the sea's creatures, insects and the human face; their pose numbers in their rig files

- **The fish from their file**: creatures/sea/fish/figure.glb (320 KB; scripts/creatureFigures/makeFish.mjs from
  render/fishLook.js at 0a7d1c00), a variant a species at each quality tier's detail (sardine, snapper, damsel, grouper,
  wrasse × 1.25, 1, 0.8, 0.6, 0.5: 25), each its mesh as drawn (position, normal as computeVertexNormals made it,
  aFish, triangles); the numbers the shapes were lofted from (FISH_LOOKS' `shape`) in its data. fishGeometry,
  fishSection, ringPoint, zOf and the shapes deleted from render/fishLook.js (its colours and looks kept; the mouth's
  line, which the skin draws, a look's number now, `mouthLine`); fishGeometry reads the file (its arrays shared by
  every mesh of a species), null till it is read: SeaLifeRenderer waits (`filesReady`, main.js sceneReady's files) and
  builds once it is. The library object (a temporary bakedObjects recipe, written by codeObjects.mjs, then deleted:
  object.glb 101 KB, lod1 52 KB, lod2 16 KB, the five species side by side) is a file (code objects 186 made, 135 files).
  Checked (scripts/creatureFigures/cmpFish.mjs): every species at every tier's detail and a species it has not,
  positions, aFish, normals and triangles the same to the bit (135 540 numbers), each species' skin shader the same text.
- **Pose numbers in rig files** (the user's approval: a creature's posing stays code, driven each frame by the sim; its
  numbers are its rig file's `tuning`, shown in the Rig workbench's Tuning table, read with `tuned()`, live):
  the fish (public/examples/rigs/fish.rig.json, new, item `fish`, its object creatures/sea/fish): the beat
  (beatBase 1.3 + beatPerLength 0.8 × body lengths a second, at most beatMax 11), how hard (swingBase, swingPerLength,
  swingMax), turnBend, bendRate, rollPerBend, pitchGain, pitchMax, sizeVary, a lone fish's beat and swing, and the
  shader's wave and sway (uniforms now: uFishWave, uFishSway, uFishBend). Golden (scripts/creatureFigures/seaGolden.mjs,
  test/seaPoses.test.js and its fixture): a reef's sea life stepped 40 frames, every mesh's and instance's matrix, aSwim
  and wag the same as the code before (eb394ad9) to the bit.
- **Measured**: reef's load to ready 23, 22 s before (eb394ad9), 24, 21 s after (Chrome, quality medium, the machine
  shared), no page errors; the page draws the five species (450 of 556 fish at medium, 5 draws) once the figure is in
  (a few seconds after the world); frigate as before.
- **The kraken's sucker cup**: creatures/fantasy/kraken/figure.glb (5.4 KB; makeKraken.mjs), the lathe of a rim round a
  hollow with its colours by vertex; read with its object when its look is loaded (krakenModel: `cup`), cupGeometry's
  lathe deleted. Checked (cmpKraken.mjs): position, normal, uv, colour and triangles the same to the bit. Its arms stay a
  tube meshed each frame round the simulation's chains (their length and radius profile are already the rig file's
  body: arm, armR0, armR1): their skin's coordinates are made at the kraken's size from that profile, so a file of them
  would hold one size's (not the same to the bit at another), and the tube's topology is the mesher's.
- **The insects from their file**: creatures/animals/insects (new: object.glb a bee and a fly with their wings, an ant, a
  beetle, life size; lod1, lod2; figure.glb 184 KB, makeInsects.mjs): a geometry a kind (bee, fly, ant, beetle) and the
  wing, as drawn (non-indexed, coloured by vertex). render/insects.js: ellipsoid and the five builders deleted; the
  InsectRenderer builds its instanced meshes from the figure once it is read (`filesReady`, main.js). Checked
  (cmpInsects.mjs): the file's and the drawn meshes' every number the same to the bit (89 676). Code objects 186 made,
  136 files.
- render/animals.js: the unused `ell` and `limb` helpers deleted.
- **The human face of pieces** ("Human face (feelings)", creatures/humans/human-face): codeObjects.js `humanFace` (its
  MeshBuild ellipsoids, blocks and the arm's bar) and its recipe deleted, as the dog's were: the object is its file
  (object.glb, lod1, lod2 as they were). Its mesh read back (readObjectDesign) is the builder's to the bit (positions,
  triangles, regions: 6 194 numbers), its pieces the same (names, materials, roles, regions); the file's regions keep
  the sim materials it was written with. The Rig's multi-frame overlay reads it from its file (test/multiFrame.test.js
  waits for it, `ready()`); pieceAnim takes it from there. Code objects 185 made, 137 files.
- **The converted creatures' pose numbers in rig files** (FEAT-208's narrowing: not the dragon, the snakes or the kraken,
  whose numbers come back with their skinned rigs; only what a rig-driven version still needs: gait duty and stride,
  rates, amplitudes, limits):
  - public/examples/rigs/animals.rig.json (new), four rigs: `parted` (render/animals.js: the cats' and small ones'
    legs' phases, strides, swings and hind folds: was OFFSETS, STRIDE and swingLegs' literals), `bird` (sim/animals.js
    wingbeat: the take-off and landing rates and sweeps), `hoofed` (render/beasts.js: phases, and each gait's duty,
    swing, fold and stride: was GAITS and STRIDE; graze: was GRAZE), `dog` (render/dogs.js: the speeds it walks, trots
    and gallops from, phases, strides, swings, its tail's wag and its wag for joy);
  - primates.rig.json (new): `ape` (render/apePose.js: walk duty, the hind and fore reach, run duty, the head's turn)
    and `monkey` (render/monkeyPose.js: walk and run duty, the head's turn, the body's pitch limits);
  - phoenix.rig.json's phoenix: its head's turn, pitch and how fast it follows;
  - giant-spider.rig.json (new): its gait (stance, where its legs leave the body and its feet go, the reach, the step,
    its speeds and turn); its build and its bite stay sim/giantSpider.js SPIDER's (SPIDER is the tuned table now, those
    its defaults).
  Golden (scripts/creatureFigures/poseGolden.mjs, test/creaturePoses.test.js and its fixture): 17 animals and 3 dog
  breeds through 15–17 acts and speeds (every gait), the apes' and monkeys' aims in every act, the phoenix looking about,
  the spider walked by its sim (the old sim/giantSpider.js put in place to record it): the same as eb394ad9 to the bit
  (1 524 frames).
- **The sea golden after the merge of HK's octopus** (602e1e91: an octopus's arm segments drawn instanced, 52
  meshes to 10): the fixture recorded again on the merged code. First scripts/creatureFigures/cmpOctopus.mjs: per
  octopus, arm and segment, each frame it is drawn, the old segment mesh's world matrix against the octopus's × its
  instance's (eb394ad9 against now): 80 octopus-frames × 48 segments, 61 440 numbers, worst 6.1e-8 (the instance
  matrix is float32, as the GPU draws it); the rest of the sea life (the octopuses' meshes left out) the same to the
  bit (40 frames, 50 meshes a frame).
- **The octopus, shark, jellyfish, crab and ray from their file** (items 4–6): creatures/sea/sea-creatures (new):
  object.glb 127 600 (the five side by side), figure.glb 98 420 (14 geometries: octopusMantle, octopusHead, octopusEye,
  octopusArm0..5, shark, jellyBell, jellyTentacles, crab, ray; a variant a creature), lod1 67 392, lod2 18 964. Made by
  scripts/creatureFigures/makeSeaCreatures.mjs from the old renderer's own geometries (d6cc48a5); render/seaLife.js's
  sharkGeometry, its pn helper and the octopus's, jellyfish's, crab's and ray's inline builds are gone (bladeClump and
  kelpGeometry stay: the plants'). cmpSeaCreatures.mjs: 14 geometries, 23 698 numbers the same to the bit; seaGolden
  against d6cc48a5: 40 frames, 2 800 meshes, worst 0. Their tuning: sea-creatures.rig.json (new): octopus (20: rates,
  arm phase, lift and swing, curl, its wave and step, tip, sway, jet, the mantle's tilt, nod and breath), shark (wag
  cruising and dashing; the shader's beat, wave and sway as a uniform, uShark), jellyfish (pulse rate, narrowing, rise:
  uJelly), crab (scuttle rate and bob), ray (ripple rate, wave, height: uRay; wag gliding and flapping).

**Left**: the dragon's walls are FEAT-201's (GV). A user's edit of a beast's object.glb in the Objects module does not reach
its figure (the figure is the source; the object's mesh made from it).

**Left**: the helicopter (render/heliMesh.js: its paint is a procedural texture with a bump map, the bake keeps no
UVs or textures yet; its blur discs, weapons and sliding doors), the shaped cars (render/carShape.js, their paint,
winter and crash looks), the SUV (rig/suvMesh.js and its parts torn off), the plain car and the jeep (their pivots
still in their mesh code), the motorcycle and the bicycle, the train cars and the station, the drone, the spaceship
and the catapult the world draws; the crude vehicles/road/car and buildings/station builders (tests build them).
