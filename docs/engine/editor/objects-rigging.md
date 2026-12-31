# Rigging an object: parts, the motion map, rigs and the rigged .glb

How an object of the [📦 Objects module](objects-editor.md) becomes something that moves: its parts separated and
told what they are, a rig prepared and saved as a rig file, its motion map (wind, stiffness, mass), the kinds of rig
an entry can carry, and the rigged `.glb` that Blender reads. Every rigged thing (a palm, a tank, a ship, a car, a
pirate) goes the same way: object → rigged item → group. Part of the [editor documentation](../editor-and-tools.md);
the Rig itself is in [rig.md](rig.md).

## Parts for rigging

`objects/rigPrep.js`, the outliner's **Pieces** and **Rig from its parts**.

**Separating.** **⋔** on a piece splits it into its connected parts (`separatePiece`: the frigate's Guns into 36
guns, her Masts into each section, her Fore sails into each sail), numbered the way they spread. **Separate plant**
splits a plant of one merged mesh (the TRELLIS palm) by its shape (`separatePlant`: its trunk followed up from the
ground, each height's points near the axis of the one below, until the slice widens into the crown; the crown in six
fronds by direction, the sectors turned to cut where the fewest triangles are).

**What each piece is for its rig** (its select; a piece's `rig.use`, `objects/partPhysics.js` `PART_USES`, else
`useOfPart` from its name, role and tags): **rigid** (goes with what it is on: a hull, a gun's carriage, a tank's
tracks), **pivot** (a wheel, a cannon, a turret, a rudder, a yard, a door), **cloth** (a sail, a flag, a cape),
**line** (a cord, a shroud, a stay), **bend** (a trunk, a mast), **flutter** (leaves, fronds), **hang** (fruit),
**garment** (worn), **gear** (carried). Roles include chassis, turret, gun, rudder, yard, line, garment, gear, and a
**character** kind (body, garment, gear, hair).

