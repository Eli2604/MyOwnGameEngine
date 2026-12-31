# Play: the panels, the tools, the game menu and the showcase

▶ **Play** (P) runs the world: the scenarios, the simulation's and weather's panels, the view, the tools you click
with, the game menu, saved games, the loading screen, the showcase page, the help, subtitles and the profiler. The
editor's other modes are in [the editor](editor.md); the index is [editor-and-tools.md](../editor-and-tools.md).

## The play panel

In Play the editor's panel has these folders (the game menu, below, replaces it while walking):

- **Scenario**: the example scenes (File › Open… lists them all; [projects and files](projects-and-files.md)). Among
  them:
  - the **smithy** at 4 cm voxels (`?scenario=metalBars`): a smith forges a sword that is a body of steel voxels
    moving with his tongs: heated point first in a fire of real charcoal voxels he blows up with the bellows through
    the air model (E at the lever to work it yourself), hammered on the anvil (physics-driven blows: the anvil's ring,
    the hot blade's dull thud), quenched in a trough of water voxels that boils off as steam, its hardness from each
    voxel's cooling, then onto the rack of his shop corner;
  - a wind-driven grass fire, a forest fire in fog, gas cylinders in a bonfire, a car's fuel tank in a fire, a gas pipe
    bursting in an office corridor with sprinklers (the headquarters of the military base), a house fire in the rain;
  - the **Fantasy world** (`?scenario=fantasy`, `tools/authoring/lands/dragonIsle.js`): the dragon isle in a sea of its own, one
    land of several places: the dragon island (hills, a canal, a pond, a gothic church under construction, a campfire,
    a house, the volcano, the waterfall with its walkway, river and mill, the dragons) with the catacombs of limestone
    and stacked bones under the church (torches, guards); the harbour village where you arrive (its landing stage, a
    boat round the coast) with the smithy off its square; a castle on a hill (`library/models/castle.json`: curtain walls,
    towers, a gatehouse with a portcullis and gates, the keep, a timber hall and stables) and below it the forest fire
    in fog in the valley; roads join them (signposts: E), the ground between the places drawn from the same height
    function as their voxels;
  - the **carrier's world**: an aircraft carrier with a flyable jet, a server room below deck, a gas line bursting in
    its main passageway (sprinklers; a rack of gas cylinders in the store room off it), its lower decks below the
    waterline (a fuel line bursts against the hull, the sea pours in, the ship settles and lists); an island group (an
    islet with a campfire, the military base on the camp island); a spaceship in orbit above them; the lake house (tea
    on the veranda, its garden with the washing line and the barbecue, a meadow with a wind-driven grass fire, oak,
    willow and pine in a grass fire) and the street beside it (a car fire next to a house, a garden on a dry day).
  - Old links to scenes that are now places of a world open the world at the place: `?scenario=laundry`, `teaGarden`,
    `winterTea` (the lake frozen), `grassFire`, `threeTrees`, `carHouse` and `neighbourhood` (the carrier's),
    `catacombs` and `foggyForest` (the Fantasy world's).
- **Simulation**: pause and time scale. The HUD shows the speed actually reached; big scenes run slower than real
  time on slow machines.
- **Weather**: air temperature, humidity, wind speed and direction, rain and fog, all changeable while the fire burns
  ([weather, sky and water](../weather-sky-water.md)).
- **View**: realistic or thermal-camera mode, flames, smoke, steam, fire light, and a section cut to look inside
  objects (for example heat soaking into a wall). Its options are described under [The view](#the-view) below.
- **Fire start**: every fire start (and a pending gas-pipe burst) is shown with a marker. *Choose where it starts*
  switches to the *Set fire start* tool: click the spot (Shift+click adds more) and the scene restarts with the fire
  there. You can return to the scenario's own start, or start without any fire (the tool then switches to the lighter).
  It is kept in the place you are in, as Edit world's **🔥 Fire at start** keeps it (dropped in the screen from the sub
  navigation, [the scene's starts](editor.md#the-scenes-starts-fire-deploy-walk-in), FEAT-380).
- **Walk-in start**: a green marker with an arrow shows where *Walk through as a firefighter* puts you and which way you
  face. *Set the walk-in start*: click a spot, and you will face the way the camera looks. Any floor takes it (FEAT-263, `sim/walkStart.js`): the
  ground, a deck, a floor indoors, a mesh drawn only; a wall clicked puts it at its foot, a ceiling seen from under it on the
  floor under it, and in a place underground or indoors the roof clicked from above (the catacombs' rock) on the floor
  under it (or the nearest covered floor within 4 m). It is kept in the place you are in (a world of places: its zone),
  saved with the scene and taken when the place is built again (`sim/createSimulation.js` prepareScene). The same tool is
  Edit world's sub navigation **📍 Walk-in start** (also armed from the Terrain panel, where the click goes through the
  cut-away that shows the floors of a place underground; [the scene's starts](editor.md#the-scenes-starts-fire-deploy-walk-in)). The numbers
  (head room 1.7 m, the step out from a wall, the reach) are in `src/files/rules/surfaceBrushes.json`.
- **Tools** (click on a model; dragging still orbits the camera):
  - *Inspect*: material, core and surface temperature, fuel left, moisture, state (also of what is drawn over hidden
    voxels: scans, trees, grass; a garment on a washing line as a whole);
  - *Set fire start* / *Set walk-in start* / *Place new object*;
  - *Ignite*: a lighter; *Fire torch*: hold the left button to play a flame on a spot;
  - *Hand grenade*: lobbed to the clicked spot, goes off after 2.5 s. The blast throws light parts as debris, breaks
    windows, bursts gas pipes in range and its flash ignites what is close;
  - *Open / close door*;
  - *Remove oxygen*: floods the enclosed space you click with inert gas; if it is open to the outside, the gas leaks away;
  - *Water bucket*: cools, wets and puts out the fire, making steam;
  - *Fire extinguisher*: hold the left button to spray where you point (right-drag rotates the view meanwhile). Water,
    AFFF foam, CO2 or dry powder (ABC), each with a realistic capacity, discharge rate and reach, and a refill button.
- **Scene objects**: every object's parameters, position, rotation and "burning at start" can be edited, objects added
  and removed, and the world size and voxel size changed. To add one, choose its type under *Add object*, press *Add:
  click the scene to place it* and click where it should go (on the ground, a deck or a roof). Edits restart the
  simulation. Scenes can be exported and imported as JSON. In a scene of several zones (the carrier), *Scene objects ›
  Zone* takes you to any of them and lists its objects.

### The view

- **Heat colours** (realistic view, `src/render/heatColor.js`): every solid is coloured by its own temperature. Above
  about 500 °C it glows (dull red, cherry, orange, yellow, white), as strongly as its emissivity: bright aluminium and
  copper glow far less than oxidised steel or stone, and an oxide layer makes a metal glow more. The hottest a surface
  has been leaves a lasting tint: steel takes its temper colours (straw ~220 °C, bronze ~250, purple ~280, blue ~300,
  grey ~330, then black scale), copper tarnishes through rose, violet and blue to dark oxide, aluminium goes matte,
  wood, paper and cloth brown before they char, sandstone and limestone redden. The glow goes when it cools; the tint
  stays and moves with the voxel.
- **Surfaces**: **voxels** (exactly what is simulated) or **smooth**, a surface-nets mesh of the voxel field, rebuilt
  chunk by chunk as things burn, melt and collapse.
- **Relief**: some surfaces are more than a colour per voxel. These are the renderer's; they are listed here because
  the View folder switches them, and are described with the renderer in
  [performance and rendering](../performance-and-rendering.md):
  - **bedrock** (catacomb ceilings and bare walls: strata, cracks, pick marks, soot) and the **quarry floor**;
  - **limestone** (`render/patterns.js`): dressed blocks with mortar joints, chipped arrises and carved inscriptions,
    from a colour map and a height map in world space, with parallax occlusion mapping and normals from the height;
  - **ossuary walls** (`render/ossuary.js`, the bones the library's `props/ossuary-bones`, instanced): real geometry of bones laid as in the catacombs of Paris (a facade of long
    bones end-on, bands and rows of skulls, round pillars of bones, crosses and hearts of skulls, engraved tablets,
    loose bones heaped on top); each bone sits on its voxel face and goes with it when blasted, blackens when charred;
    pores and stains in the shader; drawn in 4 m chunks, only near you and in view;
  - **wall torches**: objects (iron bracket, wooden handle, pitch-soaked head, flickering flame) over hidden voxels;
  - **doors** (`render/doors.js`): plank doors with iron straps, office doors with a vision panel, a ship's watertight
    steel doors with dog levers, framed glass doors; they swing on their hinges, char, lose their glass, and give way
    to the voxels once mostly burnt or blown away;
  - **the jet** (`render/jetMesh.js`, drawn from its library file `vehicles/air/jet-detailed`, moved by `jet.rig.json`):
    a twin-engine fighter after the MiG-29/35, drawn over its hidden voxels when parked;
  - **the carrier deck**: non-skid deck with tyre marks, painted lines, catapult tracks, arresting wires, safety nets,
    hull number; the island to starboard with bridge, lattice mast and turning radars (drawn-only props,
    `render/props.js`);
  - **the gothic church** (`public/library/models/church.json`, `render/church.js`): nave, north transept and apse in dressed ashlar
    under slate, buttresses, pinnacles, a carved west portal, pews, altar and an inlaid marble rosette; bar tracery
    with stained glass that glows from inside and casts coloured sunlight onto the floor (the island's `view.sun` is
    set so the south windows' light falls on the rosette); the tower and the south arm still under construction,
    with scaffolding, timber frames, centering and a treadwheel crane. Timber, boards, glass, pews and altar are
    hidden voxels: a part chars with them and disappears once most of them are gone.
  - The surface colour still darkens with soot and charring, gets wet and glows with heat.
- **Ambient occlusion** (GTAO): crevices, corners and the gaps between bones get less light. **Torch & lamp shadows**:
  the two nearest wall torches and the helmet lamp cast shadows (underground only the objects, not the voxel walls,
  go into their shadow maps).
- **Smoke & flames**: **particles** (fast) or **volumetric** (ray-marched through 3D textures of the air grid, with
  absorption, self-shadowing, fire-lit smoke and emissive flames, clipped by the scene depth). *Volume quality* sets the
  number of ray-march steps.

## Deep links and the information pane

A link opens a scene directly:

| Parameter | What |
|---|---|
| `?scenario=catacombs` | an example's key: its scene file in `public/examples/scenes/`; a variant opens its world at its place |
| `&zone=…` | a zone of it |
| `&walk=1` | in the walk-through |
| `&at=x,y,z,yaw,pitch` | standing there (degrees) |
| `&lamp=0` | helmet lamp off |
| `&freeze=1` | paused |
| `&shot=1` | only the 3D view, for screenshots |
| `&wind=12&winddir=90&rain=8&fog=0.3` | the weather: m/s, degrees, mm/h, 0–1 |
| `&storm=1` | a gale with rain |
| `&time=21:30&day=240` or `&date=2026-08-28`, `&clock=running&timeSpeed=60`, `&lat=51.5` | the sky's clock |
| `&riot=60` | a riot of 60 in the city once it is there (`src/world/life/riot.js`) |
| `&erupt=1` | the island volcano erupts straight away |
| `&settle=s` | the longest the loading screen waits for a scene to settle |

For example `?scenario=fantasy&zone=island&wind=8&erupt=1`. Projects and `?project=` / `?scene=` links:
[projects and files](projects-and-files.md#opening-a-project-from-a-link). Editor modes: `?mode=` ([the editor](editor.md#the-top-bar)).

**F2** (action `info`, rebindable) shows or hides the information pane (the scene, its description and the figures);
it is hidden at the start. **F1** opens the [help](#help). Settings saved when the information pane was on F1 keep
working: their F1 goes to the help and the information to F2 (or to no key, if F2 was bound to something else).

## The game menu

In Play the editor's panel is not shown while walking: the game has its own menu (`ui/gameMenu.js`), opened with Esc,
a gamepad's Start, or the ☰ button. It pauses the walk (the game is held while it is open) and has these tabs:

- **Play**: start / resume, walk in, save, load, the scene, leave the walk, quit to the scene list, and the editor's
  panel for all the scene's settings. The scene lists put the open project's own scenes first (FEAT-9: [a project's
  scenes in the scene lists](projects-and-files.md#a-projects-scenes-in-the-scene-lists)).
- **Saves**: ten slots (Quick save, Autosave, Slot 1–8: `ui/saveStore.js` `SLOTS`), each with its scene, place, time
  played, size and when; save here, load, delete.
- **Graphics**: quality (auto steps it down when frames are slow), render scale, shadows, detail (the LOD bias), the
  grass's fine blades (0: off), field of view, view distance; **Renderer**: Auto (WebGPU where the graphics card is
  good for it, else WebGL2), WebGPU (WebGL2 where the browser has none) or WebGL2, taken at the next load, with the
  path drawing now under it (src/files/rules/gpuSwitch.json; [the switch](../rendering/renderer-core.md#the-webgpu-path);
  `?gpu=` in the link overrides it for one visit).
- **Sound**: master, effects (impacts, shots, steps), ambience (wind, rain, fire, leaves).
- **Controls**: look sensitivity, invert, the gamepad's look speed, analogue driving (on / off) and the sticks' dead
  zone, **View** (first person: your arms and weapon; third person: your whole figure over the shoulder; the same
  weapon handling either way: `player/view/viewMode.js`; H or F6 in play switches it and keeps it), and every action's two
  keys (or mouse buttons) and its gamepad button (quick save **F5**, quick load **F9**, the profiler **F3** among them).
  Click one and press the new key; a key another action had is swapped onto it. Back to the defaults at the bottom.
- **Access**: the language (English, Nederlands; the browser's at first), subtitles and their size, the colours
  (normal, or safe for red–green or blue–yellow colour blindness: the Okabe–Ito colours, swatches shown), the
  interface's size (75–175 %), less shake and flashing.
- **Scenes**: every scene, to open one.

Settings are kept in localStorage and applied at once. Rebound keys are translated into the codes the game listens for
before anything else sees them (`ui/input.js`), so every part of the game takes them.

**The gamepad** (standard mapping): the left stick walks, the right looks, its buttons press the actions bound to them;
in the menu the d-pad and stick move, A presses, B goes back. The sticks are analogue (`ui/analog.js`: the walk's held
keys carry how far each is held): the left stick part way walks slower; in a car, a bike, a boat, a helicopter or a
jet the right trigger is the throttle and the left the brake / reverse, each as far as it is pulled, and the stick
steers as far as it is pushed (`player/carDrive.js`, `boatRow.js`, `heliFlight.js`, `flight.js` read `keyLevel`).

**Words**: the menu, the saves, the loading screen, the subtitles and the profiler come from a string table
(`ui/i18n.js`: `t(key, vars)`, English and Dutch, every action named in both; a test keeps the tables complete).

## Saved games

**F5** saves to the quick slot, **F9** loads it; the menu's *Saves* tab has the slots; an autosave is made as you
arrive in another place (at most every two minutes).

What is saved (`sim/snapshot.js`) is the whole game as it is: the place's simulation (every voxel's fields:
temperature, fuel, moisture, char, flags…; the air; the fire; the agents, squads and their AI; the cars, boats and
ships; the rigid bodies; the weather), you (the walk: where, your health, your kit, the tool in hand), the story's
run, the clock and Math.random's state (`sim/rng.js`: the game's random numbers are seeded, so a loaded game plays on
as it would have).

It is written as a graph (each object once, shared references and cycles kept) of JSON nodes with every typed array's
buffer as raw bytes after them, gzipped (CompressionStream), and kept in IndexedDB (`ui/saveStore.js`, database
`fireSim`; the slots' list is copied to localStorage). A save that does not fit is rejected with `err.quota`
("browser storage full: not saved").

Loading builds the same scene afresh (its description, edits and all, is in the save), goes to the place, walks in if
you were walking, and writes the saved graph over the fresh one in place (objects at the same place in both kept,
their meshes and callbacks with them; new ones made of their class); a car, boat or helicopter you were in is boarded
again. In node a save, load and run on is the same to the bit as a run never saved (`test/saveGame.test.js`).

## The loading screen

The loading screen (`ui/loading.js`) is over the page from the start till the first scene is built, the materials
are baked and the scene has settled, and again while a scene is opened from the menu or a game loaded: what is being
done, and a bar. Settled (`main.js` `settleScene`, `render/sceneReady.js`) means the world's surface meshed and every
shader program drawn so far compiled (in the background, `render/asyncCompile.js`: the frames go on behind the
screen, the world and the intro held), and the full figures for at most 20 s of it; 90 s at most in all
(`?settle=s`). `window.fire.sceneReady()` (and `fire.figures().ready`, which captures wait on) is true only once the
figures, the surface and the programs are all in. A scene opened after one with people does not wait for its figures
when they are loaded already (`main.js` `figuresStatus`).

**The library files are part of it**: `fire.sceneReady().files` is ready only when every renderer has the files its
things are drawn from (each renderer's `filesReady`: the cover, the kraken, cetaceans, submarines, props, floats,
dogs, animals, phoenixes, giant spiders, sea life, insects, swarms, apes, monkeys, dragons, the city, and
render/fileShapes.js' shapes, `fileShapesSettled`). While it is not, `filesWaiting` names the terms still waiting
(`['seaLife', …]`) and `filesPending` what each waits on: each figure asked for and not in, each cetacean look and its
stage, each file read out and its stage (`store`: this browser's 📦 library asked; `fetch`: the project's file;
`entry`, `levels`), with the seconds it has been out (render/fileModels.js `filesPending`). A page's 📦 copy
(IndexedDB) is waited on at most `STORE_WAIT_MS` (3 s, render/fileModels.js), then the project's file is read, so a
store that does not answer cannot hold a scene. What a scene will need is asked for **from the start**, not once its
things are first made: the sea life's figures and looks from the world's sea areas (public/library/models/seaLife.json
`seaFilesWanted`: fish, creatures, dolphins, whales), the insects' figure wherever they can come out (flowers, hives,
dung, animals, trees, dead wood: render/insects.js `insectsWanted`), and the creatures of a placed prop the sim makes
at its first step (a monkey troop, apes, giant spiders, the kraken: render/monkeys.js, apes.js, giantSpider.js,
kraken.js count the prop before it is made). So a scene does not say ready and then `files: false` (the reef and the
harbour did, ~30 s in). A figure that failed stays settled while it is asked again; a cetacean's failed look is asked
again after 5 s.

## The showcase in one page

**The showcase** (`showcase.html`, `ui/showcaseHost.js`): its cards open their scenes inside one page that stays
loaded. The game (`index.html`) runs in a frame over the cards: while you read them it loads `?warm=1`, a small scene
of what most scenes share (two men walking, terrain with a stream, a tree, grass tufts, flowers and stones, the sky:
`ui/showcaseWarm.js`), its programs compiled in the background, then held still (`fire.pausePage`).

- A card's link opens its scene in that page (`main.js` `openPage`: the editor's scene load, as the Scene picker and
  the game menu do, then the rest of the link: the walk, `at`, the weather, `advance`…; `sceneOfQuery` and
  `applyQuery` are the start's own link handling). The compiled programs, the figures' sculpt, the textures and the
  workers stay for the next scene.
- The address follows (`showcase.html?scenario=…` by pushState); Back returns to the cards, the scene held still
  behind them; `showcase.html?scenario=…` opened directly starts in it; **◀ Showcase** top right goes back.
- The films, the modes (`&mode=…`), the other pages (the Rig, the labs) and a link opened in a new tab open as a page
  of their own; `index.html?scenario=…` is unchanged.
- From a card to its first steady frame (headless GPU Chrome, D3D11): crag, winterMorning, riverBank 21.2, 11.6 and
  16.2 s as pages of their own; 9.4, 5.0 and 4.3 s in the showcase (the warm-up in and held 14.5 s after it opens).

**Leaving the page** (`ui/pageLife.js`): on `pagehide` the page lets everything go, so the back/forward cache does not
keep a frozen copy holding the GPU: the frame loop stopped, the renderer disposed and its context lost (the GPU's
memory freed at once), the air solvers released, the world, its places and the scene dropped; every Worker and
AudioContext the page made (their constructors wrapped from the first import on) terminated and closed. Back out of
the cache (`pageshow` persisted) the page loads again. `npm run serve` sends `no-store`, which keeps a page out of the
cache.

## Help

The showcase's cards only pitch what they are about (a title, one to three sentences, the links, and **How to ▸**);
the how-to is in **the help** (`help.html`, `src/ui/help.js`).

- One topic is shown at a time, named by the address (`help.html#controls-move`; a section's id, `#sec-controls`,
  shows all of it), in a tree on the left with a search over every topic (`/`). The tree is the showcase's too:
  `src/ui/navPane.js` and `navPane.css` (`createNavPane({ block, item, store, single, links })`; `single` for the
  help, `addText` for words an item is found by: the showcase adds each card's help topic, so its search finds a card
  by a key or a source file).
- **Sections** (each an `<h2>`, a `<div class="topics">` of `<article class="topic" id="…">` with an `<h3>`):
  - **Start here**: the help itself, the showcase, the options of a scene's address;
  - **Controls**: walking, acting and fighting, weapons and tools, gear, the camera, vehicles and mounts, the game
    keys, the gamepad, the game menu. Their tables are built from the bindings (`src/ui/helpControls.js`):
    `<table class="bind" data-controls="Move">` lists a group of `ui/settings.js` ACTIONS,
    `data-actions="view,bulletCam"` those actions, `data-pad="all"` every gamepad button,
    `<kbd data-action="interact">E</kbd>` the key bound now. They show the player's own keys (a rebound key with its
    default beside it) and follow a change made in another tab;
  - **The editor**: at a glance, ▶ Play, ✎ Edit world, ⛰ Terrain, 🎬 Movie, scene files, the Rig, Groups, Objects,
    models, Story, its keys: the user's how-to;
  - then **one topic per showcase card**, in the showcase's sections, its id the card's (`showcase.html#crag` ↔
    `help.html#crag`): *What you'll see*, *How to try it*, *Open it*, *Source files*.
- **Opening it**: over the page, in a frame (`src/ui/helpOverlay.js` `createHelpOverlay`: `help.html?embed=1#topic`),
  so the showcase's warmed scene and the editor's world stay as they were; Esc, F1 or ✕ Close shut it. **F1** is the
  action `help` (`ui/settings.js`, Game group, rebindable): in the editor it opens the mode's topic (`HELP_FOR_MODE`,
  `helpTopicFor`: the Movie's with its panel up, the controls while walking); in the showcase the card in view. The
  editor's top bar has **? Help**; the showcase has Help in its header and at the top of its pane, and each card's
  How to ▸ (Ctrl+click: a tab of its own).
- The help's links go to the page under it (postMessage `help:link`): a scene opens in the showcase's page
  (showcaseHost `open`) or the editor's (`main.js` `openPage`), a card's link scrolls the showcase to it, anything else
  opens a tab. `help.html` opened by itself is an ordinary page.
- **Adding a topic**: an `<article class="topic" id="my-topic">` with its `<h3>` (and a `<p class="lede">`) in its
  section of `help.html`; it is in the tree and the search at once. A new showcase card gets its topic of the same id
  and a `<a class="how" href="./help.html#<id>">How to ▸</a>`; a new editor mode an entry in `HELP_FOR_MODE`; a new key
  binding is in the controls' tables by itself.

## Subtitles and the profiler

**Subtitles** (`ui/subtitles.js`): the radio, the shouts and your replies in a talk, at the bottom of the screen with
who says it, a few seconds each (longer lines longer), three at most; their size is the Access tab's, which the
dialogue box's lines follow too.

**The profiler** (**F3**; `ui/profiler.js`, `sim/profile.js`): the time each part of the simulation's step takes a
frame (the derived fields, heaters and water, snow and ice, the solids' two passes, the air solver, the structure,
debris and rigid bodies, the boats and ships, the cars, the guards' and squads' AI, the animals, the dragons and
helicopters, the vehicle physics…), and the rest of the frame (input, the walk, the places, the render, the HUD), as
bars, most first, averaged over about a second, with the steps a frame. Off, each mark costs one test of a flag.

## Files

- `src/main.js` (links, `openPage`, `settleScene`, `figuresStatus`), `src/ui/gameMenu.js`, `src/ui/settings.js`,
  `src/ui/input.js`, `src/ui/analog.js`, `src/ui/i18n.js`, `src/player/view/viewMode.js`
- `src/sim/snapshot.js`, `src/sim/rng.js`, `src/ui/saveStore.js`, `src/ui/loading.js`, `src/render/sceneReady.js`,
  `src/render/asyncCompile.js`
- `showcase.html`, `src/ui/showcaseHost.js`, `src/ui/showcaseWarm.js`, `src/ui/pageLife.js`
- `help.html`, `src/ui/help.js`, `src/ui/helpControls.js`, `src/ui/helpOverlay.js`, `src/ui/navPane.js`
- `src/ui/subtitles.js`, `src/ui/profiler.js`, `src/sim/profile.js`
- Tests: `test/saveGame.test.js`, `test/showcaseHost.test.js`, `test/pageLife.test.js`, `test/help.test.js` (every card
  has its topic, every link to a topic or card exists, the tables match the bindings, F1 is the help's alone)

## Limits

- **Saved games**: only the place you are in is saved (the other places of a world you went through are built again
  as they started); a function an agent holds that captures something (a "then" when he gets there, other than the
  squad's named ones) is lost (he arrives and does nothing more); a jet you fly is not boarded again (you stand by
  it); a save is the whole world's fields, gzipped (~1 MB for a small scene, more for a large one; written on the main
  thread); the walk's on-screen state (the mask's cracks, messages) is not saved. Timed once in headless Chrome at
  100 % CPU: snapshot 0.3 s, gzip 0.8 s (squadRange, 13 MB raw, 0.5 MB saved); IndexedDB was slow there (a first read
  33 s, a write 3 s). A load was not timed to its end, and the Saves / Access tabs, the loading screen and the
  profiler have not been looked at on an idle machine.
- **Gamepad**: no vibration; the frigate's helm and the train's cab read keys only (not analogue).
- **Localisation**: English and Dutch for the game menu, saves, loading, subtitles and the profiler; the editor's
  panels, the HUD's messages and the agents' lines are English only.
- **Subtitles** show the radio, shouts and your replies; a talk's own lines are in the dialogue box.
- **Colour-blind palettes** recolour the interface, not the world (the soldiers' sides, the heat view).
- **Leaving the page**: the back/forward cache itself could not be had in a headless Chrome driven over CDP
  (`BrowsingInstanceNotSwapped`). Without it, after going back the old page's memory is the renderer's garbage until a
  GC (~900 MB → ~300 MB after one) and the GPU process keeps ~650 MB against ~300 MB before the scene.

## History

- [Phase BU — the game layer](../../plans/history/plan3-ba-bz.md#phase-bu--the-game-layer): the game menu, saved games, loading
  screen, gamepad, localisation, subtitles, the profiler.
- [Phase DN — showcase pitches and a Help section](../../plans/history/plan3-da-dn.md#phase-dn--showcase-pitches-and-a-help-section):
  the help, F1 / F2.
- The showcase in one page and leaving the page: 2026-12-01 (see PLAN3 for that date).
