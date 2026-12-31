# The editor: modules, modes and layout

The editor is one page (`index.html`, `src/editor/editor.js`) over one world, the voxel simulation. This page covers
the top bar, the Scene's modes (▶ Play, ✎ Edit world, ⛰ Terrain), the Edit world tools (placing objects, the terrain
object's areas, drawn patrols), and the layout rules every module shares (docks, folding, resizing, trees, menus).
The other modules have their own pages; see the [index](../editor-and-tools.md).

## Quick start

```bash
npm install
npm run dev        # open the printed URL
npm run build      # static build in dist/ (relative paths, works on GitHub Pages)
npm test           # physics + scene tests (node:test)
npm run headless -- campfire 600   # run a scenario without rendering, print what happens
npm run serve      # the app without a bundler (http://localhost:5173/), where Vite cannot run
```

`npm run serve` (`scripts/serve.mjs`) is for machines whose policy does not let esbuild's executable run (Vite then
fails with `spawn EPERM` / "access denied"). It serves the source as it is, with an import map for `three` and
`lil-gui`; nothing is built. So nothing in `src/` may lean on Vite's transforms (`import.meta.glob`,
`import.meta.env`) or on node's `require` (`test/unbundled.test.js`).

`node scripts/build-rig-artifact.mjs out.html` builds the whole editor as one file (for a page published on
claude.ai; see [projects and files](projects-and-files.md#files-to-keep-on-a-shared-page)).

## The top bar

The bar has two rows (`src/editor/topBar.js`).

**The top row** holds the modules, each showing what is selected in it: **🌍 Scene: *name* ▾**, **🦴 Rig: *object* ▾**,
**👥 Groups: *group* ▾**, **📦 Objects: *object* ▾**, **📖 Story: *storyline* ▾**, and **? Help** at the end
(TopBar `onHelp`). A click on a module's name makes it active (the Scene comes back in the mode it was in). Its
selection (▾) opens the module's picker:

- the Scene's: its **File** menu ([projects and files](projects-and-files.md)), *In this browser* (save, the version
  history), export / import JSON, a new empty scene;
- the Rig's, Groups', Objects' and Story's: their File section (New…, Open… Ctrl+O, Export, Import) and *+ Place*
  ([library files](projects-and-files.md#library-files-an-agent-a-group-an-object-a-story-as-a-file)). The items
  themselves are listed by File › Open…, which lists and searches them (the Rig's: its agents and its rig objects,
  every dog breed, species and stand-in vehicle, the rigged objects).

The item shown's ⧉ Duplicate, ✎ Rename…, 🗑 Delete… head the module's second row (`editor.js` `libActs`); ⧉ Duplicate
(Ctrl+D) is one way in every module: [Duplicate](projects-and-files.md#duplicate-one-way-everywhere-wp-duplicate). Esc or a
click elsewhere closes a picker.

**The second row** holds the active module's tools:

| Module | Second row |
|---|---|
| Scene | ▶ Play · ✎ Edit world · ⛰ Terrain, then the scene's starts **🔥 Fire at start ⊘ · 🪂 Deploy here ▶ · 📍 Walk-in start** ([below](#the-scenes-starts-fire-deploy-walk-in)), then the ◇ Patrols and 🎬 Movie toggles (added by `editor/patrolPanel.js` and `editor/cinemaPanel.js`) |
| Rig | the read-outs (FPS, stats); the sections are the 🧩 Rig workbench's, docked at the top of its properties ([Rig](rig.md)) |
| Groups | Members · Behaviour · Place (Formation and Home area foldable groups of the right pane; Behaviour: the group's graph with the small arena that plays it docked below or beside it, [Groups](groups.md#the-behaviour-graph-and-the-arena-wp-groupflow-feat-448)) |
| Objects | Model (steps Model / Edit / Sculpt / Modifiers) · Materials · Hair · Head · Textures & UV · Physics · LOD · Import/Export · Place (`objects/panel.js` `OBJECT_TABS`; [Objects](objects-editor.md)) |
| Story | New story, + Scene, + Moment, + Ending, + Talk, 💬 Conversations, ✚ Connect, ✕ Delete, ⤓ / ⤒, its counts and **▶ Run** ([Story](story.md)) |

**Selections are shared across the editor** and kept in this browser (`fireEditor.rigObject`, `fireEditor.storyline`):
the Rig's object is what Edit world's *+ Add* palette offers first (*From the Rig*) and what the Rig opens on; the
Story's storyline is the one ▶ Run plays in Play.

**Keys**: P (Play), E (Edit world), Shift+R (Rig) work everywhere (P and E in the Rig too). In Edit world, as in
📦 Objects, G moves the gizmo and R turns it (W and T still do). F1 opens the help, F2 the information pane
([Play](play.md#deep-links-and-the-information-pane)).

**Links**: `?mode=edit` opens Edit world, `?mode=terrain` the Terrain mode, `?mode=story` the Story, `?mode=rig` the
Rig, `?mode=camp` the drone camp. The old pages `rig.html` and `camp.html` only send you on to the editor
(`?mode=rig`, `?mode=camp`). The drone camp is a world of another scale (a swarm over kilometres of hills,
`editor/camp/stage.js`) and opens as a stage of its own, with a way back. Its scene is its file's (FEAT-205:
public/examples/scenes/droneCamp/droneCamp.scene.json `scene.camp`: the drones' simulation, the camp's radius, the
HESCO ring and its gate (`camp.ring`: the drone camp's layout file, library/objects/props/military/drone-camp, and its
parameters, the world's camp's file too: FEAT-485), the tents, the sandbags, the desk and chair (`camp.objects`, `camp.sandbags.object`:
the library's buildings/parts/camp/desk, desk-monitor, desk-chair and sandbag since WP-PAGESCENES2), the operator's walk, the views).

## The modes and modules

- **▶ Play** (P): the world runs, with its tools, the walk-through, squads, fire and weather; the game menu replaces
  the editor's panel. See [Play](play.md).
- **✎ Edit world** (E): the world stops at its start; objects are placed and set up (below).
- **⛰ Terrain**: the ground edited from above. See [Terrain tools](terrain-tools.md).
- **🎬 Movie**: the film cameras and the place's movie. See [Films](films.md).
- **🦴 Rig** (Shift+R, or R from a selected character or vehicle): a stage of its own (`rig/stage.js`) for agents,
  squads, creatures and vehicles: their clips, gear, hit zones and rig files. See [Rig](rig.md),
  [rig files](rig-files.md), the [animation editor](animation-editor.md) and [vehicle parts](vehicle-parts.md).
- **👥 Groups**: squads, crews, herds and flocks; a group's behaviour drawn as a graph (orders, moves, conditions,
  formations, reactions, the drills: cover, a door breached) and played in a small arena with walls, low walls, doors and
  cover (WP-GROUPGRAPH1, FEAT-448), docked below or beside the graph (WP-GROUPGRAPH2); the scenes' placed groups play
  from their graphs (WP-GROUPGRAPH2). See [Groups](groups.md), [its drills](groups.md#drills-cover-a-shut-door-breached-an-enemy-wp-groupgraph1-feat-448)
  and [the scenes' groups as graphs](groups.md#the-scenes-groups-as-graphs-wp-groupgraph2-feat-448).
- **📦 Objects**: modelling, materials, physics and rigging of objects. See [Objects](objects-editor.md),
  [objects rigging](objects-rigging.md) and the [model library](model-library.md).
- **📖 Story**: the storylines as a graph, played in Play. See [Story](story.md).
- **🤖 Assistant**: a pane in every module. See [Assistant](assistant.md) and [annotations](annotations.md).

## Edit world

The world stops at its start. On the left is the outliner of the scene's objects (and its zones, in a scene of
several); click one there or in the view to select it. Drag the gizmo's arrows to move it (up too, onto a deck or a
roof) and its ring to turn it (W / T or G / R switch, or the buttons); its parameters are on the right.

- **+ Add** opens a palette of every model (walls, crates, the deck with its stairs, houses, characters, fuel,
  furniture, nature, whole places, *From the Rig*); then a click puts it there.
- **Del** removes, **Ctrl+D** duplicates (nothing selected: the scene, [⧉ Duplicate…](projects-and-files.md#duplicate-one-way-everywhere-wp-duplicate)), **Ctrl+Z / Ctrl+Y** undo and redo (the last 60 whole-scene states, shared
  with the Terrain mode).
- With nothing selected the right shows the world: name, size, voxel size, ground, weather. The fire at start, the
  deploy point and the walk-in start are in the sub navigation ([below](#the-scenes-starts-fire-deploy-walk-in)).
- Every change rebuilds the scene: the voxels are made from the description.
- In a scene of several zones (the carrier), *Scene objects › Zone* takes you to any of them and lists its objects.
- **⚙ Logic** opens the Game logic pane: the scene's rules and scripts, played in Play. See
  [Game logic](game-logic.md).

### The scene's starts: fire, deploy, walk-in

Three buttons side by side in the Scene's second row (`editor/sceneStartsBar.js`, FEAT-380), each dropped in the
screen: the button arms it, the mouse pointer becomes the walk-in start's pin (`editor/surfaceBrush.js`
`PIN_CURSOR`), and a click in the view on a floor, the ground or a deck (a wall: at its foot) puts it there with its
marker (🔥 orange, 🪂 blue, 📍 green with an arrow the way you face). A drag still orbits; Esc or the button again
cancels; from Play the editor goes to Edit world first; in the Terrain mode the click goes through the cut-away.

| Button | What it sets | Kept as |
|---|---|---|
| **🔥 Fire at start** | where a fire starts when Play begins (Shift+click: one more); **⊘** beside it: no fire at start, again the scenario's (the objects burning at start). Its tooltip says which it is now. | `fireStarts` [{ p, radius }] / `noFire` |
| **🪂 Deploy here** | where you are put down, walking, when you deploy; **▶** beside it deploys now (into Play). A place without a point puts you at its walk-in start, as before. | `deploy` { label, p, yaw } |
| **📍 Walk-in start** | where *Walk through* starts, facing the way the camera looks ([Play](play.md)); the Terrain panel's 📍 arms this one. | `walkStart` { p, yaw } |

Each is kept in the place you are in (a world of places: its zone; else the scene: `sim/sceneStarts.js`), saved in
the scene file, one undo step, and used by Play (`sim/createSimulation.js`, `main.js` `deploy`). The fire's radius
is in `src/files/rules/sceneStarts.json`. They replace the World properties' fire toggle and the places list's
*Deploy here* entry.

### Lights: the 💡 Light button, their icons, aim and cone

A light (`public/library/models/light.json`: omni or directional, its colour, strength, reach, when it is on, shadow, cone, aim) has
no voxels, so it is drawn as an icon you can click (WP-LIGHTUX, FEAT-452):

- **💡 Light** in the sub navigation (`editor/lightTool.js`, beside 🔌 Cable) places one: the button lights up and
  Properties show the *Light tool* (place on a surface, the bulb its height above, or at the point clicked) and the
  *New light* settings (kind, colour, strength, reach, when, shadow, cone, aim, height). A click in the view puts it
  there, one undo step, selected; Esc or the button again: off. + Add › Lights still has it too.
- **Icons** (`editor/lightMarkers.js`, `editor/lightIcons.js`): every light of the world (a flood light's lamps too)
  is a bulb (omni) or a spotlight with its cone and aim line (directional), a stem down to its foot. They keep their
  size on screen (`render/lightAim.js` `iconScale`), are drawn over everything, and are hidden in Play and while a
  film plays or is recorded. Click one to select its light: the gizmo at its foot moves it.
- **Aim and cone**: a selected directional light shows an orange ball at its aim line's end (drag it: the light aims
  at what is under the pointer) and a diamond on the cone's rim (drag it: the cone widens or narrows). Pan, tilt and
  cone are written as you drag, the light follows live, one undo step when let go.
- **Properties**: the light's settings in one panel (`editor/lightPanel.js`, shared with the 💡 Light button and
  human.html's studio lights). Colour, strength, reach, cone, aim, height and shadow show live while a slider moves;
  the world is built again when it is let go (a change of kind needs that).
- **The assistant**: `addLight`, `editLight` and `keyLight` are unchanged; a light it adds gets its icon when the
  world is built.

Numbers (icon sizes, the default placing height): `src/files/rules/lightUx.json`.

### The outliner

The outliner is a tree (`ui/tree.js` `mountTree`): 🌍 World first (its properties), then ⛰ World & ground,
🧍 People, 🐾 Animals, 👥 Groups (agent groups and composite groups, their members inside), 💡 Lights, 🎥 Cameras & film,
⌂ Places & rooms, 📦 Imported, then the objects by the palette's headings (`editor.js` `OUTLINER_CATS`,
`outlinerCategory`). Three or more of one kind in a branch get their own branch (*Window ×12*); what is inside an
object stays under it. Its headings (Places, the notes) fold too.

A creature or a person is listed by its species and its own name, with its icon (FEAT-294, `editor/objectNames.js`
`objectNames`): *🦌 Red deer* (×7: how many), *🐎 Horse 1*, *🐎 Horse 2* (the same name twice or more numbered in the
list's order), *🐎 Bella* (renamed; its species beside it), a dog by its name and breed (*🐕 Rex*, Belgian Malinois),
a soldier by the Rig's agent he is, a squad by its unit (*🪖 Squad Alpha*). The same name is the right-click menu's
title and the selection's title in the properties. **The kind filter** under the list's tools (All kinds, 🐾 Animals,
🧍 People, 🚗 Vehicles, 🏠 Buildings & places, 🌳 Nature & ground, 💡 Lights & cameras, ▦ Other; `objectKind`) shows
only the objects of one kind, an object kept with what is in it; it is the editor's, not the scene's.

**▶ Gaits & moves** (a selected animal or dog, at the top of its properties; `editor/creatureGaits.js`): its gaits
(walk, trot, canter, gallop; a rabbit's hop, a mouse's scurry, an elephant's amble: the ones its body's rig in
`public/examples/rigs/animals.rig.json` has phases or strides for, `hoofed`, `parted`, `dog`, each at the speed
the species goes at in it, a dog's at its rig's `speed.*`), then *Idle (standing)* and its acts (graze, alert, lie
down, rear; a dog's sit, sniff, bark), then any clip of its own made in the Rig's 🦴 Keys. Click one: its creatures
play it in place, the world not running (`startPreview`: each one's `anim` and `speed`, and its own clock,
`a.preview`, that `render/animals.js` and `render/dogs.js` pose it by). **Speed (× its own)** plays it faster or
slower. **■ Stop** gives each one back what it had (its pose); selecting another object, a rebuild or another mode
stops it too. Nothing in the scene changes: no undo step, nothing to save.

**Right-click an object** (`ui/contextMenu.js`): ✎ Rename… (its name in the outliner, `ob.label`, kept in the scene;
empty gives its kind's name back; one undo step), Duplicate, 🙂 Face (an agent's: his face framed as the Rig's face test's Up front frames it, from his front; ↩ Back from the face puts the camera back; FEAT-360, [the editor as the face lab](../people/hair-and-faces.md#the-editor-as-the-face-lab-feat-360)), 🎬 Play clip with its objects… (a person's: a Rig clip keyed with 📦 objects played by him on the placed ones, the world played and he walks there as a task of his; FEAT-316, [the Rig](rig.md#objects-with-it-a-man-picking-up-a-crate)), 🐾 Track… (a person's in the running world: he tracks you, another person, a dog or a named beast on their signs, at a walk or a run, or ✋ Call off; FEAT-338, [tracking](../people/senses-and-intel.md#tracking-following-anothers-path)), ⌖ Focus (all of it in the view, the camera outside it at the distance that fits its bounding sphere into the field of view, looking at its middle: its bounds now as drawn, a frigate's drawn frame where she sails with her masts and yards (not voxels left at her berth, nor her origin), a kraken's body and arms deep or risen, a person or creature where it went; all of it under the sea (a kraken lurking): the camera under the sea too, level with it, and the water's murk thinned while it is focused so all of it shows (FEAT-310); then followed as it moves, a ship as she sails, the angle and distance you take with the mouse kept, till another object is picked or you leave Edit world; `editor/focusFrame.js`, numbers in `src/files/rules/focus.json`, FEAT-266), 🌿 Ivy brush on it, 🪨 Boulders brush on it (only where brushed, kept with that copy: [Objects › Coatings](objects-editor.md#coatings), FEAT-326), 🖌 Paint on it (brushes)… (the object brushes, [Terrain tools](terrain-tools.md)),
⇥ Into the one above / ⇤ Out (what it is in: the outliner's grouping), Delete. There is no hide / show: an object is
voxels in the sim (FEAT-70).

A squad's men selected in Edit world have 🌳 Skill tree… and 🎬 Clips… (the Rig's overlays, over the view). A squad,
an enemy, the dragon, a car or the jet selected opens in the Rig with *Rig the …*; the catacombs (with their phoenix)
with *Rig the phoenix*.

### The terrain object and its areas

**Terrain** (*+ Add › Nature › Terrain*) is the ground of the world shaped by areas (the model:
[world and places](../world/terrain-and-vegetation.md#terrain); the brush tools: [Terrain tools](terrain-tools.md)). It is laid
over the whole world, first in the scene, and what stood on the world's ground now sits on it (y *auto*).

Selected, its properties list its **areas** in stack order (later ones lie over earlier ones):

- click one to edit it (the gizmo jumps to it); ↑ / ↓ move it in the stack, ⧉ duplicates, ✕ deletes;
- *+ Hill*, *+ Pit / lake*, *+ Plateau*, *+ Patch* (a surface only) and *+ Polygon* add one where the view looks;
- in the view every area's outline is drawn over the ground (the picked one orange); a click on the terrain picks the
  topmost area there;
- with an area picked, the gizmo's arrows move it over the terrain (the up arrow raises or lowers its height), the
  green ring (T) turns it; Del deletes it, Ctrl+D duplicates it, Esc lets go of it (the terrain stays selected; Esc
  again: nothing).

An area's fields: name, on / off, shape (rectangle, ellipse, polygon: its corners as `x z; x z; …` metres in its own
frame), where, size, turn, height (+ raises, − digs), raise / dig or level (flatten at the height), edge slope width
and profile (smooth, linear, dome; 0: a cliff), roughness, surface, and per surface its grass moisture and tall grass,
its water / lava level, its snow depth.

### Patrols

With a squad, an enemy group or a soldier squad on patrol selected, its properties have a **Patrol** folder
(`editor/patrolPanel.js`, `ai/patrol.js`), and the view shows its drawn **path** and **area**. The full description
of drawn tracks (patrols, rounds, routes, a boat's route, a film of a route) is in
[Films › drawn tracks](films.md#drawn-tracks-patrols-rounds-routes-a-film-of-a-route); in short:

- the **path**: a blue line over the ground through its waypoints, the first white, an arrow on each leg the way they
  walk it (both ways for *back and forth*), the leg back to the start dashed for a *loop*, a ring where they stop;
  the **area**: a yellow outline with a box on each corner;
- *✎ Draw path*: each click on the ground adds a waypoint at the end; a click on a leg puts one in there.
  *✎ Draw area*: each click adds a corner (into the nearest edge); *▭ Rect* / *◯ Circle* make a 16 × 16 m or 8 m round
  area round the squad;
- drag a handle to move the point; click it to pick it: Del deletes it, Esc lets go; Enter or Esc ends drawing;
- a picked waypoint's options: pause there (s), look round while waiting, stance (stand / crouch), the pace of the leg
  to it (walk, patrol: weapon at the ready, run);
- *Clear path* / *Clear area*, *⇄ Reverse*; the order (*loop*, *back and forth*, *one way*: they stay at the end), the
  area's *random* spots or *sweep* (rows across it) and the **leash** (m) are in the Parameters;
- path and area are text params in the object's frame (`patrolPath` `"x,z 4s look crouch run; …"`, `patrolArea`
  `"x,z; …"`), so they move and turn with it, can be typed too, and are saved, undone and redone with the scene;
- a drawn path replaces the model's own patrol (the enemy rectangle, the camp patrol's circle). A squad with one
  patrols it in file as guards of its own team until contact (its threat offset unused), then fights as a fire team;
- on the leash: a man further than the leash outside the area (or the path, with no area) breaks off and runs back
  in, and they do not go after a threat that far out;
- **Home** (FEAT-232): *round it* (as drawn) or a place in the world, one of the scene's terrain ◩ areas (the
  `homeArea` param; a placed group has it too): with no path drawn they patrol the place, with a path it is the
  path's zone. **◩ New place** lays a Place area round the object on its terrain, links it and opens the Terrain
  mode's ◩ Areas tool on it. The linked place is drawn green and dashed while the object is selected. See
  [Groups › a place in the world](groups.md#a-place-in-the-world-home-and-patrol-areas).

**◇ Patrols** (the Scene's second row) shows every squad's path and area: in Edit all of the scene's, dim; in Play a
debug overlay of the guards' patrols as the world has them. In Edit a press on a point of any route or patrol shown
picks it and drags it straight away; a point of an object that is not selected selects that object first.

## The layout: one rule for every module

`ui/panes.js` (`dockBoxes`, `MODULE_DOCKS`) places every module's panes; the Rig's numbers and its overlay and sculpt
cases are `rig/layout.js` (`RIG_LAYOUT`, `rigBoxes`; `rig/stage.js`'s CSS is written from it).

- **One left dock**: the outliner (the figures, the acts; the hit zones in the Hit zones section), or the section's
  overlay in its place (the skill tree, the animations, the sculpt panel, a clip editor).
- **One right dock**: the properties, the active section's panel only.
- **The stage's own tools** (the transport bar, the Force box) in one strip along the bottom between the docks, only
  in the sections that use them (Clips, a creature's or vehicle's acts); the docks never cover it.
- **Read-outs** (FPS, the stats) in the bar's second row; the editor's hint line is off in the Rig.
- **One overlay at a time**: opening another closes the one shown, or, stacked (New animation from a skill), goes
  over it with **← Back**; Esc closes the top one.
- **The modules' lifecycle** (`editor/topBar.js` `setActive`, `own`; `ui/overlay.js` `setOverlayModule`,
  `setOverlaySection`): each overlay belongs to the module (Scene, Rig, Story) and section it was opened in.
  Switching module or section hides what belongs to the one left (its overlays, its panels, the stage's own) and
  brings it back as it was on return.
- **Pickers**: Esc closes the top bar's picker; a module's stage loaded for a picker (the Story's storylines, opened
  from the Rig) stays hidden behind the active one (`editor.js` `showStages`).
- **Forms** that would make the bar's row wrap open as popovers (Save as…: its name and group under its button;
  Enter saves, Esc closes).
- **Sculpting**: the sculpt panel takes the left dock, the right dock folds away, the figure is framed in the free
  stage.
- The Force read-out takes contacts from clips **played** only: one held, scrubbed or stepped by the transport or an
  editor gives none (its parts jump between frames).

### Panes hidden and reinstated

Every pane of every module folds away and comes back (`ui/panes.js` `registerPane`): the world editor's outliner
(`#outliner`) and properties (`#props`), the Terrain's panel (`#terrainMode`), the film pane (`#filmPane`) and the
movie's timeline (`#moviePanel`, at the bottom), the Rig's outliner and properties, the Groups' members and
properties, the Objects' outliner and properties, the Story's side panel, and the 🤖 Assistant (listed in every
module).

- **Its ✕** (top right corner) folds it to a **slim tab at its edge** (its name written down it; at the bottom:
  across); the tab brings it back. The view takes the room: the Rig's, Groups' and Objects' stages move their docks'
  edges (`dockLOff` / `dockROff`: `DOCK_CSS_FOLD`, `DOCK_CSS_FOLD_R`) and frame the subject between the open docks
  (`render/stageControls.js` `frameBetweenDocks`); the Story's board (a flex row) widens; Edit world's palette follows
  the outliner (`body.outlinerOff`).
- **▦ View** in the top bar (`editor/topBar.js` `drawView`): the active module's panes, a tick on each shown (a click
  hides or shows it; one not on the screen in this mode says so), **Hide all panes** (Tab) and **Reset layout**.
- **▦ View → Renderer** (every module; `editor/gpuMenu.js`, WP-GPUSWITCH): for **the world's view** and for **the
  editor's stage** (the Rig, Objects, Groups, the pictures), WebGL2 (the default) or WebGPU, remembered in the browser
  (`fireSim.editorGpu`), each titled with the path drawing now (`WebGPU · <gpu>`, or WebGL2 and why WebGPU was not
  taken). A change is taken at the next load: **↻ Reload to apply** opens the page again in the editor's mode
  (`?mode=…`, the link's `?gpu=` / `?stagegpu=` dropped). The world's choice holds on a page opened in an editor mode;
  opened to play, the game's Graphics › Renderer draws (said there). human.html has its own switch in its corner.
  The rules: [the WebGPU path](../rendering/renderer-core.md#the-webgpu-path).
- **Tab** hides every pane of the module; Tab again brings back the ones that were open (`paneKey`, from `editor.js`
  `key`). Not while typing in a field, not with Shift/Ctrl/Alt, not in Play, and not when the module has no pane on
  the screen.
- Remembered per module (localStorage `fireSim.panes`; without storage it works, unkept).
- Assistant: `setPanes { module, show, hide, hideAll, reset }` (`editor/assistantApi.js`).

### Panes resized and moved

- **Resized**: the inner edge of a docked pane (a left pane's right edge, a right pane's left, a bottom pane's top; a
  floating pane's lower right corner) is a handle: the gap beside it lights orange under the mouse (`edgeAt`, a hit
  test over the panes' boxes, so no handle element is needed and a scrollbar keeps its pixels). The size is kept
  within `PANE_SIZE` (180–640 px a side; 110 px to half the window at the bottom) and so that the view keeps
  `VIEW_MIN` (360 × 220 px): both side docks shrink in proportion when they would not leave it (`fitDocks`). A
  double-click on the edge restores the size.
- **Moved**: drag the **⠿** beside a pane's ✕ (or its heading: an h3 / h4 / `.head` / `.title` at its top). Drop zones
  show (a band along the left, right and bottom edges; the middle of every other docked pane: *Tab with …*); dropped
  elsewhere it **floats** where it was let go (a shadow, over the view, its corner resizes it). Esc while dragging
  leaves it where it was. A click on the ⠿ opens the same as a menu (Dock left / right / at the bottom, Float, Tab
  with …, Size as it was, Place as it was, Hide). A pane may say where it can go (`registerPane(el, { sides })`): the
  movie's timeline at the bottom or floating; the Story's side panel left, right or floating (it is a flex child,
  `flow`: its order and width set, not a fixed box).
- **Two panes on one edge** stack (each an equal share of its height; side by side at the bottom; a folded one its
  tab); **tabbed together** they share one place, a row of tabs along its top (`showTab`), the others `paneAway`.
  `paneLayout(w, h, panes)` is the rule as numbers (the boxes, the docks' sizes, the view).
- **The rest follows**: a module whose panes are unmoved is left to its CSS. Once a pane of an edge is moved or
  resized, that edge's panes are placed by `paneLayout` (inline styles) and their parent (the stage's root; the body
  for the world editor) gets `--dockL`, `--dockR`, `--dockB` (the Rig's overlay and sculpting still win with
  `!important`). The stages' strips sit between the docks and above a bottom dock (`bottom: var(--dockB, 8px)`), the
  Rig's read-out after the left dock, Edit world's palette beside the outliner wherever it is; the view is framed
  between the docks measured (`render/stageControls.js` `docksOver`: a floating pane frames nothing, a bottom one
  lifts the picture; the Rig's `viewFrame` uses it). Laid out again when the window is resized, a module entered
  (topBar `setActive` → `layoutPanes`), a pane shown or hidden.
- Remembered per module (localStorage `fireSim.paneLayout`: `{ module: { id: { side, size, group, active, order,
  float } } }`; the folds still in `fireSim.panes`); **▦ View → Reset layout** clears both for the module.
- Assistant: `setPanes` also takes `dock { id: left | right | bottom | float | with:<pane> }` and
  `size { id: px | null }`, and answers each pane's side and size.

### Folding in lists and trees

One tree (`ui/tree.js` `mountTree`) and one folding rule for headings (`foldHeadings`) serve Edit world's outliner,
the Groups' members (by kind, ×n on each), the Story's storylines (their conversations, their nodes by kind), the top
bar's pickers (scenes and projects, agents, groups, objects by heading), the palette (+ Add: the library by
category), the Open dialog's examples (by category when All is shown and nothing is searched), the Rig's outliner
headings and the Groups' palette by kind.

- A branch's ▸/▾ folds it; **Alt-click** folds it and every branch under it; ⊞ / ⊟ unfold or fold all; the selected
  item unfolds its parents.
- In a focused tree **↑ ↓** move over the rows shown, **→** unfolds (then goes in), **←** folds (then goes to the
  parent), Home / End, Enter.
- Folds are kept per list (localStorage `fireSim.folds`).
- The properties' lil-gui folders stay open or closed as they were, per kind of object (`rememberFolders`).

## Files

- `index.html`, `src/editor/editor.js` (the editor; `libActs`, `OUTLINER_CATS`, `showStages`), `src/editor/topBar.js`
- `src/ui/panes.js` (docks, folding, resizing, moving), `src/ui/tree.js`, `src/ui/contextMenu.js`, `src/ui/overlay.js`
- `src/rig/layout.js` (`RIG_LAYOUT`, `rigBoxes`), `src/render/stageControls.js` (`frameBetweenDocks`, `docksOver`,
  `stageOrbit`)
- `src/editor/patrolPanel.js`, `src/ai/patrol.js`; `src/editor/terrainPanel.js` (the terrain object's areas)
- Tests: `test/panes.test.js` (every module's docks at 1280×720, 1366×768 and 1920×1080, each dock open, folded, at
  its smallest, largest, too small and too large, with and without a strip: no two panels overlap, the view keeps
  `VIEW_MIN`; `paneLayout` stacked, tabbed, bottom, floating, folded; a pane resized, moved, tabbed, floated, kept
  across a reload, Reset; the drop zones), `test/rigAgents.test.js` (the modules' lifecycle, the layout rule's boxes),
  `test/unbundled.test.js`.

## Limits

- Undo in Edit world and the Terrain mode is whole-scene, 60 steps.
- There is no hide / show of an object (FEAT-70).
- The Rig's and the editor's outliners are not yet built on `ui/navPane.js` `createNavPane` (the help's tree with its
  search).
- Localisation: the editor's panels are English only.

## History

- FEAT-452 (WP-LIGHTUX): the 💡 Light button, light icons with aim and cone handles, one light panel (human.html too).

- FEAT-380 (WP-SCENEBAR): the scene's starts (🔥 fire, 🪂 deploy, 📍 walk-in) in the sub navigation, dropped in
  the screen.

- [Phase DH](../../plans/history/plan3-da-dn.md#phase-dh--the-editors-files-new-open-save-as-bake-scenes-as-data): the Scene's
  File menu in the top bar.
- [Phase FY](../../plans/history/plan3-fo-fz.md#phase-fy--panes-hidden-and-folding-the-story-boards-menus-panes): panes hidden and
  reinstated, folding in trees, the Story board's menus.
- [Phase GA](../../plans/history/plan3-ga-gq.md#phase-ga--panes-resized-and-moved-the-boards-zoom-members-moved-the-groups-first-pick-panes2):
  panes resized and moved, the board's zoom, the outliner's menu.
