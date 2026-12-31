# Cables: one data model, the editor and the assistant

A cable placed in a scene is one `cable` scene object. One compass turns it into nets of the line
solver ([lines, cloth and soft bodies](lines-cloth-and-soft-bodies.md#one-line-simulation-ropes-cables-chains-and-cloth)),
and the editor tool and the assistant tool use the same object and the same helpers. This page gives
the model as built for FEAT-394, the fields the rest of the cable plan (FEAT-395 to FEAT-407) extends
it with, and the mapping from each item to the model and the tools.

**Status (2026-12-31, WP-CABLES4):** a cable's node attached to a part of an object (a mast, a yard, a door's leaf, a
rig's bone), saved by the part's name, and every pin on an object or a part of it followed in Play too
([below](#a-part-of-an-object-and-following-in-play-wp-cables4)). **Before (2026-12-30, WP-CABLES3):** FEAT-395 (curves), FEAT-397 (edges), FEAT-398 (hanging), FEAT-403 (many
cables at once), FEAT-404 (attached points and segments) and FEAT-407 (hooks anywhere) are built in both editors with
one shared core ([below](#the-shared-core-wp-cables3)). **Before (2026-12-28):** FEAT-394 is built: the cable scene object, its normalization, strands
and path nodes, hooks, compile to the line solver, scene save and load, and hook markers. The
shared cable commands and their assistant tools are built: `createCable` (FEAT-394), `editCable`,
`addPathNodes`, `addHook`, `removeHook`, `splitCable` (FEAT-406, split only; join is planned) and
`importBlenderCables` (FEAT-400, JSON cable paths only). The remaining fields and tools below are
the shared shape the plan targets; they are marked **planned** and are not in the code yet.

Main files: `objects/cableShapes.js` and `objects/curveMath.js` (WP-CABLES3's shared core), `models/curve.js` (the curve
object), `editor/curveMarkers.js` (curves drawn and their handles), `files/cableData.js` (pure normalization, shared with scene files), `models/cable.js`
(the model, `cableObject`, `cableObjectFromStrands`, `compileCableLines`), `editor/cableCommands.js`
(the shared cable commands), `files/sceneFile.js` (save and load normalization),
`editor/cableTool.js`, `objects/cablePick.js` (the picking both cable tools share), `editor/assistantSceneTools.js` (`scenePlans.createCable`, `editCable`,
`addPathNodes`, `addHook`, `removeHook`, `splitCable`, `importBlenderCables`),
`editor/assistantTools.js` (the same tools in the `scene` group; `addCable` is kept as the old name
of `createCable`), `scripts/mcpFiles.mjs` (`file` -> `data` for `importBlenderCables`),
`models/voxelizer.js` (`placeObject` gives the model its object), `sim/hangingCloth.js`
(`addBuiltNets`), `sim/lines.js` (`makeLine`, `setPin`, `addLoad`, `unpin`), `render/ropes.js`
(tubes and hook markers), `files/rules/cableTool.json` (the editor tool's UI numbers), `sim/pinFollow.js` and `render/cableFollow.js` (WP-CABLES4: pins
following objects and their parts in Play). Tests:
`test/cable.test.js`, `test/cableUx.test.js` (the editor tool's linking and Properties, the shared core),
`test/objCable.test.js` (an object's own lines and sails, below), `test/cables4.test.js` (a part of an object, following in Play).

## The cable scene object

The object lives in a scene file like any other object: its anchor point in the scene (`x`, `z`, `y`,
`rotation`), its parameters, and its cable data in its own frame.

```json
{
  "type": "cable",
  "params": { "name": "Cable", "kind": "cable", "diameter": 0, "slack": 0, "colour": "#868b90" },
  "x": 2.13, "z": 1.37, "y": 2.75, "rotation": 0,
  "cable": {
    "strands": [
      { "path": [ { "point": [-1.25, 0.25, -0.13] }, { "point": [2.24, -0.51, -0.13] } ] }
    ]
  }
}
```

- `params.name`: the object's name.
- `params.kind`: a key of `LINE_KINDS` (`sim/lines.js`): `cable`, `wire`, `chain`, `ironChain`, `manila`,
  `hemp`, `nylon`, `static`, `dynamic`, `dyneema`, `fastrope`, `cord`, `clothesline`, `wireThin`.
  `CABLE_KINDS` in `models/cable.js` lists them (the ship rig's `hemp_*` roles are left out).
- `params.diameter`: metres; `0` uses the kind's own diameter. A set diameter scales the solver's mass a
  metre, breaking load, axial stiffness EA and bending EI with the cross-section (`cableKind`).
- `params.slack`: metres of extra length; the solver starts with that much more line than the path.
- `params.colour`: `#rrggbb`, tint of the drawn cable.
- `cable.strands`: one entry per cable curve (a cable, a bundle of strands). Each strand holds
  `path`: point nodes in the object's local frame `{ point: [x, y, z], hook? }`. A strand may have
  its own `id`, `name`, `kind`, `diameter`, `slack` and `colour`, which override the cable's params
  for that strand (`strandParams`).
- `path[i].hook`: a hook at that point (FEAT-407): `{ type: 'anchor' \| 'object' \| 'load' \| 'free', strength?, voxel?, object?, load?, at? }`.
  A path node without a hook is pinned at that point (an anchor). `anchor` and `object` pin the
  point (with its strength, voxel flag and optional target object); `load` adds mass in kg (default
  10) and does not pin it; `free` leaves it unpinned. The model normalizes hooks (`normalizeCableHook`)
  and compiles them to pins and loads of the line solver. The object hook pins at the hook's point;
  it follows the target object in the editor and in Play (WP-CABLES4, below).

`files/cableData.js` normalizes the object (`normalizeCableNode`): params get their defaults and
valid kinds and colours, strands with fewer than two distinct points are dropped, bare point arrays
become `{ point }` nodes, duplicate consecutive points are dropped, and hook shorthands (`'anchor'`,
`{ kind: 'load', kg }`, `true`) become the canonical hooks. `normalizeCableNodesInScene` runs this
over every object and zone on save (`toSceneFile`) and on load (`readSceneFile`), so old and partial
cable objects open and save in the same form.

`cableObject(points, h, opts)` builds a single-strand object from world points (optional `hooks`
aligned with the points). `cableObjectFromStrands(strands, h, opts)` builds an object with several
strands, each with its own world path and overrides. Both snap the object's origin the same way
`placeObject` does (voxel centres in x and z, `h + y` up), so the saved local points come back at
the exact world points given. The editor tool and the assistant plan use the same helpers, so a
cable made by either one is identical in the scene file.

### Fields the plan adds to the same object

| Field (planned unless marked built) | Item | Meaning |
|---|---|---|
| `path[i].hook` | FEAT-407 | **Built:** normalized, compiled to pin/load/hook mark, saved and loaded; added anywhere along a cable in the view (🪝 Hooks in the view) and by `setCableHook`; a node put in for its hook carries `hookAdded: true` and goes with it. |
| `path[i].attach` | FEAT-404 | **Built:** the point is fixed to another object: `{ object, part?, partLocal?, point, local }` (with `source: { type: 'attach' }` and an object hook); its world position follows that object (`resolveCableSources`). `part` (WP-CABLES4): the name of a part of it (a node of its drawn model), `partLocal` the point in that part's frame; followed in Play. A number there (an older scene's voxel) means the whole object. |
| `path[i].segment` | FEAT-404 | **Built:** `true`: the stretch from this node to the next is held along what it lies on (a pin every `cableShapes.json` `segment.pinEvery` m); several running make a bent segment. |
| `path[i].source` | FEAT-395, FEAT-396, FEAT-397 | **Built for curves and edges:** a curve (`{ type: 'curve', curve, t }`), a mesh edge vertex (`{ type: 'edges', object, edges, local }`), a surface point (`{ type: 'surface', object, local }` or a plane). It moves when the source moves. |
| `strands[k].hang` | FEAT-398 | **Built:** `{ slack?, length?, coil? }`: the strand hangs in its catenary between its pinned nodes (`slack` a share of each span), one end free straight down (`length` its whole length, the rest `coil`ed at its foot). |
| `strands[k].profile`, `width`, `material` | FEAT-401, FEAT-403, FEAT-405 | The drawn cross-section (`round`, `flat`, `stranded`, `tube`, or a mesh), its width, and its material. `params.kind` and `diameter` still drive the solver. Many cables at once: built (FEAT-403). |
| `strands[k].insulation` | FEAT-401 | A covering over a strand: `{ thickness, material, from, to }`. It follows the simulated cable and is drawn as a tube or mesh. |
| `cable.from` | FEAT-405 | Build the path from a mesh: `{ object, mesh, method: 'centerline' \| 'edges' \| 'tube' }`. The source mesh can stay in the scene, hidden as a guide. |
| `cable.batch` | FEAT-399 | Many cables between faces in one object: `{ fromFaces, toFaces, count, seed, layout }`. Each strand is one solver line near the camera; far or still strands use instanced drawing and a lower detail, not one step each. |
| `cable.structures` | FEAT-402 | Rope structures made between selected cables or objects (tie, wrap, coil, weave): generated lines pinned to the selected things, kept as part of the same object or as their own cable objects. |
| `cable.baked` | FEAT-400 | Optional baked path frames imported from another simulator (Blender). The engine draws or plays the baked path; the solver is used again only when the cable is made live. |

## From the object to the line solver

`models/cable.js` `compileCableLines(node, p)` normalizes the object and returns one `built.lines`
entry per strand; `build(p, ctx)` returns those lines. Each line entry:

- `id`, `strand`, `name`: `cable:<strand id or index>`, the strand index, and its name.
- `kind`: `cableKind(strandParams)` (a copy of the `LINE_KINDS` entry with the strand's or cable's
  diameter scaling and colour).
- `points`: the local points, in order.
- `length`: the polyline length plus the slack.
- `seg`: the kind's segment, made smaller than half the smallest gap between points so two points
  do not share a particle.
- `pins`: an `anchor` pin for each path node without a hook or with an `anchor`/`object` hook, at its
  distance along the path, with its strength and voxel flag; an `object` hook has pin kind `hook`.
- `loads`: `{ s, kg }` for each `load` hook; `hooks`: `{ s, type, … }` for every explicit hook, kept
  on the net (`N.hooks`) for the renderer.
- `voxels: true`: a cable collides with voxels (it lies along a wall or over an edge).

`placeObject` (`models/voxelizer.js`) turns the local points to world points and calls
`addBuiltNets` in `sim/hangingCloth.js`. That function calls `makeLine` with `kind`, `points`,
`length`, `seg`, `voxels`, `tail`, `touch`, `sub` and `loads`, calls `setPin` for each pin (with its
strength and voxel flag), and keeps `hooks` on the net. The net is added to `world.lines` and is
stepped by the one line solver in Play. `render/ropes.js` draws every strand net in `world.lines` as
a tube from its kind (look, colour, diameter, metal) and draws a small steel marker at each hook
(`drawHooks`), so a cable needs no renderer of its own.

As built, the cable is laid straight through its clicked points. With slack or under gravity the
solver makes it sag and swing in Play.

## Editor API

The editor tool uses the shared helpers in `models/cable.js`; it does not keep its own cable data.

- **`🔌 Cable` (`editor/cableTool.js`, its UX WP-CABLEUX)**: link objects by clicking them. The
  scene's sub navigation holds only the 🔌 Cable button, lit while the tool is on; the tool's
  settings are in Properties (below). With the tool on:
  - a click on an object makes an attach node hooked to that object at the point clicked (`attachNode`,
    an `object` hook); a click on the ground, a terrain or nothing solid makes a point node anchored
    there (`pointNode`, an `anchor` hook). Each click adds a node, so object A then object B is a
    cable between them;
  - the object under the cursor is boxed and the next segment (from the last node to the cursor) and
    the node it would make are previewed;
  - Enter or a double click finishes with at least two nodes; Backspace or Delete removes the last
    node; Esc cancels. A double click with fewer than two nodes adds nothing;
  - on finish the tool calls `cableObjectFromStrands([{ path: nodes }], h, newCableOptions(style))`,
    `ed.snapshot()`, pushes the object into the scene, resolves the sources, then `ed.selectNode(node)`
    and `ed.rebuild()`: one undo step, and the new cable selected with its own Properties folders.
    `startPlacing` cancels the tool.
  - The node kinds curve, edges and surface stay as options; `setNodeKind`, `setHookType` and
    `setHookLoad` are the tool's API.
  - The picking is the shared core in `objects/cablePick.js` (WP-OBJCABLE), also the Objects editor's 🔌 Lines
    tool's: `CablePicker` (the path's nodes, the last click, `add`, `removeLast`, `doubleClick(e)`, `summary()`),
    `isGroundTarget`, `pickKindFor`, `isDoubleClick` and `pickKeyAction` (Esc, Enter, Backspace/Delete).
    `editor/cableTool.js` re-exports the first three; `tool.nodes` and `tool.lastClick` are the picker's.
  - Its UI numbers are in `src/files/rules/cableTool.json`: the defaults, the sliders' ranges, the
    hover and node colours, the hook markers, the double click's time and distance, and the object
    types counted as ground (`groundTypes`, the terrain).
- **The Properties "Cable tool" folder (`CableTool.folder`, called by `editor.js` `buildProps` while
  the tool is on)**: the path so far; node kind (auto: attach on an object, point elsewhere; or point,
  attach, curve, edges, surface); hook (auto, anchor, load, object, free, none); load in kg (shown
  only for a load hook); and a "New cable" folder with the cable's kind, drawn profile, material,
  diameter and slack. Buttons finish, remove the last node and cancel. Starting the tool clears the
  selection so the gizmo is out of the way.
- **Properties (`editor.js`, `editor/cablePanel.js`)**: a selected cable shows the model's parameters
  (`name`, `kind`, `diameter`, `slack`, `colour`, `width`, `profile`, `material`; the tool's "New
  cable" settings land here), a Links line naming the objects its nodes are attached or hooked to,
  and its Strands, Cable operations, Hooks and All cables folders. The object is `inert` (it does
  not burn) and has no voxels.
- **Selection and movement**: a cable is selected as any object. Its points live in its own frame, so
  the move and turn arrows move and turn the whole cable. `cable` is left out of the `+ Add` palette
  and out of `listObjectTypes`, because it is made by the Cable tool or `addCable`.

### Curves, edges, hanging, attached points, hooks, many cables (WP-CABLES3)

- **〰 Curves** (FEAT-395, `models/curve.js`, `editor/curveMarkers.js`): a `curve` object (+ Add › Other, or the
  assistant's `addCurve`) holds control points in its own frame, `curve: { type: 'bezier' | 'nurbs' | 'poly', points,
  weights?, degree? }` (`params.curveType` and `closed` win), drawn in Edit world only as its line; a click on its line
  selects it, its control points then have handles: drag one (Shift: onto what is under the pointer), one undo step.
  Properties' *Curve points* edit each point, add a span or a point, take the last off, and **🔌 A cable along it**.
  A squad's patrol path and a vehicle's lap are curves too (`cableSources.js` `curveOf`).
- **The Cable tool's curve nodes**: a click snaps to the curve's end or a control point within `cableShapes.json`
  `curve.snap` m, else takes the point at that distance along it (`pickOnCurve`); a second click on the same curve
  with *Curve: follow it* lays the nodes between (`curveStretchNodes`: `curve.alongSamples` a metre), so the cable
  runs along the curve. Every curve node follows the curve when its points move.
- **Edges** (FEAT-397): the drawn mesh under the pointer is read for its edges round the click (`meshEdges`: the
  vertices welded; an edge where its faces bend more than `edges.featureAngle`°, or a border; *every edge* for a
  terrain's grid), the nearest one taken alone, its chain or its loop (`edgeChain`: on through the straightest next
  edge under `edges.maxTurn`°); an object with no mesh gives its own `params.edges` or its box's twelve. Each vertex
  is an edges node on the object clicked (it follows it), pinned.
- **Lay: hang** (FEAT-398): the tool's *Lay* folder: *hang* lays the new cable in its catenary between its anchors
  (*slack* a share of each span); one anchor is enough: Enter makes a cable hanging *drop* m down to a free end,
  *length* longer coiled at its foot with *coil*. Anchors on objects are attach nodes: they follow them. A selected
  cable's strands hang or not in *Strands › hanging*.
- **🪝 Hooks in the view** (FEAT-407): a selected cable's *🪝 Click on the cable to hook it* (the hook's type and load
  beside it): a click on the cable puts a node there with the hook (`insertCableHook`), a click on a hook takes it off
  (`removeCableHookAt`: the node put in for it goes; on a hanging strand an inner node then hangs free). Each its own
  undo step; Esc ends it. The cable's nodes and hooks are drawn while it is on.
- **📎 Attached points and segments** (FEAT-404): each node row in *Hooks (path nodes)*: *📎 Attach to an object* (the
  next click on an object fixes the node there, `attachCablePoint`), *Let go of its object* and *Held along to the
  next node* (a segment).
- **Many cables at once** (FEAT-403): *Many cables at once*: all the scene's cables, this one's kind, or those ticked
  (`ed.cableMany`); width, diameter, kind, profile, material, colour and slack, each written to them all when let go
  (`editCablesNodes`), one undo step.

### A part of an object, and following in Play (WP-CABLES4)

A cable's node can be tied to a part of an object, not only the whole: a ship's mast or yard, a door's leaf, a rig's
bone or limb (FEAT-404 stage 2).

- **The data**: `path[i].attach.part` is the part's name, a node of the object's drawn model (a mesh, a group or a bone
  of its skeleton), and `attach.partLocal` the point in that part's frame when it was picked. A name is robust to a
  reload: the model's node names come back with it. `attach.local` (the object's frame) stays, so in the editor the
  node follows its object as before. An older scene's number in `part` (a voxel) loads as it was and means the whole.
- **The 🔌 Cable tool**: *Attach: to the part clicked* (on at the start: `cableTool.json` `defaults.attachPart`): a click
  on an object makes its attach node on the drawn part under the pointer (`render/cableFollow.js` `pickPart`): the
  mesh hit or its nearest named parent below the object, a skinned mesh's nearest bone; a name two nodes of the object
  share is passed over (it would be the wrong one after a reload). The hint names the part under the pointer; the
  node's row in *Hooks (path nodes)* and the Links line (`Ship › MainMast`) name it. 📎 *Attach to an object* on a
  finished cable takes the part clicked the same way. The assistant's `attachCable` takes `part` by name.
- **Compiled**: each pin on an object (an attach node, an object hook, an edges or surface node on one) carries
  `follow: { object, name, part?, partLocal? }` (`objects/cableSources.js` `cableFollowOf`, `models/cable.js`); a segment
  between two nodes on the same object follows it too. `sim/hangingCloth.js` `addBuiltNets` keeps them on the net
  (`sim/pinFollow.js` `followPin`).
- **In Play**: `sim/lines.js` `stepLines` puts every following pin where its object or part is now before the step
  (`followPins`), so the line is pulled along and swings after it. Where it is now: the part's drawn frame, or the
  whole object's (the props renderer's groups, given by `render/cableFollow.js` `installPartFrames` when the view's
  world is set: `render/view.js`); with nothing drawn, the simulation's moving body of the object (a car, a boat afloat:
  `cableShapes.json` `follow.movers`), from the pose it was built at; else it stays. The object is found by its number,
  or by its name when the numbering has changed; one not there yet is looked for again every `follow.retryEvery` line
  steps. A pin moved less than `follow.still` m is left (the line sleeps on). The sim takes the frames as numbers: it
  imports nothing from render/.

### The shared core (WP-CABLES3)

The Scene editor's 🔌 Cable tool and the Objects editor's 🔌 Lines tool lay a cable the same way:

| Shared | File | Scene (`cable` object) | Objects (`entry.lines`) |
|---|---|---|---|
| Picking, keys, double click | `objects/cablePick.js` | `editor/cableTool.js` | `objects/objCableTool.js` |
| Mesh edges, chains, loops | `objects/cableShapes.js` `meshEdges`, `edgeChain` | the drawn mesh hit | the object's mesh |
| Hanging | `hangLayout` (`sim/lines.js` `catenaryPoints`) | `strands[k].hang` | `lines[k].hang` |
| Hooks anywhere | `insertAt`, `nearestAlong` | `insertCableHook` | `lineWithHook`, `lineWithoutHook` |
| Many at once | `cableFieldPatch` / `editObjectLines` | Many cables at once | All lines |
| Curves | `objects/curveMath.js` | curve nodes | (stage 2) |

Its numbers are `src/files/rules/cableShapes.json`; the tool's ranges `cableTool.json`.

## An object's own lines and sails (WP-OBJCABLE)

A cable can also belong to an object of the 📦 Objects library (FEAT-450, the user's frigate: her hull, masts and yards
linked through ropes, her sails attached on them). These are not `cable` scene objects: they live on the object's
entry, in its own frame, and every copy placed in a scene has them.

```json
"lines": [
  { "id": "fore.shroud.port.0", "name": "Fore shroud port 0", "kind": "shroud",
    "nodes": [ { "part": "piece-6", "at": [-5.04, 21.6, 0.32] }, { "part": "piece-3", "at": [-4.3, 9.7, 5.9] } ] },
  { "id": "foreCourse.sheet.port", "kind": "sheet",
    "nodes": [ { "sail": "foreCourse", "corner": "footL", "at": [10.91, 13.85, 10.2] }, { "part": "piece-3", "at": [4.25, 12.3, 4.29] } ] }
],
"sails": [
  { "id": "foreCourse", "name": "Fore Course", "part": "piece-7", "replaces": ["Fore sails"],
    "corners": { "headL": [10.66, 21.9, 8.7], "headR": [10.66, 21.9, -8.7], "footL": [10.91, 13.85, 10.2], "footR": [10.91, 13.85, -10.2] } }
]
```

- `lines[k].kind`: `rope`, `stay`, `shroud`, `sheet`, `chain`, `wire` (`files/rules/objectLines.json` `kinds`:
  each a `LINE_KINDS` rope, `hemp`, `hemp_stay`, `hemp_shroud`, `hemp_sheet`, `chain`, `wire`, with its slack as a
  share of the path's length and its editor colour). `slack` and `diameter` override the kind's.
- `nodes[i]`: `{ part, at }`: the piece (`objects/pieces.js` id) it is tied to and the point (object frame); or
  `{ sail, corner, at }`: tied to a sail's corner, so the line is that sail's sheet.
- `sails[k]`: four corners; its head (`headL` to `headR`) laced to `part` (its yard), its foot corners its clews;
  `material` (default `sailcloth`), `spacing`, and `replaces` (mesh parts it stands for).
- `objects/objectLines.js`: `normalizeObjectLines`, `normalizeObjectSails` (called by `normalizeEntry`: an
  entry without them has no such fields), `newObjectLine`, `sailOnBox` (a sail hung from a part's box),
  `sailCloth` (the built cloth: its outline, its head's lacing pins, its clews' `sheet` pins), `objectFrameOf`
  (the editor mesh's frame to the object's), `objectLinesBuilt(entry, scale)` and `embeddedLines`.
- **Placed** (`public/library/models/imported.json` `build`): `objectLinesBuilt` gives `built.lines` (each node a pin at its
  distance along the line: every end tied where it is) and `built.cloths` (each sail), so `placeObject` hands them to
  `addBuiltNets` as any model's; the parts a sail `replaces` are hidden by `render/statue.js` (`hideParts`) and left
  out of the object's voxels. A scene keeps them in its copy of the object only while they are small
  (`embedMax` characters); else the library's are used.
- **Distance** (`objectLines.json` `lod`): past `solveWithin` m from the eye the solver does not step them
  (`sim/lines.js` `stepLines`: `N.solveWithin`); past `stripBeyond` m `render/ropes.js` draws a line as a flat
  strip facing the eye (`drawStrip`: two triangles a segment, each side) instead of a six-sided tube.
- **Editor**: the Objects editor's Physics › 🔌 Lines and sails (`objects/objCableTool.js`, see
  [the Objects editor](../editor/objects-editor.md#-lines-and-sails-wp-objcable-feat-450)).
- **The frigate** (`ships/ships/frigate`): `objects/shipObject.js` `frigateRigging` turns her layout's standing
  rigging (`frigateLayout().rigging`: shrouds, futtock shrouds, backstays, stays, bobstays, bowsprit shrouds; 133
  lines) and the fore mast's three square sails with their six sheets into her entry's lines and sails, each node
  tied to the part of the mesh's nearest region. The code-made frigate (`library/models/frigate.json`, drawn by
  `render/frigate.js`) is unchanged.

## Agent API

The assistant calls the same model through an edit tool in `editor/assistantTools.js` and a plan in
`editor/assistantSceneTools.js`. Both use the shared commands in `editor/cableCommands.js`. Plans
change a copy of the scene, return a preview unless `apply: true` is given, and are one undo step
when applied. All return `{ summary, ghost, select, result }`, and bad values throw an error and
change nothing.

- **`createCable`** (built, FEAT-394; in the `scene` group): `points` (at least two `[x, y, z]`
  world points) or `strands` (`[{ name?, kind?, diameter?, slack?, colour?, points, hooks? }]`),
  optional `hooks` aligned with the points (`{ type: anchor|object|load|free, load (kg), strength,
  voxel, object, at }`), `kind`, `diameter`, `slack`, `colour`, `name`, `rotation`. Creates the
  cable object with world points mapped into its frame. `addCable` is kept as its old name.
- **`editCable`** (built): find the cable by `id` or `name`, then change `rename`, `kind`,
  `diameter`, `slack`, `colour`; or one strand’s overrides with `strand` (and `clear: true`).
- **`addPathNodes`** (built): find the cable, then append world `points` (and optional `hooks`
  aligned with them) to `strand` (default 0; a new strand index appends a strand).
- **`addHook`** / **`removeHook`** (built, FEAT-407): find the cable, then pick a path node by
  `point` index or `near` (the nearest to a world point). `addHook` sets an `anchor`, `load`
  (`load` kg), `object` (`object` id or name) or `free` hook; `removeHook` removes the explicit
  hook so the point is a plain anchor again.
- **`splitCable`** (built, FEAT-406): several strands become one cable each (the original is
  replaced unless `keepBundle: true`), with each strand’s overrides resolved into the new cable’s
  params; a one-strand cable splits at path node `at` (1 to n − 2) into two cables that share the
  joint point.
- **`importBlenderCables`** (built, FEAT-400, JSON cable paths only): `cables` (already parsed), or
  `data` (JSON text, data URL or base64; through MCP, `file` reads a local JSON file), with
  `axis` (`blender` default: `[x, y, z]` Z-up becomes `[x, z, −y]`; `engine` keeps it) and
  `scale`. Each entry becomes a cable object (points, hooks, strands). A `.blend` file is refused
  with a clear message: no `.blend` parser exists.

### The cables group (WP-CABLES3)

Built, in the assistant's `cables` group (`editor/assistantTools.js`, plans in `editor/assistantSceneTools.js`), each
one undo step when applied:

- **`addCurve`** / **`editCurve`** (FEAT-395): a curve through world control points (`type` bezier, nurbs or poly,
  `closed`); change its name, type, closed, all its `points` or `move: { index, to }`: the cables on it follow.
- **`addCableFromCurve`** (FEAT-395): `curve` from `t0` to `t1` (0..1), or to another curve (`to: { curve, t }`,
  `hang` to hang between them).
- **`addCableFromEdges`** (FEAT-397): an `object`'s `edge` (its own edges or its box's) alone, its chain or loop
  (`mode`), or the vertices given (`points`, `closed`).
- **`addHangingCable`** (FEAT-398): `anchors: [{ point, object? }]`, `hangSlack`; one anchor: `drop`, `length`, `coil`.
- **`attachCable`** (FEAT-404, 398): `op` attach (a node by `point`, `end` or `near` to an `object` at `at`), detach,
  segment, unsegment, hang, unhang.
- **`setCableHook`** (FEAT-407): `op` add (at `near` or `s` m along: a node put in) or remove (`point` or `near`).
- **`editCables`** (FEAT-403) is in the group too.

Still planned (stage 2): `addCableOnSurface` (FEAT-396), `addCableBundle` (FEAT-399), `insulateCables` (FEAT-401),
`addRopeStructure` (FEAT-402), `cableFromMesh` (FEAT-405), `joinCables` (FEAT-406). They return the same result shape
as `createCable`: `{ summary, ghost?, select, result }`.

## Mapping: FEAT-394 to FEAT-407

| Item | What it adds | In the data model | Editor tool / agent tool | State |
|---|---|---|---|---|
| FEAT-394 | Click points on geometry to add a cable | `cable.strands[0].path` of `{ point }`; `params.kind`, `diameter`, `slack`, `colour`, `name`; one anchor pin per point | `🔌 Cable` (`editor/cableTool.js`); `addCable` (`scenePlans.addCable`) | Built |
| FEAT-395 | Cables between points of curves | `path[i].source = { curve, t }`; the point follows the curve when its points move | Curve nodes (snap, follow), the curve object and its handles; `addCurve`, `editCurve`, `addCableFromCurve` | Built (WP-CABLES3) |
| FEAT-396 | Draw cables on geometry or planes | Points sampled on a surface or plane with `path[i].source = { object, face, bary }` or a plane reference | Surface draw brush; `addCableOnSurface` | Planned |
| FEAT-397 | Cables along mesh edges | Path as a polyline of edge vertices with `path[i].source = { object, edges }`; pins at vertices and ends | Edges node kind (edge, chain, loop); Objects › Lay a line along edges; `addCableFromEdges` | Built (WP-CABLES3) |
| FEAT-398 | Hanging cables from objects | Ends and hooks attached to objects (`path[i].attach`, `hook.type: 'object'`); one anchor lets the rest hang free, in its catenary or coiled | *Lay: hang*; Objects › Hang a line; `addHangingCable` | Built (WP-CABLES3) |
| FEAT-399 | Massive numbers of cables between selected faces | `cable.batch = { fromFaces, toFaces, count, seed, layout }`; one solver line per strand near the camera, lower detail and instanced draw far or still | Face selection and bundle tool; `addCableBundle` | Planned |
| FEAT-400 | Use Blender physics to simulate cables | Import a baked path into `path` (or `cable.baked`) as a cable; export the engine's `path` to Blender; the solver is the engine's unless the baked path is played | Import / export action; `importBlenderCables` (JSON paths) | Partly built: JSON cable path import as cable objects; baked playback, export and `.blend` parsing planned |
| FEAT-401 | Insulation between selected cables or objects | `strands[k].insulation = { thickness, material, from, to }` or a covering object around the selected paths; it follows the simulated cable | Insulation tool; `insulateCables` | Planned |
| FEAT-402 | Rope-like structures between selected cables or objects | Generated lines (`cable.structures` or their own cable objects) pinned to the selected cables and objects; presets tie, wrap, coil, weave | Rope structure tool; `addRopeStructure` | Planned |
| FEAT-403 | Edit many cables at once: width and profile | Shared `params.width`, `profile`, `material`, `colour`, `diameter`, `kind`; each strand can override them; one undo step for many cables | Many cables at once; Objects › All lines; `editCables` | Built (WP-CABLES3) |
| FEAT-404 | Geometry as segments and end points | `path[i].attach = { object, part, point, local }` for an end or a point; `segment = { from, to }` for a straight or bent part along an object | 📎 Attach, Let go, Held along (segment), a part of the object by its name; `attachCable` | Built (WP-CABLES3; a part, followed in Play: WP-CABLES4) |
| FEAT-405 | Create cables based on meshes | `cable.from = { object, mesh, method }` turns a mesh's centre line or edges into `path`; a mesh can also be the drawn profile | Mesh picker; `cableFromMesh` | Planned |
| FEAT-406 | Split cables with multi-curve profiles into separate cables | `cable.strands` holds the curves; split makes one cable object per strand (shared points where they meet), join puts them back | Split / join actions; `splitCable` (built), `joinCables` (planned) | Split built (assistant); join and editor action planned |
| FEAT-407 | Add and remove hooks at cable points | `path[i].hook = { type, strength, voxel, load, at }`; built into `setPin`, `addLoad`, `unpin` (anchor, object pin or load) | 🪝 Hooks in the view; Objects › Hooks on a line; `addHook`, `removeHook`, `setCableHook` | Built (WP-CABLES3) |

## Limits of the built part

- The assistant cable tools (`createCable`, `editCable`, `addPathNodes`, `addHook`, `removeHook`,
  `addStrand`, `removeStrand`, `splitCable`, `importBlenderCables`) work on strands, path nodes, hooks and per-strand overrides
  through `editor/cableCommands.js`. The editor tool makes one strand per cable, its nodes hooked as
  the tool's hook setting says (auto: an object hook on an attach node, an anchor elsewhere); mesh
  sources, join and baked playback are not in the code yet.
- The editor tool adds and removes points only while drawing; a finished cable's hooks and strands
  can now be added/removed from the Properties panel, but points and sources are still edited by the
  assistant tools, and the Properties show the cable's parameters.
- An `object` hook and an attached point follow their object when it is moved in the editor (and the scene is built
  again) and in Play (WP-CABLES4); a part followed in Play only where its object is drawn by the props renderer, and
  in the editor a part posed apart from its object is not followed ([known limitations](../known-limitations.md#the-editors-tools)).
- A hanging strand is laid in its catenary in the cable's own frame (down is its `-y`): a cable tilted with the gizmo
  hangs along its tilt until the solver lets it fall.
- `importBlenderCables` reads a Blender cable JSON export (points, optional hooks and strands) in
  Blender’s Z-up frame; it does not parse `.blend` files and does not export the engine's paths.
- The cable starts straight through its points. With slack or gravity it sags and swings when the
  simulation runs in Play. With two points and extra length, the built line uses the catenary the
  solver gives it.
- `render/ropes.js` draws the kind's look (laid, braid, kernmantle, wire, chain, cord) and a small
  marker at each hook; profile, width, material, insulation and mesh drawing come with FEAT-401,
  FEAT-403 and FEAT-405.

## History

WP-CABLES4 (round 517, FEAT-404 stage 2, FEAT-398, 2026-12-31): a cable's node on a part of an object by its name (the
Cable tool's pick, the assistant's `attachCable` `part`), and every pin on an object or a part of it followed in Play
(`sim/pinFollow.js`, `render/cableFollow.js`; `test/cables4.test.js`).

WP-CABLES3 (round 365, FEAT-395, 397, 398, 403, 404, 407, 2026-12-30): the curve object and its handles, curve nodes
that snap and follow, edges from the drawn mesh in chains and loops, hanging cables (one anchor or many), hooks anywhere
in the view, attached points and segments, many cables at once, in both editors through one core
(`objects/cableShapes.js`, `objects/curveMath.js`), and the assistant's cables group (`test/cables3.test.js`).

WP-OBJCABLE (round 348, FEAT-450, 2026-12-30): the picking became the shared core `objects/cablePick.js`; an object's
own lines and sails (`objects/objectLines.js`), the Objects editor's 🔌 Lines tool, every placed copy's on the solver,
and the library frigate rigged so (`test/objCable.test.js`).


[FEAT-394..407 in the plan](../../plans/PLAN.md) (simulation area; added 2026-12-28 from the user's
cable request). FEAT-394 was built with `models/cable.js`, `editor/cableTool.js`, `addCable` and
`test/cable.test.js`. The shared cable commands and assistant tools for `createCable`, `editCable`,
`addPathNodes`, `addHook`, `removeHook`, `splitCable` and `importBlenderCables` followed on
2026-12-28. WP-CABLEUX (round 342, 2026-12-30, the user's browser check) made the editor tool a
click-to-link tool: only the 🔌 button in the sub navigation, its settings in Properties, auto
attach or point nodes, hover feedback and double click to finish (`test/cableUx.test.js`).
