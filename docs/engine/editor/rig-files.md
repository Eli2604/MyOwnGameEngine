# Rig files: every item's rig as data

An item's rig is a file, not code: **public/examples/rigs/<name>.rig.json**, attached to its 📦 library object. The
code in src/rig/ (and the simulation's drivers) only plays it, reading its tables through **src/rig/rigFiles.js**. This
page is the format and its parts: joints, physics cores, tuning, attach points, forces, digits and LOD, layout,
routines and munitions, and how they are opened, edited and saved. The Rig mode and its workbench that edit them are in
[the Rig](rig.md). Back to [the editor's documentation index](../editor-and-tools.md).

## How rig files are found and read

- The folder's index, **public/examples/rigs/index.json**: `{ kind: 'fireSim.rigIndex', version: 1, files: [name],
  items: { benchItem: 'file#rig' } }`. Node reads the files from disk; the page and its module workers fetch them
  before any driver starts, so the page and the tests read the same. A new kind is a file and a line in the index, no
  code.
- A rig is named by data, `'file#rig'` (`rigRef`). A scene object may name its own (`rig`, `driver` on the object:
  `sceneObjectRig`), else its model's default (`MODELS[type].rig`); the model's build gets it as `ctx.rig`.
- Drivers register by name (`registerRigDriver`, `rigDriver`).

## The format

One format for all (the rig events' own):

```json
{
  "kind": "fireSim.rigEvents", "version": 2, "note": "what it is",
  "defaults": { "openTime": { "hinge": 0.9, "slide": 1.1 } },
  "rigs": {
    "tank": {
      "id": "tankMesh", "label": "Tank (turret and gun)", "object": "vehicles/military/tank", "driver": "rig/tankMesh.js",
      "joints": {
        "turret": { "label": "Turret (traverse)", "parent": "body", "pivot": [-0.35, 1.78, 0], "axis": "y", "drive": "td.turret", "rate": 0.698 },
        "gun": { "parent": "turret", "pivot": [1.2, 0.4, 0], "axis": "z", "drive": "td.gunEl" }
      },
      "animations": [ { "id": "…", "name": "…", "target": "a piece, agent or object", "clip": "…", "length": 1, "loop": false, "speed": 1 } ],
      "events": [ { "id": "…", "trigger": "press | start | enterArea | signal", "when": { "key": "E" }, "action": { "animation": "…", "also": [] } } ]
    }
  }
}
```

- `object`: the 📦 library object it rigs (public/library/objects/<id>/); `driver`: the code that plays it.
- `animations`, `events`: as rig/rigEvents.js has them (the 🎬 Rig events pane); `events` are also its routine
  ([Routines](#routines-what-it-does-by-itself)).
- `tuning`: its numbers ([Tuning](#tuning-a-kinds-numbers)); `layout`: where things are on it
  ([Layout](#layout-where-things-are-on-it)); `munitions`: what it fires ([Munitions](#munitions-what-it-fires-as-data)).
- The driver's own tables: `acts` (the buttons: `{ id, name }` and flags, e.g. the dragon's `ground`, `evade`, the
  helicopter's `guns`, `crash`), `params` (sliders: label, min, max, value), `parts` (rigParts.js: hinge or slide on a
  pivot, limits, closed and open values, the mesh's node), `boarding` (the two-actor clips), `seat`, `joints`, `machine`
  (the terminal's sizes and times), `moves`, `subjects`, `clips` (the film camera; a skinned object's clips), `looks`
  (the bikes' materials), `skeleton` (the workbench's), `weights`, `hitZones`, `ragdoll`.
- The human's tables: `attach`, `contacts`, `forces`, `digits`, `chains`, `poses`, `muscles`, `bones` (below); the
  digit tables also on the dog, the big cat, the bird, the horse, the alien and the robot (WP-DIGITS).

What the editor may write back into a file is `RIG_EDIT_KEYS` (rig/rigFiles.js): label, object, animations, events,
hitZones, joints, skeleton, acts, clips, attach, contacts, forces, ragdoll, bones, digits, chains, poses, muscles,
tuning, layout, munitions, weights.

### Joints

`{ axis: 'x'|'y'|'z', type: 'hinge'|'slide', pivot, drive: 'a.path' or [paths: the first there], scale, offset, rest,
min, max }`. `compileJoints(joints, nodes)` once, `jointsPose(list, state)` each frame (allocation-free: 600 joints in
0.015 ms). Used by the bikes' steering, wheels and cranks, the rocket truck's launcher, the terminal's cranes and
carriers, the car's wheels, the motor and row boats' outboard, oars, boom and tiller (boats.rig.json), the frigate's
wheel, capstan, rudder, yards, boom, gaff and guns. A joint without a drive is left to its code (the bike's stand).

### Core: a vehicle's physics body

`core`: `{ shape: chassis | hull | compound, …, material, damping, mass, centreOfMass, inertiaBox, friction,
restitution, buoyant }` (physics/rigCore.js), on the plain car (car.rig.json), the helicopter's mesh
(heli.rig.json `heliMesh`) and the boats. See [physics-and-sound.md](../physics-and-sound.md).

## The files

63 files in the index (public/examples/rigs/). By what they rig:

| File | Rigs | Played by |
|------|------|-----------|
| dragon, phoenix, heli | acts, sliders, weapons, ground targets, tuning (grouped), forces; heli's mesh core; heli's rounds, rockets and missiles (munitions) and its flare | rig/dragonStage.js, phoenixStage.js, heliStage.js |
| vehicles | the Rig stage's vehicles: names, cameras, the jet's flight | rig/vehicles.js |
| parts | car, suv, van, tank, helicopter, boat, jet, door, doorSliding, doorDouble, gate: parts, seats, boarding | rig/rigParts.js (partsRig.js draws them) |
| suv, tank, rocket-truck, motorcycle, car, shaped-cars, jet | their meshes' joints; the bikes' LOD and looks; the SUV's, tank's and rocket truck's tuning; the tank's rounds (munitions) | the meshes in rig/, render/carShape.js, render/jetMesh.js, bikeKit.js |
| boats | motor and row boat: moving parts, cores | rig/vehicleMeshes.js |
| vehicle | the car's, tank's and row boat's interactions | rig/vehicleInteractions.js |
| doors | castle gate, drawbridge (tuned), portcullis, glass and sliding doors | rig/doors.js |
| beasts | the animals' gaits, act times, legs; contacts and forces | rig/beastClips.js |
| animals, primates, fish, sea-creatures, giant-spider, cetaceans, kraken | creatures posed by code, their tuning and events; the dog's, the big cat's (`parted`) and the bird's digits, muscles and each bone's `lod` (scripts/kindDigits.mjs) | render/animals.js, render/apePose.js, render/seaLife.js, sim/giantSpider.js, sim/cetaceans.js, sim/kraken.js |
| bat | a skeleton (11 bones, the wings' IK), weights, clips stand, spread, flap, glide, fold | render/riggedObject.js |
| palm-tree | a skeleton for an imported mesh | objects/rigPrep.js |
| cranes | the ship-to-shore crane, the straddle carrier | world/transport/port/terminal.js, render/terminal.js |
| film-camera | the head's joints, the moves, subjects, clips | cinema/rig.js |
| door, horse, ninja, health-crate, power-up | rig events examples; the horse's hooves below the fetlock, its muscles and each bone's `lod`; the horse's ragdoll | rig/rigEvents.js, player/rigOperate.js |
| deer, cattle, sheep, goat, boar, fox, elephant | each beast's own ragdoll, its joints' ranges by its anatomy (WP-RAGDOLL5; [the beasts' ragdolls](../physics/rigid-bodies.md#the-beasts-ragdolls)); its legs' `jointRanges` beside each joint, the ground fit's (WP-ANIM3; [each kind's joint ranges](animation-editor.md#each-kinds-joint-ranges-with-its-joints); the horse's and animals.rig.json's dog, parted and mouse too) | physics/ragdoll.js, rig/beastGround.js `beastLimits`, `partedLimits` |
| tiger, leopard, lion, rabbit, squirrel | the big cats', the rabbit's and the squirrel's own ragdolls (WP-RAGDOLL6; [the beasts' ragdolls](../physics/rigid-bodies.md#the-beasts-ragdolls)); a killed one goes limp in play on it; their legs' `jointRanges` (WP-ANIM3) | physics/ragdoll.js, render/beastLimp.js, rig/beastGround.js |
| blowpipe | the ninja's blowpipe: `blow.*` tuning (times, the hold at the lips, range, the puff's loudness), the dart munition with its `tip`; press K, the signal `blowDart` | ai/blowpipe.js, sim/darts.js, operator/blowpipeRig.js |
| human | attach points, contacts and strike forces, digits, chains, hand poses, muscles, each bone's `lod`, ragdoll | operator/kitGear.js, sim/closeCombat.js, operator/figureDetail.js |
| alien, robot | kinds with no figure yet (a marker in the Rig): the three-fingered alien's hands and toes, the robot's three-jaw grippers and actuators; bones (each its `lod` and place), digits, chains, poses, muscles | rig/rigDetail.js (scripts/kindDigits.mjs writes them) |
| frigate, submarine, train | layouts (offset tables, frames, points, parts), tuning; the submarine's torpedo munitions and her walk boxes' sizes | vehicles/ship/frigateLayout.js, ai/nations.js, vehicles/sub/layout.js, render/railTrain.js |
| tools | the small tools an agent carries (hammer, pickaxe, shovel, crowbar, lantern, torch, rope, flask, pouch, radio): per tool a tuning group, label, kg, use, long | ai/agentKit.js `TOOLS` |
| city-building | a city building's outside | world/gen/city/cityRig.js |
| tea, gun-rest, volcano, feast, catapult, naval-launcher, smithy, cenote, climb-gym, fairground | places and machines: tuning and routines | sim/tea.js, sim/gunRest.js, sim/volcano.js, sim/feast.js, sim/catapult.js, sim/launchers.js, sim/smithy.js, sim/cenote.js, sim/climbGym.js, sim/fairground.js |

Each file's `note` says what it is and who plays it.

## Opening, editing and saving

- The 🎬 **Rig events** pane (rig/rigEventsPanel.js), **Rig file**: 📂 Open (each of its rigs an item to edit), 💾 Save
  to the project (the items laid over the file, `withRigEdits`: kept in this browser, `fireSim.rigFiles`, and written
  into public/examples/rigs/`<name>.rig.json` through the dev server), ⇩ Export (handed over as `<name>.rig.json`),
  📄 Import… (a file from this computer), ↺ Built-in.
- **Saving a rig file** (WP-SAVEUNIFORM, [one way to save everywhere](projects-and-files.md#saving-to-the-project-one-way-everywhere-wp-saveuniform)):
  the workbench's 💾 Save to the project (its Layout row, 📁 Import/Export's Save, 💾 Save weights) and the Rig events
  pane's keep the file in this browser and write it whole into the project through the dev server's `POST /__dev/rules
  { rig, text }` (files/rulesToProject.js `saveRigFileToProject`, scripts/devRules.mjs `writeRigFile`: only a file
  the folder's index lists, checked as a rig file, written CRLF). Without the dev server they say so; ⇩ Export hands the
  file over; nothing is downloaded by itself. The assistant's `setRigTuning` takes `save: true` for the same.
- The **workbench**'s Animations section has the item's rig file (📂 Load from the file, 💾 Save the rig file), its acts,
  a transport for an animation (▶, ■, scrub, ×speed, loop), 🎥 Record from motion capture and 🦴 Keys & IK
  ([the Rig](rig.md#animations)).
- A file kept in the browser is played from the next load (the drivers read their tables when loaded). Put it in
  public/examples/rigs/ (and its index) to make it the project's.

### Skeleton, IK and weights

The workbench's **Skeleton & IK** edits the bones (name, parent, hinge or slide, axis, pivot, limits) and IK chains
(rig/rigSkeleton.js: `addBone`, `updateBone`, `removeBone`, `setIK`), seeded from the file's joints or the entry's
pivots; saved as the rig's `skeleton` and, in the file, its `joints`.

Every skeleton has one frame convention: each bone's pivot is in its parent's frame (a root's from the object's
origin), as the file's joints and three.js bones are; there is no `frame` field. That is rig file version 2
(rig/rigFiles.js `RIG_FILE_VERSION`). A version 1 file, whose skeleton was in the object's frame, is converted when it
is read (`upgradeRigFile`, through rig/rigSkeleton.js `parentFrameOf`, the bones' places in the object kept), and
objects/rigPrep.js writes the parent frame too. `node scripts/skeletonFrames.mjs` converts the folder's files in place,
checking that no bone moves; `--check` only lists files still in the object's frame. A bone's `tip` is from its own
pivot; an IK `target` is a point of the object. rig/rigSkeleton.js `bonePlaces(s)` gives each bone's place in the
object, `objectFrameView(s)` a working copy in the object's frame (marked `frame: 'object'`, never saved) and
`parentFrameOf(s)` converts such a copy back.

Its **Weights** block paints a skinned figure's weights (rig/weightPaint.js, rig/skinWeights.js): a bone, 🖌 Paint (add,
subtract, smooth, normalize; radius, strength) on the stage with the heat shown, Normalize, By nearness, 💾 Keep (into
the rig file's `weights`: the points and their four bones). A library object whose rig file has a `skeleton` (the bat)
is skinned by it in the Rig and plays its file's `clips`.

### Attach points (the human)

For the human (public/examples/rigs/human.rig.json, bench item `human`) the workbench lists his **attach points**:
head, eyes, face, ears, neck, chest, back, belt, hips, each wrist, hand and finger, thighs, feet; each a bone (or his
head's frame), an offset (m) and a turn (°). An edit moves what every figure wears there at once (`onAttach` →
operator/kitGear.js `useAttachPoints`) and is saved into the file's `attach` with 💾 Save the rig file
(rig/attachPoints.js: `attachPoints`, `setAttachPoint`, `nearestPoint`).

### Forces

A rig's `contacts` (on a bone, a shape, an area, the mass behind it) and `forces` (per clip: push, grip, pull and
strike tracks keyed over time, a ram, a joint motor with its maximum torque) are the physics' (sim/rigForces.js:
[physics-and-sound.md](../physics/rig-forces.md#forces-from-a-rigs-animation)).

The workbench's **Hit it › Forces** plays a clip against a test object (crate, container, man, brick wall, steel
plate, a sail, a cotton sheet, a balloon: rig/rigForcesBench.js `startForcePreview` / `stepForcePreview`): an arrow per force at its contact (rig/rigBench.js
`drawForces`: its length the log of the force, its colour the pressure, a label with the force in N and the pressure),
the object pushed, held or lifted by its mass and friction, a wall that holds or breaks in, a motor stalled by a heavy
load, read out with the peak force and pressure. Contacts (bone, shape, size, area, mass) and the clip's tracks
(contact or joint, kind, direction, keys `t:value, …`) are edited there (`addContact`, `updateContact`,
`addForceClip`, `addForceTrack`, `updateForceTrack`, …) and saved with 💾 Save the rig file.

A rig's `forcesOnOpen: true` plays its first force clip when it is opened and has no animations (the kraken's grip);
any other rig opens with no test object (WP-RIGFIX5: the human's 19 force clips put the 0.6 m crate at the foot
soldier's feet on every open). On the stage the test object is picked by a click on it, moved by the gizmo along the
ground (rig/rigBench.js `placeForceObject`: kept where it was put when the clip starts again), taken off by its ✕ chip or
the Delete key (the force test stopped) and solid to the man: see
[the Rig › Objects on the stage](rig.md#objects-on-the-stage-picked-moved-taken-off-in-his-way).

### Digits, muscles and the LOD per joint

The engine side is in [people-and-ai.md](../people/body.md#digits-working-muscles-and-the-lod-per-joint);
the human's tables are written by scripts/rigDigits.mjs, the other kinds' (the dog, the big cat, the bird, the horse,
the alien, the robot) by scripts/kindDigits.mjs from src/files/rules/kindDigits.json
([the other kinds' digits](../people/body.md#the-other-kinds-digits)). A bone may carry its `at` (m, the object's frame):
View › LOD draws it there when the object's meshes do not name it.

- **Skeleton & IK › Level of detail** lists each bone, digit, chain and muscle with its `lod` (close, near, figure,
  crowd: the lowest rung it is on at) and a chain's *whole to* (the rung down to which its pose is baked whole). A
  change is on every figure on the stage at once (`onDetail` → stage.js `useDetail`: `fig.detailRig`) and saved with
  💾 Save the rig file (rig/rigDetail.js `detailItems`, `setDetailLod`).
- **View › Forces** (off by default): what acts on the item now while a clip plays or the sim runs; for the human
  (operator/figureDetail.js `forcesNow`) his clip's force tracks, the ground under each foot or its ball, what each hand
  carries or holds him by; an arrow each, length the force, colour the pressure, a label in N (rig/benchOverlays.js
  `ViewForces`).
- **View › LOD** (off by default): each bone and digit joint as a dot and each bone as a line coloured by the rung it is
  on to (red close, orange near, blue figure, green crowd), dimmed what is off at the current rung; a legend with the
  rung now (from the camera's distance) or **LOD preview** forced to a rung for the figures on the stage
  (`bench.setLodForce`; rig/benchOverlays.js `ViewLod`).
- The assistant: `getRigDetail` (a rig's digits, chains, poses, muscles and their lods; what is on at a rung) and
  `editRigDetail` (`setLod`, `setPose`: a plan, applied with `apply: true` into the rig file) (rig/rigDetail.js
  `rigDetailMethods`, `rigDetailPlans`).

## Tuning: a kind's numbers

`tuning`: `{ key: { value, unit, min, max, step, note } }` or `key: value` (rig/rigTuning.js: `tuningOf(rig,
defaults)`, `tuned(ref)` live, `setTuningValue`, `checkTuning`). The workbench's **Tuning** section edits them
(clamped to the range, live on the drivers, saved with 💾). A driver that builds its own table from a rig's tuning
registers `onRetune(ref, fn)`: fn runs after `retune` has set the live tables again (WP-LOADOUT: ai/loadout.js `PRIMARY`,
`SIDEARM` and ai/soldier.js `ARMS` from the weapon rigs' `loadout.*`, sim/wounds.js `WEAPONS` their `wound.*`:
[clothes and kit](../people/clothes-and-kit.md)).

A kind whose code has several tables keeps them in its one rig as groups, `'<group>.<key>'` (`"gun.gasV"`,
`"sail.canvas"`): a driver reads its own with `tuned(ref, defaults, { group: 'gun' })` (keys without the group's name;
a table without a group reads the keys with no dot).

- Grouped: the frigate (gun, sail, hull, damage, fire, battle, tactics, anchor, crew, rigging, yard; flag and nation:
  the ships' flags, below), the submarine (sim, dyn, captain, torpedo), the dragon (plan, wing, snatch, blows, walls),
  the phoenix (ai), the helicopter (heli, combat, targets, flare), the tank (drive, crush, armour, crew, targets, watch,
  range), the motorcycle (motorcycle, bicycle, ride), the rocket truck (pod), the SUV (body, susp, tyre, engine, torque,
  drive: sim/suvDynamics.js `suvSpec`, `suvEngineTorque`; public/library/models/suv.json's size and tank defaults; start, governor,
  shift, converter, traction, esp, abs: its per-step numbers, the starter, idle governor, the automatic's shift points,
  the torque converter's lock-up, traction control, ESP and ABS in `subStepSuv`), the small tools (tools.rig.json: a
  group per tool, ai/agentKit.js `TOOLS`), the smithy (forge,
  heats, contact, work, danger, make: what he makes, `weapons()`), the climbing gym (gym, drinks, day), the fairground
  (tie, dart, shot, letGo, ball, kick, knock, press, sand, carried: its run, sim/fairground.js `FAIR`; the placement's
  dartEvery, shotEvery and letGoEvery defaults and ranges are the file's).
- Plain: the tea cup (sim/tea.js `TEA`), the gun rest, the kraken, the train (emu), the volcano, the feast, the
  drawbridge (doors.rig.json), the catapult, the cenote, the naval launcher, the cranes' STS crane, the animals, primates,
  fish, sea creatures and the giant spider.
- **The ships' flags** (since FEAT-243 not in frigate.rig.json but the shared factions file src/files/rules/factions.json,
  read by ai/factions.js and ai/nations.js for the frigate and the submarine, ai/sides.js for the armies): `factions.<id>`
  is a nation (`kind: 'nation'`, `name`, `adjective`, `hostile`, its `ensign` and `pennant` as rules) or an army's side
  (`kind: 'side'`: blue, red, green), `colours` the colours by name, `patterns` the patterns a flag lays in a part of it
  (the union), `relations` how they stand (`default`, `pairs: [{ a, b, is }]`). A flag is rules in order, the first that holds
  gives its colour (ai/flagPaint.js `flagColour`): conditions `'u<'`, `'u>'`, `'v<'`, `'v>'` (u from the hoist, v
  from the top), `cross: [a, b]`, `saltire: d`, `disc: { at, stretch, off, r }`, `bones: { at, stretch, mid, slope,
  half }`; a result `colour` (a name or [r, g, b]), `then` (rules) or `pattern` with its `scale`. A new flag is an
  entry, no code.

## Layout: where things are on it

A rig's `layout` (src/rig/rigLayout.js) says where things are on the kind, as data. Positions in metres, turns in
degrees (Euler XYZ, three.js's order), in the entry's `frame` (the host's when none). Used by the train
(train.rig.json, render/railTrain.js), the frigate and the submarine.

```json
"layout": {
  "frames": { "groundFloor": { "at": [0, 0.2, 0] }, "bay": { "parent": "groundFloor", "at": [4, 0, 0], "rot": [0, 90, 0] } },
  "points": {
    "hearth": { "type": "heater", "at": [2, 0, 2], "power": 4000 },
    "wheel": { "type": "axle", "at": [5, 2, 0], "radius": 2.4, "physics": { "mass": 900 } },
    "bench": { "type": "seat", "frame": "bay", "at": [0, 0.45, 0], "pose": "sit", "repeat": { "axis": "x", "count": 3, "spacing": 0.6 } },
    "frontDoor": { "type": "portal", "at": [0, 0, 4], "to": "street" },
    "kindling": { "type": "ignite", "at": [1, 0.3, -2], "when": "!wet" }
  },
  "boxes": { "deck": { "type": "walk", "min": [-5, 0, -2], "max": [5, 0.1, 2] } },
  "spaces": { "hall": { "type": "room", "min": [0, 0, 0], "max": [6, 3, 5], "storey": 0 }, "fuel": { "type": "tank", "min": [0, 0, 0], "max": [1, 1, 1], "capacity": 900 } },
  "tables": { "halfBreadth": { "along": [0, 10, 20], "across": [0, 2], "values": [[0, 0.5], [2, 3], [1, 1.5]], "unit": "m" } },
  "parts": [
    { "id": "window", "object": "buildings/parts/window", "into": "Walls", "frame": "groundFloor", "at": [0, 1, 4],
      "repeat": [{ "axis": "x", "count": "$bays", "spacing": 3, "from": -3 }, { "axis": "y", "count": "$storeys", "spacing": 3 }], "mirror": ["z"] },
    { "id": "cabBack", "object": "vehicles/rail/train-cab", "turn": 180, "when": "cabBack" },
    { "id": "body", "object": "vehicles/rail/train-car-body", "show": { "Roof units": "!pantograph" } },
    { "id": "doorLeaf", "object": "vehicles/rail/train-door", "at": [0, 0.8, 1.39], "repeat": { "axis": "x", "at": [-5.2, 5.2] }, "mirror": ["z"], "flip": ["x"] }
  ]
}
```

- **frames**: `{ at, rot, scale?, parent? }`, nested (`frameMatrix`; a loop or a missing parent is an error).
- **points**: typed (`type`: station, mount, hatch, ladder, door, portal, seat, spawn, ignite, heater, lookout, axle, …:
  the word is the driver's); every other field is carried as it is. `layoutPoints(rig, type | [types], ctx)`,
  `layoutPoint(rig, name, ctx)`.
- **boxes** (walk boxes, floors, walls, stairs) and **spaces** (compartments, tanks, rooms of a floor plan, with their
  own data): `{ type, min, max, frame? }`; `layoutBoxes` / `layoutSpaces(rig, type, ctx)` give their bounds and corners
  in the host's frame.
- **tables**: offset tables, `{ along: [u], across?: [v], values }`; `offsetTable(rig, name)(u, v)` samples them,
  linear between stations, held at the ends.
- **parts**: `{ id, object (a library id: objects/libraryIds.js), into? (the host's part or piece it goes into),
  frame?, at?, rot?, scale? (a number or [x, y, z]), turn? (° about y), mirror? (a copy mirrored across the frame's
  plane, per axis), flip? (a copy flipped about its own origin), repeat?, when?, show? ({ piece: condition }) }`.
  **repeat**: `{ axis, count, spacing, from? }`, `{ axis, at: [offsets] }`, `{ axis, count, from, to }`, or a list of
  them (a grid: one window per bay per storey). `layoutParts(rig, ctx)` gives each copy: its entry's fields, `show`
  decided, `matrix` (16 numbers, column-major: `Matrix4.fromArray`), `position`, `rotation` (radians), `scale`, and
  which copy (`i`: the repeat's index, [i, j] in a grid; `mirror`, `flip`: ±1 per axis).
  **A ring** (a polar repeat about the frame's y; FEAT-485, the drone camp's HESCO bastions):
  `{ ring: { r, count | spacing, from?, span?, gap?, face? } }`. `r` its radius (m); `count` how many, or `spacing` the
  m of arc between them (count = round(arc / spacing), an open span one more); `from` the first one's angle (°, 0) and
  `span` the angle it goes round (°, 360; negative: the other way; 360 or more a closed ring, less an arc with both ends
  laid). Angles as a set-up file's ring (public/library/setups/, world/gen/terrain/homeSetups.js reads its rings through
  the same `ringCopies`): 0° is the frame's +z, 90° its +x, so a compass bearing *b* (x east, z south) is the angle
  180 − *b*. `gap: { at (°), width (° in all) | arc (m in all) }` leaves out the copies within half of it either side of
  `at` (a gate), the others keeping their index round the whole ring. `face`: `out` (each turned its angle: its +z
  points out), `centre` (its +z in), `along` (its +z along the ring, the way the angles go) or `none` (the default);
  the face turns the copy about its own place before the part's own `rot` (a bastion whose outside is its +x:
  `rot: [0, -90, 0]`). With linear repeats in a list their offsets add. The drone camp's ring:
  `{ "ring": { "r": "$radius", "spacing": 1.1, "from": 90, "span": -360, "gap": { "at": "=180-$gate", "arc": "=2*$gateGap" }, "face": "out" } }`
  (library/objects/props/military/drone-camp).
  **on**: a point type; a copy at each of the layout's points of that type (as laid for the context, their `when`s
  held), the part's `at`, `rot` and repeat in that point's frame, `i` the point's index (the camp's launch pads,
  jammers and floodlight poles on its spots). **name**: "{n}" in it is the copy's number (`i` + 1; the first index in a
  grid): `"bastion {n}"`.
- **Conditions** (`when`, `show`; on points, boxes and spaces too): `'flag'`, `'!flag'`, or the film script's
  conditions (cinema/filmScript.js `holdsCond`: `{ flag, is }`, `{ all }`, `{ any }`, `{ not }`) on the context the
  driver passes (`{ cabFront: true, bays: 4, storeys: 2 }`). A number written `"$name"` is the context's. On a
  parameter: `{ param, min?, max?, above?, below?, is? }` (min and max inclusive, above and below strict); `param` may
  be a sum `"=…"` of the context (a launch pad laid only inside the ring: `{ "param": "=$radius-1.2-hypot(5.2,-5.4)", "above": 0 }`).
- **The building files' table** (`layout: [{ id, at, rot, scale, part }]` in a building's entry, models/buildingFile.js)
  reads as parts (`readParts`): `id` is the stored piece's object, `part` the building's part it goes into (`into`).
- **bounds** (optional): `{ min, max }`, its extent, which the sides' words read (else the union of its boxes, spaces,
  points and parts).
- **A driver's own sections** sit beside them, carried as they are (checkLayout reads only the ones above): the
  submarine's `dims`, `decks` and `sizes` (vehicles/sub/layout.js: her walk boxes' and fittings' sizes, a deck plate, the
  slices, the ladders' rise and headroom, the decks' insets, the lamps, the sides, ends and bulkheads), the frigate's `hull`, `masts`, `spars`, `guns` and
  `fittings` (vehicles/ship/frigateLayout.js) (FEAT-205 (e)(3): their layouts are their files'; the code keeps only the
  rules that work the rest out).
- `checkLayout(rig)` says what is wrong (no type, no frame, a table's rows).

### Editing it by hand: the workbench's Layout section

rig/rigWorkbenchPanel.js, gizmos rig/layoutGizmos.js. Lists its parts (each: object, into, frame, at, rot, repeat's
axis, count, spacing, from and to, a `$name` from its tuning or the context, mirror and flip per axis, its condition;
a ring repeat is kept as it is by the editing (rig/rigLayoutEdit.js cleanRepeat) but has no inputs of its own here: its
file's JSON),
its points (by type, with an icon: seat, door, portal, hatch, ladder, station, mount, spawn, ignite, heater, lookout,
axle; type, at, turn and frame have their own inputs, other fields JSON), frames, boxes and spaces. ＋ Part (a library
object, the part it goes into, a frame), ＋ Point (by type), ＋ frame / box / space. The **context** field sets the
flags and values the conditions read (`{"cabFront":true,"storeys":2}`, over its tuning's values).

While the section is open the stage is the item's alone (the stage's figures and props are put off the camera's layer,
untouched, and come back after): its own model when its parts go into it or it has none, its placed parts, framed the
first time; frames as axes, points as icons, boxes and spaces as wire boxes, parts as their placed copies (the library
objects' models, read when first asked). A click picks one and marks its row (the row's ◎ picks it on the stage); the
Rig's gizmo moves (✥) or turns (⟳) it, written back in its frame; Delete removes it. Every change is one undo step
(↶ ↷), kept with the item, drawn again at once and saved into the rig file with 💾.
A **seat** point is drawn as a see-through seated person in its `pose` (`sit`, `drive`, `ride`, `crew`: a select on
its row; FEAT-381, rig/rigLayoutEdit.js `seatSegments`, the sizes and angles in src/files/rules/rigLayout.json `seat`),
so where someone sits, which way and how much room there is show at once.
`?mode=rig&wb=layout&wbItem=vehicles/rail/train-car` opens it on the train.

### The assistant's layout tools

Its **layout** group, picked by words such as "every 2 m along the south wall", "both storeys", "a seat at the bow", "an
ignite point":

- `getRigLayout { target? }`: no target gives the workbench's item, else the list of layouts there are; a compact
  summary (frames, points by type, boxes, spaces, parts with their copies, its bounds, its problems).
- `editRigLayout { target, op, … }`: `addPart`, `movePart`, `removePart`, `setRepeat`, `placeAlong` (part.object every
  `spacing` m along a `side`, centred, on `storeys` storeys, facing out), `addPoint` (a type, at or `near`: a point,
  frame or room's name, or a side: bow, stern, port, starboard, front, back, left, right, north (−z), south (+z),
  east (+x), west (−x), top; `by` a step from there), `movePoint`, `removePoint`, `setItem` (a frame, point, box,
  space or table).

`target` is a rig (`train#emu`) or a building's library object (its entry.json `layout`, the old table read as parts).
The edits are kept in the rig items' store under the target (`train#emu`, `object:<id>`), one undo step each, and the
workbench shows them. The operations under both are rig/rigLayoutEdit.js's (`addPart`, `updatePart`, `removePart`,
`setRepeat`, `setItem`, `moveItem`, `placeAlong`, `spotOf`, `layoutBounds`, `layoutSummary`).

## Routines: what it does by itself

A rig file's `events` are its routine too (src/rig/rigRoutines.js): a small film played on the thing that has it, with
the film script's conditions and actions (cinema/filmScript.js `holdsCond`, `runActions`, `ACTIONS`).

```
{ id, name, trigger, when, if?, do?: [action], once?, enabled }
  trigger  start | press | enterArea | signal
           clock      when: { at: hour }                     each day when the world's clock passes it
           timer      when: { every?: s, after?: s }         after `after` s, then every `every` s (once with no every)
           near       when: { kind, r }                      something of a kind within r m (again once it has gone)
           threshold  when: { value: 'path', above? | below? } a value of its state (or the world's) crosses it
  if       a film condition ({ flag }, { all }, { any }, { not }, { event }, { time } …) or 'flag' / '!flag'
  do       the film's actions (say, spawn, remove, effect, sound, flag, later, wait, rig …) and the rig's:
           { act: 'emit', signal }                  a signal (other rigs' 'signal' trigger)
           { act: 'set', control, value, object? }  a rig control (its joints' drive)
           { act: 'state', name, value }            its state (what `if` reads)
           { act: 'throw', what?, at? }             a thing thrown or fired (the driver's: a round, a dart)
           { act: 'act', id }                       an act sequence started (the driver's)
  "$name"  a number from the placed one's context (its params: "$every")
```

The rig's actions are registered with the film script, so a film has them too. A driver: `R = rigRoutine(rig | events,
{ self, ctx, host })` once per placed thing, `stepRoutine(R, dt, env)` each step (env: clock, keys, signals, inArea,
near(kind, r), value(path), the world's events) → the events fired; `host` does the actions that are the driver's
(`throw`, `act`, `effect`, `objects`). Example: the gun rest (gun-rest.rig.json's `fire`, a timer every `"$every"`
after `"$firstShot"` that throws a round; sim/gunRest.js fires it). The volcano, feast, catapult, smithy, cenote, climbing
gym and naval launcher are other routines.

### Walking up to it: an object operated by its file

src/player/rigOperate.js (`operateRigObject`, `stepRigObjects`). A placed library object with a rig whose events answer
E: walking up and pressing E plays them (the door's handle turns and leaf swings, the agent's own animation), leaves
their result on you (the health crate +25, then it is gone), and a door of rig/doors.js plays by its rules (a locked
glass door wants its key). Their animations run with the walk (`o.pose[target].u`).

## Munitions: what it fires, as data

A rig file's `munitions` (src/rig/munitions.js): rounds, shells, rockets, missiles, torpedoes, bombs, arrows and
thrown missiles, named by what fires them (`'firearms#rifle/rifle'`).

```
munitions: { <id>: {
  label, kind: round | shell | rocket | missile | torpedo | bomb | arrow | thrown,
  calibre (m), mass (kg), v0 (m/s), energy? (J at the muzzle; none: ½ m v0²), length?, speed? (a torpedo's run), range?,
  charge? (kg of propellant: the recoil's), note?
  drag:        { cd, area? (m²; the calibre's disc), table?: [[mach, cd], …], bc? (G1),
                 k? (1/m: a lumped drag, dv/dt = −k|v|v), kv? (1/s: a lumped drag, dv/dt = −kv·v) }
  penetration: { mm, at? (m), table?: [[range m, mm], …], angle? (°) }
  warhead:     { type: ball | ap | apfsds | he | heat | frag | none, filler?, tnt? (kg), radius? (m),
                 fuse?: impact | proximity | delay | time, delay? (s) }
  motor:       { thrust (N) or accel (m/s²), burn (s), propellant? (kg) }
  seeker:      { type: none | wire | laser | ir | radar | acoustic | wake, range?, fov?, turnRate? (°/s), lock? (s) }
  tip:         { effect: sedative | poison | paralytic | none, dose?, onset? (s), duration? (s) }   a dart's (sim/darts.js)
  game:        { the game's numbers: rate (/s), spread (rad), damage, he (J), fragDamage, hole (m²), weapon, life (s),
                 minRange (m), turnG (g), nav, proximity (m), cone (rad), fov (rad), decoy, vsAir … }
} }
```

A lumped drag is kept as it is flown (rebuilding k from cd and area would not give the same numbers): `drag.k` for the
tank's rounds (sim/tankGun.js, the drag −k|v|v), `drag.kv` for the helicopter's and the pintle mounts' rounds, its
rockets and missiles (sim/ordnance.js, ai/heliArms.js's aim). `flightSpec(m)` is the one reader: the flat spec those
flights read (label, v0, range, k, drag (the kv), accel, burn, pen (penetration.mm / 1000), heR (warhead.radius), ir and
lock (its seeker's), and its `game`'s keys, damage → amount, fragDamage → fragAmount, proximity → fuse).

`munition('file#rig/id')` or `munition(rig, id)` (normalized; throws when it is not there), `munitionsOf(rig)`,
`allMunitions()` (every rig file's, by `'file#rig/id'`), `checkMunition(m)`; what the data gives: `dragArea`,
`dragCd(m, mach)` (its table, linear, held at its ends), `dragDecel(m, v, rho, c)` (m/s²; defaults air, rho 1.225,
c 343; water: rho 1000, c 1500), `penetrationAt(m, range)` (mm of armour steel), `penetrationIn(m, material, range)`
(mm of any material by its steel equivalent, sim/failure.js; none given, from its energy) and `goesThrough(m, material,
t, range)` (FEAT-363). Kept live (FEAT-243): `liveMunitions(ref)` and
`liveFlight('file#rig/id')` are the same objects for as long as the page is open, set again in place by
`remunition(ref, table)` when the munitions are edited; `onRemunition(ref, fn)` calls fn after them (a reader that
derives its own table, sim/reaction.js `ROUND_MASS`, WP-MUN2); `setMunitionValue(table, id, path, value)` a new table
with one value changed ('v0', 'motor.burn', 'game.he'; '' takes it out).

Files with munitions: submarine.rig.json (its torpedoes, read by vehicles/sub/torpedo.js), tank.rig.json (he, apfsds:
sim/tankGun.js `ROUNDS`), heli.rig.json (m230, m197, hmg, mg, hydra, atgm, aam: ai/heliArms.js `ROUNDS`, `ROCKETS`,
`MISSILES` by their kind, the pintle mounts' rounds, ai/mountedGuns.js; their mass and charge sim/reaction.js
`ROUND_MASS`; beside them its tuning `armament.*`, the armament presets (ai/heliArms.js `ARMAMENTS`: gun, gunAmmo,
rockets, atgm, aam, flares; their weights `armsKg.*`), and `pintle.*`, the cars' and boats' mounted guns (ai/mountedGuns.js
`MOUNTS`: round, burst, pause, ammo, range, label), each a table edited as JSON in the Tuning, FEAT-206 WP-MUN2) and the hand weapons' (WP-W:
firearms.rig.json's rounds, bows.rig.json's arrow, bolt and sling stone, blades.rig.json's thrown dagger, shuriken and
pilum, axes' hand axe, polearms' spear, blowpipe.rig.json's dart with its tip; read by ai/gearRigs.js for sim/wounds.js `BALLISTICS`, the shield strike,
ai/formations.js `MISSILES` and sim/bulletFlight.js; the gun rest fires the rifle's), frigate.rig.json (ball18, ball8: her guns' round shot, each gun's
`munition` in her layout; vehicles/ship/cannon.js `SHOT`, `shotOf`), rocket-truck.rig.json (rocket) and
naval-launcher.rig.json (missile: sim/launchers.js `ROCKET`, `MISSILE`, their v0, motor and game.he), artillery.rig.json
(mortar, howitzer: ai/artillery.js `SHELLS`, `shellOf`, their blast; their mass, charge and v0 sim/reaction.js
`ROUND_MASS`; the batteries' own numbers its tuning `mortars.*`, `howitzers.*`, each naming its `shell`).

The workbench's **Munitions** section (FEAT-243) lists the item's rig file's munitions, each with its numbers (calibre,
mass, v0, charge, drag, motor, warhead radius, penetration, its game numbers) as inputs: a change is live at once (the
ship's next broadside, the launcher's next rocket, the next shell, the tank's and the helicopter's next round, rocket or
missile, and the rounds' recoil: WP-MUN2), kept with the rig and its file on 💾; ↺ the file's values again. A weapon's and a shield's other numbers are its Tuning.

## Files

| Path | What |
|------|------|
| public/examples/rigs/*.rig.json, index.json | the rig files and their index |
| src/rig/rigFiles.js | loading, `rigRef`, `sceneObjectRig`, drivers, `withRigEdits`, `RIG_EDIT_KEYS`, joints |
| src/rig/rigEvents.js, src/rig/rigEventsPanel.js | animations and events; the 🎬 Rig events pane |
| src/rig/rigTuning.js | tuning |
| src/rig/rigLayout.js, src/rig/rigLayoutEdit.js, src/rig/layoutGizmos.js | layout, its edits, its gizmos |
| src/rig/rigRoutines.js, src/cinema/filmScript.js | routines |
| src/rig/munitions.js | munitions |
| src/rig/rigSkeleton.js, src/rig/weightPaint.js, src/rig/skinWeights.js | skeleton, IK, weights |
| src/rig/attachPoints.js, src/operator/kitGear.js | attach points |
| src/rig/rigForcesBench.js, src/sim/rigForces.js | forces |
| src/rig/rigDetail.js, src/rig/benchOverlays.js, src/operator/figureDetail.js, scripts/rigDigits.mjs | digits, muscles, LOD |
| src/physics/rigCore.js | physics cores |
| src/player/rigOperate.js | objects operated by their file in the walk |

## Limits

- Rig file edits made in the editor are kept in this browser (`fireSim.rigFiles`) and downloaded; they are the project's
  only once the file is put into public/examples/rigs/.
- Munitions: every reader is live (WP-MUN2), but which kind a munition is (the helicopter's `ROUNDS`, `ROCKETS`,
  `MISSILES` sorted by it) and which munitions a rig has are read once: a new or removed munition, or a changed kind,
  plays after a reload. A helicopter already armed keeps its preset's counts (initArms copies them); the next one armed
  takes the edit. No drills or rig actions read the munitions yet (FEAT-206's later packages).
- `core` is read by the physics but is not in `RIG_EDIT_KEYS`: the editor does not write it back.
- Rigged parts (rig/rigParts.js): the world draws a double door as one leaf (its clip times only; the Rig draws both);
  the car's back doors, boot and bonnet, the van's and the tank's hatches are panels over the mesh, not cut from it.

## History

- [Phase GR](../../plans/history/plan3-gr-hb.md#phase-gr--the-rigs-as-files-rigfiles): the rigs as files (FEAT-171, 175, 176).
- [Phase GU](../../plans/history/plan3-gr-hb.md#phase-gu--worn-gear-as-the-librarys-objects-worngear): attach points (FEAT-198).
- [Phase GV](../../plans/history/plan3-gr-hb.md#phase-gv--forces-from-a-rigs-animation-rigforces): contacts and forces (FEAT-201).
- [Phase GW](../../plans/history/plan3-gr-hb.md#phase-gw--the-ships-and-the-sea-from-their-files-filesships) and
  [Phase GX](../../plans/history/plan3-gr-hb.md#phase-gx--the-vehicles-and-aircraft-from-their-files-filesvehicles): ships, creatures
  and vehicles from their files (FEAT-200); cores (FEAT-203).
- [Phase HA](../../plans/history/plan3-gr-hb.md#phase-ha--digits-muscles-and-the-lod-per-joint-rigdetail): digits, muscles, LOD per joint (FEAT-202).
- [Phase HH](../../plans/history/plan3-hc-hi.md#phase-hh--a-kinds-numbers-layout-and-routines-in-its-rig-file-rigtuning): tuning
  (R1), the index (R2), layout (R3), routines (R4), munitions (R5), and the work packages that moved the kinds' tables
  into their files.