**Prepare rig** (`prepareRig`): a root `body` at its base; for what bends a chain of 2–4 bones up its long way with
an IK chain to its tip (a mast's sections stacked); for each pivot a bone at its pivot by what it is — a wheel at its
middle about its thinnest way, a turret at its ring about y (±π), a gun at its trunnions a quarter from the breech
elevating about the level line across it (−0.15..0.35), a rudder at its fore edge, a yard braced about y — on the part
it stands on (a gun on its turret); for what flutters a bone where it hangs from the tip of what bends (each frond
from the trunk's top); cloth pinned to the bone nearest its head; a line's two ends tied to the nearest bones
(`addLine`); a garment skinned, gear held. Each bone is driven by the item's pose (`pose.<bone>`: `rig/rigFiles.js`
`jointsPose`). On a ship (masts among the parts) `standingRigging` adds two shrouds and a stay per mast as lines.

**Save rig file** writes it in the Rig's format (`fireSim.rigEvents` v1, `rigFileOfObject`: its skeleton, its joints
as the drivers read them, its parts' rig, animations by what it has — sway, wheels, traverse, elevate, steer, brace,
cloth, drop: `prepAnimations`), keeps it in this browser (🎬 Rig events opens it, its Skeleton & IK edits it;
`rigsOfObject` finds kept files too); **⇩ Export** beside it hands `<name>.rig.json` over (WP-SAVEUNIFORM: nothing
downloaded by itself; a new rig file joins the project by hand, with its line in public/examples/rigs/index.json). It also reads the rig into the motion map
(below). **Make group** puts a group of three of it in 👥 Groups (`groupOfRig`: the kind **Rigged objects**, members
`{ object, rig: 'file#rig', count }`, each placed in its formation's slot as an `imported` object:
`ai/groups.js` `groupVehicles`). The example: `public/examples/rigs/palm-tree.rig.json` (the palm's 11 bones) and the
**Palm grove** group. The assistant does both (FEAT-211, [assistant.md](assistant.md#the--objects-tools)):
`saveObjectRig` (kept in this browser; downloaded only with `download`) and `makeObjectRigGroup` (its rig file saved
first when it has none); `objectRig` reads the rig without saving it.

## The motion map, and a mapped object in the Rig

`objects/motionMap.js`, `objects/mappedSkin.js`, `render/riggedObject.js` `buildMappedFigure`, `rig/mappedPanel.js`.

Physics › **Motion map**: its model (`MOTION_MODELS`: rigid, plant, quadruped, humanoid, creature, soft, cloth),
**✨ Auto-suggest** (`autoMotion`: parts mapped by their names, a plant's by its rules — `plantRules`: green is
leaves, its top band leaves; rules by colour, height band or material, `MOTION_RULE_BYS` — and its rig file's parts
by their use: bend a trunk or a mast, flutter leaves, hang fruit, a pivot by its name, cloth a sail, a line), its parts
listed with their forces, and **🦴 Open in the Rig**. Saving a rig file reads the rig into the map
(`motionFromRig`: `motion.rigFile = 'file#rig'`), so the object is mapped as soon as its rig is saved. The map also
holds vertex groups and painted weights (`paintVertexGroup`, `paintWeight`), joint handles (`moveJoint`) and soft /
cloth net specs per part (`softSpecOf`, `clothSpecOf`).

Each part's forces are its phys: wind response (none, bends, flutters), stiffness (its natural frequency,
0.35–2.75 Hz, and how far it gives), damping and mass (kg, else its role's: `ROLE_MASS`, a trunk 120, leaves 2).
`stepSway` runs each part as a damped spring pushed by the wind's drag (bend ∝ (v / 25 m/s)², `SWAY_FULL_WIND`;
gusts on top), a fluttering part fluttering over it.

**In the Rig**, an object with a map that no fitted rig plays — a plant, soft, cloth, a person's map, or one a rig
file names (`mappedInRig`; not a building) — is listed under *Rigged objects* as "mapped: plant…". Its figure: its
rig file's skeleton (the palm's 11 bones), else one made from its shape (`mappedSkeleton`: a trunk of four bones and a
crown; a top bone), its own mesh skinned to it (a merged plant separated by its shape again: trunk vertices on the
trunk chain blended across each joint, each frond on its bone; the palm's 136 796 vertices in about 0.2 s in node;
anything else by its nearest bone segment). Its clips (`MAPPED_WINDS`): still air, **In the Rig's weather** (the
🌧 Weather tab's wind and direction: `rigWeather`), a breeze (5 m/s), a strong wind (12), a gale (24, gusting), a hit
(a push, then back). Its section: the Rig's wind and direction, and each part's response, stiffness, damping and
mass, changed live and kept on the entry's map a moment later. Its bones in 🦴 Bones, its trunk's IK chain dragged in
🦴 Keys.

Only plants get the wind's motion map as plants: a plant is what its foliage says (`objects/motionMap.js`
`isPlantEntry`; a trunk or branch alone makes none, so the forge, the beehive, the hand cart, the dung heap and fence
posts are not), and a plant is listed in the Rig only by its motion map. The Rig's weather also acts on a **rig of
pivots** (`render/rigShipWeather.js` `shipWeather`): the frigate's sails are her simulation's cloth drawn as the
world's hanging cloth (the baked canvas hidden meanwhile), her cords sag by their load, her flags stream down the
apparent wind and her yards trim to it (or follow her brace clip). Rain wets her: the canvas heavier, darker and
glossier where it falls (by the trace maps; each sail as a whole on a quality without them), her deck, hull, spars and
cords darker as they wet and drying in the wind (`wetStep`). A pivot rig with nothing the wind moves (the tank) gets
none (`pivotsWindParts`). In the world, too, the frigate's flags stream down her apparent wind.

## Kinds of rig on an entry

`objects/rigFit.js` (Physics › How it moves; `RIG_KIND_LABELS`, `describeRig` says what a rig is, `RIG_CLIPS` its
moves by code, played by `render/riggedObject.js` `poseRigged`):

