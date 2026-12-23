# Plan 3, phases GA–GQ (history)

*History: this is part of [Plan 3](../PLAN3.md), split by phase group; the index of all phases is in [the history](README.md).*
*Before: [Plan 3, phases FO–FZ](plan3-fo-fz.md). After: [Plan 3, phases GR–HB](plan3-gr-hb.md).*

## Phase GA — Panes resized and moved; the board's zoom; members moved; the group's first pick (`panes2`)

(Branch `panes2`, from FY's merge: what FY left, [FEAT-57](features-plan.md) and [FEAT-58](features-plan.md).)
How each works: [editor-and-tools.md](../../engine/editor/editor.md#panes-resized-and-moved).

- **Panes resized** (ui/panes.js, every module through the one module): a docked pane's inner edge is dragged (the
  gap beside it lights; a hit test over the panes' boxes, `edgeAt`); kept between 180 and 640 px (a bottom pane
  110 px to half the window) and so that the view keeps 360 × 220 px (`fitDocks`: both side docks shrink in
  proportion); a double-click: as it was. Remembered per module (`fireSim.paneLayout`).
- **Panes moved**: the ⠿ beside the ✕ (or the pane's heading) dragged to the left, right or bottom edge, onto another
  pane (the two as tabs) or anywhere (it floats there, kept in the window); drop zones shown while dragging, Esc
  leaves it; a click on the ⠿ is the same as a menu. Two panes on an edge stack (a share each; side by side at the
  bottom). A module left as it was keeps its CSS; a changed edge is placed by `paneLayout` and the stage's root
  gets `--dockL` / `--dockR` / `--dockB`: the Rig's and the Groups' strips, the Rig's read-out, Edit world's palette
  follow; the view is framed between the docks measured (`docksOver`: floating panes frame nothing, a bottom one
  lifts the picture; the Rig's frame uses it too). The movie's timeline goes to the bottom or floats; the Story's
  side panel (a flex child) left, right or floating. **▦ View → Reset layout** puts back places and sizes.
  MCP: `setPanes` takes `dock` and `size`.
- **The Story board's zoom and pan** (story/boardOps.js `fitView`, `zoomView`, `panView`, `nodesInBox`): the wheel
  zooms about the mouse (a trackpad's pinch, Ctrl+wheel, in finer steps), + / − / 0 (fit), a − % + ⤢ box, the
  board's menu; the empty board dragged pans (a click still clears the selection), the middle button or Space
  anywhere, Shift+wheel across; **Shift+drag** on the empty board box-selects (Shift was free there; Shift-click
  on a node still adds it); a minimap once zoomed or panned (click or drag in it). Kept per story. The menus'
  "here", a node dragged and drag-to-connect work at any zoom.
- **Groups: a member moved on the stage**: its figure (picked by its feet or middle on the screen: a flock aloft as a
  herd) dragged onto another's place: the two change places (`swapMembers`, one undo step, the list follows; rings
  at the one taken and where it goes); a click picks it in the list. No formation keeps a member's own offset, so
  a move is a swap. The members' list: right-click (Make the leader, a place forward or back, Undo, Take out).
- **The group's first pick**, measured (headless Chrome, the longest frame from the pick till 4 s after): it is the
  stage's shader programs compiled the first time (the editor stage is its own WebGL context), so it depends on
  Chrome's program cache: warm, the starlings 183 ms, the deer 150–333 ms, the fire team 0.5–0.6 s; half warm
  4.7–5.5 s; an empty profile 60–75 s, before and after alike (FY's 3.9 s was one of these). The figures are now
  made a few a frame (`BUILD_MS`: no frame spends more than ~25 ms making them; the starlings all in by
  0.2–0.6 s, the deer by 0.12–0.23 s), the renderers given one stable view of the preview world (a new one a
  frame had made the men's pool and the apes anew every frame). The background compile (render/asyncCompile.js,
  render/stage.js `compileAsync`) was tried and measured: on a cold cache it moved the stop (59 s, at the pick
  instead of the module's opening) and left the home ring out for ~10 s, so it is opt-in (`?groupsAsync=1`).
- **The context menu elsewhere** (ui/contextMenu.js): Edit world's outliner (an object: Rename, Duplicate, Focus,
  Into the one above, Out, Delete), the Groups' members (above).

Tests: test/panes.test.js (every module at 1280×720, 1366×768, 1920×1080 with its docks at their smallest, largest,
too small and too large, open or folded, with and without a bottom strip: no overlaps, the view keeps its
minimum; `paneLayout` stacked, tabbed, bottom, floating; a pane resized, moved, tabbed, floated, kept, Reset; the
drop zones; the board's view; members swapped, the members' menu), 14 there; topBar 4, story 5, groups 11, groupsStage 5, rigAgents 10, editorStages 7, assistant 14, projects 12, help 8, materials 7; `node scripts/scenes.mjs check`: all 112 example projects and 47 library examples match. In the browser (headless Chrome,
1366×768): Edit world's outliner resized by its edge (the palette after it), moved to the right (stacked with the
properties), to the bottom, the properties floated (in the window), Reset layout; the Rig's properties resized and
its outliner moved to the bottom (the strip above it, the read-out after the left edge); the Groups' members tabbed
with the properties; the Story board zoomed out by the wheel and panned by a drag, a moment added there by the
menu (at the mouse), a choice dragged from a handle, a box selected, + and 0, its side panel floated; the fire
team's medic dragged onto the officer's place (they changed places; undone); the outliner's and the members'
menus; windowEntry, dunes and windowEntry in Edit world loaded with no page errors.

What's left: [FEAT-70](features-plan.md) (stacked panes share an edge equally, no snapping, the Objects' strip and a
bottom dock, keys for moving, Hide / show in the outliner, the film pane's menu, FY's folding leftovers) and
[FEAT-71](features-plan.md) (the Groups' programs ahead: one context or a warmed cache; the starlings' frame cost;
members' own places in a formation).

## Phase GB — No voxel cubes after an edit (`rebuildKeep`)

FEAT-45: placing a group in `dunes` drew the beach as stepped voxel terraces for 10–30 s. Measured first (headless
Chrome on the laptop's GPU, quality medium, Edit world; from the edit to the surface whole again, the frames that drew
the cubes):

| scene, edit | before: cubes for | cube frames | after: cubes | chunks meshed again |
| --- | --- | --- | --- | --- |
| dunes, a group placed (612 chunks) | 20.1 s | 100 | none | 0 |
| dunes, a plain rebuild | 7.7 s | 80 | none | 0 |
| dunes, a crate placed | 8.1 s | 82 | none | 12, done in 1.2 s |
| windowEntry, a group placed (416) | 17.3 s | 20 | none | 0 |
| rescueTeam, a group placed (784) | 37.0 s | 88 | none | 0 (508 before the vegetation fix) |
| portCity, a group placed (405) | 28.5 s | 49 | none | 0 |

What it was: (1) every edit builds the place's world again (main.js `load(scene, false)`: createSimulation, 0.2–1.2 s),
a new world object, and render/worldSurface.js `setWorld` threw the whole surface away: every chunk dirty, `ready`
false, the voxel cubes drawn till the last chunk came back from the two mesh workers, which share the frame with the
figures' loading after a group is placed (frames of 3–9 s). (2) Placing any object re-rolled the forests: the
generated vegetation (voxelizer.js expandVegetation) comes after the scene's own objects and was seeded by its index
there, so one more object gave every tree another shape and leaf fill: a group in rescueTeam changed 154 000 voxels
and 508 of its 784 chunks. (3) The chunk hash held the chunk's detail (lod), never hashed again when the detail changed,
so at the next change of the world's shape anywhere ~75 far chunks were meshed again for nothing (12–45 s on dunes).

What was done:
- **The surface carried over** (render/worldSurface.js `carry`): main.js marks the world built by a restart
  `rebuildOf` the one it replaces; setWorld, for a world of the same frame (`sameFrame`), keeps the chunks and
  batches, drawn as they are, and compares the two worlds (`changedColumns`: material, hidden flag, colour, finish,
  four bytes at a time; the crowns' cover; 7–50 ms): only the chunks within chunkHash's margin of a changed column are
  marked (`markChunks`, a summed-area table), meshed nearest first in the workers; a batch's old mesh is drawn till all
  its chunks are back. Every batch is shaded again from the new world; the hashes are swept after as a check. `ready`
  stays, so no cubes. Not taken (meshed anew as before): another size, a scene opened, a place crossed into.
- **Generated vegetation seeded by its place among it** (voxelizer.js `seedAt`: the build's rng and a crown's leaf
  fill), not by its owner index; BAKE_VERSION 2.
- **The chunk hash without the detail** (`chunkHash`): a change of detail marks the chunk itself.
- Tests (test/viewKeep.test.js): a place built again keeps its meshes and meshes nothing; with a change, only round
  it and the same triangles as a fresh meshing; another size not carried; changedColumns and markChunks; an object
  added leaves the generated forest as it was.

Left (ENG-80, ENG-81, ENG-82):
- An edit still builds the whole world again (0.2–1.2 s in one frame); placing a group, which adds no voxels, need not
  rebuild them at all.
- After a group is placed the frames of the figures' loading are 3–9 s long (seen with or without this change): the
  view stands still meanwhile.
- An object deleted or moved in the list still re-rolls the objects after it (their seeds are their indices).

## Phase GC — The load time and the frame at medium (`perfLoad`)

The load measured by its phases and cut (ENG-6), the frame at medium measured in five scenes and one cause cut (ENG-5).
Measured in headless Chrome on D3D11 at medium on the laptop, shared with other agents (cold: a new profile; warm: the
same profile after a clean close).

**The load, windowEntry** (the loading screen lifted): before 42.5 s cold, 31.1 s warm; after 23.9–24.6 s cold,
20.1–20.2 s warm (before the figures' stand-in, which removes the wait for their program).

What was found and done:
- `fire.loadTimes()` (src/ui/loadTimes.js): the load's phases (modules, world, view, first frame, bake, surface,
  programs, figures, ready).
- Behind the loading screen 35 of the first 45 s went to full frames no one sees: the scene is drawn every 300 ms there
  (`loadDrawMs`, `?loadDraw=0`), the frames between still mesh and check the compiles; the post passes wait for their
  programs (the scene alone into the composer's target meanwhile).
- Programs ordered: the figures' first at a world's first frame, the small ones (stand-ins, shadow depth) first in the
  background compile, the surface's, the sky dome's environment and the fluid wall's (once with the scene's fog: it was
  compiled before the fog, a variant never drawn, ~7 s) ahead of their first use.
- **The figures' program is slow because of its own code**: compiled alone on D3D it takes 48.7 s (51.1 s with three's
  own light loops, 39.7 s without sheen; a plain standard material with the same lights, fog and skinning 0.55 s): the
  camouflage's noise loops, the hash loops and the part-id branches in operator/shader.js. The figures are now drawn by
  a **stand-in** (`makeOperatorLite`: the same skinned body, lit as a standard material, a flat colour per part) while
  their program compiles; the loading screen and `sceneReady` wait for the stand-in only, and the figures switch to
  the full program everywhere when it is ready. A cut inside the program (each noise once for all parts, a5ece400) was
  reverted until its close-ups are compared (ENG-93).
- One loop per kind of light in every lit program (the unshadowed and shadowed spots and points), the lighting model
  once per kind: smaller programs, only ~5% faster to compile on D3D.
- The voxels' pattern atlas (2.2 s at every load) kept in IndexedDB (`?patternCache=0`); the dev server answers
  unchanged files with 304 (etag; pages still `no-store`).
- The loading screen waits for the figures till 20 s after the load began, not 20 s after the bake.

**The frame at medium** (ms a frame; ENG-5):

| Scene | Median | p90 | GPU | Draws | The largest parts |
|---|---|---|---|---|---|
| windowEntry | 28.8 | 48 | 20.2 | 357 | view 17.8, ropes and animals 4.3 |
| dunes | 12 | 87 | 32.5 | 93 | hitches: whole-buffer uploads (`bufferSubData` 4.4 s of 10.3) |
| portCity | 41.8 | 53 | 41.3 | 271 | three's draw 18, the surface's meshing ~10, wave spray 5.5 |
| rescueTeam | 65.2 | 79 | 44.6 | 216 | `structure()` 13, activity scans 12.3, air 7.7, water 7.6 |
| campNight | 65.6 | 115 | 53.7 | 1391 | view 45.4 (draw submission) |

Done: `structure()` gathers the movers in its one look at every solid (looked again only when the lists are made again,
`world.listStamp`): rescueTeam 2.87 → 2.27 ms a step in node, the world the same to the bit after 100 steps.

Not verified in the browser: the stand-in seen and then switched; the other four scenes' loads before and after.
What's left: ENG-90 … ENG-96.

## Phase GD — A tear that widens (`sailTears`)

Branch `sailTears`; FEAT-23 (the user, 2026-12-10): a hole or a slit in a sail, and any loaded cloth, grows under the
wind's load and its own weight, thread by thread from its ends, until it rips right across and the sail blows out;
faster in a gale and in wet or weakened cloth; stopped by a seam, a reef band or the bolt rope. Built on the one line
solver, not on the sails (the API: [physics-and-sound.md "A tear that widens"](../../engine/physics/lines-cloth-and-soft-bodies.md#a-tear-that-widens),
[vehicles.md "The sails"](../../engine/vehicles.md)).

- **sim/lines.js** (every cloth of the solver, grid or mesh: sails, flags, awnings, tents, curtains, clothes; a parachute
  later): `frontOf` (a cloth's tears, threads gone or weakened past `TEAR.seedDmg`, joined in line, and their ends: the
  whole threads beside them in line), `tearFront` (each step, from `heatAndBreak`: at each end the thread's load ×
  1 + 0.5·√(threads gone) against its strength left × the cloth's `tip` share × wet; past it the front runs across the
  thread at 1.2 m/s a unit over, then it parts, ragged), `seamCloth` (seams, hems, reef bands, bolt ropes: stronger and
  `tough` Infinity: never a tear's end), `clothHeld` (what still hangs between its holds; torn across), `CLOTHS[m].tip`
  and `wetTip`, `N.weak` and scorching in `strengthLeft`; `part(N, c, why, front)`.
- **vehicles/water/sails.js**: bolt ropes and reef bands (rows where the drawing has them) stop a tear, its seams slow one across
  its cloths (× 1.4); burning weakens its canvas; `s.rent` (what no longer hangs between head and clews: it flogs, ×
  0.25 of its pressure and a hard flutter) off the force on the ship with `s.torn` (src/vehicles/water/frigateSim.js); `s.blownOut`
  and the ship's note (src/vehicles/water/shipParts.js, which leaves "a holed sail splits" to the far sails); far off its loss stays
  as `s.torn`. A round shot's hole starts a tear in a gale; a musket ball's does not.
- **The men's blades** cut sails (sim/clothCut.js `bladeStroke` through `w.frigates`' nets in each one's frame).
  Hung cloth takes `seams` (sim/hangingCloth.js): the flag and the awning are hemmed (models/clothWorks.js).

**Numbers** (node, test/sailTears.test.js). A 2 m canvas slit 0.5 m across under a load along its foot: 60 kg holds;
torn across in 10.9 s under 220 kg, 1.8 s under 400 kg; under 200 kg 15.2 s dry, 1.6 s wet, 2.5 s 30 % weaker; seams
either side stop it. The frigate's main topsail slit 2 cells across (held still, wind abeam): holds in 12 m/s and 14
dry; wet (0.5) in 14 m/s across in ~15 s; in 22 m/s the tear runs from 2 s, across to the leeches' bolt ropes by 3.7
s, blown out, 21 % of its drive left. A slit down under its lowest reef band runs to the foot and stops at the band and
the foot's rope. **Cost**: the fronts nothing while there is no tear; all fourteen nets of a frigate in 22 m/s, six
slit: 7–16 µs a ship step for the fronts, her step 0.89 → 0.91 ms (1.28 → 1.30 with the machine busier).

**In the browser** (headless GPU Chrome, high; `%TEMP%/claude/sailTears-work/cap.mjs`, shots in `shots/`):
`?scenario=seaBattle` ready in 15–32 s, no page errors; the wind held at 22 m/s, she under way, the main topsail slit 2 cells across: 2
threads at 0–3 s, 4 at 4.5 s, 6 and blown out at 6 s (88 → 26 → 12–21 kN, its rags flogging, the event "the
mainTopsail splits right across and blows out"); the first run took 8–11 s; the fore topsail (old canvas, 0.45) slit
down under its reef band: ran down a cell to the foot's bolt rope and stopped there and at the band. Her sails' step
0.7 ms median, 2.5 at the 90th percentile with four sails slit (1.6–2.3 before the slits; the page's timer is 0.1 ms
and the machine shared). Shots: c-gale-before, c-tear-0s … c-tear-15s (and -close-6s, -close-15s), c-seam-0s, -4s,
-10s, -close, c-torn-sails; a-torn-sails (the first run). `?scenario=windowEntry` (ready 19 s), `?scenario=dunes` (75 s) and `?scenario=windowEntry&mode=edit` (12 s): sceneReady, no page errors (shots s-*).

**Tests**: test/sailTears.test.js (new, 7); frigateSails 15, clothCut 10, lines 9, ropes 8, clothFigure 8, clothPattern 8
(one file at a time, all pass); clothInspect 1 of 2 (its "the post" fails on the base commit too: not this phase's);
every tracked src and scripts file through `node --check`; `node scripts/scenes.mjs check` (112 example projects and 47 library examples match).

**Left**: FEAT-100 (the sail's net finer on better tiers: tears run in 2 m cells; a front part way across a cell not
drawn), FEAT-101 (the other boats' sails and the flags as nets), FEAT-102 (a split sail's halves stay joined by its leech
ropes; no sound of splitting; a garment's pattern seams are not stops; nothing in play loads a worn garment to tearing).
A sail held still in a gale is blown out of its bolt ropes whole by the damage model's over-pressure (650 Pa) before a
tear can run: under way it is not.

## Phase GE — Material layers and the Objects' assistant tools (`objectLayers`)

What FZ left of the user's Objects requests (FEAT-59, FEAT-60): "multiple material layers" on an object, a look's
pattern on the Objects' own stage, the edit tools a modeller expects, and the assistant able to do all of it.

**Material layers** (src/objects/materialLayers.js, layerPanel.js, layerTextures.js, materialLayers.worker.js). A
region's look is a stack: its base (the look, its pattern, or its own base colour map) and up to 8 layers, each a kind
with a preset (paint; rust at the edges; dirt in the cavities, multiplied; moss and dust facing up; a decal; your own),
its colours (the second its grain's), roughness, metal, relief, grain, a blend (normal, multiply, overlay, screen, add)
and an opacity, and a mask: procedural (all over, edge wear, cavities, height, facing up, noise, a decal projected:
disc, square, ring, stripes or an image) with its amount, breakup, softness, noise size, inverted; and painted with the
Objects' brush (🖌 / ⌫, Ctrl swaps; symmetry). The mask reads the mesh: each corner's normal over its smoothing group
and its curvature, the sharp convex and concave edges in a grid (edge wear and cavities are a distance to them, broken
by noise only where the mask has something). The painted dabs are points of the object (`[x, y, z, r, s]`), not of its
vertices: a split, a boolean, an unwrap keep them. The stack is **baked into the region's maps in its uv** (base colour,
a normal from the summed height, glTF's packed roughness + metalness), pure JS in a worker (1024² in ~2 s; a quick 256²
at once while a slider moves or the brush paints, the full size a moment later: 512 at medium, 1024 at high, 2048 at
ultra); the islands' rims spread a few texels. The look's pattern goes into the bake read back from the world's renderer
(below), triplanar in the object's metres. What the stage draws, what the world draws (the `.glb`'s material textures:
render/importedModels.js as any textured object), what GLB and OBJ export (the `.mtl` names the base colour, the normal
and two grey images split from the packed one); the stack is kept with the region (`region.layers`, its entry's part,
the `.glb`'s extras, the `.object.json`). The sim material is apart: a layer changes what it shows, not what burns. The
undo keeps a copy of the stack per step (design.js `cloneMesh`); a slider's drag is one step.

**A look's pattern on the Objects' stage**: the stage is a WebGL context of its own and the patterns are baked into the
world's render targets, so a brick look drew black there. Now the layers a stage material asks for are read back from
the world's renderer as plain bytes (render/pbr.js `pbrLayerPixels`, `pbrEnsure` baking them first) into the stage's
own texture arrays (`pbrContext`, 256² a layer, filled as they are wanted: `pbrContextFill`), and its materials are given
those instead of the world's (`material(name, { context })`); a plain look there no longer asks for the world's arrays.

**FEAT-59's other items** (src/objects/meshEdit.js, stageTools.js, panel.js, texturePanel.js, glb.js):
- **Edge bevels** (Ctrl+B, *Bevel edges*: `bevelEdges`): the sharp edges among the faces picked chamfered d each side
  (each face cut at d, then every vertex near an edge clamped to its chamfer's plane, a few passes: three edges make a
  small corner); closed; a box's twelve edges take 12 d²/2 of its volume (node: 0.02, 0.05, 0.1 m; a cylinder's rims).
- **A loop cut slid by the mouse** (Ctrl+R, *Slide a loop cut*): its plane drawn where the mouse is, along the axis
  (X / Y / Z another), a click cuts, Esc stops.
- **The ghost scaled on one axis**: the gizmo's S on one handle scales that axis only (the tool's `scale`; *Even*).
- **A slot's own tiling** over the region's (`region.tex.slots`): in the stage, the world and the `.glb`.
- **The edge loop across sharp corners**: stuck at a crease, it steps over it square to it (round a box).
- **The knife** (K: two clicks; `knifeCut`: the faces seen between cut along the line as the camera sees it, the
  T-junctions closed) and **Bridge** (`bridgeLoops`: two open rims joined by a band).
- **Separate metalness and roughness maps packed into one glTF image** when written (layerTextures
  `packedRoughMetal` in the page; the separate ones kept in the extras to edit).
- Not done: a second uv set; the sphere-pole sliver edges after a join (FEAT-110, FEAT-111).

**The assistant's tools for the Objects** (FEAT-60; src/editor/assistantObjects.js, the group `objects` of
assistantTools.js): `getObject` (read), `setObjectView` (view: section, view mode, camera), `editMesh` (an Edit
operation on faces picked by `select`: all, facing, a box, a region, numbers; extrude, inset, bevel, bevelEdges, loopCut,
merge, delete, fill, mirror, move, scale, origin, knife, bridge), `previewBoolean` (op, tool, middle, turn, size or one
per axis; the stage's ghost set to it), `importTexture` (a data URL, base64 or a URL into a region's slot; its tint,
tiling, a slot's own), `setMaterialLayers` (the stack whole, add, remove, set), `unwrapUV`. Each edit planned on a copy
of the object's mesh (assistantApi.js target 'object') and shown on the stage in its place (`stage.previewMesh`);
applied, one step of the Objects' undo and of the editor's (the undo tool puts the mesh back).

**Tests**: test/materialLayers.test.js (5), test/objectsEditMore.test.js (5), test/assistantObjects.test.js (3); the
FZ tests as they were (objectsTools 10, objects 13, objectsPanel 3, objectsImport 3), materials 7, libraryFiles 11,
assistant 14, assistantScripts 5, help 8.

**In the browser** (headless Chrome, D3D11, medium and high): rust over blue paint on a steel box (edge wear, a painted
rust patch, the paint erased on top to the steel) in the stage and placed in the world; a red-paint barrel with rust
dabs and grime low down in the stage and the world; Red brick's bricks on the stage; edge bevels, the loop cut's plane
following the mouse and the cut, the knife, a bridge, the loop round a box, the ghost a flat disc, a checker tiled 3 × 3
of its own, the assistant's four layers previewed on the stage then applied, undone, redone; **an MCP client**
(scripts/mcp-script-check.mjs `--only objects`, through scripts/mcp-server.mjs and the page): getObject, setObjectView,
editMesh bevelEdges, previewBoolean previewed then applied, unwrapUV, importTexture, setMaterialLayers, undo: 9 checks
passed, no page error. windowEntry, dunes and windowEntry in Edit world load with no page error.

Left: FEAT-110 … FEAT-113.

## Phase GF — Areas side by side, the rest: the crossing made ahead, the builds off the page, cars over borders

(Branch `seamless3`; [ENG-13](engine-plan.md#seamless-areas-and-streaming); docs/engine/world-and-places.md "Areas side by
side", performance-and-rendering.md "Areas side by side". The user: "finish the seamless areas", ENG-13's list in order.)

**1. The crossing's hitch.** Measured first with FU's walk (the Port city's harbour ↔ highway border walked three
times, headless Chrome on the laptop's GPU, medium) and every frame round a crossing broken down (the main loop's laps,
the GL calls' time, a CPU profile of each long frame: `%TEMP%/claude/seamless3-work` bench.mjs, diag.mjs, fdiag.mjs).
What the frames after a crossing held, and what was done:
- *The new area's first simulation steps* (146 ms the first): the area you walk or drive up to is made one that runs on
  the way (main.js `prepareNext`: once its view is made ahead, createSimulation on the world built ahead) and its first
  step is taken on a frame of its own, whatever the tier's near rate; no neighbour steps in the 2 s after a crossing;
  the area left keeps its air solver's GPU grid while it runs near (it was sent again whole, 50 ms).
- *A program compiled at once* (160–240 ms): render/asyncCompile.js let a material through when its *current* program
  was ready, and a material drawn two ways (a plain mesh and an instanced one) has a program for each, the current one
  the last drawn: now every program of the material must be in. A material disposed and drawn again is forgotten and
  compiled in the background as a new one. The post's precompile takes the full-screen quads' materials too (the media
  march, 0.8 s on D3D the first time the media came on). A flush starts compiles within 10 ms, the rest the next frame.
- *What setWorld still made*: the made-ahead sea depth thrown away by setBathy (26 ms), the cars' shaped bodies and
  their look from the voxels (render/cars.js kept per world, its nearest-voxel search with number keys: 83 ms), the
  trains (render/trains.js: the line's units kept over a change of place: 93 ms), the grass's grid (render/grassFur.js
  kept per world, its meshes and program across worlds), the stand-in of the area left (render/proxies.js: put aside and
  made ahead), the GPU sweep (a few frames later; what the scene draws taken on the way), the menu's water summary
  (once per world), the weather's panel (only for another weather), the coarse level of the area left (shaded a share
  a step), a boat's draft (kept by its params).
- *The area made ahead was the wrong one* on the Fantasy isle (by the camera's gap, and the smithy inside the village):
  now the one you are going to, 3 m ahead of you; the island group was made at the crossing, 430–780 ms.
- *The island group's material made anew* at each crossing (render/archipelago.js), the old one disposed: its program
  was linked again at the first draw after the crossing (90–120 ms); one material now, its uniforms set per zone.
- *A place left took the voyages back* at each of its steps as a neighbour (world/services/voyages.js `idle`): its boats put
  on and taken off the water each time, 170 ms a step.

**Measured** (the laptop shared with other agents; the same day; base = feec0246 in a worktree of its own):

| Port city, harbour ↔ highway, walked | base | after |
|---|---|---|
| the crossing's own work | 100, 92, 65 ms | 26, 14, 11 ms |
| the worst frame within 1.5 s | 268, 304, 268 ms | 106, 90, 106 ms |
| a normal frame (median) | 54, 36, 63 ms | 36, 18, 36 ms (18: the screen's rate; a frame is ~36) |

| Fantasy isle, the gaps walked (gap.mjs: from 1.5 m inside the edge, the area made ahead first) | base | after |
|---|---|---|
| the crossing's own work: village → island, back; → siege, back; → frigate, back | 1269, 1028; 91, 1052; 738, 891 ms | 56, 69; 22, 45; 32, 45 ms |
| the worst frame within 1.5 s | at least the work | 550, 516; 350, 233; 450, 450 ms |
| a frame there before the crossing (median) | 160–640 ms | 50–117 ms (350 after a crossing back) |

The crossing itself is now a frame like the others on the Fantasy isle (the island group's heights and mesh sampled
ahead, faster near the border, and kept for the walk back: they were made in the crossing's frame, 300–480 ms); the
frames after it are not: 3–7 × the frame before (ENG-122).

**2. The Fantasy isle's village → island and → siege gaps.** The cause: **the worker that builds places ahead had not
loaded since 2026-11-19**: ai/agents.js imported operator/animAdjust.js, which imports three, and a bare `three` has no
import map in a worker, so its module graph failed (an error event with no message) and sim/prebuild.js fell back for
good to building every place on the page's thread in idle callbacks: slow, frames of 0.3–1.7 s while a place was
built, and on the Fantasy isle (a dozen places near) the island could wait minutes. The data of the adjustment sets is
now three-free (operator/animSets.js, re-exported by animAdjust.js); test/seamlessAhead.test.js walks the worker's
imports for a bare one. In the browser the worker now builds the isle's places in 0.25–2.6 s each (the island 0.8 s,
the great forest 2.6 s), eight of them in the first 22 s. Also: a worker that fails is tried again (and none to be had
now is waited for) instead of falling back for good; an area you are near is wanted urgently (it may let go of places
only seen, not of another near one, and stays urgent while you are near: prebuild `touch`); one too big for the room
now does not hold up the rest. The village → siege gap's middle is blocked by the siege's timbers over a 2.75 m drop:
crossed further east. **Walked in the browser**: village → island and back, village → siege and back, village →
frigate and back (gap.mjs; shots gap*-village-*.png).

**3. A car over a border in the browser.** Why FU's car "took no throttle": it hit the harbour's edge as a wall and its
engine died ("the front stove in"): the rigid-body core's vehicle collider (physics/vehicleCore.js) made the world's
edges walls whatever lay beyond. Now `beyondSolid`: past an open edge the area beside's voxels (w.beyond), a wall only
where there is none or it is not built; a car driven up to an area not built yet is braked short of it
(player/carDrive.js `holdEdge`, main.js followBorder) instead of wrecked on its edge. **Driven in the browser**: the
harbour's own truck (car-19, its voxels) through the terminal's gate (raised by radio) and over the border into the
highway at 12 m/s: the crossing's own work 25 ms, its 46 voxels put down in the highway at once (owner 30001) and
driven on at 43 km/h (shot drv8-A-harbour-car-into-highway.png); a car spawned on the highway driven up the kerb's slope
into the city (259 ms of work: the city's view not made ahead in the few seconds it had). The frames while driving into
the highway at 12 m/s were 140–320 ms against 37 (the highway coming in at speed): not within twice a frame.

**4. A neighbour city's residents and traffic** (render/scenery.js `cityLife`): a city's life drawn as the city you
are in draws it far off (render/cityLife.js, a renderer of its own per neighbour, `maxPeople`, `maxCars`), within the
tier's `people` and a new `traffic` (render/quality.js `areas`: ultra 300, high 200, medium 120, low 40, lowest 0),
placed five times a second. A city has its life only once it runs (world.city is made by createSimulation): a
neighbour city built ahead and not yet run (not walked up to: prepareNext makes it run within 40 m) shows none. And a
zone made to run from its description (main.js `zoneDesc`: crossed into, or run as a neighbour) had no city life at
all: zoneDesc did not carry `zone.city`, so a city driven into over a border was empty (shot drv8-C-city-traffic.png);
it carries the zone now (its city, within, exposure; not its railway's commuters). In node a city zone made so has its
300 residents and 92 cars.
It is drawn at the neighbour's coarse level too (its full surface is the last to come in), from a renderer in the
place's own group. **In the browser**: a car stopped on the highway 25 m short of the city (drive3.mjs): the city made
to run on the approach, its life there, drawn with its traffic lights and its cars on its streets (shot
drv10-C-neighbour-city-traffic.png; the same spot before, its life drawn only at the full level, not in yet: none,
drv9-C-…). Not measured: its cost a frame (five placements a second of at most 120 cars and 200 people). A car stopped
there did not climb the kerb's ramp from rest (at speed it drives up it, drv8: into the city, 259 ms of crossing work).

**5. A neighbour's surface gathered in a worker**: not done (ENG-120).

**6. What flies from a neighbour back into the area you are in**: every area's edges are open in its own frame
(main.js `edgesOf`: w.beyond of the area that runs, of the one left and of each one made to run), so an arrow, a
grenade, a shell from a neighbour (stepped at the full rate while it flies: flyNeighbours) goes on into the area you
are in, or into a third. Node only (the hand-over is FU's carryFlying; not shown in the browser).

**7. A car carried into another area carries its voxels** (sim/areas.js `carryCar(…, { voxels })`, `landCarried`): its
voxels' state now (burnt, holed, hot, its fuel) read from the area it leaves and held aboard while it straddles the
border, drawn as itself meanwhile; put into the next area's grid once all of it is over it, under an owner of that
world's (30000 up, w.carOwners: not ground to its own wheels), a body of its own taken up from them at its next step.
In node: test/seamlessAhead.test.js (six voxels aboard, put down once over the next grid, a charred one still
charred and hot); in the browser: the harbour's truck above.

**Tests**: test/seamlessAhead.test.js (new, 13: an area near built ahead however full the budget, kept urgent, the one
you are going to first, one too big not holding the rest up; a disposed material and a material drawn two ways
waiting for their programs; the stand-in made ahead and put aside; the trains kept; the cars' bodies kept per world; a neighbour city within the tier's budget;
a car's voxels carried and put down; the core's collider past an open edge; the worker's imports); seamless 14,
scenery 5, places 8, portCity 7, cars 16, culling 16, qualityTiers 15, worldSurface 16, viewKeep 6, sceneFiles 12,
asyncCompile 8, trails 6, voyages 11, animAdjust 12, animEditor 2, vehiclesCore 6, fantasy 9, carrierHull 3, edgeSnow 4
(one file at a time, all pass);
vehicleWorld 8 of 9 (its "debris … dents a parked car" fails on the base commit too). Every tracked src and scripts file
through `node --check`; `node scripts/scenes.mjs check` (112 example projects and 47 library examples match).

**Browser** (headless, medium): `?scenario=windowEntry` (ready 15 s), `?scenario=dunes` (13 s), portCity (15 s), fantasy (48 s) and
`?scenario=windowEntry&mode=edit` (21 s): sceneReady, no page errors (loadcheck.mjs on the final code; shots loadcheck-*.png).
The walks and drives above: bench.mjs (the Port city's walk), diag.mjs/fdiag.mjs (each frame's parts), gap.mjs (the
Fantasy isle's gaps), drive3.mjs (cars), wprobe2.mjs (the worker), all in `%TEMP%/claude/seamless3-work`, shots in `shots/`.

**Left**: ENG-120 … ENG-126.

## Phase GG — The assistant's tools in Continue, loaded on demand and trimmed (`continueTools`)

(Branch `continueTools`; docs/local-ai-continue.md, docs/engine/assistant-architecture.md, editor-and-tools.md "A small
model". GE added the 📦 Objects' seven tools as a group; the local model in Continue + Ollama has ~20 000 tokens and
every request carries its tools.)

**Continue's config and rules.** `objects` is among the groups in .continue/mcpServers/engine.yaml, docs/local-ai-continue.md
and .continue/rules/project.md, with ready-made `--tools` lines and their sizes: `look,scene,world` (the default) ~4 700,
`look,objects` ~3 700 (object work), `look,objects,materials` ~5 000, `look,scene,objects` ~5 200 (with `bridgeStatus`).
The rule tells the model its list does not change in a chat: a group it lacks, it names and asks the user to add.

**One measure for every group**: the JSON of its tools as `tools/list` sends them, at ~4 characters a token
(`mcpToolTokens`; `node scripts/mcp-server.mjs --sizes`). Continue passes the model ~80 % of it (name, description,
schema; not the titles and hints): `look,scene,world` is ~3 800 there. The old table's numbers were from another
measure and older tools (90 then, 102 now); all re-measured.

**Tools loaded on demand over MCP.** Started with a `--tools` subset, the server also offers `loadTools` and
`unloadTools` (`groups`: an enum of the groups not loaded, or loaded; `loadTools`' description lists each with what it
is for, as the pane's `moreTools`): the groups change while connected, `tools.listChanged` is true, and
`notifications/tools/list_changed` follows the call's answer; the answer gives the groups, tools and tokens now offered.
A tool not offered is refused with the group to load. With all tools (the default) or `--no-load` (`ENGINE_MCP_LOAD=0`)
neither is offered and `listChanged` is false, as before. `bridgeStatus` is always there.

**What Continue does with it: nothing.** Its MCP connection lists the tools once, when it connects
(continuedev/continue main, core/context/mcp/MCPConnection.ts `connectClient`: `listTools` once; "TODO register server
notification handlers" where a handler would go; the CLI's extensions/cli/src/services/MCPService.ts the same: `listTools`
on connect and restart only; checked 2026-12-12, the file last changed 2026-03-21). So engine.yaml passes `--no-load`
(a `loadTools` that did not change its list would only mislead the model), and the way for Continue stays the static
`--tools` line: change it, the server restarts. Clients that re-read the list (Claude Code) can start with `--tools look`.

**Trimmed** (same schemas: types, enums, minimums and maximums, required; the behaviour unchanged, the tests the same):
the 📦 Objects' descriptions and argument texts (defaults in brackets, no prose the enum already says; the layer
grammar of `setMaterialLayers` kept, it is what the schema cannot say), the scripts group's shared arguments (kind, id,
story, the step ref, the condition grammar), and every edit's apply note (in its description and its `apply`).

| tools/list JSON, chars/4 | before | after |
|---|---|---|
| objects (7) | 3 107 | 2 477 |
| scripts (16) | 7 228 | 6 346 |
| look (9) / scene (9) / world (10) | 1 163 / 1 600 / 2 061 | 1 163 / 1 480 / 1 965 |
| files / notes / agents / body | 1 673 / 1 284 / 2 763 / 4 779 | 1 577 / 1 212 / 2 595 / 4 611 |
| animation / groups / materials / movie | 1 112 / 1 337 / 1 458 / 2 547 | 1 064 / 1 241 / 1 386 / 2 499 |
| all (102) | 31 956 | 29 460 |
| look,objects | 4 270 | 3 639 |

**The words.** `pickToolGroups` picks `objects` for twelve object phrasings (bevel, extrude, inset, a loop cut, a boolean
hole, unwrap, a texture into a slot, a decal, edge wear, wireframe, x-ray, the objects module, 📦) and not for eight
others (rain, a jet on a deck, a beard, a cue, the selection, a video, a squad, a tree moved). The 📦 in the pattern
never matched (a `\b` before an emoji needs a word character): now outside it.

**Tests**: test/assistantMcpLoad.test.js (the server over stdio with a fake page: load, the notification after the answer,
a loaded tool called through the page, loading again changes nothing, a wrong group, unload; all tools and `--no-load`
without them; the words; the sizes' ceilings); assistant, assistantObjects, assistantScripts, help as they were.
Tests: assistant 14/14, assistantMcpLoad 4/4, assistantObjects 3/3, assistantScripts 5/5, help 8/8; `node --check` on
the 1 046 tracked src/*.js and scripts/*.mjs.

**An MCP client in the browser** (scripts/mcp-script-check.mjs `--only objects` through scripts/mcp-server.mjs, headless
Chrome on the laptop's GPU, the trimmed tools): the first run failed 2 of 9: `getObject` right after `openExample` said
"its mesh is not read yet" and `setObjectView` the same (the example opened in the module was still reading its mesh;
GE's run had been lucky). editor/assistantObjects.js `docOf` now waits for an object still loading (up to 10 s); the
second run: 9 checks passed, no page error. windowEntry and windowEntry in Edit load with no page error (one 404 for a
resource each, as before).

**Left** (features-plan.md): FEAT-130 (body, agents and movie trimmed the same way), FEAT-131 (Continue and
list_changed), FEAT-132 (the sizes in the model's own tokens), FEAT-133 (the objects words' false friends).

## Phase GH — The tool groups trimmed, measured in a model's tokens, picked better (`toolsTrim`)

(Branch `toolsTrim`; FEAT-130, FEAT-132, FEAT-133. GG trimmed `objects` and the shared arguments of `scripts`;
the other groups still had their long texts, the sizes were an estimate, and the 📦 Objects' words caught world
questions.)

**Trimmed** (FEAT-130): `body`, `agents` and `movie` the way GG trimmed the Objects (shorter descriptions and
argument texts, defaults in brackets, no prose the enum or the range already says, nothing said twice across
tools), then every other group: `look`, `scene`, `world`, `files`, `notes`, `animation`, `groups`, `materials`,
and the shared bits (the agent's name, the object's id, a point, `apply`; an `onClash` shared by openExample and
importItem). The schemas are the same: every tool's names, kinds, titles, types, enums, minimums and maximums and
required were dumped with the descriptions stripped before and after, and compared equal. The behaviour is the
page's and did not change.

| tools/list JSON, chars/4 | before (GG) | after |
|---|---|---|
| body (8) / agents (12) / movie (8) | 4 611 / 2 595 / 2 499 | 3 788 / 2 117 / 2 028 |
| look (9) / scene (9) / world (10) | 1 163 / 1 480 / 1 965 | 1 040 / 1 347 / 1 694 |
| files / notes / animation | 1 577 / 1 212 / 1 064 | 1 310 / 1 048 / 932 |
| groups / materials / objects / scripts | 1 241 / 1 386 / 2 477 / 6 346 | 1 043 / 1 219 / 2 465 / 6 326 |
| all (102) | 29 460 | 26 228 |
| look,scene,world / look,objects | ~4 600 / 3 639 | 4 080 / 3 505 |

`body` without any description at all is ~2 000: the rest of it is its schema (the face's and the groom's spots,
the brushes, the garments' operations). test/assistantMcpLoad.test.js has a ceiling for every group now (GH's
size and a little room), and for `look,objects`, `look,scene,world` and all.

**In the model's own tokens** (FEAT-132): scripts/toolTokens.mjs (also `node scripts/mcp-server.mjs --sizes
--ollama <model> [--base <url>]`) sends each group's tools to a local model as Continue sends them (OpenAI function
tools: name, description, the input schema with `apply`), one token generated, and reads Ollama's
`prompt_eval_count` (or `usage.prompt_tokens` with `--api openai`), less the same request without tools. Each
request starts with a nonce of one length, so Ollama's prompt cache cannot shorten a count. Ollama is not installed
on this machine (nothing on 127.0.0.1:11434), so the real numbers are **not measured**: the script is tested against
a mocked server (test/toolTokens.test.js: the counts, the nonce against a cache, the OpenAI-style endpoint, a model
not found, no server, the mcp-server flag), and docs/local-ai-continue.md has a column waiting for them (FEAT-160).
What Continue passes the model is ~80 % of the chars/4 figure (`look,scene,world`: ~3 250 of ~4 150).

**The words** (FEAT-133): `pickToolGroups`' 📦 Objects words are in two kinds now: the mesh operations' own
(extrude, bevel, inset, loop cut, knife, boolean, uv, unwrap, a decal, edge wear, wireframe, x-ray, vertices, a
normal map, a texture slot, material layers, the objects module, 📦) call for the group; the words it shares with
the world (bridge, layers, rust, texture, thicker, thinner, a hole, faces, edges, a slot, smooth, a seam…) only with
an object's word beside them (the object, a lid, a crate, a box, a barrel, a prop, a model, a handle, its faces…).
"Make the lid thicker" picks it; "build a bridge over the river", "add layers of snow on the roofs", "park a rusty
car by the gate", "change the textures of the wall to brick", "make the wall thicker" do not. The other groups'
false friends fenced the same way: play/pause not before the movie, a script or a clip (world); open not before a
door (files); a question only as "open questions" (notes); looks only as someone's looks (agents); face, coat and
body only as a person's (body: not "face north", "a coat of paint", "a body of water"); units not "units of"
(groups); wood not "woods" (materials); shot not "was shot", camera not a security camera (movie); story not "a
two-story house", steps not "two steps forward" or "steps up to the porch", trigger not "pull the trigger"
(scripts). New words where they were missing: o’clock with a curly apostrophe, patrol and formation, medics.
The pane's `moreTools` stays for a group the words miss. The phrasing test: 64 phrasings over all twelve groups
(each a few that must pick it, a few near misses that must not) and the 37 of the Objects' own list: none wrong;
the old words got 31 of those 101 wrong.

**Tests**: assistant 14/14, assistantObjects 3/3, assistantScripts 5/5, assistantMcpLoad 5/5, toolTokens 3/3 (new),
help 8/8; the tests that call the body, agents and movie tools: bodyDesign 10/10, bodyDesignRig 3/3, rigAgents 10/10,
libraryFileMenu 6/6, projects 12/12, sceneFiles 12/12. `node --check` on the 1 047 tracked src/*.js and scripts/*.mjs.

**An MCP client in the browser** (headless Chrome on the laptop's GPU, scripts/mcp-script-check.mjs through
scripts/mcp-server.mjs over the trimmed tools): the scripts' check with `--authoring` (film, sceneFilm, story,
conversation; newAgent, showAgent, setAgentSculpt, sculptFace, groomBrush, getGarment, editGarment, makeClip, keyClip,
the library material and the group): 68 checks, 0 failed, no page error; `--only objects`: 9 checks, 0 failed, no page
error. windowEntry and windowEntry in Edit load with no page error (one 404 for a resource each, as before). The
movie's tools (addShot, record, wait, playMovie, setCamera, getRecording) are not in that check; their schemas are
unchanged (checked) and assistant.test.js calls addShot and getRecording through a fake page; record, wait,
playMovie and setCamera were last driven in a browser by FR's mcp-showcase.

**Left** (features-plan.md): FEAT-160 (the real counts from Qwen3 Coder), FEAT-161 (the scripts group, the biggest
left), FEAT-162 (the group words in other languages); FEAT-131 (Continue and list_changed) as GG left it.

## Phase GI — The story works with characters and objects: their properties and attitudes (`storyProps`)

**Status: Done.** The user's request: the story editor must let a workflow be scripted from what the
game's objects and characters are now (which character is dead, whom we talked to already…).

- story/story.js: the condition `{ agent: '<name, label or unit>', state: 'dead' | 'alive' | 'alerted' |
  'fled' | 'joined' }` (agentsNamed, agentState: exact name, label or unit first, else part of it; the
  living and the dead, alerted: alerted, investigating or attacking; fled: fleeing or far from home;
  joined: side blue), read from the world each frame (runner.js ctx.agent); `{ met: '<name or unit>' }`
  (metAny): a talk ended with that character, kept on the run as `run.met` from each `talkEnded`
  event's name and unit, with the talk's end kept in the path so replay restores it.
- A choice's action `{ agent, attitude }` (join, pass, alarm, attack): runner.js applies dialogue.js
  applyAttitude to each living character named, its events into the world's (alarm raises it).
- story/dialogue.js: a reply's `when` also takes `{ talked: conversation id }` and `{ met: name or
  unit }` (startTalk copies the run's talked and met; runner.js open passes them, who() adds the
  agent's unit to the events). conversationEditor.js offers both conditions.
- story/storyPage.js: *When* lists *A character* (the character, and dead / alive / alerted / fled /
  joined) and *Talked to a character*; *Then set a character's attitude* (the character, his
  attitude) under the choice's actions; describe() puts them in words on the board.
- editor/assistantScripts.js: the story conditions `agent`, `met`, the reply conditions `met`,
  `talked`, the story actions `agent`, `attitude` (validated and listed as the words the tools take).
- The object condition also takes objects and items by their state: `present`, `burning`,
  `destroyed`, `removed` (taken out of the world by `removeObject`), and `picked up` (a pickup of the
  world: a key, an extinguisher, a hose reel; by its id, type, key or label, part of it too).
  storyPage.js offers them in *It is*; the object field takes a written name or id (with the library's
  names offered).
- Tests: test/storyAgents.test.js (the character states and conditions; met kept, replayed, tested in
  a reply; the attitude action on the living, the dead left alone; the object and item states).
- **The agent statuses, one list** (`story/agentStatus.js`): `statusOf`/`countStatuses`/`AGENT_STATES` define
  `dead`, `down` (wounded down, knocked out till now by `knockedUntil`, thrown, crawling hurt: the same list
  as `ai/closeCombat.js isDown`), `asleep` (a man asleep `anim 'sleep'`/ `cur.kind 'sleep'`, a dog or an
  animal `asleep`, `state/sleeping 'sleep'`), `alerted`, `fled`, `joined`, `alive`. `story.js agentState`/
  `groupState` read them (old group words kept: `down` = dead plus down, `seen` = alerted; new counts
  `dead/down/asleep/alerted/joined/alive`); `storyPage.js` builds both status selects from `AGENT_STATES`;
  the face rig (`operator/faceAnim.js faceStateOf`: the `asleep` expression, lids shut, and a down man's
  pain; no blink, glance, speech or wobble on a still face) and the plain figure (`render/enemies.js
  restPose` lying asleep, `setMood`'s dim blue sleep and dim brown down lights) read them too, with the
  world's time passed (for `knockedUntil`).

## Phase GK — The frames after a group is placed and campNight's draws (`p1Frames`)

Branch `p1Frames`; the two P1 frame items of the [engine plan](engine-plan.md): ENG-81 (frames of 3–16 s after a group
is placed) and ENG-90 (campNight's 1 391 draws). Measured in headless Chrome on D3D11 at medium on the laptop, shared
with another agent (the frame times are noisy; the draws are not).

**ENG-81: what stood the view still.** windowEntry in Edit world, a squad (Fire team, 3 men) placed, every frame for
40 s after:

| | longest frames (ms) | frames over 100 ms (their sum) | drapes on the main thread |
|---|---|---|---|
| before (b28c358f) | 16 356, 15 771, 11 831, 485 | 5 (44.6 s) | 6, 40.1 s |
| the drape in a worker | 1 816, 1 009, 625, 496 | 8 (4.5 s) | none (6 in the worker) |
| and the flesh basis in a worker | 2 672 (the placing frame), 896, 805, 539, 255 | 17 (6.7 s, a busier run) | none |

- **The drape in a worker** (sim/clothDrape.worker.js; operator/clothFigure.js `drapesFor`): a design (his clothes,
  his build, the kit) not yet draped is sent to the `drape` kind of the page's worker pool (ui/workers.js, two at
  most, not cancelled with the scene: a drape is kept by design); every figure of the design waits on the one task
  (`drapesPending()`), wearing his old painted clothes, and takes his garments when it is in (`ClothRig.set` again,
  if he still wants them). The same drapes as on the main thread (to float rounding); on the main thread where there
  are no workers (node, the tests) or the worker fails; inlined in the Rig's one-file build.
- **The flesh basis in a worker** (operator/fleshBasis.worker.js; sculptLayers.js `basisLater`): the first figure with
  a build of his own on a base mesh spent 0.7–1.9 s in `basisOf` (surfaceBasis, smoothDirs); now he wears the average
  body's mesh till the worker's basis is in, then every figure waiting on it takes his bake (`basisPending()`).
- **Left** (a CPU profile of the 9 s after the placing): the placing frame itself (placeGroup's rebuild ~0.46 s,
  ENG-80; the editor's annotations refreshed ~0.47 s), the figures' first build of a groom (~0.6 s), the weapon kind's
  clips baked (~0.45 s), program switches and compiles (~0.55 s).

**ENG-90: campNight's draws.** One frame's draws by owner (main pass and shadow): 1 501 → 1 027. 240 frames at medium:

| | draws a frame | median | p90 | the view's lap | GPU |
|---|---|---|---|---|---|
| before (b28c358f) | 1 415 | 143.2 | 295 | 88.6 | 56.3 |
| after | 959 | 123.0 | 252 | 80.7 | 64.9 |

(In GC, on a quieter machine: 1 391 draws, median 65.6 ms.)
- **The carrier's deck drawn beside you** (render/scenery.js, render/vehicles.js `mergeParts`): its parked jets were
  571 draws (each ~44 parts of its own materials, for the damage of the flight); in a frozen place they stand still, so
  each is merged by how its materials look (render/mergeStatic.js `mergeByMaterial(…, { alike })`, `sameLook`: the
  library's materials alike in program, colour and uniforms are one): 44 → 13 draws a jet, darkened as one by its char.
- **The drone camp** (render/campPower.js): the drones, the jammers, the mast's lattice, the chair and the desk's boxes
  a mesh a material in each node the level of detail hides (63 + 56 into the shadow → 18 + 11); the screens, the lamps,
  the LEDs and the beacon kept as they were. The solar park's rails and posts and every cable: one mesh each.
- **The deck's fittings** (render/props.js `MERGED`): a mast's lattice, a radar's elements (merged within what
  turns), the catapults, the arresting wires, the nets: a mesh a material (the radar array 20 → 6).
- Tests: test/clothDrapeWorker.test.js, test/fleshBasisWorker.test.js (the workers faked on the thread: the painted
  clothes and the average body meanwhile, one task a design, the same result as on the main thread, the fallback),
  test/propsMerge.test.js (the camp 126 → 31 draws, its lit parts kept and switched, its level of detail; the fittings,
  the radar still turning; a jet 44 → 13 draws, darkened by its char; `sameLook`).

**Left**: ENG-81's frames of 0.5–0.9 s (above); ENG-90's draws as listed there (the jets still 13 each, the surface's
chunks, the camp's small props, the figures).

## Order

## Phase GJ — Fabric you can name, skin that takes the light (`p1Look`)

The AAA plan's P1 materials ([AAA-4](AAA-plan.md#people) garments, [AAA-2](AAA-plan.md#people) skin; its steps A3 and
A6 in part), procedural (no textures added, no installs), through the material library.

What was done:
- **The library's sheen** (render/materials.js): `mat(kind, { sheen, sheenRough })`: a MeshPhysicalMaterial with the
  Charlie sheen, its colour the albedo's square root (a dyed fibre's); untextured materials only; part of the cache key.
- **A garment's material is the library's** (operator/clothFigure.js `clothMaterial`): `matUnique('fabric' | 'canvas' |
  'leather', { maps: false, vary: 0, rain: 0, settle: 0, sheen })` with the garment's own patch over the library's (was
  a hand-made MeshStandardMaterial whose sheen was never drawn). The hand-made literal budget (test/materials.test.js)
  was over at 121 after FEAT-177; it is 119 again (this one and the model library preview's).
- **The fabric** (`FABRICS`, `FABRIC_GLSL`): by cloth, a weave (cotton plain, denim twill with gold topstitching, wool
  twill, or knitted in a T-shirt, a scarf, a hood, gloves; canvas, nylon ripstop with its 5.5 mm grid, silk satin,
  leather grain), its relief a bump by the surface gradient in the pattern's metres (Mikkelsen's: no tangents), the
  yarn's streaks along the warp, a soft crumple a few cm across; along every panel edge the cloth turned in (a dark
  fold), the allowance's welt and a row of stitches (`seamNearness`: each vertex's nearness to its panel's border, the
  `aSeam` attribute, shared by the live cloth's mesh). Each part band-limited to the pixel (faded to its mean under ~2
  pixels, so no moiré far off) and off on low and lowest (the library's `detail`); soaked, the
  relief flattens.
- **The skin's light** (operator/shader.js `SKIN_LIGHT`, garment.js `skinSurf`): three's direct diffuse, where the
  surface is skin (`sSSS`), wrapped round the terminator per channel (red the furthest: pre-integrated scattering's
  shape without its table, the red bleed at a shadow's edge), its red lit by the normal before the relief (`sN0`); the
  occlusion warmer on skin. Every rung and tier. At the close rung (the ladder's skin 2: medium and up) pores as small
  pits, larger on the nose and the cheeks, rougher and a little darker in them, and the skin's criss-cross of fine
  lines; too fine to see, the highlight a little broader.

**The cost** (windowEntry at medium, headless Chrome on D3D11, the GPU's time of the frame's renders by timer query,
median of each run's frames; before and after served in turn, four runs each, the laptop shared with another agent):

| View | Before (ms) | After (ms) |
|---|---|---|
| The default view | 20.5, 24.9, 24.3, 23.7 (median 24.0) | 24.9, 23.7, 25.9, 23.3 (median 24.3) |
| 2.3 m from a soldier | 37.5, 40.3, 37.2, 34.8 (median 37.4) | 39.6, 44.9, 37.4, 38.9 (median 39.3) |

A run varies by ±10 %: about +1 % in the default view and up to +5 % close to a man, within the noise. The Rig's
stage (its own renderer, no timer): 6–8 ms of main thread a frame before and after, 33 ms frames (the stage's cap).

Tests: test/fabricSkin.test.js (the sheen, the garment's material and its shader, the seams' nearness, the skin's light
and pores in the operator program); test/materials.test.js (the budget), shaderAnchors, clothFigure, clothPull,
bodyWeatherFig, garment, faceSculpt, bodyDesign, renderPerf green. Browser: windowEntry and its Rig loaded, the dressed
civilian's garments by the library (MeshPhysicalMaterial, `aSeam` on every garment), no shader errors.

What's left: the strain-driven wrinkle normal, CC0 fabric scans for hero close-ups, the boots' shell in the Rig, the
clipping (AAA-9); a dual specular lobe, a screen-space SSS blur on high/ultra, the ears' and nostrils' transmission,
the chest's seam (AAA-2); a timer on the Rig stage's renderer.

## Phase GO — Crews as groups: stations on a moving object, orders as data, members working a machine (`crewGroups`)

Branch `crewGroups`; FEAT-190, FEAT-191 and FEAT-192 of the [features plan](features-plan.md) (the audit of src/ship,
sub, harbour, camp, voyage): a ship's crew is a group of the general mechanism (ai/groups.js), loaded from a group
file, its men at stations in her frame, set to work by orders that are data, working her through her machine's pivots
and controls by their clips' acts. The ship's physics (sails, rigging, guns' ballistics, damage) untouched.

- **Stations on a moving object** (FEAT-190; ai/stations.js): an object names its stations in its own frame through a
  provider (`registerStations(test, list)`; `stationsOf(obj)` cached on it, `stationAt`, `matchStations` by a glob:
  `*` within a dot, `**` across). A formation slot `station:<id or pattern>` is a station (`slotStations`); a member's
  place is the station's through `obj.toWorld` (`stationWorld`, `memberWorld`), so it turns and heels with her
  (`holdStation` walks a man back to his). The frigate's (src/vehicles/water/shipStations.js `frigateStations`):
  `gun.<gun>.<role>`, `brace.<line>.<k>`, `line.<line>.<k>`, `yard.<yard>.<k>` (aloft), `capstan.<bar>.<0|1>`,
  `helm.<k>`, `pump.<k>`, `anchor.<id>.<task>`; the submarine's (ai/crews/subCrew.js `subHomeStations`): `home.<role>.<k>`,
  `mess.fore|aft.<k>`. groups.js: a `stations` formation (its slots kept only when given), `behaviour.vessel`
  (frigate, submarine), each placed member's `stationSlot`; crew.js: a man with a station stands by at it (not aloft)
  when idle.
- **Orders as data** (FEAT-191; ai/orders.js): `{ id, order, priority, when, arg, o, claim { role, strict, n, min,
  near }, do, drives { control, by: share | man, rate, ratePerMan, max }, preempt [{ after, below }] }`
  (`normalizeOrder`, `mergeOrders` field by field over the defaults, `pickMembers`: the free by role rank then
  distance, then men off lower orders as the preempt rules allow with time; `driveRate`). crew.js's `CREW_ORDERS`:
  setSail, furl, setAll, furlAll, brace, tack, wear, letGo, weigh, beatToQuarters, fireParty (priority 80; after 3 s
  off anything below 60, after 10 s below 80), carpenter, demo; a group's `behaviour.orders` merged over them, the
  standing ones (`when`: start, underWay, atAnchor, fire, leaks, quarters) posted each second. The tasks claim
  through `crew.pick` and give men up through `onPreempt` (a sail's gang refilled, a gun's crew doubling up, the
  powder boy reassigned). The fire party (shipFire.js: the party only) is claimed by its order, its douse rate the
  order's `ratePerMan`, released when the fire is out; the carpenter (`CarpenterTask`) goes to the lowest leak and
  sets `ship.repairHands`.
- **Members working a machine** (FEAT-192; ai/machineOps.js): a machine is pivots and controls by name
  (`machineOf`, `pivotValue`, `operate`, `drivePivot`); a clip's acts bind to them (`{ act, control, args, with }` or
  `{ act, pivot, set | by }`, `actHandlers`, `actsOf`). The frigate's (src/vehicles/water/shipMachine.js `shipMachine`): the
  guns' controls, brace, letGo, weigh; the pivots `capstan.pawls`, `capstan.bars`, `capstan.angle`, `<gun>.lid`,
  `<gun>.run`, `<gun>.elevation`, `<yard>.brace`. The gun drill (crewClips.js `GUN_DRILL_ACTS`: sponge, cartridge, wad,
  shot, ram, prime, aim → elevate, fire) and the capstan (`CAPSTAN_ACTS`) through them, each act logged (by, role,
  clip, u). Short-handed (crewSkills.js `shortHandedK(have, need)` = (need / have)^0.7 in [1, 2.6], in `crewTimeK`):
  a man down, the others double his post and the drill is slower; no powder boy, the cartridge twice as long.
- **The group files** (src/ai/crews/crewGroups.js; exported by scenes.mjs to public/examples/groups, *Ships’ crews* in the
  Groups library): `frigate-crew` (50: gunners, topmen, able seamen, helmsmen, the carpenters, the boys, each at a
  station; her orders) and `gun-crew` (a gun's captain, three hands and a powder boy at `gun.starboard.7`, to quarters
  from the start). Placed (models/agentGroup.js), a group with a vessel is that vessel carrying its crew group
  (groups.js `groupVehicles`; the frigate's `crewGroup` param; frigateWorld.js `crewFromGroup`).
- Tests: test/stations.test.js (5), test/crewOrders.test.js (5: make sail claims the topmen and the set rises only
  while they haul; a fire preempts the sheets), test/crewMachines.test.js (4: the gun crew's drill from clip acts,
  slower with a man down), test/crewGroups.test.js (3: the frigate crew from its file mans its stations under way;
  the gun crew from gun-crew.group.json; the files round-trip through the library), test/groups.test.js (the ship
  crews in the library).

**Left**: FEAT-193 (groups of groups and fleets), FEAT-194 (a dispatch behaviour), FEAT-195 (a day plan), FEAT-196
(paths on a moving deck: crewNav and aloftRoute as group pathing); shipParts reading `ship.repairHands` (the ship's
engine).

## Phase GP — The Rig workbench made real: hit zones, hit it, view, physics (`rigDamage`)

Branch `rigDamage`; five P0 items of the [features plan](features-plan.md): FEAT-172 (the user's hit zones used by
the simulation), FEAT-174 (hit it, for every kind), FEAT-173 (the View switches draw), FEAT-179 (physics and
environment on every rig) and FEAT-170 (one Rig UI). The rig files (FEAT-175, 176, 171) are another branch's.

- **FEAT-172: the zones the simulation uses.** The zone model left the workbench for src/models/hitZones.js (the
  📦 library's words too: blood, oil, fuel, fatal; a zone linked to a bone or a part; `toLibraryZone`). The tables
  are the defaults (src/sim/zoneTables.js `defaultZones`: the human's sim/wounds.js ZONES, the animal's
  models/creatureZones.js, the dragon's and phoenix's, a vehicle's models/vehicleZones.js); `applyItemZones` writes
  the user's into them in place (and back from a snapshot), so every reader (the hit tests, the AI's aim, the
  drawings) uses them; the human's are a multiplier over the table's (src/models/humanZones.js, the anatomy's
  segments to zones). src/sim/itemZones.js keeps them for the simulation: a zone the user added on a human or an
  animal is hit first, a changed zone carries its own hit points (`strikeZone`) and plays its effect once
  (sim/wounds.js `zoneEffect`: bleeding, a fire, slowed, a part broken off, killed); a vehicle's destroyed part
  reports its effect (models/vehicleZones.js `hitPart`). Saved on the item's rig (`hitZones`, what a rig file
  carries) and on its library entry; createSimulation applies them (`applyStoredZones`).
- **FEAT-174 / 173: the bench** (src/rig/rigBench.js), over whatever kind is on the Rig: a force (bullet, arrow,
  shell, blast, a blade, a push), a click on the item (the zone under the cursor) or a zone's Hit; the damage on the
  zone's hit points, the kind's own hit (the dragon's and phoenix's health, a vehicle's parts, a soldier's wounds),
  the effect played (blood, oil or fuel, smoke, fire as sprites; the linked part broken off and thrown; a stagger;
  death), the readout and Reset to whole. The View draws the skeleton (bones, or the tree of named parts), the IK
  ends, the physics boxes (the largest 60) and the added zones, with the object hidden or shown: lines and points,
  no new mesh materials.
- **FEAT-179: the environment.** Land, sea or air; gravity; buoyancy (on the sea a box hull of its size and mass,
  sim/buoyancy.js, Archimedes decides its draft or that it sinks; in the air a lift × its weight); wind and weather
  (sim/wind.js gusts); a push, a push down and a tow; the item moved in a group of its own, put back after. The motor
  boat floats by its own hull now (rig/vehicles.js: `makeBody` with its weight, its hull holed when shot), as the row
  boat did; the workbench's wind goes to it.
- **FEAT-170: one UI.** The dragon's, the phoenix's, the helicopter's, a vehicle's and the parts' own controls are
  moved into the workbench's sections (Animations, Hit zones, Hit it) and put back in their pane when another kind
  comes; opening a non-human kind opens the workbench.
- Tests: test/itemZones.test.js (the defaults for every kind; a car's zones edited and restored; the animal, dragon,
  phoenix; the strike and the library's words; a scene round: a torso at ×0, at ×1.5 with fire, an added pouch that
  kills; stored zones applied), test/rigWorkbench.test.js (the panel's wiring to the stage). In headless Chrome
  (ropes-work/rigdmg-check.mjs): the dragon, a tank, the boat and the car selected, the view drawn, hit by a shell
  and by a click, on a stormy sea.

**One Rig UI (2026-12-22, branch of FEAT-170, 171, 178).**

- **FEAT-170: the same sections for every kind, docked.** The workbench is docked in the Rig's properties
  (rig/rigWorkbenchPanel.js `dock`: not a pane of its own, open all the time, under the selection) and its tab row is
  the Rig's only one: the stage's old tabs (Agent, Looks, Body, Skills, Gear & loadout, Clips, Hit zones; the
  dragon's "Acts & hit zones", the vehicles' "Acts & hit parts") are gone from the bar (rig/stage.js: `wbDocked`; the
  aside's panes hidden, their controls in the workbench). A person's Clips are under Animations, his hit zones under
  Hit zones; his Agent, Looks, Body, Skills and Gear & loadout are "its own" sections after the shared ones
  (rig/rigWorkbench.js `OWN_SECTIONS`, `ownSections` from agentPanel.js `sectionsFor`: a dog's or an animal's
  without Body; no other kind has any), a section the stage opens itself (🌳 Skills…) opens in the workbench
  (`agentPaneOf`, `sectionOfAgentPane`; stage.js `wbSection`, openTab). `ownPaneFor` puts every control back in its
  pane before moving a section's (before, a control moved for one section was left out of the page when another
  opened). The workbench's widgets take the properties' look (stage.js CSS `:is(.panel,.rigWbPanel)`).
- **FEAT-171: Animations.** 🎥 Record from motion capture (a video or GIF, its name, lite/full/heavy, mirror, ⏺
  Record): stage.js `recordMocap` → `createFromVideo` (MediaPipe, rig/videoMocapRun.js; rig/videoMocap.js
  retarget), the clip made, opened in the clip editor and put in the item's animations; a person's skeleton only
  (`mocapWhyNot`: the dog's, the dragon's, a vehicle's say why). 🦴 Keys & IK: the dragon's, the phoenix's, a dog's,
  an animal's bones on a timeline (stage.js `keysFor` → openDragonKeys, openPhoenixKeys, openKeys:
  rig/beastClipPanel.js), its saved clips listed and opened on it (`api.open`); a person's: ✏️ Edit the clip and his
  own clips in the clip editor; a vehicle's: its joints in Skeleton & IK (`keysWhyNot`).
- **FEAT-178: the view.** (a) The Rig's camera stopped at 250 m (its far plane) and its fog closed at 80 m: the
  dragon flown off faded out whatever the orbit's limit. stage.js `viewFit`, for every kind: the orbit's limit at
  least 300 m, 40× its size and twice how far it went; the far plane and the fog kept beyond it as far as the camera
  is from it; View › Follow for every kind (the dragon's, phoenix's and helicopter's own Follow pressed with it).
  (b) Reproduced in the browser: File › Open… on Rex, the alley cat, the jeep (agents) and the dog objects, twice
  over: each opened at once, no dialog (fixed in GR); the test of it waited one tick for the import and failed on a
  loaded machine (test/libraryFileMenu.test.js now waits for it).
- Tests: test/rigWorkbench.test.js (+3: an agent's own sections and panes; motion capture and keys by kind; the
  panel docked — the same sections then an agent's own, its own controls in them, recorded into its animations,
  keys opened, follow, a dragon and a car the same sections), test/libraryFileMenu.test.js. Browser (headless Edge):
  the soldier, his Looks, Gear and Hit zones, the dragon (its keys on the timeline, flying followed), a car, Rex.

**Left**: a zone added on the dragon, the phoenix or a vehicle is hit on the Rig but not yet in a scene's own ray
tests; a vehicle's joints keyed on a timeline; the outliner (left) still differs by kind (a person's figures, a creature's
acts and zones) — it lists what is on the stage, not sections.
(Done 2026-12-22: the dragon, the phoenix and the helicopter moved by the bench's environment in their own simulations,
sim/flightEnv.js and rig/flyerEnv.js, their lift from their rig files: see GV's *The flyers' lift*.)

## Order

## Phase GN — The ship on the engine (`shipEngine`)

Branch `shipEngine`; the [engine plan](engine-plan.md)'s ENG-130 … ENG-134 (the ship on the engine): the frigate as an
object of pieces (a wooden hull, cloth sails, hemp lines) whose fire, breaches, flooding, parted lines, torn and burning
sails, rams, groundings and fallen men are the engine's general laws, the ship's code adapting its data to them. Her
behaviour and look kept; each case proved on the engine in test/shipOnEngine.test.js (14 tests). Documented in
[physics and sound: the ship on the engine](../../engine/physics/floating.md#the-ship-on-the-engine).

- **ENG-130: the direct duplicates.** The stashed hull's fire under way (src/vehicles/water/frigateWorld.js `stepStashFire`, its own
  `STASH_FIRE` gone) is physics/chunkFire.js `stepChunkFire`, which gained hooks for any voxels off the grid (`place`,
  `active`, `gone`, `wet`, `toAir`, the grid's skin, `flameFlux`); a shot's way through her voxels is sim/tankGun.js's
  energy-budget `penetrator` (the tank gun's own penetration uses it too); a ball's skip on the sea is sim/ballistics.js
  `resolveImpact` (a `waterShot` class: a heavy sphere's fixed critical angle, Johnson's, its edge sharp at 7° as the old rule's), with the ball's own seeded
  random so the world's is not drawn on.
- **ENG-131: flooding.** sim/buoyancy.js gained a hold of compartments (`makeHold`, `stepFlood`, `holdWater`: holes,
  openings between parts, pumps, water poured in, each part's free surface level in the world) and settling on the
  bed (`restOnBed`). The frigate's leaks (two sides joined by her well and her gun deck) and her foundering (her ports as
  holes), and the submarine's flooding, are it. (Her hold's open share 0.9 of her cells: at 0.7 it held less than her
  reserve buoyancy and she would not go down.)
- **ENG-132: the rig's lines.** sim/lines.js `RIG_HEMP` (hemp kinds by role, scaled to their breaking load: `PARTS.breakN`
  reads them); near the eye a line so loaded is an engine line hauled by the load (`haulLine`, `pullLine`) and parts
  where the solver's tension passes its breaking load ('overload'); far off the timer as before.
- **ENG-133: a sail's damage is its cloth's.** src/vehicles/water/sails.js `tearSail` (a strike, a blast, a split, flogging open its
  net's threads in their tear order; far off a coarse net, not stepped or drawn, kept as the record and widened by
  `tearTo` in a gale), `sailNet`, `readTorn` (`s.torn` read back from the net). The cloth's own fire (sim/lines.js
  `igniteNet`, `stepNetFire`, `netBurnt`: up three times as fast as across, fanned by the wind, threads burnt through,
  burning scraps) is a sail's burning (src/vehicles/water/shipParts.js `igniteSail`). A mended sail's net is made anew.
- **ENG-134: collisions, links and ragdolls.** physics/hullContact.js (`ramContact`, `bedContact`: the laws of a ram and of a
  keel on the bed) under src/ai/commanders/naval.js `stepCollisions` and `stepGrounding`; the ragdolls of a moving frame
  (`makeFrameWorld`, `stepFrameWorld`, `settleFrameBody`) and a man held by a moving point (`snatchMan`, `releaseMan`,
  `stepSnatched`) in sim/bodyRagdoll.js, src/vehicles/core/deckRagdoll.js adapting them. The engine imports no ship now:
  sim/worldSteps.js (`onWorldStep`, `runWorldSteps`; src/vehicles/water/register.js registers the frigates and the shipyards),
  sim/flung.js `frameFalls`, sim/kraken.js `PREY`, sim/clothCut.js on the sails' nets.
- Tests: test/shipOnEngine.test.js (a stashed oak wall burns and spreads, quenched under the waterline; the penetrator
  stops, breaks and exits; a ball skips at a grazing angle; a breach lowers the freeboard and lists her, the pumps hold a
  small leak, a hull settles on the bed; a sheet parts when the sail's load passes its breaking load; a sail in a gale
  splits far off, at rest not, set burning it burns through; a cloth burns through by its own fire; the ram and bed
  laws; a ram holes the struck ship; rock holes a keel, sand only drags; a frame ragdoll falls and settles, a held man
  is carried; no sim/ or physics/ file imports src/ship).

**Left**: the hulls are not bodies in the shared PhysicsWorld and the grapnels and a fouled stem are not its joints (their
laws are the engine's: ENG-135's one hull); shipFire.js's combustion and its own tearing of a sail (ENG-136);
shipParts.js's `shotThroughLines` still meets her lines by the ship's geometry.

## Order

## Phase GL — The frames after a group is placed, a crossing, and a boat put on the water (`p1Engine`)

Branch `p1Engine`; three P1 frame items of the [engine plan](engine-plan.md): ENG-81 (the frames after a group is
placed, after GK), ENG-121 (the Port city's crossing within twice a frame) and ENG-122 (the Fantasy isle's frames after
a crossing). When and where things are built only: the hair, the clothes and the faces look as they did (the hair's
arrays and the bare body's skin weights checked equal to the old build's). Measured in headless Chrome on D3D11 at
medium on the laptop, shared with up to two other agents (the frame times are noisy).

**ENG-81.** windowEntry in Edit world, a squad (Fire team) placed, every frame for 20 s after:

| | longest frames (ms) | frames over 100 ms (their sum) |
|---|---|---|
| before (e07b140a), three runs | 1 983 / 872 / 660 / 531; 598 / 579 / 454 / 271; 1 001 / 544 / 537 / 535 | 14 (5.6 s); 6 (2.3 s); 10 (4.4 s) |
| after, four runs | 512 / 185 / 148; 478 / 184 / 176; 547 / 256 / 156 / 134; 396 / 209 / 107 | 3 (0.8 s); 4 (0.9 s); 9 (1.7 s); 4 (0.8 s) |

- **A groom's hair made in a worker** (operator/hairBuild.js, three-free: the shells' and the cards' arrays;
  operator/hairBuild.worker.js; hairGroom.js `cachedLater`, `HAIR_WORKER`, `hairPending()`): a groom not yet built is
  sent to the `hair` kind of the page's worker pool (two at most), one task a groom and its looks; the man is bald a few
  frames and takes his hair when it is in, if he still wants it. The same arrays as on the main thread; on the main
  thread where there are no workers (node, the tests); inlined in the Rig's one-file build. Was ~0.36–0.6 s a groom.
- **A weapon kind's clips baked when first played** (operator/rig.js `weaponClips`, `swapClips`, `actionOf`): each clip
  a getter that bakes itself, each action too; the clip playing is baked at once. Was ~0.41 s a kind.
- **The bare body spread over frames** (rig.js `loadAnatAssets`, `skinWeightsLater`): its parts skinned a frame each,
  the body's skin weights a few thousand vertices a frame (the same weights). Was ~0.19 s in one frame.
- **The notes' pins** (editor/annotationsUi.js): a scene without notes made a new empty list each tick, so the outliner
  was refreshed every 120 ms (50–180 ms each); now it is compared by the scene's own list.
- **Left**: the placing frame (the rebuild, ENG-80, ~0.45 s) and a program used before its compile is done
  (`getProgramInfoLog` at its first draw, up to ~0.55 s now and then).

**ENG-121.** portCity, harbour → highway → harbour → highway on foot, the worst frame within 1.5 s of each crossing
(p1e-port, from GF's bench; the medians are the run's, the machine loaded):

| | worst frames (ms) | the run's median frame (ms) |
|---|---|---|
| before (e07b140a) | 717, 629, 664; 699, 572, 516 | 88–90; 71–75 |
| after | 450, 300, 350 | 100–166 |

- **A surface not whole yet in play** (render/worldSurface.js `playSendMs`, render/view.js `inPlay`): after a crossing
  whose area was not made ahead in time (`adopted: false`) the smooth surface was meshed in as many whole jobs as the
  pool took, in one frame (250–370 ms); in play it is gathered 12 ms a frame now, as when it is whole. Behind the
  loading screen it still takes them all.
- **Left** (CPU profiles of the frames after): a program used before its compile is done (`getProgramInfoLog` at its
  first draw: 370 ms in the shadow pass, 330 in the main), GPU uploads (~1 000 `bufferSubData` in one frame). Not yet
  twice a frame.

**ENG-122.** **A float's rest and its first tuning kept** (sim/buoyancy.js `equilibrium`, `tune`; `eqKey`): by the
float's spec (loads, flotation, windage, the water's density) and its state (where, mass, the sea's level, the yaw,
roll and pitch asked for), at most 256; a copy each time. A boat put on the water again (world/services/voyages.js `putFloat`,
the same spec on the same sea) costs nothing: in node 8–27 ms of rest and 34–52 ms of tuning a boat → 0 ms the
second time. Not measured in the browser here (the machine shared); GF's worst frames there were 233–550 ms, the
boats' part 40–150 ms. **Left**: the first time a spec is put on the water, the new area's first draws and figures.

Tests: test/placeFrames.test.js (the hair worker faked on the thread: bald meanwhile, the same arrays, one task a groom,
a cache hit, a looks change; the lazy clips and actions; no outliner refresh a tick; the worker's imports not bare; a
boat's rest kept); groomFigure, groom, faceSculpt, soldierKit, weaponposes, annotations, clipShip, doorsVehicles,
clothFigure, sculptFigure, voyages, meshPool, worldSurface, seamlessAhead green; buoyancy green but for "the islet's red
and blue boats" (keel 0.027 m under the sea), which fails on the base too. Browser: windowEntry with a squad placed and
portCity's three crossings, no page errors but three's D3D warnings.

What's left: the program used before its compile is done (asyncCompile: a program's key changed after its background
compile, or its shadow variant never compiled ahead), the placing frame's rebuild (ENG-80), the crossing's GPU uploads,
a browser run of the Fantasy isle's crossings.

## Order

## Phase GM — Faces at a close-up, the clothes fitted to the sculpted body (`p1Body`)

The AAA plan's P1 figures ([AAA-9](AAA-plan.md#people) cloth through the body, [AAA-1](AAA-plan.md#people) faces; its
steps A3 and A5 in part), procedural (no scans, no installs).

What was done:
- **The drapes fitted to the body as drawn** (sim/clothDrape.js `fitDrapes`, `bodyIndex`): the drape is made on the
  average skeleton against the layers' field (`SC.skinDepth` and the layers' growth), but the body drawn is his bake
  (muscle, fat, the brush sculpt) carried onto his skeleton by its skin, so an obese chest, a woman's hips and seat
  stood through the cloth. Now each design's drapes are fitted to the body mesh: both taken into his build's rest
  space (operator/clothFigure.js `bodyMaps`: rigLayout's bone maps, a vertex of bone i to J'ᵢ + Mᵢ(v − Rᵢ);
  `mapPoints`, `unmapPoints` with each vertex's blended map), each garment pushed out of the mesh to its offset (the
  closest point on the nearest vertex's triangles, a 3 cm grid), the push spread to the cloth round it along the edges
  (`FIT.spread`, four passes), the garment over the ones under it, and where it lies at its offset over the skin
  (within 0.6–2.4 cm of it; live panels excepted) skinned as the skin under it (the body's weights at that triangle's
  barycentre), so the cloth on his chest moves as his chest does and a jacket with the shirt under it; then back to the
  bind pose.
- **When** (`fittedFor`, `ClothRig.fit`): once per design and body mesh (four kept a design), when he is dressed, when
  his body is rebuilt and when his build changes; in the Rig's sculpt mode (the Body tab) to his live copy, once a
  stroke or a slider has rested 0.3 s (its positions' version the key). Before, nothing was fitted there: the heavy
  man's body stood through his jacket at the shoulders, the forearms and the knees (`p1body-bodyB4-cloth-heavyMan-*`
  against `p1body-bodyA7-cloth-heavyMan-*`). About 0.15–0.25 s on the main thread a garment set in the browser (the
  laptop loaded), at a change only; the drape itself stays in the worker. `CLOTH_STATS.fits`, `fitMs`.
- **The eyes' size** (operator/faceRig.js `EYE_SCALE`): the slider scales the eye, its lids and its pit ±8 % (was
  ±14 %: the eyeball 15.4 mm at 1, a doll's; the look of a large or small eye is the lids' opening).
- **The nasolabial fold** (operator/sculpt.js gFace): a soft crease under the cheek's fullness beside it (was a 1.1 mm
  groove 2.7 mm wide, a hard line on a young face); its painted age line (garment.js skinSurf) a soft shade.
- **The lids' shade on the eyeball** (garment.js, the eye's branch): by where this pose's lid edges are (faceRig.js
  lidPoint: the lid, the squint, the sculpt's arcs), the ball's point turned by the gaze as the vertex shader turns
  it: a band under the upper lid, less over the lower, the corners darker (was a shade by height on the ball at rest,
  which turned with the eye).
- **The lips** (skinSurf): deeper towards the line between them, the upper's pale roll along its border, the lower's
  middle wetter.

**The cost** (windowEntry at medium, headless Chrome, the GPU's time of the frame's renders by timer query, median of
each run's frames; before and after served in turn, two runs each, the laptop shared with other agents):

| View | Before (ms) | After (ms) |
|---|---|---|
| The default view | 45.2, 40.3 | 40.8, 41.9 |
| 2.3 m from a soldier | 56.6, 56.0 | 56.8, 56.4 |

Within the noise (the near view +0.5 %): windowEntry's soldiers wear no pattern clothes (no drape, no fit), and the
face's changes are a few instructions in the eye's branch and the skin's.

Tests: test/clothFit.test.js (new: pushed out to the offset and the push spread, the layers kept, the skin's weights
taken near the skin at its offset and blended out, a jacket's too, the bone maps' round trip and the fit in their
space); test/clothFigure.test.js (new: no vertex of a shirt or trousers inside the obese or the woman's body at rest,
fitted again when the build changes); clothDrapeWorker, clothPull, clothPattern, faceAnim, faceSculpt, garment,
fabricSkin, shaderAnchors, materials green. Browser: the Rig (threeTrees) with the heavy man and the tall woman
dressed (shirt, trousers, jacket) and the faces (base, woman, max) at a close-up, no shader errors; windowEntry
loaded.

What's left: posed, the deep creases where the body meets itself (the buttock on the thigh, the armpit in a crouch or
an aim) and the shirt through the jacket in a crouch: a mask of the skin under a garment, a posed pass of the layer
push; the fit in the drape worker if it shows; the woman's long head (the fem deltas); a scanned or high-frequency
face base and detail normals by region (AAA-1).

## Order

## Phase GQ — Retopology and remeshing (`retopo`)

Branch `retopo`; FEAT-144 of the [features plan](features-plan.md) (P1, L): a new surface for a sculpted, scanned or
generated mesh, in the Objects module (Model › Shape › **Remesh**) and by the assistant, in a worker
(objects/remesh.worker.js, `remeshAsync`; on the thread in node). Nothing vendored: every part written here, plain
JS importing nothing bare.

- **Voxel remesh** (objects/voxelRemesh.js): a signed distance on a grid at the voxel size asked (capped at 8 M
  points), its zero by marching cubes (shared edge vertices: welded, closed). Each point within r = √3·h of the
  surface gets its exact distance and a side by the interpolated normal; the outside is a flood from the grid's
  border through the points further than r, and on through the near points in front of a surface whose ways to it
  agree, a few steps from the far ones; what it misses is inside. So open, crossing, inside-out and hollow meshes
  all come out one closed solid: the TRELLIS camel is a hollow skin 1.4 cm thick in places (its parts' walls
  thinner than a voxel), which the first version, signing the near points by their side alone, turned into 1 351
  parts with its legs in crumbs; it is one part now. Symmetric: the grid made symmetric about x = 0, the +x half's
  field mirrored. Regions (and colours) by the nearest face of the original (objects/meshQuery.js `TriGrid`).
- **Quad remesh** (objects/quadRemesh.js): on the original when it is closed, manifold and not over 60 triangles a
  quad asked, else on a voxel copy at half the edge; parts smaller than four squares dropped; the edge L from the
  base's area and the count asked, corrected after rounds 2 and 4. Eight rounds of Botsch–Kobbelt isotropic
  remeshing (split over 1.55 L, collapse under 0.75 L, valence-3 vertices taken out, flips to valence 6, tangential
  smoothing), each vertex put back on the base along its normal onto faces facing its way; meanwhile a 4-RoSy cross
  field (sharp edges over **Sharp edges kept over**, 40°, and the curvature's directions as its prior, smoothed by
  Gauss–Seidel) and, from round 3, each vertex drawn onto the field's lattice (Instant Meshes' position field, the
  neighbours' votes rounded to lattice steps). Then the triangles paired into quads greedily by how square and how
  along the field the pair is, with swaps (an unpaired triangle takes a neighbour whose partner pairs another).
  **All quads**: each polygon split once more (quads only). **Symmetric**: the +x half remeshed with its rim on the
  plane kept as a feature line, mirrored and welded (a polygon lying on the plane dropped with its twin).
- **The original's look carried over** (objects/remesh.js, objects/bake.js): regions per face, a quad's two
  triangles one region; colours per vertex; pieces' faces remapped (`remapPieces`); a new smart uv (angle 50°); the
  normal map (the original's surface in the new one's cotangent frame, three.js's convention) and each slot's image
  (the colour map, rough, metal, ao, emissive) sampled at the closest point of the original, dilated, as
  `remesh_normal.png`, `remesh_<slot>.png`. Default on for quads, a choice for voxels.
- **Decimate** (objects/decimate.js): quadric error edge collapses on the welded places, uv by wedges; planes that
  keep the rims, region borders and uv seams; a pass keeping the uv whole, then one with the seams eased so the count
  is reached; the LOD's levels (objects/lod.js `simplifyMesh`, library.js `saveLod`: each level from the one before)
  by it, vertex clustering only where it cannot reach the count.
- **The UI** (objects/panel.js, objects/stage.js): Method (Quads, Voxel, Decimate), the count or voxel size (the
  faces it will make shown), sharp angle, all quads, normal map, symmetric; **Preview** draws it in the object's
  place with its wire (the quads' edges, light blue), counts and time in the status, nothing changed; **Apply** one
  undo step; Cancel, another object or another section drops it.
- **The assistant**: `remesh` (voxel or decimate) and `quadRemesh` in the one tool table, in the objects group,
  previewed on the stage and applied as the other object edits are (assistantObjects.js).

**Measured** (node, the laptop shared with two other agents; the time with the uv and the bake):

| mesh | operation | faces | quads | closed | time |
|---|---|---|---|---|---|
| TRELLIS camel (imported/camel), 145 830 triangles, not closed | voxel 0.02 m | 66 152 triangles | | yes | 4.6 s |
| | quads 3 000 | 3 221 (5 886 triangles) | 83 % | yes | 5.0 s |
| | quads 3 000, symmetric (across its length: a stress) | 3 156 (5 852 triangles) | 85 % | yes | 13.9 s |
| | quads 8 000 | 7 986 (14 822 triangles) | 86 % | yes | 10.8 s |
| | decimate 20 000 / 4 000 | 20 000 / 4 000 | | (as it came) | 2.6 / 3.1 s |
| sculpted sphere (160 pulls and creases), 52 180 triangles | voxel 0.015 m | 46 300 triangles | | yes | 0.7 s |
| | quads 2 000 | 2 069 (3 900 triangles) | 88 % | yes | 5.4 s |
| | quads 2 000, symmetric | 1 942 | 91 % | yes | 4.1 s |
| | quads 2 000, all quads | 2 160 | 100 % | yes | 3.3 s |
| | decimate 5 000 | 5 000 | | yes | 0.7 s |

In the browser (Chrome, the worker, the camel's 1 k texture baked): the camel's quads 3 000 in 9.1 s, its voxels at
0.02 m in 9.5 s; a sculpted sphere (31 370 triangles) to 1 466 symmetric quads (88 %) in 3.5 s, applied (2 750 triangles) and undone (31 370); no page errors. Screenshots: ropes-work/shots/retopo-camel-before.png, retopo-camel-quad3000.png,
retopo-camel-voxel.png, retopo-camel-quad3000-shaded.png, retopo-sculpt-before.png, retopo-sculpt-quad1500-sym.png.

Tests: test/remesh.test.js (voxel: overlapping parts once, a sheet a slab, a hollow skin one filled part, symmetric,
the camel closed and one part; quads: counts, share, closed, sharp edges, symmetric, all quads; an object's regions,
maps baked into a new uv, pieces; decimate to the target with uv and regions, the LOD by it; the panel's preview,
Apply, undo; the assistant's tools); objects, objectsPanel, objectsTools, objectsEditMore, objectsImport, objectLod,
lod, assistantObjects, assistant, materials green; toolTokens' "objects 7 tools" was already stale (14 before, 16
now). Browser: windowEntry in Objects loaded, no page errors.

**Left**: a source normal map carried into the bake (only its colour and the other slots are); the sharp edges kept
on a voxel base (they are on an input base); the pieces' remap undone with the mesh (the mesh is); the quads' share
at high counts on a generated model (~70–86 %); the voxel size's face estimate from the original's area (high for a
hollow skin); a few dark spots in the camel's baked colour (not looked into).

## Order









M → N → O → P → Q → R → S → T → W → U → V → Y → X → Z → AA → AB → AC → AD → AE → AF → AG → AH → AI → AJ → AK → AL → AM → AN → AO → AP → AQ → AR → AS → AT → AU → AV; then, split by domain, AW → AX → AY → AZ → BA → BB → BC (the frigate), BD (the railway), BE → BF (boats in the waves), BG → BH (animations), BI (the sea battle and its tactics) → BJ (the kraken: sighted and fled from by BI's tactics), BK (voyages), BI → BL (the docks and the shipyard: mending BI's damage) → BM (the intro movie, over all of them) → BN (ballistics and the sea's sounds); BO (the forests' creatures: the giant spider, monkeys, songbirds); BP (the forest floor: ground cover and webs in the trees, the webs drawn anew); BN → BQ (hail, on BN's ballistics); BR (the castle's court and its approach); BS (the submarine); BR → BT (the great hall and the king's feast, in BR's castle); BU (the game layer: saves, menus, gamepad, languages, access, the profiler); then the requests of 2026-11-23, a branch or more each: BV (faces: `faces`, `faces2`), BW (clouds: `clouds`), BX (shores and dunes: `dunes`, `water2`, `water3`, `water4`), BY (water-shy animals, apes, fish: `creatures3`, `creatures4`, `creatures5`), BZ and CA (the dog's scent; the soldiers' window entry, blocked ways, laser marks, flares: `soldiers2`), CB → CC (senses by mirrors and glass, the light; then the cameras as a sense: `surveil`, `nightSight`), CD (creaking wood: `creak`), CE (exhaust and the car in winter, shaped car bodies: `winterCar`, `cars2`), CF (the quality audit: `qualityAudit`), CA + CC + CD + CE → CG (the office raid film over them: `officeMovie`, `office2`), CE → CH (the road, the weather and the wind on a car, the user's later request: `carDynamics`); CI (the night's light and the fixes after the browser check `verify7`: `night2`, `water2`–`water4`, `office2`; the tests steadied under load: `fixTests6`, `fixTests7`); then the requests of 2026-11-27, a branch or more each: CJ (the top bar: `editorUx`), CK (the Rig around named agents: `rigAgents`), CL (editing any animation: `animEdit2`, `animEdit3`), CM (sculpting: `sculptBody`, `sculptSkin`, `sculptLook`, then `sculptFur`), CN (the terrain take-over: `terrainTake`), CO (gravity and time zones: `zones`, `zonesFix`), CP (the winter look: `winterRoad`, `winterLook`), CQ (riders and bikes: `riders`, `bikeLook`, `kitFix`), CR (the office look and the film light: `officeLook`, `filmLight`), CS (Groups: `groups`), CT (Objects: `objects`), CU (the night sky: `nightSky`), CV (weapons as things, attachments, the sniper, the view, the follow cam: `weapons`); then the requests of 2026-11-30: CW (the Terrain editor, more: `terrainEditor2`, part 1 of 3), CX (water on the land and the sea by its floor: `terrainWater`, part 2 of 3), CY (vibration and pressure waves: `terrainShake`, part 3 of 3); then the requests of 2026-12-01: CZ (nature's forces: `natureForces`), DA (rigged vehicles and doors, getting in and out by a clip, a clip's soundtrack: `rigVehicles`), DB (sculpted faces: `sculptFaces`), DD (moving through water and blood in it: `waterFx`), DC (forces, damage and destruction: `destruction`), DE (clouds, the wind on the map, bamboo: `weatherLook`), DF (spells, bodies, senses: `bodyCombat`), DG (crews, groups, ship damage: `crewsShips`), DH (scene files: `sceneFiles`), DJ (scene looks: `sceneLook`), DI (open points: `openFixes`), DK (skyValley: `skyValley`), DL (water and sand: `waterSand`), DN (help: `helpPages`), DM (glass and hail: `glassHail`), DP (climbing: `climbTech`), DO (films: `filmScript`), DQ (anatomy: `anatomy`), DR (climbing gym: `climbGym`), DS (leftovers: `leftovers`), DT (ground and dust: `groundDust`), DU (water: `oneWater`), DV (vehicles: `oneVehicles`), DW (spell hall: `spellHall`), DX (bodies and sound: `bodiesSound`), DY (spell fixes: `spellFix`), DZ (sim core: `simCore`), EA (render core: `renderCore`), EB (fire and particles: `fireFx`), EC (lookups: `lookups`), ED (people drawn: `peopleDrawn`), EF (blasts and rays: `blastRays`), EE (navigation: `pathfinding`), EH (small merges: `smallMerges`), EG (ropes and cloth: `ropes`), EJ (editor stages: `editorStages`), EI (materials: `materials`), EK (flung bodies: `flungBody`), EL (film looks: `filmLooks`), EM (formations: `formations`), EN (voices: `voices`), EO (diver bubbles: `diverBubbles`), EP (example projects: `examples`), EQ (mirrors and reflections: `mirrors`), ER (pass-through spell: `passThrough`), ES (close combat: `closeCombat`), ET (figure looks: `figureLooks`), EU (tyres: `tyres`), EV (agent kit: `agentKit`), EW (settling dust: `dustLayer`), EY (culling: `culling`), EX (cloth cut and torn: `clothCut`), EZ (cenote: `cenote`), FA (the dragon breaks walls: `dragonWalls`), FB (martial arts and wall moves: `moves`), FC (insects: `insects`), FD (one collision rule: `collisions`), FF (soft bodies: `softBodies`), FE (animal moods and seasons: `animalLife`), FH (body design: `bodyDesign`), FI (culling, second pass: `culling2`), FK (feathers: `feathers`), FL (water with weight and force: `waterForce`), FO (the round-5 look problems: `backlogLook`), FP (the backlog verified: `backlogVerify`), FQ (feathers like the fur: `featherFur`), FR (the MCP test drive and teaser: `mcpShowcase`), FS (seamless areas: `seamless`). (The voyages were called BI, then BJ, in their own branch before the merges: the letters now are BI the sea battle, BJ the kraken, BK the voyages, BL the docks, BM the intro. In their own branches the forest floor, the castle's court and the submarine were each called BN, hail BO, the feast FEAST and the game layer GL: they are BP, BR, BS, BQ, BT and BU now.), FG (sails on the line solver: `sails`), FJ (trees in detail: `treeDetail`), FM (the MCP assistant: `mcpAssistant`), FN (annotations: `annotations`), FU (seamless areas finished: `seamless2`), FT (the missing MCP tools and script CRUD: `mcpTools`), FV (three.js r187: `threeUpgrade`), FX (the TODO split into three plans: `todoPlans`), FW (library files like scenes: `libraryFiles`), FY (panes hidden and folding; the story board's menus: `panes`), FZ (Objects: views, the join, previewed operations, editing, a material browser: `objectsTools`), GA (panes resized and moved; the board's zoom; members moved; the group's first pick: `panes2`), GB (no voxel cubes after an edit: `rebuildKeep`), GC (the load time and the frame at medium: `perfLoad`), GD (a tear that widens: `sailTears`), GE (material layers and the Objects' assistant tools: `objectLayers`), GF (seamless areas, the rest: `seamless3`), GG (the assistant's tools in Continue, loaded on demand and trimmed: `continueTools`), GH (the tool groups trimmed, measured in a model's tokens, picked better: `toolsTrim`), GK (the frames after a group is placed and campNight's draws: `p1Frames`), GJ (fabric you can name, skin that takes the light: `p1Look`), GO (crews as groups: `crewGroups`), GN (the ship on the engine: `shipEngine`), GL (the frames after a group is placed, a crossing, and a boat put on the water: `p1Engine`), GM (faces at a close-up, the clothes fitted to the sculpted body: `p1Body`), GP (the Rig workbench made real: `rigDamage`), GQ (retopology and remeshing: `retopo`), GR (the rigs as files: `rigFiles`), GT (wet, mud, stains and sand on skin, cloth and hair: `wetTraces`), GS (P0 objects: parts and species: `p0Objects`), GZ (buildings, props, trees and machines from their files: `filesProps`), GV (forces from a rig's animation: `rigForces`), GU (worn gear as the library's objects: `wornGear`), GU (worn gear as the library's objects: `wornGear`), HB (ragdolls from the rig file: `rigRagdoll`), GX (the vehicles and aircraft from their files: `filesVehicles`), GU (worn gear as the library's objects: `wornGear`), HA (digits, muscles and the LOD per joint: `rigDetail`), GW (the ships and the sea from their files: `filesShips`), GY (the creatures from their files: `filesCreatures`), GX (the vehicles and aircraft from their files: `filesVehicles`), HE (scenes from their files: `scenesSource`), HD (a piece of one figure worn by another: `garmentTransfer`), HC (the library's objects named and in folders: `libraryLayout`), HH (a kind's numbers, layout and routines in its rig file: `rigTuning`), HG (a reef painted with the terrain editor: `reefPaint`), HJ (the failing tests and the late first draws: `fixFailing`)

Since 2026-11-18 the work is split by domain (editor; modelling; scenery and storytelling; rigging and
animation; simulation and AI; rendering), an agent each in its own branch, merged here, then a
testing agent and a documentation agent. N builds on the species of M; O works on any vegetation, but is best seen in M's
rainforest. Each phase ends with the engine docs ([docs/engine](../../engine/README.md)),
the three plans (indexed by [docs/TODO.md](TODO.md)), the showcase page updated, and the node tests green.
