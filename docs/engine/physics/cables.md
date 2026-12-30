# Cables: one data model, the editor and the assistant

A cable placed in a scene is one `cable` scene object. One compass turns it into nets of the line
solver ([lines, cloth and soft bodies](lines-cloth-and-soft-bodies.md#one-line-simulation-ropes-cables-chains-and-cloth)),
and the editor tool and the assistant tool use the same object and the same helpers. This page gives
the model as built for FEAT-394, the fields the rest of the cable plan (FEAT-395 to FEAT-407) extends
it with, and the mapping from each item to the model and the tools.

**Status (2026-12-28):** FEAT-394 is built: the cable scene object, its normalization, strands
and path nodes, hooks, compile to the line solver, scene save and load, and hook markers. The
shared cable commands and their assistant tools are built: `createCable` (FEAT-394), `editCable`,
`addPathNodes`, `addHook`, `removeHook`, `splitCable` (FEAT-406, split only; join is planned) and
`importBlenderCables` (FEAT-400, JSON cable paths only). The remaining fields and tools below are
the shared shape the plan targets; they are marked **planned** and are not in the code yet.

Main files: `models/cableData.js` (pure normalization, shared with scene files), `models/cable.js`
(the model, `cableObject`, `cableObjectFromStrands`, `compileCableLines`), `models/cableCommands.js`
(the shared cable commands), `files/sceneFile.js` (save and load normalization),
`editor/cableTool.js`, `models/cablePick.js` (the picking both cable tools share), `editor/assistantSceneTools.js` (`scenePlans.createCable`, `editCable`,
`addPathNodes`, `addHook`, `removeHook`, `splitCable`, `importBlenderCables`),
`editor/assistantTools.js` (the same tools in the `scene` group; `addCable` is kept as the old name
of `createCable`), `scripts/mcpFiles.mjs` (`file` -> `data` for `importBlenderCables`),
`models/voxelizer.js` (`placeObject` gives the model its object), `sim/hangingCloth.js`
(`addBuiltNets`), `sim/lines.js` (`makeLine`, `setPin`, `addLoad`, `unpin`), `render/ropes.js`
(tubes and hook markers), `files/rules/cableTool.json` (the editor tool's UI numbers). Tests:
`test/cable.test.js`, `test/cableUx.test.js` (the editor tool's linking and Properties, the shared core),
`test/objCable.test.js` (an object's own lines and sails, below).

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
  and compiles them to pins and loads of the line solver. The object hook pins at the hook's point
  today; following the target object's motion is planned with FEAT-404.

`models/cableData.js` normalizes the object (`normalizeCableNode`): params get their defaults and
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
| `path[i].hook` | FEAT-407 | **Built in the model:** normalized, compiled to pin/load/hook mark, saved and loaded. Hook editing in the view and the assistant tool are planned. |
| `path[i].attach` | FEAT-404 | The point is fixed to a part of another object: `{ object, part?, point, local }`. Its world position follows that object. An edge between two attached points can act as a straight or bent segment (`segment: { from, to }`). |
| `path[i].source` | FEAT-395, FEAT-396, FEAT-397 | The point is sampled from something else: a curve (`{ curve, t }`), a surface (`{ object, face, bary }`), or a mesh edge chain (`{ object, edges }`). It moves when the source moves. |
| `strands[k].profile`, `width`, `material` | FEAT-401, FEAT-403, FEAT-405 | The drawn cross-section (`round`, `flat`, `stranded`, `tube`, or a mesh), its width, and its material. `params.kind` and `diameter` still drive the solver. |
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
  - The picking is the shared core in `models/cablePick.js` (WP-OBJCABLE), also the Objects editor's 🔌 Lines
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

### Planned editor operations (same object, same helpers)

- A shared **path picker** for geometry clicks, curve points, mesh edges, face points and surface
  strokes. Each picker returns world points plus the source references stored in `path[i].source`
  (FEAT-395, FEAT-396, FEAT-397).
- **Hook handles** on a cable (FEAT-407): add a hook at a point or distance, choose pin, load or
  object anchor, remove it. Each change writes `path[i].hook`, one `snapshot()` and rebuild.
- **Attach** a point or an end to an object or part (FEAT-398, FEAT-404), with a picker for the object
  and the surface point.
- **Multi-cable Properties** (FEAT-403): select many cables, set width, diameter, kind, profile,
  material and colour in one step, one undo step, values kept per cable in the scene file.
- **Insulation** (FEAT-401), **rope structures** (FEAT-402), **mesh to cable** (FEAT-405) and
  **join** of cables (FEAT-406) as tools that write the same fields.
- **Hanging cable** tool (FEAT-398): pick one or two objects or points; one anchor leaves the rest of
  the cable free and hanging.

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
- `models/objectLines.js`: `normalizeObjectLines`, `normalizeObjectSails` (called by `normalizeEntry`: an
  entry without them has no such fields), `newObjectLine`, `sailOnBox` (a sail hung from a part's box),
  `sailCloth` (the built cloth: its outline, its head's lacing pins, its clews' `sheet` pins), `objectFrameOf`
  (the editor mesh's frame to the object's), `objectLinesBuilt(entry, scale)` and `embeddedLines`.
- **Placed** (`models/imported.js` `build`): `objectLinesBuilt` gives `built.lines` (each node a pin at its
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
  tied to the part of the mesh's nearest region. The code-made frigate (`models/frigate.js`, drawn by
  `render/frigate.js`) is unchanged.

## Agent API

The assistant calls the same model through an edit tool in `editor/assistantTools.js` and a plan in
`editor/assistantSceneTools.js`. Both use the shared commands in `models/cableCommands.js`. Plans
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

### Planned agent tools (same plans and helpers)

| Planned tool | Item | Arguments (outline) |
|---|---|---|
| `addCableFromCurve` | FEAT-395 | curve or path id, start and end points (`t`), optional kind, slack |
| `addCableOnSurface` | FEAT-396 | object or plane, points on it, optional kind |
| `addCableFromEdges` | FEAT-397 | object id, edge or edge loop ids, optional kind |
| `addHangingCable` | FEAT-398 | one or two objects or points, hang length or slack, optional coil |
| `addCableBundle` | FEAT-399 | two face sets, count, seed, layout, kind, diameter |
| `insulateCables` | FEAT-401 | cable or object ids, thickness, material |
| `addRopeStructure` | FEAT-402 | selected cable or object ids, preset (`tie`, `wrap`, `coil`, `weave`), kind |
| `editCables` | FEAT-403 | cable ids or a selection, width, diameter, kind, profile, material, colour |
| `attachCable` | FEAT-404 | cable id, point or end, object or part, point on it |
| `cableFromMesh` | FEAT-405 | object or mesh name, method (`centerline`, `edges`, `tube`), keep guide |
| `joinCables` | FEAT-406 | cable ids to join |
| `setCableHook` | FEAT-407 | cable id, distance or point, add or remove, hook type and load |

All of these must return the same result shape as `createCable`: `{ summary, ghost?, select, result }`.

## Mapping: FEAT-394 to FEAT-407

| Item | What it adds | In the data model | Editor tool / agent tool | State |
|---|---|---|---|---|
| FEAT-394 | Click points on geometry to add a cable | `cable.strands[0].path` of `{ point }`; `params.kind`, `diameter`, `slack`, `colour`, `name`; one anchor pin per point | `🔌 Cable` (`editor/cableTool.js`); `addCable` (`scenePlans.addCable`) | Built |
| FEAT-395 | Cables between points of curves | `path[i].source = { curve, t }`; the point follows the curve when its points move | Curve picker; `addCableFromCurve` | Planned |
| FEAT-396 | Draw cables on geometry or planes | Points sampled on a surface or plane with `path[i].source = { object, face, bary }` or a plane reference | Surface draw brush; `addCableOnSurface` | Planned |
| FEAT-397 | Cables along mesh edges | Path as a polyline of edge vertices with `path[i].source = { object, edges }`; pins at vertices and ends | Edge picker; `addCableFromEdges` | Planned |
| FEAT-398 | Hanging cables from objects | Ends and hooks attached to objects (`path[i].attach`, `hook.type: 'object'`); one anchor lets the rest hang free, in its catenary or coiled | Hanging cable tool; `addHangingCable` | Planned |
| FEAT-399 | Massive numbers of cables between selected faces | `cable.batch = { fromFaces, toFaces, count, seed, layout }`; one solver line per strand near the camera, lower detail and instanced draw far or still | Face selection and bundle tool; `addCableBundle` | Planned |
| FEAT-400 | Use Blender physics to simulate cables | Import a baked path into `path` (or `cable.baked`) as a cable; export the engine's `path` to Blender; the solver is the engine's unless the baked path is played | Import / export action; `importBlenderCables` (JSON paths) | Partly built: JSON cable path import as cable objects; baked playback, export and `.blend` parsing planned |
| FEAT-401 | Insulation between selected cables or objects | `strands[k].insulation = { thickness, material, from, to }` or a covering object around the selected paths; it follows the simulated cable | Insulation tool; `insulateCables` | Planned |
| FEAT-402 | Rope-like structures between selected cables or objects | Generated lines (`cable.structures` or their own cable objects) pinned to the selected cables and objects; presets tie, wrap, coil, weave | Rope structure tool; `addRopeStructure` | Planned |
| FEAT-403 | Edit many cables at once: width and profile | Shared `params.width`, `profile`, `material`, `colour`, `diameter`, `kind`; each strand can override them; one undo step for many cables | Multi-cable Properties; `editCables` | Planned |
| FEAT-404 | Geometry as segments and end points | `path[i].attach = { object, part, point, local }` for an end or a point; `segment = { from, to }` for a straight or bent part along an object | Attach handles and segment picker; `attachCable` | Planned |
| FEAT-405 | Create cables based on meshes | `cable.from = { object, mesh, method }` turns a mesh's centre line or edges into `path`; a mesh can also be the drawn profile | Mesh picker; `cableFromMesh` | Planned |
| FEAT-406 | Split cables with multi-curve profiles into separate cables | `cable.strands` holds the curves; split makes one cable object per strand (shared points where they meet), join puts them back | Split / join actions; `splitCable` (built), `joinCables` (planned) | Split built (assistant); join and editor action planned |
| FEAT-407 | Add and remove hooks at cable points | `path[i].hook = { type, strength, voxel, load, at }`; built into `setPin`, `addLoad`, `unpin` (anchor, object pin or load) | Hook handles on the cable; `addHook`, `removeHook` (built) | Assistant hooks built; editor hook handles planned |

## Limits of the built part

- The assistant cable tools (`createCable`, `editCable`, `addPathNodes`, `addHook`, `removeHook`,
  `addStrand`, `removeStrand`, `splitCable`, `importBlenderCables`) work on strands, path nodes, hooks and per-strand overrides
  through `models/cableCommands.js`. The editor tool makes one strand per cable, its nodes hooked as
  the tool's hook setting says (auto: an object hook on an attach node, an anchor elsewhere); mesh
  sources, join and baked playback are not in the code yet.
- The editor tool adds and removes points only while drawing; a finished cable's hooks and strands
  can now be added/removed from the Properties panel, but points and sources are still edited by the
  assistant tools, and the Properties show the cable's parameters.
- An `object` hook pins the cable at the hook's point and keeps the target name; it does not follow
  the target object's motion yet.
- `importBlenderCables` reads a Blender cable JSON export (points, optional hooks and strands) in
  Blender’s Z-up frame; it does not parse `.blend` files and does not export the engine's paths.
- The cable starts straight through its points. With slack or gravity it sags and swings when the
  simulation runs in Play. With two points and extra length, the built line uses the catenary the
  solver gives it.
- `render/ropes.js` draws the kind's look (laid, braid, kernmantle, wire, chain, cord) and a small
  marker at each hook; profile, width, material, insulation and mesh drawing come with FEAT-401,
  FEAT-403 and FEAT-405.

## History

WP-OBJCABLE (round 348, FEAT-450, 2026-12-30): the picking became the shared core `models/cablePick.js`; an object's
own lines and sails (`models/objectLines.js`), the Objects editor's 🔌 Lines tool, every placed copy's on the solver,
and the library frigate rigged so (`test/objCable.test.js`).


[FEAT-394..407 in the plan](../../plans/PLAN.md) (simulation area; added 2026-12-28 from the user's
cable request). FEAT-394 was built with `models/cable.js`, `editor/cableTool.js`, `addCable` and
`test/cable.test.js`. The shared cable commands and assistant tools for `createCable`, `editCable`,
`addPathNodes`, `addHook`, `removeHook`, `splitCable` and `importBlenderCables` followed on
2026-12-28. WP-CABLEUX (round 342, 2026-12-30, the user's browser check) made the editor tool a
click-to-link tool: only the 🔌 button in the sub navigation, its settings in Properties, auto
attach or point nodes, hover feedback and double click to finish (`test/cableUx.test.js`).