- **`quadruped`** — *🐪 Rig as a four-legged animal* (`fitQuadruped`; moves as its animal; see
  [local-3d-generation.md](../local-3d-generation.md)). Its bones are in the frame of the object's own mesh: a rig
  shifted off it skins the legs' points to the chest and hips and tears the walking animal (FEAT-215; `codeObjects
  --check` finds it: objects/fileCheck.js `rigOffMesh`).
- **`human`** — a person: the Rig's (the operator's, unarmed) clips on its bones (`render/fittedPerson.js`;
  `objects/humanFit.js`). A person is rigged by one path, only when asked: Physics › **🧍 Rig as a person** (`objects/panel.js`
  `rigPerson`; its label says which source it will use), the assistant's `objectMotion { rig: "person" }`, or its
  `rigModel` ("rig this", [FEAT-7](../assistant-architecture.md#rigging-clip-keys-camera-moves-and-streamed-replies-feat-7): a person or a four-legged animal by its bounds, the fit checked, opened in the Rig). When the
  object was made by TRELLIS from a photo in this session and a whole person is found in it, the joints come from the
  photo's pose: MediaPipe's Pose Landmarker on the cut-out (`objects/photoPose.js`, fetched from its CDN then; on import
  too since WP-PICPERSON, to find what the picture shows), lifted onto the mesh by its front view and its depth at each joint (`liftPhoto`, symmetry and the
  body's proportions as the fallback). Otherwise (after a reload, or a model not made from a photo) they come from the
  3D model's own fit. The cut-out picture is kept in memory for that session only and **never saved** with the object
  (the user's call: reimport it, or rig from the 3D model); the lifted pose is kept on the rig as `rig.photo`. The mesh
  is skinned by bone segments (`humanWeights`), and the Rig's clips (14 of the operator's, unarmed) then play on it,
  retargeted bone by bone. *Prepare for the Rig › Human* fits any object the same way. A model made from a picture is found to show a person, an animal or an object on import (WP-PICPERSON:
  Physics › **What the picture shows**, the found one picked, the user's to change; **Make it**: a person the blank person
  shaped and dressed from the picture, an animal its species' agent; [what the picture shows](../local-3d-generation.md#what-the-picture-shows-a-person-an-animal-or-an-object)).
  End to end from a picture (TRELLIS, cleaned, what it shows, sized, the blank person shaped and dressed or the
  species' animal, animated; each step checked and pictured for a movie): `scripts/personFromPicture.mjs`
  ([a person from a picture, step by step](../local-3d-generation.md#a-person-from-a-picture-step-by-step)).
- **`octopus`** — *🐙 Rig as an octopus* (`fitOctopus`, found from the vertices of a mesh lying with its arms spread
  round it): `body` (at the ground under the head), `head`, `mantle`, `mantle1` (its tip), and each of its 8 arms a
  chain of 6 bones (`arm<i>_<k>`) to its `tips[i]`. Forward is where the mantle leans away from; the arms are the low
  vertices beyond the head's radius, split by their angle and followed outwards band by band, ordered round from the
  front (`armLabel`: *Arm 1 (front left)* …). Skin weights (`rigWeights`): each vertex to its nearest bone and the
  next one on the same chain (never two arms). *Fit again* finds them again. Moves: stand, idle, swim, grab, strike.
- **`pivots`** — moving parts on hinges (written by code: the frigates'). `body` and `pivots`, each `{ name, label,
  role, parent, at, axis, min, max, parts }`: `role` one of `rudder, wheel, capstan, yard, gaff, gun, hinge, boat,
  other`; `parts` the regions it carries, whose vertices go wholly to it; every other part is the body's. Moves:
  stand, steer, brace, guns, capstan, all.
- **`skeleton`** — its own skeleton (its rig file's bones, IK and painted weights).
- **`mapped`** — its motion map (above): its parts' forces, in the weather.

Placed in a world, octopus and pivots rigs stay still objects (their parts and phys roles as any object's); their
moves play in the Rig.

## The rigged .glb: export and import

**⤓ Export rigged .glb (with its moves)** (Import/Export, a rigged object only; also on the Rig's stand-in for a
rigged object, beside 🦴 Keys: `exportRiggedEntry`). `objects/riggedGlb.js` `writeRiggedGlb`, written by
`objects/glb.js` `writeGlb`'s `skin` and `animations`: one standard **glTF 2.0 binary** that Blender and any glTF
reader load skinned and moving (the Khronos glTF validator: no errors, no warnings).

- Its mesh with its materials and textures as the plain GLB writes them, turned into its bones' frame (the rig's yaw
  and scale: head along +z, glTF's front), **skinned**: `JOINTS_0` / `WEIGHTS_0` (`rigWeights`, as
  `render/fittedBeast.js` skins it in the world; four per vertex, summing to 1), the skin with its inverse bind
  matrices, joints named by bone (`RIG_BONES`: body, hips, chest, neck … LF0–LF3 …, tail0–3) under a **root** joint
  (its lift and roll).
- Its **moves as glTF animations**: each built-in move (stand, walk, trot, canter, gallop as `run`, graze, alert,
  lie, jump, rear, dead: `render/beasts.js` `poseBeast` as the Rig plays it on the spot, `rig/standIn.js`
  `animalPoser`) **baked at 30 fps** (`rig/beastClips.js` `bakeClip`: a gait over one stride, an act over its own
  time); a move saved by keys for it in the Rig (🦴 Keys, `clipsFor('entry:' + id)`) in its built-in's place, any new
  one after them. A rotation channel per bone that turns, a translation for body and root (`clipAnimation`), linear,
  each animation's `extras.fireSim` { id, label, loop, keyed }. A human figure's `.glb` has his 22 bones and his clips
  sampled (one he cannot play left out).
- **The engine's own data in extras**: each material's sim material, its part's physics and wind (`phys`, `wind`),
  and the scene's `extras.fireSim` (`format: 'fireSim.riggedObject'`, v1): name, tags, kind, weight, wind, collision,
  the rig in the file's frame and where it came from (forward, yaw, scale), its parts, keyed clips, moves, fps.

**Imported again** (⤒ 3D files…, `objects/modelStore.js` `importFiles` → `riggedImport`): its rig (in the file's
frame: no turn, no scale; its transform as the file is, pivot at the origin), its parts' materials, physics and wind,
its kind, and its keyed moves saved for the new entry; its skinned mesh read as a plain one in its rest pose
(`models/meshTools.js` `unskin`: the world skins it again from its rig). A still object is refused.

## Examples: the movie's kraken and frigate

File › Open… › Examples › *From the intro movie (rigged)* (`objects/examples.js` `MOVIE`). Both are files, their
folder their source.

- **Kraken** (`public/library/objects/creatures/fantasy/kraken/`, rig file `public/examples/rigs/kraken.rig.json`;
  the game draws its body and eyes from it, `render/kraken.js`): the film's body and eyes at the film's detail (body
  72 × 48), its mantle leaning back, eight tapered arms lying out round it, tips curled; regions Head, Mantle,
  Underside, Eyes, Arms, Arm undersides (suckers), all of skin; about 12 600 triangles (levels 4 851 and 1 395),
  123 × 29 × 123 m. Rigged by `fitOctopus` from its own vertices. `node scripts/codeObjects.mjs --check` checks its
  files and that the rig file that names it finds its body and eyes in it.
- **Frigate** (`public/library/objects/ships/ships/frigate/`; her looks are her flags, placed as
  `ships/ships/frigate#<nation>`, e.g. `#britain`; built once by `objects/shipObject.js` `frigateObject`): the hull
  lofted from `vehicles/ship/frigateLayout.js` (`render/frigateHull.js` `hullPoint`; copper, the wales, the ochre strake, oak),
  decks, masts, tops and yards (oak, pine), the sails as the film sets them (`sailGrid`, cotton canvas: thin closed
  slabs), staysails, spanker, the ensign, 36 iron guns on carriages, rudder and tiller, the double wheel, the capstan,
  the launch; about 8 300 triangles. Her rig of 43 pivots: each gun on its trunnions (elevation), the rudder (on its
  raked post), the wheel, the capstan, the yards of each mast with their sails (bracing), the gaff with the spanker
  and the ensign. Her parts (gun, anchor, capstan, wheel, rudder, lanterns, figurehead, launch) are library objects of
  their own under `ships/parts/` and `ships/boats/`.

Meshes built by code use `objects/meshBuild.js` (`MeshBuild`: triangles and three.js geometries into regions, welded;
`centreOnBase`).

## Files

`src/objects/rigPrep.js`, `objects/partPhysics.js`, `objects/motionMap.js`, `objects/mappedSkin.js`,
`objects/rigFit.js`, `objects/humanFit.js`, `objects/riggedGlb.js`, `objects/glb.js`, `objects/motionEdit.js`,
`objects/wind.js`, `objects/shipObject.js`, `objects/meshBuild.js`, `render/riggedObject.js`, `render/fittedBeast.js`,
`render/fittedPerson.js`, `rig/mappedPanel.js`, `rig/rigFiles.js`, `rig/beastClips.js`, `rig/standIn.js`,
`ai/groups.js`; rig files in `public/examples/rigs/` (`palm-tree.rig.json`, `kraken.rig.json`).
Tests: `test/riggedObjects.test.js`, `test/riggedGlb.test.js` (joints by bone, inverse binds at rest, weights summing
to 1, head along +z, sim materials, physics and wind, every built-in and keyed move at 30 fps, unit quaternions, read by
three.js's GLTFLoader as a SkinnedMesh, imported into another store and exported again the same, a still object
refused, the human figure's 22 bones), `test/riggedGlbPanel.test.js` (the button for a rigged object only, the
download).

## Limits

- Octopus and pivots rigs do not move in the world, only in the Rig.
- Separate plant assumes one trunk and a crown (cut in six fronds).
- A person from a picture is not yet an agent in the world (only the Rig plays it); it has no hand or finger bones,
  and only the built-in clips are retargeted onto it, not the Rig's saved ones.

## History

- Parts for rigging, Prepare rig, Make group: [PLAN3 GS](../../plans/history/plan3-gr-hb.md#phase-gs--p0-objects-parts-and-species-p0objects) (FEAT-181).
- Rig files: [PLAN3 GR](../../plans/history/plan3-gr-hb.md#phase-gr--the-rigs-as-files-rigfiles).
- The motion map and mapped objects in the Rig: FEAT-165, FEAT-169 [done](../../plans/history/done-items.md#feat-165); what they left: [FEAT-228](../../plans/PLAN.md#feat-228).
- The kraken and the frigate as files: [PLAN3 GY](../../plans/history/plan3-gr-hb.md#phase-gy--the-creatures-from-their-files-filescreatures), [GZ](../../plans/history/plan3-gr-hb.md#phase-gz--buildings-props-trees-and-machines-from-their-files-filesprops).
